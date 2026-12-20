import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts';
import {
  Clock,
  Flame,
  AlertTriangle,
  Activity,
  Layers,
  Info,
  CalendarClock,
  Zap,
} from 'lucide-react';
import { GameRecord, Room, Rule } from '../types';
import {
  BucketStats,
  DAY_LABELS,
  DAY_ORDER,
  TIME_BLOCKS,
  buildHourlyStats,
  buildDailySessionStats,
} from '../utils/timeSessionStats';

const RANK_CHIP_CLASS: Record<number, string> = {
  1: 'bg-emerald-500 text-white',
  2: 'bg-amber-500 text-white',
  3: 'bg-purple-500 text-white',
  4: 'bg-rose-500 text-white',
};

interface TooltipPayloadItem {
  dataKey?: string;
  value?: number;
  payload?: { label?: string; count?: number; avgRank?: number | null; topRate?: number; lastRate?: number; totalPt?: number };
}

function ComboTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayloadItem[] }) {
  if (!active || !payload || payload.length === 0 || !payload[0].payload) return null;
  const p = payload[0].payload;
  if (!p.count) return null;
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 shadow-lg px-3 py-2 text-xs tabular-nums space-y-1">
      <div className="font-extrabold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800 pb-1">
        {p.label}
      </div>
      <div className="flex justify-between gap-4">
        <span className="text-slate-500 dark:text-slate-400">対局数</span>
        <span className="font-bold text-slate-800 dark:text-slate-100">{p.count}戦</span>
      </div>
      {p.avgRank !== null && p.avgRank !== undefined && (
        <div className="flex justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">平均順位</span>
          <span
            className={`font-extrabold ${
              p.avgRank <= 2.45
                ? 'text-emerald-600 dark:text-emerald-400'
                : p.avgRank >= 2.55
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-800 dark:text-slate-100'
            }`}
          >
            {p.avgRank.toFixed(2)}
          </span>
        </div>
      )}
      {p.topRate !== undefined && (
        <div className="flex justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">トップ / ラス</span>
          <span className="font-bold text-slate-700 dark:text-slate-200">
            {p.topRate.toFixed(1)}% / {(p.lastRate ?? 0).toFixed(1)}%
          </span>
        </div>
      )}
      {p.totalPt !== undefined && (
        <div className="flex justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">獲得Pt</span>
          <span
            className={`font-bold ${
              p.totalPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {p.totalPt > 0 ? `+${p.totalPt}` : p.totalPt}
          </span>
        </div>
      )}
    </div>
  );
}

export function StatsBucketTable({
  firstHeader,
  rows,
}: {
  firstHeader: string;
  rows: BucketStats[];
}) {
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-center whitespace-nowrap tabular-nums">
          <thead className="bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
            <tr>
              <th className="px-3 py-2.5 text-left">{firstHeader}</th>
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
            {rows.map((d, i) => {
              const highlight = i % 2 !== 0;
              if (d.count === 0) {
                return (
                  <tr key={d.key} className={highlight ? 'bg-slate-50/40 dark:bg-slate-900/25' : ''}>
                    <td className="px-3 py-2.5 text-left font-bold text-slate-500 dark:text-slate-400">{d.label}</td>
                    <td colSpan={11} className="px-3 py-2.5 text-center text-slate-400">
                      データなし
                    </td>
                  </tr>
                );
              }
              return (
                <tr
                  key={d.key}
                  className={`transition-colors hover:bg-slate-100/70 dark:hover:bg-slate-800/40 ${
                    highlight ? 'bg-slate-50/40 dark:bg-slate-900/25' : ''
                  }`}
                >
                  <td className="px-3 py-2.5 text-left font-bold text-slate-800 dark:text-slate-100">{d.label}</td>
                  <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-slate-200">{d.count}</td>
                  <td className="px-3 py-2.5 text-right text-slate-500 dark:text-slate-400">
                    {d.eastCount}/{d.southCount}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-extrabold ${
                      (d.avgRank ?? 2.5) <= 2.4
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : (d.avgRank ?? 2.5) >= 2.6
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {d.avgRank !== null ? d.avgRank.toFixed(2) : '-'}
                  </td>
                  <td className="px-3 py-2.5 text-center text-slate-600 dark:text-slate-300">
                    {d.ranks.join('-')}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                    {d.topRate.toFixed(1)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold text-cyan-600 dark:text-cyan-400">
                    {d.rentaiRate.toFixed(1)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                    {d.lastRate.toFixed(1)}%
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-indigo-600 dark:text-indigo-400">
                    {d.stableDan}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-bold ${
                      d.totalPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {d.totalPt > 0 ? `+${d.totalPt}` : d.totalPt}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-bold ${
                      d.totalRDelta >= 0 ? 'text-purple-600 dark:text-purple-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {d.totalRDelta > 0 ? `+${d.totalRDelta}` : d.totalRDelta}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-bold ${
                      d.avgPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {d.avgPt > 0 ? `+${d.avgPt.toFixed(1)}` : d.avgPt.toFixed(1)}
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

function getHeatmapCellStyle(avgRank: number | null, count: number): string {
  if (count === 0 || avgRank === null) {
    return 'bg-slate-100/50 dark:bg-slate-900/40 text-slate-400 dark:text-slate-600';
  }
  const lowSample = count < 3;
  if (avgRank <= 2.25) {
    return lowSample
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
      : 'bg-emerald-500/30 text-emerald-900 dark:text-emerald-100 border border-emerald-500/40';
  }
  if (avgRank <= 2.42) {
    return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200';
  }
  if (avgRank >= 2.75) {
    return lowSample
      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
      : 'bg-rose-500/30 text-rose-900 dark:text-rose-100 border border-rose-500/40';
  }
  if (avgRank >= 2.58) {
    return 'bg-rose-500/15 text-rose-800 dark:text-rose-200';
  }
  return 'bg-slate-200/70 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200';
}

export const HourlyAnalysisView = React.memo(function HourlyAnalysisView({
  records,
}: {
  records: GameRecord[];
}) {
  const hourly = useMemo(() => buildHourlyStats(records), [records]);

  const chartData = useMemo(
    () =>
      hourly.hours.map((h) => ({
        name: `${h.subLabel}`,
        label: h.label,
        count: h.count,
        avgRank: h.avgRank !== null ? Number(h.avgRank.toFixed(2)) : null,
        topRate: h.topRate,
        lastRate: h.lastRate,
        totalPt: h.totalPt,
      })),
    [hourly.hours]
  );

  if (hourly.totalWithTime === 0) {
    return (
      <div className="py-12 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500 dark:text-slate-400">
        時刻データを含む対局がありません。
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* ハイライト */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            最も得意な時間帯{hourly.highlights.minSampleUsed >= 5 ? '（5戦以上）' : ''}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
              {hourly.highlights.best?.subLabel ?? '-'}
            </span>
            {hourly.highlights.best?.avgRank !== null && hourly.highlights.best?.avgRank !== undefined && (
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {hourly.highlights.best.avgRank.toFixed(2)} ({hourly.highlights.best.count}戦)
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            最も苦手な時間帯{hourly.highlights.minSampleUsed >= 5 ? '（5戦以上）' : ''}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-extrabold text-rose-600 dark:text-rose-400">
              {hourly.highlights.worst?.subLabel ?? '-'}
            </span>
            {hourly.highlights.worst?.avgRank !== null && hourly.highlights.worst?.avgRank !== undefined && (
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {hourly.highlights.worst.avgRank.toFixed(2)} ({hourly.highlights.worst.count}戦)
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">最も対局が多い時間帯</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-extrabold text-indigo-600 dark:text-indigo-400">
              {hourly.highlights.busiest?.subLabel ?? '-'}
            </span>
            {hourly.highlights.busiest && (
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {hourly.highlights.busiest.count}戦
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 深夜帯アラート */}
      {hourly.lateNightDiff !== null && hourly.lateNightDiff >= 0.1 && (
        <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/30 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 tabular-nums">
          <AlertTriangle size={15} className="shrink-0" />
          <span>
            深夜帯（0:00〜3:59）の平均順位が全体平均より{' '}
            <strong>+{hourly.lateNightDiff.toFixed(2)}</strong> 悪化しています（{hourly.blocks[0].count}戦）。睡眠不足や疲労によるミスに注意してみてください。
          </span>
        </div>
      )}

      {hourly.skippedNoTime > 0 && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Info size={13} className="shrink-0" />
          <span>時刻情報を持たない {hourly.skippedNoTime} 戦は時間帯集計から除外しています。</span>
        </div>
      )}

      {/* 24時間チャート */}
      <div className="rounded-2xl p-4 bg-white/95 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/70 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Clock size={14} className="text-indigo-500 dark:text-indigo-400" />
            24時間別 対局数と平均順位（上ほど好調）
          </h3>
          <div className="flex items-center gap-3 text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500/60" /> 対局数
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-3 h-0.5 bg-emerald-500" /> 平均順位
            </span>
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} interval={1} />
              <YAxis
                yAxisId="count"
                orientation="right"
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                allowDecimals={false}
              />
              <YAxis
                yAxisId="rank"
                reversed
                domain={[1.5, 3.5]}
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                tickFormatter={(v: number) => v.toFixed(1)}
              />
              <ReferenceLine yAxisId="rank" y={2.5} stroke="#64748b" strokeDasharray="4 4" strokeOpacity={0.55} />
              <Tooltip content={<ComboTooltip />} />
              <Bar yAxisId="count" dataKey="count" fill="#6366f1" fillOpacity={0.45} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <Line
                yAxisId="rank"
                type="monotone"
                dataKey="avgRank"
                stroke="#10b981"
                strokeWidth={2.2}
                dot={{ r: 3, fill: '#10b981' }}
                connectNulls
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 6時間帯ブロック表 */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <Layers size={14} className="text-indigo-500 dark:text-indigo-400" />
          時間帯ブロック別成績
        </h3>
        <StatsBucketTable firstHeader="時間帯" rows={hourly.blocks} />
      </div>

      {/* 曜日 × 時間帯ヒートマップ */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
            <Activity size={14} className="text-indigo-500 dark:text-indigo-400" />
            曜日 × 時間帯 ヒートマップ（平均順位 / 対局数）
          </h3>
          <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
            ※ 実際の時計時刻・曜日で分類 / 緑: 好調・赤: 不調
          </span>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 p-3 overflow-x-auto">
          <table className="w-full text-[11px] border-separate border-spacing-1 min-w-[520px] tabular-nums">
            <thead>
              <tr className="text-slate-500 dark:text-slate-400 font-bold">
                <th className="text-left px-2 py-1 w-12">曜日</th>
                {TIME_BLOCKS.map((blk) => (
                  <th key={blk.key} className="px-1 py-1 text-center">
                    {blk.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {DAY_ORDER.map((dow, rowIdx) => (
                <tr key={dow}>
                  <td className="px-2 py-1 font-bold text-slate-700 dark:text-slate-200">
                    {DAY_LABELS[dow]}曜
                  </td>
                  {hourly.heatmap[rowIdx].map((cell) => (
                    <td
                      key={cell.key}
                      title={`${cell.label}: ${cell.count}戦 / 平順 ${cell.avgRank !== null ? cell.avgRank.toFixed(2) : '-'}`}
                      className={`rounded-lg px-2 py-2 text-center ${getHeatmapCellStyle(cell.avgRank, cell.count)}`}
                    >
                      {cell.count > 0 && cell.avgRank !== null ? (
                        <>
                          <div className="font-extrabold leading-tight">{cell.avgRank.toFixed(2)}</div>
                          <div className="text-[9.5px] opacity-80">{cell.count}戦</div>
                        </>
                      ) : (
                        <span className="text-[10px]">-</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});

export const SessionAnalysisView = React.memo(function SessionAnalysisView({
  allRecords,
  roomFilter,
  ruleFilter,
  limit,
  dayRolloverHour,
  sessionGapMinutes,
}: {
  allRecords: GameRecord[];
  roomFilter: '全卓' | Room;
  ruleFilter: 'すべて' | Rule;
  limit: number | 'all';
  dayRolloverHour: number;
  sessionGapMinutes: number;
}) {
  const stats = useMemo(
    () =>
      buildDailySessionStats(allRecords, {
        roomFilter,
        ruleFilter,
        limit,
        dayRolloverHour,
        sessionGapMinutes,
      }),
    [allRecords, roomFilter, ruleFilter, limit, dayRolloverHour, sessionGapMinutes]
  );

  const gameOrderChartData = useMemo(
    () =>
      stats.gameOrderBuckets.map((b) => ({
        name: b.subLabel ?? b.label,
        label: b.label,
        count: b.count,
        avgRank: b.avgRank !== null ? Number(b.avgRank.toFixed(2)) : null,
        topRate: b.topRate,
        lastRate: b.lastRate,
        totalPt: b.totalPt,
      })),
    [stats.gameOrderBuckets]
  );

  if (stats.matchedGameCount === 0) {
    return (
      <div className="py-12 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500 dark:text-slate-400">
        条件に一致する対局データがありません。
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* サマリーカード */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">稼働日数 / 1日平均</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-extrabold text-slate-800 dark:text-slate-100">{stats.totalDays}日</span>
            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
              {stats.avgGamesPerDay.toFixed(1)}戦/日
            </span>
          </div>
        </div>

        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">1日最大打数</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-extrabold text-amber-600 dark:text-amber-400">{stats.maxGamesInDay}戦</span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              ({dayRolloverHour === 0 ? '0:00区切り' : `${dayRolloverHour}:00区切り`})
            </span>
          </div>
        </div>

        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">セッション数 / 平均長</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-lg font-extrabold text-slate-800 dark:text-slate-100">{stats.totalSessions}回</span>
            <span className="text-xs font-bold text-cyan-600 dark:text-cyan-400">
              {stats.avgGamesPerSession.toFixed(1)}戦/回
            </span>
          </div>
        </div>

        <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            好調な打数帯{stats.gameOrderHighlights.minSampleUsed >= 5 ? '（5戦以上）' : ''}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
              {stats.gameOrderHighlights.best?.label ?? '-'}
            </span>
            {stats.gameOrderHighlights.best?.avgRank !== null && stats.gameOrderHighlights.best?.avgRank !== undefined && (
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                {stats.gameOrderHighlights.best.avgRank.toFixed(2)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ティルト警告インサイト */}
      {stats.tiltDiffAfter2Lasts !== null && stats.tiltDiffAfter2Lasts >= 0.15 ? (
        <div className="p-3 rounded-xl bg-rose-50/80 dark:bg-rose-500/10 border border-rose-300/70 dark:border-rose-500/30 flex items-center gap-2 text-xs text-rose-800 dark:text-rose-200 tabular-nums">
          <Zap size={15} className="shrink-0" />
          <span>
            同じセッション内で<strong>2連続ラス以上の直後</strong>の平均順位が全体平均より{' '}
            <strong>+{stats.tiltDiffAfter2Lasts.toFixed(2)}</strong> 悪化しています（{stats.afterRankBuckets[3].count}戦）。連敗時は一度席を離れるのが有効そうです。
          </span>
        </div>
      ) : stats.tiltDiffAfterLast !== null && stats.tiltDiffAfterLast >= 0.12 ? (
        <div className="p-3 rounded-xl bg-amber-50/80 dark:bg-amber-500/10 border border-amber-300/70 dark:border-amber-500/30 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200 tabular-nums">
          <AlertTriangle size={15} className="shrink-0" />
          <span>
            同じセッション内で<strong>ラス直後の次戦</strong>の平均順位が全体平均より{' '}
            <strong>+{stats.tiltDiffAfterLast.toFixed(2)}</strong> 悪化しています（{stats.afterRankBuckets[2].count}戦）。ラス後は小休止を入れると安定しやすい傾向です。
          </span>
        </div>
      ) : null}

      {(roomFilter !== '全卓' || ruleFilter !== 'すべて') && (
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Info size={13} className="shrink-0" />
          <span>
            「その日の何戦目か」「直前の着順・連敗」は全卓を通した時系列上で判定し、選択条件（{roomFilter} / {ruleFilter}）に合致する対局を集計しています。
          </span>
        </div>
      )}

      {/* ① その日の何戦目か チャート */}
      <div className="rounded-2xl p-4 bg-white/95 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/70 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Flame size={14} className="text-indigo-500 dark:text-indigo-400" />
            その日の何戦目か別 成績推移（集中力・疲労傾向 / 上ほど好調）
          </h3>
          <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
            点線: 2.50基準
          </span>
        </div>
        <div className="h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={gameOrderChartData} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94a3b8' }} />
              <YAxis
                yAxisId="count"
                orientation="right"
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                allowDecimals={false}
              />
              <YAxis
                yAxisId="rank"
                reversed
                domain={[1.5, 3.5]}
                tick={{ fontSize: 10, fill: '#94a3b8' }}
                tickFormatter={(v: number) => v.toFixed(1)}
              />
              <ReferenceLine yAxisId="rank" y={2.5} stroke="#64748b" strokeDasharray="4 4" strokeOpacity={0.55} />
              <Tooltip content={<ComboTooltip />} />
              <Bar yAxisId="count" dataKey="count" fill="#06b6d4" fillOpacity={0.45} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              <Line
                yAxisId="rank"
                type="monotone"
                dataKey="avgRank"
                stroke="#6366f1"
                strokeWidth={2.4}
                dot={{ r: 3.5, fill: '#6366f1' }}
                connectNulls
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ① その日の何戦目か 表 */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <CalendarClock size={14} className="text-indigo-500 dark:text-indigo-400" />
          その日の何戦目か別 詳細
        </h3>
        <StatsBucketTable firstHeader="打順" rows={stats.gameOrderBuckets} />
      </div>

      {/* ② 1日の総打数レンジ別 */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <Layers size={14} className="text-indigo-500 dark:text-indigo-400" />
          1日の総打数レンジ別（打ちすぎ日の傾向）
        </h3>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right whitespace-nowrap tabular-nums">
              <thead className="bg-slate-100 dark:bg-slate-800/95 text-slate-600 dark:text-slate-300 font-bold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-3 py-2.5 text-left">1日の打数</th>
                  <th className="px-3 py-2.5">日数</th>
                  <th className="px-3 py-2.5">対局</th>
                  <th className="px-3 py-2.5">平順</th>
                  <th className="px-3 py-2.5 text-emerald-600 dark:text-emerald-400">トップ率</th>
                  <th className="px-3 py-2.5 text-rose-600 dark:text-rose-400">ラス率</th>
                  <th className="px-3 py-2.5">勝日率</th>
                  <th className="px-3 py-2.5">合計Pt</th>
                  <th className="px-3 py-2.5">平均Pt/日</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                {stats.dailyVolumeBuckets.map((row, idx) =>
                  row.days === 0 ? (
                    <tr key={row.key} className={idx % 2 !== 0 ? 'bg-slate-50/40 dark:bg-slate-900/25' : ''}>
                      <td className="px-3 py-2.5 text-left font-bold text-slate-500 dark:text-slate-400">{row.label}</td>
                      <td colSpan={8} className="px-3 py-2.5 text-center text-slate-400">
                        データなし
                      </td>
                    </tr>
                  ) : (
                    <tr
                      key={row.key}
                      className={`hover:bg-slate-100/70 dark:hover:bg-slate-800/40 ${
                        idx % 2 !== 0 ? 'bg-slate-50/40 dark:bg-slate-900/25' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 text-left font-bold text-slate-800 dark:text-slate-100">{row.label}</td>
                      <td className="px-3 py-2.5 text-slate-700 dark:text-slate-200 font-semibold">{row.days}日</td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-300">{row.count}</td>
                      <td
                        className={`px-3 py-2.5 font-extrabold ${
                          (row.avgRank ?? 2.5) <= 2.4
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : (row.avgRank ?? 2.5) >= 2.6
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-800 dark:text-slate-100'
                        }`}
                      >
                        {row.avgRank !== null ? row.avgRank.toFixed(2) : '-'}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-emerald-600 dark:text-emerald-400">{row.topRate.toFixed(1)}%</td>
                      <td className="px-3 py-2.5 font-semibold text-rose-600 dark:text-rose-400">{row.lastRate.toFixed(1)}%</td>
                      <td className="px-3 py-2.5 font-bold text-cyan-600 dark:text-cyan-400">{row.plusDayRate.toFixed(0)}%</td>
                      <td
                        className={`px-3 py-2.5 font-bold ${
                          row.totalPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {row.totalPt > 0 ? `+${row.totalPt}` : row.totalPt}
                      </td>
                      <td
                        className={`px-3 py-2.5 font-bold ${
                          row.avgPtPerDay >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {row.avgPtPerDay > 0 ? `+${row.avgPtPerDay.toFixed(1)}` : row.avgPtPerDay.toFixed(1)}
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ③ 連敗後・直前着順（ティルト分析） */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
            <Zap size={14} className="text-amber-500" />
            同セッション内 直前着順の次戦成績（続行・ティルト傾向）
          </h3>
          <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
            間隔 {sessionGapMinutes}分超で別セッション扱い
          </span>
        </div>
        <StatsBucketTable firstHeader="直前状況" rows={stats.afterRankBuckets} />
      </div>

      {/* ④ セッション長別 */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <Activity size={14} className="text-indigo-500 dark:text-indigo-400" />
          連続セッション長別成績
        </h3>
        <StatsBucketTable firstHeader="セッション長" rows={stats.sessionLengthBuckets} />
      </div>

      {/* ⑤ 直近セッション一覧 */}
      {stats.recentSessions.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
            <Clock size={14} className="text-indigo-500 dark:text-indigo-400" />
            直近のセッション一覧（最新{stats.recentSessions.length}件）
          </h3>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden divide-y divide-slate-200/70 dark:divide-slate-800/60">
            {stats.recentSessions.map((sess) => (
              <div
                key={sess.id}
                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-100">
                      {sess.startLabel}
                      {sess.count > 1 && ` 〜 ${sess.endLabel}`}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      {sess.count}戦{sess.durationMinutes > 0 ? ` / ${sess.durationMinutes}分` : ''}
                    </span>
                    {sess.endedWithLast && (
                      <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300">
                        ラス止め
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {sess.ranks.slice(0, 20).map((rk, i) => (
                      <span
                        key={i}
                        className={`w-5 h-5 rounded-md flex items-center justify-center text-[10.5px] font-extrabold ${
                          RANK_CHIP_CLASS[rk] ?? 'bg-slate-400 text-white'
                        }`}
                      >
                        {rk}
                      </span>
                    ))}
                    {sess.ranks.length > 20 && (
                      <span className="text-[10.5px] text-slate-500 self-center">+{sess.ranks.length - 20}戦</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">平順</div>
                    <div className="font-extrabold text-slate-800 dark:text-slate-100">{sess.avgRank.toFixed(2)}</div>
                  </div>
                  <div className="text-right min-w-[54px]">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">獲得Pt</div>
                    <div
                      className={`font-extrabold ${
                        sess.totalPt >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {sess.totalPt > 0 ? `+${sess.totalPt}` : sess.totalPt}
                    </div>
                  </div>
                  <div className="text-right min-w-[46px]">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">R変動</div>
                    <div
                      className={`font-bold ${
                        sess.totalRDelta >= 0 ? 'text-purple-600 dark:text-purple-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {sess.totalRDelta > 0 ? `+${sess.totalRDelta}` : sess.totalRDelta}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
