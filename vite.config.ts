import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

interface SyncResult {
  player: string;
  games: Array<{
    logId: string;
    date: string;
    room: string;
    rule: string;
    rank: number;
    score: number;
  }>;
  addedCount: number;
  fetchedFiles: number;
  skippedCooldown: boolean;
  remainingMinutes: number;
  message: string;
}

interface FetchModule {
  syncTenhouPlayer: (
    playerName: string,
    options?: {
      maxFiles?: number;
      cooldownMinutes?: number;
      intervalMs?: number;
      force?: boolean;
      logger?: (msg: string) => void;
    }
  ) => Promise<SyncResult>;
}

const MAX_SYNC_BODY_BYTES = 4096;
const FORBIDDEN_PLAYER_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function hasControlChars(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}
const LOCAL_HOST_REGEX = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

export function isLocalHostHeader(hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  return LOCAL_HOST_REGEX.test(hostHeader.trim());
}

export function isAllowedSyncRequest(
  headers: Record<string, string | string[] | undefined>
): { ok: true } | { ok: false; status: number; error: string } {
  const hostHeader = typeof headers.host === 'string' ? headers.host.trim() : '';
  if (!isLocalHostHeader(hostHeader)) {
    return { ok: false, status: 403, error: 'ローカル開発ホスト以外からのリクエストは許可されていません。' };
  }

  const secFetchSite =
    typeof headers['sec-fetch-site'] === 'string' ? headers['sec-fetch-site'].trim().toLowerCase() : '';
  if (secFetchSite && secFetchSite !== 'same-origin') {
    return { ok: false, status: 403, error: 'クロスオリジンからの同期リクエストは許可されていません。' };
  }

  const originHeader = typeof headers.origin === 'string' ? headers.origin.trim() : '';
  if (originHeader) {
    try {
      const originUrl = new URL(originHeader);
      const isHttp = originUrl.protocol === 'http:' || originUrl.protocol === 'https:';
      if (!isHttp || originUrl.host.toLowerCase() !== hostHeader.toLowerCase() || !isLocalHostHeader(originUrl.host)) {
        return { ok: false, status: 403, error: '許可されていない Origin からのリクエストです。' };
      }
    } catch {
      return { ok: false, status: 403, error: 'Origin ヘッダーの形式が正しくありません。' };
    }
  }

  const contentTypeRaw =
    typeof headers['content-type'] === 'string' ? headers['content-type'] : '';
  const mimeType = contentTypeRaw.split(';')[0].trim().toLowerCase();
  if (mimeType !== 'application/json') {
    return { ok: false, status: 415, error: 'Content-Type は application/json を指定してください。' };
  }

  return { ok: true };
}

function toSafeClientErrorMessage(err: unknown): string {
  if (!(err instanceof Error)) {
    return '同期中にエラーが発生しました。';
  }
  const msg = err.message;
  if (
    msg.startsWith('プレイヤー名') ||
    msg.startsWith('現在別の同期処理が実行中です') ||
    msg.startsWith('list.cgi の取得に失敗しました') ||
    msg.startsWith('レスポンスサイズが上限')
  ) {
    return msg;
  }
  return '同期中にエラーが発生しました。';
}

function tenhouSyncPlugin(): Plugin {
  return {
    name: 'tenhou-sync-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url || '').split('?')[0];
        if (urlPath !== '/api/tenhou-sync' && urlPath !== '/tenhou-score-manager/api/tenhou-sync') {
          next();
          return;
        }

        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }

        const guard = isAllowedSyncRequest(req.headers);
        if (!guard.ok) {
          res.statusCode = guard.status;
          res.end(JSON.stringify({ error: guard.error }));
          return;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let aborted = false;

        req.on('error', () => {
          aborted = true;
          if (!res.writableEnded) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'リクエストの読み取りに失敗しました。' }));
          }
        });

        req.on('data', (chunk: Buffer) => {
          if (aborted) return;
          totalBytes += chunk.length;
          if (totalBytes > MAX_SYNC_BODY_BYTES) {
            aborted = true;
            if (!res.writableEnded) {
              res.statusCode = 413;
              res.end(JSON.stringify({ error: 'リクエストサイズが大きすぎます。' }));
            }
            req.resume();
            return;
          }
          chunks.push(chunk);
        });

        req.on('end', async () => {
          if (aborted || res.writableEnded) return;

          const body = Buffer.concat(chunks, totalBytes).toString('utf8');
          let player: string;
          try {
            const parsed = JSON.parse(body || '{}') as { player?: unknown };
            player = typeof parsed.player === 'string' ? parsed.player.trim() : '';
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'JSONの形式が正しくありません。' }));
            return;
          }

          if (
            !player ||
            player.length > 32 ||
            FORBIDDEN_PLAYER_KEYS.has(player) ||
            hasControlChars(player)
          ) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'プレイヤー名を正しく入力してください（1〜32文字）。' }));
            return;
          }

          try {
            const modFilePath = path.resolve(server.config.root || process.cwd(), 'scripts', 'fetch-tenhou.mjs');
            const modUrl = pathToFileURL(modFilePath).href;
            const mod = (await import(/* @vite-ignore */ modUrl)) as FetchModule;
            // ローカルWeb API経由のクールダウン迂回を防ぐため force は常に false 固定
            const result = await mod.syncTenhouPlayer(player, {
              maxFiles: 24,
              cooldownMinutes: 30,
              intervalMs: 2500,
              force: false,
              logger: (msg) => console.log(`[tenhou-sync] ${msg}`),
            });
            res.statusCode = 200;
            res.end(JSON.stringify(result));
          } catch (err) {
            console.error('[tenhou-sync] error:', err);
            res.statusCode = 500;
            res.end(JSON.stringify({ error: toSafeClientErrorMessage(err) }));
          }
        });
      });
    },
  };
}

function cspMetaPlugin(): Plugin {
  return {
    name: 'production-csp-meta',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const inlineScriptHashes: string[] = [];
        const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
        let match: RegExpExecArray | null;
        while ((match = scriptRegex.exec(html)) !== null) {
          const attrs = match[1] || '';
          const body = match[2] || '';
          if (/\bsrc\s*=/i.test(attrs)) continue;
          if (!body.trim()) continue;
          const hash = crypto.createHash('sha256').update(body, 'utf8').digest('base64');
          inlineScriptHashes.push(`'sha256-${hash}'`);
        }

        const scriptSrc = ["'self'", ...inlineScriptHashes, 'https://www.googletagmanager.com'].join(' ');
        const csp = [
          "default-src 'self'",
          `script-src ${scriptSrc}`,
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com data:",
          "img-src 'self' data: blob: https://*.google-analytics.com https://*.googletagmanager.com",
          "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ');

        return html.replace(
          /<meta charset="UTF-8" \/>/i,
          `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`
        );
      },
    },
  };
}

export default defineConfig({
  base: '/tenhou-score-manager/',
  plugins: [
    tailwindcss(),
    react(),
    tenhouSyncPlugin(),
    cspMetaPlugin(),
  ],
});
