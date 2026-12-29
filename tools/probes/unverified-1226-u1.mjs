// 2026-12-26 の確かめ（人が2人の部屋で、裏に回る・通信が切れる・読み込み直す。docs/未確認のもの.md の、画面に出さないブラウザで決まる分）。tools/probe-kit.mjs の形。
// 流し方: JOBS=1 CHECK_RECORD=0 node tools/run-checks.mjs tools/probes/unverified-1226-u1.mjs [名前…]
//   host-answer … ○×クイズ: 部屋を作った人が別のアプリを見ている間に友だちが答え、締め切りを過ぎてから戻っても、その答えが両方の画面で点になるか
//   host-turn   … リバーシ: 友だちの番に、部屋を作った人が48秒離れて戻る。戻ったあと友だちの番を CPU が打たず、友だちが打てるか
//   sub-card    … 大富豪: 友だちが裏に回って合図が途切れると、約40秒は待ち、そのあと CPU が代わりに出すか。戻ると本人の番に戻るか
//   sub-quiz    … ○×クイズ（同時に動くゲーム）: 同じことを、全員が同時に答えるゲームで
//   not-sent    … リバーシ: 通信が切れている間に打つと「まだ届いていません」と点線が出て、つながると消え、手が相手に届くか
//   slide-grace … 15パズル早解き: ホストがそろえたあと、友だちが帯の0になる直前に動かした札が、両方の画面で部分点になるか
//   dm-reload   … 弾幕回避: 遊んでいる途中で読み込み直した画面は、弾が重なっても2秒は当たらず、過ぎると当たるか（友だちの画面・部屋を作った人の画面の順に）
// 別のアプリを見に行った形（leave・comeBack）: 裏に回った知らせ（visibilitychange）を出してから、CDP の Debugger.pause で画面の JavaScript を丸ごと止める。
//   止まっている間に届いた分は、戻るまで捨てる（スマホは裏に回るとつなぎ方が切れるため。JSON.parse を包んで空にする）。
// 壊す確認の計画は tools/break-plans/unverified-1226-u1.json。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

// 環境変数 PROBE_APP=<フォルダ> で、見せる app/ を差し替える（直す前の版と見比べるとき）
const APP = process.env.PROBE_APP ? ['--app', process.env.PROBE_APP] : [];
export const checks = {
  'host-answer': { game: 'oxquiz', args: ['--rule', 'rounds=5'], max: 170 },
  'host-turn': { game: 'reversi', args: [], max: 170 },
  'sub-card': { game: 'daifugo', args: [], max: 180 },
  'sub-quiz': { game: 'oxquiz', args: ['--rule', 'rounds=20'], max: 180 },
  'not-sent': { game: 'reversi', args: [], max: 120 },
  'slide-grace': { game: 'slide', args: ['--rule', 'size=3', '--rule', 'rounds=1', '--rule', 'hint=false'], max: 150 },
  'dm-reload': { game: 'danmaku', args: ['--rule', 'lives=3', '--rule', 'level=normal'], max: 150 },
};
for (const c of Object.values(checks)) c.args.push(...APP);
export default kit({ 'host-answer': hostAnswer, 'host-turn': hostTurn, 'sub-card': subCard, 'sub-quiz': subQuiz, 'not-sent': notSent, 'slide-grace': slideGrace, 'dm-reload': dmReload });

/* ---------- 部品 ---------- */
const all = async (pages, fn, arg, ms) => (await Promise.all(pages.map((p) => waitFor(p, fn, arg, ms)))).every(Boolean);
async function begin(ctx) {
  for (const p of ctx.pages) await grabState(p, ctx.game);
  await startGame(ctx);
  ctx.ok('前提: 始まる', await all(ctx.pages, () => !!window.__s && !!window.__o, null, 15000));
}
const cdps = new Map();
async function leave(p) {
  await q(p, () => {
    if (!window.__hid) {
      const H = window.__hid = { off: false, deaf: false, lost: 0 }, parse = JSON.parse;
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (H.off ? 'hidden' : 'visible') });
      JSON.parse = function (...a) { const m = parse.apply(this, a); if (!H.deaf || !m || typeof m !== 'object' || !m.from || !m.type) return m; H.lost += 1; return null; };
    }
    window.__hid.off = true;
    document.dispatchEvent(new Event('visibilitychange'));
    window.__hid.deaf = true;
  });
  await new Promise((r) => setTimeout(r, 250)); // 裏に回った知らせが出ていくまで
  const c = await p.context().newCDPSession(p);
  cdps.set(p, c);
  await c.send('Debugger.enable');
  const paused = new Promise((r) => c.once('Debugger.paused', r));
  await c.send('Debugger.pause');
  c.send('Runtime.evaluate', { expression: 'void 0' }).catch(() => {}); // 次の命令で止まるので、1つ走らせる（返事は戻るまで来ない）
  await paused;
  return Date.now();
}
async function comeBack(p) {
  const c = cdps.get(p);
  await c.send('Debugger.resume');
  await c.send('Debugger.disable');
  await q(p, () => { window.__hid.deaf = false; window.__hid.off = false; document.dispatchEvent(new Event('visibilitychange')); });
  return Date.now();
}
// ホストの画面で、CPU が考えた手（空でないもの）を席と時刻つきで書き留める
const armCpu = (p) => q(p, () => {
  const G = window.__G, cpu = G.cpu;
  window.__cpu = [];
  G.cpu = function (s, seat, ...a) { const m = cpu.call(this, s, seat, ...a); if (m !== null && m !== undefined && !window.__mine) window.__cpu.push({ at: Date.now(), seat, m }); return m; };
});
const cpuOf = (p, seat, since = 0) => q(p, ({ seat, since }) => window.__cpu.filter((x) => x.seat === seat && x.at >= since), { seat, since });
// いままでの手の一覧（タブの覚えから読む）
const movesOf = (p, code) => q(p, (code) => JSON.parse(sessionStorage.getItem('bg2-room-' + code)).moves, code);
// ゲームの cpu() と同じ考え方の手を、その人の画面から1つ打つ（打てたら [打った手]）
const autoMove = (p) => q(p, () => {
  const s = window.__s, o = window.__o, G = window.__G;
  if (!s || !o?.canMove || G.result(s)) return false;
  window.__mine = true; // armCpu に数えさせない
  let m; try { m = G.cpu(s, o.me, { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) }); } finally { window.__mine = false; }
  if (m === null || m === undefined) return false;
  o.onMove(m);
  return [m];
});
const seatOf = (p) => q(p, () => window.__o.me);
const secs = (ms) => Math.round(ms / 100) / 10;

/* ---------- 部屋を作った人が離れている間の、友だちの答え ---------- */
async function hostAnswer(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  await begin(ctx);
  ok('前提: 1問目が出る', await all(pages, () => window.__s.phase === 'open' && window.__s.q === 0, null, 20000));
  const t0 = Date.now(), gs = await seatOf(g);
  await sleep(300);
  await leave(host);
  const right = await q(g, async () => (await import(new URL('js/games/oxquiz.js', location.href).href)).answerOf(window.__s));
  await sleep(900);
  await g.click(right ? '.ox-btn.yes' : '.ox-btn.no');
  ok('前提: 友だちの画面では答えたことになる', await waitFor(g, (gs) => window.__s.said[gs] !== null, gs, 3000));
  await shot(g, 'host-answer-away');
  await sleep(t0 + 17000 - Date.now()); // 締め切りは 10秒＋1.5秒
  ok('前提: 締め切りを過ぎても1問目のまま（部屋を作った人が本当に止まっている）', await q(g, () => window.__s.phase === 'open' && window.__s.q === 0));
  const back = await comeBack(host);
  ok('前提: 戻ると締め切られる', await all(pages, () => window.__s.log.length >= 1, null, 12000));
  const waited = secs(Date.now() - back);
  const L = await Promise.all(pages.map((p) => q(p, () => ({ said: window.__s.log[0].said, solved: window.__s.log[0].solved, scores: window.__s.scores.slice(), q: window.__s.q, chips: [...document.querySelectorAll('.pt-ok')].map((e) => e.textContent) }))));
  await shot(host, 'host-answer-host'); await shot(g, 'host-answer-guest');
  ok('1 部屋を作った人の画面で、友だちの答えが残って点になる', L[0].said[gs] === right && L[0].solved[gs] > 0 && L[0].scores[gs] > 0, L);
  ok('2 友だちの画面でも同じ点', JSON.stringify([L[0].said, L[0].solved, L[0].scores]) === JSON.stringify([L[1].said, L[1].solved, L[1].scores]), L);
  const info = { waited, lost: await q(host, () => window.__hid.lost), L };
  console.log('値 ' + JSON.stringify(info));
  return info;
}

/* ---------- 部屋を作った人が戻った直後の、友だちの番 ---------- */
async function hostTurn(ctx) {
  const { host, guests: [g], ok, sleep, shot, code } = ctx;
  await begin(ctx);
  await armCpu(host);
  await sleep(3000);
  if (await q(host, () => window.__o.canMove)) await autoMove(host);
  ok('前提: 友だちの番になる', await waitFor(g, () => window.__o.canMove, null, 6000));
  await sleep(1500);
  const gs = await seatOf(g), n0 = (await movesOf(host, code)).length;
  const t0 = await leave(host);
  await sleep(20000);
  await shot(g, 'host-turn-wait'); // 友だちの画面: ホストを待っています
  await sleep(t0 + 48000 - Date.now());
  const back = await comeBack(host);
  await sleep(1200);
  await shot(host, 'host-turn-back');
  await sleep(back + 13000 - Date.now());
  const n1 = (await movesOf(host, code)).length, cpu = await cpuOf(host, gs);
  ok('1 48秒離れて戻ってから13秒、友だちの番を CPU が打たない', cpu.length === 0 && n1 === n0, { cpu, n0, n1 });
  ok('2 友だちの番のまま（友だちが打てる）', await q(g, () => window.__o.canMove));
  await autoMove(g);
  ok('3 友だちが打つと、部屋を作った人の画面に入り、番が回る', await waitFor(host, () => window.__o.canMove, null, 6000) && (await movesOf(host, code)).length === n0 + 1, await movesOf(host, code));
  await autoMove(host);
  ok('4 部屋を作った人の次の手も、友だちの画面に届く', await waitFor(g, () => window.__o.canMove, null, 6000) && (await movesOf(g, code)).length === n0 + 2);
  const info = { n0, n1, lost: await q(host, () => window.__hid.lost) };
  console.log('値 ' + JSON.stringify(info));
  return info;
}

/* ---------- 合図が途切れた友だちの番（カード） ---------- */
async function subCard(ctx) {
  const { host, guests: [g], ok, sleep, shot, code, timeLeft, overTime } = ctx;
  await begin(ctx);
  await armCpu(host);
  await sleep(2500);
  const gs = await seatOf(g);
  const t0 = await leave(g);
  while (timeLeft() > 45000 && !(await cpuOf(host, gs)).length) { await autoMove(host); await sleep(300); }
  const first = (await cpuOf(host, gs))[0];
  await sleep(700);
  const after = await movesOf(host, code);
  await shot(host, 'sub-card-cpu');
  ok('1 合図が途切れても、33秒までは代わらない（少し見に行っただけで打たれない）', !first || first.at - t0 > 33000, first && secs(first.at - t0));
  ok('2 そのあと CPU が友だちの番で代わりに打つ', !!first && first.at - t0 < 60000 && after.some((m) => m.p === gs), { at: first && secs(first.at - t0), n: after.length });
  if (!first) { overTime('CPU が代わるまで'); return {}; }
  const back = await comeBack(g);
  // 戻った直後は、つなぎ直していない間の手が届くまで、離れる前の局面のまま（その長さと見え方を書き出す）
  const old = await q(g, (code) => {
    const n = () => JSON.parse(sessionStorage.getItem('bg2-room-' + code)).moves.length, n0 = n();
    const id = setInterval(() => { if (n() !== n0) { window.__syncAt = Date.now(); clearInterval(id); } }, 50);
    return { can: !!window.__o.canMove, n0, tags: [...document.querySelectorAll('#board *')].filter((e) => !e.children.length && /応答なし/.test(e.textContent)).length };
  }, code);
  await shot(g, 'sub-card-back');
  const came = await waitFor(g, () => !!window.__syncAt, null, 15000), syncS = came ? secs(await q(g, () => window.__syncAt) - back) : null;
  ok('3 戻ると、いない間の手が友だちの画面に届く', came && await waitFor(g, () => !window.__o.canMove || window.__s.turn === window.__o.me, null, 3000), { old, syncS });
  // 友だちの番が2回来るまで、友だちは自分の画面から出す。すぐには出さず、CPU が先に打たないかを見る
  const own = [];
  while (timeLeft() > 8000 && own.length < 2) {
    await autoMove(host);
    if (await q(g, () => !!window.__o.canMove)) {
      await sleep(1600);
      const n = (await movesOf(host, code)).filter((m) => m.p === gs).length, m = await autoMove(g);
      if (m) {
        const got = await waitFor(host, ([code, gs, n]) => JSON.parse(sessionStorage.getItem('bg2-room-' + code)).moves.filter((m) => m.p === gs).length === n + 1, [code, gs, n], 5000);
        const last = (await movesOf(host, code)).filter((m) => m.p === gs).at(-1);
        own.push({ m: m[0], last, ok: got && last.t === m[0].t && JSON.stringify(last.cards) === JSON.stringify(m[0].cards) });
      }
    }
    await sleep(300);
    if (await q(host, () => !!window.__G.result(window.__s))) break;
  }
  await sleep(1200);
  await shot(g, 'sub-card-own');
  const late = await cpuOf(host, gs, back + 1500), A = await movesOf(host, code), B = await movesOf(g, code);
  ok('4 本人の番で本人の出した札が、そのまま部屋を作った人の画面に入る', own.length >= 1 && own.every((x) => x.ok), own);
  ok('5 戻ったあとは、本人の番を CPU が打たない', late.length === 0, late);
  ok('6 手の一覧が両方の画面でそろう', JSON.stringify(A) === JSON.stringify(B), { a: A.length, b: B.length });
  const info = { firstS: secs(first.at - t0), old, syncS, own: own.length, cpuTurns: (await cpuOf(host, gs)).length, moves: A.length };
  console.log('値 ' + JSON.stringify(info));
  return info;
}

/* ---------- 合図が途切れた友だちの席（同時に動くゲーム） ---------- */
async function subQuiz(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot, timeLeft, overTime } = ctx;
  await begin(ctx);
  await armCpu(host);
  ok('前提: 1問目が出る', await all(pages, () => window.__s.phase === 'open', null, 20000));
  const gs = await seatOf(g);
  const t0 = await leave(g);
  const press = (p, c) => p.click(c ? '.ox-btn.yes:not([disabled])' : '.ox-btn.no:not([disabled])', { timeout: 1500 }).then(() => true, () => false);
  while (timeLeft() > 60000 && !(await cpuOf(host, gs)).length) await sleep(200);
  const first = (await cpuOf(host, gs))[0];
  ok('1 合図が途切れても、33秒までは代わらない', !first || first.at - t0 > 33000, first && secs(first.at - t0));
  const got = !!first && await waitFor(host, ([gs, m]) => window.__s.said[gs] === m.c || window.__s.log.some((x) => x.said[gs] === m.c), [gs, first.m], 3000);
  await shot(host, 'sub-quiz-cpu');
  ok('2 そのあと CPU が友だちの席で代わりに答える', got && first.at - t0 < 62000, { at: first && secs(first.at - t0), m: first?.m });
  if (!first) { overTime('CPU が代わるまで'); return {}; }
  const back = await comeBack(g), done = [];
  // 戻ったあと: 新しい問題が出たら、CPU なら答え終わっている6.6秒（CPU は1.5〜6秒で答える）まで待ってから、友だちが自分で押す（2問）
  let last = await q(host, () => window.__s.q);
  while (timeLeft() > 6000 && done.length < 2) {
    if (!await waitFor(g, (last) => window.__s.phase === 'open' && window.__s.q > last && !!document.querySelector('.ox-btn:not([disabled])'), last, Math.max(1000, timeLeft() - 6000))) break;
    last = await q(g, () => window.__s.q);
    await sleep(6600);
    const early = await q(host, (gs) => window.__s.said[gs], gs), c = last % 2 === 0, hit = await press(g, c);
    if (!done.length) await shot(g, 'sub-quiz-back');
    await press(host, true);
    const seen = await all(pages, ([gs, q, c]) => window.__s.q === q && window.__s.said[gs] === c, [gs, last, c], 4000);
    done.push({ q: last, early, c, hit, seen });
  }
  const late = await cpuOf(host, gs, back + 1500);
  ok('3 戻ると、本人が押した答えが両方の画面に入る', done.length === 2 && done.every((x) => x.hit && x.seen), done);
  ok('4 戻ったあとは、本人の席で CPU が答えない', late.length === 0, late);
  const info = { firstS: secs(first.at - t0), done };
  console.log('値 ' + JSON.stringify(info));
  return info;
}

/* ---------- まだ届いていません ---------- */
async function notSent(ctx) {
  const { host, guests: [g], ok, sleep, shot, code } = ctx;
  await q(g, () => { const send = WebSocket.prototype.send; WebSocket.prototype.send = function (...a) { window.__ws = this; (window.__wss ??= new Set()).add(this); return send.apply(this, a); }; });
  await begin(ctx);
  await sleep(3000);
  if (await q(host, () => window.__o.canMove)) await autoMove(host);
  ok('前提: 友だちの番になる', await waitFor(g, () => window.__o.canMove, null, 6000));
  ok('前提: 友だちの通信をつかむ', await waitFor(g, () => !!window.__ws, null, 12000));
  const n0 = (await movesOf(host, code)).length;
  const look = () => q(g, () => ({ chip: document.querySelector('.send-chip')?.innerText ?? null, dots: document.getElementById('board').classList.contains('sending'), bar: (() => { const b = document.getElementById('net-banner'); return b && !b.hidden ? b.textContent : null; })() }));
  const before = await look();
  await g.context().setOffline(true);
  await q(g, () => window.__wss.forEach((w) => w.close()));
  ok('前提: 通信が切れた帯が出る', await waitFor(g, () => { const b = document.getElementById('net-banner'); return !!b && !b.hidden; }, null, 12000));
  ok('前提: 切れていても打てる', await autoMove(g));
  const shown = await waitFor(g, () => !!document.querySelector('.send-chip')?.innerText.includes('まだ届いていません'), null, 3000), cut = await look();
  ok('1 切れている間に打つと「まだ届いていません」と点線が出る', shown && cut.dots && !before.chip && !before.dots, { before, cut });
  await g.evaluate(() => document.querySelector('.send-chip')?.scrollIntoView({ block: 'center' }));
  await shot(g, 'not-sent-off');
  await sleep(4000);
  const stay = await look();
  ok('2 つながるまで出たまま、相手にはまだ届いていない', !!stay.chip && stay.dots && (await movesOf(host, code)).length === n0, stay);
  await g.context().setOffline(false);
  const t0 = Date.now();
  ok('3 つながると字と点線が消える', await waitFor(g, () => !document.querySelector('.send-chip') && !document.getElementById('board').classList.contains('sending') && !!document.getElementById('net-banner')?.hidden, null, 20000), await look());
  const ms = Date.now() - t0;
  ok('4 打った手が相手の画面に入り、番が回る', await waitFor(host, () => window.__o.canMove, null, 5000) && (await movesOf(host, code)).length === n0 + 1);
  await shot(g, 'not-sent-on');
  const info = { cut, backS: secs(ms) };
  console.log('値 ' + JSON.stringify(info));
  return info;
}

/* ---------- 15パズルの、締め切り直前の1枚 ---------- */
async function slideGrace(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  await begin(ctx);
  ok('前提: 問題が出る', await all(pages, () => window.__s.phase === 'open', null, 20000));
  await sleep(1500);
  const [hs, gs] = await Promise.all(pages.map(seatOf));
  // 友だちの動かし方: 合っている枚数が最後の1回で初めて増える、いちばん短い並び（途中の枚数は1秒おきに送られるので、最後の1回の分だけが締め切り直前になる）
  const plan = await q(g, async () => {
    const M = await import(new URL('js/games/slide.js', location.href).href), s = window.__s, start = s.qs[s.q].board, c0 = M.countOk(start);
    let line = [[start, '']];
    const been = new Set([start.join()]);
    for (let d = 0; d < 16; d++) {
      const next = [];
      for (const [b, seq] of line) for (const D of 'UDLR') {
        const nb = M.moveBlank(b, s.size, D);
        if (!nb || been.has(nb.join())) continue;
        been.add(nb.join());
        if (M.countOk(nb) > c0 && !M.isSolved(nb)) return { seq: seq + D, c0, c1: M.countOk(nb) };
        next.push([nb, seq + D]);
      }
      line = next;
    }
    return null;
  });
  ok('前提: 枚数の変わる動かし方が見つかる', !!plan, plan);
  await q(host, async () => {
    const M = await import(new URL('js/games/slide.js', location.href).href), s = window.__s;
    window.__o.onMove({ t: 'done', q: s.q, seq: M.solvePath(s.qs[s.q].board, s.size), ms: 1500 });
  });
  ok('前提: 部屋を作った人がそろえた', await all(pages, (hs) => window.__s.solved[hs] !== null, hs, 5000));
  await sleep(1000);
  const KEY = { D: 'ArrowUp', U: 'ArrowDown', R: 'ArrowLeft', L: 'ArrowRight' };
  for (const D of plan.seq.slice(0, -1)) { await g.keyboard.press(KEY[D]); await sleep(150); }
  // だれかが解いたあとの帯（20秒）が0になる 0.6秒前まで待って、最後の1枚を動かす
  const left = () => q(g, async () => { const P = await import(new URL('js/games/party.js', location.href).href), s = window.__s, k = `slide:${s.seed}:${s.q}:after`; return P.seen(k) ? 20000 - P.since(k) : null; });
  const l0 = await left();
  ok('前提: 友だちの画面に短い帯が出ている', l0 > 5000, l0);
  await sleep(l0 - 700);
  const l1 = await left();
  await g.keyboard.press(KEY[plan.seq.at(-1)]);
  const l2 = await left();
  await shot(g, 'slide-grace-last');
  ok('前提: 帯が0になる前の1秒の間に動かした', l1 <= 1000 && l2 > 0, { l1, l2 });
  ok('前提: まだ締め切られていない', await q(g, () => window.__s.phase === 'open'));
  ok('前提: 締め切られる', await all(pages, () => window.__s.log.length >= 1, null, 8000));
  const L = await Promise.all(pages.map((p) => q(p, () => ({ pts: window.__s.log[0].pts, scores: window.__s.scores.slice(), parts: window.__s.parts, chips: [...document.querySelectorAll('.pt-extra, .pt-ok, .pt-ng')].map((e) => e.textContent) }))));
  await shot(host, 'slide-grace-host'); await shot(g, 'slide-grace-guest');
  ok('1 部屋を作った人の画面で、友だちの部分点が動かしたあとの枚数になる', L[0].pts[gs] === plan.c1 && plan.c1 !== plan.c0, { plan, L });
  ok('2 友だちの画面でも同じ点', JSON.stringify([L[0].pts, L[0].scores]) === JSON.stringify([L[1].pts, L[1].scores]), L);
  const info = { plan, leftAtPress: [Math.round(l1), Math.round(l2)], L };
  console.log('値 ' + JSON.stringify(info));
  return info;
}

/* ---------- 弾幕回避を読み込み直した直後 ---------- */
async function dmReload(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  for (const p of pages) {
    await p.route('**/js/games/danmaku.js*', async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: `${await res.text()}\nglobalThis.__dm = () => ({ ui, tracker, bulletsOf, posOf, hitAt, goKey, since, H });\n` }); });
    // 自機を、いつも盤の上の弾に重ねておく（sessionStorage の sit を立てたあと。読み込み直した画面では、最初の描き替えから）。残機の減った時刻と、重なっていたこまの数を書き留める
    await p.addInitScript(() => {
      const R = window.__sit = { from: null, hits: [], on: 0, n: 0, safe: null };
      let seed = null, T = null, was = null;
      const f = () => {
        requestAnimationFrame(f);
        const D = globalThis.__dm?.(), ui = D?.ui;
        if (!ui || !sessionStorage.getItem('sit')) return;
        const { s } = ui.cur;
        if (s.phase !== 'play') return;
        if (seed !== s.seed) { seed = s.seed; T = D.tracker(D.bulletsOf(s)); }
        const t = D.since(D.goKey(s)) / 1000, L = T(t).filter((b) => { const [x, y] = D.posOf(b, t); return x > 0.05 && x < 0.95 && y > 0.05 && y < D.H - 0.05; });
        if (R.from === null) { R.from = t; R.safe = ui.safeUntil; was = ui.hits; }
        if (ui.hits !== was) { R.hits.push(t); was = ui.hits; }
        const b = L.reduce((a, x) => { const d = (z) => Math.hypot(D.posOf(z, t)[0] - ui.x, D.posOf(z, t)[1] - ui.y); return !a || d(x) < d(a) ? x : a; }, null);
        if (b) [ui.x, ui.y] = D.posOf(b, t);
        if (!R.hits.length) { R.n += 1; if (D.hitAt(L, t, ui.x, ui.y)) R.on += 1; }
      };
      requestAnimationFrame(f);
    });
    await p.reload();
    await p.waitForSelector('#screen-play:not([hidden])', { timeout: 20000 });
    await sleep(1000);
  }
  await host.waitForSelector('#dock button:has-text("始める")', { timeout: 20000 });
  await begin(ctx);
  ok('前提: 弾が出る', await all(pages, () => window.__s.phase === 'play', null, 20000));
  const out = {};
  for (const [name, p] of [['友だち', g], ['部屋を作った人', host]]) {
    await sleep(name === '友だち' ? 7000 : 500);
    const h0 = await q(p, () => globalThis.__dm().ui.hits);
    await q(p, () => sessionStorage.setItem('sit', '1'));
    await p.reload();
    ok(`前提: ${name}が、遊んでいる途中の盤に戻る`, await waitFor(p, () => window.__sit?.from !== null && window.__sit?.from !== undefined, null, 20000));
    const t0 = Date.now();
    await sleep(700);
    await shot(p, `dm-reload-${name === '友だち' ? 'guest' : 'host'}`); // 弾が重なっている（当たらない）ところ
    await waitFor(p, () => !document.getElementById('board').innerText.includes('応答なし'), null, 12000);
    const quiet = secs(Date.now() - t0); // 読み込み直したあと、相手の名前の札に「応答なし」が付いている長さ（書き出すだけ）
    await waitFor(p, () => window.__sit.hits.length > 0, null, 9000);
    const R = await q(p, () => ({ ...window.__sit, phase: globalThis.__dm().ui.cur.s.phase }));
    const first = R.hits.length ? R.hits[0] - R.from : null;
    ok(`1 ${name}: 弾が重なっていても、戻ってから2秒は当たらない`, first === null ? R.on > 60 : first >= 1.9, { h0, first, R });
    ok(`2 ${name}: 重なったままだと、2秒を過ぎると当たる`, first !== null && first < 3.6 && R.on > R.n * 0.5, { h0, first, R });
    await q(p, () => sessionStorage.removeItem('sit'));
    out[name] = { from: R.from && +R.from.toFixed(2), first: first && +first.toFixed(2), on: `${R.on}/${R.n}`, h0, quiet };
  }
  console.log('値 ' + JSON.stringify(out));
  return out;
}
