// 3人のはさみ将棋で、1手で2人が脱落したときの順位（2026-12-22 本人の決定。tools/break-plans/check-1222.json が使う。同じ確かめは tools/test-logic.mjs にもある）
import assert from 'node:assert/strict';
import { GAMES } from '../../app/js/games/index.js';
const G = GAMES.hasami, N = 9, C = 81, sq = (r, c) => r * N + c;
const board = Array(C).fill(null);
for (const [i, p] of [[sq(4, 2), 0], [sq(4, 3), 1], [sq(4, 4), 2], [sq(6, 5), 0]]) board[i] = p;
const h = G.apply({ ...G.init({ rules: { players: 3 } }), board }, sq(6, 5) * C + sq(4, 5));
assert.deepEqual([G.result(h).winner, G.result(h).place], [0, [1, 2, 2]], '3人のはさみ将棋: 同じ1手で脱落した2人は同じ順位');
