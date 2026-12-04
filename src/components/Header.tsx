import { Activity, Download, Film } from 'lucide-react';
import type { ViewMode } from '../biomechanics/types.ts';
import type { TranslationPack } from '../i18n/translations.ts';

export type PanelTabId = 'main' | 'body' | 'charts';

interface HeaderProps {
  t: TranslationPack;
  mode: ViewMode;
  activeTab: PanelTabId;
  onModeChange: (mode: ViewMode) => void;
  onTabSelect: (tab: PanelTabId) => void;
  onExportCsv: () => void;
  onOpenDemoModal: () => void;
}

export function Header({
  t,
  mode,
  activeTab,
  onModeChange,
  onTabSelect,
  onExportCsv,
  onOpenDemoModal,
}: HeaderProps) {
  return (
    <header className="h-12 shrink-0 px-2 sm:px-3 md:px-4 bg-[#0d131f]/95 border-b border-slate-800/80 flex items-center justify-between gap-1.5 sm:gap-2 z-30">
      {/* Left: Brand */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
          <Activity className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-cyan-400" />
        </div>
        <span className="font-semibold tracking-tight text-xs sm:text-sm md:text-base text-slate-100 whitespace-nowrap hidden min-[370px]:inline">
          Kinesis <span className="text-cyan-400">3D</span>
        </span>
      </div>

      {/* Center: 3-Mode Switch & Desktop Tab Navigation */}
      <div className="flex items-center gap-1.5 md:gap-3 min-w-0 shrink">
        <div className="flex items-center bg-[#0b0f17] p-0.5 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => onModeChange('whole-body')}
            className={`px-1.5 sm:px-2.5 md:px-3 py-1 rounded-md text-[10px] sm:text-[11px] md:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'whole-body'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <span className="sm:hidden">{t.collapsedBar.body}</span>
            <span className="hidden sm:inline">{t.modes.wholeBody}</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('knee')}
            className={`px-1.5 sm:px-2.5 md:px-3 py-1 rounded-md text-[10px] sm:text-[11px] md:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'knee'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <span className="sm:hidden">{t.collapsedBar.knee}</span>
            <span className="hidden sm:inline">{t.modes.knee}</span>
          </button>
          <button
            type="button"
            onClick={() => onModeChange('shoulder')}
            className={`px-1.5 sm:px-2.5 md:px-3 py-1 rounded-md text-[10px] sm:text-[11px] md:text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'shoulder'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <span className="sm:hidden">{t.collapsedBar.shoulder}</span>
            <span className="hidden sm:inline">{t.modes.shoulder}</span>
          </button>
        </div>

        <nav className="hidden md:flex items-center bg-[#0b0f17] p-0.5 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => onTabSelect('main')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'main'
                ? 'bg-slate-800 text-cyan-300'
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
            onClick={() => onTabSelect('body')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'body'
                ? 'bg-slate-800 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.tabs.body}
          </button>
          <button
            type="button"
            onClick={() => onTabSelect('charts')}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'charts'
                ? 'bg-slate-800 text-cyan-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.tabs.charts}
          </button>
        </nav>
      </div>

      {/* Right: CSV + DEMO Video */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onExportCsv}
          title={t.header.csvExport}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-800/80 hover:bg-slate-700/80 text-slate-200 border border-slate-700/80 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-cyan-400" />
          <span>CSV</span>
        </button>
        <button
          type="button"
          onClick={onOpenDemoModal}
          className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 md:px-3 py-1 rounded-lg text-[10px] sm:text-[11px] md:text-xs font-semibold bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-400/50 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Film className="w-3.5 h-3.5 shrink-0" />
          <span className="sm:hidden">DEMO</span>
          <span className="hidden sm:inline">{t.header.demoVideo}</span>
        </button>
      </div>
    </header>
  );
}
