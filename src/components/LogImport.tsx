import React, { useState, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { Rank, Rule, Room, Dan } from '../types';
import {
  Clipboard,
  ArrowDownToLine,
  AlertCircle,
  CheckCircle,
  Info,
  FileJson,
  Upload,
  RefreshCw,
  UserSearch,
  Ban,
  ShieldCheck,
  ExternalLink,
  X,
  ListFilter,
} from 'lucide-react';
import { sortRecordsChronologically } from '../utils/calculator';
import {
  DEFAULT_FUZZY_MINUTES,
  DuplicateStatus,
  CandidateMatchInfo,
  isValidRecordDate,
  normalizeDateKey,
  makeSkipKey,
  loadSkippedKeys,
  addSkippedKeys,
  removeSkippedKey,
  clearSkippedKeys,
  formatSkipKeyLabel,
  buildExistingIndex,
  classifyDuplicate,
} from '../utils/importDedupe';
import {
  RatingSource,
  parseNodocchiText,
  resolveKanjiDan,
} from '../utils/nodocchiParser';

type ImportMode = 'text' | 'auto' | 'json';

interface ParsedGame {
  key: string;
  skipKey: string;
  logId?: string;
  date: string;
  rank: Rank;
  rule: Rule;
  room: Room;
  startDan: Dan;
  startPoint?: number;
  ratingBefore?: number;
  ratingAfter: number;
  ratingSource: RatingSource;
  status: DuplicateStatus;
  match: CandidateMatchInfo | null;
  selected: boolean;
}

interface SyncApiResponse {
  player: string;
  games: Array<{
    logId?: string;
    date: string;
    room: string;
    rule: string;
    rank: number;
    score?: number;
    rating?: number;
    startDan?: string;
    startPoint?: number;
  }>;
  addedCount: number;
  fetchedFiles: number;
  skippedCooldown: boolean;
  remainingMinutes: number;
  message: string;
  error?: string;
}

const PLAYER_STORAGE_KEY = 'tenhou_sync_player';
const FUZZY_WINDOW_STORAGE_KEY = 'tenhou_import_fuzzy_minutes';
const NODOCCHI_URL = 'https://nodocchi.moe/tenhoulog';
const MAX_IMPORT_FILE_BYTES = 20 * 1024 * 1024;
const MAX_IMPORT_RECORD_COUNT = 100_000;
const MAX_LOG_ID_LENGTH = 128;
const FORBIDDEN_PLAYER_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function hasControlChars(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function stripControlChars(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) out += str[i];
  }
  return out;
}

const RANK_BADGE: Record<number, string> = {
  1: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  2: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  3: 'bg-purple-500/15 text-purple-700 dark:text-purple-300',
  4: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

function formatMatchNote(match: CandidateMatchInfo | null, status: DuplicateStatus): string {
  if (!match) {
    if (status === 'skipped') return '前回スキップ済';
    if (status === 'exact') return '同一バッチ/完全一致';
    return '';
  }
  const timePart = match.existingDate.slice(5);
  if (match.diffMinutes === 0) return `既存 ${timePart}（一致）`;
  const sign = match.diffMinutes > 0 ? '+' : '';
  return `既存 ${timePart}（${sign}${match.diffMinutes}分）`;
}

export default function LogImport() {
  // GitHub Pagesでも単体＆初期設定不要で使える「のどっち貼り付け」を既定にする
  const [mode, setMode] = useState<ImportMode>('text');
  const [playerName, setPlayerName] = useState(() => localStorage.getItem(PLAYER_STORAGE_KEY) || '');
  const [fuzzyMinutes, setFuzzyMinutes] = useState<number>(() => {
    const raw = localStorage.getItem(FUZZY_WINDOW_STORAGE_KEY);
    if (raw === null || raw.trim() === '') return DEFAULT_FUZZY_MINUTES;
    const saved = Number(raw);
    return Number.isFinite(saved) && saved >= 0 ? saved : DEFAULT_FUZZY_MINUTES;
  });
  const [skippedKeysList, setSkippedKeysList] = useState<string[]>(() => Array.from(loadSkippedKeys()));
  const skippedCount = skippedKeysList.length;
  const [showSkippedList, setShowSkippedList] = useState(false);
  const [rememberUnselectedAsSkipped, setRememberUnselectedAsSkipped] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const [logText, setLogText] = useState('');
  const [parsedGames, setParsedGames] = useState<ParsedGame[]>([]);
  const [sourceName, setSourceName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [importing, setImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const settings = useLiveQuery(() => db.settings.get(1));

  const updateFuzzyMinutes = (val: number) => {
    setFuzzyMinutes(val);
    localStorage.setItem(FUZZY_WINDOW_STORAGE_KEY, String(val));
  };

  const getExistingContext = async () => {
    const rawRecords = await db.gameRecords.orderBy('date').toArray();
    const allRecords = sortRecordsChronologically(rawRecords);
    const existingIndex = buildExistingIndex(allRecords);
    const skippedKeys = loadSkippedKeys();
    const latestRating = Math.round(
      allRecords.length > 0
        ? allRecords[allRecords.length - 1].rating
        : settings?.currentRating ?? 1500
    );
    const latestDan: Dan =
      allRecords.length > 0
        ? allRecords[allRecords.length - 1].startDan
        : settings?.currentDan ?? '7段';
    const deltas = settings?.ratingDeltas || { 1: 6, 2: 2, 3: -2, 4: -6 };
    return { allRecords, existingIndex, skippedKeys, latestRating, latestDan, deltas };
  };

  const buildParsedFromObjects = async (rawGames: unknown[]) => {
    const { existingIndex, skippedKeys, latestRating, latestDan, deltas } = await getExistingContext();
    const seenBatchLogIds = new Set<string>();
    const seenBatchDates = new Set<string>();
    const usedFuzzyIndices = new Set<number>();
    const tempParsed: ParsedGame[] = [];
    let skippedInvalid = 0;

    const sortedInput = [...rawGames].sort((a, b) => {
      const da = typeof a === 'object' && a !== null ? String((a as { date?: string }).date ?? '') : '';
      const dbStr = typeof b === 'object' && b !== null ? String((b as { date?: string }).date ?? '') : '';
      return da.localeCompare(dbStr);
    });

    let runningRating = latestRating;

    sortedInput.forEach((item, index) => {
      if (typeof item !== 'object' || item === null) {
        skippedInvalid++;
        return;
      }
      const g = item as Record<string, unknown>;
      const dateRaw = typeof g.date === 'string' ? g.date.trim() : '';
      const rankNum = Number(g.rank);
      const roomVal = g.room === '特上卓' || g.room === '鳳凰卓' ? (g.room as Room) : null;
      const ruleVal = g.rule === '東風' || g.rule === '東南' ? (g.rule as Rule) : null;

      if (!isValidRecordDate(dateRaw) || !roomVal || !ruleVal || !(rankNum >= 1 && rankNum <= 4)) {
        skippedInvalid++;
        return;
      }

      const rank = rankNum as Rank;
      const cleanedLogId =
        typeof g.logId === 'string'
          ? stripControlChars(g.logId).trim().slice(0, MAX_LOG_ID_LENGTH)
          : '';
      const logId = cleanedLogId || undefined;
      const dateKey = normalizeDateKey(dateRaw);

      const startDan: Dan = resolveKanjiDan(g.startDan) ?? latestDan;
      const startPoint =
        typeof g.startPoint === 'number' && Number.isFinite(g.startPoint)
          ? g.startPoint
          : undefined;

      const hasExplicitRating = typeof g.rating === 'number' && isFinite(g.rating) && g.rating > 0;
      const deltaR = Math.round(deltas[rank] ?? 0);
      const ratingAfter = Math.max(
        0,
        Math.min(3000, Math.round(hasExplicitRating ? (g.rating as number) : runningRating + deltaR))
      );
      const ratingSource: RatingSource = hasExplicitRating ? 'actual' : 'estimated_running';

      const candidate = {
        logId,
        date: dateKey,
        room: roomVal,
        rule: ruleVal,
        rank,
        startDan,
        startPoint,
        rating: ratingAfter,
        ratingIsEstimated: !hasExplicitRating,
      };
      const { status, match } = classifyDuplicate(
        candidate,
        existingIndex,
        skippedKeys,
        seenBatchLogIds,
        seenBatchDates,
        fuzzyMinutes,
        usedFuzzyIndices
      );

      if (logId) seenBatchLogIds.add(logId);
      seenBatchDates.add(dateKey);

      const selected = status === 'new';
      if (selected) runningRating = ratingAfter;

      tempParsed.push({
        key: `${logId || dateKey}-${index}`,
        skipKey: makeSkipKey(candidate),
        logId,
        date: dateKey.replace(' ', 'T'),
        rank,
        rule: ruleVal,
        room: roomVal,
        startDan,
        startPoint,
        ratingBefore:
          typeof g.ratingBefore === 'number' && Number.isFinite(g.ratingBefore)
            ? Math.max(0, Math.min(3000, Math.round(g.ratingBefore)))
            : undefined,
        ratingAfter,
        ratingSource,
        status,
        match,
        selected,
      });
    });

    return { tempParsed, skippedInvalid };
  };

  // チェック変更時にR完全不明行のみ仮Rを連続再計算（実測R・ログ由来R行は絶対上書きしない）
  const recalcDraftRatings = (list: ParsedGame[], baseRating: number): ParsedGame[] => {
    const deltas = settings?.ratingDeltas || { 1: 6, 2: 2, 3: -2, 4: -6 };
    let running = baseRating;
    return list.map((g) => {
      if (g.ratingSource !== 'estimated_running') {
        if (g.selected) running = g.ratingAfter;
        return g;
      }
      const deltaR = Math.round(deltas[g.rank] ?? 0);
      const ratingAfter = Math.max(0, Math.min(3000, Math.round(running + deltaR)));
      if (g.selected) running = ratingAfter;
      return { ...g, ratingAfter };
    });
  };

  const toggleRow = async (key: string) => {
    const { latestRating } = await getExistingContext();
    setParsedGames((prev) => {
      const toggled = prev.map((g) => (g.key === key ? { ...g, selected: !g.selected } : g));
      return recalcDraftRatings(toggled, latestRating);
    });
  };

  const handleAutoSync = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playerName.trim();
    if (!trimmed) {
      setErrorMsg('天鳳のプレイヤー名を入力してください。');
      return;
    }
    if (trimmed.length > 32 || FORBIDDEN_PLAYER_KEYS.has(trimmed) || hasControlChars(trimmed)) {
      setErrorMsg('プレイヤー名を正しく入力してください（1〜32文字、不正な文字列不可）。');
      return;
    }

    localStorage.setItem(PLAYER_STORAGE_KEY, trimmed);
    setSyncing(true);
    setErrorMsg('');
    setSuccessMsg('');
    setParsedGames([]);

    try {
      const res = await fetch('/api/tenhou-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player: trimmed }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          'ローカル同期APIに接続できませんでした。「npm run dev」環境から実行するか、「テキスト貼り付け（のどっち）」をご利用ください。'
        );
      }

      const data = (await res.json()) as SyncApiResponse;
      if (!res.ok) {
        throw new Error(data.error || `同期に失敗しました (HTTP ${res.status})`);
      }

      const games = Array.isArray(data.games) ? data.games : [];
      if (games.length === 0) {
        setSuccessMsg(
          `${data.message} プレイヤー「${trimmed}」の該当対局は見つかりませんでした（鳳凰卓の公開ログのみ対象）。`
        );
        return;
      }

      const { tempParsed } = await buildParsedFromObjects(games);
      const actionable = tempParsed.filter((g) => g.status === 'new' || g.status === 'fuzzy');
      const autoSkippedKeys = tempParsed
        .filter((g) => g.status === 'exact')
        .map((g) => g.skipKey);

      if (autoSkippedKeys.length > 0) {
        const updated = addSkippedKeys(autoSkippedKeys);
        setSkippedKeysList(Array.from(updated));
      }

      if (actionable.length === 0) {
        setSuccessMsg(
          `${data.message} 新規または確認が必要な対局はありません（重複・スキップ済 ${tempParsed.length} 件）。`
        );
        return;
      }

      setParsedGames(tempParsed);
      const newCount = tempParsed.filter((g) => g.status === 'new').length;
      const fuzzyCount = tempParsed.filter((g) => g.status === 'fuzzy').length;
      setSuccessMsg(
        `${data.message} 確認してください（新規 ${newCount}件 / 重複候補 ${fuzzyCount}件）。`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '自動取得中にエラーが発生しました。';
      setErrorMsg(msg);
    } finally {
      setSyncing(false);
    }
  };
  const parseJsonContent = async (text: string, fileName: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    setSourceName(fileName);

    if (text.length > MAX_IMPORT_FILE_BYTES) {
      setErrorMsg('JSONファイルのサイズが大きすぎます（上限 20MB）。');
      setParsedGames([]);
      return;
    }

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      setErrorMsg('JSONの形式が正しくありません。fetch-tenhou.mjs が出力したJSONファイルを選択してください。');
      setParsedGames([]);
      return;
    }

    const rawGames: unknown[] = Array.isArray(json)
      ? json
      : typeof json === 'object' && json !== null && Array.isArray((json as { games?: unknown[] }).games)
      ? (json as { games: unknown[] }).games
      : [];

    if (rawGames.length === 0) {
      setErrorMsg('JSON内に対局データ（games 配列）が見つかりませんでした。');
      setParsedGames([]);
      return;
    }

    if (rawGames.length > MAX_IMPORT_RECORD_COUNT) {
      setErrorMsg(`対局データの件数が上限（${MAX_IMPORT_RECORD_COUNT.toLocaleString()}件）を超えています。`);
      setParsedGames([]);
      return;
    }

    const { tempParsed, skippedInvalid } = await buildParsedFromObjects(rawGames);
    if (tempParsed.length === 0) {
      setErrorMsg('取り込み可能な対局データがありませんでした。');
      setParsedGames([]);
      return;
    }

    setParsedGames(tempParsed);
    if (skippedInvalid > 0) {
      setErrorMsg(`${skippedInvalid} 件のデータは形式不一致のためスキップしました。`);
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      setErrorMsg('JSONファイルのサイズが大きすぎます（上限 20MB）。');
      setParsedGames([]);
      return;
    }
    const text = await file.text();
    await parseJsonContent(text, file.name);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await handleFileChange(file);
  };

  // のどっちテキスト解析（三麻除外＋連続次局からの実測R補完＋強化重複照合）
  const handleParseText = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setSourceName('');

    if (!logText.trim()) {
      setErrorMsg('ログテキストを入力してください。');
      setParsedGames([]);
      return;
    }

    const { allRecords, existingIndex, skippedKeys, latestRating, deltas } = await getExistingContext();
    const summary = parseNodocchiText(logText, {
      latestRating,
      ratingDeltas: deltas,
      existingRecords: allRecords,
    });

    if (summary.rows.length === 0) {
      if (summary.skippedSanma > 0 && summary.skippedUnsupportedRoom === 0 && summary.skippedMalformed === 0) {
        setErrorMsg(`三人麻雀（三鳳・三特など）のログ ${summary.skippedSanma} 行は未対応のためスキップされました。`);
      } else {
        setErrorMsg('天鳳（のどっち）の4麻（特上卓・鳳凰卓）対局ログを正しく読み込めませんでした。');
      }
      setParsedGames([]);
      return;
    }

    const seenBatchLogIds = new Set<string>();
    const seenBatchDates = new Set<string>();
    const usedFuzzyIndices = new Set<number>();
    const tempParsed: ParsedGame[] = [];

    summary.rows.forEach((item) => {
      const candidate = {
        date: item.dateKey,
        room: item.room,
        rule: item.rule,
        rank: item.rank,
        startDan: item.startDan,
        startPoint: item.startPoint,
        rating: item.ratingAfter,
        ratingIsEstimated: item.ratingSource !== 'actual',
      };
      const { status, match: dupMatch } = classifyDuplicate(
        candidate,
        existingIndex,
        skippedKeys,
        seenBatchLogIds,
        seenBatchDates,
        fuzzyMinutes,
        usedFuzzyIndices
      );
      seenBatchDates.add(item.dateKey);

      tempParsed.push({
        key: `${item.dateKey}-${item.index}`,
        skipKey: makeSkipKey(candidate),
        date: item.dateIso,
        rank: item.rank,
        rule: item.rule,
        room: item.room,
        startDan: item.startDan,
        startPoint: item.startPoint,
        ratingBefore: item.ratingBefore,
        ratingAfter: item.ratingAfter,
        ratingSource: item.ratingSource,
        status,
        match: dupMatch,
        selected: status === 'new',
      });
    });

    setParsedGames(tempParsed);

    const skipParts: string[] = [];
    if (summary.skippedSanma > 0) skipParts.push(`三人麻雀 ${summary.skippedSanma}行`);
    if (summary.skippedUnsupportedRoom > 0) skipParts.push(`一般・上級卓など ${summary.skippedUnsupportedRoom}行`);
    if (summary.skippedMalformed > 0) skipParts.push(`形式不一致 ${summary.skippedMalformed}行`);
    if (skipParts.length > 0) {
      setErrorMsg(`未対応または解析不可の行をスキップしました（${skipParts.join(' / ')}）。`);
    }
  };

  const handleImportSelected = async () => {
    const toImport = parsedGames.filter((g) => g.selected);
    const toSkip = parsedGames.filter((g) => !g.selected);

    if (toImport.length === 0 && toSkip.length === 0) return;

    setImporting(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      if (toImport.length > 0) {
        await db.gameRecords.bulkAdd(
          toImport.map((game) => ({
            date: game.date,
            rank: game.rank,
            rule: game.rule,
            room: game.room,
            startDan: game.startDan,
            rating: game.ratingAfter,
            finalScore: 0,
            ...(game.startPoint !== undefined ? { startPoint: game.startPoint } : {}),
            ...(game.ratingBefore !== undefined ? { ratingBefore: game.ratingBefore } : {}),
            ...(game.logId ? { logId: game.logId } : {}),
          }))
        );
      }

      let savedSkipCount = 0;
      if (toSkip.length > 0 && rememberUnselectedAsSkipped) {
        const updated = addSkippedKeys(toSkip.map((g) => g.skipKey));
        setSkippedKeysList(Array.from(updated));
        savedSkipCount = toSkip.length;
      }

      if (toImport.length > 0 && savedSkipCount > 0) {
        setSuccessMsg(
          `新規 ${toImport.length} 件を登録し、${savedSkipCount} 件を恒久スキップとして記録しました（下部の「一覧・個別解除」からいつでも解除できます）。`
        );
      } else if (toImport.length > 0) {
        setSuccessMsg(
          `新規 ${toImport.length} 件を登録しました（未チェック ${toSkip.length} 件は今回のみ無視し、恒久スキップには登録していません）。`
        );
      } else if (savedSkipCount > 0) {
        setSuccessMsg(
          `${savedSkipCount} 件を恒久スキップとして記録しました（下部の「一覧・個別解除」からいつでも解除できます）。`
        );
      } else {
        setSuccessMsg(`${toSkip.length} 件を今回のみスキップしました（恒久スキップには登録していません）。`);
      }
      setLogText('');
      setParsedGames([]);
      setSourceName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      console.error(err);
      setErrorMsg('データベースへの登録中にエラーが発生しました。');
    } finally {
      setImporting(false);
    }
  };

  const handleSkipAll = () => {
    if (parsedGames.length === 0) return;
    if (rememberUnselectedAsSkipped) {
      const updated = addSkippedKeys(parsedGames.map((g) => g.skipKey));
      setSkippedKeysList(Array.from(updated));
      setSuccessMsg(`${parsedGames.length} 件すべてを恒久スキップとして記録しました（下部の「一覧・個別解除」からいつでも解除できます）。`);
    } else {
      setSuccessMsg(`${parsedGames.length} 件を今回のみ無視しました（恒久スキップには登録していません）。`);
    }
    setParsedGames([]);
    setSourceName('');
    setLogText('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemoveSkippedKey = (key: string) => {
    const updated = removeSkippedKey(key);
    const list = Array.from(updated);
    setSkippedKeysList(list);
    if (list.length === 0) setShowSkippedList(false);
    setSuccessMsg('選択したスキップ記録を1件解除しました。');
  };

  const handleClearSkipped = () => {
    if (!window.confirm('恒久スキップ記録をすべて解除しますか？')) return;
    clearSkippedKeys();
    setSkippedKeysList([]);
    setShowSkippedList(false);
    setSuccessMsg('スキップ記録をリセットしました。');
  };

  const switchMode = (nextMode: ImportMode) => {
    setMode(nextMode);
    setParsedGames([]);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const selectedCount = parsedGames.filter((g) => g.selected).length;
  const newCount = parsedGames.filter((g) => g.status === 'new').length;
  const fuzzyCount = parsedGames.filter((g) => g.status === 'fuzzy').length;
  const dupCount = parsedGames.filter((g) => g.status === 'exact' || g.status === 'skipped').length;

  return (
    <div className="space-y-4">
      {/* モード切替 + 重複許容設定 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
          <button
            type="button"
            onClick={() => switchMode('text')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'text'
                ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Clipboard size={14} /> のどっち貼付（おすすめ）
          </button>
          <button
            type="button"
            onClick={() => switchMode('auto')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'auto'
                ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <UserSearch size={14} /> 名前で差分登録
          </button>
          <button
            type="button"
            onClick={() => switchMode('json')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'json'
                ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <FileJson size={14} /> JSONファイル
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
          <ShieldCheck size={14} className="text-indigo-500 dark:text-indigo-400 shrink-0" />
          <span className="font-semibold">重複許容:</span>
          <select
            value={fuzzyMinutes}
            onChange={(e) => updateFuzzyMinutes(Number(e.target.value))}
            className="glass-input text-xs font-bold py-1 px-2 h-8 rounded-lg"
            title="同じ卓・ルール・順位でこの時間差以内の既存記録を重複候補として自動スキップします"
          >
            <option value={15}>±15分</option>
            <option value={25}>±25分（推奨）</option>
            <option value={30}>±30分</option>
            <option value={60}>±60分</option>
            <option value={120}>±120分</option>
            <option value={0}>完全一致のみ</option>
          </select>
        </div>
      </div>

      {/* ① テキスト貼り付け（のどっち・初期設定不要） */}
      {mode === 'text' && (
        <div className="space-y-3">
          <div className="p-3 bg-indigo-50/70 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/25 rounded-xl text-xs text-indigo-800 dark:text-indigo-200 space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-extrabold">
              <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px]">初期設定不要</span>
              <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px]">GitHub Pages 単体OK</span>
              <span>最も手軽でおすすめの取り込み方法です</span>
            </div>
            <p className="text-[11px] leading-relaxed text-indigo-700/90 dark:text-indigo-300/90">
              <a
                href={NODOCCHI_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 underline underline-offset-2 font-bold"
              >
                のどっち（nodocchi.moe/tenhoulog）
                <ExternalLink size={11} />
              </a>
              で自分の天鳳IDを検索し、対局一覧の行をコピー＆ペーストしてください。ログ内の<strong>段位・開始Pt・対局前Rをそのまま使用して初期設定を無視</strong>するため、何もない状態から貼っても実際の値と一致します（その後に手入力した分は、最新値から自動計算で続きます）。
            </p>
          </div>
          <textarea
            value={logText}
            onChange={(e) => setLogText(e.target.value)}
            placeholder={`【のどっち貼り付け例】\n4位 13分 2026-05-27 18:13 四特東喰赤速 五段510pt-70pt R1908 PlayerA(+48.7)...`}
            rows={4}
            className="glass-input w-full font-mono text-xs leading-relaxed resize-y min-h-[110px]"
          />
          <button
            type="button"
            onClick={handleParseText}
            className="w-full py-2.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition-all flex items-center justify-center gap-1.5"
          >
            <Clipboard size={14} /> ログを解析してプレビューを表示
          </button>
        </div>
      )}

      {/* ② 名前入力差分取得 */}
      {mode === 'auto' && (
        <div className="space-y-3">
          <form onSubmit={handleAutoSync} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder="天鳳プレイヤー名（完全一致）"
              maxLength={32}
              className="glass-input flex-1 h-10 text-sm font-semibold rounded-xl px-3.5"
            />
            <button
              type="submit"
              disabled={syncing || !playerName.trim()}
              className={`h-10 px-5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all ${
                syncing || !playerName.trim()
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm'
              }`}
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              {syncing ? '差分を取得中...' : '差分を取得して確認'}
            </button>
          </form>

          <div className="p-2.5 bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-xl text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
            <Info size={13} className="text-indigo-500 dark:text-indigo-400 shrink-0 mt-0.5" />
            <span>
              ローカル開発サーバー（<code className="font-mono">npm run dev</code>）専用機能です。鳳凰卓の公開ログ（<code className="font-mono">scc</code>）から低負荷取得します。手入力の日時ズレ（<strong>±{fuzzyMinutes}分以内</strong>）は重複候補として初期OFFになります。
            </span>
          </div>
        </div>
      )}

      {/* ③ JSONモード */}
      {mode === 'json' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-all ${
            isDragging
              ? 'border-indigo-500 bg-indigo-500/10'
              : 'border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/40 hover:border-indigo-400 dark:hover:border-indigo-500/60'
          }`}
        >
          <Upload size={24} className="mx-auto mb-2 text-indigo-500 dark:text-indigo-400" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            {sourceName ? `選択中: ${sourceName}` : 'exports/tenhou-games.json をドロップ、またはクリックして選択'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            手元PC（リポジトリ＋Node.js）で{' '}
            <code className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[11px] font-mono">
              npm run fetch:tenhou -- --player あなたのID
            </code>{' '}
            を実行して出力されたファイルを読み込みます（Node.js環境がない場合は「のどっち貼付」をご利用ください）
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
          />
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
          <AlertCircle size={15} className="shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-700 dark:text-emerald-300 text-xs flex items-start gap-2">
          <CheckCircle size={15} className="shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* プレビュー（全モード共通） */}
      {parsedGames.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums flex flex-wrap items-center gap-2">
              <span>
                新規 <strong className="text-emerald-600 dark:text-emerald-400">{newCount}</strong>
              </span>
              <span>
                重複候補 <strong className="text-amber-600 dark:text-amber-400">{fuzzyCount}</strong>
              </span>
              <span>
                重複/スキップ済 <strong className="text-slate-500 dark:text-slate-400">{dupCount}</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleSkipAll}
                disabled={importing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-all"
              >
                <Ban size={13} /> {rememberUnselectedAsSkipped ? 'すべて恒久スキップ' : '今回のみ無視'}
              </button>
              <button
                type="button"
                onClick={handleImportSelected}
                disabled={importing}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm disabled:opacity-50 transition-all"
              >
                <ArrowDownToLine size={14} />
                {importing
                  ? '処理中...'
                  : selectedCount > 0
                  ? rememberUnselectedAsSkipped
                    ? `チェックした ${selectedCount} 件を登録（残りは恒久スキップ）`
                    : `チェックした ${selectedCount} 件を登録（残りは今回のみ無視）`
                  : rememberUnselectedAsSkipped
                  ? '未チェック分をすべて恒久スキップ'
                  : '今回のみ無視して閉じる'}
              </button>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberUnselectedAsSkipped}
              onChange={(e) => setRememberUnselectedAsSkipped(e.target.checked)}
              className="w-3.5 h-3.5 rounded accent-indigo-600"
            />
            <span>未チェックの行を「恒久スキップ」として記憶する（OFFにすると今回のみ一時的に無視します）</span>
          </label>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 max-h-72 overflow-y-auto">
            <table className="w-full text-xs text-left whitespace-nowrap tabular-nums">
              <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800/95 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                <tr>
                  <th className="px-3 py-2 text-center w-10">登録</th>
                  <th className="px-3 py-2 text-center">判定</th>
                  <th className="px-3 py-2">日時</th>
                  <th className="px-3 py-2 text-center">卓</th>
                  <th className="px-3 py-2 text-center">順位</th>
                  <th className="px-3 py-2 text-center">開始段位/Pt</th>
                  <th className="px-3 py-2 text-right">対局後R</th>
                  <th className="px-3 py-2">照合メモ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                {parsedGames.map((game) => {
                  const statusBadge =
                    game.status === 'new'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : game.status === 'fuzzy'
                      ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400';
                  const statusLabel =
                    game.status === 'new'
                      ? '新規'
                      : game.status === 'fuzzy'
                      ? '重複候補'
                      : game.status === 'skipped'
                      ? 'スキップ済'
                      : '重複';
                  const note = formatMatchNote(game.match, game.status);

                  return (
                    <tr
                      key={game.key}
                      className={
                        game.selected
                          ? 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                          : 'opacity-55 hover:opacity-85 transition-opacity'
                      }
                    >
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={game.selected}
                          onChange={() => toggleRow(game.key)}
                          className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                          aria-label={`${game.date} を登録対象にする`}
                        />
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold ${statusBadge}`}>
                          {statusLabel}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-200">
                        {game.date.replace('T', ' ')}
                      </td>
                      <td className="px-3 py-2 text-center font-bold text-slate-700 dark:text-slate-200">
                        {game.room === '鳳凰卓' ? '鳳' : '特'}
                        {game.rule === '東風' ? '東' : '南'}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className={`inline-flex items-center justify-center w-5 h-5 rounded-md font-extrabold text-[11px] ${
                            RANK_BADGE[game.rank] ?? ''
                          }`}
                        >
                          {game.rank}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center text-slate-700 dark:text-slate-200">
                        {game.startPoint !== undefined ? (
                          <span className="font-semibold text-indigo-600 dark:text-indigo-300">
                            {game.startDan} {game.startPoint}pt
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[10px]">自動計算</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-purple-600 dark:text-purple-400">
                        R{Math.round(game.ratingAfter)}
                        {game.ratingSource === 'actual' ? (
                          <span className="ml-1 px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-bold">
                            実測
                          </span>
                        ) : (
                          <span className="ml-1 text-[10px] font-normal text-slate-400">(仮)</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400">
                        {note || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {skippedCount > 0 && (
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center justify-end gap-3 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">恒久スキップ記録: {skippedCount}件</span>
            <button
              type="button"
              onClick={() => setShowSkippedList((v) => !v)}
              className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-indigo-600 dark:hover:text-indigo-400 font-semibold"
            >
              <ListFilter size={12} />
              {showSkippedList ? '一覧を閉じる' : '一覧・個別解除'}
            </button>
            <button
              type="button"
              onClick={handleClearSkipped}
              className="underline underline-offset-2 hover:text-rose-500 dark:hover:text-rose-400 font-semibold"
            >
              すべてリセット
            </button>
          </div>

          {showSkippedList && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 p-2.5 space-y-1.5 max-h-52 overflow-y-auto">
              <div className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400 px-1">
                新しい順に表示（最大200件）— × ボタンで1件ずつ解除できます
              </div>
              {skippedKeysList
                .slice(-200)
                .reverse()
                .map((key) => (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-slate-50/90 dark:bg-slate-900/60 text-[11px] text-slate-700 dark:text-slate-200 tabular-nums"
                  >
                    <span className="truncate">{formatSkipKeyLabel(key)}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSkippedKey(key)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 shrink-0"
                      title="このスキップ記録を解除"
                    >
                      <X size={11} /> 解除
                    </button>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
