#!/usr/bin/env node
// 何本もの確かめの台本（tools/probe-kit.mjs の形）を、確かめの名前ごとに別の run-checks.mjs に分けて、同時に N 本まで流す（2027-01-02）。
// run-checks.mjs は1つの台本の中だけを並べて流すので、コミットの前に台本を何十本も流すとき、台本の終わりごとに空きができて長くかかった（一時フォルダに書き捨てた台本を2回使ったので、ここに置いた）。
//
// 使い方（プロジェクトのフォルダで）: node tools/pool-checks.mjs <同時の数> <結果の TSV> <台本[:名前,名前…|:!外す名前,…]> …
//   台本の並びをファイルに書いて @<ファイル> と渡してもよい（空白か改行で区切る。# から行の終わりまでは読まない）。
//   環境変数: DRY=1 流さずに、測ってある時間と一緒に並べる ／ SKIP=<前の結果の TSV> そこで OK だった物は流さない（直したあと、だめだった分だけを流し直すとき）
//   結果の TSV は「OK・NG・上限・終了<番号> ／ 台本 ／ 名前 ／ ログの場所」。長いもの（tools/out/check-times.json の時間）から先に流す。
//   同時の数は5まで（probe-kit.mjs の先頭の「まとめて流すとき」）。1分より長いので、共通の heavy-queue.js か mem-limit.js を通す。
// 終了コード: 0＝全部 OK / 2＝それ以外がある / 1＝使い方の誤り。
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [N, OUT, ...args] = process.argv.slice(2);
const specs = args.flatMap((a) => (a.startsWith('@') ? fs.readFileSync(a.slice(1), 'utf8').replace(/#.*$/gm, '').split(/\s+/).filter(Boolean) : [a]));
if (!(Number(N) >= 1) || !OUT || !specs.length) { console.error('使い方: node tools/pool-checks.mjs <同時の数> <結果の TSV> <台本[:名前,…|:!外す名前,…] か @一覧のファイル> …'); process.exit(1); }
const times = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/out/check-times.json'), 'utf8')); } catch { return {}; } })();
const jobs = [];
for (const s of specs) {
  const i = s.indexOf(':', 3), file = i < 0 ? s : s.slice(0, i), sel = i < 0 ? '' : s.slice(i + 1); // 3文字目から探すのは、C:/ の : を区切りと見ないため
  const { checks } = await import(pathToFileURL(path.resolve(file)).href);
  let names = Object.keys(checks);
  const want = sel.replace(/^!/, '').split(',').filter(Boolean), none = want.filter((n) => !names.includes(n));
  if (none.length) { console.error(`確かめがありません: ${file} の ${none.join('・')}`); process.exit(1); }
  if (want.length) names = names.filter((n) => want.includes(n) !== sel.startsWith('!'));
  for (const n of names) jobs.push({ file, n, t: Math.max(20, ...(times[`${file}:${n}`] ?? [30])) });
}
if (process.env.SKIP) {
  const ok = new Set(fs.readFileSync(process.env.SKIP, 'utf8').split('\n').map((l) => l.split('\t')).filter((l) => l[0] === 'OK').map((l) => `${l[1]}\t${l[2]}`)), all = jobs.length;
  for (let i = jobs.length; i--;) if (ok.has(`${path.basename(jobs[i].file)}\t${jobs[i].n}`)) jobs.splice(i, 1);
  console.log(`前の回で OK だった ${all - jobs.length}本は流さない`);
}
jobs.sort((a, b) => b.t - a.t);
console.log(`${jobs.length}本を ${N} 本ずつ（1本ずつの時間の合計 ${Math.round(jobs.reduce((a, x) => a + x.t, 0) / 60)}分）`);
if (process.env.DRY) { for (const j of jobs) console.log(String(Math.round(j.t)).padStart(5), path.basename(j.file), j.n); process.exit(0); }
fs.writeFileSync(OUT, '');
const count = {}, t0 = Date.now();
let k = 0;
const one = (j) => new Promise((done) => {
  const c = spawn(process.execPath, [path.join(ROOT, 'tools/run-checks.mjs'), j.file, j.n], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  c.stdout.on('data', (d) => (log += d));
  c.stderr.on('data', (d) => (log += d));
  c.on('close', (code) => {
    const r = code === 0 ? 'OK' : log.match(/^(NG|上限)  /m)?.[1] ?? `終了${code}`;
    count[r] = (count[r] ?? 0) + 1;
    fs.appendFileSync(OUT, `${r}\t${path.basename(j.file)}\t${j.n}\t${(log.match(/ログ: (.*)/) ?? [])[1] ?? ''}\n`);
    if (r !== 'OK') console.log(`${r}  ${path.basename(j.file)} ${j.n}\n${log.split('\n').filter((l) => /NG|上限|理由|rror/.test(l)).slice(0, 4).map((l) => '     ' + l.slice(0, 260)).join('\n')}`);
    done();
  });
});
await Promise.all(Array.from({ length: Number(N) }, async () => { while (k < jobs.length) await one(jobs[k++]); }));
console.log(`まとめ: ${Object.entries(count).map(([a, b]) => `${a} ${b}`).join('・')}（全 ${jobs.length}本・${Math.round((Date.now() - t0) / 60000)}分）`);
process.exitCode = jobs.length && count.OK !== jobs.length ? 2 : 0;
