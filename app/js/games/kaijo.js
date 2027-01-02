// 爆弾解除。全員に同じ爆弾が出る。説明書を読んで仕掛けを順に解き、早く解除した人ほど高い点。2〜10人・足りない分は CPU（弱め）。
// 2026-12-28 本人の決定（Claude が出した協力の案を、本人が「全員で対戦。はやく解いた人の点数が高い。」に直した）:
//   - 全員が同じ爆弾を同時に解く。自分の画面に爆弾と短い説明書が出て、条件に合う操作を自分で見つける。
//   - まちがえると自分の残り時間だけが減り、0になると爆発してその回は0点。
//   - 解除したときに残っていた秒数が、そのまま点。
// Claude の判断:
//   - 1回のまちがいで10秒減る。まちがえたあと0.6秒は押せない（二度押しで20秒減らないように）。解けて次の仕掛けに替わった直後の0.4秒も押せない（二度押しの2回目が、次の仕掛けのまちがいにならないように）。
//   - 仕掛けは4種類: 線（1本だけ切る）・ボタン（決まった回数押して決定）・記号（決まった順に押す）・スイッチ（上下をそろえて決定）。1つずつ出し、解けたら次へ。
//   - 説明書は爆弾ごとに種から作る（決まりを覚えて、読まずに解けないように）。線とボタンは「上から見て、最初に当てはまる行」に従うので、答えはいつも1つ。
//   - むずかしさ: やさしい（仕掛け2つ・60秒）・ふつう（最初。3つ・90秒）・むずかしい（4つ・120秒。線・記号・説明書の行も増える）。回数は 3（最初）・5・8回。
//   - だれかが解除しても締め切りは早めない（残り秒数が点なので、遅い人にも自分の時計が0になるまで点の機会がある）。全員が解除か爆発したら1.5秒で答えへ。
//   - 点は残りの秒数の切り上げ（時計に出ている数字と同じ）。
//   - CPU は仕掛け1つに 13〜22秒（やさしいは 11〜18秒）かけ、1つにつき4回に1回ほど1度まちがえる。どちらも種から決める。
// 詳細設定「時間をうばう」（2026-12-28 の64回目の案。本人が選んだ。鍵 steal。最初はなし。分かれ目は Claude の判断）:
//   - 爆弾ごとに、始まる前の8秒でねらう相手を1人決める（決めなければ次の席の人。2人のときは相手が決まっているので飛ばす）。仕掛けを1つ解くたびに、その人の残り時間を3秒うばって自分に足す。
//   - 相手がもう解除か爆発をしていたら、うばえない（自分にも足されない）。うばわれて0になった人は爆発する。
//   - 解除の手とうばう手が行き違って残りが0以下になっても、解除した人には1点は付ける（その人の画面では間に合っていたため）。
//   - だれがだれをねらったかは結果で見せる。解いている間は、うばわれた人の時計の横に、うばった人の名前が出る。
//   - ありのときだけ場面 aim と、局面の aim（席ごとの相手）・adj（席ごとの増えた・減ったミリ秒）を持つ。手: { p, t: 'aim', q, to } / { p: -1, t: 'go' }
// UI・UX の39回目（2026-12-28。本人の答え「おすすめ6つを作る」のうちの3つ。分かれ目は Claude の判断）:
//   - 解除か爆発をした人の画面（観戦の人も）に、ほかの人の小さな爆弾を並べる（minis）。残り秒は各自の画面で数える目安で、まちがい・うばった秒は届いた局面から引く。
//     自分が解いている間は出さない（画面が長くなり、気も散るため）。
//   - 結果に、1人1本の棒（使った秒・まちがい・残り＝点）を、点の多い順に出す（timeParts）。使った秒は、点とまちがいの数から逆に出す（局面に新しい欄は持たない）。
//     結果の見出しは「いちばん秒数を残したのは」にそろえた（まちがえると、いちばん早く解いた人が1位とは限らないため）。
//   - 説明書の線とボタンの行は、押すと線を引いて薄くできる（もう一度押すと戻る）。自分の画面だけで、送らない。印は loc.st.off が覚える。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next …（時計あわせと同じ）
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'at', q, k: 解いた仕掛けの数, x: まちがえた回数 } / { p, t: 'done', q, ms, x } / { p, t: 'boom', q, x }
//   at の k と x は通算の数で送る（同じ手が2回届いても2回目は弾ける）。ms は問題が出てから解除までの時間で、まちがいの分は入れない。

import { mulberry32, esc } from './util.js';
import { since, scoreChips, leaders, winnersText, timeBar, timeUp, cutName, cpuAt, cpuFrom, fitInView, fitOnce, renameEls } from './party.js';
import { play } from '../sound.js';

const READY_MS = 3000;
const SHOWN_MS = 6500;
const GRACE_MS = 1500;
const MIN_MS = 800; // これより速い手は弾く
const LOCK_MS = 600;
const NEXT_MS = 400; // 解けて次の仕掛けに替わった直後に押せない間（二度押しの2回目が、次の仕掛けの線を切らないように）
export const MISS_MS = 10000;
const ROUNDS = [[3, '3回'], [5, '5回'], [8, '8回']];
const LEVELS = [['easy', 'やさしい（仕掛け2つ・60秒）'], ['normal', 'ふつう（仕掛け3つ・90秒）'], ['hard', 'むずかしい（仕掛け4つ・120秒）']];
const SPEC = {
  easy: { mods: 2, limit: 60000, wires: 4, rules: 2, cols: 1, colLen: 6, sw: 3, flip: false, cpu: [11000, 18000] },
  normal: { mods: 3, limit: 90000, wires: 5, rules: 3, cols: 2, colLen: 6, sw: 4, flip: true, cpu: [13000, 22000] },
  hard: { mods: 4, limit: 120000, wires: 6, rules: 4, cols: 3, colLen: 6, sw: 5, flip: true, cpu: [13000, 22000] },
};
const levelOf = (r) => (SPEC[r.level] ? r.level : 'normal');
const roundsOf = (r) => (ROUNDS.some(([v]) => v === r.rounds) ? r.rounds : 3);
export const limitOf = (s) => SPEC[s.level].limit;
const qKey = (s, q = s.q) => `kaijo:${s.seed}:${q}`;
const clone = (s) => ({ ...s, scores: s.scores.slice(), at: s.at.slice(), miss: s.miss.slice(), left: s.left.slice() });
export const STEAL_MS = 3000;
const AIM_MS = 8000;
const adjOf = (s, p) => s.adj?.[p] ?? 0;
// 席 p が仕掛けを d 個解いたので、ねらった相手から時間をうばう（s は写した局面）
function stealTime(s, p, d) {
  const to = s.aim?.[p];
  if (!s.adj || d <= 0 || doneOf(s, to)) return;
  const ms = STEAL_MS * d;
  s.adj = s.adj.map((v, q) => (q === p ? v + ms : q === to ? v - ms : v));
}
const doneOf = (s, p) => s.left[p] !== null; // 解除した（残り秒数）か爆発した（0）
// 残り秒数 ＝ 点
export const leftSec = (limit, ms, miss) => Math.max(0, Math.ceil((limit - ms - miss * MISS_MS) / 1000));

// ---------- 仕掛けと説明書 ----------
const WIRE = { r: ['赤', '#d8382c', '赤い'], b: ['青', '#2468c9', '青い'], y: ['黄', '#eebc14', '黄色い'], w: ['白', '#ffffff', '白い'], k: ['黒', '#25211d', '黒い'] }; // [札の字, 色, 文の中の言い方]
const BTN = { r: WIRE.r, b: WIRE.b, y: WIRE.y, w: WIRE.w };
const WORDS = ['止', '押', '急', '待'];
const LAMP = { r: ['赤', '#ff4b3a'], b: ['青', '#4aa0ff'], g: ['緑', '#45d06a'], o: ['消灯', '#4a4642'] };
const SYMS = ['★', '●', '▲', '■', '◆', '♥\uFE0E', '♣\uFE0E', '♪', '∞', 'Ω', '§', 'Ψ', '△', '◎'];
const NAMES = { wire: '線', button: 'ボタン', keys: '記号', sw: 'スイッチ' };

const pickOf = (rnd, a) => a[Math.floor(rnd() * a.length)];
const mix = (rnd, a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const count = (a, c) => a.filter((x) => x === c).length;

// 線の条件と操作
export const wireCond = {
  num: { ok: (w, c) => count(w, c.c) === c.n, text: (c) => `${WIRE[c.c][2]}線がちょうど${c.n}本` },
  none: { ok: (w, c) => count(w, c.c) === 0, text: (c) => `${WIRE[c.c][2]}線が無い` },
  top: { ok: (w, c) => w[0] === c.c, text: (c) => `いちばん上が${WIRE[c.c][2]}線` },
  end: { ok: (w, c) => w[w.length - 1] === c.c, text: (c) => `いちばん下が${WIRE[c.c][2]}線` },
  pair: { ok: (w) => w.some((x, i) => i > 0 && x === w[i - 1]), text: () => '同じ色の線がとなり合う' },
  more: { ok: (w, c) => count(w, c.c) > count(w, c.d), text: (c) => `${WIRE[c.c][2]}線が${WIRE[c.d][2]}線より多い` },
};
// 切る線の番号（0 から）。その色の線が無ければ -1
export const wireAct = (w, a) => (a.t === 'nth' ? a.n : a.t === 'first' ? w.indexOf(a.c) : w.lastIndexOf(a.c));
const wireActText = (a) => (a.t === 'nth' ? `上から${a.n + 1}本目` : `${a.t === 'first' ? 'いちばん上' : 'いちばん下'}の${WIRE[a.c][2]}線`);
// ボタンの条件
export const btnCond = {
  color: { ok: (b, c) => b.c === c.c, text: (c) => `ボタンが${BTN[c.c][2]}` },
  word: { ok: (b, c) => b.w === c.w, text: (c) => `「${c.w}」と書いてある` },
  lamps: { ok: (b, c) => b.l >= c.n, text: (c) => `ボタンの上のランプが${c.n}つ以上光る` },
  dark: { ok: (b, c) => b.l <= c.n, text: (c) => `ボタンの上の光るランプが${c.n}つ以下` },
  both: { ok: (b, c) => b.c === c.c && b.w === c.w, text: (c) => `${BTN[c.c][2]}ボタンで「${c.w}」` },
};
const ELSE = 'どれでもない';

function wireRule(rnd) {
  const cs = Object.keys(WIRE), t = pickOf(rnd, ['num', 'num', 'none', 'top', 'end', 'pair', 'more']);
  const c = pickOf(rnd, cs);
  if (t === 'num') return { t, c, n: 1 + Math.floor(rnd() * 2) };
  if (t === 'pair') return { t };
  if (t === 'more') return { t, c, d: pickOf(rnd, cs.filter((x) => x !== c)) };
  return { t, c };
}
function btnRule(rnd) {
  const t = pickOf(rnd, ['color', 'word', 'lamps', 'dark', 'both']);
  if (t === 'color') return { t, c: pickOf(rnd, Object.keys(BTN)) };
  if (t === 'word') return { t, w: pickOf(rnd, WORDS) };
  if (t === 'lamps') return { t, n: 2 + Math.floor(rnd() * 2) };
  if (t === 'dark') return { t, n: Math.floor(rnd() * 2) + 1 };
  return { t, c: pickOf(rnd, Object.keys(BTN)), w: pickOf(rnd, WORDS) };
}
// 最初に当てはまる行（無ければ最後の「どれでもない」）
const firstHit = (conds, ok) => { const i = conds.findIndex(ok); return i < 0 ? conds.length : i; };
const uniq = (a) => new Set(a).size === a.length;

// どの行が答えになるかを先に決め、その行に当たる組が出るまで作り直す（決めないと、当てはまりやすい1行目ばかりになる）
function makeWire(rnd, sp) {
  const want = Math.floor(rnd() * (sp.rules + 1));
  for (let k = 0; ; k++) {
    const wires = Array.from({ length: sp.wires }, () => pickOf(rnd, Object.keys(WIRE)));
    const conds = Array.from({ length: sp.rules }, () => wireRule(rnd));
    const acts = Array.from({ length: sp.rules + 1 }, () => (rnd() < 0.5 ? { t: 'nth', n: Math.floor(rnd() * sp.wires) } : { t: pickOf(rnd, ['first', 'last']), c: pickOf(rnd, Object.keys(WIRE)) }));
    acts[sp.rules] = { t: 'nth', n: Math.floor(rnd() * sp.wires) }; // 「どれでもない」は、色の無い線を指さないように番号で
    const texts = conds.map((c) => wireCond[c.t].text(c));
    if (!uniq(texts) || !uniq(acts.map(wireActText))) continue;
    const hit = firstHit(conds, (c) => wireCond[c.t].ok(wires, c));
    const ans = wireAct(wires, acts[hit]);
    if (ans < 0 || (hit !== want && k < 400)) continue;
    return { t: 'wire', wires, rows: [...texts, ELSE].map((x, i) => [x, wireActText(acts[i])]), hit, ans };
  }
}
function makeButton(rnd, sp) {
  const want = Math.floor(rnd() * (sp.rules + 1));
  for (let k = 0; ; k++) {
    const b = { c: pickOf(rnd, Object.keys(BTN)), w: pickOf(rnd, WORDS), l: Math.floor(rnd() * 5) };
    const conds = Array.from({ length: sp.rules }, () => btnRule(rnd));
    const texts = conds.map((c) => btnCond[c.t].text(c));
    if (!uniq(texts)) continue;
    const hit = firstHit(conds, (c) => btnCond[c.t].ok(b, c));
    if (hit !== want && k < 400) continue;
    const times = mix(rnd, [1, 2, 3, 4, 5, 6]).slice(0, sp.rules + 1);
    return { t: 'button', ...b, rows: [...texts, ELSE].map((x, i) => [x, `${times[i]}回`]), hit, ans: times[hit] };
  }
}
function makeKeys(rnd, sp) {
  for (;;) {
    const cols = Array.from({ length: sp.cols }, () => mix(rnd, SYMS).slice(0, sp.colLen));
    const i = Math.floor(rnd() * sp.cols);
    const keys = mix(rnd, cols[i]).slice(0, 4);
    if (cols.some((c, j) => j !== i && keys.every((x) => c.includes(x)))) continue; // 4つ全部がある列は1つだけ
    const ans = cols[i].filter((x) => keys.includes(x));
    if (ans.every((x, j) => x === keys[j])) continue; // 左から押すだけで合う並びは出さない
    return { t: 'keys', keys, cols, hit: i, ans };
  }
}
function makeSwitch(rnd, sp) {
  for (;;) {
    const up = {};
    for (const c of Object.keys(LAMP)) up[c] = rnd() < 0.5;
    if (count(Object.values(up), true) !== 2) continue; // 上と下が2色ずつ
    const lamps = Array.from({ length: sp.sw }, () => pickOf(rnd, Object.keys(LAMP)));
    const star = lamps.map(() => sp.flip && rnd() < 0.4);
    const start = lamps.map(() => rnd() < 0.5);
    const ans = lamps.map((c, i) => up[c] !== star[i]);
    if ((sp.flip && (!star.includes(true) || !star.includes(false))) || new Set(lamps).size < Math.min(3, sp.sw)) continue;
    if (ans.every((v, i) => v === start[i]) || !ans.includes(true) || !ans.includes(false)) continue;
    return { t: 'sw', lamps, star, start, up, ans };
  }
}
const MAKE = { wire: makeWire, button: makeButton, keys: makeKeys, sw: makeSwitch };
export function makeBomb(seed, level) {
  const sp = SPEC[level], rnd = mulberry32(seed >>> 0);
  return mix(rnd, Object.keys(MAKE)).slice(0, sp.mods).map((t) => MAKE[t](rnd, sp));
}
// 結果の棒: 席 p の { used: 使った秒, miss: まちがいで減った秒, left: 残った秒（点）, all: 持っていた秒 }。3つを足すと all になる
export function timeParts(s, p) {
  const all = Math.max(0, Math.round((limitOf(s) + adjOf(s, p)) / 1000));
  const left = Math.min(all, s.last.pts[p]);
  const miss = Math.min(all - left, (s.miss[p] * MISS_MS) / 1000);
  return { used: all - left - miss, miss, left, all };
}
// 答えの文（結果で見せる）
export function answerText(m) {
  if (m.t === 'wire') return `${m.rows[m.hit][1]}を切る`;
  if (m.t === 'button') return `${m.rows[m.hit][1]}押す`;
  if (m.t === 'keys') return m.ans.join(' → ');
  return m.ans.map((v) => (v ? '上' : '下')).join('・');
}

const aimPlan = new Map(); // CPU がねらう相手 { at, to }
// CPU が解除し終える時刻とまちがえる回数。種・何回目・席から決めるので全員の端末で同じ
export function cpuPlan(s, q, p) {
  const sp = SPEC[s.level], rnd = mulberry32((s.seed * 41 + q * 13 + p * 1019 + 5557) >>> 0);
  let at = 0, miss = 0;
  for (let i = 0; i < sp.mods; i++) {
    at += sp.cpu[0] + rnd() * (sp.cpu[1] - sp.cpu[0]);
    if (rnd() < 0.25) miss += 1;
  }
  return { at: Math.round(at), miss };
}

let loc = null; // この端末の進み { key, k, x, sent, lock, st: いまの仕掛けの途中（切った線・押した数 など） }
let ui = null;

export default {
  id: 'kaijo',
  name: '爆弾解除',
  icon: '🧨',
  desc: '説明書を読んで爆弾を解除する。残った秒数がそのまま点',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'level', label: 'むずかしさ', desc: '仕掛けの数と制限時間', def: 'normal', choices: LEVELS },
    { key: 'rounds', label: '回数', desc: '爆弾をいくつ解除するか', def: 3, choices: ROUNDS },
    { key: 'steal', label: '時間をうばう', desc: '始まる前にねらう相手を1人決める。仕掛けを1つ解くたびに、その人の残り時間を3秒うばって自分に足す', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const level = levelOf(rules);
    const qs = Array.from({ length: roundsOf(rules) }, (_, i) => makeBomb((seed * 31 + i * 7919 + 101) >>> 0, level));
    return { n, seed, rules, level, qs, q: -1, phase: 'ready', at: Array(n).fill(0), miss: Array(n).fill(0), left: Array(n).fill(null), scores: Array(n).fill(0), last: null, log: [], step: 0, ...(rules.steal && { aim: Array(n).fill(null), adj: Array(n).fill(0) }) };
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'aim' ? p === undefined || s.aim[p] === null : s.phase === 'open' && (p === undefined || !doneOf(s, p)); },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' ? 'question' : null;
    if (m.t === 'aim') return m.p === me ? 'chip' : null;
    if (m.t === 'boom') return m.p === me ? 'boom' : 'pop';
    return m.t === 'done' && m.p === me ? 'goal' : null;
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    if (s.phase === 'aim') return `${s.q + 1}個目 / ${s.qs.length}・ねらう相手を決めよう`;
    return `${s.q + 1}個目${s.phase === 'open' ? ` / ${s.qs.length}` : 'の結果'}`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'aim') return s.aim.every((v) => v !== null) ? { key: 'aim-all' + s.q, ms: 500, move: { t: 'go' } } : { key: 'aim' + s.q, ms: AIM_MS + 1000, move: { t: 'go' } };
    if (s.phase === 'open') {
      if (s.left.every((v) => v !== null)) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'open' + s.q, ms: limitOf(s) + (s.adj ? STEAL_MS * s.qs[s.q].length : 0) + GRACE_MS, move: { t: 'close' } };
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
        if (s.q + 1 >= s.qs.length) { s.phase = 'end'; return s; }
        s.q += 1;
        s.phase = 'open';
        s.at = Array(s.n).fill(0);
        s.miss = Array(s.n).fill(0);
        s.left = Array(s.n).fill(null);
        if (s.adj) {
          s.adj = Array(s.n).fill(0);
          s.aim = s.n === 2 ? [1, 0] : Array(s.n).fill(null);
          if (s.n > 2) s.phase = 'aim';
        }
        return s;
      }
      if (m.t === 'go' && s0.phase === 'aim') {
        const s = clone(s0);
        s.step += 1;
        s.aim = s0.aim.map((v, p) => v ?? (p + 1) % s.n);
        s.phase = 'open';
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const pts = s.left.map((v) => v ?? 0); // 締め切りまでに解除できなかった人は爆発と同じ
        pts.forEach((v, p) => { s.scores[p] += v; });
        const best = Math.max(...pts);
        s.last = { pts, winners: best > 0 ? pts.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0) : [] };
        s.log = [...s0.log, { ...s.last, miss: s.miss.slice(), ...(s.adj && { adj: s.adj }) }];
        return s;
      }
      return null;
    }
    if (m.t === 'aim') {
      if (s0.phase !== 'aim' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || s0.aim[m.p] !== null || !Number.isInteger(m.to) || m.to < 0 || m.to >= s0.n || m.to === m.p) return null;
      const s = clone(s0);
      s.step += 1;
      s.aim = s0.aim.map((v, p) => (p === m.p ? m.to : v));
      return s;
    }
    if (s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || doneOf(s0, m.p)) return null;
    const p = m.p, limit = limitOf(s0), most = limit + (s0.adj ? STEAL_MS * s0.qs[s0.q].length : 0), missOk = Number.isInteger(m.x) && m.x >= s0.miss[p] && m.x * MISS_MS < most;
    if (m.t === 'at') {
      if (!missOk || !Number.isInteger(m.k) || m.k < s0.at[p] || m.k >= s0.qs[s0.q].length || (m.k === s0.at[p] && m.x === s0.miss[p])) return null;
      const s = clone(s0);
      s.step += 1;
      stealTime(s, p, m.k - s0.at[p]);
      s.at[p] = m.k;
      s.miss[p] = m.x;
      return s;
    }
    if (m.t === 'done') {
      if (!missOk || typeof m.ms !== 'number' || !(m.ms >= MIN_MS)) return null;
      if (leftSec(most, m.ms, m.x) < 1) return null;
      const s = clone(s0);
      s.step += 1;
      stealTime(s, p, s0.qs[s0.q].length - s0.at[p]);
      const left = s.adj ? Math.max(1, leftSec(limit + adjOf(s, p), m.ms, m.x)) : leftSec(limit, m.ms, m.x);
      s.at[p] = s0.qs[s0.q].length;
      s.miss[p] = m.x;
      s.left[p] = left;
      return s;
    }
    if (m.t === 'boom') {
      const s = clone(s0);
      s.step += 1;
      s.left[p] = 0;
      if (Number.isInteger(m.x) && m.x > s.miss[p] && (m.x - 1) * MISS_MS < most) s.miss[p] = m.x; // 爆発のもとになったまちがい（at では送っていない）。持ち時間を超えるのは最後の1回だけ
      return s;
    }
    return null;
  },

  cpuDelay(s) { return s.phase === 'open' || s.phase === 'aim' ? 250 : 500; },
  cpu(s, p, rules, took, own) {
    if (s.phase === 'aim' && s.aim[p] === null) { // 半分は点のいちばん多い人、ほかはくじ
      const key = `${qKey(s)}:aim`, k = `${key}:${p}`;
      if (!aimPlan.has(k)) {
        const list = s.scores.map((_, q) => q).filter((q) => q !== p);
        const top = Math.max(...list.map((q) => s.scores[q]));
        const from = Math.random() < 0.5 ? list.filter((q) => s.scores[q] === top) : list;
        aimPlan.set(k, { at: 1000 + Math.random() * 3000, to: from[Math.floor(Math.random() * from.length)] });
        if (aimPlan.size > 200) aimPlan.delete(aimPlan.keys().next().value);
      }
      const plan = aimPlan.get(k);
      return since(key) >= cpuAt(key, took, plan.at, AIM_MS) ? { t: 'aim', q: s.q, to: plan.to } : null;
    }
    if (s.phase !== 'open' || doneOf(s, p)) return null;
    const plan = cpuPlan(s, s.q, p), n = s.qs[s.q].length;
    const x = own === false ? s.miss[p] : Math.max(plan.miss, s.miss[p]); // 人の席を途中から代わったときは、その人のまちがいだけを引き継ぐ（予定のまちがいを足すと、代わった瞬間に爆発したり、戻った人の解除が弾かれたりする）
    const lim = limitOf(s) + adjOf(s, p) - x * MISS_MS;
    const end = Math.round(cpuAt(qKey(s), took, Math.min(plan.at, lim - 1500), lim));
    const t = since(qKey(s));
    if (t >= lim) return { t: 'boom', q: s.q, x };
    if (t >= end) return { t: 'done', q: s.q, ms: Math.max(MIN_MS, Math.round(t)), x };
    const from = cpuFrom(qKey(s), took); // 途中から代わったら、代わった所から進める（始めから数えると、代わった瞬間に何個も解けたことになる）
    const k = Math.min(n - 1, Math.floor(((t - from) / (end - from)) * n));
    return k > s.at[p] ? { t: 'at', q: s.q, k, x } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const mine = me !== null && doneOf(s, me);
    const mount = `${s.seed}:${s.q}:${s.phase}:${me}:${mine}:${!!o.canMove}${s.phase === 'aim' && me !== null ? `:${s.aim[me]}` : ''}`; // ほかの人の進みは入れない（入れると、押している途中のボタンが作り直される）
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const n = s.q >= 0 ? s.qs[s.q].length : 0;
    const extra = (p) => {
      if (s.phase === 'aim') return s.aim[p] !== null ? '<span class="pt-ok">✔</span>' : '';
      if (s.phase === 'open') {
        if (doneOf(s, p)) return s.left[p] ? `<span class="pt-ok">✓ +${s.left[p]}</span>` : '<span class="pt-ng">💥</span>';
        return `<span class="kjo-prog">${'●'.repeat(s.at[p])}${'○'.repeat(n - s.at[p])}</span>`;
      }
      if (s.phase !== 'shown') return '';
      return s.last.pts[p] ? `<span class="pt-ok">+${s.last.pts[p]}</span>` : '<span class="pt-ng">💥 0</span>';
    };
    const chips = scoreChips(o, s.scores, { won, extra, steady: true });
    if (ui?.mount === mount && root.contains(ui.wrap)) {
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      ui.s = s;
      ui.o = o;
      ui.minis?.();
      ui.sync?.();
      if (s.adj) ui.moved?.();
      return;
    }

    root.innerHTML = '';
    root.className = 'board kj kjo';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    ui = { mount, wrap, chips, s, o };
    const my = ui; // 時計は、届いたいちばん新しい局面（my.s）で数える（時間をうばうでは、描き直さずに残り時間が変わる）
    wrap.append(chips);
    root.append(wrap);
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    const limit = limitOf(s);
    if (s.phase === 'ready') {
      const card = document.createElement('div');
      card.className = 'kj-card';
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">残った秒数が点・まちがえると −${MISS_MS / 1000}秒・全${s.qs.length}個</div>${s.adj ? `<div class="kj-sub">仕掛けを1つ解くたびに、ねらった相手から${STEAL_MS / 1000}秒うばう</div>` : ''}`;
      wrap.append(card);
      return;
    }
    if (s.phase === 'aim') { this.renderAim(wrap, s, o, me); return; }
    const mods = s.qs[s.q], key = qKey(s);
    if (s.phase === 'shown') { wrap.append(this.answers(s, me, o)); return; }

    since(key);
    if (loc?.key !== key) loc = { key, k: 0, x: 0, sent: false, lock: 0, st: null };
    if (me !== null) { // 読み込み直した・席に戻ったときは、届いている進みから続ける
      if (s.at[me] > loc.k) { loc.k = s.at[me]; loc.st = null; }
      loc.x = Math.max(loc.x, s.miss[me]);
    }
    const watching = me === null;
    const bomb = document.createElement('div');
    bomb.className = 'kjo-bomb';
    bomb.innerHTML = '<div class="kjo-top"><div class="kjo-clock" role="timer"></div><div class="kjo-lamps"></div></div><div class="kjo-mod"></div>';
    const manual = document.createElement('div');
    manual.className = 'kjo-man';
    wrap.append(bomb, manual);
    const clock = bomb.querySelector('.kjo-clock'), lamps = bomb.querySelector('.kjo-lamps'), area = bomb.querySelector('.kjo-mod');
    const miss = () => (watching ? 0 : loc.x);
    const leftMs = () => limit + (watching ? 0 : adjOf(my.s, me)) - since(key) - miss() * MISS_MS;
    const live = () => !watching && !mine && o.canMove && !loc.sent && leftMs() > 0;

    if (mine) { // 解除した・爆発した人は、ほかの人を待つ
      const ok = s.left[me] > 0;
      bomb.classList.add(ok ? 'safe' : 'burst');
      clock.textContent = String(s.left[me]);
      lamps.innerHTML = mods.map(() => `<i class="${ok ? 'on' : ''}"></i>`).join('');
      area.innerHTML = ok ? `<div class="kjo-big">解除！</div><div>+${s.left[me]}点</div>` : '<div class="kjo-big kjo-boom">💥</div><div>爆発… 0点</div>';
      manual.remove();
      this.minis(my, wrap, key, me);
      return;
    }

    let was = null;
    const tick = () => {
      if (!clock.isConnected) { clearInterval(timer); return; }
      const ms = leftMs(), sec = Math.max(0, Math.ceil(ms / 1000));
      if (sec !== was) {
        was = sec;
        clock.textContent = String(sec);
        clock.classList.toggle('low', sec <= 10);
        if (sec <= 10 && sec > 0 && live()) play('chip', 0.15);
      }
      if (ms <= 0 && !watching && o.canMove && !loc.sent) {
        loc.sent = true;
        o.onMove({ t: 'boom', q: s.q, x: loc.x });
      }
    };
    const timer = setInterval(tick, 100);
    const float = (text, plus, who) => {
      clock.parentElement.querySelector('.kjo-minus')?.remove(); // 続けて出るときは重ねない
      const f = document.createElement('span');
      f.className = `kjo-minus${plus ? ' plus' : ''}`;
      f.textContent = text;
      if (who) f.append(' ', Object.assign(document.createElement('small'), { textContent: who })); // 幅が足りなければ名前だけ下の行へ
      clock.parentElement.append(f);
      setTimeout(() => f.remove(), 1100);
    };
    // うばった・うばわれた秒の字。2人が同時に動くと、手の一覧がいったんホストの形に戻ってから足し直されるので、
    // 前の局面との差でなく「どこまで字にしたか」（seen）で決める（差で出すと、同じ3秒が2回出たり、−6秒 と出たりした）
    if (s.adj && !watching) {
      const got = (x) => x.adj[me] + STEAL_MS * x.aim.reduce((v, to, p) => v + (to === me ? x.at[p] : 0), 0); // 自分がうばった分だけ（うばわれた分を戻して数える）
      const seen = { at: s.at.slice(), got: got(s) };
      my.moved = () => {
        const x = my.s, by = x.at.map((_, p) => p).filter((p) => x.aim[p] === me && x.at[p] > seen.at[p]);
        const lost = by.reduce((v, p) => v + (x.at[p] - seen.at[p]) * STEAL_MS, 0), plus = got(x) - seen.got;
        if (lost) { float(`−${lost / 1000}秒`, false, by.map((p) => cutName(my.o.names[p], 6)).join('・')); play('pop'); } else if (plus > 0) float(`+${plus / 1000}秒`, true);
        seen.at = seen.at.map((v, p) => Math.max(v, x.at[p]));
        seen.got = Math.max(seen.got, got(x));
      };
    }

    // 合図が途切れている間に CPU が代わりに進めた分へ追いつく（ここは描き直さないので、上の「続ける」を通らない）。進んだときだけ作り直す（押している途中のボタンを消さない）
    if (!watching) my.sync = () => {
      loc.x = Math.max(loc.x, my.s.miss[me]);
      if (my.s.at[me] > loc.k) { loc.k = my.s.at[me]; loc.st = null; paint(); }
    };

    const next = () => {
      play('correct');
      loc.k += 1;
      loc.st = null;
      loc.lock = performance.now() + NEXT_MS;
      if (loc.k >= mods.length) {
        loc.sent = true;
        o.onMove({ t: 'done', q: s.q, ms: Math.max(MIN_MS, Math.round(since(key))), x: loc.x });
        paint();
        return;
      }
      o.onMove({ t: 'at', q: s.q, k: loc.k, x: loc.x });
      paint();
    };
    const wrong = () => {
      play('wrong');
      loc.x += 1;
      loc.lock = performance.now() + LOCK_MS;
      float(`−${MISS_MS / 1000}秒`);
      bomb.classList.remove('shake');
      void bomb.clientWidth; // 続けてまちがえても、もう一度ゆれるように
      bomb.classList.add('shake');
      if (leftMs() > 0) o.onMove({ t: 'at', q: s.q, k: loc.k, x: loc.x });
      tick();
    };
    const can = () => live() && performance.now() >= loc.lock;
    const paint = () => {
      lamps.innerHTML = mods.map((_, i) => `<i class="${i < loc.k ? 'on' : i === loc.k ? 'now' : ''}"></i>`).join('');
      if (watching) { area.innerHTML = '<div class="kjo-big">🧨</div><div>観戦中</div>'; manual.remove(); return; }
      if (loc.k >= mods.length) { area.innerHTML = '<div class="kjo-big">解除！</div>'; manual.replaceChildren(); return; }
      const m = mods[loc.k];
      area.replaceChildren(DRAW[m.t](m, { can, next, wrong, st: (loc.st ??= {}) }));
      manual.innerHTML = `<div class="kjo-man-h">📖 説明書「${NAMES[m.t]}」</div>${manualHtml(m)}`;
      if (m.rows) { // 読んだ行を消し込む（自分の画面だけ）
        const off = (loc.st.off ??= []);
        manual.querySelectorAll('li').forEach((li, i) => {
          li.tabIndex = 0;
          li.setAttribute('role', 'button');
          const show = () => { li.classList.toggle('off', !!off[i]); li.setAttribute('aria-pressed', String(!!off[i])); };
          li.onclick = () => { off[i] = !off[i]; show(); };
          li.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); li.click(); } };
          show();
        });
      }
      fitInView(bomb, manual); // 仕掛けごとに説明書の長さが違うので、替わるたびに見る
    };
    paint();
    tick();
    if (watching) this.minis(my, wrap, key, null);
  },

  // 待っている間に見る、ほかの人の小さな爆弾。my.s（届いたいちばん新しい局面）で描き、部品は作り直さない
  minis(my, wrap, key, me) {
    const box = document.createElement('div');
    box.className = 'kjo-minis';
    const n = my.s.qs[my.s.q].length;
    const cells = my.s.left.map((_, p) => p).filter((p) => p !== me).map((p) => {
      const el = document.createElement('div');
      el.className = 'kjo-mini';
      el.innerHTML = `<b class="kjo-mini-n"></b><span class="kjo-clock"></span><span class="kjo-lamps">${'<i></i>'.repeat(n)}</span>`;
      box.append(el);
      return { p, el, name: el.children[0], clock: el.children[1], lamps: [...el.children[2].children], was: null };
    });
    my.minis = () => {
      const s = my.s;
      for (const c of cells) {
        if (c.was !== my.o.names[c.p]) { c.was = my.o.names[c.p]; c.name.textContent = c.was; } // 名前は変わったときだけ書く（CPU の顔の絵が毎回作り直されないように）
        const done = doneOf(s, c.p), boom = done && !s.left[c.p];
        const sec = done ? s.left[c.p] : Math.max(0, Math.ceil((limitOf(s) + adjOf(s, c.p) - since(key) - s.miss[c.p] * MISS_MS) / 1000));
        const text = boom ? '💥' : String(sec);
        if (c.clock.textContent !== text) c.clock.textContent = text;
        c.clock.classList.toggle('low', !done && sec <= 10);
        c.el.classList.toggle('safe', done && !boom);
        c.el.classList.toggle('burst', boom);
        c.lamps.forEach((x, i) => x.classList.toggle('on', i < s.at[c.p]));
      }
    };
    wrap.append(box);
    my.minis();
    const timer = setInterval(() => { if (box.isConnected) my.minis(); else clearInterval(timer); }, 200);
  },

  // 時間をうばう: ねらう相手を決める
  renderAim(wrap, s, o, me) {
    const key = `${qKey(s)}:aim`;
    since(key);
    const card = document.createElement('div');
    card.className = 'kj-card';
    card.innerHTML = `<div class="kj-word small">${me === null ? 'みんながねらう相手を決めています' : 'だれの時間をうばう？'}</div><div class="kj-sub">仕掛けを1つ解くたびに ${STEAL_MS / 1000}秒</div>`;
    card.append(timeBar(key, AIM_MS));
    wrap.append(card);
    if (me === null) return;
    const list = document.createElement('div');
    list.className = 'kjo-aims';
    const can = o.canMove && s.aim[me] === null;
    const my = ui, names = []; // 途中で席の人が替わったら、名前の字だけを替える（押している途中のボタンは作り直さない。2027-01-02）
    let sent = false;
    s.scores.forEach((v, q) => {
      if (q === me) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn secondary' + (s.aim[me] === q ? ' picked' : '');
      b.innerHTML = `<b>${esc(o.names[q])}</b><small>${v}点</small>`;
      names.push([q, b.firstChild]);
      b.disabled = !can;
      b.onclick = () => {
        if (!can || sent || since(key) >= AIM_MS) return;
        sent = true;
        list.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        b.classList.add('picked');
        o.onMove({ t: 'aim', q: s.q, to: q });
      };
      list.append(b);
    });
    const note = document.createElement('p');
    note.className = 'cc-log';
    const noteText = () => (s.aim[me] === null ? '決めなければ、次の席の人をねらいます' : `${my.o.names[s.aim[me]]} をねらいます。みんなを待っています…`);
    note.textContent = noteText();
    my.sync = () => { renameEls(names, (q) => my.o.names[q]); if (s.aim[me] !== null) renameEls([[0, note]], noteText); };
    wrap.append(list, note);
    if (!can) return;
    fitOnce(key, card, list); // 低い画面でも、ねらう相手のボタンまで見えるように
    timeUp(list, note, AIM_MS - since(key));
  },

  // 答えを見せる
  answers(s, me, o) {
    const box = document.createElement('div');
    box.className = 'kj-card kjo-ans';
    const w = s.last.winners.map((p) => (p === me ? 'あなた' : esc(o.names[p])));
    box.innerHTML = `<div class="kjo-who">${w.length ? `いちばん秒数を残したのは ${w.join('・')}` : 'だれも解除できませんでした 💥'}</div>`
      + this.bars(s, me, o)
      + `<ul>${s.qs[s.q].map((m) => `<li><b>${NAMES[m.t]}</b><span>${answerText(m)}</span></li>`).join('')}</ul>`;
    if (s.adj) {
      const nm = (p) => (p === me ? 'あなた' : esc(o.names[p]));
      box.insertAdjacentHTML('beforeend', `<div class="kjo-stole">${s.adj.map((v, p) => `<span><b>${nm(p)}</b> → ${nm(s.aim[p])} <em class="${v < 0 ? 'minus' : v > 0 ? 'plus' : ''}">${v < 0 ? '−' : v > 0 ? '+' : '±'}${Math.abs(v) / 1000}秒</em></span>`).join('')}</div>`);
    }
    return box;
  },

  // だれが何に秒を使ったかの棒（点の多い順）
  bars(s, me, o) {
    const list = s.last.pts.map((_, p) => ({ p, ...timeParts(s, p) })).sort((a, b) => b.left - a.left || a.p - b.p);
    const most = Math.max(1, ...list.map((x) => x.all));
    const part = (cls, v, sign = '') => (v > 0 ? `<i class="${cls}" style="width:${((v / most) * 100).toFixed(2)}%">${v / most > 0.12 ? sign + v : ''}</i>` : '');
    return `<div class="kjo-bars">${list.map((x) => `<div class="kjo-bar${x.p === me ? ' me' : ''}"><b>${x.p === me ? 'あなた' : esc(o.names[x.p])}</b><span>${part('used', x.used)}${part('miss', x.miss, '−')}${part('left', x.left)}</span><em>${x.left ? `+${x.left}` : '💥 0'}</em></div>`).join('')}</div>`
      + `<div class="kjo-key3"><span class="used">使った秒</span>${s.miss.some((v) => v > 0) ? '<span class="miss">まちがい</span>' : ''}<span class="left">残り＝点</span></div>`;
  },

  review(s, me, o) {
    const box = document.createElement('details');
    box.className = 'kj-review mk-review';
    box.open = true;
    const sum = document.createElement('summary');
    sum.textContent = `📝 ふりかえり（全${s.log.length}個）`;
    const list = document.createElement('ol');
    s.log.forEach((x, q) => {
      const li = document.createElement('li');
      const fast = x.winners.map((p) => (p === me ? 'あなた' : o.names?.[p] ?? ''));
      const mine = me === null ? '' : `${x.pts[me] ? `解除 +${x.pts[me]}` : '💥 0'}${x.miss[me] ? `（まちがい${x.miss[me]}回）` : ''}`;
      li.innerHTML = `<span class="mk-rv-n">${q + 1}</span><span>${mine}</span><span class="mk-rv-who">${fast.length ? `⚡${esc(fast.join('・'))} +${Math.max(...x.pts)}` : '―'}</span>`;
      list.append(li);
    });
    box.append(sum, list);
    return box;
  },
};

// ---------- 仕掛けの絵と操作。h = { can(): 押してよいか, next(): 解けた, wrong(): まちがえた, st: 途中の形 } ----------
const button = (cls, label, html, fn) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = cls;
  if (label) b.setAttribute('aria-label', label);
  b.innerHTML = html;
  b.onclick = fn;
  return b;
};
const div = (cls) => Object.assign(document.createElement('div'), { className: cls });
const DRAW = {
  wire(m, h) {
    const box = div('kjo-wires');
    const cut = (h.st.cut ??= []);
    m.wires.forEach((c, i) => {
      const b = button('kjo-wire', `${i + 1}本目 ${WIRE[c][0]}`, `<span>${WIRE[c][0]}</span><svg viewBox="0 0 200 24" preserveAspectRatio="none" style="--c:${WIRE[c][1]}"><path class="edge" d="M0 12 C50 ${i % 2 ? 2 : 22} 150 ${i % 2 ? 22 : 2} 200 12"/><path d="M0 12 C50 ${i % 2 ? 2 : 22} 150 ${i % 2 ? 22 : 2} 200 12"/></svg>`, () => {
        if (!h.can() || cut.includes(i)) return;
        cut.push(i);
        b.classList.add('cut');
        b.disabled = true;
        if (i === m.ans) h.next(); else h.wrong();
      });
      if (cut.includes(i)) { b.classList.add('cut'); b.disabled = true; }
      box.append(b);
    });
    return box;
  },
  button(m, h) {
    h.st.n ??= 0;
    const box = div('kjo-btnbox');
    const lamps = div('kjo-blamps');
    lamps.innerHTML = Array.from({ length: 4 }, (_, i) => `<i class="${i < m.l ? 'on' : ''}"></i>`).join('');
    const num = div('kjo-count');
    const show = () => { num.textContent = `${h.st.n}回`; };
    const big = button(`kjo-push c-${m.c}`, `${BTN[m.c][2]}ボタン ${m.w}`, m.w, () => {
      if (!h.can() || h.st.n >= 9) return;
      h.st.n += 1;
      play('chip', 0.3);
      show();
    });
    const row = div('kjo-row');
    row.append(
      button('btn secondary', '', '0に戻す', () => { if (h.can()) { h.st.n = 0; show(); } }),
      num,
      button('btn primary', '', '決定', () => {
        if (!h.can() || h.st.n === 0) return;
        if (h.st.n === m.ans) { h.next(); return; }
        h.st.n = 0;
        show();
        h.wrong();
      }),
    );
    show();
    box.append(lamps, big, row);
    return box;
  },
  keys(m, h) {
    h.st.n ??= 0;
    const box = div('kjo-keys');
    m.keys.forEach((x) => {
      const b = button('kjo-key', '', x, () => {
        if (!h.can() || m.ans.indexOf(x) < h.st.n) return;
        if (m.ans[h.st.n] !== x) { h.wrong(); return; }
        h.st.n += 1;
        b.classList.add('on');
        if (h.st.n >= m.ans.length) h.next(); else play('chip', 0.3);
      });
      b.classList.toggle('on', m.ans.indexOf(x) < h.st.n);
      box.append(b);
    });
    return box;
  },
  sw(m, h) {
    const up = (h.st.up ??= m.start.slice());
    const box = div('kjo-btnbox');
    const row = div('kjo-sws');
    m.lamps.forEach((c, i) => {
      const cell = div('kjo-swc');
      cell.innerHTML = `<i class="l-${c}" style="--c:${LAMP[c][1]}"></i><small>${LAMP[c][0]}</small>`;
      const b = button('kjo-sw', '', '<span></span>', () => {
        if (!h.can()) return;
        up[i] = !up[i];
        play('chip', 0.3);
        show();
      });
      const show = () => { b.classList.toggle('up', up[i]); b.setAttribute('aria-label', `スイッチ${i + 1} ${up[i] ? '上' : '下'}`); };
      show();
      cell.append(b, Object.assign(document.createElement('em'), { textContent: m.star[i] ? '★' : '\u00a0' }));
      row.append(cell);
    });
    const go = div('kjo-row');
    go.append(button('btn primary', '', '決定', () => {
      if (!h.can()) return;
      if (up.every((v, i) => v === m.ans[i])) h.next(); else h.wrong();
    }));
    box.append(row, go);
    return box;
  },
};
// 説明書の中身
export function manualHtml(m) {
  if (m.rows) {
    return `<p>上から見て、最初に当てはまる行の${m.t === 'wire' ? '線を1本切る' : '回数だけ押して「決定」'}</p><ol>${m.rows.map(([a, b]) => `<li><span>${a}</span><b>${b}</b></li>`).join('')}</ol>`;
  }
  if (m.t === 'keys') {
    return `<p>${m.cols.length > 1 ? '4つの記号が全部ある列を探し、' : ''}上にある記号から順に押す</p><div class="kjo-cols">${m.cols.map((c) => `<div>${c.map((x) => `<span>${x}</span>`).join('')}</div>`).join('')}</div>`;
  }
  const names = (v) => Object.keys(LAMP).filter((c) => m.up[c] === v).map((c) => LAMP[c][0]).join('・');
  return `<ol><li><span>ランプが ${names(true)}</span><b>スイッチを上</b></li><li><span>ランプが ${names(false)}</span><b>スイッチを下</b></li></ol>${m.star.includes(true) ? '<p>★の付いたスイッチは上下が逆</p>' : ''}`;
}
