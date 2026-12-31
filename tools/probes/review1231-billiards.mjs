// 2026-12-31 の見直しの直し（ビリヤードと、同じ形だった輪投げ）を、人2人の部屋の本物の画面で見る確かめ（probe-kit.mjs の形）。計算と仮の画面で見られる分は review1231-billiards-logic.mjs。
//   node tools/run-checks.mjs tools/probes/review1231-billiards.mjs [名前 …]
//   bl-hide    打ったあと裏へ回る・読み込み直す（ゲストと、部屋を作った人）と、その1打が1回だけ残り、そのあとも同じ局面で続けられる。置いた手玉は裏から戻っても残る（1分半ほど）
//   bl-eight   15個: 札の玉が幅320でも画面の中・長い名前の「○○の番 ・ ねらうのは」が台の幅に収まる・8番を反則と一緒に落としたときの文（40秒ほど）
//   wn-hide    輪投げ: 投げたあと裏へ回る・読み込み直しても、その1本が1回だけ残り、そのあとも投げられる（1分ほど）
//   bl-full9   9個の1局を、本物のマウスで決着まで打つ（2打目はわざと反則）。1打ごとに両方の画面の玉の動き・落ちた音・札・一言・番の帯を見て、決着の流し直しと「もう一回」まで（2分ほど）
//   bl-full15  同じことを 15個・PC の大きさで（3分ほど）
// 打ち方は、ゲームの計算（simulate・apply）で「どう引けば落ちるか」を先に探して決める（引く長さは画面の整数 px）。
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';
import G, { simulate, framesOf, targetsOf, canPlace, trayOf, POCKETS, BR } from '../../app/js/games/billiards.js';
import Wn from '../../app/js/games/wanage.js';

export const checks = {
  'bl-hide': { game: 'billiards', max: 240 },
  'bl-eight': { game: 'billiards', args: ['--rule', 'balls=15', '--guests', '0'], max: 150 },
  'wn-hide': { game: 'wanage', args: ['--rule', 'rounds=8'], max: 180 },
  'bl-full9': { game: 'billiards', max: 400 },
  'bl-full15': { game: 'billiards', args: ['--rule', 'balls=15', '--size', '1280x720'], max: 600 },
};
const U = 10000;
const rollMs = (s) => (s.last ? (framesOf(s.last).length * 1000) / 30 : 0);

/* ---------- 画面の側の仕掛け ---------- */
// 1コマごとに、描いた玉（手玉・ほかの玉）・暗くしたか・台の字・一言・札・番の帯・下のポケットの所を __tl に書き留め、鳴った音の長さを __snd に書き留める。__hide(on) で裏へ回す（描き替えも止まる）
const spy = (p) => q(p, () => {
  window.__tl = []; window.__snd = []; let cur = null;
  const P = CanvasRenderingContext2D.prototype, { arc, fill, fillRect, fillText } = P;
  const done = () => {
    if (!cur) return;
    const d = document.getElementById('dock'), c = document.querySelector('.bl canvas')?.getBoundingClientRect();
    Object.assign(cur, { shots: window.__s?.shots, info: document.querySelector('.bl-info')?.textContent ?? '', chips: [...document.querySelectorAll('.bl .cc-opp')].map((e) => (e.classList.contains('turn') ? '*' : '') + (e.querySelector('.bl-tray') ? e.querySelectorAll('.bl-tray .on').length : parseInt(e.querySelector('.pt-score')?.textContent, 10))).join(), band: !!document.querySelector('.turn-fx'),
      low: c ? Math.round(c.top + 1.876 * c.width) : 0, floor: d && !d.hidden && getComputedStyle(d).visibility !== 'hidden' ? Math.round(d.getBoundingClientRect().top) : innerHeight });
    window.__tl.push(cur); if (window.__tl.length > 3000) window.__tl.shift();
  };
  P.fillRect = function (x, y, w, h) {
    if (x === 0 && y === 0 && this.fillStyle === '#6b3f1f') { done(); cur = { t: performance.now(), cue: null, bs: [], dark: false, k: w, txt: [] }; }
    else if (x === 0 && y === 0 && cur && /rgba\(0, 0, 0, 0\.45/.test(this.fillStyle)) cur.dark = true;
    return fillRect.apply(this, arguments);
  };
  P.arc = function (x, y, r) { this.__a = [x, y, r]; return arc.apply(this, arguments); };
  P.fill = function () {
    const a = this.__a, k = cur?.k;
    if (a && k && Math.abs(a[2] / k - 0.024) < 0.0008) { const at = [a[0] / k, a[1] / k].map((v) => Math.round(v * 1e4) / 1e4); if (this.fillStyle === '#ffffff') cur.cue = at; else cur.bs.push(at); }
    return fill.apply(this, arguments);
  };
  P.fillText = function (t, x) { if (cur && String(t).length > 2) { const w = this.measureText(t).width; cur.txt.push([String(t), Math.round(x - w / 2), Math.round(cur.k - x - w / 2)]); } return fillText.apply(this, arguments); };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function () { window.__snd.push([performance.now(), this.buffer?.duration ?? 0]); return start.apply(this, arguments); };
  const raf = window.requestAnimationFrame.bind(window); let wait = null;
  window.requestAnimationFrame = (cb) => (wait ? (wait.push(cb), 0) : raf(cb));
  window.__hide = (on) => {
    const l = wait; wait = on ? l ?? [] : null; if (!on) l?.forEach((cb) => raf(cb));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
    document.dispatchEvent(new Event('visibilitychange'));
  };
});
const st = (p) => q(p, () => { const c = document.querySelector('#board canvas')?.getBoundingClientRect(); return { s: window.__s, can: !!window.__o?.canMove, me: window.__o?.me, X: c?.left, Y: c?.top, w: c?.width, h: c?.height, vw: innerWidth, vh: innerHeight }; });
const cueNow = (p) => q(p, () => window.__tl.at(-1)?.cue ?? null);
const near = (a, b, d) => !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) <= d;
const drag = async (p, a, b, steps = 8, wait = 14) => { await p.mouse.move(...a); await p.mouse.down(); for (let i = 1; i <= steps; i++) { await p.mouse.move(a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps); await p.waitForTimeout(wait); } await p.mouse.up(); };
async function open(ctx, id) {
  for (const p of ctx.pages) { await grabState(p, id); await armStamp(p); await spy(p); }
  await startGame(ctx); await ctx.sleep(3500);
  ctx.seat = []; for (const p of ctx.pages) ctx.seat[(await st(p)).me] = p; // 席の番号 → 画面
}

/* ---------- どう引けばよいかを探す ---------- */
// 手玉を cue（送る整数）に置いて v（px）だけ引いたときの手。ゲームの hook → shoot と同じ式
const shotOf = (s, cue, [dx, dy], w) => {
  const l = Math.sqrt((dx / w) ** 2 + (dy / w) ** 2), sp = 0.15 + (4.2 - 0.15) * Math.min(1, l / 0.32), vx = Math.round((dx / w / l) * sp * U), vy = Math.round((dy / w / l) * sp * U);
  const r = simulate(s.balls.filter(([id]) => id).map(([id, x, y]) => ({ id, x: x / U, y: y / U })).concat([{ id: 0, x: cue[0] / U, y: cue[1] / U }]), vx / U, vy / U);
  const m = { t: 'shot', n: s.shots, p: s.turn, cx: cue[0], cy: cue[1], vx, vy, b: r.balls.map((b) => [b.id, Math.round(b.x * U), Math.round(b.y * U)]), pot: r.pot, first: r.first, d: r.d };
  return { m, v: [dx, dy], cue, next: G.apply(s, m) };
};
const unit = (x, y) => { const l = Math.hypot(x, y); return [x / l, y / l]; };
// kind: 'hit' ふつうに当てる（決着させない）・'foul' どこにも当てない（反則）・'pot' 落とす（決着できればする）。返す put は手玉を先に動かす px の所
function think({ s, X, Y, w }, kind) {
  const spots = new Map(), at = (x, y) => { const px = [Math.round(X + x * w), Math.round(Y + y * w)], c = [Math.round(((px[0] - X) / w) * U), Math.round(((px[1] - Y) / w) * U)]; if (canPlace(s, c[0] / U, c[1] / U)) spots.set(c.join(), { c, px }); };
  const own = s.balls.find(([id]) => id === 0), here = own ? { c: own.slice(1), px: null } : null;
  const lens = [0.1, 0.13, 0.17, 0.21, 0.26, 0.33, 0.42].map((l) => l * w), tries = [];
  const add = (p, ux, uy) => { for (const l of lens) for (const ox of [-1, 0, 1]) for (const oy of [-1, 0, 1]) tries.push([p, [Math.round(ux * l) + ox, Math.round(uy * l) + oy]]); };
  if (kind !== 'pot') {
    if (s.hand) at(...(kind === 'hit' && s.shots === 0 ? [0.44, 1.52] : [0.3, 1.6]));
    const p = [...spots.values()][0] ?? here;
    if (kind === 'hit') { const t = s.balls.find(([id]) => id === targetsOf(s, s.turn)[0]); add(p, ...unit(t[1] - p.c[0], t[2] - p.c[1])); }
    else for (let a = 0; a < 24; a++) tries.push([p, [Math.round(Math.cos((a * Math.PI) / 12) * 0.05 * w), Math.round(Math.sin((a * Math.PI) / 12) * 0.05 * w)]]);
    const pick = () => tries.map(([q, v]) => shotOf(s, q.c, v, w)).filter((x) => x.next && x.next.winner === null && !x.m.pot.includes(0) && (kind === 'hit' ? x.m.d > 60 : x.m.first === null)).sort((a, b) => !!a.next.last.foul - !!b.next.last.foul || a.m.pot.length - b.m.pot.length || a.m.d - b.m.d)[0];
    let best = pick();
    if (!best && kind === 'hit') { for (let a = 0; a < 36; a++) for (const l of lens.slice(2, 5)) tries.push([p, [Math.round(Math.cos((a * Math.PI) / 18) * l), Math.round(Math.sin((a * Math.PI) / 18) * l)]]); best = pick(); } // 手前の玉が邪魔な並びでは、反則でもよいので 2秒より長く転がる打ち方をさがす
    return best && { ...best, put: p.px };
  }
  // 落とす: 番の人がねらってよい玉とポケットの組を、やさしい順に試す
  const pairs = [];
  for (const id of targetsOf(s, s.turn)) for (const [kx, ky] of POCKETS) {
    const t = s.balls.find(([i]) => i === id).slice(1).map((v) => v / U), [ux, uy] = unit(kx - t[0], ky - t[1]), g = [t[0] - ux * 2 * BR, t[1] - uy * 2 * BR], far = Math.hypot(kx - t[0], ky - t[1]);
    if (s.hand) for (const d of [0.12, 0.2, 0.3]) { spots.clear(); at(g[0] - ux * d, g[1] - uy * d); const p = [...spots.values()][0]; if (p) pairs.push([far + d, p, g]); } else {
      const c = here.c.map((v) => v / U), [ax, ay] = unit(g[0] - c[0], g[1] - c[1]), cut = ax * ux + ay * uy; if (cut > 0.2) pairs.push([far + Math.hypot(g[0] - c[0], g[1] - c[1]) + 1.5 * (1 - cut), here, g]);
    }
  }
  let best = null, tried = 0; const worth = (x) => (x.next?.winner === s.turn ? 1e6 : x.next?.winner === null && x.next.turn === s.turn && x.m.pot.length ? x.m.pot.length * 60 : -1e6) - x.m.d;
  const look = (list) => { for (const [p, v] of list) { const x = shotOf(s, p.c, v, w); if (worth(x) > -1e5 && (!best || worth(x) > worth(best))) best = { ...x, put: p.px }; } };
  for (const [, p, g] of pairs.sort((a, b) => a[0] - b[0])) { tries.length = 0; add(p, ...unit(g[0] - p.c[0] / U, g[1] - p.c[1] / U)); look(tries); if (best && (tried += 1) >= 3) break; }
  if (!best && here) for (let a = 0; a < 720 && !best; a++) look(lens.slice(3).map((l) => [here, [Math.round(Math.cos((a * Math.PI) / 360) * l), Math.round(Math.sin((a * Math.PI) / 360) * l)]]));
  return best;
}
// 番の人の画面で、本物のマウスで打つ。返すのは、打つ直前の様子と、送られるはずの手
async function strike(ctx, kind, { other } = {}) {
  const base = await st(other ?? ctx.pages[0]), who = ctx.seat[base.s.turn], v = { ...(await st(who)), s: base.s };
  const plan = think(v, kind) ?? think(v, kind === 'pot' ? 'hit' : kind);
  if (!plan) throw new Error(`打ち方が見つからない: ${kind} ${JSON.stringify(v.s)}`);
  if (plan.put) { const c = await cueNow(who); await drag(who, [Math.round(v.X + c[0] * v.w), Math.round(v.Y + c[1] * v.w)], plan.put); await ctx.sleep(900); } // 置いた所が、ねらいの知らせで相手にも届くのを待つ
  for (const p of ctx.pages) await q(p, () => { window.__t0 = performance.now(); });
  const cue = plan.cue.map((x) => x / U); let from = null;
  for (let y = 0.2; y < 1.75 && !from; y += 0.15) for (const x of [0.5, 0.25, 0.75]) { const a = [Math.round(v.X + x * v.w), Math.round(v.Y + y * v.w)], b = [a[0] - plan.v[0], a[1] - plan.v[1]]; if (!near([x, y], cue, 0.12) && [a, b].every(([i, j]) => i > 4 && i < v.vw - 4 && j > 4 && j < v.vh - 4)) { from = [a, b]; break; } }
  await drag(who, ...from);
  return { ...plan, who, before: v.s, cueAt: cue };
}
const settled = async (ctx, n, ms = 14000) => { for (const p of ctx.pages) await waitFor(p, (n) => window.__s?.shots >= n, n, ms); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 読み込み直しでは、閉じる瞬間の送りが間に合わないことがある（そのときは、戻った画面が保存してあった手の一覧から届ける）ので、すぐ届いたかは問わない
const once = (how, unit) => (how === '読み込み直し' ? `1${unit}だけ残る` : `その瞬間に相手へ届き、1${unit}だけ数える`);

const T = {
  async 'bl-hide'(ctx) {
    const { host, guests: [g], ok, sleep, shot } = ctx;
    await open(ctx, 'billiards');
    const other = (p) => (p === host ? g : host);
    const turnTo = async (p) => { for (let i = 0; i < 4 && ctx.seat[(await st(other(p))).s.turn] !== p; i++) { const n = (await st(other(p))).s.shots, x = await strike(ctx, 'foul', { other: other(p) }); await settled(ctx, n + 1); await sleep(rollMs((await st(other(x.who))).s) + 600); } };
    // 5) ゲストが手玉を置いて 4秒 裏へ
    await turnTo(g); const v = await st(g), c = await cueNow(g);
    await drag(g, [v.X + c[0] * v.w, v.Y + c[1] * v.w].map(Math.round), [v.X + 0.32 * v.w, v.Y + 1.52 * v.w].map(Math.round)); await sleep(500); const put = await cueNow(g);
    await q(g, () => window.__hide(true)); await sleep(4000); await q(g, () => window.__hide(false)); await sleep(150); const mid = await cueNow(g), late = !(await st(g)).can;
    await waitFor(g, () => window.__o.canMove, null, 14000); await sleep(300);
    ok('手玉: 置いて4秒 裏へ回っても、置いた所に残る', near(put, [0.32, 1.52], 0.01) && same(put, mid) && same(put, await cueNow(g)), [put, mid, await cueNow(g)]);
    // 1) 打って 0.7秒後（2秒より長く転がる打ち方なので、まだ転がっている）に、裏へ3.6秒・すぐ戻る・読み込み直す
    const say = [];
    for (const [who, name] of [[g, 'ゲスト'], [host, '部屋を作った人']]) for (const how of ['裏へ', 'すぐ戻る', '読み込み直し']) {
      await turnTo(who); const o = other(who), n = (await st(o)).s.shots, x = await strike(ctx, 'hit', { other: o }); await sleep(700); const early = (await st(o)).s.shots;
      if (how === '読み込み直し') await who.reload(); else await q(who, () => window.__hide(true));
      const quick = await waitFor(o, (n) => window.__s.shots === n, n + 1, 1500);
      if (how === '読み込み直し') { await who.waitForSelector('#board canvas', { timeout: 15000 }); await grabState(who, 'billiards'); await spy(who); await sleep(1500); } else { await sleep(how === '裏へ' ? 3600 : 400); if (how === 'すぐ戻る' && who === g) await shot(g, 'hide-in'); await q(who, () => window.__hide(false)); }
      await sleep(Math.max(2500, rollMs(x.next) + 600));
      const at = (await st(o)).s; await turnTo(at.turn === who ? o : who); const a = await Promise.all(ctx.pages.map((p) => st(p))); // そのあと番を回して、両方の画面が同じ局面で続くか
      ok(`打ったあと ${how}（${name}）: ${once(how, '打')}`, early === n && (quick || how === '読み込み直し') && at.shots === n + 1 && same(at.balls, x.next.balls), { early, quick, n, 後: at.shots });
      ok(`打ったあと ${how}（${name}）: そのあとも両方の画面が同じ局面で続く`, a[0].s?.shots > n && same(a[0].s, a[1].s), a.map((y) => [y.s?.shots, y.s?.turn])); say.push([name, how, quick ? 'すぐ届いた' : 'あとで届いた', n, at.shots, a[0].s?.shots]);
    }
    await shot(g, 'hide-end');
    return { 戻った直後に打てなかったか: late, say };
  },

  async 'bl-eight'(ctx) {
    const { sleep, ok, shot, host, join } = ctx; const g = await join('ながいなまえのひとだ'); ctx.pages.push(g); await sleep(2000);
    await open(ctx, 'billiards');
    const s0 = (await st(host)).s, turnPage = async () => ctx.seat[(await st(host)).s.turn];
    // 局面を作る手（玉を動かさずに落としたことにする。apply が通る形）
    const go = async (gone, first) => { const p = await turnPage(); await q(p, ([s0, gone, first]) => { const s = window.__s, c = s.balls.find(([id]) => id === 0); window.__o.onMove({ t: 'shot', n: s.shots, cx: c ? c[1] : 5000, cy: c ? c[2] : 16000, vx: 0, vy: 0, b: s0.filter(([id]) => (!id || s.balls.some(([i]) => i === id)) && !gone.includes(id)), pot: gone, first, d: 0 }); }, [s0.balls, gone, first]); await sleep(1500); };
    await go([], 1); if (await turnPage() !== g) await go([], 1);
    await go([9], 9); // 長い名前の人が 9〜15番の組になり、続けて打つ番
    for (const [w, h] of [[320, 568], [375, 667], [390, 844], [1280, 720]]) {
      await host.setViewportSize({ width: w, height: h }); await sleep(900);
      const m = await q(host, () => ({ txt: window.__tl.at(-1).txt.filter(([t]) => t.includes('ねらうのは')), k: window.__tl.at(-1).k, tray: [...document.querySelectorAll('.bl .cc-opp')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, e.querySelector('.bl-tray').lastChild.getBoundingClientRect().right, e.querySelectorAll('.bl-tray span').length].map(Math.round); }), wide: document.documentElement.scrollWidth }));
      console.log(`  幅 ${w}: ${JSON.stringify(m)}`); await shot(host, `eight-${w}`);
      ok(`幅 ${w}: 「○○の番 ・ ねらうのは」が台の幅に収まる`, m.txt.length === 1 && m.txt[0][1] >= 0 && m.txt[0][2] >= 0, m.txt);
      ok(`幅 ${w}: 札の玉が全部、札と画面の中`, m.tray.length === 2 && m.tray.every(([l, r, t]) => l >= 0 && r <= w && t <= r) && m.wide <= w, m);
    }
    await host.setViewportSize({ width: 390, height: 844 }); await sleep(500);
    await go([10, 11, 12, 13, 14, 15], 10); await go([8, 0], 8);
    ok('判子が両方に出る', (await waitStamp([host, g])).every(Boolean)); await sleep(500);
    const t = await Promise.all([host, g].map((p) => q(p, () => document.querySelector('#status .status-main')?.textContent)));
    ok('8番を反則と一緒に落とした負けは、反則と書く', /^あなたの勝ち/.test(t[0]) && /（あなたが反則で8番を落とした）/.test(t[1]), t); await shot(g, 'eight-end');
    return t;
  },

  async 'wn-hide'(ctx) {
    const { sleep, ok, host, guests: [g], shot } = ctx;
    await open(ctx, 'wanage');
    // 投げる速さは離す直前 0.1秒の動きで決まるので、指は画面の中で動かす（外からマウスを動かすと、PC が混んでいるとき間が空いて、投げたことにならない）。それでも間が空いたら、離さずにやり直す
    const toss = (p) => q(p, async () => {
      const c = document.querySelector('#board canvas'), r = c.getBoundingClientRect(), at = (t, k) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: r.left + r.width / 2, clientY: r.top + r.width * (1.42 - k * 0.045) }));
      for (let i = 0; i < 9; i++) { at('pointerdown', 0); let t = 0; for (let k = 1; k <= 6; k++) { t = performance.now(); await new Promise((f) => setTimeout(f, 12)); at('pointermove', k); } if (performance.now() - t < 80) { at('pointerup', 6); return; } at('pointercancel', 6); }
    });
    const k = async (p) => (await st(p)).s?.k ?? -1, other = (p) => (p === host ? g : host), turn = async (p) => ctx.seat[Wn.turn((await st(p)).s)], say = [];
    for (const [who, name] of [[g, 'ゲスト'], [host, '部屋を作った人']]) for (const how of ['裏へ', '読み込み直し']) {
      const o = other(who); for (let i = 0; i < 3 && await turn(o) !== who; i++) { const n = await k(o); await toss(await turn(o)); await waitFor(o, (n) => window.__s.k > n, n, 6000); await sleep(2600); }
      const n = await k(o); await toss(who); await sleep(200); const early = await k(o);
      if (how === '裏へ') await q(who, () => window.__hide(true)); else await who.reload();
      const quick = await waitFor(o, (n) => window.__s.k === n, n + 1, 1500);
      if (how === '裏へ') { await sleep(3600); await q(who, () => window.__hide(false)); } else { await who.waitForSelector('#board canvas', { timeout: 15000 }); await grabState(who, 'wanage'); await spy(who); }
      await sleep(3000); const after = await k(o); await toss(await turn(o)); await sleep(3600); const a = await Promise.all(ctx.pages.map((p) => st(p)));
      ok(`投げたあと ${how}（${name}）: ${once(how, '本')}`, early === n && (quick || how === '読み込み直し') && after === n + 1, { early, quick, n, after });
      ok(`投げたあと ${how}（${name}）: そのあとも投げられて、両方の画面が同じ`, a[0].s?.k === n + 2 && same(a[0].s, a[1].s), a.map((x) => x.s?.k)); say.push([name, how, quick ? 'すぐ届いた' : 'あとで届いた', n, after, a[0].s?.k]);
    }
    await shot(g, 'wn-end');
    return say;
  },

  'bl-full9': (ctx) => full(ctx),
  'bl-full15': (ctx) => full(ctx),
};

/* ---------- 1局を最後まで ---------- */
async function full(ctx) {
  const { host, pages, ok, sleep, shot, timeLeft, overTime } = ctx;
  await open(ctx, 'billiards');
  const bad = { 同じ局面: [], 手玉が消える: [], 玉が飛ぶ: [], 道: [], 音: [], 先に読める: [], 止まったあと: [], 帯: [] }, seen = { 打数: 0, 反則: 0, 落とした: 0, 帯: 0, 置いた: 0 };
  let s = (await st(host)).s;
  while (s.winner === null && timeLeft() > 0) {
    const kind = s.shots === 0 ? 'hit' : s.shots === 1 ? 'foul' : 'pot';
    const x = await strike(ctx, kind), S = x.who, W = pages.find((p) => p !== S), n = s.shots;
    if (x.put) seen.置いた += 1;
    await settled(ctx, n + 1); const [a, b] = [await st(S), await st(W)]; seen.打数 += 1;
    if (!same(a.s, b.s) || !same(a.s?.balls, x.next.balls)) bad.同じ局面.push([n, a.s?.shots, b.s?.shots]);
    const roll = rollMs(b.s), over = b.s.winner !== null; await sleep(over ? 1000 : roll + 900);
    if (n === 1) await shot(W, 'foul-watch');
    const [ts, tw] = await Promise.all([S, W].map((p) => q(p, () => ({ tl: window.__tl.filter((f) => f.t >= window.__t0 - 40), snd: window.__snd.filter(([t]) => t >= window.__t0), t0: window.__t0 }))));
    s = b.s; if (s.last.foul) seen.反則 += 1; seen.落とした += s.last.pot.length;
    if (over) break;
    const at = tw.tl.findIndex((f) => f.shots === n + 1), t1 = tw.tl[at].t, end = t1 + roll;
    // 見ている人: 届くまで手玉が置いた所にある
    const lost = tw.tl.slice(0, at).filter((f) => !near(f.cue, x.cueAt, 0.003)); if (lost.length) bad.手玉が消える.push([n, x.cueAt, lost[0].cue, Math.round(lost[0].t - tw.t0)]);
    // 両方: 玉が急に別の所へ飛ばない（前のコマの玉から、1コマで動ける長さより遠い所に出ない。再生は 1/30 秒ごとのコマなので、その分も足す）
    for (const [k, tl] of [['打', ts.tl], ['見', tw.tl]]) for (let i = 1; i < tl.length; i++) { const p = [...tl[i - 1].bs, tl[i - 1].cue].filter(Boolean), dt = tl[i].t - tl[i - 1].t; if ([...tl[i].bs, tl[i].cue].filter(Boolean).some((c) => !p.some((d) => near(c, d, 0.012 + (4.4 * (dt + 34)) / 1000)))) { bad.玉が飛ぶ.push([n, k, Math.round(tl[i].t - (k === '見' ? t1 : ts.t0)), Math.round(dt)]); break; } }
    // 見ている人の画面で転がりが止まる所が、送られた所と同じ（違うと、止まった瞬間に玉が飛ぶ）
    const rest = new Map(s.balls.map(([id, px, py]) => [id, [px / U, py / U]])), slip = framesOf(s.last).at(-1).filter(([id, px, py]) => !near([px, py], rest.get(id), 0.0005)); if (slip.length) bad.玉が飛ぶ.push([n, '止まる所', slip]);
    // 見ている人の手玉が、打った人の画面で通った道の上を行く
    const road = ts.tl.map((f) => f.cue).filter(Boolean), off = (c) => Math.min(...road.slice(1).map((e, i) => { const [ax, ay] = road[i], dx = e[0] - ax, dy = e[1] - ay, l = dx * dx + dy * dy, u = l ? Math.max(0, Math.min(1, ((c[0] - ax) * dx + (c[1] - ay) * dy) / l)) : 0; return Math.hypot(c[0] - ax - u * dx, c[1] - ay - u * dy); }));
    const far = Math.max(0, ...tw.tl.slice(at).map((f) => f.cue).filter(Boolean).map(off)); if (far > 0.05) bad.道.push([n, Number(far.toFixed(3))]);
    // 両方: 落ちた音は、玉が消えたコマで1回ずつ
    for (const [k, r] of [['打', ts], ['見', tw]]) { const num = (f) => f.bs.length + (f.cue ? 1 : 0), i0 = k === '見' ? at : 1, gone = []; for (let i = Math.max(1, i0); i < r.tl.length; i++) if (num(r.tl[i]) < num(r.tl[i - 1])) gone.push(r.tl[i].t); const drop = r.snd.filter(([, d]) => Math.abs(d - 0.18) < 0.002).map(([t]) => t); if (drop.length !== gone.length || drop.some((t, i) => Math.abs(t - gone[i]) > 120)) bad.音.push([n, k, gone.map((t) => Math.round(t - r.t0)), drop.map((t) => Math.round(t - r.t0))]); }
    // 見ている人: 転がっている間は、一言・札・台の字・番の帯が打つ前のまま。止まったら出る
    const mid = tw.tl.filter((f) => f.t > t1 + 40 && f.t < end - 60), was = tw.tl[Math.max(0, at - 1)], last = tw.tl.at(-1), head = (f) => f.txt.find(([t]) => t.includes('ねらうのは'))?.[0];
    const leak = mid.find((f) => f.info || f.band || f.chips !== was.chips || head(f) !== head(was)); if (leak) bad.先に読める.push([n, Math.round(leak.t - t1), Math.round(roll), leak.info, leak.band, was.chips, leak.chips, head(was), head(leak)]);
    if ((s.last.foul || s.last.pot.length) && !last.info || last.chips !== chipsOf(s)) bad.止まったあと.push([n, last.info, last.chips, chipsOf(s)]);
    if (ctx.seat[s.turn] === W) { const f = tw.tl.find((y) => y.t > t1 && y.band); if (f) seen.帯 += 1; if (!f || f.t < end - 60) bad.帯.push([n, f && Math.round(f.t - end)]); }
  }
  if (s.winner === null) { overTime('決着まで'); return { seen, bad }; }
  // 決着: 両方の画面で流し直しが出て、その間 下のポケットが見える
  await sleep(rollMs(s) + 800); await Promise.all(pages.map((p, i) => shot(p, `end-rep-${i}`)));
  ok('決着の判子が両方に出る', (await waitStamp(pages, 20000)).every(Boolean)); await sleep(700);
  const reps = await Promise.all(pages.map((p) => q(p, () => { const l = window.__tl.filter((f) => f.t >= window.__t0 && f.dark), t = l[0]?.t; return { n: l.length, ms: l.length ? Math.round(l.at(-1).t - t) : 0, hid: l.filter((f) => f.t > t + 400 && (f.low > innerHeight || f.low > f.floor)).length, low: l.at(-1)?.low, h: innerHeight, stamp: Math.round(window.__stampAt - (l.at(-1)?.t ?? 0)) }; })));
  await shot(host, 'end-stamp');
  ok('1打ごとに、両方の画面が同じ局面になる', !bad.同じ局面.length, bad.同じ局面);
  ok('見ている人の画面で、打った球が届くまで手玉が消えない', !bad.手玉が消える.length, bad.手玉が消える);
  ok('どちらの画面でも、玉が急に別の所へ飛ばない', !bad.玉が飛ぶ.length, bad.玉が飛ぶ);
  ok('見ている人の手玉が、打った人の画面と同じ道を通る', !bad.道.length, bad.道);
  ok('どちらの画面でも、落ちた音は玉が消えたときに1回ずつ', !bad.音.length, bad.音);
  ok('転がっている間は、一言・札・台の字・番の帯で結果が先に読めない', !bad.先に読める.length, bad.先に読める);
  ok('止まったら、一言と札が今の局面になる', !bad.止まったあと.length, bad.止まったあと);
  ok('番の帯は、玉が止まってから出る', !bad.帯.length, bad.帯);
  ok('反則・手玉を置く・落とす・番の帯を、どれも1回は通った', seen.反則 && seen.置いた > 1 && seen.落とした && seen.帯, seen);
  ok('決着の流し直しの間、下のポケットが画面の中にある（両方の画面）', reps.every((r) => r.n > 10 && r.ms > 500 && !r.hid), reps);
  ok('判子は流し直しが終わってから', reps.every((r) => r.stamp > -80), reps);
  ok('打った数と、数えられた打数が同じ', s.shots === seen.打数, [s.shots, seen.打数]);
  for (const p of pages) await p.click('#dock .again-ok');
  for (const p of pages) await waitFor(p, () => window.__s.shots === 0 && window.__s.winner === null, null, 9000);
  await sleep(3500); const z = await Promise.all(pages.map((p) => st(p)));
  ok('「もう一回」で、両方の画面で次の対局が始まる', z.every((v) => v.s.shots === 0 && v.s.winner === null) && same(z[0].s, z[1].s) && z.filter((v) => v.can).length === 1, z.map((v) => [v.s.shots, v.me, v.can]));
  return { seen, reps, 勝ち: s.winner };
}
// 札に出るはずの字（番の人に *。9個は落とした数、15個は札に残っている玉の数）
const chipsOf = (s) => s.got.map((v, p) => (s.turn === p ? '*' : '') + (s.rules.balls === 15 ? trayOf(s, p).filter(Boolean).length : v)).join();
export default kit(T);
