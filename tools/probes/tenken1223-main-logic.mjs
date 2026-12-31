// 2026-12-23 の網羅点検の直しのうち、main.js の席の引き継ぎと復帰・もう一回・待った・部屋コード・「隠す」の、画面に頼らない部分の確認（node tools/probes/tenken1223-main-logic.mjs。1秒ほど）。
// main.js は画面が無いと読めないので、確かめる関数の字だけを切り出し、まわりを代用品にして動かす。通信と画面をとおした確かめは tenken1223-main.mjs と tenken1223-main2.mjs。
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../../app/js/main.js', import.meta.url), 'utf8');
const pick = (re, name) => { const m = re.exec(src); assert.ok(m, `main.js に ${name} が無い`); return m[0]; };
const fn = (name) => pick(new RegExp(`^function ${name}\\([\\s\\S]*?^}$`, 'm'), name);
const line = (name) => pick(new RegExp(`^const ${name} = .*$`, 'm'), name);

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
// S と代用品を持つ、1つの画面。sent = 送ったもの、toasts = 出したお知らせ
function screen(S) {
  const w = { S, sent: [], toasts: [], lent: [], local: store(), session: store() };
  const names = ['loadRoom', 'saveRoom', 'lendSaved', 'forgetRoom', 'saveLastRoom', 'forgetLastRoom', 'savedRoom', 'takeSeat', 'replaceMember', 'startRound', 'sitNote'];
  const body = `
    const HEARTBEAT_MS = 5000, TAB_ID = 'tab', isCpu = (id) => typeof id === 'string' && id.startsWith('cpu');
    let ownLast = null;
    const noteSpot = () => {}, dropForRound = () => {};
    const clocksOut = () => [['k', 5000]], lendClocks = (t, ago) => w.lent.push([t, ago]);
    const GAMES = { daifugo: { multi: true, result: () => null }, oni: { multi: true, result: () => null }, tictactoe: { result: () => null } };
    const localStorage = w.local, sessionStorage = w.session;
    const send = (m) => w.sent.push(m), sendState = () => w.sent.push({ type: 'state' }), toast = (t) => w.toasts.push(t), render = () => {};
    const nameOf = (id) => S.names[id] ?? 'ゲスト', replay = () => ({}), lineup = () => ({ humans: S.members, cpus: S.cpus });
    const teamGroups = () => null, shuffleIds = (a) => a.slice().reverse(), seatColorsFor = () => null, keepColors = () => {}, randomSeed = () => 1;
    let S = w.S;
    ${['SAVED_FIELDS', 'roomKey', 'LAST_KEY', 'LAST_AT_KEY', 'readJson', 'takenByOther', 'lastFresh', 'notInYet', 'HOST_CLOCK_MS'].map(line).join('\n')}
    ${pick(/^const vacantSeats = [\s\S]*?;$/m, 'vacantSeats')}
    ${names.map(fn).join('\n')}
    return { ${names.join(', ')} };`;
  return Object.assign(w, new Function('w', body)(w));
}
const online = (x) => ({ mode: 'online', code: 'ABCDE', isHost: true, myId: 'h', gameId: 'tictactoe', round: 3, moves: [], members: ['h', 'a', 'x'], names: { h: 'ホスト', a: 'あ', b: 'び', x: 'エ' }, order: ['h', 'a', 'b'], seen: {}, cpuKeys: {}, ...x });

// もう席にいる人がまた「代わりに入る」を頼んだら、席の知らせを送り直す（#64）
{
  const w = screen(online());
  assert.equal(w.takeSeat('x', 2, 'tictactoe', 3), true);
  assert.deepEqual(w.S.order, ['h', 'a', 'x']);
  w.sent.length = 0;
  assert.equal(w.takeSeat('x', 2, 'tictactoe', 3), false);
  assert.deepEqual(w.sent, [{ type: 'state' }], '席: もう席にいる人には送り直す');
  w.sent.length = 0;
  assert.equal(w.takeSeat('z', 1, 'tictactoe', 3), false);
  assert.deepEqual(w.sent, [], '席: 部屋にいない人には送らない');
}

// 入り直した人の連勝・前の順位・「隠す」が新しい id に替わる（#60・#69・#113）
{
  const w = screen(online({ hidden: ['a'], viewId: 'a', again: { round: 3, ids: ['a'], v: 1 }, carry: { h: 0, a: 1, b: 2 }, streak: { key: 'tictactoe:a,b,h', counted: 'tictactoe:3', wins: { a: 3, b: 0, h: 0 } } }));
  w.replaceMember('a', 'z', 'あ');
  assert.deepEqual(w.S.streak, { key: 'tictactoe:b,h,z', counted: 'tictactoe:3', wins: { z: 3, b: 0, h: 0 } }, '入り直し: 連勝');
  assert.deepEqual(w.S.carry, { h: 0, z: 1, b: 2 }, '入り直し: 前の順位');
  assert.deepEqual(w.S.hidden, ['z'], '入り直し: 隠す');
  assert.equal(w.S.viewId, 'z', '入り直し: 盤の下に来る人');
  assert.deepEqual(w.S.again, { round: 3, ids: ['z'], v: 1 }, '入り直し: もう一回の OK');
  assert.deepEqual(w.S.swaps, { a: 'z' }, '入り直し: ゲストへ知らせる組');
  w.replaceMember('z', 'y', 'あ');
  assert.deepEqual(w.S.swaps, { a: 'y', z: 'y' }, '入り直し: 2回入り直しても前の id からたどれる');
  const st = screen(online({ streak: { key: 'tictactoe:stay', counted: '', wins: { a: 2 } } }));
  st.replaceMember('a', 'z', 'あ');
  assert.equal(st.S.streak.key, 'tictactoe:stay', '入り直し: 勝ち残りの連勝の鍵はそのまま');
}

// 席の人が替わったお知らせ。同じ人の入り直し（前の id の名前がもう無い）では出さない（#61）
{
  const w = screen(online({ isHost: false, myId: 'h' }));
  w.sitNote({ order: ['h', 'z', 'b'], names: { h: 'ホスト', z: 'あ', b: 'び' } });
  assert.deepEqual(w.toasts, [], 'お知らせ: 入り直しでは出さない');
  w.sitNote({ order: ['h', 'a', 'x'], names: { h: 'ホスト', a: 'あ', b: 'び', x: 'エ' } });
  assert.deepEqual(w.toasts, ['エが び の代わりに入りました'], 'お知らせ: 代わりに入ったら出す');
}

// 大富豪は人数が同じときだけ前の順位を渡す。鬼ごっこの回数は人数が減っても渡す（#67）
{
  const run = (gameId, carry) => { const w = screen(online({ gameId, order: null, cpus: 0, members: ['h', 'a', 'x'], carry })); w.startRound(); return w.S.prev; };
  assert.deepEqual(run('daifugo', { h: 0, a: 1, x: 2 }), [2, 1, 0], '大富豪: 同じ人数なら渡す');
  assert.equal(run('daifugo', { h: 0, a: 1, x: 2, cpu1: 3 }), null, '大富豪: 最下位が抜けたら渡さない');
  assert.deepEqual(run('oni', { h: 0, a: 1, x: 1, cpu1: 3 }), [1, 1, 0], '鬼ごっこ: 人数が減っても渡す');
}

// 部屋を作った人の復帰（#59）と、選んだ人数の覚え（#63）
{
  const host = screen(online({ playersSet: { tictactoe: true } }));
  host.saveRoom();
  const last = () => JSON.parse(host.local.getItem('bg-last-room'));
  assert.deepEqual(last().data.playersSet, { tictactoe: true }, '覚え: 自分で選んだ人数');
  // 同じ端末の新しいタブ
  const t = screen({ mode: 'online', code: 'ABCDE', isHost: false, myId: 'n', gameId: null, members: [] });
  for (const k of ['bg-last-room', 'bg-last-room-at']) t.local.setItem(k, host.local.getItem(k));
  t.saveRoom();
  assert.equal(JSON.parse(t.local.getItem('bg-last-room')).data.myId, 'h', '復帰: まだ入れていない部屋の中身で覚えを消さない');
  assert.equal(t.savedRoom('ABCDE').isHost, false, '復帰: 前のタブの印が新しい間は別の人として入る');
  t.local.setItem('bg-last-room-at', JSON.stringify({ code: 'ABCDE', id: 'h', at: Date.now() - 16000, tab: 'old' }));
  assert.equal(t.savedRoom('ABCDE').myId, 'h', '復帰: 印が切れていれば作った人として戻る');
  assert.equal(t.savedRoom('ZZZZZ'), null, '復帰: 別の部屋には使わない');
  t.forgetRoom('ABCDE');
  assert.ok(t.local.getItem('bg-last-room'), '復帰: 入れないままやめても覚えは残る');
  host.forgetRoom('ABCDE');
  assert.equal(host.local.getItem('bg-last-room'), null, '復帰: 自分で部屋を出たら覚えを消す');
}

// 部屋コードの欄: 招待の文の人数の数字を拾わない・全角も通す（#72・#73）
{
  const codeFrom = new Function(`${line('CODE_LEN')}\n${fn('codeFrom')}\nreturn codeFrom;`)();
  for (const [text, want] of [
    ['四目並べで対戦しよう！ いま1人・あと1人入れます。部屋コード: K7QX2', 'K7QX2'],
    ['大富豪で対戦しよう！ いま3人・あと7人入れます（3〜10人）。部屋コード: k7qx2', 'K7QX2'],
    ['部屋コード： Ｋ７ＱＸ２', 'K7QX2'], ['部屋コードは K7QX2 です', 'K7QX2'], ['部屋コード K7QX2', 'K7QX2'],
    ['10を作れで対戦しよう！ 部屋コード: K7QX2 https://example.com/?room=ABCDE', 'ABCDE'],
    ['Ｋ７ＱＸ２', 'K7QX2'], ['k7q', 'K7Q'], ['K7 QX2', 'K7QX2'], ['', ''],
  ]) assert.equal(codeFrom(text), want, `コード: ${text}`);
}

// 時計と予約を自分で進める画面（もう一回・待った・名前）
function clocked(S) {
  const w = { S, sent: [], toasts: [], rounds: [], now: 1000, timers: [] };
  const games = {
    tictactoe: { record: null, result: () => ({}) }, plain: { result: () => null }, fuse: { noUndo: (r) => r.fuse === true, result: () => null }, kaisen: { noUndo: true, result: () => null },
    tama: { record: { of: (st, p) => 5 - p }, result: () => ({}) },
  };
  const names = ['checkAgain', 'againTimeout', 'againLate', 'backLeft', 'setHostReview', 'onReviewMsg', 'onUndo', 'doUndo', 'nameOf', 'realName', 'countResult'];
  const body = `
    const Date = { now: () => w.now };
    const setTimeout = (f, ms) => { const t = { f, at: w.now + ms }; w.timers.push(t); return t; }, clearTimeout = (t) => { w.timers = w.timers.filter((x) => x !== t); };
    const GAMES = w.games, MARKS = ['', '🐱'], MAX_MEMBERS = 10, isCpu = (id) => typeof id === 'string' && id.startsWith('cpu');
    const send = (m) => w.sent.push(m), sendState = () => {}, sendMoves = () => {}, saveRoom = () => {}, render = () => {}, toast = (t) => w.toasts.push(t);
    const gone = () => false, lookOff = {};
    let hiddenAt = null; // 裏に回った時刻（w.look で変える）
    const newRound = (g, o) => { w.rounds.push(o ?? {}); S.round += 1; };
    const replay = () => ({}), rulesOf = (g, r) => r[g] ?? {}, mask = (t) => t, cpuName = () => '🤖ガジェ丸', cpuControlled = isCpu;
    const winnersOf = () => w.won, seatPoints = (r, n) => Array(n).fill(0), streakKey = () => 'k', recordKey = (g) => 'tama|', roundOrder = () => S.order ?? [], keepTally = () => {};
    let S = w.S;
    ${['RELOAD_WAIT_MS', 'LATE_TIMER_MS', 'HIDE_LOOK_MS', 'BACK_MAX_MS', 'MORE_WAIT_MS', 'ANSWER_WAIT_MS', 'HIDDEN_RECONNECT_MS', 'longHidden', 'HIDDEN_NAME', 'HISTORY_MAX', 'historyNames', 'AGAIN_MS', 'holdEnd', 'againFrom', 'againNeed', 'againIds', 'againVer', 'adIds', 'againHeld', 'resultKey', 'reviewKey', 'reviewing', 'undoApprovers', 'undoOff', 'undoKey'].map(line).join('\n')}
    ${names.map(fn).join('\n')}
    return { ${names.join(', ')}, historyNames, againHeld, look: (at) => { hiddenAt = at; } };`;
  w.games = games;
  w.won = [];
  w.go = (ms) => { // 時計を進め、来た予約を順に動かす
    const to = w.now + ms;
    for (;;) {
      const t = w.timers.filter((x) => x.at <= to).sort((a, b) => a.at - b.at)[0];
      if (!t) break;
      w.timers = w.timers.filter((x) => x !== t);
      w.now = Math.max(w.now, t.at);
      t.f();
    }
    w.now = to;
  };
  return Object.assign(w, new Function('w', body)(w));
}

// ふりかえり: 部屋を作った人が見ている間は待合室へ戻る20秒を止め、見終わってから数え直す（#66）
{
  const w = clocked(online({ seed: 1, moves: [1, 2, 3], members: ['h', 'a'], order: ['h', 'a'] }));
  const key = 'tictactoe:3:1';
  w.checkAgain();
  w.go(15000);
  w.S.review = { key, k: 0 };
  w.checkAgain();
  w.go(60000);
  w.checkAgain();
  w.go(1000);
  assert.deepEqual(w.rounds, [], 'ふりかえり: 見ている間は待合室へ戻らない');
  w.S.review.k = 3;
  w.checkAgain();
  w.go(19000);
  assert.deepEqual(w.rounds, [], 'ふりかえり: 見終わったら20秒を数え直す');
  w.go(1200);
  assert.deepEqual(w.rounds, [{ lobby: true }], 'ふりかえり: 数え直した20秒で待合室へ');
  // 全員の OK は、見ている間でもすぐ通る
  const v = clocked(online({ seed: 1, moves: [1, 2, 3], members: ['h', 'a'], order: ['h', 'a'], again: { round: 3, ids: ['h', 'a'], v: 0 } }));
  v.S.review = { key, k: 1 };
  v.checkAgain();
  v.go(10);
  assert.deepEqual(v.rounds, [{}], 'ふりかえり: 全員の OK で始まる');
  // ゲストの画面: ホストの合図で止まり、見終わりで数え直し
  const g = clocked(online({ isHost: false, myId: 'a', seed: 1, moves: [1, 2, 3], members: ['h', 'a'], order: ['h', 'a'], againSeen: { x: 5 } }));
  g.S.review = { key, k: 0 };
  assert.equal(g.againHeld(), false, 'ふりかえり: ゲストが自分で見ていても止めない');
  g.onReviewMsg({ from: 'h', key, k: 1 });
  assert.equal(g.againHeld(), true, 'ふりかえり: ホストが見ている間はゲストの残り時間も止まる');
  assert.deepEqual(g.S.againSeen, {}, 'ふりかえり: ゲストの残り時間も数え直す');
  g.onReviewMsg({ from: 'h', key, k: 3 });
  assert.equal(g.againHeld(), false, 'ふりかえり: ホストが見終わったら動く');
}

// もう一回の20秒（2026-12-31 の見直し）: 部屋を作った人が別のアプリから戻ったばかりのときは、いない間に友だちが押した OK が届くまで、時間切れと見ない
{
  // 作った人が OK を押し、1秒たって別のアプリへ行き、away たって戻る。友だちのあいさつの返事は answer たって届く（ok なら、もう一回の OK も載っている）。戻ってから決まるまでの長さと行き先を返す。
  // ふつうは止まる画面（スマホ）で、遅れた予約が戻った知らせより先に動く。running: 裏でも動き続ける画面（PC のタブ）・asleep: PC ごと眠っていて、裏に回った知らせも戻った知らせも無い
  const visit = (away, { answer = 1500, ok = false, running = false, asleep = false } = {}) => {
    const w = clocked(online({ seed: 1, moves: [1, 2, 3], members: ['h', 'a'], order: ['h', 'a'], enterAt: 0, again: { round: 3, ids: ['h'], v: 0 } }));
    w.checkAgain();
    w.go(1000);
    if (!asleep) w.look(w.now);
    if (running) w.go(away); else { w.now += away; w.go(20); }
    if (w.rounds.length) return ['裏にいる間', w.rounds[0].lobby];
    if (!asleep) { w.look(null); w.S.backAt = w.now; } // visibilitychange
    if (answer) w.timers.push({ at: w.now + answer, f: () => { w.S.answered = { a: w.now }; if (ok) w.S.again.ids.push('a'); w.checkAgain(); } });
    let ms = 0;
    for (; ms < 20000 && !w.rounds.length; ms += 10) w.go(10);
    return [w.rounds[0]?.lobby ? '待合室' : '次の対局', Math.round(ms / 100) / 10];
  };
  assert.deepEqual(visit(25000, { ok: true }), ['次の対局', 1.5], 'もう一回の時間切れ: 20秒より長く離れて戻っても、友だちも押していれば次の対局が始まる');
  assert.deepEqual(visit(18500, { ok: true }), ['次の対局', 1.5], 'もう一回の時間切れ: 20秒の直前に戻っても、友だちの OK が届くまで待つ');
  assert.deepEqual(visit(20500, { ok: true }), ['次の対局', 1.5], 'もう一回の時間切れ: 20秒を少し過ぎて戻っても、友だちの OK が届くまで待つ');
  assert.deepEqual(visit(25000, { ok: true, asleep: true }), ['次の対局', 1.5], 'もう一回の時間切れ: PC ごと眠っていたときも、友だちの OK が届くまで待つ');
  const no = visit(25000);
  assert.ok(no[0] === '待合室' && no[1] >= 3 && no[1] <= 3.3, `もう一回の時間切れ: 友だちが押していなければ、戻って3秒で待合室へ（${no}）`);
  const mute = visit(25000, { answer: 0 });
  assert.ok(mute[0] === '待合室' && mute[1] >= 6 && mute[1] <= 6.3, `もう一回の時間切れ: 返事が無くても、戻って6秒で待合室へ（${mute}）`);
  assert.deepEqual(visit(60000, { running: true }), ['裏にいる間', true], 'もう一回の時間切れ: 裏で動き続ける画面（PC のタブ）は、裏にいる間に待合室へ');
}

// 待った: ゲームの noUndo は true か、詳細設定で決める関数（#22）。ホストは届いた頼みも受けない
{
  const ask = (gameId, rules) => {
    const w = clocked(online({ gameId, rules: { [gameId]: rules }, moves: [1, 2], order: ['a', 'cpu1'], members: ['h', 'a'] }));
    w.onUndo({ type: 'undo', act: 'ask', from: 'a', gameId, round: 3, u: 0, len: 0 });
    return w.S.moves.length;
  };
  assert.equal(ask('fuse', { fuse: true }), 2, '待った: 伏せ駒ありでは戻さない');
  assert.equal(ask('fuse', { fuse: false }), 0, '待った: 伏せ駒なしなら戻す');
  assert.equal(ask('kaisen', {}), 2, '待った: いつも出さないゲーム');
  assert.equal(ask('plain', {}), 0, '待った: ふつうのゲームは戻す');
  assert.equal(ask('tictactoe', {}), 2, '待った: もう決着していたら戻さない（連勝・成績に数えてある）');
}

// 隠した人: ほかの人へ送る履歴と最高記録には元の名前を入れ、見る人の画面で伏せる（#111）
{
  const w = clocked(online({ gameId: 'tama', rules: {}, order: ['cpu1', 'a', 'h'], hidden: ['a'], marks: { a: '🐱' } }));
  w.won = [0, 1];
  w.countResult({}, {}, w.games.tama);
  assert.deepEqual(w.S.history[0], { g: 'tama', w: ['🐱 あ', '🤖ガジェ丸'], i: ['a'], p: ['a', 'h'] }, '隠す: 履歴は元の名前・人が先');
  assert.deepEqual(w.S.tally.best['tama|'].map((x) => x.n), ['🐱 あ', 'ホスト'], '隠す: 最高記録は元の名前');
  assert.equal(w.nameOf('a'), '🙈 隠した人', '隠す: 自分の画面では伏せる');
  assert.deepEqual(w.historyNames(w.S.history[0]), ['🙈 隠した人', '🤖ガジェ丸'], '隠す: 履歴の勝ちも自分の画面で伏せる');
  w.S.hidden = [];
  assert.deepEqual(w.historyNames(w.S.history[0]), ['🐱 あ', '🤖ガジェ丸'], '隠す: やめたら元の名前に戻る');
}

// 時計の覚え（2026-12-24）: 対局中のカード・パーティーだけ覚え、部屋を作った人は離れていたのが1分までのときだけ続きから数える
{
  const w = screen(online({ gameId: 'daifugo' }));
  w.saveRoom();
  const saved = w.loadRoom('ABCDE');
  assert.deepEqual(saved.clocks.t, [['k', 5000]], '時計: 部屋の覚えに入る');
  const b = screen(online());
  b.saveRoom();
  assert.equal(b.loadRoom('ABCDE').clocks, undefined, '時計: 盤のゲームでは覚えない');
  const lent = (isHost, ago) => { w.lent.length = 0; w.lendSaved({ ...saved, isHost, clocks: { ...saved.clocks, at: Date.now() - ago } }); return w.lent.length; };
  assert.deepEqual([lent(true, 5000), lent(true, 90000), lent(false, 90000)], [1, 0, 1], '時計: 作った人は1分まで・ゲストはいつでも');
  w.lent.length = 0;
  w.lendSaved(null);
  w.lendSaved({ isHost: true });
  assert.equal(w.lent.length, 0, '時計: 覚えが無ければ何もしない');
}

// 届かなかった知らせの送り直し（2026-12-24。healPeer）: 合図の at（どこまで進んだか）を見て、進んでいる側だけが送る
{
  const peer = (over = {}) => {
    const w = { now: 100000, sent: [] };
    w.S = online({ moves: [1, 2, 3], undo: 0, ...over });
    const body = `
      const Date = { now: () => w.now }, S = w.S;
      const sendState = () => w.sent.push('state'), sendMoves = () => w.sent.push('move');
      ${['SPOT_MS', 'HEAL_GAP_MS', 'spotOf'].map(line).join('\n')}
      ${pick(/^let spotKey = .*$/m, 'spotKey')}
      ${['noteSpot', 'healPeer'].map(fn).join('\n')}
      return { noteSpot, healPeer, spotOf };`;
    Object.assign(w, new Function('w', body)(w));
    w.noteSpot();
    w.now += 5000;
    w.hear = (at, from = w.S.isHost ? 'a' : 'h') => { w.sent.length = 0; w.now += 5000; w.healPeer({ type: 'ping', from, at }); return w.sent.join(); };
    return w;
  };
  const g = 'tictactoe', h = peer(), guest = peer({ isHost: false, myId: 'a' });
  assert.deepEqual(h.spotOf(), [g, 3, 1, 0, 3], '送り直し: 合図に載せる中身');
  assert.equal(h.hear([g, 3, 1, 0, 2]), 'move', '送り直し: 手が足りないゲストへ手の一覧');
  assert.equal(h.hear([g, 3, 1, 0, 3]), '', '送り直し: そろっていれば送らない');
  assert.equal(h.hear([g, 3, 1, 0, 4]), '', '送り直し: 相手の方が進んでいれば送らない');
  assert.equal(h.hear([g, 2, 1, 0, 9]), 'state', '送り直し: 前の対局のままの人へ state');
  assert.equal(h.hear([g, 3, 0, 0, 0]), 'state', '送り直し: 始まりが届いていない人へ state');
  assert.equal(h.hear(['daifugo', 3, 1, 0, 3]), 'state', '送り直し: ゲームが違う人へ state');
  assert.equal(h.hear([g, 3, 1, 0, 2], 'zz'), '', '送り直し: 部屋にいない人には答えない');
  assert.deepEqual([undefined, null, [g, 3, 1, 0], [g, 3, 1, 0, 'x'], [g, 3, 1, 0, 1.5]].map((x) => h.hear(x)), ['', '', '', '', ''], '送り直し: 古い版や形の違う合図には何もしない');
  const u = peer({ undo: 1, moves: [1] });
  assert.equal(u.hear([g, 3, 1, 0, 3]), 'move', '送り直し: 待ったが届いていないゲストへ、短くても送る');
  assert.equal(guest.hear([g, 3, 1, 0, 2]), 'move', '送り直し: ゲストの手がホストに足りない');
  assert.equal(guest.hear([g, 2, 1, 0, 2]), '', '送り直し: 対局が違うときゲストは送らない');
  assert.equal(guest.hear([g, 3, 1, 0, 2], 'x'), '', '送り直し: ゲストどうしでは送らない');
  // 行き違い: 自分が進んだばかりなら待つ。何人遅れていても、続けては送らない
  const f = peer();
  f.now += 20000; f.S.moves.push(4); f.noteSpot(); f.now += 1000;
  f.healPeer({ from: 'a', at: [g, 3, 1, 0, 3] });
  assert.equal(f.sent.length, 0, '行き違い: 打ったばかりの手は待つ');
  f.now += 1000;
  f.healPeer({ from: 'a', at: [g, 3, 1, 0, 3] });
  f.healPeer({ from: 'x', at: [g, 3, 1, 0, 3] });
  assert.deepEqual(f.sent, ['move'], '行き違い: 2人遅れていても1回');
}

// 判子を待たせる遊びでは、20秒を判子が出たときから数える
{
  const w = clocked(online({ seed: 1, moves: [1, 2, 3], members: ['h', 'a'], order: ['h', 'a'] }));
  w.S.endWait = { key: 'tictactoe:3:1', at: w.now, ms: 5000 }; w.checkAgain();
  w.go(24000); assert.deepEqual(w.rounds, [], 'もう一回: 判子を待つ5秒は20秒に数えない');
  w.go(1200); assert.deepEqual(w.rounds, [{ lobby: true }], 'もう一回: 判子から20秒で待合室へ');
}

console.log('tenken1223-main-logic OK');
