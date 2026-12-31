// アプリ版で「✅ もう一回」を押したあと全画面の広告が出ても、見ている間に20秒が切れて待合室へ戻らないかを、人2人の部屋で確かめる（2027-01-01。main.js の onAd・ads.js の beforeLeaveResult）。
//   node tools/probes/app-ad-again.mjs [--no-build] [--out <フォルダ>]   場面を絞る: CHECK_ONLY=host,guest,draw,away,reload（既定は全部を同時に。1分ほど）
//     host  部屋を作った人が24秒の広告を見る（友だちは先に「もう一回」を押している）
//     guest 友だちが24秒の広告を見る（作った人は先に押している）
//     draw  友だちが「🎰 ほかの遊び」を押して24秒の広告を見る。見終わったら、みんなで遊びの抽選が始まる
//     away  作った人が「もう一回」を押して別のアプリを見ている間に、友だちが広告を見始める（見始めた知らせは届かないので、あいさつで伝える。main.js の pressed・takePressed）
//     reload 友だちが広告の途中で画面を読み込み直す（もう見ていないので、残り時間がまた動く）
// アプリ版のふりは native/www に window.webkit と Capacitor の偽物を置く（unlock-shots.mjs と同じ）。広告の間は、画面が裏にあるときと同じ印（document.hidden）も出す。
// 全画面の広告は3局に1回なので、早く見られるよう ads.js の AD_EVERY だけ1に差し替えて配る。部屋は公開の中継サーバーにつなぐ（away と reload だけは、手元の仮の中継サーバー fake-broker.mjs）。
// 1行ずつ OK / NG を出し、NG があれば終了コード 1。絵は --out（既定 tools/out/app-ad-again/）。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { ROOT, fail, startServer } from '../play-common.mjs';
import { startBroker, wire, sleepPhone } from './fake-broker.mjs';

const argv = process.argv.slice(2);
let build = true;
let out = path.join(ROOT, 'tools', 'out', 'app-ad-again');
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--no-build') build = false;
  else if (argv[i] === '--out') out = path.resolve(argv[++i] ?? fail('--out の後ろに値が要ります'));
  else fail(`知らないオプションです: ${argv[i]}`);
}
fs.mkdirSync(out, { recursive: true });
if (build && spawnSync(process.execPath, [path.join(ROOT, 'tools', 'build-native.mjs')], { stdio: 'inherit' }).status !== 0) fail('native/www を作れませんでした');

const require = createRequire(import.meta.url);
const modDirs = [process.env.HEADLESS_SHOT_MODULES, path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'screen-check', 'node_modules')].filter(Boolean);
let pw = null;
for (const d of modDirs) { try { pw = require(path.join(d, 'playwright-core')); break; } catch { /* 次を試す */ } }
if (!pw) fail('playwright-core が見つかりません');

const AD_MS = 24000; // もう一回の20秒より長い
const P = 'io.github.qorigame256.asobiba.';
const ALL = P + 'allgames', SET = P + 'allgamesnoads'; // 全部の遊び（広告は出る）・全部の遊び＋広告なし
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const app = await startServer(path.join(ROOT, 'native', 'www'));
let browser = null;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio'] }); break; } catch { /* 次を試す */ }
}
if (!browser) fail('Chrome も Edge も起こせません');
const ONLY = process.env.CHECK_ONLY?.split(',');
const checks = [];
const check = (name, ok, detail = '') => { checks.push(!!ok); console.log(`${ok ? 'OK' : 'NG'} ${name}${detail ? ' … ' + detail : ''}`); };

function fakeShell({ owned, adMs }) {
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  const m = (name, rtype = 'promise') => ({ name, rtype }), listeners = {};
  let hid = false;
  const hide = (v) => { hid = v; document.dispatchEvent(new Event('visibilitychange')); };
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hid });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hid ? 'hidden' : 'visible') });
  const fire = (ev, data = {}) => (listeners[ev] ?? []).forEach((fn) => fn(data));
  const ads = ['requestConsentInfo', 'showConsentForm', 'trackingAuthorizationStatus', 'requestTrackingAuthorization', 'initialize', 'setApplicationMuted', 'showBanner', 'hideBanner', 'resumeBanner', 'removeBanner', 'prepareInterstitial', 'showInterstitial', 'prepareRewardVideoAd', 'showRewardVideoAd', 'removeListener'];
  window.Capacitor = {
    PluginHeaders: [
      { name: 'NativePurchases', methods: ['getProduct', 'getPurchases', 'purchaseProduct', 'restorePurchases', 'removeListener'].map((x) => m(x)).concat(m('addListener', 'callback')) },
      { name: 'AdMob', methods: ads.map((x) => m(x)).concat(m('addListener', 'callback')) },
    ],
    nativePromise: async (plugin, method, a) => {
      if (method === 'getProduct') return { product: { identifier: a.productIdentifier, priceString: '¥160' } };
      if (method === 'getPurchases') return { purchases: owned.map((id) => ({ productIdentifier: id })) };
      if (method === 'requestConsentInfo') return { status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true };
      if (method === 'trackingAuthorizationStatus') return { status: 'authorized' };
      if (method === 'prepareInterstitial') setTimeout(() => fire('interstitialAdLoaded'), 100);
      if (method === 'showInterstitial') {
        const c = Object.assign(document.createElement('div'), { id: 'fake-inter', textContent: '全画面の広告' });
        c.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#345;color:#fff;display:grid;place-items:center;font-size:30px';
        document.documentElement.append(c);
        hide(true);
        setTimeout(() => { c.remove(); hide(false); fire('interstitialAdDismissed'); }, adMs);
      }
      return {};
    },
    nativeCallback: (plugin, method, a, cb) => { if (method === 'addListener') (listeners[a.eventName] ??= []).push(cb); return `cb${Math.random()}`; },
  };
}

async function open(owned, who, nets) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP', isMobile: true, hasTouch: true });
  await ctx.addInitScript(fakeShell, { owned: [owned], adMs: AD_MS });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  await page.route('**/js/ads.js', async (r) => {
    const res = await r.fetch(), src = await res.text(), one = src.replace('const AD_EVERY = 3;', 'const AD_EVERY = 1;');
    if (one === src) check('広告を1局ごとに出す差し替え', false);
    await r.fulfill({ response: res, body: one });
  });
  if (nets) await wire(page, who, nets);
  await page.goto(app.base);
  await page.waitForSelector('#game-list .tile');
  return page;
}
const press = (page, word) => page.evaluate((word) => { const b = [...document.querySelectorAll('#screen-play button')].filter((x) => x.offsetParent && !x.disabled).find((x) => x.innerText.includes(word)); b?.click(); return !!b; }, word);
const pressWhen = async (page, word, ms = 15000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await press(page, word)) return true; return false; };
const see = (page) => page.evaluate(() => ({
  lobby: !!document.querySelector('.lobby-game-name'), marks: [...document.querySelectorAll('.ttt-cell')].filter((c) => c.querySelector('svg')).length, board: !!document.querySelector('.ttt-cell'),
  drain: !!document.querySelector('.again-drain'), ad: !!document.getElementById('fake-inter'), draw: !!document.querySelector('.draw-pop, .lobby-draw .draw-card'), toast: [...document.querySelectorAll('.toast')].map((x) => x.textContent).join('／'),
}));
const name = async (page, who) => { await page.waitForSelector('#ask-name'); await page.fill('#ask-name', who); await page.press('#ask-name', 'Enter'); };

const SCENES = {
  host: { label: '作った人が広告を見る', who: 0, button: 'もう一回' },
  guest: { label: '友だちが広告を見る', who: 1, button: 'もう一回' },
  draw: { label: '友だちが「ほかの遊び」で広告を見る', who: 1, button: 'ほかの遊び' },
  away: { label: '作った人がいない間に、友だちが広告を見始める', run: away },
  reload: { label: '友だちが広告の途中で読み込み直す', run: reload },
};
// 2人の部屋でマルバツを決着まで打つ
async function toEnd(host, guest) {
  const both = [host, guest];
  await host.evaluate(() => document.querySelector('#game-list .tile[data-id="tictactoe"]').click());
  await host.click('.game-sheet button:has-text("部屋を作る")');
  await name(host, 'ほすと');
  await host.waitForSelector('.dock-inv');
  const code = new URL(host.url()).searchParams.get('room');
  await guest.click('#btn-join-open');
  await guest.fill('#join-code', code);
  await name(guest, 'みか');
  await pressWhen(guest, '準備OK');
  await sleep(600);
  await pressWhen(host, '始める');
  for (const p of both) await p.waitForSelector('.ttt-cell');
  // どちらの番でも押せるよう、2人とも同じマスを押す。○が左の列をそろえる
  let n = 0;
  for (const cell of [0, 1, 3, 4, 6]) for (let k = 0; k < 40; k++) {
    for (const p of both) await p.evaluate((i) => document.querySelectorAll('.ttt-cell')[i]?.click(), cell);
    await sleep(150);
    const now = (await see(host)).marks;
    if (now > n) { n = now; break; }
  }
}
async function closeAll(label, both) {
  const errs = both.flatMap((p) => p.errors);
  check(`${label}: エラーなし`, !errs.length, errs.slice(0, 3).join(' / '));
  for (const p of both) await p.context().close();
}
async function away() {
  const { label } = SCENES.away, nets = [await startBroker({ connDelay: 1100, lag: 145 }), await startBroker({ connDelay: 2400, lag: 285 })];
  const host = await open(SET, 'host', nets), guest = await open(ALL, 'g', nets), both = [host, guest];
  await toEnd(host, guest);
  await pressWhen(host, 'もう一回');
  const t0 = Date.now(), till = async (ms) => { while (Date.now() - t0 < ms) await sleep(200); };
  await sleep(500);
  const back = await sleepPhone(host, 'host', nets);
  await sleep(1500);
  const went = Date.now();
  await pressWhen(guest, 'もう一回');
  await till(11000);
  await back();
  await till(15500);
  const mid = await Promise.all(both.map(see));
  check(`${label}: 戻ったあとは、残り時間が止まる`, mid[1].ad && mid.every((x) => !x.drain && !x.lobby), JSON.stringify(mid));
  await till(23500); // 決着から20秒を過ぎた（広告はまだ出ている）
  const late = await Promise.all(both.map(see));
  check(`${label}: 20秒を過ぎても、待合室へ戻らない`, late[1].ad && late.every((x) => !x.lobby), JSON.stringify(late));
  while (Date.now() - went < AD_MS + 1000) await sleep(200);
  let end = null;
  for (const until = Date.now() + 8000; Date.now() < until; await sleep(300)) { end = await Promise.all(both.map(see)); if (end.every((x) => x.board && x.marks === 0 && !x.lobby)) break; }
  check(`${label}: 見終わったら、2人とも次の対局が始まる`, end.every((x) => x.board && x.marks === 0 && !x.lobby), JSON.stringify(end));
  await closeAll(label, both);
  nets.forEach((b) => b.stop());
}
async function reload() {
  const { label } = SCENES.reload, nets = [await startBroker({ connDelay: 1100, lag: 145 }), await startBroker({ connDelay: 2400, lag: 285 })];
  const host = await open(SET, 'host', nets), guest = await open(ALL, 'g', nets), both = [host, guest];
  await toEnd(host, guest);
  await pressWhen(host, 'もう一回');
  await sleep(500);
  await pressWhen(guest, 'もう一回');
  await sleep(2000);
  const on = await Promise.all(both.map(see));
  check(`${label}: （前提）広告の間は、残り時間が止まっている`, on[1].ad && !on[0].drain, JSON.stringify(on));
  await guest.reload();
  let now = null;
  for (const until = Date.now() + 9000; Date.now() < until; await sleep(300)) { now = await Promise.all(both.map(see)); if (now.every((x) => x.drain)) break; }
  check(`${label}: 残り時間が、2人の画面でまた動く`, now.every((x) => x.drain && !x.ad), JSON.stringify(now));
  await closeAll(label, both);
  nets.forEach((b) => b.stop());
}
async function scene(key) {
  const { label, who, button, run } = SCENES[key];
  if (run) { await run(); return; }
  const host = await open(who === 0 ? ALL : SET), guest = await open(who === 1 ? ALL : SET), both = [host, guest];
  await toEnd(host, guest);
  const seer = both[who], other = both[1 - who];
  if (button === 'もう一回') check(`${label}: 広告を見ない人が、先に「もう一回」を押せる`, await pressWhen(other, 'もう一回'));
  await sleep(500);
  const t0 = Date.now();
  await pressWhen(seer, button);
  await sleep(1500);
  const start = await Promise.all(both.map(see));
  check(`${label}: 押すと広告が出て、待つ人の残り時間は止まる`, start[who].ad && !start[1 - who].drain && !start[1 - who].lobby, JSON.stringify(start));
  while (Date.now() - t0 < 22500) await sleep(200); // 20秒を過ぎた（広告はまだ出ている）
  const mid = await Promise.all(both.map(see));
  await other.screenshot({ path: path.join(out, `${key}-待つ人.png`) });
  check(`${label}: 20秒を過ぎても、見ている間は待合室へ戻らない`, mid[who].ad && !mid[1 - who].lobby && mid[1 - who].board, JSON.stringify(mid));
  while (Date.now() - t0 < AD_MS + 1000) await sleep(200);
  let end = null;
  const good = button === 'もう一回' ? (x) => x.board && x.marks === 0 && !x.lobby : (x) => x.draw;
  for (const till = Date.now() + 8000; Date.now() < till; await sleep(300)) { end = await Promise.all(both.map(see)); if (end.every(good)) break; }
  for (const [i, p] of both.entries()) await p.screenshot({ path: path.join(out, `${key}-${i ? '友だち' : '作った人'}-見終わったあと.png`) });
  check(`${label}: 見終わったら、2人とも${button === 'もう一回' ? '次の対局が始まる' : '遊びの抽選が始まる'}`, end.every(good), JSON.stringify(end));
  await closeAll(label, both);
}
await Promise.all(Object.keys(SCENES).filter((k) => !ONLY || ONLY.includes(k)).map((k) => scene(k).catch((e) => check(`${SCENES[k].label}: 最後まで動く`, false, e.message.split('\n')[0]))));
await browser.close();
app.stop();
console.log(`絵: ${out}`);
console.log(checks.length && checks.every(Boolean) ? 'OK' : 'NG');
process.exit(checks.length && checks.every(Boolean) ? 0 : 1);
