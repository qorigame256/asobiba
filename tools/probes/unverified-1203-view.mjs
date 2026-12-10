// tools/probes/unverified-1203-view.html を画面に出さないブラウザで開き、手で作った局面の確かめ（中身は unverified-1203-page.mjs の先頭）を1つ流す。
// 使い方（プロジェクトのフォルダで）: node tools/probes/unverified-1203-view.mjs --run <名前> [--out <フォルダ>] [--page <tools/probes の中のページ。既定 unverified-1203-view.html>]
//   確認用サーバー（tools/serve.js）でプロジェクトのフォルダを出す（app/ の外のページなので）。絵 view.png と result.json を --out に書く。
//   終了コード: headless-shot.js のもの（0＝見立てどおり / 2＝NG か時間切れ）。まとめて流すのは tools/probes/unverified-1203.mjs。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, fail, startServer } from '../play-common.mjs';

const args = process.argv.slice(2);
const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const name = get('--run');
if (!name) fail('使い方: node tools/probes/unverified-1203-view.mjs --run <名前> [--out <フォルダ>]');
const HS = process.env.HEADLESS_SHOT || path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'headless-shot.js');
if (!fs.existsSync(HS)) fail(`headless-shot.js がありません: ${HS}`);
const { base, stop } = await startServer(ROOT);
const done = "new Promise((ok) => { const t0 = Date.now(); const f = () => (window.__done || Date.now() - t0 > 9000 ? ok(!!window.__done) : setTimeout(f, 200)); f(); })";
const steps = [
  { wait: 500 },
  { eval: done, as: 'w1' },
  { eval: done, as: 'w2' },
  { shot: 'view' },
  { eval: "(() => { if (!window.__done) throw new Error('NG 終わらなかった'); if (window.__error) throw new Error(window.__error); return window.__result; })()", as: 'result' },
];
const stepsFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'uv1203-')), 'steps.json');
fs.writeFileSync(stepsFile, JSON.stringify(steps));
const page = get('--page') || 'unverified-1203-view.html'; // 2026-12-11 から、ほかの日の同じ形のページ（unverified-1211-view.html など）も開ける
const hsArgs = [HS, `${base}tools/probes/${page}?case=${encodeURIComponent(name)}`, '--steps', stepsFile, '--timeout', '60'];
const out = get('--out');
if (out) hsArgs.push('--out', out);
const child = spawn(process.execPath, hsArgs, { stdio: 'inherit' });
child.on('exit', (code) => { stop(); process.exit(code ?? 2); });
