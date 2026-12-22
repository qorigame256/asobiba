// UI・UX の24回目の小窓の5つ（2026-12-06。main.js の syncGuard・dragToClose・fillInviteFaces・openView・askLeave）を、2人の部屋で確かめる play-two.mjs 用の台本。
//   node tools/play-two.mjs daifugo --guests 0 --no-start --script tools/probes/uiux24-pops.mjs --out <フォルダ>
//   変更前の絵だけ撮るとき（前の版を --app で見せる）: 環境変数 UIUX24_BEFORE=1 を付ける（招待の小窓と見やすさの小窓を撮るだけ。前の版は confirm で聞くので、出る・戻るは試さない）。
// 見ること:
//  4 招待の小窓を開いたまま人が入ると「いま2人」と札が増える（QR の全画面にも出る）
//  5 「戻る」（page.goBack）で、QR の全画面 → 招待の小窓 の順に閉じ、部屋を出る確認は出ない。小窓が無いときの「戻る」は部屋を出る確認の小窓
//  7 見出しを少し引いて離すと戻り、大きく引くと閉じる（閉じたあとの「戻る」も部屋を出る確認になる＝受け皿がずれていない）
//  9 部屋を出る確認の小窓（ホストの待合室・ゲストの対局の途中・ホストの対局の途中）。「残る」で部屋に残る
//  8 見やすさの小窓（ホームで「戻る」で閉じ、ページは移らない）
// 返す値: checks（名前 → true/false と中身）。絵は --out に書く。
export default async function ({ host, join, readyAll, shot, sleep }) {
  const before = process.env.UIUX24_BEFORE === '1';
  const checks = {};
  // 1つ見るたびに「OK  名前」「NG  名前」の行も出す（壊す確認の tools/break-plans/uiux24-pops.json が拾う。途中で操作が止まっても、そこまでの分は残る）
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); };
  const count = (p, sel) => p.evaluate((s) => document.querySelectorAll(s).length, sel);
  const inRoom = (p) => p.evaluate(() => document.getElementById('screen-play')?.hidden === false);
  // 4 招待の小窓
  await host.click('.dock-inv, #btn-invite:not([hidden])');
  await host.waitForSelector('.invite-pop .invite-qr svg', { timeout: 15000 }).catch(() => {});
  await sleep(500);
  await shot(host, '4-invite-1');
  const guest = await join('はなこ');
  await sleep(2500);
  await shot(host, '4-invite-2');
  const boxH = (p, sel) => p.evaluate((s) => { const b = document.querySelector(s); return b ? Math.round(b.getBoundingClientRect().height) : null; }, sel);
  checks['寸法: 招待の小窓の箱の高さ px'] = await boxH(host, '.invite-pop .invite-box');
  if (!before) ok('4 いま2人', await host.evaluate(() => document.querySelector('.invite-pop .in-cnt b')?.textContent === '2'), await host.evaluate(() => document.querySelector('.invite-pop .invite-in')?.textContent));
  if (before) {
    await host.keyboard.press('Escape');
    await sleep(400);
  } else {
    // QR の全画面
    if (await count(host, '.invite-qr.can-zoom')) {
      await host.click('.invite-qr.can-zoom');
      await sleep(500);
      await shot(host, '4-qr-full');
      ok('4 QR の全画面に人', (await count(host, '.qr-full .in-who')) === 2);
      // 5 戻る: QR の全画面 → 招待の小窓
      await host.goBack();
      await sleep(400);
      ok('5 戻るで QR の全画面だけ閉じる', !(await count(host, '.qr-full')) && (await count(host, '.invite-pop:not(.closing)')) === 1);
    }
    await host.goBack();
    await sleep(500);
    ok('5 戻るで招待の小窓が閉じ、部屋に残る', !(await count(host, '.invite-pop')) && (await inRoom(host)));
    // 小窓が無いときの「戻る」は部屋を出る確認の小窓（ホストの待合室）
    await host.goBack();
    await sleep(900);
    await shot(host, '9-leave-host-lobby');
    ok('9 戻るで部屋を出る確認の小窓', (await count(host, '.leave-pop')) === 1, await host.evaluate(() => document.querySelector('.leave-pop')?.innerText));
    // 聞いている間の「戻る」は「残る」と同じ
    await host.goBack();
    await sleep(500);
    ok('9 聞いている間の戻るは残る', !(await count(host, '.leave-pop')) && (await inRoom(host)));
    // 7 引いて閉じる
    await host.click('.dock-inv, #btn-invite:not([hidden])');
    await sleep(600);
    const grip = await host.evaluate(() => { const r = document.querySelector('.invite-pop .invite-title').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await host.mouse.move(grip.x, grip.y);
    await host.mouse.down();
    for (let i = 1; i <= 8; i++) { await host.mouse.move(grip.x, grip.y + i * 5); await sleep(16); }
    await shot(host, '7-drag-40');
    await host.mouse.up();
    await sleep(500);
    ok('7 少し引くと戻る', (await count(host, '.invite-pop:not(.closing)')) === 1);
    await host.mouse.move(grip.x, grip.y);
    await host.mouse.down();
    for (let i = 1; i <= 10; i++) { await host.mouse.move(grip.x, grip.y + i * 15); await sleep(16); }
    await shot(host, '7-drag-150');
    await host.mouse.up();
    await sleep(500);
    ok('7 大きく引くと閉じる', !(await count(host, '.invite-pop')) && (await inRoom(host)));
    await host.goBack();
    await sleep(700);
    ok('7 閉じたあとの戻るは部屋を出る確認', (await count(host, '.leave-pop')) === 1);
    await host.click('.leave-pop button:has-text("残る")');
    await sleep(500);
    ok('9 残るで部屋に残る', !(await count(host, '.leave-pop')) && (await inRoom(host)));
    // 9 対局の途中
    await readyAll();
    await host.click('#dock button:has-text("始める")');
    await sleep(3500);
    await guest.click('#btn-leave');
    await sleep(1300);
    await shot(guest, '9-leave-guest-mid');
    ok('9 ゲストの対局の途中は席が CPU に', (await guest.evaluate(() => document.querySelector('.leave-pop')?.innerText ?? '')).includes('CPU が代わりに'));
    await guest.click('.leave-pop button:has-text("残る")');
    await host.click('#btn-leave');
    await sleep(1300);
    await shot(host, '9-leave-host-mid');
    ok('9 ホストの対局の途中は止まる', (await host.evaluate(() => document.querySelector('.leave-pop')?.innerText ?? '')).includes('対局が止まります'));
    await host.click('.leave-pop button:has-text("出る")');
    await sleep(1200);
    ok('9 出るでホームへ', !(await inRoom(host)));
  }
  // 8 見やすさの小窓（ホームで）
  if (before) {
    await host.evaluate(() => { window.confirm = () => true; });
    await host.click('#btn-leave');
    await sleep(1200);
  }
  const url0 = host.url();
  await host.click('#btn-view');
  await sleep(1600);
  await shot(host, '8-view');
  checks['寸法: 見やすさの小窓の中身の高さ px'] = await host.evaluate(() => document.querySelector('.view-box')?.scrollHeight ?? null);
  if (!before) {
    await host.click('.pv-twoTap ~ .view-seg button:has-text("使う")');
    await host.click('.pv-shapes ~ .view-seg button:has-text("使う")');
    await sleep(1500);
    await shot(host, '8-view-on');
    ok('8 形を添えるの見本が変わる', await host.evaluate(() => document.querySelector('.pv-shapes').classList.contains('on')));
    await host.click('.pv-twoTap ~ .view-seg button:has-text("切る")');
    await host.click('.pv-shapes ~ .view-seg button:has-text("切る")');
    // play-two.mjs はホームを2回開くので、前のページへ戻っても同じホームが出る。同じページのままかを、ページに置いた印で見る
    await host.evaluate(() => { window.__u24doc = 1; });
    await host.goBack();
    await sleep(600);
    ok('5 ホームの戻るで小窓だけ閉じる', !(await count(host, '.invite-pop')) && host.url() === url0 && (await host.evaluate(() => window.__u24doc === 1 && document.getElementById('screen-home')?.hidden === false)));
  }
  // NG があれば落とす（play-two.mjs の終了コードを 2 にして、壊す確認の道具に「落ちた」と分かるように）
  const bad = Object.entries(checks).filter(([k, v]) => !k.startsWith('寸法') && !(Array.isArray(v) ? v[0] : v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join('・'));
  return checks;
}
