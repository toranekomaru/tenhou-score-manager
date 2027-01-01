import { Dan, Rank, Room, Rule, GameRecord } from '../types';

export const rankPointTable: Record<Room, Record<Rule, Record<string, number[]>>> = {
  特上卓: {
    東風: {
      "4段": [50, 20, 0, -60],
      "5段": [50, 20, 0, -70],
      "6段": [50, 20, 0, -80],
      "7段": [50, 20, 0, -90],
      "8段": [50, 20, 0, -100],
      "9段": [50, 20, 0, -110],
      "10段": [50, 20, 0, -120],
    },
    東南: {
      "4段": [75, 30, 0, -90],
      "5段": [75, 30, 0, -105],
      "6段": [75, 30, 0, -120],
      "7段": [75, 30, 0, -135],
      "8段": [75, 30, 0, -150],
      "9段": [75, 30, 0, -165],
      "10段": [75, 30, 0, -180],
    },
  },
  鳳凰卓: {
    東風: {
      "7段": [60, 30, 0, -90],
      "8段": [60, 30, 0, -100],
      "9段": [60, 30, 0, -110],
      "10段": [60, 30, 0, -120],
    },
    東南: {
      "7段": [90, 45, 0, -135],
      "8段": [90, 45, 0, -150],
      "9段": [90, 45, 0, -165],
      "10段": [90, 45, 0, -180],
    },
  },
};

export const danConfig: Record<string, { initial: number; promotion: number }> = {
  "4段": { initial: 800, promotion: 1600 },
  "5段": { initial: 1000, promotion: 2000 },
  "6段": { initial: 1200, promotion: 2400 },
  "7段": { initial: 1400, promotion: 2800 },
  "8段": { initial: 1600, promotion: 3200 },
  "9段": { initial: 1800, promotion: 3600 },
  "10段": { initial: 2000, promotion: 4000 },
};

export const danOrder: Dan[] = ["4段","5段","6段","7段","8段","9段","10段"];

/**
 * 指定した段位で参加可能な卓かどうかを判定する（鳳凰卓は7段以上のみ参加可能）
 */
export function isValidRoomForDan(room: Room, dan: Dan): boolean {
  return Boolean(rankPointTable[room]?.['東南']?.[dan]);
}

/**
 * 指定した段位で選択できない卓（例: 6段以下の鳳凰卓）を参加可能な卓へ補正する
 */
export function resolveRoomForDan(room: Room, dan: Dan): Room {
  return isValidRoomForDan(room, dan) ? room : '特上卓';
}

/**
 * 対局レコードを日時昇順・同一日時は id 昇順で安定ソートする
 */
export function sortRecordsChronologically(records: GameRecord[]): GameRecord[] {
  return [...records].sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    const idA = a.id ?? Number.MAX_SAFE_INTEGER;
    const idB = b.id ?? Number.MAX_SAFE_INTEGER;
    return idA - idB;
  });
}

export interface StableDanAccumulator {
  sdNum: number;
  sdDen: number;
}

export function computeStableDan(sdNum: number, sdDen: number): number | null {
  return sdDen > 0 ? sdNum / sdDen : null;
}

export function formatStableDan(sdNum: number, sdDen: number): string {
  const val = computeStableDan(sdNum, sdDen);
  return val !== null ? val.toFixed(2) : '-';
}

export function calcStableDanForRoomCounts(
  r1: number,
  r2: number,
  r4: number,
  room: Room
): number | null {
  if (r4 <= 0) return null;
  const num = room === '鳳凰卓' ? 6 * r1 + 3 * r2 - 2 * r4 : 5 * r1 + 2 * r2 - 2 * r4;
  return num / r4;
}

/**
 * 東風(重み2 = 1.0倍)・東南(重み3 = 1.5倍)および卓(鳳凰/特上)の配点差を考慮した安定段位加算。
 * 期待Pt収支がちょうど0になる厳密な安定段位 D = sdNum / sdDen を算出する。
 */
export function accumulateWeightedStableDan(
  acc: StableDanAccumulator,
  room: Room,
  rule: Rule,
  rank: Rank
): void {
  const weight = rule === '東南' ? 3 : 2;
  if (rank === 1) acc.sdNum += (room === '鳳凰卓' ? 6 : 5) * weight;
  else if (rank === 2) acc.sdNum += (room === '鳳凰卓' ? 3 : 2) * weight;
  else if (rank === 4) {
    acc.sdNum -= 2 * weight;
    acc.sdDen += weight;
  }
}

/**
 * 東風・東南の打数比率とそれぞれの着順率から、期待Pt=0となる厳密な混合安定段位を算出する。
 */
export function calcMixedStableDan(params: {
  room: Room;
  eastRatio: number;
  eastRates: [number, number, number, number];
  southRates: [number, number, number, number];
}): number | null {
  const { room, eastRates, southRates } = params;
  const pE = Math.max(0, Math.min(1, Number.isFinite(params.eastRatio) ? params.eastRatio : 0));
  const pS = 1 - pE;
  const topCoef = room === '鳳凰卓' ? 6 : 5;
  const secCoef = room === '鳳凰卓' ? 3 : 2;

  const eastWeight = pE * 2;
  const southWeight = pS * 3;
  const den = eastWeight * eastRates[3] + southWeight * southRates[3];
  if (den <= 1e-9) return null;

  const num =
    eastWeight * (topCoef * eastRates[0] + secCoef * eastRates[1] - 2 * eastRates[3]) +
    southWeight * (topCoef * southRates[0] + secCoef * southRates[1] - 2 * southRates[3]);
  return num / den;
}

export function calculateDanPoint(room: Room, rule: Rule, dan: Dan, rank: Rank): number {
  const table = rankPointTable[room]?.[rule]?.[dan];
  if (!table) return 0;
  return table[rank - 1] ?? 0;
}

export function getNextDan(dan: Dan): Dan | null {
  const idx = danOrder.indexOf(dan);
  if (idx >= 0 && idx < danOrder.length - 1) {
    return danOrder[idx + 1];
  }
  return null;
}

export function getPrevDan(dan: Dan): Dan | null {
  const idx = danOrder.indexOf(dan);
  if (idx > 0) {
    return danOrder[idx - 1];
  }
  return null;
}

export function applyDanProgress(currentDan: Dan, currentPoint: number, delta: number): { dan: Dan; point: number } {
  const nextPoint = currentPoint + delta;
  const config = danConfig[currentDan];

  // 昇段
  if (nextPoint >= config.promotion) {
    const nextDan = getNextDan(currentDan);
    if (nextDan) {
      return { dan: nextDan, point: danConfig[nextDan].initial };
    }
    // 10段カンスト
    return { dan: currentDan, point: config.promotion };
  }

  // 降段
  if (nextPoint < 0) {
    const prevDan = getPrevDan(currentDan);
    if (prevDan) {
      return { dan: prevDan, point: danConfig[prevDan].initial };
    }
    // 4段0ptストップ
    return { dan: currentDan, point: 0 };
  }

  return { dan: currentDan, point: nextPoint };
}

export function calculateHistory(records: GameRecord[], initialDan: Dan, initialPoint: number, initialRating: number = 1500): GameRecord[] {
  let currentDan = initialDan;
  let currentPoint = initialPoint;

  return records.map((record, index) => {
    // ログ貼り付け由来（startPoint保持）の場合は初期設定や前局繰越を無視し、ログ自体の段位・Ptを起点とする
    const hasLogStartPoint = record.startPoint !== undefined && Number.isFinite(record.startPoint);
    const baseDan: Dan = hasLogStartPoint ? record.startDan : currentDan;
    const basePoint: number = hasLogStartPoint ? (record.startPoint as number) : currentPoint;

    // 選択段位でptテーブルが未定義の場合（例: 鳳凰卓に4〜6段で参加）、record.startDanをフォールバック
    const effectiveDan: Dan = (rankPointTable[record.room]?.[record.rule]?.[baseDan] ? baseDan : record.startDan) ?? baseDan;
    const delta = calculateDanPoint(record.room, record.rule, effectiveDan, record.rank);
    const result = applyDanProgress(effectiveDan, basePoint, delta);

    // 対局前R: ログ由来のratingBeforeがあれば2戦目以降も含めて優先し、未保持の手入力行は前局Rまたは初期設定から連続させる
    const currentRating = Math.round(record.rating);
    const hasLogRatingBefore =
      record.ratingBefore !== undefined && Number.isFinite(record.ratingBefore);
    const prevRating = Math.round(
      hasLogRatingBefore
        ? (record.ratingBefore as number)
        : index > 0
        ? records[index - 1].rating
        : initialRating
    );
    const ratingDelta = currentRating - prevRating;

    const mappedRecord = {
      ...record,
      gameIndex: index + 1,
      startDan: effectiveDan,
      ...(hasLogStartPoint ? { startPoint: basePoint } : {}),
      delta,
      danAfter: result.dan,
      pointAfter: result.point,
      ratingAfter: currentRating,
      ratingDelta,
    };

    currentDan = result.dan;
    currentPoint = result.point;

    return mappedRecord;
  });
}
