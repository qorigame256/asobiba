// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、動いている途中の見た目を、描き替えごとに位置・傾き・濃さを書き留めて確かめる（2026-12-23。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1223.mjs [名前 …]
//   intro-3・intro-10・intro-10s … 3人（幅320）・10人（幅390・320）の顔合わせ: 名前の札が画面に収まり、重ならず、スタート！に替わる
//   vote-arrows … ワードウルフ（人5人）の開票: 矢印が1本ずつ順に引かれ、着くたびに札の数が増える（全員の画面）
//   sweep       … 大富豪の場が流れる札: 場のまん中から、次に出す人の札（自分なら下）へ少しずつ滑る
//   flip-kaburi・flip-ishin・flip-heitai … 一斉に裏返す: 全員の札が同じ角度で同時に返り、返り切るまで点が見えない。最後まで遊ぶ。kaburi は結果の折れ線が引かれるのも見る
//   check-line  … 将棋の王手の線が 0 から引かれ、間のマスに色が付く（両方の画面）
//   press-card  … 大富豪の場の札を押したままにすると、0.5秒で大きな札がふくらんで出て、離すと消える
//   ff-sensou・ff-wanage … CPU だけになったら早送り（人が先に抜けるゲームは、ほかに大富豪・七並べ（unverified-1222d.mjs）・ババ抜き。数えたのは ff-sim.mjs）。前の手の動きが長いゲームは、動きが終わるまで待つ
//   tenbin-27   … てんびん当ての27個: 玉の大きさ・はみ出し・棒と皿が少しずつ傾く
//   speed-line  … ○×クイズの速さの線の点が、速い順に出る
//   rule-lit    … 待合室でホストが設定を変えると、ゲストの画面のその行が金色に光って戻る
//   somen-gold  … 流しそうめんの「ゆっくり」の流れる速さと、金のそうめんをつまんだ音
//   meoshi-reel … 目押しそろえの帯が、最後の速い回でも1こまを飛ばさずに流れる
//   conn-retry  … ネットが切れたまま部屋に入り、つながってから「↻ もう一度つなぐ」で部屋に入れる
//   omosa-slide … 重さの手番の時計の印が、前の目盛りから今の目盛りまで少しずつ滑る（両方の画面）
//   freeze-yield … 裏で止められたタブ（JavaScript を丸ごと止める）が、別のタブで部屋に戻ったあとで動き出すと、黙って部屋を出る
//   win-line    … 四目並べの決め手: 線を引き始めてから判子が出る（両方の画面）
//   kaisen-3    … 海戦ゲームの3人: スマホの幅で3つの海が縦に並んだときの高さ
// 壊す確認の計画は tools/break-plans/unverified-1223.json。
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp, rejoinByCode } from '../probe-kit.mjs';
import { ruleEvals } from '../play-common.mjs';

const g1 = ['--guests', '1'], solo = ['--guests', '0'], small = ['--size', '320x568'];
export const checks = {
  'intro-3': { game: 'kaburi', args: [...solo, ...small], max: 90 },
  'intro-10': { game: 'kaburi', args: [...solo, '--cpus', '7'], max: 90 },
  'intro-10s': { game: 'kaburi', args: [...solo, '--cpus', '6', ...small], max: 90 },
  'vote-arrows': { game: 'wordwolf', args: ['--guests', '4'], max: 150 },
  'sweep': { game: 'daifugo', args: [...g1, '--cpus', '2'], max: 240 },
  'flip-kaburi': { game: 'kaburi', args: [...g1, '--cpus', '3', '--rule', 'rounds=5'], max: 200 },
  'flip-ishin': { game: 'ishin', args: [...g1, '--cpus', '2', '--rule', 'rounds=5', '--rule', 'time=20'], max: 240 },
  'flip-heitai': { game: 'heitai', args: [...g1, '--cpus', '2', '--rule', 'rounds=3'], max: 200 },
  'check-line': { game: 'shogi', args: g1, max: 90 },
  'press-card': { game: 'daifugo', args: [...solo, '--cpus', '3'], max: 120 },
  'ff-sensou': { game: 'sensou', args: [...solo, '--cpus', '3'], max: 500 },
  'ff-wanage': { game: 'wanage', args: [...solo, '--cpus', '4', '--rule', 'rounds=3'], max: 400 },
  'tenbin-27': { game: 'tenbin', args: [...solo, '--rule', 'size=27', '--size', '375x667'], max: 90 },
  'speed-line': { game: 'oxquiz', args: [...g1, '--cpus', '3', '--rule', 'rounds=5'], max: 120 },
  'rule-lit': { game: 'kaburi', args: g1, max: 90 },
  'somen-gold': { game: 'somen', args: [...solo, '--cpus', '1', '--rule', 'time=45', '--rule', 'speed=slow'], max: 150 },
  'meoshi-reel': { game: 'meoshi', args: [...solo, '--cpus', '1', '--rule', 'rounds=5'], max: 200 },
  'conn-retry': { game: 'reversi', args: g1, max: 120 },
  'omosa-slide': { game: 'omosa', args: g1, max: 120 },
  'freeze-yield': { game: 'reversi', args: g1, max: 150 },
  'win-line': { game: 'connect4', args: g1, max: 90 },
  'kaisen-3': { game: 'kaisen', args: [...g1, '--rule', 'players=3'], max: 120 },
};
export default kit({
  'intro-3': (c) => intro(c, 3), 'intro-10': (c) => intro(c, 10), 'intro-10s': (c) => intro(c, 10), 'vote-arrows': voteArrows, sweep,
  'flip-kaburi': (c) => flip(c, 'kaburi'), 'flip-ishin': (c) => flip(c, 'ishin'), 'flip-heitai': (c) => flip(c, 'heitai'),
  'check-line': checkLine, 'press-card': pressCard, 'ff-sensou': (c) => ff(c, 'sensou'), 'ff-wanage': (c) => ff(c, 'wanage'),
  'tenbin-27': tenbin27, 'speed-line': speedLine, 'rule-lit': ruleLit, 'somen-gold': somenGold, 'meoshi-reel': meoshiReel, 'conn-retry': connRetry,
  'omosa-slide': omosaSlide, 'freeze-yield': freezeYield, 'win-line': winLine, 'kaisen-3': kaisen3,
});

/* ---------- 部品 ---------- */
// ゲームの cpu() と同じ考え方の手を、その人の画面から1つ打つ（打てたら true）
const autoMove = (p) => q(p, () => {
  const s = window.__s, o = window.__o, G = window.__G;
  if (!s || !o?.canMove || G.result(s)) return false;
  const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
  const m = G.cpu(s, o.me, rules);
  if (m === null || m === undefined) return false;
  o.onMove(m);
  return true;
});
// 描き替えごとに、選んだ物の見た目を window.__rec[名前] に書き留める。1件 = [時刻, [物ごとの { x, y, w, h（画面の中の場所）, op, m（transform の行列）, dash, bg, txt }]]
const record = (p, specs) => q(p, (specs) => {
  window.__rec = Object.fromEntries(Object.keys(specs).map((k) => [k, []]));
  const f = () => {
    const now = performance.now();
    for (const [k, sel] of Object.entries(specs)) {
      const L = window.__rec[k], es = [...document.querySelectorAll(sel)];
      if (!es.length || L.length > 6000) continue;
      L.push([now, es.map((e) => {
        const r = e.getBoundingClientRect(), c = getComputedStyle(e), M = c.transform === 'none' ? null : new DOMMatrixReadOnly(c.transform);
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, op: Number(c.opacity), m: M && [M.m11, M.m12, M.m22, M.m41, M.m42], dash: parseFloat(c.strokeDashoffset), bg: c.backgroundColor, txt: e.hidden ? '' : e.textContent };
      })]);
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}, specs);
const take = (p, k) => q(p, (k) => window.__rec[k].splice(0), k);
// 記録を、間が空いた所（gap ミリ秒より長く出ていない）で区切る
const split = (L, gap = 200) => { const out = []; for (const x of L) { if (!out.length || x[0] - out.at(-1).at(-1)[0] > gap) out.push([]); out.at(-1).push(x); } return out; };
const near = (a, b, d) => Math.abs(a - b) <= d;
const ready = async (ctx, id, extra) => { for (const p of ctx.pages) { await grabState(p, id); if (extra) await extra(p); } };
const begun = async (ctx) => { for (const p of ctx.pages) ctx.ok('前提: 始まる', await waitFor(p, () => !!window.__o, null, 15000)); };

/* ---------- 顔合わせ ---------- */
async function intro(ctx, n) {
  const { ok, sleep, shot, readyAll, host } = ctx;
  const pages = [...ctx.pages];
  if (n === 10) pages.push(await ctx.join('とてもながいなまえのひと'));
  for (const p of pages) await q(p, () => {
    window.__vs = { grid: null, go: null, end: null, n: 0 };
    const f = () => {
      const g = document.querySelector('.vs-grid'), go = document.querySelector('.vs-go'), V = window.__vs, now = performance.now();
      if (g) V.grid = { t: now, t0: V.grid?.t0 ?? now, W: innerWidth, H: innerHeight, plates: [...g.children].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, op: Number(getComputedStyle(e).opacity), txt: e.textContent, cut: e.scrollWidth > e.clientWidth + 1, fs: parseFloat(getComputedStyle(e).fontSize) }; }) };
      if (go) V.go ??= now; else if (V.go) V.end ??= now;
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  if (n === 10) ok('前提: 10人目が待合室に入る', await waitFor(host, () => document.querySelector('.lobby-list')?.textContent.includes('とてもながい'), null, 15000) && await waitFor(pages[1], () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('準備OK')), null, 15000));
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  ok('前提: 顔合わせが出る', (await Promise.all(pages.map((p) => waitFor(p, () => !!window.__vs.grid, null, 12000)))).every(Boolean));
  await sleep(n * 80 + 100);
  await shot(host, `intro-${n}-host`);
  const out = {};
  for (const [i, p] of pages.entries()) {
    const who = i ? 'ゲスト' : 'ホスト';
    ok(`前提: ${who}の画面でスタート！まで進む`, await waitFor(p, () => !!window.__vs.end, null, 8000));
    const v = await q(p, () => window.__vs), P = v.grid?.plates ?? [];
    ok(`1 ${who}: 名前の札が${n}枚`, P.length === n, P.map((x) => x.txt));
    ok(`2 ${who}: どの札も画面の中に収まる`, P.every((x) => x.l >= 0 && x.r <= v.grid.W && x.t >= 0 && x.b <= v.grid.H), P);
    const hit = P.flatMap((a, j) => P.slice(j + 1).filter((b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5).map((b) => [a.txt, b.txt]));
    ok(`3 ${who}: 札どうしが重ならない`, !hit.length, hit);
    ok(`4 ${who}: スタート！に替わる前に、全部の札が出切っている`, P.every((x) => x.op > 0.98), P.map((x) => x.op));
    out[who] = { cut: P.filter((x) => x.cut).map((x) => x.txt), fs: P[0]?.fs, box: [Math.min(...P.map((x) => x.t)), Math.max(...P.map((x) => x.b))].map(Math.round), showMs: Math.round(v.go - v.grid.t0) };
  }
  return out;
}

/* ---------- 開票の矢印 ---------- */
async function voteArrows(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await ready(ctx, 'wordwolf');
  await startGame(ctx);
  await begun(ctx);
  await sleep(2500);
  for (const p of pages) await record(p, { line: '.va-line', cnt: '.va-cnt' });
  await q(pages[0], () => window.__o.onMove({ t: 'tovote' }));
  for (const p of pages) ok('前提: 投票の場面になる', await waitFor(p, () => window.__s.phase === 'vote', null, 8000));
  for (const p of pages) await q(p, () => { const s = window.__s, o = window.__o; o.onMove({ t: 'vote', v: s.vote, to: s.cands[(s.cands.indexOf(o.me) + (o.me % 2 ? 1 : 2)) % s.cands.length] }); });
  const got = await Promise.all(pages.map((p) => waitFor(p, () => window.__s.history.length > 0, null, 40000)));
  if (!ok('前提: 開票になる', got.every(Boolean), await q(pages[0], () => window.__s.votes))) return {};
  await sleep(900);
  await shot(pages[1], 'vote-mid');
  await sleep(2600);
  await shot(pages[0], 'vote-end');
  const out = {};
  for (const [i, p] of pages.entries()) {
    const who = i ? `ゲスト${i}` : 'ホスト', L = await take(p, 'line'), C = await take(p, 'cnt');
    const n = await q(p, () => Object.values(window.__s.history[0].votes).filter((x) => x >= 0).length);
    // 1本ずつの、引き始め（線の残りが減り始めた時刻）と引き終わり
    const len = Array.from({ length: n }, (_, k) => Math.max(0, ...L.map((f) => f[1][k]?.dash ?? 0)));
    const start = len.map((d, k) => L.find((f) => f[1][k] && f[1][k].dash < d - 1)?.[0]), end = len.map((d, k) => L.find((f) => f[1][k] && f[1][k].dash < 0.5 && f[0] >= start[k])?.[0]);
    const mid = len.map((d, k) => L.filter((f) => f[1][k] && f[1][k].dash > 1 && f[1][k].dash < d - 1).length);
    ok(`1 ${who}: 票の数だけ矢印が引かれる（${n}本）`, n === 5 && len.every((d) => d > 5) && end.every(Boolean), { len, start, end });
    const gaps = start.slice(1).map((t, k) => Math.round(t - start[k]));
    ok(`2 ${who}: 1本ずつ、およそ0.33秒おきに引き始める`, gaps.every((g) => near(g, 330, 90)), gaps);
    ok(`3 ${who}: どの矢印も、途中の長さが描かれる（一度にぱっと出ない）`, mid.every((m) => m >= 4), mid);
    const sum = C.map((f) => [f[0], f[1].reduce((a, e) => a + (Number(e.txt) || 0), 0)]);
    const up = sum.filter((x, k) => k && x[1] > sum[k - 1][1]);
    ok(`4 ${who}: 札の数は1つずつ増えて、最後に票の数になる`, sum.at(-1)?.[1] === n && sum.every((x, k) => !k || x[1] - sum[k - 1][1] <= 1 && x[1] >= sum[k - 1][1]), { last: sum.at(-1), up: up.length });
    ok(`5 ${who}: 数が増えるのは、矢印が着くころ`, up.length === n && up.every((x, k) => near(x[0], end[k], 110)), up.map((x, k) => Math.round(x[0] - end[k])));
    out[who] = { gaps, mid };
  }
  return out;
}

/* ---------- 場が流れる札 ---------- */
async function sweep(ctx) {
  const { ok, sleep, shot, pages, timeLeft, overTime } = ctx;
  await ready(ctx, 'daifugo');
  await startGame(ctx);
  await begun(ctx);
  await sleep(4500);
  for (const p of pages) await q(p, () => {
    window.__sw = [];
    let cur = null;
    const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const f = () => {
      const e = document.querySelector('.df-sweep'), now = performance.now();
      if (e && e !== cur?.e && cur?.key === window.__s.step) cur.e = e; // 同じ流れの描き直しは、続きとして数える
      if (e && e !== cur?.e) { cur = { e, key: window.__s.step, field: mid(document.querySelector('.df-cards')), lead: document.querySelector('.df-lead') ? mid(document.querySelector('.df-lead')) : null, mine: window.__s.turn === window.__o.me, n: e.children.length, pts: [] }; window.__sw.push(cur); }
      if (e) { const M = new DOMMatrixReadOnly(getComputedStyle(e).transform); cur.pts.push([now, M.m41, M.m42, Number(getComputedStyle(e).opacity)]); }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const read = (p) => q(p, () => window.__sw.map(({ e, ...x }) => x));
  let shots = 0;
  const enough = (L) => L.some((x) => x.mine) && L.filter((x) => x.lead).length >= 2;
  while (timeLeft() > 5000) {
    for (const p of pages) if (await q(p, () => { const x = window.__sw.at(-1); return !x || !x.e.isConnected || performance.now() - x.pts[0][0] > 1500; })) await autoMove(p); // 人は、流れる札が消えてから打つ
    if (!shots && await q(pages[0], () => (window.__sw.at(-1)?.pts.at(-1)?.[3] ?? 1) < 0.8 && !!document.querySelector('.df-sweep'))) { shots++; await shot(pages[0], 'sweep-mid'); }
    if ((await Promise.all(pages.map(read))).every((L) => enough(L.slice(0, -1)))) break;
    if (await q(pages[0], () => !!window.__G.result(window.__s))) { await sleep(2500); await pages[0].locator('button:visible', { hasText: 'もう一回' }).first().click(); await sleep(6000); }
    await sleep(120);
  }
  const out = {};
  for (const [i, p] of pages.entries()) {
    const who = i ? 'ゲスト' : 'ホスト', all = (await read(p)).slice(0, -1);
    if (!enough(all)) { overTime(`${who}: 自分の番になる流れ1回と、ほかの人の番になる流れ2回が出るまで`); continue; }
    // 次の手で早く描き直されて途中で終わったものは、着いた所を見ない
    const res = all.map((x) => {
      const P = x.pts, last = P.at(-1), want = x.lead ? [x.lead[0] - x.field[0], x.lead[1] - x.field[1]] : [0, 150], D = Math.hypot(...want);
      const d = P.map((a) => Math.hypot(a[1], a[2])), move = P.filter((a, k) => d[k] > 1 && d[k] < D - 1);
      return { mine: x.mine, D: Math.round(D), from: Math.round(d[0]), end: Math.round(Math.hypot(last[1] - want[0], last[2] - want[1])), op: last[3], step: Math.round(Math.max(0, ...d.slice(1).map((v, k) => v - d[k]))), back: d.some((v, k) => k && v < d[k - 1] - 0.5), n: move.length, ms: Math.round(last[0] - P[0][0]), full: last[3] < 0.05 };
    });
    const full = res.filter((r) => r.full);
    ok(`0 ${who}: どの流れも、滑り終わる前に次の札で消されない`, full.length === res.length, res.filter((r) => !r.full));
    ok(`1 ${who}: 滑り終わった流れがある（自分の番・ほかの人の番の両方）`, full.some((r) => r.mine) && full.some((r) => !r.mine), res);
    ok(`2 ${who}: 場のまん中から始まり、戻らずに進む`, full.every((r) => r.from < 3 && !r.back), full);
    ok(`3 ${who}: 次に出す人の札（自分なら下）に着いて消える`, full.every((r) => r.end < 12), full);
    ok(`4 ${who}: 途中が少しずつ描かれる`, full.every((r) => r.n >= 10 && r.step < r.D * 0.6), full);
    out[who] = full.slice(0, 4);
  }
  return out;
}

/* ---------- 一斉に裏返す ---------- */
// ゲームの盤も上の段も描き直させる（🔰 の切り替え。2回押して元に戻す）
const redraw = (p) => q(p, () => { document.querySelector('#btn-beginner')?.click(); document.querySelector('#btn-beginner')?.click(); });
async function flip(ctx, id) {
  const { ok, sleep, shot, pages, timeLeft, overTime } = ctx;
  await ready(ctx, id, armStamp);
  await startGame(ctx);
  await begun(ctx);
  const card = id === 'heitai' ? '.ht-table.flip-rows td' : '.flip-card .fc-front';
  for (const p of pages) await record(p, { card, after: '.flip-after', trail: '.trail-svg .tr-line' });
  let done = false, shots = 0;
  while (timeLeft() > 6000) {
    for (const p of pages) await autoMove(p);
    if (!shots && await q(pages[1], () => { const L = window.__rec.card.at(-1); return !!L && performance.now() - L[0] < 60 && L[1][0].m && Math.abs(L[1][0].m[0]) < 0.98; })) { shots++; await shot(pages[1], `flip-${id}-mid`); }
    if ((await Promise.all(pages.map((p) => q(p, () => !!window.__stamp)))).every(Boolean)) { done = true; break; }
    await sleep(60);
  }
  if (!done) { overTime('決着まで'); return {}; }
  // 折れ線を引いている間に描き直されても、続きから引かれる（字の大きさを変えると render が呼ばれる）
  if (id === 'kaburi') { await sleep(1300); await redraw(pages[1]); }
  await sleep(3500);
  await shot(pages[0], `flip-${id}-end`);
  const out = {};
  const S = await Promise.all(pages.map((p) => q(p, () => JSON.stringify(window.__s))));
  ok('1 部屋の2台で最後まで遊べて、局面がそろう', S[0] === S[1]);
  const pos = id === 'heitai' ? 2 : 0; // rotateY は m11、rotateX は m22 が cos になる
  for (const [i, p] of pages.entries()) {
    const who = i ? 'ゲスト' : 'ホスト', C = split(await take(p, 'card')), A = await take(p, 'after');
    const turns = C.map((seg) => {
      const cos = seg.map((f) => [f[0], f[1].map((e) => (e.m ? e.m[pos] : 1))]);
      const spread = Math.max(...cos.map((f) => Math.max(...f[1]) - Math.min(...f[1])));
      const mid = cos.filter((f) => Math.abs(f[1][0]) < 0.98).length, last = cos.at(-1)[1][0];
      const doneAt = cos.findLast((f) => f[1][0] < 0.999)?.[0] ?? null;
      const early = doneAt === null ? 0 : Math.max(0, ...A.filter((f) => f[0] >= seg[0][0] && f[0] < doneAt - 20).flatMap((f) => f[1].map((e) => e.op)));
      return { n: seg[0][1].length, first: +cos[0][1][0].toFixed(2), last: +last.toFixed(2), mid, spread: +spread.toFixed(3), early: +early.toFixed(2) };
    }).filter((t) => t.mid > 0);
    ok(`2 ${who}: 回ごとに裏返る（返る途中が描かれる）`, turns.length >= 2 && turns.every((t) => t.mid >= 6), turns);
    ok(`3 ${who}: 全部の札が同じ角度でそろって返る`, turns.length > 0 && turns.every((t) => t.spread < 0.02 && t.n >= 4), turns);
    ok(`4 ${who}: 返り切って止まる`, turns.length > 0 && turns.every((t) => t.last > 0.99), turns);
    ok(`5 ${who}: 返り切るまで点は見えない`, turns.length > 0 && turns.every((t) => t.early < 0.05), turns);
    out[who] = turns.slice(0, 3);
    if (id === 'kaburi') {
      const T = await take(p, 'trail'), d = T.map((f) => f[1].map((e) => e.dash));
      ok(`6 ${who}: 結果の折れ線が、全員いっしょに少しずつ引かれる`, T.length > 10 && d[0].every((v) => v > 95) && d.at(-1).every((v) => v < 0.5) && d.filter((v) => v[0] > 1 && v[0] < 99).length >= 15 && d.every((v) => Math.max(...v) - Math.min(...v) < 1) && Math.max(...d.slice(1).map((v, k) => d[k][0] - v[0])) < 25, { n: T.length, a: d[0], z: d.at(-1), mid: d.filter((v) => v[0] > 1 && v[0] < 99).length, jump: Math.max(...d.slice(1).map((v, k) => d[k][0] - v[0])), wide: Math.max(...d.map((v) => Math.max(...v) - Math.min(...v))) });
    }
  }
  return out;
}

/* ---------- 将棋の王手の線 ---------- */
async function checkLine(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await ready(ctx, 'shogi');
  await startGame(ctx);
  await begun(ctx);
  await sleep(2500);
  const me = await Promise.all(pages.map((p) => q(p, () => window.__o.canMove)));
  const seats = me[0] ? pages : [pages[1], pages[0]];
  for (const p of pages) await record(p, { line: '.sg-check-svg line' });
  const line = [{ f: 56, t: 47 }, { f: 24, t: 33 }, { f: 64, t: 24, pr: false }]; // ７六歩・３四歩・３三角不成（王手。間は４二）
  for (const [i, m] of line.entries()) {
    for (let k = 0; k < 6 && !(await waitFor(seats[i % 2], (n) => window.__s.ply === n, i + 1, 400)); k++) await q(seats[i % 2], (m) => window.__o.canMove && window.__o.onMove(m), m);
    if (!ok(`前提: ${i + 1}手目が両方に届く`, (await Promise.all(pages.map((p) => waitFor(p, (n) => window.__s?.ply === n, i + 1, 6000)))).every(Boolean))) return {};
    if (i === 2) { await sleep(330); await shot(seats[1], 'check-mid'); } else await sleep(600);
  }
  await sleep(1600);
  await shot(seats[1], 'check-end');
  const out = {};
  for (const [i, p] of [seats[0], seats[1]].entries()) {
    const who = i ? '後手' : '先手', L = await take(p, 'line'), d = L.map((f) => f[1][0].dash), D = Math.max(0, ...d);
    ok(`1 ${who}: 線は1本`, L.length > 0 && L.every((f) => f[1].length === 1), L.length);
    ok(`2 ${who}: 線が 0 から少しずつ引かれて、最後までつながる`, D > 30 && near(d[0], D, 1) && d.at(-1) < 0.5 && d.every((v, k) => !k || v <= d[k - 1] + 0.5) && d.filter((v) => v > 1 && v < D - 1).length >= 10, { D, n: d.length, z: d.at(-1) });
    const b = await q(p, () => [...document.querySelectorAll('.sg-cell')].map((e, k) => (e.classList.contains('sg-block') ? k : -1)).filter((k) => k >= 0));
    ok(`3 ${who}: 間のマス（４二）だけに色が付く`, b.length === 1 && b[0] === (i ? 80 - 14 : 14), b);
    out[who] = { len: Math.round(D), mid: d.filter((v) => v > 1 && v < D - 1).length };
  }
  return out;
}

/* ---------- 長押しの大きな札 ---------- */
async function pressCard(ctx) {
  const { ok, sleep, shot, host } = ctx;
  await ready(ctx, 'daifugo');
  await startGame(ctx);
  await begun(ctx);
  await sleep(4500);
  // 場に札が出たら、CPU の手で場が替わる前に押す（押したあとは見た目を写してあるので、替わってもよい）
  let at = null;
  for (let k = 0; k < 150 && !at; k++) {
    await autoMove(host);
    at = await q(host, () => { const e = document.querySelector('.df-cards:not(.df-sweeping) .pcard:not(.back)'); if (!e || e.getAnimations().length) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
    if (!at) await sleep(80);
  }
  if (!ok('前提: 場に札が出る', !!at)) return {};
  await q(host, () => document.addEventListener('pointerdown', () => { window.__pd = performance.now(); }, true));
  await record(host, { big: '.press-big' });
  await host.mouse.move(at.x, at.y);
  await host.mouse.down();
  await sleep(1100);
  await shot(host, 'press-card');
  await host.mouse.up();
  await sleep(200);
  const L = await take(host, 'big'), pd = await q(host, () => window.__pd), gone = await q(host, () => !document.querySelector('.press-big'));
  const w = L.map((f) => f[1][0].w), z = L.at(-1)?.[1][0];
  ok('1 押してから0.5秒で出る', L.length > 0 && near(L[0][0] - pd, 500, 60), L.length && L[0][0] - pd);
  ok('2 小さいところからふくらんで、場の札より大きくなる', w[0] < 105 && near(w.at(-1), 120, 1) && w.every((v, k) => !k || v >= w[k - 1] - 0.5) && w.filter((v) => v < 119).length >= 3 && w.at(-1) > at.w * 1.5, { w: w.slice(0, 12), base: at.w });
  ok('3 指の上に出て、画面からはみ出さない', !!z && z.y + z.h / 2 < at.y && z.y - z.h / 2 >= 0 && z.x - z.w / 2 >= 0 && z.x + z.w / 2 <= 390, { z, at });
  ok('4 離すと消える', gone);
  return { base: Math.round(at.w), big: Math.round(w.at(-1)), frames: w.filter((v) => v < 119).length };
}

/* ---------- CPU だけになったら早送り ---------- */
async function ff(ctx, id) {
  const { host, ok, sleep, timeLeft, overTime } = ctx;
  await ready(ctx, id);
  await q(host, () => {
    window.__hist = [];
    const G = window.__G, r0 = G.render;
    let was = '';
    G.render = function (root, s, o) {
      const k = JSON.stringify(s);
      if (root?.isConnected && k !== was) {
        was = k;
        // 次に打つ CPU の、いつもの間と、早送りの間の約束（ffDelay。無ければ 200）
        const n = s.n ?? 6, nx = Array.from({ length: n }, (_, i) => i).find((i) => { try { return i !== o?.me && G.canAct(s, i); } catch { return false; } });
        // この人がもう打つことがないか（CPU の手で決着まで試しに打ってみる。main.js の cpuOnlyLeft と同じ考え方を、時間の上限なしで）
        let gone = false;
        if (nx !== undefined && o?.me >= 0 && !G.canAct(s, o.me)) {
          gone = true;
          const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
          for (let t = 0; t < 4 && gone; t++) for (let a = s, k = 0; k < 400 && !G.result(a); k++) {
            if (G.canAct(a, o.me)) { gone = false; break; }
            const i = Array.from({ length: n }, (_, j) => j).find((j) => j !== o.me && G.canAct(a, j)), nxs = i === undefined ? null : G.apply(a, { ...G.cpu(a, i, rules), p: i });
            if (!nxs) break;
            a = nxs;
          }
        }
        window.__hist.push({ gone, t: performance.now(), mine: o?.me >= 0 && G.canAct(s, o.me), over: !!G.result(s), slow: nx === undefined ? null : (G.cpuDelay?.(s, nx) ?? null), ff: nx === undefined ? null : (G.ffDelay?.(s, nx) ?? null) });
      }
      return r0.apply(this, arguments);
    };
  });
  await startGame(ctx);
  await begun(ctx);
  const mid = (l) => l.slice().sort((a, b) => a - b)[Math.floor(l.length / 2)];
  const rests = [], eg = [];
  let games = 0;
  while (timeLeft() > 25000 && rests.length < 3) {
    games++;
    while (timeLeft() > 15000 && !(await q(host, () => !!window.__G.result(window.__s)))) { await autoMove(host); await sleep(100); }
    const h = await q(host, () => window.__hist.splice(0));
    const last = h.findLastIndex((x) => x.mine), end = h.findIndex((x, i) => i > last && x.over);
    const seg = h.slice(last + 1, end < 0 ? undefined : end + 1);
    for (let i = 1; i < seg.length; i++) if (seg[i - 1].gone) rests.push({ gap: Math.round(seg[i].t - seg[i - 1].t), ff: seg[i - 1].ff, slow: seg[i - 1].slow });
    for (let i = 1; i <= last; i++) if (!h[i - 1].mine) eg.push({ gap: Math.round(h[i].t - h[i - 1].t), slow: h[i - 1].slow });
    if (rests.length >= 3) break;
    await sleep(2500);
    await host.locator('button:visible', { hasText: 'もう一回' }).first().click();
    await waitFor(host, () => !window.__G.result(window.__s), null, 15000);
  }
  if (rests.length < 3) { overTime(`CPU だけの手が3つ以上たまるまで（${games}局）`); return { games, rests }; }
  if (rests[0].ff === null) ok('1 CPU だけになると、手の間が0.35秒より短い（まん中の値）', mid(rests.map((x) => x.gap)) < 350, rests);
  else ok('1 CPU だけのときの手の間は、前の手の動きが終わるまでの約束（ffDelay）どおり', rests.every((x) => x.gap >= x.ff - 60 && x.gap <= x.ff + 400 && x.gap >= 1500), rests); // 輪が飛ぶ 0.9秒＋棒を下りる 0.65秒より短くない
  ok('2 自分がいる間の手の間は、それより短くない', mid(eg.map((x) => x.gap)) >= mid(rests.map((x) => x.gap)) - 60, { before: mid(eg.map((x) => x.gap)), after: mid(rests.map((x) => x.gap)) });
  return { games, before: mid(eg.map((x) => x.gap)), after: mid(rests.map((x) => x.gap)), rests: rests.slice(0, 6) };
}

/* ---------- てんびん ---------- */
async function tenbin27(ctx) {
  const { ok, sleep, shot, host } = ctx;
  await ready(ctx, 'tenbin');
  await startGame(ctx);
  await begun(ctx);
  ok('前提: 玉が27個出る', await waitFor(host, () => document.querySelectorAll('.tb-ball').length === 27 && !document.querySelector('.tb-ball').disabled, null, 15000));
  const size = await q(host, () => {
    const r = [...document.querySelectorAll('.tb-ball')].map((e) => e.getBoundingClientRect());
    return { w: Math.min(...r.map((x) => x.width)), h: Math.min(...r.map((x) => x.height)), l: Math.min(...r.map((x) => x.left)), r: Math.max(...r.map((x) => x.right)), gap: r[1].left - r[0].right, docW: document.documentElement.scrollWidth };
  });
  ok('1 玉が横にはみ出さず、1つ30px 以上', size.l >= 0 && size.r <= 375 && size.docW <= 375 && size.w >= 30 && size.h >= 30, size);
  await record(host, { beam: '.tb-beam', pan: '.tb-pan' });
  const res = {};
  // 偽物を左に入れて傾け、下ろして、偽物の無い組でつり合わせる
  const fake = await q(host, () => { const s = window.__s; return s.qs[s.q]; });
  res.fake = fake;
  const others = Array.from({ length: 27 }, (_, i) => i).filter((i) => i !== fake);
  for (const [name, L, R] of [['傾く', [fake, others[0]], [others[1], others[2]]], ['つり合う', [others[3]], [others[4]]]]) {
    if (name === 'つり合う') { await host.click('button:has-text("ぜんぶ下ろす")'); await sleep(1000); }
    for (const i of L) await host.locator('.tb-ball').nth(i).click();
    for (const i of R) { await host.locator('.tb-ball').nth(i).click(); await host.locator('.tb-ball').nth(i).click(); }
    await take(host, 'beam'); await take(host, 'pan');
    await host.click('button:has-text("はかる")');
    await sleep(350);
    await shot(host, `tenbin-${name === '傾く' ? 'tilt' : 'even'}-mid`);
    await sleep(1100);
    const B = await take(host, 'beam'), P = await take(host, 'pan');
    const a = B.map((f) => (f[1][0].m ? Math.atan2(f[1][0].m[1], f[1][0].m[0]) * 180 / Math.PI : 0)), dy = P.map((f) => f[1].map((e) => e.m?.[4] ?? 0));
    const step = Math.max(0, ...a.slice(1).map((v, k) => Math.abs(v - a[k])));
    res[name] = { end: +a.at(-1).toFixed(2), n: new Set(a.map((v) => v.toFixed(2))).size, step: +step.toFixed(2), pan: dy.at(-1), max: +Math.min(...a).toFixed(2) };
    if (name === '傾く') {
      ok('2 重い左へ、棒が少しずつ傾いて止まる', near(a.at(-1), -9, 0.1) && res[name].n >= 15 && step < 3, res[name]);
      ok('3 皿は、重い左が下がり右が上がる', dy.at(-1)[0] > 10 && dy.at(-1)[1] < -10, res[name]);
    } else ok('4 同じ重さなら傾かず、棒が緑になる', near(a.at(-1), 0, 0.1) && await q(host, () => document.querySelector('.tb-scale').classList.contains('even')), res[name]);
  }
  return { size, ...res };
}

/* ---------- 速さの線 ---------- */
async function speedLine(ctx) {
  const { ok, sleep, shot, pages, timeLeft, overTime } = ctx;
  await ready(ctx, 'oxquiz');
  await startGame(ctx);
  await begun(ctx);
  for (const p of pages) await record(p, { pin: '.sl-pin' });
  let hit = false;
  while (timeLeft() > 8000 && !hit) {
    for (const p of pages) await autoMove(p);
    hit = await q(pages[0], () => (window.__rec.pin.at(-1)?.[1].length ?? 0) >= 3);
    if (hit) { await sleep(300); await shot(pages[0], 'speed-mid'); await sleep(1100); await shot(pages[0], 'speed-end'); }
    await sleep(100);
  }
  if (!hit) { overTime('3人以上が正解する問題が出るまで'); return {}; }
  const L = split((await take(pages[0], 'pin'))).filter((s) => s[0][1].length >= 3).at(-1), n = L[0][1].length;
  const ms = Array.from({ length: n }, (_, k) => Number(/([\d.]+)$/.exec(L[0][1][k].txt)?.[1]) * 1000);
  const at = ms.map((_, k) => L.find((f) => f[1][k]?.w > 3)?.[0] - L[0][0]), want = ms.map((v) => (v / ms.at(-1)) * 900);
  ok('1 点は速い順に、押した速さに比例した間で出る', at.every((t, k) => Number.isFinite(t) && near(t - at[0], want[k] - want[0], 90)), { ms, at: at.map(Math.round), want: want.map(Math.round) });
  ok('2 どの点も出切る', L.at(-1)[1].every((e) => near(e.w, 16, 0.6)), L.at(-1)[1].map((e) => e.w));
  // 名前が重ならず、画面からはみ出さない（問題を続けて見て、3人以上が正解した線のたびに測る）
  const names = await q(pages[0], () => { const R = [...document.querySelectorAll('.speed-line .sl-nm')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, l: r.left, r: r.right, y: r.top, b: r.bottom }; }), T = [...document.querySelectorAll('.sl-tick')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, l: r.left, r: r.right, y: r.top, b: r.bottom }; }); const A = [...R, ...T], hit = []; A.forEach((a, i) => A.slice(i + 1).forEach((b) => { if (a.l < b.r - 1 && b.l < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1) hit.push([a.t, b.t]); })); return { n: R.length, hit, out: R.filter((x) => x.l < 0 || x.r > innerWidth).map((x) => x.t) }; });
  ok('3 名前どうし・目盛りと重ならず、画面からはみ出さない', names.n === n && !names.hit.length && !names.out.length, names);
  // いちばん混む形: 10人が1.5〜2.4秒に固まって正解したときの線を、同じ関数で作って見る
  const tight = await q(pages[0], async () => {
    const { speedLine } = await import(new URL('js/games/party.js', location.href).href);
    const res = [];
    for (const [label, ms, w] of [['5人', [1840, 1980, 2370, 3480, 4490], 351], ['3人が同じころ', [1500, 1520, 1560], 280], ['端', [120, 180, 9000], 280], ['6人', [1500, 1700, 1900, 2100, 2300, 2500], 351]]) {
      const box = document.createElement('div'); box.style.cssText = `width:${w}px;position:fixed;left:20px;top:0;z-index:99`; box.dataset.tight = label;
      box.append(speedLine({ me: 0, names: ms.map((_, i) => ['ロボたろう', 'ホスト', 'ポンコツ号', 'ゲスト1', 'カラクリ', 'ガジェ丸'][i]) }, ms, 'tight' + label));
      document.body.append(box);
      await new Promise((r) => setTimeout(r, 1500));
      const R = [...box.querySelectorAll('.sl-nm, .sl-tick')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, l: r.left, r: r.right, y: r.top, b: r.bottom }; }), hit = [];
      R.forEach((a, i) => R.slice(i + 1).forEach((b) => { if (a.l < b.r - 1 && b.l < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1) hit.push([a.t, b.t]); }));
      res.push({ label, hit, out: R.filter((x) => x.l < 0 || x.r > 20 + w + 20).map((x) => [x.t, x.l, x.r]) });
      box.remove();
    }
    return res;
  });
  ok('4 近い速さの正解が固まっても、名前が重ならない', tight.every((x) => !x.hit.length && !x.out.length), tight);
  return { ms, at: at.map(Math.round) };
}

/* ---------- 待合室で設定の行が光る ---------- */
async function ruleLit(ctx) {
  const { ok, sleep, shot, host, guests: [g] } = ctx;
  await sleep(1500);
  await q(g, () => { for (const d of document.querySelectorAll('details')) if (d.querySelector('summary')?.textContent.includes('詳細設定')) d.open = true; });
  for (const p of [host, g]) await record(p, { lit: '.rule-lit' });
  await host.evaluate(ruleEvals('kaburi', ['rounds=12'])[0].eval);
  ok('前提: ゲストの画面で光り始める', await waitFor(g, () => window.__rec.lit.length > 0, null, 6000));
  await sleep(250);
  await shot(g, 'rule-lit');
  await sleep(2200);
  const seen = (L) => L.map((f) => [f[0], f[1].filter((e) => e.w > 0)]).filter((f) => f[1].length), L = seen(await take(g, 'lit')), H = seen(await take(host, 'lit')); // 詳細設定を開いている間は出ない札（大きさ 0）を除く
  const alpha = L.map((f) => { const m = /\/ ([\d.]+)\)|rgba\([^)]*, ([\d.]+)\)/.exec(f[1][0].bg); return m ? Number(m[1] ?? m[2]) : f[1][0].bg.startsWith('rgb(') ? 1 : 0; });
  ok('1 光るのは変えた行だけ（回数）', L.every((f) => f[1].length === 1) && /回数/.test(L[0]?.[1][0].txt ?? ''), L[0]?.[1].map((e) => e.txt.slice(0, 40)));
  ok('2 はじめに光り、少しずつ薄くなって消える', alpha[2] > 0.4 && alpha.at(-1) < 0.05 && new Set(alpha.map((v) => v.toFixed(2))).size >= 10, { a: alpha.slice(0, 5), z: alpha.at(-1), n: alpha.length });
  ok('3 変えたホスト自身の画面は光らない', !H.length, H.length);
  return { frames: L.length, a: alpha[2] };
}

/* ---------- 流しそうめん ---------- */
async function somenGold(ctx) {
  const { ok, sleep, shot, host, timeLeft } = ctx;
  // 鳴った音のファイルを、音を読み込む前から書き留める（unverified-1209d.mjs の oto-leave と同じ包み方）。待合室を読み直しても部屋に戻る
  await host.addInitScript(() => {
    const abUrl = new WeakMap(), bufUrl = new WeakMap(), ab0 = Response.prototype.arrayBuffer, dec0 = BaseAudioContext.prototype.decodeAudioData, st0 = AudioBufferSourceNode.prototype.start;
    window.__snd = [];
    Response.prototype.arrayBuffer = async function () { const b = await ab0.call(this); abUrl.set(b, this.url); return b; };
    BaseAudioContext.prototype.decodeAudioData = function (b, ...r) { const u = abUrl.get(b); return dec0.call(this, b, ...r).then((x) => { if (u) bufUrl.set(x, u); return x; }); };
    AudioBufferSourceNode.prototype.start = function () { window.__snd.push([performance.now(), (bufUrl.get(this.buffer) ?? '').split('/').pop()]); return st0.apply(this, arguments); };
  });
  await host.reload();
  await host.waitForSelector('#dock button:has-text("始める"):not([disabled])', { timeout: 15000 });
  await ready(ctx, 'somen');
  await q(host, () => { window.__G.cpu = () => null; }); // 相手の CPU には取らせない（取り合いで負けると、おわんが増えないため）
  await startGame(ctx);
  await begun(ctx);
  ok('前提: 流れ始める', await waitFor(host, () => window.__s.phase === 'play' && !!document.querySelector('.sm-item'), null, 15000));
  const plan = await q(host, () => window.__s.items.filter((x) => x.k === 'gold').length);
  // 1つの品を選んで、といの中の場所（%）を描き替えごとに書き留める。金のそうめんは、つまめる所まで来たら押す
  await q(host, () => {
    window.__fl = []; window.__gold = null;
    const f = () => {
      const now = performance.now();
      for (const e of document.querySelectorAll('.sm-item:not(.took)')) {
        const x = parseFloat(e.style.left), gold = e.classList.contains('gold'), at = now - ((x + 6) / 112) * (gold ? 2040 : 3400); // 決まった速さなら、流れ始めの時刻 at はずっと同じ
        let z = window.__fl.find((k) => k.gold === gold && k.top === e.style.top && Math.abs(k.at - at) < 60);
        if (!z) window.__fl.push(z = { gold, at, top: e.style.top, pts: [] });
        z.pts.push([now, x]);
        if (e.classList.contains('gold') && !window.__gold && x > 55 && x < 85) {
          window.__gold = { t: now, score: JSON.stringify(window.__s.scores ?? null) };
          e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1 }));
        }
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await sleep(6000);
  await shot(host, 'somen-slow');
  const got = plan ? await waitFor(host, () => !!window.__gold, null, Math.min(45000, timeLeft() - 5000)) : false;
  await sleep(1200);
  const F = await q(host, () => window.__fl.filter((x) => x.pts.length > 60).map((x) => { const P = x.pts, v = (P.at(-1)[1] - P[0][1]) / (P.at(-1)[0] - P[0][0]); return { gold: x.gold, cross: Math.round(112 / v), dev: +Math.max(...P.map((a) => Math.abs(P[0][1] + v * (a[0] - P[0][0]) - a[1]))).toFixed(2), jump: +Math.max(...P.slice(1).map((a, k) => a[1] - P[k][1])).toFixed(2), n: P.length }; }));
  const slow = F.filter((x) => !x.gold);
  ok('1 ゆっくりの品は、といを3.4秒で流れ切る速さで動く', slow.length >= 3 && slow.every((x) => near(x.cross, 3400, 60)), F);
  ok('2 同じ速さのまま流れる（ずれが2%より小さい。描き替え1〜2回ぶん）', F.every((x) => x.dev < 2), F);
  if (!plan) { console.log('（この種には金のそうめんが無い。音は見ていない）'); return { F: F.slice(0, 4), plan }; }
  const g = await q(host, () => ({ gold: window.__gold, snd: window.__snd.filter((x) => window.__gold && x[0] >= window.__gold.t - 5 && x[0] < window.__gold.t + 900), txt: document.querySelector('.sm-gold-n')?.textContent }));
  ok('3 金のそうめんをつまむと、おわんの ✨ が増えて correct が鳴る', got && /×1/.test(g.txt ?? '') && g.snd.some((x) => x[1] === 'correct.wav'), g);
  return { F: F.slice(0, 4), plan, snd: g.snd };
}

/* ---------- 目押しそろえ ---------- */
async function meoshiReel(ctx) {
  const { ok, sleep, host, shot, timeLeft, overTime } = ctx;
  await ready(ctx, 'meoshi');
  await startGame(ctx);
  await begun(ctx);
  await q(host, () => {
    window.__reel = {};
    const f = () => {
      const s = window.__s, e = document.querySelector('.ms-reel:not(.done) .ms-strip');
      if (e && s.phase !== 'shown') { const m = /translateY\((-?[\d.]+)%\)/.exec(e.style.transform); if (m) (window.__reel[s.q] ??= []).push([performance.now(), Number(m[1]) / 100 * 24]); }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  while (timeLeft() > 6000 && !(await q(host, () => (window.__reel[4]?.length ?? 0) > 100))) {
    // 5回目までは、出てから1.5秒でゲームの cpu() と同じ手で止める
    await sleep(400);
    if (await q(host, () => window.__s.q < 4)) await autoMove(host);
  }
  await shot(host, 'meoshi-5');
  const R = await q(host, () => ({ reel: window.__reel, step: window.__s.rs?.map((x) => x.step) }));
  if (!R.reel[4]) { overTime('5回目まで'); return {}; }
  const out = {};
  for (const k of Object.keys(R.reel)) {
    const P = R.reel[k], d = P.slice(1).map((a, i) => { let v = a[1] - P[i][1]; if (v < -4) v += 8; if (v > 4) v -= 8; return [a[0] - P[i][0], v]; }), run = d.reduce((a, b) => a + b[0], 0), sum = d.reduce((a, b) => a + b[1], 0);
    out[k] = { msPerSym: Math.round(run / Math.abs(sum)), want: R.step?.[k], maxStep: +Math.max(...d.map((x) => Math.abs(x[1]))).toFixed(2), back: d.filter((x) => x[1] * sum < 0).length, n: P.length };
  }
  ok('1 帯は、回ごとに決まった速さで流れる', Object.values(out).every((x) => near(x.msPerSym, x.want, x.want * 0.06)), out);
  ok('2 いちばん速い5回目も、1回の描き替えで半こまより進まない（逆へ流れて見えない）', out[4].maxStep < 0.5 && !out[4].back, out);
  return out;
}

/* ---------- つなぎ直し ---------- */
async function connRetry(ctx) {
  const { ok, sleep, shot, guests: [g], host, code } = ctx;
  await g.click('#btn-leave'); await g.click('.leave-pop button:has-text("出る")', { timeout: 2000 }).catch(() => {});
  await waitFor(g, () => !document.querySelector('#screen-home').hidden, null, 5000);
  await sleep(800);
  await g.context().setOffline(true);
  await rejoinByCode(g, code);
  const st = () => q(g, () => ({ st: document.querySelector('#status').innerText.replace(/\s+/g, ' ').slice(0, 200), step: [...document.querySelectorAll('.cs-step')].map((e) => e.className + e.textContent), b: [...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.textContent.includes('もう一度つなぐ')).length }));
  ok('1 切れたままだと、「↻ もう一度つなぐ」が1つ出る', await waitFor(g, () => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.textContent.includes('もう一度つなぐ')).length === 1, null, 14000), await st());
  await shot(g, 'conn-late');
  await g.click('button:has-text("もう一度つなぐ")');
  await sleep(1500);
  const s1 = await st();
  ok('2 切れたまま押しても、部屋には入らず止まらない', s1.step.length === 2 || s1.b === 1, s1);
  await g.context().setOffline(false);
  await waitFor(g, () => [...document.querySelectorAll('button')].some((b) => b.offsetParent && (b.textContent.includes('もう一度つなぐ') || b.textContent.includes('準備OK'))), null, 14000);
  await g.click('button:has-text("もう一度つなぐ")', { timeout: 1500 }).catch(() => {});
  ok('3 つながってから押すと、待合室に入れる', await waitFor(g, () => [...document.querySelectorAll('#dock button')].some((b) => b.offsetParent && b.textContent.includes('準備OK')), null, 12000), await st());
  ok('4 段とボタンは消える', await q(g, () => !document.querySelector('.conn-steps') && ![...document.querySelectorAll('button')].some((b) => b.offsetParent && b.textContent.includes('もう一度つなぐ'))), await st());
  await startGame(ctx);
  ok('5 そのまま対局を始められる', await waitFor(g, () => !!document.querySelector('.board.rv, #board button'), null, 12000) && await waitFor(host, () => !!document.querySelector('#board button'), null, 5000));
  return s1;
}

/* ---------- 重さの手番の時計 ---------- */
async function omosaSlide(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await ready(ctx, 'omosa');
  await startGame(ctx);
  await begun(ctx);
  await sleep(2500);
  for (const p of pages) await q(p, () => {
    window.__sl = [];
    const live = new Map();
    const f = () => {
      const now = performance.now();
      for (const e of document.querySelectorAll('.om-tok.step')) {
        const r = e.getBoundingClientRect(), T = e.parentElement.getBoundingClientRect();
        if (!live.has(e)) { const x = { ply: window.__s.t.join(), p: e.classList.contains('p1') ? 1 : 0, cell: r.width, dx: Number(e.style.getPropertyValue('--dx')), pts: [] }; live.set(e, x); window.__sl.push(x); }
        live.get(e).pts.push([now, r.left - T.left]);
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  for (let k = 0; k < 6; k++) {
    const s0 = await q(pages[0], () => window.__s.t.join() + window.__s.turn);
    for (let j = 0; j < 8 && s0 === await q(pages[0], () => window.__s.t.join() + window.__s.turn); j++) { for (const p of pages) await autoMove(p); await sleep(250); }
    if (k === 2) await shot(pages[1], 'omosa-mid');
    await sleep(1300);
  }
  const out = {};
  for (const [i, p] of pages.entries()) {
    const who = i ? 'ゲスト' : 'ホスト', L = (await q(p, () => window.__sl)).map((x) => { const X = x.pts.map((a) => a[1]), z = X.at(-1); return { dx: x.dx, cells: +((z - X[0]) / x.cell).toFixed(2), n: X.filter((v) => Math.abs(v - z) > 0.5).length, back: X.some((v, k) => k && v < X[k - 1] - 0.5), ms: Math.round(x.pts.at(-1)[0] - x.pts[0][0]) }; }).filter((x) => x.dx);
    ok(`1 ${who}: 時計の印が、前の目盛りから今の目盛りまで滑る（手ごとに）`, L.length >= 3 && L.every((x) => near(x.cells, -x.dx, Math.max(0.35, -x.dx * 0.25)) && !x.back), L);
    ok(`2 ${who}: 途中が少しずつ描かれる`, L.every((x) => x.n >= 8), L);
    out[who] = L.slice(0, 4);
  }
  return out;
}

/* ---------- 裏で止められたタブ ---------- */
async function freezeYield(ctx) {
  const { ok, sleep, shot, host, guests: [g], base } = ctx;
  await ready(ctx, 'reversi');
  await startGame(ctx);
  await begun(ctx);
  await sleep(3000);
  await autoMove(host); await autoMove(g); await sleep(800);
  await autoMove(host); await autoMove(g); await sleep(1500);
  const cdp = await host.context().newCDPSession(host);
  await cdp.send('Debugger.enable');
  await cdp.send('Debugger.pause'); // 画面の JavaScript を丸ごと止める（Page.setWebLifecycleState の frozen は、画面に出さないブラウザでは時計が止まらなかった）
  const b = await host.context().newPage();
  ctx.watchErr('別のタブ', b);
  await b.goto(base);
  const at = () => q(b, () => Object.entries(localStorage).filter(([k]) => /last/i.test(k)).map(([k, v]) => [k, /"at":(\d+)/.exec(v)?.[1]]).find((x) => x[1]));
  const a1 = await at(); await sleep(6500); const a2 = await at();
  ok('前提: 止めたタブの「まだいる」の印が進まない（本当に止まっている）', !!a1 && a1[1] === a2?.[1], { a1, a2 });
  if (!ok('前提: 別のタブのホームに「さっきの部屋へ」が出る', await waitFor(b, () => { const e = document.querySelector('#last-room'); return e && !e.hidden && !!e.querySelector('button'); }, null, 30000))) return {};
  await b.click('#last-room button');
  ok('前提: 別のタブで部屋に戻る', await waitFor(b, () => !!document.querySelector('#board button') && !document.querySelector('#screen-play').hidden, null, 15000));
  await sleep(2500);
  await cdp.send('Debugger.resume');
  await cdp.send('Debugger.disable');
  ok('1 止まっていたタブは、動き出すと部屋を出てホームになる', await waitFor(host, () => !document.querySelector('#screen-home').hidden, null, 9000));
  ok('2 そのわけがお知らせに出る', await q(host, () => document.body.innerText.includes('別の画面でこの部屋に戻ったので')));
  await shot(host, 'freeze-home');
  await sleep(2500);
  ok('3 戻ったタブは部屋に残っている', await q(b, () => !document.querySelector('#screen-play').hidden));
  ok('4 ゲストの画面でも、相手は部屋にいるまま（部屋を出た・応答なしにならない）', await q(g, () => !/部屋を出ました|応答なし/.test(document.body.innerText)), await q(g, () => document.querySelector('#status').innerText));
  // 戻ったタブから続きが打てる
  await grabState(b, 'reversi');
  await q(b, () => document.querySelector('#btn-beginner')?.click());
  await sleep(500);
  const n0 = await q(g, () => JSON.stringify(window.__s));
  for (let k = 0; k < 12 && n0 === await q(g, () => JSON.stringify(window.__s)); k++) { await autoMove(b); await autoMove(g); await sleep(400); }
  const n1 = await q(g, () => JSON.stringify(window.__s));
  await sleep(1500);
  ok('5 続きの手が、2つの画面でそろう', n0 !== n1 && await q(g, () => JSON.stringify(window.__s)) === await q(b, () => JSON.stringify(window.__s)));
  return { a1 };
}

/* ---------- 決め手の線と判子 ---------- */
async function winLine(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await ready(ctx, 'connect4', armStamp);
  await startGame(ctx);
  await begun(ctx);
  await sleep(2500);
  const first = await q(pages[0], () => window.__o.canMove), seats = first ? pages : [pages[1], pages[0]];
  for (const p of pages) await record(p, { line: '.win-line .core', stamp: '.end-stamp' });
  const cnt = (p) => q(p, () => JSON.stringify(window.__s).length + ':' + (window.__s.moves ?? window.__s.n ?? '') + JSON.stringify(window.__s.board ?? window.__s.b ?? ''));
  for (const [i, m] of [0, 1, 0, 1, 0, 1, 0].entries()) {
    const c0 = await Promise.all(pages.map(cnt));
    for (let k = 0; k < 8 && c0[seats[i % 2] === pages[0] ? 0 : 1] === await cnt(seats[i % 2]); k++) { await q(seats[i % 2], (m) => window.__o.canMove && window.__o.onMove(m), m); await sleep(150); }
    for (let k = 0; k < 40 && (await Promise.all(pages.map(cnt))).some((c, j) => c === c0[j]); k++) await sleep(100);
    if (i < 6) await sleep(500);
  }
  ok('前提: 両方の画面で決着の判子が出る', (await waitStamp(pages)).every(Boolean));
  await shot(pages[1], 'win-stamp');
  await sleep(2500);
  const out = {};
  for (const [i, p] of pages.entries()) {
    const who = i ? 'ゲスト' : 'ホスト', L = split(await take(p, 'line'))[0] ?? [], S = await take(p, 'stamp'), d = L.map((f) => f[1][0].dash);
    const done = L.find((f) => f[1][0].dash < 0.01)?.[0], w = S.map((f) => f[1][0].w);
    ok(`1 ${who}: 線が端から少しずつ引かれる`, L.length > 0 && d[0] > 0.8 && d.filter((v) => v > 0.02 && v < 0.98).length >= 8 && d.at(-1) < 0.01, { n: d.length, a: d.slice(0, 5) });
    ok(`2 ${who}: 判子は、線を引き始めてから出る`, !!done && S[0]?.[0] > L.find((f) => f[1][0].dash < 0.98)?.[0], { line: [L[0]?.[0], done], stamp: S[0]?.[0] });
    ok(`3 ${who}: 判子は大きいところから押されて止まる`, w[0] > w.at(-1) * 1.1 || new Set(w.map(Math.round)).size >= 4, w.slice(0, 12).map(Math.round));
    out[who] = { gap: Math.round((S[0]?.[0] ?? 0) - done), frames: d.filter((v) => v > 0.02 && v < 0.98).length };
  }
  return out;
}

/* ---------- 海戦ゲームの3人 ---------- */
async function kaisen3(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await ready(ctx, 'kaisen');
  await startGame(ctx);
  await begun(ctx);
  await sleep(2500);
  for (let k = 0; k < 20 && !(await q(pages[0], () => document.querySelectorAll('.ks-sea').length >= 3)); k++) { for (const p of pages) await autoMove(p); await sleep(400); }
  await sleep(1500);
  const v = await q(pages[0], () => ({ seas: [...document.querySelectorAll('.ks-sea')].map((e) => { const r = e.getBoundingClientRect(), c = e.querySelector('.ks-cell')?.getBoundingClientRect(); return { top: Math.round(r.top + scrollY), h: Math.round(r.height), l: Math.round(r.left), w: Math.round(r.width), cell: c && Math.round(c.width * 10) / 10, name: e.querySelector('.ks-title')?.textContent }; }), page: document.documentElement.scrollHeight, view: innerHeight, docW: document.documentElement.scrollWidth }));
  await shot(pages[0], 'kaisen-3', { full: true });
  ok('1 3つの海が出て、横にはみ出さない', v.seas.length === 3 && v.docW <= 390, v);
  ok('2 撃つ海のマスが指で押せる大きさ（28px 以上）', v.seas.filter((s) => s.cell >= 28).length >= 2, v);
  return v;
}
