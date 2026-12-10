// UI・UX の32回目（2026-12-10）: 対局の途中で見に来た待合室（4）と、人が2人いる結果の画面（1・2）を確かめる play-two.mjs 用の台本。
// 使い方: node tools/play-two.mjs tictactoe --script tools/probes/uiux32-two-result.mjs --out <フォルダ>
export default async function ({ host, guests, menu, shot, sleep }) {
  const g = guests[0];
  const out = {};
  await sleep(2800);
  await menu(g, '待合室へ');
  await sleep(400);
  const ok = await g.$('.invite-pop button:has-text("待合室へ")');
  if (ok) await ok.click();
  await sleep(800);
  out.away = await g.evaluate(() => ({
    title: getComputedStyle(document.getElementById('play-title')).display,
    status: document.getElementById('status').textContent,
    me: !!document.querySelector('.lobby-me'),
  }));
  await shot(g, 'guest-away');
  await g.click('button:has-text("対局の画面に戻る")');
  await sleep(800);
  out.backTitle = await g.evaluate(() => getComputedStyle(document.getElementById('play-title')).display);
  await host.click('#controls button:has-text("参りました")');
  await sleep(400);
  await host.click('.invite-pop button:has-text("参りました")');
  await sleep(3500);
  for (const [who, p] of [['host', host], ['guest', g]]) {
    out[who] = await p.evaluate(() => ({
      chips: [...document.querySelectorAll('.res-chip')].map((c) => c.textContent),
      dock: [...document.querySelectorAll('#dock .btn')].map((b) => b.textContent),
      okTop: Math.round(document.querySelector('#dock .again-ok')?.getBoundingClientRect().top ?? -1),
    }));
    await shot(p, `${who}-result`);
  }
  // ゲストが OK を押すと、下の段が「みんなを待っています」に替わる
  await g.click('#dock .again-ok');
  await sleep(1000);
  out.guestWait = await g.evaluate(() => document.getElementById('dock').textContent);
  await shot(g, 'guest-wait');
  return out;
}
