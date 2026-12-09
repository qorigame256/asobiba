// 数字タッチの「取り合い」（2026-12-09 の57回目の案）を人が2人の部屋で動かす、play-two.mjs の --script 用の台本。
//   node tools/play-two.mjs numtouch --rule share=on --rule size=4 --script tools/probes/numtouch-share-two.mjs --out <フォルダ>
// ホストとゲストが、それぞれの画面で「つぎは N」の N を 0.35秒おきに押し合う（ほぼ同時に押す数が出る）。全部取られて結果が出たら、
// 両方の画面の盤の色（だれのものか）と名前の札の数を比べる。
// 返す値（result.json の value）: 各画面で押した数・結果の画面の盤の持ち主（席の色）・一致したか・名前の札の文字。
export default async function ({ host, guests, shot, sleep }) {
  const guest = guests[0];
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
      await new Promise((r) => setTimeout(r, 350));
    }
    return got;
  }, offset);
  const board = (page) => page.evaluate(() => ({
    owners: [...document.querySelectorAll('.nt-cell')].map((b) => [Number(b.dataset.v), b.style.getPropertyValue('--c') || null, b.classList.contains('mine')]).sort((a, b) => a[0] - b[0]),
    chips: document.querySelector('.pt-row, .score-chips, .cc')?.textContent ?? '',
    status: document.querySelector('#status').textContent,
    sub: document.querySelector('.kj-sub')?.textContent ?? '',
  }));
  await sleep(3600); // 席の紹介と「よーい」
  const [a, b] = await Promise.all([presser(host, 0), presser(guest, 120)]);
  // 全部取られてから締め切り（1.5秒）と結果の画面まで待つ
  for (let i = 0; i < 60; i++) {
    const st = await Promise.all([host, guest].map((p) => p.evaluate(() => document.querySelector('#status').textContent)));
    if (st.every((t) => t.includes('結果'))) break;
    await sleep(100);
  }
  await sleep(300);
  const [ha, gb] = await Promise.all([board(host), board(guest)]);
  await shot(host, 'share-host');
  await shot(guest, 'share-guest');
  const same = ha.owners.every(([v, c], i) => gb.owners[i][0] === v && gb.owners[i][1] === c);
  const mineBoth = ha.owners.filter((o, i) => o[2] && gb.owners[i][2]).map((o) => o[0]); // 両方の画面で「自分のもの」になった数（あってはならない）
  return { pressedHost: a, pressedGuest: b, same, mineBoth, untaken: ha.owners.filter((o) => !o[1]).map((o) => o[0]), host: ha, guest: gb };
}
