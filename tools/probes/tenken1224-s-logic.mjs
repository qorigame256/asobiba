// 2026-12-24 の網羅点検の直しのうち、読み込み直しと時計・部屋の戻り方の、画面に頼らない部分の確認（node tools/probes/tenken1224-s-logic.mjs。1秒ほど）。
//   締め切り（読み込み直しても続きから・戻ってすぐは締め切らない）・1手ごとの持ち時間・さっきの部屋の覚え・時計を渡す相手・待合室から戻る・裏へ回ったときの覚え・
//   入り直した人の「見る画面」と「隠す」・ふりかえりの途中の「もう一回」・送る時計の数・スロットカーの時計。
//   main.js は画面が無いと読めないので、確かめる関数の字だけを切り出し、まわりを代用品にして仮の時計で動かす。本当の部屋での確かめは late-clock.mjs。
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../../app/js/main.js', import.meta.url), 'utf8');
const pick = (re, name) => { const m = re.exec(src); assert.ok(m, `main.js に ${name} が無い`); return m[0]; };
const take = (name) => (new RegExp(`^function ${name}\\(`, 'm').test(src)
  ? `${name} = ${pick(new RegExp(`^function ${name}\\((?:.*\\}|[\\s\\S]*?^\\})$`, 'm'), name)}`
  : pick(new RegExp(`^const ${name} = .*$`, 'm'), name).replace(/^const /, ''));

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

/* ---------- 1手ごとの持ち時間 ---------- */
{
  const game = { turnLimit: () => 10, turn: () => 0, result: () => null, timeoutMove: () => 4, apply: () => ({}), players: ['○', '×'] };
  const page = (clockAt, enterAt) => {
    const w = box(['RELOAD_WAIT_MS', 'LATE_TIMER_MS', 'TURN_LIMIT_GRACE', 'limitKeyOf', 'watchTurnLimit'], {
      limitKey: null, limitOut: null, turnLimitMs: () => 10000, seatsFilled: () => true, cpuPlays: () => false, myPlayer: () => 1, col: (p) => p, rulesOf: () => ({}), replay: () => ({}),
      pushMove: () => { w.at = T.t; w.S.moves.push(1); },
      S: { code: 'ABCDE', gameId: 'ttt', round: 1, moves: [0], order: ['a', 'h'], isHost: true, clock: { at: clockAt }, enterAt },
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
  go(500);
  assert.equal(w.at, undefined, '持ち時間: 裏から戻った瞬間にはおまかせを打たない');
  go(3000);
  assert.ok(w.at, '持ち時間: 少し待ってから打つ');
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
  const page = (S, over = {}) => { const w = box(['askState', 'onConn', 'acceptMember', 'backFromLobby', 'showBoard', 'BACK_WAIT_MS', 'BACK_CONN_MS'], { GAMES: { iro: GAME }, sent: [], drawn: 0, send: (m) => w.sent.push(m), sendState: () => w.sent.push({ type: 'state' }), render: () => { if (!w.S.lobbyView) w.drawn++; }, clocksOut: () => [['k', 5]], alive: () => true, cleanName: (x) => x, isHidden: () => false, notInYet: () => false, S, ...over }); return w; };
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
  const again = box(['againIds', 'againHeld'], { S: { isHost: true, round: 2, members: ['h', 'a'], again: { round: 2, ids: ['a'] } }, reviewing: () => true });
  assert.equal(again.againHeld(), true, 'もう一回: 作った人がふりかえりを見ている間は止める');
  again.S.again.ids.push('h');
  assert.equal(again.againHeld(), false, 'もう一回: 作った人が押したら、ふりかえりの途中でも20秒を数える');
  const guest = box(['againIds', 'againHeld'], { S: { isHost: false, round: 2, members: ['h', 'a'], again: { round: 2, ids: ['h'] }, hostReview: { key: 'r', k: 3 }, moves: [1, 2, 3, 4, 5] }, reviewKey: () => 'r' });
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
