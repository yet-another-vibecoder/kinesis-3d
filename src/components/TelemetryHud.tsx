import { ChevronDown, ChevronUp } from 'lucide-react';
import { getLoadColorHex, getLoadSymbol } from '../biomechanics/loadScale.ts';
import type {
  KneeBiomechanicsResult,
  ShoulderBiomechanicsResult,
  SportFrameMetrics,
  ViewMode,
} from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

interface TelemetryHudProps {
  t: TranslationPack;
  mode: ViewMode;
  sportMetrics: SportFrameMetrics;
  kneeBio: KneeBiomechanicsResult;
  shoulderBio: ShoulderBiomechanicsResult;
  mobileExpanded: boolean;
  onToggleMobile: () => void;
}

export function TelemetryHud({
  t,
  mode,
  sportMetrics,
  kneeBio,
  shoulderBio,
  mobileExpanded,
  onToggleMobile,
}: TelemetryHudProps) {
  const peakJoint = sportMetrics.joints[sportMetrics.peakJointId];
  const peakColor = getLoadColorHex(peakJoint.level);
  const peakSymbol = getLoadSymbol(peakJoint.level);
  const kneeJoint = sportMetrics.joints.knee;
  const kneeColor = getLoadColorHex(kneeJoint.level);
  const shoulderJoint = sportMetrics.joints.shoulder;
  const shoulderColor = getLoadColorHex(shoulderJoint.level);
  const acl = kneeBio.ligaments.acl;
  const aclColor = getLoadColorHex(acl.level);
  const aclSymbol = getLoadSymbol(acl.level);
  const maxMenMpa = Math.max(
    kneeBio.medialMeniscusPressureMpa,
    kneeBio.lateralMeniscusPressureMpa
  );

  const impColor = getLoadColorHex(shoulderBio.impingementLevel);
  const impSymbol = getLoadSymbol(shoulderBio.impingementLevel);
  const supra = shoulderBio.cuff.supraspinatus;
  const supraColor = getLoadColorHex(supra.level);
  const supraSymbol = getLoadSymbol(supra.level);

  return (
    <div className="pointer-events-auto min-w-0 flex-1 md:flex-none md:max-w-[348px]">
      {/* Mobile Compact Single-Line Bar */}
      <div className="md:hidden bg-[#0d131f]/90 backdrop-blur-md border border-slate-800/90 rounded-lg px-2 py-1 shadow-lg">
        <div className="flex items-center justify-between gap-1.5 text-[10px]">
          {mode === 'whole-body' ? (
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span style={{ color: peakColor }} className="font-semibold truncate">
                {peakSymbol} {t.joints[peakJoint.id]} {peakJoint.loadPct}%
              </span>
              <span className="text-slate-500 shrink-0">·</span>
              <span className="text-slate-200 whitespace-nowrap shrink-0">
                {sportMetrics.grfBw}×
              </span>
            </div>
          ) : mode === 'knee' ? (
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span className="text-cyan-300 font-semibold whitespace-nowrap shrink-0">
                {Math.round(kneeBio.input.flexionDeg)}°
              </span>
              <span className="text-slate-500 shrink-0">·</span>
              <span style={{ color: aclColor }} className="font-semibold truncate">
                {aclSymbol} ACL {acl.strainPct}%
              </span>
              <span className="text-slate-500 shrink-0">·</span>
              <span className="text-slate-200 whitespace-nowrap shrink-0">
                {kneeBio.tibiofemoralForceKn} {t.controls.compUnit}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span className="text-cyan-300 font-semibold whitespace-nowrap shrink-0">
                {Math.round(shoulderBio.input.elevationDeg)}°
              </span>
              <span className="text-slate-500 shrink-0">·</span>
              <span style={{ color: impColor }} className="font-semibold truncate">
                {impSymbol} {shoulderBio.subacromialSpaceMm.toFixed(1)} mm
              </span>
              <span className="text-slate-500 shrink-0">·</span>
              <span className="text-slate-200 whitespace-nowrap shrink-0">
                {shoulderBio.ghReactionKn} {t.controls.compUnit}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleMobile}
            className="inline-flex items-center gap-0.5 text-cyan-300 font-medium shrink-0 cursor-pointer"
          >
            <span>{mobileExpanded ? t.hud.hide : t.hud.details}</span>
            {mobileExpanded ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>
        </div>
      </div>

      {/* Full 4-tile HUD (always visible on md+, toggled on mobile) */}
      <div
        className={`${
          mobileExpanded ? 'grid mt-1.5' : 'hidden md:grid'
        } grid-cols-2 gap-1.5 bg-[#0c1322]/82 backdrop-blur-xl border border-slate-700/60 rounded-xl p-2 shadow-[0_8px_32px_rgba(0,0,0,0.5)] tabular-nums`}
      >
        {mode === 'whole-body' ? (
          <>
            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.peakJoint}
              </div>
              <div className="text-xs font-semibold flex items-center gap-1 mt-0.5">
                <span style={{ color: peakColor }}>{peakSymbol}</span>
                <span className="text-slate-100 truncate">{t.joints[peakJoint.id]}</span>
                <span style={{ color: peakColor }}>{peakJoint.loadPct}%</span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {sportMetrics.sportId === 'swimming' || sportMetrics.sportId === 'breaststroke'
                  ? t.controls.waterThrustLabel
                  : sportMetrics.sportId === 'cycling'
                    ? t.controls.pedalForceLabel
                    : sportMetrics.sportId === 'rowing'
                      ? t.controls.rowingForceLabel
                      : t.hud.grf}
              </div>
              <div className="text-xs font-semibold text-slate-100 mt-0.5">
                {sportMetrics.grfN} N{' '}
                <span className="text-cyan-400">({sportMetrics.grfBw}×)</span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.kneeLoad}
              </div>
              <div className="text-xs font-semibold mt-0.5 flex items-center gap-1">
                <span style={{ color: kneeColor }}>
                  {getLoadSymbol(kneeJoint.level)} {kneeJoint.loadPct}%
                </span>
                <span className="text-slate-400 font-normal">
                  ({kneeJoint.compressionKn} {t.controls.compUnit})
                </span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.shoulderLoad}
              </div>
              <div className="text-xs font-semibold mt-0.5 flex items-center gap-1">
                <span style={{ color: shoulderColor }}>
                  {getLoadSymbol(shoulderJoint.level)} {shoulderJoint.loadPct}%
                </span>
                <span className="text-slate-400 font-normal">
                  ({shoulderJoint.compressionKn} {t.controls.compUnit})
                </span>
              </div>
            </div>
          </>
        ) : mode === 'knee' ? (
          <>
            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.flexion}
              </div>
              <div className="text-xs font-semibold text-cyan-300 mt-0.5">
                {Math.round(kneeBio.input.flexionDeg)}°{' '}
                <span className="text-[10px] text-slate-400 font-normal">
                  ({t.hud.screwHome} {kneeBio.screwHomeDeg.toFixed(1)}°)
                </span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.tfjComp}
              </div>
              <div className="text-xs font-semibold text-slate-100 mt-0.5">
                {kneeBio.tibiofemoralForceKn} {t.controls.compUnit}{' '}
                <span className="text-[10px] text-slate-400 font-normal">
                  ({kneeBio.femoralRollbackMm.toFixed(1)} mm)
                </span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.aclTension}
              </div>
              <div className="text-xs font-semibold mt-0.5 flex items-center gap-1">
                <span style={{ color: aclColor }}>
                  {aclSymbol} {acl.strainPct}%
                </span>
                <span className="text-slate-400 font-normal">({acl.forceN} N)</span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.meniscusPressure}
              </div>
              <div className="text-xs font-semibold text-slate-100 mt-0.5">
                {maxMenMpa} MPa
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.elevation}
              </div>
              <div className="text-xs font-semibold text-cyan-300 mt-0.5">
                {Math.round(shoulderBio.input.elevationDeg)}°{' '}
                <span className="text-[10px] text-slate-400 font-normal">
                  (GH {Math.round(shoulderBio.ghElevationDeg)}° / ST {Math.round(shoulderBio.scapularUpwardRotDeg)}°)
                </span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.subacromial}
              </div>
              <div className="text-xs font-semibold mt-0.5 flex items-center gap-1">
                <span style={{ color: impColor }}>
                  {impSymbol} {shoulderBio.subacromialSpaceMm.toFixed(1)} mm
                </span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.supraspinatus}
              </div>
              <div className="text-xs font-semibold mt-0.5 flex items-center gap-1">
                <span style={{ color: supraColor }}>
                  {supraSymbol} {supra.forceN} N
                </span>
                <span className="text-slate-400 font-normal">({supra.mvcPct}%)</span>
              </div>
            </div>

            <div className="bg-[#0b0f17]/80 rounded-lg px-2.5 py-1.5 border border-slate-800/70">
              <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                {t.hud.ghReaction}
              </div>
              <div className="text-xs font-semibold text-slate-100 mt-0.5">
                {shoulderBio.ghReactionKn} {t.controls.compUnit}{' '}
                <span className="text-[10px] text-slate-400 font-normal">
                  ({shoulderBio.cuffCompressionN} N)
                </span>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
