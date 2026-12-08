// 動きを減らす設定の端末で、まとめた吹き出し（同じリアクションの「×2」）が、まとめた時から数え直して消えるか
// （2026-11-18 の Codex の点検の直し。main.js の mergeBubble で消える動き react-out をいつも数え直す）を見る play-two.mjs 用の台本。
//   node tools/play-two.mjs tictactoe --script tools/probes/react-calm.mjs --out <フォルダ>
// すること: 部屋を作った人の画面を「動きを減らす」にする（Playwright の emulateMedia）→ ゲストが「ナイス！」→ 1.5秒後に部屋を作った人も「ナイス！」（×2 にまとまる）
//   → 最初の吹き出しから 2.9秒（元の消える時刻 2.6秒の後・まとめた時から 1.4秒）でまだ見えている → まとめた時から 3.0秒で消えている。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
export default async function ({ host, guests, shot, sleep }) {
  const [g] = guests;
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); };
  const q = (p, fn, arg) => p.evaluate(fn, arg);
  await host.emulateMedia({ reducedMotion: 'reduce' });
  await sleep(2500);
  ok('部屋を作った人の画面は動きを減らす設定', await q(host, () => matchMedia('(prefers-reduced-motion: reduce)').matches));
  const nice = (p) => q(p, () => [...document.querySelectorAll('.react-bar button')].find((b) => b.textContent.trim() === 'ナイス！').click());
  const bubble = (p) => q(p, () => {
    const b = [...(document.getElementById('reactions')?.children ?? [])].find((x) => x.dataset.word === 'ナイス！');
    return b ? { op: Number(getComputedStyle(b).opacity), x: b.querySelector('.react-x')?.textContent ?? '' } : null;
  });
  await nice(g);
  await host.waitForFunction(() => [...(document.getElementById('reactions')?.children ?? [])].some((x) => x.dataset.word === 'ナイス！'), null, { timeout: 5000 });
  const t0 = Date.now();
  await sleep(1500);
  await nice(host);
  const tm = Date.now();
  await sleep(100);
  const b1 = await bubble(host);
  ok('まとめると ×2', b1?.x === '×2', JSON.stringify(b1));
  await sleep(Math.max(0, t0 + 2900 - Date.now()));
  const b2 = await bubble(host);
  ok('最初の吹き出しの消える時刻を過ぎても、まとめた吹き出しは見えている', b2 && b2.op > 0.9, `${Date.now() - t0}ms: ${JSON.stringify(b2)}`);
  await shot(host, 'react-calm');
  await sleep(Math.max(0, tm + 3000 - Date.now()));
  const b3 = await bubble(host);
  ok('まとめた時から 2.6秒で消える', !b3, `${Date.now() - tm}ms: ${JSON.stringify(b3)}`);
  if (Object.values(checks).some((v) => (Array.isArray(v) ? !v[0] : !v))) throw new Error('NG: ' + JSON.stringify(checks));
  return checks;
}
