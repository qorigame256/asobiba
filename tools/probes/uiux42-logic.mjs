// 2026-12-29 の UI・UX の42回目で足した、画面に頼らない部分の確認（node tools/probes/uiux42-logic.mjs。1秒。tools/test-logic.mjs からも、別のプロセスで流す）。
//   先に出す名前の小窓の写し（app/index.html）が元のファイルと合っているか・メダル（app/js/native.js の実績）の数え方と棚の並び・メダルの絵があるか・古い画面の知らせの版の比べ方と、押したあとの進み方・最上位の await が無いか。
//   画面の確かめは tools/probes/uiux42.mjs、壊す確認の計画は tools/break-plans/uiux42-logic.json（「古い画面の知らせ」からあとは review1231-early.json）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { build } from '../make-early.mjs';

const app = new URL('../../app/', import.meta.url);

assert.equal(fs.readFileSync(new URL('index.html', app), 'utf8') === build(), true, '先に出す小窓: index.html の写しが古い（style.css の小窓・色の組・MARKS を変えたら、node tools/make-early.mjs を流す）');

const box = new Map();
globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
const { medals, seedMedals, initNative, notePlayed, noteResult, noteRoomSize } = await import('../../app/js/native.js');
const show = () => medals().map((m) => `${m.id}:${m.ok ? '○' : m.left}`).join(' ');
const saved = () => JSON.parse(box.get('bg-achv'));

initNative({ games: 148 });
assert.equal(show(), 'firstwin:まだ win10:0/10 win50:0/50 streak3:0/3 human:まだ kinds5:0/5 kinds20:0/20 kindsall:0/148 cpuhard:まだ room5:まだ', 'メダル: 棚の並びと、まだのときの字');
assert.deepEqual(medals().map((m) => m.name), ['初勝利', '10勝', '50勝', '3連勝', '人と対局', '5種類', '20種類', '全種類', 'つよい CPU', '5人部屋'], 'メダル: 棚の短い名前');
assert.deepEqual(fs.readdirSync(new URL('img/medal/', app)).sort(), medals().map((m) => `${m.id}.webp`).sort(), 'メダル: 絵が1つずつある（足したら node tools/make-achievement-art.mjs）');

// 前からある記録で、最初に1回だけ埋める
assert.equal(seedMedals({ wins: 21, played: ['nim', 'shogi', 'gomoku', 'mancala'], human: true, cpuhard: false }), true, 'メダル: 前からある記録で、もう取れている分がある');
assert.equal(show(), 'firstwin:○ win10:○ win50:21/50 streak3:1/3 human:○ kinds5:4/5 kinds20:4/20 kindsall:4/148 cpuhard:まだ room5:まだ', 'メダル: 前からある記録で埋まる');
assert.equal(seedMedals({ wins: 99, played: [], human: false, cpuhard: true }), false, 'メダル: 2回目からは埋めない');
assert.equal(saved().wins, 21, 'メダル: 2回目の埋め直しで数が変わらない');

// 新しく取った分だけを返す（結果のあとの札に出す）
assert.deepEqual(notePlayed('nim'), [], 'メダル: もう遊んだ遊びでは増えない');
assert.deepEqual(notePlayed('dots'), ['kinds5'], 'メダル: 5種類目');
assert.deepEqual(noteResult('a:1', { won: true, beatHardCpu: false, withHuman: false }), [], 'メダル: 1勝目では取れない（もう取ってある）');
assert.deepEqual(noteResult('a:1', { won: true, beatHardCpu: true, withHuman: false }), [], 'メダル: 同じ対局は2回数えない');
assert.equal(saved().wins, 22, 'メダル: 同じ対局を数えていない');
assert.deepEqual(noteResult('a:2', { won: true, beatHardCpu: true, withHuman: true }), ['cpuhard'], 'メダル: つよい CPU に勝った');
assert.deepEqual(noteResult('a:3', { won: false, beatHardCpu: false, withHuman: true }), [], 'メダル: 負けでは取れない');
assert.equal(saved().streak, 0, 'メダル: 負けたら連勝は0から');
assert.deepEqual(['a:4', 'a:5', 'a:6', 'a:7'].map((k) => noteResult(k, { won: true, beatHardCpu: false, withHuman: true }).join()), ['', '', 'streak3', ''], 'メダル: 3連勝は3つ目で1回だけ');
assert.deepEqual([4, 5, 6].map((n) => noteRoomSize(n).join()), ['', 'room5', ''], 'メダル: 5人そろったら1回だけ');
assert.equal(show(), 'firstwin:○ win10:○ win50:27/50 streak3:○ human:○ kinds5:○ kinds20:5/20 kindsall:5/148 cpuhard:○ room5:○', 'メダル: 棚に出る形');

// 記録の無い端末では、取れた分が無い
box.clear();
assert.equal(seedMedals({ wins: 0, played: [], human: false, cpuhard: false }), false, 'メダル: 記録の無い端末では、新しい印を付けない');
assert.equal(medals().filter((m) => m.ok).length, 0, 'メダル: 記録の無い端末では1つも取れていない');

// 古い画面の知らせ（main.js の verBand・oldScreen）: 版は公開した時刻の秒。同じ公開でも、公開サイトは返すサーバーによって2〜3秒ずれるので、近い版は同じと見る。別の公開（いままでのいちばん短い間隔は8分）は知らせる
const main = fs.readFileSync(new URL('js/main.js', app), 'utf8');
const pick = (re) => { const m = re.exec(main); assert.ok(m, `main.js に ${re} が無い`); return m[0]; };
const look = new Function('MY_VER', 'theirs', 'tried', 'noGame', 'IS_APP', [ // 自分の版・部屋のもう1人の版・前に帯を押したときの版・この画面の知らない遊びの部屋か・アプリ版か → 帯と札
  'const S = { mode: "online", myId: "me", members: ["me", "x"], vers: { x: theirs }, noGame }, verLoad = null, loadNew = null, drawVer = () => {};',
  'const sessionStorage = { getItem: () => tried }, document = { createElement: () => ({}) };',
  pick(/^const UPD_KEY = .*$/m), pick(/^const VER_GAP = .*$/m), pick(/^const oldScreen = .*$/m), pick(/^function verBand\(\) \{[\s\S]*?^\}$/m),
  'return (verBand() ? "帯" : "") + (oldScreen("x") ? "札" : "");',
].join('\n'));
const T = Math.floor(Date.parse('2026-12-31T14:11:11Z') / 1000);
for (const [mine, theirs, tried, want, what] of [
  [T, T + 2, null, '', '同じ公開の2秒のずれ'], [T + 2, T, null, '', '同じ公開の2秒のずれ（こちらが遅い）'], [T, T + 3, null, '', '同じ公開の3秒のずれ'], [T + 3, T, null, '', '同じ公開の3秒のずれ（こちらが遅い）'],
  [T, T + 480, null, '帯', '相手が8分あとの公開'], [T + 480, T, null, '札', '相手が8分前の公開'], [T, -1, null, '札', '版を送らない前の版の人'], [T, 0, null, '', '相手の版が分からない'], [0, T, null, '', '自分の版が分からない'],
  [T, T + 480, String(T + 480), '', '押しても新しくならなかった公開'], [T, T + 480, String(T + 478), '', '押しても新しくならなかった公開（別のサーバーの時刻）'], [T, T + 960, String(T + 480), '帯', '押したあとの、次の公開'],
]) assert.equal(look(mine, theirs, tried, false, false), want, `古い画面: ${what}`);
assert.equal(look(0, 0, null, true, false), '帯', '古い画面: 知らない遊びの部屋（版が分からなくても出す）');
assert.equal(look(0, 0, null, true, true), '', '古い画面: アプリ版では、知らない遊びの部屋でも帯を出さない（読み込み直しても新しくならない）');

// 帯を押したあと（main.js の loadNew）: 画面の本体が取れないときは、読み込み直さずに元の帯へ戻す。電波と時計は代用品で、返事と時間切れをここから1つずつ起こす
{
  const w = { asks: [], timers: [], toasts: [], reloads: 0, seen: [] }, kept = new Map();
  const press = new Function('w', 'kept', [
    'let verLoad = null; const drawVer = () => { w.seen.push(verLoad ? verLoad.n + "/" + verLoad.all : "元の帯"); }, toast = (t) => w.toasts.push(t);',
    'const fetch = (u) => new Promise((ok, no) => w.asks.push({ u, ok: () => ok({ ok: true, arrayBuffer: async () => null }), no: () => no(new Error("電波なし")) }));',
    'const setTimeout = (f, ms, ...a) => w.timers.push({ ms, go: () => f(...a) }), sessionStorage = { setItem: (k, v) => kept.set(k, v) };',
    'const location = { href: "https://a.test/?room=ABCDE", origin: "https://a.test", reload: () => { w.reloads += 1; } };',
    'const performance = { getEntriesByType: () => ["https://a.test/js/a.js", "https://a.test/css/b.css", "https://b.test/c.js", "https://a.test/img/d.png"].map((name) => ({ name })) };',
    pick(/^const UPD_KEY = .*$/m), pick(/^const pageThere = .*$/m), pick(/^async function loadNew\(to\) \{[\s\S]*?^\}$/m), 'return () => { loadNew(5); };',
  ].join('\n'))(w, kept);
  const tick = () => new Promise((r) => { setImmediate(r); });
  const answer = async (...how) => { for (const [i, k] of how) w.asks[i]?.[k](); await tick(); };
  const now = () => ({ asks: w.asks.length, seen: w.seen.at(-1), toasts: w.toasts.length, reloads: w.reloads, upd: kept.get('bg-upd') ?? null });
  press();
  await answer([0, 'no']);
  assert.deepEqual(now(), { asks: 1, seen: '元の帯', toasts: 1, reloads: 0, upd: null }, '帯を押す: 電波が無ければ、ファイルを取りに行かずに、すぐ元の帯へ戻す');
  press();
  await answer([1, 'ok']);
  await answer([2, 'ok']);
  assert.deepEqual([w.asks.slice(2).map((a) => a.u), now().seen], [['https://a.test/js/a.js', 'https://a.test/css/b.css'], '1/2'], '帯を押す: 読み込んである自分の .js と .css を取り直す');
  w.timers.findLast((x) => x.ms === 30000).go();
  await tick();
  await answer([4, 'no']);
  assert.deepEqual(now(), { asks: 5, seen: '元の帯', toasts: 2, reloads: 0, upd: null }, '帯を押す: 途中で電波が切れて30秒たったら、読み込み直さずに元の帯へ戻す');
  press();
  await answer([5, 'ok']);
  await answer([3, 'ok']); // 前の回に頼んだ分が、いまごろ届いた
  assert.deepEqual([w.asks.length, now().seen], [8, '0/2'], '帯を押す: 前の回の残りが遅れて届いても、押し直した回の数に入れない');
  await answer([6, 'ok'], [7, 'no']);
  await answer([8, 'ok']);
  assert.deepEqual(now(), { asks: 9, seen: '2/2', toasts: 2, reloads: 1, upd: '5' }, '帯を押す: 取り直しが済んだら（一部が取れなくても）読み込み直す');
}

// 招待の小窓の「↻ もう一度」（index.html の E.show）: 画面の本体が取れるときだけ読み込み直し、取れなければ小窓に戻す（電波の無いまま読み込み直すと、ブラウザのエラーの画面になる）。電波と時計は上と同じ代用品
{
  const src = /^ {6}E\.show = function \(\) \{[\s\S]*?^ {6}\};$/m.exec(fs.readFileSync(new URL('index.html', app), 'utf8'))?.[0];
  assert.ok(src, 'もう一度: index.html の E.show が無い');
  const w = { asks: [], timers: [], reloads: 0, says: [], name: 'まえ', saved: null, shown: '' };
  const E = new Function('w', [
    'const E = { bad: "net" }, check = () => {}, say = (t) => w.says.push(t), clean = (s) => s, store = (k, v) => { w.saved = v; }, input = { get value() { return w.name; } };',
    'const button = (t) => ({ t }), bar = { lastChild: "帯", style: { setProperty: (k, v) => { w.width = v; } }, replaceChild: (a, b) => { bar.lastChild = a; w.shown = a.t ?? a; w.button = a.t ? a : null; } };',
    'const fetch = (u, o) => new Promise((ok, no) => w.asks.push({ u, how: o?.cache, ok: () => ok({ ok: true, arrayBuffer: async () => null }), no: () => no(new Error("電波なし")) }));',
    'const setTimeout = (f, ms, ...a) => w.timers.push({ ms, go: () => f(...a) }), clearTimeout = (n) => { if (w.timers[n - 1]) w.timers[n - 1].go = () => {}; }, clearInterval = () => {};',
    'const location = { href: "https://a.test/?room=ABCDE", origin: "https://a.test", reload: () => { w.reloads += 1; } };',
    'const performance = { getEntriesByType: () => ["https://a.test/js/a.js", "https://a.test/css/b.css", "https://b.test/c.js"].map((name) => ({ name })) };',
    src, 'return E;',
  ].join('\n'))(w);
  const tick = () => new Promise((r) => { setImmediate(r); });
  const answer = async (...how) => { for (const [i, k] of how) w.asks[i]?.[k](); await tick(); await tick(); };
  const now = () => ({ asks: w.asks.length, shown: w.shown, say: w.says.at(-1), reloads: w.reloads, saved: w.saved });
  const back = { shown: '↻ もう一度', say: '読み込めませんでした', reloads: 0, saved: null };
  E.show();
  w.button.onclick();
  assert.deepEqual([now(), w.asks[0].u, w.asks[0].how], [{ asks: 1, shown: '帯', say: '読み込んでいます…', reloads: 0, saved: null }, 'https://a.test/?room=ABCDE', 'reload'], 'もう一度: 押したら、先に画面の本体を取りに行く');
  await answer([0, 'no']);
  assert.deepEqual(now(), { asks: 1, ...back }, 'もう一度: 電波が無ければ、読み込み直さずに小窓に戻す');
  w.button.onclick();
  w.timers.findLast((x) => x.ms === 10000)?.go();
  await tick(); await tick();
  assert.deepEqual(now(), { asks: 2, ...back }, 'もう一度: 10秒待っても取れなければ、小窓に戻す');
  E.bad = 'mix'; // 新しいファイルと古いファイルが混ざった
  w.button.onclick();
  assert.deepEqual([w.asks.slice(2).map((a) => a.u + ' ' + a.how), w.shown], [['https://a.test/js/a.js no-cache', 'https://a.test/css/b.css no-cache'], '帯'], 'もう一度: 混ざったときは、読み込んである自分の .js と .css を取り直す');
  await answer([2, 'ok']);
  w.timers.findLast((x) => x.ms === 30000)?.go(); // 途中で電波が切れて、30秒たった
  await answer([4, 'no']);
  assert.deepEqual(now(), { asks: 5, ...back }, 'もう一度: 途中で電波が切れて30秒たったら、読み込み直さずに小窓に戻す');
  const n = w.timers.length;
  await answer([3, 'no']); // 取り直しを頼んだ残りが、いまごろ終わった
  for (const x of w.timers.slice(n)) x.go();
  await tick();
  assert.deepEqual(now(), { asks: 5, ...back }, 'もう一度: 小窓に戻したあとで残りが終わっても、ひとりでに読み込み直さない');
  w.button.onclick();
  await answer([5, 'ok'], [6, 'no']);
  w.timers.findLast((x) => x.ms === 0)?.go();
  w.name = 'あと';
  await answer([7, 'ok']);
  assert.deepEqual(now(), { asks: 8, shown: '帯', say: '読み込んでいます…', reloads: 1, saved: 'あと' }, 'もう一度: 画面の本体が取れたら、待つ間に打ち直した名前を残して読み込み直す');
  E.show();
  w.button.onclick();
  assert.equal(w.timers.at(-1).ms, 10000, 'もう一度: 取り直しが1つも届かないうちは、10秒で見切る（画面の本体を見る10秒と足して20秒で押し直せる）');
  E.taken = true;
  await answer([8, 'ok'], [9, 'ok']);
  w.timers.findLast((x) => x.ms === 0)?.go();
  await answer([10, 'ok']);
  assert.equal(w.reloads, 1, 'もう一度: 待つ間に main.js が動き出して引き継いだら、読み込み直さない');
}

// 読み込んだファイルの覚えは既定で250件まで。どの開き方でも増やしておく（招待の小窓の帯の長さと、main.js の loadNew が取り直すファイルの一覧に使う。溢れた分は、古い控えのまま残る）
{
  const head = /<script>\n([^<]*var E = null;[\s\S]*?)<\/script>/.exec(fs.readFileSync(new URL('index.html', app), 'utf8'))?.[1];
  assert.ok(head, '読み込んだファイルの覚え: index.html の頭の台本が無い');
  const none = { getItem: () => null }, el = { classList: { add() {} }, dataset: {} };
  for (const [what, search] of [['招待のリンクで開いたとき', '?room=ABCDE'], ['ふつうに開いたとき', '']]) {
    let size = 250;
    new Function('window', 'document', 'location', 'localStorage', 'sessionStorage', 'performance', head)({}, { write() {}, documentElement: el, head: { appendChild() {} }, createElement: () => ({}) }, { search }, none, none, { setResourceTimingBufferSize: (n) => { size = n; } });
    assert.equal(size, 800, `読み込んだファイルの覚え: ${what}`);
  }
}

// 先に出す小窓は、全部届いた（window の load）のに main.js が引き継いでいなければ「読み込めませんでした」を出す（index.html の E.fail）。
// main.js から読むファイルの最上位に await があると、load のほうが先に来て、読めている人にも出てしまう（動き出せば引き継ぐが、それまで「読み込めませんでした」と出る）
let err = null;
try { createRequire(import.meta.url)('../../app/js/main.js'); } catch (e) { err = e; } // 画面が無いので必ず途中で止まる。最上位の await は、動かす前にこの印で分かる
assert.notEqual(err?.code, 'ERR_REQUIRE_ASYNC_MODULE', '先に出す小窓: main.js から読むファイルの最上位に await がある（招待の画面に、動き出すまで「読み込めませんでした」が出る）');

console.log('uiux42-logic OK');
