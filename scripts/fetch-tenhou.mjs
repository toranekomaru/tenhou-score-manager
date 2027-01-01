import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const LIST_URL = 'https://tenhou.net/sc/raw/list.cgi';
const DAT_BASE_URL = 'https://tenhou.net/sc/raw/dat/';
const USER_AGENT = 'tenhou-manager-local-fetcher/1.0 (personal-use; 1-session; low-frequency)';

const DEFAULT_COOLDOWN_MINUTES = 30;
const DEFAULT_MAX_FILES = 24;
const DEFAULT_INTERVAL_MS = 2500;

export const FETCH_TIMEOUT_MS = 15_000;
export const MAX_LIST_BYTES = 5 * 1024 * 1024;
export const MAX_DAT_COMPRESSED_BYTES = 10 * 1024 * 1024;
export const MAX_DAT_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;

const MAX_PLAYER_NAME_LENGTH = 32;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;
const VALID_SCC_FILE_REGEX = /^scc\d{8,12}\.html(?:\.gz)?$/;

const ROOT_DIR = process.cwd();
const STATE_PATH = path.join(ROOT_DIR, '.tenhou-fetch-state.json');
const OUTPUT_PATH = path.join(ROOT_DIR, 'exports', 'tenhou-games.json');
const CONFIG_PATH = path.join(ROOT_DIR, 'scripts', 'fetch-config.json');

// 同時実行を絶対させないためのプロセス内ロック
let isSyncRunning = false;

export function validatePlayerName(playerName) {
  const trimmed = String(playerName || '').trim();
  if (!trimmed || trimmed.length > MAX_PLAYER_NAME_LENGTH) {
    throw new Error('プレイヤー名を正しく入力してください（1〜32文字）。');
  }
  if (FORBIDDEN_KEYS.has(trimmed) || CONTROL_CHAR_REGEX.test(trimmed)) {
    throw new Error('プレイヤー名に使用できない文字列が含まれています。');
  }
  return trimmed;
}

function toSafeNullProtoRecord(raw) {
  const out = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return out;
  }
  for (const key of Object.keys(raw)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    out[key] = raw[key];
  }
  return out;
}

function normalizeFilesByPlayer(raw) {
  const outer = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return outer;
  }
  for (const playerKey of Object.keys(raw)) {
    if (FORBIDDEN_KEYS.has(playerKey)) continue;
    const entry = raw[playerKey];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const inner = Object.create(null);
    for (const fileKey of Object.keys(entry)) {
      if (FORBIDDEN_KEYS.has(fileKey) || !VALID_SCC_FILE_REGEX.test(fileKey)) continue;
      const sizeVal = Number(entry[fileKey]);
      if (Number.isSafeInteger(sizeVal) && sizeVal >= 0) {
        inner[fileKey] = sizeVal;
      }
    }
    outer[playerKey] = inner;
  }
  return outer;
}

async function readResponseBufferWithLimit(res, maxBytes) {
  const contentLengthHeader = res.headers?.get?.('content-length');
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      try {
        await res.body?.cancel?.();
      } catch {
        // ignore cancel error
      }
      throw new Error(`レスポンスサイズが上限（${maxBytes} bytes）を超えました。`);
    }
  }

  if (res.body && typeof res.body[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    let total = 0;
    for await (const chunk of res.body) {
      const bufChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += bufChunk.length;
      if (total > maxBytes) {
        try {
          await res.body?.cancel?.();
        } catch {
          // ignore cancel error
        }
        throw new Error(`レスポンスサイズが上限（${maxBytes} bytes）を超えました。`);
      }
      chunks.push(bufChunk);
    }
    return Buffer.concat(chunks, total);
  }

  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) {
    throw new Error(`レスポンスサイズが上限（${maxBytes} bytes）を超えました。`);
  }
  return buf;
}

export function safeGunzipToUtf8(buf, maxOutputLength = MAX_DAT_UNCOMPRESSED_BYTES) {
  return zlib.gunzipSync(buf, { maxOutputLength }).toString('utf8');
}

function parseArgs(argv) {
  const args = {
    player: process.env.TENHOU_PLAYER || '',
    maxFiles: DEFAULT_MAX_FILES,
    cooldownMinutes: DEFAULT_COOLDOWN_MINUTES,
    intervalMs: DEFAULT_INTERVAL_MS,
    force: false,
    testFile: '',
    testDate: '',
    out: OUTPUT_PATH,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--player' && argv[i + 1]) args.player = argv[++i];
    else if (a === '--max-files' && argv[i + 1]) args.maxFiles = Math.max(1, Number(argv[++i]) || DEFAULT_MAX_FILES);
    else if (a === '--cooldown' && argv[i + 1]) args.cooldownMinutes = Math.max(0, Number(argv[++i]) || DEFAULT_COOLDOWN_MINUTES);
    else if (a === '--interval' && argv[i + 1]) args.intervalMs = Math.max(1000, Number(argv[++i]) || DEFAULT_INTERVAL_MS);
    else if (a === '--force') args.force = true;
    else if (a === '--test-file' && argv[i + 1]) args.testFile = argv[++i];
    else if (a === '--test-date' && argv[i + 1]) args.testDate = argv[++i];
    else if (a === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
    else if (a === '--help' || a === '-h') {
      console.log(`
天鳳 鳳凰卓公開ログ(scc) 低負荷・差分収集スクリプト

使い方:
  node scripts/fetch-tenhou.mjs --player <プレイヤー名> [オプション]

オプション:
  --player <名前>     抽出対象の天鳳プレイヤー名（環境変数 TENHOU_PLAYER または scripts/fetch-config.json でも指定可）
  --max-files <数>    1回の実行で取得する最大ファイル数（既定: ${DEFAULT_MAX_FILES}）
  --cooldown <分>     前回実行からの最小待機時間（既定: ${DEFAULT_COOLDOWN_MINUTES}分）
  --interval <ms>     各ファイル取得の間隔（既定: ${DEFAULT_INTERVAL_MS}ms、最小: 1000ms）
  --out <パス>        出力先JSONパス（既定: exports/tenhou-games.json）
  --force             クールダウンを無視して実行（手動確認時のみ）
  --test-file <パス>  ローカルのscc HTMLファイルを使って外部通信なしでパース検証
`);
      process.exit(0);
    }
  }

  if (!args.player && fs.existsSync(CONFIG_PATH)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      if (typeof cfg.player === 'string') args.player = cfg.player.trim();
    } catch {
      // ignore invalid config
    }
  }

  return args;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeHtmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJsonSafe(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function extractDateFromFileName(fileName) {
  const m = /scc(\d{4})(\d{2})(\d{2})/.exec(fileName);
  if (!m) return '';
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function extractDateFromLogId(logId) {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(logId);
  if (!m) return '';
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function parseListCgi(text) {
  const entries = [];
  const regex = /file\s*:\s*['"]([^'"]+)['"]\s*,\s*size\s*:\s*(\d+)/g;
  let m;
  while ((m = regex.exec(text)) !== null) {
    const file = m[1];
    const size = Number(m[2]);
    if (VALID_SCC_FILE_REGEX.test(file) && Number.isSafeInteger(size) && size >= 0) {
      entries.push({ file, size });
    }
  }
  return entries;
}

export function parseSccHtml(html, playerName, fallbackDate = '') {
  const results = [];
  const lines = html.split(/<br\s*\/?>|\r?\n/i);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || !line.includes('log=')) continue;

    const plainParts = line.split('|').map((p) => p.trim());
    if (plainParts.length < 4) continue;

    const timeMatch = /(\d{2}:\d{2})/.exec(plainParts[0]);
    if (!timeMatch) continue;
    const timeStr = timeMatch[1];

    const modeStr = plainParts[2];
    if (!modeStr.startsWith('四鳳')) continue;
    const rule = modeStr.includes('東') ? '東風' : modeStr.includes('南') ? '東南' : null;
    if (!rule) continue;

    const logIdMatch = /log=([0-9a-zA-Z-]+)/.exec(line);
    if (!logIdMatch) continue;
    const logId = logIdMatch[1];

    const playersRaw = decodeHtmlEntities(plainParts.slice(4).join('|').replace(/<[^>]+>/g, '').trim());
    if (!playersRaw) continue;

    const playerEntries = [];
    const playerRegex = /([^\s()]+)\(([+-]?\d+(?:\.\d+)?)\)/g;
    let pm;
    let order = 0;
    while ((pm = playerRegex.exec(playersRaw)) !== null) {
      playerEntries.push({
        name: pm[1],
        score: Number(pm[2]),
        order: order++,
      });
    }
    if (playerEntries.length !== 4) continue;

    const targetIndex = playerEntries.findIndex((p) => p.name === playerName);
    if (targetIndex === -1) continue;

    const ranked = [...playerEntries].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.order - b.order;
    });
    const rank = ranked.findIndex((p) => p.name === playerName) + 1;
    const score = playerEntries[targetIndex].score;

    const datePart = fallbackDate || extractDateFromLogId(logId);
    if (!datePart) continue;

    results.push({
      logId,
      date: `${datePart}T${timeStr}`,
      room: '鳳凰卓',
      rule,
      rank,
      score,
    });
  }

  return results;
}

function mergeAndSaveGames(outPath, playerName, newGames) {
  const existing = readJsonSafe(outPath, { schemaVersion: 1, player: playerName, games: [] });
  const map = new Map();
  // 別プレイヤーのキャッシュが混ざらないよう、player一致分のみ保持
  if (existing && typeof existing === 'object' && existing.player === playerName && Array.isArray(existing.games)) {
    for (const g of existing.games) {
      if (g && g.logId) map.set(g.logId, g);
    }
  }
  let added = 0;
  for (const g of newGames) {
    if (!map.has(g.logId)) {
      map.set(g.logId, g);
      added++;
    }
  }
  const merged = Array.from(map.values()).sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.logId.localeCompare(b.logId);
  });

  writeJsonSafe(outPath, {
    schemaVersion: 1,
    player: playerName,
    updatedAt: new Date().toISOString(),
    games: merged,
  });

  return { added, total: merged.length, games: merged };
}

/**
 * 画面（Viteローカルミドルウェア）やCLIから呼び出せる同期関数
 * 安全ガード: 同時1実行・クールダウン(既定30分)・ETag/If-Modified-Since・サイズ差分スキップ・ウェイト(2.5s)・タイムアウト・展開サイズ上限
 */
export async function syncTenhouPlayer(playerName, options = {}) {
  const trimmedPlayer = validatePlayerName(playerName);

  if (isSyncRunning) {
    throw new Error('現在別の同期処理が実行中です。完了までお待ちください。');
  }

  const maxFiles = Math.max(1, Number(options.maxFiles) || DEFAULT_MAX_FILES);
  const cooldownMinutes = options.cooldownMinutes !== undefined ? Math.max(0, Number(options.cooldownMinutes)) : DEFAULT_COOLDOWN_MINUTES;
  const intervalMs = options.intervalMs !== undefined ? Math.max(0, Number(options.intervalMs)) : DEFAULT_INTERVAL_MS;
  const effectiveIntervalMs = typeof options.fetchImpl === 'function' ? intervalMs : Math.max(1000, intervalMs || DEFAULT_INTERVAL_MS);
  const force = Boolean(options.force);
  const outPath = options.out ? path.resolve(options.out) : OUTPUT_PATH;
  const statePath = options.statePath ? path.resolve(options.statePath) : STATE_PATH;
  const fetchFn = typeof options.fetchImpl === 'function' ? options.fetchImpl : fetch;
  const timeoutMs = Math.max(1000, Number(options.timeoutMs) || FETCH_TIMEOUT_MS);
  const log = typeof options.logger === 'function' ? options.logger : () => {};

  isSyncRunning = true;
  try {
    const rawState = readJsonSafe(statePath, {
      lastRunAt: 0,
      listEtag: '',
      listLastModified: '',
      filesByPlayer: {},
    });
    const state = {
      lastRunAt: Number(rawState?.lastRunAt) || 0,
      listEtag: typeof rawState?.listEtag === 'string' ? rawState.listEtag : '',
      listLastModified: typeof rawState?.listLastModified === 'string' ? rawState.listLastModified : '',
      lastPlayer: typeof rawState?.lastPlayer === 'string' ? rawState.lastPlayer : '',
      filesByPlayer: normalizeFilesByPlayer(rawState?.filesByPlayer),
    };

    const existingCache = readJsonSafe(outPath, { schemaVersion: 1, player: '', games: [] });
    const cachedGames =
      existingCache && typeof existingCache === 'object' && existingCache.player === trimmedPlayer && Array.isArray(existingCache.games)
        ? existingCache.games
        : [];

    const now = Date.now();
    const cooldownMs = cooldownMinutes * 60 * 1000;
    const isSamePlayer = state.lastPlayer === trimmedPlayer;

    // 同一プレイヤーでのクールダウン中は天鳳サーバーへアクセスせずキャッシュのみ返す
    if (!force && isSamePlayer && state.lastRunAt && now - state.lastRunAt < cooldownMs) {
      const remainingMinutes = Math.ceil((cooldownMs - (now - state.lastRunAt)) / 60000);
      return {
        player: trimmedPlayer,
        games: cachedGames,
        addedCount: 0,
        fetchedFiles: 0,
        skippedCooldown: true,
        remainingMinutes,
        message: `クールダウン中のためサーバー通信をスキップしました（次回取得まで約 ${remainingMinutes} 分）。`,
      };
    }

    const playerFiles = toSafeNullProtoRecord(state.filesByPlayer[trimmedPlayer]);
    const listHeaders = { 'User-Agent': USER_AGENT };
    // 別プレイヤー切り替え時は list.cgi の最新一覧を確実に読むため If-None-Match を使わない
    if (isSamePlayer && state.listEtag) listHeaders['If-None-Match'] = state.listEtag;
    if (isSamePlayer && state.listLastModified) listHeaders['If-Modified-Since'] = state.listLastModified;

    log('ログ一覧を確認中 (同時接続: 1)...');
    const listRes = await fetchFn(LIST_URL, {
      headers: listHeaders,
      signal: AbortSignal.timeout(timeoutMs),
    });
    state.lastRunAt = now;
    state.lastPlayer = trimmedPlayer;

    if (listRes.status === 304) {
      writeJsonSafe(statePath, state);
      return {
        player: trimmedPlayer,
        games: cachedGames,
        addedCount: 0,
        fetchedFiles: 0,
        skippedCooldown: false,
        remainingMinutes: 0,
        message: '公開ログ一覧に更新はありませんでした（304 Not Modified）。',
      };
    }

    if (!listRes.ok) {
      writeJsonSafe(statePath, state);
      throw new Error(`list.cgi の取得に失敗しました: HTTP ${listRes.status}`);
    }

    state.listEtag = listRes.headers?.get?.('etag') || state.listEtag;
    state.listLastModified = listRes.headers?.get?.('last-modified') || state.listLastModified;

    const listBuf = await readResponseBufferWithLimit(listRes, MAX_LIST_BYTES);
    const listText = listBuf.toString('utf8');
    const entries = parseListCgi(listText);
    if (entries.length === 0) {
      writeJsonSafe(statePath, state);
      return {
        player: trimmedPlayer,
        games: cachedGames,
        addedCount: 0,
        fetchedFiles: 0,
        skippedCooldown: false,
        remainingMinutes: 0,
        message: '対象の公開ログファイル(scc)が見つかりませんでした。',
      };
    }

    const targets = entries.filter((e) => playerFiles[e.file] !== e.size);
    if (targets.length === 0) {
      writeJsonSafe(statePath, state);
      return {
        player: trimmedPlayer,
        games: cachedGames,
        addedCount: 0,
        fetchedFiles: 0,
        skippedCooldown: false,
        remainingMinutes: 0,
        message: '新しく更新されたログファイルはありませんでした。',
      };
    }

    const toFetch = targets.slice(-maxFiles);
    log(`更新あり: ${targets.length} 件（今回は上限 ${toFetch.length} 件を ${effectiveIntervalMs}ms 間隔で取得）`);

    const foundGames = [];
    let fetchedFiles = 0;

    for (let i = 0; i < toFetch.length; i++) {
      const entry = toFetch[i];
      if (effectiveIntervalMs > 0) {
        await sleep(effectiveIntervalMs);
      }

      const url = `${DAT_BASE_URL}${encodeURIComponent(entry.file)}`;
      log(`[${i + 1}/${toFetch.length}] 取得中: ${entry.file} (${entry.size} bytes)`);

      const res = await fetchFn(url, {
        headers: { 'User-Agent': USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        log(`  -> スキップ (HTTP ${res.status})`);
        continue;
      }

      fetchedFiles++;
      const buf = await readResponseBufferWithLimit(res, MAX_DAT_COMPRESSED_BYTES);
      const html = entry.file.endsWith('.gz')
        ? safeGunzipToUtf8(buf, MAX_DAT_UNCOMPRESSED_BYTES)
        : buf.toString('utf8');
      const fallbackDate = extractDateFromFileName(entry.file);
      const games = parseSccHtml(html, trimmedPlayer, fallbackDate);

      if (games.length > 0) {
        log(`  -> ${games.length} 戦を検出`);
        foundGames.push(...games);
      }

      playerFiles[entry.file] = entry.size;
    }

    state.filesByPlayer[trimmedPlayer] = playerFiles;
    writeJsonSafe(statePath, state);

    const { added, total, games } = mergeAndSaveGames(outPath, trimmedPlayer, foundGames);
    return {
      player: trimmedPlayer,
      games,
      addedCount: added,
      fetchedFiles,
      skippedCooldown: false,
      remainingMinutes: 0,
      message: `${fetchedFiles} ファイルを確認し、新規 ${added} 戦を検出しました（キャッシュ累計 ${total} 戦）。`,
    };
  } finally {
    isSyncRunning = false;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (!args.player) {
    console.error('エラー: プレイヤー名が指定されていません。');
    console.error('例: npm run fetch:tenhou -- --player あなたの天鳳ID');
    console.error('または scripts/fetch-config.json に { "player": "あなたの天鳳ID" } を作成してください。');
    process.exit(1);
  }

  const validPlayer = validatePlayerName(args.player);

  if (args.testFile) {
    const absPath = path.resolve(args.testFile);
    const raw = fs.readFileSync(absPath);
    const html = absPath.endsWith('.gz')
      ? safeGunzipToUtf8(raw, MAX_DAT_UNCOMPRESSED_BYTES)
      : raw.toString('utf8');
    const fallbackDate = args.testDate || extractDateFromFileName(path.basename(absPath));
    const found = parseSccHtml(html, validPlayer, fallbackDate);
    console.log(`[TEST] 解析完了: ${found.length} 件一致（player=${validPlayer}）`);
    console.log(JSON.stringify(found, null, 2));
    return;
  }

  const res = await syncTenhouPlayer(validPlayer, {
    maxFiles: args.maxFiles,
    cooldownMinutes: args.cooldownMinutes,
    intervalMs: args.intervalMs,
    force: args.force,
    out: args.out,
    logger: (msg) => console.log(msg),
  });
  console.log(res.message);
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('fetch-tenhou.mjs')) {
  main().catch((err) => {
    console.error('実行エラー:', err?.message || err);
    process.exit(1);
  });
}
