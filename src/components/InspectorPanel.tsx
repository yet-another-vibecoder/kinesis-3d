import { X } from 'lucide-react';
import { KNEE_STRUCTURES_META } from '../biomechanics/knee.ts';
import { getLoadColorHex, getLoadSymbol } from '../biomechanics/loadScale.ts';
import { SHOULDER_STRUCTURES_META } from '../biomechanics/shoulder.ts';
import { getJointPreventionAdvice } from '../biomechanics/sports.ts';
import type {
  Anthropometry,
  JointId,
  JointSide,
  KneeBiomechanicsResult,
  KneeStructureId,
  Lang,
  ShoulderBiomechanicsResult,
  ShoulderStructureId,
  SportFrameMetrics,
  ViewMode,
} from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

interface InspectorPanelProps {
  t: TranslationPack;
  lang: Lang;
  mode: ViewMode;
  sportMetrics: SportFrameMetrics;
  kneeBio: KneeBiomechanicsResult;
  shoulderBio: ShoulderBiomechanicsResult;
  anthropometry: Anthropometry;
  selectedJoint: { id: JointId; side: JointSide } | null;
  selectedKneeStructure: KneeStructureId | null;
  selectedShoulderStructure: ShoulderStructureId | null;
  onClose: () => void;
}

export function InspectorPanel({
  t,
  lang,
  mode,
  sportMetrics,
  kneeBio,
  shoulderBio,
  anthropometry,
  selectedJoint,
  selectedKneeStructure,
  selectedShoulderStructure,
  onClose,
}: InspectorPanelProps) {
  if (mode === 'whole-body' && !selectedJoint && !selectedKneeStructure && !selectedShoulderStructure) {
    return null;
  }
  if (mode === 'knee' && !selectedKneeStructure) return null;
  if (mode === 'shoulder' && !selectedShoulderStructure) return null;

  if (mode === 'whole-body' && selectedJoint && !selectedKneeStructure && !selectedShoulderStructure) {
    const j = sportMetrics.joints[selectedJoint.id];
    const advice = getJointPreventionAdvice(
      selectedJoint.id,
      sportMetrics.sportId,
      j,
      anthropometry,
      lang
    );
    const leftColor = getLoadColorHex(j.leftLevel);
    const rightColor = getLoadColorHex(j.rightLevel);

    return (
      <div className="pointer-events-auto w-full max-w-[322px] bg-[#0d131f]/95 backdrop-blur-md border border-cyan-500/35 rounded-xl p-2.5 shadow-2xl text-xs">
        <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-slate-800">
          <div>
            <div className="text-[10px] text-cyan-400 uppercase tracking-wider font-semibold">
              {t.inspector.titleJoint}
            </div>
            <div className="text-[13px] font-bold text-slate-100 leading-tight mt-0.5">
              {t.joints[j.id]}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.inspector.close}
            className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Left vs Right Bars */}
        <div className="space-y-1.5 mt-2">
          <div>
            <div className="flex justify-between text-[10.5px] mb-0.5">
              <span className="text-slate-300">{t.inspector.leftSide}</span>
              <span style={{ color: leftColor }} className="font-semibold">
                {getLoadSymbol(j.leftLevel)} {j.leftPct}%
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{ width: `${j.leftPct}%`, backgroundColor: leftColor }}
              />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[10.5px] mb-0.5">
              <span className="text-slate-300">{t.inspector.rightSide}</span>
              <span style={{ color: rightColor }} className="font-semibold">
                {getLoadSymbol(j.rightLevel)} {j.rightPct}%
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{ width: `${j.rightPct}%`, backgroundColor: rightColor }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5 mt-2">
          <div className="bg-[#0b0f17] rounded-lg px-2 py-1 border border-slate-800">
            <div className="text-[9.5px] text-slate-400">{t.inspector.torque}</div>
            <div className="text-[11.5px] font-semibold text-slate-100">
              {j.torqueNm} {t.controls.torqueUnit}
            </div>
          </div>
          <div className="bg-[#0b0f17] rounded-lg px-2 py-1 border border-slate-800">
            <div className="text-[9.5px] text-slate-400">{t.inspector.compression}</div>
            <div className="text-[11.5px] font-semibold text-slate-100">
              {j.compressionKn} {t.controls.compUnit}
            </div>
          </div>
        </div>

        <div className="mt-2 space-y-1.5 text-[10.5px] leading-snug">
          <div>
            <span className="text-cyan-400 font-semibold">{t.inspector.biomechanics}: </span>
            <span className="text-slate-300">{advice.explanation}</span>
          </div>
          <div className="bg-cyan-500/10 border border-cyan-500/25 rounded-lg p-1.5 text-slate-200">
            <span className="text-cyan-300 font-semibold">{t.inspector.prevention}: </span>
            {advice.recommendation}
          </div>
        </div>
      </div>
    );
  }

  // Knee or Shoulder 3D Tissue Inspector (works both in standalone modes AND live inside Whole-Body!)
  const isShoulder =
    mode === 'shoulder' ||
    (mode === 'whole-body' && selectedShoulderStructure !== null);
  const meta = isShoulder
    ? SHOULDER_STRUCTURES_META[selectedShoulderStructure!]
    : KNEE_STRUCTURES_META[selectedKneeStructure!];
  const metric = isShoulder
    ? shoulderBio.structureMetrics[selectedShoulderStructure!]
    : kneeBio.structureMetrics[selectedKneeStructure!];
  const tr = isShoulder
    ? t.shoulderStructures[selectedShoulderStructure!]
    : t.kneeStructures[selectedKneeStructure!];
  const titleLabel = isShoulder
    ? t.inspector.titleShoulderStructure
    : t.inspector.titleStructure;
  const loadColor = getLoadColorHex(metric.level);

  return (
    <div className="pointer-events-auto w-full max-w-[330px] bg-[#0d131f]/95 backdrop-blur-md border border-cyan-500/35 rounded-xl p-3 shadow-2xl text-xs">
      <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-800">
        <div>
          <div className="text-[10px] text-cyan-400 uppercase tracking-wider font-semibold">
            {titleLabel}
          </div>
          <div className="text-sm font-bold text-slate-100 mt-0.5">{tr.name}</div>
          <div className="text-[11px] italic text-slate-400">{meta.latinName}</div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.inspector.close}
          className="p-1 rounded-md text-slate-400 hover:text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2 mt-2.5">
        <div className="bg-[#0b0f17] rounded-lg px-2.5 py-1.5 border border-slate-800">
          <div className="text-[10px] text-slate-400">{t.inspector.youngModulus}</div>
          <div className="font-semibold text-slate-100">{meta.youngModulusMpa} MPa</div>
        </div>
        <div className="bg-[#0b0f17] rounded-lg px-2.5 py-1.5 border border-slate-800">
          <div className="text-[10px] text-slate-400">{t.inspector.currentLoad}</div>
          <div className="font-semibold flex items-center gap-1" style={{ color: loadColor }}>
            <span>{getLoadSymbol(metric.level)}</span>
            <span>{metric.primaryValue}</span>
            <span className="text-slate-400 text-[10px] font-normal">
              ({metric.secondaryValue})
            </span>
          </div>
        </div>
      </div>

      <div className="mt-2.5">
        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden mb-2">
          <div
            className="h-full rounded-full transition-all duration-150"
            style={{ width: `${metric.loadPct}%`, backgroundColor: loadColor }}
          />
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-2 text-[11px] leading-relaxed text-slate-300">
          <span className="text-cyan-300 font-semibold">{t.inspector.clinicalNote}: </span>
          {tr.clinicalNote}
        </div>
      </div>
    </div>
  );
}
