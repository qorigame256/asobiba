// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」を 2026-12-08 に確かめた台本を、まとめて流して「OK  名前」「NG  名前」を出す。
// 使い方（プロジェクトのフォルダで）: node tools/probes/unverified-1208.mjs [名前 …]   名前を書けばその分だけ。JOBS=<数> で同時に流す数（既定 3）。
//   壊す確認（tools/break-plans/unverified-1208.json）もこれを流す。終了コード: 0＝全部 OK / 2＝NG がある。
// 1つずつの中身は、play-shot.mjs 用が tools/probes/unverified-1208.steps.mjs、play-two.mjs 用が --script のファイルの先頭。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(os.tmpdir(), 'unverified-1208', new Date().toISOString().replace(/[:.]/g, '-'));
const steps = path.join(out, 'steps');
fs.mkdirSync(steps, { recursive: true });
const shot = (game, file, ...more) => ['tools/play-shot.mjs', game, '--steps', path.join(steps, file), ...more];
const two = (game, script, ...more) => ['tools/play-two.mjs', game, '--script', script, ...more];
const CHECKS = {
  'shio-undo': shot('shio', 'shio-undo.json', '--timeout', '150'),
  'akari-end': shot('akari', 'akari-end.json', '--rule', 'hide=true', '--timeout', '200'),
  'akari-give': shot('akari', 'akari-give.json', '--rule', 'hide=true', '--timeout', '200'),
  'watch-again-left': two('tictactoe', 'tools/probes/watch-again-left.mjs', '--no-start'),
  'vote-remark': two('tictactoe', 'tools/probes/vote-remark.mjs', '--no-start'),
  seesaw3: shot('seesaw', 'seesaw3.json', '--rule', 'games=3'),
  seesaw5: shot('seesaw', 'seesaw5.json', '--rule', 'games=5'),
  darts: shot('darts', 'darts.json'),
  kioku: shot('kioku', 'kioku.json'),
  suretsu: shot('suretsu', 'suretsu.json'),
  'board-back': shot('reversi', 'board-back.json', '--size', '390x640'),
  'danmaku-noround': shot('danmaku', 'danmaku-noround.json'),
  'sumo-noround': two('sumo', 'tools/probes/sumo-noround.mjs'),
  'rejoin-history': two('tictactoe', 'tools/probes/rejoin-history.mjs'),
  'react-calm': two('tictactoe', 'tools/probes/react-calm.mjs'),
  'tamebeam-tie': shot('tamebeam', 'tamebeam-tie.json', '--cpus', '3', '--timeout', '900'),
};

const want = process.argv.slice(2);
for (const n of want) if (!CHECKS[n]) { console.error(`知らない名前です: ${n}（${Object.keys(CHECKS).join(' ')}）`); process.exit(1); }
const names = want.length ? want : Object.keys(CHECKS);
const gen = spawn(process.execPath, ['tools/probes/unverified-1208.steps.mjs', steps], { cwd: ROOT, stdio: 'inherit' });
if (await new Promise((r) => gen.on('exit', r)) !== 0) { console.error('操作の JSON を書き出せませんでした'); process.exit(2); }

const run = (name) => new Promise((done) => {
  const dir = path.join(out, name);
  const p = spawn(process.execPath, [...CHECKS[name], '--out', dir], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  p.stdout.on('data', (d) => { log += d; });
  p.stderr.on('data', (d) => { log += d; });
  p.on('exit', (code) => {
    fs.writeFileSync(path.join(out, name + '.log'), log);
    console.log(`${code === 0 ? 'OK' : 'NG'}  ${name}`);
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
process.exit(bad ? 2 : 0);
