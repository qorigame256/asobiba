// App Store Connect の Game Center の実績10個に添える絵を、tools/achievement-art.html から画面に出さないブラウザで書き出す。
// 使い方:
//   node tools/make-achievement-art.mjs [--out <フォルダ>]
// 書き出すもの: <out>/<実績の番号の後ろ>.png（firstwin・win10 など10枚。既定の <out> は Git に入れない tools/out/achievement-art）。
//   大きさは 1024 x 1024（App Store Connect のヘルプ「Achievements」の決まり。PNG か JPEG・72ppi 以上・RGB）。透明の欄の無い RGB の PNG に 72ppi の欄を足して書く。
//   丸の外の四隅は Game Center が切り抜く。透明にはせず、金属の暗い色で塗ってある（achievement-art.html の先頭）。
//   同じ絵を幅160の WebP に縮めて app/img/medal/<番号の後ろ>.webp にも書く（🏆 ランキングの小窓のメダルの棚。main.js の medalShelf）。
// 実績の番号は app/js/native.js の ACHIEVEMENTS から読み、絵の無い番号があれば止まる（実績を足したら achievement-art.html にも絵を足す）。

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { ROOT, fail } from './play-common.mjs';

const opt = { out: path.join(ROOT, 'tools', 'out', 'achievement-art') };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--out') opt.out = argv[++i] ?? fail('--out の後ろにフォルダが要ります');
  else fail(`知らないオプションです: ${a}`);
}

const require = createRequire(import.meta.url);
const modDirs = [process.env.HEADLESS_SHOT_MODULES, path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'screen-check', 'node_modules')].filter(Boolean);
let pw = null;
for (const d of modDirs) { try { pw = require(path.join(d, 'playwright-core')); break; } catch { /* 次を試す */ } }
if (!pw) fail(`playwright-core が見つかりません（探した場所: ${modDirs.join(' / ')}）`);

// native.js の ACHIEVEMENTS の行（['firstwin', '初めて勝った', …]）から番号の後ろを集める
const src = fs.readFileSync(path.join(ROOT, 'app', 'js', 'native.js'), 'utf8');
const block = src.slice(src.indexOf('const ACHIEVEMENTS = ['));
const ids = [...block.slice(0, block.indexOf('];')).matchAll(/^\s*\['([a-z0-9]+)',/gm)].map((m) => m[1]);
if (ids.length === 0) fail('native.js の ACHIEVEMENTS を読めませんでした');

// ブラウザが書く PNG には解像度の欄（pHYs）が無いので、72ppi（1メートルに 2835 点）の欄を IHDR の後ろに足す
function withPpi(png) {
  const data = Buffer.alloc(9);
  data.writeUInt32BE(2835, 0); data.writeUInt32BE(2835, 4); data[8] = 1;
  const type = Buffer.from('pHYs');
  const chunk = Buffer.alloc(21);
  chunk.writeUInt32BE(9, 0); type.copy(chunk, 4); data.copy(chunk, 8);
  chunk.writeUInt32BE(zlib.crc32(Buffer.concat([type, data])), 17);
  const end = 8 + 25; // PNG の印 8 バイト + IHDR の欄 25 バイト
  return Buffer.concat([png.subarray(0, end), chunk, png.subarray(end)]);
}

const page = pathToFileURL(path.join(ROOT, 'tools', 'achievement-art.html')).href;
const medalDir = path.join(ROOT, 'app', 'img', 'medal');
fs.mkdirSync(opt.out, { recursive: true });
fs.mkdirSync(medalDir, { recursive: true });
let browser = null;
for (const channel of ['chrome', 'msedge']) {
  try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio'] }); break; } catch { /* 次を試す */ }
}
if (!browser) fail('Chrome も Edge も起こせません');
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  const tab = await ctx.newPage();
  tab.on('pageerror', (e) => errors.push(String(e)));
  for (const id of ids) {
    await tab.goto(`${page}?id=${id}&size=1024`);
    const el = await tab.$('#one svg');
    if (!el) { errors.push(`${id} の絵がありません（achievement-art.html の ACH に足す）`); continue; }
    const file = path.join(opt.out, `${id}.png`);
    const png = await el.screenshot();
    fs.writeFileSync(file, withPpi(png));
    const webp = await tab.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = Object.assign(document.createElement('canvas'), { width: 160, height: 160 });
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(img, 0, 0, 160, 160);
      return c.toDataURL('image/webp', 0.82).split(',')[1];
    }, png.toString('base64'));
    fs.writeFileSync(path.join(medalDir, `${id}.webp`), Buffer.from(webp, 'base64'));
    console.log(`書きました: ${path.relative(ROOT, file)}（と app/img/medal/${id}.webp ${Math.round(webp.length * 0.75)} バイト）`);
  }
} finally {
  await browser.close();
}
if (errors.length) fail(errors.join('\n'));
