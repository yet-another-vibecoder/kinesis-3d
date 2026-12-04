import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ATHLETE_PROFILES,
  clampAnthropometry,
  computeDerivedAnthropometry,
} from '../src/biomechanics/anthropometry.ts';
import {
  buildKneeCsv,
  buildShoulderCsv,
  buildSportCsv,
} from '../src/biomechanics/csvExport.ts';
import {
  DEMO_DURATION_SEC,
  evaluateDemoFrame,
} from '../src/biomechanics/demoScript.ts';
import {
  evaluateKneeActivityCycle,
  evaluateKneeBiomechanics,
  KNEE_ACTIVITY_PRESETS,
  sampleKneeFlexionCurve,
} from '../src/biomechanics/knee.ts';
import {
  clampLoadPct,
  getLoadColorHex,
  getLoadLevel,
  getLoadSymbol,
  LOAD_COLOR_HIGH,
  LOAD_COLOR_LOW,
  LOAD_COLOR_MODERATE,
  LOAD_SYMBOL_HIGH,
  LOAD_SYMBOL_LOW,
  LOAD_SYMBOL_MODERATE,
  loadPctToRgb,
} from '../src/biomechanics/loadScale.ts';
import {
  evaluateShoulderActivityCycle,
  evaluateShoulderBiomechanics,
  sampleShoulderElevationCurve,
  SHOULDER_ACTIVITY_PRESETS,
} from '../src/biomechanics/shoulder.ts';
import {
  evaluateSportFrame,
  evaluateSportPose,
  getJointPreventionAdvice,
  sampleSportCycleCurve,
} from '../src/biomechanics/sports.ts';
import {
  JOINT_IDS,
  KNEE_ACTIVITY_IDS,
  KNEE_STRUCTURE_IDS,
  SHOULDER_ACTIVITY_IDS,
  SHOULDER_STRUCTURE_IDS,
  SPORT_IDS,
} from '../src/biomechanics/types.ts';

describe('loadScale (G-Y-R thresholds & symbols)', () => {
  it('classifies <45% as low (●), 45-74% as moderate (▲), >=75% as high (✖)', () => {
    assert.equal(getLoadLevel(0), 'low');
    assert.equal(getLoadLevel(44.9), 'low');
    assert.equal(getLoadLevel(45), 'moderate');
    assert.equal(getLoadLevel(74.9), 'moderate');
    assert.equal(getLoadLevel(75), 'high');
    assert.equal(getLoadLevel(100), 'high');

    assert.equal(getLoadSymbol('low'), LOAD_SYMBOL_LOW);
    assert.equal(getLoadSymbol('moderate'), LOAD_SYMBOL_MODERATE);
    assert.equal(getLoadSymbol('high'), LOAD_SYMBOL_HIGH);

    assert.equal(getLoadColorHex('low'), LOAD_COLOR_LOW);
    assert.equal(getLoadColorHex('moderate'), LOAD_COLOR_MODERATE);
    assert.equal(getLoadColorHex('high'), LOAD_COLOR_HIGH);
  });

  it('interpolates smooth RGB colors within [0, 1] and clamps invalid loads', () => {
    assert.equal(clampLoadPct(-20), 0);
    assert.equal(clampLoadPct(140), 100);
    assert.equal(clampLoadPct(Number.NaN), 0);

    const lowRgb = loadPctToRgb(10);
    const midRgb = loadPctToRgb(58);
    const highRgb = loadPctToRgb(90);
    for (const c of [...lowRgb, ...midRgb, ...highRgb]) {
      assert.ok(c >= 0 && c <= 1);
    }
    assert.ok(lowRgb[1] > lowRgb[0]); // green dominant
    assert.ok(highRgb[0] > highRgb[1]); // red dominant
  });
});

describe('anthropometry (sex, height, weight, age, profiles)', () => {
  it('clamps out-of-range inputs and computes all 4 quick profiles', () => {
    const clamped = clampAnthropometry({
      sex: 'female',
      heightCm: 999,
      weightKg: 10,
      ageYears: 120,
    });
    assert.equal(clamped.heightCm, 215);
    assert.equal(clamped.weightKg, 40);
    assert.equal(clamped.ageYears, 85);

    for (const p of Object.values(ATHLETE_PROFILES)) {
      const d = computeDerivedAnthropometry(p);
      assert.ok(d.bmi > 12 && d.bmi < 40);
      assert.ok(d.qAngleDeg > 10 && d.qAngleDeg < 22);
      assert.ok(d.aclFailureN > 900 && d.aclFailureN < 2400);
    }
  });

  it('models female higher Q-angle, lower ACL failure, and age-related decline', () => {
    const male = computeDerivedAnthropometry(ATHLETE_PROFILES.male_athlete);
    const female = computeDerivedAnthropometry(ATHLETE_PROFILES.female_athlete);
    const masters = computeDerivedAnthropometry(ATHLETE_PROFILES.masters_athlete);
    const tall = computeDerivedAnthropometry(ATHLETE_PROFILES.tall_athlete);

    assert.ok(female.qAngleDeg > male.qAngleDeg);
    assert.ok(female.aclFailureN < male.aclFailureN);
    assert.ok(female.pelvisWidthScale > male.pelvisWidthScale);
    assert.ok(male.shoulderWidthScale > female.shoulderWidthScale);

    assert.ok(masters.aclFailureN < male.aclFailureN);
    assert.ok(masters.maxHrBpm < male.maxHrBpm);
    assert.ok(masters.cartilageAgeFactor > male.cartilageAgeFactor);
    assert.equal(female.sex, 'female');
    assert.equal(male.sex, 'male');
    assert.ok(masters.ageGraying > male.ageGraying);
    assert.ok(masters.ageKyphosisRad > male.ageKyphosisRad);
    assert.ok(masters.ageMuscleFactor < male.ageMuscleFactor);

    assert.ok(tall.femurLengthM > male.femurLengthM);
    assert.ok(tall.leverFactor > male.leverFactor);
  });
});

describe('sports biomechanics (13 sports, poses, asymmetry, curves)', () => {
  it('evaluates all 13 sports with finite poses and true periodic continuity (0 vs 0.999)', () => {
    assert.equal(SPORT_IDS.length, 13);
    const athlete = ATHLETE_PROFILES.male_athlete;
    for (const sport of SPORT_IDS) {
      const p0 = evaluateSportPose(sport, 0);
      const pEnd = evaluateSportPose(sport, 0.999);
      assert.ok(Math.abs(p0.pelvisY - pEnd.pelvisY) < 0.02, `${sport} pelvisY wrap`);
      assert.ok(Math.abs(p0.rightKneeFlex - pEnd.rightKneeFlex) < 0.06, `${sport} knee wrap`);

      for (const ph of [0, 0.25, 0.5, 0.75, 0.99]) {
        const frame = evaluateSportFrame(sport, ph, 85, athlete);
        assert.ok(Number.isFinite(frame.grfN) && frame.grfN >= 0);
        assert.ok(Number.isFinite(frame.powerW) && frame.powerW > 0);
        assert.equal(frame.muscles.length, 4);
        assert.ok(frame.kneeTransfer.flexionDeg >= 5 && frame.kneeTransfer.flexionDeg <= 140);
        assert.ok(frame.shoulderTransfer.elevationDeg >= 10 && frame.shoulderTransfer.elevationDeg <= 175);
        for (const jId of JOINT_IDS) {
          const j = frame.joints[jId];
          assert.ok(j.loadPct >= 0 && j.loadPct <= 100);
          assert.ok(j.torqueNm >= 0 && j.compressionKn >= 0);
        }
      }
    }

    // Airborne jump shot has physically 0 N ground reaction force, landing has strong GRF!
    const bballAir = evaluateSportFrame('basketball', 0.48, 85, athlete);
    const bballLand = evaluateSportFrame('basketball', 0.78, 85, athlete);
    assert.equal(bballAir.grfN, 0);
    assert.ok(bballLand.grfN > 1500);

    // Natural biomechanics checks: squat dorsiflexion (+), swimming plantarflexion (-), running flight
    const squatBottom = evaluateSportPose('weightlifting', 0.5);
    assert.ok(squatBottom.leftAnkleDorsi > 0.25 && squatBottom.rightAnkleDorsi > 0.25);
    assert.ok(squatBottom.leftKneeFlex > 1.5 && squatBottom.rightKneeFlex > 1.5);

    const swimKick = evaluateSportPose('swimming', 0.25);
    assert.ok(swimKick.leftAnkleDorsi < -0.25 && swimKick.rightAnkleDorsi < -0.25);

    const runFlight = evaluateSportPose('running', 0.35);
    assert.ok(runFlight.airborneHeight > 0.03);

    // Exact biomechanical phase-label alignment across key sport events
    assert.equal(evaluateSportFrame('football', 0.48, 85, athlete).phaseIndex, 2);
    assert.equal(evaluateSportFrame('basketball', 0.48, 85, athlete).phaseIndex, 2);
    assert.equal(evaluateSportFrame('basketball', 0.69, 85, athlete).phaseIndex, 3);
    assert.equal(evaluateSportFrame('boxing', 0.18, 85, athlete).phaseIndex, 0);
    assert.equal(evaluateSportFrame('boxing', 0.48, 85, athlete).phaseIndex, 2);
    assert.equal(evaluateSportFrame('rowing', 0.35, 85, athlete).phaseIndex, 2);
    assert.equal(evaluateSportFrame('rowing', 0.60, 85, athlete).phaseIndex, 3);
    assert.equal(evaluateSportFrame('volleyball', 0.54, 85, athlete).phaseIndex, 2);

    // Continuous live sport-to-knee & sport-to-shoulder synchronization (zero L/R teleport or staircase!)
    for (const sport of SPORT_IDS) {
      let prevKnee = evaluateSportFrame(sport, 0, 85, athlete).kneeTransfer.flexionDeg;
      let prevSh = evaluateSportFrame(sport, 0, 85, athlete).shoulderTransfer.elevationDeg;
      for (let step = 1; step <= 100; step += 1) {
        const fr = evaluateSportFrame(sport, step / 100, 85, athlete);
        assert.ok(Math.abs(fr.kneeTransfer.flexionDeg - prevKnee) < 15, `${sport} knee jump`);
        assert.ok(Math.abs(fr.shoulderTransfer.elevationDeg - prevSh) < 25, `${sport} shoulder jump`);
        prevKnee = fr.kneeTransfer.flexionDeg;
        prevSh = fr.shoulderTransfer.elevationDeg;
      }
    }
  });

  it('produces independent L/R loads on asymmetric sports and scales with weight & intensity', () => {
    const light = { sex: 'male' as const, heightCm: 178, weightKg: 60, ageYears: 25 };
    const heavy = { sex: 'male' as const, heightCm: 178, weightKg: 105, ageYears: 25 };

    const footballStrike = evaluateSportFrame('football', 0.48, 90, light);
    assert.notEqual(
      footballStrike.joints.knee.leftPct,
      footballStrike.joints.knee.rightPct
    );

    const tennisServe = evaluateSportFrame('tennis', 0.55, 95, light);
    assert.ok(tennisServe.joints.shoulder.rightPct > tennisServe.joints.shoulder.leftPct);

    const lowIntensity = evaluateSportFrame('weightlifting', 0.5, 50, light);
    const highIntensity = evaluateSportFrame('weightlifting', 0.5, 105, light);
    assert.ok(highIntensity.joints.knee.loadPct > lowIntensity.joints.knee.loadPct);

    const heavyFrame = evaluateSportFrame('weightlifting', 0.5, 90, heavy);
    const lightFrame = evaluateSportFrame('weightlifting', 0.5, 90, light);
    assert.ok(heavyFrame.grfN > lightFrame.grfN);
    assert.ok(heavyFrame.joints.knee.compressionKn > lightFrame.joints.knee.compressionKn);
  });

  it('samples 51 cycle points and generates RU/EN joint prevention advice', () => {
    const curve = sampleSportCycleCurve('basketball', 90, ATHLETE_PROFILES.female_athlete, 51);
    assert.equal(curve.length, 51);
    assert.equal(curve[0].phase01, 0);
    assert.equal(curve[50].phase01, 1);

    const frame = evaluateSportFrame('basketball', 0.82, 95, ATHLETE_PROFILES.female_athlete);
    const ru = getJointPreventionAdvice('knee', 'basketball', frame.joints.knee, ATHLETE_PROFILES.female_athlete, 'ru');
    const en = getJointPreventionAdvice('knee', 'basketball', frame.joints.knee, ATHLETE_PROFILES.female_athlete, 'en');
    assert.ok(ru.explanation.length > 10 && ru.recommendation.length > 10);
    assert.ok(en.explanation.length > 10 && en.recommendation.length > 10);
  });
});

describe('knee clinical biomechanics (screw-home, rollback, ligaments, 15 structures)', () => {
  it('models screw-home locking near extension and monotonic posterior rollback 0..140 deg', () => {
    const a = ATHLETE_PROFILES.male_athlete;
    const ext = evaluateKneeBiomechanics({ ...KNEE_ACTIVITY_PRESETS.walk, flexionDeg: 0 }, a);
    const mid = evaluateKneeBiomechanics({ ...KNEE_ACTIVITY_PRESETS.walk, flexionDeg: 30 }, a);
    const deep = evaluateKneeBiomechanics({ ...KNEE_ACTIVITY_PRESETS.squat, flexionDeg: 130 }, a);

    assert.ok(ext.screwHomeDeg > 8);
    assert.equal(mid.screwHomeDeg, 0);
    assert.ok(ext.femoralRollbackMm < mid.femoralRollbackMm);
    assert.ok(mid.femoralRollbackMm < deep.femoralRollbackMm);
    assert.ok(deep.patellofemoralForceKn > ext.patellofemoralForceKn);
    assert.ok(deep.ligaments.pcl.strainPct > ext.ligaments.pcl.strainPct);
  });

  it('responds accurately to Lachman anterior shear, varus/valgus, and all 8 presets / 15 structures', () => {
    const a = ATHLETE_PROFILES.female_athlete;
    const lachman = evaluateKneeBiomechanics(KNEE_ACTIVITY_PRESETS.lachman, a);
    const walk = evaluateKneeBiomechanics(KNEE_ACTIVITY_PRESETS.walk, a);
    assert.ok(lachman.ligaments.acl.forceN > walk.ligaments.acl.forceN);
    assert.ok(lachman.anteriorTranslationMm > walk.anteriorTranslationMm);

    const valgus = evaluateKneeBiomechanics(
      { ...KNEE_ACTIVITY_PRESETS.landing, varusValgusDeg: 8 },
      a
    );
    const varus = evaluateKneeBiomechanics(
      { ...KNEE_ACTIVITY_PRESETS.landing, varusValgusDeg: -8 },
      a
    );
    assert.ok(valgus.ligaments.mcl.forceN > varus.ligaments.mcl.forceN);
    assert.ok(varus.ligaments.lcl.forceN > valgus.ligaments.lcl.forceN);
    assert.ok(varus.medialMeniscusPressureMpa > valgus.medialMeniscusPressureMpa);
    assert.ok(valgus.lateralMeniscusPressureMpa > varus.lateralMeniscusPressureMpa);

    for (const act of KNEE_ACTIVITY_IDS) {
      const cyc = evaluateKneeActivityCycle(act, 0.5);
      const res = evaluateKneeBiomechanics(cyc, a);
      for (const sId of KNEE_STRUCTURE_IDS) {
        assert.ok(res.structureMetrics[sId].loadPct >= 0 && res.structureMetrics[sId].loadPct <= 100);
      }
    }

    const curve = sampleKneeFlexionCurve(KNEE_ACTIVITY_PRESETS.squat, a, 29);
    assert.equal(curve.length, 29);
    assert.equal(curve[0].flexionDeg, 0);
    assert.equal(curve[28].flexionDeg, 140);

    // Continuous smooth flexion without integer staircase stutter
    const c1 = evaluateKneeActivityCycle('walk', 0.100);
    const c2 = evaluateKneeActivityCycle('walk', 0.104);
    assert.notEqual(c1.flexionDeg, c2.flexionDeg);

    // Safety factor honestly drops < 1.0x when ACL load exceeds failure threshold (never masked at 1.0!)
    const extremeAcl = evaluateKneeBiomechanics(
      {
        activity: 'landing',
        flexionDeg: 18,
        loadBw: 4.0,
        impactFactor: 2.2,
        anteriorShearN: 300,
        varusValgusDeg: 10,
        rotationDeg: -15,
      },
      ATHLETE_PROFILES.masters_athlete
    );
    assert.ok(extremeAcl.ligaments.acl.forceN > extremeAcl.ligaments.acl.failureN);
    assert.ok(extremeAcl.ligaments.acl.safetyFactor < 1.0);
  });
});

describe('shoulder clinical biomechanics (2:1 rhythm, subacromial clearance, cuff, 15 structures)', () => {
  it('models 2:1 scapulohumeral rhythm and painful-arc subacromial narrowing', () => {
    const a = ATHLETE_PROFILES.male_athlete;
    const low = evaluateShoulderBiomechanics(
      { ...SHOULDER_ACTIVITY_PRESETS.abduction, elevationDeg: 20, axialRotationDeg: 0 },
      a
    );
    const arcIR = evaluateShoulderBiomechanics(
      { ...SHOULDER_ACTIVITY_PRESETS.abduction, elevationDeg: 90, axialRotationDeg: -35 },
      a
    );
    const arcER = evaluateShoulderBiomechanics(
      { ...SHOULDER_ACTIVITY_PRESETS.abduction, elevationDeg: 90, axialRotationDeg: 55 },
      a
    );
    const high = evaluateShoulderBiomechanics(
      { ...SHOULDER_ACTIVITY_PRESETS.abduction, elevationDeg: 165, axialRotationDeg: 40 },
      a
    );

    assert.ok(high.scapularUpwardRotDeg > low.scapularUpwardRotDeg + 35);
    assert.ok(Math.abs(high.ghElevationDeg + high.scapularUpwardRotDeg - 165) < 1e-3);
    assert.ok(arcIR.subacromialSpaceMm < low.subacromialSpaceMm);
    assert.ok(arcER.subacromialSpaceMm > arcIR.subacromialSpaceMm);
    assert.ok(arcIR.impingementRiskPct > arcER.impingementRiskPct);
  });

  it('captures anterior-inferior IGHL/labrum load in throwing/apprehension and validates all 7 presets & 15 structures', () => {
    const a = ATHLETE_PROFILES.female_athlete;
    const rest = evaluateShoulderBiomechanics(
      { ...SHOULDER_ACTIVITY_PRESETS.abduction, elevationDeg: 15, axialRotationDeg: 0, externalLoadKg: 0 },
      a
    );
    const throwing = evaluateShoulderBiomechanics(SHOULDER_ACTIVITY_PRESETS.throwing, a);
    const appreh = evaluateShoulderBiomechanics(SHOULDER_ACTIVITY_PRESETS.apprehension, a);

    assert.ok(throwing.ghLigamentStrainPct > rest.ghLigamentStrainPct);
    assert.ok(appreh.ghLigamentStrainPct > rest.ghLigamentStrainPct);
    assert.ok(throwing.labrumStressPct > rest.labrumStressPct);

    for (const act of SHOULDER_ACTIVITY_IDS) {
      const cyc1 = evaluateShoulderActivityCycle(act, 0.25);
      const cyc2 = evaluateShoulderActivityCycle(act, 0.256);
      assert.ok(
        cyc1.elevationDeg !== cyc2.elevationDeg ||
          cyc1.axialRotationDeg !== cyc2.axialRotationDeg
      );
      const res = evaluateShoulderBiomechanics(cyc1, a);
      assert.ok(res.subacromialSpaceMm >= 3.5 && res.subacromialSpaceMm <= 13);
      for (const sId of SHOULDER_STRUCTURE_IDS) {
        assert.ok(
          res.structureMetrics[sId].loadPct >= 0 && res.structureMetrics[sId].loadPct <= 100
        );
      }
    }

    const curve = sampleShoulderElevationCurve(SHOULDER_ACTIVITY_PRESETS.scaption, a, 37);
    assert.equal(curve.length, 37);
    assert.equal(curve[0].elevationDeg, 0);
    assert.equal(curve[36].elevationDeg, 175);

    // Throwing cycle continuity across 0 <-> 1 boundary (zero axial rotation seam!)
    const throwStart = evaluateShoulderActivityCycle('throwing', 0.001);
    const throwEnd = evaluateShoulderActivityCycle('throwing', 0.999);
    assert.ok(Math.abs(throwStart.axialRotationDeg - throwEnd.axialRotationDeg) < 2.0);
  });
});

describe('demoScript & csvExport', () => {
  it('covers 5 acts across 20s and exports localized RU/EN CSV', () => {
    let sawShoulderAct = false;
    for (let s = 0; s <= DEMO_DURATION_SEC; s += 4) {
      const frRu = evaluateDemoFrame(Math.min(19.5, s + 0.5), 'ru');
      const frEn = evaluateDemoFrame(Math.min(19.5, s + 0.5), 'en');
      assert.ok(frRu.actTitle.length > 0 && frEn.actTitle.length > 0);
      if (frRu.mode === 'shoulder') sawShoulderAct = true;
    }
    assert.ok(sawShoulderAct);

    const sportCsvRu = buildSportCsv('football', 90, ATHLETE_PROFILES.male_athlete, 'ru');
    const sportCsvEn = buildSportCsv('football', 90, ATHLETE_PROFILES.male_athlete, 'en');
    assert.ok(sportCsvRu.includes('Реакция_опоры_Н'));
    assert.ok(sportCsvEn.includes('GRF_N'));

    const kneeCsvRu = buildKneeCsv(KNEE_ACTIVITY_PRESETS.squat, ATHLETE_PROFILES.female_athlete, 'ru');
    const kneeCsvEn = buildKneeCsv(KNEE_ACTIVITY_PRESETS.squat, ATHLETE_PROFILES.female_athlete, 'en');
    assert.ok(kneeCsvRu.includes('ПКС_деформ_%'));
    assert.ok(kneeCsvEn.includes('ACL_Strain_pct'));

    const shoulderCsvRu = buildShoulderCsv(
      SHOULDER_ACTIVITY_PRESETS.abduction,
      ATHLETE_PROFILES.male_athlete,
      'ru'
    );
    const shoulderCsvEn = buildShoulderCsv(
      SHOULDER_ACTIVITY_PRESETS.abduction,
      ATHLETE_PROFILES.male_athlete,
      'en'
    );
    assert.ok(shoulderCsvRu.includes('Субакромиальный_зазор_мм'));
    assert.ok(shoulderCsvRu.includes('Плоскость_град'));
    assert.ok(shoulderCsvEn.includes('Subacromial_Space_mm'));
    assert.ok(shoulderCsvEn.includes('Plane_deg'));
  });
});
