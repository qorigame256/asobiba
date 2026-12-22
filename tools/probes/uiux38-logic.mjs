// UI・UX の38回目（2026-12-22）の、画面に頼らない部分の確認（node tools/probes/uiux38-logic.mjs。1秒ほど。tools/test-logic.mjs からも流す）。
//   席の名前の字の色が色の名前と合うか・抽選の札に出す図の番号（howto-fig.js の DRAW_FIG）・招待のリンクに付くカードの絵。画面の動きは tools/probes/uiux38.mjs。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GAMES } from '../../app/js/games/index.js';
import { DRAW_FIG } from '../../app/js/games/howto-fig.js';

const rd = (f) => fs.readFileSync(new URL(`../../app/${f}`, import.meta.url), 'utf8');

// 席の名前の色: 「赤」の人の名前が赤く出るか（ゲームの players の色の言葉と、style.css の --p0〜--p3）。
// 2026-12-22 まで、立体四目並べの「黄」が青い字・リバーシの3人目の「赤」が緑の字などで出ていた。色のちがう席を足したら [data-game="…"] の --p も足す
const css = rd('css/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
const base = {}, own = {};
for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const to = sel.trim() === ':root' ? base : /^\[data-game="(\w+)"\]$/.test(sel.trim()) ? (own[sel.trim().slice(12, -2)] ??= {}) : null;
  if (to) for (const [, i, c] of body.matchAll(/--p(\d):\s*#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) to[i] = c;
}
const hsl = (c) => {
  const [r, g, b] = (c.length === 3 ? [...c].map((x) => x + x) : c.match(/../g)).map((x) => parseInt(x, 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const h = !d ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0, l };
};
const FITS = { // 白い石の人の名前は、白い紙の上で読めるように灰色で出す
  黒: (c) => c.l < 0.2, 白: (c) => c.s < 0.1 && c.l > 0.4,
  赤: (c) => c.s > 0.4 && (c.h < 20 || c.h > 345), 青: (c) => c.s > 0.4 && c.h > 195 && c.h < 250, 黄: (c) => c.s > 0.4 && c.h > 35 && c.h < 60,
  緑: (c) => c.s > 0.4 && c.h > 90 && c.h < 170, 紫: (c) => c.s > 0.4 && c.h > 255 && c.h < 310,
};
let seats = 0;
for (const [id, g] of Object.entries(GAMES)) {
  (Array.isArray(g.players) ? g.players : []).forEach((name, i) => {
    const word = Object.keys(FITS).find((k) => name === k || name.includes(`（${k}）`));
    if (!word) return;
    const c = own[id]?.[i] ?? base[i];
    assert.ok(c && FITS[word](hsl(c)), `38回目: 名前の字の色が色の名前と合う ${id} の「${name}」が #${c}`);
    seats += 1;
  });
}
assert.ok(seats > 50, '38回目: 色の名前の付いた席を見ている ' + seats);

// 抽選の札の図
for (const [id, n] of Object.entries(DRAW_FIG)) assert.ok(GAMES[id] && Number.isInteger(n) && n > 0 && n < GAMES[id].howtoFigs.length, `38回目: 抽選の図の番号が遊び方の図の中にある ${id} ${n}`);
for (const [id, g] of Object.entries(GAMES)) if (g.ready) assert.ok(g.drawFig && g.howtoFigs.includes(g.drawFig), `38回目: どのゲームにも抽選の図がある ${id}`);

// 招待のリンクのカード: 絵は公開サイトの絶対の住所で、置いてあるファイルの大きさが書いた数と同じ（読みに来る LINE などは、相対の住所を読めないため）
const html = rd('index.html');
const og = Object.fromEntries([...html.matchAll(/<meta property="og:([\w:]+)" content="([^"]*)">/g)].map((m) => [m[1], m[2]]));
const SITE = 'https://qorigame256.github.io/asobiba/';
assert.ok(og.title && og.description && og.image?.startsWith(SITE), '38回目: 招待のカードに題・一言・絵の絶対の住所がある ' + JSON.stringify(og));
const png = fs.readFileSync(new URL('../../app/' + og.image.slice(SITE.length), import.meta.url));
assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Number(og['image:width']), Number(og['image:height'])], '38回目: カードの絵の大きさが書いた数と同じ');
console.log('uiux38-logic OK');
