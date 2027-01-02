// ゲームの側の直し3つを、画面に出さないブラウザの部屋で確かめる台本（2027-01-02。tools/probe-kit.mjs の形。部屋と中継サーバーの代わりは waku0102-h.mjs と同じ部品）。
// まとめて流す: node tools/run-checks.mjs tools/probes/waku0102-j.mjs [名前 …]（環境変数 APP=<フォルダ> で見せる app/ を替える）
//   wanage-sit・wanage-steal・cloth-sit・cloth-count・suna-sit … 輪投げ・テーブルクロス引き・砂山崩しで、物が動いている最中に空いた席へ入った人の画面: 動きが続き、ほかの人の画面と同じ時刻に止まる・
//                 止まるまで点と一言が先に出ない・そのあと自分の番で投げられて、どちらの画面でも1回だけ動く・動いている間に読み込み直した画面に古い動きが残らない・決着の判子の時刻・もう一回・入った人の盤が観戦のときの小さいままにならない
//                 （steal は横取りの点が飛んでいる間・count は数え上げの点が飛んでいる間に入る）
//   hk-slow・hk-slow2・hk-slow4 … エアホッケー（2人・パック2つ・4人）の時間切れ: 描き替えが長く止まったコマの中でも、時間が切れる前に口へ入ったパックは点になり、切れたあとに入る分は点にならない
//   hk-late     … 描いたパックが口へ着くのを待っている間に、ほかの端末の「時間切れ」が届いても、その失点が消えない（hk-late-win は、そのまま決着するとき）
//   hk-cpu      … 同じ画面の CPU 戦の時間切れでも同じ
//   ss-size     … 戦争とシーソーにのせるの盤の幅（PC・iPhone）と、シーソーの部品の位置・動きの指定（J_OUT=<ファイル> に書き出す。前の版は APP で）
import fs from 'node:fs';
import path from 'node:path';
import { kit, q, waitFor, grabState, armStamp } from '../probe-kit.mjs';
import { ownerMark, ruleEvals } from '../play-common.mjs';

const app = process.env.APP ? ['--app', process.env.APP] : [];
const low = (game, max = 110) => ({ game, args: [...app, '--guests', '0', '--no-start'], max }); // 部屋は下の lab が自分で作る
export const checks = { 'wanage-sit': low('wanage'), 'wanage-steal': low('wanage'), 'cloth-sit': low('cloth'), 'cloth-count': low('cloth'), 'suna-sit': low('sunayama'), 'ss-size': low('nim'), 'hk-slow': low('hockey'), 'hk-slow2': low('hockey'), 'hk-slow4': low('hockey'), 'hk-late': low('hockey'), 'hk-late-win': low('hockey'), 'hk-cpu': low('hockey') };
export default kit({ 'wanage-sit': moveSit, 'wanage-steal': moveSit, 'cloth-sit': moveSit, 'cloth-count': moveSit, 'suna-sit': moveSit, 'ss-size': ssSize, 'hk-slow': hkSlow, 'hk-slow2': hkSlow, 'hk-slow4': hkSlow, 'hk-late': hkLate, 'hk-late-win': hkLate, 'hk-cpu': hkCpu });

/* ---------- 部品 ---------- */
const OUT = path.resolve(process.env.J_OUT ?? 'tools/out/waku0102/J');
fs.mkdirSync(OUT, { recursive: true });
const snap = (p, name) => p.screenshot({ path: path.join(OUT, `${name}.png`) });
const say = (x) => console.log('      （書き留め）' + (typeof x === 'string' ? x : JSON.stringify(x)));
const LONG = ['あいうえおかきくけこ', 'さくらもちだいすき子', 'まっくらなべのおうさま', 'きのこたけのこ合戦場'].map((x) => [...x].slice(0, 10).join(''));

// 人を好きなだけ、好きな画面の大きさと時に入れられる部屋。中継サーバーの代わり（同じブラウザの入れ物の画面どうしに BroadcastChannel で配る）を使い、公開の中継サーバーには部屋を作らない
const FAKE_MQTT = `window.mqtt = { connect() {
  const ls = {}, bc = new BroadcastChannel('h-mqtt'); let topic = null, open = true;
  const emit = (e, ...a) => (ls[e] || []).forEach((f) => f(...a));
  const c = { on(e, f) { (ls[e] = ls[e] || []).push(f); return c; }, subscribe(t, o, cb) { topic = t; setTimeout(() => cb && cb(null), 5); },
    publish(t, p) { if (!open) return; bc.postMessage([t, p]); setTimeout(() => { if (open && t === topic) emit('message', t, p); }, 15); }, end() { open = false; bc.close(); }, stream: { destroy() {} } };
  bc.onmessage = (e) => { if (open && e.data[0] === topic) emit('message', e.data[0], e.data[1]); };
  setTimeout(() => emit('connect'), 10); return c; } };`;
async function lab(ctx, id, { rules = [], cpus: nCpu = 0, name = LONG[0], size = [390, 844], ls = {}, peek = null, edit = null } = {}) {
  const { ownerKey, storeKey } = ownerMark();
  const box = await ctx.host.context().browser().newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, locale: 'ja-JP', reducedMotion: 'no-preference' });
  await box.route(/mqtt(\.min)?\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_MQTT }));
  if (peek) await box.route(`**/js/games/${id}.js`, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: `${await a.text()}\n${peek}` }); }); // 中の様子を出す1行を足す
  if (edit) await box.route(`**/js/games/${id}.js`, async (r) => { const a = await r.fetch(), t = await a.text(); if (t.split(edit[0]).length !== 2) throw new Error(`差し替える行が1つでない: ${edit[0]}`); await r.fulfill({ response: a, body: t.replace(edit[0], () => edit[1]) }); });
  const open = async (who) => { const p = await box.newPage(); p.setDefaultTimeout(12000); ctx.watchErr(who, p); return p; };
  const host = await open(name);
  await host.goto(ctx.base);
  await q(host, ([k, v, ls]) => { localStorage.setItem(k, v); for (const [a, b] of Object.entries(ls)) localStorage.setItem(a, b); }, [storeKey, ownerKey, ls]);
  await host.goto(ctx.base);
  await host.click(`.game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`);
  await host.click('button:has-text("部屋を作る")');
  await host.fill('#ask-name', name);
  await host.press('#ask-name', 'Enter');
  await host.waitForSelector('#dock button:has-text("始める")');
  for (const r of ruleEvals(id, rules)) await q(host, r.eval);
  for (let i = 0; i < nCpu; i++) await host.click('[data-keep="cpu-plus"]');
  await grabState(host, id);
  const code = new URL(host.url()).searchParams.get('room');
  // もう1人（覚えはそのタブだけの物に替えるので、別の端末と同じ）。before = 名前を入れてから部屋に入るまでの間に、その画面へ入れる仕掛け
  const enter = async (who, { size: s2 = size, before = null, arg = null } = {}) => {
    const p = await open(who);
    await p.setViewportSize({ width: s2[0], height: s2[1] });
    await p.addInitScript((ls) => { const m = new Map(Object.entries(ls)); const st = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; Object.defineProperty(window, 'localStorage', { value: st }); }, ls);
    await p.goto(`${ctx.base}?room=${code}`);
    await p.fill('#ask-name', who);
    await grabState(p, id);
    if (before) await q(p, before, arg);
    await p.press('#ask-name', 'Enter');
    await p.waitForSelector('#screen-play:not([hidden])');
    return p;
  };
  const ready = async (p) => { await p.locator('#dock button:has-text("準備OK")').click({ timeout: 8000 }); };
  const start = async (pages) => {
    await host.click('#dock button:has-text("始める"):not([disabled])');
    ctx.ok('前提: 始まる', (await Promise.all([host, ...pages].map((p) => waitFor(p, () => !!window.__s && !!window.__o, null, 15000)))).every(Boolean));
  };
  return { box, host, code, enter, ready, start };
}
// 部屋を出る（左上の戻る → 小窓の「出る」）
async function leaveRoom(p) {
  await q(p, () => document.getElementById('btn-leave').click());
  await p.waitForSelector('.leave-pop button');
  await p.waitForTimeout(250);
  await q(p, () => [...document.querySelectorAll('.leave-pop button')].find((x) => /出る/.test(x.textContent))?.click());
}
// 部屋を作った人の画面の CPU の予約（main.js の scheduleCpu の fire）を、__cpuHold の間は走らせない（unverified-1226-u2 の armCpu と同じ）
const holdCpu = (host) => q(host, () => {
  const st = window.setTimeout;
  window.__cpuHold = true; window.__cpuHeld = [];
  window.setTimeout = function (fn, ms, ...a) {
    if (typeof fn !== 'function' || !/cpuKeys\[p\]/.test(Function.prototype.toString.call(fn))) return st.call(window, fn, ms, ...a);
    return st.call(window, () => { if (window.__cpuHold) window.__cpuHeld.push(fn); else fn(); }, ms);
  };
  window.__cpuGo = () => { const fs = window.__cpuHeld.splice(0); window.__cpuHold = false; for (const f of fs) f(); return fs.length; };
});
const sitBtn = (p) => p.locator('#controls button', { hasText: 'の代わりに入る' });
const stateOf = (p) => q(p, () => JSON.stringify(window.__s));
const same = async (a, b, ms = 6000) => { const t = Date.now(); for (;;) { const [x, y] = [await stateOf(a), await stateOf(b)]; if (x === y && x) return true; if (Date.now() - t > ms) return false; await a.waitForTimeout(120); } };
// 番の人の画面から1手打つ。pick(s, G, rules) が手を返す関数（文字にして渡す）
const play1 = async (pages, pick, arg = null) => {
  for (const p of pages) {
    const r = await q(p, ([f, arg]) => {
      const s = window.__s, o = window.__o, G = window.__G;
      if (!s || !o?.canMove || o.watching || G.result(s)) return null;
      const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
      const m = new Function('s', 'G', 'rules', 'arg', `return (${f})(s, G, rules, arg)`)(s, G, rules, arg);
      if (m === null || m === undefined) return null;
      o.onMove(m);
      return JSON.stringify(m);
    }, [pick.toString(), arg]);
    if (r) return r;
  }
  return null;
};

/* ---------- 1 闇鍋 ---------- */

/* ---------- 1 動いている最中に席へ入る ---------- */
// 遊びごと: on = いま動いているもの（ui の中）、at = 動き始めた時刻、go = 入る時、move = 部屋を作った人が動かす手（文字にして渡す）、act = 入った人が指で動かす
const fire = (p, sel, pts, gap = 16) => q(p, async ([sel, pts, gap]) => { // 場の幅を1とした位置の並びを、指の合図でなぞる
  const c = document.querySelector(sel), r = c.getBoundingClientRect(), at = ([x, y]) => ({ clientX: r.left + x * r.width, clientY: r.top + y * r.width, pointerId: 7, bubbles: true, pointerType: 'touch', isPrimary: true });
  c.dispatchEvent(new PointerEvent('pointerdown', at(pts[0])));
  for (const x of pts.slice(1)) { await new Promise((ok) => setTimeout(ok, gap)); c.dispatchEvent(new PointerEvent('pointermove', at(x))); }
  c.dispatchEvent(new PointerEvent('pointerup', at(pts.at(-1))));
}, [sel, pts, gap]);
const line = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
const PEG = (s) => ({ t: 'toss', n: s.k, sx: 5000, x: 5000, y: 7000 }); // まん中の3点の棒（2本目からは横取り）
const CPU = (s, G) => G.cpu(s, G.turn(s));
const SIT = {
  wanage: { on: 'anim', at: 'at', go: (u, t) => t > 250, pre: PEG, move: PEG, act: (p) => fire(p, '.ac-canvas', line([0.5, 1.42], [0.5, 1.2], 6)), own: 1 },
  cloth: { on: 'anim', at: 'at', go: (u, t) => t > 300, pre: CPU, move: CPU, act: (p) => fire(p, '.ac-canvas', line([0.5, 0.95], [0.5, 1.25], 6)), own: 1 },
  sunayama: {
    on: 'rep', at: 't0', go: (u, t) => t > 150, pre: CPU, own: 0,
    move: (s, G) => { let b = null; for (let i = 0; i < 8; i++) { const m = G.cpu(s, G.turn(s)); if (!b || m.d.length > b.d.length) b = m; } return b; },
    act: async (p) => { for (let i = 0; i < 12 && await q(p, () => globalThis.__u().sentK !== window.__s.k); i++) await fire(p, '.sy-canvas', [...line([0.86, 0.66], [0.66, 0.6], 8), ...line([0.66, 0.6], [0.86, 0.56], 8), ...line([0.86, 0.56], [0.66, 0.52], 8)].map(([x, y]) => [x, y + i * 0.012])); },
  },
};
async function moveSit(ctx) {
  const { ok, sleep } = ctx, name = process.env.PROBE_CHECK, id = name.startsWith('suna') ? 'sunayama' : name.split('-')[0], G = { ...SIT[id] };
  if (name === 'wanage-steal') G.go = (u) => !!u.pending; // 輪は止まり、横取りの点が札へ飛んでいる
  if (name === 'cloth-count') G.go = (u) => u.anim.flown >= 2 && u.anim.got < u.anim.pts; // 数え上げの点が飛んでいる
  const r = await lab(ctx, id, { rules: id === 'wanage' ? ['rounds=5'] : [], // 3本だと、下の「読み込み直した画面」のときの1本が最後の1本になることがあり、決着の判子を待つ前に出てしまった
    peek: 'globalThis.__u = () => ui;' });
  const a = await r.enter(LONG[1]), see = await r.enter(LONG[2]);
  for (const p of [a, see]) await r.ready(p);
  await r.start([a, see]);
  const w = await r.enter(LONG[3]);
  ok('前提: 途中から入った人は観戦', await waitFor(w, () => window.__s && (window.__o.watching || window.__o.me < 0), null, 8000));
  await sleep(2600);
  await holdCpu(r.host);
  const still = (p) => waitFor(p, (on) => { const u = globalThis.__u(); return !u[on] && !u.pending && !u.setup; }, G.on, 15000);
  // 部屋を作った人の番まで（輪投げでは、1本でもほかの人の輪がかかってから）
  for (let i = 0; i < 6 && !(await q(r.host, () => window.__s.k > 0 && window.__o.canMove)); i++) {
    const k = await q(see, () => window.__s.k);
    await play1([r.host, a, see], G.pre);
    await waitFor(w, (k) => window.__s.k > k, k, 6000);
    await Promise.all([r.host, see, w].map(still));
  }
  ok('前提: 部屋を作った人の番', await q(r.host, () => window.__o.canMove && window.__s.k > 0));
  const seat = await q(a, () => window.__o.me), k0 = await q(see, () => window.__s.k);
  await leaveRoom(a);
  ok('前提: 席があいて、代わりに入るボタンが出る', await sitBtn(w).waitFor({ timeout: 8000 }).then(() => true, () => false));
  // （動いている間に絵を撮らない。撮ると、ほかの画面の描き替えが1秒ほど止まり、止まる時刻がずれて見える）
  // 2つの画面で0.03秒ごとに、動き・点の札・盤の上の一言・番の印を書き留める。w は go の時に「代わりに入る」を画面の中で押す
  for (const p of [w, see]) await q(p, ([on, at, go, k0, sit]) => {
    const S = window.__samp = []; window.__sitAt = null;
    const test = new Function('u', 't', `return (${go})(u, t)`);
    const tm = setInterval(() => {
      const u = globalThis.__u(), s = window.__s, x = u[on], t = performance.now();
      if (s.k <= k0) return;
      S.push({ w: Date.now(), dur: x?.dur ?? null, on: !!x, k: x ? Math.round(performance.timeOrigin + x[at]) : 0, me: u.me, pts: [...document.querySelectorAll('#board .pt-score')].map((e) => e.textContent).join(), turn: [...document.querySelectorAll('#board .cc-opp')].findIndex((e) => e.classList.contains('turn')), info: (document.querySelector('#board .wn-info, #board .sy-log')?.textContent ?? '').replace(/(のこり|山をなぞって).*/, '').replace('あなた', window.__o.names[u.me]).trim() });
      if (sit && !window.__sitAt && (x || u.pending) && test(u, x ? t - x[at] : 0)) { const b = [...document.querySelectorAll('#controls button')].find((e) => e.textContent.includes('の代わりに入る')); if (b) { window.__sitAt = Date.now(); b.click(); } }
      if (!x && !u.pending && !u.setup && Date.now() - S[0].w > 2500 && S.slice(-20).every((e) => !e.on)) { clearInterval(tm); window.__sampEnd = true; }
    }, 30);
  }, [G.on, G.at, G.go.toString(), k0, p === w]);
  await play1([r.host], G.move);
  ok('1 動いている間に席へ入れる', await waitFor(w, (p) => window.__sitAt && window.__o.me === p && !window.__o.watching, seat, 20000));
  await Promise.all([w, see].map((p) => waitFor(p, () => window.__sampEnd, null, 20000)));
  const [A, B, sitAt] = [await q(w, () => window.__samp), await q(see, () => window.__samp), await q(w, () => window.__sitAt)];
  const mid = A.filter((x) => x.w > sitAt && x.me === seat), lastOn = (L) => { const x = L.findLast((x) => x.on); return !x ? 0 : x.dur === null ? x.w : Math.min(x.w, x.k + x.dur + 250); }; // 砂山崩しは描き替えで終わるので、前に出ていない画面の描き替えがときどき1秒ほど止まる分を、決まった長さで切る
  const around = (t) => B.filter((x) => Math.abs(x.w - t) <= 150);
  if (name !== 'wanage-steal') {
    ok('前提: 席に入ったとき、ほかの人の画面ではまだ動いている', mid.length > 5 && lastOn(B) - mid[0].w > 150, { 入った: mid[0]?.w - sitAt, 残り: lastOn(B) - mid[0]?.w });
    ok('2 入った人の画面でも動きが途切れず、同じ時刻に止まる（ずれは0.2秒まで）', Math.abs(lastOn(A) - lastOn(B)) <= 200 && mid.filter((x) => x.w < lastOn(B) - 150).every((x) => x.on) && new Set(A.filter((x) => x.on).map((x) => x.k)).size === 1, { A: lastOn(A) - sitAt, B: lastOn(B) - sitAt, 始まりの数: new Set(A.filter((x) => x.on).map((x) => x.k)).size });
  }
  // ほかの人の画面で前後0.15秒に変わっていない値は、入った人の画面でも同じ
  const diff = (k) => mid.filter((x) => { const y = around(x.w); return y.length > 3 && y.every((z) => z[k] === y[0][k]) && x[k] !== y[0][k]; }).map((x) => [x.w - sitAt, x[k], around(x.w)[0][k]]);
  for (const [k, t] of [['pts', '点の札'], ['turn', '番の印'], ['info', '一言']]) ok(`3 ${t}が、ほかの人の画面より先に変わらない・遅れない`, !diff(k).length, diff(k).slice(0, 4));
  const after = await Promise.all([w, see].map((p) => q(p, () => { const u = globalThis.__u(); return { mine: !!u.mine, turn: window.__s.turn ?? null, can: window.__G.canAct(window.__s, window.__o.me) }; })));
  ok('4 動かせるかどうかが、番と同じ', after.every((x) => x.mine === x.can), after);
  // 観戦中は見出しの下に「観戦中です…」の行があって、盤が小さく描かれている。席に入ると行が消えるので、測り直した大きさになっている（窓の大きさを変えたときの測り直しを起こして比べる）
  const wide = () => q(w, () => Math.round(globalThis.__u().canvas.getBoundingClientRect().width)), w0 = await wide(), w1 = await q(w, () => { window.dispatchEvent(new Event('resize')); return Math.round(globalThis.__u().canvas.getBoundingClientRect().width); });
  ok('4 席に入った人の盤が、観戦のときの小さいままにならない', Math.abs(w1 - w0) <= w1 * 0.05, { いま: w0, 測り直すと: w1 });
  // 入った人の番まで
  for (let i = 0; i < 6 && !(await q(w, () => window.__o.canMove)); i++) {
    const k = await q(see, () => window.__s.k);
    await play1([r.host, see], G.pre);
    await waitFor(w, (k) => window.__s.k > k, k, 6000);
    await Promise.all([r.host, see, w].map(still));
  }
  ok('前提: 入った人の番が来る', await q(w, () => window.__o.canMove));
  await sleep(200);
  for (const p of [w, see]) await q(p, (on) => { const c = window.__n = { n: 0, was: null }; const t = () => { const x = globalThis.__u()?.[on]; if (x && x !== c.was) c.n++; c.was = x; if (!c.off) requestAnimationFrame(t); }; t(); }, G.on);
  const k1 = await q(w, () => window.__s.k);
  await G.act(w);
  ok('5 入った人が指で動かせて、手が届く', await waitFor(see, (k) => window.__s.k === k + 1, k1, 12000), await q(w, () => [window.__s.k, !!globalThis.__u().mine]));
  await Promise.all([w, see].map(still));
  await sleep(300);
  const n = await Promise.all([w, see].map((p) => q(p, () => { window.__n.off = true; return window.__n.n; })));
  ok('6 動くのは、どちらの画面でも1回だけ（砂山崩しの自分の画面は、なぞったまま）', n[0] === G.own && n[1] === 1, n);
  ok('7 局面がそろう', await same(w, see));
  // 動いている間に読み込み直した画面は、止まった所から（この1手が最後の1手になることがあるので、判子の見張りは先に付ける）
  await armStamp(w);
  await play1([r.host, w, see], G.move);
  await waitFor(see, (on) => !!globalThis.__u()[on], G.on, 5000);
  await see.addInitScript((id) => { // 読み込み直した画面の、最初の描き方から局面を拾う（probe-kit の grabState と同じ。あとから包むと、次の手が届くまで拾えない）
    import(new URL('js/games/index.js', location.href).href).then(({ GAMES }) => { const g = GAMES[id], orig = g.render; window.__G = g; g.__grab = true; g.render = function (root, s, o) { if (root?.isConnected && !/^\(\) => \{\s*\}$/.test(String(o?.onMove))) { window.__s = s; window.__o = o; } return orig.apply(this, arguments); }; });
  }, id);
  await see.reload();
  await waitFor(see, () => !!globalThis.__u?.(), null, 12000);
  const late = await q(see, async (on) => { let n = 0; for (let i = 0; i < 20; i++) { const u = globalThis.__u(); if (u[on] || u.pending) n++; await new Promise((ok) => setTimeout(ok, 30)); } return n; }, G.on);
  ok('8 読み込み直した画面に古い動きが残らない', late === 0, late);
  // 決着まで急いで進め、判子の時刻を見る
  const pages = [r.host, w, see], over = await q(w, () => !!window.__G.result(window.__s)), both = over ? [w] : [w, see]; // もう決着していたら、読み込み直した画面に判子は出ない
  if (over) say('読み込み直したときの1手で決着した（判子は、入った人の画面だけで見る）');
  else await armStamp(see);
  for (let i = 0; i < 60 && ctx.timeLeft() > 20000 && !(await q(r.host, () => window.__G.result(window.__s))); i++) {
    const k = await q(r.host, () => window.__s.k + (window.__s.phase === 'pick' ? 0.5 : 0));
    if (!(await play1(pages, G.pre))) { await sleep(150); continue; }
    await waitFor(r.host, (k) => window.__s.k > k, k, 4000);
    await sleep(60);
  }
  say(await Promise.all(pages.map((p) => q(p, () => [Date.now(), window.__s?.k, !!(window.__s && window.__G.result(window.__s)), window.__o?.me, window.__stampAt && Math.round(performance.timeOrigin + window.__stampAt), window.__stamp, document.querySelector('#status')?.textContent.slice(0, 40)]))));
  ok('前提: 決着した', await waitFor(w, () => !!window.__G.result(window.__s), null, 5000));
  ok(`9 決着の判子が${over ? '入った人の' : '両方の'}画面に出る`, (await Promise.all(both.map((p) => waitFor(p, () => !!window.__stampAt, null, 15000)))).every(Boolean), await Promise.all([w, see].map((p) => q(p, () => [performance.now() | 0, window.__stampAt | 0, document.querySelector('[data-end-hold]')?.dataset.endHold ?? null, document.visibilityState, window.__s?.k ?? null, !!globalThis.__u().count, !!globalThis.__u().countWant]))));
  const st = await Promise.all([w, both.at(-1)].map((p) => q(p, () => [Math.round(performance.timeOrigin + window.__stampAt), !!globalThis.__u().pending, !!globalThis.__u().count])));
  ok('10 判子の時刻がそろう（1秒まで。読み込み直した画面と比べる）', Math.abs(st[0][0] - st[1][0]) < 1000 && !st[0][1] && !st[0][2], st);
  await snap(w, `${name}-end`);
  await snap(see, `${name}-end2`);
  const old = await q(w, () => window.__s.seed);
  for (const p of pages) await p.locator('#dock button:has-text("もう一回"), #controls button:has-text("もう一回")').first().click({ timeout: 8000 });
  ok('11 もう一回で始まる', await waitFor(w, (v) => window.__s.seed !== v, old, 12000));
  const nx = await q(w, (on) => { const u = globalThis.__u(); return { key: String(u.key).split(':')[0] === String(window.__s.seed), on: !!u[on], shown: u.shown, k: window.__s.k, me: u.me === window.__o.me, hist: u.hist?.length ?? 0, pending: !!u.pending, count: !!u.count, fall: !!u.fall }; }, G.on);
  ok('12 もう一回の盤に、前の対局の動きが残らない', nx.key && !nx.on && nx.shown === nx.k && nx.me && !nx.hist && !nx.pending && !nx.count && !nx.fall, nx);
  const inf = { 席: seat, 押してから入るまで: mid[0]?.w - sitAt, 止まった時刻の差: lastOn(A) - lastOn(B), 入ってから止まるまで: lastOn(B) - mid[0]?.w, 動いた回数: n, 判子の差: st[0][0] - st[1][0] };
  say(inf);
  return inf;
}

/* ---------- 2 戦争とシーソーの盤 ---------- */
// 石取りの部屋の盤を借りて、決まった乱数の局面を描き、部品の位置・大きさ・見た目の指定を書き出す。SS_TAG=before で前の版（APP）の分を書き出しておくと、あとの版と比べる
async function ssSize(ctx) {
  const { ok } = ctx, tag = process.env.SS_TAG ?? 'after', out = {};
  const { host } = await lab(ctx, 'nim', { cpus: 1 });
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await waitFor(host, () => !!window.__s, null, 15000);
  await q(host, async () => {
    window.__GS = (await import(new URL('js/games/index.js', location.href).href)).GAMES;
    const orig = window.__G.render;
    window.__G.render = function (...a) { if (!window.__lent) return orig.apply(this, a); };
    window.__lent = true;
  });
  await ctx.sleep(5000); // 始まりの「スタート！」と名前の札が消えてから描く
  const draw = (id, scene) => q(host, ([id, scene]) => {
    const G = window.__GS[id], n = scene.n ?? 3, rules = { ...Object.fromEntries(G.settings.map((x) => [x.key, x.def])), ...scene.rules };
    let x = 12345; const rnd = Math.random; Math.random = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
    let s = G.init(n, 77, { rules });
    for (let i = 0; i < scene.k && !G.result(s); i++) { const p = G.turn(s); s = G.apply(s, { ...G.cpu(s, p), p }) ?? s; }
    if (scene.fall) for (let i = 0; i < 20 && !G.result(s); i++) { const open = [5, -5, 4, -4, 3, -3, 2, -2, 1, -1].filter((v) => !s.placed.some((e) => e.x === v)), y = open.filter((v) => Math.sign(v) === Math.sign(s.T || 1))[0] ?? open[0]; s = G.apply(s, { t: 'put', x: y, p: G.turn(s) }) ?? s; }
    Math.random = rnd;
    const board = document.getElementById('board');
    document.getElementById('screen-play').dataset.game = id;
    const o = { ...window.__o, me: G.turn(s) ?? 0, watching: false, canMove: !G.result(s), rules, names: ['あいうえおかきくけこ', 'さくら', 'まっくらなべ', 'D', 'E', 'F'].slice(0, n), cpu: [], sub: [], away: [], hidden: [], fresh: !!scene.fresh, onMove: () => 0 };
    G.render(board, s, o);
    if (scene.pick) document.querySelectorAll('#board .ss-hit')[scene.pick].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const anim = [...board.getAnimations({ subtree: true })].map((a) => `${a.animationName ?? a.transitionProperty}:${a.effect.getTiming().duration}:${a.effect.getTiming().delay}`).sort();
    board.getAnimations({ subtree: true }).forEach((a) => { try { a.finish(); } catch { a.cancel(); } });
    const PROPS = ['display', 'flexDirection', 'gap', 'margin', 'padding', 'color', 'fontSize', 'fontWeight', 'backgroundColor', 'fill', 'stroke', 'borderTopWidth', 'borderTopColor', 'borderRadius', 'opacity', 'transform', 'transformOrigin', 'textAlign', 'touchAction', 'cursor'];
    const top = board.getBoundingClientRect();
    const all = [board, ...board.querySelectorAll('*')].map((e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return [e.tagName, (e.getAttribute('class') ?? '').replace(/^board ssw?$/, 'board'), ...[b.left, b.top - top.top, b.width, b.height].map((v) => Math.round(v * 100) / 100), PROPS.map((k) => c[k]).join('|')].join(' '); });
    return { width: top.width, anim, all };
  }, [id, scene]);
  const scenes = {
    'seesaw-play': ['seesaw', { k: 3 }], 'seesaw-pick': ['seesaw', { k: 3, pick: 2 }], 'seesaw-new': ['seesaw', { k: 4, fresh: true, rules: { next: true, pass: true, heavy: true, games: 3 } }], 'seesaw-7': ['seesaw', { k: 5, n: 6, rules: { size: 7 } }], 'seesaw-fall': ['seesaw', { k: 1, fall: true, fresh: true }],
    'sensou-play': ['sensou', { k: 3, n: 4 }], 'sensou-6': ['sensou', { k: 2, n: 6 }],
  };
  for (const [size, w, h] of [['pc', 1280, 900], ['iphone', 390, 844], ['w320', 320, 640], ['yoko', 734, 342]]) {
    await host.setViewportSize({ width: w, height: h });
    await ctx.sleep(300);
    for (const [name, [id, scene]] of Object.entries(scenes)) {
      out[`${size} ${name}`] = await draw(id, scene);
      if (size === 'pc' || (size === 'iphone' && /play|fall/.test(name))) { await ctx.sleep(120); await host.locator('#board').screenshot({ path: path.join(OUT, `${name}-${size}-${tag}.png`) }); }
    }
  }
  fs.writeFileSync(path.join(OUT, `ss-${tag}.json`), JSON.stringify(out, null, 1));
  const W = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.width]));
  say(W);
  ok('1 戦争の盤が、PC で 600px', W['pc sensou-play'] === 600 && W['pc sensou-6'] === 600, W);
  ok('2 シーソーの盤は、PC で 560px・部品の間が 12px', W['pc seesaw-play'] === 560 && Object.entries(out).filter(([k]) => k.includes('seesaw')).every(([, v]) => v.all[0].includes(' flex|column|12px|')), Object.entries(out).filter(([k]) => k.includes('seesaw')).map(([k, v]) => [k, v.all[0].slice(0, 90)]));
  ok('3 シーソーの動き（板が傾く・重りが落ちる・落ちたとき）の指定が残る', /ss-tilt/.test(out['pc seesaw-new'].anim) && /ss-drop/.test(out['pc seesaw-new'].anim) && /ss-off/.test(out['pc seesaw-fall'].anim), [out['pc seesaw-new'].anim, out['pc seesaw-fall'].anim]);
  const was = path.join(OUT, 'ss-before.json');
  if (tag === 'after' && fs.existsSync(was)) {
    const B = JSON.parse(fs.readFileSync(was, 'utf8')), diff = Object.keys(out).filter((k) => JSON.stringify(out[k]) !== JSON.stringify(B[k]));
    say({ 前の版と違う場面: diff });
    ok('4 シーソーは、どの幅・どの場面でも前の版と同じ（位置・大きさ・色・動き）。戦争は、600px まで広げられる PC と横向きだけ変わる', diff.join() === 'pc sensou-play,pc sensou-6,yoko sensou-play,yoko sensou-6', diff.map((k) => [k, out[k].all.map((x, i) => [x, B[k].all[i]]).filter(([a, b]) => a !== b)[0]]));
  }
  return W;
}

/* ---------- 3 エアホッケーの時間切れ ---------- */
const HK = ['  function onlineRestart() {', '  globalThis.__hk = { net, get st() { return st; }, get T() { return T; }, get limit() { return limit; }, get replay() { return replay; }, dv: () => (online ? driven() : []), up: setTimeUp, dir: (s) => seatDir(s, T.geo) };\n  function onlineRestart() {'];
// 席 s のゴールの線の near 手前に、速さ v でゴールへ向かうパック i を置く（back = 描く位置の遅れ）。残り left 秒にしてから、stall ミリ秒 画面を止める。1つの命令の中でする（間にコマが入ると、置く前に時間が切れる）
const hkSet = (p, list, s, { left, stall = 0, lost = null }) => q(p, ([list, s, left, stall, lost]) => {
  const { st, T, net, limit } = globalThis.__hk;
  if (lost) st.lost.splice(0, st.lost.length, ...lost);
  st.pause = 0;
  for (const [i, near, v, back = 0] of list) {
    const u = T.geo ? globalThis.__hk.dir(s) : { x: 0, y: s ? -1 : 1 }, at = T.geo ? { x: u.x * (T.geo.A - near), y: u.y * (T.geo.A - near) } : { x: T.w / 2, y: s ? near : T.h - near };
    Object.assign(st.pucks[i], { x: at.x - u.y * (0.09 - i * 0.18), y: at.y + u.x * (0.09 - i * 0.18), vx: u.x * v, vy: u.y * v, ox: -u.x * back, oy: -u.y * back, goal: undefined, wait: 0 }); // 守るマレット（まん中）の横
    if (net) { net.owners[i] = s; net.pred[i] = null; net.handed[i] = -1; }
  }
  if (left !== null) st.played = limit - left;
  for (const t = performance.now(); performance.now() - t < stall;);
  return st.lost.slice();
}, [list, s, left, stall, lost]);
const hkEnd = (pages) => Promise.all(pages.map((p) => q(p, () => { const { st } = globalThis.__hk; return { 失点: st.lost.slice(), 順: st.over?.rank?.join() ?? null, 時間切れ: !!st.timeUp }; })));
const alike = (L) => L.every((x) => JSON.stringify(x) === JSON.stringify(L[0]));
async function hkRoom(ctx, rules, n = 2) {
  const r = await lab(ctx, 'hockey', { rules: ['time=60', ...rules], edit: HK });
  const g = await r.enter(LONG[1]);
  await r.ready(g);
  await r.host.click('#dock button:has-text("始める"):not([disabled])');
  const pages = [r.host, g];
  ctx.ok('前提: どの画面でも試合が始まった', (await Promise.all(pages.map((p) => waitFor(p, (n) => globalThis.__hk?.net?.started === true && globalThis.__hk.st.lost.length === n, n, 25000)))).every(Boolean));
  await ctx.sleep(1200);
  return { r, pages, g, s: (await q(g, () => globalThis.__hk.dv()))[0] };
}
async function hkSlow(ctx) {
  const { ok, sleep } = ctx, two = process.env.PROBE_CHECK === 'hk-slow2', n = process.env.PROBE_CHECK === 'hk-slow4' ? 4 : 2;
  const { pages, g, s } = await hkRoom(ctx, [...(two ? ['pucks=2'] : []), ...(n > 2 ? ['players=4'] : [])], n);
  const own = Array(n).fill(4); own[s] = two ? 2 : 3;
  for (const p of pages) await q(p, (v) => { const { st } = globalThis.__hk; st.lost.splice(0, st.lost.length, ...v); }, own);
  // 残り0.04秒で、0.01 手前から速さ3（0.003秒で入る）。画面は 0.12秒止まる（1コマで進む時間は 0.05秒まで）。パック2つでは、もう1つは 0.13 手前（0.043秒で入る＝時間切れのあと）
  await hkSet(g, two ? [[0, 0.01, 3], [1, 0.13, 3]] : [[0, 0.01, 3]], s, { left: two ? 0.02 : 0.04, stall: 120, lost: own });
  await sleep(1500);
  const end = await hkEnd(pages), want = own.slice(); want[s]++;
  ok('1 時間が切れる前に入ったパックは、止まったコマの中でも1点になる（どの画面でも同じ。2回入らない）', alike(end) && end[0].失点.join() === want.join() && end[0].時間切れ, { end, want });
  if (two) ok('2 時間切れのあとに入ったパックは点にならず、決着している', end[0].順 !== null, end);
  else if (n === 2) {
    ok('2 同点なので、延長に入っている', end[0].順 === null, end);
    await sleep(600);
    await hkSet(g, [[0, 0.01, 3]], s, { left: null });
    await sleep(1200);
    const e2 = await hkEnd(pages);
    ok('3 延長の次の1点で決着する（どの画面でも同じ）', alike(e2) && e2[0].失点[s] === 5 && e2[0].順 !== null, e2);
  } else ok('2 4人: 失点のいちばん少ない人が1人に決まらなければ、延長に入っている', end[0].順 === null, end);
  return { s, end };
}
async function hkLate(ctx) {
  const { ok, sleep } = ctx, { pages, g, s } = await hkRoom(ctx, []);
  const win = process.env.PROBE_CHECK === 'hk-late-win', own = [4, 4]; own[s] = win ? 1 : 3;
  for (const p of pages) await q(p, (v) => { const { st } = globalThis.__hk; st.lost.splice(0, 2, ...v); }, own);
  await hkSet(g, [[0, 0.01, 3, 0.87]], s, { left: 30, lost: own });
  const got = await q(g, () => new Promise((done) => { const t0 = performance.now(); const f = () => { const { st, up } = globalThis.__hk; if (st.pucks[0].goal !== undefined) { const v = st.lost.slice(); up(); done(v); } else if (performance.now() - t0 > 1000) done(null); else setTimeout(f, 5); }; f(); }));
  ok('前提: 入ったパックが、描いたパックが口へ着くのを待っていた', got && got.join() === own.join(), got);
  if (win) {
    const rep = await q(g, () => !!globalThis.__hk.replay);
    await sleep(1500);
    const end = await hkEnd(pages), want = own.slice(); want[s]++;
    ok('3 点の差があるときは、その失点も入って決着する（どの画面でも同じ）', alike(end) && end[0].失点.join() === want.join() && end[0].順 !== null, end);
    ok('4 決着の画面に、いまの失点の流し直しを重ねない', rep === false, rep);
    return end;
  }
  await sleep(1500);
  const end = await hkEnd(pages);
  ok('1 待っている間に時間切れの知らせが届いても、その失点が入り、同点の延長になる（どの画面でも同じ）', alike(end) && end[0].失点.join() === '4,4' && end[0].時間切れ && end[0].順 === null, end);
  await hkSet(g, [[0, 0.5, 0.1]], s, { left: null });
  await sleep(1200);
  const e2 = await hkEnd(pages);
  ok('2 同じパックで2点入らない', alike(e2) && e2[0].失点.join() === '4,4', e2);
  return end;
}
// 同じ画面の CPU 戦（部屋を作らずに mount を直に呼ぶ）
async function hkCpu(ctx) {
  const { ok } = ctx, { host } = await lab(ctx, 'hockey', { edit: HK });
  const v = await q(host, async () => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href), box = document.createElement('div'), out = {};
    document.body.append(box);
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    for (const [name, near] of [['切れる前に入る', 0.01], ['切れたあとに入る', 0.13]]) {
      localStorage.setItem('hockey-prefs', JSON.stringify({ time: 60 }));
      box.replaceChildren();
      const live = GAMES.hockey.mount(box, { mode: 'cpu', status: document.createElement('div'), me: null, names: null, rules: {} });
      await wait(100);
      [...box.querySelectorAll('button')].find((b) => /始め|スタート/.test(b.textContent))?.click();
      await wait(900);
      const h = globalThis.__hk, { st, T } = h;
      if (!h.limit) { out[name] = { limit: h.limit, html: box.textContent.slice(0, 200) }; live?.destroy?.(); continue; }
      st.lost.splice(0, 2, 3, 4);
      st.pause = 0;
      Object.assign(st.pucks[0], { x: T.w / 2 + 0.12, y: T.h - near, vx: 0, vy: 3 });
      st.played = h.limit - 0.02;
      for (const t = performance.now(); performance.now() - t < 120;);
      await wait(2000); // ゴールのあと止まっている間は、時計も止まっている
      out[name] = { 失点: h.st.lost.slice(), 時間切れ: h.st.timeUp, 順: h.st.over?.rank?.join() ?? null };
      live?.destroy?.();
    }
    return out;
  });
  ok('1 時間が切れる前に入ったパックは点になる（同点の延長）', v.切れる前に入る.失点?.join() === '4,4' && v.切れる前に入る.時間切れ && v.切れる前に入る.順 === null, v);
  ok('2 切れたあとに入るパックは点にならず、決着する', v.切れたあとに入る.失点?.join() === '3,4' && v.切れたあとに入る.順 !== null, v);
  return v;
}
