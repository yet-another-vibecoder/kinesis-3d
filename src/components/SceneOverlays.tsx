import { Boxes, Crosshair, Eye, Layers, PanelRight, RotateCcw, Tag } from 'lucide-react';
import {
  LOAD_COLOR_HIGH,
  LOAD_COLOR_LOW,
  LOAD_COLOR_MODERATE,
  LOAD_SYMBOL_HIGH,
  LOAD_SYMBOL_LOW,
  LOAD_SYMBOL_MODERATE,
} from '../biomechanics/loadScale.ts';
import type { BodyLayerMode, CameraFocusTarget, Lang, ViewMode } from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

interface SceneOverlaysProps {
  t: TranslationPack;
  lang: Lang;
  mode: ViewMode;
  bodyLayer: BodyLayerMode;
  xray: boolean;
  exploded: boolean;
  isolateDeep: boolean;
  showLiveJoints: boolean;
  onLangChange: (lang: Lang) => void;
  onBodyLayerChange: (layer: BodyLayerMode) => void;
  onResetCamera: () => void;
  onToggleXray: () => void;
  onToggleExploded: () => void;
  onToggleIsolateDeep: () => void;
  onToggleLiveJoints: () => void;
}

export function LoadLegend({ t }: { t: TranslationPack }) {
  return (
    <div className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 py-1 rounded-full bg-[#0d131f]/88 backdrop-blur-md border border-slate-800/80 text-[10px] md:text-[11px] text-slate-300 shadow">
      <span className="text-slate-400 font-medium">{t.legend.title}</span>
      <span className="inline-flex items-center gap-1">
        <span style={{ color: LOAD_COLOR_LOW }}>{LOAD_SYMBOL_LOW}</span>
        <span>{t.legend.low}</span>
      </span>
      <span className="text-slate-600">·</span>
      <span className="inline-flex items-center gap-1">
        <span style={{ color: LOAD_COLOR_MODERATE }}>{LOAD_SYMBOL_MODERATE}</span>
        <span>{t.legend.moderate}</span>
      </span>
      <span className="text-slate-600">·</span>
      <span className="inline-flex items-center gap-1">
        <span style={{ color: LOAD_COLOR_HIGH }}>{LOAD_SYMBOL_HIGH}</span>
        <span>{t.legend.high}</span>
      </span>
    </div>
  );
}

export function SceneOverlays({
  t,
  lang,
  mode,
  bodyLayer,
  xray,
  exploded,
  isolateDeep,
  showLiveJoints,
  onLangChange,
  onBodyLayerChange,
  onResetCamera,
  onToggleXray,
  onToggleExploded,
  onToggleIsolateDeep,
  onToggleLiveJoints,
}: SceneOverlaysProps) {
  const layerOptions: { id: BodyLayerMode; label: string }[] = [
    { id: 'skin', label: t.overlays.layerSkin },
    { id: 'ecorche', label: t.overlays.layerEcorche },
    { id: 'skeleton', label: t.overlays.layerSkeleton },
  ];

  return (
    <div className="pointer-events-auto shrink-0 flex flex-col items-end gap-1.5">
      <div className="flex items-center gap-1 sm:gap-1.5">
        {mode === 'whole-body' && (
          <div className="flex items-center bg-[#0d131f]/90 backdrop-blur-md p-0.5 rounded-lg border border-slate-800 shadow-lg">
            {layerOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onBodyLayerChange(opt.id)}
                className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
                  bodyLayer === opt.id
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {mode === 'whole-body' && (
          <button
            type="button"
            onClick={onToggleLiveJoints}
            title={t.overlays.liveJoints}
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-medium border backdrop-blur-md shadow-lg transition-colors cursor-pointer ${
              showLiveJoints
                ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                : 'bg-[#0d131f]/90 text-slate-300 border-slate-800 hover:border-slate-700'
            }`}
          >
            <PanelRight className="w-3 h-3 shrink-0" />
            <span className="hidden sm:inline">{t.overlays.liveJoints}</span>
          </button>
        )}

        <div className="flex items-center bg-[#0d131f]/90 backdrop-blur-md p-0.5 rounded-lg border border-slate-800 shadow-lg">
          <button
            type="button"
            onClick={() => onLangChange('ru')}
            className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer ${
              lang === 'ru'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            RU
          </button>
          <button
            type="button"
            onClick={() => onLangChange('en')}
            className={`px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer ${
              lang === 'en'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            EN
          </button>
        </div>

        <button
          type="button"
          onClick={onResetCamera}
          title={t.overlays.resetCamera}
          className="p-1 sm:p-1.5 rounded-lg bg-[#0d131f]/90 backdrop-blur-md border border-slate-800 text-slate-300 hover:text-cyan-300 hover:border-cyan-400/40 shadow-lg transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {(mode === 'knee' || mode === 'shoulder') && (
        <div className="flex items-center gap-1 sm:gap-1.5">
          {mode === 'shoulder' && (
            <button
              type="button"
              onClick={onToggleIsolateDeep}
              className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-medium border backdrop-blur-md shadow-lg transition-colors cursor-pointer ${
                isolateDeep
                  ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                  : 'bg-[#0d131f]/90 text-slate-300 border-slate-800 hover:border-slate-700'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span className="hidden sm:inline">{t.overlays.deepLayer}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleXray}
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-medium border backdrop-blur-md shadow-lg transition-colors cursor-pointer ${
              xray
                ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                : 'bg-[#0d131f]/90 text-slate-300 border-slate-800 hover:border-slate-700'
            }`}
          >
            <Eye className="w-3 h-3" />
            <span>{t.overlays.xray}</span>
          </button>
          <button
            type="button"
            onClick={onToggleExploded}
            className={`inline-flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded-lg text-[10px] sm:text-[11px] font-medium border backdrop-blur-md shadow-lg transition-colors cursor-pointer ${
              exploded
                ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                : 'bg-[#0d131f]/90 text-slate-300 border-slate-800 hover:border-slate-700'
            }`}
          >
            <Boxes className="w-3 h-3" />
            <span>{t.overlays.exploded}</span>
          </button>
        </div>
      )}
    </div>
  );
}

interface CameraFocusBarProps {
  t: TranslationPack;
  cameraFocus: CameraFocusTarget;
  showJointCallouts: boolean;
  showLiveJoints: boolean;
  panelCollapsed: boolean;
  inspectorOpen: boolean;
  onCameraFocusChange: (focus: CameraFocusTarget) => void;
  onToggleJointCallouts: () => void;
}

export function CameraFocusBar({
  t,
  cameraFocus,
  showJointCallouts,
  showLiveJoints,
  panelCollapsed,
  inspectorOpen,
  onCameraFocusChange,
  onToggleJointCallouts,
}: CameraFocusBarProps) {
  const focusOpts: { id: CameraFocusTarget; label: string }[] = [
    { id: 'body', label: t.overlays.focusBody },
    { id: 'shoulders', label: t.overlays.focusShoulders },
    { id: 'knees', label: t.overlays.focusKnees },
  ];

  // Avoid mobile overlap with bottom live-joint inset strip when collapsed
  const mobileHidden = showLiveJoints && panelCollapsed;

  return (
    <div
      className={`pointer-events-none absolute z-20 ${
        mobileHidden ? 'hidden lg:flex' : 'flex'
      } ${
        inspectorOpen
          ? 'bottom-2.5 right-3 lg:left-[332px] lg:right-[322px] xl:right-[348px] justify-center'
          : showLiveJoints
            ? 'bottom-2.5 right-2 lg:left-0 lg:right-[322px] xl:right-[348px] justify-end lg:justify-center'
            : 'bottom-2.5 inset-x-0 justify-center'
      }`}
    >
      <div className="pointer-events-auto inline-flex items-center gap-1 px-1.5 py-1 rounded-full bg-[#0c1322]/88 backdrop-blur-xl border border-slate-700/70 shadow-[0_6px_24px_rgba(0,0,0,0.48)]">
        <span className="hidden sm:inline-flex items-center gap-1 pl-1.5 pr-1 text-[10px] font-medium text-slate-400">
          <Crosshair className="w-3 h-3 text-cyan-400/80" />
          <span>{t.overlays.focusLabel}</span>
        </span>
        <div className="flex items-center gap-0.5">
          {focusOpts.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onCameraFocusChange(opt.id)}
              className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
                cameraFocus === opt.id
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/55 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <span className="hidden md:block w-px h-3.5 bg-slate-700/80 mx-0.5" />

        <button
          type="button"
          onClick={onToggleJointCallouts}
          title={t.overlays.jointCallouts}
          className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-medium border transition-colors cursor-pointer ${
            showJointCallouts
              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
              : 'text-slate-400 hover:text-slate-200 border-transparent'
          }`}
        >
          <Tag className="w-2.5 h-2.5" />
          <span>{t.overlays.jointCallouts}</span>
        </button>
      </div>
    </div>
  );
}
