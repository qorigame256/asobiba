// テーブルクロス引き（cloth.js）の動きの試し: 引く速さと向きごとに、回ごとの平均点（満点に対する割合）と、CPU の平均を数える。
// 使い方: node tools/probes/cloth-sim.mjs [回数=400]
import G, { simulate, pointsOfRes, maxOf, ROUNDS } from '../../app/js/games/cloth.js';

const N = Number(process.argv[2]) || 400;
const avg = (round, sp, deg) => {
  let t = 0;
  for (let i = 0; i < N; i++) t += pointsOfRes(round, simulate(round, sp, (deg * Math.PI) / 180));
  return t / N / maxOf(round);
};
const pct = (v) => String(Math.round(v * 100)).padStart(4) + '%';
console.log('速さ  向き  ' + Array.from({ length: ROUNDS }, (_, r) => `${r + 1}回目`).join('  '));
for (const sp of [2, 3, 4, 5, 6, 7, 8, 9]) {
  for (const deg of [0, 5, 10, 20]) {
    console.log(`${String(sp).padStart(3)}  ${String(deg).padStart(4)}° ` + Array.from({ length: ROUNDS }, (_, r) => pct(avg(r, sp, deg))).join('  '));
  }
}
// CPU
const cpu = Array(ROUNDS).fill(0);
for (let i = 0; i < N; i++) {
  for (let r = 0; r < ROUNDS; r++) {
    const s = { n: 1, k: r, phase: 'play', scores: [0], seed: 1 };
    const m = G.cpu(s, 0);
    cpu[r] += pointsOfRes(r, m.res) / maxOf(r);
  }
}
console.log('CPU   ' + cpu.map((v) => pct(v / N)).join('  '));
