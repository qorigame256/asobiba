// docs/未確認のもの.md の 2026-11-26〜11-30 の項目に残っていた動きを、人が2人いる部屋の両方の画面で確かめる台本（2026-12-29 の2回目。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1229c.mjs [名前 …]（1本15〜30秒）
//   sukumi-finger … 三すくみの駒を指でつまんで動かす: 写しが指に付いてきて、離した所へ動く。盤の外で離すと動かない
//   omosa-again   … 重さの手番: 同じ駒を続けて動かしたときも、2手目が前のマスから滑る
//   akari-review  … 灯りの陣取り: 数え上げの間にふりかえりへ移った画面では、判子・紙吹雪・勝ち負けの音が出ない（移らない画面では出る）
//   tasuu-three・tasuu-four … 多数決の陣地: 決まった陣地の石が人ごとの3本・4本の列に並び、幅 390px と 320px で列が重ならず陣地からはみ出さない
//   shogi3-nari・shogi4-nari … 3人・4人将棋: 成った駒が裏返り、途中で字が替わる
//   shogi-undo    … 将棋: 待ったのあと同じ成りを指しても、もう一度裏返る
//   dots-end      … 点と線: 四角を取ると「もう1本！」が出て、最後の線で数え上げてから判子が出る
//   acchi-hoi     … あっち向いてホイ: 「ホイ！」で指と顔が同時に向き、輪と「+1点」はそのあと。点もそれまで増えない
//   kaidan-climb  … じゃんけん階段: コマが1段ずつ上り、掛け声が1文字ずつ出て、段の数もコマと一緒に進む
//   sensou-pick・yubisuma-pick … 前の手の動きの途中と終わったあとに自分の次の手を選んでも、動きが始めから流れ直さない
//   tame-watch    … ためてビームの「ためを隠す」: ビームが3つの画面で飛び、観戦の人にだけ全員のためが見える
//   ishin-oya     … 以心伝心の「親に合わせる」: 親の札だけ約0.9秒遅れて返り、同じ答えの札が親のとなりへ寄る
// 部品（from・record など）は unverified-1229b.mjs の物。壊す確認の計画は tools/break-plans/unverified-1229c.json。
import { kit, q, waitFor, startGame, grabState, armStamp } from '../probe-kit.mjs';
import { who, near, from, play, record, take, slide } from './unverified-1229b.mjs';

const g1 = ['--guests', '1'], r = (...x) => x.flatMap((v) => ['--rule', v]), max = 90;
export const checks = {
  'sukumi-finger': { game: 'sukumi', args: g1, max },
  'omosa-again': { game: 'omosa', args: g1, max },
  'akari-review': { game: 'akari', args: g1, max },
  'tasuu-three': { game: 'tasuu', args: [...g1, ...r('players=3')], max },
  'tasuu-four': { game: 'tasuu', args: [...g1, ...r('players=4')], max },
  'shogi3-nari': { game: 'shogi', args: [...g1, ...r('players=3')], max },
  'shogi4-nari': { game: 'shogi', args: [...g1, ...r('players=4')], max },
  'shogi-undo': { game: 'shogi', args: g1, max },
  'dots-end': { game: 'dots', args: [...g1, ...r('size=3')], max },
  'acchi-hoi': { game: 'acchi', args: g1, max },
  'kaidan-climb': { game: 'kaidan', args: g1, max },
  'sensou-pick': { game: 'sensou', args: g1, max },
  'yubisuma-pick': { game: 'yubisuma', args: g1, max },
  'tame-watch': { game: 'tamebeam', args: [...g1, ...r('hide=true', 'lives=3')], max },
  'ishin-oya': { game: 'ishin', args: [...g1, '--cpus', '2', ...r('oya=true')], max },
};
export default kit({
  'sukumi-finger': sukumiFinger, 'omosa-again': omosaAgain, 'akari-review': akariReview, 'tasuu-three': (c) => tasuuCols(c, 3), 'tasuu-four': (c) => tasuuCols(c, 4),
  'shogi3-nari': (c) => shogiMany(c, 3), 'shogi4-nari': (c) => shogiMany(c, 4), 'shogi-undo': shogiUndo, 'dots-end': dotsEnd, 'acchi-hoi': acchiHoi, 'kaidan-climb': kaidanClimb,
  'sensou-pick': sensouPick, 'yubisuma-pick': yubisumaPick, 'tame-watch': tameWatch, 'ishin-oya': ishinOya,
});

/* ---------- 部品 ---------- */
// 全員が同時に選ぶゲーム: ページ p の人が m を打ち、全員の画面の局面が変わるまで待つ
async function act(ctx, p, m) {
  const pages = ctx.pages.filter((x) => !x.__out), was = await Promise.all(pages.map((x) => q(x, () => JSON.stringify(window.__s))));
  await q(p, (m) => window.__o.onMove(m), m);
  const got = await Promise.all(pages.map((x, i) => waitFor(x, (w) => JSON.stringify(window.__s) !== w, was[i], 6000)));
  if (!got.every(Boolean)) ctx.ok(`前提: 手が全部の画面に届く（${JSON.stringify(m)}）`, false, got);
}
// 番の人の画面から打つ（ply も count も持たない局面のゲーム用。手が届いたかは局面の中身で見る）
const turnAct = async (ctx, m) => { for (const p of ctx.pages) if (await q(p, () => window.__o.canMove && window.__s.turn === window.__o.me)) { await act(ctx, p, m); return; } ctx.ok('前提: 番の人がいる', false); };
// 描き替えごとに、fn（文字列にした関数）の返す値を時刻つきで window.__w に書き留める
const watch = (p, fn) => q(p, (src) => {
  const f = eval(`(${src})`), id = (window.__wid = (window.__wid ?? 0) + 1);
  window.__w = [];
  const go = () => { if (window.__wid !== id) return; window.__w.push({ t: performance.now(), v: f() }); requestAnimationFrame(go); };
  requestAnimationFrame(go);
}, String(fn));
const watched = (p) => q(p, () => { window.__wid++; return window.__w; });
// 値が変わった所だけにする
const steps = (L, f = (v) => v) => L.map((x) => [x.t, f(x.v)]).filter((x, i, a) => !i || JSON.stringify(x[1]) !== JSON.stringify(a[i - 1][1]));
// 動いている CSS の動きの進み（ms。負の遅れで続きから始めた分も足す）を、名前と付いている物ごとに
const PROGRESS = `() => Object.fromEntries(document.getAnimations().filter((a) => a instanceof CSSAnimation && document.getElementById('board').contains(a.effect.target)).map((a) => [a.animationName + '@' + (a.effect.target.dataset.ph ?? a.effect.target.className), Math.round((a.currentTime ?? 0) - a.effect.getTiming().delay)]))`;
// 同じ動きが始めへ戻った（進みが 60ms を超えて減った）所
const rewinds = (L) => { const last = {}, out = []; for (const { t, v } of L) for (const [k, x] of Object.entries(v)) { if (last[k] !== undefined && x < last[k] - 60) out.push([Math.round(t - L[0].t), k, last[k], x]); last[k] = x; } return out; };

/* ---------- 三すくみの駒を指で ---------- */
async function sukumiFinger(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await from(ctx);
  const me = (await q(pages[0], () => window.__o.canMove)) ? pages[0] : pages[1], other = pages.find((p) => p !== me);
  const cdp = await me.context().newCDPSession(me), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }] });
  await q(me, () => document.querySelector('.sk-grid').scrollIntoView({ block: 'center' }));
  await sleep(500);
  const mid = (sel, n = 0) => q(me, ([sel, n]) => { const e = document.querySelectorAll(sel)[n], b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, d: e.dataset.drop, txt: e.textContent }; }, [sel, n]);
  const lift = async () => { // つまんで少し動かし、行き先が出るまで
    const a = await mid('.sk-cell.grab', 1);
    await touch('touchStart', a.x, a.y); await sleep(60);
    for (let i = 1; i <= 4; i++) { await touch('touchMove', a.x, a.y - i * 5); await sleep(30); }
    return a;
  };
  const ghost = () => q(me, () => { const e = document.querySelector('.grab-ghost'), b = e?.getBoundingClientRect(); return e && { x: b.left + b.width / 2, y: b.top + b.height * 0.75, txt: e.textContent, w: b.width }; });
  const at0 = await q(me, () => ({ y: scrollY, ply: window.__s.ply, last: window.__s.last }));
  let a = await lift();
  ok('1 つまむと、駒の写しが浮いて、行き先が光る', (await ghost())?.txt === a.txt && (await q(me, () => document.querySelectorAll('.sk-cell.target').length)) > 0, { a, g: await ghost() });
  // 盤の外で離す
  const out = await q(me, () => { const b = document.querySelector('.sk-grid').getBoundingClientRect(); return { x: b.left + b.width / 2, y: Math.max(4, b.top - 30) }; });
  await touch('touchMove', out.x, out.y); await sleep(80); await touch('touchEnd'); await sleep(700);
  ok('2 盤の外で離すと、動かず写しが消える', (await q(me, () => window.__s.ply)) === at0.ply && !(await ghost()), await ghost());
  // 選んだままなら、いちど押して外す
  if (await q(me, () => !!document.querySelector('.sk-cell.selected'))) { await me.click('.sk-cell.selected'); await sleep(500); }
  a = await lift();
  const t = await mid('.sk-cell.target');
  for (let i = 1; i <= 5; i++) { await touch('touchMove', a.x + (t.x - a.x) * i / 5, a.y - 20 + (t.y - a.y + 20) * i / 5); await sleep(40); }
  const g = await ghost();
  ok('3 写しが指に付いてきて、行き先のマスが光る', g && near(g.x, t.x, 5) && near(g.y, t.y, 5) && (await q(me, () => document.querySelector('.grab-over')?.dataset.drop)) === t.d, { g, t });
  await shot(me, 'sukumi-finger');
  await record(other, { pc: `.sk-piece[data-fly="mv:${at0.ply + 1}"]` }, '.sk-grid');
  await touch('touchEnd');
  ok('4 離すと、その行き先への手になる（両方の画面）', (await Promise.all(pages.map((p) => waitFor(p, ([n, d]) => window.__s.ply === n && window.__s.last.d === d, [at0.ply + 1, Number(t.d)], 5000)))).every(Boolean), await q(me, () => window.__s.last));
  await sleep(900);
  const v = slide(await take(other, 'pc'));
  ok('5 相手の画面では、駒が元のマスから滑ってくる', v.D > 20 && v.mid >= 5 && !v.back, v);
  ok('6 つまんでいる間、ページは動かない', (await q(me, () => scrollY)) === at0.y && !(await ghost()));
  return { t, v };
}

/* ---------- 重さの手番 ---------- */
async function omosaAgain(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx, { t: [0, 3], mv: 1, turn: 0 });
  const top = () => Promise.all(pages.map((p) => q(p, () => document.querySelector('.sg-grid').getBoundingClientRect().top - document.querySelector('.om-clock').getBoundingClientRect().top))), top0 = await top();
  for (const [n, f, d] of [[1, 24, 18], [2, 18, 12]]) {
    for (const p of pages) await record(p, { pc: `.sg-piece[data-fly="sq:${d}:1"]` }, '.sg-grid');
    await play(ctx, f * 36 + d);
    await sleep(1000);
    if (n === 1) ok('3 1手目で盤が上下にずれない（動いた順の帯の場所を、始めから空けてある）', (await top()).every((x, i) => near(x, top0[i], 1)), [top0, await top()]);
    for (const [i, p] of pages.entries()) {
      // 浮いたまま滑って置かれるので、始めと置く前の数こまは 8px ほど上にずれる
      const P = await take(p, 'pc'), w = P[0].w, e = P.at(-1), v = { D: Math.round(Math.hypot(P[0].x - e.x, P[0].y - e.y)), mid: P.filter((x) => { const d = Math.hypot(x.x - e.x, x.y - e.y); return d > 4 && d < w; }).length, back: P.slice(1).filter((x, k) => Math.hypot(x.x - e.x, x.y - e.y) > Math.hypot(P[k].x - e.x, P[k].y - e.y) + 9).length };
      ok(`${n} ${who(i)}: ${n}手目の駒が、前のマスから滑ってくる`, near(v.D, w * 1.1, w * 0.2) && v.mid >= 5 && !v.back, { ...v, w, path: P.slice(0, 24).map((x) => [Math.round(x.t - P[0].t), Math.round(x.x), Math.round(x.y)]) });
      out[n + who(i)] = v;
    }
  }
  ok('前提: 2手とも同じ人が動かした', await q(pages[0], () => window.__s.hist.length === 2 && window.__s.ply === 2 && window.__s.t.join() === '2,3'), await q(pages[0], () => window.__s.t));
  return out;
}

/* ---------- 灯りの陣取り ---------- */
async function akariReview(ctx) {
  const { ok, sleep, shot, pages } = ctx, lamps = Array(81).fill(null), order = [0, 40, 1, 22, 2, 58, 9, 38, 10, 42, 11]; // 1番手を隅に固めて、2番手（ゲスト）が勝つ（紙吹雪が出るはずの画面）
  order.forEach((c, i) => { lamps[c] = i % 2; });
  await from(ctx, { lamps, order, turn: 1 }, async () => {
    for (const p of pages) await q(p, () => { // 鳴った音（開始の時刻と長さ）と紙吹雪
      window.__au = []; window.__conf = 0;
      const st = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function () { window.__au.push({ t: performance.now(), d: this.buffer?.duration }); return st.apply(this, arguments); };
      new MutationObserver((L) => { for (const m of L) for (const n of m.addedNodes) if (n.classList?.contains('confetti')) window.__conf++; }).observe(document.body, { childList: true, subtree: true });
    });
  });
  for (const p of pages) await p.click('#status'); // 音の準備
  await turnAct(ctx, 70);
  await sleep(700);
  const g = pages[1], t0 = await q(g, () => performance.now());
  ok('前提: まだ数え上げの途中', await q(g, () => !!document.querySelector('.ak-cell.cnt') && !window.__stamp && Number(document.querySelector('.ak-grid').dataset.endHold) > 1500), await q(g, () => document.querySelector('.ak-grid')?.dataset.endHold));
  await g.click('button:has-text("ふりかえり（最初から見る）")');
  await sleep(6500);
  await shot(g, 'akari-review'); await shot(pages[0], 'akari-host');
  const L = await Promise.all(pages.map((p) => q(p, () => ({ st: window.__stamp, conf: window.__conf, au: window.__au, main: document.querySelector('.status-main').textContent, now: performance.now() }))));
  ok('前提: ゲストの勝ちで終わった', L[0].main.includes('あなたの負け'), L[0].main);
  ok('1 ゲスト: ふりかえりの画面のまま', L[1].main === 'ふりかえり', L[1].main);
  ok('2 ゲスト: 判子も紙吹雪も出ない', !L[1].st && L[1].conf === 0, L[1]);
  ok('3 ゲスト: ふりかえりへ移ったあと、音が鳴らない', L[1].au.filter((x) => x.t > t0 + 400).length === 0, { t0, au: L[1].au });
  ok('4 ホスト（移らない画面）: 判子が出て、勝ち負けの音が鳴る', !!L[0].st && L[0].au.some((x) => x.t > L[0].now - 6000), L[0]);
  return L.map((x) => ({ st: x.st, conf: x.conf, au: x.au.length }));
}

/* ---------- 多数決の陣地の3本・4本の列 ---------- */
async function tasuuCols(ctx, n) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx, { zones: [n === 3 ? [1, 0, 2, 0] : [1, 2, 3, 0], [], [], [], []], moves: 4, turn: 0 }, () => q(ctx.host, () => { window.__G.cpu = () => null; }));
  await pages[1].setViewportSize({ width: 320, height: 640 });
  await sleep(500);
  for (const p of pages) await watch(p, () => { const z = document.querySelector('.tsu-zone'), f = document.querySelector('.tsu-fly'); return { cols: z.querySelectorAll('.tsu-col').length, lead: !!z.querySelector('.tsu-col.lead'), fly: !!f, pts: document.querySelector('[data-roll="tsu0"]').textContent.split(/\D/)[0] }; });
  await q(pages[0], () => document.querySelector('.tsu-row').scrollIntoView({ block: 'center' }));
  await turnAct(ctx, 0);
  await sleep(650); await shot(pages[0], `tasuu-${n}-mid`); await sleep(2300);
  for (const [i, p] of pages.entries()) {
    await shot(p, `tasuu-${n}-${i}`);
    const L = await watched(p), t = (f) => L.find((x) => f(x.v))?.t ?? NaN;
    const v = await q(p, () => {
      const z = document.querySelector('.tsu-zone'), b = z.getBoundingClientRect(), R = (e) => { const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom, w: x.width, h: x.height, n: e.querySelectorAll('.tsu-stone').length, lead: e.classList.contains('lead'), c: e.className }; };
      return { z: R(z), cols: [...z.querySelectorAll('.tsu-col')].map(R), st: [...z.querySelectorAll('.tsu-stone')].map(R), pt: Number(z.querySelector('.tsu-pt').textContent), roll: document.querySelector('[data-roll="tsu0"]').textContent.split(/\D/)[0], wide: document.documentElement.scrollWidth - innerWidth };
    });
    ok(`1 ${who(i)}: 人ごとの${n}本の列に分かれ、石の数が合う`, v.cols.map((x) => x.n).join() === (n === 3 ? '3,1,1' : '2,1,1,1'), v.cols);
    ok(`2 ${who(i)}: 列どうしが重ならず、陣地の中に収まる`, v.cols.every((c, k) => c.l >= v.z.l - 0.5 && c.r <= v.z.r + 0.5 && (!k || c.l >= v.cols[k - 1].r - 0.5)) && v.wide <= 0, v);
    ok(`3 ${who(i)}: 石が丸く、10px 以上ある`, v.st.every((x) => x.w >= 10 && near(x.w, x.h, 1)), v.st.map((x) => [x.w, x.h]));
    ok(`4 ${who(i)}: 並ぶ → 取った人の列が光る → 点の札が飛ぶ → 点が増える、の順`, t((x) => x.cols === n) < t((x) => x.lead) && t((x) => x.lead) <= t((x) => x.fly) && t((x) => x.fly) < t((x) => x.pts !== '0') && v.roll === String(v.pt), { a: [t((x) => x.cols === n), t((x) => x.lead), t((x) => x.fly), t((x) => x.pts !== '0')], roll: v.roll, pt: v.pt });
    out[who(i)] = { zone: Math.round(v.z.w), col: v.cols.map((x) => Math.round(x.w)), stone: Math.round(v.st[0].w) };
  }
  return out;
}

/* ---------- 将棋の成り ---------- */
// 成った駒の字と幅を、描き替えごとに見る。sel = 駒の入れ物
const FLIP = { many: `() => { const g = document.querySelector('.sg3-face'); return g && { txt: g.querySelector('text').textContent, pro: g.parentNode.classList.contains('promoted'), w: Math.hypot(...['a', 'b'].map((k) => new DOMMatrixReadOnly(getComputedStyle(g).transform === 'none' ? '' : getComputedStyle(g).transform)[k])) * (parseFloat(getComputedStyle(g).scale) || 1), an: g.getAnimations().length }; }`,
  two: `() => { const g = document.querySelector('.sg-piece[data-fly^="mv:"]'); return g && { fly: g.dataset.fly, txt: g.textContent, w: (parseFloat(getComputedStyle(g).scale) || 1), an: 0 }; }` };
function flipOf(L) {
  const P = L.filter((x) => x.v), z = P.at(-1)?.v.txt, k = P.findIndex((x) => x.v.txt === z), low = P.reduce((a, x) => (x.v.w < a.v.w ? x : a), P[0]);
  return { a: P[0]?.v.txt, z, swap: Math.round(P[k]?.t - P[0]?.t), low: low && Math.round(low.v.w * 100) / 100, lowAt: Math.round(low?.t - P[0]?.t), end: P.at(-1)?.v.w };
}
async function shogiMany(ctx, n) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  // 先手の飛を、玉を取らずに成れるマスへ動ける所に置く
  const pos = await q(ctx.host, async (n) => {
    const { [`_test${n}`]: T } = await import(new URL(`js/games/shogi${n}.js`, location.href).href), hands = Array.from({ length: n }, () => Array(8).fill(0));
    const b0 = T.initialBoard();
    for (let i = 0; i < b0.length; i++) {
      if (b0[i]) continue;
      const board = b0.slice(); board[i] = 7;
      const m = T.legalMoves(board, hands, 0).find((m) => m.f === i && m.pr && !board[m.t]);
      if (m) return { board, m };
    }
    return null;
  }, n);
  ok('前提: 成れる手がある', !!pos);
  await from(ctx, { board: pos.board }, () => q(ctx.host, () => { window.__G.cpu = () => null; }));
  for (const p of pages) await watch(p, FLIP.many);
  await play(ctx, pos.m);
  await sleep(1200);
  for (const [i, p] of pages.entries()) {
    const v = flipOf(await watched(p));
    ok(`1 ${who(i)}: 始めは「飛」で、裏返る途中で「龍」に変わる（0.1〜0.3秒）`, v.a === '飛' && /[龍竜]/.test(v.z) && v.swap >= 90 && v.swap <= 300, v);
    ok(`2 ${who(i)}: 字が変わるころに細くなり、元の幅へ戻る`, v.low < 0.35 && near(v.lowAt, v.swap, 70) && near(v.end, 1, 0.03), v);
    ok(`3 ${who(i)}: 成った印が付く`, await q(p, () => !!document.querySelector('.sg3-piece.promoted .sg3-face')));
    await shot(p, `shogi${n}-${i}`);
    out[who(i)] = v;
  }
  return out;
}
async function shogiUndo(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx);
  for (const m of [{ f: 56, t: 47 }, { f: 24, t: 33 }]) { await play(ctx, m); await sleep(500); }
  const me = (await q(pages[0], () => window.__o.canMove)) ? pages[0] : pages[1], other = pages.find((p) => p !== me);
  for (const n of [1, 2]) {
    for (const p of pages) await watch(p, FLIP.two);
    await play(ctx, { f: 64, t: 16, pr: true });
    await sleep(1500);
    for (const [i, p] of pages.entries()) {
      const L = (await watched(p)).filter((x) => x.v?.fly === 'mv:3'), v = flipOf(L);
      ok(`${n} ${who(i)}: ${n === 1 ? '成る' : '待ったのあと、同じ成りをもう一度指す'}と、「角」から裏返って「馬」になる`, v.a === '角' && v.z === '馬' && v.low < 0.35, v);
      out[n + who(i)] = v;
    }
    if (n === 2) break;
    await me.click('button:text-is("待った")');
    await other.click('.undo-ask button:has-text("いいよ")');
    ok('前提: 両方の画面で1手戻る', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s.ply === 2, null, 6000)))).every(Boolean));
    await sleep(800);
  }
  await shot(me, 'shogi-undo');
  return out;
}

/* ---------- 点と線 ---------- */
async function dotsEnd(ctx) {
  const { ok, sleep, shot, pages } = ctx, lines = Array(24).fill(1), out = {};
  // 3×3。線0（左上の四角の上の辺）と線11（右下の四角の下の辺）だけ残す
  lines[0] = null; lines[11] = null;
  await from(ctx, { lines, boxes: [null, 1, 1, 0, 0, 1, 0, 0, null], count: 22, turn: 0 });
  const LOOK = () => ({ again: document.querySelector('.dt-again')?.textContent ?? '', op: Number(getComputedStyle(document.querySelector('.dt-again') ?? document.body).opacity), pop: [...document.querySelectorAll('.dt-box')].findIndex((e) => e.classList.contains('pop')), lit: [...document.querySelectorAll('.dt-box')].filter((e) => e.classList.contains('cnt')).length, sc: [...document.querySelectorAll('#status .status-sub b.pl')].map((e) => e.textContent.replace(/\D+/g, '')).join('-') });
  for (const p of pages) await watch(p, LOOK);
  await play(ctx, 0);
  await sleep(300); await shot(pages[1], 'dots-again'); await sleep(1700);
  for (const [i, p] of pages.entries()) {
    const L = await watched(p), A = L.filter((x) => x.v.again && x.v.op > 0.3);
    ok(`1 ${who(i)}: 取った四角がはね、「もう1本！」が出て消える`, L.some((x) => x.v.pop === 0) && A.length > 20 && A[0].v.again === 'もう1本！' && L.at(-1).v.op < 0.1, { n: A.length, end: L.at(-1).v });
    await watch(p, LOOK);
  }
  await play(ctx, 11);
  await sleep(1200); await shot(pages[1], 'dots-count'); await sleep(3300);
  for (const [i, p] of pages.entries()) {
    const S = steps(await watched(p), (v) => v.sc).filter((x) => x[1].includes('-')), from0 = S.slice(S.findIndex((x) => x[1] === '0-0')), st = await q(p, () => window.__stampAt);
    ok(`2 ${who(i)}: 点が 0 から、席の順に1つずつ数え上がる`, from0.map((x) => x[1]).join(' ') === '0-0 1-0 2-0 3-0 4-0 5-0 6-0 6-1 6-2 6-3', S.map((x) => x[1]));
    ok(`3 ${who(i)}: 判子は、数え終わったあと`, st > from0.at(-1)[0], Math.round(st - from0.at(-1)[0]));
    ok(`4 ${who(i)}: 勝った人の四角6つが光る`, (await q(p, () => document.querySelectorAll('.dt-box.win.p0').length)) === 6);
    out[who(i)] = from0.map((x) => Math.round(x[0] - from0[0][0]));
  }
  return out;
}

/* ---------- あっち向いてホイ ---------- */
async function acchiHoi(ctx) {
  const { ok, sleep, shot, pages } = ctx, [h, g] = pages, out = {};
  await from(ctx);
  await act(ctx, h, { t: 'pick', r: 1, v: 'g' }); await act(ctx, g, { t: 'pick', r: 1, v: 'c' });
  await sleep(1200);
  await act(ctx, g, { t: 'pick', r: 2, v: 'u' });
  await q(g, () => { document.documentElement.dataset.skin = 'yoru'; }); // ゲストは夜の色で見る
  for (const p of pages) await watch(p, () => ({ f: document.querySelector('.acm-finger')?.textContent ?? '', a: document.querySelector('.acm-arrow')?.classList.contains('on') ?? false, ring: !!document.querySelector('.acm-face.hit'), plus: document.querySelector('.acm-plus')?.textContent ?? '', b: document.querySelector('.ys-last')?.textContent ?? '', pts: [...document.querySelectorAll('.ys-left')].map((e) => parseInt(e.textContent, 10)).reduce((x, y) => x + y, 0) }));
  await act(ctx, h, { t: 'pick', r: 2, v: 'u' });
  await sleep(1000); await shot(h, 'acchi-turn'); await sleep(420); await shot(g, 'acchi-plus'); await sleep(1500);
  for (const [i, p] of pages.entries()) {
    const L = (await watched(p)).filter((x) => x.v.f), t0 = L[0].t, t = (f) => Math.round((L.find((x) => f(x.v))?.t ?? NaN) - t0);
    const v = { f: t((x) => x.f === '👆'), a: t((x) => x.a), hoi: t((x) => x.b === 'ホイ！'), ring: t((x) => x.ring), plus: t((x) => x.plus === '+1点'), pts: t((x) => x.pts === 1), first: L[0].v };
    ok(`1 ${who(i)}: 始めは「あっち向いて…」で、指は ✊・顔の矢印は出ていない`, L[0].v.b === 'あっち向いて…' && L[0].v.f === '✊' && !L[0].v.a && L[0].v.pts === 0, L[0].v);
    ok(`2 ${who(i)}: 「ホイ！」で、指と顔が同じこまで向く（約0.7秒）`, v.f === v.a && v.f === v.hoi && near(v.f, 700, 120), v);
    ok(`3 ${who(i)}: 赤い輪・「+1点」・点の数は、向いたあとに一緒に出る（約1.15秒）`, v.ring === v.plus && v.ring === v.pts && near(v.ring, 1150, 120), v);
    ok(`4 ${who(i)}: 「+1点」は消え、もう一度は出ない`, !L.at(-1).v.plus || (await q(p, () => Number(getComputedStyle(document.querySelector('.acm-plus')).opacity))) < 0.05, steps(L, (x) => x.plus));
    out[who(i)] = v;
  }
  return out;
}

/* ---------- じゃんけん階段 ---------- */
async function kaidanClimb(ctx) {
  const { ok, sleep, shot, pages } = ctx, [h, g] = pages, out = {};
  await from(ctx);
  const seat = await q(h, () => window.__o.me);
  await act(ctx, g, { t: 'pick', r: 1, v: 'g' });
  for (const p of pages) await watch(p, `() => { const e = document.querySelectorAll('.kd-piece'), n = document.querySelectorAll('.kd-num'); return { left: parseFloat(e[${seat}].style.left), other: parseFloat(e[${1 - seat}].style.left), num: n[${seat}].textContent, chant: document.querySelector('.kd-chant').textContent, hop: e[${seat}].getAnimations().some((a) => a.animationName === 'kd-hop'), picked: window.__s.r }; }`);
  await act(ctx, h, { t: 'pick', r: 1, v: 'p' });
  await sleep(900); await shot(g, 'kaidan-mid'); await sleep(1700); await shot(g, 'kaidan-end');
  for (const [i, p] of pages.entries()) {
    const L = (await watched(p)).filter((x) => x.v.picked === 2), S = steps(L, (v) => [v.num, v.chant]), gap = S.slice(2).map((x, k) => Math.round(x[0] - S[k + 1][0])), left = steps(L, (v) => v.left).map((x) => x[1]);
    ok(`1 ${who(i)}: 1段ずつ6段上り、数と掛け声が同じこまで1つずつ進む`, S.map((x) => x[1].join(' ')).join('|') === '0/30段 |1/30段 パ|2/30段 パイ|3/30段 パイナ|4/30段 パイナツ|5/30段 パイナツプ|6/30段 パイナツプル', S.map((x) => x[1]));
    ok(`2 ${who(i)}: 1段は約0.26秒`, gap.every((x) => near(x, 260, 90)), gap);
    ok(`3 ${who(i)}: コマが7か所を順に進み、負けた人のコマは動かない`, left.length === 7 && left.every((x, k) => !k || x > left[k - 1]) && steps(L, (v) => v.other).length === 1, left);
    ok(`4 ${who(i)}: 1段ごとに跳ねる`, L.filter((x) => x.v.hop).length > 30, L.filter((x) => x.v.hop).length);
    out[who(i)] = gap;
  }
  return out;
}

/* ---------- 次を選んでも、前の手の動きが流れ直さない ---------- */
async function sensouPick(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await from(ctx, null, async () => { for (const p of pages) await q(p, () => { const G = window.__G, f = G.init; G.init = function () { const s = f.apply(this, arguments); s.hands = s.hands.map(() => [2, 2]); return s; }; }); });
  const a = (await q(pages[0], () => window.__o.canMove)) ? pages[0] : pages[1], b = pages.find((p) => p !== a), to = await q(b, () => window.__o.me);
  const LOOK = `() => ({ an: (${PROGRESS})(), up: document.querySelectorAll('[data-ph="${to}:0"] .ss-finger.up').length, sel: document.querySelectorAll('.ss-hand.selected').length })`;
  await watch(b, LOOK);
  await act(ctx, a, { t: 'atk', from: 0, to, hand: 0 });
  await sleep(200);
  await b.click(`[data-ph="${to}:1"]`); // 動きの途中で、自分の手を選ぶ
  await sleep(1300);
  await b.click(`[data-ph="${to}:1"]`); await sleep(200); await b.click(`[data-ph="${to}:0"]`); // 終わったあとで選び直す
  await sleep(700); await shot(b, 'sensou-pick');
  const L = await watched(b), R = rewinds(L.map((x) => ({ t: x.t, v: x.v.an }))), up = steps(L, (v) => v.up).map((x) => x[1]), sel = steps(L, (v) => v.sel).map((x) => x[1]);
  ok('前提: 動きが見えていて、手を選べた', L.some((x) => Object.keys(x.v.an).some((k) => k.startsWith('snt-reach'))) && sel.join() === '0,1,0,1', sel);
  ok('1 選んでも、伸びる手の動きが始めへ戻らない', !R.filter((x) => /snt-reach|snt-boom/.test(x[1])).length, R);
  ok('2 指は 2 → 3 → 4 と1回だけ立つ', up.join() === '2,3,4', up);
  const late = L.filter((x) => x.t > L[0].t + 1700 && Object.keys(x.v.an).some((k) => /snt-/.test(k)));
  ok('3 動きが終わったあとの選び直しでは、何も動かない', !late.length, late[0]);
  return { R, up };
}
async function yubisumaPick(ctx) {
  const { ok, sleep, shot, pages } = ctx, [h, g] = pages;
  await from(ctx);
  const pick = async (p, r) => act(ctx, p, await q(p, (r) => ({ t: 'pick', r, up: 2, ...(window.__s.parent === window.__o.me ? { call: 3 } : {}) }), r));
  await pick(g, 1);
  await watch(h, `() => ({ an: (${PROGRESS})(), b: document.querySelector('.ys-last')?.textContent ?? '', lit: document.querySelectorAll('.ysm-t.lit').length, sel: document.querySelectorAll('.ys-choice.on').length })`);
  await pick(h, 1);
  await sleep(700);
  await h.click('.ys-pick .ys-choice >> nth=1'); // 数えている途中で選ぶ
  await sleep(2600);
  await h.click('.ys-pick .ys-choice >> nth=0'); // 数え終わったあとで選ぶ
  await sleep(900); await shot(h, 'yubisuma-pick');
  const L = (await watched(h)).filter((x) => x.v.b), lit = steps(L, (v) => v.lit).map((x) => x[1]), sel = steps(L, (v) => v.sel).map((x) => x[1]), ban = steps(L, (v) => v.b).map((x) => x[1]);
  ok('前提: 途中とあとで、本数を選べた', sel.join() === '0,1' && L.at(-1).v.sel === 1, sel);
  ok('1 数え上げは 0 → 4 の1回だけ', lit.join() === '0,1,2,3,4', lit);
  ok('2 帯の文は、数えたあと結果に変わったまま', ban.length === 5 && ban.at(-1).includes('はずれ'), ban);
  const R = rewinds(L.map((x) => ({ t: x.t, v: x.v.an }))), late = L.filter((x) => x.t > L[0].t + 3350 && Object.keys(x.v.an).length);
  ok('3 数え終わったあとの選び直しでは、何も動かない', !late.length, late[0]);
  return { R, lit };
}

/* ---------- ためてビーム（観戦の人） ---------- */
async function tameWatch(ctx) {
  const { ok, sleep, shot, pages } = ctx, [h, g] = pages, out = {};
  await from(ctx);
  await act(ctx, h, { t: 'act', r: 1, a: 'charge' }); await act(ctx, g, { t: 'act', r: 1, a: 'charge' });
  const w = await ctx.join('観戦');
  await grabState(w, ctx.game);
  await w.evaluate(() => document.querySelector('.play-menu')?.scrollHeight);
  await sleep(1500);
  await act(ctx, h, { t: 'act', r: 2, a: 'charge' });
  ok('前提: 観戦の人の画面が拾える', await waitFor(w, () => !!window.__s && window.__s.round === 2, null, 6000));
  const all = [h, g, w], nm = (i) => ['ホスト', 'ゲスト', '観戦'][i];
  await act(ctx, g, { t: 'act', r: 2, a: 'guard' });
  await sleep(700);
  const st = await Promise.all(all.map((p) => q(p, () => [...document.querySelectorAll('.tb-player')].sort((a, b) => a.dataset.p - b.dataset.p).map((e) => e.querySelector('.tb-stat').textContent.match(/ため (\S)/)[1]).join())));
  const seat = await q(h, () => window.__o.me), full = seat ? '1,2' : '2,1';
  ok('1 対局している2人には、相手のためが「？」', st[0] === (seat ? '？,2' : '2,？') && st[1] === (seat ? '1,？' : '？,1'), st);
  ok('2 観戦の人には、全員のためが見える', st[2] === full, st);
  for (const p of all) await watch(p, () => { const l = document.querySelector('.tbm-ray'), f = document.querySelector('.tbm-fx.spark'); return { off: l ? parseFloat(getComputedStyle(l).strokeDashoffset) / l.getTotalLength() : null, spark: f ? Number(getComputedStyle(f).opacity) : 0, shake: !!document.querySelector('.tb-player.shake') }; });
  await act(ctx, g, { t: 'act', r: 3, a: 'charge' });
  await act(ctx, h, { t: 'act', r: 3, a: 'beam', to: 1 - seat });
  await sleep(300); await shot(w, 'tame-beam'); await sleep(2000);
  for (const [i, p] of all.entries()) {
    const L = await watched(p), B = L.filter((x) => x.v.off !== null), d = B.map((x) => x.v.off), hitAt = B.find((x) => x.v.off < 0.02)?.t, sp = L.find((x) => x.v.spark > 0.1)?.t;
    ok(`3 ${nm(i)}: ビームが撃った人から相手へ伸び（約0.42秒）、届いてから 💥`, d[0] > 0.75 && d.filter((x) => x > 0.05 && x < 0.95).length >= 8 && d.every((x, k) => !k || x <= d[k - 1] + 0.01) && near(hitAt - B[0].t, 420, 120) && near(sp - hitAt, 30, 90), { d0: d[0], n: d.length, ms: hitAt - B[0]?.t, sp: sp - hitAt });
    out[nm(i)] = Math.round(hitAt - B[0].t);
  }
  return { st, out };
}

/* ---------- 以心伝心の「親に合わせる」 ---------- */
async function ishinOya(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  for (const p of pages) { await grabState(p, ctx.game); await armStamp(p); }
  await q(ctx.host, () => { window.__G.cpu = (s, p) => (s.said[p] ? null : { t: 'ans', q: s.q, text: 'ちがうこたえ' + p }); window.__G.cpuDelay = () => 300; });
  await startGame(ctx);
  ok('前提: 1問目が始まる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'open', null, 15000)))).every(Boolean));
  await sleep(1200);
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me))), n = await q(pages[0], () => window.__s.n), oya = 0;
  // 親（1問目は席0）と同じ答えの人が1人いるように、答えを決める。親が CPU の席なら、部屋を作った人がその答えに合わせる
  const text = seats.includes(oya) ? 'りんご' : 'ちがうこたえ' + oya, same = seats.includes(oya) ? seats.find((x) => x !== oya) : seats[0];
  await watch(pages[0], CARDS); await watch(pages[1], CARDS);
  for (const [i, p] of pages.entries()) await q(p, (text) => window.__o.onMove({ t: 'ans', q: 0, text }), seats[i] === oya || seats[i] === same ? text : 'べつのこたえ');
  ok('前提: 答えを見せる場面になる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s.phase === 'shown', null, 12000)))).every(Boolean));
  await sleep(1000); await shot(pages[1], 'ishin-wait'); await sleep(1600); await shot(pages[1], 'ishin-done');
  for (const [i, p] of pages.entries()) {
    const L = (await watched(p)).filter((x) => x.v.length), t0 = L[0].t, face = (f) => Math.round((L.find((x) => f(x.v))?.t ?? NaN) - t0), open = (c) => c.cos > 0.95; // 表が見えきった
    const others = face((v) => v.filter((c) => !c.oya).every(open)), mine = face((v) => v.filter((c) => c.oya).every(open)), early = L.find((x) => x.v.filter((c) => c.oya).some((c) => c.cos > 0))?.t - t0, end = L.at(-1).v, gather = face((v) => v[0].oya && v[1].match), pts = face((v) => v[0].pts > 0.5);
    ok(`1 ${who(i)}: 親の札は1枚だけ 👑 が付き、ほかの札より約0.9秒遅れて返る`, end.filter((c) => c.oya).length === 1 && end.find((c) => c.oya).name.startsWith('👑') && near(mine - others, 900, 200) && early > others, { others, mine, early });
    ok(`2 ${who(i)}: 返ったあと、同じ答えの札だけが親のとなりに並んで光り、ほかは薄い`, end[0].oya && end[0].match && end[1].match && end.length > 2 && end.slice(2).every((c) => !c.match && c.miss) && gather >= mine - 150 && end.length === n, { gather, end });
    ok(`3 ${who(i)}: 点は、寄ったあとに出る`, pts > gather, { pts, gather });
    out[who(i)] = { others, mine, gather, pts };
  }
  return { seats, out };
}
const CARDS = `() => window.__s?.phase !== 'shown' ? [] : [...document.querySelectorAll('.flip-row .flip-card')].map((e) => { const m = getComputedStyle(e.querySelector('.fc-front')).transform, c = m === 'none' ? 1 : new DOMMatrixReadOnly(m).m11, a = document.querySelector('.cc-opps .flip-after'); return { oya: e.classList.contains('oya-card'), match: e.classList.contains('oya-match'), miss: e.classList.contains('oya-miss'), name: e.querySelector('.fc-name').textContent, cos: c, pts: a ? Number(getComputedStyle(a).opacity) : 0 }; })`;
