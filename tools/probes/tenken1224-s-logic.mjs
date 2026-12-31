// 2026-12-24 の網羅点検の直しのうち、読み込み直しと時計・部屋の戻り方の、画面に頼らない部分の確認（node tools/probes/tenken1224-s-logic.mjs。1秒ほど）。
//   締め切り（読み込み直しても続きから・戻ってすぐは締め切らない）・1手ごとの持ち時間・さっきの部屋の覚え・時計を渡す相手・待合室から戻る・裏へ回ったときの覚え・
//   入り直した人の「見る画面」と「隠す」・ふりかえりの途中の「もう一回」・送る時計の数・スロットカーの時計。
//   2026-12-31 の見直しの直しの分: 締め切りの前後に裏から戻る・片方の中継サーバーが割れた日の締め切り・あいさつに載せる「押した印」・もう1つの中継サーバーがあとからつながったときの合わせ直し・
//   手の足し直しと返事を0.2秒に1回へまとめる（中継サーバーの1秒10通を超えないように）。
//   main.js は画面が無いと読めないので、確かめる関数の字だけを切り出し、まわりを代用品にして仮の時計で動かす。本当の部屋での確かめは late-clock.mjs。
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../../app/js/main.js', import.meta.url), 'utf8');
const pick = (re, name) => { const m = re.exec(src); assert.ok(m, `main.js に ${name} が無い`); return m[0]; };
const take = (name) => (new RegExp(`^function ${name}\\(`, 'm').test(src)
  ? `${name} = ${pick(new RegExp(`^function ${name}\\((?:.*\\}|[\\s\\S]*?^\\})$`, 'm'), name)}`
  : pick(new RegExp(`^const ${name} = (?:.*\\{\\n[\\s\\S]*?^\\};$|.*$)`, 'm'), name).replace(/^const /, '')); // 何行かに分かれた関数（=> { で終わる行）は、閉じるかっこまで

// 仮の時計
const T = { t: 1e12, q: [] };
const later = (fn, ms = 0) => { const x = { at: T.t + Math.max(0, ms), fn }; T.q.push(x); return x; };
const stop = (x) => { const i = T.q.indexOf(x); if (i >= 0) T.q.splice(i, 1); };
const go = (ms) => {
  const end = T.t + ms;
  for (;;) {
    const x = T.q.filter((y) => y.at <= end).sort((a, b) => a.at - b.at)[0];
    if (!x) break;
    stop(x);
    T.t = Math.max(T.t, x.at);
    x.fn();
  }
  T.t = end;
};
// 裏で止まっていた: 時計だけ進み、予約は戻ったときにまとめて動く
const freeze = (ms) => { T.t += ms; };
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

// names の関数・定数を main.js から取り出し、over の代用品と一緒に動かす。ほかの名前は何もしない関数になる
function box(names, over = {}) {
  const none = () => undefined;
  const w = { S: null, Date: { now: () => T.t }, setTimeout: later, clearTimeout: stop, ...over };
  const env = new Proxy(w, {
    has: (o, k) => typeof k === 'string',
    get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : k in globalThis ? globalThis[k] : none),
    set: (o, k, v) => { o[k] = v; return true; },
  });
  new Function('env', `with (env) { ${names.map(take).join(';\n')} }`)(env);
  return w;
}

/* ---------- 締め切り ---------- */
// 30.8秒の問題。読み込み直しは、覚え（JSON）から新しい画面を作る
const LIMIT = 30800;
const GAME = {
  multi: true, referee: (s) => (s.moves.some((m) => m.p === -1) ? null : { key: 'open0', ms: LIMIT, move: { t: 'close' } }),
  apply: (s, m) => ({ moves: [...s.moves, m] }), result: () => null,
};
function hostPage(saved) {
  const w = box(['SAVED_FIELDS', 'HOST_CLOCK_MS', 'RELOAD_WAIT_MS', 'LATE_TIMER_MS', 'lendSaved', 'saveRoom', 'scheduleReferee'], {
    GAMES: { iro: GAME }, clocksOut: () => [], roomKey: () => 'k', sessionStorage: store(), replay: (S) => ({ moves: S.moves }),
    pushMove: (m) => { w.S.moves.push(m); w.closedAt = T.t; }, render: () => { if (!w.dead) w.scheduleReferee(GAME, { moves: w.S.moves }, null); },
  });
  w.lendSaved(saved);
  w.S = saved ?? { mode: 'online', code: 'ABCDE', isHost: true, gameId: 'iro', round: 1, order: ['h', 'a'], moves: [] };
  Object.assign(w.S, { refKey: null, enterAt: T.t }); // enterPlay と同じ
  w.render();
  return w;
}
const reload = (w, away) => { w.saveRoom(); const data = JSON.parse(w.sessionStorage.getItem('k')); const old = w.S; w.S = null; go(away); w.S = old; w.dead = true; w.S = null; return hostPage({ ...data, mode: 'online', code: 'ABCDE' }); };
{
  const t0 = T.t;
  let w = hostPage(null);
  go(19000);
  w = reload(w, 2000);
  go(60000);
  assert.equal(w.closedAt - t0, LIMIT, '締め切り: 読み込み直しても元の時刻に締め切る');
}
{
  const t0 = T.t;
  let w = hostPage(null);
  go(29000);
  w = reload(w, 1000);
  go(60000);
  assert.equal(w.closedAt - t0, 33000, '締め切り: 残りが短くても、戻ってから3秒は待つ（離れている間の答えが届くまで）');
}
{
  let w = hostPage(null);
  go(5000);
  w = reload(w, 70000);
  const back = T.t;
  go(90000);
  assert.equal(w.closedAt - back, LIMIT, '締め切り: 60秒より長く離れたら最初から数え直す');
}
{ // 裏で止まっていた画面
  const w = hostPage(null);
  go(1000);
  freeze(36000);
  const back = T.t;
  go(1000);
  assert.equal(w.closedAt, undefined, '締め切り: 裏から戻った瞬間には締め切らない');
  freeze(9000); // 待ち直した予約がまた遅れても、もう待ち直さない
  go(0);
  assert.ok(w.closedAt - back >= 3000 && w.closedAt - back <= 10000, '締め切り: 待ち直すのは1回だけ');
}

/* ---------- 締め切りの前後に裏から戻る（2026-12-31） ---------- */
{
  const names = ['RELOAD_WAIT_MS', 'LATE_TIMER_MS', 'HIDE_LOOK_MS', 'HIDDEN_RECONNECT_MS', 'BACK_MAX_MS', 'MORE_WAIT_MS', 'ANSWER_WAIT_MS', 'longHidden', 'backLeft', 'scheduleReferee'];
  const page = (over) => {
    const w = box(names, {
      GAMES: { iro: GAME }, hiddenAt: null, lookOff: {}, isCpu: () => false, gone: () => false, replay: (S) => ({ moves: S.moves }),
      pushMove: (m) => { w.S.moves.push(m); w.closedAt = T.t; }, render: () => w.scheduleReferee(GAME, { moves: w.S.moves }, null),
      S: { mode: 'online', isHost: true, gameId: 'iro', round: 1, myId: 'h', order: ['h', 'a'], members: ['h', 'a'], moves: [], enterAt: T.t - 60000, refKey: null }, ...over,
    });
    w.render();
    return w;
  };
  // 問題が出て5秒で裏へ回り、at で戻る。戻ってから締め切るまでの長さを返す。answer = 友だちのあいさつの返事が届くまで・more = もう1つの中継サーバーがつながるまで（戻ってから）。
  // stopped: スマホごと止まっていた（遅れた予約は、戻った知らせより先に動く）
  const wait = (at, { answer, more, stopped = false, ...over } = {}) => {
    const w = page(over);
    go(5000);
    w.hiddenAt = T.t;
    if (stopped) { freeze(at - 5000); go(20); } else go(at - 5000);
    assert.equal(w.closedAt, undefined, '裏から戻る: 戻った瞬間に締め切らない');
    w.hiddenAt = null; w.S.backAt = T.t; // 戻った知らせ（visibilitychange。S.backAt を入れるのは下の「裏へ回ったとき・戻ったとき」で見る）
    const t0 = T.t;
    if (answer) later(() => { (w.S.answered ??= {}).a = T.t; }, answer);
    if (more) later(() => { w.S.moreAt = T.t; }, more);
    go(20000);
    return w.closedAt - t0;
  };
  const near = (ms, want, name) => assert.ok(ms >= want && ms <= want + 270, `${name}（${ms}）`);
  for (const at of [LIMIT - 1000, LIMIT - 100]) near(wait(at, { answer: 1500 }), 3000, '裏から戻る: 締め切りの直前に戻っても3秒待つ');
  for (const late of [500, 1500]) near(wait(LIMIT + late, { answer: 1500, stopped: true }), 3000, '裏から戻る: 締め切りを少し過ぎて戻っても3秒待つ');
  const w = page(), t0 = T.t;
  go(5000); w.hiddenAt = T.t; go(60000);
  assert.equal(w.closedAt - t0, LIMIT + 300, '裏から戻る: 裏で動き続ける画面（PC のタブ）は、0.3秒待つだけで締め切る');
  // 片方の中継サーバーが割れた日: 返事がまだの人がいるときだけ延ばす
  near(wait(LIMIT - 100, { more: 2650 }), 3650, '割れた日: 返事がまだなら、もう1つの中継サーバーがつながってから1秒待つ');
  near(wait(LIMIT - 100, { answer: 3070 }), 3570, '割れた日: 遅れて来た返事のあと0.5秒待つ');
  near(wait(LIMIT - 100), 6000, '割れた日: 返事が無くても6秒で締め切る');
  near(wait(LIMIT - 100, { answer: 1500, more: 2650 }), 3000, '割れた日: 返事が来ていれば延ばさない');
  for (const over of [{ gone: () => true }, { lookOff: { a: true } }, { isCpu: (id) => id === 'a' }]) near(wait(LIMIT - 100, over), 3000, '割れた日: 抜けた人・裏にいる人・CPU の返事は待たない');
}

/* ---------- 1手ごとの持ち時間 ---------- */
{
  const game = { turnLimit: () => 10, turn: () => 0, result: () => null, timeoutMove: () => 4, apply: () => ({}), players: ['○', '×'] };
  const page = (clockAt, enterAt) => {
    const w = box(['RELOAD_WAIT_MS', 'LATE_TIMER_MS', 'HIDE_LOOK_MS', 'HIDDEN_RECONNECT_MS', 'BACK_MAX_MS', 'MORE_WAIT_MS', 'ANSWER_WAIT_MS', 'longHidden', 'backLeft', 'TURN_LIMIT_GRACE', 'limitKeyOf', 'watchTurnLimit'], {
      hiddenAt: null, lookOff: {}, isCpu: () => false, gone: () => false, limitKey: null, limitOut: null, turnLimitMs: () => 10000, seatsFilled: () => true, cpuPlays: () => false, myPlayer: () => 1, col: (p) => p, rulesOf: () => ({}), replay: () => ({}),
      pushMove: () => { w.at = T.t; w.S.moves.push(1); },
      S: { code: 'ABCDE', gameId: 'ttt', round: 1, moves: [0], myId: 'h', order: ['a', 'h'], members: ['h', 'a'], answered: { a: T.t + 1000 }, isHost: true, clock: { at: clockAt }, enterAt },
    });
    w.watchTurnLimit(game, {}, null);
    return w;
  };
  let t0 = T.t;
  let w = page(t0, t0 - 60000);
  go(30000);
  assert.equal(w.at - t0, 10700, '持ち時間: ふつうは今までどおり');
  t0 = T.t;
  w = page(t0 - 20000, t0);
  go(30000);
  assert.equal(w.at - t0, 3000, '持ち時間: 読み込み直してすぐにはおまかせを打たない');
  t0 = T.t;
  w = page(t0, t0 - 60000);
  freeze(20000);
  later(() => { w.S.answered.a = T.t; }, 1500); // つなぎ直したあいさつの返事
  go(500);
  assert.equal(w.at, undefined, '持ち時間: 裏から戻った瞬間にはおまかせを打たない');
  go(3000);
  assert.ok(w.at, '持ち時間: 少し待ってから打つ');
  // 作った人が、時間切れ（10.7秒）の前後に裏から戻る（2027-01-01。待ち方は上の締め切りと同じ）。answer = あいさつの返事、sent = 離れている間に友だちが打った手が届くまで（戻ってから）
  const back = (at, { stopped = false, answer = 1500, sent } = {}) => {
    const w = page(T.t, T.t - 60000);
    w.S.answered = {};
    go(5000); w.hiddenAt = T.t;
    if (stopped) { freeze(at - 5000); go(20); } else go(at - 5000);
    assert.equal(w.at, undefined, '持ち時間: 裏から戻る: 戻った知らせより先に、おまかせを打たない');
    w.hiddenAt = null; w.S.backAt = T.t;
    const t0 = T.t;
    if (answer) later(() => { w.S.answered.a = T.t; }, answer);
    if (sent) later(() => { w.S.moves.push('友だちの手'); }, sent);
    go(20000);
    return w.at === undefined ? null : w.at - t0;
  };
  for (const [at, stopped] of [[10600, false], [10600, true], [10900, true], [11500, true], [12600, true], [14000, true]]) {
    const ms = back(at, { stopped });
    assert.ok(ms >= 3000 && ms <= 3270, `持ち時間: 裏から戻る: 時間切れの前後に戻っても、3秒は待ってから打つ（${[at, stopped, ms]}）`);
    assert.equal(back(at, { stopped, sent: 2000 }), null, `持ち時間: 裏から戻る: 離れている間に友だちが打った手が届けば、おまかせは打たない（${at}）`);
  }
  assert.ok(back(10600, { answer: 0 }) <= 6270, '持ち時間: 裏から戻る: 返事が無くても6秒で打つ');
  t0 = T.t;
  w = page(t0, t0 - 60000);
  go(5000); w.hiddenAt = T.t; go(60000);
  assert.equal(w.at - t0, 11000, '持ち時間: 裏で動き続ける画面（PC のタブ）は、0.3秒待つだけで打つ');
}

/* ---------- さっきの部屋 ---------- */
{
  const phone = (from) => {
    const t0 = T.t, el = { hidden: true, innerHTML: '' }, local = store();
    const w = box(['LAST_KEY', 'LAST_AT_KEY', 'LAST_PROBE_MS', 'LAST_SILENT_MAX', 'LAST_RECHECK_MS', 'readJson', 'lastFresh', 'loadRoom', 'savedRoom', 'hiddenBefore', 'forgetLastRoom', 'checkLastRoom'], {
      localStorage: local, sessionStorage: store(), roomKey: (c) => c, HEARTBEAT_MS: 5000, lastProbe: null, newId: () => 'me', el: () => el, wasKicked: () => false, showLastRoom: () => { el.hidden = false; },
      connectRoom: (code, id, on, status) => { later(() => status('ready'), 300); return { send: () => { if (T.t - t0 >= from) later(() => on({ type: 'here', to: id }), 200); }, close() {} }; },
    });
    local.setItem('bg-last-room', JSON.stringify({ code: 'ABCDE', data: { myId: 'h', isHost: true, gameId: 'iro', hidden: ['bad'] } }));
    local.setItem('bg-last-room-at', JSON.stringify({ code: 'ABCDE', id: 'h', at: T.t - 20000, tab: 'old' }));
    w.checkLastRoom();
    return { w, el, kept: () => !!local.getItem('bg-last-room') };
  };
  const a = phone(60000);
  go(40000);
  assert.ok(a.el.hidden && a.kept() && a.w.savedRoom('ABCDE').isHost, 'さっきの部屋: 1回返事が無いだけでは、作った人の覚えを消さない');
  go(60000);
  assert.ok(!a.el.hidden && a.kept(), 'さっきの部屋: 相手が戻ればボタンが出る');
  a.w.lastProbe.close();
  const b = phone(Infinity);
  go(300000);
  assert.ok(!b.kept() && b.w.lastProbe === null, 'さっきの部屋: 5分だれも答えなければ覚えを消す');
  assert.deepEqual(phone(0).w.hiddenBefore('ABCDE'), ['bad'], '隠す: 同じ部屋へ入り直しても続く');
  assert.equal(phone(0).w.hiddenBefore('ZZZZZ'), undefined, '隠す: 別の部屋には持ち越さない');
  assert.match(src, /hidden: hiddenBefore\(code\),/, '隠す: 部屋に入るときに使う');
  T.q.length = 0;
}

/* ---------- 時計を渡す相手 ---------- */
{
  const names = ['askState', 'onConn', 'acceptMember', 'backFromLobby', 'showBoard', 'BACK_WAIT_MS', 'BACK_CONN_MS', 'pressed', 'takePressed', 'readyIds', 'againNeed', 'againIds', 'againVer', 'againRules', 'adIds', 'againWith'];
  const page = (S, over = {}) => { const w = box(names, { GAMES: { iro: GAME }, sent: [], drawn: 0, isCpu: () => false, setReady: (id, on) => { w.S.ready = { round: w.S.round, ids: [...w.readyIds(), ...(on ? [id] : [])] }; }, send: (m) => w.sent.push(m), sendState: () => w.sent.push({ type: 'state', ready: w.S.ready?.ids.slice(), again: w.S.again?.ids.slice() }), sendStateSoon: () => w.sendState(), sendMoves: () => w.sent.push({ type: 'move' }), render: () => { if (!w.S.lobbyView) w.drawn++; }, clocksOut: () => [['k', 5]], alive: () => true, cleanName: (x) => x, isHidden: () => false, notInYet: () => false, S, ...over }); return w; };
  const g = page({ isHost: false, myId: 'g', members: ['h', 'g'], order: ['h', 'g'], moves: [], gameId: 'iro', round: 1, conn: 'connecting', everReady: true, clkAsk: false });
  const hello = () => JSON.parse(JSON.stringify(g.sent.find((m) => m.type === 'hello')));
  g.onConn('ready');
  assert.ok(!('ck' in hello()), '時計: 画面を開いたまま通信だけ切れた人は、時計をもらわない');
  g.sent.length = 0; g.S.clkAsk = true; g.onConn('ready');
  assert.equal(hello().ck, true, '時計: 開いたばかりの画面は、時計がほしいと送る');
  const reply = (ck) => { const h = page({ isHost: true, myId: 'h', members: ['h', 'g'], names: {}, vers: {}, banned: [], order: ['h', 'g'], gameId: 'iro' }); h.acceptMember({ from: 'g', ck }); return h.sent.map((m) => m.type); };
  assert.deepEqual(reply(true), ['clocks', 'state'], '時計: ほしい人には state より先に渡す');
  assert.deepEqual(reply(undefined), ['state'], '時計: 印の無い人には渡さない（つなぎ直しで送りすぎない）');
  assert.match(pick(/^function enterPlay\([\s\S]*?^}$/m, 'enterPlay'), /clkAsk: S\.mode === 'online' && !S\.isHost/, '時計: 開いたばかりのゲストに印が付く');
  // 待合室から戻る
  g.sent.length = 0; Object.assign(g.S, { clkAsk: false, lobbyView: true, conn: 'ready' }); g.drawn = 0;
  g.backFromLobby();
  assert.deepEqual([g.sent.map((m) => m.type), hello().ck, g.S.lobbyView, g.drawn], [['away', 'hello'], true, true, 0], '待合室から戻る: 時計が届くまで盤を描かない');
  g.backFromLobby();
  assert.equal(g.sent.length, 2, '待合室から戻る: 続けて押しても1回');
  go(1500);
  assert.deepEqual([g.S.lobbyView, g.S.clkAsk, g.drawn], [false, false, 1], '待合室から戻る: 届かなければ1.5秒で戻る');
  const got = pick(/^    case 'clocks':[\s\S]*?^      return;$/m, "case 'clocks'");
  const lent = [];
  Object.assign(g.S, { clkAsk: 'back', lobbyView: true }); g.drawn = 0;
  new Function('S', 'msg', 'lendClocks', 'showBoard', `switch (msg.type) { ${got} }`)(g.S, { type: 'clocks', from: 'h', t: [['k', 5]] }, (t) => lent.push(t), g.showBoard);
  assert.deepEqual([lent.length, g.S.lobbyView, g.drawn], [1, false, 1], '待合室から戻る: 時計が届いたら盤を描く');

  // 押した印（2026-12-31）: 部屋を作った人が裏にいた間に押した「準備OK」「もう一回」は、あいさつに載せて数えてもらう
  const guest = (S) => { const w = page({ isHost: false, myId: 'g', members: ['h', 'g'], order: null, moves: [], gameId: 'iro', round: 4, conn: 'ready', everReady: true, clkAsk: false, ...S }); w.askState(); const a = JSON.parse(JSON.stringify(w.sent[0])); w.sent.length = 0; w.onConn('ready'); const b = JSON.parse(JSON.stringify(w.sent[0])); assert.deepEqual([a.rd, a.ag], [b.rd, b.ag], '押した印: つながったときのあいさつにも載せる'); return [a.rd, a.ag]; };
  assert.deepEqual(guest({}), [undefined, undefined], '押した印: 押していなければ載せない');
  assert.deepEqual(guest({ ready: { round: 4, ids: ['g'] } }), [4, undefined], '押した印: 準備OK は待合室の番号を載せる');
  assert.deepEqual(guest({ ready: { round: 3, ids: ['g'] } }), [undefined, undefined], '押した印: 前の待合室の準備OK は載せない');
  assert.deepEqual(guest({ order: ['h', 'g'], again: { round: 4, ids: ['g'], v: 2 } }), [undefined, [4, 2]], '押した印: もう一回は対局の番号とルールの版を載せる');
  const took = (S, msg) => { const h = page({ isHost: true, myId: 'h', members: ['h', 'g', 'x'], names: {}, vers: {}, banned: [], order: null, gameId: 'iro', round: 4, ...S }); h.acceptMember({ from: 'g', ...msg }); return h.sent.at(-1); };
  assert.deepEqual(took({}, { rd: 4 }).ready, ['g'], '押した印: 届いた準備OK を数え、その数を返す');
  assert.equal(took({}, { rd: 3 }).ready, undefined, '押した印: 前の待合室の準備OK は数えない');
  assert.equal(took({ order: ['h', 'g'] }, { rd: 4 }).ready, undefined, '押した印: 対局が始まっていたら準備OK は数えない');
  const AG = { order: ['h', 'g'], again: { round: 4, ids: ['h'], v: 1 } };
  assert.deepEqual(took(AG, { ag: [4, 1] }).again, ['h', 'g'], '押した印: 届いたもう一回を数え、その数を返す');
  assert.deepEqual(took(AG, { ag: [4, 0] }).again, ['h'], '押した印: ルールを変える前のもう一回は数えない');
  assert.deepEqual(took(AG, { ag: [3, 1] }).again, ['h'], '押した印: 前の対局のもう一回は数えない');
  assert.deepEqual(took({ ...AG, order: ['h', 'x'] }, { ag: [4, 1] }).again, ['h'], '押した印: 対局していない人のもう一回は数えない');
  assert.deepEqual(took({ ...AG, again: { round: 4, ids: ['h', 'g'], v: 1 } }, { ag: [4, 1] }).again, ['h', 'g'], '押した印: 2回は数えない');

  // 合わせ直し（2026-12-31）: もう1つの中継サーバーがあとからつながった・戻った（net.js の onStatus の2つ目の引数）
  const more = (S) => { const w = page({ members: ['h', 'g'], order: ['h', 'g'], names: {}, moves: [1], gameId: 'iro', round: 1, conn: 'ready', everReady: true, readyAt: 5, clkAsk: false, ...S }); w.onConn('ready', true, true); return [w.sent.map((m) => m.type).join(), w.drawn, w.S.readyAt, w.S.moreAt === T.t]; };
  assert.deepEqual(more({ isHost: true, myId: 'h' }), ['state', 0, 5, true], '合わせ直し: 部屋を作った人は state だけを送る（あいさつを送ると全員が聞き直す）。画面は描き直さない');
  assert.deepEqual(more({ isHost: false, myId: 'g' }), ['hello,move', 0, 5, true], '合わせ直し: 友だちはあいさつと手の一覧を送り直す');
  assert.deepEqual(more({ isHost: false, myId: 'g', order: null, moves: [], ready: { round: 1, ids: ['g'] } })[0], 'hello,ready', '合わせ直し: 待合室の友だちはあいさつと準備OK を送り直す');
  const calls = [], net = {};
  const o = box(['RENEW_WAIT_MS', 'openNet', 'renewNet'], { S: { code: 'ABCDE', myId: 'h', net: { close() {} } }, onConn: (...a) => calls.push(a), connectRoom: (code, id, on, status) => { net.status = status; return { close() {} }; } });
  o.openNet(); net.status('ready'); net.status('ready', true);
  o.renewNet(); net.status('ready'); net.status('ready', true); net.status('connecting');
  assert.deepEqual(calls.map((a) => a.map((x) => x ?? false)), [['ready', false, false], ['ready', true, true], ['ready', true], ['ready', true, true], ['connecting', false, false]], '合わせ直し: つなぎ方を作る2か所とも、合わせ直しの印を渡す');
  T.q.length = 0;
}

/* ---------- 送る数のまとめ（2026-12-31） ---------- */
{
  // みんなが同時に押す遊び（rt）と、番のある遊び（ban）。手は { p, k }。同じ手は2回当たらない
  const apply = (s, m) => (s.some((x) => x.p === m.p && x.k === m.k) ? null : [...s, m]);
  const GAMES = { rt: { realtime: true, apply }, ban: { apply } };
  const page = (S) => {
    const w = box(['MOVES_GAP_MS', 'sendMoves', 'sendMovesSoon', 'sendState', 'sendStateSoon', 'acceptMember', 'takePressed', 'readyIds', 'setReady', 'isPrefix', 'sameMove', 'onMoves', 'canRebase', 'rebase'], {
      GAMES, movesAt: 0, soonTimer: 0, stateAt: 0, stateTimer: 0, sent: [], send: (m) => w.sent.push({ at: T.t, type: m.type, n: m.moves?.length, ready: m.ready?.ids.length }), cleanName: (x) => x, alive: () => true,
      replay: (S) => S.moves.reduce((s, m) => s && apply(s, m), []),
      S: { gameId: 'rt', round: 1, undo: 0, isHost: true, myId: 'h', members: ['h', 'a', 'b'], order: ['h', 'a', 'b'], names: {}, vers: {}, banned: [], moves: [], ...S },
    });
    return w;
  };
  const M = (p, k) => ({ p, k });
  // 中継サーバーの1秒10通に、合図や自分の手の分を残す
  const most = (w, type) => { const a = w.sent.filter((m) => m.type === type).map((m) => m.at); return Math.max(...a.map((x) => a.filter((y) => y >= x && y < x + 1000).length)); };
  let w = page();
  w.sendMovesSoon();
  assert.equal(w.sent.length, 1, '手のまとめ: 間があいていればすぐ送る');
  for (let i = 0; i < 100; i++) { go(10); w.S.moves.push(M(0, i)); w.sendMovesSoon(); }
  go(1000);
  assert.ok(most(w, 'move') <= 6, `手のまとめ: 続けて来ても1秒に6通まで（${most(w, 'move')}）`);
  assert.equal(w.sent.at(-1).n, 100, '手のまとめ: 最後の一覧は必ず出る');
  let n = w.sent.length;
  w.sendMovesSoon(); go(10); w.sendMovesSoon(); w.sendMoves(); go(1000);
  assert.equal(w.sent.length, n + 2, '手のまとめ: 自分の手を送ったら、待っていた分は送らない');
  n = w.sent.length; w.sendMoves(); w.sendMovesSoon(); w.S = { ...w.S }; go(1000);
  assert.equal(w.sent.length, n + 1, '手のまとめ: 部屋が替わったら、待っていた分は送らない');
  // 足し直しと「遅れている」への返事も、まとめる
  w = page({ moves: [M(0, 0)] });
  for (let i = 0; i < 40; i++) { w.S.moves.push(M(0, i + 1)); w.onMoves({ from: 'a', gameId: 'rt', round: 1, moves: [M(0, 0), M(1, i)] }); go(25); }
  go(1000);
  assert.ok(most(w, 'move') <= 6 && w.S.moves.filter((m) => m.p === 1).length === 40 && w.sent.at(-1).n === 81, `手のまとめ: みんなが続けて押しても足し直しは1秒に6通まで。手は1つも落とさない（${[most(w, 'move'), w.S.moves.length, w.sent.at(-1).n]}）`);
  const late = (S, from) => { const w = page({ moves: [M(0, 0), M(0, 1), M(0, 2)], ...S }); for (let i = 0; i < 40; i++) { w.onMoves({ from, gameId: w.S.gameId, round: 1, moves: [M(0, 0)] }); go(25); } go(1000); return w.sent.length ? most(w, 'move') : 0; };
  assert.ok(late({}, 'a') >= 1 && late({}, 'a') <= 6, '手のまとめ: 遅れている人への返事も1秒に6通まで');
  assert.equal(late({ isHost: false, myId: 'b' }, 'a'), 0, '手のまとめ: 同時に動く遊びでは、友だちどうしは教え合わない（部屋を作った人が教える）');
  assert.ok(late({ isHost: false, myId: 'b' }, 'h') >= 1, '手のまとめ: 部屋を作った人が遅れていれば、友だちが教える');
  assert.ok(late({ isHost: false, myId: 'b', gameId: 'ban' }, 'a') >= 1, '手のまとめ: 番のある遊びは、今までどおり友だちどうしも教える');
  // 10人の部屋で、つなぎ直した9人がいっせいにあいさつと準備OK を送ってくる
  const gs = Array.from({ length: 9 }, (_, i) => 'g' + i);
  w = page({ order: null, members: ['h', ...gs] });
  const ready = pick(/^    case 'ready':[\s\S]*?^      break;$/m, "case 'ready'");
  for (const g of gs) {
    w.acceptMember({ from: g });
    new Function('S', 'msg', 'setReady', 'sendState', 'sendStateSoon', `switch (msg.type) { ${ready} }`)(w.S, { type: 'ready', from: g, on: true, round: 1 }, w.setReady, w.sendState, w.sendStateSoon);
    go(33);
  }
  go(1000);
  assert.ok(most(w, 'state') <= 3 && w.sent[0].at < T.t - 1200 && w.sent.at(-1).ready === 9, `返事のまとめ: 9人がいっせいに送ってきても、返事の state は3通。最初はすぐ返し、最後の1通に全員の分が入る（${JSON.stringify(w.sent)}）`);
  n = w.sent.length; w.sendStateSoon(); w.sendStateSoon(); w.sendState(); go(1000);
  assert.equal(w.sent.length, n + 2, '返事のまとめ: 間に state を送ったら、待っていた分は送らない');
  n = w.sent.length; w.sendState(); w.sendStateSoon(); w.S = { ...w.S }; go(1000);
  assert.equal(w.sent.length, n + 1, '返事のまとめ: 部屋が替わったら、待っていた分は送らない');
}

/* ---------- 裏へ回ったとき・戻ったとき ---------- */
{
  let on = null, saves = 0;
  const document = { visibilityState: 'hidden', addEventListener: (_, f) => { on = f; } };
  const body = pick(/^document\.addEventListener\('visibilitychange', \(\) => \{\n  if \(document\.visibilityState === 'hidden'\)[\s\S]*?^\}\);$/m, '裏に回ったときの受け口');
  const S = { mode: 'online', isHost: false, clkAsk: false, net: { close() {} } };
  let asked = null, behind = 0;
  new Function('document', 'S', 'Date', 'saveRoom', 'openNet', 'notInYet', 'takenByOther', 'readJson', 'noteSeen', 'fallBehind', `const HIDDEN_RECONNECT_MS = 3000, LAST_AT_KEY = ''; let hiddenAt = null; ${body}`)(document, S, { now: () => T.t }, () => { saves++; }, () => { asked = S.clkAsk; }, () => false, () => false, () => null, () => {}, () => { behind++; });
  on();
  assert.equal(saves, 1, '裏へ回ったとき: 時計と締め切りを覚える');
  go(8000);
  document.visibilityState = 'visible';
  on();
  assert.equal(asked, true, '裏から戻ったとき: 時計をもらい直す');
  assert.equal(behind, 1, '裏から戻ったとき: 部屋を作った人の一覧が届くまで打たせない');
  assert.equal(S.backAt, undefined, '裏から戻ったとき: 締め切りを待つのは部屋を作った人だけ');
  S.isHost = true;
  const visit = (ms) => { S.backAt = 0; document.visibilityState = 'hidden'; on(); go(ms); document.visibilityState = 'visible'; on(); return S.backAt === T.t; };
  assert.deepEqual([visit(8000), visit(2000)], [true, false], '裏から戻ったとき: 部屋を作った人は、3秒より長く離れていたら締め切りを待つ');
}

/* ---------- 入り直した人・もう一回 ---------- */
{
  const S = { members: ['h', 'a', 'x'], names: { h: 'ホ', a: 'あ' }, order: ['h', 'a'], watchId: 'a', seen: {} };
  const w = box(['replaceMember'], { S });
  w.replaceMember('a', 'z', 'あ');
  assert.equal(S.watchId, 'z', '見る画面: 作った人の画面で、入り直した人を見続ける');
  S.watchId = '*all'; w.replaceMember('z', 'y', 'あ');
  assert.equal(S.watchId, '*all', '見る画面: 全員の手札はそのまま');
  assert.match(pick(/^function adoptState\([\s\S]*?^}$/m, 'adoptState'), /S\.watchId = seat\(S\.watchId\);/, '見る画面: ゲストの画面でも付け替える');
  const again = box(['againIds', 'againNeed', 'adIds', 'againHeld'], { S: { isHost: true, round: 2, members: ['h', 'a'], again: { round: 2, ids: ['a'] } }, reviewing: () => true });
  assert.equal(again.againHeld(), true, 'もう一回: 作った人がふりかえりを見ている間は止める');
  again.S.again.ids.push('h');
  assert.equal(again.againHeld(), false, 'もう一回: 作った人が押したら、ふりかえりの途中でも20秒を数える');
  const guest = box(['againIds', 'againNeed', 'adIds', 'againHeld'], { S: { isHost: false, round: 2, members: ['h', 'a'], again: { round: 2, ids: ['h'] }, hostReview: { key: 'r', k: 3 }, moves: [1, 2, 3, 4, 5] }, reviewKey: () => 'r' });
  assert.equal(guest.againHeld(), false, 'もう一回: ゲストの画面でも同じ');
}

/* ---------- 部品の時計 ---------- */
{
  const realNow = performance.now;
  let t = 1e6;
  performance.now = () => t;
  try {
    const { since, clocksOut, lendClocks } = await import('../../app/js/games/party.js');
    const slot = await import('../../app/js/games/slotcar.js');
    since('sl:start');
    for (let i = 0; i < 36; i++) since('sl:' + i);
    assert.ok(clocksOut().some(([k]) => k === 'sl:start'), '送る時計: 鍵が37個（数字タッチの 6×6）でも、始まりの鍵が入る');
    const s = { phase: 'play', seed: 77, n: 2, t: 400 };
    lendClocks([['slotcar:77:2', 9000]]);
    assert.equal(slot.nowTick(s), 450, 'スロットカー: 途中から開いた画面は、ホストの時計の続きから');
    t += 1000;
    assert.equal(slot.nowTick(s), 500, 'スロットカー: そのまま進む');
    assert.equal(slot.nowTick({ ...s, t: 520 }), 520, 'スロットカー: 届いた局面より遅れていたら追いつく');
    t += 100;
    assert.equal(slot.nowTick({ ...s, t: 520 }), 525, 'スロットカー: 追いついた所から進む');
  } finally { performance.now = realNow; }
}

console.log('tenken1224-s-logic OK');
