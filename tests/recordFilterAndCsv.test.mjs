import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './helpers/loadTs.mjs';

const util = loadTsModule('src/utils/recordFilterAndCsv.ts');

test('getPeriodPresetRange: 今月・先月（年またぎ含む）・直近30日・今年', () => {
  const jan15 = new Date(2026, 0, 15); // 2026-01-15
  assert.deepEqual(util.getPeriodPresetRange('thisMonth', jan15), { from: '2026-01-01', to: '2026-01-15' });
  assert.deepEqual(util.getPeriodPresetRange('lastMonth', jan15), { from: '2025-12-01', to: '2025-12-31' });
  assert.deepEqual(util.getPeriodPresetRange('last30Days', jan15), { from: '2025-12-17', to: '2026-01-15' });
  assert.deepEqual(util.getPeriodPresetRange('thisYear', jan15), { from: '2026-01-01', to: '2026-01-15' });
});

test('filterRecordsByPeriodAndDan & getAvailableDans: 期間・段位絞込と逆転範囲', () => {
  const recs = [
    { date: '2026-04-30T23:00', rank: 1, finalScore: 0, rule: '東南', room: '特上卓', startDan: '6段', rating: 1900 },
    { date: '2026-05-10T12:30', rank: 2, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '7段', rating: 2010 },
    { date: '2026-05-20T18:00', rank: 4, finalScore: 0, rule: '東風', room: '鳳凰卓', startDan: '7段', rating: 2002 },
    { date: '2026-06-01T09:00', rank: 1, finalScore: 0, rule: '東南', room: '鳳凰卓', startDan: '8段', rating: 2050 },
  ];

  assert.deepEqual(util.getAvailableDans(recs), ['6段', '7段', '8段']);
  assert.equal(util.filterRecordsByPeriodAndDan(recs, { dateFrom: '2026-05-01', dateTo: '2026-05-31' }).length, 2);
  assert.equal(util.filterRecordsByPeriodAndDan(recs, { danFilter: '7段' }).length, 2);
  assert.equal(util.filterRecordsByPeriodAndDan(recs, { dateFrom: '2026-05-15', danFilter: '7段' }).length, 1);
  assert.equal(util.isDateRangeInverted('2026-06-01', '2026-05-01'), true);
  assert.equal(util.filterRecordsByPeriodAndDan(recs, { dateFrom: '2026-06-01', dateTo: '2026-05-01' }).length, 0);
});

test('buildGamesCsv: UTF-8 BOM・CRLF・RFC4180エスケープ・数式インジェクション防御', () => {
  const recs = [
    {
      gameIndex: 1,
      date: '2026-05-27T18:13',
      rank: 4,
      finalScore: 12300,
      rule: '東南',
      room: '鳳凰卓',
      startDan: '7段',
      startPoint: 1500,
      delta: -135,
      danAfter: '7段',
      pointAfter: 1365,
      ratingBefore: 2010,
      rating: 2003,
      ratingAfter: 2003,
      ratingDelta: -7,
      aiEvaluation: 'B',
      aiScore: 78.5,
      memo: '=CMD("danger"), "要復習"',
      logId: '2026052718gm-00a9-0000-1111',
    },
  ];

  const csv = util.buildGamesCsv(recs);
  assert.equal(csv.startsWith('\uFEFF'), true, 'UTF-8 BOM付き');
  const lines = csv.slice(1).split('\r\n').filter(Boolean);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].startsWith('No,日時,日付,時刻,卓,ルール,順位'), true);
  // 数値列 -135, -7 はそのまま数値出力
  assert.equal(lines[1].includes(',-135,7段,1365,2010,2003,-7,'), true);
  // 危険メモは先頭シングルクォート＆RFC4180クォートで安全化
  assert.equal(lines[1].includes('"\'=CMD(""danger""), ""要復習"""'), true);
});

test('escapeCsvCell / buildGamesCsv: 先頭空白付き数式および不正date経由のCSV数式インジェクションを防御する', () => {
  assert.equal(util.escapeCsvCell(' =SUM(1,2)', { guardFormula: true }), `"' =SUM(1,2)"`);
  assert.equal(util.escapeCsvCell('\n=1+1', { guardFormula: true }), '"\'\n=1+1"');
  assert.equal(util.escapeCsvCell(' 普通のメモ', { guardFormula: true }), ' 普通のメモ');

  const csv = util.buildGamesCsv([
    {
      gameIndex: 1,
      date: '=HYPERLINK("https://evil.example","click")',
      rank: 1,
      finalScore: 0,
      rule: '東南',
      room: '鳳凰卓',
      startDan: '7段',
      rating: 2000,
    },
  ]);
  const dataLine = csv.slice(1).split('\r\n')[1];
  assert.equal(
    dataLine.startsWith('1,"\'=HYPERLINK(""https://evil.example"",""click"")",'),
    true
  );
});
