// 王様ゲームの人どうしの部屋で、挑戦の様子（stream）がほかの人の画面に出るかを見る play-two.mjs の台本（2026-12-04 に足したときの確かめに作った）。
// 使い方: node tools/play-two.mjs ousama --script tools/probes/ousama-two.mjs [--out <フォルダ>]
//   ホスト・ゲスト1人・CPU 1人の3人。両方の画面に ousama-play.mjs の見張り（王様なら命令・指名されたら挑戦）を置き、
//   人が挑戦している間、もう1人の画面の見守りの欄（.ou-area）の字・線の点の数を 300ms ごとに記録する。人の挑戦が2回見られるか 100秒で終わる。
//   見守る側の字が挑戦の途中で変わっていれば、stream が届いて描かれている。
import { driver } from './ousama-play.mjs';

const watchLog = `(() => {
  window.__watch = [];
  setInterval(() => {
    const rev = document.querySelector('#board .ou-reveal')?.textContent || '';
    const area = document.querySelector('#board .ou-area');
    if (!area || !rev || rev.includes('あなた') || area.textContent.includes('挑戦中')) return;
    const head = document.querySelector('#board .ou-stage .ou-head')?.textContent || '';
    const big = area.querySelector('.ou-big')?.textContent || '';
    const note = area.querySelector('.ou-note')?.textContent || '';
    const mark = area.querySelector('.ou-mark')?.style.left || '';
    const lit = area.querySelectorAll('.ou-cell.lit, .ou-cell.hit, .ou-cell.miss').length;
    const row = [head.replace(/.*「/, '').slice(0, 24), big, note, mark, lit].join(' | ');
    if (window.__watch[window.__watch.length - 1] !== row) window.__watch.push(row);
  }, 300);
  return 'watch';
})()`;

export default async function ({ host, guests, shot, sleep }) {
  const guest = guests[0];
  await sleep(2500);
  for (const p of [host, guest]) { await p.evaluate(driver); await p.evaluate(watchLog); }
  const t0 = Date.now();
  let shots = 0;
  while (Date.now() - t0 < 100000) {
    await sleep(1500);
    const plays = (await host.evaluate(() => window.__log.filter((x) => x.includes(' play: ')).length)) + (await guest.evaluate(() => window.__log.filter((x) => x.includes(' play: ')).length));
    for (const [p, name] of [[host, 'host'], [guest, 'guest']]) {
      const watching = await p.evaluate(() => { const r = document.querySelector('#board .ou-reveal')?.textContent || ''; const a = document.querySelector('#board .ou-area'); return !!a && !!r && !r.includes('あなた') && !a.textContent.includes('挑戦中'); });
      if (watching && shots < 6) await shot(p, `watch-${name}-${shots++}`);
    }
    if (plays >= 2) { await sleep(6000); break; }
  }
  const out = {};
  for (const [p, name] of [[host, 'host'], [guest, 'guest']]) out[name] = await p.evaluate(() => ({ log: window.__log, watch: window.__watch }));
  return out;
}
