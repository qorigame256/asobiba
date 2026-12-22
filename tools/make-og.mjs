// 招待のリンクに付くカードの絵（app/img/og.png。1200×630）を、tools/og-card.html から画面に出さないブラウザで書き出す（数秒）。
// 使い方: node tools/make-og.mjs [--out <ファイル>]
// カードの絵を変えたら流し、app/img/og.png も一緒にコミットする（app/index.html の og:image がこの絵を指す）。
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { ROOT, fail } from './play-common.mjs';

const argv = process.argv.slice(2);
let out = path.join(ROOT, 'app', 'img', 'og.png');
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--out') out = path.resolve(argv[++i] ?? fail('--out の後ろにファイルが要ります'));
  else fail(`知らないオプションです: ${argv[i]}`);
}
const require = createRequire(import.meta.url);
const modDirs = [process.env.HEADLESS_SHOT_MODULES, path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'screen-check', 'node_modules')].filter(Boolean);
let pw = null;
for (const d of modDirs) { try { pw = require(path.join(d, 'playwright-core')); break; } catch { /* 次を試す */ } }
if (!pw) fail(`playwright-core が見つかりません（探した場所: ${modDirs.join(' / ')}）`);
let browser = null;
for (const channel of ['chrome', 'msedge']) {
  // file:// のページから app/js/robo.js（CPU の顔）を読むため
  try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio', '--allow-file-access-from-files'] }); break; } catch { /* 次を試す */ }
}
if (!browser) fail('Chrome も Edge も起こせません');
const errors = [];
try {
  const tab = await (await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })).newPage();
  tab.on('pageerror', (e) => errors.push(String(e)));
  tab.on('requestfailed', (r) => errors.push(`読めない: ${r.url()}`));
  await tab.goto(pathToFileURL(path.join(ROOT, 'tools', 'og-card.html')).href);
  await tab.waitForFunction(() => document.body.dataset.ok === '1', null, { timeout: 10000 });
  await tab.screenshot({ path: out });
} finally { await browser.close(); }
if (errors.length) fail(errors.join('\n'));
console.log(`書き出しました: ${path.relative(ROOT, out)}`);
