import React, { useState, useMemo } from 'react';
import { Dan, GameRecord, Room, Rule } from '../types';
import { accumulateWeightedStableDan, computeStableDan, danOrder, formatStableDan } from '../utils/calculator';
import {
  DanFilter,
  PeriodPreset,
  downloadGamesCsv,
  filterRecordsByPeriodAndDan,
  getAvailableDans,
  getPeriodPresetRange,
  isDateRangeInverted,
} from '../utils/recordFilterAndCsv';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  Award,
  Target,
  Flame,
  Layers,
  Calendar,
  Download,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';

interface Props {
  records: GameRecord[];
}

type TabKey = '全体' | '東風' | '東南';
type RoomFilter = '全卓' | '特上卓' | '鳳凰卓';

const RANK_COLORS = ['#10b981', '#f59e0b', '#a855f7', '#f43f5e']; // 1〜4位
const RANK_LABELS = ['1位', '2位', '3位', '4位'] as const;
const RANK_CHIP_CLASS: Record<number, string> = {
  1: 'bg-emerald-500 text-white',
  2: 'bg-amber-500 text-white',
  3: 'bg-purple-500 text-white',
  4: 'bg-rose-500 text-white',
};

interface ComputedStats {
  count: number;
  avgRank: number;
  ranks: [number, number, number, number];
  rankRates: [number, number, number, number];
  topRate: number;
  renTaiRate: number;
  avoidLastRate: number;
  lastRate: number;
  totalPt: number;
  avgPt: number;
  stableDan: string;
  stableDanNum: number | null;
  eastCount: number;
  southCount: number;
  eastStableDan: string;
  southStableDan: string;
  totalRDelta: number;
  avgRDelta: number;
}

function computeStats(filtered: GameRecord[]): ComputedStats {
  const count = filtered.length;
  let rankSum = 0;
  const ranks: [number, number, number, number] = [0, 0, 0, 0];
  let totalPt = 0;
  const sdAcc = { sdNum: 0, sdDen: 0 };
  const eastAcc = { sdNum: 0, sdDen: 0 };
  const southAcc = { sdNum: 0, sdDen: 0 };
  let eastCount = 0;
  let southCount = 0;
  let totalRDelta = 0;

  for (let i = 0; i < count; i++) {
    const r = filtered[i];
    rankSum += r.rank;
    if (r.rank >= 1 && r.rank <= 4) ranks[r.rank - 1] += 1;
    totalPt += r.delta || 0;
    totalRDelta += r.ratingDelta || 0;
    accumulateWeightedStableDan(sdAcc, r.room, r.rule, r.rank);
    if (r.rule === '東風') {
      eastCount += 1;
      accumulateWeightedStableDan(eastAcc, r.room, r.rule, r.rank);
    } else {
      southCount += 1;
      accumulateWeightedStableDan(southAcc, r.room, r.rule, r.rank);
    }
  }

  const avgRank = rankSum / count;
  const rankRates: [number, number, number, number] = [
    (ranks[0] / count) * 100,
    (ranks[1] / count) * 100,
    (ranks[2] / count) * 100,
    (ranks[3] / count) * 100,
  ];
  const topRate = rankRates[0];
  const renTaiRate = rankRates[0] + rankRates[1];
  const lastRate = rankRates[3];
  const avoidLastRate = 100 - lastRate;
  const avgPt = totalPt / count;
  totalRDelta = Math.round(totalRDelta);
  const avgRDelta = totalRDelta / count;
  const stableDanNum = computeStableDan(sdAcc.sdNum, sdAcc.sdDen);
  const stableDan = stableDanNum !== null ? stableDanNum.toFixed(2) : '-';
  const eastStableDan = formatStableDan(eastAcc.sdNum, eastAcc.sdDen);
  const southStableDan = formatStableDan(southAcc.sdNum, southAcc.sdDen);

  return {
    count,
    avgRank,
    ranks,
    rankRates,
    topRate,
    renTaiRate,
    avoidLastRate,
    lastRate,
    totalPt,
    avgPt,
    stableDan,
    stableDanNum,
    eastCount,
    southCount,
    eastStableDan,
    southStableDan,
    totalRDelta,
    avgRDelta,
  };
}

function DiffBadge({
  diff,
  unit = '',
  lowerIsBetter = false,
  decimals = 2,
}: {
  diff: number | null;
  unit?: string;
  lowerIsBetter?: boolean;
  decimals?: number;
}) {
  if (diff === null || !isFinite(diff) || Math.abs(diff) < Math.pow(10, -decimals) / 2) {
    return null;
  }
  const isGood = lowerIsBetter ? diff < 0 : diff > 0;
  const arrow = diff > 0 ? '▲' : '▼';
  const sign = diff > 0 ? '+' : '';
  return (
    <span
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
        isGood
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
      }`}
      title="全戦平均との差"
    >
      {arrow}
      {sign}
      {diff.toFixed(decimals)}
      {unit}
    </span>
  );
}

const RULE_TABS: TabKey[] = ['全体', '東風', '東南'];

const COMPARE_GROUPS: { room: Room; rule: Rule; label: string; accent: string }[] = [
  { room: '鳳凰卓', rule: '東南', label: '鳳凰 東南', accent: 'text-purple-600 dark:text-purple-400' },
  { room: '鳳凰卓', rule: '東風', label: '鳳凰 東風', accent: 'text-rose-600 dark:text-rose-400' },
  { room: '特上卓', rule: '東南', label: '特上 東南', accent: 'text-teal-600 dark:text-teal-400' },
  { room: '特上卓', rule: '東風', label: '特上 東風', accent: 'text-amber-600 dark:text-amber-400' },
];

const PERIOD_PRESETS: { id: PeriodPreset; label: string }[] = [
  { id: 'thisMonth', label: '今月' },
  { id: 'lastMonth', label: '先月' },
  { id: 'last30Days', label: '直近30日' },
  { id: 'thisYear', label: '今年' },
];

const StatsByCondition = React.memo(function StatsByCondition({ records }: Props) {
  const [activeTab, setActiveTab] = useState<TabKey>('全体');
  const [statsLimit, setStatsLimit] = useState<number | 'all'>('all');
  const [roomFilter, setRoomFilter] = useState<RoomFilter>('全卓');
  const [danFilter, setDanFilter] = useState<DanFilter>('全段位');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const roomFiltered = useMemo(
    () => (roomFilter === '全卓' ? records : records.filter((r) => r.room === (roomFilter as Room))),
    [records, roomFilter]
  );

  const availableTabs = useMemo(() => {
    let hasEast = false;
    let hasSouth = false;
    for (let i = 0; i < roomFiltered.length; i++) {
      if (roomFiltered[i].rule === '東風') hasEast = true;
      else if (roomFiltered[i].rule === '東南') hasSouth = true;
      if (hasEast && hasSouth) break;
    }
    return RULE_TABS.filter((key) => {
      if (key === '全体') return roomFiltered.length > 0;
      if (key === '東風') return hasEast;
      return hasSouth;
    });
  }, [roomFiltered]);

  const effectiveTab: TabKey = availableTabs.includes(activeTab) ? activeTab : '全体';

  const filteredByRule = useMemo(() => {
    if (effectiveTab === '全体') return roomFiltered;
    return roomFiltered.filter((r) => r.rule === effectiveTab);
  }, [roomFiltered, effectiveTab]);

  const availableDans = useMemo(() => getAvailableDans(filteredByRule), [filteredByRule]);
  const effectiveDanFilter: DanFilter =
    danFilter === '全段位' || availableDans.includes(danFilter as Dan) ? danFilter : '全段位';

  const rangeInverted = isDateRangeInverted(dateFrom, dateTo);

  const filteredByPeriodAndDan = useMemo(
    () =>
      filterRecordsByPeriodAndDan(filteredByRule, {
        dateFrom,
        dateTo,
        danFilter: effectiveDanFilter,
      }),
    [filteredByRule, dateFrom, dateTo, effectiveDanFilter]
  );

  const filtered = useMemo(
    () =>
      statsLimit === 'all'
        ? filteredByPeriodAndDan
        : filteredByPeriodAndDan.slice(-statsLimit),
    [filteredByPeriodAndDan, statsLimit]
  );

  const hasSubFilter = Boolean(
    dateFrom || dateTo || effectiveDanFilter !== '全段位' || statsLimit !== 'all'
  );
  const hasAnyFilter = hasSubFilter || roomFilter !== '全卓' || effectiveTab !== '全体';

  const baseline = useMemo(() => {
    if (!hasSubFilter || filteredByRule.length === 0 || filtered.length === filteredByRule.length) {
      return null;
    }
    return computeStats(filteredByRule);
  }, [filteredByRule, filtered.length, hasSubFilter]);

  const danComparisons = useMemo(() => {
    const periodOnly = filterRecordsByPeriodAndDan(filteredByRule, {
      dateFrom,
      dateTo,
      danFilter: '全段位',
    });
    return danOrder
      .map((dan) => {
        const subset = periodOnly.filter((r) => r.startDan === dan);
        if (subset.length === 0) return null;
        return { dan, stats: computeStats(subset) };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [filteredByRule, dateFrom, dateTo]);

  const applyPreset = (preset: PeriodPreset) => {
    const range = getPeriodPresetRange(preset);
    setDateFrom(range.from);
    setDateTo(range.to);
  };

  const resetPeriodAndDan = () => {
    setDateFrom('');
    setDateTo('');
    setDanFilter('全段位');
    setStatsLimit('all');
  };

  const s = useMemo(() => {
    if (filtered.length === 0) return null;
    return computeStats(filtered);
  }, [filtered]);

  const pieData = useMemo(() => {
    if (!s) return [];
    return RANK_LABELS.map((name, i) => ({ name, value: s.ranks[i] }));
  }, [s]);

  const recent20 = useMemo(() => filtered.slice(-20), [filtered]);
  const recent20Stats = useMemo(() => {
    if (recent20.length === 0) return null;
    return computeStats(recent20);
  }, [recent20]);

  const comparisons = useMemo(() => {
    return COMPARE_GROUPS.map((g) => {
      const subset = records.filter((r) => r.room === g.room && r.rule === g.rule);
      if (subset.length === 0) return null;
      return { ...g, stats: computeStats(subset) };
    }).filter((item): item is NonNullable<typeof item> => item !== null);
  }, [records]);

  if (records.length === 0) {
    return (
      <div className="py-14 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/30">
        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">データがありません</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          対局を記録すると基本集計が表示されます。
        </p>
      </div>
    );
  }

  const rankBarMax = s ? Math.max(40, Math.ceil(Math.max(...s.rankRates, 25) / 10) * 10) : 50;
  const avgRankPct = s ? Math.max(0, Math.min(100, ((3.0 - s.avgRank) / 1.0) * 100)) : 50;
  const avgRankDiffFromEven = s ? s.avgRank - 2.5 : 0;
  return (
    <div className="space-y-5">
      {/* ===== コントロールバー ===== */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            {(['全卓', '特上卓', '鳳凰卓'] as RoomFilter[]).map((rm) => (
              <button
                key={rm}
                onClick={() => setRoomFilter(rm)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  roomFilter === rm
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {rm}
              </button>
            ))}
          </div>

          <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            {availableTabs.map((key) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  effectiveTab === key
                    ? 'bg-white dark:bg-slate-700 text-cyan-600 dark:text-cyan-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {key}
              </button>
            ))}
          </div>
        </div>

        <div className="inline-flex flex-wrap bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
          {[
            { label: '全戦', value: 'all' },
            { label: '直近100戦', value: 100 },
            { label: '直近300戦', value: 300 },
            { label: '直近500戦', value: 500 },
            { label: '直近1000戦', value: 1000 },
          ].map((opt) => (
            <button
              key={opt.label}
              onClick={() => setStatsLimit(opt.value as number | 'all')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                statsLimit === opt.value
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* ===== 期間・段位フィルター & CSV出力バー ===== */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs">
            <Calendar size={14} className="text-indigo-500 dark:text-indigo-400 shrink-0" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="開始日"
              className="glass-input h-8 px-2 py-1 text-xs font-semibold tabular-nums rounded-lg"
            />
            <span className="text-slate-400 font-bold">〜</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="終了日"
              className="glass-input h-8 px-2 py-1 text-xs font-semibold tabular-nums rounded-lg"
            />
          </div>

          <div className="inline-flex flex-wrap items-center gap-1">
            {PERIOD_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="px-2 py-1 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>

          <select
            value={effectiveDanFilter}
            onChange={(e) => setDanFilter(e.target.value as DanFilter)}
            aria-label="段位フィルター"
            className="glass-input h-8 px-2.5 py-1 text-xs font-bold rounded-lg"
          >
            <option value="全段位">全段位</option>
            {availableDans.map((d) => (
              <option key={d} value={d}>
                {d}時代
              </option>
            ))}
          </select>

          {(dateFrom || dateTo || effectiveDanFilter !== '全段位') && (
            <button
              type="button"
              onClick={resetPeriodAndDan}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-rose-500 dark:hover:text-rose-400 transition-colors"
            >
              <RotateCcw size={12} /> 期間・段位解除
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => downloadGamesCsv(filtered, { filtered: hasAnyFilter })}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50/80 dark:bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          title="現在表示中の条件で絞り込んだ対局をCSV出力（Excel対応 UTF-8 BOM付き）"
        >
          <Download size={13} />
          <span>CSV出力 ({filtered.length}件)</span>
        </button>
      </div>

      {rangeInverted && (
        <div className="p-2.5 rounded-xl bg-rose-50/90 dark:bg-rose-500/10 border border-rose-300/70 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
          <AlertTriangle size={14} className="shrink-0" />
          <span>開始日（{dateFrom}）が終了日（{dateTo}）より後になっています。日付範囲を確認してください。</span>
        </div>
      )}

      {!s ? (
        <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 space-y-2">
          <p>この条件のデータがありません</p>
          {(dateFrom || dateTo || effectiveDanFilter !== '全段位') && (
            <button
              type="button"
              onClick={resetPeriodAndDan}
              className="text-xs text-indigo-600 dark:text-indigo-400 font-bold underline underline-offset-2"
            >
              期間・段位フィルターを解除する
            </button>
          )}
        </div>
      ) : (
        <>
          {/* ===== ① ヒーローKPI（4大主役指標） ===== */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* 安定段位 */}
            <div className="rounded-2xl p-4 bg-gradient-to-br from-indigo-500/10 via-white/95 to-white dark:from-indigo-500/15 dark:via-slate-900/70 dark:to-slate-900/50 border border-indigo-200/80 dark:border-indigo-500/30 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                  <Award size={14} /> 安定段位
                </span>
                {baseline && s.stableDanNum !== null && baseline.stableDanNum !== null && (
                  <DiffBadge diff={s.stableDanNum - baseline.stableDanNum} decimals={2} />
                )}
              </div>
              <div className="text-3xl font-black text-indigo-600 dark:text-indigo-300 tabular-nums leading-none">
                {s.stableDan}
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-1">段</span>
              </div>
              <div className="space-y-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <div className="flex items-center justify-between">
                  <span>対象 {s.count}戦</span>
                  <span>ラス {s.ranks[3]}回</span>
                </div>
                {s.eastCount > 0 && s.southCount > 0 && (
                  <div className="text-[10px] text-indigo-600/90 dark:text-indigo-300/90">
                    東風 {s.eastCount}戦({s.eastStableDan}) / 東南 {s.southCount}戦({s.southStableDan})
                  </div>
                )}
              </div>
            </div>

            {/* 平均順位 */}
            <div className="rounded-2xl p-4 bg-white/95 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/70 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Target size={14} className="text-cyan-600 dark:text-cyan-400" /> 平均順位
                </span>
                {baseline ? (
                  <DiffBadge diff={s.avgRank - baseline.avgRank} lowerIsBetter decimals={2} />
                ) : (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                      avgRankDiffFromEven <= 0
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {avgRankDiffFromEven > 0 ? `+${avgRankDiffFromEven.toFixed(2)}` : avgRankDiffFromEven.toFixed(2)} vs 2.50
                  </span>
                )}
              </div>
              <div
                className={`text-3xl font-black tabular-nums leading-none ${
                  s.avgRank <= 2.45
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : s.avgRank >= 2.55
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-800 dark:text-slate-100'
                }`}
              >
                {s.avgRank.toFixed(2)}
              </div>
              <div className="space-y-1">
                <div className="relative h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-visible">
                  <div
                    className={`h-full rounded-full transition-all ${s.avgRank <= 2.5 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                    style={{ width: `${avgRankPct}%` }}
                  />
                  <div className="absolute -top-0.5 left-1/2 w-0.5 h-3 bg-slate-500 dark:bg-slate-300" title="基準 2.50" />
                </div>
                <div className="flex justify-between text-[9.5px] font-semibold text-slate-400 tabular-nums">
                  <span>3.00</span>
                  <span>2.50</span>
                  <span>2.00</span>
                </div>
              </div>
            </div>

            {/* 獲得Pt */}
            <div className="rounded-2xl p-4 bg-white/95 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/70 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  {s.totalPt >= 0 ? (
                    <TrendingUp size={14} className="text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <TrendingDown size={14} className="text-rose-600 dark:text-rose-400" />
                  )}
                  獲得Pt
                </span>
                {baseline && <DiffBadge diff={s.avgPt - baseline.avgPt} unit="pt/戦" decimals={1} />}
              </div>
              <div
                className={`text-3xl font-black tabular-nums leading-none ${
                  s.totalPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {s.totalPt > 0 ? `+${s.totalPt}` : s.totalPt}
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-1">pt</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums flex items-center justify-between">
                <span>平均</span>
                <span
                  className={`font-bold ${
                    s.avgPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {s.avgPt > 0 ? `+${s.avgPt.toFixed(1)}` : s.avgPt.toFixed(1)} pt/戦
                </span>
              </div>
            </div>

            {/* R変動 */}
            <div className="rounded-2xl p-4 bg-white/95 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/70 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <TrendingUp size={14} className="text-purple-600 dark:text-purple-400" /> R変動
                </span>
                {baseline && <DiffBadge diff={s.avgRDelta - baseline.avgRDelta} unit="R/戦" decimals={2} />}
              </div>
              <div
                className={`text-3xl font-black tabular-nums leading-none ${
                  s.totalRDelta >= 0 ? 'text-purple-600 dark:text-purple-400' : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {s.totalRDelta > 0 ? `+${s.totalRDelta}` : s.totalRDelta}
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-1">R</span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums flex items-center justify-between">
                <span>平均</span>
                <span
                  className={`font-bold ${
                    s.avgRDelta >= 0 ? 'text-purple-600 dark:text-purple-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {s.avgRDelta > 0 ? `+${s.avgRDelta.toFixed(2)}` : s.avgRDelta.toFixed(2)} R/戦
                </span>
              </div>
            </div>
          </div>

          {/* ===== ② 着順ダッシュボード ===== */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 p-4 md:p-5">
            <div className="grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-6 items-center">
              <div className="flex flex-col items-center">
                <div className="text-[11px] font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase mb-2">
                  着順分布
                </div>
                <div className="relative h-40 w-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={pieData}
                        cx="50%"
                        cy="50%"
                        innerRadius={48}
                        outerRadius={72}
                        startAngle={90}
                        endAngle={-270}
                        stroke="none"
                        paddingAngle={2}
                        dataKey="value"
                        isAnimationActive
                      >
                        {pieData.map((_, idx) => (
                          <Cell key={idx} fill={RANK_COLORS[idx]} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(v: number) => [`${v}回 (${((v / s.count) * 100).toFixed(1)}%)`, '回数']}
                        contentStyle={{
                          background: 'rgba(15, 23, 42, 0.94)',
                          border: '1px solid rgba(148, 163, 184, 0.25)',
                          borderRadius: '10px',
                          fontSize: '12px',
                          color: '#f8fafc',
                        }}
                        itemStyle={{ fontWeight: 'bold', color: '#f8fafc' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-2xl font-black tabular-nums text-slate-800 dark:text-slate-100 leading-none">
                      {s.avgRank.toFixed(2)}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-bold mt-1 tabular-nums">
                      {s.count}戦
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <span>着順率（破線 = 25%基準）</span>
                    <span className="tabular-nums">[{s.ranks.join(' - ')}]</span>
                  </div>
                  {RANK_LABELS.map((label, idx) => {
                    const rate = s.rankRates[idx];
                    const widthPct = Math.min(100, (rate / rankBarMax) * 100);
                    const refPct = (25 / rankBarMax) * 100;
                    const diff = baseline ? rate - baseline.rankRates[idx] : null;
                    return (
                      <div key={label} className="grid grid-cols-[44px_1fr_auto] items-center gap-3">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: RANK_COLORS[idx] }}
                          />
                          {label}
                        </span>
                        <div className="relative h-3.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-visible">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{ width: `${widthPct}%`, backgroundColor: RANK_COLORS[idx] }}
                          />
                          <div
                            className="absolute -top-0.5 w-px border-l border-dashed border-slate-500/80 dark:border-slate-300/70"
                            style={{ left: `${refPct}%`, height: 'calc(100% + 4px)' }}
                            title="基準 25%"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2 min-w-[116px] tabular-nums">
                          <span className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                            {rate.toFixed(1)}%
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">{s.ranks[idx]}回</span>
                          {diff !== null && <DiffBadge diff={diff} lowerIsBetter={idx === 3} decimals={1} />}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-200/80 dark:border-slate-800">
                  <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-600 dark:text-slate-300">連対率（基準50%）</span>
                      <div className="flex items-center gap-1.5 tabular-nums">
                        <span className="font-extrabold text-cyan-600 dark:text-cyan-400">
                          {s.renTaiRate.toFixed(1)}%
                        </span>
                        {baseline && <DiffBadge diff={s.renTaiRate - baseline.renTaiRate} decimals={1} />}
                      </div>
                    </div>
                    <div className="relative h-2 rounded-full bg-slate-200 dark:bg-slate-700">
                      <div
                        className="h-full rounded-full bg-cyan-500 transition-all"
                        style={{ width: `${Math.min(100, s.renTaiRate)}%` }}
                      />
                      <div className="absolute -top-0.5 left-1/2 w-0.5 h-3 bg-slate-500 dark:bg-slate-300" />
                    </div>
                  </div>

                  <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-600 dark:text-slate-300">ラス回避率（基準75%）</span>
                      <div className="flex items-center gap-1.5 tabular-nums">
                        <span className="font-extrabold text-emerald-600 dark:text-emerald-400">
                          {s.avoidLastRate.toFixed(1)}%
                        </span>
                        {baseline && <DiffBadge diff={s.avoidLastRate - baseline.avoidLastRate} decimals={1} />}
                      </div>
                    </div>
                    <div className="relative h-2 rounded-full bg-slate-200 dark:bg-slate-700">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all"
                        style={{ width: `${Math.min(100, s.avoidLastRate)}%` }}
                      />
                      <div className="absolute -top-0.5 left-3/4 w-0.5 h-3 bg-slate-500 dark:bg-slate-300" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* ===== ③ 直近20戦フォーム帯 ===== */}
          {recent20.length > 0 && recent20Stats && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Flame size={14} className="text-amber-500" />
                  直近{recent20.length}戦フォーム
                  <span className="text-[10px] font-medium text-slate-400">（左: 古 → 右: 最新）</span>
                </h3>
                <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
                  <span className="text-slate-500 dark:text-slate-400">
                    平順{' '}
                    <strong className="text-slate-800 dark:text-slate-100">
                      {recent20Stats.avgRank.toFixed(2)}
                    </strong>
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">[{recent20Stats.ranks.join('-')}]</span>
                  <span
                    className={`font-bold ${
                      recent20Stats.totalPt >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {recent20Stats.totalPt > 0 ? `+${recent20Stats.totalPt}` : recent20Stats.totalPt}pt
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recent20.map((r, i) => {
                  const isLatest = i === recent20.length - 1;
                  return (
                    <div
                      key={r.id ?? r.gameIndex ?? i}
                      title={`#${r.gameIndex ?? ''} ${r.date.replace('T', ' ').slice(0, 16)} / ${r.room} ${r.rule} / ${r.rank}位 / ${(r.delta ?? 0) > 0 ? '+' : ''}${r.delta ?? 0}pt`}
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-extrabold tabular-nums transition-transform hover:scale-110 ${
                        RANK_CHIP_CLASS[r.rank] ?? 'bg-slate-400 text-white'
                      } ${isLatest ? 'ring-2 ring-offset-2 ring-indigo-500 dark:ring-offset-slate-900' : ''}`}
                    >
                      {r.rank}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===== ④ 卓・ルール別比較（クリックで切替） ===== */}
          {comparisons.length > 1 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
                <Layers size={14} className="text-indigo-500 dark:text-indigo-400" />
                卓・ルール別比較（全期間・クリックで切替）
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                {comparisons.map(({ room, rule, label, accent, stats: cs }) => {
                  const isActive = roomFilter === room && effectiveTab === rule;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        setRoomFilter(room);
                        setActiveTab(rule);
                      }}
                      className={`text-left rounded-xl p-3.5 border transition-all ${
                        isActive
                          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/10 shadow-sm'
                          : 'border-slate-200/80 dark:border-slate-700/60 bg-slate-50/90 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className={`text-xs font-extrabold ${accent}`}>{label}</span>
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                          {cs.count}戦
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center tabular-nums mb-2.5">
                        <div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">平順</div>
                          <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                            {cs.avgRank.toFixed(2)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">安定段位</div>
                          <div className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                            {cs.stableDan}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400">獲得Pt</div>
                          <div
                            className={`text-sm font-extrabold ${
                              cs.totalPt >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {cs.totalPt > 0 ? `+${cs.totalPt}` : cs.totalPt}
                          </div>
                        </div>
                      </div>
                      <div className="flex h-2 w-full rounded-full overflow-hidden mb-1.5">
                        {cs.ranks.map((cnt, idx) =>
                          cnt > 0 ? (
                            <div
                              key={idx}
                              style={{ width: `${(cnt / cs.count) * 100}%`, backgroundColor: RANK_COLORS[idx] }}
                            />
                          ) : null
                        )}
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>トップ {cs.topRate.toFixed(1)}%</span>
                        <span>ラス {cs.lastRate.toFixed(1)}%</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===== ⑤ 段位別比較（クリックで段位絞込） ===== */}
          {danComparisons.length > 1 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
                <Award size={14} className="text-indigo-500 dark:text-indigo-400" />
                段位別比較（クリックで段位フィルター切替）
              </h3>
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right whitespace-nowrap tabular-nums">
                    <thead className="bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                      <tr>
                        <th className="px-3 py-2.5 text-left">段位</th>
                        <th className="px-3 py-2.5">対局</th>
                        <th className="px-3 py-2.5">平順</th>
                        <th className="px-3 py-2.5 text-center">順位</th>
                        <th className="px-3 py-2.5 text-emerald-600 dark:text-emerald-400">トップ率</th>
                        <th className="px-3 py-2.5 text-cyan-600 dark:text-cyan-400">連対率</th>
                        <th className="px-3 py-2.5 text-rose-600 dark:text-rose-400">ラス率</th>
                        <th className="px-3 py-2.5 text-indigo-600 dark:text-indigo-400">安定段位</th>
                        <th className="px-3 py-2.5">獲得Pt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                      {danComparisons.map(({ dan, stats: ds }) => {
                        const isActive = effectiveDanFilter === dan;
                        return (
                          <tr
                            key={dan}
                            onClick={() => setDanFilter(isActive ? '全段位' : dan)}
                            className={`cursor-pointer transition-colors ${
                              isActive
                                ? 'bg-indigo-50/90 dark:bg-indigo-500/15'
                                : 'hover:bg-slate-100/70 dark:hover:bg-slate-800/40'
                            }`}
                            title={isActive ? 'クリックで全段位に戻す' : `クリックで${dan}のみに絞り込み`}
                          >
                            <td className="px-3 py-2.5 text-left font-extrabold text-slate-800 dark:text-slate-100">
                              <span className="inline-flex items-center gap-1.5">
                                {dan}
                                {isActive && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9.5px]">
                                    選択中
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-slate-700 dark:text-slate-200">{ds.count}</td>
                            <td className="px-3 py-2.5 font-extrabold text-slate-800 dark:text-slate-100">{ds.avgRank.toFixed(2)}</td>
                            <td className="px-3 py-2.5 text-center text-slate-600 dark:text-slate-300">{ds.ranks.join('-')}</td>
                            <td className="px-3 py-2.5 font-semibold text-emerald-600 dark:text-emerald-400">{ds.topRate.toFixed(1)}%</td>
                            <td className="px-3 py-2.5 font-semibold text-cyan-600 dark:text-cyan-400">{ds.renTaiRate.toFixed(1)}%</td>
                            <td className="px-3 py-2.5 font-semibold text-rose-600 dark:text-rose-400">{ds.lastRate.toFixed(1)}%</td>
                            <td className="px-3 py-2.5 font-bold text-indigo-600 dark:text-indigo-400">{ds.stableDan}</td>
                            <td
                              className={`px-3 py-2.5 font-bold ${
                                ds.totalPt >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {ds.totalPt > 0 ? `+${ds.totalPt}` : ds.totalPt}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
});

export default StatsByCondition;
