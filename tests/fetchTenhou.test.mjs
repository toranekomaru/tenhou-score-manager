import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSccHtml } from '../scripts/fetch-tenhou.mjs';

test('parseSccHtml: 四鳳のみ抽出し順位とスコアを正確に算出する', () => {
  const html = [
    '18:15 | 25 | 四鳳南喰赤－ | <a href="http://tenhou.net/0/?log=2026121918gm-00a9-0000-abcd">牌譜</a> | PlayerA(+48.2) PlayerB(+12.0) PlayerC(-18.2) PlayerD(-42.0)',
    '19:00 | 12 | 三鳳南喰赤－ | <a href="http://tenhou.net/0/?log=2026121919gm-00b9-0000-efgh">牌譜</a> | PlayerA(+30.0) PlayerB(+5.0) PlayerC(-35.0)',
  ].join('<br>\n');

  const res = parseSccHtml(html, 'PlayerA', '2026-12-19');
  assert.equal(res.length, 1);
  assert.equal(res[0].logId, '2026121918gm-00a9-0000-abcd');
  assert.equal(res[0].room, '鳳凰卓');
  assert.equal(res[0].rule, '東南');
  assert.equal(res[0].rank, 1);
  assert.equal(res[0].score, 48.2);
});