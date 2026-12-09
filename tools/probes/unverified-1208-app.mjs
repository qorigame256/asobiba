// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、アプリ版のふり（native/www）で見るものを確かめる台本（2026-12-08 の3回目）。
// 使い方（プロジェクトのフォルダで。先に node tools/build-native.mjs で native/www を作っておく）:
//   node tools/probes/unverified-1208-app.mjs <名前 …> [--out <フォルダ>] [--www <アプリ版のフォルダ>]
//     まとめて流すのは tools/probes/unverified-1208.mjs（native/www を作ってから流す）。壊す確認は tools/break-plans/unverified-1208c.json。
//   kaidan-greco  … アプリ版のじゃんけん階段で、グーが勝った回に階段の上へ「グ」「レ」「コ」と1文字ずつ出て、帯が「グ・レ・コ」になる（kaidan.js の STEPS.g。2026-12-04 本人の決定）
//   app-web-rooms … アプリ版とウェブ版で同じ部屋コードを入れても別の部屋になる（互いの名前が待合室に出ない。net.js の TOPIC_PREFIX。2026-12-04 本人の決定）。
//                   同じ版どうしなら同じ部屋に入れることも一緒に見て、見分けられていることの裏付けにする
// アプリ版のふりは tools/app-sweep.mjs と同じ（window.webkit を置いて Capacitor の道具に iOS と思わせ、課金の部品だけ偽物にして「全部の遊び」を買ってある形にする）。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出す。終了コード: 0＝全部 OK / 2＝NG がある / 1＝使い方の誤り。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, fail, startServer, ownerMark } from '../play-common.mjs';

const argv = process.argv.slice(2);
let out = path.join(os.tmpdir(), 'unverified-1208-app', new Date().toISOString().replace(/[:.]/g, '-'));
let www = path.join(ROOT, 'native', 'www');
const names = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--out') out = path.resolve(argv[++i] ?? fail('--out の後ろに値が要ります'));
  else if (argv[i] === '--www') www = path.resolve(argv[++i] ?? fail('--www の後ろに値が要ります'));
  else if (argv[i].startsWith('--')) fail(`知らないオプションです: ${argv[i]}`);
  else names.push(argv[i]);
}
const RUNS = { 'kaidan-greco': kaidanGreco, 'app-web-rooms': appWebRooms };
if (!names.length || names.some((n) => !RUNS[n])) fail(`見るものの名前を書いてください: ${Object.keys(RUNS).join(' ')}`);
if (!fs.existsSync(path.join(www, 'vendor', 'capacitor.js'))) fail(`${www} にアプリ版の中身がありません（先に node tools/build-native.mjs）`);
fs.mkdirSync(out, { recursive: true });

const require = createRequire(import.meta.url);
const modDirs = [process.env.HEADLESS_SHOT_MODULES, path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'screen-check', 'node_modules')].filter(Boolean);
let pw = null;
for (const d of modDirs) { try { pw = require(path.join(d, 'playwright-core')); break; } catch { /* 次を試す */ } }
if (!pw) fail('playwright-core が見つかりません');

const FAKE_IOS = `window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
window.Capacitor = {
  PluginHeaders: [{ name: 'NativePurchases', methods: ['getProduct', 'getPurchases', 'purchaseProduct', 'restorePurchases', 'removeListener'].map((name) => ({ name, rtype: 'promise' })).concat([{ name: 'addListener', rtype: 'callback' }]) }],
  nativePromise: async (plugin, method) => (method === 'getPurchases' ? { purchases: [{ productIdentifier: 'io.github.qorigame256.asobiba.allgames' }] } : {}),
  nativeCallback: () => 'cb1',
};`;
const IGNORE = /not implemented on ios|UNIMPLEMENTED|WebSocket connection to/i; // 殻の部品が無いことによる断り・部屋を閉じたときの通信の切れ
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const app = await startServer(www);
const web = await startServer(path.join(ROOT, 'app'));
let browser = null;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio', '--disable-gpu-compositing'] }); break; } catch { /* 次を試す */ }
}
if (!browser) { app.stop(); web.stop(); fail('Chrome も Edge も起こせません'); }
const { ownerKey, storeKey } = ownerMark();
const results = [];
const check = (name, v, info) => {
  results.push(!!v);
  console.log(`${v ? 'OK' : 'NG'}  ${name}`);
  if (!v && info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1500));
};
const contexts = [];
async function open(isApp, who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP' });
  contexts.push(ctx);
  if (isApp) await ctx.addInitScript(FAKE_IOS);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.__errs = [];
  page.on('pageerror', (e) => page.__errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  page.on('console', (m) => { if (m.type() === 'error' && !IGNORE.test(m.text())) page.__errs.push(`${who}: ${m.text().slice(0, 200)}`); });
  const base = isApp ? app.base : web.base;
  await page.goto(base);
  if (!isApp) { await page.evaluate(([k, v]) => localStorage.setItem(k, v), [storeKey, ownerKey]); await page.goto(base); }
  await page.waitForSelector('#join-code');
  return page;
}
// 部屋を作る（アプリ版は「全部の遊び」が開くのを待つ）
async function makeRoom(page, isApp, gameId, name) {
  await page.waitForSelector('#game-list .tile');
  if (isApp) await page.waitForFunction(() => !document.querySelector('#game-list .tile.locked'));
  await page.click(`.game-cat:not([data-cat="fav"]):not([data-cat="today"]) .tile[data-id="${gameId}"]`);
  await page.click('button:has-text("部屋を作る")');
  await page.fill('#ask-name', name);
  await page.press('#ask-name', 'Enter');
  await page.waitForSelector('#dock button:has-text("始める")');
  return page.evaluate(() => Object.keys(sessionStorage).find((k) => k.startsWith('bg2-room-'))?.slice('bg2-room-'.length) ?? null);
}
// 部屋コードの欄に打って入る（5文字そろうと少し待って入り、名前の小窓が出る）
async function enter(page, code, name) {
  await page.evaluate(() => { const b = document.getElementById('btn-join-open'); if (b && !b.hidden && !document.getElementById('join-fold').classList.contains('open')) b.click(); }); // 2026-12-10 から欄は畳んである
  await page.fill('#join-code', code);
  await page.waitForSelector('#ask-name');
  await page.fill('#ask-name', name);
  await page.press('#ask-name', 'Enter');
  await page.waitForSelector('#screen-play:not([hidden])');
}
const playText = (page) => page.evaluate(() => document.querySelector('#screen-play')?.innerText ?? '');

/* ---------- アプリ版のじゃんけん階段: 「グ・レ・コ」 ---------- */
async function kaidanGreco() {
  const page = await open(true, 'アプリ版');
  check('前提: アプリ版のふりで動いている', await page.evaluate(() => !!window.Capacitor?.isNativePlatform?.()));
  await makeRoom(page, true, 'kaidan', 'かくにん');
  await page.click('#dock button:has-text("始める")');
  await page.waitForSelector('#board .kd-choice');
  const gu = await page.evaluate(() => [...document.querySelectorAll('#board .kd-choice')].map((b) => `${b.title}|${b.querySelector('small')?.textContent}`));
  check('前提: アプリ版のグーのボタンは「グー（グレコ）」で3段', gu.includes('グー（グレコ）|3段'), gu);
  // 帯（.ys-last）と階段の上の掛け声（.kd-chant）の字を 15ms ごとに覚える（変わったときだけ）
  await page.evaluate(() => {
    window.__kd = [];
    const t0 = performance.now();
    let last = '';
    setInterval(() => {
      const b = document.querySelector('#board .ys-last')?.textContent ?? '';
      const c = document.querySelector('#board .kd-chant');
      const k = `${b}|${c?.textContent ?? ''}|${c?.children.length ?? 0}`;
      if (k !== last) { last = k; window.__kd.push({ t: Math.round(performance.now() - t0), banner: b, chant: c?.textContent ?? '', spans: c?.children.length ?? 0 }); }
    }, 15);
  });
  let got = null;
  const until = Date.now() + 90000;
  while (!got && Date.now() < until) {
    // グーを出す（CPU がチョキを出した回はグーの勝ち）
    const can = await page.evaluate(() => { const b = [...document.querySelectorAll('#board .kd-choice')].find((x) => x.title.startsWith('グー')); if (b && !b.disabled && !b.classList.contains('on')) { b.click(); return true; } return false; });
    await sleep(can ? 1800 : 400);
    const log = await page.evaluate(() => window.__kd);
    const i = log.findIndex((x) => x.banner.includes('グーの勝ち'));
    if (i >= 0) {
      await sleep(1500);
      const all = await page.evaluate(() => window.__kd);
      got = all.slice(i).filter((x) => x.banner === all[i].banner);
      await page.screenshot({ path: path.join(out, 'kaidan-greco.png') });
    }
    if (await page.locator('.again-box').count()) break;
  }
  check('前提: グーが勝った回があった', !!got);
  if (!got) return page.__errs;
  check('C 帯が「グーの勝ち！ 「グ・レ・コ」で…3段」', got[0].banner.includes('「グ・レ・コ」') && got[0].banner.includes('3段'), got[0]);
  const steps = got.filter((x, k) => k === 0 || x.chant !== got[k - 1].chant).map((x) => [x.t, x.chant]);
  const seq = steps.map(([, c]) => c).filter(Boolean);
  check('C 階段の上の掛け声が「グ」→「グレ」→「グレコ」と1文字ずつ出る', JSON.stringify(seq) === JSON.stringify(['グ', 'グレ', 'グレコ']), steps);
  const ts = steps.filter(([, c]) => c).map(([t]) => t);
  const gaps = ts.slice(1).map((t, k) => t - ts[k]);
  check('C 1文字ずつの間が 0.26秒前後（0.15〜0.45秒）', gaps.length === 2 && gaps.every((g) => g >= 150 && g <= 450), { steps, gaps });
  return page.__errs;
}

/* ---------- アプリ版とウェブ版の部屋は、同じ部屋コードでも別 ---------- */
async function appWebRooms() {
  const errs = [];
  // 1. アプリ版で部屋を作る → ウェブ版が同じ部屋コードで入る（別の部屋になるはず）・アプリ版がもう1人入る（同じ部屋に入れるはず）
  const appHost = await open(true, 'アプリ版の部屋主');
  const code = await makeRoom(appHost, true, 'daifugo', 'アプリの部屋主');
  check('前提: アプリ版で部屋を作った', !!code, code);
  const webIn = await open(false, 'ウェブ版の人');
  await enter(webIn, code, 'ウェブの人');
  const appIn = await open(true, 'アプリ版の仲間');
  await enter(appIn, code, 'アプリの仲間');
  await appHost.waitForFunction(() => (document.querySelector('#screen-play')?.innerText ?? '').includes('アプリの仲間'), null, { timeout: 20000 }).catch(() => {});
  await sleep(8000); // ウェブ版の人の hello・ping が届くなら届く間
  const h1 = await playText(appHost), w1 = await playText(webIn), a1 = await playText(appIn);
  await appHost.screenshot({ path: path.join(out, 'app-room-host.png') });
  await webIn.screenshot({ path: path.join(out, 'app-room-web.png') });
  check('前提: アプリ版どうしは同じ部屋コードで同じ部屋に入れる（部屋主の待合室に仲間の名前）', h1.includes('アプリの仲間') && a1.includes('アプリの部屋主'), { h1: h1.slice(0, 300), a1: a1.slice(0, 300) });
  check('D アプリ版の部屋の待合室に、同じ部屋コードを入れたウェブ版の人の名前が出ない', !h1.includes('ウェブの人') && !a1.includes('ウェブの人'), { h1: h1.slice(0, 300) });
  check('D 同じ部屋コードを入れたウェブ版の人の画面に、アプリ版の部屋の人の名前が出ない', !w1.includes('アプリの部屋主') && !w1.includes('アプリの仲間'), { w1: w1.slice(0, 300) });
  // 2. 逆向き: ウェブ版で部屋を作る → アプリ版が同じ部屋コードで入る（別の部屋）・ウェブ版がもう1人入る（同じ部屋）
  const webHost = await open(false, 'ウェブ版の部屋主');
  const code2 = await makeRoom(webHost, false, 'daifugo', 'ウェブの部屋主');
  check('前提: ウェブ版で部屋を作った', !!code2, code2);
  const appIn2 = await open(true, 'アプリ版の人');
  await enter(appIn2, code2, 'アプリの人');
  const webIn2 = await open(false, 'ウェブ版の仲間');
  await enter(webIn2, code2, 'ウェブの仲間');
  await webHost.waitForFunction(() => (document.querySelector('#screen-play')?.innerText ?? '').includes('ウェブの仲間'), null, { timeout: 20000 }).catch(() => {});
  await sleep(8000);
  const h2 = await playText(webHost), a2 = await playText(appIn2), w2 = await playText(webIn2);
  await webHost.screenshot({ path: path.join(out, 'web-room-host.png') });
  await appIn2.screenshot({ path: path.join(out, 'web-room-app.png') });
  check('前提: ウェブ版どうしは同じ部屋コードで同じ部屋に入れる', h2.includes('ウェブの仲間') && w2.includes('ウェブの部屋主'), { h2: h2.slice(0, 300), w2: w2.slice(0, 300) });
  check('D ウェブ版の部屋の待合室に、同じ部屋コードを入れたアプリ版の人の名前が出ない', !h2.includes('アプリの人') && !w2.includes('アプリの人'), { h2: h2.slice(0, 300) });
  check('D 同じ部屋コードを入れたアプリ版の人の画面に、ウェブ版の部屋の人の名前が出ない', !a2.includes('ウェブの部屋主') && !a2.includes('ウェブの仲間'), { a2: a2.slice(0, 300) });
  for (const p of [appHost, webIn, appIn, webHost, appIn2, webIn2]) errs.push(...p.__errs);
  return errs;
}

let crashed = null;
const errs = [];
try {
  for (const n of names) {
    errs.push(...((await RUNS[n]()) ?? []));
    for (const c of contexts.splice(0)) await c.close();
  }
} catch (e) {
  crashed = String(e.message).split('\n')[0].slice(0, 400);
}
check('最後まで動く', !crashed, crashed);
check('ページの例外・コンソールのエラーが出ない', errs.length === 0, errs);
try { await browser.close(); } catch { /* もう閉じている */ }
app.stop();
web.stop();
console.log(`絵: ${out.replaceAll('\\', '/')}`);
const ok = results.every(Boolean);
console.log(ok ? 'ALL OK' : 'NG');
process.exit(ok ? 0 : 2);
