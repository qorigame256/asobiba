// 石取りゲーム。2〜6人が順番に、1つの山から石を取る。
// 山は1つで15〜30個。1回に取れるのは1個から最大数まで。最大数は3〜5個のどれかを対局の始めに決め、その対局の間は変わらない
// （どちらも seed から作るので全員同じ。本人の決定・2026-10-03。前は「山いくつか」も選べたが、山1つだけにした）。
// 詳細設定「1回に取れる数」（2026-10-06 本人の決定）: おまかせ（最初。上のとおり3〜5個のどれか）／3個まで／4個まで／5個まで。
// 最後の1個を取った人の負け（詳細設定で「勝ち」にもできる）。3人以上のときも負けは1人だけ。
// 詳細設定「勝ち負け」の「取った数で勝負」（rules.last = 'count'。2026-10-07 本人の決定）: 山がなくなったとき、取った石の合計がいちばん多い人の勝ち
// （同じ数なら同着。最後の1個は関係ない）。取った数は局面の got（プレイヤー番号 → 個数）。got は取った数で勝負のときだけ持つ
// （負け・勝ちのときの局面は前と全く同じ）。
// 詳細設定「残りを隠す」（rules.hide。2026-10-07 本人の決定。最初はなし）: 山の石の絵と残りの数を見せず「？」の山にする。直前に取られた数・これまでに取られた数は見せる。
//   取る数は 1〜最大数のボタンで選ぶ。残りより多い数を選んだら、残りを全部取る（反則にすると、弾かれたことで残りの数が分かってしまうため。Claude の判断）。
//   そのときの局面の last には押した数（want）も残す。決着したら、山の石を全部見せる。CPU は今のまま（数を知っている。手札と同じ簡易の隠し方）。
//   なしのときは、手も局面も前と全く同じ。
// 詳細設定「山の数」（rules.heaps。2026-10-07 の19回目。本人が推奨どおり選んだ。分かれ目は Claude が決めた）: 1つ（最初・上のとおり）／3つ。
//   3つでは山は3・5・7個（昔からのニム）。自分の番に、1つの山から1個以上、その山の全部まで好きなだけ取れる（「1回に取れる数」は使わない）。
//   ただし「取った数で勝負」のときだけは「1回に取れる数」を使う（使わないと、いちばん大きい山を丸ごと取るだけの勝負になるため。Claude の判断）。
//   「残りを隠す」と一緒のときは、山の大きさを種から 2〜5・4〜7・6〜9 個で決める（3・5・7 のままだと、最初の数と取られた数から残りが分かってしまうため）。
//   各山の「？」と取られた数だけ見せ、空になった山は見せる（見せないと空の山を選んで番をむだにするため）。選べる数は 1〜その山の一番大きい場合の数（5・7・9。取った数で勝負では最大数まで）。
//   局面の形は山1つと同じ（piles・start が3つになるだけ。新しい欄は増やさない）。1つのときは手も局面も前と全く同じ。
// 詳細設定「山を分ける」（rules.split。2026-12-02 の52回目の案。本人が選んだ。最初はなし）: 石を取るかわりに、1つの山を2つに分けてもよい。
//   Claude の判断: 山が3つで、残りを隠さないときだけ使える（山1つは「1回に取れる数」で読み合う形なので混ぜない。隠すと分ける数が選べない）。
//   分けるのは、選んだ石から上の k 個を新しい山にして、もとの山のすぐ右（後ろ）に並べる。2個以上の山だけ分けられ、山は MAX_PILES まで
//   （画面に収まる数。分けるたびに山が増えるので、石の数より多くは分けられず、対局は必ず終わる）。何回でも分けられる。
//   分けた山の start は分けた数にし、もとの山の start は分けた数だけ減らす（取られた石の跡の数はそのまま残る）。局面の last は { p, pile, k, split: true }。
//   CPU は「分ける」も入れて読み切る（山の大きさを並べ替えて覚える。石は全部で15個なので形は少ない）。取った数で勝負でも分けられる（分けても石は増えないので、番を回すだけの手）。
//   なしのときは、手も局面も前と全く同じ。
// 手: { p, t: 'take', pile: 山の番号（山1つなら常に 0）, k: 取る数 } ／ { p, t: 'split', pile, k: 新しい山にする数 }

import { mulberry32 } from './util.js';

function int(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }

const multi = (s) => s.piles.length > 1;
const HIDE_SIZES = [[2, 5], [4, 7], [6, 9]]; // 山3つで残りを隠すときの、各山の大きさの幅
// 1回に選べる数の上限（残りは見ない）。山1つは最大数。山3つは好きなだけ（取った数で勝負だけ最大数まで）
function capOf(s, pile) {
  if (!multi(s)) return s.max;
  const top = hidden(s) ? HIDE_SIZES[pile][1] : s.start[pile];
  return counting(s) ? Math.min(s.max, top) : top;
}
const maxOf = (s, pile = 0) => Math.min(capOf(s, pile), s.piles[pile]);

export const MAX_PILES = 6; // 山を分けるときの山の数の上限
// 山を分けられる対局か（山3つ・残りを隠さない・設定があり）
export const splitting = (s) => s.rules.split === true && multi(s) && !hidden(s);
// 山 pile を分けられるか（2個以上で、山の数が上限より少ない）
const canSplit = (s, pile) => splitting(s) && s.piles[pile] >= 2 && s.piles.length < MAX_PILES;

function legalMoves(s) {
  const take = s.piles.flatMap((_, pile) => Array.from({ length: maxOf(s, pile) }, (_, i) => ({ pile, k: i + 1 })));
  if (!splitting(s)) return take;
  const split = s.piles.flatMap((v, pile) => (canSplit(s, pile) ? Array.from({ length: v - 1 }, (_, i) => ({ t: 'split', pile, k: i + 1 })) : []));
  return take.concat(split);
}

// 山3つ（勝ち・負け）の筋の良い手: 相手（2人のとき）が負けの形を残す手。形は高々 6×8×10 通りなので全部調べる（ニム和と同じ答え）。
// 山を分けるときは分ける手も入れ、山の大きさを並べ替えた形で覚える（空の山は数えない。山の数の上限には空の山も入るので、山の数も鍵に入れる）
const nimMemo = new Map();
function toMoveWins(piles, misere, split = false) {
  const key = (misere ? 'm' : 'n') + (split ? `s${piles.length}:` + piles.slice().sort((a, b) => a - b).join(',') : piles.join(','));
  if (nimMemo.has(key)) return nimMemo.get(key);
  // 山が全部ないとき: 最後を取った人の負け（misere）なら番の人の勝ち、勝ちなら番の人の負け
  let win = piles.every((v) => v === 0) ? misere : false;
  for (let i = 0; i < piles.length && !win; i++) {
    for (let k = 1; k <= piles[i] && !win; k++) {
      const next = piles.slice();
      next[i] -= k;
      if (!toMoveWins(next, misere, split)) win = true;
    }
    if (split && piles[i] >= 2 && piles.length < MAX_PILES) {
      for (let k = 1; k < piles[i] && !win; k++) {
        const next = piles.slice();
        next.splice(i, 1, piles[i] - k, k);
        if (!toMoveWins(next, misere, split)) win = true;
      }
    }
  }
  nimMemo.set(key, win);
  return win;
}
// 手を当てたあとの山の大きさ
function pilesAfter(piles, m) {
  const next = piles.slice();
  if (m.t === 'split') next.splice(m.pile, 1, piles[m.pile] - m.k, m.k);
  else next[m.pile] -= m.k;
  return next;
}

// 筋の良い手（2人のときの必勝法。3人以上でも同じ考えで打つ）。残りを「最大数＋1」の倍数（負けルールは倍数＋1）にする。無ければ null
export function goodMove(s) {
  if (multi(s)) {
    if (counting(s)) return null;
    for (const m of legalMoves(s)) {
      if (!toMoveWins(pilesAfter(s.piles, m), s.rules.last === 'lose', splitting(s))) return m;
    }
    return null;
  }
  const size = s.piles[0];
  const k = s.rules.last === 'lose' ? (size - 1) % (s.max + 1) : size % (s.max + 1);
  return k >= 1 && k <= maxOf(s) ? { pile: 0, k } : null;
}

function counting(s) { return s.rules.last === 'count'; }
function hidden(s) { return s.rules.hide === true; }

// 残りを隠すとき、画面に出してよい中身（画面に依存しない）。決着するまで残りの数は入れない
export function hiddenView(s, me = null) {
  if (multi(s)) { // 山3つ: 各山の取られた数・空になったか・押せる数（残りに関係なく、その山でいつも同じ）
    return {
      heaps: s.piles.map((v, pile) => ({ taken: s.start[pile] - v, empty: v === 0, buttons: Array.from({ length: capOf(s, pile) }, (_, i) => i + 1) })),
      last: s.last ? { p: s.last.p, pile: s.last.pile, k: s.last.k, ...(s.last.want ? { want: s.last.want } : {}), you: s.last.p === me } : null,
    };
  }
  const taken = s.start[0] - s.piles[0];
  return {
    taken, // これまでに取られた数（最初の数は見せないので、残りは分からない）
    last: s.last ? { p: s.last.p, k: s.last.k, ...(s.last.want ? { want: s.last.want } : {}), you: s.last.p === me } : null,
    buttons: Array.from({ length: s.max }, (_, i) => i + 1), // 押せる数（残りに関係なく、いつも 1〜最大数）
  };
}
const clone = (s) => ({ ...s, piles: s.piles.slice(), start: s.start.slice(), ...(s.got ? { got: s.got.slice() } : {}) });

let picked = null; // { step, pile, k } 取る石を選んでいるところ
let pickedOf = null; // どの対局の picked か（種）。手の数だけで見分けると、始め直した対局の同じ手番に前の選びかけが残る
// 山を分けるときの動き（2026-12-02 の UI・UX の18回目）: 描いたあと（requestAnimationFrame）に山と石の位置を山の入れ物から測って覚えておき、
// 山を分けた手が届いたら、覚えた前の位置から新しい位置へ滑らせる（FLIP）。分けた石は持ち上がって右の新しい山へ、右にあった山は場所をあける。
// 測るのは描き直しが済んでから（render の途中で大きさを読まない。CLAUDE.md の「壊しやすい所」）。山を分けられる対局だけ覚える
let seenNim = null; // { step, n: 山の数, cards: [{ x, y }], stones: [[{ x, y }]] }（山の入れ物の左上から）

// 分けた手の動き（上の seenNim の節）。P: 分けた山の番号、k: 新しい山にした数、rest: 分けた山に残った数。
// 新しい山（P+1）は前の局面に無いので、地と枠と見出しが現れるだけにする（山ごと透かすと中の石まで透けるため）。
// 石の動きは、その石の山の動きを引いた分だけ付ける（山も石も前の位置から滑るので、足すと2倍動いて見える）
function slideSplit(cards, before, now, P, k, rest) {
  const WAIT = 220; // 切れ目の線を見せてから滑らせる
  const ease = 'cubic-bezier(.4, 0, .2, 1)';
  const oldPile = (np) => (np <= P ? np : np === P + 1 ? null : np - 1);
  cards.forEach((card, np) => {
    const op = oldPile(np);
    let cdx = 0, cdy = 0;
    if (op === null) {
      card.animate([{ backgroundColor: 'transparent', borderColor: 'transparent' }, { offset: 0.4, backgroundColor: 'transparent', borderColor: 'transparent' }, {}], { duration: 520, delay: WAIT, easing: 'ease-out', fill: 'backwards' });
      card.querySelector('.nim-label')?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: 560, delay: WAIT, fill: 'backwards' });
    } else if (before.cards[op]) {
      cdx = before.cards[op].x - now.cards[np].x;
      cdy = before.cards[op].y - now.cards[np].y;
      if (cdx || cdy) card.animate([{ transform: `translate(${cdx}px, ${cdy}px)` }, { transform: 'none' }], { duration: 440, delay: WAIT, easing: ease, fill: 'backwards' });
    }
    // 分けた山に切れ目の線（残った石のすぐ上）
    if (np === P) {
      const stones = card.querySelectorAll('.nim-stone');
      const top = stones[rest - 1];
      if (top) {
        const cut = document.createElement('div');
        cut.className = 'nim-cut';
        cut.setAttribute('aria-hidden', 'true');
        cut.style.top = (now.stones[np][rest - 1].y - now.cards[np].y - 3) + 'px';
        card.append(cut);
        cut.animate([{ transform: 'scaleX(0)', opacity: 1 }, { transform: 'scaleX(1)', opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 900, easing: 'ease-out', fill: 'forwards' }).onfinish = () => cut.remove();
      }
    }
    [...card.querySelectorAll('.nim-stone')].forEach((e, j) => {
      // 前の局面でのこの石の場所（山の番号, 何番目）。分けた山の取られた跡は、分けた数だけ上にあった
      const [opl, oj] = np < P ? [np, j] : np === P ? [P, j < rest ? j : j + k] : np === P + 1 ? [P, rest + j] : [np - 1, j];
      const o1 = before.stones[opl]?.[oj];
      const n1 = now.stones[np]?.[j];
      if (!o1 || !n1) return;
      const dx = o1.x - n1.x - cdx, dy = o1.y - n1.y - cdy;
      if (np === P + 1) { // 分けた石: 持ち上がって右へ滑る（上の石から）
        e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx}px, ${dy - 10}px)`, offset: 0.2 }, { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 30}px)`, offset: 0.55 }, { transform: 'none' }],
          { duration: 600, delay: WAIT + (k - 1 - j) * 60, easing: ease, fill: 'backwards' });
      } else if (dx || dy) e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 440, delay: WAIT, easing: ease, fill: 'backwards' });
    });
  });
}

export default {
  id: 'nim',
  name: '石取りゲーム',
  icon: '🪨',
  desc: '順番に山から石を取る（1回に取れる数は3〜5個のどれかまで）。最後の1個を取らされた人の負け',
  ready: true,
  multi: true,
  minPlayers: 2,
  maxPlayers: 6,
  settings: [
    { key: 'max', label: '1回に取れる数', desc: 'おまかせは対局ごとに3〜5個のどれか', def: 0, choices: [[0, 'おまかせ'], [3, '3個まで'], [4, '4個まで'], [5, '5個まで']] },
    // 鍵と値（last・lose・win）は前のまま（前の部屋の設定がそのまま使えるように）。count は 2026-10-07 に足した
    { key: 'last', label: '勝ち負け', desc: '最後の1個を取った人が負け・勝ち、または取った石の数で勝負', def: 'lose', choices: [['lose', '最後の1個で負け'], ['win', '最後の1個で勝ち'], ['count', '取った数で勝負']] },
    { key: 'hide', label: '残りを隠す', desc: '山に残っている石の数を見せない。取った数だけ分かる', def: false },
    { key: 'heaps', label: '山の数', desc: '3つは3・5・7個の山。1つの山から好きなだけ取れる（取った数で勝負のときだけ「1回に取れる数」まで）', def: 1, choices: [[1, '1つ'], [3, '3つ']] },
    { key: 'split', label: '山を分ける', desc: `山が3つのとき、石を取るかわりに1つの山を2つに分けてもよい（山は${MAX_PILES}つまで。残りを隠すときは使えない）`, def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const rng = mulberry32(seed);
    const r = { last: 'lose', ...rules };
    const piles = rules.heaps !== 3 ? [int(rng, 15, 30)]
      : r.hide === true ? HIDE_SIZES.map(([lo, hi]) => int(rng, lo, hi)) : [3, 5, 7];
    const max = [3, 4, 5].includes(rules.max) ? rules.max : int(rng, 3, 5);
    const s = { n, seed, rules: r, piles, start: piles.slice(), max, turn: 0, ender: null, step: 0, last: null };
    if (counting(s)) s.got = Array(n).fill(0);
    return s;
  },

  turn(s) { return s.ender === null ? s.turn : null; },
  canAct(s, p) { return s.ender === null && s.turn === p; },

  // 効果音（sound.js の名前）。a = 前の局面、b = 今の局面、m = 打たれた手、me = 自分の番号
  sound() { return 'stone'; },
  result(s) {
    if (s.ender === null) return null;
    if (counting(s)) {
      // 取った数で勝負: いちばん多い人の勝ち（同じ数なら全員）
      const best = Math.max(...s.got);
      const winners = s.got.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0);
      const ranking = Array.from({ length: s.n }, (_, p) => p).sort((a, b) => s.got[b] - s.got[a]);
      const place = s.got.map((v) => 1 + s.got.filter((x) => x > v).length); // 席ごとの順位（同点は同じ。成績表の順位で点）
      return { winner: winners[0], winners, ranking, got: s.got.slice(), ender: s.ender, place };
    }
    const lose = s.rules.last === 'lose';
    // 最後を取った人が負けのとき、2人なら相手の勝ち。3人以上は「負けが1人」として表す
    const winner = lose ? (s.n === 2 ? 1 - s.ender : null) : s.ender;
    // 3人以上の「負けが1人」は、ほかの全員を勝ちに数える（成績表・連勝・王冠を判子とそろえる）
    const winners = lose && s.n > 2 ? { winners: Array.from({ length: s.n }, (_, p) => p).filter((p) => p !== s.ender) } : null;
    return { winner, ...winners, loser: lose ? s.ender : null, ender: s.ender };
  },

  resultText(res, me, pn) {
    if (res.got) {
      const best = res.got[res.winners[0]];
      if (res.winners.includes(me)) {
        const others = res.winners.filter((p) => p !== me);
        return `${best}個取って、あなたの勝ち！🎉${others.length ? `（${others.map(pn).join('・')}と同点）` : ''}`;
      }
      return `${res.winners.map(pn).join('・')}が${best}個取って勝ち！`;
    }
    if (res.loser === null) return res.winner === me ? '最後の1個を取って、あなたの勝ち！🎉' : `${pn(res.winner)}が最後の1個を取って勝ち！`;
    if (res.loser === me) return '最後の1個を取ってしまった…あなたの負け';
    if (res.winner === me) return '相手が最後の1個を取った！あなたの勝ち！🎉';
    return `${pn(res.loser)}が最後の1個を取って負け！`;
  },

  info(s) {
    if (multi(s)) {
      const how = counting(s) ? `1つの山から1〜${s.max}個まで取れます。山が全部なくなったとき、取った石がいちばん多い人の勝ち`
        : '1つの山から1個以上、好きなだけ取れます';
      const split = splitting(s) ? `。取るかわりに、2個以上の山を2つに分けてもよい（山は${MAX_PILES}つまで）` : '';
      return `山は${s.piles.length}つ。${how}${split}${hidden(s) ? '。残りの数は隠れています（残りより多く選ぶと、その山の残りを全部取ります）' : ''}`;
    }
    const base = `この対局は1回に1〜${s.max}個まで取れます`;
    const hide = hidden(s) ? '。残りの数は隠れています（残りより多く選ぶと、残りを全部取ります）' : '';
    return (counting(s) ? `${base}。山がなくなったとき、取った石がいちばん多い人の勝ち` : base) + hide;
  },

  apply(s0, m) {
    if (m?.t === 'split' && this.canAct(s0, m.p)) {
      if (!Number.isInteger(m.pile) || m.pile < 0 || m.pile >= s0.piles.length || !canSplit(s0, m.pile)) return null;
      if (!Number.isInteger(m.k) || m.k < 1 || m.k >= s0.piles[m.pile]) return null;
      const s = clone(s0);
      s.piles.splice(m.pile, 1, s0.piles[m.pile] - m.k, m.k);
      s.start.splice(m.pile, 1, s0.start[m.pile] - m.k, m.k); // もとの山は分けた分だけ短くする（取られた石の跡はそのまま残る）
      s.step += 1;
      s.last = { p: m.p, pile: m.pile, k: m.k, split: true };
      s.turn = (s.turn + 1) % s.n;
      return s;
    }
    if (!m || m.t !== 'take' || !this.canAct(s0, m.p)) return null;
    // 残りを隠すときは、最大数までならいつでも選べて、残りより多ければ残りを全部取る
    if (!Number.isInteger(m.pile) || m.pile < 0 || m.pile >= s0.piles.length || s0.piles[m.pile] === 0) return null;
    if (!Number.isInteger(m.k) || m.k < 1 || m.k > (hidden(s0) ? capOf(s0, m.pile) : maxOf(s0, m.pile))) return null;
    const k = Math.min(m.k, s0.piles[m.pile]);
    const s = clone(s0);
    s.piles[m.pile] -= k;
    s.step += 1;
    s.last = { p: m.p, pile: m.pile, k, ...(k < m.k ? { want: m.k } : {}) };
    if (counting(s)) s.got[m.p] += k;
    if (s.piles.every((v) => v === 0)) s.ender = m.p;
    else s.turn = (s.turn + 1) % s.n;
    return s;
  },

  // CPU: 3割は取れる手から適当に、残りは筋の良い手（無ければ1個だけ取って様子を見る）。
  // 取った数で勝負のときは、残りの7割は取れるだけ取る
  // 山3つ: 取った数で勝負は7割、いちばん大きい山から取れるだけ。勝ち・負けは筋の良い手（ニム和）を、石が7個より多い間は5割・7個以下では7割で打ち
  // （ニム和は人には見つけにくいので、序盤は山1つより少し弱めた。終盤は人も読めるので山1つと同じ）、無ければ7割はいちばん大きい山から1個取って様子を見る。
  // 3人以上でも同じ考えで打つ（山1つと同じ）。残りは取れる手から適当に
  cpuDelay(s) { return s.last?.split ? 1150 : undefined; }, // 分けた山の石が滑り終わるまで待つ（2026-12-25）
  cpu(s) {
    const list = legalMoves(s);
    if (multi(s)) {
      const big = s.piles.indexOf(Math.max(...s.piles));
      if (counting(s)) return Math.random() > 0.3 ? { t: 'take', pile: big, k: maxOf(s, big) } : { t: 'take', ...list[Math.floor(Math.random() * list.length)] };
      const good = goodMove(s);
      const total = s.piles.reduce((a, v) => a + v, 0);
      if (good && Math.random() < (total > 7 ? 0.5 : 0.7)) return { t: 'take', ...good };
      if (!good && Math.random() > 0.3) return { t: 'take', pile: big, k: 1 };
      return { t: 'take', ...list[Math.floor(Math.random() * list.length)] };
    }
    if (counting(s) && Math.random() > 0.3) return { t: 'take', pile: 0, k: maxOf(s) };
    const good = goodMove(s);
    if (good && Math.random() > 0.3) return { t: 'take', ...good };
    if (!good && Math.random() > 0.3) {
      const pile = s.piles.findIndex((v) => v > 0);
      return { t: 'take', pile, k: 1 };
    }
    const { pile, k } = list[Math.floor(Math.random() * list.length)];
    return { t: 'take', pile, k };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const can = o.canMove;
    if ((!can && !o.behind) || picked?.step !== s.step || pickedOf !== s.seed) picked = null; // o.behind: 裏から戻って打てない間も選んだ石を残す（取る・分けるは押せない形にする）
    pickedOf = s.seed;
    const draw = () => this.render(root, s, { ...o, fresh: false }); // 選んだだけの描き直しで、前の手の動きをくり返さない

    root.innerHTML = '';
    root.className = 'board nim';

    // 参加者（手番の人を光らせる）
    const res = this.result(s);
    const chips = document.createElement('div');
    chips.className = 'cc-opps';
    for (let p = 0; p < s.n; p++) {
      const chip = document.createElement('div');
      const won = res && (res.winners ? res.winners.includes(p) : res.winner === p || (res.loser !== null && res.loser !== p));
      chip.className = 'cc-opp' + (s.ender === null && s.turn === p ? ' turn' : '') + (won ? ' won' : '');
      const name = document.createElement('div');
      name.className = 'cc-opp-name';
      name.textContent = nameP(p);
      chip.append(name);
      if (counting(s)) { // 取った数で勝負: 取った石の数
        const got = document.createElement('div');
        got.className = 'mm-score nim-got';
        got.textContent = `${s.got[p]}個`;
        chip.append(got);
      }
      if (o.away[p] || (o.sub?.[p])) {
        const t = document.createElement('span');
        t.className = 'cc-tag away';
        t.textContent = o.away[p] ? '応答なし' : 'CPU が代わりに';
        chip.append(t);
      }
      chips.append(chip);
    }
    root.append(chips);
    if (hidden(s) && s.ender === null) { (multi(s) ? this.renderHiddenMulti : this.renderHidden).call(this, root, s, o, nameP, draw); return; }

    const total = s.piles.reduce((a, v) => a + v, 0);
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 山を分けた手で、前の局面（1手前）の位置を覚えていれば滑らせる。覚えていなければ（入り直した など）前と同じく新しい山の石が「ポン」と出る
    const slide = !!(o.fresh && s.last?.split && !quiet && seenNim?.step === s.step - 1 && seenNim.n === s.piles.length - 1);
    const field = document.createElement('div');
    field.className = 'nim-field' + (multi(s) ? ' nim-three' : ''); // 山3つは横に並べ、石は下から積む
    s.piles.forEach((size, pile) => {
      const row = document.createElement('div');
      row.className = 'nim-pile' + (picked?.pile === pile ? ' picking' : '');
      const label = document.createElement('div');
      label.className = 'nim-label';
      label.textContent = s.piles.length > 1 ? `山${pile + 1}・${size}個` : `残り${size}個`;
      const stones = document.createElement('div');
      stones.className = 'nim-stones';
      const max = maxOf(s, pile);
      for (let j = 0; j < s.start[pile]; j++) {
        const gone = j >= size;
        const k = size - j; // この石を押すと、ここから右端までを取る
        const ok = can && !gone && (k <= max || (canSplit(s, pile) && k < size)); // 山を分けるときは、取れない数でも分ける数として選べる
        const st = document.createElement(ok ? 'button' : 'span');
        st.className = 'nim-stone' + (gone ? ' gone' : '') + (ok ? ' playable' : '')
          + (picked?.pile === pile && !gone && k <= picked.k ? ' sel' : '')
          + (s.last && !s.last.split && s.last.pile === pile && gone && j < size + s.last.k ? ' taken' + (o.fresh ? ' pop' : '') : '')
          + (s.last?.split && s.last.pile + 1 === pile && !gone && o.fresh && !slide ? ' pop' : ''); // 分けてできた山の石（滑らせるときは付けない）
        if (ok) {
          st.type = 'button';
          st.setAttribute('aria-label', `${k}個取る`);
          st.onclick = () => { picked = { step: s.step, pile, k }; draw(); };
        }
        stones.append(st);
      }
      row.append(label, stones);
      field.append(row);
    });
    root.append(field);
    if (splitting(s)) {
      const before = slide ? seenNim : null;
      const step = s.step;
      requestAnimationFrame(() => {
        if (!field.isConnected) return;
        const base = field.getBoundingClientRect();
        const rel = (e) => { const r = e.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top }; };
        const cards = [...field.children];
        const now = { step, n: cards.length, cards: cards.map(rel), stones: cards.map((c) => [...c.querySelectorAll('.nim-stone')].map(rel)) };
        seenNim = now;
        if (before) slideSplit(cards, before, now, s.last.pile, s.last.k, s.piles[s.last.pile]);
      });
    }

    const msg = document.createElement('p');
    msg.className = 'cc-log';
    const pickTake = picked && picked.k <= maxOf(s, picked.pile);
    const pickSplit = picked && canSplit(s, picked.pile) && picked.k < s.piles[picked.pile];
    if (picked) msg.textContent = pickTake && pickSplit ? `山${picked.pile + 1}の上の${picked.k}個を、取るか別の山に分けるか選んでください`
      : pickSplit ? `山${picked.pile + 1}の上の${picked.k}個を別の山に分けます`
        : `${s.piles.length > 1 ? `山${picked.pile + 1}から` : ''}${picked.k}個取ります`;
    else if (s.last?.split) msg.textContent = `${nameP(s.last.p)}が山${s.last.pile + 1}を${s.piles[s.last.pile]}個と${s.last.k}個に分けた（全部で${total}個）`;
    else if (s.last?.want) msg.textContent = `${nameP(s.last.p)}が${multi(s) ? `山${s.last.pile + 1}から` : ''}${s.last.want}個取ろうとして、残りの${s.last.k}個を全部取った（山は最初${s.start.join('・')}個でした）`;
    else if (s.last) msg.textContent = `${nameP(s.last.p)}が${s.piles.length > 1 ? `山${s.last.pile + 1}から` : ''}${s.last.k}個取った（残り${total}個）${hidden(s) && s.ender !== null ? `（山は最初${s.start.join('・')}個でした）` : ''}`;
    else if (can) msg.textContent = splitting(s) ? '石をタップ（1つの山の、その石から上の石を取るか、別の山に分けます）'
      : multi(s) ? '取りたい石をタップ（1つの山の、その石から上の石を全部取ります）' : '取りたい石をタップ（その石から右の石を全部取ります）';
    else msg.textContent = `全部で${total}個`;
    root.append(msg);

    if (picked) {
      const actions = document.createElement('div');
      actions.className = 'cc-actions nim-actions';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn secondary';
      cancel.textContent = 'やめる';
      cancel.onclick = () => { picked = null; draw(); };
      actions.append(cancel);
      if (pickSplit) { // 山を分ける（詳細設定 split）
        const split = document.createElement('button');
        split.type = 'button';
        split.className = 'btn secondary';
        split.textContent = `${picked.k}個を別の山に分ける`;
        split.disabled = !can;
        split.onclick = () => { const { pile, k } = picked; picked = null; o.onMove({ t: 'split', pile, k }); };
        actions.append(split);
      }
      if (pickTake) {
        const take = document.createElement('button');
        take.type = 'button';
        take.className = 'btn primary';
        take.textContent = `${picked.k}個取る`;
        take.disabled = !can;
        take.onclick = () => { const { pile, k } = picked; picked = null; o.onMove({ t: 'take', pile, k }); };
        actions.append(take);
      }
      root.append(actions);
    }
  },
  // 残りを隠すときの画面（決着するまで）: 「？」の山と、直前に取られた石だけを色付きで出す。取る数は 1〜最大数のボタンで選ぶ
  renderHidden(root, s, o, nameP, draw) {
    const v = hiddenView(s, o.me >= 0 ? o.me : null);
    const can = o.canMove;
    const row = document.createElement('div');
    row.className = 'nim-pile' + (picked ? ' picking' : '');
    const label = document.createElement('div');
    label.className = 'nim-label';
    label.textContent = `残り ？個（これまでに取られた石 ${v.taken}個）`;
    const body = document.createElement('div');
    body.style.cssText = 'display: flex; align-items: center; gap: 12px; flex-wrap: wrap;';
    const pile = document.createElement('div');
    pile.setAttribute('aria-label', '残りの数は隠れています');
    pile.textContent = '？';
    pile.style.cssText = 'width: 64px; height: 64px; border-radius: 50%; display: grid; place-items: center; font-size: 2rem; font-weight: 800; color: #fff;'
      + ' background: radial-gradient(circle at 35% 30%, #a7a29a, #6c665e 70%); flex: none;';
    body.append(pile);
    if (v.last) { // 直前に取られた石（次の人が取るまで色付きで残す）
      const stones = document.createElement('div');
      stones.className = 'nim-stones';
      for (let j = 0; j < v.last.k; j++) {
        const st = document.createElement('span');
        st.className = 'nim-stone gone taken' + (o.fresh ? ' pop' : '');
        stones.append(st);
      }
      body.append(stones);
    }
    row.append(label, body);
    root.append(row);

    const msg = document.createElement('p');
    msg.className = 'cc-log';
    if (picked) msg.textContent = `${picked.k}個取ります（残りが足りなければ、残りを全部取ります）`;
    else if (v.last) msg.textContent = `${nameP(v.last.p)}が${v.last.k}個取った`;
    else if (can) msg.textContent = '取る数を選んでください（残りの数は見えません）';
    else msg.textContent = '残りの数は見えません';
    root.append(msg);

    const actions = document.createElement('div');
    actions.className = 'cc-actions nim-actions';
    if (picked) {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn secondary';
      cancel.textContent = 'やめる';
      cancel.onclick = () => { picked = null; draw(); };
      const take = document.createElement('button');
      take.type = 'button';
      take.className = 'btn primary';
      take.textContent = `${picked.k}個取る`;
      take.disabled = !can;
      take.onclick = () => { const { pile: p0, k } = picked; picked = null; o.onMove({ t: 'take', pile: p0, k }); };
      actions.append(cancel, take);
    } else if (can) {
      for (const k of v.buttons) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary';
        b.textContent = `${k}個`;
        b.onclick = () => { picked = { step: s.step, pile: 0, k }; draw(); };
        actions.append(b);
      }
    }
    if (actions.childElementCount) root.append(actions);
  },
  // 山3つで残りを隠すときの画面（決着するまで）: 3つの「？」の山を横に並べ、各山の取られた数と直前に取られた石を出す。
  // 山を押して選び、取る数を 1〜その山の上限のボタンで選んで「◯個取る」で決める。空になった山は見せて、選べなくする
  renderHiddenMulti(root, s, o, nameP, draw) {
    const v = hiddenView(s, o.me >= 0 ? o.me : null);
    const can = o.canMove;
    const field = document.createElement('div');
    field.className = 'nim-field nim-three';
    v.heaps.forEach((h, pile) => {
      const ok = can && !h.empty;
      const col = document.createElement(ok ? 'button' : 'div');
      col.className = 'nim-pile nim-hpile' + (picked?.pile === pile ? ' picking' : '') + (ok ? ' playable' : '') + (h.empty ? ' empty' : '');
      if (ok) {
        col.type = 'button';
        col.setAttribute('aria-label', `山${pile + 1}を選ぶ`);
        col.onclick = () => { picked = { step: s.step, pile, k: 0 }; draw(); };
      }
      const label = document.createElement('div');
      label.className = 'nim-label';
      label.textContent = `山${pile + 1}`;
      const ball = document.createElement('div');
      ball.className = 'nim-hidden-ball' + (h.empty ? ' empty' : '');
      ball.textContent = h.empty ? 'なし' : '？';
      const taken = document.createElement('div');
      taken.className = 'nim-label';
      taken.textContent = `取られた ${h.taken}個`;
      col.append(label, ball, taken);
      if (v.last?.pile === pile) { // 直前に取られた石（次の人が取るまで色付きで残す）
        const stones = document.createElement('div');
        stones.className = 'nim-stones';
        for (let j = 0; j < v.last.k; j++) {
          const st = document.createElement('span');
          st.className = 'nim-stone gone taken' + (o.fresh ? ' pop' : '');
          stones.append(st);
        }
        col.append(stones);
      }
      field.append(col);
    });
    root.append(field);

    const msg = document.createElement('p');
    msg.className = 'cc-log';
    if (picked?.k) msg.textContent = `山${picked.pile + 1}から${picked.k}個取ります（残りが足りなければ、その山の残りを全部取ります）`;
    else if (picked) msg.textContent = `山${picked.pile + 1}から何個取りますか（残りの数は見えません）`;
    else if (v.last) msg.textContent = `${nameP(v.last.p)}が山${v.last.pile + 1}から${v.last.k}個取った`;
    else if (can) msg.textContent = '石を取る山を選んでください（残りの数は見えません）';
    else msg.textContent = '残りの数は見えません';
    root.append(msg);

    const actions = document.createElement('div');
    actions.className = 'cc-actions nim-actions';
    if (picked) {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn secondary';
      cancel.textContent = 'やめる';
      cancel.onclick = () => { picked = null; draw(); };
      actions.append(cancel);
      if (!picked.k) actions.classList.add('nim-nums'); // 数のボタン（最大9個）は折り返して並べる
      if (picked.k) {
        const take = document.createElement('button');
        take.type = 'button';
        take.className = 'btn primary';
        take.textContent = `${picked.k}個取る`;
        take.disabled = !can;
        take.onclick = () => { const { pile, k } = picked; picked = null; o.onMove({ t: 'take', pile, k }); };
        actions.append(take);
      } else {
        for (const k of v.heaps[picked.pile].buttons) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn secondary';
          b.textContent = `${k}個`;
          b.onclick = () => { picked = { ...picked, k }; draw(); };
          actions.append(b);
        }
      }
    }
    if (actions.childElementCount) root.append(actions);
  },
};
