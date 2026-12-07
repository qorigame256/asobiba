// テーブルサッカーの「当てた所と向き」と「ゴールの瞬間をもう一度」（2026-12-07 の UI・UX の25回目）を、CPU との部屋で撮るための操作の JSON を書き出す。
// 使い方: node tools/probes/tsoccer-fx-steps.mjs > <scratchpad>/tsoccer-fx.json
//         node tools/play-shot.mjs tsoccer --rule points=7 --steps <scratchpad>/tsoccer-fx.json --out <フォルダ> --timeout 170
// 撮るもの: kick-1〜3.png（けった直後 0.08〜0.25秒）・rep-1〜2.png（もう一度を流している途中）・dim.png（暗くなりかけ）。
// 結果（result.json の evals）の kick-n・rep-n が false なら、その回は待ちの間に起きなかった（運。流し直す）。
const wait = (cond, as) => ({
  eval: `(async () => { const m = await import('/js/games/tsoccer.js'); const t0 = performance.now(); while (performance.now() - t0 < 9000) { const p = m.peekUi(); if (p && (${cond})) return true; await new Promise((r) => setTimeout(r, 15)); } return false; })()`,
  as,
});
const steps = [{ wait: 2800 }];
for (let i = 1; i <= 3; i++) steps.push(wait('p.kickAge !== null && p.kickAge > 80 && p.kickAge < 250 && p.phase === "fly"', `kick-${i}`), { shot: `kick-${i}`, selector: '#board canvas' });
for (let i = 1; i <= 2; i++) {
  steps.push(wait('p.rep === "dim"', `dim-${i}`), { shot: `dim-${i}`, selector: '#board canvas' });
  steps.push(wait('p.rep === "play"', `rep-${i}`), { wait: 900 }, { shot: `rep-${i}`, selector: '#board canvas' });
}
console.log(JSON.stringify(steps, null, 1));
