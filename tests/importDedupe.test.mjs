import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryLocalStorage, loadTsModule } from './helpers/loadTs.mjs';

global.localStorage = createMemoryLocalStorage();
const dedupe = loadTsModule('src/utils/importDedupe.ts');

test('classifyDuplicate: 手入力ズレは検出しつつ東風連戦等の誤爆を防止', () => {
  assert.equal(dedupe.DEFAULT_FUZZY_MINUTES, 25);
  const existing = dedupe.buildExistingIndex([
    { date: '2026-05-27T18:20', rank: 2, finalScore: 0, rule: '東風', room: '特上卓', startDan: '5段', rating: 1900 },
    { date: '2026-05-27T19:00', rank: 1, finalScore: 0, rule: '東風', room: '特上卓', startDan: '5段', startPoint: 500, rating: 1910 },
    { date: '2026-05-27T20:00', rank: 3, finalScore: 0, rule: '東風', room: '鳳凰卓', startDan: '7段', rating: 2000, logId: 'log-A' },
  ]);

  const used = new Set();
  const f1 = dedupe.classifyDuplicate(
    { date: '2026-05-27 18:12', room: '特上卓', rule: '東風', rank: 2, rating: 1902, ratingIsEstimated: false },
    existing, new Set(), new Set(), new Set(), 25, used
  );
  assert.equal(f1.status, 'fuzzy');

  const f2 = dedupe.classifyDuplicate(
    { date: '2026-05-27 18:25', room: '特上卓', rule: '東風', rank: 2, rating: 1904, ratingIsEstimated: false },
    existing, new Set(), new Set(), new Set(['2026-05-27 18:12']), 25, used
  );
  assert.equal(f2.status, 'new');

  const f3 = dedupe.classifyDuplicate(
    { date: '2026-05-27 19:12', room: '特上卓', rule: '東風', rank: 1, startDan: '5段', startPoint: 550, rating: 1916, ratingIsEstimated: false },
    existing, new Set(), new Set(), new Set(), 25, used
  );
  assert.equal(f3.status, 'new');

  const f4 = dedupe.classifyDuplicate(
    { logId: 'log-B', date: '2026-05-27 20:10', room: '鳳凰卓', rule: '東風', rank: 3, rating: 1998, ratingIsEstimated: false },
    existing, new Set(), new Set(), new Set(), 25, used
  );
  assert.equal(f4.status, 'new');

  const f5 = dedupe.classifyDuplicate(
    { date: '2026-05-27 18:18', room: '特上卓', rule: '東風', rank: 2, rating: 1960, ratingIsEstimated: false },
    existing, new Set(), new Set(), new Set(), 25, new Set()
  );
  assert.equal(f5.status, 'new');
});

test('removeSkippedKey / formatSkipKeyLabel: 個別解除と表示整形', () => {
  dedupe.clearSkippedKeys();
  dedupe.addSkippedKeys(['log:abc', 'game:2026-05-27 18:13|鳳凰卓|東南|4']);
  assert.equal(dedupe.loadSkippedKeys().size, 2);
  dedupe.removeSkippedKey('log:abc');
  assert.equal(dedupe.loadSkippedKeys().size, 1);
  assert.equal(dedupe.loadSkippedKeys().has('log:abc'), false);
  assert.equal(
    dedupe.formatSkipKeyLabel('game:2026-05-27 18:13|鳳凰卓|東南|4'),
    '2026-05-27 18:13 / 鳳凰卓・東南 / 4位'
  );
  assert.equal(dedupe.formatSkipKeyLabel('log:abc'), '牌譜ID: abc');
});