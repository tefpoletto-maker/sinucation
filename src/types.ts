export type BallOwner = 'cue' | 'player' | 'enemy' | 'eight' | 'hazard';

export type BallMutationId =
  | 'classic'
  | 'lead'
  | 'explosive'
  | 'ghost'
  | 'magnet'
  | 'parasite'
  | 'gold'
  | 'glass'
  | 'rubber'
  | 'vampire';

export interface BallMutationDef {
  id: BallMutationId;
  name: string;
  shortTag: string;
  colorTint: string;
  mass: number;
  radiusScale: number;
  restitutionBonus?: number;
  price: number;
  desc: string;
}

export interface Ball {
  id: number;
  num: number;
  owner: BallOwner;
  mutation: BallMutationId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  spinTop: number;
  spinSide: number;
  swerve: number;
  tractionVx: number;
  tractionVy: number;
  tractionTimer: number;
  pocketed: boolean;
  pocketAnim: number;
  pocketTargetX: number;
  pocketTargetY: number;
  railBounces: number;
  portalCooldown: number;
  parasiteUsed: boolean;
  isTempCueClone?: boolean;
  ghostPassLeft?: number;
  ghostPhasedBallId?: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

export type PocketKind = 'normal' | 'portal' | 'jaw' | 'boarded' | 'vortex' | 'gold';

export interface PocketDef {
  x: number;
  y: number;
  radius: number;
  kind: PocketKind;
  portalPairId?: number;
}

export interface PocketState extends PocketDef {
  id: number;
  lockedTurns: number;
  boardBroken: boolean;
}

export type SurfaceKind = 'beer' | 'ice' | 'sandpaper' | 'oil';

export interface SurfaceZone {
  kind: SurfaceKind;
  x: number;
  y: number;
  rx: number;
  ry: number;
  label: string;
}

export type RailKind = 'normal' | 'rubber' | 'spikes';

export interface PinObstacle {
  x: number;
  y: number;
  radius: number;
  spikes?: boolean;
}

export interface TableDef {
  id: string;
  name: string;
  subtitle: string;
  feltColor: string;
  woodColor: string;
  stencilText?: string;
  baseFriction: number;
  baseRestitution: number;
  railKinds?: Record<number, RailKind>;
  polygon: [number, number][];
  pockets: PocketDef[];
  surfaces: SurfaceZone[];
  pins: PinObstacle[];
  cueStart: [number, number];
  rackCenter: [number, number];
  tier: number;
}

export type CueId = 'bar' | 'sledge' | 'sniper' | 'masse' | 'sawed';

export interface CueDef {
  id: CueId;
  name: string;
  shortName: string;
  color: string;
  tipColor: string;
  powerMult: number;
  cueMassMult: number;
  guideLength: number;
  postGuideLength: number;
  spinMult: number;
  jitter: number;
  shotgunPulse?: boolean;
  price: number;
  desc: string;
}

export type SabotageId =
  | 'cigarette'
  | 'cachaca'
  | 'bad_chalk'
  | 'padlock'
  | 'smoke'
  | 'saw'
  | 'magnet_pulse'
  | 'super_potencia'
  | 'clone_branca'
  | 'mao_boba'
  | 'passe_fantasma'
  | 'bola_extra_rival'
  | 'copo_sujo'
  | 'pano_bar';

export interface SabotageDef {
  id: SabotageId;
  name: string;
  target: 'self' | 'opponent' | 'pocket' | 'match';
  price: number;
  color: string;
  icon: string;
  desc: string;
}

export type RelicId =
  | 'rabbit_foot'
  | 'glass_eye'
  | 'rusty_nails'
  | 'gold_tooth'
  | 'truck_spring'
  | 'dry_powder'
  | 'caramelo_collar'
  | 'chalk_line';

export interface RelicDef {
  id: RelicId;
  name: string;
  price: number;
  color: string;
  icon: string;
  desc: string;
}

export interface LoadoutDef {
  id: string;
  name: string;
  subtitle: string;
  cash: number;
  cue: CueId;
  deck: BallMutationId[];
  items: SabotageId[];
}

export interface OpponentDef {
  id: string;
  name: string;
  title: string;
  maxLives: number;
  aimErrorRad: number;
  bankSkill: number;
  spinSkill: number;
  sabotageChance: number;
  rewardCash: number;
  eyeColor: string;
  bodyColor: string;
  hatStyle: 'cap' | 'fedora' | 'patch' | 'crown';
  introLine: string;
  sabotageLine: string;
  hurtLine: string;
  bossPhaseLine?: string;
  isBoss?: boolean;
}

export interface TurnModifiers {
  powerMult: number;
  extraJitter: number;
  blindSmoke: boolean;
  magnetPull: number; // 0 = none, 0.65 = light (Caramelo), 1.0 = pocket magnet, stacks to 1.65!
  drankThisTurn: boolean;
  superPower: boolean;
  multiCue: boolean;
  ghostCuePass: boolean;
}

export interface ShotReport {
  pocketedOwners: {
    owner: BallOwner;
    mutation: BallMutationId;
    num: number;
    railBounces: number;
    goldPocket: boolean;
    x: number;
    y: number;
  }[];
  cueScratched: boolean;
  firstHitOwner: BallOwner | null;
  firstHitGhostBypass: boolean;
  hitSpikeRail: boolean;
  explosionsTriggered: number;
  parasitesConverted: number;
  convertedBallIds: number[];
  boardsBroken: number;
}

export type GamePhase =
  | 'title'
  | 'table_select'
  | 'intro_duel'
  | 'player_aim'
  | 'selecting_pocket'
  | 'selecting_stain'
  | 'enemy_thinking'
  | 'simulating'
  | 'aftermath'
  | 'shop'
  | 'victory'
  | 'gameover';

export interface ShopOffer {
  kind: 'ball' | 'cue' | 'sabotage' | 'relic';
  id: string;
  price: number;
  sold: boolean;
}

export type FeltThemeId = 'auto' | 'verde_raiz' | 'azul_br' | 'vinho_cabare' | 'cinza_concreto';
export type CueWrapId = 'auto' | 'fita_isolante' | 'bambu' | 'ouro_velho';
export type ChalkTintId = 'auto' | 'azul' | 'verde' | 'sangue' | 'roxo';
export type CueBallStyleId = 'dots' | 'star' | 'skull';

export interface CosmeticsProfile {
  feltTheme: FeltThemeId;
  cueWrap: CueWrapId;
  chalkTint: ChalkTintId;
  cueBallStyle: CueBallStyleId;
}

export interface PersistentProfile {
  muted: boolean;
  fastSim: boolean;
  runsPlayed: number;
  campaignsWon: number;
  totalTablesWon: number;
  totalBallsPocketed: number;
  bestCash: number;
  cosmetics: CosmeticsProfile;
}

export interface RunState {
  stage: number;
  maxStages: number;
  cash: number;
  playerLives: number;
  playerMaxLives: number;
  enemyLives: number;
  enemyMaxLives: number;
  playerDeck: BallMutationId[];
  selectedDeckSlot: number;
  cues: CueId[];
  activeCueIdx: number;
  playerItems: SabotageId[];
  enemyItems: SabotageId[];
  relics: RelicId[];
  rabbitFootReady: boolean;
  isBreakShot: boolean;
  ballInHand: boolean;
  sawActiveTurns: number;
  playerMods: TurnModifiers;
  enemyMods: TurnModifiers;
  turn: 'player' | 'enemy';
  phase: GamePhase;
  tableDef: TableDef;
  pockets: PocketState[];
  surfaces: SurfaceZone[];
  balls: Ball[];
  opponent: OpponentDef;
  bossMutated: boolean;
  aimAngle: number;
  spinTop: number;
  spinSide: number;
  pullPower: number;
  cosmetics: CosmeticsProfile;
  statusBanner: string;
  opponentSpeech: string;
  shopOffers: ShopOffer[];
  rerollCost: number;
  maxLifeBought?: boolean;
  tableChoices: TableDef[];
  stats: {
    tablesWon: number;
    ballsPocketed: number;
    sabotagesUsed: number;
    foulsForced: number;
  };
}
