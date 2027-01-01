// ブラックジャック。1〜6人がそれぞれ親（ディーラー。いつも CPU）と勝負する。お金は賭けず点数だけ。
// 持ち点100から始め、毎回10を賭ける。最初の2枚で21（ブラックジャック）なら1.5倍の15をもらえる。
// ダブル（賭けを倍にして1枚だけ引く）はあり。決めた回数（最初は5回）で持ち点が多い人の勝ち。
// 親は合計が17以上になったら引くのをやめる（ソフト17でも止まる）。以上は 2026-10-05 本人承認。
// スプリット（詳細設定。最初はなし。2026-10-06 本人承認）: 最初の2枚が同じ数字なら2つの手に分け、賭けもそれぞれ10。分けるのは1回だけ・
//   分けたあとのダブルはあり・A を分けたら1枚ずつ引いて終わり・分けたあとの21はブラックジャック扱いにしない。
//   作り（Claude の判断）: 1つ目の手を hands[p] で遊び、2つ目の手の最初の1枚は wait[p] で待たせる。1つ目が終わったら fin[p] へ移し、
//   2つ目の手に2枚目を配って hands[p] で遊ぶ。どちらの手の番かを手の h（0 / 1）に入れ、1つ目への手が2回届いても2つ目に効かないようにする。
// サレンダー（詳細設定。最初はなし。2026-10-06 本人承認）: 最初の2枚のときだけ（引いた後・スプリットした後は不可）降りられ、賭けの半分（5点）を失う。
//   親がブラックジャックならすぐ終わるので降りられない。CPU は「16で親が9・10・A」「15で親が10」のとき降りる。
// ファイブカード（詳細設定。最初はなし。2026-10-06 本人の決定）: 5枚引いて合計21以下なら、その手はそこで止まり、親の札に関係なく勝ち（+10。ダブルはしていないので賭けは10）。
//   Claude の判断: スプリットした手でも同じ。親がブラックジャックの回はすぐ終わるので起きない。
// 決まりごと（Claude の判断）: 毎回52枚の新しい山を、対局の種と何回目かから作る。親の最初の2枚がブラックジャックなら、すぐに開いてその回は終わり
// （プレイヤーもブラックジャックなら引き分け）。プレイヤーは全員同時に動く。全員が終えたら親が引き、結果を4.5秒見せて次の回へ。
// 持ち点はマイナスになってもよい（最後まで遊べるように）。A は 1 か 11、J・Q・K は 10。
// 賭ける額を選ぶ（詳細設定。最初はなし＝毎回10。2026-10-07 本人承認）: 毎回、札を配る前に全員が同時に 5・10・20 から選び（phase 'bet'。額は wager[p]）、
//   そろったら配る。勝ち負けの点は選んだ額をもとにする（1.5倍・半分・ダブルの倍・スプリットのもう一つの手も選んだ額で）。
//   Claude の判断: 持ち点より大きい額は選べない。持ち点が5より少ない（マイナスも）ときは5だけ選べる（持ち点はマイナスもありの決まりのまま）。
//   端数は切り上げ（5のブラックジャックは +8、5のサレンダーは -3）。選び終わるまでほかの人の額は見せない。山は配る時に作るので、札は「なし」と同じ。
//   CPU は持ち点が120以上なら20・80以下なら5・その間は10（2割は選べる額から適当）。
// 手: { p, t: 'hit', r: 何回目か, k: 引く前の手札の枚数, h } / { p, t: 'stand', r, h } / { p, t: 'double', r, h } / { p, t: 'split', r } / { p, t: 'surrender', r }
//   / { p, t: 'bet', r, v: 額 }（賭ける額を選ぶ。同じ回に2回は反則）
//   （h はスプリットした2つ目の手なら 1。無ければ 0）/ 進行役（p = -1）: { t: 'next', r }

import { mulberry32, shuffle, esc, tapUp } from './util.js';
import { makeDeck, rankOf, cardEl, backEl, turnUp } from './cards.js';
import { scoreChips, leaders, ranks, winnersText, timeBar } from './party.js';

const BET = 10;
const BETS = [5, 10, 20]; // 賭ける額を選ぶ（詳細設定）で選べる額
const START = 100;
const SHOW_MS = 4500;

// 親の札が返るたびに合計が進む（2026-12-08 の UI・UX の27回目。本人がおすすめを選んだ。card-games.md）
// Claude の判断: 結果の場面が始まった瞬間に見ていた画面だけ、親の伏せ札と引いた札を REV_GAP ごとに1枚ずつ返し（前は150msおき。枚数が多いときは全部で REV_ALL に収める）、
//   返るたびに親の合計を進める（21を超えたら「バースト」と数字が揺れる）。全部返ってから、席ごとに勝ち負けを順に出し、名前の札の点の「+10」もそのあと。
//   前は札が返り始める前に、親の合計と全員の勝ち負けが出ていた。見せる間（SHOW_MS）のうち最初の3秒ほどを使う。
//   描き直しても始めた時刻から数える。あとから開いた画面・動きを減らす設定では、はじめから全部出す（親の合計の「バースト」は字だけで揺らさない）。
const REV_GAP = 600;
const REV_ALL = 1800;
const popped = new Set(); // ふくらませた札。ほかの人が引いただけの描き直しでは動かさない
const revealSeen = new Map(); // 結果の場面を見始めた時刻（新しく届いた局面で初めて見たときだけ）
function revealAgo(key, fresh) {
  const now = Date.now();
  if (fresh && !revealSeen.has(key)) {
    revealSeen.set(key, now);
    if (revealSeen.size > 50) revealSeen.delete(revealSeen.keys().next().value);
  }
  return revealSeen.has(key) ? now - revealSeen.get(key) : Infinity;
}

export function total(cards) {
  let v = 0;
  let aces = 0;
  for (const c of cards) {
    const r = rankOf(c);
    if (r === 1) { aces++; v += 1; } else v += Math.min(10, r);
  }
  const soft = aces > 0 && v + 10 <= 21;
  return { v: soft ? v + 10 : v, soft };
}
const isBJ = (cards) => cards.length === 2 && total(cards).v === 21;
// スプリットした手の21はブラックジャックにしない
const bjOf = (s, p, cards) => !s.sp?.[p] && isBJ(cards);
const handNo = (s, p) => (s.fin?.[p] ? 1 : 0);
// その人の1つの手の賭け（賭ける額を選ぶ がなしなら いつも10）
const baseOf = (s, p) => s.wager?.[p] ?? BET;
// 選べる額: 持ち点以下の額。1つも無い（持ち点が5より少ない）ときは一番小さい5だけ
export const betChoices = (s, p) => {
  const ok = BETS.filter((v) => v <= s.points[p]);
  return ok.length ? ok : [BETS[0]];
};
// ファイブカード（詳細設定）: 5枚で21以下
export const isFive = (s, cards) => !!s.fiveOn && cards.length >= 5 && total(cards).v <= 21;
export const canSurrender = (s, p) => !!s.surOn && !s.sp[p] && s.hands[p].length === 2 && !s.done[p];
export const canSplit = (s, p) => !!s.splitOn && !s.sp[p] && s.hands[p].length === 2 && rankOf(s.hands[p][0]) === rankOf(s.hands[p][1]);

const clone = (s) => ({
  ...s, hands: s.hands.map((h) => h.slice()), dealer: s.dealer.slice(), bets: s.bets.slice(), done: s.done.slice(), points: s.points.slice(), deck: s.deck,
  sur: s.sur.slice(), sp: s.sp.slice(), wait: s.wait.slice(), fin: s.fin.slice(), ...(s.wager ? { wager: s.wager.slice() } : {}),
});

// いまの手が終わった。スプリットの2つ目が待っていれば、そちらに2枚目を配って続ける
function handDone(s, p) {
  s.done[p] = true;
  if (!s.wait[p]) return;
  s.fin[p] = { c: s.hands[p], bet: s.bets[p] };
  s.hands[p] = [...s.wait[p], s.deck[s.pos++]];
  s.wait[p] = null;
  s.bets[p] = baseOf(s, p);
  s.done[p] = s.sp[p] === 'A' || total(s.hands[p]).v >= 21;
}

// 引いたあと、その手がもう止まるか（21以上・ファイブカード）
const stops = (s, cards) => total(cards).v >= 21 || isFive(s, cards);

// 1つの手の勝ち負け（増えた点。負けはマイナス）
function gainOf(s, p, cards, bet) {
  if (s.sur[p]) return -Math.ceil(bet / 2);
  const v = total(cards).v;
  const d = total(s.dealer).v;
  const dBJ = isBJ(s.dealer);
  if (v > 21) return -bet;
  if (isFive(s, cards)) return bet;
  if (bjOf(s, p, cards)) return dBJ ? 0 : Math.round(bet * 1.5);
  if (dBJ) return -bet;
  if (d > 21 || v > d) return bet;
  if (v === d) return 0;
  return -bet;
}

// 回の始め。賭ける額を選ぶ（詳細設定）なら、札を配る前に全員が額を選ぶ
function deal(s) {
  if (!s.betOn) { dealCards(s); return; }
  s.wager = Array(s.n).fill(null);
  s.hands = Array.from({ length: s.n }, () => []);
  s.dealer = [];
  s.bets = Array(s.n).fill(0);
  s.sp = Array(s.n).fill(false);
  s.sur = Array(s.n).fill(false);
  s.wait = Array(s.n).fill(null);
  s.fin = Array(s.n).fill(null);
  s.done = Array(s.n).fill(false);
  s.phase = 'bet';
  s.out = null;
  s.outFin = null;
}

function dealCards(s) {
  s.deck = shuffle(makeDeck(0), mulberry32((s.seed + s.round * 7919) >>> 0));
  s.pos = 0;
  const draw = () => s.deck[s.pos++];
  s.hands = Array.from({ length: s.n }, () => []);
  s.dealer = [];
  for (let k = 0; k < 2; k++) {
    for (let p = 0; p < s.n; p++) s.hands[p].push(draw());
    s.dealer.push(draw());
  }
  s.bets = Array.from({ length: s.n }, (_, p) => baseOf(s, p));
  s.sp = Array(s.n).fill(false);
  s.sur = Array(s.n).fill(false);
  s.wait = Array(s.n).fill(null);
  s.fin = Array(s.n).fill(null);
  s.done = s.hands.map((h) => isBJ(h));
  s.phase = 'play';
  s.out = null;
  s.outFin = null;
  if (isBJ(s.dealer) || s.done.every(Boolean)) settle(s);
}

// 全員が終えたら親が引いて、勝ち負けを決める（スプリットした人は2つの手の合計）
function settle(s) {
  const alive = (p, h) => !s.sur[p] && total(h).v <= 21 && !bjOf(s, p, h) && !isFive(s, h);
  const live = s.hands.some((h, p) => alive(p, h) || (s.fin[p] && alive(p, s.fin[p].c)));
  if (!isBJ(s.dealer) && live) while (total(s.dealer).v < 17) s.dealer.push(s.deck[s.pos++]);
  s.outFin = s.fin.map((f, p) => (f ? gainOf(s, p, f.c, f.bet) : null));
  s.out = s.hands.map((h, p) => gainOf(s, p, h, s.bets[p]) + (s.outFin[p] ?? 0));
  s.out.forEach((g, p) => { s.points[p] += g; });
  s.phase = 'result';
}

export default {
  id: 'blackjack',
  name: 'ブラックジャック',
  icon: '🂡',
  desc: '親（CPU）より21に近づける。21を超えたら負け。点数を賭けて決めた回数で勝負',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 1,
  // 自己ベスト（ランキング）: 終わったときの持ち点
  record: { label: '持ち点', of: (s, p) => s.points[p], fmt: (v) => `${v}点`, keys: ['rounds', 'bets', 'surrender', 'five', 'split'], gc: ['rounds'] },
  maxPlayers: 6,
  settings: [
    { key: 'rounds', label: '回数', desc: 'この回数を遊んで、持ち点が多い人の勝ち', def: 5, choices: [[3, '3回'], [5, '5回'], [10, '10回']] },
    { key: 'surrender', label: 'サレンダー', desc: '最初の2枚を見て降りると、賭けの半分（5）だけ失ってその回を終われる', def: false },
    { key: 'five', label: 'ファイブカード', desc: '5枚引いて合計が21以下なら、親の札に関係なく勝ち（+10）', def: false },
    { key: 'bets', label: '賭ける額を選ぶ', desc: '毎回、札を配る前に賭ける額を 5・10・20 から選ぶ（持ち点より多くは賭けられない）。なしなら毎回10', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    { key: 'split', label: 'スプリット', desc: '最初の2枚が同じ数字なら、2つの手に分けて別々に勝負できる（賭けもそれぞれ10。分けるのは1回だけ。A を分けたら1枚ずつで終わり）', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const s = { n, seed, rounds: [3, 5, 10].includes(rules.rounds) ? rules.rounds : 5, splitOn: rules.split === true, fiveOn: rules.five === true, surOn: rules.surrender === true, betOn: rules.bets === true, round: 0, points: Array(n).fill(START), step: 0 };
    deal(s);
    return s;
  },

  ended(s) { return s.round >= s.rounds; },
  turn() { return null; },
  canAct(s, p) {
    if (this.ended(s) || !(p >= 0 && p < s.n)) return false;
    if (s.phase === 'bet') return s.wager[p] === null;
    return s.phase === 'play' && !s.done[p];
  },
  referee(s) {
    if (this.ended(s) || s.phase !== 'result') return null;
    return { key: `res:${s.round}`, ms: SHOW_MS, move: { t: 'next', r: s.round } };
  },
  cpuDelay() { return 800; },
  startSound: 'shuffle',
  sound(a, b, m, me) {
    if (m.t === 'next') return 'shuffle';
    if (m.t === 'bet') return b.phase === 'result' ? 'chip' : b.phase === 'play' ? 'card' : m.p === me ? 'chip' : null; // そろったら配る音
    if (b.phase === 'result' && a.phase === 'play') return 'chip';
    return m.p === me ? 'card' : null;
  },

  result(s) {
    if (!this.ended(s)) return null;
    const winners = leaders(s.points);
    const rk = ranks(s.points);
    return { winner: winners[0], winners, ranking: Array.from({ length: s.n }, (_, p) => p).sort((a, b) => rk[a] - rk[b]), place: rk }; // place: 席ごとの順位（同点は同じ。成績表の順位で点）
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s, me) {
    if (s.phase === 'result') return `${s.round + 1}回目の結果`;
    if (s.phase === 'bet') {
      if (me >= 0 && s.wager[me] === null) return `<b>賭ける額を選んでください</b>（${s.round + 1}/${s.rounds}回目）`;
      return `ほかの人が額を選ぶのを<wbr>待っています…（${s.round + 1}/${s.rounds}回目）`;
    }
    if (me >= 0 && !s.done[me]) return `<b>あなたのターン</b>（${s.round + 1}/${s.rounds}回目）`;
    return `ほかの人を待っています…（${s.round + 1}/${s.rounds}回目）`;
  },

  apply(s0, m) {
    if (!m || this.ended(s0) || m.r !== s0.round) return null;
    if (m.p === -1) {
      if (m.t !== 'next' || s0.phase !== 'result') return null;
      const s = clone(s0);
      s.step += 1;
      s.round += 1;
      if (!this.ended(s)) deal(s);
      return s;
    }
    if (!Number.isInteger(m.p) || !this.canAct(s0, m.p)) return null;
    const p = m.p;
    const s = clone(s0);
    s.step += 1;
    const hand = s.hands[p];
    if (s0.phase === 'bet') {
      // 賭ける額を選ぶ: 全員がそろったら配る
      if (m.t !== 'bet' || !betChoices(s0, p).includes(m.v)) return null;
      s.wager[p] = m.v;
      if (s.wager.every((v) => v !== null)) dealCards(s);
      return s;
    }
    if (m.t === 'surrender') {
      if (!canSurrender(s0, p)) return null;
      s.sur[p] = true;
      handDone(s, p);
    } else if (m.t === 'split') {
      if (!canSplit(s0, p)) return null;
      s.sp[p] = rankOf(hand[0]) === 1 ? 'A' : true;
      s.wait[p] = [hand[1]];
      s.hands[p] = [hand[0], s.deck[s.pos++]];
      if (s.sp[p] === 'A' || total(s.hands[p]).v >= 21) handDone(s, p);
    } else if ((m.h ?? 0) !== handNo(s0, p)) {
      return null;
    } else if (m.t === 'hit') {
      if (m.k !== hand.length) return null;
      hand.push(s.deck[s.pos++]);
      if (stops(s, hand)) handDone(s, p);
    } else if (m.t === 'stand') {
      handDone(s, p);
    } else if (m.t === 'double') {
      if (hand.length !== 2) return null;
      s.bets[p] = baseOf(s, p) * 2;
      hand.push(s.deck[s.pos++]);
      handDone(s, p);
    } else {
      return null;
    }
    if (s.done.every(Boolean)) settle(s);
    return s;
  },

  // CPU: よくある「基本の戦い方」を短くしたもの。15%は気まぐれに逆を選んで弱めている
  cpu(s, p) {
    if (s.phase === 'bet') {
      // 持ち点が多ければ大きめ・少なければ小さめ。2割は選べる額から適当に
      const ok = betChoices(s, p);
      const pt = s.points[p];
      const want = pt >= 120 ? 20 : pt <= 80 ? 5 : 10;
      const v = Math.random() < 0.2 ? ok[Math.floor(Math.random() * ok.length)] : Math.max(...ok.filter((x) => x <= want), ok[0]);
      return { t: 'bet', r: s.round, v };
    }
    const hand = s.hands[p];
    const { v, soft } = total(hand);
    const r0 = rankOf(s.dealer[0]); // 親の見えている札
    const upv = r0 === 1 ? 11 : Math.min(10, r0);
    let act;
    const pr = rankOf(hand[0]);
    // スプリット: A と 8 はいつも、9 は親が 7・10・A 以外、2・3・6・7 は親が 2〜7 のとき（気まぐれで2割は分けない）
    const wantSplit = pr === 1 || pr === 8 || (pr === 9 && ![7, 10, 11].includes(upv)) || ([2, 3, 6, 7].includes(pr) && upv <= 7);
    if (canSurrender(s, p) && !soft && ((v === 16 && upv >= 9) || (v === 15 && upv === 10)) && Math.random() >= 0.15) return { t: 'surrender', r: s.round };
    if (canSplit(s, p) && wantSplit && Math.random() >= 0.2) return { t: 'split', r: s.round };
    if (hand.length === 2 && !soft && (v === 11 || (v === 10 && upv < 10))) act = 'double';
    else if (soft) act = v <= 17 || (v === 18 && upv >= 9) ? 'hit' : 'stand';
    else if (v <= 11 || (s.fiveOn && hand.length === 4 && v <= 13)) act = 'hit'; // ファイブカードがあれば、4枚で小さいときはもう1枚
    else if (v <= 16) act = upv >= 7 ? 'hit' : 'stand';
    else act = 'stand';
    if (Math.random() < 0.15 && act !== 'double') act = act === 'hit' ? 'stand' : v < 19 ? 'hit' : 'stand';
    const h = handNo(s, p);
    return act === 'hit' ? { t: 'hit', r: s.round, k: hand.length, h } : { t: act, r: s.round, h };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const res = this.result(s);
    root.innerHTML = '';
    root.className = 'board bj';
    const showDealer = s.phase === 'result';
    // 親の札が返るたびに合計が進む（下の revealAgo）。ago = 結果の場面を見始めてからの時間（動かさないときは Infinity）
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ago = showDealer && !quiet ? revealAgo(`bj:${s.seed}:${s.round}`, o.fresh && root.isConnected) : Infinity;
    const nd = s.dealer.length;
    const gap = ago === Infinity ? 150 : Math.min(REV_GAP, REV_ALL / Math.max(1, nd - 1)); // 伏せ札・引いた札を返す間
    const resAt = (nd - 2) * gap + 420 + 150; // 最後の札が返り終わったころ
    const resStep = Math.min(280, 900 / Math.max(1, s.n)); // 席ごとに勝ち負けを出す間
    const late = (html, k) => {
      const d = Math.round(resAt + k * resStep - ago);
      return d > 0 ? `<span class="bj-res" style="--d:${d}ms">${html}</span>` : html;
    };

    root.append(scoreChips({ ...o, me }, s.points, { won: res ? res.winners : [], gainDelay: ago === Infinity ? 0 : Math.max(0, resAt - ago) }));
    if (res) return;
    if (s.phase === 'bet') { renderBet(root, s, o, me, nameP); return; }

    const table = document.createElement('div');
    table.className = 'bj-table';
    table.dataset.flySrc = 'shoe'; // 配る札・引いた札が飛んでくる所（2026-11-09。卓のまん中から）
    const dealer = document.createElement('div');
    dealer.className = 'bj-dealer';
    const dHead = document.createElement('div');
    dHead.className = 'bj-head';
    // 親の合計: 見始めた画面では、返った札の分だけ（返るたびに進み、21を超えたら「バースト」で揺れる）
    const dTot = (k) => {
      const cs = s.dealer.slice(0, k);
      return total(cs).v > 21 ? `${handText(cs)} バースト` : handText(cs);
    };
    const upN = ago === Infinity ? nd : 1 + Array.from({ length: nd - 1 }, (_, i) => i * gap + 230 <= ago).filter(Boolean).length;
    dHead.innerHTML = `親（CPU）${showDealer ? ` <b class="bj-tot${total(s.dealer.slice(0, upN)).v > 21 ? ' bj-over' : ''}">${dTot(upN)}</b>` : ''}`;
    if (showDealer) {
      for (let k = upN + 1; k <= nd; k++) {
        setTimeout(() => {
          const b = dHead.querySelector('.bj-tot');
          if (!b?.isConnected) return;
          b.textContent = dTot(k);
          b.classList.remove('bj-step', 'bj-shake');
          void b.offsetWidth; // 動きを付け直す（描き直しの途中ではなく、時計の中で読む）
          if (total(s.dealer.slice(0, k)).v > 21) b.classList.add('bj-over', 'bj-shake');
          else b.classList.add('bj-step');
        }, (k - 2) * gap + 230 - ago);
      }
    }
    const dCards = document.createElement('div');
    dCards.className = 'bj-cards';
    s.dealer.forEach((c, i) => {
      const e = showDealer || i === 0 ? cardEl(c) : backEl();
      if (showDealer && i > 0) turnUp(e, `bj:${s.seed}:${s.round}:${i}`, o.fresh, (i - 1) * gap); // 結果で親の札が順にくるっと返る（2026-11-06。間は上の gap）
      // 札を配る動き（2026-11-09。main.js の flyPlay）: 回ごとに場のまん中から配られてくる。結果で返る札には付けない（くるっと返る動きとぶつかるため）
      else if (!showDealer) Object.assign(e.dataset, { fly: `bj:${s.round}:d:${i}`, flyFrom: 'shoe', flyDeal: '' });
      dCards.append(e);
    });
    dealer.append(dHead, dCards);
    table.append(dealer);

    // プレイヤー（自分を最後に大きく）
    const seats = Array.from({ length: s.n }, (_, p) => p).filter((p) => p !== me);
    if (me !== null) seats.push(me);
    for (const p of seats) {
      const box = document.createElement('div');
      box.className = 'bj-player' + (p === me ? ' mine' : '');
      const head = document.createElement('div');
      head.className = 'bj-head';
      const h = s.hands[p];
      const k = seats.indexOf(p); // 勝ち負けを出す順（上の late）
      const stText = (cards, done, g) => {
        if (s.sur[p]) return s.phase === 'result' ? late(`サレンダー <span class="pt-ng">${g}</span>`, k) : 'サレンダー';
        if (s.phase === 'result') {
          if (total(cards).v > 21) return late(`バースト <span class="pt-ng">${g}</span>`, k);
          if (isFive(s, cards)) return late(`<span class="pt-ok">ファイブカード +${g}</span>`, k);
          return late(g > 0 ? `<span class="pt-ok">勝ち +${g}</span>` : g < 0 ? `<span class="pt-ng">負け ${g}</span>` : '引き分け ±0', k);
        }
        return done ? (total(cards).v > 21 ? 'バースト' : bjOf(s, p, cards) ? 'ブラックジャック！' : isFive(s, cards) ? 'ファイブカード！' : 'スタンド') : '考え中…';
      };
      // 札を配る動き（2026-11-09。main.js の flyPlay）: 配る札・引いた札は卓のまん中から裏向きで飛んできて表に返る。
      // 鍵は「その人の何枚目の同じ札か」（山札が何組かあり同じ札がありうるため）。スプリットで2つ目の手へ移った札は、鍵が同じなので元の場所から滑る
      const seen = {};
      const cardsRow = (cards, fresh) => {
        const row = document.createElement('div');
        row.className = 'bj-cards';
        cards.forEach((c, i) => {
          const e = cardEl(c);
          seen[c] = (seen[c] ?? 0) + 1;
          Object.assign(e.dataset, { fly: `bj:${s.round}:${p}:${c}#${seen[c]}`, flyFrom: 'shoe', flyTurn: '', flyDeal: '' });
          if (fresh && i === cards.length - 1 && cards.length > 2) {
            const k = `${s.seed}:${e.dataset.fly}`;
            if (o.fresh && !popped.has(k)) e.classList.add('pop');
            popped.add(k);
            if (popped.size > 300) popped.delete(popped.values().next().value);
          }
          row.append(e);
        });
        return row;
      };
      if (!s.sp[p]) {
        const g = s.phase === 'result' ? s.out[p] : 0;
        head.innerHTML = `<span class="bj-name">${esc(nameP(p))}</span> <b>${handText(h)}</b> <small>賭け${s.bets[p]}</small> ${stText(h, s.done[p], g)}`;
        box.append(head, cardsRow(h, true));
      } else {
        // スプリットした人: 名前の下に2つの手を並べる（待っている2つ目は1枚だけ）
        const sum = s.phase === 'result' ? ` ${late(`合計 ${s.out[p] > 0 ? '+' : ''}${s.out[p]}`, k)}` : '';
        head.innerHTML = `<span class="bj-name">${esc(nameP(p))}</span> <small>スプリット</small>${sum}`;
        box.append(head);
        const part = (label, cards, bet, st, fresh) => {
          const sub = document.createElement('div');
          sub.className = 'bj-head bj-sub';
          sub.innerHTML = `${label} <b>${handText(cards)}</b> <small>賭け${bet}</small> ${st}`;
          box.append(sub, cardsRow(cards, fresh));
        };
        if (s.fin[p]) {
          const f = s.fin[p];
          part('1つ目', f.c, f.bet, stText(f.c, true, s.outFin?.[p] ?? 0), false);
          part('2つ目', h, s.bets[p], stText(h, s.done[p], s.phase === 'result' ? s.out[p] - (s.outFin[p] ?? 0) : 0), true);
        } else {
          part('1つ目', h, s.bets[p], stText(h, s.done[p], 0), true);
          part('2つ目', s.wait[p], baseOf(s, p), '待ち', false);
        }
      }
      table.append(box);
    }
    root.append(table);

    if (s.phase === 'result') {
      root.append(timeBar(`bj:${s.seed}:${s.round}`, SHOW_MS));
      return;
    }
    if (me !== null && o.canMove) {
      const acts = document.createElement('div');
      acts.className = 'cc-actions bj-acts';
      const btn = (text, cls, m) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn ' + cls;
        b.textContent = text;
        tapUp(b, () => o.onMove(m));
        acts.append(b);
      };
      const h = handNo(s, me);
      if (s.sp[me]) {
        const note = document.createElement('div');
        note.className = 'bj-note';
        note.textContent = `いま${h ? '2' : '1'}つ目の手`;
        acts.append(note);
      }
      btn('ヒット（1枚引く）', 'primary', { t: 'hit', r: s.round, k: s.hands[me].length, h });
      btn('スタンド（止める）', 'secondary', { t: 'stand', r: s.round, h });
      if (s.hands[me].length === 2) btn('ダブル（賭け2倍で1枚だけ）', 'secondary', { t: 'double', r: s.round, h });
      if (canSurrender(s, me)) btn('サレンダー（降りて半分返す）', 'secondary', { t: 'surrender', r: s.round });
      if (canSplit(s, me)) btn('スプリット（2つに分ける）', 'secondary', { t: 'split', r: s.round });
      root.append(acts);
    }
  },
};

// 賭ける額を選ぶ場面（詳細設定）。ほかの人の額は、全員が選び終わるまで「選んだ」とだけ出す
function renderBet(root, s, o, me, nameP) {
  const table = document.createElement('div');
  table.className = 'bj-table';
  table.dataset.flySrc = 'shoe'; // 賭けたあとに配る札の出どころ（2026-11-09。これが無いと、配る前の画面に飛ぶ元が無く、札が飛ばない）
  const dealer = document.createElement('div');
  dealer.className = 'bj-dealer';
  dealer.innerHTML = '<div class="bj-head">親（CPU）</div><div class="bj-head"><small>全員が賭ける額を選んだら札を配ります</small></div>';
  table.append(dealer);
  const seats = Array.from({ length: s.n }, (_, p) => p).filter((p) => p !== me);
  if (me !== null) seats.push(me);
  for (const p of seats) {
    const box = document.createElement('div');
    box.className = 'bj-player' + (p === me ? ' mine' : '');
    const v = s.wager[p];
    const st = v === null ? '選んでいます…' : p === me ? `賭け<b>${v}</b>` : '選んだ ✓';
    box.innerHTML = `<div class="bj-head"><span class="bj-name">${esc(nameP(p))}</span> ${st}</div>`;
    table.append(box);
  }
  root.append(table);
  if (me === null || !o.canMove) return;
  const acts = document.createElement('div');
  acts.className = 'cc-actions bj-acts';
  const note = document.createElement('div');
  note.className = 'bj-note';
  note.textContent = '賭ける額を選んでください';
  acts.append(note);
  const ok = betChoices(s, me);
  for (const v of BETS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + (v === BET ? 'primary' : 'secondary');
    b.textContent = `${v}点`;
    // スマホでも押しやすいよう、3つを同じ幅で大きめに並べる
    b.style.cssText = 'flex: 1 1 0; min-width: 0; max-width: 8em; min-height: 52px; font-size: 1.15rem;';
    if (!ok.includes(v)) { b.disabled = true; b.style.opacity = '.4'; b.title = '持ち点が足りません'; }
    else tapUp(b, () => o.onMove({ t: 'bet', r: s.round, v }));
    acts.append(b);
  }
  if (ok.length < BETS.length) {
    const small = document.createElement('div');
    small.className = 'bj-note';
    small.style.fontWeight = '400';
    small.textContent = s.points[me] < BETS[0] ? '持ち点が少ないので、5点だけ選べます' : '持ち点より多い額は選べません';
    acts.append(small);
  }
  root.append(acts);
}

function handText(cards) {
  const { v, soft } = total(cards);
  if (isBJ(cards)) return '21';
  return soft && v < 21 ? `${v - 10} / ${v}` : String(v);
}
