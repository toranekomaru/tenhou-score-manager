import React, { useMemo } from 'react';
import {
  Flame,
  TrendingUp,
  Zap,
  TrendingDown,
  ShieldCheck,
  Hourglass,
  Activity,
} from 'lucide-react';
import { GameRecord } from '../types';

interface Props {
  records: GameRecord[];
}

type Tone = 'good' | 'bad' | 'caution' | 'neutral';

interface StreakBadge {
  key: string;
  tone: Tone;
  icon: React.ReactNode;
  label: string;
  tag: string;
  title: string;
}

interface RecentCardData {
  key: string;
  label: string;
  n: number;
  avg: number;
  topRate: number;
  lastRate: number;
  cardTone: Tone;
  statusTag: string;
  avgTone: Tone;
  topTone: Tone;
  lastTone: Tone;
}

// ===== 引き締め閾値（発生確率およそ 1.3〜1.6% / 約1.5σ 相当） =====
const STREAK_THRESHOLDS = {
  topStreak: 3,       // 連続トップ (0.25^3 ≈ 1.56%)
  rentaiStreak: 6,    // 連続連対   (0.50^6 ≈ 1.56%)
  lastStreak: 3,      // 連続ラス   (0.25^3 ≈ 1.56%)
  gyakuStreak: 6,     // 連続逆連対 (0.50^6 ≈ 1.56%)
  noLastStreak: 15,   // ラスなし   (0.75^15 ≈ 1.34%)
  noTopStreak: 15,    // トップなし (0.75^15 ≈ 1.34%)
} as const;

const RECENT_THRESHOLDS = [
  { maxN: 10, minN: 10, goodAvg: 2.00, badAvg: 3.00, topRate: 50.0, lastRate: 50.0 },
  { maxN: 50, minN: 30, goodAvg: 2.28, badAvg: 2.72, topRate: 34.0, lastRate: 34.0 },
  { maxN: 100, minN: 60, goodAvg: 2.34, badAvg: 2.66, topRate: 32.0, lastRate: 32.0 },
] as const;

const BADGE_CLASS: Record<Tone, string> = {
  good: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  bad: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
  caution: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  neutral: 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-300/60 dark:border-slate-700',
};

const CARD_SURFACE_CLASS: Record<Tone, string> = {
  good: 'bg-emerald-50/70 dark:bg-emerald-500/10 border-emerald-300/70 dark:border-emerald-500/35',
  bad: 'bg-rose-50/70 dark:bg-rose-500/10 border-rose-300/70 dark:border-rose-500/35',
  caution: 'bg-amber-50/70 dark:bg-amber-500/10 border-amber-300/70 dark:border-amber-500/35',
  neutral: 'bg-white/80 dark:bg-slate-900/60 border-slate-200/80 dark:border-slate-700/70',
};

const VALUE_TONE_CLASS: Record<Tone, string> = {
  good: 'text-emerald-600 dark:text-emerald-400',
  bad: 'text-rose-600 dark:text-rose-400',
  caution: 'text-amber-600 dark:text-amber-400',
  neutral: 'text-slate-800 dark:text-slate-100',
};

function analyzeStatus(records: GameRecord[]): {
  streaks: StreakBadge[];
  recents: RecentCardData[];
} {
  const len = records.length;
  if (len === 0) return { streaks: [], recents: [] };

  // ── ① ストリーク走査（末尾から） ──
  let streakTop = 0;
  for (let i = len - 1; i >= 0; i--) { if (records[i].rank === 1) streakTop++; else break; }

  let streakRentai = 0;
  for (let i = len - 1; i >= 0; i--) { if (records[i].rank <= 2) streakRentai++; else break; }

  let streakLast = 0;
  for (let i = len - 1; i >= 0; i--) { if (records[i].rank === 4) streakLast++; else break; }

  let streakGyaku = 0;
  for (let i = len - 1; i >= 0; i--) { if (records[i].rank >= 3) streakGyaku++; else break; }

  let streakNoLast = 0;
  for (let i = len - 1; i >= 0; i--) { if (records[i].rank !== 4) streakNoLast++; else break; }

  let streakNoTop = 0;
  for (let i = len - 1; i >= 0; i--) { if (records[i].rank !== 1) streakNoTop++; else break; }

  const streaks: StreakBadge[] = [];

  if (streakTop >= STREAK_THRESHOLDS.topStreak) {
    streaks.push({
      key: 'top',
      tone: 'good',
      tag: '絶好調',
      icon: <Flame size={13} />,
      label: `${streakTop}連続トップ`,
      title: `${streakTop}連続で1位を継続中`,
    });
  } else if (streakRentai >= STREAK_THRESHOLDS.rentaiStreak) {
    streaks.push({
      key: 'rentai',
      tone: 'good',
      tag: '好調',
      icon: <TrendingUp size={13} />,
      label: `${streakRentai}連続連対`,
      title: `${streakRentai}連続で2位以内を継続中`,
    });
  }

  if (streakLast >= STREAK_THRESHOLDS.lastStreak) {
    streaks.push({
      key: 'last',
      tone: 'bad',
      tag: '警戒',
      icon: <Zap size={13} />,
      label: `${streakLast}連続ラス`,
      title: `${streakLast}連続で4位が続いています`,
    });
  } else if (streakGyaku >= STREAK_THRESHOLDS.gyakuStreak) {
    streaks.push({
      key: 'gyaku',
      tone: 'bad',
      tag: '不調',
      icon: <TrendingDown size={13} />,
      label: `${streakGyaku}連続逆連対`,
      title: `${streakGyaku}連続で3位以下が続いています`,
    });
  }

  if (streakNoLast >= STREAK_THRESHOLDS.noLastStreak) {
    streaks.push({
      key: 'nolast',
      tone: 'good',
      tag: '堅実',
      icon: <ShieldCheck size={13} />,
      label: `${streakNoLast}戦ラスなし`,
      title: `${streakNoLast}戦連続でラスを回避中`,
    });
  }

  if (streakNoTop >= STREAK_THRESHOLDS.noTopStreak) {
    streaks.push({
      key: 'notop',
      tone: 'caution',
      tag: '我慢',
      icon: <Hourglass size={13} />,
      label: `${streakNoTop}戦トップなし`,
      title: `${streakNoTop}戦連続でトップが出ていません`,
    });
  }

  // ── ② 直近10 / 50 / 100戦 ──
  const recents: RecentCardData[] = [];
  const usedN = new Set<number>();

  for (const cfg of RECENT_THRESHOLDS) {
    const n = Math.min(cfg.maxN, len);
    if (n < cfg.minN || usedN.has(n)) continue;
    usedN.add(n);

    let tops = 0;
    let lasts = 0;
    let rankSum = 0;
    for (let i = len - n; i < len; i++) {
      const r = records[i].rank;
      rankSum += r;
      if (r === 1) tops++;
      else if (r === 4) lasts++;
    }

    const avg = rankSum / n;
    const topRate = (tops / n) * 100;
    const lastRate = (lasts / n) * 100;

    const avgTone: Tone = avg <= cfg.goodAvg ? 'good' : avg >= cfg.badAvg ? 'bad' : 'neutral';
    const topTone: Tone = topRate >= cfg.topRate ? 'good' : 'neutral';
    const lastTone: Tone = lastRate >= cfg.lastRate ? 'bad' : 'neutral';

    const hasGood = avgTone === 'good' || topTone === 'good';
    const hasBad = avgTone === 'bad' || lastTone === 'bad';

    let cardTone: Tone = 'neutral';
    let statusTag = '平常';
    if (hasGood && hasBad) {
      cardTone = 'caution';
      statusTag = '荒れ';
    } else if (hasGood) {
      cardTone = 'good';
      statusTag = avgTone === 'good' ? '好調' : 'トップ多';
    } else if (hasBad) {
      cardTone = 'bad';
      statusTag = avgTone === 'bad' ? '不調' : 'ラス注意';
    }

    recents.push({
      key: `recent-${n}`,
      label: `直近${n}戦`,
      n,
      avg,
      topRate,
      lastRate,
      cardTone,
      statusTag,
      avgTone,
      topTone,
      lastTone,
    });
  }

  return { streaks, recents };
}

const PerformanceComment = React.memo(function PerformanceComment({ records }: Props) {
  const { streaks, recents } = useMemo(() => analyzeStatus(records), [records]);

  if (records.length === 0) return null;

  // ストリーク枠のトーン（悪材料があれば警戒、良材料のみなら好調）
  const hasBadStreak = streaks.some((s) => s.tone === 'bad');
  const hasGoodStreak = streaks.some((s) => s.tone === 'good');
  const hasCautionStreak = streaks.some((s) => s.tone === 'caution');
  const streakCardTone: Tone = hasBadStreak
    ? hasGoodStreak
      ? 'caution'
      : 'bad'
    : hasGoodStreak
    ? 'good'
    : hasCautionStreak
    ? 'caution'
    : 'neutral';

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
      {/* 枠1: 注目ストリーク */}
      <div
        className={`rounded-xl border px-3 py-2 flex flex-col justify-between gap-1.5 min-h-[66px] ${CARD_SURFACE_CLASS[streakCardTone]}`}
      >
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
            現在の連続記録
          </span>
          {streaks.length > 0 && (
            <span className={`px-1.5 py-0.5 rounded-md border text-[9.5px] font-bold ${BADGE_CLASS[streakCardTone]}`}>
              {streaks[0].tag}
            </span>
          )}
        </div>
        {streaks.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {streaks.map((s) => (
              <span
                key={s.key}
                title={s.title}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-bold whitespace-nowrap tabular-nums ${BADGE_CLASS[s.tone]}`}
              >
                {s.icon}
                {s.label}
              </span>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Activity size={13} />
            <span>注目記録なし</span>
          </div>
        )}
      </div>

      {/* 枠2〜4: 直近10 / 50 / 100戦 */}
      {recents.map((m) => {
        const diffFromEven = m.avg - 2.5;
        return (
          <div
            key={m.key}
            className={`rounded-xl border px-3 py-2 flex flex-col justify-between gap-1 min-h-[66px] ${CARD_SURFACE_CLASS[m.cardTone]}`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                {m.label}
              </span>
              <span className={`px-1.5 py-0.5 rounded-md border text-[9.5px] font-bold ${BADGE_CLASS[m.cardTone]}`}>
                {m.statusTag}
              </span>
            </div>

            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className={`text-xl font-black leading-none ${VALUE_TONE_CLASS[m.avgTone]}`}>
                {m.avg.toFixed(2)}
              </span>
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                ({diffFromEven > 0 ? `+${diffFromEven.toFixed(2)}` : diffFromEven.toFixed(2)})
              </span>
            </div>

            <div className="flex items-center gap-2.5 text-[10.5px] tabular-nums">
              <span className="text-slate-500 dark:text-slate-400">
                トップ{' '}
                <strong className={VALUE_TONE_CLASS[m.topTone]}>
                  {m.topRate.toFixed(m.n >= 50 ? 1 : 0)}%
                </strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                ラス{' '}
                <strong className={VALUE_TONE_CLASS[m.lastTone]}>
                  {m.lastRate.toFixed(m.n >= 50 ? 1 : 0)}%
                </strong>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
});

export default PerformanceComment;