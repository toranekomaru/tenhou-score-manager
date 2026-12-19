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

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Method Not Allowed' }));
          return;
        }

        let body = '';
        let tooLarge = false;
        req.on('data', (chunk: Buffer) => {
          body += chunk.toString('utf8');
          if (body.length > 4096) {
            tooLarge = true;
            req.destroy();
          }
        });

        req.on('end', async () => {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          if (tooLarge) {
            res.statusCode = 413;
            res.end(JSON.stringify({ error: 'リクエストサイズが大きすぎます。' }));
            return;
          }

          let player = '';
          let force = false;
          try {
            const parsed = JSON.parse(body || '{}') as { player?: unknown; force?: unknown };
            player = typeof parsed.player === 'string' ? parsed.player.trim() : '';
            force = Boolean(parsed.force);
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'JSONの形式が正しくありません。' }));
            return;
          }

          if (!player || player.length > 32) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'プレイヤー名を正しく入力してください（1〜32文字）。' }));
            return;
          }

          try {
            const modFilePath = path.resolve(server.config.root || process.cwd(), 'scripts', 'fetch-tenhou.mjs');
            const modUrl = pathToFileURL(modFilePath).href;
            const mod = (await import(/* @vite-ignore */ modUrl)) as FetchModule;
            const result = await mod.syncTenhouPlayer(player, {
              maxFiles: 24,
              cooldownMinutes: 30,
              intervalMs: 2500,
              force,
              logger: (msg) => console.log(`[tenhou-sync] ${msg}`),
            });
            res.statusCode = 200;
            res.end(JSON.stringify(result));
          } catch (err) {
            res.statusCode = 500;
            const message = err instanceof Error ? err.message : '同期中にエラーが発生しました。';
            res.end(JSON.stringify({ error: message }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  base: '/tenhou-score-manager/',
  plugins: [
    tailwindcss(),
    react(),
    tenhouSyncPlugin(),
  ],
});