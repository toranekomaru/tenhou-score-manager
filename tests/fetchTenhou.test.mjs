import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import {
  parseListCgi,
  parseSccHtml,
  safeGunzipToUtf8,
  syncTenhouPlayer,
  validatePlayerName,
} from '../scripts/fetch-tenhou.mjs';
import { loadTsModule } from './helpers/loadTs.mjs';

test('parseSccHtml: 四鳳のみ抽出し順位とスコアを正確に算出する', () => {
  const html = [
    '18:15 | 25 | 四鳳南喰赤－ | <a href="http://tenhou.net/0/?log=2026121918gm-00a9-0000-abcd">牌譜</a> | PlayerA(+48.2) PlayerB(+12.0) PlayerC(-18.2) PlayerD(-42.0)',
    '19:00 | 12 | 三鳳南喰赤－ | <a href="http://tenhou.net/0/?log=2026121919gm-00b9-0000-efgh">牌譜</a> | PlayerA(+30.0) PlayerB(+5.0) PlayerC(-35.0)',
  ].join('<br>\n');

  const res = parseSccHtml(html, 'PlayerA', '2026-12-19');
  assert.equal(res.length, 1);
  assert.equal(res[0].logId, '2026121918gm-00a9-0000-abcd');
  assert.equal(res[0].room, '鳳凰卓');
  assert.equal(res[0].rule, '東南');
  assert.equal(res[0].rank, 1);
  assert.equal(res[0].score, 48.2);
});

test('validatePlayerName: プロトタイプキーや制御文字・文字数超過を拒否する', () => {
  assert.equal(validatePlayerName(' PlayerA '), 'PlayerA');
  assert.throws(() => validatePlayerName('__proto__'));
  assert.throws(() => validatePlayerName('constructor'));
  assert.throws(() => validatePlayerName('prototype'));
  assert.throws(() => validatePlayerName('abc\ndef'));
  assert.throws(() => validatePlayerName('a'.repeat(33)));
});

test('parseListCgi: 厳格なsccファイル名のみ許可しトラバーサル等を除外する', () => {
  const text = [
    "{file:'scc2026121918.html.gz',size:2048}",
    "{file:'scc20261219.html',size:1024}",
    "{file:'scc/../secret.html.gz',size:999}",
    "{file:'scc2026121918.html?foo=1',size:999}",
    "{file:'__proto__',size:999}",
  ].join(',\n');

  const entries = parseListCgi(text);
  assert.deepEqual(entries, [
    { file: 'scc2026121918.html.gz', size: 2048 },
    { file: 'scc20261219.html', size: 1024 },
  ]);
});

test('safeGunzipToUtf8: 展開サイズ上限を超えるgzipボム相当データを拒否する', () => {
  const big = Buffer.alloc(64 * 1024, 'A');
  const gz = zlib.gzipSync(big);
  assert.throws(() => safeGunzipToUtf8(gz, 1024));
  assert.equal(safeGunzipToUtf8(gz, 128 * 1024).length, big.length);
});

test('syncTenhouPlayer: プロトタイプ汚染を防ぎ安全に状態保存できる', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tenhou-sec-'));
  const statePath = path.join(tmpDir, 'state.json');
  const outPath = path.join(tmpDir, 'out.json');

  try {
    await assert.rejects(() =>
      syncTenhouPlayer('__proto__', { statePath, out: outPath, intervalMs: 0 })
    );

    const html =
      '18:15 | 25 | 四鳳南喰赤－ | <a href="http://tenhou.net/0/?log=2026121918gm-00a9-0000-abcd">牌譜</a> | PlayerA(+48.2) PlayerB(+12.0) PlayerC(-18.2) PlayerD(-42.0)';
    const gz = zlib.gzipSync(Buffer.from(html, 'utf8'));

    const fetchImpl = async (url) => {
      if (String(url).includes('list.cgi')) {
        const body = "{file:'scc2026121918.html.gz',size:" + gz.length + '}';
        return new Response(body, { status: 200 });
      }
      return new Response(gz, { status: 200 });
    };

    const res = await syncTenhouPlayer('PlayerA', {
      statePath,
      out: outPath,
      intervalMs: 0,
      cooldownMinutes: 0,
      fetchImpl,
    });
    assert.equal(res.addedCount, 1);
    assert.equal(Object.prototype['scc2026121918.html.gz'], undefined);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('vite.config.ts isAllowedSyncRequest: CSRF・外部Origin・非JSON・外部Hostを遮断する', () => {
  const viteCfg = loadTsModule('vite.config.ts', {
    mocks: {
      vite: { defineConfig: (c) => c },
      '@vitejs/plugin-react': { __esModule: true, default: () => ({ name: 'react-mock' }) },
      '@tailwindcss/vite': { __esModule: true, default: () => ({ name: 'tw-mock' }) },
    },
  });

  // 正常な同一オリジン JSON リクエスト
  assert.deepEqual(
    viteCfg.isAllowedSyncRequest({
      host: 'localhost:5173',
      origin: 'http://localhost:5173',
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json; charset=utf-8',
    }),
    { ok: true }
  );

  // Simple Request CSRF (Content-Type: text/plain) を遮断
  const simpleCsrf = viteCfg.isAllowedSyncRequest({
    host: 'localhost:5173',
    origin: 'http://localhost:5173',
    'sec-fetch-site': 'same-origin',
    'content-type': 'text/plain',
  });
  assert.equal(simpleCsrf.ok, false);
  assert.equal(simpleCsrf.status, 415);

  // 外部 Origin を遮断
  const crossOrigin = viteCfg.isAllowedSyncRequest({
    host: 'localhost:5173',
    origin: 'https://evil.example',
    'sec-fetch-site': 'cross-site',
    'content-type': 'application/json',
  });
  assert.equal(crossOrigin.ok, false);
  assert.equal(crossOrigin.status, 403);

  // 非ローカル Host（LAN 公開や DNS Rebinding）を遮断
  const remoteHost = viteCfg.isAllowedSyncRequest({
    host: '192.168.1.50:5173',
    origin: 'http://192.168.1.50:5173',
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
  });
  assert.equal(remoteHost.ok, false);
  assert.equal(remoteHost.status, 403);
});
