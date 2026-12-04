import { computeDerivedAnthropometry } from './anthropometry.ts';
import { clampLoadPct, getLoadLevel } from './loadScale.ts';
import {
  SHOULDER_ACTIVITY_IDS,
  SHOULDER_STRUCTURE_IDS,
  type Anthropometry,
  type RotatorCuffResult,
  type ShoulderActivityId,
  type ShoulderBiomechanicsResult,
  type ShoulderElevationSample,
  type ShoulderStateInput,
  type ShoulderStructureId,
  type ShoulderStructureMeta,
  type ShoulderStructureMetric,
} from './types.ts';

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

export const SHOULDER_STRUCTURES_META: Record<ShoulderStructureId, ShoulderStructureMeta> = {
  humerus: {
    id: 'humerus',
    latinName: 'Os humeri',
    youngModulusMpa: 17100,
    category: 'bone',
  },
  scapula: {
    id: 'scapula',
    latinName: 'Scapula (Acromion & Proc. coracoideus)',
    youngModulusMpa: 15800,
    category: 'bone',
  },
  glenoid: {
    id: 'glenoid',
    latinName: 'Cavitas glenoidalis',
    youngModulusMpa: 15200,
    category: 'bone',
  },
  clavicle: {
    id: 'clavicle',
    latinName: 'Clavicula',
    youngModulusMpa: 16400,
    category: 'bone',
  },
  shoulder_cartilage: {
    id: 'shoulder_cartilage',
    latinName: 'Cartilago articularis humeri',
    youngModulusMpa: 11,
    category: 'cartilage',
  },
  labrum: {
    id: 'labrum',
    latinName: 'Labrum glenoidale',
    youngModulusMpa: 48,
    category: 'labrum',
  },
  supraspinatus: {
    id: 'supraspinatus',
    latinName: 'M. supraspinatus',
    youngModulusMpa: 185,
    category: 'cuff',
  },
  infraspinatus: {
    id: 'infraspinatus',
    latinName: 'M. infraspinatus',
    youngModulusMpa: 175,
    category: 'cuff',
  },
  subscapularis: {
    id: 'subscapularis',
    latinName: 'M. subscapularis',
    youngModulusMpa: 190,
    category: 'cuff',
  },
  teres_minor: {
    id: 'teres_minor',
    latinName: 'M. teres minor',
    youngModulusMpa: 155,
    category: 'cuff',
  },
  biceps_tendon: {
    id: 'biceps_tendon',
    latinName: 'Tendo capitis longi m. bicipitis',
    youngModulusMpa: 580,
    category: 'tendon',
  },
  gh_ligaments: {
    id: 'gh_ligaments',
    latinName: 'Ligg. glenohumeralia (SGHL/MGHL/IGHL)',
    youngModulusMpa: 210,
    category: 'ligament',
  },
  cc_ligaments: {
    id: 'cc_ligaments',
    latinName: 'Lig. coracoclaviculare (Conoideum/Trapezoideum)',
    youngModulusMpa: 295,
    category: 'ligament',
  },
  deltoid: {
    id: 'deltoid',
    latinName: 'M. deltoideus',
    youngModulusMpa: 1.3,
    category: 'muscle',
  },
  pectoralis: {
    id: 'pectoralis',
    latinName: 'M. pectoralis major',
    youngModulusMpa: 1.2,
    category: 'muscle',
  },
};

export const SHOULDER_ACTIVITY_PRESETS: Record<ShoulderActivityId, ShoulderStateInput> = {
  abduction: {
    activity: 'abduction',
    elevationDeg: 90,
    planeDeg: 5,
    axialRotationDeg: 10,
    externalLoadKg: 4,
    angularVelocityFactor: 1.0,
  },
  scaption: {
    activity: 'scaption',
    elevationDeg: 85,
    planeDeg: 35,
    axialRotationDeg: 25,
    externalLoadKg: 5,
    angularVelocityFactor: 1.0,
  },
  external_rotation: {
    activity: 'external_rotation',
    elevationDeg: 20,
    planeDeg: 20,
    axialRotationDeg: 65,
    externalLoadKg: 3,
    angularVelocityFactor: 0.9,
  },
  throwing: {
    activity: 'throwing',
    elevationDeg: 102,
    planeDeg: 15,
    axialRotationDeg: 95,
    externalLoadKg: 2.5,
    angularVelocityFactor: 1.95,
  },
  overhead_press: {
    activity: 'overhead_press',
    elevationDeg: 145,
    planeDeg: 25,
    axialRotationDeg: 35,
    externalLoadKg: 18,
    angularVelocityFactor: 1.15,
  },
  swimming_catch: {
    activity: 'swimming_catch',
    elevationDeg: 112,
    planeDeg: 55,
    axialRotationDeg: -38,
    externalLoadKg: 7,
    angularVelocityFactor: 1.45,
  },
  apprehension: {
    activity: 'apprehension',
    elevationDeg: 90,
    planeDeg: -5,
    axialRotationDeg: 95,
    externalLoadKg: 2,
    angularVelocityFactor: 1.1,
  },
};

/**
 * Continuous floating-point cycle sampling for silky-smooth 60-120fps Shoulder 3D playback!
 */
export function evaluateShoulderActivityCycle(
  activity: ShoulderActivityId,
  cycle01: number
): ShoulderStateInput {
  const p = ((cycle01 % 1) + 1) % 1;
  const s = 0.5 - 0.5 * Math.cos(p * Math.PI * 2); // C-infinity 0 -> 1 -> 0
  const base = SHOULDER_ACTIVITY_PRESETS[activity];

  switch (activity) {
    case 'abduction':
      return {
        ...base,
        elevationDeg: 12 + 150 * s,
        axialRotationDeg: -5 + 50 * s, // Natural external rotation clears greater tuberosity above 90 deg
      };
    case 'scaption':
      return {
        ...base,
        elevationDeg: 15 + 140 * s,
        planeDeg: 35,
        axialRotationDeg: 10 + 40 * s,
      };
    case 'external_rotation':
      return {
        ...base,
        elevationDeg: 18,
        axialRotationDeg: -42 + 116 * s,
      };
    case 'throwing': {
      // Late cocking (high ER at 95 deg) -> explosive acceleration -> internal rotation follow-through
      // Periodic distance wrap guarantees C1 continuity across p = 0 <-> 1 (zero seam jump!)
      const wrapDist = (a: number, b: number) => {
        let d = Math.abs(a - b);
        if (d > 0.5) d = 1 - d;
        return d;
      };
      const th = p * Math.PI * 2;
      const elev = 78 + 46 * Math.sin(th - 0.5) * 0.5 + 22;
      const cockPulse = Math.exp(-Math.pow(wrapDist(p, 0.35) / 0.22, 2));
      const followPulse = Math.exp(-Math.pow(wrapDist(p, 0.72) / 0.20, 2));
      const rot = 98 * cockPulse - 52 * followPulse;
      const plane = -10 + 88 * (0.5 - 0.5 * Math.cos(th));
      return {
        ...base,
        elevationDeg: clamp(elev, 35, 148),
        planeDeg: clamp(plane, -15, 95),
        axialRotationDeg: clamp(rot, -65, 108),
      };
    }
    case 'overhead_press':
      return {
        ...base,
        elevationDeg: 68 + 98 * s,
        planeDeg: 28,
        axialRotationDeg: 48 - 18 * s,
      };
    case 'swimming_catch': {
      // Reach overhead (160 deg) -> internal rotation catch -> pull down past hip (28 deg)
      const th = p * Math.PI * 2;
      return {
        ...base,
        elevationDeg: 92 + 66 * Math.cos(th),
        planeDeg: 45 + 32 * Math.sin(th),
        axialRotationDeg: -10 - 38 * Math.sin(th),
      };
    }
    case 'apprehension':
      return {
        ...base,
        elevationDeg: 90,
        planeDeg: -8 + 12 * (1 - s),
        axialRotationDeg: 35 + 68 * s,
      };
  }
}

export function evaluateShoulderBiomechanics(
  rawInput: ShoulderStateInput,
  anthropometry: Anthropometry
): ShoulderBiomechanicsResult {
  const input: ShoulderStateInput = {
    activity: rawInput.activity,
    elevationDeg: clamp(rawInput.elevationDeg, 0, 175),
    planeDeg: clamp(rawInput.planeDeg, -95, 110),
    axialRotationDeg: clamp(rawInput.axialRotationDeg, -70, 110),
    externalLoadKg: clamp(rawInput.externalLoadKg, 0, 25),
    angularVelocityFactor: clamp(rawInput.angularVelocityFactor, 0.5, 2.4),
  };

  const derived = computeDerivedAnthropometry(anthropometry);
  const elev = input.elevationDeg;
  const elevRad = (elev * Math.PI) / 180;
  const rotDeg = input.axialRotationDeg;
  const planeDeg = input.planeDeg;

  // 1. Scapulohumeral Rhythm (~2:1 above setting phase 0..30 deg; smooth continuous float!)
  const settingBlend = clamp(elev / 30, 0, 1);
  const scapularUpwardRotDeg = elev * (0.14 + 0.21 * settingBlend); // ~0 deg at 0, ~31.5 deg at 90, ~61 deg at 175
  const ghElevationDeg = Math.max(0, elev - scapularUpwardRotDeg);
  const scapularPosteriorTiltDeg = 22 * Math.pow(clamp(elev / 160, 0, 1), 1.35);
  const clavicleElevationDeg = 6 + 24 * Math.sin(elevRad * 0.58);

  // 2. Subacromial Space Clearance (mm) — narrows physically in 60-120 deg arc & internal rotation!
  // Healthy resting acromiohumeral distance ~10.8 mm; narrows to ~4.5-6.5 mm around 85-105 deg,
  // and narrows further with internal rotation (greater tuberosity rotates under acromion) & anterior plane.
  const arcProximity = Math.exp(-Math.pow((elev - 92) / 34, 2));
  const internalRotPenalty = clamp((-rotDeg + 15) / 85, 0, 1) * 2.4;
  const externalRotClearance = clamp((rotDeg - 20) / 80, 0, 1) * 1.4;
  const scapTiltRelief = (scapularPosteriorTiltDeg / 22) * 0.9;
  const loadSuperiorMigration = clamp(input.externalLoadKg / 20, 0, 1) * 0.75 * arcProximity;
  const subacromialSpaceMm = clamp(
    11.0 - arcProximity * (4.1 + internalRotPenalty) + externalRotClearance + scapTiltRelief - loadSuperiorMigration,
    3.2,
    12.5
  );
  // Clearance < 6.5 mm raises impingement stress sharply
  const impingementRiskPct = Math.round(
    clampLoadPct(((9.2 - subacromialSpaceMm) / 5.4) * 100)
  );
  const impingementLevel = getLoadLevel(impingementRiskPct);

  // 3. Moment & Free-Body Force Balance (arm weight + external hand load + angular velocity inertia)
  const armMassKg = anthropometry.weightKg * 0.05; // ~5% BW upper extremity
  const armLeverM = 0.31 * derived.leverFactor;
  const handLeverM = 0.62 * derived.leverFactor;
  const sinElev = Math.sin(Math.min(Math.PI * 0.96, elevRad));
  const gravMomentNm =
    (armMassKg * armLeverM + input.externalLoadKg * handLeverM) * 9.81 * (0.14 + 0.86 * sinElev);
  const dynamicMomentNm =
    gravMomentNm * (0.72 + 0.45 * input.angularVelocityFactor) +
    Math.max(0, input.angularVelocityFactor - 1) * 26 * derived.leverFactor;

  // Age & sex tendon capacity baseline (Woo/Itoi rotator cuff scaling)
  const sexCapFactor = anthropometry.sex === 'female' ? 0.80 : 1.0;
  const ageCapFactor = clamp(1 - Math.max(0, anthropometry.ageYears - 28) * 0.0075, 0.56, 1.0);
  const cuffCapScale = sexCapFactor * ageCapFactor;

  // 4. Individual Rotator Cuff + Deltoid + Pectoralis Recruitment
  const supraMomentFactor = Math.exp(-Math.pow((elev - 65) / 58, 2));
  const supraForceN = Math.round(
    (dynamicMomentNm * 7.2 * (0.45 + 0.75 * supraMomentFactor) + impingementRiskPct * 2.2)
  );
  const supraFailN = Math.round(860 * cuffCapScale);
  const supraLoadPct = Math.round(clampLoadPct((supraForceN / (supraFailN * 0.72)) * 100));

  const erDemand = clamp((rotDeg + 20) / 110, 0, 1);
  const infraForceN = Math.round(
    dynamicMomentNm * 5.8 * (0.38 + 0.85 * erDemand) * (0.85 + 0.25 * input.angularVelocityFactor)
  );
  const infraFailN = Math.round(980 * cuffCapScale);
  const infraLoadPct = Math.round(clampLoadPct((infraForceN / (infraFailN * 0.72)) * 100));

  const irDemand = clamp((55 - rotDeg) / 110, 0, 1);
  const subscapForceN = Math.round(
    dynamicMomentNm * 6.4 * (0.42 + 0.78 * irDemand) +
      Math.max(0, rotDeg - 55) * 4.5 // eccentric anterior restraint in apprehension/throwing!
  );
  const subscapFailN = Math.round(1150 * cuffCapScale);
  const subscapLoadPct = Math.round(clampLoadPct((subscapForceN / (subscapFailN * 0.72)) * 100));

  const teresForceN = Math.round(infraForceN * 0.44 + erDemand * 115);
  const teresFailN = Math.round(520 * cuffCapScale);
  const teresLoadPct = Math.round(clampLoadPct((teresForceN / (teresFailN * 0.72)) * 100));

  const deltoidMvcPct = Math.round(
    clampLoadPct(12 + (dynamicMomentNm / (72 * sexCapFactor)) * 68 * (0.35 + 0.75 * sinElev))
  );
  const pecPlaneFactor = clamp((planeDeg + 15) / 95, 0, 1);
  const pectoralisMvcPct = Math.round(
    clampLoadPct(10 + (dynamicMomentNm / (78 * sexCapFactor)) * 52 * (0.3 + 0.7 * pecPlaneFactor))
  );

  // 5. Glenohumeral Compression, Shear, Joint Reaction Force (kN), Biceps & Labrum/IGHL
  const cuffCompressionN = Math.round(
    (supraForceN * 0.76 + infraForceN * 0.82 + subscapForceN * 0.84 + teresForceN * 0.78) * 0.85
  );
  const deltoidUpwardShear = deltoidMvcPct * 4.8 * Math.max(0.15, Math.cos(elevRad * 0.55));
  const ghShearN = Math.round(Math.max(35, deltoidUpwardShear - cuffCompressionN * 0.22 + (input.angularVelocityFactor - 0.8) * 140));
  const ghReactionKn = Number(
    (Math.hypot(cuffCompressionN + deltoidMvcPct * 6.5, ghShearN) / 1000).toFixed(2)
  );

  // Long head of biceps tension (peaks in overhead flexion, throwing cocking, & anterior stability)
  const bicepsTendonN = Math.round(
    85 + dynamicMomentNm * 4.6 + Math.max(0, rotDeg - 35) * 3.4 + (input.externalLoadKg * 14)
  );
  const bicepsLoadPct = Math.round(clampLoadPct((bicepsTendonN / (760 * cuffCapScale)) * 100));

  // Anterior-inferior GH Ligament (IGHL) & Labrum peel-back load (peaks at ~90 deg abd + high ER + horiz abduction!)
  const abERZone =
    Math.exp(-Math.pow((elev - 95) / 38, 2)) *
    clamp((rotDeg - 20) / 85, 0, 1) *
    clamp((45 - planeDeg) / 60, 0.25, 1.25);
  const ghLigamentStrainPct = Number(
    clamp(1.2 + abERZone * 9.8 + (input.angularVelocityFactor - 1) * 1.8, 0.6, 13.5).toFixed(1)
  );
  const ghLigLoadPct = Math.round(clampLoadPct((ghLigamentStrainPct / 9.5) * 100));
  const labrumStressPct = Math.round(
    clampLoadPct(ghLigLoadPct * 0.68 + bicepsLoadPct * 0.34 + (ghReactionKn / 2.2) * 20)
  );
  const ccLigLoadPct = Math.round(
    clampLoadPct(14 + (clavicleElevationDeg / 32) * 36 + (input.externalLoadKg / 25) * 32)
  );
  const cartLoadPct = Math.round(
    clampLoadPct((ghReactionKn / 2.1) * 78 * derived.cartilageAgeFactor)
  );

  const buildCuff = (
    id: 'supraspinatus' | 'infraspinatus' | 'subscapularis' | 'teres_minor',
    forceN: number,
    failN: number,
    loadPct: number
  ): RotatorCuffResult => ({
    id,
    forceN,
    mvcPct: Math.round(clampLoadPct(loadPct * 0.92)),
    // Never clamp safety factor at 1.0x — honestly flag values < 1.0x when force exceeds failure limit!
    safetyFactor: Number(Math.max(0.1, failN / Math.max(1, forceN)).toFixed(2)),
    loadPct,
    level: getLoadLevel(loadPct),
  });

  const cuff = {
    supraspinatus: buildCuff('supraspinatus', supraForceN, supraFailN, Math.max(supraLoadPct, Math.round(impingementRiskPct * 0.9))),
    infraspinatus: buildCuff('infraspinatus', infraForceN, infraFailN, infraLoadPct),
    subscapularis: buildCuff('subscapularis', subscapForceN, subscapFailN, subscapLoadPct),
    teres_minor: buildCuff('teres_minor', teresForceN, teresFailN, teresLoadPct),
  };

  const metric = (
    id: ShoulderStructureId,
    loadPct: number,
    primaryValue: string,
    secondaryValue: string
  ): ShoulderStructureMetric => ({
    id,
    loadPct,
    level: getLoadLevel(loadPct),
    primaryValue,
    secondaryValue,
  });

  const boneLoadPct = Math.round(clampLoadPct((ghReactionKn / 2.4) * 75));

  const structureMetrics: Record<ShoulderStructureId, ShoulderStructureMetric> = {
    humerus: metric('humerus', boneLoadPct, `${ghReactionKn} kN`, `${Math.round(ghElevationDeg)}° GH`),
    scapula: metric('scapula', Math.round(clampLoadPct(impingementRiskPct * 0.75)), `${Math.round(scapularUpwardRotDeg)}° ST`, `${subacromialSpaceMm.toFixed(1)} mm`),
    glenoid: metric('glenoid', boneLoadPct, `${cuffCompressionN} N`, `${ghShearN} N`),
    clavicle: metric('clavicle', ccLigLoadPct, `${Math.round(clavicleElevationDeg)}°`, `${input.externalLoadKg} kg`),
    shoulder_cartilage: metric('shoulder_cartilage', cartLoadPct, `${(ghReactionKn * 2.1).toFixed(2)} MPa`, `${ghReactionKn} kN`),
    labrum: metric('labrum', labrumStressPct, `${labrumStressPct}%`, `${ghShearN} N`),
    supraspinatus: metric('supraspinatus', cuff.supraspinatus.loadPct, `${supraForceN} N`, `${subacromialSpaceMm.toFixed(1)} mm`),
    infraspinatus: metric('infraspinatus', cuff.infraspinatus.loadPct, `${infraForceN} N`, `${cuff.infraspinatus.mvcPct}% MVC`),
    subscapularis: metric('subscapularis', cuff.subscapularis.loadPct, `${subscapForceN} N`, `${cuff.subscapularis.mvcPct}% MVC`),
    teres_minor: metric('teres_minor', cuff.teres_minor.loadPct, `${teresForceN} N`, `${cuff.teres_minor.mvcPct}% MVC`),
    biceps_tendon: metric('biceps_tendon', bicepsLoadPct, `${bicepsTendonN} N`, `${Math.round(elev)}°`),
    gh_ligaments: metric('gh_ligaments', ghLigLoadPct, `${ghLigamentStrainPct}%`, `ER ${Math.round(rotDeg)}°`),
    cc_ligaments: metric('cc_ligaments', ccLigLoadPct, `${Math.round(ccLigLoadPct * 4.2)} N`, `${Math.round(clavicleElevationDeg)}°`),
    deltoid: metric('deltoid', deltoidMvcPct, `${deltoidMvcPct}% MVC`, `${Math.round(dynamicMomentNm)} N·m`),
    pectoralis: metric('pectoralis', pectoralisMvcPct, `${pectoralisMvcPct}% MVC`, `${Math.round(planeDeg)}°`),
  };

  const peakLoadPct = Math.max(
    cuff.supraspinatus.loadPct,
    cuff.infraspinatus.loadPct,
    cuff.subscapularis.loadPct,
    bicepsLoadPct,
    ghLigLoadPct,
    labrumStressPct,
    deltoidMvcPct
  );

  return {
    input,
    ghElevationDeg,
    scapularUpwardRotDeg,
    scapularPosteriorTiltDeg,
    clavicleElevationDeg,
    subacromialSpaceMm,
    impingementRiskPct,
    impingementLevel,
    ghReactionKn,
    cuffCompressionN,
    ghShearN,
    bicepsTendonN,
    labrumStressPct,
    ghLigamentStrainPct,
    deltoidMvcPct,
    pectoralisMvcPct,
    cuff,
    structureMetrics,
    peakLoadPct,
  };
}

export function sampleShoulderElevationCurve(
  baseInput: ShoulderStateInput,
  anthropometry: Anthropometry,
  steps = 37
): ShoulderElevationSample[] {
  const count = Math.max(7, steps);
  const out: ShoulderElevationSample[] = [];
  for (let i = 0; i < count; i += 1) {
    const elevationDeg = Math.round((i / (count - 1)) * 175);
    const res = evaluateShoulderBiomechanics(
      { ...baseInput, elevationDeg },
      anthropometry
    );
    out.push({
      elevationDeg,
      ghReactionKn: res.ghReactionKn,
      subacromialSpaceMm: Number(res.subacromialSpaceMm.toFixed(1)),
      supraspinatusPct: res.cuff.supraspinatus.loadPct,
      infraspinatusPct: res.cuff.infraspinatus.loadPct,
      subscapularisPct: res.cuff.subscapularis.loadPct,
      deltoidPct: res.deltoidMvcPct,
    });
  }
  return out;
}

export { SHOULDER_ACTIVITY_IDS, SHOULDER_STRUCTURE_IDS };
