import { Eye, Layers, Maximize2, Zap } from 'lucide-react';
import { useCallback, useId, useMemo, useRef, type PointerEvent, type RefObject } from 'react';
import { getLoadColorHex, getLoadLevel, getLoadSymbol } from '../biomechanics/loadScale.ts';
import type {
  JointLoadResult,
  KneeBiomechanicsResult,
  KneeStructureId,
  Lang,
  ShoulderBiomechanicsResult,
  ShoulderStructureId,
  SportCycleSample,
} from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

interface LiveJointsOverlayProps {
  t: TranslationPack;
  lang: Lang;
  panelCollapsed: boolean;
  phase: number;
  cycleCurve: SportCycleSample[];
  kneeJointLoad: JointLoadResult;
  shoulderJointLoad: JointLoadResult;
  kneeBio: KneeBiomechanicsResult;
  shoulderBio: ShoulderBiomechanicsResult;
  kneeViewportRef: RefObject<HTMLDivElement | null>;
  shoulderViewportRef: RefObject<HTMLDivElement | null>;
  liveKneeXray: boolean;
  liveShoulderDeep: boolean;
  liveShoulderXray: boolean;
  onToggleLiveKneeXray: () => void;
  onToggleLiveShoulderDeep: () => void;
  onToggleLiveShoulderXray: () => void;
  onExpandKnee: () => void;
  onExpandShoulder: () => void;
  onScrubPhase: (phase01: number) => void;
  onSelectKneeStructure: (id: KneeStructureId) => void;
  onSelectShoulderStructure: (id: ShoulderStructureId) => void;
}

interface SparklineProps {
  values: number[];
  phases: number[];
  currentPhase: number;
  jumpPeakLabel: string;
  onScrubPhase: (phase01: number) => void;
}

function JointLoadSparkline({
  values,
  phases,
  currentPhase,
  jumpPeakLabel,
  onScrubPhase,
}: SparklineProps) {
  const gradId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef(false);

  const W = 220;
  const H = 26;
  const padY = 2.5;
  const plotH = H - padY * 2;

  const { linePath, areaPath, peakIdx, peakVal, peakPhase } = useMemo(() => {
    if (values.length < 2) {
      return { linePath: '', areaPath: '', peakIdx: 0, peakVal: 0, peakPhase: 0 };
    }
    let pIdx = 0;
    let pVal = -1;
    const pts: string[] = [];
    for (let i = 0; i < values.length; i += 1) {
      const x = (i / (values.length - 1)) * W;
      const clamped = Math.max(0, Math.min(100, values[i]));
      const y = padY + (1 - clamped / 100) * plotH;
      pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
      if (clamped > pVal) {
        pVal = clamped;
        pIdx = i;
      }
    }
    const line = pts.join(' ');
    const area = `${line} L${W},${H} L0,${H} Z`;
    return {
      linePath: line,
      areaPath: area,
      peakIdx: pIdx,
      peakVal: Math.round(pVal),
      peakPhase: phases[pIdx] ?? 0,
    };
  }, [values, phases, plotH]);

  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const el = svgRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 1) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onScrubPhase(ratio);
    },
    [onScrubPhase]
  );

  const handlePointerDown = (e: PointerEvent<SVGSVGElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubFromClientX(e.clientX);
  };

  const handlePointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    scrubFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const curPhaseClamped = ((currentPhase % 1) + 1) % 1;
  const curX = curPhaseClamped * W;
  const curSampleIdx = Math.min(
    values.length - 1,
    Math.max(0, Math.round(curPhaseClamped * (values.length - 1)))
  );
  const curVal = values[curSampleIdx] ?? 0;
  const curY = padY + (1 - Math.max(0, Math.min(100, curVal)) / 100) * plotH;
  const curColor = getLoadColorHex(getLoadLevel(curVal));
  const peakColor = getLoadColorHex(getLoadLevel(peakVal));
  const peakX = values.length > 1 ? (peakIdx / (values.length - 1)) * W : 0;
  const peakY = padY + (1 - Math.max(0, Math.min(100, peakVal)) / 100) * plotH;
  const y75 = padY + 0.25 * plotH;

  return (
    <div className="hidden lg:flex items-center gap-1.5 pb-1 mb-1 border-b border-slate-800/75">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="flex-1 h-[26px] rounded bg-[#070b13]/90 border border-slate-800/70 cursor-ew-resize touch-none"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1={H} x2="0" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22c55e" />
            <stop offset="48%" stopColor="#f59e0b" />
            <stop offset="78%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#f43f5e" />
          </linearGradient>
        </defs>

        {/* 75% high-load threshold line */}
        <line
          x1={0}
          y1={y75}
          x2={W}
          y2={y75}
          stroke="#ef4444"
          strokeOpacity="0.28"
          strokeWidth="0.8"
          strokeDasharray="3 3"
        />

        {/* Gradient fill & cycle curve */}
        <path d={areaPath} fill={`url(#${gradId})`} fillOpacity="0.18" />
        <path
          d={linePath}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Peak cycle dot */}
        <circle
          cx={peakX}
          cy={peakY}
          r="2.2"
          fill={peakColor}
          fillOpacity="0.85"
        />

        {/* Live moving playhead */}
        <line
          x1={curX}
          y1={0}
          x2={curX}
          y2={H}
          stroke="#e2e8f0"
          strokeOpacity="0.55"
          strokeWidth="1"
        />
        <circle
          cx={curX}
          cy={curY}
          r="2.9"
          fill={curColor}
          stroke="#f8fafc"
          strokeWidth="1.1"
        />
      </svg>

      <button
        type="button"
        onClick={() => onScrubPhase(peakPhase)}
        title={`${jumpPeakLabel}: ${peakVal}%`}
        className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-1 rounded bg-[#070b13] hover:bg-slate-800/90 border border-slate-800 hover:border-slate-600 text-[9.5px] font-mono font-semibold transition-colors cursor-pointer"
        style={{ color: peakColor }}
      >
        <Zap className="w-2.5 h-2.5 shrink-0" />
        <span>{peakVal}%</span>
      </button>
    </div>
  );
}

export function LiveJointsOverlay({
  t,
  lang,
  panelCollapsed,
  phase,
  cycleCurve,
  kneeJointLoad,
  shoulderJointLoad,
  kneeBio,
  shoulderBio,
  kneeViewportRef,
  shoulderViewportRef,
  liveKneeXray,
  liveShoulderDeep,
  liveShoulderXray,
  onToggleLiveKneeXray,
  onToggleLiveShoulderDeep,
  onToggleLiveShoulderXray,
  onExpandKnee,
  onExpandShoulder,
  onScrubPhase,
  onSelectKneeStructure,
  onSelectShoulderStructure,
}: LiveJointsOverlayProps) {
  const acl = kneeBio.ligaments.acl;
  const pcl = kneeBio.ligaments.pcl;
  const kneeLoadColor = getLoadColorHex(kneeJointLoad.level);
  const aclColor = getLoadColorHex(acl.level);
  const pclColor = getLoadColorHex(pcl.level);
  const maxMenMpa = Math.max(
    kneeBio.medialMeniscusPressureMpa,
    kneeBio.lateralMeniscusPressureMpa
  );
  const menLevel = kneeBio.structureMetrics.medial_meniscus.level;
  const menColor = getLoadColorHex(menLevel);

  const supra = shoulderBio.cuff.supraspinatus;
  const supraColor = getLoadColorHex(supra.level);
  const impColor = getLoadColorHex(shoulderBio.impingementLevel);
  const labrumMetric = shoulderBio.structureMetrics.labrum;
  const labrumColor = getLoadColorHex(labrumMetric.level);
  const shLoadColor = getLoadColorHex(shoulderJointLoad.level);

  const kneeSeries = useMemo(
    () => cycleCurve.map((s) => s.joints.knee),
    [cycleCurve]
  );
  const shoulderSeries = useMemo(
    () => cycleCurve.map((s) => s.joints.shoulder),
    [cycleCurve]
  );
  const phaseSeries = useMemo(
    () => cycleCurve.map((s) => s.phase01),
    [cycleCurve]
  );

  const aclShort = lang === 'ru' ? 'ПКС' : 'ACL';
  const pclShort = lang === 'ru' ? 'ЗКС' : 'PCL';
  const tfjShort = lang === 'ru' ? 'ТФС/ПФС' : 'TFJ/PFJ';
  const menShort = lang === 'ru' ? 'Мениски' : 'Menisci';
  const supraShort = lang === 'ru' ? 'Надостн.' : 'Supra';
  const gapShort = lang === 'ru' ? 'Зазор' : 'Space';
  const ghShort = lang === 'ru' ? 'ГПС' : 'GH';
  const labrumShort = lang === 'ru' ? 'Лабрум' : 'Labrum';
  const leftTag = lang === 'ru' ? 'Л' : 'L';
  const rightTag = lang === 'ru' ? 'П' : 'R';

  const kneeCardBorder =
    kneeJointLoad.loadPct >= 75
      ? 'border-rose-500/65 shadow-[0_0_24px_rgba(244,63,94,0.18)]'
      : kneeJointLoad.loadPct >= 45
        ? 'border-amber-400/50 shadow-2xl'
        : 'border-cyan-500/30 shadow-2xl';

  const shCardBorder =
    shoulderJointLoad.loadPct >= 75
      ? 'border-rose-500/65 shadow-[0_0_24px_rgba(244,63,94,0.18)]'
      : shoulderJointLoad.loadPct >= 45
        ? 'border-amber-400/50 shadow-2xl'
        : 'border-emerald-500/30 shadow-2xl';

  return (
    <div
      className={`pointer-events-none absolute z-10 ${
        panelCollapsed ? 'grid' : 'hidden lg:grid'
      } inset-x-2 bottom-9 h-[176px] grid-cols-2 gap-2 lg:inset-x-auto lg:left-auto lg:top-14 lg:bottom-3 lg:right-3 lg:h-auto lg:w-[308px] xl:w-[336px] lg:grid-cols-1 lg:grid-rows-2 lg:gap-2.5`}
    >
      {/* CARD 1: LIVE SYNCHRONIZED KNEE 3D */}
      <div
        className={`flex flex-col min-h-0 rounded-xl border overflow-hidden bg-transparent transition-colors duration-200 ${kneeCardBorder}`}
      >
        {/* Header Bar */}
        <div className="pointer-events-auto shrink-0 bg-[#0d131f]/92 backdrop-blur-md px-2 py-1 border-b border-slate-800/90 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse shrink-0"
              style={{ backgroundColor: kneeLoadColor }}
            />
            <span className="text-[11px] font-semibold text-slate-100 truncate">
              {t.modes.knee}
            </span>
            <span className="text-[10.5px] font-mono text-slate-300 shrink-0 tabular-nums">
              {Math.round(kneeBio.input.flexionDeg)}°
            </span>
            <span
              style={{
                color: kneeLoadColor,
                borderColor: `${kneeLoadColor}55`,
                backgroundColor: `${kneeLoadColor}18`,
              }}
              className="px-1.5 py-px rounded border text-[10px] font-mono font-bold shrink-0 tabular-nums"
            >
              {getLoadSymbol(kneeJointLoad.level)} {kneeJointLoad.loadPct}%
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleLiveKneeXray}
              title={t.overlays.xray}
              className={`hidden sm:inline-flex p-1 rounded border transition-colors cursor-pointer ${
                liveKneeXray
                  ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                  : 'bg-[#0b0f17] text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              <Eye className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onExpandKnee}
              title={t.overlays.expandFull}
              className="p-1 rounded bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-400/40 transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Transparent 3D Scissor Cutout Window */}
        <div ref={kneeViewportRef} className="relative flex-1 min-h-0">
          {/* L / R Live Asymmetry Micro-Pill */}
          <div className="hidden lg:flex items-center gap-1.5 absolute left-1.5 top-1 px-1.5 py-0.5 rounded bg-[#0b0f17]/75 backdrop-blur-sm border border-slate-800/70 text-[9px] font-mono tabular-nums">
            <span style={{ color: getLoadColorHex(kneeJointLoad.leftLevel) }}>
              {leftTag} {kneeJointLoad.leftPct}%
            </span>
            <span className="text-slate-600">|</span>
            <span style={{ color: getLoadColorHex(kneeJointLoad.rightLevel) }}>
              {rightTag} {kneeJointLoad.rightPct}%
            </span>
          </div>
          <div className="hidden lg:block absolute right-1.5 bottom-1 px-1.5 py-0.5 rounded bg-[#0b0f17]/70 text-[9px] text-slate-400 font-mono">
            360°
          </div>
        </div>

        {/* Clinical Live Metrics + Interactive Cycle Sparkline Footer */}
        <div className="pointer-events-auto shrink-0 bg-[#0d131f]/94 backdrop-blur-md px-2 py-1 border-t border-slate-800/90">
          <JointLoadSparkline
            values={kneeSeries}
            phases={phaseSeries}
            currentPhase={phase}
            jumpPeakLabel={t.overlays.jumpPeak}
            onScrubPhase={onScrubPhase}
          />

          {/* Desktop 2x2 clickable tissue matrix */}
          <div className="hidden lg:grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => onSelectKneeStructure('acl')}
              className="flex items-center justify-between gap-1 text-left hover:bg-slate-800/60 rounded px-1 py-0.5 cursor-pointer"
            >
              <span className="text-slate-400">{aclShort}</span>
              <span style={{ color: aclColor }} className="font-mono font-semibold">
                {getLoadSymbol(acl.level)} {acl.strainPct}%
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectKneeStructure('pcl')}
              className="flex items-center justify-between gap-1 text-left hover:bg-slate-800/60 rounded px-1 py-0.5 cursor-pointer"
            >
              <span className="text-slate-400">{pclShort}</span>
              <span style={{ color: pclColor }} className="font-mono font-semibold">
                {getLoadSymbol(pcl.level)} {pcl.strainPct}%
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectKneeStructure('cartilage')}
              className="flex items-center justify-between gap-1 text-left hover:bg-slate-800/60 rounded px-1 py-0.5 cursor-pointer"
            >
              <span className="text-slate-400">{tfjShort}</span>
              <span className="font-mono text-slate-200">
                {kneeBio.tibiofemoralForceKn}/{kneeBio.patellofemoralForceKn}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectKneeStructure('medial_meniscus')}
              className="flex items-center justify-between gap-1 text-left hover:bg-slate-800/60 rounded px-1 py-0.5 cursor-pointer"
            >
              <span className="text-slate-400">{menShort}</span>
              <span style={{ color: menColor }} className="font-mono font-semibold">
                {maxMenMpa} MPa
              </span>
            </button>
          </div>

          {/* Mobile single-line summary */}
          <div className="flex lg:hidden items-center justify-between gap-1 text-[9px] font-mono">
            <span style={{ color: aclColor }} className="font-semibold truncate">
              {aclShort} {getLoadSymbol(acl.level)} {acl.strainPct}%
            </span>
            <span className="text-slate-300 shrink-0">
              {kneeBio.tibiofemoralForceKn} {t.controls.compUnit}
            </span>
          </div>
        </div>
      </div>

      {/* CARD 2: LIVE SYNCHRONIZED SHOULDER 3D */}
      <div
        className={`flex flex-col min-h-0 rounded-xl border overflow-hidden bg-transparent transition-colors duration-200 ${shCardBorder}`}
      >
        {/* Header Bar */}
        <div className="pointer-events-auto shrink-0 bg-[#0d131f]/92 backdrop-blur-md px-2 py-1 border-b border-slate-800/90 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-1.5 h-1.5 rounded-full animate-pulse shrink-0"
              style={{ backgroundColor: shLoadColor }}
            />
            <span className="text-[11px] font-semibold text-slate-100 truncate">
              {t.modes.shoulder}
            </span>
            <span className="text-[10.5px] font-mono text-slate-300 shrink-0 tabular-nums">
              {Math.round(shoulderBio.input.elevationDeg)}°
            </span>
            <span
              style={{
                color: shLoadColor,
                borderColor: `${shLoadColor}55`,
                backgroundColor: `${shLoadColor}18`,
              }}
              className="px-1.5 py-px rounded border text-[10px] font-mono font-bold shrink-0 tabular-nums"
            >
              {getLoadSymbol(shoulderJointLoad.level)} {shoulderJointLoad.loadPct}%
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleLiveShoulderDeep}
              title={t.overlays.deepLayer}
              className={`hidden sm:inline-flex p-1 rounded border transition-colors cursor-pointer ${
                liveShoulderDeep
                  ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60'
                  : 'bg-[#0b0f17] text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onToggleLiveShoulderXray}
              title={t.overlays.xray}
              className={`hidden sm:inline-flex p-1 rounded border transition-colors cursor-pointer ${
                liveShoulderXray
                  ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                  : 'bg-[#0b0f17] text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              <Eye className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onExpandShoulder}
              title={t.overlays.expandFull}
              className="p-1 rounded bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-400/40 transition-colors cursor-pointer"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Transparent 3D Scissor Cutout Window */}
        <div ref={shoulderViewportRef} className="relative flex-1 min-h-0">
          {/* L / R Live Asymmetry + Scapular Rhythm Micro-Pill */}
          <div className="hidden lg:flex items-center gap-1.5 absolute left-1.5 top-1 px-1.5 py-0.5 rounded bg-[#0b0f17]/75 backdrop-blur-sm border border-slate-800/70 text-[9px] font-mono tabular-nums">
            <span style={{ color: getLoadColorHex(shoulderJointLoad.leftLevel) }}>
              {leftTag} {shoulderJointLoad.leftPct}%
            </span>
            <span className="text-slate-600">|</span>
            <span style={{ color: getLoadColorHex(shoulderJointLoad.rightLevel) }}>
              {rightTag} {shoulderJointLoad.rightPct}%
            </span>
          </div>
          <div className="hidden lg:block absolute right-1.5 bottom-1 px-1.5 py-0.5 rounded bg-[#0b0f17]/70 text-[9px] text-slate-400 font-mono">
            360°
          </div>
        </div>

        {/* Clinical Live Metrics + Interactive Cycle Sparkline Footer */}
        <div className="pointer-events-auto shrink-0 bg-[#0d131f]/94 backdrop-blur-md px-2 py-1 border-t border-slate-800/90">
          <JointLoadSparkline
            values={shoulderSeries}
            phases={phaseSeries}
            currentPhase={phase}
            jumpPeakLabel={t.overlays.jumpPeak}
            onScrubPhase={onScrubPhase}
          />

          {/* Desktop 2x2 clickable tissue matrix */}
          <div className="hidden lg:grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => onSelectShoulderStructure('supraspinatus')}
              className="flex items-center justify-between gap-1 text-left hover:bg-slate-800/60 rounded px-1 py-0.5 cursor-pointer"
            >
              <span className="text-slate-400">{supraShort}</span>
              <span style={{ color: supraColor }} className="font-mono font-semibold">
                {getLoadSymbol(supra.level)} {supra.forceN} N
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectShoulderStructure('scapula')}
              className="flex items-center justify-between gap-1 text-left hover:bg-slate-800/60 rounded px-1 py-0.5 cursor-pointer"
            >
              <span className="text-slate-400">{gapShort}</span>
              <span style={{ color: impColor }} className="font-mono font-semibold">
                {getLoadSymbol(shoulderBio.impingementLevel)}{' '}
                {shoulderBio.subacromialSpaceMm.toFixed(1)} mm
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectShoulderStructure('glenoid')}
              className="flex items-center justify-between gap-1 text-left hover:bg-slate-800/60 rounded px-1 py-0.5 cursor-pointer"
            >
              <span className="text-slate-400">{ghShort}</span>
              <span className="font-mono text-slate-200">
                {shoulderBio.ghReactionKn} {t.controls.compUnit}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectShoulderStructure('labrum')}
              className="flex items-center justify-between gap-1 text-left hover:bg-slate-800/60 rounded px-1 py-0.5 cursor-pointer"
            >
              <span className="text-slate-400">{labrumShort}</span>
              <span style={{ color: labrumColor }} className="font-mono font-semibold">
                {getLoadSymbol(labrumMetric.level)} {shoulderBio.labrumStressPct}%
              </span>
            </button>
          </div>

          {/* Mobile single-line summary */}
          <div className="flex lg:hidden items-center justify-between gap-1 text-[9px] font-mono">
            <span style={{ color: impColor }} className="font-semibold truncate">
              {getLoadSymbol(shoulderBio.impingementLevel)}{' '}
              {shoulderBio.subacromialSpaceMm.toFixed(1)}mm
            </span>
            <span style={{ color: supraColor }} className="shrink-0">
              {supra.forceN} N
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
