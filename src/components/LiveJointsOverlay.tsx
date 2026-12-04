import { Eye, Layers, Maximize2 } from 'lucide-react';
import type { RefObject } from 'react';
import { getLoadColorHex, getLoadLevel, getLoadSymbol } from '../biomechanics/loadScale.ts';
import type {
  KneeBiomechanicsResult,
  KneeStructureId,
  Lang,
  ShoulderBiomechanicsResult,
  ShoulderStructureId,
} from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

interface LiveJointsOverlayProps {
  t: TranslationPack;
  lang: Lang;
  panelCollapsed: boolean;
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
  onSelectKneeStructure: (id: KneeStructureId) => void;
  onSelectShoulderStructure: (id: ShoulderStructureId) => void;
}

export function LiveJointsOverlay({
  t,
  lang,
  panelCollapsed,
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
  onSelectKneeStructure,
  onSelectShoulderStructure,
}: LiveJointsOverlayProps) {
  const acl = kneeBio.ligaments.acl;
  const pcl = kneeBio.ligaments.pcl;
  const kneePeakLevel = getLoadLevel(kneeBio.peakLoadPct);
  const kneePeakColor = getLoadColorHex(kneePeakLevel);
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
  const shPeakLevel = getLoadLevel(shoulderBio.peakLoadPct);
  const shPeakColor = getLoadColorHex(shPeakLevel);

  const aclShort = lang === 'ru' ? 'ПКС' : 'ACL';
  const pclShort = lang === 'ru' ? 'ЗКС' : 'PCL';
  const tfjShort = lang === 'ru' ? 'ТФС/ПФС' : 'TFJ/PFJ';
  const menShort = lang === 'ru' ? 'Мениски' : 'Menisci';
  const supraShort = lang === 'ru' ? 'Надостн.' : 'Supra';
  const gapShort = lang === 'ru' ? 'Зазор' : 'Space';
  const ghShort = lang === 'ru' ? 'ГПС' : 'GH';
  const labrumShort = lang === 'ru' ? 'Лабрум' : 'Labrum';

  return (
    <div
      className={`pointer-events-none absolute z-10 ${
        panelCollapsed ? 'grid' : 'hidden lg:grid'
      } inset-x-2 bottom-9 h-[176px] grid-cols-2 gap-2 lg:inset-x-auto lg:left-auto lg:top-14 lg:bottom-3 lg:right-3 lg:h-auto lg:w-[306px] xl:w-[332px] lg:grid-cols-1 lg:grid-rows-2 lg:gap-2.5`}
    >
      {/* CARD 1: LIVE SYNCHRONIZED KNEE 3D */}
      <div className="flex flex-col min-h-0 rounded-xl border border-cyan-500/30 shadow-2xl overflow-hidden bg-transparent">
        {/* Header Bar */}
        <div className="pointer-events-auto shrink-0 bg-[#0d131f]/90 backdrop-blur-md px-2 py-1 border-b border-slate-800/90 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />
            <span className="text-[11px] font-semibold text-slate-100 truncate">
              {t.modes.knee}
            </span>
            <span
              style={{ color: kneePeakColor }}
              className="text-[11px] font-mono font-bold shrink-0"
            >
              {Math.round(kneeBio.input.flexionDeg)}°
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
          <div className="hidden lg:block absolute right-1.5 bottom-1 px-1.5 py-0.5 rounded bg-[#0b0f17]/70 text-[9px] text-slate-400 font-mono">
            360°
          </div>
        </div>

        {/* Clinical Live Metrics Footer */}
        <div className="pointer-events-auto shrink-0 bg-[#0d131f]/92 backdrop-blur-md px-2 py-1 border-t border-slate-800/90">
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
      <div className="flex flex-col min-h-0 rounded-xl border border-emerald-500/30 shadow-2xl overflow-hidden bg-transparent">
        {/* Header Bar */}
        <div className="pointer-events-auto shrink-0 bg-[#0d131f]/90 backdrop-blur-md px-2 py-1 border-b border-slate-800/90 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="text-[11px] font-semibold text-slate-100 truncate">
              {t.modes.shoulder}
            </span>
            <span
              style={{ color: shPeakColor }}
              className="text-[11px] font-mono font-bold shrink-0"
            >
              {Math.round(shoulderBio.input.elevationDeg)}°
            </span>
            <span className="hidden xl:inline text-[9px] text-slate-400 font-mono truncate">
              GH {Math.round(shoulderBio.ghElevationDeg)}°/ST{' '}
              {Math.round(shoulderBio.scapularUpwardRotDeg)}°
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
          <div className="hidden lg:block absolute right-1.5 bottom-1 px-1.5 py-0.5 rounded bg-[#0b0f17]/70 text-[9px] text-slate-400 font-mono">
            360°
          </div>
        </div>

        {/* Clinical Live Metrics Footer */}
        <div className="pointer-events-auto shrink-0 bg-[#0d131f]/92 backdrop-blur-md px-2 py-1 border-t border-slate-800/90">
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
