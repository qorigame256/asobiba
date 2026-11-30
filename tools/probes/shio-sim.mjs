// 満ち潮の島（app/js/games/shio.js）の CPU どうしの対局を何局も流し、席ごとの勝ち数・点差・手の種類の割合を出す。
// 使い方: node tools/probes/shio-sim.mjs [局数=60] [人数=2] [席ごとの強さ=normal,normal]
//   例: node tools/probes/shio-sim.mjs 60 2 strong,normal（島の形・潮の回数・CPU の数を試すときは shio.js の写しを直して読む）
const games = Number(process.argv[2] ?? 60);
const n = Number(process.argv[3] ?? 2);
const lv = (process.argv[4] ?? 'normal').split(',');
const { default: game, PUT, UP } = await import('../../app/js/games/shio.js');

const wins = new Array(n).fill(0);
let draws = 0;
const altA = new Array(n).fill(0);
const altB = new Array(n).fill(0);
let gap = 0;
const kinds = [0, 0, 0];
const ptsSum = new Array(n).fill(0);
const t0 = Date.now();
for (let g = 0; g < games; g++) {
  const seed = (g * 2654435761) >>> 0;
  let s = game.init({ rules: { players: n }, seed });
  while (!game.result(s)) {
    const p = game.turn(s);
    const m = game.cpu(s, p, { players: n, cpu: lv[p % lv.length] });
    kinds[Math.floor(m / 49)]++;
    s = game.apply(s, m);
    if (!s) throw new Error('打てない手');
  }
  const r = game.result(s);
  if (r.winner === null) draws++; else wins[r.winner]++;
  // 試しの決め方: 並んだら最後の周で先に打った人（A は点のすぐ後、B は石の数・高さの合計の後）
  const f = (s.first - 1 + n) % n;
  const pos = (q) => (q - f + n) % n;
  const pick = (key) => { const top = Math.max(...key); const t = key.map((v, q) => (v === top ? q : -1)).filter((q) => q >= 0); return t.sort((a, b) => pos(a) - pos(b))[0]; };
  altA[pick(s.pts)]++;
  altB[pick(r.scores)]++;
  const sorted = s.pts.slice().sort((a, b) => b - a);
  gap += sorted[0] - sorted[1];
  s.pts.forEach((v, q) => { ptsSum[q] += v; });
}
const all = kinds[0] + kinds[1] + kinds[2];
console.log(JSON.stringify({
  n, lv, wins, draws, altA, altB,
  gap: +(gap / games).toFixed(2),
  pts: ptsSum.map((v) => +(v / games).toFixed(1)),
  put: +(kinds[0] / all).toFixed(2), up: +(kinds[UP] / all).toFixed(2), dig: +(kinds[2] / all).toFixed(2),
  sec: (Date.now() - t0) / 1000,
}));
void PUT;
