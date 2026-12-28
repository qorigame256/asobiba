// 一筆書き早解き。点と線の図を、同じ線を2回通らずに全部なぞる。全員に同じ問題を出し、早く描けた人ほど高い点。2〜10人・足りない分は CPU（弱め）。
// 2026-11-06 本人の決定（Claude が出した案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認）:
//   - 点から点へ指でなぞる（点を順に押すだけでもよい）。「1つ戻す」「はじめから」のボタンを付ける。描き始めてよい点の印は付けない。
//   - 難しさは やさしい（点6〜8個）・ふつう（最初。10〜12個）・むずかしい（15個前後）。全員に同じ3問を出し、早く描けた順に 3点・2点・それ以降は1点。
// Claude の判断:
//   - 図は種から作る（makeFigure）。点はますめ（やさしい 3×3・ふつう 4×4・むずかしい 5×4）の上に少しずらして置き、
//     となりの点（たて・よこ・ななめ）を結ぶ線だけを使う。同じますの2本のななめは両方は使わない（交わって点に見えるため）。
//     ますめの上をでたらめに歩いて、歩いた線をそのまま図にするので、必ず一筆で描ける。端が2つある図（描き始めを考える必要がある）になりやすい。
//     線の数は やさしい 8〜11本・ふつう 14〜18本・むずかしい 21〜26本。
//   - なぞり: 今の先の点から、まだ通っていない線でつながる点へ指が来たら進む。1つ前の点へ同じ線で戻ると1つ消える。
//     まだ描いていないときは、どの点からでも始められる。今の先と線でつながっていない点を押しても何もしない。
//   - 送るのは通った点の並び（path）。apply で、となりどうしが線で、全部の線をちょうど1回ずつ通っているか確かめる。
//   - 制限時間は やさしい60秒・ふつう90秒・むずかしい150秒。最初に描けた人から20秒で締め切る（制限時間のほうが先なら制限時間で）。あきらめる（この問題をとばす）もできる。
//   - CPU は やさしいは7割5分・ふつうは6割・むずかしいは4割5分の問題を、制限時間の2.5〜7.5割のころに描く。描かない問題は同じころにあきらめる。
//   - 詳細設定「問題の数」（2026-11-06 の36回目の案。鍵は rounds）: 1問・3問（最初）・5問（数字つなぎ早解きと同じ）。おまかせでは抽選しない（main.js の KEEP_KEYS の rounds）。
// 2026-11-26 の UI・UX の13回目（本人が全部採用。puzzle-games.md）: 答えを見せる間（4秒）に、いちばん速かった人の描き順を早送りで見せる
//   （前は「答えの一例」の線を一度に出していた。だれも描けなかった回と観戦の人の答えは今までどおり答えの一例）。描き順は描けた手の path を局面の paths に覚える。
//   速さは 15パズル早解きと同じ形（party.js の replaySteps。1本0.18秒、0.9〜2.8秒に収める）。
// 詳細設定「問題を描く」（2026-12-22 の63回目の案。本人が選んだ。鍵 author。最初はなし。分かれ目は Claude の判断）:
//   - 始めに全員が、点の並んだ紙に一筆で図を描く（60秒）。描いた図がほかの人への問題になる。1人1問ずつで、「問題の数」は使わない（人数が回数になるので、全員が1回ずつ出題する）。順番は種から。
//   - 描ける線は となりの点（たて・よこ・ななめ）どうし。同じ線は2回描けず、同じますのななめ2本は交わらせない（図を作る決まりと同じ）。線の数は DRAW_E（自動で作る図より少なくてよい）。
//     一筆で描いた図しか送れないので、必ず解ける。描いた順は apply で確かめ、出題するときは点を少しずらし、線は番号の順に並べ直す（描いた順は残さない）。
//   - 時間切れのとき、描いた線が足りていればその図、足りなければゲームが作った図をその人の問題にする（「おまかせ」も同じ。CPU はいつもこれ）。
//   - 出題した人は自分の問題を解かず、解けなかった人の数だけ点が入る。ほかの人の点は今までどおり 3・2・1点。
//   - ありのときだけ局面に figs（席ごとの図。まだなら null）と authors（何問目がだれの図か）を持つ。qs は描き終わるまで空。
//     手 { p, t: 'fig', path: [ますめの点…] | null（おまかせ） } が増え、進行は ready → next → draw（描く）→ close → open … になる。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next …（数字つなぎ早解きと同じ）
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'done', q, path: [点…], ms } / { p, t: 'pass', q }

import { mulberry32, shuffle, esc } from './util.js';
import { since, scoreChips, leaders, winnersText, timeBar, afterBar, afterMs, afterOver, secText, replaySteps, fitInView, cpuAt } from './party.js';
import { pointsOf } from './make10.js';

const READY_MS = 3000;
const SHOWN_MS = 4000;
const GRACE_MS = 1500;
const AFTER_MS = 20000;
export const QUESTIONS = 3;
const ROUNDS = [[3, '3問'], [1, '1問'], [5, '5問']];
const roundsOf = (r) => (ROUNDS.some(([v]) => v === Number(r.rounds)) ? Number(r.rounds) : QUESTIONS);
export const LEVELS = {
  easy: { label: 'やさしい', w: 3, h: 3, v: [6, 8], e: [8, 11], limit: 60000, cpu: 0.75 },
  normal: { label: 'ふつう', w: 4, h: 4, v: [10, 12], e: [14, 18], limit: 90000, cpu: 0.6 },
  hard: { label: 'むずかしい', w: 5, h: 4, v: [14, 16], e: [21, 26], limit: 150000, cpu: 0.45 },
};
export const DRAW_MS = 60000;
export const DRAW_E = { easy: [6, 11], normal: [9, 18], hard: [13, 26] }; // 問題を描く: 線の数
const levelOf = (r) => LEVELS[r.level] ? r.level : 'normal';
const limitOf = (s) => LEVELS[s.level].limit;
const qKey = (s, q = s.q) => `hitofude:${s.seed}:${q}`;
const clone = (s) => ({ ...s, scores: s.scores.slice(), solved: s.solved.slice(), passed: s.passed.slice(), ...(s.figs && { figs: s.figs.slice() }) });
const doneOf = (s, p) => s.solved[p] !== null || s.passed[p];
const ek = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/* ---------- 図を作る（種から。全員同じ） ---------- */

// ますめの点のとなり（たて・よこ・ななめ）
function gridNb(w, h) {
  const out = [];
  for (let i = 0; i < w * h; i++) {
    const x = i % w, y = Math.floor(i / w);
    const a = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h) a.push(ny * w + nx);
    }
    out.push(a);
  }
  return out;
}
// ななめの線 a-b と交わるもう1本のななめ（同じます）
function crossOf(a, b, w) {
  const ax = a % w, ay = Math.floor(a / w), bx = b % w, by = Math.floor(b / w);
  if (ax === bx || ay === by) return null;
  return ek(ay * w + bx, by * w + ax);
}
// 図 = { pts: [[x, y]…]（0〜1）, edges: [[a, b]…]（a < b） }。点の番号は使う点だけで 0 から振り直す
export function makeFigure(level, rnd) {
  const L = LEVELS[level] ?? LEVELS.normal;
  const { w, h } = L;
  const nb = gridNb(w, h);
  for (let tries = 0; tries < 500; tries++) {
    const want = L.e[0] + Math.floor(rnd() * (L.e[1] - L.e[0] + 1));
    let cur = Math.floor(rnd() * w * h);
    const used = new Set();
    const seen = new Set([cur]);
    while (used.size < want) {
      const opts = nb[cur].filter((d) => !used.has(ek(cur, d)) && !used.has(crossOf(cur, d, w) ?? '-'));
      if (!opts.length) break;
      // まだ行っていない点へ少し行きやすく（点が散らばるように）
      const fresh = opts.filter((d) => !seen.has(d));
      const pick = fresh.length && rnd() < 0.55 ? fresh : opts;
      const d = pick[Math.floor(rnd() * pick.length)];
      used.add(ek(cur, d));
      seen.add(d);
      cur = d;
    }
    if (used.size < L.e[0] || seen.size < L.v[0] || seen.size > L.v[1]) continue;
    // 番号を振り直し、点を少しずらす
    const ids = [...seen].sort((a, b) => a - b);
    const idx = new Map(ids.map((g, k) => [g, k]));
    const pts = ids.map((g) => {
      const x = g % w, y = Math.floor(g / w);
      const jx = (rnd() - 0.5) * 0.24, jy = (rnd() - 0.5) * 0.24;
      return [round3((x + 0.5 + jx) / w), round3((y + 0.5 + jy) / h)];
    });
    const edges = [...used].map((k) => k.split('-').map((v) => idx.get(Number(v)))).map(([a, b]) => (a < b ? [a, b] : [b, a])).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    return { w, h, pts, edges };
  }
  return null;
}
// 問題を描く: 紙の上で描いた点の並び → 図（描けない並びなら null）。rnd は点をずらすのに使う
export function drawnFigure(level, path, rnd) {
  const { w, h } = LEVELS[level];
  const [lo, hi] = DRAW_E[level];
  if (!Array.isArray(path) || path.length < lo + 1 || path.length > hi + 1) return null;
  const used = new Set();
  for (let i = 0; i < path.length; i++) {
    if (!Number.isInteger(path[i]) || path[i] < 0 || path[i] >= w * h) return null;
    if (i > 0) { if (!canDraw(used, path[i - 1], path[i], w)) return null; used.add(ek(path[i - 1], path[i])); }
  }
  const ids = [...new Set(path)].sort((a, b) => a - b);
  const idx = new Map(ids.map((g, k) => [g, k]));
  const pts = ids.map((g) => [round3(((g % w) + 0.5 + (rnd() - 0.5) * 0.24) / w), round3((Math.floor(g / w) + 0.5 + (rnd() - 0.5) * 0.24) / h)]);
  const edges = [...used].map((k) => k.split('-').map((v) => idx.get(Number(v)))).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return { w, h, pts, edges };
}
// 紙の上で a から b へ線を引けるか（となりどうし・まだ引いていない・同じますのもう1本のななめが無い）
function canDraw(used, a, b, w) {
  const dx = Math.abs((a % w) - (b % w)), dy = Math.abs(Math.floor(a / w) - Math.floor(b / w));
  return Math.max(dx, dy) === 1 && !used.has(ek(a, b)) && !used.has(crossOf(a, b, w) ?? '-');
}
const autoFigure = (level, rnd) => { for (;;) { const f = makeFigure(level, rnd); if (f) return f; } };
const figRnd = (s, p) => mulberry32((s.seed ^ Math.imul(p + 5, 0x9e3779b1)) >>> 0);
const round3 = (v) => Math.round(v * 1000) / 1000;

// path（点の並び）が、図の全部の線をちょうど1回ずつ通る一筆書きか
export function isTrail(fig, path) {
  if (!Array.isArray(path) || path.length !== fig.edges.length + 1) return false;
  const left = new Set(fig.edges.map(([a, b]) => ek(a, b)));
  for (let i = 0; i < path.length; i++) {
    if (!Number.isInteger(path[i]) || path[i] < 0 || path[i] >= fig.pts.length) return false;
    if (i > 0) {
      const k = ek(path[i - 1], path[i]);
      if (!left.has(k)) return false;
      left.delete(k);
    }
  }
  return left.size === 0;
}
// 一筆書きの道を1つ作る（CPU と自動確認が使う）。奇数の線が出ている点があればそこから始める
export function eulerPath(fig) {
  const adj = fig.pts.map(() => []);
  fig.edges.forEach(([a, b], i) => { adj[a].push([b, i]); adj[b].push([a, i]); });
  const odd = adj.map((a, v) => (a.length % 2 ? v : -1)).filter((v) => v >= 0);
  const start = odd.length ? odd[0] : fig.edges[0][0];
  const usedE = new Uint8Array(fig.edges.length);
  const ptr = adj.map(() => 0);
  const st = [start], out = [];
  while (st.length) {
    const v = st[st.length - 1];
    while (ptr[v] < adj[v].length && usedE[adj[v][ptr[v]][1]]) ptr[v]++;
    if (ptr[v] === adj[v].length) { out.push(st.pop()); continue; }
    const [u, i] = adj[v][ptr[v]];
    usedE[i] = 1;
    st.push(u);
  }
  return out.reverse();
}
export const degreesOf = (fig) => {
  const d = fig.pts.map(() => 0);
  for (const [a, b] of fig.edges) { d[a]++; d[b]++; }
  return d;
};

/* ---------- ゲーム ---------- */

let pen = null; // 問題を描く: この端末で描いている図 { key, path, sent }
let loc = null; // この端末で描いている道 { key, path, sent }
let ui = null;
let fitKey = null; // 低い画面で盤まで送ったのはどの問題か
const cpuPlan = new Map();

export default {
  id: 'hitofude',
  name: '一筆書き早解き',
  icon: '➰',
  desc: '同じ線を2回通らずに、図を一筆でなぞる。早く描けた人ほど高い点',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'level', label: '難しさ', desc: 'やさしい: 点6〜8個／ふつう: 点10〜12個／むずかしい: 点15個くらい', def: 'normal', choices: Object.entries(LEVELS).map(([k, v]) => [k, v.label]) },
    { key: 'rounds', label: '問題の数', desc: '1回の対局で描く問題の数', def: 3, choices: ROUNDS },
    { key: 'author', label: '問題を描く', desc: '始めに全員が一筆で図を描き、それがほかの人への問題になる（1人1問。「問題の数」は使わない）。解けなかった人の数だけ、描いた人に点', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { level: 'normal', ...rules };
    const level = levelOf(r);
    if (r.author !== 'on') delete r.author; // なしのときは局面の形を今までと同じにする
    else return { n, seed, rules: r, level, qs: [], figs: Array(n).fill(null), q: -1, phase: 'ready', solved: Array(n).fill(null), passed: Array(n).fill(false), scores: Array(n).fill(0), last: null, log: [], step: 0 };
    const rnd = mulberry32(seed);
    const qs = [];
    while (qs.length < roundsOf(r)) { const f = makeFigure(level, rnd); if (f) qs.push(f); }
    return { n, seed, rules: r, level, qs, q: -1, phase: 'ready', solved: Array(n).fill(null), passed: Array(n).fill(false), scores: Array(n).fill(0), last: null, log: [], step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'draw' ? s.figs[p] === null : s.phase === 'open'; },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' || a.phase === 'draw' ? 'question' : b.last.winners.includes(me) ? 'correct' : 'pop';
    return m.p === me ? (m.t === 'done' ? 'correct' : m.t === 'fig' ? 'place' : 'pop') : 'pop';
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    if (s.phase === 'draw') return 'みんなへの問題を一筆で描こう';
    if (s.phase === 'open') return `第${s.q + 1}問 / ${s.qs.length}`;
    return `第${s.q + 1}問の結果`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'draw') return s.figs.every((f) => f !== null) ? { key: 'drawn', ms: GRACE_MS, move: { t: 'close' } } : { key: 'draw', ms: DRAW_MS + GRACE_MS, move: { t: 'close' } };
    if (s.phase === 'open') {
      if ([...Array(s.n).keys()].every((p) => doneOf(s, p))) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      if (s.solved.some((v) => v !== null)) return { key: 'solved' + s.q, ms: afterMs(qKey(s), limitOf(s), AFTER_MS, GRACE_MS), move: { t: 'close' } };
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
        if (s.figs && !s.authors) { s.phase = 'draw'; return s; }
        if (s.q + 1 >= s.qs.length) { s.phase = 'end'; return s; }
        s.q += 1;
        s.phase = 'open';
        s.solved = Array(s.n).fill(null);
        s.passed = Array(s.n).fill(false);
        s.paths = Array(s.n).fill(null);
        if (s.authors) s.passed[s.authors[s.q]] = true; // 出題した人は解かない
        return s;
      }
      if (m.t === 'close' && s0.phase === 'draw') {
        const s = clone(s0);
        s.step += 1;
        s.figs = s.figs.map((f, p) => f || autoFigure(s.level, figRnd(s, p)));
        s.authors = shuffle(s.figs.map((_, p) => p), mulberry32((s.seed ^ 0x51ed27) >>> 0));
        s.qs = s.authors.map((p) => s.figs[p]);
        s.phase = 'shown';
        return this.apply(s, { p: -1, t: 'next' });
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const times = s.solved.filter((v) => v !== null);
        const best = times.length ? Math.min(...times) : null;
        const winners = best === null ? [] : s.solved.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0);
        const pts = pointsOf(s.solved);
        const by = s.authors?.[s.q] ?? null;
        if (by !== null) pts[by] = s.solved.filter((v, p) => p !== by && v === null).length; // 解けなかった人の数
        pts.forEach((v, p) => { s.scores[p] += v; });
        s.last = { winners, pts };
        s.log = [...s0.log, { solved: s.solved.slice(), winners, ...(by !== null && { by, pt: pts[by] }) }];
        return s;
      }
      return null;
    }
    if (m.t === 'fig') {
      if (s0.phase !== 'draw' || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || s0.figs[m.p] !== null) return null;
      const f = m.path === null ? autoFigure(s0.level, figRnd(s0, m.p)) : drawnFigure(s0.level, m.path, figRnd(s0, m.p));
      if (!f) return null;
      const s = clone(s0);
      s.step += 1;
      s.figs[m.p] = f;
      return s;
    }
    if (s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || doneOf(s0, m.p)) return null;
    if (m.t === 'pass') { const s = clone(s0); s.step += 1; s.passed[m.p] = true; return s; }
    if (m.t !== 'done' || typeof m.ms !== 'number' || !(m.ms >= 0) || m.ms > limitOf(s0) + 500) return null;
    if (!isTrail(s0.qs[s0.q], m.path)) return null;
    const s = clone(s0);
    s.step += 1;
    s.solved[m.p] = Math.round(m.ms);
    s.paths = (s0.paths ?? Array(s0.n).fill(null)).slice(); // 描き順（答えを見せる間の早送りに使う）
    s.paths[m.p] = m.path.slice();
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' ? 300 : 500; },
  cpu(s, p, rules, took) {
    if (s.phase === 'draw') return s.figs[p] === null && since(`hitofude:draw:${s.seed}`) >= cpuAt(`hitofude:draw:${s.seed}`, took, 3000 + p * 700, DRAW_MS) ? { t: 'fig', path: null } : null;
    if (afterOver(qKey(s), AFTER_MS)) return null; // だれかが解いたあとの短い帯が0になったら答えない（締め切りの猶予の間に答えていた。2026-11-26 の Codex の点検）
    if (s.phase !== 'open' || doneOf(s, p)) return null;
    const key = qKey(s) + ':' + p;
    let plan = cpuPlan.get(key);
    if (!plan) {
      plan = { at: limitOf(s) * (0.25 + Math.random() * 0.5), ok: Math.random() < LEVELS[s.level].cpu, done: false };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 200) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    const t = since(qKey(s));
    if (plan.done || t < cpuAt(qKey(s), took, plan.at, limitOf(s))) return null;
    plan.done = true;
    if (!plan.ok) return { t: 'pass', q: s.q };
    return { t: 'done', q: s.q, path: eulerPath(s.qs[s.q]), ms: Math.round(t) };
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    // だれかが描けたかどうかは盤を作り直す条件に入れない（なぞっている途中の指が切れるため。数字つなぎ早解きと同じ）。残り時間の帯だけ替える
    const mount = `${s.seed}:${s.q}:${s.phase}:${me}:${me !== null && (s.phase === 'draw' ? s.figs[me] !== null : doneOf(s, me))}:${!!o.canMove}`;
    const anySolved = s.solved.some((v) => v !== null);
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const by = s.phase === 'open' || s.phase === 'shown' ? s.authors?.[s.q] ?? null : null; // この問題を描いた人
    const whoText = (p) => (p === me ? 'あなた' : o.names[p]);
    const extra = (p) => {
      if (s.phase === 'draw') return s.figs[p] !== null ? '<span class="pt-ok">描けた！</span>' : '';
      if (p === by) return s.phase === 'open' ? '<span class="pt-ok">出題</span>' : `<span class="pt-ok">出題 +${s.last.pts[p]}</span>`;
      if (s.phase === 'open') return s.solved[p] !== null ? '<span class="pt-ok">描けた！</span>' : s.passed[p] ? '<span class="pt-ng">あきらめ</span>' : '';
      if (s.phase !== 'shown' || !s.last) return '';
      if (s.solved[p] !== null) return `<span class="pt-ok">○ ${secText(s.solved[p])} +${s.last.pts[p]}</span>`;
      return '<span class="pt-ng">―</span>';
    };
    const chips = scoreChips(o, s.scores, { won, extra, steady: true });
    if (ui?.mount === mount && root.contains(ui.wrap)) {
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      if (ui.bar && ui.anySolved !== anySolved) { ui.anySolved = anySolved; ui.bar(); }
      return;
    }

    root.innerHTML = '';
    root.className = 'board kj ft';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    ui = { mount, wrap, chips };
    wrap.append(chips);
    root.append(wrap);
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    const card = document.createElement('div');
    card.className = 'kj-card';
    wrap.append(card);
    if (s.phase === 'ready') {
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">${LEVELS[s.level].label}・${s.figs ? 'まず全員が一筆で図を描き、それがほかの人への問題になります' : `全${s.qs.length}問・同じ線を2回通らずに、全部の線を一筆でなぞろう`}</div>`;
      return;
    }
    if (s.phase === 'draw') { this.renderDraw(wrap, card, s, o, me); return; }
    const key = qKey(s);
    const limit = limitOf(s);
    card.innerHTML = '';
    if (by !== null) {
      const t = document.createElement('div');
      t.className = 'ft-by';
      t.textContent = `✏️ ${whoText(by)}が描いた問題${s.phase === 'shown' ? `　解けなかった人 ${s.last.pts[by]}人 → +${s.last.pts[by]}点` : ''}`;
      card.append(t);
    }
    if (s.phase === 'open') {
      since(key);
      const box = document.createElement('div');
      card.append(box);
      ui.anySolved = anySolved;
      ui.bar = () => {
        box.innerHTML = `<div class="kj-sub"${ui.anySolved ? '' : ' style="visibility:hidden"'}>だれかが描けた！ もうすぐ締め切り</div>`; // 行の場所はいつも空けておく（出たときに下の盤がずれて、なぞる所が外れないように）
        box.append(ui.anySolved ? afterBar(key, limit, AFTER_MS) : timeBar(key, limit, { secs: true }));
      };
      ui.bar();
    }
    // いちばん速かった人の描き順（答えを見せる間に早送りで見せる。2026-11-26 の UI・UX の13回目）。同じなら席の番号の小さい人
    const route = s.phase === 'shown' && s.last.winners.length ? s.paths?.[s.last.winners[0]] ?? null : null;
    let routeK = route ? 0 : -1;
    if (s.phase !== 'open') {
      const t = document.createElement('div');
      t.className = 'kj-sub';
      t.textContent = s.last.winners.length ? `いちばん速かったのは ${s.last.winners.map((p) => (p === me ? 'あなた' : o.names[p])).join('・')}${route ? '（描き順を早送り）' : ''}` : 'だれも描けませんでした';
      card.append(t);
    }

    const fig = s.qs[s.q];
    const W = fig.w, H = fig.h;
    const adj = new Map(); // 'a-b' → 線がある
    for (const [a, b] of fig.edges) adj.set(ek(a, b), true);
    if (loc?.key !== key) loc = { key, path: [], sent: false };
    const playing = s.phase === 'open' && me !== null && o.canMove && !doneOf(s, me) && !loc.sent;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'ft-board' + (playing ? ' live' : ''));
    const note = document.createElement('p');
    note.className = 'cc-log';
    const P = (v) => [fig.pts[v][0] * W, fig.pts[v][1] * H];
    const usedSet = () => {
      const u = new Set();
      for (let i = 1; i < loc.path.length; i++) u.add(ek(loc.path[i - 1], loc.path[i]));
      return u;
    };
    const draw = () => {
      // 答えを見せる場面と観戦の人は、一筆書きの道の1つを描く
      const showAns = s.phase !== 'open' || me === null;
      const path = route ? route.slice(0, routeK + 1) : showAns ? eulerPath(fig) : loc.path;
      const used = new Set();
      for (let i = 1; i < path.length; i++) used.add(ek(path[i - 1], path[i]));
      let html = '';
      for (const [a, b] of fig.edges) {
        const [x1, y1] = P(a), [x2, y2] = P(b);
        html += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="ft-edge${used.has(ek(a, b)) ? ' on' : ''}"/>`;
      }
      const tip = path.length ? path[path.length - 1] : -1;
      fig.pts.forEach((_, v) => {
        const [x, y] = P(v);
        html += `<circle cx="${x}" cy="${y}" r=".16" class="ft-pt${v === tip && (!showAns || (route && routeK < route.length - 1)) ? ' tip' : ''}${showAns && v === path[0] ? ' start' : ''}"/>`;
      });
      svg.innerHTML = html;
      note.textContent = route ? '赤い丸から描き始めた順（いちばん速かった人の描き順）' : s.phase !== 'open' ? '赤い丸から描き始めると一筆で描けます（答えの一例）' : me === null ? '観戦中（答えの一例を見ています）'
        : s.solved[me] !== null || loc.sent ? `描けた！（${s.solved[me] !== null ? secText(s.solved[me]) : '送っています…'}）ほかの人を待っています`
        : by === me ? 'あなたが描いた問題です。解けなかった人の数だけ点が入ります'
        : s.passed[me] ? 'あきらめました。ほかの人を待っています'
        : loc.path.length ? `なぞった線 ${loc.path.length - 1} / ${fig.edges.length}` : `好きな点から描き始めよう（線 ${fig.edges.length} 本）`;
    };
    const finish = () => {
      if (loc.sent || !playing || loc.path.length !== fig.edges.length + 1) return;
      if (!isTrail(fig, loc.path)) return;
      const ms = Math.round(since(key));
      if (ms >= limit || afterOver(key, AFTER_MS)) return;
      loc.sent = true;
      svg.classList.remove('live');
      o.onMove({ t: 'done', q: s.q, path: loc.path.slice(), ms });
    };
    // なぞり: 指の下の点（近いものだけ）
    const ptAt = (e, reach) => {
      const r = svg.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * W, y = ((e.clientY - r.top) / r.height) * H;
      let best = -1, bd = reach;
      fig.pts.forEach((_, v) => { const [px, py] = P(v); const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = v; } });
      return best;
    };
    // v へ進む（進めたら true）。1つ前の点へ同じ線で戻ったら1つ消す
    const stepTo = (v) => {
      const path = loc.path;
      if (v < 0) return false;
      if (!path.length) { path.push(v); return true; }
      const tip = path[path.length - 1];
      if (v === tip) return false;
      if (path.length >= 2 && v === path[path.length - 2]) { path.pop(); return true; }
      const k = ek(tip, v);
      if (!adj.has(k) || usedSet().has(k)) return false;
      path.push(v);
      return true;
    };
    let cur = null;
    svg.onpointerdown = (e) => {
      if (!playing || e.isPrimary === false) return;
      const v = ptAt(e, 0.42);
      if (v < 0) return;
      e.preventDefault();
      cur = { id: e.pointerId };
      try { svg.setPointerCapture?.(e.pointerId); } catch { /* 取り込めなくても動く */ }
      // まだ描いていなければそこから始める。描いている途中なら、今の先から線でつながる点へ進む（押していくだけでも描ける）
      if (!loc.path.length || v !== loc.path[loc.path.length - 1]) stepTo(v);
      draw();
      finish();
    };
    svg.onpointermove = (e) => {
      if (!cur || e.pointerId !== cur.id || !playing) return;
      const v = ptAt(e, 0.3);
      if (v >= 0 && stepTo(v)) { draw(); finish(); }
    };
    const up = (e) => { if (cur && e.pointerId === cur.id) cur = null; };
    svg.onpointerup = up;
    svg.onpointercancel = up;
    draw();
    if (route) replaySteps(key, svg, route.length - 1, Math.min(2800, Math.max(900, (route.length - 1) * 180)), (k) => { routeK = k; draw(); });
    wrap.append(svg, note);
    if (playing) {
      const row = document.createElement('div');
      row.className = 'tg-btns';
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'btn ghost';
      back.textContent = '↩ 1つ戻す';
      back.onclick = () => { if (!loc.sent) { loc.path.pop(); draw(); } };
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'btn ghost';
      clear.textContent = 'はじめから';
      clear.onclick = () => { if (!loc.sent) { loc.path = []; draw(); } };
      const pass = document.createElement('button');
      pass.type = 'button';
      pass.className = 'btn ghost kj-pass';
      pass.textContent = 'あきらめる（この問題をとばす）';
      pass.onclick = () => { pass.disabled = true; o.onMove({ t: 'pass', q: s.q }); };
      row.append(back, clear, pass);
      wrap.append(row);
      if (fitKey !== key) { fitKey = key; fitInView(svg, row); } // 低い画面でも図が全部見えるように（1問に1回だけ）
    }
  },

  // 問題を描く: 点の並んだ紙に、一筆で図を描く
  renderDraw(wrap, card, s, o, me) {
    const key = `hitofude:draw:${s.seed}`;
    since(key);
    const { w: W, h: H } = LEVELS[s.level];
    const [lo, hi] = DRAW_E[s.level];
    card.innerHTML = '';
    card.append(timeBar(key, DRAW_MS, { secs: true }));
    if (me === null) { card.insertAdjacentHTML('beforeend', '<div class="kj-sub">みんなが問題を描いています</div>'); return; }
    if (pen?.key !== key + me) pen = { key: key + me, path: [], sent: false };
    const mine = pen;
    const live = () => s.figs[me] === null && o.canMove && !mine.sent;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('class', 'ft-board ft-draw' + (live() ? ' live' : ''));
    const note = document.createElement('p');
    note.className = 'cc-log';
    const P = (v) => [(v % W) + 0.5, Math.floor(v / W) + 0.5];
    const row = document.createElement('div');
    row.className = 'tg-btns';
    const btn = (cls, text, f) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ' + cls; b.textContent = text; b.onclick = f; row.append(b); return b; };
    const send = (path) => {
      if (!live() || !svg.isConnected) return;
      mine.sent = true;
      o.onMove({ t: 'fig', path });
      draw();
    };
    const usedOf = () => { const u = new Set(); for (let i = 1; i < mine.path.length; i++) u.add(ek(mine.path[i - 1], mine.path[i])); return u; };
    const go = btn('ft-go', 'この図を出題する', () => { if (mine.path.length > lo) send(mine.path.slice()); }); // いちばん上（スマホで画面の下に隠れないように）
    const back = btn('ghost', '↩ 1つ戻す', () => { if (live()) { mine.path.pop(); draw(); } });
    const clear = btn('ghost', 'はじめから', () => { if (live()) { mine.path = []; draw(); } });
    const auto = btn('ghost', 'おまかせ', () => send(null));
    const draw = () => {
      const path = mine.path, used = usedOf(), tip = path.at(-1), lines = Math.max(0, path.length - 1);
      let html = '';
      for (let i = 1; i < path.length; i++) { const [x1, y1] = P(path[i - 1]), [x2, y2] = P(path[i]); html += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="ft-edge on"/>`; }
      for (let v = 0; v < W * H; v++) {
        const [x, y] = P(v);
        const next = live() && tip !== undefined && lines < hi && canDraw(used, tip, v, W);
        html += `<circle cx="${x}" cy="${y}" r=".16" class="ft-pt${v === tip ? ' tip' : ''}${next ? ' next' : ''}"/>`;
      }
      svg.innerHTML = html;
      const can = live();
      svg.classList.toggle('live', can);
      back.disabled = clear.disabled = !can || !path.length;
      auto.disabled = !can;
      go.disabled = !can || lines < lo;
      note.textContent = !can ? '出題する図が決まりました。ほかの人を待っています' : `線 ${lines}本（${lo}〜${hi}本）。${lines < lo ? `あと${lo - lines}本` : lines >= hi ? 'これ以上は描けません' : '出題できます'}`;
    };
    const ptAt = (e, reach) => {
      const b = svg.getBoundingClientRect();
      const x = ((e.clientX - b.left) / b.width) * W, y = ((e.clientY - b.top) / b.height) * H;
      let best = -1, bd = reach;
      for (let v = 0; v < W * H; v++) { const [px, py] = P(v); const d = Math.hypot(px - x, py - y); if (d < bd) { bd = d; best = v; } }
      return best;
    };
    const stepTo = (v) => {
      const path = mine.path;
      if (v < 0 || v === path.at(-1)) return;
      if (!path.length) path.push(v);
      else if (path.length >= 2 && v === path.at(-2)) path.pop();
      else if (path.length <= hi && canDraw(usedOf(), path.at(-1), v, W)) path.push(v);
      else return;
      draw();
    };
    let cur = null;
    svg.onpointerdown = (e) => {
      if (!live() || e.isPrimary === false) return;
      const v = ptAt(e, 0.45);
      if (v < 0) return;
      e.preventDefault();
      cur = e.pointerId;
      try { svg.setPointerCapture?.(e.pointerId); } catch { /* 取り込めなくても動く */ }
      stepTo(v);
    };
    svg.onpointermove = (e) => { if (cur === e.pointerId && live()) stepTo(ptAt(e, 0.3)); };
    svg.onpointerup = svg.onpointercancel = (e) => { if (cur === e.pointerId) cur = null; };
    draw();
    wrap.append(svg, note, row);
    if (live()) fitInView(svg, row); // 低い画面でも「この図を出題する」が見えるように（2026-12-22 の点検。紙の上からはページを送れない）
    // 時間が来たら、線が足りていればその図を送る（足りなければホストの締め切りがおまかせの図にする）
    if (live()) setTimeout(() => { if (mine.path.length > lo) send(mine.path.slice()); }, Math.max(0, DRAW_MS - since(key)));
  },

  review(s, me, o) {
    const box = document.createElement('details');
    box.className = 'kj-review mk-review';
    box.open = true;
    const sum = document.createElement('summary');
    sum.textContent = `📝 ふりかえり（全${s.log.length}問）`;
    const list = document.createElement('ol');
    s.log.forEach((x, q) => {
      const li = document.createElement('li');
      const fast = x.winners.map((p) => (p === me ? 'あなた' : o.names?.[p] ?? ''));
      const mine = me === null ? '' : x.by === me ? `✏️ 出題 +${x.pt}` : x.solved[me] !== null ? `⭕ ${secText(x.solved[me])}` : '❌';
      li.innerHTML = `<span class="mk-rv-n">${q + 1}</span><span>${mine}</span><span class="mk-rv-who">${fast.length ? '⚡' + esc(fast.join('・')) : '―'}${x.by !== undefined && x.by !== me ? `（✏️${esc(o.names?.[x.by] ?? '')}）` : ''}</span>`;
      list.append(li);
    });
    box.append(sum, list);
    return box;
  },
};
