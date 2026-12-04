import { ChevronDown, ChevronUp, Pause, Play } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ViewMode } from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';
import type { PanelTabId } from './Header.tsx';

interface ControlPanelProps {
  t: TranslationPack;
  mode: ViewMode;
  activeTab: PanelTabId;
  collapsed: boolean;
  playing: boolean;
  onToggleCollapse: () => void;
  onTogglePlay: () => void;
  onSelectTab: (tab: PanelTabId) => void;
  onSelectMode: (mode: ViewMode) => void;
  onResetCamera: () => void;
  children: ReactNode;
}

export function ControlPanel({
  t,
  mode,
  activeTab,
  collapsed,
  playing,
  onToggleCollapse,
  onTogglePlay,
  onSelectTab,
  onSelectMode,
  onResetCamera,
  children,
}: ControlPanelProps) {
  return (
    <section className="relative z-20 shrink-0 bg-[#0d131f]/95 backdrop-blur-md border-t border-slate-800/90">
      {/* Compact Quick-Access Bar (Always visible when collapsed; header strip when expanded) */}
      {collapsed ? (
        <div className="h-12 px-2 sm:px-4 flex items-center justify-between gap-1 max-w-4xl mx-auto">
          <button
            type="button"
            onClick={onTogglePlay}
            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/35 text-[10px] sm:text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            {playing ? <Pause className="w-3.5 h-3.5 shrink-0" /> : <Play className="w-3.5 h-3.5 shrink-0" />}
            <span>{t.collapsedBar.cycle}</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab(mode === 'whole-body' ? 'main' : 'body')}
            className="flex-1 py-1.5 px-1 rounded-lg bg-[#0b0f17] hover:bg-slate-800 text-slate-200 border border-slate-800 text-[10px] sm:text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            {mode === 'whole-body' ? t.collapsedBar.sports : t.collapsedBar.body}
          </button>

          <button
            type="button"
            onClick={() => onSelectMode(mode === 'knee' ? 'whole-body' : 'knee')}
            className={`flex-1 py-1.5 px-1 rounded-lg border text-[10px] sm:text-xs font-medium whitespace-nowrap cursor-pointer ${
              mode === 'knee'
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                : 'bg-[#0b0f17] hover:bg-slate-800 text-slate-200 border-slate-800'
            }`}
          >
            {t.collapsedBar.knee}
          </button>

          <button
            type="button"
            onClick={() => onSelectMode(mode === 'shoulder' ? 'whole-body' : 'shoulder')}
            className={`flex-1 py-1.5 px-1 rounded-lg border text-[10px] sm:text-xs font-medium whitespace-nowrap cursor-pointer ${
              mode === 'shoulder'
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50'
                : 'bg-[#0b0f17] hover:bg-slate-800 text-slate-200 border-slate-800'
            }`}
          >
            {t.collapsedBar.shoulder}
          </button>

          <button
            type="button"
            onClick={() => {
              onResetCamera();
              onToggleCollapse();
            }}
            className="flex-1 inline-flex items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg bg-[#0b0f17] hover:bg-slate-800 text-slate-200 border border-slate-800 text-[10px] sm:text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            <span>{t.collapsedBar.view}</span>
            <ChevronUp className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
          </button>
        </div>
      ) : (
        <div className="flex flex-col max-h-[52vh] md:max-h-[45vh]">
          {/* Drawer Bar with Mobile Tab Switcher & Collapse Button */}
          <div className="h-9 px-3 md:px-4 border-b border-slate-800/80 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelectTab('main')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                  activeTab === 'main'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {mode === 'whole-body'
                  ? t.tabs.sports
                  : mode === 'knee'
                    ? t.tabs.kneeControls
                    : t.tabs.shoulderControls}
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('body')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                  activeTab === 'body'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.tabs.body}
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('charts')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer ${
                  activeTab === 'charts'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t.tabs.charts}
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleCollapse}
              className="inline-flex items-center gap-1 text-[11px] text-slate-300 hover:text-cyan-300 px-2 py-1 rounded-md hover:bg-slate-800/60 cursor-pointer"
            >
              <span className="hidden sm:inline">{t.overlays.hidePanel}</span>
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-y-auto clinical-scroll p-3 md:px-4 md:py-3">
            {children}
          </div>
        </div>
      )}
    </section>
  );
}
