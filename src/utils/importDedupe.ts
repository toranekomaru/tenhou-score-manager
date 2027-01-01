import { Dan, GameRecord, Rank, Room, Rule } from '../types';

const SKIPPED_STORAGE_KEY = 'tenhou_import_skipped_keys_v1';
const MAX_SKIPPED_KEYS = 5000;
const MAX_FUZZY_RATING_DIFF = 35;

export const DEFAULT_FUZZY_MINUTES = 25;

export type DuplicateStatus = 'new' | 'fuzzy' | 'exact' | 'skipped';

export interface CandidateMatchInfo {
  existingDate: string;
  diffMinutes: number; // existing - candidate (正: 既存の方が後)
  existingRank: Rank;
  existingRoom: Room;
  existingRule: Rule;
  existingRating: number;
  existingGameIndex?: number;
}

const VALID_RECORD_DATE_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;

export function isValidRecordDate(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 40) return false;
  const m = VALID_RECORD_DATE_REGEX.exec(trimmed);
  if (!m) return false;

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return false;
  }
  if (m[4] !== undefined && m[5] !== undefined) {
    const hour = Number(m[4]);
    const minute = Number(m[5]);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return false;
  }
  if (m[6] !== undefined) {
    const second = Number(m[6]);
    if (second < 0 || second > 59) return false;
  }
  return true;
}

export function normalizeDateKey(raw: string): string {
  const normalized = raw.trim().replace(' ', 'T');
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(normalized);
  if (match) return match[1].replace('T', ' ');
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw.trim();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export function parseLocalTimestamp(raw: string): number | null {
  const key = normalizeDateKey(raw);
  const m = /^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/.exec(key);
  if (m) {
    return new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4]),
      Number(m[5])
    ).getTime();
  }
  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d.getTime();
}

export function makeSkipKey(item: {
  logId?: string;
  date: string;
  room: Room;
  rule: Rule;
  rank: Rank;
}): string {
  if (item.logId && item.logId.trim() !== '') {
    return `log:${item.logId.trim()}`;
  }
  return `game:${normalizeDateKey(item.date)}|${item.room}|${item.rule}|${item.rank}`;
}

export function loadSkippedKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(SKIPPED_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((v): v is string => typeof v === 'string'));
  } catch {
    return new Set();
  }
}

export function addSkippedKeys(keys: string[]): Set<string> {
  const current = Array.from(loadSkippedKeys());
  const set = new Set(current);
  for (const k of keys) {
    if (k && !set.has(k)) {
      current.push(k);
      set.add(k);
    }
  }
  const trimmed =
    current.length > MAX_SKIPPED_KEYS
      ? current.slice(current.length - MAX_SKIPPED_KEYS)
      : current;
  try {
    localStorage.setItem(SKIPPED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota errors
  }
  return new Set(trimmed);
}

export function removeSkippedKey(key: string): Set<string> {
  const current = Array.from(loadSkippedKeys()).filter((k) => k !== key);
  try {
    if (current.length === 0) {
      localStorage.removeItem(SKIPPED_STORAGE_KEY);
    } else {
      localStorage.setItem(SKIPPED_STORAGE_KEY, JSON.stringify(current));
    }
  } catch {
    // ignore
  }
  return new Set(current);
}

export function clearSkippedKeys(): void {
  try {
    localStorage.removeItem(SKIPPED_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function formatSkipKeyLabel(key: string): string {
  if (key.startsWith('log:')) {
    return `牌譜ID: ${key.slice(4)}`;
  }
  if (key.startsWith('game:')) {
    const parts = key.slice(5).split('|');
    if (parts.length === 4) {
      return `${parts[0]} / ${parts[1]}・${parts[2]} / ${parts[3]}位`;
    }
  }
  return key;
}

export interface ExistingIndex {
  logIds: Set<string>;
  dateKeys: Set<string>;
  items: Array<{
    record: GameRecord;
    dateKey: string;
    ts: number | null;
  }>;
}

export function buildExistingIndex(records: GameRecord[]): ExistingIndex {
  const logIds = new Set<string>();
  const dateKeys = new Set<string>();
  const items: ExistingIndex['items'] = [];

  for (const r of records) {
    if (r.logId) logIds.add(r.logId);
    const dk = normalizeDateKey(r.date);
    dateKeys.add(dk);
    items.push({ record: r, dateKey: dk, ts: parseLocalTimestamp(r.date) });
  }

  return { logIds, dateKeys, items };
}

export function classifyDuplicate(
  candidate: {
    logId?: string;
    date: string;
    room: Room;
    rule: Rule;
    rank: Rank;
    startDan?: Dan;
    startPoint?: number;
    rating?: number;
    ratingIsEstimated?: boolean;
  },
  existing: ExistingIndex,
  skippedKeys: Set<string>,
  seenBatchLogIds: Set<string>,
  seenBatchDates: Set<string>,
  fuzzyWindowMinutes: number,
  usedFuzzyIndices?: Set<number>
): { status: DuplicateStatus; match: CandidateMatchInfo | null } {
  const skipKey = makeSkipKey(candidate);
  const dateKey = normalizeDateKey(candidate.date);

  // 1. 過去にスキップ記録済み
  if (skippedKeys.has(skipKey)) {
    return { status: 'skipped', match: null };
  }

  // 2. 同一バッチ内の重複
  if ((candidate.logId && seenBatchLogIds.has(candidate.logId)) || seenBatchDates.has(dateKey)) {
    return { status: 'exact', match: null };
  }

  // 3. DBとの完全一致（logId一致 or 分単位日時一致）
  if (candidate.logId && existing.logIds.has(candidate.logId)) {
    const found = existing.items.find((it) => it.record.logId === candidate.logId);
    return {
      status: 'exact',
      match: found
        ? {
            existingDate: found.dateKey,
            diffMinutes: 0,
            existingRank: found.record.rank,
            existingRoom: found.record.room,
            existingRule: found.record.rule,
            existingRating: found.record.rating,
            existingGameIndex: found.record.gameIndex,
          }
        : null,
    };
  }

  if (existing.dateKeys.has(dateKey)) {
    const found = existing.items.find((it) => it.dateKey === dateKey);
    return {
      status: 'exact',
      match: found
        ? {
            existingDate: found.dateKey,
            diffMinutes: 0,
            existingRank: found.record.rank,
            existingRoom: found.record.room,
            existingRule: found.record.rule,
            existingRating: found.record.rating,
            existingGameIndex: found.record.gameIndex,
          }
        : null,
    };
  }

  // 4. 手入力の日時ズレを考慮したファジー一致（同卓・同ルール・同順位 かつ ±N分以内）
  //    誤爆防止のため、明確に別対局と分かる要素（別logId・異なる開始Pt・大きく離れた実測R・既消費レコード）は除外
  if (fuzzyWindowMinutes > 0) {
    const candTs = parseLocalTimestamp(candidate.date);
    if (candTs !== null) {
      let bestMatch: CandidateMatchInfo | null = null;
      let bestAbsDiff = Infinity;
      let bestIdx = -1;

      for (let idx = 0; idx < existing.items.length; idx++) {
        if (usedFuzzyIndices?.has(idx)) continue;

        const it = existing.items[idx];
        if (it.ts === null) continue;
        if (
          it.record.room !== candidate.room ||
          it.record.rule !== candidate.rule ||
          it.record.rank !== candidate.rank
        ) {
          continue;
        }

        // 両方に別々の公式logIdがあるなら確実に別対局
        if (candidate.logId && it.record.logId && candidate.logId !== it.record.logId) {
          continue;
        }

        // 両方に開始Ptがある（のどっちログ同士など）のに段位または開始Ptが異なるなら確実に別対局
        if (
          candidate.startPoint !== undefined &&
          it.record.startPoint !== undefined &&
          (it.record.startPoint !== candidate.startPoint ||
            (candidate.startDan && it.record.startDan !== candidate.startDan))
        ) {
          continue;
        }

        // 候補が実測Rを持つ場合、既存レコードと大きく乖離していれば別対局
        if (
          candidate.rating !== undefined &&
          !candidate.ratingIsEstimated &&
          Number.isFinite(it.record.rating) &&
          Math.abs(Math.round(it.record.rating) - Math.round(candidate.rating)) >
            MAX_FUZZY_RATING_DIFF
        ) {
          continue;
        }

        const diffMin = Math.round((it.ts - candTs) / 60000);
        const absDiff = Math.abs(diffMin);
        if (absDiff <= fuzzyWindowMinutes && absDiff < bestAbsDiff) {
          bestAbsDiff = absDiff;
          bestIdx = idx;
          bestMatch = {
            existingDate: it.dateKey,
            diffMinutes: diffMin,
            existingRank: it.record.rank,
            existingRoom: it.record.room,
            existingRule: it.record.rule,
            existingRating: it.record.rating,
            existingGameIndex: it.record.gameIndex,
          };
        }
      }

      if (bestMatch) {
        if (usedFuzzyIndices && bestIdx >= 0) {
          usedFuzzyIndices.add(bestIdx);
        }
        return { status: 'fuzzy', match: bestMatch };
      }
    }
  }

  return { status: 'new', match: null };
}