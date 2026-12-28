// 日替わりの遊びと開け方（2026-12-04。app/js/unlock.js と main.js の「日替わりの遊びを開ける」）を、アプリ版のふりで動かして撮り、数で確かめる（画面に出さないブラウザ）。
// 使い方: node tools/probes/unlock-shots.mjs [--no-build] [--only <場面の名前の一部>]
//   先に tools/build-native.mjs で native/www を作り直す（--no-build で飛ばす）。絵は Git に入れない tools/out/unlock-shots/ に書く。
// アプリ版のふりは tools/iap-shots.mjs と同じ（window.webkit の偽物と Capacitor の PluginHeaders）。課金の部品（NativePurchases）に加えて
// 広告の部品（AdMob）も名乗らせ、リワード広告は「見終わる（reward）」か「途中で閉じる（close）」を選べる。
// 部屋の場面は公開の中継サーバーにつなぐ（アプリ版の部屋の通り道）。ホストが部屋を作り、ゲストが部屋コードで入って、ゲストの投票の札がホストの開けた遊びだけかを見る。
// 帯広告は高さを知らせ、同じ場所に灰色の帯を重ねて置く（args の adH。殻の本物の帯と同じく、押せる物の上に重なれば押せない）。
// 13-shinsa-… の5つは、審査の人に渡すメモ（docs/審査に出す材料.md の「2. 審査メモ」）の手順をそのとおりになぞる（2026-12-24。審査に出す前にも流す: --only shinsa。振動と実績の場所は 12-app-extras が見るので、--only 12-app-extras も流す）。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { ROOT, fail, ruleEvals, startServer } from '../play-common.mjs';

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

// ページより先に置く偽物。args は { owned: [商品の番号], reward: 'reward' | 'close', adH: 帯広告の高さ }
function fakeShell({ owned, reward, adH = 61 }) {
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  const m = (name, rtype = 'promise') => ({ name, rtype });
  const listeners = {};
  window.__rewardShown = 0;
  const fire = (ev, data = {}) => (listeners[ev] ?? []).forEach((fn) => fn(data));
  const adMethods = ['requestConsentInfo', 'showConsentForm', 'trackingAuthorizationStatus', 'requestTrackingAuthorization', 'initialize', 'setApplicationMuted', 'showBanner', 'hideBanner', 'resumeBanner', 'removeBanner', 'prepareInterstitial', 'showInterstitial', 'prepareRewardVideoAd', 'showRewardVideoAd', 'removeListener'];
  window.Capacitor = {
    PluginHeaders: [
      { name: 'NativePurchases', methods: [m('getProduct'), m('getPurchases'), m('purchaseProduct'), m('restorePurchases'), m('addListener', 'callback'), m('removeListener')] },
      { name: 'AdMob', methods: [...adMethods.map((x) => m(x)), m('addListener', 'callback')] },
      // 振動と Game Center（2026-12-18。12-app-extras で、見やすさの小窓の振動の行・ランキングの頭の実績を見るため）
      { name: 'Haptics', methods: [m('impact'), m('notification')] },
      { name: 'AsobibaNative', methods: ['signIn', 'showAchievements', 'reportAchievements', 'reportScores', 'loadScores', 'shareScreen'].map((x) => m(x)) },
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
        if (/^(show|resume|hide|remove)Banner$/.test(method)) {
          const on = method === 'showBanner' || method === 'resumeBanner';
          let ad = document.getElementById('fake-ad');
          if (!ad) { ad = Object.assign(document.createElement('div'), { id: 'fake-ad', textContent: '帯広告' }); document.body.append(ad); }
          ad.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${adH}px;z-index:9999;display:${on ? 'grid' : 'none'};place-items:center;background:#bbb;color:#333`;
          if (method !== 'removeBanner') fire('bannerAdSizeChanged', { width: innerWidth, height: on ? adH : 0 });
          return {};
        }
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
      if (plugin === 'Haptics') { window.__haptic = (window.__haptic ?? 0) + 1; return {}; }
      if (plugin === 'AsobibaNative') {
        if (method === 'signIn') return { ok: true };
        if (method === 'showAchievements') { window.__achv = (window.__achv ?? 0) + 1; return { ok: true }; }
        if (method === 'loadScores') return { list: [] };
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
  const ctx = await browser.newContext({ viewport: args?.view ?? { width: 440, height: 956 }, deviceScaleFactor: 2, locale: 'ja-JP', isMobile: true, hasTouch: true, reducedMotion: args?.motion ? 'no-preference' : 'reduce' }); // motion: true の場面だけ動きを出す（錠が外れる動きを見る 3-reward）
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
// 2026-12-18（UI・UX の36回目）から: 仲間の段の閉じた札は「🔒 お休み ◯本」の札（.rest-tog）に畳まれている。押す前に、盤のゲームの段を開く
const openRest = async (page) => { await page.locator('.game-cat[data-cat="board"] .rest-tog').click(); await sleep(150); };
// 今日の遊びの見出しの丸（📺・🛒）は字を aria-label に持つ
const adBtn = (page) => page.locator('.unlock-bar button').first();
// 丸を押すと、広告の前に確かめの小窓が出る（2026-12-25）
const watchAd = async (page) => { await adBtn(page).click(); await page.locator('.leave-pop:not(.closing) .invite-actions button:has-text("見る")').click(); };
const adText = (page) => adBtn(page).getAttribute('aria-label');
const shopBtn = '.unlock-bar button[aria-label*="遊びを開ける"]';

await scene('1-home', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  const today = await count(page, '.game-cat[data-cat="today"] .tile');
  const all = await count(page, '.game-cat:not([data-cat="today"]):not([data-cat="opened"]):not([data-cat="recent"]):not([data-cat="fav"]) .tile');
  const locked = await count(page, lockedInCats);
  check(today === Math.floor(all / 7) || today === Math.ceil(all / 7), `今日の組は全部の7分の1（${today} / ${all}）`); // 遊びを足すと増える（2026-12-22 まで19〜20本と決め打ちだった）
  check(locked === all - today, `仲間の段で閉じた札は全部−今日の組（${locked} = ${all} − ${today}）`);
  check(await count(page, '.game-cat[data-cat="today"] .tile.locked') === 0, '今日の組の札は閉じていない');
  check(await count(page, '.cat-h.today-h .unlock-bar button') === 2, '今日の遊びの見出しの右に広告と買うの丸');
  check((await adText(page)).includes('あと3回') && await count(page, '.unlock-bar .ad-dots i:not(.off)') === 3, '広告の丸に「あと3回」と点3つ');
  // お休みの札を仲間ごとに畳む（2026-12-18。main.js の foldRest）
  const m = await page.evaluate((sel) => ({
    shown: [...document.querySelectorAll(sel)].filter((t) => t.offsetParent).length,
    togs: document.querySelectorAll('.rest-tog').length,
    cats: [...document.querySelectorAll('.game-cat.foldable')].filter((c) => c.querySelector('.tile.locked')).length,
    togText: document.querySelector('.game-cat[data-cat="board"] .rest-tog')?.textContent,
    boardLocked: document.querySelectorAll('.game-cat[data-cat="board"] .tile.locked').length,
    h: document.documentElement.scrollHeight,
    noads: !document.getElementById('btn-noads').hidden,
    headH: (() => { const c = document.querySelector('.game-cat[data-cat="today"]'); return Math.round(c.querySelector('.tile').getBoundingClientRect().top - c.querySelector('.cat-h').getBoundingClientRect().top); })(),
  }), lockedInCats);
  check(m.shown === 0 && m.togs === m.cats && m.togs > 0, `仲間の段の閉じた札は畳まれ、段ごとに「お休み」の札が1つ（見えている閉じた札 ${m.shown}・お休みの札 ${m.togs}/${m.cats}段）`);
  check(m.togText === `🔒お休み ${m.boardLocked}本 ▸`, `お休みの札に本数（${m.togText}）`);
  check(m.h < 3000, `ホームの長さ ${m.h}px（畳む前は 6,331px）`);
  check(!m.noads, '遊びが閉じている間は、ホームの一番下に「広告を消す」を出さない（店の中）');
  check(m.headH < 70, `今日の遊びの見出しから最初の札まで ${m.headH}px（前は 119px）`);
  await page.evaluate(() => document.querySelector('.game-cat[data-cat="board"]').scrollIntoView());
  await sleep(300);
  await page.screenshot({ path: path.join(out, '1-home-folded.png') });
  await openRest(page);
  const open = await page.evaluate(() => ({ shown: [...document.querySelectorAll('.game-cat[data-cat="board"] .tile.locked')].filter((t) => t.offsetParent).length, n: document.querySelectorAll('.game-cat[data-cat="board"] .tile.locked').length, tog: document.querySelector('.game-cat[data-cat="board"] .rest-tog').textContent, last: document.querySelector('.game-cat[data-cat="board"] .tiles').lastElementChild.classList.contains('rest-tog') }));
  check(open.shown === open.n && open.tog === '▴畳む' && open.last, `押すと閉じた札が出て、最後に「畳む」（${JSON.stringify(open)}）`);
  await page.screenshot({ path: path.join(out, '1-home-locked.png') });
  // 検索の間は畳んだ札も探せる（2026-12-28 から、さがした結果は #game-hits の1つの段に1回ずつ出る）
  await page.locator('.game-cat[data-cat="board"] .rest-tog').click();
  await page.click('#btn-find-open'); // 下へ送ると検索の欄は隠れ、🔍 で下りてくる（2026-12-22）
  await page.fill('#game-search', 'しょうぎ');
  await sleep(300);
  const s = await page.evaluate(() => ({ hit: [...document.querySelectorAll('#game-hits .tile[data-id="shogi"]')].filter((t) => t.offsetParent).length, togs: [...document.querySelectorAll('.rest-tog')].filter((t) => t.offsetParent).length }));
  check(s.hit === 1 && s.togs === 0, `検索すると畳んだ閉じた札も出て、お休みの札は隠れる（${JSON.stringify(s)}）`);
  return page;
});

await scene('2-locked-sheet', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  await openRest(page);
  await page.locator(lockedInCats).first().click();
  await page.waitForSelector('.game-sheet');
  const text = await page.locator('.game-sheet').textContent();
  check(text.includes('今日はお休み'), '「今日はお休み」と出る');
  check(!text.includes('部屋を作る'), '「部屋を作る」は出ない');
  check(text.includes('広告を見て5つ開ける') && text.includes('買って開ける'), '広告と買うのボタン');
  check(text.includes('開く5つはランダムです'), '広告のボタンの下に、開く5つがランダムだと出る');
  check(!text.includes('券で開ける'), '券を買っていなければ券のボタンは出ない');
  // お休みの遊びの曜日の丸（2026-12-07。main.js の lockedActions の .lock-week）: 7つ・今日が1つ・その遊びの曜日（これから＝open か、過ぎた＝was）が1つ
  const week = await page.evaluate(() => { const w = document.querySelector('.game-sheet .lock-week'); return w ? { n: w.children.length, today: w.querySelectorAll('.today').length, mine: w.querySelectorAll('.open, .was').length, label: w.getAttribute('aria-label') } : null; });
  check(week?.n === 7 && week.today === 1 && week.mine === 1, `曜日の丸が7つ・今日1つ・その遊びの曜日1つ（${JSON.stringify(week)}）`);
  return page;
});

await scene('3-reward', async (check) => {
  const page = await home({ owned: [], reward: 'reward', motion: true });
  await adBtn(page).click();
  const say = await page.locator('.leave-pop .leave-say').textContent();
  await page.screenshot({ path: path.join(out, '3-reward-ask.png') });
  await page.locator('.leave-pop:not(.closing) .invite-actions button:has-text("やめる")').click();
  await sleep(300);
  check(say.includes('ランダムで5つ開きます') && say.includes('今日あと3回') && await page.evaluate(() => window.__rewardShown) === 0 && await adBtn(page).isEnabled(), `丸を押すと、広告の前にランダムで5つ開くことを知らせ、「やめる」なら広告は出ない（${say}）`);
  await watchAd(page);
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
  check((await adText(page)).includes('あと2回') && await count(page, '.unlock-bar .ad-dots i.off') === 1, '広告の丸が「あと2回」・点が1つ消える');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bg-open-ad')));
  check(saved?.n === 1 && saved.ids.length === 5, '端末に見た回数と開けた遊びを覚える');
  return page;
});

await scene('4-reward-closed', async (check) => {
  const page = await home({ owned: [], reward: 'close' });
  await watchAd(page);
  await page.waitForFunction(() => window.__rewardShown > 0);
  await sleep(800);
  check(await count(page, '.opened-pop') === 0, '途中で閉じたら開かない');
  check((await adText(page)).includes('あと3回'), '途中で閉じたら回数は減らない');
  check((await page.locator('body').textContent()).includes('最後まで見ると開きます'), '「最後まで見ると開きます」と出る');
  return page;
});

await scene('5-reward-limit', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  for (let i = 0; i < 3; i++) {
    await watchAd(page);
    await page.waitForSelector('.opened-pop .tile');
    await page.locator('.opened-pop button:has-text("閉じる")').click();
    await sleep(300);
  }
  const b = adBtn(page);
  check((await b.getAttribute('aria-label')).includes('おしまい') && await b.isDisabled(), '3回見たら押せない');
  check(await count(page, '.game-cat[data-cat="opened"] .tile') === 15, '開けた遊びは15');
  return page;
});

await scene('6-shop', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  await page.locator(shopBtn).click();
  await page.waitForSelector('.unlock-pop button:has-text("¥160")');
  check(await count(page, '.unlock-item') === 4 && await count(page, '.unlock-item button:has-text("広告を消す")') === 1, '買い物は3つ（全部の遊び・セット・券）と「広告を消す」');
  await page.locator('.unlock-item button:has-text("広告を消す")').click();
  await page.waitForSelector('.noads-pop:not(.unlock-pop) .invite-title:has-text("広告を消す")');
  check(true, '店の「広告を消す」を押すと、広告を消す小窓');
  return page;
});

await scene('7-shop-noads-owned', async (check) => {
  const page = await home({ owned: [ID.noads], reward: 'reward' });
  await page.locator(shopBtn).click();
  await page.waitForSelector('.unlock-pop button:has-text("¥160")');
  const text = await page.locator('.unlock-pop').textContent();
  check(await count(page, '.unlock-item') === 2 && !text.includes('セット'), '「広告を消す」を買ってあればセットも「広告を消す」も出ない');
  return page;
});

await scene('8-pick5', async (check) => {
  const page = await home({ owned: [ID.pick5], reward: 'reward' });
  await openRest(page);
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
  // 券で開けた直後は、お知らせを出さず小窓の中で錠が外れる（2026-12-18。UI・UX の36回目の4）
  await sleep(400);
  const ul = await page.evaluate(() => ({ line: document.querySelector('.game-sheet .sheet-unlocked')?.textContent, toasts: [...document.querySelectorAll('.toast')].map((x) => x.textContent) }));
  check(ul.line === '🔓いつでも遊べる' && !ul.toasts.some((x) => x.includes('いつでも遊べる')), `小窓の中に「🔓 いつでも遊べる」・お知らせは出ない（${JSON.stringify(ul)}）`);
  await page.screenshot({ path: path.join(out, '8-pick5-unlocked.png') });
  const picks = await page.evaluate(() => JSON.parse(localStorage.getItem('bg-picks')));
  check(picks?.length === 1 && picks[0] === id, '端末に選んだ遊びを覚える');
  check(await count(page, `.game-cat[data-cat="opened"] .tile[data-id="${id}"]`) === 1, 'ホームの「開けた遊び」に出る');
  await page.locator('.game-sheet button:has-text("閉じる")').click();
  await page.locator(lockedInCats).first().click(); // 盤のゲームの段は開いたまま（restOpen）
  check(await count(page, '.game-sheet button:has-text("券で開ける（あと4本）")') === 1, '次の遊びでは「あと4本」');
  return page;
});

await scene('9-buy-all', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  await page.locator(shopBtn).click();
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

// ホームの一番下にあった「📳 振動」「🏅 実績」の移り先（2026-12-18。UI・UX の36回目の5）: 下の段には無く、振動は 👓 見やすさの1行・実績は 🏆 ランキングの頭
await scene('12-app-extras', async (check) => {
  const page = await home({ owned: [], reward: 'reward' });
  check(await count(page, '#btn-haptics, #btn-achv') === 0, 'ホームの一番下に振動・実績のボタンが無い');
  await page.click('#btn-view');
  await page.waitForSelector('.view-row .pv-haptics');
  const seg = page.locator('.view-row:has(.pv-haptics) .view-opt');
  check(await seg.count() === 2 && (await seg.first().getAttribute('aria-checked')) === 'true', '見やすさの小窓に「📳 振動」の行（最初はオン）');
  await page.locator('.view-row:has(.pv-haptics) .view-opt:has-text("オフ")').click();
  check((await page.evaluate(() => localStorage.getItem('bg-haptics'))) === '0', '「オフ」で端末に覚える');
  const n0 = await page.evaluate(() => window.__haptic ?? 0);
  await page.locator('.view-row:has(.pv-haptics) .view-opt:has-text("オン")').click();
  check((await page.evaluate(() => localStorage.getItem('bg-haptics'))) === '1' && (await page.evaluate(() => window.__haptic ?? 0)) > n0, '「オン」で端末に覚え、1回振動する');
  await page.locator('.view-row:has(.pv-haptics)').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(out, '12-view-haptics.png') });
  check(await count(page, '.view-box #owner-off') === 0, 'アプリ版の見やすさには持ち主の欄が無い');
  await page.keyboard.press('Escape');
  await sleep(400);
  await page.click('#btn-rank');
  await page.waitForSelector('.rank-box .rank-achv');
  await page.screenshot({ path: path.join(out, '12-rank-achv.png') });
  await page.click('.rank-box .rank-achv');
  await page.waitForFunction(() => window.__achv > 0, null, { timeout: 5000 }).catch(() => {});
  check((await page.evaluate(() => window.__achv ?? 0)) === 1, 'ランキングの頭の「🏅 実績」で Game Center の実績の画面を開く');
  return page;
});

// 帯広告に、押す物が重ならない・くっつかない（2026-12-25）。高さは iPhone の61px と iPad の90px、低い画面でも
const adTop = (page, sel) => page.evaluate((q) => { const e = [...document.querySelectorAll(q)].pop(); return Math.round(document.getElementById('fake-ad').getBoundingClientRect().top - e.getBoundingClientRect().bottom); }, sel);
for (const [name, view, adH] of [['iphone', { width: 440, height: 956 }, 61], ['ipad', { width: 834, height: 1194 }, 90], ['low', { width: 667, height: 375 }, 50]]) {
  await scene(`14-ad-${name}`, async (check) => {
    const page = await home({ owned: [ID.all], reward: 'reward', view, adH });
    await page.locator('.game-cat.foldable .tile[data-id="tictactoe"]').first().click();
    await sleep(500);
    const sheet = await adTop(page, '.game-sheet .pop-foot');
    check(sheet >= 0, `遊びの小窓の「閉じる」の段は帯の上（すき間 ${sheet}px）`);
    await page.screenshot({ path: path.join(out, `14-ad-${name}-sheet.png`) });
    await page.locator('.game-sheet button:has-text("閉じる")').click({ timeout: 5000 });
    await sleep(300);
    await page.click('#btn-skin');
    await sleep(500);
    const skin = await adTop(page, '.skin-pop .pop-foot');
    check(skin >= 0, `色の小窓の「閉じる」「購入を復元」の段は帯の上（すき間 ${skin}px）`);
    await page.locator('.skin-pop button:has-text("閉じる")').click({ timeout: 5000 });
    await sleep(300);
    await page.locator('.game-cat.foldable .tile[data-id="tictactoe"]').first().click();
    await page.click('.game-sheet button:has-text("部屋を作る")');
    await page.fill('#ask-name', 'こうこく');
    await page.press('#ask-name', 'Enter');
    await page.waitForSelector('#dock button:has-text("始める")', { timeout: 30000 });
    await sleep(2500);
    const dock = await adTop(page, '#dock button');
    check(dock >= 24, `待合室の「始める」と帯の間があく（${dock}px）`);
    await page.screenshot({ path: path.join(out, `14-ad-${name}-lobby.png`) });
    // 「抽選」の札を1度開いて高さを測り、札が下に出ると帯にちょうど隠れる高さへボタンを動かして開き直す
    const btn = page.locator('button:has-text("抽選")').first();
    const openDraw = async (y) => {
      await btn.evaluate((e, to) => { if (to !== null) { e.style.transition = 'none'; e.style.transform = `translateY(${to - e.getBoundingClientRect().bottom}px)`; } e.click(); }, y ?? null);
      await page.waitForSelector('.profile-pop');
      return page.evaluate(() => { const r = document.querySelector('.profile-pop').getBoundingClientRect(); return { h: r.height, gap: Math.round(document.getElementById('fake-ad').getBoundingClientRect().top - r.bottom) }; });
    };
    const { h } = await openDraw();
    await page.keyboard.press('Escape');
    await sleep(300);
    const draw = await openDraw(view.height - 20 - h);
    check(draw.gap >= 0, `抽選の札が帯に隠れない（すき間 ${draw.gap}px）`);
    return page;
  });
}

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
  await guest.click('.lg-vote', { timeout: 15000 }); // 2026-12-28 から投票は小窓
  await guest.waitForSelector('.picker-pop .tile');
  await sleep(500);
  const votes = await guest.evaluate(() => new Set([...document.querySelectorAll('.picker-pop .tile:not(.locked):not([disabled])')].map((t) => t.dataset.id)).size);
  check(votes === openN - 1, `ゲストが投票できる札はホストの開けた遊びから今のゲームを除いた数（${votes} = ${openN} − 1）`);
  const shut = await guest.evaluate(() => [...document.querySelectorAll('.picker-pop .tile.locked')].filter((t) => t.offsetParent).length);
  await guest.screenshot({ path: path.join(out, '11-room-guest.png') });
  const closed = await host.evaluate(() => [...document.querySelectorAll('#game-list .tile.locked')].map((t) => t.dataset.id).find((id) => id !== 'shogi')); // 開いていない遊びを1つ
  await guest.fill('.picker-pop .game-search', await host.evaluate((id) => document.querySelector(`#game-list .tile[data-id="${id}"] .tile-nm`).textContent, closed));
  await sleep(300);
  const found = await guest.evaluate((id) => document.querySelector(`.picker-pop .game-hits .tile[data-id="${id}"]`)?.classList.contains('locked') ?? null, closed);
  check(shut === 0 && found === true, `投票の一覧に、開けていない遊びは並ばず（${shut}）、さがすと 🔒 で出る（${closed}・${found}）`);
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

// 審査メモの手順のうち、上の場面が見ていない所。互いに関係しない5つなので、別々のページで同時に流す（壊す確認は軽い4つの a- と、2台つなぐ b- に分けて流す。計画は tools/break-plans/shinsa-app-a.json・-b.json）
const make = async (id) => { // 全部の遊びを買ってある形で、1人で部屋を作る
  const page = await home({ owned: [ID.all], reward: 'reward' });
  await page.locator(`.game-cat.foldable .tile[data-id="${id}"]`).first().click();
  await page.click('.game-sheet button:has-text("部屋を作る")');
  await page.fill('#ask-name', 'しんさ');
  await page.press('#ask-name', 'Enter');
  await page.waitForSelector('#dock button:has-text("始める")', { timeout: 30000 });
  return page;
};
const canStart = (page) => page.locator('#dock button:has-text("始める")').first().isEnabled();
await Promise.all([
  scene('13-shinsa-a-top', async (check) => {
    const page = await home({ owned: [], reward: 'reward' });
    const head = (await page.locator('.cat-h.today-h > span').first().textContent()).trim();
    check(/^📅 [月火水木金土日]曜日の遊び$/.test(head), `一番上の見出しは「📅 ○曜日の遊び」（${head}）`);
    await page.click('#btn-skin');
    check(await page.waitForSelector('.skin-pop button:has-text("購入を復元")', { timeout: 8000 }).then(() => true, () => false), '色の小窓に「購入を復元」');
    return page;
  }),
  scene('13-shinsa-a-home', async (check) => {
    const page = await home({ owned: [ID.all], reward: 'reward' });
    const foot = page.locator('.home-foot');
    const ask = foot.locator('button:has-text("お問い合わせ・通報・ライセンス")');
    const policy = foot.locator('a:has-text("プライバシーポリシー"), button:has-text("プライバシーポリシー")');
    await ask.scrollIntoViewIfNeeded().catch(() => {});
    check(await ask.isVisible() && await policy.isVisible(), 'ホームの一番下に「お問い合わせ・通報・ライセンス」と「プライバシーポリシー」');
    const sheet = async (id, text) => {
      await page.locator(`.game-cat.foldable .tile[data-id="${id}"]`).first().click();
      const ok = await page.locator(`.game-sheet button:has-text("${text}")`).isVisible();
      await page.locator('.game-sheet button:has-text("閉じる")').click();
      await sleep(300);
      return ok;
    };
    check(await sheet('tictactoe', 'この画面で2人で'), 'マルバツの小窓に「この画面で2人で」');
    check(await sheet('hockey', 'CPU と対戦'), 'エアホッケーの小窓に「CPU と対戦」');
    return page;
  }),
  scene('13-shinsa-a-soup', async (check) => {
    const page = await make('umigame');
    const alone = await canStart(page);
    for (const r of ruleEvals('umigame', ['setter=cpu'])) await page.evaluate(r.eval);
    await sleep(400);
    check(!alone && await canStart(page), 'ウミガメのスープは、1人では始められず、「出題者」を CPU にすると1人で始められる');
    return page;
  }),
  scene('13-shinsa-a-sumo', async (check) => {
    const page = await make('sumo');
    check(await canStart(page), '紙相撲は1人（相手は CPU）で始められる');
    return page;
  }),
  scene('13-shinsa-b-room', async (check) => {
    const host = await make('tictactoe');
    const code = (await host.locator('#room-code').textContent()).trim();
    check(/^[A-Z0-9]{5}$/.test(code) && await host.locator('#room-code').isVisible(), `部屋の一番上に部屋コード（${code}）`);
    const guest = await home({ owned: [ID.all], reward: 'reward' });
    check(await count(guest, '.cat-h.today-h') === 0 && await guest.locator('#btn-noads:has-text("広告を消す")').isVisible(), '全部の遊びを買うと 🛒 のある見出しは消え、「広告を消す」がホームの一番下に出る');
    await guest.click('#btn-join-open:has-text("🔑 コードで入る")');
    await guest.fill('#join-code', code);
    await guest.click('#join-form button:has-text("参加する")');
    await guest.fill('#ask-name', 'あいて');
    await guest.press('#ask-name', 'Enter');
    const tag = host.locator('#board li:has-text("あいて")').first();
    check(await tag.waitFor({ timeout: 30000 }).then(() => true, () => false), '「🔑 コードで入る」→ コード →「参加する」で同じ部屋に入れる');
    await tag.click();
    const acts = (await host.locator('.profile-pop .pf-acts button').allTextContents()).join('・');
    check(acts.includes('隠す') && acts.includes('通報'), `相手の名前を押すと札に「隠す」「通報」（${acts}）`);
    await host.screenshot({ path: path.join(out, '13-name-card.png') });
    await host.click('.profile-pop .pf-acts button:has-text("退出")');
    await host.click('button:has-text("締め出す")');
    check(await guest.waitForSelector(':text("部屋から締め出されました")', { timeout: 15000 }).then(() => true, () => false), '「退出」→「締め出す」で相手が部屋から締め出される');
    await guest.context().close();
    await host.waitForFunction(() => ![...document.querySelectorAll('#board li')].some((li) => li.textContent.includes('あいて')), null, { timeout: 15000 });
    await host.click('#dock button:has-text("始める")');
    await host.click('#controls button:has-text("参りました")', { timeout: 20000 });
    await host.click('.leave-pop:not(.closing) .invite-actions button:has-text("参りました")');
    const share = host.locator('.play-menu button:has-text("📷 画像で保存・共有")');
    await share.waitFor({ state: 'attached', timeout: 20000 });
    const shut = !(await share.isVisible());
    await host.click('.play-menu > summary:has-text("⚙ 部屋のメニュー")');
    check(shut && await share.isVisible(), '結果の画面の「📷 画像で保存・共有」は、「⚙ 部屋のメニュー」を開くと出る');
    return host;
  }),
]);

await browser.close();
stopServer();
console.log(results.every(Boolean) ? 'ALL OK' : 'NG あり');
process.exit(results.every(Boolean) ? 0 : 1);
