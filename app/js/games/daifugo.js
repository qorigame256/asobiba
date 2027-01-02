// 大富豪。3〜8人。トランプ52枚＋ジョーカー1枚を全部配り、手札を早く出し切った順に順位が付く。
// 強さ: 3 < 4 < … < K < A < 2。ジョーカーは1枚出しなら何にでも勝ち、組の中ではどの札の代わりにもなる。
// 手: { p, t: 'play', cards: [札…] } / { p, t: 'pass' } / { p, t: 'give', cards }（カード交換で上位が渡す札）
//     { p, t: 'seven', cards }（7渡しで次の人へ渡す札） / { p, t: 'ten', cards }（10捨てで捨てる札）
//     { p, t: 'bomb', r: 数字 1(A)〜13(K) }（12ボンバーで全員に捨てさせる数字）
//
// ルールの細かい決めごと（どれも Claude の判断。変えるなら本人に確認）:
//   - 1回パスした人は、場が流れるまで出せない。全員がパスしたら場が流れ、最後に出した人から（上がっていれば次の人から）。
//   - 1戦目は ♦3 を持っている人から。2戦目からは前の大貧民から。
//   - 階段は同じマーク3枚以上の連番。K-A-2 はつながるが 2-3-4 はつながらない。
//     階段どうしは一番弱い札で比べる（革命中・11バック中は一番強い札で比べる）。
//   - 革命は同じ数字4枚以上（階段では起きない。詳細設定「階段革命」があれば、同じマーク4枚以上の階段でも起きる）。8切り・11バックは、出した組に 8・J が入っていれば起きる（階段も含む）。
//   - しばりは、ジョーカーを含まない組で、前の組とマークが全く同じときに掛かる（場が流れるまで続く）。
//   - スペ3返しで ♠3 を出すと場が流れる。反則上がりと都落ちで下位になった人は、先になった人ほど下。
//   - 5飛び（詳細設定。2026-10-06 本人の決定で、5の枚数だけ飛ばす）: 同じ数字の組は枚数（ジョーカーも5として数える）、階段は5が入っていれば1人。
//     飛ばされた人は「パスした」扱い（場が流れるまで出せない）。全員飛ばしたら場が流れて出した人から。8切りなどで場が流れるときは飛ばさない。
//   - 7渡し・10捨て（詳細設定。2026-10-06 本人の決定）: 出した7（10）の枚数ぶん必ず、好きな札を次の人（上がっていない人）へ渡す（捨てる）。
//     数え方は5飛びと同じ（同じ数字の組は枚数、階段は1枚）。手札が足りなければ全部。出した人が渡し終える（捨て終える）まで次へ進まない（s.pend）。
//     階段に7と10が両方入っていたら、渡してから捨てる。渡す・捨てるで手札がなくなったら上がり（反則上がりにしない）。出して上がったときは何もしない。
//     8切りなどで場が流れるときも、渡し終えてから流す。CPU は弱い札から渡す（捨てる）。
//   - 9リバース（詳細設定。2026-10-06 本人の決定）: 9を出すたびに順番の向き（s.dir）が入れ替わり、場が流れてもそのまま。枚数に関係なく1回
//     （階段に9があっても1回）。逆回りでは「次の人」（5飛び・7渡しの相手も）が反対どなりになる。8切りなどで流れるときも向きは変わる。
//   - 12ボンバー（詳細設定。2026-10-07 本人の決定、細かい所は Claude の判断）: Q を出した人が数字を1つ（A〜K。ジョーカーは選べない）選び、
//     上がっていない全員（選んだ人も）がその数字の札を全部捨てる。Q の枚数に関係なく1回（階段に Q が入っていても・ジョーカーが Q の代わりでも1回）。
//     だれも持っていない数字も選べる。選ぶまで出した人の番のまま（s.pend の { t: 'bomb' }。7渡し・10捨てのあと、最後に選ぶ）。場の Q はそのまま。
//     8切りなどで流れるときも、選び終えてから流す。出して上がったとき・7渡しや10捨てで上がったときは選ばない。
//     捨てて手札がなくなった人は上がり（反則上がりにしない）。上がる順は、選んだ人から順番の向きに席の順。都落ちは最初に上がった人で見る（ふだんと同じ）。
//     CPU は自分が一番多く持っている数字（同じなら、いまの強さ（革命を見る）で弱い方）。2割は持っている数字から適当に選ぶ。
//   - 数しばり（詳細設定。2026-10-08 の22回目の案。細かい所は Claude の判断）: 同じ数字の組（1枚出し・2枚組など）で、前の組より
//     いまの強さでちょうど1つ強い数字を出すと掛かり、場が流れるまで、1つずつ強い数字しか出せない（例: 5 → 6 → 7）。
//     ジョーカーの入った組はその数字として数える。階段・ジョーカー1枚出しでは掛からない。ジョーカー1枚出しは数しばりでも出せる（マークのしばりと同じ）。
//     革命・11バックで強さの向きが変わったら、そのあとは変わった向きで1つ強い数字（例: 革命中の 7 の次は 6）。マークのしばりとは別で、両方同時にも掛かる。
//     2（革命中は3）の次は出せる数字が無いので、ジョーカー1枚出しのほかは全員パスになる。局面の nlock（なしのときは持たない）。
//   - 階段革命（詳細設定。2026-10-08 の24回目の案。細かい所は Claude の判断）: 4枚以上の階段（ジョーカー入りも）を出すと革命（革命中なら革命返し）。
//     「革命」が なし のときは起きない（革命そのものを使わないため）。ほかの革命と同じく s.rev を入れ替えるだけで、11バックとも重なる。
//   - カード交換: 大貧民の一番強い2枚 → 大富豪、大富豪が選んだ2枚 → 大貧民。4人以上なら貧民と富豪で1枚ずつも。
//     前の対局と顔ぶれが違うときは交換しない。
//   - 何回か勝負（詳細設定。2026-10-08 の23回目の案。1回（最初。今までどおり）・3回・5回）: 1つの対局の中で決めた回数だけ配り直す。
//     1回ごとに順位で点をもらう（最下位 0点・1つ上がるごとに +1点。4人なら 大富豪 3・富豪 2・貧民 1・大貧民 0、3人なら 2・1・0）。
//     全部の回の合計点がいちばん多い人の優勝（同じ点なら全員の勝ち。順位は同じ点なら同じ順位）。
//     1回が終わると順位と点を見せ（phase 'gap'）、対局しているだれかが「次の回へ」（手 { p, t: 'next' }）を押すと配る（CPU は4秒で押す）。
//     2回目からは前の回の順位で、いつものカード交換・前の大貧民から・都落ちをする（対局をまたぐ引き継ぎと同じ形）。
//     配りの種は対局の種と回の数から（handSeed。1回目は今までと同じ配り）。局面の match（{ of, no, pts, seed, gain: その回の点 }）。
//     対局をまたぐ順位の引き継ぎ（carry）は合計点の順（同じ点なら最後の回の順位で決める）。1回のときは match を持たず、今までと全く同じ局面。

import { mulberry32, shuffle, tapUp } from './util.js';
import { JOKER, SUITS, SUIT_MARK, suitOf, rankOf, rankLabel, makeDeck, cardEl, cardLabel, fanHand, dragSort, ownOrder, setOwnOrder, peekBox, gapRow } from './cards.js';

const power = (c) => {
  if (c === JOKER) return 16;
  const r = rankOf(c);
  return r <= 2 ? r + 13 : r; // A = 14, 2 = 15
};
const powerLabel = (p) => rankLabel(p > 13 ? p - 13 : p);

// 手札の並べ方（2026-11-12 本人の選択。card-games.md）: 強さ順（今まで）⇄ マーク順。画面の並びだけを変える（局面の手札は強さ順のまま）。
// Claude の判断: 端末ごとに覚える（localStorage の bg-df-order）。マーク順では、同じマークで強さが3つ以上続く札（階段にできる札。ジョーカーは数えない。K-A-2 はつながる）を青緑の点線で囲む（.df-kai。出せる札の金の縁と見分けるため。見本の金の縁から変えたことを 2026-11-12 に本人が承認）
const ORDER_KEY = 'bg-df-order';
let suitOrder = (() => { try { return typeof localStorage !== 'undefined' && localStorage.getItem(ORDER_KEY) === 'suit'; } catch { return false; } })();
const bySuit = (a, b) => (a === JOKER) - (b === JOKER) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)) || power(a) - power(b);
function stairCards(hand) {
  const out = new Set();
  for (const su of SUITS) {
    const cs = hand.filter((c) => c !== JOKER && suitOf(c) === su).sort((a, b) => power(a) - power(b));
    let run = [];
    for (let i = 0; i <= cs.length; i++) {
      if (i < cs.length && run.length && power(cs[i]) === power(run.at(-1)) + 1) { run.push(cs[i]); continue; }
      if (run.length >= 3) run.forEach((c) => out.add(c));
      run = i < cs.length ? [cs[i]] : [];
    }
  }
  return out;
}
const sortHand = (h) => h.sort((a, b) => power(a) - power(b) || SUITS.indexOf(suitOf(a)) - SUITS.indexOf(suitOf(b)));

export function titles(n) {
  if (n === 3) return ['大富豪', '平民', '大貧民'];
  return Array.from({ length: n }, (_, i) => {
    if (i === 0) return '大富豪';
    if (i === n - 1) return '大貧民';
    if (i === 1) return '富豪';
    if (i === n - 2) return '貧民';
    return '平民';
  });
}

/* ---------- 組（場に出す札のまとまり） ---------- */

// 選んだ札をどういう組として読めるか。ジョーカー入りの階段は読み方が2通りになることがある
function readMeld(cards, rules) {
  const n = cards.length;
  const jokers = cards.filter((c) => c === JOKER).length;
  const plain = cards.filter((c) => c !== JOKER);
  const base = { n, cards: cards.slice(), jokers };
  if (!plain.length) return n === 1 ? [{ ...base, kind: 'set', lo: 16, hi: 16, solo: true, suits: [] }] : [];
  const pw = plain.map(power);
  const out = [];
  if (pw.every((p) => p === pw[0])) out.push({ ...base, kind: 'set', lo: pw[0], hi: pw[0], suits: plain.map(suitOf) });
  if (rules.stairs && n >= 3 && plain.every((c) => suitOf(c) === suitOf(plain[0])) && new Set(pw).size === pw.length) {
    const lo = Math.min(...pw);
    const hi = Math.max(...pw);
    const gaps = hi - lo + 1 - plain.length;
    if (gaps <= jokers) {
      const extra = jokers - gaps; // あまったジョーカーを上か下に付ける
      for (let below = 0; below <= extra; below++) {
        const L = lo - below;
        const H = hi + extra - below;
        if (L >= 3 && H <= 15) out.push({ ...base, kind: 'seq', lo: L, hi: H, suits: [suitOf(plain[0])] });
      }
    }
  }
  return out;
}

const contains = (m, p) => !m.solo && m.lo <= p && p <= m.hi;
const lockKey = (m) => (m.kind === 'seq' ? m.suits.slice() : m.suits.slice().sort());

function fitsLock(m, lock) {
  if (m.kind === 'seq') return lock.length === 1 && m.suits[0] === lock[0];
  const rest = lock.slice();
  for (const s of m.suits) {
    const i = rest.indexOf(s);
    if (i < 0) return false;
    rest.splice(i, 1);
  }
  return true; // 足りない分はジョーカーが埋める
}

const reversed = (s) => s.rev !== s.back;

function beats(m, s) {
  const f = s.field;
  if (!f) return true;
  if (m.kind !== f.kind || m.n !== f.n) return false;
  if (f.solo) return !!s.rules.spe3 && m.cards[0] === 's3';
  if (m.solo) return true;
  if (s.lock && !fitsLock(m, s.lock)) return false;
  if (s.nlock && m.lo !== f.lo + (reversed(s) ? -1 : 1)) return false;
  if (m.kind === 'set') return reversed(s) ? m.lo < f.lo : m.lo > f.lo;
  return reversed(s) ? m.hi < f.hi : m.lo > f.lo;
}

// 出せる読み方のうち、いまの向きで一番強いもの（無ければ null）
function pickMeld(cards, s) {
  const ok = readMeld(cards, s.rules).filter((m) => beats(m, s));
  if (!ok.length) return null;
  return ok.sort((a, b) => (reversed(s) ? a.hi - b.hi : b.lo - a.lo))[0];
}

function combos(arr, k) {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [x, ...rest] = arr;
  return [...combos(rest, k - 1).map((c) => [x, ...c]), ...combos(rest, k)];
}

// 手札から作れる組の候補（場に出せるかは見ていない）
function candidates(hand, rules) {
  const out = [];
  const jk = hand.includes(JOKER);
  const byPow = new Map();
  for (const c of hand) if (c !== JOKER) byPow.set(power(c), [...(byPow.get(power(c)) ?? []), c]);
  for (const cs of byPow.values()) {
    for (let k = 1; k <= cs.length; k++) {
      for (const pick of combos(cs, k)) {
        out.push(pick);
        if (jk) out.push([...pick, JOKER]);
      }
    }
  }
  if (jk) out.push([JOKER]);
  if (rules.stairs) {
    for (const suit of SUITS) {
      const have = new Map(hand.filter((c) => suitOf(c) === suit).map((c) => [power(c), c]));
      for (let lo = 3; lo <= 13; lo++) {
        for (let hi = lo + 2; hi <= 15; hi++) {
          const cards = [];
          let miss = 0;
          for (let p = lo; p <= hi; p++) if (have.has(p)) cards.push(have.get(p)); else miss++;
          if (miss > (jk ? 1 : 0)) break;
          if (miss) cards.push(JOKER);
          if (cards.length >= 3) out.push(cards);
        }
      }
    }
  }
  return out;
}

function legalPlays(s, p) {
  const seen = new Set();
  const list = [];
  for (const cards of candidates(s.hands[p], s.rules)) {
    const key = cards.slice().sort().join();
    if (seen.has(key)) continue;
    seen.add(key);
    const m = pickMeld(cards, s);
    if (m) list.push(m);
  }
  return list;
}

/* ---------- 進行 ---------- */

const isActive = (s, p) => !s.out.includes(p) && !s.fouls.includes(p);

// from から k 人先の席（いまの向きで）
const seatAt = (s, from, k) => (((from + k * (s.dir ?? 1)) % s.n) + s.n) % s.n;

function nextActive(s, from) {
  for (let k = 1; k <= s.n; k++) {
    const q = seatAt(s, from, k);
    if (isActive(s, q)) return q;
  }
  return from;
}

function clearField(s) {
  // 流れた札（場が流れる動き。2026-11-16。画面だけが使う）。s.last はどの手でもこの手の中で新しく作ったものなので、書き足してよい
  if (s.field && s.last) s.last.swept = s.field.cards.slice();
  s.field = null;
  s.by = null;
  s.passed = s.passed.map(() => false);
  s.lock = null;
  if (s.nlock) delete s.nlock;
  s.back = false;
}

// 次に出す人へ。パスしていない人がもう居なければ場を流す
function advance(s, from) {
  for (let k = 1; k <= s.n; k++) {
    const q = seatAt(s, from, k);
    if (!isActive(s, q) || s.passed[q]) continue;
    if (q === s.by) break;
    s.turn = q;
    return;
  }
  const leader = isActive(s, s.by) ? s.by : nextActive(s, s.by);
  clearField(s);
  s.turn = leader;
  s.last = { ...s.last, flowed: true };
}

function finishIfOver(s) {
  const rest = Array.from({ length: s.n }, (_, i) => i).filter((p) => isActive(s, p));
  if (rest.length > 1) return false;
  s.ranking = [...s.out, ...rest, ...s.fouls.slice().reverse()];
  s.phase = 'done';
  if (s.match) settle(s);
  return true;
}

/* ---------- 何回か勝負（詳細設定） ---------- */

const MATCHES = [3, 5];
const handSeed = (seed, no) => (no === 1 ? seed : (seed ^ Math.imul(no, 0x9e3779b1)) >>> 0);

// 回が終わった局面に、順位の点（最下位 0点・1つ上がるごとに +1点）を足す。最後の回でなければ回の間（gap）へ
function settle(s) {
  const gain = Array(s.n).fill(0);
  s.ranking.forEach((p, i) => { gain[p] = s.n - 1 - i; });
  const pts = s.match.pts.map((x, p) => x + gain[p]);
  s.match = { ...s.match, pts, gain };
  if (s.match.no < s.match.of) s.phase = 'gap';
  else s.match.final = true;
}

// 合計点の順（同じ点なら最後の回の順位）
const matchOrder = (s) => s.ranking.slice().sort((a, b) => s.match.pts[b] - s.match.pts[a] || s.ranking.indexOf(a) - s.ranking.indexOf(b));
// 同じ点なら同じ順位
const placeOf = (pts, p) => 1 + pts.filter((x) => x > pts[p]).length;

function validCards(cards, hand) {
  if (!Array.isArray(cards) || !cards.length) return false;
  const rest = hand.slice();
  for (const c of cards) {
    const i = rest.indexOf(c);
    if (i < 0) return false;
    rest.splice(i, 1);
  }
  return true;
}

const removeCards = (hand, cards) => hand.filter((c) => !cards.includes(c));

// p が上がる（都落ちも見る）
function goOut(s, p, last) {
  s.out.push(p);
  last.done = true;
  if (s.rules.miyako && s.prevRank && s.out.length === 1) {
    const king = s.prevRank.indexOf(0);
    if (king !== p && isActive(s, king)) { s.fouls.push(king); last.miyako = king; }
  }
}

// 場に出したあとの「流す」か「次の人へ」
function afterPlay(s, p, flow) {
  if (flow) {
    clearField(s);
    s.turn = isActive(s, p) ? p : nextActive(s, p);
  } else {
    advance(s, p);
  }
}

// 12ボンバー: 数字 r の札を、上がっていない全員の手札から捨てる（選んだ p から順番の向きに）。手札がなくなった人は上がり
function bomb(s, p, r, last) {
  const order = Array.from({ length: s.n }, (_, k) => seatAt(s, p, k)).filter((q) => isActive(s, q));
  last.hits = [];
  for (const q of order) {
    const k = s.hands[q].filter((c) => rankOf(c) === r).length;
    if (!k) continue;
    s.hands[q] = s.hands[q].filter((c) => rankOf(c) !== r);
    last.hits.push([q, k]);
  }
  for (const q of order) {
    if (s.hands[q].length || !isActive(s, q)) continue; // 都落ちで先に最下位になった人は飛ばす
    const x = {};
    goOut(s, q, x);
    (last.outs ??= []).push(q);
    if (x.miyako !== undefined) last.miyako = x.miyako;
  }
}

const clone = (s) => ({
  ...s, hands: s.hands.map((h) => h.slice()), passed: s.passed.slice(), out: s.out.slice(), fouls: s.fouls.slice(),
  gives: s.gives.slice(), swaps: s.swaps.slice(),
});

/* ---------- 画面 ---------- */

let sel = { key: null, cards: [] }; // 選んでいる札（通信で描き直されても消えないよう外に持つ）
let drawNow = null; // 最後に描いた局面で描き直す（押している間に作り直された「並べ方」のボタンが使う）
// 出せる札が無いときの自動パス（2026-10-26 本人の依頼）。同じ局面で2回送らないよう、送った局面を覚える
let autoPassKey = null;
const AUTO_PASS_MS = 1200;

const RULE_LIST = [
  { key: 'revolution', label: '革命', desc: '同じ数字4枚で、強さの順番が逆になる', def: true },
  { key: 'eight', label: '8切り', desc: '8を出すと場が流れ、出した人から始める', def: true },
  { key: 'stairs', label: '階段', desc: '同じマークで3枚以上の連番を出せる', def: true },
  { key: 'stairRev', label: '階段革命', desc: '同じマークで4枚以上の階段を出しても革命になる（「革命」と「階段」が あり のとき）', def: false },
  { key: 'shibari', label: 'しばり', desc: '前と同じマークを出すと、場が流れるまでそのマークしか出せない', def: true },
  { key: 'numLock', label: '数しばり', desc: '前の組より1つ強い数字（5 の次の 6 など）を出すと、場が流れるまで1つずつ強い数字しか出せない（同じ数字の組だけ。階段では掛からない）', def: false },
  { key: 'exchange', label: 'カード交換', desc: '2戦目から、大富豪と大貧民（4人以上なら富豪と貧民も）が札を交換', def: true },
  { key: 'five', label: '5飛び', desc: '5を出すと、出した5の枚数だけ次の人を飛ばす（飛ばされた人はパスと同じ）', def: false },
  { key: 'seven', label: '7渡し', desc: '7を出すと、出した7の枚数だけ好きな札を次の人に渡す（必ず）', def: false },
  { key: 'ten', label: '10捨て', desc: '10を出すと、出した10の枚数だけ好きな札を捨てる（必ず）', def: false },
  { key: 'bomber', label: '12ボンバー', desc: 'Q を出した人が数字を1つ選び、全員がその数字の札を全部捨てる', def: false },
  { key: 'nine', label: '9リバース', desc: '9を出すと順番の向きが逆になる（次に9が出るまでそのまま）', def: false },
  { key: 'elevenBack', label: '11バック', desc: 'J を出すと、場が流れるまで強さの順番が逆になる', def: false },
  { key: 'spe3', label: 'スペ3返し', desc: 'ジョーカー1枚には ♠3 で勝てる', def: false },
  { key: 'miyako', label: '都落ち', desc: '大富豪が1番に上がれないと、その時点で大貧民になる', def: false },
  { key: 'foul', label: '反則上がり', desc: '2・ジョーカー・8（革命中は3）で上がると最下位', def: false },
  { key: 'match', label: '何回か勝負', desc: '決めた回数だけ続けて遊ぶ。1回ごとに順位で点（最下位 0点・1つ上がるごとに +1点）をもらい、合計点がいちばん多い人の優勝。2回目からは前の回の順位でカード交換', def: 1, choices: [[1, '1回'], [3, '3回'], [5, '5回']] },
];

// 場が流れる動き（2026-11-16 の UI・UX の7回目。本人の選択。card-games.md の「演出」）: 場が流れたとき（全員のパス・8切り・スペ3返し など）、
// 流れた札（s.last.swept）が次に出す人の席へ滑って消え、その人の札が光る。次が自分なら下（手札のほう）へ滑る。
// 盤は描き直しのたびに作り直されるので、始めた時刻を覚えて続きから動かす（cards.js の turnUp と同じ考え）。読み込み直し・あとから見た人には出さない。
// 8切りなどで出した札そのものが流れるときは、札が場へ飛んで来終わってから滑らせる（main.js の flyPlay がおよそ 0.5秒）。秒数は Claude の判断
const SWEEP_MS = 520;
const sweptAt = new Map();
const sweepWait = (L, me) => (L.t === 'play' ? (L.p === me ? 380 : 620) : 250); // 流れる前に場の札を見せる時間（cpuDelay は、いちばん長く見せる「ほかの人」の画面に合わせる）
function sweepField(root, cards, opps, s, o, me) {
  const L = s.last;
  if (!L?.swept || s.field) return;
  const key = `${s.seed}:${s.step}`;
  const now = Date.now();
  if (o.fresh && !sweptAt.has(key) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    sweptAt.set(key, now);
    if (sweptAt.size > 30) sweptAt.delete(sweptAt.keys().next().value);
  }
  const wait = sweepWait(L, me);
  const t = now - (sweptAt.get(key) ?? -Infinity);
  if (t >= wait + SWEEP_MS + 700) return;
  const lead = s.phase === 'play' ? s.turn : null;
  const chip = lead !== null && lead !== me ? opps.children[me === null ? lead : (lead - me + s.n) % s.n - 1] : null; // 席の札は自分の次の人から順に並んでいる
  const pile = document.createElement('div');
  pile.className = 'df-sweep';
  pile.setAttribute('aria-hidden', 'true');
  L.swept.forEach((c, j) => {
    const e = cardEl(c);
    if (t < 60) { // 出したばかりの札は、いつもどおり席（手札）から場へ飛んで来る（描き直しの途中からは飛ばさない）
      e.dataset.fly = `c:${c}#${L.swept.slice(0, j).filter((x) => x === c).length}`;
      if (L.t === 'play' && L.p !== me) Object.assign(e.dataset, { flyFrom: `opp:${L.p}`, flyTurn: '' });
    }
    pile.append(e);
  });
  cards.classList.add('df-sweeping');
  cards.style.setProperty('--wait-empty', `${wait + SWEEP_MS - t}ms`); // 「場は空です」は札が滑り終わってから出す
  cards.append(pile);
  const a = cards.getBoundingClientRect();
  const z = chip?.getBoundingClientRect();
  const dx = z ? z.left + z.width / 2 - (a.left + a.width / 2) : 0;
  const dy = z ? z.top + z.height / 2 - (a.top + a.height / 2) : lead === me ? 150 : 0;
  pile.style.cssText = `--dx:${dx.toFixed(0)}px;--dy:${dy.toFixed(0)}px;--wait:${wait - t}ms`;
  if (chip) { chip.classList.add('df-lead'); chip.style.setProperty('--wait', `${wait + SWEEP_MS - 120 - t}ms`); }
}

function logText(s, nameP) {
  const L = s.last;
  if (!L) {
    const no = s.match && s.match.no > 1 ? `${s.match.no}回目を配りました。` : ''; // 何回か勝負
    if (s.phase === 'exchange') return no + 'カード交換: 下位の人の強い札は、上位の人へ自動で渡りました';
    return no + (s.prevRank ? '前の大貧民から始めます' : '♦3 を持っている人から始めます');
  }
  let t;
  if (L.t === 'give' || L.t === 'seven') t = `${nameP(L.p)}が\u200B${nameP(L.to)}に${L.n}枚渡した${L.t === 'seven' ? '（7渡し）' : ''}`;
  else if (L.t === 'ten') t = `${nameP(L.p)}が${L.n}枚捨てた（10捨て）`;
  else if (L.t === 'pass') t = `${nameP(L.p)}はパス`;
  else if (L.t === 'bomb') {
    const hits = L.hits.map(([q, k]) => `${nameP(q)} ${k}枚`).join('・');
    t = `${nameP(L.p)}が 12ボンバー：${rankLabel(L.r)} を指定（${hits || 'だれも持っていなかった'}）`;
    if (L.outs) t += ` → ${L.outs.map(nameP).join('・')}が上がり！`;
  }
  else t = `${nameP(L.p)}が ${L.cards.map(cardLabel).join(' ')} を出した`;
  if (L.effects?.length) t += `（${L.effects.join('・')}）`;
  if (L.foul) t += ' → 反則上がりで最下位';
  else if (L.done) t += ' → 上がり！';
  if (L.miyako !== undefined) t += ` → ${nameP(L.miyako)}は都落ち`;
  if (L.flowed) t += ' → 場が流れた';
  return t;
}

export default {
  id: 'daifugo',
  name: '大富豪',
  icon: '👑',
  desc: '強い札を出して手札を早くなくす。革命・8切りなどのルールは待合室で選べる',
  ready: true,
  multi: true,
  minPlayers: 3,
  maxPlayers: 8,
  settings: RULE_LIST,

  init(n, seed, { rules = {}, prev = null } = {}) {
    const deck = shuffle(makeDeck(1), mulberry32(seed));
    const hands = Array.from({ length: n }, () => []);
    deck.forEach((c, i) => hands[i % n].push(c));
    hands.forEach(sortHand);
    // 前の順位は 0〜人数-1 がそろっているときだけ使う（人数が減って歯抜けになると、カード交換で例外・番が -1 になった。2026-12-23 の点検）
    const ok = Array.isArray(prev) && prev.length === n && prev.every((r) => Number.isInteger(r) && r >= 0 && r < n) && new Set(prev).size === n;
    const s = {
      n, seed, rules: { ...rules }, hands, field: null, by: null, passed: Array(n).fill(false), out: [], fouls: [],
      rev: false, back: false, lock: null, turn: 0, phase: 'play', gives: [], swaps: [],
      prevRank: ok ? prev.slice() : null, ranking: null, step: 0, last: null,
    };
    if (s.prevRank && rules.exchange) {
      const who = (r) => s.prevRank.indexOf(r);
      const pairs = [[who(0), who(n - 1), 2]];
      if (n >= 4) pairs.push([who(1), who(n - 2), 1]);
      for (const [hi, lo, k] of pairs) {
        const strong = hands[lo].slice(-k);
        hands[lo] = hands[lo].slice(0, -k);
        hands[hi] = sortHand([...hands[hi], ...strong]);
        s.swaps.push({ from: lo, to: hi, cards: strong });
        s.gives.push({ from: hi, to: lo, k });
      }
      s.phase = 'exchange';
    }
    s.turn = s.prevRank ? s.prevRank.indexOf(n - 1) : hands.findIndex((h) => h.includes('d3'));
    // 何回か勝負（詳細設定）。1回のときは局面に何も足さない
    if (MATCHES.includes(rules.match)) s.match = { of: rules.match, no: 1, pts: Array(n).fill(0), seed, gain: null };
    return s;
  },

  // 何回か勝負: 次の回を配る。前の回の順位でカード交換・前の大貧民から（対局をまたぐ引き継ぎと同じ）
  nextHand(s0) {
    const M = s0.match;
    const no = M.no + 1;
    const prev = Array.from({ length: s0.n }, (_, p) => s0.ranking.indexOf(p));
    const s = this.init(s0.n, handSeed(M.seed, no), { rules: s0.rules, prev });
    s.match = { ...M, no, gain: null };
    s.step = s0.step + 1;
    return s;
  },

  turn(s) { return s.phase === 'play' ? s.turn : null; },
  canAct(s, p) {
    if (s.phase === 'gap') return Number.isInteger(p) && p >= 0 && p < s.n; // 何回か勝負の回の間は、だれでも「次の回へ」
    if (s.phase === 'exchange') return s.gives[0].from === p;
    return s.phase === 'play' && s.turn === p;
  },
  result(s) {
    if (s.phase !== 'done') return null;
    if (!s.match) return { winner: s.ranking[0], ranking: s.ranking };
    // 何回か勝負: 合計点の順。いちばん多い人が2人以上なら全員の勝ち
    const ranking = matchOrder(s);
    const pts = s.match.pts;
    const top = ranking.filter((p) => pts[p] === pts[ranking[0]]);
    const place = pts.map((_, p) => placeOf(pts, p)); // 同じ点なら同じ順位（判子と音が並びの順で分かれないように）
    return top.length > 1 ? { winner: ranking[0], winners: top, ranking, pts, place } : { winner: ranking[0], ranking, pts, place };
  },
  startSound: 'shuffle',
  // 効果音（sound.js の名前）。a = 前の局面、b = 今の局面、m = 打たれた手、me = 自分の番号
  // 結果に名場面（2026-11-12。main.js の appendScenes）: 1人1行。出した組で起きた技（革命・8切り など）の回数の多い順に2つまで、技が無ければ出した組の数といちばん多く出した枚数。
  // 何回か勝負は最後の回だけ数える（回が替わると局面を作り直すため。Claude の判断）
  scenes(steps, n) {
    const fx = Array.from({ length: n }, () => ({}));
    const plays = Array(n).fill(0);
    const most = Array(n).fill(0);
    for (const { before, after, move } of steps) {
      if (move.t === 'next') { fx.forEach((f) => { for (const k of Object.keys(f)) delete f[k]; }); plays.fill(0); most.fill(0); continue; }
      const L = after.last;
      if (move.t !== 'play' || !L || L.p !== move.p || L === before.last || !Array.isArray(L.cards)) continue;
      plays[L.p]++;
      most[L.p] = Math.max(most[L.p], L.cards.length);
      for (const e of L.effects ?? []) { const k = e.startsWith('しばり') ? 'しばり' : e; fx[L.p][k] = (fx[L.p][k] ?? 0) + 1; }
    }
    return fx.map((f, p) => {
      const top = Object.entries(f).sort((x, y) => y[1] - x[1]).slice(0, 2);
      if (top.length) return '技: ' + top.map(([k, v]) => (v > 1 ? `${k}×${v}` : k)).join('・');
      return plays[p] ? `出した組 ${plays[p]}回（いちばん多くて ${most[p]}枚）` : null;
    });
  },
  // あなたの番までに起きたこと（2026-11-11。room.md「UI・UX の4回目」）: 順番の帯の札の下に出す短い言葉（名前は付けない）
  // あと一歩の人に印（2026-11-13。room.md「UI・UX の6回目」）: 手札が残り1枚の人の順番の帯の札に出す言葉（main.js の turnBand）
  reach(s) { return s.phase === 'play' ? s.hands.map((h, p) => (h.length === 1 && isActive(s, p) ? 'あと1枚' : null)) : null; },
  said(a, b, m) {
    const L = b.last;
    if (m.t === 'next') return false;
    if (!L || L.p !== m.p || JSON.stringify(L) === JSON.stringify(a.last)) return null;
    let t;
    if (L.t === 'give' || L.t === 'seven') t = `${L.n}枚渡した`;
    else if (L.t === 'ten') t = `${L.n}枚捨てた`;
    else if (L.t === 'pass') t = 'パス';
    else if (L.t === 'bomb') t = `${rankLabel(L.r)}を指定`;
    else if (Array.isArray(L.cards)) t = L.cards.map(cardLabel).join(' ');
    else return null;
    return L.done ? t + ' → 上がり' : t;
  },
  sound(a, b, m) { return m.t === 'next' ? 'shuffle' : m.t === 'bomb' ? 'call' : m.t === 'pass' ? 'pop' : m.t === 'play' && b.last?.effects?.length ? 'call' : 'card'; },
  // 技の名前（2026-11-06 の UI・演出・アニメーションの案。card-games.md の「演出」）: 革命・8切り・しばりなど、出した組に起きたこと（last.effects）を大きな字で（main.js の cutInFx）。
  // 帯の色は革命が紫・8切りが赤・ほかは青。革命（革命返し・階段革命も）では盤を一瞬白黒反転する
  cutin(a, b, m) {
    if (m.t !== 'play' || !b.last?.effects?.length) return null;
    const fx = b.last.effects;
    const rev = fx.some((x) => x.includes('革命'));
    return { text: fx.join('・') + '！', color: rev ? '#7d3cc8' : fx.includes('8切り') ? '#d0312d' : '#2f6fb3', flash: rev ? 'invert' : null };
  },
  // 次の対局のカード交換に使う順位（何回か勝負は合計点の順）
  carry(s, p) { return (s.match ? matchOrder(s) : s.ranking).indexOf(p); },
  // 何回か勝負: 回の結果は少し長めに見せる。場が流れたあとの CPU は、流れる札が席に着いて札が光るまで待つ
  // （いつもの 0.6秒だと、次の札が出て描き直され、滑っている途中で消えていた。8切りでは滑り始めもしなかった。2026-12-23）
  cpuDelay(s) { return s.phase === 'gap' ? 4000 : s.last?.swept && !s.field ? sweepWait(s.last, null) + SWEEP_MS + 180 : undefined; },

  resultText(res, me, pn) {
    if (res.pts) { // 何回か勝負: 合計点で
      const pt = (p) => `${res.pts[p]}点`;
      if (res.winners) return `${res.winners.map(pn).join('・')}が同じ点で優勝！（${pt(res.winners[0])}）${res.winners.includes(me) ? '🎉' : ''}`;
      if (me >= 0) {
        const i = res.place[me];
        return i === 1 ? `あなたの優勝！🎉（${pt(me)}）` : `あなたは${i}位（${pt(me)}）。優勝は${pn(res.winner)}（${pt(res.winner)}）`;
      }
      return `${pn(res.winner)}の優勝！（${pt(res.winner)}）`;
    }
    const t = titles(res.ranking.length);
    if (me >= 0) {
      const i = res.ranking.indexOf(me);
      return `あなたは${t[i]}（${i + 1}位）${i === 0 ? '🎉' : ''}`;
    }
    return `${pn(res.winner)}が大富豪！`;
  },
  phaseText(s, me, pn) {
    if (s.phase === 'gap') {
      const w = s.ranking[0];
      return `${s.match.no}回目は${pn(w)}が大富豪（+${s.match.gain[w]}点）。「次の回へ」で配ります`;
    }
    if (s.phase !== 'exchange') return '';
    const g = s.gives[0];
    return g.from === me ? 'カード交換: 渡す札を選んでください' : `カード交換中: ${pn(g.from)}が渡す札を選んでいます…`;
  },

  apply(s0, m) {
    if (!m || !Number.isInteger(m.p) || !this.canAct(s0, m.p)) return null;
    if (s0.phase === 'gap') return m.t === 'next' ? this.nextHand(s0) : null; // 何回か勝負: 回の間は「次の回へ」だけ
    const s = clone(s0);
    const p = m.p;
    s.step += 1;

    if (s.phase === 'exchange') {
      const g = s.gives[0];
      if (m.t !== 'give' || !validCards(m.cards, s.hands[p]) || m.cards.length !== g.k) return null;
      s.hands[p] = removeCards(s.hands[p], m.cards);
      s.hands[g.to] = sortHand([...s.hands[g.to], ...m.cards]);
      s.swaps.push({ from: p, to: g.to, cards: m.cards.slice() });
      s.gives.shift();
      if (!s.gives.length) s.phase = 'play';
      s.last = { p, t: 'give', to: g.to, n: g.k };
      return s;
    }

    if (s.pend) {
      // 7渡し・10捨て: 出した人が札を選ぶまで次へ進まない
      const pd = s.pend[0];
      if (pd.t === 'bomb') {
        // 12ボンバー: 数字を選ぶ（いつも最後）
        if (m.t !== 'bomb' || !Number.isInteger(m.r) || m.r < 1 || m.r > 13) return null;
        s.last = { p, t: 'bomb', r: m.r };
        bomb(s, p, m.r, s.last);
        s.pend = s.pend.slice(1);
        if (finishIfOver(s)) { s.pend = null; s.after = null; return s; } // 空の [] を残すと描画の s.pend[0].t で止まる
      } else {
        const k = Math.min(pd.k, s.hands[p].length);
        if (m.t !== pd.t || !validCards(m.cards, s.hands[p]) || m.cards.length !== k) return null;
        s.hands[p] = removeCards(s.hands[p], m.cards);
        const last = { p, t: pd.t, n: k };
        if (pd.t === 'seven') {
          last.to = nextActive(s, p);
          s.hands[last.to] = sortHand([...s.hands[last.to], ...m.cards]);
        }
        s.last = last;
        s.pend = s.pend.slice(1);
        if (!s.hands[p].length) {
          s.pend = [];
          goOut(s, p, last);
          if (finishIfOver(s)) { s.pend = null; s.after = null; return s; } // 空の [] を残すと描画の s.pend[0].t で止まる
        }
      }
      if (s.pend.length) return s;
      const flow = s.after;
      s.pend = null;
      s.after = null;
      afterPlay(s, p, flow);
      return s;
    }

    if (m.t === 'pass') {
      if (!s.field) return null; // 場が空のときは何か出す
      s.passed[p] = true;
      s.last = { p, t: 'pass' };
      advance(s, p);
      return s;
    }

    if (m.t !== 'play' || !validCards(m.cards, s.hands[p])) return null;
    const meld = pickMeld(m.cards, s);
    if (!meld) return null;
    const f = s.field;
    const effects = [];
    const last = { p, t: 'play', cards: meld.cards, effects };
    s.last = last;
    const foul = s.rules.foul && s.hands[p].length === meld.n
      && (meld.jokers > 0 || contains(meld, s.rev ? 3 : 15) || (s.rules.eight && contains(meld, 8)));

    s.hands[p] = removeCards(s.hands[p], meld.cards);
    if (s.rules.shibari && f && !f.solo && !s.lock && (meld.kind === 'seq' || (!meld.jokers && !f.jokers))
      && lockKey(meld).join() === lockKey(f).join()) {
      s.lock = lockKey(meld);
      effects.push('しばり ' + s.lock.map((x) => SUIT_MARK[x]).join(''));
    }
    if (s.rules.numLock && f && !s.nlock && meld.kind === 'set' && f.kind === 'set' && !meld.solo && !f.solo
      && meld.lo === f.lo + (reversed(s) ? -1 : 1)) {
      s.nlock = true;
      effects.push('数しばり');
    }
    s.field = meld;
    s.by = p;
    if (s.rules.revolution && meld.n >= 4 && (meld.kind === 'set' || (s.rules.stairRev && meld.kind === 'seq'))) {
      s.rev = !s.rev;
      effects.push((meld.kind === 'seq' ? '階段' : '') + (s.rev ? '革命' : '革命返し'));
    }
    if (s.rules.elevenBack && contains(meld, 11)) { s.back = !s.back; effects.push('11バック'); }
    if (s.rules.nine && contains(meld, 9)) { s.dir = -(s.dir ?? 1); effects.push('9リバース'); }
    let flow = false;
    if (s.rules.eight && contains(meld, 8)) { flow = true; effects.push('8切り'); }
    if (f?.solo && meld.cards[0] === 's3') { flow = true; effects.push('スペ3返し'); }

    if (!s.hands[p].length) {
      if (foul) { s.fouls.push(p); last.foul = true; } else goOut(s, p, last);
      if (finishIfOver(s)) return s;
    }
    if (!flow && s.rules.five && contains(meld, 5)) {
      const k = meld.kind === 'set' ? meld.n : 1;
      let done = 0;
      for (let j = 1; j < s.n && done < k; j++) {
        const q = seatAt(s, p, j);
        if (!isActive(s, q) || s.passed[q]) continue;
        s.passed[q] = true;
        done++;
      }
      if (done) effects.push(`5飛び（${done}人）`);
    }
    // 7渡し・10捨て: 上がっていなければ、札を選ぶまで出した人の番のまま
    const pend = [];
    const count = meld.kind === 'set' ? meld.n : 1;
    if (s.rules.seven && contains(meld, 7)) pend.push({ t: 'seven', k: count });
    if (s.rules.ten && contains(meld, 10)) pend.push({ t: 'ten', k: count });
    if (s.rules.bomber && contains(meld, 12)) pend.push({ t: 'bomb' });
    if (pend.length && s.hands[p].length) {
      for (const x of pend) effects.push(x.t === 'seven' ? '7渡し' : x.t === 'ten' ? '10捨て' : '12ボンバー');
      s.pend = pend;
      s.after = flow;
      return s;
    }
    afterPlay(s, p, flow);
    return s;
  },

  // CPU: 場が空なら弱い札から（なるべく枚数の多い組で）。場があれば勝てる中で一番弱い組。
  // 2・ジョーカーなど強い札は手札が多いうちは温存しがち。強くなりすぎないよう、ときどき適当に選ぶ。
  cpu(s, p) {
    if (s.phase === 'gap') return { t: 'next' }; // 何回か勝負: 回の間
    const hand = s.hands[p];
    if (s.phase === 'exchange') return { t: 'give', cards: hand.slice(0, s.gives[0].k) };
    if (s.pend?.[0].t === 'bomb') {
      // 12ボンバー: 一番多く持っている数字（同じなら弱い方）。2割は持っている数字から適当に
      const cnt = new Map();
      for (const c of hand) if (c !== JOKER) cnt.set(rankOf(c), (cnt.get(rankOf(c)) ?? 0) + 1);
      const ranks = [...cnt.keys()];
      if (!ranks.length) return { t: 'bomb', r: 1 + Math.floor(Math.random() * 13) }; // ジョーカーだけ
      if (Math.random() < 0.2) return { t: 'bomb', r: ranks[Math.floor(Math.random() * ranks.length)] };
      const weak = (r) => (s.rev ? -1 : 1) * power('s' + r);
      return { t: 'bomb', r: ranks.reduce((a, b) => (cnt.get(b) > cnt.get(a) || (cnt.get(b) === cnt.get(a) && weak(b) < weak(a)) ? b : a)) };
    }
    if (s.pend) {
      // 弱い札から（革命中は強さが逆。ジョーカーは最後まで残す）
      const k = Math.min(s.pend[0].k, hand.length);
      const plain = hand.filter((c) => c !== JOKER);
      const order = [...(reversed(s) ? plain.slice().reverse() : plain), ...hand.filter((c) => c === JOKER)];
      return { t: s.pend[0].t, cards: order.slice(0, k) };
    }
    const plays = legalPlays(s, p);
    if (!plays.length) return { t: 'pass' };
    const rev = reversed(s);
    const strength = (m) => (m.solo ? 99 : rev ? 18 - m.hi : m.lo);
    const precious = (m) => m.jokers > 0 || strength(m) >= 14;
    const pick = (m) => ({ t: 'play', cards: m.cards });
    const cheap = plays.filter((m) => !precious(m));
    if (Math.random() < 0.25) {
      const pool = cheap.length ? cheap : plays;
      return pick(pool[Math.floor(Math.random() * pool.length)]);
    }
    if (!s.field) {
      const pool = cheap.length ? cheap : plays;
      return pick(pool.reduce((a, b) => (strength(b) * 10 - b.n * 6 < strength(a) * 10 - a.n * 6 ? b : a)));
    }
    if (!cheap.length && hand.length > 4 && Math.random() < 0.6) return { t: 'pass' };
    const pool = cheap.length ? cheap : plays;
    return pick(pool.reduce((a, b) => (strength(b) < strength(a) ? b : a)));
  },

  // 観戦の人の「みんなの手札を開く」（2026-11-19 の UI・UX の10回目。room.md）: 全員の手札を開いた欄（cards.js の peekBox）。main.js が観戦の人の画面の盤の下に足す
  peekHands(s, o) { return peekBox(s.hands.map((h, p) => ({ name: o.names[p], cards: h.map((c) => cardEl(c)), note: s.fouls.includes(p) ? '最下位' : h.length ? '' : '上がり' }))); },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const prevTitles = s.prevRank ? titles(s.n) : null;
    const endTitles = titles(s.n);
    const key = `${s.seed}:${s.step}:${me}`; // 種を入れないと、始め直した対局の同じ手番に、前に選んだ札が残る
    if (sel.key !== key) sel = { key, cards: [] };
    const draw = () => this.render(root, s, { ...o, fresh: false }); // 選んだだけの描き直しで、前の手の動きをくり返さない
    drawNow = draw;

    root.innerHTML = '';
    root.className = 'board df';
    const M = s.match; // 何回か勝負（詳細設定）
    if (s.phase === 'gap' && me !== null && (o.canMove || o.behind)) { // 回の間の「次の回へ」は、盤のいちばん上（cards.js の gapRow）
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn primary';
      b.textContent = M.no + 1 === M.of ? '最後の回へ' : '次の回へ';
      b.onclick = () => o.onMove({ t: 'next' });
      root.append(gapRow(o.canMove ? b : ''));
    }
    if (M) {
      const head = document.createElement('p');
      head.className = 'cc-match';
      head.textContent = `${M.of}回勝負の${M.no}回目`;
      root.append(head);
    }

    // 勝ちの色は、決着したら優勝した人（何回か勝負は合計点。同点優勝なら全員）、回の間はその回の1位
    const fin = this.result(s);
    const tops = fin ? fin.winners ?? [fin.winner] : s.ranking ? [s.ranking[0]] : [];

    // ほかの人
    const opps = document.createElement('div');
    opps.className = 'cc-opps';
    for (let k = me === null ? 0 : 1; k < s.n; k++) {
      const p = ((me ?? 0) + k) % s.n;
      const chip = document.createElement('div');
      chip.className = 'cc-opp' + (s.phase !== 'gap' && this.canAct(s, p) ? ' turn' : '') + (tops.includes(p) ? ' won' : '');
      const name = document.createElement('div');
      name.className = 'cc-opp-name';
      name.textContent = o.names[p];
      const count = document.createElement('div');
      count.className = 'cc-opp-count';
      count.innerHTML = `<span class="ccard mini back" data-fly-src="opp:${p}"></span>×${s.hands[p].length}`; // 出した札が飛んでくる所（2026-11-06）
      chip.append(name, count);
      if (M) {
        const pt = document.createElement('div');
        pt.className = 'cc-opp-pts';
        pt.textContent = `合計 ${M.pts[p]}点`;
        chip.append(pt);
      }
      const tags = [];
      if (s.ranking) tags.push(['rank', `${s.ranking.indexOf(p) + 1}位 ${endTitles[s.ranking.indexOf(p)]}`]);
      else if (s.out.includes(p)) tags.push(['rank', `${s.out.indexOf(p) + 1}位で上がり`]);
      else if (s.fouls.includes(p)) tags.push(['away', '最下位']);
      else if (s.passed[p]) tags.push(['away', 'パス']);
      if (prevTitles && !s.ranking) tags.push(['prev', '前回 ' + prevTitles[s.prevRank[p]]]);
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

    // 場
    const field = document.createElement('div');
    field.className = 'df-field' + (s.rev ? ' rev' : ''); // 革命のあいだは卓の色が変わったまま（2026-11-25 の UI・UX の12回目。11バックは色を変えない。札の「11バック中」だけ）
    const badges = [];
    if (s.rev) badges.push('革命中');
    if (s.back) badges.push('11バック中');
    if (s.dir === -1) badges.push('逆回り');
    if (s.lock) badges.push('しばり ' + s.lock.map((x) => SUIT_MARK[x]).join(''));
    if (s.nlock) {
      const next = s.field.lo + (reversed(s) ? -1 : 1);
      badges.push('数しばり（次は ' + (next >= 3 && next <= 15 ? powerLabel(next) : 'なし') + '）');
    }
    if (badges.length) {
      const b = document.createElement('div');
      b.className = 'df-badges';
      for (const t of badges) {
        const e = document.createElement('span');
        e.textContent = t;
        b.append(e);
      }
      field.append(b);
    }
    const cards = document.createElement('div');
    cards.className = 'df-cards' + (o.fresh && s.last?.t === 'play' ? ' pop' : '');
    // 札がすっと動く（2026-11-06。main.js の flyPlay）: 自分が出した札は手札から（同じ鍵）、ほかの人の札はその人の席から裏返りながら
    cards.dataset.flySrc = 'field'; // 配る札が飛んでくる所
    const by = s.last?.t === 'play' ? s.last.p : null;
    if (s.field) {
      s.field.cards.forEach((c, j) => {
        const e = cardEl(c);
        e.dataset.fly = `c:${c}#${s.field.cards.slice(0, j).filter((x) => x === c).length}`;
        if (by !== null && by !== me) Object.assign(e.dataset, { flyFrom: `opp:${by}`, flyTurn: '' });
        cards.append(e);
      });
    }
    else cards.innerHTML = `<span class="df-empty">${s.phase === 'play' ? '場は空です（好きな組を出せます）' : ''}</span>`;
    field.append(cards);
    root.append(field);
    sweepField(root, cards, opps, s, o, me);

    const log = document.createElement('p');
    log.className = 'cc-log';
    log.textContent = logText(s, nameP);
    root.append(log);
    if (s.pend?.[0].t === 'bomb' && (s.turn !== me || o.watching)) {
      const w = document.createElement('p');
      w.className = 'df-bomb-wait';
      w.textContent = `💣 ${nameP(s.turn)}が 12ボンバーの数字を選んでいます…`;
      root.append(w);
    }

    if (s.ranking) {
      const list = document.createElement('ol');
      list.className = 'df-ranking';
      s.ranking.forEach((p, i) => {
        const li = document.createElement('li');
        li.textContent = `${endTitles[i]}: ${nameP(p)}${s.fouls.includes(p) ? '（反則・都落ち）' : ''}${M ? `　+${M.gain[p]}点` : ''}`;
        list.append(li);
      });
      if (!M) root.append(list);
      else {
        // 何回か勝負: その回の順位と点・合計点
        const box = document.createElement('div');
        box.className = 'cc-gap df-gap';
        const title = document.createElement('p');
        title.className = 'cc-gap-title';
        title.textContent = `${M.no}回目${M.final ? '（最後）' : ''}の結果`;
        const sub = document.createElement('p');
        sub.className = 'df-gap-sub';
        sub.textContent = '合計点';
        const total = document.createElement('ol');
        total.className = 'df-ranking df-total';
        for (const p of matchOrder(s)) {
          const li = document.createElement('li');
          li.textContent = `${placeOf(M.pts, p)}位　${nameP(p)}　${M.pts[p]}点`;
          total.append(li);
        }
        box.append(title, list, sub, total);
        root.append(box);
      }
    }

    if (me !== null && s.phase !== 'gap') {
      const myTurn = o.canMove;
      const giving = myTurn && s.phase === 'exchange';
      const bombing = myTurn && s.pend?.[0].t === 'bomb'; // 12ボンバー
      const pd = myTurn && s.pend && !bombing ? { ...s.pend[0], k: Math.min(s.pend[0].k, s.hands[me].length) } : null; // 7渡し・10捨て
      const legal = myTurn && s.phase === 'play' && !pd && !bombing ? legalPlays(s, me) : [];
      const usable = new Set(legal.flatMap((m) => m.cards));
      const head = document.createElement('div');
      head.className = 'cc-hand-head';
      const myTitle = prevTitles && !s.ranking ? `・前回 ${prevTitles[s.prevRank[me]]}` : '';
      head.textContent = `${nameP(me)}の手札（${s.hands[me].length}枚${myTitle}${M ? `・合計 ${M.pts[me]}点` : ''}）`;
      const got = s.swaps.filter((x) => x.to === me);
      if (s.phase !== 'done' && got.length) {
        const g = document.createElement('small');
        g.textContent = '交換でもらった札: ' + got.flatMap((x) => x.cards).map(cardLabel).join(' ');
        head.append(g);
      }
      if (myTurn) {
        const hint = document.createElement('small');
        hint.textContent = giving
          ? `${nameP(s.gives[0].to)}に渡す札を${s.gives[0].k}枚選んで「渡す」`
          : bombing ? '12ボンバー: 数字を1つ選ぶと、全員がその数字の札を全部捨てます（あなたも）'
          : pd ? (pd.t === 'seven' ? `7渡し: ${nameP(nextActive(s, me))}に渡す札を${pd.k}枚選んで「渡す」` : `10捨て: 捨てる札を${pd.k}枚選んで「捨てる」`)
          : legal.length ? '出す札を選んで「出す」。光っている札が使えます' : '出せる札がありません。自動でパスします';
        head.append(hint);
      }
      // 手札を指でずらして並べ替える（2026-11-16。cards.js の dragSort）: 自分の画面だけ。並べ方のボタンを押すと、その並べ方に戻る
      const ownKey = `df:${s.seed}:${M?.no ?? 1}:${me}`;
      const ord = document.createElement('button');
      ord.type = 'button';
      ord.className = 'btn secondary small df-order'; // 枠のあるボタンにする（2026-11-17 見た目の点検。枠の無いボタンは中の余白だけ左がずれて見えた）
      ord.textContent = suitOrder ? '並べ方: マーク順 → 強さ順にする' : '並べ方: 強さ順 → マーク順にする';
      tapUp(ord, () => { // 押している間にほかの人が出すと作り直される
        suitOrder = !suitOrder;
        setOwnOrder(ownKey, null); // 指で並べ替えた順は捨てて、選んだ並べ方にする
        try { localStorage.setItem(ORDER_KEY, suitOrder ? 'suit' : 'power'); } catch { /* 覚えられなくても切り替えはできる */ }
        drawNow();
      });
      head.append(ord);
      if (suitOrder) {
        const k = document.createElement('small');
        k.textContent = s.rules.stairs && stairCards(s.hands[me]).size ? '青緑の点線の札は、階段（同じマークの3枚以上の連番）にできます' : '';
        if (k.textContent) head.append(k);
      }
      root.append(head);

      const hand = document.createElement('div');
      hand.className = 'df-hand';
      const kai = suitOrder && s.rules.stairs ? stairCards(s.hands[me]) : null; // 階段なしの設定では印を付けない（2026-11-12 の Codex の点検）
      const seen = {};
      // 札がすっと動く（2026-11-06）: 新しく来た札は、渡してきた人の席から（交換など）か場のあたりから裏返りながら（対局の始めは配る）
      const comeFrom = s.last?.to === me && s.last.p !== me ? `opp:${s.last.p}` : 'field';
      const shownHand = ownOrder(ownKey, suitOrder ? [...s.hands[me]].sort(bySuit) : s.hands[me]);
      for (const c of shownHand) {
        const can = giving || !!pd || usable.has(c);
        const pickable = myTurn && !bombing;
        const e = cardEl(c, pickable ? 'button' : 'div');
        seen[c] = (seen[c] ?? -1) + 1;
        Object.assign(e.dataset, { fly: `c:${c}#${seen[c]}`, flyFrom: comeFrom, flyTurn: '', flyDeal: '' });
        if (can) e.classList.add('usable');
        if (kai?.has(c)) e.classList.add('df-kai');
        if (sel.cards.includes(c)) e.classList.add('selected');
        if (pickable) {
          e.onclick = () => {
            sel.cards = sel.cards.includes(c) ? sel.cards.filter((x) => x !== c) : [...sel.cards, c];
            draw();
          };
        }
        hand.append(e);
      }
      fanHand(hand, myTurn || giving || !!pd); // 手札を扇形に持つ（2026-11-10）
      if (!o.watching) dragSort(hand, (order) => { setOwnOrder(ownKey, order.map((i) => shownHand[i])); draw(); });
      root.append(hand);

      if (myTurn) {
        const actions = document.createElement('div');
        actions.className = 'cc-actions';
        const btn = (text, variant, enabled, fn) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn ' + variant;
          b.textContent = text;
          b.disabled = !enabled;
          b.onclick = fn;
          actions.append(b);
        };
        if (bombing) {
          // 数字のボタン（弱い順。自分が持っている枚数も出す）
          actions.classList.add('df-bomb');
          for (const r of [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 1, 2]) {
            const k = s.hands[me].filter((c) => rankOf(c) === r).length;
            btn(rankLabel(r), k ? 'primary' : 'secondary', true, () => o.onMove({ t: 'bomb', r }));
            const b = actions.lastChild;
            b.title = k ? `あなたは${k}枚` : 'あなたは持っていない';
            if (k) {
              const n = document.createElement('small');
              n.textContent = `×${k}`;
              b.append(n);
            }
          }
        } else if (giving) {
          btn('渡す', 'primary', sel.cards.length === s.gives[0].k, () => o.onMove({ t: 'give', cards: sel.cards }));
        } else if (pd) {
          btn(pd.t === 'seven' ? '渡す' : '捨てる', 'primary', sel.cards.length === pd.k, () => o.onMove({ t: pd.t, cards: sel.cards }));
        } else {
          const ok = sel.cards.length > 0 && !!pickMeld(sel.cards, s);
          btn('出す', 'primary', ok, () => o.onMove({ t: 'play', cards: sel.cards }));
          if (s.field) btn('パス', 'secondary', true, () => o.onMove({ t: 'pass' }));
        }
        if (sel.cards.length) btn('選び直す', 'ghost', true, () => { sel.cards = []; draw(); });
        root.append(actions);
        // 出せる札が無ければ自動でパス（2026-10-26 本人の依頼）。何が起きたか分かるよう少し待ち、同じ局面では1回だけ送る
        if (!giving && !pd && !bombing && s.phase === 'play' && s.field && !legal.length) {
          const key = `${s.step}:${me}:${s.hands[me].join()}`;
          if (autoPassKey !== key) {
            autoPassKey = key;
            setTimeout(() => { if (autoPassKey === key) o.onMove({ t: 'pass' }); }, AUTO_PASS_MS);
          }
        }
      }
    }

    const rules = document.createElement('p');
    rules.className = 'df-rules';
    rules.textContent = 'ルール: ' + (RULE_LIST.filter((r) => !r.choices && s.rules[r.key]).map((r) => r.label).join('・') || 'なし'); // 何回か勝負は上に出す
    root.append(rules);
  },
};

