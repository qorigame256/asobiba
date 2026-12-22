// アプリ版とウェブ版の招待リンクを確かめる（2026-12-04。アプリとウェブを別の部屋にしたため。main.js の inviteUrl・appRoomNotice）。
//   node tools/probes/app-invite.mjs [--no-build] [--out <フォルダ>]
// 1. アプリ版のふり（native/www に window.webkit を置く）で部屋を作り、「招待する」の「リンクを送る」で写されるリンクに &app=1 が付くか、招待の小窓の一言を見る
// 2. ウェブ版（app/）で ?room=<コード>&app=1 を開くと、入らずにホームで「アプリの部屋です」が出るか
// 3. ウェブ版で ?room=<コード>（印なし）を開くと、今までどおり名前の小窓が出るか
// 4. アプリ版で、写したリンクを部屋コードの欄に貼ると、名前の小窓まで進むか
// 5. ウェブ版で、アプリ版のリンク（&app=1）を部屋コードの欄に貼ると、入らずに「アプリの部屋です」が出るか（2026-12-04 の Codex の点検で足した）
// 絵は --out（既定 tools/out/app-invite/）に書く。最後の行が OK か NG。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { ROOT, fail, startServer } from '../play-common.mjs';

const argv = process.argv.slice(2);
let build = true;
let out = path.join(ROOT, 'tools', 'out', 'app-invite');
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const app = await startServer(path.join(ROOT, 'native', 'www'));
const web = await startServer(path.join(ROOT, 'app'));
let browser = null;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio'] }); break; } catch { /* 次を試す */ }
}
if (!browser) fail('Chrome も Edge も起こせません');
const VIEW = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP', isMobile: true, hasTouch: true };
const checks = [];
const check = (name, ok, detail = '') => { checks.push(ok); console.log(`${ok ? 'OK' : 'NG'} ${name}${detail ? ' … ' + detail : ''}`); };

async function context(isApp) {
  const ctx = await browser.newContext(VIEW);
  await ctx.addInitScript((isApp) => {
    if (isApp) window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
    // 「リンクを送る」は共有の窓が無いとき写す。写した中身を覚えておく
    try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch { /* 無くてもよい */ }
    window.__copied = [];
    try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } }, configurable: true }); } catch { /* 無くてもよい */ }
  }, isApp);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return { ctx, page, errors };
}

let copied = '';
let code = '';
try {
  // 1. アプリ版で部屋を作って招待する
  {
    const { ctx, page, errors } = await context(true);
    await page.goto(app.base);
    check('アプリ版のふり', await page.evaluate(() => !!window.Capacitor?.isNativePlatform?.()));
    await page.waitForSelector('#game-list .tile');
    await page.click('.game-cat[data-cat="today"] .tile'); // 日替わりで開いている今日の遊びの1つ目（2026-12-22。前は大富豪と決め打ちで、お休みの日に止まった）
    await page.click('button:has-text("部屋を作る")');
    await page.waitForSelector('#ask-name');
    await page.fill('#ask-name', 'あなた');
    await page.press('#ask-name', 'Enter');
    await page.waitForSelector('.dock-inv', { timeout: 20000 }); // ひとりの間は下の段（2026-12-22）
    await page.click('.dock-inv');
    await page.waitForSelector('.invite-pop .invite-note');
    await sleep(800);
    await page.screenshot({ path: path.join(out, '1-app-invite.png') });
    const note = await page.textContent('.invite-pop .invite-note');
    check('アプリ版の招待の一言', /アプリで部屋コード/.test(note), note);
    await page.click('.invite-pop button:has-text("リンクを送る")');
    await sleep(300);
    copied = (await page.evaluate(() => window.__copied.join('\n'))) ?? '';
    const m = copied.match(/[?&]room=([A-Za-z0-9]+)(&app=1)?/);
    code = m?.[1] ?? '';
    check('アプリ版のリンクに &app=1', !!m?.[2], copied.replace(/\n/g, ' / '));
    check('アプリ版で エラーなし', !errors.length, errors.slice(0, 3).join(' / '));
    await ctx.close();
  }
  if (!code) throw new Error('部屋コードが取れませんでした');
  // 2. ウェブ版で印付きのリンクを開く
  {
    const { ctx, page, errors } = await context(false);
    await page.goto(`${web.base}?room=${code}&app=1`);
    await page.waitForSelector('#join-code'); // ウェブ版は持ち主の印が無いとゲームの一覧が出ない
    await sleep(1500);
    await page.screenshot({ path: path.join(out, '2-web-app-link.png') });
    const pop = await page.$('.app-room-pop');
    const text = pop ? await pop.textContent() : '';
    check('ウェブ版で「アプリの部屋です」', !!pop && text.includes('アプリの部屋です') && text.includes(code), text.replace(/\s+/g, ' ').trim());
    check('ウェブ版で名前の小窓は出ない', !(await page.$('#ask-name')));
    check('ウェブ版で URL から room と app を消す', !new URL(page.url()).search, page.url());
    check('ウェブ版（印付き）で エラーなし', !errors.length, errors.slice(0, 3).join(' / '));
    await page.click('.app-room-pop button:has-text("閉じる")');
    await sleep(600);
    check('閉じるで消える', !(await page.$('.app-room-pop:not(.closing)')));
    await ctx.close();
  }
  // 3. ウェブ版で印なしのリンクを開く（今までどおり）
  {
    const { ctx, page, errors } = await context(false);
    await page.goto(`${web.base}?room=${code}`);
    let asked = true;
    try { await page.waitForSelector('#ask-name', { timeout: 8000 }); } catch { asked = false; }
    await page.screenshot({ path: path.join(out, '3-web-plain-link.png') });
    check('ウェブ版（印なし）は名前の小窓', asked);
    check('ウェブ版（印なし）で「アプリの部屋です」は出ない', !(await page.$('.app-room-pop')));
    check('ウェブ版（印なし）で エラーなし', !errors.length, errors.slice(0, 3).join(' / '));
    await ctx.close();
  }
  // 4. アプリ版で写したリンクを部屋コードの欄に貼る
  {
    const { ctx, page, errors } = await context(true);
    await page.goto(app.base);
    await page.waitForSelector('#game-list .tile');
    const link = copied.split('\n').find((l) => l.includes('room=')) ?? '';
    await page.click('#btn-join-open'); // 2026-12-10 から部屋コードの欄は「🔑 コードで入る」に畳んである（部屋を作れる端末）
    await page.fill('#join-code', link); // 貼ったのと同じく input が起き、main.js の codeFrom が room= の後ろを取り出す
    let asked = true;
    try { await page.waitForSelector('#ask-name', { timeout: 8000 }); } catch { asked = false; }
    await page.screenshot({ path: path.join(out, '4-app-paste.png') });
    check('アプリ版でリンクを貼ると名前の小窓', asked, link);
    check('アプリ版（貼る）で エラーなし', !errors.length, errors.slice(0, 3).join(' / '));
    await ctx.close();
  }
  // 5. ウェブ版で、アプリ版のリンクを部屋コードの欄に貼る
  {
    const { ctx, page, errors } = await context(false);
    await page.goto(web.base);
    await page.waitForSelector('#join-code');
    const link = copied.split('\n').find((l) => l.includes('room=')) ?? '';
    await page.fill('#join-code', link);
    await sleep(1500);
    await page.screenshot({ path: path.join(out, '5-web-paste.png') });
    const pop = await page.$('.app-room-pop');
    const text = pop ? await pop.textContent() : '';
    check('ウェブ版でアプリのリンクを貼ると「アプリの部屋です」', !!pop && text.includes('アプリの部屋です') && text.includes(code), link);
    check('ウェブ版（貼る）で名前の小窓は出ない', !(await page.$('#ask-name')));
    check('ウェブ版（貼る）で欄を空にする', (await page.inputValue('#join-code')) === '');
    check('ウェブ版（貼る）で エラーなし', !errors.length, errors.slice(0, 3).join(' / '));
    await ctx.close();
  }
} catch (e) {
  check('最後まで動く', false, e.message);
} finally {
  await browser.close();
  app.stop();
  web.stop();
}
console.log(`絵: ${out}`);
console.log(checks.every(Boolean) ? 'OK' : 'NG');
process.exit(checks.every(Boolean) ? 0 : 1);
