import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  evaluateKneeActivityCycle,
  evaluateKneeBiomechanics,
} from '../biomechanics/knee.ts';
import {
  evaluateShoulderActivityCycle,
  evaluateShoulderBiomechanics,
} from '../biomechanics/shoulder.ts';
import { evaluateSportFrame, SPORT_CONFIGS } from '../biomechanics/sports.ts';
import type {
  Anthropometry,
  BodyLayerMode,
  CameraFocusTarget,
  DerivedAnthropometry,
  JointId,
  JointSide,
  KneeBiomechanicsResult,
  KneeStateInput,
  KneeStructureId,
  ShoulderBiomechanicsResult,
  ShoulderStateInput,
  ShoulderStructureId,
  SportFrameMetrics,
  SportId,
  ViewMode,
} from '../biomechanics/types.ts';
import type { HeroCalloutsFrame } from '../components/JointCalloutsOverlay.tsx';
import { loadKinesisGlbAssets } from './glbAssets.ts';
import { createKneeRig, type KneeRig } from './kneeModel.ts';
import { createShoulderRig, type ShoulderRig } from './shoulderModel.ts';
import { createStudioHdriEnvironment } from './studioEnv.ts';
import { createProceduralTextures, type ProceduralTextureSet } from './textures.ts';
import {
  createWholeBodyRig,
  type HeroJointWorldPositions,
  type WholeBodyRig,
} from './wholeBodyModel.ts';

export type PickResult =
  | { pickType: 'joint'; jointId: JointId; side: JointSide }
  | { pickType: 'knee'; structureId: KneeStructureId }
  | { pickType: 'shoulder'; structureId: ShoulderStructureId };

export interface SceneRenderState {
  mode: ViewMode;
  bodyLayer?: BodyLayerMode;
  cameraFocus?: CameraFocusTarget;
  sportMetrics: SportFrameMetrics;
  anthropometry: Anthropometry;
  derivedAnthro: DerivedAnthropometry;
  kneeBio: KneeBiomechanicsResult;
  shoulderBio: ShoulderBiomechanicsResult;
  xray: boolean;
  exploded: boolean;
  isolateDeep: boolean;
  showLiveJoints: boolean;
  liveKneeXray: boolean;
  liveShoulderDeep: boolean;
  liveShoulderXray: boolean;
  selectedJoint: { id: JointId; side: JointSide } | null;
  selectedKneeStructure: KneeStructureId | null;
  selectedShoulderStructure: ShoulderStructureId | null;
  panelCollapsed: boolean;
  isPlaying: boolean;
  speed: number;
}

export interface HudSyncPayload {
  phase?: number;
  kneeInput?: KneeStateInput;
  shoulderInput?: ShoulderStateInput;
}

interface ViewportRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PipOrbitState {
  az: number;
  pol: number;
  dist: number;
}

const DEFAULT_KNEE_PIP_ORBIT: PipOrbitState = { az: 0.62, pol: 1.46, dist: 2.75 };
const DEFAULT_SHOULDER_PIP_ORBIT: PipOrbitState = { az: -0.38, pol: 1.42, dist: 3.55 };
const KNEE_PIP_TARGET = new THREE.Vector3(0, 1.15, 0);
const SHOULDER_PIP_TARGET = new THREE.Vector3(-0.08, 1.22, 0);

function createStudioBackdropTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#070b14');
  grad.addColorStop(0.42, '#101a2d');
  grad.addColorStop(0.62, '#142238');
  grad.addColorStop(1.0, '#060910');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  const glow = ctx.createRadialGradient(128, 118, 6, 128, 118, 115);
  glow.addColorStop(0, 'rgba(34, 211, 238, 0.14)');
  glow.addColorStop(0.5, 'rgba(30, 58, 138, 0.08)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function pointInRect(px: number, py: number, r: ViewportRect | null): boolean {
  if (!r) return false;
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function isObjectChainVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

export class SceneController {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly kneePipCamera: THREE.PerspectiveCamera;
  private readonly shoulderPipCamera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly textures: ProceduralTextureSet;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;
  private readonly backdropTex: THREE.CanvasTexture;
  private readonly backdropGeo: THREE.BufferGeometry;
  private readonly backdropMat: THREE.Material;
  private readonly wholeBodyRig: WholeBodyRig;
  private kneeRig: KneeRig | null = null;
  private shoulderRig: ShoulderRig | null = null;
  private loadedKneeGlb: GLTF | null = null;
  private loadedShoulderGlb: GLTF | null = null;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly pedestalGroup: THREE.Group;
  private readonly pedestalGeos: THREE.BufferGeometry[] = [];
  private readonly pedestalMats: THREE.Material[] = [];
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly onPick: (pick: PickResult | null) => void;
  private readonly onHudSync: (payload: HudSyncPayload) => void;

  private mode: ViewMode = 'whole-body';
  private cameraFocus: CameraFocusTarget = 'body';
  private camTransitionActive = false;
  private readonly camDesiredPos = new THREE.Vector3();
  private readonly camDesiredTarget = new THREE.Vector3();
  private readonly heroJointsScratch: HeroJointWorldPositions = {
    leftShoulder: new THREE.Vector3(),
    rightShoulder: new THREE.Vector3(),
    leftKnee: new THREE.Vector3(),
    rightKnee: new THREE.Vector3(),
    pelvis: new THREE.Vector3(),
  };
  private readonly projScratch = new THREE.Vector3();
  private readonly focusMidScratch = new THREE.Vector3();
  private readonly focusDeltaScratch = new THREE.Vector3();
  private readonly calloutFrameScratch: HeroCalloutsFrame = {
    stageW: 0,
    stageH: 0,
    rightSafeX: 0,
    shoulder: {
      visible: false,
      x: 0,
      y: 0,
      otherX: 0,
      otherY: 0,
      otherVisible: false,
      otherPct: 0,
      side: 'right',
      loadPct: 0,
      leftPct: 0,
      rightPct: 0,
      angleDeg: 0,
      compressionKn: 0,
    },
    knee: {
      visible: false,
      x: 0,
      y: 0,
      otherX: 0,
      otherY: 0,
      otherVisible: false,
      otherPct: 0,
      side: 'right',
      loadPct: 0,
      leftPct: 0,
      rightPct: 0,
      angleDeg: 0,
      compressionKn: 0,
    },
  };
  private onJointCallouts: ((frame: HeroCalloutsFrame | null) => void) | null = null;
  private panelCollapsed = false;
  private showLiveJoints = true;
  private isPlaying = true;
  private speed = 1;
  private livePhase = 0.45;
  private liveKneeCycle = 0.35;
  private liveShoulderCycle = 0.35;
  private lastRenderedSportMetrics: SportFrameMetrics | null = null;
  private lastRenderedKneeBio: KneeBiomechanicsResult | null = null;
  private lastRenderedShoulderBio: ShoulderBiomechanicsResult | null = null;
  private demoModeActive = false;
  private explodedTarget = 0;
  private explodedCurrent = 0;
  private rafId: number | null = null;
  private inFrame = false;
  private lastTickMs = 0;
  private lastHudSyncMs = 0;
  private needsRender = true;
  private controlsActive = false;
  private pointerDownPos = { x: 0, y: 0 };
  private lastDragPos = { x: 0, y: 0 };
  private activePipDrag: 'knee' | 'shoulder' | null = null;
  private activePipPointerId: number | null = null;
  private kneePipOrbit: PipOrbitState = { ...DEFAULT_KNEE_PIP_ORBIT };
  private shoulderPipOrbit: PipOrbitState = { ...DEFAULT_SHOULDER_PIP_ORBIT };
  private kneeInsetEl: HTMLElement | null = null;
  private shoulderInsetEl: HTMLElement | null = null;
  private cachedKneeRect: ViewportRect | null = null;
  private cachedShoulderRect: ViewportRect | null = null;
  private latestState: SceneRenderState | null = null;
  private disposed = false;

  constructor(
    container: HTMLElement,
    onPick: (pick: PickResult | null) => void,
    onHudSync: (payload: HudSyncPayload) => void
  ) {
    this.container = container;
    this.onPick = onPick;
    this.onHudSync = onHudSync;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b13);
    this.scene.fog = new THREE.FogExp2(0x080d17, 0.055);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 60);
    this.kneePipCamera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
    this.shoulderPipCamera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
    this.syncPipCameras();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Bespoke Photographic Multi-Softbox Studio HDRI Environment via PMREM
    this.envRenderTarget = createStudioHdriEnvironment(this.renderer);
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.78;

    // Subtle Studio Cyclorama Backdrop Sphere
    this.backdropTex = createStudioBackdropTexture();
    this.backdropGeo = new THREE.SphereGeometry(22, 24, 16);
    this.backdropMat = new THREE.MeshBasicMaterial({
      map: this.backdropTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.scene.add(new THREE.Mesh(this.backdropGeo, this.backdropMat));

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 8.0;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.addEventListener('start', () => {
      this.controlsActive = true;
      this.camTransitionActive = false;
      this.requestRender();
    });
    this.controls.addEventListener('end', () => {
      this.controlsActive = false;
      this.requestRender();
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
    });

    // Cinematic Medical Studio 4-Point Lighting (crisp 2048x2048 PCFSoft shadow map!)
    const hemi = new THREE.HemisphereLight(0xe6f4ff, 0x162033, 0.68);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e2, 2.35);
    this.keyLight = keyLight;
    keyLight.position.set(3.2, 5.2, 3.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 1.0;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -1.85;
    keyLight.shadow.camera.right = 1.85;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -0.6;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.012;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.55);
    rimLight.position.set(-3.4, 3.2, -3.2);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xc7dfff, 0.72);
    fillLight.position.set(-2.8, 1.6, 2.8);
    this.scene.add(fillLight);

    const underLight = new THREE.DirectionalLight(0x64748b, 0.36);
    underLight.position.set(0.4, -2.5, 1.8);
    this.scene.add(underLight);

    this.textures = createProceduralTextures();

    // Precision Studio Radial Pedestal Platform
    this.pedestalGroup = new THREE.Group();
    const topDiskGeo = new THREE.CylinderGeometry(2.15, 2.22, 0.055, 64);
    const topDiskMat = new THREE.MeshStandardMaterial({
      map: this.textures.floorMap,
      roughness: 0.42,
      metalness: 0.35,
    });
    const topDisk = new THREE.Mesh(topDiskGeo, topDiskMat);
    topDisk.position.y = -0.028;
    topDisk.receiveShadow = true;
    this.pedestalGroup.add(topDisk);

    const rimGeo = new THREE.TorusGeometry(2.16, 0.014, 10, 72);
    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.7,
    });
    const rimRing = new THREE.Mesh(rimGeo, rimMat);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.002;
    this.pedestalGroup.add(rimRing);

    const outerFloorGeo = new THREE.CircleGeometry(12, 40);
    const outerFloorMat = new THREE.MeshStandardMaterial({
      color: 0x070b12,
      roughness: 0.85,
      metalness: 0.1,
    });
    const outerFloor = new THREE.Mesh(outerFloorGeo, outerFloorMat);
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.056;
    outerFloor.receiveShadow = true;
    this.pedestalGroup.add(outerFloor);

    this.pedestalGeos.push(topDiskGeo, rimGeo, outerFloorGeo);
    this.pedestalMats.push(topDiskMat, rimMat, outerFloorMat);
    this.scene.add(this.pedestalGroup);

    this.wholeBodyRig = createWholeBodyRig(this.textures);
    this.scene.add(this.wholeBodyRig.root);

    // Load Blender-sculpted Photorealistic Human & Real Z-Anatomy MRI Skeleton/Muscles/Joint GLBs asynchronously!
    void loadKinesisGlbAssets((key, gltf) => {
      if (this.disposed) return;
      if (key === 'athlete') {
        this.wholeBodyRig.attachHumanGlb(gltf);
      } else if (key === 'athleteFemale') {
        this.wholeBodyRig.attachFemaleGlb(gltf);
      } else if (key === 'skeleton') {
        this.wholeBodyRig.attachSkeletonGlb(gltf);
      } else if (key === 'muscles') {
        this.wholeBodyRig.attachMusclesGlb(gltf);
      } else if (key === 'knee') {
        this.loadedKneeGlb = gltf;
        if (this.kneeRig) this.kneeRig.attachMedicalGlb(gltf);
      } else if (key === 'shoulder') {
        this.loadedShoulderGlb = gltf;
        if (this.shoulderRig) this.shoulderRig.attachMedicalGlb(gltf);
      }
      if (
        (key === 'athlete' || key === 'athleteFemale' || key === 'skeleton' || key === 'muscles') &&
        this.latestState &&
        this.mode === 'whole-body'
      ) {
        const m = this.lastRenderedSportMetrics ?? this.latestState.sportMetrics;
        this.wholeBodyRig.update(
          m,
          this.latestState.derivedAnthro,
          this.latestState.selectedJoint,
          this.latestState.bodyLayer ?? 'skin'
        );
      }
      this.requestRender();
    });

    this.applyCameraPreset('whole-body');
    this.updateResponsiveFraming();

    const dom = this.renderer.domElement;
    // Capture-phase listeners intercept live inset drag & wheel zoom BEFORE OrbitControls!
    dom.addEventListener('pointerdown', this.handlePointerDown, true);
    dom.addEventListener('wheel', this.handleWheel, { capture: true, passive: false });
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);

    this.resizeObserver = new ResizeObserver(() => {
      this.handleResize();
    });
    this.resizeObserver.observe(container);

    this.scheduleNextFrame();
  }

  private ensureKneeRig(): KneeRig {
    if (!this.kneeRig) {
      this.kneeRig = createKneeRig(this.textures);
      this.kneeRig.root.position.set(0, 1.15, 0);
      if (this.loadedKneeGlb) {
        this.kneeRig.attachMedicalGlb(this.loadedKneeGlb);
      }
    }
    return this.kneeRig;
  }

  private ensureShoulderRig(): ShoulderRig {
    if (!this.shoulderRig) {
      this.shoulderRig = createShoulderRig(this.textures);
      this.shoulderRig.root.position.set(-0.18, 1.18, 0);
      if (this.loadedShoulderGlb) {
        this.shoulderRig.attachMedicalGlb(this.loadedShoulderGlb);
      }
    }
    return this.shoulderRig;
  }

  private syncSceneGraphAttachments(mode: ViewMode, withLiveInsets: boolean): void {
    const needWholeBody = mode === 'whole-body';
    const needKnee = mode === 'knee' || (mode === 'whole-body' && withLiveInsets);
    const needShoulder = mode === 'shoulder' || (mode === 'whole-body' && withLiveInsets);

    if (needWholeBody && this.wholeBodyRig.root.parent !== this.scene) {
      this.scene.add(this.wholeBodyRig.root);
    } else if (!needWholeBody && this.wholeBodyRig.root.parent === this.scene) {
      this.scene.remove(this.wholeBodyRig.root);
    }

    if (needKnee) {
      const kRoot = this.ensureKneeRig().root;
      if (kRoot.parent !== this.scene) this.scene.add(kRoot);
      kRoot.visible = mode === 'knee';
    } else if (this.kneeRig && this.kneeRig.root.parent === this.scene) {
      this.scene.remove(this.kneeRig.root);
    }

    if (needShoulder) {
      const sRoot = this.ensureShoulderRig().root;
      if (sRoot.parent !== this.scene) this.scene.add(sRoot);
      sRoot.visible = mode === 'shoulder';
    } else if (this.shoulderRig && this.shoulderRig.root.parent === this.scene) {
      this.scene.remove(this.shoulderRig.root);
    }

    this.wholeBodyRig.root.visible = needWholeBody;
    this.pedestalGroup.visible = needWholeBody;
  }

  private syncPipCameras(): void {
    const applyOrbit = (
      cam: THREE.PerspectiveCamera,
      o: PipOrbitState,
      target: THREE.Vector3
    ) => {
      cam.position.set(
        target.x + o.dist * Math.sin(o.pol) * Math.sin(o.az),
        target.y + o.dist * Math.cos(o.pol),
        target.z + o.dist * Math.sin(o.pol) * Math.cos(o.az)
      );
      cam.lookAt(target);
    };
    applyOrbit(this.kneePipCamera, this.kneePipOrbit, KNEE_PIP_TARGET);
    applyOrbit(this.shoulderPipCamera, this.shoulderPipOrbit, SHOULDER_PIP_TARGET);
  }

  /** Bind the transparent 3D cutout DOM elements for pixel-exact scissor rendering! */
  public setLiveInsetElements(
    kneeEl: HTMLElement | null,
    shoulderEl: HTMLElement | null
  ): void {
    this.kneeInsetEl = kneeEl;
    this.shoulderInsetEl = shoulderEl;
    this.refreshInsetRects();
    this.updateResponsiveFraming();
    this.requestRender();
  }

  public refreshInsetRects(): void {
    const canvasRect = this.renderer.domElement.getBoundingClientRect();
    const toLocal = (el: HTMLElement | null): ViewportRect | null => {
      if (!el || canvasRect.width < 1 || canvasRect.height < 1) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) return null;
      const left = Math.max(0, Math.round(r.left - canvasRect.left));
      const top = Math.max(0, Math.round(r.top - canvasRect.top));
      const right = Math.min(Math.round(canvasRect.width), Math.round(r.right - canvasRect.left));
      const bottom = Math.min(Math.round(canvasRect.height), Math.round(r.bottom - canvasRect.top));
      const w = right - left;
      const h = bottom - top;
      if (w < 24 || h < 24) return null;
      return { x: left, y: top, w, h };
    };
    this.cachedKneeRect = toLocal(this.kneeInsetEl);
    this.cachedShoulderRect = toLocal(this.shoulderInsetEl);
  }

  private hasVisibleInsets(): boolean {
    return this.cachedKneeRect !== null || this.cachedShoulderRect !== null;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /** Capture exact last rendered live frames for zero-snapback pause & 1-click transfer! */
  public getLastRenderedSportMetrics(): SportFrameMetrics | null {
    return this.lastRenderedSportMetrics;
  }

  public getLastRenderedKneeInput(): KneeStateInput | null {
    return this.lastRenderedKneeBio?.input ?? null;
  }

  public getLastRenderedShoulderInput(): ShoulderStateInput | null {
    return this.lastRenderedShoulderBio?.input ?? null;
  }

  /** Idempotent setter — NEVER resets animation clock when value is unchanged! */
  public setDemoModeActive(active: boolean): void {
    if (this.demoModeActive === active) return;
    this.demoModeActive = active;
    if (!active) {
      this.lastTickMs = performance.now();
      this.refreshInsetRects();
      this.updateResponsiveFraming();
      this.requestRender();
    } else {
      this.updateResponsiveFraming();
    }
  }

  public setExternalPhase(phase01: number): void {
    this.livePhase = ((phase01 % 1) + 1) % 1;
  }

  public setExternalKneeCycle(cycle01: number): void {
    this.liveKneeCycle = ((cycle01 % 1) + 1) % 1;
  }

  public setExternalShoulderCycle(cycle01: number): void {
    this.liveShoulderCycle = ((cycle01 % 1) + 1) % 1;
  }

  /** Bind the 60fps DOM-direct callback for 3D-projected Shoulder & Knee leader callouts! */
  public setJointCalloutHandler(
    handler: ((frame: HeroCalloutsFrame | null) => void) | null
  ): void {
    this.onJointCallouts = handler;
    this.emitJointCallouts();
  }

  private computeWholeBodyCameraTarget(
    sportId: SportId | undefined,
    focus: CameraFocusTarget,
    outPos: THREE.Vector3,
    outTarget: THREE.Vector3
  ): void {
    const isSwim = sportId === 'swimming' || sportId === 'breaststroke';
    if (focus === 'shoulders') {
      this.wholeBodyRig.getHeroJointWorldPositions(this.heroJointsScratch);
      outTarget
        .addVectors(
          this.heroJointsScratch.leftShoulder,
          this.heroJointsScratch.rightShoulder
        )
        .multiplyScalar(0.5);
      outTarget.y += isSwim ? 0.02 : 0.015;
      if (isSwim) {
        outPos.set(outTarget.x + 1.18, outTarget.y + 0.88, outTarget.z + 1.38);
      } else {
        outPos.set(outTarget.x + 0.86, outTarget.y + 0.22, outTarget.z + 1.56);
      }
      return;
    }

    if (focus === 'knees') {
      this.wholeBodyRig.getHeroJointWorldPositions(this.heroJointsScratch);
      outTarget
        .addVectors(this.heroJointsScratch.leftKnee, this.heroJointsScratch.rightKnee)
        .multiplyScalar(0.5);
      outTarget.y += 0.04;
      if (isSwim) {
        outPos.set(outTarget.x + 1.24, outTarget.y + 0.68, outTarget.z + 1.32);
      } else {
        outPos.set(outTarget.x + 0.96, outTarget.y + 0.22, outTarget.z + 1.48);
      }
      return;
    }

    // Sport-aware full-body optimal studio framing
    if (sportId === 'volleyball') {
      outPos.set(3.05, 2.02, 5.05);
      outTarget.set(0, 1.34, 0);
    } else if (sportId === 'basketball') {
      outPos.set(2.82, 1.90, 4.65);
      outTarget.set(0, 1.24, 0);
    } else if (sportId === 'golf') {
      outPos.set(2.68, 1.78, 4.38);
      outTarget.set(0.04, 1.12, 0.22);
    } else if (isSwim) {
      outPos.set(2.18, 1.82, 3.22);
      outTarget.set(0, 0.88, 0);
    } else {
      outPos.set(2.48, 1.72, 3.92);
      outTarget.set(0, 1.14, 0);
    }
  }

  public applyCameraFocus(focus: CameraFocusTarget, instant = false): void {
    this.cameraFocus = focus;
    if (this.mode !== 'whole-body') return;
    const sid = this.latestState?.sportMetrics.sportId;
    this.computeWholeBodyCameraTarget(
      sid,
      focus,
      this.camDesiredPos,
      this.camDesiredTarget
    );
    if (instant) {
      this.camTransitionActive = false;
      this.camera.position.copy(this.camDesiredPos);
      this.controls.target.copy(this.camDesiredTarget);
      this.controls.update();
    } else {
      this.camTransitionActive = true;
    }
    this.requestRender();
  }

  public applyCameraPreset(mode: ViewMode, sportId?: SportId): void {
    this.camTransitionActive = false;
    if (mode === 'whole-body') {
      const sid = sportId ?? this.latestState?.sportMetrics.sportId;
      this.computeWholeBodyCameraTarget(
        sid,
        this.cameraFocus,
        this.camera.position,
        this.controls.target
      );
      this.controls.minDistance = 0.65;
      this.controls.maxDistance = 7.6;
      this.kneePipOrbit = { ...DEFAULT_KNEE_PIP_ORBIT };
      this.shoulderPipOrbit = { ...DEFAULT_SHOULDER_PIP_ORBIT };
      this.syncPipCameras();
    } else if (mode === 'knee') {
      this.camera.position.set(1.85, 1.38, 2.65);
      this.controls.target.set(0, 1.18, 0);
      this.controls.minDistance = 1.4;
      this.controls.maxDistance = 6.2;
    } else {
      // Generously framed anterolateral clinical view of right shoulder (fits full 0..175 deg elevation + scapula + clavicle!)
      this.camera.position.set(-1.55, 1.62, 3.85);
      this.controls.target.set(-0.06, 1.24, 0);
      this.controls.minDistance = 1.6;
      this.controls.maxDistance = 7.2;
    }
    this.controls.update();
    this.requestRender();
  }

  public setCameraSpherical(azimuthRad: number, polarRad: number, zoomFactor = 1.0): void {
    const baseDist = this.mode === 'whole-body' ? 3.55 : 3.25;
    const r = baseDist / Math.max(0.6, zoomFactor);
    const target = this.controls.target;
    this.camera.position.set(
      target.x + r * Math.sin(polarRad) * Math.sin(azimuthRad),
      target.y + r * Math.cos(polarRad),
      target.z + r * Math.sin(polarRad) * Math.cos(azimuthRad)
    );
    this.camera.lookAt(target);
    this.controls.update();
    this.renderImmediate();
  }

  private syncLiveInsetRigs(
    metrics: SportFrameMetrics,
    st: SceneRenderState
  ): void {
    const liveKneeBio = evaluateKneeBiomechanics(
      metrics.kneeTransfer,
      st.anthropometry
    );
    const liveShoulderBio = evaluateShoulderBiomechanics(
      metrics.shoulderTransfer,
      st.anthropometry
    );
    this.lastRenderedKneeBio = liveKneeBio;
    this.lastRenderedShoulderBio = liveShoulderBio;

    this.ensureKneeRig().update(
      liveKneeBio,
      st.liveKneeXray,
      0,
      st.selectedKneeStructure,
      st.derivedAnthro
    );
    this.ensureShoulderRig().update(
      liveShoulderBio,
      st.liveShoulderXray,
      0,
      st.liveShoulderDeep,
      st.selectedShoulderStructure,
      st.derivedAnthro
    );
  }

  public updateState(state: SceneRenderState, forceImmediateRender = false): void {
    const prevState = this.latestState;
    this.latestState = state;

    const modeChanged = this.mode !== state.mode;
    const panelChanged = this.panelCollapsed !== state.panelCollapsed;
    const liveInsetsChanged = this.showLiveJoints !== state.showLiveJoints;
    const nextFocus: CameraFocusTarget = state.cameraFocus ?? this.cameraFocus;
    const focusChanged = nextFocus !== this.cameraFocus;
    const playStarted = !this.isPlaying && state.isPlaying;
    const visualFlagsChanged =
      !prevState ||
      prevState.bodyLayer !== state.bodyLayer ||
      prevState.xray !== state.xray ||
      prevState.exploded !== state.exploded ||
      prevState.isolateDeep !== state.isolateDeep ||
      prevState.showLiveJoints !== state.showLiveJoints ||
      prevState.liveKneeXray !== state.liveKneeXray ||
      prevState.liveShoulderDeep !== state.liveShoulderDeep ||
      prevState.liveShoulderXray !== state.liveShoulderXray ||
      prevState.selectedJoint !== state.selectedJoint ||
      prevState.selectedKneeStructure !== state.selectedKneeStructure ||
      prevState.selectedShoulderStructure !== state.selectedShoulderStructure ||
      prevState.anthropometry !== state.anthropometry ||
      prevState.sportMetrics.sportId !== state.sportMetrics.sportId ||
      prevState.sportMetrics.intensityPct !== state.sportMetrics.intensityPct;

    this.mode = state.mode;
    this.cameraFocus = nextFocus;
    this.panelCollapsed = state.panelCollapsed;
    this.showLiveJoints = state.showLiveJoints;
    this.isPlaying = state.isPlaying;
    this.speed = state.speed;
    this.explodedTarget = state.exploded ? 1 : 0;

    if (playStarted) {
      this.lastTickMs = performance.now();
    }

    const withLiveInsets =
      state.mode === 'whole-body' && state.showLiveJoints && !this.demoModeActive;

    const sportChanged =
      !prevState || prevState.sportMetrics.sportId !== state.sportMetrics.sportId;

    if (modeChanged || liveInsetsChanged || !prevState) {
      this.syncSceneGraphAttachments(state.mode, withLiveInsets);
    }
    if (modeChanged || (state.mode === 'whole-body' && sportChanged && !this.demoModeActive)) {
      if (modeChanged) {
        this.explodedCurrent = this.explodedTarget;
      }
      this.applyCameraPreset(state.mode, state.sportMetrics.sportId);
    } else if (focusChanged && state.mode === 'whole-body' && !this.demoModeActive) {
      this.applyCameraFocus(nextFocus, false);
    }
    if (modeChanged || panelChanged || liveInsetsChanged) {
      this.refreshInsetRects();
      this.updateResponsiveFraming();
    }

    // CRITICAL ANTI-STUTTER RULE:
    // While live playback is running, SceneController owns the smooth floating-point pose!
    const livePlaying = state.isPlaying && !this.demoModeActive;

    if (!livePlaying || modeChanged || visualFlagsChanged || forceImmediateRender) {
      if (state.mode === 'whole-body') {
        if (!livePlaying) {
          this.livePhase = state.sportMetrics.phase01;
        }
        const m = livePlaying
          ? evaluateSportFrame(
              state.sportMetrics.sportId,
              this.livePhase,
              state.sportMetrics.intensityPct,
              state.anthropometry
            )
          : state.sportMetrics;
        this.lastRenderedSportMetrics = m;
        this.wholeBodyRig.update(
          m,
          state.derivedAnthro,
          state.selectedJoint,
          state.bodyLayer ?? 'skin'
        );
        if (withLiveInsets && this.hasVisibleInsets()) {
          this.syncLiveInsetRigs(m, state);
        }
      } else if (state.mode === 'knee') {
        const kneeRig = this.ensureKneeRig();
        const kBio =
          livePlaying && this.lastRenderedKneeBio && !modeChanged
            ? this.lastRenderedKneeBio
            : state.kneeBio;
        this.lastRenderedKneeBio = kBio;
        kneeRig.update(
          kBio,
          state.xray,
          this.explodedCurrent,
          state.selectedKneeStructure,
          state.derivedAnthro
        );
      } else {
        const shoulderRig = this.ensureShoulderRig();
        const sBio =
          livePlaying && this.lastRenderedShoulderBio && !modeChanged
            ? this.lastRenderedShoulderBio
            : state.shoulderBio;
        this.lastRenderedShoulderBio = sBio;
        shoulderRig.update(
          sBio,
          state.xray,
          this.explodedCurrent,
          state.isolateDeep,
          state.selectedShoulderStructure,
          state.derivedAnthro
        );
      }
    }

    if (forceImmediateRender || modeChanged) {
      this.renderImmediate();
    } else {
      this.requestRender();
    }
  }

  public requestRender(): void {
    this.needsRender = true;
    // Never fork a duplicate RAF callback while already inside tick()!
    if (!this.inFrame && this.rafId === null && !this.disposed) {
      this.lastTickMs = performance.now();
      this.scheduleNextFrame();
    }
  }

  public renderImmediate(): void {
    if (this.disposed) return;
    this.renderScene();
  }

  private renderScene(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const useInsets =
      this.mode === 'whole-body' &&
      this.showLiveJoints &&
      !this.demoModeActive &&
      (this.cachedKneeRect !== null || this.cachedShoulderRect !== null);

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);

    if (!useInsets) {
      this.renderer.render(this.scene, this.camera);
      this.emitJointCallouts();
      this.needsRender = false;
      return;
    }

    // Pass 1: Main Whole-Body Athlete viewport (full stage with studio pedestal & soft shadow)
    this.wholeBodyRig.root.visible = true;
    this.pedestalGroup.visible = true;
    if (this.kneeRig) this.kneeRig.root.visible = false;
    if (this.shoulderRig) this.shoulderRig.root.visible = false;
    this.renderer.render(this.scene, this.camera);

    // Passes 2 & 3: Synchronized Live Knee 3D + Live Shoulder 3D clinical scissor insets
    // Disable shadowMap auto-update for pedestal-free insets to save ~66% GPU shadow cost!
    const prevAutoClear = this.renderer.autoClear;
    const prevShadowAuto = this.renderer.shadowMap.autoUpdate;
    this.renderer.autoClear = false;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.setScissorTest(true);
    this.wholeBodyRig.root.visible = false;
    this.pedestalGroup.visible = false;

    if (this.cachedKneeRect && this.kneeRig) {
      const r = this.cachedKneeRect;
      const yBottom = Math.max(0, h - r.y - r.h);
      this.renderer.setViewport(r.x, yBottom, r.w, r.h);
      this.renderer.setScissor(r.x, yBottom, r.w, r.h);
      this.renderer.clear(true, true, false);
      this.kneePipCamera.aspect = r.w / Math.max(1, r.h);
      this.kneePipCamera.updateProjectionMatrix();
      this.kneeRig.root.visible = true;
      if (this.shoulderRig) this.shoulderRig.root.visible = false;
      this.renderer.render(this.scene, this.kneePipCamera);
      this.kneeRig.root.visible = false;
    }

    if (this.cachedShoulderRect && this.shoulderRig) {
      const r = this.cachedShoulderRect;
      const yBottom = Math.max(0, h - r.y - r.h);
      this.renderer.setViewport(r.x, yBottom, r.w, r.h);
      this.renderer.setScissor(r.x, yBottom, r.w, r.h);
      this.renderer.clear(true, true, false);
      this.shoulderPipCamera.aspect = r.w / Math.max(1, r.h);
      this.shoulderPipCamera.updateProjectionMatrix();
      this.shoulderRig.root.visible = true;
      this.renderer.render(this.scene, this.shoulderPipCamera);
      this.shoulderRig.root.visible = false;
    }

    // Restore default state cleanly
    this.wholeBodyRig.root.visible = true;
    this.pedestalGroup.visible = true;
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.autoClear = prevAutoClear;
    this.renderer.shadowMap.autoUpdate = prevShadowAuto;
    this.emitJointCallouts();
    this.needsRender = false;
  }

  private emitJointCallouts(): void {
    if (!this.onJointCallouts) return;
    const m = this.lastRenderedSportMetrics ?? this.latestState?.sportMetrics ?? null;
    if (this.mode !== 'whole-body' || this.demoModeActive || !m) {
      this.onJointCallouts(null);
      return;
    }

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.updateMatrixWorld();
    this.wholeBodyRig.getHeroJointWorldPositions(this.heroJointsScratch);

    const projectPt = (worldPos: THREE.Vector3) => {
      this.projScratch.copy(worldPos).project(this.camera);
      const sx = (this.projScratch.x * 0.5 + 0.5) * w;
      const sy = (-this.projScratch.y * 0.5 + 0.5) * h;
      const ok =
        this.projScratch.z >= -1 &&
        this.projScratch.z <= 1 &&
        sx >= -30 &&
        sx <= w + 30 &&
        sy >= -30 &&
        sy <= h + 30;
      return { sx, sy, ok };
    };

    const shL = projectPt(this.heroJointsScratch.leftShoulder);
    const shR = projectPt(this.heroJointsScratch.rightShoulder);
    const knL = projectPt(this.heroJointsScratch.leftKnee);
    const knR = projectPt(this.heroJointsScratch.rightKnee);

    const shJoint = m.joints.shoulder;
    const shDomLeft = shJoint.leftPct > shJoint.rightPct;
    const shPrim = shDomLeft ? shL : shR;
    const shSec = shDomLeft ? shR : shL;

    const knJoint = m.joints.knee;
    const knDomLeft = knJoint.leftPct > knJoint.rightPct;
    const knPrim = knDomLeft ? knL : knR;
    const knSec = knDomLeft ? knR : knL;

    const f = this.calloutFrameScratch;
    f.stageW = w;
    f.stageH = h;
    f.rightSafeX =
      this.showLiveJoints && this.cachedKneeRect && this.cachedKneeRect.x > w * 0.55
        ? this.cachedKneeRect.x - 8
        : w;

    f.shoulder.visible = shPrim.ok;
    f.shoulder.x = shPrim.sx;
    f.shoulder.y = shPrim.sy;
    f.shoulder.otherX = shSec.sx;
    f.shoulder.otherY = shSec.sy;
    f.shoulder.otherVisible = shSec.ok;
    f.shoulder.otherPct = shDomLeft ? shJoint.rightPct : shJoint.leftPct;
    f.shoulder.side = shDomLeft ? 'left' : 'right';
    f.shoulder.loadPct = shJoint.loadPct;
    f.shoulder.leftPct = shJoint.leftPct;
    f.shoulder.rightPct = shJoint.rightPct;
    f.shoulder.angleDeg = m.shoulderTransfer.elevationDeg;
    f.shoulder.compressionKn = shJoint.compressionKn;

    f.knee.visible = knPrim.ok;
    f.knee.x = knPrim.sx;
    f.knee.y = knPrim.sy;
    f.knee.otherX = knSec.sx;
    f.knee.otherY = knSec.sy;
    f.knee.otherVisible = knSec.ok;
    f.knee.otherPct = knDomLeft ? knJoint.rightPct : knJoint.leftPct;
    f.knee.side = knDomLeft ? 'left' : 'right';
    f.knee.loadPct = knJoint.loadPct;
    f.knee.leftPct = knJoint.leftPct;
    f.knee.rightPct = knJoint.rightPct;
    f.knee.angleDeg = m.kneeTransfer.flexionDeg;
    f.knee.compressionKn = knJoint.compressionKn;

    this.onJointCallouts(f);
  }

  private updateResponsiveFraming(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const isMobile = w < 768;
    const isDesktopSplit =
      w >= 1024 &&
      this.mode === 'whole-body' &&
      this.showLiveJoints &&
      !this.demoModeActive;
    const isMobileSplit =
      w < 1024 &&
      this.mode === 'whole-body' &&
      this.showLiveJoints &&
      this.panelCollapsed &&
      !this.demoModeActive;

    this.camera.aspect = w / h;
    this.camera.fov = isMobile ? (isMobileSplit ? 50 : 46) : 38;

    // Shift athlete cleanly away from the live Knee+Shoulder 3D cards!
    const horizontalOffsetPx = isDesktopSplit ? Math.round(Math.min(185, w * 0.115)) : 0;
    const verticalOffsetPx = isMobile
      ? isMobileSplit
        ? Math.round(h * 0.13)
        : this.panelCollapsed
          ? 8
          : Math.round(h * 0.14)
      : this.panelCollapsed
        ? 4
        : Math.round(h * 0.06);

    this.camera.setViewOffset(w, h, horizontalOffsetPx, verticalOffsetPx, w, h);
    this.camera.updateProjectionMatrix();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.refreshInsetRects();
    this.updateResponsiveFraming();
    this.renderImmediate();
  }

  private readonly handleWheel = (e: WheelEvent) => {
    if (
      this.mode !== 'whole-body' ||
      !this.showLiveJoints ||
      this.demoModeActive ||
      !this.hasVisibleInsets()
    ) {
      return;
    }
    const canvasRect = this.renderer.domElement.getBoundingClientRect();
    const lx = e.clientX - canvasRect.left;
    const ly = e.clientY - canvasRect.top;

    if (pointInRect(lx, ly, this.cachedKneeRect)) {
      e.preventDefault();
      e.stopPropagation();
      this.kneePipOrbit.dist = Math.max(
        2.0,
        Math.min(5.2, this.kneePipOrbit.dist * (1 + e.deltaY * 0.0012))
      );
      this.syncPipCameras();
      this.requestRender();
    } else if (pointInRect(lx, ly, this.cachedShoulderRect)) {
      e.preventDefault();
      e.stopPropagation();
      this.shoulderPipOrbit.dist = Math.max(
        2.5,
        Math.min(6.4, this.shoulderPipOrbit.dist * (1 + e.deltaY * 0.0012))
      );
      this.syncPipCameras();
      this.requestRender();
    }
  };

  private readonly handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.lastDragPos = { x: e.clientX, y: e.clientY };

    if (
      this.mode === 'whole-body' &&
      this.showLiveJoints &&
      !this.demoModeActive
    ) {
      this.refreshInsetRects();
      const canvasRect = this.renderer.domElement.getBoundingClientRect();
      const lx = e.clientX - canvasRect.left;
      const ly = e.clientY - canvasRect.top;

      if (pointInRect(lx, ly, this.cachedKneeRect)) {
        this.activePipDrag = 'knee';
        this.activePipPointerId = e.pointerId;
        this.controls.enabled = false;
        e.stopPropagation();
        return;
      }
      if (pointInRect(lx, ly, this.cachedShoulderRect)) {
        this.activePipDrag = 'shoulder';
        this.activePipPointerId = e.pointerId;
        this.controls.enabled = false;
        e.stopPropagation();
        return;
      }
    }
    this.activePipDrag = null;
    this.activePipPointerId = null;
  };

  private readonly handlePointerMove = (e: PointerEvent) => {
    if (!this.activePipDrag || e.pointerId !== this.activePipPointerId) return;
    const dx = e.clientX - this.lastDragPos.x;
    const dy = e.clientY - this.lastDragPos.y;
    this.lastDragPos = { x: e.clientX, y: e.clientY };

    const orbit =
      this.activePipDrag === 'knee' ? this.kneePipOrbit : this.shoulderPipOrbit;
    orbit.az -= dx * 0.009;
    orbit.pol = Math.max(0.32, Math.min(2.78, orbit.pol - dy * 0.009));
    this.syncPipCameras();
    this.requestRender();
  };

  private readonly handlePointerCancel = (e: PointerEvent) => {
    if (this.activePipPointerId !== null && e.pointerId === this.activePipPointerId) {
      this.activePipDrag = null;
      this.activePipPointerId = null;
      this.controls.enabled = true;
    }
  };

  private readonly handlePointerUp = (e: PointerEvent) => {
    if (this.activePipPointerId !== null && e.pointerId !== this.activePipPointerId) {
      return;
    }
    const pipTarget = this.activePipDrag;
    this.activePipDrag = null;
    this.activePipPointerId = null;
    if (!this.controls.enabled) {
      this.controls.enabled = true;
    }

    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return;

    const canvasRect = this.renderer.domElement.getBoundingClientRect();
    const lx = e.clientX - canvasRect.left;
    const ly = e.clientY - canvasRect.top;

    // Ignore clicks completely outside the 3D canvas (e.g. clicking UI buttons)
    if (lx < 0 || ly < 0 || lx > canvasRect.width || ly > canvasRect.height) return;

    // 1. Raycast inside Live Knee 3D Inset (skip invisible meshes!)
    if (
      (pipTarget === 'knee' || pointInRect(lx, ly, this.cachedKneeRect)) &&
      this.mode === 'whole-body' &&
      this.showLiveJoints &&
      this.cachedKneeRect &&
      this.kneeRig
    ) {
      const r = this.cachedKneeRect;
      this.pointerNdc.x = ((lx - r.x) / r.w) * 2 - 1;
      this.pointerNdc.y = -((ly - r.y) / r.h) * 2 + 1;
      this.kneePipCamera.aspect = r.w / Math.max(1, r.h);
      this.kneePipCamera.updateProjectionMatrix();
      this.kneeRig.root.visible = true;
      this.kneeRig.root.updateMatrixWorld(true);
      this.raycaster.setFromCamera(this.pointerNdc, this.kneePipCamera);
      const hits = this.raycaster
        .intersectObjects(this.kneeRig.pickables, false)
        .filter((h) => isObjectChainVisible(h.object));
      this.kneeRig.root.visible = false;
      if (hits.length > 0 && hits[0].object.userData?.pickType === 'knee') {
        this.onPick({
          pickType: 'knee',
          structureId: hits[0].object.userData.structureId,
        });
      }
      return;
    }

    // 2. Raycast inside Live Shoulder 3D Inset (skip hidden Deep Cuff meshes!)
    if (
      (pipTarget === 'shoulder' || pointInRect(lx, ly, this.cachedShoulderRect)) &&
      this.mode === 'whole-body' &&
      this.showLiveJoints &&
      this.cachedShoulderRect &&
      this.shoulderRig
    ) {
      const r = this.cachedShoulderRect;
      this.pointerNdc.x = ((lx - r.x) / r.w) * 2 - 1;
      this.pointerNdc.y = -((ly - r.y) / r.h) * 2 + 1;
      this.shoulderPipCamera.aspect = r.w / Math.max(1, r.h);
      this.shoulderPipCamera.updateProjectionMatrix();
      this.shoulderRig.root.visible = true;
      this.shoulderRig.root.updateMatrixWorld(true);
      this.raycaster.setFromCamera(this.pointerNdc, this.shoulderPipCamera);
      const hits = this.raycaster
        .intersectObjects(this.shoulderRig.pickables, false)
        .filter((h) => isObjectChainVisible(h.object));
      this.shoulderRig.root.visible = false;
      if (hits.length > 0 && hits[0].object.userData?.pickType === 'shoulder') {
        this.onPick({
          pickType: 'shoulder',
          structureId: hits[0].object.userData.structureId,
        });
      }
      return;
    }

    // Ignore clicks that landed on HTML overlay controls rather than the canvas itself
    if (e.target !== this.renderer.domElement) return;

    // 3. Main Viewport Raycast (strictly skip invisible meshes like hidden deltoid/pec in Deep Cuff!)
    this.pointerNdc.x = (lx / canvasRect.width) * 2 - 1;
    this.pointerNdc.y = -(ly / canvasRect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const targets =
      this.mode === 'whole-body'
        ? this.wholeBodyRig.pickables
        : this.mode === 'knee'
          ? this.ensureKneeRig().pickables
          : this.ensureShoulderRig().pickables;
    const hits = this.raycaster
      .intersectObjects(targets, false)
      .filter((h) => isObjectChainVisible(h.object));

    if (hits.length > 0) {
      const ud = hits[0].object.userData;
      if (ud?.pickType === 'joint') {
        this.onPick({ pickType: 'joint', jointId: ud.jointId, side: ud.side });
        return;
      }
      if (ud?.pickType === 'knee') {
        this.onPick({ pickType: 'knee', structureId: ud.structureId });
        return;
      }
      if (ud?.pickType === 'shoulder') {
        this.onPick({ pickType: 'shoulder', structureId: ud.structureId });
        return;
      }
    }
    this.onPick(null);
  };

  private scheduleNextFrame(): void {
    if (this.rafId !== null || this.disposed) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private readonly tick = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = null;
    this.inFrame = true;

    try {
      const dt = Math.min(0.05, Math.max(0, (nowMs - this.lastTickMs) / 1000));
      this.lastTickMs = nowMs;

      // Smooth Exploded View easing
      const diff = this.explodedTarget - this.explodedCurrent;
      let animatingExplode = false;
      if (Math.abs(diff) > 0.002) {
        this.explodedCurrent += diff * Math.min(1, dt * 11);
        animatingExplode = true;
        this.needsRender = true;
      } else if (this.explodedCurrent !== this.explodedTarget) {
        this.explodedCurrent = this.explodedTarget;
        this.needsRender = true;
      }

      // Single native 60-120fps WebGL animation loop (decoupled from React!)
      const st = this.latestState;
      const livePlaying = Boolean(st && this.isPlaying && !this.demoModeActive);

      if (livePlaying && st) {
        if (this.mode === 'whole-body') {
          const hz = SPORT_CONFIGS[st.sportMetrics.sportId].naturalHz;
          this.livePhase = (this.livePhase + dt * hz * this.speed) % 1;
          const liveMetrics = evaluateSportFrame(
            st.sportMetrics.sportId,
            this.livePhase,
            st.sportMetrics.intensityPct,
            st.anthropometry
          );
          this.lastRenderedSportMetrics = liveMetrics;
          this.wholeBodyRig.update(
            liveMetrics,
            st.derivedAnthro,
            st.selectedJoint,
            st.bodyLayer ?? 'skin'
          );
          if (this.showLiveJoints && this.hasVisibleInsets()) {
            this.syncLiveInsetRigs(liveMetrics, st);
          }
          this.needsRender = true;

          if (nowMs - this.lastHudSyncMs >= 75) {
            this.lastHudSyncMs = nowMs;
            this.onHudSync({ phase: this.livePhase });
          }
        } else if (this.mode === 'knee') {
          this.liveKneeCycle = (this.liveKneeCycle + dt * 0.48 * this.speed) % 1;
          const nextKneeInput = evaluateKneeActivityCycle(
            st.kneeBio.input.activity,
            this.liveKneeCycle
          );
          const liveKneeBio = evaluateKneeBiomechanics(nextKneeInput, st.anthropometry);
          this.lastRenderedKneeBio = liveKneeBio;
          this.ensureKneeRig().update(
            liveKneeBio,
            st.xray,
            this.explodedCurrent,
            st.selectedKneeStructure,
            st.derivedAnthro
          );
          this.needsRender = true;

          if (nowMs - this.lastHudSyncMs >= 75) {
            this.lastHudSyncMs = nowMs;
            this.onHudSync({ kneeInput: nextKneeInput });
          }
        } else {
          this.liveShoulderCycle = (this.liveShoulderCycle + dt * 0.45 * this.speed) % 1;
          const nextShoulderInput = evaluateShoulderActivityCycle(
            st.shoulderBio.input.activity,
            this.liveShoulderCycle
          );
          const liveShoulderBio = evaluateShoulderBiomechanics(
            nextShoulderInput,
            st.anthropometry
          );
          this.lastRenderedShoulderBio = liveShoulderBio;
          this.ensureShoulderRig().update(
            liveShoulderBio,
            st.xray,
            this.explodedCurrent,
            st.isolateDeep,
            st.selectedShoulderStructure,
            st.derivedAnthro
          );
          this.needsRender = true;

          if (nowMs - this.lastHudSyncMs >= 75) {
            this.lastHudSyncMs = nowMs;
            this.onHudSync({ shoulderInput: nextShoulderInput });
          }
        }
      } else if (animatingExplode && st) {
        if (this.mode === 'knee') {
          this.ensureKneeRig().update(
            st.kneeBio,
            st.xray,
            this.explodedCurrent,
            st.selectedKneeStructure,
            st.derivedAnthro
          );
        } else if (this.mode === 'shoulder') {
          this.ensureShoulderRig().update(
            st.shoulderBio,
            st.xray,
            this.explodedCurrent,
            st.isolateDeep,
            st.selectedShoulderStructure,
            st.derivedAnthro
          );
        }
      }

      // Smooth dynamic camera focus transition & gentle joint follow (yields instantly to manual orbit!)
      let animatingCamera = false;
      if (this.mode === 'whole-body' && !this.demoModeActive && !this.controlsActive) {
        if (this.camTransitionActive) {
          if (this.cameraFocus !== 'body') {
            this.computeWholeBodyCameraTarget(
              st?.sportMetrics.sportId,
              this.cameraFocus,
              this.camDesiredPos,
              this.camDesiredTarget
            );
          }
          const alpha = 1 - Math.exp(-dt * 8.5);
          this.camera.position.lerp(this.camDesiredPos, alpha);
          this.controls.target.lerp(this.camDesiredTarget, alpha);
          animatingCamera = true;
          this.needsRender = true;
          if (
            this.camera.position.distanceToSquared(this.camDesiredPos) < 0.00015 &&
            this.controls.target.distanceToSquared(this.camDesiredTarget) < 0.00015
          ) {
            this.camera.position.copy(this.camDesiredPos);
            this.controls.target.copy(this.camDesiredTarget);
            this.camTransitionActive = false;
          }
        } else if (this.cameraFocus !== 'body') {
          // Keep user's exact 360-deg orbit angle while softly following moving shoulders or knees!
          this.wholeBodyRig.getHeroJointWorldPositions(this.heroJointsScratch);
          if (this.cameraFocus === 'shoulders') {
            this.focusMidScratch
              .addVectors(
                this.heroJointsScratch.leftShoulder,
                this.heroJointsScratch.rightShoulder
              )
              .multiplyScalar(0.5);
            this.focusMidScratch.y += 0.015;
          } else {
            this.focusMidScratch
              .addVectors(
                this.heroJointsScratch.leftKnee,
                this.heroJointsScratch.rightKnee
              )
              .multiplyScalar(0.5);
            this.focusMidScratch.y += 0.04;
          }
          this.focusDeltaScratch.subVectors(this.focusMidScratch, this.controls.target);
          if (this.focusDeltaScratch.lengthSq() > 0.00001) {
            const followAlpha = 1 - Math.exp(-dt * 6.5);
            this.focusDeltaScratch.multiplyScalar(followAlpha);
            this.controls.target.add(this.focusDeltaScratch);
            this.camera.position.add(this.focusDeltaScratch);
            animatingCamera = true;
            this.needsRender = true;
          }
        }
      }

      const controlsDamping = this.controls.update();

      if (this.needsRender || controlsDamping || animatingExplode || animatingCamera) {
        this.renderScene();
      }

      const keepRunning =
        livePlaying ||
        this.controlsActive ||
        controlsDamping ||
        animatingExplode ||
        animatingCamera ||
        this.needsRender;
      this.inFrame = false;
      if (keepRunning) {
        this.scheduleNextFrame();
      }
    } catch (err) {
      this.inFrame = false;
      throw err;
    }
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown, true);
    dom.removeEventListener('wheel', this.handleWheel, true);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.wholeBodyRig.dispose();
    this.kneeRig?.dispose();
    this.shoulderRig?.dispose();
    this.keyLight.shadow.map?.dispose();
    for (const g of this.pedestalGeos) g.dispose();
    for (const m of this.pedestalMats) m.dispose();
    this.backdropGeo.dispose();
    this.backdropMat.dispose();
    this.backdropTex.dispose();
    this.envRenderTarget.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
