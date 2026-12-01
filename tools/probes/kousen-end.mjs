// 光線の鏡（kousen.js）を同じ画面の2人で最後（20手）まで打ち、最後の光と決着の判子を撮る操作の JSON を書き出す。
// 使い方: node tools/probes/kousen-end.mjs > <scratchpad>/end.json → node tools/play-shot.mjs kousen --local --steps <そのファイル>
// 置く鏡の向きは盤の下のボタンのまま（最初は ／）。光る手（2手目ごと）のあとは光が伸びきるまで待つ。
const cells = [[3, 2], [0, 4], [5, 4], [2, 2], [1, 1], [6, 0], [4, 5], [2, 6], [0, 1], [5, 1], [1, 5], [3, 0], [6, 3], [4, 1], [2, 3], [0, 6], [5, 6], [1, 3], [3, 6], [6, 5]];
const steps = [{ wait: 2500 }];
cells.forEach(([r, c], i) => {
  steps.push({ click: `button[aria-label^='${r + 1}段目 ${c + 1}列目に']` }, { wait: i % 2 ? 1300 : 300 });
});
steps.push({ wait: 300 }, { shot: 'end1' },
  { eval: "document.querySelector('[data-end-hold]')?.dataset.endHold", as: 'hold' },
  { wait: 3000 }, { shot: 'end2' },
  { eval: "document.querySelector('#status')?.textContent", as: 'status' });
console.log(JSON.stringify(steps));
