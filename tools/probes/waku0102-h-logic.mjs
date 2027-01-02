// 2027-01-02 の見直し H: 画面なしで確かめる分。使い方: node tools/probes/waku0102-h-logic.mjs（だめなら終了コード1）
//   闇鍋の絵（yaminabe-draw.js の drawPot）: 2〜10人のどの席から見ても、決めた人の緑の丸（✔）が絵の外で切れない
import { drawPot, SCENE_W, SCENE_H } from '../../app/js/games/yaminabe-draw.js';

let ng = 0;
const ok = (name, cond, info) => { console.log(`${cond ? 'OK' : 'NG'}  ${name}${cond ? '' : `\n      ${JSON.stringify(info)}`}`); if (!cond) ng++; };

// 描いた丸（ellipse）と、そのあとの塗りの色を書き留めるだけの、にせの描く道具
function fakeCanvas() {
  const dots = [];
  let last = null;
  const grad = { addColorStop() {} };
  const g = new Proxy({ fillStyle: '', font: '' }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return (s) => ({ width: [...String(s)].length * 11.5 });
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      if (k === 'ellipse') return (x, y, rx, ry) => { last = { x, y, rx, ry }; };
      if (k === 'beginPath') return () => { last = null; };
      if (k === 'fill') return () => { if (last && t.fillStyle === '#2f8a4a') dots.push(last); };
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; },
  });
  return { g, dots };
}

const out = [];
let seen = 0;
for (const name of ['あ', 'さくらもちだいすき子', 'ＷＷＷＷＷＷＷＷＷＷ']) for (let n = 2; n <= 10; n++) for (let view = 0; view < n; view++) {
  const { g, dots } = fakeCanvas();
  drawPot(g, { t: 0, ms: 0, seats: Array.from({ length: n }, (_, i) => ({ name, color: '#888', ok: true, me: i === view, sub: '' })), view, lid: 0, drawn: [], drops: [] });
  seen += dots.length;
  if (dots.length !== n) out.push({ n, view, 丸: dots.length });
  for (const d of dots) { const r = d.rx + 0.75; if (d.x - r < 0 || d.x + r > SCENE_W || d.y - r < 0 || d.y + r > SCENE_H) out.push({ n, view, x: d.x, y: d.y }); } // 0.75 は白い縁の外側の半分
}
ok(`闇鍋の決めた人の丸が、どの人数・どの席でも絵の中に入る（丸 ${seen}個）`, seen > 0 && !out.length, out.slice(0, 5));
console.log(ng ? `NG ${ng}件` : 'ALL OK');
process.exit(ng ? 1 : 0);
