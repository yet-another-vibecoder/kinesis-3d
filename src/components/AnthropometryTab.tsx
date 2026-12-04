import {
  ANTHRO_LIMITS,
  ATHLETE_PROFILES,
  clampAnthropometry,
} from '../biomechanics/anthropometry.ts';
import type {
  Anthropometry,
  AthleteProfileId,
  DerivedAnthropometry,
} from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

interface AnthropometryTabProps {
  t: TranslationPack;
  anthropometry: Anthropometry;
  derived: DerivedAnthropometry;
  onChange: (next: Anthropometry) => void;
}

const PROFILE_IDS: AthleteProfileId[] = [
  'male_athlete',
  'female_athlete',
  'tall_athlete',
  'masters_athlete',
];

export function AnthropometryTab({
  t,
  anthropometry,
  derived,
  onChange,
}: AnthropometryTabProps) {
  const updateField = (patch: Partial<Anthropometry>) => {
    onChange(clampAnthropometry({ ...anthropometry, ...patch }));
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      {/* Left: Inputs & Quick Profiles */}
      <div className="lg:col-span-7 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400">{t.bodyPanel.profilesTitle}</span>
          <div className="flex flex-wrap gap-1.5">
            {PROFILE_IDS.map((pid) => (
              <button
                key={pid}
                type="button"
                onClick={() => onChange(ATHLETE_PROFILES[pid])}
                className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#0b0f17] hover:bg-cyan-500/15 text-slate-200 hover:text-cyan-200 border border-slate-800 hover:border-cyan-400/40 transition-colors cursor-pointer"
              >
                {t.profiles[pid]}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-[#0b0f17]/80 border border-slate-800/80 rounded-xl p-2.5">
          {/* Sex Switch */}
          <div>
            <div className="text-[11px] text-slate-400 mb-1.5">{t.bodyPanel.sexLabel}</div>
            <div className="grid grid-cols-2 bg-[#0d131f] p-0.5 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => updateField({ sex: 'male' })}
                className={`py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  anthropometry.sex === 'male'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {t.bodyPanel.male}
              </button>
              <button
                type="button"
                onClick={() => updateField({ sex: 'female' })}
                className={`py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  anthropometry.sex === 'female'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {t.bodyPanel.female}
              </button>
            </div>
          </div>

          {/* Height */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
              <span>{t.bodyPanel.heightLabel}</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={ANTHRO_LIMITS.heightMinCm}
                  max={ANTHRO_LIMITS.heightMaxCm}
                  value={anthropometry.heightCm}
                  onChange={(e) => updateField({ heightCm: Number(e.target.value) })}
                  className="w-14 bg-[#0d131f] border border-slate-700 rounded px-1.5 py-0.5 text-right text-cyan-300 font-mono text-xs"
                />
                <span className="text-slate-400">{t.bodyPanel.cm}</span>
              </div>
            </div>
            <input
              type="range"
              min={ANTHRO_LIMITS.heightMinCm}
              max={ANTHRO_LIMITS.heightMaxCm}
              value={anthropometry.heightCm}
              onChange={(e) => updateField({ heightCm: Number(e.target.value) })}
              className="w-full clinical-range"
            />
          </div>

          {/* Weight */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
              <span>{t.bodyPanel.weightLabel}</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={ANTHRO_LIMITS.weightMinKg}
                  max={ANTHRO_LIMITS.weightMaxKg}
                  value={anthropometry.weightKg}
                  onChange={(e) => updateField({ weightKg: Number(e.target.value) })}
                  className="w-14 bg-[#0d131f] border border-slate-700 rounded px-1.5 py-0.5 text-right text-cyan-300 font-mono text-xs"
                />
                <span className="text-slate-400">{t.bodyPanel.kg}</span>
              </div>
            </div>
            <input
              type="range"
              min={ANTHRO_LIMITS.weightMinKg}
              max={ANTHRO_LIMITS.weightMaxKg}
              value={anthropometry.weightKg}
              onChange={(e) => updateField({ weightKg: Number(e.target.value) })}
              className="w-full clinical-range"
            />
          </div>

          {/* Age */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
              <span>{t.bodyPanel.ageLabel}</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={ANTHRO_LIMITS.ageMinYears}
                  max={ANTHRO_LIMITS.ageMaxYears}
                  value={anthropometry.ageYears}
                  onChange={(e) => updateField({ ageYears: Number(e.target.value) })}
                  className="w-14 bg-[#0d131f] border border-slate-700 rounded px-1.5 py-0.5 text-right text-cyan-300 font-mono text-xs"
                />
                <span className="text-slate-400">{t.bodyPanel.yrs}</span>
              </div>
            </div>
            <input
              type="range"
              min={ANTHRO_LIMITS.ageMinYears}
              max={ANTHRO_LIMITS.ageMaxYears}
              value={anthropometry.ageYears}
              onChange={(e) => updateField({ ageYears: Number(e.target.value) })}
              className="w-full clinical-range"
            />
          </div>
        </div>
      </div>

      {/* Right: Live Derived Metrics Summary */}
      <div className="lg:col-span-5">
        <div className="text-[11px] text-slate-400 mb-1.5">{t.bodyPanel.summaryTitle}</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <div className="bg-[#0b0f17] border border-slate-800 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">{t.bodyPanel.bmi}</div>
            <div className="text-sm font-bold text-slate-100 mt-0.5">{derived.bmi}</div>
            <div className="text-[10px] text-cyan-400">
              {t.bmiCategories[derived.bmiCategory]}
            </div>
          </div>

          <div className="bg-[#0b0f17] border border-slate-800 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">{t.bodyPanel.qAngle}</div>
            <div className="text-sm font-bold text-cyan-300 mt-0.5">{derived.qAngleDeg}°</div>
            <div className="text-[10px] text-slate-400">
              {anthropometry.sex === 'female' ? t.bodyPanel.female : t.bodyPanel.male}
            </div>
          </div>

          <div className="bg-[#0b0f17] border border-slate-800 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">{t.bodyPanel.lever}</div>
            <div className="text-sm font-bold text-slate-100 mt-0.5">
              {derived.femurLengthM} m
            </div>
            <div className="text-[10px] text-slate-400">×{derived.leverFactor}</div>
          </div>

          <div className="bg-[#0b0f17] border border-slate-800 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">{t.bodyPanel.aclLimit}</div>
            <div className="text-sm font-bold text-slate-100 mt-0.5">
              {derived.aclFailureN} N
            </div>
            <div className="text-[10px] text-slate-400">
              {anthropometry.ageYears} {t.bodyPanel.yrs}
            </div>
          </div>

          <div className="bg-[#0b0f17] border border-slate-800 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">{t.bodyPanel.maxHr}</div>
            <div className="text-sm font-bold text-slate-100 mt-0.5">
              {derived.maxHrBpm}
            </div>
            <div className="text-[10px] text-slate-400">{t.bodyPanel.bpm}</div>
          </div>

          <div className="bg-[#0b0f17] border border-slate-800 rounded-xl p-2">
            <div className="text-[10px] text-slate-400">{t.bodyPanel.bmr}</div>
            <div className="text-sm font-bold text-slate-100 mt-0.5">
              {derived.bmrKcalDay}
            </div>
            <div className="text-[10px] text-slate-400">{t.bodyPanel.kcalDay}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
