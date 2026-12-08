// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-03 午後と 2026-12-04 の Codex の点検の直しを 2026-12-08 に確かめた台本を、
// まとめて流して「OK  名前」「NG  名前」を出す。
// 使い方（プロジェクトのフォルダで）: node tools/probes/unverified-1203.mjs [名前 …]   名前を書けばその分だけ。JOBS=<数> で同時に流す数（既定 3）。
//   壊す確認（tools/break-plans/unverified-1203.json）もこれを流す（--marked。下の marked の上）。終了コード: 0＝全部 OK / 2＝NG がある。
// 1つずつの中身は、play-shot.mjs 用が tools/probes/unverified-1203.steps.mjs、手で作った局面のページが tools/probes/unverified-1203-view.mjs、
// play-two.mjs 用が --script のファイルの先頭。
// 早送りの2つ（ff-cloth・ff-wanage）は、席順のくじで自分が最後に打つ並びになると CPU だけの間が無い（SKIP）。そのときは3回まで流し直す。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(os.tmpdir(), 'unverified-1203', new Date().toISOString().replace(/[:.]/g, '-'));
const steps = path.join(out, 'steps');
fs.mkdirSync(steps, { recursive: true });
const shot = (game, file, ...more) => ['tools/play-shot.mjs', game, '--steps', path.join(steps, file), ...more];
const two = (game, script, ...more) => ['tools/play-two.mjs', game, '--script', script, ...more];
const view = (name) => ['tools/probes/unverified-1203-view.mjs', '--run', name];
const CHECKS = {
  'hold-dots': shot('dots', 'hold-dots.json', '--local'),
  'hold-akari': shot('akari', 'hold-akari.json', '--local', '--timeout', '200'),
  'hold-shio': shot('shio', 'hold-shio.json', '--local', '--timeout', '200'),
  'hold-kousen': shot('kousen', 'hold-kousen.json', '--local', '--timeout', '150'),
  'hold-katamuki': shot('katamuki', 'hold-katamuki.json', '--local', '--timeout', '150'),
  'dots-review': shot('dots', 'dots-review.json', '--local'),
  'dots-skull': shot('dots', 'dots-skull.json', '--rule', 'size=3', '--rule', 'skull=true', '--timeout', '150'),
  'hist-strip': shot('tictactoe', 'hist-strip.json', '--timeout', '240'),
  'qr-enter': shot('tictactoe', 'qr-enter.json', '--no-start'),
  'wanage-release': shot('wanage', 'wanage-release.json'),
  'bowling-release': shot('bowling', 'bowling-release.json'),
  'cloth-grab': shot('cloth', 'cloth-grab.json'),
  'ff-cloth': shot('cloth', 'ff-cloth.json', '--cpus', '2', '--timeout', '320'),
  'ff-wanage': shot('wanage', 'ff-wanage.json', '--rule', 'rounds=3', '--cpus', '2', '--timeout', '320'),
  'wanage-reload': shot('wanage', 'wanage-reload.json', '--timeout', '150'),
  'award-close': two('tictactoe', 'tools/probes/award-close.mjs', '--no-start', '--timeout', '200'),
  'wanage-steal': view('wanage-steal'),
  'tb-cover2': view('tb-cover2'),
  'ou-finger': view('ou-finger'),
  'ou-hide': view('ou-hide'),
  'oekaki-rebuild': view('oekaki-rebuild'),
  'danmaku-star': view('danmaku-star'),
};
const RETRY_SKIP = new Set(['ff-cloth', 'ff-wanage']);

// --marked: 壊す確認（tools/break-plans/unverified-1203.json）用。app/js の中の「壊す確認:<名前>」の印（壊し方の new に書く）を探し、その名前だけ流す
// （全部を流すと壊し方1つに10分を超えるため）。印が無い（壊す前の1回）ときは qr-enter だけ流す。
const marked = () => {
  const found = new Set();
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (f.name.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/壊す確認:([a-z0-9-]+)/g)) found.add(m[1]);
    }
  };
  walk(path.join(ROOT, 'app', 'js'));
  return found.size ? [...found] : ['qr-enter'];
};
const want = process.argv[2] === '--marked' ? marked() : process.argv.slice(2);
for (const n of want) if (!CHECKS[n]) { console.error(`知らない名前です: ${n}（${Object.keys(CHECKS).join(' ')}）`); process.exit(1); }
const names = want.length ? want : Object.keys(CHECKS);
const gen = spawn(process.execPath, ['tools/probes/unverified-1203.steps.mjs', steps], { cwd: ROOT, stdio: 'inherit' });
if (await new Promise((r) => gen.on('exit', r)) !== 0) { console.error('操作の JSON を書き出せませんでした'); process.exit(2); }

const once = (name, k) => new Promise((done) => {
  const dir = path.join(out, name + (k ? '-' + k : ''));
  const p = spawn(process.execPath, [...CHECKS[name], '--out', dir], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  p.stdout.on('data', (d) => { log += d; });
  p.stderr.on('data', (d) => { log += d; });
  p.on('exit', (code) => {
    fs.writeFileSync(path.join(out, name + (k ? '-' + k : '') + '.log'), log);
    let rj = '';
    try { rj = fs.readFileSync(path.join(dir, 'result.json'), 'utf8'); } catch { /* 結果のファイルが無い */ }
    // SKIP は失敗した操作の知らせだけで見る（result.json には台本の文も入っていて、そこにも SKIP の字がある）
    let skip = false;
    try { skip = JSON.parse(rj).steps.some((s) => !s.ok && /SKIP /.test(s.error ?? '')); } catch { /* 結果のファイルが無い・読めない */ }
    done({ ok: code === 0, skip });
  });
});
const run = async (name) => {
  let r = await once(name, 0);
  for (let k = 1; k < 3 && !r.ok && r.skip && RETRY_SKIP.has(name); k++) r = await once(name, k);
  console.log(`${r.ok ? 'OK' : 'NG'}  ${name}${!r.ok && r.skip ? ' （SKIP が続いた）' : ''}`); // 名前のあとは空白で区切る（壊す確認の failPattern が名前だけを拾うように）
  return r.ok;
};
const jobs = Math.max(1, Number(process.env.JOBS) || 3);
const queue = [...names];
const results = [];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) results.push(await run(queue.shift())); }));
console.log(`記録: ${out}`);
const bad = results.filter((v) => !v).length;
console.log(bad ? `NG ${bad} / ${results.length}` : `ALL OK ${results.length}`);
process.exitCode = bad ? 2 : 0;
