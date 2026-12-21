import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTsModule } from './helpers/loadTs.mjs';

const mod = loadTsModule('src/utils/timeSessionStats.ts');

test('parseLocalDateTime / getLogicalDayInfo: ローカル日時パースと4:00区切り', () => {
  const dt = mod.parseLocalDateTime('2026-12-20T02:30');
  assert.equal(dt.hour, 2);
  assert.equal(dt.hasTime, true);
  assert.equal(dt.dow, 0);
  const logical = mod.getLogicalDayInfo(dt, 4);
  assert.equal(logical.dayKey, '2026-12-19');
  assert.equal(logical.dow, 6);
  assert.equal(mod.parseLocalDateTime('2026-12-20').hasTime, false);
  assert.equal(mod.parseLocalDateTime('invalid'), null);
});

test('buildHourlyStats & buildDailySessionStats: 時間帯・セッション分割・ティルト集計', () => {
  const recs = [
    { gameIndex: 1, date: '2026-12-19T23:00', rank: 4, room: '鳳凰卓', rule: '東南', delta: -135, ratingDelta: -6 },
    { gameIndex: 2, date: '2026-12-19T23:40', rank: 4, room: '鳳凰卓', rule: '東南', delta: -135, ratingDelta: -6 },
    { gameIndex: 3, date: '2026-12-20T00:20', rank: 3, room: '鳳凰卓', rule: '東南', delta: 0, ratingDelta: -2 },
    { gameIndex: 4, date: '2026-12-20T01:00', rank: 1, room: '特上卓', rule: '東風', delta: 50, ratingDelta: 5 },
    { gameIndex: 5, date: '2026-12-20T03:10', rank: 2, room: '鳳凰卓', rule: '東南', delta: 45, ratingDelta: 2 },
    { gameIndex: 6, date: '2026-12-20', rank: 1, room: '鳳凰卓', rule: '東南', delta: 90, ratingDelta: 6 },
  ];

  const hourly = mod.buildHourlyStats(recs);
  assert.equal(hourly.totalWithTime, 5);
  assert.equal(hourly.skippedNoTime, 1);

  const sess = mod.buildDailySessionStats(recs, {
    roomFilter: '全卓', ruleFilter: 'すべて', limit: 'all',
    dayRolloverHour: 4, sessionGapMinutes: 90,
  });
  assert.equal(sess.totalDays, 2);
  assert.equal(sess.totalSessions, 3);
  assert.equal(sess.afterRankBuckets[2].count, 2);
  assert.equal(sess.afterRankBuckets[3].count, 1);
});

test('buildDayOfWeekStats: 東風・東南混合の曜日で重み付き安定段位(7.00)を算出', () => {
  const recs = [
    { gameIndex: 1, date: '2026-12-20T10:00', rank: 1, room: '鳳凰卓', rule: '東南', delta: 90, ratingDelta: 6 },
    { gameIndex: 2, date: '2026-12-20T11:00', rank: 1, room: '鳳凰卓', rule: '東南', delta: 90, ratingDelta: 6 },
    { gameIndex: 3, date: '2026-12-20T12:00', rank: 4, room: '鳳凰卓', rule: '東風', delta: -90, ratingDelta: -6 },
    { gameIndex: 4, date: '2026-12-20T12:20', rank: 4, room: '鳳凰卓', rule: '東風', delta: -90, ratingDelta: -6 },
  ];
  const dow = mod.buildDayOfWeekStats(recs, 0);
  const sun = dow.rows.find((r) => r.key === '0');
  assert.equal(sun.stableDan, '7.00');
});
