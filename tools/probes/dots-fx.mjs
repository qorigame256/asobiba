#!/usr/bin/env node
// 点と線の演出（どくろ・金の四角を閉じた瞬間・決着の数え上げ）を確かめる操作を、play-shot.mjs の操作の JSON にして書き出す台本（2026-12-03 の UI・UX の20回目に作った）。
// 使い方: node tools/probes/dots-fx.mjs <書き出す .json>
//   node tools/play-shot.mjs dots --rule size=3 --rule skull=true --rule gold=true --steps <その .json>
// すること: 状態の欄の点（b.pl）・飛ぶ字（.fly-text）・どくろ／金の四角の揺れ（skull-hit / gold-hit）・数え上げ（.cnt）・判子の出た時刻を記録する見張りを置き、
//   自分の番が来るたびに引ける線をくじで1本押して、決着まで打つ。どくろが揺れたら1枚、決着の数え上げの途中と終わりを撮る。記録は evals.log。
import fs from 'node:fs';

const out = process.argv[2];
if (!out) { console.error('使い方: node tools/probes/dots-fx.mjs <書き出す .json>'); process.exit(1); }

const watch = `(() => {
  window.__log = [];
  const t0 = performance.now();
  const T = () => Math.round(performance.now() - t0);
  const pts = () => [...document.querySelectorAll('#status .status-sub b.pl')].map((e) => e.textContent).filter((x) => /\\d$/.test(x)).join(',');
  let last = '', cntSeen = false;
  new MutationObserver((ms) => {
    for (const m of ms) {
      for (const a of m.addedNodes) {
        if (a.classList?.contains('fly-text')) window.__log.push([T(), 'fly', a.textContent]);
        if (a.classList?.contains('end-stamp')) window.__log.push([T(), 'stamp', a.textContent]);
      }
    }
    const p = pts();
    if (p !== last) { last = p; window.__log.push([T(), 'pts', p]); }
    const hit = document.querySelector('.dt-box.skull-hit, .dt-box.gold-hit');
    if (hit && hit !== window.__hit) { window.__hit = hit; window.__log.push([T(), 'hit', hit.className]); }
    if (!cntSeen && document.querySelector('.dt-box.cnt')) { cntSeen = true; window.__log.push([T(), 'count', document.querySelectorAll('.dt-box.cnt').length]); }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  return true;
})()`;

// 自分の番なら引ける線をくじで押す。どくろか金が揺れたら止まって返す（その瞬間を撮るため）。決着したら返す
const play = (stopOnHit) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) { // play-shot の式は10秒で切れるので、8秒で返して同じ式を何回も並べる
    if (document.querySelector('.dt-box.cnt') || document.querySelector('.end-stamp')) return 'end';
    if (${stopOnHit} && document.querySelector('.dt-box.skull-hit, .dt-box.gold-hit')) return 'hit';
    const ls = [...document.querySelectorAll('#board .dt-line.playable')];
    if (ls.length) { ls[Math.floor(Math.random() * ls.length)].click(); await sleep(60); const again = document.querySelectorAll('#board .dt-line.playable'); if (again.length === ls.length) document.querySelector('#board .dt-line.playable.tap-ghost, #board .dt-line.playable')?.click(); }
    await sleep(250);
  }
  return 'more';
})()`;

const steps = [{ wait: 2500 }, { eval: watch, as: 'watch' }];
for (let i = 0; i < 8; i++) steps.push({ eval: play(true), as: 'play1-' + i });
steps.push({ wait: 150 }, { shot: 'hit' });
for (let i = 0; i < 8; i++) steps.push({ eval: play(false), as: 'play2-' + i });
steps.push({ wait: 900 }, { shot: 'count' },
  { wait: 3500 }, { shot: 'end' },
  { eval: 'JSON.stringify(window.__log)', as: 'log' },
);
fs.writeFileSync(out, JSON.stringify(steps, null, 1));
console.log('書き出した:', out);
