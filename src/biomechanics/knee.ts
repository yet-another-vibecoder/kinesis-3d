import { computeDerivedAnthropometry } from './anthropometry.ts';
import { clampLoadPct, getLoadLevel } from './loadScale.ts';
import {
  KNEE_ACTIVITY_IDS,
  KNEE_STRUCTURE_IDS,
  type Anthropometry,
  type KneeActivityId,
  type KneeBiomechanicsResult,
  type KneeFlexionSample,
  type KneeStateInput,
  type KneeStructureId,
  type KneeStructureMeta,
  type KneeStructureMetric,
  type LigamentResult,
} from './types.ts';

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export const KNEE_STRUCTURES_META: Record<KneeStructureId, KneeStructureMeta> = {
  femur: {
    id: 'femur',
    latinName: 'Os femoris',
    youngModulusMpa: 17200,
    category: 'bone',
  },
  tibia: {
    id: 'tibia',
    latinName: 'Tibia',
    youngModulusMpa: 16800,
    category: 'bone',
  },
  fibula: {
    id: 'fibula',
    latinName: 'Fibula',
    youngModulusMpa: 16200,
    category: 'bone',
  },
  patella: {
    id: 'patella',
    latinName: 'Patella',
    youngModulusMpa: 14100,
    category: 'bone',
  },
  cartilage: {
    id: 'cartilage',
    latinName: 'Cartilago articularis',
    youngModulusMpa: 12,
    category: 'cartilage',
  },
  medial_meniscus: {
    id: 'medial_meniscus',
    latinName: 'Meniscus medialis',
    youngModulusMpa: 115,
    category: 'meniscus',
  },
  lateral_meniscus: {
    id: 'lateral_meniscus',
    latinName: 'Meniscus lateralis',
    youngModulusMpa: 108,
    category: 'meniscus',
  },
  acl: {
    id: 'acl',
    latinName: 'Lig. cruciatum anterius',
    youngModulusMpa: 280,
    category: 'ligament',
  },
  pcl: {
    id: 'pcl',
    latinName: 'Lig. cruciatum posterius',
    youngModulusMpa: 315,
    category: 'ligament',
  },
  mcl: {
    id: 'mcl',
    latinName: 'Lig. collaterale tibiale',
    youngModulusMpa: 330,
    category: 'ligament',
  },
  lcl: {
    id: 'lcl',
    latinName: 'Lig. collaterale fibulare',
    youngModulusMpa: 345,
    category: 'ligament',
  },
  patellar_tendon: {
    id: 'patellar_tendon',
    latinName: 'Lig. patellae',
    youngModulusMpa: 660,
    category: 'tendon',
  },
  quad_tendon: {
    id: 'quad_tendon',
    latinName: 'Tendo m. quadricipitis',
    youngModulusMpa: 720,
    category: 'tendon',
  },
  quadriceps: {
    id: 'quadriceps',
    latinName: 'M. quadriceps femoris',
    youngModulusMpa: 1.2,
    category: 'muscle',
  },
  hamstrings: {
    id: 'hamstrings',
    latinName: 'Mm. ischiocrurales',
    youngModulusMpa: 1.0,
    category: 'muscle',
  },
};

export const KNEE_ACTIVITY_PRESETS: Record<KneeActivityId, KneeStateInput> = {
  walk: {
    activity: 'walk',
    flexionDeg: 18,
    loadBw: 1.35,
    impactFactor: 0.9,
    anteriorShearN: 65,
    varusValgusDeg: 0.5,
    rotationDeg: 2.0,
  },
  squat: {
    activity: 'squat',
    flexionDeg: 105,
    loadBw: 2.4,
    impactFactor: 1.05,
    anteriorShearN: 40,
    varusValgusDeg: 1.5,
    rotationDeg: 3.0,
  },
  run: {
    activity: 'run',
    flexionDeg: 36,
    loadBw: 2.6,
    impactFactor: 1.35,
    anteriorShearN: 135,
    varusValgusDeg: 2.2,
    rotationDeg: 4.0,
  },
  landing: {
    activity: 'landing',
    flexionDeg: 32,
    loadBw: 3.4,
    impactFactor: 1.85,
    anteriorShearN: 225,
    varusValgusDeg: 5.2,
    rotationDeg: 6.5,
  },
  stairs: {
    activity: 'stairs',
    flexionDeg: 65,
    loadBw: 2.2,
    impactFactor: 1.1,
    anteriorShearN: 85,
    varusValgusDeg: 1.8,
    rotationDeg: 2.5,
  },
  lachman: {
    activity: 'lachman',
    flexionDeg: 25,
    loadBw: 0.5,
    impactFactor: 1.0,
    anteriorShearN: 260,
    varusValgusDeg: 0.0,
    rotationDeg: 1.5,
  },
  bike: {
    activity: 'bike',
    flexionDeg: 72,
    loadBw: 1.1,
    impactFactor: 0.65,
    anteriorShearN: 45,
    varusValgusDeg: 1.0,
    rotationDeg: 2.0,
  },
  rowing: {
    activity: 'rowing',
    flexionDeg: 88,
    loadBw: 1.45,
    impactFactor: 0.8,
    anteriorShearN: 55,
    varusValgusDeg: 0.8,
    rotationDeg: 1.5,
  },
};

export function evaluateKneeActivityCycle(
  activity: KneeActivityId,
  cycle01: number
): KneeStateInput {
  const p = ((cycle01 % 1) + 1) % 1;
  const s = 0.5 - 0.5 * Math.cos(p * Math.PI * 2); // Smooth C-infinity 0 -> 1 -> 0
  const base = KNEE_ACTIVITY_PRESETS[activity];

  // Keep continuous floating-point values for buttery-smooth 60-120fps motion!
  // UI / CSV formatters round for display only.
  switch (activity) {
    case 'walk':
      return {
        ...base,
        flexionDeg: 4 + 58 * s,
        loadBw: 0.6 + 1.1 * Math.sin(p * Math.PI),
        anteriorShearN: 25 + 65 * s,
      };
    case 'squat':
      return {
        ...base,
        flexionDeg: 10 + 115 * s,
        loadBw: 1.0 + 1.8 * s,
        anteriorShearN: 65 - 80 * s,
      };
    case 'run':
      return {
        ...base,
        flexionDeg: 14 + 78 * s,
        loadBw: 0.8 + 2.1 * Math.max(0, Math.sin(p * Math.PI)),
        anteriorShearN: 50 + 115 * Math.max(0, Math.sin(p * Math.PI)),
      };
    case 'landing':
      return {
        ...base,
        flexionDeg: 14 + 56 * s,
        loadBw: 1.2 + 2.3 * s,
        anteriorShearN: 120 + 125 * s,
        varusValgusDeg: 2.0 + 4.5 * s,
      };
    case 'stairs':
      return {
        ...base,
        flexionDeg: 12 + 72 * s,
        loadBw: 1.0 + 1.5 * s,
      };
    case 'lachman':
      return {
        ...base,
        flexionDeg: 25,
        anteriorShearN: 40 + 235 * s,
        loadBw: 0.45,
      };
    case 'bike':
      return {
        ...base,
        flexionDeg: 32 + 78 * s,
        loadBw: 0.75 + 0.75 * Math.max(0, Math.sin(p * Math.PI * 2)),
      };
    case 'rowing':
      return {
        ...base,
        flexionDeg: 18 + 102 * s,
        loadBw: 0.7 + 1.15 * Math.max(0, Math.sin(p * Math.PI * 2)),
      };
  }
}

export function evaluateKneeBiomechanics(
  rawInput: KneeStateInput,
  anthropometry: Anthropometry
): KneeBiomechanicsResult {
  const input: KneeStateInput = {
    activity: rawInput.activity,
    flexionDeg: clamp(rawInput.flexionDeg, 0, 140),
    loadBw: clamp(rawInput.loadBw, 0.2, 4.5),
    impactFactor: clamp(rawInput.impactFactor, 0.4, 2.5),
    anteriorShearN: clamp(rawInput.anteriorShearN, -250, 320),
    varusValgusDeg: clamp(rawInput.varusValgusDeg, -12, 12),
    rotationDeg: clamp(rawInput.rotationDeg, -18, 18),
  };

  const derived = computeDerivedAnthropometry(anthropometry);
  const bodyWeightN = anthropometry.weightKg * 9.81;
  const f = input.flexionDeg;
  const fRad = (f * Math.PI) / 180;

  // 1. Physiological Screw-Home Mechanism (continuous float for smooth 120fps bone rotation)
  const screwHomeT = clamp(1 - f / 26, 0, 1);
  const screwHomeDeg = 11.2 * screwHomeT * screwHomeT * (3 - 2 * screwHomeT);

  // 2. Posterior Femoral Rollback across 0..140 deg (monotonically increases up to ~14.2 mm)
  const femoralRollbackMm = 14.2 * Math.pow(f / 140, 1.08);

  // 3. Anterior tibial translation under anterior shear & ACL compliance
  const aclLowFlexGain = Math.exp(-Math.pow(Math.max(0, f - 24) / 36, 2));
  const anteriorTranslationMm = clamp(
    (input.anteriorShearN / 42) * (0.45 + 0.65 * aclLowFlexGain),
    -3.5,
    11.5
  );

  // 4. Joint Reaction Forces (Tibiofemoral & Patellofemoral)
  const flexCompressionGain = 1.0 + 0.85 * Math.sin(fRad * 0.85) + 0.35 * (f / 140);
  const tibiofemoralForceKn = Number(
    ((bodyWeightN * input.loadBw * input.impactFactor * flexCompressionGain) / 1000).toFixed(2)
  );

  // Patellofemoral reaction rises strongly with flexion angle + Q-angle lateral vector
  const qPfGain = 1 + Math.max(0, derived.qAngleDeg - 13.5) * 0.024;
  const pfSinFactor = 0.14 + 1.38 * Math.pow(Math.sin(Math.min(Math.PI * 0.62, fRad * 0.88)), 1.2);
  const patellofemoralForceKn = Number(
    (tibiofemoralForceKn * pfSinFactor * qPfGain).toFixed(2)
  );

  // 5. Ligament Mechanics (ACL, PCL, MCL, LCL)
  // ACL peaks at low flexion (0..35 deg), anterior shear, valgus (+varusValgusDeg), and internal rotation
  const aclFlexSensitivity = 0.22 + 0.88 * Math.exp(-Math.pow(Math.max(0, f - 18) / 34, 2));
  const posAnteriorShear = Math.max(0, input.anteriorShearN);
  const valgusDeg = Math.max(0, input.varusValgusDeg + (derived.qAngleDeg - 14.0) * 0.25);
  const varusDeg = Math.max(0, -input.varusValgusDeg);
  const rotAbs = Math.abs(input.rotationDeg);

  const aclForceN = Math.round(
    (posAnteriorShear * (1.2 + 0.75 * aclFlexSensitivity) +
      input.loadBw * bodyWeightN * 0.14 * aclFlexSensitivity * input.impactFactor +
      valgusDeg * 48 +
      rotAbs * 22) *
      (0.82 + 0.18 * input.impactFactor)
  );
  const aclFailureN = derived.aclFailureN;
  const aclStrainPct = Number(clamp((aclForceN / aclFailureN) * 14.5, 0.3, 14.8).toFixed(1));
  const aclLoadPct = Math.round(clampLoadPct((aclForceN / (aclFailureN * 0.68)) * 100));

  // PCL peaks in deep flexion (>70 deg) and posterior shear (<0 N)
  const pclFlexFactor = Math.pow(clamp((f - 25) / 115, 0, 1), 1.35);
  const posteriorShear = Math.max(0, -input.anteriorShearN);
  const pclForceN = Math.round(
    posteriorShear * 1.45 +
      input.loadBw * bodyWeightN * (0.08 + 0.42 * pclFlexFactor) +
      rotAbs * 14
  );
  const pclFailureN = Math.round(aclFailureN * 1.38);
  const pclStrainPct = Number(clamp((pclForceN / pclFailureN) * 13.5, 0.2, 13.5).toFixed(1));
  const pclLoadPct = Math.round(clampLoadPct((pclForceN / (pclFailureN * 0.65)) * 100));

  // MCL resists valgus (+deg) and external rotation
  const mclFlexRelief = 1 - 0.22 * (f / 140);
  const mclForceN = Math.round(
    (valgusDeg * 92 + rotAbs * 18 + input.loadBw * 75 * input.impactFactor) * mclFlexRelief
  );
  const mclFailureN = Math.round(aclFailureN * 1.15);
  const mclStrainPct = Number(clamp((mclForceN / mclFailureN) * 13.0, 0.2, 13.0).toFixed(1));
  const mclLoadPct = Math.round(clampLoadPct((mclForceN / (mclFailureN * 0.62)) * 100));

  // LCL resists varus (-deg) and posterolateral rotation
  const lclFlexRelief = 1 - 0.28 * (f / 140);
  const lclForceN = Math.round(
    (varusDeg * 104 + rotAbs * 16 + input.loadBw * 55 * input.impactFactor) * lclFlexRelief
  );
  const lclFailureN = Math.round(aclFailureN * 0.92);
  const lclStrainPct = Number(clamp((lclForceN / lclFailureN) * 12.5, 0.2, 12.5).toFixed(1));
  const lclLoadPct = Math.round(clampLoadPct((lclForceN / (lclFailureN * 0.60)) * 100));

  const buildLig = (
    id: 'acl' | 'pcl' | 'mcl' | 'lcl',
    strainPct: number,
    forceN: number,
    failureN: number,
    loadPct: number
  ): LigamentResult => ({
    id,
    strainPct,
    forceN,
    failureN,
    // Never mask rupture risk below 1.0x! Values < 1.0x honestly signal failure threshold exceeded.
    safetyFactor: Number(Math.max(0.1, failureN / Math.max(1, forceN)).toFixed(2)),
    loadPct,
    level: getLoadLevel(loadPct),
  });

  const ligaments: Record<'acl' | 'pcl' | 'mcl' | 'lcl', LigamentResult> = {
    acl: buildLig('acl', aclStrainPct, aclForceN, aclFailureN, aclLoadPct),
    pcl: buildLig('pcl', pclStrainPct, pclForceN, pclFailureN, pclLoadPct),
    mcl: buildLig('mcl', mclStrainPct, mclForceN, mclFailureN, mclLoadPct),
    lcl: buildLig('lcl', lclStrainPct, lclForceN, lclFailureN, lclLoadPct),
  };

  // 6. Menisci & Cartilage contact stress (varus shifts pressure medially, valgus shifts laterally)
  const varusShare = clamp(0.56 + (-input.varusValgusDeg) * 0.04, 0.22, 0.85);
  const lateralShare = 1 - varusShare;
  const deepMeniscusMultiplier = 1 + 0.45 * (f / 140);

  const medialMeniscusPressureMpa = Number(
    clamp(tibiofemoralForceKn * varusShare * 1.45 * deepMeniscusMultiplier, 0.3, 12.5).toFixed(2)
  );
  const lateralMeniscusPressureMpa = Number(
    clamp(tibiofemoralForceKn * lateralShare * 1.45 * deepMeniscusMultiplier, 0.3, 12.5).toFixed(2)
  );
  const cartilageStressMpa = Number(
    clamp(
      (tibiofemoralForceKn * 0.95 + patellofemoralForceKn * 0.72) * derived.cartilageAgeFactor,
      0.4,
      14.0
    ).toFixed(2)
  );

  // 7. Muscles & Tendons (Quadriceps, Quad Tendon, Patellar Tendon, Hamstrings)
  const quadActivationPct = Math.round(
    clampLoadPct(16 + input.loadBw * 16 * (0.35 + 0.85 * Math.sin(fRad * 0.8)) + input.impactFactor * 10)
  );
  const hamstringActivationPct = Math.round(
    clampLoadPct(14 + input.loadBw * 10 + Math.max(0, input.anteriorShearN) * 0.14 + (f / 140) * 18)
  );
  const patellarTendonForceN = Math.round(
    patellofemoralForceKn * 1000 * 0.78 + quadActivationPct * 14
  );
  const quadTendonForceN = Math.round(
    patellarTendonForceN * (1.04 + 0.18 * (f / 140))
  );

  const medMenLoadPct = Math.round(clampLoadPct((medialMeniscusPressureMpa / 6.2) * 100));
  const latMenLoadPct = Math.round(clampLoadPct((lateralMeniscusPressureMpa / 6.2) * 100));
  const cartLoadPct = Math.round(clampLoadPct((cartilageStressMpa / 7.5) * 100));
  const patTendonLoadPct = Math.round(clampLoadPct((patellarTendonForceN / 3400) * 100));
  const quadTendonLoadPct = Math.round(clampLoadPct((quadTendonForceN / 3800) * 100));
  const boneLoadPct = Math.round(clampLoadPct((tibiofemoralForceKn / 4.8) * 100));

  const metric = (
    id: KneeStructureId,
    loadPct: number,
    primaryValue: string,
    secondaryValue: string
  ): KneeStructureMetric => ({
    id,
    loadPct,
    level: getLoadLevel(loadPct),
    primaryValue,
    secondaryValue,
  });

  const structureMetrics: Record<KneeStructureId, KneeStructureMetric> = {
    femur: metric('femur', boneLoadPct, `${tibiofemoralForceKn} kN`, `${femoralRollbackMm.toFixed(1)} mm`),
    tibia: metric('tibia', boneLoadPct, `${tibiofemoralForceKn} kN`, `${screwHomeDeg.toFixed(1)}°`),
    fibula: metric('fibula', Math.round(lclLoadPct * 0.65), `${lclForceN} N`, `${input.varusValgusDeg.toFixed(1)}°`),
    patella: metric('patella', Math.round(clampLoadPct((patellofemoralForceKn / 3.8) * 100)), `${patellofemoralForceKn} kN`, `Q ${derived.qAngleDeg}°`),
    cartilage: metric('cartilage', cartLoadPct, `${cartilageStressMpa} MPa`, `${tibiofemoralForceKn} kN`),
    medial_meniscus: metric('medial_meniscus', medMenLoadPct, `${medialMeniscusPressureMpa} MPa`, `${Math.round(varusShare * 100)}%`),
    lateral_meniscus: metric('lateral_meniscus', latMenLoadPct, `${lateralMeniscusPressureMpa} MPa`, `${Math.round(lateralShare * 100)}%`),
    acl: metric('acl', aclLoadPct, `${aclStrainPct}%`, `${aclForceN} N`),
    pcl: metric('pcl', pclLoadPct, `${pclStrainPct}%`, `${pclForceN} N`),
    mcl: metric('mcl', mclLoadPct, `${mclStrainPct}%`, `${mclForceN} N`),
    lcl: metric('lcl', lclLoadPct, `${lclStrainPct}%`, `${lclForceN} N`),
    patellar_tendon: metric('patellar_tendon', patTendonLoadPct, `${patellarTendonForceN} N`, `${Math.round(f)}°`),
    quad_tendon: metric('quad_tendon', quadTendonLoadPct, `${quadTendonForceN} N`, `${quadActivationPct}% MVC`),
    quadriceps: metric('quadriceps', quadActivationPct, `${quadActivationPct}% MVC`, `${quadTendonForceN} N`),
    hamstrings: metric('hamstrings', hamstringActivationPct, `${hamstringActivationPct}% MVC`, `${Math.round(hamstringActivationPct * 18)} N`),
  };

  const peakLoadPct = Math.max(
    aclLoadPct,
    pclLoadPct,
    mclLoadPct,
    lclLoadPct,
    medMenLoadPct,
    latMenLoadPct,
    cartLoadPct,
    patTendonLoadPct
  );

  return {
    input,
    screwHomeDeg,
    femoralRollbackMm,
    anteriorTranslationMm,
    tibiofemoralForceKn,
    patellofemoralForceKn,
    medialMeniscusPressureMpa,
    lateralMeniscusPressureMpa,
    cartilageStressMpa,
    patellarTendonForceN,
    quadTendonForceN,
    quadActivationPct,
    hamstringActivationPct,
    ligaments,
    structureMetrics,
    peakLoadPct,
  };
}

export function sampleKneeFlexionCurve(
  baseInput: KneeStateInput,
  anthropometry: Anthropometry,
  steps = 29
): KneeFlexionSample[] {
  const count = Math.max(5, steps);
  const out: KneeFlexionSample[] = [];
  for (let i = 0; i < count; i += 1) {
    const flexionDeg = Math.round((i / (count - 1)) * 140);
    const res = evaluateKneeBiomechanics(
      { ...baseInput, flexionDeg },
      anthropometry
    );
    out.push({
      flexionDeg,
      tibiofemoralForceKn: res.tibiofemoralForceKn,
      patellofemoralForceKn: res.patellofemoralForceKn,
      aclStrainPct: res.ligaments.acl.strainPct,
      pclStrainPct: res.ligaments.pcl.strainPct,
      mclStrainPct: res.ligaments.mcl.strainPct,
      lclStrainPct: res.ligaments.lcl.strainPct,
    });
  }
  return out;
}

export { KNEE_ACTIVITY_IDS, KNEE_STRUCTURE_IDS };
