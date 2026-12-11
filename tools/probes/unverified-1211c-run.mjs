// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」を 2026-12-11 の3回目に確かめた台本（tools/probes/unverified-1211c.mjs）を、まとめて流して「OK  名前」「NG  名前」を出す。
// 使い方（プロジェクトのフォルダで）: node tools/probes/unverified-1211c-run.mjs [名前 …]   名前を書けばその分だけ。JOBS=<数> で同時に流す数（既定 2）。
//   壊す確認（tools/break-plans/unverified-1211c.json）もこれを流す。UNV_ONLY=<名前,…> で、その中のものだけ流す。終了コード: 0＝全部 OK / 2＝NG がある。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(os.tmpdir(), 'unverified-1211c', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(out, { recursive: true });
const two = (game, more) => ['tools/play-two.mjs', game, '--script', 'tools/probes/unverified-1211c.mjs', ...more];
const CHECKS = {
  'jinro-same': two('jinro', ['--cpus', '2', '--no-start', '--timeout', '200']),
  'umi-hand': two('umigame', ['--no-start', '--timeout', '200']),
  'poker-ok': two('poker', ['--no-start', '--timeout', '200']),
  'pos-danmaku': two('danmaku', ['--rule', 'level=easy', '--rule', 'lives=3', '--no-start', '--timeout', '200']),
  'pos-tamaire': two('tamaire', ['--no-start', '--timeout', '200']),
  'doubt-limit': two('doubt', ['--cpus', '2', '--no-start', '--timeout', '200']),
  'ww-seven': two('wordwolf', ['--guests', '6', '--rule', 'wolves=2', '--no-start', '--timeout', '260']),
  'tsuna-two': two('tsuna', ['--rule', 'weight=heavy', '--no-start', '--timeout', '200']),
  'isu-two': two('isutori', ['--cpus', '1', '--no-start', '--timeout', '200']),
  'make10-keys': two('make10', ['--guests', '0', '--no-start', '--timeout', '150']),
  'yacht-gold': two('yacht', ['--no-start', '--timeout', '150']),
  'rejoin-dev': two('babanuki', ['--cpus', '3', '--no-start', '--timeout', '260']),
};
const want = process.argv.slice(2);
for (const n of want) if (!CHECKS[n]) { console.error(`知らない名前です: ${n}（${Object.keys(CHECKS).join(' ')}）`); process.exit(1); }
const only = process.env.UNV_ONLY ? process.env.UNV_ONLY.split(',') : null;
const names = (want.length ? want : Object.keys(CHECKS)).filter((n) => !only || only.includes(n));

const run = (name) => new Promise((resolve) => {
  const args = [...CHECKS[name], '--out', path.join(out, name)];
  const ch = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, UNV_CHECK: name } });
  let log = '';
  ch.stdout.on('data', (d) => { log += d; });
  ch.stderr.on('data', (d) => { log += d; });
  ch.on('close', (code) => {
    fs.writeFileSync(path.join(out, name + '.log'), log);
    console.log(`${code === 0 ? 'OK' : 'NG'}  ${name}`);
    if (code !== 0) console.log(log.split('\n').filter((l) => /^NG|理由/.test(l)).slice(0, 6).map((l) => '      ' + l).join('\n'));
    resolve(code === 0);
  });
});
const jobs = Math.max(1, Number(process.env.JOBS) || 2);
const queue = names.slice();
const results = [];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) results.push(await run(queue.shift())); }));
console.log(`ログ: ${out.replaceAll('\\', '/')}`);
process.exit(results.every(Boolean) ? 0 : 2);
