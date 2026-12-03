#!/usr/bin/env node
// 輪投げで自分の番に輪を投げる操作を、play-shot.mjs の操作の JSON にして書き出す台本（2026-12-03 の UI・UX の20回目の確かめに作った）。
// 使い方: node tools/probes/wanage-throw.mjs <書き出す .json> [投げる回数（既定 3）]
//   書き出した JSON を node tools/play-shot.mjs wanage --rule rounds=3 --steps <その .json> に渡す。
// すること: 始めに点数の札の点・飛ぶ字（.fly-text）・判子の出た時刻を記録する見張りを置き、自分の番が来るたびに奥の5点の棒（左）をねらって輪を前へなでる
//   （PointerEvent を canvas に送る。ボウリングと同じ操作）。投げた直後・棒を下りている途中・止まった直後を撮る。最後に数え上げを待って撮り、記録を evals.log に返す。
import fs from 'node:fs';

const [out, nArg] = process.argv.slice(2);
if (!out) { console.error('使い方: node tools/probes/wanage-throw.mjs <書き出す .json> [投げる回数]'); process.exit(1); }
const n = Number(nArg) || 3;

const watch = `(() => {
  window.__log = [];
  const t0 = performance.now();
  const pts = () => [...document.querySelectorAll('#board .cc-opp .pt-score')].map((e) => e.textContent.replace('点', '')).join(',');
  let last = '';
  new MutationObserver((ms) => {
    for (const m of ms) for (const a of m.addedNodes) {
      if (a.classList?.contains('fly-text')) window.__log.push([Math.round(performance.now() - t0), 'fly', a.textContent]);
    }
    const p = pts();
    if (p !== last) { last = p; window.__log.push([Math.round(performance.now() - t0), 'pts', p]); }
    const st = document.querySelector('.end-stamp');
    if (st && !window.__stamp) { window.__stamp = 1; window.__log.push([Math.round(performance.now() - t0), 'stamp', st.textContent]); }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  return true;
})()`;

// 奥の左の5点の棒 (0.35, 0.40) をねらう: 手もと (0.5, 1.40) から 前へ 0.2・左へ 0.03 を 75ms でなでる（ぶれと時間のずれで外れることもある）
const toss = `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const st = () => document.querySelector('#status')?.textContent || '';
  const t0 = Date.now();
  while (!st().includes('あなたのターン')) { if (Date.now() - t0 > 25000) return 'timeout: ' + st().slice(0, 60); await sleep(100); }
  await sleep(1800); // 番の表示は前の輪が飛んでいる・下りている間に変わる。止まるまでは投げられない
  const c = document.querySelector('#board canvas');
  const r = c.getBoundingClientRect(), W = r.width;
  const P = (x, y) => ({ clientX: r.left + x * W, clientY: r.top + y * W, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true });
  const sx = 0.5, y0 = 1.40, DX = -0.03, DY = 0.2;
  c.dispatchEvent(new PointerEvent('pointerdown', P(sx, y0)));
  for (let i = 1; i <= 3; i++) { await sleep(25); c.dispatchEvent(new PointerEvent('pointermove', P(sx + DX * i / 3, y0 - DY * i / 3))); }
  c.dispatchEvent(new PointerEvent('pointerup', P(sx + DX, y0 - DY)));
  return 'thrown';
})()`;

const steps = [{ wait: 2500 }, { eval: watch, as: 'watch' }];
for (let i = 0; i < n; i++) {
  steps.push({ eval: toss, as: 'toss' + i }, { wait: 1000 }, { shot: `t${i}-settle`, selector: '#board' }, { wait: 500 }, { shot: `t${i}-landed`, selector: '#board' });
}
steps.push({ wait: 4500 }, { shot: 'end-count', selector: '#board' }, { wait: 3500 }, { shot: 'end', full: true }, { eval: 'JSON.stringify(window.__log)', as: 'log' });
fs.writeFileSync(out, JSON.stringify(steps, null, 1));
console.log('書き出した:', out, `（${steps.length} 操作）`);
