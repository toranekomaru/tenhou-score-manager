import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Activity,
  TrendingUp,
  TrendingDown,
  Info,
  ShieldAlert,
  Award,
} from 'lucide-react';
import { Dan, GameRecord, Room } from '../types';
import {
  MixedRateProfile,
  SimRuleMode,
  SimScope,
} from '../utils/danSimulator';
import {
  buildDanProbHistory,
  DanProbHistoryPoint,
  ProbHistoryGranularity,
  ProbHistoryHorizon,
  ProbHistoryRange,
  ProbHistoryRateMode,
} from '../utils/danProbHistory';

interface Props {
  records: GameRecord[];
  initialDan: Dan;
  initialPoint: number;
  selectedRoom: Room;
  canPhoenix: boolean;
  ruleMode: SimRuleMode;
  scope: SimScope;
  fixedProfile: MixedRateProfile;
  fixedSampleCount: number;
  isCustomBasis: boolean;
}

const GRANULARITY_OPTIONS: { id: ProbHistoryGranularity; label: string }[] = [
  { id: 'game', label: '1戦ごと' },
  { id: 'day', label: '日ごと' },
];

const RANGE_OPTIONS: { id: ProbHistoryRange; label: string }[] = [
  { id: 'all', label: '全期間' },
  { id: 'currentDan', label: '現段位' },
  { id: 'recent300', label: '直近300戦' },
  { id: 'recent100', label: '直近100戦' },
];

const RATE_MODE_OPTIONS: { id: ProbHistoryRateMode; label: string }[] = [
  { id: 'fixed', label: '現在の試算条件' },
  { id: 'cumulative', label: '当時の累計' },
  { id: 'rolling100', label: '当時の直近100戦' },
];

const HORIZON_OPTIONS: { id: ProbHistoryHorizon; label: string }[] = [
  { id: 'ultimate', label: '最終決着' },
  { id: 300, label: '300戦以内' },
  { id: 100, label: '100戦以内' },
];

function formatSignedDelta(val: number | null, suffix = '%'): string {
  if (val === null || !Number.isFinite(val)) return '-';
  const rounded = Math.round(val * 10) / 10;
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)}${suffix}`;
}

function formatSignedPt(val: number): string {
  const rounded = Math.round(val);
  return `${rounded > 0 ? '+' : ''}${rounded}pt`;
}

function getHorizonLabel(horizon: ProbHistoryHorizon): string {
  if (horizon === 'ultimate') return '最終決着';
  return `${horizon}戦以内`;
}

function getRateModeLabel(mode: ProbHistoryRateMode, isCustomBasis: boolean): string {
  if (mode === 'fixed') return isCustomBasis ? '現在のカスタム分布' : '現在の試算条件';
  if (mode === 'cumulative') return '当時の累計実績';
  return '当時の直近100戦';
}

interface HistoryTooltipPayloadItem {
  payload?: DanProbHistoryPoint;
}

function HistoryProbTooltip({
  active,
  payload,
  horizon,
  rateMode,
  isCustomBasis,
}: {
  active?: boolean;
  payload?: HistoryTooltipPayloadItem[];
  horizon: ProbHistoryHorizon;
  rateMode: ProbHistoryRateMode;
  isCustomBasis: boolean;
}) {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const pt = payload[0].payload;
  const isMaxDan = pt.dan === '10段';
  const isMinDan = pt.dan === '4段';
  const showStay = horizon !== 'ultimate' || pt.stayProb >= 0.5;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-lg px-3 py-2.5 text-xs tabular-nums space-y-1.5 max-w-[260px]">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-1">
        <span className="font-extrabold text-slate-800 dark:text-slate-100">
          {pt.fullLabel}
        </span>
        {pt.eventLabel && (
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold shrink-0 ${
              pt.eventType === 'promote'
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : pt.eventType === 'demote'
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
            }`}
          >
            {pt.eventLabel}
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 text-[11px]">
        <span className="text-slate-500 dark:text-slate-400">段位・Pt</span>
        <span className="font-bold text-slate-700 dark:text-slate-200">
          {pt.dan} {pt.point.toLocaleString()}pt
        </span>
      </div>

      {!pt.isStartPoint && pt.rank !== undefined && (
        <div className="flex items-center justify-between gap-3 text-[11px]">
          <span className="text-slate-500 dark:text-slate-400">この局</span>
          <span className="font-bold text-slate-700 dark:text-slate-200">
            {pt.rank}位（{formatSignedPt(pt.ptDelta ?? 0)} / {pt.rule}）
          </span>
        </div>
      )}

      {!pt.isStartPoint && pt.dayRanks && (
        <div className="flex items-center justify-between gap-3 text-[11px]">
          <span className="text-slate-500 dark:text-slate-400">当日着順</span>
          <span className="font-bold text-slate-700 dark:text-slate-200">
            {pt.dayRanks.join('-')}（{formatSignedPt(pt.dayPtDelta ?? 0)}）
          </span>
        </div>
      )}

      <div className="pt-1 border-t border-slate-200/70 dark:border-slate-800 space-y-1">
        <div className="flex items-center justify-between gap-3">
          <span className="text-emerald-600 dark:text-emerald-400 font-bold">
            {isMaxDan ? '天鳳位到達' : '昇段確率'}
          </span>
          <span className="font-extrabold text-slate-800 dark:text-slate-100">
            {pt.promoteProb.toFixed(1)}%
            {pt.promoteDelta !== null && (
              <span
                className={`ml-1 text-[10px] font-bold ${
                  pt.promoteDelta > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : pt.promoteDelta < 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-400'
                }`}
              >
                ({formatSignedDelta(pt.promoteDelta)})
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <span className="text-rose-600 dark:text-rose-400 font-bold">降段確率</span>
          <span className="font-extrabold text-slate-800 dark:text-slate-100">
            {isMinDan ? (
              <span className="text-slate-400 font-semibold">0.0%（降段なし）</span>
            ) : (
              <>
                {pt.demoteProb.toFixed(1)}%
                {pt.demoteDelta !== null && (
                  <span
                    className={`ml-1 text-[10px] font-bold ${
                      pt.demoteDelta > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : pt.demoteDelta < 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-400'
                    }`}
                  >
                    ({formatSignedDelta(pt.demoteDelta)})
                  </span>
                )}
              </>
            )}
          </span>
        </div>

        {showStay && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-slate-500 dark:text-slate-400 font-semibold">同段継続</span>
            <span className="font-bold text-slate-600 dark:text-slate-300">
              {pt.stayProb.toFixed(1)}%
            </span>
          </div>
        )}
      </div>

      <div className="pt-1 border-t border-slate-200/70 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
        前提: {pt.room}・{pt.modeLabel} / 平順 {pt.avgRank.toFixed(2)}
        {rateMode === 'fixed'
          ? isCustomBasis
            ? '（カスタム）'
            : pt.sampleCount > 0
            ? `（${pt.sampleCount}戦）`
            : '（仮25%均等）'
          : pt.sampleCount > 0
          ? `（当時${pt.sampleCount}戦）`
          : '（当時0戦・仮25%均等）'}
      </div>
    </div>
  );
}

const DanProbHistoryChart = React.memo(function DanProbHistoryChart({
  records,
  initialDan,
  initialPoint,
  selectedRoom,
  canPhoenix,
  ruleMode,
  scope,
  fixedProfile,
  fixedSampleCount,
  isCustomBasis,
}: Props) {
  const [granularity, setGranularity] = useState<ProbHistoryGranularity>('game');
  const [range, setRange] = useState<ProbHistoryRange>('all');
  const [rateMode, setRateMode] = useState<ProbHistoryRateMode>('fixed');
  const [horizon, setHorizon] = useState<ProbHistoryHorizon>('ultimate');

  const result = useMemo(
    () =>
      buildDanProbHistory({
        records,
        initialDan,
        initialPoint,
        selectedRoom,
        canPhoenix,
        ruleMode,
        scope,
        fixedProfile,
        fixedSampleCount,
        granularity,
        range,
        rateMode,
        horizon,
      }),
    [
      records,
      initialDan,
      initialPoint,
      selectedRoom,
      canPhoenix,
      ruleMode,
      scope,
      fixedProfile,
      fixedSampleCount,
      granularity,
      range,
      rateMode,
      horizon,
    ]
  );

  const xLabelMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const pt of result.chartPoints) {
      map.set(pt.xKey, pt.xLabel);
    }
    return map;
  }, [result.chartPoints]);

  const { summary, chartPoints, events } = result;
  const allMinDan =
    result.points.length > 0 && result.points.every((pt) => pt.dan === '4段');
  const showDots = chartPoints.length <= 28;
  const showEventLabels = events.length <= 12;

  const netPromoteChange =
    summary.first && summary.latest && summary.first !== summary.latest
      ? Math.round((summary.latest.promoteProb - summary.first.promoteProb) * 10) / 10
      : null;

  return (
    <div className="rounded-2xl p-4 md:p-5 bg-white/95 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/70 space-y-4">
      {/* ヘッダー */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-extrabold text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Activity size={16} className="text-indigo-500 dark:text-indigo-400" />
            昇段・降段確率の履歴推移
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {records.length > 0
              ? `表示対象: ${summary.totalGamesInRange.toLocaleString()}戦（${result.points.length.toLocaleString()}点） / 前提: ${getRateModeLabel(rateMode, isCustomBasis)} / 基準: ${getHorizonLabel(horizon)}`
              : '各対局・各日時点での昇段確率・降段確率の変化を時系列で可視化します'}
          </p>
        </div>

        {/* 粒度・範囲コントロール */}
        {records.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-0.5 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
              {GRANULARITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGranularity(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    granularity === opt.id
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="inline-flex flex-wrap bg-slate-200/80 dark:bg-slate-800/80 p-0.5 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold transition-all ${
                    range === opt.id
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {records.length === 0 ? (
        <div className="rounded-xl p-6 text-center bg-slate-50/80 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
          対局履歴が登録されると、各対局・各日時点の昇段・降段確率の推移グラフを表示します。
        </div>
      ) : (
        <>
          {/* 算出前提・期間基準コントロール */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mr-0.5">
                着順前提:
              </span>
              <div className="inline-flex flex-wrap bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                {RATE_MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRateMode(opt.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                      rateMode === opt.id
                        ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 mr-0.5">
                確率基準:
              </span>
              <div className="inline-flex bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-xl border border-slate-200 dark:border-slate-700/60">
                {HORIZON_OPTIONS.map((opt) => (
                  <button
                    key={String(opt.id)}
                    type="button"
                    onClick={() => setHorizon(opt.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                      horizon === opt.id
                        ? 'bg-white dark:bg-slate-700 text-emerald-600 dark:text-emerald-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* サマリーKPIカード */}
          {summary.latest && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 tabular-nums">
              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-1">
                <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 flex items-center justify-between gap-1">
                  <span>最新時点の確率</span>
                  <span>
                    {summary.latest.dan} {summary.latest.point}pt
                  </span>
                </div>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                    昇 {summary.latest.promoteProb.toFixed(1)}%
                  </span>
                  {summary.latest.dan !== '4段' && (
                    <span className="text-xs font-extrabold text-rose-600 dark:text-rose-400">
                      降 {summary.latest.demoteProb.toFixed(1)}%
                    </span>
                  )}
                </div>
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  前回比:{' '}
                  <strong
                    className={
                      (summary.latest.promoteDelta ?? 0) > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : (summary.latest.promoteDelta ?? 0) < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }
                  >
                    {formatSignedDelta(summary.latest.promoteDelta)}
                  </strong>
                </div>
              </div>

              <div className="rounded-xl p-3 bg-emerald-50/60 dark:bg-emerald-500/10 border border-emerald-200/70 dark:border-emerald-500/25 space-y-1">
                <div className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <TrendingUp size={12} /> 期間内 最高昇段確率
                </div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                  {summary.peakPromote ? `${summary.peakPromote.promoteProb.toFixed(1)}%` : '-'}
                </div>
                {summary.peakPromote && (
                  <div className="text-[10.5px] text-slate-600 dark:text-slate-300 truncate">
                    {summary.peakPromote.dan} {summary.peakPromote.point}pt（{summary.peakPromote.xLabel}）
                  </div>
                )}
              </div>

              <div className="rounded-xl p-3 bg-rose-50/60 dark:bg-rose-500/10 border border-rose-200/70 dark:border-rose-500/25 space-y-1">
                <div className="text-[10.5px] font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1">
                  <ShieldAlert size={12} /> 期間内 最高降段確率
                </div>
                <div className="text-lg font-black text-rose-600 dark:text-rose-400">
                  {summary.peakDemote ? `${summary.peakDemote.demoteProb.toFixed(1)}%` : '0.0%'}
                </div>
                <div className="text-[10.5px] text-slate-600 dark:text-slate-300 truncate">
                  {summary.peakDemote
                    ? `${summary.peakDemote.dan} ${summary.peakDemote.point}pt（${summary.peakDemote.xLabel}）`
                    : '降段なし区間（4段）'}
                </div>
              </div>

              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 space-y-1">
                <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                  {summary.promotions + summary.demotions > 0 ? (
                    <>
                      <Award size={12} className="text-indigo-500" /> 期間内の昇降段
                    </>
                  ) : (
                    <>
                      <TrendingDown size={12} className="text-indigo-500" /> 期間開始比（昇段確率）
                    </>
                  )}
                </div>
                {summary.promotions + summary.demotions > 0 ? (
                  <>
                    <div className="flex items-baseline gap-2 text-base font-black">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        ▲昇段 {summary.promotions}回
                      </span>
                      <span className="text-rose-600 dark:text-rose-400">
                        ▼降段 {summary.demotions}回
                      </span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      開始 {summary.first?.promoteProb.toFixed(1)}% → 最新{' '}
                      {summary.latest.promoteProb.toFixed(1)}%
                    </div>
                  </>
                ) : (
                  <>
                    <div
                      className={`text-lg font-black ${
                        (netPromoteChange ?? 0) > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : (netPromoteChange ?? 0) < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {formatSignedDelta(netPromoteChange)}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      開始 {summary.first?.promoteProb.toFixed(1)}% → 最新{' '}
                      {summary.latest.promoteProb.toFixed(1)}%
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 凡例バー */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                昇段確率
              </span>
              {!allMinDan && (
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                  降段確率
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <span className="w-3.5 border-t border-dashed border-slate-500" />
                50%ライン
              </span>
              {events.length > 0 && (
                <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">▲昇段</span>/
                  <span className="text-rose-600 dark:text-rose-400 font-bold">▼降段</span>
                  境界
                </span>
              )}
            </div>

            {summary.isDecimated && (
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                表示最適化中（昇降段・ピーク点保持）
              </span>
            )}
          </div>

          {/* 推移チャート */}
          <div className="h-72 sm:h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartPoints}
                margin={{ top: showEventLabels && events.length > 0 ? 20 : 10, right: 16, left: -12, bottom: 2 }}
              >
                <defs>
                  <linearGradient id="histPromoGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="histDemoGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                <XAxis
                  dataKey="xKey"
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(v) => xLabelMap.get(Number(v)) ?? ''}
                  minTickGap={26}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(v) => `${v}%`}
                />
                <ReferenceLine y={50} stroke="#64748b" strokeDasharray="4 4" strokeOpacity={0.55} />
                {events.map((ev) => {
                  const stroke =
                    ev.type === 'promote'
                      ? '#10b981'
                      : ev.type === 'demote'
                      ? '#f43f5e'
                      : '#f59e0b';
                  return (
                    <ReferenceLine
                      key={`ev-${ev.xKey}-${ev.type}`}
                      x={ev.xKey}
                      stroke={stroke}
                      strokeDasharray="3 3"
                      strokeOpacity={0.75}
                      label={
                        showEventLabels
                          ? {
                              value: ev.label,
                              position: 'top',
                              fill: stroke,
                              fontSize: 10,
                              fontWeight: 700,
                            }
                          : undefined
                      }
                    />
                  );
                })}
                <Tooltip
                  content={
                    <HistoryProbTooltip
                      horizon={horizon}
                      rateMode={rateMode}
                      isCustomBasis={isCustomBasis}
                    />
                  }
                />
                <Area
                  type="monotone"
                  dataKey="promoteProb"
                  name="昇段確率"
                  stroke="#10b981"
                  strokeWidth={2.2}
                  fill="url(#histPromoGrad)"
                  dot={showDots ? { r: 2.5, fill: '#10b981', strokeWidth: 0 } : false}
                  activeDot={{ r: 4.5, strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
                {!allMinDan && (
                  <Area
                    type="monotone"
                    dataKey="demoteProb"
                    name="降段確率"
                    stroke="#f43f5e"
                    strokeWidth={2.2}
                    fill="url(#histDemoGrad)"
                    dot={showDots ? { r: 2.5, fill: '#f43f5e', strokeWidth: 0 } : false}
                    activeDot={{ r: 4.5, strokeWidth: 1.5 }}
                    isAnimationActive={false}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* 補足説明 */}
          <div className="space-y-1 text-[10.5px] text-slate-500 dark:text-slate-400">
            <p className="flex items-start gap-1.5">
              <Info size={12} className="shrink-0 mt-0.5 text-indigo-500 dark:text-indigo-400" />
              <span>
                {rateMode === 'fixed'
                  ? '各対局・各日終了時点の段位とPtに対し、上部バーで選択中の着順分布が継続する仮定での厳密な昇段・降段確率をプロットしています。昇降段が発生すると次段位の初期Ptへリセットされるため確率も切り替わります。'
                  : rateMode === 'cumulative'
                  ? '各時点までに記録された累計の着順分布と当時の段位・Ptから、その時点で見た昇段・降段確率を再現しています。'
                  : '各時点の直近最大100戦の着順分布と当時の段位・Ptから、好不調の波も含めた昇段・降段確率の推移を再現しています。'}
              </span>
            </p>
            {summary.includesMinDan && horizon === 'ultimate' && (
              <p className="pl-4">
                ※ 4段は降段なし（0pt下限ストップ）のため、最終決着モードでは1500戦以内の昇段確率を表示しています。
              </p>
            )}
            {summary.hasLowSamplePoints && (
              <p className="pl-4">
                ※ 序盤など当時の対局サンプルが30戦未満の区間は、着順分布の偏りにより確率が大きく振れます。
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
});

export default DanProbHistoryChart;
