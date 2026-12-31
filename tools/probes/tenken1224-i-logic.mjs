// 2026-12-24 の点検の直し（組 I: 押しても効かない・触れただけで効く・指とキー）の確認（node tools/probes/tenken1224-i-logic.mjs。15秒ほど）。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で、本物のゲームと本物の main.js を動かす。1行ずつ OK / NG を出し、NG があれば終了コード 1。
//   本物のブラウザの分（マウス・指で押した数・触れてなぞって送る）は tenken1224-i-two.mjs。
import fs from 'node:fs';
import { load, clock, advance, fire, stat, mkBoard, clearTimers, El, rootDoc, $, $$, tick, boot, openRoom } from './tenken1224-i-dom.mjs';

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${more}`}`); };
let x0 = 7; const reseed = (v) => { x0 = v >>> 0; };
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { GAMES } = await load('index');
const rulesOf = (g, over = {}) => ({ ...Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def])), ...over });
const box0 = El.prototype.getBoundingClientRect;
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top });

// 1つのゲームを席0の画面で動かす小さな部屋。CPU は動かさず、手は put で入れる
let roomNo = 100; // 種は毎回変える（ゲームは種ごとに「画面に出た時刻」を覚えるため）
class Room {
  constructor(id, { n = 3, seed = ++roomNo, rules = {}, me = 0 } = {}) {
    clearTimers(); clock.t += 1e6;
    this.g = GAMES[id]; this.n = n; this.me = me; this.rules = rulesOf(this.g, rules); this.sent = [];
    this.s = this.g.init(n, seed, { rules: this.rules, prev: null, cpus: [] });
    this.root = mkBoard(); this.draw(true);
  }
  draw(fresh = false) {
    const f = Array(this.n).fill(false);
    this.g.render(this.root, this.s, { canMove: !this.g.result(this.s) && this.g.canAct(this.s, this.me), onMove: (m) => this.sent.push(m), me: this.me, names: ['ぼく', 'さくら', 'たろう', 'はな'].slice(0, this.n), cpu: f, sub: f, away: f, hidden: f, watching: false, stream() {}, fresh, rules: this.rules });
  }
  put(m) { const nx = this.g.apply(this.s, m); if (!nx) return false; this.s = nx; this.draw(true); return true; }
  ref() { const r = this.g.referee?.(this.s); if (!r) return false; advance(r.ms, { frames: true }); return this.put({ ...r.move, p: -1 }); }
  open(phase = 'open') { for (let i = 0; i < 8 && this.s.phase !== phase; i++) this.ref(); advance(100, { frames: true }); return this.s.phase === phase; }
  btn(re) { return this.root.querySelectorAll('button').find((b) => re.test(b.textContent) && !b.disabled); }
}
const F = (o = {}) => ({ pointerType: 'touch', pointerId: 7, clientX: 100, clientY: 100, ...o });

/* ---------- 前の遊びの受け口が残る ---------- */
{
  const r = new Room('slotcar'); r.ref(); advance(500, { frames: true });
  const inside = fire(r.root.querySelector('canvas'), 'pointerdown', F()); fire(r.root.querySelector('canvas'), 'pointerup', F());
  ok('スロットカー: 盤の中の押しは今までどおり止める', inside.defaultPrevented);
  const um = GAMES.umigame; let s = um.init(3, 7, { rules: rulesOf(um) }); s = um.apply(s, { p: s.setter, t: 'pick', idx: 0 });
  const f = [false, false, false];
  um.render(r.root, s, { canMove: true, onMove() {}, me: s.turn, names: ['あ', 'い', 'う'], cpu: f, sub: f, away: f, hidden: f, stream() {}, fresh: false });
  const t = r.root.querySelector('textarea');
  ok('スロットカーのあとのウミガメ: 質問の欄の押しと右クリックを止めない', t && !fire(t, 'pointerdown', F()).defaultPrevented && !fire(t, 'contextmenu', { button: 2 }).defaultPrevented);
}
{
  const r = new Room('hitblow');
  const e = fire(rootDoc.body, 'keydown', { key: '3', code: 'Digit3' });
  ok('ヒット＆ブロー: 数字のキーで打てる', e.defaultPrevented && r.root.querySelector('.hb-slot')?.textContent === '3', r.root.textContent.slice(0, 60));
  const hb = GAMES.hanabi, f = [false, false, false], s = hb.init(3, 5, { rules: rulesOf(hb) });
  hb.render(r.root, s, { canMove: false, onMove() {}, me: 0, names: ['あ', 'い', 'う'], cpu: f, sub: f, away: f, hidden: f, stream() {}, fresh: false });
  const was = r.root.textContent; const e2 = fire(rootDoc.body, 'keydown', { key: '1', code: 'Digit1' });
  ok('ヒット＆ブローから花火へ替えたあと、数字のキーで前の盤が出ない', !e2.defaultPrevented && r.root.textContent === was);
}

/* ---------- 2本目の指 ---------- */
{
  const C = await load('cards'); const root = mkBoard(), box = new El('div'); root.append(box); const names = [...'ABCDEFG'];
  names.forEach((t, i) => { const b = new El('button'); b.textContent = t; b.getBoundingClientRect = () => rect(10 + i * 50, 400, 44, 60); box.append(b); });
  let got = null; C.dragSort(box, (o) => { got = o.map((k) => names[k]).join(''); });
  const at = (x, id) => ({ clientX: x, clientY: 428, pointerId: id, isPrimary: id === 1, pointerType: 'touch' }); const w = (t, i) => fire(rootDoc.body, t, i);
  fire(box.children[1], 'pointerdown', at(82, 1)); w('pointermove', at(138, 1));
  const was = box.children[1].style.transform; w('pointerdown', at(349, 2)); w('pointermove', at(349, 2)); const still = box.children[1].style.transform === was; w('pointerup', at(349, 2)); w('pointercancel', at(349, 2)); const mid = got;
  w('pointermove', at(188, 1)); w('pointerup', at(188, 1));
  ok('手札の並べ替え: 2本目の指が触れて離れても、つまんだ指の所に入る', still && mid === null && got === 'ACDBEFG', `${still} / ${mid} / ${got}`);
}
{
  let moved = 0;
  for (const [dx, dy] of [[60, 0], [-60, 0], [0, 60], [0, -60]]) {
    const r = new Room('slide', { n: 2 }); r.open(); advance(300, { frames: true }); const grid = r.root.querySelector('.sl-grid'), was = grid.innerHTML;
    const at = (x, y, id) => ({ clientX: x, clientY: y, pointerId: id, isPrimary: id === 1, pointerType: 'touch' });
    fire(grid, 'pointerdown', at(150, 150, 1)); fire(grid, 'pointerdown', at(20, 20, 2)); fire(grid, 'pointerup', at(20, 20, 2)); fire(grid, 'pointercancel', at(20, 20, 2));
    fire(grid, 'pointermove', at(150 + dx, 150 + dy, 1)); fire(grid, 'pointerup', at(150 + dx, 150 + dy, 1)); if (grid.innerHTML !== was) moved += 1;
  }
  ok('15パズル: なで始めに2本目の指が触れて離れても動く', moved >= 2, `4つの向きのうち ${moved}`);
}
{
  const off = (how) => {
    const r = new Room('taru', { seed: 5 }); advance(800, { frames: true }); const stage = r.root.querySelector('.tr-stage');
    const at = (x, id) => ({ clientX: x, clientY: 100, pointerId: id, isPrimary: id === 1, pointerType: 'touch' });
    fire(stage, 'pointerdown', at(100, 1)); fire(stage, 'pointermove', at(120, 1)); fire(stage, 'pointermove', at(133, 1));
    if (how === 'two') { fire(stage, 'pointerdown', at(250, 2)); fire(stage, 'pointerup', at(250, 2)); fire(stage, 'pointercancel', at(250, 2)); }
    if (how === 'redraw') r.draw();
    fire(stage, 'pointermove', at(141, 1)); fire(stage, 'pointerup', at(141, 1)); advance(1500, { frames: true });
    return Math.min(...r.root.querySelectorAll('.tr-hole').filter((b) => b.style.visibility !== 'hidden').map((b) => Math.abs(parseFloat(b.style.left) - 50)));
  };
  ok('海賊のたる: なでている間に2本目の指が触れても、列の正面で止まる', off('two') < 0.1, off('two'));
  ok('海賊のたる: なでている間に描き直されても、列の正面で止まる', off('redraw') < 0.1, off('redraw'));
}
{
  const hk = GAMES.hockey;
  El.prototype.getBoundingClientRect = function () { return this.localName === 'canvas' ? rect(0, 0, 340, 600) : box0.call(this); };
  // マレットの位置は送る中身（send の m）で見る
  const run = (first, second) => {
    clearTimers(); clock.t += 1e6; const root = mkBoard(); const sent = [];
    const h = hk.mount(root, { mode: 'online', status: new El('div'), me: 0, names: ['ぼく', 'さくら'], rules: rulesOf(hk, { players: 2 }), send: (m) => sent.push(JSON.parse(JSON.stringify(m))), isHost: true, cpuSeats: () => [], finish() {}, onFinish() {} });
    advance(200, { frames: true }); const c = root.querySelector('canvas');
    const at = (x, id, prim) => ({ clientX: x, clientY: 420, pointerId: id, isPrimary: prim, pointerType: 'touch' });
    first(c, at); for (let i = 0; i < 40; i++) { second(c, at, i); advance(16, { frames: true }); }
    const last = sent.findLast((m) => JSON.stringify(m).includes('"m"') || m.m) ?? sent.at(-1); h?.destroy?.(); h?.stop?.();
    return JSON.stringify(last?.m ?? last);
  };
  const one = run((c, at) => fire(c, 'pointerdown', at(100, 1, true)), (c, at) => fire(c, 'pointermove', at(100, 1, true)));
  const two = run((c, at) => { fire(c, 'pointerdown', at(100, 1, true)); fire(c, 'pointerdown', at(280, 2, false)); }, (c, at) => { fire(c, 'pointermove', at(100, 1, true)); fire(c, 'pointermove', at(280, 2, false)); });
  ok('エアホッケー: 2本目の指が触れても、マレットは1本目の指の所', one === two, `${one} / ${two}`);
  const lost = run((c, at) => { fire(c, 'pointerdown', at(280, 1, true)); fire(c, 'pointerdown', at(100, 3, true)); }, (c, at) => fire(c, 'pointermove', at(100, 3, true)));
  ok('エアホッケー: 離した知らせが届かなかった古い指は、次の指に替わる', lost === one, `${one} / ${lost}`);
  El.prototype.getBoundingClientRect = box0;
}

/* ---------- 触れただけで効かない・押している間に作り直されても効く（tapUp） ---------- */
const subjects = {
  'ジグソーの「あきらめる」': () => { const r = new Room('jigsaw'); r.open(); return [r, () => r.btn(/あきらめる/)]; },
  '色水づくりの絵の具': () => { const r = new Room('iromizu'); r.open(); return [r, () => r.root.querySelector('.im-paint')]; },
  'かぶったら0点の「決める」': () => { const r = new Room('kaburi'); r.open(); fire(r.root.querySelectorAll('button').find((b) => !b.disabled && /^\D*1/.test(b.textContent)), 'click', { detail: 0 }); return [r, () => r.btn(/決める/)]; },
  '風船ふくらましの「やめる」': () => { const r = new Room('fusen'); r.open(); return [r, () => r.btn(/やめる/)]; },
  'せりあいの「出す」': () => { const r = new Room('seri'); fire(r.root.querySelector('.sr-card'), 'click', { detail: 0 }); return [r, () => r.btn(/を出す/)]; },
  'じゃんけん階段の手': () => { const r = new Room('kaidan'); return [r, () => r.root.querySelector('.kd-choice')]; },
  'あっち向いてホイの手': () => { const r = new Room('acchi', { n: 2 }); return [r, () => r.root.querySelector('.ac-choice')]; },
  'ためてビームの「ためる」': () => { const r = new Room('tamebeam'); return [r, () => r.root.querySelectorAll('.tb-choice').find((b) => !b.disabled)]; },
  '指スマの「決める」': () => { const r = new Room('yubisuma', { me: 1 }); fire(r.root.querySelector('.ys-choice'), 'click', { detail: 0 }); return [r, () => r.btn(/^決める/)]; },
  'ヒット＆ブローの「予想する」': () => { const r = new Room('hitblow'); while (r.root.querySelectorAll('.hb-slot').some((e) => !e.textContent)) fire(r.root.querySelectorAll('.hb-key').find((b) => !b.disabled), 'click', { detail: 0 }); return [r, () => r.btn(/^この数/)]; },
  '見えない鬼ごっこの「ここへ動く」': () => { const r = new Room('oni'); r.me = [0, 1, 2].find((p) => r.g.canAct(r.s, p)); r.draw(); fire(r.root.querySelector('.can'), 'click', { detail: 0 }); return [r, () => { const b = r.root.querySelector('.on-go'); return b && !b.disabled ? b : null; }]; },
  'ブラックジャックの「ヒット」': () => { for (;;) { const r = new Room('blackjack'); if (r.btn(/^ヒット/)) return [r, () => r.btn(/^ヒット/)]; } },
  '方眼紙レースの「ここへ進む」': () => { const r = new Room('race'); r.open(); fire(r.root.querySelectorAll('.rc-key').find((b) => !b.disabled), 'click', { detail: 0 }); return [r, () => { const b = r.root.querySelector('.rc-go'); return b && !b.disabled ? b : null; }]; },
};
for (const [name, make] of Object.entries(subjects)) {
  const out = {};
  const cases = {
    なぞって送る: [0, (r, f) => { const b = f(); fire(b, 'pointerdown', F()); fire(b, 'pointermove', F({ clientY: 80 })); fire(b, 'pointercancel', F({ clientY: 80 })); }],
    押して離す: [1, (r, f) => { const b = f(); fire(b, 'pointerdown', F()); fire(b, 'pointerup', F({ clientY: 103 })); fire(b, 'click', { detail: 1 }); }],
    作り直しのあと新しい物へ: [1, (r, f) => { fire(f(), 'pointerdown', F()); r.draw(); fire(rootDoc.body, 'pointerup', F()); }],
    作り直しのあと古い物へ: [1, (r, f) => { const b = f(); fire(b, 'pointerdown', F()); r.draw(); fire(b, 'pointerup', F()); }],
    ほかのゲームに替わった: [0, (r, f) => { fire(f(), 'pointerdown', F()); r.root.className = 'board zz'; fire(rootDoc.body, 'pointerup', F()); }],
    マウスで外へ: [0, (r, f) => { const b = f(); fire(b, 'pointerdown', F({ pointerType: 'mouse' })); fire(rootDoc.body, 'pointerup', F({ pointerType: 'mouse', clientX: 900 })); }],
    キーボード: [1, (r, f) => fire(f(), 'click', { detail: 0 })],
  };
  let good = true;
  for (const [c, [want, act]] of Object.entries(cases)) {
    const [r, f] = make(); if (!f()) { good = false; out[c] = '押す物が無い ' + r.root.textContent.slice(0, 60); break; }
    const n = r.sent.length; act(r, f); out[c] = r.sent.length - n; if (out[c] !== want) good = false;
  }
  ok(`${name}: 触れて送る・押す・押している間の作り直し・キーボード`, good, JSON.stringify(out));
}
{ // 押している間にほかの人の手が届いたあとで選んでも、古い局面へ戻らない（描き直しは最後に届いた局面で）
  const r = new Room('seri', { n: 3 }); const b = r.root.querySelector('.sr-card'); const v = r.s.hands[1][0];
  fire(b, 'pointerdown', F()); r.put({ p: 1, t: 'bid', r: r.s.round, v }); const was = r.root.querySelectorAll('.cc-opp, .sr-opp').map((e) => e.textContent).join('|'); fire(b, 'pointerup', F());
  ok('せりあい: 押している間にほかの人が出しても、札が選べて、ほかの人の「出した」が消えない', r.root.querySelector('.sr-card.on') && r.root.querySelectorAll('.cc-opp, .sr-opp').map((e) => e.textContent).join('|') === was, was);
}
{ // 離した所に出た別のボタンに、続けて来る click が当たらない
  const { tapUp } = await load('util'); const root = mkBoard(); root.className = 'board zz'; let other = 0, fired = 0;
  const b = new El('button'); root.append(b); tapUp(b, () => { fired += 1; b.remove(); const c = new El('button'); c.onclick = () => { other += 1; }; root.append(c); });
  fire(b, 'pointerdown', F()); fire(b, 'pointerup', F()); const c = root.querySelector('button'); fire(c, 'click', { detail: 1 }); const first = other;
  fire(c, 'pointerdown', F()); fire(c, 'click', { detail: 1 });
  ok('離した所に出た別のボタンは、続けて来る click では押されず、次に押せば効く', fired === 1 && first === 0 && other === 1, `${fired} ${first} ${other}`);
}
{
  const r = new Room('yacht'); const b = r.btn(/サイコロを振る/); fire(b, 'pointerdown', F()); fire(b, 'pointercancel', F()); const n = r.sent.length; fire(b, 'click', { detail: 1 });
  ok('ヨット: 「振る」は触れただけでは振らず、押して離すと振る', n === 0 && r.sent.length === 1, `${n} ${r.sent.length}`);
}

/* ---------- 盤が途中で動く・札が戻る ---------- */
{
  const r = new Room('kotoba', { rules: { hide: true } }); r.open(); const words = () => r.root.querySelectorAll('.kt-word').map((e) => `${e.querySelectorAll('.kt-ch').length}/${[...e.textContent].length}`);
  const was = words(); let m = null; for (let i = 0; i < 400 && !m; i++) { m = r.g.cpu(r.s, 1, r.rules); if (!m) advance(200); }
  ok('ことばさがし: 一覧を隠すで、見つかっても一覧の字数（札の幅）が変わらない', m && r.put({ ...m, p: 1 }) && r.root.querySelector('.kt-word.done') && words().join() === was.join(), `${was} / ${words()}`);
}
{
  const r = new Room('numtouch', { n: 4 }); r.open(); const done = (p, ms) => r.put({ p, t: 'done', q: r.s.q, ms }); const chip = (p) => r.root.querySelectorAll('.cc-opp')[p].querySelector('.pt-extra').textContent;
  advance(9000, { frames: true }); done(1, 8900); advance(700, { frames: true }); done(2, 9600); advance(400, { frames: true });
  ok('数字タッチ: 2人目に押し終えた人の札も「クリア！」のまま', chip(2) === 'クリア！', chip(2));
}
{
  const r = new Room('doubt', { me: 1 }); r.put({ ...r.g.cpu(r.s, 0, r.rules), p: 0 }); // 最初に出すのは席0
  const cards = () => r.root.querySelector('.db-cards'); const was = cards(); const c = [...r.root.querySelector('.db-hand').children];
  c.forEach((e, i) => { e.getBoundingClientRect = () => rect(20 + i * 40, 500, 38, 54); }); const P = (x) => F({ clientX: x, clientY: 527 });
  fire(c[0], 'pointerdown', P(39)); fire(c[0], 'pointermove', P(80)); fire(c[0], 'pointermove', P(160)); fire(c[0], 'pointerup', P(160));
  ok('ダウト: 受付の間に手札を並べ替えても、場の札が出る動きをくり返さない', was?.classList.contains('pop') && cards() !== was && !cards().classList.contains('pop'));
}
{
  const { init } = GAMES.okane; const rules = rulesOf(GAMES.okane, { level: 'hard', wallet: true, rounds: 20 }); const a = init.call(GAMES.okane, 4, 321, { rules }), b = init.call(GAMES.okane, 4, 321, { rules }), c = init.call(GAMES.okane, 4, 322, { rules });
  ok('お金ぴったり払い: 同じ対局のさいふは作り直さず、別の対局とは混ざらない', a.wallets === b.wallets && JSON.stringify(a.wallets) !== JSON.stringify(c.wallets) && a.wallets.length === 20);
}

/* ---------- 短い帯が0になったら「時間切れ！」 ---------- */
for (const id of ['goji', 'hitogomi', 'hiyoko', 'kage', 'kanji', 'kanjiplus', 'mannaka', 'michi', 'narabe', 'nazo', 'nukekazu', 'oto', 'suretsu', 'make10']) {
  const g = GAMES[id]; const src = fs.readFileSync(new URL(`../../app/js/games/${id}.js`, import.meta.url), 'utf8'); const after = Number(/const AFTER_MS = (\d+)/.exec(src)[1]);
  let r = null, hit = false;
  for (let sd = 1; sd < 30 && !hit; sd++) {
    reseed(sd); r = new Room(id, { seed: sd }); r.open();
    for (let i = 0; i < 150 && r.s.phase === 'open' && !hit; i++) { const m = g.cpu(r.s, 1, r.rules); if (m) r.put({ ...m, p: 1 }); hit = r.s.solved[1] !== null; if (!hit) advance(100); }
  }
  const text = () => r.root.textContent, live = () => id === 'hitogomi' ? r.root.querySelectorAll('.locked').length ? 0 : 1 : r.root.querySelectorAll('.kj-wrap button').filter((b) => !b.disabled && !b.closest('.cc-opps, details')).length;
  advance(after - 300, { frames: true }); const before = /時間切れ/.test(text()), n0 = live(); advance(400, { frames: true });
  ok(`${g.name}: 短い帯が0になったら「時間切れ！」と出て押せなくなる`, hit && !before && n0 > 0 && /時間切れ/.test(text()) && live() < n0, `正解=${hit} 前=${before} 押せる物 ${n0}→${live()}`);
}
{
  const css = fs.readFileSync(new URL('../../app/css/style.css', import.meta.url), 'utf8'); const none = (sel) => { const i = css.indexOf(sel); return i >= 0 && /touch-action: none/.test(css.slice(i, css.indexOf('}', i))); };
  const miss = ['.ou-grid {', '.board button.btn.ou-tap {', '.fs-btns {', '.sm-canvas.live, .board button.sm-tap:not(:disabled) {'].filter((x) => !none(x));
  ok('連打するボタンの上では、指が滑ってもページが動かない指定', !miss.length, miss.join(' '));
}

/* ---------- 本物の main.js ---------- */
clearTimers(); reseed(3); localStorage.setItem('bg-view', JSON.stringify({ loupe: true }));
let boardTop = 0;
El.prototype.getBoundingClientRect = function () { return this.classList.contains('playable') ? rect(10, 10, 32, 32) : this.id === 'board' || this.id === 'status' ? rect(0, boardTop, 300, 300) : box0.call(this); };
const D = await boot(); const S = await openRoom(D, 'gomoku', { cpus: 1 });
const me = () => S.order.indexOf(S.myId); const go = async (id) => { D.newRound(id, { lobby: false }); await tick(400, 50); };
{
  const g = D.GAMES.gomoku; const mine = async () => { for (let i = 0; i < 100 && g.turn(D.replay(S)) !== me(); i++) await tick(200, 50); await tick(200, 50); };
  const T = (t, type) => fire(t, type, { touches: /end|cancel/.test(type) ? [] : [{ clientX: 20, clientY: 20 }], changedTouches: [{ clientX: 20, clientY: 20 }], pointerType: 'touch' });
  const cell = () => $('#board .playable'), lens = () => $$('.loupe').length; rootDoc.elementFromPoint = () => cell();
  await mine(); let c = cell(), n = S.moves.length; T(c, 'touchstart'); const a = lens(); T(c, 'touchend'); const plain = [a, lens(), S.moves.length - n].join();
  await mine(); c = cell(); n = S.moves.length; T(c, 'touchstart'); D.render(); T(c, 'touchmove'); T(c, 'touchend'); const redrawn = [c.isConnected, lens(), S.moves.length - n].join();
  await mine(); c = cell(); n = S.moves.length; T(c, 'touchstart'); D.render(); T(c, 'touchcancel'); const cancel = [lens(), S.moves.length - n].join();
  ok('拡大鏡: ねらっている間に描き直されても窓が残らず、離した所に1回だけ置く', plain === '1,0,1' && redrawn === 'false,0,1' && cancel === '0,0', `${plain} / ${redrawn} / ${cancel}`);
  let went = 0; globalThis.scrollTo = () => { went += 1; };
  await mine(); await tick(2000, 100); boardTop = -900; went = 0; D.onBoardMove(g.cpu(D.replay(S), me(), {})); await tick(60, 20);
  const t = [...$('#board').walk()].at(-1); T(t, 'touchstart'); for (let i = 0; i < 60 && g.turn(D.replay(S)) !== me(); i++) { await tick(100, 50); T(t, 'touchmove'); }
  T(t, 'touchend'); await tick(8000, 200);
  ok('自分の番: 盤に置いた指を離せば、描き直しで外れていても盤の所へ戻る', !t.isConnected && went > 0, `外れた=${!t.isConnected} 戻った=${went}`); boardTop = 0;
}
S.cpus = 3;
for (const [id, sel] of [['narabe', '#board button'], ['mizu', '#board button'], ['heitai', '#board button'], ['yaminabe', '#board button'], ['bombs', null], ['nawa', null], ['beach', null]]) {
  await go(id); S.order = [S.myId, 'cpu1', 'cpu2', 'cpu3']; D.render(); const g = D.GAMES[id]; let menu = 0, board = 0, n = 0;
  for (let i = 0; i < 36; i++) {
    await tick(60 + ((i * 37) % 130), 10); const st = D.replay(S); if (g.result(st)) { await go(id); continue; } if (!g.canAct(st, me())) continue;
    const m = $$('#controls summary').find((x) => /部屋のメニュー/.test(x.textContent)), b = sel && $$(sel).find((x) => !x.disabled); if (!m) continue;
    const len = S.moves.length; await tick(90, 10); if (S.moves.length !== len) continue; // 手が届いた描き直しは別
    n += 1; if (!m.isConnected) menu += 1; if (b && !b.isConnected) board += 1;
  }
  ok(`${g.name}: CPU が考えている間、押しているボタンが作り直されない`, n >= 8 && menu + board <= n * 0.05, `見た ${n} メニュー ${menu} 盤 ${board}`);
}
{ // 大縄とび: 跳べている間も「◯回目」が進む（CPU の空振りの描き直しが無くなったため、判定のたびに自分で書く）
  // CPU は1回ごとに3%でひっかかり、手が届くとそこで数え終わる。3回目まで見られるまで始め直す（1回だけでは、CPU 3人で6回に1回ほど運で落ちた。2026-12-28）
  let best = [];
  for (let again = 0; again < 8 && best.length < 3; again++) {
    await go('nawa'); S.order = [S.myId, 'cpu1', 'cpu2', 'cpu3']; D.render(); let i = 0; const seen = new Set();
    while (!$('.nw-btn') && i++ < 600) await tick(20, 20);
    const len = () => S.moves.filter((m) => m.p !== -1).length, n0 = len();
    for (let t = 0; t < 9000 && len() === n0; t += 20) { await tick(20, 20); if (len() === n0) seen.add($('.cc-log')?.textContent.match(/（(\d+)回目）/)?.[1]); if (t % 60 === 0) fire($('.nw-btn'), 'pointerdown'); }
    if (seen.size > best.length) best = [...seen];
  }
  ok('大縄とび: 手が届かない間も「◯回目」が進む', best.length >= 3, best.join());
}
{
  await go('eitango'); const g = D.GAMES.eitango; S.order = [S.myId, 'cpu1', 'cpu2', 'cpu3']; D.render(); let on = 0, q = null, saw = 0;
  for (let i = 0; i < 1500 && saw < 1; i++) { await tick(50, 50); const s = D.replay(S); if (g.result(s)) { await go('eitango'); continue; } if (/時間切れ/.test($('#board').textContent)) { on += 50; q = s.q; } else if (q !== null) { saw += 1; } }
  ok('英単語クイズ: 部屋を作った人の画面でも「時間切れ！」が読める', on >= 150, `${on}ミリ秒`);
}
{ // ダウトの2つのボタン
  await go('doubt'); const g = D.GAMES.doubt; const mine = () => S.moves.filter((m) => m.p === me()).length; const got = [];
  for (let i = 0; i < 1500 && got.length < 2; i++) {
    await tick(100, 50); const st = D.replay(S); if (g.result(st)) { await go('doubt'); continue; }
    const b = $$('#board button').find((x) => x.textContent === 'ダウト！' && !x.disabled);
    if (!b) { if (g.canAct(st, me()) && st.phase !== 'doubt') { const m = g.cpu(st, me(), S.rules?.doubt ?? {}); if (m) D.onBoardMove(m); } continue; }
    const type = got.length ? 'touch' : 'mouse', n0 = mine(); fire(b, 'pointerdown', { pointerType: type }); const n1 = mine(); fire(b, 'pointerup', { pointerType: type }); fire(b, 'click', { detail: 1 }); got.push(`${type}:${n1 - n0},${mine() - n0}`); await tick(500, 50);
  }
  ok('ダウト: マウスは押した瞬間・指は離したときに、1回だけ効く', got.join() === 'mouse:1,1,touch:0,1', got.join());
}
{ // 日本語の変換を決める Enter・取り消す Esc
  D.newRound('nim', { lobby: true }); await tick(500, 50); fire($$('button').find((b) => /🏷/.test(b.textContent)), 'click'); await tick(100);
  const input = () => $('.lobby-roomname input'); const blur0 = El.prototype.blur; El.prototype.blur = function () { const own = this === input(); blur0.call(this); if (own) fire(this, 'change'); };
  input().value = '週末の'; fire(input(), 'keydown', { key: 'Enter', isComposing: true, keyCode: 229 }); await tick(50); const still = !!input();
  if (input()) { input().value = '週末の会'; fire(input(), 'keydown', { key: 'Enter', keyCode: 13 }); } await tick(100);
  ok('部屋の名前: 変換を決める Enter では閉じず、次の Enter で決まる', still && !input() && S.roomName === '週末の会', `${still} ${S.roomName}`);
  fire($$('button').find((b) => /ゲームを変える/.test(b.textContent)), 'click'); await tick(400); const pop = () => $('.invite-pop:not(.closing) input'); const e = pop();
  fire(e, 'keydown', { key: 'Escape', isComposing: false, keyCode: 229 }); await tick(300); const kept = !!pop(); fire(e, 'keydown', { key: 'Escape', keyCode: 27 }); await tick(300);
  ok('ゲームを変える小窓: 変換を取り消す Esc では閉じず、ふつうの Esc で閉じる', !!e && kept && !pop(), `${!!e} ${kept} ${!!pop()}`);
}
{ // 早送りの「今の盤へ」
  const g = D.GAMES.shogi, rules = rulesOf(g); let st = g.init(2, 5, { rules }); const mv = []; while (mv.length < 40) { const m = g.cpu(st, g.turn(st), { ...rules, level: 'weak' }); const nx = g.apply(st, m); if (!nx || g.result(nx)) break; st = nx; mv.push(m); }
  await go('shogi'); let done = 0; const N = 10;
  for (let r = 0; r < N; r++) {
    Object.assign(S, { isHost: false, members: ['h1', 'h2', S.myId], names: { h1: 'あ', h2: 'い', [S.myId]: 'ぼく' }, order: ['h1', 'h2'], pick: ['h1', 'h2'], moves: mv.slice(), round: 5000 + r, shownKey: null, seed: 5, lobbyView: false, review: null }); S.seen = { h1: Date.now(), h2: Date.now() };
    D.render(); await tick(35 + ((r * 53) % 150), 5); const find = () => $$('#controls button').find((x) => /今の盤へ/.test(x.textContent)); const b = find(); if (!b) continue;
    fire(b, 'pointerdown', { pointerType: r % 2 ? 'mouse' : 'touch' }); const now = !find(); if (r % 2 ? now : !now) done += 1; await tick(6000, 50);
  }
  ok('早送りの「今の盤へ」: マウスは押した瞬間に飛び、指は離すまで待つ', done === N, `${done}/${N}`);
}
const errs = stat.errs.map((e) => e.message + ' @ ' + (e.stack?.split('\n')[1] ?? '').slice(-90));
ok('途中で例外が出ない', !errs.length, [...new Set(errs)].slice(0, 4).join(' ／ '));
console.log(bad ? `tenken1224-i-logic NG ${bad}` : 'tenken1224-i-logic OK');
process.exit(bad ? 1 : 0);
