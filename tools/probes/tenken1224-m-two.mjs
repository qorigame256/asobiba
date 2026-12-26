// 2026-12-24 の点検の直し（CPU の手までの待ち・決着の見せ方・横向き）のうち、本物の画面の確認（node tools/run-checks.mjs tools/probes/tenken1224-m-two.mjs [名前]。形は tools/probe-kit.mjs）。
//   poker-deal ポーカーで、CPU の手が札を配り終わってから届く（2勝負目からも） ／ kousen-again もう一回で CPU が1番手でも、顔合わせが消えてから打つ・光が消えてから打つ ／
//   cloth-end テーブルクロス引きの決着で、点の線・王冠が判子と同じころに出る ／ yoko-numtouch・yoko-kotoba 横向きで盤が画面の高さに収まり、時間が右に並ぶ
import { kit, q, waitFor, startGame, grabState, armStamp } from '../probe-kit.mjs';

export const checks = {
  'poker-deal': { game: 'poker', args: ['--guests', '0', '--cpus', '2'], max: 150 },
  'kousen-again': { game: 'kousen', args: ['--guests', '0'], max: 200 },
  'cloth-end': { game: 'cloth', args: ['--guests', '0'], max: 200 },
  'yoko-numtouch': { game: 'numtouch', args: ['--guests', '0', '--size', '812x375'], max: 60 },
  'yoko-kotoba': { game: 'kotoba', args: ['--guests', '0', '--size', '667x375'], max: 60 },
};
export default kit({ 'poker-deal': deal, 'kousen-again': again, 'cloth-end': end, 'yoko-numtouch': (c) => yoko(c, '.nt-grid'), 'yoko-kotoba': (c) => yoko(c, '.kt-grid') });

// 描き直す直前に、盤の札・光・石の動きがどれだけ残っていたか（ms）を書き留める
const watchCut = (p, sel) => q(p, (sel) => {
  window.__cut = [];
  const g = window.__G, orig = g.render;
  let len = null, mine = null;
  g.render = function (root, s, o) {
    if (root?.id === 'board' && o.fresh) {
      const left = [...root.querySelectorAll(sel)].flatMap((e) => e.getAnimations().map((a) => { const t = a.effect.getComputedTiming(); return t.endTime === Infinity || a.playState === 'finished' ? 0 : t.endTime - (a.currentTime ?? 0); }));
      window.__cut.push({ t: Math.round(performance.now()), n: left.filter((x) => x > 100).length, left: Math.round(Math.max(0, ...left)), byMe: mine });
      mine = null;
    }
    return orig.apply(this, arguments);
  };
  window.__mine = () => { mine = true; };
}, sel);
// 自分の番なら CPU の考えで打つ
const myMove = (p) => q(p, () => {
  const s = window.__s, o = window.__o, G = window.__G;
  if (!s || !o?.canMove || G.result(s) || !(G.multi ? G.canAct(s, o.me) : G.turn(s) === o.me)) return false;
  const m = G.cpu(s, o.me, { cpu: 'weak', ...(s.rules ?? {}) });
  if (m === null || m === undefined) return false;
  window.__mine(); o.onMove(m); return true;
});

async function deal(ctx) {
  const { host, ok, sleep, timeLeft, shot } = ctx;
  await grabState(host, 'poker');
  await watchCut(host, '[data-fly]');
  await startGame(ctx);
  await sleep(1200);
  await shot(host, 'poker-deal');
  const t0 = Date.now();
  let hands = 0, was = null;
  while (timeLeft() > 0 && Date.now() - t0 < 80000 && hands < 5) {
    const h = await q(host, () => window.__s && { no: window.__s.hand ?? window.__s.h?.no ?? window.__s.deal ?? null, phase: window.__s.h?.phase, over: !!window.__G.result(window.__s) });
    if (h?.over) break;
    if (h && h.phase !== was) { if (h.phase === 'end') hands++; was = h.phase; }
    await sleep(900);
    await myMove(host);
  }
  const cut = await q(host, () => window.__cut);
  const cpu = cut.filter((x) => !x.byMe);
  ok('1 CPU の手が何度も届いた', cpu.length >= 5 && hands >= 2, { n: cpu.length, hands });
  ok('2 CPU の手で、飛んでいる途中の札が切れない', cpu.every((x) => x.left < 130), cpu.filter((x) => x.left >= 130));
  return { hands, cut };
}

async function again(ctx) {
  const { host, ok, sleep, timeLeft, shot } = ctx;
  await grabState(host, 'kousen');
  await watchCut(host, '.ksn-beam, .ksn-beam *, .ksn-cell');
  await startGame(ctx);
  const first = [];
  for (let g = 0; g < 2; g++) {
    await waitFor(host, () => window.__s?.ply === 0, null, 20000);
    const cpuFirst = await q(host, () => window.__o.me === 1);
    if (cpuFirst) first.push(await q(host, async () => {
      const t0 = performance.now(); let gone = null;
      while (window.__s.ply === 0 && performance.now() - t0 < 8000) { if (gone === null && !document.querySelector('.vs-fx')) gone = performance.now(); await new Promise((r) => setTimeout(r, 20)); }
      return { ms: Math.round(performance.now() - t0), vsLeft: !!document.querySelector('.vs-fx .vs-plate') };
    }));
    await sleep(700); await shot(host, `kousen-${g}`);
    while (timeLeft() > 0 && !(await q(host, () => !!window.__G.result(window.__s)))) { await myMove(host); await sleep(250); }
    await sleep(9000); // 決着の数え上げ
    if (g === 0) await host.click('#dock button:has-text("もう一回")');
  }
  const cut = await q(host, () => window.__cut);
  const cpu = cut.filter((x) => !x.byMe);
  ok('1 CPU が1番手の局があり、顔ぶれの札が消えてから打った', first.length === 1 && first[0].ms > 1000 && !first[0].vsLeft, first);
  ok('2 CPU の手で、走っている途中の光が消えない', cpu.length > 10 && cpu.every((x) => x.left < 400), cpu.filter((x) => x.left >= 400));
  return { first, cpu };
}

async function end(ctx) {
  const { host, ok, sleep, timeLeft, shot } = ctx;
  await grabState(host, 'cloth');
  await armStamp(host);
  await watchCut(host, '.none');
  await q(host, () => { // 決着から、線・帯が見え始めた時刻と、そのときの王冠の落ち具合
    window.__see = { trail: null, band: null, crown: null, res: null };
    setInterval(() => {
      const w = window.__see, vis = (e) => !!e && getComputedStyle(e).visibility !== 'hidden';
      if (!window.__s || !window.__G.result(window.__s)) return;
      const t = performance.now();
      w.res ??= t;
      if (w.trail === null && vis(document.querySelector('#status > .trail'))) w.trail = t - w.res;
      if (w.band === null && vis(document.querySelector('#status > .turn-band'))) { w.band = t - w.res; const c = document.querySelector('.turn-crown'); const a = c?.getAnimations()[0]; w.crown = a ? { at: Math.round(a.currentTime - a.effect.getTiming().delay), state: a.playState } : c ? 'もう乗っている' : null; }
    }, 20);
  });
  await startGame(ctx);
  while (timeLeft() > 20000 && !(await q(host, () => !!(window.__s && window.__G.result(window.__s))))) { await myMove(host); await sleep(400); }
  await sleep(1200); await shot(host, 'cloth-hold');
  await waitFor(host, () => !!window.__stamp && window.__see.band !== null, null, 15000);
  await sleep(300); await shot(host, 'cloth-crown');
  await sleep(2500); await shot(host, 'cloth-after');
  const v = await q(host, () => ({ ...window.__see, stamp: window.__stampAt === null ? null : window.__stampAt - window.__see.res, trailHere: !!document.querySelector('#status > .trail') }));
  ok('1 点の線は判子と同じころに出る', v.trailHere && v.stamp > 1000 && Math.abs(v.trail - v.stamp) < 700, v);
  ok('2 王冠は、帯が見えてから落ちる', v.crown === null || (v.crown !== 'もう乗っている' && v.crown.at < 400), v);
  return v;
}

async function yoko(ctx, sel) {
  const { host, ok, sleep, shot, game } = ctx;
  await grabState(host, game);
  await startGame(ctx);
  await waitFor(host, () => window.__s?.phase === 'open' && window.__o?.canMove, null, 15000);
  await sleep(900);
  await shot(host, `yoko-${game}`);
  const v = await q(host, (sel) => { const b = (x) => { const r = document.querySelector(x)?.getBoundingClientRect(); return r && { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; }; return { grid: b(sel), bar: b('.pt-timebar'), h: innerHeight, w: innerWidth, docW: document.documentElement.scrollWidth }; }, sel);
  ok('1 盤が全部、画面の中に入る', v.grid && v.grid.t >= 0 && v.grid.b <= v.h, v);
  ok('2 残り時間が盤の右に並び、横にはみ出さない', v.bar && v.bar.l >= v.grid.r && v.bar.t >= 0 && v.bar.b <= v.h && v.docW <= v.w, v);
  return v;
}
