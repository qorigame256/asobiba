// 数字タッチの取り合いの「何秒差」（2026-12-10。UI・UX の29回目）を人が2人の部屋で確かめる、play-two.mjs の --script 用の台本。
//   node tools/play-two.mjs numtouch --rule share=on --rule size=4 --script tools/probes/uiux29-numtouch-gap.mjs --out <フォルダ>
// ホストとゲストが「つぎは N」の N を 0.35秒おきにほぼ同時に押し合う（numtouch-share-two.mjs の押し方に、押す間のばらつきを足した）。ページの中で GAMES.numtouch.render を包んで局面を覚え、
// 結果の画面で、各画面の「◯秒差」の札（.nt-gap）が「自分も押したのにほかの人が取った数」だけに付き、字が局面の ms の差と同じかを見る。
// 返す値（result.json の value）: 画面ごとの札の数・局面から数えた本来の数・食い違い。
export default async function ({ host, guests, shot, sleep }) {
  const guest = guests[0];
  const arm = (page) => page.evaluate(async () => {
    const { GAMES } = await import('./js/games/index.js');
    const g = GAMES.numtouch;
    const orig = g.render;
    g.render = function (root, s, o) { window.__s = s; window.__me = o.me; return orig.call(this, root, s, o); };
  });
  await arm(host);
  await arm(guest);
  const presser = (page, offset) => page.evaluate(async (offset) => {
    await new Promise((r) => setTimeout(r, offset));
    const got = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) {
      const head = document.querySelector('.nt-next')?.textContent ?? '';
      const n = (head.match(/\d+/) || [])[0];
      if (!n && got.length) break;
      const b = n && document.querySelector(`.nt-cell[data-v="${n}"]`);
      if (b && !b.disabled) { b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })); got.push(Number(n)); }
      await new Promise((r) => setTimeout(r, 280 + Math.random() * 160)); // ばらつかせて、差のある取り合いも作る
    }
    return got;
  }, offset);
  await sleep(3600);
  await Promise.all([presser(host, 0), presser(guest, 60)]);
  for (let i = 0; i < 60; i++) {
    const st = await Promise.all([host, guest].map((p) => p.evaluate(() => document.querySelector('#status').textContent)));
    if (st.every((t) => t.includes('結果'))) break;
    await sleep(100);
  }
  await sleep(300);
  const check = (page) => page.evaluate(() => {
    const s = window.__s, me = window.__me;
    const owner = (v) => { const c = s.tk[v - 1]; return c.length ? c.reduce((a, b) => (b[1] < a[1] || (b[1] === a[1] && b[0] < a[0]) ? b : a))[0] : null; };
    const want = {};
    for (let v = 1; v <= s.tk.length; v++) {
      const mine = s.tk[v - 1].find(([p]) => p === me);
      const own = owner(v);
      if (mine && own !== null && own !== me) { const d = mine[1] - s.tk[v - 1].find(([p]) => p === own)[1]; want[v] = d <= 0 ? '同時' : `${(Math.ceil(d / 10) / 100).toFixed(2)}秒差`; }
    }
    const got = {};
    document.querySelectorAll('.nt-cell').forEach((b) => { const t = b.querySelector('.nt-gap'); if (t) got[b.dataset.v] = t.textContent; });
    const bad = [...new Set([...Object.keys(want), ...Object.keys(got)])].filter((v) => want[v] !== got[v]).map((v) => ({ v, want: want[v] ?? null, got: got[v] ?? null }));
    const both = Object.keys(got).filter((v) => document.querySelector(`.nt-cell[data-v="${v}"]`).classList.contains('mine'));
    return { tk: JSON.stringify(s.tk), phase: s.phase, me, tags: Object.keys(got).length, want: Object.keys(want).length, got, bad, onMine: both };
  });
  const [h, g] = [await check(host), await check(guest)];
  await shot(host, 'gap-host');
  await shot(guest, 'gap-guest');
  return { host: h, guest: g };
}
