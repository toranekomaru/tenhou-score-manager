import React, { useState, useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Settings,
  BarChart3,
  List,
  User,
  Sun,
  Moon,
  Clipboard,
  Trophy,
  CalendarRange,
  CandlestickChart as CandlestickChartIcon,
  HelpCircle,
  Target,
  ChevronDown,
  ChevronUp,
  PlusCircle,
} from 'lucide-react';
import { db, initializeSettings } from './db/db';
import { calculateHistory, danConfig, sortRecordsChronologically } from './utils/calculator';
import GameFormCompact from './components/GameFormCompact';
import GameList from './components/GameList';
import PerformanceComment from './components/PerformanceComment';
import LogImport from './components/LogImport';
import CandlestickChart from './components/CandlestickChart';
import ErrorBoundary from './components/ErrorBoundary';
import StatsByCondition from './components/StatsByCondition';
import StatsByDayOfWeek from './components/StatsByDayOfWeek';
import SettingsPanel from './components/Settings';
import RecordsRoom from './components/RecordsRoom';
import HelpGuide from './components/HelpGuide';
import DanSimulator from './components/DanSimulator';

type Tab = 'list' | 'stats' | 'candlestick' | 'dayofweek' | 'records' | 'simulator' | 'settings' | 'help';

const NAV_ITEMS: { id: Tab; icon: React.ReactNode; label: string; shortLabel: string }[] = [
  { id: 'list', icon: <List size={16} />, label: '対局履歴', shortLabel: '履歴' },
  { id: 'stats', icon: <BarChart3 size={16} />, label: '基本集計', shortLabel: '集計' },
  { id: 'candlestick', icon: <CandlestickChartIcon size={16} />, label: 'ロウソク足', shortLabel: 'チャート' },
  { id: 'dayofweek', icon: <CalendarRange size={16} />, label: '曜日・時間・打数', shortLabel: '傾向' },
  { id: 'records', icon: <Trophy size={16} />, label: '記録室', shortLabel: '記録' },
  { id: 'simulator', icon: <Target size={16} />, label: '昇段試算', shortLabel: '試算' },
  { id: 'settings', icon: <Settings size={16} />, label: '初期設定', shortLabel: '設定' },
  { id: 'help', icon: <HelpCircle size={16} />, label: '使い方', shortLabel: 'ガイド' },
];

function App() {
  const [activeTab, setActiveTab] = useState<Tab>('list');
  const [showImport, setShowImport] = useState(false);
  const [quickBarOverride, setQuickBarOverride] = useState<boolean | null>(null);
  const [dbReady, setDbReady] = useState(false);
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem('theme');
    return saved ? saved === 'dark' : false;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    initializeSettings().then(() => setDbReady(true));
  }, []);

  const rawRecords = useLiveQuery(() => db.gameRecords.orderBy('date').toArray(), [], []);
  const settings = useLiveQuery(() => db.settings.get(1), [], null);

  const records = useMemo(() => {
    if (!settings) return [];
    const sorted = sortRecordsChronologically(rawRecords);
    return calculateHistory(sorted, settings.currentDan, settings.currentPoint, settings.currentRating);
  }, [rawRecords, settings]);

  if (!dbReady || !settings) {
    return (
      <div className="min-h-screen flex items-center justify-center text-indigo-500 font-semibold text-sm">
        Loading Database...
      </div>
    );
  }

  const lastRecord = records.length > 0 ? records[records.length - 1] : null;
  const currentDan = lastRecord?.danAfter ?? settings.currentDan;
  const currentPoint = lastRecord?.pointAfter ?? settings.currentPoint;
  const currentPromoPt = danConfig[currentDan].promotion;
  const danProgressPct = Math.max(0, Math.min(100, (currentPoint / currentPromoPt) * 100));
  const isQuickBarExpanded = quickBarOverride !== null ? quickBarOverride : activeTab === 'list';

  const handleTabChange = (next: Tab) => {
    setActiveTab(next);
    setQuickBarOverride(null);
  };

  return (
    <div className="min-h-screen">
      {/* ===== ① タイトル + ステータス行 ===== */}
      <div className="sticky top-0 z-30 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-2 md:h-16 flex flex-wrap md:flex-nowrap items-center justify-between gap-y-2 gap-x-4">
          {/* タイトル */}
          <div className="flex items-baseline gap-2 shrink-0">
            <h1 className="text-lg md:text-xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-indigo-600 to-cyan-500 dark:from-indigo-400 dark:to-cyan-400 tracking-tight">
              Tenhou Manager
            </h1>
            <span className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 font-medium">天鳳成績管理</span>
          </div>

          {/* テーマ切り替え (スマホ) */}
          <button
            onClick={() => setIsDark(!isDark)}
            className="md:hidden shrink-0 flex items-center justify-center w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-all"
            aria-label="テーマ切り替え"
          >
            {isDark ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          {/* ステータスバー */}
          <div className="flex items-center justify-around md:justify-end gap-2 md:gap-6 w-full md:w-auto pt-1 md:pt-0 border-t md:border-t-0 border-slate-200/70 dark:border-slate-800/60 tabular-nums">
            <div className="text-center w-1/3 md:w-auto">
              <div className="text-[10px] text-indigo-600 dark:text-indigo-400 font-bold uppercase tracking-widest mb-0.5">
                Dan
              </div>
              <div className="font-extrabold text-slate-800 dark:text-slate-100 text-lg md:text-xl leading-none">
                {lastRecord ? lastRecord.danAfter : settings.currentDan}
              </div>
            </div>
            <div className="w-px h-6 md:h-8 bg-slate-300/80 dark:bg-slate-700" />
            <button
              type="button"
              onClick={() => handleTabChange('simulator')}
              title={`昇段ラインまであと ${Math.max(0, currentPromoPt - currentPoint)}pt（クリックで昇段・降段シミュレーターを開く）`}
              className="text-center w-1/3 md:w-auto rounded-lg px-1.5 py-0.5 -mx-1.5 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 transition-colors"
            >
              <div className="text-[10px] text-cyan-600 dark:text-cyan-400 font-bold uppercase tracking-widest mb-0.5">
                Points
              </div>
              <div className="font-extrabold text-slate-800 dark:text-slate-100 text-lg md:text-xl leading-none">
                {currentPoint}
                <span className="text-[10px] md:text-xs font-semibold text-slate-500 dark:text-slate-400 ml-0.5">pt</span>
              </div>
              <div className="mt-1 h-1 w-full min-w-[64px] rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500 transition-all"
                  style={{ width: `${danProgressPct}%` }}
                />
              </div>
            </button>
            <div className="w-px h-6 md:h-8 bg-slate-300/80 dark:bg-slate-700" />
            <div className="text-center w-1/3 md:w-auto">
              <div className="text-[10px] text-purple-600 dark:text-purple-400 font-bold uppercase tracking-widest mb-0.5">
                Rating
              </div>
              <div className="font-extrabold text-slate-800 dark:text-slate-100 text-lg md:text-xl leading-none">
                <span className="text-[10px] md:text-xs font-semibold text-slate-500 dark:text-slate-400 mr-0.5">R</span>
                {Math.round(lastRecord ? (lastRecord.ratingAfter ?? lastRecord.rating) : settings.currentRating)}
              </div>
            </div>
          </div>

          {/* テーマ切り替え (PC) */}
          <button
            onClick={() => setIsDark(!isDark)}
            className="hidden md:flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-all text-xs font-bold"
            aria-label="テーマ切り替え"
          >
            {isDark ? <Sun size={14} /> : <Moon size={14} />}
            <span>{isDark ? 'ライト' : 'ダーク'}</span>
          </button>
        </div>
      </div>

      {/* ===== ② 入力フォーム＆コンディション帯（対局履歴では既定展開・他タブは折りたたみ） ===== */}
      <div className="bg-slate-50/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-2 space-y-2">
          {isQuickBarExpanded ? (
            <>
              <GameFormCompact
                latestRating={lastRecord ? (lastRecord.ratingAfter ?? lastRecord.rating) : settings.currentRating}
                currentDan={currentDan}
              />
              {records.length >= 3 && <PerformanceComment records={records} />}
              {activeTab !== 'list' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setQuickBarOverride(false)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
                  >
                    <ChevronUp size={13} /> 入力フォーム・コンディション帯を折りたたむ
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="flex items-center justify-between gap-2 py-0.5">
              <button
                type="button"
                onClick={() => setQuickBarOverride(true)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              >
                <PlusCircle size={14} className="text-indigo-500 dark:text-indigo-400" />
                <span>対局を記録・コンディション帯を開く</span>
                <ChevronDown size={14} />
              </button>
              <span className="hidden sm:inline text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                累計 {records.length}戦
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ===== ③ ナビゲーション (PC用) ===== */}
      <div className="hidden md:block bg-white/90 dark:bg-slate-950/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 md:px-6">
          <nav className="flex overflow-x-auto">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                onClick={() => handleTabChange(item.id)}
                className={`flex items-center gap-1.5 px-4 py-3 text-xs font-bold whitespace-nowrap border-b-2 transition-all duration-200 ${
                  activeTab === item.id
                    ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      {/* ===== ④ メインコンテンツ ===== */}
      <main className="max-w-7xl mx-auto px-4 md:px-6 pt-5 pb-24 md:pb-10">
        {activeTab === 'list' && (
          <div className="glass-panel p-4 md:p-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
              <h2 className="text-base font-extrabold flex items-center gap-2 text-slate-800 dark:text-slate-100">
                <List size={18} className="text-indigo-500 dark:text-indigo-400" /> 対局履歴
              </h2>
              <button
                onClick={() => setShowImport(!showImport)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                  showImport
                    ? 'border-indigo-500/60 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Clipboard size={14} />
                <span>{showImport ? '閉じる' : 'ログをインポート'}</span>
              </button>
            </div>

            {showImport && (
              <div className="mb-5 p-4 rounded-2xl border border-indigo-200/80 dark:border-indigo-500/20 bg-indigo-50/50 dark:bg-indigo-500/5">
                <LogImport />
              </div>
            )}

            <GameList records={records} />
          </div>
        )}

        {activeTab === 'stats' && (
          <div className="glass-panel p-4 md:p-6">
            <h2 className="text-base font-extrabold mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-3">
              <BarChart3 size={18} className="text-indigo-500 dark:text-indigo-400" /> 基本集計
            </h2>
            <StatsByCondition records={records} />
          </div>
        )}

        {activeTab === 'candlestick' && (
          <div className="glass-panel p-4 md:p-6">
            <h2 className="text-base font-extrabold mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-3">
              <CandlestickChartIcon size={18} className="text-indigo-500 dark:text-indigo-400" /> ロウソク足チャート
            </h2>
            <ErrorBoundary>
              <CandlestickChart records={records} settings={settings} />
            </ErrorBoundary>
          </div>
        )}

        {activeTab === 'dayofweek' && (
          <div className="glass-panel p-4 md:p-6">
            <h2 className="text-base font-extrabold mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-3">
              <CalendarRange size={18} className="text-indigo-500 dark:text-indigo-400" /> 曜日・時間帯・セッション分析
            </h2>
            <ErrorBoundary>
              <StatsByDayOfWeek records={records} />
            </ErrorBoundary>
          </div>
        )}

        {activeTab === 'records' && (
          <div className="glass-panel p-4 md:p-6">
            <h2 className="text-base font-extrabold mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-3">
              <Trophy size={18} className="text-indigo-500 dark:text-indigo-400" /> 記録室
            </h2>
            <RecordsRoom records={records} />
          </div>
        )}

        {activeTab === 'simulator' && (
          <div className="glass-panel p-4 md:p-6">
            <h2 className="text-base font-extrabold mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-3">
              <Target size={18} className="text-indigo-500 dark:text-indigo-400" /> 昇段・降段シミュレーター / 目標トラッカー
            </h2>
            <ErrorBoundary>
              <DanSimulator records={records} settings={settings} />
            </ErrorBoundary>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="max-w-2xl mx-auto">
            <div className="glass-panel p-4 md:p-6">
              <h2 className="text-base font-extrabold mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-3">
                <User size={18} className="text-indigo-500 dark:text-indigo-400" /> 初期設定・バックアップ
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 leading-relaxed">
                手入力のみで始める場合の起点となる値です。「のどっち」のログを貼り付けて取り込む場合は、ログ内の段位・Pt・Rが優先され初期設定は無視されるため、設定不要です。
              </p>
              <SettingsPanel settings={settings} />
            </div>
          </div>
        )}
        {activeTab === 'help' && (
          <div className="glass-panel p-4 md:p-6">
            <h2 className="text-base font-extrabold mb-4 flex items-center gap-2 text-slate-800 dark:text-slate-100 border-b border-slate-200 dark:border-slate-800 pb-3">
              <HelpCircle size={18} className="text-indigo-500 dark:text-indigo-400" /> 操作・機能ガイド
            </h2>
            <HelpGuide />
          </div>
        )}
      </main>

      {/* ===== ⑤ モバイル用ボトムナビゲーション（セーフエリア・タップ領域確保） ===== */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800 pb-[env(safe-area-inset-bottom)]">
        <nav className="flex overflow-x-auto scrollbar-none snap-x gap-0.5 px-1.5 py-1.5">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => handleTabChange(item.id)}
              className={`flex-1 min-w-[54px] min-h-[44px] shrink-0 snap-center flex flex-col items-center justify-center py-1 px-1 rounded-xl active:scale-95 transition-all ${
                activeTab === item.id
                  ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50'
              }`}
            >
              <div className="mb-0.5">{item.icon}</div>
              <span className="text-[9.5px] font-bold leading-tight whitespace-nowrap">
                {item.shortLabel}
              </span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}

export default App;