// App Store Connect のアプリ内課金（10個）に添える「審査用のスクリーンショット」を撮る（画面に出さないブラウザ）。
// 使い方:
//   node tools/iap-shots.mjs [--out <フォルダ>] [--no-build]
//     買うボタンに出す値段は下の PRICES（Apple が返す書き方）。値段の決定は .claude/rules/appstore.md の「値段」。値段を変えたら PRICES を直して撮り直す。
//     先に tools/build-native.mjs で native/www を作り直す（--no-build で飛ばす）。
// 書き出すもの: <out>/<商品の番号の後ろ>.png（removeads・skin.kin・allgames など10枚。既定の <out> は Git に入れない tools/out/iap-shots）。大きさは 1320 x 2868（6.9 インチの iPhone の縦。
//   App Store Connect の「Screenshot specifications」が受け付ける大きさ。審査用の絵は「アプリが対応する画面写真の大きさのどれか」でよい）。
//   透明の部分は持たない（同じ決まりで透明は不可）。
//
// アプリ版のふり: app-sweep.mjs と同じく window.webkit.messageHandlers.bridge の偽物を置き、さらに Capacitor の PluginHeaders に
// 課金の部品（NativePurchases）を名乗らせて、nativePromise / nativeCallback の偽物が値段（getProduct）と買った物（getPurchases）を返す。
// 本物の capacitor.js がこの偽物を通して呼ぶので、ads.js から先は本物のアプリと同じ道を通る。広告の部品（AdMob）は名乗らせない（帯は出ない）。
// 色の絵は、その色を買ってある形（getPurchases がその1色を返す）でその色にし、「🎨 色」の小窓の「買う色」を見せる（ほかの色には値段が出る）。
// 遊びを開ける3つ（2026-12-04。unlock.js）は、何も買っていない形でホームの「今日の遊び」の「🛒 遊びを開ける」の小窓を見せる（3つとも同じ小窓に並ぶので同じ絵）。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { ROOT, fail, startServer } from './play-common.mjs';

const opt = { out: path.join(ROOT, 'tools', 'out', 'iap-shots'), build: true };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const need = () => argv[++i] ?? fail(`${a} の後ろに値が要ります`);
  if (a === '--out') opt.out = need();
  else if (a === '--no-build') opt.build = false;
  else fail(`知らないオプションです: ${a}`);
}

if (opt.build) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build-native.mjs')], { stdio: 'inherit' });
  if (r.status !== 0) fail('native/www を作れませんでした');
}
const www = path.join(ROOT, 'native', 'www');

const require = createRequire(import.meta.url);
const modDirs = [process.env.HEADLESS_SHOT_MODULES, path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'screen-check', 'node_modules')].filter(Boolean);
let pw = null;
for (const d of modDirs) { try { pw = require(path.join(d, 'playwright-core')); break; } catch { /* 次を試す */ } }
if (!pw) fail(`playwright-core が見つかりません（探した場所: ${modDirs.join(' / ')}）`);

const PREFIX = 'io.github.qorigame256.asobiba.';
const SKINS = ['kin', 'yuyake', 'hoshi', 'matcha', 'umi', 'mokume'];
const UNLOCKS = ['allgames', 'pick5', 'allgamesnoads']; // ads.js の ALL_GAMES_ID・PICK5_ID・SET_ID の後ろ
// 商品の番号の後ろ → 値段の字（2026-12-08 本人の決定。.claude/rules/appstore.md の「値段」と合わせる）
const PRICES = { removeads: '¥980', allgames: '¥980', allgamesnoads: '¥1,760', pick5: '¥120', ...Object.fromEntries(SKINS.map((id) => [`skin.${id}`, '¥120'])) };
const prices = Object.fromEntries(Object.entries(PRICES).map(([k, v]) => [PREFIX + k, v]));

// ページより先に置く偽物。args は { prices: {商品の番号: 値段の字}, owned: [商品の番号], skin }
function fakeShell({ prices, owned, skin }) {
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  const m = (name, rtype = 'promise') => ({ name, rtype });
  window.Capacitor = {
    PluginHeaders: [{ name: 'NativePurchases', methods: [m('getProduct'), m('getPurchases'), m('purchaseProduct'), m('restorePurchases'), m('addListener', 'callback'), m('removeListener')] }],
    nativePromise: async (plugin, method, a) => {
      if (method === 'getProduct') {
        if (!prices[a.productIdentifier]) throw new Error(`${a.productIdentifier} の値段が PRICES に無い`);
        return { product: { identifier: a.productIdentifier, priceString: prices[a.productIdentifier] } };
      }
      if (method === 'getPurchases') return { purchases: owned.map((id) => ({ productIdentifier: id })) };
      if (method === 'removeListener') return {};
      throw new Error(`${plugin}.${method} は偽物に無い`);
    },
    nativeCallback: () => 'cb1',
  };
  try {
    localStorage.setItem('bg-skin', skin || 'std');
    localStorage.setItem('bg-dark', 'off');
  } catch { /* 覚えられなくても撮れる */ }
}

fs.mkdirSync(opt.out, { recursive: true });
const { base, stop: stopServer } = await startServer(www);
let browser = null;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio'] }); break; } catch { /* 次を試す */ }
}
if (!browser) { stopServer(); fail('Chrome も Edge も起こせません'); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(name, args, act) {
  // 660 x 1434 の画面を2倍で撮って 1320 x 2868 にする。6.9 インチの iPhone と同じ 440 x 956 の3倍では「🎨 色」の小窓が画面に収まらず、
  // 上の題と一文が切れた（2026-12-03 に両方撮って比べた）。審査の人に要るのは商品が分かることなので、小窓が丸ごと写る形にした
  const ctx = await browser.newContext({ viewport: { width: 660, height: 1434 }, deviceScaleFactor: 2, locale: 'ja-JP', isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await ctx.addInitScript(fakeShell, args);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto(base);
  await page.waitForSelector('#game-list .tile');
  await sleep(1500);
  await act(page);
  await sleep(600);
  const file = path.join(opt.out, `${name}.png`);
  await page.screenshot({ path: file, omitBackground: false });
  await ctx.close();
  console.log(`${errors.length ? 'NG' : 'OK'} ${file}${errors.length ? ' … ' + errors.slice(0, 3).join(' / ') : ''}`);
  return errors.length === 0;
}

let ok = true;
ok = await shot('removeads', { prices, owned: [], skin: 'std' }, async (page) => {
  // 2026-12-18（UI・UX の36回目の5）から、遊びが閉じている間の「広告を消す」は 🛒 遊びを開ける店の品（ホームの一番下には出ない）
  await page.click('.unlock-bar button[aria-label*="遊びを開ける"]');
  await page.click('.unlock-item button:has-text("広告を消す")');
  await page.waitForSelector(`.noads-buy:has-text("${PRICES.removeads}")`);
}) && ok;
for (const id of SKINS) {
  ok = await shot(`skin.${id}`, { prices, owned: [PREFIX + 'skin.' + id], skin: id }, async (page) => {
    await page.click('#btn-skin');
    // 買ってある1色のほかの5色に値段が出るまで待つ
    await page.waitForFunction((p) => [...document.querySelectorAll('.skin-box .skin-need')].filter((s) => s.textContent.includes(`🛒 ${p}`)).length === 5, PRICES[`skin.${id}`]);
  }) && ok;
}
for (const id of UNLOCKS) {
  ok = await shot(id, { prices, owned: [], skin: 'std' }, async (page) => {
    await page.click('.unlock-bar button[aria-label*="遊びを開ける"]');
    // 3つの商品の札が、それぞれ自分の値段を出すまで待つ（4つ目は「広告を消す」の小窓へ進む札。2026-12-18）
    await page.waitForFunction((want) => {
      const items = [...document.querySelectorAll('.unlock-pop .unlock-item')];
      return items.length === 4 && want.every(([name, p]) => items.some((it) => it.textContent.includes(name) && it.querySelector('button')?.textContent.includes(p)));
    }, [['全部の遊び＋広告を消す', PRICES.allgamesnoads], ['券', PRICES.pick5], ['全部の遊び', PRICES.allgames]]);
  }) && ok;
}
await browser.close();
stopServer();
process.exit(ok ? 0 : 1);
