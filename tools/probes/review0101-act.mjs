// 2027-01-01 の直しを別の目で読み返して見つかった、アクションのゲームの不具合の確かめ（tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/review0101-act.mjs [名前 …]（直した写しで流すとき: APP=<フォルダ> を付ける）
//   hk-fast       … エアホッケー: 位置を直したばかりのパックがそのままゴールへ入るとき、台の途中で消えず、1コマで飛びもせずに口まで描かれる。間に合わないほど近いときも、流し直しはゴールの口で終わる
//   hk-last・hk-time … エアホッケー: 描いたパックが口へ着くのを待つ間も、決着の1点と、時間切れの間ぎわの失点を数え落とさず、全部の画面で同じ点・同じ結果になる
//   hk-pale       … エアホッケーのパック2つ: 流し直しの ◀◀ が、暗くしない明るい地の上でも見える（濃い縁がある）。続けて入った2つのパックは、2つとも失点になる
//   chicken-join  … チキンレース: 回の途中から開いた画面で、もう止まっている人の車が、初めから止まった所に見える
//   targets-start … 的の早押し: 「スタート！」で盤が作り直されても、的の場が跳ねない（390x844・430x932）
//   strike-end    … ストラックアウトの結果: 横向き（734x342）では「◯◯の勝ち！」の見出しが見え、縦向き（390x664）では見出しも的の下までも見え、低い縦向き（375x553）では見出しの所まで戻る
//   low-yuki・low-danmaku・low-keshi … 雪合戦・弾幕回避・消しゴム落とし: 盤の下のふちにいる人の名前が切れない（雪合戦は、「◯◯の雪玉！」の帯も名前に重ならない）
// チキンレースの「順番に走る」で落ちきる前に番が替わる件は tools/probes/unverified-0101-g8.mjs の chicken-turn。壊す確認の計画は tools/break-plans/review0101-act.json。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const app = process.env.APP ? ['--app', process.env.APP] : [];
const g = (n) => ['--guests', String(n), ...app], r = (...x) => x.flatMap((v) => ['--rule', v]);
const NIM = { game: 'nim', args: [...g(0), '--cpus', '1'], max: 75 }; // 自分の番で止まる石取りの部屋に、ほかの遊びを描く
export const checks = {
  'hk-fast': { game: 'hockey', args: g(1), max: 90 },
  'hk-last': { game: 'hockey', args: g(1), max: 75 },
  'hk-time': { game: 'hockey', args: [...g(1), ...r('time=60')], max: 75 },
  'hk-pale': { game: 'hockey', args: [...g(1), ...r('pucks=2')], max: 75 },
  'chicken-join': NIM,
  'targets-start': { game: 'targets', args: [...g(0), '--cpus', '1'], max: 75 },
  'strike-end': { game: 'strike', args: [...g(0), '--cpus', '1'], max: 75 },
  'low-yuki': { game: 'yuki', args: [...g(1), ...r('lives=5', 'walls=0', 'time=120')], max: 90 },
  'low-danmaku': { game: 'danmaku', args: [...g(1), ...r('level=easy', 'lives=3')], max: 75 },
  'low-keshi': { game: 'keshigomu', args: [...g(0), '--cpus', '2'], max: 75 },
};
export default kit({ 'hk-fast': hkFast, 'hk-last': hkLast, 'hk-time': hkTime, 'hk-pale': hkPale, 'chicken-join': chickenJoin, 'targets-start': targetsStart, 'strike-end': strikeEnd, 'low-yuki': lowYuki, 'low-danmaku': lowDanmaku, 'low-keshi': lowKeshi });

const who = (i) => (i ? `ゲスト${i}` : 'ホスト');
const round = (v, n = 2) => (Array.isArray(v) ? v.map((x) => round(x, n)) : typeof v === 'number' ? +v.toFixed(n) : v);
// 読み込むファイルの行を差し替えてから、部屋に入ったまま全員の画面を読み込み直す。files = { 'js/games/x.js': [[前, 後], …] }（前は、そのファイルにちょうど1か所）
async function hook(ctx, files) {
  for (const p of ctx.pages) {
    for (const [f, pairs] of Object.entries(files)) await p.route(`**/${f}*`, async (rt) => {
      const res = await rt.fetch();
      let t = await res.text();
      for (const [a, b] of pairs) { if (t.split(a).length !== 2) throw new Error(`差し替える行が1つでない: ${a}`); t = t.replace(a, () => b); }
      await rt.fulfill({ response: res, body: t });
    });
    await p.reload();
    await p.waitForSelector('#screen-play:not([hidden])', { timeout: 15000 });
    await ctx.sleep(1200);
  }
  await ctx.host.waitForSelector('#dock button:has-text("始める")', { timeout: 15000 });
}

/* ---------- エアホッケー ---------- */
const HK = { 'js/games/hockey.js': [['  function onlineRestart() {', '  globalThis.__hk = { net, get st() { return st; }, get T() { return T; }, dv: () => driven(), toScreen, get replay() { return replay; } };\n  function onlineRestart() {']] };
async function hkGo(ctx) {
  await hook(ctx, HK);
  await startGame(ctx);
  const st = await Promise.all(ctx.pages.map((p) => waitFor(p, () => globalThis.__hk?.net?.started === true, null, 25000)));
  ctx.ok('前提: どの画面でも試合が始まった', st.every(Boolean), st);
  await ctx.sleep(1200);
  return Promise.all(ctx.pages.map((p) => q(p, () => globalThis.__hk.dv())));
}
// パック i を席 s の陣地へ渡し、その席の画面が持ち主になるのを待つ
async function hkGive(ctx, page, s, i = 0) {
  for (const p of ctx.pages) await q(p, ([s, i]) => { const { st, T, net, dv } = globalThis.__hk; if (net.owners[i] === s || !dv().includes(net.owners[i])) return; Object.assign(st.pucks[i], { x: T.home(s).x + i * 0.25, y: s ? 0.5 : T.h - 0.5, vx: 0, vy: 0 }); }, [s, i]);
  return waitFor(page, ([s, i]) => globalThis.__hk.net.owners[i] === s, [s, i], 8000);
}
// 席 s の画面で、届いた位置に直したところを作る: 計算の位置はゴールの線の near 手前から速さ v でゴールへ。描く位置はそこから back 手前（打った人のいるほう）。
// ゴールまでに描いた位置の、線からの残り（left）・1コマで動いた一番長い長さ（jump。描き替えが 25ms より空いたコマは除く）と、流し直しの終わりの残り（end）を返す（台の幅を 1 とする）
// left = 時間切れまでの残り（秒）。置くのと同じ命令の中で決める（別の命令にすると、その間のコマで時間が切れ、置く前に終わることがあった。2027-01-02）
const shoot = (p, s, near, v, back, left = null) => q(p, async ([s, near, v, back, left]) => {
  const h = globalThis.__hk, { st, T } = h, sg = s ? -1 : 1, line = s ? 0 : T.h, lost = st.lost[s], L = [], R = [];
  Object.assign(st.pucks[0], { x: T.w / 2 + 0.12, y: line - sg * near, vx: 0, vy: sg * v, ox: 0, oy: -sg * back });
  if (left !== null) st.played = 60 - left;
  const t0 = performance.now();
  await new Promise((done) => {
    let was = t0;
    const f = () => {
      const now = performance.now(), u = h.st.pucks[0];
      if (h.st.lost[s] === lost) L.push([now - was, (line - u.y - (u.oy ?? 0)) * sg]);
      else if (h.replay && !R.length) R.push(...h.replay.frames.map((x) => (line - x.p[0][1]) * sg));
      was = now;
      if (now - t0 > 1200) done(); else requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  return { ゴールした: h.st.lost[s] === lost + 1, コマ: L.length, 残り: L.at(-1)?.[1], 一番長い1コマ: Math.max(0, ...L.slice(1).filter((x) => x[0] < 25).map((x) => L[L.indexOf(x) - 1][1] - x[1])), 流し直しのコマ: R.length, 流し直しの終わり: R.at(-1) ?? null };
}, [s, near, v, back, left]);
async function hkFast(ctx) {
  const { pages, ok, sleep, shot } = ctx, dv = await hkGo(ctx), out = [];
  // [場面, ゴールまで, 速さ, 描く位置の遅れ, 描いた残りの上限（失点の1コマ前。速めて寄せるのは1コマ 0.18 まで）]。2つ目は追いつく時間が無いほど近く（0.03秒）、3つ目は届いたときにはもう入っている
  for (const [n, [label, near, v, back, max]] of [['0.15秒前に届いた', 0.45, 3, 1, 0.08], ['0.03秒前に届いた', 0.1, 3, 0.7, 0.3], ['入ってから届いた', 0.01, 3, 0.87, 0.3]].entries()) {
    for (const [i, p] of pages.entries()) {
      const s = dv[i][0];
      ok(`前提: ${label}: ${who(i)}の陣地にパックがある`, await hkGive(ctx, p, s));
      await sleep(900); // 流し直しの 0.7秒に、置き直したときの飛びを入れない
      const w = round(await shoot(p, s, near, v, back));
      if (n) await shot(p, `hk-fast-${i}`);
      out.push({ 場面: label, 画面: who(i), ...w });
      ok(`前提: ${label} ${who(i)}: ゴールに入る`, w.ゴールした && w.コマ >= 1, w);
      ok(`1 ${label} ${who(i)}: パックがゴールの口の近くまで描かれ、1コマで台の幅の4分の1より長く飛ばない`, w.残り <= max && w.一番長い1コマ <= 0.25, w);
      ok(`3 ${label} ${who(i)}: 失点になるまで、長く待たせない`, w.コマ <= near / v / 0.016 + (n ? 9 : 4), w); // 0.87 手前からでも5コマほど
      ok(`2 ${label} ${who(i)}: 流し直しが、ゴールの口で終わる`, w.流し直しのコマ > 8 && Math.abs(w.流し直しの終わり) <= 0.1, w);
      await sleep(1600); // 止まっている間と、次の打ち合いの始まり
    }
  }
  return out;
}
// 全部の画面の失点・決着・時間切れ
const hkEnd = (ctx) => Promise.all(ctx.pages.map((p) => q(p, () => { const { st } = globalThis.__hk; return { 失点: st.lost.slice(), 順: st.over?.rank?.join() ?? null, 時間切れ: !!st.timeUp }; })));
const same = (L) => L.every((x) => JSON.stringify(x) === JSON.stringify(L[0]));
// あと1点で決着する所で、届いたときにはもう入っているパック
async function hkLast(ctx) {
  const { pages, ok, sleep, shot, guests: [g] } = ctx, dv = await hkGo(ctx), s = dv[1][0];
  ok('前提: ゲストの陣地にパックがある', await hkGive(ctx, g, s));
  for (const p of pages) await q(p, (s) => { const { st } = globalThis.__hk; st.lost[s] = 6; st.lost[1 - s] = 4; }, s);
  await sleep(900);
  const w = round(await shoot(g, s, 0.01, 3, 0.87));
  await sleep(1200);
  const end = await hkEnd(ctx);
  await shot(g, 'hk-last');
  ok('1 決着の1点でも、パックがゴールの口の近くまで描かれてから決まる', w.ゴールした && w.残り <= 0.3, w);
  ok('2 全部の画面で、同じ点・同じ結果で終わる', same(end) && end[0].失点[s] === 7 && !!end[0].順, end);
  return { w, end };
}
// 残り0.05秒で入る: 待っている間に時間切れになって、点が消えない（4対4の同点になって延長に入る）
async function hkTime(ctx) {
  const { pages, ok, sleep, guests: [g] } = ctx, dv = await hkGo(ctx), s = dv[1][0];
  ok('前提: ゲストの陣地にパックがある', await hkGive(ctx, g, s));
  for (const p of pages) await q(p, (s) => { const { st } = globalThis.__hk; st.lost[s] = 3; st.lost[1 - s] = 4; }, s);
  await sleep(900);
  const w = round(await shoot(g, s, 0.01, 3, 0.87, 0.05));
  await sleep(1200);
  const end = await hkEnd(ctx);
  ok('1 時間切れの間ぎわの失点も数えて、同点の延長に入る（全部の画面で同じ）', same(end) && end[0].失点.join() === '4,4' && end[0].時間切れ && end[0].順 === null, { w, end });
  return { w, end };
}
async function hkPale(ctx) {
  const { pages, ok, sleep, shot } = ctx, dv = await hkGo(ctx), [g] = ctx.guests, s = dv[1][0];
  ok('前提: パックが2つある', (await q(g, () => globalThis.__hk.st.pucks.length)) === 2);
  await q(g, () => {
    const P = CanvasRenderingContext2D.prototype, { fillText } = P;
    window.__mark = null;
    P.fillText = function (t, x, y, ...m) {
      const v = fillText.call(this, t, x, y, ...m);
      if (t === '◀◀') { const d = window.devicePixelRatio, h = parseFloat(/(\d+)px/.exec(this.font)[1]), w = this.measureText(t).width, D = this.getImageData((x - 3) * d, (y - h) * d, (w + 6) * d, h * 1.3 * d).data, L = []; for (let i = 0; i < D.length; i += 4) L.push(0.2126 * D[i] + 0.7152 * D[i + 1] + 0.0722 * D[i + 2]); window.__mark = { 白い点: L.filter((v) => v > 245).length, 濃い点: L.filter((v) => v < 150).length, 点: L.length, 暗くした: globalThis.__hk.replay?.dim }; }
      return v;
    };
  });
  ok('前提: ゲストの陣地にパックがある', await hkGive(ctx, g, s));
  await sleep(900);
  const w = await shoot(g, s, 0.45, 3, 0);
  await shot(g, 'hk-pale');
  const m = await q(g, () => window.__mark);
  ok('前提: ゴールに入り、暗くしない流し直しが出た', w.ゴールした && !!m && m.暗くした === false, { w, m });
  ok('1 印のまわりに濃い縁があり、明るい地の上でも見分けられる', m.濃い点 > m.点 * 0.08 && m.白い点 > m.点 * 0.03, m);
  // 2つ続けて入るパック: 先に入って、描いたパックが口へ着くのを待っている方が、後ろの方を弾き返さない
  await sleep(1600);
  ok('前提: ゲストの陣地にパックが2つある', (await hkGive(ctx, g, s)) && (await hkGive(ctx, g, s, 1)));
  const two = await q(g, async (s) => {
    const { st, T } = globalThis.__hk, sg = s ? -1 : 1, line = s ? 0 : T.h, x = T.w / 2 + 0.12, was = st.lost[s];
    Object.assign(st.pucks[0], { x, y: line - sg * 0.01, vx: 0, vy: sg * 3, ox: 0, oy: -sg * 0.87 });
    Object.assign(st.pucks[1], { x, y: line - sg * 0.16, vx: 0, vy: sg * 3, ox: 0, oy: 0 });
    await new Promise((r) => setTimeout(r, 350));
    return st.lost[s] - was;
  }, s);
  ok('2 続けて入った2つのパックは、2つとも失点になる', two === 2, two);
  return { m, two };
}

/* ---------- 石取りの盤を借りて描く ---------- */
async function lend(ctx) {
  await grabState(ctx.host, 'nim'); await startGame(ctx);
  await waitFor(ctx.host, () => !!window.__s, null, 20000);
  await ctx.sleep(2500); // 始まりの「スタート！」が消えてから
  await q(ctx.host, async () => {
    const at = (f) => import(new URL(f, location.href).href);
    window.__G = (await at('js/games/index.js')).GAMES; window.__P = await at('js/games/party.js');
    const orig = window.__G.nim.render;
    window.__G.nim.render = function (...a) { if (!window.__lent) return orig.apply(this, a); };
    window.__lent = true;
  });
}
async function chickenJoin(ctx) {
  const { host, ok, shot } = ctx;
  await lend(ctx);
  const v = await q(host, async () => {
    const G = window.__G.chicken, rules = Object.fromEntries(G.settings.map((x) => [x.key, x.def])), put = (s, m) => G.apply(s, m) ?? s;
    let s = G.init(3, 77, { rules }); s = put(s, { p: -1, ...G.referee(s).move });
    const T = s.rs[0].T; s = put(s, { p: 1, t: 'brake', q: 0, ms: Math.round(T * 0.5) });
    // 崖に着く少し前に開いた（ホストの時計をもらう）。2人目だけ、もう止まっている
    window.__P.lendClocks([[`chicken:${s.seed}:0`, 1200 + T - 200]]);
    const o = { ...window.__o, me: -1, watching: true, canMove: false, rules, names: ['ホスト', 'とまった人', 'はしる人'], cpu: [], sub: [], away: [], hidden: [], fresh: false, onMove: () => 0 };
    document.getElementById('screen-play').dataset.game = 'chicken';
    G.render(document.getElementById('board'), s, o);
    const L = [], t0 = performance.now(), lane = document.querySelectorAll('#board .ck-lane')[1], car = lane.querySelector('.ck-car');
    await new Promise((done) => { const f = () => { const a = lane.getBoundingClientRect(), c = car.getBoundingClientRect(); L.push([Math.round(performance.now() - t0), Math.round(((c.right - a.left - 48) / (a.width - 48)) * 1120) / 10, Number(car.style.opacity)]); if (performance.now() - t0 > 900) done(); else requestAnimationFrame(f); }; f(); });
    const { posAt, farAt, LATE_MS, D } = await import(new URL('js/games/chicken.js', location.href).href), x = s.rs[0];
    // 途中から開いた画面の時計が踏んだ時刻より前でも、車は 0 から前へだけ進む（崖を過ぎてから踏んだ人は、そのまま落ちる）
    const odd = [];
    for (const tb of [0.3, 0.9, 1.05, 1.5].map((k) => Math.round(k * x.T))) for (let t = 0, was = 0; t < x.T + 3000; t += 50) { const m = farAt(x, tb, t, tb); if (!(m >= was - 0.01) || m < 0 || m > posAt(x, null, t) + 0.01) odd.push([tb, t, Math.round(m)]); was = m; }
    return { おかしな位置: odd.slice(0, 4), おかしな数: odd.length, 崖で待つms: LATE_MS, 崖: D, 止まった所: Math.round(posAt(s.rs[0], s.brakes[1], 99999) * 10) / 10, 初め: L[0], 一番先: Math.max(...L.map((x) => x[1])), 一番うすい: Math.min(...L.map((x) => x[2])), 終わり: L.at(-1), コマ: L.length, もう1台の先: Math.round(document.querySelectorAll('#board .ck-lane')[2].querySelector('.ck-car').getBoundingClientRect().right) };
  });
  await shot(host, 'chicken-join');
  ok('前提: 1秒ほど描き続けた', v.コマ > 20, v);
  ok('1 もう止まっている車が、初めのコマから止まった所にあり、崖の先へ行かず、うすくもならない', Math.abs(v.初め[1] - v.止まった所) < 1 && v.一番先 < v.止まった所 + 1 && v.一番うすい === 1 && Math.abs(v.終わり[1] - v.止まった所) < 1, v);
  ok('2 時計が踏んだ時刻より前の画面でも、車は 0 から前へだけ進む', v.おかしな数 === 0, v);
  return v;
}

/* ---------- 的の早押し ---------- */
async function targetsStart(ctx) {
  const { host, ok, sleep, shot } = ctx, out = {};
  await grabState(host, 'targets');
  await q(host, async () => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href), R = GAMES.targets.render;
    window.__jump = [];
    GAMES.targets.render = function (root, s, ...a) {
      const top = () => { const f = document.querySelector('#board .tg-field'); return f ? Math.round(f.getBoundingClientRect().top * 10) / 10 : null; }, was = top(), v = R.call(this, root, s, ...a);
      queueMicrotask(() => window.__jump.push({ phase: s.phase, 前: was, 直後: top() })); // 描き直しが全部済んだ直後（送り直すより前）の場所
      return v;
    };
  });
  for (const [w, h] of [[390, 844], [430, 932]]) {
    const k = `${w}x${h}`;
    await host.setViewportSize({ width: w, height: h });
    if (out['390x844']) { await host.click('#dock button:has-text("もう一回")').catch(() => {}); } else await startGame(ctx);
    ok(`前提: ${k}: 準備の画面が出る`, await waitFor(host, () => window.__s?.phase === 'ready' && !!document.querySelector('#board .tg-count'), null, 20000));
    await sleep(600);
    await q(host, () => { window.__jump = []; });
    ok(`前提: ${k}: 始まる`, await waitFor(host, () => window.__s?.phase === 'play', null, 9000));
    await sleep(300);
    const L = (await q(host, () => window.__jump)).filter((x) => x.前 !== null), at = L.filter((x) => x.phase === 'play')[0];
    await shot(host, `targets-${k}`, { full: false });
    out[k] = { at, いま: await q(host, () => Math.round(document.querySelector('#board .tg-field').getBoundingClientRect().top * 10) / 10) };
    ok(`1 ${k}: 「スタート！」で作り直した直後も、的の場が動かない（2px まで）`, !!at && Math.abs(at.直後 - at.前) <= 2, out[k]);
    if (k === '390x844') ok('前提: 終わる', await waitFor(host, () => window.__s?.phase === 'end' && !!document.querySelector('#dock button'), null, 60000));
  }
  return out;
}

/* ---------- ストラックアウト ---------- */
async function strikeEnd(ctx) {
  const { host, ok, sleep, shot } = ctx, out = {};
  await grabState(host, 'strike');
  await q(host, () => { const G = window.__G, R = G.referee; G.referee = function (s) { return s.phase === 'play' ? { key: 'probe-close', ms: 3500, move: { t: 'close' } } : R.call(this, s); }; }); // 投げ終わりを待たずに結果へ
  const see = () => q(host, () => { const b = (e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom].map(Math.round); }; return { 送り: Math.round(scrollY), 見出し: b(document.querySelector('#status .status-main')), 的: b(document.querySelector('#board canvas')) }; });
  for (const [w, h] of [[734, 342], [390, 664], [375, 553]]) {
    const k = `${w}x${h}`;
    await host.setViewportSize({ width: w, height: h });
    if (out['734x342']) await host.click('#dock button:has-text("もう一回")'); else await startGame(ctx);
    ok(`前提: ${k}: 始まる`, await waitFor(host, () => window.__s?.phase === 'play' && !!document.querySelector('#board canvas'), null, 20000));
    await sleep(900);
    const play = await see();
    ok(`前提: ${k}: 結果になる`, await waitFor(host, () => window.__s?.phase === 'end' && [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('もう一回')), null, 20000));
    await sleep(1200);
    const end = await see();
    await shot(host, `strike-${k}`, { full: false });
    out[k] = { play, end };
    if (w > h) ok('1 横向き: 結果の見出しが画面の中に見える', play.送り > 50 && end.見出し[0] >= 0 && end.見出し[1] <= h, out[k]);
    else if (h > 600) ok('2 縦向き: 結果になっても、的が下まで見え、見出しも見える（頭まで戻さない）', play.送り > 20 && end.送り > 20 && end.的[1] <= h && end.見出し[0] >= 0, out[k]);
    else ok('3 縦向きの低い画面: 結果の見出しが見える所まで戻る', play.送り > 200 && end.見出し[0] === 8, out[k]);
  }
  return out;
}

/* ---------- 下のふちの名前 ---------- */
// まん中寄せで書いた字の、上下の場所を書き留める
const armLow = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype, { fillText, fillRect } = P;
  window.__low = [];
  P.fillText = function (t, x, y, ...m) { if (this.textAlign === 'center' && this.canvas.isConnected) { const e = this.measureText(t), d = window.devicePixelRatio, a = new DOMMatrixReadOnly(this.getTransform()).a / d; window.__low.push({ t, x: x * a, 上: (y - e.actualBoundingBoxAscent) * a, 下: (y + e.actualBoundingBoxDescent) * a, 幅: e.width * a, 高さ: this.canvas.clientHeight }); } return fillText.call(this, t, x, y, ...m); };
  P.fillRect = function (x, y, w, h) { if (this.fillStyle === '#e8590c') window.__low.push({ t: '帯', 上: y, 下: y + h, x: x + w / 2, 幅: w }); return fillRect.call(this, x, y, w, h); };
});
const lowOf = async (ctx, p, nm, ms = 400) => { await q(p, () => { window.__low = []; }); await ctx.sleep(ms); const L = (await q(p, () => window.__low)).filter((x) => x.t === nm); return L.length ? { 名前: nm, 数: L.length, 上: round(L.at(-1).上, 1), 下: round(L.at(-1).下, 1), 高さ: L.at(-1).高さ, 残り: round(Math.min(...L.map((x) => x.高さ - x.下)), 1) } : { 名前: nm, 数: 0, 残り: -1 }; };
async function lowYuki(ctx) {
  const { pages, host, ok, sleep, shot } = ctx, [g] = ctx.guests, out = {};
  await hook(ctx, { 'js/games/yuki.js': [['\nlet ui = null;\n', '\nlet ui = null;\nglobalThis.__yui = () => ui;\n']] });
  for (const p of pages) { await grabState(p, 'yuki'); await armLow(p); }
  await startGame(ctx);
  ok('前提: 撃ち合いが始まる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play' && !document.querySelector('.team-intro'), null, 20000)))).every(Boolean));
  const tap = async (p, u, v) => { const b = await p.locator('#board canvas').boundingBox(); await p.mouse.click(b.x + u * b.width, b.y + v * b.width); };
  await tap(host, 0.5, 1.29); await tap(g, 0.5, 1.29); // 自分の陣地のいちばん下（どちらの画面でも、自分の陣地が下）
  await sleep(2600);
  for (const [i, p] of pages.entries()) { out[who(i)] = await lowOf(ctx, p, 'あなた'); await shot(p, `low-yuki-${i}`); ok(`1 ${who(i)}: いちばん下に立った自分の名前が切れない`, out[who(i)].残り >= 0, out[who(i)]); }
  // ゲストが投げて、いちばん下にいるホストに当てる（ゲストの画面では、上のまん中）
  await q(host, () => { window.__low = []; });
  for (let k = 0; k < 4 && !(await q(host, () => window.__low.some((x) => x.t.endsWith?.('の雪玉！')))); k++) { await tap(g, 0.5, 0.035); await sleep(1500); }
  const L = await q(host, () => window.__low), band = L.filter((x) => x.t === '帯').at(-1), nm = L.filter((x) => x.t === 'あなた').at(-1);
  ok('前提: ホストの画面に「◯◯の雪玉！」の帯が出た', !!band && !!nm, { band, nm });
  out.帯 = { 帯: [round(band.上, 1), round(band.下, 1)], 名前: [round(nm.上, 1), round(nm.下, 1)] };
  ok('2 帯が、頭の上に出した名前に重ならない', band.下 <= nm.上 + 0.5 || band.上 >= nm.下 - 0.5, out.帯);
  return out;
}
async function lowDanmaku(ctx) {
  const { pages, ok, sleep, shot } = ctx, out = {};
  for (const p of pages) { await grabState(p, 'danmaku'); await armLow(p); }
  await startGame(ctx);
  for (const p of pages) await p.waitForSelector('#board canvas');
  await sleep(1200);
  for (const [i, p] of pages.entries()) { const b = await p.locator('#board canvas').boundingBox(); await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5); await p.mouse.move(b.x + b.width * (i ? 0.7 : 0.3), b.y + b.height * 0.998, { steps: 4 }); }
  await sleep(1200);
  for (const [i, p] of pages.entries()) { const v = (out[who(i)] = await lowOf(ctx, p, i ? 'ホスト' : 'ゲスト1')); await shot(p, `low-danmaku-${i}`); ok(`1 ${who(i)}の画面で、下のふちに寄ったもう1人の名前が切れない`, v.残り >= 0 && v.上 > v.高さ * 0.8, v); }
  return out;
}
async function lowKeshi(ctx) {
  const { host, ok, sleep, shot } = ctx, out = {};
  await hook(ctx, { 'js/games/keshigomu.js': [['function drawNames(g, k, order, at) {', 'function drawNames(g, k, order, at0) {\n  const at = (p) => { const v = at0(p); return v && globalThis.__edge ? [v[0], globalThis.__edge] : v; };']] });
  await grabState(host, 'keshigomu'); await armLow(host);
  await startGame(ctx);
  ok('前提: 始まって名前が出る', await waitFor(host, () => window.__low.some((x) => x.t === 'あなた'), null, 15000));
  for (const y of [1240, 1288]) {
    await q(host, (y) => { globalThis.__edge = y; }, y);
    await sleep(200);
    const v = (out[y] = await lowOf(ctx, host, 'あなた', 1200));
    await shot(host, `low-keshi-${y}`);
    ok(`1 机の下のふち（y=${y}）にいる人の名前が切れない`, v.数 > 0 && v.残り >= 0, v);
  }
  return out;
}
