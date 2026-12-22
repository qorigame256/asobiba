#!/usr/bin/env node
// run-checks.mjs の確かめを壊す確認（共通ルールの break-check.js）を、壊し方ごとに「狙いの確かめだけ」に絞って、いくつも同時に流す（2026-12-22）。
// break-check.js は1つの計画の中で毎回 CHECK_ONLY の全部を流すので、確かめが多い計画では、狙いと関係のない確かめを待つ時間が長かった。
// 使い方（プロジェクトのフォルダで）: node tools/break-each.mjs <計画.json …> [--only <壊し方の名前の一部,…>] [--jobs <同時に流す数。既定 4>]
//   計画は break-check.js と同じ形で、どの壊し方にも expect を書く。env の CHECK_ONLY は、この台本が壊し方ごとに expect の名前へ替える。
//   判定（落ちた・見逃し・空振り）と、壊す前に合格することの確かめは break-check.js がそのまま行う。
// 終了コード: 0＝全部「落ちた」/ 2＝それ以外がある / 1＝使い方の誤り。くわしい結果は一時フォルダに残し、だめだった物の場所を出す。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'break-check.js');
const plans = [];
let only = null, jobs = 4;
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--only') only = process.argv[++i].split(',');
  else if (a === '--jobs') jobs = Number(process.argv[++i]);
  else plans.push(a);
}
if (!plans.length || !(jobs >= 1)) { console.error('使い方: node tools/break-each.mjs <計画.json …> [--only <名前の一部,…>] [--jobs <数>]'); process.exit(1); }
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'break-each-'));
const queue = [];
for (const file of plans) {
  const plan = JSON.parse(fs.readFileSync(file, 'utf8')), root = path.resolve(path.dirname(file), plan.root ?? '.');
  for (const b of plan.breaks) {
    if (only && !only.some((x) => b.name.includes(x))) continue;
    if (!b.expect?.length) { console.error(`expect がありません: ${b.name}`); process.exit(1); }
    const f = path.join(out, `${queue.length}.json`);
    fs.writeFileSync(f, JSON.stringify({ ...plan, root, env: { ...plan.env, CHECK_ONLY: b.expect.join(',') }, breaks: [b] }));
    queue.push({ name: b.name, expect: b.expect, f });
  }
}
const total = queue.length;
let bad = 0;
const one = (x) => new Promise((resolve) => {
  const c = spawn(process.execPath, [TOOL, x.f, '--parallel', '1', '--out', x.f + '.txt'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  c.stdout.on('data', (d) => { log += d; });
  c.stderr.on('data', (d) => { log += d; });
  c.on('close', (code) => {
    fs.writeFileSync(x.f + '.log', log);
    if (code) bad++;
    console.log(`${code ? 'だめ' : '落ちた'}  ${x.name}（${x.expect.join('・')}）${code ? `\n      ログ: ${(x.f + '.log').replaceAll('\\', '/')}` : ''}`);
    resolve();
  });
});
await Promise.all(Array.from({ length: Math.min(jobs, total) }, async () => { while (queue.length) await one(queue.shift()); }));
console.log(`まとめ: 落ちた ${total - bad} / ${total}`);
process.exit(bad ? 2 : 0);
