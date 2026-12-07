// テーブルサッカーの CPU どうしを最後まで打たせて、1試合の長さ・1点までの時間・棒ごとの当てた割合を測る（画面に頼らない）。
// 使い方: node tools/probes/tsoccer-sim.mjs [試合の数=200]
// CPU の見落とす割合（tsoccer.js の CPU_MISS）や玉の速さを変えたら流して、1試合が長すぎ・短すぎにならないかを見る。
import G, { legOf, cpuC, holderOf, RODS, LATE_MS } from '../../app/js/games/tsoccer.js';

const games = Number(process.argv[2]) || 200;
for (const [n, points] of [[2, 5], [4, 5], [2, 3], [2, 7]]) {
  let ms = 0, goals = 0, kicks = 0, legs = 0, maxMs = 0, stuck = 0;
  const hit = { gk: [0, 0], df: [0, 0], fw: [0, 0] };
  const wins = [0, 0];
  for (let g = 0; g < games; g++) {
    let s = G.init(n, g * 7919 + 1, { rules: { players: n, points } });
    let t = 0;
    let guard = 0;
    while (!G.result(s) && guard++ < 20000) {
      const r = G.referee(s);
      if (s.phase === 'ready') { t += r.ms; s = G.apply(s, { ...r.move, p: -1 }); continue; }
      const leg = legOf(s);
      t += leg.T;
      legs++;
      if (leg.kind === 'goal') { goals++; s = G.apply(s, { ...r.move, p: -1 }); continue; }
      const p = holderOf(s.n, leg.rod);
      const before = s.kicks;
      s = G.apply(s, { p, t: 'at', n: s.k, c: cpuC(s, p) });
      const kind = RODS[leg.rod].kind;
      hit[kind][1]++;
      if (s.kicks > before) { hit[kind][0]++; kicks++; }
    }
    if (!G.result(s)) stuck++;
    else wins[G.result(s).team]++;
    ms += t;
    maxMs = Math.max(maxMs, t);
  }
  const pct = (a) => (a[1] ? Math.round((a[0] / a[1]) * 100) + '%' : '-');
  console.log(`${n}人・${points}点: 1試合 平均 ${(ms / games / 1000).toFixed(0)}秒（いちばん長い ${(maxMs / 1000).toFixed(0)}秒）・1点まで ${(ms / goals / 1000).toFixed(1)}秒・1点までのキック ${(kicks / goals).toFixed(1)}回・`
    + `当てた割合 キーパー ${pct(hit.gk)} 守り ${pct(hit.df)} 攻め ${pct(hit.fw)}・赤の勝ち ${wins[0]} 白の勝ち ${wins[1]}・終わらなかった ${stuck}（届かない待ち ${LATE_MS}ms は数えない）`);
}
