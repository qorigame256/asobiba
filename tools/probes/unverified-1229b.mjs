// docs/未確認のもの.md の「1つ目の節」に残っていた、2026-11-26〜12-02 の盤のゲームの動きを、人が2人いる部屋の両方の画面で確かめる台本（2026-12-29。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1229b.mjs [名前 …]（1本30秒前後）
//   sukumi-hit   … 三すくみの駒: 取る手の駒が滑って着くころに「ポン！」とぶつかり、そのあと取った相手の手に変わる。最後の1個を取る手（決め手のスロー）でも同じ
//   yaji-spin    … 矢印の盤: 回した矢印が右回りに 90° 回る（戻らない）。2回押して置くでは、1回目は輪だけで手にならない
//   shio-end     … 満ち潮の島（4人）: 最後の潮で外の輪から沈み、流される石は盤の外へ流れ、「+1」が石の数だけ持ち主の色で点の数字へ飛び、判子はそのあと
//   shio-tap     … 満ち潮の島: 2回押して置くで、引き潮・盛る・掘るの1回目は輪だけ（手にならない）
//   kata-peg     … 傾ける盤のくぎ石: 石がくぎ石の手前で止まり、ぶつかったくぎ石が揺れる（動かない）。滑る長さはマスの数で変わる
//   kata-four    … 傾ける盤の4人（8×8）: 端から端まで約0.75秒で滑る
//   kata-long    … 傾ける盤: 手数の上限で決まったときに、3つ並びを席の順に数え上げてから判子が出る
//   utsuri-cross … 色うつり四目: たて・よこを同時にそろえたとき、線は1本目の並びだけ（ななめに結ばない）で、7つとも光る
//   kaisen-sonar … 海戦ゲーム: 撃つと弾が1つ落ち、前に撃ったマスをまん中にしたソナーでは落ちない。「↺ さっきの手」でもう一度落ちる
//   kaisen-salvo … 海戦ゲームのサルボ: 弾が 0.14秒ずつずれて落ちる
//   shogi-nari   … 将棋: 滑り終わってから裏返り、成った字に変わる（滑っている間は元の字）
// 始めの局面は、全員の画面でゲームの init を包んで同じ物に差し替える（from）。手はその席の人の画面の o.onMove で打つ（play）。
// 壊す確認の計画は tools/break-plans/unverified-1229b.json。
import { kit, q, waitFor, startGame, grabState, armStamp } from '../probe-kit.mjs';

const g1 = ['--guests', '1'], r = (...x) => x.flatMap((v) => ['--rule', v]);
export const checks = {
  'sukumi-hit': { game: 'sukumi', args: g1, max: 90 },
  'yaji-spin': { game: 'yajirushi', args: g1, max: 90 },
  'shio-end': { game: 'shio', args: [...g1, ...r('players=4')], max: 90 },
  'shio-tap': { game: 'shio', args: [...g1, ...r('ebb=true')], max: 90 },
  'kata-peg': { game: 'katamuki', args: [...g1, ...r('pin=true')], max: 90 },
  'kata-four': { game: 'katamuki', args: [...g1, ...r('players=4')], max: 90 },
  'kata-long': { game: 'katamuki', args: g1, max: 90 },
  'utsuri-cross': { game: 'utsuri', args: g1, max: 90 },
  'kaisen-sonar': { game: 'kaisen', args: [...g1, ...r('sonar=on')], max: 120 },
  'kaisen-salvo': { game: 'kaisen', args: [...g1, ...r('salvo=on')], max: 120 },
  'shogi-nari': { game: 'shogi', args: g1, max: 90 },
};
export default kit({
  'sukumi-hit': sukumiHit, 'yaji-spin': yajiSpin, 'shio-end': shioEnd, 'shio-tap': shioTap, 'kata-peg': kataPeg, 'kata-four': kataFour, 'kata-long': kataLong,
  'utsuri-cross': utsuriCross, 'kaisen-sonar': kaisenSonar, 'kaisen-salvo': kaisenSalvo, 'shogi-nari': shogiNari,
});

/* ---------- 部品 ---------- */
const who = (i) => (i ? 'ゲスト' : 'ホスト');
const near = (a, b, d) => Math.abs(a - b) <= d;
// 始めの局面に patch の欄を上書きして始める（全員の画面で同じ物になる）
async function from(ctx, patch = null, before = null) {
  for (const p of ctx.pages) {
    await grabState(p, ctx.game);
    await armStamp(p);
    if (patch) await q(p, (patch) => { const G = window.__G, f = G.init; G.init = function () { return { ...f.apply(this, arguments), ...structuredClone(patch) }; }; }, patch);
  }
  if (before) await before();
  await startGame(ctx);
  for (const p of ctx.pages) ctx.ok('前提: 始まる', await waitFor(p, () => !!window.__o, null, 15000));
  await ctx.sleep(2600); // 席の紹介が済むまで
}
const moves = (p) => q(p, () => window.__s.ply ?? window.__s.count);
// 番の人の画面から1手打ち、両方の画面に届くまで待つ
async function play(ctx, m) {
  const n = await moves(ctx.pages[0]);
  for (const p of ctx.pages) if (await q(p, (m) => { const o = window.__o; if (!o.canMove || window.__s.turn !== o.me) return false; o.onMove(m); return true; }, m)) break;
  const got = await Promise.all(ctx.pages.map((p) => waitFor(p, (n) => (window.__s.ply ?? window.__s.count) > n, n, 6000)));
  if (!got.every(Boolean)) ctx.ok(`前提: 手が両方の画面に届く（${JSON.stringify(m)}）`, false, got);
}
// 描き替えごとに、選んだ物の様子を window.__r[名前] に書き留める。1件 = { t, k（同じマスの並びの番号）, x, y（box の左上から）, w, op, ang（回った角度）, sx, txt, c（class）, bg }
const record = (p, specs, box = '#board') => q(p, ([specs, box]) => {
  window.__r = Object.fromEntries(Object.keys(specs).map((k) => [k, []]));
  const id = (window.__rid = (window.__rid ?? 0) + 1);
  const f = () => {
    if (window.__rid !== id) return;
    const t = performance.now(), be = document.querySelector(box), B = be?.getBoundingClientRect(), Z = B ? B.width / be.offsetWidth || 1 : 1; // Z: 決め手のスローで盤が拡大されている割合（割り戻す）
    if (B) for (const [k, sel] of Object.entries(specs)) for (const e of document.querySelectorAll(sel)) {
      const R = e.getBoundingClientRect(), s = getComputedStyle(e), M = s.transform === 'none' ? null : new DOMMatrixReadOnly(s.transform), cell = e.closest('[class*="-cell"]') ?? e;
      window.__r[k].push({ t, k: [...cell.parentElement.children].indexOf(cell), fly: e.dataset.fly, x: (R.left + R.width / 2 - B.left) / Z, y: (R.top + R.height / 2 - B.top) / Z, w: R.width / Z, op: Number(s.opacity), ang: M ? Math.atan2(M.m12, M.m11) * 180 / Math.PI : 0, sx: M ? Math.hypot(M.m11, M.m12) : 1, sc: s.scale, txt: e.textContent, c: String(e.className.baseVal ?? e.className), bg: s.backgroundColor });
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}, [specs, box]);
const take = (p, k) => q(p, (k) => window.__r[k].splice(0), k);
const group = (L, key) => { const m = new Map(); for (const x of L) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; };
// 滑る動き: 始めの場所から終わりの場所まで戻らずに寄るか。at = 着いた時刻（終わりから 4px のうち）
function slide(P) {
  const e = P.at(-1), d = P.map((x) => Math.hypot(x.x - e.x, x.y - e.y)), D = d[0], at = P[d.findIndex((v) => v < 4)]?.t, t0 = (P.filter((_, i) => d[i] > D - 2).at(-1) ?? P[0]).t;
  return { D: Math.round(D), mid: d.filter((v) => v > 4 && v < D - 2).length, back: d.slice(1).filter((v, i) => v > d[i] + 3).length, t0, at, ms: Math.round(at - t0) };
}

export { who, near, from, play, record, take, group, slide }; // unverified-1229c.mjs も使う

/* ---------- 三すくみの駒 ---------- */
async function sukumiHit(ctx) {
  const { ok, sleep, shot, pages } = ctx, b = Array(36).fill(null);
  b[20] = 0; b[19] = 0; b[14] = 4; b[9] = 3; // 赤グー2つ・青チョキ・青グー
  await from(ctx, { board: b });
  const out = {};
  for (const [n, m, a, z] of [[1, 20 * 36 + 14, '✊', '✌️'], [2, 9 * 36 + 14, '✊', '✌️'], [3, 19 * 36 + 14, '✊', '✌️']]) {
    for (const p of pages) await record(p, { pc: `.sk-piece[data-fly="mv:${n}"]`, bang: '.sk-bang', ghost: '.sk-ghost' }, '.sk-grid');
    await play(ctx, m);
    await sleep(120); await shot(pages[1], `sukumi-${n}-mid`); await sleep(n === 3 ? 3200 : 1500);
    for (const [i, p] of pages.entries()) {
      const P = await take(p, 'pc'), B = (await take(p, 'bang')).filter((x) => x.op > 0.05), G = await take(p, 'ghost');
      const W = P.at(-1).w, v = slide(P), swap = P.find((x) => x.txt === z)?.t;
      const r = { ...v, bang: Math.round(B[0]?.t - v.at), swap: Math.round(swap - v.at), W: Math.round(W), ghost: G.length };
      ok(`1 ${n}手目 ${who(i)}: 駒が元のマスから滑ってくる`, v.D > W && v.mid >= 6 && !v.back, r);
      ok(`2 ${n}手目 ${who(i)}: 着くころに「ポン！」が出る（前後0.12秒）`, B[0]?.txt === 'ポン！' && near(r.bang, 0, 120), r);
      ok(`3 ${n}手目 ${who(i)}: 着くまでは前の手、ぶつかったあとに取った手へ変わる`, P[0].txt === a && r.swap > r.bang && r.swap < 500 && P.at(-1).txt === z, { ...r, first: P[0].txt });
      ok(`4 ${n}手目 ${who(i)}: 取られた駒の写しが割れて消える`, G.length > 10 && G.at(-1).op < 0.35 && !(await q(p, () => document.querySelector('.sk-ghost'))), { n: G.length, op: G.at(-1)?.op });
      if (n === 3) { const st = await q(p, () => window.__stampAt); ok(`5 ${who(i)}: 判子は、ぶつかって手が変わったあと`, st > swap, { st: Math.round(st - swap) }); }
      out[`${n}${who(i)}`] = r;
    }
  }
  return out;
}

/* ---------- 矢印の盤 ---------- */
async function yajiSpin(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await from(ctx);
  const out = {};
  for (const [n, c] of [[1, 24], [2, 30]]) {
    for (const p of pages) await record(p, { arr: `.yj-arr` }, '.yj-grid');
    await play(ctx, c);
    await sleep(800);
    for (const [i, p] of pages.entries()) {
      const me = await q(p, () => window.__o.me), P = (await take(p, 'arr')).filter((x) => x.k === (me === 1 ? 48 - c : c));
      const end = P.at(-1).ang, d = P.map((x) => ((end - x.ang) % 360 + 540) % 360 - 180), k = d.findIndex((v) => v > 30); // 終わりまであと何度か（右回りなら正）
      const T = P.slice(k).filter((_, j) => d[k + j] > 1 && d[k + j] < 89), ms = Math.round(T.at(-1)?.t - T[0]?.t);
      const D = d.slice(k), back = D.slice(1).filter((v, j) => v > D[j] + 2).length;
      ok(`1 ${n}手目 ${who(i)}: 矢印が右回りに 90° 回って止まる（約0.35秒）`, k >= 0 && near(d[k], 90, 25) && T.length >= 8 && !back && ms > 200 && ms < 480, { ms, n: T.length, back, d: D.slice(0, 5).map(Math.round) });
      out[`${n}${who(i)}`] = ms;
    }
  }
  // 2回押して置く: 画面の設定から切り替える
  const me = (await q(pages[0], () => window.__o.canMove)) ? pages[0] : pages[1];
  await tapSetting(ctx, me);
  await twoTaps(ctx, me, '.yj-grid > button:nth-child(20)', '3 矢印を回す');
  await shot(me, 'yaji-end');
  return out;
}
// 「⚙ 部屋のメニュー」の「👓 見やすさ」の小窓から「2回押して置く」を入れる
async function tapSetting(ctx, p) {
  await ctx.menu(p, '見やすさ');
  await p.click('.pv-twoTap ~ .view-seg button:has-text("使う")');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(500);
  await q(p, () => document.querySelector('.view-row') && document.body.click());
}
// 1回目は手にならず輪だけが付き、2回目で手になる
async function twoTaps(ctx, p, sel, name) {
  const { ok, sleep, shot } = ctx, n = await moves(p);
  ok(`${name}: 前提: 2回押して置くが入っている`, await q(p, () => JSON.parse(localStorage.getItem('bg-view') || '{}').twoTap === true));
  await p.click(sel);
  await sleep(700);
  const v = await q(p, (sel) => ({ ring: document.querySelectorAll('#board .tap-ghost-ring').length, fill: document.querySelectorAll('#board .tap-ghost').length, here: !!document.querySelector(sel)?.matches('.tap-ghost-ring') || !!document.querySelector(sel)?.querySelector('.tap-ghost-ring') }), sel);
  await shot(p, 'tap-' + name.split(' ')[0]);
  ok(`${name}: 1回目は手にならず、押した所に輪だけが付く`, (await moves(p)) === n && v.ring === 1 && v.fill === 0 && v.here, { v, n, now: await moves(p) });
  await p.click(sel);
  ok(`${name}: 2回目で手になる`, await waitFor(p, (n) => window.__s.ply > n, n, 4000));
  await sleep(1500);
}

/* ---------- 満ち潮の島 ---------- */
async function shioEnd(ctx) {
  const { ok, sleep, shot, pages } = ctx, h = Array(49).fill(9), stones = Array(49).fill(null);
  for (const [c, p] of [[9, 0], [11, 0], [23, 0], [16, 1], [18, 1], [30, 2], [32, 2], [25, 3]]) stones[c] = p; // 残る石 赤3・青2・緑2・紫1
  const wash = [[3, 0], [21, 1], [27, 2], [45, 3]];
  for (const [c, p] of wash) { stones[c] = p; h[c] = 6; } // 流される石（盤のふち）
  h[8] = 6; h[24] = 6; // 沈むだけのマス（外から2番目の輪・まん中）
  await from(ctx, { tide: 5, first: 0, turn: 0, h, stones, pts: [3, 3, 3, 3] }, () => q(ctx.host, () => { window.__G.cpu = (s) => 49 + 36 + s.turn; window.__G.cpuDelay = () => 100; }));
  for (const p of pages) await record(p, { plus: '.sio-plus', wash: '.sio-stone.wash', sink: '.sio-cell.sink' }, '.sio-grid');
  while (await q(pages[0], () => !window.__G.result(window.__s)) && ctx.timeLeft() > 9000) {
    for (const p of pages) await q(p, () => window.__o.canMove && window.__o.onMove(49 + 36 + window.__s.turn));
    await sleep(250);
  }
  await sleep(700); await shot(pages[1], 'shio-a'); await sleep(500); await shot(pages[1], 'shio-b'); await sleep(2600); await shot(pages[1], 'shio-end');
  const out = {};
  for (const [i, p] of pages.entries()) {
    const L = await take(p, 'plus'), W = await take(p, 'wash'), S = await take(p, 'sink');
    const v = await q(p, () => ({ at: window.__stampAt, st: window.__stamp, pts: [0, 1, 2, 3].map((q) => { const e = document.querySelector(`[data-roll="sio${q}"]`), r = e.getBoundingClientRect(), B = document.querySelector('.sio-grid').getBoundingClientRect(); return [r.left + r.width / 2 - B.left, r.top + r.height / 2 - B.top, e.textContent]; }) }));
    // 同時に何本も飛ぶので、色ごとに、同じこまの本数から「飛び始めた数」を数える
    const cols = [0, 1, 2, 3].map((q) => { const C = L.filter((x) => x.c.split(' ').includes(`p${q}`)), F = [...group(C, (x) => x.t).values()], last = C.filter((x) => x.t === C.at(-1)?.t); return { max: Math.max(0, ...F.map((x) => x.length)), end: C.at(-1)?.t, d: last.length ? Math.round(Math.min(...last.map((x) => Math.hypot(x.x - v.pts[q][0], x.y - v.pts[q][1])))) : null }; });
    ok(`1 ${who(i)}: 「+1」が、残った石の数だけ持ち主の色で飛ぶ（3・2・2・1）`, cols.map((x) => x.max).join() === '3,2,2,1', cols);
    ok(`2 ${who(i)}: 「+1」が持ち主の点の数字に着く`, cols.every((x) => x.d !== null && x.d < 30), cols);
    ok(`3 ${who(i)}: 点は 6・5・5・4 になる`, v.pts.map((x) => parseInt(x[2], 10)).join() === '6,5,5,4', v.pts);
    ok(`4 ${who(i)}: 判子は、最後の「+1」が着いたあと`, v.at > Math.max(...cols.map((x) => x.end)), { stamp: Math.round(v.at - Math.max(...cols.map((x) => x.end))), st: v.st });
    const away = wash.map(([c]) => { const P = W.filter((x) => x.k === c), mid = 3, y = Math.floor(c / 7) - mid, x = c % 7 - mid; return P.length ? Math.round((P.at(-1).x - P[0].x) * Math.sign(x) + (P.at(-1).y - P[0].y) * Math.sign(y)) : null; });
    ok(`5 ${who(i)}: 流される石4つが、盤の外の向きへ流れて消える`, away.every((d) => d > 8) && wash.every(([c]) => W.filter((x) => x.k === c).at(-1).op < 0.15), { away, op: wash.map(([c]) => W.filter((x) => x.k === c).at(-1)?.op) });
    const half = (c) => { const P = S.filter((x) => x.k === c), e = P.at(-1)?.bg; return P.find((x) => x.bg === e)?.t; }, T = [3, 8, 24].map(half);
    ok(`6 ${who(i)}: 沈むマスは、外の輪から順に水の色になる`, T[1] > T[0] + 50 && T[2] > T[1] + 100, T.map((t) => Math.round(t - T[0])));
    out[who(i)] = { cols, away, sink: T.map((t) => Math.round(t - T[0])) };
  }
  return out;
}
async function shioTap(ctx) {
  await from(ctx, { tide: 3, h: Array(49).fill(6) });
  const me = (await q(ctx.pages[0], () => window.__o.canMove)) ? ctx.pages[0] : ctx.pages[1], other = ctx.pages.find((p) => p !== me);
  for (const p of [me, other]) await tapSetting(ctx, p);
  // 押すたびに盤が描き直されるので、引き潮のボタンは並びの4番目で指す
  await twoTaps(ctx, me, '.sio-bar button:nth-child(4)', '1 引き潮');
  await other.click('.sio-bar button:nth-child(2)');
  await twoTaps(ctx, other, '.sio-grid > :nth-child(11)', '2 盛る');
  const next = (await q(me, () => window.__o.canMove)) ? me : other; // 周ごとに始める人が替わるので、番の人を見直す
  await next.click('.sio-bar button:nth-child(3)');
  await twoTaps(ctx, next, '.sio-grid > :nth-child(13)', '3 掘る');
  const s = await q(me, () => ({ low: window.__s.low, h: [window.__s.h[10], window.__s.h[12]] }));
  ctx.ok('4 潮が1段下がり、盛ったマスは7・掘ったマスは5', s.low === 1 && s.h.join() === '7,5', s);
  return s;
}

/* ---------- 傾ける盤 ---------- */
const kata = (k, L, extra = {}) => { const board = Array(k * k).fill(null), ids = Array(k * k).fill(null); L.forEach(([c, p], i) => { board[c] = p; ids[c] = 100 + i; }); return { board, ids, ...extra }; };
async function tilt(ctx, m, want, name) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  for (const p of pages) await record(p, { st: '.ktm-stone' }, '.ktm-frame'); // 盤（.ktm-grid）は傾いて見える動きで枠ごとゆがむので、外の枠から測る
  await play(ctx, m);
  await sleep(250); await shot(pages[1], `${name}-mid`); await sleep(1500);
  for (const [i, p] of pages.entries()) {
    const by = group(await take(p, 'st'), (x) => x.fly), v = {};
    for (const [id, dist] of Object.entries(want)) { v[id] = slide(by.get('kt:' + id)); v[id].want = 90 + 95 * dist; }
    ok(`1 ${who(i)}: 石が戻らずに滑り、長さは滑ったマスの数で決まる`, Object.values(v).every((x) => x.D > 20 && x.mid >= 5 && !x.back && near(x.ms, x.want, 90)), v);
    out[who(i)] = { v, by };
  }
  return out;
}
async function kataPeg(ctx) {
  // 左から右へ傾ける: 10 の石は2マス滑って 13 のくぎ石の手前（12）で止まり、20 の石は4マス滑って壁（24）まで
  await from(ctx, kata(5, [[13, 0], [10, 1], [20, 1]], { pin: [13, null] }));
  const r = await tilt(ctx, 1003, { 101: 2, 102: 4 }, 'kata-peg'), out = {};
  for (const [i, p] of ctx.pages.entries()) {
    const { v, by } = r[who(i)], P = by.get('kt:100'), W = P.filter((x) => Math.abs(x.ang) > 3), at = await q(p, () => window.__s.board.map((x, c) => (x === null ? -1 : c)).filter((c) => c >= 0).join());
    ctx.ok(`2 ${who(i)}: くぎ石の手前で止まる`, at === '12,13,24', at);
    ctx.ok(`3 ${who(i)}: ぶつかったくぎ石が、石の着いたころに左右へ揺れる`, W.some((x) => x.ang < -5) && W.some((x) => x.ang > 4) && near(W[0].t, v[101].at, 130), { n: W.length, late: Math.round(W[0]?.t - v[101].at), ang: W.map((x) => Math.round(x.ang)) });
    const far = Math.max(...P.map((x) => Math.hypot(x.x - P[0].x, x.y - P[0].y)));
    ctx.ok(`4 ${who(i)}: くぎ石は動かない`, far < 8, { far, w: P[0].w, rest: Math.hypot(P.at(-1).x - P[0].x, P.at(-1).y - P[0].y) }); // 盤が傾いて見える分（数px）は許す
    out[who(i)] = v;
  }
  return out;
}
async function kataFour(ctx) {
  await from(ctx, kata(8, [[0, 0], [8, 1], [17, 2], [28, 3]]), () => q(ctx.host, () => { window.__G.cpu = () => null; }));
  const s = await q(ctx.pages[0], () => ({ t: window.__s.turn, me: window.__o.me }));
  // 番の席が CPU なら、人の番まで空いたマスに置かせる
  for (let k = 0; k < 4 && !(await Promise.all(ctx.pages.map((p) => q(p, () => window.__o.canMove)))).some(Boolean); k++) { await q(ctx.host, () => { window.__G.cpu = (s) => 63 - s.ply; }); await ctx.sleep(1500); }
  await q(ctx.host, () => { window.__G.cpu = () => null; });
  const r = await tilt(ctx, 1003, { 100: 7, 101: 7, 102: 6, 103: 3 }, 'kata-four');
  return { s, ホスト: r['ホスト'].v, ゲスト: r['ゲスト'].v };
}
async function kataLong(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  // 赤の3つ並びが2つ・青が1つある盤で、50手目（上限）を打つ
  await from(ctx, kata(5, [[0, 0], [1, 0], [2, 0], [10, 0], [11, 0], [12, 0], [4, 1], [9, 1], [14, 1]], { ply: 49, turn: 1 }));
  for (const p of pages) await record(p, { n: '.ktm-cn span', ln: '.ktm-ov .cnt' }, '.ktm-grid');
  await play(ctx, 21);
  await sleep(1500); await shot(pages[1], 'kata-long-mid'); await sleep(3200); await shot(pages[1], 'kata-long-end');
  const out = {};
  for (const [i, p] of pages.entries()) {
    const N = await take(p, 'n'), F = [...group(N, (x) => x.t).values()].map((f) => [f[0].t, f.map((x) => x.txt).join('-')]), steps = F.filter((x, j) => !j || x[1] !== F[j - 1][1]);
    const want = await q(p, () => window.__s.won.scores), st = await q(p, () => window.__stampAt);
    ok(`1 ${who(i)}: 3つ並びの数が、赤から順に1つずつ数え上がる`, steps.map((x) => x[1]).join(' ') === '0-0 1-0 2-0 2-1' && want.join() === '2,1', { s: steps.map((x) => x[1]), want });
    ok(`2 ${who(i)}: 判子は、数え終わったあと`, st > steps.at(-1)[0], Math.round(st - steps.at(-1)[0]));
    ok(`3 ${who(i)}: 線が3本残る`, (await q(p, () => document.querySelectorAll('.ktm-ov .cnt').length)) === 3);
    out[who(i)] = steps.map((x) => [Math.round(x[0] - steps[0][0]), x[1]]);
  }
  return out;
}

/* ---------- 色うつり四目 ---------- */
async function utsuriCross(ctx) {
  const { ok, sleep, shot, pages } = ctx, b = Array(36).fill(null);
  for (const c of [12, 13, 14, 3, 9, 21]) b[c] = 0;
  b[16] = -1; b[33] = 1; b[35] = 1;
  await from(ctx, { board: b });
  await play(ctx, 16 * 36 + 15);
  await sleep(3500);
  const out = {};
  for (const [i, p] of pages.entries()) {
    await shot(p, 'utsuri-' + i);
    const v = await q(p, () => ({ win: [...document.querySelectorAll('.ut-cell')].map((e, k) => (e.querySelector('.ut-disc.win') ? k : -1)).filter((k) => k >= 0), line: [...document.querySelectorAll('.win-line')].map((e) => e.querySelector('path').getAttribute('d')), st: window.__stamp }));
    const n = (v.line[0] ?? '').match(/-?[\d.]+/g)?.map(Number) ?? [], [dx, dy] = [Math.abs(n[4] - n[0]), Math.abs(n[5] - n[1])];
    ok(`1 ${who(i)}: そろった7つのマスが全部光る`, v.win.join() === '3,9,12,13,14,15,21', v.win);
    ok(`2 ${who(i)}: 線は1本で、たてかよこにまっすぐ`, v.line.length === 1 && Math.min(dx, dy) < 2 && Math.max(dx, dy) > 100, { v, dx, dy });
    out[who(i)] = v.line;
  }
  return out;
}

/* ---------- 海戦ゲーム ---------- */
async function kaisenBegin(ctx) {
  await from(ctx);
  for (let k = 0; k < 2; k++) await play(ctx, await q(ctx.pages[0], () => window.__G.cpu({ ...window.__s }, window.__s.turn, { cpu: 'normal' })));
  for (const p of ctx.pages) await record(p, { sh: '.ks-shell' });
}
// 落ちた弾ごとの、着いた時刻（消える前にいちばん下にいた こま）。続けて見えている間を1発と数える
const shells = (L) => [...group(L, (x) => x.k).values()].flatMap((P) => { const runs = []; for (const x of P) { if (!runs.length || x.t - runs.at(-1).at(-1).t > 400) runs.push([]); runs.at(-1).push(x); } return runs; }).filter((R) => R.some((x) => x.op > 0.5)).map((R) => ({ k: R[0].k, t: R.find((x) => x.op > 0.3).t, fall: Math.round(Math.max(...R.map((x) => x.y)) - Math.min(...R.map((x) => x.y))) })).sort((a, b) => a.t - b.t);
async function kaisenSonar(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await kaisenBegin(ctx);
  const step = async (name, act, want) => {
    await act();
    await sleep(1700);
    for (const [i, p] of pages.entries()) { const S = shells(await take(p, 'sh')); ok(`${name} ${who(i)}: 弾が${want}つ落ちる`, S.length === want && S.every((x) => x.fall > 15), S); }
  };
  await step('1 赤が撃つ', () => play(ctx, 33), 1);
  await step('2 青が撃つ', () => play(ctx, 33), 1);
  await step('3 赤が、前に撃ったマスをまん中にソナー', () => play(ctx, { t: 'sonar', c: 33 }), 0);
  await shot(pages[1], 'kaisen-sonar');
  await step('4 青が撃つ', () => play(ctx, 47), 1);
  await step('5 「↺ さっきの手」', () => Promise.all(pages.map((p) => q(p, () => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('さっきの手')).click()))), 1);
}
async function kaisenSalvo(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await kaisenBegin(ctx);
  for (const n of [1, 2]) {
    await play(ctx, { t: 'salvo', cells: [11, 34, 58, 72, 96], n: await moves(pages[0]) });
    await sleep(330); await shot(pages[1], `kaisen-salvo-${n}`); await sleep(1700);
    for (const [i, p] of pages.entries()) {
      const S = shells(await take(p, 'sh')), gap = S.slice(1).map((x, j) => Math.round(x.t - S[j].t));
      ok(`${n} ${who(i)}: 5発が、およそ0.14秒ずつずれて落ちる`, S.length === 5 && gap.every((g) => near(g, 140, 60)) && S.every((x) => x.fall > 15), { gap, S });
      out[`${n}${who(i)}`] = gap;
    }
  }
  return out;
}

/* ---------- 将棋の成り ---------- */
async function shogiNari(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx);
  await play(ctx, { f: 56, t: 47 }); await sleep(700);
  await play(ctx, { f: 24, t: 33 }); await sleep(700);
  for (const p of pages) await record(p, { pc: '.sg-piece[data-fly="mv:3"]' }, '.sg-grid');
  await play(ctx, { f: 64, t: 16, pr: true });
  await sleep(150); await shot(pages[1], 'shogi-nari-mid'); await sleep(1400); await shot(pages[1], 'shogi-nari-end');
  for (const [i, p] of pages.entries()) {
    const P = await take(p, 'pc'), v = slide(P), z = P.at(-1).txt, a = P[0].txt, at = P.find((x) => x.txt === z).t, sc = P.map((x) => parseFloat(x.sc)).filter((x) => x === x), low = Math.min(...sc);
    const r = { a, z, ...v, swap: Math.round(at - v.at), low };
    ok(`1 ${who(i)}: 角が滑ってくる`, v.D > 60 && v.mid >= 6 && !v.back, r);
    ok(`2 ${who(i)}: 滑り終わるまでは「角」、そのあと「馬」に変わる`, a === '角' && z === '馬' && r.swap > 0 && r.swap < 400, r);
    ok(`3 ${who(i)}: 字が変わるときに細くなっている`, low < 0.35, r);
    out[who(i)] = r;
  }
  return out;
}
