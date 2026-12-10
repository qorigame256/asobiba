// 砂山崩しを play-shot.mjs で動かして撮るための操作の JSON を書き出す（node tools/probes/sunayama-steps.mjs <書き出すファイル> [なぞる回数]）。
//   自分の番が来るまで待ち、山のすそを指でなぞる形（pointerdown → pointermove → pointerup をキャンバスへ送る）で砂をすくい、撮る。
//   使い方: node tools/probes/sunayama-steps.mjs <out.json> 2 → node tools/play-shot.mjs sunayama --steps <out.json> --out <フォルダ>
import fs from 'node:fs';

const out = process.argv[2];
const times = Number(process.argv[3] || 1);
const topple = process.argv[4] === 'fall'; // 3つ目に fall を付けると、最後に山のまん中をなぞって棒を倒す
if (!out) { console.error('書き出すファイルを付けてください'); process.exit(1); }

// ページの中で動かす: 自分の番を待って、絵の点（BW=360 の座標）の道をなぞる
// tries: 倒れるまで、自分の番ごとに同じ道を何回までなぞるか（倒す手は、山によっては1回目が上限で止まり棒まで届かないため）
const dig = (path, tries = 1) => `(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const res = [];
  for (let a = 0; a < ${tries}; a++) {
  for (let i = 0; i < 150; i++) { const t = document.querySelector('.sy-log')?.textContent ?? ''; if (t.includes('なぞって') || t.includes('倒した')) break; await wait(200); }
  if ((document.querySelector('.sy-log')?.textContent ?? '').includes('倒した')) break;
  const c = document.querySelector('.sy-canvas');
  const r = c.getBoundingClientRect();
  const f = r.width / 360;
  const at = (p) => ({ clientX: r.left + p[0] * f, clientY: r.top + p[1] * f, pointerId: 7, bubbles: true, pointerType: 'touch', isPrimary: true });
  const P = ${JSON.stringify(path)};
  c.dispatchEvent(new PointerEvent('pointerdown', at(P[0])));
  const log = [];
  for (let i = 1; i < P.length; i++) {
    const [x0, y0] = P[i - 1], [x1, y1] = P[i];
    for (let k = 1; k <= 8; k++) { c.dispatchEvent(new PointerEvent('pointermove', at([x0 + (x1 - x0) * k / 8, y0 + (y1 - y0) * k / 8]))); await wait(16); }
    log.push(document.querySelector('.sy-gtext')?.textContent);
  }
  const before = document.querySelector('.sy-gtext')?.textContent;
  c.dispatchEvent(new PointerEvent('pointerup', at(P[P.length - 1])));
  res.push({ before, log });
  if (before === '倒れた！') break;
  await wait(300);
  }
  return { res, after: document.querySelector('.sy-log')?.textContent };
})()`;

// 山のすその道（左のすそを手前から奥へ・右のすそ）
const paths = [
  [[46, 230], [80, 222], [118, 214], [80, 205], [50, 200], [90, 196]],
  [[310, 230], [280, 222], [250, 214], [285, 205], [312, 200], [270, 196]],
  [[150, 262], [180, 252], [215, 262], [180, 270], [140, 268]],
];
const steps = [{ wait: 2500 }, { shot: 'start' }];
for (let i = 0; i < times; i++) {
  steps.push({ eval: dig(paths[i % paths.length]), as: `dig${i + 1}` });
  steps.push({ shot: `dug${i + 1}` });
  steps.push({ wait: 3500 });
  steps.push({ shot: `after${i + 1}` });
}
if (topple) {
  steps.push({ eval: dig([[180, 240], [180, 200], [180, 150], [180, 112], [150, 130], [215, 130], [180, 112]], 5), as: 'fall' });
  steps.push({ wait: 350 }, { shot: 'falling' }, { wait: 1500 }, { shot: 'fell' }, { wait: 2500 }, { shot: 'end' });
}
steps.push({ eval: "document.querySelector('.sy-log')?.textContent", as: 'log' });
fs.writeFileSync(out, JSON.stringify(steps, null, 1));
console.log('書き出しました:', out, '操作', steps.length);
