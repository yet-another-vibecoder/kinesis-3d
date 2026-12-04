import type {
  Anthropometry,
  AthleteProfileId,
  BmiCategory,
  DerivedAnthropometry,
} from './types.ts';

export const ANTHRO_LIMITS = {
  heightMinCm: 140,
  heightMaxCm: 215,
  weightMinKg: 40,
  weightMaxKg: 150,
  ageMinYears: 14,
  ageMaxYears: 85,
} as const;

export const DEFAULT_ANTHROPOMETRY: Anthropometry = {
  sex: 'male',
  heightCm: 180,
  weightKg: 78,
  ageYears: 26,
};

export const ATHLETE_PROFILES: Record<AthleteProfileId, Anthropometry> = {
  male_athlete: {
    sex: 'male',
    heightCm: 180,
    weightKg: 78,
    ageYears: 26,
  },
  female_athlete: {
    sex: 'female',
    heightCm: 168,
    weightKg: 60,
    ageYears: 25,
  },
  tall_athlete: {
    sex: 'male',
    heightCm: 198,
    weightKg: 94,
    ageYears: 27,
  },
  masters_athlete: {
    sex: 'male',
    heightCm: 175,
    weightKg: 76,
    ageYears: 58,
  },
};

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function clampAnthropometry(input: Anthropometry): Anthropometry {
  return {
    sex: input.sex === 'female' ? 'female' : 'male',
    heightCm: Math.round(
      clamp(input.heightCm, ANTHRO_LIMITS.heightMinCm, ANTHRO_LIMITS.heightMaxCm)
    ),
    weightKg: Math.round(
      clamp(input.weightKg, ANTHRO_LIMITS.weightMinKg, ANTHRO_LIMITS.weightMaxKg)
    ),
    ageYears: Math.round(
      clamp(input.ageYears, ANTHRO_LIMITS.ageMinYears, ANTHRO_LIMITS.ageMaxYears)
    ),
  };
}

export function classifyBmi(bmi: number): BmiCategory {
  if (bmi < 18.5) return 'underweight';
  if (bmi < 25.0) return 'normal';
  if (bmi < 30.0) return 'overweight';
  return 'obese';
}

export function computeDerivedAnthropometry(
  raw: Anthropometry
): DerivedAnthropometry {
  const a = clampAnthropometry(raw);
  const heightM = a.heightCm / 100;
  const bmi = Number((a.weightKg / (heightM * heightM)).toFixed(1));
  const bmiCategory = classifyBmi(bmi);

  // Sex-specific anatomical Q-angle and pelvic width differences
  const baseQ = a.sex === 'female' ? 17.6 : 13.5;
  const heightQAdjust = ((175 - a.heightCm) / 40) * 0.7;
  const qAngleDeg = Number(clamp(baseQ + heightQAdjust, 10.5, 22.0).toFixed(1));

  // Segment lever arms (Winter anthropometric tables)
  const femurLengthM = Number((0.245 * heightM).toFixed(3));
  const tibiaLengthM = Number((0.246 * heightM).toFixed(3));
  const leverFactor = Number((heightM / 1.76).toFixed(3));

  // Ligament ultimate tensile capacity: sex baseline * age collagen factor
  const baseAclN = a.sex === 'female' ? 1730 : 2160;
  const yearsPastPeak = Math.max(0, a.ageYears - 25);
  const ageStrengthFactor = clamp(1 - yearsPastPeak * 0.0073, 0.56, 1.0);
  const aclFailureN = Math.round(baseAclN * ageStrengthFactor);

  // Tanaka equation for HRmax
  const maxHrBpm = Math.round(208 - 0.7 * a.ageYears);

  // Mifflin-St Jeor BMR
  const sexOffset = a.sex === 'male' ? 5 : -161;
  const bmrKcalDay = Math.round(
    10 * a.weightKg + 6.25 * a.heightCm - 5 * a.ageYears + sexOffset
  );

  // 3D Rig proportional scaling
  const heightScale = clamp(a.heightCm / 176, 0.79, 1.23);
  const shoulderWidthScale = a.sex === 'female' ? 0.90 : 1.07;
  const pelvisWidthScale = a.sex === 'female' ? 1.13 : 0.96;
  const segmentThicknessScale = clamp(Math.sqrt(bmi / 23.2), 0.78, 1.36);

  // Cartilage resiliency & physiological aging factors (visual hair graying, mild kyphosis, sarcopenia)
  const cartilageAgeFactor = Number(
    clamp(1 + Math.max(0, a.ageYears - 30) * 0.0045, 1.0, 1.25).toFixed(3)
  );
  const ageGraying = Number(clamp((a.ageYears - 36) / 38, 0, 1).toFixed(3));
  const ageKyphosisRad = Number(
    (clamp((a.ageYears - 42) / 43, 0, 1) * ((10.5 * Math.PI) / 180)).toFixed(4)
  );
  const ageMuscleFactor = Number(
    clamp(1 - Math.max(0, a.ageYears - 40) * 0.0036, 0.84, 1.0).toFixed(3)
  );

  return {
    sex: a.sex,
    ageYears: a.ageYears,
    bmi,
    bmiCategory,
    qAngleDeg,
    femurLengthM,
    tibiaLengthM,
    leverFactor,
    aclFailureN,
    maxHrBpm,
    bmrKcalDay,
    heightScale,
    shoulderWidthScale,
    pelvisWidthScale,
    segmentThicknessScale,
    cartilageAgeFactor,
    ageGraying,
    ageKyphosisRad,
    ageMuscleFactor,
  };
}
