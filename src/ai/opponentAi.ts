import {
  computeAimPreview,
  createBall,
  findSafeSpotNear,
  isValidCueBallPlacement,
  pointInPolygon,
} from '../physics/billiards';
import { Ball, PinObstacle, PocketState, RunState, SabotageId } from '../types';

export interface AiTurnDecision {
  useItem: SabotageId | null;
  lockPocketId?: number;
  placeCueAt?: [number, number];
  angle: number;
  powerNorm: number;
  spinTop: number;
  spinSide: number;
}

function segmentClearOfObstacles(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  balls: Ball[],
  pins: PinObstacle[],
  pockets: PocketState[],
  ignoreId1: number,
  ignoreId2: number,
  clearance: number,
  destinationPocketId?: number
): boolean {
  const sx = bx - ax;
  const sy = by - ay;
  const lenSq = sx * sx + sy * sy;
  if (lenSq < 1) return true;

  for (const b of balls) {
    if (b.pocketed || b.id === ignoreId1 || b.id === ignoreId2) continue;
    let t = ((b.x - ax) * sx + (b.y - ay) * sy) / lenSq;
    if (t <= 0.02 || t >= 0.98) continue;
    t = Math.max(0, Math.min(1, t));
    const px = ax + sx * t;
    const py = ay + sy * t;
    if (Math.hypot(b.x - px, b.y - py) < clearance + b.radius) {
      return false;
    }
  }

  for (const pin of pins) {
    let t = ((pin.x - ax) * sx + (pin.y - ay) * sy) / lenSq;
    if (t <= 0.01 || t >= 0.99) continue;
    t = Math.max(0, Math.min(1, t));
    const px = ax + sx * t;
    const py = ay + sy * t;
    if (Math.hypot(pin.x - px, pin.y - py) < clearance + pin.radius + 3) {
      return false;
    }
  }

  for (const pk of pockets) {
    if (pk.id === destinationPocketId) continue;
    let t = ((pk.x - ax) * sx + (pk.y - ay) * sy) / lenSq;
    if (t <= 0.05 || t >= 0.95) continue;
    const px = ax + sx * t;
    const py = ay + sy * t;
    if (Math.hypot(pk.x - px, pk.y - py) < pk.radius * 1.1) {
      return false;
    }
  }

  return true;
}

export function chooseEnemyTurn(state: RunState): AiTurnDecision {
  const { opponent, balls, pockets, tableDef, enemyItems, surfaces } = state;
  const realCueBall = balls.find((b) => b.owner === 'cue' && !b.pocketed);
  const enemyBalls = balls.filter((b) => b.owner === 'enemy' && !b.pocketed);
  const playerBalls = balls.filter((b) => b.owner === 'player' && !b.pocketed);
  const eightBall = balls.find((b) => b.owner === 'eight' && !b.pocketed);

  const targets: Ball[] = enemyBalls.length > 0 ? enemyBalls : eightBall ? [eightBall] : [];

  // 1. Tactical Sabotage selection (cleanses smoke/chalk with cigarette even at full HP!)
  let useItem: SabotageId | null = null;
  let lockPocketId: number | undefined;

  const needsCleanse = state.enemyMods.blindSmoke || state.enemyMods.extraJitter > 0.05;
  if (enemyItems.length > 0 && (needsCleanse || Math.random() < opponent.sabotageChance)) {
    if (
      (state.enemyLives < state.enemyMaxLives || needsCleanse) &&
      enemyItems.includes('cigarette')
    ) {
      useItem = 'cigarette';
    } else if (
      enemyItems.includes('padlock') &&
      pockets.filter(
        (p) =>
          p.lockedTurns === 0 &&
          p.kind !== 'portal' &&
          !(p.kind === 'boarded' && !p.boardBroken)
      ).length >= 2
    ) {
      const threatBalls = playerBalls.length > 0 ? playerBalls : eightBall ? [eightBall] : [];
      let bestPk: PocketState | null = null;
      let bestD = Infinity;
      for (const pk of pockets) {
        if (
          pk.lockedTurns > 0 ||
          pk.kind === 'portal' ||
          (pk.kind === 'boarded' && !pk.boardBroken)
        )
          continue;
        for (const tb of threatBalls) {
          const d = Math.hypot(pk.x - tb.x, pk.y - tb.y);
          if (d < bestD) {
            bestD = d;
            bestPk = pk;
          }
        }
      }
      if (bestPk) {
        useItem = 'padlock';
        lockPocketId = bestPk.id;
      }
    } else if (enemyItems.includes('bad_chalk') && state.playerMods.extraJitter === 0) {
      useItem = 'bad_chalk';
    } else if (enemyItems.includes('smoke') && !state.playerMods.blindSmoke) {
      useItem = 'smoke';
    } else if (enemyItems.includes('saw') && state.sawActiveTurns === 0 && state.enemyLives >= 2) {
      useItem = 'saw';
    } else if (enemyItems.includes('bola_extra_rival') && playerBalls.length < 6 && playerBalls.length <= 3) {
      useItem = 'bola_extra_rival';
    } else if (enemyItems.includes('copo_sujo') && surfaces.length < 4) {
      useItem = 'copo_sujo';
    } else if (enemyItems.includes('pano_bar') && surfaces.some((s) => s.kind === 'beer' || s.kind === 'oil')) {
      useItem = 'pano_bar';
    } else if (enemyItems.includes('super_potencia') && !state.enemyMods.superPower) {
      useItem = 'super_potencia';
    } else if (enemyItems.includes('magnet_pulse') && state.enemyMods.magnetPull === 0) {
      useItem = 'magnet_pulse';
    } else if (enemyItems.includes('cachaca') && !state.enemyMods.drankThisTurn) {
      useItem = 'cachaca';
    }
  }

  if (!realCueBall || targets.length === 0) {
    return {
      useItem,
      lockPocketId,
      angle: 0,
      powerNorm: 0.55,
      spinTop: 0,
      spinSide: 0,
    };
  }

  // Filter out the pocket the AI is about to padlock so it NEVER shoots into its own padlock!
  const openPockets = pockets.filter(
    (p) =>
      p.id !== lockPocketId &&
      p.lockedTurns <= 0 &&
      p.kind !== 'portal' &&
      !(p.kind === 'boarded' && !p.boardBroken)
  );
  const simPockets = pockets.map((p) =>
    p.id === lockPocketId ? { ...p, lockedTurns: 2 } : p
  );

  // Clone virtual cue ball so chooseEnemyTurn is 100% pure (never mutates realCueBall early!)
  const simCue: Ball = { ...realCueBall };

  // 1b. Multi-distance & multi-angle Ball-in-Hand placement probe
  let placeCueAt: [number, number] | undefined;
  if (state.ballInHand && targets.length > 0 && openPockets.length > 0) {
    let bestSpot: [number, number] | null = null;
    let bestSpotScore = -1e9;
    for (const tBall of targets) {
      for (const pk of openPockets) {
        const dx = pk.x - tBall.x;
        const dy = pk.y - tBall.y;
        const len = Math.hypot(dx, dy) || 1;
        const baseAng = Math.atan2(-dy, -dx);
        for (const distOff of [54, 76, 102]) {
          for (const angOff of [0, -0.22, 0.22]) {
            const candX = tBall.x + Math.cos(baseAng + angOff) * distOff;
            const candY = tBall.y + Math.sin(baseAng + angOff) * distOff;
            if (!isValidCueBallPlacement(candX, candY, tableDef, balls, simPockets)) continue;
            const clearToPk = segmentClearOfObstacles(
              tBall.x,
              tBall.y,
              pk.x,
              pk.y,
              balls,
              tableDef.pins,
              simPockets,
              tBall.id,
              simCue.id,
              tBall.radius * 0.9,
              pk.id
            );
            const sc = (clearToPk ? 300 : 0) - len - Math.abs(angOff) * 60;
            if (sc > bestSpotScore) {
              bestSpotScore = sc;
              bestSpot = [candX, candY];
            }
          }
        }
      }
    }
    if (bestSpot) {
      placeCueAt = bestSpot;
      simCue.x = bestSpot[0];
      simCue.y = bestSpot[1];
    }
  }

  const simBalls = balls.map((b) => (b.id === simCue.id ? simCue : b));

  // 2. Evaluate candidate direct pocket shots
  let bestScore = -1e9;
  let bestAngle = Math.atan2(targets[0].y - simCue.y, targets[0].x - simCue.x);
  let bestPower = 0.62;
  let bestSpinTop = 0;
  let bestSpinSide = 0;

  for (const tBall of targets) {
    for (const pk of openPockets) {
      const aimPkX = pk.x * 0.98;
      const aimPkY = pk.y * 0.98;
      const toPkX = aimPkX - tBall.x;
      const toPkY = aimPkY - tBall.y;
      const distToPk = Math.hypot(toPkX, toPkY);
      if (distToPk < 1) continue;

      const ux = toPkX / distToPk;
      const uy = toPkY / distToPk;

      const sumR = simCue.radius + tBall.radius;
      const ghostX = tBall.x - ux * sumR;
      const ghostY = tBall.y - uy * sumR;

      if (!pointInPolygon(ghostX, ghostY, tableDef.polygon)) continue;

      const toGhostX = ghostX - simCue.x;
      const toGhostY = ghostY - simCue.y;
      const distToGhost = Math.hypot(toGhostX, toGhostY);
      if (distToGhost < 2) continue;

      const gx = toGhostX / distToGhost;
      const gy = toGhostY / distToGhost;
      const cutCos = gx * ux + gy * uy;
      if (cutCos < 0.16) continue;

      const cueClear = segmentClearOfObstacles(
        simCue.x,
        simCue.y,
        ghostX,
        ghostY,
        simBalls,
        tableDef.pins,
        simPockets,
        simCue.id,
        tBall.id,
        simCue.radius * 0.96
      );
      const targetClear = segmentClearOfObstacles(
        tBall.x,
        tBall.y,
        pk.x,
        pk.y,
        simBalls,
        tableDef.pins,
        simPockets,
        tBall.id,
        simCue.id,
        tBall.radius * 0.92,
        pk.id
      );

      let score = cutCos * 165 - distToGhost * 0.22 - distToPk * 0.28;
      if (!cueClear) score -= 340;
      if (!targetClear) score -= 210;
      if (pk.kind === 'jaw') score -= 18;
      if (pk.kind === 'vortex') score += 25;

      const shotAngle = Math.atan2(toGhostY, toGhostX);
      const spinCand = opponent.spinSkill > 0.35 ? -0.35 * opponent.spinSkill : 0;
      const preview = computeAimPreview(
        simCue,
        shotAngle,
        simBalls,
        tableDef,
        800,
        165,
        spinCand,
        0,
        simPockets,
        surfaces,
        1.0,
        0.62
      );

      if (!preview.hitBall || preview.hitBall.owner !== tBall.owner || preview.hitSpikeHazard) {
        score -= 480;
      }
      if (preview.cueScratchRisk) {
        score -= 220;
      }

      if (score > bestScore) {
        bestScore = score;
        bestAngle = shotAngle;
        const totalDist = distToGhost + distToPk;
        bestPower = Math.min(0.92, Math.max(0.4, 0.35 + totalDist / 690));
        if (pk.kind === 'jaw') bestPower = Math.max(0.75, bestPower);
        bestSpinTop = spinCand;
        bestSpinSide = 0;
      }
    }
  }

  // 3. Fallback direct ray sweep
  if (bestScore < -180) {
    for (let step = 0; step < 144; step++) {
      const a = (step / 144) * Math.PI * 2;
      const prev = computeAimPreview(
        simCue,
        a,
        simBalls,
        tableDef,
        780,
        155,
        0,
        0,
        simPockets,
        surfaces
      );
      if (
        !prev.hitSpikeHazard &&
        !prev.cueScratchRisk &&
        prev.hitBall &&
        (prev.hitBall.owner === targets[0].owner || prev.hitBall.mutation === 'ghost')
      ) {
        let pkBonus = 0;
        for (const pk of openPockets) {
          const d = Math.hypot(prev.targetEndX - pk.x, prev.targetEndY - pk.y);
          pkBonus = Math.max(pkBonus, 145 - d * 0.4);
        }
        const sc = 35 + pkBonus * opponent.bankSkill;
        if (sc > bestScore) {
          bestScore = sc;
          bestAngle = a;
          bestPower = 0.62;
          bestSpinSide = (Math.random() - 0.5) * 0.35 * opponent.spinSkill;
        }
      }
    }
  }

  // 3b. Arbitrary Polygon 1-Rail Mirror Kick Solver (works on Hexagon, Hourglass, L-shape, Octagon!)
  if (bestScore < -180 && targets.length > 0) {
    const poly = tableDef.polygon;
    for (const tBall of targets) {
      let foundKick = false;
      for (let i = 0; i < poly.length; i++) {
        if (tableDef.railKinds?.[i] === 'spikes') continue;
        const [x1, y1] = poly[i];
        const [x2, y2] = poly[(i + 1) % poly.length];
        const ex = x2 - x1;
        const ey = y2 - y1;
        const eLen = Math.hypot(ex, ey);
        if (eLen < 10) continue;
        const ux = ex / eLen;
        const uy = ey / eLen;

        // Reflect tBall across segment line (x1,y1)->(x2,y2)
        const vx = tBall.x - x1;
        const vy = tBall.y - y1;
        const proj = vx * ux + vy * uy;
        const footX = x1 + ux * proj;
        const footY = y1 + uy * proj;
        const mirX = 2 * footX - tBall.x;
        const mirY = 2 * footY - tBall.y;

        // Intersection of ray simCue -> (mirX, mirY) with segment [p1, p2]
        const rx = mirX - simCue.x;
        const ry = mirY - simCue.y;
        const denom = rx * ey - ry * ex;
        if (Math.abs(denom) < 1e-5) continue;
        const qpx = x1 - simCue.x;
        const qpy = y1 - simCue.y;
        const tRay = (qpx * ey - qpy * ex) / denom;
        const uSeg = (qpx * ry - qpy * rx) / denom;
        if (tRay <= 0.05 || tRay >= 0.95 || uSeg <= 0.08 || uSeg >= 0.92) continue;

        const bounceX = x1 + ex * uSeg;
        const bounceY = y1 + ey * uSeg;

        const leg1Clear = segmentClearOfObstacles(
          simCue.x,
          simCue.y,
          bounceX,
          bounceY,
          simBalls,
          tableDef.pins,
          simPockets,
          simCue.id,
          -1,
          simCue.radius
        );
        const leg2Clear = segmentClearOfObstacles(
          bounceX,
          bounceY,
          tBall.x,
          tBall.y,
          simBalls,
          tableDef.pins,
          simPockets,
          tBall.id,
          simCue.id,
          simCue.radius
        );

        if (leg1Clear && leg2Clear) {
          bestAngle = Math.atan2(bounceY - simCue.y, bounceX - simCue.x);
          bestPower = 0.76;
          bestScore = -20;
          foundKick = true;
          break;
        }
      }
      if (foundKick) break;
    }
  }

  const willDrink = useItem === 'cachaca' || state.enemyMods.drankThisTurn;
  if (willDrink) {
    bestPower = Math.max(0.35, bestPower / 1.28);
  }

  // Simulate post-sabotage effective modifiers (cigarette clears smoke/jitter; cachaca adds +0.015 jitter!)
  const effSmoke = useItem === 'cigarette' ? false : state.enemyMods.blindSmoke;
  const effJitter =
    (useItem === 'cigarette' ? 0 : state.enemyMods.extraJitter) +
    (useItem === 'cachaca' ? 0.015 : 0);

  const carameloGrowlMult = state.relics.includes('caramelo_collar')
    ? state.playerLives <= 1
      ? 1.65
      : state.playerLives === 2
      ? 1.3
      : 1.0
    : 1.0;

  const smokePenalty = effSmoke ? 0.068 : 0;
  const totalErr = (opponent.aimErrorRad + effJitter + smokePenalty) * carameloGrowlMult;
  const errOffset = (Math.random() + Math.random() - 1) * totalErr;

  return {
    useItem,
    lockPocketId,
    placeCueAt,
    angle: bestAngle + errOffset,
    powerNorm: bestPower,
    spinTop: bestSpinTop,
    spinSide: bestSpinSide,
  };
}

export function applyBossMidMatchMutation(state: RunState): void {
  state.bossMutated = true;
  const candidate = state.pockets.find((p) => p.lockedTurns === 0 && p.kind === 'normal');
  if (candidate) {
    candidate.lockedTurns = 3;
  }
  state.surfaces.push({
    kind: 'oil',
    x: -30,
    y: 0,
    rx: 65,
    ry: 46,
    label: 'SANGUE',
  });

  const enemyRemaining = state.balls.filter((b) => b.owner === 'enemy' && !b.pocketed).length;
  if (enemyRemaining < 3) {
    const spot = findSafeSpotNear(
      state.tableDef.rackCenter[0] - 25,
      0,
      state.tableDef,
      state.balls,
      state.pockets
    ) ?? [state.tableDef.rackCenter[0] - 25, 0];
    const maxId = state.balls.reduce((m, b) => Math.max(m, b.id), 0);
    state.balls.push(createBall(maxId + 1, 15, 'enemy', 'explosive', spot[0], spot[1]));
  }
}
