import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './helpers/loadTs.mjs';

const calc = loadTsModule('src/utils/calculator.ts');
const candle = loadTsModule('src/utils/candlestick.ts');

test('buildCandlesticks: 段位Ptモードで昇段リセットを含む足は実獲得Ptで陽線判定される', () => {
  const raw = [
    { date: '2026-05-27T18:00', rank: 1, finalScore: 0, rule: '東南', room: '特上卓', startDan: '4段', rating: 1810 },
  ];
  // 4段 1550pt + 75pt -> 5段 1000pt（昇段リセット）
  const hist = calc.calculateHistory(raw, '4段', 1550, 1800);
  const res = candle.buildCandlesticks(hist, {
    metric: 'point',
    timeframe: 'day',
    gamesPerCandle: 10,
    ruleFilter: 'すべて',
    roomFilter: '全卓',
    initialDan: '4段',
    initialPoint: 1550,
    initialRating: 1800,
  });

  assert.equal(res.candles.length, 1);
  const c = res.candles[0];
  assert.equal(c.promotions, 1);
  assert.equal(c.hasDanReset, true);
  assert.equal(c.open, 1550);
  assert.equal(c.close, 1000);
  assert.equal(c.change, 75);
  assert.equal(c.isUp, true);
});