// 光線の鏡（kousen.js）の CPU どうしを打たせ、勝ち数と1手の時間を出す（強さ・1番手と2番手の偏りを測る）。
// 使い方: node tools/probes/kousen-sim.mjs <局数> <1番手の強さ weak|normal|strong> <2番手の強さ>
import { GAMES } from '../../app/js/games/index.js';
const G = GAMES.kousen;
const [n = 10, a = 'normal', b = 'normal'] = process.argv.slice(2);
const r = [0, 0, 0];
let worst = 0;
for (let g = 0; g < +n; g++) {
  let s = G.init({ seed: g });
  while (!G.result(s)) {
    const t0 = performance.now();
    const m = G.cpu(s, s.turn, { cpu: s.turn === 0 ? a : b });
    worst = Math.max(worst, performance.now() - t0);
    s = G.apply(s, m);
    if (!s) throw new Error('反則の手');
  }
  const w = G.result(s).winner;
  r[w === null ? 2 : w]++;
}
console.log(`${a}-${b}: 1番手 ${r[0]} 2番手 ${r[1]} 引き分け ${r[2]}（1手の最長 ${Math.round(worst)}ms）`);
