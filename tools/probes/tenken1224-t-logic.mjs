// 2026-12-24 の網羅点検の直しのうち、途中から席を代わった CPU（部屋を抜けた人・待合室を見に行った人の席）の確認（node tools/probes/tenken1224-t-logic.mjs。10秒ほど）。
//   ①同時に動く全部の遊び: 場面の半分と8割で代わらせ、代わる前の時刻で答えない・1.5秒にまとめて打たない・代わってすぐ答えない・締め切りまでに打つはずだった CPU は打つ
//     （新しい遊びも、index.js に足せばここで見る。落ちたら、cpu() の予定の時刻を party.js の cpuAt に通す。約束は index.js の cpu）
//   ②品ごと・羽根ごとに時刻を数える遊び（流しそうめん・羽根つき）・椅子取りの押し直し ③大縄とびの本人の側 ④main.js の、待合室を見に行った席の待ち
// どれが落ちたかを全部出すため、途中で止めずに NG を集めて最後に落とす（SHOW=1 で、通った項目の名前も出す）。
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { GAMES as BY_ID } from '../../app/js/games/index.js';
import { since, cpuAt, cpuFrom } from '../../app/js/games/party.js';
import { missedRope, TIMES } from '../../app/js/games/nawa.js';
import { windowOf } from '../../app/js/games/hane.js';

// 時計（since）と CPU の予定は対局の種ごとに端末の中へ残るので、同じ種の対局を比べるために、部品の実体を ?i=<番号> で分けて読む
registerHooks({ resolve(spec, ctx, next) { const i = /[?&]i=(\w+)/.exec(ctx.parentURL ?? '')?.[1], r = next(spec, ctx); return i && r.url.includes('/app/js/') ? { ...r, url: r.url.split('?')[0] + '?i=' + i } : r; } });
const SETS = {};
for (const part of [0, 0.5, 0.8]) SETS[part] = (await import(`../../app/js/games/index.js?i=${part * 10}`)).GAMES;
const GAMES = Object.values(BY_ID);
const realNow = performance.now, realRandom = Math.random;
let clock = 1e6, a = 1;
performance.now = () => clock;
const seedRandom = (v) => { a = v >>> 0; };
Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const bad = [];
const check = (ok, name, more = '') => { if (ok && process.env.SHOW) console.log('OK  ' + name); if (!ok) bad.push(`${name}${more && ' — ' + more}`); };

// ---- 共通の部品
{
  since('t:a');
  const t0 = clock;
  check(cpuAt('t:a', t0, 3000, 10000) === 3000 && cpuAt('t:a', undefined, 3000, 10000) === 3000, 'cpuAt: 始めから CPU の席の予定は変えない');
  clock += 5000;
  const took = clock;
  check(cpuFrom('t:a', took) === 5000, 'cpuFrom: 代わった時刻');
  clock += 700;
  const v = [500, 3000, 9000].map((x) => cpuAt('t:a', took, x, 10000));
  check(v[0] > 6500 && v[0] < v[1] && v[1] < v[2] && v[2] < 10000, 'cpuAt: 残り時間に縮める', v.join(','));
  check(cpuAt('t:a', took, 3000) === 8000, 'cpuAt: 締め切りが無ければそのまま足す');
  check(cpuAt('t:a', took, 8000, 16000, 6000) === 8000, 'cpuAt: 打てるようになる前に代わったら予定のまま');
  check(cpuAt('t:a', took, 3000, 4000) === Infinity, 'cpuAt: 締め切りのあとに代わったら打たない');
  check(cpuAt('t:a', took, Infinity, 10000) === Infinity, 'cpuAt: 打たない予定は打たないまま');
}

// ---- ①同時に動く全部の遊び
const rulesOf = (g) => Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def]));
const POLL = 100;
// 品ごと・的ごとに時刻を数える（手の ms が場面の始めからの時刻でない）ので、ここでは時刻を見ない。流しそうめんは下で別に見る。ビーチフラッグスは、本人が戻った席の道を画面の側（beach.js の step）で捨てる。
// チキンレースは、崖に着いたあとに代わると崖の時刻で送る（落ちたまま。tenken1223-act-b-logic.mjs で見ている）
const PER_ITEM = new Set(['somen', 'targets', 'danmaku', 'beach', 'chicken']);
// 予定が場面の始めから決まっていないので、代わってすぐ打つ・まとめて打つことがある（ビンゴは出た数に印を付けるだけ）
const OWN_PACE = new Set(['bingo']);
// 合図や流れてくる物にすぐ応える遊びは、代わってすぐ打ってよい（時刻が代わる前でなければよい）。
// 積み上げタワー・ストラックアウト・スイカ割りは、始めて代わったときは今から数えて打ち、同じ席が2度目に代わったときだけ、前の予定の1手をすぐ打つ（まとめては打たない）
const REFLEX = new Set(['mikiri', 'isutori', 'somen', 'pittari', 'tower', 'strike', 'suika']);
// 残り時間に縮めず、代わった所から同じ長さをかけて打つ（締め切りに間に合わなければ打たない）
const FULL_LENGTH = new Set(['typing', 'cup', 'darts', 'iromizu', 'mizukiri', 'kotoba', 'meoshi', 'mikiri', 'isutori', 'pittari']);
const times = (m) => [m.ms, m.at].flat().filter((v) => typeof v === 'number');

// 席 X が最初に打てる、時間で締め切られる場面まで進める。ほかの席はだれも打たない
function toScene(g, n, X, seed) {
  let s = g.init(n, seed, { rules: rulesOf(g), prev: null, cpus: [] });
  for (let i = 0; i < 12; i++) {
    const r = g.referee?.(s);
    if (!r) return null;
    if (g.canAct(s, X) && r.ms >= 2500) return { s, ms: r.ms };
    clock += r.ms;
    s = g.apply(s, { ...r.move, p: -1 });
    if (!s || g.result(s)) return null;
  }
  return null;
}
// X を part（0 = 始めから CPU）の所で CPU に代わらせ、打った手を { at: 場面の始めからの ms, m } で返す
function run(id, seed, part) {
  const g = SETS[part][id];
  const n = Math.max(g.minPlayers ?? 2, Math.min(g.maxPlayers ?? 3, g.evenTeams || g.pairsOnly ? 4 : 3)), X = n - 1;
  clock += 1e7;
  seedRandom(seed);
  const sc = toScene(g, n, X, seed);
  if (!sc) return null;
  let { s } = sc;
  const t0 = clock;
  seedRandom(seed);
  for (let p = 0; p < n; p++) if (g.canAct(s, p)) g.cpu(s, p, s.rules); // 場面の時計を始め、予定を作らせる（画面を描かないので）
  clock = t0 + Math.round(sc.ms * part);
  const took = part ? clock : undefined, out = [];
  while (clock < t0 + sc.ms) {
    clock += POLL;
    if (!g.canAct(s, X)) break;
    const m = g.cpu(s, X, s.rules, took);
    const nx = m && g.apply(s, { ...m, p: X });
    if (nx) { out.push({ at: clock - t0, m }); s = nx; if (g.result(s)) break; }
  }
  return { out, from: Math.round(sc.ms * part), ms: sc.ms };
}
const burst = (out) => Math.max(0, ...out.map((x) => out.filter((y) => y.at >= x.at && y.at - x.at < 1500).length));
let seen = 0;
for (const g of GAMES.filter((x) => x.realtime && x.cpu && x.referee && !x.live)) {
  const uses = /cpuAt\(|cpuFrom\(|plan\.at\b/.test(fs.readFileSync(new URL(`../../app/js/games/${fileOf(g.id)}.js`, import.meta.url), 'utf8'));
  let past = 0, many = 0, quick = 0, quit = 0, runs = 0, ex = '';
  for (let i = 0; i < 4; i++) {
    const seed = 7000 + i * 131;
    const base = run(g.id, seed, 0);
    if (!base) break;
    const gap = Math.max(0, ...base.out.slice(0, 1).flatMap((x) => times(x.m).map((v) => x.at - v))); // 出題の動きの分（手の ms が、その終わりから数えてある遊び）
    for (const part of [0.5, 0.8]) {
      const r = run(g.id, seed, part);
      if (!r) continue;
      runs++;
      const early = r.out.filter((x) => x.at - r.from <= 1500);
      if (!PER_ITEM.has(g.id)) for (const x of early) if (times(x.m).some((v) => v < r.from - 50 && x.at - v > gap + 300)) { past++; ex ||= `${x.at}ms に ${JSON.stringify(x.m).slice(0, 80)}`; }
      if (!OWN_PACE.has(g.id) && early.length > Math.max(2, burst(base.out))) many++;
      if (uses && part === 0.5 && r.ms >= 9000 && r.out.some((x) => x.at - r.from < 1000)) quick++;
      if (part === 0.5 && uses && !FULL_LENGTH.has(g.id) && base.out.length && !r.out.length && base.out[0].at < r.ms - 2500) quit++;
    }
  }
  if (runs) seen++;
  check(!past, `${g.name}: 代わった CPU が、代わる前の時刻で答えない`, `${past}/${runs} ${ex}`);
  check(!many, `${g.name}: 代わった CPU が、まとめて打たない`, `${many}/${runs}`);
  check(!quick || REFLEX.has(g.id), `${g.name}: 代わった CPU が、その瞬間に答えない`, `${quick}/${runs}`);
  check(!quit, `${g.name}: 代わった CPU も、締め切りまでに打つ`, `${quit}/${runs}`);
}
check(seen >= 70, '同時に動く遊びを見落としていない', `${seen}本`);
// ゲームの id とファイルの名前が違うものは、ファイルの中の id で探す
function fileOf(id) {
  fileOf.map ??= new Map(fs.readdirSync(new URL('../../app/js/games/', import.meta.url)).filter((f) => f.endsWith('.js')).map((f) => {
    const m = /^  id: '(\w+)'/m.exec(fs.readFileSync(new URL(`../../app/js/games/${f}`, import.meta.url), 'utf8'));
    return [m?.[1], f.slice(0, -3)];
  }));
  return fileOf.map.get(id);
}
const game = (id) => GAMES.find((g) => g.id === id);

// ---- ②流しそうめん: 代わる前に流れてきた物を、代わる前の時刻で取らない
{
  const g = game('somen');
  let past = 0, got = 0;
  for (let i = 0; i < 20; i++) {
    clock += 1e7;
    let { s } = toScene(g, 3, 2, 300 + i);
    const t0 = clock;
    seedRandom(300 + i);
    g.cpu(s, 2, s.rules);
    clock = t0 + 30000;
    const took = clock;
    for (; clock < t0 + 33000; clock += 120) {
      const m = g.cpu(s, 2, s.rules, took);
      const nx = m && g.apply(s, { ...m, p: 2 });
      if (nx) { got++; if (s.items[m.i].at + m.ms < 30000) past++; s = nx; }
    }
  }
  check(got > 0, '流しそうめん: 代わった CPU も取る');
  check(!past, '流しそうめん: 代わる前の時刻で取らない', `${past}/${got}`);
}
// ---- 羽根つき: 羽根が落ちたあとに代わったら打ち返さない。輪に来る前なら打つ
{
  const g = game('hane');
  let hit = 0, back = 0;
  for (let i = 0; i < 40; i++) for (const late of [1200, -800]) {
    clock += 1e7;
    let s = g.init(2, 50 + i * 2 + (late > 0), { rules: rulesOf(g), prev: null });
    s = g.apply(s, { ...g.referee(s).move, p: -1 });
    seedRandom(i);
    g.cpu(s, s.to, s.rules);
    clock += s.d + windowOf(s.d, s.win) + late;
    const took = clock;
    let m = null;
    for (let k = 0; k < 20 && !m; k++) { clock += 80; m = g.cpu(s, s.to, s.rules, took); }
    if (m?.t === 'hit') { if (late > 0) hit++; else back++; }
  }
  check(!hit, '羽根つき: 落ちた羽根を打ち返さない', `${hit}/40`);
  check(back === 40, '羽根つき: 輪に来る前に代わったら打つ', `${back}/40`);
  // 始めから CPU の席（own）は、ホストの読み込み直しの間に羽根が輪を過ぎても、決めておいた時刻で打つ
  let own = 0, miss = 0;
  for (let i = 0; i < 40; i++) {
    clock += 1e7;
    let s = g.init(2, 900 + i, { rules: rulesOf(g), prev: null });
    s = g.apply(s, { ...g.referee(s).move, p: -1 });
    seedRandom(i);
    g.cpu(s, s.to, s.rules, undefined, true);
    clock += s.d + windowOf(s.d, s.win) + 1200;
    const m = g.cpu(s, s.to, s.rules, clock, true);
    if (m?.t === 'hit') own++; else miss++;
  }
  check(own === 40 && !miss, '羽根つき: 始めから CPU の席は、読み込み直しでは落とさない', `${own}/40`);
}

// ---- ③大縄とび: 画面が止まっていた間・開き直した所の縄を、引っかかりに数えない。見ている間の縄は数える
{
  const play = (from, to, loc, miss = [], step = 30) => { for (let t = from; t <= to; t += step) { const k = missedRope(loc, t, TIMES); if (k !== null) miss.push(k); } return miss; };
  const fresh = () => ({ presses: [], judged: 0, seen: -Infinity, safe: 0 });
  check(play(0, TIMES[2] + 500, fresh()).join() === '0,1,2', '大縄とび: 跳ばなければ1本目から引っかかる');
  const jump = fresh();
  jump.presses = TIMES.slice(0, 8);
  check(play(0, TIMES[7] + 300, jump).length === 0, '大縄とび: 跳んでいれば引っかからない');
  const back = TIMES[7] + 300 + 3500;
  const m = play(back, back + 1900, jump);
  check(!m.length, '大縄とび: 3.5秒止まって戻っても、いない間の縄で減らない', m.join());
  check(play(back + 1930, back + 6000, jump).length > 0, '大縄とび: 戻って2秒たてば、また引っかかる');
  const re = play(20000, 21900, fresh());
  check(!re.length, '大縄とび: 開き直した瞬間に減らない', re.join());
}

// ---- ④main.js: CPU の入らないゲームで待合室を見に行った人の席は10秒待つ。部屋を出た人の席は待たない
{
  const src = fs.readFileSync(new URL('../../app/js/main.js', import.meta.url), 'utf8');
  const i = src.indexOf('let cpuSeq = 0;'), j = src.indexOf('\n}\n', src.indexOf('function scheduleCpu('));
  assert.ok(i > 0 && j > i, 'main.js に scheduleCpu が無い');
  const go = (noCpu, act) => {
    let now = 1e9, q = [], moved = null;
    const args = [];
    const S = { isHost: true, mode: 'online', order: ['h', 'b'], members: ['h', 'b'], away: [], moves: [], cpuKeys: [], gameId: 'g', round: 1, rules: {} };
    const g = { multi: true, realtime: true, noCpu, canAct: (s, p) => p === 1, result: () => null, cpuDelay: (s, p, t) => { args.push(t); return 1500; }, cpu: (s, p, r, t) => { args.push(t); return { t: 'skip' }; }, apply: (s, m) => m };
    const plays = (id) => !S.members.includes(id) || S.away.includes(id);
    const env = { S, performance: { now: () => now }, setTimeout: (f, ms) => q.push({ f, at: now + ms }), cpuPlays: plays, isCpu: () => false, lookGone: () => false, lookTook: new Set(), replay: () => ({}), rulesOf: () => ({}), pushMove: () => { moved ??= now - 1e9; }, cpuOnlyLeft: () => false, FF_DELAY_MS: 200, CPU_DELAY_MS: 700, flyLeft: () => 0, render: () => sched() };
    const fn = new Function(...Object.keys(env), src.slice(i, j + 2) + '\nreturn scheduleCpu;')(...Object.values(env));
    const sched = () => { if (moved === null) fn(g, {}, null); };
    const wait = (ms) => { const end = now + ms; for (;;) { q.sort((x, y) => x.at - y.at); if (!q.length || q[0].at > end) break; const x = q.shift(); now = Math.max(now, x.at); x.f(); } now = end; };
    act({ S, sched, wait });
    return { moved, args };
  };
  const look = (ms) => ({ S, sched, wait }) => { sched(); wait(20000); S.away = ['b']; sched(); wait(ms); S.away = []; sched(); wait(30000); };
  check(go(true, look(2000)).moved === null && go(true, look(9000)).moved === null, 'main.js: 待合室を2秒・9秒見て戻っても、席の手を送らない（CPU の入らないゲーム）');
  check(go(true, look(12000)).moved === 30000, 'main.js: 待合室へ行ったまま10秒たったら打つ');
  check(go(true, ({ S, sched, wait }) => { S.members = ['h']; sched(); wait(20000); }).moved === 1500, 'main.js: 部屋を出た人の席は待たずに打つ');
  check(go(true, ({ S, sched, wait }) => { S.away = ['b']; sched(); wait(3000); S.members = ['h']; S.away = []; sched(); wait(20000); }).moved === 4500, 'main.js: 待っている間に部屋を出たら、すぐ打つ予約に替える');
  check(go(true, ({ S, sched, wait }) => { S.away = ['b']; sched(); wait(6000); S.away = []; sched(); wait(1000); S.away = ['b']; sched(); wait(9000); S.away = []; sched(); wait(9000); }).moved === null, 'main.js: 戻ってまた行ったら、10秒を数え直す');
  const r = go(false, ({ S, sched, wait }) => { sched(); wait(20000); S.away = ['b']; sched(); wait(5000); });
  check(r.moved === 21500 && r.args.length === 2 && r.args.every((t) => t === 1e9 + 20000), 'main.js: ふつうのゲームは待たず、代わった時刻を cpu と cpuDelay に渡す', JSON.stringify(r));
}

performance.now = realNow;
Math.random = realRandom;
for (const b of bad) console.error('NG  ' + b);
assert.equal(bad.length, 0, `${bad.length}件が落ちた`);
console.log(`OK  tenken1224-t（同時に動く遊び ${seen}本）`);
