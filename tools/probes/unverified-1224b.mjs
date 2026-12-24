// docs/未確認のもの.md の「指で押す」行のうち、画面に出さないブラウザに本物のタッチの合図（CDP）を送って見られるものを確かめる（2026-12-24。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1224b.mjs [名前 …]（1本1分以内）
//   nt-fast  … 数字タッチ: 2本の親指で重ねながら速く押しても取りこぼさない
//   ts-fast  … 綱引き連打: 2本の親指で連打しても数が合い、拡大もずれも起きない
//   tf-pref  … 都道府県タッチ: 47の県の大きさを測り、県の中を押すとその県になる
//   tf-swipe … 都道府県タッチ: 地図をなぞるとページが動き、押したことにならない
//   ms-fast  … 目押しそろえ: いちばん速い回で、押したときに見えていた絵で止まる
//   rc-dots  … 方眼紙レース: 盤の点を押すと、その向きが選ばれる
//   kt-still … ことばさがし: なぞってもページが動かない
//   az-low   … フラッシュ暗算: iPhone の Safari の帯がある高さ（375x553）で「答える」まで見える
// 壊す確認の計画は tools/break-plans/unverified-1224b.json（tools/break-each.mjs で流す）。
// 人が押す速さ・指の太さの感覚は、ここでは分からない（本物の iPhone で見る）。
// 局面を作って描くもの（tf-pref・ms-fast）は、盤と同じ幅の入れ物を画面の上に重ねて、ゲームの render をそのまま呼ぶ（stage）。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const solo = ['--guests', '0'];
export const checks = {
  'nt-fast': { game: 'numtouch', args: solo, max: 90 },
  'ts-fast': { game: 'tsuna', args: [...solo, '--rule', 'weight=heavy', '--size', '375x600'], max: 90 },
  'tf-pref': { game: 'todofuken', args: solo, max: 90 },
  'tf-swipe': { game: 'todofuken', args: [...solo, '--size', '375x600'], max: 90 },
  'ms-fast': { game: 'meoshi', args: solo, max: 90 },
  'rc-dots': { game: 'race', args: solo, max: 90 },
  'kt-still': { game: 'kotoba', args: [...solo, '--size', '375x600'], max: 90 },
  'az-low': { game: 'anzan', args: [...solo, '--size', '375x553'], max: 90 },
};
export default kit({ 'nt-fast': ntFast, 'ts-fast': tsFast, 'tf-pref': tfPref, 'tf-swipe': tfSwipe, 'ms-fast': msFast, 'rc-dots': rcDots, 'kt-still': ktStill, 'az-low': azLow });

/* ---------- 部品 ---------- */
async function fingers(p) { // CDP のタッチ（check-1222.mjs と同じ）
  const c = await p.context().newCDPSession(p), pts = new Map();
  const send = (type, list = [...pts]) => c.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([id, a]) => ({ id, x: a[0], y: a[1] })) });
  const f = {
    down: async (id, x, y) => { pts.set(id, [x, y]); await send('touchStart'); },
    move: async (id, x, y) => { pts.set(id, [x, y]); await send('touchMove'); },
    up: async (id) => { const a = pts.get(id); pts.delete(id); await send('touchEnd', [[id, a]]); },
    tap: async (x, y) => { await f.down(0, x, y); await f.up(0); },
    swipe: async (x, y, dy) => { await f.down(0, x, y); for (let i = 1; i <= 8; i++) { await f.move(0, x, y + (dy * i) / 8); await p.waitForTimeout(16); } await f.up(0); await p.waitForTimeout(400); },
  };
  return f;
}
const canNow = (p) => waitFor(p, () => window.__s?.phase === 'open' && window.__o?.canMove, null, 20000);
const mid = (p, sel) => q(p, (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
const view = (p) => q(p, () => ({ y: scrollY, scale: visualViewport.scale, max: document.documentElement.scrollHeight - innerHeight }));
// 送られた手を window.__m に書き留める
const armMoves = (p) => q(p, () => { const G = window.__G, r = G.render; window.__m = []; G.render = function (root, s, o) { const f = o.onMove; return r.call(this, root, s, /^\(\) => \{\s*\}$/.test(String(f)) ? o : { ...o, onMove: (m) => { window.__m.push(m); return f(m); } }); }; });

/* ---------- 確かめ ---------- */
async function ntFast(ctx) {
  const { host: p, ok, sleep } = ctx;
  await grabState(p, 'numtouch'); await armMoves(p); await startGame(ctx); await canNow(p); await sleep(300);
  await q(p, () => document.querySelector('.nt-grid').scrollIntoView({ block: 'nearest' }));
  const at = await q(p, () => [...document.querySelectorAll('.nt-cell')].map((b) => { const r = b.getBoundingClientRect(); return [Number(b.dataset.v), r.left + r.width / 2, r.top + r.height / 2]; }).sort((a, b) => a[0] - b[0]));
  const f = await fingers(p), v0 = await view(p), t0 = Date.now();
  // 前の指を離す前に、もう1本の指で次を押す
  // 押した指は12px 滑らせてから離す
  for (const [v, x, y] of at) { await f.down(v % 2, x, y); if (v > 1) await f.up((v + 1) % 2); await f.move(v % 2, x, y - 12); }
  await f.up(at.length % 2);
  const every = (Date.now() - t0) / at.length;
  await sleep(300);
  const r = await q(p, () => ({ done: document.querySelectorAll('.nt-cell.done').length, m: window.__m.filter((m) => m.t === 'done').length }));
  ok('速く重ねて押しても、全部の数字が押されて終わる', r.done === at.length && r.m === 1, { ...r, every });
  const v1 = await view(p);
  ok('ページが動かず、拡大もしない', v1.y === v0.y && v1.scale === 1, [v0, v1]);
  return { cells: at.length, everyMs: Math.round(every) };
}
async function tsFast(ctx) {
  const { host: p, ok, sleep } = ctx;
  await grabState(p, 'tsuna'); await startGame(ctx);
  await waitFor(p, () => window.__s?.phase === 'play' && !document.querySelector('.ts-btn')?.disabled, null, 15000);
  await q(p, () => document.querySelector('.ts-btn').scrollIntoView({ block: 'nearest' }));
  ok('前提: ページは送れる長さがある', (await view(p)).y > 20, await view(p));
  const N = 40, f = await fingers(p), b0 = await mid(p, '.ts-btn'), v0 = await view(p), t0 = Date.now();
  for (let i = 0; i < N; i++) { await f.down(i % 2, b0[0] + (i % 2 ? 40 : -40), b0[1]); if (i) await f.up((i + 1) % 2); await f.move(i % 2, b0[0] + (i % 2 ? 40 : -40), b0[1] + 30); }
  await f.up((N - 1) % 2);
  const every = (Date.now() - t0) / N;
  await waitFor(p, (N) => window.__s.taps[window.__o.me] >= N, N, 5000);
  const taps = await q(p, () => window.__s.taps[window.__o.me]);
  await f.swipe(b0[0], b0[1], 120); // 押したまま滑らせる（1回の連打に数えられる）
  const b1 = await mid(p, '.ts-btn'), v1 = await view(p);
  ok('押した回数がそのまま数えられる', taps === N, taps);
  ok('拡大せず、ボタンの場所もページもずれない', v1.scale === 1 && v1.y === v0.y && Math.abs(b1[1] - b0[1]) < 1, [v0, v1, b0, b1]);
  return { everyMs: Math.round(every) };
}
// 盤と同じ幅の入れ物を重ねて、作った局面を描く。window.__draw(局面の上書き) で描き、送られた手は window.__got に入る
const stage = (p) => q(p, () => {
  const w = document.querySelector('#board').getBoundingClientRect().width;
  const back = document.createElement('div');
  back.style.cssText = 'position:fixed;inset:0;z-index:99999;background:var(--bg,#fff)';
  const root = document.createElement('div');
  back.append(root); document.body.append(back);
  const s0 = window.__s, o0 = window.__o;
  let k = 0;
  window.__got = [];
  window.__draw = (part) => {
    window.__got = [];
    const s = { ...s0, phase: 'open', seed: s0.seed + (k += 1), ...part }; // 種を変えると、残り時間が初めから数え直される
    window.__G.render(root, s, { ...o0, canMove: true, onMove: (m) => window.__got.push(m) });
    root.style.cssText = `width:${w}px;margin:40px auto 0`;
  };
  window.__stage = root;
  return w;
});
async function tfPref(ctx) {
  const { host: p, ok, shot } = ctx;
  await grabState(p, 'todofuken'); await startGame(ctx); await canNow(p);
  const w = await stage(p), f = await fingers(p);
  const list = await q(p, async () => {
    const T = await import(new URL('js/games/todofuken.js', location.href).href), { PREFS } = await import(new URL('js/games/todofuken-data.js', location.href).href);
    window.__T = T; window.__prefs = PREFS.map((P) => P.n);
    window.__draw({ qs: [0], q: 0, taps: window.__s.taps.map(() => null), dists: window.__s.taps.map(() => null) });
    const m = window.__stage.querySelector('.tf-map').getScreenCTM();
    // 県の中で押せる円の半径（px）: いちばん内側の点から、県の外に出るまでの長さ
    return PREFS.map((P, i) => {
      const [x, y] = T.innerPoint(i);
      let r = 0; for (; r < 200; r += 0.5) if (Array.from({ length: 24 }, (_, a) => T.distTo(i, x + r * Math.cos(a * Math.PI / 12), y + r * Math.sin(a * Math.PI / 12))).some((d) => d > 0)) break;
      return { i, n: P.n, r: r * m.a, x: x * m.a + m.e, y: y * m.d + m.f };
    });
  });
  const miss = [];
  for (const c of list) {
    await q(p, (i) => window.__draw({ qs: [i], q: 0, taps: window.__s.taps.map(() => null), dists: window.__s.taps.map(() => null) }), c.i);
    await f.tap(c.x, c.y);
    const d = await q(p, (i) => { const m = window.__got[0]; return m ? window.__T.distTo(i, m.x, m.y) : null; }, c.i);
    if (d !== 0) miss.push([c.n, d]);
  }
  ok('47の県とも、県の中を押すと ◎ になる', list.length === 47 && !miss.length, miss);
  // 県のふちから 6px 外を押しても ◎（2026-12-24 本人の決定。約8px まで）
  const out = await q(p, () => { const m = window.__stage.querySelector('.tf-map').getScreenCTM(); return ['東京都', '大阪府', '沖縄県', '香川県'].map((n) => { const i = window.__prefs.indexOf(n); let [x, y] = window.__T.innerPoint(i); while (window.__T.distTo(i, x, y) * m.a < 6) y += 1; return { n, i, px: window.__T.distTo(i, x, y) * m.a, x: x * m.a + m.e, y: y * m.d + m.f }; }); });
  const near = [];
  for (const c of out) {
    await q(p, (i) => window.__draw({ qs: [i], q: 0, taps: window.__s.taps.map(() => null), dists: window.__s.taps.map(() => null) }), c.i);
    await f.tap(c.x, c.y);
    near.push([c.n, +c.px.toFixed(1), await q(p, (i) => { const m = window.__got[0]; return m ? window.__T.nearTo(i, m.x, m.y) : null; }, c.i)]);
  }
  ok('小さい県は、ふちから約6px 外を押しても ◎ になる', near.every((v) => v[2] === 0), near);
  await shot(p, 'tf-pref');
  return { width: Math.round(w), small: list.sort((a, b) => a.r - b.r).slice(0, 10).map((c) => `${c.n} 半径${c.r.toFixed(1)}px`) };
}
async function tfSwipe(ctx) {
  const { host: p, ok, sleep } = ctx;
  await grabState(p, 'todofuken'); await armMoves(p); await startGame(ctx); await canNow(p); await sleep(300);
  await q(p, () => scrollTo(0, 0));
  const f = await fingers(p), v0 = await view(p), r = await q(p, () => { const b = document.querySelector('.tf-map').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; });
  await f.swipe(r[0] + r[2] / 2, Math.min(r[1] + r[3] * 0.6, 500), -150);
  const v1 = await view(p), m1 = await q(p, () => window.__m.length);
  ok('前提: ページは送れる長さがある', v0.max > 40, v0);
  ok('地図をなぞるとページが動く', v1.y > v0.y + 30, [v0, v1]);
  ok('なぞっただけでは押したことにならない', m1 === 0, m1);
  const c = await mid(p, '.tf-map');
  await f.tap(...c); await sleep(200);
  ok('なぞったあとに押せば、押したことになる', (await q(p, () => window.__m.length)) === 1);
  return { moved: v1.y - v0.y };
}
async function msFast(ctx) {
  const { host: p, ok, sleep } = ctx;
  await grabState(p, 'meoshi'); await startGame(ctx); await canNow(p);
  await stage(p);
  const f = await fingers(p);
  // 帯のまん中に見えている絵が、帯の何番目の札か（小数。x.5 が札のまん中）
  await q(p, () => {
    window.__cell = (r) => { const w = window.__stage.querySelectorAll('.ms-reel')[r].getBoundingClientRect(), s = window.__stage.querySelectorAll('.ms-strip')[r].getBoundingClientRect(); return (w.top + w.height / 2 - s.top) / (s.height / 24); };
    window.__seen = [];
    addEventListener('pointerdown', (e) => { const r = [...window.__stage.querySelectorAll('.ms-stop')].indexOf(e.target); if (r < 0) return; window.__seen.push([r, window.__cell(r)]); const t = performance.now(); while (performance.now() - t < 60); }, true); // 60ms: 合図が描き替えから遅れて届いた形にして、次の絵へ進む境目を毎回のように起こす
  });
  const all = [];
  for (let k = 0; k < 14; k++) {
    await q(p, () => { window.__seen = []; window.__draw({ q: window.__s.qs?.length ? window.__s.qs.length - 1 : 4, stops: window.__s.stops.map(() => null), syms: window.__s.syms.map(() => null) }); });
    await sleep(120);
    for (let r = 0; r < 3; r++) { const [x, y] = await q(p, (r) => { const b = window.__stage.querySelectorAll('.ms-stop')[r].getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, r); await f.tap(x, y); await sleep(23 + 31 * r); }
    all.push(...await q(p, () => window.__seen.map(([r, c]) => [c, window.__cell(r)])));
  }
  // 帯は番号の小さい方へ流れる。止まると札のまん中（x.5）にそろう
  const same = (a, b) => (Math.floor(a) - Math.floor(b)) % 8 === 0;
  const off = all.filter(([a, b]) => !same(a - 0.02, b) && !same(a + 0.02, b)); // 絵と絵のちょうど境目はどちらでもよい
  ok('前提: 40回以上止められた', all.length >= 40, all.length);
  ok('押したときに見えていた絵で止まる', off.length === 0, off.map((x) => x.map((v) => +v.toFixed(2))));
  return { presses: all.length, off: off.length };
}
async function rcDots(ctx) {
  const { host: p, ok, sleep, shot } = ctx;
  await grabState(p, 'race'); await startGame(ctx); await canNow(p); await sleep(300);
  await q(p, () => document.querySelector('.rc-svg').scrollIntoView({ block: 'nearest' }));
  const f = await fingers(p), out = [];
  const dots = () => q(p, () => { const c = window.__s.cars[window.__o.me], m = document.querySelector('.rc-svg').getScreenCTM(); return [...document.querySelectorAll('.rc-opt')].map((e) => { const x = Number(e.getAttribute('cx')), y = Number(e.getAttribute('cy')); return { d: [x - 0.5 - c.x - c.vx, y - 0.5 - c.y - c.vy], x: x * m.a + m.e, y: y * m.d + m.f, cell: m.a }; }); });
  const n = (await dots()).length;
  for (let i = 0; i < n; i++) {
    const t = (await dots())[i];
    await f.tap(t.x, t.y); await sleep(60);
    out.push([t.d, await q(p, () => [...document.querySelectorAll('.rc-key')].findIndex((b) => b.classList.contains('sel')))]);
  }
  const bad = out.filter(([d, k]) => k !== (d[1] + 1) * 3 + d[0] + 1);
  ok('前提: 点が9つある', n === 9, n);
  ok('盤の点を押すと、その向きが選ばれる', !bad.length, bad);
  const last = (await dots())[n - 1];
  await f.tap(...(({ x, y }) => [x, y])((await dots())[0])); await sleep(60);
  await f.tap(last.x + last.cell * 0.9, last.y); await sleep(60);
  ok('点から少し外れても、いちばん近い点が選ばれる', (await q(p, () => [...document.querySelectorAll('.rc-key')].findIndex((b) => b.classList.contains('sel')))) === 8);
  await shot(p, 'rc-dots');
  return { cellPx: +(await dots())[0].cell.toFixed(1) };
}
async function ktStill(ctx) {
  const { host: p, ok, sleep } = ctx;
  await grabState(p, 'kotoba'); await startGame(ctx); await canNow(p); await sleep(500);
  const g = await q(p, () => { const r = document.querySelector('.kt-grid').getBoundingClientRect(); return [r.top, r.bottom, innerHeight]; });
  ok('始まったとき、盤が全部画面に入っている', g[0] >= 0 && g[1] <= g[2], g);
  const f = await fingers(p), v0 = await view(p);
  const at = (i) => mid(p, `.kt-cell[data-i="${i}"]`);
  const [x0, y0] = await at(1), [x1, y1] = await at(33);
  await f.down(0, x0, y0);
  for (let i = 1; i <= 8; i++) { await f.move(0, x0 + ((x1 - x0) * i) / 8, y0 + ((y1 - y0) * i) / 8); await sleep(16); }
  const sel = await q(p, () => document.querySelectorAll('.kt-cell.sel').length);
  await f.up(0); await sleep(300);
  const v1 = await view(p);
  ok('前提: ページは送れる長さがある', v0.max > 40, v0);
  ok('縦になぞると、5つの字が選ばれる', sel === 5, sel);
  ok('なぞってもページが動かない', v1.y === v0.y && v1.scale === 1, [v0, v1]);
  await ctx.shot(p, 'kt-still');
  const [lx, ly] = await mid(p, '.kt-list');
  await f.swipe(lx, ly, 120);
  ok('前提: 盤の外をなぞればページが動く', (await view(p)).y < v0.y - 10, await view(p));
}
async function azLow(ctx) {
  const { host: p, ok, sleep, shot } = ctx;
  await grabState(p, 'anzan'); await startGame(ctx); await canNow(p);
  const top0 = await q(p, () => document.querySelector('.az-pad').offsetTop);
  ok('前提: 答える番が来た', await waitFor(p, () => { const b = document.querySelector('.az-key.ok'); return b && !document.querySelector('.az-key').disabled && document.querySelector('.az-big.ask'); }, null, 20000));
  await sleep(700);
  const r = await q(p, () => {
    const b = document.querySelector('.az-key.ok').getBoundingClientRect(), a = document.querySelector('.az-big').getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.bottom - 4);
    return { top: a.top, bottom: b.bottom, h: innerHeight, hit: !!e?.closest('.az-key.ok') };
  });
  ok('残り時間の帯が入っても、数字のボタンの場所が動かない', (await q(p, () => document.querySelector('.az-pad').offsetTop)) === top0);
  ok('「答える」の下の端まで画面に入り、ほかの物に隠れない', r.bottom <= r.h && r.hit, r);
  await shot(p, 'az-low');
  return r;
}
