// ニアピンクイズの順番に答えるの「答えの数の線」（2026-12-10。UI・UX の29回目）を人が2人＋CPU の部屋で確かめる、play-two.mjs の --script 用の台本。
//   node tools/play-two.mjs nearpin --rule seq=on --cpus 3 --script tools/probes/uiux29-nearpin-line.mjs --out <フォルダ>
// 1問目の番を最後まで回す（人の番では数を打って「答える」。CPU は自分で答える）。答えが1つ増えるたびに、両方の画面の数の線の札（.nq-sm）を
// 「増えた直後（0.03秒）」と「0.6秒後」に読み、札が小さい順に左から並ぶか・前からあった札が前の位置から動いたか・正解（★）が出ていないかを見る。
// 返す値（result.json の value）: 答えが増えるたびの札の並び（数・left）と、動いた札の数。絵は線が4つ・5つの時点（host）と最後（guest）。
export default async function ({ host, guests, shot, sleep }) {
  const guest = guests[0];
  const pages = { host, guest };
  const status = (page) => page.evaluate(() => document.querySelector('#status').textContent);
  const typeOn = (page, keys) => page.evaluate((keys) => { for (const k of keys) window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); }, keys);
  const read = (page) => page.evaluate(() => {
    const box = document.querySelector('.nq-sl');
    if (!box) return null;
    const w = box.querySelector('.nq-sl-marks').getBoundingClientRect();
    return {
      chips: [...box.querySelectorAll('.nq-sm')].map((c) => {
        const r = c.getBoundingClientRect();
        return { v: c.querySelector('b').textContent, who: c.querySelector('span').textContent, x: Math.round(r.left + r.width / 2 - w.left), top: Math.round(r.top - w.top), left: c.style.left, isNew: c.classList.contains('new'), inBox: r.left >= w.left - 1 && r.right <= w.right + 1 };
      }),
      star: !!document.querySelector('.nq-star'),
      overlap: (() => { // 同じ段の札が重なっていないか
        const rs = [...box.querySelectorAll('.nq-sm')].map((c) => c.getBoundingClientRect());
        for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
          const a = rs[i], b = rs[j];
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) return true;
        }
        return false;
      })(),
    };
  });
  const out = { steps: [] };
  await sleep(3000);
  const vals = [500, 120, 900, 300];
  let typed = 0;
  let last = 0;
  for (let t = 0; t < 600; t++) {
    const h = await read(host);
    const n = h?.chips.length ?? 0;
    if (n > last) {
      const early = { host: h, guest: await read(guest) };
      await sleep(600);
      const late = { host: await read(host), guest: await read(guest) };
      const moved = late.host.chips.filter((c) => { const e = early.host.chips.find((x) => x.who === c.who); return e && !e.isNew && Math.abs(e.x - c.x) > 3; }).length;
      const sorted = (r) => r.chips.map((c) => Number(c.v.replace(/,/g, ''))).every((v, i, a) => i === 0 || a[i - 1] <= v)
        && r.chips.every((c, i, a) => i === 0 || a[i - 1].x < c.x);
      out.steps.push({ n, earlyX: early.host.chips.map((c) => `${c.v}@${c.x}`), lateX: late.host.chips.map((c) => `${c.v}@${c.x}/${c.top}`), moved, sortedHost: sorted(late.host), sortedGuest: sorted(late.guest), star: late.host.star || late.guest.star, overlap: late.host.overlap || late.guest.overlap, inBox: late.host.chips.every((c) => c.inBox) });
      if (n === 4 || n === 5) await shot(host, `line-${n}`);
      last = n;
      if (n >= 5) { await shot(guest, 'line-guest'); break; }
    }
    for (const [, page] of Object.entries(pages)) {
      if ((await status(page)).includes('あなたのターン') && !(await page.evaluate(() => document.querySelector('.az-pad')?.dataset.sent))) {
        await typeOn(page, [...String(vals[typed++ % vals.length]), 'Enter']);
      }
    }
    await sleep(100);
  }
  return out;
}
