// App Store の画面写真（見出し＋実際の画面）を書き出す（画面に出さないブラウザ）。
// 使い方:
//   node tools/store-shots.mjs [--size <大きさ,大きさ>] [--only <名前,名前>] [--out <フォルダ>] [--no-build]
//     --size は下の SIZES の名前（iphone・ipad・iphone-m）。書かなければ iphone と ipad の2組。
//     --only は下の SHOTS の name だけを撮る（例: --only invite,mahjong）。
//     先に tools/build-native.mjs で native/www を作り直す（--no-build で飛ばす）。
// 書き出すもの: <out>/<番号>-<名前>.png（iPhone）・<out>/ipad/…・<out>/iphone-m/… と、それぞれの raw/<名前>.png（見出しを付ける前の画面だけの絵）。既定の <out> は Git に入れない tools/out/store-shots。
//   大きさは App Store Connect の「Screenshot specifications」（2026-12-24 に読んだ）: iPhone は 1320 x 2868（6.9 インチ。小さい iPhone 用は Apple が縮めて使う見込み）、
//   iPad は 2064 x 2752（13 インチ。iPad でも動くアプリでは必須）。iphone-m（1206 x 2622）は、登録の画面で足りないと言われたときの備え。
//   番号は App Store に並べる順（1枚目がいちばん目に入る）。
// 見せ方は tools/store-shots.html（2026-12-04 本人の選択「A アプリの地にそろえる」）。見出しの字体は Git に入れない tools/fonts-src/ の元の字体を読む（無ければ止まる）。
//
// アプリ版のふり: app-sweep.mjs と同じく window.webkit.messageHandlers.bridge の偽物を置く（vendor/capacitor.js がそれを見て iOS と見なす）。
//   殻の部品（広告・課金など）は名乗らせないので、広告の帯は出ない。
// 中継サーバー（公開の MQTT）につながって部屋を作る。部屋にいるのは自分1人と CPU だけ。CPU の手や配る札は毎回違うので、撮るたびに絵が少し変わる。
// 撮る画面（SHOTS）は 2026-12-04 に本人が選んだ（Claude の下書きのビンゴ・エアホッケーを、6つの候補から大富豪・弾幕回避に替えた）。見出しは Claude の下書き。

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT, fail, startServer } from './play-common.mjs';

// 画面の大きさ（CSS の px）と倍率・書き出し先。見出しと画面の置き方は store-shots.html の .p[data-size]
const SIZES = {
  iphone: { width: 440, height: 956, scale: 3, dir: '' },
  ipad: { width: 1032, height: 1376, scale: 2, dir: 'ipad' },
  'iphone-m': { width: 402, height: 874, scale: 3, dir: 'iphone-m' },
};
const opt = { out: path.join(ROOT, 'tools', 'out', 'store-shots'), build: true, only: null, sizes: ['iphone', 'ipad'] };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const need = () => argv[++i] ?? fail(`${a} の後ろに値が要ります`);
  if (a === '--out') opt.out = path.resolve(need());
  else if (a === '--only') opt.only = need().split(',');
  else if (a === '--size') opt.sizes = need().split(',');
  else if (a === '--no-build') opt.build = false;
  else fail(`知らないオプションです: ${a}`);
}
const badSize = opt.sizes.filter((n) => !SIZES[n]);
if (badSize.length) fail(`--size に知らない名前があります: ${badSize.join(', ')}（あるのは ${Object.keys(SIZES).join(', ')}）`);
const FONT = path.join(ROOT, 'tools', 'fonts-src', 'ZenMaruGothic-Bold.ttf');
if (!fs.existsSync(FONT)) fail(`見出しの字体がありません: ${FONT}（tools/make-fonts.mjs の元の字体と同じ場所）`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- 部屋までの操作 ----------
async function openGame(page, id) {
  await page.waitForFunction(() => !document.querySelector('#game-list .tile.locked')); // 「全部の遊び」を買ってあるかを聞き終わるまで（rawShot の偽物）
  await page.click(`.game-cat:not([data-cat="fav"]):not([data-cat="today"]) .tile[data-id="${id}"]`);
}
async function makeRoom(page, id) {
  await openGame(page, id);
  await page.click('button:has-text("部屋を作る")');
  await page.waitForSelector('#ask-name');
  await page.fill('#ask-name', 'あなた');
  await page.press('#ask-name', 'Enter');
  await page.waitForSelector('#dock button:has-text("始める")', { timeout: 20000 });
}
async function startRoom(page, id) {
  await makeRoom(page, id);
  await page.click('#dock button:has-text("始める")');
  await sleep(3000); // 始めた直後は席の紹介の演出が2秒ほど出る
}

// ---------- 撮る画面と見出し（並べる順） ----------
const SHOTS = [
  { name: 'invite', h: '部屋コードを送るだけ\n友だちとすぐ対戦', act: async (page) => {
    await makeRoom(page, 'daifugo');
    await page.waitForSelector('text=友だちを待っています', { timeout: 20000 }); // 後ろに「接続中…」が写らないように
    await page.click('.dock-inv'); // ひとりの間は下の段（2026-12-22）
    await page.waitForSelector('.invite-pop svg, .invite-pop canvas, .invite-pop img', { timeout: 10000 });
    await sleep(800);
  } },
  { name: 'home', h: '盤・カード・早押し…\n130種類以上のゲーム', act: async (page) => {
    // ホームの上の欄（マーク・部屋コード）を越えて、「ゲームを選ぶ」から下の一覧を見せる
    await page.waitForFunction(() => !document.querySelector('#game-list .tile.locked')); // 「全部の遊び」を買ってある形になるまで（今日の遊びの段と 🔒 を写さない）
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('h1, h2, h3')].find((x) => x.textContent.trim().startsWith('ゲームを選ぶ'));
      if (!el) throw new Error('ホームに「ゲームを選ぶ」の見出しが無い');
      if (innerWidth >= 900) window.scrollTo(0, 0); // iPad は左に上の欄・右に一覧の2列なので、いちばん上から
      else window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 16);
    });
    await sleep(600);
  } },
  { name: 'mahjong', h: '人が足りなくても\nCPUが入って遊べる', act: async (page) => {
    await startRoom(page, 'mahjong');
    // 河に牌が並んだ形にする: 自分の番のたびに、引いた牌（無ければ右端）を2回押して切る。
    // 鳴ける牌が出ると「鳴きますか？」で止まるので「見送る」を押す（自分の番の形で撮るため）
    const pass = page.locator('button:has-text("見送る")');
    const myTurn = async () => {
      const tile = page.locator('.mj-hand-tile.playable').last();
      for (let w = 0; w < 4; w++) {
        try { await tile.or(pass).first().waitFor({ timeout: 15000 }); } catch { return null; }
        if (await pass.count()) { await pass.first().click(); await sleep(600); continue; }
        return tile;
      }
      return null;
    };
    for (let n = 0; n < 6; n++) {
      const tile = await myTurn();
      if (!tile) break;
      await tile.click(); await sleep(150); await tile.click();
      await sleep(400);
    }
    await myTurn();
    await sleep(800);
  } },
  { name: 'shogi', h: '将棋・リバーシ・五目並べ\n盤のゲームもたっぷり', act: async (page) => { await startRoom(page, 'shogi'); } },
  { name: 'daifugo', h: '大富豪・七並べ・スピード\nカードゲームも', act: async (page) => { await startRoom(page, 'daifugo'); await sleep(2000); } },
  { name: 'oxquiz', h: '早押しクイズで\n友だちと勝負', act: async (page) => { await startRoom(page, 'oxquiz'); await sleep(5000); } },
  { name: 'danmaku', h: '弾幕をよけて\n最後まで生き残れ', act: async (page) => {
    // 弾は時間とともに増える。動かない自機は早いと3秒、遅いと10秒ほどでやられる（4秒では弾がまだ少なかった）。
    // 0.4秒おきに撮り続け、自分が脱落するか決着する前の最後の1枚を使う。「始める」から12秒（始めの席の紹介の約3秒を除くと、ゲームの中の9秒ほど）より前に止まった回は、部屋を作り直して撮り直す（4回まで。いちばん長くもった回の絵を使う）。
    // 「おしまい！」は盤の canvas に描く字で text= では拾えないので、自分の札の「◯秒で脱落」と結果の「の勝ち」「引き分け」で見る。
    const home = page.url();
    const over = () => page.evaluate(() => (document.body.innerText.match(/あなた\s*[\d.]+秒で脱落|.{0,20}の勝ち|.{0,20}引き分け.{0,20}/) || [null])[0]);
    let best = null;
    for (let tries = 0; tries < 4; tries++) {
      if (tries) {
        await page.evaluate(() => sessionStorage.clear()); // さっきの部屋に戻らないように
        await page.goto(home);
        await page.waitForSelector('#game-list .tile');
        await sleep(1500);
      }
      await makeRoom(page, 'danmaku');
      for (let n = 0; n < 2; n++) await page.click('[data-keep="cpu-plus"]'); // CPU を足してにぎやかにする
      await page.click('#dock button:has-text("始める")');
      const t0 = Date.now();
      let last = null, at = 0;
      for (let t = 0; t < 60; t++) {
        const why = await over();
        if (why) { console.log(`弾幕回避: ${tries + 1}回目は ${(at / 1000).toFixed(1)}秒で止めた（${why.replace(/\s+/g, ' ')}）`); break; }
        last = await page.screenshot();
        at = Date.now() - t0;
        await sleep(400);
      }
      if (last && (!best || at > best.at)) best = { last, at };
      if (best && best.at >= 12000) break;
    }
    if (!best) throw new Error('撮る前に決着した');
    return best.last;
  } },
];
const unknown = (opt.only ?? []).filter((n) => !SHOTS.some((s) => s.name === n));
if (unknown.length) fail(`--only に知らない名前があります: ${unknown.join(', ')}（あるのは ${SHOTS.map((s) => s.name).join(', ')}）`);

// ---------- 準備 ----------
if (opt.build) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build-native.mjs')], { stdio: 'inherit' });
  if (r.status !== 0) fail('native/www を作れませんでした');
}
const www = path.join(ROOT, 'native', 'www');
if (!fs.existsSync(path.join(www, 'vendor', 'capacitor.js'))) fail('native/www に vendor/capacitor.js がありません（--no-build を外す）');

const require = createRequire(import.meta.url);
const modDirs = [process.env.HEADLESS_SHOT_MODULES, path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'screen-check', 'node_modules')].filter(Boolean);
let pw = null;
for (const d of modDirs) { try { pw = require(path.join(d, 'playwright-core')); break; } catch { /* 次を試す */ } }
if (!pw) fail(`playwright-core が見つかりません（探した場所: ${modDirs.join(' / ')}）`);

const { base, stop: stopServer } = await startServer(www);
let browser = null;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio', '--allow-file-access-from-files'] }); break; } catch { /* 次を試す */ }
}
if (!browser) { stopServer(); fail('Chrome も Edge も起こせません'); }

const viewOf = (z) => ({ viewport: { width: z.width, height: z.height }, deviceScaleFactor: z.scale });

async function rawShot(s, z) {
  const ctx = await browser.newContext({ ...viewOf(z), locale: 'ja-JP', isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
    // 日替わりの遊び（2026-12-04。app/js/unlock.js）: 撮る遊びがその日の組でなくても部屋を作れるよう、「全部の遊び」を買ってある形にする（課金の部品だけ偽物。Claude の判断）
    window.Capacitor = {
      PluginHeaders: [{ name: 'NativePurchases', methods: ['getProduct', 'getPurchases', 'purchaseProduct', 'restorePurchases', 'removeListener'].map((name) => ({ name, rtype: 'promise' })).concat([{ name: 'addListener', rtype: 'callback' }]) }],
      nativePromise: async (plugin, method) => (method === 'getPurchases' ? { purchases: [{ productIdentifier: 'io.github.qorigame256.asobiba.allgames' }] } : {}),
      nativeCallback: () => 'cb1',
    };
    try { localStorage.setItem('bg-skin', 'std'); localStorage.setItem('bg-dark', 'off'); } catch { /* 覚えられなくても撮れる */ }
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  try {
    await page.goto(base);
    if (!(await page.evaluate(() => !!window.Capacitor?.isNativePlatform?.()))) throw new Error('アプリ版のふりになっていません');
    await page.waitForSelector('#game-list .tile');
    await sleep(1500);
    const shot = await s.act(page); // act が絵（Buffer）を返したら、それを使う（弾幕回避）
    const file = path.join(opt.out, z.dir, 'raw', `${s.name}.png`);
    if (Buffer.isBuffer(shot)) fs.writeFileSync(file, shot);
    else await page.screenshot({ path: file });
    return { file, errors };
  } finally { await ctx.close(); }
}

async function compose(s, rawFile, n, size) {
  const z = SIZES[size];
  const ctx = await browser.newContext(viewOf(z));
  const page = await ctx.newPage();
  try {
    const url = pathToFileURL(path.join(ROOT, 'tools', 'store-shots.html')).href
      + `?img=${encodeURIComponent(pathToFileURL(rawFile).href)}&h=${encodeURIComponent(s.h)}&size=${size}`;
    await page.goto(url);
    const fit = await page.evaluate(() => window.ready);
    const file = path.join(opt.out, z.dir, `${n}-${s.name}.png`);
    await page.screenshot({ path: file });
    return { file, fit };
  } finally { await ctx.close(); }
}

let ok = true;
const list = SHOTS.map((s, i) => ({ s, n: i + 1 })).filter(({ s }) => !opt.only || opt.only.includes(s.name));
for (const size of opt.sizes) {
  fs.mkdirSync(path.join(opt.out, SIZES[size].dir, 'raw'), { recursive: true });
  for (const { s, n } of list) {
    try {
      const { file: raw, errors } = await rawShot(s, SIZES[size]);
      const { file, fit } = await compose(s, raw, n, size);
      console.log(`${errors.length ? 'NG' : 'OK'} ${file}（見出し ${fit.font}px・幅 ${fit.width}px）${errors.length ? ' … ' + errors.slice(0, 3).join(' / ') : ''}`);
      if (errors.length) ok = false;
    } catch (e) {
      ok = false;
      console.log(`NG ${size} ${s.name} … ${e.message.split('\n')[0]}`);
    }
  }
}
await browser.close();
stopServer();
process.exit(ok ? 0 : 1);
