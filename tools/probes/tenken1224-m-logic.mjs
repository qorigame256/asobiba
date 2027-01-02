// 2026-12-24 の網羅点検の直しのうち、CPU の手までの待ち時間・決着の王冠と点の線・盤の高さの、画面に頼らない部分の確認（node tools/probes/tenken1224-m-logic.mjs。5秒ほど）。
//   1行ずつ OK / NG を出し、NG があれば終了コード 1。main.js は画面が無いと読めないので、確かめる関数の字だけを切り出して仮の時計で動かす。
//   本当の部屋で札が配り終わるまで待つことは tenken1224-m-two.mjs。
import fs from 'node:fs';
import { performance as perf } from 'node:perf_hooks';

const W = 340, HH = 500;
const pen = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
class El {
  constructor(tag) { this.tag = tag; this.tagName = String(tag).toUpperCase(); this.children = []; this.parentElement = null; this.style = { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } }; this.dataset = {}; this.on = {}; this.textContent = ''; this._cls = new Set(); this.clientWidth = W; this.clientHeight = HH; this.scrollLeft = 0; this.attrs = {}; }
  get parentNode() { return this.parentElement; }
  get firstElementChild() { return this.children[0] ?? null; }
  get className() { return [...this._cls].join(' '); }
  set className(v) { this._cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() { const c = this._cls; return { add: (...a) => a.forEach((x) => c.add(x)), remove: (...a) => a.forEach((x) => c.delete(x)), contains: (x) => c.has(x), toggle: (x, f = !c.has(x)) => { if (f) c.add(x); else c.delete(x); return f; } }; }
  set innerHTML(v) { this._html = v; for (const c of this.children) if (c instanceof El) c.parentElement = null; this.children = []; }
  get innerHTML() { return this._html ?? ''; }
  append(...a) { for (const x of a) { if (x instanceof El) { x.remove(); x.parentElement = this; } this.children.push(x); } }
  appendChild(x) { this.append(x); return x; }
  prepend(...a) { for (const x of a) { x.parentElement = this; this.children.unshift(x); } }
  insertAdjacentHTML(_, h) { (this._ins ??= []).push(h); }
  insertBefore(x) { this.append(x); return x; }
  remove() { const p = this.parentElement; if (p) p.children = p.children.filter((x) => x !== this); this.parentElement = null; }
  replaceWith(x) { const p = this.parentElement; if (!p) return; x.parentElement = p; p.children = p.children.map((c) => (c === this ? x : c)); this.parentElement = null; }
  replaceChildren(...a) { this.children = []; this.append(...a); }
  contains(x) { for (let e = x; e; e = e.parentElement) if (e === this) return true; return false; }
  matches(q) { return q.split(',').some((s) => { s = s.trim(); if (/^[a-z]+$/.test(s)) return this.tag === s; const c = /^\.([\w-]+)$/.exec(s); if (c) return this._cls.has(c[1]); return false; }); }
  closest(q) { for (let e = this; e; e = e.parentElement) if (e.matches(q)) return e; return null; }
  get isConnected() { return body.contains(this); }
  setAttribute(k, v) { this.attrs[k] = v; } getAttribute(k) { return this.attrs[k] ?? null; } hasAttribute(k) { return k in this.attrs; } removeAttribute(k) { delete this.attrs[k]; }
  setPointerCapture() {} hasPointerCapture() { return false; } releasePointerCapture() {} getAnimations() { return []; } animate() { return { finished: Promise.resolve(), cancel() {} }; }
  addEventListener(k, f) { (this.on[k] ??= []).push(f); }
  removeEventListener(k, f) { this.on[k] = (this.on[k] ?? []).filter((x) => x !== f); }
  fire(k, e = {}) { const ev = { type: k, defaultPrevented: false, preventDefault() { ev.defaultPrevented = true; }, stopPropagation() {}, pointerId: 1, isPrimary: true, pointerType: 'touch', button: 0, buttons: 1, detail: 1, target: this, currentTarget: this, ...e }; (this.on[k] ?? []).slice().forEach((f) => f(ev)); this['on' + k]?.(ev); return ev; }
  getContext() { return this._pen ??= pen(); } toDataURL() { return 'data:,'; }
  getBoundingClientRect() { return this._rect ?? { left: 0, top: 0, right: W, bottom: HH, width: W, height: HH, x: 0, y: 0 }; }
  get offsetWidth() { return W; } get offsetHeight() { return HH; }
  get all() { return this.children.flatMap((c) => (c instanceof El ? [c, ...c.all] : [])); }
  querySelectorAll(q) { return this.all.filter((e) => q.split(',').some((s) => { s = s.trim().split(/\s+/).at(-1); const m = /^([a-z]*)((?:\.[\w-]+)*)$/.exec(s); if (!m) return false; if (m[1] && e.tag !== m[1]) return false; return m[2].split('.').filter(Boolean).every((c) => e._cls.has(c)); })); }
  querySelector(q) { return this.querySelectorAll(q)[0] ?? null; }
  focus() { document.activeElement = this; } blur() { if (document.activeElement === this) document.activeElement = body; }
  scrollIntoView() {} click() { this.fire('click', { detail: 0 }); }
}
const body = new El('body');
globalThis.document = { createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (t) => t, body, activeElement: body, documentElement: new El('html'), visibilityState: 'visible', querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {}, removeEventListener() {} };
globalThis.window = { innerHeight: 800, innerWidth: 400, scrollY: 0, scrollBy() {}, scrollTo() {}, devicePixelRatio: 1, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, removeEventListener() {} };
globalThis.matchMedia = window.matchMedia;
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = () => 0; // ゲームの中の予約は動かさない
globalThis.setInterval = () => 0;
let seed = 7;
Math.random = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed / 4294967296; };

const { GAMES } = await import('../../app/js/games/index.js');
let bad = 0;
const ok = (name, v, more = '') => { console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : '  ' + JSON.stringify(more)}`); if (!v) bad++; };
const rulesOf = (G, over = {}) => ({ ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...over });

/* ---------- 前の手の動きを見せ終わってから打つ（ゲームの cpuDelay） ---------- */
// 盤のゲームを CPU どうしで最後まで打ち、決着していない局面を全部返す
function boards(id, over, games) {
  const G = GAMES[id], rules = rulesOf(G, { cpu: 'weak', ...over }), out = [];
  for (let g = 0; g < games; g++) {
    let s = G.init({ rules, seed: 100 + g });
    for (let i = 0; i < 400 && !G.result(s); i++) { const n = G.apply(s, G.cpu(s, G.turn(s), rules)); if (!n) throw new Error(id + ' の CPU が打てない手'); s = n; if (!G.result(s)) out.push(s); }
  }
  return out;
}
// need(局面) = 動きが見え終わる ms（待たなくてよい手は 0）。待ち過ぎない（need より 0.7秒より長くしない）ことも見る
function waits(name, id, over, games, need, min = 3) {
  const G = GAMES[id];
  let seen = 0; const short = [], long = [];
  for (const s of boards(id, over, games)) {
    const n = need(s), d = G.cpuDelay?.(s) ?? 600;
    if (n > 600) seen++;
    if (d < n) short.push([n, d]);
    if (d > Math.max(600, n + 700)) long.push([n, d]);
  }
  ok(name, seen >= min && !short.length && !long.length, { seen, short: short.slice(0, 3), long: long.slice(0, 3) });
}
waits('光線の鏡: 光った手のあとは「先」の印が滑り終わり、「もう1手！」が0.6秒は見えるまで', 'kousen', {}, 3, (s) => (s.ply % 2 === 0 && s.lit ? 300 + (Math.max(...s.beams.map((b) => b.length)) + 1) * 55 + 1050 + 600 : 0));
const sow = (s) => { const n = s.last?.sown?.length ?? 0; return n * Math.min(150, 2400 / Math.max(1, n)); };
waits('マンカラ: 石をまき終わるまで', 'mancala', {}, 3, (s) => sow(s) && sow(s) + 250);
waits('マンカラ: 4人でも', 'mancala', { players: 4 }, 2, (s) => sow(s) && sow(s) + 250);
waits('満ち潮の島: 潮が上がった直後だけ', 'shio', {}, 3, (s) => (s.gain ? 1220 : 0));
waits('海戦ゲーム: サルボの最後の弾の印まで', 'kaisen', { salvo: 'on' }, 2, (s) => (s.last?.salvo?.length > 1 ? (s.last.salvo.length - 1) * 140 + 590 : 0));
waits('海戦ゲーム: 1発のときは今までどおり', 'kaisen', {}, 1, () => 0, 0);
waits('多数決の陣地: 陣地が決まったら点の札が飛ぶまで', 'tasuu', {}, 4, (s) => (s.zones[s.last]?.length >= 5 ? 1660 : 0));
waits('多数決の陣地: 一斉に置くで石が開いたら落ちきるまで', 'tasuu', { together: true }, 3, (s) => (s.rev && s.pend.every((x) => x === null) ? (s.rev.picks.some((z) => s.zones[z].length >= 5 || s.shut[z]) ? 1900 : 1350) : 0));
waits('三すくみの駒: 取った手の「ポン！」が出終わるまで', 'sukumi', {}, 6, (s) => (s.last?.took !== null ? 1100 : 0));
waits('三すくみの駒: 伏せ駒でぶつかった手も', 'sukumi', { fuse: true }, 4, (s) => (s.last?.took !== null || s.last?.fight ? 1100 : 0));
waits('灯りの陣取り: 灯りの色が広がり終わるまで', 'akari', {}, 1, () => 1200);
waits('重さの手番: 取られた重さで重りが時計に着くまで', 'omosa', { burden: true }, 4, (s) => (s.last?.cap > 0 ? 1750 : 0));
waits('かべ置きレース: 遠くなった「+2」が出てから', 'kabe', { cpu: 'strong' }, 2, (s) => { // 数字の欄（info）に「+2」が出る手だけ
  return GAMES.kabe.info(s).includes('kw-plus') ? 1200 : 0;
});
{ // 石取り（カードゲームの形）: 山を分けた手のあとだけ
  const G = GAMES.nim;
  ok('石取り: 山を分けた石が滑り終わるまで', G.cpuDelay({ last: { split: true } }) >= 1060 && G.cpuDelay({ last: { k: 2 } }) === undefined && G.cpuDelay({ last: null }) === undefined);
}
/* ---------- 早送りでも見せ終わる（ffDelay） ---------- */
ok('ビリヤード: 早送りでも転がりを見せ終わる', GAMES.billiards.ffDelay({ last: { d: 120 } }) === 4200 && GAMES.billiards.ffDelay({ last: null }) === 200);
ok('ペンギンの氷割り: 早送りでも氷が沈むのを見せる', GAMES.koori.ffDelay({}) >= 600);
ok('神経衰弱: 早送りでもはずれの2枚を見せる', GAMES.memory.ffDelay({ open: [1, 2] }) === 1300 && GAMES.memory.ffDelay({ open: [1] }) === 200);

/* ---------- main.js: 配り終わるまで・顔合わせが消えるまで待つ ---------- */
const src = fs.readFileSync(new URL('../../app/js/main.js', import.meta.url), 'utf8');
const take = (name) => {
  const m = new RegExp(`^function ${name}\\((?:.*\\}|[\\s\\S]*?^\\})$`, 'm').exec(src) ?? new RegExp(`^(?:const|let) (${name} = .*)$`, 'm').exec(src);
  if (!m) throw new Error(`main.js に ${name} が無い`);
  return m[1] ?? `${name} = ${m[0]}`;
};
const T = { t: 1e12, q: [] };
const later = (fn, ms = 0) => { T.q.push({ at: T.t + Math.max(0, ms), fn }); };
const go = (ms) => { const end = T.t + ms; for (;;) { const x = T.q.filter((y) => y.at <= end).sort((a, b) => a.at - b.at)[0]; if (!x) break; T.q.splice(T.q.indexOf(x), 1); T.t = Math.max(T.t, x.at); x.fn(); } T.t = end; };
function box(names, over) {
  const w = { Date: { now: () => T.t }, performance: { now: () => T.t }, setTimeout: later, clearTimeout() {}, ...over };
  const env = new Proxy(w, { has: (o, k) => typeof k === 'string', get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : k in globalThis ? globalThis[k] : () => undefined), set: (o, k, v) => { o[k] = v; return true; } });
  new Function('env', `with (env) { ${names.map(take).join(';\n')} }`)(env);
  return w;
}
// CPU が1手打つまでの ms。fly = 札が着くまで、intro = 顔合わせが消えるまで、at・then = 途中で変える
function cpuAt({ fly = 0, intro = 0, moves = [], game = {}, ff = false, skip = 0 }) {
  const t0 = T.t; let at = null;
  T.q = [];
  const G = { multi: true, canAct: () => true, turn: () => 0, result: () => null, cpu: () => ({ t: 'x' }), apply: () => ({}), ...game };
  const w = box(['CPU_DELAY_MS', 'FF_DELAY_MS', 'flyLeft', 'scheduleCpu'], {
    cpuSeq: 0, lookLeft: () => 0, lookGone: () => false, cpuOnlyLeft: () => ff, cpuPlays: () => true, rulesOf: () => ({}), replay: () => ({}), introUntil: t0 + intro,
    flights: new Map(fly ? [['a', { t0, delay: fly - 470, dur: 470 }], ['b', { t0, delay: 0, dur: 280 }]] : []), pushMove: () => { at ??= T.t; }, render() {},
    S: { isHost: true, mode: 'online', order: ['cpu1'], cpuKeys: [], moves, gameId: 'x', round: 1 },
  });
  w.scheduleCpu(G, {}, null);
  if (skip) { go(skip); w.introUntil = 0; w.flights.clear(); }
  go(20000);
  return at - t0;
}
ok('配る札: CPU は配り終わってから打つ', cpuAt({ fly: 2900, intro: 1670 }) >= 2840 && cpuAt({ fly: 2900, intro: 1670 }) <= 3000, cpuAt({ fly: 2900, intro: 1670 }));
ok('配る札: 2勝負目からの配りも待つ', cpuAt({ fly: 1500, moves: [1, 2, 3] }) >= 1440, cpuAt({ fly: 1500, moves: [1, 2, 3] }));
ok('配る札: 飛んでいる札が無ければ今までどおり0.6秒', cpuAt({ moves: [1] }) === 600 && cpuAt({}) === 600);
ok('配る札: 早送りの間は待たない', cpuAt({ fly: 1500, moves: [1], ff: true }) === 200);
ok('配る札: 同時に動く遊びの2手目からは待たない', cpuAt({ fly: 1500, moves: [1], game: { realtime: true } }) === 600 && cpuAt({ fly: 1500, game: { realtime: true } }) >= 1440);
ok('配る札: 押して飛ばしたら、すぐ打つ', cpuAt({ fly: 2900, intro: 1670, skip: 1000 }) <= 1260, cpuAt({ fly: 2900, intro: 1670, skip: 1000 }));
ok('顔合わせ: 盤の遊びの1手目は顔合わせが消えてから', cpuAt({ intro: 1550, game: { multi: false } }) >= 1490 && cpuAt({ intro: 1550, moves: [1], game: { multi: false } }) === 600, cpuAt({ intro: 1550, game: { multi: false } }));

/* ---------- main.js: 数え上げを待つ間の王冠・煙・炎・点の線 ---------- */
{
  const q = new Map();
  const nodes = [], card = () => ({ classList: { add() {} }, append: (e) => nodes.push(e) });
  const page = () => { nodes.length = 0; };
  const find = (c) => nodes.filter((e) => e.className.split(' ').some((x) => c.includes(x)));
  const doc = { createElement: () => new El('span'), querySelectorAll: (s) => (s === '.turn-flame.grow' ? find(['grow']) : find(s.split(',').map((x) => x.trim().slice(1)))), querySelector: () => q.get('svg') ?? null };
  const w = box(['timerKey', 'endLeft', 'flameSeen', 'flameFx', 'FLARE_MS', 'addCrown', 'addFlame', 'crownLater', 'trailLater'], {
    document: doc, endText: null, resultKey: () => 'r', SMOKE_MS: 800, FLARE_MS: 450, crownAt: { key: null, t: 0 }, streakKey: () => 'k', trailMemo: { key: 'x', rows: [], at: T.t },
    S: { gameId: 'dots', round: 1, seed: 5, moves: [1, 2], streak: { key: 'k', wins: { a: 0, b: 2 } } },
  });
  const draw = () => { page(); w.addFlame(card(), 'a'); w.addFlame(card(), 'b'); w.addCrown(card()); w.flameSeen = { key: 'k', n: { a: 0, b: 2 } }; };
  w.flameSeen = { key: 'k', n: { a: 3, b: 1 } };
  draw();
  const svg = new El('svg'); q.set('svg', svg);
  w.crownLater(3000); w.trailLater(3000);
  ok('数え上げの間: 王冠は判子と同じころに落ち始める', find(['turn-crown'])[0].style.animationDelay === '3000ms');
  ok('数え上げの間: 連勝が止まった煙も', find(['turn-smoke'])[0]?.style.animationDelay === '3000ms');
  ok('数え上げの間: ふくらむ炎も', find(['turn-flame'])[0]?.style['--fd'] === '3000ms');
  ok('数え上げの間: 点の線も', svg.style['--tt'] === '3000ms' && w.trailMemo.at === T.t + 3000);
  go(2000); draw(); // 途中の描き直し（成績の知らせ など）
  ok('数え上げの間: 途中で描き直しても続きから', find(['turn-crown'])[0].style.animationDelay === '1000ms' && find(['turn-smoke'])[0]?.style.animationDelay === '1000ms' && find(['grow'])[0]?.style['--fd'] === '1000ms', nodes.map((n) => [n.className, n.style]));
  go(3000); draw();
  ok('数え上げの間: 終わったあとの描き直しでは、もう煙を出さない', !find(['turn-smoke']).length && !find(['grow']).length);
  const lists = [...take('holdEndText').matchAll(/querySelectorAll\('([^']+)'\)/g)].map((m) => m[1]);
  ok('数え上げの間: 点の線・順番の帯・形勢の帯も隠す', lists.length === 2 && lists.every((x) => ['.trail', '.turn-band', '.judge-bar'].every((c) => x.includes(':scope > ' + c))), lists);
}

/* ---------- すごろく: 帯と盤の名前の札が同じ人を指す ---------- */
{
  const G = GAMES.sugoroku, rules = rulesOf(G);
  let s = G.init(3, 9, { rules }), n = 0; const off = [], end = [];
  for (let i = 0; i < 400 && !G.result(s); i++) {
    const p = G.turn(s); s = G.apply(s, { ...G.cpu(s, p, rules), p });
    const root = new El('div'); body.append(root);
    G.render(root, s, { me: 0, names: ['a', 'b', 'c'], away: [], sub: [], cpu: [], canMove: false, onMove() {}, fresh: true });
    const lit = root.querySelectorAll('.cc-opp').map((c, k) => (c.classList.contains('turn') ? k : -1)).filter((k) => k >= 0);
    if (G.result(s)) end.push([lit, s.last.p]); else { n++; if (lit.length !== 1 || lit[0] !== G.turn(s)) off.push([lit, G.turn(s)]); }
    root.remove();
  }
  ok('すごろく: 動いている間も、盤の名前の札は上の帯と同じ人', n > 10 && !off.length, { n, off: off.slice(0, 3) });
  ok('すごろく: 決着の動きの間は振った人のまま', end.length === 1 && end[0][0].join() === String(end[0][1]), end);
}

/* ---------- だれかが終えても盤がずれない（「もうすぐ締め切り」の行をいつも置く） ---------- */
for (const id of ['numtouch', 'meiro', 'jigsaw', 'okane', 'matchbo', 'tsunagi', 'hitofude']) {
  const G = GAMES[id], rules = rulesOf(G);
  let s = G.init(2, 5, { rules });
  for (let i = 0; i < 5 && s.phase !== 'open'; i++) s = G.apply(s, { ...G.referee(s).move, p: -1 });
  const lines = [s, { ...s, solved: [null, 3000] }].map((x) => {
    const root = new El('div'); body.append(root);
    G.render(root, x, { me: 0, names: ['a', 'b'], away: [], sub: [], cpu: [], canMove: true, onMove() {}, fresh: true });
    const html = [root, ...root.all].flatMap((e) => [e._html ?? '', ...(e._ins ?? [])]).join('\n');
    root.remove();
    return /<div class="kj-sub"( style="visibility:hidden")?>[^<]*もうすぐ締め切り/.exec(html);
  });
  ok(`${G.name}: 締め切りの行の場所をいつも空けておく`, s.phase === 'open' && !!lines[0]?.[1] && !!lines[1] && !lines[1][1], lines.map((x) => x?.[0]));
}

/* ---------- 10を作れ ---------- */
{
  const G = GAMES.make10, rules = rulesOf(G, { goal: 'mix' });
  const a = G.init(4, 77, { rules }).qs, text = JSON.stringify(a);
  const t = perf.now(); for (let i = 0; i < 50; i++) G.init(4, 77, { rules });
  const ms = perf.now() - t;
  ok('10を作れ: ばらばらの問題を手のたびに作り直さない', G.init(4, 77, { rules }).qs === a && ms < 30, { ms });
  for (let k = 0; k < 5; k++) G.init(4, 200 + k, { rules }); // 覚えから押し出す
  const b = G.init(4, 77, { rules }).qs;
  ok('10を作れ: 覚えから消えたあとも同じ問題', b !== a && JSON.stringify(b) === text);
  ok('10を作れ: 難しさ・問題の数が違えば別の問題', JSON.stringify(G.init(4, 77, { rules: { ...rules, level: 'hard' } }).qs) !== text && G.init(4, 77, { rules: { ...rules, rounds: 5 } }).qs.length === 5);

  let s = G.init(3, 5, { rules: rulesOf(G) });
  s = G.apply(s, { ...G.referee(s).move, p: -1 });
  const root = new El('div'); body.append(root);
  const draw = (x) => G.render(root, x, { me: 0, names: ['a', 'b', 'c'], away: [], sub: [], cpu: [], canMove: true, onMove() {}, fresh: false });
  draw(s);
  const one = { ...s, solved: [null, 3000, null] };
  draw(one);
  const note = root.all.find((e) => /ほかの人が正解しました/.test(e.textContent));
  if (note) note.textContent = '10になりません（いまは 8）';
  draw(one);
  const kept = note?.textContent;
  draw({ ...s, solved: [null, 3000, 4000] });
  ok('10を作れ: 「10になりません」が描き直しで消えない', kept === '10になりません（いまは 8）', kept);
  ok('10を作れ: 次の人が正解したら知らせる', /ほかの人が正解しました/.test(note?.textContent ?? ''), note?.textContent);
}

globalThis.setTimeout = realTimeout;
console.log(bad ? `tenken1224-m-logic NG ${bad}件` : 'tenken1224-m-logic OK');
process.exit(bad ? 1 : 0);
