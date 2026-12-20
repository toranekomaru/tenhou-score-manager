import React, { useState, useMemo } from 'react';
import { GameRecord, Room } from '../types';
import { danOrder } from '../utils/calculator';
import { 
  Trophy, TrendingUp, TrendingDown, Award, Sparkles, Frown, Gamepad2, Calendar,
  Flame, ShieldCheck, Skull, Hourglass, Star, ChevronUp, ChevronDown, Zap
} from 'lucide-react';

interface Props {
  records: GameRecord[];
}

interface PeriodData {
  key: string;
  label: string;
  totalPt: number;
  count: number;
  avgRank: number;
  ranks: [number, number, number, number];
}

interface ConsecutiveTracker {
  maxCount: number;
  currentCount: number;
  maxStart: string;
  maxEnd: string;
  currentStart: string;
}

const createTracker = (): ConsecutiveTracker => ({
  maxCount: 0,
  currentCount: 0,
  maxStart: '',
  maxEnd: '',
  currentStart: ''
});

const updateTracker = (tracker: ConsecutiveTracker, condition: boolean, date: string) => {
  if (condition) {
    if (tracker.currentCount === 0) {
      tracker.currentStart = date;
    }
    tracker.currentCount += 1;
    if (tracker.currentCount > tracker.maxCount) {
      tracker.maxCount = tracker.currentCount;
      tracker.maxStart = tracker.currentStart;
      tracker.maxEnd = date;
    }
  } else {
    tracker.currentCount = 0;
    tracker.currentStart = '';
  }
};

const formatRange = (startStr: string, endStr: string) => {
  if (!startStr || !endStr) return '';
  
  const normalize = (str: string) => str.includes(' ') ? str.replace(' ', 'T') : str;
  const start = new Date(normalize(startStr));
  const end = new Date(normalize(endStr));
  
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return '';

  const startFmt = `${start.getMonth() + 1}/${start.getDate()}`;
  const endFmt = `${end.getMonth() + 1}/${end.getDate()}`;

  if (startFmt === endFmt && start.getFullYear() === end.getFullYear()) {
    return `${start.getFullYear()}/${startFmt}`;
  }
  
  if (start.getFullYear() === end.getFullYear()) {
    return `${start.getFullYear()}/${startFmt} 〜 ${endFmt}`;
  }

  return `${start.getFullYear()}/${startFmt} 〜 ${end.getFullYear()}/${endFmt}`;
};

// 段位+ポイントを通算スコアに変換（4段1500pt < 5段100pt の比較に使用）
const danToScore = (dan: string, point: number): number => {
  const idx = (danOrder as readonly string[]).indexOf(dan);
  if (idx < 0) return 0;
  return idx * 10000 + point;
};

// 日付文字列を「M月D日 HH:mm」形式にフォーマット
const formatDateTime = (dateStr: string): string => {
  if (!dateStr) return '-';
  const normalized = dateStr.includes(' ') ? dateStr.replace(' ', 'T') : dateStr;
  const d = new Date(normalized);
  if (isNaN(d.getTime())) return '-';
  const M = d.getMonth() + 1;
  const D = d.getDate();
  const HH = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${M}月${D}日 ${HH}:${mm}`;
};


function computeConsecutiveAndMilestones(targetRecords: GameRecord[]) {
  const wins = createTracker();
  const rentai = createTracker();
  const avoidLast = createTracker();
  const consecutiveLasts = createTracker();
  const gyakuRentai = createTracker();
  const noTop = createTracker();

  let maxRating: number | null = null;
  let maxRatingDate = '';
  let minRating: number | null = null;
  let minRatingDate = '';
  let maxDanScore: number | null = null;
  let maxDanLabel = '';
  let maxDanDate = '';
  let minDanScore: number | null = null;
  let minDanLabel = '';
  let minDanDate = '';

  for (let i = 0; i < targetRecords.length; i++) {
    const r = targetRecords[i];
    const rank = r.rank;
    const date = r.date;

    updateTracker(wins, rank === 1, date);
    updateTracker(rentai, rank === 1 || rank === 2, date);
    updateTracker(avoidLast, rank !== 4, date);
    updateTracker(consecutiveLasts, rank === 4, date);
    updateTracker(gyakuRentai, rank === 3 || rank === 4, date);
    updateTracker(noTop, rank !== 1, date);

    const rating = r.ratingAfter ?? r.rating;
    if (rating !== undefined) {
      if (maxRating === null || rating > maxRating) {
        maxRating = rating;
        maxRatingDate = r.date;
      }
      if (minRating === null || rating < minRating) {
        minRating = rating;
        minRatingDate = r.date;
      }
    }

    if (r.danAfter && r.pointAfter !== undefined) {
      const score = danToScore(r.danAfter, r.pointAfter);
      const label = `${r.danAfter} ${r.pointAfter}pt`;
      if (maxDanScore === null || score > maxDanScore) {
        maxDanScore = score;
        maxDanLabel = label;
        maxDanDate = r.date;
      }
      if (minDanScore === null || score < minDanScore) {
        minDanScore = score;
        minDanLabel = label;
        minDanDate = r.date;
      }
    }
  }

  return {
    consecutive: { wins, rentai, avoidLast, consecutiveLasts, gyakuRentai, noTop },
    milestones: {
      maxRating,
      maxRatingDate,
      minRating,
      minRatingDate,
      maxDanLabel,
      maxDanDate,
      minDanLabel,
      minDanDate,
    },
  };
}

const ROOM_META: { room: Room; title: string; accent: string; activeBorder: string; badgeBg: string }[] = [
  {
    room: '鳳凰卓',
    title: '鳳凰卓',
    accent: 'text-purple-600 dark:text-purple-400',
    activeBorder: 'border-purple-500 bg-purple-50/60 dark:bg-purple-500/10 shadow-sm',
    badgeBg: 'bg-purple-500/15 text-purple-700 dark:text-purple-300',
  },
  {
    room: '特上卓',
    title: '特上卓',
    accent: 'text-teal-600 dark:text-teal-400',
    activeBorder: 'border-teal-500 bg-teal-50/60 dark:bg-teal-500/10 shadow-sm',
    badgeBg: 'bg-teal-500/15 text-teal-700 dark:text-teal-300',
  },
];

const RecordsRoom = React.memo(function RecordsRoom({ records }: Props) {
  const [selectedRoom, setSelectedRoom] = useState<Room>('鳳凰卓');
  const [timeUnit, setTimeUnit] = useState<'day' | 'week' | 'month'>('day');

  // 鳳凰卓・特上卓の2つに完全分離して計算
  const phoenixRecords = useMemo(() => records.filter((r) => r.room === '鳳凰卓'), [records]);
  const upperRecords = useMemo(() => records.filter((r) => r.room === '特上卓'), [records]);

  const phoenixStats = useMemo(() => computeConsecutiveAndMilestones(phoenixRecords), [phoenixRecords]);
  const upperStats = useMemo(() => computeConsecutiveAndMilestones(upperRecords), [upperRecords]);

  const effectiveRoom: Room =
    selectedRoom === '鳳凰卓' && phoenixRecords.length === 0 && upperRecords.length > 0
      ? '特上卓'
      : selectedRoom === '特上卓' && upperRecords.length === 0 && phoenixRecords.length > 0
      ? '鳳凰卓'
      : selectedRoom;

  const activeRecords = effectiveRoom === '鳳凰卓' ? phoenixRecords : upperRecords;
  const activeStats = effectiveRoom === '鳳凰卓' ? phoenixStats : upperStats;
  const { consecutive: consecutiveStats, milestones: milestoneStats } = activeStats;

  const { best, worst } = useMemo(() => {
    const map: Record<string, PeriodData> = {};
    const keyCache = new Map<string, { key: string; label: string }>();

    const getPeriodKey = (dateString: string): { key: string; label: string } => {
      const cacheKey = timeUnit === 'month' ? dateString.slice(0, 7) : dateString.slice(0, 10);
      const cached = keyCache.get(cacheKey);
      if (cached) return cached;

      const normalized = dateString.includes(' ') ? dateString.replace(' ', 'T') : dateString;
      const d = new Date(normalized);
      let result: { key: string; label: string };

      if (isNaN(d.getTime())) {
        result = { key: 'invalid', label: '無効な日付' };
      } else if (timeUnit === 'day') {
        const key = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
        result = { key, label: `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` };
      } else if (timeUnit === 'week') {
        const day = d.getDay();
        const diff = d.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(d.getFullYear(), d.getMonth(), diff);
        const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
        const fmt = (date: Date) =>
          `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}`;
        const fmtShort = (date: Date) =>
          `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}`;
        const monKey = fmt(monday);
        result = { key: monKey, label: `${monKey} 〜 ${fmtShort(sunday)}` };
      } else {
        result = {
          key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
          label: `${d.getFullYear()}年${d.getMonth() + 1}月`,
        };
      }

      keyCache.set(cacheKey, result);
      return result;
    };

    for (let i = 0; i < activeRecords.length; i++) {
      const r = activeRecords[i];
      const keyInfo = getPeriodKey(r.date);
      if (keyInfo.key === 'invalid') continue;

      if (!map[keyInfo.key]) {
        map[keyInfo.key] = {
          key: keyInfo.key,
          label: keyInfo.label,
          totalPt: 0,
          count: 0,
          avgRank: 0,
          ranks: [0, 0, 0, 0],
        };
      }

      const item = map[keyInfo.key];
      item.totalPt += r.delta || 0;
      item.count += 1;
      if (r.rank >= 1 && r.rank <= 4) item.ranks[r.rank - 1] += 1;
    }

    Object.values(map).forEach((item) => {
      const totalRanks = item.ranks[0] * 1 + item.ranks[1] * 2 + item.ranks[2] * 3 + item.ranks[3] * 4;
      item.avgRank = totalRanks / item.count;
    });

    const items = Object.values(map);
    const bestRankings = items
      .filter((item) => item.totalPt > 0)
      .sort((a, b) => b.totalPt - a.totalPt)
      .slice(0, 3);
    const worstRankings = items
      .filter((item) => item.totalPt < 0)
      .sort((a, b) => a.totalPt - b.totalPt)
      .slice(0, 3);

    return { best: bestRankings, worst: worstRankings };
  }, [activeRecords, timeUnit]);

  if (phoenixRecords.length === 0 && upperRecords.length === 0) {
    return (
      <div className="py-14 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900/30 flex flex-col items-center justify-center gap-2">
        <Trophy size={32} className="text-slate-400" />
        <p className="text-sm font-bold text-slate-600 dark:text-slate-300">鳳凰卓・特上卓の対局データがありません</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          対局履歴を登録すると、卓ごとの記録室が表示されます。
        </p>
      </div>
    );
  }

  const getRankBadgeStyle = (index: number) => {
    switch (index) {
      case 0:
        return 'bg-amber-400 text-amber-950';
      case 1:
        return 'bg-slate-300 text-slate-900';
      case 2:
        return 'bg-amber-700 text-amber-50';
      default:
        return 'bg-slate-600 text-white';
    }
  };

  const getRankIcon = (index: number) => (index === 0 ? <Trophy size={14} /> : <Award size={14} />);
  const unitLabel = timeUnit === 'day' ? '日' : timeUnit === 'week' ? '週' : '月';

  const streakCards = [
    { label: '最大連勝', value: consecutiveStats.wins.maxCount, unit: '連勝', range: formatRange(consecutiveStats.wins.maxStart, consecutiveStats.wins.maxEnd), color: 'text-orange-600 dark:text-orange-400', iconBg: 'bg-orange-500/10 text-orange-600 dark:text-orange-400', icon: <Flame size={16} /> },
    { label: '最大連対', value: consecutiveStats.rentai.maxCount, unit: '連続', range: formatRange(consecutiveStats.rentai.maxStart, consecutiveStats.rentai.maxEnd), color: 'text-emerald-600 dark:text-emerald-400', iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', icon: <Sparkles size={16} /> },
    { label: '避ラス', value: consecutiveStats.avoidLast.maxCount, unit: '戦', range: formatRange(consecutiveStats.avoidLast.maxStart, consecutiveStats.avoidLast.maxEnd), color: 'text-cyan-600 dark:text-cyan-400', iconBg: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400', icon: <ShieldCheck size={16} /> },
    { label: '連続ラス', value: consecutiveStats.consecutiveLasts.maxCount, unit: '連続', range: formatRange(consecutiveStats.consecutiveLasts.maxStart, consecutiveStats.consecutiveLasts.maxEnd), color: 'text-rose-600 dark:text-rose-400', iconBg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400', icon: <Skull size={16} /> },
    { label: '逆連対', value: consecutiveStats.gyakuRentai.maxCount, unit: '連続', range: formatRange(consecutiveStats.gyakuRentai.maxStart, consecutiveStats.gyakuRentai.maxEnd), color: 'text-purple-600 dark:text-purple-400', iconBg: 'bg-purple-500/10 text-purple-600 dark:text-purple-400', icon: <TrendingDown size={16} /> },
    { label: '避トップ', value: consecutiveStats.noTop.maxCount, unit: '戦', range: formatRange(consecutiveStats.noTop.maxStart, consecutiveStats.noTop.maxEnd), color: 'text-amber-600 dark:text-amber-400', iconBg: 'bg-amber-500/10 text-amber-600 dark:text-amber-400', icon: <Hourglass size={16} /> },
  ];

  const milestoneCards = [
    { label: '最高レーティング', value: milestoneStats.maxRating !== null ? `R${milestoneStats.maxRating}` : '-', date: milestoneStats.maxRatingDate, color: 'text-emerald-600 dark:text-emerald-400', iconBg: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400', icon: <Star size={14} /> },
    { label: '最低レーティング', value: milestoneStats.minRating !== null ? `R${milestoneStats.minRating}` : '-', date: milestoneStats.minRatingDate, color: 'text-rose-600 dark:text-rose-400', iconBg: 'bg-rose-500/10 text-rose-600 dark:text-rose-400', icon: <ChevronDown size={14} /> },
    { label: '最大段位PT', value: milestoneStats.maxDanLabel || '-', date: milestoneStats.maxDanDate, color: 'text-indigo-600 dark:text-indigo-400', iconBg: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400', icon: <ChevronUp size={14} /> },
    { label: '最小段位PT', value: milestoneStats.minDanLabel || '-', date: milestoneStats.minDanDate, color: 'text-purple-600 dark:text-purple-400', iconBg: 'bg-purple-500/10 text-purple-600 dark:text-purple-400', icon: <TrendingDown size={14} /> },
  ];

  return (
    <div className="space-y-6">
      {/* ⓪ 鳳凰卓・特上卓 2卓サマリー比較（クリックで詳細を切替） */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {ROOM_META.map((meta) => {
          const list = meta.room === '鳳凰卓' ? phoenixRecords : upperRecords;
          const st = meta.room === '鳳凰卓' ? phoenixStats : upperStats;
          const isSelected = effectiveRoom === meta.room;
          return (
            <button
              key={meta.room}
              type="button"
              onClick={() => setSelectedRoom(meta.room)}
              disabled={list.length === 0}
              className={`text-left rounded-2xl p-4 border transition-all disabled:opacity-45 disabled:cursor-not-allowed ${
                isSelected
                  ? meta.activeBorder
                  : 'border-slate-200 dark:border-slate-700/70 bg-slate-50/90 dark:bg-slate-800/50 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className={`text-sm font-extrabold ${meta.accent}`}>{meta.title}</span>
                  {isSelected && (
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${meta.badgeBg}`}>
                      表示中
                    </span>
                  )}
                </div>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                  {list.length}戦
                </span>
              </div>
              {list.length === 0 ? (
                <div className="text-xs text-slate-400">データなし</div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center tabular-nums">
                  <div className="rounded-lg bg-white/70 dark:bg-slate-900/50 py-1.5 px-1">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">最大連勝</div>
                    <div className="text-sm font-extrabold text-orange-600 dark:text-orange-400">
                      {st.consecutive.wins.maxCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/70 dark:bg-slate-900/50 py-1.5 px-1">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">最大連対</div>
                    <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                      {st.consecutive.rentai.maxCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/70 dark:bg-slate-900/50 py-1.5 px-1">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">避ラス</div>
                    <div className="text-sm font-extrabold text-cyan-600 dark:text-cyan-400">
                      {st.consecutive.avoidLast.maxCount}
                    </div>
                  </div>
                  <div className="rounded-lg bg-white/70 dark:bg-slate-900/50 py-1.5 px-1">
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">最高R</div>
                    <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                      {st.milestones.maxRating !== null ? `R${st.milestones.maxRating}` : '-'}
                    </div>
                  </div>
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* ① 連続記録（選択中の卓のみ） */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <Trophy size={14} className="text-indigo-500 dark:text-indigo-400" />
          {effectiveRoom} 連続記録
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {streakCards.map((c) => (
            <div
              key={c.label}
              className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{c.label}</p>
                  <p className={`mt-1 text-xl font-extrabold tabular-nums leading-none ${c.color}`}>
                    {c.value}
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 ml-0.5">{c.unit}</span>
                  </p>
                </div>
                <div className={`p-2 rounded-lg shrink-0 ${c.iconBg}`}>{c.icon}</div>
              </div>
              {c.value > 0 && c.range && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/50 leading-tight tabular-nums">
                  {c.range}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ② マイルストーン記録（選択中の卓のみ） */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
          <Zap size={14} className="text-amber-500 dark:text-amber-400" />
          {effectiveRoom} マイルストーン記録
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {milestoneCards.map((m) => (
            <div
              key={m.label}
              className="rounded-xl p-3 bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 flex flex-col justify-between gap-1.5"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{m.label}</p>
                <div className={`p-1.5 rounded-lg ${m.iconBg}`}>{m.icon}</div>
              </div>
              <p className={`text-xl font-extrabold tabular-nums leading-tight ${m.color}`}>{m.value}</p>
              {m.date && (
                <p className="text-[10px] text-slate-500 dark:text-slate-400 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/50 tabular-nums">
                  {formatDateTime(m.date)}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ③ 期間別ポイントランキング（選択中の卓のみ） */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-xs font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5 uppercase tracking-wider">
            <Calendar size={14} className="text-indigo-500 dark:text-indigo-400" />
            {effectiveRoom} 期間別ポイントランキング
          </h3>
          <div className="inline-flex bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
            {(['day', 'week', 'month'] as const).map((unit) => (
              <button
                key={unit}
                onClick={() => setTimeUnit(unit)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  timeUnit === unit
                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {unit === 'day' ? '日別' : unit === 'week' ? '週別' : '月別'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <TrendingUp size={16} />
              </div>
              <div>
                <h4 className="text-xs font-extrabold text-emerald-700 dark:text-emerald-400">栄光の記録（最高獲得Pt）</h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">1{unitLabel}あたりのトップ3</p>
              </div>
            </div>
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
              {best.length === 0 ? (
                <div className="text-center py-10 text-slate-500 dark:text-slate-400 text-xs">
                  プラスポイントの記録がまだありません。
                </div>
              ) : (
                best.map((item, index) => (
                  <div key={item.key} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${getRankBadgeStyle(index)}`}>
                        {getRankIcon(index)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">{item.label}</div>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-0.5">
                            <Gamepad2 size={11} />
                            {item.count}戦
                          </span>
                          <span>平順 {item.avgRank.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                        +{item.totalPt}<span className="text-[11px] font-semibold ml-0.5">pt</span>
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        [{item.ranks.join('-')}]
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400">
                <TrendingDown size={16} />
              </div>
              <div>
                <h4 className="text-xs font-extrabold text-rose-700 dark:text-rose-400">試練の記録（最大喪失Pt）</h4>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">1{unitLabel}あたりのワースト3</p>
              </div>
            </div>
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
              {worst.length === 0 ? (
                <div className="text-center py-10 text-slate-500 dark:text-slate-400 text-xs flex items-center justify-center gap-1.5">
                  <Frown size={14} className="text-slate-400" />
                  <span>マイナスポイントの記録がありません。</span>
                </div>
              ) : (
                worst.map((item, index) => (
                  <div key={item.key} className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${getRankBadgeStyle(index)}`}>
                        {getRankIcon(index)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100 truncate">{item.label}</div>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-0.5">
                            <Gamepad2 size={11} />
                            {item.count}戦
                          </span>
                          <span>平順 {item.avgRank.toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-base font-extrabold text-rose-600 dark:text-rose-400">
                        {item.totalPt}<span className="text-[11px] font-semibold ml-0.5">pt</span>
                      </div>
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                        [{item.ranks.join('-')}]
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

export default RecordsRoom;
