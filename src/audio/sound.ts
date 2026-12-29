class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  private droneGain: GainNode | null = null;
  private droneStarted = false;
  private noiseBuffer: AudioBuffer | null = null;

  public unlock(): void {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.4);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        d[i] = Math.random() * 2 - 1;
      }
    }
    if (!this.droneStarted && this.ctx) {
      this.startAmbientDrone();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.droneGain && this.ctx) {
      this.droneGain.gain.setTargetAtTime(this.muted ? 0 : 0.04, this.ctx.currentTime, 0.08);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) this.unlock();
    return this.muted;
  }

  private panNode(xPos = 0): AudioNode {
    if (!this.ctx) throw new Error('no ctx');
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.85, Math.min(0.85, xPos / 260));
      panner.connect(this.ctx.destination);
      return panner;
    }
    return this.ctx.destination;
  }

  private startAmbientDrone(): void {
    if (!this.ctx) return;
    this.droneStarted = true;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.value = 45;
    osc2.type = 'triangle';
    osc2.frequency.value = 67.8;

    filter.type = 'lowpass';
    filter.frequency.value = 128;

    gain.gain.value = this.muted ? 0 : 0.04;

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    osc1.start();
    osc2.start();
    this.droneGain = gain;
  }

  public playCueStrike(powerNorm: number, heavy = false, xPos = -100): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this.panNode(xPos);

    // Leather tip transient click + hardwood body thump
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = heavy ? 1100 : 1950;
      bp.Q.value = 2.4;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.18 + powerNorm * 0.24, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.018);
      nSrc.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
      nSrc.start(t);
      nSrc.stop(t + 0.022);
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    const baseFreq = heavy ? 135 : 225;
    osc.frequency.setValueAtTime(baseFreq + powerNorm * 130, t);
    osc.frequency.exponentialRampToValueAtTime(54, t + 0.07);

    const vol = Math.min(0.44, 0.11 + powerNorm * 0.31);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);

    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  public playBallHit(speed: number, mass = 1.0, glass = false, xPos = 0): void {
    if (this.muted || !this.ctx) return;
    const norm = Math.min(1, speed / 720);
    if (norm < 0.025) return;
    const t = this.ctx.currentTime;
    const out = this.panNode(xPos);
    const jitter = 0.96 + Math.random() * 0.08;

    // 1. Short crisp phenolic resin contact transient (noise burst)
    if (this.noiseBuffer) {
      const nSrc = this.ctx.createBufferSource();
      nSrc.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = (glass ? 3900 : 2550 / Math.sqrt(mass)) * jitter;
      bp.Q.value = 3.8;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(norm * 0.34, t);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.009);
      nSrc.connect(bp);
      bp.connect(nGain);
      nGain.connect(out);
      nSrc.start(t);
      nSrc.stop(t + 0.012);
    }

    // 2. Dual inharmonic phenolic resonance partials (realistic solid billiard "clack!")
    const f1 = (glass ? 2250 : 1680 / Math.sqrt(mass)) * jitter;
    const f2 = f1 * (glass ? 1.92 : 1.78);

    for (const [freq, amp, dur] of [
      [f1, 0.22, 0.032],
      [f2, 0.13, 0.021],
    ]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.82, t + dur);
      gain.gain.setValueAtTime(norm * amp, t);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + dur + 0.004);
    }
  }

  public playRailHit(
    speed: number,
    kind: 'normal' | 'rubber' | 'spikes' = 'normal',
    xPos = 0
  ): void {
    if (this.muted || !this.ctx) return;
    const norm = Math.min(1, speed / 680);
    if (norm < 0.04) return;
    const t = this.ctx.currentTime;
    const out = this.panNode(xPos);

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = kind === 'spikes' ? 'sawtooth' : 'sine';
    const startF = kind === 'rubber' ? 185 : kind === 'spikes' ? 460 : 118;
    const endF = kind === 'rubber' ? 320 : 52;
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(endF, t + 0.068);

    gain.gain.setValueAtTime(norm * 0.24, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.072);

    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.076);
  }

  public playPocket(gold = false, xPos = 0): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const out = this.panNode(xPos);

    // Leather cup thud + wooden chute rattle
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(155, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.14);
    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(gain);
    gain.connect(out);
    osc.start(t);
    osc.stop(t + 0.16);

    if (gold) {
      this.playCoinClink();
    }
  }

  public playCoinClink(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    for (const [delay, freq] of [
      [0, 1480],
      [0.055, 1980],
    ]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + delay);
      gain.gain.setValueAtTime(0.16, t + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.12);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t + delay);
      osc.stop(t + delay + 0.13);
    }
  }

  public playExplosion(xPos = 0): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const out = this.panNode(xPos);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + 0.28);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.45, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.29);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    noise.start(t);
    noise.stop(t + 0.3);
  }

  public playLifeShock(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(148, t);
    osc.frequency.linearRampToValueAtTime(46, t + 0.26);

    gain.gain.setValueAtTime(0.34, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  }

  public playSabotage(kind: string = 'generic'): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (kind === 'padlock' || kind === 'saw') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(180, t + 0.11);
    } else if (kind === 'cachaca') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, t);
      osc.frequency.linearRampToValueAtTime(540, t + 0.14);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(280, t);
      osc.frequency.setValueAtTime(210, t + 0.06);
    }

    gain.gain.setValueAtTime(0.17, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  public playChalkRub(xPos = -240): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const baseT = this.ctx.currentTime;
    const out = this.panNode(xPos);
    for (let i = 0; i < 3; i++) {
      const t = baseT + i * 0.13;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2250 + i * 240, t);
      bp.frequency.linearRampToValueAtTime(3050 + i * 180, t + 0.085);
      bp.Q.value = 4.2;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.16, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.095);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(out);
      src.start(t);
      src.stop(t + 0.1);
    }
  }
}

export const sound = new SoundEngine();
