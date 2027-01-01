import { Dan, GameRecord, Rank, Room, Rule } from '../types';
import { applyDanProgress, calculateDanPoint } from './calculator';
import { normalizeDateKey } from './importDedupe';

export const KANJI_DAN_MAP: Record<string, Dan> = {
  '四段': '4段',
  '五段': '5段',
  '六段': '6段',
  '七段': '7段',
  '八段': '8段',
  '九段': '9段',
  '十段': '10段',
  '4段': '4段',
  '5段': '5段',
  '6段': '6段',
  '7段': '7段',
  '8段': '8段',
  '9段': '9段',
  '10段': '10段',
};

export function resolveKanjiDan(raw: unknown): Dan | null {
  if (typeof raw !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(KANJI_DAN_MAP, raw)
    ? KANJI_DAN_MAP[raw]
    : null;
}

export const NODOCCHI_LOG_REGEX =
  /^(\d)位\s+(?:\d+分\s+)?(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+([三四]?)([般上特鳳])([東南])[^\s]*\s+([一二三四五六七八九十\d]+段)(\d+)pt(?:([+-]?\d+)pt)?\s+(?:R(\d+)\s+)?/;

export type RatingSource = 'actual' | 'estimated_from_before' | 'estimated_running';

export interface ParsedNodocchiRow {
  index: number;
  dateKey: string;
  dateIso: string;
  rank: Rank;
  room: Room;
  rule: Rule;
  startDan: Dan;
  startPoint: number;
  ratingBefore?: number;
  ratingAfter: number;
  ratingSource: RatingSource;
}

export interface NodocchiParseSummary {
  rows: ParsedNodocchiRow[];
  skippedSanma: number;
  skippedUnsupportedRoom: number;
  skippedMalformed: number;
}

interface RawTextGame {
  dateKey: string;
  rank: Rank;
  room: Room;
  rule: Rule;
  startDan: Dan;
  startPoint: number;
  ratingBefore?: number;
  index: number;
}

const MAX_PLAUSIBLE_SINGLE_GAME_R_DELTA = 45;

function isPlausibleNextRating(before: number | undefined, nextBefore: number): boolean {
  if (!Number.isFinite(nextBefore) || nextBefore < 0 || nextBefore > 3000) return false;
  if (before === undefined) return true;
  return Math.abs(nextBefore - before) <= MAX_PLAUSIBLE_SINGLE_GAME_R_DELTA;
}

/**
 * のどっち貼り付けテキストを解析し、4麻（特上卓・鳳凰卓）のみ抽出して時系列昇順に整列する。
 * - 三麻（三鳳・三特・三上・三般）は明示的に除外する
 * - 連続した次局の開始段位/Ptが一致する場合、次局の ratingBefore を実測の対局後Rとして採用する
 */
export function parseNodocchiText(
  logText: string,
  options: {
    latestRating: number;
    ratingDeltas: Record<Rank, number>;
    existingRecords?: GameRecord[];
  }
): NodocchiParseSummary {
  const { latestRating, ratingDeltas, existingRecords = [] } = options;

  const singleLineText = logText
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const preparedText = singleLineText.replace(/(\d+位)/g, '\n$1');
  const rawBlocks = preparedText.split('\n');

  const extracted: RawTextGame[] = [];
  let skippedSanma = 0;
  let skippedUnsupportedRoom = 0;
  let skippedMalformed = 0;

  rawBlocks.forEach((block, index) => {
    const trimmedBlock = block.trim();
    if (!trimmedBlock || !/^\d+位/.test(trimmedBlock)) return;

    const match = trimmedBlock.match(NODOCCHI_LOG_REGEX);
    if (!match) {
      skippedMalformed += 1;
      return;
    }

    const rankNum = Number(match[1]);
    const dateRaw = match[2];
    const playerCountChar = match[3]; // '三' | '四' | ''
    const roomChar = match[4];
    const ruleChar = match[5];
    const danRaw = match[6];
    const startPointRaw = match[7];
    const ratingBeforeRaw = match[9];

    // 三人麻雀は明確に除外
    if (playerCountChar === '三') {
      skippedSanma += 1;
      return;
    }

    if (!(rankNum >= 1 && rankNum <= 4)) {
      skippedMalformed += 1;
      return;
    }

    let room: Room | null = null;
    if (roomChar === '特') room = '特上卓';
    else if (roomChar === '鳳') room = '鳳凰卓';
    if (!room) {
      skippedUnsupportedRoom += 1;
      return;
    }

    const startDan = resolveKanjiDan(danRaw);
    if (!startDan) {
      skippedUnsupportedRoom += 1;
      return;
    }

    const rule: Rule = ruleChar === '東' ? '東風' : '東南';
    const startPoint = Number(startPointRaw);
    if (!Number.isFinite(startPoint)) {
      skippedMalformed += 1;
      return;
    }

    const ratingBefore =
      ratingBeforeRaw !== undefined && Number.isFinite(Number(ratingBeforeRaw))
        ? Math.max(0, Math.min(3000, Math.round(Number(ratingBeforeRaw))))
        : undefined;

    const dateKey = normalizeDateKey(dateRaw);

    extracted.push({
      dateKey,
      rank: rankNum as Rank,
      room,
      rule,
      startDan,
      startPoint,
      ratingBefore,
      index,
    });
  });

  // のどっちは降順でコピーされることが多いため、時系列昇順に揃える
  extracted.sort((a, b) => {
    const cmp = a.dateKey.localeCompare(b.dateKey);
    if (cmp !== 0) return cmp;
    return a.index - b.index;
  });

  // 既存DB側も日時昇順で参照できるよう整列
  const sortedExisting = existingRecords
    .map((r) => ({ record: r, dateKey: normalizeDateKey(r.date) }))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const rows: ParsedNodocchiRow[] = [];
  let runningRating = Math.round(latestRating);

  for (let i = 0; i < extracted.length; i++) {
    const item = extracted[i];
    const deltaPt = calculateDanPoint(item.room, item.rule, item.startDan, item.rank);
    const expectedNext = applyDanProgress(item.startDan, item.startPoint, deltaPt);

    let actualNextRating: number | null = null;

    // ① 同バッチの直後対局から実測「対局後R」を補完（段位・Pt連続性＋妥当R幅を検証）
    const nextInBatch = i + 1 < extracted.length ? extracted[i + 1] : null;
    if (
      nextInBatch &&
      nextInBatch.ratingBefore !== undefined &&
      nextInBatch.startDan === expectedNext.dan &&
      nextInBatch.startPoint === expectedNext.point &&
      isPlausibleNextRating(item.ratingBefore, nextInBatch.ratingBefore)
    ) {
      actualNextRating = Math.round(nextInBatch.ratingBefore);
    }

    // ② 同バッチから取れない場合、既存DBの直後対局（item.dateKeyより後）から実測Rを補完
    if (actualNextRating === null && sortedExisting.length > 0) {
      for (let j = 0; j < sortedExisting.length; j++) {
        const ex = sortedExisting[j];
        if (ex.dateKey <= item.dateKey) continue;
        const r = ex.record;
        if (
          r.ratingBefore !== undefined &&
          Number.isFinite(r.ratingBefore) &&
          r.startPoint !== undefined &&
          Number.isFinite(r.startPoint) &&
          r.startDan === expectedNext.dan &&
          r.startPoint === expectedNext.point &&
          isPlausibleNextRating(item.ratingBefore, r.ratingBefore)
        ) {
          actualNextRating = Math.round(r.ratingBefore);
        }
        // 直後の1戦目のみチェック（飛び越えた先との誤一致を避ける）
        break;
      }
    }

    let ratingAfter: number;
    let ratingSource: RatingSource;

    if (actualNextRating !== null) {
      ratingAfter = actualNextRating;
      ratingSource = 'actual';
    } else {
      const deltaR = Math.round(ratingDeltas[item.rank] ?? 0);
      if (item.ratingBefore !== undefined) {
        ratingAfter = Math.max(0, Math.min(3000, Math.round(item.ratingBefore + deltaR)));
        ratingSource = 'estimated_from_before';
      } else {
        ratingAfter = Math.max(0, Math.min(3000, Math.round(runningRating + deltaR)));
        ratingSource = 'estimated_running';
      }
    }

    runningRating = ratingAfter;

    rows.push({
      index: item.index,
      dateKey: item.dateKey,
      dateIso: item.dateKey.replace(' ', 'T'),
      rank: item.rank,
      room: item.room,
      rule: item.rule,
      startDan: item.startDan,
      startPoint: item.startPoint,
      ratingBefore: item.ratingBefore,
      ratingAfter,
      ratingSource,
    });
  }

  return {
    rows,
    skippedSanma,
    skippedUnsupportedRoom,
    skippedMalformed,
  };
}