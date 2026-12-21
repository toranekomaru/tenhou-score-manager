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

test('computePinchVisibleCount: ピンチ拡大・縮小と上下限クランプ', () => {
  // 指を2倍に広げる -> 表示本数が半分（拡大）
  assert.equal(candle.computePinchVisibleCount(60, 100, 200, 6, 120), 30);
  // 指を半分にすぼめる -> 表示本数が2倍（縮小）
  assert.equal(candle.computePinchVisibleCount(40, 100, 50, 6, 120), 80);
  // 最小・最大クランプ
  assert.equal(candle.computePinchVisibleCount(10, 100, 500, 6, 120), 6);
  assert.equal(candle.computePinchVisibleCount(80, 100, 20, 6, 120), 120);
  // 不正距離は初期値を安全に返す
  assert.equal(candle.computePinchVisibleCount(60, 0, 100, 6, 120), 60);
});

test('buildCandlesticks: 東風・東南混合の足でも重み付き安定段位(7.00)を算出', () => {
  const raw = [
    { date: '2026-05-27T18:00', rank: 1, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2006 },
    { date: '2026-05-27T18:40', rank: 1, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2012 },
    { date: '2026-05-27T19:20', rank: 4, finalScore: 0, rule: '東風', room: '鳳凰卓', startDan: '7段', rating: 2006 },
    { date: '2026-05-27T19:40', rank: 4, finalScore: 0, rule: '東風', room: '鳳凰卓', startDan: '7段', rating: 2000 },
  ];
  const hist = calc.calculateHistory(raw, '7段', 1400, 2000);
  const res = candle.buildCandlesticks(hist, {
    metric: 'rating', timeframe: 'day', gamesPerCandle: 10,
    ruleFilter: 'すべて', roomFilter: '全卓',
    initialDan: '7段', initialPoint: 1400, initialRating: 2000,
  });
  assert.equal(res.candles[0].stableDan, '7.00');
});
