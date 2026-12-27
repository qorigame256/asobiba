// 2026-12-26 の見直し（組 F6: 滑りを止めた指・選び直しと決めるの重ね押し・点と札の出る順・はみ出しと重なり）の確認（node tools/probes/review1226-f6-logic.mjs。10秒ほど）。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で、本物のゲームと本物の main.js を動かす。1行ずつ OK / NG を出し、NG があれば終了コード 1。
//   はみ出し・重なり・字の濃さは、ここでは style.css の決まりだけを見る（絵は撮って見る）。
import fs from 'node:fs';
import { load, clock, advance, fire, stat, mkBoard, clearTimers, El, rootDoc, $, $$, boot, openRoom, tick } from './tenken1224-i-dom.mjs';

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${more}`}`); };
let x0 = 7; const reseed = (v) => { x0 = v >>> 0; };
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { GAMES } = await load('index');
const rulesOf = (g, over = {}) => ({ ...Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def])), ...over });

// 1つのゲームを席 me の画面で動かす小さな部屋（手は送った物を覚えるだけ）
let roomNo = 300;
class Room {
  constructor(id, { n = 3, rules = {}, me = 0 } = {}) {
    clearTimers(); clock.t += 1e6;
    this.g = GAMES[id]; this.n = n; this.me = me; this.rules = rulesOf(this.g, rules); this.sent = [];
    this.s = this.g.init(n, ++roomNo, { rules: this.rules, prev: null, cpus: [] }); this.root = mkBoard();
  }
  draw(fresh = false) {
    const f = Array(this.n).fill(false);
    this.g.render(this.root, this.s, { canMove: !this.g.result(this.s) && this.g.canAct(this.s, this.me), onMove: (m) => this.sent.push(m), me: this.me, names: ['ぼく', 'さくら', 'たろう'].slice(0, this.n), cpu: f, sub: f, away: f, hidden: f, watching: false, stream() {}, fresh, rules: this.rules });
    return this;
  }
  open(phase) { for (let i = 0; i < 8 && this.s.phase !== phase; i++) { const r = this.g.referee?.(this.s); if (!r) break; advance(r.ms); this.s = this.g.apply(this.s, { ...r.move, p: -1 }) ?? this.s; this.draw(); } return this; }
}
const F = (o = {}) => ({ pointerType: 'touch', pointerId: 7, clientX: 100, clientY: 100, ...o });

/* ---------- 滑っているページを指で止めただけ（tapUp） ---------- */
{
  // 本物の Chrome と同じ順に合図を出す: 触れる → 離す → （滑りを止めた指でも2本目の指でもなければ）click
  const roll = (ms) => { for (let t = 0; t < ms; t += 16) { advance(16); fire(rootDoc, 'scroll'); } };
  const down = (at, f, n = 1) => { fire(at, 'pointerdown', f); if (f.pointerType === 'touch') fire(at, 'touchstart', { touches: Array(n).fill({}) }); };
  const pan = (rest = 0) => { const at = rootDoc.body, f = F({ pointerId: 3 }); down(at, f); advance(20); fire(at, 'pointercancel', f); roll(80); if (rest) { advance(rest); roll(64); } };
  const flick = (rest, end = true) => { pan(rest); if (end) fire(rootDoc.body, 'touchend', F({ pointerId: 3 })); };
  const tap = (b, { click = true, redraw = null, n = 1, ...o } = {}) => {
    const f = F(o); down(b, f, n); advance(40); const at = redraw ? redraw() : b; fire(b.isConnected ? b : rootDoc.body, 'pointerup', f);
    if (click) fire(at, 'click', { ...f, detail: 1 });
  };
  const STOP = { click: false }; // 滑りを止めただけの指には、ブラウザは click を出さない
  const cases = {
    ふつうの押し: [1, (b) => tap(b)],
    滑りを止めた指: [0, (b) => { flick(); roll(320); advance(10); tap(b, STOP); }],
    途中で指を休めてからはじいた滑り: [0, (b) => { flick(700); roll(320); advance(10); tap(b, STOP); }],
    '休む間に触れた所が描き直され、離した合図が window に来ない滑り': [0, (b) => { flick(700, false); roll(320); advance(10); tap(b, STOP); }],
    '滑りの途中で画面が 0.3秒詰まった': [0, (b) => { flick(); roll(48); advance(300); roll(160); advance(10); tap(b, STOP); }],
    '画面が 0.3秒詰まっている間に止めた': [0, (b) => { flick(); roll(160); advance(300); tap(b, STOP); }],
    '滑りが止まって0.15秒後': [1, (b) => { flick(); roll(320); advance(150); tap(b); }],
    はじかずに離してすぐの別の指: [1, (b) => { flick(); advance(8); tap(b); }],
    送った指を置いたまま別の指: [1, (b) => { pan(); advance(8); tap(b, { n: 2, click: false }); }],
    自分で画面を送った直後: [1, (b) => { roll(32); tap(b); }],
    '指で送ったあと、自分で画面を送った直後': [1, (b) => { flick(); roll(320); advance(400); roll(200); tap(b); }],
    滑りを止めたマウス: [1, (b) => { flick(); roll(320); tap(b, { pointerType: 'mouse' }); }],
    続けて3回: [3, (b) => { flick(); advance(30); for (let i = 0; i < 3; i++) { tap(b.isConnected ? b : b.now()); advance(20); } }],
  };
  const { tapUp } = await load('util');
  const makes = {
    部品だけ: () => { clearTimers(); clock.t += 1e6; const root = mkBoard(); root.className = 'board zz'; const b = new El('button'); root.append(b); const sent = []; tapUp(b, () => sent.push(1)); return [sent, b]; },
    じゃんけん階段: () => { const r = new Room('kaidan').draw(); return [r.sent, r.root.querySelector('.kd-choice')]; },
    ブラックジャック: () => { for (;;) { const r = new Room('blackjack').draw(); const b = r.root.querySelectorAll('button').find((x) => /^ヒット/.test(x.textContent) && !x.disabled); if (b) return [r.sent, b]; } },
  };
  for (const [name, make] of Object.entries(makes)) {
    const out = {}; let good = true;
    for (const [c, [want, act]] of Object.entries(cases)) { const [sent, b] = make(); if (!b) { good = false; out[c] = '押す物が無い'; continue; } act(b); out[c] = sent.length; if (sent.length !== want) good = false; }
    ok(`滑りを止めただけの指では押したことにならず、ふつうの押しは消えない（${name}）`, good, JSON.stringify(out));
  }
  // 滑っていないと分かる押しは、押している間に盤が作り直されても効く（ブラウザの click に任せると、作り直しで消える）
  for (const [name, before] of [['指でページを送って1秒たったあと', () => { flick(); roll(320); advance(1000); }], ['自分で画面を送った直後', () => roll(200)]]) {
    const [sent, b] = makes.部品だけ(); tap(b); sent.length = 0; before(); tap(b, { redraw: () => { const c = new El('button'); tapUp(c, () => sent.push(2)); b.parentNode.append(c); b.remove(); return c; } });
    ok(`${name}の押しは、押している間に盤が作り直されても1回だけ効く`, sent.join() === '1', sent.join());
  }
}

/* ---------- 選び直しと「決める」を2本の指で重ねて押す ---------- */
{
  // もう選んである → 1本目で別の所を押す → 離す前に2本目で「決める」を押す → 1本目・2本目の順に離す
  const over = (r, key, go) => { const a = F({ pointerId: 1 }), b = F({ pointerId: 2 }); fire(key, 'pointerdown', a); fire(go, 'pointerdown', b); fire(key, 'pointerup', a); fire(go.isConnected ? go : rootDoc.body, 'pointerup', b); return r.sent.at(-1); };
  const race = new Room('race').draw().open('race'); const keys = () => race.root.querySelectorAll('.rc-key').filter((b) => !b.disabled);
  fire(keys()[0], 'click', { detail: 0 }); const first = race.g._sel.get([...race.g._sel.keys()].at(-1));
  const m = over(race, keys()[1], race.root.querySelector('.rc-go')); const on = race.root.querySelector('.rc-key.sel');
  ok('方眼紙レース: 選び直しと「ここへ進む」を重ねて押すと、選び直した所へ進む', m?.t === 'go' && race.sent.length === 1 && JSON.stringify(m.a) !== JSON.stringify(first) && on, JSON.stringify([first, race.sent]));
  const oni = new Room('oni'); oni.me = [0, 1, 2].find((p) => oni.g.canAct(oni.s, p)); oni.draw(); const cells = () => oni.root.querySelectorAll('.on-cell'); const can = cells().flatMap((b, i) => (b.classList.contains('can') ? [i] : []));
  fire(cells()[can[0]], 'click', { detail: 0 }); over(oni, cells()[can[1]], oni.root.querySelector('.on-go'));
  ok('見えない鬼ごっこ: 選び直しと「ここへ動く」を重ねて押すと、選び直したマスへ動く', oni.sent.length === 1 && oni.sent[0].to === can[1], JSON.stringify([can.slice(0, 2), oni.sent]));
}

/* ---------- 多数決の陣地: 点の数字は、点の札が着いてから上がる ---------- */
const { SHIFT } = await load('tasuu'); const TAG_FLY = 650; // 点の札が飛ぶ長さ（tasuu.js の regroupLater の duration）
{
  const g = GAMES.tasuu; const pts = (s) => [...g.info(s).matchAll(/data-v="(-?\d+)"/g)].map((x) => x[1]).join(); const waitOf = (s) => Number(/data-roll-wait="(\d+)"/.exec(g.info(s))?.[1] ?? 0);
  const done = (s) => s.zones.filter((z, i) => z.length >= 5 || s.shut?.[i]).length; const MOVES = [0, 1, 2, 3, 4, ...Array.from({ length: 25 }, (_, i) => SHIFT + i)];
  for (const [name, over] of [['ふつう', {}], ['一斉に置く', { together: true }], ['石を動かす', { shift: true }]]) {
    let seen = 0; const wrong = []; reseed(11);
    for (let game = 0; game < 60 && seen < 4; game++) {
      const rules = rulesOf(g, over); let s = g.init({ rules, seed: ++roomNo }); const root = mkBoard();
      while (!g.result(s) && seen < 4) {
        const all = MOVES.map((m) => [m, g.apply(s, m)]).filter((x) => x[1]); const take = all.find(([, nx]) => nx.mv && pts(nx) !== pts(s)); const put = all.filter(([, nx]) => !nx.mv);
        const [, nx] = take ?? put[Math.floor(Math.random() * put.length)];
        if (done(nx) === done(s) && waitOf(nx)) wrong.push('陣地が決まっていない手で待つ');
        if (pts(nx) !== pts(s) && (take || !over.shift)) {
          const gave = g.apply(nx, { give: true, p: 0 }); if (gave && waitOf(gave)) wrong.push('参りましたの手で待つ');
          clearTimers(); clock.t += 1e6; $$('.tsu-fly').forEach((e) => e.remove());
          const o = { canMove: false, onMove() {}, me: 0, watching: false, names: ['あ', 'い'], rules }; g.render(root, s, { ...o, fresh: false }); $('#status').innerHTML = g.info(nx); g.render(root, nx, { ...o, fresh: true });
          let at = null; for (let t = 10; t <= 4000 && at === null; t += 10) { advance(10); if ($('.tsu-fly')) at = t; }
          seen += 1; if (at === null || Math.abs(waitOf(nx) - (at + TAG_FLY)) > 40) wrong.push(`待ち${waitOf(nx)} 札が着く${at === null ? 'なし' : at + TAG_FLY}`);
        }
        s = nx;
      }
    }
    ok(`多数決の陣地（${name}）: 点の数字は、点の札が着くころまで待つ`, seen >= 3 && !wrong.length, `見た ${seen} ${[...new Set(wrong)].slice(0, 3).join(' ')}`);
  }
}

/* ---------- 見た目の決まり ---------- */
const css = fs.readFileSync(new URL('../../app/css/style.css', import.meta.url), 'utf8');
const rule = (sel) => { const i = css.indexOf(`\n${sel} {`); return i < 0 ? '' : css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i)); };
{
  // SVG の盤の最後の手の印（.last・[data-last]）: px の枠はマスの大きさの単位で数えられて太い帯になる
  const hit = new Set();
  for (const g of Object.values(GAMES)) {
    if (g.multi || g.live || !g.apply) continue;
    for (const players of g.id === 'shogi' ? [2, 3, 4] : [undefined]) {
      const rules = rulesOf(g, { cpu: 'weak', ...(players ? { players } : {}) }); let s = g.init({ rules, seed: 5 }); const root = mkBoard();
      for (let k = 0; k < 4 && !g.result(s); k++) { const m = g.cpu(s, g.turn(s), rules); const nx = g.apply(s, m); if (!nx) break; s = nx; }
      g.render(root, s, { canMove: false, onMove() {}, me: 0, watching: false, names: ['あ', 'い', 'う', 'え'], rules, fresh: false });
      for (const e of root.walk()) if (e.parentNode?.namespaceURI && (e.classList.contains('last') || e.hasAttribute('data-last'))) hit.add(`${g.id}${players ?? ''}:${e.classList.contains('sg3-cell') ? 'sg3-cell' : e.getAttribute('class')}`);
    }
  }
  const r = rule('.board.sending .sg3-cell.last');
  ok('3人・4人将棋: 手が届くまでの印は、マスの単位の細い線（px の枠を使わない）', hit.has('shogi3:sg3-cell') && hit.has('shogi4:sg3-cell') && /outline: none/.test(r) && Number(/stroke-width: ([\d.]+);/.exec(r)?.[1]) < 0.3, `${[...hit]} / ${r}`);
  ok('SVG の盤の最後の手の印は、ほかの遊びに無い（あれば同じ太い帯が出る）', [...hit].every((x) => x.endsWith(':sg3-cell')), [...hit].join());
}
ok('海賊のたる: 穴の重なりの順は、たるの中だけで比べる', /isolation: isolate/.test(rule('.tr-stage')));
ok('流しそうめん: 名前の札が多くても、画面の幅より広がらない', /max-width: calc\(100vw - 32px\)/.test(rule('.board.sm > .kj-wrap')));
{
  const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const tan = /--tan-ink: (#[0-9a-f]{6})/.exec(css.slice(css.indexOf(':root:is([data-skin="yoru"], [data-skin="sumi"], [data-skin="hoshi"]) { --red-ink')))?.[1]; const uses = /color: var\(--tan-ink, var\(--accent\)\)/.test(rule('.sr-got')); const out = {};
  for (const k of ['yoru', 'sumi', 'hoshi']) { const at = css.slice(css.indexOf(`:root[data-skin="${k}"] {`)); const v = (n) => new RegExp(`${n}: (#[0-9a-f]{6})`).exec(at)?.[1]; out[k] = +ratio(uses ? tan : v('--accent'), v('--hi')).toFixed(2); }
  ok('せりあい: 取った人の点が、夜・墨と朱・星空の地に沈まない', uses && Object.values(out).every((x) => x >= 4.5), JSON.stringify(out));
}

/* ---------- 本物の main.js: 決着のあいさつと、図鑑・自己ベストの札 ---------- */
fire(rootDoc.body, 'pointerdown'); clearTimers(); reseed(3); // 前の押しの「続けて来る click を捨てる」受け口を外しておく
const D = await boot(); const S = await openRoom(D, 'tasuu', { cpus: 1 });
const me = () => S.order.indexOf(S.myId);
const forget = () => { for (const k of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i))) if (/rec/i.test(k)) localStorage.removeItem(k); };
// 勝つまで打つ（CPU はいちばん小さい番号の手）。mine は自分の手。wins で、勝った決着の時刻を返す
async function win(id, mine, foe) {
  const g = D.GAMES[id]; const cpu0 = g.cpu; g.cpu = foe;
  try {
    for (let game = 0; game < 12; game++) {
      forget(); $$('.get-pop, .toast-it').forEach((e) => e.remove()); D.newRound(id, { lobby: false }); await tick(300, 50);
      for (let i = 0; i < 3000; i++) {
        const s = D.replay(S); const res = g.result(s); if (res) { if (res.winner === me()) return clock.t; await tick(12000, 200); break; }
        if (g.turn(s) !== me()) { await tick(50, 50); continue; }
        await tick(id === 'tictactoe' ? 1200 : 50, 50); D.onBoardMove(mine(g, s)); // すぐ終わる遊びは、始めのあいさつが消えてから決着させる（一言が重なると長く出る）
      }
    }
    return null;
  } finally { g.cpu = cpu0; }
}
const span = async (t0, ms = 11000) => { const L = {}; for (let t = 0; t < ms; t += 25) { advance(25, { frames: true }); if (t % 500 === 0) await null; for (const [k, v] of [['あいさつ', $$('.toast-it').some((e) => /ありがとうございました/.test(e.textContent))], ['札', !!$('.get-pop')]]) if (v) { L[k] ??= [clock.t - t0, 0]; L[k][1] = clock.t - t0; } } return L; };
const line = (g, s, p) => { for (let i = 0; i < 9; i++) { const nx = g.apply(s, i); if (nx && g.result(nx)?.winner === p) return i; } return null; };
const free = (g, s) => Array.from({ length: 9 }, (_, i) => i).filter((i) => g.apply(s, i));
{
  const t0 = await win('tasuu', (g, s) => g.cpu0?.(s) ?? GAMES_CPU(g, s), (s) => { for (let m = 0; m < 5; m++) if (D.GAMES.tasuu.apply(s, m)) return m; return null; });
  const L = t0 === null ? {} : await span(t0);
  ok('多数決の陣地: 図鑑の札は、遅れて出るあいさつが消えてから出る', L.札 && L.あいさつ && L.札[0] >= L.あいさつ[1], JSON.stringify(L));
}
function GAMES_CPU(g, s) { const all = []; for (let m = 0; m < 5; m++) if (g.apply(s, m)) all.push(m); return all.at(-1); }
{
  const g = D.GAMES.tictactoe; const foe = (s) => { const a = free(g, s).filter((i) => !g.result(g.apply(s, i))); return a.at(-1) ?? free(g, s)[0]; }; const mine = (_, s) => line(g, s, me()) ?? free(g, s)[0];
  S.cpus = 1; let t0 = await win('tictactoe', mine, foe); let L = t0 === null ? {} : await span(t0);
  ok('マルバツ: 決め手のスローで遅れたあいさつにも、図鑑の札が重ならない', L.札 && L.あいさつ && L.あいさつ[0] > 2000 && L.札[0] >= L.あいさつ[1], JSON.stringify(L));
  const r0 = g.render; g.render = function (root, ...a) { const v = r0.call(this, root, ...a); for (const e of root.querySelectorAll('[data-last]')) delete e.dataset.last; return v; }; // スローの無い決着
  t0 = await win('tictactoe', mine, foe); L = t0 === null ? {} : await span(t0); g.render = r0;
  ok('判子が遅れない決着では、図鑑の札は今までどおり 4.2秒で出る', L.札 && L.あいさつ && Math.abs(L.札[0] - 4200) <= 60 && L.札[0] >= L.あいさつ[1], JSON.stringify(L));
}
const errs = stat.errs.map((e) => e.message + ' @ ' + (e.stack?.split('\n')[1] ?? '').slice(-90));
ok('途中で例外が出ない', !errs.length, [...new Set(errs)].slice(0, 4).join(' ／ '));
console.log(bad ? `review1226-f6-logic NG ${bad}` : 'review1226-f6-logic OK');
process.exit(bad ? 1 : 0);
