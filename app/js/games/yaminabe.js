// 闇鍋。みんなが具を1つずつこっそり入れた真っ暗な鍋から、全員いっせいに1口ずつ取る。食べ物なら点、変な物ならその回の点が全部消える。2〜10人・足りない分は CPU。
// 2026-12-22 本人の決定（Claude が出した案から本人が選んだ。選び方は docs/出した案の一覧.md）:
//   - 配られた3つの具から全員が1つずつ選んで鍋に入れ、残りはゲームが足す。何を入れたかは取り出されるまで秘密で、取り出されたら入れた人の名前つきで出る。
//   - 「もう1口」か「ごちそうさま」を全員が同時に決め、いっせいに取り出す。変な物を引いたらその回の点が全部消えて、その回はそこで終わり。
//   - 自分が入れた変な物をほかの人が引いたら +4点、だれにも引かれず鍋に残ったら −2点。
//   - 変な物は鍋の5つに1つほど。1局は5回（最初の値）。見え方は「こたつを囲む」（絵は yaminabe-draw.js）。
// Claude の判断:
//   - ごほうび4点・減点2点は、変な物を入れるのがいつも得にも損にもならない所を試算で選んだ（減点が無いと、試したどの人数でも必ず得だった）。
//     ごほうびと減点は、変な物を引いた人の「その回の点」に入れない（引いても消えない）。自分で入れた変な物を自分で引いたら、ごほうびも減点も無し。合計点は0より下がることがある。
//   - 鍋の具は人数の7倍。ゲームが足す変な物は人数の0.9倍（四捨五入。その数は画面に出し、人が入れた分だけ分からない）。配る3つは、高い具（3〜5点）・安い具（1〜2点）・変な物が1つずつ。
//   - 最初の1口は全員が必ず食べる（だれも食べずに終わらないように）。取り出す順は種から決まる。残りが食べる人数より少なくなったら、その回は終わり。
//   - 具を選ぶ時間は25秒（過ぎたら、選んでいた具か高い具を入れる）。もう1口かは12秒（過ぎたら「ごちそうさま」）。
//   - 詳細設定「回数」（鍵は rounds）: 3・5（最初）・8。長さなので、おまかせでは抽選しない（main.js の KEEP_KEYS の rounds）。
//   - 勝ちは合計点がいちばん多い人。CPU（弱め）は、見えている数だけから危なさをぼんやり見積もる。自分のほかの人が何を入れたかは見ない。
//   - 鍋の中身は全員の端末が知っている（手札と同じ簡易の隠し方）。引いた具と点は、引き上げる絵が終わる手（took）まで局面の点に足さない（先に足すと名前の札で中身が分かる）。
// 詳細設定「あーん」（2026-12-22 の63回目の案。本人が選んだ。鍵 aan。最初はなし。分かれ目は Claude の判断）:
//   - 1局に1回だけ、「もう1口」のかわりに、自分が引く1口をまだ食べている人1人に食べさせられる。食べ物なら点を2人で半分ずつ（割り切れない分は食べさせた人）。
//     変な物なら、食べさせられた人だけがアウト（食べさせた人は続けられる）。食べさせられた人は、自分の1口も引いていれば両方食べる（食べ物の点を足してから、変な物があれば全部消える）。
//   - 相手が同時に「ごちそうさま」をしていたら、食べさせられないので自分で食べる（あーんは使わなかったことになる）。これが無いと、逃げた相手に使っても1口分ただで休めるため。
//   - 変な物を入れた人のごほうびは、食べた人が入れた本人でなければもらえる（食べさせた人が入れた物でも同じ）。
//   - ありのときだけ局面に fed（席ごとに、もう使ったか）と feeds（この口でだれに食べさせるか）を持つ。引いた具の to が食べる人（無ければ p が食べる）。
//   - CPU は、この回の点が4点以上たまっていて、もうやめたいときに、6割でいちばん点をためている人に使う。
// 詳細設定「においをかぐ」（2026-12-28 の64回目の案。本人が選んだ。鍵 nioi。最初はなし。分かれ目は Claude の判断）:
//   - 1局に1回だけ、もう1口かを決める前に、次に自分が引く具が食べ物か変な物かを自分だけ先に知れる（何の具かまでは分からない）。かいだことは全員に見える（👃）。
//   - かいだ具はその人の分に取り置く（ほかの人は引かない）。食べずに「ごちそうさま」をしたら、具は鍋に残る。取り置かないと、ほかの人がごちそうさまをしただけで引く具がずれ、かいだ結果が外れるため。
//   - かいだあとも12秒は延びない。「あーん」とも一緒に使える（変な物と知って、ほかの人に食べさせられる）。
//   - ありのときだけ局面に nosed（席ごとに、もう使ったか）と hold（席ごとに、取り置いた具の鍋の中の番号）を持つ。手: { p, t: 'smell', r, k }
//   - CPU は、この回の点が3点以上たまっていたら半分の見込みでかぐ。変な物なら、あーんができれば点をいちばんためている人へ、できなければごちそうさま。食べ物なら食べる。
// UI・UX の37回目（2026-12-22 本人が選んだ。分かれ目は Claude の判断）:
//   - あーんは「もう1口」と「ごちそうさま」の間の1つのボタン。押すと、皿とボタンの場所が相手の名前に替わる（前は名前のボタンが下に並び、決める12秒の間、画面の下の端より下にあった）。
//     相手が6人以上なら4列に詰める。開いているかは aanOpen が覚える（ほかの人が決めるたびに描き直されるため）。
//   - もう1口かを決める間、鍋のまわりの名前の下に、その人のこの回の点（変な物を引いた人は「アウト」）を出す。引き上げる間は具と重なるので出さない。
//   - 回の終わりの「みんなが入れた具」は、だれが食べたか・鍋に残ったかを1人1行で。点が動いたもの（+4 と −2）を上に。
// UI・UX の39回目（2026-12-28。本人の答え「おすすめ6つを作る」のうちの1つ。分かれ目は Claude の判断）:
//   - かいだ結果は、下の行でなく「もう1口」のボタンの一言と色で出す（食べ物は緑・変な物は紫）。あーんの相手を選んでいる間はボタンごと替わるので出ない（「やめる」で戻る）。
// 進行（ホストが時間を計って p = -1 の手を足す）: put → lid → pull → took →（eat → close → pull …）→ shown → next → put … → end
// 手: { p, t: 'put', r: 何回目, i: 手元の何番目 } / { p, t: 'eat', r, k: 何口目, go: もう1口か, to?: あーんの相手 } / { p: -1, t: 'lid' | 'took' | 'close' | 'next' }

import { mulberry32, shuffle, tapUp } from './util.js';
import { scoreChips, since, leaders, winnersText, timeBar, fitInView, landCap, SEAT_COLORS, cpuAt } from './party.js';
import { play } from '../sound.js';
import { drawItem, drawPot, PULL_MS, REVEAL_MS, SCENE_W, SCENE_H } from './yaminabe-draw.js';

// 具の一覧。v = 点（0 は変な物）
export const FOODS = [['niku', 'お肉', 5], ['ebi', 'えび', 4], ['kani', 'かに', 4], ['tamago', 'たまご', 3], ['tsukune', 'つくね', 3],
  ['tofu', 'とうふ', 2], ['mochi', 'おもち', 2], ['negi', 'ねぎ', 1], ['shiitake', 'しいたけ', 1], ['ninjin', 'にんじん', 1]];
export const WEIRD = [['nagagutsu', '長靴'], ['taiya', 'タイヤ'], ['akikan', '空き缶'], ['kutsushita', 'くつ下'], ['tawashi', 'たわし'], ['tokei', '目ざまし時計']];
const VAL = Object.fromEntries([...FOODS.map(([k, , v]) => [k, v]), ...WEIRD.map(([k]) => [k, 0])]);
const LABEL = Object.fromEntries([...FOODS, ...WEIRD].map(([k, l]) => [k, l]));
export const valueOf = (k) => VAL[k];
export const labelOf = (k) => LABEL[k];
export const isWeird = (k) => VAL[k] === 0;
export const PER = 7; // 鍋の具は人数の7倍
export const PRIZE = 4;
export const LEFT = 2;

const roundRnd = (seed, round, k) => mulberry32((seed ^ Math.imul(round * 4 + k + 11, 0x9e3779b1)) >>> 0);
const pickOf = (list, rnd) => list[Math.floor(rnd() * list.length)][0];
// ゲームが足す変な物の数
export const baseWeird = (n) => Math.round((9 * n) / 10);
// 1人に配る3つ: 高い具・安い具・変な物
export function makeHands(seed, round, n) {
  const rnd = roundRnd(seed, round, 0);
  return Array.from({ length: n }, () => shuffle([pickOf(FOODS.slice(0, 5), rnd), pickOf(FOODS.slice(5), rnd), pickOf(WEIRD, rnd)], rnd));
}
// 鍋の中身（取り出される順）。by = 入れた人（ゲームは -1）
export function makePot(seed, round, puts) {
  const n = puts.length;
  const rnd = roundRnd(seed, round, 1);
  const w = baseWeird(n);
  const pot = Array.from({ length: PER * n - n }, (_, i) => ({ k: pickOf(i < w ? WEIRD : FOODS, rnd), by: -1 }));
  return shuffle([...pot, ...puts.map((k, by) => ({ k, by }))], rnd);
}

const PUT_MS = 25000, EAT_MS = 12000, ALL_MS = 500, SHOWN_MS = 9000;
const ROUNDS = [[3, '3回'], [5, '5回'], [8, '8回']];
const roundsOf = (r) => (ROUNDS.some(([v]) => v === Number(r?.rounds)) ? Number(r.rounds) : 5);
const clone = (s) => ({ ...s, pts: s.pts.slice(), puts: s.puts.slice(), out: s.out.slice(), bank: s.bank.slice(), prize: s.prize.slice(), picks: s.picks.slice(), ...(s.fed && { fed: s.fed.slice(), feeds: s.feeds.slice() }), ...(s.nosed && { nosed: s.nosed.slice(), hold: s.hold.slice() }) });
export const eaterOf = (x) => x.to ?? x.p; // 引いた具を食べる人
const freshRound = (seed, round, n) => ({ round, phase: 'put', hands: makeHands(seed, round, n), puts: Array(n).fill(null), pot: null, bite: 0,
  out: Array(n).fill(null), bank: Array(n).fill(0), prize: Array(n).fill(0), picks: Array(n).fill(null), drawn: [], taken: [], last: null });
const aanOf = (s) => s.rules.aan === 'on';
// p があーんできる相手（自分のほかの、まだ食べている人）。使えないときは空
export const aanTargets = (s, p) => (s.fed && s.phase === 'eat' && !s.fed[p] && s.out[p] === null ? activeOf(s).filter((q) => q !== p) : []);
const canSmell = (s, p) => !!s.nosed && s.phase === 'eat' && !s.nosed[p] && s.out[p] === null && s.picks[p] === null;
// p がかいだ具が変な物か（かいでいなければ null）
export const smellOf = (s, p) => (s.phase === 'eat' && s.hold && s.hold[p] !== null ? isWeird(s.pot[s.hold[p]].k) : null);
const activeOf = (s) => s.out.map((v, p) => (v === null ? p : -1)).filter((p) => p >= 0);
// いま食べる人が1つずつ引く
function pull(s) {
  const who = activeOf(s);
  if (s.hold) { // かいだ具はその人が引く。引く順に鍋を並べ直す（taken と pot は同じ順。fateOf が番号で見る）
    const T = s.taken.length;
    const kept = who.map((p) => s.hold[p]).filter((i) => i !== null);
    const free = s.pot.map((_, i) => i).filter((i) => i >= T && !kept.includes(i));
    const mine = who.map((p) => s.hold[p] ?? free.shift());
    s.pot = [...s.pot.slice(0, T), ...mine.map((i) => s.pot[i]), ...free.map((i) => s.pot[i])];
    s.hold = Array(s.n).fill(null);
  }
  s.drawn = who.map((p, i) => {
    const x = { p, ...s.pot[s.taken.length + i] };
    const to = s.feeds?.[p] ?? null;
    if (to === null || !who.includes(to)) return x; // 相手がごちそうさまをしていたら自分で食べる
    s.fed[p] = true;
    return { ...x, to };
  });
  if (s.feeds) s.feeds = Array(s.n).fill(null);
  s.bite += 1;
  s.phase = 'pull';
}
// その回の終わり: 点を合計に足す
function settle(s) {
  const rest = s.pot.slice(s.taken.length);
  const left = Array(s.n).fill(0);
  for (const x of rest) if (x.by >= 0 && isWeird(x.k)) left[x.by] = LEFT;
  const gain = s.bank.map((b, p) => b + s.prize[p] - left[p]);
  s.pts = s.pts.map((v, p) => v + gain[p]);
  s.last = { gain, left };
  s.phase = s.round + 1 >= roundsOf(s.rules) ? 'end' : 'shown';
}

// 回が終わったとき、p が入れた具がどうなったか: { k: 具, eater: 食べた人（鍋に残ったら null）, pt: p の点の動き }
export function fateOf(s, p) {
  const i = s.pot.findIndex((x) => x.by === p), k = s.pot[i].k;
  const eater = i < s.taken.length ? eaterOf(s.taken[i]) : null;
  return { k, eater, pt: !isWeird(k) ? 0 : eater === null ? -LEFT : eater === p ? 0 : PRIZE };
}

const cpuPlan = new Map();
function planOf(key, make) {
  if (!cpuPlan.has(key)) { cpuPlan.set(key, make()); if (cpuPlan.size > 300) cpuPlan.delete(cpuPlan.keys().next().value); }
  return cpuPlan.get(key);
}
function cpuEat(s, p) {
  const mine = s.hands[p][s.puts[p]];
  const seen = s.taken.filter((x) => isWeird(x.k)).length;
  const bad = Math.max(0.3, baseWeird(s.n) + (s.n - 1) * 0.45 + (isWeird(mine) ? 1 : 0) - seen) / (s.pot.length - s.taken.length);
  return (1 - bad) * 2.6 > bad * s.bank[p] * (0.5 + Math.random());
}
function cpuBite(s, p) {
  const to = aanTargets(s, p);
  const smell = smellOf(s, p);
  if (smell === false) return { go: true };
  if (smell === true) return to.length ? { go: true, to: to.reduce((a, q) => (s.bank[q] > s.bank[a] ? q : a), to[0]) } : { go: false };
  const go = cpuEat(s, p);
  if (go || !to.length || s.bank[p] < 4 || Math.random() >= 0.6) return { go };
  return { go: true, to: to.reduce((a, q) => (s.bank[q] > s.bank[a] ? q : a), to[0]) };
}

/* ---------- 画面 ---------- */

const picked = new Map(); // 入れる前に選んでいる具（描き直しても残す）。鍵 → 手元の何番目
let aanOpen = ''; // あーんの相手を選んでいる場面の鍵
let fitKey = ''; // 横向きで、鍋とボタンの位置へページを送った場面の鍵
let putNow = null; // いま画面にある、入れる具を選ぶ段の { paint, send }
let actNow = null; // いま画面にある、皿とボタンの段の描き直し
const heard = new Set(); // 鳴らした音（描き直しで2回鳴らさない）
const once = (key, f) => { if (heard.has(key)) return; heard.add(key); if (heard.size > 200) heard.delete(heard.values().next().value); f(); };
const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function itemPic(k, size) {
  const c = mk('canvas', 'ynb-pic');
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  c.width = c.height = Math.round(size * dpr);
  c.style.width = c.style.height = size + 'px';
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', labelOf(k));
  c.title = labelOf(k);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  drawItem(g, k, size / 2, size / 2, size * 0.96);
  return c;
}

export default {
  id: 'yaminabe',
  name: '闇鍋',
  icon: '🍲',
  desc: 'みんなで具をこっそり入れた鍋から1口ずつ。お肉なら得点、長靴ならその回は0点。もう1口いく？',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'rounds', label: '回数', desc: '全部の回が終わったとき、合計点のいちばん多い人の勝ち', def: 5, choices: ROUNDS },
    { key: 'aan', label: 'あーん', desc: '1局に1回、自分の1口をほかの人に食べさせられる。食べ物なら点を半分ずつ、変な物なら相手だけアウト', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'nioi', label: 'においをかぐ', desc: '1局に1回、次に自分が引く具が食べ物か変な物かを、自分だけ先に知れる。かいだことは全員に見える', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { rounds: 5, ...rules };
    if (r.aan !== 'on') delete r.aan; // なしのときは局面の形を今までと同じにする
    if (r.nioi !== 'on') delete r.nioi;
    return { n, seed, rules: r, pts: Array(n).fill(0), step: 0, ...(r.aan && { fed: Array(n).fill(false), feeds: Array(n).fill(null) }), ...(r.nioi && { nosed: Array(n).fill(false), hold: Array(n).fill(null) }), ...freshRound(seed, 0, n) };
  },

  turn() { return null; },
  canAct(s, p) {
    if (s.phase === 'put') return s.puts[p] === null;
    return s.phase === 'eat' && s.out[p] === null && s.picks[p] === null;
  },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.pts), scores: s.pts.slice() } : null; },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s, me) {
    const r = `${s.round + 1}回目 / ${roundsOf(s.rules)}・`;
    if (s.phase === 'put') return `${r}鍋に何を入れる？`;
    if (s.phase === 'pull') return `${r}${s.bite}口目…`;
    if (s.phase === 'eat') return `${r}${me >= 0 && s.out[me] === null ? 'もう1口いく？' : 'みんなが考えています'}`;
    if (s.phase === 'shown') return `${r}まもなく次の鍋`;
    return '';
  },
  sound(a, b, m, me) {
    if (m.p !== -1) return m.p === me ? (m.t === 'put' ? 'place' : 'chip') : null;
    if (m.t === 'next') return 'question';
    return null; // 引き上げた具の音は、絵に合わせて renderPot が鳴らす
  },
  trail(s) { return (s.phase === 'put' && s.round === 0) || s.phase === 'shown' || s.phase === 'end' ? s.pts : null; },

  referee(s) {
    const r = s.round;
    if (s.phase === 'put') return s.puts.every((v) => v !== null) ? { key: 'put-all' + r, ms: ALL_MS + 300, move: { t: 'lid' } }
      : { key: 'put' + r, ms: PUT_MS + 1500, move: { t: 'lid' } }; // 1.5秒は、時間が来た画面が送る具が届くまでの猶予
    if (s.phase === 'pull') return { key: `pull${r}:${s.bite}`, ms: PULL_MS, move: { t: 'took' } };
    if (s.phase === 'eat') return activeOf(s).every((p) => s.picks[p] !== null) ? { key: `eat-all${r}:${s.bite}`, ms: ALL_MS, move: { t: 'close' } }
      : { key: `eat${r}:${s.bite}`, ms: EAT_MS + 1000, move: { t: 'close' } };
    if (s.phase === 'shown') return { key: 'shown' + r, ms: SHOWN_MS, move: { t: 'next' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      const s = clone(s0);
      s.step += 1;
      if (m.t === 'lid' && s0.phase === 'put') {
        s.puts = s.puts.map((v, p) => v ?? s.hands[p].reduce((a, k, i) => (valueOf(k) > valueOf(s.hands[p][a]) ? i : a), 0));
        s.pot = makePot(s.seed, s.round, s.puts.map((i, p) => s.hands[p][i]));
        pull(s);
        return s;
      }
      if (m.t === 'took' && s0.phase === 'pull') {
        for (const x of s.drawn) { // 食べ物を先に足す（あーんで2つ食べた人が、変な物で全部消えるように）
          if (isWeird(x.k)) continue;
          const half = x.to === undefined ? 0 : Math.floor(valueOf(x.k) / 2);
          s.bank[x.p] += valueOf(x.k) - half;
          if (half) s.bank[x.to] += half;
        }
        for (const x of s.drawn) {
          if (!isWeird(x.k)) continue;
          const q = eaterOf(x);
          s.bank[q] = 0;
          s.out[q] = 'bust';
          if (x.by >= 0 && x.by !== q) s.prize[x.by] += PRIZE;
        }
        s.taken = [...s0.taken, ...s.drawn];
        s.picks = Array(s.n).fill(null);
        const act = activeOf(s).length;
        if (!act || s.pot.length - s.taken.length < act) settle(s);
        else s.phase = 'eat';
        return s;
      }
      if (m.t === 'close' && s0.phase === 'eat') {
        s.out = s.out.map((v, p) => (v === null && s.picks[p] !== true ? 'stop' : v));
        if (activeOf(s).length) pull(s);
        else { if (s.hold) s.hold = Array(s.n).fill(null); settle(s); }
        return s;
      }
      if (m.t === 'next' && s0.phase === 'shown') return { ...s, ...freshRound(s.seed, s.round + 1, s.n) };
      return null;
    }
    if (m.r !== s0.round || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || !this.canAct(s0, m.p)) return null;
    const s = clone(s0);
    s.step += 1;
    if (m.t === 'put' && s0.phase === 'put' && [0, 1, 2].includes(m.i)) { s.puts[m.p] = m.i; return s; }
    if (m.t === 'smell' && m.k === s0.bite && canSmell(s0, m.p)) {
      s.nosed[m.p] = true;
      s.hold[m.p] = s.taken.length + activeOf(s).indexOf(m.p); // 届いた順でなく席で決める（ほぼ同時に2人がかぐと、手の足し直しで一度見せた結果が変わった）
      return s;
    }
    if (m.t === 'eat' && s0.phase === 'eat' && m.k === s0.bite && typeof m.go === 'boolean') {
      if (m.to !== undefined) {
        if (!m.go || !aanTargets(s0, m.p).includes(m.to)) return null;
        s.feeds[m.p] = m.to;
      }
      s.picks[m.p] = m.go;
      return s;
    }
    return null;
  },

  cpuDelay() { return 300; },
  cpu(s, p, rules, took) {
    if (!this.canAct(s, p)) return null;
    if (s.phase === 'put') {
      const key = `ynb:put:${s.seed}:${s.round}`;
      const plan = planOf(`${key}:${p}`, () => {
        const weird = Math.random() < 0.45;
        const can = [0, 1, 2].filter((i) => isWeird(s.hands[p][i]) === weird);
        return { at: 1500 + Math.random() * 4000, i: can[Math.floor(Math.random() * can.length)] };
      });
      return since(key) >= cpuAt(key, took, plan.at, PUT_MS) ? { t: 'put', r: s.round, i: plan.i } : null;
    }
    const key = `ynb:eat:${s.seed}:${s.round}:${s.bite}`;
    const nose = s.hold && s.hold[p] !== null; // かいだあとは、分かったことで決め直す
    const plan = planOf(`${key}:${p}${nose ? ':n' : ''}`, () => ({ at: (nose ? 3600 : 900) + Math.random() * 2600, ...(canSmell(s, p) && s.bank[p] >= 3 && Math.random() < 0.5 && { smell: true }), ...cpuBite(s, p) }));
    if (plan.smell && canSmell(s, p)) return since(key) >= cpuAt(key, took, plan.at, EAT_MS) ? { t: 'smell', r: s.round, k: s.bite } : null;
    return since(key) >= cpuAt(key, took, plan.at, EAT_MS) ? { t: 'eat', r: s.round, k: s.bite, go: plan.go, ...(plan.to !== undefined && { to: plan.to }) } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const view = o.me >= 0 ? o.me : null; // 観戦で見ている人の皿も出す（手元の具は出さない）
    const colors = Array.from({ length: s.n }, (_, p) => SEAT_COLORS[p % SEAT_COLORS.length]);
    const res = this.result(s);
    const over = s.phase === 'shown' || s.phase === 'end';
    root.innerHTML = '';
    root.className = 'board ynb';
    const wrap = mk('div', 'kj-wrap');
    root.append(wrap);
    const extra = (p) => {
      if (over) return '';
      if (s.phase === 'put') return s.puts[p] !== null ? '<span class="pt-ok">✔</span>' : '';
      if (s.out[p] === 'bust') return '<span class="ynb-bust">アウト</span>';
      const n = `<span class="ynb-bank${s.out[p] === 'stop' ? ' done' : ''}">この回 ${s.bank[p]}</span>`;
      return n + (s.phase === 'eat' && s.hold && s.hold[p] !== null ? '<span title="においをかいだ">👃</span>' : '') + (s.phase === 'eat' && s.picks[p] !== null ? '<span class="pt-ok">✔</span>' : '');
    };
    const chips = scoreChips(o, s.pts, { won: res ? res.winners : [], extra, steady: true });
    [...chips.children].forEach((c, p) => c.style.setProperty('--seat', colors[p]));
    wrap.append(chips);
    if (over) { this.renderShown(wrap, s, o, colors); return; }
    this.renderPot(wrap, s, o, view, colors);
    if (s.phase === 'put') this.renderPut(wrap, s, o, me);
    else this.renderEat(wrap, s, o, me, view);
    // 横向きの低い画面では、鍋とボタンを一緒に見せる（2026-12-22 の点検）。場面ごとに1回だけ（描き直すたびに送ると、自分で動かした画面が引き戻される）
    const fk = `${s.seed}:${s.round}:${s.phase}`;
    if (me !== null && fitKey !== fk && landCap(1, 1) !== Infinity) { fitKey = fk; fitInView(wrap.querySelector('.ynb-stage'), wrap.lastElementChild); }
  },

  renderPot(wrap, s, o, view, colors) {
    const stage = mk('div', 'ynb-stage');
    const cv = mk('canvas');
    stage.append(cv);
    const info = mk('div', 'ynb-info');
    const base = baseWeird(s.n);
    if (s.pot) info.append(mk('span', '', `残り ${s.pot.length - s.taken.length - (s.phase === 'pull' ? s.drawn.length : 0)}個`));
    else info.append(mk('span', '', `具 ${PER * s.n}個`));
    info.append(mk('span', '', `変な物 ${base}個＋みんなの分`));
    const seenW = s.taken.filter((x) => isWeird(x.k)).length;
    if (seenW) info.append(mk('span', 'out', `もう出た ${seenW}個`));
    stage.append(info);
    wrap.append(stage);
    const note = mk('p', 'cc-log ynb-note');
    wrap.append(note);
    const key = `ynb:pull:${s.seed}:${s.round}:${s.bite}`;
    const pulling = s.phase === 'pull';
    if (pulling) since(key);
    const nameOf = (p) => (p === o.me && !o.watching ? 'あなた' : o.names[p]);
    const drops = s.phase === 'put' ? s.puts.map((v, p) => { const k = `ynb:in:${s.seed}:${s.round}:${p}`; if (v === null) return null; since(k); return k; }) : [];
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tell = () => {
      const bad = s.drawn.filter((x) => isWeird(x.k));
      const fedText = s.drawn.filter((x) => x.to !== undefined).map((x) => `🥢 ${nameOf(x.p)}が${nameOf(x.to)}にあーん`).join('、');
      note.classList.toggle('bad', bad.length > 0);
      note.textContent = bad.length ? `💥 ${bad.map((x) => `${nameOf(eaterOf(x))}は${labelOf(x.k)}${x.by >= 0 ? `（入れたのは${x.by === eaterOf(x) ? '自分' : nameOf(x.by)}）` : ''}`).join('、')}` : 'みんなおいしく食べた！';
      if (fedText) note.textContent = `${fedText}　${note.textContent}`;
      const mine = s.drawn.filter((x) => eaterOf(x) === view);
      const bad1 = mine.length ? mine.some((x) => isWeird(x.k)) : bad.length > 0;
      once(key, () => { if (since(key) < REVEAL_MS + 600) play(bad1 ? 'smack' : 'correct', 0.7); });
    };
    let told = false;
    const seats = s.out.map((v, p) => ({ name: nameOf(p), color: colors[p], me: p === view, off: v !== null, ok: s.phase === 'put' ? s.puts[p] !== null : s.phase === 'eat' && s.picks[p] !== null,
      sub: s.phase !== 'eat' ? null : v === 'bust' ? 'アウト' : `${s.bank[p]}点`, bad: v === 'bust' }));
    const loop = () => {
      if (!cv.isConnected && cv.dataset.on) return;
      cv.dataset.on = '1';
      const W = stage.clientWidth || 360, H = Math.round((W * SCENE_H) / SCENE_W), dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px'; }
      const g = cv.getContext('2d');
      const z = (W * dpr) / SCENE_W;
      g.setTransform(z, 0, 0, z, 0, 0);
      const ms = pulling ? (still ? PULL_MS : since(key)) : 0;
      if (pulling && ms >= REVEAL_MS && !told) { told = true; tell(); }
      drawPot(g, { t: still ? 0 : performance.now(), ms, seats, view: view ?? 0, lid: s.phase === 'put',
        drawn: pulling ? s.drawn.map((x) => ({ ...x, weird: isWeird(x.k), text: isWeird(x.k) ? 'アウト' : x.to === undefined ? `+${valueOf(x.k)}` : '半分こ', from: x.by >= 0 ? { name: nameOf(x.by), color: colors[x.by] } : null })) : [],
        drops: still ? [] : drops.map((k, p) => (k ? { p, ms: since(k) } : null)).filter((x) => x && x.ms < 700) });
      if (!still || (pulling && !told)) requestAnimationFrame(loop);
    };
    loop();
    if (still) requestAnimationFrame(loop); // 止まった絵も、画面に付いて幅が決まってからもう一度描く
  },

  renderPut(wrap, s, o, me) {
    const key = `ynb:put:${s.seed}:${s.round}`;
    since(key);
    wrap.append(timeBar(key, PUT_MS));
    if (me === null) { wrap.append(mk('p', 'cc-log', 'みんなが鍋に入れる具を選んでいます')); return; }
    const mine = s.puts[me];
    const pk = `${key}:${me}`;
    let sent = mine !== null;
    const row = mk('div', 'ynb-hand');
    const go = mk('button', 'btn ynb-go', '鍋に入れる');
    go.type = 'button';
    const cards = s.hands[me].map((k, i) => {
      const b = mk('button', `ynb-card${isWeird(k) ? ' weird' : ''}`);
      b.type = 'button';
      b.append(itemPic(k, 64), mk('b', '', labelOf(k)), mk('span', '', isWeird(k) ? 'アウト' : `${valueOf(k)}点`));
      tapUp(b, () => { picked.set(pk, i); if (picked.size > 30) picked.delete(picked.keys().next().value); putNow.paint(); });
      row.append(b);
      return b;
    });
    const send = () => {
      if (sent || !go.isConnected) return;
      const i = picked.get(pk);
      if (i === undefined) return; // 選んでいなければ、ホストの締め切りが高い具を入れる
      sent = true;
      o.onMove({ t: 'put', r: s.round, i });
      paint();
    };
    tapUp(go, () => putNow.send());
    const paint = () => {
      const now = !sent && o.canMove;
      const sel = mine ?? picked.get(pk);
      cards.forEach((b, i) => { b.classList.toggle('sel', i === sel); b.disabled = !now; b.setAttribute('aria-pressed', String(i === sel)); });
      go.disabled = !now || sel === undefined;
      go.textContent = sent ? 'みんなを待っています…' : '鍋に入れる';
    };
    putNow = { paint, send };
    wrap.append(row, mk('p', 'ynb-hint', `変な物は、ほかの人が引いたら +${PRIZE}点・鍋に残ったら −${LEFT}点`), go);
    paint();
    if (!sent) setTimeout(send, Math.max(0, PUT_MS - since(key)));
  },

  renderEat(wrap, s, o, me, view) {
    const key = `ynb:eat:${s.seed}:${s.round}:${s.bite}`;
    if (s.phase === 'eat') { since(key); wrap.append(timeBar(key, EAT_MS)); }
    const box = mk('div', 'ynb-act');
    wrap.append(box);
    this.fillEat(box, s, o, me, view, key);
  },

  // 皿とボタン（あーんの相手を選ぶときは名前のボタンに替わる）
  fillEat(box, s, o, me, view, key) {
    actNow = () => { box.replaceChildren(); this.fillEat(box, s, o, me, view, key); };
    const targets = me === null ? [] : aanTargets(s, me);
    const open = targets.length > 0 && aanOpen === `${key}:${me}` && s.picks[me] === null;
    if (view !== null && !open) {
      const plate = mk('div', `ynb-plate${s.out[view] === 'bust' ? ' bust' : ''}`);
      const mine = s.taken.filter((x) => eaterOf(x) === view);
      plate.append(mk('span', 'ynb-pl', me === null ? `${o.names[view]}の皿` : 'あなたの皿'));
      const list = mk('span', 'ynb-ate');
      mine.forEach((x) => list.append(itemPic(x.k, 34)));
      plate.append(list, mk('b', '', s.out[view] === 'bust' ? 'アウト' : `${s.bank[view]}点`));
      box.append(plate);
    }
    if (me === null) return;
    const row = mk('div', 'ynb-btns');
    const can = this.canAct(s, me) && o.canMove;
    const mk2 = (cls, text, sub, go, to) => {
      const b = mk('button', `btn ${cls}`);
      b.type = 'button';
      b.append(mk('b', '', text), mk('small', '', sub));
      b.disabled = !can;
      if (s.phase === 'eat' && s.picks[me] === go && (s.feeds?.[me] ?? undefined) === to) b.classList.add('chosen');
      tapUp(b, () => { row.querySelectorAll('button').forEach((x) => { x.disabled = true; }); b.classList.add('chosen'); o.onMove({ t: 'eat', r: s.round, k: s.bite, go, ...(to !== undefined && { to }) }); });
      return b;
    };
    if (open) {
      row.className = `ynb-to-l${targets.length > 5 ? ' many' : ''}`;
      for (const q of targets) {
        const b = mk2('secondary ynb-to', o.names[q], `${targets.length > 5 ? '' : 'この回 '}${s.bank[q]}点`, true, q);
        b.setAttribute('aria-label', `${o.names[q]}にあーんする`);
        row.append(b);
      }
      const back = mk('button', 'btn secondary ynb-back', 'やめる');
      back.type = 'button';
      tapUp(back, () => { aanOpen = ''; actNow(); });
      row.append(back);
    } else if (s.out[me] === null) {
      const smell = s.phase === 'eat' && s.nosed ? smellOf(s, me) : null; // かいだ結果（自分の画面にだけ出す）
      row.append(mk2(`ynb-more${smell === null ? '' : smell ? ' smelt bad' : ' smelt'}`, 'もう1口', smell === null ? '変な物なら0点' : smell ? '👃 変な物' : '👃 食べ物', true));
      if (targets.length) {
        const to = s.feeds[me];
        const b = mk('button', `btn ynb-feed${to !== null ? ' chosen' : ''}`);
        b.type = 'button';
        b.append(mk('b', '', '🥢あーん'), mk('small', '', to !== null ? `${o.names[to]}へ` : '1局に1回'));
        b.disabled = !can;
        tapUp(b, () => { aanOpen = `${key}:${me}`; actNow(); });
        row.append(b);
        row.classList.add('three');
      }
      row.append(mk2('secondary ynb-stop', 'ごちそうさま', `${s.bank[me]}点をもらう`, false));
    } else row.append(mk('p', 'cc-log', s.out[me] === 'bust' ? 'この回はここまで。みんなを見守ろう' : `ごちそうさま。${s.bank[me]}点を確保した`));
    box.append(row);
    // においをかぐ（結果は「もう1口」のボタンに出る）
    if (open || s.phase !== 'eat' || !s.nosed) return;
    if (smellOf(s, me) === null && canSmell(s, me)) {
      const b = mk('button', 'btn secondary ynb-nose', '👃 においをかぐ（1局に1回）');
      b.type = 'button';
      b.disabled = !can;
      tapUp(b, () => { b.disabled = true; o.onMove({ t: 'smell', r: s.round, k: s.bite }); });
      box.append(b);
    }
  },

  renderShown(wrap, s, o, colors) {
    const { gain, left } = s.last;
    const box = mk('div', 'ynb-table');
    box.append(mk('div', 'ynb-th', `${s.round + 1}回目の鍋`));
    const order = s.pts.map((_, p) => p).sort((a, b) => gain[b] - gain[a] || a - b);
    for (const p of order) {
      const row = mk('div', `ynb-row${p === o.me ? ' me' : ''}`);
      row.style.setProperty('--seat', colors[p]);
      const ate = mk('span', `ynb-ate${s.out[p] === 'bust' ? ' bust' : ''}`);
      s.taken.filter((x) => eaterOf(x) === p).forEach((x) => ate.append(itemPic(x.k, 28)));
      const more = mk('span', 'ynb-more2');
      if (s.prize[p]) more.append(mk('span', 'plus', `わな +${s.prize[p]}`));
      if (left[p]) more.append(mk('span', 'minus', `残り −${left[p]}`));
      row.append(mk('span', 'ynb-name', p === o.me && !o.watching ? 'あなた' : o.names[p]), ate, more, mk('b', gain[p] < 0 ? 'neg' : '', gain[p] > 0 ? `+${gain[p]}` : gain[p] < 0 ? `−${-gain[p]}` : '0'));
      box.append(row);
    }
    wrap.append(box);
    const put = mk('div', 'ynb-table');
    put.append(mk('div', 'ynb-th', 'みんなが入れた具'));
    const list = mk('div', `ynb-ends${s.n > 6 ? ' two' : ''}`);
    const nameOf = (p) => (p === o.me && !o.watching ? 'あなた' : o.names[p]);
    const fates = s.pts.map((_, p) => ({ p, ...fateOf(s, p) })).sort((a, b) => (b.pt !== 0) - (a.pt !== 0) || b.pt - a.pt || a.p - b.p);
    for (const f of fates) {
      const row = mk('div', `ynb-end${f.pt ? ' hot' : ''}`);
      row.style.setProperty('--seat', colors[f.p]);
      const txt = mk('span', 'ynb-end-t');
      txt.append(mk('b', '', nameOf(f.p)), mk('small', '', `→ ${f.eater === null ? '鍋に残った' : f.eater === f.p ? '自分で食べた' : `${nameOf(f.eater)}${s.n > 6 ? '' : 'が食べた'}`}`)); // 2列のときは狭いので名前だけ
      row.append(itemPic(f.k, 28), txt);
      if (f.pt) row.append(mk('b', `ynb-end-p ${f.pt > 0 ? 'plus' : 'minus'}`, f.pt > 0 ? `+${f.pt}` : `−${-f.pt}`));
      list.append(row);
    }
    put.append(list);
    wrap.append(put);
  },
};
