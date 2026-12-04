import { ATHLETE_PROFILES } from './anthropometry.ts';
import { KNEE_ACTIVITY_PRESETS } from './knee.ts';
import { SHOULDER_ACTIVITY_PRESETS } from './shoulder.ts';
import type { DemoFormat, DemoFrameState, Lang } from './types.ts';

export const DEMO_DURATION_SEC = 20;

export const DEMO_FORMATS: Record<
  DemoFormat,
  { id: DemoFormat; width: number; height: number; labelRu: string; labelEn: string }
> = {
  '1:1': {
    id: '1:1',
    width: 1080,
    height: 1080,
    labelRu: '1:1 Лента (1080×1080)',
    labelEn: '1:1 Feed (1080×1080)',
  },
  '9:16': {
    id: '9:16',
    width: 1080,
    height: 1920,
    labelRu: '9:16 Reels / Stories (1080×1920)',
    labelEn: '9:16 Reels / Stories (1080×1920)',
  },
  '16:9': {
    id: '16:9',
    width: 1280,
    height: 720,
    labelRu: '16:9 Широкий (1280×720)',
    labelEn: '16:9 Landscape (1280×720)',
  },
};

export function evaluateDemoFrame(timeSec: number, lang: Lang): DemoFrameState {
  const clamped = Math.max(0, Math.min(DEMO_DURATION_SEC, timeSec));
  const progress01 = clamped / DEMO_DURATION_SEC;
  const actIndex = Math.min(4, Math.floor(clamped / 4));
  const localT = (clamped - actIndex * 4) / 4; // 0..1 within act

  const defaultShoulder = SHOULDER_ACTIVITY_PRESETS.throwing;

  switch (actIndex) {
    case 0:
      return {
        timeSec: clamped,
        progress01,
        actIndex: 0,
        actTitle: lang === 'ru' ? 'Акт 1 · Футбол: удар и опора' : 'Act 1 · Football Kick & Plant',
        actSubtitle:
          lang === 'ru'
            ? 'Асимметричная нагрузка З–Ж–К в реальном времени'
            : 'Real-time asymmetric G-Y-R joint stress',
        mode: 'whole-body',
        sportId: 'football',
        phase01: localT,
        intensityPct: 95,
        anthropometry: ATHLETE_PROFILES.male_athlete,
        kneeInput: KNEE_ACTIVITY_PRESETS.landing,
        shoulderInput: defaultShoulder,
        xray: false,
        exploded: false,
        cameraAzimuthRad: -0.6 + localT * 1.1,
        cameraPolarRad: 1.32,
        cameraZoom: 1.0,
      };
    case 1:
      return {
        timeSec: clamped,
        progress01,
        actIndex: 1,
        actTitle:
          lang === 'ru'
            ? 'Акт 2 · Тяжёлая атлетика: присед'
            : 'Act 2 · Weightlifting Deep Squat',
        actSubtitle:
          lang === 'ru'
            ? 'Индивидуальная антропометрия (Женщина, 168 см, Q-угол)'
            : 'Custom Anthropometry (Female, 168 cm, Q-Angle)',
        mode: 'whole-body',
        sportId: 'weightlifting',
        phase01: localT,
        intensityPct: 100,
        anthropometry: ATHLETE_PROFILES.female_athlete,
        kneeInput: KNEE_ACTIVITY_PRESETS.squat,
        shoulderInput: defaultShoulder,
        xray: false,
        exploded: false,
        cameraAzimuthRad: 0.4 + localT * 0.9,
        cameraPolarRad: 1.25,
        cameraZoom: 1.04,
      };
    case 2:
      return {
        timeSec: clamped,
        progress01,
        actIndex: 2,
        actTitle:
          lang === 'ru'
            ? 'Акт 3 · Теннис: удар и вращение плеча'
            : 'Act 3 · Tennis Whip & Shoulder Torque',
        actSubtitle:
          lang === 'ru'
            ? 'Кинематическая цепь и переход в 1 клик к плечу'
            : 'Kinetic chain & 1-click transition to Shoulder 3D',
        mode: 'whole-body',
        sportId: 'tennis',
        phase01: 0.15 + localT * 0.75,
        intensityPct: 105,
        anthropometry: ATHLETE_PROFILES.tall_athlete,
        kneeInput: KNEE_ACTIVITY_PRESETS.landing,
        shoulderInput: defaultShoulder,
        xray: false,
        exploded: false,
        cameraAzimuthRad: -0.9 + localT * 1.4,
        cameraPolarRad: 1.35,
        cameraZoom: 0.98,
      };
    case 3:
      return {
        timeSec: clamped,
        progress01,
        actIndex: 3,
        actTitle:
          lang === 'ru'
            ? 'Акт 4 · Колено 3D: Рентген и ПКС'
            : 'Act 4 · Knee 3D: X-Ray & ACL Load',
        actSubtitle:
          lang === 'ru'
            ? 'Сгибание 0°–125°, мениски и механизм винта'
            : '0°–125° Flexion, Menisci & Screw-Home Kinematics',
        mode: 'knee',
        sportId: 'basketball',
        phase01: 0.8,
        intensityPct: 100,
        anthropometry: ATHLETE_PROFILES.female_athlete,
        kneeInput: {
          ...KNEE_ACTIVITY_PRESETS.landing,
          flexionDeg: 10 + localT * 115,
          anteriorShearN: 230 - localT * 140,
        },
        shoulderInput: defaultShoulder,
        xray: true,
        exploded: false,
        cameraAzimuthRad: 0.6 - localT * 1.2,
        cameraPolarRad: 1.38,
        cameraZoom: 1.05,
      };
    default:
      return {
        timeSec: clamped,
        progress01,
        actIndex: 4,
        actTitle:
          lang === 'ru'
            ? 'Акт 5 · Плечо 3D: Ротаторная манжета'
            : 'Act 5 · Shoulder 3D: Rotator Cuff & Rhythm',
        actSubtitle:
          lang === 'ru'
            ? 'Лопаточно-плечевой ритм 2:1, субакромиальный зазор и губа'
            : '2:1 Scapulohumeral Rhythm, Impingement Space & Labrum',
        mode: 'shoulder',
        sportId: 'tennis',
        phase01: 0.55,
        intensityPct: 100,
        anthropometry: ATHLETE_PROFILES.male_athlete,
        kneeInput: KNEE_ACTIVITY_PRESETS.squat,
        shoulderInput: {
          ...SHOULDER_ACTIVITY_PRESETS.abduction,
          elevationDeg: 25 + localT * 125,
          axialRotationDeg: -15 + localT * 85,
        },
        xray: false,
        exploded: false,
        cameraAzimuthRad: -0.65 + localT * 1.1,
        cameraPolarRad: 1.30,
        cameraZoom: 0.96,
      };
  }
}
