import { Dan, GameRecord, Room, Rule } from '../types';
import { accumulateWeightedStableDan, danOrder, formatStableDan } from './calculator';

export type CandlestickMetric = 'rating' | 'cumulativePt' | 'point';
export type CandlestickTimeframe = 'day' | 'week' | 'month' | 'games';
export type RuleFilter = 'すべて' | Rule;
export type RoomFilter = '全卓' | Room;

export interface CandleData {
  key: string;
  label: string;
  fullLabel: string;
  startDate: string;
  endDate: string;
  startGameIndex: number;
  endGameIndex: number;
  open: number;
  high: number;
  low: number;
  close: number;
  change: number;
  isUp: boolean;
  isFlat: boolean;
  count: number;
  eastCount: number;
  southCount: number;
  tokujoCount: number;
  phoenixCount: number;
  dominantDan: Dan;
  dominantRoom: Room;
  ranks: [number, number, number, number];
  stableDan: string;
  avgRank: number;
  totalDelta: number;
  totalRatingDelta: number;
  openDan: Dan;
  closeDan: Dan;
  promotions: number;
  demotions: number;
  hasDanReset: boolean;
  smaShort: number | null;
  smaLong: number | null;
}

export interface DanBackgroundBand {
  dan: Dan;
  room: Room;
  startIndex: number;
  endIndex: number;
}

/**
 * 表示中のローソク足配列から、段位×卓（特上卓/鳳凰卓）が連続する背景帯区間を生成する
 */
export function buildDanBackgroundBands(
  candles: readonly Pick<CandleData, 'dominantDan' | 'dominantRoom'>[]
): DanBackgroundBand[] {
  if (candles.length === 0) return [];
  const bands: DanBackgroundBand[] = [];
  let current: DanBackgroundBand = {
    dan: candles[0].dominantDan,
    room: candles[0].dominantRoom,
    startIndex: 0,
    endIndex: 0,
  };
  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    if (c.dominantDan === current.dan && c.dominantRoom === current.room) {
      current.endIndex = i;
    } else {
      bands.push(current);
      current = {
        dan: c.dominantDan,
        room: c.dominantRoom,
        startIndex: i,
        endIndex: i,
      };
    }
  }
  bands.push(current);
  return bands;
}

/**
 * 2本指ピンチ距離の比から表示ローソク足本数を算出する
 * - 指を広げる (currentDist > initialDist) -> 拡大（表示本数を減らす）
 * - 指をすぼめる (currentDist < initialDist) -> 縮小（表示本数を増やす）
 */
export function computePinchVisibleCount(
  initialVisibleCount: number,
  initialDist: number,
  currentDist: number,
  minCandles: number,
  totalCandles: number
): number {
  if (
    !Number.isFinite(initialDist) ||
    !Number.isFinite(currentDist) ||
    initialDist <= 0 ||
    currentDist <= 0
  ) {
    return Math.max(minCandles, Math.min(totalCandles, initialVisibleCount));
  }
  const safeMax = Math.max(minCandles, totalCandles);
  const next = Math.round(initialVisibleCount * (initialDist / currentDist));
  return Math.max(minCandles, Math.min(safeMax, next));
}

export interface CandlestickResult {
  candles: CandleData[];
  effectiveMetric: CandlestickMetric;
  isRelative: boolean;
  totalGames: number;
  filteredGames: number;
}

function parseLocalDateParts(dateStr: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]),
      day: Number(match[3]),
    };
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return null;
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getMondayKey(dateStr: string): { key: string; label: string; fullLabel: string } {
  const parts = parseLocalDateParts(dateStr);
  if (!parts) {
    return { key: dateStr, label: dateStr, fullLabel: dateStr };
  }
  const d = new Date(parts.year, parts.month - 1, parts.day);
  const dayOfWeek = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(parts.year, parts.month - 1, parts.day + diffToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const my = monday.getFullYear();
  const mm = monday.getMonth() + 1;
  const md = monday.getDate();
  const sm = sunday.getMonth() + 1;
  const sd = sunday.getDate();
  const key = `${my}-${pad2(mm)}-${pad2(md)}`;
  return {
    key,
    label: `${mm}/${md}`,
    fullLabel: `${my}/${pad2(mm)}/${pad2(md)} 〜 ${pad2(sm)}/${pad2(sd)}`,
  };
}

function getGroupInfo(
  record: GameRecord,
  timeframe: CandlestickTimeframe
): { key: string; label: string; fullLabel: string } {
  const parts = parseLocalDateParts(record.date);
  if (!parts) {
    return { key: record.date, label: record.date, fullLabel: record.date };
  }
  const { year, month, day } = parts;
  if (timeframe === 'day') {
    const key = `${year}-${pad2(month)}-${pad2(day)}`;
    return {
      key,
      label: `${month}/${day}`,
      fullLabel: `${year}/${pad2(month)}/${pad2(day)}`,
    };
  }
  if (timeframe === 'week') {
    return getMondayKey(record.date);
  }
  // month
  const key = `${year}-${pad2(month)}`;
  return {
    key,
    label: `${year}/${pad2(month)}`,
    fullLabel: `${year}年${month}月`,
  };
}

function isDanPromotion(fromDan: Dan, toDan: Dan): boolean {
  return danOrder.indexOf(toDan) > danOrder.indexOf(fromDan);
}

function isDanDemotion(fromDan: Dan, toDan: Dan): boolean {
  return danOrder.indexOf(toDan) < danOrder.indexOf(fromDan);
}

function computeSMA(values: number[], period: number): (number | null)[] {
  const result: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return result;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) {
      sum -= values[i - period];
    }
    if (i >= period - 1) {
      result[i] = Math.round((sum / period) * 10) / 10;
    }
  }
  return result;
}

export function buildCandlesticks(
  records: GameRecord[],
  options: {
    metric: CandlestickMetric;
    timeframe: CandlestickTimeframe;
    gamesPerCandle: number;
    ruleFilter: RuleFilter;
    roomFilter: RoomFilter;
    initialDan: Dan;
    initialPoint: number;
    initialRating: number;
    smaShortPeriod?: number;
    smaLongPeriod?: number;
  }
): CandlestickResult {
  const {
    metric,
    timeframe,
    gamesPerCandle,
    ruleFilter,
    roomFilter,
    initialDan,
    initialPoint,
    initialRating,
    smaShortPeriod = 5,
    smaLongPeriod = 20,
  } = options;

  const isFiltered = ruleFilter !== 'すべて' || roomFilter !== '全卓';
  const filtered = isFiltered
    ? records.filter(
        (r) =>
          (ruleFilter === 'すべて' || r.rule === ruleFilter) &&
          (roomFilter === '全卓' || r.room === roomFilter)
      )
    : records;

  // 絞り込み時は昇段・降段リセットを伴う段位Ptは連続性が崩れるため累積Pt扱いとする
  const effectiveMetric: CandlestickMetric =
    isFiltered && metric === 'point' ? 'cumulativePt' : metric;
  const isRelative =
    effectiveMetric === 'cumulativePt' || (isFiltered && effectiveMetric === 'rating');

  if (filtered.length === 0) {
    return {
      candles: [],
      effectiveMetric,
      isRelative,
      totalGames: records.length,
      filteredGames: 0,
    };
  }

  // 各対局終了時点の値と開始前の初期値を構築
  // 先頭対局がログ由来（startPoint/ratingBefore保持）なら初期設定を無視してログの開始値を始値にする
  const firstRec = filtered[0];
  let initialValue: number;
  if (effectiveMetric === 'rating') {
    initialValue = isFiltered
      ? 0
      : Math.round(
          firstRec.ratingBefore !== undefined && Number.isFinite(firstRec.ratingBefore)
            ? firstRec.ratingBefore
            : initialRating
        );
  } else if (effectiveMetric === 'point') {
    initialValue =
      firstRec.startPoint !== undefined && Number.isFinite(firstRec.startPoint)
        ? firstRec.startPoint
        : initialPoint;
  } else {
    initialValue = 0;
  }

  const valuesAfter: number[] = new Array(filtered.length);
  let runningValue = initialValue;
  for (let i = 0; i < filtered.length; i++) {
    const r = filtered[i];
    if (effectiveMetric === 'rating') {
      if (isFiltered) {
        runningValue += r.ratingDelta ?? 0;
        valuesAfter[i] = runningValue;
      } else {
        valuesAfter[i] = Math.round(r.ratingAfter ?? r.rating);
      }
    } else if (effectiveMetric === 'point') {
      valuesAfter[i] = r.pointAfter ?? runningValue + (r.delta ?? 0);
    } else {
      runningValue += r.delta ?? 0;
      valuesAfter[i] = runningValue;
    }
  }

  interface GroupBucket {
    key: string;
    label: string;
    fullLabel: string;
    indices: number[];
  }

  const buckets: GroupBucket[] = [];

  if (timeframe === 'games') {
    const size = Math.max(1, gamesPerCandle);
    for (let start = 0; start < filtered.length; start += size) {
      const end = Math.min(filtered.length, start + size);
      const indices: number[] = [];
      for (let i = start; i < end; i++) indices.push(i);
      const firstIdx = filtered[start].gameIndex ?? start + 1;
      const lastIdx = filtered[end - 1].gameIndex ?? end;
      const rangeLabel = firstIdx === lastIdx ? `#${firstIdx}` : `#${firstIdx}-${lastIdx}`;
      const startParts = parseLocalDateParts(filtered[start].date);
      const endParts = parseLocalDateParts(filtered[end - 1].date);
      const dateSpan =
        startParts && endParts
          ? startParts.year === endParts.year &&
            startParts.month === endParts.month &&
            startParts.day === endParts.day
            ? `${startParts.year}/${pad2(startParts.month)}/${pad2(startParts.day)}`
            : `${startParts.year}/${pad2(startParts.month)}/${pad2(startParts.day)} 〜 ${pad2(endParts.month)}/${pad2(endParts.day)}`
          : '';
      buckets.push({
        key: `games-${start}-${end}`,
        label: rangeLabel,
        fullLabel: dateSpan ? `${rangeLabel} (${dateSpan})` : rangeLabel,
        indices,
      });
    }
  } else {
    const bucketMap = new Map<string, GroupBucket>();
    for (let i = 0; i < filtered.length; i++) {
      const info = getGroupInfo(filtered[i], timeframe);
      const existing = bucketMap.get(info.key);
      if (existing) {
        existing.indices.push(i);
      } else {
        const created: GroupBucket = {
          key: info.key,
          label: info.label,
          fullLabel: info.fullLabel,
          indices: [i],
        };
        bucketMap.set(info.key, created);
        buckets.push(created);
      }
    }
  }

  const candles: CandleData[] = [];
  for (const bucket of buckets) {
    const firstPos = bucket.indices[0];
    const lastPos = bucket.indices[bucket.indices.length - 1];
    const firstBucketRec = filtered[firstPos];
    const open =
      firstPos === 0
        ? initialValue
        : !isFiltered && effectiveMetric === 'point' && firstBucketRec.startPoint !== undefined && Number.isFinite(firstBucketRec.startPoint)
        ? firstBucketRec.startPoint
        : valuesAfter[firstPos - 1];
    const close = valuesAfter[lastPos];
    let high = open;
    let low = open;
    let totalRank = 0;
    let totalDelta = 0;
    let totalRatingDelta = 0;
    let eastCount = 0;
    let southCount = 0;
    let tokujoCount = 0;
    let phoenixCount = 0;
    const danRoomCounts = new Map<string, { dan: Dan; room: Room; count: number; lastOrder: number }>();
    const sdAcc = { sdNum: 0, sdDen: 0 };
    let promotions = 0;
    let demotions = 0;
    const ranks: [number, number, number, number] = [0, 0, 0, 0];

    const openDan: Dan =
      firstPos === 0
        ? (filtered[0].startPoint !== undefined ? filtered[0].startDan : initialDan)
        : (filtered[firstPos - 1].danAfter ?? filtered[firstPos].startDan ?? initialDan);
    const closeDan: Dan =
      filtered[lastPos].danAfter ?? filtered[lastPos].startDan ?? openDan;

    for (let idxInBucket = 0; idxInBucket < bucket.indices.length; idxInBucket++) {
      const pos = bucket.indices[idxInBucket];
      const v = valuesAfter[pos];
      if (v > high) high = v;
      if (v < low) low = v;

      const r = filtered[pos];
      totalRank += r.rank;
      totalDelta += r.delta ?? 0;
      totalRatingDelta += r.ratingDelta ?? 0;
      if (r.rank >= 1 && r.rank <= 4) ranks[r.rank - 1] += 1;
      if (r.rule === '東風') eastCount += 1;
      else if (r.rule === '東南') southCount += 1;
      if (r.room === '鳳凰卓') phoenixCount += 1;
      else tokujoCount += 1;
      accumulateWeightedStableDan(sdAcc, r.room, r.rule, r.rank);

      const gameDan: Dan =
        r.startDan ?? (pos === 0 ? initialDan : (filtered[pos - 1].danAfter ?? openDan));
      const drKey = `${r.room}::${gameDan}`;
      const existingDr = danRoomCounts.get(drKey);
      if (existingDr) {
        existingDr.count += 1;
        existingDr.lastOrder = idxInBucket;
      } else {
        danRoomCounts.set(drKey, { dan: gameDan, room: r.room, count: 1, lastOrder: idxInBucket });
      }

      if (!isFiltered && r.danAfter) {
        const prevDan: Dan =
          pos === 0 ? initialDan : (filtered[pos - 1].danAfter ?? r.startDan ?? initialDan);
        if (isDanPromotion(prevDan, r.danAfter)) promotions += 1;
        else if (isDanDemotion(prevDan, r.danAfter)) demotions += 1;
      }
    }

    let dominantDan: Dan = closeDan;
    let dominantRoom: Room = filtered[lastPos].room;
    let bestDrCount = -1;
    let bestDrOrder = -1;
    for (const entry of danRoomCounts.values()) {
      if (
        entry.count > bestDrCount ||
        (entry.count === bestDrCount && entry.lastOrder > bestDrOrder)
      ) {
        bestDrCount = entry.count;
        bestDrOrder = entry.lastOrder;
        dominantDan = entry.dan;
        dominantRoom = entry.room;
      }
    }

    const hasDanReset = promotions > 0 || demotions > 0;
    // 段位Ptモードで昇降段リセットを伴う足は、見かけの close - open ではなく実獲得Pt(totalDelta)基準で陽線・陰線を判定
    const change = effectiveMetric === 'point' && hasDanReset ? totalDelta : close - open;
    const count = bucket.indices.length;

    candles.push({
      key: bucket.key,
      label: bucket.label,
      fullLabel: bucket.fullLabel,
      startDate: filtered[firstPos].date,
      endDate: filtered[lastPos].date,
      startGameIndex: filtered[firstPos].gameIndex ?? firstPos + 1,
      endGameIndex: filtered[lastPos].gameIndex ?? lastPos + 1,
      open,
      high,
      low,
      close,
      change,
      isUp: change > 0,
      isFlat: change === 0,
      count,
      eastCount,
      southCount,
      tokujoCount,
      phoenixCount,
      dominantDan,
      dominantRoom,
      ranks,
      stableDan: formatStableDan(sdAcc.sdNum, sdAcc.sdDen),
      avgRank: count > 0 ? totalRank / count : 0,
      totalDelta,
      totalRatingDelta,
      openDan,
      closeDan,
      promotions,
      demotions,
      hasDanReset,
      smaShort: null,
      smaLong: null,
    });
  }

  const closes = candles.map((c) => c.close);
  const smaShortArr = computeSMA(closes, smaShortPeriod);
  const smaLongArr = computeSMA(closes, smaLongPeriod);
  for (let i = 0; i < candles.length; i++) {
    candles[i].smaShort = smaShortArr[i];
    candles[i].smaLong = smaLongArr[i];
  }

  return {
    candles,
    effectiveMetric,
    isRelative,
    totalGames: records.length,
    filteredGames: filtered.length,
  };
}