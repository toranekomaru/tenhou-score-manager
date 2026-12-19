import { GameRecord, Rank, Room, Rule } from '../types';

const SKIPPED_STORAGE_KEY = 'tenhou_import_skipped_keys_v1';
const MAX_SKIPPED_KEYS = 5000;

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

export function clearSkippedKeys(): void {
  try {
    localStorage.removeItem(SKIPPED_STORAGE_KEY);
  } catch {
    // ignore
  }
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
  },
  existing: ExistingIndex,
  skippedKeys: Set<string>,
  seenBatchLogIds: Set<string>,
  seenBatchDates: Set<string>,
  fuzzyWindowMinutes: number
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
  if (fuzzyWindowMinutes > 0) {
    const candTs = parseLocalTimestamp(candidate.date);
    if (candTs !== null) {
      let bestMatch: CandidateMatchInfo | null = null;
      let bestAbsDiff = Infinity;

      for (const it of existing.items) {
        if (it.ts === null) continue;
        if (
          it.record.room !== candidate.room ||
          it.record.rule !== candidate.rule ||
          it.record.rank !== candidate.rank
        ) {
          continue;
        }
        const diffMin = Math.round((it.ts - candTs) / 60000);
        const absDiff = Math.abs(diffMin);
        if (absDiff <= fuzzyWindowMinutes && absDiff < bestAbsDiff) {
          bestAbsDiff = absDiff;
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
        return { status: 'fuzzy', match: bestMatch };
      }
    }
  }

  return { status: 'new', match: null };
}