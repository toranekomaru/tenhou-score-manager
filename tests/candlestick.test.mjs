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

test('buildCandlesticks / buildDanBackgroundBands: 段位×卓ごとの連続背景帯を生成し昇降段またぎでも整合する', () => {
  const raw = [
    // Day1: 6段・特上卓で2戦し2戦目で7段昇段（対局時はすべて6段・特上卓）
    { date: '2026-06-01T18:00', rank: 1, finalScore: 0, rule: '東南', room: '特上卓', startDan: '6段', rating: 1995 },
    { date: '2026-06-01T19:00', rank: 1, finalScore: 0, rule: '東南', room: '特上卓', startDan: '6段', rating: 2005 },
    // Day2: 7段・鳳凰卓で2戦
    { date: '2026-06-02T18:00', rank: 1, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2012 },
    { date: '2026-06-02T19:00', rank: 2, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2015 },
    // Day3: 7段・鳳凰卓で継続
    { date: '2026-06-03T18:00', rank: 3, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2014 },
    // Day4: 7段だが特上卓を2戦打った日（7段・特上卓として鳳凰卓と区別される）
    { date: '2026-06-04T18:00', rank: 2, finalScore: 0, rule: '東南', room: '特上卓', startDan: '7段', rating: 2016 },
    { date: '2026-06-04T19:00', rank: 1, finalScore: 0, rule: '東南', room: '特上卓', startDan: '7段', rating: 2022 },
  ];
  // 6段 2300pt + 75 + 75 -> 2450 >= 2400 で7段 1400ptへ昇段
  const hist = calc.calculateHistory(raw, '6段', 2300, 1990);
  const res = candle.buildCandlesticks(hist, {
    metric: 'rating',
    timeframe: 'day',
    gamesPerCandle: 10,
    ruleFilter: 'すべて',
    roomFilter: '全卓',
    initialDan: '6段',
    initialPoint: 2300,
    initialRating: 1990,
  });

  assert.equal(res.candles.length, 4);
  assert.equal(res.candles[0].dominantDan, '6段');
  assert.equal(res.candles[0].dominantRoom, '特上卓');
  assert.equal(res.candles[0].closeDan, '7段');
  assert.equal(res.candles[0].tokujoCount, 2);
  assert.equal(res.candles[0].phoenixCount, 0);

  assert.equal(res.candles[1].dominantDan, '7段');
  assert.equal(res.candles[1].dominantRoom, '鳳凰卓');
  assert.equal(res.candles[2].dominantDan, '7段');
  assert.equal(res.candles[2].dominantRoom, '鳳凰卓');
  assert.equal(res.candles[3].dominantDan, '7段');
  assert.equal(res.candles[3].dominantRoom, '特上卓');

  const bands = candle.buildDanBackgroundBands(res.candles);
  assert.deepEqual(bands, [
    { dan: '6段', room: '特上卓', startIndex: 0, endIndex: 0 },
    { dan: '7段', room: '鳳凰卓', startIndex: 1, endIndex: 2 },
    { dan: '7段', room: '特上卓', startIndex: 3, endIndex: 3 },
  ]);
  assert.deepEqual(candle.buildDanBackgroundBands([]), []);
});

test('buildCandlesticks: 7段鳳凰卓で降段した足は6段鳳凰卓にならず7段鳳凰卓を維持し、混在足は多数派/後半を採用する', () => {
  const raw = [
    // Day1: 7段・鳳凰卓で最終戦降段（対局時は7段・鳳凰卓、終了後は6段）
    { date: '2026-06-10T18:00', rank: 4, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 1995 },
    // Day2: 6段・特上卓1戦（昇段）＋7段・鳳凰卓1戦（同数なので後半の7段・鳳凰卓が代表）
    { date: '2026-06-11T18:00', rank: 1, finalScore: 0, rule: '東南', room: '特上卓', startDan: '6段', startPoint: 2350, rating: 2002 },
    { date: '2026-06-11T19:00', rank: 1, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2008 },
  ];
  // 7段 100pt - 135pt = -35 < 0 -> 6段 1200pt 降段
  const hist = calc.calculateHistory(raw, '7段', 100, 2005);
  const res = candle.buildCandlesticks(hist, {
    metric: 'rating',
    timeframe: 'day',
    gamesPerCandle: 10,
    ruleFilter: 'すべて',
    roomFilter: '全卓',
    initialDan: '7段',
    initialPoint: 100,
    initialRating: 2005,
  });

  assert.equal(res.candles.length, 2);
  assert.equal(res.candles[0].demotions, 1);
  assert.equal(res.candles[0].closeDan, '6段');
  assert.equal(res.candles[0].dominantDan, '7段');
  assert.equal(res.candles[0].dominantRoom, '鳳凰卓');

  assert.equal(res.candles[1].tokujoCount, 1);
  assert.equal(res.candles[1].phoenixCount, 1);
  assert.equal(res.candles[1].dominantDan, '7段');
  assert.equal(res.candles[1].dominantRoom, '鳳凰卓');
});
