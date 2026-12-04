import { evaluateKneeBiomechanics, sampleKneeFlexionCurve } from './knee.ts';
import {
  evaluateShoulderBiomechanics,
  sampleShoulderElevationCurve,
} from './shoulder.ts';
import { evaluateSportFrame, sampleSportCycleCurve } from './sports.ts';
import type {
  Anthropometry,
  KneeStateInput,
  Lang,
  ShoulderStateInput,
  SportId,
} from './types.ts';

function csvEscape(value: string | number): string {
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildSportCsv(
  sportId: SportId,
  intensityPct: number,
  anthropometry: Anthropometry,
  lang: Lang
): string {
  const samples = sampleSportCycleCurve(sportId, intensityPct, anthropometry, 21);
  const header =
    lang === 'ru'
      ? [
          'Спорт',
          'Пол',
          'Рост_см',
          'Вес_кг',
          'Возраст',
          'Интенсивность_%',
          'Фаза_%',
          'Реакция_опоры_Н',
          'Мощность_Вт',
          'Голеностоп_%',
          'Колено_%',
          'Тазобедренный_%',
          'Поясница_%',
          'Плечо_%',
          'Локоть_%',
        ]
      : [
          'Sport',
          'Sex',
          'Height_cm',
          'Weight_kg',
          'Age_yrs',
          'Intensity_pct',
          'Phase_pct',
          'GRF_N',
          'Power_W',
          'Ankle_pct',
          'Knee_pct',
          'Hip_pct',
          'Lumbar_pct',
          'Shoulder_pct',
          'Elbow_pct',
        ];

  const rows = [header.map(csvEscape).join(',')];

  for (const s of samples) {
    const frame = evaluateSportFrame(sportId, s.phase01, intensityPct, anthropometry);
    const row = [
      sportId,
      anthropometry.sex,
      anthropometry.heightCm,
      anthropometry.weightKg,
      anthropometry.ageYears,
      intensityPct,
      Math.round(s.phase01 * 100),
      frame.grfN,
      frame.powerW,
      s.joints.ankle,
      s.joints.knee,
      s.joints.hip,
      s.joints.lumbar,
      s.joints.shoulder,
      s.joints.elbow,
    ];
    rows.push(row.map(csvEscape).join(','));
  }

  return `\uFEFF${rows.join('\n')}`;
}

export function buildKneeCsv(
  kneeInput: KneeStateInput,
  anthropometry: Anthropometry,
  lang: Lang
): string {
  const samples = sampleKneeFlexionCurve(kneeInput, anthropometry, 29);
  const header =
    lang === 'ru'
      ? [
          'Активность',
          'Пол',
          'Рост_см',
          'Вес_кг',
          'Возраст',
          'Сгибание_град',
          'Винт_град',
          'Откат_бедра_мм',
          'Сжатие_ТФС_кН',
          'Сжатие_ПФС_кН',
          'ПКС_деформ_%',
          'ПКС_сила_Н',
          'ЗКС_деформ_%',
          'БКС_деформ_%',
          'МКС_деформ_%',
          'Мед_мениск_МПа',
          'Лат_мениск_МПа',
        ]
      : [
          'Activity',
          'Sex',
          'Height_cm',
          'Weight_kg',
          'Age_yrs',
          'Flexion_deg',
          'ScrewHome_deg',
          'FemoralRollback_mm',
          'TFJ_Force_kN',
          'PFJ_Force_kN',
          'ACL_Strain_pct',
          'ACL_Force_N',
          'PCL_Strain_pct',
          'MCL_Strain_pct',
          'LCL_Strain_pct',
          'MedMeniscus_MPa',
          'LatMeniscus_MPa',
        ];

  const rows = [header.map(csvEscape).join(',')];

  for (const s of samples) {
    const res = evaluateKneeBiomechanics(
      { ...kneeInput, flexionDeg: s.flexionDeg },
      anthropometry
    );
    const row = [
      kneeInput.activity,
      anthropometry.sex,
      anthropometry.heightCm,
      anthropometry.weightKg,
      anthropometry.ageYears,
      s.flexionDeg,
      res.screwHomeDeg.toFixed(1),
      res.femoralRollbackMm.toFixed(1),
      res.tibiofemoralForceKn,
      res.patellofemoralForceKn,
      res.ligaments.acl.strainPct,
      res.ligaments.acl.forceN,
      res.ligaments.pcl.strainPct,
      res.ligaments.mcl.strainPct,
      res.ligaments.lcl.strainPct,
      res.medialMeniscusPressureMpa,
      res.lateralMeniscusPressureMpa,
    ];
    rows.push(row.map(csvEscape).join(','));
  }

  return `\uFEFF${rows.join('\n')}`;
}

export function buildShoulderCsv(
  shoulderInput: ShoulderStateInput,
  anthropometry: Anthropometry,
  lang: Lang
): string {
  const samples = sampleShoulderElevationCurve(shoulderInput, anthropometry, 36);
  const header =
    lang === 'ru'
      ? [
          'Активность',
          'Пол',
          'Рост_см',
          'Вес_кг',
          'Возраст',
          'Плоскость_град',
          'Ротация_град',
          'Нагрузка_кг',
          'Подъём_град',
          'Плечо_GH_град',
          'Лопатка_ST_град',
          'Субакромиальный_зазор_мм',
          'Реакция_сустава_кН',
          'Компрессия_манжеты_Н',
          'Надостная_Н',
          'Подостная_Н',
          'Подлопаточная_Н',
          'Бицепс_дл_головка_Н',
          'Дельта_%МПС',
        ]
      : [
          'Activity',
          'Sex',
          'Height_cm',
          'Weight_kg',
          'Age_yrs',
          'Plane_deg',
          'AxialRot_deg',
          'ExternalLoad_kg',
          'Elevation_deg',
          'GH_Angle_deg',
          'Scapula_ST_deg',
          'Subacromial_Space_mm',
          'GH_Reaction_kN',
          'Cuff_Compression_N',
          'Supraspinatus_N',
          'Infraspinatus_N',
          'Subscapularis_N',
          'Biceps_LHB_N',
          'Deltoid_MVC_pct',
        ];

  const rows = [header.map(csvEscape).join(',')];

  for (const s of samples) {
    const res = evaluateShoulderBiomechanics(
      { ...shoulderInput, elevationDeg: s.elevationDeg },
      anthropometry
    );
    const row = [
      shoulderInput.activity,
      anthropometry.sex,
      anthropometry.heightCm,
      anthropometry.weightKg,
      anthropometry.ageYears,
      Math.round(shoulderInput.planeDeg),
      Math.round(shoulderInput.axialRotationDeg),
      shoulderInput.externalLoadKg.toFixed(1),
      s.elevationDeg,
      res.ghElevationDeg.toFixed(1),
      res.scapularUpwardRotDeg.toFixed(1),
      res.subacromialSpaceMm.toFixed(1),
      res.ghReactionKn,
      res.cuffCompressionN,
      res.cuff.supraspinatus.forceN,
      res.cuff.infraspinatus.forceN,
      res.cuff.subscapularis.forceN,
      res.bicepsTendonN,
      res.deltoidMvcPct,
    ];
    rows.push(row.map(csvEscape).join(','));
  }

  return `\uFEFF${rows.join('\n')}`;
}
