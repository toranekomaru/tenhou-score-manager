import { GameRecord, Rank, Room, Rule } from '../types';

export interface ParsedDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dow: number; // 0=Sun..6=Sat
  hasTime: boolean;
  timestamp: number;
}

export interface BucketStats {
  key: string;
  label: string;
  subLabel?: string;
  count: number;
  eastCount: number;
  southCount: number;
  totalRank: number;
  ranks: [number, number, number, number];
  totalPt: number;
  totalRDelta: number;
  sdNum: number;
  sdDen: number;
  avgRank: number | null;
  topRate: number;
  rentaiRate: number;
  lastRate: number;
  avgPt: number;
  stableDan: string;
  stableDanNum: number | null;
}

export interface TimeBlockDef {
  key: string;
  label: string;
  shortLabel: string;
  startHour: number;
  endHour: number; // inclusive
}

export const TIME_BLOCKS: TimeBlockDef[] = [
  { key: 'late-night', label: '深夜 (0:00〜3:59)', shortLabel: '0-3時', startHour: 0, endHour: 3 },
  { key: 'early-morning', label: '早朝 (4:00〜7:59)', shortLabel: '4-7時', startHour: 4, endHour: 7 },
  { key: 'morning', label: '午前 (8:00〜11:59)', shortLabel: '8-11時', startHour: 8, endHour: 11 },
  { key: 'afternoon', label: '昼 (12:00〜15:59)', shortLabel: '12-15時', startHour: 12, endHour: 15 },
  { key: 'evening', label: '夕方〜夜 (16:00〜19:59)', shortLabel: '16-19時', startHour: 16, endHour: 19 },
  { key: 'night', label: '夜〜深夜 (20:00〜23:59)', shortLabel: '20-23時', startHour: 20, endHour: 23 },
];

export const DAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'] as const;
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const; // 月〜日

function createEmptyBucket(key: string, label: string, subLabel?: string): BucketStats {
  return {
    key,
    label,
    subLabel,
    count: 0,
    eastCount: 0,
    southCount: 0,
    totalRank: 0,
    ranks: [0, 0, 0, 0],
    totalPt: 0,
    totalRDelta: 0,
    sdNum: 0,
    sdDen: 0,
    avgRank: null,
    topRate: 0,
    rentaiRate: 0,
    lastRate: 0,
    avgPt: 0,
    stableDan: '-',
    stableDanNum: null,
  };
}

function addRecordToBucket(b: BucketStats, r: GameRecord): void {
  b.count += 1;
  if (r.rule === '東風') b.eastCount += 1;
  else if (r.rule === '東南') b.southCount += 1;
  b.totalRank += r.rank;
  if (r.rank >= 1 && r.rank <= 4) b.ranks[r.rank - 1] += 1;
  b.totalPt += r.delta ?? 0;
  b.totalRDelta += r.ratingDelta ?? 0;
  if (r.rank === 1) b.sdNum += r.room === '鳳凰卓' ? 6 : 5;
  else if (r.rank === 2) b.sdNum += r.room === '鳳凰卓' ? 3 : 2;
  else if (r.rank === 4) {
    b.sdNum -= 2;
    b.sdDen += 1;
  }
}

function finalizeBucket(b: BucketStats): BucketStats {
  if (b.count === 0) return b;
  b.avgRank = b.totalRank / b.count;
  b.topRate = (b.ranks[0] / b.count) * 100;
  b.rentaiRate = ((b.ranks[0] + b.ranks[1]) / b.count) * 100;
  b.lastRate = (b.ranks[3] / b.count) * 100;
  b.avgPt = b.totalPt / b.count;
  b.totalRDelta = Math.round(b.totalRDelta);
  b.stableDanNum = b.sdDen > 0 ? b.sdNum / b.sdDen : null;
  b.stableDan = b.stableDanNum !== null ? b.stableDanNum.toFixed(2) : '-';
  return b;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseLocalDateTime(raw: string): ParsedDateTime | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const mFull = /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})/.exec(trimmed);
  if (mFull) {
    const year = Number(mFull[1]);
    const month = Number(mFull[2]);
    const day = Number(mFull[3]);
    const hour = Number(mFull[4]);
    const minute = Number(mFull[5]);
    const d = new Date(year, month - 1, day, hour, minute);
    if (Number.isNaN(d.getTime())) return null;
    return { year, month, day, hour, minute, dow: d.getDay(), hasTime: true, timestamp: d.getTime() };
  }
  const mDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (mDate) {
    const year = Number(mDate[1]);
    const month = Number(mDate[2]);
    const day = Number(mDate[3]);
    const d = new Date(year, month - 1, day, 0, 0);
    if (Number.isNaN(d.getTime())) return null;
    return { year, month, day, hour: 0, minute: 0, dow: d.getDay(), hasTime: false, timestamp: d.getTime() };
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
    dow: d.getDay(),
    hasTime: true,
    timestamp: d.getTime(),
  };
}

export function getTimeBlockIndex(hour: number): number {
  for (let i = 0; i < TIME_BLOCKS.length; i++) {
    if (hour >= TIME_BLOCKS[i].startHour && hour <= TIME_BLOCKS[i].endHour) return i;
  }
  return 0;
}

export function getLogicalDayInfo(dt: ParsedDateTime, dayRolloverHour: number): { dayKey: string; dow: number } {
  if (dayRolloverHour <= 0) {
    return { dayKey: `${dt.year}-${pad2(dt.month)}-${pad2(dt.day)}`, dow: dt.dow };
  }
  const shifted = new Date(dt.year, dt.month - 1, dt.day, dt.hour - dayRolloverHour, dt.minute);
  return {
    dayKey: `${shifted.getFullYear()}-${pad2(shifted.getMonth() + 1)}-${pad2(shifted.getDate())}`,
    dow: shifted.getDay(),
  };
}

export interface HighlightResult {
  best: BucketStats | null;
  worst: BucketStats | null;
  busiest: BucketStats | null;
  minSampleUsed: number;
}

export function pickHighlights(buckets: BucketStats[], preferredMin = 5): HighlightResult {
  const nonEmpty = buckets.filter((b) => b.count > 0);
  if (nonEmpty.length === 0) {
    return { best: null, worst: null, busiest: null, minSampleUsed: 0 };
  }

  let busiest = nonEmpty[0];
  for (const b of nonEmpty) {
    if (b.count > busiest.count) busiest = b;
  }

  const eligible = nonEmpty.filter((b) => b.count >= preferredMin);
  const pool = eligible.length >= 2 ? eligible : nonEmpty;
  const minSampleUsed = eligible.length >= 2 ? preferredMin : 1;

  let best = pool[0];
  let worst = pool[0];
  for (const b of pool) {
    if ((b.avgRank ?? 5) < (best.avgRank ?? 5)) best = b;
    if ((b.avgRank ?? 0) > (worst.avgRank ?? 0)) worst = b;
  }

  return { best, worst, busiest, minSampleUsed };
}

export interface DayOfWeekStatsResult {
  rows: BucketStats[];
  highlights: HighlightResult;
  totalCount: number;
  skippedInvalid: number;
}

export function buildDayOfWeekStats(records: GameRecord[], dayRolloverHour = 0): DayOfWeekStatsResult {
  const rawBuckets = Array.from({ length: 7 }, (_, dow) =>
    createEmptyBucket(String(dow), `${DAY_LABELS[dow]}曜日`, DAY_LABELS[dow])
  );
  let skippedInvalid = 0;
  let totalCount = 0;

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const dt = parseLocalDateTime(r.date);
    if (!dt) {
      skippedInvalid += 1;
      continue;
    }
    const { dow } = getLogicalDayInfo(dt, dt.hasTime ? dayRolloverHour : 0);
    addRecordToBucket(rawBuckets[dow], r);
    totalCount += 1;
  }

  const rows = DAY_ORDER.map((dow) => finalizeBucket(rawBuckets[dow]));
  return {
    rows,
    highlights: pickHighlights(rows, 5),
    totalCount,
    skippedInvalid,
  };
}

export interface HourlyStatsResult {
  hours: BucketStats[];
  blocks: BucketStats[];
  heatmap: BucketStats[][]; // [dayOrderIdx 0..6][blockIdx 0..5]
  highlights: HighlightResult;
  hourHighlights: HighlightResult;
  overallAvgRank: number | null;
  lateNightDiff: number | null;
  totalWithTime: number;
  skippedNoTime: number;
}

export function buildHourlyStats(records: GameRecord[]): HourlyStatsResult {
  const hours = Array.from({ length: 24 }, (_, h) =>
    createEmptyBucket(String(h), `${h}時台`, `${h}時`)
  );
  const blocks = TIME_BLOCKS.map((blk) =>
    createEmptyBucket(blk.key, blk.label, blk.shortLabel)
  );
  const heatmap: BucketStats[][] = DAY_ORDER.map((dow) =>
    TIME_BLOCKS.map((blk) =>
      createEmptyBucket(`${dow}-${blk.key}`, `${DAY_LABELS[dow]} ${blk.shortLabel}`)
    )
  );
  const dowToRow = new Map<number, number>();
  DAY_ORDER.forEach((dow, idx) => dowToRow.set(dow, idx));

  let totalWithTime = 0;
  let totalRank = 0;
  let skippedNoTime = 0;

  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    const dt = parseLocalDateTime(r.date);
    if (!dt || !dt.hasTime) {
      skippedNoTime += 1;
      continue;
    }
    addRecordToBucket(hours[dt.hour], r);
    const blkIdx = getTimeBlockIndex(dt.hour);
    addRecordToBucket(blocks[blkIdx], r);
    const rowIdx = dowToRow.get(dt.dow);
    if (rowIdx !== undefined) {
      addRecordToBucket(heatmap[rowIdx][blkIdx], r);
    }
    totalWithTime += 1;
    totalRank += r.rank;
  }

  hours.forEach(finalizeBucket);
  blocks.forEach(finalizeBucket);
  heatmap.forEach((row) => row.forEach(finalizeBucket));

  const overallAvgRank = totalWithTime > 0 ? totalRank / totalWithTime : null;
  const lateNight = blocks[0];
  const lateNightDiff =
    overallAvgRank !== null && lateNight.count >= 5 && lateNight.avgRank !== null
      ? lateNight.avgRank - overallAvgRank
      : null;

  return {
    hours,
    blocks,
    heatmap,
    highlights: pickHighlights(blocks, 5),
    hourHighlights: pickHighlights(hours, 5),
    overallAvgRank,
    lateNightDiff,
    totalWithTime,
    skippedNoTime,
  };
}

export interface DailyVolumeRow extends BucketStats {
  days: number;
  plusDays: number;
  plusDayRate: number;
  avgPtPerDay: number;
  avgGamesPerDay: number;
}

export interface SessionSummary {
  id: string;
  dayKey: string;
  startLabel: string;
  endLabel: string;
  durationMinutes: number;
  count: number;
  ranks: Rank[];
  avgRank: number;
  totalPt: number;
  totalRDelta: number;
  endedWithLast: boolean;
}

export interface SessionStatsResult {
  gameOrderBuckets: BucketStats[];
  dailyVolumeBuckets: DailyVolumeRow[];
  sessionLengthBuckets: BucketStats[];
  afterRankBuckets: BucketStats[];
  recentSessions: SessionSummary[];
  totalDays: number;
  totalSessions: number;
  maxGamesInDay: number;
  avgGamesPerDay: number;
  avgGamesPerSession: number;
  matchedGameCount: number;
  gameOrderHighlights: HighlightResult;
  tiltDiffAfterLast: number | null;
  tiltDiffAfter2Lasts: number | null;
  overallAvgRank: number | null;
  skippedInvalid: number;
}

function getGameOrderBucketIndex(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  if (n === 3) return 2;
  if (n <= 5) return 3;
  if (n <= 8) return 4;
  if (n <= 12) return 5;
  return 6;
}

const GAME_ORDER_DEFS = [
  { key: 'g1', label: '1戦目', short: '1戦目' },
  { key: 'g2', label: '2戦目', short: '2戦目' },
  { key: 'g3', label: '3戦目', short: '3戦目' },
  { key: 'g4-5', label: '4〜5戦目', short: '4-5戦' },
  { key: 'g6-8', label: '6〜8戦目', short: '6-8戦' },
  { key: 'g9-12', label: '9〜12戦目', short: '9-12戦' },
  { key: 'g13+', label: '13戦目〜', short: '13戦〜' },
] as const;

function getDailyVolumeIndex(total: number): number {
  if (total <= 2) return 0;
  if (total <= 5) return 1;
  if (total <= 9) return 2;
  return 3;
}

const DAILY_VOLUME_DEFS = [
  { key: 'd1-2', label: '1〜2戦の日' },
  { key: 'd3-5', label: '3〜5戦の日' },
  { key: 'd6-9', label: '6〜9戦の日' },
  { key: 'd10+', label: '10戦以上の日' },
] as const;

function getSessionLengthIndex(len: number): number {
  if (len <= 1) return 0;
  if (len <= 3) return 1;
  if (len <= 5) return 2;
  return 3;
}

const SESSION_LENGTH_DEFS = [
  { key: 's1', label: '単発 (1戦)' },
  { key: 's2-3', label: '短め (2〜3戦)' },
  { key: 's4-5', label: '中盤 (4〜5戦)' },
  { key: 's6+', label: '長時間 (6戦以上)' },
] as const;

function formatShortDateTime(dt: ParsedDateTime): string {
  return `${dt.month}/${dt.day} ${pad2(dt.hour)}:${pad2(dt.minute)}`;
}

function formatTimeOnly(dt: ParsedDateTime): string {
  return `${pad2(dt.hour)}:${pad2(dt.minute)}`;
}

export function buildDailySessionStats(
  allRecords: GameRecord[],
  options: {
    roomFilter: '全卓' | Room;
    ruleFilter: 'すべて' | Rule;
    limit: number | 'all';
    dayRolloverHour: number;
    sessionGapMinutes: number;
  }
): SessionStatsResult {
  const { roomFilter, ruleFilter, limit, dayRolloverHour, sessionGapMinutes } = options;

  // 全対局を時系列に並べ（日時→gameIndex）、疲労度・連敗文脈は全卓上で計算
  const parsedItems: Array<{ record: GameRecord; dt: ParsedDateTime; dayKey: string; origOrder: number }> = [];
  let skippedInvalid = 0;

  for (let i = 0; i < allRecords.length; i++) {
    const r = allRecords[i];
    const dt = parseLocalDateTime(r.date);
    if (!dt) {
      skippedInvalid += 1;
      continue;
    }
    const { dayKey } = getLogicalDayInfo(dt, dt.hasTime ? dayRolloverHour : 0);
    parsedItems.push({ record: r, dt, dayKey, origOrder: r.gameIndex ?? i });
  }

  parsedItems.sort((a, b) => {
    if (a.dayKey !== b.dayKey) return a.dayKey.localeCompare(b.dayKey);
    if (a.dt.hasTime !== b.dt.hasTime) return a.dt.hasTime ? -1 : 1;
    if (a.dt.timestamp !== b.dt.timestamp) return a.dt.timestamp - b.dt.timestamp;
    return a.origOrder - b.origOrder;
  });

  // フィルター適用対象（直近N戦はフィルター後の対象対局から抽出）
  const matchesFilter = (r: GameRecord) =>
    (roomFilter === '全卓' || r.room === roomFilter) &&
    (ruleFilter === 'すべて' || r.rule === ruleFilter);

  const allowedIds = new Set<GameRecord>();
  const matchedAll = parsedItems.filter((it) => matchesFilter(it.record));
  const matchedWindow = limit === 'all' ? matchedAll : matchedAll.slice(-limit);
  for (const it of matchedWindow) allowedIds.add(it.record);

  const gameOrderBuckets = GAME_ORDER_DEFS.map((d) => createEmptyBucket(d.key, d.label, d.short));
  const dailyVolumeBuckets: DailyVolumeRow[] = DAILY_VOLUME_DEFS.map((d) => ({
    ...createEmptyBucket(d.key, d.label),
    days: 0,
    plusDays: 0,
    plusDayRate: 0,
    avgPtPerDay: 0,
    avgGamesPerDay: 0,
  }));
  const sessionLengthBuckets = SESSION_LENGTH_DEFS.map((d) => createEmptyBucket(d.key, d.label));
  const afterRankBuckets = [
    createEmptyBucket('after-1', '直前が1位', 'トップ後'),
    createEmptyBucket('after-23', '直前が2〜3位', '中着後'),
    createEmptyBucket('after-4', '直前が4位（ラス）', 'ラス後'),
    createEmptyBucket('after-44', '直前が2連続ラス以上', '連ラス後'),
  ];

  // ① 日単位グループ化
  const dayMap = new Map<string, typeof parsedItems>();
  for (const it of parsedItems) {
    const arr = dayMap.get(it.dayKey);
    if (arr) arr.push(it);
    else dayMap.set(it.dayKey, [it]);
  }

  let totalDays = 0;
  let maxGamesInDay = 0;
  let sumMatchedDayGames = 0;
  let matchedGameCount = 0;
  let totalRankSum = 0;

  for (const [, dayItems] of dayMap) {
    const filteredInDay = dayItems.filter((it) => allowedIds.has(it.record));
    if (filteredInDay.length === 0) continue;

    // 「その日の何戦目か」は全対局上の位置で判定
    dayItems.forEach((it, idx) => {
      if (!allowedIds.has(it.record)) return;
      const gIdx = getGameOrderBucketIndex(idx + 1);
      addRecordToBucket(gameOrderBuckets[gIdx], it.record);
      matchedGameCount += 1;
      totalRankSum += it.record.rank;
    });

    // 日次打数レンジは対象対局数ベース（1日単位の振り返り）
    const dayGameCount = filteredInDay.length;
    totalDays += 1;
    sumMatchedDayGames += dayGameCount;
    if (dayGameCount > maxGamesInDay) maxGamesInDay = dayGameCount;

    const vIdx = getDailyVolumeIndex(dayGameCount);
    const vBucket = dailyVolumeBuckets[vIdx];
    vBucket.days += 1;
    let dayPt = 0;
    for (const it of filteredInDay) {
      addRecordToBucket(vBucket, it.record);
      dayPt += it.record.delta ?? 0;
    }
    if (dayPt > 0) vBucket.plusDays += 1;
  }

  // ② セッション分割（全対局の時系列で gapMinutes 以上空いたら別セッション）
  const gapMs = Math.max(15, sessionGapMinutes) * 60000;
  const allSessions: Array<typeof parsedItems> = [];
  for (let i = 0; i < parsedItems.length; i++) {
    const it = parsedItems[i];
    if (allSessions.length === 0) {
      allSessions.push([it]);
      continue;
    }
    const prevSession = allSessions[allSessions.length - 1];
    const prev = prevSession[prevSession.length - 1];
    const sameLogicalDay = prev.dayKey === it.dayKey;
    const withinGap =
      prev.dt.hasTime && it.dt.hasTime
        ? it.dt.timestamp - prev.dt.timestamp <= gapMs
        : sameLogicalDay && prev.dt.hasTime === it.dt.hasTime;
    if (withinGap) {
      prevSession.push(it);
    } else {
      allSessions.push([it]);
    }
  }

  const recentSessionsAll: SessionSummary[] = [];
  let totalSessions = 0;
  let sumMatchedSessionGames = 0;

  for (let sIdx = 0; sIdx < allSessions.length; sIdx++) {
    const sess = allSessions[sIdx];
    const filteredInSess = sess.filter((it) => allowedIds.has(it.record));
    if (filteredInSess.length === 0) continue;

    // 連敗・直前着順のティルト判定（全対局の同一セッション文脈）
    let consecutiveLasts = 0;
    let prevRank: Rank | null = null;
    for (let j = 0; j < sess.length; j++) {
      const cur = sess[j];
      if (allowedIds.has(cur.record) && prevRank !== null) {
        if (prevRank === 1) addRecordToBucket(afterRankBuckets[0], cur.record);
        else if (prevRank === 2 || prevRank === 3) addRecordToBucket(afterRankBuckets[1], cur.record);
        else if (prevRank === 4) {
          addRecordToBucket(afterRankBuckets[2], cur.record);
          if (consecutiveLasts >= 2) {
            addRecordToBucket(afterRankBuckets[3], cur.record);
          }
        }
      }
      prevRank = cur.record.rank;
      if (cur.record.rank === 4) consecutiveLasts += 1;
      else consecutiveLasts = 0;
    }

    const len = filteredInSess.length;
    totalSessions += 1;
    sumMatchedSessionGames += len;
    const lIdx = getSessionLengthIndex(len);
    for (const it of filteredInSess) {
      addRecordToBucket(sessionLengthBuckets[lIdx], it.record);
    }

    const first = filteredInSess[0];
    const last = filteredInSess[filteredInSess.length - 1];
    const durationMinutes =
      first.dt.hasTime && last.dt.hasTime
        ? Math.max(0, Math.round((last.dt.timestamp - first.dt.timestamp) / 60000))
        : 0;
    const ranks = filteredInSess.map((it) => it.record.rank);
    const totalPt = filteredInSess.reduce((acc, it) => acc + (it.record.delta ?? 0), 0);
    const totalRDelta = Math.round(
      filteredInSess.reduce((acc, it) => acc + (it.record.ratingDelta ?? 0), 0)
    );
    const avgRank = ranks.reduce((acc, rk) => acc + rk, 0) / len;
    const startLabel = first.dt.hasTime ? formatShortDateTime(first.dt) : first.dayKey;
    const endLabel =
      last.dt.hasTime
        ? first.dt.day === last.dt.day && first.dt.month === last.dt.month
          ? formatTimeOnly(last.dt)
          : formatShortDateTime(last.dt)
        : last.dayKey;

    recentSessionsAll.push({
      id: `${first.dayKey}-${sIdx}`,
      dayKey: first.dayKey,
      startLabel,
      endLabel,
      durationMinutes,
      count: len,
      ranks,
      avgRank,
      totalPt,
      totalRDelta,
      endedWithLast: last.record.rank === 4,
    });
  }

  gameOrderBuckets.forEach(finalizeBucket);
  dailyVolumeBuckets.forEach((b) => {
    finalizeBucket(b);
    if (b.days > 0) {
      b.plusDayRate = (b.plusDays / b.days) * 100;
      b.avgPtPerDay = b.totalPt / b.days;
      b.avgGamesPerDay = b.count / b.days;
    }
  });
  sessionLengthBuckets.forEach(finalizeBucket);
  afterRankBuckets.forEach(finalizeBucket);

  const overallAvgRank = matchedGameCount > 0 ? totalRankSum / matchedGameCount : null;
  const tiltDiffAfterLast =
    overallAvgRank !== null && afterRankBuckets[2].count >= 5 && afterRankBuckets[2].avgRank !== null
      ? afterRankBuckets[2].avgRank - overallAvgRank
      : null;
  const tiltDiffAfter2Lasts =
    overallAvgRank !== null && afterRankBuckets[3].count >= 3 && afterRankBuckets[3].avgRank !== null
      ? afterRankBuckets[3].avgRank - overallAvgRank
      : null;

  return {
    gameOrderBuckets,
    dailyVolumeBuckets,
    sessionLengthBuckets,
    afterRankBuckets,
    recentSessions: recentSessionsAll.slice(-12).reverse(),
    totalDays,
    totalSessions,
    maxGamesInDay,
    avgGamesPerDay: totalDays > 0 ? sumMatchedDayGames / totalDays : 0,
    avgGamesPerSession: totalSessions > 0 ? sumMatchedSessionGames / totalSessions : 0,
    matchedGameCount,
    gameOrderHighlights: pickHighlights(gameOrderBuckets, 5),
    tiltDiffAfterLast,
    tiltDiffAfter2Lasts,
    overallAvgRank,
    skippedInvalid,
  };
}