// 画面をまたいでゲームの絵がつながる（2026-12-10。main.js の flyIcon。room.md「UI・UX の30回目」の7）のうち、招待で入る人の
// 「つながるまでの跳ねる絵 → 待合室の『いま選んでいるゲーム』の絵」を確かめる。play-two.mjs の --script 用（--guests 0 --no-start）。
//   node tools/play-two.mjs reversi --guests 0 --no-start --script tools/probes/uiux30-hop-fly.mjs
// ゲストのページは、読み込む前から見張りを仕掛けた入れ物で開く（play-two の join では仕掛けが間に合わない）。
// 返す値: hop = 跳ねる絵を見たか・flights = 飛んだ写しの字と最初・最後の位置・lobbyIc = 待合室の絵の位置・left = 飛び終わったあとに残った写しと隠した印の数
export default async function ({ host, base, code, sleep }) {
  const ctx = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP' });
  await ctx.addInitScript(() => {
    window.__hop = false;
    window.__fly = [];
    const watch = () => new MutationObserver(() => {
      if (document.querySelector('.wait-hop .wh-ic')) window.__hop = true;
      for (const n of document.querySelectorAll('.ic-fly')) {
        if (n.__seen) continue;
        n.__seen = true;
        const rec = { text: n.textContent, frames: [] };
        window.__fly.push(rec);
        const tick = () => { if (!n.isConnected) return; const r = n.getBoundingClientRect(); rec.frames.push([Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]); requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
    if (document.documentElement) watch(); else addEventListener('DOMContentLoaded', watch);
  });
  const page = await ctx.newPage();
  await page.goto(`${base}?room=${code}`);
  await page.fill('#ask-name', 'ゆうき');
  await page.press('#ask-name', 'Enter');
  await page.waitForSelector('#board .lobby-game-icon', { timeout: 20000 });
  await sleep(1500);
  const r = await page.evaluate(() => {
    const ic = document.querySelector('#board .lobby-game-icon').getBoundingClientRect();
    return {
      hop: window.__hop,
      flights: window.__fly.map((f) => ({ text: f.text, n: f.frames.length, first: f.frames[0], last: f.frames[f.frames.length - 1] })),
      lobbyIc: [Math.round(ic.left + ic.width / 2), Math.round(ic.top + ic.height / 2)],
      left: document.querySelectorAll('.ic-fly, .ic-hide').length,
    };
  });
  await ctx.close();
  return r;
}
