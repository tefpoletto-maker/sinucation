import { applyBossMidMatchMutation, chooseEnemyTurn } from './ai/opponentAi';
import { sound } from './audio/sound';
import {
  BALL_MUTATIONS,
  CUES,
  LOADOUTS,
  OPPONENTS,
  RELICS,
  SABOTAGES,
  TABLES,
} from './data/catalog';
import {
  buildRackBalls,
  computeAimPreview,
  createBall,
  createShotReport,
  findSafeCueSpot,
  findSafeSpotNear,
  isValidCueBallPlacement,
  pointInPolygon,
  stepPhysics,
} from './physics/billiards';
import {
  Scene3DRenderer,
  SceneInspectableHit,
  TrickUseAnimContext,
} from './render/scene3d';
import {
  avatarSvg,
  ballMutationSvg,
  cueSvg,
  relicSvg,
  trickSvg,
  uiIcon,
} from './ui/icons';
import {
  Ball,
  BallMutationId,
  ChalkTintId,
  CueBallStyleId,
  CueId,
  CueWrapId,
  FeltThemeId,
  LoadoutDef,
  OpponentDef,
  PersistentProfile,
  PocketState,
  RelicId,
  RunState,
  SabotageId,
  ShopOffer,
  ShotReport,
  SurfaceKind,
  SurfaceZone,
  TableDef,
  TurnModifiers,
} from './types';

const PROFILE_STORAGE_KEY = 'sinucation_profile_v1';
const RUN_SAVE_STORAGE_KEY = 'sinucation_active_run_v1';

const defaultProfile = (): PersistentProfile => ({
  muted: false,
  fastSim: false,
  runsPlayed: 0,
  campaignsWon: 0,
  totalTablesWon: 0,
  totalBallsPocketed: 0,
  bestCash: 0,
  cosmetics: {
    feltTheme: 'auto',
    cueWrap: 'auto',
    chalkTint: 'auto',
    cueBallStyle: 'dots',
  },
});

const loadPersistentProfile = (): PersistentProfile => {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw) as Partial<PersistentProfile>;
    const base = defaultProfile();
    return {
      ...base,
      ...parsed,
      cosmetics: {
        ...base.cosmetics,
        ...(parsed.cosmetics ?? {}),
      },
    };
  } catch {
    return defaultProfile();
  }
};

const savePersistentProfile = (prof: PersistentProfile): void => {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(prof));
  } catch {
    // Ignore storage quota / private mode errors
  }
};

const saveActiveRun = (run: RunState): void => {
  try {
    if (
      run.phase === 'title' ||
      run.phase === 'victory' ||
      run.phase === 'gameover'
    ) {
      return;
    }
    const snapshot: RunState = {
      ...run,
      phase:
        run.phase === 'shop' || run.phase === 'table_select'
          ? run.phase
          : 'player_aim',
      turn: 'player',
      pullPower: 0,
    };
    window.localStorage.setItem(RUN_SAVE_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota / private mode errors
  }
};

const clearActiveRun = (): void => {
  try {
    window.localStorage.removeItem(RUN_SAVE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
};

const loadActiveRun = (): RunState | null => {
  try {
    const raw = window.localStorage.getItem(RUN_SAVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RunState;
    if (
      !parsed ||
      typeof parsed.stage !== 'number' ||
      !parsed.tableDef ||
      !parsed.opponent ||
      !Array.isArray(parsed.balls) ||
      !Array.isArray(parsed.playerDeck) ||
      parsed.playerLives <= 0
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

interface ToastEntry {
  el: HTMLDivElement;
  ttl: number;
}

interface FloatingCallout {
  el: HTMLDivElement;
  tableX: number;
  tableY: number;
  rise: number;
  ttl: number;
  maxTtl: number;
}

interface TrickShowcaseItem {
  actor: 'player' | 'enemy';
  action: 'receive' | 'use';
  itemId: SabotageId;
  duration: number;
}

type CodexTabId = 'rules' | 'balls' | 'tricks' | 'arsenal';

const freshMods = (): TurnModifiers => ({
  powerMult: 1.0,
  extraJitter: 0,
  blindSmoke: false,
  magnetPull: 0,
  drankThisTurn: false,
  superPower: false,
  multiCue: false,
  ghostCuePass: false,
});

class SinucationGame {
  public state: RunState;
  public profile: PersistentProfile;
  private scene3d: Scene3DRenderer;
  private activeReport: ShotReport = createShotReport();
  private lastFrameTime = performance.now();
  private physAccum = 0;
  private simElapsed = 0;
  private hitstopTimer = 0;
  private timeScale = 1.0;
  private chosenLoadoutId = LOADOUTS[0].id;

  private toasts: ToastEntry[] = [];
  private callouts: FloatingCallout[] = [];
  private badgeEls = new Map<number, HTMLDivElement>();
  private trickQueue: TrickShowcaseItem[] = [];
  private activeTrickTimer = 0;

  private enemyActionTimeout: number | null = null;
  private aftermathTimeout: number | null = null;
  private keysDown = new Set<string>();
  private spaceCharging = false;
  private spaceChargeDir = 1;
  private touchCamMode = false;
  private spinPopoverOpen = false;
  private camPopoverOpen = false;
  private walkStickX = 0;
  private walkStickY = 0;
  private pendingStainSlotIdx = -1;
  private lastTrickAnimCtx: TrickUseAnimContext = {};
  private chalkJokeIdx = 0;

  // UI elements
  private elWorldOverlay = document.getElementById('world-overlay')!;
  private elBihGizmo = document.getElementById('bih-gizmo')!;
  private elVsPlayerCard = document.getElementById('vs-player-card')!;
  private elVsEnemyCard = document.getElementById('vs-enemy-card')!;
  private elPlayerAvatar = document.getElementById('hud-player-avatar')!;
  private elEnemyAvatar = document.getElementById('hud-enemy-avatar')!;
  private elPlayerTurn = document.getElementById('hud-player-turn')!;
  private elEnemyTurn = document.getElementById('hud-enemy-turn')!;
  private elPlayerRack = document.getElementById('hud-player-rack')!;
  private elEnemyRack = document.getElementById('hud-enemy-rack')!;
  private elStage = document.getElementById('hud-stage')!;
  private elPlayerLives = document.getElementById('hud-player-lives')!;
  private elEnemyLives = document.getElementById('hud-enemy-lives')!;
  private elEnemyName = document.getElementById('hud-enemy-name')!;
  private elCash = document.getElementById('hud-cash')!;
  private elSpeech = document.getElementById('speech-box')!;
  private elActiveModsStrip = document.getElementById('active-mods-strip')!;
  private elToastStack = document.getElementById('toast-stack')!;
  private elTrickShowcase = document.getElementById('trick-showcase')!;
  private elActionHint = document.getElementById('action-hint-bar')!;
  private elBtnTouchMode = document.getElementById('btn-touch-mode')!;
  private elBtnSnap45 = document.getElementById('btn-snap-45')!;
  private elBtnSnapCue = document.getElementById('btn-snap-cue')!;
  private elBtnSnapTop = document.getElementById('btn-snap-top')!;
  private elBtnCamMore = document.getElementById('btn-cam-more')!;
  private elCamPopover = document.getElementById('cam-popover')!;
  private elBtnCamClose = document.getElementById('btn-cam-close')!;
  private elBtnSnapWest = document.getElementById('btn-snap-west')!;
  private elBtnSnapNorth = document.getElementById('btn-snap-north')!;
  private elBtnSnapEast = document.getElementById('btn-snap-east')!;
  private elBtnOrbitLeft = document.getElementById('btn-orbit-left')!;
  private elBtnSnapBar = document.getElementById('btn-snap-bar')!;
  private elBtnOrbitRight = document.getElementById('btn-orbit-right')!;
  private elBtnCue = document.getElementById('btn-cue')!;
  private elBtnSpeed = document.getElementById('btn-speed')!;
  private elBtnFullscreen = document.getElementById('btn-fullscreen')!;
  private elBtnSound = document.getElementById('btn-sound')!;
  private elBtnHelp = document.getElementById('btn-help')!;
  private elBtnPause = document.getElementById('btn-pause')!;
  private elBtnSpinToggle = document.getElementById('btn-spin-toggle')!;
  private elSpinMiniDot = document.getElementById('spin-mini-dot')!;
  private elSpinToggleLabel = document.getElementById('spin-toggle-label')!;
  private elSpinPopover = document.getElementById('spin-popover')!;
  private elSpinReadout = document.getElementById('spin-readout')!;
  private elBtnSpinClose = document.getElementById('btn-spin-close')!;
  private elBtnSpinOk = document.getElementById('btn-spin-ok')!;
  private elBtnSpinReset = document.getElementById('btn-spin-reset')!;
  private elSpinPad = document.getElementById('spin-pad')!;
  private elSpinDot = document.getElementById('spin-dot')!;
  private elWalkHud = document.getElementById('walk-hud')!;
  private elWalkPad = document.getElementById('walk-pad')!;
  private elWalkKnob = document.getElementById('walk-knob')!;
  private elBtnWalk1P = document.getElementById('btn-walk-1p')!;
  private elBtnZoomIn = document.getElementById('btn-zoom-in')!;
  private elBtnZoomOut = document.getElementById('btn-zoom-out')!;
  private elBtnWalkExit = document.getElementById('btn-walk-exit')!;
  private elBtnFineLeft = document.getElementById('btn-fine-left')!;
  private elBtnFineRight = document.getElementById('btn-fine-right')!;
  private elFineWheel = document.getElementById('fine-wheel')!;
  private elPowerTrack = document.getElementById('power-track')!;
  private elPowerFill = document.getElementById('power-fill')!;
  private elPowerKnob = document.getElementById('power-knob')!;
  private elPowerReadout = document.getElementById('power-readout')!;
  private elSabotageTray = document.getElementById('sabotage-tray')!;
  private elRelicTray = document.getElementById('relic-tray')!;
  private elBtnDeckPeek = document.getElementById('btn-deck-peek')!;
  private elInspector = document.getElementById('inspector')!;
  private elModal = document.getElementById('modal-overlay')!;

  constructor() {
    this.profile = loadPersistentProfile();
    sound.setMuted(this.profile.muted);
    this.initStaticControlIcons();

    const stageContainer = document.getElementById('stage3d')!;
    this.scene3d = new Scene3DRenderer(stageContainer);
    this.state = this.createInitialRunState(LOADOUTS[0]);
    this.scene3d.rebuildTable(this.state);

    this.bindControls();
    this.updateHud();
    this.showTitleModal();

    requestAnimationFrame((t) => this.loop(t));
  }

  private initStaticControlIcons(): void {
    this.elPlayerAvatar.innerHTML = avatarSvg('player', 34);
    this.syncSoundButtonIcon();
    this.syncSpeedButton();
    this.elBtnFullscreen.innerHTML = uiIcon('fullscreen', 16);
    this.elBtnHelp.innerHTML = uiIcon('book', 17);
    this.elBtnPause.innerHTML = uiIcon('pause', 17);
    this.elBtnTouchMode.innerHTML = `${uiIcon('walk', 14)}<span>ANDAR/CAM</span>`;
    this.elBtnSnap45.innerHTML = `${uiIcon('cam_45', 12)}<span>SUL</span>`;
    this.elBtnSnapCue.innerHTML = `${uiIcon('cam_cue', 12)}<span>TACO</span>`;
    this.elBtnSnapTop.innerHTML = `${uiIcon('cam_top', 12)}<span>TOPO</span>`;
    this.elBtnCamMore.innerHTML = `${uiIcon('camera_more', 13)}<span>ANGULOS +</span>`;
    this.elBtnCamClose.innerHTML = uiIcon('close', 16);
    this.elBtnOrbitLeft.innerHTML = `${uiIcon('orbit_l', 14)}<span>45° ESQ</span>`;
    this.elBtnOrbitRight.innerHTML = `${uiIcon('orbit_r', 14)}<span>45° DIR</span>`;
    this.elBtnSpinClose.innerHTML = uiIcon('close', 16);
    this.elBtnSpinReset.innerHTML = `${uiIcon('reset', 12)}<span>ZERAR</span>`;
    this.elBtnFineLeft.innerHTML = uiIcon('chevron_left', 16);
    this.elBtnFineRight.innerHTML = uiIcon('chevron_right', 16);
    this.elBtnWalk1P.innerHTML = `${uiIcon('walk', 13)}<span>1ª PESSOA</span>`;
    this.elBtnZoomIn.innerHTML = uiIcon('zoom_in', 14);
    this.elBtnZoomOut.innerHTML = uiIcon('zoom_out', 14);
    this.elBihGizmo.innerHTML = `${uiIcon('move4', 13)}<span>ARRASTE</span>`;
  }

  private syncSpeedButton(): void {
    const fast = Boolean(this.profile.fastSim);
    this.elBtnSpeed.classList.toggle('fast-on', fast);
    this.elBtnSpeed.innerHTML = `${uiIcon('bolt_speed', 12)}<span>${fast ? '2X' : '1X'}</span>`;
  }

  private setCamPopoverOpen(open: boolean): void {
    this.camPopoverOpen = open;
    if (open && this.spinPopoverOpen) {
      this.setSpinPopoverOpen(false);
    }
    this.elCamPopover.classList.toggle('visible', open);
    this.syncCameraSnapButtons();
  }

  private setSpinPopoverOpen(open: boolean): void {
    this.spinPopoverOpen = open;
    if (open && this.camPopoverOpen) {
      this.camPopoverOpen = false;
      this.elCamPopover.classList.remove('visible');
    }
    this.elSpinPopover.classList.toggle('visible', open);
    this.elBtnSpinToggle.classList.toggle('open', open);
  }

  private syncWalk1PButton(): void {
    const is1P = this.scene3d.walkFirstPerson;
    this.elBtnWalk1P.classList.toggle('active-mode', is1P);
    this.elBtnWalk1P.innerHTML = is1P
      ? `${uiIcon('cam_mode', 13)}<span>MODO ORBITAL</span>`
      : `${uiIcon('walk', 13)}<span>1ª PESSOA</span>`;
  }

  private syncSoundButtonIcon(): void {
    this.elBtnSound.innerHTML = uiIcon(this.profile.muted ? 'sound_off' : 'sound_on', 17);
  }

  private clearPendingTimers(): void {
    if (this.enemyActionTimeout !== null) {
      clearTimeout(this.enemyActionTimeout);
      this.enemyActionTimeout = null;
    }
    if (this.aftermathTimeout !== null) {
      clearTimeout(this.aftermathTimeout);
      this.aftermathTimeout = null;
    }
    this.timeScale = 1.0;
    this.hitstopTimer = 0;
    this.simElapsed = 0;
    this.spaceCharging = false;
    this.setSpinPopoverOpen(false);
    this.setCamPopoverOpen(false);
    this.scene3d.controls.enabled = !this.scene3d.walkFirstPerson;
    this.trickQueue = [];
    this.activeTrickTimer = 0;
    this.elTrickShowcase.innerHTML = '';
  }

  private queueTrickShowcase(
    actor: 'player' | 'enemy',
    action: 'receive' | 'use',
    itemId: SabotageId,
    fastBatch = false
  ): void {
    const duration = fastBatch ? 1.45 : action === 'use' ? 2.1 : 1.85;
    this.trickQueue.push({ actor, action, itemId, duration });
  }

  private openInspectorCard(opts: {
    kicker: string;
    kickerColor: string;
    title: string;
    iconHtml: string;
    desc: string;
    effectText: string;
    actionLabel?: string;
    onAction?: () => void;
  }): void {
    this.elInspector.innerHTML = `
      <div class="insp-header">
        <div class="insp-title-wrap">
          <div class="insp-medallion">${opts.iconHtml}</div>
          <div style="min-width:0">
            <span class="insp-kicker" style="color:${opts.kickerColor}">${opts.kicker}</span>
            <div class="insp-title">${opts.title}</div>
          </div>
        </div>
        <button class="icon-btn" id="insp-close" style="width:32px;height:32px;flex-shrink:0" title="Fechar detalhes">${uiIcon('close', 16)}</button>
      </div>
      <div class="insp-desc">${opts.desc}</div>
      <div class="insp-effect-box"><strong>O QUE AFETA NO JOGO:</strong> ${opts.effectText}</div>
      ${
        opts.actionLabel
          ? `<button class="btn-primary" id="insp-action" style="width:100%;min-height:36px;justify-content:center">${opts.actionLabel}</button>`
          : ''
      }
    `;
    this.elInspector.classList.add('visible');
    document.getElementById('insp-close')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hideInspector();
    });
    if (opts.actionLabel && opts.onAction) {
      document.getElementById('insp-action')?.addEventListener('click', (e) => {
        e.stopPropagation();
        opts.onAction!();
      });
    }
  }

  private inspectEnemyTrickOnRail(itemId: SabotageId): void {
    const def = SABOTAGES[itemId];
    this.openInspectorCard({
      kicker: 'TRUQUE DO OPONENTE (AURA VERMELHA)',
      kickerColor: 'var(--danger)',
      title: def.name.toUpperCase(),
      iconHtml: trickSvg(itemId, 28),
      desc: 'Item clandestino preparado pelo seu rival na moldura traseira da mesa.',
      effectText: `${def.desc} Fique atento: ${this.state.opponent.name} pode ativar esse truque no turno dele!`,
    });
  }

  private inspectPlayerStatusHud(): void {
    const pLeft = this.state.balls.filter((b) => b.owner === 'player' && !b.pocketed).length;
    const mods: string[] = [];
    if (this.state.playerMods.superPower) mods.push('Coice do Capeta (2.35x potencia sobrenatural)');
    if (this.state.playerMods.multiCue) mods.push('Branca Tripla (3 bolas brancas em leque)');
    if (this.state.playerMods.ghostCuePass) mods.push('Passe Fantasma (atravessa 1a bola)');
    if (this.state.playerMods.drankThisTurn) mods.push('Cachaca (+38% forca e vista mareada)');
    if (this.state.playerMods.extraJitter > 0.01) mods.push('Giz sabotado (tremor na mira)');
    if (this.state.playerMods.blindSmoke) mods.push('Fumaca ativa (linha de guia oculta)');
    if (this.state.playerMods.magnetPull > 0.1) mods.push('Ima de cacapa ativo nas suas bolas');
    if (this.state.rabbitFootReady) mods.push('Pe de Coelho pronto (bloqueia 1 falta)');
    const modText = mods.length > 0 ? mods.join(' · ') : 'Nenhum modificador temporario ativo neste turno.';

    this.openInspectorCard({
      kicker: 'SEU STATUS NA PARTIDA',
      kickerColor: 'var(--ok-bright)',
      title: `VOCE · ${this.state.playerLives}/${this.state.playerMaxLives} VIDAS · $${this.state.cash}`,
      iconHtml: avatarSvg('player', 30),
      desc:
        pLeft > 0
          ? `Faltam ${pLeft} bolas verdes do seu grupo antes de liberar a Bola 8 final.`
          : 'Suas bolas verdes ja cairam! Agora acerte e encacape a Bola 8 branca para vencer!',
      effectText: `Cometer falta tira ${this.state.sawActiveTurns > 0 ? '2 Vidas (Serra ativa!)' : '1 Vida'} e entrega Bola na Mao ao rival. Efeitos atuais: ${modText}`,
      actionLabel: `${uiIcon('bag_balls', 14)} VER TODAS AS MINHAS BOLAS E TACOS`,
      onAction: () => {
        this.hideInspector();
        this.showDeckPeekModal();
      },
    });
  }

  private inspectOpponentDossier(): void {
    const opp = this.state.opponent;
    const eLeft = this.state.balls.filter((b) => b.owner === 'enemy' && !b.pocketed).length;
    const precPct = Math.round(Math.max(40, 100 - opp.aimErrorRad * 620));
    const tricksTxt =
      this.state.enemyItems.length > 0
        ? this.state.enemyItems.map((id) => SABOTAGES[id].name).join(', ')
        : 'Nenhum truque restante na moldura';

    this.openInspectorCard({
      kicker: opp.isBoss ? 'CHEFE DO PORAO' : 'OPONENTE ATUAL',
      kickerColor: 'var(--danger)',
      title: `${opp.name.toUpperCase()} (${this.state.enemyLives}/${this.state.enemyMaxLives} VIDAS)`,
      iconHtml: avatarSvg(opp.id, 30),
      desc: `${opp.title}. Bolas vermelhas restantes na mesa: ${eLeft}. Truques dele: ${tricksTxt}.`,
      effectText: `Precisao de mira ${precPct}%, tabela ${Math.round(opp.bankSkill * 100)}% e chance de sabotagem ${Math.round(opp.sabotageChance * 100)}%. ${
        opp.isBoss
          ? 'Passiva de Chefe: ao cair para 2 vidas ou menos, muta a mesa no meio do duelo!'
          : `Recompensa ao derrota-lo: +$${opp.rewardCash}.`
      }`,
    });
  }

  private inspectCurrentTableHud(): void {
    const tb = this.state.tableDef;
    const sawTxt =
      this.state.sawActiveTurns > 0
        ? ` ALERTA DE SERRA: faltas causam 2 Vidas de dano por mais ${this.state.sawActiveTurns} turno(s)!`
        : '';
    this.openInspectorCard({
      kicker: `MESA ${this.state.stage} DE ${this.state.maxStages}`,
      kickerColor: 'var(--amber-bright)',
      title: tb.name.toUpperCase(),
      iconHtml: uiIcon('cam_top', 24),
      desc: tb.subtitle,
      effectText: `Atrito do pano ${(tb.baseFriction * 100).toFixed(0)}%, elasticidade das tabelas ${(tb.baseRestitution * 100).toFixed(0)}%, ${this.state.pockets.length} cacapas e ${this.state.surfaces.length} zonas de superficie.${sawTxt}`,
    });
  }

  private inspectActiveCueCard(): void {
    const curId = this.state.cues[this.state.activeCueIdx] ?? 'bar';
    const c = CUES[curId];
    const hasMultiple = this.state.cues.length > 1 && this.state.phase === 'player_aim';
    const nextId =
      this.state.cues[(this.state.activeCueIdx + 1) % this.state.cues.length] ?? curId;
    const nextCue = CUES[nextId];

    this.openInspectorCard({
      kicker: `TACO EQUIPADO (${this.state.activeCueIdx + 1}/${this.state.cues.length})`,
      kickerColor: 'var(--amber-bright)',
      title: c.name.toUpperCase(),
      iconHtml: cueSvg(curId, 28),
      desc: c.desc,
      effectText: `Forca ${(c.powerMult * 100).toFixed(0)}% · Massa da branca ${c.cueMassMult.toFixed(2)}x · Multiplicador de efeito ${(c.spinMult * 100).toFixed(0)}% · Alcance da linha guia ${c.guideLength}u${
        c.shotgunPulse ? ' · Dispara onda de choque ao redor da branca!' : ''
      }.`,
      actionLabel: hasMultiple
        ? `${cueSvg(nextId, 16)} TROCAR PARA: ${nextCue.shortName.toUpperCase()}`
        : undefined,
      onAction: hasMultiple
        ? () => {
            this.cycleCue();
            this.inspectActiveCueCard();
          }
        : undefined,
    });
  }

  private inspectSceneHit(hit: SceneInspectableHit): void {
    if (hit.kind === 'chalk') {
      this.applyCosmeticChalkJoke();
      this.openInspectorCard({
        kicker: 'ITEM DE QUINA INTERATIVO',
        kickerColor: '#60a5fa',
        title: 'GIZ AZUL DE BOTECO',
        iconHtml: trickSvg('bad_chalk', 26),
        desc: 'Cubo classico de giz apoiado na quina da moldura para dar moral antes da tacada.',
        effectText:
          'Deixa a ponteira do seu taco brilhando de giz novo e aumenta a pose de profissional em 1000%, mas altera 0% da fisica real do jogo.',
      });
      return;
    }
    if (hit.kind === 'trick') {
      if (hit.actor === 'player') {
        this.inspectSabotageSlot(hit.index);
      } else {
        this.inspectEnemyTrickOnRail(hit.id);
      }
      return;
    }
    if (hit.kind === 'ball') {
      this.inspectBallMutation(hit.ball);
      return;
    }
    if (hit.kind === 'pocket' || hit.kind === 'surface') {
      this.inspectTableFeature(hit);
      return;
    }
    if (hit.kind === 'pin') {
      const spiky = Boolean(hit.pin.spikes);
      this.openInspectorCard({
        kicker: spiky ? 'OBSTACULO PERIGOSO' : 'OBSTACULO DE MESA',
        kickerColor: spiky ? 'var(--danger)' : 'var(--cyan)',
        title: spiky ? 'PINO DE ESPINHOS' : 'PINO REBATEDOR DE FERRO',
        iconHtml: uiIcon(spiky ? 'warn' : 'dice', 24),
        desc: spiky
          ? 'Pilar cravado no meio do pano cercado de pontas metalicas.'
          : 'Pilar fixo de metal estilo fliperama de boteco no caminho das bolas.',
        effectText: spiky
          ? 'Se a Bola Branca bater neste pino com espinhos, conta como FALTA imediata (-1 Vida e Bola na Mao pro rival)! Outras bolas apenas ricocheteiam.'
          : 'Rebate qualquer bola com alta elasticidade, mudando rotas e permitindo tabelas criativas.',
      });
      return;
    }
    if (hit.kind === 'rail') {
      const spiky = hit.railKind === 'spikes';
      this.openInspectorCard({
        kicker: 'TABELA MUTANTE',
        kickerColor: spiky ? 'var(--danger)' : 'var(--cyan)',
        title: spiky ? 'TABELA DE ESPINHOS' : 'TABELA DE BORRACHA ELASTICA',
        iconHtml: uiIcon(spiky ? 'warn' : 'orbit_r', 24),
        desc: spiky
          ? 'Borda da mesa revestida com pregos enferrujados.'
          : 'Borda revestida com borracha vulcanizada de alta pressao.',
        effectText: spiky
          ? 'Encostar a Bola Branca nesta tabela causa FALTA (-1 Vida)! Bolas coloridas ricocheteiam normalmente.'
          : 'Multiplica o repique das bolas em 1.32x ao bater nesta tabela, acelerando tabelas longas.',
      });
      return;
    }
    if (hit.kind === 'lives') {
      if (hit.actor === 'player') {
        this.inspectPlayerStatusHud();
      } else {
        this.inspectOpponentDossier();
      }
      return;
    }
    if (hit.kind === 'coins') {
      this.openInspectorCard({
        kicker: 'ECONOMIA DA CAMPANHA',
        kickerColor: 'var(--amber-bright)',
        title: `SUAS FICHAS: $${this.state.cash}`,
        iconHtml: uiIcon('coin', 24),
        desc: 'Pilha fisica de moedas na quina da mesa que cresce conforme seu saldo na partida.',
        effectText:
          'Usadas no Balcao Clandestino entre as mesas para comprar bolas mutantes, tacos especiais, truques sujos, amuletos passivos e cura de vida.',
      });
      return;
    }
    if (hit.kind === 'opponent') {
      this.inspectOpponentDossier();
      return;
    }
    if (hit.kind === 'prop') {
      if (hit.propId === 'caramelo') {
        const hasCollar = this.state.relics.includes('caramelo_collar');
        this.openInspectorCard({
          kicker: 'MASCOTE DO BOTECO',
          kickerColor: 'var(--amber-bright)',
          title: 'CAO CARAMELO',
          iconHtml: relicSvg('caramelo_collar', 28),
          desc: 'Vira-lata sagrado vigiando a porta meia-aberta do porao.',
          effectText: hasCollar
            ? 'Voce possui a Coleira do Caramelo! Com 2 Vidas ou menos, ele rosna pro rival (tremendo a mira dele) e puxa suas bolas pro buraco!'
            : 'Reage aos impactos fortes na mesa. Se voce comprar o amuleto Coleira do Caramelo na loja, ele passa a ajudar quando voce estiver com 2 Vidas ou menos!',
        });
      } else if (hit.propId === 'cat') {
        this.openInspectorCard({
          kicker: 'AMBIENTE DO BOTECO',
          kickerColor: 'var(--ok-bright)',
          title: 'GATO DE RUA NOS ENGRADADOS',
          iconHtml: relicSvg('rabbit_foot', 28),
          desc: 'Felino noturno empoleirado nas caixas de cerveja observando cada tacada.',
          effectText:
            'Elemento cenografico do boteco. Dica tatica: o amuleto Pe de Coelho na loja garante sorte felina para anular a primeira falta de cada mesa.',
        });
      } else if (hit.propId === 'slot_machine') {
        this.openInspectorCard({
          kicker: 'AMBIENTE DO BOTECO',
          kickerColor: 'var(--amber-bright)',
          title: 'MAQUININHA CACA-NIQUEL',
          iconHtml: uiIcon('coin', 24),
          desc: 'Maquina clandestina piscando no fundo do salao ao estilo CloverPit.',
          effectText:
            'Para multiplicar suas moedas em jogo, use Bolas Dente de Ouro, o amuleto Dente de Ouro ou mire nas Cacapas Douradas (+$2 por bola)!',
        });
      } else {
        this.openInspectorCard({
          kicker: 'AMBIENTE DO BOTECO',
          kickerColor: 'var(--cyan)',
          title: 'MESA DE LITRAO E COPO AMERICANO',
          iconHtml: trickSvg('cachaca', 28),
          desc: 'Mesa plastica amarela classica de bar brasileiro.',
          effectText:
            'Elemento cenografico. No jogo, o truque Dose de Cachaca aumenta em +38% a potencia da sua tacada em troca de entortar levemente a vista no turno.',
        });
      }
    }
  }

  private createInitialRunState(loadout: LoadoutDef): RunState {
    const firstTable = TABLES[0];
    const firstOpp = OPPONENTS[0];
    const deck: BallMutationId[] = [...loadout.deck];

    const pockets: PocketState[] = firstTable.pockets.map((p, idx) => ({
      ...p,
      id: idx,
      lockedTurns: 0,
      boardBroken: false,
    }));

    return {
      stage: 1,
      maxStages: 4,
      cash: loadout.cash,
      playerLives: 3,
      playerMaxLives: 3,
      enemyLives: firstOpp.maxLives,
      enemyMaxLives: firstOpp.maxLives,
      playerDeck: deck,
      selectedDeckSlot: Math.max(0, deck.indexOf('classic')),
      cues: [loadout.cue],
      activeCueIdx: 0,
      playerItems: [...loadout.items],
      enemyItems: ['cachaca'],
      relics: [],
      rabbitFootReady: false,
      isBreakShot: true,
      ballInHand: false,
      sawActiveTurns: 0,
      playerMods: freshMods(),
      enemyMods: freshMods(),
      turn: 'player',
      phase: 'title',
      tableDef: firstTable,
      pockets,
      surfaces: firstTable.surfaces.map((s) => ({ ...s })),
      balls: buildRackBalls(firstTable, deck, 1),
      opponent: firstOpp,
      bossMutated: false,
      aimAngle: 0,
      spinTop: 0,
      spinSide: 0,
      pullPower: 0,
      cosmetics: { ...this.profile.cosmetics },
      statusBanner: '',
      opponentSpeech: firstOpp.introLine,
      shopOffers: [],
      rerollCost: 2,
      tableChoices: [],
      stats: {
        tablesWon: 0,
        ballsPocketed: 0,
        sabotagesUsed: 0,
        foulsForced: 0,
      },
    };
  }

  private tryLockHorizontalOrientation(): void {
    try {
      const ori = screen.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
      };
      ori?.lock?.('landscape')?.catch(() => {});
    } catch {
      // Browsers without orientation lock still render horizontal via #app.force-landscape
    }
  }

  private async toggleFullscreenLandscape(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        this.tryLockHorizontalOrientation();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      this.tryLockHorizontalOrientation();
    }
    this.scene3d.handleResize();
  }

  public startNewRun(loadoutId?: string): void {
    sound.unlock();
    this.tryLockHorizontalOrientation();
    this.clearPendingTimers();
    clearActiveRun();
    this.profile.runsPlayed++;
    savePersistentProfile(this.profile);

    const ld =
      LOADOUTS.find((l) => l.id === (loadoutId ?? this.chosenLoadoutId)) ?? LOADOUTS[0];
    this.chosenLoadoutId = ld.id;
    this.state = this.createInitialRunState(ld);
    this.startMatchOnTable(TABLES[0], OPPONENTS[0]);
  }

  public resumeSavedRun(saved: RunState): void {
    sound.unlock();
    this.tryLockHorizontalOrientation();
    this.clearPendingTimers();
    this.hideModal();
    this.hideInspector();
    this.clearWorldBadges();

    this.state = saved;
    this.state.cosmetics = { ...this.profile.cosmetics };
    this.syncSpinUi();
    this.syncPowerUi(0, false);
    this.scene3d.rebuildTable(this.state);
    this.scene3d.snapCamera45();
    this.syncCameraSnapButtons();
    this.updateHud();

    if (this.state.phase === 'shop') {
      this.showShopModal('CAMPANHA RETOMADA', 0);
      return;
    }
    if (this.state.phase === 'table_select') {
      this.renderTableSelectModal();
      return;
    }
    this.state.phase = 'player_aim';
    this.state.turn = 'player';
    this.updateHud();
    this.showToast(`CAMPANHA RETOMADA: MESA ${this.state.stage}/${this.state.maxStages}`, 3.6);
  }

  public startMatchOnTable(table: TableDef, opponent: OpponentDef): void {
    this.clearPendingTimers();
    this.hideModal();
    this.hideInspector();
    this.clearWorldBadges();
    this.state.cosmetics = { ...this.profile.cosmetics };

    this.state.tableDef = table;
    this.state.opponent = opponent;
    this.state.enemyMaxLives = opponent.maxLives;
    this.state.enemyLives = opponent.maxLives;
    this.state.bossMutated = false;
    this.state.isBreakShot = true;
    this.state.ballInHand = false;
    this.state.sawActiveTurns = 0;
    this.state.playerMods = freshMods();
    this.state.enemyMods = freshMods();
    this.state.rabbitFootReady = this.state.relics.includes('rabbit_foot');

    const pool: SabotageId[] = [
      'bad_chalk',
      'padlock',
      'smoke',
      'cachaca',
      'saw',
      'cigarette',
      'copo_sujo',
      'pano_bar',
      'super_potencia',
      'magnet_pulse',
    ];
    this.state.enemyItems = [];
    const itemCount = Math.min(3, this.state.stage);
    for (let i = 0; i < itemCount; i++) {
      this.state.enemyItems.push(pool[Math.floor(Math.random() * pool.length)]);
    }

    this.state.pockets = table.pockets.map((p, idx) => ({
      ...p,
      id: idx,
      lockedTurns: 0,
      boardBroken: false,
    }));
    this.state.surfaces = table.surfaces.map((s) => ({ ...s }));
    this.state.balls = buildRackBalls(table, this.state.playerDeck, this.state.stage);

    this.state.turn = 'player';
    this.state.phase = 'player_aim';
    this.state.aimAngle = 0;
    this.state.spinTop = 0;
    this.state.spinSide = 0;
    this.state.pullPower = 0;
    this.state.opponentSpeech = `${opponent.name}: "${opponent.introLine}"`;

    this.syncSpinUi();
    this.syncPowerUi(0, false);
    this.scene3d.rebuildTable(this.state);
    this.scene3d.snapCamera45();
    this.syncCameraSnapButtons();
    this.autoAimNearestValidBall();
    this.showToast(`MESA ${this.state.stage}: ${table.name.toUpperCase()}`, 2.4);

    // Brief on-screen item showcase for starting/newly drawn tricks resting on the moldura!
    if (this.state.stage === 1) {
      for (const pId of this.state.playerItems) {
        this.queueTrickShowcase('player', 'receive', pId, true);
      }
    }
    for (const eId of this.state.enemyItems) {
      this.queueTrickShowcase('enemy', 'receive', eId, true);
    }

    this.updateHud();
    saveActiveRun(this.state);
  }

  private autoAimNearestValidBall(): void {
    const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
    if (!cue) return;
    const playerBalls = this.state.balls.filter((b) => b.owner === 'player' && !b.pocketed);
    const eightBall = this.state.balls.find((b) => b.owner === 'eight' && !b.pocketed);
    const pool = playerBalls.length > 0 ? playerBalls : eightBall ? [eightBall] : [];
    if (pool.length === 0) return;

    // Prefer a ball with a clean unobstructed ray first!
    const cueDef = CUES[this.state.cues[this.state.activeCueIdx] ?? 'bar'];
    let best = pool[0];
    let bestScore = -1e9;
    for (const b of pool) {
      const d = Math.hypot(b.x - cue.x, b.y - cue.y);
      const ang = Math.atan2(b.y - cue.y, b.x - cue.x);
      const prev = computeAimPreview(
        cue,
        ang,
        this.state.balls,
        this.state.tableDef,
        520,
        40,
        0,
        0,
        this.state.pockets,
        this.state.surfaces,
        cueDef.cueMassMult,
        0.58
      );
      const cleanHit =
        !prev.hitSpikeHazard &&
        prev.hitBall !== null &&
        (prev.hitBall.id === b.id || prev.hitBall.owner === b.owner);
      const score = (cleanHit ? 500 : 0) - d;
      if (score > bestScore) {
        bestScore = score;
        best = b;
      }
    }
    this.state.aimAngle = Math.atan2(best.y - cue.y, best.x - cue.x);
  }

  private showToast(msg: string, duration = 4.6): void {
    const effDuration = duration < 3.5 ? Math.max(3.5, duration * 2.0) : duration;
    // Deduplicate identical top message
    if (this.toasts.length > 0 && this.toasts[this.toasts.length - 1].el.textContent === msg) {
      this.toasts[this.toasts.length - 1].ttl = effDuration;
      this.toasts[this.toasts.length - 1].el.style.opacity = '1';
      return;
    }
    while (this.toasts.length >= 4) {
      const old = this.toasts.shift();
      old?.el.remove();
    }
    const el = document.createElement('div');
    el.className = 'toast-item';
    el.textContent = msg;
    this.elToastStack.appendChild(el);
    this.toasts.push({ el, ttl: effDuration });
  }

  private spawnCallout(
    tableX: number,
    tableY: number,
    text: string,
    color = '#fde047',
    duration = 3.2
  ): void {
    const el = document.createElement('div');
    el.className = 'float-callout';
    el.style.color = color;
    el.textContent = text;
    this.elWorldOverlay.appendChild(el);
    this.callouts.push({
      el,
      tableX,
      tableY,
      rise: 0,
      ttl: duration,
      maxTtl: duration,
    });
  }

  private clearWorldBadges(): void {
    for (const el of this.badgeEls.values()) el.remove();
    this.badgeEls.clear();
  }

  private syncWorldOverlays(dt: number): void {
    // 1. Update toast queue timers with smooth fade-out in final 0.55s
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].ttl -= dt;
      if (this.toasts[i].ttl <= 0) {
        this.toasts[i].el.remove();
        this.toasts.splice(i, 1);
      } else {
        this.toasts[i].el.style.opacity = String(Math.min(1, this.toasts[i].ttl / 0.55));
      }
    }

    // 1b. Update brief on-screen Trick Receive / Use Showcase queue
    if (this.activeTrickTimer > 0) {
      this.activeTrickTimer -= dt;
      if (this.activeTrickTimer <= 0) {
        this.elTrickShowcase.innerHTML = '';
      }
    }
    if (this.activeTrickTimer <= 0 && this.trickQueue.length > 0) {
      const next = this.trickQueue.shift()!;
      const def = SABOTAGES[next.itemId];
      const auraCls = next.actor === 'player' ? 'player-aura' : 'enemy-aura';
      const animCls = next.action === 'use' ? 'anim-use' : 'anim-receive';
      const kicker =
        next.actor === 'player'
          ? next.action === 'use'
            ? 'VOCE USOU TRUQUE!'
            : 'VOCE RECEBEU TRUQUE'
          : next.action === 'use'
          ? `${this.state.opponent.name.toUpperCase()} USOU TRUQUE!`
          : `${this.state.opponent.name.toUpperCase()} RECEBEU TRUQUE`;

      this.elTrickShowcase.innerHTML = `
        <div class="trick-card ${auraCls} ${animCls}" style="--trick-dur:${next.duration}s">
          <div class="trick-icon-wrap">${trickSvg(next.itemId, 36)}</div>
          <div class="trick-meta">
            <span class="trick-kicker">${kicker}</span>
            <span class="trick-title">${def.name}</span>
            <span class="trick-sub">${def.desc}</span>
          </div>
        </div>
      `;
      this.activeTrickTimer = next.duration + 0.06;
    }

    // 2. Update 3D projected floating callouts (slower drift & longer display!)
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.ttl -= dt;
      c.rise += 12 * dt;
      if (c.ttl <= 0) {
        c.el.remove();
        this.callouts.splice(i, 1);
      } else {
        const proj = this.scene3d.projectTableToScreen(c.tableX, c.tableY, 20 + c.rise * 0.42);
        c.el.style.display = proj.visible ? 'block' : 'none';
        c.el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${(proj.y - c.rise * 0.45).toFixed(1)}px, 0) translate(-50%, -50%)`;
        c.el.style.opacity = String(Math.min(1, c.ttl / 0.65));
      }
    }

    // 3. Upright micro-badges above non-classic mutant balls so face-down textures never hide mutations!
    const hideBadges = this.elModal.classList.contains('visible');
    const seen = new Set<number>();
    for (const b of this.state.balls) {
      if (hideBadges || b.pocketed || b.mutation === 'classic' || b.owner === 'cue') continue;
      const mDef = BALL_MUTATIONS[b.mutation];
      if (!mDef.shortTag) continue;
      seen.add(b.id);

      let badge = this.badgeEls.get(b.id);
      if (!badge) {
        badge = document.createElement('div');
        badge.className = `mut-badge ${b.owner === 'enemy' ? 'enemy-b' : ''}`;
        badge.textContent = mDef.shortTag;
        badge.title = `${mDef.name}: ${mDef.desc}`;
        badge.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.inspectBallMutation(b);
        });
        this.elWorldOverlay.appendChild(badge);
        this.badgeEls.set(b.id, badge);
      } else {
        badge.className = `mut-badge ${b.owner === 'enemy' ? 'enemy-b' : ''}`;
      }

      const proj = this.scene3d.projectTableToScreen(b.x, b.y, b.radius * 2.15);
      badge.style.display = proj.visible ? 'block' : 'none';
      badge.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -135%)`;
    }

    for (const [id, el] of this.badgeEls.entries()) {
      if (!seen.has(id)) {
        el.remove();
        this.badgeEls.delete(id);
      }
    }

    // 4. 8-Ball-Pool-style 4-Way Drag Gizmo projected onto Cue Ball during Ball-in-Hand!
    const cueBall = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
    if (
      !hideBadges &&
      cueBall &&
      this.state.phase === 'player_aim' &&
      this.state.ballInHand &&
      this.state.pullPower < 0.02
    ) {
      const cProj = this.scene3d.projectTableToScreen(cueBall.x, cueBall.y, cueBall.radius * 2.5);
      this.elBihGizmo.style.display = cProj.visible ? 'inline-flex' : 'none';
      this.elBihGizmo.style.transform = `translate3d(${cProj.x.toFixed(1)}px, ${cProj.y.toFixed(1)}px, 0) translate(-50%, -140%)`;
    } else {
      this.elBihGizmo.style.display = 'none';
    }
  }

  private inspectBallMutation(b: Ball): void {
    const cue = this.state.balls.find((x) => x.owner === 'cue' && !x.pocketed);
    const pLeft = this.state.balls.filter((x) => x.owner === 'player' && !x.pocketed).length;

    if (b.owner === 'cue') {
      const cueDef = CUES[this.state.cues[this.state.activeCueIdx] ?? 'bar'];
      this.openInspectorCard({
        kicker: 'BOLA DE TACADA',
        kickerColor: 'var(--cyan)',
        title: 'BOLA BRANCA',
        iconHtml: uiIcon('aim_mode', 24),
        desc: this.state.ballInHand
          ? 'BOLA NA MAO ATIVA: arraste a Bola Branca livremente para qualquer ponto livre da mesa!'
          : 'Bola atingida pelo seu taco para impulsionar as demais bolas da mesa.',
        effectText: `Massa atual com ${cueDef.shortName}: ${cueDef.cueMassMult.toFixed(2)}x. Se a Bola Branca cair na cacapa ou bater em espinhos, voce sofre FALTA (-1 Vida e Bola na Mao para o rival).`,
      });
      return;
    }

    if (b.owner === 'eight') {
      const unlocked = pLeft === 0;
      const canAimNow =
        unlocked && this.state.phase === 'player_aim' && cue !== undefined;
      this.openInspectorCard({
        kicker: unlocked ? 'BOLA DECISIVA LIBERADA!' : 'BOLA DECISIVA BLOQUEADA',
        kickerColor: unlocked ? '#ffffff' : 'var(--danger)',
        title: 'BOLA 8 (BRILHO BRANCO)',
        iconHtml: ballMutationSvg('classic', 30, 'eight'),
        desc: unlocked
          ? 'Todas as suas bolas verdes ja foram encacapadas! A Bola 8 esta pronta para fechar a mesa.'
          : `Ainda restam ${pLeft} bola(s) verde(s) sua(s) na mesa antes de poder mirar ou derrubar a Bola 8.`,
        effectText: unlocked
          ? 'Encacapar a Bola 8 agora sem cometer falta vence a mesa imediatamente!'
          : 'ATENCAO: bater primeiro na Bola 8 gera falta (-1 Vida), e derrubar a Bola 8 antes de limpar suas bolas verdes custa 2 Vidas!',
        actionLabel: canAimNow ? `${uiIcon('aim_mode', 14)} MIRAR NA BOLA 8 AGORA` : undefined,
        onAction: canAimNow
          ? () => {
              if (cue) {
                this.state.aimAngle = Math.atan2(b.y - cue.y, b.x - cue.x);
                this.updateAimSafetyHud();
              }
              this.hideInspector();
            }
          : undefined,
      });
      return;
    }

    const mDef = BALL_MUTATIONS[b.mutation];
    const isPlayer = b.owner === 'player';
    const ownerTag = isPlayer ? 'SUA BOLA (BRILHO VERDE)' : 'BOLA DO RIVAL (BRILHO VERMELHO)';
    const ownerColor = isPlayer ? 'var(--ok-bright)' : 'var(--danger)';
    const canAimBall =
      this.state.phase === 'player_aim' &&
      cue !== undefined &&
      (isPlayer || b.mutation === 'ghost' || this.state.isBreakShot);

    const ruleImpact = isPlayer
      ? 'Alvo legal da sua tacada! Encacapar suas bolas verdes mantem seu turno ativo e aproxima a liberacao da Bola 8.'
      : b.mutation === 'ghost'
      ? 'Bola do rival, mas por ser Fantasma atravessa contatos sem gerar falta de primeiro toque!'
      : this.state.isBreakShot
      ? 'Bola do rival (no Estouro Inicial o primeiro contato e livre, mas fora do estouro bater nela primeiro gera FALTA e tira 1 Vida!).'
      : 'CUIDADO: acertar uma bola vermelha do rival primeiro gera FALTA (-1 Vida e Bola na Mao pro oponente)!';

    this.openInspectorCard({
      kicker: ownerTag,
      kickerColor: ownerColor,
      title: `${mDef.name.toUpperCase()} (BOLA #${b.num})`,
      iconHtml: ballMutationSvg(b.mutation, 30, isPlayer ? 'player' : 'enemy'),
      desc: `Massa fisica: ${b.mass.toFixed(2)}x · Raio: ${(b.radius / 7.2).toFixed(2)}x do padrao.`,
      effectText: `${mDef.desc} ${ruleImpact}`,
      actionLabel: canAimBall ? `${uiIcon('aim_mode', 14)} ALINHAR MIRA NESTA BOLA` : undefined,
      onAction: canAimBall
        ? () => {
            if (cue) {
              this.state.aimAngle = Math.atan2(b.y - cue.y, b.x - cue.x);
              this.updateAimSafetyHud();
            }
            this.hideInspector();
          }
        : undefined,
    });
  }

  private inspectTableFeature(
    feat: { kind: 'pocket'; pocket: PocketState } | { kind: 'surface'; surface: SurfaceZone }
  ): void {
    if (feat.kind === 'pocket') {
      const pk = feat.pocket;
      let kicker = 'CACAPA DA MOLDURA';
      let color = 'var(--amber-bright)';
      let title = 'CACAPA CLASSICA';
      let desc = 'Buraco esculpido na moldura de madeira da mesa.';
      let effect =
        'Engole qualquer bola que entrar no raio da boca. Encacapar bola verde sua mantem seu turno; derrubar a Bola Branca causa FALTA (-1 Vida).';

      if (pk.lockedTurns > 0) {
        kicker = 'CACAPA BLOQUEADA POR TRUQUE';
        color = 'var(--danger)';
        title = `CACAPA TRANCADA (${pk.lockedTurns} TURNO${pk.lockedTurns > 1 ? 'S' : ''})`;
        desc = 'Grade e cadeado de ferro presos na boca desta cacapa.';
        effect =
          'Nenhuma bola pode cair aqui! Qualquer bola que bater na boca rebate de volta para o pano ate o cadeado expirar.';
      } else if (pk.kind === 'portal') {
        kicker = 'CACAPA MUTANTE';
        color = 'var(--cyan)';
        title = 'CACAPA PORTAL';
        desc = 'Fenda espacial ligada ao outro portal desta mesa.';
        effect =
          'Nao elimina bolas: qualquer bola que entrar aqui e teleportada imediatamente para o portal par oposto mantendo a velocidade!';
      } else if (pk.kind === 'vortex') {
        kicker = 'CACAPA MUTANTE';
        color = 'var(--purple)';
        title = 'CACAPA VORTICE GRAVITACIONAL';
        desc = 'Redemoinho escuro na moldura com atracao gravitacional intensa.';
        effect =
          'Puxa fortemente a curva de qualquer bola que passar perto, facilitando encacapar bolas dificeis mas aumentando o risco de puxar a Bola Branca!';
      } else if (pk.kind === 'gold') {
        kicker = 'CACAPA BONUS';
        color = 'var(--amber-bright)';
        title = 'CACAPA DOURADA (+$2)';
        desc = 'Cacapa premiada com aro de latao reluzente.';
        effect =
          'Cada bola aliada encacapada neste buraco paga +$2 extras na hora para gastar no Balcao Clandestino!';
      } else if (pk.kind === 'jaw') {
        kicker = 'CACAPA MUTANTE';
        color = 'var(--danger)';
        title = 'CACAPA MANDIBULA';
        desc = 'Boca dentada faminta que rejeita tacadas fracas.';
        effect =
          'Bolas lentas sao cuspidas de volta para a mesa! Exige tacada firme e veloz para vencer os dentes e encacapar.';
      } else if (pk.kind === 'boarded') {
        kicker = pk.boardBroken ? 'CACAPA ARROMBADA' : 'CACAPA ENTUPIDA';
        color = pk.boardBroken ? 'var(--ok-bright)' : 'var(--amber)';
        title = pk.boardBroken ? 'CACAPA ARROMBADA (ABERTA)' : 'CACAPA PREGADA COM TABUAS';
        desc = pk.boardBroken
          ? 'As tabuas de madeira ja foram estilhacadas.'
          : 'Boca fechada com ripas de madeira pregadas.';
        effect = pk.boardBroken
          ? 'Funciona agora como uma cacapa aberta normal pelo resto da partida.'
          : 'Bloqueia bolas lentas, mas uma pancada forte quebra as tabuas de vez e reabre a cacapa!';
      }

      this.openInspectorCard({
        kicker,
        kickerColor: color,
        title,
        iconHtml: uiIcon(pk.lockedTurns > 0 ? 'warn' : 'coin', 24),
        desc,
        effectText: effect,
      });
      return;
    }

    const sz = feat.surface;
    let title = `MANCHA: ${sz.label.toUpperCase()}`;
    let color = 'var(--cyan)';
    let desc = 'Alteracao fisica sobre o feltro desta mesa.';
    let effect = '';
    if (sz.kind === 'beer') {
      color = 'var(--amber-bright)';
      desc = 'Poca umida e pegajosa de cerveja derramada no pano.';
      effect =
        'Multiplica o atrito por 2.65x, freando drasticamente bolas que atravessam a mancha (Bolas Fantasmas flutuam e ignoram).';
    } else if (sz.kind === 'ice') {
      color = 'var(--cyan)';
      desc = 'Placa congelada sobre o pano do porao.';
      effect =
        'Reduz o atrito a 0.24x do normal: qualquer bola que passar por cima desliza longe sem perder embalo!';
    } else if (sz.kind === 'sandpaper') {
      color = '#fb923c';
      desc = 'Remendo aspero de lixa colado sobre o feltro.';
      effect =
        'Amplifica em 2.4x a aderencia do efeito lateral (swerve/curva) e efeito de puxada/seguida da Bola Branca!';
    } else {
      color = 'var(--purple)';
      desc = 'Mancha escura e escorregadia de oleo de motor.';
      effect =
        'Desvia e entorta sutilmente a trajetoria de qualquer bola que cruze a mancha, exigindo cuidado redobrado na mira.';
    }

    this.openInspectorCard({
      kicker: 'MANCHA / SUPERFICIE NA MESA',
      kickerColor: color,
      title,
      iconHtml: uiIcon('palette', 24),
      desc,
      effectText: effect,
    });
  }

  private applyCosmeticChalkJoke(): void {
    sound.unlock();
    const pos = this.scene3d.triggerInteractiveChalk();
    sound.playChalkRub(pos.x);

    const lines = [
      'GIZ APLICADO NA PONTA: AGORA SEU TACO ESTA MAIS PROFISSIONAL!',
      'PONTA AZULADA COM CLASSE: SEU TACO ESTA MUITO MAIS PROFISSIONAL! (+0% EFEITO REAL)',
      'RITUAL DO GIZ CONCLUIDO: PROFISSIONALISMO +1000%, DIFERENCA NA FISICA: NENHUMA!',
      'GIZ DE QUINA APLICADO: AGORA VOCE PODE ERRAR COMO UM PROFISSIONAL!',
    ];
    const msg = lines[this.chalkJokeIdx % lines.length];
    this.chalkJokeIdx++;
    this.spawnCallout(pos.x, pos.y, 'MAIS PROFISSIONAL!', '#60a5fa', 4.0);
    this.showToast(msg, 5.4);
  }

  private bindControls(): void {
    window.addEventListener('pointerdown', () => sound.unlock(), { once: true });

    this.elBtnSpeed.addEventListener('click', () => {
      this.profile.fastSim = !this.profile.fastSim;
      savePersistentProfile(this.profile);
      this.syncSpeedButton();
      this.showToast(
        this.profile.fastSim
          ? 'VELOCIDADE 2X ATIVA: BOLAS E TURNO DO RIVAL ACELERADOS!'
          : 'VELOCIDADE 1X PADRAO ATIVA',
        2.0
      );
    });

    this.elBtnFullscreen.addEventListener('click', () => {
      void this.toggleFullscreenLandscape();
    });

    this.elBtnSound.addEventListener('click', () => {
      const muted = sound.toggleMute();
      this.profile.muted = muted;
      savePersistentProfile(this.profile);
      this.syncSoundButtonIcon();
    });

    this.elBtnHelp.addEventListener('click', () => {
      const fromTitle = this.state.phase === 'title';
      this.showCodexModal('rules', fromTitle ? 'title' : 'match');
    });

    this.elBtnPause.addEventListener('click', () => {
      if (this.state.phase === 'title') {
        this.showCosmeticsModal();
        return;
      }
      if (
        this.state.phase === 'shop' ||
        this.state.phase === 'table_select' ||
        this.state.phase === 'victory' ||
        this.state.phase === 'gameover'
      ) {
        return;
      }
      this.showPauseModal();
    });

    this.elBtnDeckPeek.addEventListener('click', () => {
      if (this.state.phase === 'title') return;
      this.showDeckPeekModal();
    });

    this.elBtnSpinToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setSpinPopoverOpen(!this.spinPopoverOpen);
    });
    this.elBtnSpinClose.addEventListener('click', () => this.setSpinPopoverOpen(false));
    this.elBtnSpinOk.addEventListener('click', () => this.setSpinPopoverOpen(false));

    this.elBtnCamMore.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setCamPopoverOpen(!this.camPopoverOpen);
    });
    this.elBtnCamClose.addEventListener('click', () => this.setCamPopoverOpen(false));

    this.elBtnSpinReset.addEventListener('click', () => {
      if (this.state.phase !== 'player_aim') return;
      this.state.spinTop = 0;
      this.state.spinSide = 0;
      this.syncSpinUi();
    });

    this.elBtnFineLeft.addEventListener('click', () => {
      if (this.state.phase !== 'player_aim') return;
      this.state.aimAngle -= 0.0045;
      this.updateAimSafetyHud();
    });

    this.elBtnFineRight.addEventListener('click', () => {
      if (this.state.phase !== 'player_aim') return;
      this.state.aimAngle += 0.0045;
      this.updateAimSafetyHud();
    });

    this.elBtnTouchMode.addEventListener('click', () => this.toggleTouchCamMode());
    this.elBtnWalkExit.addEventListener('click', () => {
      if (this.touchCamMode) this.toggleTouchCamMode();
    });
    this.elBtnWalk1P.addEventListener('click', () => {
      const now1P = this.scene3d.toggleFirstPersonWalk();
      this.syncWalk1PButton();
      this.syncCameraSnapButtons();
      this.showToast(
        now1P
          ? 'MODO 1ª PESSOA: USE O JOYSTICK PARA CAMINHAR PELO BOTECO!'
          : 'CAMERA ORBITAL LIVRE ATIVA',
        2.2
      );
    });
    this.elBtnZoomIn.addEventListener('click', () => {
      this.scene3d.zoomByFactor(0.8);
      this.syncCameraSnapButtons();
    });
    this.elBtnZoomOut.addEventListener('click', () => {
      this.scene3d.zoomByFactor(1.24);
      this.syncCameraSnapButtons();
    });

    // Virtual Analog Thumbstick (#walk-pad) for walking freely across the table & dive bar on mobile
    let walkPointerId: number | null = null;
    const updateWalkStick = (e: PointerEvent) => {
      const r = this.scene3d.elementRectLocal(this.elWalkPad);
      const p = this.scene3d.clientToLocal(e.clientX, e.clientY);
      const maxR = Math.max(18, r.width * 0.34);
      let dx = (p.x - r.cx) / maxR;
      let dy = (p.y - r.cy) / maxR;
      const mag = Math.hypot(dx, dy);
      if (mag > 1) {
        dx /= mag;
        dy /= mag;
      }
      this.walkStickX = dx;
      this.walkStickY = -dy;
      this.elWalkKnob.style.left = `${50 + dx * 32}%`;
      this.elWalkKnob.style.top = `${50 + dy * 32}%`;
    };
    const resetWalkStick = (e?: PointerEvent) => {
      if (e && walkPointerId !== null && e.pointerId !== walkPointerId) return;
      walkPointerId = null;
      this.walkStickX = 0;
      this.walkStickY = 0;
      this.elWalkKnob.style.left = '50%';
      this.elWalkKnob.style.top = '50%';
    };
    this.elWalkPad.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      walkPointerId = e.pointerId;
      this.elWalkPad.setPointerCapture(e.pointerId);
      updateWalkStick(e);
    });
    this.elWalkPad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== walkPointerId) return;
      e.stopPropagation();
      updateWalkStick(e);
    });
    this.elWalkPad.addEventListener('pointerup', resetWalkStick);
    this.elWalkPad.addEventListener('pointercancel', resetWalkStick);

    this.elBtnSnap45.addEventListener('click', () => {
      this.scene3d.snapCamera45();
      this.syncWalk1PButton();
      this.syncCameraSnapButtons();
    });
    this.elBtnSnapCue.addEventListener('click', () => {
      const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
      this.scene3d.snapCameraCue(this.state.aimAngle, cue);
      this.syncWalk1PButton();
      this.syncCameraSnapButtons();
    });
    this.elBtnSnapTop.addEventListener('click', () => {
      this.scene3d.snapCameraTop();
      this.syncWalk1PButton();
      this.syncCameraSnapButtons();
    });
    this.elBtnSnapWest.addEventListener('click', () => {
      this.scene3d.snapCameraSide('west');
      this.syncWalk1PButton();
      this.syncCameraSnapButtons();
    });
    this.elBtnSnapNorth.addEventListener('click', () => {
      this.scene3d.snapCameraSide('north');
      this.syncWalk1PButton();
      this.syncCameraSnapButtons();
    });
    this.elBtnSnapEast.addEventListener('click', () => {
      this.scene3d.snapCameraSide('east');
      this.syncWalk1PButton();
      this.syncCameraSnapButtons();
    });
    this.elBtnOrbitLeft.addEventListener('click', () => {
      this.scene3d.orbitStepSmooth(-Math.PI / 4);
      this.syncCameraSnapButtons();
    });
    this.elBtnOrbitRight.addEventListener('click', () => {
      this.scene3d.orbitStepSmooth(Math.PI / 4);
      this.syncCameraSnapButtons();
    });
    this.elBtnSnapBar.addEventListener('click', () => {
      const spot = this.scene3d.snapCameraBotecoTour();
      this.syncWalk1PButton();
      this.syncCameraSnapButtons();
      this.showToast(`CAMERA BOTECO: ${spot}`, 1.9);
    });

    this.elInspector.addEventListener('pointerdown', (e) => e.stopPropagation());

    this.elVsPlayerCard.addEventListener('click', () => {
      if (this.state.phase === 'title') return;
      this.inspectPlayerStatusHud();
    });
    document.getElementById('vs-center')?.addEventListener('click', () => {
      if (this.state.phase === 'title') return;
      this.inspectCurrentTableHud();
    });
    this.elVsEnemyCard.addEventListener('click', (e) => {
      if (this.state.phase === 'title') return;
      if ((e.target as HTMLElement).closest('.top-util-btns')) return;
      this.inspectOpponentDossier();
    });

    this.elBtnCue.addEventListener('click', () => this.inspectActiveCueCard());

    // 1. Canvas Pointer: 2-Finger Pinch/Pan, 1-Finger Free Look/Orbit (in CAM mode or outside table), Chalk/Tricks, Ball-in-Hand, and Angry Birds Slingshot!
    let aimingPointerId: number | null = null;
    let camLookPointerId: number | null = null;
    let lastLookX = 0;
    let lastLookY = 0;
    let draggingCueBall = false;
    let slingshotActive = false;
    let slingshotCancelled = false;
    let slingshotStartCueDist = 0;
    let lastAimClientX = 0;
    let downClientX = 0;
    let downClientY = 0;
    let downRawClientX = 0;
    let downRawClientY = 0;
    let downAimAngle = 0;
    let pointerTravel = 0;
    let holdInspectTimer: number | null = null;
    let holdInspectFired = false;
    const canvasPointers = new Map<number, { x: number; y: number }>();
    let pinchLastDist = 0;
    let pinchLastMidX = 0;
    let pinchLastMidY = 0;

    const clearHoldInspectTimer = () => {
      if (holdInspectTimer !== null) {
        clearTimeout(holdInspectTimer);
        holdInspectTimer = null;
      }
    };

    const syncPinchBaseline = () => {
      const pts = Array.from(canvasPointers.values());
      if (pts.length >= 2) {
        pinchLastDist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        pinchLastMidX = (pts[0].x + pts[1].x) * 0.5;
        pinchLastMidY = (pts[0].y + pts[1].y) * 0.5;
      }
    };

    const releaseCanvasDragState = () => {
      clearHoldInspectTimer();
      holdInspectFired = false;
      canvasPointers.clear();
      aimingPointerId = null;
      camLookPointerId = null;
      draggingCueBall = false;
      slingshotActive = false;
      slingshotCancelled = false;
      resetWalkStick();
      this.syncPowerUi(0, false);
      this.scene3d.controls.enabled = !this.scene3d.walkFirstPerson;
    };

    window.addEventListener('blur', releaseCanvasDragState);

    this.scene3d.canvas.addEventListener('pointerdown', (e) => {
      this.hideInspector();
      if (this.spinPopoverOpen) {
        this.setSpinPopoverOpen(false);
      }
      if (this.camPopoverOpen) {
        this.setCamPopoverOpen(false);
      }

      // Right-click cancels active Slingshot pull, Spacebar charging, or Padlock selection!
      if (e.button === 2) {
        if (slingshotActive && this.state.pullPower > 0.02) {
          slingshotCancelled = true;
          slingshotActive = false;
          aimingPointerId = null;
          this.syncPowerUi(0, false);
          this.showToast('TACADA CANCELADA', 1.2);
        }
        if (this.spaceCharging) {
          this.spaceCharging = false;
          this.syncPowerUi(0, false);
          this.showToast('TACADA CANCELADA', 1.2);
        }
        if (this.state.phase === 'selecting_pocket') {
          this.cancelPocketSelection();
        } else if (this.state.phase === 'selecting_stain') {
          this.finishStainSelection(true);
        }
        return;
      }

      const locDown = this.scene3d.clientToLocal(e.clientX, e.clientY);
      canvasPointers.set(e.pointerId, { x: locDown.x, y: locDown.y });
      if (canvasPointers.size >= 2) {
        clearHoldInspectTimer();
        if (draggingCueBall) {
          draggingCueBall = false;
          this.scene3d.controls.enabled = !this.scene3d.walkFirstPerson;
        }
        if (slingshotActive) {
          slingshotActive = false;
          this.syncPowerUi(0, false);
        }
        aimingPointerId = null;
        camLookPointerId = null;
        syncPinchBaseline();
        return;
      }

      downClientX = locDown.x;
      downClientY = locDown.y;
      downRawClientX = e.clientX;
      downRawClientY = e.clientY;
      downAimAngle = this.state.aimAngle;
      pointerTravel = 0;
      holdInspectFired = false;
      clearHoldInspectTimer();

      if (this.state.phase === 'selecting_stain' && e.button === 0) {
        const pt = this.scene3d.screenToTable(e.clientX, e.clientY);
        if (pt && pointInPolygon(pt[0], pt[1], this.state.tableDef.polygon)) {
          this.applyRandomDirtyCupAt('player', pt[0], pt[1], this.pendingStainSlotIdx);
        } else {
          this.showToast('TOQUE DENTRO DO PANO DA MESA PARA VIRAR O COPO SUJO!', 1.8);
        }
        return;
      }

      if (this.state.phase === 'selecting_pocket' && e.button === 0) {
        const pk = this.scene3d.findClosestPocketAtScreen(
          e.clientX,
          e.clientY,
          this.state.pockets
        );
        if (
          pk &&
          pk.kind !== 'portal' &&
          pk.lockedTurns <= 0 &&
          !(pk.kind === 'boarded' && !pk.boardBroken)
        ) {
          this.applyPadlockToPocket(pk);
        } else {
          this.showToast('ESCOLHA UMA CACAPA ABERTA VALIDA (OU CANCELE ABAIXO)', 1.8);
        }
        return;
      }

      if (e.button === 0 && this.state.phase === 'player_aim') {
        // Priority A: Interactive Chalk Cube on the front-left corner of the table moldura!
        if (this.scene3d.isInteractiveChalkAtScreen(e.clientX, e.clientY)) {
          this.inspectSceneHit({ kind: 'chalk' });
          return;
        }

        // Priority A2: Upright 3D Trick Props standing on the table moldura (Green = Yours, Red = Opponent's)!
        const hitTrick = this.scene3d.findTrickPropAtScreen(e.clientX, e.clientY);
        if (hitTrick) {
          this.inspectSceneHit({
            kind: 'trick',
            actor: hitTrick.actor,
            index: hitTrick.index,
            id: hitTrick.id,
          });
          return;
        }

        const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
        const pt = this.scene3d.screenToTable(e.clientX, e.clientY);

        // Priority B: Grabbing Cue Ball during Ball-in-Hand (works even in CAMERA touch mode!)
        if (this.state.ballInHand && cue && pt && Math.hypot(pt[0] - cue.x, pt[1] - cue.y) < 25) {
          aimingPointerId = e.pointerId;
          draggingCueBall = true;
          slingshotActive = false;
          this.scene3d.controls.enabled = false;
          return;
        }

        // Start mobile Press-and-Hold (340ms) inspector timer for ANY 3D element (ball, stain, pocket, pin, rail, rival, prop)!
        holdInspectTimer = window.setTimeout(() => {
          holdInspectTimer = null;
          if (pointerTravel >= 10 || canvasPointers.size !== 1 || draggingCueBall) return;
          const hit = this.scene3d.findInspectableAtScreen(
            downRawClientX,
            downRawClientY,
            this.state
          );
          if (hit) {
            holdInspectFired = true;
            slingshotCancelled = true;
            slingshotActive = false;
            aimingPointerId = null;
            camLookPointerId = null;
            this.syncPowerUi(0, false);
            this.state.aimAngle = downAimAngle;
            this.updateAimSafetyHud();
            this.inspectSceneHit(hit);
          }
        }, 340);

        // Priority C1: Free Camera / Walk Mode OR Touching outside the table in the boteco background -> 1-finger 360° Free Look / Orbit!
        const outsideTableInAim =
          !this.touchCamMode &&
          this.scene3d.activeSnap !== 'cue' &&
          !this.scene3d.isPointNearTableOrCue(e.clientX, e.clientY, cue);
        if (this.touchCamMode || this.scene3d.walkFirstPerson || outsideTableInAim) {
          if (e.pointerType === 'touch' || this.scene3d.walkFirstPerson || outsideTableInAim) {
            camLookPointerId = e.pointerId;
            lastLookX = locDown.x;
            lastLookY = locDown.y;
            return;
          }
        }

        // Priority C2: Click on/near table to position the Cue Stick, and Press + Drag to stretch Slingshot like Angry Birds!
        if (!this.touchCamMode && cue) {
          aimingPointerId = e.pointerId;
          lastAimClientX = locDown.x;
          draggingCueBall = false;
          slingshotActive = true;
          slingshotCancelled = false;
          this.syncPowerUi(0, false);

          if (pt && this.scene3d.activeSnap !== 'cue') {
            const dx0 = pt[0] - cue.x;
            const dy0 = pt[1] - cue.y;
            const d0 = Math.hypot(dx0, dy0);
            slingshotStartCueDist = d0;
            if (d0 > 5) {
              // Position the CUE STICK on the clicked side of the cue ball!
              this.state.aimAngle = Math.atan2(-dy0, -dx0);
              this.updateAimSafetyHud();
            }
          } else {
            slingshotStartCueDist = 0;
          }
        }
        return;
      }

      // During ball simulation or opponent's turn, hold/tap also inspects any element while drag orbits!
      if (e.button === 0) {
        holdInspectTimer = window.setTimeout(() => {
          holdInspectTimer = null;
          if (pointerTravel >= 10 || canvasPointers.size !== 1) return;
          const hit = this.scene3d.findInspectableAtScreen(
            downRawClientX,
            downRawClientY,
            this.state
          );
          if (hit) {
            holdInspectFired = true;
            camLookPointerId = null;
            this.inspectSceneHit(hit);
          }
        }, 340);
      }
      if (e.button === 0 && (e.pointerType === 'touch' || this.touchCamMode || this.scene3d.walkFirstPerson)) {
        camLookPointerId = e.pointerId;
        lastLookX = locDown.x;
        lastLookY = locDown.y;
      }
    });

    window.addEventListener('pointermove', (e) => {
      this.syncCameraSnapButtons();
      const locMove = this.scene3d.clientToLocal(e.clientX, e.clientY);
      if (
        this.state.phase === 'player_aim' &&
        aimingPointerId === null &&
        camLookPointerId === null &&
        e.target === this.scene3d.canvas
      ) {
        const overInteractive =
          this.scene3d.isInteractiveChalkAtScreen(e.clientX, e.clientY) ||
          this.scene3d.findTrickPropAtScreen(e.clientX, e.clientY) !== null;
        this.scene3d.canvas.style.cursor = overInteractive ? 'pointer' : 'grab';
      }

      if (
        e.pointerType === 'mouse' &&
        (e.buttons & 1) === 0 &&
        (aimingPointerId !== null || camLookPointerId !== null)
      ) {
        releaseCanvasDragState();
        return;
      }

      if (canvasPointers.has(e.pointerId)) {
        canvasPointers.set(e.pointerId, { x: locMove.x, y: locMove.y });
        pointerTravel = Math.max(
          pointerTravel,
          Math.hypot(locMove.x - downClientX, locMove.y - downClientY)
        );
        if (pointerTravel >= 10) {
          clearHoldInspectTimer();
        }
      }

      // Two-Finger Touch Gesture anywhere on canvas: Pinch to Zoom + 2-Finger Drag to Move/Pan!
      if (canvasPointers.size >= 2 && canvasPointers.has(e.pointerId)) {
        const pts = Array.from(canvasPointers.values());
        const dist = Math.max(8, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;

        if (pinchLastDist > 0) {
          const ratio = pinchLastDist / dist;
          if (Math.abs(ratio - 1) > 0.004) {
            this.scene3d.zoomByFactor(Math.max(0.88, Math.min(1.14, ratio)));
          }
          const dMidX = midX - pinchLastMidX;
          const dMidY = midY - pinchLastMidY;
          if (Math.hypot(dMidX, dMidY) > 0.4) {
            this.scene3d.panBy(-dMidX * 1.15, dMidY * 1.15);
          }
          this.syncCameraSnapButtons();
        }
        pinchLastDist = dist;
        pinchLastMidX = midX;
        pinchLastMidY = midY;
        return;
      }

      // One-Finger Free Camera Look / Orbit!
      if (camLookPointerId === e.pointerId && canvasPointers.size === 1) {
        const dx = locMove.x - lastLookX;
        const dy = locMove.y - lastLookY;
        lastLookX = locMove.x;
        lastLookY = locMove.y;
        if (Math.abs(dx) > 0.1 || Math.abs(dy) > 0.1) {
          this.scene3d.lookOrOrbitByScreenDelta(dx, dy);
          this.syncCameraSnapButtons();
        }
        return;
      }

      if (
        aimingPointerId === e.pointerId &&
        canvasPointers.size === 1 &&
        this.state.phase === 'player_aim'
      ) {
        if (draggingCueBall && this.state.ballInHand) {
          const pt = this.scene3d.screenToTable(e.clientX, e.clientY);
          const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
          if (pt && cue) {
            if (
              isValidCueBallPlacement(
                pt[0],
                pt[1],
                this.state.tableDef,
                this.state.balls,
                this.state.pockets
              )
            ) {
              cue.x = pt[0];
              cue.y = pt[1];
              this.updateAimSafetyHud();
            } else {
              const near = findSafeSpotNear(
                pt[0],
                pt[1],
                this.state.tableDef,
                this.state.balls,
                this.state.pockets,
                'cue',
                36
              );
              if (near) {
                cue.x = near[0];
                cue.y = near[1];
                this.updateAimSafetyHud();
              }
            }
          }
          return;
        }

        if (slingshotActive && !slingshotCancelled && !this.touchCamMode) {
          if (this.scene3d.activeSnap === 'cue') {
            // Behind-cue camera: horizontal drag steers angle, downward pull stretches slingshot!
            const dx = locMove.x - lastAimClientX;
            lastAimClientX = locMove.x;
            this.state.aimAngle += dx * 0.0042;
            const pullPx = locMove.y - downClientY;
            const norm = Math.max(0, Math.min(1, (pullPx - 10) / 135));
            this.syncPowerUi(norm, false);
          } else {
            const pt = this.scene3d.screenToTable(e.clientX, e.clientY);
            const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
            if (pt && cue) {
              const dx = pt[0] - cue.x;
              const dy = pt[1] - cue.y;
              const curDist = Math.hypot(dx, dy);
              if (curDist > 5) {
                // Keep cue stick aligned with cursor behind the cue ball (slingshot steering!)
                this.state.aimAngle = Math.atan2(-dy, -dx);
              }
              const maxSpan = Math.max(72, Math.min(135, 255 - slingshotStartCueDist * 0.45));
              const pullOut = curDist - slingshotStartCueDist - 6;
              const norm = pointerTravel < 8 ? 0 : Math.max(0, Math.min(1, pullOut / maxSpan));
              this.syncPowerUi(norm, false);
            }
          }
        }
      }
    });

    const endAimPointer = (e: PointerEvent) => {
      const wasTracked =
        canvasPointers.has(e.pointerId) ||
        aimingPointerId === e.pointerId ||
        camLookPointerId === e.pointerId;
      if (!wasTracked) return;

      clearHoldInspectTimer();
      const alreadyInspectedOnHold = holdInspectFired;
      holdInspectFired = false;

      const wasQuickTap =
        !alreadyInspectedOnHold &&
        e.type === 'pointerup' &&
        e.button === 0 &&
        pointerTravel < 10 &&
        !draggingCueBall &&
        this.state.phase !== 'selecting_pocket' &&
        this.state.phase !== 'selecting_stain' &&
        this.state.phase !== 'title';

      const shouldFireSlingshot =
        !alreadyInspectedOnHold &&
        e.type === 'pointerup' &&
        e.button === 0 &&
        slingshotActive &&
        !slingshotCancelled &&
        !draggingCueBall &&
        pointerTravel >= 10 &&
        this.state.pullPower >= 0.08 &&
        this.state.phase === 'player_aim';
      const shotPower = this.state.pullPower;

      canvasPointers.delete(e.pointerId);
      if (canvasPointers.size >= 2) {
        syncPinchBaseline();
      } else {
        pinchLastDist = 0;
      }

      if (camLookPointerId === e.pointerId) {
        camLookPointerId = null;
      }

      if (aimingPointerId === e.pointerId) {
        aimingPointerId = null;
        slingshotActive = false;
        slingshotCancelled = false;
        if (draggingCueBall) {
          draggingCueBall = false;
          this.scene3d.controls.enabled = !this.scene3d.walkFirstPerson;
        }
      }

      this.syncPowerUi(0, false);

      if (shouldFireSlingshot) {
        this.executePlayerShot(shotPower);
        return;
      }

      if (wasQuickTap && e.target === this.scene3d.canvas) {
        const hit = this.scene3d.findInspectableAtScreen(e.clientX, e.clientY, this.state);
        if (hit) {
          if (this.state.phase === 'player_aim') {
            this.state.aimAngle = downAimAngle;
            this.updateAimSafetyHud();
          }
          this.inspectSceneHit(hit);
        }
      }
    };
    window.addEventListener('pointerup', endAimPointer);
    window.addEventListener('pointercancel', endAimPointer);

    // 2. Fine Aim Gear Wheel
    let fineActive = false;
    let fineLastY = 0;
    this.elFineWheel.addEventListener('pointerdown', (e) => {
      if (this.state.phase !== 'player_aim') return;
      fineActive = true;
      fineLastY = this.scene3d.clientToLocal(e.clientX, e.clientY).y;
      this.elFineWheel.setPointerCapture(e.pointerId);
    });
    this.elFineWheel.addEventListener('pointermove', (e) => {
      if (!fineActive || this.state.phase !== 'player_aim') return;
      const ly = this.scene3d.clientToLocal(e.clientX, e.clientY).y;
      const dy = ly - fineLastY;
      fineLastY = ly;
      this.state.aimAngle += dy * 0.0024;
      this.updateAimSafetyHud();
    });
    const endFine = () => {
      fineActive = false;
    };
    this.elFineWheel.addEventListener('pointerup', endFine);
    this.elFineWheel.addEventListener('pointercancel', endFine);

    // 3. Spin Pad
    let spinActive = false;
    const updateSpinFromEvent = (e: PointerEvent) => {
      const r = this.scene3d.elementRectLocal(this.elSpinPad);
      const p = this.scene3d.clientToLocal(e.clientX, e.clientY);
      const maxR = Math.max(14, r.width * 0.42);
      let dx = (p.x - r.cx) / maxR;
      let dy = (p.y - r.cy) / maxR;
      const mag = Math.hypot(dx, dy);
      if (mag > 1) {
        dx /= mag;
        dy /= mag;
      }
      this.state.spinSide = dx;
      this.state.spinTop = -dy;
      this.syncSpinUi();
    };

    this.elSpinPad.addEventListener('pointerdown', (e) => {
      if (this.state.phase !== 'player_aim') return;
      spinActive = true;
      this.elSpinPad.setPointerCapture(e.pointerId);
      updateSpinFromEvent(e);
    });
    this.elSpinPad.addEventListener('pointermove', (e) => {
      if (!spinActive || this.state.phase !== 'player_aim') return;
      updateSpinFromEvent(e);
    });
    const endSpin = () => {
      spinActive = false;
    };
    this.elSpinPad.addEventListener('pointerup', endSpin);
    this.elSpinPad.addEventListener('pointercancel', endSpin);
    this.elSpinPad.addEventListener('dblclick', () => {
      this.state.spinTop = 0;
      this.state.spinSide = 0;
      this.syncSpinUi();
    });

    // 4. Power Pull Track with Side-Drag Cancel!
    let pullingCue = false;
    let pullCancelled = false;
    const updatePullFromEvent = (e: PointerEvent) => {
      const r = this.scene3d.elementRectLocal(this.elPowerTrack);
      const p = this.scene3d.clientToLocal(e.clientX, e.clientY);
      pullCancelled = Math.abs(p.x - r.cx) > 54;
      const norm = Math.max(0, Math.min(1, (p.y - r.top) / Math.max(1, r.height)));
      this.syncPowerUi(pullCancelled ? 0 : norm, pullCancelled);
    };

    this.elPowerTrack.addEventListener('pointerdown', (e) => {
      if (this.state.phase !== 'player_aim') return;
      pullingCue = true;
      pullCancelled = false;
      this.elPowerTrack.setPointerCapture(e.pointerId);
      updatePullFromEvent(e);
    });
    this.elPowerTrack.addEventListener('pointermove', (e) => {
      if (!pullingCue || this.state.phase !== 'player_aim') return;
      updatePullFromEvent(e);
    });
    const releasePull = () => {
      if (!pullingCue) return;
      pullingCue = false;
      const wasCancelled = pullCancelled;
      const p = this.state.pullPower;
      pullCancelled = false;
      this.syncPowerUi(0, false);
      if (wasCancelled) {
        this.showToast('TACADA CANCELADA', 1.1);
        return;
      }
      if (this.state.phase === 'player_aim' && p >= 0.08) {
        this.executePlayerShot(p);
      }
    };
    this.elPowerTrack.addEventListener('pointerup', releasePull);
    this.elPowerTrack.addEventListener('pointercancel', () => {
      pullingCue = false;
      pullCancelled = false;
      this.syncPowerUi(0, false);
    });

    // 5. Desktop Keyboard Controls (strictly guarded when a Modal is open!)
    window.addEventListener('keydown', (e) => {
      const modalOpen = this.elModal.classList.contains('visible');
      if (modalOpen) {
        if (e.code === 'Escape' && this.state.phase === 'player_aim') {
          this.hideModal();
        }
        return;
      }

      this.keysDown.add(e.code);
      if (e.code === 'Escape') {
        if (this.spaceCharging || pullingCue || slingshotActive) {
          this.spaceCharging = false;
          pullingCue = false;
          slingshotCancelled = true;
          slingshotActive = false;
          aimingPointerId = null;
          this.syncPowerUi(0, false);
          this.showToast('TACADA CANCELADA', 1.1);
        } else if (this.state.phase === 'selecting_pocket') {
          this.cancelPocketSelection();
        } else if (this.state.phase === 'selecting_stain') {
          this.finishStainSelection(true);
        } else if (this.elInspector.classList.contains('visible')) {
          this.hideInspector();
        } else if (this.state.phase === 'player_aim') {
          this.showPauseModal();
        }
      } else if (e.code === 'KeyR') {
        this.scene3d.snapCamera45();
        this.syncCameraSnapButtons();
        this.showToast('CAMERA: VISAO AEREA 45°', 1.2);
      } else if (e.code === 'KeyC') {
        this.toggleTouchCamMode();
      } else if (e.code === 'KeyX') {
        this.cycleCue();
      } else if (e.code === 'Space' && this.state.phase === 'player_aim') {
        e.preventDefault();
        if (!this.spaceCharging) {
          this.spaceCharging = true;
          this.spaceChargeDir = 1;
        }
      } else if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code)) {
        const idx = Number(e.code.replace('Digit', '')) - 1;
        if (this.state.phase === 'player_aim' && this.state.playerItems[idx]) {
          this.inspectSabotageSlot(idx);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
      if (e.code === 'Space' && this.spaceCharging) {
        this.spaceCharging = false;
        const p = this.state.pullPower;
        this.syncPowerUi(0, false);
        if (this.state.phase === 'player_aim' && p >= 0.08) {
          this.executePlayerShot(p);
        }
      }
    });
  }

  private cancelPocketSelection(): void {
    if (this.state.phase === 'selecting_pocket') {
      this.state.phase = 'player_aim';
      this.showToast('CADEADO GUARDADO DE VOLTA NA BANDEJA', 1.4);
      this.updateHud();
    }
  }

  private buildBaseTrickAnimContext(extra: TrickUseAnimContext = {}): TrickUseAnimContext {
    const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
    return {
      cueX: cue ? cue.x : -160,
      cueY: cue ? cue.y : 0,
      aimAngle: this.state.aimAngle,
      ...extra,
    };
  }

  private applyRandomDirtyCupAt(
    actor: 'player' | 'enemy',
    tx: number,
    ty: number,
    playerSlotIdx = -1
  ): void {
    const pool: SurfaceKind[] = ['beer', 'oil', 'ice', 'sandpaper'];
    const rolled = pool[Math.floor(Math.random() * pool.length)];
    const meta: Record<SurfaceKind, { label: string; hexStr: string; hexNum: number }> = {
      beer: { label: 'CERVEJA', hexStr: '#f59e0b', hexNum: 0xf59e0b },
      oil: { label: 'OLEO', hexStr: '#c084fc', hexNum: 0xc084fc },
      ice: { label: 'GELO', hexStr: '#22d3ee', hexNum: 0x22d3ee },
      sandpaper: { label: 'LIXA', hexStr: '#fb923c', hexNum: 0xfb923c },
    };
    const m = meta[rolled];

    if (actor === 'player') {
      const idx =
        playerSlotIdx >= 0 && this.state.playerItems[playerSlotIdx] === 'copo_sujo'
          ? playerSlotIdx
          : this.state.playerItems.indexOf('copo_sujo');
      sound.playSabotage('copo_sujo');
      this.state.stats.sabotagesUsed++;
      if (idx >= 0) {
        this.scene3d.triggerTrickUse3D(
          'player',
          idx,
          'copo_sujo',
          this.buildBaseTrickAnimContext({
            targetX: tx,
            targetY: ty,
            stainColorHex: m.hexNum,
          })
        );
        this.queueTrickShowcase('player', 'use', 'copo_sujo');
        this.state.playerItems.splice(idx, 1);
      }
      this.state.phase = 'player_aim';
      this.pendingStainSlotIdx = -1;
      this.state.enemyMods.extraJitter += 0.025;
    } else {
      this.lastTrickAnimCtx = this.buildBaseTrickAnimContext({
        targetX: tx,
        targetY: ty,
        stainColorHex: m.hexNum,
      });
    }

    this.state.surfaces.push({
      kind: rolled,
      x: tx,
      y: ty,
      rx: 66,
      ry: 40,
      label: m.label,
    });
    this.scene3d.rebuildSurfaces(this.state.surfaces);
    this.scene3d.spawnBurst(tx, ty, m.hexStr, 18);
    this.showToast(
      actor === 'player'
        ? `COPO SUJO DERRAMADO: SURGIU MANCHA ALEATORIA (${m.label})!`
        : `${this.state.opponent.name.toUpperCase()} VIROU UM COPO SUJO NA MESA!`,
      2.6
    );
    this.updateHud();
  }

  private finishStainSelection(cancelled = false): void {
    if (this.state.phase !== 'selecting_stain') return;
    this.state.phase = 'player_aim';
    this.pendingStainSlotIdx = -1;
    if (cancelled) {
      this.showToast('COPO SUJO GUARDADO DE VOLTA NA BANDEJA', 1.4);
    }
    this.updateHud();
  }

  private aimAtScreenPoint(clientX: number, clientY: number): void {
    const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
    if (!cue) return;
    const pt = this.scene3d.screenToTable(clientX, clientY);
    if (!pt) return;
    const dx = pt[0] - cue.x;
    const dy = pt[1] - cue.y;
    if (Math.hypot(dx, dy) > 5) {
      this.state.aimAngle = Math.atan2(dy, dx);
      this.updateAimSafetyHud();
    }
  }

  public toggleTouchCamMode(): void {
    this.touchCamMode = !this.touchCamMode;
    if (!this.touchCamMode && this.scene3d.walkFirstPerson) {
      this.scene3d.snapCamera45();
    }
    this.scene3d.setTouchCameraMode(this.touchCamMode);
    this.walkStickX = 0;
    this.walkStickY = 0;
    this.elWalkKnob.style.left = '50%';
    this.elWalkKnob.style.top = '50%';
    this.elWalkHud.classList.toggle('visible', this.touchCamMode);
    this.syncWalk1PButton();
    this.syncCameraSnapButtons();
    this.elBtnTouchMode.innerHTML = this.touchCamMode
      ? `${uiIcon('aim_mode', 13)}<span>SAIR CAM</span>`
      : `${uiIcon('walk', 14)}<span>ANDAR/CAM</span>`;
    this.elBtnTouchMode.classList.toggle('active-mode', this.touchCamMode);
    this.showToast(
      this.touchCamMode
        ? 'CAMERA LIVRE: JOYSTICK CAMINHA PELO BAR E 1 DEDO GIRA 360°'
        : 'MODO MIRA ATIVO (ARRASTE FORA DA MESA OU 2 DEDOS MOVE CAMERA)',
      2.4
    );
  }

  private syncCameraSnapButtons(): void {
    const s = this.scene3d.activeSnap;
    this.elBtnSnap45.classList.toggle('active-snap', s === '45');
    this.elBtnSnapCue.classList.toggle('active-snap', s === 'cue');
    this.elBtnSnapTop.classList.toggle('active-snap', s === 'top');
    this.elBtnSnapWest.classList.toggle('active-snap', s === 'west');
    this.elBtnSnapNorth.classList.toggle('active-snap', s === 'north');
    this.elBtnSnapEast.classList.toggle('active-snap', s === 'east');
    this.elBtnSnapBar.classList.toggle('active-snap', s === 'bar');
    const secondarySnap = s === 'west' || s === 'north' || s === 'east' || s === 'bar';
    this.elBtnCamMore.classList.toggle('active-mode', this.camPopoverOpen || secondarySnap);
  }

  private cycleCue(): void {
    if (this.state.phase !== 'player_aim' || this.state.cues.length <= 1) {
      const c = CUES[this.state.cues[this.state.activeCueIdx]];
      this.showToast(`${c.name.toUpperCase()}: ${c.desc}`, 1.8);
      return;
    }
    this.state.activeCueIdx = (this.state.activeCueIdx + 1) % this.state.cues.length;
    const c = CUES[this.state.cues[this.state.activeCueIdx]];
    this.showToast(`TACO EQUIPADO: ${c.name.toUpperCase()}`, 1.6);
    this.updateHud();
  }

  private syncSpinUi(): void {
    const xPct = 50 + this.state.spinSide * 38;
    const yPct = 50 - this.state.spinTop * 38;
    this.elSpinDot.style.left = `${xPct}%`;
    this.elSpinDot.style.top = `${yPct}%`;
    this.elSpinMiniDot.style.left = `${50 + this.state.spinSide * 34}%`;
    this.elSpinMiniDot.style.top = `${50 - this.state.spinTop * 34}%`;
    const hasSpin = Math.hypot(this.state.spinSide, this.state.spinTop) > 0.04;
    this.elBtnSpinReset.classList.toggle('active', hasSpin);
    this.elBtnSpinToggle.classList.toggle('has-spin', hasSpin);
    this.elSpinToggleLabel.textContent = hasSpin ? 'EFEITO*' : 'EFEITO';

    if (!hasSpin) {
      this.elSpinReadout.textContent = 'CENTRO (SEM EFEITO)';
    } else {
      const parts: string[] = [];
      if (Math.abs(this.state.spinTop) > 0.08) {
        parts.push(
          `${this.state.spinTop > 0 ? 'TOPO' : 'PUXADA'} ${Math.round(Math.abs(this.state.spinTop) * 100)}%`
        );
      }
      if (Math.abs(this.state.spinSide) > 0.08) {
        parts.push(
          `${this.state.spinSide > 0 ? 'DIR' : 'ESQ'} ${Math.round(Math.abs(this.state.spinSide) * 100)}%`
        );
      }
      this.elSpinReadout.textContent = parts.join(' · ') || 'EFEITO LEVE';
    }
    this.updateAimSafetyHud();
  }

  private syncPowerUi(norm: number, cancelling: boolean): void {
    this.state.pullPower = norm;
    const pct = Math.round(norm * 100);
    this.elPowerFill.style.height = `${pct}%`;
    this.elPowerKnob.style.top = `${4 + norm * 70}%`;
    this.elPowerKnob.classList.toggle('cancelling', cancelling);
    this.elPowerKnob.textContent = cancelling ? 'SOLTAR' : 'TACO';
    this.elPowerReadout.textContent = cancelling ? 'X' : `${pct}%`;
    this.updateAimSafetyHud();
  }

  public executePlayerShot(powerNorm: number): void {
    const cueBall = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
    if (!cueBall || this.state.phase !== 'player_aim') return;

    const cueDef = CUES[this.state.cues[this.state.activeCueIdx]];
    const mods = this.state.playerMods;

    const totalJitter = cueDef.jitter + mods.extraJitter;
    const jitterOffset = (Math.random() + Math.random() - 1) * totalJitter;
    const finalAngle = this.state.aimAngle + jitterOffset;

    const rawSpeed = (172 + powerNorm * 980) * cueDef.powerMult * mods.powerMult;
    const maxSpeedCap = mods.superPower ? 2680 : 1620;
    const baseSpeed = Math.min(maxSpeedCap, rawSpeed);

    cueBall.mass = cueDef.cueMassMult * (mods.superPower ? 1.45 : 1.0);
    cueBall.ghostPassLeft = mods.ghostCuePass ? 1 : 0;
    cueBall.ghostPhasedBallId = -1;
    cueBall.vx = Math.cos(finalAngle) * baseSpeed;
    cueBall.vy = Math.sin(finalAngle) * baseSpeed;
    cueBall.spinTop = this.state.spinTop * cueDef.spinMult;
    cueBall.spinSide = this.state.spinSide * cueDef.spinMult;
    cueBall.swerve = this.state.spinSide * cueDef.spinMult * (0.45 + powerNorm * 0.65);

    this.state.ballInHand = false;
    this.spaceCharging = false;

    for (const b of this.state.balls) b.railBounces = 0;

    if (mods.superPower) {
      if (Math.abs(this.state.spinTop) < 0.08) {
        cueBall.spinTop = -0.14;
      }
      this.scene3d.spawnBurst(cueBall.x, cueBall.y, '#ff4500', 22);
      this.hitstopTimer = 0.06;
      this.scene3d.addShake(9.5, true);
    }

    // Branca Tripla: multiplies the Cue Ball into 3 balls in a fan spread on this shot!
    if (mods.multiCue) {
      let nextId = Math.max(0, ...this.state.balls.map((b) => b.id)) + 1;
      for (const spreadRad of [-0.145, 0.145]) {
        const cAng = finalAngle + spreadRad;
        const clone = createBall(nextId++, 0, 'cue', 'classic', cueBall.x, cueBall.y);
        clone.isTempCueClone = true;
        clone.mass = cueBall.mass;
        clone.ghostPassLeft = mods.ghostCuePass ? 1 : 0;
        clone.ghostPhasedBallId = -1;
        clone.vx = Math.cos(cAng) * (baseSpeed * 0.96);
        clone.vy = Math.sin(cAng) * (baseSpeed * 0.96);
        clone.spinTop = cueBall.spinTop;
        clone.spinSide = cueBall.spinSide;
        clone.swerve = cueBall.swerve;
        this.state.balls.push(clone);
      }
      this.scene3d.spawnBurst(cueBall.x, cueBall.y, '#38bdf8', 18);
      this.scene3d.syncBalls(this.state.balls, false);
    }

    if (cueDef.shotgunPulse) {
      this.scene3d.spawnBurst(cueBall.x, cueBall.y, '#f59e0b', 14);
      for (const other of this.state.balls) {
        if (other.pocketed || other.id === cueBall.id || other.owner === 'cue') continue;
        const dx = other.x - cueBall.x;
        const dy = other.y - cueBall.y;
        const d = Math.hypot(dx, dy);
        if (d > 1 && d < 96) {
          const push = ((1 - d / 96) * 235) / other.mass;
          other.vx += (dx / d) * push;
          other.vy += (dy / d) * push;
        }
      }
    }

    sound.playCueStrike(
      powerNorm,
      cueDef.id === 'sledge' || cueDef.id === 'sawed',
      cueBall.x
    );
    if (powerNorm > 0.78) {
      this.hitstopTimer = 0.045;
    }
    this.scene3d.addShake(powerNorm * 4.5);

    this.activeReport = createShotReport();
    this.simElapsed = 0;
    this.setSpinPopoverOpen(false);
    this.scene3d.controls.enabled = !this.scene3d.walkFirstPerson;
    this.state.phase = 'simulating';
    this.hideInspector();
    this.updateHud();
  }

  private executeEnemyTurn(): void {
    if (this.state.phase !== 'enemy_thinking') return;

    if (
      this.state.opponent.isBoss &&
      !this.state.bossMutated &&
      this.state.enemyLives <= 2
    ) {
      applyBossMidMatchMutation(this.state);
      this.scene3d.rebuildSurfaces(this.state.surfaces);
      this.scene3d.rebuildPockets(this.state.pockets);
      this.scene3d.syncBalls(this.state.balls, true);
      this.scene3d.triggerOpponentGesture();
      this.scene3d.addShake(11, true);
      sound.playExplosion(0);
      const line = this.state.opponent.bossPhaseLine ?? 'A MESA MUDA AGORA!';
      this.state.opponentSpeech = `${this.state.opponent.name}: "${line}"`;
      this.showToast('O CRUPIE MUTOU A MESA!', 2.6);
      this.updateHud();
    }

    if (this.state.playerLives <= 2 && this.state.relics.includes('caramelo_collar')) {
      this.scene3d.triggerCarameloBark();
      this.showToast('CARAMELO ROSNOU PRO RIVAL: MIRA DELE TREMEU!', 2.0);
    }

    const decision = chooseEnemyTurn(this.state);
    this.state.aimAngle = decision.angle;
    this.state.ballInHand = false;

    if (decision.placeCueAt) {
      const cueNow = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
      if (cueNow) {
        cueNow.x = decision.placeCueAt[0];
        cueNow.y = decision.placeCueAt[1];
        this.scene3d.spawnBurst(cueNow.x, cueNow.y, '#818cf8', 10);
      }
      this.spawnCallout(decision.placeCueAt[0], decision.placeCueAt[1], 'BOLA NA MAO', '#818cf8');
    }

    if (decision.useItem) {
      const idx = this.state.enemyItems.indexOf(decision.useItem);
      const usedSlot = idx >= 0 ? idx : 0;
      if (this.applySabotageEffect('enemy', decision.useItem, decision.lockPocketId)) {
        if (idx >= 0) this.state.enemyItems.splice(idx, 1);
        this.scene3d.triggerTrickUse3D(
          'enemy',
          usedSlot,
          decision.useItem,
          this.lastTrickAnimCtx
        );
        this.queueTrickShowcase('enemy', 'use', decision.useItem);
        this.scene3d.triggerOpponentGesture();
      }
      this.updateHud();
    }

    const baseEnemyDelay = decision.useItem ? 1550 : 700;
    const enemyShotDelayMs = Math.round(
      baseEnemyDelay * (this.profile.fastSim ? 0.52 : 1.0)
    );
    this.enemyActionTimeout = window.setTimeout(() => {
      this.enemyActionTimeout = null;
      if (this.state.phase !== 'enemy_thinking') return;
      const cueBall = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
      if (!cueBall) return;

      const mods = this.state.enemyMods;
      const maxSpd = mods.superPower ? 2250 : 1560;
      const speed = Math.min(maxSpd, (185 + decision.powerNorm * 930) * mods.powerMult);
      cueBall.mass = mods.superPower ? 1.35 : 1.0;
      cueBall.vx = Math.cos(decision.angle) * speed;
      cueBall.vy = Math.sin(decision.angle) * speed;
      cueBall.spinTop = decision.spinTop;
      cueBall.spinSide = decision.spinSide;
      cueBall.swerve = decision.spinSide * 0.6;

      for (const b of this.state.balls) b.railBounces = 0;

      sound.playCueStrike(decision.powerNorm, false, cueBall.x);
      this.scene3d.triggerOpponentGesture();
      this.scene3d.addShake(decision.powerNorm * 3.5);

      this.activeReport = createShotReport();
      this.simElapsed = 0;
      this.state.phase = 'simulating';
      this.updateHud();
    }, enemyShotDelayMs);
  }

  private applySabotageEffect(
    actor: 'player' | 'enemy',
    itemId: SabotageId,
    pocketId?: number
  ): boolean {
    const myMods = actor === 'player' ? this.state.playerMods : this.state.enemyMods;
    const foeMods = actor === 'player' ? this.state.enemyMods : this.state.playerMods;
    const def = SABOTAGES[itemId];
    this.lastTrickAnimCtx = this.buildBaseTrickAnimContext();

    if (itemId === 'cachaca' && myMods.drankThisTurn) {
      if (actor === 'player') {
        this.showToast('VOCE JA TOMOU UMA DOSE NESTE TURNO!', 1.8);
      }
      return false;
    }

    if (itemId === 'pano_bar' && this.state.surfaces.length === 0) {
      if (actor === 'player') {
        this.showToast('NAO HA MANCHAS NA MESA PARA LIMPAR AGORA!', 2.0);
      }
      return false;
    }

    if (itemId === 'bola_extra_rival') {
      const targetOwner = actor === 'player' ? 'enemy' : 'player';
      const activeCount = this.state.balls.filter(
        (b) => b.owner === targetOwner && !b.pocketed
      ).length;
      if (activeCount >= 6) {
        if (actor === 'player') {
          this.showToast('RIVAL JA TEM 6 BOLAS ATIVAS NA MESA (LIMITE MAXIMO)!', 2.0);
        }
        return false;
      }
    }

    sound.playSabotage(itemId);

    if (actor === 'player') {
      this.state.stats.sabotagesUsed++;
    } else {
      this.state.opponentSpeech = `${this.state.opponent.name} usou ${def.name}: "${this.state.opponent.sabotageLine}"`;
    }

    if (itemId === 'cigarette') {
      if (actor === 'player') {
        this.state.playerLives = Math.min(this.state.playerMaxLives, this.state.playerLives + 1);
      } else {
        this.state.enemyLives = Math.min(this.state.enemyMaxLives, this.state.enemyLives + 1);
      }
      myMods.blindSmoke = false;
      myMods.extraJitter = 0;
      this.showToast(
        `${actor === 'player' ? 'VOCE' : this.state.opponent.name.toUpperCase()}: +1 VIDA (CIGARRO)`,
        2.0
      );
    } else if (itemId === 'cachaca') {
      myMods.drankThisTurn = true;
      myMods.powerMult = Math.min(1.6, myMods.powerMult + 0.38);
      myMods.extraJitter += 0.01;
      this.showToast('DOSE DE CACHACA: +38% FORCA', 1.8);
    } else if (itemId === 'bad_chalk') {
      foeMods.extraJitter += 0.135;
      this.showToast(
        actor === 'player'
          ? 'GIZ BATIZADO NO TACO DO RIVAL!'
          : 'RIVAL BATIZOU SEU GIZ! CUIDADO COM O DESVIO!',
        2.3
      );
    } else if (itemId === 'smoke') {
      foeMods.blindSmoke = true;
      this.showToast(
        actor === 'player'
          ? 'APAGAO DE FUMACA NO TURNO DO RIVAL!'
          : 'FUMACA NA MESA: GUIA APAGADA NESTE TURNO!',
        2.3
      );
    } else if (itemId === 'saw') {
      this.state.sawActiveTurns = 2;
      if (actor === 'player') {
        foeMods.extraJitter += 0.045;
      }
      this.scene3d.addShake(6, true);
      this.showToast('SERRA DE FERRO ATIVA: FALTAS CUSTAM 2 VIDAS E INTIMIDAM O RIVAL!', 2.5);
    } else if (itemId === 'magnet_pulse') {
      myMods.magnetPull += 1.0;
      this.showToast('IMA ATIVO: CACAPAS PUXAM SUAS BOLAS NESTA TACADA!', 2.0);
    } else if (itemId === 'super_potencia') {
      myMods.superPower = true;
      myMods.powerMult *= 2.35;
      const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
      if (cue) this.scene3d.spawnBurst(cue.x, cue.y, '#ff4500', 16);
      this.showToast('COICE DO CAPETA: POTENCIA SOBRENATURAL (2.35X) NESTA TACADA!', 2.4);
    } else if (itemId === 'clone_branca') {
      myMods.multiCue = true;
      const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
      if (cue) this.scene3d.spawnBurst(cue.x, cue.y, '#38bdf8', 16);
      this.showToast('BRANCA TRIPLA PRONTA: A BRANCA VAI SE MULTIPLICAR EM 3 NO TIRO!', 2.4);
    } else if (itemId === 'mao_boba') {
      this.state.ballInHand = true;
      const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
      if (cue) {
        this.scene3d.spawnBurst(cue.x, cue.y, '#22d3ee', 16);
        this.spawnCallout(cue.x, cue.y, 'BOLA NA MAO!', '#22d3ee');
      }
      this.showToast('MAO BOBA: ARRASTE A BOLA BRANCA PARA QUALQUER PONTO LIVRE!', 2.4);
    } else if (itemId === 'passe_fantasma') {
      myMods.ghostCuePass = true;
      const cue = this.state.balls.find((b) => b.owner === 'cue' && !b.pocketed);
      if (cue) {
        cue.ghostPassLeft = 1;
        cue.ghostPhasedBallId = -1;
        this.scene3d.spawnBurst(cue.x, cue.y, '#6ee7b7', 16);
        this.scene3d.syncBalls(this.state.balls, false);
      }
      this.showToast('PASSE FANTASMA: A BRANCA VAI ATRAVESSAR A 1ª BOLA QUE ENCOSTAR!', 2.5);
    } else if (itemId === 'bola_extra_rival') {
      const targetOwner = actor === 'player' ? 'enemy' : 'player';
      const nextId = Math.max(0, ...this.state.balls.map((b) => b.id)) + 1;
      const nextNum =
        this.state.balls.filter((b) => b.owner === targetOwner).length +
        (targetOwner === 'enemy' ? 9 : 1);
      const spot = findSafeSpotNear(
        this.state.tableDef.rackCenter[0] * 0.52,
        (Math.random() - 0.5) * 90,
        this.state.tableDef,
        this.state.balls,
        this.state.pockets,
        targetOwner,
        18
      ) ?? [35, 0];
      const extraBall = createBall(nextId, nextNum, targetOwner, 'classic', spot[0], spot[1]);
      this.state.balls.push(extraBall);
      this.scene3d.syncBalls(this.state.balls, false);
      this.lastTrickAnimCtx = this.buildBaseTrickAnimContext({
        targetX: spot[0],
        targetY: spot[1],
      });
      this.scene3d.spawnBurst(
        spot[0],
        spot[1],
        targetOwner === 'enemy' ? '#ef4444' : '#22c55e',
        20
      );
      this.spawnCallout(
        spot[0],
        spot[1],
        targetOwner === 'enemy' ? '+1 BOLA PRO RIVAL!' : '+1 BOLA PRA VOCE!',
        targetOwner === 'enemy' ? '#ef4444' : '#22c55e'
      );
      this.showToast(
        targetOwner === 'enemy'
          ? 'BOLA CLANDESTINA JOGADA NA MESA: +1 BOLA PRO ADVERSARIO LIMPAR!'
          : 'O RIVAL JOGOU +1 BOLA EXTRA PRO SEU GRUPO!',
        2.5
      );
    } else if (itemId === 'copo_sujo') {
      const pBall = this.state.balls.find((b) => b.owner === 'player' && !b.pocketed);
      const sx = pBall ? pBall.x * 0.55 : (Math.random() - 0.5) * 140;
      const sy = pBall ? pBall.y * 0.55 : (Math.random() - 0.5) * 90;
      this.applyRandomDirtyCupAt(actor, sx, sy);
    } else if (itemId === 'pano_bar') {
      const wipedSpots = this.state.surfaces.map((s) => [s.x, s.y] as [number, number]);
      this.lastTrickAnimCtx = this.buildBaseTrickAnimContext({ wipedSpots });
      for (const [wx, wy] of wipedSpots) {
        this.scene3d.spawnBurst(wx, wy, '#f8fafc', 12);
      }
      this.state.surfaces = [];
      this.scene3d.rebuildSurfaces(this.state.surfaces);
      if (actor === 'player') {
        myMods.magnetPull += 0.25;
      }
      this.showToast(
        actor === 'player'
          ? 'PANO DE BAR PASSADO: MANCHAS LIMPAS E FELTRO LUSTRADO!'
          : `${this.state.opponent.name.toUpperCase()} PASSOU O PANO E LIMPOU AS MANCHAS!`,
        2.4
      );
    } else if (itemId === 'padlock' && pocketId !== undefined) {
      const pk = this.state.pockets.find((p) => p.id === pocketId);
      if (pk) {
        pk.lockedTurns = 2;
        this.lastTrickAnimCtx = this.buildBaseTrickAnimContext({
          targetX: pk.x,
          targetY: pk.y,
        });
        this.scene3d.spawnBurst(pk.x, pk.y, '#94a3b8', 12);
        this.spawnCallout(pk.x, pk.y, 'TRANCADA!', '#94a3b8');
        this.showToast('CACAPA TRANCADA POR 2 TURNOS!', 2.0);
      }
    }
    return true;
  }

  private applyPadlockToPocket(pk: PocketState): void {
    const idx = this.state.playerItems.indexOf('padlock');
    if (idx >= 0) {
      this.applySabotageEffect('player', 'padlock', pk.id);
      this.scene3d.triggerTrickUse3D('player', idx, 'padlock', this.lastTrickAnimCtx);
      this.queueTrickShowcase('player', 'use', 'padlock');
      this.state.playerItems.splice(idx, 1);
    }
    this.state.phase = 'player_aim';
    this.updateHud();
  }

  private grantRandomSabotageToPlayer(fallbackCash = 0): void {
    if (this.state.playerItems.length >= 4) {
      if (fallbackCash > 0) {
        this.state.cash += fallbackCash;
        sound.playCoinClink();
        this.showToast(`BANDEJA CHEIA: CONVERTIDO EM +$${fallbackCash}!`, 2.0);
      }
      return;
    }
    const keys = Object.keys(SABOTAGES) as SabotageId[];
    const pick = keys[Math.floor(Math.random() * keys.length)];
    this.state.playerItems.push(pick);
    this.queueTrickShowcase('player', 'receive', pick);
    this.showToast(`SAQUEOU TRUQUE: ${SABOTAGES[pick].name.toUpperCase()}`, 2.2);
  }

  private scheduleClimaxModal(fn: () => void): void {
    this.state.phase = 'aftermath';
    this.timeScale = 1.0;
    this.updateHud();
    const delayMs = this.profile.fastSim ? 620 : 1050;
    this.aftermathTimeout = window.setTimeout(() => {
      this.aftermathTimeout = null;
      fn();
    }, delayMs);
  }

  private resolveTurnAfterSimulation(): void {
    this.timeScale = 1.0;
    const shooter = this.state.turn;
    const ownGroup = shooter === 'player' ? 'player' : 'enemy';
    const rep = this.activeReport;
    const wasBreakShot = this.state.isBreakShot;
    this.state.isBreakShot = false;

    // Clean up temporary Branca Tripla cue clones and reset Passe Fantasma after the shot settles!
    const hadClones = this.state.balls.some((b) => b.isTempCueClone);
    if (hadClones) {
      for (const b of this.state.balls) {
        if (b.isTempCueClone && !b.pocketed) {
          this.scene3d.spawnBurst(b.x, b.y, '#38bdf8', 10);
        }
      }
      this.state.balls = this.state.balls.filter((b) => !b.isTempCueClone);
    }

    const cueBall = this.state.balls.find((b) => b.owner === 'cue');
    let scratchPocketX = 0;
    let scratchPocketY = 0;
    if (cueBall) {
      cueBall.mass = 1.0;
      cueBall.ghostPassLeft = 0;
      cueBall.ghostPhasedBallId = -1;
      if (hadClones) {
        this.scene3d.syncBalls(this.state.balls, false);
      }
      if (cueBall.pocketed) {
        scratchPocketX = cueBall.pocketTargetX || cueBall.x;
        scratchPocketY = cueBall.pocketTargetY || cueBall.y;
        const [sx, sy] = findSafeCueSpot(
          this.state.tableDef,
          this.state.balls,
          this.state.pockets
        );
        cueBall.pocketed = false;
        cueBall.pocketAnim = 0;
        cueBall.x = sx;
        cueBall.y = sy;
        cueBall.z = 0;
        cueBall.vx = 0;
        cueBall.vy = 0;
      }
    }

    const ownRemainingAfter = this.state.balls.filter(
      (b) => b.owner === ownGroup && !b.pocketed
    ).length;
    const ownPocketedThisShot = rep.pocketedOwners.filter((p) => p.owner === ownGroup);
    const eightPocketed = rep.pocketedOwners.some((p) => p.owner === 'eight');

    const hadClearedBeforeShot = ownRemainingAfter === 0 && ownPocketedThisShot.length === 0;

    // Foul evaluation (with fair break-shot exemption on Shot 1, and premature 8-ball counted strictly as a foul!)
    const foulReasons: string[] = [];
    if (eightPocketed && !hadClearedBeforeShot) foulReasons.push('BOLA 8 FORA DE HORA');
    if (rep.cueScratched) foulReasons.push('BRANCA NA CACAPA');
    if (rep.hitSpikeRail) foulReasons.push('ESPINHOS NA BRANCA');
    if (rep.firstHitOwner === null) {
      foulReasons.push('NENHUMA BOLA ATINGIDA');
    } else if (!rep.firstHitGhostBypass) {
      const expectedTarget = hadClearedBeforeShot ? 'eight' : ownGroup;
      const breakLegal = wasBreakShot && rep.firstHitOwner !== 'eight';
      if (!breakLegal && rep.firstHitOwner !== expectedTarget) {
        foulReasons.push('CONTATO SUJO NO GRUPO ERRADO');
      }
    }

    const committedFoul = foulReasons.length > 0;
    const damageUnit = this.state.sawActiveTurns > 0 ? 2 : 1;

    // 1. Check 8-Ball decisive resolution
    if (eightPocketed) {
      if (hadClearedBeforeShot && !committedFoul) {
        if (shooter === 'player') {
          this.spawnCallout(0, 0, 'NOCAUTE NA 8!', '#4ade80');
          this.scheduleClimaxModal(() => this.onTableVictory('NOCAUTE LIMPO NA BOLA 8!'));
        } else {
          this.spawnCallout(0, 0, '8 FATAL!', '#ef4444');
          this.scheduleClimaxModal(() =>
            this.onGameOver(`${this.state.opponent.name} fechou a Bola 8 na sua cara.`)
          );
        }
        return;
      } else {
        const penalty = Math.max(2, damageUnit);
        if (shooter === 'player' && this.state.rabbitFootReady) {
          this.state.rabbitFootReady = false;
          this.showToast('PE DE COELHO SALVOU SUA VIDA (BOLA 8 FORA DE HORA)!', 2.4);
        } else {
          if (shooter === 'enemy') this.state.stats.foulsForced++;
          this.inflictLifeDamage(shooter, penalty, 'BOLA 8 DERRUBADA FORA DE HORA!');
        }
        const eightBall = this.state.balls.find((b) => b.owner === 'eight');
        if (eightBall) {
          const [rx, ry] = findSafeSpotNear(
            this.state.tableDef.rackCenter[0],
            this.state.tableDef.rackCenter[1],
            this.state.tableDef,
            this.state.balls,
            this.state.pockets,
            'eight'
          ) ?? [this.state.tableDef.rackCenter[0], this.state.tableDef.rackCenter[1]];
          eightBall.pocketed = false;
          eightBall.pocketAnim = 0;
          eightBall.x = rx;
          eightBall.y = ry;
          eightBall.z = 0;
          eightBall.vx = 0;
          eightBall.vy = 0;
        }
      }
    }

    // 2. Resolve Explosive balls strictly by ball OWNERSHIP (fixed 1 Life blast so Saw applies only to fouls)
    for (const p of rep.pocketedOwners) {
      if (p.mutation === 'explosive') {
        if (p.owner === 'player') {
          this.spawnCallout(p.x, p.y, '-1 VIDA RIVAL!', '#ef4444');
          this.inflictLifeDamage('enemy', 1, 'BOLA POLVORA EXPLODIU O RIVAL (-1 VIDA)!');
        } else if (p.owner === 'enemy') {
          this.spawnCallout(p.x, p.y, '-1 SUA VIDA!', '#ef4444');
          this.inflictLifeDamage('player', 1, 'BOLA POLVORA INIMIGA TE ATINGIU (-1 VIDA)!');
        }
      }
    }

    // 2b. Resolve Parasite infection (steals +$2, spawns +1 red ball on rival up to 6, and batizes rival aim!)
    const unusedParasitePocketed = rep.pocketedOwners.some(
      (p) =>
        p.owner === 'player' &&
        p.mutation === 'parasite' &&
        rep.parasitesConverted === 0
    );
    if (shooter === 'player' && (rep.parasitesConverted > 0 || unusedParasitePocketed)) {
      this.state.cash += 2;
      sound.playCoinClink();
      this.state.enemyMods.extraJitter += 0.085;
      const enemyActive = this.state.balls.filter(
        (b) => b.owner === 'enemy' && !b.pocketed
      ).length;
      if (enemyActive < 6) {
        const nextId = Math.max(0, ...this.state.balls.map((b) => b.id)) + 1;
        const nextNum =
          this.state.balls.filter((b) => b.owner === 'enemy').length + 9;
        const spot = findSafeSpotNear(
          this.state.tableDef.rackCenter[0] * 0.48,
          (Math.random() - 0.5) * 85,
          this.state.tableDef,
          this.state.balls,
          this.state.pockets,
          'enemy',
          24
        ) ?? [40, 0];
        this.state.balls.push(createBall(nextId, nextNum, 'enemy', 'classic', spot[0], spot[1]));
        this.scene3d.syncBalls(this.state.balls, false);
        this.scene3d.spawnBurst(spot[0], spot[1], '#c084fc', 18);
        this.spawnCallout(spot[0], spot[1], 'PARASITA +$2 / +1 RIVAL!', '#c084fc');
      } else {
        this.spawnCallout(0, 0, 'PARASITA +$2!', '#c084fc');
      }
      this.showToast('PARASITA DRENOU +$2, JOGOU +1 BOLA NO RIVAL E ENTORTOU A MIRA DELE!', 3.2);
    }

    // 3. Apply economic/loot/heal rewards for player's pocketed balls
    const playerBallsSunk = rep.pocketedOwners.filter((p) => p.owner === 'player');
    if (playerBallsSunk.length > 0) {
      this.state.stats.ballsPocketed += playerBallsSunk.length;
      this.profile.totalBallsPocketed += playerBallsSunk.length;
      savePersistentProfile(this.profile);
      for (const p of playerBallsSunk) {
        let cashGain = 0;
        if (p.mutation === 'gold') cashGain += 3;
        if (p.mutation === 'lead') cashGain += rep.boardsBroken > 0 ? 2 : 1;
        if (p.mutation === 'rubber' && p.railBounces > 0) cashGain += 2;
        if (p.goldPocket) cashGain += 2;
        if (this.state.relics.includes('gold_tooth')) {
          cashGain += p.railBounces > 0 ? 2 : 1;
        }
        if (p.railBounces > 0 && this.state.relics.includes('truck_spring')) {
          cashGain += 1;
        }
        if (p.railBounces > 0 && this.state.relics.includes('chalk_line')) {
          cashGain += 2;
          if (Math.random() < 0.45) this.grantRandomSabotageToPlayer(1);
        }
        if (cashGain > 0) {
          this.state.cash += cashGain;
          sound.playCoinClink();
          this.spawnCallout(p.x, p.y, `+$${cashGain}`, '#facc15');
        }
        if (p.mutation === 'glass' && shooter === 'player') {
          this.grantRandomSabotageToPlayer(2);
          this.spawnCallout(p.x, p.y, '+1 TRUQUE!', '#38bdf8');
        }
        if (p.mutation === 'vampire' && shooter === 'player') {
          if (this.state.playerLives < this.state.playerMaxLives) {
            this.state.playerLives++;
            this.spawnCallout(p.x, p.y, '+1 VIDA (VAMPIRA)!', '#4ade80');
          } else {
            this.state.cash += 2;
            sound.playCoinClink();
            this.spawnCallout(p.x, p.y, '+$2 (VAMPIRA)!', '#facc15');
          }
        }
      }

      if (
        shooter === 'player' &&
        (wasBreakShot ||
          playerBallsSunk.length >= 2 ||
          rep.boardsBroken > 0 ||
          rep.explosionsTriggered > 0) &&
        this.state.relics.includes('dry_powder')
      ) {
        this.state.cash += 2;
        sound.playCoinClink();
        this.grantRandomSabotageToPlayer(2);
      }
    }

    // 4. Apply Foul Life Damage
    if (committedFoul && !eightPocketed) {
      let dmg = damageUnit;
      if (shooter === 'enemy' && this.state.sawActiveTurns > 0) {
        this.state.cash += 2;
        sound.playCoinClink();
        this.spawnCallout(0, 0, '+$2 (SANGUE DA SERRA)!', '#facc15');
      }
      if (shooter === 'enemy' && this.state.relics.includes('rusty_nails')) {
        if (rep.cueScratched) dmg += 1;
        this.state.cash += 2;
        sound.playCoinClink();
        this.spawnCallout(0, 0, '+$2 (PREGOS)!', '#facc15');
      }

      if (rep.cueScratched) {
        this.spawnCallout(
          scratchPocketX,
          scratchPocketY,
          'BOLA BRANCA CAIU!',
          '#ef4444',
          4.0
        );
      }

      if (shooter === 'player' && this.state.rabbitFootReady) {
        this.state.rabbitFootReady = false;
        this.showToast(`PE DE COELHO SALVOU SUA VIDA (${foulReasons[0]})!`, 5.2);
      } else {
        if (shooter === 'enemy') this.state.stats.foulsForced++;
        const cx = cueBall ? cueBall.x : 0;
        const cy = cueBall ? cueBall.y : 0;
        this.spawnCallout(cx, cy, `FALTA -${dmg} VIDA`, '#ef4444', 3.8);
        const foulBanner = rep.cueScratched
          ? `BOLA BRANCA CAIU NA CACAPA! FALTA (-${dmg} VIDA)`
          : `FALTA: ${foulReasons[0]} (-${dmg} VIDA)`;
        this.inflictLifeDamage(shooter, dmg, foulBanner);
      }
    }

    // 5. Check life-zero elimination (Check PLAYER death FIRST if player committed a suicidal foul so 0-HP zombies never enter Shop!)
    if (this.state.playerLives <= 0 && (committedFoul || shooter === 'enemy')) {
      this.scheduleClimaxModal(() =>
        this.onGameOver(`Suas cargas vitais apagaram na mesa de ${this.state.opponent.name}.`)
      );
      return;
    }
    if (this.state.enemyLives <= 0) {
      this.scheduleClimaxModal(() =>
        this.onTableVictory(`VIDAS DE ${this.state.opponent.name.toUpperCase()} ZERADAS!`)
      );
      return;
    }
    if (this.state.playerLives <= 0) {
      this.scheduleClimaxModal(() =>
        this.onGameOver(`Suas cargas vitais apagaram na mesa de ${this.state.opponent.name}.`)
      );
      return;
    }

    // 6. Clear consumed single-shot modifiers & tick turn-based timers ONLY on turn handoff
    if (shooter === 'player') {
      this.state.playerMods = freshMods();
    } else {
      this.state.enemyMods = freshMods();
    }

    // 7. Turn handoff + Ball-in-Hand reward when opponent fouled!
    const keepTurn = ownPocketedThisShot.length > 0 && !committedFoul;
    if (!keepTurn) {
      if (this.state.sawActiveTurns > 0) {
        this.state.sawActiveTurns--;
      }
      for (const pk of this.state.pockets) {
        if (pk.lockedTurns > 0) pk.lockedTurns--;
      }
    }

    const freeTrickChance = ownPocketedThisShot.length >= 2 ? 0.28 : 0.14;
    if (keepTurn && shooter === 'player' && Math.random() < freeTrickChance) {
      this.grantRandomSabotageToPlayer();
    }

    const nextTurn = keepTurn ? shooter : shooter === 'player' ? 'enemy' : 'player';
    this.state.turn = nextTurn;
    this.state.ballInHand = committedFoul && nextTurn !== shooter;

    if (nextTurn === 'player') {
      this.state.phase = 'player_aim';
      this.state.pullPower = 0;
      this.syncPowerUi(0, false);
      if (this.state.ballInHand) {
        this.showToast('FALTA DO RIVAL: BOLA NA MAO (ARRASTE A BRANCA SE QUISER)', 5.2);
      }
      if (!keepTurn) {
        this.autoAimNearestValidBall();
      }
      saveActiveRun(this.state);
    } else {
      this.state.phase = 'enemy_thinking';
      this.executeEnemyTurn();
    }

    this.updateHud();
  }

  private inflictLifeDamage(target: 'player' | 'enemy', amount: number, banner: string): void {
    sound.playLifeShock();
    this.hitstopTimer = 0.055;
    this.scene3d.addShake(9, true);
    if (target === 'player') {
      this.state.playerLives = Math.max(0, this.state.playerLives - amount);
    } else {
      this.state.enemyLives = Math.max(0, this.state.enemyLives - amount);
      this.state.opponentSpeech = `${this.state.opponent.name}: "${this.state.opponent.hurtLine}"`;
    }
    this.showToast(banner, 5.4);
  }

  private onTableVictory(reason: string): void {
    this.clearPendingTimers();
    this.state.stats.tablesWon++;
    const bonus = this.state.opponent.rewardCash + this.state.playerLives;
    this.state.cash += bonus;

    this.profile.totalTablesWon++;
    this.profile.bestCash = Math.max(this.profile.bestCash, this.state.cash);

    if (this.state.stage >= this.state.maxStages) {
      this.profile.campaignsWon++;
      savePersistentProfile(this.profile);
      clearActiveRun();
      this.state.phase = 'victory';
      this.updateHud();
      this.showVictoryModal(reason);
      return;
    }

    savePersistentProfile(this.profile);
    this.state.phase = 'shop';
    this.state.rerollCost = 2;
    const firstClassic = this.state.playerDeck.indexOf('classic');
    this.state.selectedDeckSlot = firstClassic >= 0 ? firstClassic : 0;
    this.generateShopOffers();
    saveActiveRun(this.state);
    this.updateHud();
    this.showShopModal(reason, bonus);
  }

  private onGameOver(reason: string): void {
    this.clearPendingTimers();
    clearActiveRun();
    this.profile.bestCash = Math.max(this.profile.bestCash, this.state.cash);
    savePersistentProfile(this.profile);

    this.state.phase = 'gameover';
    this.updateHud();
    this.showGameOverModal(reason);
  }

  private generateShopOffers(): void {
    const rawBallPool: BallMutationId[] = [
      'lead',
      'explosive',
      'ghost',
      'magnet',
      'parasite',
      'gold',
      'glass',
      'rubber',
      'vampire',
    ];
    const ballPool = rawBallPool.filter((id) => {
      if (id === 'explosive' && this.state.playerDeck.includes('explosive')) return false;
      if (id === 'parasite' && this.state.playerDeck.includes('parasite')) return false;
      return true;
    });
    const bPick = ballPool[Math.floor(Math.random() * ballPool.length)];

    const unownedCues = (Object.keys(CUES) as CueId[]).filter(
      (id) => id !== 'bar' && !this.state.cues.includes(id)
    );
    const unownedRelics = (Object.keys(RELICS) as RelicId[]).filter(
      (id) => !this.state.relics.includes(id)
    );
    const sabPool = Object.keys(SABOTAGES) as SabotageId[];
    const s1 = sabPool[Math.floor(Math.random() * sabPool.length)];
    const s2 = sabPool[(sabPool.indexOf(s1) + 2) % sabPool.length];

    const offers: ShopOffer[] = [
      { kind: 'ball', id: bPick, price: BALL_MUTATIONS[bPick].price, sold: false },
      { kind: 'sabotage', id: s1, price: SABOTAGES[s1].price, sold: false },
      { kind: 'sabotage', id: s2, price: SABOTAGES[s2].price, sold: false },
    ];

    if (unownedCues.length > 0 && (Math.random() < 0.45 || unownedRelics.length === 0)) {
      const cPick = unownedCues[Math.floor(Math.random() * unownedCues.length)];
      offers.push({ kind: 'cue', id: cPick, price: CUES[cPick].price, sold: false });
    } else if (unownedRelics.length > 0) {
      const rPick = unownedRelics[Math.floor(Math.random() * unownedRelics.length)];
      offers.push({ kind: 'relic', id: rPick, price: RELICS[rPick].price, sold: false });
    }

    this.state.shopOffers = offers;
  }

  private inspectSabotageSlot(idx: number): void {
    const id = this.state.playerItems[idx];
    if (!id) return;
    const def = SABOTAGES[id];
    const canUseNow = this.state.phase === 'player_aim';

    this.openInspectorCard({
      kicker: `SEU TRUQUE [SLOT ${idx + 1}]`,
      kickerColor: 'var(--ok-bright)',
      title: def.name.toUpperCase(),
      iconHtml: trickSvg(id, 28),
      desc: 'Truque clandestino apoiado com aura verde na sua borda da mesa (consumivel de uso unico).',
      effectText: def.desc,
      actionLabel: canUseNow ? `${uiIcon('play', 13)} USAR TRUQUE AGORA` : undefined,
      onAction: canUseNow
        ? () => {
            this.hideInspector();
            if (id === 'copo_sujo') {
              this.pendingStainSlotIdx = idx;
              this.state.phase = 'selecting_stain';
              this.updateHud();
              return;
            }
            if (id === 'padlock') {
              const hasValidTarget = this.state.pockets.some(
                (p) =>
                  p.kind !== 'portal' &&
                  p.lockedTurns <= 0 &&
                  !(p.kind === 'boarded' && !p.boardBroken)
              );
              if (!hasValidTarget) {
                this.showToast('NENHUMA CACAPA ABERTA DISPONIVEL PARA TRANCAR', 1.8);
                return;
              }
              this.state.phase = 'selecting_pocket';
              this.updateHud();
              return;
            }
            if (this.applySabotageEffect('player', id)) {
              this.scene3d.triggerTrickUse3D('player', idx, id, this.lastTrickAnimCtx);
              this.queueTrickShowcase('player', 'use', id);
              this.state.playerItems.splice(idx, 1);
            }
            this.updateHud();
          }
        : undefined,
    });
  }

  private inspectRelicSlot(id: RelicId): void {
    const def = RELICS[id];
    this.openInspectorCard({
      kicker: 'AMULETO PASSIVO PERMANENTE',
      kickerColor: '#fde68a',
      title: def.name.toUpperCase(),
      iconHtml: relicSvg(id, 28),
      desc: 'Reliquia de bolso ativa durante todas as mesas restantes da sua campanha.',
      effectText: def.desc,
    });
  }

  private hideInspector(): void {
    this.elInspector.classList.remove('visible');
  }

  private showModal(
    html: string,
    mode: 'standard' | 'peek-3d' | 'title-hub' = 'standard'
  ): void {
    this.keysDown.clear();
    this.spaceCharging = false;
    this.setSpinPopoverOpen(false);
    this.setCamPopoverOpen(false);
    this.elModal.innerHTML = html;
    this.elModal.classList.toggle('peek-3d', mode === 'peek-3d');
    this.elModal.classList.toggle('title-hub-bg', mode === 'title-hub');
    this.elModal.classList.add('visible');

    // Smooth 1-finger local-Y & horizontal strip touch scroll inside .modal-card even when #app.force-landscape is rotated 90deg!
    const cardEl = this.elModal.querySelector<HTMLElement>('.modal-card');
    if (cardEl) {
      let scrollPid: number | null = null;
      let horizStrip: HTMLElement | null = null;
      let lastLocalX = 0;
      let lastLocalY = 0;
      let movedPx = 0;
      cardEl.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch' || !this.scene3d.forcedLandscape) return;
        scrollPid = e.pointerId;
        const loc = this.scene3d.clientToLocal(e.clientX, e.clientY);
        lastLocalX = loc.x;
        lastLocalY = loc.y;
        horizStrip = (e.target as HTMLElement).closest('.campaign-stepper, .tab-bar');
        movedPx = 0;
      });
      cardEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== scrollPid || !this.scene3d.forcedLandscape) return;
        const loc = this.scene3d.clientToLocal(e.clientX, e.clientY);
        const dx = loc.x - lastLocalX;
        const dy = loc.y - lastLocalY;
        lastLocalX = loc.x;
        lastLocalY = loc.y;
        movedPx += Math.hypot(dx, dy);
        if (movedPx > 4) {
          if (horizStrip && Math.abs(dx) > Math.abs(dy)) {
            horizStrip.scrollLeft -= dx;
          } else {
            cardEl.scrollTop -= dy;
          }
        }
      });
      const endScroll = (e: PointerEvent) => {
        if (e.pointerId === scrollPid) {
          scrollPid = null;
          horizStrip = null;
        }
      };
      cardEl.addEventListener('pointerup', endScroll);
      cardEl.addEventListener('pointercancel', endScroll);
    }
  }

  private hideModal(): void {
    this.elModal.classList.remove('visible', 'peek-3d', 'title-hub-bg');
    this.elModal.innerHTML = '';
  }

  private renderCampaignStepperHtml(inShop: boolean): string {
    const steps: string[] = [];
    for (let st = 1; st <= this.state.maxStages; st++) {
      const opp = OPPONENTS[Math.min(OPPONENTS.length - 1, st - 1)];
      const isBoss = st === this.state.maxStages;
      let cls = 'step-node';
      if ((inShop && st <= this.state.stage) || (!inShop && st < this.state.stage)) {
        cls += ' done';
      } else if (!inShop && st === this.state.stage) {
        cls += ' current';
      } else if (isBoss) {
        cls += ' boss';
      }
      const icon =
        cls.includes('done')
          ? uiIcon('check', 12)
          : isBoss
          ? uiIcon('skull', 13)
          : avatarSvg(opp.id, 18);
      steps.push(`<div class="${cls}">${icon}<span>M${st}: ${opp.name}</span></div>`);
      if (inShop && st === this.state.stage && st < this.state.maxStages) {
        steps.push(`<span class="step-sep">${uiIcon('chevron_right', 12)}</span>`);
        steps.push(`<div class="step-node current">${uiIcon('coin', 13)}<span>BALCAO</span></div>`);
      }
      if (st < this.state.maxStages) {
        steps.push(`<span class="step-sep">${uiIcon('chevron_right', 12)}</span>`);
      }
    }
    return `<div class="campaign-stepper">${steps.join('')}</div>`;
  }

  private showTitleModal(): void {
    this.clearPendingTimers();
    this.state.phase = 'title';
    const curLoadout =
      LOADOUTS.find((l) => l.id === this.chosenLoadoutId) ?? LOADOUTS[0];
    const savedRun = loadActiveRun();
    const continueBtnHtml = savedRun
      ? `<button class="btn-primary btn-continue-run" id="btn-continue-saved-run">
          ${uiIcon('play', 17)} CONTINUAR CAMPANHA (MESA ${savedRun.stage}/${savedRun.maxStages} · $${savedRun.cash})
        </button>`
      : '';

    this.showModal(
      `
      <div class="modal-card title-hub-card">
        <div>
          <span class="logo-badge">TEFO GAMES · V1.1</span>
          <h1 class="hero-logo">SINUCATION</h1>
          <p class="modal-sub" style="max-width:440px;margin:4px auto 0">
            Sinuca 3D clandestina de eliminacao tatica e mutacao de boteco. Limpe suas bolas + Bola 8 ou apague as vidas do rival na base do truque sujo.
          </p>
        </div>

        ${continueBtnHtml}

        <button class="btn-primary btn-hero" id="btn-open-loadouts">
          ${uiIcon('play', 18)} ${savedRun ? 'NOVA CAMPANHA' : 'JOGAR CAMPANHA'}
        </button>

        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;width:100%">
          <button class="btn-mini" id="btn-start-run" title="Iniciar direto com ${curLoadout.name}">
            ${cueSvg(curLoadout.cue, 18)} INICIO RAPIDO (${curLoadout.name.split(' ')[0].toUpperCase()})
          </button>
          <button class="btn-mini" id="btn-open-cosmetics">
            ${uiIcon('palette', 16)} OFICINA E TACO
          </button>
          <button class="btn-mini" id="btn-open-codex">
            ${uiIcon('book', 16)} GUIA E COLECAO
          </button>
        </div>

        <div class="deck-strip" style="justify-content:center;width:100%;font-size:10.5px">
          ${uiIcon('trophy', 14)}
          <span>Campanhas: <strong>${this.profile.runsPlayed}</strong></span> ·
          <span>Vitorias: <strong>${this.profile.campaignsWon}</strong></span> ·
          <span>Mesas: <strong>${this.profile.totalTablesWon}</strong></span> ·
          <span>Recorde: <strong>$${this.profile.bestCash}</strong></span>
        </div>
      </div>
    `,
      'title-hub'
    );

    if (savedRun) {
      document
        .getElementById('btn-continue-saved-run')
        ?.addEventListener('click', () => this.resumeSavedRun(savedRun));
    }
    document.getElementById('btn-open-loadouts')?.addEventListener('click', () => {
      this.showLoadoutSelectModal();
    });
    document.getElementById('btn-start-run')?.addEventListener('click', () => {
      this.startNewRun(this.chosenLoadoutId);
    });
    document.getElementById('btn-open-cosmetics')?.addEventListener('click', () => {
      this.showCosmeticsModal();
    });
    document.getElementById('btn-open-codex')?.addEventListener('click', () => {
      this.showCodexModal('rules', 'title');
    });
  }

  private showLoadoutSelectModal(): void {
    const loadoutsHtml = LOADOUTS.map((ld) => {
      const selected = ld.id === this.chosenLoadoutId;
      const ballsRow = ld.deck.map((m) => ballMutationSvg(m, 22, 'player')).join('');
      const tricksRow = ld.items.map((it) => trickSvg(it, 23)).join('');
      const cueDef = CUES[ld.cue];
      return `
        <div class="offer-card ${selected ? 'selected-card' : ''}" data-loadout="${ld.id}" style="cursor:pointer">
          <div style="display:flex;flex-direction:column;gap:5px">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <span class="cat-pill cat-relic">${selected ? 'SELECIONADO' : 'MALANDRO'}</span>
              <span class="cash-pill">${uiIcon('coin', 12)} $${ld.cash}</span>
            </div>
            <h4>${ld.name}</h4>
            <p>${ld.subtitle}</p>
            <div class="deck-strip" style="padding:4px 6px;justify-content:space-between">
              <span style="display:inline-flex;align-items:center;gap:4px;font-size:10px;font-weight:800">
                ${cueSvg(ld.cue, 19)} ${cueDef.shortName}
              </span>
              <span style="display:inline-flex;gap:2px">${tricksRow}</span>
            </div>
            <div style="display:flex;align-items:center;gap:3px;flex-wrap:wrap">
              <span style="font-size:10px;color:var(--muted);font-weight:800">BOLAS:</span>
              ${ballsRow}
            </div>
          </div>
          <button class="${selected ? 'btn-primary' : 'btn-mini'}" style="width:100%">
            ${selected ? `${uiIcon('play', 13)} INICIAR PARTIDA` : 'SELECIONAR ESTILO'}
          </button>
        </div>
      `;
    }).join('');

    this.showModal(`
      <div class="modal-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
          <div>
            <div style="font-size:10px;color:var(--amber);font-weight:800">PREPARACAO DE PARTIDA · TOQUE NO ESTILO SELECIONADO PARA JOGAR</div>
            <h2 class="modal-title">ESCOLHA SEU ESTILO DE MALANDRO</h2>
          </div>
          <div style="display:flex;gap:6px;align-items:center">
            <button class="btn-mini" id="btn-back-hub">VOLTAR</button>
            <button class="btn-primary" id="btn-confirm-loadout">
              ${uiIcon('play', 14)} ENTRAR NO PORAO
            </button>
          </div>
        </div>

        <div class="grid-3">${loadoutsHtml}</div>
      </div>
    `);

    document.getElementById('btn-back-hub')?.addEventListener('click', () => {
      this.showTitleModal();
    });
    this.elModal.querySelectorAll<HTMLElement>('[data-loadout]').forEach((card) => {
      card.addEventListener('click', () => {
        const clickedId = card.dataset.loadout ?? LOADOUTS[0].id;
        if (clickedId === this.chosenLoadoutId) {
          this.startNewRun(clickedId);
          return;
        }
        this.chosenLoadoutId = clickedId;
        this.showLoadoutSelectModal();
      });
    });
    document.getElementById('btn-confirm-loadout')?.addEventListener('click', () => {
      this.startNewRun(this.chosenLoadoutId);
    });
  }

  private showCosmeticsModal(): void {
    const c = this.profile.cosmetics;

    const feltOpts: { id: FeltThemeId; label: string }[] = [
      { id: 'auto', label: 'Original da Mesa' },
      { id: 'verde_raiz', label: 'Verde Boteco Raiz' },
      { id: 'azul_br', label: 'Azul Campeonato BR' },
      { id: 'vinho_cabare', label: 'Vinho Cabare' },
      { id: 'cinza_concreto', label: 'Cinza Concreto' },
    ];
    const wrapOpts: { id: CueWrapId; label: string }[] = [
      { id: 'auto', label: 'Madeira do Taco' },
      { id: 'fita_isolante', label: 'Fita Isolante Preta' },
      { id: 'bambu', label: 'Bambu Envernizado' },
      { id: 'ouro_velho', label: 'Ouro Velho' },
    ];
    const chalkOpts: { id: ChalkTintId; label: string }[] = [
      { id: 'auto', label: 'Giz Original' },
      { id: 'azul', label: 'Azul Classico' },
      { id: 'verde', label: 'Verde Esmeralda' },
      { id: 'sangue', label: 'Vermelho Sangue' },
      { id: 'roxo', label: 'Roxo Veneno' },
    ];
    const cueBallOpts: { id: CueBallStyleId; label: string }[] = [
      { id: 'dots', label: '4 Pontos de Treino' },
      { id: 'star', label: 'Estrela de Boteco' },
      { id: 'skull', label: 'Caveira Clandestina' },
    ];

    const renderChips = <T extends string>(
      attr: string,
      cur: T,
      list: { id: T; label: string }[]
    ) =>
      list
        .map(
          (o) =>
            `<button class="deck-chip ${o.id === cur ? 'target-slot' : ''}" data-${attr}="${o.id}">${o.label}</button>`
        )
        .join('');

    this.showModal(
      `
      <div class="modal-card cosmetics-drawer">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <div>
            <div style="font-size:10px;color:var(--amber);font-weight:800">PREVIA 3D AO VIVO ACIMA · SALVO NO SEU PERFIL</div>
            <h2 class="modal-title" style="font-size:17px">${uiIcon('palette', 18)} OFICINA DO BOTECO E TACO</h2>
          </div>
          <button class="btn-primary" id="btn-back-title">${uiIcon('check', 14)} SALVAR E VOLTAR</button>
        </div>

        <div class="deck-strip">
          <strong>PANO:</strong> ${renderChips('felt', c.feltTheme, feltOpts)}
        </div>
        <div class="deck-strip">
          <strong>TACO:</strong> ${renderChips('wrap', c.cueWrap, wrapOpts)} ·
          <strong>GIZ:</strong> ${renderChips('chalk', c.chalkTint, chalkOpts)}
        </div>
        <div class="deck-strip">
          <strong>BOLA BRANCA:</strong> ${renderChips('cball', c.cueBallStyle, cueBallOpts)}
        </div>
      </div>
    `,
      'peek-3d'
    );

    const applyAndRefresh = () => {
      savePersistentProfile(this.profile);
      this.state.cosmetics = { ...this.profile.cosmetics };
      this.scene3d.rebuildTable(this.state);
      this.showCosmeticsModal();
    };

    this.elModal.querySelectorAll<HTMLButtonElement>('[data-felt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.profile.cosmetics.feltTheme = btn.dataset.felt as FeltThemeId;
        applyAndRefresh();
      });
    });
    this.elModal.querySelectorAll<HTMLButtonElement>('[data-wrap]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.profile.cosmetics.cueWrap = btn.dataset.wrap as CueWrapId;
        applyAndRefresh();
      });
    });
    this.elModal.querySelectorAll<HTMLButtonElement>('[data-chalk]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.profile.cosmetics.chalkTint = btn.dataset.chalk as ChalkTintId;
        applyAndRefresh();
      });
    });
    this.elModal.querySelectorAll<HTMLButtonElement>('[data-cball]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.profile.cosmetics.cueBallStyle = btn.dataset.cball as CueBallStyleId;
        applyAndRefresh();
      });
    });

    document.getElementById('btn-back-title')?.addEventListener('click', () => {
      if (this.state.phase === 'title') {
        this.showTitleModal();
      } else {
        this.hideModal();
      }
    });
  }

  private showPauseModal(): void {
    const soundLabel = this.profile.muted ? 'SOM: SILENCIADO' : 'SOM: LIGADO';
    this.showModal(`
      <div class="modal-card pause-card">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <h2 class="modal-title">${uiIcon('pause', 20)} JOGO PAUSADO</h2>
          <span class="cash-pill">${uiIcon('coin', 14)} $${this.state.cash}</span>
        </div>
        <p class="modal-sub">Mesa ${this.state.stage}/${this.state.maxStages}: ${this.state.tableDef.name} vs ${this.state.opponent.name}</p>

        <button class="btn-primary" id="pause-resume" style="width:100%">
          ${uiIcon('play', 15)} CONTINUAR PARTIDA
        </button>
        <button class="btn-mini" id="pause-arsenal" style="width:100%;padding:8px">
          ${uiIcon('bag_balls', 16)} VER MEU ARSENAL E BOLAS (${this.state.playerDeck.length})
        </button>
        <button class="btn-mini" id="pause-codex" style="width:100%;padding:8px">
          ${uiIcon('book', 16)} GUIA VISUAL E COLECAO
        </button>
        <div style="display:flex;gap:8px;width:100%">
          <button class="btn-mini" id="pause-cam45" style="flex:1;padding:8px">
            ${uiIcon('cam_45', 15)} CAMERA 45°
          </button>
          <button class="btn-mini" id="pause-sound" style="flex:1;padding:8px">
            ${uiIcon(this.profile.muted ? 'sound_off' : 'sound_on', 15)} ${soundLabel}
          </button>
        </div>
        <div style="display:flex;justify-content:space-between;gap:8px;padding-top:6px;border-top:1px solid var(--border)">
          <button class="btn-mini" id="btn-dev-win" title="Atalho de prototipo para ir direto ao Balcao">PULAR MESA (DEV)</button>
          <button class="btn-danger" id="pause-quit">MENU PRINCIPAL</button>
        </div>
      </div>
    `);

    document.getElementById('pause-resume')?.addEventListener('click', () => this.hideModal());
    document.getElementById('pause-arsenal')?.addEventListener('click', () => {
      this.showDeckPeekModal();
    });
    document.getElementById('pause-codex')?.addEventListener('click', () => {
      this.showCodexModal('rules', 'pause');
    });
    document.getElementById('pause-cam45')?.addEventListener('click', () => {
      this.scene3d.snapCamera45();
      this.syncCameraSnapButtons();
      this.hideModal();
    });
    document.getElementById('pause-sound')?.addEventListener('click', () => {
      const muted = sound.toggleMute();
      this.profile.muted = muted;
      savePersistentProfile(this.profile);
      this.syncSoundButtonIcon();
      this.showPauseModal();
    });
    document.getElementById('btn-dev-win')?.addEventListener('click', () => {
      this.hideModal();
      this.onTableVictory('MESA VENCIDA (ATALHO PROTOTIPO)');
    });
    document.getElementById('pause-quit')?.addEventListener('click', () => {
      saveActiveRun(this.state);
      this.showTitleModal();
    });
  }

  private showDeckPeekModal(): void {
    const ballsCards = this.state.playerDeck
      .map((m, idx) => {
        const d = BALL_MUTATIONS[m];
        const onTable = this.state.balls.find((b) => b.owner === 'player' && b.num === idx + 1);
        const statusTxt = onTable ? (onTable.pocketed ? 'ENCACAPADA' : 'EM JOGO') : 'NO SACO';
        return `
          <div class="offer-card">
            <div class="card-art-header">
              <div class="card-art-medallion">${ballMutationSvg(m, 34, 'player')}</div>
              <div>
                <span class="cat-pill cat-ball">BOLA #${idx + 1} · ${statusTxt}</span>
                <h4 style="margin-top:3px">${d.name}</h4>
              </div>
            </div>
            <p>Massa ${d.mass.toFixed(2)}x · ${d.desc}</p>
          </div>
        `;
      })
      .join('');

    const cuesHtml = this.state.cues
      .map((cId, idx) => {
        const active = idx === this.state.activeCueIdx;
        return `
          <button class="deck-chip ${active ? 'target-slot' : ''}" data-peek-cue="${idx}">
            ${cueSvg(cId, 20)} ${CUES[cId].name} ${active ? '(EQUIPADO)' : '(EQUIPAR)'}
          </button>
        `;
      })
      .join('');

    const relicsHtml =
      this.state.relics.length === 0
        ? `<span style="color:var(--muted)">Nenhum amuleto coletado ainda.</span>`
        : this.state.relics
            .map(
              (rId) =>
                `<span class="deck-chip" style="cursor:default">${relicSvg(rId, 20)} <strong>${RELICS[rId].name}:</strong> ${RELICS[rId].desc}</span>`
            )
            .join('');

    this.showModal(`
      <div class="modal-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div>
            <div style="font-size:10.5px;color:var(--ok-bright);font-weight:800">ARSENAL DA CAMPANHA ATUAL</div>
            <h2 class="modal-title">${uiIcon('bag_balls', 20)} SUAS BOLAS, TACOS E AMULETOS</h2>
          </div>
          <button class="btn-primary" id="peek-close">VOLTAR A MESA</button>
        </div>

        ${this.renderCampaignStepperHtml(false)}

        <div class="grid-3">${ballsCards}</div>

        <div class="deck-strip">
          <strong>TACOS:</strong> ${cuesHtml}
        </div>
        <div class="deck-strip">
          <strong>AMULETOS:</strong> ${relicsHtml}
        </div>
      </div>
    `);

    document.getElementById('peek-close')?.addEventListener('click', () => this.hideModal());
    this.elModal.querySelectorAll<HTMLButtonElement>('[data-peek-cue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.state.phase !== 'player_aim') return;
        const idx = Number(btn.dataset.peekCue);
        if (this.state.cues[idx]) {
          this.state.activeCueIdx = idx;
          this.updateHud();
          this.showDeckPeekModal();
        }
      });
    });
  }

  private showCodexModal(
    tab: CodexTabId = 'rules',
    returnTo: 'title' | 'match' | 'pause' = 'match'
  ): void {
    let bodyHtml = '';
    if (tab === 'rules') {
      bodyHtml = `
        <div class="grid-2">
          <div class="offer-card">
            <div class="card-art-header">
              <div class="card-art-medallion">${ballMutationSvg('classic', 32, 'player')}</div>
              <h4>BRILHO VERDE, VERMELHO E BRANCO</h4>
            </div>
            <p>Suas bolas brilham em <strong>VERDE</strong>. As do rival brilham em <strong>VERMELHO</strong>. Limpe seu grupo e encacape a <strong>Bola 8 (brilho BRANCO)</strong> ou zere as Vidas do rival.</p>
          </div>
          <div class="offer-card">
            <div class="card-art-header">
              <div class="card-art-medallion">${cueSvg('bar', 32)}</div>
              <h4>TACO ESTILINGUE E MIRA FINA</h4>
            </div>
            <p>Clique ao redor da branca para posicionar o taco; segure e puxe para tras como elastico para carregar e solte! Empurre de volta (ou Esc) para cancelar.</p>
          </div>
          <div class="offer-card">
            <div class="card-art-header">
              <div class="card-art-medallion" style="color:var(--cyan)">${uiIcon('move4', 28)}</div>
              <h4>FALTAS E BOLA NA MAO</h4>
            </div>
            <p>Derrubar a branca, errar todas as bolas ou bater no grupo errado (exceto no estouro inicial) tira 1 Vida e entrega <strong>Bola na Mao</strong> (arraste a branca livremente).</p>
          </div>
          <div class="offer-card">
            <div class="card-art-header">
              <div class="card-art-medallion">${trickSvg('padlock', 32)}</div>
              <h4>TRUQUES 3D NA MOLDURA E CAMERA</h4>
            </div>
            <p>Truques ficam em pe na moldura da mesa (verde = seus; vermelha = rival). No celular ou PC: use <strong>ANDAR/CAM</strong> para caminhar pelo boteco com joystick (e 1ª pessoa), arraste fora da mesa ou use os 9 angulos rapidos!</p>
          </div>
        </div>
      `;
    } else if (tab === 'balls') {
      const list = (Object.keys(BALL_MUTATIONS) as BallMutationId[])
        .map((id) => {
          const d = BALL_MUTATIONS[id];
          return `
            <div class="offer-card">
              <div class="card-art-header">
                <div class="card-art-medallion">${ballMutationSvg(id, 34, 'player')}</div>
                <div>
                  <span class="cat-pill cat-ball">MASSA ${d.mass}x · $${d.price}</span>
                  <h4 style="margin-top:3px">${d.name}</h4>
                </div>
              </div>
              <p>${d.desc}</p>
            </div>
          `;
        })
        .join('');
      bodyHtml = `<div class="grid-3">${list}</div>`;
    } else if (tab === 'tricks') {
      const list = (Object.keys(SABOTAGES) as SabotageId[])
        .map((id) => {
          const d = SABOTAGES[id];
          return `
            <div class="offer-card">
              <div class="card-art-header">
                <div class="card-art-medallion">${trickSvg(id, 34)}</div>
                <div>
                  <span class="cat-pill cat-sabotage">TRUQUE · $${d.price}</span>
                  <h4 style="margin-top:3px">${d.name}</h4>
                </div>
              </div>
              <p>${d.desc}</p>
            </div>
          `;
        })
        .join('');
      bodyHtml = `<div class="grid-3">${list}</div>`;
    } else {
      const cuesCards = (Object.keys(CUES) as CueId[])
        .map((id) => {
          const d = CUES[id];
          return `
            <div class="offer-card">
              <div class="card-art-header">
                <div class="card-art-medallion">${cueSvg(id, 32)}</div>
                <div>
                  <span class="cat-pill cat-cue">TACO · FORCA ${Math.round(d.powerMult * 100)}%</span>
                  <h4 style="margin-top:3px">${d.name}</h4>
                </div>
              </div>
              <p>${d.desc}</p>
            </div>
          `;
        })
        .join('');
      const relicCards = (Object.keys(RELICS) as RelicId[])
        .map((id) => {
          const d = RELICS[id];
          return `
            <div class="offer-card">
              <div class="card-art-header">
                <div class="card-art-medallion">${relicSvg(id, 30)}</div>
                <div>
                  <span class="cat-pill cat-relic">AMULETO · $${d.price}</span>
                  <h4 style="margin-top:3px">${d.name}</h4>
                </div>
              </div>
              <p>${d.desc}</p>
            </div>
          `;
        })
        .join('');
      bodyHtml = `<div class="grid-3">${cuesCards}${relicCards}</div>`;
    }

    this.showModal(`
      <div class="modal-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <h2 class="modal-title">${uiIcon('book', 20)} GUIA E COLECAO</h2>
          <button class="btn-primary" id="codex-close">FECHAR</button>
        </div>

        <div class="tab-bar">
          <button class="tab-btn ${tab === 'rules' ? 'active' : ''}" data-tab="rules">COMO JOGAR</button>
          <button class="tab-btn ${tab === 'balls' ? 'active' : ''}" data-tab="balls">BOLAS (${Object.keys(BALL_MUTATIONS).length})</button>
          <button class="tab-btn ${tab === 'tricks' ? 'active' : ''}" data-tab="tricks">TRUQUES (${Object.keys(SABOTAGES).length})</button>
          <button class="tab-btn ${tab === 'arsenal' ? 'active' : ''}" data-tab="arsenal">TACOS E AMULETOS (${Object.keys(CUES).length + Object.keys(RELICS).length})</button>
        </div>

        ${bodyHtml}
      </div>
    `);

    this.elModal.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.showCodexModal(btn.dataset.tab as CodexTabId, returnTo);
      });
    });

    document.getElementById('codex-close')?.addEventListener('click', () => {
      if (returnTo === 'title') this.showTitleModal();
      else if (returnTo === 'pause') this.showPauseModal();
      else this.hideModal();
    });
  }

  private buildShopOfferDeltaHtml(of: ShopOffer): string {
    if (of.kind === 'cue') {
      const cand = CUES[of.id as CueId];
      const curId = this.state.cues[this.state.activeCueIdx] ?? 'bar';
      const cur = CUES[curId];
      const pDiff = Math.round((cand.powerMult - cur.powerMult) * 100);
      const gDiff = Math.round(cand.guideLength - cur.guideLength);
      const sDiff = Math.round((cand.spinMult - cur.spinMult) * 100);
      const fmtPct = (v: number, lbl: string) =>
        v === 0
          ? `<span class="delta-neu">${lbl} =</span>`
          : `<span class="${v > 0 ? 'delta-pos' : 'delta-neg'}">${v > 0 ? '+' : ''}${v}% ${lbl}</span>`;
      const fmtU = (v: number, lbl: string) =>
        v === 0
          ? `<span class="delta-neu">${lbl} =</span>`
          : `<span class="${v > 0 ? 'delta-pos' : 'delta-neg'}">${v > 0 ? '+' : ''}${v}u ${lbl}</span>`;
      return `<div class="shop-delta-box">
        <span class="delta-neu">vs ${cur.shortName}:</span>
        ${fmtPct(pDiff, 'Forca')} · ${fmtU(gDiff, 'Guia')} · ${fmtPct(sDiff, 'Efeito')}
      </div>`;
    }
    if (of.kind === 'ball') {
      const cand = BALL_MUTATIONS[of.id as BallMutationId];
      const slotIdx = Math.max(
        0,
        Math.min(this.state.playerDeck.length - 1, this.state.selectedDeckSlot)
      );
      const curMut = BALL_MUTATIONS[this.state.playerDeck[slotIdx] ?? 'classic'];
      const mDiff = cand.mass - curMut.mass;
      const mSpan =
        Math.abs(mDiff) < 0.01
          ? `<span class="delta-neu">Massa ${cand.mass.toFixed(2)}x</span>`
          : `<span class="${mDiff > 0 ? 'delta-pos' : 'delta-neu'}">Massa ${mDiff > 0 ? '+' : ''}${mDiff.toFixed(2)}x</span>`;
      return `<div class="shop-delta-box">
        <span class="delta-neu">Sai #${slotIdx + 1} ${curMut.name}:</span> ${mSpan}
      </div>`;
    }
    if (of.kind === 'sabotage') {
      const d = SABOTAGES[of.id as SabotageId];
      const tMap: Record<string, string> = {
        self: 'Buff na Tacada',
        opponent: 'Sabota Rival',
        pocket: 'Tranca Cacapa',
        match: 'Altera Mesa',
      };
      return `<div class="shop-delta-box">
        <span class="delta-pos">${tMap[d.target] ?? 'Tatico'}</span> ·
        <span class="delta-neu">Slots: ${this.state.playerItems.length}/4</span>
      </div>`;
    }
    return `<div class="shop-delta-box">
      <span class="delta-pos">Passivo Permanente</span> ·
      <span class="delta-neu">Amuletos: ${this.state.relics.length}/4</span>
    </div>`;
  }

  private showShopModal(winReason: string, bonusCash: number): void {
    const deckHtml = this.state.playerDeck
      .map(
        (m, i) => `
        <button class="deck-chip ${i === this.state.selectedDeckSlot ? 'target-slot' : ''}" data-slot="${i}" title="Clique para escolher qual bola sera substituida ao comprar uma Bola Mutante">
          ${ballMutationSvg(m, 20, 'player')}
          <span>#${i + 1} ${BALL_MUTATIONS[m].name}</span>
          ${i === this.state.selectedDeckSlot ? uiIcon('star', 12) : ''}
        </button>`
      )
      .join('');

    const sellItemsHtml =
      this.state.playerItems.length === 0
        ? `<span style="color:var(--muted)">Sem truques</span>`
        : this.state.playerItems
            .map(
              (id, idx) =>
                `<button class="deck-chip" data-sell-item="${idx}" title="Vender por +$2">${trickSvg(id, 18)} ${SABOTAGES[id].name} (+$2)</button>`
            )
            .join('');

    const relicsManageHtml =
      this.state.relics.length === 0
        ? `<span style="color:var(--muted)">Sem amuletos</span>`
        : this.state.relics
            .map(
              (id, idx) =>
                `<button class="deck-chip" data-sell-relic="${idx}" title="${RELICS[id].desc}">${relicSvg(id, 18)} ${RELICS[id].name} (+$3)</button>`
            )
            .join('');

    const cuesManageHtml = this.state.cues
      .map((cId, idx) => {
        const active = idx === this.state.activeCueIdx;
        const canSellCue = this.state.cues.length > 1 && !active;
        const sellVal = Math.max(1, Math.floor(CUES[cId].price * 0.5));
        const sellBtn = canSellCue
          ? `<button class="deck-chip" data-sell-cue="${idx}" title="Vender taco extra por +$${sellVal}">VENDER ${CUES[cId].shortName} (+$${sellVal})</button>`
          : '';
        return `<button class="deck-chip ${active ? 'target-slot' : ''}" data-cue-manage="${idx}" title="${CUES[cId].desc}">
          ${cueSvg(cId, 18)} ${CUES[cId].name} ${active ? '(EQUIPADO)' : '(EQUIPAR)'}
        </button>${sellBtn}`;
      })
      .join('');

    const offersHtml = this.state.shopOffers
      .map((of, idx) => {
        let title = '';
        let kindTag = '';
        let catClass = '';
        let artHtml = '';
        let desc = '';
        let fullBlocked = false;
        if (of.kind === 'ball') {
          const d = BALL_MUTATIONS[of.id as BallMutationId];
          title = d.name;
          kindTag = `TROCA BOLA #${this.state.selectedDeckSlot + 1}`;
          catClass = 'cat-ball';
          artHtml = ballMutationSvg(of.id as BallMutationId, 34, 'player');
          desc = d.desc;
        } else if (of.kind === 'cue') {
          const d = CUES[of.id as CueId];
          title = d.name;
          kindTag = 'TACO NOVO';
          catClass = 'cat-cue';
          artHtml = cueSvg(of.id as CueId, 34);
          desc = d.desc;
        } else if (of.kind === 'sabotage') {
          const d = SABOTAGES[of.id as SabotageId];
          title = d.name;
          fullBlocked = this.state.playerItems.length >= 4;
          kindTag = fullBlocked ? 'TRUQUE (LOTADO)' : 'TRUQUE DE MESA';
          catClass = 'cat-sabotage';
          artHtml = trickSvg(of.id as SabotageId, 34);
          desc = d.desc;
        } else {
          const d = RELICS[of.id as RelicId];
          title = d.name;
          fullBlocked = this.state.relics.length >= 4;
          kindTag = fullBlocked ? 'AMULETO (LOTADO)' : 'AMULETO PASSIVO';
          catClass = 'cat-relic';
          artHtml = relicSvg(of.id as RelicId, 32);
          desc = d.desc;
        }

        const deltaHtml = this.buildShopOfferDeltaHtml(of);
        const canBuy = !of.sold && !fullBlocked && this.state.cash >= of.price;
        const btnLabel = of.sold
          ? `${uiIcon('check', 13)} COMPRADO`
          : fullBlocked
          ? 'LOTADO'
          : `COMPRAR · $${of.price}`;

        return `
          <div class="offer-card">
            <div style="display:flex;flex-direction:column;gap:5px">
              <span class="cat-pill ${catClass}">${kindTag}</span>
              <div class="card-art-header">
                <div class="card-art-medallion">${artHtml}</div>
                <h4>${title}</h4>
              </div>
              ${deltaHtml}
              <p>${desc}</p>
            </div>
            <button class="btn-primary" data-buy="${idx}" ${canBuy ? '' : 'disabled'}>
              ${btnLabel}
            </button>
          </div>
        `;
      })
      .join('');

    const canHeal = this.state.playerLives < this.state.playerMaxLives && this.state.cash >= 3;
    const canBuyMaxLife =
      !this.state.maxLifeBought && this.state.playerMaxLives < 4 && this.state.cash >= 7;
    const canReroll = this.state.cash >= this.state.rerollCost;
    const livesHearts = Array.from(
      { length: this.state.playerMaxLives },
      (_, i) =>
        `<span class="heart-pip ${i < this.state.playerLives ? 'p-on' : 'off'}">${uiIcon('heart', 14)}</span>`
    ).join('');
    const bonusTxt = bonusCash > 0 ? ` (+$${bonusCash})` : '';

    this.showModal(`
      <div class="modal-card">
        ${this.renderCampaignStepperHtml(true)}

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">
          <div>
            <div style="font-size:11px;color:var(--ok-bright);font-weight:800">${winReason}${bonusTxt}</div>
            <h2 class="modal-title">BALCAO CLANDESTINO</h2>
          </div>
          <div style="display:flex;align-items:center;gap:10px">
            <span class="lives-row" title="Suas Vidas">${livesHearts}</span>
            <span class="cash-pill" style="font-size:15px;padding:3px 11px">${uiIcon('coin', 16)} $${this.state.cash}</span>
          </div>
        </div>

        <div class="deck-strip">
          <strong>BOLAS (slot alvo):</strong> ${deckHtml}
        </div>

        <div class="deck-strip">
          <strong>TRUQUES (${this.state.playerItems.length}/4):</strong> ${sellItemsHtml} ·
          <strong>AMULETOS (${this.state.relics.length}/4):</strong> ${relicsManageHtml} ·
          <strong>TACOS:</strong> ${cuesManageHtml}
        </div>

        <div class="grid-4">${offersHtml}</div>

        <div class="modal-actions" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn-mini" id="shop-reroll" ${canReroll ? '' : 'disabled'}>
              ${uiIcon('dice', 15)} ROLAR OFERTAS ($${this.state.rerollCost})
            </button>
            <button class="btn-mini" id="shop-heal" ${canHeal ? '' : 'disabled'}>
              ${uiIcon('heal', 14)} CURAR +1 VIDA ($3)
            </button>
            <button class="btn-mini" id="shop-max-life" ${canBuyMaxLife ? '' : 'disabled'}>
              ${uiIcon('heart', 14)} ${this.state.playerMaxLives >= 4 ? 'VIDA MAX (4/4)' : '+1 VIDA MAX ($7)'}
            </button>
          </div>
          <button class="btn-primary" id="shop-next">
            PROXIMA MESA (${this.state.stage + 1}/${this.state.maxStages}) ${uiIcon('arrow_right', 15)}
          </button>
        </div>
      </div>
    `);

    this.elModal.querySelectorAll<HTMLButtonElement>('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.state.selectedDeckSlot = Number(btn.dataset.slot);
        saveActiveRun(this.state);
        this.showShopModal(winReason, bonusCash);
      });
    });

    this.elModal.querySelectorAll<HTMLButtonElement>('[data-sell-item]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.sellItem);
        if (this.state.playerItems[idx]) {
          this.state.playerItems.splice(idx, 1);
          this.state.cash += 2;
          sound.playCoinClink();
          saveActiveRun(this.state);
          this.updateHud();
          this.showShopModal(winReason, bonusCash);
        }
      });
    });

    this.elModal.querySelectorAll<HTMLButtonElement>('[data-sell-relic]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.sellRelic);
        if (this.state.relics[idx]) {
          this.state.relics.splice(idx, 1);
          this.state.cash += 3;
          sound.playCoinClink();
          saveActiveRun(this.state);
          this.updateHud();
          this.showShopModal(winReason, bonusCash);
        }
      });
    });

    this.elModal.querySelectorAll<HTMLButtonElement>('[data-cue-manage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.cueManage);
        if (!this.state.cues[idx] || idx === this.state.activeCueIdx) return;
        this.state.activeCueIdx = idx;
        saveActiveRun(this.state);
        this.updateHud();
        this.showShopModal(winReason, bonusCash);
      });
    });

    this.elModal.querySelectorAll<HTMLButtonElement>('[data-sell-cue]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.sellCue);
        const cId = this.state.cues[idx];
        if (this.state.cues.length > 1 && idx !== this.state.activeCueIdx && cId) {
          const sellVal = Math.max(1, Math.floor(CUES[cId].price * 0.5));
          this.state.cues.splice(idx, 1);
          if (this.state.activeCueIdx > idx) this.state.activeCueIdx--;
          this.state.cash += sellVal;
          sound.playCoinClink();
          saveActiveRun(this.state);
          this.updateHud();
          this.showShopModal(winReason, bonusCash);
        }
      });
    });

    this.elModal.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.buy);
        this.buyShopOffer(idx, winReason, bonusCash);
      });
    });

    document.getElementById('shop-reroll')?.addEventListener('click', () => {
      if (this.state.cash < this.state.rerollCost) return;
      this.state.cash -= this.state.rerollCost;
      this.state.rerollCost += 1;
      this.generateShopOffers();
      sound.playSabotage();
      saveActiveRun(this.state);
      this.updateHud();
      this.showShopModal(winReason, bonusCash);
    });

    document.getElementById('shop-heal')?.addEventListener('click', () => {
      if (this.state.cash < 3 || this.state.playerLives >= this.state.playerMaxLives) return;
      this.state.cash -= 3;
      this.state.playerLives++;
      sound.playCoinClink();
      saveActiveRun(this.state);
      this.updateHud();
      this.showShopModal(winReason, bonusCash);
    });

    document.getElementById('shop-max-life')?.addEventListener('click', () => {
      if (this.state.maxLifeBought || this.state.playerMaxLives >= 4 || this.state.cash < 7)
        return;
      this.state.cash -= 7;
      this.state.maxLifeBought = true;
      this.state.playerMaxLives = 4;
      this.state.playerLives = Math.min(4, this.state.playerLives + 1);
      sound.playCoinClink();
      saveActiveRun(this.state);
      this.updateHud();
      this.showShopModal(winReason, bonusCash);
    });

    document.getElementById('shop-next')?.addEventListener('click', () => {
      this.prepareNextStageSelection();
    });
  }

  private buyShopOffer(idx: number, winReason: string, bonusCash: number): void {
    const of = this.state.shopOffers[idx];
    if (!of || of.sold || this.state.cash < of.price) return;

    if (of.kind === 'sabotage' && this.state.playerItems.length >= 4) {
      this.showToast('BANDEJA DE SABOTAGENS CHEIA (VENDA UM ITEM ACIMA)', 2.0);
      return;
    }
    if (of.kind === 'relic' && this.state.relics.length >= 4) {
      this.showToast('BALCAO DE AMULETOS CHEIO (MAX 4)', 2.0);
      return;
    }

    this.state.cash -= of.price;
    of.sold = true;
    sound.playCoinClink();

    if (of.kind === 'ball') {
      const mut = of.id as BallMutationId;
      const slot = Math.max(
        0,
        Math.min(this.state.playerDeck.length - 1, this.state.selectedDeckSlot)
      );
      this.state.playerDeck[slot] = mut;
      const nextClassic = this.state.playerDeck.indexOf('classic');
      if (nextClassic >= 0) this.state.selectedDeckSlot = nextClassic;
    } else if (of.kind === 'cue') {
      const cId = of.id as CueId;
      this.state.cues.push(cId);
      this.state.activeCueIdx = this.state.cues.length - 1;
    } else if (of.kind === 'sabotage') {
      const sId = of.id as SabotageId;
      this.state.playerItems.push(sId);
      this.queueTrickShowcase('player', 'receive', sId);
    } else if (of.kind === 'relic') {
      this.state.relics.push(of.id as RelicId);
    }

    saveActiveRun(this.state);
    this.updateHud();
    this.showShopModal(winReason, bonusCash);
  }

  private prepareNextStageSelection(): void {
    this.state.stage++;
    const nextOpp = OPPONENTS[Math.min(OPPONENTS.length - 1, this.state.stage - 1)];
    const tierTables = TABLES.filter((t) => t.tier === this.state.stage);

    if (tierTables.length <= 1) {
      this.startMatchOnTable(tierTables[0] ?? TABLES[TABLES.length - 1], nextOpp);
      return;
    }

    this.state.phase = 'table_select';
    this.state.tableChoices = tierTables;
    saveActiveRun(this.state);
    this.renderTableSelectModal();
  }

  private renderTableSelectModal(): void {
    const nextOpp = OPPONENTS[Math.min(OPPONENTS.length - 1, this.state.stage - 1)];
    const tierTables =
      this.state.tableChoices.length > 0
        ? this.state.tableChoices
        : TABLES.filter((t) => t.tier === this.state.stage);

    const cardsHtml = tierTables
      .map(
        (t, i) => `
        <div class="offer-card" data-pick-table="${i}" style="cursor:pointer">
          <div style="display:flex;flex-direction:column;gap:6px">
            <span class="cat-pill cat-cue">MESA ${this.state.stage}/${this.state.maxStages} · ${t.pockets.length} CACAPAS</span>
            <h4>${t.name}</h4>
            <p>${t.subtitle}</p>
            <div class="deck-strip" style="font-size:10px;padding:4px 8px">
              <span>Zonas no pano: <strong>${t.surfaces.length}</strong></span> ·
              <span>Pilares: <strong>${t.pins.length}</strong></span> ·
              <span>Recompensa: <strong>+$${nextOpp.rewardCash}</strong></span>
            </div>
          </div>
          <button class="btn-primary" style="width:100%">
            ENTRAR NESTA MESA ${uiIcon('arrow_right', 14)}
          </button>
        </div>
      `
      )
      .join('');

    this.showModal(`
      <div class="modal-card">
        ${this.renderCampaignStepperHtml(false)}
        <div style="display:flex;align-items:center;gap:12px">
          ${avatarSvg(nextOpp.id, 46)}
          <div>
            <h2 class="modal-title">ESCOLHA O PROXIMO ANTRO</h2>
            <p class="modal-sub">Adversario da Mesa ${this.state.stage}: <strong>${nextOpp.name} (${nextOpp.title} · ${nextOpp.maxLives} Vidas)</strong></p>
          </div>
        </div>
        <div class="grid-2">${cardsHtml}</div>
      </div>
    `);

    this.elModal.querySelectorAll<HTMLElement>('[data-pick-table]').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = Number(card.dataset.pickTable);
        this.startMatchOnTable(tierTables[idx], nextOpp);
      });
    });
  }

  private showVictoryModal(reason: string): void {
    this.showModal(`
      <div class="modal-card">
        <div style="font-size:11px;color:var(--ok);font-weight:bold">CAMPANHA CONCLUIDA</div>
        <h1 class="modal-title">VOCE QUEBROU A BANCA DO CRUPIE!</h1>
        <p class="modal-sub">${reason}</p>
        <div class="deck-strip">
          <span>Mesas vencidas: <strong>${this.state.stats.tablesWon}</strong></span> ·
          <span>Bolas encacapadas: <strong>${this.state.stats.ballsPocketed}</strong></span> ·
          <span>Sabotagens usadas: <strong>${this.state.stats.sabotagesUsed}</strong></span> ·
          <span>Faltas forcadas no rival: <strong>${this.state.stats.foulsForced}</strong></span>
        </div>
        <div style="display:flex;justify-content:flex-end">
          <button class="btn-primary" id="btn-play-again">ESCOLHER NOVO ESTILO E JOGAR</button>
        </div>
      </div>
    `);
    document
      .getElementById('btn-play-again')
      ?.addEventListener('click', () => this.showTitleModal());
  }

  private showGameOverModal(reason: string): void {
    this.showModal(`
      <div class="modal-card">
        <div style="font-size:11px;color:var(--danger);font-weight:bold">FIM DE LINHA NA MESA ${this.state.stage}</div>
        <h1 class="modal-title" style="color:var(--danger)">ELIMINADO NO PORAO</h1>
        <p class="modal-sub">${reason}</p>
        <div class="deck-strip">
          <span>Mesas vencidas: <strong>${this.state.stats.tablesWon}</strong></span> ·
          <span>Bolas encacapadas: <strong>${this.state.stats.ballsPocketed}</strong></span> ·
          <span>Sabotagens usadas: <strong>${this.state.stats.sabotagesUsed}</strong></span>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px">
          <button class="btn-mini" id="btn-change-style">TROCAR ESTILO</button>
          <button class="btn-primary" id="btn-retry-run">TENTAR NOVAMENTE</button>
        </div>
      </div>
    `);
    document
      .getElementById('btn-change-style')
      ?.addEventListener('click', () => this.showTitleModal());
    document
      .getElementById('btn-retry-run')
      ?.addEventListener('click', () => this.startNewRun(this.chosenLoadoutId));
  }

  public updateHud(): void {
    const s = this.state;
    this.elStage.textContent = `MESA ${s.stage}/${s.maxStages} · ${s.tableDef.name.toUpperCase()}`;
    this.elCash.innerHTML = `${uiIcon('coin', 14)}<span>$${s.cash}</span>`;
    this.elEnemyName.textContent = s.opponent.name.toUpperCase();
    this.elEnemyAvatar.innerHTML = avatarSvg(s.opponent.id, 34);

    // Active-turn highlight on Top VS Duel Cards (8 Ball Pool familiarity!)
    const isPlayerTurn = s.turn === 'player' && s.phase !== 'title';
    const isEnemyTurn = s.turn === 'enemy' && s.phase !== 'title';
    this.elVsPlayerCard.classList.toggle('player-active', isPlayerTurn);
    this.elVsEnemyCard.classList.toggle('enemy-active', isEnemyTurn);
    this.elPlayerTurn.innerHTML = isPlayerTurn
      ? `<span class="turn-badge p-turn">SEU TURNO</span>`
      : '';
    this.elEnemyTurn.innerHTML = isEnemyTurn
      ? `<span class="turn-badge e-turn">VEZ DELE</span>`
      : '';

    let pHtml = '';
    for (let i = 0; i < s.playerMaxLives; i++) {
      pHtml += `<span class="heart-pip ${i < s.playerLives ? 'p-on' : 'off'}">${uiIcon('heart', 14)}</span>`;
    }
    this.elPlayerLives.innerHTML = pHtml;

    let eHtml = '';
    for (let i = 0; i < s.enemyMaxLives; i++) {
      eHtml += `<span class="heart-pip ${i < s.enemyLives ? 'e-on' : 'off'}">${uiIcon('heart', 14)}</span>`;
    }
    this.elEnemyLives.innerHTML = eHtml;

    // 8-Ball-Pool-style visual remaining ball rack sockets inside both Top VS Cards!
    const pBalls = s.balls.filter((b) => b.owner === 'player');
    const pActive = pBalls.filter((b) => !b.pocketed);
    if (pBalls.length > 0 && pActive.length === 0) {
      this.elPlayerRack.innerHTML = `<span class="rack-8-pill">${ballMutationSvg('classic', 13, 'eight')} MIRA NA 8!</span>`;
    } else {
      this.elPlayerRack.innerHTML = pBalls
        .map((b) => {
          if (b.pocketed) return `<span class="rack-socket"></span>`;
          const tag = BALL_MUTATIONS[b.mutation].shortTag || '';
          return `<span class="rack-socket filled-p" title="${BALL_MUTATIONS[b.mutation].name}">${tag}</span>`;
        })
        .join('');
    }

    const eBalls = s.balls.filter((b) => b.owner === 'enemy');
    const eActive = eBalls.filter((b) => !b.pocketed);
    const enemyTricksBadges =
      s.enemyItems.length > 0
        ? s.enemyItems
            .map(
              (tId, idx) =>
                `<span class="enemy-trick-mini" data-enemy-trick="${idx}" title="Truque do Rival: ${SABOTAGES[tId].name}">${trickSvg(tId, 14)}</span>`
            )
            .join('')
        : '';
    if (eBalls.length > 0 && eActive.length === 0) {
      this.elEnemyRack.innerHTML = `${enemyTricksBadges}<span class="rack-8-pill">${ballMutationSvg('classic', 13, 'eight')} RIVAL NA 8!</span>`;
    } else {
      const rackHtml = eBalls
        .map((b) => {
          if (b.pocketed) return `<span class="rack-socket"></span>`;
          const tag = BALL_MUTATIONS[b.mutation].shortTag || '';
          return `<span class="rack-socket filled-e" title="${BALL_MUTATIONS[b.mutation].name}">${tag}</span>`;
        })
        .join('');
      this.elEnemyRack.innerHTML = `${enemyTricksBadges}${rackHtml}`;
    }
    this.elEnemyRack.querySelectorAll<HTMLElement>('[data-enemy-trick]').forEach((el) => {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const idx = Number(el.dataset.enemyTrick);
        const itemId = this.state.enemyItems[idx];
        if (itemId) this.inspectEnemyTrickOnRail(itemId);
      });
    });

    const sawWarn = s.sawActiveTurns > 0 ? '[SERRA 2X] ' : '';
    this.elSpeech.textContent = `${sawWarn}${s.opponentSpeech}`;

    const activeCueId = s.cues[s.activeCueIdx] ?? 'bar';
    const cueDef = CUES[activeCueId];
    const cueCountBadge = s.cues.length > 1 ? ` (${s.activeCueIdx + 1}/${s.cues.length})` : '';
    this.elBtnCue.innerHTML = `${cueSvg(activeCueId, 16)}<span>${cueDef.shortName}${cueCountBadge}</span>`;

    // Action hint bar (Padlock select, Stain wipe/place, OR Ball-in-hand hint)
    if (s.phase === 'selecting_pocket') {
      this.elActionHint.innerHTML = `
        ${trickSvg('padlock', 20)}
        <span style="color:var(--amber-bright);font-weight:800">TOQUE NUMA CACAPA ABERTA PARA TRANCAR</span>
        <button class="btn-mini" id="btn-cancel-padlock">CANCELAR</button>
      `;
      this.elActionHint.classList.add('visible');
      document
        .getElementById('btn-cancel-padlock')
        ?.addEventListener('click', () => this.cancelPocketSelection());
    } else if (s.phase === 'selecting_stain') {
      this.elActionHint.innerHTML = `
        ${trickSvg('copo_sujo', 20)}
        <span style="color:var(--amber-bright);font-weight:800">TOQUE NO PANO P/ VIRAR O COPO SUJO (MANCHA ALEATORIA)</span>
        <button class="btn-mini active-mode" id="btn-spill-center">JOGAR NO MEIO</button>
        <button class="btn-mini" id="btn-done-stain">CANCELAR</button>
      `;
      this.elActionHint.classList.add('visible');
      document
        .getElementById('btn-spill-center')
        ?.addEventListener('click', () =>
          this.applyRandomDirtyCupAt('player', -15, 0, this.pendingStainSlotIdx)
        );
      document
        .getElementById('btn-done-stain')
        ?.addEventListener('click', () => this.finishStainSelection(true));
    } else if (s.phase === 'player_aim' && s.ballInHand) {
      this.elActionHint.innerHTML = `
        <span style="color:var(--cyan);display:inline-flex">${uiIcon('move4', 16)}</span>
        <span style="color:#a5f3fc;font-weight:800">BOLA NA MAO: ARRASTE A BRANCA PARA REPOSICIONAR</span>
      `;
      this.elActionHint.classList.add('visible');
    } else {
      this.elActionHint.classList.remove('visible');
    }

    // Bottom-Left: 4 Visual SVG Trick Slots with hotkey corner numbers [1..4]
    let sabHtml = `<span class="tray-caption">TRUQUES</span>`;
    for (let i = 0; i < 4; i++) {
      const item = s.playerItems[i];
      if (item) {
        const def = SABOTAGES[item];
        sabHtml += `
          <button class="slot-btn" data-sab="${i}" title="[Tecla ${i + 1}] ${def.name}: ${def.desc}">
            <span class="slot-hotkey">${i + 1}</span>
            ${trickSvg(item, 25)}
          </button>`;
      } else {
        sabHtml += `<button class="slot-btn empty" disabled></button>`;
      }
    }
    this.elSabotageTray.innerHTML = sabHtml;
    this.elSabotageTray.querySelectorAll<HTMLButtonElement>('[data-sab]').forEach((btn) => {
      btn.addEventListener('click', () => this.inspectSabotageSlot(Number(btn.dataset.sab)));
    });

    // Bottom-Right: Visual SVG Amulet Slots + Balatro-style Run Deck Peek button
    let relHtml = '';
    for (const rId of s.relics) {
      const rDef = RELICS[rId];
      relHtml += `<button class="slot-btn relic" data-rel="${rId}" title="${rDef.name}: ${rDef.desc}">${relicSvg(rId, 22)}</button>`;
    }
    this.elRelicTray.innerHTML = relHtml;
    this.elRelicTray.querySelectorAll<HTMLButtonElement>('[data-rel]').forEach((btn) => {
      btn.addEventListener('click', () => this.inspectRelicSlot(btn.dataset.rel as RelicId));
    });

    this.elBtnDeckPeek.innerHTML = `${uiIcon('bag_balls', 17)}<span>BOLAS (${s.playerDeck.length})</span>`;

    this.syncActiveModifiersStrip();
    this.updateAimSafetyHud();
  }

  private syncActiveModifiersStrip(): void {
    const s = this.state;
    const inMatch =
      s.phase === 'player_aim' ||
      s.phase === 'selecting_pocket' ||
      s.phase === 'selecting_stain' ||
      s.phase === 'enemy_thinking' ||
      s.phase === 'simulating';
    if (!inMatch) {
      this.elActiveModsStrip.innerHTML = '';
      return;
    }

    const pills: string[] = [];
    if (s.sawActiveTurns > 0) {
      pills.push(
        `<span class="mod-pill hazard" data-mod-target="table">${uiIcon('warn', 11)} SERRA 2X (${s.sawActiveTurns}T)</span>`
      );
    }
    if (s.rabbitFootReady) {
      pills.push(
        `<span class="mod-pill buff" data-mod-target="player">${uiIcon('check', 11)} PE DE COELHO</span>`
      );
    }
    if (s.playerLives <= 2 && s.relics.includes('caramelo_collar')) {
      pills.push(
        `<span class="mod-pill buff" data-mod-target="player">CARAMELO ATIVO</span>`
      );
    }
    if (s.playerMods.superPower) {
      pills.push(`<span class="mod-pill buff" data-mod-target="player">COICE 2.35X</span>`);
    }
    if (s.playerMods.multiCue) {
      pills.push(`<span class="mod-pill buff" data-mod-target="player">BRANCA 3X</span>`);
    }
    if (s.playerMods.ghostCuePass) {
      pills.push(`<span class="mod-pill buff" data-mod-target="player">FANTASMA</span>`);
    }
    if (s.playerMods.magnetPull > 0.05) {
      pills.push(`<span class="mod-pill buff" data-mod-target="player">IMA ATIVO</span>`);
    }
    if (s.playerMods.drankThisTurn) {
      pills.push(`<span class="mod-pill buff" data-mod-target="player">CACHACA +38%</span>`);
    }
    if (s.playerMods.extraJitter > 0.02) {
      pills.push(
        `<span class="mod-pill debuff" data-mod-target="player">${uiIcon('warn', 11)} SEU GIZ TORTO</span>`
      );
    }
    if (s.playerMods.blindSmoke) {
      pills.push(
        `<span class="mod-pill debuff" data-mod-target="player">${uiIcon('warn', 11)} FUMACA</span>`
      );
    }
    if (s.enemyMods.extraJitter > 0.02) {
      pills.push(
        `<span class="mod-pill buff" data-mod-target="enemy">RIVAL C/ GIZ TORTO</span>`
      );
    }
    if (s.enemyMods.blindSmoke) {
      pills.push(
        `<span class="mod-pill buff" data-mod-target="enemy">RIVAL NA FUMACA</span>`
      );
    }

    this.elActiveModsStrip.innerHTML = pills.join('');
    this.elActiveModsStrip.querySelectorAll<HTMLElement>('[data-mod-target]').forEach((el) => {
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const t = el.dataset.modTarget;
        if (t === 'enemy') this.inspectOpponentDossier();
        else if (t === 'table') this.inspectCurrentTableHud();
        else this.inspectPlayerStatusHud();
      });
    });
  }

  private updateAimSafetyHud(): void {
    const slot = document.getElementById('hud-safety-slot');
    if (!slot) return;

    const s = this.state;
    const cueDef = CUES[s.cues[s.activeCueIdx] ?? 'bar'];
    const pLeft = s.balls.filter((b) => b.owner === 'player' && !b.pocketed).length;

    let safetyHtml = '';
    if (s.phase === 'player_aim') {
      const cueBall = s.balls.find((b) => b.owner === 'cue' && !b.pocketed);
      if (s.playerMods.blindSmoke) {
        safetyHtml = `<span class="safety-tag safety-warn">${uiIcon('warn', 12)} FUMACA</span>`;
      } else if (cueBall) {
        const mult = s.relics.includes('glass_eye') ? 1.75 : 1.0;
        const prev = computeAimPreview(
          cueBall,
          s.aimAngle,
          s.balls,
          s.tableDef,
          cueDef.guideLength * mult,
          cueDef.postGuideLength * mult,
          s.spinTop * cueDef.spinMult,
          s.spinSide * cueDef.spinMult,
          s.pockets,
          s.surfaces,
          cueDef.cueMassMult,
          s.pullPower,
          s.playerMods.ghostCuePass
        );
        const targetOwner = pLeft > 0 ? 'player' : 'eight';
        const breakLegal =
          s.isBreakShot && prev.hitBall !== null && prev.hitBall.owner !== 'eight';
        const legal =
          !prev.hitSpikeHazard &&
          prev.hitBall !== null &&
          (breakLegal ||
            prev.hitBall.owner === targetOwner ||
            prev.hitBall.mutation === 'ghost');
        if (s.isBreakShot && legal) {
          safetyHtml = `<span class="safety-tag safety-hand">${uiIcon('check', 12)} ESTOURO LIVRE</span>`;
        } else if (legal && prev.cueScratchRisk) {
          safetyHtml = `<span class="safety-tag safety-warn">${uiIcon('skull', 12)} RISCO DA BRANCA</span>`;
        } else {
          safetyHtml = legal
            ? `<span class="safety-tag safety-ok">${uiIcon('check', 12)} ${pLeft === 0 ? 'MIRA NA 8!' : 'MIRA LIMPA'}</span>`
            : `<span class="safety-tag safety-warn">${uiIcon('warn', 12)} FALTA (-1 VIDA)</span>`;
        }
      }
    } else if (s.phase === 'enemy_thinking') {
      safetyHtml = `<span class="safety-tag safety-warn">VEZ DO RIVAL</span>`;
    } else if (s.phase === 'selecting_pocket') {
      safetyHtml = `<span class="safety-tag safety-ok">ESCOLHA A CACAPA</span>`;
    } else if (s.phase === 'selecting_stain') {
      safetyHtml = `<span class="safety-tag safety-hand">ONDE VIRAR O COPO?</span>`;
    }
    slot.innerHTML = safetyHtml;
  }

  private loop(now: number): void {
    const rawDt = Math.min(0.04, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      this.scene3d.renderFrame(rawDt * 0.15, this.state);
      this.syncWorldOverlays(rawDt);
      requestAnimationFrame((t) => this.loop(t));
      return;
    }

    const dt = rawDt * this.timeScale;

    if (!this.elModal.classList.contains('visible')) {
      const panSpd = this.scene3d.walkFirstPerson ? 215 : 290;
      let panRight = this.walkStickX * panSpd * rawDt;
      let panFwd = this.walkStickY * panSpd * rawDt;
      if (this.keysDown.has('KeyW')) panFwd += panSpd * rawDt;
      if (this.keysDown.has('KeyS')) panFwd -= panSpd * rawDt;
      if (this.keysDown.has('KeyD')) panRight += panSpd * rawDt;
      if (this.keysDown.has('KeyA')) panRight -= panSpd * rawDt;
      if (Math.abs(panRight) > 0.001 || Math.abs(panFwd) > 0.001) {
        this.scene3d.panBy(panRight, panFwd);
        this.syncCameraSnapButtons();
      }

      let orbitYaw = 0;
      if (this.keysDown.has('KeyQ')) orbitYaw -= 1.65 * rawDt;
      if (this.keysDown.has('KeyE')) orbitYaw += 1.65 * rawDt;
      if (orbitYaw !== 0) {
        this.scene3d.orbitYawBy(orbitYaw);
        this.syncCameraSnapButtons();
      }

      if (this.state.phase === 'player_aim') {
        const fine = this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');
        const rotSpd = fine ? 0.32 : 1.45;
        let changed = false;
        if (this.keysDown.has('ArrowLeft')) {
          this.state.aimAngle -= rotSpd * rawDt;
          changed = true;
        }
        if (this.keysDown.has('ArrowRight')) {
          this.state.aimAngle += rotSpd * rawDt;
          changed = true;
        }
        if (this.keysDown.has('ArrowUp')) {
          this.state.spinTop = Math.min(1, this.state.spinTop + 1.4 * rawDt);
          this.syncSpinUi();
          changed = true;
        }
        if (this.keysDown.has('ArrowDown')) {
          this.state.spinTop = Math.max(-1, this.state.spinTop - 1.4 * rawDt);
          this.syncSpinUi();
          changed = true;
        }
        if (this.spaceCharging) {
          let nextP = this.state.pullPower + this.spaceChargeDir * 0.9 * rawDt;
          if (nextP >= 1) {
            nextP = 1;
            this.spaceChargeDir = -1;
          } else if (nextP <= 0.05) {
            nextP = 0.05;
            this.spaceChargeDir = 1;
          }
          this.syncPowerUi(nextP, false);
          changed = true;
        }
        if (changed) this.updateAimSafetyHud();
      }
    }

    if (this.state.phase === 'simulating') {
      // Dramatic slow-motion when 8-Ball is rolling swiftly near an open pocket after group cleared!
      const eight = this.state.balls.find((b) => b.owner === 'eight' && !b.pocketed);
      const ownGroup = this.state.turn === 'player' ? 'player' : 'enemy';
      const ownCleared = this.state.balls.every((b) => b.owner !== ownGroup || b.pocketed);
      if (eight && ownCleared && Math.hypot(eight.vx, eight.vy) > 45) {
        let nearPk = false;
        for (const pk of this.state.pockets) {
          if (pk.lockedTurns <= 0 && Math.hypot(eight.x - pk.x, eight.y - pk.y) < 62) {
            nearPk = true;
            break;
          }
        }
        this.timeScale = nearPk ? 0.35 : 1.0;
      } else {
        this.timeScale = 1.0;
      }

      const simSpeedMult =
        this.profile.fastSim && this.timeScale >= 0.99 ? 1.85 : 1.0;
      this.physAccum += dt * simSpeedMult;
      const stepDt = 1 / 240;
      const activeMods =
        this.state.turn === 'player' ? this.state.playerMods : this.state.enemyMods;
      const carameloBonus =
        this.state.turn === 'player' && this.state.relics.includes('caramelo_collar')
          ? this.state.playerLives <= 1
            ? 0.7
            : this.state.playerLives === 2
            ? 0.35
            : 0
          : 0;
      const effMagnet = activeMods.magnetPull + carameloBonus;
      const railMult =
        this.state.turn === 'player' && this.state.relics.includes('truck_spring')
          ? 1.24
          : 1.0;

      let stillMoving = true;
      let substeps = 0;
      const maxSubsteps = this.profile.fastSim ? 34 : 18;
      while (this.physAccum >= stepDt && substeps < maxSubsteps) {
        this.physAccum -= stepDt;
        substeps++;
        stillMoving = stepPhysics(
          stepDt,
          this.state.balls,
          this.state.tableDef,
          this.state.pockets,
          this.state.surfaces,
          this.state.turn,
          effMagnet,
          railMult,
          this.activeReport,
          {
            onExplosion: (x, y) => {
              this.hitstopTimer = 0.05;
              this.scene3d.spawnBurst(x, y, '#ef4444', 24);
              this.scene3d.addShake(10, true);
              this.spawnCallout(x, y, 'BOOM!', '#ef4444');
            },
            onPortal: (fx, fy, tx, ty) => {
              this.scene3d.spawnBurst(fx, fy, '#22d3ee', 10);
              this.scene3d.spawnBurst(tx, ty, '#22d3ee', 12);
              this.spawnCallout(tx, ty, 'PORTAL!', '#22d3ee');
            },
            onJawReject: (x, y) => {
              this.scene3d.spawnBurst(x, y, '#fca5a5', 10);
              this.spawnCallout(x, y, 'CUSPIU!', '#fca5a5');
            },
            onBoardBreak: (x, y) => {
              this.hitstopTimer = 0.04;
              this.scene3d.spawnBurst(x, y, '#b45309', 18);
              this.scene3d.addShake(7, false);
              this.spawnCallout(x, y, 'ARROMBADA!', '#f59e0b');
            },
            onParasite: (x, y, ballId) => {
              this.scene3d.spawnBurst(x, y, '#c084fc', 16);
              this.scene3d.refreshBallTexturesByIds(this.state.balls, [ballId]);
              this.spawnCallout(x, y, 'INFECTADA!', '#c084fc');
            },
            onSpark: (x, y, col) => {
              this.scene3d.spawnBurst(x, y, col, 8);
            },
          }
        );
        if (!stillMoving) {
          this.physAccum = 0;
          break;
        }
      }

      this.simElapsed += rawDt;
      if (this.simElapsed > 12.0) {
        // Watchdog fail-safe: guarantee simulation never hangs on any wedge or attraction boundary!
        for (const b of this.state.balls) {
          b.vx = 0;
          b.vy = 0;
          b.tractionTimer = 0;
          if (b.pocketed) b.pocketAnim = 1;
        }
        this.physAccum = 0;
        this.resolveTurnAfterSimulation();
      } else if (!stillMoving) {
        this.resolveTurnAfterSimulation();
      }
    }

    this.scene3d.renderFrame(rawDt, this.state);
    this.syncWorldOverlays(rawDt);
    requestAnimationFrame((t) => this.loop(t));
  }
}

const game = new SinucationGame();

(window as unknown as Record<string, unknown>).__SINUCATION__ = {
  game,
  getState: () => game.state,
  startRun: (loadoutId?: string) => game.startNewRun(loadoutId),
  shoot: (power = 0.72, angle?: number) => {
    if (angle !== undefined) game.state.aimAngle = angle;
    game.executePlayerShot(power);
  },
  winTableNow: () => {
    for (const b of game.state.balls) {
      if (b.owner === 'player') b.pocketed = true;
    }
    game.state.enemyLives = 0;
    (game as unknown as { onTableVictory: (r: string) => void }).onTableVictory(
      'VITORIA FORCADA (TESTE)'
    );
  },
};
