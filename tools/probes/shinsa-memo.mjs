// 審査に出す材料（docs/審査に出す材料.md）の長さと、審査メモに書いた画面の字の確認（node tools/probes/shinsa-memo.mjs。1秒ほど・画面なし。test-logic.mjs からも流れる）。
//   長さ: App Store Connect に貼る文が、欄ごとの上限に収まっているか。上限の数え方は App Store Connect のヘルプ「Platform version information」の原文（2026-12-24 に読んだ）:
//     審査メモ（Notes）は 4000 バイト・キーワードは 100 バイト（日本語は1字3バイト）、宣伝文は 170 字・説明文は 4000 字。
//     審査メモの改行は2バイトと数える（貼った画面が改行を1バイトと2バイトのどちらで数えるかは未確認なので、多い側で見る）。
//   字: 審査メモの中の日本語（ボタンや見出しの名前）が、いまのアプリの画面を作るコードにあるか。画面の名前を変えたのにメモが古いままだと、審査の人がボタンを見つけられない
//     （12-18 に見出しを「📅 ○曜日の遊び」へ変えたあとも、メモは 12-24 まで「今日の遊び」のままだった）。その場所に出ているかは tools/probes/unlock-shots.mjs --only shinsa が画面で見る。
import fs from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, root), 'utf8').replace(/\r\n/g, '\n');
const doc = read('docs/審査に出す材料.md');

let bad = 0;
const check = (name, ok, detail) => { if (!ok) bad++; console.log(`${ok ? 'OK' : 'NG'} ${name}: ${detail}`); };

// 「<見出し>」のすぐ下の囲み（``` から ``` まで）
const block = (head) => {
  const from = doc.indexOf('```\n', doc.indexOf(head)) + 4;
  return doc.indexOf(head) < 0 ? '' : doc.slice(from, doc.indexOf('\n```', from));
};
const cell = (name) => doc.match(new RegExp(`^\\| ${name} \\| ([^|]+) \\|`, 'm'))?.[1].trim() ?? '';
const within = (name, text, size, max, unit) => check(name, size > 0 && size <= max && text.length > 0, `${size}${unit}（上限 ${max}${unit}）`);

const memo = block('\n- メモ（Notes）');
within('審査メモ', memo, Buffer.byteLength(memo) + (memo.match(/\n/g) ?? []).length, 4000, 'バイト');
const words = block('\nキーワード（');
within('キーワード', words, Buffer.byteLength(words), 100, 'バイト');
for (const [name, text, max] of [['名前', cell('名前'), 30], ['サブタイトル', cell('サブタイトル'), 30], ['宣伝文', block('\n宣伝文（'), 170], ['説明文', block('\n説明文（'), 4000]]) within(name, text, text.length, max, '字');

// アプリ内課金の名前（2〜30字）と説明（45字まで）
const goods = [...doc.matchAll(/^\| io\.github\.qorigame256\.asobiba\.([\w.]+) \| ([^|]+) \| ([^|]+) \| [\d,]+円 \|/gm)].map((m) => [m[1], m[2].trim(), m[3].trim()]);
const long = goods.filter(([, name, about]) => name.length < 2 || name.length > 30 || about.length > 45).map(([id]) => id);
check('アプリ内課金', goods.length === 10 && !long.length, `${goods.length}個。長さが合わないもの: ${long.join('・') || 'なし'}`);

// 審査メモの日本語の続き（記号・数字・絵文字で切る）が、画面を作るコード（コメントを除く）・ゲームの名前・詳細設定の名前のどこかにあるか
const code = (text) => text.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/(^|\s)\/\/.*$/gm, '');
const { GAMES } = await import(new URL('app/js/games/index.js', root));
const screen = [code(read('app/index.html')), code(read('app/js/main.js')), ...Object.values(GAMES).flatMap((g) => [g.name, ...(g.settings ?? []).map((s) => s.label)])].join('\n');
const names = [...new Set(memo.match(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}ー々・]+/gu) ?? [])].filter((w) => /[^・]/.test(w)); // 「・」では切らない（切ると、名前の一部がほかの所にあるだけで通る）
const gone = names.filter((w) => !screen.includes(w));
check('画面の字', names.length > 20 && !gone.length, `${names.length}個。いまの画面に無いもの: ${gone.join('・') || 'なし'}`);

console.log(bad ? `NG が ${bad} 件` : 'SHINSA OK');
process.exitCode = bad ? 1 : 0;
