// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」を 2026-12-11 の4回目に確かめた台本（tools/probes/unverified-1211d.mjs）を、まとめて流して「OK  名前」「NG  名前」を出す。
// 使い方（プロジェクトのフォルダで）: node tools/probes/unverified-1211d-run.mjs [名前 …]   名前を書けばその分だけ。JOBS=<数> で同時に流す数（既定 2）。
//   壊す確認（tools/break-plans/unverified-1211d.json）もこれを流す。UNV_ONLY=<名前,…> で、その中のものだけ流す。終了コード: 0＝全部 OK / 2＝NG がある。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(os.tmpdir(), 'unverified-1211d', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(out, { recursive: true });
const two = (game, more) => ['tools/play-two.mjs', game, '--script', 'tools/probes/unverified-1211d.mjs', ...more];
// 人2人（と、足りない分の CPU）で始める。auto-<id> の <id> がゲーム。MORE はゲームごとに足す引数（都道府県タッチは「速さのおまけ」ありで、2台の速さを比べる）
// 対局が長いゲームは、問題の数・時間をいちばん短い設定にする（2台の届き方を見るのには足りるため）
const MORE = {
  todofuken: ['--rule', 'fast=true'], oogiri: ['--guests', '2'],
  tsunagi: ['--rule', 'size=5', '--rule', 'rounds=1'], jigsaw: ['--rule', 'size=3', '--rule', 'rounds=1'], kachikan: ['--rule', 'lives=1'],
  hitofude: ['--rule', 'rounds=1'], make10: ['--rule', 'rounds=5', '--rule', 'time=30'], ishin: ['--rule', 'rounds=5', '--rule', 'time=20'],
};
// 決着までが150秒を超えるゲームの上限（秒。UNV_MAXS で台本へ渡す）。ことばさがしは CPU と同じ考え方だと1語に7〜20秒かかり、3回で約3分
const LONG = { kotoba: 330, narabe: 330, nearpin: 300, tokei: 240, kachikan: 330 };
const CHECKS = Object.fromEntries([
  'kaburi', 'anzan', 'golf', 'numtouch', 'mannaka', 'oxquiz', 'kotoba', 'fukuwarai', 'nawa', 'darts', 'amida', 'narabe', 'kingyo', 'tower', 'fusen', 'kage', 'hane', 'tsunagi', 'kachikan', 'nearpin', 'kanjiplus', 'jigsaw', 'hitofude', 'make10', 'ishin',
  'oogiri', 'hanabi', 'somen', 'kirigami', 'iromizu', 'heitai', 'oni', 'race', 'katachi', 'rhythm', 'todofuken', 'meoshi', 'tokei', 'tenbin',
].map((id) => [`auto-${id}`, two(id, [...(MORE[id] ?? []), '--no-start', '--timeout', String((LONG[id] ?? 150) + 90)])]));
const want = process.argv.slice(2);
for (const n of want) if (!CHECKS[n]) { console.error(`知らない名前です: ${n}（${Object.keys(CHECKS).join(' ')}）`); process.exit(1); }
const only = process.env.UNV_ONLY ? process.env.UNV_ONLY.split(',') : null;
const names = (want.length ? want : Object.keys(CHECKS)).filter((n) => !only || only.includes(n));

const run = (name) => new Promise((resolve) => {
  const args = [...CHECKS[name], '--out', path.join(out, name)];
  const id = name.replace(/^auto-/, '');
  const ch = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, UNV_CHECK: name, ...(LONG[id] ? { UNV_MAXS: String(LONG[id]) } : {}) } });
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
