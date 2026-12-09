import { computeDerivedAnthropometry } from './anthropometry.ts';
import { clampLoadPct, getLoadLevel } from './loadScale.ts';
import {
  JOINT_IDS,
  SPORT_IDS,
  type Anthropometry,
  type DerivedAnthropometry,
  type JointId,
  type JointLoadResult,
  type KneeActivityId,
  type KneeTransferParams,
  type Lang,
  type MuscleActivation,
  type ShoulderActivityId,
  type ShoulderTransferParams,
  type SportCycleSample,
  type SportFrameMetrics,
  type SportId,
  type SportPoseAngles,
} from './types.ts';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

interface SportBiomechConfig {
  id: SportId;
  kneeActivity: KneeActivityId;
  shoulderActivity: ShoulderActivityId;
  /** Natural cycle tempo in cycles per second at 1x speed */
  naturalHz: number;
  /** Exact biomechanical [t1, t2, t3] phase boundaries for the 4 UI phase labels */
  phaseBounds: [number, number, number];
  basePowerW: number;
  baseMet: number;
  baseGrfBw: number;
  impactSensitivity: number;
  anteriorShearBaseN: number;
  varusValgusAmpDeg: number;
  rotationAmpDeg: number;
  shoulderLoadKg: number;
  shoulderVelocity: number;
  muscles: [
    { id: string; nameRu: string; nameEn: string; baseMvc: number; phaseShift: number },
    { id: string; nameRu: string; nameEn: string; baseMvc: number; phaseShift: number },
    { id: string; nameRu: string; nameEn: string; baseMvc: number; phaseShift: number },
    { id: string; nameRu: string; nameEn: string; baseMvc: number; phaseShift: number },
  ];
}

export const SPORT_CONFIGS: Record<SportId, SportBiomechConfig> = {
  football: {
    id: 'football',
    kneeActivity: 'landing',
    shoulderActivity: 'abduction',
    naturalHz: 0.62,
    phaseBounds: [0.18, 0.42, 0.58],
    basePowerW: 540,
    baseMet: 10.2,
    baseGrfBw: 2.35,
    impactSensitivity: 1.25,
    anteriorShearBaseN: 165,
    varusValgusAmpDeg: 4.5,
    rotationAmpDeg: 8.5,
    shoulderLoadKg: 2.0,
    shoulderVelocity: 1.0,
    muscles: [
      { id: 'quads', nameRu: 'Квадрицепс (ударная)', nameEn: 'Quadriceps (Kicking)', baseMvc: 84, phaseShift: 0.48 },
      { id: 'hamstrings', nameRu: 'Бицепс бедра', nameEn: 'Hamstrings', baseMvc: 74, phaseShift: 0.24 },
      { id: 'glutes', nameRu: 'Ягодичные (опорная)', nameEn: 'Gluteus Maximus', baseMvc: 72, phaseShift: 0.45 },
      { id: 'calves', nameRu: 'Икроножные', nameEn: 'Gastrocnemius', baseMvc: 64, phaseShift: 0.36 },
    ],
  },
  basketball: {
    id: 'basketball',
    kneeActivity: 'landing',
    shoulderActivity: 'overhead_press',
    naturalHz: 0.50,
    phaseBounds: [0.27, 0.42, 0.59],
    basePowerW: 690,
    baseMet: 11.4,
    baseGrfBw: 3.15,
    impactSensitivity: 1.45,
    anteriorShearBaseN: 210,
    varusValgusAmpDeg: 5.5,
    rotationAmpDeg: 6.0,
    shoulderLoadKg: 4.0,
    shoulderVelocity: 1.35,
    muscles: [
      { id: 'quads', nameRu: 'Квадрицепс', nameEn: 'Quadriceps', baseMvc: 88, phaseShift: 0.80 },
      { id: 'glutes', nameRu: 'Ягодичные', nameEn: 'Gluteals', baseMvc: 79, phaseShift: 0.22 },
      { id: 'calves', nameRu: 'Икроножные / камбаловидная', nameEn: 'Calves / Soleus', baseMvc: 84, phaseShift: 0.28 },
      { id: 'deltoids', nameRu: 'Дельтовидные (бросок)', nameEn: 'Deltoids (Release)', baseMvc: 68, phaseShift: 0.52 },
    ],
  },
  tennis: {
    id: 'tennis',
    kneeActivity: 'run',
    shoulderActivity: 'throwing',
    naturalHz: 0.58,
    phaseBounds: [0.20, 0.46, 0.64],
    basePowerW: 480,
    baseMet: 8.8,
    baseGrfBw: 2.05,
    impactSensitivity: 1.15,
    anteriorShearBaseN: 135,
    varusValgusAmpDeg: 4.8,
    rotationAmpDeg: 9.5,
    shoulderLoadKg: 3.5,
    shoulderVelocity: 1.95,
    muscles: [
      { id: 'deltoids', nameRu: 'Дельтовидная (правая)', nameEn: 'Right Deltoid / Rotator', baseMvc: 86, phaseShift: 0.52 },
      { id: 'obliques', nameRu: 'Косые мышцы корпуса', nameEn: 'Core Obliques', baseMvc: 80, phaseShift: 0.44 },
      { id: 'quads', nameRu: 'Квадрицепс (выпад)', nameEn: 'Quadriceps (Split)', baseMvc: 68, phaseShift: 0.25 },
      { id: 'forearm', nameRu: 'Сгибатели предплечья', nameEn: 'Forearm Flexors', baseMvc: 76, phaseShift: 0.54 },
    ],
  },
  padel: {
    id: 'padel',
    kneeActivity: 'run',
    shoulderActivity: 'throwing',
    naturalHz: 0.64,
    phaseBounds: [0.22, 0.46, 0.64],
    basePowerW: 455,
    baseMet: 8.4,
    baseGrfBw: 1.92,
    impactSensitivity: 1.10,
    anteriorShearBaseN: 125,
    varusValgusAmpDeg: 4.4,
    rotationAmpDeg: 8.8,
    shoulderLoadKg: 3.2,
    shoulderVelocity: 1.75,
    muscles: [
      { id: 'deltoids', nameRu: 'Дельтовидная и вращатели плеча', nameEn: 'Deltoid & Rotator Cuff', baseMvc: 82, phaseShift: 0.54 },
      { id: 'forearm', nameRu: 'Сгибатели кисти и предплечья', nameEn: 'Forearm & Wrist Flexors', baseMvc: 79, phaseShift: 0.54 },
      { id: 'obliques', nameRu: 'Косые мышцы корпуса', nameEn: 'Core Obliques', baseMvc: 76, phaseShift: 0.46 },
      { id: 'quads', nameRu: 'Квадрицепс (низкий выпад)', nameEn: 'Quadriceps (Low Lunge)', baseMvc: 74, phaseShift: 0.28 },
    ],
  },
  golf: {
    id: 'golf',
    kneeActivity: 'squat',
    shoulderActivity: 'scaption',
    naturalHz: 0.46,
    phaseBounds: [0.16, 0.42, 0.62],
    basePowerW: 520,
    baseMet: 5.8,
    baseGrfBw: 1.55,
    impactSensitivity: 0.92,
    anteriorShearBaseN: 88,
    varusValgusAmpDeg: 3.8,
    rotationAmpDeg: 11.5,
    shoulderLoadKg: 3.0,
    shoulderVelocity: 1.90,
    muscles: [
      { id: 'obliques', nameRu: 'Косые мышцы (X-фактор)', nameEn: 'Obliques (X-Factor Torque)', baseMvc: 90, phaseShift: 0.46 },
      { id: 'glutes', nameRu: 'Ягодичные (разворот таза)', nameEn: 'Glutes (Pelvic Drive)', baseMvc: 82, phaseShift: 0.48 },
      { id: 'lats', nameRu: 'Широчайшие и грудные', nameEn: 'Lats & Pectorals', baseMvc: 78, phaseShift: 0.52 },
      { id: 'forearm', nameRu: 'Предплечья (хват клюшки)', nameEn: 'Forearms (Club Lag/Release)', baseMvc: 74, phaseShift: 0.54 },
    ],
  },
  running: {
    id: 'running',
    kneeActivity: 'run',
    shoulderActivity: 'abduction',
    naturalHz: 1.85,
    phaseBounds: [0.20, 0.50, 0.70],
    basePowerW: 430,
    baseMet: 11.8,
    baseGrfBw: 2.55,
    impactSensitivity: 1.20,
    anteriorShearBaseN: 120,
    varusValgusAmpDeg: 2.8,
    rotationAmpDeg: 4.2,
    shoulderLoadKg: 1.5,
    shoulderVelocity: 1.05,
    muscles: [
      { id: 'calves', nameRu: 'Икроножные / Ахилл', nameEn: 'Calves / Achilles', baseMvc: 82, phaseShift: 0.16 },
      { id: 'quads', nameRu: 'Квадрицепс', nameEn: 'Quadriceps', baseMvc: 74, phaseShift: 0.09 },
      { id: 'hamstrings', nameRu: 'Задняя группа бедра', nameEn: 'Hamstrings', baseMvc: 78, phaseShift: 0.90 },
      { id: 'glutes', nameRu: 'Средняя и большая ягодичные', nameEn: 'Gluteus Medius & Max', baseMvc: 72, phaseShift: 0.12 },
    ],
  },
  cycling: {
    id: 'cycling',
    kneeActivity: 'bike',
    shoulderActivity: 'scaption',
    naturalHz: 1.50,
    phaseBounds: [0.22, 0.50, 0.75],
    basePowerW: 340,
    baseMet: 9.5,
    baseGrfBw: 1.12,
    impactSensitivity: 0.55,
    anteriorShearBaseN: 55,
    varusValgusAmpDeg: 1.8,
    rotationAmpDeg: 2.5,
    shoulderLoadKg: 3.0,
    shoulderVelocity: 0.75,
    muscles: [
      { id: 'quads', nameRu: 'Квадрицепс', nameEn: 'Quadriceps', baseMvc: 78, phaseShift: 0.25 },
      { id: 'glutes', nameRu: 'Ягодичные', nameEn: 'Gluteals', baseMvc: 68, phaseShift: 0.20 },
      { id: 'hamstrings', nameRu: 'Задняя группа бедра', nameEn: 'Hamstrings', baseMvc: 54, phaseShift: 0.72 },
      { id: 'calves', nameRu: 'Икроножные', nameEn: 'Gastrocnemius', baseMvc: 58, phaseShift: 0.38 },
    ],
  },
  swimming: {
    id: 'swimming',
    kneeActivity: 'walk',
    shoulderActivity: 'swimming_catch',
    naturalHz: 0.72,
    phaseBounds: [0.20, 0.48, 0.70],
    basePowerW: 380,
    baseMet: 10.4,
    baseGrfBw: 0.72,
    impactSensitivity: 0.35,
    anteriorShearBaseN: 30,
    varusValgusAmpDeg: 1.4,
    rotationAmpDeg: 3.5,
    shoulderLoadKg: 7.5,
    shoulderVelocity: 1.5,
    muscles: [
      { id: 'lats', nameRu: 'Широчайшие и грудные', nameEn: 'Lats & Pectorals', baseMvc: 85, phaseShift: 0.35 },
      { id: 'deltoids', nameRu: 'Дельтовидные (гребок)', nameEn: 'Deltoids (Catch)', baseMvc: 84, phaseShift: 0.28 },
      { id: 'core', nameRu: 'Пресс и разгибатели спины', nameEn: 'Core & Erectors', baseMvc: 64, phaseShift: 0.50 },
      { id: 'quads', nameRu: 'Квадрицепс (удар ногой)', nameEn: 'Quadriceps (Flutter)', baseMvc: 52, phaseShift: 0.15 },
    ],
  },
  breaststroke: {
    id: 'breaststroke',
    kneeActivity: 'squat',
    shoulderActivity: 'swimming_catch',
    naturalHz: 0.56,
    phaseBounds: [0.22, 0.48, 0.75],
    basePowerW: 410,
    baseMet: 10.8,
    baseGrfBw: 0.84,
    impactSensitivity: 0.42,
    anteriorShearBaseN: 48,
    varusValgusAmpDeg: 6.2,
    rotationAmpDeg: 9.5,
    shoulderLoadKg: 8.2,
    shoulderVelocity: 1.35,
    muscles: [
      { id: 'quads', nameRu: 'Квадрицепс и приводящие (whip-kick)', nameEn: 'Quads & Adductors (Whip-Kick)', baseMvc: 88, phaseShift: 0.64 },
      { id: 'lats', nameRu: 'Грудные и широчайшие (гребок)', nameEn: 'Pectorals & Lats (Insweep)', baseMvc: 84, phaseShift: 0.38 },
      { id: 'deltoids', nameRu: 'Дельтовидные и вращатели плеча', nameEn: 'Deltoids & Rotator Cuff', baseMvc: 78, phaseShift: 0.32 },
      { id: 'erectors', nameRu: 'Разгибатели спины (подъём на вдох)', nameEn: 'Spinal Erectors (Breath Lift)', baseMvc: 72, phaseShift: 0.42 },
    ],
  },
  weightlifting: {
    id: 'weightlifting',
    kneeActivity: 'squat',
    shoulderActivity: 'scaption',
    naturalHz: 0.42,
    phaseBounds: [0.18, 0.42, 0.64],
    basePowerW: 760,
    baseMet: 8.6,
    baseGrfBw: 2.85,
    impactSensitivity: 1.35,
    anteriorShearBaseN: 95,
    varusValgusAmpDeg: 3.6,
    rotationAmpDeg: 4.5,
    shoulderLoadKg: 14.0,
    shoulderVelocity: 0.85,
    muscles: [
      { id: 'quads', nameRu: 'Квадрицепс', nameEn: 'Quadriceps', baseMvc: 92, phaseShift: 0.52 },
      { id: 'glutes', nameRu: 'Большая ягодичная', nameEn: 'Gluteus Maximus', baseMvc: 89, phaseShift: 0.54 },
      { id: 'erectors', nameRu: 'Разгибатели поясницы', nameEn: 'Lumbar Erectors', baseMvc: 87, phaseShift: 0.50 },
      { id: 'traps', nameRu: 'Трапециевидная и плечевой пояс', nameEn: 'Trapezius & Upper Back', baseMvc: 74, phaseShift: 0.52 },
    ],
  },
  volleyball: {
    id: 'volleyball',
    kneeActivity: 'landing',
    shoulderActivity: 'throwing',
    naturalHz: 0.52,
    phaseBounds: [0.32, 0.49, 0.66],
    basePowerW: 660,
    baseMet: 9.8,
    baseGrfBw: 3.30,
    impactSensitivity: 1.50,
    anteriorShearBaseN: 220,
    varusValgusAmpDeg: 5.8,
    rotationAmpDeg: 6.5,
    shoulderLoadKg: 3.5,
    shoulderVelocity: 2.05,
    muscles: [
      { id: 'quads', nameRu: 'Квадрицепс (амортизация)', nameEn: 'Quadriceps (Landing)', baseMvc: 89, phaseShift: 0.77 },
      { id: 'calves', nameRu: 'Икроножные (выпрыгивание)', nameEn: 'Calves (Takeoff)', baseMvc: 86, phaseShift: 0.36 },
      { id: 'deltoids', nameRu: 'Дельтовидная (удар)', nameEn: 'Deltoid (Spike)', baseMvc: 88, phaseShift: 0.54 },
      { id: 'core', nameRu: 'Прямая и косые мышцы', nameEn: 'Abdominals & Obliques', baseMvc: 74, phaseShift: 0.52 },
    ],
  },
  rowing: {
    id: 'rowing',
    kneeActivity: 'rowing',
    shoulderActivity: 'external_rotation',
    naturalHz: 0.50,
    phaseBounds: [0.10, 0.24, 0.42],
    basePowerW: 460,
    baseMet: 11.2,
    baseGrfBw: 1.65,
    impactSensitivity: 0.85,
    anteriorShearBaseN: 70,
    varusValgusAmpDeg: 1.6,
    rotationAmpDeg: 2.0,
    shoulderLoadKg: 11.0,
    shoulderVelocity: 1.1,
    muscles: [
      { id: 'quads', nameRu: 'Квадрицепс (толчок)', nameEn: 'Quadriceps (Drive)', baseMvc: 86, phaseShift: 0.15 },
      { id: 'erectors', nameRu: 'Разгибатели спины', nameEn: 'Lumbar Erectors', baseMvc: 82, phaseShift: 0.24 },
      { id: 'lats', nameRu: 'Широчайшие и ромбовидные', nameEn: 'Lats & Rhomboids', baseMvc: 80, phaseShift: 0.32 },
      { id: 'biceps', nameRu: 'Бицепсы и предплечья', nameEn: 'Biceps & Forearms', baseMvc: 72, phaseShift: 0.34 },
    ],
  },
  boxing: {
    id: 'boxing',
    kneeActivity: 'run',
    shoulderActivity: 'scaption',
    naturalHz: 0.85,
    phaseBounds: [0.26, 0.38, 0.58],
    basePowerW: 510,
    baseMet: 11.0,
    baseGrfBw: 1.75,
    impactSensitivity: 1.05,
    anteriorShearBaseN: 105,
    varusValgusAmpDeg: 3.4,
    rotationAmpDeg: 10.5,
    shoulderLoadKg: 5.0,
    shoulderVelocity: 1.85,
    muscles: [
      { id: 'deltoids', nameRu: 'Передняя дельта и трицепс', nameEn: 'Anterior Deltoid & Triceps', baseMvc: 88, phaseShift: 0.46 },
      { id: 'obliques', nameRu: 'Косые мышцы (ротация)', nameEn: 'Obliques (Hip-Trunk Torque)', baseMvc: 84, phaseShift: 0.42 },
      { id: 'glutes', nameRu: 'Ягодичные (перенос веса)', nameEn: 'Gluteals (Weight Transfer)', baseMvc: 72, phaseShift: 0.36 },
      { id: 'calves', nameRu: 'Икроножные (работа ног)', nameEn: 'Calves (Footwork)', baseMvc: 70, phaseShift: 0.30 },
    ],
  },
};

function wrap01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  const mod = x % 1;
  return mod < 0 ? mod + 1 : mod;
}

function pulse(phase01: number, center: number, width: number): number {
  let d = Math.abs(phase01 - center);
  if (d > 0.5) d = 1 - d;
  const u = d / Math.max(0.05, width);
  return Math.exp(-u * u * 2.2);
}

// =========================================================================
// PERIODIC CUBIC HERMITE KEYFRAME INTERPOLATION (Zero overshoot, C1 smooth!)
// =========================================================================
interface PoseKeyframe {
  t: number; // strictly ascending in [0, 1)
  v: Partial<Record<keyof SportPoseAngles, number>>;
}

const NEUTRAL_POSE_DEG: SportPoseAngles = {
  pelvisY: 0.94,
  pelvisZ: 0,
  pelvisPitch: 4,
  pelvisYaw: 0,
  pelvisRoll: 0,
  spineFlex: 4,
  spineTwist: 0,
  spineRoll: 0,
  thoraxFlex: 3,
  thoraxTwist: 0,
  thoraxRoll: 0,
  headYaw: 0,
  headPitch: 0,
  headRoll: 0,
  leftClavicleElev: 0,
  rightClavicleElev: 0,
  leftShoulderPitch: 4,
  leftShoulderRoll: 8,
  leftShoulderYaw: 0,
  leftElbowFlex: 16,
  leftForearmTwist: 0,
  leftWristFlex: 0,
  leftWristRadial: 0,
  leftHandGrip: 0.25,
  rightShoulderPitch: 4,
  rightShoulderRoll: -8,
  rightShoulderYaw: 0,
  rightElbowFlex: 16,
  rightForearmTwist: 0,
  rightWristFlex: 0,
  rightWristRadial: 0,
  rightHandGrip: 0.25,
  leftHipPitch: -4,
  leftHipRoll: 2,
  leftHipYaw: 0,
  leftKneeFlex: 8,
  leftAnkleDorsi: 0,
  rightHipPitch: -4,
  rightHipRoll: -2,
  rightHipYaw: 0,
  rightKneeFlex: 8,
  rightAnkleDorsi: 0,
  airborneHeight: 0,
  propProgress: 0,
};

const POSE_KEYS = Object.keys(NEUTRAL_POSE_DEG) as (keyof SportPoseAngles)[];
const LINEAR_KEYS = new Set<keyof SportPoseAngles>([
  'pelvisY',
  'pelvisZ',
  'leftHandGrip',
  'rightHandGrip',
  'airborneHeight',
  'propProgress',
]);

/**
 * Evaluates a periodic Fritsch-Carlson monotone cubic Hermite spline across keyframes in [0, 1).
 * Guarantees C1 continuity across the 0 <-> 1 boundary and eliminates artificial sine overshoot!
 */
function sampleCyclicKeyframes(
  keys: PoseKeyframe[],
  phase01: number
): SportPoseAngles {
  const n = keys.length;
  const p = wrap01(phase01);

  // Find active segment [i1, i2] with cyclic wrap
  let i1 = n - 1;
  for (let i = 0; i < n; i += 1) {
    if (keys[i].t <= p) i1 = i;
  }
  const i0 = (i1 - 1 + n) % n;
  const i2 = (i1 + 1) % n;
  const i3 = (i1 + 2) % n;

  const t1 = keys[i1].t;
  const t2Raw = keys[i2].t;
  const dt12 = t2Raw > t1 ? t2Raw - t1 : t2Raw + 1 - t1;
  const dt01 = t1 > keys[i0].t ? t1 - keys[i0].t : t1 + 1 - keys[i0].t;
  const dt23 = keys[i3].t > t2Raw ? keys[i3].t - t2Raw : keys[i3].t + 1 - t2Raw;

  const localP = p >= t1 ? p - t1 : p + 1 - t1;
  const u = Math.max(0, Math.min(1, localP / Math.max(1e-5, dt12)));
  const u2 = u * u;
  const u3 = u2 * u;

  // Cubic Hermite basis functions
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;

  const out: SportPoseAngles = { ...NEUTRAL_POSE_DEG, propProgress: p };

  for (const k of POSE_KEYS) {
    if (k === 'propProgress') continue;
    const def = NEUTRAL_POSE_DEG[k];
    const y0 = keys[i0].v[k] ?? def;
    const y1 = keys[i1].v[k] ?? def;
    const y2 = keys[i2].v[k] ?? def;
    const y3 = keys[i3].v[k] ?? def;

    const d0 = (y1 - y0) / Math.max(1e-4, dt01);
    const d1 = (y2 - y1) / Math.max(1e-4, dt12);
    const d2 = (y3 - y2) / Math.max(1e-4, dt23);

    // Monotone-clamped slopes prevent artificial limb rubber-banding
    const m1 = d0 * d1 > 0 ? (2 * d0 * d1) / (d0 + d1) : 0;
    const m2 = d1 * d2 > 0 ? (2 * d1 * d2) / (d1 + d2) : 0;

    const val = h00 * y1 + h10 * dt12 * m1 + h01 * y2 + h11 * dt12 * m2;
    out[k] = LINEAR_KEYS.has(k) ? val : val * DEG;
  }

  return out;
}

/**
 * Independent periodic pose-channel override track (applies ONLY listed channels without
 * pulling omitted channels toward NEUTRAL_POSE_DEG!).
 */
function poseTrack(
  names: (keyof SportPoseAngles)[],
  rows: number[][]
): (pose: SportPoseAngles, phase: number) => void {
  const keys: PoseKeyframe[] = rows.map(([t, ...values]) => {
    if (values.length !== names.length) {
      throw new Error('Pose track width mismatch');
    }
    const v: PoseKeyframe['v'] = {};
    names.forEach((name, i) => {
      v[name] = values[i];
    });
    return { t, v };
  });
  return (pose, phase) => {
    const sampled = sampleCyclicKeyframes(keys, phase);
    for (const name of names) {
      pose[name] = sampled[name];
    }
  };
}

/**
 * Smooth periodic scalar track (dimensionless or metric) using the exact same monotone Hermite sampler.
 */
export function scalarTrack(rows: number[][]): (phase: number) => number {
  const keys: PoseKeyframe[] = rows.map(([t, x]) => ({ t, v: { pelvisZ: x } }));
  return (p) => sampleCyclicKeyframes(keys, p).pelvisZ;
}

// =========================================================================
// CODEX ASTRA XHIGH — OLYMPIC SPORTS TECHNIQUE TRACKS & SHARED KINEMATICS
// =========================================================================

// 1. Football: .480 dorsal instep contact with knee STILL accelerating through impact (54 -> 32 -> 18 deg!)
const FOOTBALL_TECH_TRACK = poseTrack(
  ['rightHipPitch', 'rightKneeFlex', 'rightAnkleDorsi', 'leftKneeFlex'],
  [
    [0.000, 16, 48, -12, 24],
    [0.240, 33, 110, -22, 36],
    [0.400, -22, 87, -26, 31],
    [0.455, -37, 54, -28, 27],
    [0.480, -44, 32, -28, 25],
    [0.515, -54, 18, -24, 24],
    [0.600, -67, 24, -18, 21],
    [0.680, -72, 34, -14, 18],
    [0.860, -18, 38, -4, 26],
  ]
);

// 2. Basketball: clean shooting pocket -> elbow extension through .48 release -> gooseneck snap -> .59 touchdown -> .69 landing!
const BASKETBALL_ARM_TRACK = poseTrack(
  [
    'pelvisYaw',
    'thoraxTwist',
    'rightShoulderPitch',
    'rightShoulderRoll',
    'rightShoulderYaw',
    'rightElbowFlex',
    'rightWristFlex',
    'leftShoulderPitch',
    'leftElbowFlex',
  ],
  [
    [0.000, 0, 0, -48, -12, 21, 89, -18, -38, 75],
    [0.200, -2, 0, -53, -9, 22, 98, -29, -48, 86],
    [0.320, -4, 0, -64, -9, 19, 98, -36, -64, 86],
    [0.370, -4, 0, -76, -7, 15, 94, -37, -76, 80],
    [0.405, -4, 0, -94, -6, 12, 90, -38, -90, 72],
    [0.440, -4, 0, -114, -6, 8, 76, -36, -98, 62],
    [0.470, -4, 0, -123, -5, 5, 56, -32, -101, 54],
    [0.480, -4, 0, -124, -5, 4, 32, -27, -101, 54],
    [0.505, -4, 0, -128, -5, 3, 12, 23, -99, 62],
    [0.590, -2, 0, -134, -6, 4, 16, 38, -80, 70],
    [0.720, 0, 0, -87, -10, 11, 59, 12, -56, 82],
    [0.860, 0, 0, -50, -12, 20, 82, -12, -40, 80],
  ]
);

const BASKETBALL_LEG_TRACK = poseTrack(
  [
    'pelvisPitch',
    'spineFlex',
    'thoraxFlex',
    'leftHipPitch',
    'leftKneeFlex',
    'leftAnkleDorsi',
    'rightHipPitch',
    'rightKneeFlex',
    'rightAnkleDorsi',
  ],
  [
    [0.00, 14, 10, 6, -38, 52, 16, -36, 50, 16],
    [0.20, 22, 14, 8, -64, 86, 25, -62, 84, 25],
    [0.37, 4, 2, -2, -12, 18, -28, -10, 16, -30],
    [0.48, -2, -2, -4, -10, 14, -30, -12, 16, -30],
    [0.59, 8, 5, 3, -22, 28, -8, -24, 30, -8],
    [0.69, 18, 12, 8, -58, 80, 24, -58, 80, 24],
    [0.86, 15, 10, 6, -42, 58, 18, -40, 56, 18],
  ]
);

// 3. Tennis: monotone periodic timing warp (exact slope 5 at .54 -> ~18.1 m/s pro forehand whip!)
const TENNIS_PHASE_DELTA = scalarTrack([
  [0.00, 0.00],
  [0.22, 0.00],
  [0.40, 0.00],
  [0.49, -0.04],
  [0.53, -0.04],
  [0.54, 0.00],
  [0.55, 0.04],
  [0.62, 0.04],
  [0.74, -0.02],
  [0.88, 0.00],
]);

// 4. Padel: compact back-glass forehand preparation & crisp forward contact (clean chin-clear finish!)
const PADEL_TECH_TRACK = poseTrack(
  ['pelvisYaw', 'spineTwist', 'thoraxTwist', 'rightShoulderPitch', 'rightElbowFlex'],
  [
    [0.00, 0, 0, 0, -34, 96],
    [0.24, -22, -8, -12, 14, 76],
    [0.42, 2, -6, -8, -14, 65],
    [0.54, 17, 6, 9, -54, 34],
    [0.74, 29, 8, 12, -72, 68],
    [0.88, 9, 3, 4, -38, 92],
  ]
);

// 5. Golf: constraint-tested pelvis height/shift, trail forefoot pivot, and 57-deg swing plane phi(p)
const GOLF_PELVIS_Y_TRACK = scalarTrack([
  [0.00, 0.883],
  [0.24, 0.872],
  [0.42, 0.860],
  [0.54, 0.882],
  [0.68, 0.893],
  [0.76, 0.892],
  [0.90, 0.881],
]);
const GOLF_PELVIS_X_TRACK = scalarTrack([
  [0.00, 0.000],
  [0.24, -0.042],
  [0.42, 0.010],
  [0.54, 0.057],
  [0.76, 0.092],
  [0.90, 0.024],
]);
const GOLF_TRAIL_FOOT_PITCH_TRACK = scalarTrack([
  [0.00, 0],
  [0.24, 0],
  [0.42, 5],
  [0.54, 16],
  [0.68, 33],
  [0.76, 39],
  [0.90, 9],
]);
const GOLF_TRAIL_FOOT_YAW_TRACK = scalarTrack([
  [0.00, -9],
  [0.24, -12],
  [0.42, -4],
  [0.54, 13],
  [0.68, 39],
  [0.76, 53],
  [0.90, 12],
]);
// Double-pendulum golf swing: armPhi drives the hand arc (-108° top -> +106° left-ear finish),
// while clubPhi adds authentic radial wrist cock (-182° horizontal backswing top) & PGA wrap-around finish (+218° behind left shoulder)!
const GOLF_ARM_PHI_TRACK = scalarTrack([
  [0.000, 3],
  [0.080, -7],
  [0.250, -96],
  [0.370, -112],
  [0.440, -84],
  [0.524, -26],
  [0.540, 4],
  [0.558, 36],
  [0.640, 88],
  [0.750, 108],
  [0.840, 106],
  [0.950, 7],
]);
const GOLF_CLUB_PHI_TRACK = scalarTrack([
  [0.000, 3],
  [0.080, -10],
  [0.250, -158],
  [0.370, -184],
  [0.440, -146],
  [0.524, -42],
  [0.540, 4],
  [0.558, 54],
  [0.640, 142],
  [0.750, 194],
  [0.840, 190],
  [0.950, 10],
]);
const GOLF_CLUB_WRAP_YAW_TRACK = scalarTrack([
  [0.000, 0],
  [0.250, -10],
  [0.370, -14],
  [0.540, 0],
  [0.640, 14],
  [0.750, 34],
  [0.840, 32],
  [0.950, 0],
]);

export function sampleGolfTrack(phase01: number): {
  pelvisY: number;
  pelvisX: number;
  trailFootPitchDeg: number;
  trailFootYawDeg: number;
  armPhiDeg: number;
  clubPhiDeg: number;
  clubWrapYawDeg: number;
} {
  const p = wrap01(phase01);
  return {
    pelvisY: GOLF_PELVIS_Y_TRACK(p),
    pelvisX: GOLF_PELVIS_X_TRACK(p),
    trailFootPitchDeg: GOLF_TRAIL_FOOT_PITCH_TRACK(p),
    trailFootYawDeg: GOLF_TRAIL_FOOT_YAW_TRACK(p),
    armPhiDeg: GOLF_ARM_PHI_TRACK(p),
    clubPhiDeg: GOLF_CLUB_PHI_TRACK(p),
    clubWrapYawDeg: GOLF_CLUB_WRAP_YAW_TRACK(p),
  };
}

// 6. Running: symmetric bilateral fast upright stride (paw-back touchdown under hip, yielding knee, folded heel!)
const RUN_HIP_TRACK = scalarTrack([
  [0.00, -16],
  [0.09, -6],
  [0.20, 15],
  [0.26, 23],
  [0.40, 14],
  [0.50, -9],
  [0.63, -53],
  [0.74, -68],
  [0.86, -54],
  [0.94, -33],
]);
const RUN_KNEE_TRACK = scalarTrack([
  [0.00, 22],
  [0.09, 34],
  [0.20, 25],
  [0.26, 47],
  [0.40, 99],
  [0.50, 103],
  [0.63, 87],
  [0.74, 82],
  [0.86, 43],
  [0.94, 24],
]);
const RUN_ANKLE_TRACK = scalarTrack([
  [0.00, 6],
  [0.09, 14],
  [0.20, -20],
  [0.26, -25],
  [0.40, -12],
  [0.50, -2],
  [0.63, 7],
  [0.74, 9],
  [0.86, 9],
  [0.94, 7],
]);
const RUN_SH_PITCH_TRACK = scalarTrack([
  [0.00, 30],
  [0.09, 16],
  [0.20, -20],
  [0.26, -31],
  [0.40, -40],
  [0.50, -37],
  [0.63, -14],
  [0.74, 10],
  [0.86, 28],
  [0.94, 34],
]);
const RUN_ELBOW_TRACK = scalarTrack([
  [0.00, 78],
  [0.09, 84],
  [0.20, 96],
  [0.26, 97],
  [0.40, 103],
  [0.50, 104],
  [0.63, 95],
  [0.74, 89],
  [0.86, 83],
  [0.94, 77],
]);

// 7. Cycling: unified exact 34-deg BDC law-of-cosines solver shared by evaluateSportFrame & 3D IK!
export function computeCyclingFittedKneeRad(
  phase01: number,
  sideSign: number,
  derived: DerivedAnthropometry
): number {
  const H = derived.heightScale;
  const T = derived.segmentThicknessScale;
  const W = derived.pelvisWidthScale;
  const th = wrap01(phase01) * TAU;
  const crankR = Math.max(0.145, Math.min(0.175, 0.165 * H));
  const cX = 0;
  const cY = -0.03644;
  const cZ = 0.10104;

  // BDC fit for hip position (matches wholeBodyModel.ts fitBikeForProfile identically!)
  const betaBDC = 18 * DEG;
  const bBDC = Math.atan2(T * Math.sin(betaBDC), H * Math.cos(betaBDC));
  const cleatYBdc = 0.34 - crankR + 0.013 * Math.cos(betaBDC);
  const cleatZBdc = 0.02 + 0.013 * Math.sin(betaBDC);
  const ankleXBdc = 0.095 / T;
  const ankleYBdc = cleatYBdc / H - (cY * Math.cos(bBDC) - cZ * Math.sin(bBDC));
  const ankleZBdc = cleatZBdc / T - (cY * Math.sin(bBDC) + cZ * Math.cos(bBDC));
  const hipXBdc = 0.098 * W;
  const hipZBdc = 0.02 / T - 0.17;
  const d2Bdc = 0.425 * 0.425 + 0.405 * 0.405 + 2 * 0.425 * 0.405 * Math.cos(34 * DEG);
  const hipYBdc =
    ankleYBdc +
    Math.sqrt(
      Math.max(
        0.05,
        d2Bdc -
          (hipXBdc - ankleXBdc) * (hipXBdc - ankleXBdc) -
          (hipZBdc - ankleZBdc) * (hipZBdc - ankleZBdc)
      )
    );

  // Live crank position for requested side (+1 left, -1 right)
  const c = sideSign * Math.cos(th);
  const v = sideSign * Math.sin(th);
  const beta = (10 - 8 * c + 4 * v) * DEG;
  const pX = sideSign * 0.095;
  const pY = 0.34 + crankR * c + 0.013 * Math.cos(beta);
  const pZ = 0.02 + crankR * v + 0.013 * Math.sin(beta);
  const b = Math.atan2(T * Math.sin(beta), H * Math.cos(beta));
  const aX = pX / T - cX;
  const aY = pY / H - (cY * Math.cos(b) - cZ * Math.sin(b));
  const aZ = pZ / T - (cY * Math.sin(b) + cZ * Math.cos(b));

  const hX = sideSign * hipXBdc;
  const d2 = (aX - hX) * (aX - hX) + (aY - hipYBdc) * (aY - hipYBdc) + (aZ - hipZBdc) * (aZ - hipZBdc);
  const cosK = Math.max(-1, Math.min(1, (d2 - 0.425 * 0.425 - 0.405 * 0.405) / (2 * 0.425 * 0.405)));
  return Math.acos(cosK);
}

// 8. Swimming (Front Crawl): cyclic 3D wrist & elbow-pole landmark table for true high-elbow EVF pull & clean shoulder-line entry!
const CRAWL_WRIST_DX = scalarTrack([
  [0.00, 0.025], [0.10, 0.032], [0.21, 0.025], [0.32, 0.020], [0.43, 0.045],
  [0.52, 0.055], [0.64, 0.165], [0.76, 0.190], [0.88, 0.135], [0.95, 0.060],
]);
const CRAWL_WRIST_Y = scalarTrack([
  [0.00, 0.825], [0.10, 0.700], [0.21, 0.510], [0.32, 0.505], [0.43, 0.590],
  [0.52, 0.790], [0.64, 0.915], [0.76, 0.930], [0.88, 0.925], [0.95, 0.885],
]);
const CRAWL_WRIST_DZ = scalarTrack([
  [0.00, 0.495], [0.10, 0.455], [0.21, 0.305], [0.32, 0.045], [0.43, -0.285],
  [0.52, -0.455], [0.64, -0.240], [0.76, 0.055], [0.88, 0.305], [0.95, 0.450],
]);
const CRAWL_ELBOW_DX = scalarTrack([
  [0.00, 0.035], [0.10, 0.085], [0.21, 0.170], [0.32, 0.165], [0.43, 0.155],
  [0.52, 0.125], [0.64, 0.195], [0.76, 0.210], [0.88, 0.175], [0.95, 0.095],
]);
const CRAWL_ELBOW_Y = scalarTrack([
  [0.00, 0.845], [0.10, 0.775], [0.21, 0.695], [0.32, 0.635], [0.43, 0.675],
  [0.52, 0.875], [0.64, 1.075], [0.76, 1.135], [0.88, 1.055], [0.95, 0.955],
]);
const CRAWL_ELBOW_DZ = scalarTrack([
  [0.00, 0.270], [0.10, 0.255], [0.21, 0.180], [0.32, 0.025], [0.43, -0.180],
  [0.52, -0.250], [0.64, -0.140], [0.76, 0.050], [0.88, 0.200], [0.95, 0.250],
]);

export function sampleCrawlIkTrack(uPhase: number): {
  wristDx: number;
  wristY: number;
  wristDz: number;
  elbowDx: number;
  elbowY: number;
  elbowDz: number;
} {
  const u = wrap01(uPhase);
  return {
    wristDx: CRAWL_WRIST_DX(u),
    wristY: CRAWL_WRIST_Y(u),
    wristDz: CRAWL_WRIST_DZ(u),
    elbowDx: CRAWL_ELBOW_DX(u),
    elbowY: CRAWL_ELBOW_Y(u),
    elbowDz: CRAWL_ELBOW_DZ(u),
  };
}

// Analytical target palm normals in root space for Front Crawl (left-side sign; multiply nx by sideSign +1/-1!)
// Ensures palms face downward (-Y) at entry/glide, backward (-Z) during underwater pull, and inward-down (-s*X, -Y)
// during vertical-forearm high-elbow recovery (zero collinear flip, never skyward!)
const CRAWL_PALM_NX = scalarTrack([
  [0.00, -0.14], [0.12, -0.24], [0.28, -0.18], [0.40, -0.10], [0.50, -0.58], [0.64, -0.86], [0.76, -0.88], [0.88, -0.56], [0.95, -0.26],
]);
const CRAWL_PALM_NY = scalarTrack([
  [0.00, -0.94], [0.12, -0.48], [0.28, -0.34], [0.40, -0.82], [0.50, -0.80], [0.64, -0.46], [0.76, -0.40], [0.88, -0.76], [0.95, -0.92],
]);
const CRAWL_PALM_NZ = scalarTrack([
  [0.00, -0.28], [0.12, -0.84], [0.28, -0.92], [0.40, -0.56], [0.50, -0.14], [0.64, -0.22], [0.76, -0.24], [0.88, -0.32], [0.95, -0.28],
]);
const CRAWL_WRIST_CUP = scalarTrack([
  [0.00, -0.02], [0.12, -0.10], [0.28, -0.12], [0.43, -0.08], [0.54, 0.00], [0.76, 0.02], [0.92, 0.00],
]);

export function sampleCrawlPalmTarget(uPhase: number): {
  nx: number;
  ny: number;
  nz: number;
  wristCupRad: number;
} {
  const u = wrap01(uPhase);
  return {
    nx: CRAWL_PALM_NX(u),
    ny: CRAWL_PALM_NY(u),
    nz: CRAWL_PALM_NZ(u),
    wristCupRad: CRAWL_WRIST_CUP(u),
  };
}

// Analytical target palm normals in root space for Breaststroke (left-side sign; multiply nx by sideSign +1/-1!)
// Palms stay flat downward (-Y) in glide & shoot, pitched outward-back in outsweep, and inward-back in insweep!
const BREAST_PALM_NX = scalarTrack([
  [0.00, 0.00], [0.15, 0.48], [0.30, 0.36], [0.43, -0.36], [0.56, -0.16], [0.77, 0.00], [0.84, 0.00],
]);
const BREAST_PALM_NY = scalarTrack([
  [0.00, -0.98], [0.15, -0.68], [0.30, -0.56], [0.43, -0.54], [0.56, -0.95], [0.77, -0.98], [0.84, -0.98],
]);
const BREAST_PALM_NZ = scalarTrack([
  [0.00, -0.18], [0.15, -0.55], [0.30, -0.74], [0.43, -0.76], [0.56, -0.24], [0.77, -0.18], [0.84, -0.18],
]);
const BREAST_WRIST_CUP = scalarTrack([
  [0.00, 0.00], [0.15, -0.06], [0.30, -0.10], [0.43, -0.12], [0.56, 0.00], [0.77, 0.00], [0.84, 0.00],
]);

export function sampleBreaststrokePalmTarget(phase01: number): {
  nx: number;
  ny: number;
  nz: number;
  wristCupRad: number;
} {
  const p = wrap01(phase01);
  return {
    nx: BREAST_PALM_NX(p),
    ny: BREAST_PALM_NY(p),
    nz: BREAST_PALM_NZ(p),
    wristCupRad: BREAST_WRIST_CUP(p),
  };
}

// 9. Breaststroke: true ankle turnout & eversion during whip-kick catch (.43..0.77)
const BREAST_ANKLE_TURN_TRACK = scalarTrack([
  [0.00, 0],
  [0.43, 4],
  [0.56, 23],
  [0.64, 26],
  [0.77, 3],
  [0.84, 0],
]);
const BREAST_ANKLE_EV_TRACK = scalarTrack([
  [0.00, 0],
  [0.43, 2],
  [0.56, 9],
  [0.64, 10],
  [0.77, 2],
  [0.84, 0],
]);

export function sampleBreaststrokeAnkle(phase01: number): {
  turnDeg: number;
  eversionDeg: number;
} {
  const p = wrap01(phase01);
  return {
    turnDeg: BREAST_ANKLE_TURN_TRACK(p),
    eversionDeg: BREAST_ANKLE_EV_TRACK(p),
  };
}

// 10. Weightlifting: neutral braced trunk + deep 122-deg knee squat track (paired with exact bar-over-midfoot IK!)
const SQUAT_TECH_TRACK = poseTrack(
  ['leftKneeFlex', 'rightKneeFlex', 'pelvisPitch', 'spineFlex', 'thoraxFlex', 'headPitch'],
  [
    [0.00, 9, 9, 6, 2, 1, -4],
    [0.12, 12, 12, 7, 2, 1, -5],
    [0.30, 72, 72, 25, 3, 2, -14],
    [0.50, 122, 122, 33, 3, 2, -20],
    [0.59, 99, 99, 31, 3, 2, -18],
    [0.72, 59, 59, 23, 3, 2, -13],
    [0.90, 9, 9, 6, 2, 1, -4],
  ]
);

// 11. Volleyball: retimed .39 takeoff / .46 bow-and-arrow / .54 high open-hand contact / .69 touchdown / .77 landing
const VOLLEYBALL_UPPER_TRACK = poseTrack(
  [
    'pelvisPitch',
    'spineFlex',
    'thoraxFlex',
    'pelvisYaw',
    'spineTwist',
    'thoraxTwist',
    'rightShoulderPitch',
    'rightShoulderRoll',
    'rightShoulderYaw',
    'rightElbowFlex',
    'rightWristFlex',
    'leftShoulderPitch',
    'leftElbowFlex',
  ],
  [
    [0.000, 12, 8, 5, -12, 0, 12, 48, -18, 0, 20, 0, 44, 18],
    [0.300, 17, 7, 5, -13, 0, 4, 50, -14, 0, 18, 0, 52, 18],
    [0.380, 2, 0, -2, -16, 0, -8, -96, -52, 42, 86, -12, -132, 18],
    [0.455, -6, -4, -6, -22, 0, -18, -94, -76, 56, 108, -18, -138, 16],
    [0.503, -2, -2, -2, -19, 0, -9, -122, -45, 15, 72, -13, -96, 42],
    [0.540, 0, 2, 3, -14, 0, 1, -145, -16, -2, 18, -2, -54, 65],
    [0.575, 5, 4, 4, -5, 0, 9, -139, -13, 4, 11, 26, -28, 85],
    [0.690, 9, 5, 5, 0, 0, 12, -73, -15, 8, 40, 20, -26, 68],
    [0.770, 14, 7, 5, -4, 0, 8, -35, -16, 4, 52, 10, -30, 52],
    [0.900, 10, 5, 4, -8, 0, 2, 5, -14, 0, 30, 0, 4, 26],
  ]
);

const VOLLEYBALL_LEG_TRACK = poseTrack(
  ['leftHipPitch', 'leftKneeFlex', 'leftAnkleDorsi', 'rightHipPitch', 'rightKneeFlex', 'rightAnkleDorsi'],
  [
    [0.00, -48, 66, 18, -46, 64, 16],
    [0.30, -64, 82, 24, -62, 80, 22],
    [0.39, -10, 16, -30, -8, 16, -30],
    [0.46, 16, 58, -28, 18, 62, -28],
    [0.54, -18, 22, -24, -16, 20, -24],
    [0.69, -24, 30, -8, -24, 30, -8],
    [0.77, -64, 86, 24, -64, 86, 24],
    [0.90, -42, 56, 16, -40, 54, 16],
  ]
);

// 12. Rowing: true Concept2 Legs->Back->Arms drive & Arms->Back->Legs recovery (12 deg straight arms at catch -> 94 deg finish!)
const ROWING_TECH_TRACK = poseTrack(
  ['leftKneeFlex', 'rightKneeFlex', 'pelvisPitch', 'spineFlex', 'thoraxFlex', 'leftElbowFlex', 'rightElbowFlex'],
  [
    [0.00, 116, 116, 17, 3, 2, 12, 12],
    [0.15, 66, 66, 17, 3, 2, 12, 12],
    [0.23, 31, 31, 9, 3, 2, 15, 15],
    [0.29, 17, 17, -4, 2, 1, 39, 39],
    [0.35, 15, 15, -14, 2, 1, 94, 94],
    [0.43, 15, 15, -14, 2, 1, 20, 20],
    [0.48, 15, 15, -10, 2, 1, 12, 12],
    [0.57, 16, 16, 16, 3, 2, 12, 12],
    [0.78, 72, 72, 17, 3, 2, 12, 12],
  ]
);

// 13. Boxing: tucked head, rear forefoot pivot & cheek-hugging high-guard IK weights
const BOXING_HEAD_TRACK = poseTrack(
  ['headPitch', 'headRoll'],
  [
    [0.00, 5, 0],
    [0.18, 5, 2],
    [0.32, 6, 2],
    [0.48, 5, -3],
    [0.68, 6, -2],
    [0.84, 5, 0],
  ]
);
const BOXING_RFOOT_YAW_TRACK = scalarTrack([
  [0.00, -12], [0.18, -12], [0.32, -10], [0.48, 9], [0.68, -4], [0.84, -12],
]);
const BOXING_RFOOT_PITCH_TRACK = scalarTrack([
  [0.00, 5], [0.18, 6], [0.32, 7], [0.48, 17], [0.68, 8], [0.84, 5],
]);
const BOXING_LGUARD_W_TRACK = scalarTrack([
  [0.00, 0.85], [0.22, 0.00], [0.34, 0.85], [0.48, 0.92], [0.68, 0.85], [0.84, 0.85],
]);
const BOXING_RGUARD_W_TRACK = scalarTrack([
  [0.00, 0.85], [0.22, 0.92], [0.34, 0.85], [0.48, 0.00], [0.68, 0.85], [0.84, 0.85],
]);

export function sampleBoxingGuardTrack(phase01: number): {
  rightFootYawDeg: number;
  rightFootPitchDeg: number;
  leftGuardW: number;
  rightGuardW: number;
} {
  const p = wrap01(phase01);
  return {
    rightFootYawDeg: BOXING_RFOOT_YAW_TRACK(p),
    rightFootPitchDeg: BOXING_RFOOT_PITCH_TRACK(p),
    leftGuardW: Math.max(0, Math.min(1, BOXING_LGUARD_W_TRACK(p))),
    rightGuardW: Math.max(0, Math.min(1, BOXING_RGUARD_W_TRACK(p))),
  };
}

// =========================================================================
// BIOMECHANICALLY AUTHORED SPORT CLIPS (ALL DEGREES, CLINICAL CONVENTIONS!)
// Bind pose: +Z forward, +X anatomical left, limbs hang -Y.
// - Hip/Shoulder pitch < 0 swings limb FORWARD (flexion); > 0 swings BACKWARD (extension).
// - Knee/Elbow flex > 0 bends joint naturally.
// - AnkleDorsi > 0 lifts toes UP (dorsiflexion); < 0 points toes DOWN (plantarflexion).
// - Left shoulder roll > 0 abducts OUTWARD; Right shoulder roll < 0 abducts OUTWARD.
// =========================================================================

const FOOTBALL_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Dynamic approach stride, gaze locked onto the ball, athletic lean
    t: 0.0,
    v: {
      pelvisY: 0.92, pelvisPitch: 11, pelvisYaw: 14, pelvisRoll: 3,
      spineFlex: 8, spineTwist: -6, spineRoll: 2, thoraxFlex: 6, thoraxTwist: -10, thoraxRoll: 2,
      headPitch: 16, headYaw: -4, headRoll: -4,
      leftHipPitch: -32, leftKneeFlex: 24, leftAnkleDorsi: 10,
      rightHipPitch: 16, rightKneeFlex: 48, rightAnkleDorsi: -12,
      leftShoulderPitch: 20, leftShoulderRoll: 24, leftElbowFlex: 64, leftHandGrip: 0.35,
      rightShoulderPitch: -28, rightShoulderRoll: -18, rightElbowFlex: 74, rightHandGrip: 0.35,
    },
  },
  {
    // 0.24: Plant left foot firmly, full tension arc — right hip back, knee cocked, trunk leans laterally over plant leg!
    t: 0.24,
    v: {
      pelvisY: 0.88, pelvisPitch: 12, pelvisYaw: -32, pelvisRoll: -10,
      spineFlex: 6, spineTwist: 14, spineRoll: -6, thoraxFlex: 4, thoraxTwist: 20, thoraxRoll: -6,
      headPitch: 18, headYaw: 10, headRoll: 14,
      leftClavicleElev: 10, rightClavicleElev: 2,
      leftHipPitch: -28, leftHipRoll: 4, leftKneeFlex: 36, leftAnkleDorsi: 16,
      rightHipPitch: 38, rightHipRoll: -6, rightKneeFlex: 112, rightAnkleDorsi: -28,
      leftShoulderPitch: -46, leftShoulderRoll: 56, leftShoulderYaw: 12, leftElbowFlex: 34, leftHandGrip: 0.25,
      rightShoulderPitch: 16, rightShoulderRoll: -38, rightElbowFlex: 68, rightHandGrip: 0.45,
    },
  },
  {
    // 0.40: KINETIC WHIP LAG! Right thigh ALREADY drives forward while shin still lags cocked at 86 deg!
    t: 0.40,
    v: {
      pelvisY: 0.89, pelvisPitch: 8, pelvisYaw: -2, pelvisRoll: -14,
      spineFlex: 5, spineTwist: 2, spineRoll: -8, thoraxFlex: 4, thoraxTwist: 4, thoraxRoll: -8,
      headPitch: 18, headYaw: 2, headRoll: 18,
      leftClavicleElev: 12, rightClavicleElev: 4,
      leftHipPitch: -22, leftHipRoll: 6, leftKneeFlex: 30, leftAnkleDorsi: 14,
      rightHipPitch: -22, rightHipRoll: -4, rightKneeFlex: 86, rightAnkleDorsi: -34,
      leftShoulderPitch: -10, leftShoulderRoll: 64, leftElbowFlex: 42, leftHandGrip: 0.35,
      rightShoulderPitch: -12, rightShoulderRoll: -28, rightElbowFlex: 82, rightHandGrip: 0.55,
    },
  },
  {
    // 0.50: Instep Ball Strike! Explosive knee extension snap, locked plantarflexed ankle, counter-leaning torso!
    t: 0.50,
    v: {
      pelvisY: 0.90, pelvisPitch: 4, pelvisYaw: 18, pelvisRoll: -13,
      spineFlex: 4, spineTwist: -10, spineRoll: -7, thoraxFlex: 2, thoraxTwist: -16, thoraxRoll: -6,
      headPitch: 14, headYaw: -4, headRoll: 16,
      leftClavicleElev: 10,
      leftHipPitch: -18, leftHipRoll: 6, leftKneeFlex: 22, leftAnkleDorsi: 10,
      rightHipPitch: -48, rightHipRoll: -2, rightKneeFlex: 14, rightAnkleDorsi: -36,
      leftShoulderPitch: 30, leftShoulderRoll: 56, leftElbowFlex: 46, leftHandGrip: 0.35,
      rightShoulderPitch: -38, rightShoulderRoll: -24, rightElbowFlex: 78, rightHandGrip: 0.55,
    },
  },
  {
    // 0.68: High athletic follow-through! Gaze rises to track the ball flight!
    t: 0.68,
    v: {
      pelvisY: 0.93, pelvisPitch: -5, pelvisYaw: 36, pelvisRoll: -8,
      spineFlex: -3, spineTwist: -16, spineRoll: -4, thoraxFlex: -4, thoraxTwist: -20, thoraxRoll: -4,
      headPitch: -8, headYaw: -10, headRoll: 10,
      leftHipPitch: -10, leftKneeFlex: 16, leftAnkleDorsi: 2,
      rightHipPitch: -76, rightKneeFlex: 32, rightAnkleDorsi: -18,
      leftShoulderPitch: 48, leftShoulderRoll: 38, leftElbowFlex: 58, leftHandGrip: 0.25,
      rightShoulderPitch: -52, rightShoulderRoll: -18, rightElbowFlex: 88, rightHandGrip: 0.35,
    },
  },
  {
    // 0.86: Controlled landing deceleration returning into athletic stride
    t: 0.86,
    v: {
      pelvisY: 0.91, pelvisPitch: 8, pelvisYaw: 20, pelvisRoll: 0,
      spineFlex: 6, spineTwist: -8, spineRoll: 0, thoraxFlex: 5, thoraxTwist: -12, thoraxRoll: 0,
      headPitch: 6, headYaw: -6, headRoll: 0,
      leftHipPitch: -22, leftKneeFlex: 26, leftAnkleDorsi: 8,
      rightHipPitch: -18, rightKneeFlex: 38, rightAnkleDorsi: -4,
      leftShoulderPitch: 24, leftShoulderRoll: 24, leftElbowFlex: 62, leftHandGrip: 0.30,
      rightShoulderPitch: -28, rightShoulderRoll: -18, rightElbowFlex: 72, rightHandGrip: 0.30,
    },
  },
];

const BASKETBALL_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Triple-threat gather (athletic knees ready, soft hands cradling ball, eyes locked on rim)
    t: 0.0,
    v: {
      pelvisY: 0.86, pelvisPitch: 14, spineFlex: 10, thoraxFlex: 6,
      headPitch: -10,
      leftHipPitch: -38, leftHipRoll: 6, leftKneeFlex: 52, leftAnkleDorsi: 16,
      rightHipPitch: -36, rightHipRoll: -6, rightKneeFlex: 50, rightAnkleDorsi: 16,
      leftShoulderPitch: -48, leftShoulderRoll: 14, leftShoulderYaw: -16, leftElbowFlex: 98, leftWristFlex: -12, leftHandGrip: 0.22,
      rightShoulderPitch: -52, rightShoulderRoll: -14, rightShoulderYaw: 16, rightElbowFlex: 104, rightWristFlex: -22, rightHandGrip: 0.22,
    },
  },
  {
    // 0.20: Deep countermovement dip loading quads/glutes while lifting ball into shooting pocket
    t: 0.20,
    v: {
      pelvisY: 0.75, pelvisPitch: 22, spineFlex: 14, thoraxFlex: 8,
      headPitch: -18,
      leftHipPitch: -64, leftHipRoll: 8, leftKneeFlex: 86, leftAnkleDorsi: 25,
      rightHipPitch: -62, rightHipRoll: -8, rightKneeFlex: 84, rightAnkleDorsi: 25,
      leftShoulderPitch: -66, leftShoulderRoll: 16, leftShoulderYaw: -20, leftElbowFlex: 108, leftWristFlex: -18, leftHandGrip: 0.20,
      rightShoulderPitch: -74, rightShoulderRoll: -12, rightShoulderYaw: 12, rightElbowFlex: 114, rightWristFlex: -38, rightHandGrip: 0.20,
    },
  },
  {
    // 0.34: Explosive triple-extension takeoff launch, right shooting elbow tucked directly under ball!
    t: 0.34,
    v: {
      pelvisY: 1.04, airborneHeight: 0.09, pelvisPitch: 4, pelvisYaw: -6,
      spineFlex: 2, thoraxFlex: -2, thoraxTwist: -6, headPitch: -20,
      leftClavicleElev: 14, rightClavicleElev: 18,
      leftHipPitch: -12, leftKneeFlex: 18, leftAnkleDorsi: -28,
      rightHipPitch: -10, rightKneeFlex: 16, rightAnkleDorsi: -30,
      leftShoulderPitch: -108, leftShoulderRoll: 14, leftShoulderYaw: -16, leftElbowFlex: 68, leftWristFlex: -10, leftHandGrip: 0.18,
      rightShoulderPitch: -116, rightShoulderRoll: -10, rightShoulderYaw: 8, rightElbowFlex: 74, rightWristFlex: -42, rightHandGrip: 0.18,
    },
  },
  {
    // 0.48: Apex Jump Shot Release! Clean vertical hang, gooseneck wrist snap + open fingers!
    t: 0.48,
    v: {
      pelvisY: 1.20, airborneHeight: 0.22, pelvisPitch: -3, pelvisYaw: -12,
      spineFlex: -3, thoraxFlex: -6, thoraxTwist: -10, headPitch: -18, headYaw: 12,
      leftClavicleElev: 18, rightClavicleElev: 26,
      leftHipPitch: -8, leftKneeFlex: 12, leftAnkleDorsi: -34,
      rightHipPitch: -12, rightKneeFlex: 16, rightAnkleDorsi: -34,
      leftShoulderPitch: -128, leftShoulderRoll: 18, leftElbowFlex: 38, leftWristFlex: 4, leftHandGrip: 0.10,
      rightShoulderPitch: -150, rightShoulderRoll: -8, rightElbowFlex: 12, rightForearmTwist: -18, rightWristFlex: 54, rightHandGrip: 0.10,
    },
  },
  {
    // 0.64: Mid-air descent holding clean shooter's follow-through
    t: 0.64,
    v: {
      pelvisY: 1.06, airborneHeight: 0.10, pelvisPitch: 4, pelvisYaw: -6,
      spineFlex: 2, thoraxFlex: 0, headPitch: -10, headYaw: 6,
      leftClavicleElev: 10, rightClavicleElev: 14,
      leftHipPitch: -26, leftKneeFlex: 34, leftAnkleDorsi: -10,
      rightHipPitch: -26, rightKneeFlex: 34, rightAnkleDorsi: -10,
      leftShoulderPitch: -102, leftShoulderRoll: 22, leftElbowFlex: 48, leftHandGrip: 0.18,
      rightShoulderPitch: -124, rightShoulderRoll: -14, rightElbowFlex: 24, rightWristFlex: 42, rightHandGrip: 0.15,
    },
  },
  {
    // 0.80: Soft springy landing absorption (knees bend deeply, ankles dorsiflex +24 deg)
    t: 0.80,
    v: {
      pelvisY: 0.78, airborneHeight: 0, pelvisPitch: 18, spineFlex: 12, thoraxFlex: 8,
      headPitch: -6,
      leftClavicleElev: 4, rightClavicleElev: 6,
      leftHipPitch: -58, leftHipRoll: 8, leftKneeFlex: 80, leftAnkleDorsi: 24,
      rightHipPitch: -58, rightHipRoll: -8, rightKneeFlex: 80, rightAnkleDorsi: 24,
      leftShoulderPitch: -68, leftShoulderRoll: 22, leftElbowFlex: 68, leftHandGrip: 0.25,
      rightShoulderPitch: -74, rightShoulderRoll: -20, rightElbowFlex: 62, rightWristFlex: 14, rightHandGrip: 0.25,
    },
  },
];

const TENNIS_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Low wide athletic split-step ready stance (Semi-Western forehand grip calibrated!)
    t: 0.0,
    v: {
      pelvisY: 0.84, pelvisPitch: 16, spineFlex: 10, thoraxFlex: 8,
      headPitch: -10,
      leftHipPitch: -38, leftHipRoll: 12, leftKneeFlex: 48, leftAnkleDorsi: 16,
      rightHipPitch: -38, rightHipRoll: -12, rightKneeFlex: 48, rightAnkleDorsi: 16,
      leftShoulderPitch: -46, leftShoulderRoll: 14, leftShoulderYaw: -18, leftElbowFlex: 88, leftHandGrip: 0.55,
      rightShoulderPitch: -13, rightShoulderRoll: 17, rightShoulderYaw: 10, rightElbowFlex: 100, rightForearmTwist: 55, rightWristFlex: -24, rightWristRadial: 13, rightHandGrip: 1.0,
    },
  },
  {
    // 0.22: Deep open-stance unit turn coil (80-deg X-factor!), right knee heavily loaded, left arm tracks ball!
    t: 0.22,
    v: {
      pelvisY: 0.80, pelvisPitch: 18, pelvisYaw: -38, pelvisRoll: -6,
      spineFlex: 10, spineTwist: -16, spineRoll: -4, thoraxFlex: 8, thoraxTwist: -26, thoraxRoll: -4,
      headYaw: 54, headPitch: -8, headRoll: 8,
      leftClavicleElev: 6, rightClavicleElev: 10,
      leftHipPitch: -32, leftHipRoll: 14, leftKneeFlex: 44, leftAnkleDorsi: 14,
      rightHipPitch: -54, rightHipRoll: -16, rightKneeFlex: 64, rightAnkleDorsi: 22,
      leftShoulderPitch: -64, leftShoulderRoll: 10, leftShoulderYaw: -34, leftElbowFlex: 38, leftHandGrip: 0.20,
      rightShoulderPitch: 55, rightShoulderRoll: -67, rightShoulderYaw: 21, rightElbowFlex: 50, rightForearmTwist: 68, rightWristFlex: -34, rightWristRadial: 13, rightHandGrip: 1.0,
    },
  },
  {
    // 0.40: KINETIC CHAIN UNCOIL & RACKET DROP! Hips fire forward while racket drops low into slot!
    t: 0.40,
    v: {
      pelvisY: 0.85, pelvisPitch: 12, pelvisYaw: 8, pelvisRoll: 4,
      spineFlex: 8, spineTwist: -10, spineRoll: 4, thoraxFlex: 6, thoraxTwist: -14, thoraxRoll: 4,
      headYaw: 14, headPitch: -4, headRoll: -6,
      rightClavicleElev: 12,
      leftHipPitch: -36, leftHipRoll: 12, leftKneeFlex: 44, leftAnkleDorsi: 14,
      rightHipPitch: -26, rightHipRoll: -10, rightHipYaw: 16, rightKneeFlex: 38, rightAnkleDorsi: -8,
      leftShoulderPitch: -42, leftShoulderRoll: 24, leftShoulderYaw: -12, leftElbowFlex: 76, leftHandGrip: 0.30,
      rightShoulderPitch: 5, rightShoulderRoll: 10, rightShoulderYaw: -2, rightElbowFlex: 59, rightForearmTwist: 13, rightWristFlex: -42, rightWristRadial: 13, rightHandGrip: 1.0,
    },
  },
  {
    // 0.54: Forehand Whip Sweet-Spot Contact! Rising racket face slightly closed for topspin, 32-deg wrist extension!
    t: 0.54,
    v: {
      pelvisY: 0.88, pelvisPitch: 10, pelvisYaw: 28, pelvisRoll: 6,
      spineFlex: 6, spineTwist: 12, spineRoll: 5, thoraxFlex: 4, thoraxTwist: 18, thoraxRoll: 5,
      headYaw: -26, headPitch: -2, headRoll: -8,
      rightClavicleElev: 14,
      leftHipPitch: -32, leftHipRoll: 10, leftKneeFlex: 36, leftAnkleDorsi: 12,
      rightHipPitch: -14, rightHipRoll: -8, rightHipYaw: 24, rightKneeFlex: 26, rightAnkleDorsi: -18,
      leftShoulderPitch: -24, leftShoulderRoll: 22, leftShoulderYaw: 18, leftElbowFlex: 104, leftHandGrip: 0.35,
      rightShoulderPitch: -55, rightShoulderRoll: -12, rightShoulderYaw: -57, rightElbowFlex: 33, rightForearmTwist: 3, rightWristFlex: -32, rightWristRadial: 8, rightHandGrip: 1.0,
    },
  },
  {
    // 0.72: High pro topspin wrap-around finish over left shoulder!
    t: 0.72,
    v: {
      pelvisY: 0.91, pelvisPitch: 6, pelvisYaw: 46, pelvisRoll: 4,
      spineFlex: 4, spineTwist: 18, spineRoll: 3, thoraxFlex: 2, thoraxTwist: 26, thoraxRoll: 3,
      headYaw: -38, headPitch: -6, headRoll: -5,
      rightClavicleElev: 18,
      leftHipPitch: -22, leftHipRoll: 8, leftKneeFlex: 26, leftAnkleDorsi: 6,
      rightHipPitch: -12, rightHipRoll: -8, rightHipYaw: 26, rightKneeFlex: 32, rightAnkleDorsi: -20,
      leftShoulderPitch: 16, leftShoulderRoll: 24, leftElbowFlex: 98, leftHandGrip: 0.30,
      rightShoulderPitch: -80, rightShoulderRoll: 24, rightShoulderYaw: 14, rightElbowFlex: 98, rightForearmTwist: -18, rightWristFlex: 10, rightWristRadial: 4, rightHandGrip: 1.0,
    },
  },
  {
    // 0.88: Smooth athletic recovery hop back toward center split-step
    t: 0.88,
    v: {
      pelvisY: 0.86, pelvisPitch: 13, pelvisYaw: 16, pelvisRoll: 0,
      spineFlex: 8, spineTwist: 4, spineRoll: 0, thoraxFlex: 6, thoraxTwist: 6, thoraxRoll: 0,
      headYaw: -10, headPitch: -8, headRoll: 0,
      leftHipPitch: -34, leftHipRoll: 11, leftKneeFlex: 42, leftAnkleDorsi: 14,
      rightHipPitch: -32, rightHipRoll: -11, rightKneeFlex: 40, rightAnkleDorsi: 10,
      leftShoulderPitch: -34, leftShoulderRoll: 18, leftElbowFlex: 86, leftHandGrip: 0.40,
      rightShoulderPitch: -15, rightShoulderRoll: 16, rightShoulderYaw: -14, rightElbowFlex: 101, rightForearmTwist: 62, rightWristFlex: -24, rightWristRadial: 13, rightHandGrip: 1.0,
    },
  },
];

const PADEL_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Low agile padel split-step ready stance, paddle up in front of chest!
    t: 0.0,
    v: {
      pelvisY: 0.82, pelvisPitch: 18, spineFlex: 10, thoraxFlex: 8, headPitch: -10,
      leftHipPitch: -42, leftHipRoll: 13, leftKneeFlex: 52, leftAnkleDorsi: 18,
      rightHipPitch: -42, rightHipRoll: -13, rightKneeFlex: 52, rightAnkleDorsi: 18,
      leftShoulderPitch: -54, leftShoulderRoll: 12, leftShoulderYaw: -22, leftElbowFlex: 92, leftHandGrip: 0.45,
      rightShoulderPitch: -34, rightShoulderRoll: 12, rightShoulderYaw: 6, rightElbowFlex: 96, rightForearmTwist: 26, rightWristFlex: -20, rightWristRadial: 14, rightHandGrip: 1.0,
    },
  },
  {
    // 0.24: Compact padel side-turn preparation (short backswing, paddle kept in front of back shoulder!)
    t: 0.24,
    v: {
      pelvisY: 0.80, pelvisPitch: 18, pelvisYaw: -32, pelvisRoll: -5,
      spineFlex: 10, spineTwist: -14, spineRoll: -3, thoraxFlex: 8, thoraxTwist: -22, thoraxRoll: -3,
      headYaw: 48, headPitch: -8, headRoll: 6,
      leftClavicleElev: 5, rightClavicleElev: 8,
      leftHipPitch: -36, leftHipRoll: 14, leftKneeFlex: 48, leftAnkleDorsi: 16,
      rightHipPitch: -52, rightHipRoll: -14, rightKneeFlex: 62, rightAnkleDorsi: 22,
      leftShoulderPitch: -62, leftShoulderRoll: 14, leftShoulderYaw: -28, leftElbowFlex: 46, leftHandGrip: 0.25,
      rightShoulderPitch: 24, rightShoulderRoll: -46, rightShoulderYaw: 18, rightElbowFlex: 72, rightForearmTwist: 36, rightWristFlex: -28, rightWristRadial: 16, rightHandGrip: 1.0,
    },
  },
  {
    // 0.42: Forward lunge stepping into the ball with compact paddle slot!
    t: 0.42,
    v: {
      pelvisY: 0.81, pelvisPitch: 15, pelvisYaw: 4, pelvisRoll: 4,
      spineFlex: 8, spineTwist: -8, spineRoll: 3, thoraxFlex: 6, thoraxTwist: -10, thoraxRoll: 3,
      headYaw: 12, headPitch: -6, headRoll: -5,
      rightClavicleElev: 10,
      leftHipPitch: -44, leftHipRoll: 12, leftKneeFlex: 54, leftAnkleDorsi: 18,
      rightHipPitch: -26, rightHipRoll: -10, rightHipYaw: 14, rightKneeFlex: 36, rightAnkleDorsi: -6,
      leftShoulderPitch: -46, leftShoulderRoll: 22, leftShoulderYaw: -10, leftElbowFlex: 82, leftHandGrip: 0.30,
      rightShoulderPitch: -12, rightShoulderRoll: -18, rightShoulderYaw: -14, rightElbowFlex: 62, rightForearmTwist: 12, rightWristFlex: -32, rightWristRadial: 14, rightHandGrip: 1.0,
    },
  },
  {
    // 0.54: Crisp Continental-grip padel flat/slice contact cleanly out in front!
    t: 0.54,
    v: {
      pelvisY: 0.85, pelvisPitch: 12, pelvisYaw: 24, pelvisRoll: 5,
      spineFlex: 6, spineTwist: 10, spineRoll: 4, thoraxFlex: 5, thoraxTwist: 14, thoraxRoll: 4,
      headYaw: -22, headPitch: -4, headRoll: -6,
      rightClavicleElev: 12,
      leftHipPitch: -36, leftHipRoll: 10, leftKneeFlex: 40, leftAnkleDorsi: 14,
      rightHipPitch: -16, rightHipRoll: -8, rightHipYaw: 20, rightKneeFlex: 28, rightAnkleDorsi: -14,
      leftShoulderPitch: -26, leftShoulderRoll: 24, leftShoulderYaw: 14, leftElbowFlex: 98, leftHandGrip: 0.35,
      rightShoulderPitch: -54, rightShoulderRoll: -14, rightShoulderYaw: -46, rightElbowFlex: 34, rightForearmTwist: -4, rightWristFlex: -24, rightWristRadial: 10, rightHandGrip: 1.0,
    },
  },
  {
    // 0.74: Controlled forward padel follow-through out toward glass wall target!
    t: 0.74,
    v: {
      pelvisY: 0.88, pelvisPitch: 8, pelvisYaw: 38, pelvisRoll: 3,
      spineFlex: 4, spineTwist: 14, spineRoll: 2, thoraxFlex: 3, thoraxTwist: 20, thoraxRoll: 2,
      headYaw: -32, headPitch: -6, headRoll: -4,
      rightClavicleElev: 14,
      leftHipPitch: -26, leftHipRoll: 9, leftKneeFlex: 30, leftAnkleDorsi: 10,
      rightHipPitch: -14, rightHipRoll: -8, rightHipYaw: 22, rightKneeFlex: 30, rightAnkleDorsi: -16,
      leftShoulderPitch: 8, leftShoulderRoll: 22, leftElbowFlex: 94, leftHandGrip: 0.35,
      rightShoulderPitch: -74, rightShoulderRoll: 22, rightShoulderYaw: 6, rightElbowFlex: 70, rightForearmTwist: -14, rightWristFlex: 4, rightWristRadial: 6, rightHandGrip: 1.0,
    },
  },
  {
    // 0.88: Agile recovery split-step back to ready!
    t: 0.88,
    v: {
      pelvisY: 0.84, pelvisPitch: 15, pelvisYaw: 12, pelvisRoll: 0,
      spineFlex: 8, spineTwist: 4, thoraxFlex: 6, thoraxTwist: 5,
      headYaw: -8, headPitch: -8,
      leftHipPitch: -38, leftHipRoll: 12, leftKneeFlex: 46, leftAnkleDorsi: 16,
      rightHipPitch: -36, rightHipRoll: -12, rightKneeFlex: 46, rightAnkleDorsi: 14,
      leftShoulderPitch: -40, leftShoulderRoll: 16, leftElbowFlex: 90, leftHandGrip: 0.40,
      rightShoulderPitch: -38, rightShoulderRoll: 14, rightShoulderYaw: -6, rightElbowFlex: 92, rightForearmTwist: 24, rightWristFlex: -18, rightWristRadial: 12, rightHandGrip: 1.0,
    },
  },
];

const GOLF_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Athletic golf address (24-deg hip hinge, hands centered in front of sternum, driver head poised right behind ball on tee!)
    t: 0.0,
    v: {
      pelvisY: 0.90, pelvisPitch: 24, pelvisYaw: 4, spineFlex: 10, thoraxFlex: 8, headPitch: 20, headYaw: -4,
      leftHipPitch: -32, leftHipRoll: 8, leftKneeFlex: 20, leftAnkleDorsi: 12,
      rightHipPitch: -32, rightHipRoll: -8, rightKneeFlex: 20, rightAnkleDorsi: 12,
      leftShoulderPitch: -36, leftShoulderRoll: -22, leftShoulderYaw: -10, leftElbowFlex: 8, leftForearmTwist: -78, leftWristFlex: -6, leftWristRadial: -8, leftHandGrip: 1.0,
      rightShoulderPitch: -36, rightShoulderRoll: 16, rightElbowFlex: 16, rightHandGrip: 1.0,
    },
  },
  {
    // 0.24: Top of Backswing! 90-deg shoulder coil, 48-deg hip-shoulder X-factor, lead left arm straight, eyes locked on ball!
    t: 0.24,
    v: {
      pelvisY: 0.89, pelvisPitch: 24, pelvisYaw: -38, pelvisRoll: -5,
      spineFlex: 10, spineTwist: -20, spineRoll: -4, thoraxFlex: 8, thoraxTwist: -30, thoraxRoll: -4,
      headYaw: 74, headPitch: 20, headRoll: 8,
      leftClavicleElev: 12, rightClavicleElev: 16,
      leftHipPitch: -38, leftHipRoll: 6, leftKneeFlex: 34, leftAnkleDorsi: 18,
      rightHipPitch: -26, rightHipRoll: -10, rightKneeFlex: 18, rightAnkleDorsi: 12,
      leftShoulderPitch: -82, leftShoulderRoll: -28, leftShoulderYaw: -34, leftElbowFlex: 10, leftForearmTwist: -62, leftWristFlex: -8, leftWristRadial: 28, leftHandGrip: 1.0,
      rightShoulderPitch: -54, rightShoulderRoll: -46, rightShoulderYaw: 34, rightElbowFlex: 94, rightHandGrip: 1.0,
    },
  },
  {
    // 0.42: Hip-First Downswing Transition & Club Lag! Pelvis fires open while upper body & wrists hold lag!
    t: 0.42,
    v: {
      pelvisY: 0.87, pelvisPitch: 24, pelvisYaw: 12, pelvisRoll: 6,
      spineFlex: 10, spineTwist: -14, spineRoll: 6, thoraxFlex: 8, thoraxTwist: -18, thoraxRoll: 6,
      headYaw: 18, headPitch: 22, headRoll: -6,
      leftClavicleElev: 8, rightClavicleElev: 6,
      leftHipPitch: -40, leftHipRoll: 10, leftKneeFlex: 32, leftAnkleDorsi: 16,
      rightHipPitch: -28, rightHipRoll: -6, rightKneeFlex: 26, rightAnkleDorsi: 8,
      leftShoulderPitch: -48, leftShoulderRoll: -24, leftShoulderYaw: -22, leftElbowFlex: 10, leftForearmTwist: -74, leftWristFlex: -4, leftWristRadial: 28, leftHandGrip: 1.0,
      rightShoulderPitch: -28, rightShoulderRoll: -26, rightElbowFlex: 82, rightHandGrip: 1.0,
    },
  },
  {
    // 0.54: Crisp Golf Impact! Hips cleared +28 deg, shoulders nearly square, both hands locked center-left driving clubhead squarely through ball!
    t: 0.54,
    v: {
      pelvisY: 0.90, pelvisPitch: 24, pelvisYaw: 28, pelvisRoll: 7,
      spineFlex: 10, spineTwist: -10, spineRoll: 7, thoraxFlex: 8, thoraxTwist: -14, thoraxRoll: 7,
      headYaw: -4, headPitch: 22, headRoll: -7,
      leftClavicleElev: 6, rightClavicleElev: 4,
      leftHipPitch: -30, leftHipRoll: 8, leftKneeFlex: 12, leftAnkleDorsi: 8,
      rightHipPitch: -26, rightHipRoll: -4, rightHipYaw: 16, rightKneeFlex: 24, rightAnkleDorsi: -14,
      leftShoulderPitch: -36, leftShoulderRoll: -22, leftShoulderYaw: -12, leftElbowFlex: 8, leftForearmTwist: -78, leftWristFlex: -8, leftWristRadial: -10, leftHandGrip: 1.0,
      rightShoulderPitch: -36, rightShoulderRoll: 14, rightElbowFlex: 20, rightHandGrip: 1.0,
    },
  },
  {
    // 0.76: Balanced High Pro Finish! Chest facing target, trail foot up on toe, eyes tracking shot downrange!
    t: 0.76,
    v: {
      pelvisY: 0.93, pelvisPitch: 6, pelvisYaw: 74, pelvisRoll: 4,
      spineFlex: -4, spineTwist: 12, thoraxFlex: -6, thoraxTwist: 18,
      headYaw: -16, headPitch: -12, headRoll: -4,
      leftClavicleElev: 18, rightClavicleElev: 14,
      leftHipPitch: -10, leftHipRoll: 6, leftKneeFlex: 10, leftAnkleDorsi: 6,
      rightHipPitch: -14, rightHipRoll: -2, rightHipYaw: 34, rightKneeFlex: 22, rightAnkleDorsi: -34,
      leftShoulderPitch: -98, leftShoulderRoll: -10, leftShoulderYaw: -2, leftElbowFlex: 98, leftForearmTwist: -26, leftWristFlex: 10, leftWristRadial: 16, leftHandGrip: 1.0,
      rightShoulderPitch: -96, rightShoulderRoll: 24, rightElbowFlex: 82, rightHandGrip: 1.0,
    },
  },
  {
    // 0.90: Smooth reset back into athletic address
    t: 0.90,
    v: {
      pelvisY: 0.91, pelvisPitch: 20, pelvisYaw: 24,
      spineFlex: 8, thoraxFlex: 6, headYaw: -6, headPitch: 10,
      leftHipPitch: -28, leftHipRoll: 8, leftKneeFlex: 18, leftAnkleDorsi: 12,
      rightHipPitch: -28, rightHipRoll: -8, rightKneeFlex: 18, rightAnkleDorsi: 12,
      leftShoulderPitch: -50, leftShoulderRoll: -22, leftShoulderYaw: -10, leftElbowFlex: 32, leftForearmTwist: -64, leftWristFlex: 2, leftWristRadial: -4, leftHandGrip: 1.0,
      rightShoulderPitch: -50, rightShoulderRoll: 10, rightElbowFlex: 34, rightHandGrip: 1.0,
    },
  },
];

const BREASTSTROKE_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Streamlined horizontal glide (arms straight ahead 105mm spacing, ankles squeezed 77mm, zero hand clash!)
    t: 0.0,
    v: {
      pelvisY: 0.77, pelvisPitch: 89, spineFlex: 0, thoraxFlex: 0, headPitch: -3,
      leftClavicleElev: 12, rightClavicleElev: 12,
      leftShoulderPitch: -175, leftShoulderRoll: -2, leftShoulderYaw: -10, leftElbowFlex: 8, leftHandGrip: 0.08,
      rightShoulderPitch: -175, rightShoulderRoll: 2, rightShoulderYaw: 10, rightElbowFlex: 8, rightHandGrip: 0.08,
      leftHipPitch: 2, leftHipRoll: -4, leftHipYaw: -1, leftKneeFlex: 7, leftAnkleDorsi: -28,
      rightHipPitch: 2, rightHipRoll: 4, rightHipYaw: 1, rightKneeFlex: 7, rightAnkleDorsi: -28,
    },
  },
  {
    // 0.15: Early symmetric outsweep initiation while legs remain streamlined
    t: 0.15,
    v: {
      pelvisY: 0.77, pelvisPitch: 87, spineFlex: -1, thoraxFlex: -1, headPitch: -2,
      leftClavicleElev: 12, rightClavicleElev: 12,
      leftShoulderPitch: -160, leftShoulderRoll: 25, leftShoulderYaw: -40, leftElbowFlex: 15, leftHandGrip: 0.08,
      rightShoulderPitch: -160, rightShoulderRoll: -25, rightShoulderYaw: 40, rightElbowFlex: 15, rightHandGrip: 0.08,
      leftHipPitch: 2, leftHipRoll: -3, leftHipYaw: 0, leftKneeFlex: 8, leftAnkleDorsi: -27,
      rightHipPitch: 2, rightHipRoll: 3, rightHipYaw: 0, rightKneeFlex: 8, rightAnkleDorsi: -27,
    },
  },
  {
    // 0.30: Wide high-elbow heart-shaped outsweep catch (hands scull wide laterally, NOT straight down!)
    t: 0.30,
    v: {
      pelvisY: 0.77, pelvisPitch: 82, spineFlex: -2, thoraxFlex: -3, headPitch: -3,
      leftClavicleElev: 12, rightClavicleElev: 12,
      leftShoulderPitch: -136, leftShoulderRoll: 58, leftShoulderYaw: -62, leftElbowFlex: 58, leftHandGrip: 0.08,
      rightShoulderPitch: -136, rightShoulderRoll: -58, rightShoulderYaw: 62, rightElbowFlex: 58, rightHandGrip: 0.08,
      leftHipPitch: -6, leftHipRoll: 6, leftHipYaw: -2, leftKneeFlex: 22, leftAnkleDorsi: -18,
      rightHipPitch: -6, rightHipRoll: -6, rightHipYaw: 2, rightKneeFlex: 22, rightAnkleDorsi: -18,
    },
  },
  {
    // 0.43: Crisp insweep scoop under chest + breath lift while heels draw softly underwater!
    t: 0.43,
    v: {
      pelvisY: 0.77, pelvisPitch: 78, spineFlex: -3, thoraxFlex: -4, headPitch: -4,
      leftClavicleElev: 12, rightClavicleElev: 12,
      leftShoulderPitch: -88, leftShoulderRoll: 24, leftShoulderYaw: -56, leftElbowFlex: 96, leftHandGrip: 0.08,
      rightShoulderPitch: -88, rightShoulderRoll: -24, rightShoulderYaw: 56, rightElbowFlex: 96, rightHandGrip: 0.08,
      leftHipPitch: -24, leftHipRoll: 16, leftHipYaw: -8, leftKneeFlex: 66, leftAnkleDorsi: -2,
      rightHipPitch: -24, rightHipRoll: -16, rightHipYaw: 8, rightKneeFlex: 66, rightAnkleDorsi: -2,
    },
  },
  {
    // 0.56: Forward prayer arm shoot + authentic underwater frog whip-kick catch (knees wide & turned out, heels deep underwater!)
    t: 0.56,
    v: {
      pelvisY: 0.77, pelvisPitch: 85, spineFlex: -1, thoraxFlex: -1, headPitch: -3,
      leftClavicleElev: 12, rightClavicleElev: 12,
      leftShoulderPitch: -146, leftShoulderRoll: 12, leftShoulderYaw: -38, leftElbowFlex: 38, leftHandGrip: 0.08,
      rightShoulderPitch: -146, rightShoulderRoll: -12, rightShoulderYaw: 38, rightElbowFlex: 38, rightHandGrip: 0.08,
      leftHipPitch: -54, leftHipRoll: 32, leftHipYaw: -20, leftKneeFlex: 98, leftAnkleDorsi: 18,
      rightHipPitch: -54, rightHipRoll: -32, rightHipYaw: 20, rightKneeFlex: 98, rightAnkleDorsi: 18,
    },
  },
  {
    // 0.64: Arms streamlined ahead as legs whip out-and-back powerfully (classic Olympic overlap!)
    t: 0.64,
    v: {
      pelvisY: 0.77, pelvisPitch: 88, spineFlex: 0, thoraxFlex: 0, headPitch: -3,
      leftClavicleElev: 12, rightClavicleElev: 12,
      leftShoulderPitch: -170, leftShoulderRoll: 2, leftShoulderYaw: -16, leftElbowFlex: 14, leftHandGrip: 0.08,
      rightShoulderPitch: -170, rightShoulderRoll: -2, rightShoulderYaw: 16, rightElbowFlex: 14, rightHandGrip: 0.08,
      leftHipPitch: -30, leftHipRoll: 24, leftHipYaw: -14, leftKneeFlex: 76, leftAnkleDorsi: 14,
      rightHipPitch: -30, rightHipRoll: -24, rightHipYaw: 14, rightKneeFlex: 76, rightAnkleDorsi: 14,
    },
  },
  {
    // 0.77: Whip-kick leg closure & ankle plantarflexion snap into fast glide
    t: 0.77,
    v: {
      pelvisY: 0.77, pelvisPitch: 89, spineFlex: 0, thoraxFlex: 0, headPitch: -3,
      leftClavicleElev: 12, rightClavicleElev: 12,
      leftShoulderPitch: -175, leftShoulderRoll: -2, leftShoulderYaw: -10, leftElbowFlex: 8, leftHandGrip: 0.08,
      rightShoulderPitch: -175, rightShoulderRoll: 2, rightShoulderYaw: 10, rightElbowFlex: 8, rightHandGrip: 0.08,
      leftHipPitch: -3, leftHipRoll: 2, leftHipYaw: 0, leftKneeFlex: 18, leftAnkleDorsi: -22,
      rightHipPitch: -3, rightHipRoll: -2, rightHipYaw: 0, rightKneeFlex: 18, rightAnkleDorsi: -22,
    },
  },
  {
    // 0.84: Sustained streamlined glide duration before next catch
    t: 0.84,
    v: {
      pelvisY: 0.77, pelvisPitch: 89, spineFlex: 0, thoraxFlex: 0, headPitch: -3,
      leftClavicleElev: 12, rightClavicleElev: 12,
      leftShoulderPitch: -175, leftShoulderRoll: -2, leftShoulderYaw: -10, leftElbowFlex: 8, leftHandGrip: 0.08,
      rightShoulderPitch: -175, rightShoulderRoll: 2, rightShoulderYaw: 10, rightElbowFlex: 8, rightHandGrip: 0.08,
      leftHipPitch: 2, leftHipRoll: -4, leftHipYaw: -1, leftKneeFlex: 7, leftAnkleDorsi: -28,
      rightHipPitch: 2, rightHipRoll: 4, rightHipYaw: 1, rightKneeFlex: 7, rightAnkleDorsi: -28,
    },
  },
];

const RUNNING_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Left initial foot strike (dorsiflexed +12 deg, right heel tucked high under glute 108 deg!)
    t: 0.0,
    v: {
      pelvisY: 0.91, airborneHeight: 0, pelvisPitch: 10, pelvisYaw: -12, pelvisRoll: -4,
      spineFlex: 6, spineTwist: 7, spineRoll: 3, thoraxFlex: 5, thoraxTwist: 13, thoraxRoll: 3,
      headYaw: -6, headPitch: -6, headRoll: -3,
      leftHipPitch: -36, leftKneeFlex: 18, leftAnkleDorsi: 12,
      rightHipPitch: 20, rightKneeFlex: 108, rightAnkleDorsi: -20,
      leftShoulderPitch: 42, leftShoulderRoll: 10, leftElbowFlex: 78, leftHandGrip: 0.35,
      rightShoulderPitch: -48, rightShoulderRoll: -10, rightElbowFlex: 104, rightHandGrip: 0.35,
    },
  },
  {
    // 0.16: Left midstance compression absorption (knee 42 deg, opposite right knee driving forward)
    t: 0.16,
    v: {
      pelvisY: 0.86, airborneHeight: 0, pelvisPitch: 11, pelvisYaw: -4, pelvisRoll: -6,
      spineFlex: 7, spineTwist: 2, spineRoll: 4, thoraxFlex: 5, thoraxTwist: 4, thoraxRoll: 4,
      headPitch: -6, headRoll: -4,
      leftHipPitch: -12, leftKneeFlex: 42, leftAnkleDorsi: 18,
      rightHipPitch: -18, rightKneeFlex: 102, rightAnkleDorsi: 6,
      leftShoulderPitch: 12, leftShoulderRoll: 10, leftElbowFlex: 88, leftHandGrip: 0.35,
      rightShoulderPitch: -14, rightShoulderRoll: -10, rightElbowFlex: 96, rightHandGrip: 0.35,
    },
  },
  {
    // 0.30: Left toe-off into authentic airborne sprint flight! (ankle snaps -32 deg, right knee high A-drive!)
    t: 0.30,
    v: {
      pelvisY: 0.97, airborneHeight: 0.075, pelvisPitch: 12, pelvisYaw: 8, pelvisRoll: 3,
      spineFlex: 7, spineTwist: -5, spineRoll: -2, thoraxFlex: 5, thoraxTwist: -9, thoraxRoll: -2,
      headYaw: 4, headPitch: -6, headRoll: 2,
      leftHipPitch: 26, leftKneeFlex: 24, leftAnkleDorsi: -32,
      rightHipPitch: -54, rightKneeFlex: 82, rightAnkleDorsi: 14,
      leftShoulderPitch: -34, leftShoulderRoll: 10, leftElbowFlex: 100, leftHandGrip: 0.35,
      rightShoulderPitch: 30, rightShoulderRoll: -10, rightElbowFlex: 82, rightHandGrip: 0.35,
    },
  },
  {
    // 0.50: Right initial foot strike (exact athletic mirror of 0.00!)
    t: 0.50,
    v: {
      pelvisY: 0.91, airborneHeight: 0, pelvisPitch: 10, pelvisYaw: 12, pelvisRoll: 4,
      spineFlex: 6, spineTwist: -7, spineRoll: -3, thoraxFlex: 5, thoraxTwist: -13, thoraxRoll: -3,
      headYaw: 6, headPitch: -6, headRoll: 3,
      leftHipPitch: 20, leftKneeFlex: 108, leftAnkleDorsi: -20,
      rightHipPitch: -36, rightKneeFlex: 18, rightAnkleDorsi: 12,
      leftShoulderPitch: -48, leftShoulderRoll: 10, leftElbowFlex: 104, leftHandGrip: 0.35,
      rightShoulderPitch: 42, rightShoulderRoll: -10, rightElbowFlex: 78, rightHandGrip: 0.35,
    },
  },
  {
    // 0.66: Right midstance absorption
    t: 0.66,
    v: {
      pelvisY: 0.86, airborneHeight: 0, pelvisPitch: 11, pelvisYaw: 4, pelvisRoll: 6,
      spineFlex: 7, spineTwist: -2, spineRoll: -4, thoraxFlex: 5, thoraxTwist: -4, thoraxRoll: -4,
      headPitch: -6, headRoll: 4,
      leftHipPitch: -18, leftKneeFlex: 102, leftAnkleDorsi: 6,
      rightHipPitch: -12, rightKneeFlex: 42, rightAnkleDorsi: 18,
      leftShoulderPitch: -14, leftShoulderRoll: 10, leftElbowFlex: 96, leftHandGrip: 0.35,
      rightShoulderPitch: 12, rightShoulderRoll: -10, rightElbowFlex: 88, rightHandGrip: 0.35,
    },
  },
  {
    // 0.80: Right toe-off airborne flight!
    t: 0.80,
    v: {
      pelvisY: 0.97, airborneHeight: 0.075, pelvisPitch: 12, pelvisYaw: -8, pelvisRoll: -3,
      spineFlex: 7, spineTwist: 5, spineRoll: 2, thoraxFlex: 5, thoraxTwist: 9, thoraxRoll: 2,
      headYaw: -4, headPitch: -6, headRoll: -2,
      leftHipPitch: -54, leftKneeFlex: 82, leftAnkleDorsi: 14,
      rightHipPitch: 26, rightKneeFlex: 24, rightAnkleDorsi: -32,
      leftShoulderPitch: 30, leftShoulderRoll: 10, leftElbowFlex: 82, leftHandGrip: 0.35,
      rightShoulderPitch: -34, rightShoulderRoll: -10, rightElbowFlex: 100, rightHandGrip: 0.35,
    },
  },
];

const WEIGHTLIFTING_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Tall braced lockout with barbell resting securely on upper traps, flat planted feet!
    t: 0.0,
    v: {
      pelvisY: 0.94, pelvisPitch: 6, spineFlex: 3, thoraxFlex: 2, headPitch: -4,
      leftClavicleElev: 6, rightClavicleElev: 6,
      leftHipPitch: -6, leftHipRoll: 6, leftKneeFlex: 8, leftAnkleDorsi: 10,
      rightHipPitch: -6, rightHipRoll: -6, rightKneeFlex: 8, rightAnkleDorsi: 10,
      leftShoulderPitch: -26, leftShoulderRoll: 34, leftShoulderYaw: 94, leftElbowFlex: 138, leftWristFlex: -18, leftHandGrip: 1.0,
      rightShoulderPitch: -26, rightShoulderRoll: -34, rightShoulderYaw: -94, rightElbowFlex: 138, rightWristFlex: -18, rightHandGrip: 1.0,
    },
  },
  {
    // 0.26: Controlled eccentric descent breaking cleanly at hips & knees simultaneously, flat heels!
    t: 0.26,
    v: {
      pelvisY: 0.78, pelvisZ: -0.06, pelvisPitch: 16, spineFlex: 8, thoraxFlex: 6, headPitch: -12,
      leftClavicleElev: 7, rightClavicleElev: 7,
      leftHipPitch: -58, leftHipRoll: 10, leftHipYaw: 8, leftKneeFlex: 64, leftAnkleDorsi: 24,
      rightHipPitch: -58, rightHipRoll: -10, rightHipYaw: -8, rightKneeFlex: 64, rightAnkleDorsi: 24,
      leftShoulderPitch: -28, leftShoulderRoll: 35, leftShoulderYaw: 95, leftElbowFlex: 138, leftWristFlex: -20, leftHandGrip: 1.0,
      rightShoulderPitch: -28, rightShoulderRoll: -35, rightShoulderYaw: -95, rightElbowFlex: 138, rightWristFlex: -20, rightHandGrip: 1.0,
    },
  },
  {
    // 0.50: Deep Back Squat Hole! Both heels & forefeet planted flat on pedestal (sagittal sole pitch ~ -1.6 deg)!
    t: 0.50,
    v: {
      pelvisY: 0.54, pelvisZ: -0.14, pelvisPitch: 24, spineFlex: 12, thoraxFlex: 10, headPitch: -22,
      leftClavicleElev: 8, rightClavicleElev: 8,
      leftHipPitch: -114, leftHipRoll: 14, leftHipYaw: 12, leftKneeFlex: 126, leftAnkleDorsi: 38,
      rightHipPitch: -114, rightHipRoll: -14, rightHipYaw: -12, rightKneeFlex: 126, rightAnkleDorsi: 38,
      leftShoulderPitch: -30, leftShoulderRoll: 36, leftShoulderYaw: 96, leftElbowFlex: 138, leftWristFlex: -22, leftHandGrip: 1.0,
      rightShoulderPitch: -30, rightShoulderRoll: -36, rightShoulderYaw: -96, rightElbowFlex: 138, rightWristFlex: -22, rightHandGrip: 1.0,
    },
  },
  {
    // 0.72: Explosive concentric drive past sticking point, flat planted feet!
    t: 0.72,
    v: {
      pelvisY: 0.76, pelvisZ: -0.07, pelvisPitch: 18, spineFlex: 8, thoraxFlex: 6, headPitch: -14,
      leftClavicleElev: 7, rightClavicleElev: 7,
      leftHipPitch: -62, leftHipRoll: 10, leftHipYaw: 8, leftKneeFlex: 66, leftAnkleDorsi: 24,
      rightHipPitch: -62, rightHipRoll: -10, rightHipYaw: -8, rightKneeFlex: 66, rightAnkleDorsi: 24,
      leftShoulderPitch: -28, leftShoulderRoll: 35, leftShoulderYaw: 95, leftElbowFlex: 138, leftWristFlex: -20, leftHandGrip: 1.0,
      rightShoulderPitch: -28, rightShoulderRoll: -35, rightShoulderYaw: -95, rightElbowFlex: 138, rightWristFlex: -20, rightHandGrip: 1.0,
    },
  },
  {
    // 0.88: Crisp hip & knee lockout stabilizing bar
    t: 0.88,
    v: {
      pelvisY: 0.93, pelvisZ: -0.01, pelvisPitch: 7, spineFlex: 4, thoraxFlex: 3, headPitch: -5,
      leftClavicleElev: 6, rightClavicleElev: 6,
      leftHipPitch: -10, leftHipRoll: 6, leftKneeFlex: 12, leftAnkleDorsi: 11,
      rightHipPitch: -10, rightHipRoll: -6, rightKneeFlex: 12, rightAnkleDorsi: 11,
      leftShoulderPitch: -26, leftShoulderRoll: 34, leftShoulderYaw: 94, leftElbowFlex: 138, leftWristFlex: -18, leftHandGrip: 1.0,
      rightShoulderPitch: -26, rightShoulderRoll: -34, rightShoulderYaw: -94, rightElbowFlex: 138, rightWristFlex: -18, rightHandGrip: 1.0,
    },
  },
];

const VOLLEYBALL_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Approach brake step — BOTH arms sweep dynamically far behind back!
    t: 0.0,
    v: {
      pelvisY: 0.77, pelvisPitch: 25, spineFlex: 14, thoraxFlex: 10, headPitch: -20,
      leftHipPitch: -60, leftKneeFlex: 78, leftAnkleDorsi: 22,
      rightHipPitch: -56, rightKneeFlex: 74, rightAnkleDorsi: 20,
      leftShoulderPitch: 64, leftShoulderRoll: 16, leftElbowFlex: 18, leftHandGrip: 0.25,
      rightShoulderPitch: 68, rightShoulderRoll: -16, rightElbowFlex: 20, rightHandGrip: 0.25,
    },
  },
  {
    // 0.16: Explosive upward double-arm swing & vertical triple-extension launch
    t: 0.16,
    v: {
      pelvisY: 1.08, airborneHeight: 0.14, pelvisPitch: 4, spineFlex: 2, thoraxFlex: -2, headPitch: -22,
      leftClavicleElev: 16, rightClavicleElev: 16,
      leftHipPitch: -10, leftKneeFlex: 16, leftAnkleDorsi: -30,
      rightHipPitch: -8, rightKneeFlex: 16, rightAnkleDorsi: -30,
      leftShoulderPitch: -104, leftShoulderRoll: 16, leftElbowFlex: 26, leftHandGrip: 0.15,
      rightShoulderPitch: -96, rightShoulderRoll: -24, rightElbowFlex: 44, rightHandGrip: 0.15,
    },
  },
  {
    // 0.34: Mid-air Pro Bow-and-Arrow Arch! Legs pike back gracefully, right elbow draws high & back!
    t: 0.34,
    v: {
      pelvisY: 1.22, airborneHeight: 0.26, pelvisPitch: -10, pelvisYaw: -28, pelvisRoll: 6,
      spineFlex: -8, spineTwist: -12, spineRoll: 5, thoraxFlex: -12, thoraxTwist: -20, thoraxRoll: 5,
      headPitch: -20, headYaw: 24, headRoll: -8,
      leftClavicleElev: 20, rightClavicleElev: 22,
      leftHipPitch: 20, leftKneeFlex: 64, leftAnkleDorsi: -30,
      rightHipPitch: 24, rightKneeFlex: 70, rightAnkleDorsi: -30,
      leftShoulderPitch: -128, leftShoulderRoll: 16, leftElbowFlex: 20, leftHandGrip: 0.10,
      rightShoulderPitch: -104, rightShoulderRoll: -70, rightShoulderYaw: 52, rightElbowFlex: 112, rightWristFlex: -24, rightHandGrip: 0.12,
    },
  },
  {
    // 0.54: Overhead Spike Impact! Explosive ab crunch + arm whip + pronated wrist snap!
    t: 0.54,
    v: {
      pelvisY: 1.24, airborneHeight: 0.27, pelvisPitch: 8, pelvisYaw: 22, pelvisRoll: -6,
      spineFlex: 10, spineTwist: 12, spineRoll: -5, thoraxFlex: 12, thoraxTwist: 18, thoraxRoll: -4,
      headPitch: -12, headYaw: -16, headRoll: 8,
      leftClavicleElev: 4, rightClavicleElev: 26,
      leftHipPitch: -28, leftKneeFlex: 26, leftAnkleDorsi: -24,
      rightHipPitch: -24, rightKneeFlex: 22, rightAnkleDorsi: -24,
      leftShoulderPitch: -18, leftShoulderRoll: 22, leftElbowFlex: 94, leftHandGrip: 0.35,
      rightShoulderPitch: -162, rightShoulderRoll: -14, rightShoulderYaw: -18, rightElbowFlex: 10, rightForearmTwist: -42, rightWristFlex: 48, rightHandGrip: 0.08,
    },
  },
  {
    // 0.72: Mid-air descent preparing legs for soft dual-foot absorption
    t: 0.72,
    v: {
      pelvisY: 1.02, airborneHeight: 0.10, pelvisPitch: 12, pelvisYaw: 12,
      spineFlex: 8, thoraxFlex: 6, headPitch: 4,
      leftHipPitch: -34, leftKneeFlex: 44, leftAnkleDorsi: 4,
      rightHipPitch: -34, rightKneeFlex: 44, rightAnkleDorsi: 4,
      leftShoulderPitch: -28, leftShoulderRoll: 24, leftElbowFlex: 68, leftHandGrip: 0.25,
      rightShoulderPitch: -68, rightShoulderRoll: -22, rightElbowFlex: 44, rightWristFlex: 22, rightHandGrip: 0.20,
    },
  },
  {
    // 0.84: Cushioned dual-leg landing absorption
    t: 0.84,
    v: {
      pelvisY: 0.76, airborneHeight: 0, pelvisPitch: 20, spineFlex: 12, thoraxFlex: 8, headPitch: -6,
      leftHipPitch: -64, leftHipRoll: 8, leftKneeFlex: 86, leftAnkleDorsi: 24,
      rightHipPitch: -64, rightHipRoll: -8, rightKneeFlex: 86, rightAnkleDorsi: 24,
      leftShoulderPitch: -30, leftShoulderRoll: 28, leftElbowFlex: 52, leftHandGrip: 0.25,
      rightShoulderPitch: -36, rightShoulderRoll: -26, rightElbowFlex: 54, rightHandGrip: 0.25,
    },
  },
];

const ROWING_KEYS: PoseKeyframe[] = [
  {
    // 0.00: CATCH (Compressed shins vertical, arms straight gripping handle, torso hinged forward!)
    t: 0.0,
    v: {
      pelvisY: 0.44, pelvisZ: 0.24, pelvisPitch: 18,
      spineFlex: 14, thoraxFlex: 10, headPitch: -18,
      leftClavicleElev: 4, rightClavicleElev: 4,
      leftHipPitch: -112, leftKneeFlex: 120, leftAnkleDorsi: 24,
      rightHipPitch: -112, rightKneeFlex: 120, rightAnkleDorsi: 24,
      leftShoulderPitch: -82, leftShoulderRoll: 8, leftElbowFlex: 8, leftHandGrip: 0.96,
      rightShoulderPitch: -82, rightShoulderRoll: -8, rightElbowFlex: 8, rightHandGrip: 0.96,
    },
  },
  {
    // 0.24: LEGS-ONLY POWER DRIVE (seat shoots backward while arms stay LONG & STRAIGHT!)
    t: 0.24,
    v: {
      pelvisY: 0.44, pelvisZ: -0.08, pelvisPitch: 10,
      spineFlex: 7, thoraxFlex: 5, headPitch: -10,
      leftHipPitch: -74, leftKneeFlex: 52, leftAnkleDorsi: 8,
      rightHipPitch: -74, rightKneeFlex: 52, rightAnkleDorsi: 8,
      leftShoulderPitch: -70, leftShoulderRoll: 9, leftElbowFlex: 12, leftHandGrip: 0.96,
      rightShoulderPitch: -70, rightShoulderRoll: -9, rightElbowFlex: 12, rightHandGrip: 0.96,
    },
  },
  {
    // 0.44: EXPLOSIVE FINISH (legs flat, slight athletic layback, elbows draw handle into lower ribs!)
    t: 0.44,
    v: {
      pelvisY: 0.44, pelvisZ: -0.26, pelvisPitch: -16,
      spineFlex: -8, thoraxFlex: -6, headPitch: 14,
      leftHipPitch: -68, leftKneeFlex: 14, leftAnkleDorsi: -8,
      rightHipPitch: -68, rightKneeFlex: 14, rightAnkleDorsi: -8,
      leftShoulderPitch: 24, leftShoulderRoll: 14, leftShoulderYaw: -20, leftElbowFlex: 102, leftHandGrip: 0.96,
      rightShoulderPitch: 24, rightShoulderRoll: -14, rightShoulderYaw: 20, rightElbowFlex: 102, rightHandGrip: 0.96,
    },
  },
  {
    // 0.62: CRISP HANDS-AWAY & BODY ROCK FIRST (arms already straight forward BEFORE knees bend!)
    t: 0.62,
    v: {
      pelvisY: 0.44, pelvisZ: -0.22, pelvisPitch: 14,
      spineFlex: 11, thoraxFlex: 8, headPitch: -14,
      leftHipPitch: -76, leftKneeFlex: 22, leftAnkleDorsi: 0,
      rightHipPitch: -76, rightKneeFlex: 22, rightAnkleDorsi: 0,
      leftShoulderPitch: -80, leftShoulderRoll: 8, leftElbowFlex: 10, leftHandGrip: 0.94,
      rightShoulderPitch: -80, rightShoulderRoll: -8, rightElbowFlex: 10, rightHandGrip: 0.94,
    },
  },
  {
    // 0.82: Smooth controlled recovery slide back toward catch (1:2 drive-to-recovery rhythm!)
    t: 0.82,
    v: {
      pelvisY: 0.44, pelvisZ: 0.04, pelvisPitch: 16,
      spineFlex: 13, thoraxFlex: 9, headPitch: -16,
      leftHipPitch: -96, leftKneeFlex: 76, leftAnkleDorsi: 14,
      rightHipPitch: -96, rightKneeFlex: 76, rightAnkleDorsi: 14,
      leftShoulderPitch: -82, leftShoulderRoll: 8, leftElbowFlex: 8, leftHandGrip: 0.94,
      rightShoulderPitch: -82, rightShoulderRoll: -8, rightElbowFlex: 8, rightHandGrip: 0.94,
    },
  },
];

const BOXING_KEYS: PoseKeyframe[] = [
  {
    // 0.00: Springy athletic orthodox guard (bent knees, chin tucked behind lead shoulder, BOTH fists tight by cheeks!)
    t: 0.0,
    v: {
      pelvisY: 0.85, pelvisPitch: 9, pelvisYaw: -34, pelvisRoll: -2,
      spineFlex: 8, spineTwist: -6, spineRoll: -2, thoraxFlex: 8, thoraxTwist: -10, thoraxRoll: -2,
      headYaw: 44, headPitch: 10, headRoll: 4,
      leftClavicleElev: 8, rightClavicleElev: 8,
      leftHipPitch: -34, leftHipRoll: 7, leftKneeFlex: 40, leftAnkleDorsi: 12,
      rightHipPitch: 6, rightHipRoll: -9, rightKneeFlex: 34, rightAnkleDorsi: -6,
      leftShoulderPitch: -54, leftShoulderRoll: 8, leftShoulderYaw: -22, leftElbowFlex: 124, leftForearmTwist: -72, leftHandGrip: 1.0,
      rightShoulderPitch: -48, rightShoulderRoll: -8, rightShoulderYaw: 22, rightElbowFlex: 126, rightForearmTwist: 72, rightHandGrip: 1.0,
    },
  },
  {
    // 0.22: SNAPPY HORIZONTAL LEFT JAB! Straight out at eye/chin level (-68 deg compensates forward torso lean!), corkscrew pronation (-142 deg)!
    t: 0.22,
    v: {
      pelvisY: 0.86, pelvisPitch: 10, pelvisYaw: -36, pelvisRoll: -3,
      spineFlex: 7, spineTwist: -6, spineRoll: -2, thoraxFlex: 6, thoraxTwist: -10, thoraxRoll: -2,
      headYaw: 46, headPitch: 10, headRoll: 4,
      leftClavicleElev: 14, rightClavicleElev: 10,
      leftHipPitch: -36, leftHipRoll: 7, leftKneeFlex: 42, leftAnkleDorsi: 13,
      rightHipPitch: 10, rightHipRoll: -9, rightKneeFlex: 30, rightAnkleDorsi: -10,
      leftShoulderPitch: -80, leftShoulderRoll: 6, leftShoulderYaw: 28, leftElbowFlex: 10, leftForearmTwist: -142, leftHandGrip: 1.0,
      rightShoulderPitch: -52, rightShoulderRoll: -8, rightShoulderYaw: 24, rightElbowFlex: 130, rightForearmTwist: 72, rightHandGrip: 1.0,
    },
  },
  {
    // 0.34: Jab retracts while rear hip loads & head slips slightly right
    t: 0.34,
    v: {
      pelvisY: 0.83, pelvisPitch: 11, pelvisYaw: -38, pelvisRoll: -4,
      spineFlex: 10, spineTwist: -10, spineRoll: -4, thoraxFlex: 8, thoraxTwist: -12, thoraxRoll: -4,
      headYaw: 48, headPitch: 12, headRoll: 6,
      leftClavicleElev: 8, rightClavicleElev: 10,
      leftHipPitch: -36, leftHipRoll: 7, leftKneeFlex: 44, leftAnkleDorsi: 13,
      rightHipPitch: 8, rightHipRoll: -9, rightKneeFlex: 38, rightAnkleDorsi: -12,
      leftShoulderPitch: -56, leftShoulderRoll: 8, leftShoulderYaw: -22, leftElbowFlex: 126, leftForearmTwist: -72, leftHandGrip: 1.0,
      rightShoulderPitch: -46, rightShoulderRoll: -10, rightShoulderYaw: 20, rightElbowFlex: 128, rightForearmTwist: 72, rightHandGrip: 1.0,
    },
  },
  {
    // 0.48: EXPLOSIVE HORIZONTAL RIGHT POWER CROSS! Rear heel pivots, hips+chest fire, chin-height straight punch (-74 deg), corkscrew pronation (+142 deg)!
    t: 0.48,
    v: {
      pelvisY: 0.86, pelvisPitch: 12, pelvisYaw: 18, pelvisRoll: 4,
      spineFlex: 8, spineTwist: 10, spineRoll: 5, thoraxFlex: 6, thoraxTwist: 16, thoraxRoll: 5,
      headYaw: -38, headPitch: 10, headRoll: -8,
      leftClavicleElev: 6, rightClavicleElev: 18,
      leftHipPitch: -30, leftHipRoll: 6, leftKneeFlex: 34, leftAnkleDorsi: 10,
      rightHipPitch: -6, rightHipRoll: -5, rightHipYaw: 24, rightKneeFlex: 38, rightAnkleDorsi: -26,
      leftShoulderPitch: -56, leftShoulderRoll: 8, leftShoulderYaw: -24, leftElbowFlex: 130, leftForearmTwist: -72, leftHandGrip: 1.0,
      rightShoulderPitch: -84, rightShoulderRoll: -6, rightShoulderYaw: -22, rightElbowFlex: 10, rightForearmTwist: 142, rightWristFlex: 2, rightHandGrip: 1.0,
    },
  },
  {
    // 0.68: Defensive snap-back & athletic head bob off centerline
    t: 0.68,
    v: {
      pelvisY: 0.82, pelvisPitch: 14, pelvisYaw: -18, pelvisRoll: 3,
      spineFlex: 12, spineTwist: -2, spineRoll: 4, thoraxFlex: 10, thoraxTwist: -4, thoraxRoll: 4,
      headYaw: 22, headPitch: 12, headRoll: -6,
      leftClavicleElev: 10, rightClavicleElev: 10,
      leftHipPitch: -38, leftHipRoll: 7, leftKneeFlex: 46, leftAnkleDorsi: 14,
      rightHipPitch: 2, rightHipRoll: -7, rightKneeFlex: 40, rightAnkleDorsi: -6,
      leftShoulderPitch: -58, leftShoulderRoll: 8, leftShoulderYaw: -24, leftElbowFlex: 128, leftForearmTwist: -72, leftHandGrip: 1.0,
      rightShoulderPitch: -54, rightShoulderRoll: -8, rightShoulderYaw: 24, rightElbowFlex: 126, rightForearmTwist: 72, rightHandGrip: 1.0,
    },
  },
  {
    // 0.84: Rhythmic bounce resetting into high guard
    t: 0.84,
    v: {
      pelvisY: 0.85, pelvisPitch: 9, pelvisYaw: -30, pelvisRoll: -1,
      spineFlex: 8, spineTwist: -5, spineRoll: -1, thoraxFlex: 8, thoraxTwist: -8, thoraxRoll: -1,
      headYaw: 38, headPitch: 10, headRoll: 2,
      leftClavicleElev: 8, rightClavicleElev: 8,
      leftHipPitch: -32, leftHipRoll: 7, leftKneeFlex: 38, leftAnkleDorsi: 11,
      rightHipPitch: 6, rightHipRoll: -9, rightKneeFlex: 34, rightAnkleDorsi: -6,
      leftShoulderPitch: -54, leftShoulderRoll: 8, leftShoulderYaw: -22, leftElbowFlex: 124, leftForearmTwist: -72, leftHandGrip: 1.0,
      rightShoulderPitch: -48, rightShoulderRoll: -8, rightShoulderYaw: 22, rightElbowFlex: 126, rightForearmTwist: 72, rightHandGrip: 1.0,
    },
  },
];

/**
 * Analytical 2-bone leg IK in the sagittal (Y, Z) plane for exact Cycling pedal contact!
 */
function solveSagittalLegIK(
  hipY: number,
  hipZ: number,
  footY: number,
  footZ: number,
  thighLen: number,
  shinLen: number
): { hipPitch: number; kneeFlex: number } {
  const dy = hipY - footY; // positive downward
  const dz = footZ - hipZ; // positive forward
  const distRaw = Math.hypot(dy, dz);
  const maxReach = thighLen + shinLen - 0.015;
  const dist = Math.max(0.18, Math.min(maxReach, distRaw));

  // Law of cosines for knee flexion (0 = straight, >0 = bent backward)
  const cosKneeInner =
    (thighLen * thighLen + shinLen * shinLen - dist * dist) /
    (2 * thighLen * shinLen);
  const kneeInner = Math.acos(Math.max(-1, Math.min(1, cosKneeInner)));
  const kneeFlex = Math.max(0.08, Math.PI - kneeInner);

  // Angle from straight-down (-Y) toward forward (+Z)
  const targetAngle = Math.atan2(dz, dy);
  const cosAlpha =
    (thighLen * thighLen + dist * dist - shinLen * shinLen) /
    (2 * thighLen * dist);
  const alpha = Math.acos(Math.max(-1, Math.min(1, cosAlpha)));

  // Negative hipPitch swings thigh FORWARD (+Z)
  const hipPitch = -(targetAngle + alpha);
  return { hipPitch, kneeFlex };
}

export function evaluateSportPose(
  sportId: SportId,
  rawPhase: number,
  heightScale = 1.0
): SportPoseAngles {
  const p = wrap01(rawPhase);
  const th = p * TAU;
  const H = Math.max(0.75, Math.min(1.25, heightScale));

  switch (sportId) {
    case 'football': {
      const pose = sampleCyclicKeyframes(FOOTBALL_KEYS, p);
      FOOTBALL_TECH_TRACK(pose, p);
      // Natural inward-facing athletic palms (neutral mid-pronation ~82 deg, NOT waiter-tray palms up!)
      pose.leftForearmTwist = -82 * DEG;
      pose.rightForearmTwist = 82 * DEG;
      pose.leftWristFlex = 5 * DEG;
      pose.rightWristFlex = 5 * DEG;
      pose.leftHandGrip = Math.max(pose.leftHandGrip, 0.42);
      pose.rightHandGrip = Math.max(pose.rightHandGrip, 0.46);
      return pose;
    }
    case 'basketball': {
      const pose = sampleCyclicKeyframes(BASKETBALL_KEYS, p);
      BASKETBALL_ARM_TRACK(pose, p);
      BASKETBALL_LEG_TRACK(pose, p);
      // Authentic guide hand: left palm faces INWARD cradling the side of the basketball!
      pose.leftForearmTwist = -78 * DEG;
      // True ballistic open-flight interval [.37, .59] at naturalHz = 0.50 -> 0.44s flight (0.237m gravity apex!)
      if (p > 0.37 && p < 0.59) {
        const u = (p - 0.37) / (0.59 - 0.37);
        const dtAir = (0.59 - 0.37) / SPORT_CONFIGS.basketball.naturalHz;
        pose.airborneHeight = 0.5 * 9.81 * dtAir * dtAir * u * (1 - u);
      } else {
        pose.airborneHeight = 0;
      }
      return pose;
    }
    case 'tennis': {
      // Monotone periodic timing warp giving exact 5x whip slope right through .54 contact (~18.1 m/s!)
      const authoredP = wrap01(p + TENNIS_PHASE_DELTA(p));
      const pose = sampleCyclicKeyframes(TENNIS_KEYS, authoredP);
      // Non-dominant left balance arm in natural neutral inward pronation (zero palm-up waiter wrist!)
      pose.leftForearmTwist = -82 * DEG;
      pose.leftWristFlex = 4 * DEG;
      pose.propProgress = p;
      return pose;
    }
    case 'padel': {
      const pose = sampleCyclicKeyframes(PADEL_KEYS, p);
      PADEL_TECH_TRACK(pose, p);
      // Non-dominant left balance arm in natural neutral inward pronation!
      pose.leftForearmTwist = -82 * DEG;
      pose.leftWristFlex = 4 * DEG;
      return pose;
    }
    case 'golf': {
      const pose = sampleCyclicKeyframes(GOLF_KEYS, p);
      pose.pelvisY = GOLF_PELVIS_Y_TRACK(p);
      pose.pelvisZ = 0;
      return pose;
    }
    case 'breaststroke': {
      const pose = sampleCyclicKeyframes(BREASTSTROKE_KEYS, p);
      pose.pelvisY = 0.86 / H - 0.09;
      return pose;
    }
    case 'running': {
      // Symmetric bilateral fast upright stride (paw-back touchdown under hip, yielding knee, folded heel, true ballistic flight!)
      const pose = sampleCyclicKeyframes(RUNNING_KEYS, p);
      const uL = p;
      const uR = wrap01(p + 0.5);
      pose.pelvisPitch = 9 * DEG;
      pose.spineFlex = 4 * DEG;
      pose.thoraxFlex = 3 * DEG;
      pose.leftHipPitch = RUN_HIP_TRACK(uL) * DEG;
      pose.leftKneeFlex = RUN_KNEE_TRACK(uL) * DEG;
      pose.leftAnkleDorsi = RUN_ANKLE_TRACK(uL) * DEG;
      pose.leftShoulderPitch = RUN_SH_PITCH_TRACK(uL) * DEG;
      pose.leftElbowFlex = RUN_ELBOW_TRACK(uL) * DEG;
      pose.rightHipPitch = RUN_HIP_TRACK(uR) * DEG;
      pose.rightKneeFlex = RUN_KNEE_TRACK(uR) * DEG;
      pose.rightAnkleDorsi = RUN_ANKLE_TRACK(uR) * DEG;
      pose.rightShoulderPitch = RUN_SH_PITCH_TRACK(uR) * DEG;
      pose.rightElbowFlex = RUN_ELBOW_TRACK(uR) * DEG;
      // Classic sprint/distance running mechanics: thumbs UP, palms facing INWARD, relaxed semi-closed hands!
      pose.leftForearmTwist = -86 * DEG;
      pose.rightForearmTwist = 86 * DEG;
      pose.leftWristFlex = 4 * DEG;
      pose.rightWristFlex = 4 * DEG;
      pose.leftHandGrip = 0.52;
      pose.rightHandGrip = 0.52;
      // Support intervals [0, .20] and [.50, .70]; ballistic flight in (.20, .50) and (.70, 1.00)
      const hz = SPORT_CONFIGS.running.naturalHz;
      if (p > 0.20 && p < 0.50) {
        const u = (p - 0.20) / 0.30;
        const dtAir = 0.30 / hz;
        pose.airborneHeight = 0.5 * 9.81 * dtAir * dtAir * u * (1 - u);
      } else if (p > 0.70 && p < 1.00) {
        const u = (p - 0.70) / 0.30;
        const dtAir = 0.30 / hz;
        pose.airborneHeight = 0.5 * 9.81 * dtAir * dtAir * u * (1 - u);
      } else {
        pose.airborneHeight = 0;
      }
      return pose;
    }
    case 'weightlifting': {
      const pose = sampleCyclicKeyframes(WEIGHTLIFTING_KEYS, p);
      SQUAT_TECH_TRACK(pose, p);
      return pose;
    }
    case 'volleyball': {
      const pose = sampleCyclicKeyframes(VOLLEYBALL_KEYS, p);
      VOLLEYBALL_UPPER_TRACK(pose, p);
      VOLLEYBALL_LEG_TRACK(pose, p);
      // Natural inward-facing left balance/aim hand (zero palm-up waiter wrist!)
      pose.leftForearmTwist = -78 * DEG;
      pose.leftWristFlex = 4 * DEG;
      // True ballistic flight [.39, .69] at 0.52 Hz (0.577 s flight -> ~0.41 m apex!)
      if (p > 0.39 && p < 0.69) {
        const u = (p - 0.39) / 0.30;
        const dtAir = 0.30 / SPORT_CONFIGS.volleyball.naturalHz;
        pose.airborneHeight = 0.5 * 9.81 * dtAir * dtAir * u * (1 - u);
      } else {
        pose.airborneHeight = 0;
      }
      return pose;
    }
    case 'rowing': {
      const pose = sampleCyclicKeyframes(ROWING_KEYS, p);
      ROWING_TECH_TRACK(pose, p);
      return pose;
    }
    case 'boxing': {
      const pose = sampleCyclicKeyframes(BOXING_KEYS, p);
      BOXING_HEAD_TRACK(pose, p);
      return pose;
    }
    case 'cycling': {
      // Calibrated 90 rpm road-bike pedaling kinematics (34-deg BDC knee flex, matched identically by 4-point IK!)
      const hipY = 1.034;
      const hipZ = -0.15;
      const crankR = 0.165;
      const crankY = 0.34;
      const crankZ = 0.02;

      const lC = Math.cos(th);
      const lV = Math.sin(th);
      const rC = -lC;
      const rV = -lV;

      const lFootY = crankY + lC * crankR + 0.048;
      const lFootZ = crankZ + lV * crankR - 0.095;
      const rFootY = crankY + rC * crankR + 0.048;
      const rFootZ = crankZ + rV * crankR - 0.095;

      const lIK = solveSagittalLegIK(hipY, hipZ, lFootY, lFootZ, 0.425, 0.405);
      const rIK = solveSagittalLegIK(hipY, hipZ, rFootY, rFootZ, 0.425, 0.405);

      return {
        ...NEUTRAL_POSE_DEG,
        pelvisY: 1.074,
        pelvisZ: -0.17,
        pelvisPitch: 24 * DEG,
        pelvisYaw: 0,
        pelvisRoll: 0,
        spineFlex: 20 * DEG,
        spineTwist: 0,
        spineRoll: 0,
        thoraxFlex: 18 * DEG,
        thoraxTwist: 0,
        thoraxRoll: 0,
        headYaw: 0,
        headPitch: -34 * DEG,
        headRoll: 0,
        leftClavicleElev: 4 * DEG,
        rightClavicleElev: 4 * DEG,
        leftShoulderPitch: -74 * DEG,
        leftShoulderRoll: 4 * DEG,
        leftShoulderYaw: 0,
        leftElbowFlex: 24 * DEG,
        leftForearmTwist: 0,
        leftWristFlex: -12 * DEG,
        leftWristRadial: 0,
        leftHandGrip: 1.0,
        rightShoulderPitch: -74 * DEG,
        rightShoulderRoll: -4 * DEG,
        rightShoulderYaw: 0,
        rightElbowFlex: 24 * DEG,
        rightForearmTwist: 0,
        rightWristFlex: -12 * DEG,
        rightWristRadial: 0,
        rightHandGrip: 1.0,
        leftHipPitch: lIK.hipPitch - 24 * DEG,
        leftHipRoll: 0,
        leftHipYaw: 0,
        leftKneeFlex: lIK.kneeFlex,
        leftAnkleDorsi: (-(10 - 8 * lC + 4 * lV)) * DEG,
        rightHipPitch: rIK.hipPitch - 24 * DEG,
        rightHipRoll: 0,
        rightHipYaw: 0,
        rightKneeFlex: rIK.kneeFlex,
        rightAnkleDorsi: (-(10 - 8 * rC + 4 * rV)) * DEG,
        airborneHeight: 0,
        propProgress: p,
      };
    }
    case 'swimming': {
      // Olympic Front Crawl (Freestyle) with corrected roll sign (lifts recovering shoulder UP out of water!),
      // C2 sin^2 pull/recovery envelopes, left-side breath (.72, facing viewer camera cleanly!), and sleek 6-beat flutter kick!
      const b = Math.pow(Math.max(0, Math.cos(th - 0.72 * TAU)), 4);
      const uL = p;
      const uR = wrap01(p + 0.5);
      const aL = TAU * uL - 0.30 * Math.sin(TAU * uL);
      const aR = TAU * uR - 0.30 * Math.sin(TAU * uR);

      const lPull = Math.pow(Math.max(0, Math.sin(aL)), 2);
      const lRec = Math.pow(Math.max(0, -Math.sin(aL)), 2);
      const rPull = Math.pow(Math.max(0, Math.sin(aR)), 2);
      const rRec = Math.pow(Math.max(0, -Math.sin(aR)), 2);

      const sinTh = Math.sin(th);
      const bodyRollDeg = -30 * sinTh;
      const spineTwistDeg = -3 * sinTh;
      const thoraxTwistDeg = -4 * sinTh;
      const headYawDeg = -0.75 * (-37 * sinTh) + 64 * b;

      return {
        ...NEUTRAL_POSE_DEG,
        pelvisY: 0.86 / H - 0.025 + 0.012 * Math.sin(2 * th),
        pelvisZ: 0,
        pelvisPitch: 87 * DEG,
        pelvisYaw: 0,
        pelvisRoll: bodyRollDeg * DEG,
        spineFlex: 1 * DEG,
        spineTwist: spineTwistDeg * DEG,
        spineRoll: 0,
        thoraxFlex: 1 * DEG,
        thoraxTwist: thoraxTwistDeg * DEG,
        thoraxRoll: 0,
        headYaw: headYawDeg * DEG,
        headPitch: (-4 - 3 * b) * DEG,
        headRoll: 0,
        leftClavicleElev: (9 + 6 * Math.cos(aL)) * DEG,
        rightClavicleElev: (9 + 6 * Math.cos(aR)) * DEG,
        leftShoulderPitch: aL - Math.PI,
        leftShoulderRoll: (12 + 16 * lPull + 22 * lRec) * DEG,
        leftShoulderYaw: (-78 * lPull + 68 * lRec) * DEG,
        leftElbowFlex: (12 + 68 * lPull + 73 * lRec) * DEG,
        leftForearmTwist: 0,
        leftWristFlex: (8 * lPull - 6 * lRec) * DEG,
        leftWristRadial: 0,
        leftHandGrip: 0.14,
        rightShoulderPitch: aR - Math.PI,
        rightShoulderRoll: -(12 + 16 * rPull + 22 * rRec) * DEG,
        rightShoulderYaw: (78 * rPull - 68 * rRec) * DEG,
        rightElbowFlex: (12 + 68 * rPull + 73 * rRec) * DEG,
        rightForearmTwist: 0,
        rightWristFlex: (8 * rPull - 6 * rRec) * DEG,
        rightWristRadial: 0,
        rightHandGrip: 0.14,
        // Dynamic 6-beat flutter kick with C2 squared knee whip & pointed plantarflexed toes!
        leftHipPitch: (3 + 15 * Math.sin(th * 3)) * DEG,
        leftHipRoll: 2 * DEG,
        leftHipYaw: 0,
        leftKneeFlex: (6 + 22 * Math.pow(Math.max(0, -Math.sin(3 * th - 0.45)), 2)) * DEG,
        leftAnkleDorsi: (-38 + 6 * Math.sin(th * 3 - 0.5)) * DEG,
        rightHipPitch: (3 - 15 * Math.sin(th * 3)) * DEG,
        rightHipRoll: -2 * DEG,
        rightHipYaw: 0,
        rightKneeFlex: (6 + 22 * Math.pow(Math.max(0, Math.sin(3 * th - 0.45)), 2)) * DEG,
        rightAnkleDorsi: (-38 - 6 * Math.sin(th * 3 - 0.5)) * DEG,
        airborneHeight: 0,
        propProgress: p,
      };
    }
  }
}

function makeJoint(
  id: JointId,
  leftPctRaw: number,
  rightPctRaw: number,
  torqueBaseNm: number,
  compressionBaseKn: number
): JointLoadResult {
  const leftPct = Math.round(clampLoadPct(leftPctRaw));
  const rightPct = Math.round(clampLoadPct(rightPctRaw));
  const loadPct = Math.max(leftPct, rightPct);

  return {
    id,
    loadPct,
    leftPct,
    rightPct,
    level: getLoadLevel(loadPct),
    leftLevel: getLoadLevel(leftPct),
    rightLevel: getLoadLevel(rightPct),
    torqueNm: Math.round(torqueBaseNm * (0.35 + 0.65 * (loadPct / 100))),
    compressionKn: Number(
      (compressionBaseKn * (0.28 + 0.72 * (loadPct / 100))).toFixed(2)
    ),
  };
}

export function evaluateSportFrame(
  sportId: SportId,
  rawPhase: number,
  intensityPct: number,
  rawAnthropometry: Anthropometry
): SportFrameMetrics {
  const p = wrap01(rawPhase);
  const intensity = Math.max(40, Math.min(110, intensityPct));
  const iFactor = intensity / 80;
  const derived = computeDerivedAnthropometry(rawAnthropometry);
  const cfg = SPORT_CONFIGS[sportId];
  const pose = evaluateSportPose(sportId, p, derived.heightScale);

  const weightScale = rawAnthropometry.weightKg / 75;
  const torqueScale = weightScale * derived.leverFactor;
  const qStressBoost = 1 + Math.max(0, derived.qAngleDeg - 13.5) * 0.022;
  const aclSusceptibility = 2160 / Math.max(950, derived.aclFailureN);
  const kneeBioFactor = qStressBoost + (aclSusceptibility - 1) * 0.38;

  const th = p * TAU;
  const s1 = Math.sin(th);
  const [b1, b2, b3] = cfg.phaseBounds;
  const phaseIndex = p < b1 ? 0 : p < b2 ? 1 : p < b3 ? 2 : 3;

  let ankleL = 25, ankleR = 25;
  let kneeL = 30, kneeR = 30;
  let hipL = 28, hipR = 28;
  let lumbar = 30;
  let shoulderL = 20, shoulderR = 20;
  let elbowL = 18, elbowR = 18;
  let grfFactor = 1.0;

  switch (sportId) {
    case 'football': {
      // Distinct plant-foot ground support (.42) vs brief high-speed instep ball strike impulse (.480)
      const plant = pulse(p, 0.42, 0.22);
      const kick = pulse(p, 0.48, 0.12);
      ankleL = 42 + 40 * plant;
      ankleR = 26 + 48 * kick;
      kneeL = 44 + 44 * plant;
      kneeR = 30 + 50 * kick;
      hipL = 38 + 36 * plant;
      hipR = 38 + 48 * kick;
      lumbar = 34 + 34 * Math.max(plant, kick);
      shoulderL = 24 + 26 * kick;
      shoulderR = 20 + 20 * kick;
      elbowL = 18 + 14 * kick;
      elbowR = 16 + 14 * kick;
      grfFactor = 0.72 + 0.56 * plant;
      break;
    }
    case 'basketball': {
      // Takeoff (.34) & landing (.69) leg impulses; upper-body release (.48) remains active in flight!
      const takeoff = pulse(p, 0.34, 0.12);
      const release = pulse(p, 0.48, 0.14);
      const landing = pulse(p, 0.69, 0.12);
      const legPeak = Math.max(takeoff * 0.90, landing);
      ankleL = 30 + 58 * legPeak;
      ankleR = 30 + 58 * legPeak;
      kneeL = 32 + 58 * legPeak;
      kneeR = 34 + 60 * legPeak;
      hipL = 30 + 48 * legPeak;
      hipR = 30 + 48 * legPeak;
      lumbar = 28 + 42 * legPeak;
      shoulderL = 26 + 26 * pulse(p, 0.40, 0.14);
      shoulderR = 34 + 50 * release;
      elbowL = 20 + 20 * pulse(p, 0.40, 0.14);
      elbowR = 26 + 46 * release;
      grfFactor = landing > 0.20 ? 0.85 + 0.68 * landing : 0.48 + 0.62 * takeoff;
      break;
    }
    case 'tennis': {
      // Open-stance right-leg coil load (.22), front left-leg acceptance (.50), right-arm whip contact (.54)
      const rightCoil = pulse(p, 0.22, 0.16);
      const leftAccept = pulse(p, 0.50, 0.16);
      const strike = pulse(p, 0.54, 0.11);
      ankleL = 34 + 36 * leftAccept;
      ankleR = 36 + 38 * rightCoil;
      kneeL = 38 + 40 * leftAccept;
      kneeR = 40 + 42 * rightCoil;
      hipL = 34 + 36 * leftAccept;
      hipR = 36 + 40 * Math.max(rightCoil, strike * 0.85);
      lumbar = 42 + 40 * Math.max(rightCoil * 0.85, strike);
      shoulderL = 22 + 18 * rightCoil;
      shoulderR = 40 + 54 * strike;
      elbowL = 18 + 14 * rightCoil;
      elbowR = 36 + 52 * strike;
      grfFactor = 0.68 + 0.46 * Math.max(rightCoil, leftAccept);
      break;
    }
    case 'padel': {
      // Rear right-leg prep (.26), front left-leg acceptance after glass rebound (.50), right-arm contact (.54)
      const prep = pulse(p, 0.26, 0.16);
      const accept = pulse(p, 0.50, 0.16);
      const drive = pulse(p, 0.54, 0.12);
      ankleL = 34 + 36 * accept;
      ankleR = 36 + 34 * prep;
      kneeL = 40 + 38 * accept;
      kneeR = 42 + 36 * prep;
      hipL = 34 + 34 * accept;
      hipR = 34 + 34 * prep;
      lumbar = 38 + 34 * Math.max(prep, drive);
      shoulderL = 20 + 16 * prep;
      shoulderR = 38 + 48 * drive;
      elbowL = 18 + 12 * prep;
      elbowR = 38 + 50 * drive;
      grfFactor = 0.66 + 0.44 * Math.max(prep, accept);
      break;
    }
    case 'golf': {
      const coil = pulse(p, 0.28, 0.16);
      const impact = pulse(p, 0.54, 0.13);
      ankleL = 32 + 42 * impact;
      ankleR = 30 + 30 * coil;
      kneeL = 34 + 46 * impact;
      kneeR = 30 + 32 * coil;
      hipL = 36 + 46 * impact;
      hipR = 34 + 38 * Math.max(coil, impact * 0.8);
      lumbar = 44 + 44 * Math.max(coil * 0.85, impact);
      shoulderL = 32 + 44 * Math.max(coil, impact);
      shoulderR = 28 + 38 * impact;
      elbowL = 24 + 34 * impact;
      elbowR = 26 + 38 * impact;
      grfFactor = 0.65 + 0.46 * Math.max(coil * 0.7, impact);
      break;
    }
    case 'breaststroke': {
      // Symmetric arm insweep pull (.39) followed cleanly by frog whip-kick propulsion (.67)
      const pull = pulse(p, 0.39, 0.14);
      const kick = pulse(p, 0.67, 0.13);
      ankleL = 26 + 40 * kick;
      ankleR = 26 + 40 * kick;
      kneeL = 28 + 54 * kick;
      kneeR = 28 + 54 * kick;
      hipL = 30 + 44 * kick;
      hipR = 30 + 44 * kick;
      lumbar = 30 + 28 * Math.max(pull, kick * 0.75);
      shoulderL = 32 + 48 * pull;
      shoulderR = 32 + 48 * pull;
      elbowL = 26 + 36 * pull;
      elbowR = 26 + 36 * pull;
      grfFactor = 0.56 + 0.42 * Math.max(pull, kick);
      break;
    }
    case 'running': {
      // Support peaks at midstance (.09 left / .59 right) + eccentric late-swing hamstring demand (.92 left / .42 right)
      const lStance = pulse(p, 0.09, 0.11);
      const rStance = pulse(p, 0.59, 0.11);
      const lHam = pulse(p, 0.92, 0.12);
      const rHam = pulse(p, 0.42, 0.12);
      ankleL = 30 + 54 * lStance;
      ankleR = 30 + 54 * rStance;
      kneeL = 30 + 52 * lStance;
      kneeR = 30 + 52 * rStance;
      hipL = 28 + 44 * Math.max(lStance, lHam * 0.82);
      hipR = 28 + 44 * Math.max(rStance, rHam * 0.82);
      lumbar = 30 + 24 * Math.max(lStance, rStance);
      shoulderL = 20 + 18 * rStance;
      shoulderR = 20 + 18 * lStance;
      elbowL = 18 + 12 * rStance;
      elbowR = 18 + 12 * lStance;
      grfFactor = 0.52 + 0.62 * Math.max(lStance, rStance);
      break;
    }
    case 'cycling': {
      const lDrive = Math.max(0, Math.sin(th));
      const rDrive = Math.max(0, -Math.sin(th));
      ankleL = 24 + 28 * lDrive;
      ankleR = 24 + 28 * rDrive;
      kneeL = 34 + 44 * lDrive;
      kneeR = 34 + 44 * rDrive;
      hipL = 32 + 38 * lDrive;
      hipR = 32 + 38 * rDrive;
      lumbar = 42 + 14 * Math.abs(s1);
      shoulderL = 24 + 8 * lDrive;
      shoulderR = 24 + 8 * rDrive;
      elbowL = 22;
      elbowR = 22;
      grfFactor = 0.78 + 0.25 * Math.max(lDrive, rDrive);
      break;
    }
    case 'swimming': {
      const uL = p;
      const uR = wrap01(p + 0.5);
      const aL = TAU * uL - 0.30 * Math.sin(TAU * uL);
      const aR = TAU * uR - 0.30 * Math.sin(TAU * uR);
      const lCatch = Math.pow(Math.max(0, Math.sin(aL)), 2);
      const rCatch = Math.pow(Math.max(0, Math.sin(aR)), 2);
      const kickL = Math.pow(Math.max(0, -Math.sin(3 * th - 0.4)), 2);
      const kickR = Math.pow(Math.max(0, Math.sin(3 * th - 0.4)), 2);
      ankleL = 22 + 20 * kickL;
      ankleR = 22 + 20 * kickR;
      kneeL = 20 + 22 * kickL;
      kneeR = 20 + 22 * kickR;
      hipL = 26 + 22 * Math.max(kickL, lCatch * 0.5);
      hipR = 26 + 22 * Math.max(kickR, rCatch * 0.5);
      lumbar = 32 + 18 * Math.abs(s1);
      shoulderL = 32 + 52 * lCatch;
      shoulderR = 32 + 52 * rCatch;
      elbowL = 26 + 36 * lCatch;
      elbowR = 26 + 36 * rCatch;
      grfFactor = 0.60 + 0.38 * Math.max(lCatch, rCatch);
      break;
    }
    case 'weightlifting': {
      // Static + dynamic support reflecting 90 kg Olympic barbell (20 kg bar + 2x20 + 2x15 plates)
      const barMassFactor = (rawAnthropometry.weightKg + 90) / Math.max(45, rawAnthropometry.weightKg);
      const depth = pulse(p, 0.50, 0.22);
      const drive = pulse(p, 0.62, 0.16);
      ankleL = 38 + 38 * Math.max(depth, drive * 0.9);
      ankleR = 38 + 38 * Math.max(depth, drive * 0.9);
      kneeL = 42 + 52 * depth;
      kneeR = 42 + 52 * depth;
      hipL = 40 + 50 * Math.max(depth, drive * 0.92);
      hipR = 40 + 50 * Math.max(depth, drive * 0.92);
      lumbar = 46 + 44 * Math.max(depth, drive * 0.95);
      shoulderL = 28 + 22 * depth;
      shoulderR = 28 + 22 * depth;
      elbowL = 22 + 18 * depth;
      elbowR = 22 + 18 * depth;
      grfFactor = Math.min(1.45, (barMassFactor / cfg.baseGrfBw) * (0.94 + 0.26 * Math.max(depth * 0.6, drive)));
      break;
    }
    case 'volleyball': {
      // Takeoff (.36) and landing (.74) leg peaks; mid-air bow-and-arrow spike contact (.54)
      const jump = pulse(p, 0.36, 0.11);
      const spike = pulse(p, 0.54, 0.12);
      const land = pulse(p, 0.74, 0.11);
      const legPeak = Math.max(jump * 0.88, land);
      ankleL = 32 + 56 * legPeak;
      ankleR = 32 + 58 * legPeak;
      kneeL = 34 + 58 * legPeak;
      kneeR = 36 + 60 * legPeak;
      hipL = 32 + 48 * legPeak;
      hipR = 32 + 48 * legPeak;
      lumbar = 32 + 44 * Math.max(legPeak, spike);
      shoulderL = 24 + 26 * pulse(p, 0.46, 0.12);
      shoulderR = 36 + 58 * spike;
      elbowL = 20 + 14 * pulse(p, 0.46, 0.12);
      elbowR = 30 + 50 * spike;
      grfFactor = land > 0.20 ? 0.86 + 0.68 * land : 0.46 + 0.64 * jump;
      break;
    }
    case 'rowing': {
      // True Concept2 drive sequence: legs (.15) -> trunk (.24) -> arm finish (.32), then clean recovery decay!
      const legs = pulse(p, 0.15, 0.12);
      const trunk = pulse(p, 0.24, 0.11);
      const arms = pulse(p, 0.32, 0.10);
      ankleL = 24 + 40 * legs;
      ankleR = 24 + 40 * legs;
      kneeL = 26 + 54 * legs;
      kneeR = 26 + 54 * legs;
      hipL = 28 + 50 * Math.max(legs * 0.9, trunk);
      hipR = 28 + 50 * Math.max(legs * 0.9, trunk);
      lumbar = 32 + 48 * Math.max(legs * 0.75, trunk);
      shoulderL = 24 + 48 * arms;
      shoulderR = 24 + 48 * arms;
      elbowL = 20 + 48 * arms;
      elbowR = 20 + 48 * arms;
      grfFactor = 0.42 + 0.68 * Math.max(legs, trunk * 0.85);
      break;
    }
    case 'boxing': {
      // Both events modeled: snappy left lead jab (.18) AND explosive rear-foot-pivot right cross (.48)!
      const jab = pulse(p, 0.18, 0.12);
      const cross = pulse(p, 0.48, 0.14);
      ankleL = 32 + 24 * jab + 24 * cross;
      ankleR = 30 + 18 * jab + 42 * cross;
      kneeL = 32 + 26 * jab + 26 * cross;
      kneeR = 30 + 18 * jab + 38 * cross;
      hipL = 30 + 28 * jab + 30 * cross;
      hipR = 32 + 20 * jab + 46 * cross;
      lumbar = 34 + 26 * jab + 42 * cross;
      shoulderL = 28 + 48 * jab + 12 * cross;
      shoulderR = 32 + 12 * jab + 56 * cross;
      elbowL = 24 + 44 * jab + 10 * cross;
      elbowR = 26 + 10 * jab + 54 * cross;
      grfFactor = 0.68 + 0.24 * jab + 0.44 * cross;
      break;
    }
  }

  const massFactor = Math.pow(weightScale, 0.22);
  const scaleLoad = (raw: number, isKnee = false) =>
    raw * iFactor * massFactor * (isKnee ? kneeBioFactor : 1);

  const joints: Record<JointId, JointLoadResult> = {
    ankle: makeJoint('ankle', scaleLoad(ankleL), scaleLoad(ankleR), 155 * torqueScale, 4.4 * weightScale),
    knee: makeJoint('knee', scaleLoad(kneeL, true), scaleLoad(kneeR, true), 215 * torqueScale, 5.2 * weightScale),
    hip: makeJoint('hip', scaleLoad(hipL), scaleLoad(hipR), 245 * torqueScale, 4.8 * weightScale),
    lumbar: makeJoint('lumbar', scaleLoad(lumbar), scaleLoad(lumbar), 270 * torqueScale, 4.5 * weightScale),
    shoulder: makeJoint('shoulder', scaleLoad(shoulderL), scaleLoad(shoulderR), 115 * torqueScale, 1.9 * weightScale),
    elbow: makeJoint('elbow', scaleLoad(elbowL), scaleLoad(elbowR), 78 * torqueScale, 1.4 * weightScale),
  };

  let peakJointId: JointId = 'knee';
  let peakLoadPct = -1;
  for (const jId of JOINT_IDS) {
    if (joints[jId].loadPct > peakLoadPct) {
      peakLoadPct = joints[jId].loadPct;
      peakJointId = jId;
    }
  }

  // Strictly 0 N external Ground Reaction Force throughout open airborne flight intervals!
  const isAirborne = pose.airborneHeight > 0.001;
  const grfBw = isAirborne
    ? 0
    : Number((cfg.baseGrfBw * grfFactor * iFactor).toFixed(2));
  const grfN = Math.round(grfBw * rawAnthropometry.weightKg * 9.81);
  const powerW = Math.round(cfg.basePowerW * iFactor * weightScale);
  const energyKcalH = Math.round(
    cfg.baseMet * rawAnthropometry.weightKg * 1.05 * iFactor
  );
  const hrRatio = clampLoadPct(42 + 44 * iFactor) / 100;
  const estimatedHrBpm = Math.round(62 + (derived.maxHrBpm - 62) * hrRatio);

  const muscles: MuscleActivation[] = cfg.muscles.map((m) => {
    const wave = 0.62 + 0.38 * pulse(p, m.phaseShift, 0.22);
    const mvcPct = Math.round(clampLoadPct(m.baseMvc * wave * iFactor));
    return {
      id: m.id,
      nameRu: m.nameRu,
      nameEn: m.nameEn,
      mvcPct,
      level: getLoadLevel(mvcPct),
    };
  });

  // Continuous Right-Knee clinical transfer parameters (unified fitted 34-deg BDC knee on cycling!)
  const domKneeRad =
    sportId === 'cycling'
      ? computeCyclingFittedKneeRad(p, -1, derived)
      : pose.rightKneeFlex;
  const kneeDeg = Math.max(5, Math.min(138, domKneeRad / DEG));
  const rightKneeLoadFrac = joints.knee.rightPct / 100;
  const loadBw = Math.max(
    0.4,
    Math.min(4.0, (isAirborne ? 0.55 : grfBw) * (0.72 + 0.38 * rightKneeLoadFrac))
  );
  const impactFactor = Math.max(0.5, Math.min(2.2, cfg.impactSensitivity * iFactor));
  const anteriorShearN =
    cfg.anteriorShearBaseN * iFactor * (0.62 + 0.58 * rightKneeLoadFrac);
  const qValgusBias = (derived.qAngleDeg - 13.5) * 0.45;
  const varusValgusDeg = Math.max(
    -9,
    Math.min(9, cfg.varusValgusAmpDeg * s1 + qValgusBias)
  );
  const rotationDeg = Math.max(
    -14,
    Math.min(14, cfg.rotationAmpDeg * Math.cos(th))
  );

  const kneeTransfer: KneeTransferParams = {
    activity: cfg.kneeActivity,
    flexionDeg: kneeDeg,
    loadBw,
    impactFactor,
    anteriorShearN,
    varusValgusDeg,
    rotationDeg,
  };

  // Continuous Right-Shoulder clinical transfer derived from exact 3D thorax-space humerus frame:
  // Handles BOTH upright 'YXZ' AND prone 'XZY' (swimming/breaststroke) plus accurate low back-squat rack!
  const isSwimOrder = sportId === 'swimming' || sportId === 'breaststroke';
  const cp = Math.cos(pose.rightShoulderPitch);
  const sp = Math.sin(pose.rightShoulderPitch);
  const cr = Math.cos(pose.rightShoulderRoll);
  const sr = Math.sin(pose.rightShoulderRoll);
  const cy = Math.cos(pose.rightShoulderYaw);
  const sy = Math.sin(pose.rightShoulderYaw);
  const cc = Math.cos(-pose.rightClavicleElev);
  const sc = Math.sin(-pose.rightClavicleElev);

  let hx = 0;
  let hy = -1;
  let hz = 0;
  if (sportId === 'weightlifting') {
    // Upper-trapezius barbell rack: humerus abducted slightly lateral-backward (~14-18 deg elevation, externally rotated)
    hx = -0.26;
    hy = -0.95;
    hz = -0.16;
  } else if (isSwimOrder) {
    // Prone 'XZY': Rz(-clav) * Rx(pitch) * Rz(roll) * Ry(yaw) * (0, -1, 0)
    // Ry(yaw)*(0,-1,0) = (0,-1,0); Rz(roll)*(0,-1,0) = (sr, -cr, 0); Rx(pitch) -> (sr, -cr*cp, -cr*sp)
    const x1 = sr;
    const y1 = -cr * cp;
    const z1 = -cr * sp;
    hx = x1 * cc - y1 * sc;
    hy = x1 * sc + y1 * cc;
    hz = z1;
  } else {
    // Upright 'YXZ': Rz(-clav) * Ry(yaw) * Rx(pitch) * Rz(roll) * (0, -1, 0)
    const x2 = sr;
    const y2 = -cr * cp;
    const z2 = -cr * sp;
    const x3 = x2 * cy + z2 * sy;
    const y3 = y2;
    const z3 = -x2 * sy + z2 * cy;
    hx = x3 * cc - y3 * sc;
    hy = x3 * sc + y3 * cc;
    hz = z3;
  }

  const rawElevDeg = Math.acos(Math.max(-1, Math.min(1, -hy))) / DEG;
  const shElevDeg = Math.max(10, Math.min(172, rawElevDeg));
  const horizLen = Math.hypot(-hx, hz);
  const planeBlend = Math.min(1, horizLen / 0.22);
  // True signed anatomical plane of elevation: 0 deg = lateral (-X), +90 deg = forward (+Z), -90 deg = posterior (-Z)
  const rawPlaneDeg = Math.atan2(hz, -hx) / DEG;
  const shPlaneDeg = Math.max(
    -95,
    Math.min(110, 35 * (1 - planeBlend) + rawPlaneDeg * planeBlend)
  );
  const shAxialDeg =
    sportId === 'weightlifting'
      ? 68
      : Math.max(-68, Math.min(108, -(pose.rightShoulderYaw / DEG)));
  const shLoadFrac = joints.shoulder.rightPct / 100;

  const shoulderTransfer: ShoulderTransferParams = {
    activity: cfg.shoulderActivity,
    elevationDeg: shElevDeg,
    planeDeg: shPlaneDeg,
    axialRotationDeg: shAxialDeg,
    externalLoadKg: Math.max(
      0,
      Math.min(25, cfg.shoulderLoadKg * iFactor * (0.55 + 0.6 * shLoadFrac))
    ),
    angularVelocityFactor: Math.max(
      0.5,
      Math.min(2.3, cfg.shoulderVelocity * iFactor * (0.75 + 0.35 * shLoadFrac))
    ),
  };

  return {
    sportId,
    phase01: p,
    phaseIndex,
    intensityPct: intensity,
    joints,
    peakJointId,
    peakLoadPct,
    grfN,
    grfBw,
    powerW,
    energyKcalH,
    estimatedHrBpm,
    muscles,
    pose,
    kneeTransfer,
    shoulderTransfer,
  };
}

export function sampleSportCycleCurve(
  sportId: SportId,
  intensityPct: number,
  anthropometry: Anthropometry,
  steps = 51
): SportCycleSample[] {
  const count = Math.max(10, steps);
  const out: SportCycleSample[] = [];
  for (let i = 0; i < count; i += 1) {
    const phase01 = i / (count - 1);
    const frame = evaluateSportFrame(sportId, phase01, intensityPct, anthropometry);
    out.push({
      phase01,
      grfBw: frame.grfBw,
      joints: {
        ankle: frame.joints.ankle.loadPct,
        knee: frame.joints.knee.loadPct,
        hip: frame.joints.hip.loadPct,
        lumbar: frame.joints.lumbar.loadPct,
        shoulder: frame.joints.shoulder.loadPct,
        elbow: frame.joints.elbow.loadPct,
      },
    });
  }
  return out;
}

export function getJointPreventionAdvice(
  jointId: JointId,
  sportId: SportId,
  jointLoad: JointLoadResult,
  anthropometry: Anthropometry,
  lang: Lang
): { explanation: string; recommendation: string } {
  const derived = computeDerivedAnthropometry(anthropometry);
  const asymPct = Math.abs(jointLoad.leftPct - jointLoad.rightPct);
  const highQ = derived.qAngleDeg >= 16.5;
  const older = anthropometry.ageYears >= 50;
  const heavyBmi = derived.bmi >= 26.5;

  if (lang === 'ru') {
    const explanations: Record<JointId, string> = {
      ankle: `Осевая и сдвиговая нагрузка через голеностоп в фазе опоры (${jointLoad.compressionKn} кН, момент ${jointLoad.torqueNm} Н·м).`,
      knee: `Сочетанное сгибание и компрессия коленного сустава (${jointLoad.compressionKn} кН) с учётом Q-угла ${derived.qAngleDeg}°.`,
      hip: `Ротационный и разгибательный момент тазобедренного сустава (${jointLoad.torqueNm} Н·м) стабилизирует таз.`,
      lumbar: `Сдвиг и сжатие сегмента L4–L5 (${jointLoad.compressionKn} кН) при передаче усилия между ногами и корпусом.`,
      shoulder: `Динамическая стабилизация головки плечевой кости и манжеты при моменте ${jointLoad.torqueNm} Н·м.`,
      elbow: `Разгибательно-пронационный импульс локтевого сустава (${jointLoad.torqueNm} Н·м) в ударной/тяговой фазе.`,
    };

    const tips: string[] = [];
    if (jointLoad.level === 'high') {
      tips.push('Снизьте интенсивность или объём пиковых повторений на 15–20% до восстановления.');
    } else if (jointLoad.level === 'moderate') {
      tips.push('Рабочая зона нагрузки: контролируйте соосность сустава в пике фазы.');
    } else {
      tips.push('Физиологическая норма: сустав работает в безопасном диапазоне.');
    }

    if (jointId === 'knee' && highQ) {
      tips.push(`Повышенный Q-угол (${derived.qAngleDeg}°) требует укрепления средней ягодичной и медиальной головки квадрицепса против вальгуса.`);
    }
    if (
      jointId === 'shoulder' &&
      (sportId === 'tennis' ||
        sportId === 'padel' ||
        sportId === 'golf' ||
        sportId === 'volleyball' ||
        sportId === 'swimming' ||
        sportId === 'breaststroke')
    ) {
      tips.push('Добавьте упражнения на наружную ротацию и стабилизацию лопатки для защиты надостной мышцы от импинджмента.');
    }
    if (asymPct >= 14) {
      tips.push(`Выраженная асимметрия Л/П (${asymPct}%): добавьте односторонние стабилизационные упражнения.`);
    }
    if (older) {
      tips.push(`Возраст ${anthropometry.ageYears} лет: увеличьте разминку на 8–10 мин и избегайте резких ударных пиков.`);
    } else if (heavyBmi && (jointId === 'knee' || jointId === 'ankle' || jointId === 'lumbar')) {
      tips.push(`ИМТ ${derived.bmi}: мягкая плиометрика и контроль приземления снизят компрессию.`);
    }
    if (sportId === 'weightlifting' && jointId === 'lumbar') {
      tips.push('Удерживайте нейтральный позвоночник и внутрибрюшное давление перед выходом из седа.');
    }

    return {
      explanation: explanations[jointId],
      recommendation: tips.join(' '),
    };
  }

  const explanationsEn: Record<JointId, string> = {
    ankle: `Axial and shear transfer across the talocrural joint (${jointLoad.compressionKn} kN, torque ${jointLoad.torqueNm} N·m).`,
    knee: `Combined tibiofemoral & patellofemoral compression (${jointLoad.compressionKn} kN) modulated by ${derived.qAngleDeg}° Q-angle.`,
    hip: `Tri-planar hip torque (${jointLoad.torqueNm} N·m) stabilizes pelvis and transfers ground impulse.`,
    lumbar: `L4–L5 compressive & shear loading (${jointLoad.compressionKn} kN) coupling lower-body drive to the trunk.`,
    shoulder: `Rotator cuff & glenohumeral dynamic stabilization under ${jointLoad.torqueNm} N·m torque.`,
    elbow: `Valgus/flexion-extension torque transmission (${jointLoad.torqueNm} N·m) during active limb drive.`,
  };

  const tipsEn: string[] = [];
  if (jointLoad.level === 'high') {
    tipsEn.push('Reduce peak intensity or high-impact volume by 15–20% to prevent tissue overload.');
  } else if (jointLoad.level === 'moderate') {
    tipsEn.push('Working load zone: maintain strict joint alignment during peak force.');
  } else {
    tipsEn.push('Physiological safe zone: joint stress remains well within tissue tolerance.');
  }

  if (jointId === 'knee' && highQ) {
    tipsEn.push(`Elevated Q-angle (${derived.qAngleDeg}°) benefits from gluteus medius and VMO anti-valgus training.`);
  }
  if (
    jointId === 'shoulder' &&
    (sportId === 'tennis' ||
      sportId === 'padel' ||
      sportId === 'golf' ||
      sportId === 'volleyball' ||
      sportId === 'swimming' ||
      sportId === 'breaststroke')
  ) {
    tipsEn.push('Integrate scapular upward-rotation and external-rotator cuff conditioning to preserve subacromial clearance.');
  }
  if (asymPct >= 14) {
    tipsEn.push(`Notable L/R asymmetry (${asymPct}%): integrate unilateral balance and eccentric control.`);
  }
  if (older) {
    tipsEn.push(`At age ${anthropometry.ageYears}, extend progressive warm-up and prioritize controlled eccentric tempo.`);
  } else if (heavyBmi && (jointId === 'knee' || jointId === 'ankle' || jointId === 'lumbar')) {
    tipsEn.push(`BMI ${derived.bmi}: emphasize soft landing mechanics to attenuate peak compression.`);
  }
  if (sportId === 'weightlifting' && jointId === 'lumbar') {
    tipsEn.push('Maintain neutral lumbar bracing and intra-abdominal pressure through the bottom transition.');
  }

  return {
    explanation: explanationsEn[jointId],
    recommendation: tipsEn.join(' '),
  };
}

export { SPORT_IDS };
