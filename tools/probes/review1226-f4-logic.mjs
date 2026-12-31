// 2026-12-26 の見直しの直し（動くゲーム: 決着の待ち・裏へ回った人・代わった CPU・名前・たるの回り）の確認（node tools/probes/review1226-f4-logic.mjs。10秒ほど）。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で本物の render と描き替えを動かす（ビリヤードの判子は本物の main.js も）。1行ずつ OK / NG を出し、NG があれば終了コード 1。
import { load, clock, advance, fire, stat, mkBoard, clearTimers, El, rootDoc, $, $$, tick, boot, net, mq } from './tenken1224-i-dom.mjs';

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${more}`}`); };
let x0 = 12; const reseed = (v) => { x0 = v >>> 0; };
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// 描いた字と、色ごとに線を引いた数を覚える紙
const pen = { texts: [], strokes: {} };
const paper = () => { const st = {}; return new Proxy({}, { get: (t, k) => {
  if (k === 'measureText') return (x) => ({ width: String(x).length * 8 });
  if (k === 'fillText') return (x) => { pen.texts.push(String(x)); };
  if (/^create/.test(String(k))) return () => ({ addColorStop() {} });
  return k in st ? st[k] : () => undefined;
}, set: (t, k, v) => { st[k] = v; if (k === 'strokeStyle') pen.strokes[v] = (pen.strokes[v] ?? 0) + 1; return true; } }); };
El.prototype.getContext = function getContext() { return (this._ctx ??= paper()); };
const shot = () => { pen.texts = []; pen.strokes = {}; advance(17, { frames: true }); return { text: pen.texts.join('｜'), strokes: { ...pen.strokes } }; };
const { GAMES } = await load('index');
const { lendClocks } = await load('party');
const rulesOf = (g, over = {}) => ({ ...Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def])), ...over });

// 1つのゲームを席 me の画面で動かす小さな部屋。手は put で入れる（自分の手は sent に残すだけ）
let roomNo = 700;
const show = (on) => { rootDoc.visibilityState = on ? 'visible' : 'hidden'; rootDoc.hidden = !on; fire(rootDoc, 'visibilitychange'); };
class Room {
  constructor(id, { n = 3, me = 0, seed = ++roomNo, rules = {}, draw = true } = {}) {
    clearTimers(); clock.t += 1e6; if (rootDoc.hidden) show(true);
    this.g = GAMES[id]; this.n = n; this.me = me; this.rules = rulesOf(this.g, rules); this.sent = []; this.streams = [];
    this.names = ['ぼく', 'さくら', 'たろう', 'はな'].slice(0, n); this.cpu = Array(n).fill(false);
    this.s = this.g.init(n, seed, { rules: this.rules, prev: null, cpus: [] });
    this.root = mkBoard(); if (draw) this.draw(true);
  }
  draw(fresh = false) {
    const f = Array(this.n).fill(false);
    this.g.render(this.root, this.s, { canMove: !this.g.result(this.s) && this.g.canAct(this.s, this.me), onMove: (m) => this.sent.push(m), me: this.me, names: this.names.slice(), cpu: this.cpu.slice(), sub: f, away: f, hidden: f, watching: false, stream: (d) => this.streams.push(d), fresh, rules: this.rules });
  }
  put(m, draw = true) { const nx = this.g.apply(this.s, m); if (!nx) return false; this.s = nx; if (draw) this.draw(true); return true; }
  ref() { const r = this.g.referee?.(this.s); if (!r) return false; advance(r.ms, { frames: true }); return this.put({ ...r.move, p: -1 }); } // 部屋を作った人の端末だけが呼ぶ
  open(phase) { for (let i = 0; i < 8 && this.s.phase !== phase; i++) this.ref(); return this.s.phase === phase; }
  lobby() { this.root.innerHTML = ''; this.root.className = 'board'; } // 待合室を見ている（盤は画面から外れる）
}
// 裏へ回る: PC の別のタブ = 予約と受け取りは動き、描き替えだけ止まる ／ スマホ = 全部止まる
const hide = (ms, frozen) => { show(false); if (frozen) clock.t += ms; else advance(ms); };

/* ---------- 弾幕回避 ---------- */
{
  const goKey = (r) => `danmaku:${r.s.seed}:go`;
  const lastT = (r) => r.streams.at(-1)?.t;
  const r = new Room('danmaku', { rules: { time: '60', level: 'easy' } });
  advance(500, { frames: true }); hide(1000); r.put({ p: -1, t: 'go' }); advance(6000); show(true); r.draw(); advance(300, { frames: true });
  ok('弾幕回避: 別のタブにいる間に始まっても、時計は始まった時から進む', lastT(r) >= 6000 && lastT(r) < 6600, `${lastT(r)}`);
  const w = new Room('danmaku', { rules: { time: '60', level: 'easy' } }); advance(500, { frames: true }); w.lobby(); advance(1000); w.put({ p: -1, t: 'go' }, false); advance(6000); w.draw(); advance(100, { frames: true });
  w.g.onStream({ a: [[1, 0.5, 0.5]], t: 6100 }, 1); advance(300, { frames: true });
  ok('弾幕回避: 「よーい」の間に待合室へ行った人も、戻ると時計が始まった時に合う', lastT(w) >= 6100 && lastT(w) < 6500, `${lastT(w)}`);
  let hits = 0, seen = 0; // 戻ってから2秒は当たらない
  for (let i = 0; i < 40; i++) {
    const frozen = i % 2 === 1, q = new Room('danmaku', { rules: { time: '60', level: 'hard' } });
    advance(300, { frames: true }); show(false);
    if (frozen) { clock.t += 9000; lendClocks([[goKey(q), 8000]]); q.s = q.g.apply(q.s, { p: -1, t: 'go' }); } else { q.put({ p: -1, t: 'go' }); advance(8000); }
    show(true); q.draw(); advance(1900, { frames: true }); hits += q.sent.filter((m) => m.t === 'hit').length; if (lastT(q) > 8000) seen += 1;
  }
  ok('弾幕回避: 始まりを見ていなかった人は、戻って2秒は当たらない（PC・スマホ）', !hits && seen === 40, `当たり ${hits}・時計が合った ${seen}`);
  const best = (q) => q.g.record.of(q.s, 0, []);
  const run = (q, ms) => { for (let t = 0; t < ms; t += 2000) { clock.t += Math.min(2000, ms - t) - 16; advance(16, { frames: true }); } };
  const a = new Room('danmaku', { rules: { time: '60', level: 'easy' } }); a.ref(); run(a, 60100);
  hide(4000); const during = best(a); a.put({ p: -1, t: 'end' }); const end = best(a); show(true); a.draw(); advance(200, { frames: true });
  ok('弾幕回避: 「そこまで！」のあとのよそ見では自己ベストが消えない', during === 60000 && end === 60000 && best(a) === 60000, `${during} ${end} ${best(a)}`);
  const b = new Room('danmaku', { rules: { time: '60', level: 'easy' } }); b.ref(); run(b, 40000); hide(4000); show(true); b.draw(); advance(200, { frames: true });
  ok('弾幕回避: 途中のよそ見は今までどおり自己ベストに数えない', best(b) === null, `${best(b)}`);
  const c = new Room('danmaku', { rules: { time: '60', level: 'easy' } }); c.ref(); run(c, 3000); c.lobby(); advance(50000, { frames: true }); c.draw(); advance(200, { frames: true });
  ok('弾幕回避: 待合室を見ていた間に CPU がもった分は自己ベストに数えない', best(c) === null, `${best(c)}`);
  const d = new Room('danmaku', { rules: { time: '60', level: 'easy' } }); d.ref(); run(d, 3000); d.lobby(); advance(1000, { frames: true }); d.draw(); advance(200, { frames: true });
  ok('弾幕回避: 待合室を1秒見ただけなら自己ベストに数える', best(d) === 60000, `${best(d)}`);
  const e = new Room('danmaku', { rules: { time: '60', level: 'easy' } }); advance(300, { frames: true }); hide(9000, true); show(true); e.draw(); advance(700, { frames: true }); // 描き替えはもう動いていて、つなぎ直したあとで始まりが届く
  lendClocks([[goKey(e), 8000]]); e.put({ p: -1, t: 'go' }); advance(200, { frames: true });
  ok('弾幕回避: 画面ごと止まっていて途中から始めた人は自己ベストに数えない', best(e) === null, `${best(e)}`);
  // 終わりの局面を最初に受け取る（main.js は盤を描く前に record.of を呼ぶ）。draw = 「よーい」を見ていたか（false は待合室で止まっている間に始まった人）
  let sd = 9100; // ここで足した部屋の種（番号で決まる、下の確かめの種を動かさない）
  const over = (draw, dead, ago = 0) => { const q = new Room('danmaku', { rules: { time: '60', level: 'easy' }, draw, seed: ++sd }); advance(500, { frames: true }); hide(70000, true); show(true); if (draw) q.draw(); advance(1500, { frames: true }); if (ago) lendClocks([[goKey(q), clock.t + ago]]);
    for (const m of [{ p: -1, t: 'go' }, { p: 1, t: 'hit', ms: 20000, k: 0 }, ...(dead ? [{ p: 0, t: 'hit', ms: 30000, k: 0 }] : []), { p: -1, t: 'end' }]) q.put(m, false); const first = best(q); q.draw(true); advance(100, { frames: true }); return `${first} ${best(q)}`; };
  const all = [over(true, false), over(true, true), over(false, false), over(false, true)];
  ok('弾幕回避: 始まる前に画面ごと止まり、終わってから戻った人は自己ベストに数えない', all.every((x) => x === 'null null'), all.join('・'));
  const again = [over(false, false, 1000), over(false, true, 1000)]; // 遊んだあとで読み込み直し、終わってから戻った
  ok('弾幕回避: 始まったあとに開いた画面（読み込み直した人）は、終わってから戻っても今までどおり数える', again.join() === '60000 60000,30000 30000', again.join());
  const mid = (ago) => { const q = new Room('danmaku', { rules: { time: '60', level: 'easy' }, draw: false, seed: ++sd }); hide(58000, true); show(true); advance(500, { frames: true }); lendClocks([[goKey(q), ago()]]); q.put({ p: -1, t: 'go' }); advance(6000, { frames: true }); q.put({ p: -1, t: 'end' }); return best(q); };
  const m1 = mid(() => 55000), m2 = mid(() => clock.t + 1000); // m2: 始まったあとで開いた画面（読み込み直した人）
  ok('弾幕回避: 待合室で止まっている間に始まり、途中で戻った人も自己ベストに数えない（読み込み直した人は今までどおり）', m1 === null && m2 === 60000, `${m1} ${m2}`);
  const f = new Room('danmaku', { rules: { time: '60', level: 'easy' }, me: 1, seed: ++sd }); f.ref(); run(f, 60100); f.put({ p: -1, t: 'end' });
  ok('弾幕回避: 始めから見ていた人は、ほかの席の分も今までどおり数える', best(f) === 60000 && f.g.record.of(f.s, 1, []) === 60000, `${best(f)}`);
}

/* ---------- 2色爆弾 ---------- */
{
  const yellow = () => { const s = shot().strokes, n = (s['rgba(255,255,255,.25)'] ?? 0) / 5; return n ? s['#ffd400'] / n - 1 : 0; }; // 盤に出ている「送られた爆弾」の数（1つは退避スペースの枠。n = 描いた回数。置き場の丸は1回に5つ）
  // 席0へ5個届くまで、ほかの席から送る
  const attack = (r, draw = true) => { const was = r.s.inc[0]; for (let i = 0; i < 30 && r.s.inc[0] === was; i++) { const p = 1 + (i % 2); r.put({ p, t: 'send', n: r.s.sent[p] + 1, k: 5 }, draw); } return r.s.inc[0] - was; };
  const start = (host, seed) => { const r = new Room('bombs', { rules: { lives: '5' }, seed }); if (host) r.ref(); else r.put({ p: -1, t: 'go' }); advance(1500, { frames: true }); return r; };
  const add = (r, f) => { const was = yellow(); const n = f(); advance(1300, { frames: true }); return `${n}個届いて${yellow() - was}個`; };
  for (const [name, frozen, waits] of [['PC の別のタブ', false, [500, 1000, 4000]], ['スマホ', true, [2700, 4000]]]) {
    const got = waits.map((w) => { const r = start(false); hide(6000, frozen); show(true); r.draw(); advance(w, { frames: true }); return add(r, () => attack(r)); });
    ok(`2色爆弾: ${name}で6秒よそ見して戻ったあとに送られた爆弾が降る`, got.every((x) => x === '5個届いて5個'), got.join('・'));
  }
  const late = start(false); hide(6000, true); show(true); late.draw(); advance(700, { frames: true });
  ok('2色爆弾: スマホで止まっていた間に CPU が片付けた爆弾は、あとから届いても降らない', add(late, () => { const n = attack(late, false); late.draw(true); return n; }) === '5個届いて0個');
  // つなぎ直しに lag ミリ秒かかって、いない間の10個が1回で届く。自分の爆発はその間も局面に入る（main.js の onBoardMove）
  let sd = 9200;
  const slow = (lag, warm = 0) => { const r = start(false, ++sd); advance(warm, { frames: true }); hide(9000, true); show(true); r.draw(); const was = yellow(); let own = 0;
    for (let t = 0; t < lag; t += 100) { advance(100, { frames: true }); for (const m of r.sent.splice(0)) if (r.put({ ...m, p: 0 })) own += 1; }
    const n = attack(r, false) + attack(r, false); r.draw(true); advance(2500, { frames: true }); return [n, yellow() - was, own]; };
  const lags = [700, 2000, 3000, 4500].map((l) => slow(l));
  ok('2色爆弾: スマホのつなぎ直しが遅くても、いない間に CPU が片付けた爆弾は降らない', lags.every(([n, y]) => n === 10 && !y), lags.map((x) => x.join('/')).join(' '));
  const mine = [1500, 3000, 4500].map((l) => slow(l, 7000));
  ok('2色爆弾: つなぎ直す前に自分の爆弾が爆発しても、いない間の爆弾は降らない', mine.every(([n, y, own]) => n === 10 && !y && own > 0), mine.map((x) => x.join('/')).join(' '));
  const soon = [900, 1500, 2300].map((w) => { const r = start(false, ++sd); hide(9000, true); show(true); r.draw(); advance(700, { frames: true }); attack(r, false); r.draw(true); advance(w - 700, { frames: true }); return add(r, () => attack(r)); });
  ok('2色爆弾: スマホでも、いない間の局面が届いたあとに送られた爆弾はすぐ降る', soon.every((x) => x === '5個届いて5個'), soon.join('・'));
  const pcAway = start(false); hide(3000); const n1 = attack(pcAway); advance(4000); show(true); pcAway.draw(); const y1 = (advance(1500, { frames: true }), yellow());
  ok('2色爆弾: 別のタブにいた間に CPU が片付けた爆弾は降らない', n1 === 5 && y1 === 0, `${n1} ${y1}`);
  const hostRun = (ms, frozen) => { const r = start(true); hide(ms, frozen); if (!frozen) attack(r); show(true); r.draw(); advance(100, { frames: true }); if (frozen) attack(r); advance(1500, { frames: true }); return yellow(); };
  const froze = [6000, 12000, 30000].map((ms) => hostRun(ms, true));
  ok('2色爆弾: 部屋を作った人のスマホが止まっていた間に送られた爆弾は、戻ってから降る', froze.every((x) => x === 5), froze.join());
  // 戻る前に届いていた分も
  const before = [6000, 12000, 30000].map((ms) => { const r = start(true); show(false); clock.t += ms; attack(r, false); show(true); r.draw(); advance(1500, { frames: true }); return yellow(); });
  ok('2色爆弾: 部屋を作った人のスマホが止まっていた間の爆弾は、描き直しが先でも降る', before.every((x) => x === 5), before.join());
  const pcHost = hostRun(12000, false);
  ok('2色爆弾: 部屋を作った人でも、別のタブ（CPU が片付けている）なら降らない', pcHost === 0, `${pcHost}`);
  const long = start(true); show(false); clock.t += 45000; attack(long, false); show(true); long.draw(); advance(1500, { frames: true }); const y40 = yellow();
  ok('2色爆弾: 部屋を作った人が40秒より長く止まっていたら、今までどおり降らせない', y40 === 0, `${y40}`);
}

/* ---------- 雪合戦 ---------- */
{
  const Y = await load('yuki');
  const back = (ms) => { let hits = 0; for (let i = 0; i < 8; i++) {
    const r = new Room('yuki', { n: 2, rules: { walls: '0' } }); r.put({ p: -1, t: 'go' }); advance(300, { frames: true }); r.lobby(); advance(50, { frames: true });
    const at = Y.spawnOf(0, 2); r.g.onStream({ t: [0, 1, 2].map((k) => [1, `1:x${i}${k}`, at.x, at.y - 0.12 - k * 0.05, 0, 1]) }, 1);
    advance(ms, { frames: true }); r.draw(); advance(700, { frames: true }); hits += r.sent.filter((m) => m.t === 'hit').length ? 1 : 0;
  } return hits; };
  const long = back(5000), short = back(300);
  ok('雪合戦: 待合室を5秒見ている間に投げられた雪玉が、戻った瞬間に当たらない', long === 0, `${long}/8`);
  ok('雪合戦: すぐ戻ったときは、飛んでいる雪玉が消えない', short === 8, `${short}/8`);
}

/* ---------- だるまさんがころんだ ---------- */
{
  const r = new Room('daruma', { rules: { oni: 'human' } }); r.put({ p: -1, t: 'next' });
  for (let i = 0; i < 6 && !$$('.dr-who').some((x) => /さくら/.test(x.textContent)); i++) { r.put({ p: -1, t: 'turn', k: r.s.k }); r.put({ p: -1, t: 'next' }); }
  const who = $('.dr-who'), was = who?.textContent; r.names[1] = '？？？'; r.draw();
  ok('だるまさんがころんだ: 対局中に名前が替わると「鬼: ○○」も替わる', /さくら/.test(was ?? '') && $('.dr-who') === who && who.textContent === '👹 鬼: ？？？', `${was} → ${who?.textContent}`);
}

/* ---------- 代わった CPU ---------- */
{
  // 席1を、始まって first 秒で CPU が代わり → 本人が戻り → gap 秒あとにまた代わる。2度目に代わってから打つまでの ms（1度目も）
  const twice = (id, { rules = {}, phase = 'play', n = 3, seat = () => 1, first = 6000, gap = 9000, prep = null } = {}) => {
    const r = new Room(id, { n, rules }); r.open(phase); prep?.(r); const p = seat(r), g = r.g;
    const span = (took, max) => { const t0 = clock.t; while (clock.t - t0 < max) { const m = g.cpu(r.s, p, r.rules, took); if (m) return clock.t - t0; advance(50); } return null; };
    advance(first); const a = span(clock.t, 9000); advance(gap); return [a, span(clock.t, 20000)];
  };
  const cases = [ // 名前・id・開き方・これより早く打ったら「代わった瞬間」と見る ms
    ['ストラックアウト', 'strike', {}, 1000], ['積み上げタワー', 'tower', {}, 600], ['金魚すくい', 'kingyo', {}, 2000], ['株', 'kabu', { phase: 'open' }, 700], ['玉入れ', 'tamaire', {}, 400],
    ['スイカ割り（声）', 'suika', { phase: 'walk', first: 3000, gap: 4000, seat: (r) => (r.s.r + 1) % r.n }, 1000],
  ];
  for (const [name, id, o, min] of cases) {
    const got = []; for (let i = 0; i < 24; i++) { reseed(5000 + i); got.push(twice(id, o)); }
    const quick = (k) => got.filter((x) => x[k] !== null && x[k] < min).length, none = got.filter((x) => x[1] === null).length;
    ok(`${name}: CPU がまた代わっても、代わった瞬間に打たない`, !quick(0) && !quick(1), `1度目 ${quick(0)}・2度目 ${quick(1)}（24回中）例 ${got.slice(0, 4).map((x) => x.join('/')).join(' ')}`);
    ok(`${name}: また代わった CPU も、止まらずに打つ`, !none, `打たない ${none}/24`);
  }
}

/* ---------- 海賊のたる ---------- */
{
  const holes = () => $$('.tr-hole'), cos = (b) => Number(/scaleX\(([\d.]+)\)/.exec(b.style.transform)?.[1] ?? 0);
  const front = () => holes().some((b) => cos(b) > 0.999);
  const r = new Room('taru', { n: 3, me: 2 }); const was = holes().findIndex((b) => cos(b) > 0.999);
  fire(r.root.querySelectorAll('.tr-spin button')[1], 'click', { detail: 0 }); advance(80, { frames: true }); const mid = !front(); r.draw(); advance(900, { frames: true });
  const now = holes().findIndex((b) => cos(b) > 0.999);
  ok('海賊のたる: 回している途中に描き直されても、列の正面まで回りきる', mid && front() && now !== was, `途中=${mid} ${was}→${now}`);
  let hid = 0, seen = 0; // 裏の穴へ回っている途中に次の人が刺したとき、その穴が最後に見える
  for (const d of [1, 2, 3, 5, 6, 7]) for (const ms of [60, 100, 180]) { // d: いまの正面から何列となりか
    const q = new Room('taru', { n: 3, me: 2 }), at = holes().findIndex((b) => cos(b) > 0.999), far = (at + 4) % 8 + 8, h = (at + d) % 8; if (q.s.hit === h || q.s.hit === far) continue;
    if (!q.put({ p: q.s.turn, t: 'stab', holes: [far] })) continue;
    advance(ms, { frames: true }); if (!q.put({ p: q.s.turn, t: 'stab', holes: [h] })) continue;
    advance(900, { frames: true }); seen += 1; if (cos(holes()[h]) < 0.7 || !front()) hid += 1;
  }
  ok('海賊のたる: 回している途中に刺された穴も、回り終わったとき手前に見える', seen > 10 && !hid, `見えない ${hid}/${seen}`);
}

/* ---------- ビリヤード ---------- */
const BL = GAMES.billiards, blRules = { balls: 6, guide: 'normal' };
// CPU どうしで打って、席 who が決着を付けた対局の手の一覧
const blGame = (who) => { for (let seed = 1; seed < 400; seed++) { let s = BL.init(2, seed, { rules: blRules }); const mv = []; while (s.winner === null && mv.length < 60) { const m = { ...BL.cpu(s, s.turn), p: s.turn }; const nx = BL.apply(s, m); if (!nx) break; s = nx; mv.push(m); } if (s.winner === who && s.last.pot.length) return { seed, mv, s }; } throw new Error('決着しない'); };
const rollMs = (s) => (s.last.d * 1000) / 30;
// 決着の1打をもう一度見せ終わるまで（2026-12-29 の UI・UX の41回目。判子・文・勝ちの色はそのあと）
const { framesOf, replayRange } = await import('../../app/js/games/billiards.js');
const repMs = (s) => { const [a, b] = replayRange(framesOf(s.last), 6); return 300 + ((b - a + 1) * 1000) / 15; }, holdMs = (s) => rollMs(s) + repMs(s);
{
  const { seed, mv, s } = blGame(1), r = new Room('billiards', { n: 2, seed, rules: blRules });
  const wins = () => $$('.cc-opp').map((x) => x.classList.contains('won')).join(), pts = () => $$('.pt-score').map((x) => parseInt(x.textContent, 10)).join();
  for (const m of mv.slice(0, -1)) { r.put(m); clock.t += rollMs(r.s) + 300; advance(40, { frames: true }); }
  advance(900, { frames: true }); const before = pts(); r.put(mv.at(-1)); const wrap = $('.ac-field'), hold = Number(wrap.dataset.endHold); let early = '', msg = 0;
  const end = clock.t + holdMs(s); while (clock.t < end - 60) { const x = shot(); if (wins() !== 'false,false' || pts() !== before) early ||= `${Math.round(end - clock.t)}ms前に ${wins()} ${pts()}`; if (/落ちた/.test(x.text)) msg += 1; if (!early && Math.random() < 0.05) r.draw(); }
  ok('ビリヤード: 決着の玉が転がっている間も、もう一度見せている間も、勝ちの色も点も一言も出ない（途中の描き直しでも）', !early && !msg, `${early} 一言 ${msg}`);
  advance(200, { frames: true }); const tail = shot(); advance(900, { frames: true }); // 点の数字は回って増える
  ok('ビリヤード: もう一度見せ終わったら、描き直しが来なくても勝ちの色と点と一言が出る', wins() === 'false,true' && pts() === s.got.join() && /6番が落ちた/.test(tail.text), `${wins()} ${pts()} ${tail.text}`);
  ok('ビリヤード: 判子を待たせる長さは、もう一度見せ終わるまでと同じくらい', hold >= holdMs(s) && hold <= holdMs(s) + 400, `${hold} / ${holdMs(s)}`);
  mq.reduce = true; const c = new Room('billiards', { n: 2, seed: seed, rules: blRules }); for (const m of mv.slice(0, -1)) { c.put(m); clock.t += rollMs(c.s) + 300; advance(40, { frames: true }); }
  c.put(mv.at(-1)); ok('ビリヤード: 動きひかえめでは、決着の1打は止まった所から出す', wins() === 'false,true' && !$('.ac-field').dataset.endHold, `${wins()} ${$('.ac-field').dataset.endHold}`); mq.reduce = false;
}
{ // 自分が決着を付けた: 転がりを見てから手が送られるので、もう一度見せる分だけ待たせる
  const r = new Room('billiards', { n: 2, me: 0, rules: blRules }), U = 10000;
  r.s.balls = [[0, 0.3 * U, 0.4 * U], [6, 0.13 * U, 0.16 * U]].map((b) => b.map(Math.round)); Object.assign(r.s, { hand: false, turn: 0, shots: 3 }); r.draw(); advance(40, { frames: true });
  const cv = r.root.querySelector('canvas'), dx = 0.07 - 0.3, dy = 0.07 - 0.4, l = Math.hypot(dx, dy), at = (k) => ({ pointerType: 'touch', pointerId: 3, clientX: 150 - (dx / l) * k, clientY: 150 - (dy / l) * k });
  fire(cv, 'pointerdown', at(0)); fire(cv, 'pointermove', at(45)); fire(cv, 'pointerup', at(45)); let n = 0; while (!r.sent.length && n++ < 900) advance(20, { frames: true });
  const put = r.sent[0] && r.put({ ...r.sent[0], p: 0 }), won = () => $$('.cc-opp')[0].classList.contains('won'), hold = Number($('.ac-field').dataset.endHold) || 0, soon = won(); // 無いときの NaN を時計に入れない（後ろの確かめまで巻き込むため）
  advance(hold, { frames: true });
  ok('ビリヤード: 自分が落とした決着は、転がりを見終えたあと、もう一度見せる分だけ待って出る', !!put && r.s.winner === 0 && n > 20 && !soon && won() && hold >= repMs(r.s) && hold <= repMs(r.s) + 400, `手=${!!r.sent[0]} 勝ち=${r.s.winner} ${n} ${JSON.stringify(r.sent[0] ?? null).slice(0, 160)}`);
}
{ // 本物の main.js: 友だちの決着の1打で、判子・文・王冠の帯がいつ出るか
  clearTimers(); const D = await boot(); const tile = $$('#game-list .tile').find((x) => x.querySelector('.tile-nm')?.textContent === 'ビリヤード');
  fire(tile, 'click'); await tick(300); fire($$('.invite-pop button').find((x) => /部屋を作る/.test(x.textContent)), 'click'); await tick(1200);
  const c = net.clients.at(-1), from = (m) => c.emit('message', c.topic, JSON.stringify({ ...m, from: 'friend0001' }));
  from({ type: 'hello', isHost: false, name: 'とも', dev: 'abcdefghij12' }); await tick(200); from({ type: 'ready', on: true, round: D.S.round }); await tick(200);
  D.S.cpus = 0; D.S.rules = { ...D.S.rules, billiards: blRules }; D.render(); await tick(200);
  fire($$('#dock button, #controls button, #board button').find((x) => /^始める/.test(x.textContent.trim())), 'click'); await tick(600);
  const S = D.S, you = S.order.indexOf('friend0001'); let seed, mv, s;
  for (let k = 1; k < 60 && !(s && rollMs(s) > 800); k++) { reseed(k); ({ seed, mv, s } = blGame(you)); } // 決着の1打が 0.8秒より長く転がる対局を探す（短い対局に当たると、見たい場面にならず落ちた。2026-12-28）
  Object.assign(S, { seed, moves: mv.slice(0, -1), round: S.round + 1, shownKey: null }); D.render(); await tick(300, 50, true); from({ type: 'ping' }); await tick(200, 50, true);
  from({ type: 'move', gameId: 'billiards', round: S.round, u: S.undo ?? 0, moves: mv }); const t0 = clock.t, seen = {};
  const vis = (e) => !!e && e.style.visibility !== 'hidden';
  while (clock.t - t0 < holdMs(s) + 3000) {
    const now = clock.t - t0;
    if (seen.stamp === undefined && $('.end-stamp')) seen.stamp = now;
    if (seen.text === undefined && vis($('#status .status-main')) && /勝ち/.test($('#status .status-main').textContent)) seen.text = now;
    if (seen.won === undefined && $('#board .cc-opp.won')) seen.won = now;
    await tick(40, 20, true); if (now > 900 && now < 960) D.render();
  }
  const near = (v) => v >= holdMs(s) - 40 && v <= holdMs(s) + 1200;
  ok('ビリヤード: 友だちの決着の1打で、判子と文はもう一度見せ終わってから出る（本物の main.js）', rollMs(s) > 800 && near(seen.stamp) && near(seen.text) && near(seen.won), `転がり ${Math.round(rollMs(s))}ms ${JSON.stringify(seen)}`);
}
const errs = stat.errs.map((e) => e.message + ' @ ' + (e.stack?.split('\n')[1] ?? '').slice(-90));
ok('途中で例外が出ない', !errs.length, [...new Set(errs)].slice(0, 4).join(' ／ '));
console.log(bad ? `review1226-f4-logic NG ${bad}` : 'review1226-f4-logic OK');
process.exit(bad ? 1 : 0);
