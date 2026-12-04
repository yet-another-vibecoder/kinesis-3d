import { ArrowRight, Pause, Play } from 'lucide-react';
import { getLoadColorHex, getLoadSymbol } from '../biomechanics/loadScale.ts';
import { SPORT_IDS } from '../biomechanics/sports.ts';
import {
  JOINT_IDS,
  type JointId,
  type JointSide,
  type Lang,
  type SportFrameMetrics,
  type SportId,
} from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

interface SportsTabProps {
  t: TranslationPack;
  lang: Lang;
  sportId: SportId;
  phase: number;
  intensityPct: number;
  playing: boolean;
  speed: number;
  metrics: SportFrameMetrics;
  selectedJoint: { id: JointId; side: JointSide } | null;
  onSelectSport: (id: SportId) => void;
  onPhaseChange: (phase: number) => void;
  onIntensityChange: (intensity: number) => void;
  onTogglePlay: () => void;
  onSpeedChange: (speed: number) => void;
  onSelectJoint: (jointId: JointId) => void;
  onTransferToKnee: () => void;
  onTransferToShoulder: () => void;
}

export function SportsTab({
  t,
  lang,
  sportId,
  phase,
  intensityPct,
  playing,
  speed,
  metrics,
  selectedJoint,
  onSelectSport,
  onPhaseChange,
  onIntensityChange,
  onTogglePlay,
  onSpeedChange,
  onSelectJoint,
  onTransferToKnee,
  onTransferToShoulder,
}: SportsTabProps) {
  const sportTr = t.sports[sportId];
  const phaseTitle = sportTr.phases[metrics.phaseIndex] ?? sportTr.phases[0];

  return (
    <div className="space-y-2">
      {/* 10 Sport Subtabs */}
      <div className="flex flex-wrap gap-1.5">
        {SPORT_IDS.map((id) => {
          const active = id === sportId;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectSport(id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'bg-[#0b0f17] text-slate-300 border border-slate-800 hover:border-slate-700'
              }`}
            >
              {t.sports[id].name}
            </button>
          );
        })}
      </div>

      {/* Phase description + Playback + Sliders + 1-Click Knee & Shoulder 3D Transfers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-center bg-[#0b0f17]/80 border border-slate-800/80 rounded-xl p-2">
        <div className="lg:col-span-3 min-w-0">
          <div className="text-[11px] text-cyan-400 font-semibold truncate">
            {sportTr.name} — {sportTr.subtitle}
          </div>
          <div className="text-xs text-slate-200 mt-0.5 truncate">
            {t.controls.phaseLabel}: {phaseTitle}
          </div>
        </div>

        <div className="lg:col-span-3 flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? t.controls.pause : t.controls.play}</span>
          </button>

          <div className="flex items-center bg-[#0d131f] border border-slate-800 rounded-lg p-0.5 shrink-0">
            {[0.5, 1, 1.5, 2].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onSpeedChange(sp)}
                className={`px-1.5 py-1 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  speed === sp
                    ? 'bg-slate-700 text-cyan-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {sp}×
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3 grid grid-cols-2 gap-3">
          <div>
            <div className="flex justify-between text-[11px] text-slate-300 mb-1">
              <span>{t.controls.cyclePhase}</span>
              <span className="text-cyan-300 font-mono">{Math.round(phase * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(phase * 100)}
              onChange={(e) => onPhaseChange(Number(e.target.value) / 100)}
              className="w-full clinical-range"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] text-slate-300 mb-1">
              <span>{t.controls.intensity}</span>
              <span className="text-cyan-300 font-mono">{intensityPct}%</span>
            </div>
            <input
              type="range"
              min={40}
              max={110}
              value={intensityPct}
              onChange={(e) => onIntensityChange(Number(e.target.value))}
              className="w-full clinical-range"
            />
          </div>
        </div>

        <div className="lg:col-span-3 flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onTransferToKnee}
            className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-cyan-500/25 to-sky-500/25 hover:from-cyan-500/35 hover:to-sky-500/35 text-cyan-200 border border-cyan-400/50 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
          >
            <span>{t.controls.toKnee3D}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
          <button
            type="button"
            onClick={onTransferToShoulder}
            className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-500/20 to-cyan-500/25 hover:from-emerald-500/30 hover:to-cyan-500/35 text-emerald-200 border border-emerald-400/45 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap"
          >
            <span>{t.controls.toShoulder3D}</span>
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>

      {/* 6 Clickable Joint Cards + Biomechanical Totals + 4 Muscles */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
        <div className="lg:col-span-8">
          <div className="text-[11px] text-slate-400 mb-1.5">{t.controls.jointsTitle}</div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-1.5">
            {JOINT_IDS.map((jId) => {
              const j = metrics.joints[jId];
              const col = getLoadColorHex(j.level);
              const sym = getLoadSymbol(j.level);
              const isSel = selectedJoint?.id === jId;

              return (
                <button
                  key={jId}
                  type="button"
                  onClick={() => onSelectJoint(jId)}
                  className={`text-left rounded-xl p-2 border transition-all cursor-pointer ${
                    isSel
                      ? 'bg-cyan-500/15 border-cyan-400/60'
                      : 'bg-[#0b0f17] border-slate-800/90 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[11px]">
                    <span className="font-medium text-slate-200 truncate">
                      {t.joints[jId]}
                    </span>
                    <span style={{ color: col }} className="font-bold shrink-0">
                      {sym} {j.loadPct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden my-1.5">
                    <div
                      className="h-full rounded-full transition-all duration-150"
                      style={{ width: `${j.loadPct}%`, backgroundColor: col }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>
                      {j.torqueNm} {t.controls.torqueUnit}
                    </span>
                    <span>
                      {j.compressionKn} {t.controls.compUnit}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* GRF / Power / Energy + 4 Major Muscles */}
        <div className="lg:col-span-4 space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            <div className="bg-[#0b0f17] border border-slate-800/90 rounded-lg px-2 py-1.5">
              <div className="text-[10px] text-slate-400 truncate">
                {metrics.sportId === 'swimming' || metrics.sportId === 'breaststroke'
                  ? t.controls.waterThrustLabel
                  : metrics.sportId === 'cycling'
                    ? t.controls.pedalForceLabel
                    : metrics.sportId === 'rowing'
                      ? t.controls.rowingForceLabel
                      : t.controls.grfLabel}
              </div>
              <div className="text-xs font-semibold text-slate-100">
                {metrics.grfN} N
              </div>
              <div className="text-[10px] text-cyan-400">
                {metrics.grfBw} {t.controls.bwUnit}
              </div>
            </div>
            <div className="bg-[#0b0f17] border border-slate-800/90 rounded-lg px-2 py-1.5">
              <div className="text-[10px] text-slate-400 truncate">{t.controls.powerLabel}</div>
              <div className="text-xs font-semibold text-slate-100">
                {metrics.powerW} {t.controls.wattUnit}
              </div>
              <div className="text-[10px] text-slate-400">{metrics.estimatedHrBpm} bpm</div>
            </div>
            <div className="bg-[#0b0f17] border border-slate-800/90 rounded-lg px-2 py-1.5">
              <div className="text-[10px] text-slate-400 truncate">{t.controls.energyLabel}</div>
              <div className="text-xs font-semibold text-slate-100">
                {metrics.energyKcalH}
              </div>
              <div className="text-[10px] text-slate-400">{t.controls.kcalUnit}</div>
            </div>
          </div>

          <div className="bg-[#0b0f17] border border-slate-800/90 rounded-lg p-2 space-y-1">
            <div className="text-[10px] text-slate-400">{t.controls.musclesTitle}</div>
            {metrics.muscles.map((m) => {
              const col = getLoadColorHex(m.level);
              return (
                <div key={m.id} className="flex items-center gap-2 text-[11px]">
                  <span className="text-slate-300 truncate flex-1">
                    {lang === 'ru' ? m.nameRu : m.nameEn}
                  </span>
                  <div className="w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden shrink-0">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${m.mvcPct}%`, backgroundColor: col }}
                    />
                  </div>
                  <span className="w-8 text-right font-mono text-[10px]" style={{ color: col }}>
                    {m.mvcPct}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
