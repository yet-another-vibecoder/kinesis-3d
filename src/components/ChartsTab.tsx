import { Download } from 'lucide-react';
import { useMemo, type MouseEvent } from 'react';
import { sampleKneeFlexionCurve } from '../biomechanics/knee.ts';
import { getLoadColorHex, getLoadSymbol } from '../biomechanics/loadScale.ts';
import { sampleShoulderElevationCurve } from '../biomechanics/shoulder.ts';
import { sampleSportCycleCurve } from '../biomechanics/sports.ts';
import {
  JOINT_IDS,
  type Anthropometry,
  type JointId,
  type KneeBiomechanicsResult,
  type ShoulderBiomechanicsResult,
  type SportFrameMetrics,
  type ViewMode,
} from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

interface ChartsTabProps {
  t: TranslationPack;
  mode: ViewMode;
  sportMetrics: SportFrameMetrics;
  kneeBio: KneeBiomechanicsResult;
  shoulderBio: ShoulderBiomechanicsResult;
  anthropometry: Anthropometry;
  onScrubPhase: (phase: number) => void;
  onScrubFlexion: (flexionDeg: number) => void;
  onScrubElevation: (elevationDeg: number) => void;
  onExportCsv: () => void;
}

const JOINT_COLORS: Record<JointId, string> = {
  ankle: '#38bdf8',
  knee: '#22d3ee',
  hip: '#a78bfa',
  lumbar: '#f59e0b',
  shoulder: '#34d399',
  elbow: '#fb7185',
};

/** Exact SVG user-space X coordinate via inverse CTM (eliminates preserveAspectRatio offset!) */
function getSvgX(svg: SVGSVGElement, clientX: number, viewBoxW: number): number {
  const ctm = svg.getScreenCTM();
  if (ctm) {
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = 0;
    return pt.matrixTransform(ctm.inverse()).x;
  }
  const rect = svg.getBoundingClientRect();
  return ((clientX - rect.left) / Math.max(1, rect.width)) * viewBoxW;
}

export function ChartsTab({
  t,
  mode,
  sportMetrics,
  kneeBio,
  shoulderBio,
  anthropometry,
  onScrubPhase,
  onScrubFlexion,
  onScrubElevation,
  onExportCsv,
}: ChartsTabProps) {
  const W = 560;
  const H = 165;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 22;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  // Memoize expensive curve sampling per active mode so live playhead movement costs ~0 ms!
  const sportSamples = useMemo(
    () =>
      mode === 'whole-body'
        ? sampleSportCycleCurve(
            sportMetrics.sportId,
            sportMetrics.intensityPct,
            anthropometry,
            51
          )
        : [],
    [mode, sportMetrics.sportId, sportMetrics.intensityPct, anthropometry]
  );

  const kneeSamples = useMemo(
    () =>
      mode === 'knee'
        ? sampleKneeFlexionCurve(kneeBio.input, anthropometry, 29)
        : [],
    [
      mode,
      kneeBio.input.activity,
      Math.round(kneeBio.input.loadBw * 10),
      Math.round(kneeBio.input.impactFactor * 10),
      Math.round(kneeBio.input.anteriorShearN / 5),
      Math.round(kneeBio.input.varusValgusDeg * 2),
      Math.round(kneeBio.input.rotationDeg * 2),
      anthropometry,
    ]
  );

  const shoulderSamples = useMemo(
    () =>
      mode === 'shoulder'
        ? sampleShoulderElevationCurve(shoulderBio.input, anthropometry, 37)
        : [],
    [
      mode,
      shoulderBio.input.activity,
      Math.round(shoulderBio.input.planeDeg / 2),
      Math.round(shoulderBio.input.axialRotationDeg / 2),
      Math.round(shoulderBio.input.externalLoadKg * 2),
      Math.round(shoulderBio.input.angularVelocityFactor * 10),
      anthropometry,
    ]
  );

  if (mode === 'whole-body') {
    const samples = sportSamples;

    const xOf = (p: number) => padL + p * innerW;
    const yOf = (pct: number) => padT + innerH * (1 - pct / 100);

    const handleSvgClick = (e: MouseEvent<SVGSVGElement>) => {
      const relX = getSvgX(e.currentTarget, e.clientX, W);
      const norm = Math.max(0, Math.min(1, (relX - padL) / innerW));
      onScrubPhase(norm);
    };

    const y75 = yOf(75);
    const y45 = yOf(45);
    const cursorX = xOf(sportMetrics.phase01);

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Interactive SVG Cycle Chart */}
        <div className="lg:col-span-7 bg-[#0b0f17] border border-slate-800 rounded-xl p-2.5">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-slate-200">
              {t.charts.wholeBodyTitle}
            </span>
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-medium cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>{t.charts.downloadCsv}</span>
            </button>
          </div>

          <svg
            viewBox={`0 0 ${W} ${H}`}
            onClick={handleSvgClick}
            className="w-full h-36 cursor-crosshair select-none"
          >
            {/* Risk Bands: Red >= 75%, Yellow 45..75%, Green < 45% */}
            <rect x={padL} y={padT} width={innerW} height={y75 - padT} fill="rgba(239,68,68,0.10)" />
            <rect x={padL} y={y75} width={innerW} height={y45 - y75} fill="rgba(234,179,8,0.08)" />
            <rect x={padL} y={y45} width={innerW} height={padT + innerH - y45} fill="rgba(34,197,94,0.06)" />

            {[0, 45, 75, 100].map((v) => (
              <g key={v}>
                <line
                  x1={padL}
                  y1={yOf(v)}
                  x2={padL + innerW}
                  y2={yOf(v)}
                  stroke={v === 75 ? '#ef4444' : v === 45 ? '#eab308' : '#334155'}
                  strokeDasharray={v === 45 || v === 75 ? '4 3' : undefined}
                  strokeOpacity={0.55}
                />
                <text x={padL - 5} y={yOf(v) + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                  {v}%
                </text>
              </g>
            ))}

            {[0, 25, 50, 75, 100].map((p) => (
              <text
                key={p}
                x={xOf(p / 100)}
                y={H - 5}
                textAnchor="middle"
                fontSize="9"
                fill="#94a3b8"
              >
                {p}%
              </text>
            ))}

            {JOINT_IDS.map((jId) => {
              const d = samples
                .map((s, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(s.phase01).toFixed(1)},${yOf(s.joints[jId]).toFixed(1)}`)
                .join(' ');
              return (
                <path
                  key={jId}
                  d={d}
                  fill="none"
                  stroke={JOINT_COLORS[jId]}
                  strokeWidth={jId === 'knee' ? 2.2 : 1.5}
                />
              );
            })}

            {/* Current Phase Cursor */}
            <line
              x1={cursorX}
              y1={padT}
              x2={cursorX}
              y2={padT + innerH}
              stroke="#22d3ee"
              strokeWidth={1.6}
            />
          </svg>

          <div className="flex flex-wrap gap-2 mt-1">
            {JOINT_IDS.map((jId) => (
              <span key={jId} className="inline-flex items-center gap-1 text-[10px] text-slate-300">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: JOINT_COLORS[jId] }}
                />
                <span>{t.joints[jId]}</span>
              </span>
            ))}
          </div>
        </div>

        {/* L / R Asymmetry Matrix */}
        <div className="lg:col-span-5 bg-[#0b0f17] border border-slate-800 rounded-xl p-2.5">
          <div className="text-xs font-semibold text-slate-200 mb-2">
            {t.charts.asymmetryTitle}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr className="text-slate-400 border-b border-slate-800">
                  <th className="text-left py-1 font-medium">{t.charts.jointCol}</th>
                  <th className="text-right py-1 font-medium">{t.charts.leftCol}</th>
                  <th className="text-right py-1 font-medium">{t.charts.rightCol}</th>
                  <th className="text-right py-1 font-medium">{t.charts.diffCol}</th>
                </tr>
              </thead>
              <tbody>
                {JOINT_IDS.map((jId) => {
                  const j = sportMetrics.joints[jId];
                  const diff = Math.abs(j.leftPct - j.rightPct);
                  return (
                    <tr key={jId} className="border-b border-slate-800/50 last:border-0">
                      <td className="py-1 text-slate-200">{t.joints[jId]}</td>
                      <td
                        className="py-1 text-right font-mono font-semibold"
                        style={{ color: getLoadColorHex(j.leftLevel) }}
                      >
                        {getLoadSymbol(j.leftLevel)} {j.leftPct}%
                      </td>
                      <td
                        className="py-1 text-right font-mono font-semibold"
                        style={{ color: getLoadColorHex(j.rightLevel) }}
                      >
                        {getLoadSymbol(j.rightLevel)} {j.rightPct}%
                      </td>
                      <td className="py-1 text-right font-mono text-slate-300">
                        {diff}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'shoulder') {
    const xElev = (deg: number) => padL + (deg / 175) * innerW;
    const yPct = (pct: number) => padT + innerH * (1 - Math.min(1, pct / 100));
    const yGhKn = (kn: number) => padT + innerH * (1 - Math.min(1, kn / 4.0));
    const yClearMm = (mm: number) => padT + innerH * (1 - Math.min(1, mm / 14.0));

    const handleShoulderSvgClick = (e: MouseEvent<SVGSVGElement>) => {
      const relX = getSvgX(e.currentTarget, e.clientX, W);
      const deg = Math.round(Math.max(0, Math.min(175, ((relX - padL) / innerW) * 175)));
      onScrubElevation(deg);
    };

    const arcStartX = xElev(60);
    const arcEndX = xElev(120);
    const cursorX = xElev(shoulderBio.input.elevationDeg);

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Interactive SVG Elevation Chart (0..175 deg + Painful Arc 60..120 deg) */}
        <div className="lg:col-span-7 bg-[#0b0f17] border border-slate-800 rounded-xl p-2.5">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-semibold text-slate-200">
              {t.charts.shoulderTitle}
            </span>
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-medium cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>{t.charts.downloadCsv}</span>
            </button>
          </div>

          <svg
            viewBox={`0 0 ${W} ${H}`}
            onClick={handleShoulderSvgClick}
            className="w-full h-36 cursor-crosshair select-none"
          >
            {/* Painful Arc Impingement Zone (60..120 deg) */}
            <rect
              x={arcStartX}
              y={padT}
              width={arcEndX - arcStartX}
              height={innerH}
              fill="rgba(234,179,8,0.11)"
            />
            <line
              x1={arcStartX}
              y1={padT}
              x2={arcStartX}
              y2={padT + innerH}
              stroke="#eab308"
              strokeDasharray="3 3"
              strokeOpacity={0.45}
            />
            <line
              x1={arcEndX}
              y1={padT}
              x2={arcEndX}
              y2={padT + innerH}
              stroke="#eab308"
              strokeDasharray="3 3"
              strokeOpacity={0.45}
            />
            <text
              x={(arcStartX + arcEndX) * 0.5}
              y={padT + 10}
              textAnchor="middle"
              fontSize="8.5"
              fill="#eab308"
              fillOpacity={0.85}
            >
              60°–120°
            </text>

            {[0, 45, 75, 100].map((v) => (
              <g key={v}>
                <line
                  x1={padL}
                  y1={yPct(v)}
                  x2={padL + innerW}
                  y2={yPct(v)}
                  stroke={v === 75 ? '#ef4444' : v === 45 ? '#eab308' : '#334155'}
                  strokeDasharray={v === 45 || v === 75 ? '4 3' : undefined}
                  strokeOpacity={0.5}
                />
                <text x={padL - 4} y={yPct(v) + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                  {v}%
                </text>
              </g>
            ))}

            {[0, 45, 90, 135, 175].map((d) => (
              <text
                key={d}
                x={xElev(d)}
                y={H - 5}
                textAnchor="middle"
                fontSize="9"
                fill="#94a3b8"
              >
                {d}°
              </text>
            ))}

            {/* Dashed GH Reaction Force (kN) & Subacromial Clearance (mm) */}
            <path
              d={shoulderSamples
                .map((s, i) => `${i === 0 ? 'M' : 'L'}${xElev(s.elevationDeg).toFixed(1)},${yGhKn(s.ghReactionKn).toFixed(1)}`)
                .join(' ')}
              fill="none"
              stroke="#38bdf8"
              strokeDasharray="4 3"
              strokeWidth={1.7}
            />
            <path
              d={shoulderSamples
                .map((s, i) => `${i === 0 ? 'M' : 'L'}${xElev(s.elevationDeg).toFixed(1)},${yClearMm(s.subacromialSpaceMm).toFixed(1)}`)
                .join(' ')}
              fill="none"
              stroke="#22d3ee"
              strokeDasharray="3 3"
              strokeWidth={1.6}
            />

            {/* Cuff & Deltoid Load Curves */}
            <path
              d={shoulderSamples
                .map((s, i) => `${i === 0 ? 'M' : 'L'}${xElev(s.elevationDeg).toFixed(1)},${yPct(s.supraspinatusPct).toFixed(1)}`)
                .join(' ')}
              fill="none"
              stroke="#ef4444"
              strokeWidth={2.2}
            />
            <path
              d={shoulderSamples
                .map((s, i) => `${i === 0 ? 'M' : 'L'}${xElev(s.elevationDeg).toFixed(1)},${yPct(s.infraspinatusPct).toFixed(1)}`)
                .join(' ')}
              fill="none"
              stroke="#eab308"
              strokeWidth={1.7}
            />
            <path
              d={shoulderSamples
                .map((s, i) => `${i === 0 ? 'M' : 'L'}${xElev(s.elevationDeg).toFixed(1)},${yPct(s.subscapularisPct).toFixed(1)}`)
                .join(' ')}
              fill="none"
              stroke="#22c55e"
              strokeWidth={1.6}
            />
            <path
              d={shoulderSamples
                .map((s, i) => `${i === 0 ? 'M' : 'L'}${xElev(s.elevationDeg).toFixed(1)},${yPct(s.deltoidPct).toFixed(1)}`)
                .join(' ')}
              fill="none"
              stroke="#a78bfa"
              strokeWidth={1.6}
            />

            {/* Playhead Cursor */}
            <line
              x1={cursorX}
              y1={padT}
              x2={cursorX}
              y2={padT + innerH}
              stroke="#22d3ee"
              strokeWidth={1.6}
            />
          </svg>

          <div className="flex flex-wrap gap-2.5 mt-1 text-[10px] text-slate-300">
            <span className="text-red-400">― {t.shoulderStructures.supraspinatus.name}</span>
            <span className="text-yellow-400">― {t.shoulderStructures.infraspinatus.name}</span>
            <span className="text-green-400">― {t.shoulderStructures.subscapularis.name}</span>
            <span className="text-violet-400">― {t.shoulderStructures.deltoid.name}</span>
            <span className="text-sky-400">┄ {t.charts.ghForceLabel}</span>
            <span className="text-cyan-400">┄ {t.charts.clearanceLabel}</span>
          </div>
        </div>

        {/* Rotator Cuff Safety Factor Matrix */}
        <div className="lg:col-span-5 bg-[#0b0f17] border border-slate-800 rounded-xl p-2.5">
          <div className="text-xs font-semibold text-slate-200 mb-2">
            {t.charts.cuffTitle}
          </div>
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-slate-400 border-b border-slate-800">
                <th className="text-left py-1 font-medium">{t.charts.cuffCol}</th>
                <th className="text-right py-1 font-medium">MVC</th>
                <th className="text-right py-1 font-medium">{t.charts.forceCol}</th>
                <th className="text-right py-1 font-medium">{t.charts.safetyCol}</th>
              </tr>
            </thead>
            <tbody>
              {(
                ['supraspinatus', 'infraspinatus', 'subscapularis', 'teres_minor'] as const
              ).map((id) => {
                const c = shoulderBio.cuff[id];
                const col = getLoadColorHex(c.level);
                return (
                  <tr key={id} className="border-b border-slate-800/50 last:border-0">
                    <td className="py-1.5 font-medium text-slate-200 truncate max-w-[140px]">
                      {t.shoulderStructures[id].name}
                    </td>
                    <td className="py-1.5 text-right font-mono" style={{ color: col }}>
                      {getLoadSymbol(c.level)} {c.mvcPct}%
                    </td>
                    <td className="py-1.5 text-right font-mono text-slate-300">
                      {c.forceN} N
                    </td>
                    <td
                      className={`py-1.5 text-right font-mono font-semibold ${
                        c.safetyFactor < 1
                          ? 'text-red-400'
                          : c.safetyFactor < 1.5
                            ? 'text-amber-300'
                            : 'text-cyan-300'
                      }`}
                    >
                      {c.safetyFactor}×
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Knee 3D Mode Charts (0..140 deg Forces & Ligament Strains + Safety Matrix)
  const xDeg = (deg: number) => padL + (deg / 140) * innerW;
  const maxVal = 14; // normalized scale for 0..14% strain & 0..7 kN (kN*2)
  const yStrain = (pct: number) => padT + innerH * (1 - Math.min(1, pct / maxVal));
  const yForceKn = (kn: number) => padT + innerH * (1 - Math.min(1, (kn * 2) / maxVal));

  const handleKneeSvgClick = (e: MouseEvent<SVGSVGElement>) => {
    const relX = getSvgX(e.currentTarget, e.clientX, W);
    const deg = Math.round(Math.max(0, Math.min(140, ((relX - padL) / innerW) * 140)));
    onScrubFlexion(deg);
  };

  const cursorDegX = xDeg(kneeBio.input.flexionDeg);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
      <div className="lg:col-span-7 bg-[#0b0f17] border border-slate-800 rounded-xl p-2.5">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-xs font-semibold text-slate-200">
            {t.charts.kneeTitle}
          </span>
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-medium cursor-pointer"
          >
            <Download className="w-3 h-3" />
            <span>{t.charts.downloadCsv}</span>
          </button>
        </div>

        <svg
          viewBox={`0 0 ${W} ${H}`}
          onClick={handleKneeSvgClick}
          className="w-full h-36 cursor-crosshair select-none"
        >
          {[0, 3.5, 7, 10.5, 14].map((v) => (
            <g key={v}>
              <line
                x1={padL}
                y1={yStrain(v)}
                x2={padL + innerW}
                y2={yStrain(v)}
                stroke="#334155"
                strokeOpacity={0.5}
              />
              <text x={padL - 4} y={yStrain(v) + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                {v}%
              </text>
            </g>
          ))}

          {[0, 35, 70, 105, 140].map((d) => (
            <text
              key={d}
              x={xDeg(d)}
              y={H - 5}
              textAnchor="middle"
              fontSize="9"
              fill="#94a3b8"
            >
              {d}°
            </text>
          ))}

          {/* TFJ & PFJ Force lines (dashed) */}
          <path
            d={kneeSamples
              .map((s, i) => `${i === 0 ? 'M' : 'L'}${xDeg(s.flexionDeg).toFixed(1)},${yForceKn(s.tibiofemoralForceKn).toFixed(1)}`)
              .join(' ')}
            fill="none"
            stroke="#38bdf8"
            strokeDasharray="4 3"
            strokeWidth={1.8}
          />
          <path
            d={kneeSamples
              .map((s, i) => `${i === 0 ? 'M' : 'L'}${xDeg(s.flexionDeg).toFixed(1)},${yForceKn(s.patellofemoralForceKn).toFixed(1)}`)
              .join(' ')}
            fill="none"
            stroke="#a78bfa"
            strokeDasharray="4 3"
            strokeWidth={1.6}
          />

          {/* 4 Ligament Strain Curves */}
          <path
            d={kneeSamples
              .map((s, i) => `${i === 0 ? 'M' : 'L'}${xDeg(s.flexionDeg).toFixed(1)},${yStrain(s.aclStrainPct).toFixed(1)}`)
              .join(' ')}
            fill="none"
            stroke="#ef4444"
            strokeWidth={2.2}
          />
          <path
            d={kneeSamples
              .map((s, i) => `${i === 0 ? 'M' : 'L'}${xDeg(s.flexionDeg).toFixed(1)},${yStrain(s.pclStrainPct).toFixed(1)}`)
              .join(' ')}
            fill="none"
            stroke="#eab308"
            strokeWidth={1.8}
          />
          <path
            d={kneeSamples
              .map((s, i) => `${i === 0 ? 'M' : 'L'}${xDeg(s.flexionDeg).toFixed(1)},${yStrain(s.mclStrainPct).toFixed(1)}`)
              .join(' ')}
            fill="none"
            stroke="#22c55e"
            strokeWidth={1.6}
          />
          <path
            d={kneeSamples
              .map((s, i) => `${i === 0 ? 'M' : 'L'}${xDeg(s.flexionDeg).toFixed(1)},${yStrain(s.lclStrainPct).toFixed(1)}`)
              .join(' ')}
            fill="none"
            stroke="#fb923c"
            strokeWidth={1.6}
          />

          <line
            x1={cursorDegX}
            y1={padT}
            x2={cursorDegX}
            y2={padT + innerH}
            stroke="#22d3ee"
            strokeWidth={1.6}
          />
        </svg>

        <div className="flex flex-wrap gap-2.5 mt-1 text-[10px] text-slate-300">
          <span className="text-red-400">― ACL</span>
          <span className="text-yellow-400">― PCL</span>
          <span className="text-green-400">― MCL</span>
          <span className="text-orange-400">― LCL</span>
          <span className="text-sky-400">┄ {t.charts.tfjLabel}</span>
          <span className="text-violet-400">┄ {t.charts.pfjLabel}</span>
        </div>
      </div>

      {/* Ligament Safety Factor Matrix */}
      <div className="lg:col-span-5 bg-[#0b0f17] border border-slate-800 rounded-xl p-2.5">
        <div className="text-xs font-semibold text-slate-200 mb-2">
          {t.charts.safetyTitle}
        </div>
        <table className="w-full text-[11px]">
          <thead>
            <tr className="text-slate-400 border-b border-slate-800">
              <th className="text-left py-1 font-medium">{t.charts.ligCol}</th>
              <th className="text-right py-1 font-medium">{t.charts.strainCol}</th>
              <th className="text-right py-1 font-medium">{t.charts.forceCol}</th>
              <th className="text-right py-1 font-medium">{t.charts.safetyCol}</th>
            </tr>
          </thead>
          <tbody>
            {(['acl', 'pcl', 'mcl', 'lcl'] as const).map((id) => {
              const lig = kneeBio.ligaments[id];
              const col = getLoadColorHex(lig.level);
              return (
                <tr key={id} className="border-b border-slate-800/50 last:border-0">
                  <td className="py-1.5 font-semibold text-slate-200 uppercase">{id}</td>
                  <td className="py-1.5 text-right font-mono" style={{ color: col }}>
                    {getLoadSymbol(lig.level)} {lig.strainPct}%
                  </td>
                  <td className="py-1.5 text-right font-mono text-slate-300">
                    {lig.forceN} N
                  </td>
                  <td
                    className={`py-1.5 text-right font-mono font-semibold ${
                      lig.safetyFactor < 1
                        ? 'text-red-400'
                        : lig.safetyFactor < 1.5
                          ? 'text-amber-300'
                          : 'text-cyan-300'
                    }`}
                  >
                    {lig.safetyFactor}×
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
