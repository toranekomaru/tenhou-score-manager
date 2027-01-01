import {
  AI_EVALUATION_OPTIONS,
  AiEvaluation,
  Dan,
  GameRecord,
  Rank,
  Room,
  Rule,
  Settings,
} from '../types';
import { db } from '../db/db';
import { danOrder, sortRecordsChronologically } from './calculator';
import {
  addSkippedKeys,
  clearSkippedKeys,
  isValidRecordDate,
  loadSkippedKeys,
  normalizeDateKey,
} from './importDedupe';
import { GOAL_STORAGE_KEY, GoalSettings, saveGoalSettings } from './danSimulator';

export const BACKUP_FORMAT = 'tenhou-score-manager-backup' as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;
export const LAST_BACKUP_AT_KEY = 'tenhou_last_backup_at';
export const MAX_BACKUP_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_BACKUP_RECORD_COUNT = 100_000;

const MAX_LOG_ID_LENGTH = 128;
const MAX_MEMO_LENGTH = 2000;
const MAX_SKIPPED_KEY_LENGTH = 256;
const FORBIDDEN_PLAYER_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function stripControlChars(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) out += str[i];
  }
  return out;
}

const PLAYER_STORAGE_KEY = 'tenhou_sync_player';
const FUZZY_WINDOW_STORAGE_KEY = 'tenhou_import_fuzzy_minutes';
const LAST_RULE_KEY = 'tenhou_form_last_rule';
const LAST_ROOM_KEY = 'tenhou_form_last_room';

export type StoredGameRecord = Omit<
  GameRecord,
  'id' | 'gameIndex' | 'delta' | 'danAfter' | 'pointAfter' | 'ratingAfter' | 'ratingDelta'
>;

export type StoredSettings = Omit<Settings, 'id'>;

export interface BackupPreferences {
  syncPlayer?: string;
  fuzzyMinutes?: number;
  lastRule?: Rule;
  lastRoom?: Room;
}

export interface TenhouBackupFile {
  format: typeof BACKUP_FORMAT;
  schemaVersion: typeof BACKUP_SCHEMA_VERSION;
  exportedAt: string;
  settings: StoredSettings;
  gameRecords: StoredGameRecord[];
  skippedKeys: string[];
  goals: GoalSettings | null;
  preferences?: BackupPreferences;
}

export interface ParsedBackupData {
  schemaVersion: number;
  exportedAt: string | null;
  hasSettings: boolean;
  settings: StoredSettings;
  validRecords: StoredGameRecord[];
  invalidRecordCount: number;
  skippedKeys: string[];
  goals: GoalSettings | null;
  preferences: BackupPreferences;
  dateRange: { first: string; last: string } | null;
  roomCounts: { phoenix: number; upper: number };
}

export type ParseBackupResult =
  | { ok: true; data: ParsedBackupData }
  | { ok: false; error: string };

export type RestoreMode = 'replace' | 'merge';

export interface RestoreResult {
  mode: RestoreMode;
  addedRecords: number;
  skippedDuplicateRecords: number;
  restoredSettings: boolean;
  restoredSkippedKeys: number;
  restoredGoals: boolean;
}

const DEFAULT_SETTINGS: StoredSettings = {
  currentDan: '4段',
  currentPoint: 800,
  currentRating: 1800,
  ratingDeltas: { 1: 6, 2: 2, 3: -2, 4: -6 },
};

export function sanitizeGameRecord(raw: unknown): StoredGameRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const date = typeof obj.date === 'string' ? obj.date.trim() : '';
  if (!isValidRecordDate(date)) return null;

  const rankNum = Number(obj.rank);
  if (!Number.isInteger(rankNum) || rankNum < 1 || rankNum > 4) return null;
  const rank = rankNum as Rank;

  const rule: Rule | null = obj.rule === '東風' || obj.rule === '東南' ? obj.rule : null;
  const room: Room | null = obj.room === '特上卓' || obj.room === '鳳凰卓' ? obj.room : null;
  if (!rule || !room) return null;

  const ratingNum = Number(obj.rating);
  if (!Number.isFinite(ratingNum)) return null;
  const rating = Math.max(0, Math.min(3000, Math.round(ratingNum)));

  const startDan: Dan =
    typeof obj.startDan === 'string' && danOrder.includes(obj.startDan as Dan)
      ? (obj.startDan as Dan)
      : '4段';

  const finalScoreNum = Number(obj.finalScore);
  const finalScore = Number.isFinite(finalScoreNum) ? finalScoreNum : 0;

  const rec: StoredGameRecord = {
    date,
    rank,
    finalScore,
    rule,
    room,
    startDan,
    rating,
  };

  if (obj.startPoint !== undefined && obj.startPoint !== null) {
    const sp = Number(obj.startPoint);
    if (Number.isFinite(sp)) rec.startPoint = sp;
  }

  if (obj.ratingBefore !== undefined && obj.ratingBefore !== null) {
    const rb = Number(obj.ratingBefore);
    if (Number.isFinite(rb)) rec.ratingBefore = Math.max(0, Math.min(3000, Math.round(rb)));
  }

  if (typeof obj.logId === 'string') {
    const cleanedLogId = stripControlChars(obj.logId).trim().slice(0, MAX_LOG_ID_LENGTH);
    if (cleanedLogId !== '') {
      rec.logId = cleanedLogId;
    }
  }

  if (
    typeof obj.aiEvaluation === 'string' &&
    AI_EVALUATION_OPTIONS.includes(obj.aiEvaluation as AiEvaluation)
  ) {
    rec.aiEvaluation = obj.aiEvaluation as AiEvaluation;
  }

  if (obj.aiScore !== undefined && obj.aiScore !== null) {
    const score = Number(obj.aiScore);
    if (Number.isFinite(score) && score >= 0 && score <= 100) {
      rec.aiScore = score;
    }
  }

  if (typeof obj.memo === 'string') {
    const cleanedMemo = obj.memo.split('\0').join('').slice(0, MAX_MEMO_LENGTH);
    if (cleanedMemo.length > 0) {
      rec.memo = cleanedMemo;
    }
  }

  return rec;
}

export function sanitizeSettings(raw: unknown): StoredSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const obj = raw as Record<string, unknown>;

  const currentDan: Dan =
    typeof obj.currentDan === 'string' && danOrder.includes(obj.currentDan as Dan)
      ? (obj.currentDan as Dan)
      : DEFAULT_SETTINGS.currentDan;

  const pointNum = Number(obj.currentPoint);
  const currentPoint = Number.isFinite(pointNum) ? Math.round(pointNum) : DEFAULT_SETTINGS.currentPoint;

  const ratingNum = Number(obj.currentRating);
  const currentRating = Number.isFinite(ratingNum)
    ? Math.max(0, Math.min(3000, Math.round(ratingNum)))
    : DEFAULT_SETTINGS.currentRating;

  const rawDeltas =
    obj.ratingDeltas && typeof obj.ratingDeltas === 'object'
      ? (obj.ratingDeltas as Record<string, unknown>)
      : {};

  const pickDelta = (k: '1' | '2' | '3' | '4', fallback: number): number => {
    const v = Number(rawDeltas[k]);
    return Number.isFinite(v) ? Math.round(v) : fallback;
  };

  return {
    currentDan,
    currentPoint,
    currentRating,
    ratingDeltas: {
      1: pickDelta('1', 6),
      2: pickDelta('2', 2),
      3: pickDelta('3', -2),
      4: pickDelta('4', -6),
    },
  };
}

function sanitizeGoals(raw: unknown): GoalSettings | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.targetDan !== 'string' || !danOrder.includes(obj.targetDan as Dan)) {
    return null;
  }
  const targetRatingNum = Number(obj.targetRating);
  const targetRating = Number.isFinite(targetRatingNum)
    ? Math.max(0, Math.min(3000, Math.round(targetRatingNum)))
    : 2000;
  const targetDate =
    typeof obj.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.targetDate)
      ? obj.targetDate
      : '';
  const monthlyNum = Number(obj.monthlyGameGoal);
  const monthlyGameGoal = Number.isFinite(monthlyNum)
    ? Math.max(0, Math.min(9999, Math.round(monthlyNum)))
    : 0;

  return {
    targetDan: obj.targetDan as Dan,
    targetRating,
    targetDate,
    monthlyGameGoal,
  };
}

function sanitizePreferences(raw: unknown): BackupPreferences {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const prefs: BackupPreferences = {};
  if (typeof obj.syncPlayer === 'string') {
    const cleanedPlayer = stripControlChars(obj.syncPlayer).trim();
    if (cleanedPlayer.length > 0 && cleanedPlayer.length <= 32 && !FORBIDDEN_PLAYER_KEYS.has(cleanedPlayer)) {
      prefs.syncPlayer = cleanedPlayer;
    }
  }
  if (obj.fuzzyMinutes !== undefined) {
    const fm = Number(obj.fuzzyMinutes);
    if (Number.isFinite(fm) && fm >= 0 && fm <= 1440) {
      prefs.fuzzyMinutes = Math.round(fm);
    }
  }
  if (obj.lastRule === '東風' || obj.lastRule === '東南') {
    prefs.lastRule = obj.lastRule;
  }
  if (obj.lastRoom === '鳳凰卓' || obj.lastRoom === '特上卓') {
    prefs.lastRoom = obj.lastRoom;
  }
  return prefs;
}

function readLocalStorageSafe(key: string): string | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  } catch {
    return null;
  }
}

function writeLocalStorageSafe(key: string, value: string): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
  } catch {
    // ignore quota errors
  }
}

export function loadLastBackupAt(): string | null {
  return readLocalStorageSafe(LAST_BACKUP_AT_KEY);
}

export function saveLastBackupAt(iso: string): void {
  writeLocalStorageSafe(LAST_BACKUP_AT_KEY, iso);
}

export function buildBackupSnapshot(
  rawRecords: GameRecord[],
  settings: Settings
): TenhouBackupFile {
  const gameRecords: StoredGameRecord[] = [];
  for (const r of rawRecords) {
    const clean = sanitizeGameRecord(r);
    if (clean) gameRecords.push(clean);
  }
  gameRecords.sort((a, b) => a.date.localeCompare(b.date));

  const skippedKeys = Array.from(loadSkippedKeys());

  let goals: GoalSettings | null = null;
  const rawGoals = readLocalStorageSafe(GOAL_STORAGE_KEY);
  if (rawGoals) {
    try {
      goals = sanitizeGoals(JSON.parse(rawGoals));
    } catch {
      goals = null;
    }
  }

  const preferences: BackupPreferences = {};
  const syncPlayer = readLocalStorageSafe(PLAYER_STORAGE_KEY);
  if (syncPlayer) preferences.syncPlayer = syncPlayer;
  const fuzzyRaw = readLocalStorageSafe(FUZZY_WINDOW_STORAGE_KEY);
  if (fuzzyRaw !== null && fuzzyRaw !== '') {
    const fm = Number(fuzzyRaw);
    if (Number.isFinite(fm) && fm >= 0) preferences.fuzzyMinutes = Math.round(fm);
  }
  const lastRule = readLocalStorageSafe(LAST_RULE_KEY);
  if (lastRule === '東風' || lastRule === '東南') preferences.lastRule = lastRule;
  const lastRoom = readLocalStorageSafe(LAST_ROOM_KEY);
  if (lastRoom === '鳳凰卓' || lastRoom === '特上卓') preferences.lastRoom = lastRoom;

  return {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: sanitizeSettings(settings),
    gameRecords,
    skippedKeys,
    goals,
    preferences,
  };
}

export function formatBackupFilename(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `tenhou-backup-${y}${m}${d}-${hh}${mm}.json`;
}

export function downloadBackupFile(snapshot: TenhouBackupFile): string {
  const filename = formatBackupFilename(new Date(snapshot.exportedAt));
  const json = JSON.stringify(snapshot, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  saveLastBackupAt(snapshot.exportedAt);
  return filename;
}

export function parseBackupJson(text: string): ParseBackupResult {
  if (typeof text !== 'string' || text.length > MAX_BACKUP_FILE_BYTES) {
    return {
      ok: false,
      error: 'バックアップファイルのサイズが大きすぎます（上限 20MB）。',
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: 'JSONファイルの構文が正しくありません。破損していないか確認してください。',
    };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      error: 'バックアップJSONの形式ではありません。オブジェクト形式のバックアップファイルを選択してください。',
    };
  }

  const obj = raw as Record<string, unknown>;

  // fetch-tenhou.mjs の出力JSONを誤選択した場合の親切エラー
  if (obj.format !== BACKUP_FORMAT && Array.isArray(obj.games) && !Array.isArray(obj.gameRecords)) {
    return {
      ok: false,
      error:
        'これは公開ログ収集スクリプト（fetch-tenhou.mjs）のJSONです。「対局履歴 → ログをインポート → JSONファイル」から取り込んでください。',
    };
  }

  if (!Array.isArray(obj.gameRecords)) {
    return {
      ok: false,
      error: 'バックアップ内の対局データ（gameRecords 配列）が見つかりませんでした。',
    };
  }

  if (obj.gameRecords.length > MAX_BACKUP_RECORD_COUNT) {
    return {
      ok: false,
      error: `対局データの件数が上限（${MAX_BACKUP_RECORD_COUNT.toLocaleString()}件）を超えています。`,
    };
  }

  const schemaVersion = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1;
  if (schemaVersion > BACKUP_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `このファイルは新しいバージョン (v${schemaVersion}) で作成されているため復元できません。`,
    };
  }

  const validRecords: StoredGameRecord[] = [];
  let invalidRecordCount = 0;
  let phoenix = 0;
  let upper = 0;

  for (const item of obj.gameRecords) {
    const clean = sanitizeGameRecord(item);
    if (clean) {
      validRecords.push(clean);
      if (clean.room === '鳳凰卓') phoenix += 1;
      else upper += 1;
    } else {
      invalidRecordCount += 1;
    }
  }

  validRecords.sort((a, b) => a.date.localeCompare(b.date));

  const hasSettings = Boolean(obj.settings && typeof obj.settings === 'object');
  const settings = sanitizeSettings(obj.settings);

  const skippedKeySet = new Set<string>();
  if (Array.isArray(obj.skippedKeys)) {
    for (const k of obj.skippedKeys) {
      if (typeof k === 'string') {
        const cleaned = stripControlChars(k).trim().slice(0, MAX_SKIPPED_KEY_LENGTH);
        if (cleaned !== '') {
          skippedKeySet.add(cleaned);
        }
      }
    }
  }
  const skippedKeys = Array.from(skippedKeySet).slice(-5000);

  const goals = sanitizeGoals(obj.goals);
  const preferences = sanitizePreferences(obj.preferences);
  const exportedAt = typeof obj.exportedAt === 'string' ? obj.exportedAt : null;
  const dateRange =
    validRecords.length > 0
      ? {
          first: normalizeDateKey(validRecords[0].date),
          last: normalizeDateKey(validRecords[validRecords.length - 1].date),
        }
      : null;

  return {
    ok: true,
    data: {
      schemaVersion,
      exportedAt,
      hasSettings,
      settings,
      validRecords,
      invalidRecordCount,
      skippedKeys,
      goals,
      preferences,
      dateRange,
      roomCounts: { phoenix, upper },
    },
  };
}

export async function exportCurrentBackup(): Promise<{
  snapshot: TenhouBackupFile;
  filename: string;
}> {
  const [rawRecords, settings] = await Promise.all([
    db.gameRecords.orderBy('date').toArray(),
    db.settings.get(1),
  ]);
  const snapshot = buildBackupSnapshot(
    sortRecordsChronologically(rawRecords),
    settings ?? { id: 1, ...DEFAULT_SETTINGS }
  );
  const filename = downloadBackupFile(snapshot);
  return { snapshot, filename };
}

export async function restoreBackupData(
  parsed: ParsedBackupData,
  options: {
    mode: RestoreMode;
    overwriteSettingsInMerge?: boolean;
    restoreSkippedKeys?: boolean;
    restoreGoals?: boolean;
  }
): Promise<RestoreResult> {
  const {
    mode,
    overwriteSettingsInMerge = false,
    restoreSkippedKeys = true,
    restoreGoals = true,
  } = options;

  let addedRecords = 0;
  let skippedDuplicateRecords = 0;
  let restoredSettings = false;

  await db.transaction('rw', db.gameRecords, db.settings, async () => {
    if (mode === 'replace') {
      await db.gameRecords.clear();
      if (parsed.validRecords.length > 0) {
        await db.gameRecords.bulkAdd(parsed.validRecords as GameRecord[]);
      }
      addedRecords = parsed.validRecords.length;

      if (parsed.hasSettings) {
        await db.settings.put({ id: 1, ...parsed.settings });
        restoredSettings = true;
      }
    } else {
      const existing = await db.gameRecords.toArray();
      const existingLogIds = new Set<string>();
      const existingDateKeys = new Set<string>();
      for (const r of existing) {
        if (r.logId) existingLogIds.add(r.logId);
        existingDateKeys.add(normalizeDateKey(r.date));
      }

      const toAdd: StoredGameRecord[] = [];
      for (const rec of parsed.validRecords) {
        const dk = normalizeDateKey(rec.date);
        const dupByLogId = Boolean(rec.logId && existingLogIds.has(rec.logId));
        const dupByDate = existingDateKeys.has(dk);
        if (dupByLogId || dupByDate) {
          skippedDuplicateRecords += 1;
          continue;
        }
        toAdd.push(rec);
        if (rec.logId) existingLogIds.add(rec.logId);
        existingDateKeys.add(dk);
      }

      if (toAdd.length > 0) {
        await db.gameRecords.bulkAdd(toAdd as GameRecord[]);
      }
      addedRecords = toAdd.length;

      if (overwriteSettingsInMerge && parsed.hasSettings) {
        await db.settings.put({ id: 1, ...parsed.settings });
        restoredSettings = true;
      }
    }
  });

  // IndexedDB トランザクション成功後に localStorage 系を復元
  let restoredSkippedKeys = 0;
  if (restoreSkippedKeys) {
    if (mode === 'replace') {
      clearSkippedKeys();
      if (parsed.skippedKeys.length > 0) {
        addSkippedKeys(parsed.skippedKeys);
      }
      restoredSkippedKeys = parsed.skippedKeys.length;
    } else if (parsed.skippedKeys.length > 0) {
      addSkippedKeys(parsed.skippedKeys);
      restoredSkippedKeys = parsed.skippedKeys.length;
    }
  }

  let restoredGoals = false;
  if (restoreGoals && parsed.goals) {
    saveGoalSettings(parsed.goals);
    restoredGoals = true;
  }

  if (mode === 'replace') {
    if (parsed.preferences.syncPlayer !== undefined) {
      writeLocalStorageSafe(PLAYER_STORAGE_KEY, parsed.preferences.syncPlayer);
    }
    if (parsed.preferences.fuzzyMinutes !== undefined) {
      writeLocalStorageSafe(FUZZY_WINDOW_STORAGE_KEY, String(parsed.preferences.fuzzyMinutes));
    }
    if (parsed.preferences.lastRule) {
      writeLocalStorageSafe(LAST_RULE_KEY, parsed.preferences.lastRule);
    }
    if (parsed.preferences.lastRoom) {
      writeLocalStorageSafe(LAST_ROOM_KEY, parsed.preferences.lastRoom);
    }
  }

  return {
    mode,
    addedRecords,
    skippedDuplicateRecords,
    restoredSettings,
    restoredSkippedKeys,
    restoredGoals,
  };
}