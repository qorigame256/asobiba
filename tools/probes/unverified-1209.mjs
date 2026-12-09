// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」を 2026-12-09 に確かめた台本を、まとめて流して「OK  名前」「NG  名前」を出す。
// 使い方（プロジェクトのフォルダで）: node tools/probes/unverified-1209.mjs [名前 …]   名前を書けばその分だけ。JOBS=<数> で同時に流す数（既定 2）。
//   壊す確認（tools/break-plans/unverified-1209.json）もこれを流す。終了コード: 0＝全部 OK / 2＝NG がある。
//   UNV_ONLY=<名前,…> で、書いた名前（無ければ全部）のうちその中のものだけ流す（壊す確認の --only と組にして、壊し方に関係する確認だけ流すとき）。
// 1つずつの中身は play-two.mjs 用の tools/probes/unverified-1209a.mjs の先頭（UNV_CHECK で選ぶ）。同じ日の2回目の分（host-left・calm-end・dark-note・akari-two・tasuu-shake）は
// tools/probes/unverified-1209b.mjs の先頭（壊す確認は tools/break-plans/unverified-1209b.json）。3回目の分（ek-<ゲーム>・jinro-dawn）は tools/probes/unverified-1209c.mjs の先頭。
// 4回目の分（np-watch・np-clue・nudge-three・hockey-ep・sumo-flag・hane-flag・iraira-finger・oto-leave）は tools/probes/unverified-1209d.mjs の先頭（壊す確認は tools/break-plans/unverified-1209d.json）。
// 5回目の分（look-left・look-hid・ffw-leave・ffw-kick・baba-clash・sugo-calm・tenbin-retry・tenbin-share・nazo-drip・tataite-wait・suretsu-type・mizu-race）は tools/probes/unverified-1209e.mjs の先頭（壊す確認は tools/break-plans/unverified-1209e.json）。
// hook の確認は、app/ の写しを次のように書き換えて動かす（写しはこの台本が作って消す。本体は変えない）:
//   net.js の受け取りの頭に「globalThis.__drop(msg, onMessage) が true を返した知らせは、ここでは渡さない」1行を足す
//     （__drop が onMessage を持っておき、あとで渡せば「遅れて届く」・渡さなければ「届かない」を作れる。tools/probes/unverified-1208.mjs の hook の __drop に、渡す関数を足した形）。
//   yuki.js・danmaku.js の最後に、モジュールの中の画面の覚え（ui）を返す globalThis.__yukiUi・__danmakuUi を足す（見るだけ。ゲームの動きは変えない）。
//   hockey.js の onlineRestart の前に、通信の覚え（net）と「もう一回」を出す globalThis.__hk を足す（見るのと、部屋を作った人の画面で「もう一回」を呼ぶだけ）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(os.tmpdir(), 'unverified-1209', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(out, { recursive: true });
const two = (game, more = [], hook = false, script = 'tools/probes/unverified-1209a.mjs') => ({ args: ['tools/play-two.mjs', game, '--script', script, ...more], hook });
const twoB = (game, more = []) => two(game, more, false, 'tools/probes/unverified-1209b.mjs'); // 12-09 の2回目（中身は unverified-1209b.mjs の先頭）
const twoD = (game, more = [], hook = false) => two(game, more, hook, 'tools/probes/unverified-1209d.mjs'); // 12-09 の4回目（中身は unverified-1209d.mjs の先頭）
const twoE = (game, more = [], hook = false) => two(game, more, hook, 'tools/probes/unverified-1209e.mjs'); // 12-09 の5回目（中身は unverified-1209e.mjs の先頭）
const CHECKS = {
  // 12-03 午後と 12-04 の Codex の点検の直しのうち、届く時刻の重なりで起きるもの
  'yuki-late': { ...two('yuki', ['--cpus', '2', '--rule', 'lives=5', '--rule', 'time=120', '--timeout', '240'], true), env: { UNV_CHECK: 'yuki-late' } },
  'yuki-batch': { ...two('yuki', ['--cpus', '2', '--rule', 'lives=5', '--rule', 'time=120', '--timeout', '240'], true), env: { UNV_CHECK: 'yuki-batch' } },
  'danmaku-slide': { ...two('danmaku', ['--cpus', '2', '--rule', 'turret=on', '--rule', 'time=60', '--rule', 'lives=3', '--rule', 'level=easy', '--timeout', '200'], true), env: { UNV_CHECK: 'danmaku-slide' } },
  // 2026-11-27 に足した盤のゲームを、人が2人の部屋で（相手の迷い・つまんで動かす・盤の向き・暗い色の組・決着まで）
  'omosa-two': { ...two('omosa', ['--no-start', '--timeout', '180']), env: { UNV_CHECK: 'omosa-two' } },
  'utsuri-two': { ...two('utsuri', ['--no-start', '--timeout', '180']), env: { UNV_CHECK: 'utsuri-two' } },
  'sukumi-drag': { ...two('sukumi', ['--timeout', '120']), env: { UNV_CHECK: 'sukumi-drag' } },
  'tasuu-four': { ...two('tasuu', ['--rule', 'players=4', '--no-start', '--timeout', '300']), env: { UNV_CHECK: 'tasuu-four' } }, // 盤のゲームは空いた席に CPU が座る（ゲストが入ると1つゆずる）
  // 12-09 の2回目: 部屋を作った人が出た・戻った／動き: ひかえめの対局と、決着のあとに盤を作り直さない／赤い一言の明るさの差／隠し灯り・マウスでのせる（夜）／一斉に置くの揺れ
  'host-left': { ...twoB('tictactoe', ['--timeout', '240']), env: { UNV_CHECK: 'host-left' } },
  'calm-end': { ...twoB('tictactoe', ['--timeout', '240']), env: { UNV_CHECK: 'calm-end' } },
  'dark-note': { ...twoB('tictactoe', ['--no-start', '--timeout', '240']), env: { UNV_CHECK: 'dark-note' } },
  'akari-two': { ...twoB('akari', ['--rule', 'hide=true', '--no-start', '--timeout', '280']), env: { UNV_CHECK: 'akari-two' } },
  'tasuu-shake': { ...twoB('tasuu', ['--rule', 'together=true', '--timeout', '200']), env: { UNV_CHECK: 'tasuu-shake' } },
  // 12-09 の3回目（中身は unverified-1209c.mjs の先頭）: 人2人が「👀 次は見るだけ」で CPU だけに打たせ、決着のあとに盤が古いまま残らないか（ek-<ゲーム>）／人狼の朝
  ...Object.fromEntries([
    ['babanuki', 3], ['daifugo', 4, ['--rule', 'stairRev=true']], ['doubt', 3], ['sevens', 3], ['colors', 3], ['memory', 2, ['--rule', 'size=24']], ['hitai', 2, ['--rule', 'rounds=5']],
    ['yacht', 2], ['seri', 3], ['bingo', 3, ['--rule', 'voice=false']], ['kaburi', 3, ['--rule', 'rounds=5']], ['sugoroku', 3], ['kachikan', 2], ['ousama', 3],
    ['nearpin', 2], ['numtouch', 2, ['--rule', 'size=4']], ['kanji', 2], ['tamebeam', 2], ['hanabi', 2], ['tenbin', 2, ['--rule', 'rounds=3']],
  ].map(([id, cpus, more = []]) => ['ek-' + id, { ...two(id, ['--cpus', String(cpus), '--no-start', '--timeout', '600', ...more], false, 'tools/probes/unverified-1209c.mjs'), env: { UNV_CHECK: 'end-keep' } }])),
  'ek-daifugo-rev': { ...two('daifugo', ['--cpus', '4', '--no-start', '--timeout', '600'], false, 'tools/probes/unverified-1209c.mjs'), env: { UNV_CHECK: 'end-keep', UNV_REV: '1' } },
  'jinro-dawn': { ...two('jinro', ['--cpus', '4', '--no-start', '--timeout', '300'], false, 'tools/probes/unverified-1209c.mjs'), env: { UNV_CHECK: 'jinro-dawn' } },
  'yubisuma-watch': { ...two('yubisuma', ['--cpus', '2', '--no-start', '--timeout', '150'], false, 'tools/probes/unverified-1209c.mjs'), env: { UNV_CHECK: 'yubisuma-watch' } },
  'slide-late': { ...two('slide', ['--rule', 'size=3', '--timeout', '120'], false, 'tools/probes/unverified-1209c.mjs'), env: { UNV_CHECK: 'slide-late' } },
  'review-flip': { ...two('mancala', ['--timeout', '200'], false, 'tools/probes/unverified-1209c.mjs'), env: { UNV_CHECK: 'review-flip' } },
  'ousama-maru': { ...two('ousama', ['--guests', '0', '--cpus', '2', '--no-start', '--timeout', '400'], false, 'tools/probes/unverified-1209c.mjs'), env: { UNV_CHECK: 'ousama-maru' } },
  // 12-09 の4回目（中身は unverified-1209d.mjs の先頭）: 2026-11-24 の Codex の点検（c514775..fd4aaa7）の直しの残り
  'np-watch': { ...twoD('nanpure', ['--rule', 'size=6', '--rule', 'clue=false', '--guests', '2', '--timeout', '240'], true), env: { UNV_CHECK: 'np-watch' } },
  'np-clue': { ...twoD('nanpure', ['--rule', 'size=6', '--rule', 'clue=true', '--guests', '0', '--cpus', '1', '--timeout', '150']), env: { UNV_CHECK: 'np-clue' } },
  'nudge-three': { ...twoD('nanpure', ['--guests', '2', '--no-start', '--timeout', '120']), env: { UNV_CHECK: 'nudge-three' } },
  'hockey-ep': { ...twoD('hockey', ['--timeout', '150'], true), env: { UNV_CHECK: 'hockey-ep' } },
  'sumo-flag': { ...twoD('sumo', ['--guests', '0', '--no-start', '--timeout', '120']), env: { UNV_CHECK: 'name-flag', UNV_NAME: 'sumo' } },
  'hane-flag': { ...twoD('hane', ['--guests', '0', '--no-start', '--timeout', '120']), env: { UNV_CHECK: 'name-flag', UNV_NAME: 'hane' } },
  'iraira-finger': { ...twoD('iraira', ['--guests', '0', '--cpus', '1', '--timeout', '120']), env: { UNV_CHECK: 'iraira-finger' } },
  'oto-leave': { ...twoD('oto', ['--guests', '0', '--cpus', '1', '--no-start', '--timeout', '150']), env: { UNV_CHECK: 'oto-leave' } },
  // 12-09 の5回目（中身は unverified-1209e.mjs の先頭）: 11-16・11-17 の Codex の点検の直しと、11-16 の42回目の案（てんびん当てのみんなで1台）
  'look-left': { ...twoE('reversi', ['--no-start', '--timeout', '150']), env: { UNV_CHECK: 'look-left' } },
  'look-hid': { ...twoE('tictactoe', ['--timeout', '150'], true), env: { UNV_CHECK: 'look-hid' } },
  'ffw-leave': { ...twoE('reversi', ['--guests', '0', '--no-start', '--timeout', '150']), env: { UNV_CHECK: 'ffw-leave' } },
  'ffw-kick': { ...twoE('reversi', ['--guests', '0', '--no-start', '--timeout', '150']), env: { UNV_CHECK: 'ffw-kick' } },
  'baba-clash': { ...twoE('babanuki', ['--cpus', '1', '--no-start', '--timeout', '180'], true), env: { UNV_CHECK: 'baba-clash' } },
  'sugo-calm': { ...twoE('sugoroku', ['--cpus', '2', '--no-start', '--timeout', '150']), env: { UNV_CHECK: 'sugo-calm' } },
  'tenbin-retry': { ...twoE('tenbin', ['--rule', 'retry=true', '--cpus', '1', '--timeout', '180']), env: { UNV_CHECK: 'tenbin-retry' } },
  'tenbin-share': { ...twoE('tenbin', ['--rule', 'mode=share', '--timeout', '200'], true), env: { UNV_CHECK: 'tenbin-share' } },
  'nazo-drip': { ...twoE('nazo', ['--rule', 'drip=true', '--timeout', '120']), env: { UNV_CHECK: 'nazo-drip' } },
  'tataite-wait': { ...twoE('tataite', ['--rule', 'rounds=5', '--rule', 'wait=true', '--timeout', '120']), env: { UNV_CHECK: 'tataite-wait' } },
  'suretsu-type': { ...twoE('suretsu', ['--rule', 'type=true', '--rule', 'where=true', '--timeout', '180']), env: { UNV_CHECK: 'suretsu-type' } },
  'mizu-race': { ...twoE('mizu', ['--rule', 'rounds=3', '--rule', 'race=true', '--timeout', '120']), env: { UNV_CHECK: 'mizu-race' } },
};

const want = process.argv.slice(2);
for (const n of want) if (!CHECKS[n]) { console.error(`知らない名前です: ${n}（${Object.keys(CHECKS).join(' ')}）`); process.exit(1); }
// UNV_ONLY=<名前,名前…> があれば、その中にある名前だけ流す（壊す確認で、計画の test に全部の名前を並べたまま、壊し方の組ごとに関係する確認だけ流すため）
const only = process.env.UNV_ONLY ? process.env.UNV_ONLY.split(',') : null;
const names = (want.length ? want : Object.keys(CHECKS)).filter((n) => !only || only.includes(n));

// 受け取りを遅らせられる写し（hook の確認があるときだけ作る）
let hookApp = null;
const patch = (file, from, to) => {
  const src = fs.readFileSync(file, 'utf8');
  const hits = src.split(from).length - 1;
  if (hits !== 1) { console.error(`${path.basename(file)} の「${from.slice(0, 40)}…」が ${hits} 件（1件のはず）。元のファイルが変わったら、この台本を合わせる`); process.exit(2); }
  fs.writeFileSync(file, src.replace(from, to));
};
if (names.some((n) => CHECKS[n].hook)) {
  hookApp = path.join(out, 'app-hook');
  fs.cpSync(path.join(ROOT, 'app'), hookApp, { recursive: true });
  const from = 'if (msg.from === myId) { onSelf?.(msg); return; }';
  patch(path.join(hookApp, 'js', 'net.js'), from, 'if (msg.from !== myId && globalThis.__drop?.(msg, onMessage)) return; ' + from);
  for (const [file, name] of [['yuki.js', '__yukiUi'], ['danmaku.js', '__danmakuUi']]) {
    const f = path.join(hookApp, 'js', 'games', file);
    const end = '    loop(ui);\n  },\n};\n';
    patch(f, end, end + `globalThis.${name} = () => ui;\n`);
  }
  // hockey.js: 盤を作るたびに、通信の覚え（net）と「もう一回」を globalThis.__hk に出す（12-09 の4回目の hockey-ep）
  const restart = '  function onlineRestart() {';
  patch(path.join(hookApp, 'js', 'games', 'hockey.js'), restart, '  globalThis.__hk = { net, restart: () => onlineRestart() };\n' + restart);
}
const run = (name) => new Promise((done) => {
  const dir = path.join(out, name);
  const c = CHECKS[name];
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
const jobs = Math.max(1, Number(process.env.JOBS) || 2);
const queue = [...names];
const results = [];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { while (queue.length) results.push(await run(queue.shift())); }));
if (hookApp) fs.rmSync(hookApp, { recursive: true, force: true });
console.log(`記録: ${out}`);
const bad = results.filter((v) => !v).length;
console.log(bad ? `NG ${bad} / ${results.length}` : `ALL OK ${results.length}`);
process.exit(bad ? 2 : 0);
