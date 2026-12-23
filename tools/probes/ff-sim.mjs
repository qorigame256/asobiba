// 早送り（main.js の「CPU だけになったら早送り」）の対象のゲームで、人（席0）が先に抜けて CPU だけが何手か残る対局がどれくらい出るかを、CPU どうしで数える（2026-12-23）。
// 使い方: node tools/probes/ff-sim.mjs [局数=40]。画面で早送りを確かめる（unverified-1223.mjs の ff-*）ゲームを選ぶときに読む。
import { GAMES } from '../../app/js/games/index.js';
const N = Number(process.argv[2] ?? 40);
for (const [id, g] of Object.entries(GAMES)) {
  if (!g.multi || g.realtime || g.referee || g.live) continue;
  const n = 4, rules = Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def]));
  const tails = [];
  let bad = 0, moves = 0;
  for (let k = 0; k < N; k++) {
    try {
      let s = g.init(n, 1000 + k, { rules }), lastMine = 0, i = 0;
      while (!g.result(s) && i < 3000) {
        const p = [0, 1, 2, 3].find((q) => g.canAct(s, q));
        if (p === undefined) break;
        const t = g.apply(s, { ...g.cpu(s, p, rules), p });
        if (!t) { bad++; break; }
        if (p === 0) lastMine = i;
        s = t; i++;
      }
      moves += i;
      tails.push(i - 1 - lastMine);
    } catch (e) { bad++; if (bad === 1) console.log(id, e.message); }
  }
  tails.sort((a, b) => a - b);
  console.log(`${id} ${g.name}: 1局 ${Math.round(moves / N)}手・残り6手以上 ${tails.filter((x) => x >= 6).length}/${N}・まん中 ${tails[tails.length >> 1]}・最大 ${tails.at(-1)}${bad ? `・失敗 ${bad}` : ''}`);
}
