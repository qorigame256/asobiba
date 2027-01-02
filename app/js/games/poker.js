// ポーカー（5カードドロー）。2〜6人。お金は賭けず、チップの点数だけ。
// 1回の勝負（ハンド）: 参加料（ブラインド）を出す → 5枚配る → 1回目の賭け → 好きな枚数を1回交換 → 2回目の賭け → 役の強さで勝負。
// これを繰り返し、詳細設定の終わり方（最後の1人まで / 決めた回数）で順位を決める。
// 手: { p, t: 'fold' | 'check' | 'call' | 'raise' } / { p, t: 'draw', idx: [捨てる札の位置…] } / { p, t: 'next' }（次の勝負へ）
//
// 細かい決めごと（どれも Claude の判断。変えるなら本人に確認）:
//   - 持ち点は全員 1000。ブラインドは 10/20 から始まり、5回ごとに倍になる。
//   - 賭け方は決まった額ずつ（フィックスドリミット）: 1回目の賭けは大きい方のブラインドと同じ額、2回目はその倍。
//     1回の賭けで上乗せできるのは4回まで。額を打ち込まなくてよいので、初めての人でも迷わない。
//   - 足りない人は持ち点全部（オールイン）で参加できる。分け前は普通のポーカーと同じく、出した額ごとに分ける（サイドポット）。
//     端数は親（D）の次の人から順に配る。オールインに届かない上乗せでも、ほかの人はもう一度動ける（本式より少し緩い）。
//   - 2人のときは親が小さい方のブラインドを出し、1回目の賭けは親から、2回目は親でない方から。
//   - 山札が足りなくなったら、捨てられた札を切り直して使う。
// ジョーカー（詳細設定・最初はなし。2026-10-06 本人承認）: 山に1枚足して53枚。どの札の代わりにもなり、その手で一番強くなる札として数える
//   （同じ役どうしの比べ方も同じ。ジョーカーが入っていない手との差は付けない）。一番強い役に「ファイブカード」（同じ数字5枚）が加わる。
//   作り（Claude の判断）: evaluate がジョーカーを52通りの札に置き替えて一番強いものを選ぶ。手札ではジョーカーを右の端に並べる。CPU はジョーカーを捨てない。
// 遊び方「チップなし（かんたん）」（mode: 'simple'。2026-10-26 本人の依頼で足して最初の設定にした。チップを賭けるのは mode: 'chips'）:
//   賭けをしない。5枚配る → 親の次の人から順に1回交換 → 役の強さで勝負し、一番強い人（同じ強さなら全員）が1勝（s.wins）。
//   詳細設定の回数（hands）だけ勝負して、勝ちの多い人の優勝（同じ数なら同じ順位。終わり方 end は使わない）。チップの欄（chips）は残すが動かない。
// 勝負の結果の画面（2026-10-26 本人の依頼）: 前はだれか1人が「次の勝負へ」を押せば進んだ。いまは残っている全員が OK（手は 'next'）を押すか、
//   ホストの端末で NEXT_MS（10秒）たつ（{ p: -1, t: 'next' }。referee）と次の勝負へ。OK した人は h.ok。CPU は1.5秒で OK する。
//   全員が同時に押すので、この間だけホストが手を足し直す（concurrent。main.js の rebase）。

import { mulberry32, shuffle, tapUp } from './util.js';
import { SUITS, JOKER, suitOf, rankOf, makeDeck, cardEl, backEl, turnUp, fanHand, dragSort, ownOrder, setOwnOrder, peekBox, gapRow } from './cards.js';
import { since } from './party.js';

const START_CHIPS = 1000;
const LEVEL_HANDS = 5;
const CAP = 4;
const NEXT_MS = 10000; // 結果の画面から次の勝負へ自動で進むまで
const HAND_NAMES = ['役なし', 'ワンペア', 'ツーペア', 'スリーカード', 'ストレート', 'フラッシュ', 'フルハウス', 'フォーカード', 'ストレートフラッシュ', 'ファイブカード'];
const HAND_HELP = [
  ['ロイヤルストレートフラッシュ', '同じマークの 10・J・Q・K・A'],
  ['ストレートフラッシュ', '同じマークで5枚の連番'],
  ['フォーカード', '同じ数字4枚'],
  ['フルハウス', '同じ数字3枚＋同じ数字2枚'],
  ['フラッシュ', '5枚とも同じマーク'],
  ['ストレート', '5枚の連番（マークはばらばらでよい）'],
  ['スリーカード', '同じ数字3枚'],
  ['ツーペア', '同じ数字2枚が2組'],
  ['ワンペア', '同じ数字2枚'],
  ['役なし', '一番強い札で比べる'],
];

const pr = (c) => (c === JOKER ? 15 : rankOf(c) === 1 ? 14 : rankOf(c)); // A が一番強い（ジョーカーは並べるときだけ一番右）
const sortCards = (h) => h.sort((a, b) => pr(a) - pr(b) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)));

// 役の強さを [役の番号, 比べる数字…] で返す。大きい方が強い。
// ジョーカーは52通りの札に置き替えて、一番強くなるものを選ぶ（同じ札が2枚になってもよい。同じ数字5枚はファイブカード）
export function evaluate(cards) {
  const j = cards.indexOf(JOKER);
  if (j < 0) return evaluatePlain(cards);
  let best = null;
  for (const su of SUITS) {
    for (let r = 1; r <= 13; r++) {
      const ev = evaluate(cards.map((c, i) => (i === j ? su + r : c)));
      if (!best || compareEval(ev, best) > 0) best = ev;
    }
  }
  return best;
}

function evaluatePlain(cards) {
  const rs = cards.map(pr).sort((a, b) => b - a);
  const flush = cards.every((c) => suitOf(c) === suitOf(cards[0]));
  const count = new Map();
  for (const r of rs) count.set(r, (count.get(r) ?? 0) + 1);
  const groups = [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  let straight = 0;
  if (count.size === 5) {
    if (rs[0] - rs[4] === 4) straight = rs[0];
    else if (rs.join() === '14,5,4,3,2') straight = 5; // A-2-3-4-5
  }
  const g = groups.map((x) => x[0]);
  if (groups[0][1] === 5) return [9, g[0]]; // ジョーカーを使ったときだけ
  if (straight && flush) return [8, straight];
  if (groups[0][1] === 4) return [7, ...g];
  if (groups[0][1] === 3 && groups[1][1] === 2) return [6, ...g];
  if (flush) return [5, ...rs];
  if (straight) return [4, straight];
  if (groups[0][1] === 3) return [3, ...g];
  if (groups[0][1] === 2 && groups[1][1] === 2) return [2, ...g];
  if (groups[0][1] === 2) return [1, ...g];
  return [0, ...rs];
}

export function compareEval(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
  return 0;
}

// 役の札を持ち上げる（2026-12-08 の UI・UX の27回目。本人がおすすめを選んだ。card-games.md）
// Claude の判断: 見せ合いで、役になっている札（handCards）を少し持ち上げ、役に入らない札を薄くする。勝った人の役の札は金の縁。役なしの手はどの札も動かさない。
//   同じ役どうしで勝ち負けが決まったら、場に「Q のペア ＞ 9 のペア」のように決め手を一言（whyText。いちばん強い手と、その次に強い手を比べる）。
//   見せ合いの瞬間に見ていた画面では、ほかの人の札が返り終わってから（liftWait）。描き直しても始めた時刻から数える。あとから開いた画面・動きを減らす設定では、はじめから持ち上げた形。
export function handCards(cards, ev) {
  if (!ev || ev[0] === 0) return [];
  if ([4, 5, 6, 8, 9].includes(ev[0])) return cards.slice(); // ストレート・フラッシュ・フルハウス・ストレートフラッシュ・ファイブカードは5枚とも
  const want = ev[0] === 2 ? [ev[1], ev[2]] : [ev[1]]; // ツーペアは2組、ワンペア・スリーカード・フォーカードは1組
  return cards.filter((c) => c === JOKER || want.includes(pr(c)));
}
const rankWord = (r) => ({ 14: 'A', 13: 'K', 12: 'Q', 11: 'J' }[r] ?? String(r));
export function whyText(evs) {
  const list = evs.filter(Boolean).slice().sort((a, b) => compareEval(b, a));
  const a = list[0];
  const b = list.find((x) => compareEval(x, a) < 0);
  if (!a || !b || a[0] !== b[0]) return '';
  const i = a.findIndex((x, k) => x !== b[k]);
  const pair = (x, y, what) => `${rankWord(x)} の${what} ＞ ${rankWord(y)} の${what}`;
  const rest = () => `残りの札 ${rankWord(a[i])} ＞ ${rankWord(b[i])}`;
  switch (a[0]) {
    case 1: return i === 1 ? pair(a[1], b[1], 'ペア') : `同じ ${rankWord(a[1])} のペア。${rest()}`;
    case 2: return i === 1 ? `上のペア ${rankWord(a[1])} ＞ ${rankWord(b[1])}` : i === 2 ? `下のペア ${rankWord(a[2])} ＞ ${rankWord(b[2])}` : `同じツーペア。${rest()}`;
    case 3: return i === 1 ? pair(a[1], b[1], '3枚') : `同じ ${rankWord(a[1])} の3枚。${rest()}`;
    case 7: return i === 1 ? pair(a[1], b[1], '4枚') : `同じ ${rankWord(a[1])} の4枚。${rest()}`;
    case 6: return i === 1 ? pair(a[1], b[1], '3枚') : pair(a[2], b[2], 'ペア');
    case 9: return pair(a[1], b[1], '5枚');
    case 4: case 8: return `いちばん上の札 ${rankWord(a[1])} ＞ ${rankWord(b[1])}`;
    default: return i === 1 ? `いちばん強い札 ${rankWord(a[1])} ＞ ${rankWord(b[1])}` : `${i}番目に強い札 ${rankWord(a[i])} ＞ ${rankWord(b[i])}`; // フラッシュ・役なし
  }
}
const liftAt = new Map(); // 見せ合いを見た時刻（新しく届いた局面で初めて見たときだけ）
function liftWait(key, fresh, total) {
  const now = Date.now();
  if (fresh && !liftAt.has(key)) {
    liftAt.set(key, now);
    if (liftAt.size > 50) liftAt.delete(liftAt.keys().next().value);
  }
  const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return quiet || !liftAt.has(key) ? 0 : Math.max(0, total - (now - liftAt.get(key)));
}

export const handName = (ev) => (ev[0] === 8 && ev[1] === 14 ? 'ロイヤルストレートフラッシュ' : HAND_NAMES[ev[0]]);

const blinds = (no) => {
  const k = Math.floor((no - 1) / LEVEL_HANDS);
  return [10 * 2 ** k, 20 * 2 ** k];
};

/* ---------- 進行 ---------- */

const range = (n) => Array.from({ length: n }, (_, i) => i);
const isAlive = (s, p) => s.outAt[p] === null;
const inHand = (s, p) => s.h.cards[p] !== null && !s.h.folded[p];
const canBet = (s, p) => inHand(s, p) && s.chips[p] > 0;
const live = (s) => range(s.n).filter((p) => inHand(s, p));

function nextAlive(s, from) {
  for (let k = 1; k <= s.n; k++) {
    const q = (((from + k) % s.n) + s.n) % s.n;
    if (isAlive(s, q)) return q;
  }
  return from;
}

function pay(s, p, amount) {
  const x = Math.min(amount, s.chips[p]);
  s.chips[p] -= x;
  s.h.bet[p] += x;
  s.h.total[p] += x;
  return x;
}

function nextToAct(s, from) {
  const h = s.h;
  for (let k = 1; k <= s.n; k++) {
    const q = (from + k) % s.n;
    if (canBet(s, q) && (!h.acted[q] || h.bet[q] < h.maxBet)) return q;
  }
  return null;
}

function startHand(s) {
  s.handNo += 1;
  s.dealer = nextAlive(s, s.dealer);
  const players = range(s.n).filter((p) => isAlive(s, p));
  const [small, big] = blinds(s.handNo);
  const sb = players.length === 2 ? s.dealer : nextAlive(s, s.dealer);
  const bb = nextAlive(s, sb);
  const deck = shuffle(makeDeck(s.rules.joker === true ? 1 : 0), mulberry32(s.seed + s.handNo * 7919));
  const cards = Array(s.n).fill(null);
  for (const p of players) cards[p] = sortCards(deck.splice(-5));
  s.h = {
    no: s.handNo, dealer: s.dealer, sb, bb, small, big, deck, muck: [], shuffles: 0, cards,
    folded: Array(s.n).fill(false), bet: Array(s.n).fill(0), total: Array(s.n).fill(0), acted: Array(s.n).fill(false),
    drew: Array(s.n).fill(null), maxBet: 0, raises: 1, unit: big, phase: 'bet1', toAct: null, result: null,
    startChips: s.chips.slice(), ok: Array(s.n).fill(false),
  };
  if (simple(s)) { // チップなし: 賭けずにすぐ交換から
    s.h.phase = 'draw';
    s.h.toAct = nextDrawer(s, s.dealer);
    return;
  }
  pay(s, sb, small);
  pay(s, bb, big);
  s.h.maxBet = Math.max(...s.h.bet);
  s.h.toAct = nextToAct(s, bb);
  if (s.h.toAct === null) endBetting(s);
}

function nextDrawer(s, from) {
  for (let k = 1; k <= s.n; k++) {
    const q = (from + k) % s.n;
    if (inHand(s, q) && s.h.drew[q] === null) return q;
  }
  return null;
}

function startBet2(s) {
  const h = s.h;
  h.phase = 'bet2';
  h.bet = h.bet.map(() => 0);
  h.acted = h.acted.map(() => false);
  h.maxBet = 0;
  h.raises = 0;
  h.unit = h.big * 2;
  h.toAct = live(s).filter((p) => canBet(s, p)).length >= 2 ? nextToAct(s, h.dealer) : null;
  if (h.toAct === null) showdown(s);
}

function endBetting(s) {
  const h = s.h;
  if (h.phase === 'bet1') {
    h.phase = 'draw';
    h.toAct = nextDrawer(s, h.dealer);
  } else {
    showdown(s);
  }
}

const simple = (s) => s.rules.mode === 'simple';

// チップなし: 一番強い人（同じ強さなら全員）が1勝
function showdownSimple(s) {
  const h = s.h;
  const ps = live(s);
  const ev = {};
  for (const p of ps) ev[p] = evaluate(h.cards[p]);
  const best = ps.reduce((a, b) => (compareEval(ev[b], ev[a]) > 0 ? b : a));
  const got = Array(s.n).fill(0);
  for (const p of ps) if (compareEval(ev[p], ev[best]) === 0) { got[p] = 1; s.wins[p] += 1; }
  h.result = { kind: 'show', ev, got };
  finishHand(s);
}

// 出した額ごとに分け前（ポット）を作り、それぞれ一番強い人が取る
function showdown(s) {
  const h = s.h;
  const ps = live(s);
  const ev = {};
  for (const p of ps) ev[p] = evaluate(h.cards[p]);
  const order = range(s.n).map((k) => (h.dealer + 1 + k) % s.n); // 端数を配る順
  const got = Array(s.n).fill(0);
  const levels = [...new Set(h.total.filter((x) => x > 0))].sort((a, b) => a - b);
  let prev = 0;
  let dead = 0;
  let lastWinners = ps;
  for (const lv of levels) {
    let amount = dead;
    for (let i = 0; i < s.n; i++) amount += Math.min(h.total[i], lv) - Math.min(h.total[i], prev);
    prev = lv;
    const elig = ps.filter((p) => h.total[p] >= lv);
    if (!elig.length) { dead = amount; continue; }
    dead = 0;
    const best = elig.reduce((a, b) => (compareEval(ev[b], ev[a]) > 0 ? b : a));
    const winners = order.filter((p) => elig.includes(p) && compareEval(ev[p], ev[best]) === 0);
    split(got, winners, amount);
    lastWinners = winners;
  }
  if (dead) split(got, lastWinners, dead);
  got.forEach((x, p) => { s.chips[p] += x; });
  h.result = { kind: 'show', ev, got };
  finishHand(s);
}

function split(got, winners, amount) {
  const each = Math.floor(amount / winners.length);
  winners.forEach((p, i) => { got[p] += each + (i < amount - each * winners.length ? 1 : 0); });
}

function winByFold(s, p) {
  const got = Array(s.n).fill(0);
  got[p] = s.h.total.reduce((a, b) => a + b, 0);
  s.chips[p] += got[p];
  s.h.result = { kind: 'fold', got };
  finishHand(s);
}

function finishHand(s) {
  const h = s.h;
  h.phase = 'end';
  h.toAct = null;
  const busted = range(s.n).filter((p) => isAlive(s, p) && s.chips[p] === 0).sort((a, b) => h.startChips[a] - h.startChips[b]);
  for (const p of busted) { s.outAt[p] = s.handNo; s.outOrder.push(p); }
  const alive = range(s.n).filter((p) => isAlive(s, p));
  if (simple(s)) {
    if (s.handNo >= s.rules.hands) {
      s.over = true;
      s.ranking = range(s.n).sort((a, b) => s.wins[b] - s.wins[a]);
    }
    return;
  }
  if (alive.length <= 1 || (s.rules.end === 'hands' && s.handNo >= s.rules.hands)) {
    s.over = true;
    const byChips = alive.slice().sort((a, b) => s.chips[b] - s.chips[a]);
    s.ranking = [...byChips, ...s.outOrder.slice().reverse()];
  }
}

function drawCards(s, k) {
  const h = s.h;
  const got = [];
  while (got.length < k) {
    if (!h.deck.length) {
      if (!h.muck.length) break;
      h.shuffles += 1;
      h.deck = shuffle(h.muck, mulberry32(s.seed + h.no * 7919 + h.shuffles * 104729));
      h.muck = [];
    }
    got.push(h.deck.pop());
  }
  return got;
}

const clone = (s) => ({
  ...s, chips: s.chips.slice(), outAt: s.outAt.slice(), outOrder: s.outOrder.slice(), ...(s.wins ? { wins: s.wins.slice() } : {}),
  h: s.h && {
    ...s.h, deck: s.h.deck.slice(), muck: s.h.muck.slice(), cards: s.h.cards.map((c) => c && c.slice()),
    folded: s.h.folded.slice(), bet: s.h.bet.slice(), total: s.h.total.slice(), acted: s.h.acted.slice(), drew: s.h.drew.slice(),
    ok: (s.h.ok ?? Array(s.n).fill(false)).slice(),
  },
});

/* ---------- CPU ---------- */

// 捨てる札の位置。ジョーカーは必ず残す
function chooseDiscards(cards, ev) {
  const all = [0, 1, 2, 3, 4].filter((i) => cards[i] !== JOKER);
  const joker = all.length < 5;
  if (ev[0] >= 4) return []; // ストレート以上は交換しない
  // あと1枚でフラッシュ・ストレート（ジョーカーはどちらにも足りない1枚として数える）
  const oneAway = () => {
    for (const i of all) {
      const rest = cards.filter((c, j) => j !== i && c !== JOKER);
      if (rest.every((c) => suitOf(c) === suitOf(rest[0]))) return [i];
      for (const ace of joker ? [14, 1] : [14]) { // A を 1 とみなすのはジョーカーのときだけ（なしのときは前と同じ選び方にする）
        const rs = rest.map((c) => (pr(c) === 14 ? ace : pr(c))).sort((a, b) => a - b);
        if (new Set(rs).size === rs.length && rs[rs.length - 1] - rs[0] <= 4) return [i];
      }
    }
    return null;
  };
  // ジョーカーで作った小さいワンペアなら、フラッシュ・ストレートを狙う方を先に見る
  if (joker && ev[0] === 1 && ev[1] < 11) {
    const d = oneAway();
    if (d) return d;
  }
  if (ev[0] >= 1) { // 組になっている数字は残す
    const keep = new Set(ev.slice(1, ev[0] === 2 ? 3 : 2));
    return all.filter((i) => !keep.has(pr(cards[i])));
  }
  const d = oneAway();
  if (d) return d;
  const top = all.reduce((a, b) => (pr(cards[b]) > pr(cards[a]) ? b : a));
  return all.filter((i) => i !== top || pr(cards[top]) < 13);
}

function strength(s, p) {
  const cards = s.h.cards[p];
  const ev = evaluate(cards);
  const pre = s.h.phase === 'bet1';
  if (ev[0] >= 3) return pre ? 3.2 : 3.6; // ジョーカーがあれば、それで一番強くなる役で見る（evaluate）
  if (ev[0] === 2) return pre ? 2.8 : 2.8;
  if (ev[0] === 1) return ev[1] >= 11 ? (pre ? 2.2 : 2) : 1.4;
  if (pre && chooseDiscards(cards, ev).length === 1) return 1.3; // あと1枚の見込み
  return pr(cards[4]) === 14 ? 0.8 : 0.3;
}

/* ---------- 画面 ---------- */

let pick = { key: null, idx: [] }; // 交換で捨てる札（通信で描き直されても消えないよう外に持つ）
let helpOpen = false;

function logText(s, nameP) {
  const L = s.last;
  if (!L) return '';
  const name = nameP(L.p);
  switch (L.t) {
    case 'fold': return `${name}は降りた（フォールド）`;
    case 'check': return `${name}はチェック（賭けずに回す）`;
    case 'call': return `${name}がコール（${L.amount}出して合わせた）${L.allin ? '・オールイン' : ''}`;
    case 'raise': return `${name}がレイズ（${L.to}まで上乗せ）${L.allin ? '・オールイン' : ''}`;
    case 'draw': return L.n ? `${name}が${L.n}枚交換した` : `${name}は交換しなかった`;
    case 'next': return `第${s.handNo}回の勝負を始めます`;
    case 'ok': return `${name}が OK（次の勝負を待っています）`;
    default: return '';
  }
}

export default {
  id: 'poker',
  name: 'ポーカー',
  icon: '♠',
  desc: '5枚配って1回だけ交換し、役の強さでチップを取り合う（5カードドロー）',
  ready: true,
  multi: true,
  minPlayers: 2,
  maxPlayers: 6,
  settings: [
    { key: 'mode', label: '遊び方', desc: 'チップなし: 賭けずに、交換したあと役の強さだけで勝負（勝ちの多い人の優勝）。チップを賭ける: 本式に近いポーカー', def: 'simple', choices: [['simple', 'チップなし（かんたん）'], ['chips', 'チップを賭ける']] },
    { key: 'end', label: '終わり方', desc: 'チップを賭けるときだけ。「最後の1人まで」はチップが無くなった人から抜ける。「決めた回数で」はその回数でチップが一番多い人の勝ち', def: 'last', choices: [['last', '最後の1人まで'], ['hands', '決めた回数で']] },
    { key: 'hands', label: '回数', desc: '勝負する回数（チップなしのとき・チップを賭けて「決めた回数で」のとき）', def: 10, choices: [[5, '5回'], [10, '10回'], [20, '20回']] },
    { key: 'joker', label: 'ジョーカー', desc: '1枚入れる（53枚）。どの札の代わりにもなり、一番強くなる札として数える。同じ数字5枚の「ファイブカード」が一番強い役になる', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const s = {
      n, seed, rules: { mode: 'simple', end: 'last', hands: 10, ...rules }, chips: Array(n).fill(START_CHIPS), outAt: Array(n).fill(null), outOrder: [],
      handNo: 0, dealer: -1, h: null, over: false, ranking: null, step: 0, last: null,
    };
    if (simple(s)) s.wins = Array(n).fill(0);
    startHand(s);
    return s;
  },

  turn(s) { return s.over || s.h.phase === 'end' ? null : s.h.toAct; },
  canAct(s, p) {
    if (s.over) return false;
    if (s.h.phase === 'end') return isAlive(s, p) && !s.h.ok?.[p];
    return s.h.toAct === p;
  },
  // 結果の画面ではみんなが同時に OK を押すので、ホストが手を足し直す（main.js の rebase）
  concurrent(s) { return !s.over && s.h.phase === 'end'; },
  referee(s) { return !s.over && s.h.phase === 'end' ? { key: 'next' + s.handNo, ms: NEXT_MS, move: { t: 'next' } } : null; },
  result(s) {
    if (!s.over) return null;
    if (!simple(s)) {
      // 回数制で最後に持ち点が同じなら同点優勝（2026-11-19 本人の決定。前は席の番号が小さい人）。1人だけ残って終わったときは必ず1人
      const most = s.chips[s.ranking[0]];
      const tied = s.ranking.filter((p) => s.outAt[p] === null && s.chips[p] === most);
      // 席ごとの順位: 残っている人は持ち点で（同じなら同じ順位）、脱落した人は並びの順のまま
      const place = range(s.n).map((p) => (s.outAt[p] === null ? 1 + s.chips.filter((v, q) => s.outAt[q] === null && v > s.chips[p]).length : s.ranking.indexOf(p) + 1));
      return tied.length > 1 ? { winner: null, winners: tied, ranking: s.ranking, place } : { winner: s.ranking[0], ranking: s.ranking, place };
    }
    const top = Math.max(...s.wins);
    const winners = s.ranking.filter((p) => s.wins[p] === top);
    const place = s.wins.map((v) => 1 + s.wins.filter((x) => x > v).length); // 同じ勝ち数なら同じ順位
    // winners は同点優勝のときだけ（あると、sound.js の endSound がほかの全員を負けにする）
    return { winner: winners.length === 1 ? winners[0] : null, ...(winners.length > 1 ? { winners } : {}), ranking: s.ranking, pts: s.wins.slice(), place };
  },
  startSound: 'shuffle',
  // 効果音（sound.js の名前）。a = 前の局面、b = 今の局面、m = 打たれた手、me = 自分の番号
  sound(a, b, m) {
    if (m.t === 'next') return b.handNo !== a.handNo ? 'shuffle' : 'pop';
    if (b.h.phase === 'end' && a.h.phase !== 'end') return 'chip'; // 勝負が付いてチップを集める
    return m.t === 'draw' ? 'card' : m.t === 'call' || m.t === 'raise' ? 'chip' : 'pop';
  },
  cpuDelay(s) { return s.h?.phase === 'end' ? 1500 : 600; }, // 勝負の結果の OK（全員の OK か10秒で次へ）

  resultText(res, me, pn) {
    if (res.winners?.length > 1) {
      if (res.winners.includes(me)) return 'あなたも優勝！（同点）🎉';
      return `${res.winners.map(pn).join('・')}が同点で優勝！`;
    }
    if (me >= 0) {
      const i = res.place[me];
      return i === 1 ? 'あなたの優勝！🎉' : `あなたは${i}位`;
    }
    return `${pn(res.winner)}の優勝！`;
  },
  phaseText(s) { return s.h.phase === 'end' ? `第${s.handNo}回の勝負がつきました` : ''; },

  apply(s0, m) {
    if (m?.p === -1) { // 結果の画面で10秒たった
      if (m.t !== 'next' || s0.over || s0.h.phase !== 'end') return null;
      const s = clone(s0);
      s.step += 1;
      startHand(s);
      s.last = { p: -1, t: 'next' };
      return s;
    }
    if (!m || !Number.isInteger(m.p) || !this.canAct(s0, m.p)) return null;
    const s = clone(s0);
    const h = s.h;
    const p = m.p;
    s.step += 1;

    if (h.phase === 'end') {
      if (m.t !== 'next') return null;
      h.ok[p] = true;
      if (range(s.n).every((q) => !isAlive(s, q) || h.ok[q])) {
        startHand(s);
        s.last = { p, t: 'next' };
      } else s.last = { p, t: 'ok' };
      return s;
    }

    if (h.phase === 'draw') {
      const idx = m.idx;
      if (m.t !== 'draw' || !Array.isArray(idx) || idx.length > 5 || new Set(idx).size !== idx.length
        || !idx.every((i) => Number.isInteger(i) && i >= 0 && i < 5)) return null;
      const keep = h.cards[p].filter((_, i) => !idx.includes(i));
      // 先に引いてから、捨てた札を捨て札へ入れる（山が尽きて捨て札をまぜ直すとき、いま捨てた札を引き直さないように。2026-11-19 の Codex の点検）。
      // それでも足りないとき（ほかの捨て札も無い）だけ、いま捨てた札もまぜて残りを引く（手札を5枚に保つ）
      const gone = h.cards[p].filter((_, i) => idx.includes(i));
      const got = drawCards(s, idx.length);
      h.muck.push(...gone);
      if (got.length < idx.length) got.push(...drawCards(s, idx.length - got.length));
      h.cards[p] = sortCards([...keep, ...got]);
      h.drew[p] = idx.length;
      s.last = { p, t: 'draw', n: idx.length };
      h.toAct = nextDrawer(s, p);
      if (h.toAct === null) {
        if (simple(s)) showdownSimple(s);
        else startBet2(s);
      }
      return s;
    }

    const need = h.maxBet - h.bet[p];
    if (m.t === 'fold') {
      if (need <= 0) return null; // 只で回せるときは降りない
      h.folded[p] = true;
      h.muck.push(...h.cards[p]);
      s.last = { p, t: 'fold' };
    } else if (m.t === 'check') {
      if (need !== 0) return null;
      s.last = { p, t: 'check' };
    } else if (m.t === 'call') {
      if (need <= 0) return null;
      const x = pay(s, p, need);
      s.last = { p, t: 'call', amount: x, allin: s.chips[p] === 0 };
    } else if (m.t === 'raise') {
      const others = live(s).some((q) => q !== p && s.chips[q] > 0);
      if (h.raises >= CAP || s.chips[p] <= need || !others) return null;
      pay(s, p, h.maxBet + h.unit - h.bet[p]);
      h.maxBet = Math.max(h.maxBet, h.bet[p]);
      h.raises += 1;
      h.acted = h.acted.map(() => false);
      s.last = { p, t: 'raise', to: h.bet[p], allin: s.chips[p] === 0 };
    } else {
      return null;
    }
    h.acted[p] = true;

    const left = live(s);
    if (left.length === 1) { winByFold(s, left[0]); return s; }
    const next = nextToAct(s, p);
    if (next === null) endBetting(s);
    else h.toAct = next;
    return s;
  },

  // CPU: 役の強さに少しのゆらぎを足して、上乗せ・合わせる・降りるを決める。読み合いはしない
  cpu(s, p) {
    const h = s.h;
    if (h.phase === 'end') return { t: 'next' };
    if (h.phase === 'draw') return { t: 'draw', idx: chooseDiscards(h.cards[p], evaluate(h.cards[p])) };
    const need = h.maxBet - h.bet[p];
    const canRaise = h.raises < CAP && s.chips[p] > need && live(s).some((q) => q !== p && s.chips[q] > 0);
    const str = strength(s, p) + Math.random() * 0.8 - 0.4;
    if (need === 0) return canRaise && (str >= 2.4 || Math.random() < 0.08) ? { t: 'raise' } : { t: 'check' };
    if (canRaise && str >= 2.7) return { t: 'raise' };
    if (str >= 1.2 || (need <= h.unit && str >= 0.7) || Math.random() < 0.1) return { t: 'call' };
    return { t: 'fold' };
  },

  // 観戦の人の「みんなの手札を開く」（2026-11-19 の UI・UX の10回目。room.md）: 全員の手札を開いた欄（cards.js の peekBox）。main.js が観戦の人の画面の盤の下に足す
  peekHands(s, o) { return s.h ? peekBox(s.h.cards.map((h, p) => ({ name: o.names[p], cards: (h ?? []).map((c) => cardEl(c)), note: !h ? '抜けた' : s.h.folded[p] ? 'おりた' : '' }))) : null; },

  render(root, s, o) {
    const h = s.h;
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const key = `${s.seed}:${s.handNo}:${me}`; // 種を入れないと、始め直した対局の同じ回に、前に選んだ札の場所が残る
    if (pick.key !== key) pick = { key, idx: [] };
    const draw = () => this.render(root, s, o);
    const shown = h.phase === 'end' && h.result.kind === 'show';
    const potTotal = h.total.reduce((a, b) => a + b, 0);
    // 優勝した人の札を光らせる。同点優勝なら全員（result の winners。2026-11-20 の Codex の点検。前は ranking の先頭の1人だけだった）
    const fin = this.result(s);
    const tops = fin ? (fin.winners ?? [fin.winner]) : [];
    // 役の札を持ち上げる（上の handCards）。ほかの人の札は (席の順 − 1)×120ms＋j×50ms 遅れて 420ms で返るので、最後の札が返り終わってから
    const lift = shown ? liftWait(`pk:${s.seed}:${s.handNo}`, o.fresh && root.isConnected, (s.n - 2) * 120 + 4 * 50 + 420 + 80) : 0;
    const liftEls = [];
    const tells = []; // 札が返り終わったら新しい数に替える所（勝った数・持ち点）
    // 勝ち負けが分かる字は、札が返り終わるまで見せない（決め手の一言 .pk-why と同じ動き）
    const late = (e) => { if (lift > 0) { e.classList.add('pk-wait'); e.style.setProperty('--d', `${Math.round(lift)}ms`); } return e; };
    const got = (p) => h.result?.got[p] || 0;
    const winsNow = (p, done) => s.wins[p] - (done || !got(p) ? 0 : 1);
    const chipsNow = (p, done) => s.chips[p] - (done ? 0 : got(p));
    const tell = (e, text) => { e.textContent = text(!(lift > 0)); if (lift > 0) tells.push(() => { e.textContent = text(true); }); };
    const markLift = (els, cards, p) => {
      const use = handCards(cards, h.result.ev[p]);
      if (!use.length) return; // 役なしはどの札も動かさない
      els.forEach((e, j) => liftEls.push([e, use.includes(cards[j]) ? (h.result.got[p] > 0 ? ['pk-up', 'pk-won'] : ['pk-up']) : ['pk-dim']]));
    };

    root.innerHTML = '';
    root.className = 'board pk';

    const opps = document.createElement('div');
    opps.className = 'cc-opps pk-opps';
    for (let k = me === null ? 0 : 1; k < s.n; k++) {
      const p = ((me ?? 0) + k) % s.n;
      const chip = document.createElement('div');
      chip.className = 'cc-opp' + (this.turn(s) === p ? ' turn' : '');
      if (tops.includes(p)) liftEls.push([chip, ['won']]);
      const name = document.createElement('div');
      name.className = 'cc-opp-name';
      name.textContent = (h.dealer === p ? 'Ⓓ ' : '') + o.names[p];
      const info = document.createElement('div');
      info.className = 'cc-opp-count';
      tell(info, (done) => (simple(s) ? `${winsNow(p, done)}勝` : isAlive(s, p) || h.cards[p] ? `持ち点 ${chipsNow(p, done)}` : '脱落'));
      chip.append(name, info);
      if (!simple(s) && h.cards[p] && (h.bet[p] || h.phase !== 'end')) {
        const b = document.createElement('div');
        b.className = 'pk-bet';
        b.textContent = h.phase === 'end' ? '' : `賭け ${h.bet[p]}`;
        if (b.textContent) chip.append(b);
      }
      if (h.cards[p]) {
        const row = document.createElement('div');
        row.className = 'pk-mini';
        const open = shown && !h.folded[p];
        h.cards[p].forEach((c, j) => {
          const e = open ? cardEl(c) : backEl();
          if (open) turnUp(e, `pk:${s.seed}:${s.handNo}:${p}:${j}`, o.fresh, (k - 1) * 120 + j * 50); // 見せ合いで札がくるっと返る（2026-11-06）
          // 札を配る動き（2026-11-09。main.js の flyPlay）: 勝負ごとに、場から伏せた札が配られてくる（勝負の番号を鍵に入れて、勝負が変わったら新しい札として飛ばす）
          else Object.assign(e.dataset, { fly: `pk:${s.handNo}:${p}:${j}`, flyFrom: 'table', flyDeal: '' });
          row.append(e);
        });
        if (open && h.result.ev[p]) markLift([...row.children], h.cards[p], p);
        if (!h.folded[p]) chip.append(row);
      }
      const tags = [];
      if (h.result?.got[p]) tags.push(['rank', simple(s) ? '勝ち！' : `+${h.result.got[p]}`]);
      if (h.phase === 'end' && !s.over && h.ok?.[p]) tags.push(['ok', 'OK✓']);
      if (shown && !h.folded[p] && h.result.ev[p]) tags.push(['prev', handName(h.result.ev[p])]); // 脱落した席は札が無く（cards が null・folded は false）役も無い
      if (h.folded[p]) tags.push(['away', '降りた']);
      else if (h.cards[p] && s.chips[p] === 0 && h.phase !== 'end') tags.push(['last', 'オールイン']);
      if (h.drew[p] !== null && h.phase !== 'end') tags.push(['away', `${h.drew[p]}枚交換`]);
      if (o.away[p]) tags.push(['away', '応答なし']);
      else if (o.sub?.[p]) tags.push(['away', 'CPU が代わりに']);
      for (const [cls, text] of tags) {
        const t = document.createElement('span');
        t.className = 'cc-tag ' + cls;
        t.textContent = text;
        if (cls === 'rank' || cls === 'prev') late(t);
        chip.append(t);
      }
      opps.append(chip);
    }
    root.append(opps);

    const table = document.createElement('div');
    table.className = 'pk-table';
    if (fin && lift > 0) table.dataset.endHold = String(Math.round(lift + 300)); // 判子と勝ち負けの音・文は、札が返って役の札が持ち上がってから（main.js の render）
    table.dataset.flySrc = 'table'; // 配る札が飛んでくる所（2026-11-09）
    const phaseName = { bet1: '1回目の賭け', draw: '札の交換', bet2: '2回目の賭け', end: '勝負' }[h.phase];
    const limit = s.rules.end === 'hands' ? ` / ${s.rules.hands}回` : '';
    table.innerHTML = simple(s)
      ? `<div class="pk-pot">チップなし</div><div class="pk-meta">第${s.handNo}回 / ${s.rules.hands}回・${phaseName}・交換したら役の強さで勝負</div>`
      : `<div class="pk-pot">場のチップ <b>${potTotal}</b></div>`
        + `<div class="pk-meta">第${s.handNo}回${limit}・${phaseName}・ブラインド ${h.small}/${h.big}</div>`;
    // 同じ役どうしの決め手（上の whyText）。札が持ち上がるのと一緒に出す
    const why = shown ? whyText(Object.values(h.result.ev)) : '';
    if (why) {
      const w = document.createElement('div');
      w.className = 'pk-why' + (lift > 0 ? ' late' : '');
      if (lift > 0) w.style.setProperty('--d', `${Math.round(lift)}ms`);
      w.textContent = why;
      table.append(w);
    }
    root.append(table);

    const log = document.createElement('p');
    log.className = 'cc-log';
    log.textContent = logText(s, nameP);
    root.append(log);

    if (s.ranking) {
      const list = document.createElement('ol');
      list.className = 'df-ranking';
      late(list);
      for (const p of s.ranking) {
        const li = document.createElement('li');
        if (fin) li.value = fin.place[p]; // 同じ勝ち数・持ち点なら同じ番号
        li.textContent = simple(s) ? `${nameP(p)}（${s.wins[p]}勝）` : `${nameP(p)}（持ち点 ${s.chips[p]}）`;
        list.append(li);
      }
      root.append(list);
    }

    if (me !== null && h.cards[me]) {
      const myTurn = o.canMove;
      const head = document.createElement('div');
      head.className = 'cc-hand-head';
      const ev = evaluate(h.cards[me]);
      const mine = document.createElement('span');
      tell(mine, (done) => (simple(s) ? `${nameP(me)}（${winsNow(me, done)}勝）` : `${nameP(me)}（${h.dealer === me ? 'Ⓓ 親・' : ''}持ち点 ${chipsNow(me, done)}・賭け ${h.bet[me]}）`));
      const now = document.createElement('small');
      now.textContent = h.folded[me] ? 'この勝負は降りました' : `いまの役: ${handName(ev)}`;
      if (got(me)) now.append(late(Object.assign(document.createElement('span'), { textContent: simple(s) ? '／ この勝負に勝ち！' : `／ +${got(me)} 獲得` })));
      head.append(mine, now);
      root.append(head);

      const hand = document.createElement('div');
      hand.className = 'pk-hand';
      const drawing = myTurn && h.phase === 'draw';
      const ownKey = `pk:${s.seed}:${s.handNo}:${me}`; // 手札を指でずらして並べ替える（2026-11-16。cards.js の dragSort）: 自分の画面だけ。選んだ札は手札の何枚目か（i）のまま送る
      const shownHand = ownOrder(ownKey, h.cards[me]);
      const used = new Set();
      shownHand.forEach((c) => {
        const i = h.cards[me].findIndex((x, k) => x === c && !used.has(k));
        used.add(i);
        const e = cardEl(c, drawing ? 'button' : 'div');
        // 札を配る動き（2026-11-09）: 場から裏向きで飛んできて表に返る。鍵は札の名前なので、交換で入った札も場から飛んでくる
        Object.assign(e.dataset, { fly: `pk:${s.handNo}:m:${c}`, flyFrom: 'table', flyTurn: '', flyDeal: '' });
        if (h.folded[me]) e.classList.add('folded');
        if (drawing) {
          if (pick.idx.includes(i)) e.classList.add('selected');
          e.onclick = () => {
            pick.idx = pick.idx.includes(i) ? pick.idx.filter((x) => x !== i) : [...pick.idx, i];
            draw();
          };
        }
        hand.append(e);
      });
      if (shown && !h.folded[me] && h.result.ev[me]) markLift([...hand.children], shownHand, me);
      fanHand(hand, myTurn && !h.folded[me]); // 手札を扇形に持つ（2026-11-10）
      if (!o.watching) dragSort(hand, (order) => { setOwnOrder(ownKey, order.map((k) => shownHand[k])); draw(); });
      root.append(hand);

      if (myTurn && h.phase !== 'end') {
        const actions = document.createElement('div');
        actions.className = 'cc-actions';
        const btn = (text, variant, move) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn ' + variant;
          b.textContent = text;
          b.onclick = () => o.onMove(move);
          actions.append(b);
        };
        const hint = document.createElement('p');
        hint.className = 'pk-hint';
        if (drawing) {
          hint.textContent = '捨てる札をタップして選び、交換します（何枚でも・0枚でもよい）';
          btn(pick.idx.length ? `選んだ${pick.idx.length}枚を交換` : '交換しない', 'primary', { t: 'draw', idx: pick.idx.slice().sort() });
        } else {
          const need = h.maxBet - h.bet[me];
          const canRaise = h.raises < CAP && s.chips[me] > need && live(s).some((q) => q !== me && s.chips[q] > 0);
          const raiseTo = Math.min(h.maxBet + h.unit, h.bet[me] + s.chips[me]);
          if (need > 0) {
            hint.textContent = `${need}出せば勝負を続けられます。降りると、ここまで賭けた分はもどりません`;
            btn('降りる（フォールド）', 'secondary', { t: 'fold' });
            btn(s.chips[me] <= need ? `合わせる（オールイン ${s.chips[me]}）` : `合わせる（コール ${need}）`, 'primary', { t: 'call' });
          } else {
            hint.textContent = 'チップを出さずに次の人へ回すか、上乗せできます';
            btn('そのまま（チェック）', 'primary', { t: 'check' });
          }
          if (canRaise) btn(`上乗せ（${h.maxBet ? 'レイズ' : 'ベット'} ${raiseTo}まで）`, 'secondary', { t: 'raise' });
        }
        root.append(hint, actions);
      }
    }

    // 役の札を持ち上げる（上の handCards）: 返り終わるまでは待ってから付ける（付けると translate と opacity が .3秒で動く）
    if (liftEls.length || tells.length) {
      const on = () => { for (const [e, cls] of liftEls) e.classList.add(...cls); for (const f of tells) f(); };
      if (lift > 0) setTimeout(on, lift);
      else on();
    }

    if (h.phase === 'end' && !s.over) {
      // 全員の OK か10秒で次の勝負へ。残りの秒数は各自の画面に出てからの時間（ホストの時計と少しずれる）。ボタンと字は手札の下に足し、ボタンは画面の下の端に付く（cards.js の gapRow）
      const key = `pk:${s.seed}:${s.handNo}`;
      const alive = range(s.n).filter((p) => isAlive(s, p));
      const okN = alive.filter((p) => h.ok?.[p]).length;
      const note = document.createElement('p');
      note.className = 'pk-hint';
      const b = document.createElement('button');
      const tick = () => {
        if (!note.isConnected && note.dataset.on) return;
        note.dataset.on = '1';
        const left = Math.max(0, Math.ceil((NEXT_MS - since(key)) / 1000));
        note.textContent = `OK ${okN}/${alive.length}人・全員そろうか、あと${left}秒で次の勝負へ`;
        b.dataset.left = left; // 低い画面では上の字が画面の外なので、ボタンにも秒数を出す（style.css の ::after）
        setTimeout(tick, 250);
      };
      tick();
      root.append(note);
      if (me !== null && isAlive(s, me) && !o.watching) {
        b.type = 'button';
        b.className = 'btn primary';
        const to = document.createElement('span'); // 幅の狭い画面では出さない（style.css）
        to.className = 'pk-to';
        to.textContent = '（次の勝負へ）';
        b.append('OK', to);
        tapUp(b, () => o.onMove({ t: 'next' })); // 押している間にほかの人が OK すると作り直される
        root.append(gapRow(o.canMove ? b : h.ok?.[me] ? 'OK ✓' : ''));
      }
    }

    const help = document.createElement('details');
    help.className = 'pk-help';
    help.open = helpOpen;
    help.ontoggle = () => { helpOpen = help.open; };
    help.innerHTML = '<summary>役の強さ（上ほど強い）</summary>';
    const ol = document.createElement('ol');
    const rows = s.rules.joker === true ? [['ファイブカード', '同じ数字5枚（ジョーカーを使ったときだけ）'], ...HAND_HELP] : HAND_HELP;
    for (const [n, d] of rows) {
      const li = document.createElement('li');
      li.innerHTML = `<b>${n}</b> ${d}`;
      ol.append(li);
    }
    help.append(ol);
    if (s.rules.joker === true) {
      const note = document.createElement('p');
      note.textContent = 'ジョーカーはどの札の代わりにもなり、その手で一番強くなる札として数えます（ジョーカーが無い手と同じ強さなら引き分け）。';
      help.append(note);
    }
    root.append(help);
  },
};

