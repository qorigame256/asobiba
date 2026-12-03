#!/usr/bin/env node
// テーブルクロス引きで自分の番にクロスを引く操作を、play-shot.mjs の操作の JSON にして書き出す台本（2026-12-04 に足したときの確かめに作った）。
// 使い方: node tools/probes/cloth-pull.mjs <書き出す .json> [引く回数（既定 3）] [なでる長さ（既定 0.3）] [横へのずれ（既定 0.01）]
//   書き出した JSON を node tools/play-shot.mjs cloth --steps <その .json> に渡す。
// すること: 自分の番が来るたびに、台の手前に垂れたクロス (0.5, 0.95) を手前へなでる（PointerEvent を canvas に送る）。
//   なでる長さを 60ms で動かすので、長さ 0.3 で速さおよそ 5（台の横幅 / 秒）。引いた直後・止まる途中・結果の一言が出た所を撮る。最後に結果の画面を撮る。
import fs from 'node:fs';

const [out, nArg, lenArg, dxArg] = process.argv.slice(2);
if (!out) { console.error('使い方: node tools/probes/cloth-pull.mjs <書き出す .json> [引く回数] [なでる長さ] [横へのずれ]'); process.exit(1); }
const n = Number(nArg) || 3;
const LEN = Number(lenArg) || 0.3;
const DX = dxArg === undefined ? 0.01 : Number(dxArg);

const pull = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = () => document.querySelector('#status')?.textContent || '';
  const t0 = Date.now();
  while (!st().includes('あなたのターン')) { if (Date.now() - t0 > 30000) return 'timeout: ' + st().slice(0, 60); await sleep(100); }
  await sleep(2600); // 番の表示は前の人の結果を見せている間に変わる。見せ終わるまでは引けない
  const c = document.querySelector('#board canvas');
  const r = c.getBoundingClientRect(), W = r.width;
  const P = (x, y) => ({ clientX: r.left + x * W, clientY: r.top + y * W, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true });
  const x0 = 0.5, y0 = 0.95;
  c.dispatchEvent(new PointerEvent('pointerdown', P(x0, y0)));
  for (let i = 1; i <= 3; i++) { await sleep(20); c.dispatchEvent(new PointerEvent('pointermove', P(x0 + ${DX} * i / 3, y0 + ${LEN} * i / 3))); }
  c.dispatchEvent(new PointerEvent('pointerup', P(x0 + ${DX}, y0 + ${LEN})));
  return 'pulled';
})()`;

const steps = [{ wait: 2500 }, { shot: 'start', selector: '#board' }];
for (let i = 0; i < n; i++) {
  steps.push({ eval: pull, as: 'pull' + i }, { wait: 120 }, { shot: `p${i}-pull`, selector: '#board' }, { wait: 900 }, { shot: `p${i}-result`, selector: '#board' });
}
steps.push({ wait: 6000 }, { shot: 'end', full: true });
fs.writeFileSync(out, JSON.stringify(steps, null, 1));
console.log('書き出した:', out, `（${steps.length} 操作）`);
