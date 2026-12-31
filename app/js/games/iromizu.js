// 色水づくり。赤・黄・青・白の絵の具を1滴ずつ水に落として、お手本の色を作る。いちばん近い色を作った人が高い点。2〜10人・足りない分は CPU（弱め）。
// 2026-11-10 本人の決定（Claude が出した12の新しいゲームの案から本人が選んだ。分かれ目は Claude の推奨を本人が承認）:
//   - 絵の具は1滴ずつ足す（色が混ざっていく様子を見せる。足しすぎたら戻せない）。戻せないが「水を捨てて最初から」はできる。
//   - 制限時間のうちに、いちばん近い色を作った人が点。5回戦。
// Claude の判断:
//   - 混ぜ方: 赤・黄・青の滴の数の割合を、絵の具の混ざり方に近い表（RYB の8つの角の色。Gossett と Chen の値）で色にし、白の滴の割合だけ白へ寄せる。
//     数ではなく割合で決まる（赤2・黄1 と 赤4・黄2 は同じ色）。何も落としていないときは「水」の色。
//   - 近さは、人の目の感じ方に近い色の差（CIE Lab の ΔE76）で比べ、100 − 差 を「近さ ◯%」で見せる（0% より下は 0%）。
//     比べるときは差を 0.01 に丸める（端末で末尾が違っても順位が変わらないように）。
//   - 点は近い順に 3・2・1点（同じ近さは同じ点。1滴も落としていない人は0点）。
//   - 1回の制限時間は30秒（自分の画面で30秒たったらボタンを押せなくする。inTime）。「これで決定」を押すとそれ以上落とせない。全員が決めたら0.8秒で締め切る。結果を見せる間は4秒。
//   - お手本は種から「作れる色」を作る（1回目は2色、2回目からは2〜3色、ときどき白も入る。1色は1〜4滴）。1人30滴まで。
//   - 詳細設定「回数」（鍵は rounds）: 3・5（最初）・8回。おまかせでは抽選しない（KEEP_KEYS の rounds）。
//   - ほかの人の色は、その回の結果まで見せない（まねできないように。例外は下の39回目のお手本の人）。決めたかどうか（✔）だけ見せる。
//   - CPU はお手本の作り方を少しずらした作り方（色ごとに半分の見込みで ±1滴）を、1.5秒から0.5〜0.9秒おきに1滴ずつ落として決める。
// 2026-11-10 の38回目の案「伝統色のお手本」（本人が選んだ。分かれ目は Claude の判断）:
//   - お手本の色に、いちばん近い日本の伝統色の名前と読みを添える（TRAD_COLORS から、色の差 gapOf がいちばん小さいもの）。お手本の作り方は変えない。
//     名前は見た目の添え物で、点には関わらない。詳細設定にせず、いつも出す。結果のふりかえりにも出す。
//   - 色の値は、和色の色見本としてよく使われる値を Claude が書いたもの（色見本によって少し違う。目安）。作れる色（赤・黄・青・白の混ざり）の
//     まわりにまんべんなく名前があるよう、赤み・黄み・緑・青・紫・茶・淡い色から選んだ。
// 詳細設定「みんながお手本」（2026-12-28 の64回目の案。本人が選んだ。鍵 author（一筆書きの「問題を描く」と同じ）。最初はなし。分かれ目は Claude の判断）:
//   - 始めに全員が好きな色を1つ作り（30秒・10滴まで・2色以上）、それが順番にほかの人へのお手本になる。1人1回ずつなので「回数」は使わない。出す順はくじ。
//   - 2色以上まぜないまま時間が来た人の分は、くじで作ったお手本にする（出した人はその人のまま）。
//   - お手本を作った人は、その回は作らない。ほかの人のうち近さ90%に届かなかった人の数だけ点（3点まで）。ほかの人の点は今までと同じ。
//   - 2人のときは相手が1人しかいないので、近さ90%以上なら作った人に3点、届かなければお手本の人に3点。
//   - ありのときだけ場面 make と、局面の authors（何回目がだれの色か。作り終わるまで null）を持つ。targets は作り終わるまで空。
//     作る場面の手は、いつもの手の r を -1 にしたもの（q が -1 のまま mix・ops・acts・done を使う）。
// UI・UX の39回目（2026-12-28。本人の答え「おすすめ6つを作る」のうちの2つ。分かれ目は Claude の判断）:
//   - みんながお手本で、お手本の人の画面だけに、作っている人の色水をその場で見せる（決めた人は ✔）。作る人と観戦の人には今までどおり見せない（まねできないように）。
//   - みんながお手本の結果で、近さが90%に届いたかを「まねた」「ちがう」の判子で出し、お手本の下に、まねできない人の数とお手本の人の点を出す。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next …
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'drop', r: 何回目, c: 絵の具（0 赤・1 黄・2 青・3 白）, k: その人のその回の何手目 } /
//     { p, t: 'reset', r, k } / { p, t: 'ok', r, k }（k は同じ手が2回届いたときに2回目を弾くため）
// 自分の操作は端末の中の一覧（loc.ops）に持ち、k はその長さから付け、局面に入っていない分は0.5秒ごとに k の順で送り直す（2026-12-23 の点検。
// 前は k を届いた局面から付けたので、送った滴がまだ入っていないホストの一覧が届くと次の滴が同じ k になり、ゲストの滴が消えた）。局面の ops は読み込み直したときに一覧を作り直すため

import { mulberry32, shuffle, tapUp, esc } from './util.js';
import { scoreChips, since, leaders, winnersText, timeBar, cpuAt, fitInView } from './party.js';

export const PAINTS = [['赤', '#d8312f'], ['黄', '#f2c81c'], ['青', '#2861b8'], ['白', '#ffffff']];
const ROUNDS = [[3, '3回'], [5, '5回'], [8, '8回']];
const roundsOf = (r) => (ROUNDS.some(([v]) => v === Number(r?.rounds)) ? Number(r.rounds) : 5);
export const LIMIT = 30000;
const READY_MS = 3000;
const SHOWN_MS = 4000;
const GRACE_MS = 800;
export const MAX_DROPS = 30;
export const MAKE_DROPS = 10; // みんながお手本: お手本に使える滴
const HIT = 90; // 近さがこれに届けば「作れた」（画面に出る％と同じ数で比べる）
const maxDrops = (s) => (s.phase === 'make' ? MAKE_DROPS : MAX_DROPS);
const kinds = (m) => m.filter((v) => v > 0).length;
const okMix = (s, m) => (s.phase === 'make' ? kinds(m) >= 2 : kinds(m) >= 1); // 「これで決定」を押せるか
const PTS = [3, 2, 1];
const WATER = [0.88, 0.94, 1];

// RYB の角の色（0〜1 の RGB）。順は [赤][黄][青] の 0/1
const RYB = {
  '000': [1, 1, 1], '100': [1, 0, 0], '010': [1, 1, 0], '001': [0.163, 0.373, 0.6],
  '110': [1, 0.5, 0], '101': [0.5, 0, 0.5], '011': [0, 0.66, 0.2], '111': [0.2, 0.094, 0],
};
// 滴の数 [赤, 黄, 青, 白] → 色（0〜1 の RGB）
export function mixColor(m) {
  const [r, y, b, w] = m;
  const pig = Math.max(r, y, b);
  if (pig === 0) return w > 0 ? [1, 1, 1] : WATER.slice();
  const t = [r / pig, y / pig, b / pig];
  const out = [0, 0, 0];
  for (const key of Object.keys(RYB)) {
    const wt = [...key].reduce((a, ch, i) => a * (ch === '1' ? t[i] : 1 - t[i]), 1);
    for (let k = 0; k < 3; k++) out[k] += RYB[key][k] * wt;
  }
  const wf = w / (r + y + b + w);
  return out.map((v) => v + (1 - v) * wf * 0.85);
}
function lab([R, G, B]) {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [lin(R), lin(G), lin(B)];
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
// 色の差（0.01 に丸めた ΔE76 を100倍した整数）
export function gapOf(a, b) {
  const [l1, a1, b1] = lab(a), [l2, a2, b2] = lab(b);
  return Math.round(Math.hypot(l1 - l2, a1 - a2, b1 - b2) * 100);
}
export const closeness = (gap) => Math.max(0, Math.round(100 - gap / 100));

// 日本の伝統色 [名前, 読み, 色]
export const TRAD_COLORS = [
  ['桜色', 'さくらいろ', '#fef4f4'], ['撫子色', 'なでしこいろ', '#eebbcb'], ['桃色', 'ももいろ', '#f09199'], ['珊瑚色', 'さんごいろ', '#f5b1aa'],
  ['紅梅色', 'こうばいいろ', '#f2a0a1'], ['薔薇色', 'ばらいろ', '#e9546b'], ['茜色', 'あかねいろ', '#b7282e'], ['臙脂色', 'えんじいろ', '#b94047'],
  ['朱色', 'しゅいろ', '#eb6101'], ['柿色', 'かきいろ', '#ed6d3d'], ['橙色', 'だいだいいろ', '#ee7800'], ['杏色', 'あんずいろ', '#f7b977'],
  ['山吹色', 'やまぶきいろ', '#f8b500'], ['卵色', 'たまごいろ', '#fcd575'], ['菜の花色', 'なのはないろ', '#ffec47'], ['刈安色', 'かりやすいろ', '#f5e56b'],
  ['黄土色', 'おうどいろ', '#c39143'], ['芥子色', 'からしいろ', '#d0af4c'], ['鶯色', 'うぐいすいろ', '#928c36'], ['抹茶色', 'まっちゃいろ', '#c5c56a'],
  ['若草色', 'わかくさいろ', '#c3d825'], ['萌黄色', 'もえぎいろ', '#aacf53'], ['若竹色', 'わかたけいろ', '#68be8d'], ['緑青色', 'ろくしょういろ', '#47885e'],
  ['常磐色', 'ときわいろ', '#007b43'], ['千歳緑', 'ちとせみどり', '#316745'], ['青竹色', 'あおたけいろ', '#7ebea5'], ['浅葱色', 'あさぎいろ', '#00a3af'],
  ['水色', 'みずいろ', '#bce2e8'], ['空色', 'そらいろ', '#a0d8ef'], ['露草色', 'つゆくさいろ', '#38a1db'], ['縹色', 'はなだいろ', '#2792c3'],
  ['瑠璃色', 'るりいろ', '#1e50a2'], ['群青色', 'ぐんじょういろ', '#4c6cb3'], ['藍色', 'あいいろ', '#165e83'], ['紺色', 'こんいろ', '#223a70'],
  ['藤色', 'ふじいろ', '#bbbcde'], ['菫色', 'すみれいろ', '#7058a3'], ['桔梗色', 'ききょういろ', '#5654a2'], ['江戸紫', 'えどむらさき', '#745399'],
  ['牡丹色', 'ぼたんいろ', '#e7609e'], ['葡萄色', 'えびいろ', '#522f60'], ['小豆色', 'あずきいろ', '#96514d'], ['栗色', 'くりいろ', '#762f07'],
  ['茶色', 'ちゃいろ', '#965042'], ['焦茶', 'こげちゃ', '#6f4b3e'], ['枯草色', 'かれくさいろ', '#e4dc8a'], ['鼠色', 'ねずみいろ', '#949495'],
];
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const TRAD_RGB = TRAD_COLORS.map(([, , h]) => hexRgb(h));
// 色（0〜1 の RGB）にいちばん近い伝統色 [名前, 読み]
export function tradName(rgb) {
  let best = 0, bg = Infinity;
  TRAD_RGB.forEach((c, i) => { const g = gapOf(rgb, c); if (g < bg) { bg = g; best = i; } });
  return TRAD_COLORS[best].slice(0, 2);
}
const tradLabel = (m) => { const [n, y] = tradName(mixColor(m)); return `<span class="im-trad">${n}</span><span class="im-trad-y">${y}</span>`; };
// この端末の画面でその回が始まってから30秒たっていないか（落とす・捨てる・決定を受け付けるか）
export const inTime = (key) => since(key) < LIMIT;
const css = (c) => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255)).join(',')})`;

// お手本の作り方（何回目か q から）
export function makeTargets(k, seed) {
  const rnd = mulberry32((seed ^ 0x1b873593) >>> 0);
  return Array.from({ length: k }, (_, q) => {
    for (;;) {
      const use = shuffle([0, 1, 2], rnd).slice(0, q === 0 ? 2 : 2 + Math.floor(rnd() * 2));
      const m = [0, 0, 0, 0];
      for (const c of use) m[c] = 1 + Math.floor(rnd() * 4);
      if (q > 0 && rnd() < 0.4) m[3] = 1 + Math.floor(rnd() * 3);
      // 1色だけと見分けにくい色・暗すぎる色は作り直す
      const col = mixColor(m);
      if (lab(col)[0] < 22) continue;
      if ([0, 1, 2].some((c) => gapOf(col, mixColor([0, 1, 2, 3].map((i) => (i === c ? 1 : 0)))) < 2200)) continue;
      return m;
    }
  });
}

const clone = (s) => ({ ...s, mix: s.mix.map((m) => m.slice()), acts: s.acts.slice(), ops: s.ops.map((x) => x.slice()), done: s.done.slice(), scores: s.scores.slice() });
const cpuPlan = new Map();
const shown = new Map(); // 色が変わる動きのため、前に描いた色を覚える
let watched = { key: null, col: [] }; // お手本の人が見る、ほかの人の前に描いた色
const copied = (gap) => gap !== null && closeness(gap) >= HIT; // お手本をまねできたか
// 操作の一覧（絵の具の番号・'reset'・'ok'）→ 滴の数
export const mixOf = (ops) => ops.reduce((m, x) => (x === 'reset' ? [0, 0, 0, 0] : x === 'ok' ? m : m.map((v, c) => v + (c === x ? 1 : 0))), [0, 0, 0, 0]);
// 端末の一覧 mine と、届いた局面の一覧 got。got が mine の途中までなら、まだ届いていないだけなので mine のまま。違っていれば局面に合わせる（席を CPU が代わりに打ったあと など）
export const joinOps = (mine, got) => (got.length <= mine.length && got.every((x, i) => x === mine[i]) ? mine : got.slice());
const moveOf = (x, r, k) => (typeof x === 'number' ? { t: 'drop', r, c: x, k } : { t: x, r, k });
let fitKey = null; // 低い画面で、絵の具のボタンまでページを送った回（1回に1度だけ）
let loc = null; // この端末の操作 { key, ops, timer, s, me, o, wrap }（s から後は最後に描いたもの）
const waiting = (L) => L.ops.length > L.s.ops[L.me].length;
function sendOwn(L) {
  const { s, me, o, ops } = L;
  if ((s.phase === 'open' || s.phase === 'make') && o.canMove) for (let k = s.ops[me].length; k < ops.length; k++) o.onMove(moveOf(ops[k], s.q, k));
}
function resendLater(L) {
  if (L.timer || !waiting(L)) return;
  L.timer = setTimeout(() => {
    L.timer = 0;
    if (loc !== L || !L.wrap.isConnected) return;
    sendOwn(L);
    resendLater(L);
  }, 500);
}
const drops = new Map(); // 自分が落とした滴（描き直しても落ちる動きを続ける）

function beaker(color, total, { label = '', cls = '', from = null, drop = null } = {}) {
  const b = document.createElement('div');
  b.className = 'im-glass ' + cls;
  const liq = document.createElement('div');
  liq.className = 'im-liquid';
  liq.style.height = `${Math.min(92, 34 + total * 2)}%`;
  liq.style.background = from ?? color;
  if (from && from !== color) requestAnimationFrame(() => requestAnimationFrame(() => { liq.style.background = color; }));
  b.append(liq);
  if (drop) {
    const d = document.createElement('div');
    d.className = 'im-drop';
    d.style.background = drop.color;
    d.style.animationDelay = `-${drop.t}ms`;
    b.append(d);
  }
  const wrap = document.createElement('div');
  wrap.className = 'im-cup';
  wrap.append(b);
  if (label) wrap.append(Object.assign(document.createElement('div'), { className: 'im-label', innerHTML: label }));
  return wrap;
}

// 新しい回（作る場面も）の始め
function fresh(s, phase) {
  s.phase = phase;
  s.mix = Array.from({ length: s.n }, () => [0, 0, 0, 0]);
  s.acts = Array(s.n).fill(0);
  s.ops = Array.from({ length: s.n }, () => []);
  s.done = Array(s.n).fill(false);
  if (phase === 'open' && s.authors) s.done[s.authors[s.q]] = true; // お手本を作った人は作らない
  return s;
}

export default {
  id: 'iromizu',
  name: '色水づくり',
  icon: '🧪',
  desc: '絵の具を1滴ずつ落として、お手本の色を作る。いちばん近い色を作った人が点',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'rounds', label: '回数', desc: '1回の対局で作る色の数', def: 5, choices: ROUNDS },
    { key: 'author', label: 'みんながお手本', desc: '始めに全員が好きな色を作り、それが順番にほかの人へのお手本になる（1人1回。「回数」は使わない）。近い色を作れなかった人の数だけ、お手本の人にも点', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { rounds: 5, ...rules };
    if (r.author !== 'on') delete r.author; // なしのときは局面の形を今までと同じにする
    return {
      n, seed, rules: r, targets: r.author ? [] : makeTargets(roundsOf(r), seed), q: -1, phase: 'ready', ...(r.author && { authors: null }),
      mix: Array.from({ length: n }, () => [0, 0, 0, 0]), acts: Array(n).fill(0), ops: Array.from({ length: n }, () => []), done: Array(n).fill(false),
      scores: Array(n).fill(0), last: null, log: [], step: 0,
    };
  },

  turn() { return null; },
  canAct(s, p) { return (s.phase === 'open' || s.phase === 'make') && !s.done[p]; },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) { return s.phase === 'ready' ? 'まもなく始まります…' : s.phase === 'make' ? 'お手本の色を作ろう' : `${s.q + 1}回目 / ${s.targets.length}`; },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' ? 'question' : m.t === 'close' ? 'call' : null;
    if (m.p !== me) return null;
    return m.t === 'drop' ? 'pop' : m.t === 'ok' ? 'chip' : null;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open' || s.phase === 'make') {
      if (s.done.every(Boolean)) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'open' + s.q, ms: LIMIT + 800, move: { t: 'close' } };
    }
    if (s.phase === 'shown') return { key: 'shown' + s.q, ms: SHOWN_MS, move: { t: 'next' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t === 'next' && (s0.phase === 'ready' || s0.phase === 'shown')) {
        const s = clone(s0);
        s.step += 1;
        if (s.authors === null) return fresh(s, 'make');
        if (s.q + 1 >= s.targets.length) { s.phase = 'end'; return s; }
        s.q += 1;
        return fresh(s, 'open');
      }
      if (m.t === 'close' && s0.phase === 'make') {
        const s = clone(s0);
        s.step += 1;
        const spare = makeTargets(s.n, s.seed);
        s.authors = shuffle(s.mix.map((_, p) => p), mulberry32((s.seed ^ 0x51ed27) >>> 0));
        s.targets = s.authors.map((p) => (okMix(s0, s0.mix[p]) ? s0.mix[p].slice() : spare[p]));
        s.q = 0;
        return fresh(s, 'open');
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const goal = mixColor(s.targets[s.q]);
        const gaps = s.mix.map((x) => (x.some((v) => v > 0) ? gapOf(mixColor(x), goal) : null));
        // 自分より近い人の数が順位（同じ近さは同じ順位）
        const pts = gaps.map((g) => (g === null ? 0 : PTS[gaps.filter((h) => h !== null && h < g).length] ?? 0));
        const by = s.authors ? s.authors[s.q] : null;
        if (by !== null) {
          const miss = gaps.filter((g, p) => p !== by && !copied(g)).length;
          if (s.n === 2) { pts[1 - by] = miss ? 0 : 3; pts[by] = miss ? 3 : 0; } else pts[by] = Math.min(3, miss);
        }
        pts.forEach((v, p) => { s.scores[p] += v; });
        s.last = { gaps, pts, mix: s.mix.map((x) => x.slice()), ...(by !== null && { by }) };
        s.log = [...s0.log, s.last];
        return s;
      }
      return null;
    }
    if (!['drop', 'reset', 'ok'].includes(m.t) || m.r !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || !this.canAct(s0, m.p) || m.k !== s0.acts[m.p]) return null;
    const cur = s0.mix[m.p];
    if (m.t === 'drop' && (!Number.isInteger(m.c) || m.c < 0 || m.c > 3 || cur.reduce((a, v) => a + v, 0) >= maxDrops(s0))) return null;
    if (m.t === 'ok' && s0.phase === 'make' && !okMix(s0, cur)) return null;
    const s = clone(s0);
    s.step += 1;
    s.acts[m.p] += 1;
    s.ops[m.p].push(m.t === 'drop' ? m.c : m.t);
    if (m.t === 'drop') s.mix[m.p][m.c] += 1;
    else if (m.t === 'reset') s.mix[m.p] = [0, 0, 0, 0];
    else s.done[m.p] = true;
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' || s.phase === 'make' ? 150 : 500; },
  cpu(s, p, rules, took) {
    if (!this.canAct(s, p)) return null;
    const key = `iromizu:${s.seed}:${s.q}`;
    let plan = cpuPlan.get(key + ':' + p);
    if (!plan) {
      const make = s.phase === 'make' ? shuffle([0, 1, 2], Math.random) : null; // 作る場面: 2色を1〜4滴、ときどき白も
      const want = make ? [0, 1, 2, 3].map((c) => (c === make[0] || c === make[1] ? 1 + Math.floor(Math.random() * 4) : c === 3 && Math.random() < 0.4 ? 1 : 0)) : s.targets[s.q].map((v) => Math.max(0, v + (Math.random() < 0.5 ? (Math.random() < 0.5 ? -1 : 1) : 0)));
      if (want.every((v, i) => i === 3 || v === 0)) want[0] = 1;
      const seq = shuffle(want.flatMap((v, c) => Array(v).fill(c)), Math.random);
      let at = 1500;
      plan = { steps: seq.map((c) => ({ c, at: (at += 500 + Math.random() * 400) })), okAt: at + 600 };
      cpuPlan.set(key + ':' + p, plan);
      if (cpuPlan.size > 200) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    const t = since(key);
    const k = s.acts[p];
    if (s.phase === 'make' && k > 0) { // 人の席を途中から代わったときも、必ず決定まで行けるように
      const m = s.mix[p], sum = m.reduce((a, v) => a + v, 0);
      if (k >= plan.steps.length || sum >= MAKE_DROPS) {
        if (t < cpuAt(key, took, plan.okAt)) return null;
        return okMix(s, m) ? { t: 'ok', r: s.q, k } : sum >= MAKE_DROPS ? { t: 'reset', r: s.q, k } : { t: 'drop', r: s.q, c: m.findIndex((v) => v === 0), k };
      }
    }
    if (k < plan.steps.length) return t >= cpuAt(key, took, plan.steps[k].at) ? { t: 'drop', r: s.q, c: plan.steps[k].c, k } : null;
    return t >= cpuAt(key, took, plan.okAt) ? { t: 'ok', r: s.q, k } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const key = `iromizu:${s.seed}:${s.q}`;
    const mk = `${key}:${me}`;
    const making = s.phase === 'make';
    const by = s.authors && s.q >= 0 ? s.authors[s.q] : null; // この回のお手本を作った人
    const nameOf = (p) => (p === me ? 'あなた' : o.names[p]);
    const own = (s.phase === 'open' || making) && me !== null && me !== by;
    if (own) {
      if (loc?.key !== mk) loc = { key: mk, ops: [], timer: 0 };
      loc.ops = joinOps(loc.ops, s.ops[me]);
    }
    const myDone = own && loc.ops.at(-1) === 'ok';
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const extra = (p) => {
      if (p === by && (s.phase === 'open' || s.phase === 'shown')) return `<span class="im-by">お手本${s.phase === 'shown' && s.last?.pts[p] ? ` +${s.last.pts[p]}` : ''}</span>`;
      if (s.phase === 'open' || making) return s.done[p] || (p === me && myDone) ? '<span class="pt-ok">✔</span>' : '';
      if (s.phase !== 'shown' || !s.last) return '';
      const g = s.last.gaps[p];
      return g === null ? '<span class="pt-ng">―</span>' : `<span class="pt-ok">${closeness(g)}% +${s.last.pts[p]}</span>`;
    };
    root.innerHTML = '';
    root.className = 'board im';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    root.append(wrap);
    wrap.append(scoreChips(o, s.scores, { won, extra, steady: true }));
    if (s.phase === 'ready') {
      wrap.insertAdjacentHTML('beforeend', `<div class="kj-card"><div class="kj-word small">よーい…</div><div class="kj-sub">${s.authors === null ? `まず全員が好きな色を1つ作る。それがほかの人へのお手本になる・全${s.n}回` : `絵の具を1滴ずつ落として、お手本と同じ色を作ろう・全${s.targets.length}回`}</div></div>`);
      return;
    }
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    const row = document.createElement('div');
    row.className = 'im-row' + (making ? ' make' : '');
    if (!making) row.append(beaker(css(mixColor(s.targets[s.q])), by !== null ? 8 : s.targets[s.q].reduce((a, v) => a + v, 0), { label: `${by !== null ? `${esc(nameOf(by))}の` : ''}お手本${tradLabel(s.targets[s.q])}`, cls: 'goal' })); // みんながお手本では、水の高さで滴の数が分からないように同じ高さにする
    if (s.phase === 'open' || making) {
      since(key);
      wrap.append(timeBar(key, LIMIT));
      if (own) {
        Object.assign(loc, { s, me, o, wrap });
        resendLater(loc);
        const m = mixOf(loc.ops);
        const col = css(mixColor(m));
        const from = shown.get(mk) ?? col;
        shown.set(mk, col);
        if (shown.size > 60) shown.delete(shown.keys().next().value);
        const dr = drops.get(mk);
        const dt = dr ? performance.now() - dr.at : Infinity;
        row.append(beaker(col, m.reduce((a, v) => a + v, 0), {
          label: m.some((v) => v > 0) ? PAINTS.map(([n], c) => (m[c] ? `${n}${m[c]}` : '')).filter(Boolean).join('・') + (making ? tradLabel(m) : '') : '水だけ',
          cls: 'mine', from, drop: dt < 500 ? { color: dr.color, t: Math.round(dt) } : null,
        }));
      }
      wrap.append(row);
      if (own && o.canMove && !myDone) {
        const pad = document.createElement('div');
        pad.className = 'im-pad';
        const total = mixOf(loc.ops).reduce((a, v) => a + v, 0);
        // 30秒を過ぎたら押しても送らない（ホストの締め切りは通信の遅れを見込んで0.8秒あとなので、その間に色を変えられた。2026-11-10 の Codex の点検）
        const L = loc;
        // 受け付けるかは、ボタンの作り直しでなく操作の一覧で見る（2本の指を重ねて続けて押すと、2本目が触れたのは描き直す前のボタンなので、1つの描き直しにつき1回に絞ると捨てられた）。
        // 局面が弾く操作は一覧に入れない（一覧に残ると、そのあとの操作も通らなくなる）
        const send = (x) => {
          const n = mixOf(L.ops).reduce((a, v) => a + v, 0);
          if (loc !== L || !inTime(key) || L.ops.at(-1) === 'ok' || (typeof x === 'number' ? n >= maxDrops(s) : x === 'ok' ? !okMix(s, mixOf(L.ops)) : n === 0)) return;
          if (typeof x === 'number') drops.set(mk, { color: PAINTS[x][1], at: performance.now() });
          L.ops = [...L.ops, x];
          sendOwn(L);
          resendLater(L);
        };
        PAINTS.forEach(([name, color], c) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'im-paint';
          b.style.setProperty('--paint', color);
          b.innerHTML = `<span class="im-blob"></span><span>${name}</span>`;
          b.disabled = total >= maxDrops(s);
          tapUp(b, () => send(c)); // 押した瞬間にしない（ページを送ろうと指を置いただけで、戻せない1滴が落ちた。下の2つも同じ）
          pad.append(b);
        });
        wrap.append(pad);
        const act = document.createElement('div');
        act.className = 'cc-actions';
        const reset = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: '🗑 水を捨てて最初から' });
        reset.disabled = total === 0;
        tapUp(reset, () => send('reset'));
        const ok = Object.assign(document.createElement('button'), { type: 'button', className: 'btn primary', textContent: making ? 'お手本にする' : 'これで決定' });
        ok.disabled = !okMix(s, mixOf(loc.ops));
        tapUp(ok, () => send('ok'));
        act.append(reset, ok);
        wrap.append(act);
        if (fitKey !== mk) { fitKey = mk; fitInView(row, act); }
        const off = () => [...pad.querySelectorAll('button'), reset, ok].forEach((b) => { b.disabled = true; });
        if (!inTime(key)) off();
        else setTimeout(off, LIMIT - since(key));
      }
      if (me !== null && me === by) wrap.append(this.others(s, o, by, key));
      const note = document.createElement('p');
      note.className = 'cc-log';
      note.textContent = me === null ? '観戦中' : me === by ? 'あなたのお手本です。まねできない人がいたら点になります' : making && !myDone ? `2色以上まぜて、まねしにくい色を作ろう（あと${MAKE_DROPS - mixOf(loc.ops).reduce((a, v) => a + v, 0)}滴）` : myDone ? '決定しました。みんなを待っています…' : '1滴ずつ落として混ぜよう（落とした滴は戻せません）';
      wrap.append(note);
      return;
    }
    // 結果: 全員のコップを近い順に並べる
    if (by !== null) {
      const miss = s.last.gaps.filter((g, p) => p !== by && !copied(g)).length;
      row.firstChild.insertAdjacentHTML('beforeend', `<div class="im-why">${miss ? `まねできない人 ${miss}人` : '全員がまねできた'} → <b>+${s.last.pts[by]}点</b></div>`);
    }
    wrap.append(row);
    const list = document.createElement('div');
    list.className = 'im-all';
    const order = [...Array(s.n).keys()].sort((a, b) => (s.last.gaps[a] ?? 1e9) - (s.last.gaps[b] ?? 1e9) || a - b);
    for (const p of order) {
      if (p === by) continue; // お手本の人は作っていない
      const g = s.last.gaps[p];
      const m = s.last.mix[p];
      const who = p === me ? 'あなた' : o.names[p];
      const cup = beaker(css(mixColor(m)), m.reduce((a, v) => a + v, 0), { cls: p === me ? 'mine' : '' });
      const lab = document.createElement('div');
      lab.className = 'im-label';
      lab.textContent = `${who}・${g === null ? '―' : closeness(g) + '%'}`;
      cup.append(lab);
      if (by !== null) cup.insertAdjacentHTML('beforeend', `<span class="im-stamp${copied(g) ? '' : ' ng'}">${copied(g) ? 'まねた' : 'ちがう'}</span>`);
      list.append(cup);
    }
    wrap.append(list);
  },

  // お手本の人が待つ間に見る、作っている人の色水。1滴ごとに描き直されるので、前の色から変わる動きは watched が覚える
  others(s, o, by, key) {
    if (watched.key !== key) watched = { key, col: [] };
    const list = document.createElement('div');
    list.className = 'im-all';
    s.mix.forEach((m, p) => {
      if (p === by) return;
      const col = css(mixColor(m));
      list.append(beaker(col, m.reduce((a, v) => a + v, 0), { label: `${esc(o.names[p])}${s.done[p] ? ' ✔' : ''}`, from: watched.col[p] ?? col }));
      watched.col[p] = col;
    });
    return list;
  },

  review(s, me, o) {
    const box = document.createElement('details');
    box.className = 'kj-review mk-review';
    box.open = true;
    const sum = document.createElement('summary');
    sum.textContent = `📝 ふりかえり（全${s.log.length}回）`;
    const list = document.createElement('ol');
    list.className = 'im-review';
    s.log.forEach((x, q) => {
      const li = document.createElement('li');
      const t = s.targets[q];
      li.append(beaker(css(mixColor(t)), 10, { cls: 'small goal' }));
      const best = Math.min(...x.gaps.filter((g) => g !== null));
      const top = x.gaps.map((g, p) => (g !== null && g === best ? p : -1)).filter((p) => p >= 0);
      const info = document.createElement('span');
      info.className = 'mk-rv-who';
      info.textContent = `${x.by !== undefined ? `${x.by === me ? 'あなた' : o.names?.[x.by] ?? ''}のお手本・` : ''}${tradName(mixColor(t))[0]}・作り方 ${PAINTS.map(([n], c) => (t[c] ? `${n}${t[c]}` : '')).filter(Boolean).join('・')}`
        + (me !== null && x.gaps[me] !== null ? `・あなた ${closeness(x.gaps[me])}%` : '')
        + (top.length ? `・🥇${top.map((p) => (p === me ? 'あなた' : o.names?.[p] ?? '')).join('・')}` : '');
      li.append(info);
      list.append(li);
    });
    box.append(sum, list);
    return box;
  },
};
