export type Lang = 'ru' | 'en';
export type Sex = 'male' | 'female';
export type ViewMode = 'whole-body' | 'knee' | 'shoulder';
export type BodyLayerMode = 'skin' | 'ecorche' | 'skeleton';
export type CameraFocusTarget = 'body' | 'shoulders' | 'knees';
export type LoadLevel = 'low' | 'moderate' | 'high';

export const JOINT_IDS = [
  'ankle',
  'knee',
  'hip',
  'lumbar',
  'shoulder',
  'elbow',
] as const;

export type JointId = (typeof JOINT_IDS)[number];
export type JointSide = 'left' | 'right' | 'center';

export const SPORT_IDS = [
  'football',
  'basketball',
  'tennis',
  'padel',
  'golf',
  'running',
  'cycling',
  'swimming',
  'breaststroke',
  'weightlifting',
  'volleyball',
  'rowing',
  'boxing',
] as const;

export type SportId = (typeof SPORT_IDS)[number];

export const KNEE_ACTIVITY_IDS = [
  'walk',
  'squat',
  'run',
  'landing',
  'stairs',
  'lachman',
  'bike',
  'rowing',
] as const;

export type KneeActivityId = (typeof KNEE_ACTIVITY_IDS)[number];

export const KNEE_STRUCTURE_IDS = [
  'femur',
  'tibia',
  'fibula',
  'patella',
  'cartilage',
  'medial_meniscus',
  'lateral_meniscus',
  'acl',
  'pcl',
  'mcl',
  'lcl',
  'patellar_tendon',
  'quad_tendon',
  'quadriceps',
  'hamstrings',
] as const;

export type KneeStructureId = (typeof KNEE_STRUCTURE_IDS)[number];

export const SHOULDER_ACTIVITY_IDS = [
  'abduction',
  'scaption',
  'external_rotation',
  'throwing',
  'overhead_press',
  'swimming_catch',
  'apprehension',
] as const;

export type ShoulderActivityId = (typeof SHOULDER_ACTIVITY_IDS)[number];

export const SHOULDER_STRUCTURE_IDS = [
  'humerus',
  'scapula',
  'glenoid',
  'clavicle',
  'shoulder_cartilage',
  'labrum',
  'supraspinatus',
  'infraspinatus',
  'subscapularis',
  'teres_minor',
  'biceps_tendon',
  'gh_ligaments',
  'cc_ligaments',
  'deltoid',
  'pectoralis',
] as const;

export type ShoulderStructureId = (typeof SHOULDER_STRUCTURE_IDS)[number];

export type AthleteProfileId =
  | 'male_athlete'
  | 'female_athlete'
  | 'tall_athlete'
  | 'masters_athlete';

export type BmiCategory = 'underweight' | 'normal' | 'overweight' | 'obese';

export interface Anthropometry {
  sex: Sex;
  heightCm: number;
  weightKg: number;
  ageYears: number;
}

export interface DerivedAnthropometry {
  sex: Sex;
  ageYears: number;
  bmi: number;
  bmiCategory: BmiCategory;
  qAngleDeg: number;
  femurLengthM: number;
  tibiaLengthM: number;
  leverFactor: number;
  aclFailureN: number;
  maxHrBpm: number;
  bmrKcalDay: number;
  heightScale: number;
  shoulderWidthScale: number;
  pelvisWidthScale: number;
  segmentThicknessScale: number;
  cartilageAgeFactor: number;
  /** 0 (<=36 yrs) -> 1 (>=74 yrs) for realistic hair/brow graying & tissue aging */
  ageGraying: number;
  /** Subtle physiological thoracic kyphosis increase with age (0 .. ~0.19 rad) */
  ageKyphosisRad: number;
  /** Gradual sarcopenia muscle cross-sectional factor (1.0 peak -> 0.84 at 85 yrs) */
  ageMuscleFactor: number;
}

export interface JointLoadResult {
  id: JointId;
  loadPct: number;
  leftPct: number;
  rightPct: number;
  level: LoadLevel;
  leftLevel: LoadLevel;
  rightLevel: LoadLevel;
  torqueNm: number;
  compressionKn: number;
}

export interface MuscleActivation {
  id: string;
  nameRu: string;
  nameEn: string;
  mvcPct: number;
  level: LoadLevel;
}

export interface SportPoseAngles {
  pelvisY: number;
  pelvisZ: number;
  pelvisPitch: number;
  pelvisYaw: number;
  pelvisRoll: number;
  // Separate lumbar + thorax articulation (flexion, axial twist, AND lateral side-bend!)
  spineFlex: number;
  spineTwist: number;
  spineRoll: number;
  thoraxFlex: number;
  thoraxTwist: number;
  thoraxRoll: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  // Dynamic clavicle/scapula elevation & protraction
  leftClavicleElev: number;
  rightClavicleElev: number;
  leftShoulderPitch: number;
  leftShoulderRoll: number;
  leftShoulderYaw: number;
  leftElbowFlex: number;
  leftForearmTwist: number;
  leftWristFlex: number;
  leftWristRadial: number;
  /** 0 = relaxed open hand, 1 = clenched athletic grip/fist */
  leftHandGrip: number;
  rightShoulderPitch: number;
  rightShoulderRoll: number;
  rightShoulderYaw: number;
  rightElbowFlex: number;
  rightForearmTwist: number;
  rightWristFlex: number;
  rightWristRadial: number;
  /** 0 = relaxed open hand, 1 = clenched athletic grip/fist */
  rightHandGrip: number;
  leftHipPitch: number;
  leftHipRoll: number;
  leftHipYaw: number;
  leftKneeFlex: number;
  /** Clinical dorsiflexion (>0 lifts toes UP / leans shin forward; <0 points toes DOWN!) */
  leftAnkleDorsi: number;
  rightHipPitch: number;
  rightHipRoll: number;
  rightHipYaw: number;
  rightKneeFlex: number;
  /** Clinical dorsiflexion (>0 lifts toes UP / leans shin forward; <0 points toes DOWN!) */
  rightAnkleDorsi: number;
  /** True during airborne flight (running flight, jump apex) so ground pin doesn't drag feet down */
  airborneHeight: number;
  propProgress: number;
}

export interface KneeTransferParams {
  activity: KneeActivityId;
  flexionDeg: number;
  loadBw: number;
  impactFactor: number;
  anteriorShearN: number;
  varusValgusDeg: number;
  rotationDeg: number;
}

export interface ShoulderTransferParams {
  activity: ShoulderActivityId;
  elevationDeg: number;
  planeDeg: number;
  axialRotationDeg: number;
  externalLoadKg: number;
  angularVelocityFactor: number;
}

export interface SportFrameMetrics {
  sportId: SportId;
  phase01: number;
  phaseIndex: number;
  intensityPct: number;
  joints: Record<JointId, JointLoadResult>;
  peakJointId: JointId;
  peakLoadPct: number;
  grfN: number;
  grfBw: number;
  powerW: number;
  energyKcalH: number;
  estimatedHrBpm: number;
  muscles: MuscleActivation[];
  pose: SportPoseAngles;
  kneeTransfer: KneeTransferParams;
  shoulderTransfer: ShoulderTransferParams;
}

export interface SportCycleSample {
  phase01: number;
  joints: Record<JointId, number>;
  grfBw: number;
}

export interface KneeStateInput {
  activity: KneeActivityId;
  flexionDeg: number;
  loadBw: number;
  impactFactor: number;
  anteriorShearN: number;
  varusValgusDeg: number;
  rotationDeg: number;
}

export interface LigamentResult {
  id: 'acl' | 'pcl' | 'mcl' | 'lcl';
  strainPct: number;
  forceN: number;
  failureN: number;
  safetyFactor: number;
  loadPct: number;
  level: LoadLevel;
}

export interface KneeStructureMeta {
  id: KneeStructureId;
  latinName: string;
  youngModulusMpa: number;
  category: 'bone' | 'cartilage' | 'meniscus' | 'ligament' | 'tendon' | 'muscle';
}

export interface KneeStructureMetric {
  id: KneeStructureId;
  loadPct: number;
  level: LoadLevel;
  primaryValue: string;
  secondaryValue: string;
}

export interface KneeBiomechanicsResult {
  input: KneeStateInput;
  screwHomeDeg: number;
  femoralRollbackMm: number;
  anteriorTranslationMm: number;
  tibiofemoralForceKn: number;
  patellofemoralForceKn: number;
  medialMeniscusPressureMpa: number;
  lateralMeniscusPressureMpa: number;
  cartilageStressMpa: number;
  patellarTendonForceN: number;
  quadTendonForceN: number;
  quadActivationPct: number;
  hamstringActivationPct: number;
  ligaments: Record<'acl' | 'pcl' | 'mcl' | 'lcl', LigamentResult>;
  structureMetrics: Record<KneeStructureId, KneeStructureMetric>;
  peakLoadPct: number;
}

export interface KneeFlexionSample {
  flexionDeg: number;
  tibiofemoralForceKn: number;
  patellofemoralForceKn: number;
  aclStrainPct: number;
  pclStrainPct: number;
  mclStrainPct: number;
  lclStrainPct: number;
}

// =========================================================================
// CLINICAL SHOULDER 3D TYPES
// =========================================================================

export interface ShoulderStateInput {
  activity: ShoulderActivityId;
  /** Arm elevation angle 0..175 deg */
  elevationDeg: number;
  /** Plane of elevation: 0 deg = coronal abduction, 35 deg = scapular plane (scaption), 90 deg = sagittal flexion */
  planeDeg: number;
  /** Axial humeral rotation: -70 deg internal .. +110 deg external */
  axialRotationDeg: number;
  /** External hand/equipment load in kg (0..25 kg) */
  externalLoadKg: number;
  /** Inertial whip / velocity multiplier (0.5..2.2, high in throwing/tennis/volleyball) */
  angularVelocityFactor: number;
}

export interface ShoulderStructureMeta {
  id: ShoulderStructureId;
  latinName: string;
  youngModulusMpa: number;
  category: 'bone' | 'cartilage' | 'labrum' | 'cuff' | 'tendon' | 'ligament' | 'muscle';
}

export interface ShoulderStructureMetric {
  id: ShoulderStructureId;
  loadPct: number;
  level: LoadLevel;
  primaryValue: string;
  secondaryValue: string;
}

export interface RotatorCuffResult {
  id: 'supraspinatus' | 'infraspinatus' | 'subscapularis' | 'teres_minor';
  forceN: number;
  mvcPct: number;
  safetyFactor: number;
  loadPct: number;
  level: LoadLevel;
}

export interface ShoulderBiomechanicsResult {
  input: ShoulderStateInput;
  /** Glenohumeral contribution (~2/3 of elevation) */
  ghElevationDeg: number;
  /** Scapulothoracic upward rotation (~1/3 of elevation) */
  scapularUpwardRotDeg: number;
  /** Scapular posterior tilt in deep elevation (deg) */
  scapularPosteriorTiltDeg: number;
  /** Clavicular elevation angle (deg) */
  clavicleElevationDeg: number;
  /** Minimum subacromial space clearance in mm (narrows in 60-120 deg painful arc + internal rotation) */
  subacromialSpaceMm: number;
  /** Impingement load % (0..100%) driven by actual clearance distance */
  impingementRiskPct: number;
  impingementLevel: LoadLevel;
  /** Resultant glenohumeral joint reaction force (kN) */
  ghReactionKn: number;
  /** Cuff compressive centering force (N) */
  cuffCompressionN: number;
  /** Superior/anterior destabilizing shear force (N) */
  ghShearN: number;
  /** Long head biceps tendon tension (N) */
  bicepsTendonN: number;
  /** Anterior-inferior GH ligament & labral stress % */
  labrumStressPct: number;
  ghLigamentStrainPct: number;
  deltoidMvcPct: number;
  pectoralisMvcPct: number;
  cuff: Record<'supraspinatus' | 'infraspinatus' | 'subscapularis' | 'teres_minor', RotatorCuffResult>;
  structureMetrics: Record<ShoulderStructureId, ShoulderStructureMetric>;
  peakLoadPct: number;
}

export interface ShoulderElevationSample {
  elevationDeg: number;
  ghReactionKn: number;
  subacromialSpaceMm: number;
  supraspinatusPct: number;
  infraspinatusPct: number;
  subscapularisPct: number;
  deltoidPct: number;
}

export type DemoFormat = '1:1' | '9:16' | '16:9';

export interface DemoFrameState {
  timeSec: number;
  progress01: number;
  actIndex: number;
  actTitle: string;
  actSubtitle: string;
  mode: ViewMode;
  sportId: SportId;
  phase01: number;
  intensityPct: number;
  anthropometry: Anthropometry;
  kneeInput: KneeStateInput;
  shoulderInput: ShoulderStateInput;
  xray: boolean;
  exploded: boolean;
  cameraAzimuthRad: number;
  cameraPolarRad: number;
  cameraZoom: number;
}
