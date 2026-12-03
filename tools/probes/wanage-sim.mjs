// 輪投げ（wanage.js）の CPU どうしの試し: 何局か最後まで投げさせ、輪がかかった割合（棒の列ごと）・横取りの数・決着を数える。
// 使い方: node tools/probes/wanage-sim.mjs [局数=300]
import G, { PEGS, pegAt, landing, distOf, START_Y, pointsOf } from '../../app/js/games/wanage.js';

const games = Number(process.argv[2] ?? 300);
const aim = { 1: [0, 0], 3: [0, 0], 5: [0, 0] }; // 点ごとに [ねらった数, かかった数]
let steals = 0, tosses = 0, draws = 0, ends = 0, ties = 0;
for (let g = 0; g < games; g++) {
  const n = 2 + (g % 5);
  let s = G.init(n, g + 1, { rules: { rounds: 5 } });
  while (!G.result(s)) {
    const p = G.turn(s);
    const m = G.cpu(s, p);
    const next = G.apply(s, { ...m, p });
    if (!next) throw new Error('CPU の手が弾かれた');
    tosses++;
    if (next.last.peg >= 0) {
      if (next.last.from !== null && next.last.from !== p) steals++;
    }
    s = next;
  }
  ends++;
  const r = G.result(s);
  if (r.draw) draws++;
  else if (r.winners.length > 1) ties++;
  const sum = pointsOf(s).reduce((a, b) => a + b, 0);
  if (sum > PEGS.reduce((a, b) => a + b.v, 0)) throw new Error('点の合計が棒の点より多い');
}
// ねらった棒にまっすぐ投げたときのかかりやすさ（人の端末のぶれ ±1.5°・±4% だけ）
for (const [i, g] of PEGS.entries()) {
  let hit = 0;
  for (let t = 0; t < 2000; t++) {
    const sx = 0.5;
    const ang = Math.atan2(g.x - sx, START_Y - g.y) + ((Math.random() * 2 - 1) * 1.5 * Math.PI) / 180;
    const d = Math.hypot(g.x - sx, START_Y - g.y) * (1 + (Math.random() * 2 - 1) * 0.04);
    const at = landing(sx, ang, d);
    if (pegAt(at.x, at.y) === i) hit++;
  }
  aim[g.v][0] += 2000; aim[g.v][1] += hit;
}
// CPU が狙った棒にかかった割合（狙った棒の点ごと）
const cpuHit = { 1: [0, 0], 3: [0, 0], 5: [0, 0] };
for (let t = 0; t < 4000; t++) {
  const s = G.init(2, t + 7, { rules: { rounds: 5 } });
  // ねらった棒: cpu() が引いた乱数を覚えて、cpu() と同じ選び方をなぞる（1つ目が投げる横の位置、2つ目が「適当な棒」にするか、そうなら3つ目が棒の番号）
  const draws = [];
  const real = Math.random;
  Math.random = () => { const v = real(); draws.push(v); return v; };
  let m;
  try { m = G.cpu(s, 0); } finally { Math.random = real; }
  const sx = draws[0] * 0.24 + 0.38;
  const ease = (g) => Math.min(0.6, Math.max(0.15, 0.75 - Math.hypot(g.x - sx, START_Y - g.y) * 0.5));
  const target = draws[1] < 0.25 ? Math.floor(draws[2] * PEGS.length) : PEGS.map((g, j) => [g.v * ease(g), j]).reduce((a, b) => (b[0] > a[0] ? b : a))[1];
  cpuHit[PEGS[target].v][0]++;
  if (pegAt(m.x, m.y) === target) cpuHit[PEGS[target].v][1]++;
}
console.log(`局 ${ends}・投げた ${tosses}・横取り ${steals}（${((steals / tosses) * 100).toFixed(1)}%）・全員0点 ${draws}・同点で1位 ${ties}`);
for (const v of [1, 3, 5]) console.log(`${v}点の棒: 人がぴったり狙うと ${((aim[v][1] / aim[v][0]) * 100).toFixed(0)}% ／ CPU ${((cpuHit[v][1] / Math.max(1, cpuHit[v][0])) * 100).toFixed(0)}%（${cpuHit[v][0]}回）`);
console.log('なでた速さ → 遠さ:', [1, 1.5, 2, 2.5, 3, 4].map((v) => `${v}→${distOf(v).toFixed(2)}`).join(' '));
