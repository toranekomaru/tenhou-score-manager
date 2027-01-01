import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryLocalStorage, loadTsModule } from './helpers/loadTs.mjs';

global.localStorage = createMemoryLocalStorage();

let mockGames = [];
let mockSettings = {
  id: 1,
  currentDan: '4段',
  currentPoint: 800,
  currentRating: 1800,
  ratingDeltas: { 1: 6, 2: 2, 3: -2, 4: -6 },
};
let nextId = 1;

const mockDb = {
  gameRecords: {
    clear: async () => { mockGames = []; },
    bulkAdd: async (rows) => { for (const r of rows) mockGames.push({ ...r, id: nextId++ }); },
    toArray: async () => [...mockGames],
    orderBy: () => ({ toArray: async () => [...mockGames].sort((a, b) => a.date.localeCompare(b.date)) }),
  },
  settings: {
    get: async () => ({ ...mockSettings }),
    put: async (val) => { mockSettings = { ...val }; },
  },
  transaction: async (_m, _t1, _t2, fn) => fn(),
};

const backup = loadTsModule('src/utils/backup.ts', {
  mocks: { 'db/db.ts': { db: mockDb } },
});

test('buildBackupSnapshot / parseBackupJson / restoreBackupData: 完全復元と差分追加', async () => {
  localStorage.clear();
  localStorage.setItem('tenhou_import_skipped_keys_v1', JSON.stringify(['log:k1']));
  localStorage.setItem('tenhou_goal_tracker_v1', JSON.stringify({ targetDan: '9段', targetRating: 2100, targetDate: '', monthlyGameGoal: 50 }));

  const snap = backup.buildBackupSnapshot(
    [
      {
        id: 10, date: '2026-12-19T22:00', rank: 1, finalScore: 40000, rule: '東南', room: '鳳凰卓',
        startDan: '7段', startPoint: 1500, ratingBefore: 2010, rating: 2018, logId: 'log-1',
        memo: 'メモ', gameIndex: 1, delta: 90,
      },
    ],
    { id: 1, currentDan: '7段', currentPoint: 1400, currentRating: 2000, ratingDeltas: { 1: 7, 2: 2, 3: -2, 4: -7 } }
  );

  assert.equal('gameIndex' in snap.gameRecords[0], false);
  assert.equal(snap.gameRecords[0].memo, 'メモ');

  const parsed = backup.parseBackupJson(JSON.stringify(snap));
  assert.equal(parsed.ok, true);

  // fetch-tenhou.mjs 誤投入ガイド確認
  const wrongJson = backup.parseBackupJson(JSON.stringify({ games: [{ date: '2026-01-01T10:00' }] }));
  assert.equal(wrongJson.ok, false);
  assert.match(wrongJson.error, /fetch-tenhou\.mjs/);

  // 完全復元
  localStorage.clear();
  mockGames = [{ id: 1, date: '2025-01-01T00:00', rank: 4, finalScore: 0, rule: '東南', room: '特上卓', startDan: '4段', rating: 1700 }];
  const r1 = await backup.restoreBackupData(parsed.data, { mode: 'replace', restoreSkippedKeys: true, restoreGoals: true });
  assert.equal(r1.addedRecords, 1);
  assert.equal(mockGames.length, 1);
  assert.equal(mockSettings.currentDan, '7段');

  // 差分追加（重複スキップ）
  const r2 = await backup.restoreBackupData(parsed.data, { mode: 'merge', overwriteSettingsInMerge: false });
  assert.equal(r2.addedRecords, 0);
  assert.equal(r2.skippedDuplicateRecords, 1);
});

test('sanitizeGameRecord / parseBackupJson: 不正日時・禁止プレイヤー名・文字数/件数上限を防御する', () => {
  // 数式文字列や実在しない日付は拒否
  assert.equal(
    backup.sanitizeGameRecord({
      date: '=HYPERLINK("https://evil.example")',
      rank: 1,
      rule: '東南',
      room: '鳳凰卓',
      rating: 2000,
    }),
    null
  );
  assert.equal(
    backup.sanitizeGameRecord({
      date: '2026-02-30T10:00',
      rank: 1,
      rule: '東南',
      room: '鳳凰卓',
      rating: 2000,
    }),
    null
  );

  // メモとlogIdの制御文字除去＆上限クランプ
  const sanitized = backup.sanitizeGameRecord({
    date: '2026-12-19T22:00',
    rank: 2,
    rule: '東南',
    room: '鳳凰卓',
    rating: 2000,
    logId: 'abc\x00\x07def' + 'x'.repeat(200),
    memo: 'hello\0world' + 'あ'.repeat(2500),
  });
  assert.ok(sanitized);
  assert.equal(sanitized.logId.length, 128);
  assert.equal(sanitized.logId.startsWith('abcdef'), true);
  assert.equal(sanitized.memo.length, 2000);
  assert.equal(sanitized.memo.includes('\0'), false);

  // 禁止プレイヤーキー(__proto__)はpreferencesから除外
  const parsed = backup.parseBackupJson(
    JSON.stringify({
      format: backup.BACKUP_FORMAT,
      schemaVersion: 1,
      gameRecords: [],
      preferences: { syncPlayer: '__proto__' },
    })
  );
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.preferences.syncPlayer, undefined);

  // レコード件数上限超過を拒否
  const tooMany = {
    format: backup.BACKUP_FORMAT,
    schemaVersion: 1,
    gameRecords: new Array(backup.MAX_BACKUP_RECORD_COUNT + 1).fill(null),
  };
  const tooManyRes = backup.parseBackupJson(JSON.stringify(tooMany));
  assert.equal(tooManyRes.ok, false);
});
