import React, { useMemo, useState } from 'react';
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
import { CalendarRange, Clock, Flame } from 'lucide-react';
import { GameRecord, Room, Rule } from '../types';
import { buildDayOfWeekStats } from '../utils/timeSessionStats';
import {
  StatsBucketTable,
  HourlyAnalysisView,
  SessionAnalysisView,
} from './StatsByTimeAndSession';

interface Props {
  records: GameRecord[];
}

type ViewTab = 'dayofweek' | 'hourly' | 'session';
type RoomFilter = '全卓' | Room;
type RuleFilter = 'すべて' | Rule;
type LimitFilter = 'all' | 300 | 500;

interface DayTooltipPayload {
  payload?: { label?: string; count?: number; avgRank?: number | null; topRate?: number; lastRate?: number; totalPt?: number };
}

function DayTooltip({ active, payload }: { active?: boolean; payload?: DayTooltipPayload[] }) {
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
          <span className="font-extrabold text-slate-800 dark:text-slate-100">{p.avgRank.toFixed(2)}</span>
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
    </div>
  );
}

const StatsByDayOfWeek = React.memo(function StatsByDayOfWeek({ records }: Props) {
  const [view, setView] = useState<ViewTab>('dayofweek');
  const [roomFilter, setRoomFilter] = useState<RoomFilter>('全卓');
  const [ruleFilter, setRuleFilter] = useState<RuleFilter>('すべて');
  const [limit, setLimit] = useState<LimitFilter>('all');
  const [dayRolloverHour, setDayRolloverHour] = useState<number>(4);
  const [sessionGapMinutes, setSessionGapMinutes] = useState<number>(90);

  const filteredRecords = useMemo(() => {
    const byCond = records.filter(
      (r) =>
        (roomFilter === '全卓' || r.room === roomFilter) &&
        (ruleFilter === 'すべて' || r.rule === ruleFilter)
    );
    return limit === 'all' ? byCond : byCond.slice(-limit);
  }, [records, roomFilter, ruleFilter, limit]);

  const dowStats = useMemo(
    () => buildDayOfWeekStats(filteredRecords, dayRolloverHour),
    [filteredRecords, dayRolloverHour]
  );

  const dowChartData = useMemo(
    () =>
      dowStats.rows.map((r) => ({
        name: r.subLabel ?? r.label,
        label: r.label,
        count: r.count,
        avgRank: r.avgRank !== null ? Number(r.avgRank.toFixed(2)) : null,
        topRate: r.topRate,
        lastRate: r.lastRate,
        totalPt: r.totalPt,
      })),
    [dowStats.rows]
  );

  if (records.length === 0) {
    return (
      <div className="py-14 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/30">
        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">データがありません</p>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          対局を記録すると曜日別・時間帯別・セッション別分析が表示されます。
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ===== ビュー切替 ===== */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div className="inline-flex flex-wrap bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
          {([
            { id: 'dayofweek', label: '曜日別', icon: <CalendarRange size={13} /> },
            { id: 'hourly', label: '時間帯別', icon: <Clock size={13} /> },
            { id: 'session', label: '1日の打数・セッション', icon: <Flame size={13} /> },
          ] as { id: ViewTab; label: string; icon: React.ReactNode }[]).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setView(opt.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                view === opt.id
                  ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          ))}
        </div>

        {/* 日区切り・セッション分割オプション */}
        {view !== 'hourly' && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300">
            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-500 dark:text-slate-400">日付区切り:</span>
              <select
                value={dayRolloverHour}
                onChange={(e) => setDayRolloverHour(Number(e.target.value))}
                className="glass-input text-xs font-bold py-1 px-2 rounded-lg"
                title="深夜の連続対局を同日として扱うための区切り時刻"
              >
                <option value={0}>0:00</option>
                <option value={4}>4:00（深夜同日）</option>
                <option value={5}>5:00（深夜同日）</option>
              </select>
            </label>
            {view === 'session' && (
              <label className="inline-flex items-center gap-1.5">
                <span className="text-slate-500 dark:text-slate-400">休憩判定:</span>
                <select
                  value={sessionGapMinutes}
                  onChange={(e) => setSessionGapMinutes(Number(e.target.value))}
                  className="glass-input text-xs font-bold py-1 px-2 rounded-lg"
                  title="対局間隔がこの分数を超えたら別セッションとして区切ります"
                >
                  <option value={60}>60分超</option>
                  <option value={90}>90分超</option>
                  <option value={120}>120分超</option>
                </select>
              </label>
            )}
          </div>
        )}
      </div>

      {/* ===== 共通フィルターバー ===== */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            {(['全卓', '鳳凰卓', '特上卓'] as RoomFilter[]).map((rm) => (
              <button
                key={rm}
                type="button"
                onClick={() => setRoomFilter(rm)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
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
            {(['すべて', '東南', '東風'] as RuleFilter[]).map((rl) => (
              <button
                key={rl}
                type="button"
                onClick={() => setRuleFilter(rl)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  ruleFilter === rl
                    ? 'bg-white dark:bg-slate-700 text-cyan-600 dark:text-cyan-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {rl}
              </button>
            ))}
          </div>
        </div>

        <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
          {([
            { label: '全戦', val: 'all' },
            { label: '直近300戦', val: 300 },
            { label: '直近500戦', val: 500 },
          ] as { label: string; val: LimitFilter }[]).map((opt) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setLimit(opt.val)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                limit === opt.val
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* ===== ビュー本体 ===== */}
      {view === 'dayofweek' && (
        filteredRecords.length === 0 ? (
          <div className="py-12 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-sm text-slate-500 dark:text-slate-400">
            条件に一致する対局データがありません。
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  最も得意な曜日{dowStats.highlights.minSampleUsed >= 5 ? '（5戦以上）' : ''}
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400">
                    {dowStats.highlights.best?.label ?? '-'}
                  </span>
                  {dowStats.highlights.best?.avgRank !== null && dowStats.highlights.best?.avgRank !== undefined && (
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      {dowStats.highlights.best.avgRank.toFixed(2)}
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  最も苦手な曜日{dowStats.highlights.minSampleUsed >= 5 ? '（5戦以上）' : ''}
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-lg font-extrabold text-rose-600 dark:text-rose-400">
                    {dowStats.highlights.worst?.label ?? '-'}
                  </span>
                  {dowStats.highlights.worst?.avgRank !== null && dowStats.highlights.worst?.avgRank !== undefined && (
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      {dowStats.highlights.worst.avgRank.toFixed(2)}
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">最も対局が多い曜日</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400">
                    {dowStats.highlights.busiest?.label ?? '-'}
                  </span>
                  {dowStats.highlights.busiest && (
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      {dowStats.highlights.busiest.count}戦
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-2xl p-4 bg-white/95 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700/70 space-y-2">
              <h3 className="text-xs font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <CalendarRange size={14} className="text-indigo-500 dark:text-indigo-400" />
                曜日別 対局数と平均順位（上ほど好調）
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dowChartData} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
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
                    <Tooltip content={<DayTooltip />} />
                    <Bar yAxisId="count" dataKey="count" fill="#6366f1" fillOpacity={0.45} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    <Line
                      yAxisId="rank"
                      type="monotone"
                      dataKey="avgRank"
                      stroke="#10b981"
                      strokeWidth={2.2}
                      dot={{ r: 3.5, fill: '#10b981' }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            <StatsBucketTable firstHeader="曜日" rows={dowStats.rows} />
          </div>
        )
      )}

      {view === 'hourly' && <HourlyAnalysisView records={filteredRecords} />}

      {view === 'session' && (
        <SessionAnalysisView
          allRecords={records}
          roomFilter={roomFilter}
          ruleFilter={ruleFilter}
          limit={limit}
          dayRolloverHour={dayRolloverHour}
          sessionGapMinutes={sessionGapMinutes}
        />
      )}
    </div>
  );
});

export default StatsByDayOfWeek;