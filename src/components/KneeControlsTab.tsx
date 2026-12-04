import { ArrowLeft, Boxes, Eye, Pause, Play } from 'lucide-react';
import { KNEE_ACTIVITY_IDS, KNEE_STRUCTURE_IDS } from '../biomechanics/knee.ts';
import { getLoadColorHex, getLoadSymbol } from '../biomechanics/loadScale.ts';
import type {
  KneeActivityId,
  KneeBiomechanicsResult,
  KneeStateInput,
  KneeStructureId,
} from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

interface KneeControlsTabProps {
  t: TranslationPack;
  kneeInput: KneeStateInput;
  kneeBio: KneeBiomechanicsResult;
  playing: boolean;
  speed: number;
  xray: boolean;
  exploded: boolean;
  selectedStructure: KneeStructureId | null;
  onSelectActivity: (activity: KneeActivityId) => void;
  onUpdateInput: (patch: Partial<KneeStateInput>) => void;
  onTogglePlay: () => void;
  onSpeedChange: (speed: number) => void;
  onToggleXray: () => void;
  onToggleExploded: () => void;
  onSelectStructure: (id: KneeStructureId) => void;
  onReturnWholeBody: () => void;
}

export function KneeControlsTab({
  t,
  kneeInput,
  kneeBio,
  playing,
  speed,
  xray,
  exploded,
  selectedStructure,
  onSelectActivity,
  onUpdateInput,
  onTogglePlay,
  onSpeedChange,
  onToggleXray,
  onToggleExploded,
  onSelectStructure,
  onReturnWholeBody,
}: KneeControlsTabProps) {
  return (
    <div className="space-y-3">
      {/* 8 Activity Presets + X-Ray / Exploded / Return */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {KNEE_ACTIVITY_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectActivity(id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                kneeInput.activity === id
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/50'
                  : 'bg-[#0b0f17] text-slate-300 border border-slate-800 hover:border-slate-700'
              }`}
            >
              {t.kneeActivities[id]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleXray}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
              xray
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                : 'bg-[#0b0f17] text-slate-300 border-slate-800'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{t.kneePanel.xrayMode}</span>
          </button>
          <button
            type="button"
            onClick={onToggleExploded}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
              exploded
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                : 'bg-[#0b0f17] text-slate-300 border-slate-800'
            }`}
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>{t.kneePanel.explodedView}</span>
          </button>
          <button
            type="button"
            onClick={onReturnWholeBody}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t.controls.toWholeBody}</span>
          </button>
        </div>
      </div>

      {/* Kinematic Sliders + Playback */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5 bg-[#0b0f17]/80 border border-slate-800/80 rounded-xl p-2.5">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{playing ? t.controls.pause : t.controls.play}</span>
          </button>
          <div className="flex bg-[#0d131f] border border-slate-800 rounded-lg p-0.5 shrink-0">
            {[0.5, 1, 1.5, 2].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onSpeedChange(sp)}
                className={`px-1.5 py-1 rounded text-[10px] font-medium cursor-pointer whitespace-nowrap ${
                  speed === sp ? 'bg-slate-700 text-cyan-300' : 'text-slate-400'
                }`}
              >
                {sp}×
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 min-w-0">

        <div>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>{t.kneePanel.flexionDeg}</span>
            <span className="text-cyan-300 font-mono">{Math.round(kneeInput.flexionDeg)}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={140}
            value={Math.round(kneeInput.flexionDeg)}
            onChange={(e) => onUpdateInput({ flexionDeg: Number(e.target.value) })}
            className="w-full clinical-range"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>{t.kneePanel.loadBw}</span>
            <span className="text-cyan-300 font-mono">{kneeInput.loadBw.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0.3}
            max={4.0}
            step={0.1}
            value={Number(kneeInput.loadBw.toFixed(1))}
            onChange={(e) => onUpdateInput({ loadBw: Number(e.target.value) })}
            className="w-full clinical-range"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>{t.kneePanel.anteriorShearN}</span>
            <span className="text-cyan-300 font-mono">{Math.round(kneeInput.anteriorShearN)} N</span>
          </div>
          <input
            type="range"
            min={-200}
            max={300}
            step={5}
            value={Math.round(kneeInput.anteriorShearN)}
            onChange={(e) => onUpdateInput({ anteriorShearN: Number(e.target.value) })}
            className="w-full clinical-range"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>{t.kneePanel.varusValgusDeg}</span>
            <span className="text-cyan-300 font-mono">{kneeInput.varusValgusDeg.toFixed(1)}°</span>
          </div>
          <input
            type="range"
            min={-10}
            max={10}
            step={0.5}
            value={Number(kneeInput.varusValgusDeg.toFixed(1))}
            onChange={(e) => onUpdateInput({ varusValgusDeg: Number(e.target.value) })}
            className="w-full clinical-range"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px] text-slate-300 mb-1">
            <span>{t.kneePanel.rotationDeg}</span>
            <span className="text-cyan-300 font-mono">{kneeInput.rotationDeg.toFixed(1)}°</span>
          </div>
          <input
            type="range"
            min={-15}
            max={15}
            step={0.5}
            value={Number(kneeInput.rotationDeg.toFixed(1))}
            onChange={(e) => onUpdateInput({ rotationDeg: Number(e.target.value) })}
            className="w-full clinical-range"
          />
        </div>
        </div>
      </div>

      {/* 15 Clickable Anatomical Structures */}
      <div>
        <div className="text-[11px] text-slate-400 mb-1.5">
          {t.kneePanel.structuresTitle}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
          {KNEE_STRUCTURE_IDS.map((sId) => {
            const metric = kneeBio.structureMetrics[sId];
            const col = getLoadColorHex(metric.level);
            const sym = getLoadSymbol(metric.level);
            const isSel = selectedStructure === sId;
            return (
              <button
                key={sId}
                type="button"
                onClick={() => onSelectStructure(sId)}
                className={`text-left px-2.5 py-1.5 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                  isSel
                    ? 'bg-cyan-500/15 border-cyan-400/60'
                    : 'bg-[#0b0f17] border-slate-800/80 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-slate-200 truncate font-medium">
                    {t.kneeStructures[sId].name}
                  </span>
                  <span style={{ color: col }} className="font-bold shrink-0">
                    {sym}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                  {metric.primaryValue} · {metric.secondaryValue}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
