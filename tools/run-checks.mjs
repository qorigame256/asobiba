#!/usr/bin/env node
// play-two.mjs の確かめの台本（tools/probe-kit.mjs の形。export const checks と export default kit(…)）を、まとめて流して「OK／NG／上限  名前」を出す（2026-12-12）。
// 日付ごとに作っていた tools/probes/unverified-*-run.mjs の代わり。時間の上限を、測った時間から決める（決め打ちの上限で、長いゲームが打ち切られて流し直しになっていたため）。
//
// 使い方（プロジェクトのフォルダで）: node tools/run-checks.mjs <台本.mjs> [名前 …]
//   名前を書けばその分だけ。環境変数:
//     JOBS=<数>          同時に流す数（既定 2）
//     CHECK_ONLY=<名前,…> その中のものだけ（壊す確認の計画の env で、組ごとに関係する確かめだけ流すとき）
//     CHECK_TIMES=<ファイル> 測った時間の置き場所（既定 tools/out/check-times.json。Git に入れない）。壊す確認は写しで流すので、計画の env で本体の側を指す
//     CHECK_RECORD=0     測った時間を書き足さない（壊す確認で、壊した版の時間を混ぜないため）
//
// 時間の上限の決め方:
//   まだ測っていない確かめ（初回）は、ほかと重ねずに1本ずつ先に流し、上限は checks の max（秒。既定 600）。かかった時間を書き留める。
//   測ってある確かめは、書き留めた中でいちばん長い時間の2倍（60〜max 秒）を上限にして、JOBS 本ずつ同時に流す。
//   上限で打ち切られた確かめ（「上限」）は、最後にほかと重ねずに1回だけ、上限を2倍（max まで）にして流し直す。流し直しても打ち切られたら「上限」のまま。
//   play-two.mjs の --timeout と台本の timeLeft() の両方にこの上限が入る（台本の中の繰り返しも同じ上限で止まる）。
// 「上限」は NG と分けて数える（台本の上限で打ち切っただけで、ゲームが悪いとは限らない）。NG のときは理由の行を出す。
// 終了コード: 0＝全部 OK / 2＝NG か上限がある / 1＝使い方の誤り。ログは一時フォルダに残し、場所を最後に出す。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [scriptArg, ...want] = process.argv.slice(2);
if (!scriptArg) { console.error('使い方: node tools/run-checks.mjs <台本.mjs> [名前 …]（くわしくはこの台本の冒頭）'); process.exit(1); }
const script = path.resolve(scriptArg);
if (!fs.existsSync(script)) { console.error(`台本がありません: ${scriptArg}`); process.exit(1); }
const mod = await import(pathToFileURL(script).href);
const CHECKS = mod.checks;
if (!CHECKS || typeof CHECKS !== 'object') { console.error('台本に export const checks = { 名前: { game, args, max } } がありません'); process.exit(1); }
for (const n of want) if (!CHECKS[n]) { console.error(`知らない名前です: ${n}（${Object.keys(CHECKS).join(' ')}）`); process.exit(1); }
const only = process.env.CHECK_ONLY ? process.env.CHECK_ONLY.split(',') : null;
const names = (want.length ? want : Object.keys(CHECKS)).filter((n) => !only || only.includes(n));
const rel = path.relative(ROOT, script).replaceAll('\\', '/');

// ---------- 測った時間 ----------
const timesFile = path.resolve(process.env.CHECK_TIMES ?? path.join(ROOT, 'tools', 'out', 'check-times.json'));
const record = process.env.CHECK_RECORD !== '0';
let times = {};
try { times = JSON.parse(fs.readFileSync(timesFile, 'utf8')); } catch { /* まだ無い */ }
const keyOf = (n) => `${rel}:${n}`;
const maxOf = (n) => CHECKS[n].max ?? 600;
const measured = (n) => (times[keyOf(n)]?.length ? Math.max(...times[keyOf(n)]) : null);
const limitOf = (n) => { const m = measured(n); return m === null ? maxOf(n) : Math.min(maxOf(n), Math.max(60, Math.ceil(m * 2))); };
const note = (n, secs) => {
  if (!record) return;
  // 書く直前に読み直す（同時に流している別の run-checks.mjs の書き足しを消さないため）
  try { times = JSON.parse(fs.readFileSync(timesFile, 'utf8')); } catch { /* まだ無い */ }
  times[keyOf(n)] = [...(times[keyOf(n)] ?? []), secs].slice(-5);
  fs.mkdirSync(path.dirname(timesFile), { recursive: true });
  fs.writeFileSync(timesFile, JSON.stringify(times, null, 1));
};

// ---------- 1本流す ----------
const out = path.join(os.tmpdir(), 'run-checks', path.basename(script, '.mjs'), new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(out, { recursive: true });
const run = (n, limit, tag = '') => new Promise((resolve) => {
  const c = CHECKS[n];
  const args = ['tools/play-two.mjs', c.game, '--script', script, ...(c.args ?? [])];
  if (!args.includes('--no-start')) args.push('--no-start');
  args.push('--timeout', String(limit), '--out', path.join(out, n + tag));
  const t0 = Date.now();
  const ch = spawn(process.execPath, args, { cwd: ROOT, env: { ...process.env, ...(c.env ?? {}), PROBE_CHECK: n, CHECK_LIMIT_S: String(limit) } });
  let log = '';
  ch.stdout.on('data', (d) => { log += d; });
  ch.stderr.on('data', (d) => { log += d; });
  ch.on('close', (code) => {
    const secs = Math.round((Date.now() - t0) / 1000);
    fs.writeFileSync(path.join(out, n + tag + '.log'), log);
    const lines = log.split('\n');
    const ng = code !== 0 && lines.some((l) => /^NG  /.test(l));
    const capped = code !== 0 && !ng && (lines.some((l) => /^上限  /.test(l)) || /全体の上限（\d+ 秒）を超えた|理由: Error: 上限: /.test(log));
    const kind = code === 0 ? 'OK' : ng ? 'NG' : capped ? '上限' : 'NG';
    const was = measured(n);
    if (kind === 'OK') note(n, secs);
    console.log(`${kind}  ${n}${tag ? `（流し直し）` : ''}　${secs}秒／上限 ${limit}秒${was === null ? '（初回）' : `（いままでの最長 ${was}秒）`}`);
    if (kind === 'NG') console.log(lines.filter((l) => /^NG  |^ {6}\S|理由/.test(l)).slice(0, 8).map((l) => '      ' + l.slice(0, 400)).join('\n'));
    if (kind === '上限') console.log(lines.filter((l) => /^上限  |理由/.test(l)).slice(0, 3).map((l) => '      ' + l.slice(0, 300)).join('\n'));
    resolve(kind);
  });
});

// ---------- 流す順 ----------
const first = names.filter((n) => measured(n) === null);
const known = names.filter((n) => measured(n) !== null);
const res = {};
for (const n of first) res[n] = await run(n, limitOf(n)); // 初回は重ねずに1本ずつ（重ねると遅くなり、測った時間が膨らむ・上限に当たるため）
const jobs = Math.max(1, Number(process.env.JOBS) || 2);
const queue = known.slice();
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) { const n = queue.shift(); res[n] = await run(n, limitOf(n)); } }));
for (const n of names.filter((x) => res[x] === '上限')) {
  const lim = Math.min(maxOf(n), limitOf(n) * 2);
  // 初回の分は、もう重ねずに max で流してあるので、上限を延ばせるときだけ流し直す
  if (!first.includes(n) || lim > limitOf(n)) res[n] = await run(n, lim, '-2');
}
const count = (k) => names.filter((n) => res[n] === k).length;
console.log(`まとめ: OK ${count('OK')}・NG ${count('NG')}・上限 ${count('上限')}（全 ${names.length}本）`);
console.log(`ログ: ${out.replaceAll('\\', '/')}`);
process.exit(names.every((n) => res[n] === 'OK') ? 0 : 2);
