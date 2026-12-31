// 2026-12-31 の見直しの直し（麻雀の割れ目と局の結果の矢印・滑りを止めた指・答え合わせのはみ出し）の確認（node tools/probes/review1231-mahjong-logic.mjs。10秒ほど）。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で、本物のゲームを動かす。1行ずつ OK / NG を出し、NG があれば終了コード 1。
//   字と札の大きさは、幅390の本物の画面で測った数を使う（画面そのもので見る分は review1231-mahjong.mjs）。
import fs from 'node:fs';
import { load, clock, advance, fire, stat, mkBoard, clearTimers, rootDoc } from './tenken1224-i-dom.mjs';

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
globalThis.DOMPoint ??= class { constructor(x, y) { this.x = x; this.y = y; } matrixTransform() { return this; } };
const { GAMES } = await load('index');
const machigai = await load('machigai');
const rulesOf = (g, over = {}) => ({ ...Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def])), ...over });
const mj = GAMES.mahjong;
const off = (n) => Array(n).fill(false);
const drawMj = (root, s, o) => mj.render(root, s, { fresh: false, canMove: false, watching: false, away: off(s.n), sub: off(s.n), cpu: off(s.n), hidden: off(s.n), onMove() {}, stream() {}, ...o });

/* ---------- 麻雀: 局の結果の矢印の、点の字と「×2」の置き場所 ---------- */
{
  // 和了で終わった局を1つずつ用意して、勝った席・放銃・割れ目・点を差し替えて描く
  const base = {};
  for (const n of [3, 4, 5]) for (let seed = 1; !base[n]; seed++) {
    let s = mj.init(n, seed, { rules: rulesOf(mj, { length: 'one', wareme: true, players: n }) });
    for (let i = 0; i < 900 && s.h.phase !== 'end'; i++) { const q = [...Array(n).keys()].find((x) => mj.canAct(s, x)); s = mj.apply(s, { ...mj.cpu(s, q), p: q }); }
    if (s.h.end && s.h.end.type !== 'draw') base[n] = s;
  }
  let no = 1e6;
  const draw = ([n, winner, from, ware, one], names, seed = ++no) => {
    const s = structuredClone(base[n]), e = s.h.end;
    Object.assign(e, { type: from === null ? 'tsumo' : 'ron', winner, from, ware: ware ?? undefined, deltas: Array(n).fill(0), plain: ware === null ? undefined : {}, yaku: e.yaku.slice(0, 1) });
    for (let q = 0; q < n; q++) if (q !== winner && (from === null || q === from)) { const two = ware !== null && (ware === winner || ware === q), v = one * (two ? 2 : 1); e.deltas[q] = -v; e.deltas[winner] += v; if (two) e.plain[q] = one; }
    e.points = e.deltas[winner]; s.seed = seed;
    const root = mkBoard();
    drawMj(root, s, { me: 0, names });
    return [root, e];
  };
  // 全部の組: 3〜5人・勝った席・ツモと全部のロン・割れ目なしとあり
  const cases = (plain, twice) => [3, 4, 5].flatMap((n) => [...Array(n).keys()].flatMap((wn) => [null, ...Array(n).keys()].filter((f) => f !== wn).flatMap((f) => [
    ...plain.map((v) => [n, wn, f, null, v]), ...(f === null ? [...Array(n).keys()] : [wn, f]).flatMap((w) => twice.map((v) => [n, wn, f, w, v]))])));
  // 四角は [真ん中x, y, 半分の幅, 半分の高さ]（卓の幅を100とした長さ）。幅390の画面で測った大きさ
  const SEAT = { あなた: 8.55, さくらこちゃん: 10.59, ハナ: 8.55, ゴロゴロさん: 9.63, たろう: 8.25 }, SEAT_H = 5.63;
  const LAB = { 3: 4.38, 5: 6.12, 6: 7.53, 7: 8.8 }; // 点の字の半分の幅（字数ごと。ふちどりの分も）
  const over = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0] - a[2], b[0] - b[2])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1] - a[3], b[1] - b[3])) / (a[2] * a[3] * 4); // a のうち隠れる割合
  const gap = (a, b) => Math.sqrt(Math.max(0, Math.abs(a[0] - b[0]) - a[2] - b[2]) ** 2 + Math.max(0, Math.abs(a[1] - b[1]) - a[3] - b[3]) ** 2);
  const look = (c, names) => {
    const [root, e] = draw(c, names), num = (x, k) => Number(x.getAttribute(k));
    const seats = root.querySelectorAll('.mj-fseat').map((x, p) => { const at = (k) => parseFloat(x.style[k]); return [at('left'), at('top') * 0.64, SEAT[names[p]] ?? 17, SEAT_H]; });
    const dels = seats.flatMap(([x, y], p) => (e.deltas[p] ? [[x, y - 8.24, (Math.abs(e.deltas[p]).toLocaleString().length + 1) * 0.9 + 1.55, 1.48, y]] : []));
    const badge = e.ware === undefined ? [] : [[seats[e.ware][0] + seats[e.ware][2], seats[e.ware][1] + SEAT_H, 2.4, 2.5]];
    const arcs = root.querySelectorAll('.mj-flow svg > g').map((g) => {
      const [sx, sy, mx, my, ex, ey] = g.querySelector('.mj-arrow').getAttribute('d').match(/-?[\d.]+/g).map(Number);
      const t = g.querySelectorAll('.mj-alab').find((x) => !x.classList.contains('pre')), r = g.querySelector('circle');
      const l = Math.sqrt((ex - mx) ** 2 + (ey - my) ** 2), ux = (ex - mx) / l, uy = (ey - my) / l; // 矢じりの向き
      return { head: [[1.56, 0], [-1.04, 1.3], [-1.04, -1.3], [-3.64, 2.6], [-3.64, 0], [-3.64, -2.6]].map(([a, b]) => [ex + ux * a - uy * b, ey + uy * a + ux * b]), lab: [num(t, 'x'), num(t, 'y') - 1.53, LAB[t.textContent.length], 2.35], two: r && [num(r, 'cx'), num(r, 'cy'), 4.35, 4.35], line: Array.from({ length: 33 }, (_, i) => { const k = i / 32, h = 1 - k; return [h * h * sx + 2 * k * h * mx + k * k * ex, h * h * sy + 2 * k * h * my + k * k * ey, 0.65, 0.65]; }) };
    });
    return { arcs, seats, dels, badge, twice: Object.keys(e.plain ?? {}).length, html: root.querySelector('.mj-flow').outerHTML };
  };
  const most = (a, list) => Math.max(0, ...list.map((b) => over(a, b)));
  const near = (a, list) => Math.min(99, ...list.map((b) => gap(a, b)));
  // 矢印（線か矢じり）が四角に触れているか・線の長さ
  const hit = (a, [x, y, w, h]) => a.line.some((p) => Math.abs(p[0] - x) < w + 0.65 && Math.abs(p[1] - y) < h + 0.65) || a.head.some((p) => Math.abs(p[0] - x) < w && Math.abs(p[1] - y) < h);
  const long = (a) => a.line.slice(1).reduce((v, p, i) => v + Math.sqrt((p[0] - a.line[i][0]) ** 2 + (p[1] - a.line[i][1]) ** 2), 1.56);
  const small = ([x, , w, h, y]) => [x, y - 8.24 * 1.267, w * 1.267, h * 1.267]; // 幅320の画面の増減の点（字は同じ大きさで、卓だけが小さい）
  const NAMES = Object.keys(SEAT);
  const arrow = { 増減の点390: [0, 0, 0], 増減の点320: [0, 0, 0], 札: [0, 0, 0], 矢印どうし: [0, 0, 0], 短い: [99, 99, 99] }; // 3人・4人・5人
  const got = { 組: 0, 点の字: [0, 0], 丸: [0, 0], 割: 0, よその線: 0, 離れた: 0, よその丸: 0, 外: 0 }, ex = {};
  const miss = (k, c) => { got[k] += 1; (ex[k] ??= []).length < 4 && ex[k].push(c.join('/')); };
  for (const c of cases([300, 7800, 48000], [1000, 7700, 24000])) {
    const { arcs, seats, dels, badge } = look(c, NAMES), still = [...seats, ...dels];
    got.組 += 1;
    const j = c[0] - 3, add = (k, v) => { if (v) arrow[k][j] += 1; };
    add('増減の点390', arcs.some((a) => dels.some((b) => hit(a, b)))); add('増減の点320', arcs.some((a) => dels.some((b) => hit(a, small(b))))); add('札', arcs.some((a) => seats.some((b) => hit(a, b))));
    add('矢印どうし', arcs.some((a) => arcs.some((b) => b !== a && a.line.some((p) => b.line.some((q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < 4)))));
    arrow.短い[j] = Math.min(arrow.短い[j], ...arcs.map(long));
    const lab = Math.max(...arcs.map((a) => most(a.lab, still))), two = Math.max(0, ...arcs.map((a) => (a.two ? most(a.two, still) : 0)));
    if (lab > 0.05) got.点の字[0] += 1; if (lab > 0.3) got.点の字[1] += 1; if (two > 0.05) got.丸[0] += 1; if (two > 0.3) got.丸[1] += 1;
    if (arcs.some((a) => most(a.lab, badge) > 0.05 || (a.two && most(a.two, badge) > 0.05))) miss('割', c);
    for (const a of arcs) {
      const rest = arcs.filter((b) => b !== a), own = near(a.lab, a.line);
      if (near(a.lab, rest.flatMap((b) => b.line)) <= own) miss('よその線', c);
      if (own > 1.5) miss('離れた', c);
      if (a.two && near(a.two, rest.map((b) => b.lab)) <= gap(a.two, a.lab)) miss('よその丸', c);
      if ([a.lab, a.two].some((b) => b && (b[0] - b[2] < 1 || b[0] + b[2] > 99 || b[1] - b[3] < 1 || b[1] + b[3] > 63))) miss('外', c);
    }
  }
  const say = JSON.stringify([got, ex]);
  ok('麻雀の局の結果: 「×2」の丸が、席の札にも増減の点にも重ならない', got.丸[1] === 0 && got.丸[0] <= got.組 * 0.01, say);
  ok('麻雀の局の結果: 矢印の点の字が、席の札にも増減の点にも重ならない', got.点の字[1] === 0 && got.点の字[0] <= got.組 * 0.01, say);
  ok('麻雀の局の結果: 「割」の印が、点の字も「×2」も隠さない', got.割 === 0, say);
  ok('麻雀の局の結果: 点の字は自分の矢印のすぐ横にあり、ほかの矢印の方に近くならない', got.よその線 === 0 && got.離れた === 0, say);
  ok('麻雀の局の結果: 「×2」のいちばん近い点は、自分の矢印の点', got.よその丸 === 0, say);
  ok('麻雀の局の結果: 点の字も「×2」も卓のふちの内側', got.外 === 0, say);
  const zero = (k) => arrow[k].every((v) => v === 0);
  ok('麻雀の局の結果: 矢印は線も矢じりも、増減の点に触れない（幅390でも320でも）', zero('増減の点390') && zero('増減の点320'), arrow);
  ok('麻雀の局の結果: 矢印は線も矢じりも、席の札に隠れない', zero('札'), arrow);
  ok('麻雀の局の結果: 矢印どうしは重ならず、どれも線が見える長さがある', zero('矢印どうし') && Math.min(...arrow.短い) > 14, arrow);
  const same = [[5, 2, null, 2, 7700], [4, 1, null, 3, 24000]].every((c) => look(c, NAMES).html.replace(/data-[\w-]+="[^"]*"/g, '') === look(c, NAMES).html.replace(/data-[\w-]+="[^"]*"/g, ''));
  ok('麻雀の局の結果: 同じ局面は、描き直しても同じ場所', same);
  // 10文字の名前・7桁の点でも、どの矢印にも点が出て（2倍の矢印には「×2」も）、よその矢印の点に見えない
  const LONG = ['あなた', 'さくらさくらさくらさ', 'はなはなはなはなはな', 'ごろうごろうごろうご', 'みみみみみみみみみみ'], wrong = [], cover = [];
  for (const c of cases([192000], [7700, 96000])) {
    const { arcs, twice } = look(c, LONG), pay = c[2] === null ? c[0] - 1 : 1;
    if (arcs.length !== pay || arcs.filter((a) => a.two).length !== twice || arcs.some((a) => !(a.lab[2] > 0) || !Number.isFinite(a.lab[0] + a.lab[1]) || near(a.lab, arcs.filter((b) => b !== a).flatMap((b) => b.line)) <= near(a.lab, a.line))) wrong.push(c.join('/'));
  }
  ok('麻雀の局の結果: 10文字の名前・7桁の点でも、どの矢印にも自分の点と「×2」が付く', wrong.length === 0, wrong.slice(0, 6));
  for (const c of cases([7800], [7700])) {
    const { arcs, seats, dels } = look(c, LONG), sum = (x) => (x ? [...seats, ...dels].reduce((n, b) => n + over(x, b), 0) : 0), v = Math.max(...arcs.flatMap((a) => [sum(a.lab), sum(a.two)]));
    if (v > 0.25 || arcs.some((a) => dels.some((b) => hit(a, b)))) cover.push(c.join('/') + ' ' + v.toFixed(2));
  }
  ok('麻雀の局の結果: 10文字の名前でも、矢印は増減の点に触れず、点の字も「×2」も4分の1より多くは隠れない', cover.length === 0, [cover.length, ...cover.slice(0, 5)]);
}

/* ---------- 麻雀: 割れ目のサイコロを、顔合わせの間の押しで消さない ---------- */
{
  const { introClock } = await load('util');
  let seed = 500;
  // 始まりの顔合わせ（main.js の introFx）と同じ順: until を決めて、押されたら 0 にする受けを先に付けてから、卓を描く
  const start = (greet) => {
    clearTimers(); clock.t += 1e6; for (const k of ['pointerdown']) rootDoc.L[k] = [];
    introClock.until = greet ? Date.now() + greet : 0;
    const skip = () => { rootDoc.removeEventListener('pointerdown', skip); introClock.until = 0; };
    if (greet) rootDoc.addEventListener('pointerdown', skip, true);
    const root = mkBoard(), s = mj.init(4, ++seed, { rules: rulesOf(mj, { wareme: true }) });
    drawMj(root, s, { me: 0, names: ['あ', 'い', 'う', 'え'] });
    return { s, seen: () => { const b = root.querySelector('.mj-dice'); return !!b && b.style.visibility !== 'hidden'; } };
  };
  const go = (ms) => advance(ms, { frames: true });
  const press = () => fire(rootDoc.body, 'pointerdown', { pointerType: 'touch' });
  const T = {};
  { const r = start(1500); go(1400); const a = r.seen(); go(200); const b = r.seen(); go(9000); T.押さない = [a, b, r.seen()]; }
  { const r = start(1500); go(300); const a = r.seen(); press(); go(34); const b = r.seen(); go(400); const c = r.seen(); press(); go(34); T.顔合わせの間に押す = [a, b, c, r.seen()]; }
  { const r = start(1500); press(); go(34); const b = r.seen(); press(); go(34); T.卓を描いたその場で押す = [b, r.seen()]; }
  { const r = start(0); go(34); const b = r.seen(); press(); go(34); T.顔合わせの無い局で押す = [b, r.seen()]; }
  ok('麻雀の割れ目: 顔合わせが消えてからサイコロが出て、振り終わると消える', String(T.押さない) === 'false,true,false', T);
  ok('麻雀の割れ目: 顔合わせの間に1回押すと、すぐサイコロが出る', String(T.顔合わせの間に押す.slice(0, 3)) === 'false,true,true' && T.卓を描いたその場で押す[0], T);
  ok('麻雀の割れ目: 見えたサイコロは、もう1回押すとすぐ消える', !T.顔合わせの間に押す[3] && !T.卓を描いたその場で押す[1] && String(T.顔合わせの無い局で押す) === 'true,false', T);

  // 割れ目の人を「あなた」と呼ぶのは、その席に座っている人の画面だけ
  const root = mkBoard(), s = mj.init(4, 77, { rules: rulesOf(mj, { wareme: true }) }), names = ['はなこ', 'たろう', 'じろう', 'さぶろう'], w = s.h.ware;
  const word = (o) => { drawMj(root, s, { names, ...o }); return root.querySelector('.mj-wname')?.textContent; };
  const g = [word({ me: w }), word({ me: w, watching: true }), word({ me: (w + 1) % 4 }), word({ me: (w + 1) % 4, watching: true })];
  ok('麻雀の割れ目: 観戦の人が割れ目の人の手を見ていても、「あなた」でなく名前で出す', g.join() === ['あなた', names[w], names[w], names[w]].map((x) => `・割れ目 ${x}`).join(), g);
}

/* ---------- 滑っているページを触って止めただけの指 ---------- */
{
  let no = 900;
  class Room {
    constructor(id, over = {}) {
      clearTimers(); clock.t += 1e6;
      this.g = GAMES[id]; this.rules = rulesOf(this.g, over); this.sent = []; this.root = mkBoard();
      this.s = this.g.init(2, ++no, { rules: this.rules, prev: null, cpus: [] });
      for (let i = 0; i < 6 && !this.g.canAct(this.s, 0) && !this.g.canAct(this.s, 1); i++) { this.draw(); const r = this.g.referee(this.s); advance(r.ms, { frames: true }); this.s = this.g.apply(this.s, { ...r.move, p: -1 }); }
      this.me = this.g.canAct(this.s, 0) ? 0 : 1;
      this.draw(); advance(200, { frames: true });
    }
    draw() { this.g.render(this.root, this.s, { canMove: this.g.canAct(this.s, this.me ?? 0), onMove: (m) => this.sent.push(m), me: this.me ?? 0, names: ['ぼく', 'さくら'], cpu: off(2), sub: off(2), away: off(2), hidden: off(2), watching: false, stream() {}, fresh: false, rules: this.rules, gk: this.g.id + no }); }
  }
  const GAME = {
    海賊のたる: [() => new Room('taru', { pick: 'choose' }), (r, k = 0) => r.root.querySelectorAll('.tr-hole').filter((b) => !b.disabled && !b.classList.contains('sel'))[k], (r) => r.root.querySelectorAll('.tr-hole.sel').length],
    都道府県タッチ: [() => new Room('todofuken'), (r) => r.root.querySelector('.tf-map'), (r) => r.sent.length],
    ダーツ: [() => new Room('darts'), (r) => r.root.querySelector('.dt-canvas'), (r) => r.sent.length],
    間違い探し: [() => new Room('machigai'), (r) => r.root.querySelector('.mg-pic'), (r) => r.sent.length + r.root.querySelector('.mg-miss').children.length],
  };
  // 本物の Chrome と同じ順に合図を出す（review1226-f6-logic.mjs と同じ）: 触れる → 離す → （滑りを止めた指でなければ）click
  const F = (o = {}) => ({ pointerType: 'touch', pointerId: 7, clientX: 100, clientY: 100, ...o });
  const down = (at, f) => { fire(at, 'pointerdown', f); if (f.pointerType === 'touch') fire(at, 'touchstart', { touches: [{}] }); };
  const flick = () => { const at = rootDoc.body, f = F({ pointerId: 3 }); down(at, f); advance(20); fire(at, 'pointercancel', f); for (let t = 0; t < 400; t += 16) { advance(16); fire(rootDoc, 'scroll'); } fire(at, 'touchend', f); advance(10); };
  const tap = (b, { click = true, hold = 40, ...o } = {}) => { const f = F(o); down(b, f); advance(hold); fire(b, 'pointerup', f); if (click) fire(b, 'click', { ...f, detail: 1 }); };
  const STOP = { click: false }; // 滑りを止めただけの指には、ブラウザは click を出さない
  const CASES = {
    ふつうの押し: [1, (r, at) => tap(at(r))],
    滑りを止めた指: [0, (r, at) => { flick(); tap(at(r), STOP); }],
    送り終えてすぐの押し: [1, (r, at) => { flick(); tap(at(r)); }],
    滑りを止めたあとの押し: [1, (r, at) => { flick(); tap(at(r), STOP); advance(1500); tap(at(r, 1)); }],
    滑りを止めたあとのマウス: [1, (r, at) => { flick(); tap(at(r), STOP); advance(300); tap(at(r, 1), { pointerType: 'mouse' }); }],
  };
  const MORE = {
    海賊のたる: { 滑りを止めたあとのキーボード: [1, (r, at) => { flick(); tap(at(r), STOP); advance(300); fire(at(r, 1), 'click', { detail: 0 }); }], キーボード: [1, (r, at) => fire(at(r), 'click', { detail: 0 })] },
    ダーツ: { '滑りを止めた指でも、0.3秒より長く狙ってから離す': [1, (r, at) => { flick(); tap(at(r), { ...STOP, hold: 400 }); }] },
    // 滑りを止めた所（違いの無い所）が、次に正しい所を押したときのお手つきにならない
    間違い探し: { '滑りを止めたあと、違いのある所を押す': [1, (r, at) => {
      const scene = machigai.makeScene(r.s.seed, r.s.r, Number(r.rules.diffs)), hit = (x, y) => machigai.diffAt(scene, (x / 300) * machigai.VW, (y / 300) * machigai.VH) >= 0; // 仮の画面では、どの物も 300×300
      const all = Array.from({ length: 900 }, (_, i) => [(i % 30) * 10 + 5, Math.floor(i / 30) * 10 + 5]), spot = (want) => { const [clientX, clientY] = all.find(([x, y]) => hit(x, y) === want); return { clientX, clientY }; };
      flick(); tap(at(r), { ...STOP, ...spot(false) }); advance(1500); tap(at(r), spot(true));
      if (r.sent.length !== 1) r.sent = ['違いを押したのに見つけたことにならない', 0, 0];
    }] },
  };
  for (const [name, [make, at, count]] of Object.entries(GAME)) {
    const out = {}; let good = true;
    for (const [c, [want, act]] of Object.entries({ ...CASES, ...MORE[name] })) { const r = make(); if (!at(r)) { good = false; out[c] = '押す物が無い'; continue; } act(r, at); out[c] = count(r); if (out[c] !== want) good = false; }
    ok(`滑りを止めただけの指では押したことにならず、そのあとの押しは1回だけ効く（${name}）`, good, out);
  }
}

/* ---------- 答え合わせで選んだ人の名前が入っても、選択肢の列が広がらない ---------- */
{
  const css = fs.readFileSync(new URL('../../app/css/style.css', import.meta.url), 'utf8');
  const cols = (sel) => css.match(new RegExp(`(?:^|\\n)${sel.replaceAll('.', '\\.')} \\{[^}]*grid-template-columns: ([^;]+);`))?.[1] ?? 'なし';
  const list = Object.fromEntries(['.mn-choices', '.sq-choices', '.sk-choices.six', '.sak-choices'].map((s) => [s, cols(s)]));
  ok('答え合わせ: 3列より多い選択肢は、名前の長さで列を広げない', Object.values(list).every((v) => /^repeat\(\d, minmax\(0, 1fr\)\)$/.test(v)), list);
  const g = GAMES.cup, rules = rulesOf(g), root = mkBoard();
  clearTimers(); clock.t += 1e6;
  let s = g.apply(g.init(10, 7, { rules, prev: null, cpus: [] }), { t: 'next', p: -1 });
  for (let p = 0; p < 10; p++) s = g.apply(s, { t: 'ans', q: 0, c: p % s.rs[0].cups, ms: 900 + p, p }) ?? s;
  for (let i = 0; i < 4 && s.phase !== 'shown'; i++) s = g.apply(s, { ...g.referee(s).move, p: -1 });
  g.render(root, s, { canMove: false, onMove() {}, me: 0, names: Array.from({ length: 10 }, (_, i) => `ながいなまえのひと${i}`), cpu: off(10), sub: off(10), away: off(10), hidden: off(10), watching: false, stream() {}, fresh: false, rules, gk: 'cup' });
  const at = root.querySelector('.cp-picks')?.style.gridTemplateColumns ?? '';
  ok('答え合わせ: コップのどれ？ の答え合わせも、名前の長さで列を広げない', /minmax\(0, 1fr\)/.test(at) && root.querySelectorAll('.cp-who').length === 10, at);
}

ok('途中で例外が出ない', stat.errs.length === 0, stat.errs.slice(0, 3).map((e) => e.stack?.split('\n').slice(0, 3).join(' ')));
process.exit(bad ? 1 : 0);
