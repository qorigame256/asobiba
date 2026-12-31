// 2026-12-26 の見直しの直しのうち、main.js の共通の部品の確認（node tools/probes/review1226-f2-logic.mjs。30秒ほど）。
//   決着の判子（待つ間に決着が消えた・替わった）・自分の記録（ホストの知らせの前に離れたときも）・待った・遅れて届く連勝の煙・締め切り（戻ってから3秒）・
//   待合室での読み込み直し・待合室から盤へ戻るときの時計・よそ見の印・
//   3〜4人の将棋の「さっきの手」・一筆書きの紙・帯広告の頼み直し。
//   本物の main.js を仮の画面（tenken1224-i-dom.mjs）で動かし、ゲストの画面にはホストの知らせを手で作って届ける。1行ずつ OK / NG を出し、NG があれば終了コード 1
import fs from 'node:fs';
import { clock, clearTimers, fire, stat, tick, boot, openRoom, net, rootDoc, $, $$ } from './tenken1224-i-dom.mjs';

let x0 = 7;
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
globalThis.Option = function (t, v) { const e = document.createElement('option'); e.textContent = t; e.value = v ?? t; return e; };
let bad = 0;
const T0 = process.hrtime.bigint();
const ok = (name, v, more = '') => { console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : '  ' + JSON.stringify(more)}${process.env.TM ? '  ' + Number((process.hrtime.bigint() - T0) / 1000000n) : ''}`); if (!v) bad++; };
const D = await boot();
let S = await openRoom(D, 'gomoku', { cpus: 1 });
const me = S.myId, seed0 = 77;
const rulesOf = (g, over = {}) => ({ ...Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def])), ...over });

// 決まりだけの遊び。手 { p, w } の w があれば、その席の勝ちで終わる。HOLD = 盤が判子を待たせる ms
let HOLD = 0;
const Z = D.GAMES.zz = {
  id: 'zz', name: '試し', icon: '🧪', desc: '', ready: true, multi: true, realtime: true, minPlayers: 2, maxPlayers: 4, settings: [],
  init: (n) => ({ n, list: [], points: Array(n).fill(0) }), turn: () => null, canAct: (s) => !Z.result(s), cpu: () => null,
  result: (s) => { const m = s.list.find((x) => Number.isInteger(x.w)); return m ? { winners: [m.w] } : null; },
  apply: (s, m) => (Z.result(s) ? null : { ...s, list: [...s.list, m], points: s.points.map((v, p) => v + (p === m.p ? m.k ?? 1 : 0)) }),
  scenes: (steps, n) => Array.from({ length: n }, (_, p) => `${steps.filter((x) => x.move.p === p).length}手`),
  render(root, s, o) { root.innerHTML = ''; const d = document.createElement('div'); d.className = 'zz-b'; d.textContent = JSON.stringify(s.points); if (HOLD && o.fresh && Z.result(s)) d.dataset.endHold = String(HOLD); root.append(d); },
};

// 画面に足された判子を、時刻と一緒に書き留める
let stamps = [], t0 = 0;
const append0 = document.body.append;
document.body.append = function (...a) { append0.apply(this, a); for (const x of a) { const e = x?.querySelector?.('.end-stamp'); if (e) stamps.push([clock.t - t0, e.textContent]); if (x?.classList?.contains('confetti')) stamps.push([clock.t - t0, '紙']); } };
const texts = () => stamps.filter((x) => x[1] !== '紙').map((x) => x[1]).join();
const papers = () => stamps.filter((x) => x[1] === '紙').length;
const hidden = () => $('#status > .status-main')?.style.visibility === 'hidden';

let round = 100;
const H = 'h1'; // ゲストのときの、部屋を作った人
const say = (msg) => { const c = net.clients.at(-1); c.emit('message', c.topic, JSON.stringify({ from: H, ...msg })); };
// 対局の途中の画面を作る。order の me が自分
async function table(id, { guest = true, order = [me, H], moves = [], rules = {}, streak = null, over = {} } = {}) {
  clearTimers();
  $$('.fx-clip, .confetti').forEach((x) => x.remove());
  const members = guest ? [H, ...order.filter((x) => x !== H && !/^cpu/.test(x))] : [me, ...order.filter((x) => x !== me && !/^cpu/.test(x))];
  if (!members.includes(me)) members.push(me);
  Object.assign(S, { isHost: !guest, members, names: Object.fromEntries(members.map((x) => [x, x === me ? 'ぼく' : 'あ' + x])), order, pick: order.slice(), gameId: id, rules: { [id]: rulesOf(D.GAMES[id], rules) }, moves: moves.slice(), round: ++round, seed: seed0,
    shownKey: null, shownLen: 0, lobbyView: false, streak, tally: null, again: null, againSeen: {}, conn: 'ready', undo: 0, history: null, seen: Object.fromEntries(members.map((x) => [x, Date.now()])), clock: null, stay: false, away: [], bench: [], colors: null,
    refKey: null, refAt: null, cpuKeys: {}, hostLeft: false, review: null, endFx: null, openAt: null, endRes: null, enterAt: Date.now() - 1e6, backAt: 0, full: false, clkAsk: false, ...over });
  D.render();
  await tick(200, 50);
  stamps = []; t0 = clock.t;
}
const list = (moves, over = {}) => say({ type: 'move', gameId: S.gameId, round: S.round, moves, u: S.undo ?? 0, ...over });
const state = (over = {}) => say({ type: 'state', gameId: S.gameId, round: S.round, first: 0, seed: S.seed, order: S.order, cpus: 0, moves: S.moves, members: S.members, names: S.names, rules: S.rules, prev: null, pick: S.order, u: S.undo ?? 0, streak: null, tally: null, beg: [], stay: false, history: [], away: [], ...over });
const M = (p, w, k) => ({ t: 'x', p, ...(w === undefined ? {} : { w }), ...(k ? { k } : {}) });
const base = [M(0), M(1), M(0), M(1)];
const MINE = 0, HOST = 1; // 席

/* ---------- 待合室から盤へ戻る: つながる前に押しても、ホストの時計をもらってから盤を描く ---------- */
const press = (re) => { const b = $$('button').find((x) => re.test(x.textContent.trim())); fire(b, 'click'); };
{
  const { since } = await import(new URL('../../app/js/games/party.js', import.meta.url).href);
  const next = { t: 'next', p: -1 };
  let drawn = null; // 盤に出ている問題
  D.GAMES.zc = {
    ...Z, id: 'zc', init: (n) => ({ n, q: 0 }), result: () => null, canAct: () => true, apply: (s) => ({ ...s, q: s.q + 1 }),
    render(root, s) { root.innerHTML = '<div></div>'; const k = `zc:${S.round}:${s.q}`; since(k); drawn = { q: s.q, at: drawn?.at ?? clock.t, ms: () => since(k) }; },
  };
  // 待合室を見ている画面。通信は切れていて ready ms 後につながる。ホストの今の問題は6秒前に始まり、turn ms 後に次へ替わる。opened = 読み込み直したすぐあと
  const back = async ({ opened, known = false, ready = 1200, turn = Infinity }) => {
    await table('zc', { order: [H, me], moves: known ? [next] : [], over: { lobbyView: true } });
    drawn = null;
    const c = net.clients.at(-1), T = clock.t, at = { 1: T - 6000, 2: T + turn }, q = () => (clock.t >= at[2] ? 2 : 1), cks = [];
    S.clkAsk = opened;
    c.emit('offline');
    let n = net.sent.length;
    const host = async (until) => {
      while (clock.t - T < until) {
        await tick(300, 100);
        for (; n < net.sent.length; n++) {
          if (net.sent[n].type !== 'hello') continue;
          cks.push(net.sent[n].ck === true);
          if (net.sent[n].ck) say({ type: 'clocks', to: me, t: [[`zc:${S.round}:${q()}`, clock.t - at[q()]]] });
          state({ moves: Array(q()).fill(next) });
        }
      }
    };
    await host(600);
    press(/対局の画面に戻る/);
    const t1 = clock.t;
    await host(ready); c.emit('connect'); await host(ready + 1200);
    return { cks, wait: drawn && drawn.at - t1, gap: drawn && clock.t - at[drawn.q] - drawn.ms(), q: drawn?.q };
  };
  for (const [name, o] of [['読み込み直したすぐあと（問題が替わっていた）', { opened: true }], ['読み込み直したすぐあと（同じ問題のまま）', { opened: true, known: true }], ['通信が切れている間', { opened: false, known: true }]]) {
    const r = await back(o);
    ok(`待合室から戻る: ${name}に押しても、ホストの時計で盤を描く`, r.q === 1 && r.wait >= 600 && Math.abs(r.gap) <= 60 && !S.lobbyView, r);
  }
  let r = await back({ opened: true, ready: 6600, turn: 5600 });
  ok('待合室から戻る: 長くつながらなければ4.5秒で戻り、つながったら次の問題の時計をもらう', Math.abs(r.wait - 4500) <= 100 && r.cks.join() === 'true' && r.q === 2 && Math.abs(r.gap) <= 60, r);
  r = await back({ opened: false, known: true, ready: 6600 });
  ok('待合室から戻る: 通信だけ切れていた人は、盤へ戻ったあとで時計をもらわない', Math.abs(r.wait - 4500) <= 100 && r.cks.join() === 'false', r);

  await back({ opened: true, known: true }); // 押してから1.8秒たっている
  S.lobbyView = true; D.render(); drawn = null; await tick(2000, 100);
  const n = net.sent.length;
  press(/対局の画面に戻る/); await tick(1200, 50); // ホストの返事が遅い。前に押したときの4.5秒はここで過ぎる
  const early = !!drawn, asked = net.sent.slice(n).some((m) => m.type === 'hello' && m.ck);
  say({ type: 'clocks', to: me, t: [] }); await tick(50);
  ok('待合室から戻る: 前に押したときの時間切れで、返事の前に盤を描かない', asked && !early && !!drawn, [asked, early, !!drawn]);

  await table('zc', { order: [H, me], over: { lobbyView: true } });
  S.clkAsk = true; net.clients.at(-1).emit('offline'); press(/対局の画面に戻る/); await tick(500, 100);
  state({ round: ++round, moves: [] }); await tick(100); // 時計より先に、次の対局の知らせが届いた
  const onBoard = !S.lobbyView;
  S.lobbyView = true; D.render(); await tick(5000, 100);
  ok('待合室から戻る: 待つ間に次の対局が始まったら、あとで待合室へ行っても引き戻さない', onBoard && S.lobbyView, [onBoard, S.lobbyView]);
}

/* ---------- 自分の記録: 決着を見て、ホストの知らせが届く前に離れても残す ---------- */
{
  const rec = () => JSON.parse(localStorage.getItem('bg-records') ?? '{}');
  const got = (a, b = rec()) => [(b.played ?? 0) - (a.played ?? 0), (b.hwins ?? 0) - (a.hwins ?? 0)].join(); // 遊んだ数, 人がいた対局の勝ち
  const counted = () => ({ streak: { key: 'x', counted: `zz:${S.round}`, wins: {} } });
  const fresh = async () => { await table('zz', { moves: base }); const a = rec(); D.pushMove(M(0, MINE)); await tick(300, 50); return a; };
  const nextRound = () => state({ round: ++round, moves: [], streak: { key: 'x', counted: 'zz:0', wins: {} } });
  HOLD = 0;
  let a = await fresh();
  press(/^🏠 待合室へ$/); await tick(300, 50);
  const mid = [S.lobbyView, got(a)];
  state(counted()); await tick(100);
  ok('記録: 決着のすぐあとに待合室へ移っても残す', mid.join() === 'true,0,0' && got(a) === '1,1', [mid, got(a)]);
  a = await fresh();
  press(/^🏠 待合室へ$/); await tick(100); state({ moves: [...base, M(1, HOST)], ...counted() }); await tick(100);
  ok('記録: 待合室へ移ったあとで替わった決着は、ホストの数えたほうで残す', got(a) === '1,0', got(a));
  a = await fresh();
  press(/^🏠 待合室へ$/); await tick(100); nextRound(); await tick(100);
  ok('記録: 待合室にいる間に次の対局が始まっても残す', got(a) === '1,1' && !S.lobbyView, got(a));
  a = await fresh(); nextRound(); await tick(100);
  ok('記録: 知らせが届かないまま次の対局が始まっても残す', got(a) === '1,1', got(a));
  await table('zz', { moves: base, over: { lobbyView: true } });
  a = rec(); list([...base, M(0, MINE)]); await tick(100); state(counted()); await tick(100); fire(rootDoc, 'pagehide'); nextRound(); await tick(100);
  ok('記録: 待合室にいて決着を見ていない人は、今までどおり数えない', got(a) === '0,0', got(a));
  a = await fresh(); fire(rootDoc, 'pagehide');
  const shut = got(a);
  state(counted()); await tick(100);
  ok('記録: 決着のすぐあとに画面を閉じても残す。知らせが届いても2回数えない', shut === '1,1' && got(a) === '1,1', [shut, got(a)]);
  a = await fresh(); document.visibilityState = 'hidden'; fire(rootDoc, 'visibilitychange'); document.visibilityState = 'visible'; fire(rootDoc, 'visibilitychange');
  ok('記録: 決着のすぐあとに裏へ回っても残す', got(a) === '1,1', got(a));
  for (const [name, msg] of [['部屋を出ても', { type: 'replaced', to: me }], ['退出させられても', { type: 'kick', to: me, ban: false }]]) {
    a = await fresh(); say(msg); await tick(100);
    ok(`記録: 決着のすぐあとに${name}残す`, D.S === null && got(a) === '1,1', [D.S === null, got(a)]);
    $$('.invite-pop').forEach((x) => x.replaceWith());
    S = await openRoom(D, 'gomoku', { cpus: 1 }); S.myId = me; // 続きのために、部屋を作り直す
  }
}

/* ---------- 決着の判子: 待つ間に手の一覧がホストに合わせ直される（ゲストの画面） ---------- */
for (const hold of [0, 1500]) {
  const wait = hold ? '（判子を待つ間）' : '（判子を待たない盤）';
  HOLD = hold;
  const first = hold ? '' : '負け'; // 待たない盤では、始めの決着の判子はもう出ている
  const join = (...a) => a.filter(Boolean).join();
  await table('zz', { moves: base });
  list([...base, M(1, HOST)]); await tick(200, 20);
  const shown = !!$('.end-stamp');
  list([...base, M(0, undefined, 2)]); await tick(20, 20);
  const left = !!$('.end-stamp:not(.out)') && !$('.fx-clip.out'); // 消えた決着の判子は、残さない
  await tick(200, 20);
  list([...base, M(0, undefined, 2), M(1), M(0, MINE)]); await tick(3600, 100);
  ok(`判子: 決着が消えて、別の決着になる${wait}`, texts() === join(first, '勝ち！') && papers() === 1, stamps);
  if (!hold) ok('判子: 消えた決着の判子は、すぐ片付ける', shown && !left, [shown, left]);

  await table('zz', { moves: base });
  list([...base, M(1, HOST)]); await tick(200, 20);
  list([...base, M(0, undefined, 2)]); await tick(200, 20);
  const at = clock.t - t0;
  list([...base, M(0, undefined, 2), M(1, HOST)]); await tick(20, 20);
  const veiled = hidden();
  await tick(3600, 100);
  ok(`判子: 決着が消えて、同じ決着になる${wait}`, texts() === join(first, '負け') && stamps.at(-1)[0] >= at + hold && stamps.at(-1)[0] <= at + hold + 60 && veiled === hold > 0 && !hidden(), [stamps, at, veiled]);

  await table('zz', { moves: base });
  list([...base, M(1, HOST)]); await tick(200, 20);
  list([...base, M(0, MINE)]); await tick(3600, 100);
  ok(`判子: 決着がそのまま別の決着に替わる${wait}`, texts() === join(first, '勝ち！') && (!hold || (stamps[0][0] >= hold && stamps[0][0] <= hold + 60)) && papers() === 1, stamps);
  ok(`判子: 替わった決着の盤と名場面が出る${wait}`, $('.zz-b')?.textContent === '[3,2]' && $$('.scene .sc-txt').map((x) => x.textContent).join() === '3手,2手', [$('.zz-b')?.textContent, $$('.scene .sc-txt').map((x) => x.textContent)]);

  await table('zz', { moves: base });
  list([...base, M(1)]); await tick(200, 20);
  list([...base, M(1, HOST, 2)]); await tick(3600, 100); // 手の数は同じ（ゲストの手がホストの決着の手に替わった）
  ok(`判子: 手の数が増えずに決着しても出る${wait}`, texts() === '負け', stamps);

  await table('zz', { moves: base });
  list([...base, M(0, MINE)]); await tick(200, 20);
  list([...base, M(1), M(0, MINE)]); await tick(3600, 100); // ホストが間に1手足した
  ok(`判子: 決着はそのままで手が足されただけなら、2回出さない${wait}`, texts() === '勝ち！' && papers() === 1, stamps);
}
{
  HOLD = 1500;
  await table('zz', { moves: base });
  list([...base, M(1, HOST)]); await tick(200, 20);
  list([...base, M(0, undefined, 2)]); await tick(200, 20);
  list([...base, M(0, MINE)]); const veiled = hidden(); await tick(3600, 100);
  ok('判子: 消えた決着の待ちを、次の決着に持ち越さない', texts() === '勝ち！' && stamps[0][0] <= 420 && !veiled, [stamps, veiled]);
}
{ // ふつうの決着・決着のあとの描き直し・もう一回
  HOLD = 0;
  await table('zz', { moves: base });
  list([...base, M(1, HOST)]); await tick(300, 20); state(); await tick(100); D.render(); S.names = { ...S.names, [H]: '改名' }; D.render(); await tick(5000, 50);
  ok('判子: ふつうの決着では1回だけ', texts() === '負け', stamps);
  await table('zz', { order: [H, 'h2'], moves: base }); // 観戦
  list([...base, M(1, 1)]); await tick(300, 20); S.names = { ...S.names, h2: '改名' }; D.render(); await tick(3000, 50);
  ok('判子: 観戦で、勝った人の名前が替わっても2回出さない', stamps.filter((x) => x[1] !== '紙').length === 1, stamps);
  await table('zz', { order: [H, 'h2'], moves: base });
  list([...base, M(1, 1)]); await tick(300, 20); S.order = [H, me]; D.render(); await tick(3000, 50); // 席を空けた人の代わりに入った
  ok('判子: 観戦の人が、決着のあとで席に入っても2回出さない', stamps.filter((x) => x[1] !== '紙').length === 1, stamps);
  await table('zz', { moves: base });
  list([...base, M(1, HOST)]); await tick(300, 20);
  state({ round: ++round, moves: [M(0, MINE)] }); await tick(3000, 50); // 通信が切れている間に、次の対局が始まって終わった
  ok('判子: 見ていない対局の決着は、前の対局の判子のあとでも出さない', texts() === '負け' && S.round === round, [stamps, S.round, round]);
  HOLD = 1500;
  await table('zz', { moves: base });
  list([...base, M(1, HOST)]); await tick(200, 20); S.lobbyView = true; D.render(); await tick(3000, 50); S.lobbyView = false; D.render(); await tick(3000, 50);
  ok('判子: 待つ間に待合室へ移ったら出さない', texts() === '', stamps);
  await table('zz', { moves: base });
  S.lobbyView = true; D.render(); list([...base, M(1, HOST)]); await tick(300, 20); S.lobbyView = false; D.render(); await tick(3000, 50);
  ok('判子: 待合室を見ている間に決着していたら、戻っても出さない', texts() === '', stamps);
  await table('zz', { moves: [...base, M(1, HOST)] }); D.render(); await tick(3000, 50);
  ok('判子: 決着した対局を開き直しても出さない', texts() === '', stamps);
}
{ // 決め手のスローの途中で、盤の遊びの決着が消える（持ち時間のおまかせと行き違い）→ もう一度決着
  await table('tictactoe', { moves: [0, 3, 1, 4], rules: { cpu: 'weak' } });
  list([0, 3, 1, 4, 2]); await tick(100, 20);
  list([0, 3, 1, 4, 8]); await tick(300, 20);
  list([0, 3, 1, 4, 8, 5]); await tick(5000, 50);
  ok('判子: 盤の遊びでも、消えた「勝ち！」は出さない', texts() === '負け', stamps);
}

/* ---------- 自分の記録: 消えた・替わった決着を残さない ---------- */
{
  const rec = () => JSON.parse(localStorage.getItem('bg-records') ?? '{}');
  HOLD = 0;
  await table('zz', { moves: base });
  const a = rec();
  list([...base, M(1, HOST)]); await tick(100, 20);
  const early = rec().played ?? 0;
  list([...base, M(0, MINE)]); await tick(100, 20);
  state({ streak: { key: 'x', counted: `zz:${S.round}`, wins: {} } }); await tick(100, 20);
  const b = rec();
  ok('記録: ゲストの画面では、ホストが数えた決着だけを残す', early === (a.played ?? 0) && b.played === (a.played ?? 0) + 1 && b.hwins === (a.hwins ?? 0) + 1, [a.played, early, b.played, a.hwins, b.hwins]);
  await table('zz', { moves: base });
  S.hostLeft = true; list([...base, M(0, MINE)]); S.hostLeft = true; D.render(); await tick(100, 20);
  ok('記録: 部屋を作った人がいなければ、待たずに残す', rec().played === b.played + 1, [b.played, rec().played]);
}
/* ---------- 待った: 行き違いに決着したら戻さない（連勝・成績に数えてあるため） ---------- */
{
  await table('tictactoe', { guest: false, order: ['g1', 'cpu1'], moves: [0, 3, 1, 4], rules: { cpu: 'weak' } });
  D.pushMove(2); await tick(50);
  const n = S.moves.length, games = S.tally?.games;
  say({ type: 'undo', act: 'ask', from: 'g1', gameId: 'tictactoe', round: S.round, u: 0, len: 2 }); await tick(50);
  ok('待った: 決着したあとに届いた頼みでは戻さない', games === 1 && S.moves.length === n && !(S.undo > 0), [games, n, S.moves.length, S.undo]);
}
/* ---------- 連勝が止まった煙: ゲストには、判子を待つ間に連勝の数が遅れて届く ---------- */
{
  const key = `tictactoe:${[H, me].sort().join(',')}`;
  await table('tictactoe', { order: [me, H], moves: [3, 0, 4, 1, 8], streak: { key, counted: 'tictactoe:0', wins: { [me]: 3, [H]: 0 } }, rules: { cpu: 'weak' } });
  await tick(1000, 50);
  const t1 = clock.t;
  list([3, 0, 4, 1, 8, 2]); await tick(300, 20);
  state({ streak: { key, counted: `tictactoe:${S.round}`, wins: { [me]: 0, [H]: 1 } }, tally: { games: 1, wins: {} } }); await tick(20, 20);
  const smoke = $('.turn-smoke'), at = clock.t - t1;
  const delay = parseFloat(smoke?.style.animationDelay ?? 'NaN');
  ok('連勝の煙: ゲストの画面でも、帯が見えるようになってから出る', !!smoke && $('#status > .turn-band').style.visibility === 'hidden' && Math.abs(at + delay - 1250) <= 60, [!!smoke, at, delay]);
}

/* ---------- 締め切り: 戻ってから3秒は、だれかが解いて鍵が替わっても締め切らない ---------- */
{
  const LIMIT = 16500;
  let start = 0;
  const R = D.GAMES.zr = {
    ...Z, id: 'zr', settings: [],
    init: (n) => ({ n, got: Array(n).fill(null), shut: false }), result: () => null, canAct: (s, p) => !s.shut && s.got[p] === null,
    apply: (s, m) => (s.shut ? null : m.t === 'close' ? { ...s, shut: true } : s.got[m.p] !== null ? null : { ...s, got: s.got.map((v, p) => (p === m.p ? m.ms : v)) }),
    referee: (s) => { if (s.shut) return null; const left = Math.max(0, start + LIMIT - clock.t); return s.got.some((v) => v !== null) ? { key: 'solved0', ms: Math.min(5500, left), move: { t: 'close' } } : { key: 'open0', ms: LIMIT, move: { t: 'close' } }; },
    render: (root) => { root.innerHTML = '<div></div>'; },
  };
  const ans = (p) => ({ t: 'ans', p, ms: 6000 });
  // 部屋を作った人が3秒に（own なら）解き、4秒に離れ、20秒に戻る。友だちの答えは戻ったあとに届く。本物の友だちは、作った人のあいさつにまずあいさつを返し（askState）、そのあと手の一覧を送る
  // （2026-12-31 から、あいさつの返事がまだの人がいる間は3秒を過ぎても待つ。backLeft）。mute = 返事をしない人（通信が切れている）
  const scene = async ({ own, how, second, mute }) => {
    start = clock.t;
    await table('zr', { guest: false, order: [me, 'g1', 'g2'] });
    await tick(3000 - (clock.t - start), 500);
    if (own) D.pushMove(ans(0));
    await tick(1000, 500);
    const mine = S.moves.slice();
    clock.t = start + 20000; // 止まっていた間、予約は動かない
    if (how === 'reload') { clearTimers(); Object.assign(S, { refKey: null, enterAt: Date.now() }); D.render(); }
    const back = clock.t;
    await tick(800, 200);
    for (const from of ['g1', 'g2']) if (from !== mute) say({ type: 'hello', from, isHost: false, name: 'あ' + from });
    await tick(100, 100);
    say({ type: 'move', from: 'g1', gameId: 'zr', round: S.round, moves: [...mine, ans(1)], u: 0 }); await tick(300, 100);
    if (second) say({ type: 'move', from: 'g2', gameId: 'zr', round: S.round, moves: [...mine, ans(2)], u: 0 });
    let shut = null;
    for (let i = 0; i < 100 && shut === null; i++) { await tick(100, 100); if (D.replay(S).shut) shut = clock.t - back; }
    return [D.replay(S).got.map((v) => v !== null), shut];
  };
  for (const [how, name] of [['freeze', '裏から戻った'], ['reload', '読み込み直した']]) {
    let r = await scene({ own: true, how });
    ok(`締め切り: ${name}とき、もう解いてある問題でも友だちの答えを待つ`, r[0].join() === 'true,true,false' && r[1] >= 3000 && r[1] <= 3300, r);
    r = await scene({ own: false, how, second: true });
    ok(`締め切り: ${name}あと、1人目の答えで鍵が替わっても2人目を待つ`, r[0].join() === 'false,true,true' && r[1] >= 3000 && r[1] <= 3300, r);
  }
  const r = await scene({ own: true, how: 'freeze', mute: 'g2' });
  ok('締め切り: 返事の無い人がいても、戻って6秒で締め切る', r[0].join() === 'true,true,false' && r[1] >= 6000 && r[1] <= 6300, r);
  start = clock.t;
  await table('zr', { guest: false, order: [me, 'g1', 'g2'] });
  await tick(2000, 500); D.pushMove(ans(0)); const t1 = clock.t;
  let shut = null;
  for (let i = 0; i < 100 && shut === null; i++) { await tick(100, 100); if (D.replay(S).shut) shut = clock.t - t1; }
  ok('締め切り: 離れていなければ、今までどおり', Math.abs(shut - 5500) <= 100, shut);
}

/* ---------- 読み込み直しても残るもの ---------- */
{
  const saved = () => JSON.parse(sessionStorage.getItem('bg2-room-' + S.code));
  HOLD = 0;
  await table('zz', { moves: base });
  S.lobbyView = true; D.render(); fire(rootDoc, 'pagehide');
  const a = saved().lobbyView;
  S.lobbyView = false; D.render(); fire(rootDoc, 'pagehide');
  ok('待合室で読み込み直す: 待合室を見ていたことを覚える', a === true && !saved().lobbyView, [a, saved().lobbyView]);

  Z.lookCpu = true; Z.record = { keys: [], gc: [], fmt: String, label: 'x', of: (s, p) => s.points[p] };
  await table('zz', { guest: false, order: [me, 'g1', 'g2'], moves: base });
  const look = (hid, from = 'g1') => say({ type: 'look', from, hid });
  look(true); await tick(5200, 100); look(false); await tick(100);
  fire(rootDoc, 'pagehide');
  const kept = saved().lookTook;
  S.lookTook = JSON.parse(JSON.stringify(kept ?? null)); // 読み込み直した画面は、覚えから作る
  D.pushMove(M(0, 0)); await tick(100);
  const best = Object.values(S.tally?.best ?? {}).flat().map((x) => x.id);
  ok('よそ見の印: 部屋を作った人が読み込み直しても、CPU が代わった人の記録を入れない', kept?.g1 === S.round && best.includes(me) && best.includes('g2') && !best.includes('g1'), [kept, best]);
  delete Z.lookCpu; delete Z.record;
}

/* ---------- 「さっきの手」: 3〜4人の将棋 ---------- */
for (const players of [3, 4]) {
  const g = D.GAMES.shogi, rules = rulesOf(g, { players: String(players), cpu: 'weak' });
  const def = g.settings.find((x) => x.key === 'players')?.choices?.map(([v]) => v).find((v) => String(v) === String(players));
  rules.players = def;
  const order = [me, 'cpu1', 'cpu2', 'cpu3'].slice(0, players);
  let st = g.init({ rules, seed: seed0 }); const mv = [], out = [];
  while (mv.length < players * 6 + (players - 1)) { const nx = g.apply(st, g.cpu(st, g.turn(st), rules)); if (!nx || g.result(nx)) break; mv.push(null); st = nx; }
  st = g.init({ rules, seed: seed0 }); mv.length = 0;
  for (let i = 0; i < 40 && out.length < 3; i++) {
    const m = g.cpu(st, g.turn(st), rules), nx = g.apply(st, m);
    if (!nx || g.result(nx)) break;
    const was = st.board, now = nx.board; st = nx; mv.push(m);
    if (i < players || i % 5 < 3) continue; // いろいろな人の番で、ときどき見る
    await table('shogi', { guest: false, order, moves: mv, rules }); clearTimers(); S.cpuKeys = {};
    const b = $$('button').find((x) => /さっきの手/.test(x.textContent)); fire(b, 'click'); await tick(560, 20);
    out.push([$$('.sg3-was').length, was.filter((v, k) => v !== now[k]).length, $$('.sg3-cell.was').length]);
  }
  ok(`さっきの手: ${players}人の将棋で、変わったマスだけに縁が付く`, out.length === 3 && out.every(([a, b, c]) => a === b && b > 0 && c === 0), out);
}
{
  const css = fs.readFileSync(new URL('../../app/css/style.css', import.meta.url), 'utf8');
  ok('一筆書きの紙: 使われない幅の決まりを残さない', !/\.ft-draw\s*\{/.test(css));
}

/* ---------- 帯広告（ads.js）: 読み込みに失敗したら、間をあけて自分で頼み直す ---------- */
{
  const src = fs.readFileSync(new URL('../../app/js/ads.js', import.meta.url), 'utf8').replace(/^import .*$/m, 'const IS_APP = true;').replace(/^export /gm, '');
  const page = async () => {
    clearTimers();
    const on = {}, st = { asked: 0, shown: false }, say = (ev, d) => (on[ev] ?? []).forEach((f) => f(d));
    st.fail = () => { st.shown = false; say('bannerAdSizeChanged', { height: 0 }); say('bannerAdFailedToLoad', {}); };
    st.load = () => { st.shown = true; say('bannerAdSizeChanged', { height: 61 }); };
    const none = async () => {};
    const admob = { addListener: async (ev, f) => { (on[ev] ??= []).push(f); }, requestConsentInfo: async () => ({ canRequestAds: true }), trackingAuthorizationStatus: async () => ({ status: 'denied' }), initialize: none, setApplicationMuted: none, prepareInterstitial: none, removeBanner: none,
      showBanner: async () => { st.asked += 1; }, hideBanner: async () => { st.shown = false; }, resumeBanner: async () => { throw new Error('no'); } };
    const win = { addEventListener() {}, Capacitor: { isPluginAvailable: (x) => x === 'AdMob', registerPlugin: () => admob } };
    const doc = { documentElement: { clientWidth: 390, style: { setProperty() {} } } };
    const ads = new Function('window', 'document', `${src}; return { initAds, setBanner };`)(win, doc);
    ads.setBanner(true); await ads.initAds({ muted: false }); await tick(100);
    return { st, ads };
  };
  const { st, ads } = await page();
  st.fail(); await tick(8000, 500); ads.setBanner(false); await tick(4000, 500); ads.setBanner(true); await tick(1000, 500);
  const soon = st.asked;
  await tick(20000, 500); st.load(); await tick(100);
  ok('帯広告: 失敗のあと30秒以内にホームへ戻っても、間をあけて頼み直す', soon === 1 && st.asked === 2 && st.shown, [soon, st.asked, st.shown]);
  const b = await page();
  for (let i = 0; i < 4; i++) { b.st.fail(); await tick(31000, 500); }
  const home = b.st.asked;
  b.st.fail(); b.ads.setBanner(false); await tick(90000, 1000);
  ok('帯広告: 失敗が続いても30秒に1回だけ・対局の間は頼まない', home === 5 && b.st.asked === 5, [home, b.st.asked]);
}

const errs = [...new Set(stat.errs.map((e) => e.message + ' @ ' + (e.stack?.split('\n')[1] ?? '').slice(-90)))];
ok('途中で例外が出ない', !errs.length, errs.slice(0, 4));

console.log(bad ? `review1226-f2-logic NG ${bad}件` : 'review1226-f2-logic OK');
process.exit(bad ? 1 : 0);
