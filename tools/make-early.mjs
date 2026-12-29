// 招待のリンクを開いた人に先に出す名前の小窓（app/index.html の「先に出す名前の小窓」）に要る写しを、元のファイルから書き直す（1秒）。
// 使い方: node tools/make-early.mjs          … app/index.html を書き直す
//         node tools/make-early.mjs --check  … 書かずに、ずれていれば終了コード 1（test-logic.mjs も同じことを見る）
// 書き直すのは index.html の3か所だけ（ほかは手で書く）:
//   <style id="early-css"> … 小窓の見た目（app/css/style.css から、下の WANT のセレクタの決まりだけを抜き出す。動き（animation）は外す）
//   /*early-skin*/ の行     … 色の組を当てる命令（app/js/skin-early.js の中身）
//   /*early-data*/ の行     … マークの一覧（main.js の MARKS）と、読み込むファイルの数（main.js からたどる。進み具合の帯に使う）
// 流す時: style.css の小窓・ボタン・マークの札・部屋の様子の見た目、色の組、MARKS を変えたとき。ゲームを足しただけなら流さなくてよい（数のずれは FILES_SLACK まで見逃す）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'app');
const FILES_SLACK = 30;
const WANT = [
  '*', 'html, body', 'html', 'body', 'p', 'body::before',
  '.btn', '.btn.primary', '.btn.secondary', '.btn:disabled', '.btn.primary:disabled',
  '.mark-btn', '.mark-btn:first-child', '.mark-btn.on', '.mark-row', '.mark-row::-webkit-scrollbar', '.mark-row .mark-btn',
  '.invite-pop', '.invite-pop > *', '.invite-box', '.invite-title', '.invite-note', '.invite-actions', '.invite-actions .btn',
  '.name-ask input', '.name-ask .invite-title', '.room-peek',
];
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const tidy = (s) => s.replace(/\s+/g, ' ').trim();

// いちばん外の決まりを [セレクタ, 中身] で並べる（@media などの中は見ない）
export function topRules(css) {
  const t = strip(css);
  const out = [];
  let head = '', body = '', depth = 0, quote = '';
  for (const c of t) {
    if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c;
    else if (c === '{') { depth++; if (depth === 1) { body = ''; continue; } } else if (c === '}') { depth--; if (depth === 0) { out.push([tidy(head), body]); head = ''; continue; } } else if (c === ';' && depth === 0) { head = ''; continue; }
    if (depth) body += c; else head += c;
  }
  return out;
}
const decls = (body) => { // 丸かっこの中の ; では切らない
  const out = [];
  let cur = '', n = 0;
  for (const c of body) { if (c === '(') n++; else if (c === ')') n--; if (c === ';' && !n) { out.push(cur); cur = ''; } else cur += c; }
  return [...out, cur].map(tidy).filter(Boolean);
};

export function earlyCss(css) {
  const rules = topRules(css);
  const missing = WANT.filter((w) => !rules.some(([s]) => s === w));
  if (missing.length) throw new Error(`style.css に無いセレクタ: ${missing.join(' / ')}`);
  const kept = rules.filter(([s]) => WANT.includes(s)).map(([s, b]) => [s, decls(b).filter((d) => !/^animation/.test(d))]).filter(([, d]) => d.length);
  // 色の変数は、抜き出した決まりが使うものだけ（変数の中で使う変数も）
  const used = new Set(['--accent', '--muted', '--line']); // 進み具合の帯が使う分
  const take = (s) => { for (const m of s.matchAll(/var\((--[\w-]+)/g)) used.add(m[1]); };
  kept.forEach(([, d]) => d.forEach(take));
  const roots = rules.filter(([s]) => /^:root(\[data-skin="[a-z]+"\])?$/.test(s)).map(([s, b]) => [s, decls(b)]);
  for (let i = 0; i < 3; i++) for (const [, d] of roots) for (const x of d) if (used.has(x.split(':')[0].trim())) take(x);
  const vars = roots.map(([s, d]) => [s, d.filter((x) => used.has(x.split(':')[0].trim()) || /^color-scheme/.test(x))]).filter(([, d]) => d.length);
  const big = rules.find(([s]) => s.startsWith('.big-text :is(') && s.includes('.invite-box')); // 字の大きさ「大きい」
  if (!big) throw new Error('style.css に .big-text の .invite-box が無い');
  const zoom = decls(big[1]).find((d) => /^zoom/.test(d));
  return [...vars, ...kept, ['.big-text .invite-box', [zoom]]].map(([s, d]) => `${s}{${d.map((x) => x.replace(/\s*:\s*/, ':')).join(';')}}`).join('');
}

// main.js からたどれるファイルの数 + style.css・mqtt.js
export function fileCount() {
  const seen = new Set();
  const walk = (f) => {
    if (seen.has(f)) return;
    seen.add(f);
    const t = strip(fs.readFileSync(f, 'utf8'));
    for (const m of t.matchAll(/^\s*(?:import|export)\s[^'"\n]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm)) walk(path.resolve(path.dirname(f), m[1] ?? m[2]));
  };
  walk(path.join(APP, 'js/main.js'));
  return seen.size + 2;
}

export function build(html = fs.readFileSync(path.join(APP, 'index.html'), 'utf8')) {
  const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
  const marks = read('js/main.js').match(/^const MARKS = (\[.*?\]);/m)?.[1];
  const skin = read('js/skin-early.js').split('\n').filter((l) => l.trim() && !l.trim().startsWith('//')).join(' ').trim();
  if (!marks || !/^try \{.*\}$/.test(skin)) throw new Error('main.js の MARKS か skin-early.js の形が変わった');
  const had = Number(html.match(/\/\*early-data\*\/.*FILES = (\d+)/)?.[1]);
  const now = fileCount();
  const files = Math.abs(had - now) <= FILES_SLACK ? had : now;
  const put = (t, re, s) => { if (t.split(re).length !== 2) throw new Error(`index.html の ${re} が1か所でない`); return t.replace(re, () => s); };
  let t = put(html, /<style id="early-css">[^<]*<\/style>/, `<style id="early-css">${earlyCss(read('css/style.css'))}</style>`);
  t = put(t, /\/\*early-skin\*\/[^\n]*/, `/*early-skin*/ ${skin}`);
  return put(t, /\/\*early-data\*\/[^\n]*/, `/*early-data*/ var MARKS = ${marks}, FILES = ${files};`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.join(APP, 'index.html');
  const was = fs.readFileSync(file, 'utf8');
  const next = build(was);
  if (process.argv.includes('--check')) {
    if (was !== next) { console.error('index.html の写しが古くなっています。node tools/make-early.mjs を流してください'); process.exit(1); }
    console.log('OK');
  } else if (was === next) console.log('変わりはありません');
  else { fs.writeFileSync(file, next); console.log(`app/index.html を書き直しました（${was.length} → ${next.length} 字）`); }
}
