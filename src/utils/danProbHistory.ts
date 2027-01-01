import { Dan, GameRecord, Room, Rule } from '../types';
import { danConfig, danOrder } from './calculator';
import {
  getRankDeltas,
  isValidRoomForDan,
  MixedRateProfile,
  normalizeRates,
  RankCounts,
  RankRates,
  SimRuleMode,
  SimScope,
} from './danSimulator';

export type ProbHistoryGranularity = 'game' | 'day';
export type ProbHistoryRange = 'all' | 'currentDan' | 'recent300' | 'recent100';
export type ProbHistoryRateMode = 'fixed' | 'cumulative' | 'rolling100';
export type ProbHistoryHorizon = 'ultimate' | 300 | 100;

export interface DanProbabilityTable {
  dan: Dan;
  room: Room;
  horizon: ProbHistoryHorizon;
  step: number;
  promotionPt: number;
  promote: Float64Array;
  demote: Float64Array;
}

export interface DanProbHistoryPoint {
  /** チャート上で一意なXキー（ReferenceLineの位置合わせに使用） */
  xKey: number;
  /** X軸表示ラベル */
  xLabel: string;
  /** ツールチップ見出し用 */
  fullLabel: string;
  /** 対象日時 (YYYY-MM-DD または YYYY-MM-DDTHH:mm) */
  date: string;
  /** 履歴上の最終対局番号（開始点のみ 0） */
  gameIndex: number;
  /** 開始前の基準点かどうか */
  isStartPoint: boolean;
  dan: Dan;
  point: number;
  room: Room;
  /** 0..100 (小数第1位丸め) */
  promoteProb: number;
  /** 0..100 (小数第1位丸め) */
  demoteProb: number;
  /** 0..100 (小数第1位丸め) */
  stayProb: number;
  /** 前点からの昇段確率変化 (ポイント差) */
  promoteDelta: number | null;
  /** 前点からの降段確率変化 (ポイント差) */
  demoteDelta: number | null;
  /** この点に含まれる戦数（1戦ごとなら1、開始点なら0、日ごとなら当日戦数） */
  gamesCount: number;
  /** 1戦ごとの場合は該当局の着順・増減・ルール */
  rank?: 1 | 2 | 3 | 4;
  ptDelta?: number;
  rule?: Rule;
  /** 日ごとの場合は当日着順内訳とPt増減合計 */
  dayRanks?: RankCounts;
  dayPtDelta?: number;
  /** この点で発生した昇降段イベント */
  eventType: 'promote' | 'demote' | 'both' | null;
  eventLabel: string | null;
  promotions: number;
  demotions: number;
  /** 試算に使用したサンプル数（fixedモード時はfixedSampleCount、動的時は当時の実サンプル数） */
  sampleCount: number;
  /** 試算に使用した実効平均順位 */
  avgRank: number;
  /** 試算に使用した実効ルール表示 */
  modeLabel: string;
}

export interface DanProbHistoryEvent {
  xKey: number;
  type: 'promote' | 'demote' | 'both';
  label: string;
  date: string;
  dan: Dan;
}

export interface DanProbHistorySummary {
  latest: DanProbHistoryPoint | null;
  previous: DanProbHistoryPoint | null;
  first: DanProbHistoryPoint | null;
  peakPromote: DanProbHistoryPoint | null;
  peakDemote: DanProbHistoryPoint | null;
  promotions: number;
  demotions: number;
  totalGamesInRange: number;
  includesMinDan: boolean;
  hasLowSamplePoints: boolean;
  isDecimated: boolean;
}

export interface DanProbHistoryResult {
  points: DanProbHistoryPoint[];
  chartPoints: DanProbHistoryPoint[];
  events: DanProbHistoryEvent[];
  summary: DanProbHistorySummary;
}

interface Transition {
  shift: number;
  prob: number;
}

const MIN_DAN_ULTIMATE_HORIZON = 1500;
const STEP_SIZE = 5;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function buildTransitions(dan: Dan, room: Room, profile: MixedRateProfile): Transition[] | null {
  const raw: Array<{ delta: number; prob: number }> = [];
  if (profile.mode === '混合') {
    const dE = getRankDeltas(room, '東風', dan);
    const dS = getRankDeltas(room, '東南', dan);
    if (!dE || !dS) return null;
    const pE = Math.max(0, Math.min(1, Number.isFinite(profile.eastRatio) ? profile.eastRatio : 0.5));
    const pS = 1 - pE;
    const e = normalizeRates(profile.eastRates);
    const s = normalizeRates(profile.southRates);
    for (let i = 0; i < 4; i++) {
      if (pE * e[i] > 0) raw.push({ delta: dE[i], prob: pE * e[i] });
      if (pS * s[i] > 0) raw.push({ delta: dS[i], prob: pS * s[i] });
    }
  } else {
    const rl = profile.mode;
    const deltas = getRankDeltas(room, rl, dan);
    if (!deltas) return null;
    const src = rl === '東風' ? profile.eastRates : profile.southRates;
    const r = normalizeRates(src);
    for (let i = 0; i < 4; i++) {
      if (r[i] > 0) raw.push({ delta: deltas[i], prob: r[i] });
    }
  }

  const map = new Map<number, number>();
  for (const t of raw) {
    const shift = Math.round(t.delta / STEP_SIZE);
    map.set(shift, (map.get(shift) ?? 0) + t.prob);
  }

  return Array.from(map.entries())
    .filter(([, prob]) => prob > 0)
    .map(([shift, prob]) => ({ shift, prob }));
}

/**
 * 有限戦数（T戦以内）の昇段・降段確率テーブルを全状態一括の後ろ向きDPで厳密算出する。
 * 4段は0pt下限ストップ（降段なし）、5〜10段は0pt未満で降段・昇段Pt以上で昇段。
 */
function solveFiniteHorizonTable(
  numStates: number,
  isMinDan: boolean,
  transitions: Transition[],
  maxGames: number
): { promote: Float64Array; demote: Float64Array } {
  let promoCur = new Float64Array(numStates);
  let promoNxt = new Float64Array(numStates);
  let demoCur = new Float64Array(numStates);
  let demoNxt = new Float64Array(numStates);

  const tLen = transitions.length;
  const shifts = new Int32Array(tLen);
  const probs = new Float64Array(tLen);
  for (let k = 0; k < tLen; k++) {
    shifts[k] = transitions[k].shift;
    probs[k] = transitions[k].prob;
  }

  for (let g = 0; g < maxGames; g++) {
    for (let i = 0; i < numStates; i++) {
      let pSum = 0;
      let dSum = 0;
      for (let k = 0; k < tLen; k++) {
        const dest = i + shifts[k];
        const w = probs[k];
        if (dest >= numStates) {
          pSum += w;
        } else if (dest < 0) {
          if (isMinDan) {
            pSum += w * promoCur[0];
          } else {
            dSum += w;
          }
        } else {
          pSum += w * promoCur[dest];
          if (!isMinDan) {
            dSum += w * demoCur[dest];
          }
        }
      }
      promoNxt[i] = pSum;
      if (!isMinDan) {
        demoNxt[i] = dSum;
      }
    }

    const tmpP = promoCur;
    promoCur = promoNxt;
    promoNxt = tmpP;

    if (!isMinDan) {
      const tmpD = demoCur;
      demoCur = demoNxt;
      demoNxt = tmpD;
    }
  }

  for (let i = 0; i < numStates; i++) {
    promoCur[i] = clamp01(promoCur[i]);
    demoCur[i] = isMinDan ? 0 : clamp01(demoCur[i]);
  }

  return { promote: promoCur, demote: demoCur };
}

/**
 * 5段〜10段の最終吸収確率（先に昇段する確率 / 先に降段する確率）を
 * 帯行列 M-matrix の LU 分解で全状態（0pt〜昇段Pt-1）一括・厳密に解く。
 */
function solveExactAbsorptionTable(
  numStates: number,
  transitions: Transition[]
): { promote: Float64Array; demote: Float64Array } {
  let stayProb = 0;
  const nonZero: Array<{ shift: number; prob: number }> = [];
  for (const t of transitions) {
    if (t.shift === 0) stayProb += t.prob;
    else nonZero.push(t);
  }

  const moveProb = 1 - stayProb;
  if (moveProb <= 1e-12 || nonZero.length === 0) {
    return {
      promote: new Float64Array(numStates),
      demote: new Float64Array(numStates),
    };
  }

  const normTrans = nonZero.map((t) => ({ shift: t.shift, q: t.prob / moveProb }));
  let bL = 0;
  let bU = 0;
  for (const t of normTrans) {
    if (t.shift < 0 && -t.shift > bL) bL = -t.shift;
    if (t.shift > 0 && t.shift > bU) bU = t.shift;
  }

  if (bU === 0) {
    return {
      promote: new Float64Array(numStates),
      demote: new Float64Array(numStates).fill(1),
    };
  }
  if (bL === 0) {
    return {
      promote: new Float64Array(numStates).fill(1),
      demote: new Float64Array(numStates),
    };
  }

  const width = bL + bU + 1;
  const band = new Float64Array(numStates * width);
  const rhs = new Float64Array(numStates);

  for (let i = 0; i < numStates; i++) {
    band[i * width + bL] = 1.0;
    for (let k = 0; k < normTrans.length; k++) {
      const { shift, q } = normTrans[k];
      const j = i + shift;
      if (j >= numStates) {
        rhs[i] += q;
      } else if (j >= 0) {
        band[i * width + (j - i + bL)] -= q;
      }
    }
  }

  // 非特異M行列 A = I - Q はピボット選択なしで帯幅保存のまま数値安定にLU分解可能
  for (let k = 0; k < numStates; k++) {
    const piv = band[k * width + bL];
    if (Math.abs(piv) < 1e-15) continue;
    const iMax = Math.min(numStates - 1, k + bL);
    const jMax = Math.min(numStates - 1, k + bU);
    for (let i = k + 1; i <= iMax; i++) {
      const idxIK = i * width + (k - i + bL);
      const aIK = band[idxIK];
      if (aIK === 0) continue;
      const mult = aIK / piv;
      for (let j = k + 1; j <= jMax; j++) {
        band[i * width + (j - i + bL)] -= mult * band[k * width + (j - k + bL)];
      }
      rhs[i] -= mult * rhs[k];
    }
  }

  const promote = new Float64Array(numStates);
  const demote = new Float64Array(numStates);
  for (let i = numStates - 1; i >= 0; i--) {
    let sum = rhs[i];
    const jMax = Math.min(numStates - 1, i + bU);
    for (let j = i + 1; j <= jMax; j++) {
      sum -= band[i * width + (j - i + bL)] * promote[j];
    }
    const piv = band[i * width + bL];
    const p = Math.abs(piv) > 1e-15 ? clamp01(sum / piv) : 0;
    promote[i] = p;
    demote[i] = clamp01(1 - p);
  }

  return { promote, demote };
}

/**
 * 指定した段位・卓・着順プロファイル・期間基準に対する全Pt分の昇降段確率テーブルを一括算出する。
 * 天鳳の配点および昇段Ptはすべて5の倍数であるため、任意の整数Ptに対する厳密確率は floor(pt / 5) と一致する。
 */
export function solveDanProbabilityTable(params: {
  dan: Dan;
  room: Room;
  profile: MixedRateProfile;
  horizon: ProbHistoryHorizon;
}): DanProbabilityTable | null {
  const { dan, room, profile, horizon } = params;
  const cfg = danConfig[dan];
  if (!cfg) return null;

  const transitions = buildTransitions(dan, room, profile);
  if (!transitions) return null;

  const promotionPt = cfg.promotion;
  const numStates = Math.floor(promotionPt / STEP_SIZE);
  const isMinDan = dan === '4段';

  const solved =
    horizon === 'ultimate'
      ? isMinDan
        ? solveFiniteHorizonTable(numStates, true, transitions, MIN_DAN_ULTIMATE_HORIZON)
        : solveExactAbsorptionTable(numStates, transitions)
      : solveFiniteHorizonTable(numStates, isMinDan, transitions, horizon);

  return {
    dan,
    room,
    horizon,
    step: STEP_SIZE,
    promotionPt,
    promote: solved.promote,
    demote: solved.demote,
  };
}

/**
 * 確率テーブルから任意のPtに対する昇段・降段・同段継続確率（0..100, 小数第1位丸め）を引く。
 */
export function lookupDanProbability(
  table: DanProbabilityTable,
  point: number
): { promoteProb: number; demoteProb: number; stayProb: number } {
  const roundedPt = Math.round(point);
  if (roundedPt >= table.promotionPt) {
    return { promoteProb: 100, demoteProb: 0, stayProb: 0 };
  }
  if (roundedPt < 0) {
    if (table.dan === '4段') {
      const p = round1(table.promote[0] * 100);
      return { promoteProb: p, demoteProb: 0, stayProb: round1(Math.max(0, 100 - p)) };
    }
    return { promoteProb: 0, demoteProb: 100, stayProb: 0 };
  }

  const idx = Math.max(0, Math.min(table.promote.length - 1, Math.floor(roundedPt / table.step)));
  const p = round1(table.promote[idx] * 100);
  const d = table.dan === '4段' ? 0 : round1(table.demote[idx] * 100);
  const s = round1(Math.max(0, 100 - p - d));
  return { promoteProb: p, demoteProb: d, stayProb: s };
}

function getEffectiveRates(profile: MixedRateProfile): RankRates {
  if (profile.mode === '東風') return normalizeRates(profile.eastRates);
  if (profile.mode === '東南') return normalizeRates(profile.southRates);
  const pE = Math.max(0, Math.min(1, Number.isFinite(profile.eastRatio) ? profile.eastRatio : 0.5));
  const pS = 1 - pE;
  const e = normalizeRates(profile.eastRates);
  const s = normalizeRates(profile.southRates);
  return normalizeRates([
    pE * e[0] + pS * s[0],
    pE * e[1] + pS * s[1],
    pE * e[2] + pS * s[2],
    pE * e[3] + pS * s[3],
  ]);
}

function calcAvgRankFromProfile(profile: MixedRateProfile): number {
  const r = getEffectiveRates(profile);
  return r[0] * 1 + r[1] * 2 + r[2] * 3 + r[3] * 4;
}

function formatModeLabel(profile: MixedRateProfile): string {
  if (profile.mode !== '混合') return profile.mode;
  const ePct = Math.round(Math.max(0, Math.min(1, profile.eastRatio)) * 100);
  return `東風${ePct}%＋東南${100 - ePct}%`;
}

function formatShortDate(dateStr: string, includeYear: boolean): string {
  const day = dateStr.slice(0, 10);
  const parts = day.split('-');
  if (parts.length !== 3) return day;
  if (includeYear) {
    return `${parts[0].slice(-2)}/${Number(parts[1])}/${Number(parts[2])}`;
  }
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

function formatDateTimeLabel(dateStr: string): string {
  if (dateStr.length >= 16 && dateStr.includes('T')) {
    return `${dateStr.slice(0, 10).replace(/-/g, '/')} ${dateStr.slice(11, 16)}`;
  }
  return dateStr.slice(0, 10).replace(/-/g, '/');
}

interface DynamicBucket {
  window: GameRecord[];
  eastRanks: RankCounts;
  southRanks: RankCounts;
  eastCount: number;
  southCount: number;
}

function createDynamicBucket(): DynamicBucket {
  return {
    window: [],
    eastRanks: [0, 0, 0, 0],
    southRanks: [0, 0, 0, 0],
    eastCount: 0,
    southCount: 0,
  };
}

function pushToBucket(bucket: DynamicBucket, rec: GameRecord, windowLimit: number | null): void {
  if (rec.rank < 1 || rec.rank > 4) return;
  if (rec.rule === '東風') {
    bucket.eastCount += 1;
    bucket.eastRanks[rec.rank - 1] += 1;
  } else {
    bucket.southCount += 1;
    bucket.southRanks[rec.rank - 1] += 1;
  }

  if (windowLimit !== null) {
    bucket.window.push(rec);
    if (bucket.window.length > windowLimit) {
      const removed = bucket.window.shift()!;
      if (removed.rule === '東風') {
        bucket.eastCount -= 1;
        bucket.eastRanks[removed.rank - 1] -= 1;
      } else {
        bucket.southCount -= 1;
        bucket.southRanks[removed.rank - 1] -= 1;
      }
    }
  }
}

function bucketToProfile(
  bucket: DynamicBucket,
  ruleMode: SimRuleMode
): { profile: MixedRateProfile; sampleCount: number } {
  const eCnt = bucket.eastCount;
  const sCnt = bucket.southCount;
  const eRates: RankRates =
    eCnt > 0
      ? [
          bucket.eastRanks[0] / eCnt,
          bucket.eastRanks[1] / eCnt,
          bucket.eastRanks[2] / eCnt,
          bucket.eastRanks[3] / eCnt,
        ]
      : [0.25, 0.25, 0.25, 0.25];
  const sRates: RankRates =
    sCnt > 0
      ? [
          bucket.southRanks[0] / sCnt,
          bucket.southRanks[1] / sCnt,
          bucket.southRanks[2] / sCnt,
          bucket.southRanks[3] / sCnt,
        ]
      : [0.25, 0.25, 0.25, 0.25];

  if (ruleMode === '東風') {
    return {
      profile: { mode: '東風', eastRatio: 1, eastRates: eRates, southRates: eRates },
      sampleCount: eCnt,
    };
  }
  if (ruleMode === '東南') {
    return {
      profile: { mode: '東南', eastRatio: 0, eastRates: sRates, southRates: sRates },
      sampleCount: sCnt,
    };
  }

  const total = eCnt + sCnt;
  if (total === 0) {
    return {
      profile: {
        mode: '混合',
        eastRatio: 0.5,
        eastRates: [0.25, 0.25, 0.25, 0.25],
        southRates: [0.25, 0.25, 0.25, 0.25],
      },
      sampleCount: 0,
    };
  }
  const eastRatio = eCnt / total;
  return {
    profile: {
      mode: '混合',
      eastRatio,
      eastRates: eCnt > 0 ? eRates : sRates,
      southRates: sCnt > 0 ? sRates : eRates,
    },
    sampleCount: total,
  };
}

function resolvePointRoom(params: {
  records: GameRecord[];
  index: number;
  dan: Dan;
  selectedRoom: Room;
  canPhoenix: boolean;
  rateMode: ProbHistoryRateMode;
}): Room {
  const { records, index, dan, selectedRoom, canPhoenix, rateMode } = params;
  if (!isValidRoomForDan('鳳凰卓', dan)) return '特上卓';

  // 固定分布モードで現在段位が鳳凰卓選択可能なら、上部コントロールの卓選択と完全一致させる
  if (rateMode === 'fixed' && canPhoenix) {
    return selectedRoom;
  }

  const rec = records[index];
  if (rec) {
    const startDan = rec.startDan;
    // 昇段直後の1局（例: 6段特上→7段昇段）は次の7段対局の卓（なければ選択卓）を優先
    if (startDan !== dan) {
      const nextRec = records[index + 1];
      if (nextRec && isValidRoomForDan(nextRec.room, dan)) {
        return nextRec.room;
      }
      if (isValidRoomForDan(selectedRoom, dan)) {
        return selectedRoom;
      }
    }
    if (isValidRoomForDan(rec.room, dan)) {
      return rec.room;
    }
  }

  return isValidRoomForDan(selectedRoom, dan) ? selectedRoom : '特上卓';
}

function findRangeStartIndex(records: GameRecord[], range: ProbHistoryRange): number {
  const n = records.length;
  if (n === 0) return 0;
  if (range === 'all') return 0;
  if (range === 'recent100') return Math.max(0, n - 100);
  if (range === 'recent300') return Math.max(0, n - 300);

  // currentDan: 現在の段位が途切れず続いている最初の対局インデックス
  const last = records[n - 1];
  const currentDan = last.danAfter ?? last.startDan;
  let idx = n - 1;
  while (idx > 0) {
    const prevDan = records[idx - 1].danAfter ?? records[idx - 1].startDan;
    if (prevDan !== currentDan) break;
    idx -= 1;
  }
  return idx;
}

/**
 * 表示点数が非常に多い場合（例: 1戦ごとで600戦超）に、
 * 先頭・末尾・全昇降段イベント・各バケット内の昇段/降段確率ピークを保ちつつ間引く。
 */
function decimateChartPoints(
  points: DanProbHistoryPoint[],
  maxPoints: number
): { chartPoints: DanProbHistoryPoint[]; isDecimated: boolean } {
  if (points.length <= maxPoints || maxPoints < 20) {
    return { chartPoints: points, isDecimated: false };
  }

  const keep = new Set<number>();
  keep.add(0);
  keep.add(points.length - 1);

  for (let i = 0; i < points.length; i++) {
    if (points[i].eventType !== null) keep.add(i);
  }

  const targetBuckets = Math.max(10, Math.floor((maxPoints - keep.size) / 2));
  const bucketSize = (points.length - 2) / targetBuckets;

  for (let b = 0; b < targetBuckets; b++) {
    const start = Math.max(1, Math.floor(1 + b * bucketSize));
    const end = Math.min(points.length - 2, Math.floor(1 + (b + 1) * bucketSize));
    if (start > end) continue;
    let maxPromoIdx = start;
    let minPromoIdx = start;
    let maxDemoIdx = start;
    for (let i = start + 1; i <= end; i++) {
      if (points[i].promoteProb > points[maxPromoIdx].promoteProb) maxPromoIdx = i;
      if (points[i].promoteProb < points[minPromoIdx].promoteProb) minPromoIdx = i;
      if (points[i].demoteProb > points[maxDemoIdx].demoteProb) maxDemoIdx = i;
    }
    keep.add(maxPromoIdx);
    keep.add(minPromoIdx);
    keep.add(maxDemoIdx);
  }

  const sortedIndices = Array.from(keep).sort((a, b) => a - b);
  return {
    chartPoints: sortedIndices.map((i) => points[i]),
    isDecimated: true,
  };
}

/**
 * 対局履歴から、1戦ごと / 日ごとの昇段・降段確率の時系列推移を構築する。
 */
export function buildDanProbHistory(params: {
  records: GameRecord[];
  initialDan: Dan;
  initialPoint: number;
  selectedRoom: Room;
  canPhoenix: boolean;
  ruleMode: SimRuleMode;
  scope: SimScope;
  fixedProfile: MixedRateProfile;
  fixedSampleCount: number;
  granularity: ProbHistoryGranularity;
  range: ProbHistoryRange;
  rateMode: ProbHistoryRateMode;
  horizon: ProbHistoryHorizon;
  maxChartPoints?: number;
}): DanProbHistoryResult {
  const {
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
    maxChartPoints = 600,
  } = params;

  const emptySummary: DanProbHistorySummary = {
    latest: null,
    previous: null,
    first: null,
    peakPromote: null,
    peakDemote: null,
    promotions: 0,
    demotions: 0,
    totalGamesInRange: 0,
    includesMinDan: false,
    hasLowSamplePoints: false,
    isDecimated: false,
  };

  if (records.length === 0) {
    return { points: [], chartPoints: [], events: [], summary: emptySummary };
  }

  const startIdx = findRangeStartIndex(records, range);
  const totalInRange = records.length - startIdx;
  const firstYear = records[startIdx].date.slice(0, 4);
  const lastYear = records[records.length - 1].date.slice(0, 4);
  const includeYear = firstYear !== lastYear;

  // 固定分布モードでは (dan, room) ごとに1回だけテーブルをキャッシュ
  const fixedTableCache = new Map<string, DanProbabilityTable | null>();
  const getFixedTable = (dan: Dan, room: Room): DanProbabilityTable | null => {
    const key = `${dan}|${room}`;
    if (!fixedTableCache.has(key)) {
      fixedTableCache.set(
        key,
        solveDanProbabilityTable({ dan, room, profile: fixedProfile, horizon })
      );
    }
    return fixedTableCache.get(key) ?? null;
  };

  const fixedAvgRank = calcAvgRankFromProfile(fixedProfile);
  const fixedModeLabel = formatModeLabel(fixedProfile);

  // 動的分布モード用バケット（全履歴の先頭から積み上げて時点整合性を保証）
  const windowLimit = rateMode === 'rolling100' ? 100 : null;
  const bucketAll = createDynamicBucket();
  const bucketPhoenix = createDynamicBucket();
  const bucketUpper = createDynamicBucket();

  const matchesRuleFilter = (r: GameRecord): boolean =>
    ruleMode === '混合' || r.rule === ruleMode;

  const pushRecordToDynamicBuckets = (r: GameRecord): void => {
    if (!matchesRuleFilter(r)) return;
    pushToBucket(bucketAll, r, windowLimit);
    if (r.room === '鳳凰卓') pushToBucket(bucketPhoenix, r, windowLimit);
    else pushToBucket(bucketUpper, r, windowLimit);
  };

  const getDynamicProfileForRoom = (room: Room): { profile: MixedRateProfile; sampleCount: number } => {
    if (scope === 'allTables') {
      return bucketToProfile(bucketAll, ruleMode);
    }
    return bucketToProfile(room === '鳳凰卓' ? bucketPhoenix : bucketUpper, ruleMode);
  };

  if (rateMode !== 'fixed') {
    for (let i = 0; i < startIdx; i++) {
      pushRecordToDynamicBuckets(records[i]);
    }
  }

  // 動的モードでのテーブル再計算ストライド（150回前後に抑え、段位・卓変化と最終点は常に厳密再計算）
  const targetDynamicSolves = horizon === 'ultimate' ? 140 : 80;
  const gameStride =
    rateMode !== 'fixed' && granularity === 'game' && totalInRange > targetDynamicSolves
      ? Math.ceil(totalInRange / targetDynamicSolves)
      : 1;

  // 日ごとの場合は対象範囲内の日付数を数えてストライドを決定
  let dayStride = 1;
  if (rateMode !== 'fixed' && granularity === 'day') {
    let dayCount = 0;
    let prevDay = '';
    for (let i = startIdx; i < records.length; i++) {
      const d = records[i].date.slice(0, 10);
      if (d !== prevDay) {
        dayCount += 1;
        prevDay = d;
      }
    }
    if (dayCount > targetDynamicSolves) {
      dayStride = Math.ceil(dayCount / targetDynamicSolves);
    }
  }

  let cachedDynKey = '';
  let cachedDynTable: DanProbabilityTable | null = null;
  let cachedDynSampleCount = 0;
  let cachedDynAvgRank = 2.5;
  let cachedDynModeLabel = formatModeLabel(fixedProfile);

  const evalDynamic = (
    dan: Dan,
    room: Room,
    point: number,
    forceRecompute: boolean
  ): {
    prob: { promoteProb: number; demoteProb: number; stayProb: number };
    sampleCount: number;
    avgRank: number;
    modeLabel: string;
  } => {
    const key = `${dan}|${room}`;
    if (forceRecompute || key !== cachedDynKey || !cachedDynTable) {
      const { profile, sampleCount } = getDynamicProfileForRoom(room);
      cachedDynTable = solveDanProbabilityTable({ dan, room, profile, horizon });
      cachedDynKey = key;
      cachedDynSampleCount = sampleCount;
      cachedDynAvgRank = calcAvgRankFromProfile(profile);
      cachedDynModeLabel = formatModeLabel(profile);
    }
    const prob = cachedDynTable
      ? lookupDanProbability(cachedDynTable, point)
      : { promoteProb: 0, demoteProb: 0, stayProb: 100 };
    return {
      prob,
      sampleCount: cachedDynSampleCount,
      avgRank: cachedDynAvgRank,
      modeLabel: cachedDynModeLabel,
    };
  };

  const rawPoints: DanProbHistoryPoint[] = [];
  let totalPromotions = 0;
  let totalDemotions = 0;

  if (granularity === 'game') {
    let stepsSinceSolve = gameStride;

    for (let i = startIdx; i < records.length; i++) {
      const rec = records[i];
      if (rateMode !== 'fixed') {
        pushRecordToDynamicBuckets(rec);
      }

      const dan = rec.danAfter ?? rec.startDan;
      const point = rec.pointAfter ?? rec.startPoint ?? initialPoint;
      const prevDan = rec.startDan;
      const prevIdx = danOrder.indexOf(prevDan);
      const nextIdx = danOrder.indexOf(dan);
      const isPromote = nextIdx > prevIdx;
      const isDemote = nextIdx < prevIdx;
      if (isPromote) totalPromotions += 1;
      if (isDemote) totalDemotions += 1;

      const room = resolvePointRoom({
        records,
        index: i,
        dan,
        selectedRoom,
        canPhoenix,
        rateMode,
      });

      let prob: { promoteProb: number; demoteProb: number; stayProb: number };
      let sampleCount: number;
      let avgRank: number;
      let modeLabel: string;

      if (rateMode === 'fixed') {
        const table = getFixedTable(dan, room);
        prob = table
          ? lookupDanProbability(table, point)
          : { promoteProb: 0, demoteProb: 0, stayProb: 100 };
        sampleCount = fixedSampleCount;
        avgRank = fixedAvgRank;
        modeLabel = fixedModeLabel;
      } else {
        stepsSinceSolve += 1;
        const isLast = i === records.length - 1;
        const isFirst = i === startIdx;
        const force = isFirst || isLast || isPromote || isDemote || stepsSinceSolve >= gameStride;
        const res = evalDynamic(dan, room, point, force);
        if (force) stepsSinceSolve = 0;
        prob = res.prob;
        sampleCount = res.sampleCount;
        avgRank = res.avgRank;
        modeLabel = res.modeLabel;
      }

      const gIdx = rec.gameIndex ?? i + 1;
      rawPoints.push({
        xKey: rawPoints.length,
        xLabel: `#${gIdx}`,
        fullLabel: `#${gIdx}戦目 (${formatDateTimeLabel(rec.date)})`,
        date: rec.date,
        gameIndex: gIdx,
        isStartPoint: false,
        dan,
        point,
        room,
        promoteProb: prob.promoteProb,
        demoteProb: prob.demoteProb,
        stayProb: prob.stayProb,
        promoteDelta: null,
        demoteDelta: null,
        gamesCount: 1,
        rank: rec.rank,
        ptDelta: rec.delta ?? 0,
        rule: rec.rule,
        eventType: isPromote ? 'promote' : isDemote ? 'demote' : null,
        eventLabel: isPromote ? `▲${dan}` : isDemote ? `▼${dan}` : null,
        promotions: isPromote ? 1 : 0,
        demotions: isDemote ? 1 : 0,
        sampleCount,
        avgRank,
        modeLabel,
      });
    }
  } else {
    // 日ごと集計
    let i = startIdx;
    let dayStepsSinceSolve = dayStride;

    while (i < records.length) {
      const dayKey = records[i].date.slice(0, 10);
      const dayRanks: RankCounts = [0, 0, 0, 0];
      let dayGames = 0;
      let dayPtDelta = 0;
      let dayPromos = 0;
      let dayDemos = 0;
      let lastPromoDan: Dan | null = null;
      let lastDemoDan: Dan | null = null;
      let lastIdxInDay = i;

      while (i < records.length && records[i].date.slice(0, 10) === dayKey) {
        const rec = records[i];
        if (rateMode !== 'fixed') {
          pushRecordToDynamicBuckets(rec);
        }
        dayGames += 1;
        if (rec.rank >= 1 && rec.rank <= 4) dayRanks[rec.rank - 1] += 1;
        dayPtDelta += rec.delta ?? 0;

        const dAfter = rec.danAfter ?? rec.startDan;
        const pIdx = danOrder.indexOf(rec.startDan);
        const nIdx = danOrder.indexOf(dAfter);
        if (nIdx > pIdx) {
          dayPromos += 1;
          totalPromotions += 1;
          lastPromoDan = dAfter;
        } else if (nIdx < pIdx) {
          dayDemos += 1;
          totalDemotions += 1;
          lastDemoDan = dAfter;
        }

        lastIdxInDay = i;
        i += 1;
      }

      const lastRec = records[lastIdxInDay];
      const dan = lastRec.danAfter ?? lastRec.startDan;
      const point = lastRec.pointAfter ?? lastRec.startPoint ?? initialPoint;
      const room = resolvePointRoom({
        records,
        index: lastIdxInDay,
        dan,
        selectedRoom,
        canPhoenix,
        rateMode,
      });

      let prob: { promoteProb: number; demoteProb: number; stayProb: number };
      let sampleCount: number;
      let avgRank: number;
      let modeLabel: string;

      if (rateMode === 'fixed') {
        const table = getFixedTable(dan, room);
        prob = table
          ? lookupDanProbability(table, point)
          : { promoteProb: 0, demoteProb: 0, stayProb: 100 };
        sampleCount = fixedSampleCount;
        avgRank = fixedAvgRank;
        modeLabel = fixedModeLabel;
      } else {
        dayStepsSinceSolve += 1;
        const isLastDay = i >= records.length;
        const isFirstDay = rawPoints.length === 0;
        const force =
          isFirstDay || isLastDay || dayPromos > 0 || dayDemos > 0 || dayStepsSinceSolve >= dayStride;
        const res = evalDynamic(dan, room, point, force);
        if (force) dayStepsSinceSolve = 0;
        prob = res.prob;
        sampleCount = res.sampleCount;
        avgRank = res.avgRank;
        modeLabel = res.modeLabel;
      }

      const eventType: 'promote' | 'demote' | 'both' | null =
        dayPromos > 0 && dayDemos > 0
          ? 'both'
          : dayPromos > 0
          ? 'promote'
          : dayDemos > 0
          ? 'demote'
          : null;

      let eventLabel: string | null = null;
      if (eventType === 'promote') {
        eventLabel = `▲${lastPromoDan ?? dan}${dayPromos > 1 ? `×${dayPromos}` : ''}`;
      } else if (eventType === 'demote') {
        eventLabel = `▼${lastDemoDan ?? dan}${dayDemos > 1 ? `×${dayDemos}` : ''}`;
      } else if (eventType === 'both') {
        eventLabel = `▲${dayPromos}/▼${dayDemos}`;
      }

      rawPoints.push({
        xKey: rawPoints.length,
        xLabel: formatShortDate(dayKey, includeYear),
        fullLabel: `${dayKey.replace(/-/g, '/')}（この日 ${dayGames}戦）`,
        date: dayKey,
        gameIndex: lastRec.gameIndex ?? lastIdxInDay + 1,
        isStartPoint: false,
        dan,
        point,
        room,
        promoteProb: prob.promoteProb,
        demoteProb: prob.demoteProb,
        stayProb: prob.stayProb,
        promoteDelta: null,
        demoteDelta: null,
        gamesCount: dayGames,
        dayRanks,
        dayPtDelta,
        eventType,
        eventLabel,
        promotions: dayPromos,
        demotions: dayDemos,
        sampleCount,
        avgRank,
        modeLabel,
      });
    }
  }

  // 表示点が1点のみの場合、開始前状態を追加して線が描けるようにする（固定分布かつ同段開始時）
  if (rawPoints.length === 1 && rateMode === 'fixed') {
    const firstRec = records[startIdx];
    const prevRec = startIdx > 0 ? records[startIdx - 1] : null;
    const preDan: Dan =
      firstRec.startPoint !== undefined
        ? firstRec.startDan
        : prevRec
        ? prevRec.danAfter ?? prevRec.startDan
        : initialDan;
    const prePt: number =
      firstRec.startPoint !== undefined
        ? firstRec.startPoint
        : prevRec
        ? prevRec.pointAfter ?? initialPoint
        : initialPoint;

    if (range !== 'currentDan' || preDan === rawPoints[0].dan) {
      const preRoom = resolvePointRoom({
        records,
        index: Math.max(0, startIdx - 1),
        dan: preDan,
        selectedRoom,
        canPhoenix,
        rateMode,
      });
      const table = getFixedTable(preDan, preRoom);
      const prob = table
        ? lookupDanProbability(table, prePt)
        : { promoteProb: 0, demoteProb: 0, stayProb: 100 };

      rawPoints.unshift({
        xKey: 0,
        xLabel: '開始',
        fullLabel: '開始時（対局前）',
        date: firstRec.date,
        gameIndex: 0,
        isStartPoint: true,
        dan: preDan,
        point: prePt,
        room: preRoom,
        promoteProb: prob.promoteProb,
        demoteProb: prob.demoteProb,
        stayProb: prob.stayProb,
        promoteDelta: null,
        demoteDelta: null,
        gamesCount: 0,
        eventType: null,
        eventLabel: null,
        promotions: 0,
        demotions: 0,
        sampleCount: fixedSampleCount,
        avgRank: fixedAvgRank,
        modeLabel: fixedModeLabel,
      });
    }
  }

  // xKeyの連番再割り当て & 前点比の算出
  for (let idx = 0; idx < rawPoints.length; idx++) {
    rawPoints[idx].xKey = idx;
    if (idx > 0) {
      rawPoints[idx].promoteDelta = round1(
        rawPoints[idx].promoteProb - rawPoints[idx - 1].promoteProb
      );
      rawPoints[idx].demoteDelta = round1(
        rawPoints[idx].demoteProb - rawPoints[idx - 1].demoteProb
      );
    }
  }

  const events: DanProbHistoryEvent[] = [];
  let peakPromote: DanProbHistoryPoint | null = null;
  let peakDemote: DanProbHistoryPoint | null = null;
  let includesMinDan = false;
  let hasLowSamplePoints = false;

  for (const pt of rawPoints) {
    if (pt.dan === '4段') includesMinDan = true;
    if (rateMode !== 'fixed' && pt.sampleCount < 30) hasLowSamplePoints = true;
    if (pt.eventType && pt.eventLabel) {
      events.push({
        xKey: pt.xKey,
        type: pt.eventType,
        label: pt.eventLabel,
        date: pt.date,
        dan: pt.dan,
      });
    }
    if (!peakPromote || pt.promoteProb > peakPromote.promoteProb) {
      peakPromote = pt;
    }
    if (pt.dan !== '4段' && (!peakDemote || pt.demoteProb > peakDemote.demoteProb)) {
      peakDemote = pt;
    }
  }

  const { chartPoints, isDecimated } = decimateChartPoints(rawPoints, maxChartPoints);

  return {
    points: rawPoints,
    chartPoints,
    events,
    summary: {
      latest: rawPoints.length > 0 ? rawPoints[rawPoints.length - 1] : null,
      previous: rawPoints.length >= 2 ? rawPoints[rawPoints.length - 2] : null,
      first: rawPoints.length > 0 ? rawPoints[0] : null,
      peakPromote,
      peakDemote,
      promotions: totalPromotions,
      demotions: totalDemotions,
      totalGamesInRange: totalInRange,
      includesMinDan,
      hasLowSamplePoints,
      isDecimated,
    },
  };
}
