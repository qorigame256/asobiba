// 傾ける盤の「盤が埋まったら3つ並びを数え上げる」（2026-12-01 の UI・UX の16回目）を見る操作の JSON を書き出す。
// 使い方: node tools/probes/katamuki-fx-full.mjs > <scratchpad>/full.json → node tools/play-shot.mjs katamuki --local --steps <そのファイル>
// 盤は4つ並びが1つも無い埋まり方（赤 13・青 12。3つ並びは 赤 5・青 3）。赤から交互に置く。
const rows = ['ooobb', 'bboob', 'obbbo', 'oobob', 'booob'];
const red = [];
const blue = [];
rows.forEach((row, r) => [...row].forEach((ch, c) => (ch === 'o' ? red : blue).push(`button[aria-label='${r + 1}段目 ${c + 1}列目に置く']`)));
const steps = [{ wait: 2500 }];
for (let i = 0; i < red.length; i++) {
  steps.push({ click: red[i] }, { wait: 350 });
  if (blue[i]) steps.push({ click: blue[i] }, { wait: 350 });
}
steps.push({ wait: 900 }, { shot: 'count1' },
  { eval: "document.querySelector('[data-end-hold]')?.dataset.endHold", as: 'endHold' },
  { wait: 2600 }, { shot: 'count2' },
  { eval: "document.querySelector('.ktm-count')?.textContent", as: 'count' },
  { eval: "document.querySelectorAll('.ktm-ov .cnt').length", as: 'lines' });
console.log(JSON.stringify(steps));
