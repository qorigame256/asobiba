// 2026-12-24 の点検の直し（組 B: 判子・点・成績と、盤の描き直し）の、画面に頼らない確認（node tools/probes/tenken1224-b-logic.mjs。数秒）。
//   結果の形と音・順位で点・勝ちに数える人・勝ちの色・一覧の番号・選びかけの駒・「王手！」の字・数え上がり。色と見た目の決まりは tenken1223-css-logic.mjs。
//   1行ずつ OK / NG を出し、NG があれば終了コード 1。
import { readFileSync } from 'node:fs';

/* ---------- 偽の画面と時計（読み込みより先に置く） ---------- */
let clock = 1.7e12;
Date.now = () => clock;
globalThis.setTimeout = () => 0;
globalThis.setInterval = () => 0;
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.dataset = {}; this.style = { setProperty() {}, removeProperty() {} }; this.on = {}; this.attrs = {}; this.textContent = ''; this.cls = new Set(); this.parentElement = null; }
  get className() { return [...this.cls].join(' '); }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() { const c = this.cls; return { add: (...a) => a.forEach((x) => c.add(x)), remove: (...a) => a.forEach((x) => c.delete(x)), contains: (x) => c.has(x), toggle: (x, f = !c.has(x)) => { if (f) c.add(x); else c.delete(x); return f; } }; }
  set innerHTML(v) { this.children = []; this.html = v; }
  get innerHTML() { return this.html ?? ''; }
  append(...a) { for (const x of a) if (x instanceof El) { x.parentElement = this; this.children.push(x); } }
  appendChild(x) { this.append(x); return x; }
  prepend(...a) { this.append(...a); }
  insertAdjacentHTML() {} insertBefore(x) { this.append(x); } replaceChildren(...a) { this.children = []; this.append(...a); }
  remove() { const p = this.parentElement; if (p) p.children = p.children.filter((x) => x !== this); }
  setAttribute(k, v) { if (k === 'class') this.className = v; else this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k, f) { (this.on[k] ??= []).push(f); } removeEventListener() {}
  get isConnected() { return true; }
  get offsetWidth() { return 100; } getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }; }
  get all() { return this.children.flatMap((c) => [c, ...c.all]); }
  byClass(c) { return this.all.filter((e) => e.cls.has(c)); }
  querySelectorAll(q) { const m = /^\.([\w-]+)$/.exec(q); return m ? this.byClass(m[1]) : []; } querySelector(q) { return this.querySelectorAll(q)[0] ?? null; }
  closest() { return null; } contains() { return false; } animate() { return {}; } getAnimations() { return []; } focus() {}
  get hears() { return !!this.onclick || !!this.on.click; }
  click() { const e = { target: this, currentTarget: this, preventDefault() {}, stopPropagation() {}, detail: 1 }; this.onclick?.(e); (this.on.click ?? []).forEach((f) => f(e)); }
}
globalThis.document = { createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (t) => t, addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], body: new El('body'), documentElement: new El('html'), head: new El('head') };
globalThis.window = { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, removeEventListener() {} };
globalThis.matchMedia = window.matchMedia;
globalThis.requestAnimationFrame = () => 0;

const { GAMES, seatPoints, winnersOf } = await import('../../app/js/games/index.js');
const { endSound } = await import('../../app/js/sound.js');
const { mulberry32, upAgo, upAgain } = await import('../../app/js/games/util.js');
Math.random = mulberry32(1224);

let bad = 0;
const same = (name, got, want) => { const [a, b] = [got, want].map((x) => JSON.stringify(x)); if (a !== b) bad += 1; console.log(`${a === b ? 'OK' : 'NG'}  ${name}${a === b ? '' : ` … ${a} でなく ${b} のはず`}`); };
const rulesOf = (G, r = {}) => ({ ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...r });
const seats = (n) => Array.from({ length: n }, (_, p) => p);
const sounds = (res, n) => seats(n).map((p) => endSound(res, p));
const opts = (n, me, x = {}) => ({ me, names: seats(n).map((p) => 'P' + p), away: [], sub: [], canMove: false, onMove() {}, fresh: false, rules: {}, ...x });
const draw = (G, s, o, root = new El('div')) => { G.render(root, s, o); return root; };
// CPU どうしで決着まで打つ（カードゲーム）
function finish(G, n, seed, r) {
  const rules = rulesOf(G, r);
  let s = G.init(n, seed, { rules });
  for (let i = 0; i < 6000 && !G.result(s); i++) {
    const p = seats(n).find((q) => G.canAct(s, q));
    s = G.apply(s, p === undefined ? { ...G.referee(s).move, p: -1 } : { ...G.cpu(s, p, rules), p });
  }
  return s;
}
const won = (root, c = 'cc-opp') => root.byClass(c).map((e) => e.cls.has('won'));

/* ---------- 結果の形・音・順位で点 ---------- */
{
  const H = GAMES.hitai;
  const s = { ...H.init(4, 3, { rules: rulesOf(H) }), over: true, chips: [12, 30, 12, 9], ranking: [1, 0, 2, 3] };
  same('ひたいカード: 同じ持ち点の2人は同じ順位・同じ音', [H.result(s).place, sounds(H.result(s), 4)], [[2, 1, 2, 4], ['draw_game', 'win', 'draw_game', 'lose']]);
}
same('順位で点: 引き分けでも、先に抜けた人とは差が付く', seatPoints({ winner: null, draw: true, ranking: [0, 1, 2, 3], place: [1, 1, 3, 4] }, 4), [2, 2, 1, 0]);
same('順位で点: 全員が同じ順位の引き分けは0点', seatPoints({ winner: null, draw: true, place: [1, 1, 1] }, 3), [0, 0, 0]);
same('音: 勝った人がいない引き分けは、全員が引き分けの音', [0, 1, -1].map((p) => endSound({ winners: [], draw: true }, p)), ['draw_game', 'draw_game', 'draw_game']);
same('音: みんなの負けは、観戦の人だけ引き分けの音', [0, 1, -1].map((p) => endSound({ winners: [], side: 'none' }, p)), ['lose', 'lose', 'draw_game']);
{
  const G = GAMES.seesaw;
  const s = { ...G.init(3, 1, { rules: rulesOf(G, { games: 3 }) }), phase: 'end', falls: [1, 1, 1], last: { p: 0, fell: true } };
  same('シーソー: 落とした回数がみんな同じなら、だれの勝ちにもしない', [winnersOf(G.result(s)), sounds(G.result(s), 3)], [[], ['draw_game', 'draw_game', 'draw_game']]);
  same('シーソー: 1回戦でぴったり釣り合ったら全員の勝ち', winnersOf(G.result({ ...s, rules: { ...s.rules, games: 1 }, last: { p: 0, fell: false } })), [0, 1, 2]);
}
{
  const G = GAMES.speed;
  const at = (place) => ({ ...G.init(place.length, 1, { rules: rulesOf(G) }), place });
  const res = (place) => G.result(at(place));
  same('スピード: 下が並んでも、2位は「負け」にならない', sounds(res([1, 3, 2, 3]), 4), ['win', 'lose', 'draw_game', 'lose']);
  same('スピード: 1位が並んだら2人とも勝ち', winnersOf(res([1, 1, 3, 4])), [0, 1]);
  same('スピード: 引き分けではだれにも勝ちの色を付けない', [won(draw(G, at([1, 1]), opts(2, 0)), 'sp-side'), won(draw(G, at([1, 2]), opts(2, 0)), 'sp-side').filter(Boolean).length], [[false, false], 1]);
}
{
  const G = GAMES.poker;
  const s = { ...finish(G, 4, 9), wins: [3, 5, 3, 1], ranking: [1, 0, 2, 3] };
  same('ポーカー: チップなしの2位は「負け」にならない', sounds(G.result(s), 4), ['draw_game', 'win', 'draw_game', 'lose']);
  same('ポーカー: 同点優勝は2人とも勝ち', winnersOf(G.result({ ...s, wins: [5, 5, 3, 1], ranking: [0, 1, 2, 3] })), [0, 1]);
  same('ポーカー: 一覧の番号が順位と同じ', draw(G, s, opts(4, 0)).all.filter((e) => e.tagName === 'LI' && e.parentElement.cls.has('df-ranking')).map((e) => e.value), [1, 2, 2, 4]);
}

/* ---------- 引き分けの前に脱落した人 ---------- */
{
  const G = GAMES.hasami;
  // 4つの局面をくり返させて、同じ局面の3回目で引き分けにする
  const run = (out) => {
    let s = G.init({ rules: rulesOf(G, { players: 3, goal: 'all' }), seed: 1 });
    if (out) s = { ...s, board: s.board.map((v) => (v === 2 ? null : v)), alive: [true, true, false], out: [{ p: 2, why: 'gone' }], taken: [4, 5, 0] };
    const back = {};
    for (let i = 0; i < 60 && !G.result(s); i++) {
      const p = G.turn(s);
      const N2 = s.board.length;
      let m = back[p];
      if (m === undefined) { for (m = 0; m < N2 * N2; m++) { const x = G.apply(s, m); if (x && !x.last.cap.length) break; } }
      back[p] = (m % N2) * N2 + Math.floor(m / N2);
      s = G.apply(s, m);
    }
    return G.result(s);
  };
  const [a, b] = [run(true), run(false)];
  same('はさみ将棋3人: 引き分けの前に脱落した人は3位', [a.winner, a.repeat, a.place, seatPoints(a, 3)], [null, true, [1, 1, 3], [1, 1, 0]]);
  same('はさみ将棋3人: だれも脱落しない引き分けは差を付けない', [b.winner, b.place, seatPoints(b, 3)], [null, undefined, [0, 0, 0]]);
  same('はさみ将棋: かくれ大将のときだけ待ったを出さない', [{ king: 'on' }, { king: 'off' }, {}, undefined].map((r) => G.noUndo(r)), [true, false, false, false]);
}
for (const n of [3, 4]) {
  const G = GAMES.shogi;
  const rules = rulesOf(G, { players: n });
  // 1人目が脱落した所から、手数の上限の1つ前に進めて引き分けにする
  let s = G.init({ rules, seed: 1 });
  s = { ...s, board: s.board.map((v) => (v && v >> 4 === n - 1 ? 0 : v)), alive: seats(n).map((q) => q !== n - 1), out: [n - 1], ply: 100000 };
  const res = G.result(G.apply(s, G.cpu(s, G.turn(s), { ...rules, cpu: 'weak' })));
  same(`将棋${n}人: 引き分けの前に脱落した人は${n}位`, [res.winner, res.place, seatPoints(res, n).at(-1)], [null, seats(n).map((q) => (q === n - 1 ? n : 1)), 0]);
}

/* ---------- 勝ちに数える人 ---------- */
for (const [id, r, n] of [['nim', {}, 4], ['babanuki', {}, 4], ['yubisuma', {}, 4], ['nim', {}, 2], ['babanuki', {}, 2]]) {
  const G = GAMES[id];
  let ng = 0; const pts = new Set();
  for (let seed = 1; seed <= 20; seed++) {
    const res = G.result(finish(G, n, seed, r));
    const w = new Set(winnersOf(res));
    if (seats(n).some((p) => w.has(p) !== (endSound(res, p) === 'win')) || w.size !== n - 1) ng += 1;
    pts.add(seatPoints(res, n).sort((a, b) => b - a).join());
  }
  same(`${G.name}（${n}人）: 「勝ち！」の判子の人と、勝ちに数える人が同じ`, ng, 0);
  if (n === 4) same(`${G.name}: 順位で点の値は変わらない`, [...pts], [id === 'nim' ? '1,1,1,0' : '3,2,1,0']);
}
same('石取り: 3人以上の負けの文', GAMES.nim.resultText({ winner: null, winners: [0, 2], loser: 1, ender: 1 }, 0, (p) => 'P' + p), 'P1が最後の1個を取って負け！');

/* ---------- 勝ちの色 ---------- */
{
  const G = GAMES.daifugo;
  const s = finish(G, 4, 5, { match: 3 });
  const at = (pts) => ({ ...s, ranking: [2, 0, 1, 3], match: { ...s.match, pts } });
  same('大富豪: 何回か勝負の勝ちの色は合計点の優勝者', won(draw(G, at([2, 5, 4, 6]), opts(4, -1))), [false, false, false, true]);
  same('大富豪: 同点優勝は全員に勝ちの色', won(draw(G, at([2, 6, 4, 6]), opts(4, -1))), [false, true, false, true]);
  same('大富豪: 回の間は、その回の1位に付く', won(draw(G, { ...at([2, 5, 4, 6]), phase: 'gap' }, opts(4, -1))), [false, false, true, false]);
}
{
  const G = GAMES.colors;
  const s = G.init(4, 3, { rules: rulesOf(G, { match: 3 }) });
  same('いろあわせ: 点数で勝負の同点優勝は全員に勝ちの色', won(draw(G, { ...s, winner: 0, match: { ...s.match, pts: [46, 10, 46, 0], final: true } }, opts(4, -1))), [true, false, true, false]);
  same('いろあわせ: 決着の前は、だれにも付かない', won(draw(G, s, opts(4, -1))), [false, false, false, false]);
}

/* ---------- 選びかけの駒を次の対局へ残さない ---------- */
const shape = (root) => root.all.map((e) => e.className + (e.attrs.fill ?? '')).join('|');
for (const [id, r, n] of [['hasami', {}, 2], ['hasami', { players: 3 }, 3], ['shogi', {}, 2], ['shogi', { players: 3 }, 3], ['shogi', { players: 4 }, 4], ['shogi', { size: 'zoo' }, 2], ['shogi', { size: 'mini' }, 2], ['mancala', {}, 2]]) {
  const G = GAMES[id];
  const rules = rulesOf(G, r);
  const mk = (seed) => G.init({ rules, seed });
  const s = mk(11);
  const me = G.turn(s);
  const o = (gk, x) => opts(n, me, { canMove: true, rules, gk, ...x });
  const plain = shape(draw(G, mk(12), o('b')));
  let kept = 0; let left = 0;
  const count = draw(G, s, o('a')).all.filter((e) => e.hears).length;
  for (let k = 0; k < count; k++) {
    let sent = false;
    draw(G, s, o('x')); // 前の選びを消す
    const root = draw(G, s, o('a', { onMove: () => { sent = true; } }));
    root.all.filter((e) => e.hears)[k]?.click();
    if (sent) continue;
    if (shape(draw(G, s, o('a'))) !== plain) kept += 1;
    if (shape(draw(G, mk(12), o('b'))) !== plain) left += 1;
  }
  same(`${G.name}${JSON.stringify(r)}: 選んだ駒は同じ対局では残り、次の対局へは残らない`, [kept > 0, left], [true, 0]);
}

/* ---------- 「王手！」の字 ---------- */
for (const [name, r, n] of [['2人', {}, 2], ['3人', { players: 3 }, 3], ['4人', { players: 4 }, 4], ['3×4', { size: 'zoo' }, 2]]) {
  const G = GAMES.shogi;
  const rules = rulesOf(G, r);
  let hit = null;
  for (let seed = 1; seed < 60 && !hit; seed++) {
    let s = G.init({ rules, seed });
    for (let k = 0; k < 160 && !G.result(s) && !hit; k++) {
      const m = G.cpu(s, G.turn(s), { ...rules, cpu: 'weak' });
      const nx = G.apply(s, m);
      if (!nx) break;
      if (!G.result(nx) && G.sound(s, nx, m) === 'oute') hit = { prev: s, s: nx };
      s = nx;
    }
  }
  const me = G.turn(hit.s);
  const root = new El('div');
  const shown = () => root.byClass('sg-oute').length;
  const o = (x) => opts(n, me, { rules, gk: 'a', ...x });
  const log = [];
  clock += 1e5;
  draw(G, hit.prev, o(), root); draw(G, hit.s, o({ canMove: true, fresh: true }), root); log.push(shown());
  clock += 300;
  root.all.find((e) => e.hears && (e.cls.has('sg3-hit') || e.cls.has('sg-cell'))).click(); log.push(shown());
  same(`将棋${name}: 「王手！」の間に駒を押しても字が残る`, log, [1, 1]);
  clock += 5000;
  draw(G, hit.prev, o(), root); log.push(shown()); clock += 550;
  draw(G, hit.s, o({ canMove: true, fresh: true }), root);
  same(`将棋${name}: 「さっきの手」でも「王手！」が出る`, [log[2], shown()], [0, 1]);
}

/* ---------- 「ゴールまで」の数え上がり ---------- */
{
  upAgain();
  const got = [upAgo('a'), upAgo('b')];
  clock += 400;
  got.push(upAgo('a'), upAgo('b'), upAgo('a')); // ふりかえりの描き直し（終わりの局面と見ている局面を行き来する）
  same('数え上がり: 2つの局面を行き来しても続きから', got, [0, 0, 400, 400, 400]);
  upAgo('c'); same('数え上がり: 3つ前のものは最初から', upAgo('b'), 0);
  clock += 100; upAgain(); same('数え上がり: 忘れさせたら最初から', upAgo('c'), 0);
  const main = readFileSync(new URL('../../app/js/main.js', import.meta.url), 'utf8');
  same('数え上がり: 待ったで手が戻ったら忘れさせる', /S\.moves\.length < c\.len\) \{[^\n]*\n\s*upAgain\(\)/.test(main), true);
}

console.log(bad ? `NG ${bad}件` : 'tenken1224-b OK');
process.exitCode = bad ? 1 : 0;
