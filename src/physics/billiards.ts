import * as THREE from 'three';
import { BALL_MUTATIONS, BASE_BALL_RADIUS } from '../data/catalog';
import { sound } from '../audio/sound';
import {
  Ball,
  BallMutationId,
  BallOwner,
  PocketState,
  RailKind,
  ShotReport,
  SurfaceZone,
  TableDef,
} from '../types';

export interface PhysicsEventCallbacks {
  onExplosion?: (x: number, y: number) => void;
  onPortal?: (fromX: number, fromY: number, toX: number, toY: number) => void;
  onJawReject?: (x: number, y: number) => void;
  onBoardBreak?: (x: number, y: number) => void;
  onParasite?: (x: number, y: number, convertedBallId: number) => void;
  onSpark?: (x: number, y: number, color: string) => void;
}

export interface AimPreviewResult {
  curvePoints: [number, number][];
  impactDist: number;
  cueEndX: number;
  cueEndY: number;
  hitBall: Ball | null;
  hitSpikeHazard: boolean;
  cueScratchRisk: boolean;
  targetEndX: number;
  targetEndY: number;
  cueDeflectX: number;
  cueDeflectY: number;
}

const _qDelta = new THREE.Quaternion();
const _qSpin = new THREE.Quaternion();
const _qBall = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _yAxis = new THREE.Vector3(0, 1, 0);

export function createBall(
  id: number,
  num: number,
  owner: BallOwner,
  mutation: BallMutationId,
  x: number,
  y: number
): Ball {
  const mDef = BALL_MUTATIONS[mutation];
  const q = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, 0)
  );
  return {
    id,
    num,
    owner,
    mutation,
    x,
    y,
    z: 0,
    vx: 0,
    vy: 0,
    radius: owner === 'cue' ? BASE_BALL_RADIUS : BASE_BALL_RADIUS * mDef.radiusScale,
    mass: owner === 'cue' ? 1.0 : mDef.mass,
    spinTop: 0,
    spinSide: 0,
    swerve: 0,
    tractionVx: 0,
    tractionVy: 0,
    tractionTimer: 0,
    pocketed: false,
    pocketAnim: 0,
    pocketTargetX: x,
    pocketTargetY: y,
    railBounces: 0,
    portalCooldown: 0,
    parasiteUsed: false,
    qx: q.x,
    qy: q.y,
    qz: q.z,
    qw: q.w,
  };
}

export function pointInPolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonWindingSign(poly: [number, number][]): number {
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area >= 0 ? 1 : -1;
}

export function closestPointOnSegment(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  px: number,
  py: number
): [number, number] {
  const ex = bx - ax;
  const ey = by - ay;
  const lenSq = ex * ex + ey * ey;
  if (lenSq < 1e-6) return [ax, ay];
  let t = ((px - ax) * ex + (py - ay) * ey) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return [ax + ex * t, ay + ey * t];
}

/**
 * Splits a rail/cushion edge A->B of length L into solid sub-intervals [s0, s1] along [0, L],
 * carving out jaw openings around every frame-mounted pocket sitting on this edge or its corners.
 */
export function computeRailSolidSpans(
  a: [number, number],
  b: [number, number],
  pockets: { x: number; y: number; radius: number; closed?: boolean }[],
  gapScale = 1.24
): [number, number][] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return [];
  const tx = dx / len;
  const ty = dy / len;

  const cuts: [number, number][] = [];
  for (const pk of pockets) {
    if (pk.closed) continue;
    const relX = pk.x - a[0];
    const relY = pk.y - a[1];
    const s = relX * tx + relY * ty;
    const perp = Math.abs(relX * -ty + relY * tx);
    const effR = pk.radius * gapScale;
    if (perp < effR && s >= -effR * 1.15 && s <= len + effR * 1.15) {
      const halfChord = Math.max(
        pk.radius * 0.96,
        Math.sqrt(Math.max(0, effR * effR - perp * perp))
      );
      const c0 = Math.max(0, s - halfChord);
      const c1 = Math.min(len, s + halfChord);
      if (c1 > c0 + 0.5) {
        cuts.push([c0, c1]);
      }
    }
  }

  if (cuts.length === 0) return [[0, len]];
  cuts.sort((u, v) => u[0] - v[0]);

  const spans: [number, number][] = [];
  let cursor = 0;
  for (const [c0, c1] of cuts) {
    if (c0 > cursor + 1.5) {
      spans.push([cursor, c0]);
    }
    cursor = Math.max(cursor, c1);
  }
  if (len > cursor + 1.5) {
    spans.push([cursor, len]);
  }
  return spans;
}

export function buildRackBalls(
  table: TableDef,
  playerDeck: BallMutationId[],
  stage: number
): Ball[] {
  const balls: Ball[] = [];
  let nextId = 1;

  balls.push(createBall(nextId++, 0, 'cue', 'classic', table.cueStart[0], table.cueStart[1]));

  const countPerSide = Math.min(5, Math.max(4, playerDeck.length));
  const pMuts = playerDeck.slice(0, countPerSide);
  while (pMuts.length < countPerSide) pMuts.push('classic');

  // Escalating curated mutant balls for Tier 2-4 rivals so enemy mutations create rich tactical puzzles!
  const enemyMuts: BallMutationId[] = [];
  for (let i = 0; i < countPerSide; i++) {
    if (stage === 2 && i === 0) enemyMuts.push('rubber');
    else if (stage === 3 && i === 0) enemyMuts.push('lead');
    else if (stage === 3 && i === 1) enemyMuts.push('ghost');
    else if (stage >= 4 && i === 0) enemyMuts.push('lead');
    else if (stage >= 4 && i === 1) enemyMuts.push('explosive');
    else if (stage >= 4 && i === 2) enemyMuts.push('ghost');
    else enemyMuts.push('classic');
  }

  const apexMut = pMuts[0];
  const remainingSlots: { owner: BallOwner; mut: BallMutationId; num: number }[] = [];
  for (let i = 1; i < countPerSide; i++) {
    remainingSlots.push({ owner: 'player', mut: pMuts[i], num: i + 1 });
  }
  for (let i = 0; i < countPerSide; i++) {
    remainingSlots.push({ owner: 'enemy', mut: enemyMuts[i], num: 9 + i });
  }

  for (let i = remainingSlots.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = remainingSlots[i];
    remainingSlots[i] = remainingSlots[j];
    remainingSlots[j] = tmp;
  }

  const rowCounts = [1, 2, 3, 3, 2];
  const spacing = BASE_BALL_RADIUS * 2.16;
  const rowDx = spacing * 0.88;
  const [rx, ry] = table.rackCenter;
  const startX = rx - rowDx * 1.8;

  let slotIdx = 0;
  for (let r = 0; r < rowCounts.length; r++) {
    const cnt = rowCounts[r];
    for (let c = 0; c < cnt; c++) {
      const bx = startX + r * rowDx + (Math.random() - 0.5) * 0.3;
      const by = ry + (c - (cnt - 1) / 2) * spacing + (Math.random() - 0.5) * 0.3;
      if (r === 0 && c === 0) {
        balls.push(createBall(nextId++, 1, 'player', apexMut, bx, by));
      } else if (r === 2 && c === 1) {
        balls.push(createBall(nextId++, 8, 'eight', 'classic', bx, by));
      } else if (slotIdx < remainingSlots.length) {
        const s = remainingSlots[slotIdx++];
        balls.push(createBall(nextId++, s.num, s.owner, s.mut, bx, by));
      }
    }
  }

  return balls;
}

export function createShotReport(): ShotReport {
  return {
    pocketedOwners: [],
    cueScratched: false,
    firstHitOwner: null,
    firstHitGhostBypass: false,
    hitSpikeRail: false,
    explosionsTriggered: 0,
    parasitesConverted: 0,
    convertedBallIds: [],
    boardsBroken: 0,
  };
}

export function triggerBallExplosion(
  cx: number,
  cy: number,
  balls: Ball[],
  report: ShotReport,
  cb?: PhysicsEventCallbacks
): void {
  report.explosionsTriggered++;
  sound.playExplosion(cx);
  cb?.onExplosion?.(cx, cy);
  const blastRadius = 132;
  for (const b of balls) {
    if (b.pocketed) continue;
    const dx = b.x - cx;
    const dy = b.y - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.001 && dist < blastRadius) {
      const force = ((1 - dist / blastRadius) * 450) / b.mass;
      b.vx += (dx / dist) * force;
      b.vy += (dy / dist) * force;
    }
  }
}

function stepPhysicsSub(
  dt: number,
  balls: Ball[],
  table: TableDef,
  pockets: PocketState[],
  surfaces: SurfaceZone[],
  shooterBallOwner: BallOwner,
  magnetStrength: number,
  extraRailBounceMult: number,
  windSign: number,
  report: ShotReport,
  cb?: PhysicsEventCallbacks
): void {
  for (const b of balls) {
    if (b.pocketed) {
      if (b.pocketAnim < 1) {
        b.pocketAnim = Math.min(1, b.pocketAnim + dt * 5.5);
        b.x += (b.pocketTargetX - b.x) * Math.min(1, dt * 14);
        b.y += (b.pocketTargetY - b.y) * Math.min(1, dt * 14);
        b.z = -b.pocketAnim * 16;
      }
      continue;
    }

    if (b.portalCooldown > 0) {
      b.portalCooldown = Math.max(0, b.portalCooldown - dt);
    }

    if (b.tractionTimer > 0) {
      const stepT = Math.min(dt, b.tractionTimer);
      const rate = stepT / 0.11;
      b.vx += b.tractionVx * rate;
      b.vy += b.tractionVy * rate;
      b.tractionTimer = Math.max(0, b.tractionTimer - dt);
    }

    let fric = table.baseFriction;
    let swerveMult = 1.0;
    let oilDrift = 0;

    // Ghost balls float above sticky beer & oil puddles without dragging!
    if (b.mutation === 'ghost') {
      fric *= 0.82;
    } else {
      for (const sz of surfaces) {
        const nx = (b.x - sz.x) / sz.rx;
        const ny = (b.y - sz.y) / sz.ry;
        if (nx * nx + ny * ny <= 1.0) {
          if (sz.kind === 'beer') {
            fric *= 2.65;
            b.spinTop *= 1 - Math.min(1, dt * 4);
          } else if (sz.kind === 'ice') {
            fric *= 0.24;
          } else if (sz.kind === 'sandpaper') {
            fric *= 1.32;
            swerveMult = 2.4;
          } else if (sz.kind === 'oil') {
            fric *= 0.55;
            oilDrift = 55;
          }
        }
      }
    }

    // Apply pocket bevel lip pull & vortex/magnet attraction BEFORE friction & integration so balls never freeze at v=0+pull!
    const preSpeed = Math.hypot(b.vx, b.vy);
    let inOpenLip = false;
    for (const pk of pockets) {
      if (pk.lockedTurns > 0) continue;
      if (pk.kind === 'boarded' && !pk.boardBroken) continue;

      const dx = pk.x - b.x;
      const dy = pk.y - b.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 0.5 && dist < pk.radius * 1.15) {
        inOpenLip = true;
        const lipPull = 520 * (1 - dist / (pk.radius * 1.15));
        b.vx += (dx / dist) * lipPull * dt;
        b.vy += (dy / dist) * lipPull * dt;
      }

      if (preSpeed <= 0.1 && !inOpenLip) continue;

      const isVortex = pk.kind === 'vortex';
      const ballMagMult =
        (b.mutation === 'magnet' ? 1.0 : 0) +
        (b.owner === shooterBallOwner ? magnetStrength : 0);
      if (!isVortex && ballMagMult <= 0) continue;

      const pullRange = isVortex ? pk.radius * 3.8 : pk.radius * (2.6 + ballMagMult * 0.45);
      if (dist > 1 && dist < pullRange) {
        const pullStrength = isVortex ? 265 : 195 * ballMagMult;
        const factor = (1 - dist / pullRange) * pullStrength;
        b.vx += (dx / dist) * factor * dt;
        b.vy += (dy / dist) * factor * dt;
      }
    }

    const speed = Math.hypot(b.vx, b.vy);
    if (speed > 0.001) {
      if (Math.abs(b.swerve) > 0.01 && speed > 28) {
        const px = -b.vy / speed;
        const py = b.vx / speed;
        const curveAccel = b.swerve * 245 * swerveMult;
        b.vx += px * curveAccel * dt;
        b.vy += py * curveAccel * dt;
        b.swerve *= Math.max(0, 1 - dt * 1.65);
      }

      if (oilDrift > 0 && speed > 30) {
        const px = -b.vy / speed;
        const py = b.vx / speed;
        const wobble = Math.sin(b.x * 0.06 + b.y * 0.06) * oilDrift;
        b.vx += px * wobble * dt;
        b.vy += py * wobble * dt;
      }

      const nextSpeed = Math.max(0, speed * (1 - 1.24 * fric * dt) - 35 * fric * dt);
      if (!inOpenLip && nextSpeed < 6.2 && b.tractionTimer <= 0) {
        b.vx = 0;
        b.vy = 0;
        b.spinTop = 0;
        b.spinSide = 0;
        b.swerve = 0;
      } else {
        const ratio = speed > 0.001 ? nextSpeed / speed : 0;
        b.vx *= ratio;
        b.vy *= ratio;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      const curSpd = Math.hypot(b.vx, b.vy);
      if (curSpd > 0.1) {
        _axis.set(b.vy / curSpd, 0, -b.vx / curSpd).normalize();
        const rollAngle = ((curSpd + b.spinTop * 180) * dt) / b.radius;
        _qDelta.setFromAxisAngle(_axis, rollAngle);
        _qBall.set(b.qx, b.qy, b.qz, b.qw);
        _qBall.premultiply(_qDelta);
        if (Math.abs(b.spinSide) > 0.02) {
          _qSpin.setFromAxisAngle(_yAxis, b.spinSide * 11 * dt);
          _qBall.premultiply(_qSpin);
        }
        _qBall.normalize();
        b.qx = _qBall.x;
        b.qy = _qBall.y;
        b.qz = _qBall.z;
        b.qw = _qBall.w;
      }
    }

    b.spinTop *= Math.max(0, 1 - dt * 1.15);
    b.spinSide *= Math.max(0, 1 - dt * 1.25);
  }

  // 2. Pocket capture, safe inward portal ejection, jaw, locked, boarded
  for (const b of balls) {
    if (b.pocketed) continue;
    for (const pk of pockets) {
      const dx = b.x - pk.x;
      const dy = b.y - pk.y;
      const dist = Math.hypot(dx, dy);
      if (dist > pk.radius * 0.95) continue;

      const speed = Math.hypot(b.vx, b.vy);

      if (pk.lockedTurns > 0) {
        const nx = dist > 0.01 ? dx / dist : 1;
        const ny = dist > 0.01 ? dy / dist : 0;
        b.x = pk.x + nx * (pk.radius + 2);
        b.y = pk.y + ny * (pk.radius + 2);
        const outSpd = Math.max(120, speed * 0.85);
        b.vx = nx * outSpd;
        b.vy = ny * outSpd;
        sound.playRailHit(outSpd, 'spikes', pk.x);
        cb?.onSpark?.(pk.x, pk.y, '#94a3b8');
        continue;
      }

      if (pk.kind === 'boarded' && !pk.boardBroken) {
        const impactForce = speed * b.mass;
        if (impactForce >= 260) {
          pk.boardBroken = true;
          report.boardsBroken++;
          cb?.onBoardBreak?.(pk.x, pk.y);
          sound.playExplosion(pk.x);
        } else {
          const nx = dist > 0.01 ? dx / dist : 1;
          const ny = dist > 0.01 ? dy / dist : 0;
          b.x = pk.x + nx * (pk.radius + 2);
          b.y = pk.y + ny * (pk.radius + 2);
          b.vx = nx * Math.max(95, speed * 0.75);
          b.vy = ny * Math.max(95, speed * 0.75);
          sound.playRailHit(speed, 'normal', pk.x);
          continue;
        }
      }

      if (pk.kind === 'jaw' && speed < 170) {
        const toCenterAngle = Math.atan2(-pk.y, -pk.x);
        const angle = toCenterAngle + (Math.random() - 0.5) * 1.1;
        b.x = pk.x + Math.cos(angle) * (pk.radius + 5);
        b.y = pk.y + Math.sin(angle) * (pk.radius + 5);
        b.vx = Math.cos(angle) * 290;
        b.vy = Math.sin(angle) * 290;
        cb?.onJawReject?.(pk.x, pk.y);
        sound.playRailHit(300, 'spikes', pk.x);
        continue;
      }

      if (pk.kind === 'portal' && pk.portalPairId !== undefined) {
        if (b.portalCooldown > 0) continue;
        const exitPk = pockets.find(
          (other) =>
            other.id !== pk.id &&
            other.portalPairId === pk.portalPairId &&
            other.lockedTurns <= 0
        );
        if (exitPk) {
          const outSpeed = Math.min(820, Math.max(215, speed * 1.24));
          // Bias exit vector inward toward table interior so rail-mounted portals never eject into walls!
          const inVecX = table.rackCenter[0] * 0.35 - exitPk.x;
          const inVecY = table.rackCenter[1] * 0.35 - exitPk.y;
          const inLen = Math.hypot(inVecX, inVecY) || 1;
          const inUx = inVecX / inLen;
          const inUy = inVecY / inLen;

          let dirUx = speed > 5 ? b.vx / speed : inUx;
          let dirUy = speed > 5 ? b.vy / speed : inUy;
          const dotIn = dirUx * inUx + dirUy * inUy;
          if (dotIn < 0.38) {
            // Reflect/blend outward velocity inward onto playable felt
            dirUx = dirUx - (dotIn - 0.55) * inUx;
            dirUy = dirUy - (dotIn - 0.55) * inUy;
            const dL = Math.hypot(dirUx, dirUy) || 1;
            dirUx /= dL;
            dirUy /= dL;
          }

          b.x = exitPk.x + dirUx * (exitPk.radius + b.radius + 4);
          b.y = exitPk.y + dirUy * (exitPk.radius + b.radius + 4);
          b.vx = dirUx * outSpeed;
          b.vy = dirUy * outSpeed;
          b.portalCooldown = 0.35;
          cb?.onPortal?.(pk.x, pk.y, exitPk.x, exitPk.y);
          sound.playPocket(true, exitPk.x);
          continue;
        }
      }

      b.pocketed = true;
      b.pocketAnim = 0;
      b.pocketTargetX = pk.x;
      b.pocketTargetY = pk.y;
      b.vx = 0;
      b.vy = 0;
      b.tractionTimer = 0;
      sound.playPocket(pk.kind === 'gold', pk.x);

      if (b.owner === 'cue') {
        if (!b.isTempCueClone) {
          report.cueScratched = true;
        } else {
          cb?.onSpark?.(pk.x, pk.y, '#38bdf8');
        }
      } else {
        report.pocketedOwners.push({
          owner: b.owner,
          mutation: b.mutation,
          num: b.num,
          railBounces: b.railBounces,
          goldPocket: pk.kind === 'gold',
          x: pk.x,
          y: pk.y,
        });
        if (b.mutation === 'explosive') {
          triggerBallExplosion(pk.x, pk.y, balls, report, cb);
        }
      }
      break;
    }
  }

  // 3. Pin obstacles
  for (const b of balls) {
    if (b.pocketed) continue;
    for (const pin of table.pins) {
      const dx = b.x - pin.x;
      const dy = b.y - pin.y;
      const dist = Math.hypot(dx, dy);
      const minDist = b.radius + pin.radius;
      if (dist > 0.0001 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        b.x = pin.x + nx * minDist;
        b.y = pin.y + ny * minDist;
        const vn = b.vx * nx + b.vy * ny;
        if (vn < 0) {
          const bMult = BALL_MUTATIONS[b.mutation].restitutionBonus ?? 1.0;
          const rest = (pin.spikes ? 1.05 : 0.92) * bMult;
          b.vx -= (1 + rest) * vn * nx;
          b.vy -= (1 + rest) * vn * ny;
          sound.playRailHit(Math.abs(vn), pin.spikes ? 'spikes' : 'normal', pin.x);
          if (pin.spikes && b.owner === 'cue' && !b.isTempCueClone && Math.abs(vn) > 125) {
            report.hitSpikeRail = true;
            cb?.onSpark?.(pin.x + nx * pin.radius, pin.y + ny * pin.radius, '#ef4444');
          }
        }
      }
    }
  }

  // 4. Polygonal rail collisions with genuine frame-pocket jaw openings
  const poly = table.polygon;
  const pocketMouthMeta = pockets.map((pk) => ({
    x: pk.x,
    y: pk.y,
    radius: pk.radius,
    closed: pk.lockedTurns > 0 || (pk.kind === 'boarded' && !pk.boardBroken),
  }));

  for (const b of balls) {
    if (b.pocketed) continue;

    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const segDx = p2[0] - p1[0];
      const segDy = p2[1] - p1[1];
      const segLen = Math.hypot(segDx, segDy) || 1;
      const txU = segDx / segLen;
      const tyU = segDy / segLen;
      const inNx = -tyU * windSign;
      const inNy = txU * windSign;

      const spans = computeRailSolidSpans(p1, p2, pocketMouthMeta, 1.24);
      for (const [s0, s1] of spans) {
        const subAx = p1[0] + txU * s0;
        const subAy = p1[1] + tyU * s0;
        const subBx = p1[0] + txU * s1;
        const subBy = p1[1] + tyU * s1;
        const [cx, cy] = closestPointOnSegment(subAx, subAy, subBx, subBy, b.x, b.y);

        const dx = b.x - cx;
        const dy = b.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < b.radius && dist > 1e-5) {
          // Use exact radial normal at rounded jaw-corner tips, or inward wall normal along flat cushion!
          const atJawTip =
            (Math.hypot(cx - subAx, cy - subAy) < 0.5 && s0 > 0.5) ||
            (Math.hypot(cx - subBx, cy - subBy) < 0.5 && s1 < segLen - 0.5);
          const colNx = atJawTip ? dx / dist : inNx;
          const colNy = atJawTip ? dy / dist : inNy;
          const signedDepth = dx * inNx + dy * inNy;
          if (!atJawTip && signedDepth < -b.radius * 0.8) continue;

          b.x = cx + colNx * b.radius;
          b.y = cy + colNy * b.radius;

          const vn = b.vx * colNx + b.vy * colNy;
          if (vn < 0) {
            const railKind: RailKind = table.railKinds?.[i] ?? 'normal';
            const bMult = BALL_MUTATIONS[b.mutation].restitutionBonus ?? 1.0;
            let rest = table.baseRestitution * extraRailBounceMult * bMult * (atJawTip ? 0.72 : 1.0);
            if (railKind === 'rubber') rest = Math.min(1.36, rest * 1.32);

            b.vx -= (1 + rest) * vn * colNx;
            b.vy -= (1 + rest) * vn * colNy;

            if (!atJawTip && Math.abs(b.spinSide) > 0.02) {
              const tx = -colNy;
              const ty = colNx;
              const englishKick = b.spinSide * Math.min(240, Math.abs(vn) * 0.55);
              b.vx += tx * englishKick;
              b.vy += ty * englishKick;
              b.spinSide *= 0.45;
            }

            if (Math.abs(vn) > 40) {
              b.railBounces++;
              sound.playRailHit(Math.abs(vn), railKind, cx);
              if (railKind === 'rubber') {
                cb?.onSpark?.(cx, cy, '#fb923c');
              } else if (railKind === 'spikes' && b.owner === 'cue' && !b.isTempCueClone && Math.abs(vn) > 145) {
                report.hitSpikeRail = true;
                cb?.onSpark?.(cx, cy, '#ef4444');
              }
            }
          }
          break;
        }
      }
    }

    if (!pointInPolygon(b.x, b.y, poly)) {
      let insideOpenHood: PocketState | null = null;
      for (const pk of pockets) {
        if (pk.lockedTurns <= 0 && !(pk.kind === 'boarded' && !pk.boardBroken)) {
          if (Math.hypot(b.x - pk.x, b.y - pk.y) < pk.radius * 1.48) {
            insideOpenHood = pk;
            break;
          }
        }
      }

      if (insideOpenHood) {
        // Outer leather/brass pocket hood inside the wooden frame funnels ball straight into the hole!
        const hDx = insideOpenHood.x - b.x;
        const hDy = insideOpenHood.y - b.y;
        const hD = Math.hypot(hDx, hDy) || 1;
        b.vx += (hDx / hD) * 750 * dt;
        b.vy += (hDy / hD) * 750 * dt;
        if (hD > insideOpenHood.radius * 0.92) {
          b.x = insideOpenHood.x - (hDx / hD) * insideOpenHood.radius * 0.92;
          b.y = insideOpenHood.y - (hDy / hD) * insideOpenHood.radius * 0.92;
        }
      } else {
        let bestDist = Infinity;
        let bestX = 0;
        let bestY = 0;
        let bestInX = 0;
        let bestInY = 1;
        for (let i = 0; i < poly.length; i++) {
          const p1 = poly[i];
          const p2 = poly[(i + 1) % poly.length];
          const [cx, cy] = closestPointOnSegment(p1[0], p1[1], p2[0], p2[1], b.x, b.y);
          const d = Math.hypot(b.x - cx, b.y - cy);
          if (d < bestDist) {
            bestDist = d;
            bestX = cx;
            bestY = cy;
            const sDx = p2[0] - p1[0];
            const sDy = p2[1] - p1[1];
            const sL = Math.hypot(sDx, sDy) || 1;
            bestInX = (-sDy / sL) * windSign;
            bestInY = (sDx / sL) * windSign;
          }
        }
        b.x = bestX + bestInX * (b.radius + 1.2);
        b.y = bestY + bestInY * (b.radius + 1.2);
        const vn = b.vx * bestInX + b.vy * bestInY;
        if (vn < 0) {
          b.vx -= 1.6 * vn * bestInX;
          b.vy -= 1.6 * vn * bestInY;
        }
      }
    }
  }

  // 5. Ball-to-ball collisions
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.pocketed) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.pocketed) continue;

      const aIsGhostVsFoe =
        a.mutation === 'ghost' &&
        b.owner !== 'cue' &&
        b.owner !== 'eight' &&
        b.owner !== a.owner;
      const bIsGhostVsFoe =
        b.mutation === 'ghost' &&
        a.owner !== 'cue' &&
        a.owner !== 'eight' &&
        a.owner !== b.owner;
      if (aIsGhostVsFoe || bIsGhostVsFoe) continue;

      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = a.radius + b.radius;

      // Passe Fantasma: Cue ball phases cleanly through the FIRST non-cue ball it touches!
      if (a.owner === 'cue' || b.owner === 'cue') {
        const cueSide = a.owner === 'cue' ? a : b;
        const objSide = a.owner === 'cue' ? b : a;
        if (objSide.owner === 'cue') {
          // Temporary cue clones pass smoothly through the primary cue ball at spawn spread
          if (a.isTempCueClone || b.isTempCueClone) continue;
        } else if ((cueSide.ghostPassLeft ?? 0) > 0) {
          if ((cueSide.ghostPhasedBallId ?? -1) === -1 && dist < minDist) {
            cueSide.ghostPhasedBallId = objSide.id;
            cb?.onSpark?.(objSide.x, objSide.y, '#6ee7b7');
            continue;
          }
          if (cueSide.ghostPhasedBallId === objSide.id) {
            if (dist >= minDist + 2.5) {
              cueSide.ghostPassLeft = 0;
            }
            continue;
          } else if ((cueSide.ghostPhasedBallId ?? -1) !== -1 && dist < minDist) {
            // Reached the second distinct ball -> consume ghost pass and collide at full force!
            cueSide.ghostPassLeft = 0;
          }
        }
      }

      if (dist < minDist) {
        const nx = dist > 0.0001 ? dx / dist : 1;
        const ny = dist > 0.0001 ? dy / dist : 0;
        const overlap = minDist - dist;
        const totalMass = a.mass + b.mass;

        a.x -= nx * overlap * (b.mass / totalMass);
        a.y -= ny * overlap * (b.mass / totalMass);
        b.x += nx * overlap * (a.mass / totalMass);
        b.y += ny * overlap * (a.mass / totalMass);

        const rvx = a.vx - b.vx;
        const rvy = a.vy - b.vy;
        const relVn = rvx * nx + rvy * ny;

        if (relVn > 0) {
          if (report.firstHitOwner === null && (a.owner === 'cue' || b.owner === 'cue')) {
            const cueRef = a.owner === 'cue' ? a : b;
            const other = a.owner === 'cue' ? b : a;
            // Side cue clones only register favorable first hits so they never ruin a clean primary center shot!
            if (
              !cueRef.isTempCueClone ||
              other.owner === shooterBallOwner ||
              other.mutation === 'ghost'
            ) {
              report.firstHitOwner = other.owner;
              if (other.mutation === 'ghost') {
                report.firstHitGhostBypass = true;
              }
            }
          }

          const bMult = Math.max(
            BALL_MUTATIONS[a.mutation].restitutionBonus ?? 1.0,
            BALL_MUTATIONS[b.mutation].restitutionBonus ?? 1.0
          );
          const restitution = Math.min(1.22, 0.95 * bMult);
          const impulse = ((1 + restitution) * relVn) / totalMass;

          a.vx -= impulse * b.mass * nx;
          a.vy -= impulse * b.mass * ny;
          b.vx += impulse * a.mass * nx;
          b.vy += impulse * a.mass * ny;

          const applyCueSpinAndThrow = (
            cueBall: Ball,
            objBall: Ball,
            impDirX: number,
            impDirY: number
          ) => {
            if (Math.abs(cueBall.spinTop) > 0.03) {
              const totalSpinVel = cueBall.spinTop * Math.min(360, relVn * 0.78);
              cueBall.vx += impDirX * totalSpinVel * 0.28;
              cueBall.vy += impDirY * totalSpinVel * 0.28;
              cueBall.tractionVx = impDirX * totalSpinVel * 0.72;
              cueBall.tractionVy = impDirY * totalSpinVel * 0.72;
              cueBall.tractionTimer = 0.11;
              cueBall.spinTop *= 0.25;
            }
            if (Math.abs(cueBall.spinSide) > 0.03) {
              const tx = -impDirY;
              const ty = impDirX;
              const throwVel = -cueBall.spinSide * Math.min(42, relVn * 0.045);
              objBall.vx += tx * throwVel;
              objBall.vy += ty * throwVel;
            }
          };

          if (a.owner === 'cue') applyCueSpinAndThrow(a, b, nx, ny);
          if (b.owner === 'cue') applyCueSpinAndThrow(b, a, -nx, -ny);

          if (relVn > 80) {
            if (
              a.mutation === 'parasite' &&
              !a.parasiteUsed &&
              b.owner !== 'cue' &&
              b.owner !== 'eight' &&
              b.owner !== a.owner
            ) {
              b.owner = a.owner;
              a.parasiteUsed = true;
              report.parasitesConverted++;
              report.convertedBallIds.push(b.id);
              cb?.onParasite?.(b.x, b.y, b.id);
            } else if (
              b.mutation === 'parasite' &&
              !b.parasiteUsed &&
              a.owner !== 'cue' &&
              a.owner !== 'eight' &&
              a.owner !== b.owner
            ) {
              a.owner = b.owner;
              b.parasiteUsed = true;
              report.parasitesConverted++;
              report.convertedBallIds.push(a.id);
              cb?.onParasite?.(a.x, a.y, a.id);
            }
          }

          sound.playBallHit(
            relVn,
            Math.max(a.mass, b.mass),
            a.mutation === 'glass' || b.mutation === 'glass',
            (a.x + b.x) * 0.5
          );
        }
      }
    }
  }
}

export function stepPhysics(
  dt: number,
  balls: Ball[],
  table: TableDef,
  pockets: PocketState[],
  surfaces: SurfaceZone[],
  shooter: 'player' | 'enemy',
  magnetStrength: number,
  extraRailBounceMult: number,
  report: ShotReport,
  cb?: PhysicsEventCallbacks
): boolean {
  const shooterBallOwner: BallOwner = shooter === 'player' ? 'player' : 'enemy';
  const windSign = polygonWindingSign(table.polygon);

  let maxSpd = 0;
  for (const b of balls) {
    if (!b.pocketed) {
      const s = Math.hypot(b.vx, b.vy);
      if (s > maxSpd) maxSpd = s;
    }
  }
  const ccdSteps = maxSpd * dt > 1.75 ? Math.min(8, Math.ceil((maxSpd * dt) / 1.75)) : 1;
  const subDt = dt / ccdSteps;

  for (let s = 0; s < ccdSteps; s++) {
    stepPhysicsSub(
      subDt,
      balls,
      table,
      pockets,
      surfaces,
      shooterBallOwner,
      magnetStrength,
      extraRailBounceMult,
      windSign,
      report,
      cb
    );
  }

  for (const b of balls) {
    if (
      !b.pocketed &&
      (Math.abs(b.vx) > 0.1 || Math.abs(b.vy) > 0.1 || b.tractionTimer > 0)
    ) {
      return true;
    }
    if (b.pocketed && b.pocketAnim < 1) {
      return true;
    }
  }
  return false;
}

export function computeAimPreview(
  cueBall: Ball,
  angle: number,
  balls: Ball[],
  table: TableDef,
  maxDist: number,
  postDist: number,
  spinTop = 0,
  spinSide = 0,
  pockets?: PocketState[],
  liveSurfaces?: SurfaceZone[],
  cueMass = 1.0,
  powerNorm = 0.58,
  ghostCuePass = false
): AimPreviewResult {
  // Always march full table distance (up to 840u) for honest legality detection, then clip draw points to maxDist!
  const fullTraceDist = Math.max(maxDist, 840);
  const steps = 18;
  const segLen = fullTraceDist / steps;

  let curX = cueBall.x;
  let curY = cueBall.y;
  let dirX = Math.cos(angle);
  let dirY = Math.sin(angle);

  // Velocity-coupled swerve integration matching stepPhysicsSub!
  const effPower = powerNorm > 0.05 ? powerNorm : 0.58;
  let simSpeed = Math.max(120, 145 + effPower * 850);
  let simSwerve = spinSide * (0.45 + effPower * 0.65);
  const surfaces = liveSurfaces ?? table.surfaces;

  const curvePoints: [number, number][] = [[curX, curY]];
  let traveled = 0;
  let hitBall: Ball | null = null;
  let hitSpikeHazard = false;
  let skippedBallId = -1;

  const poly = table.polygon;

  for (let s = 0; s < steps; s++) {
    let swerveMult = 1.0;
    let fric = table.baseFriction;
    for (const sz of surfaces) {
      const nx = (curX - sz.x) / sz.rx;
      const ny = (curY - sz.y) / sz.ry;
      if (nx * nx + ny * ny <= 1.0) {
        if (sz.kind === 'sandpaper') {
          swerveMult = 2.4;
          fric *= 1.32;
        } else if (sz.kind === 'beer') {
          fric *= 2.65;
        } else if (sz.kind === 'ice') {
          fric *= 0.24;
        }
      }
    }

    const stepTime = segLen / Math.max(60, simSpeed);
    if (Math.abs(simSwerve) > 0.01 && simSpeed > 30) {
      const dTheta = ((simSwerve * 245 * swerveMult) / (simSpeed * simSpeed)) * segLen;
      const curAng = Math.atan2(dirY, dirX) + dTheta;
      dirX = Math.cos(curAng);
      dirY = Math.sin(curAng);
      simSwerve *= Math.max(0, 1 - stepTime * 1.65);
    }
    simSpeed = Math.max(55, simSpeed * (1 - 1.24 * fric * stepTime) - 35 * fric * stepTime);

    let bestT = segLen;
    let segHitBall: Ball | null = null;
    let segHitWallOrPin = false;
    let segSpike = false;

    // 1. Balls (if Passe Fantasma is active, skip the first intersected ball!)
    if (ghostCuePass && skippedBallId === -1) {
      let firstSkipId = -1;
      let firstSkipT = segLen + 999;
      for (const b of balls) {
        if (b.pocketed || b.id === cueBall.id) continue;
        const ocX = b.x - curX;
        const ocY = b.y - curY;
        const proj = ocX * dirX + ocY * dirY;
        if (proj <= 0 || proj > segLen + b.radius + cueBall.radius) continue;
        const perpSq = ocX * ocX + ocY * ocY - proj * proj;
        const sumR = cueBall.radius + b.radius;
        if (perpSq < sumR * sumR) {
          const thc = Math.sqrt(sumR * sumR - perpSq);
          const t = proj - thc;
          if (t >= 0 && t < segLen && t < firstSkipT) {
            firstSkipT = t;
            firstSkipId = b.id;
          }
        }
      }
      if (firstSkipId !== -1) {
        skippedBallId = firstSkipId;
      }
    }

    for (const b of balls) {
      if (b.pocketed || b.id === cueBall.id || b.id === skippedBallId) continue;
      const ocX = b.x - curX;
      const ocY = b.y - curY;
      const proj = ocX * dirX + ocY * dirY;
      if (proj <= 0 || proj > bestT + b.radius + cueBall.radius) continue;
      const perpSq = ocX * ocX + ocY * ocY - proj * proj;
      const sumR = cueBall.radius + b.radius;
      if (perpSq < sumR * sumR) {
        const thc = Math.sqrt(sumR * sumR - perpSq);
        const t = proj - thc;
        if (t >= 0 && t < bestT) {
          bestT = t;
          segHitBall = b;
          segHitWallOrPin = false;
          segSpike = false;
        }
      }
    }

    // 2. Iron pillars / spiked pins
    for (const pin of table.pins) {
      const ocX = pin.x - curX;
      const ocY = pin.y - curY;
      const proj = ocX * dirX + ocY * dirY;
      if (proj <= 0 || proj > bestT + pin.radius + cueBall.radius) continue;
      const perpSq = ocX * ocX + ocY * ocY - proj * proj;
      const sumR = cueBall.radius + pin.radius;
      if (perpSq < sumR * sumR) {
        const thc = Math.sqrt(sumR * sumR - perpSq);
        const t = proj - thc;
        if (t >= 0 && t < bestT) {
          bestT = t;
          segHitBall = null;
          segHitWallOrPin = true;
          segSpike = Boolean(pin.spikes);
        }
      }
    }

    // 3. Open pockets (1.12x radius matches pocket lip bevel funnel; active portals teleport rather than scratch!)
    if (pockets) {
      for (const pk of pockets) {
        if (pk.lockedTurns > 0 || (pk.kind === 'boarded' && !pk.boardBroken)) continue;
        const isOpenPortal =
          pk.kind === 'portal' &&
          pk.portalPairId !== undefined &&
          pockets.some(
            (o) =>
              o.id !== pk.id && o.portalPairId === pk.portalPairId && o.lockedTurns <= 0
          );
        const ocX = pk.x - curX;
        const ocY = pk.y - curY;
        const proj = ocX * dirX + ocY * dirY;
        const effR = pk.radius * 1.12;
        if (proj <= 0 || proj > bestT + effR) continue;
        const perpSq = ocX * ocX + ocY * ocY - proj * proj;
        if (perpSq < effR * effR) {
          const t = Math.max(0, proj - Math.sqrt(effR * effR - perpSq));
          if (t < bestT) {
            bestT = t;
            segHitBall = null;
            segHitWallOrPin = true;
            segSpike = !isOpenPortal;
          }
        }
      }
    }

    // 4. Polygon walls (skipping open pocket mouths so walls never mask pocket scratches!)
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      const sx = x2 - x1;
      const sy = y2 - y1;
      const sLen = Math.hypot(sx, sy) || 1;
      const denom = dirX * sy - dirY * sx;
      if (Math.abs(denom) < 1e-6) continue;
      const sinTheta = Math.max(0.22, Math.abs(denom) / sLen);
      const qpx = x1 - curX;
      const qpy = y1 - curY;
      const tRaw = (qpx * sy - qpy * sx) / denom;
      const u = (qpx * dirY - qpy * dirX) / denom;
      if (tRaw > 0 && u >= 0 && u <= 1) {
        const hitWx = curX + dirX * tRaw;
        const hitWy = curY + dirY * tRaw;
        let inPocketGap = false;
        if (pockets) {
          for (const pk of pockets) {
            if (pk.lockedTurns <= 0 && !(pk.kind === 'boarded' && !pk.boardBroken)) {
              if (Math.hypot(hitWx - pk.x, hitWy - pk.y) < pk.radius * 1.28) {
                inPocketGap = true;
                break;
              }
            }
          }
        }
        if (inPocketGap) continue;

        const wallT = Math.max(0, tRaw - cueBall.radius / sinTheta);
        if (wallT < bestT) {
          bestT = wallT;
          segHitBall = null;
          segHitWallOrPin = true;
          segSpike = table.railKinds?.[i] === 'spikes';
        }
      }
    }

    // Add clipped visual curve point up to maxDist
    if (traveled < maxDist) {
      const visT = Math.min(bestT, maxDist - traveled);
      curvePoints.push([curX + dirX * visT, curY + dirY * visT]);
    }
    traveled += bestT;
    curX += dirX * bestT;
    curY += dirY * bestT;

    if (segHitBall) {
      hitBall = segHitBall;
      break;
    }
    if (segHitWallOrPin) {
      hitSpikeHazard = segSpike;
      break;
    }
  }

  const cueEndX = curX;
  const cueEndY = curY;

  let targetEndX = cueEndX;
  let targetEndY = cueEndY;
  let cueDeflectX = cueEndX;
  let cueDeflectY = cueEndY;
  let cueScratchRisk = false;

  if (hitBall && postDist > 0) {
    const nx = hitBall.x - cueEndX;
    const ny = hitBall.y - cueEndY;
    const nLen = Math.hypot(nx, ny) || 1;
    const unx = nx / nLen;
    const uny = ny / nLen;

    // Include side-spin collision throw on object ball exit direction!
    const tangX = -uny;
    const tangY = unx;
    let objDirX = unx + tangX * (-spinSide * 0.045);
    let objDirY = uny + tangY * (-spinSide * 0.045);
    const oLen = Math.hypot(objDirX, objDirY) || 1;
    objDirX /= oLen;
    objDirY /= oLen;

    targetEndX = hitBall.x + objDirX * postDist;
    targetEndY = hitBall.y + objDirY * postDist;

    // Exact unequal-mass normal retention + tangent + topspin/backspin cloth traction!
    const mCue = cueMass;
    const mObj = hitBall.mass;
    const bMult = BALL_MUTATIONS[hitBall.mutation].restitutionBonus ?? 1.0;
    const rest = Math.min(1.22, 0.95 * bMult);
    const dot = Math.max(0, dirX * unx + dirY * uny);
    const normalRetain = ((mCue - rest * mObj) / (mCue + mObj)) * dot;

    let tx = dirX - dot * unx + unx * (normalRetain + spinTop * 0.75 * dot);
    let ty = dirY - dot * uny + uny * (normalRetain + spinTop * 0.75 * dot);
    const tLen = Math.hypot(tx, ty);
    if (tLen > 0.04) {
      tx /= tLen;
      ty /= tLen;
      const defLen = postDist * 0.68;
      cueDeflectX = cueEndX + tx * defLen;
      cueDeflectY = cueEndY + ty * defLen;

      if (pockets) {
        for (const pk of pockets) {
          if (pk.lockedTurns > 0 || (pk.kind === 'boarded' && !pk.boardBroken)) continue;
          const isOpenPortal =
            pk.kind === 'portal' &&
            pk.portalPairId !== undefined &&
            pockets.some(
              (o) =>
                o.id !== pk.id && o.portalPairId === pk.portalPairId && o.lockedTurns <= 0
            );
          if (isOpenPortal) continue;
          const [cx, cy] = closestPointOnSegment(
            cueEndX,
            cueEndY,
            cueDeflectX,
            cueDeflectY,
            pk.x,
            pk.y
          );
          if (Math.hypot(pk.x - cx, pk.y - cy) < pk.radius * 1.15) {
            cueScratchRisk = true;
            break;
          }
        }
      }
    }
  }

  return {
    curvePoints,
    impactDist: traveled,
    cueEndX,
    cueEndY,
    hitBall,
    hitSpikeHazard,
    cueScratchRisk,
    targetEndX,
    targetEndY,
    cueDeflectX,
    cueDeflectY,
  };
}

export function isValidCueBallPlacement(
  cx: number,
  cy: number,
  table: TableDef,
  balls: Ball[],
  pockets: PocketState[]
): boolean {
  if (!pointInPolygon(cx, cy, table.polygon)) return false;
  for (let i = 0; i < table.polygon.length; i++) {
    const p1 = table.polygon[i];
    const p2 = table.polygon[(i + 1) % table.polygon.length];
    const [wx, wy] = closestPointOnSegment(p1[0], p1[1], p2[0], p2[1], cx, cy);
    if (Math.hypot(cx - wx, cy - wy) < BASE_BALL_RADIUS * 1.35) return false;
  }
  for (const pk of pockets) {
    if (Math.hypot(cx - pk.x, cy - pk.y) < pk.radius + BASE_BALL_RADIUS + 5) return false;
  }
  for (const pin of table.pins) {
    if (Math.hypot(cx - pin.x, cy - pin.y) < pin.radius + BASE_BALL_RADIUS + 4) return false;
  }
  for (const b of balls) {
    if (b.pocketed || b.owner === 'cue') continue;
    if (Math.hypot(cx - b.x, cy - b.y) < BASE_BALL_RADIUS + b.radius + 3) return false;
  }
  return true;
}

export function findSafeSpotNear(
  originX: number,
  originY: number,
  table: TableDef,
  balls: Ball[],
  pockets: PocketState[],
  ignoreOwner?: BallOwner,
  maxSearchRadius = 180
): [number, number] | null {
  const candidates: [number, number][] = [[originX, originY]];
  for (let r = 12; r <= maxSearchRadius; r += 16) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
      candidates.push([originX + Math.cos(a) * r, originY + Math.sin(a) * r]);
    }
  }

  for (const [cx, cy] of candidates) {
    if (!pointInPolygon(cx, cy, table.polygon)) continue;
    let ok = true;
    for (let i = 0; i < table.polygon.length; i++) {
      const p1 = table.polygon[i];
      const p2 = table.polygon[(i + 1) % table.polygon.length];
      const [wx, wy] = closestPointOnSegment(p1[0], p1[1], p2[0], p2[1], cx, cy);
      if (Math.hypot(cx - wx, cy - wy) < BASE_BALL_RADIUS * 1.4) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    for (const pk of pockets) {
      if (Math.hypot(cx - pk.x, cy - pk.y) < pk.radius + BASE_BALL_RADIUS + 5) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    for (const pin of table.pins) {
      if (Math.hypot(cx - pin.x, cy - pin.y) < pin.radius + BASE_BALL_RADIUS + 4) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    for (const b of balls) {
      if (b.pocketed || (ignoreOwner && b.owner === ignoreOwner)) continue;
      if (Math.hypot(cx - b.x, cy - b.y) < BASE_BALL_RADIUS + b.radius + 3.5) {
        ok = false;
        break;
      }
    }
    if (ok) return [cx, cy];
  }
  return null;
}

export function findSafeCueSpot(
  table: TableDef,
  balls: Ball[],
  pockets: PocketState[]
): [number, number] {
  return (
    findSafeSpotNear(table.cueStart[0], table.cueStart[1], table, balls, pockets, 'cue', 220) ?? [
      table.cueStart[0],
      table.cueStart[1],
    ]
  );
}
