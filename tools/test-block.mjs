// 検査の台本のうち、1つのまとまりだけを流す（全部を流すと1〜3分かかるため。作業の途中と、壊す確認で使う。コミットの前は全部を流す）。
// 使い方: node tools/test-block.mjs <logic|shogi> <まとまりの上のコメントの頭>
//   例: node tools/test-block.mjs logic "ビリヤード:" ／ node tools/test-block.mjs shogi "王手将棋（"
// 「// <頭>」で始まる行から、行の頭の「}」までを切り出し、その台本の初めの準備だけを付けて流す。前のまとまりの変数を使うまとまりは流せない（エラーになる）。
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const [which, head] = process.argv.slice(2);
const file = { logic: 'test-logic.mjs', shogi: 'test-shogi.mjs' }[which];
if (!file || !head) { console.log('使い方: node tools/test-block.mjs <logic|shogi> <まとまりの上のコメントの頭>'); process.exit(1); }
const lines = readFileSync(new URL(file, import.meta.url), 'utf8').split(/\r?\n/);
const at = lines.map((l, i) => (l.startsWith(`// ${head}`) ? i : -1)).filter((i) => i >= 0);
if (at.length !== 1) { console.log(`「// ${head}」で始まる行が ${at.length} 件（1件のはず）`); process.exit(1); }
const end = lines.indexOf('}', at[0]);
const pre = which === 'shogi'
  ? lines.slice(0, lines.findIndex((l) => l.startsWith('// 1. ')))
  : ["import assert from 'node:assert/strict';", "import { GAMES } from '../app/js/games/index.js';", 'const quick = (full, light) => light;'];
const post = which === 'shogi' ? ["console.log(failed ? `${failed} 件の失敗` : 'BLOCK OK');", 'process.exit(failed ? 1 : 0);'] : ["console.log('BLOCK OK');"];
const tmp = new URL(`block-${process.pid}.tmp.mjs`, import.meta.url);
writeFileSync(tmp, [...pre, ...lines.slice(at[0], end + 1), ...post].join('\n'));
let code = 1;
try { code = spawnSync(process.execPath, [tmp.pathname.replace(/^\/([A-Za-z]:)/, '$1').split('/').map(decodeURIComponent).join('/')], { stdio: 'inherit' }).status ?? 1; } finally { rmSync(tmp, { force: true }); }
process.exit(code);
