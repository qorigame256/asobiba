// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」を 2026-12-08 に確かめた台本を、まとめて流して「OK  名前」「NG  名前」を出す。
// 使い方（プロジェクトのフォルダで）: node tools/probes/unverified-1208.mjs [名前 …]   名前を書けばその分だけ。JOBS=<数> で同時に流す数（既定 3）。
//   壊す確認（tools/break-plans/unverified-1208.json）もこれを流す。終了コード: 0＝全部 OK / 2＝NG がある。
// 1つずつの中身は、play-shot.mjs 用が tools/probes/unverified-1208.steps.mjs、play-two.mjs 用が --script のファイルの先頭。
// 同じ日の2回目（Codex の点検 a6659c6..be82259 の直しのうち画面でまだ見ていなかったもの）は tools/probes/unverified-1208b.mjs（UNV_CHECK で選ぶ。壊す確認は unverified-1208b.json）。
//   host-back は、net.js の受け取りの頭に「globalThis.__drop が true を返した知らせを捨てる」1行を足した app/ の写しで動かす（写しはこの台本が作って消す）。
// 同じ日の3回目（UI・UX の18回目・21回目・22回目と、12-03 午後の Codex の点検の直しのうち画面でまだ見ていなかったもの）は tools/probes/unverified-1208c.mjs（UNV_CHECK で選ぶ）と、
//   アプリ版のふりの tools/probes/unverified-1208-app.mjs と、unverified-1208.steps.mjs の shio-ebb-tap（壊す確認はどれも unverified-1208c.json）。
//   old-client は、上の写しの net.js の send の頭にも「globalThis.__out で送る知らせを書き換える」1行を足して動かす。
// 同じ日の4回目（UI・UX の21回目の3人以上の表彰・18回目の光線の鏡の回した盤と2回押し・50回目の案の伏せ駒と船を動かすの人が2人の部屋）は
//   tools/probes/unverified-1208d.mjs（UNV_CHECK で選ぶ。壊す確認は unverified-1208d.json）。
// 同じ日の5回目（49回目の案の隠し灯り・一斉に置くと、UI・UX の18回目の重さの手番・満ち潮の島の人が2人の部屋）は tools/probes/unverified-1208e.mjs（UNV_CHECK で選ぶ。壊す確認は unverified-1208e.json）。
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
// 2回目の分: { args, env, hook }（hook: 受け取りを捨てられる写しで動かす）
const twoB = (name, game, more = [], hook = false) => ({ args: two(game, 'tools/probes/unverified-1208b.mjs', ...more), env: { UNV_CHECK: name }, hook });
const twoC = (name, game, more = [], hook = false) => ({ args: two(game, 'tools/probes/unverified-1208c.mjs', ...more), env: { UNV_CHECK: name }, hook });
const twoD = (name, game, more = []) => ({ args: two(game, 'tools/probes/unverified-1208d.mjs', ...more), env: { UNV_CHECK: name } });
const twoE = (name, game, more = []) => ({ args: two(game, 'tools/probes/unverified-1208e.mjs', ...more), env: { UNV_CHECK: name } });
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
  'room-kick': twoB('room-kick', 'tictactoe', ['--no-start']),
  'lobby-keys': twoB('lobby-keys', 'tictactoe', ['--no-start', '--timeout', '240']),
  'host-back': twoB('host-back', 'tictactoe', ['--no-start'], true),
  'hitai-force': twoB('hitai-force', 'hitai', ['--guests', '0', '--cpus', '3', '--rule', 'force=true']),
  'tsoccer-calm': twoB('tsoccer-calm', 'tsoccer', ['--guests', '0', '--rule', 'points=7']),
  'doubt-join': twoB('doubt-join', 'doubt', ['--guests', '0', '--rule', 'join=true', '--rule', 'window=6', '--timeout', '240']),
  // 3回目（UI・UX の18回目・21回目・22回目と、12-03 午後の Codex の点検の直しのうち画面でまだ見ていなかったもの）
  'wanage-lobby': twoC('wanage-lobby', 'wanage', ['--timeout', '200']),
  'cloth-two': twoC('cloth-two', 'cloth', ['--timeout', '240']),
  'ousama-sticks': twoC('ousama-sticks', 'ousama', ['--guests', '0', '--cpus', '2', '--timeout', '300']),
  'tb-team': twoC('tb-team', 'tamebeam', ['--guests', '0', '--cpus', '1', '--rule', 'team=true', '--timeout', '520']), // チーム戦の「＋」は CPU を2人ずつ足す（自分と CPU 3人の4人）
  'old-client': twoC('old-client', 'tictactoe', ['--no-start'], true),
  'shio-ebb-tap': shot('shio', 'shio-ebb-tap.json', '--rule', 'ebb=true', '--timeout', '150'),
  // アプリ版のふり（native/www）とウェブ版（app/）を両方動かす分は play-two.mjs を通さない別の台本（中身は先頭）
  'kaidan-greco': { args: ['tools/probes/unverified-1208-app.mjs', 'kaidan-greco'] },
  'app-web-rooms': { args: ['tools/probes/unverified-1208-app.mjs', 'app-web-rooms'] },
  // 4回目（UI・UX の21回目の3人以上の表彰・18回目の光線の鏡・50回目の案の人が2人の部屋の分）
  'award-three': twoD('award-three', 'tictactoe', ['--guests', '2', '--rule', 'players=3', '--timeout', '420']),
  'kousen-flip': twoD('kousen-flip', 'kousen', ['--no-start', '--timeout', '240']),
  'sukumi-fuse': twoD('sukumi-fuse', 'sukumi', ['--rule', 'fuse=true', '--timeout', '180']),
  'kaisen-move': twoD('kaisen-move', 'kaisen', ['--rule', 'move=on', '--timeout', '180']),
  // 5回目（49回目の案の人が2人の部屋の分）
  'akari-hide-two': twoE('akari-hide-two', 'akari', ['--rule', 'hide=true', '--no-start', '--timeout', '240']),
  'tasuu-tog-two': twoE('tasuu-tog-two', 'tasuu', ['--rule', 'together=true', '--no-start', '--timeout', '180']),
  // 5回目（UI・UX の18回目の重さの手番・満ち潮の島を人が2人の部屋で）
  'omosa-burden-room': twoE('omosa-burden-room', 'omosa', ['--rule', 'burden=true', '--timeout', '180']),
  'shio-ebb-room': twoE('shio-ebb-room', 'shio', ['--rule', 'ebb=true', '--timeout', '180']),
};

const want = process.argv.slice(2);
for (const n of want) if (!CHECKS[n]) { console.error(`知らない名前です: ${n}（${Object.keys(CHECKS).join(' ')}）`); process.exit(1); }
const names = want.length ? want : Object.keys(CHECKS);
const gen = spawn(process.execPath, ['tools/probes/unverified-1208.steps.mjs', steps], { cwd: ROOT, stdio: 'inherit' });
if (await new Promise((r) => gen.on('exit', r)) !== 0) { console.error('操作の JSON を書き出せませんでした'); process.exit(2); }

// アプリ版のふりの分は、流す前に1回だけ native/www を組み立てる（同時に流す2本が別々に組み立てて書き合わないように）。
// 壊す確認（tools/break-plans/unverified-1208c.json）は組み立て済みの native/www を写して壊すので、NO_BUILD=1 で組み立てない
if (names.some((n) => CHECKS[n].args?.[0] === 'tools/probes/unverified-1208-app.mjs') && !process.env.NO_BUILD) {
  const b = spawn(process.execPath, ['tools/build-native.mjs'], { cwd: ROOT, stdio: 'inherit' });
  if (await new Promise((r) => b.on('exit', r)) !== 0) { console.error('native/www を組み立てられませんでした'); process.exit(2); }
}
// 受け取りを捨てられる写し（hook の確認があるときだけ作る）
let hookApp = null;
if (names.some((n) => CHECKS[n].hook)) {
  hookApp = path.join(out, 'app-hook');
  fs.cpSync(path.join(ROOT, 'app'), hookApp, { recursive: true });
  const netFile = path.join(hookApp, 'js', 'net.js');
  const src = fs.readFileSync(netFile, 'utf8');
  const from = 'if (msg.from === myId) { onSelf?.(msg); return; }';
  const hits = src.split(from).length - 1;
  if (hits !== 1) { console.error(`net.js の受け取りの行が ${hits} 件（1件のはず）。net.js が変わったら、この台本の from を合わせる`); process.exit(2); }
  // 送る知らせを書き換える（old-client。globalThis.__out を置かなければ何もしない）
  const sendAt = 'send(msg, qos = 1) { if (allow(qos))';
  const sends = src.split(sendAt).length - 1;
  if (sends !== 1) { console.error(`net.js の send の行が ${sends} 件（1件のはず）。net.js が変わったら、この台本の sendAt を合わせる`); process.exit(2); }
  fs.writeFileSync(netFile, src.replace(from, 'if (globalThis.__drop?.(msg)) return; ' + from)
    .replace(sendAt, 'send(msg, qos = 1) { if (globalThis.__out) msg = globalThis.__out(msg); if (allow(qos))'));
}
const run = (name) => new Promise((done) => {
  const dir = path.join(out, name);
  const c = Array.isArray(CHECKS[name]) ? { args: CHECKS[name] } : CHECKS[name];
  const args = [...c.args, ...(c.hook ? ['--app', hookApp] : []), '--out', dir];
  const p = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...(c.env ?? {}) } });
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
if (hookApp) fs.rmSync(hookApp, { recursive: true, force: true });
console.log(`記録: ${out}`);
const bad = results.filter((v) => !v).length;
console.log(bad ? `NG ${bad} / ${results.length}` : `ALL OK ${results.length}`);
process.exit(bad ? 2 : 0);
