import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader, GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { BALL_MUTATIONS, BASE_BALL_RADIUS, CUES } from '../data/catalog';
import { computeAimPreview, computeRailSolidSpans } from '../physics/billiards';
import {
  Ball,
  ChalkTintId,
  CueBallStyleId,
  CueWrapId,
  FeltThemeId,
  OpponentDef,
  PinObstacle,
  PocketState,
  RailKind,
  RunState,
  SabotageId,
  SurfaceZone,
  TableDef,
} from '../types';

export type SceneInspectableHit =
  | { kind: 'chalk' }
  | { kind: 'trick'; actor: 'player' | 'enemy'; index: number; id: SabotageId }
  | { kind: 'ball'; ball: Ball }
  | { kind: 'pin'; pin: PinObstacle }
  | { kind: 'pocket'; pocket: PocketState }
  | { kind: 'surface'; surface: SurfaceZone }
  | { kind: 'rail'; railKind: RailKind }
  | { kind: 'lives'; actor: 'player' | 'enemy' }
  | { kind: 'coins' }
  | { kind: 'opponent' }
  | { kind: 'prop'; propId: 'caramelo' | 'cat' | 'slot_machine' | 'bar_table' };

interface TrickPropEntry3D {
  id: SabotageId;
  root: THREE.Group;
  prop: THREE.Group;
  auraDisc: THREE.Mesh;
  auraBeam: THREE.Mesh;
  dropAnim: number;
  landedBurstDone: boolean;
  slotPos: THREE.Vector3;
}

export interface TrickUseAnimContext {
  targetX?: number;
  targetY?: number;
  cueX?: number;
  cueY?: number;
  aimAngle?: number;
  stainColorHex?: number;
  wipedSpots?: [number, number][];
}

interface TrickBurstAnim3D {
  itemId: SabotageId;
  actor: 'player' | 'enemy';
  root: THREE.Group;
  prop: THREE.Group;
  auxMeshes: THREE.Mesh[];
  start: THREE.Vector3;
  goal: THREE.Vector3;
  ctx: TrickUseAnimContext;
  impactDone: boolean;
  sparkAccum: number;
  life: number;
  maxLife: number;
}

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface DrunkWalker {
  root: THREE.Group;
  speed: number;
  phase: number;
  legL?: THREE.Object3D;
  legR?: THREE.Object3D;
  armL?: THREE.Object3D;
  armR?: THREE.Object3D;
  torso?: THREE.Object3D;
}

const MAX_AIM_VERTS = 20;

const DITHER_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const DITHER_FRAGMENT = `
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform float uTime;
uniform float uSmoke;
uniform float uSway;
uniform float uFlash;
varying vec2 vUv;

float bayer4x4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int idx = x + y * 4;
  float m = 0.0;
  if (idx == 0) m = 0.0;
  else if (idx == 1) m = 8.0;
  else if (idx == 2) m = 2.0;
  else if (idx == 3) m = 10.0;
  else if (idx == 4) m = 12.0;
  else if (idx == 5) m = 4.0;
  else if (idx == 6) m = 14.0;
  else if (idx == 7) m = 6.0;
  else if (idx == 8) m = 3.0;
  else if (idx == 9) m = 11.0;
  else if (idx == 10) m = 1.0;
  else if (idx == 11) m = 9.0;
  else if (idx == 12) m = 15.0;
  else if (idx == 13) m = 7.0;
  else if (idx == 14) m = 13.0;
  else m = 5.0;
  return (m / 16.0) - 0.5;
}

void main() {
  vec2 uv = vUv;
  if (uSway > 0.01) {
    uv.x += sin(uv.y * 10.0 + uTime * 3.8) * 0.0055 * uSway;
    uv.y += cos(uv.x * 8.0 + uTime * 2.9) * 0.0038 * uSway;
  }

  vec4 tex = texture2D(tDiffuse, clamp(uv, 0.0, 1.0));
  vec3 col = tex.rgb;

  if (uSmoke > 0.01) {
    float n = sin(uv.x * 13.0 + uTime * 1.4) * cos(uv.y * 11.0 - uTime * 1.1);
    float fogMask = clamp(0.35 + 0.35 * n, 0.0, 0.8) * uSmoke;
    col = mix(col, vec3(0.11, 0.13, 0.11), fogMask);
  }

  vec2 pix = floor(vUv * uRes);
  float d = bayer4x4(pix);
  col = pow(max(col, vec3(0.0)), vec3(0.86));
  float levels = 30.0;
  col = floor((col + d * 0.042) * levels) / levels;

  col *= vec3(1.04, 1.0, 0.93);

  vec2 centered = vUv - 0.5;
  float distSq = dot(centered, centered);
  float vig = smoothstep(0.74, 0.14, distSq);
  col *= mix(0.44, 1.0, vig);

  float scan = mod(pix.y, 2.0) < 1.0 ? 0.95 : 1.0;
  col *= scan;

  if (uFlash > 0.01) {
    col = mix(col, vec3(0.88, 0.18, 0.09), uFlash * 0.55);
  }

  gl_FragColor = vec4(col, 1.0);
}
`;

export class Scene3DRenderer {
  private container: HTMLElement;
  public canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private renderTarget: THREE.WebGLRenderTarget;
  private postScene: THREE.Scene;
  private postCamera: THREE.OrthographicCamera;
  private postMat: THREE.ShaderMaterial;

  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  public controls: OrbitControls;
  private spotLight: THREE.SpotLight;
  private tableFocusLeft!: THREE.PointLight;
  private tableFocusRight!: THREE.PointLight;
  private underTableLight!: THREE.PointLight;
  private tvLight!: THREE.PointLight;
  private slotMachineLight!: THREE.PointLight;
  private lampBulbMat: THREE.MeshBasicMaterial;
  private luminaireGroup = new THREE.Group();
  private luminaireMats: THREE.Material[] = [];
  private luminaireCurOffset = new THREE.Vector3(0, 0, 0);
  private luminaireCurOpacity = 1;
  private ceilingFanProp: THREE.Object3D | null = null;
  private ceilingFanCurY = 245;
  private railCoinsProp: THREE.Object3D | null = null;

  private gltfLoader = new GLTFLoader();
  private gltfCache = new Map<string, GLTF>();
  private mixers: THREE.AnimationMixer[] = [];
  private carameloIdleAction: THREE.AnimationAction | null = null;
  private carameloJumpAction: THREE.AnimationAction | null = null;

  private backWallGroup = new THREE.Group();
  private envPropsGroup = new THREE.Group();
  private railDecorGroup = new THREE.Group();
  private tableGroup = new THREE.Group();
  private pocketGroup = new THREE.Group();
  private surfaceGroup = new THREE.Group();
  private livesGroup = new THREE.Group();
  private opponentGroup = new THREE.Group();
  private aimGroup = new THREE.Group();
  private cueGroup = new THREE.Group();
  private cueStickMesh!: THREE.Mesh;
  private cueTipMesh!: THREE.Mesh;
  private ballInHandRing!: THREE.Mesh;
  private slingshotBandL!: THREE.Line;
  private slingshotBandR!: THREE.Line;
  private slingshotBandMat!: THREE.LineBasicMaterial;

  private interactiveChalkGroup = new THREE.Group();
  private chalkTopMat!: THREE.MeshLambertMaterial;
  private chalkHaloMesh!: THREE.Mesh;
  private chalkHomePos = new THREE.Vector3(-278, 15.5, 172);
  private chalkAnimTimer = 0;
  private chalkDustSpawned = false;
  private chalkSheenTimer = 0;

  private tricksGroup = new THREE.Group();
  private playerTrickSlots: THREE.Vector3[] = [];
  private enemyTrickSlots: THREE.Vector3[] = [];
  private playerTrickEntries: (TrickPropEntry3D | null)[] = [];
  private enemyTrickEntries: (TrickPropEntry3D | null)[] = [];
  private trickBurstAnims: TrickBurstAnim3D[] = [];

  private oppActionTimer = 0;
  private oppHeadNode: THREE.Object3D | null = null;
  private oppArmLNode: THREE.Object3D | null = null;
  private oppArmRNode: THREE.Object3D | null = null;
  private oppLegLNode: THREE.Object3D | null = null;
  private oppLegRNode: THREE.Object3D | null = null;
  private oppArmLRestQuat = new THREE.Quaternion();
  private oppArmRRestQuat = new THREE.Quaternion();
  private oppLegLRestQuat = new THREE.Quaternion();
  private oppLegRRestQuat = new THREE.Quaternion();
  private oppStandbyCue: THREE.Mesh | null = null;
  private oppPosX = 92;
  private oppPosZ = -316;
  private oppYaw = 0;
  private oppWalkPhase = 0;
  private currentOppId = '';
  private lastKnownOpponent: OpponentDef | null = null;

  private drunkWalkers: DrunkWalker[] = [];

  private ballMeshes = new Map<number, THREE.Mesh>();
  private ballRings = new Map<number, THREE.Mesh>();
  private sharedBallGeo = new THREE.IcosahedronGeometry(1, 2);
  private sharedRingGeo = new THREE.PlaneGeometry(2, 2);
  private sharedBallGlowTex!: THREE.CanvasTexture;
  private currentCueBallStyle: CueBallStyleId = 'dots';

  private pocketLockMeshes = new Map<number, THREE.Group>();
  private pocketBoardMeshes = new Map<number, THREE.Group>();
  private pocketSpecialRims: {
    mesh: THREE.Mesh;
    kind: PocketState['kind'];
    phase: number;
  }[] = [];

  private playerFuseMats: THREE.MeshBasicMaterial[] = [];
  private enemyFuseMats: THREE.MeshBasicMaterial[] = [];

  private aimLineMat!: THREE.LineBasicMaterial;
  private aimLine!: THREE.Line;
  private targetLine!: THREE.Line;
  private cueDeflectLine!: THREE.Line;
  private cueDeflectMat!: THREE.LineBasicMaterial;
  private ghostRing!: THREE.Mesh;

  private particles: Particle3D[] = [];
  private particleGeo = new THREE.BoxGeometry(3.2, 3.2, 3.2);
  private particleMatCache = new Map<string, THREE.MeshBasicMaterial>();

  private snapTransition = 0;
  private snapGoalPos = new THREE.Vector3();
  private snapGoalTarget = new THREE.Vector3();
  public activeSnap:
    | '45'
    | 'cue'
    | 'top'
    | 'west'
    | 'north'
    | 'east'
    | 'bar'
    | 'walk1p'
    | 'free' = '45';
  public walkFirstPerson = false;
  private fpYaw = 0;
  private fpPitch = -0.14;
  private walkBobPhase = 0;
  private botecoTourIdx = 0;
  private tmpSpherical = new THREE.Spherical();

  private shakeIntensity = 0;
  private flashIntensity = 0;
  private elapsed = 0;

  private raycaster = new THREE.Raycaster();
  private tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BASE_BALL_RADIUS);
  private projVec = new THREE.Vector3();

  private internalH = 340;
  private internalW = 604;
  private cachedLeft = 0;
  private cachedTop = 0;
  private cachedW = 604;
  private cachedH = 340;
  public forcedLandscape = false;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.canvas = this.renderer.domElement;
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.canvas.style.imageRendering = 'pixelated';
    container.appendChild(this.canvas);

    this.renderTarget = new THREE.WebGLRenderTarget(this.internalW, this.internalH, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
    });

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uRes: { value: new THREE.Vector2(this.internalW, this.internalH) },
        uTime: { value: 0 },
        uSmoke: { value: 0 },
        uSway: { value: 0 },
        uFlash: { value: 0 },
      },
      vertexShader: DITHER_VERTEX,
      fragmentShader: DITHER_FRAGMENT,
      depthWrite: false,
      depthTest: false,
    });
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat));

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c100e);
    this.scene.fog = new THREE.FogExp2(0x0c100e, 0.00048);

    this.camera = new THREE.PerspectiveCamera(39, 16 / 9, 5, 2500);
    this.camera.position.set(0, 486, 476);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.set(0, 6, -6);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = 65;
    this.controls.maxDistance = 960;
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = 1.48;
    this.controls.zoomSpeed = 0.95;
    this.controls.rotateSpeed = 0.82;
    this.controls.panSpeed = 0.85;
    this.setTouchCameraMode(false);
    this.controls.addEventListener('start', () => {
      this.snapTransition = 0;
      this.activeSnap = 'free';
    });

    const hemi = new THREE.HemisphereLight(0x95afa1, 0x483526, 2.05);
    this.scene.add(hemi);

    const keyDir = new THREE.DirectionalLight(0xffe1b5, 1.85);
    keyDir.position.set(70, 380, 160);
    this.scene.add(keyDir);

    const rimLight = new THREE.DirectionalLight(0x71a192, 1.3);
    rimLight.position.set(0, 240, -380);
    this.scene.add(rimLight);

    // Stronger, broader overhead spotlight focus across the entire larger table!
    this.spotLight = new THREE.SpotLight(0xffcf87, 11.2, 1750, Math.PI * 0.56, 0.38, 0);
    this.spotLight.position.set(0, 340, 0);
    this.spotLight.target.position.set(0, 0, -6);
    this.scene.add(this.spotLight);
    this.scene.add(this.spotLight.target);

    this.tableFocusLeft = new THREE.PointLight(0xffcf87, 3.5, 540, 0);
    this.tableFocusLeft.position.set(-145, 215, 0);
    this.scene.add(this.tableFocusLeft);

    this.tableFocusRight = new THREE.PointLight(0xffcf87, 3.5, 540, 0);
    this.tableFocusRight.position.set(145, 215, 0);
    this.scene.add(this.tableFocusRight);

    this.underTableLight = new THREE.PointLight(0xffb366, 3.1, 480, 0);
    this.underTableLight.position.set(0, -56, 0);
    this.scene.add(this.underTableLight);

    const barFill = new THREE.PointLight(0xffb56b, 2.8, 760, 0);
    barFill.position.set(95, 130, -255);
    this.scene.add(barFill);

    this.lampBulbMat = new THREE.MeshBasicMaterial({
      color: 0xffe8b0,
      transparent: true,
      opacity: 1,
    });

    this.scene.add(this.backWallGroup);
    this.scene.add(this.envPropsGroup);
    this.scene.add(this.luminaireGroup);
    this.scene.add(this.tableGroup);
    this.scene.add(this.railDecorGroup);
    this.scene.add(this.surfaceGroup);
    this.scene.add(this.pocketGroup);
    this.scene.add(this.livesGroup);
    this.scene.add(this.opponentGroup);
    this.scene.add(this.aimGroup);
    this.scene.add(this.cueGroup);
    this.scene.add(this.interactiveChalkGroup);
    this.scene.add(this.tricksGroup);

    this.buildRoomAndLamp();
    this.buildCueAndAim();
    this.buildInteractiveChalkMesh();
    this.sharedBallGlowTex = this.makeBallGlowTexture();
    this.loadBotecoGlbAssets();

    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.handleResize(), 60);
    });
    window.visualViewport?.addEventListener('resize', () => this.handleResize());
  }

  public clientToLocal(clientX: number, clientY: number): { x: number; y: number } {
    if (this.forcedLandscape) {
      return {
        x: clientY,
        y: window.innerWidth - clientX,
      };
    }
    return {
      x: clientX - this.cachedLeft,
      y: clientY - this.cachedTop,
    };
  }

  public elementRectLocal(el: HTMLElement): {
    left: number;
    top: number;
    width: number;
    height: number;
    cx: number;
    cy: number;
  } {
    const rect = el.getBoundingClientRect();
    const center = this.clientToLocal(
      rect.left + rect.width * 0.5,
      rect.top + rect.height * 0.5
    );
    const w = el.offsetWidth || (this.forcedLandscape ? rect.height : rect.width);
    const h = el.offsetHeight || (this.forcedLandscape ? rect.width : rect.height);
    return {
      left: center.x - w * 0.5,
      top: center.y - h * 0.5,
      width: w,
      height: h,
      cx: center.x,
      cy: center.y,
    };
  }

  public setTouchCameraMode(enabled: boolean): void {
    // Touch gestures (1-finger orbit/look, 2-finger pinch/pan, virtual walk stick) are handled deterministically in main.ts so OrbitControls never hijacks touch pointer capture!
    this.controls.touches = {
      ONE: null as unknown as THREE.TOUCH,
      TWO: null as unknown as THREE.TOUCH,
    };
    if (enabled) {
      this.controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    } else {
      this.controls.mouseButtons = {
        LEFT: null as unknown as THREE.MOUSE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.ROTATE,
      };
    }
  }

  public exitFirstPersonIfActive(restoreTargetToTable = true): void {
    if (!this.walkFirstPerson) return;
    this.walkFirstPerson = false;
    if (this.camera.fov !== 39) {
      this.camera.fov = 39;
      this.camera.updateProjectionMatrix();
    }
    if (restoreTargetToTable) {
      this.controls.target.set(0, 6, -6);
    } else {
      const dir = new THREE.Vector3(
        Math.sin(this.fpYaw) * Math.cos(this.fpPitch),
        Math.sin(this.fpPitch),
        -Math.cos(this.fpYaw) * Math.cos(this.fpPitch)
      ).normalize();
      this.controls.target.copy(this.camera.position).addScaledVector(dir, 220);
      this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, -20, 90);
    }
    this.controls.enabled = true;
  }

  public enterFirstPersonWalk(): void {
    this.snapTransition = 0;
    this.walkFirstPerson = true;
    this.activeSnap = 'walk1p';
    this.controls.enabled = false;
    if (this.camera.fov !== 46) {
      this.camera.fov = 46;
      this.camera.updateProjectionMatrix();
    }

    // Place character standing on the bar floor right outside whichever side of the table the camera was nearest
    let px = THREE.MathUtils.clamp(this.camera.position.x, -420, 420);
    let pz = THREE.MathUtils.clamp(this.camera.position.z, -360, 295);
    if (Math.abs(px) < 352 && Math.abs(pz) < 204) {
      const penX = 352 - Math.abs(px);
      const penZ = 204 - Math.abs(pz);
      if (penZ <= penX) {
        pz = pz >= 0 ? 228 : -228;
      } else {
        px = px >= 0 ? 372 : -372;
      }
    }
    if (this.camera.position.y > 140 && Math.hypot(px, pz) < 60) {
      px = 0;
      pz = 236;
    }
    this.camera.position.set(px, 68, pz);
    // Face toward the center of the table initially
    this.fpYaw = Math.atan2(-px, pz);
    this.fpPitch = -0.15;
    this.applyFirstPersonLook();
  }

  public toggleFirstPersonWalk(): boolean {
    if (this.walkFirstPerson) {
      this.exitFirstPersonIfActive(false);
      this.activeSnap = 'free';
      return false;
    }
    this.enterFirstPersonWalk();
    return true;
  }

  private applyFirstPersonLook(): void {
    const cosP = Math.cos(this.fpPitch);
    const lx = this.camera.position.x + Math.sin(this.fpYaw) * cosP * 80;
    const ly = this.camera.position.y + Math.sin(this.fpPitch) * 80;
    const lz = this.camera.position.z - Math.cos(this.fpYaw) * cosP * 80;
    this.controls.target.set(lx, ly, lz);
    this.camera.lookAt(lx, ly, lz);
  }

  public snapCamera45(): void {
    this.exitFirstPersonIfActive(true);
    this.activeSnap = '45';
    const aspectBoost = this.camera.aspect < 1.55 ? (1.55 - this.camera.aspect) * 165 : 0;
    this.snapGoalTarget.set(0, 6, -6);
    this.snapGoalPos.set(0, 486 + aspectBoost * 0.65, 476 + aspectBoost * 0.75);
    this.snapTransition = 1;
  }

  public snapCameraCue(aimAngle: number, cueBall?: Ball): void {
    this.exitFirstPersonIfActive(true);
    this.activeSnap = 'cue';
    const cx = cueBall ? cueBall.x : -175;
    const cy = cueBall ? cueBall.y : 0;
    const cosA = Math.cos(aimAngle);
    const sinA = Math.sin(aimAngle);
    this.snapGoalTarget.set(cx + cosA * 48, 8, cy + sinA * 48);
    this.snapGoalPos.set(cx - cosA * 195, 84, cy - sinA * 195);
    this.snapTransition = 1;
  }

  public snapCameraTop(): void {
    this.exitFirstPersonIfActive(true);
    this.activeSnap = 'top';
    this.snapGoalTarget.set(0, 2, 0);
    this.snapGoalPos.set(0, 640, 44);
    this.snapTransition = 1;
  }

  public snapCameraSide(side: 'west' | 'north' | 'east'): void {
    this.exitFirstPersonIfActive(true);
    this.activeSnap = side;
    const aspectBoost = this.camera.aspect < 1.55 ? (1.55 - this.camera.aspect) * 120 : 0;
    if (side === 'west') {
      this.snapGoalTarget.set(-12, 6, 0);
      this.snapGoalPos.set(-545 - aspectBoost * 0.6, 365 + aspectBoost * 0.5, 0);
    } else if (side === 'east') {
      this.snapGoalTarget.set(12, 6, 0);
      this.snapGoalPos.set(545 + aspectBoost * 0.6, 365 + aspectBoost * 0.5, 0);
    } else {
      this.snapGoalTarget.set(0, 6, 6);
      this.snapGoalPos.set(0, 478 + aspectBoost * 0.65, -468 - aspectBoost * 0.7);
    }
    this.snapTransition = 1;
  }

  public snapCameraBotecoTour(): string {
    this.exitFirstPersonIfActive(true);
    this.activeSnap = 'bar';
    const spots: { label: string; pos: [number, number, number]; target: [number, number, number] }[] = [
      { label: 'SALAO DO BOTECO', pos: [-355, 208, 345], target: [45, 22, -145] },
      { label: 'CAO CARAMELO E PORTA DA RUA', pos: [-95, 58, -150], target: [-235, -34, -365] },
      { label: 'CACA NIQUEL E GATO DE RUA', pos: [175, 76, -108], target: [355, -18, -288] },
      { label: 'MESA DE LITRAO E CADEIRAS', pos: [-185, 78, -92], target: [-372, -26, -268] },
    ];
    const chosen = spots[this.botecoTourIdx % spots.length];
    this.botecoTourIdx++;
    this.snapGoalPos.set(...chosen.pos);
    this.snapGoalTarget.set(...chosen.target);
    this.snapTransition = 1;
    return chosen.label;
  }

  public orbitStepSmooth(deltaYaw: number): void {
    if (this.walkFirstPerson) {
      this.fpYaw += deltaYaw;
      this.applyFirstPersonLook();
      return;
    }
    const baseTarget =
      this.snapTransition > 0.05 ? this.snapGoalTarget.clone() : this.controls.target.clone();
    const basePos =
      this.snapTransition > 0.05 ? this.snapGoalPos.clone() : this.camera.position.clone();
    const offset = basePos.sub(baseTarget);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaYaw);
    this.snapGoalTarget.copy(baseTarget);
    this.snapGoalPos.copy(baseTarget).add(offset);
    this.activeSnap = 'free';
    this.snapTransition = 1;
  }

  public lookOrOrbitByScreenDelta(dxPx: number, dyPx: number): void {
    if (this.walkFirstPerson) {
      this.fpYaw += dxPx * 0.0052;
      this.fpPitch = THREE.MathUtils.clamp(this.fpPitch - dyPx * 0.0046, -0.88, 0.72);
      this.applyFirstPersonLook();
      return;
    }
    this.snapTransition = 0;
    this.activeSnap = 'free';
    const offset = this.camera.position.clone().sub(this.controls.target);
    this.tmpSpherical.setFromVector3(offset);
    this.tmpSpherical.theta -= dxPx * 0.0068;
    this.tmpSpherical.phi = THREE.MathUtils.clamp(
      this.tmpSpherical.phi - dyPx * 0.0056,
      0.12,
      1.48
    );
    this.tmpSpherical.radius = THREE.MathUtils.clamp(this.tmpSpherical.radius, 65, 960);
    offset.setFromSpherical(this.tmpSpherical);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  public zoomByFactor(factor: number): void {
    if (this.walkFirstPerson) {
      this.camera.fov = THREE.MathUtils.clamp(this.camera.fov * factor, 26, 54);
      this.camera.updateProjectionMatrix();
      return;
    }
    this.snapTransition = 0;
    if (this.activeSnap !== 'free') this.activeSnap = 'free';
    const offset = this.camera.position.clone().sub(this.controls.target);
    const curLen = Math.max(1, offset.length());
    const nextLen = THREE.MathUtils.clamp(curLen * factor, 65, 960);
    offset.multiplyScalar(nextLen / curLen);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  public isPointNearTableOrCue(clientX: number, clientY: number, cueBall?: Ball): boolean {
    if (cueBall) {
      const cProj = this.projectTableToScreen(cueBall.x, cueBall.y, cueBall.radius);
      const loc = this.clientToLocal(clientX, clientY);
      if (cProj.visible && Math.hypot(loc.x - cProj.x, loc.y - cProj.y) <= 115) {
        return true;
      }
    }
    const pt = this.screenToTable(clientX, clientY);
    if (!pt) return false;
    return Math.abs(pt[0]) <= 362 && Math.abs(pt[1]) <= 208;
  }

  public panBy(rightDelta: number, forwardDelta: number): void {
    if (this.walkFirstPerson) {
      const fwdX = Math.sin(this.fpYaw);
      const fwdZ = -Math.cos(this.fpYaw);
      const rightX = Math.cos(this.fpYaw);
      const rightZ = Math.sin(this.fpYaw);

      let nx = THREE.MathUtils.clamp(
        this.camera.position.x + rightX * rightDelta + fwdX * forwardDelta,
        -465,
        465
      );
      let nz = THREE.MathUtils.clamp(
        this.camera.position.z + rightZ * rightDelta + fwdZ * forwardDelta,
        -445,
        335
      );

      // Slide cleanly around the solid pool table moldura when walking on foot
      if (Math.abs(nx) < 348 && Math.abs(nz) < 198) {
        const penX = 348 - Math.abs(nx);
        const penZ = 198 - Math.abs(nz);
        if (penX < penZ) {
          nx = nx >= 0 ? 348 : -348;
        } else {
          nz = nz >= 0 ? 198 : -198;
        }
      }

      const moved = Math.hypot(nx - this.camera.position.x, nz - this.camera.position.z);
      if (moved > 0.05) {
        this.walkBobPhase += moved * 0.075;
      }
      this.camera.position.set(nx, 68 + Math.sin(this.walkBobPhase) * 1.6, nz);
      this.applyFirstPersonLook();
      return;
    }

    this.snapTransition = 0;
    this.activeSnap = 'free';
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-5) fwd.set(0, 0, -1);
    fwd.normalize();

    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const move = new THREE.Vector3()
      .addScaledVector(right, rightDelta)
      .addScaledVector(fwd, forwardDelta);

    const nextTx = THREE.MathUtils.clamp(this.controls.target.x + move.x, -460, 460);
    const nextTz = THREE.MathUtils.clamp(this.controls.target.z + move.z, -425, 320);
    const actualDx = nextTx - this.controls.target.x;
    const actualDz = nextTz - this.controls.target.z;

    this.controls.target.x = nextTx;
    this.controls.target.z = nextTz;
    this.camera.position.x += actualDx;
    this.camera.position.z += actualDz;
  }

  public orbitYawBy(deltaYaw: number): void {
    if (this.walkFirstPerson) {
      this.fpYaw += deltaYaw;
      this.applyFirstPersonLook();
      return;
    }
    this.snapTransition = 0;
    this.activeSnap = 'free';
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), deltaYaw);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  public projectTableToScreen(
    tableX: number,
    tableY: number,
    worldY = BASE_BALL_RADIUS * 2.1
  ): { x: number; y: number; visible: boolean } {
    this.projVec.set(tableX, worldY, tableY);
    this.projVec.project(this.camera);
    const visible = this.projVec.z >= -1 && this.projVec.z <= 1;
    const x = (this.projVec.x * 0.5 + 0.5) * this.cachedW;
    const y = (-this.projVec.y * 0.5 + 0.5) * this.cachedH;
    return { x, y, visible };
  }

  public handleResize(): void {
    const appEl = document.getElementById('app');
    const vw = Math.max(200, window.innerWidth);
    const vh = Math.max(200, window.innerHeight);
    this.forcedLandscape = vw < vh;
    if (appEl) {
      appEl.classList.toggle('force-landscape', this.forcedLandscape);
      if (this.forcedLandscape) {
        appEl.style.width = `${vh}px`;
        appEl.style.height = `${vw}px`;
        appEl.style.transform = `translateX(${vw}px) rotate(90deg)`;
      } else {
        appEl.style.width = '';
        appEl.style.height = '';
        appEl.style.transform = '';
      }
    }

    if (this.forcedLandscape) {
      this.cachedLeft = 0;
      this.cachedTop = 0;
      this.cachedW = Math.max(320, this.container.clientWidth || vh);
      this.cachedH = Math.max(200, this.container.clientHeight || vw);
    } else {
      const rect = this.container.getBoundingClientRect();
      this.cachedLeft = rect.left;
      this.cachedTop = rect.top;
      this.cachedW = Math.max(320, this.container.clientWidth || rect.width || vw);
      this.cachedH = Math.max(200, this.container.clientHeight || rect.height || vh);
    }

    const w = this.cachedW;
    const h = this.cachedH;
    const aspect = w / h;

    this.internalH = h < 500 ? 380 : 430;
    this.internalW = Math.max(360, Math.round(this.internalH * aspect));

    this.renderer.setSize(this.internalW, this.internalH, false);
    this.renderTarget.setSize(this.internalW, this.internalH);
    this.postMat.uniforms.uRes.value.set(this.internalW, this.internalH);

    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private async loadGlb(filename: string): Promise<GLTF | null> {
    if (this.gltfCache.has(filename)) return this.gltfCache.get(filename)!;
    try {
      const gltf = await this.gltfLoader.loadAsync(`./assets/models/${filename}?v=2`);
      this.gltfCache.set(filename, gltf);
      return gltf;
    } catch {
      return null;
    }
  }

  private normalizeToFloor(obj: THREE.Object3D, targetHeight: number): THREE.Group {
    const wrapper = new THREE.Group();
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = new THREE.Vector3();
    box.getSize(size);

    const scale = size.y > 0.001 ? targetHeight / size.y : 1;
    obj.scale.multiplyScalar(scale);
    obj.updateMatrixWorld(true);

    const box2 = new THREE.Box3().setFromObject(obj);
    const center2 = new THREE.Vector3();
    box2.getCenter(center2);
    obj.position.x -= center2.x;
    obj.position.z -= center2.z;
    obj.position.y -= box2.min.y;

    wrapper.add(obj);
    return wrapper;
  }

  private poseHumanoidRelaxed(root: THREE.Object3D, holdingBottle = false): {
    head?: THREE.Object3D;
    armL?: THREE.Object3D;
    armR?: THREE.Object3D;
    legL?: THREE.Object3D;
    legR?: THREE.Object3D;
    torso?: THREE.Object3D;
  } {
    let head: THREE.Object3D | undefined;
    let armL: THREE.Object3D | undefined;
    let armR: THREE.Object3D | undefined;
    let foreR: THREE.Object3D | undefined;
    let legL: THREE.Object3D | undefined;
    let legR: THREE.Object3D | undefined;
    let torso: THREE.Object3D | undefined;

    root.traverse((n) => {
      if (n.name === 'Head') head = n;
      else if (n.name === 'UpperArm.L' || n.name === 'UpperArmL') armL = n;
      else if (n.name === 'UpperArm.R' || n.name === 'UpperArmR') armR = n;
      else if (n.name === 'LowerArm.R' || n.name === 'LowerArmR') foreR = n;
      else if (n.name === 'UpperLeg.L' || n.name === 'UpperLegL') legL = n;
      else if (n.name === 'UpperLeg.R' || n.name === 'UpperLegR') legR = n;
      else if (n.name === 'Torso') torso = n;
    });

    root.updateMatrixWorld(true);
    const applyWorldAxisRot = (
      bone: THREE.Object3D | undefined,
      worldAxis: THREE.Vector3,
      angle: number
    ) => {
      if (!bone || !bone.parent) return;
      const pQuat = new THREE.Quaternion();
      bone.parent.getWorldQuaternion(pQuat);
      const localAxis = worldAxis.clone().applyQuaternion(pQuat.invert()).normalize();
      const q = new THREE.Quaternion().setFromAxisAngle(localAxis, angle);
      bone.quaternion.premultiply(q);
      bone.updateMatrixWorld(true);
    };

    applyWorldAxisRot(armL, new THREE.Vector3(0, 0, -1), 1.18);
    applyWorldAxisRot(armR, new THREE.Vector3(0, 0, 1), 1.18);
    if (holdingBottle) {
      applyWorldAxisRot(foreR, new THREE.Vector3(1, 0, 0), -0.85);
    }
    return { head, armL, armR, legL, legR, torso };
  }

  private async loadBotecoGlbAssets(): Promise<void> {
    const FLOOR_Y = -102;

    // 1. CAO CARAMELO (CC0 rigged model)
    const dogGltf = await this.loadGlb('caramelo.glb');
    if (dogGltf) {
      const dogClone = SkeletonUtils.clone(dogGltf.scene);
      dogClone.traverse((child) => {
        const m = child as THREE.Mesh;
        if (m.isMesh && m.material) {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          if (mat.name === 'Main') mat.color.setHex(0xd4812a);
          else if (mat.name === 'Main_Light') mat.color.setHex(0xebb678);
          mat.roughness = 0.9;
          m.material = mat;
        }
      });
      const dogWrap = this.normalizeToFloor(dogClone, 74);
      dogWrap.position.set(-205, FLOOR_Y, -326);
      dogWrap.rotation.y = 0.52;
      this.envPropsGroup.add(dogWrap);

      if (dogGltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(dogClone);
        const idleClip =
          dogGltf.animations.find((a) => a.name.includes('Idle_2')) ?? dogGltf.animations[0];
        const jumpClip = dogGltf.animations.find((a) => a.name.includes('Gallop_Jump'));
        this.carameloIdleAction = mixer.clipAction(idleClip);
        this.carameloIdleAction.play();
        if (jumpClip) {
          this.carameloJumpAction = mixer.clipAction(jumpClip);
          this.carameloJumpAction.setLoop(THREE.LoopOnce, 1);
        }
        this.mixers.push(mixer);
      }
    }

    // 2. GATO DE RUA atop stacked red crates
    const [crateGltf, catGltf] = await Promise.all([
      this.loadGlb('crate.glb'),
      this.loadGlb('street_cat.glb'),
    ]);

    let crateTopY = FLOOR_Y;
    if (crateGltf) {
      for (let i = 0; i < 2; i++) {
        const cObj = crateGltf.scene.clone(true);
        cObj.traverse((ch) => {
          const m = ch as THREE.Mesh;
          if (m.isMesh && m.material) {
            const mat = (m.material as THREE.MeshStandardMaterial).clone();
            mat.color.setHex(0x8c241b);
            m.material = mat;
          }
        });
        const cWrap = this.normalizeToFloor(cObj, 44);
        cWrap.position.set(295, FLOOR_Y + i * 43, -248);
        cWrap.rotation.y = 0.22 * i;
        this.envPropsGroup.add(cWrap);
      }
      crateTopY = FLOOR_Y + 86;
    }

    if (catGltf) {
      const catClone = SkeletonUtils.clone(catGltf.scene);
      catClone.traverse((ch) => {
        const m = ch as THREE.Mesh;
        if (m.isMesh && m.material) {
          const mat = (m.material as THREE.MeshStandardMaterial).clone();
          if (mat.name.includes('Eye')) {
            m.material = new THREE.MeshBasicMaterial({ color: 0xa3e635 });
          } else {
            mat.color.setHex(mat.name === 'Main_Light' ? 0x3f3f46 : 0x18181b);
            m.material = mat;
          }
        }
      });
      const catWrap = this.normalizeToFloor(catClone, 38);
      catWrap.position.set(295, crateTopY, -246);
      catWrap.rotation.y = -0.55;
      this.envPropsGroup.add(catWrap);

      if (catGltf.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(catClone);
        const clip =
          catGltf.animations.find((a) => a.name.includes('Idle_2_HeadLow')) ??
          catGltf.animations[0];
        mixer.clipAction(clip).play();
        this.mixers.push(mixer);
      }
    }

    // 3. ALL 28 BOTECO & CLOVERPIT-STYLE CC0 PROPS!
    const [
      tableGltf,
      chairGltf,
      stoolGltf,
      barrelGltf,
      trashGltf,
      tvGltf,
      lampGltf,
      slotGltf,
      fanGltf,
      shelfGltf,
      regGltf,
      cablesGltf,
      awningGltf,
      litraoGltf,
      copoGltf,
      canCrushedGltf,
      canFreshGltf,
      cachacaGltf,
      skullTokenGltf,
      coinsGltf,
      candleGltf,
      skullGltf,
    ] = await Promise.all([
      this.loadGlb('bar_table.glb'),
      this.loadGlb('chair.glb'),
      this.loadGlb('stool.glb'),
      this.loadGlb('barrel.glb'),
      this.loadGlb('trashcan.glb'),
      this.loadGlb('tv_tubo.glb'),
      this.loadGlb('street_light.glb'),
      this.loadGlb('caca_niquel.glb'),
      this.loadGlb('ventilador_teto.glb'),
      this.loadGlb('bar_shelf.glb'),
      this.loadGlb('caixa_registradora.glb'),
      this.loadGlb('cabos_parede.glb'),
      this.loadGlb('toldo_bar.glb'),
      this.loadGlb('litrao.glb'),
      this.loadGlb('copo_americano.glb'),
      this.loadGlb('lata_amassada.glb'),
      this.loadGlb('latinha.glb'),
      this.loadGlb('garrafa_cachaca.glb'),
      this.loadGlb('ficha_caveira.glb'),
      this.loadGlb('coin_pile.glb'),
      this.loadGlb('candle.glb'),
      this.loadGlb('skull.glb'),
    ]);

    const tintYellowBarPlastic = (root: THREE.Object3D) => {
      root.traverse((ch) => {
        const m = ch as THREE.Mesh;
        if (m.isMesh) {
          m.material = new THREE.MeshLambertMaterial({ color: 0xd98a0b });
        }
      });
    };

    if (tableGltf) {
      const tObj = tableGltf.scene.clone(true);
      tintYellowBarPlastic(tObj);
      const tWrap = this.normalizeToFloor(tObj, 76);
      tWrap.position.set(-372, FLOOR_Y, -268);
      this.envPropsGroup.add(tWrap);

      // Put a Litrao + Copo Americano right on the yellow bar table!
      if (litraoGltf) {
        const lWrap = this.normalizeToFloor(litraoGltf.scene.clone(true), 24);
        lWrap.position.set(-365, FLOOR_Y + 76, -265);
        this.envPropsGroup.add(lWrap);
      }
      if (copoGltf) {
        const gWrap = this.normalizeToFloor(copoGltf.scene.clone(true), 11);
        gWrap.position.set(-381, FLOOR_Y + 76, -259);
        this.envPropsGroup.add(gWrap);
      }
      if (canFreshGltf) {
        const cfWrap = this.normalizeToFloor(canFreshGltf.scene.clone(true), 12);
        cfWrap.position.set(-373, FLOOR_Y + 76, -277);
        this.envPropsGroup.add(cfWrap);
      }
    }

    if (chairGltf) {
      for (const [cx, cz, ry] of [
        [-422, -268, 1.3],
        [-325, -298, -0.5],
      ] as [number, number, number][]) {
        const chObj = chairGltf.scene.clone(true);
        tintYellowBarPlastic(chObj);
        const chWrap = this.normalizeToFloor(chObj, 82);
        chWrap.position.set(cx, FLOOR_Y, cz);
        chWrap.rotation.y = ry;
        this.envPropsGroup.add(chWrap);
      }
    }

    // Clandestine Boteco Slot Machine ("Maquininha Caca-Niquel" CloverPit nod!)
    if (slotGltf) {
      const slWrap = this.normalizeToFloor(slotGltf.scene.clone(true), 138);
      slWrap.position.set(405, FLOOR_Y, -332);
      slWrap.rotation.y = -0.38;
      this.envPropsGroup.add(slWrap);

      this.slotMachineLight = new THREE.PointLight(0xeab308, 1.6, 220, 0);
      this.slotMachineLight.position.set(390, -10, -302);
      this.envPropsGroup.add(this.slotMachineLight);
    }

    if (shelfGltf) {
      const shWrap = this.normalizeToFloor(shelfGltf.scene.clone(true), 145);
      shWrap.position.set(45, FLOOR_Y, -368);
      this.backWallGroup.add(shWrap);
      if (regGltf) {
        const rgWrap = this.normalizeToFloor(regGltf.scene.clone(true), 32);
        rgWrap.position.set(48, FLOOR_Y + 74, -362);
        this.backWallGroup.add(rgWrap);
      }
      if (cachacaGltf) {
        const caWrap = this.normalizeToFloor(cachacaGltf.scene.clone(true), 23);
        caWrap.position.set(16, FLOOR_Y + 74, -362);
        this.backWallGroup.add(caWrap);
      }
    }

    if (fanGltf) {
      const fanWrap = this.normalizeToFloor(fanGltf.scene.clone(true), 26);
      fanWrap.position.set(-165, 245, -140);
      this.scene.add(fanWrap);
      this.ceilingFanProp = fanWrap;
    }

    if (cablesGltf) {
      const cbWrap = this.normalizeToFloor(cablesGltf.scene.clone(true), 55);
      cbWrap.position.set(215, 130, -376);
      this.backWallGroup.add(cbWrap);
    }

    if (awningGltf) {
      const awWrap = this.normalizeToFloor(awningGltf.scene.clone(true), 46);
      awWrap.scale.x = 2.2;
      awWrap.position.set(-290, 145, -405);
      this.backWallGroup.add(awWrap);
    }

    if (canCrushedGltf) {
      for (const [lx, lz] of [
        [-130, -265],
        [185, -245],
      ]) {
        const cWrap = this.normalizeToFloor(canCrushedGltf.scene.clone(true), 9);
        cWrap.position.set(lx, FLOOR_Y, lz);
        cWrap.rotation.y = lx;
        this.envPropsGroup.add(cWrap);
      }
    }

    if (stoolGltf) {
      for (const [sx, sz] of [
        [382, -135],
        [395, -68],
      ]) {
        const sWrap = this.normalizeToFloor(stoolGltf.scene.clone(true), 64);
        sWrap.position.set(sx, FLOOR_Y, sz);
        this.envPropsGroup.add(sWrap);
      }
    }

    if (barrelGltf) {
      const bWrap = this.normalizeToFloor(barrelGltf.scene.clone(true), 82);
      bWrap.position.set(365, FLOOR_Y, -268);
      this.envPropsGroup.add(bWrap);
    }

    if (trashGltf) {
      const trWrap = this.normalizeToFloor(trashGltf.scene.clone(true), 58);
      trWrap.position.set(-165, FLOOR_Y + 6, -420);
      this.envPropsGroup.add(trWrap);
    }

    if (tvGltf) {
      const tvWrap = this.normalizeToFloor(tvGltf.scene.clone(true), 46);
      tvWrap.position.set(305, 86, -365);
      tvWrap.rotation.y = -0.45;
      this.backWallGroup.add(tvWrap);
    }

    if (lampGltf) {
      const lWrap = this.normalizeToFloor(lampGltf.scene.clone(true), 265);
      lWrap.position.set(-180, FLOOR_Y + 6, -480);
      lWrap.rotation.y = Math.PI * 0.5;
      this.envPropsGroup.add(lWrap);
    }

    // Diegetic Rail Props: Coin Pile (scales with player $) + Blood Candle + Tiny Skull on corners!
    if (coinsGltf) {
      const cpWrap = this.normalizeToFloor(coinsGltf.scene.clone(true), 13);
      cpWrap.position.set(266, 12.2, 171);
      this.railDecorGroup.add(cpWrap);
      this.railCoinsProp = cpWrap;
    }
    if (candleGltf) {
      const cdWrap = this.normalizeToFloor(candleGltf.scene.clone(true), 19);
      cdWrap.position.set(-264, 12.2, -170);
      this.railDecorGroup.add(cdWrap);
    }
    if (skullGltf) {
      const skWrap = this.normalizeToFloor(skullGltf.scene.clone(true), 14);
      skWrap.position.set(268, 12.2, -171);
      skWrap.rotation.y = -0.4;
      this.railDecorGroup.add(skWrap);
    }
    if (skullTokenGltf) {
      const stWrap = this.normalizeToFloor(skullTokenGltf.scene.clone(true), 7.5);
      stWrap.position.set(248, 12.2, 172);
      this.railDecorGroup.add(stWrap);
    }

    // 4. TRANSEUNTES BEBADOS outside on the sidewalk
    const [casualGltf, workerGltf] = await Promise.all([
      this.loadGlb('rival_casual.glb'),
      this.loadGlb('rival_worker.glb'),
    ]);

    this.drunkWalkers = [];
    const passerSources = [casualGltf, workerGltf];
    for (let d = 0; d < 2; d++) {
      const src = passerSources[d];
      if (!src) continue;
      const hClone = SkeletonUtils.clone(src.scene);
      const bones = this.poseHumanoidRelaxed(hClone, true);
      const hWrap = this.normalizeToFloor(hClone, 165);
      const spd = d === 0 ? 32 : -26;
      hWrap.position.set(-420 + d * 190, FLOOR_Y + 8, -455 - d * 34);
      hWrap.rotation.y = spd > 0 ? Math.PI / 2 : -Math.PI / 2;
      this.envPropsGroup.add(hWrap);
      this.drunkWalkers.push({
        root: hWrap,
        speed: spd,
        phase: d * 2.4,
        legL: bones.legL,
        legR: bones.legR,
        armL: bones.armL,
        armR: bones.armR,
        torso: bones.torso,
      });
    }

    await this.loadGlb('rival_suit.glb');
    if (this.lastKnownOpponent) {
      this.rebuildOpponent(this.lastKnownOpponent);
    }
  }

  private makeAzulejoTexture(): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#242923';
    ctx.fillRect(0, 0, 128, 60);
    ctx.fillStyle = '#7e8675';
    ctx.fillRect(0, 60, 128, 68);

    ctx.strokeStyle = '#3f453b';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 128; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 60);
      ctx.lineTo(x, 128);
      ctx.stroke();
    }
    for (let y = 60; y <= 128; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(128, y);
      ctx.stroke();
    }
    for (let i = 0; i < 350; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(15,12,8,0.22)' : 'rgba(180,160,110,0.08)';
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 3, 3);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(7, 1);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }

  private makeBotecoSignTexture(): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 64;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#d6c7a1';
    ctx.fillRect(0, 0, 128, 64);
    ctx.strokeStyle = '#7f1d1d';
    ctx.lineWidth = 4;
    ctx.strokeRect(3, 3, 122, 58);
    ctx.fillStyle = '#1c1917';
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FIADO SO', 64, 26);
    ctx.fillStyle = '#991b1b';
    ctx.fillText('AMANHA', 64, 48);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }

  private buildRoomAndLamp(): void {
    const floorGeo = new THREE.PlaneGeometry(2000, 1600, 8, 8);
    const floorMat = new THREE.MeshLambertMaterial({ color: 0x161815 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -102;
    this.scene.add(floor);

    const azulejoMat = new THREE.MeshLambertMaterial({ map: this.makeAzulejoTexture() });
    const rightBackWall = new THREE.Mesh(new THREE.BoxGeometry(760, 420, 20), azulejoMat);
    rightBackWall.position.set(230, 108, -390);
    this.backWallGroup.add(rightBackWall);

    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(92, 46),
      new THREE.MeshLambertMaterial({ map: this.makeBotecoSignTexture() })
    );
    signMesh.position.set(145, 92, -376);
    signMesh.rotation.z = -0.06;
    this.backWallGroup.add(signMesh);

    const tvShelf = new THREE.Mesh(
      new THREE.BoxGeometry(76, 8, 56),
      new THREE.MeshLambertMaterial({ color: 0x3d2314 })
    );
    tvShelf.position.set(305, 82, -365);
    this.backWallGroup.add(tvShelf);

    this.tvLight = new THREE.PointLight(0x38bdf8, 1.8, 280, 0);
    this.tvLight.position.set(295, 110, -340);
    this.backWallGroup.add(this.tvLight);

    const shutterMat = new THREE.MeshLambertMaterial({ color: 0x333b37 });
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(290, 150, 14), shutterMat);
    shutter.position.set(-290, 225, -388);
    this.backWallGroup.add(shutter);

    const streetGlow = new THREE.PointLight(0xf59e0b, 5.2, 760, 0);
    streetGlow.position.set(-265, 165, -460);
    this.scene.add(streetGlow);

    const sidewalk = new THREE.Mesh(
      new THREE.BoxGeometry(580, 12, 240),
      new THREE.MeshLambertMaterial({ color: 0x232623 })
    );
    sidewalk.position.set(-295, -96, -490);
    this.scene.add(sidewalk);

    // Warm light pool glowing on the floor directly beneath & around the sinuca table!
    const underPoolCv = document.createElement('canvas');
    underPoolCv.width = 128;
    underPoolCv.height = 128;
    const uCtx = underPoolCv.getContext('2d')!;
    const grad = uCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
    grad.addColorStop(0, 'rgba(255, 196, 112, 0.34)');
    grad.addColorStop(0.55, 'rgba(245, 158, 66, 0.14)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    uCtx.fillStyle = grad;
    uCtx.fillRect(0, 0, 128, 128);
    const underPoolTex = new THREE.CanvasTexture(underPoolCv);
    underPoolTex.colorSpace = THREE.SRGBColorSpace;
    const underPoolMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(860, 520),
      new THREE.MeshBasicMaterial({
        map: underPoolTex,
        transparent: true,
        depthWrite: false,
      })
    );
    underPoolMesh.rotation.x = -Math.PI / 2;
    underPoolMesh.position.set(0, -101.4, 0);
    this.scene.add(underPoolMesh);

    // Wide double-dome enameled boteco billiard luminaire (mounted in luminaireGroup so it lifts/moves away whenever obstructing camera!)
    const ironMat = new THREE.MeshBasicMaterial({
      color: 0x161816,
      transparent: true,
      opacity: 1,
    });
    const brassBarMat = new THREE.MeshLambertMaterial({
      color: 0x8c6d32,
      transparent: true,
      opacity: 1,
    });
    const shadeMat = new THREE.MeshLambertMaterial({
      color: 0x1b432c,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 1,
    });
    this.luminaireMats = [ironMat, brassBarMat, shadeMat, this.lampBulbMat];

    const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 310, 6), brassBarMat);
    crossBar.rotation.z = Math.PI / 2;
    crossBar.position.set(0, 392, 0);
    this.luminaireGroup.add(crossBar);

    for (const lx of [-145, 145]) {
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 140, 5), ironMat);
      cord.position.set(lx, 458, 0);
      this.luminaireGroup.add(cord);

      const shade = new THREE.Mesh(new THREE.ConeGeometry(66, 30, 10, 1, true), shadeMat);
      shade.position.set(lx, 376, 0);
      this.luminaireGroup.add(shade);

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(11, 7, 6), this.lampBulbMat);
      bulb.position.set(lx, 364, 0);
      this.luminaireGroup.add(bulb);
    }
  }

  private buildInteractiveChalkMesh(): void {
    // Classic Master-style billiard chalk cube on the front-left corner of the wooden moldura!
    const wrapperMat = new THREE.MeshLambertMaterial({ color: 0xd4af37 });
    const wrapper = new THREE.Mesh(new THREE.BoxGeometry(10.5, 6.2, 10.5), wrapperMat);
    wrapper.position.y = 3.1;

    this.chalkTopMat = new THREE.MeshLambertMaterial({ color: 0x2563eb });
    const chalkBlock = new THREE.Mesh(new THREE.BoxGeometry(9.8, 3.6, 9.8), this.chalkTopMat);
    chalkBlock.position.y = 7.0;

    // Worn dark concave dimple where cue tips have twisted into the chalk
    const dimple = new THREE.Mesh(
      new THREE.CylinderGeometry(3.1, 2.0, 1.2, 8),
      new THREE.MeshBasicMaterial({ color: 0x172554 })
    );
    dimple.position.y = 8.4;

    // Subtle pulsing chalk-dust ring on the rail corner inviting clicks!
    this.chalkHaloMesh = new THREE.Mesh(
      new THREE.RingGeometry(8.2, 11.2, 14),
      new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.6,
      })
    );
    this.chalkHaloMesh.rotation.x = -Math.PI / 2;
    this.chalkHaloMesh.position.y = 0.35;

    this.interactiveChalkGroup.add(this.chalkHaloMesh, wrapper, chalkBlock, dimple);
    this.interactiveChalkGroup.position.copy(this.chalkHomePos);
  }

  public isInteractiveChalkAtScreen(clientX: number, clientY: number): boolean {
    const loc = this.clientToLocal(clientX, clientY);
    this.projVec.copy(this.interactiveChalkGroup.position);
    this.projVec.y += 4.5;
    this.projVec.project(this.camera);
    if (this.projVec.z < -1 || this.projVec.z > 1) return false;
    const sx = (this.projVec.x * 0.5 + 0.5) * this.cachedW;
    const sy = (-this.projVec.y * 0.5 + 0.5) * this.cachedH;
    return Math.hypot(loc.x - sx, loc.y - sy) <= 28;
  }

  public triggerInteractiveChalk(): { x: number; y: number } {
    this.chalkAnimTimer = 0.88;
    this.chalkDustSpawned = false;
    this.chalkSheenTimer = 4.5;
    this.spawnBurst(this.chalkHomePos.x, this.chalkHomePos.z, '#60a5fa', 10);
    return { x: this.chalkHomePos.x, y: this.chalkHomePos.z };
  }

  private buildCueAndAim(): void {
    const stickGeo = new THREE.CylinderGeometry(1.6, 3.8, 196, 7);
    stickGeo.rotateZ(-Math.PI / 2);
    stickGeo.translate(-101, 0, 0);
    this.cueStickMesh = new THREE.Mesh(
      stickGeo,
      new THREE.MeshLambertMaterial({ color: 0x9c6b3b })
    );

    const tipGeo = new THREE.CylinderGeometry(1.65, 1.65, 6, 7);
    tipGeo.rotateZ(-Math.PI / 2);
    tipGeo.translate(-3, 0, 0);
    this.cueTipMesh = new THREE.Mesh(
      tipGeo,
      new THREE.MeshBasicMaterial({ color: 0x3b82f6 })
    );

    this.cueGroup.add(this.cueStickMesh);
    this.cueGroup.add(this.cueTipMesh);

    // Angry Birds-style Slingshot Elastic Tension Bands flanking the cue ball -> pulled cue stick!
    this.slingshotBandMat = new THREE.LineBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.9,
    });
    this.slingshotBandL = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      this.slingshotBandMat
    );
    this.slingshotBandR = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      this.slingshotBandMat
    );
    this.slingshotBandL.visible = false;
    this.slingshotBandR.visible = false;
    this.aimGroup.add(this.slingshotBandL, this.slingshotBandR);

    // Multi-segment curved aim trajectory line (supports Swerve / Masse preview!)
    this.aimLineMat = new THREE.LineBasicMaterial({ color: 0xfde047 });
    const aimPositions = new Float32Array(MAX_AIM_VERTS * 3);
    const aimGeo = new THREE.BufferGeometry();
    aimGeo.setAttribute('position', new THREE.BufferAttribute(aimPositions, 3));
    this.aimLine = new THREE.Line(aimGeo, this.aimLineMat);

    // Object ball post-impact line (white)
    const targetGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    this.targetLine = new THREE.Line(
      targetGeo,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
    );

    // Cue ball post-impact deflection + follow/draw vector line (cyan, or red on scratch risk!)
    const deflectGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    this.cueDeflectMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.82,
    });
    this.cueDeflectLine = new THREE.Line(deflectGeo, this.cueDeflectMat);

    this.ghostRing = new THREE.Mesh(
      new THREE.RingGeometry(BASE_BALL_RADIUS * 0.72, BASE_BALL_RADIUS * 1.02, 14),
      new THREE.MeshBasicMaterial({ color: 0xfde047, side: THREE.DoubleSide })
    );
    this.ghostRing.rotation.x = -Math.PI / 2;

    this.ballInHandRing = new THREE.Mesh(
      new THREE.RingGeometry(BASE_BALL_RADIUS * 1.35, BASE_BALL_RADIUS * 1.72, 18),
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.ballInHandRing.rotation.x = -Math.PI / 2;
    this.ballInHandRing.visible = false;
    this.scene.add(this.ballInHandRing);

    this.aimGroup.add(this.aimLine);
    this.aimGroup.add(this.targetLine);
    this.aimGroup.add(this.cueDeflectLine);
    this.aimGroup.add(this.ghostRing);
  }

  private makeFeltTexture(hexColor: string, stencilText = 'BAR DO RATO'): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = 512;
    cv.height = 256;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = hexColor;
    ctx.fillRect(0, 0, 512, 256);

    // Pixel cloth weave noise
    for (let i = 0; i < 4200; i++) {
      const x = Math.floor(Math.random() * 512);
      const y = Math.floor(Math.random() * 256);
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(255,235,190,0.05)';
      ctx.fillRect(x, y, 2, 2);
    }

    // Head-string / Baulk chalk line ("Linha da Cozinha") + D semicircle + Foot spot
    ctx.strokeStyle = 'rgba(235, 230, 210, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(124, 14);
    ctx.lineTo(124, 242);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(124, 128, 42, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();

    // Faded Brazilian boteco stencil logo painted in the middle of the worn felt
    ctx.save();
    ctx.fillStyle = 'rgba(240, 225, 185, 0.11)';
    ctx.strokeStyle = 'rgba(240, 225, 185, 0.13)';
    ctx.lineWidth = 2;
    ctx.strokeRect(190, 96, 132, 64);
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stencilText, 256, 128);
    ctx.restore();

    // Foot spot cross
    ctx.fillStyle = 'rgba(240,235,220,0.32)';
    ctx.beginPath();
    ctx.arc(374, 128, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Scattered blue chalk scuffs and dark beer rings on the felt
    for (let c = 0; c < 14; c++) {
      ctx.fillStyle = 'rgba(59, 130, 246, 0.16)';
      ctx.fillRect(80 + Math.random() * 340, 30 + Math.random() * 196, 5, 3);
    }
    for (let s = 0; s < 4; s++) {
      ctx.strokeStyle = 'rgba(12, 10, 6, 0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(90 + Math.random() * 320, 40 + Math.random() * 175, 18, 0, Math.PI * 2);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }

  private resolveFeltColor(theme: FeltThemeId, tableDefault: string): string {
    if (theme === 'verde_raiz') return '#1d4d30';
    if (theme === 'azul_br') return '#153e5c';
    if (theme === 'vinho_cabare') return '#4c1824';
    if (theme === 'cinza_concreto') return '#2d3330';
    return tableDefault;
  }

  private resolveCueWrapColor(wrap: CueWrapId, cueDefault: string): string {
    if (wrap === 'fita_isolante') return '#1f2937';
    if (wrap === 'bambu') return '#ca8a04';
    if (wrap === 'ouro_velho') return '#b45309';
    return cueDefault;
  }

  private resolveChalkColor(chalk: ChalkTintId, tipDefault: string): string {
    if (chalk === 'azul') return '#3b82f6';
    if (chalk === 'verde') return '#22c55e';
    if (chalk === 'sangue') return '#dc2626';
    if (chalk === 'roxo') return '#a855f7';
    return tipDefault;
  }

  private makeBallTexture(
    ball: Ball,
    cueBallStyle: CueBallStyleId = this.currentCueBallStyle
  ): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 64;
    const ctx = cv.getContext('2d')!;

    if (ball.owner === 'cue') {
      ctx.fillStyle = '#efe6d5';
      ctx.fillRect(0, 0, 128, 64);
      if (cueBallStyle === 'star') {
        ctx.fillStyle = '#b91c1c';
        for (const cx of [32, 96]) {
          ctx.beginPath();
          for (let p = 0; p < 10; p++) {
            const r = p % 2 === 0 ? 11 : 4.8;
            const a = (p * Math.PI) / 5 - Math.PI / 2;
            const px = cx + Math.cos(a) * r;
            const py = 32 + Math.sin(a) * r;
            if (p === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        }
      } else if (cueBallStyle === 'skull') {
        for (const cx of [32, 96]) {
          ctx.fillStyle = '#18181b';
          ctx.beginPath();
          ctx.arc(cx, 29, 9.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(cx - 5.5, 35, 11, 6);
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(cx - 5, 27, 3.2, 3.2);
          ctx.fillRect(cx + 1.8, 27, 3.2, 3.2);
        }
      } else {
        ctx.fillStyle = '#b91c1c';
        for (const [fx, fy] of [
          [32, 32],
          [96, 32],
          [64, 14],
          [64, 50],
        ]) {
          ctx.beginPath();
          ctx.arc(fx, fy, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (ball.owner === 'eight') {
      ctx.fillStyle = '#121214';
      ctx.fillRect(0, 0, 128, 64);
      ctx.fillStyle = '#f5e9d3';
      ctx.beginPath();
      ctx.arc(64, 32, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#dc2626';
      ctx.font = 'bold 19px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('8', 64, 33);
    } else {
      const mDef = BALL_MUTATIONS[ball.mutation];
      const isPlayer = ball.owner === 'player';

      if (isPlayer) {
        const baseColor = ball.mutation === 'classic' ? '#c2412d' : mDef.colorTint;
        ctx.fillStyle = baseColor;
        ctx.fillRect(0, 0, 128, 64);
        // Warm ivory/gold pole caps so Player solids never look like cold Enemy stripes!
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(0, 0, 128, 5);
        ctx.fillRect(0, 59, 128, 5);
      } else {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(0, 0, 128, 64);
        ctx.fillStyle = ball.mutation === 'classic' ? '#312e81' : mDef.colorTint;
        ctx.fillRect(0, 16, 128, 32);
      }

      if (ball.mutation === 'explosive') {
        ctx.fillStyle = '#facc15';
        for (let x = 0; x < 128; x += 16) {
          ctx.fillRect(x, 5, 8, 5);
          ctx.fillRect(x + 8, 54, 8, 5);
        }
      }

      ctx.fillStyle = isPlayer ? '#fef3c7' : '#0f172a';
      ctx.beginPath();
      ctx.arc(64, 32, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isPlayer ? '#1c1917' : '#f8fafc';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = mDef.shortTag || String(ball.num);
      ctx.fillText(label, 64, 33);
    }

    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (let i = 0; i < 55; i++) {
      ctx.fillRect(Math.random() * 128, Math.random() * 64, 2, 2);
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }

  public rebuildTable(state: RunState): void {
    this.clearGroup(this.tableGroup);
    this.clearGroup(this.pocketGroup);
    this.clearGroup(this.surfaceGroup);
    this.clearGroup(this.livesGroup);
    this.pocketLockMeshes.clear();
    this.pocketBoardMeshes.clear();
    this.pocketSpecialRims = [];
    this.currentCueBallStyle = state.cosmetics.cueBallStyle;

    const table: TableDef = state.tableDef;
    const poly = table.polygon;

    const shape = new THREE.Shape();
    shape.moveTo(poly[0][0], -poly[0][1]);
    for (let i = 1; i < poly.length; i++) {
      shape.lineTo(poly[i][0], -poly[i][1]);
    }
    shape.closePath();

    const feltGeo = new THREE.ExtrudeGeometry(shape, { depth: 18, bevelEnabled: false });
    feltGeo.rotateX(-Math.PI / 2);
    feltGeo.translate(0, -18, 0);

    // Normalize top-surface UVs cleanly across [-325..325] x [-168..168] so felt stencil & chalk line map 1:1!
    const posAttr = feltGeo.attributes.position as THREE.BufferAttribute;
    const uvAttr = feltGeo.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < posAttr.count; k++) {
      const vx = posAttr.getX(k);
      const vz = posAttr.getZ(k);
      uvAttr.setXY(k, (vx + 325) / 650, 1 - (vz + 168) / 336);
    }
    uvAttr.needsUpdate = true;

    const feltHex = this.resolveFeltColor(state.cosmetics.feltTheme, table.feltColor);
    const feltMat = new THREE.MeshLambertMaterial({
      map: this.makeFeltTexture(feltHex, table.stencilText),
    });
    this.tableGroup.add(new THREE.Mesh(feltGeo, feltMat));

    const woodMat = new THREE.MeshLambertMaterial({ color: table.woodColor });
    const darkBaseMat = new THREE.MeshLambertMaterial({ color: 0x120d0a });
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(535, 46, 248), woodMat);
    cabinet.position.set(0, -40, 0);
    this.tableGroup.add(cabinet);

    for (const [lx, lz] of [
      [-235, -102],
      [235, -102],
      [-235, 102],
      [235, 102],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(17, 12.5, 52, 8), woodMat);
      leg.position.set(lx, -78, lz);
      this.tableGroup.add(leg);
    }

    let signedArea = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      signedArea += a[0] * b[1] - b[0] * a[1];
    }
    const wind = signedArea >= 0 ? 1 : -1;
    const diamondMat = new THREE.MeshBasicMaterial({ color: 0xd6b87c });
    const railChalkHex = this.resolveChalkColor(state.cosmetics.chalkTint, '#2563eb');
    if (this.chalkTopMat) {
      this.chalkTopMat.color.set(railChalkHex);
    }

    // All pockets carve open jaws out of the cushions & wooden moldura so holes start IN the moldura!
    const allPocketCuts = state.pockets.map((pk) => ({
      x: pk.x,
      y: pk.y,
      radius: pk.radius,
      closed: false,
    }));

    const railThick = 26;
    let bestFrontLeftScore = -1e9;

    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      const txU = dx / len;
      const tyU = dy / len;
      const ang = Math.atan2(dy, dx);

      const outX = (dy / len) * wind;
      const outY = (-dx / len) * wind;

      // Solid sub-Box apron beneath the rail so the outer frame has continuous structural depth
      const underApron = new THREE.Mesh(
        new THREE.BoxGeometry(len + 24, 16, railThick + 2),
        darkBaseMat
      );
      underApron.position.set(
        (a[0] + b[0]) / 2 + outX * (railThick * 0.52),
        -10,
        (a[1] + b[1]) / 2 + outY * (railThick * 0.52)
      );
      underApron.rotation.y = -ang;
      this.tableGroup.add(underApron);

      const railKind = table.railKinds?.[i] ?? 'normal';
      const trimColor =
        railKind === 'rubber' ? 0xea580c : railKind === 'spikes' ? 0x991b1b : 0x143322;
      const cushionMat = new THREE.MeshLambertMaterial({ color: trimColor });

      // Carve rail & cushion segments cleanly around every frame pocket!
      const spans = computeRailSolidSpans(a, b, allPocketCuts, 1.24);
      for (const [s0, s1] of spans) {
        const spanLen = s1 - s0;
        if (spanLen < 4) continue;
        const sMid = (s0 + s1) * 0.5;
        const midX = a[0] + txU * sMid;
        const midY = a[1] + tyU * sMid;

        const railMesh = new THREE.Mesh(
          new THREE.BoxGeometry(spanLen, 28, railThick),
          woodMat
        );
        railMesh.position.set(
          midX + outX * (railThick * 0.52),
          -2,
          midY + outY * (railThick * 0.52)
        );
        railMesh.rotation.y = -ang;
        this.tableGroup.add(railMesh);

        // Pick a prominent front-left corner spot on a solid wooden moldura segment (clear of #fine-wheel!) for the Interactive Chalk!
        if (spanLen >= 58) {
          for (const endS of [s0 + 34, s1 - 34]) {
            const candX = a[0] + txU * endS + outX * (railThick * 0.52);
            const candY = a[1] + tyU * endS + outY * (railThick * 0.52);
            const cornerScore = candY * 1.45 - candX;
            if (cornerScore > bestFrontLeftScore) {
              bestFrontLeftScore = cornerScore;
              this.chalkHomePos.set(candX, 12.2, candY);
            }
          }
        }

        // Inlaid brass diamond bank-shot sights along solid rail spans
        const sightCount = Math.max(1, Math.round(spanLen / 92));
        for (let d = 1; d <= sightCount; d++) {
          const sPos = s0 + (spanLen * d) / (sightCount + 1);
          const sx = a[0] + txU * sPos + outX * (railThick * 0.54);
          const sy = a[1] + tyU * sPos + outY * (railThick * 0.54);
          const sight = new THREE.Mesh(new THREE.OctahedronGeometry(2.3, 0), diamondMat);
          sight.scale.set(1, 0.35, 1);
          sight.position.set(sx, 12.3, sy);
          this.tableGroup.add(sight);
        }

        const cushion = new THREE.Mesh(
          new THREE.BoxGeometry(Math.max(3, spanLen - 2), 11.5, 5.5),
          cushionMat
        );
        cushion.position.set(midX + outX * 2.2, 5.6, midY + outY * 2.2);
        cushion.rotation.y = -ang;
        this.tableGroup.add(cushion);

        if (railKind === 'spikes') {
          const spikeCount = Math.max(2, Math.floor(spanLen / 28));
          const spikeMat = new THREE.MeshLambertMaterial({ color: 0xd1d5db });
          for (let s = 1; s < spikeCount; s++) {
            const sPos = s0 + (spanLen * s) / spikeCount;
            const sp = new THREE.Mesh(new THREE.ConeGeometry(3.0, 9.5, 4), spikeMat);
            sp.rotation.z = Math.PI / 2;
            sp.rotation.y = -ang + Math.PI / 2;
            sp.position.set(
              a[0] + txU * sPos - outX * 2.5,
              6,
              a[1] + tyU * sPos - outY * 2.5
            );
            this.tableGroup.add(sp);
          }
        }
      }
    }

    if (this.chalkAnimTimer <= 0) {
      this.interactiveChalkGroup.position.copy(this.chalkHomePos);
      this.interactiveChalkGroup.rotation.set(0, 0.35, 0);
    }

    for (const pin of table.pins) {
      const pinMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(pin.radius, pin.radius * 1.08, 24, 8),
        new THREE.MeshLambertMaterial({ color: pin.spikes ? 0x7f1d1d : 0x475569 })
      );
      pinMesh.position.set(pin.x, 10, pin.y);
      this.tableGroup.add(pinMesh);

      if (pin.spikes) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(pin.radius + 1.5, 2.2, 4, 8),
          new THREE.MeshBasicMaterial({ color: 0xef4444 })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.set(pin.x, 9, pin.y);
        this.tableGroup.add(ring);
      }
    }

    this.rebuildSurfaces(state.surfaces);
    this.rebuildPockets(state.pockets, poly, wind);
    this.rebuildDiegeticLives(state);
    this.computeTableTrickSlots(poly, wind, allPocketCuts);
    this.clearAllTrickProps();
    this.syncTrickProps(state.playerItems, state.enemyItems, true);
    this.rebuildOpponent(state.opponent);
    this.syncBalls(state.balls, true);
  }

  private computeTableTrickSlots(
    poly: [number, number][],
    wind: number,
    allPocketCuts: { x: number; y: number; radius: number; closed: boolean }[]
  ): void {
    const railThick = 26;
    const frontCands: THREE.Vector3[] = [];
    const backCands: THREE.Vector3[] = [];

    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const txU = dx / len;
      const tyU = dy / len;
      const outX = (dy / len) * wind;
      const outY = (-dx / len) * wind;

      const spans = computeRailSolidSpans(a, b, allPocketCuts, 1.3);
      for (const [s0, s1] of spans) {
        const spanLen = s1 - s0;
        if (spanLen < 34) continue;
        for (let s = s0 + 22; s <= s1 - 22; s += 37) {
          const wx = a[0] + txU * s + outX * (railThick * 0.52);
          const wz = a[1] + tyU * s + outY * (railThick * 0.52);
          if (wz > 25 && outY > 0.35) {
            // Front rail (Player side): avoid Interactive Chalk, Player Fuse Box (-165, 178), and Coin Pile (258, 171)
            if (Math.hypot(wx - this.chalkHomePos.x, wz - this.chalkHomePos.z) < 30) continue;
            if (Math.hypot(wx - -165, wz - 178) < 52) continue;
            if (Math.hypot(wx - 258, wz - 171) < 32) continue;
            frontCands.push(new THREE.Vector3(wx, 12.3, wz));
          } else if (wz < -25 && outY < -0.35) {
            // Back rail (Opponent side): avoid Enemy Fuse Box (195, -178), Back Candle (-264, -170), Back Skull (268, -171)
            if (Math.hypot(wx - 195, wz - -178) < 58) continue;
            if (Math.hypot(wx - -264, wz - -170) < 28) continue;
            if (Math.hypot(wx - 268, wz - -171) < 28) continue;
            backCands.push(new THREE.Vector3(wx, 12.3, wz));
          }
        }
      }
    }

    // Prefer front-right rail for Player tricks and back-left rail for Opponent tricks!
    frontCands.sort((p, q) => {
      const pRight = p.x > 20 ? 0 : 1;
      const qRight = q.x > 20 ? 0 : 1;
      return pRight !== qRight ? pRight - qRight : p.x - q.x;
    });
    backCands.sort((p, q) => {
      const pLeft = p.x < -20 ? 0 : 1;
      const qLeft = q.x < -20 ? 0 : 1;
      return pLeft !== qLeft ? pLeft - qLeft : p.x - q.x;
    });

    this.playerTrickSlots = [];
    for (let k = 0; k < 4; k++) {
      this.playerTrickSlots.push(
        frontCands[k] ?? new THREE.Vector3(54 + k * 38, 12.3, 171)
      );
    }
    this.enemyTrickSlots = [];
    for (let k = 0; k < 4; k++) {
      this.enemyTrickSlots.push(
        backCands[k] ?? new THREE.Vector3(-184 + k * 38, 12.3, -171)
      );
    }
  }

  private createTrickModelGeometry(id: SabotageId): THREE.Group {
    const g = new THREE.Group();

    // Small dark coaster base resting on the wooden moldura
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 8.2, 2.0, 10),
      new THREE.MeshLambertMaterial({ color: 0x181c1a })
    );
    base.position.y = 1.0;
    g.add(base);

    if (id === 'cigarette') {
      const tray = new THREE.Mesh(
        new THREE.CylinderGeometry(6.4, 5.2, 3.2, 8),
        new THREE.MeshLambertMaterial({ color: 0x3f3f46 })
      );
      tray.position.y = 2.8;
      g.add(tray);

      const cigGrp = new THREE.Group();
      const filter = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.1, 5.5, 8),
        new THREE.MeshLambertMaterial({ color: 0xd97706 })
      );
      filter.position.y = 2.75;
      const paper = new THREE.Mesh(
        new THREE.CylinderGeometry(2.1, 2.1, 14.5, 8),
        new THREE.MeshLambertMaterial({ color: 0xf5f5f4 })
      );
      paper.position.y = 12.75;
      const ember = new THREE.Mesh(
        new THREE.CylinderGeometry(2.15, 2.15, 2.4, 8),
        new THREE.MeshBasicMaterial({ color: 0xff4500 })
      );
      ember.position.y = 21.0;
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(2.4, 6, 5),
        new THREE.MeshBasicMaterial({ color: 0xd6d3d1, transparent: true, opacity: 0.65 })
      );
      puff.position.set(1.2, 25.2, 0);
      cigGrp.add(filter, paper, ember, puff);
      cigGrp.position.set(-1.2, 2.5, 0);
      cigGrp.rotation.z = -0.32;
      g.add(cigGrp);
    } else if (id === 'cachaca') {
      const liquid = new THREE.Mesh(
        new THREE.CylinderGeometry(4.8, 3.7, 13.5, 8),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      );
      liquid.position.y = 9.0;
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(5.8, 4.3, 18.5, 8),
        new THREE.MeshLambertMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.46,
        })
      );
      glass.position.y = 11.2;
      const lime = new THREE.Mesh(
        new THREE.CylinderGeometry(3.4, 3.4, 1.8, 7, 1, false, 0, Math.PI),
        new THREE.MeshLambertMaterial({ color: 0x84cc16 })
      );
      lime.rotation.x = Math.PI / 2;
      lime.position.set(4.8, 20.4, 0);
      g.add(liquid, glass, lime);
    } else if (id === 'bad_chalk') {
      const cube = new THREE.Mesh(
        new THREE.BoxGeometry(11.5, 11.5, 11.5),
        new THREE.MeshLambertMaterial({ color: 0x2563eb })
      );
      cube.position.y = 9.2;
      cube.rotation.set(0.18, 0.45, -0.15);
      g.add(cube);

      const slimeMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
      for (const [sx, sy, sz, sr] of [
        [0, 15.2, 0, 3.6],
        [4.5, 11.0, 3.8, 2.3],
        [-4.2, 8.2, 4.0, 2.1],
      ]) {
        const drop = new THREE.Mesh(new THREE.SphereGeometry(sr, 6, 5), slimeMat);
        drop.position.set(sx, sy, sz);
        g.add(drop);
      }
    } else if (id === 'padlock') {
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(13.5, 13.0, 6.2),
        new THREE.MeshLambertMaterial({ color: 0x64748b })
      );
      body.position.y = 8.6;
      const keyhole = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 5.2, 6.8),
        new THREE.MeshBasicMaterial({ color: 0x0f172a })
      );
      keyhole.position.y = 8.4;
      const shackle = new THREE.Mesh(
        new THREE.TorusGeometry(4.6, 1.75, 6, 12, Math.PI),
        new THREE.MeshLambertMaterial({ color: 0xcbd5e1 })
      );
      shackle.position.y = 15.2;
      g.add(body, keyhole, shackle);
    } else if (id === 'smoke') {
      const can = new THREE.Mesh(
        new THREE.CylinderGeometry(5.6, 5.6, 17.5, 10),
        new THREE.MeshLambertMaterial({ color: 0x374151 })
      );
      can.position.y = 10.8;
      const stripe = new THREE.Mesh(
        new THREE.CylinderGeometry(5.8, 5.8, 4.2, 10),
        new THREE.MeshBasicMaterial({ color: 0xd1d5db })
      );
      stripe.position.y = 11.5;
      const nozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 2.6, 3.2, 8),
        new THREE.MeshLambertMaterial({ color: 0x9ca3af })
      );
      nozzle.position.y = 20.8;
      const cloud1 = new THREE.Mesh(
        new THREE.SphereGeometry(3.4, 7, 6),
        new THREE.MeshBasicMaterial({ color: 0x9ca3af, transparent: true, opacity: 0.72 })
      );
      cloud1.position.set(0, 24.5, 0);
      g.add(can, stripe, nozzle, cloud1);
    } else if (id === 'saw') {
      const blade = new THREE.Mesh(
        new THREE.CylinderGeometry(10.8, 10.8, 2.2, 10),
        new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
      );
      blade.rotation.x = Math.PI / 2;
      blade.position.y = 13.0;
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(3.6, 3.6, 2.8, 8),
        new THREE.MeshBasicMaterial({ color: 0xdc2626 })
      );
      core.rotation.x = Math.PI / 2;
      core.position.y = 13.0;
      g.add(blade, core);

      const toothMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      for (let t = 0; t < 8; t++) {
        const a = (t / 8) * Math.PI * 2;
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(2.4, 4.8, 4), toothMat);
        tooth.position.set(Math.cos(a) * 11.4, 13.0 + Math.sin(a) * 11.4, 0);
        tooth.rotation.z = a - Math.PI / 2;
        g.add(tooth);
      }
    } else if (id === 'super_potencia') {
      // Fiery red-gold lightning shell totem!
      const shell = new THREE.Mesh(
        new THREE.CylinderGeometry(4.2, 4.2, 13.5, 8),
        new THREE.MeshLambertMaterial({ color: 0xdc2626 })
      );
      shell.position.y = 13.2;
      const brassBase = new THREE.Mesh(
        new THREE.CylinderGeometry(4.5, 4.5, 4.5, 8),
        new THREE.MeshLambertMaterial({ color: 0xeab308 })
      );
      brassBase.position.y = 8.4;
      const bolt = new THREE.Mesh(
        new THREE.OctahedronGeometry(4.2, 0),
        new THREE.MeshBasicMaterial({ color: 0xfde047 })
      );
      bolt.position.y = 22.0;
      g.add(brassBase, shell, bolt);
    } else if (id === 'clone_branca') {
      // Trio of glowing ivory-cyan cue spheres!
      const matW = new THREE.MeshLambertMaterial({
        color: 0xffffff,
        emissive: 0x0e7490,
      });
      for (const [ox, oy, oz, rad] of [
        [-4.2, 10.2, 2.2, 4.1],
        [4.2, 10.2, 2.2, 4.1],
        [0, 16.5, 0, 4.6],
      ] as [number, number, number, number][]) {
        const sp = new THREE.Mesh(new THREE.IcosahedronGeometry(rad, 1), matW);
        sp.position.set(ox, oy, oz);
        g.add(sp);
      }
    } else if (id === 'mao_boba') {
      // Spectral cyan billiard bridge / hand pedestal holding a white cue ball!
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(2.0, 3.2, 10.5, 6),
        new THREE.MeshLambertMaterial({ color: 0x0891b2 })
      );
      stem.position.y = 11.0;
      const ball = new THREE.Mesh(
        new THREE.IcosahedronGeometry(4.8, 1),
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe })
      );
      ball.position.y = 18.8;
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(6.4, 0.9, 5, 12),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 18.8;
      g.add(stem, ball, halo);
    } else if (id === 'passe_fantasma') {
      // Translucent emerald spectral crystal prism!
      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(6.5, 0),
        new THREE.MeshBasicMaterial({
          color: 0x6ee7b7,
          transparent: true,
          opacity: 0.82,
        })
      );
      crystal.scale.set(0.85, 1.55, 0.85);
      crystal.position.y = 15.5;
      g.add(crystal);
    } else if (id === 'bola_extra_rival') {
      // Extra crimson rival ball mounted on dark iron spikes!
      const stand = new THREE.Mesh(
        new THREE.CylinderGeometry(3.4, 4.6, 6.5, 6),
        new THREE.MeshLambertMaterial({ color: 0x27272a })
      );
      stand.position.y = 9.0;
      const redBall = new THREE.Mesh(
        new THREE.IcosahedronGeometry(5.6, 1),
        new THREE.MeshLambertMaterial({ color: 0xdc2626, emissive: 0x450a0a })
      );
      redBall.position.y = 16.5;
      g.add(stand, redBall);
    } else if (id === 'copo_sujo') {
      // Tilted murky glass copo americano with mystery swirling dregs!
      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(4.4, 3.4, 12.2, 8),
        new THREE.MeshLambertMaterial({
          color: 0xd97706,
          transparent: true,
          opacity: 0.88,
        })
      );
      glass.position.set(0, 12.5, 0);
      glass.rotation.z = -0.26;
      const foam = new THREE.Mesh(
        new THREE.CylinderGeometry(4.6, 4.3, 2.6, 8),
        new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
      );
      foam.position.set(1.5, 18.2, 0);
      foam.rotation.z = -0.26;
      const drop = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.9, 0),
        new THREE.MeshBasicMaterial({ color: 0xc084fc })
      );
      drop.position.set(4.5, 14.5, 1.2);
      g.add(glass, foam, drop);
    } else if (id === 'pano_bar') {
      // Folded Brazilian white-and-blue striped bar rag!
      const clothBase = new THREE.Mesh(
        new THREE.BoxGeometry(11.5, 3.2, 8.8),
        new THREE.MeshLambertMaterial({ color: 0xf8fafc })
      );
      clothBase.position.set(0, 8.2, 0);
      const stripe1 = new THREE.Mesh(
        new THREE.BoxGeometry(11.7, 0.9, 1.6),
        new THREE.MeshBasicMaterial({ color: 0x2563eb })
      );
      stripe1.position.set(0, 9.6, -2.1);
      const stripe2 = new THREE.Mesh(
        new THREE.BoxGeometry(11.7, 0.9, 1.6),
        new THREE.MeshBasicMaterial({ color: 0x2563eb })
      );
      stripe2.position.set(0, 9.6, 2.1);
      const foldTop = new THREE.Mesh(
        new THREE.BoxGeometry(8.5, 2.6, 6.8),
        new THREE.MeshLambertMaterial({ color: 0xe2e8f0 })
      );
      foldTop.position.set(-0.6, 11.0, 0.4);
      foldTop.rotation.y = 0.28;
      g.add(clothBase, stripe1, stripe2, foldTop);
    } else {
      // magnet_pulse: upright Horseshoe Magnet!
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(6.6, 2.3, 6, 12, Math.PI),
        new THREE.MeshLambertMaterial({ color: 0xdc2626 })
      );
      arch.rotation.z = Math.PI;
      arch.position.y = 16.5;
      const legMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const tipMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      for (const lx of [-6.6, 6.6]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 8.5, 8), legMat);
        leg.position.set(lx, 12.2, 0);
        const tip = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.45, 3.6, 8), tipMat);
        tip.position.set(lx, 18.2, 0);
        g.add(leg, tip);
      }
      g.add(arch);
    }

    return g;
  }

  private buildTrickEntry3D(
    id: SabotageId,
    isPlayer: boolean,
    slotPos: THREE.Vector3,
    withDropAnim: boolean
  ): TrickPropEntry3D {
    const auraHex = isPlayer ? 0x22c55e : 0xef4444;
    const root = new THREE.Group();
    root.position.copy(slotPos);

    const auraDisc = new THREE.Mesh(
      this.sharedRingGeo,
      new THREE.MeshBasicMaterial({
        map: this.sharedBallGlowTex,
        color: auraHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    auraDisc.rotation.x = -Math.PI / 2;
    auraDisc.position.y = 0.45;
    auraDisc.scale.setScalar(16.5);
    root.add(auraDisc);

    // Translucent vertical glowing Green/Red aura shroud around the upright 3D trick!
    const auraBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(8.2, 10.6, 25, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: auraHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    auraBeam.position.y = 12.8;
    root.add(auraBeam);

    const prop = this.createTrickModelGeometry(id);
    if (withDropAnim) {
      prop.position.y = 48;
    }
    root.add(prop);
    this.tricksGroup.add(root);

    return {
      id,
      root,
      prop,
      auraDisc,
      auraBeam,
      dropAnim: withDropAnim ? 1.0 : 0,
      landedBurstDone: !withDropAnim,
      slotPos: slotPos.clone(),
    };
  }

  private disposeTrickRoot(grp: THREE.Group): void {
    this.tricksGroup.remove(grp);
    grp.traverse((node) => {
      const m = node as THREE.Mesh;
      if (m.isMesh) {
        if (
          m.geometry &&
          m.geometry !== this.sharedBallGeo &&
          m.geometry !== this.sharedRingGeo &&
          m.geometry !== this.particleGeo
        ) {
          m.geometry.dispose();
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if (!mat) continue;
          const std = mat as THREE.MeshBasicMaterial;
          if (std.map && std.map !== this.sharedBallGlowTex) {
            std.map.dispose();
          }
          mat.dispose();
        }
      }
    });
  }

  private clearAllTrickProps(): void {
    for (const e of this.playerTrickEntries) {
      if (e) this.disposeTrickRoot(e.root);
    }
    for (const e of this.enemyTrickEntries) {
      if (e) this.disposeTrickRoot(e.root);
    }
    for (const b of this.trickBurstAnims) {
      this.disposeTrickRoot(b.root);
    }
    this.playerTrickEntries = [];
    this.enemyTrickEntries = [];
    this.trickBurstAnims = [];
  }

  public syncTrickProps(
    playerItems: SabotageId[],
    enemyItems: SabotageId[],
    animateAllDrops = false
  ): void {
    const syncSide = (
      items: SabotageId[],
      entries: (TrickPropEntry3D | null)[],
      slots: THREE.Vector3[],
      isPlayer: boolean
    ) => {
      for (let i = 0; i < 4; i++) {
        const wantId = items[i];
        const cur = entries[i] ?? null;
        const slotPos =
          slots[i] ??
          new THREE.Vector3(
            isPlayer ? 54 + i * 38 : -184 + i * 38,
            12.3,
            isPlayer ? 171 : -171
          );

        if (!wantId) {
          if (cur) {
            this.disposeTrickRoot(cur.root);
            entries[i] = null;
          }
        } else if (!cur || cur.id !== wantId) {
          if (cur) {
            this.disposeTrickRoot(cur.root);
          }
          entries[i] = this.buildTrickEntry3D(wantId, isPlayer, slotPos, true || animateAllDrops);
        } else {
          cur.root.position.copy(slotPos);
          cur.slotPos.copy(slotPos);
        }
      }
    };

    syncSide(playerItems, this.playerTrickEntries, this.playerTrickSlots, true);
    syncSide(enemyItems, this.enemyTrickEntries, this.enemyTrickSlots, false);
  }

  public triggerTrickUse3D(
    actor: 'player' | 'enemy',
    slotIdx: number,
    itemId: SabotageId,
    ctx: TrickUseAnimContext = {}
  ): void {
    const isPlayer = actor === 'player';
    const slots = isPlayer ? this.playerTrickSlots : this.enemyTrickSlots;
    const startPos = (
      slots[slotIdx] ?? new THREE.Vector3(isPlayer ? 90 : -110, 12.3, isPlayer ? 171 : -171)
    ).clone();

    const auraColorStr = isPlayer ? '#22c55e' : '#ef4444';
    this.spawnBurst(startPos.x, startPos.z, auraColorStr, 16);

    const burstRoot = new THREE.Group();
    const prop = this.createTrickModelGeometry(itemId);
    burstRoot.add(prop);

    const auxMeshes: THREE.Mesh[] = [];
    const makeRing = (hex: number, innerR = 8, outerR = 12) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(innerR, outerR, 20),
        new THREE.MeshBasicMaterial({
          color: hex,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      burstRoot.add(m);
      auxMeshes.push(m);
      return m;
    };

    const cueX = ctx.cueX ?? -160;
    const cueY = ctx.cueY ?? 0;
    let goal = new THREE.Vector3(0, 44, 0);
    let maxLife = 1.25;

    if (itemId === 'cigarette') {
      goal.set(isPlayer ? -195 : 195, 36, isPlayer ? 156 : -156);
      maxLife = 1.3;
      // Glowing ember cherry + rising smoke puffs
      for (let i = 0; i < 4; i++) {
        const puff = new THREE.Mesh(
          new THREE.IcosahedronGeometry(5 + i * 1.6, 1),
          new THREE.MeshBasicMaterial({
            color: i === 0 ? 0x4ade80 : 0xd6d3d1,
            transparent: true,
            opacity: 0.65,
          })
        );
        burstRoot.add(puff);
        auxMeshes.push(puff);
      }
    } else if (itemId === 'cachaca') {
      goal.set(cueX, 46, cueY + (isPlayer ? 42 : -42));
      maxLife = 1.25;
      const stream = new THREE.Mesh(
        new THREE.CylinderGeometry(1.6, 3.2, 34, 7),
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.82,
        })
      );
      burstRoot.add(stream);
      auxMeshes.push(stream);
      makeRing(0xf59e0b, 9, 14);
    } else if (itemId === 'bad_chalk') {
      goal.set(cueX, 22, cueY);
      maxLife = 1.22;
      makeRing(0xa855f7, 8, 13);
    } else if (itemId === 'padlock') {
      goal.set(ctx.targetX ?? 0, 14, ctx.targetY ?? -159);
      maxLife = 1.22;
      makeRing(0x94a3b8, 10, 16);
    } else if (itemId === 'smoke') {
      goal.set(0, 11, 0);
      maxLife = 1.38;
      for (let i = 0; i < 6; i++) {
        const cloud = new THREE.Mesh(
          new THREE.IcosahedronGeometry(16 + (i % 3) * 6, 1),
          new THREE.MeshLambertMaterial({
            color: i % 2 === 0 ? 0x4b5563 : 0x6b7280,
            transparent: true,
            opacity: 0.72,
          })
        );
        burstRoot.add(cloud);
        auxMeshes.push(cloud);
      }
    } else if (itemId === 'saw') {
      goal.set(0, 22, 0);
      maxLife = 1.35;
      makeRing(0xef4444, 14, 21);
    } else if (itemId === 'magnet_pulse') {
      goal.set(0, 52, 0);
      maxLife = 1.3;
      makeRing(0x22d3ee, 12, 17);
      makeRing(0x38bdf8, 18, 23);
    } else if (itemId === 'super_potencia') {
      goal.set(cueX, 20, cueY);
      maxLife = 1.28;
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(9, 15, 76, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xff4500,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      burstRoot.add(pillar);
      auxMeshes.push(pillar);
      makeRing(0xfde047, 9, 15);
      makeRing(0xff4500, 15, 22);
    } else if (itemId === 'clone_branca') {
      goal.set(cueX, 14, cueY);
      maxLife = 1.25;
      for (let i = 0; i < 3; i++) {
        const orb = new THREE.Mesh(
          new THREE.IcosahedronGeometry(BASE_BALL_RADIUS * 0.95, 1),
          new THREE.MeshBasicMaterial({
            color: i === 1 ? 0xffffff : 0x67e8f9,
            transparent: true,
            opacity: 0.9,
          })
        );
        burstRoot.add(orb);
        auxMeshes.push(orb);
      }
      makeRing(0x38bdf8, 8, 13);
    } else if (itemId === 'mao_boba') {
      goal.set(cueX, 26, cueY);
      maxLife = 1.2;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(7, 13, 36, 10, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x22d3ee,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.55,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      burstRoot.add(beam);
      auxMeshes.push(beam);
      makeRing(0x22d3ee, 10, 15);
    } else if (itemId === 'passe_fantasma') {
      goal.set(cueX, 18, cueY);
      maxLife = 1.28;
      const spear = new THREE.Mesh(
        new THREE.ConeGeometry(7.5, 130, 8),
        new THREE.MeshBasicMaterial({
          color: 0x6ee7b7,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      burstRoot.add(spear);
      auxMeshes.push(spear);
      makeRing(0x6ee7b7, 9, 14);
    } else if (itemId === 'bola_extra_rival') {
      goal.set(ctx.targetX ?? 45, 10, ctx.targetY ?? 0);
      maxLife = 1.22;
      makeRing(isPlayer ? 0xef4444 : 0x22c55e, 9, 15);
    } else if (itemId === 'copo_sujo') {
      goal.set(ctx.targetX ?? 0, 48, ctx.targetY ?? 0);
      maxLife = 1.32;
      const colHex = ctx.stainColorHex ?? 0xd97706;
      const pour = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 6.2, 48, 8),
        new THREE.MeshBasicMaterial({
          color: colHex,
          transparent: true,
          opacity: 0.85,
        })
      );
      burstRoot.add(pour);
      auxMeshes.push(pour);
      makeRing(colHex, 10, 17);
    } else if (itemId === 'pano_bar') {
      const firstSpot = ctx.wipedSpots?.[0] ?? [0, 0];
      goal.set(firstSpot[0], 3.5, firstSpot[1]);
      maxLife = 1.38;
      makeRing(0xe2e8f0, 10, 16);
    }

    this.tricksGroup.add(burstRoot);
    this.trickBurstAnims.push({
      itemId,
      actor,
      root: burstRoot,
      prop,
      auxMeshes,
      start: startPos,
      goal,
      ctx,
      impactDone: false,
      sparkAccum: 0,
      life: 0,
      maxLife,
    });
  }

  private updateItemUseAnim(b: TrickBurstAnim3D, dt: number): void {
    const t = Math.min(1, b.life / b.maxLife);
    const fadeOut = t > 0.78 ? Math.max(0.05, 1 - (t - 0.78) / 0.22) : 1;
    b.sparkAccum += dt;

    // Reset root to origin so prop & auxMeshes can be placed directly in world coordinates cleanly!
    b.root.position.set(0, 0, 0);
    b.root.rotation.set(0, 0, 0);
    b.root.scale.setScalar(1);

    const cx = b.ctx.cueX ?? -160;
    const cy = b.ctx.cueY ?? 0;

    switch (b.itemId) {
      case 'cigarette': {
        const fly = Math.min(1, t / 0.34);
        const ease = 1 - Math.pow(1 - fly, 2);
        b.prop.position.lerpVectors(b.start, b.goal, ease);
        b.prop.position.y += Math.sin(fly * Math.PI) * 26 + Math.sin(t * 10) * 2;
        b.prop.rotation.set(0.35, t * 3.2, -0.45);
        b.prop.scale.setScalar(1.85 * fadeOut);
        for (let i = 0; i < b.auxMeshes.length; i++) {
          const puff = b.auxMeshes[i];
          const pt = ((t * 1.6 + i * 0.23) % 1);
          puff.visible = t > 0.25;
          puff.position.set(
            b.goal.x + Math.sin(pt * 8 + i) * (8 + pt * 12),
            b.goal.y + 10 + pt * 46,
            b.goal.z + Math.cos(pt * 7 + i) * 8
          );
          puff.scale.setScalar((0.5 + pt * 1.3) * fadeOut);
          (puff.material as THREE.MeshBasicMaterial).opacity = (1 - pt) * 0.65 * fadeOut;
        }
        if (!b.impactDone && t >= 0.4) {
          b.impactDone = true;
          this.spawnBurst(b.goal.x, b.goal.z, '#4ade80', 18);
        }
        break;
      }

      case 'cachaca': {
        const fly = Math.min(1, t / 0.32);
        b.prop.position.lerpVectors(b.start, b.goal, 1 - Math.pow(1 - fly, 2));
        const tip = t < 0.32 ? 0 : Math.min(1, (t - 0.32) / 0.36);
        b.prop.rotation.set(0, 0.2, -tip * 2.25);
        b.prop.scale.setScalar(2.05 * fadeOut);
        const stream = b.auxMeshes[0];
        const ring = b.auxMeshes[1];
        if (stream) {
          stream.visible = t >= 0.34 && t <= 0.84;
          stream.position.set(cx, 22, cy);
          stream.scale.set(1, 1, 1);
          (stream.material as THREE.MeshBasicMaterial).opacity = 0.82 * fadeOut;
        }
        if (ring) {
          ring.visible = t >= 0.38;
          const rt = Math.max(0, (t - 0.38) / 0.62);
          ring.position.set(cx, 1.5, cy);
          ring.scale.setScalar(0.5 + rt * 3.4);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - rt) * 0.9;
        }
        if (t > 0.36 && t < 0.8 && b.sparkAccum > 0.08) {
          b.sparkAccum = 0;
          this.spawnBurst(cx, cy, '#f59e0b', 5);
        }
        break;
      }

      case 'bad_chalk': {
        const fly = Math.min(1, t / 0.3);
        b.prop.position.lerpVectors(b.start, b.goal, 1 - Math.pow(1 - fly, 2));
        if (t >= 0.3) {
          b.prop.position.x = cx + Math.cos(t * 36) * 8;
          b.prop.position.z = cy + Math.sin(t * 36) * 8;
          b.prop.position.y = 16 + Math.abs(Math.sin(t * 28)) * 7;
        }
        b.prop.rotation.set(Math.sin(t * 30) * 0.5, t * 32, Math.cos(t * 26) * 0.5);
        b.prop.scale.setScalar(2.15 * fadeOut);
        const ring = b.auxMeshes[0];
        if (ring) {
          ring.visible = t >= 0.3;
          ring.position.set(cx, 1.6, cy);
          ring.scale.setScalar(0.8 + Math.sin(t * 22) * 0.35 + (t - 0.3) * 2.4);
          (ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * fadeOut;
        }
        if (t > 0.32 && b.sparkAccum > 0.07) {
          b.sparkAccum = 0;
          this.spawnBurst(cx, cy, '#a855f7', 5);
        }
        break;
      }

      case 'padlock': {
        const slamT = Math.min(1, t / 0.56);
        b.prop.position.lerpVectors(b.start, b.goal, slamT);
        b.prop.position.y += Math.sin(slamT * Math.PI) * 95;
        if (t > 0.56) {
          const settle = (t - 0.56) / 0.44;
          b.prop.position.copy(b.goal);
          b.prop.position.y += Math.abs(Math.sin(settle * Math.PI * 2)) * (1 - settle) * 14;
        }
        b.prop.rotation.set(0, (1 - slamT) * 4.5, 0);
        b.prop.scale.setScalar(2.25 * fadeOut);
        const ring = b.auxMeshes[0];
        if (ring) {
          ring.visible = t >= 0.55;
          const rt = Math.max(0, (t - 0.55) / 0.45);
          ring.position.set(b.goal.x, 2.0, b.goal.z);
          ring.scale.setScalar(0.6 + rt * 3.6);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - rt) * 0.95;
        }
        if (!b.impactDone && t >= 0.56) {
          b.impactDone = true;
          this.addShake(4.2, false);
          this.spawnBurst(b.goal.x, b.goal.z, '#cbd5e1', 20);
        }
        break;
      }

      case 'smoke': {
        const toss = Math.min(1, t / 0.42);
        b.prop.position.lerpVectors(b.start, b.goal, toss);
        b.prop.position.y += Math.sin(toss * Math.PI) * 65;
        b.prop.rotation.set(toss * 10, t * 14, toss * 6);
        b.prop.scale.setScalar(1.85 * fadeOut);
        for (let i = 0; i < b.auxMeshes.length; i++) {
          const cl = b.auxMeshes[i];
          cl.visible = t >= 0.38;
          const ct = Math.max(0, (t - 0.38) / 0.62);
          const ang = (i / b.auxMeshes.length) * Math.PI * 2 + ct * 0.9;
          const rad = ct * (75 + (i % 2) * 45);
          cl.position.set(
            Math.cos(ang) * rad,
            14 + ct * 22 + (i % 3) * 6,
            Math.sin(ang) * rad * 0.65
          );
          cl.scale.setScalar((0.35 + ct * 2.1) * fadeOut);
          (cl.material as THREE.MeshLambertMaterial).opacity = (1 - ct * 0.65) * 0.75 * fadeOut;
        }
        if (!b.impactDone && t >= 0.42) {
          b.impactDone = true;
          this.spawnBurst(0, 0, '#9ca3af', 22);
        }
        break;
      }

      case 'saw': {
        const sweep = -225 + t * 450;
        b.prop.position.set(sweep, 22 + Math.sin(t * 18) * 3, 0);
        b.prop.rotation.set(0, Math.PI / 2, -t * 42);
        b.prop.scale.setScalar(2.65 * fadeOut);
        const ring = b.auxMeshes[0];
        if (ring) {
          ring.position.set(sweep, 1.5, 0);
          ring.scale.setScalar(1.3 + Math.sin(t * 25) * 0.3);
          (ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * fadeOut;
        }
        if (b.sparkAccum > 0.045) {
          b.sparkAccum = 0;
          this.spawnBurst(sweep, (Math.random() - 0.5) * 24, '#ef4444', 6);
        }
        break;
      }

      case 'magnet_pulse': {
        const fly = Math.min(1, t / 0.28);
        b.prop.position.lerpVectors(b.start, b.goal, 1 - Math.pow(1 - fly, 2));
        b.prop.position.y += Math.sin(t * 12) * 5;
        b.prop.rotation.set(0.25, t * 11, 0);
        b.prop.scale.setScalar(2.3 * fadeOut);
        for (let i = 0; i < b.auxMeshes.length; i++) {
          const ring = b.auxMeshes[i];
          const phase = ((t * 1.8 + i * 0.48) % 1);
          ring.position.set(0, 1.8, 0);
          ring.scale.setScalar(0.6 + phase * 11.5);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - phase) * 0.8 * fadeOut;
        }
        break;
      }

      case 'super_potencia': {
        const slam = Math.min(1, t / 0.45);
        b.prop.position.lerpVectors(
          b.start,
          new THREE.Vector3(cx, 62, cy),
          Math.min(1, t / 0.26)
        );
        if (t >= 0.26) {
          const drop = Math.min(1, (t - 0.26) / 0.2);
          b.prop.position.set(cx, THREE.MathUtils.lerp(68, 18, drop * drop), cy);
        }
        b.prop.rotation.set(0, t * 18, 0);
        b.prop.scale.setScalar((1.7 + slam * 0.7) * fadeOut);

        const pillar = b.auxMeshes[0];
        if (pillar) {
          pillar.visible = t >= 0.42;
          const pt = Math.max(0, (t - 0.42) / 0.58);
          pillar.position.set(cx, 38, cy);
          pillar.scale.set(0.7 + pt * 1.8, 1 + pt * 0.6, 0.7 + pt * 1.8);
          (pillar.material as THREE.MeshBasicMaterial).opacity = (1 - pt) * 0.82;
        }
        for (let r = 1; r <= 2; r++) {
          const ring = b.auxMeshes[r];
          if (ring) {
            ring.visible = t >= 0.42;
            const rt = Math.max(0, (t - 0.42) / 0.58);
            ring.position.set(cx, 1.6, cy);
            ring.scale.setScalar(0.5 + rt * (r === 1 ? 3.8 : 6.2));
            (ring.material as THREE.MeshBasicMaterial).opacity = (1 - rt) * 0.92;
          }
        }
        if (!b.impactDone && t >= 0.44) {
          b.impactDone = true;
          this.addShake(6.5, true);
          this.spawnBurst(cx, cy, '#fde047', 22);
        }
        break;
      }

      case 'clone_branca': {
        b.prop.visible = t < 0.35;
        b.prop.position.lerpVectors(b.start, b.goal, Math.min(1, t / 0.32));
        b.prop.scale.setScalar(1.7);
        const baseAng = b.ctx.aimAngle ?? 0;
        for (let i = 0; i < 3; i++) {
          const orb = b.auxMeshes[i];
          if (!orb) continue;
          orb.visible = t >= 0.25;
          if (t < 0.62) {
            const spinT = (t - 0.25) / 0.37;
            const ang = spinT * Math.PI * 4 + (i * Math.PI * 2) / 3;
            const rad = (1 - spinT * 0.6) * 28;
            orb.position.set(cx + Math.cos(ang) * rad, 11, cy + Math.sin(ang) * rad);
          } else {
            const fanT = (t - 0.62) / 0.38;
            const fanAng = baseAng + (i - 1) * 0.28;
            const dist = fanT * 46;
            orb.position.set(cx + Math.cos(fanAng) * dist, 9, cy + Math.sin(fanAng) * dist);
          }
          orb.scale.setScalar(fadeOut);
        }
        const ring = b.auxMeshes[3];
        if (ring) {
          ring.position.set(cx, 1.5, cy);
          ring.scale.setScalar(0.7 + t * 3.5);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
        }
        break;
      }

      case 'mao_boba': {
        const fly = Math.min(1, t / 0.3);
        b.prop.position.lerpVectors(b.start, b.goal, 1 - Math.pow(1 - fly, 2));
        if (t >= 0.3) {
          const wig = (t - 0.3) * 14;
          b.prop.position.x = cx + Math.sin(wig) * 18;
          b.prop.position.z = cy + Math.sin(wig * 2) * 9;
          b.prop.position.y = 26 + Math.cos(wig) * 4;
        }
        b.prop.rotation.y = t * 8;
        b.prop.scale.setScalar(2.0 * fadeOut);
        const beam = b.auxMeshes[0];
        const ring = b.auxMeshes[1];
        if (beam) {
          beam.position.set(b.prop.position.x, 15, b.prop.position.z);
          (beam.material as THREE.MeshBasicMaterial).opacity = 0.55 * fadeOut;
        }
        if (ring) {
          ring.position.set(b.prop.position.x, 1.4, b.prop.position.z);
          ring.scale.setScalar(1.1 + Math.sin(t * 20) * 0.25);
          (ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * fadeOut;
        }
        break;
      }

      case 'passe_fantasma': {
        const fly = Math.min(1, t / 0.28);
        b.prop.position.lerpVectors(b.start, b.goal, 1 - Math.pow(1 - fly, 2));
        b.prop.rotation.set(0, t * 20, 0);
        b.prop.scale.setScalar(2.15 * fadeOut);
        const ang = b.ctx.aimAngle ?? 0;
        const spear = b.auxMeshes[0];
        const ring = b.auxMeshes[1];
        if (spear) {
          spear.visible = t >= 0.28;
          const st = Math.max(0, (t - 0.28) / 0.72);
          const dist = 35 + st * 145;
          spear.position.set(cx + Math.cos(ang) * dist, 10, cy + Math.sin(ang) * dist);
          spear.rotation.set(0, -ang, -Math.PI / 2);
          (spear.material as THREE.MeshBasicMaterial).opacity = (1 - st * 0.7) * 0.75 * fadeOut;
        }
        if (ring) {
          ring.position.set(cx, 1.6, cy);
          ring.scale.setScalar(0.8 + t * 2.8);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.9;
        }
        break;
      }

      case 'bola_extra_rival': {
        const dropT = Math.min(1, t / 0.52);
        const gx = b.goal.x;
        const gz = b.goal.z;
        if (t <= 0.52) {
          b.prop.position.set(
            THREE.MathUtils.lerp(b.start.x, gx, dropT),
            THREE.MathUtils.lerp(185, 10, dropT * dropT),
            THREE.MathUtils.lerp(b.start.z, gz, dropT)
          );
        } else {
          const bnc = (t - 0.52) / 0.48;
          b.prop.position.set(
            gx,
            10 + Math.abs(Math.sin(bnc * Math.PI * 2)) * (1 - bnc) * 24,
            gz
          );
        }
        b.prop.rotation.set(t * 10, t * 14, 0);
        b.prop.scale.setScalar(1.95 * fadeOut);
        const ring = b.auxMeshes[0];
        if (ring) {
          ring.visible = t >= 0.5;
          const rt = Math.max(0, (t - 0.5) / 0.5);
          ring.position.set(gx, 1.8, gz);
          ring.scale.setScalar(0.6 + rt * 4.0);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - rt) * 0.95;
        }
        if (!b.impactDone && t >= 0.52) {
          b.impactDone = true;
          this.addShake(5.0, false);
        }
        break;
      }

      case 'copo_sujo': {
        const gx = b.goal.x;
        const gz = b.goal.z;
        const fly = Math.min(1, t / 0.32);
        b.prop.position.lerpVectors(b.start, b.goal, 1 - Math.pow(1 - fly, 2));
        const tilt = t < 0.3 ? 0 : Math.min(1, (t - 0.3) / 0.32);
        b.prop.rotation.set(0, t * 2.2, -0.26 - tilt * 2.25);
        b.prop.scale.setScalar(2.25 * fadeOut);
        const pour = b.auxMeshes[0];
        const ring = b.auxMeshes[1];
        if (pour) {
          pour.visible = t >= 0.34 && t <= 0.86;
          pour.position.set(gx, 24, gz);
          const pulseW = 0.85 + Math.sin(t * 35) * 0.22;
          pour.scale.set(pulseW, 1, pulseW);
          (pour.material as THREE.MeshBasicMaterial).opacity = 0.84 * fadeOut;
        }
        if (ring) {
          ring.visible = t >= 0.4;
          const rt = Math.max(0, (t - 0.4) / 0.6);
          ring.position.set(gx, 1.4, gz);
          ring.scale.setScalar(0.4 + rt * 4.4);
          (ring.material as THREE.MeshBasicMaterial).opacity = (1 - rt) * 0.9;
        }
        if (t > 0.38 && t < 0.84 && b.sparkAccum > 0.07) {
          b.sparkAccum = 0;
          const hexStr = `#${(b.ctx.stainColorHex ?? 0xd97706).toString(16).padStart(6, '0')}`;
          this.spawnBurst(gx, gz, hexStr, 6);
        }
        break;
      }

      case 'pano_bar': {
        const spots =
          b.ctx.wipedSpots && b.ctx.wipedSpots.length > 0
            ? b.ctx.wipedSpots
            : [[0, 0] as [number, number]];
        const segCount = spots.length;
        const scaled = t * segCount;
        const idx = Math.min(segCount - 1, Math.floor(scaled));
        const localT = scaled - idx;
        const [sx, sz] = spots[idx];
        const prevX = idx === 0 ? b.start.x : spots[idx - 1][0];
        const prevZ = idx === 0 ? b.start.z : spots[idx - 1][1];
        const travel = Math.min(1, localT / 0.35);
        const baseX = THREE.MathUtils.lerp(prevX, sx, travel);
        const baseZ = THREE.MathUtils.lerp(prevZ, sz, travel);
        const scrubAng = t * 38;
        const scrubR = localT > 0.3 ? 18 : 5;
        const rx = baseX + Math.cos(scrubAng) * scrubR;
        const rz = baseZ + Math.sin(scrubAng * 1.4) * scrubR * 0.7;

        b.prop.position.set(rx, 2.2, rz);
        b.prop.rotation.set(0, scrubAng * 0.35, 0);
        b.prop.scale.set(2.8 * fadeOut, 1.2 * fadeOut, 2.8 * fadeOut);

        const ring = b.auxMeshes[0];
        if (ring) {
          ring.position.set(rx, 1.3, rz);
          ring.scale.setScalar((1.1 + Math.sin(t * 26) * 0.3) * fadeOut);
          (ring.material as THREE.MeshBasicMaterial).opacity = 0.7 * fadeOut;
        }
        if (b.sparkAccum > 0.055) {
          b.sparkAccum = 0;
          this.spawnBurst(rx, rz, '#f8fafc', 5);
        }
        break;
      }
    }
  }

  public findTrickPropAtScreen(
    clientX: number,
    clientY: number
  ): { actor: 'player' | 'enemy'; index: number; id: SabotageId } | null {
    const loc = this.clientToLocal(clientX, clientY);
    const localX = loc.x;
    const localY = loc.y;
    let best: { actor: 'player' | 'enemy'; index: number; id: SabotageId } | null = null;
    let bestDist = 28;

    const testList = (entries: (TrickPropEntry3D | null)[], actor: 'player' | 'enemy') => {
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!e) continue;
        this.projVec.copy(e.root.position);
        this.projVec.y += 11;
        this.projVec.project(this.camera);
        if (this.projVec.z < -1 || this.projVec.z > 1) continue;
        const sx = (this.projVec.x * 0.5 + 0.5) * this.cachedW;
        const sy = (-this.projVec.y * 0.5 + 0.5) * this.cachedH;
        const d = Math.hypot(localX - sx, localY - sy);
        if (d < bestDist) {
          bestDist = d;
          best = { actor, index: i, id: e.id };
        }
      }
    };

    testList(this.playerTrickEntries, 'player');
    testList(this.enemyTrickEntries, 'enemy');
    return best;
  }

  private makeSurfaceDecalTexture(sz: SurfaceZone): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);

    const isBlood = sz.label.toUpperCase().includes('SANGUE');
    const fillCol = isBlood
      ? 'rgba(153, 22, 22, 0.82)'
      : sz.kind === 'beer'
      ? 'rgba(234, 154, 14, 0.70)'
      : sz.kind === 'ice'
      ? 'rgba(56, 224, 248, 0.60)'
      : sz.kind === 'sandpaper'
      ? 'rgba(165, 68, 22, 0.84)'
      : 'rgba(22, 18, 46, 0.88)';

    const rimCol = isBlood
      ? '#f87171'
      : sz.kind === 'beer'
      ? '#fef08a'
      : sz.kind === 'ice'
      ? '#ecfeff'
      : sz.kind === 'sandpaper'
      ? '#fdba74'
      : '#c084fc';

    // Distinct silhouette per surface type (NO printed text labels: identified visually by color/pattern or via inspector!)
    ctx.fillStyle = fillCol;
    ctx.beginPath();
    const steps = sz.kind === 'ice' ? 14 : 28;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      let wob = 50;
      if (sz.kind === 'sandpaper') {
        wob = 53 + (i % 2 === 0 ? 1.5 : -1.5);
      } else if (sz.kind === 'ice') {
        wob = 47 + ((i * 7) % 3) * 4.5;
      } else {
        wob =
          48 +
          Math.sin(a * 3 + sz.x * 0.08) * 6.5 +
          Math.cos(a * 5 + sz.y * 0.08) * 4.2;
      }
      const px = 64 + Math.cos(a) * wob;
      const py = 64 + Math.sin(a) * wob;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = rimCol;
    ctx.lineWidth = sz.kind === 'sandpaper' ? 3.0 : 2.4;
    ctx.setLineDash(sz.kind === 'sandpaper' ? [7, 4] : []);
    ctx.stroke();
    ctx.setLineDash([]);

    if (isBlood) {
      ctx.fillStyle = 'rgba(80, 8, 8, 0.55)';
      ctx.beginPath();
      ctx.arc(60, 66, 24, 0, Math.PI * 2);
      ctx.fill();
    } else if (sz.kind === 'beer') {
      // Golden liquid sheen + white beer-foam bubbles along rim
      ctx.strokeStyle = 'rgba(254, 249, 195, 0.52)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(58, 56, 28, -2.3, -0.6);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 251, 235, 0.78)';
      for (let b = 0; b < 18; b++) {
        const ba = (b / 18) * Math.PI * 2 + 0.3;
        const br = 36 + (b % 3) * 4;
        ctx.beginPath();
        ctx.arc(64 + Math.cos(ba) * br, 64 + Math.sin(ba) * br, 1.8 + (b % 2), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (sz.kind === 'ice') {
      // Crystalline frost sheen & white fracture veins
      ctx.fillStyle = 'rgba(236, 254, 255, 0.28)';
      ctx.beginPath();
      ctx.arc(56, 54, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(34, 48);
      ctx.lineTo(62, 63);
      ctx.lineTo(92, 46);
      ctx.moveTo(62, 63);
      ctx.lineTo(74, 94);
      ctx.moveTo(48, 84);
      ctx.lineTo(62, 63);
      ctx.stroke();
    } else if (sz.kind === 'sandpaper') {
      // Coarse light & dark abrasive grit speckles
      for (let g = 0; g < 130; g++) {
        const ang = (g * 2.39996) % (Math.PI * 2);
        const rad = Math.sqrt(g / 130) * 45;
        ctx.fillStyle = g % 3 === 0 ? 'rgba(45, 18, 6, 0.55)' : 'rgba(255, 224, 178, 0.42)';
        ctx.fillRect(64 + Math.cos(ang) * rad, 64 + Math.sin(ang) * rad, 2.3, 2.3);
      }
    } else if (sz.kind === 'oil') {
      // Iridescent violet & teal motor-oil rainbow slick swirls
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.55)';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(62, 62, 24, 0.2, 2.5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(66, 65, 15, 2.6, 5.4);
      ctx.stroke();
      ctx.fillStyle = 'rgba(233, 213, 255, 0.35)';
      ctx.beginPath();
      ctx.ellipse(50, 48, 10, 4, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    return tex;
  }

  public rebuildSurfaces(surfaces: SurfaceZone[]): void {
    this.clearGroup(this.surfaceGroup);
    for (const sz of surfaces) {
      const disc = new THREE.Mesh(
        new THREE.PlaneGeometry(2, 2),
        new THREE.MeshBasicMaterial({
          map: this.makeSurfaceDecalTexture(sz),
          transparent: true,
          depthWrite: false,
        })
      );
      disc.rotation.x = -Math.PI / 2;
      disc.scale.set(sz.rx, sz.ry, 1);
      disc.position.set(sz.x, 0.38, sz.y);
      this.surfaceGroup.add(disc);
    }
  }

  public rebuildPockets(
    pockets: PocketState[],
    poly?: [number, number][],
    wind = 1
  ): void {
    this.clearGroup(this.pocketGroup);
    this.pocketLockMeshes.clear();
    this.pocketBoardMeshes.clear();
    this.pocketSpecialRims = [];

    for (const pk of pockets) {
      // Recessed dark pocket well embedded inside the carved wooden moldura!
      const wellWall = new THREE.Mesh(
        new THREE.CylinderGeometry(pk.radius * 0.98, pk.radius * 0.88, 16, 14),
        new THREE.MeshBasicMaterial({
          color:
            pk.kind === 'portal' ? 0x083344 : pk.kind === 'vortex' ? 0x2e0718 : 0x030403,
        })
      );
      wellWall.position.set(pk.x, -7.2, pk.y);
      this.pocketGroup.add(wellWall);

      const hole = new THREE.Mesh(
        new THREE.CircleGeometry(pk.radius * 0.98, 16),
        new THREE.MeshBasicMaterial({
          color:
            pk.kind === 'portal' ? 0x083344 : pk.kind === 'vortex' ? 0x2e0718 : 0x030403,
        })
      );
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(pk.x, 0.85, pk.y);
      this.pocketGroup.add(hole);

      const rimColor =
        pk.kind === 'gold'
          ? 0xfacc15
          : pk.kind === 'portal'
          ? 0x22d3ee
          : pk.kind === 'vortex'
          ? 0xe11d48
          : pk.kind === 'jaw'
          ? 0xb91c1c
          : 0x85683a;

      // Compute exact outward bisector normal of adjacent rails so corner cantoneiras sit at true 45 degrees!
      let sumOutX = 0;
      let sumOutY = 0;
      if (poly && poly.length >= 3) {
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const dx = b[0] - a[0];
          const dy = b[1] - a[1];
          const len = Math.hypot(dx, dy) || 1;
          const tx = dx / len;
          const ty = dy / len;
          const relX = pk.x - a[0];
          const relY = pk.y - a[1];
          const s = relX * tx + relY * ty;
          const perp = Math.abs(relX * -ty + relY * tx);
          if (perp < pk.radius * 1.4 && s >= -pk.radius * 1.45 && s <= len + pk.radius * 1.45) {
            sumOutX += (dy / len) * wind;
            sumOutY += (-dx / len) * wind;
          }
        }
      }
      const outAng =
        Math.hypot(sumOutX, sumOutY) > 0.01
          ? Math.atan2(sumOutY, sumOutX)
          : Math.atan2(pk.y, pk.x);
      const hoodStart = -outAng - Math.PI * 0.62;
      const hoodArc = Math.PI * 1.24;

      const hoodWall = new THREE.Mesh(
        new THREE.CylinderGeometry(
          pk.radius * 1.18,
          pk.radius * 1.18,
          12.5,
          12,
          1,
          true,
          Math.PI * 0.5 - outAng - Math.PI * 0.62,
          hoodArc
        ),
        new THREE.MeshLambertMaterial({ color: 0x231a14, side: THREE.DoubleSide })
      );
      hoodWall.position.set(pk.x, 6.0, pk.y);
      this.pocketGroup.add(hoodWall);

      const cantoneiraPlate = new THREE.Mesh(
        new THREE.RingGeometry(pk.radius * 0.92, pk.radius * 1.42, 12, 1, hoodStart, hoodArc),
        new THREE.MeshLambertMaterial({ color: rimColor, side: THREE.DoubleSide })
      );
      cantoneiraPlate.rotation.x = -Math.PI / 2;
      cantoneiraPlate.position.set(pk.x, 12.35, pk.y);
      this.pocketGroup.add(cantoneiraPlate);

      if (pk.kind === 'portal' || pk.kind === 'vortex' || pk.kind === 'gold') {
        const innerSwirl = new THREE.Mesh(
          new THREE.RingGeometry(pk.radius * 0.45, pk.radius * 0.76, 6),
          new THREE.MeshBasicMaterial({
            color: rimColor,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.78,
          })
        );
        innerSwirl.rotation.x = -Math.PI / 2;
        innerSwirl.position.set(pk.x, 1.1, pk.y);
        this.pocketGroup.add(innerSwirl);
        this.pocketSpecialRims.push({ mesh: innerSwirl, kind: pk.kind, phase: pk.id * 1.3 });
      }

      if (pk.kind === 'jaw') {
        const toothMat = new THREE.MeshLambertMaterial({ color: 0xe7e5e4 });
        for (let t = 0; t < 7; t++) {
          const a = (t / 7) * Math.PI * 2;
          const tooth = new THREE.Mesh(new THREE.ConeGeometry(3.2, 8, 4), toothMat);
          tooth.rotation.x = Math.PI / 2;
          tooth.rotation.z = -a - Math.PI / 2;
          tooth.position.set(
            pk.x + Math.cos(a) * (pk.radius * 0.85),
            2.2,
            pk.y + Math.sin(a) * (pk.radius * 0.85)
          );
          this.pocketGroup.add(tooth);
        }
      }

      const boardGrp = new THREE.Group();
      const plankMat = new THREE.MeshLambertMaterial({ color: 0x78350f });
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(pk.radius * 2.1, 3.5, 6), plankMat);
      p1.rotation.y = 0.55;
      const p2 = new THREE.Mesh(new THREE.BoxGeometry(pk.radius * 2.1, 3.5, 6), plankMat);
      p2.rotation.y = -0.55;
      boardGrp.add(p1, p2);
      boardGrp.position.set(pk.x, 3.2, pk.y);
      boardGrp.visible = pk.kind === 'boarded' && !pk.boardBroken;
      this.pocketGroup.add(boardGrp);
      this.pocketBoardMeshes.set(pk.id, boardGrp);

      const lockGrp = new THREE.Group();
      const ironMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(pk.radius * 2.1, 4, 4), ironMat);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(4, 4, pk.radius * 2.1), ironMat);
      lockGrp.add(b1, b2);
      lockGrp.position.set(pk.x, 4.2, pk.y);
      lockGrp.visible = pk.lockedTurns > 0;
      this.pocketGroup.add(lockGrp);
      this.pocketLockMeshes.set(pk.id, lockGrp);
    }
  }

  private rebuildDiegeticLives(state: RunState): void {
    this.clearGroup(this.livesGroup);
    this.playerFuseMats = [];
    this.enemyFuseMats = [];

    const boxMat = new THREE.MeshLambertMaterial({ color: 0x1c1917 });

    const pBox = new THREE.Mesh(
      new THREE.BoxGeometry(state.playerMaxLives * 20 + 14, 14, 18),
      boxMat
    );
    pBox.position.set(-165, 8, 178);
    this.livesGroup.add(pBox);

    for (let i = 0; i < state.playerMaxLives; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 16, 6), mat);
      bulb.position.set(-165 + (i - (state.playerMaxLives - 1) / 2) * 20, 19, 178);
      this.livesGroup.add(bulb);
      this.playerFuseMats.push(mat);
    }

    const eBox = new THREE.Mesh(
      new THREE.BoxGeometry(state.enemyMaxLives * 20 + 14, 14, 18),
      boxMat
    );
    eBox.position.set(195, 8, -178);
    this.livesGroup.add(eBox);

    for (let i = 0; i < state.enemyMaxLives; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 16, 6), mat);
      bulb.position.set(195 + (i - (state.enemyMaxLives - 1) / 2) * 20, 19, -178);
      this.livesGroup.add(bulb);
      this.enemyFuseMats.push(mat);
    }
  }

  private rebuildOpponent(opp: OpponentDef): void {
    this.lastKnownOpponent = opp;
    this.currentOppId = opp.id;
    this.clearGroup(this.opponentGroup);
    this.oppHeadNode = null;
    this.oppArmLNode = null;
    this.oppArmRNode = null;
    this.oppLegLNode = null;
    this.oppLegRNode = null;
    this.oppStandbyCue = null;

    const glbKey =
      opp.id === 'o_crupie'
        ? 'rival_suit.glb'
        : opp.id === 'ze_ficha'
        ? 'rival_casual.glb'
        : 'rival_worker.glb';

    const gltf = this.gltfCache.get(glbKey);
    if (gltf) {
      const clone = SkeletonUtils.clone(gltf.scene);
      const bones = this.poseHumanoidRelaxed(clone, false);
      this.oppHeadNode = bones.head ?? null;
      this.oppArmLNode = bones.armL ?? null;
      this.oppArmRNode = bones.armR ?? null;
      this.oppLegLNode = bones.legL ?? null;
      this.oppLegRNode = bones.legR ?? null;
      if (this.oppArmLNode) this.oppArmLRestQuat.copy(this.oppArmLNode.quaternion);
      if (this.oppArmRNode) this.oppArmRRestQuat.copy(this.oppArmRNode.quaternion);
      if (this.oppLegLNode) this.oppLegLRestQuat.copy(this.oppLegLNode.quaternion);
      if (this.oppLegRNode) this.oppLegRRestQuat.copy(this.oppLegRNode.quaternion);

      clone.traverse((ch) => {
        const m = ch as THREE.Mesh;
        if (m.isMesh && m.material && !Array.isArray(m.material)) {
          const srcMat = m.material as THREE.MeshStandardMaterial;
          if (srcMat.name.includes('Eye')) {
            m.material = new THREE.MeshBasicMaterial({ color: opp.eyeColor });
          } else {
            const mat = srcMat.clone();
            mat.color.multiplyScalar(0.82);
            m.material = mat;
          }
        }
      });

      const wrap = this.normalizeToFloor(clone, 192);
      wrap.position.set(0, -102, 0);
      this.opponentGroup.add(wrap);

      // Standby wooden cue stick resting upright in rival's hand while waiting off-table!
      const standbyCue = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 1.9, 156, 6),
        new THREE.MeshLambertMaterial({ color: 0x9c6b3b })
      );
      standbyCue.position.set(-28, -24, 14);
      standbyCue.rotation.z = -0.07;
      this.opponentGroup.add(standbyCue);
      this.oppStandbyCue = standbyCue;

      this.opponentGroup.visible = true;
    } else {
      this.opponentGroup.visible = false;
    }
    this.oppPosX = 92;
    this.oppPosZ = -316;
    this.oppYaw = 0;
  }

  public triggerOpponentGesture(): void {
    this.oppActionTimer = 0.8;
  }

  public triggerCarameloBark(): void {
    if (this.carameloJumpAction) {
      this.carameloJumpAction.reset().play();
    }
  }

  public addShake(amount: number, flash = false): void {
    this.shakeIntensity = Math.min(18, this.shakeIntensity + amount);
    if (flash) this.flashIntensity = 0.9;
    if (amount > 3.5 && this.carameloJumpAction) {
      this.carameloJumpAction.reset().play();
    }
  }

  public spawnBurst(x: number, y: number, colorHex: string, count = 14): void {
    let mat = this.particleMatCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex });
      this.particleMatCache.set(colorHex, mat);
    }
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(x, BASE_BALL_RADIUS, y);
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 145;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 55 + Math.random() * 120,
        vz: Math.sin(a) * spd,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.3,
      });
    }
  }

  private makeBallGlowTexture(): THREE.CanvasTexture {
    const cv = document.createElement('canvas');
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 7, 32, 32, 31);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.55)');
    grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.96)');
    grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.52)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private disposeBallMesh(mesh: THREE.Mesh): void {
    const mat = mesh.material as THREE.MeshLambertMaterial;
    if (mat) {
      mat.map?.dispose();
      mat.dispose();
    }
  }

  public syncBalls(balls: Ball[], forceRebuildTextures = false): void {
    if (forceRebuildTextures) {
      for (const m of this.ballMeshes.values()) {
        this.scene.remove(m);
        this.disposeBallMesh(m);
      }
      for (const r of this.ballRings.values()) {
        this.scene.remove(r);
        (r.material as THREE.Material).dispose();
      }
      this.ballMeshes.clear();
      this.ballRings.clear();
    }

    const activeIds = new Set<number>();
    const playerCleared = balls.every((b) => b.owner !== 'player' || b.pocketed);

    for (const b of balls) {
      activeIds.add(b.id);
      let mesh = this.ballMeshes.get(b.id);
      let ring = this.ballRings.get(b.id);

      if (!mesh) {
        const mat = new THREE.MeshLambertMaterial({
          map: this.makeBallTexture(b),
          transparent: b.mutation === 'ghost',
          opacity: b.mutation === 'ghost' ? 0.78 : 1.0,
        });
        mesh = new THREE.Mesh(this.sharedBallGeo, mat);
        this.scene.add(mesh);
        this.ballMeshes.set(b.id, mesh);

        const ringMat = new THREE.MeshBasicMaterial({
          map: this.sharedBallGlowTex,
          color: 0xffffff,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        ring = new THREE.Mesh(this.sharedRingGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        this.scene.add(ring);
        this.ballRings.set(b.id, ring);
      }

      const visible = !b.pocketed || b.pocketAnim < 1;
      mesh.visible = visible;
      const showCueSpecialGlow =
        b.owner === 'cue' &&
        Boolean(b.isTempCueClone || (b.ghostPassLeft ?? 0) > 0);
      if (ring) ring.visible = !b.pocketed && (b.owner !== 'cue' || showCueSpecialGlow);

      if (visible) {
        const scale = b.pocketed ? Math.max(0.15, 1 - b.pocketAnim * 0.85) : 1;
        mesh.scale.setScalar(b.radius * scale);
        mesh.position.set(b.x, b.radius + b.z, b.y);
        mesh.quaternion.set(b.qx, b.qy, b.qz, b.qw);

        const bMat = mesh.material as THREE.MeshLambertMaterial;
        if (b.owner === 'player') {
          bMat.emissive.setHex(0x104723);
        } else if (b.owner === 'enemy') {
          bMat.emissive.setHex(0x4f0e0e);
        } else if (b.owner === 'eight') {
          bMat.emissive.setHex(0x303036);
        } else {
          bMat.emissive.setHex(0x000000);
        }

        if (ring && ring.visible) {
          const glowPulse = 1 + Math.sin(this.elapsed * 4.2 + b.id * 0.9) * 0.07;
          const baseRadiusMult = b.owner === 'eight' && playerCleared ? 2.45 : 2.15;
          ring.scale.setScalar(b.radius * baseRadiusMult * glowPulse);
          ring.position.set(b.x, 0.55, b.y);
          const rMat = ring.material as THREE.MeshBasicMaterial;
          if (b.owner === 'player') {
            // Allied balls: vivid GREEN glow!
            rMat.color.setHex(0x22c55e);
          } else if (b.owner === 'enemy') {
            // Opponent balls: vivid RED glow!
            rMat.color.setHex(0xef4444);
          } else if (b.owner === 'eight') {
            // 8-Ball: pure WHITE glow!
            rMat.color.setHex(0xffffff);
          } else if (b.owner === 'cue') {
            // Spectral / Cloned Cue Ball: vivid CYAN-EMERALD glow!
            rMat.color.setHex(b.isTempCueClone ? 0x38bdf8 : 0x6ee7b7);
          }
        }
      }
    }

    for (const [id, mesh] of this.ballMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        this.disposeBallMesh(mesh);
        this.ballMeshes.delete(id);
        const r = this.ballRings.get(id);
        if (r) {
          this.scene.remove(r);
          (r.material as THREE.Material).dispose();
          this.ballRings.delete(id);
        }
      }
    }
  }

  public refreshBallTexture(ball: Ball): void {
    const mesh = this.ballMeshes.get(ball.id);
    if (mesh) {
      const mat = mesh.material as THREE.MeshLambertMaterial;
      mat.map?.dispose();
      mat.map = this.makeBallTexture(ball);
      mat.needsUpdate = true;
    }
  }

  public refreshBallTexturesByIds(balls: Ball[], ids: number[]): void {
    for (const id of ids) {
      const b = balls.find((x) => x.id === id);
      if (b) this.refreshBallTexture(b);
    }
  }

  public screenToTable(clientX: number, clientY: number): [number, number] | null {
    if (this.cachedW <= 0 || this.cachedH <= 0) return null;
    const loc = this.clientToLocal(clientX, clientY);
    const ndcX = (loc.x / this.cachedW) * 2 - 1;
    const ndcY = -(loc.y / this.cachedH) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.tablePlane, hit);
    if (!ok) return null;
    return [hit.x, hit.z];
  }

  public findClosestPocketAtScreen(
    clientX: number,
    clientY: number,
    pockets: PocketState[]
  ): PocketState | null {
    const pt = this.screenToTable(clientX, clientY);
    if (!pt) return null;
    let best: PocketState | null = null;
    let bestD = 58;
    for (const pk of pockets) {
      const d = Math.hypot(pk.x - pt[0], pk.y - pt[1]);
      if (d < bestD) {
        bestD = d;
        best = pk;
      }
    }
    return best;
  }

  public findSurfaceOrPocketAtScreen(
    clientX: number,
    clientY: number,
    state: RunState
  ):
    | { kind: 'pocket'; pocket: PocketState }
    | { kind: 'surface'; surface: SurfaceZone }
    | null {
    const pt = this.screenToTable(clientX, clientY);
    if (!pt) return null;
    for (const pk of state.pockets) {
      if (Math.hypot(pk.x - pt[0], pk.y - pt[1]) <= pk.radius * 1.55) {
        return { kind: 'pocket', pocket: pk };
      }
    }
    for (const sz of state.surfaces) {
      const nx = (pt[0] - sz.x) / (sz.rx + 10);
      const ny = (pt[1] - sz.y) / (sz.ry + 10);
      if (nx * nx + ny * ny <= 1.0) {
        return { kind: 'surface', surface: sz };
      }
    }
    return null;
  }

  private projectWorldPoint(wx: number, wy: number, wz: number): { x: number; y: number; visible: boolean } {
    this.projVec.set(wx, wy, wz);
    this.projVec.project(this.camera);
    return {
      x: (this.projVec.x * 0.5 + 0.5) * this.cachedW,
      y: (-this.projVec.y * 0.5 + 0.5) * this.cachedH,
      visible: this.projVec.z >= -1 && this.projVec.z <= 1,
    };
  }

  public findInspectableAtScreen(
    clientX: number,
    clientY: number,
    state: RunState
  ): SceneInspectableHit | null {
    // 1. Corner Chalk Cube
    if (this.isInteractiveChalkAtScreen(clientX, clientY)) {
      return { kind: 'chalk' };
    }

    // 2. 3D Trick Props on the wooden moldura
    const trick = this.findTrickPropAtScreen(clientX, clientY);
    if (trick) {
      return { kind: 'trick', actor: trick.actor, index: trick.index, id: trick.id };
    }

    const loc = this.clientToLocal(clientX, clientY);
    const pt = this.screenToTable(clientX, clientY);

    // 3. Any 3D Ball on the table (generous 26px mobile finger hit-box + table-plane check)
    let bestBall: Ball | null = null;
    let bestBallScore = 26;
    for (const b of state.balls) {
      if (b.pocketed) continue;
      const bp = this.projectTableToScreen(b.x, b.y, b.radius);
      const screenD = bp.visible ? Math.hypot(loc.x - bp.x, loc.y - bp.y) : 999;
      const planeD = pt ? Math.hypot(b.x - pt[0], b.y - pt[1]) : 999;
      const effD = Math.min(screenD, planeD <= b.radius * 2.25 ? (planeD / (b.radius * 2.25)) * 22 : 999);
      if (effD < bestBallScore) {
        bestBallScore = effD;
        bestBall = b;
      }
    }
    if (bestBall) {
      return { kind: 'ball', ball: bestBall };
    }

    if (pt) {
      // 4. Table Pin Obstacles (Bumpers / Spikes)
      for (const pin of state.tableDef.pins) {
        if (Math.hypot(pin.x - pt[0], pin.y - pt[1]) <= pin.radius + 16) {
          return { kind: 'pin', pin };
        }
      }

      // 5. All Pockets (Normal, Gold, Portal, Vortex, Jaw, Boarded, Padlocked)
      let bestPk: PocketState | null = null;
      let bestPkD = 999;
      for (const pk of state.pockets) {
        const d = Math.hypot(pk.x - pt[0], pk.y - pt[1]);
        if (d <= pk.radius * 1.65 && d < bestPkD) {
          bestPkD = d;
          bestPk = pk;
        }
      }
      if (bestPk) {
        return { kind: 'pocket', pocket: bestPk };
      }

      // 6. Table Stains & Surface Zones (Cerveja, Gelo, Lixa, Oleo)
      for (const sz of state.surfaces) {
        const nx = (pt[0] - sz.x) / (sz.rx + 10);
        const ny = (pt[1] - sz.y) / (sz.ry + 10);
        if (nx * nx + ny * ny <= 1.0) {
          return { kind: 'surface', surface: sz };
        }
      }

      // 7. Mutant Table Rails (Rubber / Spikes)
      if (state.tableDef.railKinds) {
        const poly = state.tableDef.polygon;
        for (let i = 0; i < poly.length; i++) {
          const rk = state.tableDef.railKinds[i];
          if (!rk || rk === 'normal') continue;
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          const abx = b[0] - a[0];
          const aby = b[1] - a[1];
          const lenSq = abx * abx + aby * aby;
          if (lenSq < 1) continue;
          const t = THREE.MathUtils.clamp(
            ((pt[0] - a[0]) * abx + (pt[1] - a[1]) * aby) / lenSq,
            0,
            1
          );
          const d = Math.hypot(pt[0] - (a[0] + abx * t), pt[1] - (a[1] + aby * t));
          if (d <= 20) {
            return { kind: 'rail', railKind: rk };
          }
        }
      }
    }

    // 8. 3D Skull Life Tokens & Coin Pile on wooden moldura
    const pLifeProj = this.projectWorldPoint(-195, 19, 178);
    if (pLifeProj.visible && Math.hypot(loc.x - pLifeProj.x, loc.y - pLifeProj.y) <= 32) {
      return { kind: 'lives', actor: 'player' };
    }
    const eLifeProj = this.projectWorldPoint(195, 19, -178);
    if (eLifeProj.visible && Math.hypot(loc.x - eLifeProj.x, loc.y - eLifeProj.y) <= 32) {
      return { kind: 'lives', actor: 'enemy' };
    }
    if (state.cash > 0) {
      const coinProj = this.projectWorldPoint(266, 16, 171);
      if (coinProj.visible && Math.hypot(loc.x - coinProj.x, loc.y - coinProj.y) <= 30) {
        return { kind: 'coins' };
      }
    }

    // 9. 3D Opponent Character in the boteco or at the table
    if (this.opponentGroup.visible) {
      const oppProj = this.projectWorldPoint(this.oppPosX, -5, this.oppPosZ);
      if (
        oppProj.visible &&
        Math.abs(loc.x - oppProj.x) <= 44 &&
        Math.abs(loc.y - oppProj.y) <= 74
      ) {
        return { kind: 'opponent' };
      }
    }

    // 10. Iconic 3D Boteco Props (Caramelo, Street Cat, Slot Machine, Bar Table)
    const props: { id: 'caramelo' | 'cat' | 'slot_machine' | 'bar_table'; pos: [number, number, number]; r: number }[] = [
      { id: 'caramelo', pos: [-205, -65, -326], r: 42 },
      { id: 'cat', pos: [295, 2, -246], r: 36 },
      { id: 'slot_machine', pos: [405, -34, -332], r: 46 },
      { id: 'bar_table', pos: [-372, -32, -268], r: 44 },
    ];
    for (const pr of props) {
      const pp = this.projectWorldPoint(pr.pos[0], pr.pos[1], pr.pos[2]);
      if (pp.visible && Math.hypot(loc.x - pp.x, loc.y - pp.y) <= pr.r) {
        return { kind: 'prop', propId: pr.id };
      }
    }

    return null;
  }

  public renderFrame(dt: number, state: RunState): void {
    this.elapsed += dt;
    this.postMat.uniforms.uTime.value = this.elapsed;

    for (const mx of this.mixers) {
      mx.update(dt);
    }

    if (this.ceilingFanProp) {
      this.ceilingFanProp.rotation.y += dt * 1.85;
      const fanDist = Math.hypot(
        this.camera.position.x + 165,
        this.camera.position.z + 140
      );
      const fanGoalY =
        this.camera.position.y > 235 || fanDist < 220 ? 520 : 245;
      this.ceilingFanCurY = THREE.MathUtils.lerp(
        this.ceilingFanCurY,
        fanGoalY,
        Math.min(1, dt * 8)
      );
      this.ceilingFanProp.position.y = this.ceilingFanCurY;
    }

    // Dynamic Overhead Billiard Luminaire Avoidance: hoists & sways out of sightlines and away from camera proximity!
    {
      const camPos = this.camera.position;
      const rayDir = new THREE.Vector3().subVectors(this.controls.target, camPos);
      const rayLen = Math.max(1, rayDir.length());
      rayDir.divideScalar(rayLen);

      let minRayDist = 9999;
      let minCamDist = 9999;
      for (const lx of [-145, 0, 145]) {
        const lampPt = new THREE.Vector3(lx, 376, 0);
        const toLamp = lampPt.clone().sub(camPos);
        const dCam = toLamp.length();
        if (dCam < minCamDist) minCamDist = dCam;
        const projT = toLamp.dot(rayDir);
        if (projT > -40 && projT < rayLen + 40) {
          const perp = toLamp.sub(rayDir.clone().multiplyScalar(projT)).length();
          if (perp < minRayDist) minRayDist = perp;
        }
      }

      const highAngleFactor = THREE.MathUtils.clamp((camPos.y - 230) / 180, 0, 1);
      const rayBlockFactor = THREE.MathUtils.clamp((195 - minRayDist) / 130, 0, 1);
      const proxFactor = THREE.MathUtils.clamp((330 - minCamDist) / 210, 0, 1);
      const avoid = Math.max(highAngleFactor * 0.85, rayBlockFactor, proxFactor);

      const awayX = Math.abs(camPos.x) > 10 ? -Math.sign(camPos.x) * 95 * avoid : 0;
      const awayZ = Math.abs(camPos.z) > 10 ? -Math.sign(camPos.z) * 115 * avoid : -95 * avoid;
      const liftY = avoid * 235;

      this.luminaireCurOffset.lerp(
        new THREE.Vector3(awayX, liftY, awayZ),
        Math.min(1, dt * 8.5)
      );
      this.luminaireGroup.position.copy(this.luminaireCurOffset);

      const steepTopFade = THREE.MathUtils.clamp((camPos.y - 460) / 120, 0, 1);
      const goalOpacity = THREE.MathUtils.clamp(
        1 - Math.max(rayBlockFactor * 0.88, proxFactor * 0.85, steepTopFade * 0.92),
        0.08,
        1
      );
      this.luminaireCurOpacity = THREE.MathUtils.lerp(
        this.luminaireCurOpacity,
        goalOpacity,
        Math.min(1, dt * 9)
      );
      this.luminaireGroup.visible = this.luminaireCurOpacity > 0.09;
      for (const m of this.luminaireMats) {
        m.opacity = this.luminaireCurOpacity;
      }
    }

    if (this.railCoinsProp) {
      const coinScale = THREE.MathUtils.clamp(0.45 + state.cash * 0.08, 0.4, 2.2);
      this.railCoinsProp.visible = state.cash > 0;
      this.railCoinsProp.scale.setScalar(coinScale);
    }

    // Flicker double billiard lamp + ominous red tint when Serra 2x is active!
    const flicker =
      0.96 +
      Math.sin(this.elapsed * 17.0) * 0.02 +
      (Math.random() < 0.025 ? -0.11 : 0);
    const mainLampHex = state.sawActiveTurns > 0 ? 0xff6b4a : 0xffcf87;
    this.spotLight.intensity = 11.2 * flicker;
    this.spotLight.color.setHex(mainLampHex);
    this.tableFocusLeft.intensity = 3.5 * flicker;
    this.tableFocusLeft.color.setHex(mainLampHex);
    this.tableFocusRight.intensity = 3.5 * flicker;
    this.tableFocusRight.color.setHex(mainLampHex);
    this.underTableLight.color.setHex(state.sawActiveTurns > 0 ? 0xff4d36 : 0xffb366);
    this.lampBulbMat.color.setHex(state.sawActiveTurns > 0 ? 0xff5533 : 0xffe8b0);

    if (this.tvLight) {
      this.tvLight.intensity = 1.6 + Math.sin(this.elapsed * 23.0) * 0.35;
    }
    if (this.slotMachineLight) {
      this.slotMachineLight.intensity = 1.4 + Math.sin(this.elapsed * 6.5) * 0.5;
    }

    for (const dw of this.drunkWalkers) {
      dw.root.position.x += dw.speed * dt;
      if (dw.speed > 0 && dw.root.position.x > -145) dw.root.position.x = -465;
      if (dw.speed < 0 && dw.root.position.x < -465) dw.root.position.x = -145;

      const stride = Math.sin(this.elapsed * 5.2 + dw.phase);
      if (dw.legL) dw.legL.rotation.x = stride * 0.55;
      if (dw.legR) dw.legR.rotation.x = -stride * 0.55;
      if (dw.armL) dw.armL.rotation.x = -stride * 0.32;
      if (dw.torso) dw.torso.rotation.z = Math.sin(this.elapsed * 2.7 + dw.phase) * 0.16;
    }

    const activeMods = state.turn === 'player' ? state.playerMods : state.enemyMods;
    const targetSmoke = activeMods.blindSmoke ? 1.0 : 0.0;
    this.postMat.uniforms.uSmoke.value +=
      (targetSmoke - this.postMat.uniforms.uSmoke.value) * Math.min(1, dt * 4);

    const targetSway =
      state.turn === 'player' && state.playerMods.drankThisTurn ? 1.0 : 0.0;
    this.postMat.uniforms.uSway.value +=
      (targetSway - this.postMat.uniforms.uSway.value) * Math.min(1, dt * 4);

    if (this.flashIntensity > 0) {
      this.flashIntensity = Math.max(0, this.flashIntensity - dt * 2.8);
    }
    this.postMat.uniforms.uFlash.value = this.flashIntensity;

    for (const pk of state.pockets) {
      const lockGrp = this.pocketLockMeshes.get(pk.id);
      if (lockGrp) lockGrp.visible = pk.lockedTurns > 0;
      const boardGrp = this.pocketBoardMeshes.get(pk.id);
      if (boardGrp) boardGrp.visible = pk.kind === 'boarded' && !pk.boardBroken;
    }

    for (const sp of this.pocketSpecialRims) {
      const dir = sp.kind === 'vortex' ? -2.8 : sp.kind === 'portal' ? 2.2 : 0.9;
      sp.mesh.rotation.z = this.elapsed * dir + sp.phase;
      const pulse = 1 + Math.sin(this.elapsed * 4.8 + sp.phase) * 0.12;
      sp.mesh.scale.setScalar(pulse);
    }

    for (let i = 0; i < this.playerFuseMats.length; i++) {
      this.playerFuseMats[i].color.setHex(i < state.playerLives ? 0x4ade80 : 0x1c1917);
    }
    for (let i = 0; i < this.enemyFuseMats.length; i++) {
      this.enemyFuseMats[i].color.setHex(i < state.enemyLives ? 0xef4444 : 0x1c1917);
    }

    // Sync & animate upright 3D Trick Props on the table moldura (Green aura = Player, Red aura = Opponent)
    this.syncTrickProps(state.playerItems, state.enemyItems);
    const updateTrickSide = (entries: (TrickPropEntry3D | null)[], isPlayer: boolean) => {
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!e) continue;
        if (e.dropAnim > 0) {
          e.dropAnim = Math.max(0, e.dropAnim - dt * 2.2);
          const t = 1 - e.dropAnim;
          const bounce = t < 0.72 ? (1 - t / 0.72) * 48 : Math.sin(((t - 0.72) / 0.28) * Math.PI) * 6.5;
          e.prop.position.y = bounce;
          if (!e.landedBurstDone && t >= 0.72) {
            e.landedBurstDone = true;
            this.spawnBurst(
              e.slotPos.x,
              e.slotPos.z,
              isPlayer ? '#22c55e' : '#ef4444',
              12
            );
          }
        } else {
          e.prop.position.y = Math.sin(this.elapsed * 2.8 + i * 1.1) * 0.65;
        }
        e.prop.rotation.y = Math.sin(this.elapsed * 1.4 + i * 0.9) * 0.22;
        const pulse = 1 + Math.sin(this.elapsed * 4.5 + i * 1.3) * 0.1;
        e.auraDisc.scale.setScalar(16.5 * pulse);
        (e.auraBeam.material as THREE.MeshBasicMaterial).opacity =
          0.2 + Math.sin(this.elapsed * 4.5 + i * 1.3) * 0.07;
      }
    };
    updateTrickSide(this.playerTrickEntries, true);
    updateTrickSide(this.enemyTrickEntries, false);

    for (let i = this.trickBurstAnims.length - 1; i >= 0; i--) {
      const b = this.trickBurstAnims[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.disposeTrickRoot(b.root);
        this.trickBurstAnims.splice(i, 1);
      } else {
        this.updateItemUseAnim(b, dt);
      }
    }

    this.syncBalls(state.balls);
    const cueBall = state.balls.find((b) => b.owner === 'cue' && !b.pocketed);

    // Ball-in-Hand pulsing cyan halo around cue ball
    if (cueBall && state.phase === 'player_aim' && state.ballInHand) {
      this.ballInHandRing.visible = true;
      this.ballInHandRing.position.set(cueBall.x, 0.9, cueBall.y);
      const pulse = 1 + Math.sin(this.elapsed * 7) * 0.12;
      this.ballInHandRing.scale.setScalar(pulse);
    } else {
      this.ballInHandRing.visible = false;
    }

    // Opponent ALWAYS present in the boteco: stands back off-table on Player's turn, steps up on Enemy's turn, and sidesteps away whenever the Player/Camera approaches!
    if (this.currentOppId !== state.opponent.id) {
      this.rebuildOpponent(state.opponent);
    }
    if (this.opponentGroup.children.length > 0) {
      this.opponentGroup.visible = true;
      const isEnemyTurn = state.turn === 'enemy';
      if (this.oppStandbyCue) {
        this.oppStandbyCue.visible = !isEnemyTurn;
      }

      let goalX = isEnemyTurn
        ? cueBall
          ? THREE.MathUtils.clamp(cueBall.x * 0.62, -200, 200)
          : 0
        : 96 + Math.sin(this.elapsed * 0.42) * 14;
      let goalZ = isEnemyTurn ? -220 : -318;

      const camX = this.camera.position.x;
      const camZ = this.camera.position.z;

      // 1. Direct proximity repulsion + lateral sidestep if camera/player walks near the opponent!
      const dxCam = goalX - camX;
      const dzCam = goalZ - camZ;
      const distCam = Math.hypot(dxCam, dzCam);
      const safeRadius = 235;
      if (distCam < safeRadius) {
        const inv = distCam > 1 ? 1 / distCam : 1;
        const ux = distCam > 1 ? dxCam * inv : 1;
        const uz = distCam > 1 ? dzCam * inv : 0;
        const push = (safeRadius - distCam) * 1.18;
        // Choose lateral direction toward open room interior rather than wall corner
        const latSign = goalX > 40 ? -1 : 1;
        const perpX = -uz * latSign;
        const perpZ = ux * latSign;
        goalX += ux * push + perpX * push * 0.82;
        goalZ += uz * push + perpZ * push * 0.55;
      }

      // 2. Camera-to-table sightline clearance (so from NORTE or back angles he steps aside out of the shot!)
      const ray2X = this.controls.target.x - camX;
      const ray2Z = this.controls.target.z - camZ;
      const ray2LenSq = ray2X * ray2X + ray2Z * ray2Z;
      if (ray2LenSq > 100) {
        const t = ((goalX - camX) * ray2X + (goalZ - camZ) * ray2Z) / ray2LenSq;
        if (t > 0.04 && t < 0.96) {
          const closeX = camX + ray2X * t;
          const closeZ = camZ + ray2Z * t;
          const perpDist = Math.hypot(goalX - closeX, goalZ - closeZ);
          if (perpDist < 140) {
            const sideDir = goalX >= closeX ? 1 : -1;
            goalX = closeX + sideDir * 150;
          }
        }
      }

      // 3. Keep inside boteco walls and outside the solid pool table moldura!
      goalX = THREE.MathUtils.clamp(goalX, -395, 345);
      goalZ = THREE.MathUtils.clamp(goalZ, -352, 285);
      if (Math.abs(goalX) < 366 && Math.abs(goalZ) < 216) {
        const penX = 366 - Math.abs(goalX);
        const penZ = 216 - Math.abs(goalZ);
        if (penZ <= penX) {
          goalZ = goalZ <= 0 ? -216 : 216;
        } else {
          goalX = goalX >= 0 ? 366 : -366;
        }
      }

      const stepDx = goalX - this.oppPosX;
      const stepDz = goalZ - this.oppPosZ;
      const rem = Math.hypot(stepDx, stepDz);
      const maxWalk = 190 * dt;
      const isWalking = rem > 3.5;

      if (rem > 0.5) {
        const ratio = Math.min(1, maxWalk / rem);
        this.oppPosX += stepDx * ratio;
        this.oppPosZ += stepDz * ratio;
      }

      if (isWalking) {
        this.oppWalkPhase += Math.min(rem, maxWalk) * 0.085;
      }

      // Face table / cue ball (or look toward player if player walked close in 1P), blended with walking heading
      const playerVeryClose = Math.hypot(camX - this.oppPosX, camZ - this.oppPosZ) < 260 && this.camera.position.y < 140;
      const lookTx = playerVeryClose ? camX : cueBall ? cueBall.x * 0.5 : 0;
      const lookTz = playerVeryClose ? camZ : cueBall ? cueBall.y * 0.35 : 0;
      const faceTableYaw = Math.atan2(lookTx - this.oppPosX, lookTz - this.oppPosZ);
      const walkYaw = isWalking ? Math.atan2(stepDx, stepDz) : faceTableYaw;

      let targetYaw = faceTableYaw;
      if (isWalking && rem > 18) {
        let diff = walkYaw - faceTableYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        targetYaw = faceTableYaw + diff * 0.55;
      }
      let yawDelta = targetYaw - this.oppYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      this.oppYaw += yawDelta * Math.min(1, dt * 8.5);

      const walkBob = isWalking
        ? Math.abs(Math.sin(this.oppWalkPhase)) * 2.6
        : Math.sin(this.elapsed * 2.2) * 1.4;
      this.opponentGroup.position.set(this.oppPosX, walkBob, this.oppPosZ);
      this.opponentGroup.rotation.y = this.oppYaw;

      // Animate legs & arms during stride, plus shot gesture
      const legSwing = isWalking ? Math.sin(this.oppWalkPhase) * 0.46 : 0;
      if (this.oppLegLNode) {
        const qL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), legSwing);
        this.oppLegLNode.quaternion.copy(this.oppLegLRestQuat).multiply(qL);
      }
      if (this.oppLegRNode) {
        const qR = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -legSwing);
        this.oppLegRNode.quaternion.copy(this.oppLegRRestQuat).multiply(qR);
      }

      if (this.oppHeadNode) {
        let headDiff = faceTableYaw - this.oppYaw;
        while (headDiff > Math.PI) headDiff -= Math.PI * 2;
        while (headDiff < -Math.PI) headDiff += Math.PI * 2;
        this.oppHeadNode.rotation.y = THREE.MathUtils.clamp(headDiff * 0.65, -0.52, 0.52);
      }

      if (this.oppActionTimer > 0) {
        this.oppActionTimer = Math.max(0, this.oppActionTimer - dt);
        if (this.oppArmRNode) {
          const lift = Math.sin((this.oppActionTimer / 0.8) * Math.PI) * 0.55;
          const qLift = new THREE.Quaternion().setFromAxisAngle(
            new THREE.Vector3(1, 0, 0),
            -lift
          );
          this.oppArmRNode.quaternion.copy(this.oppArmRRestQuat).multiply(qLift);
        }
      } else if (this.oppArmRNode) {
        const armSwing = isWalking ? -legSwing * 0.55 : 0;
        const qArm = new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          armSwing
        );
        this.oppArmRNode.quaternion.copy(this.oppArmRRestQuat).multiply(qArm);
      }
    }

    const showCue =
      cueBall !== undefined &&
      (state.phase === 'player_aim' ||
        state.phase === 'enemy_thinking' ||
        state.phase === 'title');
    const isEnemyTelegraph =
      cueBall !== undefined && state.phase === 'enemy_thinking';
    const showAim =
      cueBall !== undefined &&
      ((state.phase === 'player_aim' && !state.playerMods.blindSmoke) ||
        isEnemyTelegraph);

    this.cueGroup.visible = showCue;
    this.aimGroup.visible = showAim;

    if (showCue && cueBall) {
      const cueDef = CUES[state.cues[state.activeCueIdx] ?? 'bar'];
      const stickHex =
        state.phase === 'enemy_thinking'
          ? '#3f3f46'
          : this.resolveCueWrapColor(state.cosmetics.cueWrap, cueDef.color);
      let tipHex =
        state.phase === 'enemy_thinking'
          ? '#ef4444'
          : this.resolveChalkColor(state.cosmetics.chalkTint, cueDef.tipColor);
      if (this.chalkSheenTimer > 0 && state.phase === 'player_aim') {
        this.chalkSheenTimer = Math.max(0, this.chalkSheenTimer - dt);
        if (Math.sin(this.elapsed * 14) > 0.2) {
          tipHex = '#93c5fd';
        }
      }
      (this.cueStickMesh.material as THREE.MeshLambertMaterial).color.set(stickHex);
      (this.cueTipMesh.material as THREE.MeshBasicMaterial).color.set(tipHex);

      const enemyPullAnim = isEnemyTelegraph
        ? 0.24 + Math.sin(this.elapsed * 5.2) * 0.14
        : state.pullPower;
      const pullback = 11 + enemyPullAnim * 86;
      const cosA = Math.cos(state.aimAngle);
      const sinA = Math.sin(state.aimAngle);

      this.cueGroup.position.set(
        cueBall.x - cosA * pullback + sinA * state.spinSide * 3.4,
        cueBall.radius + 2.5 + state.spinTop * 3.4,
        cueBall.y - sinA * pullback - cosA * state.spinSide * 3.4
      );
      this.cueGroup.rotation.set(0, -state.aimAngle, -0.085);

      // Update Angry Birds-style 3D Slingshot Elastic Tension Bands when pulling cue back!
      const showSlingshot = state.phase === 'player_aim' && state.pullPower > 0.02;
      this.slingshotBandL.visible = showSlingshot;
      this.slingshotBandR.visible = showSlingshot;
      if (showSlingshot) {
        const perpX = -sinA;
        const perpZ = cosA;
        const spread = cueBall.radius * 1.48;
        const bandY = cueBall.radius + 1.5;
        const pouchX = cueBall.x - cosA * (pullback + 4);
        const pouchZ = cueBall.y - sinA * (pullback + 4);

        const bandCol =
          state.pullPower > 0.72
            ? 0xef4444
            : state.pullPower > 0.38
            ? 0xf97316
            : 0xfacc15;
        this.slingshotBandMat.color.setHex(bandCol);

        const posL = this.slingshotBandL.geometry.attributes.position as THREE.BufferAttribute;
        posL.setXYZ(0, cueBall.x + perpX * spread, bandY, cueBall.y + perpZ * spread);
        posL.setXYZ(1, pouchX + perpX * 2.2, bandY + 1.2, pouchZ + perpZ * 2.2);
        posL.needsUpdate = true;

        const posR = this.slingshotBandR.geometry.attributes.position as THREE.BufferAttribute;
        posR.setXYZ(0, cueBall.x - perpX * spread, bandY, cueBall.y - perpZ * spread);
        posR.setXYZ(1, pouchX - perpX * 2.2, bandY + 1.2, pouchZ - perpZ * 2.2);
        posR.needsUpdate = true;
      }

      if (this.aimGroup.visible) {
        if (isEnemyTelegraph) {
          // Slay-the-Spire / 8-Ball-Pool Rival Intent Telegraph: pulsing crimson aim ray showing rival's intended line!
          const telePreview = computeAimPreview(
            cueBall,
            state.aimAngle,
            state.balls,
            state.tableDef,
            265,
            0,
            0,
            0,
            state.pockets,
            state.surfaces,
            1.0,
            0.6
          );
          const pulseRed = Math.sin(this.elapsed * 14) > 0 ? 0xff4d4d : 0xb91c1c;
          this.aimLineMat.color.setHex(pulseRed);
          (this.ghostRing.material as THREE.MeshBasicMaterial).color.setHex(0xef4444);

          const aimPos = this.aimLine.geometry.attributes.position as THREE.BufferAttribute;
          const pts = telePreview.curvePoints;
          const count = Math.min(MAX_AIM_VERTS, pts.length);
          for (let idx = 0; idx < MAX_AIM_VERTS; idx++) {
            const pt = pts[Math.min(count - 1, idx)];
            aimPos.setXYZ(idx, pt[0], cueBall.radius, pt[1]);
          }
          this.aimLine.geometry.setDrawRange(0, count);
          aimPos.needsUpdate = true;

          const withinTele = telePreview.impactDist <= 266.5;
          this.ghostRing.visible = withinTele;
          if (withinTele) {
            this.ghostRing.position.set(telePreview.cueEndX, 1.2, telePreview.cueEndY);
          }
          this.targetLine.visible = false;
          this.cueDeflectLine.visible = false;
        } else {
          const hasGlassEye = state.relics.includes('glass_eye');
          const mult = hasGlassEye ? 1.75 : 1.0;
          const maxGuide = cueDef.guideLength * mult;
          const preview = computeAimPreview(
            cueBall,
            state.aimAngle,
            state.balls,
            state.tableDef,
            maxGuide,
            cueDef.postGuideLength * mult,
            state.spinTop * cueDef.spinMult,
            state.spinSide * cueDef.spinMult,
            state.pockets,
            state.surfaces,
            cueDef.cueMassMult,
            state.pullPower,
            state.playerMods.ghostCuePass
          );

          const playerBallsLeft = state.balls.some((b) => b.owner === 'player' && !b.pocketed);
          const legalTargetOwner = playerBallsLeft ? 'player' : 'eight';
          const isBreakLegal =
            state.isBreakShot &&
            preview.hitBall !== null &&
            preview.hitBall.owner !== 'eight';
          const isLegalHit =
            !preview.hitSpikeHazard &&
            preview.hitBall !== null &&
            (isBreakLegal ||
              preview.hitBall.owner === legalTargetOwner ||
              preview.hitBall.mutation === 'ghost');

          const lineColor = isLegalHit ? 0xfde047 : 0xef4444;
          this.aimLineMat.color.setHex(lineColor);
          (this.ghostRing.material as THREE.MeshBasicMaterial).color.setHex(lineColor);

          // Update curved multi-vertex aim line (clipped visually to maxGuide!)
          const aimPos = this.aimLine.geometry.attributes.position as THREE.BufferAttribute;
          const pts = preview.curvePoints;
          const count = Math.min(MAX_AIM_VERTS, pts.length);
          for (let idx = 0; idx < MAX_AIM_VERTS; idx++) {
            const pt = pts[Math.min(count - 1, idx)];
            aimPos.setXYZ(idx, pt[0], cueBall.radius, pt[1]);
          }
          this.aimLine.geometry.setDrawRange(0, count);
          aimPos.needsUpdate = true;

          // Only reveal impact ghost ring & post-impact vectors if contact is within cue's guide range!
          const withinGuide = preview.impactDist <= maxGuide + 1.5;
          this.ghostRing.visible = withinGuide;
          if (withinGuide) {
            this.ghostRing.position.set(preview.cueEndX, 1.2, preview.cueEndY);
          }

          const showPostVectors = withinGuide && preview.hitBall !== null;
          this.targetLine.visible = showPostVectors;
          this.cueDeflectLine.visible = showPostVectors;
          if (showPostVectors && preview.hitBall) {
            const tPos = this.targetLine.geometry.attributes.position as THREE.BufferAttribute;
            tPos.setXYZ(0, preview.hitBall.x, preview.hitBall.radius, preview.hitBall.y);
            tPos.setXYZ(1, preview.targetEndX, preview.hitBall.radius, preview.targetEndY);
            tPos.needsUpdate = true;

            this.cueDeflectMat.color.setHex(preview.cueScratchRisk ? 0xef4444 : 0x38bdf8);
            const dPos = this.cueDeflectLine.geometry.attributes.position as THREE.BufferAttribute;
            dPos.setXYZ(0, preview.cueEndX, cueBall.radius, preview.cueEndY);
            dPos.setXYZ(1, preview.cueDeflectX, cueBall.radius, preview.cueDeflectY);
            dPos.needsUpdate = true;
          }
        }
      }
    }

    // Interactive Corner Chalk Cube animation (leaps to cue tip, twists & puffs blue chalk dust, returns to corner!)
    if (this.chalkHaloMesh) {
      this.chalkHaloMesh.visible = this.chalkAnimTimer <= 0 && state.phase === 'player_aim';
      const hPulse = 1 + Math.sin(this.elapsed * 4.5) * 0.14;
      this.chalkHaloMesh.scale.setScalar(hPulse);
    }
    if (this.chalkAnimTimer > 0) {
      this.chalkAnimTimer = Math.max(0, this.chalkAnimTimer - dt);
      const progress = 1 - this.chalkAnimTimer / 0.88;
      if (cueBall && this.cueGroup.visible) {
        const cosA = Math.cos(state.aimAngle);
        const sinA = Math.sin(state.aimAngle);
        const tipX = cueBall.x - cosA * 12;
        const tipY = cueBall.radius + 4;
        const tipZ = cueBall.y - sinA * 12;

        let blend = 0;
        if (progress < 0.25) {
          blend = progress / 0.25;
        } else if (progress < 0.75) {
          blend = 1.0;
          if (!this.chalkDustSpawned && progress >= 0.42) {
            this.chalkDustSpawned = true;
            const cHex = this.resolveChalkColor(state.cosmetics.chalkTint, '#3b82f6');
            this.spawnBurst(tipX, tipZ, cHex, 14);
          }
        } else {
          blend = 1 - (progress - 0.75) / 0.25;
        }

        const arcLift = Math.sin(blend * Math.PI) * 18;
        this.interactiveChalkGroup.position.set(
          THREE.MathUtils.lerp(this.chalkHomePos.x, tipX, blend),
          THREE.MathUtils.lerp(this.chalkHomePos.y, tipY - 3, blend) + arcLift,
          THREE.MathUtils.lerp(this.chalkHomePos.z, tipZ, blend)
        );
        if (progress >= 0.25 && progress < 0.75) {
          this.interactiveChalkGroup.rotation.set(
            Math.sin(progress * 42) * 0.5,
            progress * 22,
            Math.cos(progress * 36) * 0.5
          );
        } else {
          this.interactiveChalkGroup.rotation.set(0, 0.35, 0);
        }
      }
      if (this.chalkAnimTimer <= 0) {
        this.interactiveChalkGroup.position.copy(this.chalkHomePos);
        this.interactiveChalkGroup.rotation.set(0, 0.35, 0);
      }
    }

    if (this.snapTransition > 0.001) {
      const k = Math.min(1, dt * 11);
      this.camera.position.lerp(this.snapGoalPos, k);
      this.controls.target.lerp(this.snapGoalTarget, k);
      if (this.camera.position.distanceTo(this.snapGoalPos) < 1.5) {
        this.snapTransition = 0;
      }
    } else if (this.activeSnap === 'cue' && cueBall && state.phase === 'player_aim') {
      const cosA = Math.cos(state.aimAngle);
      const sinA = Math.sin(state.aimAngle);
      this.controls.target.lerp(
        new THREE.Vector3(cueBall.x + cosA * 42, 10, cueBall.y + sinA * 42),
        Math.min(1, dt * 10)
      );
      this.camera.position.lerp(
        new THREE.Vector3(cueBall.x - cosA * 185, 86, cueBall.y - sinA * 185),
        Math.min(1, dt * 10)
      );
    }

    if (!this.walkFirstPerson) {
      this.controls.update();
    }
    this.backWallGroup.visible = this.camera.position.z > -365;

    const savedX = this.camera.position.x;
    const savedY = this.camera.position.y;
    if (this.shakeIntensity > 0.05) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.max(0, 1 - dt * 9);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      } else {
        p.vy -= 360 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(1, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.scale.setScalar(1 - p.life / p.maxLife);
      }
    }

    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);

    this.camera.position.x = savedX;
    this.camera.position.y = savedY;
  }

  private clearGroup(grp: THREE.Group): void {
    // Protect cached GLTF geometries/textures in opponentGroup while still disposing cloned opponent materials!
    const isOpponentGrp = grp === this.opponentGroup;
    while (grp.children.length > 0) {
      const child = grp.children[0];
      grp.remove(child);
      child.traverse((node) => {
        const m = node as THREE.Mesh;
        if (m.isMesh) {
          if (
            !isOpponentGrp &&
            m.geometry &&
            m.geometry !== this.sharedBallGeo &&
            m.geometry !== this.sharedRingGeo &&
            m.geometry !== this.particleGeo
          ) {
            m.geometry.dispose();
          }
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) {
            if (!mat) continue;
            if (!isOpponentGrp) {
              const std = mat as THREE.MeshLambertMaterial;
              if (std.map && std.map !== this.sharedBallGlowTex) {
                std.map.dispose();
              }
            }
            mat.dispose();
          }
        }
      });
    }
  }
}
