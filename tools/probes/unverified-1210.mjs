// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」を 2026-12-10 に確かめた台本を、まとめて流して「OK  名前」「NG  名前」を出す。
// 使い方（プロジェクトのフォルダで）: node tools/probes/unverified-1210.mjs [名前 …]   名前を書けばその分だけ。JOBS=<数> で同時に流す数（既定 2）。
//   壊す確認（tools/break-plans/unverified-1210.json）もこれを流す。終了コード: 0＝全部 OK / 2＝NG がある。
//   UNV_ONLY=<名前,…> で、書いた名前（無ければ全部）のうちその中のものだけ流す（壊す確認の --only と組にして、壊し方に関係する確認だけ流すとき）。
// 1つずつの中身は play-two.mjs 用の tools/probes/unverified-1210a.mjs（12-10 の1回目）・unverified-1210b.mjs（2回目）・unverified-1210c.mjs（3回目）の先頭（UNV_CHECK で選ぶ）。
// hook の写しは、app/ の写しを次のように書き換えて動かす（写しはこの台本が作って消す。本体は変えない）:
//   net（hook: 'net'）: net.js の受け取りの頭に「globalThis.__drop(msg, onMessage) が true を返した知らせは、ここでは渡さない」1行を足し（unverified-1209.mjs と同じ）、
//     つないだ MQTT の client を globalThis.__clients に足す1行を足す（つなぎ方を切るため）。
//   hk（hook: 'hk'）: net と同じ2行に加えて、hockey.js の onlineRestart の前に globalThis.__hk（通信の覚え net・局面 st・盤の形 T・動かしている席 dv()・制限時間 limit）を出す1行を足す。
//   yuki（hook: 'yuki'）: yuki.js の画面の覚え ui を globalThis.__yui() で読めるようにする1行を足す。
//   sumo（hook: 'sumo'）: net.js の受け取りの登録（subscribe）を sessionStorage の __netDelay ミリ秒だけ遅らせ（読み込み直した画面がつながるまでに時間がかかった形）、
//     sumo.js の試合の状態（game・ring・heardPT）を globalThis.__sm に出し、ゲストの続きを引き継ぐ adopt の前と後の状態を globalThis.__smPre・__smAdopted に残す。
//   full（hook: 'full'）: main.js の部屋の上限 MAX_MEMBERS を 10 から 2 に下げる（満員の部屋を3台で作るため。ゲームの動きはほかに変えない）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(os.tmpdir(), 'unverified-1210', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(out, { recursive: true });
const two = (game, more = [], hook = null) => ({ args: ['tools/play-two.mjs', game, '--script', 'tools/probes/unverified-1210a.mjs', ...more], hook });
const twoB = (game, more = [], hook = null) => ({ args: ['tools/play-two.mjs', game, '--script', 'tools/probes/unverified-1210b.mjs', ...more], hook });
const twoC = (game, more = [], hook = null) => ({ args: ['tools/play-two.mjs', game, '--script', 'tools/probes/unverified-1210c.mjs', ...more], hook });
const CHECKS = {
  'cup-late': { ...two('cup', ['--rule', 'rounds=3', '--timeout', '120'], 'net'), env: { UNV_CHECK: 'cup-late' } },
  'katachi-hold': { ...two('katachi', ['--rule', 'time=5', '--rule', 'rounds=3', '--timeout', '120']), env: { UNV_CHECK: 'katachi-hold' } },
  'again-ver': { ...two('tictactoe', ['--timeout', '120'], 'net'), env: { UNV_CHECK: 'again-ver' } },
  'lock-full': { ...two('tictactoe', ['--no-start', '--timeout', '150'], 'full'), env: { UNV_CHECK: 'lock-full' } },
  'rejoin-drop': { ...two('tictactoe', ['--timeout', '120'], 'net'), env: { UNV_CHECK: 'rejoin-drop' } },
  'gain-reset': { ...two('bowling', ['--rule', 'frames=5', '--no-start', '--timeout', '240']), env: { UNV_CHECK: 'gain-reset' } },
  'race-crash': { ...twoB('race', ['--rule', 'course=u', '--no-start', '--timeout', '180']), env: { UNV_CHECK: 'race-crash' } },
  'oni-two': { ...twoB('oni', ['--rule', 'onis=2', '--guests', '4', '--no-start', '--timeout', '240']), env: { UNV_CHECK: 'oni-two' } },
  'hk-tie': { ...twoB('hockey', ['--rule', 'points=3', '--rule', 'pucks=2', '--timeout', '150'], 'hk'), env: { UNV_CHECK: 'hk-tie' } },
  'hk-late': { ...twoB('hockey', ['--rule', 'points=3', '--rule', 'pucks=2', '--timeout', '150'], 'hk'), env: { UNV_CHECK: 'hk-late' } },
  'hk-overtime': { ...twoB('hockey', ['--rule', 'time=60', '--rule', 'pucks=2', '--timeout', '150'], 'hk'), env: { UNV_CHECK: 'hk-overtime' } },
  'yuki-back': { ...twoB('yuki', ['--timeout', '150'], 'yuki'), env: { UNV_CHECK: 'yuki-back' } },
  'somen-clash': { ...twoB('somen', ['--rule', 'gold=off', '--no-start', '--timeout', '120'], 'net'), env: { UNV_CHECK: 'somen-clash' } },
  'kg-open': { ...twoC('kirigami', ['--rule', 'rounds=5', '--timeout', '120']), env: { UNV_CHECK: 'kg-open' } },
  'yuki-cpu-safe': { ...twoC('yuki', ['--rule', 'lives=5', '--rule', 'walls=0', '--timeout', '150'], 'yuki'), env: { UNV_CHECK: 'yuki-cpu-safe' } },
  'sumo-late': { ...twoC('sumo', ['--rule', 'rounds=1', '--timeout', '150'], 'sumo'), env: { UNV_CHECK: 'sumo-late' } },
  'kingyo-reload': { ...twoC('kingyo', ['--rule', 'time=90', '--timeout', '240']), env: { UNV_CHECK: 'kingyo-reload' } },
};

const want = process.argv.slice(2);
for (const n of want) if (!CHECKS[n]) { console.error(`知らない名前です: ${n}（${Object.keys(CHECKS).join(' ')}）`); process.exit(1); }
const only = process.env.UNV_ONLY ? process.env.UNV_ONLY.split(',') : null;
const names = (want.length ? want : Object.keys(CHECKS)).filter((n) => !only || only.includes(n));

const patch = (file, from, to) => {
  const src = fs.readFileSync(file, 'utf8');
  const hits = src.split(from).length - 1;
  if (hits !== 1) { console.error(`${path.basename(file)} の「${from.slice(0, 40)}…」が ${hits} 件（1件のはず）。元のファイルが変わったら、この台本を合わせる`); process.exit(2); }
  fs.writeFileSync(file, src.replace(from, to));
};
const hookApps = {};
const makeHook = (kind) => {
  const dir = path.join(out, 'app-' + kind);
  fs.cpSync(path.join(ROOT, 'app'), dir, { recursive: true });
  if (kind === 'net' || kind === 'hk') {
    const from = 'if (msg.from === myId) { onSelf?.(msg); return; }';
    patch(path.join(dir, 'js', 'net.js'), from, 'if (msg.from !== myId && globalThis.__drop?.(msg, onMessage)) return; ' + from);
    const budget = "    const down = () => { l.state = 'down'; tell(); };"; // 2つの中継サーバーのつなぎが1つずつ入る（2026-12-29）
    patch(path.join(dir, 'js', 'net.js'), budget, budget + '\n  (globalThis.__clients ??= []).push(client);');
  }
  if (kind === 'hk') {
    const restart = '  function onlineRestart() {';
    patch(path.join(dir, 'js', 'games', 'hockey.js'), restart, '  globalThis.__hk = { net, get st() { return st; }, get T() { return T; }, dv: () => driven(), get limit() { return limit; } };\n' + restart);
  }
  if (kind === 'yuki') patch(path.join(dir, 'js', 'games', 'yuki.js'), '\nlet ui = null;\n', '\nlet ui = null;\nglobalThis.__yui = () => ui;\n');
  if (kind === 'sumo') {
    const sub = "    const down = () => { l.state = 'down'; tell(); };";
    patch(path.join(dir, 'js', 'net.js'), sub, `${sub}\n    const subscribe0 = client.subscribe.bind(client); client.subscribe = (...a) => setTimeout(() => subscribe0(...a), Number(sessionStorage.getItem('__netDelay')) || 0);`);
    const sm = path.join(dir, 'js', 'games', 'sumo.js');
    patch(sm, '  let heardPT = 0;\n', '  let heardPT = 0;\n  globalThis.__sm = { get game() { return game; }, get ring() { return ring; }, get heardPT() { return heardPT; } };\n');
    const snap = '{ ...game, phaseT: +game.phaseT.toFixed(3), w: ring.w.map((w) => [+w.x.toFixed(3), +w.y.toFixed(3), +w.vx.toFixed(3), +w.vy.toFixed(3)]), at: performance.now() }';
    patch(sm, '  function adopt(d) {\n', `  function adopt(d) {\n    globalThis.__smPre ??= ${snap};\n`);
    patch(sm, '    cpuState.clear();\n    sendState(true);\n    showStatus();\n    if (game.over) showOver();\n', `    globalThis.__smAdopted ??= ${snap};\n    cpuState.clear();\n    sendState(true);\n    showStatus();\n    if (game.over) showOver();\n`);
  }
  if (kind === 'full') patch(path.join(dir, 'js', 'main.js'), 'const MAX_MEMBERS = 10;', 'const MAX_MEMBERS = 2;');
  return dir;
};
for (const n of names) { const k = CHECKS[n].hook; if (k && !hookApps[k]) hookApps[k] = makeHook(k); }

const run = (name) => new Promise((done) => {
  const dir = path.join(out, name);
  const c = CHECKS[name];
  const args = [...c.args, ...(c.hook ? ['--app', hookApps[c.hook]] : []), '--out', dir];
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
const jobs = Math.max(1, Number(process.env.JOBS) || 2);
const queue = [...names];
const results = [];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) results.push(await run(queue.shift())); }));
for (const d of Object.values(hookApps)) fs.rmSync(d, { recursive: true, force: true });
console.log(`記録: ${out}`);
const bad = results.filter((v) => !v).length;
console.log(bad ? `NG ${bad} / ${results.length}` : `ALL OK ${results.length}`);
process.exit(bad ? 2 : 0);
