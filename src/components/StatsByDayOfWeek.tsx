import React, { useMemo, useState } from 'react';
import { GameRecord } from '../types';

interface Props {
  records: GameRecord[];
}

const DAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'] as const;
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // 月〜日

type RuleKey = 'both' | 'east' | 'south';

interface DayStats {
  count: number;
  eastCount: number;
  southCount: number;
  totalRank: number;
  ranks: [number, number, number, number];
  totalPt: number;
  totalRDelta: number;
  sdNum: number;
  sdDen: number;
}

function emptyStats(): DayStats {
  return {
    count: 0,
    eastCount: 0,
    southCount: 0,
    totalRank: 0,
    ranks: [0, 0, 0, 0],
    totalPt: 0,
    totalRDelta: 0,
    sdNum: 0,
    sdDen: 0,
  };
}

function StatsRow({
  label,
  d,
  highlight,
}: {
  label: string;
  d: DayStats;
  highlight: boolean;
}) {
  if (d.count === 0) {
    return (
      <tr className={highlight ? 'bg-slate-50/40 dark:bg-slate-900/25' : ''}>
        <td className="px-3 py-2.5 text-left text-xs font-bold text-slate-500 dark:text-slate-400">{label}</td>
        <td colSpan={11} className="px-3 py-2.5 text-center text-xs text-slate-400">
          データなし
        </td>
      </tr>
    );
  }

  const avgRank = d.totalRank / d.count;
  const topRate = (d.ranks[0] / d.count) * 100;
  const rentaiRate = ((d.ranks[0] + d.ranks[1]) / d.count) * 100;
  const lastRate = (d.ranks[3] / d.count) * 100;
  const avgPt = d.totalPt / d.count;
  const stableDan = d.sdDen > 0 ? (d.sdNum / d.sdDen).toFixed(2) : '-';

  return (
    <tr
      className={`transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/40 tabular-nums ${
        highlight ? 'bg-slate-50/40 dark:bg-slate-900/25' : ''
      }`}
    >
      <td className="px-3 py-2.5 text-left text-xs font-bold text-slate-800 dark:text-slate-100">{label}</td>
      <td className="px-3 py-2.5 text-right text-xs font-semibold text-slate-700 dark:text-slate-200">{d.count}</td>
      <td className="px-3 py-2.5 text-right text-xs text-slate-500 dark:text-slate-400">
        {d.eastCount}/{d.southCount}
      </td>
      <td className="px-3 py-2.5 text-right text-xs font-bold text-slate-800 dark:text-slate-100">
        {avgRank.toFixed(2)}
      </td>
      <td className="px-3 py-2.5 text-center text-xs text-slate-600 dark:text-slate-300">
        {d.ranks.join('-')}
      </td>
      <td className="px-3 py-2.5 text-right text-xs font-semibold text-emerald-600 dark:text-emerald-400">
        {topRate.toFixed(1)}%
      </td>
      <td className="px-3 py-2.5 text-right text-xs font-semibold text-cyan-600 dark:text-cyan-400">
        {rentaiRate.toFixed(1)}%
      </td>
      <td className="px-3 py-2.5 text-right text-xs font-semibold text-rose-600 dark:text-rose-400">
        {lastRate.toFixed(1)}%
      </td>
      <td className="px-3 py-2.5 text-right text-xs font-bold text-indigo-600 dark:text-indigo-400">
        {stableDan}
      </td>
      <td
        className={`px-3 py-2.5 text-right text-xs font-bold ${
          d.totalPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
        }`}
      >
        {d.totalPt > 0 ? `+${d.totalPt}` : d.totalPt}
      </td>
      <td
        className={`px-3 py-2.5 text-right text-xs font-bold ${
          d.totalRDelta >= 0 ? 'text-purple-600 dark:text-purple-400' : 'text-rose-600 dark:text-rose-400'
        }`}
      >
        {d.totalRDelta > 0 ? `+${d.totalRDelta.toFixed(1)}` : d.totalRDelta.toFixed(1)}
      </td>
      <td
        className={`px-3 py-2.5 text-right text-xs font-bold ${
          avgPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
        }`}
      >
        {avgPt > 0 ? `+${avgPt.toFixed(1)}` : avgPt.toFixed(1)}
      </td>
    </tr>
  );
}

const StatsByDayOfWeek = React.memo(function StatsByDayOfWeek({ records }: Props) {
  const [selectedRule, setSelectedRule] = useState<RuleKey>('both');

  const dayData = useMemo(() => {
    const east: DayStats[] = Array.from({ length: 7 }, emptyStats);
    const south: DayStats[] = Array.from({ length: 7 }, emptyStats);
    const both: DayStats[] = Array.from({ length: 7 }, emptyStats);
    const dowCache = new Map<string, number>();

    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      const dayKey = r.date.slice(0, 10);
      let dow = dowCache.get(dayKey);
      if (dow === undefined) {
        dow = new Date(r.date).getDay();
        dowCache.set(dayKey, dow);
      }
      const isEast = r.rule === '東風';
      const target = isEast ? east[dow] : south[dow];
      const btarget = both[dow];

      for (const d of [target, btarget]) {
        d.count += 1;
        d.totalRank += r.rank;
        if (r.rank >= 1 && r.rank <= 4) d.ranks[r.rank - 1] += 1;
        d.totalPt += r.delta || 0;
        d.totalRDelta += r.ratingDelta || 0;
        if (r.rank === 1) d.sdNum += r.room === '鳳凰卓' ? 6 : 5;
        else if (r.rank === 2) d.sdNum += r.room === '鳳凰卓' ? 3 : 2;
        else if (r.rank === 4) {
          d.sdNum -= 2;
          d.sdDen += 1;
        }
      }
      if (isEast) {
        target.eastCount += 1;
        btarget.eastCount += 1;
      } else {
        target.southCount += 1;
        btarget.southCount += 1;
      }
    }

    return { east, south, both };
  }, [records]);

  const data = dayData[selectedRule];

  const summary = useMemo(() => {
    let bestDay = -1;
    let bestAvg = Infinity;
    let worstDay = -1;
    let worstAvg = -Infinity;
    let busiestDay = -1;
    let busiestCount = 0;

    for (const dow of DAY_ORDER) {
      const d = data[dow];
      if (d.count === 0) continue;
      const avg = d.totalRank / d.count;
      if (avg < bestAvg) {
        bestAvg = avg;
        bestDay = dow;
      }
      if (avg > worstAvg) {
        worstAvg = avg;
        worstDay = dow;
      }
      if (d.count > busiestCount) {
        busiestCount = d.count;
        busiestDay = dow;
      }
    }
    return { bestDay, bestAvg, worstDay, worstAvg, busiestDay, busiestCount };
  }, [data]);

  if (records.length === 0) {
    return (
      <div className="py-14 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/30">
        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">データがありません</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ===== コントロールバー ===== */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
          {(
            [
              { id: 'both', label: '全ルール' },
              { id: 'east', label: '東風のみ' },
              { id: 'south', label: '東南のみ' },
            ] as { id: RuleKey; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              onClick={() => setSelectedRule(opt.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                selectedRule === opt.id
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* ===== ハイライトカード ===== */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">最も得意な曜日（平順）</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
              {summary.bestDay >= 0 ? `${DAY_LABELS[summary.bestDay]}曜日` : '-'}
            </span>
            {summary.bestDay >= 0 && (
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                {summary.bestAvg.toFixed(2)}
              </span>
            )}
          </div>
        </div>
        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">最も苦手な曜日（平順）</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-extrabold text-rose-600 dark:text-rose-400">
              {summary.worstDay >= 0 ? `${DAY_LABELS[summary.worstDay]}曜日` : '-'}
            </span>
            {summary.worstDay >= 0 && (
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                {summary.worstAvg.toFixed(2)}
              </span>
            )}
          </div>
        </div>
        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">最も対局が多い曜日</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">
              {summary.busiestDay >= 0 ? `${DAY_LABELS[summary.busiestDay]}曜日` : '-'}
            </span>
            {summary.busiestDay >= 0 && (
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                {summary.busiestCount}戦
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ===== 曜日別テーブル ===== */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-center whitespace-nowrap">
            <thead className="bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="px-3 py-2.5 text-left">曜日</th>
                <th className="px-3 py-2.5 text-right">対局</th>
                <th className="px-3 py-2.5 text-right text-slate-400 dark:text-slate-500">東/南</th>
                <th className="px-3 py-2.5 text-right">平順</th>
                <th className="px-3 py-2.5 text-center">順位</th>
                <th className="px-3 py-2.5 text-right text-emerald-600 dark:text-emerald-400">トップ率</th>
                <th className="px-3 py-2.5 text-right text-cyan-600 dark:text-cyan-400">連対率</th>
                <th className="px-3 py-2.5 text-right text-rose-600 dark:text-rose-400">ラス率</th>
                <th className="px-3 py-2.5 text-right text-indigo-600 dark:text-indigo-400">安定段位</th>
                <th className="px-3 py-2.5 text-right">獲得Pt</th>
                <th className="px-3 py-2.5 text-right text-purple-600 dark:text-purple-400">R変動</th>
                <th className="px-3 py-2.5 text-right">平均Pt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
              {DAY_ORDER.map((dow, i) => (
                <StatsRow key={dow} label={`${DAY_LABELS[dow]}曜日`} d={data[dow]} highlight={i % 2 !== 0} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});

export default StatsByDayOfWeek;