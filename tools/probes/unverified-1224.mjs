// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-11-06 と 11-25 の演出の動きを、描き替えごとに書き留めて確かめる（2026-12-24。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1224.mjs [名前 …]（1本1分前後。続きから動くことは、動きの途中で盤を描き直させて見る）
//   turn-mm     … 神経衰弱: めくった札がくるっと返る・そろった2枚が名前の札へ飛ぶ
//   turn-bj     … ブラックジャック: 結果で親の札が順に返り、合計が1枚ずつ進む
//   turn-pk     … ポーカー: 見せ合いの札が順に返る
//   turn-db     … ダウト: 答え合わせの札が行の順に返り、返り切ってから判が出る（局面は手で作る）
//   mj-reveal   … 麻雀: 「ロン！」「ツモ！」の帯が右から左へ抜け、題・牌・役・点・矢印が順に出る
//   cut-one     … 技の名前の帯が続けて出ても、2つ重ならない
//   screen-fade … 画面の切り替え: 待合室 → 対局・対局 → ホーム
//   hanabi      … 打ち上げ花火: 玉が戻らずに昇り、開いた輪が広がる。描く重さと、描き直しで二重に描かないこと
//   cube-drop   … 立体四目並べの玉が柱の上から落ちる
//   kabe-up     … かべ置きレースの数え上がり
//   yaji-up     … 矢印の盤の数え上がり・数え下がり（かべ置きと同じ見方）
//   seri-open   … せりあいの数字が小さい順に開く
//   oogiri-open … 大喜利の答えが票の少ない順に開く
//   oni-path    … 鬼ごっこの通った道が1手ずつ出る
//   jinro-night … 人狼の夜に、画面がゆっくり暗くなる
// 壊す確認の計画は tools/break-plans/unverified-1224.json。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const g1 = ['--guests', '1'], c = (n) => ['--cpus', String(n)];
export const checks = {
  'turn-mm': { game: 'memory', args: g1, max: 90 },
  'turn-bj': { game: 'blackjack', args: [...g1, ...c(1)], max: 150 },
  'turn-pk': { game: 'poker', args: [...g1, ...c(1)], max: 90 },
  'turn-db': { game: 'doubt', args: g1, max: 90 },
  'cut-one': { game: 'yacht', args: g1, max: 90 },
  'mj-reveal': { game: 'mahjong', args: g1, max: 240 },
  'screen-fade': { game: 'reversi', args: g1, max: 90 },
  'hanabi': { game: 'hanabi', args: [...g1, ...c(6)], max: 90 },
  'cube-drop': { game: 'cube4', args: g1, max: 90 },
  'kabe-up': { game: 'kabe', args: g1, max: 90 },
  'yaji-up': { game: 'yajirushi', args: g1, max: 90 },
  'seri-open': { game: 'seri', args: [...g1, ...c(1)], max: 90 },
  'oogiri-open': { game: 'oogiri', args: ['--guests', '2'], max: 90 },
  'oni-path': { game: 'oni', args: [...g1, ...c(1)], max: 150 },
  'jinro-night': { game: 'jinro', args: ['--guests', '2'], max: 90 },
};
export default kit({
  'turn-mm': turnMm, 'turn-bj': turnBj, 'turn-pk': turnPk, 'turn-db': turnDb, 'mj-reveal': mjReveal, 'cut-one': cutOne, 'screen-fade': screenFade, hanabi,
  'cube-drop': cubeDrop, 'kabe-up': kabeUp, 'yaji-up': kabeUp, 'seri-open': seriOpen, 'oogiri-open': oogiriOpen, 'oni-path': oniPath, 'jinro-night': jinroNight,
});

/* ---------- 部品 ---------- */
// 描き替えごとに、選んだ物の見た目を window.__rec[名前] に書き留める。1件 = [時刻, [物ごとの { i（同じ親の何番目か）, x, y, w, op, m（transform）, aop（::after の濃さ）, dash, n（--kwn）, txt }]]
const record = (p, specs) => q(p, (specs) => {
  window.__rec = Object.fromEntries(Object.keys(specs).map((k) => [k, []]));
  const f = () => {
    const now = performance.now();
    for (const [k, sel] of Object.entries(specs)) {
      const L = window.__rec[k], es = [...document.querySelectorAll(sel)];
      if (!es.length || L.length > 5000) continue;
      L.push([now, es.map((e) => {
        const r = e.getBoundingClientRect(), s = getComputedStyle(e), M = s.transform === 'none' ? null : new DOMMatrixReadOnly(s.transform);
        return { i: [...e.parentElement.children].indexOf(e), x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, op: Number(s.opacity), m: M && [M.m11, M.m22, M.m41, M.m42], aop: Number(getComputedStyle(e, '::after').opacity), dash: parseFloat(s.strokeDashoffset), n: Number(s.getPropertyValue('--kwn')), fr: e.style.getPropertyValue('--from') + '>' + e.style.getPropertyValue('--to') + '>' + window.__s?.ply, txt: e.textContent };
      })]);
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}, specs);
const take = (p, k) => q(p, (k) => window.__rec[k].splice(0), k);
const clear = (p) => q(p, () => { for (const k in window.__rec) window.__rec[k].length = 0; });
const near = (a, b, d) => Math.abs(a - b) <= d;
const upTo = (L, eps = 0.01) => L.every((v, k) => !k || v >= L[k - 1] - eps); // 戻らない
const who = (i) => (i ? `ゲスト${i}` : 'ホスト');
// 盤を描き直させる（🔰 の切り替え。2回押して元に戻す）
const redraw = (p) => q(p, () => { const b = document.querySelector('#btn-beginner'); b.click(); b.click(); });
// 始める。fast なら CPU の間を詰める（見る物は決着や結果の動きなので、そこまでを短くする）
async function begin(ctx, { fast = false } = {}) {
  for (const p of ctx.pages) await grabState(p, ctx.game);
  if (fast) await q(ctx.host, () => { window.__G.cpuDelay = () => 60; });
  await startGame(ctx);
  for (const p of ctx.pages) ctx.ok('前提: 始まる', await waitFor(p, () => !!window.__o, null, 15000));
}
// ゲームの cpu() と同じ考え方の手を、その人の画面から1つ打つ
const autoMove = (p) => q(p, () => {
  const s = window.__s, o = window.__o, G = window.__G;
  if (!s || !o?.canMove || G.result(s)) return false;
  const m = G.cpu(s, o.me, { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) });
  if (m === null || m === undefined) return false;
  o.onMove(m);
  return true;
});
// 条件が立つまで、全員に手を打たせる
async function playUntil(ctx, cond, { every = 120, move = autoMove } = {}) {
  while (ctx.timeLeft() > 6000) {
    if (await cond()) return true;
    for (const p of ctx.pages) await move(p);
    await ctx.sleep(every);
  }
  return false;
}
// 裏返る札の記録を、札（描き替えをまたいで同じ場所の物）ごとにまとめる。c = 幅の割合（1 → 0 → 1）、back = 裏の模様が見えているか
function turns(L, idOf = (e) => e.i) {
  const by = new Map();
  for (const [t, es] of L) for (const e of es) { const k = idOf(e); if (!by.has(k)) by.set(k, []); by.get(k).push({ t, c: Math.abs(e.m ? e.m[0] : 1), back: e.aop > 0.5, y: e.y }); }
  return [...by].map(([k, P]) => {
    const moving = P.filter((x) => x.c < 0.985), low = moving.reduce((a, x) => (x.c < a.c ? x : a), moving[0] ?? { c: 1, t: P[0].t });
    const at = P.indexOf(low), gap = Math.max(0, (P[at + 1]?.t ?? low.t) - low.t, low.t - (P[at - 1]?.t ?? low.t)); // 半分のころにこまが飛んだ長さ（重いときは、その分ゆるく見る）
    const wrong = P.filter((x) => (x.t < low.t - gap - 10 && !x.back && x.c < 0.95) || (x.t > low.t + gap + 10 && x.back)).length; // 半分までは裏、半分からは表
    const step = Math.max(0, ...P.slice(1).map((x, j) => Math.abs(x.c - P[j].c)));
    const span = P.filter((x) => Math.abs(x.t - low.t) < 260), hole = Math.max(0, ...span.slice(1).map((x, j) => x.t - span[j].t).filter((v) => v > 30)); // 返る間にいちばん長くこまが飛んだ長さ（絵を撮る・描き直すときに飛ぶ）
    // 半分までは縮むだけ、半分からは広がるだけ（描き直しで始めに戻ると、ここで分かる）
    const back = P.slice(1).filter((x, j) => (x.t <= low.t ? x.c > P[j].c + 0.03 : P[j].t >= low.t && x.c < P[j].c - 0.03)).length;
    return { k, y: P[0].y, n: moving.length, low: +low.c.toFixed(2), gap: Math.round(gap), hole: Math.round(hole), mid: low.t, ms: moving.length ? Math.round(moving.at(-1).t - moving[0].t) : 0, wrong, step: +step.toFixed(2), back };
  }).filter((x) => x.n);
}
// 裏返りの3つの決まりを、画面1つ分まとめて見る
function okTurns(ok, name, T, want) {
  const slow = T.filter((x) => !(x.n >= 8 - x.hole / 30 && (x.low < 0.35 || x.gap > 35) && x.ms + x.hole > 230 && x.ms < 520));
  ok(`${name}: 札が、途中の幅を通って少しずつ返る`, T.length >= want && !slow.length, { n: T.length, slow });
  ok(`${name}: 半分までは裏の模様、半分からは表が見える`, T.length > 0 && T.every((x) => !x.wrong), T);
  ok(`${name}: 途中で描き直しても、始めに戻らない`, T.length > 0 && T.every((x) => !x.back), T);
}

/* ---------- 神経衰弱 ---------- */
async function turnMm(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await begin(ctx);
  await sleep(2500);
  for (const p of pages) await record(p, { turn: '.mm-grid .pcard.turn-up', fly: '.pcard.mm-fly' });
  const me = (await q(pages[0], () => window.__o.canMove)) ? pages[0] : pages[1];
  const [a, b] = await q(me, () => { const C = window.__s.cards, j = C.findIndex((x, k) => k && x.slice(1) === C[0].slice(1)); return [0, j]; });
  await q(me, (i) => window.__o.onMove({ t: 'flip', i }), a);
  await waitFor(pages[1], () => window.__rec.turn.length > 4, null, 5000);
  await sleep(100);
  for (const p of pages) await redraw(p); // 返っている途中で描き直す
  await shot(pages[1], 'turn-mm-mid');
  await sleep(900);
  await q(me, (i) => window.__o.onMove({ t: 'flip', i }), b);
  for (const p of pages) await waitFor(p, () => window.__rec.fly.length > 12, null, 5000);
  await shot(pages[0], 'mm-fly-mid');
  await sleep(1200);
  const out = {};
  for (const [i, p] of pages.entries()) {
    const T = turns(await take(p, 'turn')), F = await take(p, 'fly');
    okTurns(ok, `1 ${who(i)}`, T, 2);
    const to = await q(p, () => { const r = document.querySelector(`.cc-opp[data-p="${window.__s.last.p}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    const two = F.filter((f) => f[1].length === 2), P = two.map((f) => f[1][1]), one = F.map((f) => f[1][0]), D = one.map((e) => Math.hypot(e.x - to[0], e.y - to[1])).slice(0, two.length ? F.indexOf(two.at(-1)) + 1 : 0);
    ok(`2 ${who(i)}: そろった2枚が、名前の札へ戻らずに近づく`, two.length >= 10 && D[0] > 60 && upTo(D.map((v) => -v), 1) && D.at(-1) < D[0] * 0.25, { n: two.length, D: D.map(Math.round) });
    ok(`3 ${who(i)}: 飛びながら小さくなり、着くと消える`, P.length > 0 && P.at(-1).w < P[0].w && await q(p, () => !document.querySelector('.mm-fly')), P.map((e) => Math.round(e.w)));
    out[who(i)] = { T, fly: [Math.round(D[0]), Math.round(D.at(-1))] };
  }
  return out;
}

/* ---------- ブラックジャック ---------- */
async function turnBj(ctx) {
  const { ok, sleep, pages, overTime } = ctx;
  await begin(ctx, { fast: true });
  for (const p of pages) await record(p, { turn: '.bj-dealer .pcard.turn-up', tot: '.bj-dealer .bj-tot' });
  let drawn = false, was = -1;
  const got = await playUntil(ctx, async () => {
    const v = await q(pages[0], () => ({ ph: window.__s.phase, r: window.__s.round, d: window.__s.dealer?.length ?? 0 }));
    if (v.ph !== 'result' || v.r === was) return false;
    was = v.r;
    if (v.d >= 3) { await sleep(250); for (const p of pages) await redraw(p); drawn = true; await sleep(2600); return true; } // 途中の絵は撮らない（撮っている間めくりが進まず、2枚目が0.1〜0.2秒遅れて測れた。2027-01-02）
    await sleep(1500);
    for (const p of pages) await clear(p); // 親が2枚の回は順番が見られないので次の回へ
    return false;
  });
  if (!got) { overTime('親が3枚以上になる回まで'); return {}; }
  const out = { drawn };
  for (const [i, p] of pages.entries()) {
    const T = turns(await take(p, 'turn')), Z = (await take(p, 'tot')).map((f) => [f[0], f[1][0].txt]), Y = Z.filter((x) => x[0] > T[0]?.mid - 215), S = Y.filter((x, k) => !k || x[1] !== Y[k - 1][1]); // 前の回の合計は除く（返り始めは半分の0.21秒前）
    okTurns(ok, `1 ${who(i)}`, T, 2);
    ok(`2 ${who(i)}: 左の札から順に返る`, upTo(T.map((x) => x.mid)) && T.slice(1).every((x, k) => x.mid - T[k].mid > 100), T.map((x) => Math.round(x.mid - T[0].mid)));
    ok(`3 ${who(i)}: 合計は、札が半分返るごとに1つずつ進む`, S.length === T.length + 1 && S.slice(1).every((x, k) => near(x[0], T[k].mid, 90)), { S: S.map((x) => [Math.round(x[0] - T[0].mid), x[1]]), T: T.map((x) => Math.round(x.mid - T[0].mid)) });
    out[who(i)] = { T, S: S.map((x) => x[1]) };
  }
  return out;
}

/* ---------- ポーカー ---------- */
async function turnPk(ctx) {
  const { ok, sleep, shot, pages, overTime } = ctx;
  await begin(ctx, { fast: true });
  await sleep(2500);
  for (const p of pages) await record(p, { turn: '.pk-mini .pcard.turn-up' });
  if (!(await playUntil(ctx, () => q(pages[1], () => window.__rec.turn.length > 3)))) { overTime('見せ合いまで'); return {}; }
  await sleep(150);
  for (const p of pages) await redraw(p);
  await shot(pages[1], 'turn-pk-mid');
  await sleep(1500);
  const out = {};
  for (const [i, p] of pages.entries()) {
    const T = turns(await take(p, 'turn'), (e) => e.txt);
    okTurns(ok, `1 ${who(i)}`, T, 10);
    const M = T.map((x) => x.mid).sort((a, b) => a - b);
    ok(`2 ${who(i)}: いっぺんにではなく、少しずつずれて返る`, M.at(-1) - M[0] > 250 && M.at(-1) - M[0] < 900, M.map((v) => Math.round(v - M[0])));
    out[who(i)] = { n: T.length, span: Math.round(M.at(-1) - M[0]) };
  }
  return out;
}

/* ---------- ダウトの答え合わせ ---------- */
async function turnDb(ctx) {
  const { ok, sleep, shot, host } = ctx;
  await begin(ctx);
  await sleep(2500);
  await q(host, () => { window.__G.cpu = () => null; });
  await record(host, { turn: '.db-answer .pcard.turn-up', mark: '.db-rv-mark', row: '.db-answer li' });
  // 12回分の記録のある決着の局面を作り、届いたばかりの手として描く
  const draw = (fresh) => q(host, (fresh) => {
    const G = window.__G, paint = (window.__paint ??= G.render);
    G.render = () => {}; // 本物の対局の描き直しで、作った局面が消えないように
    const s = structuredClone(window.__s), S = 'shdc';
    s.phase = 'end'; s.winner = 0; s.played = null;
    s.log = Array.from({ length: 12 }, (_, i) => ({ p: i % s.n, num: i + 1, cards: [S[i % 4] + (i % 3 ? i + 1 : ((i + 6) % 13) + 1)], lie: i % 3 === 0, by: i % 2 ? null : (i + 1) % s.n }));
    paint.call(G, document.querySelector('#board'), s, { ...window.__o, canMove: false, fresh });
  }, fresh);
  await draw(true);
  await sleep(500);
  await draw(false); // 途中で描き直す
  await shot(host, 'turn-db-mid');
  await sleep(3000);
  const L = await take(host, 'turn'), T = turns(L, (e) => e.txt), K = await take(host, 'mark'), R = await take(host, 'row');
  okTurns(ok, '1', T, 10);
  ok('2 上の行から順に返る', upTo(T.map((x) => x.mid), 20), T.map((x) => Math.round(x.mid - T[0].mid)));
  const seen = Array.from({ length: K[0]?.[1].length ?? 0 }, (_, k) => K.find((f) => f[1][k].op > 0.1)?.[0]);
  const rows = Array.from({ length: 12 }, (_, i) => i).filter((i) => i % 3 === 0 || i % 2 === 0); // 判の付く行（上で作った記録の lie か by）
  ok('3 判は、その行の札が半分返るより後に出る', seen.length === rows.length && seen.every((t, k) => t > T[rows[k]].mid), seen.map((t, k) => Math.round(t - T[rows[k]]?.mid)));
  ok('4 行は、出たあとで消えない', Array.from({ length: 12 }, (_, k) => upTo(R.map((f) => f[1][k].op), 0.02)).every(Boolean));
  return { T: T.slice(0, 3), seen: seen.map((t, k) => Math.round(t - T[rows[k]].mid)) };
}

/* ---------- 麻雀の和了 ---------- */
async function mjReveal(ctx) {
  const { ok, sleep, shot, pages, overTime } = ctx;
  await begin(ctx, { fast: true });
  for (const p of pages) await record(p, { cut: '.cut-fx span', title: '.mj-end h3', tile: '.mj-end-hand > *', yaku: '.mj-yaku li', sum: '.mj-sum', pts: '.mj-sum .mj-pts', arrow: '.mj-arrow', delta: '.mj-fdelta', seat: '.mj-fseat .mj-pts' });
  const got = await playUntil(ctx, async () => {
    const v = await q(pages[0], () => { const s = window.__s, e = s.h.end; return { over: s.over, k: s.handNo, t: e?.type }; });
    if (v.t && v.t !== 'draw') return true;
    return v.over;
  }, { every: 40 });
  if (!got || await q(pages[0], () => !window.__s.h.end || window.__s.h.end.type === 'draw')) { overTime('だれかが和了するまで'); return {}; }
  await sleep(500);
  await shot(pages[1], 'mj-cut');
  await sleep(1100);
  for (const p of pages) await redraw(p); // 途中で描き直す
  await shot(pages[1], 'mj-mid');
  await sleep(6500);
  await shot(pages[1], 'mj-end');
  const out = {};
  for (const [i, p] of pages.entries()) {
    const w = who(i), R = {};
    for (const k of ['cut', 'title', 'tile', 'yaku', 'sum', 'pts', 'arrow', 'delta', 'seat']) R[k] = await take(p, k);
    const t0 = R.title[0][0], X = R.cut.map((f) => f[1].find((e) => /ロン|ツモ/.test(e.txt))).filter(Boolean);
    const mid = innerX(X);
    ok(`1 ${w}: 帯の字が右から入り、まん中で止まり、左へ抜ける`, X.length > 20 && X[0].x > 260 && X[0].op < 0.5 && mid >= 15 && X.at(-1).x < 170 && X.at(-1).op < 0.5, { n: X.length, a: X[0], z: X.at(-1), mid });
    const at = (L, n = 0, th = 0.05) => { const f = L.find((f) => (f[1][n]?.op ?? 0) > th); return f ? Math.round(f[0] - t0) : null; };
    const order = { title: at(R.title), tile1: at(R.tile), tileZ: at(R.tile, R.tile[0][1].length - 1), yaku: R.yaku[0][1].map((_, k) => at(R.yaku, k)), sum: at(R.sum), delta: at(R.delta) };
    const line = [order.title, order.tile1, order.tileZ, ...order.yaku, order.sum, order.delta];
    ok(`2 ${w}: 題・牌・役・点・点の動きの順に出る`, line.every((v) => v !== null) && line.every((v, k) => !k || v > line[k - 1]), order);
    ok(`3 ${w}: 題は、帯の字が抜けるころに出る`, near(order.title, 950, 130), order.title);
    const still = ['title', 'tile', 'yaku', 'sum', 'delta'].map((k) => [k, R[k][0][1].map((_, n) => R[k].map((f) => f[1][n]?.op ?? 0)).filter((L) => !upTo(L, 0.03)).length]).filter((x) => x[1]);
    ok(`4 ${w}: 出た物が、描き直しで消えたり出直したりしない`, !still.length, still);
    const num = (t) => Number(t.replace(/[^\d]/g, '')), N = R.pts.map((f) => num(f[1][0].txt)), rise = N.slice(N.findIndex((v) => v === 0));
    const e = await q(p, () => { const s = window.__s, e = s.h.end; return { pts: e.points, scores: s.scores, n: s.n, yaku: e.yaku.map((y) => y.name), type: e.type }; });
    ok(`5 ${w}: 点が 0 から回って増え、正しい点で止まる`, N.at(-1) === e.pts && upTo(rise) && new Set(rise).size >= 12, { z: N.at(-1), want: e.pts, kinds: new Set(rise).size });
    const A = R.arrow.map((f) => f[1][0].dash);
    ok(`6 ${w}: 矢印が払った人から少しずつ伸びる`, A[0] > 0.98 && A.at(-1) < 0.01 && upTo(A.map((v) => -v)) && A.filter((v) => v > 0.02 && v < 0.98).length >= 10, { a: A[0], z: A.at(-1), n: A.filter((v) => v > 0.02 && v < 0.98).length });
    const S = R.seat.at(-1)[1].map((x) => num(x.txt)).sort((a, b) => a - b);
    ok(`7 ${w}: 席の点も、正しい点で止まる`, S.join() === e.scores.map(Math.abs).sort((a, b) => a - b).join(), { S, e });
    const face = await q(p, () => [...document.querySelectorAll('.mj-fseat')].filter((e) => e.querySelector('.robo-svg')).map((e) => { const f = e.querySelector('.robo-svg').getBoundingClientRect(), b = e.querySelector('b').getBoundingClientRect(), r = e.getBoundingClientRect(); return { over: Math.round(f.bottom - b.top), out: Math.round(Math.max(r.left - f.left, f.right - r.right, r.top - f.top)), w: Math.round(f.width) }; }));
    ok(`8 ${w}: CPU の顔が、席の札の中にあって点に重ならない`, face.length === 2 && face.every((x) => x.over <= 2 && x.out <= 0 && x.w < 24), face);
    out[w] = { order, type: e.type, yaku: e.yaku };
  }
  return out;
}
// 帯の字が、画面のまん中（幅390）で止まっているこまの数
const innerX = (X) => X.filter((e) => Math.abs(e.x - 195) < 3 && e.op > 0.95).length;

/* ---------- 技の名前の帯が続けて出る ---------- */
async function cutOne(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await begin(ctx);
  await sleep(2500);
  // どの手でも帯を出すことにして、2人が続けて打つ
  for (const [i, p] of pages.entries()) { await q(p, () => { let k = 0; window.__G.cutin = () => ({ text: `技の名前${++k}` }); }); await record(p, { cut: '.cut-fx span' }); ok(`前提: ${who(i)}`, true); }
  for (let k = 0; k < 3; k++) for (const p of pages) { await autoMove(p); await sleep(400); }
  await shot(pages[0], 'cut-one');
  await sleep(1800);
  const out = {};
  for (const [i, p] of pages.entries()) {
    const C = await take(p, 'cut'), kinds = new Set(C.flatMap((f) => f[1].map((e) => e.txt))), z = C.at(-1)[1][0];
    ok(`1 ${who(i)}: 帯が次々に出る`, kinds.size >= 4, [...kinds]);
    ok(`2 ${who(i)}: 帯の字は、いつも1つだけ`, C.every((f) => f[1].length === 1), C.filter((f) => f[1].length > 1).length);
    ok(`3 ${who(i)}: 最後の帯は、最後まで抜けて消える`, z.op < 0.3 && z.x < 170 && await q(p, () => !document.querySelector('.cut-fx')), z);
    out[who(i)] = { kinds: kinds.size, frames: C.length };
  }
  return out;
}

/* ---------- 画面の切り替え ---------- */
async function screenFade(ctx) {
  const { ok, sleep, shot, pages, guests: [g] } = ctx;
  for (const p of pages) { await grabState(p, 'reversi'); await record(p, { board: '#board', status: '#status', home: '#screen-home' }); }
  await ctx.readyAll();
  await sleep(600);
  for (const p of pages) await clear(p);
  await ctx.host.click('#dock button:has-text("始める"):not([disabled])');
  for (const p of pages) await waitFor(p, () => !!window.__o, null, 15000);
  await sleep(1200);
  const out = {};
  const fade = (L) => { const k = L.findIndex((e, j) => j && e.op < L[j - 1].op - 0.3); const P = k < 0 ? [] : L.slice(k); const end = P.findIndex((e) => e.op > 0.999); return { drop: L.filter((e, j) => j && e.op < L[j - 1].op - 0.3).length, mid: P.slice(0, end < 0 ? undefined : end).length, up: upTo(P.slice(0, end < 0 ? undefined : end + 1).map((e) => e.op)), z: L.at(-1).op }; };
  for (const [i, p] of pages.entries()) for (const k of ['board', 'status']) {
    const F = fade((await take(p, k)).map((f) => f[1][0]));
    ok(`1 ${who(i)}: 待合室から対局へ、${k === 'board' ? '盤' : '上の知らせ'}が透明から1回だけふわっと出る`, F.drop === 1 && F.mid >= 5 && F.up && F.z > 0.999, F);
    out[`${who(i)}-${k}`] = F;
  }
  await sleep(1500);
  await clear(g);
  await g.click('#btn-leave');
  await g.click('.leave-pop button:has-text("出る")', { timeout: 2000 }).catch(() => {});
  await waitFor(g, () => !document.querySelector('#screen-home').hidden, null, 5000);
  await shot(g, 'home-mid');
  await sleep(900);
  const H = (await take(g, 'home')).map((f) => f[1][0]).filter((e) => e.w > 0), y = H.map((e) => e.m?.[3] ?? 0);
  ok('2 ホームへ戻ると、画面が少し持ち上がりながら出る', H[0].op < 0.5 && upTo(H.map((e) => e.op)) && H.at(-1).op > 0.999 && y[0] > 3 && upTo(y.map((v) => -v)) && y.at(-1) === 0 && H.filter((e) => e.op < 0.999).length >= 5, { op: H.slice(0, 8).map((e) => +e.op.toFixed(2)), y: y.slice(0, 8).map((v) => +v.toFixed(1)) });
  return out;
}

/* ---------- 打ち上げ花火 ---------- */
async function hanabi(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  for (const p of pages) await q(p, () => {
    const P = CanvasRenderingContext2D.prototype, rect = P.fillRect, arc = P.arc, grad = P.createLinearGradient;
    window.__fw = [];
    let cur = null;
    P.createLinearGradient = function (...a) { if (this.canvas.closest?.('.hb-stage')) { cur = { t: performance.now(), ph: window.__s?.phase, w: this.canvas.clientWidth, head: [], arcs: [], end: 0 }; if (window.__fw.length < 4000) window.__fw.push(cur); } return grad.apply(this, a); };
    P.fillRect = function (x, y, w, h) { const r = rect.apply(this, arguments); if (cur && this.canvas.closest?.('.hb-stage')) { cur.end = performance.now(); if (w === 2 && h === 2 && /200, 120, 0\.9\)/.test(this.fillStyle)) cur.head.push([x, y]); } return r; };
    P.arc = function (x, y) { if (cur && this.canvas.closest?.('.hb-stage')) cur.arcs.push([x, y]); return arc.apply(this, arguments); };
  });
  await begin(ctx);
  for (const p of pages) { await waitFor(p, () => window.__s.phase === 'pick', null, 8000); await autoMove(p); }
  await sleep(300);
  for (const p of pages) await q(p, () => { const o = window.__o, s = window.__s; if (s.picks[o.me] === null) o.onMove({ t: 'pick', r: 0, k: o.me % 8 }); });
  for (const p of pages) ok('前提: 打ち上げになる', await waitFor(p, () => window.__s.phase === 'fly', null, 20000));
  await q(pages[0], () => { window.__flyAt = performance.now(); });
  await sleep(1300);
  await shot(pages[0], 'hanabi-rise');
  for (const p of pages) await redraw(p); // 飛んでいる途中で描き直す
  const t1 = await Promise.all(pages.map((p) => q(p, () => performance.now())));
  await sleep(2200);
  await shot(pages[0], 'hanabi-burst');
  await sleep(700);
  const out = {};
  for (const [i, p] of pages.entries()) {
    const { F, s } = await q(p, () => ({ F: window.__fw.filter((f) => f.ph === 'fly'), s: { n: window.__s.n, h: window.__s.last.heights } }));
    const fly = F.filter((f) => f.head.length), gaps = fly.slice(1).map((f, k) => f.t - fly[k].t).sort((a, b) => a - b), cost = fly.map((f) => f.end - f.t).sort((a, b) => a - b), pc = (L, r) => +L[Math.floor(L.length * r)].toFixed(1);
    // 席ごとの玉の高さ
    const W = fly[0].w, seat = (x) => Math.round((x / W - 0.08) / 0.84 * s.n - 0.5), Y = Array.from({ length: s.n }, () => []);
    for (const f of fly) for (const [x, y] of f.head) Y[seat(x)]?.push([f.t, y]);
    ok(`1 ${who(i)}: ${s.n}つの玉が、戻らずに昇る`, Y.every((L) => L.length >= 20 && upTo(L.map((v) => -v[1]), 0.01)), Y.map((L) => L.length));
    // 速さは始めがいちばん速い（1秒に、上がる高さの2倍を昇る時間で割った分）。こまの間が空いた分より大きく跳ばない
    const jump = Y.map((L) => Math.max(...L.slice(1).map((v, k) => (L[k][1] - v[1]) / Math.max(1, v[0] - L[k][0]))));
    ok(`2 ${who(i)}: 途中で跳ばない（描き直しても続きから）`, jump.every((v) => v < 0.32), jump.map((v) => +v.toFixed(3)));
    const twice = F.slice(1).filter((f, k) => f.t > t1[i] + 100 && f.t - F[k].t < 3).length;
    ok(`3 ${who(i)}: 描き直したあとも、1こまに1回だけ描く`, twice === 0, { twice, n: F.length });
    ok(`4 ${who(i)}: 1こまを描く時間が短い（95%が8ミリ秒より短い）`, pc(cost, 0.95) < 8, { mid: pc(cost, 0.5), p95: pc(cost, 0.95) });
    // いちばん低い玉（はじめに開く）の粒の広がり。ほかの玉が開く前までで見る
    const low = s.h.indexOf(Math.min(...s.h)), X = W * (0.08 + 0.84 * (low + 0.5) / s.n), B = F.filter((f) => f.arcs.length).slice(0, 12).map((f) => Math.max(...f.arcs.filter((a) => Math.abs(a[0] - X) < W * 0.3).map((a) => Math.abs(a[0] - X))));
    ok(`5 ${who(i)}: 開いた輪が、少しずつ広がる`, B.length === 12 && upTo(B, 0.5) && B.at(-1) > B[0] * 1.3, B.map(Math.round));
    out[who(i)] = { gapMid: pc(gaps, 0.5), gap95: pc(gaps, 0.95), costMid: pc(cost, 0.5), cost95: pc(cost, 0.95), jump: Math.max(...jump).toFixed(3) };
  }
  return out;
}

/* ---------- 立体四目並べ ---------- */
async function cubeDrop(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await begin(ctx);
  await sleep(2500);
  for (const p of pages) await record(p, { drop: '.cb-slot.drop' });
  const first = (await q(pages[0], () => window.__o.canMove)) ? 0 : 1;
  const out = [];
  for (let k = 0; k < 3; k++) { // 同じ柱に3つ（落ちる高さが1段ずつ短くなる）
    for (const p of pages) await clear(p);
    const from = pages[(first + k) % 2];
    await waitFor(from, () => window.__o.canMove, null, 4000);
    await q(from, () => window.__o.onMove(5));
    if (!k) { await waitFor(pages[1], () => window.__rec.drop.length > 5, null, 4000); await shot(pages[1], 'cube-mid'); }
    await sleep(900);
    for (const [i, p] of pages.entries()) {
      const A = (await take(p, 'drop')).map((f) => [f[0], (f[1][0].m?.[3] ?? 0) / f[1][0].h]), L = A.slice(Math.max(0, A.findIndex((v) => v[1] < -0.5))), mv = L.filter((v) => v[1] < -0.01);
      const r = { from: +(L[0]?.[1] ?? 0).toFixed(2), n: mv.length, ms: Math.round((mv.at(-1)?.[0] ?? 0) - (L[0]?.[0] ?? 0)), up: upTo(L.map((v) => v[1])), z: L.at(-1)?.[1] };
      ok(`${k + 1}つ目 ${who(i)}: 柱の上から、戻らずに自分の段まで落ちる`, r.from < -(4 - k) * 1.1 * 0.75 && r.n >= 6 && r.up && r.z === 0, r);
      out.push(r);
    }
  }
  return out;
}

/* ---------- かべ置きレース ---------- */
async function kabeUp(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await begin(ctx);
  await sleep(2500);
  for (const p of pages) await record(p, { up: '.kw-up', plus: '.kw-plus' });
  // 相手の道のりがいちばん遠くなる壁を、1手ずつ交代で置く（2枚目で差が大きくなる）
  const place = (p) => q(p, async () => { const s = window.__s, G = (await import(new URL(`js/games/${window.__G.id}.js?probe`, location.href).href)).default, len = (t) => { const d = document.createElement('div'); d.innerHTML = G.info(t); return [...d.querySelectorAll('.kw-plus')].reduce((a, e) => a + Math.abs(Number(e.textContent.replace('−', '-'))), 0); }; const [m0, m1] = window.__G.id === 'kabe' ? [s.n * s.n, s.n * s.n + 2 * (s.n - 1) ** 2] : [0, s.arrows.length]; let best = null; for (let m = m0; m < m1; m++) { const t = G.apply(s, m); if (!t || t.won) continue; const v = len(t); if (!best || v > best.v) best = { v, m }; } window.__o.onMove(best.m); return best; });
  const out = [];
  for (let k = 0; k < 4; k++) {
    let from = null;
    for (let j = 0; j < 40 && !from; j++) { for (const p of pages) if (await q(p, () => window.__o.canMove)) from ??= p; if (!from) await sleep(100); }
    for (const p of pages) await clear(p);
    const n0 = await q(from, () => window.__s.ply), best = await place(from);
    for (const p of pages) await waitFor(p, (n) => window.__s.ply > n, n0, 5000);
    await sleep(250);
    for (const p of pages) await redraw(p); // 数え上がりの途中で描き直す
    if (k === 1) await shot(pages[1], 'kabe-mid');
    await sleep(1700);
    if (best.v < 2) continue;
    for (const [i, p] of pages.entries()) {
      const U = await take(p, 'up'), A = await take(p, 'plus'), want = await q(p, () => { const e = document.querySelector('.kw-up'); return { from: Number(e.style.getPropertyValue('--from')), to: Number(e.style.getPropertyValue('--to')) }; });
      const L = U.filter((f) => f[1][0].fr === `${want.from}>${want.to}>${n0 + 1}`).map((f) => [f[0], f[1][0].n]), P = A.filter((f) => f[0] >= L[0][0] - 1).map((f) => [f[0], f[1][0].op]); // 手が届く前の、前の手の数を除く
      const seen = [...new Set(L.map((v) => v[1]))], done = L.find((v) => v[1] === want.to)?.[0], plus = P.find((v) => v[1] > 0.05)?.[0];
      out.push({ who: who(i), want, seen, ms: Math.round(done - L[0][0]) });
      ok(`${k + 1}枚目 ${who(i)}: 数が前の数から今の数まで1つずつ数え上がる`, seen[0] === want.from && seen.at(-1) === want.to && seen.length === Math.abs(want.to - want.from) + 1, { seen, want });
      ok(`${k + 1}枚目 ${who(i)}: 途中で描き直しても、前の数に戻らない`, upTo(L.map((v) => v[1] * Math.sign(want.to - want.from))), L.map((v) => v[1]).join(' ').slice(0, 300));
      ok(`${k + 1}枚目 ${who(i)}: 「+◯」は数え上がってから出て、消えない`, plus >= done - 40 && upTo(P.map((v) => v[1]), 0.02), { done, plus });
    }
  }
  ok('前提: 2つ以上遠くなる壁があった', out.length > 0);
  return out;
}

/* ---------- せりあい ---------- */
async function seriOpen(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await begin(ctx, { fast: true });
  await sleep(2500);
  for (const p of pages) await record(p, { num: '.sr-last .sr-bid b', win: '.sr-last .sr-bid.win', got: '.sr-last .sr-got' });
  await q(pages[0], () => window.__o.onMove({ t: 'bid', r: window.__s.round, v: 15 })); // ほかと重ならないよう、いちばん強い札（CPU は点に合わせて選ぶ）
  await q(pages[1], () => window.__o.onMove({ t: 'bid', r: window.__s.round, v: 2 }));
  for (const p of pages) ok('前提: 競りの結果が出る', await waitFor(p, () => window.__rec.num.length > 2, null, 8000));
  await sleep(500);
  for (const p of pages) await redraw(p);
  await shot(pages[0], 'seri-mid');
  await sleep(3500);
  const out = {};
  for (const [i, p] of pages.entries()) {
    const L = await take(p, 'num'), n = L[0][1].length, t0 = L[0][0];
    const at = Array.from({ length: n }, (_, k) => ({ v: Number(L[0][1][k].txt), t: Math.round((L.find((f) => (f[1][k]?.op ?? 0) > 0.05)?.[0] ?? NaN) - t0), up: upTo(L.map((f) => f[1][k]?.op ?? 0), 0.03), mid: L.filter((f) => f[1][k]?.op > 0.02 && f[1][k]?.op < 0.98).length })).sort((a, b) => a.v - b.v);
    ok(`1 ${who(i)}: 小さい数字から順に開く`, n >= 3 && at.every((x, k) => Number.isFinite(x.t) && (!k || x.v === at[k - 1].v || x.t > at[k - 1].t + 150)), at);
    ok(`2 ${who(i)}: ふわっと開いて、描き直しで閉じ直さない`, at.every((x) => x.up && x.mid >= 4), at);
    const G = await take(p, 'got'), g = G.find((f) => f[1][0].op > 0.05)?.[0] - t0;
    ok(`3 ${who(i)}: 勝ちが出るのは、全部開いたあと`, G.length > 0 && g > at.at(-1).t + 200, { g, z: at.at(-1).t });
    out[who(i)] = { at, g: Math.round(g) };
  }
  return out;
}

/* ---------- 大喜利 ---------- */
async function oogiriOpen(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await begin(ctx);
  for (const p of pages) { await waitFor(p, () => window.__s.phase === 'write', null, 12000); await record(p, { who: '.og-list .og-who', chip: '#board .cc-opps' }); }
  for (const p of pages) await q(p, () => window.__o.onMove({ t: 'ans', q: window.__s.q, text: `答え${window.__o.me}` }));
  for (const p of pages) ok('前提: 投票になる', await waitFor(p, () => window.__s.phase === 'vote', null, 8000));
  for (const p of pages) await q(p, () => window.__o.onMove({ t: 'vote', q: window.__s.q, to: window.__o.me === 1 ? 2 : 1 })); // 1番に2票・2番に1票・0番に0票
  for (const p of pages) { ok('前提: 発表になる', await waitFor(p, () => window.__s.phase === 'shown', null, 8000)); }
  for (const p of pages) await q(p, () => { window.__rec.who = window.__rec.who.filter((f) => f[1][0].txt.includes('票')); });
  await sleep(900);
  for (const p of pages) await redraw(p);
  await shot(pages[0], 'oogiri-mid');
  await sleep(2600);
  const out = {};
  for (const [i, p] of pages.entries()) {
    const L = (await take(p, 'who')).filter((f) => f[1].every((e) => e.txt.includes('票'))), t0 = L[0][0];
    const at = L[0][1].map((e, k) => ({ v: Number(/(\d+)票/.exec(e.txt)[1]), t: Math.round(L.find((f) => f[1][k].op > 0.05)?.[0] - t0), up: upTo(L.map((f) => f[1][k].op), 0.03), mid: L.filter((f) => f[1][k].op > 0.02 && f[1][k].op < 0.98).length })).sort((a, b) => a.v - b.v);
    ok(`1 ${who(i)}: 票の少ない答えから順に出る`, at.map((x) => x.v).join() === '0,1,2' && at[1].t - at[0].t > 500 && at[2].t - at[1].t > 500, at);
    ok(`2 ${who(i)}: ふわっと出て、描き直しで消えない`, at.every((x) => x.up && x.mid >= 4), at);
    const C = await take(p, 'chip'), plus = C.find((f) => /\+2/.test(f[1][0].txt))?.[0] - t0;
    ok(`3 ${who(i)}: 上の点は、発表が終わってから増える`, plus > at[2].t + 200, { plus, z: at[2].t });
    out[who(i)] = { at, plus: Math.round(plus) };
  }
  return out;
}

/* ---------- 鬼ごっこの通った道 ---------- */
async function oniPath(ctx) {
  const { ok, sleep, shot, pages, overTime } = ctx;
  await begin(ctx, { fast: true });
  for (const p of pages) await record(p, { dot: '.on-tr i' });
  if (!(await playUntil(ctx, () => q(pages[0], () => !!window.__G.result(window.__s)), { every: 80 }))) { console.log('止まった局面', await Promise.all(pages.map((p) => q(p, () => JSON.stringify({ me: window.__o.me, can: window.__o.canMove, s: { ...window.__s, trees: 0, hist: 0 } }))))); overTime('決着まで'); return {}; }
  const last = await q(pages[0], () => window.__s.trail.length - 1);
  await sleep(1200);
  for (const p of pages) await redraw(p);
  await shot(pages[0], 'oni-mid');
  await sleep(Math.max(0, last * 450 - 1200) + 900);
  await shot(pages[0], 'oni-end');
  const out = { last };
  for (const [i, p] of pages.entries()) {
    const L = await take(p, 'dot'), top = L.map((f) => [f[0], Math.max(...f[1].map((e) => (e.txt === '始' ? 0 : Number(e.txt))))]), at = Array.from({ length: last + 1 }, (_, k) => top.find((v) => v[1] >= k)?.[0]), gaps = at.slice(1).map((t, k) => Math.round(t - at[k]));
    ok(`1 ${who(i)}: 道が1手ずつ、およそ0.45秒おきに延びる`, gaps.length === last && gaps.every((g) => g > 250 && g < 700), gaps);
    ok(`2 ${who(i)}: 途中で描き直しても、道が短くならない`, upTo(top.map((v) => v[1])), top.map((v) => v[1]).filter((v, k, a) => !k || v !== a[k - 1]));
    ok(`3 ${who(i)}: 終わったら「もう一度」が出る`, await q(p, () => { const b = document.querySelector('.on-again'); return !!b && !b.hidden; }));
    out[who(i)] = gaps;
  }
  return out;
}

/* ---------- 人狼の夜 ---------- */
async function jinroNight(ctx) {
  const { ok, sleep, shot, pages, overTime } = ctx;
  await begin(ctx, { fast: true });
  await sleep(2500);
  for (const p of pages) await q(p, () => {
    window.__ni = [];
    const f = () => { const e = document.querySelector('.board.jr'); if (e) window.__ni.push([performance.now(), Number(getComputedStyle(e, '::before').opacity), getComputedStyle(e).backgroundColor, e.classList.contains('jr-night')]); requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
  await q(pages[0], () => window.__o.onMove({ t: 'tovote', d: window.__s.day }));
  // 投票は、役の割れない人（いちばん若い番号の村人側）へ全員で入れて、必ず夜へ進む
  const got = await playUntil(ctx, () => q(pages[0], () => window.__s.phase === 'night' || window.__s.phase === 'end'), { move: (p) => q(p, () => { const s = window.__s, o = window.__o; if (s.phase !== 'vote' || !o.canMove || o.me in s.votes) return; const v = s.cands.filter((x) => s.roles[x] !== 'wolf'), to = v[0] === o.me ? v[1] ?? s.cands.find((x) => x !== o.me) : v[0]; o.onMove({ t: 'vote', d: s.day, v: s.vote, to }); }) });
  if (!got || await q(pages[0], () => window.__s.phase !== 'night')) { overTime('夜まで'); return await q(pages[0], () => ({ ph: window.__s.phase, roles: window.__s.roles })); }
  await sleep(500);
  for (const p of pages) await redraw(p);
  await shot(pages[1], 'jinro-mid');
  await sleep(1500);
  await shot(pages[1], 'jinro-night');
  const out = {};
  for (const [i, p] of pages.entries()) {
    const L = await q(p, () => window.__ni), k = L.findIndex((v) => v[3]), P = L.slice(k), z = P.findIndex((v) => v[1] > 0.999), ms = Math.round(P[z]?.[0] - P[0][0]), night = P.every((v) => v[3]);
    ok(`1 ${who(i)}: 1.2秒ほどかけて、少しずつ夜になる`, night && P[0][1] < 0.1 && z > 20 && upTo(P.slice(0, z).map((v) => v[1])) && near(ms, 1200, 150), { ms, z, night, a: P[0] });
    ok(`2 ${who(i)}: 地の色も夜の色に着く`, P.at(-1)[2] === 'rgb(23, 30, 54)' && new Set(P.map((v) => v[2])).size > 15, P.at(-1));
    out[who(i)] = ms;
  }
  return out;
}
