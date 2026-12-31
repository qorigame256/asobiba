// アプリ版とウェブ版の招待リンクを確かめる（2026-12-04。アプリとウェブを別の部屋にしたため。main.js の inviteUrl・appRoomNotice）。
//   node tools/probes/app-invite.mjs [--no-build] [--out <フォルダ>]   場面を絞る: CHECK_ONLY=link（1〜5・7）・paste（6）・old（8）
// 1. アプリ版のふり（native/www に window.webkit を置く）で部屋を作り、「招待する」の「リンクを送る」で写されるリンクに &app=1 が付くか、招待の小窓の一言を見る
// 2. ウェブ版（app/）で ?room=<コード>&app=1 を開くと、入らずにホームで「アプリの部屋です」が出るか
// 3. ウェブ版で ?room=<コード>（印なし）を開くと、今までどおり名前の小窓が出るか
// 4. アプリ版で、写したリンクを部屋コードの欄に貼ると、名前の小窓まで進むか
// 5. ウェブ版で、アプリ版のリンク（&app=1）を部屋コードの欄に貼ると、入らずに「アプリの部屋です」が出るか（2026-12-04 の Codex の点検で足した）
// 6. アプリ版で、ウェブ版のリンク（印なし）を貼ると、入らずに「ブラウザ版の部屋です」が出るか（ホームの欄と、「だれもいません」の画面の直す欄。2027-01-01。前は来ない返事を待ち続けた）
// 7. アプリ版で、QR を画面いっぱいに出したとき、下の字が広告の帯に隠れず、上も切れないか（帯は --ad-h で高さだけまねる。縦と横、1人と10人）
// 8. アプリ版で、友だちのアプリが古くて知らない遊びに替わったとき、「App Store で…」と出て、押しても進まない「新しくなりました」の帯は出ないか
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
const ONLY = process.env.CHECK_ONLY?.split(',');
const on = (k) => !ONLY || ONLY.includes(k);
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
  if (on('link')) {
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
    // 7. QR の全画面
    for (const [w, h, ad] of [[390, 844, 61], [844, 390, 50], [667, 375, 50], [320, 568, 50]]) for (const n of [1, 10]) {
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate((ad) => document.documentElement.style.setProperty('--ad-h', ad + 'px'), ad);
      await page.click('.invite-qr');
      await page.waitForSelector('.qr-full');
      await page.evaluate((n) => { const row = document.querySelector('.qr-full .invite-in'), one = row.querySelector('.in-who'); for (let i = 1; i < n; i++) { const c = one.cloneNode(true); c.lastChild.textContent = 'ながいなまえのひと'; row.append(c); } }, n);
      await sleep(500);
      const at = await page.evaluate(() => [...document.querySelectorAll('.qr-full > *')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }));
      if (n === 1 || w > h) await page.screenshot({ path: path.join(out, `7-qr-${w}x${h}-${n}.png`) });
      check(`QRの全画面（${w}x${h}・${n}人）で上も下も切れない`, at.length === 4 && at.every(([top, bottom]) => top >= 0 && bottom <= h - ad), `QR・コード・人・戻る = ${at.map((x) => x.join('〜')).join(' ')}、帯の上の端 ${h - ad}`);
      check(`QRの全画面（${w}x${h}・${n}人）でQRが読める大きさ`, at[0][1] - at[0][0] >= (n === 1 ? 150 : 100), `${at[0][1] - at[0][0]}px`);
      await page.click('.qr-full-code');
      await sleep(200);
    }
    check('アプリ版で エラーなし', !errors.length, errors.slice(0, 3).join(' / '));
    await ctx.close();
  }
  if (on('link') && !code) throw new Error('部屋コードが取れませんでした');
  // 6. アプリ版に、ウェブ版のリンクを貼る
  if (on('paste')) {
    const { ctx, page, errors } = await context(true);
    await page.goto(app.base);
    await page.waitForSelector('#game-list .tile');
    const link = 'https://qorigame256.github.io/asobiba/?room=KMN34&openExternalBrowser=1';
    const told = () => page.evaluate(() => document.querySelector('.app-room-pop:not(.closing)')?.textContent.replace(/\s+/g, ' ').trim() ?? '');
    await page.click('#btn-join-open');
    await page.fill('#join-code', link);
    await sleep(1500);
    await page.screenshot({ path: path.join(out, '6-app-web-link.png') });
    let text = await told();
    check('アプリ版でウェブのリンクを貼ると「ブラウザ版の部屋です」', text.includes('ブラウザ版の部屋です') && text.includes('KMN34'), text);
    check('アプリ版でウェブのリンクを貼っても名前の小窓は出ない', !(await page.$('#ask-name')));
    check('アプリ版でウェブのリンクを貼ると欄を空にする', (await page.inputValue('#join-code')) === '');
    await page.click('.app-room-pop button:has-text("閉じる")');
    await sleep(600);
    // だれもいない部屋のコードを打って入り、出てきた直す欄に貼る
    await page.fill('#join-code', 'QQQQQ');
    await page.waitForSelector('#ask-name', { timeout: 8000 });
    await page.fill('#ask-name', 'あなた');
    await page.press('#ask-name', 'Enter');
    await page.waitForSelector('#board .code-boxes input', { timeout: 30000 });
    await page.fill('#board .code-boxes input', link);
    await sleep(1500);
    await page.screenshot({ path: path.join(out, '6-app-web-link-fix.png') });
    text = await told();
    check('アプリ版の直す欄でもウェブのリンクは「ブラウザ版の部屋です」', text.includes('ブラウザ版の部屋です') && text.includes('KMN34'), text);
    check('アプリ版の直す欄の字は、打ったコードのまま', (await page.$$eval('#board .code-boxes span', (l) => l.map((x) => x.textContent).join(''))) === 'QQQQQ');
    check('アプリ版（ウェブのリンク）で エラーなし', !errors.length, errors.slice(0, 3).join(' / '));
    await ctx.close();
  }
  // 8. 古いアプリの友だち（遊びの一覧から、作った人が次に選ぶ遊びを抜いて「まだ無い」をまねる。盤の遊びはほかの一覧からも名指しされていて、抜くと画面が開かないので、パーティーの遊びにする）
  if (on('old')) {
    const host = await context(true), old = await context(true);
    await host.page.goto(app.base);
    await host.page.waitForSelector('#game-list .tile');
    const today = await host.page.$$eval('.game-cat[data-cat="today"] .tile', (l) => l.map((x) => x.dataset.id));
    const party = await host.page.$$eval('.game-cat[data-cat="party"] .tile', (l) => l.map((x) => x.dataset.id));
    const id = today.slice(1).find((x) => party.includes(x));
    await old.page.route('**/js/games/index.js', async (r) => {
      const res = await r.fetch();
      const src = await res.text(), cut = src.replace("NOT_IN_APP = [", `NOT_IN_APP = ['${id}', `);
      if (cut === src) check('遊びの一覧から抜ける', false);
      await r.fulfill({ response: res, body: cut });
    });
    const enter = async (page) => { await page.waitForSelector('#ask-name', { timeout: 8000 }); await page.fill('#ask-name', page === host.page ? 'ほすと' : 'みか'); await page.press('#ask-name', 'Enter'); };
    await host.page.click('.game-cat[data-cat="today"] .tile');
    await host.page.click('button:has-text("部屋を作る")');
    await enter(host.page);
    await host.page.waitForSelector('.dock-inv', { timeout: 20000 });
    const room = new URL(host.page.url()).searchParams.get('room');
    await old.page.goto(app.base);
    await old.page.waitForSelector('#game-list .tile');
    await old.page.click('#btn-join-open');
    await old.page.fill('#join-code', room);
    await enter(old.page);
    await old.page.waitForSelector('#board.lobby, #board .lobby', { timeout: 20000 });
    await host.page.click('#board button:has-text("ゲームを変える")');
    await host.page.click(`.picker-pop .tile[data-id="${id}"]`);
    const said = await old.page.waitForFunction(() => /新しい遊びの部屋です/.test(document.querySelector('#status')?.textContent ?? '') && document.querySelector('#status').innerText.replace(/\s+/g, ' ').trim(), null, { timeout: 15000 }).then((h) => h.jsonValue(), () => '');
    await old.page.screenshot({ path: path.join(out, '8-old-app.png') });
    check('古いアプリの友だちに「アプリを新しくすると入れます」', /App\sStore でアプリを新しくすると入れます/.test(said), `${id}: ${said}`);
    check('古いアプリの友だちに、押しても進まない帯は出ない', !(await old.page.$('.ver-band')));
    await host.page.click('#board button:has-text("ゲームを変える")');
    await host.page.click(`.picker-pop .tile[data-id="${today[0]}"]`);
    check('知っている遊びに戻ると、古いアプリの友だちも待合室へ戻る', await old.page.waitForSelector('#board.lobby, #board .lobby', { timeout: 15000 }).then(() => true, () => false));
    check('古いアプリの友だちの画面で エラーなし', !old.errors.length, old.errors.slice(0, 3).join(' / '));
    await host.ctx.close();
    await old.ctx.close();
  }
  // 2. ウェブ版で印付きのリンクを開く
  if (on('link')) {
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
  if (on('link')) {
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
  if (on('link')) {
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
  if (on('link')) {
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
