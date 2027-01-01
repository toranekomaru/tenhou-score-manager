import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryLocalStorage, loadTsModule } from './helpers/loadTs.mjs';

global.localStorage = createMemoryLocalStorage();
const parser = loadTsModule('src/utils/nodocchiParser.ts');

test('parseNodocchiText: 三麻除外・連続局実測R補完・昇段またぎ・不連続フォールバック', () => {
  const sampleLog = [
    '2位 25分 2026-05-27 20:30 四鳳南喰赤 七段1400pt+45pt R2052 PlayerA(+25.0)',
    '1位 22分 2026-05-27 19:50 四特南喰赤 六段2350pt+75pt R2043 PlayerA(+48.2)',
    '1位 10分 2026-05-27 19:00 三鳳南喰赤 七段1500pt+60pt R2100 PlayerA(+30.0)',
    '3位 8分 2026-05-27 18:50 三特東喰赤 五段600pt+0pt R1850 PlayerA(-5.0)',
    '2位 15分 2026-05-27 18:40 四上南喰赤 五段500pt+30pt R1850 PlayerA(+10.0)',
    '1位 14分 2026-05-27 18:30 四特東喰赤 五段440pt+50pt R1901 PlayerA(+40.0)',
    '4位 13分 2026-05-27 18:13 四特東喰赤 五段510pt-70pt R1908 PlayerA(-48.7)',
  ].join('\n');

  const res = parser.parseNodocchiText(sampleLog, {
    latestRating: 1800,
    ratingDeltas: { 1: 6, 2: 2, 3: -2, 4: -6 },
  });

  assert.equal(res.skippedSanma, 2);
  assert.equal(res.skippedUnsupportedRoom, 1);
  assert.equal(res.rows.length, 4);

  assert.equal(res.rows[0].ratingAfter, 1901);
  assert.equal(res.rows[0].ratingSource, 'actual');
  assert.equal(res.rows[1].ratingAfter, 1907);
  assert.equal(res.rows[1].ratingSource, 'estimated_from_before');
  assert.equal(res.rows[2].ratingAfter, 2052);
  assert.equal(res.rows[2].ratingSource, 'actual');
  assert.equal(res.rows[3].ratingAfter, 2054);
  assert.equal(res.rows[3].ratingSource, 'estimated_from_before');
});

test('resolveKanjiDan: 正規の段位のみ解決しObject.prototypeキーを拒否する', () => {
  assert.equal(parser.resolveKanjiDan('七段'), '7段');
  assert.equal(parser.resolveKanjiDan('10段'), '10段');
  assert.equal(parser.resolveKanjiDan('toString'), null);
  assert.equal(parser.resolveKanjiDan('constructor'), null);
  assert.equal(parser.resolveKanjiDan('__proto__'), null);
  assert.equal(parser.resolveKanjiDan(null), null);
});
