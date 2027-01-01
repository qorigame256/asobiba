// ダウト。3〜8人。トランプ52枚（ジョーカーなし）を全部配る。
// 出す数字は A → 2 → … → K → A と順番に決まっている。自分の番に、その数字だと言って手札を1〜4枚、裏向きで出す（うそでもよい）。
// 出したら決まった秒数（詳細設定）の間、ほかの人は誰でも「ダウト！」を押せる（2026-10-05 本人の決定）。
//   いちばん速く押した人（各自の画面に出てから押すまでの時間で比べる。届いた順ではない）の「ダウト」になり、出した札を表にする。
//   1枚でもうそなら出した人が、全部本当なら「ダウト」と言った人が、場の札を全部引き取る。
// 手札がなくなった人の勝ち（最後の札がダウトでうそと分かれば引き取るので、まだ続く）。
// 決まりごと（Claude の判断）: 全員が「ダウト」か「通す」を押したら秒数を待たずに締め切る。誰かがダウトを押したら、ほかの人の分を待つため1秒後に締め切る。
//   同じ速さなら、出した人の次の席から近い人。決着しないまま手が 400回を超えたら、手札がいちばん少ない人の勝ち。
// 詳細設定「前後どれでもよい」（free。2026-10-06 本人の決定）: 出す数字を、前の人が言った数字と同じ・1つ上・1つ下の3つから選べる（K の上は A、A の下は K）。
//   最初の1回は A だけ。ダウトで札を引き取ったあとも、直前に言った数字から続ける（局面の last）。手の n が言った数字で、選べない数字なら反則。
// 詳細設定「相乗り」（join。2026-12-08 の56回目の案。本人が選んだ。最初は なし）: 受付の間に「ダウト！」を押した人は全員ダウトに加わる。
//   うそなら出した人が場の札を全部引き取り、押した人はそれぞれ手札を1枚捨てる。本当なら押した人みんなで場の札を分けて引き取る。
//   （案を出したときは「当たっても押した人の得が無い」形で、本人に聞かれて穴に気づき、1枚捨てるのを足した形を本人が選んだ）
// Claude の判断:
//   - ありのときだけ局面に join: true と trash（捨てた札。どこからも見えない）を持つ（なしなら今までと同じ局面）。
//   - 最初のダウトから締め切りまでは2秒（なしは1秒）。ほかの人が「ダウト！」の印を見て乗るかを決める間。全員が決めたらすぐ締め切るのは同じ。
//   - 1人だけが押しても、うそなら1枚捨てる（相乗りのときの当てた得）。本当なら、その1人が全部引き取る（今までと同じ）。
//   - 分けるのは、押すのが速かった人から1枚ずつ順に配る（割り切れない分は速かった人に多く行く）。だれが速かったかは今までどおり ms で比べる。
//   - 捨てる札は当てた人がそれぞれ選ぶ（phase 'toss'。全員が同時に選ぶ）。TOSS_MS 選ばなかった人の分は、ホストの締め切り（tossEnd）で
//     出番がいちばん遠い数字の札を捨てたことにする（CPU も同じ札を選ぶ。farCard）。捨てた札は表にしない（どの数字が何枚残っているかの読みに使えないように）。
//   - 捨てて手札がなくなった人は上がり。2人以上なら押すのが速かった人。上がりと手数の上限は、捨て終えてから見る。
//   - CPU は、ほかの人がもう押していれば乗りやすくする（押す見込みを 0.2 足す）。当たっても得があるので、ひとりでも少し押しやすくする（0.04 足す）。
// 手: { p, t: 'play', cards: [札…], n: 言った数字（free のときだけ）, w: 何回目の出し札か } / { p, t: 'doubt', w: 何回目の出し札か, ms } / { p, t: 'pass', w } / { p: -1, t: 'close', w }（ホストの締め切り）
//   play の w は 2026-12-08 の Codex の点検で足した（w の無い前の手もそのまま通す）。相乗りでは、ゲストが捨て終えてそのまま出した手が、ホストの締め切り（tossEnd）と
//   食い違った一覧の後ろに乗る。その一覧があとから遅れて（送り直しで）届くと、ホストの rebase が古い play を今の局面に当て直し、引き取って手札に戻った同じ札が
//   本人の操作なしに出ていた（札で表す手は、札が手札に戻ると2回目も通ってしまう）。
//   相乗り: { p, t: 'toss', w, c: 捨てる札 } / { p: -1, t: 'tossEnd', w }（ホストの締め切り。選ばなかった人の分を捨てる）
// 全員が同時に動く（realtime）。同じ手が2回来ても、札はもう手札に無い・同じ回には1回しか押せないので2回目は弾かれる。
// 答え合わせ（2026-11-19 の UI・UX の10回目。card-games.md）: 締め切りのたびに、出した札を局面の log に残す（{ p, cards, num, by: ダウトした人か null, lie }）。
//   決着したら結果の画面に、伏せて出された札を最初から全部開いて並べる。うそには朱の印（通ったうそは塗り、ダウトでばれたうそは枠だけ）、ダウトされた本当の札には緑の枠。
//   1行ずつ順に開く（全部で2.5秒ほどに収める。手が届いた端末だけで、読み込み直したときは開いたまま出す）。log の無い前の版の局面では出さない（Claude の判断）。

import { mulberry32, shuffle, esc, tapUp } from './util.js';
import { makeDeck, rankOf, rankLabel, cardEl, backEl, cardLabel, fanHand, dragSort, ownOrder, setOwnOrder, turnUp, peekBox } from './cards.js';
import { since, timeBar } from './party.js';

const MAX_PLAYS = 400;
const WINDOWS = { 3: 3000, 4: 4000, 6: 6000 };
const TOSS_MS = 10000; // 相乗り: 当てた人が捨てる札を選ぶ時間
const JOIN_WAIT_MS = 2000; // 相乗り: 最初のダウトから締め切りまで（乗る人を待つ。帯も同じ長さ）

const clone = (s) => ({
  ...s, hands: s.hands.map((h) => h.slice()), pile: s.pile.slice(), calls: { ...s.calls }, passed: s.passed.slice(),
  ...(s.join ? { trash: s.trash.slice(), tossers: s.tossers.slice() } : {}),
});
const numOf = (s) => (s.plays % 13) + 1; // 次に出す数字（前後どれでもよい、がなしのとき）
// いま言える数字の一覧。なしなら1つ、ありなら「1つ下・同じ・1つ上」の3つ（最初の1回は A だけ）
const choicesOf = (s) => {
  if (!s.free) return [numOf(s)];
  if (!s.last) return [1];
  return [((s.last + 11) % 13) + 1, s.last, (s.last % 13) + 1];
};
const winKey = (s) => `dt:${s.seed}:${s.plays}`;
// 相乗り: 捨てる札を選ばなかった人の分と CPU が捨てる札。次に言える数字から出番がいちばん遠い数字の札（同じなら手札の前の方。どの端末でも同じ札）
function farCard(s, p) {
  const opts = choicesOf(s);
  const away = (c) => Math.min(...opts.map((r) => {
    const d = (rankOf(c) - r + 13) % 13;
    return s.free ? Math.min(d, 13 - d) : d;
  }));
  return s.hands[p].reduce((a, c) => (away(c) > away(a) ? c : a));
}

// 相乗りの札の動き（2026-12-08 の UI・UX の27回目。本人の答え「1.2.全員まとめて動く」。card-games.md）
// Claude の判断:
//   - 本当で2人以上が分けて引き取ったとき: 押した人の名前の札に、押すのが速かった順の ①②③（「＋◯枚」と同じく次のダウトの結果まで）。
//     締め切りの局面が届いたら、場の札が引き取る人の席へ全員同時に飛ぶ（1人あたり3枚までの重なり）。「＋◯枚」は着いてから出る。
//     自分の分は、手札へまん中から入る今の動き（main.js の flyPlay）のままで、ここでは飛ばさない。
//   - うそで捨てたとき: 全員が捨て終えた局面が届いたら、捨てた人の席から伏せた札が全員同時に場の隅の「捨て札」へ飛ぶ。
//     捨て札（相乗りがありで1枚でも捨てたとき・捨てる場面の間）は伏せた重なりと枚数だけで、数字は見せない（先頭の「捨てた札は表にしない」）。
//   - どちらも、前に描いた局面からの移り変わり（受付 → 締め切り、捨てる場面 → 次）を見て始め、描き直されても始めた時刻からの続きで動く（ひたいカードの forceFly と同じ形）。
//     読み込み直したとき・画面に付いていない入れ物に描くときは動かさない。動きを減らす設定では出さない。
const JOIN_MS = 650;
let joinFx = null; // { kind: 'deal' | 'toss', key, t0, who: [{ p, n }] }
let joinEls = []; // 飛んでいる写し（描き直すたびに消して作り直す）
let lastSeen = null; // 前に描いた局面 { seed, plays, phase }
const reachOn = new Set(); // 「あと1枚」の印が付いている人（種:席。付いたばかりの札だけ揺らすため）
const joinKey = (s) => `${s.seed}:${s.plays}`;
const joinLeft = (s) => (joinFx && joinFx.key === joinKey(s) ? JOIN_MS - (Date.now() - joinFx.t0) : 0); // 動き終わるまでの残り（ms）
function noteJoin(s, o, me) {
  const prev = lastSeen;
  lastSeen = { seed: s.seed, plays: s.plays, phase: s.phase };
  const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const r = s.reveal;
  if (!o.fresh || quiet || !s.join || !prev || prev.seed !== s.seed || !r) return;
  if (r.takes && r.joined.length > 1 && prev.phase === 'doubt' && prev.plays === s.plays - 1) {
    const who = r.joined.filter((q) => q !== me && r.takes[q]).map((q) => ({ p: q, n: r.takes[q] }));
    if (who.length) joinFx = { kind: 'deal', key: joinKey(s), t0: Date.now(), who };
  } else if (r.tossed?.length && prev.phase === 'toss' && s.phase !== 'toss' && prev.plays === s.plays) {
    joinFx = { kind: 'toss', key: joinKey(s), t0: Date.now(), who: r.tossed.map((q) => ({ p: q, n: 1 })) };
  }
}
function joinFly(root) {
  for (const e of joinEls) e.remove();
  joinEls = [];
  const fx = joinFx;
  const ago = fx ? Date.now() - fx.t0 : Infinity;
  if (ago >= JOIN_MS) return;
  const spot = root.querySelector(fx.kind === 'toss' ? '.db-trash' : '.db-field');
  const S = spot?.getBoundingClientRect();
  if (!S?.width) return;
  const W = 30;
  const H = 42;
  for (const { p, n } of fx.who) {
    const R = root.querySelector(`.cc-opp[data-seat="${p}"]`)?.getBoundingClientRect();
    if (!R?.width) continue;
    const [a, b] = fx.kind === 'deal' ? [S, R] : [R, S];
    const x0 = a.left + a.width / 2 - W / 2;
    const y0 = a.top + a.height / 2 - H / 2;
    const dx = b.left + b.width / 2 - W / 2 - x0;
    const dy = b.top + b.height / 2 - H / 2 - y0;
    for (let k = 0; k < Math.min(n, 3); k++) {
      const c = backEl();
      c.classList.add('db-flyc');
      Object.assign(c.style, { left: `${x0 + k * 3}px`, top: `${y0 - k * 3}px`, width: `${W}px` });
      document.body.append(c);
      joinEls.push(c);
      const end = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      const an = c.animate([
        { transform: 'none', opacity: 1 },
        { transform: `${end} scale(.85)`, opacity: 1, offset: 0.85 },
        { transform: `${end} scale(.7)`, opacity: fx.kind === 'deal' ? 0 : 1 },
      ], { duration: JOIN_MS, delay: -ago, fill: 'both', easing: 'cubic-bezier(.3, .7, .3, 1)' });
      an.onfinish = () => c.remove();
    }
  }
}

export default {
  id: 'doubt',
  name: 'ダウト',
  icon: '🤥',
  desc: '決まった数字だと言って札を伏せて出す。うそだと思ったら「ダウト！」。手札を先になくした人の勝ち',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 3,
  maxPlayers: 8,
  settings: [
    { key: 'window', label: 'ダウトの受付', desc: '札が出てから「ダウト！」を押せる秒数', def: 4, choices: [[3, '3秒'], [4, '4秒'], [6, '6秒']] },
    { key: 'free', label: '前後どれでもよい', desc: '出す数字を、前の人が言った数字と同じ・1つ上・1つ下から選べる（K の上は A。最初は A だけ）', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    { key: 'join', label: '相乗り', desc: '受付の間に「ダウト！」を押した人はみんなダウトに加わる。うそなら押した人が1枚ずつ札を捨て、本当なら押した人みんなで場の札を分けて引き取る', def: false, choices: [[false, 'なし'], [true, 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const deck = shuffle(makeDeck(), mulberry32(seed));
    const hands = Array.from({ length: n }, () => []);
    deck.forEach((c, k) => hands[k % n].push(c));
    return {
      n, seed, hands, pile: [], turn: 0, plays: 0, phase: 'play', played: null, calls: {}, passed: [],
      reveal: null, log: [], winner: null, limit: WINDOWS[rules.window] ?? 4000, step: 0, free: rules.free === true, last: 0,
      ...(rules.join === true ? { join: true, trash: [], tossers: [] } : {}), // 相乗り（なしなら今までと同じ局面）
    };
  },

  turn(s) { return s.phase === 'play' ? s.turn : null; },
  canAct(s, p) {
    if (s.phase === 'play') return p === s.turn;
    if (s.phase === 'doubt') return p >= 0 && p !== s.played.p && !(p in s.calls) && !s.passed.includes(p);
    if (s.phase === 'toss') return s.tossers.includes(p);
    return false;
  },
  phaseText(s, me) {
    if (s.phase === 'toss') return s.tossers.includes(me) ? '当たり！ 捨てる札を1枚えらぶ' : 'ダウトした人が<wbr>札を1枚ずつ捨てています';
    if (s.phase !== 'doubt') return '';
    if (me === s.played.p) return 'ダウトされるか…';
    if (me < 0) return 'ダウトを待っています…';
    return s.join && Object.keys(s.calls).length && !(me in s.calls) ? 'ダウトに相乗りする？' : 'うそだと思ったら「ダウト！」';
  },
  startSound: 'shuffle',
  // あなたの番までに起きたこと（2026-11-11。room.md「UI・UX の4回目」）: 順番の帯の札の下に出す短い言葉（出した札は言った数字で書く）
  // あと一歩の人に印（2026-11-13。room.md「UI・UX の6回目」）: 手札が残り1枚の人の札に出す言葉。同時に動くゲーム（realtime）には順番の帯（main.js の turnBand）が
  // 出ないので、ダウトは自分の名前の札（render の chip）に付ける（2026-12-22。前は印がどこにも出ていなかった）。出しっぱなしにするため、ダウトを待つ間も消さない
  reach(s) { return s.winner === null ? s.hands.map((h) => (h.length === 1 ? 'あと1枚' : null)) : null; },
  said(a, b, m) {
    if (m.t === 'play') return `「${rankLabel(b.played.num)}」を${b.played.cards.length}枚`;
    if (m.t === 'doubt') return 'ダウト！';
    if (m.t === 'pass') return 'パス';
    if (m.t === 'toss') return '1枚捨てた';
    return null;
  },
  sound(a, b, m) {
    if (m.t === 'doubt') return 'call';
    if (m.t === 'close' && b.reveal?.by !== null) return b.reveal.lie ? 'correct' : 'wrong';
    if (m.t === 'play' || m.t === 'toss') return 'card';
    return null;
  },

  result(s) {
    if (s.phase !== 'end') return null;
    return { winner: s.winner };
  },
  // 札を表にしたあとは、見せるために少し長く待つ
  cpuDelay(s) {
    if (s.phase === 'doubt') return 900 + Math.floor(Math.random() * 1600);
    if (s.phase === 'toss') return 1500 + Math.floor(Math.random() * 1000); // 表にした札と「うそ！」を見せてから捨てる
    return s.reveal && s.reveal.by !== null ? 3500 : 700; // 2026-10-26 本人の依頼で、引き取った枚数を長く見せるため 1.8秒から延ばした
  },

  // 締め切りの合図。全員が決めたらすぐ、誰かがダウトしたら1秒後（相乗りは乗るかを決める間の2秒後）、それ以外は受付の秒数のあと
  // 相乗りの捨てる札は、全員が選んだら apply がそのまま進めるので、ここは選ばなかった人の分だけ
  referee(s) {
    if (s.phase === 'toss') return { key: `${s.plays}:toss`, ms: TOSS_MS, move: { t: 'tossEnd', w: s.plays } };
    if (s.phase !== 'doubt') return null;
    const others = s.n - 1;
    const decided = Object.keys(s.calls).length + s.passed.length;
    const move = { t: 'close', w: s.plays };
    if (decided >= others) return { key: `${s.plays}:all`, ms: 300, move };
    if (Object.keys(s.calls).length) return { key: `${s.plays}:call`, ms: s.join ? JOIN_WAIT_MS : 1000, move };
    return { key: `${s.plays}:wait`, ms: s.limit, move };
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.t === 'close') {
      if (m.p !== -1 || s0.phase !== 'doubt' || m.w !== s0.plays) return null;
      return close(s0);
    }
    if (m.t === 'tossEnd') {
      if (m.p !== -1 || s0.phase !== 'toss' || m.w !== s0.plays) return null;
      let s = clone(s0);
      s.step += 1;
      for (const p of s0.tossers) s = toss(s, p, farCard(s, p));
      return s;
    }
    if (!this.canAct(s0, m.p)) return null;
    const s = clone(s0);
    s.step += 1;
    if (m.t === 'toss') {
      if (s.phase !== 'toss' || m.w !== s.plays || !s.hands[m.p].includes(m.c)) return null;
      return toss(s, m.p, m.c);
    }
    if (m.t === 'play') {
      if (s.phase !== 'play' || !Array.isArray(m.cards) || m.cards.length < 1 || m.cards.length > 4) return null;
      if (m.w !== undefined && m.w !== s.plays) return null; // 前の番の出す手（先頭の「手」）
      if (new Set(m.cards).size !== m.cards.length || !m.cards.every((c) => s.hands[m.p].includes(c))) return null;
      // 言った数字。なしのときは n を付けない今までの手でよい（付けるなら決まった数字だけ）
      const num = s.free ? m.n : m.n === undefined ? numOf(s) : m.n;
      if (!choicesOf(s).includes(num)) return null;
      s.hands[m.p] = s.hands[m.p].filter((c) => !m.cards.includes(c));
      s.pile.push(...m.cards);
      s.played = { p: m.p, cards: m.cards.slice(), num };
      s.last = num;
      s.phase = 'doubt';
      s.calls = {};
      s.passed = [];
      return s; // 前のダウトの結果（reveal）は、次の締め切りまで見せておく
    }
    if (m.t === 'doubt' || m.t === 'pass') {
      if (s.phase !== 'doubt' || m.w !== s.plays) return null;
      if (m.t === 'pass') { s.passed.push(m.p); return s; }
      if (typeof m.ms !== 'number' || !(m.ms >= 0)) return null;
      s.calls[m.p] = m.ms;
      return s;
    }
    return null;
  },

  cpu(s, p) {
    if (s.phase === 'toss') return { t: 'toss', w: s.plays, c: farCard(s, p) };
    if (s.phase === 'doubt') {
      const pl = s.played;
      const have = s.hands[p].filter((c) => rankOf(c) === pl.num).length;
      const left = s.hands[pl.p].length;
      let chance = 0.06 + 0.06 * (pl.cards.length - 1);
      if (have + pl.cards.length > 4) chance = 0.9; // 自分の手札と合わせて5枚以上になる＝うそ
      else if (left === 0) chance = 0.6; // これで上がられてしまう
      else if (have === 3) chance = 0.5;
      // 相乗り: 当てれば1枚捨てられるので少し押しやすく、ほかの人がもう押していれば乗りやすく（先頭のコメント）
      if (s.join && chance < 0.9) chance = Math.min(0.9, chance + 0.04 + (Object.keys(s.calls).length ? 0.2 : 0));
      if (Math.random() < chance) return { t: 'doubt', w: s.plays, ms: Math.round(since(winKey(s))) };
      return { t: 'pass', w: s.plays };
    }
    // 出す番: 本当の札があれば全部出し、ときどき1枚うそを混ぜる。無ければ、しばらく出番の来ない数字の札を1枚（ときどき2枚）
    // 前後どれでもよい、のときは、言える数字のうち手札に一番多い数字を選ぶ（2割は適当に選ぶ）
    const hand = s.hands[p];
    const opts = choicesOf(s);
    const count = (r) => hand.filter((c) => rankOf(c) === r).length;
    let num = opts[0];
    if (opts.length > 1) {
      if (Math.random() < 0.2) num = opts[Math.floor(Math.random() * opts.length)];
      else num = opts.reduce((a, b) => (count(b) > count(a) ? b : a));
    }
    const real = hand.filter((c) => rankOf(c) === num);
    // その数字の出番まであと何回（前後どれでもよい、のときは前にも後ろにも進めるので近い方）
    const wait = (c) => {
      const d = (rankOf(c) - num + 13) % 13;
      return s.free ? Math.min(d, 13 - d) : d;
    };
    const fake = hand.filter((c) => rankOf(c) !== num).sort((a, b) => wait(b) - wait(a));
    const said = { ...(s.free ? { n: num } : {}), w: s.plays };
    if (real.length) {
      const cards = real.slice(0, 4);
      if (cards.length < 4 && fake.length && Math.random() < 0.2) cards.push(fake[0]);
      return { t: 'play', cards, ...said };
    }
    const k = fake.length >= 2 && Math.random() < 0.25 ? 2 : 1;
    return { t: 'play', cards: fake.slice(0, k), ...said };
  },

  // 観戦の人の「みんなの手札を開く」（2026-11-19 の UI・UX の10回目。room.md）: 全員の手札を開いた欄（cards.js の peekBox）。main.js が観戦の人の画面の盤の下に足す
  peekHands(s, o) { return peekBox(s.hands.map((h, p) => ({ name: o.names[p], cards: h.slice().sort((a, b) => rankOf(a) - rankOf(b)).map((c) => cardEl(c)), note: h.length ? '' : '上がり' }))); },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const res = this.result(s);
    root.innerHTML = '';
    root.className = 'board db';
    const live = root.isConnected; // 画面に付いていない入れ物に描くときは、相乗りの動きの覚えを触らない
    if (live) noteJoin(s, o, me);
    const left = joinLeft(s);
    const late = (e, ms) => { if (ms > 0) { e.classList.add('db-late'); e.style.setProperty('--d', `${Math.round(ms)}ms`); } };
    // 相乗りで分けて引き取った人（押すのが速かった順）。2人以上のときだけ ①②③ を付ける
    const order = s.reveal?.takes && s.reveal.joined.length > 1 ? s.reveal.joined : [];

    const reachNow = this.reach(s);
    const opps = document.createElement('div');
    opps.className = 'cc-opps';
    const seats = me === null ? Array.from({ length: s.n }, (_, p) => p) : Array.from({ length: s.n }, (_, k) => (me + k) % s.n);
    for (const p of seats) {
      const chip = document.createElement('div');
      chip.className = 'cc-opp' + (s.phase === 'play' && s.turn === p ? ' turn' : '') + (res?.winner === p ? ' won' : '') + (p === me ? ' me' : '');
      chip.dataset.seat = p; // 相乗りの札が飛ぶ出どころと行き先（joinFly）
      if (order.includes(p)) {
        const k = document.createElement('span');
        k.className = 'db-ord';
        k.textContent = String.fromCharCode(0x2460 + order.indexOf(p)); // ①②③…
        k.setAttribute('aria-label', `${order.indexOf(p) + 1}番目に速かった`);
        chip.append(k);
      }
      const name = document.createElement('div');
      name.className = 'cc-opp-name';
      name.textContent = nameP(p);
      const cnt = document.createElement('div');
      cnt.className = 'bb-count';
      cnt.dataset.flySrc = `opp:${p}`; // 出した札が飛んでくる所（2026-11-06）
      cnt.textContent = `${s.hands[p].length}枚`;
      chip.append(name, cnt);
      const near = reachNow?.[p];
      if (near) {
        const b = document.createElement('span');
        const k = `${s.seed}:${p}`;
        b.className = 'turn-reach' + (reachOn.has(k) ? '' : ' new'); // 落ちて揺れるのは付いたときだけ
        b.textContent = near;
        chip.append(b);
        reachOn.add(k);
      } else reachOn.delete(`${s.seed}:${p}`);
      // ダウトで札を引き取った人に「＋◯枚」（2026-10-26 本人の依頼で、増えた枚数を次のダウトの結果まで出したままにする）
      const gain = gainOf(s.reveal, p);
      if (gain) {
        const d = document.createElement('div');
        d.className = 'db-delta';
        d.textContent = `＋${gain}枚`;
        if (joinFx?.kind === 'deal' && joinFx.who.some((x) => x.p === p)) late(d, left - JOIN_MS * 0.15); // 飛んできた札が着いてから
        chip.append(d);
      }
      // 相乗り: 当てて1枚捨てた人に「−1枚」（引き取った人の「＋◯枚」と同じく、次のダウトの結果まで）
      if (s.reveal?.tossed?.includes(p)) {
        const d = document.createElement('div');
        d.className = 'db-delta';
        d.textContent = '−1枚';
        chip.append(d);
      }
      if (s.phase === 'doubt' && p in s.calls) chip.append(tag('last', 'ダウト！'));
      else if (s.phase === 'doubt' && s.passed.includes(p)) chip.append(tag('away', '通す'));
      else if (s.phase === 'toss' && s.tossers.includes(p)) chip.append(tag('last', '捨てる札をえらび中'));
      if (o.away[p]) chip.append(tag('away', '応答なし'));
      else if (o.sub?.[p]) chip.append(tag('away', 'CPU が代わりに'));
      opps.append(chip);
    }
    root.append(opps);

    // 場（出された札・次の数字）
    const field = document.createElement('div');
    field.className = 'db-field';
    const info = document.createElement('div');
    info.className = 'db-info';
    if (s.phase === 'doubt') {
      info.innerHTML = `<b>${esc(nameP(s.played.p))}</b>が「<span class="db-num">${rankLabel(s.played.num)}</span>」を <b>${s.played.cards.length}枚</b> 出した`;
    } else if (s.phase === 'play') {
      const opts = choicesOf(s).map((r) => `<span class="db-num">${rankLabel(r)}</span>`).join('・');
      const tail = s.free && s.last ? 'のどれか' : '';
      info.innerHTML = `次は「${opts}」${tail}　<small>場の札 ${s.pile.length}枚</small>`;
    } else {
      info.innerHTML = `<small>場の札 ${s.pile.length}枚</small>`;
    }
    field.append(info);
    const cards = document.createElement('div');
    cards.className = 'db-cards';
    if (s.phase === 'doubt') {
      // 札がすっと動く（2026-11-06。main.js の flyPlay）: 自分が出した札は手札から（同じ鍵）、ほかの人の札はその人の席から（伏せたまま）
      for (const c of s.played.cards) {
        const e = backEl();
        e.dataset.fly = `c:${c}`;
        if (s.played.p !== me) e.dataset.flyFrom = `opp:${s.played.p}`;
        cards.append(e);
      }
      if (o.fresh && !s.passed.length && !Object.keys(s.calls).length) cards.classList.add('pop'); // 札が出た手だけ（「通す」が届くたびに動いていた）
    } else if (s.reveal && s.reveal.by !== null) {
      for (const c of s.reveal.cards) {
        const e = cardEl(c);
        if (rankOf(c) !== s.reveal.num) e.classList.add('lie');
        cards.append(e);
      }
    }
    if (cards.childElementCount) field.append(cards);
    // うそ・本当を大きく（2026-10-26 本人の依頼）。札を表にしたあとの場だけ
    if (s.phase !== 'doubt' && s.reveal && s.reveal.by !== null) {
      const st = document.createElement('div');
      st.className = 'db-stamp ' + (s.reveal.lie ? 'lie' : 'true');
      st.textContent = s.reveal.lie ? 'うそ！' : '本当！';
      field.append(st);
    }
    // 相乗りの捨て札（伏せた重なりと枚数だけ）。捨てる場面の間は、この回に捨てた分をまだ数えない（全員が捨て終えたら、まとめて飛んでくる）
    if (s.join && (s.trash.length || s.phase === 'toss')) {
      const fresh = s.phase === 'toss' ? s.reveal.tossed.length : joinFx?.kind === 'toss' && left > 0 ? joinFx.who.length : 0;
      const n = s.trash.length - (s.phase === 'toss' ? fresh : 0);
      const box = document.createElement('div');
      box.className = 'db-trash';
      for (let k = 0; k < Math.min(n, 3); k++) {
        const e = backEl();
        e.style.transform = `translate(${k * 2}px, ${-k * 2}px) rotate(${(k - 1) * 8}deg)`;
        if (s.phase !== 'toss' && k >= Math.min(n, 3) - fresh) late(e, left - JOIN_MS * 0.15); // まとめて飛んでくる札が着いてから
        box.append(e);
      }
      const cap = document.createElement('small');
      cap.innerHTML = `捨て札<br>${n}枚`; // n は数だけ
      if (s.phase !== 'toss' && fresh) late(cap, left - JOIN_MS * 0.15);
      box.append(cap);
      field.append(box);
    }
    root.append(field);
    if (live && joinFx && left > 0) setTimeout(() => { if (field.isConnected) joinFly(root); }, 0); // 測るのは描き直しが済んでから

    const log = document.createElement('p');
    log.className = 'cc-log';
    log.innerHTML = logHtml(s, nameP);
    root.append(log);
    if (s.phase === 'end' && s.log?.length) root.append(answerBox(s, nameP, o.fresh));

    // ダウトの受付
    if (s.phase === 'doubt') {
      const key = winKey(s);
      // 相乗り: だれかが押したら、帯を「乗る人を待つ2秒」（referee の call と同じ長さ）に替える。前は受付の帯のままで、帯に残りがあるのに締め切られた・
      // 帯が空でもまだ乗れた（2026-12-08 の Codex の点検のあと本人が推奨を承認）。この端末に最初のダウトが届いた時から数える
      const joinWait = s.join && Object.keys(s.calls).length > 0;
      root.append(joinWait ? timeBar(`dtj:${s.seed}:${s.plays}`, JOIN_WAIT_MS) : timeBar(key, s.limit));
      if (o.canMove) {
        const row = document.createElement('div');
        row.className = 'cc-actions db-actions';
        row.append(
          quick('通す', 'secondary', () => o.onMove({ t: 'pass', w: s.plays })),
          quick('ダウト！', 'primary db-call', () => o.onMove({ t: 'doubt', w: s.plays, ms: Math.round(since(key)) })),
        );
        root.append(row);
      }
    }
    // 相乗り: 当てた人が捨てる札を選ぶ間
    if (s.phase === 'toss') root.append(timeBar(`dtt:${s.seed}:${s.plays}`, TOSS_MS));

    // 自分の手札
    if (me !== null) {
      const hand = s.hands[me];
      const can = o.canMove && s.phase === 'play';
      const tossing = o.canMove && s.phase === 'toss' && s.tossers.includes(me);
      const opts = choicesOf(s);
      if (!can) { picked.clear(); pick.num = 0; }
      for (const c of [...picked]) if (!hand.includes(c)) picked.delete(c);
      // 言う数字。選べるのが1つだけならそれ。前の局面で選んだ数字が今は選べなければ選び直し
      if (opts.length === 1) pick.num = opts[0];
      else if (!opts.includes(pick.num)) pick.num = 0;
      const num = pick.num;
      const head = document.createElement('div');
      head.className = 'cc-hand-head';
      const guide = opts.length > 1 ? '・言う数字と、出す札を1〜4枚えらぶ' : `・「${rankLabel(opts[0])}」として出す札を1〜4枚えらぶ`;
      head.innerHTML = `${esc(nameP(me))}の手札 <small>${hand.length}枚${can ? guide : tossing ? '・当たり！ 捨てる札を1枚えらぶ' : ''}</small>`;
      // 前後どれでもよい: 言う数字のボタン（1つ下・同じ・1つ上）
      let say = null;
      if (can && opts.length > 1) {
        say = document.createElement('div');
        say.className = 'cc-actions db-say';
        say.style.cssText = 'gap: 10px; margin-bottom: 8px;'; // 選んで浮いた札とくっつかないように
        for (const r of opts) {
          const b = button(rankLabel(r), num === r ? 'primary' : 'secondary', () => {
            pick.num = r;
            this.render(root, s, { ...o, fresh: false });
          });
          b.style.cssText = 'min-width: 64px; min-height: 48px; font-size: 1.3rem;';
          b.setAttribute('aria-pressed', String(num === r));
          b.setAttribute('aria-label', `「${rankLabel(r)}」と言う`);
          say.append(b);
        }
      }
      const row = document.createElement('div');
      row.className = 'df-hand db-hand';
      // 光らせる（初心者マーク）のは、言う数字を選んでいればその数字、まだならどれかの数字の札
      const lit = num ? [num] : opts;
      const ownKey = `db:${s.seed}:${me}`; // 手札を指でずらして並べ替える（2026-11-16。cards.js の dragSort）: 自分の画面だけ
      const shownHand = ownOrder(ownKey, hand.slice().sort((a, b) => rankOf(a) - rankOf(b)));
      for (const c of shownHand) {
        const e = cardEl(c, can || tossing ? 'button' : 'div');
        Object.assign(e.dataset, { fly: `c:${c}`, flyFrom: '@center', flyTurn: '', flyDeal: '' }); // 新しく来た札（場の札を引き取ったとき）はまん中から。対局の始めは配る（2026-11-06）
        if (lit.includes(rankOf(c)) && s.phase === 'play') e.classList.add('usable');
        if (picked.has(c)) e.classList.add('selected');
        if (tossing) {
          e.setAttribute('aria-label', `${cardLabel(c)}を捨てる`);
          tapUp(e, () => { if (!e.classList.contains('sorting')) o.onMove({ t: 'toss', w: s.plays, c }); }); // ほかの人が先に捨てると手札が作り直される。並べ替えでつまんだ札は捨てない
        }
        if (can) {
          e.onclick = () => {
            if (picked.has(c)) picked.delete(c);
            else if (picked.size < 4) picked.add(c);
            this.render(root, s, { ...o, fresh: false });
          };
        }
        row.append(e);
      }
      fanHand(row, !!(can || tossing)); // 手札を扇形に持つ（2026-11-10）。相乗りで捨てる札を選ぶ間も持ち上げる
      if (!o.watching) dragSort(row, (order) => { setOwnOrder(ownKey, order.map((i) => shownHand[i])); this.render(root, s, { ...o, fresh: false }); });
      root.append(head);
      if (say) root.append(say);
      root.append(row);
      if (can) {
        const act = document.createElement('div');
        act.className = 'cc-actions';
        const text = !num ? '言う数字をえらんでください' : picked.size ? `「${rankLabel(num)}」として ${picked.size}枚 出す` : '札をえらんでください';
        const go = button(text, 'primary', () => {
          const cards = [...picked];
          picked.clear();
          pick.num = 0;
          o.onMove(s.free ? { t: 'play', cards, n: num, w: s.plays } : { t: 'play', cards, w: s.plays });
        });
        go.disabled = !picked.size || !num;
        act.append(go);
        root.append(act);
      }
    }
  },
};

// 答え合わせの欄（先頭のコメント）
// 行と判の動きは、始めた時刻を対局ごとに覚えて、描き直しても続きから動かす（札の裏返し（turnUp）と同じ。前は描き直すと行と判だけすぐ出て、札が開く前に「うそ」の判が見えた。2026-11-19 の Codex の点検）
let ansAt = { key: null, t0: 0 };
function answerBox(s, nameP, fresh) {
  const aKey = `${s.seed}:${s.log.length}`;
  if (fresh && ansAt.key !== aKey) ansAt = { key: aKey, t0: Date.now() };
  const ago = ansAt.key === aKey ? Date.now() - ansAt.t0 : Infinity;
  const box = document.createElement('details');
  box.className = 'mk-review db-answer';
  box.open = true;
  const sum = document.createElement('summary');
  const slipped = s.log.filter((x) => x.lie && x.by === null).length;
  sum.textContent = `🃏 答え合わせ（全${s.log.length}回・通ったうそ ${slipped}回）`;
  const list = document.createElement('ol');
  const gap = Math.min(110, 2500 / s.log.length);
  s.log.forEach((x, i) => {
    const li = document.createElement('li');
    const d = Math.round(i * gap);
    const moving = ago < d + 380 + 250; // この行の判まで出終わっていなければ、続きから動かす（遅れが負なら途中から）
    if (moving) { li.className = 'db-rv-in'; li.style.setProperty('--d', `${d - ago}ms`); }
    li.innerHTML = `<span class="mk-rv-n">${i + 1}</span><b class="db-rv-who">${esc(nameP(x.p))}</b><span class="db-rv-say">「${rankLabel(x.num)}」</span>`;
    const cards = document.createElement('span');
    cards.className = 'db-rv-cards';
    x.cards.forEach((c, k) => {
      const e = cardEl(c);
      if (rankOf(c) !== x.num) e.classList.add('lie');
      turnUp(e, `dbrv:${s.seed}:${i}:${c}`, fresh, d + 80 + k * 40);
      cards.append(e);
    });
    li.append(cards);
    if (x.lie || x.by !== null) {
      const t = document.createElement('span');
      t.className = 'db-rv-mark ' + (x.lie ? (x.by === null ? 'slip' : 'lie') : 'true');
      t.textContent = x.lie ? (x.by === null ? 'うそ（通った）' : 'うそ（ダウト）') : '本当（ダウト）';
      if (moving) t.style.setProperty('--d', `${d + 380 - ago}ms`);
      li.append(t);
    }
    list.append(li);
  });
  box.append(sum, list);
  return box;
}

// 締め切り。ダウトがあれば札を表にして、引き取る人を決める
function close(s0) {
  const s = clone(s0);
  s.step += 1;
  const pl = s.played;
  const callers = Object.keys(s.calls).map(Number);
  const dist = (q) => (q - pl.p + s.n) % s.n; // 出した人の次の席から近い順
  callers.sort((a, b) => s.calls[a] - s.calls[b] || dist(a) - dist(b));
  const by = callers.length ? callers[0] : null;
  const lie = pl.cards.some((c) => rankOf(c) !== pl.num);
  let taker = null;
  if (by !== null && s.join) {
    // 相乗り（先頭のコメント）: うそなら出した人が全部引き取り、押した人は捨てる札を選ぶ。本当なら押した人で速い順に1枚ずつ分ける
    const got = s.pile.length;
    const base = { by, p: pl.p, cards: pl.cards, num: pl.num, lie, got, joined: callers };
    if (lie) {
      taker = pl.p;
      s.hands[taker].push(...s.pile);
      s.reveal = { ...base, taker, tossed: [] };
    } else {
      const takes = {};
      s.pile.forEach((c, k) => {
        const q = callers[k % callers.length];
        s.hands[q].push(c);
        takes[q] = (takes[q] ?? 0) + 1;
      });
      s.reveal = { ...base, taker: callers.length === 1 ? by : null, takes };
    }
    s.pile = [];
  } else if (by !== null) {
    taker = lie ? pl.p : by;
    s.hands[taker].push(...s.pile);
    s.reveal = { by, p: pl.p, cards: pl.cards, num: pl.num, lie, taker, got: s.pile.length };
    s.pile = [];
  } else {
    s.reveal = { by: null, p: pl.p };
  }
  if (s0.log) s.log = [...s0.log, { p: pl.p, cards: pl.cards, num: pl.num, by, lie, ...(s.join && by !== null ? { joined: callers } : {}) }];
  s.plays += 1;
  s.calls = {};
  s.passed = [];
  if (s.join && by !== null && lie) {
    s.phase = 'toss';
    s.tossers = callers.slice();
    return s;
  }
  return settle(s);
}

// 相乗り: p が札 c を捨てる（s は写し。そのまま書き換える）。全員が捨てたら次へ
function toss(s, p, c) {
  s.hands[p] = s.hands[p].filter((x) => x !== c);
  s.trash.push(c);
  s.tossers = s.tossers.filter((q) => q !== p);
  s.reveal = { ...s.reveal, tossed: [...s.reveal.tossed, p] };
  if (s.tossers.length) return s;
  // 捨てて手札がなくなった人は上がり（2人以上なら押すのが速かった人）
  const out = s.reveal.joined.find((q) => !s.hands[q].length);
  if (out !== undefined) {
    s.phase = 'end';
    s.winner = out;
    return s;
  }
  return settle(s);
}

// 締め切りのあと（相乗りで捨て終えたあと）: 出した人が上がったか・手数の上限か・次の人の番か
function settle(s) {
  const pl = s.played;
  if (!s.hands[pl.p].length) {
    s.phase = 'end';
    s.winner = pl.p;
  } else if (s.plays >= MAX_PLAYS) {
    s.phase = 'end';
    const fewest = Math.min(...s.hands.map((h) => h.length));
    s.winner = s.hands.findIndex((h) => h.length === fewest);
  } else {
    s.phase = 'play';
    s.turn = (pl.p + 1) % s.n;
  }
  return s;
}

const picked = new Set(); // 出す札としてえらんでいる札（この端末だけ）
const pick = { num: 0 }; // 前後どれでもよい、で言う数字としてえらんでいる数字（この端末だけ。0 はまだ）

// マウスは押した瞬間に受ける（受付の4秒の間に、ほかの人の「通す」で作り直されると click が消えた）。指は離したとき（押した瞬間だと、ページを送ろうとしただけで「ダウト！」になる。
// click を待つと、押している間に作り直されたとき消える端末があるので tapUp で受ける）
function quick(text, cls, f) {
  const b = button(text, cls);
  tapUp(b, (e) => { if (e.type === 'click' || e.pointerType !== 'mouse') f(); });
  b.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) f(); });
  return b;
}
function button(text, cls, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn ' + cls;
  b.textContent = text;
  b.onclick = onClick;
  return b;
}

function tag(cls, text) {
  const t = document.createElement('span');
  t.className = 'cc-tag ' + cls;
  t.textContent = text;
  return t;
}

// 場の札を引き取った枚数（相乗りで分けたときは人ごと）
function gainOf(r, p) {
  if (!r || r.by === null) return 0;
  if (r.takes) return r.takes[p] ?? 0;
  return r.taker === p ? r.got : 0;
}

function logHtml(s, nameP) {
  const r = s.reveal;
  const b = (p) => `<b>${esc(nameP(p))}</b>`;
  if (!r) return 'Aから順番に、言った数字の札を伏せて出します（うそでもよい）';
  if (r.by === null) return `ダウトなし。${b(r.p)}の札は通りました`;
  const what = r.cards.map(cardLabel).join(' ');
  // 相乗り: 押した人を全員出す
  if (r.joined) {
    const who = r.joined.map(b).join('・');
    if (r.lie) return `${who}のダウト！ 中身は ${what}… <span class="pt-ng">うそ</span>でした。${b(r.taker)}が ${r.got}枚 引き取り、ダウトした人は1枚ずつ捨てます`;
    if (r.joined.length === 1) return `${who}のダウト！ 中身は ${what}… <span class="pt-ok">本当</span>でした。${b(r.by)}が ${r.got}枚 引き取り`;
    return `${who}のダウト！ 中身は ${what}… <span class="pt-ok">本当</span>でした。${r.joined.length}人で ${r.got}枚 を分けて引き取り`;
  }
  if (r.lie) return `${b(r.by)}のダウト！ 中身は ${what}… <span class="pt-ng">うそ</span>でした。${b(r.taker)}が ${r.got}枚 引き取り`;
  return `${b(r.by)}のダウト！ 中身は ${what}… <span class="pt-ok">本当</span>でした。${b(r.taker)}が ${r.got}枚 引き取り`;
}
