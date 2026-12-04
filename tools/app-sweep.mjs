// App Store 版（native/www）として、ゲームを1本ずつ「部屋を作る → 始める」まで開き、エラーが出ないかを見る（画面に出さないブラウザ）。
// 使い方:
//   node tools/app-sweep.mjs [ゲームの id ...] [--out <フォルダ>] [--jobs <同時の数>] [--no-build]
//     id を書かなければ全部のゲーム。--jobs の既定は 4。先に tools/build-native.mjs で native/www を作り直す（--no-build で飛ばす）。
//   全部で数分かかるので、Claude の決まりどおり mem-limit.js を通して流す。
// 書き出すもの: <out>/<id>.png（始めて約3秒後の画面）と <out>/result.json（ゲームごとのエラー）。最後に、エラーが出たゲームだけを並べる。
// 終了コード: 0＝全部エラーなし / 1＝エラーが出たゲームがある / 3＝ブラウザか部品が無い。
//
// アプリ版のふり: Capacitor の道具（vendor/capacitor.js）は window.webkit.messageHandlers.bridge があると iOS と見なすので、
// ページより先にその偽物だけを置く。殻の部品（広告・課金・振動・Game Center）は無いので、呼ぶと「not implemented」で断られる。
// その断りはここでは数えない（部品が無くてもアプリが止まらないことは見る。部品そのものは Mac で確かめる）。
// 合言葉なしで「部屋を作る」が出ること（main.js の canHost）が、アプリ版として動いているしるし。
// エアホッケー・紙相撲（live）と、人が足りず「始める」が押せないゲームは、待合室までを見る（result.json の step が「待合室まで」）。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { ROOT, GAMES, fail, startServer } from './play-common.mjs';

const opt = { ids: [], out: null, jobs: 4, build: true };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  const need = () => argv[++i] ?? fail(`${a} の後ろに値が要ります`);
  if (a === '--out') opt.out = need();
  else if (a === '--jobs') opt.jobs = Number(need());
  else if (a === '--no-build') opt.build = false;
  else if (a.startsWith('--')) fail(`知らないオプションです: ${a}`);
  else opt.ids.push(a);
}
// アプリ版に入れないゲーム（games/index.js の NOT_IN_APP。人狼）は見ない（アプリでは一覧に無い）
const { NOT_IN_APP } = await import(pathToFileURL(path.join(ROOT, 'app', 'js', 'games', 'index.js')).href);
const all = Object.keys(GAMES).filter((id) => GAMES[id].ready !== false && !NOT_IN_APP.includes(id));
for (const id of opt.ids) if (!GAMES[id]) fail(`知らないゲームの id です: ${id}`);
for (const id of opt.ids) if (NOT_IN_APP.includes(id)) fail(`${id} はアプリ版に入れないゲームです（games/index.js の NOT_IN_APP）`);
const ids = opt.ids.length ? opt.ids : all;
if (!(opt.jobs >= 1)) fail('--jobs は 1 以上');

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
if (!pw) { console.error(`playwright-core が見つかりません（探した場所: ${modDirs.join(' / ')}）`); process.exit(3); }

const out = path.resolve(opt.out ?? fs.mkdtempSync(path.join(os.tmpdir(), 'app-sweep-')));
fs.mkdirSync(out, { recursive: true });
const { base, stop: stopServer } = await startServer(www);

let browser = null;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio', '--disable-gpu-compositing'] }); break; } catch { /* 次を試す */ }
}
if (!browser) { stopServer(); console.error('Chrome も Edge も起こせません'); process.exit(3); }

// 日替わりの遊び（2026-12-04。app/js/unlock.js）で今日の組でない遊びは閉じて「部屋を作る」が出ないので、課金の部品（NativePurchases）だけ偽物を置き、
// 「全部の遊び」を買ってある形にする（閉じ方そのものは tools/probes/unlock-shots.mjs が見る）
const FAKE_IOS = `window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
window.Capacitor = {
  PluginHeaders: [{ name: 'NativePurchases', methods: ['getProduct', 'getPurchases', 'purchaseProduct', 'restorePurchases', 'removeListener'].map((name) => ({ name, rtype: 'promise' })).concat([{ name: 'addListener', rtype: 'callback' }]) }],
  nativePromise: async (plugin, method) => (method === 'getPurchases' ? { purchases: [{ productIdentifier: 'io.github.qorigame256.asobiba.allgames' }] } : {}),
  nativeCallback: () => 'cb1',
};`;
const IGNORE = /not implemented on ios|UNIMPLEMENTED/i; // 殻の部品が無いことによる断り（上の説明）
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function check(id) {
  const game = GAMES[id];
  const res = { id, name: game.name, ok: false, step: '', isApp: null, errors: [], ignored: 0 };
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP' });
  await ctx.addInitScript(FAKE_IOS);
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const note = (text) => { if (IGNORE.test(text)) res.ignored++; else if (res.errors.length < 20) res.errors.push(text.slice(0, 400)); };
  page.on('console', (m) => { if (m.type() === 'error') note(`console: ${m.text()}`); });
  page.on('pageerror', (e) => note(`例外: ${e.message}`));
  try {
    res.step = '開く';
    await page.goto(base);
    await page.waitForSelector('#game-list .tile');
    res.isApp = await page.evaluate(() => !!window.Capacitor?.isNativePlatform?.());
    // アプリ版に入れないゲーム（人狼）がホームの一覧に出ていないか（2026-12-04 の Codex の点検で足した。上で巡回から外すので、ここで見ないと戻っても気づかない）
    const leaked = await page.evaluate((no) => no.filter((x) => document.querySelector(`#game-list .tile[data-id="${x}"]`)), NOT_IN_APP);
    if (leaked.length) res.errors.push(`アプリ版に入れないゲームが一覧にある: ${leaked.join('・')}`);
    res.step = '全部の遊びが開くのを待つ';
    await page.waitForFunction(() => !document.querySelector('#game-list .tile.locked')); // 買ってあるかを iPhone（ここでは偽物）に聞き終わるまで
    res.step = 'ゲームを選ぶ';
    await page.click(`.game-cat:not([data-cat="fav"]):not([data-cat="today"]) .tile[data-id="${id}"]`);
    res.step = '部屋を作る';
    await page.click('button:has-text("部屋を作る")');
    await page.fill('#ask-name', 'かくにん');
    await page.press('#ask-name', 'Enter');
    await page.waitForSelector('#dock button:has-text("始める")');
    // 人が足りないと「始める」が押せないゲーム（ウミガメのスープの人の出題者 など）も、待合室までを見る
    const alone = game.live || await page.locator('#dock button:has-text("始める")').first().isDisabled();
    if (!alone) {
      res.step = '始める';
      await page.click('#dock button:has-text("始める")');
      await sleep(3000);
      // 押したあとも待合室のままなら止まったと見る（前はエラーが出なければ待合室の写真のまま「始めた」になった。2026-12-01 の Codex の点検）
      if (await page.locator('#board.lobby').count()) res.errors.push('「始める」を押しても待合室のまま');
      // 盤が空のまま（「対局のデータを読み直しています…」で止まった など）も止まったと見る（2026-12-01 の Codex の点検）
      else if (!(await page.locator('#board > *').count())) res.errors.push('「始める」を押したあと盤が空のまま');
    } else await sleep(800);
    res.step = '撮る';
    await page.screenshot({ path: path.join(out, `${id}.png`) });
    res.ok = res.isApp === true && res.errors.length === 0;
    res.step = alone ? '待合室まで' : '始めた';
  } catch (e) {
    res.errors.push(`「${res.step}」で止まった: ${String(e.message).split('\n')[0].slice(0, 300)}`);
    try { await page.screenshot({ path: path.join(out, `${id}.png`) }); } catch { /* 撮れなくてもよい */ }
  }
  await ctx.close();
  return res;
}

const results = [];
let next = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: Math.min(opt.jobs, ids.length) }, async () => {
  while (next < ids.length) {
    const id = ids[next++];
    const r = await check(id);
    results.push(r);
    console.log(`${r.ok ? 'OK ' : 'NG '} ${id}（${r.name}）${r.ok ? '' : ' … ' + (r.isApp === false ? 'アプリ版になっていない / ' : '') + r.errors[0]}`);
  }
}));
await browser.close();
stopServer();

results.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(results, null, 1));
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length} 本を ${Math.round((Date.now() - t0) / 1000)} 秒で見た。エラーなし ${results.length - bad.length} 本・あり ${bad.length} 本（殻の部品が無いことによる断りは数えない）`);
for (const r of bad) console.log(`- ${r.id}（${r.name}）: ${r.errors.join(' / ')}`);
console.log(`絵と result.json: ${out}`);
process.exit(bad.length ? 1 : 0);
