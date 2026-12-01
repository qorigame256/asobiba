// 光線の鏡の作り直し: 光の陣取り（光が初めて通ったマスがその人の色になり、あとから変わらない）の試し版。CPU どうしで打たせて勝ち数を出す。
// 使い方: OVR='{"fire":"round","moves":10}' SEED=1 node tools/probes/mirror-paint-sim.mjs <局数> <1番手の読みの深さ> <2番手の読みの深さ>
//   fire: mover＝置いた人の光だけ出る / both＝置くたびに両方 / round＝2人が1枚ずつ置いたら両方が同時に出る（先に置く人は1巡ごとに交代）
//   moves: 1人が置く数。W・H: 盤の大きさ。2本の光が同じ巡に通ったマスはどちらの色にもならない。
//   1分を超えるときは tools/probes/mirror-batch.mjs でまとめて流す。
const DIR = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const SL = [1, 0, 3, 2], BS = [3, 2, 1, 0];
let seed = +(process.env.SEED || 7);
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

const V = { W: 7, H: 7, fire: 'mover', moves: 12, rotate: 'any', overwrite: false, ...JSON.parse(process.env.OVR || '{}') };
const { W, H } = V;
const EM = [Math.floor((W - 1) / 2) - (W % 2 ? 1 : 0), 0];
EM[1] = W - 1 - EM[0];

function init() { return { c: new Int8Array(W * H), pt: new Int8Array(W * H).fill(-1), sc: [0, 0], turn: 0, ply: 0, end: false }; }
function clone(s) { return { c: s.c.slice(), pt: s.pt.slice(), sc: s.sc.slice(), turn: s.turn, ply: s.ply, end: s.end }; }
function trace(s, p) {
  let x = EM[p], y = p === 0 ? H - 1 : 0, d = p === 0 ? 0 : 2;
  const seen = new Uint8Array(W * H * 4), path = [];
  while (x >= 0 && x < W && y >= 0 && y < H) {
    const i = y * W + x, k = i * 4 + d;
    if (seen[k]) break;
    seen[k] = 1; path.push(i);
    const t = s.c[i];
    if (t === 1) d = SL[d]; else if (t === 2) d = BS[d];
    x += DIR[d][0]; y += DIR[d][1];
  }
  return path;
}
function paint(s, p, path, skip) {
  for (const i of path) {
    if (skip && skip.has(i)) continue;
    if (s.pt[i] === -1) { s.pt[i] = p; s.sc[p]++; }
    else if (V.overwrite && s.pt[i] !== p) { s.sc[s.pt[i]]--; s.pt[i] = p; s.sc[p]++; }
  }
}
function moves(s) {
  const out = [];
  for (let i = 0; i < W * H; i++) {
    if (s.c[i] === 0) { if (!V.noMirrorOnPaint || s.pt[i] === -1) out.push([0, i, 1], [0, i, 2]); }
    else if (V.rotate === 'any') out.push([1, i]);
  }
  if (V.pass) out.push([2]);
  return out;
}
function play(s, m) {
  const n = clone(s), p = n.turn;
  if (m[0] === 0) n.c[m[1]] = m[2];
  else if (m[0] === 1) n.c[m[1]] = 3 - n.c[m[1]];
  if (V.fire === 'mover') paint(n, p, trace(n, p));
  else if (V.fire === 'both') { const a = trace(n, p), b = trace(n, 1 - p); const both = new Set(a.filter(i => b.includes(i))); paint(n, p, a, both); paint(n, 1 - p, b, both); }
  else if (V.fire === 'round' && n.ply % 2 === 1) {
    const a = trace(n, 0), b = trace(n, 1); const both = new Set(a.filter(i => b.includes(i)));
    paint(n, 0, a, both); paint(n, 1, b, both);
  }
  n.ply++;
  if (n.ply >= V.moves * 2) n.end = true;
  if (V.fire === 'round') { const k = n.ply, r = k >> 1, pos = k & 1; n.turn = r % 2 === 0 ? pos : 1 - pos; }
  else n.turn = 1 - p;
  return n;
}
function evalFor(s, p) {
  const d = s.sc[p] - s.sc[1 - p];
  if (s.end) return d > 0 ? 1000 + d : d < 0 ? -1000 + d : 0;
  return d;
}
function nega(s, depth, a, b) {
  if (depth === 0 || s.end) return evalFor(s, s.turn);
  let best = -1e9;
  for (const m of moves(s)) {
    const ch = play(s, m);
    const val = ch.turn === s.turn ? nega(ch, depth - 1, a, b) : -nega(ch, depth - 1, -b, -a);
    if (val > best) best = val;
    if (best > a) a = best;
    if (a >= b) break;
  }
  return best;
}
function choose(s, depth) {
  const ms = moves(s);
  for (let i = ms.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ms[i], ms[j]] = [ms[j], ms[i]]; }
  let best = -1e9, pick = ms[0];
  for (const m of ms) {
    const ch = play(s, m);
    const val = ch.turn === s.turn ? nega(ch, depth - 1, best - 0.0001, 1e9) : -nega(ch, depth - 1, -1e9, -best + 0.0001);
    if (val > best) { best = val; pick = m; }
  }
  return pick;
}
const n = +(process.argv[2] || 20), dA = +(process.argv[3] || 2), dB = +(process.argv[4] || 2);
const r = [0, 0, 0]; let margin = 0, total = 0;
const t0 = Date.now();
for (let g = 0; g < n; g++) {
  let s = init();
  while (!s.end) s = play(s, choose(s, s.turn === 0 ? dA : dB));
  const d = s.sc[0] - s.sc[1];
  r[d > 0 ? 0 : d < 0 ? 1 : 2]++; margin += Math.abs(d); total += s.sc[0] + s.sc[1];
}
console.log(`${JSON.stringify(V)} d${dA}-d${dB}: 先手 ${r[0]} 後手 ${r[1]} 引分 ${r[2]} 差の平均${(margin / n).toFixed(1)} 塗った平均${(total / n).toFixed(1)} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
