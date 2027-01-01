import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryLocalStorage, loadTsModule } from './helpers/loadTs.mjs';

global.localStorage = createMemoryLocalStorage();
const calc = loadTsModule('src/utils/calculator.ts');
const sim = loadTsModule('src/utils/danSimulator.ts');
const hist = loadTsModule('src/utils/danProbHistory.ts');

test('solveDanProbabilityTable: 最終決着（帯行列LU）が厳密DP決着比と一致する', () => {
  const cases = [
    { dan: '5段', room: '特上卓', mode: '東南', rates: [0.25, 0.25, 0.25, 0.25], pt: 1000 },
    { dan: '7段', room: '鳳凰卓', mode: '東南', rates: [0.27, 0.26, 0.24, 0.23], pt: 1400 },
    { dan: '7段', room: '鳳凰卓', mode: '混合', rates: [0.26, 0.26, 0.25, 0.23], pt: 1650 },
    { dan: '10段', room: '鳳凰卓', mode: '東南', rates: [0.30, 0.26, 0.24, 0.20], pt: 2000 },
  ];

  for (const c of cases) {
    const profile = {
      mode: c.mode,
      eastRatio: c.mode === '混合' ? 0.4 : c.mode === '東風' ? 1 : 0,
      eastRates: c.rates,
      southRates: c.rates,
    };
    const table = hist.solveDanProbabilityTable({
      dan: c.dan,
      room: c.room,
      profile,
      horizon: 'ultimate',
    });
    assert.ok(table, `table should exist for ${c.dan}`);
    const looked = hist.lookupDanProbability(table, c.pt);
    const dp = sim.runDanDpSimulation({
      dan: c.dan,
      point: c.pt,
      room: c.room,
      rule: c.mode === '東風' ? '東風' : '東南',
      rates: c.rates,
      mixedProfile: profile,
      maxGames: 1500,
      chartMaxGames: 500,
    });
    const expectedPromo = dp.settledPromoteRatio * 100;
    assert.ok(
      Math.abs(looked.promoteProb - expectedPromo) <= 0.15,
      `${c.dan} ${c.mode}: got ${looked.promoteProb}, expected ${expectedPromo}`
    );
    assert.ok(Math.abs(looked.promoteProb + looked.demoteProb - 100) <= 0.15);
  }
});

test('solveDanProbabilityTable: 100戦以内・300戦以内が前向きDPチェックポイントと厳密一致', () => {
  const profile = {
    mode: '混合',
    eastRatio: 0.35,
    eastRates: [0.28, 0.25, 0.24, 0.23],
    southRates: [0.26, 0.27, 0.25, 0.22],
  };
  const dp = sim.runDanDpSimulation({
    dan: '7段',
    point: 1450,
    room: '鳳凰卓',
    rule: '東南',
    rates: [0.27, 0.26, 0.25, 0.22],
    mixedProfile: profile,
    maxGames: 1500,
    chartMaxGames: 500,
  });

  for (const horizon of [100, 300]) {
    const table = hist.solveDanProbabilityTable({
      dan: '7段',
      room: '鳳凰卓',
      profile,
      horizon,
    });
    const looked = hist.lookupDanProbability(table, 1450);
    const cp = dp.checkpoints.find((x) => x.games === horizon);
    assert.ok(cp);
    assert.ok(Math.abs(looked.promoteProb - cp.promoteProb) <= 0.1);
    assert.ok(Math.abs(looked.demoteProb - cp.demoteProb) <= 0.1);
    assert.ok(Math.abs(looked.stayProb - cp.stayProb) <= 0.15);
  }
});

test('lookupDanProbability: 5の倍数でないPt境界（134pt vs 135pt）でも厳密一致', () => {
  const profile = {
    mode: '東南',
    eastRatio: 0,
    eastRates: [0.25, 0.25, 0.25, 0.25],
    southRates: [0.25, 0.25, 0.25, 0.25],
  };
  const table = hist.solveDanProbabilityTable({
    dan: '7段',
    room: '鳳凰卓',
    profile,
    horizon: 100,
  });
  for (const pt of [134, 135]) {
    const looked = hist.lookupDanProbability(table, pt);
    const dp = sim.runDanDpSimulation({
      dan: '7段',
      point: pt,
      room: '鳳凰卓',
      rule: '東南',
      rates: [0.25, 0.25, 0.25, 0.25],
      mixedProfile: profile,
      maxGames: 300,
      chartMaxGames: 100,
    });
    const cp100 = dp.checkpoints.find((x) => x.games === 100);
    assert.ok(Math.abs(looked.promoteProb - cp100.promoteProb) <= 0.1);
    assert.ok(Math.abs(looked.demoteProb - cp100.demoteProb) <= 0.1);
  }
  const p134 = hist.lookupDanProbability(table, 134);
  const p135 = hist.lookupDanProbability(table, 135);
  assert.ok(p134.demoteProb > p135.demoteProb, '134ptは1ラス降段のため135ptより降段確率が高い');
});

test('solveDanProbabilityTable: 4段および極端な分布でも安全に算出する', () => {
  const neg4Profile = {
    mode: '東南',
    eastRatio: 0,
    eastRates: [0.22, 0.25, 0.25, 0.28],
    southRates: [0.22, 0.25, 0.25, 0.28],
  };
  const t4 = hist.solveDanProbabilityTable({
    dan: '4段',
    room: '特上卓',
    profile: neg4Profile,
    horizon: 'ultimate',
  });
  const low4 = hist.lookupDanProbability(t4, 100);
  const high4 = hist.lookupDanProbability(t4, 1400);
  assert.equal(low4.demoteProb, 0);
  assert.equal(high4.demoteProb, 0);
  assert.ok(high4.promoteProb > low4.promoteProb);

  // 100% 3位（不動）
  const tStay = hist.solveDanProbabilityTable({
    dan: '7段',
    room: '鳳凰卓',
    profile: { mode: '東南', eastRatio: 0, eastRates: [0, 0, 1, 0], southRates: [0, 0, 1, 0] },
    horizon: 'ultimate',
  });
  assert.deepEqual(hist.lookupDanProbability(tStay, 1400), {
    promoteProb: 0,
    demoteProb: 0,
    stayProb: 100,
  });

  // 100% 1位 / 100% 4位
  const tTop = hist.solveDanProbabilityTable({
    dan: '7段',
    room: '鳳凰卓',
    profile: { mode: '東南', eastRatio: 0, eastRates: [1, 0, 0, 0], southRates: [1, 0, 0, 0] },
    horizon: 'ultimate',
  });
  assert.deepEqual(hist.lookupDanProbability(tTop, 1400), {
    promoteProb: 100,
    demoteProb: 0,
    stayProb: 0,
  });

  const tLast = hist.solveDanProbabilityTable({
    dan: '7段',
    room: '鳳凰卓',
    profile: { mode: '東南', eastRatio: 0, eastRates: [0, 0, 0, 1], southRates: [0, 0, 0, 1] },
    horizon: 'ultimate',
  });
  assert.deepEqual(hist.lookupDanProbability(tLast, 1400), {
    promoteProb: 0,
    demoteProb: 100,
    stayProb: 0,
  });
});

test('buildDanProbHistory: 昇段跨ぎ・1戦ごと/日ごと・現段位・動的分布・単一対局・間引き', () => {
  const raw = [
    { date: '2026-06-01T10:00', rank: 2, finalScore: 10, rule: '東南', room: '特上卓', startDan: '6段', rating: 1995 },
    { date: '2026-06-01T11:00', rank: 1, finalScore: 45, rule: '東南', room: '特上卓', startDan: '6段', rating: 2005 },
    { date: '2026-06-02T10:00', rank: 1, finalScore: 50, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2012 },
    { date: '2026-06-02T11:00', rank: 4, finalScore: -40, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2000 },
    { date: '2026-06-03T12:00', rank: 1, finalScore: 55, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2008 },
  ];
  // 6段 2310pt から開始: 1戦目2位(+30->2340), 2戦目1位(+75->2415 >= 2400 -> 7段 1400ptへ昇段)
  const records = calc.calculateHistory(raw, '6段', 2310, 1990);
  assert.equal(records[1].danAfter, '7段');
  assert.equal(records[1].pointAfter, 1400);

  const fixedProfile = {
    mode: '東南',
    eastRatio: 0,
    eastRates: [0.27, 0.26, 0.24, 0.23],
    southRates: [0.27, 0.26, 0.24, 0.23],
  };

  // 1戦ごと
  const gameRes = hist.buildDanProbHistory({
    records,
    initialDan: '6段',
    initialPoint: 2310,
    selectedRoom: '鳳凰卓',
    canPhoenix: true,
    ruleMode: '東南',
    scope: 'allTables',
    fixedProfile,
    fixedSampleCount: 5,
    granularity: 'game',
    range: 'all',
    rateMode: 'fixed',
    horizon: 'ultimate',
  });
  assert.equal(gameRes.points.length, 5);
  assert.equal(gameRes.points[0].room, '特上卓'); // 6段は自動的に特上卓
  assert.equal(gameRes.points[1].room, '鳳凰卓'); // 7段は選択中の鳳凰卓
  assert.equal(gameRes.points[1].eventType, 'promote');
  assert.equal(gameRes.points[1].eventLabel, '▲7段');
  assert.equal(gameRes.events.length, 1);
  assert.equal(gameRes.summary.promotions, 1);
  assert.equal(gameRes.summary.demotions, 0);
  assert.ok(gameRes.points[2].promoteDelta > 0, 'トップ獲得で昇段確率が上昇');
  assert.ok(gameRes.points[3].promoteDelta < 0, 'ラスで昇段確率が低下');

  // 日ごと
  const dayRes = hist.buildDanProbHistory({
    records,
    initialDan: '6段',
    initialPoint: 2310,
    selectedRoom: '鳳凰卓',
    canPhoenix: true,
    ruleMode: '東南',
    scope: 'allTables',
    fixedProfile,
    fixedSampleCount: 5,
    granularity: 'day',
    range: 'all',
    rateMode: 'fixed',
    horizon: 'ultimate',
  });
  assert.equal(dayRes.points.length, 3);
  assert.deepEqual(dayRes.points[0].dayRanks, [1, 1, 0, 0]);
  assert.equal(dayRes.points[0].eventType, 'promote');
  assert.equal(dayRes.points[1].gamesCount, 2);

  // 現段位フィルター（7段昇段局から開始）
  const curDanRes = hist.buildDanProbHistory({
    records,
    initialDan: '6段',
    initialPoint: 2310,
    selectedRoom: '鳳凰卓',
    canPhoenix: true,
    ruleMode: '東南',
    scope: 'allTables',
    fixedProfile,
    fixedSampleCount: 5,
    granularity: 'game',
    range: 'currentDan',
    rateMode: 'fixed',
    horizon: 'ultimate',
  });
  assert.equal(curDanRes.points.length, 4);
  assert.equal(curDanRes.points[0].dan, '7段');
  assert.equal(curDanRes.points[0].point, 1400);

  // 当時の累計（最終点が全戦集計の固定分布と完全一致）
  const allSummary = sim.summarizeRecordsForSim(records, '鳳凰卓', '東南', 'all', 'allTables');
  const allFixedProfile = {
    mode: '東南',
    eastRatio: 0,
    eastRates: allSummary.southRates,
    southRates: allSummary.southRates,
  };
  const cumRes = hist.buildDanProbHistory({
    records,
    initialDan: '6段',
    initialPoint: 2310,
    selectedRoom: '鳳凰卓',
    canPhoenix: true,
    ruleMode: '東南',
    scope: 'allTables',
    fixedProfile: allFixedProfile,
    fixedSampleCount: records.length,
    granularity: 'game',
    range: 'all',
    rateMode: 'cumulative',
    horizon: 'ultimate',
  });
  const fixedCheck = hist.buildDanProbHistory({
    records,
    initialDan: '6段',
    initialPoint: 2310,
    selectedRoom: '鳳凰卓',
    canPhoenix: true,
    ruleMode: '東南',
    scope: 'allTables',
    fixedProfile: allFixedProfile,
    fixedSampleCount: records.length,
    granularity: 'game',
    range: 'all',
    rateMode: 'fixed',
    horizon: 'ultimate',
  });
  assert.equal(cumRes.summary.latest.promoteProb, fixedCheck.summary.latest.promoteProb);
  assert.equal(cumRes.summary.latest.sampleCount, 5);
  assert.equal(cumRes.summary.hasLowSamplePoints, true);

  // 単一対局は開始点を含めて2点になる
  const singleRes = hist.buildDanProbHistory({
    records: [records[0]],
    initialDan: '6段',
    initialPoint: 2310,
    selectedRoom: '特上卓',
    canPhoenix: false,
    ruleMode: '東南',
    scope: 'allTables',
    fixedProfile,
    fixedSampleCount: 1,
    granularity: 'game',
    range: 'all',
    rateMode: 'fixed',
    horizon: 'ultimate',
  });
  assert.equal(singleRes.points.length, 2);
  assert.equal(singleRes.points[0].isStartPoint, true);
  assert.equal(singleRes.points[0].point, 2310);

  // 空履歴
  const emptyRes = hist.buildDanProbHistory({
    records: [],
    initialDan: '7段',
    initialPoint: 1400,
    selectedRoom: '鳳凰卓',
    canPhoenix: true,
    ruleMode: '東南',
    scope: 'matched',
    fixedProfile,
    fixedSampleCount: 0,
    granularity: 'game',
    range: 'all',
    rateMode: 'fixed',
    horizon: 'ultimate',
  });
  assert.equal(emptyRes.points.length, 0);
  assert.equal(emptyRes.summary.latest, null);

  // 大量対局の間引きでもイベントと先頭・末尾が保持される
  const manyRaw = [];
  for (let k = 0; k < 120; k++) {
    manyRaw.push({
      date: `2026-07-${String((k % 28) + 1).padStart(2, '0')}T10:${String(k % 60).padStart(2, '0')}`,
      rank: k < 20 ? 1 : ((k % 4) + 1),
      finalScore: 0,
      rule: '東南',
      room: '鳳凰卓',
      startDan: '7段',
      rating: 2000,
    });
  }
  const manyRecs = calc.calculateHistory(manyRaw, '7段', 1400, 2000);
  const decRes = hist.buildDanProbHistory({
    records: manyRecs,
    initialDan: '7段',
    initialPoint: 1400,
    selectedRoom: '鳳凰卓',
    canPhoenix: true,
    ruleMode: '東南',
    scope: 'matched',
    fixedProfile,
    fixedSampleCount: 120,
    granularity: 'game',
    range: 'all',
    rateMode: 'fixed',
    horizon: 'ultimate',
    maxChartPoints: 40,
  });
  assert.equal(decRes.points.length, 120);
  assert.equal(decRes.summary.isDecimated, true);
  assert.ok(decRes.chartPoints.length < 120);
  assert.equal(decRes.chartPoints[0].xKey, 0);
  assert.equal(decRes.chartPoints[decRes.chartPoints.length - 1].xKey, 119);
  for (const ev of decRes.events) {
    assert.ok(
      decRes.chartPoints.some((p) => p.xKey === ev.xKey),
      `event xKey=${ev.xKey} must remain in chartPoints`
    );
  }
});
