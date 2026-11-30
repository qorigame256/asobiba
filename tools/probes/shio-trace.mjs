// 満ち潮の島の CPU どうしの1局を、手ごとに文字で出す（どこで点差が付いたかを見る）。
// 使い方: node tools/probes/shio-trace.mjs [種=0] [人数=2] [席ごとの強さ=normal]
const seed = Number(process.argv[2] ?? 0);
const n = Number(process.argv[3] ?? 2);
const lv = (process.argv[4] ?? 'normal').split(',');
const { default: game } = await import('../../app/js/games/shio.js');

const A = ['置く', '盛る', '掘る'];
let s = game.init({ rules: { players: n }, seed });
const grid = (t) => {
  const rows = [];
  for (let r = 0; r < 7; r++) {
    rows.push(Array.from({ length: 7 }, (_, c) => {
      const i = r * 7 + c;
      const h = String(t.h[i]).padStart(2);
      return h + (t.stones[i] === null ? (t.h[i] > t.tide ? ' ' : '~') : 'ABCD'[t.stones[i]]);
    }).join(' '));
  }
  return rows.join('\n');
};
console.log(grid(s));
while (!game.result(s)) {
  const p = game.turn(s);
  const m = game.cpu(s, p, { players: n, cpu: lv[p % lv.length] });
  const t = game.apply(s, m);
  const c = m % 49;
  console.log(`${'ABCD'[p]} ${A[Math.floor(m / 49)]} (${Math.floor(c / 7)},${c % 7}) 高さ${s.h[c]}→${t.h[c]}` +
    (t.washed.length ? ` 流れた:${t.washed.map((w) => 'ABCD'[w.q]).join('')}` : '') +
    (t.gain ? `  潮${t.tide} 点+${t.gain.join('/')} 計${t.pts.join('/')}` : ''));
  s = t;
}
console.log(grid(s));
console.log(JSON.stringify(game.result(s)));
