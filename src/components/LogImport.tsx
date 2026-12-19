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
} from 'lucide-react';

type ImportMode = 'auto' | 'json' | 'text';

interface ParsedGame {
  key: string;
  date: string;
  rank: Rank;
  rule: Rule;
  room: Room;
  startDan: Dan;
  ratingBefore: number;
  ratingAfter: number;
  ratingUnknown: boolean;
  isDuplicate: boolean;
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
  }>;
  addedCount: number;
  fetchedFiles: number;
  skippedCooldown: boolean;
  remainingMinutes: number;
  message: string;
  error?: string;
}

const PLAYER_STORAGE_KEY = 'tenhou_sync_player';

const KANJI_DAN_MAP: Record<string, Dan> = {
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

const RANK_BADGE: Record<number, string> = {
  1: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  2: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  3: 'bg-purple-500/15 text-purple-700 dark:text-purple-300',
  4: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
};

const LOG_REGEX =
  /^(\d)位\s+(?:\d+分\s+)?(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})\s+([三四]?)([般上特鳳])([東南])[^\s]*\s+([一二三四五六七八九十\d]+段)(\d+)pt(?:([+-]?\d+)pt)?\s+(?:R(\d+)\s+)?/;

function normalizeDateKey(raw: string): string {
  const normalized = raw.trim().replace(' ', 'T');
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(normalized);
  if (match) return match[1].replace('T', ' ');
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export default function LogImport() {
  const [mode, setMode] = useState<ImportMode>('auto');
  const [playerName, setPlayerName] = useState(() => localStorage.getItem(PLAYER_STORAGE_KEY) || '');
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedRows, setLastSyncedRows] = useState<ParsedGame[]>([]);

  const [logText, setLogText] = useState('');
  const [parsedGames, setParsedGames] = useState<ParsedGame[]>([]);
  const [sourceName, setSourceName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [importing, setImporting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const settings = useLiveQuery(() => db.settings.get(1));

  const getExistingContext = async () => {
    const allRecords = await db.gameRecords.orderBy('date').toArray();
    const existingDates = new Set(allRecords.map((r) => normalizeDateKey(r.date)));
    const latestRating =
      allRecords.length > 0
        ? allRecords[allRecords.length - 1].rating
        : settings?.currentRating ?? 1500;
    const latestDan: Dan =
      allRecords.length > 0
        ? allRecords[allRecords.length - 1].startDan
        : settings?.currentDan ?? '7段';
    const deltas = settings?.ratingDeltas || { 1: 6, 2: 2, 3: -2, 4: -6 };
    return { existingDates, latestRating, latestDan, deltas };
  };

  const buildParsedFromObjects = async (rawGames: unknown[]) => {
    const { existingDates, latestRating, latestDan, deltas } = await getExistingContext();
    const seenInBatch = new Set<string>();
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

      if (!dateRaw || !roomVal || !ruleVal || !(rankNum >= 1 && rankNum <= 4)) {
        skippedInvalid++;
        return;
      }

      const rank = rankNum as Rank;
      const dateKey = normalizeDateKey(dateRaw);
      const isDuplicate = existingDates.has(dateKey) || seenInBatch.has(dateKey);
      seenInBatch.add(dateKey);

      const hasExplicitRating = typeof g.rating === 'number' && isFinite(g.rating) && g.rating > 0;
      const deltaR = deltas[rank] ?? 0;
      const ratingBefore = hasExplicitRating ? (g.rating as number) - deltaR : runningRating;
      const ratingAfter = hasExplicitRating ? (g.rating as number) : runningRating + deltaR;

      if (!isDuplicate) {
        runningRating = ratingAfter;
      }

      const startDan: Dan =
        typeof g.startDan === 'string' && KANJI_DAN_MAP[g.startDan]
          ? KANJI_DAN_MAP[g.startDan]
          : latestDan;

      tempParsed.push({
        key: `${typeof g.logId === 'string' ? g.logId : dateKey}-${index}`,
        date: dateKey.replace(' ', 'T'),
        rank,
        rule: ruleVal,
        room: roomVal,
        startDan,
        ratingBefore: Math.round(ratingBefore * 10) / 10,
        ratingAfter: Math.round(ratingAfter * 10) / 10,
        ratingUnknown: !hasExplicitRating,
        isDuplicate,
      });
    });

    return { tempParsed, skippedInvalid };
  };

  const handleAutoSync = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = playerName.trim();
    if (!trimmed) {
      setErrorMsg('天鳳のプレイヤー名を入力してください。');
      return;
    }

    localStorage.setItem(PLAYER_STORAGE_KEY, trimmed);
    setSyncing(true);
    setErrorMsg('');
    setSuccessMsg('');
    setLastSyncedRows([]);

    try {
      const res = await fetch('/api/tenhou-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ player: trimmed }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          'ローカル同期APIに接続できませんでした。「npm run dev」で起動中の画面から実行するか、「JSONファイル」タブをご利用ください。'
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
      const newOnes = tempParsed.filter((g) => !g.isDuplicate);
      const dupCount = tempParsed.length - newOnes.length;

      if (newOnes.length > 0) {
        await db.gameRecords.bulkAdd(
          newOnes.map((game) => ({
            date: game.date,
            rank: game.rank,
            rule: game.rule,
            room: game.room,
            startDan: game.startDan,
            rating: game.ratingAfter,
            finalScore: 0,
          }))
        );
        setLastSyncedRows(newOnes);
        setSuccessMsg(`${data.message} 新規 ${newOnes.length} 件を対局履歴に自動登録しました（重複 ${dupCount} 件スキップ）。`);
      } else {
        setSuccessMsg(`${data.message} すべて登録済みでした（重複 ${dupCount} 件スキップ）。`);
      }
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
    const text = await file.text();
    await parseJsonContent(text, file.name);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await handleFileChange(file);
  };

  const handleParseText = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setSourceName('');

    if (!logText.trim()) {
      setErrorMsg('ログテキストを入力してください。');
      setParsedGames([]);
      return;
    }

    const { existingDates, latestRating, deltas } = await getExistingContext();
    const singleLineText = logText
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const preparedText = singleLineText.replace(/(\d+位)/g, '\n$1');
    const rawBlocks = preparedText.split('\n');
    const tempParsed: ParsedGame[] = [];
    let failCount = 0;
    let runningRating = latestRating;

    rawBlocks.forEach((block, index) => {
      const trimmedBlock = block.trim();
      if (!trimmedBlock || !/^\d+位/.test(trimmedBlock)) return;

      const match = trimmedBlock.match(LOG_REGEX);
      if (!match) {
        failCount++;
        return;
      }

      const rank = Number(match[1]) as Rank;
      const dateRaw = match[2];
      const roomChar = match[4];
      const ruleChar = match[5];
      const danRaw = match[6];
      const ratingBeforeRaw = match[9];

      let room: Room | null = null;
      if (roomChar === '特') room = '特上卓';
      if (roomChar === '鳳') room = '鳳凰卓';
      if (!room) {
        failCount++;
        return;
      }

      const rule: Rule = ruleChar === '東' ? '東風' : '東南';
      const startDan: Dan = KANJI_DAN_MAP[danRaw] || '4段';
      const isDuplicate = existingDates.has(dateRaw);
      const ratingUnknown = ratingBeforeRaw === undefined;
      const deltaR = deltas[rank] ?? 0;
      const ratingBefore = ratingUnknown ? runningRating : Number(ratingBeforeRaw);
      const ratingAfter = Math.round((ratingBefore + deltaR) * 10) / 10;

      if (!isDuplicate) runningRating = ratingAfter;

      tempParsed.push({
        key: `${dateRaw}-${index}`,
        date: dateRaw.replace(' ', 'T'),
        rank,
        rule,
        room,
        startDan,
        ratingBefore,
        ratingAfter,
        ratingUnknown,
        isDuplicate,
      });
    });

    if (tempParsed.length === 0) {
      setErrorMsg('天鳳の対局ログを正しく読み込めませんでした。');
      setParsedGames([]);
    } else {
      setParsedGames(tempParsed);
      if (failCount > 0) {
        setErrorMsg(`${failCount} 行は解析不可または未対応の卓（一般・上級）のためスキップされました。`);
      }
    }
  };

  const handleImport = async () => {
    const toImport = parsedGames.filter((g) => !g.isDuplicate);
    if (toImport.length === 0) {
      setErrorMsg('インポート可能な新規対局履歴がありません。');
      return;
    }

    setImporting(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      await db.gameRecords.bulkAdd(
        toImport.map((game) => ({
          date: game.date,
          rank: game.rank,
          rule: game.rule,
          room: game.room,
          startDan: game.startDan,
          rating: game.ratingAfter,
          finalScore: 0,
        }))
      );

      setSuccessMsg(`${toImport.length} 件の新規対局を登録しました！`);
      setLogText('');
      setParsedGames([]);
      setSourceName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err) {
      console.error(err);
      setErrorMsg('データベースへのインポート中にエラーが発生しました。');
    } finally {
      setImporting(false);
    }
  };

  const switchMode = (nextMode: ImportMode) => {
    setMode(nextMode);
    setParsedGames([]);
    setLastSyncedRows([]);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const newGamesCount = parsedGames.filter((g) => !g.isDuplicate).length;
  const duplicateGamesCount = parsedGames.filter((g) => g.isDuplicate).length;

  return (
    <div className="space-y-4">
      {/* モード切替 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap bg-slate-200/80 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-300/60 dark:border-slate-700/60">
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
          <button
            type="button"
            onClick={() => switchMode('text')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              mode === 'text'
                ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Clipboard size={14} /> テキスト貼り付け
          </button>
        </div>
      </div>

      {/* ===== ① 名前入力ワンクリック差分登録 ===== */}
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
              {syncing ? '差分を取得中...' : '差分を取得して登録'}
            </button>
          </form>

          <div className="p-2.5 bg-slate-100/80 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-xl text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
            <Info size={13} className="text-indigo-500 dark:text-indigo-400 shrink-0 mt-0.5" />
            <span>
              ローカル開発サーバー経由で鳳凰卓の公開ログ（<code className="font-mono">scc</code>）から差分のみを低負荷取得します（同時1接続・クールダウン30分・2.5秒間隔・<code className="font-mono">.mjlog</code> 取得なし）。未登録の対局だけを仮Rで自動登録します。
            </span>
          </div>
        </div>
      )}

      {/* ===== ② JSONモード ===== */}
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
            <code className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[11px] font-mono">
              npm run fetch:tenhou -- --player あなたのID
            </code>{' '}
            で出力されたファイルを読み込みます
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

      {/* ===== ③ テキストモード ===== */}
      {mode === 'text' && (
        <div className="space-y-3">
          <textarea
            value={logText}
            onChange={(e) => setLogText(e.target.value)}
            placeholder={`【貼り付けログの例】\n4位 13分 2026-05-27 18:13 四特東喰赤速 五段510pt-70pt R1908 PlayerA(+48.7)...`}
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

      {/* 自動登録した直近データ一覧 */}
      {mode === 'auto' && lastSyncedRows.length > 0 && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 max-h-56 overflow-y-auto">
          <table className="w-full text-xs text-left whitespace-nowrap tabular-nums">
            <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800/95 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
              <tr>
                <th className="px-3 py-2 text-center">状態</th>
                <th className="px-3 py-2">日時</th>
                <th className="px-3 py-2 text-center">卓</th>
                <th className="px-3 py-2 text-center">順位</th>
                <th className="px-3 py-2 text-right">仮R</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
              {lastSyncedRows.map((game) => (
                <tr key={game.key}>
                  <td className="px-3 py-2 text-center">
                    <span className="inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      登録済
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{game.date.replace('T', ' ')}</td>
                  <td className="px-3 py-2 text-center font-bold text-slate-700 dark:text-slate-200">
                    {game.room === '鳳凰卓' ? '鳳' : '特'}
                    {game.rule === '東風' ? '東' : '南'}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <span className={`inline-flex items-center justify-center w-5 h-5 rounded-md font-extrabold text-[11px] ${RANK_BADGE[game.rank] ?? ''}`}>
                      {game.rank}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-purple-600 dark:text-purple-400">
                    R{game.ratingAfter.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* JSON / テキスト 手動プレビュー */}
      {parsedGames.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
              解析結果: <strong className="text-emerald-600 dark:text-emerald-400">新規 {newGamesCount}件</strong> / 重複 {duplicateGamesCount}件
            </div>
            <button
              type="button"
              onClick={handleImport}
              disabled={importing || newGamesCount === 0}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                importing || newGamesCount === 0
                  ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm'
              }`}
            >
              <ArrowDownToLine size={14} />
              {importing ? '登録中...' : `${newGamesCount} 件の新規対局を登録`}
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-700/70 bg-white/95 dark:bg-slate-950/70 max-h-64 overflow-y-auto">
            <table className="w-full text-xs text-left whitespace-nowrap tabular-nums">
              <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800/95 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                <tr>
                  <th className="px-3 py-2 text-center">状態</th>
                  <th className="px-3 py-2">日時</th>
                  <th className="px-3 py-2 text-center">卓</th>
                  <th className="px-3 py-2 text-center">順位</th>
                  <th className="px-3 py-2 text-right">仮変動後R</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/60">
                {parsedGames.map((game) => (
                  <tr
                    key={game.key}
                    className={game.isDuplicate ? 'opacity-45' : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'}
                  >
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          game.isDuplicate
                            ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}
                      >
                        {game.isDuplicate ? '重複' : '新規'}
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
                      <span className={`inline-flex items-center justify-center w-5 h-5 rounded-md font-extrabold text-[11px] ${RANK_BADGE[game.rank] ?? ''}`}>
                        {game.rank}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-purple-600 dark:text-purple-400">
                      R{game.ratingAfter.toFixed(1)}
                      {game.ratingUnknown && (
                        <span className="ml-1 text-[10px] font-normal text-slate-400">(仮)</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
