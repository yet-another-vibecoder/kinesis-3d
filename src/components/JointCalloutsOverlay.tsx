import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { getLoadColorHex, getLoadLevel, getLoadSymbol } from '../biomechanics/loadScale.ts';
import type { JointId, JointSide, Lang } from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

export interface ProjectedHeroJoint {
  visible: boolean;
  x: number;
  y: number;
  otherX: number;
  otherY: number;
  otherVisible: boolean;
  otherPct: number;
  side: 'left' | 'right';
  loadPct: number;
  leftPct: number;
  rightPct: number;
  angleDeg: number;
  compressionKn: number;
}

export interface HeroCalloutsFrame {
  stageW: number;
  stageH: number;
  rightSafeX: number;
  shoulder: ProjectedHeroJoint;
  knee: ProjectedHeroJoint;
}

export interface JointCalloutsHandle {
  updateFrame: (frame: HeroCalloutsFrame | null) => void;
}

interface JointCalloutsOverlayProps {
  t: TranslationPack;
  lang: Lang;
  visible: boolean;
  inspectorOpen: boolean;
  selectedJoint: { id: JointId; side: JointSide } | null;
  onSelectJoint: (id: 'shoulder' | 'knee', side: 'left' | 'right') => void;
}

const BADGE_W = 166;
const BADGE_H = 54;

/**
 * Zero-React-churn 60fps 3D-projected clinical callout overlay for Shoulder & Knee loads.
 * Draws hair-thin SVG leader elbows connecting directly to the moving 3D joints while keeping
 * floating telemetry badges smoothly stabilized outside the athlete silhouette and HUD regions.
 */
export const JointCalloutsOverlay = forwardRef<JointCalloutsHandle, JointCalloutsOverlayProps>(
  function JointCalloutsOverlay(
    { t, lang, visible, inspectorOpen, selectedJoint, onSelectJoint },
    ref
  ) {
    const rootRef = useRef<HTMLDivElement | null>(null);
    const svgRef = useRef<SVGSVGElement | null>(null);

    // Shoulder SVG + badge refs
    const shLineRef = useRef<SVGPolylineElement | null>(null);
    const shDotRef = useRef<SVGCircleElement | null>(null);
    const shPulseRef = useRef<SVGCircleElement | null>(null);
    const shOtherDotRef = useRef<SVGCircleElement | null>(null);
    const shBadgeRef = useRef<HTMLButtonElement | null>(null);
    const shSideRef = useRef<HTMLSpanElement | null>(null);
    const shPctRef = useRef<HTMLSpanElement | null>(null);
    const shBarRef = useRef<HTMLDivElement | null>(null);
    const shMetaRef = useRef<HTMLSpanElement | null>(null);
    const shLrRef = useRef<HTMLSpanElement | null>(null);
    const shLastSideRef = useRef<'left' | 'right'>('right');

    // Knee SVG + badge refs
    const knLineRef = useRef<SVGPolylineElement | null>(null);
    const knDotRef = useRef<SVGCircleElement | null>(null);
    const knPulseRef = useRef<SVGCircleElement | null>(null);
    const knOtherDotRef = useRef<SVGCircleElement | null>(null);
    const knBadgeRef = useRef<HTMLButtonElement | null>(null);
    const knSideRef = useRef<HTMLSpanElement | null>(null);
    const knPctRef = useRef<HTMLSpanElement | null>(null);
    const knBarRef = useRef<HTMLDivElement | null>(null);
    const knMetaRef = useRef<HTMLSpanElement | null>(null);
    const knLrRef = useRef<HTMLSpanElement | null>(null);
    const knLastSideRef = useRef<'left' | 'right'>('right');

    // Smoothed badge coordinates + active side hysteresis (zero React state churn!)
    const smoothRef = useRef({
      init: false,
      shBx: 24,
      shBy: 180,
      knBx: 24,
      knBy: 310,
      shDisplaySide: 'right' as 'left' | 'right',
      knDisplaySide: 'right' as 'left' | 'right',
      lastInspOpen: false,
    });

    const propsRef = useRef({ lang, visible, inspectorOpen, compUnit: t.controls.compUnit });
    propsRef.current = { lang, visible, inspectorOpen, compUnit: t.controls.compUnit };

    // Immediately hide callouts when toggled off (even while simulation is paused!)
    useEffect(() => {
      if (!visible && rootRef.current) {
        rootRef.current.style.opacity = '0';
        rootRef.current.style.visibility = 'hidden';
      }
    }, [visible]);

    useImperativeHandle(
      ref,
      () => ({
        updateFrame(frame: HeroCalloutsFrame | null) {
          const rootEl = rootRef.current;
          if (!rootEl) return;

          const { lang: curLang, visible: isVis, inspectorOpen: inspOpen, compUnit } = propsRef.current;
          if (!isVis || !frame || frame.stageW < 768 || frame.stageH < 320) {
            rootEl.style.opacity = '0';
            rootEl.style.visibility = 'hidden';
            return;
          }

          const { stageH, rightSafeX, shoulder, knee } = frame;
          if (!shoulder.visible && !knee.visible) {
            rootEl.style.opacity = '0';
            rootEl.style.visibility = 'hidden';
            return;
          }

          rootEl.style.opacity = '1';
          rootEl.style.visibility = 'visible';

          const sm = smoothRef.current;
          const maxRightEdge = Math.max(BADGE_W + 24, rightSafeX - 14);
          const hudAvoidY = 186;
          const hudAvoidRightX = 372;
          const inspectorRightX = 348;
          const bottomLimit = stageH - 64;

          // Hysteresis for side switching so leader line doesn't chatter during symmetric gaits
          const pickSide = (
            j: ProjectedHeroJoint,
            prev: 'left' | 'right'
          ): { side: 'left' | 'right'; tx: number; ty: number; ox: number; oy: number; oVis: boolean; oPct: number } => {
            let chosen = prev;
            if (j.side !== prev) {
              const chosenPct = prev === 'left' ? j.leftPct : j.rightPct;
              const candPct = j.side === 'left' ? j.leftPct : j.rightPct;
              if (candPct >= chosenPct + 6 || !j.otherVisible) {
                chosen = j.side;
              }
            }
            if (chosen === j.side) {
              return {
                side: chosen,
                tx: j.x,
                ty: j.y,
                ox: j.otherX,
                oy: j.otherY,
                oVis: j.otherVisible,
                oPct: j.otherPct,
              };
            }
            return {
              side: chosen,
              tx: j.otherX,
              ty: j.otherY,
              ox: j.x,
              oy: j.y,
              oVis: j.visible,
              oPct: j.loadPct,
            };
          };

          const shPick = pickSide(shoulder, sm.shDisplaySide);
          const knPick = pickSide(knee, sm.knDisplaySide);
          sm.shDisplaySide = shPick.side;
          sm.knDisplaySide = knPick.side;
          shLastSideRef.current = shPick.side;
          knLastSideRef.current = knPick.side;

          // Compute clean non-overlapping target badge positions:
          // - Prefer open dark space LEFT of athlete when clear of top-left HUD & Inspector.
          // - Flip smoothly RIGHT of athlete if Inspector is docked left OR joint sits high next to top-left HUD!
          const computeTargetX = (jx: number, jy: number): number => {
            const leftCandidate = jx - BADGE_W - 58;
            const rightCandidate = Math.min(maxRightEdge - BADGE_W, jx + 56);
            const rightHasRoom = rightCandidate >= jx + 28 && rightCandidate + BADGE_W <= maxRightEdge;

            const leftHitsInspector = inspOpen && leftCandidate < inspectorRightX;
            const leftHitsHud = leftCandidate < hudAvoidRightX && jy - BADGE_H * 0.5 < hudAvoidY;

            if (leftHitsInspector || leftHitsHud) {
              if (rightHasRoom) return rightCandidate;
              if (inspOpen) return Math.max(inspectorRightX, Math.min(maxRightEdge - BADGE_W, rightCandidate));
            }
            if (leftCandidate >= 14) {
              return Math.min(maxRightEdge - BADGE_W, leftCandidate);
            }
            if (rightHasRoom) {
              return rightCandidate;
            }
            return Math.max(14, Math.min(maxRightEdge - BADGE_W, leftCandidate));
          };

          const targetShBx = computeTargetX(shPick.tx, shPick.ty);
          let targetShBy = Math.max(16, Math.min(bottomLimit - BADGE_H * 2 - 16, shPick.ty - BADGE_H * 0.52));
          if (targetShBx < hudAvoidRightX && targetShBy < hudAvoidY) {
            targetShBy = hudAvoidY;
          }

          const targetKnBx = computeTargetX(knPick.tx, knPick.ty);
          let targetKnBy = Math.max(16, Math.min(bottomLimit - BADGE_H, knPick.ty - BADGE_H * 0.45));
          if (targetKnBx < hudAvoidRightX && targetKnBy < hudAvoidY) {
            targetKnBy = hudAvoidY;
          }
          // Enforce vertical separation ONLY when both Shoulder & Knee badges are visible & horizontally close
          if (shoulder.visible && knee.visible && Math.abs(targetKnBx - targetShBx) < BADGE_W + 18) {
            if (targetKnBy < targetShBy + BADGE_H + 14) {
              targetKnBy = Math.min(bottomLimit - BADGE_H, targetShBy + BADGE_H + 14);
            }
          }

          const inspToggled = sm.lastInspOpen !== inspOpen;
          sm.lastInspOpen = inspOpen;
          if (!sm.init || inspToggled) {
            sm.shBx = targetShBx;
            sm.shBy = targetShBy;
            sm.knBx = targetKnBx;
            sm.knBy = targetKnBy;
            sm.init = true;
          } else {
            const shJump = Math.hypot(targetShBx - sm.shBx, targetShBy - sm.shBy);
            const knJump = Math.hypot(targetKnBx - sm.knBx, targetKnBy - sm.knBy);
            const kSh = shJump > 180 ? 1.0 : 0.22;
            const kKn = knJump > 180 ? 1.0 : 0.22;
            sm.shBx += (targetShBx - sm.shBx) * kSh;
            sm.shBy += (targetShBy - sm.shBy) * kSh;
            sm.knBx += (targetKnBx - sm.knBx) * kKn;
            sm.knBy += (targetKnBy - sm.knBy) * kKn;
          }

          const leftTag = curLang === 'ru' ? 'Л' : 'L';
          const rightTag = curLang === 'ru' ? 'П' : 'R';

          const applyPin = (
            data: ProjectedHeroJoint,
            pick: ReturnType<typeof pickSide>,
            bx: number,
            by: number,
            lineEl: SVGPolylineElement | null,
            dotEl: SVGCircleElement | null,
            pulseEl: SVGCircleElement | null,
            otherDotEl: SVGCircleElement | null,
            badgeEl: HTMLButtonElement | null,
            sideEl: HTMLSpanElement | null,
            pctEl: HTMLSpanElement | null,
            barEl: HTMLDivElement | null,
            metaEl: HTMLSpanElement | null,
            lrEl: HTMLSpanElement | null
          ) => {
            const show = data.visible;
            const visStr = show ? 'visible' : 'hidden';
            if (lineEl) lineEl.style.visibility = visStr;
            if (dotEl) dotEl.style.visibility = visStr;
            if (pulseEl) pulseEl.style.visibility = visStr;
            if (badgeEl) badgeEl.style.visibility = visStr;
            if (otherDotEl) {
              otherDotEl.style.visibility =
                show && pick.oVis && pick.oPct >= 42 ? 'visible' : 'hidden';
            }
            if (!show) return;

            const level = getLoadLevel(data.loadPct);
            const color = getLoadColorHex(level);
            const sym = getLoadSymbol(level);

            // Leader elbow from nearest edge of badge to moving 3D joint center
            const badgeOnLeft = bx + BADGE_W * 0.5 < pick.tx;
            const startX = badgeOnLeft ? bx + BADGE_W : bx;
            const startY = by + BADGE_H * 0.5;
            const elbowX = badgeOnLeft ? startX + 14 : startX - 14;

            if (lineEl) {
              lineEl.setAttribute(
                'points',
                `${startX.toFixed(1)},${startY.toFixed(1)} ${elbowX.toFixed(1)},${startY.toFixed(1)} ${pick.tx.toFixed(1)},${pick.ty.toFixed(1)}`
              );
              lineEl.setAttribute('stroke', color);
            }
            if (dotEl) {
              dotEl.setAttribute('cx', pick.tx.toFixed(1));
              dotEl.setAttribute('cy', pick.ty.toFixed(1));
              dotEl.setAttribute('fill', color);
            }
            if (pulseEl) {
              pulseEl.setAttribute('cx', pick.tx.toFixed(1));
              pulseEl.setAttribute('cy', pick.ty.toFixed(1));
              pulseEl.setAttribute('stroke', color);
              pulseEl.setAttribute('r', data.loadPct >= 75 ? '9.5' : '6.5');
              pulseEl.setAttribute('stroke-opacity', data.loadPct >= 75 ? '0.68' : '0.36');
            }
            if (otherDotEl && pick.oVis && pick.oPct >= 42) {
              const oCol = getLoadColorHex(getLoadLevel(pick.oPct));
              otherDotEl.setAttribute('cx', pick.ox.toFixed(1));
              otherDotEl.setAttribute('cy', pick.oy.toFixed(1));
              otherDotEl.setAttribute('stroke', oCol);
            }
            if (badgeEl) {
              badgeEl.style.transform = `translate3d(${bx.toFixed(1)}px, ${by.toFixed(1)}px, 0)`;
              badgeEl.style.borderColor =
                data.loadPct >= 75
                  ? 'rgba(239, 68, 68, 0.62)'
                  : data.loadPct >= 45
                    ? 'rgba(245, 158, 11, 0.48)'
                    : 'rgba(51, 65, 85, 0.78)';
            }
            if (sideEl) {
              sideEl.textContent = pick.side === 'left' ? leftTag : rightTag;
            }
            if (pctEl) {
              pctEl.textContent = `${sym} ${data.loadPct}%`;
              pctEl.style.color = color;
            }
            if (barEl) {
              barEl.style.width = `${Math.max(4, Math.min(100, data.loadPct))}%`;
              barEl.style.backgroundColor = color;
            }
            if (metaEl) {
              metaEl.textContent = `${Math.round(data.angleDeg)}° · ${data.compressionKn.toFixed(1)} ${compUnit}`;
            }
            if (lrEl) {
              lrEl.textContent = `${leftTag}${data.leftPct} ${rightTag}${data.rightPct}`;
            }
          };

          applyPin(
            shoulder,
            shPick,
            sm.shBx,
            sm.shBy,
            shLineRef.current,
            shDotRef.current,
            shPulseRef.current,
            shOtherDotRef.current,
            shBadgeRef.current,
            shSideRef.current,
            shPctRef.current,
            shBarRef.current,
            shMetaRef.current,
            shLrRef.current
          );

          applyPin(
            knee,
            knPick,
            sm.knBx,
            sm.knBy,
            knLineRef.current,
            knDotRef.current,
            knPulseRef.current,
            knOtherDotRef.current,
            knBadgeRef.current,
            knSideRef.current,
            knPctRef.current,
            knBarRef.current,
            knMetaRef.current,
            knLrRef.current
          );
        },
      }),
      []
    );

    const shSelected = selectedJoint?.id === 'shoulder';
    const knSelected = selectedJoint?.id === 'knee';

    return (
      <div
        ref={rootRef}
        className="pointer-events-none hidden md:block absolute inset-0 z-10 overflow-hidden transition-opacity duration-200"
        style={{ opacity: 0, visibility: 'hidden' }}
      >
        <svg ref={svgRef} className="w-full h-full overflow-visible">
          {/* Shoulder leader line + anchor dot */}
          <polyline
            ref={shLineRef}
            fill="none"
            stroke="#22c55e"
            strokeWidth="1.35"
            strokeOpacity="0.68"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            ref={shPulseRef}
            r="7"
            fill="none"
            stroke="#22c55e"
            strokeWidth="1.3"
            strokeOpacity="0.4"
          />
          <circle
            ref={shDotRef}
            r="3.6"
            fill="#22c55e"
            stroke="#0b0f17"
            strokeWidth="1.2"
          />
          <circle
            ref={shOtherDotRef}
            r="3.4"
            fill="#0b0f17"
            fillOpacity="0.55"
            stroke="#f59e0b"
            strokeWidth="1.4"
            style={{ visibility: 'hidden' }}
          />

          {/* Knee leader line + anchor dot */}
          <polyline
            ref={knLineRef}
            fill="none"
            stroke="#22c55e"
            strokeWidth="1.35"
            strokeOpacity="0.68"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            ref={knPulseRef}
            r="7"
            fill="none"
            stroke="#22c55e"
            strokeWidth="1.3"
            strokeOpacity="0.4"
          />
          <circle
            ref={knDotRef}
            r="3.6"
            fill="#22c55e"
            stroke="#0b0f17"
            strokeWidth="1.2"
          />
          <circle
            ref={knOtherDotRef}
            r="3.4"
            fill="#0b0f17"
            fillOpacity="0.55"
            stroke="#f59e0b"
            strokeWidth="1.4"
            style={{ visibility: 'hidden' }}
          />
        </svg>

        {/* Shoulder Floating Clinical Badge */}
        <button
          ref={shBadgeRef}
          type="button"
          onClick={() => onSelectJoint('shoulder', shLastSideRef.current)}
          className={`pointer-events-auto absolute top-0 left-0 w-[166px] text-left rounded-lg px-2 py-1.5 bg-[#0b111e]/84 hover:bg-[#10192b]/95 backdrop-blur-md border shadow-[0_6px_22px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
            shSelected ? 'ring-1 ring-cyan-400/80' : ''
          }`}
          style={{ willChange: 'transform', borderColor: 'rgba(51, 65, 85, 0.78)' }}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] leading-tight">
            <span className="flex items-center gap-1 font-semibold text-slate-100 truncate">
              <span>{t.joints.shoulder}</span>
              <span
                ref={shSideRef}
                className="px-1 py-px rounded bg-slate-800/90 text-[9px] font-mono text-slate-300"
              >
                {lang === 'ru' ? 'П' : 'R'}
              </span>
            </span>
            <span ref={shPctRef} className="font-mono font-bold tabular-nums shrink-0">
              ● 0%
            </span>
          </div>
          <div className="mt-1 h-1 w-full rounded-full bg-slate-800/90 overflow-hidden">
            <div ref={shBarRef} className="h-full rounded-full" style={{ width: '10%' }} />
          </div>
          <div className="mt-1 flex items-center justify-between gap-1 text-[9.5px] font-mono text-slate-400 tabular-nums">
            <span ref={shMetaRef} className="truncate">
              0° · 0.0 {t.controls.compUnit}
            </span>
            <span ref={shLrRef} className="text-slate-500 shrink-0">
              {lang === 'ru' ? 'Л0 П0' : 'L0 R0'}
            </span>
          </div>
        </button>

        {/* Knee Floating Clinical Badge */}
        <button
          ref={knBadgeRef}
          type="button"
          onClick={() => onSelectJoint('knee', knLastSideRef.current)}
          className={`pointer-events-auto absolute top-0 left-0 w-[166px] text-left rounded-lg px-2 py-1.5 bg-[#0b111e]/84 hover:bg-[#10192b]/95 backdrop-blur-md border shadow-[0_6px_22px_rgba(0,0,0,0.45)] transition-colors cursor-pointer ${
            knSelected ? 'ring-1 ring-cyan-400/80' : ''
          }`}
          style={{ willChange: 'transform', borderColor: 'rgba(51, 65, 85, 0.78)' }}
        >
          <div className="flex items-center justify-between gap-1 text-[11px] leading-tight">
            <span className="flex items-center gap-1 font-semibold text-slate-100 truncate">
              <span>{t.joints.knee}</span>
              <span
                ref={knSideRef}
                className="px-1 py-px rounded bg-slate-800/90 text-[9px] font-mono text-slate-300"
              >
                {lang === 'ru' ? 'П' : 'R'}
              </span>
            </span>
            <span ref={knPctRef} className="font-mono font-bold tabular-nums shrink-0">
              ● 0%
            </span>
          </div>
          <div className="mt-1 h-1 w-full rounded-full bg-slate-800/90 overflow-hidden">
            <div ref={knBarRef} className="h-full rounded-full" style={{ width: '10%' }} />
          </div>
          <div className="mt-1 flex items-center justify-between gap-1 text-[9.5px] font-mono text-slate-400 tabular-nums">
            <span ref={knMetaRef} className="truncate">
              0° · 0.0 {t.controls.compUnit}
            </span>
            <span ref={knLrRef} className="text-slate-500 shrink-0">
              {lang === 'ru' ? 'Л0 П0' : 'L0 R0'}
            </span>
          </div>
        </button>
      </div>
    );
  }
);
