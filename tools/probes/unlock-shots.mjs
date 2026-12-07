// 日替わりの遊びと開け方（2026-12-04。app/js/unlock.js と main.js の「日替わりの遊びを開ける」）を、アプリ版のふりで動かして撮り、数で確かめる（画面に出さないブラウザ）。
// 使い方: node tools/probes/unlock-shots.mjs [--no-build] [--only <場面の名前の一部>]
//   先に tools/build-native.mjs で native/www を作り直す（--no-build で飛ばす）。絵は Git に入れない tools/out/unlock-shots/ に書く。
// アプリ版のふりは tools/iap-shots.mjs と同じ（window.webkit の偽物と Capacitor の PluginHeaders）。課金の部品（NativePurchases）に加えて
// 広告の部品（AdMob）も名乗らせ、リワード広告は「見終わる（reward）」か「途中で閉じる（close）」を選べる。
// 部屋の場面は公開の中継サーバーにつなぐ（アプリ版の部屋の通り道）。ホストが部屋を作り、ゲストが部屋コードで入って、ゲストの投票の札がホストの開けた遊びだけかを見る。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { ROOT, fail, startServer } from '../play-common.mjs';

const argv = process.argv.slice(2);
const opt = { build: !argv.includes('--no-build'), only: argv.includes('--only') ? argv[argv.indexOf('--only') + 1] : '' };
if (opt.build) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build-native.mjs')], { stdio: 'inherit' });
  if (r.status !== 0) fail('native/www を作れませんでした');
}
const www = path.join(ROOT, 'native', 'www');
const out = path.join(ROOT, 'tools', 'out', 'unlock-shots');
fs.mkdirSync(out, { recursive: true });

const require = createRequire(import.meta.url);
const modDirs = [process.env.HEADLESS_SHOT_MODULES, path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'screen-check', 'node_modules')].filter(Boolean);
let pw = null;
for (const d of modDirs) { try { pw = require(path.join(d, 'playwright-core')); break; } catch { /* 次を試す */ } }
if (!pw) fail(`playwright-core が見つかりません（探した場所: ${modDirs.join(' / ')}）`);

const P = 'io.github.qorigame256.asobiba.';
const ID = { all: P + 'allgames', pick5: P + 'pick5', set: P + 'allgamesnoads', noads: P + 'removeads' };

// ページより先に置く偽物。args は { owned: [商品の番号], reward: 'reward' | 'close' }
function fakeShell({ owned, reward }) {
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  const m = (name, rtype = 'promise') => ({ name, rtype });
  const listeners = {};
  window.__rewardShown = 0;
  const fire = (ev, data = {}) => (listeners[ev] ?? []).forEach((fn) => fn(data));
  const adMethods = ['requestConsentInfo', 'showConsentForm', 'trackingAuthorizationStatus', 'requestTrackingAuthorization', 'initialize', 'setApplicationMuted', 'showBanner', 'hideBanner', 'resumeBanner', 'prepareInterstitial', 'showInterstitial', 'prepareRewardVideoAd', 'showRewardVideoAd', 'removeListener'];
  window.Capacitor = {
    PluginHeaders: [
      { name: 'NativePurchases', methods: [m('getProduct'), m('getPurchases'), m('purchaseProduct'), m('restorePurchases'), m('addListener', 'callback'), m('removeListener')] },
      { name: 'AdMob', methods: [...adMethods.map((x) => m(x)), m('addListener', 'callback')] },
    ],
    nativePromise: async (plugin, method, a) => {
      if (plugin === 'NativePurchases') {
        if (method === 'getProduct') return { product: { identifier: a.productIdentifier, priceString: '¥160' } };
        if (method === 'getPurchases') return { purchases: owned.map((id) => ({ productIdentifier: id })) };
        if (method === 'purchaseProduct') { owned.push(a.productIdentifier); return { productIdentifier: a.productIdentifier }; }
        if (method === 'restorePurchases' || method === 'removeListener') return {};
      }
      if (plugin === 'AdMob') {
        if (method === 'requestConsentInfo') return { status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true };
        if (method === 'trackingAuthorizationStatus') return { status: 'authorized' };
        if (method === 'prepareRewardVideoAd') return { adUnitId: a.adId };
        if (method === 'showRewardVideoAd') {
          window.__rewardShown++;
          return new Promise((resolve) => {
            setTimeout(() => {
              if (reward === 'reward') { fire('onRewardedVideoAdReward', { type: 'coin', amount: 1 }); resolve({ type: 'coin', amount: 1 }); }
              setTimeout(() => fire('onRewardedVideoAdDismissed'), 80);
            }, 200);
          });
        }
        return {};
      }
      throw new Error(`${plugin}.${method} は偽物に無い`);
    },
    nativeCallback: (plugin, method, a, cb) => {
      if (method === 'addListener') (listeners[a.eventName] ??= []).push(cb);
      return `cb${Math.random()}`;
    },
  };
  try {
    localStorage.setItem('bg-skin', 'std');
    localStorage.setItem('bg-dark', 'off');
  } catch { /* 覚えられなくても撮れる */ }
}

const { base, stop: stopServer } = await startServer(www);
let browser = null;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio'] }); break; } catch { /* 次を試す */ }
}
if (!browser) { stopServer(); fail('Chrome も Edge も起こせません'); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
async function open(args) {
  const ctx = await browser.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 2, locale: 'ja-JP', isMobile: true, hasTouch: true, reducedMotion: args?.motion ? 'no-preference' : 'reduce' }); // motion: true の場面だけ動きを出す（錠が外れる動きを見る 3-reward）
  await ctx.addInitScript(fakeShell, args);
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (msg) => { if (msg.type() === 'error') page.errors.push(msg.text()); });
  page.on('dialog', (d) => d.accept());
  return page;
}
async function home(args) {
  const page = await open(args);
  await page.goto(base);
  await page.waitForSelector('#game-list .tile');
  await sleep(1200);
  return page;
}
async function scene(name, fn) {
  if (opt.only && !name.includes(opt.only)) return;
  const checks = [];
  const check = (ok, what) => checks.push({ ok: !!ok, what });
  let page = null;
  try {
    page = await fn(check);
  } catch (e) {
    checks.push({ ok: false, what: `止まった: ${e.message.split('\n')[0]}` });
  }
  if (page) {
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    if (page.errors.length) checks.push({ ok: false, what: `コンソールのエラー: ${page.errors.slice(0, 3).join(' / ')}` });
    await page.context().close();
  }
  const ok = checks.every((c) => c.ok);
  results.push(ok);
  console.log(`${ok ? 'OK' : 'NG'} ${name}`);
  for (const c of checks) console.log(`   ${c.ok ? '✓' : '✗'} ${c.what}`);
}
const count = (page, sel) => page.locator(sel).count();
const lockedInCats = '.game-cat:not([data-cat="today"]):not([data-cat="opened"]):not([data-cat="recent"]):not([data-cat="fav"]) .tile.locked';

await scene('1-home', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  const today = await count(page, '.game-cat[data-cat="today"] .tile');
  const all = await count(page, '.game-cat:not([data-cat="today"]):not([data-cat="opened"]):not([data-cat="recent"]):not([data-cat="fav"]) .tile');
  const locked = await count(page, lockedInCats);
  check(today >= 19 && today <= 20, `今日の組は19〜20本（${today}）`);
  check(locked === all - today, `仲間の段で閉じた札は全部−今日の組（${locked} = ${all} − ${today}）`);
  check(await count(page, '.game-cat[data-cat="today"] .tile.locked') === 0, '今日の組の札は閉じていない');
  check(await count(page, '.unlock-bar button') === 2, '今日の遊びの下に広告と買うのボタン');
  check((await page.locator('.unlock-bar button').first().textContent()).includes('あと3回'), '広告のボタンに「あと3回」');
  await page.evaluate(() => document.querySelector('.game-cat[data-cat="board"]').scrollIntoView());
  await sleep(300);
  await page.screenshot({ path: path.join(out, '1-home-locked.png') });
  return page;
});

await scene('2-locked-sheet', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  await page.locator(lockedInCats).first().click();
  await page.waitForSelector('.game-sheet');
  const text = await page.locator('.game-sheet').textContent();
  check(text.includes('今日はお休み'), '「今日はお休み」と出る');
  check(!text.includes('部屋を作る'), '「部屋を作る」は出ない');
  check(text.includes('広告を見て5つ開ける') && text.includes('買って開ける'), '広告と買うのボタン');
  check(!text.includes('券で開ける'), '券を買っていなければ券のボタンは出ない');
  // お休みの遊びの曜日の丸（2026-12-07。main.js の lockedActions の .lock-week）: 7つ・今日が1つ・その遊びの曜日（これから＝open か、過ぎた＝was）が1つ
  const week = await page.evaluate(() => { const w = document.querySelector('.game-sheet .lock-week'); return w ? { n: w.children.length, today: w.querySelectorAll('.today').length, mine: w.querySelectorAll('.open, .was').length, label: w.getAttribute('aria-label') } : null; });
  check(week?.n === 7 && week.today === 1 && week.mine === 1, `曜日の丸が7つ・今日1つ・その遊びの曜日1つ（${JSON.stringify(week)}）`);
  return page;
});

await scene('3-reward', async (check) => {
  const page = await home({ owned: [], reward: 'reward', motion: true });
  await page.locator('.unlock-bar button').first().click();
  await page.waitForSelector('.opened-pop .tile');
  const n = await count(page, '.opened-pop .tile');
  check(n === 5, `見終わると5つ開いた小窓（${n}）`);
  check(await count(page, '.opened-pop .tile.locked') === 0, '開いた札は閉じていない');
  // 開いた遊びの錠が外れる（2026-12-07。main.js の openOpened）: はじめは閉じた姿（.lk）が残っていて、2.5秒後には全部外れている（.un）
  const lk0 = await count(page, '.opened-pop .tile.lk');
  await page.screenshot({ path: path.join(out, '3-reward-pop-locking.png') });
  await sleep(2500);
  check(lk0 >= 1 && await count(page, '.opened-pop .tile.lk') === 0 && await count(page, '.opened-pop .tile.un') === 5, `錠が1つずつ外れて、全部開く（はじめ閉じていた札 ${lk0}）`);
  await page.screenshot({ path: path.join(out, '3-reward-pop.png') });
  await page.locator('.opened-pop button:has-text("閉じる")').click();
  await sleep(300);
  check(await count(page, '.game-cat[data-cat="opened"] .tile') === 5, 'ホームの「開けた遊び」に5つ');
  check((await page.locator('.unlock-bar button').first().textContent()).includes('あと2回'), '広告のボタンが「あと2回」');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bg-open-ad')));
  check(saved?.n === 1 && saved.ids.length === 5, '端末に見た回数と開けた遊びを覚える');
  return page;
});

await scene('4-reward-closed', async (check) => {
  const page = await home({ owned: [], reward: 'close' });
  await page.locator('.unlock-bar button').first().click();
  await page.waitForFunction(() => window.__rewardShown > 0);
  await sleep(800);
  check(await count(page, '.opened-pop') === 0, '途中で閉じたら開かない');
  check((await page.locator('.unlock-bar button').first().textContent()).includes('あと3回'), '途中で閉じたら回数は減らない');
  check((await page.locator('body').textContent()).includes('最後まで見ると開きます'), '「最後まで見ると開きます」と出る');
  return page;
});

await scene('5-reward-limit', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  for (let i = 0; i < 3; i++) {
    await page.locator('.unlock-bar button').first().click();
    await page.waitForSelector('.opened-pop .tile');
    await page.locator('.opened-pop button:has-text("閉じる")').click();
    await sleep(300);
  }
  const b = page.locator('.unlock-bar button').first();
  check((await b.textContent()).includes('おしまい') && await b.isDisabled(), '3回見たら押せない');
  check(await count(page, '.game-cat[data-cat="opened"] .tile') === 15, '開けた遊びは15');
  return page;
});

await scene('6-shop', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  await page.locator('.unlock-bar button:has-text("遊びを開ける")').click();
  await page.waitForSelector('.unlock-pop button:has-text("¥160")');
  check(await count(page, '.unlock-item') === 3, '買い物は3つ（全部の遊び・セット・券）');
  return page;
});

await scene('7-shop-noads-owned', async (check) => {
  const page = await home({ owned: [ID.noads], reward: 'reward' });
  await page.locator('.unlock-bar button:has-text("遊びを開ける")').click();
  await page.waitForSelector('.unlock-pop button:has-text("¥160")');
  const text = await page.locator('.unlock-pop').textContent();
  check(await count(page, '.unlock-item') === 2 && !text.includes('セット'), '「広告を消す」を買ってあればセットは出ない');
  return page;
});

await scene('8-pick5', async (check) => {
  const page = await home({ owned: [ID.pick5], reward: 'reward' });
  const tile = page.locator(lockedInCats).first();
  const id = await tile.getAttribute('data-id');
  await tile.click();
  await page.locator('.game-sheet button:has-text("券で開ける（あと5本）")').click();
  // 確認はアプリの小窓（2026-12-07。main.js の askYesNo）。まず「やめる」で遊びの小窓が開け直されることを見てから、「開ける」
  await page.locator('.leave-pop:not(.closing) .invite-actions button:has-text("やめる")').click();
  await page.waitForSelector('.game-sheet button:has-text("券で開ける（あと5本）")');
  check((await page.evaluate(() => localStorage.getItem('bg-picks'))) === null, '確認で「やめる」なら券は減らず、遊びの小窓に戻る');
  await page.locator('.game-sheet button:has-text("券で開ける（あと5本）")').click();
  await page.locator('.leave-pop:not(.closing) .invite-actions button:has-text("開ける")').click();
  await page.waitForSelector('.game-sheet button:has-text("部屋を作る")');
  check(true, '券で開けると「部屋を作る」が出る');
  const picks = await page.evaluate(() => JSON.parse(localStorage.getItem('bg-picks')));
  check(picks?.length === 1 && picks[0] === id, '端末に選んだ遊びを覚える');
  check(await count(page, `.game-cat[data-cat="opened"] .tile[data-id="${id}"]`) === 1, 'ホームの「開けた遊び」に出る');
  await page.locator('.game-sheet button:has-text("閉じる")').click();
  await page.locator(lockedInCats).first().click();
  check(await count(page, '.game-sheet button:has-text("券で開ける（あと4本）")') === 1, '次の遊びでは「あと4本」');
  return page;
});

await scene('9-buy-all', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  await page.locator('.unlock-bar button:has-text("遊びを開ける")').click();
  await page.waitForSelector('.unlock-pop button:has-text("¥160")');
  await page.locator('.unlock-item').first().locator('button').click(); // 1つ目が「全部の遊び」
  await page.waitForSelector('.unlock-pop .invite-note:has-text("全部の遊びが開いています")');
  await page.locator('.unlock-pop button:has-text("閉じる")').click();
  await sleep(300);
  check(await count(page, '.tile.locked') === 0, '買ったら閉じた札が無くなる');
  check(await count(page, '.game-cat[data-cat="today"]') === 0, '買ったら今日の遊びの段を出さない');
  return page;
});

await scene('10-set-owned', async (check) => {
  const page = await home({ owned: [ID.set], reward: 'reward' });
  check(await count(page, '.tile.locked') === 0, 'セットを買ってあれば全部開いている');
  check((await page.locator('#btn-noads').textContent()).includes('購入済み'), 'セットを買ってあれば広告も消えている');
  return page;
});

// 部屋: ホスト（何も買っていない）が部屋を作り、ゲストが入る。ゲストの投票の札はホストの開けた遊びだけ、ホストの「ゲームを変える」の閉じた札は開け方の小窓
await scene('11-room', async (check) => {
  const host = await home({ owned: [], reward: 'reward' });
  const first = await host.locator('.game-cat[data-cat="today"] .tile').first().getAttribute('data-id');
  await host.locator(`.game-cat[data-cat="today"] .tile[data-id="${first}"]`).click();
  await host.click('.game-sheet button:has-text("部屋を作る")');
  await host.fill('#ask-name', 'ホスト');
  await host.press('#ask-name', 'Enter');
  await host.waitForSelector('#dock button:has-text("始める")', { timeout: 30000 });
  const code = new URL(host.url()).searchParams.get('room');
  check(!!code, `部屋を作れた（${code}）`);
  const openN = await host.evaluate(() => document.querySelectorAll('.game-cat[data-cat="today"] .tile').length);
  const guest = await open({ owned: [ID.all], reward: 'reward' }); // ゲストは全部の遊びを買ってあっても、ホストの開けた遊びだけ
  await guest.goto(`${base}?room=${code}`);
  await guest.fill('#ask-name', 'ゲスト');
  await guest.press('#ask-name', 'Enter');
  await guest.waitForSelector('#screen-play:not([hidden])', { timeout: 30000 });
  await guest.waitForSelector('details.vote-pick', { timeout: 15000 });
  await guest.evaluate(() => { const d = document.querySelector('details.vote-pick'); if (!d.open) d.querySelector('summary').click(); });
  await sleep(500);
  const votes = await count(guest, 'details.vote-pick .vote-tile');
  check(votes === openN - 1, `ゲストの投票の札はホストの開けた遊びから今のゲームを除いた数（${votes} = ${openN} − 1）`);
  await guest.screenshot({ path: path.join(out, '11-room-guest.png') });
  await guest.context().close();
  await host.click('button:has-text("ゲームを変える")');
  await host.waitForSelector('.game-picker .tile.locked');
  await host.locator('.game-picker .tile.locked').first().click();
  await host.waitForSelector('.game-sheet');
  const text = await host.locator('.game-sheet').textContent();
  check(text.includes('今日はお休み') && !text.includes('この遊びにする'), 'ホストが閉じた札を押すと開け方の小窓');
  await host.locator('.game-sheet button:has-text("広告を見て5つ開ける")').click();
  await host.waitForSelector('.opened-pop .tile');
  const pickName = (await host.locator('.opened-pop .tile .tile-nm').first().textContent()).trim();
  await host.locator('.opened-pop .tile').first().click();
  const switched = await host.waitForFunction((nm) => document.querySelector('#board')?.textContent.includes(nm), pickName, { timeout: 8000 }).then(() => true, () => false);
  check(switched, `広告で開けた札を押すと、その遊びに替わる（${pickName}）`);
  return host;
});

await browser.close();
stopServer();
console.log(results.every(Boolean) ? 'ALL OK' : 'NG あり');
process.exit(results.every(Boolean) ? 0 : 1);
