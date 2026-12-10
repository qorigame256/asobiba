// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-11 に確かめた台本（局面を作って描かせるページ unverified-1211-view.html）を
// まとめて流して「OK  名前」「NG  名前」を出す。中身は tools/probes/unverified-1211-page.mjs の先頭。
// 使い方（プロジェクトのフォルダで）: node tools/probes/unverified-1211.mjs [名前 …]   名前を書けばその分だけ。JOBS=<数> で同時に流す数（既定 3）。
//   壊す確認は tools/break-plans/unverified-1211.json。終了コード: 0＝全部 OK / 2＝NG がある。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(os.tmpdir(), 'unverified-1211', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(out, { recursive: true });
const NAMES = ['mj-kuitan', 'mj-waits', 'mj-waits-sel', 'mj-five-river', 'df-bomb8'];
const want = process.argv.slice(2);
for (const n of want) if (!NAMES.includes(n)) { console.error(`知らない名前です: ${n}（${NAMES.join(' ')}）`); process.exit(1); }
const names = want.length ? want : NAMES;

const run = (name) => new Promise((done) => {
  const dir = path.join(out, name);
  const p = spawn(process.execPath, ['tools/probes/unverified-1203-view.mjs', '--page', 'unverified-1211-view.html', '--run', name, '--out', dir], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  p.stdout.on('data', (d) => { log += d; });
  p.stderr.on('data', (d) => { log += d; });
  p.on('exit', (code) => {
    fs.writeFileSync(path.join(out, name + '.log'), log);
    console.log(`${code === 0 ? 'OK' : 'NG'}  ${name}`); // 名前のあとは空白で区切る（壊す確認の failPattern が名前だけを拾うように）
    done(code === 0);
  });
});
const jobs = Math.max(1, Number(process.env.JOBS) || 3);
const queue = [...names];
const results = [];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) results.push(await run(queue.shift())); }));
console.log(`記録: ${out}`);
const bad = results.filter((v) => !v).length;
console.log(bad ? `NG ${bad} / ${results.length}` : `ALL OK ${results.length}`);
process.exitCode = bad ? 2 : 0;
