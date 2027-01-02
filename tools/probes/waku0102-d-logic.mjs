// 番の無い場面（回の合間・カード交換・光がたどる間 など）の順番の帯と見出しの確かめ（2027-01-02。node tools/probes/waku0102-d-logic.mjs。10秒ほど・画面なし）。
//   番のあるカード・パーティーの遊びを CPU どうしで進めて手の一覧を作り、本物の main.js を仮の画面（tenken1224-i-dom.mjs）で動かして、番の無い場面ごとに描く（途中から開いた画面と同じ）。
//   画面の高さが本当に動かないかは waku0102-d.mjs が見る。1行ずつ OK / NG を出し、NG があれば終了コード 1
import { clearTimers, tick, boot, openRoom, $, $$ } from './tenken1224-i-dom.mjs';

let x0 = 11;
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
globalThis.Option = function (t, v) { const e = document.createElement('option'); e.textContent = t; e.value = v ?? t; return e; };
let bad = 0;
const ok = (name, v, more = '') => { console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : '  ' + JSON.stringify(more).slice(0, 600)}`); if (!v) bad++; };
const D = await boot(), GAMES = D.GAMES;
const S = await openRoom(D, 'gomoku', { cpus: 1 });
const me = S.myId, LONG = 'あいうえおかきくけこ'; // 名前はいちばん長い10字
const rulesOf = (g, over = {}) => ({ ...Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def])), ...over });

// 対局の途中の画面を、手の一覧から開く。seat = 自分の席（-1 なら観戦）
let round = 500;
async function open(id, { n, moves, rules, seed, seat = 0 }) {
  clearTimers();
  const order = Array.from({ length: n }, (_, i) => (i === seat ? me : `p${i}`)), members = [me, ...order.filter((x) => x !== me)];
  Object.assign(S, { isHost: false, members: [members.at(-1), ...members.slice(0, -1)], names: Object.fromEntries(members.map((x) => [x, x === me ? 'ぼく' : LONG])), order, pick: order.slice(), gameId: id, rules: { [id]: rules }, moves: moves.slice(), round: ++round, seed,
    shownKey: null, shownLen: 0, lobbyView: false, streak: null, tally: null, again: null, againSeen: {}, conn: 'ready', undo: 0, history: null, seen: Object.fromEntries(members.map((x) => [x, Date.now()])), clock: null, stay: false, away: [], bench: [], colors: null,
    refKey: null, refAt: null, cpuKeys: {}, hostLeft: false, review: null, endFx: null, openAt: null, endRes: null, enterAt: Date.now() - 1e6, backAt: 0, full: false, clkAsk: false });
  D.render();
  await tick(20, 20);
  const band = $('#status > .turn-band'), main = $('#status > .status-main');
  return { band: !!band, cards: $$('.turn-band .turn-card').length, now: $$('.turn-band .now').length, dots: $$('.turn-dots').length, said: $$('.turn-said').map((x) => x.textContent), room: !!band?.classList.contains('has-said'), crown: $$('.turn-crown').length,
    main: main?.textContent ?? '', fit: !!main?.classList.contains('fit'), w: parseFloat(main?.style.getPropertyValue?.('--w') || main?.getAttribute('style')?.split('--w:')[1] || '0') };
}
// CPU どうしで決着まで。[手の一覧, 番の無い場面の手の数, 番のある場面の手の数]
function play(id, { n, rules, seed, max = 1500 }) {
  const g = GAMES[id], moves = [], idle = [], turn = [];
  let s = g.init(n, seed, { rules, prev: null });
  for (let i = 0; i < max; i++) {
    if (g.result(s)) break;
    (g.turn(s) === null ? idle : turn).push(moves.length);
    const ps = [...Array(n).keys()].filter((p) => g.canAct(s, p));
    let m = null;
    for (const p of ps) { const x = g.cpu?.(s, p, rules, 0, true); if (x !== null && x !== undefined) { m = { ...x, p }; break; } }
    m ??= g.referee?.(s) ? { ...g.referee(s).move, p: -1 } : null;
    const t = m && g.apply(s, m);
    if (!t) break;
    moves.push(m); s = t;
  }
  return { moves, idle, turn, end: s };
}

/* ---------- 番の無い場面のある遊び: だれも光らない帯が残り、見出しは1行の高さに収まる ---------- */
const IDLE = [['seesaw', { games: 3 }], ['taru', { rounds: 3 }], ['taru', { rounds: 3, pick: 'decide' }], ['hitai', { rounds: 5 }], ['poker', { hands: 5 }], ['poker', { mode: 'chips', end: 'hands', hands: 5 }], ['colors', { match: 3, deal: 5 }], ['daifugo', { match: 3 }], ['amida', {}], ['amida', { hide: 0 }], ['amida', { hide: 2, minus: true }]];
const FIT = (2 * (320 - 34)) / 12.8; // 幅320で、いちばん小さい字（12.8px）の2行に入る長さ
const long = [];
for (const [id, over] of IDLE) {
  const g = GAMES[id], rules = rulesOf(g, over), n = 4, seed = 4242, r = play(id, { n, rules, seed });
  const name = `${g.name}（${Object.entries(over).map((x) => x.join('=')).join('・') || '最初の設定'}）`;
  const at = [...new Set([...r.idle.slice(0, 4), ...r.idle.slice(-3)])], got = [];
  for (const k of at) for (const seat of [0, -1]) got.push([k, seat, await open(id, { n, moves: r.moves.slice(0, k), rules, seed, seat })]);
  ok(`${name}: 番の無い場面でも帯が残り、だれも光らない`, got.length > 0 && got.every(([, , v]) => v.band && v.cards === n && !v.now && !v.dots && !v.crown), got);
  const t = [];
  for (const k of r.turn.slice(-3)) t.push(await open(id, { n, moves: r.moves.slice(0, k), rules, seed }));
  ok(`${name}: 番のある場面では、1人だけ光る`, t.length > 0 && t.every((v) => v.band && v.now === 1), t);
  for (const [, , v] of [...got, ...t.map((v) => [0, 0, v])]) { if (v.w > FIT || (!v.fit && v.main.length > 18)) long.push([id, v.main, v.w]); }
  ok(`${name}: 番の無い場面にも見出しがある`, got.every(([, , v]) => v.main.trim()), got.map((x) => x[2].main));
}
ok('番のある遊びの見出しは、名前が10字でも幅320の2行（いちばん小さい字）に入る', !long.length, long);

/* ---------- 番が一度も無い遊びと設定には出さない ---------- */
{
  const none = Object.values(GAMES).filter((g) => g.multi && !g.live && !g.realtime && g.ready).filter((g) => { const n = Math.max(g.minPlayers, 3) > g.maxPlayers ? g.minPlayers : Math.max(g.minPlayers, 3); return !Number.isInteger(g.turn(g.init(n, 5, { rules: rulesOf(g), prev: null }))); });
  ok('realtime でない遊びは、どれも始めから番がある（番の無い遊びに帯が出ない）', !none.length, none.map((g) => g.id));
  for (const [id, over, n] of [['nearpin', {}, 3], ['nearpin', { seq: 'on' }, 3], ['tenbin', {}, 3], ['tenbin', { mode: 'share' }, 3], ['hitblow', { mode: 'race' }, 3], ['hitblow', {}, 3], ['keshigomu', {}, 2], ['keshigomu', { turn: 'on' }, 2], ['doubt', {}, 4], ['mahjong', {}, 4]]) {
    const g = GAMES[id], rules = rulesOf(g, over), v = await open(id, { n: g.seats?.(rules) ?? n, moves: [], rules, seed: 4242 });
    ok(`${g.name}（${JSON.stringify(over)}）: 同時に動く遊びには、今までどおり帯を出さない`, !v.band, v);
  }
}

/* ---------- 決着のあとは今までどおり ---------- */
{
  const g = GAMES.seesaw, rules = rulesOf(g), r = play('seesaw', { n: 3, rules, seed: 9 }), v = await open('seesaw', { n: 3, moves: r.moves, rules, seed: 9 });
  ok('決着: 勝った人の札に王冠・だれも光らない', g.result(r.end)?.winners.length === 2 && v.band && v.crown === 2 && !v.now, v);
  const o = GAMES.ousama, or = rulesOf(o); // 引き分け（全員の落書きが同じ数）
  let d = null;
  for (let seed = 1; seed < 400 && !d; seed++) { const x = play('ousama', { n: 3, rules: or, seed }); if (o.result(x.end)?.draw) d = { seed, moves: x.moves }; }
  const w = d && await open('ousama', { n: 3, rules: or, ...d });
  ok('決着: 引き分けでは帯を出さない', !!w && !w.band, [d?.seed, w]);
}

/* ---------- 前の人の吹き出し: 高さの分はいつも取る・次の回へ残さない ---------- */
for (const [id, over] of [['colors', { match: 3, deal: 5 }], ['daifugo', { match: 3 }]]) {
  const g = GAMES[id], rules = rulesOf(g, over), n = 4, seed = 77, r = play(id, { n, rules, seed });
  const first = await open(id, { n, moves: [], rules, seed }), watch = await open(id, { n, moves: r.moves.slice(0, 3), rules, seed, seat: -1 });
  ok(`${g.name}: だれも打っていないうちから、吹き出しの分の高さを取る`, first.room && !first.said.length, first);
  ok(`${g.name}: 手札の無い観戦の人には、今までどおり吹き出しを出さない`, watch.band && !watch.room && !watch.said.length, watch);
  const next = r.moves.findIndex((m) => m.t === 'next'), seat = (r.moves[next].p + 1) % n; // 配り直した人の次の席から見る
  const gap = await open(id, { n, moves: r.moves.slice(0, next), rules, seed, seat }), after = await open(id, { n, moves: r.moves.slice(0, next + 1), rules, seed, seat });
  ok(`${g.name}: 回の合間までは前の人の言葉を残し、次の回を配ったら消す`, gap.room && after.room && !after.said.length, { gap: gap.said, after: after.said });
}

console.log(bad ? `NG ${bad}件` : 'ALL OK');
process.exit(bad ? 1 : 0);
