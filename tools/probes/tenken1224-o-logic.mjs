// 2026-12-24 の網羅点検の直しのうち、観戦（「見る画面」）と「この人を隠す」・代打の印の確認（node tools/probes/tenken1224-o-logic.mjs。数秒）。
//   本物の render を偽の画面（node-dom.mjs）で動かす。main.js は画面が無いと読めないので、確かめる関数の字だけを切り出す。
//   「見る画面」の欄を出すゲームの一覧は watch-seat.mjs、全部のゲームの名前の出し方は watch-names.mjs、本物の部屋は tenken1224-o-two.mjs。
// どれが落ちたかを全部出すため、途中で止めずに NG を並べる（SHOW=1 で、通った項目の名前も出す）。
import { advance } from './node-dom.mjs';
import fs from 'node:fs';

const { GAMES } = await import('../../app/js/games/index.js?run=o');
const src = fs.readFileSync(new URL('../../app/js/main.js', import.meta.url), 'utf8');
const pick = (re, name) => { const m = re.exec(src); if (!m) throw new Error(`main.js に ${name} が無い`); return m[0]; };
const fn = (name) => pick(new RegExp(`^function ${name}\\([\\s\\S]*?^}$`, 'm'), name);
let bad = 0, runs = 0;
let a = 1;
Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; // 毎回同じ乱数で動かす
const check = (ok, name, more = '') => { runs++; if (!ok) bad++; if (!ok || process.env.SHOW) console.log(`${ok ? 'OK' : 'NG'}  ${name}${ok || more === '' ? '' : ' … ' + (typeof more === 'string' ? more : JSON.stringify(more))}`); };

const NAMES = ['名ア', '名イ', '名ウ', '名エ'], HID = '🙈 隠した人';
const stage = () => { document.body.replaceChildren(); const d = document.createElement('div'); document.body.append(d); return d; };
const rulesOf = (G, x) => ({ ...Object.fromEntries((G.settings ?? []).map((o) => [o.key, o.def])), ...x });
const opt = (me, n, x = {}) => { const no = Array(n).fill(false); return { me, names: NAMES.slice(0, n), cpu: no, sub: no, away: no, hidden: no, watching: false, canMove: false, fresh: false, onMove() {}, stream() {}, ...x }; };
const start = (id, n, x = {}, seed = 4242) => { const G = GAMES[id], rules = rulesOf(G, x); return { G, rules, n, s: G.init(n, seed, { rules, prev: null, cpus: [] }) }; };
// CPU と進行役で、条件に合う場面まで進める
const until = (g, ok, max = 400) => {
  for (let i = 0; i < max && !ok(g.s); i++) {
    let b = null;
    for (let p = 0; p < g.n && !b; p++) if (g.G.canAct(g.s, p)) { const m = g.G.cpu(g.s, p, g.rules); if (m) b = g.G.apply(g.s, { ...m, p }); }
    const f = b ? null : g.G.referee?.(g.s);
    if (f) b = g.G.apply(g.s, { ...f.move, p: -1 });
    if (!b) break;
    g.s = b;
    advance(20);
  }
  if (!ok(g.s)) throw new Error(`${g.G.id}: 見たい場面まで進まない`);
  return g;
};
const text = (g, o, root = stage()) => { g.G.render(root, g.s, o); return root.textContent; };

// ---- 海戦ゲーム: 観戦は名前、遊ぶ人は「あなた」
for (const x of [{}, { move: 'on' }, { players: 3 }]) {
  const G = GAMES.kaisen, rules = rulesOf(G, x), n = G.seatCount(rules);
  let s = G.init({ rules }), watch = '', play = '', press = 0;
  for (let i = 0; i < 24 && s && !G.result(s); i++) {
    for (const me of [0, 1]) {
      const root = stage();
      G.render(root, s, { ...opt(me, n), watching: true }); watch += root.textContent;
      press += [...root.querySelectorAll('button')].filter((b) => !b.disabled && !/ks-cell/.test(b.className)).length;
      G.render(root, s, opt(me, n)); play += root.textContent;
    }
    s = G.apply(s, G.cpu(s, G.turn(s), rules));
  }
  const k = JSON.stringify(x);
  check(!/あなた/.test(watch) && watch.includes('名アの海') && (n > 2 || /残りの船: 名ア \d隻 ／ 名イ/.test(watch)), `海戦ゲーム ${k}: 観戦で選んだ人の海と船の数は名前で出る`);
  check(!press, `海戦ゲーム ${k}: 観戦に押せる物が無い`);
  check(play.includes('あなたの海'), `海戦ゲーム ${k}: 遊ぶ人は「あなたの海」のまま`);
}
check(!/me: watchSeat\(game\)/.test(src) && (src.match(/\.\.\.watchView\(game\)/g) ?? []).length === 4, 'main.js: 盤を描く所は全部 watchView で me と watching を渡す');
{
  const make = (my, seat) => new Function(`const SPECTATOR = -1, myPlayer = () => ${my}, watchSeat = () => ${seat}; ${fn('watchView')}; return watchView({});`)();
  check(JSON.stringify([make(-1, 1), make(-1, -1), make(1, 1)]) === '[{"me":1,"watching":true},{"me":-1,"watching":false},{"me":1,"watching":false}]', 'main.js: 観戦の人が人を選んだときだけ watching');
}

// ---- 的の早押し: 観戦では画面を止めない
{
  const g = until(start('targets', 3), (s) => s.phase === 'play');
  const live = (o) => { const root = stage(); g.G.render(root, g.s, o); advance(300); return !!root.querySelector('.live'); };
  check(!live(opt(0, 3, { watching: true })), '的の早押し: 観戦で人を選んでも画面を止めない');
  check(live(opt(0, 3, { canMove: true })), '的の早押し: 遊ぶ人の画面は今までどおり止める');
}

// ---- 麻雀: 自分の卓の道具は観戦に出さない
{
  const g = start('mahjong', 4, { waits: true, shanten: true, safe: true });
  const has = { watch: new Set(), play: new Set() };
  for (let i = 0; i < 110 && !g.G.result(g.s); i++) {
    for (const [k, o] of [['watch', { watching: true }], ['play', {}]]) {
      const root = stage(), t = text(g, opt(i % 4, 4, o), root);
      for (const w of ['鳴きなし', 'テンパイまで', '待ち', 'リーチ中です']) if (t.includes(w)) has[k].add(w);
      if (root.querySelector('.safe')) has[k].add('安全な牌');
    }
    const f = [0, 1, 2, 3].find((p) => g.G.canAct(g.s, p));
    const r = f === undefined ? g.G.referee?.(g.s) : null;
    const b = f !== undefined ? g.G.apply(g.s, { ...g.G.cpu(g.s, f, g.rules), p: f }) : r ? g.G.apply(g.s, { ...r.move, p: -1 }) : null;
    if (!b) break;
    g.s = b;
  }
  check(!has.watch.size, '麻雀: 観戦に、鳴きなし・待ち・テンパイまで・安全な牌を出さない', [...has.watch]);
  check(has.play.has('鳴きなし') && has.play.has('テンパイまで'), '麻雀: 遊ぶ人には今までどおり出る', [...has.play]);
}

// ---- 自分向けの文: 観戦では名前を付ける
{
  // 席0が選んだあとの場面
  const chosen = (id, x, m) => { const g = start(id, 3, x); g.s = g.G.apply(g.s, { ...(m ?? g.G.cpu(g.s, 0, g.rules)), p: 0 }); if (!g.s) throw new Error(id + ': 席0が選べない'); return g; };
  const both = (name, g, re) => {
    const w = text(g, opt(0, 3, { watching: true })), p = text(g, opt(0, 3));
    check(new RegExp('名アは ?' + re).test(w), `${name}: 観戦では、だれのことか名前が付く`, w.slice(-160));
    check(new RegExp(re).test(p) && !new RegExp('名アは ?' + re).test(p), `${name}: 遊ぶ人の文に名前は付かない`, p.slice(-160));
  };
  both('じゃんけん階段', chosen('kaidan'), '.{1,3}で決めました');
  both('ためてビーム', chosen('tamebeam'), '.*に決めました');
  both('せりあい', chosen('seri'), '\\d+ を出しました');
  both('ヒット＆ブロー', chosen('hitblow', { mode: 'race' }), '「\\d+」を出しました');
  {
    const G = GAMES.tamebeam, dead = until(start('tamebeam', 3, {}, 7), (s) => [0, 1, 2].some((p) => !G.canAct(s, p) && s.picks.every((v) => v === null)) && !G.result(s), 300);
    const q = [0, 1, 2].find((p) => !dead.G.canAct(dead.s, p));
    check(text(dead, opt(q, 3, { watching: true })).includes(`${NAMES[q]}はやられました`), 'ためてビーム: 倒された人を選んだ観戦は「◯◯はやられました」');
  }
  both('以心伝心', (() => { const g = until(start('ishin', 3), (s) => s.phase === 'open'); g.s = { ...g.s, said: ['こたえ', '', ''] }; return g; })(), '「.*」と書きました');
  {
    const g = until(start('oekaki', 3), (s) => s.phase === 'draw'), q = (g.s.turn + 1) % 3;
    g.s = g.G.apply(g.s, { t: 'guess', n: g.s.gn[q], text: g.G.topic(g.s)[0], p: q });
    check(text(g, opt(q, 3, { watching: true })).includes(`${NAMES[q]}は正解！`) && !text(g, opt(q, 3)).includes(`${NAMES[q]}は正解！`), 'お絵描き当て: 当てた人を選んだ観戦は「◯◯は正解！」');
  }
  const jan = chosen('acchi');
  both('あっち向いてホイ（じゃんけん）', jan, '.{1,3}で決めました');
  const dir = until(start('acchi', 3), (s) => s.phase !== 'janken');
  const p = [0, 1, 2].find((q) => dir.G.canAct(dir.s, q));
  dir.s = dir.G.apply(dir.s, { ...dir.G.cpu(dir.s, p, dir.rules), p });
  check(/[上下左右]に決めました/.test(text(dir, opt(p, 3))) && !/をで/.test(text(dir, opt(p, 3))), 'あっち向いてホイ: 向きを選んだ文は「左に決めました」');
}

// ---- 状態の欄: 観戦の人に「選んでください」と言わない
for (const [id, x] of [['acchi'], ['kaidan'], ['kaidan', { yokoku: true }], ['tamebeam'], ['yubisuma'], ['seri'], ['hitblow'], ['hanabi'], ['oekaki']]) {
  const g = start(id, 3, x);
  if (id === 'hanabi') until(g, (s) => s.phase === 'pick');
  const w = g.G.phaseText(g.s, -1, (p) => NAMES[p]);
  check(w && !/ください/.test(w), `${g.G.name}${x ? JSON.stringify(x) : ''}: 観戦の状態の欄に「…ください」と出ない`, w);
}
check(/ください/.test(start('acchi', 3).G.phaseText(start('acchi', 3).s, 0)), 'あっち向いてホイ: 遊ぶ人には「選んでください」のまま');
check(!/合っていますか/.test(GAMES.wordwolf.phaseText({ ...start('wordwolf', 3).s, phase: 'judge' }, -1)), 'ワードウルフ: 観戦の状態の欄に判定を聞かない');
{
  const g = until(start('doubt', 3), (s) => s.phase === 'doubt');
  check(g.G.phaseText(g.s, -1) === 'ダウトを待っています…' && /ダウト！/.test(g.G.phaseText(g.s, (g.s.played.p + 1) % 3)), 'ダウト: 観戦の状態の欄');
}

// ---- 同じ場面のまま名前・代打が変わったとき
{
  const HIDE = { names: ['名ア', HID, '名ウ'], hidden: [false, true, false] };
  for (const [id, x, me] of [['chicken', {}, 0], ['daruma', {}, 0], ['slide', {}, 0], ['nanpure', {}, 0], ['nanpure', {}, -1]]) {
    const g = until(start(id, 3, x), (s) => ['open', 'run'].includes(s.phase));
    const root = stage(), o = (y) => opt(me, 3, { canMove: me >= 0, ...y });
    const before = text(g, o(), root), after = text(g, o(HIDE), root);
    check(before.includes('名イ') && !after.includes('名イ') && after.includes(HID), `${g.G.name}（${me < 0 ? '観戦' : '遊ぶ人'}）: 対局中に隠した人の名前が残らない`);
  }
  for (const [id, sub] of [['nanpure', 'CPU が代わりに'], ['kabu', 'CPU が代わりに'], ['ousama', 'CPU が代わりに'], ['sunayama', 'CPU が代わりに'], ['yacht', 'CPU']]) {
    const g = start(id, 3);
    if (['nanpure', 'kabu'].includes(id)) until(g, (s) => ['open', 'play'].includes(s.phase));
    const root = stage(), o = (y) => opt(0, 3, { canMove: true, ...y }), mark = [false, false, true];
    const t = [{}, { away: mark }, { sub: mark, cpu: mark }, {}].map((y) => text(g, o(y), root));
    check(!t[0].includes('応答なし') && t[1].includes('応答なし') && t[2].split(sub).length === t[0].split(sub).length + 1 && !t[2].includes('応答なし') && t[3].split(sub).length === t[0].split(sub).length, `${g.G.name}: 「応答なし」と代打の印が付いて、戻ると消える`);
  }
  for (const id of ['sumo', 'hockey']) {
    const G = GAMES[id], root = stage(), status = document.createElement('div');
    document.body.append(status);
    let drawn = '';
    globalThis.__cv = (_, k, a) => { if (k === 'fillText') drawn += a[0] + ' '; };
    const h = G.mount(root, { mode: 'online', status, me: 0, names: ['ゆうき', 'さくら'], rules: rulesOf(G), isHost: true, cpuSeats: () => [1], onOver() {}, send() {} });
    advance(500);
    const had = status.textContent.includes('さくら');
    h.rename(['ゆうき', HID]);
    drawn = '';
    const st = status.textContent;
    advance(500);
    check(had && !st.includes('さくら') && st.includes(HID) && !drawn.includes('さくら'), `${G.name}: 対局中に隠すと、名札と状態の欄がすぐ替わる`);
    h.destroy();
    globalThis.__cv = null;
  }
  check(/else if \(S\.mode === 'online'\) S\.liveHandle\?\.rename\?\.\(S\.order\.map\(nameOf\)\);/.test(fn('renderLive')), 'main.js: 作り直さない生の対局へ、いまの名前を渡す');
}

// ---- 隠すと盤を作り直させる（main.js の renderPage の行をそのまま動かす）
{
  const body = pick(/^ {2}const wipe = boardStale[\s\S]*?^ {2}if \(!keep \|\| wipe\) game\.render\(board, st, opts\);$/m, '盤を空にする行');
  const run = (canMove, keep, stale) => new Function(`const log = [], game = { multi: true, render: () => log.push('描く') }, board = { replaceChildren: () => log.push('空') }, st = {}, opts = { canMove: ${canMove} }, keep = ${keep}; let boardStale = ${stale}; ${body}; return log.join() + boardStale;`)();
  check(run(false, false, true) === '空,描くfalse' && run(false, true, true) === '空,描くfalse' && run(true, false, true) === '描くfalse' && run(false, true, false) === 'false', '隠したあと: 見ているだけなら盤を空にして描き直し、答えている間は空にしない');
}

// ---- 隠した人が部屋を出て入り直す
{
  globalThis.sendStateSoon = () => {}; // 入った人への返事（acceptMember の最後）。ここでは送らない
  const D = { a: 'aaaaaaaaaaaa', b: 'bbbbbbbbbbbb' };
  const swaps = pick(/if \(msg\.swaps && typeof msg\.swaps === 'object'\) \{[\s\S]*?\n {2}\}/, 'swaps');
  const screen = (S) => new Function('S', `
    const MAX_MEMBERS = 10, GAMES = {}, HIDDEN_NAME = '${HID}', send = () => {}, saveRoom = () => {}, render = () => {}, toast = () => {}, tabNotice = () => {}, mask = (t) => t, lobbyChime = () => {}, joinPast = () => {}, takePressed = () => {}, cleanVer = () => 0, setBeg = () => {}, setMark = () => {}, sendState = () => {}, lockedOut = () => false, refuseLocked = () => {}, clocksOut = () => [], cleanName = (t) => t, alive = () => true, isCpu = () => false, realName = (id) => S.names[id];
    let boardStale = false;
    ${pick(/^const sameName = .*$/m, 'sameName')}
    ${['pastIds', 'joinBack', 'linkPast', 'acceptMember', 'replaceMember', 'toggleHidden', 'nameOf'].map(fn).join('\n')}
    return { S, acceptMember, toggleHidden, nameOf, state(msg) { S.members = msg.members.slice(); S.names = { ...msg.names }; S.order = msg.order; ${swaps} } };`)(S);
  const make = () => {
    const base = { mode: 'online', gameId: 'x', order: ['h', 'a', 'b'], members: ['h', 'a', 'b'], names: { h: 'ホスト', a: 'あき', b: 'びん' }, vers: {}, banned: [], seen: {} };
    const h = screen({ ...structuredClone(base), isHost: true, myId: 'h', devs: { ...D } }), g = screen({ ...structuredClone(base), myId: 'a' });
    const sync = () => g.state(structuredClone({ members: h.S.members, names: h.S.names, order: h.S.order, swaps: h.S.swaps ?? null }));
    h.toggleHidden('b'); g.toggleHidden('b');
    return { h, g, bye: (id) => { h.S.members = h.S.members.filter((x) => x !== id); sync(); }, join: (id, name, dev) => { h.acceptMember({ from: id, name, dev }); sync(); }, sync, see: (id) => [h.nameOf(id), g.nameOf(id)].join('/') };
  };
  const both = `${HID}/${HID}`;
  const w = make();
  w.g.S.watchId = 'b';
  w.bye('b'); w.join('b2', 'べつの名前', D.b);
  check(w.see('b2') === both, '隠した人が部屋を出て、名前を変えて入り直しても隠れたまま', w.see('b2'));
  check(w.see('b') === both, '隠した人が入り直したあとも、CPU が代わりに打つ前の席の名前は隠れたまま', w.see('b'));
  check(w.g.S.watchId === 'b', '入り直した人の前の席を見ていた観戦の人は、席に残っている間そのまま見る', w.g.S.watchId);
  w.bye('b2'); w.join('b3', 'びん', D.b);
  check(w.see('b3') === both, 'もう一度出て入り直しても隠れたまま', w.see('b3'));
  w.g.toggleHidden('b3'); w.h.toggleHidden('b3'); w.sync(); w.sync();
  check(w.see('b3') === 'びん/びん' && w.see('b') === 'びん/びん', '入り直したあとに「隠すのをやめる」と、次の知らせが来ても戻らない', w.see('b3'));
  w.h.toggleHidden('b3'); w.g.toggleHidden('b3');
  check(w.see('b') === both, '入り直したあとに隠すと、前の席の名前も隠れる', w.see('b'));
  const v = make();
  v.bye('b'); v.join('c', 'びん', 'cccccccccccc');
  check(v.see('c') === 'びん/びん', '別の端末の同じ名前の人には広がらない', v.see('c'));
}

// ---- まとめの画像: 名前の終わりの絵文字を割らない
{
  const body = pick(/^ {2}const fit = \(text, x, y, max\) => .*$/m, 'fit');
  const draw = (t, max) => new Function('t', 'max', `let out; const g = { measureText: (s) => ({ width: s.length * 10 }), fillText: (s) => { out = s; } }; ${body} fit(t, 0, 0, max); return out;`)(t, max);
  const name = 'みんなであそぶげつようび🎲🎯で';
  const cut = Array.from({ length: 17 }, (_, i) => draw(name, i * 10 + 10));
  check(cut.every((t) => t.isWellFormed()) && cut.some((t) => t.endsWith('🎲…')) && draw(name, 999) === name, 'まとめの画像: 名前を切っても絵文字が割れない', cut.find((t) => !t.isWellFormed()) ?? '');
}

console.log(bad ? `NG ${bad}件` : `ALL OK（${runs}項目）`);
process.exit(bad ? 1 : 0);
