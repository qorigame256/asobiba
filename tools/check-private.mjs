// 公開リポジトリに、この PC のユーザーフォルダの絶対パスとユーザー名が混ざっていないかを調べる（2026-12-23 本人の決定。前に1行が公開の履歴に入ったため）。
// 使い方: node tools/check-private.mjs（数秒。コミットの前に流す）
//   見るもの: Git に入っているファイルと、まだ足していないファイル（.gitignore に当たるものは除く）の中身と名前・コミットの前に積んだ中身・
//   まだ送っていないコミットの足した行とメッセージ（次のコミットで消しても、送ると履歴から読めるため）。
//   ユーザー名はその場の PC から取る（この台本には書かない）。見つけた所は、名前を伏せて場所だけを出す。
// 終了コード: 0＝無い / 1＝ある / 2＝調べられない（Git のフォルダでない など）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

// ユーザーフォルダの絶対パス: 区切りは / と \（JSON の中の \\ も）、頭は C: のほか Git Bash の /c/・WSL の /mnt/c/・Mac の /Users/ も。
// フォルダの名前が <名前>・…・%USERNAME%・$HOME のような書き方の見本なら数えない
const NAME = '([^\\\\/\\s"\'`<>|:*?…。、）」％%$*{}()]+)';
const PATHS = [
  new RegExp(`(?:[a-z]:|/mnt/[a-z]|(?<![\\w.~-])/[a-z])[\\\\/]+users[\\\\/]+${NAME}`, 'gi'),
  new RegExp(`(?<![\\w.:~/-])/Users/${NAME}`, 'g'),
];
const SHARED = new Set(['public', 'shared', 'default', 'runner']); // 人の名前でないフォルダ
// 素材の作者のパスが元から入っているもの（麻雀の牌の絵。この PC のものではない）
const ALLOW = [{ file: /^app\/img\/mj\/[^/]+\.svg$/, name: 'Fluffy' }];

const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 文の中で見つけた行の番号と種類（'path'・'name'）
export function scan(text, user, file = '') {
  const found = new Map();
  const add = (i, kind) => { const line = text.slice(0, i).split('\n').length; if (!found.has(line)) found.set(line, kind); };
  for (const re of PATHS) {
    for (const m of text.matchAll(re)) {
      if (SHARED.has(m[1].toLowerCase()) || ALLOW.some((a) => a.file.test(file) && a.name === m[1])) continue;
      add(m.index, 'path');
    }
  }
  // 短い名前はふつうの言葉に当たるので、パスだけで見る。前後に英数字が続く別の言葉（読みのローマ字など）には当てない
  if (user && user.length >= 4) for (const m of text.matchAll(new RegExp(`(?<![a-z0-9])${esc(user)}(?![a-z0-9])`, 'gi'))) add(m.index, 'name');
  return [...found].sort((a, b) => a[0] - b[0]).map(([line, kind]) => ({ line, kind }));
}

// 差分の足した行（ファイルの名前の行は中身と見分ける）
export function addedLines(diff) {
  const out = [];
  let file = '';
  let head = false;
  for (const l of diff.split('\n')) {
    if (l.startsWith('diff --git ')) { head = true; file = ''; } else if (l.startsWith('@@')) head = false;
    else if (head) { if (l.startsWith('+++ ')) file = l.replace(/^\+\+\+ (?:b\/)?/, '').trim(); } else if (l.startsWith('+')) out.push({ file, text: l.slice(1) });
  }
  return out;
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const git = (...args) => execFileSync('git', ['-c', 'core.quotepath=off', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'] });
  const list = (...args) => git(...args).split('\0').filter(Boolean);
  const user = os.userInfo().username;
  const KIND = { path: 'ユーザーフォルダの絶対パス', name: 'PC のユーザー名' };
  const bad = [];
  const look = (where, text, file) => { for (const x of scan(text, user, file)) bad.push(`${where}:${x.line}  ${KIND[x.kind]}`); };
  let files;
  try { files = [...new Set(list('ls-files', '-z', '-c', '-o', '--exclude-standard'))]; } catch { console.error('Git のフォルダではないので調べられません'); process.exit(2); }
  for (const f of files) {
    if (scan(f, user, f).length) bad.push(`${f}  ファイルの名前`);
    let buf;
    try { buf = fs.readFileSync(path.join(root, f)); } catch { continue; } // 消したばかりのファイル
    look(f, buf.toString('utf8'), f);
  }
  // コミットの前に積んだ中身（いまのファイルで消してあっても、積んだままなら入る）と、まだ送っていないコミット（origin/main が無ければ見ない）の足した行
  const added = (where, diff) => { for (const x of addedLines(diff)) if (scan(x.text, user, x.file).length) bad.push(`${where}${x.file}  足した行`); };
  added('積んだ中身の ', git('diff', '--cached', '--unified=0', '--no-color', '--no-ext-diff'));
  let ahead = [];
  try {
    ahead = git('log', '-p', '--unified=0', '--no-color', '--no-ext-diff', '--diff-merges=first-parent', '--format=%x00%h%n%an%n%ae%n%B', 'origin/main..HEAD').split('\0').slice(1);
  } catch { /* 送り先が無い */ }
  for (const c of ahead) {
    const id = c.slice(0, c.indexOf('\n'));
    const k = c.indexOf('\ndiff --git ');
    look(`コミット ${id} のメッセージ`, k < 0 ? c : c.slice(0, k));
    if (k >= 0) added(`コミット ${id} の `, c.slice(k + 1));
  }
  if (bad.length) {
    console.error(`NG  公開リポジトリに出してはいけない文字が ${bad.length} か所あります（送る前に消す。コミットの中なら、送る前にそのコミットを作り直す）`);
    for (const b of bad) console.error('  ' + b);
    process.exit(1);
  }
  console.log(`OK  ユーザーフォルダの絶対パスもユーザー名もありません（${files.length} 個のファイル・まだ送っていないコミット ${ahead.length} 個）`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
