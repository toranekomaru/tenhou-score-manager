import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryLocalStorage, loadTsModule } from './helpers/loadTs.mjs';

global.localStorage = createMemoryLocalStorage();
const sim = loadTsModule('src/utils/danSimulator.ts');

test('calcBoundaryInfo: 0ptセーフ・-1pt降段・4段下限・10段天鳳位', () => {
  const b135 = sim.calcBoundaryInfo('7段', 135, '鳳凰卓', '東南');
  assert.equal(b135.lastToDemote, 2);
  assert.equal(b135.survivableLasts, 1);
  assert.equal(b135.isDemoteNextLast, false);

  const b134 = sim.calcBoundaryInfo('7段', 134, '鳳凰卓', '東南');
  assert.equal(b134.lastToDemote, 1);
  assert.equal(b134.isDemoteNextLast, true);

  const b4 = sim.calcBoundaryInfo('4段', 0, '特上卓', '東南');
  assert.equal(b4.lastToDemote, null);
  assert.equal(b4.pointsToDemote, null);

  const b10 = sim.calcBoundaryInfo('10段', 3990, '鳳凰卓', '東南');
  assert.equal(b10.isMaxDan, true);
  assert.equal(b10.isPromoteNextSecond, true);
});

test('calcBreakeven: 許容ラス率と必要トップ率で EV=0 を満たす', () => {
  const rates = [0.27, 0.26, 0.24, 0.23];
  const be = sim.calcBreakeven('鳳凰卓', '東南', '7段', rates);
  const nonLast = rates[0] + rates[1] + rates[2];
  const atMaxLast = sim.calcBreakeven('鳳凰卓', '東南', '7段', [
    (rates[0] / nonLast) * (1 - be.maxLastRate),
    (rates[1] / nonLast) * (1 - be.maxLastRate),
    (rates[2] / nonLast) * (1 - be.maxLastRate),
    be.maxLastRate,
  ]);
  assert.ok(Math.abs(atMaxLast.evPt) < 1e-9);
});

test('runDanDpSimulation & simulateScenario: 保存則と順序リセット', () => {
  const dp = sim.runDanDpSimulation({
    dan: '7段', point: 1400, room: '鳳凰卓', rule: '東南',
    rates: [0.25, 0.25, 0.25, 0.25], maxGames: 1500, chartMaxGames: 500,
  });
  assert.ok(Math.abs(dp.promoteProb + dp.demoteProb + dp.stayProb - 1) < 1e-9);
  assert.ok(dp.promoteProb > 0.45 && dp.promoteProb < 0.56);

  const sc = sim.simulateScenario({
    dan: '7段', point: 2720, room: '鳳凰卓', rule: '東南', counts: [1, 0, 0, 1],
  });
  assert.equal(sc.bestOrder.dan, '8段');
  assert.equal(sc.bestOrder.point, 1450);
  assert.equal(sc.worstOrder.dan, '7段');
  assert.equal(sc.worstOrder.point, 2675);
});

test('東風＋東南混合モード: 実績安定段位・期待Pt=0整合・混合DP保存則', () => {
  // 鳳凰卓: 東南1位2回 + 東風4位2回 => 混合安定段位は厳密7.00段、7段での混合期待Ptはぴったり0
  const recs = [
    { date: '2026-05-01T10:00', rank: 1, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2000, ratingDelta: 6 },
    { date: '2026-05-01T11:00', rank: 1, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2006, ratingDelta: 6 },
    { date: '2026-05-01T12:00', rank: 4, finalScore: 0, rule: '東風', room: '鳳凰卓', startDan: '7段', rating: 2000, ratingDelta: -6 },
    { date: '2026-05-01T12:30', rank: 4, finalScore: 0, rule: '東風', room: '鳳凰卓', startDan: '7段', rating: 1994, ratingDelta: -6 },
  ];
  assert.equal(sim.getDefaultSimRuleMode(recs, '鳳凰卓'), '混合');
  const summary = sim.summarizeRecordsForSim(recs, '鳳凰卓', '混合', 'all', 'matched');
  assert.equal(summary.eastCount, 2);
  assert.equal(summary.southCount, 2);
  assert.equal(summary.eastRatio, 0.5);
  assert.equal(summary.stableDanNum, 7);

  const profile = {
    mode: '混合',
    eastRatio: summary.eastRatio,
    eastRates: summary.eastRates,
    southRates: summary.southRates,
  };
  assert.equal(sim.calcStableDanFromProfile('鳳凰卓', profile), 7);
  const be7 = sim.calcMixedBreakeven('鳳凰卓', '7段', profile);
  assert.ok(Math.abs(be7.evPt) < 1e-9, '安定段位7.00段と7段期待Pt=0が厳密一致');

  const dpMixed = sim.runDanDpSimulation({
    dan: '7段',
    point: 1400,
    room: '鳳凰卓',
    rule: '東南',
    rates: summary.rates,
    mixedProfile: profile,
    maxGames: 1500,
    chartMaxGames: 500,
  });
  assert.ok(Math.abs(dpMixed.promoteProb + dpMixed.demoteProb + dpMixed.stayProb - 1) < 1e-9);
  assert.ok(dpMixed.promoteProb > 0.45 && dpMixed.promoteProb < 0.56);
});
