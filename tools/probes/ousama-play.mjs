#!/usr/bin/env node
// 王様ゲームを、自分の番（王様・指名）が来るたびに自動で進める操作を、play-shot.mjs の操作の JSON にして書き出す台本（2026-12-04 に足したときの確かめに作った）。
// 使い方: node tools/probes/ousama-play.mjs <書き出す .json> [撮る回数（既定 12）] [撮る間（ms。既定 4000）]
//   書き出した JSON を node tools/play-shot.mjs ousama --steps <その .json> に渡す。
// すること: 画面の中で動く見張り（setInterval）を置く。王様の画面が出たら 1番・最初のお題・やさしい を選んで「命令する！」、
//   指名されたらお題ごとにそれらしく挑戦する（10秒ぴったりは 9.9秒・真ん中で止めるは 0.5秒あと・連打は 30回・ドンは「ドン！」から 0.2秒・
//   光った順は光ったマスを覚えて押す・一筆で丸はまるい点を指で送る）。したことは window.__log にためる。決まった間ごとに撮り、最後に記録を返す。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';


export const driver = `(() => {
  window.__log = [];
  const log = (x) => window.__log.push(Math.round(performance.now()) + ' ' + x);
  let busy = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const q = (s) => document.querySelector(s);
  const byText = (t) => [...document.querySelectorAll('#board button')].find((b) => b.textContent.includes(t) && !b.disabled);
  const tap = (el) => { const r = el.getBoundingClientRect(); const o = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, bubbles: true, pointerType: 'mouse', isPrimary: true };
    el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); el.click(); };
  async function step() {
    if (busy) return;
    const head = q('#board .ou-stage .ou-head')?.textContent || '';
    if (head.includes('あなたが王様')) {
      busy = true;
      const rows = [...document.querySelectorAll('#board .ou-row')];
      for (const [ri, pick] of [[0, 0], [1, 0], [2, 0]]) { const b = rows[ri]?.querySelectorAll('button')[pick]; if (b) { b.click(); await sleep(150); } }
      const rows2 = [...document.querySelectorAll('#board .ou-row')];
      log('king: ' + rows2.map((r) => r.querySelector('.on')?.textContent).join('/'));
      await sleep(300);
      byText('命令する')?.click();
      await sleep(800);
      busy = false;
      return;
    }
    const area = q('#board .ou-area');
    if (!area || area.dataset.done) return;
    const start = [...area.querySelectorAll('button')].find((b) => b.textContent === 'スタート');
    const paper = area.querySelector('canvas.ou-paper');
    const tapBtn = area.querySelector('.ou-tap');
    if (!start && !paper && !(tapBtn && tapBtn.textContent.includes('たたく'))) return;
    busy = true;
    area.dataset.done = '1';
    log('play: ' + head);
    if (head.includes('10秒ぴったり')) { start.click(); await sleep(9900); [...area.querySelectorAll('button')].find((b) => b.textContent === 'ストップ')?.click(); }
    else if (head.includes('真ん中で止める')) { start.click(); await sleep(500); byText('とめる')?.click(); }
    else if (head.includes('連打')) { for (let i = 0; i < 30; i++) { tap(tapBtn); await sleep(60); } await sleep(5200); }
    else if (head.includes('ドンで押す')) { tap(start); for (let i = 0; i < 80 && !area.querySelector('.ou-big.go'); i++) await sleep(50); await sleep(200); tap(area.querySelector('.ou-tap')); }
    else if (head.includes('光った順')) {
      const cells = [...area.querySelectorAll('.ou-cell')];
      const seen = [];
      const ob = new MutationObserver(() => cells.forEach((c, i) => { if (c.classList.contains('lit') && seen[seen.length - 1] !== i) seen.push(i); }));
      cells.forEach((c) => ob.observe(c, { attributes: true }));
      start.click();
      for (let i = 0; i < 100 && !cells[0].classList.contains('playable'); i++) await sleep(80);
      ob.disconnect();
      for (const i of seen) { tap(cells[i]); await sleep(200); }
    } else if (paper) {
      const r = paper.getBoundingClientRect();
      const P = (u) => ({ clientX: r.left + r.width * (0.5 + 0.35 * Math.cos(u)), clientY: r.top + r.height * (0.5 + 0.35 * Math.sin(u)), pointerId: 2, bubbles: true, pointerType: 'mouse', isPrimary: true });
      paper.dispatchEvent(new PointerEvent('pointerdown', P(0)));
      for (let k = 1; k <= 40; k++) { await sleep(20); paper.dispatchEvent(new PointerEvent('pointermove', P((k / 40) * Math.PI * 2.02))); }
      paper.dispatchEvent(new PointerEvent('pointerup', P(Math.PI * 2.02)));
    }
    log('played: ' + (area.querySelector('.ou-big, .ou-note')?.textContent || ''));
    await sleep(1500);
    busy = false;
  }
  setInterval(() => { step().catch((e) => log('err ' + e.message)); }, 300);
  return 'driver';
})()`;

const main = import.meta.url === pathToFileURL(process.argv[1] || '').href; // play-two.mjs の台本（ousama-two.mjs）から driver だけを読むときは書き出さない
const [out, nArg, gapArg] = process.argv.slice(2);
if (main && !out) { console.error('使い方: node tools/probes/ousama-play.mjs <書き出す .json> [撮る回数] [撮る間]'); process.exit(1); }
const n = Number(nArg) || 12;
const gap = Number(gapArg) || 4000;
const steps = [{ wait: 2500 }, { eval: driver, as: 'driver' }];
for (let i = 0; i < n; i++) steps.push({ wait: gap }, { shot: `s${String(i).padStart(2, '0')}`, selector: '#board' });
steps.push({ eval: 'JSON.stringify(window.__log)', as: 'log' }, { eval: "document.querySelector('#status')?.textContent", as: 'status' });
if (main) {
  fs.writeFileSync(out, JSON.stringify(steps, null, 1));
  console.log('書き出した:', out, `（${steps.length} 操作）`);
}
