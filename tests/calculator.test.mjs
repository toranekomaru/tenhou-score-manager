import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './helpers/loadTs.mjs';

const calc = loadTsModule('src/utils/calculator.ts');

test('applyDanProgress: 昇段・降段・0ptセーフ・4段下限・10段上限', () => {
  assert.deepEqual(calc.applyDanProgress('7段', 135, -135), { dan: '7段', point: 0 });
  assert.deepEqual(calc.applyDanProgress('7段', 134, -135), { dan: '6段', point: 1200 });
  assert.deepEqual(calc.applyDanProgress('6段', 2350, 75), { dan: '7段', point: 1400 });
  assert.deepEqual(calc.applyDanProgress('4段', 20, -90), { dan: '4段', point: 0 });
  assert.deepEqual(calc.applyDanProgress('10段', 3950, 90), { dan: '10段', point: 4000 });
});

test('sortRecordsChronologically: 同一日時は id 昇順で安定ソート', () => {
  const sorted = calc.sortRecordsChronologically([
    { id: 12, date: '2026-05-27T18:00', rank: 2, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2000 },
    { id: 10, date: '2026-05-27T18:00', rank: 1, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2006 },
    { id: 5, date: '2026-05-26T22:00', rank: 3, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 1998 },
  ]);
  assert.deepEqual(sorted.map((r) => r.id), [5, 10, 12]);
});

test('calculateHistory: 2戦目以降もログ由来 ratingBefore を優先し手入力は前局R継続', () => {
  const hist = calc.calculateHistory(
    [
      { date: '2026-05-27T18:13', rank: 4, finalScore: 0, rule: '東風', room: '特上卓', startDan: '5段', startPoint: 510, ratingBefore: 1908, rating: 1901 },
      { date: '2026-05-28T10:00', rank: 1, finalScore: 0, rule: '東風', room: '特上卓', startDan: '5段', startPoint: 800, ratingBefore: 1930, rating: 1937 },
      { date: '2026-05-28T10:25', rank: 2, finalScore: 0, rule: '東風', room: '特上卓', startDan: '5段', rating: 1940 },
    ],
    '4段',
    800,
    1800
  );
  assert.equal(hist[0].ratingDelta, -7);
  assert.equal(hist[1].ratingDelta, 7);
  assert.equal(hist[2].ratingDelta, 3);
});

test('calcStableDanForRoomCounts: 鳳凰卓と特上卓の安定段位計算', () => {
  assert.equal(calc.calcStableDanForRoomCounts(1, 1, 1, '鳳凰卓'), 7);
  assert.equal(calc.calcStableDanForRoomCounts(1, 1, 1, '特上卓'), 5);
  assert.equal(calc.calcStableDanForRoomCounts(3, 2, 0, '鳳凰卓'), null);
});