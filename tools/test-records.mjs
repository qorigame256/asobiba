// 自分の記録・ランキング（app/js/records.js）と自己ベストの数字（各ゲームの record）の自動確認（node tools/test-records.mjs。数秒）。
// ①Game Center のランキングの番号（本人が App Store Connect に登録する一覧。数と形） ②記録を分ける鍵と、最初の設定と違う所の文字
// ③数え方（同じ対局を2回数えない・人がいた対局の勝ちだけ・自己ベストは大きいときだけ） ④弾幕回避の生き残った時間（最後の1人は last の手の時刻）
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const { GAMES } = await import('../app/js/games/index.js');
const { recordKey, boardId, rulesText, allBoards, noteGame, readRecords, WINS_LB, LB_PREFIX } = await import('../app/js/records.js');
const defs = (g) => Object.fromEntries(g.settings.map((x) => [x.key, x.def]));
const T = (() => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; })(); // 端末の時刻の今日
const save = (f) => localStorage.setItem('bg-records', JSON.stringify(f(JSON.parse(localStorage.getItem('bg-records')))));

// ① ランキングの番号: 勝った回数1つ＋ヨット2・玉入れ3・弾幕回避9・記憶リレー6・ブラックジャック3 = 24（変えたら本人の登録の作業が変わる）
const boards = allBoards(GAMES);
assert.equal(boards.length, 24, boards.map((b) => b.id).join('\n'));
assert.equal(boards[0].id, WINS_LB);
for (const b of boards) {
  assert.ok(b.id.startsWith(LB_PREFIX), b.id);
  assert.ok(/^[A-Za-z0-9.]+$/.test(b.id) && b.id.length <= 100, `番号は英数字と点だけ・100文字まで: ${b.id}`);
}
assert.equal(new Set(boards.map((b) => b.id)).size, boards.length, '番号が重ならない');
const yacht = GAMES.yacht;
assert.equal(boardId(yacht, defs(yacht)), LB_PREFIX + 'yacht.shortoff');
assert.equal(boardId(yacht, { ...defs(yacht), bonusYacht: true }), null, 'gc に無い設定が最初の値でなければ送らない');
assert.equal(boardId(yacht, { ...defs(yacht), short: true, bonusYacht: true }), LB_PREFIX + 'yacht.shorton', '短い版では2回目のヨットを使わないので送る');
const dm = GAMES.danmaku;
assert.equal(boardId(dm, { ...defs(dm), level: 'hard', time: '60' }), LB_PREFIX + 'danmaku.levelhard.time60');

// ② 鍵と文字
assert.equal(recordKey(yacht, defs(yacht)), 'yacht|short=off|bonusYacht=off|joker=off');
assert.equal(recordKey(yacht, { ...defs(yacht), short: true, joker: true }), 'yacht|short=on|bonusYacht=off|joker=off');
assert.equal(rulesText(yacht, recordKey(yacht, defs(yacht))), '最初の設定');
assert.equal(rulesText(dm, recordKey(dm, { ...defs(dm), level: 'hard', dark: 'on' })), '難しさ: むずかしい・暗やみ: あり');
assert.equal(rulesText(yacht, recordKey(yacht, { ...defs(yacht), short: true })), '短い版: あり');
// あとから足した設定（record.late）は、最初の値なら足す前と同じ鍵（弾幕回避の砲台。2026-12-03 の Codex の点検）
const dmDefs = defs(dm);
assert.ok(!('turret' in dmDefs) || dmDefs.turret === 'off');
assert.equal(recordKey(dm, dmDefs), `danmaku|time=${dmDefs.time}|lives=${dmDefs.lives}|level=${dmDefs.level}|dark=${dmDefs.dark === true ? 'on' : dmDefs.dark === false ? 'off' : dmDefs.dark}|slow=${dmDefs.slow === true ? 'on' : dmDefs.slow === false ? 'off' : dmDefs.slow}`, '砲台なしの鍵は砲台を足す前と同じ');
assert.ok(recordKey(dm, { ...dmDefs, turret: 'on' }).endsWith('|turret=on'), '砲台ありは鍵を分ける');
assert.equal(rulesText(dm, recordKey(dm, { ...dmDefs, turret: 'on' })), 'やられたら砲台: あり');

// ③ 数え方
const best = (value, rules = defs(yacht)) => ({ game: yacht, rules, value });
noteGame('a', { won: true, withHuman: false, best: best(200) });
noteGame('a', { won: true, withHuman: true, best: best(300) }); // 同じ対局は数えない
let r = readRecords();
assert.equal(r.played, 1);
assert.equal(r.hwins, 0, 'CPU だけ相手の勝ちは数えない');
assert.equal(r.best['yacht|short=off|bonusYacht=off|joker=off'].v, 200);
assert.equal(noteGame('b', { won: true, withHuman: true, best: best(150) }).isNew, false, '小さい数字は自己ベストにしない');
assert.equal(noteGame('c', { won: false, withHuman: true, best: best(250) }).isNew, true, '大きい数字は自己ベスト更新');
noteGame('d', { won: false, withHuman: false, best: null });
r = readRecords();
assert.deepEqual([r.played, r.hwins, r.best['yacht|short=off|bonusYacht=off|joker=off'].v], [4, 1, 250]);
// 前の記録（UI・UX の21回目）: 更新したら前の数字と日付を残す。初めての記録には付けない
assert.deepEqual(r.best['yacht|short=off|bonusYacht=off|joker=off'], { v: 250, d: T, pv: 200, pd: T }, '更新したら前の数字と日付');
noteGame('c2', { won: false, withHuman: true, best: best(10, { ...defs(yacht), short: true }) });
assert.deepEqual(readRecords().best['yacht|short=on|bonusYacht=off|joker=off'], { v: 10, d: T }, '初めての記録には前の記録を付けない');
save((a) => ({ ...a, best: { ...a.best, x: { v: 5, d: '2026-01-02T00:00', pv: 3, pd: 'x' }, y: { v: 6, d: T, pv: 1.5 } } }));
r = readRecords();
assert.deepEqual([r.best.x, r.best.y], [{ v: 5, d: '2026-01-02', pv: 3, pd: '' }, { v: 6, d: T }], 'おかしな前の記録は捨てる');
// 前の記録の日付は、前の記録を取った日のまま（今日にしない。上の確認は同じ日どうしで見分けられないため。2026-12-04 の Codex の点検）
save((a) => ({ ...a, best: { ...a.best, 'yacht|short=on|bonusYacht=off|joker=off': { v: 10, d: '2026-01-05' } } }));
noteGame('c3', { won: false, withHuman: true, best: best(20, { ...defs(yacht), short: true }) });
assert.deepEqual(readRecords().best['yacht|short=on|bonusYacht=off|joker=off'], { v: 20, d: T, pv: 10, pd: '2026-01-05' }, '前の記録の日付は前の日のまま');

// CPU 図鑑: 倒した回数を数え、初めての CPU だけ fresh に入る。⭐（hard）は一度付いたら消えない。同じ対局は数えない
assert.deepEqual(r.cpus, {}, '最初は空');
assert.deepEqual(noteGame('e', { won: true, withHuman: false, best: null, beat: ['ピコ', 'ビット'], hard: false }).fresh, ['ピコ', 'ビット']);
assert.deepEqual(noteGame('e', { won: true, withHuman: false, best: null, beat: ['ピコ'], hard: true }).fresh, [], '同じ対局は数えない');
assert.deepEqual(noteGame('f', { won: true, withHuman: false, best: null, beat: ['ピコ', 'ピコ'], hard: true }).fresh, [], '2回目は初めてではない');
noteGame('g', { won: true, withHuman: false, best: null, beat: ['ピコ'], hard: false });
r = readRecords();
assert.deepEqual(r.cpus, { 'ピコ': { n: 3, hard: true, d: T }, 'ビット': { n: 1, hard: false, d: T } }, '同じ対局で同じ名前は1回・⭐は消えない');
// 倒したゲームとはじめて倒した日（UI・UX の21回目）: ゲームは新しい順に8つまで・同じゲームは前へ。前から図鑑にいた CPU（d が無い）にはあとから日を付けない
save((a) => ({ ...a, cpus: { ...a.cpus, 'ルル': { n: 2, hard: false } } }));
for (const [i, gid] of ['reversi', 'gomoku', 'reversi', ...'abcdefgh'.split('')].entries()) noteGame('cg' + i, { won: true, withHuman: false, best: null, beat: ['ルル', 'ピコ'], gameId: gid });
r = readRecords();
assert.deepEqual(r.cpus['ルル'], { n: 13, hard: false, g: ['h', 'g', 'f', 'e', 'd', 'c', 'b', 'a'] }, '前からいた CPU には日を付けず、ゲームは新しい8つ');
assert.equal(JSON.parse(localStorage.getItem('bg-records')).cpus['ルル'].g.length, 8, '残すときも8つまで');
noteGame('cg-r', { won: true, withHuman: false, best: null, beat: ['ピコ'], gameId: 'c' });
assert.deepEqual(readRecords().cpus['ピコ'].g, ['c', 'h', 'g', 'f', 'e', 'd', 'b', 'a'], '同じゲームは前へ動かす（2回入れない）');
assert.equal(readRecords().cpus['ピコ'].d, T, 'はじめて倒した日は変わらない');
save((a) => ({ ...a, cpus: { 'ピコ': { n: 1, hard: false, g: ['x', 3, 'x', null], d: 'nope' } } }));
assert.deepEqual(readRecords().cpus, { 'ピコ': { n: 1, hard: false, g: ['x'] } }, 'おかしなゲームと日は捨てる');
save((a) => ({ ...a, cpus: { 'ピコ': { n: 1, hard: false, g: 'abcdefghij'.split('') } } }));
assert.equal(readRecords().cpus['ピコ'].g.join(''), 'abcdefgh', '読み込むときも8つまで');
save((a) => ({ ...a, cpus: {}, games: {}, recent: [] })); // 下のゲームごとの成績の確認は空から始める
r = readRecords();

// ゲームごとの成績（27回目の案）: ゲームの id ごとに遊んだ数と勝った数。同じ対局は数えない。gameId が無ければ数えない
assert.deepEqual(r.games, {}, 'gameId を渡していない対局は数えない');
noteGame('h', { won: true, withHuman: false, best: null, gameId: 'flags' });
noteGame('h', { won: true, withHuman: false, best: null, gameId: 'flags' });
noteGame('i', { won: false, withHuman: true, best: null, gameId: 'flags' });
noteGame('j', { won: false, withHuman: false, best: null, gameId: 'reversi' });
assert.deepEqual(readRecords().games, { flags: { p: 2, w: 1 }, reversi: { p: 1, w: 0 } }, 'ゲームごとに遊んだ数・勝った数');
localStorage.setItem('bg-records', JSON.stringify({ ...JSON.parse(localStorage.getItem('bg-records')), games: { a: { p: 2, w: 9 }, b: { p: 0, w: 0 }, c: { p: 'x' }, d: null } }));
assert.deepEqual(readRecords().games, { a: { p: 2, w: 2 } }, 'おかしな値は捨て、勝ちは遊んだ数を超えない');

// 決着があとで直る毎フレーム動くゲーム（revise。エアホッケーの延長。2026-11-20 の Codex の点検）: 同じ対局の勝ちの数だけ今の結果に直し、遊んだ数は増やさない
{
  const h0 = readRecords().hwins, p0 = readRecords().played;
  noteGame('k', { won: false, withHuman: true, best: null, gameId: 'hockey', revise: true });
  noteGame('k', { won: true, withHuman: true, best: null, gameId: 'hockey' });
  assert.deepEqual([readRecords().hwins, readRecords().games.hockey], [h0, { p: 1, w: 0 }], 'revise を付けなければ同じ対局は直さない');
  noteGame('k', { won: true, withHuman: true, best: null, gameId: 'hockey', revise: true });
  noteGame('k', { won: true, withHuman: true, best: null, gameId: 'hockey', revise: true });
  r = readRecords();
  assert.deepEqual([r.hwins, r.played, r.games.hockey], [h0 + 1, p0 + 1, { p: 1, w: 1 }], '延長のあと勝ったら、負けを勝ちに直す（2回届いても1回）');
  noteGame('k', { won: false, withHuman: true, best: null, gameId: 'hockey', revise: true });
  r = readRecords();
  assert.deepEqual([r.hwins, r.games.hockey], [h0, { p: 1, w: 0 }], '勝ちが負けに直ったら戻す');
}

// 遊んだ日（days。2026-12-04 の UI・UX の23回目。ランキングの暦）: 今日の数は今日 played に数えた数（ここまで全部今日。同じ対局・revise の直しは足さない）。
// おかしな日付・数は捨て、古い日から捨てて最大120日
{
  r = readRecords();
  assert.deepEqual(r.days, { [T]: r.played }, '今日の数は遊んだ対局の数と同じ');
  save((a) => ({ ...a, days: { ...a.days, '2026-13-01': 2, 'x': 1, '2026-01-02': 0, '2026-01-03': 1.5, '2026-01-04': 3 } }));
  assert.deepEqual(readRecords().days, { [T]: r.played, '2026-01-04': 3 }, 'おかしな日付・数は捨てる');
  save((a) => ({ ...a, days: Object.fromEntries(Array.from({ length: 130 }, (_, i) => [`2025-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, 1])) }));
  noteGame('day-max', { won: false, withHuman: false, best: null, gameId: 'reversi' });
  const days = readRecords().days;
  assert.equal(Object.keys(days).length, 120, '最大120日');
  assert.equal(days[T], 1, '今日を足す');
  assert.ok(!('2025-01-01' in days) && '2025-05-18' in days, '古い日から捨てる');
}
// 日付をまたいで遊んだ対局は、その時の日付に数える（ページを開いた日を使い続けない。2026-12-04 の Codex の点検で足した）
{
  const RealDate = Date;
  const at = (iso) => { globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [iso])); } static now() { return new RealDate(iso).getTime(); } }; };
  try {
    save((a) => ({ ...a, days: {} }));
    at('2027-03-01T23:59:00');
    noteGame('cross-1', { won: false, withHuman: false, best: null, gameId: 'reversi' });
    at('2027-03-02T00:01:00');
    noteGame('cross-2', { won: false, withHuman: false, best: null, gameId: 'reversi' });
    assert.deepEqual(readRecords().days, { '2027-03-02': 1, '2027-03-01': 1 }, '日付をまたいだ対局は次の日に数える');
  } finally { globalThis.Date = RealDate; }
}

// ④ 弾幕回避: 当たった人はその時刻、最後の1人は last の手の時刻、時間切れまで残った人は時間いっぱい
const st = { rules: { time: '90' }, dead: [12000, null, null] };
assert.equal(dm.record.of(st, 0, []), 12000);
assert.equal(dm.record.of(st, 1, [{ p: 1, t: 'last', ms: 31000 }]), 31000);
assert.equal(dm.record.of(st, 2, []), 90000);
assert.equal(dm.record.fmt(31049), '31.0秒');

console.log('records OK');
