// ひたいカード（インディアンポーカー風）。2〜8人。毎回1人1枚ずつ配り、自分の札だけ見えない（ほかの人の札は見える）。
// チップ制（2026-10-06 本人承認）: 持ち点20。毎回の始めに全員が1点を場に出し、親から順番に「勝負（さらに2点）」か「降りる」を1回ずつ選ぶ。
// 勝負した人の中で一番強い札の人が、場の点を全部もらう。決めた回数（詳細設定）で持ち点が一番多い人の勝ち。
// Claude の判断: 強さは 2 < 3 < … < K < A（マークは関係ない）。いちばん強い札が2人以上なら山分けし、割り切れない分は次の回へ。
//   全員が降りたら、場の点は次の回へ持ち越す。持ち点が2点に足りない人は、残り全部で勝負できる。持ち点が0になった人は脱落。
//   親は毎回となりへ回る。札は毎回52枚から配り直す（seed と回の番号から）。
// 詳細設定「札の取り替え」（2026-10-24 本人の決定。28回目の案。key は swap。最初は なし）: 毎回1度だけ、自分の番に勝負か降りるかを選ぶ前に、
//   自分の札（見えない）を山の次の札と取り替えられる。新しい札も自分には見えない。点は払わない（本人の選択）。取り替えたあとも自分の番のまま。
//   Claude の判断: 取り替えた札は山に戻さず、勝負がついたら「取り替える前は K」と全員に見せる。CPU は2割ほどで取り替える（自分の札は見えないので、得も損もしない）。
//   なしのときは局面の形が前と全く同じ（swapped・next を持たない）。
// 詳細設定「取り替えさせる」（2026-12-07 の55回目の案。本人が選んだ。key は force。最初は なし）: 対局の間に1人1回だけ、自分の番に勝負か降りるかを選ぶ前に、
//   ほかの1人の札を山の次の札と取り替えさせられる（その人には新しい札も見えない）。点は払わない。取り替えさせたあとも自分の番のまま。
//   Claude の判断: 相手に選べるのは、残っていてまだ降りていない人（もう勝負した人も選べる）。1回の中で同じ人が何度取り替えさせられても、勝負がついたら
//   「取り替えられる前は A」と最初の札を見せる。札の取り替え（自分の札）とは別の回数で、一緒に使える。
//   CPU は、まだ降りていないほかの人が K か A を持っていたら、5割でいちばん強い札の人に使う。
//   ありのときだけ局面に rules.force・forceLeft（席ごとにまだ使えるか）・fswap（この回に取り替えさせられる前の札）・next を持つ（なしなら前と全く同じ形）。
// 手: { p, t: 'bet' | 'fold' | 'swap' | 'next', r: 何回目か } / { p, t: 'force', r, q: 取り替えさせる相手 }。r が今の回と違う手は反則（同じ「次へ」が2回届いても1回だけ進む）。

import { mulberry32, shuffle, tapUp } from './util.js';
import { rankOf, makeDeck, cardEl, backEl, cardLabel } from './cards.js';

const START = 20;
const ANTE = 1;
const BET = 2;
const power = (c) => (rankOf(c) === 1 ? 14 : rankOf(c)); // A が一番強い

const clone = (s) => ({ ...s, chips: s.chips.slice(), outOrder: s.outOrder.slice(), cards: s.cards.slice(), act: s.act.slice(), paid: s.paid.slice(), got: s.got.slice(), ...(s.swapped ? { swapped: s.swapped.slice() } : {}),
  ...(s.fswap ? { fswap: s.fswap.slice(), forceLeft: s.forceLeft.slice() } : {}) });
// その回の山（配る札も、取り替えで引く札も、ここから順に使う）
const roundDeck = (s) => shuffle(makeDeck(), mulberry32((s.seed ^ (s.round * 0x9e3779b9)) >>> 0));
const alive = (s) => Array.from({ length: s.n }, (_, p) => p).filter((p) => !s.outOrder.includes(p));
// 終わったときの順位（1から）。残った人は持ち点が同じなら同じ順位（同点優勝。2026-10-10 本人の決定）、脱落した人は後に脱落した人ほど上
const placeOf = (s, p) => (s.outOrder.includes(p) ? s.ranking.indexOf(p) + 1 : 1 + alive(s).filter((q) => s.chips[q] > s.chips[p]).length);

// いま何回目か（2026-11-03 本人の依頼「いま何回目かをわかりやすく」）: 盤の一番上に「第3回 / 全10回」と、回の数だけの丸（済んだ回は塗る）を大きく出す。最後の回は「最終回」と添える（Claude の判断）
function roundBadge(s) {
  const box = document.createElement('div');
  const last = s.round >= s.rules.rounds;
  box.className = 'ht-round' + (last ? ' last' : '');
  const dots = Array.from({ length: s.rules.rounds }, (_, i) => `<i class="${i + 1 < s.round ? 'done' : i + 1 === s.round ? 'now' : ''}"></i>`).join('');
  box.innerHTML = `<b>第${s.round}回</b> / 全${s.rules.rounds}回${last ? '<em>最終回</em>' : `<small>（あと${s.rules.rounds - s.round}回）</small>`}<span class="ht-dots">${dots}</span>`;
  return box;
}

// 次の回を始める（親を回し、参加料を集めて配る）
function startRound(s) {
  s.round += 1;
  const live = alive(s);
  const order = Array.from({ length: s.n }, (_, k) => (s.dealer + 1 + k) % s.n).filter((p) => live.includes(p));
  s.dealer = order[0];
  const deck = roundDeck(s);
  s.cards = Array(s.n).fill(null);
  s.act = Array(s.n).fill(null);
  s.paid = Array(s.n).fill(0);
  s.got = Array(s.n).fill(0);
  live.forEach((p, k) => {
    s.cards[p] = deck[k];
    const a = Math.min(ANTE, s.chips[p]);
    s.chips[p] -= a;
    s.paid[p] = a;
  });
  s.pot = s.carry + live.reduce((a, p) => a + s.paid[p], 0);
  s.carry = 0;
  s.phase = 'bet';
  s.toAct = s.dealer;
  // 札の取り替え: 取り替える前の札（取り替えていなければ null）と、山の次に引く札の位置
  if (s.rules.swap) { s.swapped = Array(s.n).fill(null); s.next = live.length; }
  // 取り替えさせる: この回に取り替えさせられる前の札（取り替えさせられていなければ null）。山の次に引く札の位置は札の取り替えと同じ next を使う
  if (s.rules.force) { s.fswap = Array(s.n).fill(null); s.next = live.length; }
}
// 取り替えさせる相手に選べる人（自分のほかで、残っていてまだ降りていない人）
export const forceTargets = (s, p) => (s.rules.force && s.forceLeft[p] && s.phase === 'bet' ? alive(s).filter((q) => q !== p && s.act[q] !== 'fold') : []);

// 全員が選び終えたら勝負
function resolve(s) {
  const bettors = alive(s).filter((p) => s.act[p] === 'bet');
  s.phase = 'end';
  s.toAct = null;
  if (!bettors.length) {
    s.carry = s.pot;
    s.winners = [];
  } else {
    const top = Math.max(...bettors.map((p) => power(s.cards[p])));
    s.winners = bettors.filter((p) => power(s.cards[p]) === top);
    const share = Math.floor(s.pot / s.winners.length);
    for (const p of s.winners) { s.chips[p] += share; s.got[p] = share; }
    s.carry = s.pot - share * s.winners.length;
  }
  for (const p of alive(s)) if (s.chips[p] <= 0) s.outOrder.push(p);
  const live = alive(s);
  if (live.length <= 1 || s.round >= s.rules.rounds) {
    s.over = true;
    // 持ち点の多い順（同じなら席順に並べるが、順位は同じ。placeOf）。脱落した人は後に脱落した人ほど上
    const ranked = live.slice().sort((a, b) => s.chips[b] - s.chips[a] || a - b);
    s.ranking = [...ranked, ...s.outOrder.slice().reverse()];
  }
}

function nextToAct(s, from) {
  const live = alive(s);
  for (let k = 1; k <= s.n; k++) {
    const q = (from + k) % s.n;
    if (live.includes(q) && s.act[q] === null) return q;
  }
  return null;
}

let helpOpen = false;
let forceSel = { key: null, on: false }; // 取り替えさせるを押している途中か（この端末だけ。描き直しで消えないよう外に持つ）

// 札を替えさせた矢印（2026-12-07 の UI・UX の25回目。本人がおすすめの6つを選んだ。card-games.md）
// Claude の判断: 取り替えさせる手が届いたら、押した人（自分なら手元の札、ほかの人ならその人の名前の札）から相手の札へ朱の矢印が伸び（〜FX.arrow）、
//   もとの札が場の右へ抜けて消え（〜FX.out）、場の左から裏向きの札が飛んできて（〜FX.in）表に返る（〜FX.flip。替えさせられたのが自分なら裏のまま）。
//   描き直されても始めた時刻からの続きで動く（写しは描き直しのたびに作り直す）。もとの札は前に画面に出した札（seenCards）から取る（無ければ fswap）。
//   勝負がついたら、もとの札を小さく「A → 4」と並べる（wasEl。新しく届いた局面のときだけ滑り込む）。動きを減らす設定では出さない。
const FX = { arrow: 350, out: 800, in: 1250, flip: 1450, end: 1650 };
let forceFx = null; // 動かし始めた取り替えさせる手（回・時刻・押した人・相手・もとの札・新しい札）
let seenCards = null; // 前に画面に出した札（同じ回のときだけ使う）
let forceEls = []; // 動いている写し（描き直すたびに消して作り直す）
const wasEl = (c, anim) => {
  const w = document.createElement('span');
  w.className = 'ht-was' + (anim ? ' in' : '');
  w.setAttribute('aria-label', `取り替えさせられる前は ${cardLabel(c)}`);
  w.append(cardEl(c));
  const a = document.createElement('b');
  a.className = 'ht-was-arrow';
  a.textContent = '→';
  w.append(a);
  return w;
};
function forceFly(fx, root, me) {
  for (const e of forceEls) e.remove();
  const made = [];
  forceEls = made;
  const ago = Date.now() - fx.t0;
  const seat = (p) => root.querySelector(`.cc-opp[data-seat="${p}"]`);
  const card = fx.q === me ? root.querySelector('.ht-mine > .pcard') : seat(fx.q)?.querySelector('.ht-card > .pcard'); // 「A → 4」の小さな札（.ht-was の中）は数えない
  const from = fx.p === me ? root.querySelector('.ht-mine > .pcard') : seat(fx.p);
  const table = root.querySelector('.pk-table');
  if (!card || !table) return;
  const T = card.getBoundingClientRect();
  const B = table.getBoundingClientRect();
  const F = from?.getBoundingClientRect();
  if (!T.width || !B.width) return;
  const place = (el, x, y) => {
    el.classList.add('ht-flyc');
    Object.assign(el.style, { left: x + 'px', top: y + 'px', width: T.width + 'px', height: T.height + 'px' });
    document.body.append(el);
    made.push(el);
  };
  // 矢印: 押した人から相手の札の縁まで伸びる
  if (F?.width && ago < FX.end) {
    const up = F.top > T.top;
    const x1 = Math.min(Math.max(T.left + T.width / 2, F.left + 8), F.right - 8);
    const y1 = up ? F.top : F.bottom;
    const x2 = T.left + T.width / 2;
    const y2 = up ? T.bottom + 4 : T.top - 4;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const a = Math.atan2(y2 - y1, x2 - x1);
    const pt = (d, r) => `${(x2 + Math.cos(a + d) * r).toFixed(1)},${(y2 + Math.sin(a + d) * r).toFixed(1)}`;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'ht-arrow');
    svg.setAttribute('width', String(window.innerWidth));
    svg.setAttribute('height', String(window.innerHeight));
    svg.innerHTML = `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-dasharray="${len.toFixed(1)}"/><polygon points="${pt(0, 2)} ${pt(2.6, 12)} ${pt(-2.6, 12)}"/>`;
    document.body.append(svg);
    made.push(svg);
    svg.firstChild.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: FX.arrow, delay: -ago, fill: 'both', easing: 'ease-out' });
    svg.lastChild.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 80, delay: FX.arrow - 80 - ago, fill: 'both' });
    svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FX.end - FX.flip, delay: FX.flip - ago, fill: 'both' });
  }
  // もとの札: 場の右へ抜けて消える（替えさせられたのが自分なら裏のまま）
  if (ago < FX.out) {
    const c = fx.q === me || !fx.old ? backEl() : cardEl(fx.old);
    place(c, T.left, T.top);
    const dx = B.right - 24 - T.width - T.left;
    const dy = B.top + B.height / 2 - T.height / 2 - T.top;
    c.animate([
      { transform: 'none', opacity: 1, offset: 0 },
      { transform: 'none', opacity: 1, offset: FX.arrow / FX.out },
      { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(16deg) scale(.9)`, opacity: 0 },
    ], { duration: FX.out, delay: -ago, fill: 'both', easing: 'ease-in' });
  }
  // 新しい札: 場の左から裏向きで飛んできて、着いたら本物の札が表に返る
  if (ago < FX.in) {
    const c = backEl();
    const x0 = B.left + 24;
    const y0 = B.top + B.height / 2 - T.height / 2;
    place(c, x0, y0);
    c.animate([
      { transform: 'none', opacity: 0, offset: 0 },
      { transform: 'none', opacity: 0, offset: FX.out / FX.in - 0.001 },
      { transform: 'none', opacity: 1, offset: FX.out / FX.in },
      { transform: `translate(${(T.left - x0).toFixed(1)}px, ${(T.top - y0).toFixed(1)}px)`, opacity: 1 },
    ], { duration: FX.in, delay: -ago, fill: 'both', easing: 'ease-out' });
    // 着いたら写しを消す（残すと、上に重なって本物の札が表に返るのを隠していた。2026-12-08 の Codex の点検）
    setTimeout(() => c.remove(), Math.max(0, FX.in - ago));
  }
  // 本物の札は、着くまで隠す（着いたら表に返す。自分の札は裏のまま出す）
  const show = FX.in;
  if (ago < show) {
    card.style.opacity = '0';
    setTimeout(() => { if (card.isConnected) { card.style.opacity = ''; if (fx.q !== me) card.classList.add('ht-flipin'); } }, show - ago);
  } else if (fx.q !== me && ago < FX.flip) { card.classList.add('ht-flipin'); card.style.animationDelay = `${show - ago}ms`; }
  setTimeout(() => { for (const e of made) e.remove(); }, Math.max(0, FX.end - ago) + 40);
}

function logText(s, nameP) {
  const L = s.last;
  if (!L) return `第${s.round}回。自分の札は見えません。ほかの人の札を見て、勝負するか決めてください`;
  if (L.t === 'bet') return `${nameP(L.p)}は勝負！（${L.amount}点）`;
  if (L.t === 'fold') return `${nameP(L.p)}は降りた`;
  if (L.t === 'swap') return `${nameP(L.p)}は札を取り替えた`;
  if (L.t === 'force') return `${nameP(L.p)}は\u200B${nameP(L.q)}の札を取り替えさせた！`;
  if (L.t === 'next') return `第${s.round}回を始めます`;
  return '';
}

export default {
  id: 'hitai',
  name: 'ひたいカード',
  icon: '🙈',
  desc: '自分の札だけ見えない。ほかの人の札を見て、勝負するか降りるかを決める（インディアンポーカー風）',
  ready: true,
  multi: true,
  minPlayers: 2,
  maxPlayers: 8,
  settings: [
    { key: 'rounds', label: '回数', desc: 'この回数で持ち点が一番多い人の勝ち（持ち点が0になった人は抜ける）', def: 10, choices: [[5, '5回'], [10, '10回'], [15, '15回']] },
    { key: 'swap', label: '札の取り替え', desc: '毎回1度だけ、勝負か降りるかを選ぶ前に、自分の見えない札を山の札と取り替えられる（新しい札も見えない。点は払わない）', def: false },
    { key: 'force', label: '取り替えさせる', desc: '対局の間に1人1回だけ、勝負か降りるかを選ぶ前に、ほかの1人の札を山の札と取り替えさせられる（その人には新しい札も見えない）', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const s = {
      n, seed, rules: { rounds: [5, 10, 15].includes(rules.rounds) ? rules.rounds : 10, ...(rules.swap === true ? { swap: true } : {}), ...(rules.force === true ? { force: true } : {}) }, chips: Array(n).fill(START), outOrder: [],
      round: 0, dealer: n - 1, carry: 0, pot: 0, cards: [], act: [], paid: [], got: [], winners: [],
      phase: 'bet', toAct: null, over: false, ranking: null, step: 0, last: null,
    };
    if (s.rules.force) s.forceLeft = Array(n).fill(true);
    startRound(s);
    return s;
  },

  turn(s) { return s.over || s.phase === 'end' ? null : s.toAct; },
  canAct(s, p) {
    if (s.over) return false;
    if (s.phase === 'end') return alive(s).includes(p);
    return s.toAct === p;
  },
  result(s) {
    if (!s.over) return null;
    const places = s.ranking.map((p) => placeOf(s, p));
    const top = s.ranking.filter((p, i) => places[i] === 1);
    const place = Array.from({ length: s.n }, (_, p) => placeOf(s, p)); // 席ごとの順位（同じ順位の人の判子と音が、並びの順で分かれないように）
    return top.length > 1 ? { winners: top, ranking: s.ranking, places, place } : { winner: top[0], ranking: s.ranking, places, place };
  },
  startSound: 'shuffle',
  sound(a, b, m) {
    if (m.t === 'next') return 'shuffle';
    if (b.phase === 'end' && a.phase !== 'end') return 'chip';
    return m.t === 'bet' ? 'chip' : m.t === 'swap' || m.t === 'force' ? 'card' : 'pop';
  },
  cpuDelay(s) { return s.phase === 'end' ? 3200 : 700; }, // 札を見せる間は長めに
  // CPU だけになった早送り（main.js）でも、脱落した人が出た回の結果はいつもどおり見せる（自分が脱落した理由が見えるように。2026-12-23 本人の決定）。
  // この回に札を配られていて、いま抜けている人がいるかで見る
  ffDelay(s) { return s.phase === 'end' && s.outOrder.some((p) => s.cards[p] !== null) ? 3200 : 200; },

  resultText(res, me, pn) {
    const top = res.winners ?? [res.winner];
    if (me >= 0 && !top.includes(me)) return `あなたは${res.places[res.ranking.indexOf(me)]}位`;
    if (top.length > 1) return `${top.map(pn).join('・')}が同点で優勝！${top.includes(me) ? '🎉' : ''}`;
    return me >= 0 ? 'あなたの優勝！🎉' : `${pn(top[0])}の優勝！`;
  },
  phaseText(s) { return s.phase === 'end' ? `第${s.round}回の勝負がつきました` : ''; },

  apply(s0, m) {
    if (!m || !Number.isInteger(m.p) || m.r !== s0.round || !this.canAct(s0, m.p)) return null;
    const s = clone(s0);
    const p = m.p;
    s.step += 1;
    if (s.phase === 'end') {
      if (m.t !== 'next') return null;
      s.last = { p, t: 'next' };
      startRound(s);
      return s;
    }
    if (m.t === 'swap') {
      // 札の取り替え: 1回に1度だけ。山の次の札と替え、自分の番のまま（このあと勝負か降りるかを選ぶ）
      if (!s.rules.swap || s.swapped[p] !== null) return null;
      s.swapped[p] = s.cards[p];
      s.cards[p] = roundDeck(s)[s.next];
      s.next += 1;
      s.last = { p, t: 'swap' };
      return s;
    }
    if (m.t === 'force') {
      // 取り替えさせる: 対局の間に1人1回だけ。相手の札を山の次の札と替え、自分の番のまま
      if (!forceTargets(s0, p).includes(m.q)) return null;
      if (s.fswap[m.q] === null) s.fswap[m.q] = s.cards[m.q];
      s.cards[m.q] = roundDeck(s)[s.next];
      s.next += 1;
      s.forceLeft[p] = false;
      s.last = { p, t: 'force', q: m.q };
      return s;
    }
    if (m.t === 'bet') {
      const amount = Math.min(BET, s.chips[p]);
      s.chips[p] -= amount;
      s.paid[p] += amount;
      s.pot += amount;
      s.act[p] = 'bet';
      s.last = { p, t: 'bet', amount };
    } else if (m.t === 'fold') {
      s.act[p] = 'fold';
      s.last = { p, t: 'fold' };
    } else return null;
    const q = nextToAct(s, p);
    if (q === null) resolve(s); else s.toAct = q;
    return s;
  },

  // CPU: 自分の札は見ずに（見えない決まりなので）、まだ降りていない人の中で一番強い札より強い札を引いている見込みで決める。
  // 見込みが4割を超えれば勝負。弱めるため、2割は逆を選ぶ。勝負の後の「次へ」もここで出す。
  cpu(s, p) {
    if (s.phase === 'end') return { t: 'next', r: s.round };
    // 札の取り替え: 自分の札は見えないので得も損もしないが、使うこともあるように2割ほどで取り替える
    if (s.rules.swap && s.swapped[p] === null && Math.random() < 0.2) return { t: 'swap', r: s.round };
    // 取り替えさせる: まだ降りていないほかの人が K か A を持っていたら、5割でいちばん強い札の人に使う
    const ft = forceTargets(s, p);
    if (ft.length) {
      const top = ft.reduce((a, q) => (power(s.cards[q]) > power(s.cards[a]) ? q : a), ft[0]);
      if (power(s.cards[top]) >= 13 && Math.random() < 0.5) return { t: 'force', r: s.round, q: top };
    }
    const others = alive(s).filter((q) => q !== p && s.act[q] !== 'fold');
    // ほかの人が取り替えて捨てた札・取り替えさせられる前の札も見えている（自分の札だったものは見えない）
    const seen = [...alive(s).filter((q) => q !== p).map((q) => s.cards[q]), ...(s.swapped ?? []).filter((c, q) => c && q !== p), ...(s.fswap ?? []).filter((c, q) => c && q !== p)];
    const pool = makeDeck().filter((c) => !seen.includes(c)); // 自分の札の候補（見えていない札）
    const best = others.length ? Math.max(...others.map((q) => power(s.cards[q]))) : 0;
    const chance = pool.reduce((a, c) => a + (power(c) > best ? 1 : power(c) === best ? 0.5 : 0), 0) / pool.length;
    let bet = chance > 0.4;
    if (Math.random() < 0.2) bet = !bet;
    return { t: bet ? 'bet' : 'fold', r: s.round };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const shown = s.phase === 'end';
    root.innerHTML = '';
    root.className = 'board pk ht';
    root.append(roundBadge(s));
    // 札を替えさせた矢印（上の forceFly）: 画面に付いていない入れ物に描くとき（ほかの道具が1手先を描く など）は、覚えも動きも触らない
    const live = root.isConnected;
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ck = `${s.seed}:${s.round}`;
    if (live && o.fresh && s.last?.t === 'force' && !quiet) {
      const old = seenCards?.key === ck ? seenCards.cards[s.last.q] : s.fswap?.[s.last.q];
      forceFx = { ck, t0: Date.now(), p: s.last.p, q: s.last.q, old: old ?? null, now: s.cards[s.last.q] };
    }
    const ffx = live && !quiet && forceFx?.ck === ck && Date.now() - forceFx.t0 < FX.end && s.cards[forceFx.q] === forceFx.now ? forceFx : null;
    if (live) seenCards = { key: ck, cards: s.cards.slice() };
    // 取り替えさせる: 「取り替えさせる」を押してから、相手の札（名前の札）を押す。押している途中かはこの端末だけで覚える（同じ局面の間だけ）
    const targets = o.canMove && me !== null ? forceTargets(s, me) : [];
    const fk = `${s.seed}:${s.round}:${s.step}`;
    if (targets.length && forceSel.key !== fk) forceSel = { key: fk, on: false };
    const forcing = targets.length > 0 && forceSel.key === fk && forceSel.on;

    const opps = document.createElement('div');
    opps.className = 'cc-opps pk-opps';
    for (let k = me === null ? 0 : 1; k < s.n; k++) {
      const p = ((me ?? 0) + k) % s.n;
      const chip = document.createElement('div');
      chip.className = 'cc-opp' + (this.turn(s) === p ? ' turn' : '') + (s.ranking && placeOf(s, p) === 1 ? ' won' : '');
      chip.dataset.seat = p; // 札を替えさせた矢印の出どころと行き先（forceFly）
      if (forcing && targets.includes(p)) {
        chip.classList.add('ht-target');
        chip.tabIndex = 0;
        chip.setAttribute('role', 'button');
        chip.setAttribute('aria-label', `${o.names[p]}の札を取り替えさせる`);
        chip.onclick = () => { forceSel.on = false; o.onMove({ t: 'force', r: s.round, q: p }); };
        chip.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); chip.onclick(); } };
      }
      const name = document.createElement('div');
      name.className = 'cc-opp-name';
      name.textContent = (s.dealer === p ? 'Ⓓ ' : '') + o.names[p];
      const info = document.createElement('div');
      info.className = 'cc-opp-count';
      info.textContent = s.cards[p] ? `持ち点 ${s.chips[p]}` : '脱落';
      chip.append(name, info);
      if (s.cards[p]) {
        const row = document.createElement('div');
        row.className = 'pk-mini ht-card';
        if (shown && s.fswap?.[p]) row.append(wasEl(s.fswap[p], o.fresh)); // 勝負がついたら「A → 4」
        row.append(cardEl(s.cards[p])); // ほかの人の札は見える
        chip.append(row);
      }
      const tags = [];
      if (s.got[p]) tags.push(['rank', `+${s.got[p]}`]);
      if (s.swapped?.[p]) tags.push(['rank', shown ? `取り替える前 ${cardLabel(s.swapped[p])}` : '取り替えた']);
      if (s.fswap?.[p]) tags.push(['rank', shown ? `取り替えさせられる前 ${cardLabel(s.fswap[p])}` : '取り替えさせられた']);
      if (s.act[p] === 'bet') tags.push(['last', '勝負']);
      else if (s.act[p] === 'fold') tags.push(['away', '降りた']);
      if (o.away[p]) tags.push(['away', '応答なし']);
      else if (o.sub?.[p]) tags.push(['away', 'CPU が代わりに']);
      for (const [cls, text] of tags) {
        const t = document.createElement('span');
        t.className = 'cc-tag ' + cls;
        t.textContent = text;
        chip.append(t);
      }
      opps.append(chip);
    }
    root.append(opps);

    const table = document.createElement('div');
    table.className = 'pk-table';
    table.innerHTML = `<div class="pk-pot">場の点 <b>${s.pot}</b>${s.carry && shown ? `（次の回へ ${s.carry}）` : ''}</div>`
      + `<div class="pk-meta">参加料 ${ANTE}・勝負 ${BET}</div>`;
    root.append(table);
    // 測るのは描き直しが済んでから（手元の札はこのあとで足すので、それも待つ）
    if (ffx) setTimeout(() => { if (table.isConnected) forceFly(ffx, root, me); }, 0);

    const log = document.createElement('p');
    log.className = 'cc-log';
    if (shown) {
      log.textContent = s.winners.length
        ? `${s.winners.map((p) => `${nameP(p)}（${cardLabel(s.cards[p])}）`).join('・')}の勝ち！ ${s.winners.length > 1 ? '山分け' : `${s.got[s.winners[0]]}点もらった`}`
        : '全員が降りたので、場の点は次の回へ持ち越し';
    } else log.textContent = logText(s, nameP);
    root.append(log);

    if (s.ranking) {
      const list = document.createElement('ol');
      list.className = 'df-ranking';
      for (const p of s.ranking) {
        const li = document.createElement('li');
        li.value = placeOf(s, p); // 同点は同じ番号
        li.textContent = `${nameP(p)}（持ち点 ${s.chips[p]}）`;
        list.append(li);
      }
      root.append(list);
    }

    if (me === null || !s.cards[me]) return;
    const head = document.createElement('div');
    head.className = 'cc-hand-head';
    head.textContent = `${nameP(me)}（${s.dealer === me ? 'Ⓓ 親・' : ''}持ち点 ${s.chips[me]}）`;
    const now = document.createElement('small');
    const swappedMe = s.swapped?.[me];
    const forcedMe = s.fswap?.[me]; // ほかの人に取り替えさせられた
    now.textContent = shown ? `${nameP(me)}の札は ${cardLabel(s.cards[me])} でした${swappedMe ? `（取り替える前は ${cardLabel(swappedMe)}）` : ''}${forcedMe ? `（取り替えさせられる前は ${cardLabel(forcedMe)}）` : ''}${s.got[me] ? `／ +${s.got[me]}` : ''}`
      : (s.act[me] === 'bet' ? '勝負しました' : s.act[me] === 'fold' ? '降りました'
        : swappedMe ? '札を取り替えました（新しい札も見えません）' : `${nameP(me)}の札は見えません（おでこに貼ってあるつもり）`)
        + (forcedMe ? '／札を取り替えさせられました' : '');
    head.append(now);
    root.append(head);

    const mine = document.createElement('div');
    mine.className = 'pk-hand ht-mine';
    if (shown) { if (forcedMe) mine.append(wasEl(forcedMe, o.fresh)); mine.append(cardEl(s.cards[me])); }
    else { const b = backEl(); b.classList.add('ht-hidden'); b.textContent = '？'; mine.append(b); }
    root.append(mine);

    if (o.canMove && s.phase === 'bet') {
      const actions = document.createElement('div');
      actions.className = 'cc-actions';
      const amount = Math.min(BET, s.chips[me]);
      const bet = document.createElement('button');
      bet.type = 'button';
      bet.className = 'btn primary'; // 種類を付ける（2026-11-17 見た目の点検。種類の無い btn は .board button に負けて枠も地も出なかった）
      bet.textContent = `勝負する（${amount}点）`;
      bet.onclick = () => o.onMove({ t: 'bet', r: s.round });
      const fold = document.createElement('button');
      fold.type = 'button';
      fold.className = 'btn secondary';
      fold.textContent = '降りる';
      fold.onclick = () => o.onMove({ t: 'fold', r: s.round });
      actions.append(bet, fold);
      if (s.rules.swap && s.swapped[me] === null) {
        // 札の取り替え（1回に1度だけ・点は払わない）。押したあとも自分の番のまま
        const swap = document.createElement('button');
        swap.type = 'button';
        swap.className = 'btn ghost';
        swap.textContent = '札を取り替える';
        swap.title = '自分の札を山の札と取り替えます（この回に1度だけ・点は払いません）。新しい札も見えません';
        swap.onclick = () => o.onMove({ t: 'swap', r: s.round });
        actions.append(swap);
      }
      if (targets.length) {
        // 取り替えさせる（対局の間に1人1回・点は払わない）。押してから相手の名前の札を押す。押したあとも自分の番のまま
        const force = document.createElement('button');
        force.type = 'button';
        force.className = forcing ? 'btn primary' : 'btn ghost';
        force.setAttribute('aria-pressed', String(forcing));
        force.textContent = forcing ? '取り替えさせる人の札を押す（やめる）' : '🔁 取り替えさせる（1回だけ）';
        force.onclick = () => { forceSel.on = !forceSel.on; this.render(root, s, { ...o, fresh: false }); };
        actions.append(force);
      }
      root.append(actions);
    } else if (o.canMove && shown) {
      const actions = document.createElement('div');
      actions.className = 'cc-actions';
      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'btn primary';
      next.textContent = '次の回へ';
      tapUp(next, () => o.onMove({ t: 'next', r: s.round })); // 押している間に描き直されても効くように
      actions.append(next);
      root.append(actions);
    }

    const help = document.createElement('details');
    help.className = 'pk-help';
    help.open = helpOpen;
    help.ontoggle = () => { helpOpen = help.open; };
    help.innerHTML = '<summary>札の強さ</summary><p>2 がいちばん弱く、3・4…10・J・Q・K、A がいちばん強い。マークは関係ありません。</p>';
    root.append(help);
  },
};
