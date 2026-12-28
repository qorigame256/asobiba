// 爆弾解除。全員に同じ爆弾が出る。説明書を読んで仕掛けを順に解き、早く解除した人ほど高い点。2〜10人・足りない分は CPU（弱め）。
// 2026-12-28 本人の決定（Claude が出した協力の案を、本人が「全員で対戦。はやく解いた人の点数が高い。」に直した）:
//   - 全員が同じ爆弾を同時に解く。自分の画面に爆弾と短い説明書が出て、条件に合う操作を自分で見つける。
//   - まちがえると自分の残り時間だけが減り、0になると爆発してその回は0点。
//   - 解除したときに残っていた秒数が、そのまま点。
// Claude の判断:
//   - 1回のまちがいで10秒減る。まちがえたあと0.6秒は押せない（二度押しで20秒減らないように）。
//   - 仕掛けは4種類: 線（1本だけ切る）・ボタン（決まった回数押して決定）・記号（決まった順に押す）・スイッチ（上下をそろえて決定）。1つずつ出し、解けたら次へ。
//   - 説明書は爆弾ごとに種から作る（決まりを覚えて、読まずに解けないように）。線とボタンは「上から見て、最初に当てはまる行」に従うので、答えはいつも1つ。
//   - むずかしさ: やさしい（仕掛け2つ・60秒）・ふつう（最初。3つ・90秒）・むずかしい（4つ・120秒。線・記号・説明書の行も増える）。回数は 3（最初）・5・8回。
//   - だれかが解除しても締め切りは早めない（残り秒数が点なので、遅い人にも自分の時計が0になるまで点の機会がある）。全員が解除か爆発したら1.5秒で答えへ。
//   - 点は残りの秒数の切り上げ（時計に出ている数字と同じ）。
//   - CPU は仕掛け1つに 13〜22秒（やさしいは 11〜18秒）かけ、1つにつき4回に1回ほど1度まちがえる。どちらも種から決める。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next …（時計あわせと同じ）
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'at', q, k: 解いた仕掛けの数, x: まちがえた回数 } / { p, t: 'done', q, ms, x } / { p, t: 'boom', q }
//   at の k と x は通算の数で送る（同じ手が2回届いても2回目は弾ける）。ms は問題が出てから解除までの時間で、まちがいの分は入れない。

import { mulberry32, esc } from './util.js';
import { since, scoreChips, leaders, winnersText, cpuAt, cpuFrom, fitInView } from './party.js';
import { play } from '../sound.js';

const READY_MS = 3000;
const SHOWN_MS = 6500;
const GRACE_MS = 1500;
const MIN_MS = 800; // これより速い手は弾く
const LOCK_MS = 600;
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
  lamps: { ok: (b, c) => b.l >= c.n, text: (c) => `ランプが${c.n}つ以上光る` },
  dark: { ok: (b, c) => b.l <= c.n, text: (c) => `光るランプが${c.n}つ以下` },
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
// 答えの文（結果で見せる）
export function answerText(m) {
  if (m.t === 'wire') return `${m.rows[m.hit][1]}を切る`;
  if (m.t === 'button') return `${m.rows[m.hit][1]}押す`;
  if (m.t === 'keys') return m.ans.join(' → ');
  return m.ans.map((v) => (v ? '上' : '下')).join('・');
}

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
  ],

  init(n, seed, { rules = {} } = {}) {
    const level = levelOf(rules);
    const qs = Array.from({ length: roundsOf(rules) }, (_, i) => makeBomb((seed * 31 + i * 7919 + 101) >>> 0, level));
    return { n, seed, rules, level, qs, q: -1, phase: 'ready', at: Array(n).fill(0), miss: Array(n).fill(0), left: Array(n).fill(null), scores: Array(n).fill(0), last: null, log: [], step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'open' && (p === undefined || !doneOf(s, p)); },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' ? 'question' : null;
    if (m.t === 'boom') return m.p === me ? 'boom' : 'pop';
    return m.t === 'done' && m.p === me ? 'goal' : null;
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    return `${s.q + 1}個目${s.phase === 'open' ? ` / ${s.qs.length}` : 'の結果'}`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open') {
      if (s.left.every((v) => v !== null)) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'open' + s.q, ms: limitOf(s) + GRACE_MS, move: { t: 'close' } };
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
        s.log = [...s0.log, { ...s.last, miss: s.miss.slice() }];
        return s;
      }
      return null;
    }
    if (s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || doneOf(s0, m.p)) return null;
    const p = m.p, limit = limitOf(s0), missOk = Number.isInteger(m.x) && m.x >= s0.miss[p] && m.x * MISS_MS < limit;
    if (m.t === 'at') {
      if (!missOk || !Number.isInteger(m.k) || m.k < s0.at[p] || m.k >= s0.qs[s0.q].length || (m.k === s0.at[p] && m.x === s0.miss[p])) return null;
      const s = clone(s0);
      s.step += 1;
      s.at[p] = m.k;
      s.miss[p] = m.x;
      return s;
    }
    if (m.t === 'done') {
      if (!missOk || typeof m.ms !== 'number' || !(m.ms >= MIN_MS)) return null;
      const left = leftSec(limit, m.ms, m.x);
      if (left < 1) return null;
      const s = clone(s0);
      s.step += 1;
      s.at[p] = s0.qs[s0.q].length;
      s.miss[p] = m.x;
      s.left[p] = left;
      return s;
    }
    if (m.t === 'boom') {
      const s = clone(s0);
      s.step += 1;
      s.left[p] = 0;
      return s;
    }
    return null;
  },

  cpuDelay(s) { return s.phase === 'open' ? 250 : 500; },
  cpu(s, p, rules, took) {
    if (s.phase !== 'open' || doneOf(s, p)) return null;
    const plan = cpuPlan(s, s.q, p), n = s.qs[s.q].length;
    const x = Math.max(plan.miss, s.miss[p]); // 人の席を途中から代わったときは、その人のまちがいを引き継ぐ
    const lim = limitOf(s) - x * MISS_MS;
    const end = Math.round(cpuAt(qKey(s), took, Math.min(plan.at, lim - 1500), lim));
    const t = since(qKey(s));
    if (t >= lim) return { t: 'boom', q: s.q };
    if (t >= end) return { t: 'done', q: s.q, ms: Math.max(MIN_MS, Math.round(t)), x };
    const from = cpuFrom(qKey(s), took); // 途中から代わったら、代わった所から進める（始めから数えると、代わった瞬間に何個も解けたことになる）
    const k = Math.min(n - 1, Math.floor(((t - from) / (end - from)) * n));
    return k > s.at[p] ? { t: 'at', q: s.q, k, x } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const mine = me !== null && doneOf(s, me);
    const mount = `${s.seed}:${s.q}:${s.phase}:${me}:${mine}:${!!o.canMove}`; // ほかの人の進みは入れない（入れると、押している途中のボタンが作り直される）
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const n = s.q >= 0 ? s.qs[s.q].length : 0;
    const extra = (p) => {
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
      return;
    }

    root.innerHTML = '';
    root.className = 'board kj kjo';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    ui = { mount, wrap, chips };
    wrap.append(chips);
    root.append(wrap);
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    const limit = limitOf(s);
    if (s.phase === 'ready') {
      const card = document.createElement('div');
      card.className = 'kj-card';
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">残った秒数が点・まちがえると −${MISS_MS / 1000}秒・全${s.qs.length}個</div>`;
      wrap.append(card);
      return;
    }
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
    const leftMs = () => limit - since(key) - miss() * MISS_MS;
    const live = () => !watching && !mine && o.canMove && !loc.sent && leftMs() > 0;

    if (mine) { // 解除した・爆発した人は、ほかの人を待つ
      const ok = s.left[me] > 0;
      bomb.classList.add(ok ? 'safe' : 'burst');
      clock.textContent = String(s.left[me]);
      lamps.innerHTML = mods.map(() => `<i class="${ok ? 'on' : ''}"></i>`).join('');
      area.innerHTML = ok ? `<div class="kjo-big">解除！</div><div>+${s.left[me]}点</div>` : '<div class="kjo-big kjo-boom">💥</div><div>爆発… 0点</div>';
      manual.remove();
      const note = document.createElement('p');
      note.className = 'cc-log';
      note.textContent = 'ほかの人を待っています';
      wrap.append(note);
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
        o.onMove({ t: 'boom', q: s.q });
      }
    };
    const timer = setInterval(tick, 100);

    const next = () => {
      play('correct');
      loc.k += 1;
      loc.st = null;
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
      const f = document.createElement('span');
      f.className = 'kjo-minus';
      f.textContent = `−${MISS_MS / 1000}秒`;
      clock.parentElement.append(f);
      setTimeout(() => f.remove(), 1100);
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
      fitInView(bomb, manual); // 仕掛けごとに説明書の長さが違うので、替わるたびに見る
    };
    paint();
    tick();
  },

  // 答えを見せる
  answers(s, me, o) {
    const box = document.createElement('div');
    box.className = 'kj-card kjo-ans';
    const w = s.last.winners.map((p) => (p === me ? 'あなた' : esc(o.names[p])));
    box.innerHTML = `<div class="kjo-who">${w.length ? `いちばん早かったのは ${w.join('・')}` : 'だれも解除できませんでした 💥'}</div>`
      + `<ul>${s.qs[s.q].map((m) => `<li><b>${NAMES[m.t]}</b><span>${answerText(m)}</span></li>`).join('')}</ul>`;
    return box;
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
