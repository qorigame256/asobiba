// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、画面で場面を作れるものを確かめる（2026-12-22 の3回目。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1222c.mjs [名前 …]
//   meiro-other  … 迷路（近道の鍵・人2人）: 指でなぞっている途中にほかの人が鍵を拾っても、指を離さずにゴールまでなぞれる
//   hk-rank3     … エアホッケーの3人（3台）: 決着の1点と同時にほかの端末で決まった失点があとから届くと、3台とも同じ順位に直る
//   hk-record    … エアホッケーの2人: 両方負けに見えた同時の決着が延長になり、そのあと勝った人の自分の記録が「1回遊んで1勝」になる
//   shogi-finger … 将棋: 低い画面で指でつまんで引っぱると、ページが動かず駒が付いてきて、離した所へ指せる（指の合図は CDP のタッチ）
//   tokei-finger … 時計あわせ（何分後・数字なし）: 指でねらった針だけが動き、5分きざみで止まり、合わせると正解になる
//   sort-doubt・sort-sevens・sort-poker … 手札を指で横にずらすと並べ替わり、ほかの人の手で描き直しても残る。縦になでても並びが変わらない
//   kingyo-nushi … 金魚すくいのぬし: 1.8秒入れたままだと破れて逃げ、すぐ持ち上げると +10
//   darts-301    … ダーツの 301: 減らしすぎのラウンドは元の数に戻り、ぴったり0で上がって終わる
//   darts-hold   … ダーツ: 的を押して狙っている途中にほかの人が投げても、そのまま離せば刺さる
//   jinro-memo   … 人狼: ほかの人の札の「メモ」の印に、枠と余白がある
//   oogiri-judge … 大喜利の審査員が選ぶ（人3人）: 選ぶ答えが押せる形に見える・全員が1回ずつ審査員になって終わる・審査員には書く欄が出ない・選ばれた人に1点
//   tsuna-light・tsuna-heavy … 綱引きの綱の重さ: 旗の動く量と決着が、差 12回・32回で端になる
//   cpu-face     … 結果の画面と待合室の成績表で、CPU の名前の前の 🤖 が顔の絵に替わっている
// 壊す確認の計画は tools/break-plans/unverified-1222c-*.json（組ごとに5つ）。
// エアホッケーの2つは、net.js と hockey.js を読み込むときに1行ずつ足した中身に差し替えて（page.route）読み直す（本体は変えない。足す行は unverified-1210.mjs の hk と同じ）。
import { kit, q, waitFor, startGame, grabState, armCpu, holdCpu, freeCpu } from '../probe-kit.mjs';

const solo = ['--guests', '0', '--cpus', '1'], g1 = ['--guests', '1'], low = ['--size', '375x667'];
export const checks = {
  'meiro-other': { game: 'meiro', args: [...g1, '--rule', 'key=true'], max: 200 },
  'hk-rank3': { game: 'hockey', args: ['--guests', '2', '--rule', 'players=3', '--rule', 'points=3', '--rule', 'pucks=2'], max: 240 },
  'hk-record': { game: 'hockey', args: [...g1, '--rule', 'points=3', '--rule', 'pucks=2'], max: 240 },
  'shogi-finger': { game: 'shogi', args: [...g1, ...low], max: 200 },
  'tokei-finger': { game: 'tokei', args: [...solo, '--rule', 'calc=true', '--rule', 'face=plain', '--rule', 'rounds=5'], max: 240 },
  'sort-doubt': { game: 'doubt', args: ['--guests', '0', '--cpus', '2', ...low], max: 200 },
  'sort-sevens': { game: 'sevens', args: ['--guests', '0', '--cpus', '2', ...low], max: 200 },
  'sort-poker': { game: 'poker', args: ['--guests', '0', '--cpus', '2', ...low], max: 200 },
  'kingyo-nushi': { game: 'kingyo', args: [...solo, '--rule', 'nushi=true', '--rule', 'time=30'], max: 200 },
  'darts-301': { game: 'darts', args: [...solo, '--rule', 'mode=301'], max: 240 },
  'darts-hold': { game: 'darts', args: solo, max: 120 },
  'jinro-memo': { game: 'jinro', args: solo, max: 120 },
  'oogiri-judge': { game: 'oogiri', args: ['--guests', '2', '--rule', 'judge=true'], max: 240 },
  'tsuna-light': { game: 'tsuna', args: [...solo, '--rule', 'weight=light'], max: 200 },
  'tsuna-heavy': { game: 'tsuna', args: [...solo, '--rule', 'weight=heavy'], max: 200 },
  'cpu-face': { game: 'kingyo', args: [...solo, '--rule', 'poi=1', '--rule', 'time=30'], max: 200 },
};
export default kit({
  'meiro-other': meiroOther, 'hk-rank3': hkRank3, 'hk-record': hkRecord, 'shogi-finger': shogiFinger, 'tokei-finger': tokeiFinger,
  'sort-doubt': (c) => sortHand(c, 'doubt', '.db-hand'), 'sort-sevens': (c) => sortHand(c, 'sevens', '.sv-hand'), 'sort-poker': (c) => sortHand(c, 'poker', '.pk-hand'),
  'kingyo-nushi': kingyoNushi, 'darts-301': darts301, 'darts-hold': dartsHold, 'jinro-memo': jinroMemo, 'oogiri-judge': oogiriJudge,
  'tsuna-light': (c) => tsunaWeight(c, 12), 'tsuna-heavy': (c) => tsunaWeight(c, 32), 'cpu-face': cpuFace,
});

/* ---------- 部品 ---------- */
export const seatOf = (p) => q(p, () => window.__o.me);
export const canvasBox = async (p) => { const c = p.locator('#board canvas').first(); await c.scrollIntoViewIfNeeded(); return c.boundingBox(); };
// 指（CDP のタッチ）
export async function fingers(p) {
  const c = await p.context().newCDPSession(p);
  const pts = new Map();
  const send = (type, list = [...pts]) => c.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([id, a]) => ({ id, x: a[0], y: a[1] })) });
  return {
    down: async (id, x, y) => { pts.set(id, [x, y]); await send('touchStart'); },
    move: async (id, x, y) => { pts.set(id, [x, y]); await send('touchMove'); },
    up: async (id) => { const a = pts.get(id); pts.delete(id); await send('touchEnd', [[id, a]]); },
  };
}
const frames = (p, n = 2) => q(p, (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), n);

/* ---------- 迷路（近道の鍵） ---------- */
async function meiroOther(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  for (const p of pages) await grabState(p, 'meiro');
  await startGame(ctx);
  for (const p of pages) ok('前提: 1問目が始まる', await waitFor(p, () => window.__s?.phase === 'open' && window.__o?.canMove, null, 20000));
  const c = await q(host, async () => {
    const { stepOf } = await import(new URL('js/games/meiro.js', location.href).href);
    const s = window.__s, n = s.size, mz = s.qs[s.q];
    const way = (from, to) => { const w = Array(n * n).fill(null); w[from] = { c: [from], d: '' }; const qq = [from]; for (let i = 0; i < qq.length; i++) for (const d of 'UDLR') { const t = stepOf(mz, n, qq[i], d); if (t >= 0 && w[t] === null) { w[t] = { c: [...w[qq[i]].c, t], d: w[qq[i]].d + d }; qq.push(t); } } return w[to]; };
    return { n, key: s.kd[s.q].key, path: way(0, n * n - 1).c, seq: way(0, s.kd[s.q].key).d };
  });
  const [hs, gs] = [await seatOf(host), await seatOf(g)];
  const cut = Math.min(Math.floor(c.path.length / 3), c.path.includes(c.key) ? c.path.indexOf(c.key) - 1 : 1e9);
  const b = await canvasBox(host), f = await fingers(host), k = b.width / c.n;
  const at = (x) => [b.x + ((x % c.n) + 0.5) * k, b.y + (Math.floor(x / c.n) + 0.5) * k];
  await q(host, () => { window.__cv0 = document.querySelector('#board canvas'); });
  await f.down(1, ...at(0));
  let i = 1;
  for (; i <= cut; i++) { await f.move(1, ...at(c.path[i])); await frames(host); }
  await q(g, async (seq) => { const { since } = await import(new URL('js/games/party.js', location.href).href); const s = window.__s; window.__o.onMove({ t: 'key', q: s.q, seq, ms: Math.round(since(`meiro:${s.seed}:${s.q}`)) }); }, c.seq);
  ok('前提: なぞっている途中のホストの画面で、鍵の持ち主がゲストになる', await waitFor(host, (x) => window.__s.holder === x, gs, 6000));
  await sleep(200);
  ok('前提: 盤（canvas）が作り直された', await q(host, () => document.querySelector('#board canvas') !== window.__cv0));
  const note = await q(host, () => document.querySelector('#board .cc-log').textContent);
  ok('1 ホストの画面に「○○が鍵を拾った」と出る', note.includes('鍵を拾った') && note.includes('ゲスト'), note);
  await shot(host, 'meiro-other');
  for (; i < c.path.length; i++) { await f.move(1, ...at(c.path[i])); await frames(host); }
  ok('2 指を離さずに、続きをなぞってゴールできる', await waitFor(host, (x) => window.__s.solved[x] !== null, hs, 4000), await q(host, () => ({ s: window.__s.solved, ph: window.__s.phase })));
  await f.up(1);
  return { cut, len: c.path.length };
}

/* ---------- エアホッケー ---------- */
async function hkArm({ pages, host, ok, sleep }) {
  for (const p of pages) {
    const patch = (glob, pairs) => p.route(glob, async (r) => {
      const res = await r.fetch();
      let t = await res.text();
      for (const [a, b] of pairs) { if (t.split(a).length !== 2) throw new Error(`差し替える行が1つでない: ${a}`); t = t.replace(a, () => b); }
      await r.fulfill({ response: res, body: t });
    });
    const from = 'if (msg.from === myId) { onSelf?.(msg); return; }', re = '  function onlineRestart() {';
    await patch('**/js/net.js*', [[from, 'if (msg.from !== myId && globalThis.__drop?.(msg, onMessage)) return; ' + from]]);
    await patch('**/js/games/hockey.js*', [[re, '  globalThis.__hk = { net, get st() { return st; }, get T() { return T; }, dv: () => driven(), get limit() { return limit; } };\n' + re]]);
    await p.reload();
    await p.waitForSelector('#screen-play:not([hidden])', { timeout: 15000 });
    await sleep(1500);
  }
  await host.waitForSelector('#dock button:has-text("始める")', { timeout: 15000 });
}
export const hkStart = async (ctx) => {
  await hkArm(ctx);
  await startGame(ctx);
  const st = await Promise.all(ctx.pages.map((p) => waitFor(p, () => globalThis.__hk?.net?.started === true, null, 25000)));
  ctx.ok('前提: どの画面でも試合が始まった', st.every(Boolean), st);
  await ctx.sleep(1200);
  return Promise.all(ctx.pages.map((p) => q(p, () => globalThis.__hk.dv())));
};
// この画面が動かしている席のゴールに、その席のパックを入れる（ゴールの口の、マレットの横に置いて外へ動かす）
const concede = (p) => q(p, () => {
  const { st, T, net, dv } = globalThis.__hk, c = dv()[0], i = net.owners.findIndex((o) => o === c);
  if (i < 0) return { c, i, owners: net.owners };
  if (T.n === 2) Object.assign(st.pucks[i], { x: T.w / 2 + 0.12, y: c === 0 ? T.h - 0.05 : 0.05, vx: 0, vy: c === 0 ? 3 : -3 });
  else { const h = T.home(c), l = Math.hypot(h.x, h.y), u = { x: h.x / l, y: h.y / l }, r = T.geo.A - 0.06; Object.assign(st.pucks[i], { x: u.x * r - u.y * 0.12, y: u.y * r + u.x * 0.12, vx: u.x * 3, vy: u.y * 3 }); }
  return { c, i };
});
// ほかの端末の知らせを止めてためる（seats を書けば、その席を動かしている端末のものだけ）・ためた分を渡す
const hold = (p, seats = null) => q(p, (seats) => { window.__held = []; globalThis.__drop = (m, pass) => { if (m.type !== 'live' || (seats && !m.d?.c?.some((x) => seats.includes(x)))) return false; window.__held.push(() => pass(m)); return true; }; }, seats);
const release = (p) => q(p, () => { globalThis.__drop = null; const h = window.__held ?? []; window.__held = []; for (const f of h) f(); return h.length; });
export const hkView = (p) => q(p, () => { const { st } = globalThis.__hk; return { lost: st.lost.slice(), rank: st.over?.rank.slice() ?? null, text: document.querySelector('#status .status-main')?.textContent, again: [...document.querySelectorAll('#board button')].some((b) => b.textContent.includes('もう一回')) }; });
const lostIs = (p, want) => waitFor(p, (w) => globalThis.__hk.st.lost.join() === w, want.join(), 7000);
export const oneGoal = async (pages, p, want, sleep) => { const r = await concede(p); const all = await Promise.all(pages.map((x) => lostIs(x, want))); await sleep(1500); return { r, all }; };

async function hkRank3(ctx) {
  const { pages, ok, sleep, shot } = ctx;
  const dv = await hkStart(ctx);
  const at = (seat) => pages[dv.findIndex((d) => d[0] === seat)];
  ok('前提: 3台が別々の席を動かしている', dv.map((d) => d.join()).sort().join() === '0,1,2', dv);
  const [a, b, c] = [at(0), at(1), at(2)];
  for (const w of [[1, 0, 0], [2, 0, 0]]) { const r = await oneGoal(pages, a, w, sleep); ok(`前提: 3台とも失点が ${w.join('・')}`, r.all.every(Boolean), r); }
  // 席1の知らせだけを止めて、席0（決着の1点）と席1が同時に失点する
  await hold(a, [1]); await hold(c, [1]); await hold(b);
  const r = await Promise.all([concede(a), concede(b)]);
  ok('前提: 席0と席1が自分のパックを入れた', r.every((x) => x.i >= 0), r);
  for (const p of [a, c]) await waitFor(p, () => !!globalThis.__hk.st.over, null, 6000);
  await sleep(500);
  const before = await Promise.all([a, b, c].map(hkView));
  ok('前提: 止めている間、席0と席2の画面は 3・0・0 で決着（席1と席2が同じ1位）', [before[0], before[2]].every((v) => v.lost.join() === '3,0,0' && v.rank?.join() === '3,1,1'), before);
  ok('前提: 席1の画面は 2・1・0 でまだ決着していない', before[1].lost.join() === '2,1,0' && !before[1].rank, before[1]);
  await shot(c, 'hk-rank3-before');
  await Promise.all([a, b, c].map(release));
  await sleep(1800);
  const after = await Promise.all([a, b, c].map(hkView));
  await shot(b, 'hk-rank3-after-1'); await shot(c, 'hk-rank3-after-2');
  ok('1 知らせが届くと、3台とも 3・1・0 で順位が 3・2・1 にそろう', after.every((v) => v.lost.join() === '3,1,0' && v.rank?.join() === '3,2,1'), after);
  ok('2 それぞれの画面の字が、直った順位になる', after[0].text === 'あなたは3位' && after[1].text === 'あなたは2位' && after[2].text.startsWith('あなたの勝ち'), after.map((v) => v.text));
  ok('3 3台とも「もう一回」が出ている', after.every((v) => v.again), after.map((v) => v.again));
  return { before, after };
}

async function hkRecord(ctx) {
  const { pages, ok, sleep, shot } = ctx;
  const dv = await hkStart(ctx);
  const rec = (p) => q(p, () => { const r = JSON.parse(localStorage.getItem('bg-records') ?? '{}'); return { played: r.played ?? 0, hwins: r.hwins ?? 0, p: r.games?.hockey?.p ?? 0, w: r.games?.hockey?.w ?? 0 }; });
  const at = (seat) => pages[dv.findIndex((d) => d[0] === seat)], [a, b] = [at(0), at(1)];
  for (const [p, w] of [[a, [1, 0]], [b, [1, 1]], [a, [2, 1]], [b, [2, 2]]]) { const r = await oneGoal(pages, p, w, sleep); ok(`前提: 2台とも失点が ${w.join('・')}`, r.all.every(Boolean), r); }
  await hold(a); await hold(b);
  await concede(a); await concede(b);
  for (const p of pages) await waitFor(p, () => !!globalThis.__hk.st.over, null, 6000);
  await sleep(500);
  const r0 = [await rec(a), await rec(b)];
  ok('前提: 2台とも、いったん自分の負けとして1回数えた', r0.every((r) => r.p === 1 && r.w === 0 && r.hwins === 0), r0);
  await release(a); await release(b);
  await sleep(1800);
  ok('前提: 3対3 の延長になる', (await Promise.all(pages.map(hkView))).every((v) => v.lost.join() === '3,3' && !v.rank));
  const r = await oneGoal(pages, a, [4, 3], sleep);
  const v = await Promise.all([a, b].map(hkView));
  ok('前提: 延長で席1が勝つ', r.all.every(Boolean) && v.every((x) => x.rank?.join() === '2,1'), { r, v });
  await sleep(500);
  const r1 = [await rec(a), await rec(b)];
  await shot(b, 'hk-record');
  ok('1 勝った人の記録が「1回遊んで1勝・人がいた対局の勝ち1」に直る', r1[1].played === 1 && r1[1].p === 1 && r1[1].w === 1 && r1[1].hwins === 1, r1);
  ok('2 負けた人の記録は「1回遊んで0勝」のまま（2回数えない）', r1[0].played === 1 && r1[0].p === 1 && r1[0].w === 0 && r1[0].hwins === 0, r1);
  return { r0, r1 };
}

/* ---------- 将棋を指で ---------- */
async function shogiFinger(ctx) {
  const { pages, ok, sleep, shot } = ctx;
  for (const p of pages) await grabState(p, 'shogi');
  await startGame(ctx);
  for (const p of pages) await waitFor(p, () => !!window.__o, null, 15000);
  await sleep(2800);
  const p = (await q(pages[0], () => window.__o.canMove)) ? pages[0] : pages[1];
  const CELL = '#board .sg-grid > .sg-cell';
  await q(p, () => document.querySelector('#board .sg-grid').scrollIntoView({ block: 'center' }));
  await sleep(300);
  // 歩（下から3段目の左から3つ目）を1つ上へ
  const from = 56, to = 47;
  const mid = async (i) => { const b = await p.locator(CELL).nth(i).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const A = await mid(from), B = await mid(to);
  const y0 = await q(p, () => ({ y: scrollY, max: document.documentElement.scrollHeight - innerHeight }));
  ok('前提: ページは上にも下にも動かせる長さ', y0.max > 20, y0);
  const f = await fingers(p);
  await f.down(1, ...A);
  const trail = [];
  // いったん下へ大きく引いてから（ページが動きやすい向き）、行き先へ
  for (const [x, y] of [[A[0], A[1] + 30], [A[0], A[1] + 70], [A[0], A[1] + 30], A, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], B]) {
    await f.move(1, x, y); await sleep(60);
    trail.push(await q(p, ([x, y]) => { const e = document.querySelector('.grab-ghost'); const r = e?.getBoundingClientRect(); return { on: !!e, dx: r && Math.round(r.left + r.width / 2 - x), dy: r && Math.round(r.top + r.height / 2 - y), y: scrollY }; }, [x, y]));
  }
  await shot(p, 'shogi-finger');
  // 写しの駒の字が、駒の形の中に収まっている（前は余白が画面の幅の割合になって、字が駒の外へ出ていた）
  const word = await q(p, () => { const e = document.querySelector('.grab-ghost'); if (!e) return null; const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), r = e.getBoundingClientRect(); return { s: e.textContent, top: Math.round(t.top - r.top), bottom: Math.round(r.bottom - t.bottom), h: Math.round(r.height) }; });
  ok('0 つまんだ駒の写しに、字が見えている', !!word && word.s === '歩' && word.top >= 0 && word.bottom >= 0, word);
  const lit = await q(p, () => document.querySelectorAll('#board [data-drop]').length);
  await f.up(1);
  ok('1 引っぱっている間、駒の写しが指に付いてくる（横のずれ 2px まで）', trail.every((t) => t.on && Math.abs(t.dx) <= 2 && t.dy < 0 && t.dy > -40), trail);
  ok('2 引っぱっている間、ページが動かない', trail.every((t) => t.y === y0.y), { y0, trail });
  ok('3 離した所へ指せて、相手の番になる（両方の画面）', (await Promise.all(pages.map((x) => waitFor(x, () => window.__s.turn === 1 || window.__s.last !== undefined && window.__o.moves?.length === 1, null, 6000)))).every(Boolean), await q(p, () => ({ keys: Object.keys(window.__s), turn: window.__s.turn })));
  ok('4 写しは消えて残らない', await waitFor(p, () => !document.querySelector('.grab-ghost') && !document.documentElement.classList.contains('grabbing'), null, 1500));
  return { trail, lit };
}

/* ---------- 時計あわせ ---------- */
async function tokeiFinger(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'tokei');
  await startGame(ctx);
  const f = await fingers(host), me = await waitFor(host, () => !!window.__o, null, 15000) && await seatOf(host);
  const out = [];
  for (let n = 0; n < 3; n++) {
    ok(`前提: ${n + 1}問目が出る`, await waitFor(host, (n) => window.__s.phase === 'open' && window.__s.q === n && !!document.querySelector('.tk-clock.live'), n, 30000));
    await sleep(150);
    const Q = await q(host, () => { const s = window.__s, x = s.qs[s.q]; return { ...x, word: document.querySelector('.tk-word').textContent, now: document.querySelector('.tk-now')?.textContent ?? '', nums: document.querySelectorAll('.tk-n').length }; });
    if (n === 0) { await shot(host, 'tokei-q'); ok('1 「いま ○時○分」と「○分後は？」が出て、文字盤に数字が無い', /いま/.test(Q.now) && /後/.test(Q.word) && Q.nums === 0, Q); }
    const b = await host.locator('.tk-clock').boundingBox(), R = b.width / 200;
    const pt = (deg, rad) => [b.x + (100 + Math.sin(deg * Math.PI / 180) * rad) * R, b.y + (100 - Math.cos(deg * Math.PI / 180) * rad) * R];
    const hands = () => q(host, () => ['.tk-hour', '.tk-min'].map((c) => Number(/rotate\(([-\d.]+)/.exec(document.querySelector(c).getAttribute('transform'))[1])));
    // 針の先に指を置き、5° ずつ回して、行き先より 2° ずれた所で離す
    const turn = async (from, to, rad) => {
      const d = ((to - from + 540) % 360) - 180, seen = [];
      await f.down(1, ...pt(from, rad));
      const N = Math.max(1, Math.ceil(Math.abs(d) / 9));
      for (let i = 1; i <= N; i++) { await f.move(1, ...pt(from + ((d + Math.sign(d || 1) * 2) * i) / N, rad)); await frames(host, 1); seen.push(await hands()); }
      await f.up(1);
      return seen;
    };
    const h0 = await hands();
    const s1 = await turn(h0[0], (Q.h % 12) * 30, 46);
    const h1 = await hands();
    ok(`2 ${n + 1}問目: 短い針の先をつまむと、短い針だけが動いて ${Q.h}時に止まる`, s1.every((x) => x[1] === h0[1]) && h1[0] === (Q.h % 12) * 30, { h0, h1, Q });
    const s2 = await turn(h1[1], Q.m * 6, 84);
    ok(`3 ${n + 1}問目: 長い針の先をつまむと、長い針だけが動き、いつも5分きざみの所にいる`, s2.every((x) => x[0] === h1[0] && x[1] % 30 === 0), { h1, last: s2.at(-1), Q });
    ok(`4 ${n + 1}問目: 足した後の時刻に合わせて離すと、正解になる`, await waitFor(host, ([p, n]) => (window.__s.q === n && window.__s.solved[p] !== null) || window.__s.log[n]?.solved[p] != null, [me, n], 3000), await hands());
    out.push({ word: Q.now + Q.word, h: Q.h, m: Q.m });
    await sleep(300);
  }
  await waitFor(host, () => window.__s.phase === 'shown', null, 12000);
  await sleep(200);
  await shot(host, 'tokei-shown');
  return out;
}

/* ---------- 手札の並べ替え ---------- */
async function sortHand(ctx, id, sel) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, id);
  await armCpu(host);
  await startGame(ctx);
  ok('前提: 手札が出る', await waitFor(host, (sel) => document.querySelectorAll(`${sel} > *`).length >= 5, sel, 20000));
  await sleep(3500); // 配る動きが終わるまで
  const cards = () => q(host, (sel) => [...document.querySelectorAll(`${sel} > *`)].map((e) => { const r = e.getBoundingClientRect(); return { k: e.dataset.fly, x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, t: r.top, h: r.height, sel: e.classList.contains('selected') }; }), sel);
  await holdCpu(host); // つまんでいる途中にほかの人の手が届くと元の並びに戻る（2026-11-16 からの決まり）ので、並べ替えの間は CPU に待ってもらう
  await q(host, (sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), sel);
  await sleep(400);
  const f = await fingers(host);
  const a = await cards(), to = 3;
  // 1枚目の左の端をつまんで、4枚目のまん中へ
  const sx = a[0].l + 10, sy = a[0].y;
  await f.down(1, sx, sy);
  for (let i = 1; i <= 8; i++) { await f.move(1, sx + ((a[to].x - sx) * i) / 8, sy + ((a[to].y - sy) * i) / 8); await sleep(30); }
  const mark = await q(host, (sel) => ({ sorting: document.querySelectorAll(`${sel} .sorting`).length, mark: document.querySelectorAll(`${sel} .sort-after, ${sel} .sort-before`).length }), sel);
  await shot(host, `sort-${id}`);
  await f.up(1);
  await sleep(700);
  const b = await cards(), keys = (l) => l.map((x) => x.k), want = [...keys(a).slice(1, to + 1), keys(a)[0], ...keys(a).slice(to + 1)];
  const has = (now) => { const left = want.filter((k) => keys(now).includes(k)); return keys(now).filter((k) => want.includes(k)).join() === left.join(); }; // 打った札が減っていても、残りの順が同じ
  ok('前提: つまんでいる間、札が浮き、入る所の印が出る', mark.sorting === 1 && mark.mark === 1, mark);
  ok('1 1枚目が4枚目の後ろに入る', has(b) && keys(b).join() !== keys(a).join(), { a: keys(a), b: keys(b) });
  ok('2 つまんで動かした札が、選んだことにならない', b.every((x) => !x.sel), b.filter((x) => x.sel));
  // 縦になでる
  await f.down(1, b[1].l + 10, b[1].y);
  for (let i = 1; i <= 6; i++) { await f.move(1, b[1].l + 10, b[1].y - i * 15); await sleep(30); }
  await f.up(1);
  await sleep(500);
  const c = await cards();
  ok('3 縦になでても、並びは変わらず、選ばれもしない', has(c) && c.every((x) => !x.sel), { b: keys(b), c: keys(c) });
  await freeCpu(host);
  // ほかの人の手で局面が進んでも残る（自分の番なら、待っていれば進まないので、その分は打つ）
  const m0 = await q(host, () => JSON.stringify(window.__s).length + ':' + (window.__s.plays ?? window.__s.step));
  const go = async () => {
    if (id === 'doubt' && await q(host, () => window.__o.canMove && window.__s.phase === 'play')) { const x = host.locator(`${sel} > button`).last(); await x.click(); await host.locator('#board .cc-actions button').first().click().catch(() => {}); }
    if (id === 'sevens' && await q(host, () => window.__o.canMove)) { const c = host.locator(`${sel} > button.usable`); await ((await c.count()) ? c.last() : host.locator('#board .cc-actions button', { hasText: 'パス' })).click({ timeout: 2000 }).catch(() => {}); } // 出せる札が無ければパス
    if (id === 'poker') await host.locator('#board .cc-actions button, #board .btn.primary').first().click({ timeout: 800 }).catch(() => {});
  };
  let moved = false;
  for (let i = 0; i < 8 && !moved; i++) { await go(); moved = await waitFor(host, (m0) => JSON.stringify(window.__s).length + ':' + (window.__s.plays ?? window.__s.step) !== m0, m0, 1500); } // 自分の番があとから回ってくることがある
  await sleep(900);
  const d = await cards();
  await shot(host, `sort-${id}-after`);
  ok('4 局面が進んで描き直しても、残った札の順がそのまま', moved && has(d), { moved, want, d: keys(d) });
  return { a: keys(a), b: keys(b), d: keys(d) };
}

/* ---------- 金魚すくいのぬし ---------- */
async function kingyoNushi(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'kingyo');
  // 始めの16匹にぬしが1匹いて、そのまわりがよく空く種にする（ほかの金魚と重なり続ける並びだと、ぬしだけをすくう瞬間が来ない）
  await q(host, async () => {
    const { fishOf, posOf, NF } = await import(new URL('js/games/kingyo.js', location.href).href);
    const G = window.__G, i0 = G.init;
    G.init = function (n, seed, opt) { for (let k = 0; k < 999; k++) { const F = Array.from({ length: NF }, (_, i) => fishOf((seed + k) >>> 0, i, 0, true)), b = F.findIndex((f) => f.kind === 3); if (b < 0 || F.filter((f) => f.kind === 3).length > 1) continue; let free = 0; for (let t = 0; t < 20000; t += 100) { const [x, y] = posOf(F[b], t); if (F.every((f, j) => { const [u, v] = posOf(f, t); return j === b || Math.hypot(u - x, v - y) > 0.13; })) free++; } if (free > 80) return i0.call(this, n, (seed + k) >>> 0, opt); } return i0.call(this, n, seed, opt); };
  });
  await startGame(ctx);
  ok('前提: 始まる', await waitFor(host, () => window.__s?.phase === 'play' && window.__o.canMove, null, 20000));
  const me = await seatOf(host), b = await canvasBox(host);
  // ほかの金魚が近くにいない所へ、ぬしが来たときの場所（ms 先まで離れたまま）
  const spot = (ms) => q(host, async (ms) => {
    const { fishOf, posOf, NF } = await import(new URL('js/games/kingyo.js', location.href).href);
    const { since } = await import(new URL('js/games/party.js', location.href).href);
    const s = window.__s, F = Array.from({ length: NF }, (_, i) => fishOf(s.seed, i, 0, true)), k = F.findIndex((f) => f.kind === 3);
    for (let i = 0; i < 1500; i++) {
      const t = since(`kingyo:${s.seed}:play`);
      const [x, y] = posOf(F[k], t + ms / 2);
      if ([0, ms / 2, ms].every((d) => F.every((f, j) => { const [a, c] = posOf(f, t + d); const l = Math.hypot(a - x, c - y); return j === k ? l < 0.035 : l > 0.1; }))) return { x, y, k };
      await new Promise((r) => setTimeout(r, 8));
    }
    return null;
  }, ms);
  const dip = async (ms) => { const p = await spot(ms + 80); if (!p) return null; await host.mouse.move(b.x + p.x * b.width, b.y + p.y * b.width); const t = Date.now(); await host.mouse.down(); await sleep(Math.max(0, ms - (Date.now() - t))); await host.mouse.up(); return { ...p, held: Date.now() - t }; };
  // 長く入れたまま: ポイをぬしに付いて動かし（ゆっくりなので、動かした分では傷まない）、1.8秒で持ち上げる。ほかの金魚が一緒に乗っても、重さが増えるだけで破れることは同じ
  const where = () => q(host, async () => {
    const { fishOf, posOf, NF } = await import(new URL('js/games/kingyo.js', location.href).href);
    const { since } = await import(new URL('js/games/party.js', location.href).href);
    const s = window.__s, F = Array.from({ length: NF }, (_, i) => fishOf(s.seed, i, 0, true));
    return posOf(F.find((f) => f.kind === 3), since(`kingyo:${s.seed}:play`) + 20);
  });
  const follow = async () => { const [x, y] = await where(); await host.mouse.move(b.x + x * b.width, b.y + y * b.width); };
  await follow();
  // 席の紹介の幕が上に残っている間は、押しても水そうに届かない（重い端末で起きる）
  const top = await q(host, () => { const c = document.querySelector('#board canvas'), r = c.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === c ? 'canvas' : `${e?.tagName}.${e?.className}`; });
  if (top !== 'canvas') console.log('      （書き留め）始めは上に ' + top);
  ok('前提: 水そうを押せる（上に幕が残っていない）', await waitFor(host, () => { const c = document.querySelector('#board canvas'), r = c.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === c; }, null, 6000));
  await follow();
  const t0 = Date.now();
  await host.mouse.down();
  while (Date.now() - t0 < 1800) { await sleep(50); await follow(); }
  await host.mouse.up();
  const long = Date.now() - t0;
  ok('1 1.8秒入れたまま持ち上げると、ポイが破れて点は付かない', await waitFor(host, (p) => (window.__s.broke?.[p] ?? 0) === 1 && window.__s.scores[p] === 0, me, 3000), await q(host, () => ({ b: window.__s.broke, s: window.__s.scores })));
  await sleep(1100);
  const quick = await dip(100);
  ok('2 逃げたぬしを、すぐ持ち上げるとすくえて +10', !!quick && await waitFor(host, (p) => window.__s.scores[p] === 10 && window.__s.fish[p] === 1, me, 3000), { quick, s: await q(host, () => [window.__s.scores, window.__s.broke]) });
  await sleep(300);
  await shot(host, 'kingyo-nushi');
  ok('3 名前の札の点も10点', await q(host, (p) => document.querySelectorAll('#board .pt-score')[p]?.textContent.includes('10'), me));
  return { long, quick };
}

/* ---------- ダーツの 301 ---------- */
async function darts301(ctx) {
  const { host, ok, sleep, shot, timeLeft } = ctx;
  await grabState(host, 'darts');
  // 狙いの印（半径9の輪）の位置を mm で書き留める
  await q(host, () => {
    const P = CanvasRenderingContext2D.prototype, { arc } = P;
    P.arc = function (...a) { if (a[2] === 9) window.__mark = { x: a[0], y: a[1] }; return arc.apply(this, a); };
    document.addEventListener('pointerdown', (e) => { window.__pid = e.pointerId; }, true);
  });
  await startGame(ctx);
  const me = await waitFor(host, () => !!window.__o, null, 15000) && await seatOf(host);
  // 数字 num の半径 rr を狙って押し、印がその点の所へ来た瞬間に離す
  const throwAt = async (num, rr, want, n) => {
    const b = await canvasBox(host);
    const at = await q(host, async ([num, rr]) => { const { spotOf } = await import(new URL('js/games/darts.js', location.href).href); return spotOf(num, rr).map((v) => v / 10); }, [num, rr]);
    const k = b.width / 450;
    await host.mouse.move(b.x + b.width / 2 + at[0] * k, b.y + b.height / 2 + at[1] * k);
    for (let i = 0; i < 5; i++) { // 席の紹介の幕が上にある間は的に届かないので、印が出るまで押し直す
      await q(host, () => { window.__mark = null; });
      await host.mouse.down();
      if (await waitFor(host, () => !!window.__mark, null, 400)) break;
      await host.mouse.up();
      await sleep(500);
    }
    const hit = await q(host, async (want) => {
      const { scoreAt } = await import(new URL('js/games/darts.js', location.href).href);
      const t0 = performance.now();
      while (performance.now() - t0 < 9000) {
        await new Promise((r) => requestAnimationFrame(r));
        const m = window.__mark;
        if (m && [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].every(([x, y]) => scoreAt((m.x + x) * 10, (m.y + y) * 10).s === want)) { document.querySelector('#board canvas').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: window.__pid })); return true; }
      }
      return false;
    }, want);
    await host.mouse.up();
    return hit && waitFor(host, ([p, n, want]) => (window.__s.darts[p]?.length ?? 0) >= n && window.__s.darts[p][n - 1].s === want, [me, n, want], 3000);
  };
  const round = async (r, list) => {
    ok(`前提: ${r + 1}ラウンド目が始まる`, await waitFor(host, (r) => window.__s.phase === 'open' && window.__s.q === r && window.__o.canMove, r, 45000));
    for (const [i, [num, rr, want]] of list.entries()) ok(`前提: ${r + 1}ラウンド目の${i + 1}本目が ${want}点に刺さる`, await throwAt(num, rr, want, i + 1), await q(host, (p) => window.__s.darts[p], me));
    await waitFor(host, (r) => window.__s.phase !== 'open' || window.__s.q !== r, r, 40000);
    await sleep(200);
    return q(host, (p) => ({ left: window.__s.left[p], phase: window.__s.phase, fin: window.__s.fin[p], note: document.querySelector('#board .cc-log')?.textContent ?? '', chip: document.querySelectorAll('#board .pt-score')[p]?.textContent, extra: document.querySelectorAll('#board .cc-opp')[p]?.textContent }), me);
  };
  const T = [20, 103, 60];
  const r1 = await round(0, [T, T, T]);
  ok('1 60点を3本で、のこり 121', r1.left === 121 && r1.chip.includes('121'), r1);
  const r2 = await round(1, [T, T, [20, 130, 20]]);
  await shot(host, 'darts-bust');
  ok('2 減らしすぎると、そのラウンドは無効で のこり 121 に戻る', r2.left === 121 && r2.chip.includes('121') && /無効/.test(r2.note), r2);
  const r3 = await round(2, [T, T, [1, 130, 1]]);
  ok('3 ぴったり0で上がりになる', r3.left === 0 && r3.fin === 2, r3);
  ok('4 上がった人がいるラウンドで終わり、自分の勝ちになる', await waitFor(host, () => window.__s.phase === 'end', null, Math.min(15000, timeLeft())) && await waitFor(host, () => /あなた.*勝ち|1位/.test(document.querySelector('#status').textContent), null, 4000), await q(host, () => document.querySelector('#status').textContent));
  await shot(host, 'darts-end');
  return { r1, r2, r3 };
}

// 押したままの間に、ほかの人（CPU）の矢が届くのを待ってから離す
async function dartsHold(ctx) {
  const { host, ok, sleep } = ctx;
  await grabState(host, 'darts');
  await startGame(ctx);
  ok('前提: 始まる', await waitFor(host, () => window.__s?.phase === 'open' && window.__o.canMove, null, 20000));
  const me = await seatOf(host), b = await canvasBox(host);
  const others = () => q(host, (m) => window.__s.darts.reduce((a, d, p) => a + (p === m ? 0 : d.length), 0), me);
  const n0 = await others();
  await host.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await host.mouse.down();
  ok('前提: 狙っている途中に、ほかの人の矢が届く', await waitFor(host, ([m, n0]) => window.__s.darts.reduce((a, d, p) => a + (p === m ? 0 : d.length), 0) > n0, [me, n0], 8000));
  await sleep(300);
  await host.mouse.up();
  ok('1 そのまま離すと、自分の矢が刺さる', await waitFor(host, (m) => window.__s.darts[m].length === 1, me, 2000));
  ok('2 ほかの人の札の 🎯 も増えている', (await q(host, () => document.querySelector('#board .cc-opps, #board .pt-chips')?.textContent ?? document.querySelector('#board').textContent)).includes('🎯'));
  return { n0 };
}

/* ---------- 人狼のメモ ---------- */
async function jinroMemo(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await grabState(host, 'jinro');
  await startGame(ctx);
  ok('前提: メモの印が出る', await waitFor(host, () => document.querySelectorAll('#board .jr-memo').length > 0, null, 20000));
  await sleep(2600);
  const look = () => q(host, () => { const e = document.querySelector('#board .jr-memo'), c = getComputedStyle(e); return { t: e.textContent, line: c.borderTopStyle, w: parseFloat(c.borderTopWidth), pad: parseFloat(c.paddingLeft), bg: c.backgroundColor }; });
  const a = await look();
  await q(host, () => document.querySelector('#board .jr-memo').click());
  const b = await look();
  await shot(host, 'jinro-memo');
  ok('1 まだ印を付けていないメモは、点線の枠と余白がある', a.line === 'dashed' && a.w >= 1 && a.pad >= 6, a);
  ok('2 押すと字が変わり、実線の枠と地の色になる', b.t !== a.t && b.line === 'solid' && b.bg !== a.bg, { a, b });
  return { a, b };
}

/* ---------- 大喜利の審査員 ---------- */
async function oogiriJudge(ctx) {
  const { pages, ok, sleep, shot } = ctx;
  for (const p of pages) await grabState(p, 'oogiri');
  await startGame(ctx);
  for (const p of pages) await waitFor(p, () => !!window.__o, null, 15000);
  const seats = await Promise.all(pages.map(seatOf)), at = (s) => pages[seats.indexOf(s)];
  const judges = [], picked = [0, 0, 0];
  for (let r = 0; r < 3; r++) {
    for (const p of pages) ok(`前提: ${r + 1}回目を書く場面`, await waitFor(p, (r) => window.__s.phase === 'write' && window.__s.q === r, r, 25000));
    await sleep(300);
    const forms = await Promise.all(pages.map((p) => p.locator('#board .kj-form input').count()));
    const j = seats[forms.indexOf(0)];
    judges.push(j);
    ok(`1 ${r + 1}回目: 書く欄が出ないのは1人だけで、その人に「あなたは審査員です」`, forms.filter((n) => !n).length === 1 && (await q(at(j), () => document.querySelector('#board .cc-log').textContent)).includes('あなたは審査員'), { forms, j });
    for (const s of seats.filter((x) => x !== j)) { const p = at(s); await p.fill('#board .kj-form input', `こたえ${r + 1}の${s}`); await p.press('#board .kj-form input', 'Enter'); }
    for (const p of pages) ok(`前提: ${r + 1}回目を選ぶ場面`, await waitFor(p, () => window.__s.phase === 'vote', null, 10000));
    await sleep(300);
    const btn = await Promise.all(pages.map((p) => p.locator('#board button.og-ans').count()));
    ok(`2 ${r + 1}回目: 選ぶボタンは審査員の画面にだけ2つ出る`, btn.every((n, i) => n === (seats[i] === j ? 2 : 0)), btn);
    const look = await q(at(j), () => [...document.querySelectorAll('#board button.og-ans')].map((e) => { const c = getComputedStyle(e); return [parseFloat(c.borderTopWidth), parseFloat(c.paddingLeft), c.backgroundColor]; }));
    ok(`0 ${r + 1}回目: 選ぶ答えに枠と余白と地がある（押せる形に見える）`, look.length === 2 && look.every(([b, pd, bg]) => b >= 1 && pd >= 10 && bg !== 'rgba(0, 0, 0, 0)'), look);
    const names = await q(at(j), () => [...document.querySelectorAll('#board .og-who')].map((e) => e.textContent));
    ok(`3 ${r + 1}回目: 選ぶ前は、だれの答えか分からない`, names.join() === 'A,B', names);
    const win = seats.filter((x) => x !== j)[r % 2];
    if (r === 0) await shot(at(j), 'oogiri-judge');
    await at(j).locator('#board button.og-ans', { hasText: `の${win}` }).click();
    picked[win]++;
    for (const p of pages) ok(`前提: ${r + 1}回目の結果`, await waitFor(p, () => window.__s.phase === 'shown', null, 8000));
    ok(`4 ${r + 1}回目: 選ばれた人に1点（3台とも同じ点）`, (await Promise.all(pages.map((p) => q(p, () => window.__s.scores.join())))).every((x) => x === picked.join()), picked);
    await sleep(2800);
    ok(`5 ${r + 1}回目: 選ばれた答えに「👑 選ばれた！」`, await q(at(win), () => [...document.querySelectorAll('#board .og-who')].filter((e) => e.textContent === 'あなた・👑 選ばれた！').length === 1), await q(at(win), () => [...document.querySelectorAll('#board .og-who')].map((e) => e.textContent)));
    if (r === 0) await shot(at(win), 'oogiri-shown');
  }
  ok('6 3回で全員が1回ずつ審査員になった', [...judges].sort().join() === '0,1,2', judges);
  for (const p of pages) ok('7 3回で終わり、ふりかえりが出る', await waitFor(p, () => window.__s.phase === 'end' && document.querySelectorAll('#board .kj-review li').length === 3, null, 15000));
  await sleep(1500);
  await shot(pages[0], 'oogiri-end');
  return { judges, picked };
}

/* ---------- 綱引きの重さ ---------- */
async function tsunaWeight(ctx, per) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'tsuna');
  await startGame(ctx);
  ok('前提: 始まる', await waitFor(host, () => window.__s?.phase === 'play' && !document.querySelector('.ts-btn').disabled, null, 20000));
  const me = await seatOf(host), sg = me % 2 === 0 ? 1 : -1;
  const tap = (n) => q(host, async (n) => { const b = document.querySelector('.ts-btn'); for (let i = 0; i < n && !b.disabled; i++) { b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 40)); } }, n);
  await tap(8);
  await sleep(700);
  // 局面と旗を同じ描き替えの中で読む（読む前後で局面が変わっていない回）
  const v = await q(host, async () => { for (;;) { const a = window.__s; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); if (a === window.__s) return { taps: a.taps.slice(), left: parseFloat(document.querySelector('.ts-flag').style.left), phase: a.phase }; } });
  const gapOf = (t) => t.reduce((a, x, i) => a + (i % 2 ? -x : x), 0) / (t.length / 2); // 1チームの1人あたりの差（偶数の席が赤）
  const diff = gapOf(v.taps), want = 50 - (diff / per) * 45;
  ok(`1 旗の位置が、差 ${per}回で端になる量だけ動く`, v.phase === 'play' && v.taps[me] === 8 && Math.abs(v.left - want) < 0.2, { v, diff, want });
  await tap(400);
  ok('前提: 決着する', await waitFor(host, () => window.__s.phase === 'end', null, 15000));
  await sleep(300);
  const e = await q(host, () => ({ taps: window.__s.taps.slice(), left: parseFloat(document.querySelector('.ts-flag').style.left), pos: window.__s.pos }));
  await shot(host, `tsuna-${per}`);
  const d = gapOf(e.taps) * sg;
  ok(`2 差が ${per}回に届いたところで自分の勝ち（1回に送る分までの行き過ぎ）`, d >= per && d < per + 21 && Math.abs(e.pos) >= 1, { e, d });
  ok('3 旗は自分の側の端（枠の中）で止まる', Math.abs(e.left - (50 - sg * 45)) <= 0.5 || (await q(host, () => { const f = document.querySelector('.ts-flag').getBoundingClientRect(), l = document.querySelector('.ts-lane').getBoundingClientRect(); return f.left >= l.left - 1 && f.right <= l.right + 1; })), e);
  return { v, e, d };
}

/* ---------- CPU の顔 ---------- */
async function cpuFace(ctx) {
  const { host, ok, sleep, shot, menu } = ctx;
  await grabState(host, 'kingyo');
  await startGame(ctx);
  ok('前提: 何も押さずに CPU が勝つ', await waitFor(host, () => window.__s?.phase === 'end', null, 60000));
  await sleep(3500);
  // 見えている字のうち、CPU の名前の前に 🤖 の字が残っている所と、顔の絵の所（点の折れ線などの SVG の中の字は替えない作りなので見ない。main.js の NO_FACE の前のコメント）
  const look = () => q(host, () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), left = [];
    while (w.nextNode()) { const t = w.currentNode, e = t.parentElement; if (/🤖[ァ-ヶー一-龠ぁ-ん]/.test(t.data) && e.getClientRects().length && !e.closest('option, select, svg')) left.push(`${e.className}: ${t.data.slice(0, 40)}`); }
    const face = [...document.querySelectorAll('.robo')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(), p = e.parentElement, h = parseFloat(getComputedStyle(p).fontSize); return { in: e.closest('#status, #board, #controls, #dock')?.id ?? p.className, cls: p.className, k: +(r.height / h).toFixed(2), svg: !!e.querySelector('svg'), name: (e.nextSibling?.textContent ?? '').slice(0, 8) }; });
    return { left, face };
  });
  const a = await look();
  await shot(host, 'face-result', { full: true });
  ok('1 結果の画面: 🤖 の字のままの CPU の名前が無く、顔の絵が出ている', !a.left.length && a.face.some((f) => f.in === 'status') && a.face.some((f) => f.in === 'board'), a);
  ok('2 顔の大きさは字の 0.9〜1.9 倍で、すぐ後ろに名前が続く', a.face.every((f) => f.svg && f.k >= 0.9 && f.k <= 1.9 && f.name.trim()), a.face);
  await menu(host, '待合室へ');
  ok('前提: 待合室に戻る', await waitFor(host, () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('始める')), null, 8000));
  await q(host, () => { for (const d of document.querySelectorAll('#board details')) d.open = true; });
  await host.locator('.hist-strip button').last().click({ timeout: 3000 }); // 対局の札を押すと、勝った人の名前が出る
  await sleep(600);
  const b = await look();
  await shot(host, 'face-lobby', { full: true });
  ok('3 待合室の対局の帯で札を押した所にも、CPU の顔と名前が出て、🤖 の字のままの名前が無い', !b.left.length && b.face.some((f) => f.name.trim() && f.k >= 0.9 && f.k <= 1.9), b);
  return { a, b };
}
