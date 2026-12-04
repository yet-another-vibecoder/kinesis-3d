import { computeDerivedAnthropometry } from './anthropometry.ts';
import { clampLoadPct, getLoadLevel } from './loadScale.ts';
import {
  JOINT_IDS,
  SPORT_IDS,
  type Anthropometry,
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
    naturalHz: 1.05,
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
      { id: 'calves', nameRu: 'Икроножные / Ахилл', nameEn: 'Calves / Achilles', baseMvc: 82, phaseShift: 0.22 },
      { id: 'quads', nameRu: 'Квадрицепс', nameEn: 'Quadriceps', baseMvc: 74, phaseShift: 0.14 },
      { id: 'hamstrings', nameRu: 'Задняя группа бедра', nameEn: 'Hamstrings', baseMvc: 76, phaseShift: 0.66 },
      { id: 'glutes', nameRu: 'Средняя и большая ягодичные', nameEn: 'Gluteus Medius & Max', baseMvc: 70, phaseShift: 0.18 },
    ],
  },
  cycling: {
    id: 'cycling',
    kneeActivity: 'bike',
    shoulderActivity: 'scaption',
    naturalHz: 1.15,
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
    shoulderActivity: 'overhead_press',
    naturalHz: 0.42,
    basePowerW: 760,
    baseMet: 8.6,
    baseGrfBw: 2.85,
    impactSensitivity: 1.35,
    anteriorShearBaseN: 95,
    varusValgusAmpDeg: 3.6,
    rotationAmpDeg: 4.5,
    shoulderLoadKg: 16.0,
    shoulderVelocity: 0.9,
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
      { id: 'quads', nameRu: 'Квадрицепс (амортизация)', nameEn: 'Quadriceps (Landing)', baseMvc: 89, phaseShift: 0.80 },
      { id: 'calves', nameRu: 'Икроножные (выпрыгивание)', nameEn: 'Calves (Takeoff)', baseMvc: 86, phaseShift: 0.24 },
      { id: 'deltoids', nameRu: 'Дельтовидная (удар)', nameEn: 'Deltoid (Spike)', baseMvc: 88, phaseShift: 0.54 },
      { id: 'core', nameRu: 'Прямая и косые мышцы', nameEn: 'Abdominals & Obliques', baseMvc: 74, phaseShift: 0.50 },
    ],
  },
  rowing: {
    id: 'rowing',
    kneeActivity: 'rowing',
    shoulderActivity: 'external_rotation',
    naturalHz: 0.55,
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
      { id: 'quads', nameRu: 'Квадрицепс (толчок)', nameEn: 'Quadriceps (Drive)', baseMvc: 84, phaseShift: 0.28 },
      { id: 'erectors', nameRu: 'Разгибатели спины', nameEn: 'Lumbar Erectors', baseMvc: 82, phaseShift: 0.42 },
      { id: 'lats', nameRu: 'Широчайшие и ромбовидные', nameEn: 'Lats & Rhomboids', baseMvc: 80, phaseShift: 0.54 },
      { id: 'biceps', nameRu: 'Бицепсы и предплечья', nameEn: 'Biceps & Forearms', baseMvc: 70, phaseShift: 0.58 },
    ],
  },
  boxing: {
    id: 'boxing',
    kneeActivity: 'run',
    shoulderActivity: 'scaption',
    naturalHz: 0.85,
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
      rightShoulderPitch: 26, rightShoulderRoll: -24, rightElbowFlex: 72, rightHandGrip: 0.45,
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
      rightShoulderPitch: -96, rightShoulderRoll: 55, rightShoulderYaw: 19, rightElbowFlex: 125, rightForearmTwist: -18, rightWristFlex: 12, rightWristRadial: 4, rightHandGrip: 1.0,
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
      rightShoulderPitch: -86, rightShoulderRoll: 34, rightShoulderYaw: 12, rightElbowFlex: 86, rightForearmTwist: -14, rightWristFlex: 6, rightWristRadial: 6, rightHandGrip: 1.0,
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
    // 0.00: Streamlined horizontal glide (arms straight ahead, legs straight & squeezed together, toes pointed!)
    t: 0.0,
    v: {
      pelvisY: 0.90, pelvisPitch: 88, spineFlex: 0, thoraxFlex: 0, headPitch: -10,
      leftClavicleElev: 18, rightClavicleElev: 18,
      leftShoulderPitch: -176, leftShoulderRoll: 6, leftShoulderYaw: -8, leftElbowFlex: 8, leftHandGrip: 0.14,
      rightShoulderPitch: -176, rightShoulderRoll: -6, rightShoulderYaw: 8, rightElbowFlex: 8, rightHandGrip: 0.14,
      leftHipPitch: 6, leftHipRoll: 2, leftKneeFlex: 8, leftAnkleDorsi: -42,
      rightHipPitch: 6, rightHipRoll: -2, rightKneeFlex: 8, rightAnkleDorsi: -42,
    },
  },
  {
    // 0.24: Wide Symmetric Outsweep & High-Elbow Catch! Upper chest begins rising for breath!
    t: 0.24,
    v: {
      pelvisY: 0.91, pelvisPitch: 82, spineFlex: -6, thoraxFlex: -8, headPitch: -22,
      leftClavicleElev: 12, rightClavicleElev: 12,
      leftShoulderPitch: -134, leftShoulderRoll: 48, leftShoulderYaw: -112, leftElbowFlex: 42, leftHandGrip: 0.16,
      rightShoulderPitch: -134, rightShoulderRoll: -48, rightShoulderYaw: 112, rightElbowFlex: 42, rightHandGrip: 0.16,
      leftHipPitch: 4, leftHipRoll: 3, leftKneeFlex: 14, leftAnkleDorsi: -36,
      rightHipPitch: 4, rightHipRoll: -3, rightKneeFlex: 14, rightAnkleDorsi: -36,
    },
  },
  {
    // 0.42: Powerful Insweep Under Chest + Breath Lift! Elbows bent 94 deg, hands sweep together under chin!
    t: 0.42,
    v: {
      pelvisY: 0.94, pelvisPitch: 74, spineFlex: -10, thoraxFlex: -14, headPitch: -28,
      leftClavicleElev: 4, rightClavicleElev: 4,
      leftShoulderPitch: -74, leftShoulderRoll: 18, leftShoulderYaw: -88, leftElbowFlex: 94, leftHandGrip: 0.16,
      rightShoulderPitch: -74, rightShoulderRoll: -18, rightShoulderYaw: 88, rightElbowFlex: 94, rightHandGrip: 0.16,
      leftHipPitch: -28, leftHipRoll: 14, leftHipYaw: -10, leftKneeFlex: 86, leftAnkleDorsi: -6,
      rightHipPitch: -28, rightHipRoll: -14, rightHipYaw: 10, rightKneeFlex: 86, rightAnkleDorsi: -6,
    },
  },
  {
    // 0.58: Forward Arm Shoot + Frog Kick Catch! Knees abducted, feet everted & dorsiflexed +18 deg ready to whip!
    t: 0.58,
    v: {
      pelvisY: 0.91, pelvisPitch: 84, spineFlex: -2, thoraxFlex: -2, headPitch: -12,
      leftClavicleElev: 14, rightClavicleElev: 14,
      leftShoulderPitch: -146, leftShoulderRoll: 10, leftShoulderYaw: -64, leftElbowFlex: 36, leftHandGrip: 0.14,
      rightShoulderPitch: -146, rightShoulderRoll: -10, rightShoulderYaw: 64, rightElbowFlex: 36, rightHandGrip: 0.14,
      leftHipPitch: -42, leftHipRoll: 24, leftHipYaw: -18, leftKneeFlex: 112, leftAnkleDorsi: 18,
      rightHipPitch: -42, rightHipRoll: -24, rightHipYaw: 18, rightKneeFlex: 112, rightAnkleDorsi: 18,
    },
  },
  {
    // 0.76: Explosive Whip-Kick Snap & Streamlined Acceleration! Arms locked forward, legs whip straight together!
    t: 0.76,
    v: {
      pelvisY: 0.90, pelvisPitch: 88, spineFlex: 0, thoraxFlex: 0, headPitch: -10,
      leftClavicleElev: 18, rightClavicleElev: 18,
      leftShoulderPitch: -176, leftShoulderRoll: 6, leftShoulderYaw: -8, leftElbowFlex: 8, leftHandGrip: 0.14,
      rightShoulderPitch: -176, rightShoulderRoll: -6, rightShoulderYaw: 8, rightElbowFlex: 8, rightHandGrip: 0.14,
      leftHipPitch: 4, leftHipRoll: 4, leftHipYaw: 0, leftKneeFlex: 12, leftAnkleDorsi: -40,
      rightHipPitch: 4, rightHipRoll: -4, rightHipYaw: 0, rightKneeFlex: 12, rightAnkleDorsi: -40,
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
    // 0.00: Springy orthodox guard (chin tucked, eyes locked on opponent, BOTH fists tight by cheeks!)
    t: 0.0,
    v: {
      pelvisY: 0.88, pelvisPitch: 8, pelvisYaw: -34, pelvisRoll: -2,
      spineFlex: 8, spineTwist: -6, spineRoll: -2, thoraxFlex: 8, thoraxTwist: -10, thoraxRoll: -2,
      headYaw: 44, headPitch: 10, headRoll: 4,
      leftClavicleElev: 8, rightClavicleElev: 8,
      leftHipPitch: -26, leftHipRoll: 6, leftKneeFlex: 32, leftAnkleDorsi: 10,
      rightHipPitch: 10, rightHipRoll: -8, rightKneeFlex: 26, rightAnkleDorsi: -6,
      leftShoulderPitch: -54, leftShoulderRoll: 8, leftShoulderYaw: -22, leftElbowFlex: 124, leftHandGrip: 1.0,
      rightShoulderPitch: -48, rightShoulderRoll: -8, rightShoulderYaw: 22, rightElbowFlex: 126, rightHandGrip: 1.0,
    },
  },
  {
    // 0.18: SNAPPY LEFT JAB! Lead arm snaps straight forward with forearm pronation +82 deg, right glued to jaw!
    t: 0.18,
    v: {
      pelvisY: 0.89, pelvisPitch: 10, pelvisYaw: -42, pelvisRoll: -4,
      spineFlex: 8, spineTwist: -8, spineRoll: -3, thoraxFlex: 7, thoraxTwist: -14, thoraxRoll: -3,
      headYaw: 54, headPitch: 10, headRoll: 5,
      leftClavicleElev: 14, rightClavicleElev: 10,
      leftHipPitch: -32, leftHipRoll: 6, leftKneeFlex: 36, leftAnkleDorsi: 12,
      rightHipPitch: 14, rightHipRoll: -8, rightKneeFlex: 24, rightAnkleDorsi: -10,
      leftShoulderPitch: -88, leftShoulderRoll: 6, leftShoulderYaw: 48, leftElbowFlex: 10, leftForearmTwist: 82, leftHandGrip: 1.0,
      rightShoulderPitch: -52, rightShoulderRoll: -8, rightShoulderYaw: 24, rightElbowFlex: 130, rightHandGrip: 1.0,
    },
  },
  {
    // 0.32: Jab retracts while rear hip loads & head slips slightly right
    t: 0.32,
    v: {
      pelvisY: 0.85, pelvisPitch: 11, pelvisYaw: -38, pelvisRoll: -4,
      spineFlex: 10, spineTwist: -10, spineRoll: -4, thoraxFlex: 8, thoraxTwist: -12, thoraxRoll: -4,
      headYaw: 48, headPitch: 12, headRoll: 6,
      leftClavicleElev: 8, rightClavicleElev: 10,
      leftHipPitch: -32, leftHipRoll: 6, leftKneeFlex: 40, leftAnkleDorsi: 12,
      rightHipPitch: 12, rightHipRoll: -8, rightKneeFlex: 34, rightAnkleDorsi: -12,
      leftShoulderPitch: -56, leftShoulderRoll: 8, leftShoulderYaw: -22, leftElbowFlex: 126, leftHandGrip: 1.0,
      rightShoulderPitch: -46, rightShoulderRoll: -10, rightShoulderYaw: 20, rightElbowFlex: 128, rightHandGrip: 1.0,
    },
  },
  {
    // 0.48: EXPLOSIVE RIGHT POWER CROSS! Rear heel pivots, hips+chest fire, head slips left, forearm pronates -86 deg!
    t: 0.48,
    v: {
      pelvisY: 0.89, pelvisPitch: 12, pelvisYaw: 18, pelvisRoll: 4,
      spineFlex: 8, spineTwist: 10, spineRoll: 5, thoraxFlex: 6, thoraxTwist: 16, thoraxRoll: 5,
      headYaw: -38, headPitch: 10, headRoll: -8,
      leftClavicleElev: 6, rightClavicleElev: 18,
      leftHipPitch: -24, leftHipRoll: 4, leftKneeFlex: 26, leftAnkleDorsi: 8,
      rightHipPitch: -4, rightHipRoll: -4, rightHipYaw: 24, rightKneeFlex: 34, rightAnkleDorsi: -26,
      leftShoulderPitch: -56, leftShoulderRoll: 8, leftShoulderYaw: -24, leftElbowFlex: 130, leftHandGrip: 1.0,
      rightShoulderPitch: -90, rightShoulderRoll: -6, rightShoulderYaw: -38, rightElbowFlex: 8, rightForearmTwist: -86, rightWristFlex: 4, rightHandGrip: 1.0,
    },
  },
  {
    // 0.68: Defensive snap-back & athletic head bob off centerline
    t: 0.68,
    v: {
      pelvisY: 0.84, pelvisPitch: 14, pelvisYaw: -18, pelvisRoll: 3,
      spineFlex: 12, spineTwist: -2, spineRoll: 4, thoraxFlex: 10, thoraxTwist: -4, thoraxRoll: 4,
      headYaw: 22, headPitch: 12, headRoll: -6,
      leftClavicleElev: 10, rightClavicleElev: 10,
      leftHipPitch: -34, leftHipRoll: 6, leftKneeFlex: 44, leftAnkleDorsi: 14,
      rightHipPitch: 4, rightHipRoll: -6, rightKneeFlex: 38, rightAnkleDorsi: -6,
      leftShoulderPitch: -58, leftShoulderRoll: 8, leftShoulderYaw: -24, leftElbowFlex: 128, leftHandGrip: 1.0,
      rightShoulderPitch: -54, rightShoulderRoll: -8, rightShoulderYaw: 24, rightElbowFlex: 126, rightHandGrip: 1.0,
    },
  },
  {
    // 0.84: Rhythmic bounce resetting into high guard
    t: 0.84,
    v: {
      pelvisY: 0.89, pelvisPitch: 9, pelvisYaw: -30, pelvisRoll: -1,
      spineFlex: 8, spineTwist: -5, spineRoll: -1, thoraxFlex: 8, thoraxTwist: -8, thoraxRoll: -1,
      headYaw: 38, headPitch: 10, headRoll: 2,
      leftClavicleElev: 8, rightClavicleElev: 8,
      leftHipPitch: -26, leftHipRoll: 6, leftKneeFlex: 30, leftAnkleDorsi: 9,
      rightHipPitch: 10, rightHipRoll: -8, rightKneeFlex: 26, rightAnkleDorsi: -6,
      leftShoulderPitch: -54, leftShoulderRoll: 8, leftShoulderYaw: -22, leftElbowFlex: 124, leftHandGrip: 1.0,
      rightShoulderPitch: -48, rightShoulderRoll: -8, rightShoulderYaw: 22, rightElbowFlex: 126, rightHandGrip: 1.0,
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
  rawPhase: number
): SportPoseAngles {
  const p = wrap01(rawPhase);
  const th = p * TAU;

  switch (sportId) {
    case 'football':
      return sampleCyclicKeyframes(FOOTBALL_KEYS, p);
    case 'basketball':
      return sampleCyclicKeyframes(BASKETBALL_KEYS, p);
    case 'tennis':
      return sampleCyclicKeyframes(TENNIS_KEYS, p);
    case 'padel':
      return sampleCyclicKeyframes(PADEL_KEYS, p);
    case 'golf':
      return sampleCyclicKeyframes(GOLF_KEYS, p);
    case 'breaststroke':
      return sampleCyclicKeyframes(BREASTSTROKE_KEYS, p);
    case 'running':
      return sampleCyclicKeyframes(RUNNING_KEYS, p);
    case 'weightlifting':
      return sampleCyclicKeyframes(WEIGHTLIFTING_KEYS, p);
    case 'volleyball':
      return sampleCyclicKeyframes(VOLLEYBALL_KEYS, p);
    case 'rowing':
      return sampleCyclicKeyframes(ROWING_KEYS, p);
    case 'boxing':
      return sampleCyclicKeyframes(BOXING_KEYS, p);
    case 'cycling': {
      // Calibrated road-bike pedaling kinematics (34-deg BDC knee flex -> 33..113 deg physiological sweep,
      // matched directly by the 4-point analytical 3D IK in wholeBodyModel.ts!)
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
      // Olympic Front Crawl (Freestyle) with gimbal-free 'XZY' shoulder articulation in wholeBodyModel.ts!
      // Entry (-180 deg) -> High-elbow underwater pull (-90 deg with -75 deg internal humerus rotation)
      // -> Hip push exit (0 deg) -> Relaxed high-elbow over-water recovery (+90 deg) -> Entry (+180 deg).
      const lStroke = th;
      const rStroke = th + Math.PI;

      const lArmPitch = -Math.PI + lStroke;
      const rArmPitch = -Math.PI + rStroke;

      const lPull = Math.max(0, Math.sin(lStroke));
      const lRec = Math.max(0, -Math.sin(lStroke));
      const rPull = Math.max(0, Math.sin(rStroke));
      const rRec = Math.max(0, -Math.sin(rStroke));

      // Smooth high-elbow underwater EVF pull (72 deg) + relaxed high-elbow over-water recovery (54 deg!)
      const lElbow = (10 + 62 * Math.pow(lPull, 0.85) + 44 * Math.pow(lRec, 0.85)) * DEG;
      const rElbow = (10 + 62 * Math.pow(rPull, 0.85) + 44 * Math.pow(rRec, 0.85)) * DEG;

      // Clean compact lane clearance & high recovery elbow (gimbal-free in 'XZY' order!)
      const lRoll = (8 + 16 * lPull + 28 * lRec) * DEG;
      const rRoll = -(8 + 16 * rPull + 28 * rRec) * DEG;

      // Vector-verified humerus axial rotation in 'XZY':
      // - Underwater pull: -92 deg sweeps forearm medially & backward under chest (EVF catch!)
      // - Over-water recovery: +76 deg lifts elbow cleanly while forearm glides relaxed just above the water surface!
      const lYaw = (-92 * lPull + 76 * Math.pow(lRec, 0.85)) * DEG;
      const rYaw = (92 * rPull - 76 * Math.pow(rRec, 0.85)) * DEG;

      // Smooth 30-deg longitudinal body roll clearing recovering shoulder cleanly above water; head face-down except on side breath!
      const bodyRollDeg = 30 * Math.sin(th);
      const breathPulse = pulse(p, 0.28, 0.14);
      const headYawDeg = -bodyRollDeg * 0.78 + 52 * breathPulse;

      return {
        ...NEUTRAL_POSE_DEG,
        pelvisY: 0.90 + 0.02 * Math.sin(th * 2),
        pelvisZ: 0,
        pelvisPitch: 87 * DEG,
        pelvisYaw: 0,
        pelvisRoll: bodyRollDeg * DEG,
        spineFlex: 1 * DEG,
        spineTwist: 5 * Math.sin(th) * DEG,
        spineRoll: 0,
        thoraxFlex: 1 * DEG,
        thoraxTwist: 7 * Math.sin(th) * DEG,
        thoraxRoll: 0,
        headYaw: headYawDeg * DEG,
        headPitch: (-12 - 6 * breathPulse) * DEG,
        headRoll: (-bodyRollDeg * 0.32) * DEG,
        leftClavicleElev: (16 * Math.max(0, Math.cos(lStroke))) * DEG,
        rightClavicleElev: (16 * Math.max(0, Math.cos(rStroke))) * DEG,
        leftShoulderPitch: lArmPitch,
        leftShoulderRoll: lRoll,
        leftShoulderYaw: lYaw,
        leftElbowFlex: lElbow,
        leftForearmTwist: 0,
        leftWristFlex: (8 * lPull - 6 * lRec) * DEG,
        leftWristRadial: 0,
        leftHandGrip: 0.14,
        rightShoulderPitch: rArmPitch,
        rightShoulderRoll: rRoll,
        rightShoulderYaw: rYaw,
        rightElbowFlex: rElbow,
        rightForearmTwist: 0,
        rightWristFlex: (8 * rPull - 6 * rRec) * DEG,
        rightWristRadial: 0,
        rightHandGrip: 0.14,
        // Sleek Olympic 6-beat flutter kick: straight sleek up-beat, subtle 18-deg whip on down-beat, pointed plantarflexed toes!
        leftHipPitch: (4 + 10 * Math.sin(th * 3)) * DEG,
        leftHipRoll: 2 * DEG,
        leftHipYaw: 0,
        leftKneeFlex: (7 + 11 * Math.max(0, -Math.sin(th * 3 - 0.35))) * DEG,
        leftAnkleDorsi: (-38 + 5 * Math.sin(th * 3 - 0.5)) * DEG,
        rightHipPitch: (4 - 10 * Math.sin(th * 3)) * DEG,
        rightHipRoll: -2 * DEG,
        rightHipYaw: 0,
        rightKneeFlex: (7 + 11 * Math.max(0, Math.sin(th * 3 - 0.35))) * DEG,
        rightAnkleDorsi: (-38 - 5 * Math.sin(th * 3 - 0.5)) * DEG,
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
  const pose = evaluateSportPose(sportId, p);

  const weightScale = rawAnthropometry.weightKg / 75;
  const torqueScale = weightScale * derived.leverFactor;
  const qStressBoost = 1 + Math.max(0, derived.qAngleDeg - 13.5) * 0.022;
  const aclSusceptibility = 2160 / Math.max(950, derived.aclFailureN);
  const kneeBioFactor = qStressBoost + (aclSusceptibility - 1) * 0.38;

  const th = p * TAU;
  const s1 = Math.sin(th);
  const phaseIndex = Math.min(3, Math.floor(p * 4));

  let ankleL = 25, ankleR = 25;
  let kneeL = 30, kneeR = 30;
  let hipL = 28, hipR = 28;
  let lumbar = 30;
  let shoulderL = 20, shoulderR = 20;
  let elbowL = 18, elbowR = 18;
  let grfFactor = 1.0;

  switch (sportId) {
    case 'football': {
      const plant = pulse(p, 0.45, 0.22);
      const kick = pulse(p, 0.50, 0.15);
      ankleL = 42 + 38 * plant;
      ankleR = 30 + 44 * kick;
      kneeL = 44 + 42 * plant;
      kneeR = 32 + 48 * kick;
      hipL = 38 + 34 * plant;
      hipR = 40 + 46 * kick;
      lumbar = 34 + 34 * Math.max(plant, kick);
      shoulderL = 24 + 26 * kick;
      shoulderR = 20 + 20 * kick;
      elbowL = 18 + 14 * kick;
      elbowR = 16 + 14 * kick;
      grfFactor = 0.72 + 0.52 * plant;
      break;
    }
    case 'basketball': {
      const takeoff = pulse(p, 0.22, 0.14);
      const release = pulse(p, 0.48, 0.16);
      const landing = pulse(p, 0.78, 0.14);
      const legPeak = Math.max(takeoff * 0.88, landing);
      ankleL = 32 + 56 * legPeak;
      ankleR = 30 + 58 * legPeak;
      kneeL = 34 + 56 * legPeak;
      kneeR = 36 + 60 * legPeak;
      hipL = 32 + 48 * legPeak;
      hipR = 32 + 48 * legPeak;
      lumbar = 30 + 42 * legPeak;
      shoulderL = 28 + 32 * release;
      shoulderR = 34 + 48 * release;
      elbowL = 22 + 24 * release;
      elbowR = 26 + 44 * release;
      grfFactor = landing > 0.25 ? 0.85 + 0.65 * landing : 0.45 + 0.6 * takeoff;
      break;
    }
    case 'tennis': {
      const coil = pulse(p, 0.28, 0.18);
      const strike = pulse(p, 0.54, 0.14);
      ankleL = 36 + 34 * coil;
      ankleR = 34 + 32 * strike;
      kneeL = 40 + 36 * coil;
      kneeR = 38 + 34 * strike;
      hipL = 34 + 34 * coil;
      hipR = 36 + 38 * strike;
      lumbar = 42 + 38 * Math.max(coil, strike);
      shoulderL = 22 + 18 * coil;
      shoulderR = 40 + 52 * strike;
      elbowL = 18 + 14 * coil;
      elbowR = 36 + 50 * strike;
      grfFactor = 0.68 + 0.44 * Math.max(coil, strike);
      break;
    }
    case 'padel': {
      const prep = pulse(p, 0.26, 0.18);
      const drive = pulse(p, 0.54, 0.14);
      ankleL = 36 + 32 * drive;
      ankleR = 34 + 30 * prep;
      kneeL = 42 + 36 * drive;
      kneeR = 40 + 34 * prep;
      hipL = 34 + 32 * drive;
      hipR = 34 + 32 * prep;
      lumbar = 38 + 34 * Math.max(prep, drive);
      shoulderL = 20 + 16 * prep;
      shoulderR = 38 + 46 * drive;
      elbowL = 18 + 12 * prep;
      elbowR = 38 + 48 * drive;
      grfFactor = 0.66 + 0.42 * Math.max(prep, drive);
      break;
    }
    case 'golf': {
      const coil = pulse(p, 0.26, 0.18);
      const impact = pulse(p, 0.54, 0.15);
      ankleL = 32 + 38 * impact;
      ankleR = 30 + 28 * coil;
      kneeL = 34 + 44 * impact;
      kneeR = 30 + 32 * coil;
      hipL = 36 + 44 * impact;
      hipR = 34 + 38 * Math.max(coil, impact * 0.8);
      lumbar = 44 + 44 * Math.max(coil * 0.85, impact);
      shoulderL = 32 + 42 * Math.max(coil, impact);
      shoulderR = 28 + 38 * impact;
      elbowL = 24 + 34 * impact;
      elbowR = 26 + 38 * impact;
      grfFactor = 0.65 + 0.45 * Math.max(coil * 0.7, impact);
      break;
    }
    case 'breaststroke': {
      const pull = pulse(p, 0.36, 0.16);
      const kick = pulse(p, 0.64, 0.14);
      ankleL = 26 + 38 * kick;
      ankleR = 26 + 38 * kick;
      kneeL = 28 + 52 * kick;
      kneeR = 28 + 52 * kick;
      hipL = 30 + 42 * kick;
      hipR = 30 + 42 * kick;
      lumbar = 32 + 30 * Math.max(pull, kick * 0.8);
      shoulderL = 32 + 46 * pull;
      shoulderR = 32 + 46 * pull;
      elbowL = 26 + 36 * pull;
      elbowR = 26 + 36 * pull;
      grfFactor = 0.60 + 0.40 * Math.max(pull, kick);
      break;
    }
    case 'running': {
      const lStance = pulse(p, 0.08, 0.16);
      const rStance = pulse(p, 0.58, 0.16);
      ankleL = 34 + 50 * lStance;
      ankleR = 34 + 50 * rStance;
      kneeL = 32 + 50 * lStance;
      kneeR = 32 + 50 * rStance;
      hipL = 30 + 42 * lStance;
      hipR = 30 + 42 * rStance;
      lumbar = 32 + 22 * Math.max(lStance, rStance);
      shoulderL = 20 + 18 * rStance;
      shoulderR = 20 + 18 * lStance;
      elbowL = 18 + 12 * rStance;
      elbowR = 18 + 12 * lStance;
      grfFactor = 0.55 + 0.58 * Math.max(lStance, rStance);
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
      lumbar = 44 + 14 * Math.abs(s1);
      shoulderL = 26 + 8 * lDrive;
      shoulderR = 26 + 8 * rDrive;
      elbowL = 24;
      elbowR = 24;
      grfFactor = 0.78 + 0.25 * Math.max(lDrive, rDrive);
      break;
    }
    case 'swimming': {
      const lCatch = Math.max(0, Math.sin(th));
      const rCatch = Math.max(0, -Math.sin(th));
      ankleL = 22 + 16 * Math.abs(Math.sin(th * 2));
      ankleR = 22 + 16 * Math.abs(Math.cos(th * 2));
      kneeL = 20 + 18 * lCatch;
      kneeR = 20 + 18 * rCatch;
      hipL = 28 + 20 * lCatch;
      hipR = 28 + 20 * rCatch;
      lumbar = 32 + 18 * Math.abs(s1);
      shoulderL = 34 + 48 * lCatch;
      shoulderR = 34 + 48 * rCatch;
      elbowL = 28 + 34 * lCatch;
      elbowR = 28 + 34 * rCatch;
      grfFactor = 0.65 + 0.35 * Math.max(lCatch, rCatch);
      break;
    }
    case 'weightlifting': {
      const depth = pulse(p, 0.50, 0.24);
      ankleL = 38 + 38 * depth;
      ankleR = 38 + 38 * depth;
      kneeL = 42 + 52 * depth;
      kneeR = 42 + 52 * depth;
      hipL = 40 + 50 * depth;
      hipR = 40 + 50 * depth;
      lumbar = 46 + 46 * depth;
      shoulderL = 34 + 34 * depth;
      shoulderR = 34 + 34 * depth;
      elbowL = 26 + 22 * depth;
      elbowR = 26 + 22 * depth;
      grfFactor = 0.72 + 0.48 * depth;
      break;
    }
    case 'volleyball': {
      const jump = pulse(p, 0.14, 0.14);
      const spike = pulse(p, 0.54, 0.14);
      const land = pulse(p, 0.82, 0.14);
      const legPeak = Math.max(jump * 0.86, land);
      ankleL = 34 + 54 * legPeak;
      ankleR = 34 + 56 * legPeak;
      kneeL = 36 + 56 * legPeak;
      kneeR = 38 + 60 * legPeak;
      hipL = 34 + 48 * legPeak;
      hipR = 34 + 48 * legPeak;
      lumbar = 34 + 44 * Math.max(legPeak, spike);
      shoulderL = 24 + 24 * spike;
      shoulderR = 36 + 56 * spike;
      elbowL = 20 + 14 * spike;
      elbowR = 30 + 48 * spike;
      grfFactor = land > 0.25 ? 0.85 + 0.68 * land : 0.45 + 0.62 * jump;
      break;
    }
    case 'rowing': {
      const drive = pulse(p, 0.28, 0.20);
      const finish = pulse(p, 0.54, 0.18);
      ankleL = 28 + 34 * drive;
      ankleR = 28 + 34 * drive;
      kneeL = 30 + 48 * drive;
      kneeR = 30 + 48 * drive;
      hipL = 34 + 46 * Math.max(drive, finish * 0.8);
      hipR = 34 + 46 * Math.max(drive, finish * 0.8);
      lumbar = 40 + 44 * Math.max(drive, finish);
      shoulderL = 28 + 42 * finish;
      shoulderR = 28 + 42 * finish;
      elbowL = 24 + 44 * finish;
      elbowR = 24 + 44 * finish;
      grfFactor = 0.62 + 0.48 * drive;
      break;
    }
    case 'boxing': {
      const cross = pulse(p, 0.48, 0.18);
      ankleL = 34 + 26 * cross;
      ankleR = 32 + 38 * cross;
      kneeL = 34 + 28 * cross;
      kneeR = 32 + 36 * cross;
      hipL = 32 + 30 * cross;
      hipR = 36 + 44 * cross;
      lumbar = 38 + 40 * cross;
      shoulderL = 28 + 14 * cross;
      shoulderR = 36 + 54 * cross;
      elbowL = 24 + 12 * cross;
      elbowR = 30 + 52 * cross;
      grfFactor = 0.72 + 0.42 * cross;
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

  // Ground Reaction Force drops physically to 0 N during true airborne flight phases (jump / sprint flight)!
  const airborneAttenuation =
    pose.airborneHeight >= 0.04
      ? 0
      : pose.airborneHeight > 0
        ? Math.max(0, 1 - pose.airborneHeight / 0.04)
        : 1;
  const grfBw = Number(
    (cfg.baseGrfBw * grfFactor * iFactor * airborneAttenuation).toFixed(2)
  );
  const grfN = Math.round(grfBw * rawAnthropometry.weightKg * 9.81);
  const powerW = Math.round(cfg.basePowerW * iFactor * weightScale);
  const energyKcalH = Math.round(
    cfg.baseMet * rawAnthropometry.weightKg * 1.05 * iFactor
  );
  const hrRatio = clampLoadPct(42 + 44 * iFactor) / 100;
  const estimatedHrBpm = Math.round(62 + (derived.maxHrBpm - 62) * hrRatio);

  const muscles: MuscleActivation[] = cfg.muscles.map((m) => {
    const wave = 0.72 + 0.28 * pulse(p, m.phaseShift, 0.24);
    const mvcPct = Math.round(clampLoadPct(m.baseMvc * wave * iFactor));
    return {
      id: m.id,
      nameRu: m.nameRu,
      nameEn: m.nameEn,
      mvcPct,
      level: getLoadLevel(mvcPct),
    };
  });

  // Continuous Right-Knee clinical transfer parameters (smooth floats, zero mid-cycle L/R teleport!)
  const domKneeRad = pose.rightKneeFlex;
  const kneeDeg = Math.max(5, Math.min(138, domKneeRad / DEG));
  const rightKneeLoadFrac = joints.knee.rightPct / 100;
  const loadBw = Math.max(
    0.4,
    Math.min(4.0, grfBw * (0.72 + 0.38 * rightKneeLoadFrac))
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

  // Continuous Right-Shoulder clinical transfer parameters derived from exact 3D thorax-space humerus vector
  // including rightClavicleElev (Rz(-rightClavicleElev) * Ry(yaw) * Rx(pitch) * Rz(roll) * (0, -1, 0))!
  const cp = Math.cos(pose.rightShoulderPitch);
  const sp = Math.sin(pose.rightShoulderPitch);
  const cr = Math.cos(pose.rightShoulderRoll);
  const sr = Math.sin(pose.rightShoulderRoll);
  const cy = Math.cos(pose.rightShoulderYaw);
  const sy = Math.sin(pose.rightShoulderYaw);
  const cc = Math.cos(-pose.rightClavicleElev);
  const sc = Math.sin(-pose.rightClavicleElev);
  // First: Ry(yaw) * Rx(pitch) * Rz(roll) * (0, -1, 0)
  const x2 = sr;
  const y2 = -cr * cp;
  const z2 = -cr * sp;
  const x3 = x2 * cy + z2 * sy;
  const y3 = y2;
  const z3 = -x2 * sy + z2 * cy;
  // Then: parent rightClavPivot rotation Rz(-rightClavicleElev)
  const hx = x3 * cc - y3 * sc;
  const hy = x3 * sc + y3 * cc;
  const hz = z3;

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
  const shAxialDeg = Math.max(
    -68,
    Math.min(108, -(pose.rightShoulderYaw / DEG))
  );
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
