// 2026-12-31 の見直しの直しのうち、小窓の重なりと、決着の見せる順の確認（node tools/probes/review1231-pops-logic.mjs。15秒ほど・画面なし）。
//   小窓: 次の対局が始まったら閉じる（作った人も友だちも）・抽選の小窓は表彰の下に出す・作った人が出たら抽選をやめる
//   決着: 王手将棋の一声の間は王冠・名場面も待たせる・スローを押して飛ばしたとき・形勢の帯・下に留めた段（もう一回）は判子と一緒・20秒は判子から
//   広告（2027-01-01）: アプリ版で「もう一回」を押して全画面の広告を見ている人がいる間は、20秒を止める。見終わったら数え直し、途切れた人・上限を過ぎた人は待たない
//   20秒のずれ（2027-01-01）: 「動きを減らす」端末と最後に打った人は判子までが短い。どの画面も、部屋でいちばん遅い人の判子から数える
//   本物の main.js を仮の画面（tenken1224-i-dom.mjs）で動かし、ゲストの画面にはホストの知らせを手で作って届ける。1行ずつ OK / NG を出し、NG があれば終了コード 1。
//   重なりと見え方・指で押したときは、本物のブラウザで見る（review1231-pops.mjs）
import { clock, clearTimers, fire, stat, tick, advance, flush, boot, openRoom, net, mq, El, $, $$ } from './tenken1224-i-dom.mjs';

let x0 = 11;
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
globalThis.Option = function (t, v) { const e = document.createElement('option'); e.textContent = t; e.value = v ?? t; return e; };
let bad = 0;
const ok = (name, v, more = '') => { console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : '  ' + JSON.stringify(more)}`); if (!v) bad++; };
// 帯の王冠・炎・煙の動きが始まってからの時間（仮の画面には動きが無いので、描いた時刻から数える）
const FX = '.turn-crown, .turn-flame, .turn-smoke';
El.prototype.getAnimations = function () { return this._born === undefined ? [] : [{ currentTime: clock.t - this._born }]; };
const born = () => { for (const e of $$(FX)) e._born ??= clock.t; for (const e of $$('#status > .scenes, .again-drain')) e._made ??= clock.t; };
const beat = async (ms) => { advance(ms); for (let i = 0; i < 9; i++) await null; born(); };
const go = async (ms, step = 20) => { for (let t = 0; t < ms; t += step) await beat(Math.min(step, ms - t)); await flush(); }; // 本物の時計を待つ flush は終わりに1回だけ（刻みごとに待つと、1分より長くかかる）

// 生存確認（5秒おき）の中身を取っておく。table() が予約を全部消すので、要る確かめでは自分で呼ぶ
let heartbeat = null;
const every0 = globalThis.setInterval;
globalThis.setInterval = (f, ms, ...a) => { if (/type: 'ping'/.test(f)) heartbeat = f; return every0(f, ms, ...a); };
const D = await boot();
globalThis.setInterval = every0;
const S = await openRoom(D, 'gomoku', { cpus: 1 });
$('#game-list').replaceChildren(); // ホームの札（150枚ほど）を片付ける。残すと、仮の画面の探し物が10倍ほど遅い
const me = S.myId, H = 'h1', W = 'w1'; // H = 部屋を作った人（自分がゲストのとき）、W = もう1人
const rulesOf = (g, over = {}) => ({ ...Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def])), ...over });

// 決まりだけの遊び。手の w の席の勝ちで終わる。HOLD = 盤が判子を待たせる ms
let HOLD = 0;
const Z = D.GAMES.zz = {
  id: 'zz', name: '試し', icon: '🧪', desc: '', ready: true, multi: true, realtime: true, minPlayers: 2, maxPlayers: 4, settings: [{ key: 'level', label: '難しさ', def: 'a', choices: [['a', '甲'], ['b', '乙']] }],
  init: (n) => ({ n, list: [] }), turn: () => null, canAct: (s) => !Z.result(s), cpu: () => null,
  result: (s) => { const m = s.list.find((x) => Number.isInteger(x.w)); return m ? { winners: [m.w] } : null; },
  apply: (s, m) => (Z.result(s) ? null : { ...s, list: [...s.list, m] }),
  render(root, s, o) { root.innerHTML = ''; const d = document.createElement('div'); if (HOLD && o.fresh && Z.result(s)) d.dataset.endHold = String(HOLD); root.append(d); },
};
const M = (p, w) => ({ t: 'x', p, ...(w === undefined ? {} : { w }) });

let stamps = [], t0 = 0, round = 100;
const append0 = document.body.append;
document.body.append = function (...a) { append0.apply(this, a); for (const x of a) { const e = x?.querySelector?.('.end-stamp'); if (e) stamps.push([clock.t - t0, e.textContent]); } };
const say = (msg) => { const c = net.clients.at(-1); c.emit('message', c.topic, JSON.stringify({ from: H, ...msg })); };
const TALLY = { games: 1, wins: { [me]: 1 }, played: { [me]: 1, [H]: 1 } };
// 対局の途中の画面を作る。order の me が自分（いなければ観戦）
async function table(id, { guest = true, order = [me, H], moves = [], rules = {}, streak = null, over = {} } = {}) {
  clearTimers();
  $$('.fx-clip, .confetti, .invite-pop').forEach((x) => x.remove());
  const members = [...new Set([guest ? H : me, ...order.filter((x) => !/^cpu/.test(x)), me])];
  Object.assign(S, { isHost: !guest, members, names: Object.fromEntries(members.map((x) => [x, x === me ? 'ぼく' : 'あ' + x])), order, pick: order.slice(), gameId: id, rules: { [id]: rulesOf(D.GAMES[id], rules) }, moves: [], round: ++round, seed: 77,
    shownKey: null, shownLen: 0, lobbyView: false, streak, tally: null, again: null, againSeen: {}, againKey: null, conn: 'ready', undo: 0, history: null, seen: Object.fromEntries(members.map((x) => [x, Date.now()])), clock: null, stay: false, away: [], bench: [], colors: null, draw: null, drawHide: null,
    refKey: null, refAt: null, cpuKeys: {}, hostLeft: false, review: null, hostReview: null, endFx: null, openAt: null, endRes: null, enterAt: Date.now() - 1e6, backAt: 0, behindAt: 0, full: false, clkAsk: false, ready: null, votes: {}, ...over });
  D.render(); // 手の無い所から見ていたことにする（途中から来た人の早送りを出さない）
  S.moves = moves.slice(); D.render();
  await go(200);
  stamps = []; t0 = clock.t;
}
const list = (moves) => say({ type: 'move', gameId: S.gameId, round: S.round, moves, u: S.undo ?? 0 });
const state = (over = {}) => say({ type: 'state', gameId: S.gameId, round: S.round, first: 0, seed: S.seed, order: S.order, cpus: 0, moves: S.moves, members: S.members, names: S.names, rules: S.rules, prev: null, pick: S.order, u: S.undo ?? 0, streak: null, tally: TALLY, beg: [], stay: false, history: [], away: [], again: S.again, draw: null, ...over });
const press = (re, root = '') => { const b = $$(`${root} button`.trim()).find((x) => re.test(x.textContent.trim())); if (!b) throw new Error(`ボタンが無い: ${re}`); fire(b, 'click'); };
const tap = () => fire(document.body, 'pointerdown');
const pops = () => $$('body > .invite-pop').filter((x) => !x.classList.contains('closing')).map((x) => x.className.replace('invite-pop', '').replace('steady', '').trim());
const seen = (e) => !!e && e.style.visibility !== 'hidden';
const main = () => $('#status > .status-main');
const dock = () => (!$('#dock').hidden && $('#dock').children.length ? (seen($('#dock')) ? '見える' : '隠れている') : '無い');
// fn の値が変わるたびに、t0 からの時刻と一緒に書き留めながら ms 進める
async function watch(ms, fn, step = 20) { const out = []; for (let t = 0; t <= ms; t += step) { const v = fn(); if (!out.length || out.at(-1)[1] !== v) out.push([clock.t - t0, v]); await beat(step); } await flush(); return out; }
const near = (a, b, d = 60) => Number.isFinite(a) && Math.abs(a - b) <= d;

/* ---------- 次の対局が始まったら、盤を隠す小窓を閉じる（待合室を挟まない「もう一回」でも） ---------- */
{
  HOLD = 0;
  const end = [M(0), M(1, 0)];
  await table('zz', { moves: end, over: { tally: TALLY } });
  say({ type: 'award', end: true }); await go(300);
  const a = pops().join();
  state({ round: ++round, moves: [] }); await go(300);
  ok('小窓: もう一回で始まったら、友だちのお開きの小窓を閉じる', a === 'award-pop end-pop' && !pops().length, [a, pops()]);

  await table('zz', { moves: [M(0)], over: { lobbyView: true } });
  press(/投票/); await go(200);
  const b = pops().join();
  state({ members: [...S.members, W], names: { ...S.names, [W]: 'あとから' } }); await go(300);
  ok('小窓: 同じ対局の間に人が入った知らせでは、投票の小窓を閉じない', b === 'picker-pop' && pops().join() === 'picker-pop', [b, pops()]);

  await table('zz', { order: [H, W], moves: end, over: { tally: TALLY } });
  say({ type: 'award', end: true }); await go(300);
  state({ round: ++round, moves: [] }); await go(300);
  ok('小窓: 次の対局の席にいない観戦の人の小窓は、今までどおり残す', pops().join() === 'award-pop end-pop', pops());

  await table('zz', { moves: end, over: { tally: TALLY } });
  fire($('#btn-leave'), 'click'); await go(200);
  const c = pops().join();
  state({ round: ++round, moves: [] }); await go(300);
  ok('小窓: 友だちのふつうの「部屋を出ますか？」は閉じない', c === 'leave-pop' && pops().join() === 'leave-pop', [c, pops()]);

  await table('zz', { guest: false, moves: end, over: { tally: TALLY } });
  fire($('#btn-leave'), 'click'); await go(200);
  const d = pops().join();
  D.newRound('zz'); await go(300);
  ok('小窓: もう一回で始まったら、作った人のお開き付きの「部屋を出ますか？」を閉じる（部屋には残る）', d === 'leave-pop party' && !pops().length && D.S === S && !!S.order, [d, pops()]);
}

/* ---------- 遊びの抽選の小窓 ---------- */
{
  const opts = ['shogi', 'reversi', 'gomoku', 'dots', 'nim'];
  const draw = (votes = {}) => ({ n: 5000 + round, by: H, re: false, opts, votes });
  const lobby = async (d) => { await table('zz', { over: { order: null, tally: TALLY } }); S.order = null; state({ order: null, pick: null, moves: [], draw: d }); await go(200); };
  await lobby(draw());
  const a = pops().join();
  say({ type: 'award', end: true }); await go(300);
  state({ order: null, pick: null, moves: [], draw: draw({ [H]: 'nim' }) }); await go(300); // 作った人が1票入れた
  const b = pops().join(' < ');
  ok('抽選: お開き・表彰が出ている間は、抽選の小窓をその下に出す', a === 'draw-pop' && b === 'draw-pop < award-pop end-pop', [a, b]);
  fire($('.end-pop'), 'keydown', { key: 'Escape' }); await go(300);
  ok('抽選: 表彰を閉じると、抽選の続きが見える', pops().join() === 'draw-pop', pops());

  await lobby(draw());
  say({ type: 'award', end: true }); await go(300);
  state({ order: null, pick: null, moves: [], draw: draw({ [H]: 'nim' }) }); await go(300);
  say({ type: 'bye' }); await go(300);
  const e = pops().join(' < ');
  fire($('.end-pop'), 'keydown', { key: 'Escape' }); await go(300);
  ok('抽選: お開きのあと部屋を作った人が出たら、抽選だけが消える（お開きは残り、閉じると知らせが出る）', e === 'award-pop end-pop' && pops().join() === 'leave-pop host-left-pop' && !$('.draw-box'), [e, pops(), !!$('.draw-box')]);

  await lobby(draw({ [me]: 'nim' }));
  const c = pops().join();
  say({ type: 'bye' }); await go(300);
  const d = pops().join(' < ');
  S.names = { ...S.names, [me]: 'ぼく2' }; D.render(); await go(300);
  ok('抽選: 部屋を作った人が出たら、抽選をやめて知らせだけを出す', c === 'draw-pop' && d === 'leave-pop host-left-pop' && pops().join(' < ') === d && !S.draw && !$('.draw-box'), [c, d, pops(), !!S.draw]);
}

/* ---------- 王手将棋: 判子の前の一声（「王手！」の1秒）の間は、王冠・名場面・形勢の帯も待たせる ---------- */
const OUTE = [{ f: 54, t: 45, pr: false }, { f: 24, t: 33, pr: false }, { f: 62, t: 53, pr: false }, { f: 16, t: 56, pr: true }]; // 2番手の角が王手
const SG = { rules: { oute: 'on', players: 2 } };
const crownAt = () => { const c = $('.turn-crown'); return c ? c._born - t0 + parseFloat(c.style.animationDelay) : null; };
const sceneAt = () => { const b = $('.scenes'), v = (k) => parseFloat(b.style.getPropertyValue(k)) || 0; return b && $('.scene') ? (b._made ??= clock.t) - t0 + 900 + v('--hold') - v('--past') : null; }; // 名場面の1行目が出始める時刻（style.css の .scene と同じ式。箱ができた時刻は go が書き留める）
const tally = (over = {}) => state({ streak: { key: 'x', counted: `${S.gameId}:${S.round}`, wins: {} }, ...over }); // 作った人が成績を数えて送る知らせ
{
  await table('shogi', { ...SG, order: [me, H], moves: OUTE.slice(0, 3) });
  await go(3600, 200); // 3秒より長く考えた手が、名場面に出る（main.js の thinkScenes）
  t0 = clock.t; list(OUTE); await go(20);
  const scenes = [];
  const r = await watch(3000, () => { scenes.push($('.scenes')?.style.getPropertyValue('--hold')); return seen(main()); });
  const text = r.find((x) => x[1])?.[0];
  ok('王手将棋: 結果の文と判子は一声のあと', near(text, 2250) && near(stamps[0]?.[0], 2250), [r, stamps]);
  ok('王手将棋: 王冠も判子のころに落ち始める', near(crownAt(), 2250), crownAt());
  ok('王手将棋: 名場面も判子のあとに出す', $$('.scene').length === 1 && scenes.every((x) => x === '2250ms'), [$$('.scene').length, [...new Set(scenes)]]);
}
for (const [who, order] of [['友だち', [me, H]], ['観戦の人', [H, W]]]) {
  await table('shogi', { ...SG, order, moves: OUTE.slice(0, 3) });
  await go(3600, 200); t0 = clock.t; // 名場面が出るように、長く考える
  list(OUTE); await go(400);
  tally(); await go(200); // 描き直し
  tap(); const at = clock.t - t0, sc = sceneAt();
  const r = await watch(3000, () => [seen(main()) && '文', seen($('#status > .judge-bar')) && '帯', dock() === '見える' && '段'].filter(Boolean).join());
  const first = (k) => r.find((x) => x[1].includes(k))?.[0];
  ok(`王手将棋: ${who}の画面で、成績の知らせのあとにスローを飛ばしても、一声の間は文が読めない`, near(first('文'), at + 1000) && near(stamps[0]?.[0], at + 1000), [at, r, stamps]);
  ok(`王手将棋: ${who}の画面で、飛ばしたときの王冠は判子のころに落ち始める`, near(crownAt(), at + 1000), [at, crownAt()]);
  ok(`王手将棋: ${who}の画面で、飛ばしたときの名場面は判子の0.9秒あとから`, near(sc, at + 1900), [at, sc]);
}

/* ---------- 決め手のスロー ---------- */
const C4 = [0, 1, 0, 1, 0, 1, 0]; // 1番手が縦に4つ
const win4 = async (order, wait = 20) => { await table('connect4', { order, moves: C4.slice(0, 6), rules: { players: 2, cpu: 'weak' } }); list(C4); await go(wait); };
{
  await win4([H, W]);
  const r = await watch(3000, () => { const b = $('#status > .judge-bar'); return b ? `${seen(b) ? '見える' : '隠れている'}:${/勝ちそう/.test(b.textContent)}` : '無い'; });
  ok('形勢の帯: 観戦の画面でも、判子より先に「勝ちそう」と読めない', r[0][1] === '隠れている:true' && r.length === 2 && r[1][1] === '見える:true' && near(r[1][0], 1250), r);
  await win4([H, W], 400);
  tap(); await go(40);
  ok('形勢の帯: スローを飛ばしたら、結果の文と一緒にすぐ出る', seen($('#status > .judge-bar')) && seen(main()), [seen($('#status > .judge-bar')), seen(main())]);

  await win4([me, H], 600); // 部屋を作った人の画面と同じ（成績の知らせで描き直されない）
  tap(); const at = clock.t - t0;
  await go(40);
  ok('スロー: 押して飛ばしたとき、王冠が押した時から落ちる（いきなり乗っていない）', near(crownAt(), at, 20), [at, crownAt()]);
  ok('スロー: 押して飛ばしたら、結果の文も段もすぐ出る', seen(main()) && dock() === '見える' && near(stamps[0]?.[0], at), [dock(), stamps]);

  // 名場面（3秒より長く考えた手）は、判子の0.9秒あとから出る。飛ばさなければ 1.25＋0.9秒
  await table('connect4', { order: [me, H], moves: C4.slice(0, 6), rules: { players: 2, cpu: 'weak' } });
  await go(3600, 200); t0 = clock.t; list(C4); await go(600);
  const slow = sceneAt();
  tap(); const skip = clock.t - t0; await go(40);
  const cut = sceneAt();
  tally(); await go(200); // 成績の知らせで描き直しても
  ok('スロー: 押して飛ばしたら、名場面も判子の0.9秒あとから出る', near(slow, 2150) && near(cut, skip + 900) && near(sceneAt(), skip + 900), [slow, skip, cut, sceneAt()]);
}

/* ---------- 下に留めた段（もう一回）は判子と一緒に出し、20秒も判子から数える ---------- */
const again = () => $('.again-drain')?.style.getPropertyValue('--again-at');
const drainAt = () => { const d = $('.again-drain'); return d ? (d._made ??= clock.t) - t0 - parseFloat(d.style.getPropertyValue('--again-at')) : null; }; // 帯が減り始める時刻。動きは帯を作ったときから数える（あとから --again-at だけを替えると、過ぎた分だけ早まる）
const rest = () => Number(/残り (\d+)秒/.exec($('.again-left')?.textContent ?? '')?.[1] ?? NaN);
const WIN = [M(0), M(1, 0)];
{
  for (const [name, hold, start] of [['判子を待たせる遊び', 3000, async (order) => { HOLD = 3000; await table('zz', { order, moves: [M(0)] }); list(WIN); await go(20); }], ['決め手のスロー', 1250, win4]]) {
    await start([me, H]);
    tally(); // 成績の知らせで描き直しても、隠したまま
    const drain = again();
    const r = await watch(hold + 600, dock);
    ok(`段: ${name}では、判子と一緒に出る`, r.length === 2 && r[0][1] === '隠れている' && r[1][1] === '見える' && near(r[1][0], hold) && near(stamps[0]?.[0], hold), [r, stamps]);
    ok(`段: ${name}の残り時間の帯は、判子のときに満タン`, near(parseFloat(drain), -hold, 80), drain);
  }
  HOLD = 0;
  await table('zz', { moves: [M(0)] }); list(WIN); await go(20);
  ok('段: 待たせない遊びでは、今までどおりすぐ出る', dock() === '見える', dock());

  HOLD = 3000;
  await table('zz', { order: [H, W], moves: [M(0)] }); list(WIN); await go(20);
  const secs = await watch(6200, rest);
  ok('段: 観戦の人の「残り ◯秒」は 20 から始まり、判子から減る', secs[0][1] === 20 && secs.find((x) => x[1] === 19)?.[0] >= 3900 && secs.at(-1)[1] === 17, secs);
}
// 部屋を作った人の画面: 判子から20秒で待合室へ
{
  HOLD = 3000;
  await table('zz', { guest: false, moves: [M(0)] });
  D.pushMove(M(1, 0)); await go(20);
  await go(21500, 200); D.render(); // 決着からは20秒たったあとの描き直し（だれかが入った など）
  await go(1100, 200);
  const before = !!S.order;
  await go(800);
  ok('20秒: 部屋を作った人の端末は、判子から20秒で待合室へ戻す', before && !S.order, [before, !!S.order]);
  // ルールを変えたら、もう一度判子から数える（判子の前に変えたとき）
  await table('zz', { guest: false, moves: [M(0)] });
  D.pushMove(M(1, 0)); await go(1000);
  fire($$('.again-rules .rule-opt').find((x) => !x.classList.contains('on')), 'click'); await go(40);
  const r = await watch(2600, dock);
  ok('段: 判子の前にルールを変えても、判子と一緒に出る', r[0][1] === '隠れている' && r.at(-1)[1] === '見える' && near(r.at(-1)[0], 3000) && near(parseFloat(again()), 0, 2100), [r, again()]);
}
// 判子までの長さは端末ごとに違う: 「動きを減らす」端末は待たず、ビリヤードなどでは最後に打った人だけ短い。どの画面も、部屋でいちばん遅い人の判子から20秒を数える
{
  const told = () => net.sent.filter((m) => m.type === 'hold');
  const lobbyAt = async () => { await tick(18000, 500); while (S.order && clock.t - t0 < 40000) await beat(50); return S.order ? null : clock.t - t0; }; // 待合室へ戻った時刻（決着から）
  const host = async (reduce, hold, msgs, wait = 200) => { // 作った人の画面で決着し、友だちから知らせ msgs が届く
    mq.reduce = reduce; HOLD = hold;
    await table('zz', { guest: false, moves: [M(0)] });
    net.sent.length = 0;
    D.pushMove(M(1, 0)); await go(wait);
    for (const m of msgs) say({ gameId: S.gameId, round: S.round, ...m });
    await go(20);
  };
  HOLD = 3000; await table('zz', { moves: [M(0)] }); net.sent.length = 0; list(WIN); await go(200); tally(); await go(200);
  const mine = told(), hold = { type: 'hold', ms: mine[0]?.ms };
  ok('20秒のずれ: ふつうの端末は、判子を待つ長さを1回だけ部屋へ知らせる', mine.length === 1 && hold.ms === 3000 && mine[0].gameId === 'zz' && mine[0].round === S.round, mine);
  await host(true, 0, [hold]);
  const at = await lobbyAt();
  ok('20秒のずれ: 作った人だけ「動きを減らす」でも、友だちの判子から20秒で待合室へ戻す', at !== null && near(at, 23050, 150), at);
  await host(true, 0, []);
  const own = told().length, alone = await lobbyAt();
  ok('20秒のずれ: 全員が「動きを減らす」なら、何も送らず、今までどおり決着から20秒', own === 0 && near(alone, 20050, 150), [own, alone]);
  await host(false, 1000, [{ type: 'hold', ms: 5000 }, { type: 'hold', ms: 2000 }]);
  const drain = drainAt(), late = await lobbyAt();
  ok('20秒のずれ: 作った人の判子の方が早いとき（ビリヤードで最後に打った など）も、いちばん遅い人の判子から20秒', near(late, 25050, 150), late);
  ok('20秒のずれ: 作った人の残り時間の帯も、その判子から減り始める', near(drain, 5000, 100), drain);
  await host(false, 3000, [{ type: 'hold', ms: 1000 }]);
  const mineLong = await lobbyAt();
  ok('20秒のずれ: 自分の判子の方が遅ければ、自分の判子から', near(mineLong, 23050, 150), mineLong);
  const out = [];
  for (const m of [{ type: 'hold', ms: 5000, round: 1 }, { type: 'hold', ms: 5000, gameId: 'nim' }, { type: 'hold', ms: 5000, from: 'x9' }, { type: 'hold', ms: '5000' }, { type: 'hold', ms: 1.5e4 + 0.5 }, { type: 'hold' }]) { await host(true, 0, [m]); out.push(await lobbyAt()); }
  ok('20秒のずれ: 別の対局・部屋にいない人・形の違う知らせでは延ばさない', out.every((v) => near(v, 20050, 150)), out);
  await host(true, 0, [{ type: 'hold', ms: 900000 }]);
  const big = await lobbyAt();
  ok('20秒のずれ: 大きすぎる知らせでも、延ばすのは12秒まで', big !== null && near(big, 32050, 150), big);
  // 判子の前にルールを変えたときも、いちばん遅い判子から
  await host(true, 0, [{ type: 'hold', ms: 5000 }]);
  await go(800);
  fire($$('.again-rules .rule-opt').find((x) => !x.classList.contains('on')), 'click'); await go(20);
  const ruled = await lobbyAt();
  ok('20秒のずれ: 判子の前にルールを変えても、いちばん遅い判子から20秒', near(ruled, 25050, 150), ruled);
  // 友だちの画面: 「動きを減らす」なら「残り ◯秒」の字。作った人の判子まで 20 のまま
  mq.reduce = true; HOLD = 0;
  await table('zz', { moves: [M(0)] }); list(WIN); await go(200);
  say({ type: 'hold', gameId: S.gameId, round: S.round, ms: 5000 }); await go(20);
  const secs = await watch(8000, rest, 100);
  ok('20秒のずれ: 「動きを減らす」友だちの「残り ◯秒」も、作った人の判子から減る', secs[0][1] === 20 && near(secs.find((x) => x[1] === 19)?.[0], 6250, 300) && secs.at(-1)[1] === 17, secs);
  mq.reduce = false;
  // 届いても描き直さない（途切れていた人からのときだけ、「応答なし」を消すために描き直す）
  await table('zz', { moves: [M(0)] }); list(WIN); await go(200);
  const kept = () => { const b = $('.again-ok'); say({ type: 'hold', gameId: S.gameId, round: S.round, ms: 100 }); return !!b && b === $('.again-ok'); };
  const calm = kept();
  S.seen[H] = clock.t - 60000;
  ok('20秒のずれ: 知らせが届いても描き直さない（途切れていた人からのときだけ描き直す）', calm && !kept(), calm);
}
// アプリ版で「もう一回」を押したあとの広告（ads.js）を見ている間は、20秒を止める。広告が出るのはアプリ版だけなので、ここでは友だちの知らせ（type: 'ad'）を届けて、数える側と画面を見る（広告を出す側は app-ad-again.mjs）
{
  HOLD = 0; mq.reduce = false;
  const live = async (ms) => { const end = clock.t + ms; while (clock.t < end && S.order) { say({ type: 'ping' }); await tick(Math.min(4000, end - clock.t), 200); } }; // 友だちの合図が続いている間
  const lobbyAt = async (from, max) => { while (S.order && clock.t - from < max) { say({ type: 'ping' }); await tick(1000, 50); } return S.order ? null : clock.t - from; };
  const host = async () => { await table('zz', { guest: false, moves: [M(0)] }); D.pushMove(M(1, 0)); await go(200); net.sent.length = 0; };
  const ad = (over = {}) => say({ type: 'ad', round: S.round, ...over });
  const yes = (v = 0) => say({ type: 'again', ok: true, round: S.round, v });
  const told = () => net.sent.filter((m) => m.type === 'state').at(-1)?.again;

  await host(); await live(5000); ad(); await go(20);
  const sent = told()?.ads, bar = again();
  await live(60000);
  const stay = !!S.order;
  ok('広告: 友だちが見ている間は、20秒を過ぎても待合室へ戻さない', stay, stay);
  ok('広告: 部屋のみんなへ知らせ、残り時間の帯も出さない', sent?.join() === H && bar === undefined, [sent, bar]);
  yes(); await go(20);
  const from = clock.t, full = again(), left = told();
  const after = await lobbyAt(from, 30000);
  ok('広告: 見終わって OK が届いたら、そこから20秒を数え直す', near(parseFloat(full), 0, 80) && near(after, 20050, 1000) && left.ids.join() === H && !left.ads, [full, after, left]);

  await host(); await live(5000); ad(); await go(20); yes(); await go(20);
  const n = S.round; press(/もう一回/, '#dock'); await go(100);
  ok('広告: 見終わったあと全員の OK がそろえば、次の対局が始まる', S.round > n && !!S.order && !S.moves.length, [n, S.round, !!S.order, S.moves.length]);

  await host(); ad(); const t1 = clock.t; await go(20);
  const limit = await lobbyAt(t1, 200000);
  ok('広告: 閉じた知らせが来ないまま120秒たったら、待つのをやめて20秒を数え直す', near(limit, 140050, 1500), limit);

  await host(); say({ type: 'ping' }); ad(); const t2 = clock.t; // このあと何も届かない（アプリを閉じた）
  while (S.order && clock.t - t2 < 200000) { heartbeat(); await tick(5000, 50); }
  const lost = S.order ? null : clock.t - t2;
  ok('広告: 途中でアプリを閉じた人（合図が途切れた人）は、途切れたと分かったら待たない', lost > 55000 && lost < 75000, lost);

  const out = [];
  for (const m of [{ round: 1 }, { from: 'x9' }]) { await host(); ad(m); await go(20); out.push(told()?.ads ?? null); }
  await host(); yes(); await go(20); ad(); await go(20); out.push(told()?.ads ?? null); // OK のあとに遅れて届いた
  ok('広告: 前の対局・部屋にいない人・もう OK した人の知らせでは止めない', out.every((x) => x === null), out);

  await host(); ad(); await go(20);
  fire($$('.again-rules .rule-opt').find((x) => !x.classList.contains('on')), 'click'); await go(20);
  const kept = [S.again.v, S.again.ads?.join()];
  yes(0); await go(20);
  ok('広告: 見ている間にルールが変わったら、押したときの版の OK は数えず、20秒を数え直す', kept.join() === '1,' + H && !S.again.ids.length && !S.again.ads && near(parseFloat(again()), 0, 80), [kept, S.again, again()]);

  await host(); ad(); await go(20);
  say({ type: 'hello', name: 'あh1', ag: [S.round, 0] }); await go(20); // OK の知らせより先に、戻ったあいさつ（ag）で OK が届いた
  ok('広告: 戻ったあいさつで OK が届いても、見終わったと見る', S.again.ids.join() === H && !S.again.ads && near(parseFloat(again()), 0, 80), [S.again, again()]);

  await host(); say({ type: 'hello', name: 'あh1', ad: S.round }); await go(20);
  const seen1 = [S.again?.ads?.join(), again()];
  ok('広告: 見始めた知らせを逃しても、戻ったあいさつに載っていれば止める', seen1[0] === H && seen1[1] === undefined, seen1);
  await go(5000, 200); say({ type: 'hello', name: 'あh1' }); await go(20);
  ok('広告: 途中で読み込み直した人（あいさつに載っていない人）は、もう見ていないと見て、20秒を数え直す', !S.again.ads && near(parseFloat(again()), 0, 80), [S.again, again()]);

  await host(); ad(); await go(20);
  const memo = JSON.parse(sessionStorage.getItem('bg2-room-' + S.code) ?? '{}').again;
  ok('広告: 部屋の覚えには残さない（読み込み直すと、待つ上限の予約が無くなるため）', !!memo && memo.round === S.round && !('ads' in memo), memo);

  // 友だちの画面: 押してから見終わるまでにルールが変わったら、押したときの版で送り、自分の画面も OK にしない（広告の間の代わりに、押した直後に作った人の知らせを届ける）
  await table('zz', { moves: [M(0)] }); list(WIN); await go(3000); net.sent.length = 0;
  press(/もう一回/, '#dock');
  state({ again: { round: S.round, ids: [], v: 1, rules: { level: 'b' } } }); await go(20);
  const mine = net.sent.filter((m) => m.type === 'again').at(-1);
  ok('広告: 押してから見終わるまでにルールが変わったら、押したときの版で送り、もう一度押せる', mine?.v === 0 && !S.again.ids.length && !!$$('#dock button').find((b) => /もう一回/.test(b.textContent)), [mine, S.again]);

  // 友だちの画面: 自分が見終わって OK を送ったら、作った人の返事を待たずに残り時間が動く
  await table('zz', { moves: [M(0)] }); list(WIN); await go(3000);
  state({ again: { round: S.round, ids: [], v: 0, ads: [S.myId] } }); await go(20);
  const held = again(); press(/もう一回/, '#dock'); await go(20);
  ok('広告: 友だちが見終わって OK を送ったら、返事を待たずに自分の画面でも残り時間が動く', held === undefined && S.again.ids.join() === S.myId && !S.again.ads && near(parseFloat(again()), 0, 80), [held, S.again, again()]);

  // 友だちの画面: 作った人が見ている間は残り時間を出さず、見終わったと届いてから 20 秒
  await table('zz', { moves: [M(0)] }); list(WIN); await go(3000);
  state({ again: { round: S.round, ids: [], v: 0, ads: [H] } }); await go(20);
  const off = again(); await go(9000, 200);
  state({ again: { round: S.round, ids: [H], v: 0 } }); await go(20);
  ok('広告: 友だちの画面でも、見ている間は残り時間を出さず、見終わったら20秒から', off === undefined && near(parseFloat(again()), 0, 80), [off, again()]);
}
// 待つ間に画面が替わっても、見えないままの段が残らない
{
  HOLD = 3000;
  const start = async (o = {}) => { await table('zz', { moves: [M(0)], ...o }); if (o.guest === false) D.pushMove(M(1, 0)); else list(WIN); await go(400); };
  await start();
  press(/^🏠 待合室へ$/); await go(100);
  const away = [S.lobbyView, seen($('#dock'))];
  press(/対局の画面に戻る/); await go(1700);
  const back = dock();
  const r = await watch(1600, dock);
  ok('段: 待つ間に待合室へ行って戻っても、判子のころに出る', away.join() === 'true,true' && back === '隠れている' && r.at(-1)[1] === '見える' && near(r.at(-1)[0], 3000), [away, back, r]);
  await start({ guest: false });
  D.newRound('zz', { lobby: true }); await go(100);
  ok('段: 待つ間にみんなで待合室へ戻ったら、「始める」の段が見える', dock() === '見える' && /始める/.test($('#dock').textContent), [dock(), $('#dock').textContent]);
  await start({ guest: false });
  D.newRound('zz'); await go(100); D.pushMove(M(0)); HOLD = 0; D.pushMove(M(1, 0)); await go(40);
  ok('段: 待つ間に次の対局へ進み、待たせない決着になったら、すぐ見える', dock() === '見える', dock());
  HOLD = 3000;
  await start();
  list([M(0), M(1)]); await go(100); // 手の一覧がホストに合わせ直されて、決着が消えた
  const gone = dock();
  list([M(0), M(1), M(0)]); await go(100); HOLD = 0;
  list([M(0), M(1), M(0), M(1, 1)]); await go(40);
  ok('段: 決着が消えたあと、次の決着で見えないまま残らない', gone === '無い' && dock() === '見える', [gone, dock()]);
}

const errs = [...new Set(stat.errs.map((e) => e.message + ' @ ' + (e.stack?.split('\n')[1] ?? '').slice(-90)))];
ok('途中で例外が出ない', !errs.length, errs.slice(0, 4));

console.log(bad ? `review1231-pops-logic NG ${bad}件` : 'review1231-pops-logic OK');
process.exit(bad ? 1 : 0);
