// 迷路早抜け。全員に同じ迷路を出し、左上のスタートから右下のゴールへ早く着いた人ほど高い点。2〜10人・足りない分は CPU。
// 2026-10-29 本人の決定（Claude が出した案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認）:
//   - 画面の矢印ボタン・迷路を指でなぞる・PC の矢印キーのどれでも動ける。
//   - 同じ迷路を3問。早く出た順に 3点・2点・それ以降は1点（15パズル早解きとそろえた）。
//   - 迷路の大きさは詳細設定で 小・中（最初）・大。
//   - ほかの人の位置が見える。
//   - 詳細設定「暗やみ」（なし（最初）・あり。2026-10-29 本人が選んだ案）: 自分のまわりしか見えない。
// Claude の判断:
//   - 暗やみで見えるのは、自分のいるマスから縦横2マスずつ（5×5）と、一度通ったマス。🏁 とほかの人の丸は暗い所でも見える。
//     ゴールしたか・あきらめたか・結果を見せる間は全部見える。観戦の人も全部見える。制限時間は1.5倍、CPU の目安の時間は1.3倍。
//   - 迷路は種から作る（スタートからゴールへの道は1つだけ）。小 9×9・中 13×13・大 18×18。
//     2026-10-30 本人の「簡単すぎる」で、小 7・中 10・大 14 から広げ、作り方も穴掘り法（長い1本道ができ、たどれば着く）から
//     「伸ばす先を半分は一番新しいマス、半分は今までのマスから無作為に選ぶ」作り方に替えた（分かれ道と短い行き止まりが増え、道を目で追いにくい）。
//   - 制限時間は 小75秒・中120秒・大200秒（2026-10-30 に 60・90・150秒から延ばした）。最初に着いた人から20秒で締め切る（制限時間のほうが先なら制限時間で）。全員着くかあきらめたら1.5秒（15パズル早解きと同じ）。
//   - 送るのはゴールまでの動き（U・D・L・R の文字列）。apply で壁を抜けずにゴールへ着くかを確かめる。
//   - ほかの人の位置は見た目だけなので手の一覧に入れず、動くたびに送りっぱなしにする（o.stream。0.12秒より短い間は1回にまとめる）。CPU の位置は出さない。
//   - なぞるときは、指のあるマスへ向かって、壁に当たるまで1マスずつ進む。
//   - CPU は大きさごとの目安の時間（小28秒・中50秒・大90秒。2026-10-30 に 20・35・60秒から）の半分〜1.5倍で着く。1割の問題はあきらめる。
// 2026-11-22 本人の依頼（「ほかの人について行って、ゴールが近づいたときだけ考える戦法が強すぎる。むだな道を行かないほど点が上がる設定を追加」）と選択（Claude の推奨を承認）:
//   - 詳細設定「順位の決め方」（鍵は rank）: 早さ（最初）・歩数。歩数では、ゴールした人のうち歩いた数（送る動きの文字数。戻った分も数える）の少ない順に 3点・2点・それ以降は1点、
//     同じ歩数なら早く着いた方が上。歩数のときは、ほかの人の位置を見せない（ついて行けないように。位置を送ること自体をやめる）。
//   Claude の判断: 歩数の局面だけ walks（席ごとの歩数）を持つ（早さのときの局面は前と全く同じ形）。遊んでいる間は自分の歩いた数を出す。
//   CPU は、歩数のときは最短の道に寄り道（行けるほうへ1歩出て戻る）を最短の 1〜6割ぶん足して送る（いつも最短だと人が勝てないため）。おまかせで抽選してよい。
// 2026-11-26 の UI・UX の13回目（本人が全部採用。puzzle-games.md）: 答えを見せる間（4秒）に、いちばん速かった人（歩数のときはいちばん少ない歩数の人）の通った道を、
//   その人の色の線で早送りで伸ばす（行き止まりへ入って戻った分もそのまま）。道はゴールの手の seq を局面の seqs に覚える。速さは 15パズル早解きと同じ（party.js の replaySteps）。
// 2026-12-14 の59回目の案「近道の鍵」（本人がおすすめの6つを選んだうちの1つ。分かれ目は Claude の判断。puzzle-games.md の「迷路早抜け」）:
//   - 詳細設定「近道の鍵」（鍵は key）: 迷路のどこかに扉 🚪 と鍵 🔑 が1つずつある。先に鍵を拾った1人だけが、扉のマスに入るとゴールの近くの出口 ✨ へ出られる（出口から扉へは戻れない）。
//   - 扉・出口・鍵は種と何問目かから決める（makeKey。迷路そのものは変えない。決め方は makeKey の上のコメント）。
//     壁を開ける近道にしなかったのは、この迷路はゴールまでの道がほぼ一直線で、どの壁を開けても1割ほどしか縮まないため（2026-12-14 に測った）。
//   - 扉を通る1歩は、動きの文字列に 'W' と書く（扉のマスで 'W' → 出口のマス）。画面では、持ち主が扉のマスに入ると自動で 'W' を足す。
//   - 鍵を拾ったら、拾うまでの道と時刻を手 { t: 'key', q, seq, ms } で送る。持ち主は ms の小さい人（届いた順で決めない。早押しと同じ考え方）。
//     ただし持ち主がもうゴールしていたら、あとから小さい ms が届いても変えない（ゴールした道が扉を通っていても崩れないように）。
//   - 自分の画面では、局面で持ち主になってから扉を通れる。あとから小さい ms の人に鍵を取られたら、扉のマスまで戻す。
//   - 鍵 🔑 と扉は暗やみでも見える。局面は、ありのときだけ kd（問題ごとの鍵と扉）・holder・holdMs を持つ（なしでは局面の形が前と同じ）。
//   - CPU は4割の問題で鍵を取りに行く（まだだれも持っていなければ、ゴールの目安の時刻の半分で拾い、持ち主になったらゴールの時刻が2割早まる。道は doorPath）。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next …（15パズル早解きと同じ）
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'done', q, seq, ms } / { p, t: 'pass', q } / { p, t: 'key', q, seq, ms }（近道の鍵）

import { mulberry32, esc, keyForGame, tapUp } from './util.js';
import { since, scoreChips, leaders, winnersText, timeBar, afterBar, afterMs, afterOver, secText, SEAT_COLORS, replaySteps, cpuAt } from './party.js';
import { pointsOf } from './make10.js';

const READY_MS = 3000;
const SHOWN_MS = 4000;
const GRACE_MS = 1500;
const AFTER_MS = 20000;
const ROUNDS = 3;
const SIZES = { s: 9, m: 13, l: 18 };
const LIMITS = { s: 75000, m: 120000, l: 200000 };
const CPU_BASE = { s: 28000, m: 50000, l: 90000 };
const DIRS = { U: [0, -1, 1], R: [1, 0, 2], D: [0, 1, 4], L: [-1, 0, 8] }; // 動き・その向きに開いている印
const BACK = { U: 'D', D: 'U', L: 'R', R: 'L' };

const DARK_SEE = 2; // 暗やみで見える、自分のまわりのマスの数
const levelOf = (r) => (SIZES[r.level] ? r.level : 'm');
const limitOf = (s) => LIMITS[s.level] * (s.rules.dark ? 1.5 : 1);
const qKey = (s, q = s.q) => `meiro:${s.seed}:${q}`;
const clone = (s) => ({ ...s, scores: s.scores.slice(), solved: s.solved.slice(), passed: s.passed.slice(), ...(s.walks ? { walks: s.walks.slice() } : {}) });
const doneOf = (s, p) => s.solved[p] !== null || s.passed[p];

// 種から迷路を作る。返り値はマスごとの開いている向きの印（上1・右2・下4・左8）の配列
export function makeMaze(n, rnd) {
  const open = Array(n * n).fill(0);
  const seen = Array(n * n).fill(false);
  const stack = [0]; // 伸ばしている途中のマス
  seen[0] = true;
  while (stack.length) {
    const k = rnd() < 0.5 ? stack.length - 1 : Math.floor(rnd() * stack.length);
    const c = stack[k];
    const x = c % n, y = Math.floor(c / n);
    const next = Object.entries(DIRS).filter(([, [dx, dy]]) => {
      const nx = x + dx, ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < n && ny < n && !seen[ny * n + nx];
    });
    if (!next.length) { stack.splice(k, 1); continue; }
    const [d, [dx, dy, bit]] = next[Math.floor(rnd() * next.length)];
    const to = (y + dy) * n + x + dx;
    open[c] |= bit;
    open[to] |= DIRS[BACK[d]][2];
    seen[to] = true;
    stack.push(to);
  }
  return open;
}
// c から d へ動けるなら動いた先、動けなければ -1
export function stepOf(maze, n, c, d) {
  if (!DIRS[d] || !(maze[c] & DIRS[d][2])) return -1;
  return c + DIRS[d][0] + DIRS[d][1] * n;
}
export function walk(maze, n, seq) {
  if (typeof seq !== 'string' || seq.length > 4000 || !/^[UDLR]*$/.test(seq)) return -1;
  let c = 0;
  for (const d of seq) { c = stepOf(maze, n, c, d); if (c < 0) return -1; }
  return c;
}
// スタートからゴールまでの道（CPU が使う）
export function solve(maze, n) {
  const prev = Array(n * n).fill(null);
  prev[0] = '';
  const q = [0];
  while (q.length) {
    const c = q.shift();
    if (c === n * n - 1) break;
    for (const d of 'UDLR') {
      const t = stepOf(maze, n, c, d);
      if (t >= 0 && prev[t] === null) { prev[t] = prev[c] + d; q.push(t); }
    }
  }
  return prev[n * n - 1];
}
// 最短の道に寄り道（行ける向きへ1歩出て戻る）を extra 回足す（歩数で順位を決めるときの CPU）
export function detour(maze, n, path, extra, rnd) {
  const cells = [0];
  for (const d of path) cells.push(stepOf(maze, n, cells.at(-1), d));
  const at = new Map(); // 道の何歩目のあとに、どの寄り道を入れるか
  for (let k = 0; k < extra; k++) {
    const i = Math.floor(rnd() * (cells.length - 1));
    const opts = 'UDLR'.split('').filter((d) => stepOf(maze, n, cells[i], d) >= 0);
    const d = opts[Math.floor(rnd() * opts.length)];
    at.set(i, (at.get(i) ?? '') + d + BACK[d]);
  }
  let out = '';
  for (let i = 0; i <= path.length; i++) out += (at.get(i) ?? '') + (path[i] ?? '');
  return out;
}
const stepsMode = (s) => s.rules.rank === 'steps';

// 近道の鍵: 扉（door = { d: 扉のマス, e: 出口のマス }）も通れる1歩。'W' は扉のマスで扉に入る（出口へ出る）
export function stepD(maze, n, c, d, door) {
  if (d === 'W') return door && c === door.d ? door.e : -1;
  return stepOf(maze, n, c, d);
}
export function walkD(maze, n, seq, door) {
  if (typeof seq !== 'string' || seq.length > 4000 || !/^[UDLRW]*$/.test(seq)) return -1;
  let c = 0;
  for (const d of seq) { c = stepD(maze, n, c, d, door); if (c < 0) return -1; }
  return c;
}
// from から全部のマスへの歩数と、そのマスへの道（扉は通らない）
function bfs(maze, n, from) {
  const dist = Array(n * n).fill(-1);
  const way = Array(n * n).fill(null);
  dist[from] = 0;
  way[from] = '';
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    for (const d of 'UDLR') {
      const to = stepOf(maze, n, c, d);
      if (to >= 0 && dist[to] < 0) { dist[to] = dist[c] + 1; way[to] = way[c] + d; q.push(to); }
    }
  }
  return { dist, way };
}
// 鍵を持つ人の、スタートからゴールまでの道（扉を通る）
export function doorPath(maze, n, door) {
  const a = bfs(maze, n, 0).way[door.d];
  const b = bfs(maze, n, door.e).way[n * n - 1];
  return a + 'W' + b;
}
// 鍵を拾ってから扉を通ってゴールまでの道（CPU が使う）
export function keyDoorPath(maze, n, key, door) {
  return bfs(maze, n, 0).way[key] + bfs(maze, n, key).way[door.d] + 'W' + bfs(maze, n, door.e).way[n * n - 1];
}
// q 問目の鍵と扉: { key: 鍵のマス, door: { d: 扉のマス, e: 出口のマス } }
//   この迷路はスタートからゴールまでの道がほぼ一直線（縦横の差の合計に近い）なので、壁を開ける近道ではほとんど縮まない（2026-12-14 に測った）。
//   そこで扉は「入るとゴールの近くの出口へ出る」1つの扉にする。出口はゴールまで 2〜15% の所、扉はスタートから 25〜50% の所で道から外れたマス、
//   鍵は道から外れたマスで、拾って扉を通るとゴールまで 6〜8割半の歩数になる所（寄り道するかどうかが分かれ目になるように）。
export function makeKey(maze, n, seed, q) {
  const rnd = mulberry32((seed * 31 + q * 101 + 977) >>> 0);
  const goal = n * n - 1;
  const S = bfs(maze, n, 0).dist, G = bfs(maze, n, goal).dist;
  const L = S[goal];
  const onPath = new Set([0]);
  let c = 0;
  for (const d of solve(maze, n)) { c = stepOf(maze, n, c, d); onPath.add(c); }
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const cells = [...Array(n * n).keys()];
  const near = (f, lo, hi) => cells.filter((k) => f(k) >= lo && f(k) <= hi);
  const es = cells.filter((k) => k !== goal && G[k] >= 2 && G[k] <= Math.max(3, L * 0.15));
  const e = pick(es.length ? es : [cells.reduce((b, k) => (k !== goal && G[k] > 0 && G[k] < G[b] ? k : b), 0)]);
  let ds = near((k) => S[k], L * 0.25, L * 0.5).filter((k) => !onPath.has(k));
  if (!ds.length) ds = cells.filter((k) => !onPath.has(k) && k !== e);
  const d = pick(ds);
  const D = bfs(maze, n, d).dist;
  const total = (k) => S[k] + D[k] + 1 + G[e];
  const ks = cells.filter((k) => !onPath.has(k) && k !== d && k !== e && S[k] >= 3);
  const fit = ks.filter((k) => total(k) >= L * 0.6 && total(k) <= L * 0.85);
  const key = fit.length ? pick(fit) : ks.reduce((b, k) => (Math.abs(total(k) - L * 0.75) < Math.abs(total(b) - L * 0.75) ? k : b), ks[0]);
  return { key, door: { d, e } };
}
const keyMode = (s) => !!s.kd;
const doorFor = (s, p) => (keyMode(s) && s.holder === p ? s.kd[s.q].door : null);

let loc = null; // この端末で動かしているコマ { key, c, seq, sent, trail }
let ui = null;
const others = new Map(); // 席 → { key, c }（ほかの人の位置）
const cpuPlan = new Map();
let keysBound = false;
let lastSend = 0, sendTimer = null;
function bindKeys() {
  if (keysBound || typeof document === 'undefined') return;
  keysBound = true;
  const KEY = { ArrowUp: 'U', ArrowDown: 'D', ArrowLeft: 'L', ArrowRight: 'R', w: 'U', s: 'D', a: 'L', d: 'R' };
  document.addEventListener('keydown', (e) => {
    if (!KEY[e.key] || !ui?.press || !ui.wrap.isConnected || !keyForGame(e, ui.wrap)) return; // 小窓が開いている間は動かさない
    e.preventDefault();
    ui.press(KEY[e.key]);
  });
}

export default {
  id: 'meiro',
  name: '迷路早抜け',
  icon: '🌀',
  desc: '同じ迷路をみんなで同時に解く。早くゴールに着くほど高い点',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'level', label: '迷路の大きさ', desc: '大きいほど時間がかかる', def: 'm', choices: [['s', '小（9×9）'], ['m', '中（13×13）'], ['l', '大（18×18）']] },
    { key: 'dark', label: '暗やみ', desc: '自分のまわり（と通った所）しか見えない。制限時間は1.5倍', def: false },
    { key: 'key', label: '近道の鍵', desc: '迷路のどこかに鍵が1本。先に拾った1人だけが扉 🚪 からゴール近くの ✨ へ出られる', def: false },
    { key: 'rank', label: '順位の決め方', desc: '歩数: むだな道を歩かずにゴールした人ほど上（同じ歩数なら早い方）。ほかの人の位置は見えない', def: 'time', choices: [['time', '早さ'], ['steps', '歩数']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { level: 'm', dark: false, ...rules };
    const level = levelOf(r);
    const size = SIZES[level];
    const rnd = mulberry32(seed);
    const qs = Array.from({ length: ROUNDS }, () => makeMaze(size, rnd));
    const s = {
      n, seed, rules: r, level, size, qs, q: -1, phase: 'ready',
      solved: Array(n).fill(null), passed: Array(n).fill(false), scores: Array(n).fill(0), last: null, log: [], step: 0,
    };
    if (stepsMode(s)) s.walks = Array(n).fill(null);
    if (r.key) Object.assign(s, { kd: qs.map((mz, q) => makeKey(mz, size, seed, q)), holder: null, holdMs: null });
    return s;
  },

  turn() { return null; },
  canAct(s) { return s.phase === 'open'; },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' ? 'question' : b.last.winners.includes(me) ? 'correct' : 'pop';
    return m.p === me && m.t === 'done' ? 'goal' : 'pop';
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    if (s.phase === 'open') return `第${s.q + 1}問 / ${s.qs.length}`;
    return `第${s.q + 1}問の結果`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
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
        if (s.q + 1 >= s.qs.length) { s.phase = 'end'; return s; }
        s.q += 1;
        s.phase = 'open';
        s.solved = Array(s.n).fill(null);
        s.passed = Array(s.n).fill(false);
        if (s.walks) s.walks = Array(s.n).fill(null);
        s.seqs = Array(s.n).fill(null);
        if (keyMode(s)) { s.holder = null; s.holdMs = null; }
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        // 歩数のときは「歩数 → 早さ」の順で比べる（制限時間はどれも 1000万ms より短い）
        const keys = s.walks ? s.solved.map((v, p) => (v === null ? null : s.walks[p] * 1e7 + v)) : s.solved;
        const times = keys.filter((v) => v !== null);
        const best = times.length ? Math.min(...times) : null;
        const winners = best === null ? [] : keys.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0);
        const pts = pointsOf(keys);
        pts.forEach((v, p) => { s.scores[p] += v; });
        s.last = { winners, pts };
        s.log = [...s0.log, { solved: s.solved.slice(), winners, ...(s.walks ? { walks: s.walks.slice() } : {}) }];
        return s;
      }
      return null;
    }
    if (s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || doneOf(s0, m.p)) return null;
    if (m.t === 'pass') { const s = clone(s0); s.step += 1; s.passed[m.p] = true; return s; }
    if (m.t === 'key') { // 近道の鍵を拾った（持ち主は ms の小さい人。持ち主がもうゴールしていたら変えない）
      if (!keyMode(s0) || typeof m.ms !== 'number' || !(m.ms >= 0) || m.ms > limitOf(s0) + 500 || s0.holder === m.p) return null;
      if (s0.holder !== null && (s0.solved[s0.holder] !== null || m.ms >= s0.holdMs)) return null; // 持ち主がゴールしたあとは変えない（あきらめただけなら、小さい ms の人が取れる。2026-12-15 の Codex の点検）
      if (walk(s0.qs[s0.q], s0.size, m.seq) !== s0.kd[s0.q].key) return null;
      return { ...clone(s0), step: s0.step + 1, holder: m.p, holdMs: Math.round(m.ms) };
    }
    if (m.t !== 'done' || typeof m.ms !== 'number' || !(m.ms >= 0) || m.ms > limitOf(s0) + 500) return null;
    if (walkD(s0.qs[s0.q], s0.size, m.seq, doorFor(s0, m.p)) !== s0.size * s0.size - 1) return null;
    const s = clone(s0);
    s.step += 1;
    s.solved[m.p] = Math.round(m.ms);
    if (s.walks) s.walks[m.p] = m.seq.length;
    s.seqs = (s0.seqs ?? Array(s0.n).fill(null)).slice(); // 通った道（答えを見せる間の早送りに使う）
    s.seqs[m.p] = m.seq;
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' ? 300 : 500; },
  cpu(s, p, rules, took) {
    if (afterOver(qKey(s), AFTER_MS)) return null; // だれかが解いたあとの短い帯が0になったら答えない（締め切りの猶予の間に答えていた。2026-11-26 の Codex の点検）
    if (s.phase !== 'open' || doneOf(s, p)) return null;
    const key = qKey(s) + ':' + p;
    let plan = cpuPlan.get(key);
    if (!plan) {
      const at = Math.min(limitOf(s) * 0.9, CPU_BASE[s.level] * (s.rules.dark ? 1.3 : 1) * (0.5 + Math.random()));
      plan = { at, ok: Math.random() < 0.9, done: false, key: keyMode(s) && Math.random() < 0.4, keyDone: false };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 200) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    const t = since(qKey(s));
    // 近道の鍵: まだだれも持っていなければ、目安の時刻の半分で拾う
    if (plan.key && !plan.keyDone && plan.ok && s.holder === null && t >= cpuAt(qKey(s), took, plan.at * 0.5, limitOf(s))) {
      plan.keyDone = true;
      return { t: 'key', q: s.q, seq: bfs(s.qs[s.q], s.size, 0).way[s.kd[s.q].key], ms: Math.round(t) };
    }
    const door = doorFor(s, p);
    if (plan.done || t < cpuAt(qKey(s), took, plan.at * (door ? 0.8 : 1), limitOf(s))) return null;
    plan.done = true;
    if (!plan.ok) return { t: 'pass', q: s.q };
    // 鍵を持った CPU の道は、鍵を拾いに行った寄り道から数える（歩数の順位で、人だけ寄り道を数えていた。2026-12-15 の Codex の点検）
    const path = door ? keyDoorPath(s.qs[s.q], s.size, s.kd[s.q].key, door) : solve(s.qs[s.q], s.size);
    const seq = s.walks && !door ? detour(s.qs[s.q], s.size, path, Math.round(path.length * (0.05 + Math.random() * 0.25)), Math.random) : path;
    return { t: 'done', q: s.q, seq, ms: Math.round(t) };
  },

  // ほかの人の位置（見た目だけ）
  onStream(d, from) {
    if (!d || !Number.isInteger(d.c) || typeof d.key !== 'string' || from < 0) return;
    others.set(from, { key: d.key, c: d.c });
    ui?.paint?.();
  },

  render(root, s, o) {
    bindKeys();
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const mount = `${s.seed}:${s.q}:${s.phase}:${me}:${me !== null && doneOf(s, me)}:${s.solved.some((v) => v !== null)}:${!!o.canMove}:${s.holder ?? ''}`;
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const extra = (p) => {
      if (s.phase === 'open') return (s.solved[p] !== null ? '<span class="pt-ok">ゴール！</span>' : s.passed[p] ? '<span class="pt-ng">あきらめ</span>' : '') + (keyMode(s) && s.holder === p ? '<span class="mz-key-tag">🔑</span>' : '');
      if (s.phase !== 'shown' || !s.last) return '';
      if (s.solved[p] !== null) return `<span class="pt-ok">○ ${s.walks ? `${s.walks[p]}歩` : secText(s.solved[p])} +${s.last.pts[p]}</span>`;
      return '<span class="pt-ng">―</span>';
    };
    const chips = scoreChips(o, s.scores, { won, extra, steady: true });
    chips.querySelectorAll('.cc-opp-name').forEach((el, p) => { el.style.borderBottom = `3px solid ${SEAT_COLORS[p % SEAT_COLORS.length]}`; });
    if (ui?.mount === mount && root.contains(ui.wrap)) { ui.chips.replaceWith(chips); ui.chips = chips; ui.s = s; return; }

    root.innerHTML = '';
    root.className = 'board kj mz';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    ui = { mount, wrap, chips, s };
    wrap.append(chips);
    root.append(wrap);
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    const card = document.createElement('div');
    card.className = 'kj-card';
    wrap.append(card);
    const sizeText = `${s.size}×${s.size}`;
    if (s.phase === 'ready') {
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">${sizeText}${s.rules.dark ? '・🔦 暗やみ' : ''}${s.walks ? '・👣 歩数の少ない人ほど高い点（ほかの人の位置は見えない）' : ''}・全${s.qs.length}問・1問 ${limitOf(s) / 1000}秒まで</div>`;
      return;
    }
    const key = qKey(s);
    const limit = limitOf(s);
    const n = s.size;
    const maze = s.qs[s.q];
    card.innerHTML = '';
    if (s.phase === 'open') {
      since(key);
      const someone = s.solved.some((v) => v !== null);
      card.insertAdjacentHTML('beforeend', `<div class="kj-sub"${someone ? '' : ' style="visibility:hidden"'}>だれかがゴール！ もうすぐ締め切り</div>`); // 行の場所はいつも空けておく（出たときに下の盤がずれて、押す所が外れないように）
      card.append(someone ? afterBar(key, limit, AFTER_MS) : timeBar(key, limit, { secs: true }));
    }
    const goal = n * n - 1;
    // いちばん速かった人の通った道（答えを見せる間に早送りで伸ばす。2026-11-26 の UI・UX の13回目）。同じなら席の番号の小さい人
    const rw = s.phase === 'shown' && s.last.winners.length ? s.last.winners[0] : null;
    const rseq = rw !== null ? s.seqs?.[rw] : null;
    const route = rseq ? [0] : null;
    if (rseq) for (const d of rseq) { const c = stepD(maze, n, route.at(-1), d, doorFor(s, rw)); if (c < 0) break; route.push(c); }
    let routeK = 0;
    if (s.phase !== 'open') {
      const t = document.createElement('div');
      t.className = 'kj-sub';
      t.textContent = s.last.winners.length ? `${s.walks ? 'いちばん少ない歩数だったのは' : 'いちばん速かったのは'} ${s.last.winners.map((p) => (p === me ? 'あなた' : o.names[p])).join('・')}${route ? '（通った道を早送り）' : ''}` : 'だれもゴールできませんでした';
      card.append(t);
    }
    if (loc?.key !== key) loc = { key, c: 0, seq: '', sent: false, trail: new Set([0]), doorAt: null, keySent: false, keyAt: 0, lostKey: false };
    // 近道の鍵: 自分の画面で扉を通ったあとで、小さい ms の人に鍵を取られたら、扉のマスまで戻す
    const kd = keyMode(s) ? s.kd[s.q] : null;
    const myDoor = me !== null ? doorFor(s, me) : null;
    if (kd && loc.doorAt !== null && !myDoor && (!loc.sent || s.solved[me] === null)) {
      loc.seq = loc.seq.slice(0, loc.doorAt);
      loc.c = walk(maze, n, loc.seq);
      loc.doorAt = null;
      loc.lostKey = true;
      loc.sent = false; // 扉を通って送ったゴールは弾かれたので、続きから歩けるようにする（2026-12-15 の Codex の点検。前は送った印が残って動けなかった）
    }
    const playing = s.phase === 'open' && me !== null && o.canMove && !doneOf(s, me) && !loc.sent;
    const cv = document.createElement('canvas');
    cv.className = 'mz-canvas';
    const note = document.createElement('p');
    note.className = 'cc-log';
    const paint = () => {
      if (!cv.isConnected && cv.dataset.done) return;
      cv.dataset.done = '1';
      const px = Math.min(420, (root.clientWidth || 360) - 4);
      const dpr = window.devicePixelRatio || 1;
      cv.width = px * dpr;
      cv.height = px * dpr;
      cv.style.width = cv.style.height = px + 'px';
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const u = px / n;
      const css = getComputedStyle(cv);
      g.fillStyle = css.getPropertyValue('--field').trim() || '#fff';
      g.fillRect(0, 0, px, px);
      const at = (c) => [(c % n + 0.5) * u, (Math.floor(c / n) + 0.5) * u];
      // 自分の通った所・ゴール
      if (me !== null) {
        g.fillStyle = SEAT_COLORS[me % SEAT_COLORS.length] + '22';
        for (const c of loc.trail) g.fillRect((c % n) * u, Math.floor(c / n) * u, u, u);
      }
      g.font = `${Math.floor(u * 0.7)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      // ゴールのマスは薄い黄色で目立たせ、🏁 は透けない色で描く（2026-11-17 見た目の点検。すぐ上で通った所の薄い色（'22'）を入れたままだったので、🏁 がほとんど透けて見えなかった）
      g.fillStyle = '#ffe58a';
      g.fillRect((goal % n) * u, Math.floor(goal / n) * u, u, u);
      g.fillStyle = '#000';
      g.fillText('🏁', ...at(goal));
      // 壁
      g.strokeStyle = css.getPropertyValue('--ink').trim() || '#333';
      g.lineWidth = Math.max(2, u * 0.09);
      g.lineCap = 'round';
      g.beginPath();
      for (let c = 0; c < n * n; c++) {
        const x = (c % n) * u, y = Math.floor(c / n) * u;
        if (!(maze[c] & 1)) { g.moveTo(x, y); g.lineTo(x + u, y); }
        if (!(maze[c] & 8)) { g.moveTo(x, y); g.lineTo(x, y + u); }
        if (c % n === n - 1 && !(maze[c] & 2)) { g.moveTo(x + u, y); g.lineTo(x + u, y + u); }
        if (Math.floor(c / n) === n - 1 && !(maze[c] & 4)) { g.moveTo(x, y + u); g.lineTo(x + u, y + u); }
      }
      g.stroke();
      // 近道の鍵: 扉 🚪 と出口 ✨ のマス（だれも持っていない・自分が持っている＝金色、ほかの人が持っている＝その人の色）と鍵 🔑（だれも持っていないときだけ）
      const drawKey = () => {
        if (!kd) return;
        const col = s.holder === null || s.holder === me ? '#e0a020' : SEAT_COLORS[s.holder % SEAT_COLORS.length];
        g.save();
        g.fillStyle = col + '55';
        g.strokeStyle = col;
        g.lineWidth = Math.max(2, u * 0.1);
        for (const c of [kd.door.d, kd.door.e]) {
          g.fillRect((c % n) * u + 1, Math.floor(c / n) * u + 1, u - 2, u - 2);
          g.strokeRect((c % n) * u + 2, Math.floor(c / n) * u + 2, u - 4, u - 4);
        }
        g.restore();
        g.fillStyle = '#000';
        g.fillText('🚪', ...at(kd.door.d));
        g.fillText('✨', ...at(kd.door.e));
        if (s.holder === null && s.phase === 'open') g.fillText('🔑', ...at(kd.key));
      };
      drawKey();
      // 暗やみ: 自分のまわりと通った所のほかを塗りつぶし、🏁 だけ描き直す
      if (s.rules.dark && s.phase === 'open' && me !== null && !doneOf(s, me)) {
        const x0 = loc.c % n, y0 = Math.floor(loc.c / n);
        g.fillStyle = css.getPropertyValue('--ink').trim() || '#333'; // 透けると暗い所の壁が読めてしまうので不透明に塗る
        for (let c = 0; c < n * n; c++) {
          const x = c % n, y = Math.floor(c / n);
          if (loc.trail.has(c) || (Math.abs(x - x0) <= DARK_SEE && Math.abs(y - y0) <= DARK_SEE)) continue;
          g.fillRect(x * u - 0.5, y * u - 0.5, u + 1, u + 1);
        }
        g.fillText('🏁', ...at(goal));
        drawKey(); // 鍵と扉は暗やみでも見える
      }
      // 答えを見せる間: いちばん速かった人の通った道を、その人の色の線で先まで伸ばす（先に丸）
      if (route && routeK > 0) {
        g.strokeStyle = SEAT_COLORS[rw % SEAT_COLORS.length];
        g.lineWidth = Math.max(3, u * 0.28);
        g.lineJoin = 'round';
        g.globalAlpha = 0.8;
        g.beginPath();
        route.slice(0, routeK + 1).forEach((c, i) => (i ? g.lineTo(...at(c)) : g.moveTo(...at(c))));
        g.stroke();
        g.globalAlpha = 1;
        g.fillStyle = SEAT_COLORS[rw % SEAT_COLORS.length];
        g.beginPath();
        g.arc(...at(route[routeK]), u * 0.3, 0, Math.PI * 2);
        g.fill();
      }
      // ほかの人（小さい丸）と自分（大きい丸）
      for (const [p, v] of others) {
        if (v.key !== key || p === me || p >= s.n || s.solved[p] !== null || s.walks) continue;
        g.fillStyle = SEAT_COLORS[p % SEAT_COLORS.length];
        g.globalAlpha = 0.75;
        g.beginPath();
        g.arc(...at(v.c), u * 0.2, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      }
      if (me !== null) {
        g.fillStyle = SEAT_COLORS[me % SEAT_COLORS.length];
        g.beginPath();
        g.arc(...at(s.phase === 'open' && !doneOf(s, me) ? loc.c : s.solved[me] !== null ? goal : loc.c), u * 0.33, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.stroke();
      }
      note.textContent = s.phase !== 'open' ? '' : me === null ? '観戦中' : s.solved[me] !== null ? `ゴール！（${secText(s.solved[me])}）ほかの人を待っています`
        : s.passed[me] ? 'あきらめました。ほかの人を待っています'
        : kd && myDoor ? `🔑 鍵を持っている！ 🚪 に入ると ✨ へ出られる${s.walks ? `（👣 ${loc.seq.length}）` : ''}`
        : kd && s.holder !== null ? `${loc.lostKey ? '鍵を先に取られて、扉の前に戻った。' : ''}🔑 ${o.names[s.holder]}が鍵を拾った${s.walks ? `（👣 ${loc.seq.length}）` : ''}`
        : s.walks ? `👣 歩いた数 ${loc.seq.length}` : kd ? '🔑 を拾うと 🚪 から ✨ へ近道できる。🏁 を目指そう' : '矢印・なぞる・矢印キーで動かす。🏁 を目指そう';
    };
    ui.paint = paint;
    const sendPos = () => {
      if (s.walks) return; // 歩数のときは位置を送らない（ついて行けないように。2026-11-22 本人の選択）
      const go = () => { lastSend = performance.now(); sendTimer = null; o.stream?.({ key, c: loc.c }); };
      if (sendTimer) return;
      const wait = 120 - (performance.now() - lastSend);
      if (wait <= 0) go(); else sendTimer = setTimeout(go, wait);
    };
    const step = (d) => {
      if (!playing || loc.sent) return false;
      const t = stepOf(maze, n, loc.c, d);
      if (t < 0) return false;
      loc.c = t;
      loc.seq += d;
      loc.trail.add(t);
      if (kd && t === kd.key) grab(); // なぞって鍵のマスを通り過ぎても拾う（前は止まったマスでだけ見ていた。2026-12-15 の Codex の点検）
      if (myDoor && t === myDoor.d) { // 鍵を持って扉のマスに入ったら、出口へ出る
        if (loc.doorAt === null) loc.doorAt = loc.seq.length;
        loc.c = myDoor.e;
        loc.seq += 'W';
        loc.trail.add(myDoor.e);
        loc.warped = true; // 指はまだ扉の上なので、なぞりは玉のそばに来るまで待つ（toward）
      }
      return true;
    };
    // 近道の鍵: 鍵のマスに着いたら拾う手を送る（局面で持ち主にならなければ 0.7秒ごとに送り直す。小さい ms の人がいれば弾かれる）
    // 送った鍵の手がまだ効いていない（だれも持っていない、またはゴールしていない人が自分より遅い ms で持っている）。
    //   後の人が持ち主になっても送り直しを止めない（先に拾った自分の手がホストに届かなかったとき。2026-12-15 の Codex の点検）
    const keyLost = (st) => !!(st && loc.keySent && st.holder !== me && (st.holder === null || (st.solved[st.holder] === null && loc.keySent.ms < st.holdMs)));
    const again = () => {
      if (!cv.isConnected || !keyLost(ui?.s) || loc.key !== key) return;
      if (performance.now() - loc.keyAt > 700) { loc.keyAt = performance.now(); o.onMove(loc.keySent); }
      setTimeout(again, 350);
    };
    const grab = () => {
      if (!kd || !playing || loc.keySent || loc.c !== kd.key || s.holder === me) return;
      loc.keySent = { t: 'key', q: s.q, seq: loc.seq, ms: Math.round(since(key)) };
      loc.keyAt = performance.now();
      o.onMove(loc.keySent);
      setTimeout(again, 350);
    };
    if (kd && playing && keyLost(s)) setTimeout(again, 350);
    const finish = () => {
      if (loc.c !== goal || loc.sent) return;
      const ms = Math.round(since(key));
      if (ms >= limit || afterOver(key, AFTER_MS)) return;
      loc.sent = true;
      o.onMove({ t: 'done', q: s.q, seq: loc.seq, ms });
    };
    const moved = () => { paint(); sendPos(); grab(); finish(); };
    ui.press = (d) => { if (step(d)) moved(); };
    // なぞる: 指のあるマスへ向かって、壁に当たるまで1マスずつ進む
    const toward = (e) => {
      if (!playing) return;
      const r = cv.getBoundingClientRect();
      const tx = Math.floor(((e.clientX - r.left) / r.width) * n), ty = Math.floor(((e.clientY - r.top) / r.height) * n);
      if (tx < 0 || ty < 0 || tx >= n || ty >= n) return;
      // 扉を通って ✨ へ出たあとは、指が玉の隣のマスまで来るか、押し直すまで動かさない
      //   （前は、扉の上に残った指へ向かって、出口から走って戻った。2026-12-22 に指でなぞる確かめで見つけた）
      if (loc.warped && Math.abs(tx - (loc.c % n)) + Math.abs(ty - Math.floor(loc.c / n)) > 1) return;
      loc.warped = false;
      let any = false;
      for (let k = 0; k < 2 * n; k++) {
        const x = loc.c % n, y = Math.floor(loc.c / n);
        if (x === tx && y === ty) break;
        const opts = [];
        if (tx !== x) opts.push(tx > x ? 'R' : 'L');
        if (ty !== y) opts.push(ty > y ? 'D' : 'U');
        if (Math.abs(ty - y) > Math.abs(tx - x)) opts.reverse();
        const d = opts.find((dd) => stepOf(maze, n, loc.c, dd) >= 0);
        if (!d || !step(d)) break;
        any = true;
        if (loc.warped) break;
      }
      if (any) moved();
    };
    // なぞっている指は loc に覚え、盤を作り直しても（鍵の持ち主が替わると mount が変わる）指を離すまでなぞり続ける
    //   （2026-12-17 の Codex の点検。前は鍵を拾った・ほかの人が拾った瞬間に、新しい盤が dragging = false から始まり、押し直すまで止まった）
    let dragging = false;
    // 2本目の指は見ない（2026-12-22 の点検。前は触れて離れただけで、1本目のなぞりが止まった）
    cv.addEventListener('pointerdown', (e) => { if (dragging && loc.drag !== e.pointerId) return; dragging = true; loc.warped = false; loc.drag = e.pointerId; cv.setPointerCapture?.(e.pointerId); toward(e); });
    cv.addEventListener('pointermove', (e) => {
      if (!dragging && loc.drag === e.pointerId && e.buttons) { dragging = true; try { cv.setPointerCapture(e.pointerId); } catch { /* 指がもう離れていたとき */ } }
      if (dragging && loc.drag === e.pointerId) toward(e);
    });
    const stop = (e) => { if (loc.drag !== e.pointerId) return; dragging = false; loc.drag = null; };
    cv.addEventListener('pointerup', stop);
    cv.addEventListener('pointercancel', stop);
    wrap.append(cv, note);
    if (playing) {
      const pad = document.createElement('div');
      pad.className = 'mz-pad';
      for (const [d, label] of [['U', '▲'], ['L', '◀'], ['R', '▶'], ['D', '▼']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary mz-' + d;
        b.textContent = label;
        b.setAttribute('aria-label', { U: '上へ', D: '下へ', L: '左へ', R: '右へ' }[d]);
        tapUp(b, () => { if (loc.key === key) ui.press?.(d); }); // 押している間にだれかがゴールすると（鍵を拾っても）、盤ごと作り直される
        pad.append(b);
      }
      const pass = document.createElement('button');
      pass.type = 'button';
      pass.className = 'btn ghost kj-pass';
      pass.textContent = 'あきらめる（この問題をとばす）';
      tapUp(pass, () => { pass.disabled = true; o.onMove({ t: 'pass', q: s.q }); });
      wrap.append(pad, pass);
    }
    requestAnimationFrame(paint);
    paint();
    if (route) replaySteps(key, cv, route.length - 1, Math.min(2800, Math.max(900, (route.length - 1) * 60)), (k) => { routeK = k; paint(); });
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
      const mine = me === null ? '' : x.solved[me] !== null ? `⭕ ${x.walks ? `${x.walks[me]}歩・` : ''}${secText(x.solved[me])}` : '❌';
      li.innerHTML = `<span class="mk-rv-n">${q + 1}</span><span>${mine}</span><span class="mk-rv-who">${fast.length ? (x.walks ? '👣' : '⚡') + esc(fast.join('・')) : '―'}</span>`;
      list.append(li);
    });
    box.append(sum, list);
    return box;
  },
};
