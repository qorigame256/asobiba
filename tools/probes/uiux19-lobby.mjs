// UI・UX の19回目（2026-12-02）の待合室の分を、人のいる部屋で撮る play-two.mjs 用の台本。
// 使い方: node tools/play-two.mjs daifugo --guests 1 --no-start --script tools/probes/uiux19-lobby.mjs --out <フォルダ>
// 見るもの: 入る前の部屋の様子（名前の小窓）・入ろうとしている人の空の札・CPU が席をゆずる・だれもいない部屋の知らせ・通信の棒・
//   ゲストの「📣 始めよう」・見ていない間に起きたことの帯・畳んだ詳細設定の札・観戦の列へ滑る札。
export default async function ({ host, guests, join, readyAll, shot, sleep, base, code }) {
  const [g1] = guests;
  const out = {};
  const browser = host.context().browser();
  const rows = (p, sel = '.lobby-list li') => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((li) => `${li.className}|${li.textContent.trim()}`), sel);

  // 1・2: 3人目が招待リンクを開いて名前の小窓のまま待つ
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p3 = await ctx.newPage();
  await p3.goto(`${base}?room=${code}`);
  await p3.waitForSelector('#ask-name');
  await sleep(3500);
  out.peek = await p3.evaluate(() => document.querySelector('.room-peek')?.textContent ?? null);
  await shot(p3, 'peek');
  out.hostKnock = await rows(host);
  await shot(host, 'host-knock', { full: true });
  // 8: 名前を入れて入る → ホストの画面で CPU の札が席をゆずる（0.6秒だけ出るので、入ってから見張る）
  const watchYield = host.evaluate(() => new Promise((ok) => { let seen = null; const t0 = performance.now(); const look = () => { const y = document.querySelector('.cpu-yield'); if (y) seen = y.textContent; if (!seen && performance.now() - t0 < 8000) setTimeout(look, 30); else ok(seen); }; look(); }));
  await p3.fill('#ask-name', 'さんにんめ');
  await p3.press('#ask-name', 'Enter');
  out.cpuYield = await watchYield;
  await sleep(1500);
  out.hostAfterJoin = await rows(host);

  // 1: だれもいない部屋のコード
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p4 = await ctx2.newPage();
  await p4.goto(`${base}?room=ZZZZZ`);
  await p4.waitForSelector('#ask-name');
  await sleep(9000);
  out.peekGone = await p4.evaluate(() => `${document.querySelector('.room-peek')?.className}|${document.querySelector('.room-peek')?.textContent}`);
  await shot(p4, 'peek-gone');
  await ctx2.close();

  // 6: 通信の棒（ping に遅れが載るまで待つ）
  out.sig = await host.evaluate(() => [...document.querySelectorAll('.lobby-list li')].map((li) => `${li.textContent.trim().slice(0, 12)}|${li.querySelector('.sig')?.className ?? '-'}|${li.querySelector('.sig')?.title ?? ''}`));

  // 4: 全員が準備OK → ゲストに「📣 始めよう」 → ホストに一言と揺れ
  await readyAll();
  await p3.click('#dock button:has-text("準備OK")').catch(() => {});
  await sleep(1500);
  out.guestDock = await g1.evaluate(() => document.querySelector('#dock')?.textContent);
  await shot(g1, 'guest-dock');
  const b = g1.locator('#dock button:has-text("始めよう")');
  if (await b.count()) {
    await b.click();
    out.hostNudge = await host.evaluate(() => new Promise((ok) => { const t0 = performance.now(); const look = () => { const go = [...document.querySelectorAll('#dock .btn')].find((x) => x.textContent === '始める'); const t = document.querySelector('#toast')?.textContent; if (go?.classList.contains('nudged')) ok(`${t}|nudged`); else if (performance.now() - t0 < 5000) setTimeout(look, 30); else ok(`${t}|no`); }; look(); }));
    await shot(host, 'host-nudged');
  }

  // 3: ゲスト1が裏に回っている間に、ホストがルールを変え・4人目が入る → 戻ると帯
  await g1.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(500);
  out.ruleChanged = await host.evaluate(() => {
    const d = document.querySelector('#board details.lobby-rules:not(.vote-pick)');
    d.open = true;
    const sel = d.querySelector('select:not([disabled])');
    if (!sel) return null;
    sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length;
    sel.dispatchEvent(new Event('change'));
    return sel.closest('label')?.textContent?.trim().slice(0, 20);
  });
  await sleep(500);
  await host.evaluate(() => { const d = document.querySelector('#board details.lobby-rules:not(.vote-pick)'); if (d) d.open = false; });
  const p5 = await join('よにんめ');
  await sleep(3500);
  await g1.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  await sleep(2500);
  out.catchUp = await g1.evaluate(() => document.querySelector('.lobby-catchup')?.textContent ?? null);
  await shot(g1, 'guest-catchup');

  // 5: 畳んだ詳細設定の札（ゲストの画面）
  out.chips = await g1.evaluate(() => [...document.querySelectorAll('.rule-chip')].map((c) => `${c.className}|${c.textContent}`));
  await shot(g1, 'guest-chips', { full: true });

  // 7: ホストが4人目を観戦に回す → 札が観戦の列へ滑る（ゲストの画面で動きを数える）
  const anims = g1.evaluate(() => new Promise((ok) => { let n = 0; const t0 = performance.now(); const look = () => { n = Math.max(n, document.getAnimations().filter((a) => a.effect?.target?.closest?.('.lobby-watch')).length); if (performance.now() - t0 < 4000) setTimeout(look, 20); else ok(n); }; look(); }));
  out.bench = await host.evaluate(() => {
    const d = [...document.querySelectorAll('details')].find((x) => x.querySelector('summary')?.textContent.includes('観戦に回す'));
    if (!d) return 'no-panel';
    d.open = true;
    const cb = [...d.querySelectorAll('label')].find((l) => l.textContent.includes('よにんめ'))?.querySelector('input');
    if (!cb) return 'no-box:' + d.textContent.slice(0, 80);
    cb.click();
    return 'ok';
  });
  out.watchAnims = await anims;
  await sleep(800);
  out.watchRows = await rows(g1, '.lobby-watch li');
  await shot(g1, 'guest-watch', { full: true });
  await ctx.close();
  return out;
}
