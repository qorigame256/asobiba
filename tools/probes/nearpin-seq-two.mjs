// ニアピンクイズの「順番に答える」（2026-12-09 の57回目の案）を人が2人の部屋で動かす、play-two.mjs の --script 用の台本。
//   node tools/play-two.mjs nearpin --rule seq=on --script tools/probes/nearpin-seq-two.mjs --out <フォルダ>
// 2問ぶん、番の人の画面で数を打って「答える」。2人目は1人目と同じ数を打って止められるかも見る。答えが出たら両方の画面の目盛りの答えを並べる
// （「あなた」と相手の名前が入れ替わるだけで、数が同じなら一致）。
// 返す値（result.json の value）: 問ごとの答えた順（host / guest）・同じ数を打ったときの知らせ・両方の画面の目盛りの文字。
export default async function ({ host, guests, shot, sleep }) {
  const guest = guests[0];
  const pages = { host, guest };
  const status = (page) => page.evaluate(() => document.querySelector('#status').textContent);
  const typeOn = (page, keys) => page.evaluate((keys) => { for (const k of keys) window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); }, keys);
  const out = { qs: [] };
  await sleep(3000);
  for (let q = 0; q < 2; q++) {
    const order = [];
    let dup = null;
    let first = null;
    for (let k = 0; k < 2; k++) {
      let who = null;
      for (let i = 0; i < 150 && !who; i++) {
        for (const [name, page] of Object.entries(pages)) if ((await status(page)).includes('あなたのターン') && !order.includes(name)) who = name;
        if (!who) await sleep(100);
      }
      if (!who) { order.push('来ない'); break; }
      order.push(who);
      const page = pages[who];
      if (k === 1 && first !== null) {
        await typeOn(page, [...String(first)]);
        dup = await page.evaluate(() => ({ note: document.querySelector('.nq-dup')?.textContent, okDisabled: document.querySelector('.az-key.ok')?.disabled }));
        await typeOn(page, Array(6).fill('Backspace'));
      }
      const v = k === 0 ? 30 + q : 52 + q;
      if (k === 0) first = v;
      await typeOn(page, [...String(v), 'Enter']);
      await sleep(300);
    }
    // 答えの目盛りが両方に出るまで待つ
    for (let i = 0; i < 100; i++) {
      const ok = await Promise.all([host, guest].map((p) => p.evaluate(() => !!document.querySelector('.nq-line'))));
      if (ok.every(Boolean)) break;
      await sleep(100);
    }
    const marks = await Promise.all([host, guest].map((p) => p.evaluate(() => [...document.querySelectorAll('.nq-mark')].map((m) => m.textContent).sort())));
    if (q === 0) { await shot(host, 'np-host'); await shot(guest, 'np-guest'); }
    out.qs.push({ order, dup, marksHost: marks[0], marksGuest: marks[1] });
    await sleep(3500);
  }
  return out;
}
