import { Dan, GameRecord, Rank, Room, Rule } from '../types';
import {
  accumulateWeightedStableDan,
  applyDanProgress,
  calcMixedStableDan,
  calcStableDanForRoomCounts,
  computeStableDan,
  danConfig,
  danOrder,
  rankPointTable,
} from './calculator';

export type SimBasis = 'all' | 'recent100' | 'recent300' | 'recent500' | 'custom';
export type SimScope = 'matched' | 'allTables';
export type SimRuleMode = '混合' | Rule;
export type RankRates = [number, number, number, number];
export type RankCounts = [number, number, number, number];

export interface MixedRateProfile {
  mode: SimRuleMode;
  /** 混合時の東風比率 (0〜1)。東南比率は 1 - eastRatio */
  eastRatio: number;
  eastRates: RankRates;
  southRates: RankRates;
}

export interface GoalSettings {
  targetDan: Dan;
  targetRating: number;
  targetDate: string; // YYYY-MM-DD or ''
  monthlyGameGoal: number; // 0 means unset
}

export interface SimStatsSummary {
  count: number;
  eastCount: number;
  southCount: number;
  eastRatio: number;
  ranks: RankCounts;
  rates: RankRates;
  eastRanks: RankCounts;
  southRanks: RankCounts;
  eastRates: RankRates;
  southRates: RankRates;
  avgRank: number | null;
  /** 東風(1.0倍)・東南(1.5倍)の重みを考慮した安定段位 */
  stableDanNum: number | null;
  eastStableDanNum: number | null;
  southStableDanNum: number | null;
  avgRDelta: number | null;
  totalRDelta: number;
  hasRecords: boolean;
}

export interface BoundaryInfo {
  dan: Dan;
  point: number;
  initialPt: number;
  promotionPt: number;
  nextDan: Dan | null;
  prevDan: Dan | null;
  isMaxDan: boolean;
  isMinDan: boolean;
  progressPct: number;
  pointsToPromote: number;
  /** 降段ライン（-1pt以下）までに耐えられる最大マイナス幅。4段は降段なしのためnull */
  pointsToDemote: number | null;
  /** 0ptまで耐えられるバッファpt。4段はnull */
  safeBufferPt: number | null;
  rankDeltas: [number, number, number, number] | null;
  topToPromote: number | null;
  secondToPromote: number | null;
  lastToDemote: number | null;
  survivableLasts: number | null;
  isPromoteNextTop: boolean;
  isPromoteNextSecond: boolean;
  isDemoteNextLast: boolean;
  previewTopPt: number | null;
  previewLastPt: number | null;
}

export interface BreakevenInfo {
  evPt: number;
  evPer100: number;
  evEast?: number;
  evSouth?: number;
  /** 1〜3位比率を固定したときに EV=0 となるラス率上限 (0〜1)。計算不能なら null */
  maxLastRate: number | null;
  /** 2〜4位比率を固定したときに EV=0 となるトップ率下限 (0〜1)。到達不能なら null */
  minTopRate: number | null;
}

export interface DpSeriesPoint {
  game: number;
  promoteProb: number; // 0..100
  demoteProb: number;  // 0..100
  stayProb: number;    // 0..100
}

export interface DpCheckpoint {
  games: number;
  promoteProb: number; // 0..100
  demoteProb: number;  // 0..100
  stayProb: number;    // 0..100
}

export interface DpSimulationResult {
  promoteProb: number;       // 0..1
  demoteProb: number;        // 0..1
  stayProb: number;          // 0..1
  settledPromoteRatio: number | null; // 0..1 (promo / (promo + demo))
  expectedGamesAny: number | null;
  expectedGamesIfPromote: number | null;
  expectedGamesIfDemote: number | null;
  maxSimulatedGames: number;
  series: DpSeriesPoint[];
  checkpoints: DpCheckpoint[];
  converged: boolean;
}

export interface RoadmapRow {
  dan: Dan;
  isCurrent: boolean;
  isTarget: boolean;
  isAboveCurrent: boolean;
  isWithinGoal: boolean;
  initialPt: number;
  promotionPt: number;
  rankDeltas: [number, number, number, number];
  eastDeltas?: [number, number, number, number];
  southDeltas?: [number, number, number, number];
  evPt: number;
  maxLastRate: number | null;
  minTopRate: number | null;
  /** 初期Pt（現在段位なら現在Pt）から昇段ラインまでのpt差 */
  requiredPt: number;
  /** EV > 0 のときの線形近似目安対局数 */
  estimatedGames: number | null;
}

export interface RoadmapSummary {
  rows: RoadmapRow[];
  totalEstimatedGamesToTarget: number | null;
  blockingDan: Dan | null;
  alreadyReachedTarget: boolean;
}

export interface ScenarioResult {
  totalGames: number;
  totalDelta: number;
  rawFinalPt: number;
  /** 1→4位の順（昇段有利）で消化したときの最終段位・Pt・昇降段回数 */
  bestOrder: { dan: Dan; point: number; promotions: number; demotions: number };
  /** 4→1位の順（降段不利）で消化したときの最終段位・Pt・昇降段回数 */
  worstOrder: { dan: Dan; point: number; promotions: number; demotions: number };
  isRawPromote: boolean;
  isRawDemote: boolean;
}

export const GOAL_STORAGE_KEY = 'tenhou_goal_tracker_v1';

export function getNextDanSafe(dan: Dan): Dan | null {
  const idx = danOrder.indexOf(dan);
  return idx >= 0 && idx < danOrder.length - 1 ? danOrder[idx + 1] : null;
}

export function getPrevDanSafe(dan: Dan): Dan | null {
  const idx = danOrder.indexOf(dan);
  return idx > 0 ? danOrder[idx - 1] : null;
}

export function getAvailableRoomsForDan(dan: Dan): Room[] {
  const idx = danOrder.indexOf(dan);
  return idx >= danOrder.indexOf('7段') ? ['鳳凰卓', '特上卓'] : ['特上卓'];
}

export function isValidRoomForDan(room: Room, dan: Dan): boolean {
  return Boolean(rankPointTable[room]?.['東南']?.[dan]);
}

export function getRankDeltas(room: Room, rule: Rule, dan: Dan): [number, number, number, number] | null {
  const arr = rankPointTable[room]?.[rule]?.[dan];
  if (!arr || arr.length !== 4) return null;
  return [arr[0], arr[1], arr[2], arr[3]];
}

export function getDefaultRoomAndRule(records: GameRecord[], currentDan: Dan): { room: Room; rule: Rule } {
  const canPhoenix = isValidRoomForDan('鳳凰卓', currentDan);
  for (let i = records.length - 1; i >= 0; i--) {
    const r = records[i];
    if (r.room === '鳳凰卓' && !canPhoenix) continue;
    if (isValidRoomForDan(r.room, currentDan)) {
      return { room: r.room, rule: r.rule };
    }
  }
  return { room: canPhoenix ? '鳳凰卓' : '特上卓', rule: '東南' };
}

/**
 * 選択卓の対局履歴に東風・東南の両方が含まれていれば '混合' を既定にし、
 * 片方のみならそのルールを返す。
 */
export function getDefaultSimRuleMode(records: GameRecord[], room: Room): SimRuleMode {
  let hasEast = false;
  let hasSouth = false;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.room !== room) continue;
    if (r.rule === '東風') hasEast = true;
    else if (r.rule === '東南') hasSouth = true;
    if (hasEast && hasSouth) return '混合';
  }
  if (hasEast) return '東風';
  return '東南';
}

export function getDefaultGoalSettings(currentDan: Dan, currentRating: number): GoalSettings {
  const nextDan = getNextDanSafe(currentDan) ?? '10段';
  const roundedR = Math.round(currentRating);
  const targetRating = Math.min(3000, Math.max(1800, Math.ceil((roundedR + 50) / 100) * 100));
  return {
    targetDan: nextDan,
    targetRating,
    targetDate: '',
    monthlyGameGoal: 0,
  };
}

export function loadGoalSettings(currentDan: Dan, currentRating: number): GoalSettings {
  const fallback = getDefaultGoalSettings(currentDan, currentRating);
  try {
    const raw = localStorage.getItem(GOAL_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GoalSettings>;
    const targetDan =
      typeof parsed.targetDan === 'string' && danOrder.includes(parsed.targetDan as Dan)
        ? (parsed.targetDan as Dan)
        : fallback.targetDan;
    const targetRating =
      typeof parsed.targetRating === 'number' && Number.isFinite(parsed.targetRating)
        ? Math.max(0, Math.min(3000, Math.round(parsed.targetRating)))
        : fallback.targetRating;
    const targetDate =
      typeof parsed.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.targetDate)
        ? parsed.targetDate
        : '';
    const monthlyGameGoal =
      typeof parsed.monthlyGameGoal === 'number' && Number.isFinite(parsed.monthlyGameGoal)
        ? Math.max(0, Math.min(9999, Math.round(parsed.monthlyGameGoal)))
        : 0;
    return { targetDan, targetRating, targetDate, monthlyGameGoal };
  } catch {
    return fallback;
  }
}

export function saveGoalSettings(goals: GoalSettings): void {
  try {
    localStorage.setItem(GOAL_STORAGE_KEY, JSON.stringify(goals));
  } catch {
    // ignore storage errors
  }
}

export function clearGoalSettings(): void {
  try {
    localStorage.removeItem(GOAL_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function calcStableDanByRoom(ranks: RankCounts, room: Room): number | null {
  return calcStableDanForRoomCounts(ranks[0], ranks[1], ranks[3], room);
}

export function calcStableDanFromProfile(room: Room, profile: MixedRateProfile): number | null {
  if (profile.mode === '東風') {
    const e = normalizeRates(profile.eastRates);
    return calcMixedStableDan({ room, eastRatio: 1, eastRates: e, southRates: e });
  }
  if (profile.mode === '東南') {
    const s = normalizeRates(profile.southRates);
    return calcMixedStableDan({ room, eastRatio: 0, eastRates: s, southRates: s });
  }
  return calcMixedStableDan({
    room,
    eastRatio: profile.eastRatio,
    eastRates: normalizeRates(profile.eastRates),
    southRates: normalizeRates(profile.southRates),
  });
}

export function summarizeRecordsForSim(
  records: GameRecord[],
  room: Room,
  ruleMode: SimRuleMode,
  basis: Exclude<SimBasis, 'custom'>,
  scope: SimScope
): SimStatsSummary {
  const scoped =
    scope === 'matched'
      ? ruleMode === '混合'
        ? records.filter((r) => r.room === room)
        : records.filter((r) => r.room === room && r.rule === ruleMode)
      : ruleMode === '混合'
      ? records
      : records.filter((r) => r.rule === ruleMode);

  let subset = scoped;
  if (basis === 'recent100') subset = scoped.slice(-100);
  else if (basis === 'recent300') subset = scoped.slice(-300);
  else if (basis === 'recent500') subset = scoped.slice(-500);

  const count = subset.length;
  if (count === 0) {
    return {
      count: 0,
      eastCount: 0,
      southCount: 0,
      eastRatio: ruleMode === '東風' ? 1 : ruleMode === '東南' ? 0 : 0.5,
      ranks: [0, 0, 0, 0],
      rates: [0.25, 0.25, 0.25, 0.25],
      eastRanks: [0, 0, 0, 0],
      southRanks: [0, 0, 0, 0],
      eastRates: [0.25, 0.25, 0.25, 0.25],
      southRates: [0.25, 0.25, 0.25, 0.25],
      avgRank: null,
      stableDanNum: null,
      eastStableDanNum: null,
      southStableDanNum: null,
      avgRDelta: null,
      totalRDelta: 0,
      hasRecords: false,
    };
  }

  const ranks: RankCounts = [0, 0, 0, 0];
  const eastRanks: RankCounts = [0, 0, 0, 0];
  const southRanks: RankCounts = [0, 0, 0, 0];
  const weightedAcc = { sdNum: 0, sdDen: 0 };
  let eastCount = 0;
  let southCount = 0;
  let rankSum = 0;
  let totalRDelta = 0;

  for (let i = 0; i < count; i++) {
    const r = subset[i];
    if (r.rank >= 1 && r.rank <= 4) {
      ranks[r.rank - 1] += 1;
      rankSum += r.rank;
      if (r.rule === '東風') {
        eastCount += 1;
        eastRanks[r.rank - 1] += 1;
      } else {
        southCount += 1;
        southRanks[r.rank - 1] += 1;
      }
      // 選択中の卓における東風(1.0倍)・東南(1.5倍)それぞれの重みで安定段位を加算
      accumulateWeightedStableDan(weightedAcc, room, r.rule, r.rank);
    }
    totalRDelta += r.ratingDelta ?? 0;
  }

  const roundedTotalR = Math.round(totalRDelta);
  const eastRates: RankRates =
    eastCount > 0
      ? [eastRanks[0] / eastCount, eastRanks[1] / eastCount, eastRanks[2] / eastCount, eastRanks[3] / eastCount]
      : [0.25, 0.25, 0.25, 0.25];
  const southRates: RankRates =
    southCount > 0
      ? [southRanks[0] / southCount, southRanks[1] / southCount, southRanks[2] / southCount, southRanks[3] / southCount]
      : [0.25, 0.25, 0.25, 0.25];

  return {
    count,
    eastCount,
    southCount,
    eastRatio: eastCount / count,
    ranks,
    rates: [ranks[0] / count, ranks[1] / count, ranks[2] / count, ranks[3] / count],
    eastRanks,
    southRanks,
    eastRates,
    southRates,
    avgRank: rankSum / count,
    stableDanNum: computeStableDan(weightedAcc.sdNum, weightedAcc.sdDen),
    eastStableDanNum: eastCount > 0 ? calcStableDanByRoom(eastRanks, room) : null,
    southStableDanNum: southCount > 0 ? calcStableDanByRoom(southRanks, room) : null,
    avgRDelta: roundedTotalR / count,
    totalRDelta: roundedTotalR,
    hasRecords: true,
  };
}

export function normalizeRates(rates: RankRates): RankRates {
  const clamped = rates.map((v) => (Number.isFinite(v) && v > 0 ? v : 0)) as RankRates;
  const sum = clamped[0] + clamped[1] + clamped[2] + clamped[3];
  if (sum <= 0) return [0.25, 0.25, 0.25, 0.25];
  return [clamped[0] / sum, clamped[1] / sum, clamped[2] / sum, clamped[3] / sum];
}
export function calcBoundaryInfo(dan: Dan, point: number, room: Room, rule: Rule): BoundaryInfo {
  const config = danConfig[dan];
  const initialPt = config.initial;
  const promotionPt = config.promotion;
  const nextDan = getNextDanSafe(dan);
  const prevDan = getPrevDanSafe(dan);
  const isMaxDan = dan === '10段';
  const isMinDan = dan === '4段';
  const clampedPt = Math.max(0, Math.min(promotionPt, point));
  const progressPct = Math.max(0, Math.min(100, (clampedPt / promotionPt) * 100));
  const pointsToPromote = Math.max(0, promotionPt - point);
  const safeBufferPt = isMinDan ? null : Math.max(0, point);
  // applyDanProgress は nextPoint < 0 で降段（0ptちょうどは降段しない）
  const pointsToDemote = isMinDan ? null : Math.max(0, point) + 1;

  const rankDeltas = getRankDeltas(room, rule, dan);
  let topToPromote: number | null = null;
  let secondToPromote: number | null = null;
  let lastToDemote: number | null = null;
  let survivableLasts: number | null = null;
  let isPromoteNextTop = false;
  let isPromoteNextSecond = false;
  let isDemoteNextLast = false;
  let previewTopPt: number | null = null;
  let previewLastPt: number | null = null;

  if (rankDeltas) {
    const [d1, d2, , d4] = rankDeltas;
    previewTopPt = Math.min(promotionPt, point + d1);
    previewLastPt = Math.max(0, point + d4);

    if (d1 > 0) {
      topToPromote = point >= promotionPt ? 0 : Math.ceil((promotionPt - point) / d1);
      isPromoteNextTop = point + d1 >= promotionPt && !(isMaxDan && point >= promotionPt);
    }
    if (d2 > 0) {
      secondToPromote = point >= promotionPt ? 0 : Math.ceil((promotionPt - point) / d2);
      isPromoteNextSecond = point + d2 >= promotionPt && !(isMaxDan && point >= promotionPt);
    }
    if (!isMinDan && d4 < 0) {
      const loss = Math.abs(d4);
      lastToDemote = Math.floor(Math.max(0, point) / loss) + 1;
      survivableLasts = Math.max(0, lastToDemote - 1);
      isDemoteNextLast = point + d4 < 0;
    }
  }

  return {
    dan,
    point,
    initialPt,
    promotionPt,
    nextDan,
    prevDan,
    isMaxDan,
    isMinDan,
    progressPct,
    pointsToPromote,
    pointsToDemote,
    safeBufferPt,
    rankDeltas,
    topToPromote,
    secondToPromote,
    lastToDemote,
    survivableLasts,
    isPromoteNextTop,
    isPromoteNextSecond,
    isDemoteNextLast,
    previewTopPt,
    previewLastPt,
  };
}

export function calcBreakeven(room: Room, rule: Rule, dan: Dan, rates: RankRates): BreakevenInfo | null {
  const deltas = getRankDeltas(room, rule, dan);
  if (!deltas) return null;
  const r = normalizeRates(rates);
  const evPt = r[0] * deltas[0] + r[1] * deltas[1] + r[2] * deltas[2] + r[3] * deltas[3];

  let maxLastRate: number | null = null;
  const nonLastSum = r[0] + r[1] + r[2];
  if (nonLastSum > 1e-9 && deltas[3] < 0) {
    const nonLastEv =
      (r[0] / nonLastSum) * deltas[0] +
      (r[1] / nonLastSum) * deltas[1] +
      (r[2] / nonLastSum) * deltas[2];
    if (nonLastEv <= 0) {
      maxLastRate = 0;
    } else {
      maxLastRate = Math.max(0, Math.min(1, nonLastEv / (nonLastEv - deltas[3])));
    }
  }

  let minTopRate: number | null = null;
  const nonTopSum = r[1] + r[2] + r[3];
  if (nonTopSum > 1e-9 && deltas[0] > 0) {
    const nonTopEv =
      (r[1] / nonTopSum) * deltas[1] +
      (r[2] / nonTopSum) * deltas[2] +
      (r[3] / nonTopSum) * deltas[3];
    if (nonTopEv >= 0) {
      minTopRate = 0;
    } else {
      const needed = -nonTopEv / (deltas[0] - nonTopEv);
      minTopRate = needed <= 1 ? Math.max(0, needed) : null;
    }
  }

  return {
    evPt,
    evPer100: evPt * 100,
    maxLastRate,
    minTopRate,
  };
}

/**
 * 東風・東南混合（または単一ルール）の期待Ptおよび EV=0 均衡ラインを厳密計算する
 */
export function calcMixedBreakeven(
  room: Room,
  dan: Dan,
  profile: MixedRateProfile
): BreakevenInfo | null {
  if (profile.mode === '東風') {
    return calcBreakeven(room, '東風', dan, profile.eastRates);
  }
  if (profile.mode === '東南') {
    return calcBreakeven(room, '東南', dan, profile.southRates);
  }

  const dE = getRankDeltas(room, '東風', dan);
  const dS = getRankDeltas(room, '東南', dan);
  if (!dE || !dS) return null;

  const pE = Math.max(0, Math.min(1, Number.isFinite(profile.eastRatio) ? profile.eastRatio : 0.5));
  const pS = 1 - pE;
  const e = normalizeRates(profile.eastRates);
  const s = normalizeRates(profile.southRates);

  const evEast = e[0] * dE[0] + e[1] * dE[1] + e[2] * dE[2] + e[3] * dE[3];
  const evSouth = s[0] * dS[0] + s[1] * dS[1] + s[2] * dS[2] + s[3] * dS[3];
  const evPt = pE * evEast + pS * evSouth;

  const effTop = pE * e[0] + pS * s[0];
  const effLast = pE * e[3] + pS * s[3];
  const nonLastSum = 1 - effLast;
  const nonTopSum = 1 - effTop;

  let maxLastRate: number | null = null;
  if (nonLastSum > 1e-9) {
    const nonLastTotal =
      pE * (e[0] * dE[0] + e[1] * dE[1] + e[2] * dE[2]) +
      pS * (s[0] * dS[0] + s[1] * dS[1] + s[2] * dS[2]);
    const nonLastEv = nonLastTotal / nonLastSum;
    const avgLastDelta =
      effLast > 1e-9 ? (pE * e[3] * dE[3] + pS * s[3] * dS[3]) / effLast : pE * dE[3] + pS * dS[3];
    if (avgLastDelta < 0) {
      maxLastRate = nonLastEv <= 0 ? 0 : Math.max(0, Math.min(1, nonLastEv / (nonLastEv - avgLastDelta)));
    }
  }

  let minTopRate: number | null = null;
  if (nonTopSum > 1e-9) {
    const nonTopTotal =
      pE * (e[1] * dE[1] + e[2] * dE[2] + e[3] * dE[3]) +
      pS * (s[1] * dS[1] + s[2] * dS[2] + s[3] * dS[3]);
    const nonTopEv = nonTopTotal / nonTopSum;
    const avgTopDelta =
      effTop > 1e-9 ? (pE * e[0] * dE[0] + pS * s[0] * dS[0]) / effTop : pE * dE[0] + pS * dS[0];
    if (avgTopDelta > 0) {
      if (nonTopEv >= 0) {
        minTopRate = 0;
      } else {
        const needed = -nonTopEv / (avgTopDelta - nonTopEv);
        minTopRate = needed <= 1 ? Math.max(0, needed) : null;
      }
    }
  }

  return {
    evPt,
    evPer100: evPt * 100,
    evEast,
    evSouth,
    maxLastRate,
    minTopRate,
  };
}

/**
 * 1段位内のポイント推移を厳密なマルコフ連鎖（状態分布の時間発展DP）で計算
 * - mixedProfile.mode === '混合' の場合は、東風4遷移＋東南4遷移の計最大8遷移で厳密計算
 * - 4段は 0pt 下限ストップ（降段なし）
 * - 10段は 4000pt 到達（天鳳位到達）を昇段吸収状態として扱う
 */
export function runDanDpSimulation(params: {
  dan: Dan;
  point: number;
  room: Room;
  rule: Rule;
  rates: RankRates;
  mixedProfile?: MixedRateProfile;
  maxGames?: number;
  chartMaxGames?: number;
}): DpSimulationResult | null {
  const { dan, point, room, rule, mixedProfile, maxGames = 1500, chartMaxGames = 500 } = params;
  const isMixed = mixedProfile?.mode === '混合';

  const rawTransitions: Array<{ delta: number; prob: number }> = [];
  if (isMixed && mixedProfile) {
    const dE = getRankDeltas(room, '東風', dan);
    const dS = getRankDeltas(room, '東南', dan);
    if (!dE || !dS) return null;
    const pE = Math.max(0, Math.min(1, Number.isFinite(mixedProfile.eastRatio) ? mixedProfile.eastRatio : 0.5));
    const pS = 1 - pE;
    const e = normalizeRates(mixedProfile.eastRates);
    const s = normalizeRates(mixedProfile.southRates);
    for (let i = 0; i < 4; i++) {
      if (pE * e[i] > 0) rawTransitions.push({ delta: dE[i], prob: pE * e[i] });
      if (pS * s[i] > 0) rawTransitions.push({ delta: dS[i], prob: pS * s[i] });
    }
  } else {
    const effectiveRule: Rule = mixedProfile && mixedProfile.mode !== '混合' ? mixedProfile.mode : rule;
    const deltas = getRankDeltas(room, effectiveRule, dan);
    if (!deltas) return null;
    const srcRates =
      mixedProfile && mixedProfile.mode === '東風'
        ? mixedProfile.eastRates
        : mixedProfile && mixedProfile.mode === '東南'
        ? mixedProfile.southRates
        : params.rates;
    const r = normalizeRates(srcRates);
    for (let i = 0; i < 4; i++) {
      if (r[i] > 0) rawTransitions.push({ delta: deltas[i], prob: r[i] });
    }
  }

  const promotionPt = danConfig[dan].promotion;
  const isMinDan = dan === '4段';

  if (point >= promotionPt) {
    const checkpoints = [50, 100, 200, 300, 500, 1000]
      .filter((g) => g <= maxGames)
      .map((games) => ({ games, promoteProb: 100, demoteProb: 0, stayProb: 0 }));
    const series: DpSeriesPoint[] = [{ game: 0, promoteProb: 100, demoteProb: 0, stayProb: 0 }];
    for (let g = 10; g <= chartMaxGames; g += 10) {
      series.push({ game: g, promoteProb: 100, demoteProb: 0, stayProb: 0 });
    }
    return {
      promoteProb: 1,
      demoteProb: 0,
      stayProb: 0,
      settledPromoteRatio: 1,
      expectedGamesAny: 0,
      expectedGamesIfPromote: 0,
      expectedGamesIfDemote: null,
      maxSimulatedGames: 0,
      series,
      checkpoints,
      converged: true,
    };
  }

  const allMultipleOf5 =
    Math.round(point) % 5 === 0 &&
    promotionPt % 5 === 0 &&
    rawTransitions.every((t) => t.delta % 5 === 0);
  const step = allMultipleOf5 ? 5 : 1;
  const numStates = Math.floor(promotionPt / step);
  const startPt = Math.max(0, Math.min(promotionPt - 1, Math.round(point)));
  const startIdx = Math.floor(startPt / step);

  // 同一シフト幅（例: 3位 0pt の東風・東南）を集約して高速化
  const shiftMap = new Map<number, number>();
  for (const t of rawTransitions) {
    const sh = Math.round(t.delta / step);
    shiftMap.set(sh, (shiftMap.get(sh) ?? 0) + t.prob);
  }
  const transitions = Array.from(shiftMap.entries()).map(([shift, prob]) => ({ shift, prob }));

  let cur = new Float64Array(numStates);
  let nxt = new Float64Array(numStates);
  cur[startIdx] = 1.0;

  let activeMin = startIdx;
  let activeMax = startIdx;

  let promoProb = 0;
  let demoProb = 0;
  let expectedPromoteSum = 0;
  let expectedDemoteSum = 0;
  let expectedAnySum = 0;

  const checkpointTargets = [50, 100, 200, 300, 500, 1000].filter((g) => g <= maxGames);
  const checkpointMap = new Map<number, DpCheckpoint>();
  const series: DpSeriesPoint[] = [{ game: 0, promoteProb: 0, demoteProb: 0, stayProb: 100 }];

  const effectiveMaxGames = step === 5 ? maxGames : Math.min(maxGames, 800);
  let lastSimulatedGame = 0;
  let converged = false;

  for (let g = 1; g <= effectiveMaxGames; g++) {
    let nextActiveMin = numStates;
    let nextActiveMax = -1;
    let newPromo = 0;
    let newDemo = 0;

    nxt.fill(0);

    for (let idx = activeMin; idx <= activeMax; idx++) {
      const p = cur[idx];
      if (p < 1e-13) continue;

      for (let t = 0; t < transitions.length; t++) {
        const dest = idx + transitions[t].shift;
        const mass = p * transitions[t].prob;
        if (dest >= numStates) {
          newPromo += mass;
        } else if (dest < 0) {
          if (isMinDan) {
            nxt[0] += mass;
            if (0 < nextActiveMin) nextActiveMin = 0;
            if (0 > nextActiveMax) nextActiveMax = 0;
          } else {
            newDemo += mass;
          }
        } else {
          nxt[dest] += mass;
          if (dest < nextActiveMin) nextActiveMin = dest;
          if (dest > nextActiveMax) nextActiveMax = dest;
        }
      }
    }

    promoProb += newPromo;
    demoProb += newDemo;
    expectedPromoteSum += g * newPromo;
    expectedDemoteSum += g * newDemo;
    expectedAnySum += g * (newPromo + newDemo);

    const stayProb = Math.max(0, 1 - promoProb - demoProb);
    lastSimulatedGame = g;

    if (checkpointTargets.includes(g)) {
      checkpointMap.set(g, {
        games: g,
        promoteProb: Math.round(promoProb * 1000) / 10,
        demoteProb: Math.round(demoProb * 1000) / 10,
        stayProb: Math.round(stayProb * 1000) / 10,
      });
    }

    if (g <= chartMaxGames && (g % 10 === 0 || g === chartMaxGames)) {
      series.push({
        game: g,
        promoteProb: Math.round(promoProb * 1000) / 10,
        demoteProb: Math.round(demoProb * 1000) / 10,
        stayProb: Math.round(stayProb * 1000) / 10,
      });
    }

    const tmp = cur;
    cur = nxt;
    nxt = tmp;

    if (nextActiveMax < nextActiveMin || stayProb < 0.0005) {
      converged = true;
      for (const cg of checkpointTargets) {
        if (!checkpointMap.has(cg)) {
          checkpointMap.set(cg, {
            games: cg,
            promoteProb: Math.round(promoProb * 1000) / 10,
            demoteProb: Math.round(demoProb * 1000) / 10,
            stayProb: Math.round(stayProb * 1000) / 10,
          });
        }
      }
      for (let sg = g + (10 - (g % 10)); sg <= chartMaxGames; sg += 10) {
        if (sg > g) {
          series.push({
            game: sg,
            promoteProb: Math.round(promoProb * 1000) / 10,
            demoteProb: Math.round(demoProb * 1000) / 10,
            stayProb: Math.round(stayProb * 1000) / 10,
          });
        }
      }
      break;
    }

    activeMin = nextActiveMin;
    activeMax = nextActiveMax;
  }

  const finalStay = Math.max(0, 1 - promoProb - demoProb);
  const settledSum = promoProb + demoProb;
  const settledPromoteRatio = settledSum >= 0.01 ? promoProb / settledSum : null;

  const checkpoints = checkpointTargets
    .map((g) => checkpointMap.get(g))
    .filter((c): c is DpCheckpoint => Boolean(c));

  return {
    promoteProb: promoProb,
    demoteProb: demoProb,
    stayProb: finalStay,
    settledPromoteRatio,
    expectedGamesAny: settledSum >= 0.05 ? expectedAnySum / settledSum : null,
    expectedGamesIfPromote: promoProb >= 0.01 ? expectedPromoteSum / promoProb : null,
    expectedGamesIfDemote: demoProb >= 0.01 ? expectedDemoteSum / demoProb : null,
    maxSimulatedGames: lastSimulatedGame,
    series,
    checkpoints,
    converged,
  };
}

export function buildRoadmap(params: {
  currentDan: Dan;
  currentPoint: number;
  targetDan: Dan;
  room: Room;
  rule: Rule;
  rates: RankRates;
  mixedProfile?: MixedRateProfile;
}): RoadmapSummary {
  const { currentDan, currentPoint, targetDan, room, rule, mixedProfile } = params;
  const rates = normalizeRates(params.rates);
  const isMixed = mixedProfile?.mode === '混合';
  const currentIdx = danOrder.indexOf(currentDan);
  const targetIdx = danOrder.indexOf(targetDan);

  const rows: RoadmapRow[] = [];
  let totalEstimatedGames = 0;
  let hasBlocker = false;
  let blockingDan: Dan | null = null;
  const alreadyReachedTarget = targetIdx <= currentIdx;

  for (let i = 0; i < danOrder.length; i++) {
    const dan = danOrder[i];
    const eastDeltas = getRankDeltas(room, '東風', dan);
    const southDeltas = getRankDeltas(room, '東南', dan);
    const effectiveRule: Rule = mixedProfile && mixedProfile.mode !== '混合' ? mixedProfile.mode : rule;
    const rankDeltas = effectiveRule === '東風' ? eastDeltas : southDeltas;
    if (!rankDeltas) continue;

    const be =
      isMixed && mixedProfile
        ? calcMixedBreakeven(room, dan, mixedProfile)
        : calcBreakeven(room, effectiveRule, dan, rates);
    if (!be) continue;

    const cfg = danConfig[dan];
    const isCurrent = i === currentIdx;
    const isTarget = i === targetIdx;
    const isAboveCurrent = i > currentIdx;
    const isWithinGoal = !alreadyReachedTarget && i >= currentIdx && i < targetIdx;

    const requiredPt = isCurrent
      ? Math.max(0, cfg.promotion - currentPoint)
      : cfg.promotion - cfg.initial;
    const estimatedGames = be.evPt > 0 ? requiredPt / be.evPt : null;

    if (isWithinGoal) {
      if (estimatedGames !== null) {
        totalEstimatedGames += estimatedGames;
      } else {
        hasBlocker = true;
        if (!blockingDan) blockingDan = dan;
      }
    }

    rows.push({
      dan,
      isCurrent,
      isTarget,
      isAboveCurrent,
      isWithinGoal,
      initialPt: cfg.initial,
      promotionPt: cfg.promotion,
      rankDeltas,
      ...(isMixed && eastDeltas && southDeltas ? { eastDeltas, southDeltas } : {}),
      evPt: be.evPt,
      maxLastRate: be.maxLastRate,
      minTopRate: be.minTopRate,
      requiredPt,
      estimatedGames,
    });
  }

  return {
    rows,
    totalEstimatedGamesToTarget:
      alreadyReachedTarget || hasBlocker ? null : Math.round(totalEstimatedGames),
    blockingDan,
    alreadyReachedTarget,
  };
}

function applySequence(
  startDan: Dan,
  startPoint: number,
  room: Room,
  rule: Rule,
  ranks: Rank[]
): { dan: Dan; point: number; promotions: number; demotions: number } {
  let dan = startDan;
  let point = startPoint;
  let promotions = 0;
  let demotions = 0;

  for (const rank of ranks) {
    const table = getRankDeltas(room, rule, dan);
    if (!table) break;
    const delta = table[rank - 1];
    const next = applyDanProgress(dan, point, delta);
    const prevIdx = danOrder.indexOf(dan);
    const nextIdx = danOrder.indexOf(next.dan);
    if (nextIdx > prevIdx) promotions += 1;
    else if (nextIdx < prevIdx) demotions += 1;
    dan = next.dan;
    point = next.point;
  }

  return { dan, point, promotions, demotions };
}

export function simulateScenario(params: {
  dan: Dan;
  point: number;
  room: Room;
  rule: Rule;
  counts: RankCounts;
}): ScenarioResult | null {
  const { dan, point, room, rule, counts } = params;
  const deltas = getRankDeltas(room, rule, dan);
  if (!deltas) return null;

  const totalGames = counts[0] + counts[1] + counts[2] + counts[3];
  const totalDelta =
    counts[0] * deltas[0] +
    counts[1] * deltas[1] +
    counts[2] * deltas[2] +
    counts[3] * deltas[3];
  const rawFinalPt = point + totalDelta;
  const promoPt = danConfig[dan].promotion;

  const bestRanks: Rank[] = [];
  const worstRanks: Rank[] = [];
  for (let r = 1 as Rank; r <= 4; r = (r + 1) as Rank) {
    for (let k = 0; k < counts[r - 1]; k++) bestRanks.push(r);
  }
  for (let r = 4 as Rank; r >= 1; r = (r - 1) as Rank) {
    for (let k = 0; k < counts[r - 1]; k++) worstRanks.push(r);
  }

  return {
    totalGames,
    totalDelta,
    rawFinalPt,
    bestOrder: applySequence(dan, point, room, rule, bestRanks),
    worstOrder: applySequence(dan, point, room, rule, worstRanks),
    isRawPromote: rawFinalPt >= promoPt,
    isRawDemote: dan !== '4段' && rawFinalPt < 0,
  };
}
