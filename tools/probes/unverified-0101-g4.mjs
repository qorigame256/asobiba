// docs/未確認のもの.md の盤のゲームの項目に残っていた、画面で見ていない動きと見え方を確かめる台本（2027-01-01。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-0101-g4.mjs [名前 …]
//   akari-move3・akari-move4 … 灯りの陣取りの引っ越しを3人・4人の盤で（人2人と CPU）: 元のマスの点線の輪と移った灯りが全部の画面で同じ・マウスをのせた移す先で、もらえる所と手放す所が光る・
//                   2回押して置くでは1回目が薄い灯りだけで、別のマスへ移せて、手は1つだけ
//   akari-cut     … 灯りの陣取り: 引っ越した灯りが飛んでいる間に次の手が届いて描き直されても、灯りはいつも1つに見える（消えない・2つにならない）
//   akari-rows    … 灯りの陣取り: 引っ越し・隠し灯りの一言が出たり消えたりしても、盤の場所が変わらない
//   kousen-again  … 光線の鏡: 光った手のあと同じ人の番が続くときの、見出し・押せるマス・順番の帯・「先」の印
//   kabe-fly      … かべ置きレース: 置いた壁が置いた人の丸から飛んで、2台とも同じマスの間に着く（よこ・たて）。ゲストの画面では自分の丸が下
//   hasami-slide・utsuri-slide … はさみ将棋（浮いたまま滑って下りる）・色うつり四目の、動かした駒の滑り方
//   time-3・time-4 … 3人・4人の盤のゲーム全部で、順番の帯の札の下の考えた時間が、分が2けたになっても幅 390・375・320 に収まり、隣とも下の字とも重ならない（字の大きさ「大きい」でも）
//   yubi-say      … 指スマ・あっち向いてホイ・じゃんけん階段・ためてビーム・せりあいの結果の帯が、言葉の途中で折れない
//   watch-long・watch-long2 … 観戦の人の画面: 10文字の名前でも、形勢の帯と名前が画面からはみ出さない（形勢を数える盤のゲーム全部。幅390・320、ふつうの字と「大きい」）
//   marks-dark    … 指スマの数え上げの番号の丸と、将棋の詰みの × が、明るい色と暗い色の組3つのどれでも読める（字とすぐ後ろの地の明るさの差3以上）
//   dark-billiards・dark-mahjong（始め）・dark-mahjong2（途中と局の結果）・dark-mahjong3（結果）・dark-shogi … エイトボール・割れ目・王手将棋の始め・途中・結果を、暗い色の組3つと字の大きさ「大きい」で（沈む字・切れる字・重なる字が無い）
// APP=<フォルダ> を付けると、app/ の代わりにその写しを見せる（直しを当てた写しの確かめ）。壊す確認の計画は tools/break-plans/unverified-0101-g4.json。
// G4_SCENE=<場面かゲームの id,…> を付けると、time-*・marks-dark・watch-long*・dark-* は、その場面だけを測る（壊す確認を短く流すため。ふだんは付けない）。
// 届く時刻を狙う確かめと、部屋をいくつも開く確かめは、同じブラウザの中だけの部屋（localRoom）で流す。公開の中継サーバーには、run-checks.mjs が開く1人の部屋しか増えない。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { GAMES, ownerMark, ruleEvals } from '../play-common.mjs';
import { who, near, from, record, take, slide } from './unverified-1229b.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [], g1 = ['--guests', '1', ...APP], g0 = ['--guests', '0', ...APP], r = (...x) => x.flatMap((v) => ['--rule', v]), max = 150;
const part = (k) => !process.env.G4_SCENE || process.env.G4_SCENE.split(',').includes(k);
export const checks = {
  'akari-move3': { game: 'akari', args: [...g1, ...r('players=3', 'move=true')], max },
  'akari-move4': { game: 'akari', args: [...g1, ...r('players=4', 'move=true')], max },
  'akari-cut': { game: 'akari', args: g0, max },
  'akari-rows': { game: 'akari', args: g0, max },
  'kousen-again': { game: 'kousen', args: g1, max },
  'kabe-fly': { game: 'kabe', args: g1, max },
  'hasami-slide': { game: 'hasami', args: g1, max },
  'utsuri-slide': { game: 'utsuri', args: g1, max },
  ...Object.fromEntries(['time-3', 'time-4', 'yubi-say', 'watch-long', 'watch-long2', 'marks-dark', 'dark-billiards', 'dark-mahjong', 'dark-mahjong2', 'dark-mahjong3', 'dark-shogi'].map((k) => [k, { game: 'tictactoe', args: g0, max }])),
};
export default kit({
  'akari-move3': (c) => akariMove(c, 3), 'akari-move4': (c) => akariMove(c, 4), 'akari-cut': akariCut, 'akari-rows': akariRows, 'kousen-again': kousenAgain, 'kabe-fly': kabeFly,
  'hasami-slide': (c) => slideAll(c, '.sg-piece', [[0, 76, 31], [1, 3, 48], [0, 31, 35]], 81, true, [1, 48, 12]),
  'utsuri-slide': (c) => slideAll(c, '.ut-disc', [[0, 7, 1], [1, 28, 34], [0, 13, 12]], 36, false, [1, 34, 33]),
  'time-3': (c) => times(c, 3), 'time-4': (c) => times(c, 4), 'yubi-say': yubiSay, 'watch-long': (c) => watchLong(c, 0), 'watch-long2': (c) => watchLong(c, 1), 'marks-dark': marksDark, 'dark-billiards': darkBilliards, 'dark-mahjong': darkMahjong, 'dark-mahjong2': (c) => darkMahjong2(c, false), 'dark-mahjong3': (c) => darkMahjong2(c, true), 'dark-shogi': darkShogi,
});

/* ---------- 部品 ---------- */
export { localRoom }; // review0101-main.mjs も使う
// ページ p の人が m を打ち、全員の画面の局面が変わるまで待つ
async function act(ctx, p, m) {
  const was = await Promise.all(ctx.pages.map((x) => q(x, () => JSON.stringify(window.__s))));
  await q(p, (m) => window.__o.onMove(m), m);
  const got = await Promise.all(ctx.pages.map((x, i) => waitFor(x, (w) => JSON.stringify(window.__s) !== w, was[i], 6000)));
  if (!got.every(Boolean)) ctx.ok(`前提: 手が全部の画面に届く（${JSON.stringify(m)}）`, false, got);
}
const seatPage = async (ctx, seat) => { for (const p of ctx.pages) if ((await q(p, () => window.__o.me)) === seat) return p; return null; };
// 描き替えごとに、fn の返す値を時刻つきで window.__w に書き留める
const watch = (p, fn, arg = null) => q(p, ([src, arg]) => {
  const f = eval(`(${src})`), id = (window.__wid = (window.__wid ?? 0) + 1);
  window.__w = [];
  const go = () => { if (window.__wid !== id) return; window.__w.push({ t: performance.now(), v: f(arg) }); requestAnimationFrame(go); };
  requestAnimationFrame(go);
}, [String(fn), arg]);
const watched = (p) => q(p, () => { window.__wid++; return window.__w; });
// 「⚙ 部屋のメニュー」の「👓 見やすさ」で、k の行の「使う」か「大きい」を押す
async function view(ctx, p, k, text) {
  await ctx.menu(p, '見やすさ');
  await p.click(`.pv-${k} ~ .view-seg button:has-text("${text}")`);
  await p.keyboard.press('Escape');
  await ctx.sleep(500);
}

/* ---------- 同じブラウザの中だけの部屋 ---------- */
// 中継サーバーの代わり（unverified-1226-u6.mjs と同じ物）。同じ入れ物の画面どうしに 15 ミリ秒ほどで届く
const FAKE_MQTT = `window.mqtt = { connect() {
  const ls = {}, bc = new BroadcastChannel('g4-mqtt'); let topic = null, open = true;
  const emit = (e, ...a) => (ls[e] || []).forEach((f) => f(...a));
  const c = { on(e, f) { (ls[e] = ls[e] || []).push(f); return c; }, subscribe(t, o, cb) { topic = t; setTimeout(() => cb && cb(null), 5); },
    publish(t, p) { if (!open) return; bc.postMessage([t, p]); setTimeout(() => { if (open && t === topic) emit('message', t, p); }, 15); }, end() { open = false; bc.close(); }, stream: { destroy() {} } };
  bc.onmessage = (e) => { if (open && e.data[0] === topic) emit('message', e.data[0], e.data[1]); };
  setTimeout(() => emit('connect'), 10); return c; } };`;
const { ownerKey, storeKey } = ownerMark();
// 部屋を作り、names の人を入れて待合室で止める。返す物は ctx と同じ形（from・act などにそのまま渡せる）。window.__skew を足すと、その画面の時計（Date.now）が進む
async function localRoom(ctx, game, { rules = [], late = [], full = false, me = 'ホスト', names = [], w = 390, h = 844, dsf = 2, tag = game, ls = {} } = {}) { // ls: 始めから覚えているもの（localStorage。全員の画面に）
  const box = await ctx.host.context().browser().newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, locale: 'ja-JP' });
  await box.route(/mqtt(\.min)?\.js/, (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE_MQTT }));
  const open = async (name, mine) => {
    const p = await box.newPage();
    p.setDefaultTimeout(20000);
    ctx.watchErr(`${tag}の${name}`, p);
    await p.addInitScript((mine) => { // 覚え（localStorage）はタブごとに分ける（別の端末と同じ）
      const m = new Map(Object.entries(mine)), now = Date.now;
      Object.defineProperty(window, 'localStorage', { value: { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } });
      window.__skew = 0;
      Date.now = () => now() + window.__skew;
    }, mine);
    return p;
  };
  const enter = async (p, name) => { await p.fill('#ask-name', name); await p.press('#ask-name', 'Enter'); };
  const host = await open('ホスト', { ...ls, [storeKey]: ownerKey }), guests = [];
  await host.goto(ctx.base);
  await host.click(`.game-cat:not([data-cat="fav"]) .tile[data-id="${game}"]`);
  await host.click('button:has-text("部屋を作る")');
  await enter(host, me);
  await host.waitForSelector('#dock button:has-text("始める")');
  for (const x of ruleEvals(game, rules)) await host.evaluate(x.eval);
  const code = new URL(host.url()).searchParams.get('room');
  for (const name of names) {
    const p = await open(name, ls);
    await p.goto(`${ctx.base}?room=${code}`);
    await enter(p, name);
    await p.waitForSelector('#screen-play:not([hidden])');
    guests.push(p);
  }
  for (let i = 0; full && i < 10 && (await host.locator('[data-keep="cpu-plus"]').count()); i++) { await host.click('[data-keep="cpu-plus"]'); await ctx.sleep(120); } // 空きが無くなるまで CPU を足す
  for (const x of ruleEvals(game, late)) await host.evaluate(x.eval); // 人が入ると人数の設定が動くゲーム（3人目が入ると、将棋は3人の盤・麻雀は3人麻雀になる）を、そのあとで決め直す
  const readyAll = async () => { for (const p of guests) await p.click('#dock button:has-text("準備OK")', { timeout: 3000 }).catch(() => {}); };
  return { ...ctx, ok: (l, v, i) => ctx.ok(`${tag}: ${l}`, v, i), game, host, guests, pages: [host, ...guests], readyAll, close: () => box.close().catch(() => {}),
    stay: () => q(host, () => { const v = Date.now(); Date.now = () => v; }) }; // 決着の動きが済んでから呼ぶ: 部屋を作った人の時計を止め、「もう一回」の OK がそろわない20秒で待合室へ戻らないようにする
}

/* ---------- 灯りの陣取り ---------- */
const lampsOf = (put, last = put.at(-1)[0]) => { const lamps = Array(81).fill(null); for (const [c, p] of put) lamps[c] = p; return { lamps, order: put.map((x) => x[0]), last }; };
// 盤に出ている灯り・点線の輪・陣地の色
const akariLook = (p) => q(p, () => {
  const cells = [...document.querySelectorAll('.ak-grid > .ak-cell')], seat = (e) => [...e.classList].find((x) => /^p\d$/.test(x)) ?? '-';
  const box = (e, k = 0) => { const b = e.getBoundingClientRect(); return [b.left + b.width * k, b.top + b.height * k, b.right - b.width * k, b.bottom - b.height * k]; };
  const lamps = [], was = [];
  cells.forEach((c, i) => {
    const l = c.querySelector('.ak-lamp:not(.ak-hit)'), a = getComputedStyle(c, '::after');
    if (l && Number(getComputedStyle(l).opacity) > 0.05) lamps.push({ i, p: seat(l), b: box(l) });
    if (c.classList.contains('ak-was')) was.push({ i, b: box(c, 0.18), line: `${a.borderTopStyle} ${a.borderTopWidth}`, lamp: !!l });
  });
  const hit = was.length && lamps.some((l) => Math.min(l.b[2] + 4, was[0].b[2]) - Math.max(l.b[0] - 4, was[0].b[0]) > 0 && Math.min(l.b[3] + 4, was[0].b[3]) - Math.max(l.b[1] - 4, was[0].b[1]) > 0); // 4: いま置いた灯りの白い縁
  return { lamps: lamps.map((l) => `${l.i}${l.p}`).join(), was: was.map((w) => `${w.i} ${w.line}${w.lamp ? ' 灯りもある' : ''}`).join(), hit, own: cells.map(seat).join('') };
});
// 陣地の色どうし・灯りの色どうしの離れ方（0〜441。いちばん近い2人の分）
const akariColors = (p) => q(p, () => {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const near = (L) => Math.round(Math.min(...L.flatMap((a, i) => L.slice(i + 1).map((b) => Math.hypot(...a.map((v, k) => v - b[k]))))));
  const seats = [...Array(window.__s.n).keys()], own = seats.map((i) => document.querySelector(`.ak-cell.own.p${i}:not(.wave)`) ?? document.querySelector(`.ak-cell.own.p${i}`));
  return { 陣地: near(own.map((e) => rgb(getComputedStyle(e).backgroundColor))), 灯り: near(seats.map((i) => rgb(getComputedStyle(document.documentElement).getPropertyValue(`--p${i}`).trim()))) };
});
// 引っ越し先にのせたときに光るはずのマス（pv: 新しく自分の陣地になる所・lose: ほかの人の陣地か自分の陣地だったのに変わる所）
const akariWant = (p, a, b) => q(p, ([a, b]) => {
  const s = window.__s, k = s.k, d = (x, y) => (Math.floor(x / k) - Math.floor(y / k)) ** 2 + ((x % k) - (y % k)) ** 2;
  const own = (L) => [...Array(k * k).keys()].map((x) => { const m = Math.min(...L.map(([c]) => d(c, x))), w = new Set(L.filter(([c]) => d(c, x) === m).map(([, z]) => z)); return w.size === 1 ? [...w][0] : -1; });
  const L = s.order.map((c) => [c, s.lamps[c]]), now = own(L), then = own([...L.filter(([c]) => c !== a), [b, s.turn]]), pick = (f) => then.flatMap((v, x) => (f(v, now[x]) ? [x] : [])).join();
  return { pv: pick((v, w) => v === s.turn && w !== s.turn), lose: pick((v, w) => v !== s.turn && v !== w && w >= 0) };
}, [a, b]);
const akariHover = (p) => q(p, () => { const c = [...document.querySelectorAll('.ak-grid > .ak-cell')], ix = (k) => c.flatMap((e, i) => (e.classList.contains(k) ? [i] : [])).join(); return { pv: ix('pv'), lose: ix('pv-lose'), bg: c.map((e) => getComputedStyle(e).backgroundColor) }; });

async function akariMove(ctx, n) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  // 1人2つずつ置いてある所から、席0の番で始める
  const put = n === 3 ? [[10, 0], [16, 1], [64, 2], [40, 0], [24, 1], [56, 2]] : [[10, 0], [16, 1], [64, 2], [70, 3], [40, 0], [24, 1], [56, 2], [60, 3]];
  await from(ctx, lampsOf(put));
  const A = await seatPage(ctx, 0), B = await seatPage(ctx, 1), to = n === 3 ? 41 : 50;
  const cell = (p, c) => p.locator('.ak-grid > .ak-cell').nth(c), label = (p) => q(p, () => document.querySelector('.ak-move')?.textContent ?? null);
  // PC のマウスで: 引っ越し → 移す灯り → のせる → 押す
  const t = [await label(A)];
  await A.click('.ak-move'); t.push(await label(A));
  await cell(A, 40).click(); t.push(await label(A));
  ok('1 「引っ越し」を押すと、移す灯り・移す先の順に選べる', /引っ越し/.test(t[0]) && /移す灯りを選ぶ/.test(t[1]) && /移す先を選ぶ/.test(t[2]) && (await q(A, () => document.querySelectorAll('.ak-lamp.sel').length)) === 1, t);
  await A.mouse.move(4, 4); await sleep(450);
  const off = await akariHover(A);
  for (const c of [44, to]) {
    await cell(A, c).hover(); await sleep(450);
    const v = await akariHover(A), w = await akariWant(A, 40, c);
    ok(`2 ${c} にのせると、そこへ移したときに自分の陣地になる所と、手放す所が光る`, v.pv === w.pv && v.lose === w.lose && v.pv.length > 0, { v: [v.pv, v.lose], w });
    const x = Number(v.pv.split(',')[0]);
    ok(`3 ${c} にのせて光る所は、地の色も変わる`, v.bg[x] !== off.bg[x], [v.bg[x], off.bg[x]]);
  }
  await shot(A, `akari${n}-hover`);
  await A.mouse.move(4, 4); await sleep(450);
  const gone = await akariHover(A);
  ok('4 マウスを外すと、光っていた所が元に戻る', !gone.pv && !gone.lose && gone.bg.join() === off.bg.join(), [gone.pv, gone.lose]);
  await cell(A, to).click();
  const got = await Promise.all(pages.map((p) => waitFor(p, (c) => window.__s.moved?.to === c, to, 6000)));
  await sleep(1700);
  const L = await Promise.all(pages.map(akariLook));
  ok('5 引っ越しが全部の画面に届く', got.every(Boolean), got);
  for (const [i, v] of L.entries()) {
    ok(`6 ${who(i)}: 元のマスに点線の輪が出て、灯りは移った先にある`, v.was === '40 dashed 2px' && v.lamps.includes(`${to}p0`) && !v.lamps.includes('40p') && v.lamps.split(',').length === n * 2, [v.was, v.lamps]);
    ok(`7 ${who(i)}: 輪と灯りが重ならない`, !v.hit, [v.was, v.lamps]);
  }
  ok('8 灯り・輪・陣地が、どの画面でも同じ', L.every((v) => JSON.stringify(v) === JSON.stringify(L[0])), L.map((v) => v.own));
  out.colors = await akariColors(A);
  ok('9 どの2人の色も見分けられる（離れ方 40 以上）', out.colors.陣地 >= 40 && out.colors.灯り >= 40, out.colors);
  for (const [i, p] of pages.entries()) await shot(p, `akari${n}-moved-${i}`);

  // 次の人は「2回押して置く」で引っ越す
  await q(B, () => { const js = JSON.stringify; window.__sent = []; JSON.stringify = function (v, ...a) { if (v?.type === 'move' && Array.isArray(v.moves)) { const k = js.call(JSON, [v.moves.length, v.moves.at(-1)]); if (window.__sent.at(-1) !== k) window.__sent.push(k); } return js.call(this, v, ...a); }; });
  await view(ctx, B, 'twoTap', '使う');
  const was = await q(B, () => JSON.stringify([window.__s.order, window.__s.mv])), sent = async () => q(B, () => window.__sent.slice());
  const ghosts = (p, k) => q(p, (k) => [...document.querySelectorAll('.ak-grid > .ak-cell')].flatMap((e, i) => (e.classList.contains(k) && e.querySelector('.ak-lamp') ? [`${i} ${Math.round([e, ...e.querySelectorAll('.ak-lamp')].reduce((o, x) => o * Number(getComputedStyle(x).opacity), 1) * 100) / 100}`] : [])).join(), k);
  const base = (await sent()).length;
  await B.click('.ak-move'); await cell(B, 24).click();
  for (const [k, c] of [[1, 42], [2, 43]]) {
    await cell(B, c).click(); await sleep(700);
    const g = await ghosts(B, 'tap-ghost'), pk = await ghosts(A, 'peek-ghost');
    ok(`10 2回押して置くの${k}か所目（${c}）: 薄い灯りがそこにだけ出る`, Number(g.split(' ')[0]) === c && !g.includes(',') && Number(g.split(' ')[1]) < 0.75, g);
    ok(`11 ${k}か所目（${c}）: 相手の画面でも、迷っている所がそこにだけ出る`, Number(pk.split(' ')[0]) === c && !pk.includes(','), pk);
    ok(`12 ${k}か所目（${c}）: まだ手にならない`, (await q(B, () => JSON.stringify([window.__s.order, window.__s.mv]))) === was && (await sent()).length === base, await sent());
    if (k === 2) { await shot(B, `akari${n}-tap`); await shot(A, `akari${n}-peek`); }
  }
  await cell(B, 43).click();
  const moved = await Promise.all(pages.map((p) => waitFor(p, () => window.__s.moved?.from === 24 && window.__s.moved.to === 43, null, 6000)));
  ok('13 同じマスをもう一度押すと引っ越す（全部の画面）', moved.every(Boolean), moved);
  const s = (await sent()).slice(base);
  ok('14 送った手は1つだけ', s.length === 1 && JSON.parse(s[0])[1] === 10000 + 24 * 100 + 43, s);
  ok('15 薄い灯りは残らない', !(await ghosts(B, 'tap-ghost')) && !(await ghosts(A, 'peek-ghost')));
  // 次の人（CPU）が打つと、点線の輪は消える
  const cpu = await Promise.all(pages.map((p) => waitFor(p, () => !window.__s.moved && !document.querySelector('.ak-was'), null, 9000)));
  ok('16 次の手で、点線の輪が消える（全部の画面）', cpu.every(Boolean), cpu);
  return out;
}

async function akariCut(ctx0) {
  const ctx = await localRoom(ctx0, 'akari', { rules: ['move=true'], names: ['ゲスト1'] }), { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx, lampsOf([[40, 0], [70, 1], [10, 0], [16, 1]]));
  const P = [await seatPage(ctx, 0), await seatPage(ctx, 1)];
  const see = ([a, to, c]) => {
    const g = document.querySelector('.ak-grid'), cells = [...g.children], G = g.getBoundingClientRect(), mid = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left + b.width / 2 - G.left), Math.round(b.top + b.height / 2 - G.top)]; };
    const on = (i) => { const l = cells[i].querySelector('.ak-lamp:not(.ak-hit)'); return !!l && Number(getComputedStyle(l).opacity) > 0.05; };
    window.__grids ??= new Map();
    if (!window.__grids.has(g)) window.__grids.set(g, window.__grids.size);
    return { grid: window.__grids.get(g), moved: window.__s.lamps[to] !== null && window.__s.lamps[a] === null, real: on(to), old: on(a), fly: [...document.querySelectorAll('.ak-flying')].map(mid), next: window.__s.lamps[c] !== null, nextOn: on(c), end: mid(cells[to]) };
  };
  for (const [k, mover, a, to, c, wait] of [[1, 0, 40, 44, 20, 60], [2, 1, 70, 66, 50, 400]]) { // wait: 両方の画面で灯りが飛び始めてから次の手まで（飛ぶのは 0.82秒）
    if (k === 2) { await act(ctx, P[0], 2); await sleep(1500); } // 番を2番手へ
    for (const p of pages) await watch(p, see, [a, to, c]);
    const fly = pages.map((p) => p.waitForFunction(() => !!document.querySelector('.ak-flying'), null, { polling: 'raf', timeout: 8000 }));
    await q(P[mover], (m) => window.__o.onMove(m), 10000 + a * 100 + to);
    await Promise.all(fly);
    await sleep(wait);
    await q(P[1 - mover], (c) => window.__o.onMove(c), c);
    await Promise.all(pages.map((p) => waitFor(p, (c) => window.__s.lamps[c] !== null, c, 8000)));
    await shot(P[mover], `akari-cut-${k}-自分`);
    await sleep(1900);
    for (const [i, p] of pages.entries()) {
      const L = (await watched(p)).filter((x) => x.v.moved), t0 = L[0].t, n = L.findIndex((x) => x.v.next), at = L[n]?.t - t0, name = `${k}回目 ${p === P[mover] ? '引っ越した人' : '相手'}（${who(i)}）`;
      const num = L.map((x, j) => [Math.round(x.t - t0), (x.v.real ? 1 : 0) + x.v.fly.length, (L[j + 1]?.t ?? x.t) - x.t]), ms = (f) => Math.round(num.filter(f).reduce((z, x) => z + x[2], 0));
      const v = { 次の手: Math.round(at), 描き直し: L.filter((x, j) => j && x.v.grid !== L[j - 1].v.grid).map((x) => Math.round(x.t - t0)), 無い: ms((x) => x[1] === 0), 二つ: ms((x) => x[1] > 1), 飛ぶ: Math.round((L.filter((x) => x.v.fly.length).at(-1)?.t ?? t0) - t0) };
      out[name] = v;
      ok(`1 前提 ${name}: 次の手が、灯りが飛んでいる間に届く`, n > 0 && L[n - 1].v.fly.length > 0, v);
      ok(`2 ${name}: 引っ越した灯りが2つに見えるコマが無い`, v.二つ === 0, v);
      ok(`3 ${name}: 引っ越した灯りが消えているコマが無い（飛び始めるまでの 0.03 秒ほどのほかに）`, v.無い <= 90, v);
      ok(`4 ${name}: 終わりには、移った先と次の手のマスに灯りが1つずつ`, L.at(-1).v.real && L.at(-1).v.nextOn && !L.at(-1).v.old && !L.at(-1).v.fly.length, L.at(-1).v);
    }
  }
  return out;
}

async function akariRows(ctx) {
  const out = {}, MV = 10000, HIDE = 100;
  const one = async (tag, rules, names, steps, more = {}) => {
    const c = await localRoom(ctx, 'akari', { rules, names, tag, ...more }), P = [];
    await from(c);
    for (let i = 0; i < c.pages.length; i++) P.push(await seatPage(c, i));
    const top = (p) => q(p, () => Math.round((document.querySelector('.ak-grid').getBoundingClientRect().top + scrollY) * 10) / 10), say = (p) => q(p, () => [...document.querySelectorAll('#status .status-sub')].map((e) => e.innerText.split('\n').slice(1).join('／')).join(''));
    const rows = P.map(() => []);
    const see = async () => { await c.sleep(1100); for (const [i, p] of P.entries()) rows[i].push([await top(p), (await say(p)).trim()]); };
    await see();
    for (const [seat, m] of steps) { await act(c, P[seat], m); await see(); }
    for (const [i, L] of rows.entries()) {
      const t = L.map((x) => x[0]);
      out[`${tag}・${i + 1}番手`] = t.join(' ');
      c.ok(`1 ${i + 1}番手の画面: 始めから終わりまで、盤の上の端が同じ高さ`, Math.max(...t) - Math.min(...t) <= 1, L);
      if (!more.two) c.ok(`2 前提 ${i + 1}番手の画面: 一言が出たり消えたりした`, L.some((x) => x[1]) && L.some((x) => !x[1]), L);
    }
    await c.shot(P[0], `akari-rows-${tag}`);
  };
  await one('引っ越し', ['move=true'], ['ゲスト1'], [[0, 40], [1, 20], [0, MV + 4044], [1, MV + 2024], [0, 60], [1, 10]]);
  await one('隠し灯り', ['hide=true'], ['ゲスト1'], [[0, 40], [1, HIDE + 20], [0, 60], [1, 10], [0, 20], [0, 70], [1, 12]]); // 5手目で1番手が隠し灯りを踏んで見つけ、置き直す
  // 「◯が灯りを引っ越した」と「まだ使える人」が並ぶいちばん長い行（4人）を、幅360・字の大きさ「大きい」で
  await one('4人・大きい字', ['players=4', 'move=true'], ['ゲスト1', 'ゲスト2', 'ゲスト3'], [[0, 0], [1, 8], [2, 72], [3, 80], [0, MV + 40], [1, MV + 820]], { w: 360, h: 780, ls: { 'bg-view': JSON.stringify({ big: true }) } });
  // 幅320では1段に入らないので、始めから2人ずつの2段（点が2けたになったときに折れない）
  await one('4人・大きい字・幅320', ['players=4', 'move=true'], ['ゲスト1', 'ゲスト2', 'ゲスト3'], [[0, 0], [1, 8], [2, 72], [3, 80], [0, MV + 40]], { w: 320, h: 568, ls: { 'bg-view': JSON.stringify({ big: true }) }, two: true });
  return out;
}

/* ---------- 光線の鏡 ---------- */
async function kousenAgain(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx);
  const P = [await seatPage(ctx, 0), await seatPage(ctx, 1)];
  const see = () => {
    const c = [...document.querySelectorAll('.turn-band .turn-card')], now = c.findIndex((e) => e.classList.contains('now')), sen = document.querySelector('.ksn-sen')?.getBoundingClientRect();
    const lamps = [...document.querySelectorAll('.ksn-lamp')].map((e) => { const b = e.getBoundingClientRect(); return [sen ? Math.hypot(b.left - 5 - sen.right, b.top - sen.top) : 1e9, e.classList.contains('p1') ? 1 : 0]; }).sort((a, b) => a[0] - b[0])[0];
    return { ply: window.__s.ply, head: document.querySelector('#status .status-main')?.textContent, sub: document.querySelector('#status .status-sub small:last-of-type')?.textContent, now, name: c[now]?.querySelector('.turn-name')?.textContent, can: document.querySelectorAll('.ksn-cell.playable').length,
      sen: lamps && lamps[0] < 3 ? lamps[1] : null, beam: [...document.querySelectorAll('.ksn-ov polyline.go')].some((e) => e.getAnimations().some((a) => a.playState === 'running')) };
  };
  // 赤 → 青 で光り、青が続けて打つ。そのあと 青 → 赤 で光り、赤が続けて打つ
  for (const [n, seat, m, again] of [[1, 0, 46], [2, 1, 23, true], [3, 1, 60], [4, 0, 10, true]]) {
    if (again) for (const p of pages) await watch(p, see);
    await act(ctx, P[seat], m);
    if (!again) { await sleep(900); continue; }
    await sleep(350);
    for (const [i, p] of pages.entries()) await shot(p, `kousen-${n}-${p === P[seat] ? '続けて打つ人' : '相手'}-光の間`);
    await sleep(2600);
    for (const [i, p] of pages.entries()) await shot(p, `kousen-${n}-${p === P[seat] ? '続けて打つ人' : '相手'}-光のあと`);
    for (const p of pages) {
      const me = p === P[seat], W = await watched(p), prev = W.filter((x) => x.v.ply === n - 1).at(-1)?.v, L = W.filter((x) => x.v.ply === n), t0 = L[0].t, e = L.at(-1).v, beamEnd = Math.round((L.filter((x) => x.v.beam).at(-1)?.t ?? t0) - t0), senAt = Math.round((L.find((x) => x.v.sen === seat)?.t ?? NaN) - t0);
      const name = `${n}手目 ${me ? '続けて打つ人' : '相手'}`, v = { 前: [prev?.head, prev?.sub], あと: [e.head, e.sub], 光の終わり: beamEnd, 先の印: senAt, 押せる: [L[0].v.can, e.can], 帯: e.name };
      out[name] = v;
      ok(`1 ${name}: 光っているあいだから、見出しは${me ? '「あなたのターン」' : '「相手のターン…」'}のまま変わらない`, L.every((x) => x.v.head === (me ? 'あなたのターン' : '相手のターン…')), v);
      ok(`2 ${name}: ${me ? '続けてマスを押せる' : 'マスは押せない'}`, L.every((x) => x.v.can === (me ? 49 : 0)), v);
      ok(`3 ${name}: 順番の帯のいまの番は、続けて打つ人のまま`, L.every((x) => x.v.now === seat) && e.name === (me ? 'あなた' : who(seat) + (seat ? '1' : '')), [v, L[0].v]);
      ok(`4 ${name}: 「先」の印は、光が走り終わってから、続けて打つ人の出口へ移る`, L[0].v.sen === 1 - seat && e.sen === seat && senAt > beamEnd, [v, L[0].v.sen, e.sen]);
    }
  }
  return out;
}

/* ---------- かべ置きレース ---------- */
async function kabeFly(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx);
  const P = [await seatPage(ctx, 0), await seatPage(ctx, 1)];
  for (const [i, p] of pages.entries()) {
    const y = await q(p, () => { const me = window.__o.me, f = (s) => document.querySelector(`.kw-pawn[data-fly="kw:${s}"]`).getBoundingClientRect().top; return [f(me), f(1 - me)]; });
    ok(`1 ${who(i)}: 自分の丸が下、相手の丸が上`, y[0] > y[1] + 100, y);
  }
  // 壁の番号: よこ = 段*8+列、たて = 64+段*8+列
  for (const [n, seat, w] of [[1, 0, 25], [2, 1, 101], [3, 0, 82], [4, 1, 45]]) {
    const tate = w >= 64, k = w % 64, R = k >> 3, C = k % 8, want = [R * 9 + C, R * 9 + C + 1, (R + 1) * 9 + C, (R + 1) * 9 + C + 1].join();
    for (const p of pages) await record(p, { wall: `.kw-wall[data-fly="kww:${w}"]`, pawn: `.kw-pawn[data-fly="kw:${seat}"]` }, '.kw-grid');
    await act(ctx, P[seat], 81 + w);
    await sleep(140); await shot(P[1 - seat], `kabe-${n}-飛ぶ間`); await sleep(1000);
    for (const [i, p] of pages.entries()) {
      const L = await take(p, 'wall'), a = (await take(p, 'pawn')).at(-1), v = slide(L), f = L[0];
      const at = await q(p, (w) => {
        const g = document.querySelector('.kw-grid'), e = g.querySelector(`[data-fly="kww:${w}"]`), b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
        const four = [...g.querySelectorAll('.kw-cell')].map((c, d) => { const z = c.getBoundingClientRect(); return [Math.hypot(z.left + z.width / 2 - x, z.top + z.height / 2 - y), window.__o.me === 1 ? 80 - d : d]; }).sort((a, b) => a[0] - b[0]).slice(0, 4).map((z) => z[1]).sort((a, b) => a - b).join();
        return { four, tate: b.height > b.width, p: [...e.classList].find((c) => /^p\d$/.test(c)) };
      }, w);
      const name = `${n}枚目（${tate ? 'たて' : 'よこ'}・${who(seat)}が置く）を${who(i)}の画面で`, d = Math.round(Math.hypot(f.x - a.x, f.y - a.y)), info = { ...v, 丸から: d, ...at, want };
      out[name] = info;
      ok(`2 ${name}: 置いた人の丸の所から飛び立つ（道のりの 1/4 より近く）`, d < v.D / 4, info);
      ok(`3 ${name}: 少しずつ動いて着く（途中が6コマより多い・戻らない・0.5秒まで）`, v.mid >= 6 && v.back === 0 && v.ms <= 550, info);
      ok(`4 ${name}: 置いた場所のマスの間に、置いた向きで、置いた人の色で出る`, at.four === want && at.tate === tate && at.p === `p${seat}`, info);
    }
  }
  for (const [i, p] of pages.entries()) await shot(p, `kabe-${i}`);
  return out;
}

/* ---------- 駒が滑る（はさみ将棋・色うつり四目） ---------- */
async function slideAll(ctx, sel, list, base, lift, slow) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx);
  const P = [await seatPage(ctx, 0), await seatPage(ctx, 1)];
  for (const [j, [seat, f, t]] of list.entries()) {
    const n = j + 1;
    for (const p of pages) await record(p, { pc: `${sel}[data-fly="mv:${n}"]` }, '#board');
    await act(ctx, P[seat], f * base + t);
    await sleep(110); await shot(P[1 - seat], `${ctx.game}-${n}-滑る間`); await sleep(1000);
    for (const [i, p] of pages.entries()) {
      const L = await take(p, 'pc'), v = slide(L), e = L.at(-1), cell = Math.round(Math.hypot(1, 1) && e.w);
      const far = Math.max(...L.map((x) => Math.hypot(x.x - e.x, x.y - e.y))), step = Math.round(Math.max(...L.slice(1).map((x, k) => Math.hypot(x.x - L[k].x, x.y - L[k].y))));
      // 行き先を通り過ぎた長さ（始めから終わりへの向きで測る）
      const ux = (e.x - L[0].x) / v.D, uy = (e.y - L[0].y) / v.D, over = Math.round(Math.max(...L.map((x) => (x.x - e.x) * ux + (x.y - e.y) * uy)) * 10) / 10;
      const air = L.filter((x) => x.sx > 1.05), info = { ...v, 一番大きい1コマ: step, 行き過ぎ: over, 浮く: Math.round((air.at(-1)?.t ?? L[0].t) - L[0].t), 浮いた大きさ: Math.round(Math.max(...L.map((x) => x.sx)) * 100) / 100, 終わり: Math.round(e.sx * 1000) / 1000, 駒の幅: cell };
      const name = `${n}手目（${who(seat)}）を${who(i)}の画面で`;
      out[name] = info;
      ok(`1 ${name}: 元のマスから滑り始める`, v.D > cell && far < v.D + 12, info);
      ok(`2 ${name}: 途中を6コマより多く通って着く（1コマで飛ばない・戻らない）`, v.mid >= 6 && v.back === 0 && step < v.D * 0.6, info);
      ok(`3 ${name}: 行き先を通り過ぎない`, over <= (lift ? 7 : 2), info); // 浮く駒は 6px 上を通る
      if (lift) ok(`4 ${name}: 浮いたまま（1.05倍より大きく）滑り、着くと元の大きさに下りる`, air.length >= 6 && info.浮く > v.ms * 0.5 && near(e.sx, 1, 0.01), info);
    }
  }
  for (const [i, p] of pages.entries()) await shot(p, `${ctx.game}-${i}`);
  for (const p of pages) await q(p, () => { const f = Element.prototype.animate; Element.prototype.animate = function (...a) { const x = f.apply(this, a); if (this.dataset.fly) x.playbackRate = 0.15; return x; }; const t = setTimeout; window.setTimeout = (fn, ms, ...a) => t(fn, ms / 0.15, ...a); }); // 途中の形を撮るため、次の1手だけゆっくり滑らせる（前に重ねる指定は時間で外れるので、時間も同じだけ遅くする）
  const [seat, f, t] = slow;
  await act(ctx, P[seat], f * base + t);
  await sleep(500);
  for (const [i, p] of pages.entries()) await shot(p, `${ctx.game}-途中-${i}`);
  return out;
}

/* ---------- 順番の帯の考えた時間（3〜4人の盤） ---------- */
// 考えた時間の字の場所。bad: 画面の外・隣の時間・ほかの札・矢印・下の字との重なり、gap: 同じ段の隣の時間とのすき間、side: 画面の端まで
const bandLook = (p) => q(p, () => {
  const W = innerWidth, box = (r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom }), text = (e) => { const g = document.createRange(); g.selectNodeContents(e); return box(g.getBoundingClientRect()); };
  const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
  const cards = [...document.querySelectorAll('#status .turn-card')], T = cards.map((c) => text(c.querySelector('.turn-time'))), C = cards.map((c) => box(c.getBoundingClientRect())), bad = [];
  const rest = [...document.querySelectorAll('#status .turn-arrow, #status .turn-dots, #status > :not(.turn-band)')].map((e) => [e.className, box(e.getBoundingClientRect())]);
  let gap = 999;
  T.forEach((t, i) => {
    if (t.l < 0 || t.r > W) bad.push(`${i + 1}番の時間が画面の外（${Math.round(t.l)}〜${Math.round(t.r)}）`);
    T.forEach((u, j) => { if (j <= i) return; if (hit(t, u)) bad.push(`${i + 1}番と${j + 1}番の時間が重なる`); if (Math.min(t.b, u.b) - Math.max(t.t, u.t) > 2) gap = Math.min(gap, Math.max(t.l, u.l) - Math.min(t.r, u.r)); });
    C.forEach((c, j) => { if (hit(t, c)) bad.push(`${i + 1}番の時間が${j + 1}番の札に重なる`); });
    for (const [n, r] of rest) if (hit(t, r)) bad.push(`${i + 1}番の時間が ${n} に重なる`);
  });
  return { text: cards.map((c) => c.querySelector('.turn-time').textContent.trim()), bad, gap: Math.round(gap), side: Math.round(Math.min(...T.map((t) => Math.min(t.l, W - t.r)))), rows: new Set(C.map((c) => Math.round((c.t + c.b) / 2 / 8))).size };
});
// 番の人の手を1つ打つ（CPU の番なら、打つまで待つ）
async function onePly(c) {
  const was = await Promise.all(c.pages.map((p) => q(p, () => JSON.stringify(window.__s))));
  for (const p of c.pages) if (await q(p, () => {
    const s = window.__s, o = window.__o, G = window.__G;
    if (!o.canMove || G.result(s) || G.turn(s) !== o.me) return false;
    o.onMove(G.cpu(s, o.me, { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) }));
    return true;
  })) break;
  return (await Promise.all(c.pages.map((p, i) => waitFor(p, (w) => JSON.stringify(window.__s) !== w, was[i], 12000)))).every(Boolean);
}
async function times(ctx, n) {
  const { ok, sleep, shot } = ctx, out = {}, seat = (id) => (GAMES[id].settings ?? []).find((x) => x.key === 'players')?.choices.some(([v]) => v === n);
  const boards = Object.keys(GAMES).filter((id) => !GAMES[id].multi && !GAMES[id].live && GAMES[id].turn && seat(id)); // 番のある盤のゲームで、この人数になるもの
  ok('前提: 3〜4人になる盤のゲームが全部ある（3人 15・4人 13）', boards.length === (n === 3 ? 15 : 13), boards);
  const jobs = [...boards.map((id) => ({ id })), { id: 'tictactoe', more: ['time=20'], tag: '持ち時間' }];
  if (n === 4) jobs.push({ id: 'reversi', names: ['あ', 'い', 'う'], tag: '人4人・短い名前' }, { id: 'reversi', names: ['いちばんながいなまえ', 'にばんめにながいひと', 'さんばんめのおともだ'], tag: '人4人・10文字の名前' });
  const one = async ({ id, more = [], names = [], tag = '' }) => {
    const t = `${id}${n}${tag && '（' + tag + '）'}`, c = await localRoom(ctx, id, { rules: [`players=${n}`, ...more], names, tag: t }), { host } = c, res = (out[t] = {});
    for (const p of c.pages) await grabState(p, id);
    await startGame(c);
    c.ok('前提: 始まる', await waitFor(host, () => !!window.__o && document.querySelectorAll('#status .turn-time').length > 0, null, 20000));
    const skew = (ms) => Promise.all(c.pages.map((p) => q(p, (ms) => { window.__skew += ms; }, ms)));
    const ready = () => q(host, () => [...document.querySelectorAll('#status .turn-time')].every((e) => /\d\d:\d\d/.test(e.textContent)) && window.__o.canMove);
    for (let k = 0; k < 30 && !(await ready()); k++) { await skew(667e3); if (!(await onePly(c))) break; } // どの席の合計も10分を超えて、自分の番が来るまで
    c.ok('前提: どの席の合計も2けたの分になり、自分の番が来る', await ready(), await bandLook(host));
    for (const [k, ms] of more.length ? [['残り', 0]] : [['1分', 65e3], ['10分', 665e3]]) { // この手で考えている時間（1けた・2けたの分）。持ち時間ありでは「残り◯秒」
      await skew(ms);
      await sleep(650); // 時間の字は 0.5秒おきに書き換わる
      for (const big of [false, true]) for (const w of [390, 375, 320]) {
        await q(host, (b) => document.documentElement.classList.toggle('big-text', b), big);
        await host.setViewportSize({ width: w, height: 844 });
        await sleep(120);
        const v = await bandLook(host), name = `${k}・幅${w}${big ? '・大きい字' : ''}`;
        res[name] = [v.gap, v.side, v.rows];
        if (k !== '残り') c.ok(`1 ${name}: いまの番の人の時間に、この手で考えている時間が付いている`, v.text.some((x) => (k === '1分' ? /（1:\d\d）/ : /（1\d:\d\d）/).test(x)), v.text);
        else c.ok(`1 ${name}: いまの番の人の時間に「残り◯秒」が付いている`, v.text.some((x) => /残り1?\d秒|残り20秒/.test(x)), v.text);
        c.ok(`2 ${name}: 画面の中に収まり、隣の時間・札・矢印・下の字と重ならない`, !v.bad.length, v);
        if (!big && w !== 375 && k !== '1分') await shot(host, `time-${t}-${w}`);
      }
      await host.setViewportSize({ width: 390, height: 844 });
    }
    await c.close();
  };
  const line = jobs.filter((j) => part(j.id));
  await Promise.all(Array.from({ length: 5 }, async () => { while (line.length) { const j = line.shift(); try { await one(j); } catch (e) { ok(`${j.id}${n}${j.tag ?? ''}: 最後まで見た`, false, String(e.message).slice(0, 300)); } } }));
  return out;
}

/* ---------- 明るさの差 ---------- */
const DARK = ['yoru', 'sumi', 'hoshi'], SKINS = ['std', ...DARK];
const setSkin = (p, id) => q(p, (id) => { if (!document.getElementById('g4-still')) document.head.insertAdjacentHTML('beforeend', '<style id="g4-still">*{transition:none!important}</style>'); if (id === 'std') delete document.documentElement.dataset.skin; else document.documentElement.dataset.skin = id; }, id);
const calcPage = async (ctx) => (await ctx.host.context().browser().newContext()).newPage();
const png = async (p, scale = 'device') => (await p.screenshot({ type: 'png', scale, animations: 'allow', caret: 'initial' })).toString('base64');
const withCss = async (p, css, fn) => { await q(p, (css) => document.head.insertAdjacentHTML('beforeend', `<style id="g4-hide">${css}</style>`), css); const v = await fn(); await q(p, () => document.getElementById('g4-hide').remove()); return v; };
// 印の字と、字だけを消した絵の同じ所から、字とすぐ後ろの地の色の差を出す。a: そのままの絵、bs: { 名前: 字を消した絵 }、list: 印の場所（絵の px）。calcPage で動かす
const INK = async ({ a, bs, list }) => {
  const load = async (x) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + x)).blob()), g = new OffscreenCanvas(im.width, im.height).getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return g; };
  const lum = (v) => { const a = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const A = await load(a), B = await Promise.all(Object.entries(bs).map(async ([k, v]) => [k, await load(v)]));
  return list.map(([l, t, r, b]) => {
    const get = (g) => g.getImageData(l, t, r - l, b - t).data, P = get(A), Q = B.map(([k, g]) => [k, get(g)]), ink = [];
    for (let i = 0; i < P.length; i += 4) { const d = [0, 1, 2].reduce((z, k) => z + Math.abs(P[i + k] - Q[0][1][i + k]), 0); if (d > 60) ink.push([d, i]); }
    const core = ink.sort((x, y) => y[0] - x[0]).slice(0, Math.max(8, ink.length >> 2)); // 字の芯（ふちのぼけを除く）
    const mid = (D) => [0, 1, 2].map((k) => core.map(([, i]) => D[i + k]).sort((x, y) => x - y)[core.length >> 1] ?? 0), f = mid(P);
    return { n: ink.length, 字: f.join(), ...Object.fromEntries(Q.map(([k, D]) => { const g = mid(D), x = lum(f), y = lum(g); return [k, Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100]; })) };
  });
};

/* ---------- 指スマの番号の丸・将棋の詰みの × ---------- */
async function marksDark(ctx) {
  const { ok, sleep, shot } = ctx, calc = await calcPage(ctx), out = {};
  const boxes = (p, sel, pad) => q(p, ([sel, pad]) => [...document.querySelectorAll(sel)].map((e) => { const b = e.getBoundingClientRect(), d = devicePixelRatio; return [b.left - pad, b.top - pad, b.right + pad, b.bottom + pad].map((v) => Math.round(v * d)); }), [sel, pad]);
  const see = async (c, p, name, sel, after, pad) => {
    for (const sk of SKINS) {
      await setSkin(p, sk);
      await sleep(150);
      const list = await boxes(p, sel, pad), a = await png(p);
      const b2 = await withCss(p, `${after}{color:transparent!important;text-shadow:none!important}`, () => png(p));
      let L, low;
      for (let k = 0; k < 3; k++) {
        const b = await withCss(p, `${after}{color:transparent!important}`, () => png(p));
        L = await calc.evaluate(INK, { a, bs: { すぐ後ろ: b, 影なし: b2 }, list }); low = Math.min(...L.map((x) => x.すぐ後ろ));
        if (low >= 3 || L.some((x) => x.すぐ後ろ !== x.影なし)) break; // 字だけ消した絵は、まれに影まで写らずに撮れる（そのままの絵 a には影がある）ので、影なしの絵と全部同じときは撮り直す
      }
      out[`${name}・${sk}`] = { 数: L.length, いちばん低い差: low, 影なしでいちばん低い差: Math.min(...L.map((x) => x.影なし)) };
      c.ok(`1 ${name}・${sk}: 印の字が全部見える`, L.every((x) => x.n > 20), L);
      c.ok(`2 ${name}・${sk}: 字とすぐ後ろの地の明るさの差が3以上`, low >= 3, L.filter((x) => x.すぐ後ろ < 3));
      await shot(p, `marks-${name}-${sk}`);
    }
  };
  const yubi = async () => { // いちばん多い8人で、7人が2本ずつ上げて待っている所から。親は「11」なので12番からは赤
    const c = await localRoom(ctx, 'yubisuma', { full: true, names: ['ゲスト1'], dsf: 3, tag: '指スマ' });
    await from(c, { picks: Array.from({ length: 8 }, (_, p) => (p === 7 ? null : p ? { up: 2 } : { up: 2, call: 11 })) });
    const last = await seatPage(c, 7);
    if (last) await q(last, () => window.__o.onMove({ t: 'pick', r: window.__s.round, up: 2 }));
    const p = c.host;
    c.ok('前提: 14本まで数え終わる', await waitFor(p, () => /上がった親指は/.test(document.querySelector('.ys-last')?.textContent ?? '') && document.querySelectorAll('.ysm-t.lit').length >= 14, null, 15000));
    const v = await q(p, () => { const t = [...document.querySelectorAll('.ysm-t.lit')], g = document.createElement('canvas').getContext('2d'); return t.map((e) => { const a = getComputedStyle(e, '::after'); g.font = `${a.fontWeight} ${a.fontSize} ${a.fontFamily}`; return [e.dataset.n, e.classList.contains('over'), Math.round((parseFloat(a.width) - g.measureText(e.dataset.n).width) * 10) / 10]; }); });
    c.ok('3 1から順に番号が付き、親の言った数を超えた分だけ赤い丸', v.every(([n, over], i) => +n === i + 1 && over === i >= 11), v);
    c.ok('4 2けたの番号も丸の中に収まる', v.every((x) => x[2] >= 0), v);
    await see(c, p, '指スマの番号', '.ysm-t.lit', '.ysm-t.lit::after', 8);
  };
  const mate = async (k, patch, m) => { // 詰みの1手前から
    const c = await localRoom(ctx, 'shogi', { names: ['ゲスト1'], dsf: 3, tag: k }), b = Array(81).fill(0), h = GAMES.shogi.init({ rules: {}, seed: 1 }).hands.map((x) => x.slice());
    for (const [i, v] of Object.entries(patch.b)) b[i] = v;
    if (patch.h) h[0][patch.h] = 1;
    await from(c, { board: b, hands: h, turn: 0 });
    await act(c, await seatPage(c, 0), m);
    const p = c.host;
    c.ok('前提: 詰みで終わる', await waitFor(p, () => window.__s.result?.winner === 0 && document.querySelectorAll('.sg-nogo').length > 0, null, 8000));
    await sleep(6500); // 決め手のスローと判子が済むまで
    await c.stay();
    await p.evaluate(() => scrollTo(0, 0));
    await see(c, p, k, '.sg-nogo', '.sg .sg-cell.sg-nogo::after', 0);
    c.ok('3 × は、玉のとなりで逃げられない5マスに付く', (await q(p, () => document.querySelectorAll('.sg-nogo').length)) === 5);
  };
  await Promise.all([part('指スマ') && yubi(), part('頭金の詰み') && mate('頭金の詰み', { b: { 76: 8, 4: -8, 22: 1 }, h: 5 }, { d: 5, t: 13 }), part('飛車の詰み') && mate('飛車の詰み', { b: { 76: 8, 4: -8, 22: 5, 72: 7 } }, { f: 72, t: 0 })]);
  return out;
}

async function yubiSay(ctx) {
  // 本物の帯に、ゲームと同じ形の文を入れて、言葉（Intl.Segmenter の区切り）が2行に分かれていないかを見る
  const c = await localRoom(ctx, 'yubisuma', { names: ['ゲスト1'], tag: '結果の帯' }), out = {};
  await from(c, { picks: [{ up: 1, call: 1 }, null] });
  const last = await seatPage(c, 1);
  await q(last, () => window.__o.onMove({ t: 'pick', r: window.__s.round, up: 1 }));
  c.ok('前提: 結果の帯が出る', (await Promise.all(c.pages.map((p) => waitFor(p, () => /上がった親指は/.test(document.querySelector('.ys-last')?.textContent ?? ''), null, 9000)))).every(Boolean));
  for (const w of [390, 375]) {
    await c.host.setViewportSize({ width: w, height: 844 });
    await c.sleep(200);
    const v = await q(c.host, () => {
      const N = ['あなた', '🤖ボルト', 'ゲスト1', 'たなかさん'], L = [], seg = new Intl.Segmenter('ja', { granularity: 'word' }), band = document.querySelector('.ys-last');
      for (const a of N) for (const [n, t] of [[5, 5], [11, 15]]) for (const e of ['はずれ', `当たり！ ${a}は片手を下ろした`, `当たり！ ${a}は両手とも下ろして抜けた！`]) L.push(['ys-last', `3回目: 親の${a}が「${n}」→ 上がった親指は ${t}本。${e}`]);
      for (const a of [N.slice(0, 1), N.slice(1, 3), N]) for (const [h, s] of [['グー', 'グリコ'], ['チョキ', 'チヨコレイト'], ['パー', 'パイナツプル']]) L.push(['ys-last', `${h}の勝ち！ 「${[...s].join('・')}」で${a.join('・')}が${s.length}段`]);
      for (const a of N) for (const b of N) if (a !== b) L.push(['ys-last', `ホイ！ ${a}が${b}を左に向かせた（+1点）`], ['tb-last', `${a}の大ビーム → ${b}に当たった！（ガードを破った）`], ['tb-last', `${a}のビーム → ${b}がガードで防いだ`]);
      for (const a of N) for (const pot of ['+7', '−3', '+10・−5']) L.push(['sr-last', `12回目（${pot}）: ${a}が取った`], ['sr-last', `${pot} → ${a}　／　−4 → 持ち越し`]); // せりあい
      for (const pot of ['+7', '−3', '+10・−5']) L.push(['sr-last', `12回目（${pot}）: 全員打ち消し合って、次の回に持ち越し`], ['sr-last', `最後に持ち越した ${pot} は誰も取れませんでした`]);
      L.push(['sr-last', '12回目: 全員打ち消し合って、2枚とも次の回に持ち越し']);
      const bad = [];
      for (const [k, t] of L) {
        const e = document.createElement('div'); e.className = k; e.textContent = t; band.parentNode.insertBefore(e, band);
        const line = (i, j) => { const g = document.createRange(); g.setStart(e.firstChild, i); g.setEnd(e.firstChild, j); return new Set([...g.getClientRects()].filter((r) => r.width > 0.5).map((r) => Math.round(r.top / 4))).size; };
        for (const x of seg.segment(t)) if (x.isWordLike && x.segment.length > 1 && line(x.index, x.index + x.segment.length) > 1) { bad.push([k, `${x.segment}｜${t}`]); break; }
        e.remove();
      }
      return { n: L.length, bad };
    });
    out[w] = [v.n, v.bad.length];
    for (const k of ['ys-last', 'tb-last', 'sr-last']) { const b = v.bad.filter((x) => x[0] === k).map((x) => x[1]); c.ok(`1 幅${w}・.${k}: どの文も、言葉の途中で折れない`, !b.length, [b.length, ...b.slice(0, 4)]); }
  }
  return out;
}

/* ---------- エイトボール・割れ目・王手将棋の暗い色の組と大きい字 ---------- */
// ページの中に置く測り方（unverified-1226-u6.mjs の TOOLS と同じ決まり。ここで使う分だけ）
const TOOLS = () => {
  if (window.__g4) return;
  const cls = (e) => { const c = (x) => String(x?.className?.baseVal ?? x?.className ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.'); return c(e) || `${c(e.parentElement)}>${e.tagName.toLowerCase()}`; };
  const leaves = () => { // 見えている字を、1つの文の切れ目ごとに
    const root = document.getElementById('screen-play'), out = [], seen = new Map();
    const look = (x) => {
      if (!x || x === root.parentElement) return { op: 1, fixed: false };
      if (seen.has(x)) return seen.get(x);
      const c = getComputedStyle(x), up = look(x.parentElement), v = !up || c.display === 'none' ? null : { hid: c.visibility === 'hidden', op: up.op * +c.opacity, fixed: up.fixed || /fixed|sticky/.test(c.position) };
      seen.set(x, v);
      return v;
    };
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue.replace(/\s+/g, ' ').trim(), e = n.parentElement;
      if (!t || !/[\p{L}\p{N}×]/u.test(t) || e.closest('script,style,title,desc,option') || (e.closest('details:not([open])') && !e.closest('summary'))) continue;
      const v = look(e);
      if (!v || v.hid || v.op < 0.12) continue;
      const g = document.createRange(); g.selectNodeContents(n);
      let rs = [...g.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      const clips = [];
      for (let a = e; rs.length && a && a !== root.parentElement; a = a.parentElement) { const c = getComputedStyle(a); if (/hidden|clip|auto|scroll/.test(c.overflowX + c.overflowY) || c.clipPath !== 'none') { const b = a.getBoundingClientRect(); clips.push(b); rs = rs.filter((r) => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 2 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 3); } }
      const vs = rs.map((r) => { const v = clips.reduce((v, b) => ({ left: Math.max(v.left, b.left), top: Math.max(v.top, b.top), right: Math.min(v.right, b.right), bottom: Math.min(v.bottom, b.bottom) }), r); return { left: v.left, top: v.top, right: v.right, bottom: v.bottom, width: v.right - v.left, height: v.bottom - v.top }; }); // 見えている部分（「…」で切れた先は数えない）
      if (rs.length) out.push({ e, t, op: v.op, fixed: v.fixed, rs, vs, l: Math.min(...rs.map((r) => r.left)), r: Math.max(...rs.map((r) => r.right)), t0: Math.min(...rs.map((r) => r.top)), b: Math.max(...rs.map((r) => r.bottom)) });
    }
    return out;
  };
  const layout = () => { // はみ出し・切れ・重なり
    const W = innerWidth, L = leaves(), out = [], root = document.getElementById('screen-play'), add = (k, x, more) => out.push(`${k}｜${cls(x.e)}｜${x.t.slice(0, 24)}｜${more}`);
    if (document.documentElement.scrollWidth > W + 1) out.push(`横に動く｜${document.documentElement.scrollWidth - W}px`);
    for (const x of L) {
      let cut = false, scroll = false;
      for (let a = x.e; a && a !== root.parentElement && !cut && !scroll; a = a.parentElement) {
        const c = getComputedStyle(a), b = a.getBoundingClientRect();
        if (/auto|scroll/.test(c.overflowX)) { scroll = true; break; }
        if ((/hidden|clip/.test(c.overflowX) && (x.r > b.right + 1.5 || x.l < b.left - 1.5)) || (/hidden|clip/.test(c.overflowY) && (x.b > b.bottom + 3 || x.t0 < b.top - 3))) { cut = true; if (!(c.textOverflow === 'ellipsis' && a.closest('.jb-lab') && !a.closest('.jb-mid'))) add(c.textOverflow === 'ellipsis' ? '…で切れる' : '切れる', x, cls(a)); } // 観戦の形勢の帯の名前は、入りきらないときに「…」で縮める作り
      }
      if (!cut && !scroll && (x.r > W + 1 || x.l < -1)) add('画面の外', x, `右${Math.round(x.r - W)} 左${Math.round(-x.l)}`);
      const btn = x.e.closest('button,.btn'), b = btn?.getBoundingClientRect();
      if (b && !cut && (x.r > b.right + 1.5 || x.l < b.left - 1.5 || x.b > b.bottom + 4 || x.t0 < b.top - 4)) add('ボタンからはみ出る', x, cls(btn));
    }
    L.forEach((a, i) => L.slice(i + 1).forEach((b) => {
      if (a.e === b.e || a.fixed !== b.fixed || a.op < 0.4 || b.op < 0.4 || !a.e.closest('.mj-dice') !== !b.e.closest('.mj-dice')) return; // 麻雀のサイコロの板は、卓のまんなかの点数の上に重ねて出す（下の字は板で見えない）
      for (const p of a.vs) for (const r of b.vs) { const x = Math.min(p.right, r.right) - Math.max(p.left, r.left), y = Math.min(p.bottom, r.bottom) - Math.max(p.top, r.top); if (x > 2 && y > 3 && x * y > Math.min(p.width * p.height, r.width * r.height) * 0.3) { add('字が重なる', a, `「${b.t.slice(0, 16)}」${cls(b.e)}`); return; } }
    }));
    return [...new Set(out)];
  };
  const texts = () => { // 字の色と場所（上に物が載っている字は除く）
    const st = document.createElement('style'); st.textContent = '*{pointer-events:auto!important}'; document.head.append(st);
    const L = leaves().map((x) => {
      const cs = getComputedStyle(x.e), svg = x.e instanceof SVGElement, r = x.rs[0], hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return { t: x.t.slice(0, 24), c: cls(x.e), col: svg ? cs.fill : cs.color, op: x.op, rs: x.rs.map((r) => [r.left, r.top, r.right, r.bottom]), sh: cs.textShadow !== 'none' || (svg && cs.stroke !== 'none' && cs.paintOrder.includes('stroke')), fs: Math.round(parseFloat(cs.fontSize) * 10) / 10, dis: !!x.e.closest('[disabled],[aria-disabled="true"],.dis,.off,.gone'), hit: !!hit && (hit === x.e || x.e.contains(hit) || hit.contains(x.e)) };
    }).filter((x) => x.hit);
    st.remove();
    return L;
  };
  window.__g4 = { layout, texts };
};
const CALC = async ({ b64, list }) => {
  const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()), g = new OffscreenCanvas(im.width, im.height).getContext('2d', { willReadFrequently: true }), one = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0);
  const lum = (v) => { const a = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }, hex = (v) => '#' + v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
  return list.map((x) => {
    const px = [];
    for (const [l, t, r, b] of x.rs) {
      const X = Math.max(0, Math.round(l)), Y = Math.max(0, Math.round(t)), w = Math.min(im.width, Math.round(r)) - X, h = Math.min(im.height, Math.round(b)) - Y;
      if (w < 1 || h < 1) continue;
      const d = g.getImageData(X, Y, w, h).data;
      for (let i = 0; i < d.length; i += 4 * Math.max(1, Math.floor((w * h) / 400))) px.push([d[i], d[i + 1], d[i + 2]]);
    }
    if (!px.length) return null;
    const bg = px.sort((a, b) => lum(a) - lum(b))[px.length >> 1];
    one.fillStyle = `rgb(${bg.join(',')})`; one.fillRect(0, 0, 1, 1); one.globalAlpha = x.op; one.fillStyle = x.col; one.fillRect(0, 0, 1, 1); one.globalAlpha = 1;
    const fg = [...one.getImageData(0, 0, 1, 1).data].slice(0, 3), a = lum(fg), b = lum(bg);
    return { t: x.t, c: x.c, sh: x.sh, dis: x.dis, fs: x.fs, fg: hex(fg), bg: hex(bg), ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100 };
  }).filter(Boolean);
};
const HIDE = '#screen-play *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important}#screen-play svg text,#screen-play svg tspan{fill:transparent!important;stroke:transparent!important}';
async function contrast(p, calc) {
  const list = await q(p, () => window.__g4.texts());
  return calc.evaluate(CALC, { b64: await withCss(p, HIDE, () => png(p, 'css')), list });
}
// 1つの場面を、3台の画面（1台ずつ違う暗い色の組）で撮り、測る。返すのは、そのまま並べて読める短い値
async function scene(ctx, c, calc, name, out) {
  if (!part(name)) return;
  const { sleep, shot } = ctx;
  await Promise.all(c.pages.map(async (p, i) => {
    const who = ['ホスト', 'ゲスト', '3人目'][i], at = `${name}・${who}`, big = (b) => q(p, (b) => document.documentElement.classList.toggle('big-text', b), b);
    await q(p, TOOLS);
    await q(p, () => scrollTo(0, 0));
    await setSkin(p, DARK[i]);
    await sleep(200);
    await shot(p, `${c.game}-${name}-${i}-${DARK[i]}`);
    const wide = {};
    for (const w of [390, 320]) {
      await p.setViewportSize({ width: w, height: 844 });
      await sleep(350);
      const std = await q(p, () => window.__g4.layout());
      await big(true); await sleep(350);
      const more = await q(p, () => window.__g4.layout());
      await shot(p, `${c.game}-${name}-${i}-大きい-${w}`);
      await big(false);
      wide[w] = [std, more];
    }
    await p.setViewportSize({ width: 390, height: 1500 });
    await sleep(350);
    const low = [], min = {};
    let light = new Map();
    for (const sk of SKINS) {
      await setSkin(p, sk);
      await sleep(120);
      const L = (await contrast(p, calc)).filter((x) => !x.dis && !x.sh);
      if (sk === 'std') light = new Map(L.map((x) => [x.c + x.t, x.ratio]));
      min[sk] = Math.min(...L.map((x) => x.ratio));
      for (const x of L) if (x.ratio < 2) low.push(`${sk}｜${x.c}｜${x.t}｜字${x.fg} 地${x.bg} 差${x.ratio}（明るい色 ${light.get(x.c + x.t) ?? '—'}）`);
    }
    await setSkin(p, DARK[i]);
    await p.setViewportSize({ width: 390, height: 844 });
    await sleep(200);
    out[at] = { min, low, wide };
    for (const w of [390, 320]) c.ok(`1 ${at}・幅${w}: 字が切れない・重ならない・横にはみ出さない（ふつうの字も「大きい」も）`, !wide[w][0].length && !wide[w][1].length, wide[w]);
    c.ok(`2 ${at}: どの色の組でも、字が地に沈まない（明るさの差2以上）`, !low.length, low);
  }));
}
async function watchLong(ctx, half) {
  const N = ['いちばんながいなまえ', 'にばんめにながいなま', 'さんばんめのおともだ'], out = {};
  const ids = Object.keys(GAMES).filter((id) => GAMES[id].judge && !GAMES[id].multi).filter((_, i) => i % 2 === half).filter(part);
  const one = async (id) => {
    const c = await localRoom(ctx, id, { me: N[0], names: N.slice(1), late: GAMES[id].settings?.some((x) => x.key === 'players') ? ['players=2'] : [], tag: id });
    await from(c, null, async () => { for (const p of c.pages) await q(p, () => { window.__G.judge = () => 100; }); }); // 「◯◯ 勝ちそう」がいちばん長い
    const p = c.pages[2], seen = {};
    await q(p, TOOLS);
    c.ok('前提: 3人目は観戦で、形勢の帯が出ている', await q(p, () => !(window.__o.me >= 0) && !!document.querySelector('.judge-bar')));
    for (const w of [390, 320]) for (const b of [false, true]) {
      await p.setViewportSize({ width: w, height: 844 });
      await q(p, (b) => { document.documentElement.classList.toggle('big-text', b); scrollTo(0, 0); }, b);
      await ctx.sleep(300);
      const v = await q(p, () => ({ L: window.__g4.layout().filter((x) => !x.startsWith('…で切れる')), 帯: (() => { const e = document.querySelector('.judge-bar'), m = e.querySelector('.jb-mid'), a = e.getBoundingClientRect(), k = m.getBoundingClientRect(); return [Math.round(Math.max(0, ...[...e.querySelectorAll('*')].map((x) => x.getBoundingClientRect().right)) - innerWidth), Math.round(a.width), m.scrollWidth <= m.clientWidth + 1 && k.right <= innerWidth]; })() }));
      seen[`${w}${b ? '・大きい' : ''}`] = v;
      c.ok(`1 幅${w}${b ? '・大きい字' : ''}: 形勢の帯が画面に収まり、「形勢: …」が切れない`, v.帯[0] <= 0 && v.帯[2], v.帯);
      c.ok(`2 幅${w}${b ? '・大きい字' : ''}: 横に動かない・画面の外や重なる字が無い`, !v.L.length, v.L);
      if (!b) await ctx.shot(p, `watch-${id}-${w}`);
    }
    out[id] = Object.entries(seen).map(([k, v]) => `${k} ${v.帯.join('/')}`).join('　');
    await c.close();
  };
  for (let i = 0; i < ids.length; i += 4) await Promise.all(ids.slice(i, i + 4).map(one));
  return out;
}
// 人3人の部屋（2人のゲームでは3人目は観戦）
const trio = (ctx, game, rules, tag, more = {}) => localRoom(ctx, game, { rules, names: ['ゲスト1', 'みる人'], tag, ...more });

async function darkBilliards(ctx) {
  const { sleep, shot } = ctx, calc = await calcPage(ctx), out = {}, B = GAMES.billiards;
  // CPU どうしで打たせて、8番だけ残った人が8番を落として勝つ1打を探す（相手の玉も2〜5個残っている）
  let hit = null;
  for (let seed = 1; seed < 2000 && !hit; seed++) for (let s = B.init(2, seed, { rules: { balls: 15, guide: 'normal' } }), k = 0; k < 120 && s.winner === null; k++) {
    const m = { ...B.cpu(s, s.turn), p: s.turn }, n = B.apply(s, m), left = s.group ? s.balls.filter(([id]) => (s.group[1 - s.turn] ? id > 8 : id > 0 && id < 8)).length : 0;
    if (n.winner === s.turn && !n.last.bust && left >= 2 && left <= 5) { hit = { s, m }; break; }
    s = n;
  }
  if (part('始め')) {
    const a = await trio(ctx, 'billiards', ['balls=15'], '始め');
    await from(a);
    await scene(ctx, a, calc, '始め', out);
    await a.close();
  }
  const c = await trio(ctx, 'billiards', ['balls=15'], '途中と結果');
  await from(c, hit.s);
  await scene(ctx, c, calc, '途中', out);
  const v = await q(c.host, () => [...document.querySelectorAll('.bl-tray')].map((t) => [...t.children].map((x) => { const i = x.querySelector('i'); if (!i) return x.className || '灰'; const a = i.getBoundingClientRect(), b = x.getBoundingClientRect(); return `${i.textContent}${a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom ? '' : ' 外'}`; })));
  c.ok('3 名前の札に残りの玉が7つずつ並び、番号が玉の中に収まる', v.length === 2 && v.every((t) => t.length === 7 && !t.some((x) => /外/.test(x))) && v.some((t) => t.filter((x) => x !== 'off').join() === '8'), v);
  await act(c, await seatPage(c, hit.s.turn), hit.m);
  c.ok('前提: 8番を落として決着し、判子が出る', (await Promise.all(c.pages.map((p) => waitFor(p, () => !!window.__stamp, null, 20000)))).every(Boolean));
  await sleep(500);
  for (const [i, p] of c.pages.entries()) await shot(p, `billiards-判子-${i}-${DARK[i]}`);
  await sleep(4000);
  await c.stay();
  await scene(ctx, c, calc, '結果', out);
  return out;
}

const WARE = ['length=one', 'wareme=true'], four = { late: ['players=4'] };
async function darkMahjong(ctx) {
  const calc = await calcPage(ctx), out = {};
  // 始め: サイコロが転がる間・止まった席に「割」が出る間・そのあと。時計（Date.now）を止めて、その場面のまま測る（次の hold が、動かし直すのと次の場面を待つのを1回で行う）
  const a = await trio(ctx, 'mahjong', WARE, '始め', four);
  for (const p of a.pages) { await grabState(p, 'mahjong'); await q(p, (i) => { document.documentElement.dataset.skin = i; window.__G.cpu = () => null; }, DARK[a.pages.indexOf(p)]); }
  await startGame(a);
  const hold = (p, sel) => q(p, (sel) => new Promise((r) => { window.__go?.(); window.__go = null; const now = Date.now, f = () => { if ([...document.querySelectorAll(sel)].some((e) => getComputedStyle(e).visibility !== 'hidden' && e.textContent.trim())) { const t = now() + 120; while (now() < t); const v = now(); Date.now = () => v; window.__go = () => { const back = now() - v; Date.now = () => now() - back; }; r(true); } else requestAnimationFrame(f); }; f(); setTimeout(() => r(false), 15000); }), sel);
  for (const [k, sel] of [['サイコロ', '.mj-dice > b'], ['割れ目の席', '.mj-lit.set']]) {
    a.ok(`前提: ${k}が出る`, (await Promise.all(a.pages.map((p) => hold(p, sel)))).every(Boolean));
    await scene(ctx, a, calc, k, out);
  }
  for (const p of a.pages) await q(p, () => window.__go());
  a.ok('前提: 見せ終わる', (await Promise.all(a.pages.map((p) => waitFor(p, () => !document.querySelector('.mj-dice') && !!document.querySelector('.mj-ware'), null, 8000)))).every(Boolean));
  await scene(ctx, a, calc, '始め', out);
  return out;
}
async function darkMahjong2(ctx, last) { // last: 結果の画面だけを見る（途中と局の結果は、もう1本が見る）
  const { sleep, shot } = ctx, calc = await calcPage(ctx), out = {}, M = GAMES.mahjong;
  // CPU どうしで打たせて、リーチと鳴きのある卓で、割れ目の人の点が2倍になる和了の1つ前を探す
  let hit = null;
  for (let seed = 1; seed < 400 && !hit; seed++) for (let s = M.init(4, seed, { rules: { length: 'one', wareme: true } }), k = 0; k < 600 && s.h.phase !== 'end'; k++) {
    const p = [0, 1, 2, 3].find((x) => M.canAct(s, x)), m = { ...M.cpu(s, p), p }, n = M.apply(s, m);
    if (n.h.phase === 'end' && n.h.end.ware !== undefined && Object.keys(n.h.end.plain).length && s.h.riichi.some(Boolean) && s.h.melds.some((x) => x.length)) { hit = { s, m }; break; }
    s = n;
  }
  const c = await trio(ctx, 'mahjong', WARE, '途中と結果', four);
  for (const p of c.pages) { await grabState(p, 'mahjong'); await q(p, () => { const f = window.__G.cpu; window.__G.cpu = (...x) => (window.__cpu ? f.apply(window.__G, x) : null); }); }
  await from(c, hit.s);
  if (!last) await scene(ctx, c, calc, '途中', out);
  const ware = await q(c.host, () => { const e = document.querySelector('.mj-ware'), b = (x) => x.getBoundingClientRect(), a = b(e); return { 印: [Math.round(a.width), Math.round(a.height)], すき間: Math.min(...[...e.parentElement.children].filter((x) => x !== e).map((x) => { const o = b(x); return Math.round(Math.max(o.left - a.right, a.left - o.right, o.top - a.bottom, a.top - o.bottom)); })) }; });
  c.ok('3 「割」の印が、隣の風と点数に重ならない', ware.すき間 >= 0, ware);
  const w = await seatPage(c, hit.m.p);
  if (w) await act(c, w, hit.m); else await q(c.host, () => { window.__cpu = true; }); // 和了る人が CPU の席なら、CPU に打たせる
  c.ok('前提: 割れ目のかかわる和了の結果が出る', (await Promise.all(c.pages.map((p) => waitFor(p, () => window.__s.h.phase === 'end' && !!document.querySelector('.mj-flow'), null, 15000)))).every(Boolean));
  c.ok('前提: 「×2」まで出そろう', (await Promise.all(c.pages.map((p) => waitFor(p, () => !!document.querySelector('.mj-x2') && !document.getAnimations().some((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations !== Infinity), null, 20000)))).every(Boolean));
  if (!last) {
    for (const [i, p] of c.pages.entries()) { await setSkin(p, DARK[i]); await q(p, () => document.querySelector('.mj-flow').scrollIntoView({ block: 'center' })); await sleep(200); await shot(p, `mahjong-点の受け渡し-${i}-${DARK[i]}`); }
    await scene(ctx, c, calc, '局の結果', out);
    for (const [i, p] of c.pages.entries()) { // 横向き: 「×2」と点の受け渡しの図
      await p.setViewportSize({ width: 844, height: 390 });
      await sleep(600);
      await q(p, () => document.querySelector('.mj-flow').scrollIntoView({ block: 'center' }));
      await sleep(200);
      const L = await q(p, () => window.__g4.layout()), v = await q(p, () => { const f = document.querySelector('.mj-flow').getBoundingClientRect(), m = document.querySelector('.mj-x2 circle').getBoundingClientRect(), hit = [...document.querySelectorAll('.mj-flow text.mj-alab, .mj-flow .mj-fseat')].filter((e) => getComputedStyle(e).opacity !== '0').filter((e) => { const b = e.getBoundingClientRect(); return Math.min(b.right, m.right) - Math.max(b.left, m.left) > 2 && Math.min(b.bottom, m.bottom) - Math.max(b.top, m.top) > 2; }).map((e) => e.textContent); return { 図: [Math.round(f.width), Math.round(f.height)], 画面に入る: f.top >= -1 && f.bottom <= innerHeight + 1, 丸: Math.round(m.width), hit }; });
      c.ok(`4 局の結果を横向きで（${i + 1}台目）: 字が切れない・重ならない・横にはみ出さない`, !L.length, L);
      c.ok(`5 局の結果を横向きで（${i + 1}台目）: 点の受け渡しの図が画面に入り、「×2」の丸が点と名前に重ならない`, v.画面に入る && !v.hit.length, v);
      out[`横向き・${i + 1}台目`] = v;
      await shot(p, `mahjong-横向き-${i}-${DARK[i]}`);
    }
    return out;
  }
  await q(c.host, () => { window.__cpu = true; });
  for (const p of c.pages) await p.click('button:has-text("最終結果へ")', { timeout: 4000 }).catch(() => {}); // 全員が押すと進む（押さない人がいても30秒で進む）
  c.ok('前提: 1局で終わり、判子が出る', (await Promise.all(c.pages.map((p) => waitFor(p, () => !!window.__stamp, null, 40000)))).every(Boolean));
  await sleep(4500);
  await c.stay();
  await scene(ctx, c, calc, '結果', out);
  return out;
}

async function darkShogi(ctx) {
  const { sleep, shot } = ctx, calc = await calcPage(ctx), out = {}, S = GAMES.shogi, two = { late: ['players=2'] };
  let hit = null; // CPU どうしで指させて、両方に持ち駒がある所から王手で決着する手を探す
  for (let g = 0; g < 400 && !hit; g++) for (let s = S.init({ rules: { oute: 'on' } }), k = 0; k < 200 && !s.result; k++) {
    const m = S.cpu(s, s.turn, { cpu: 'weak' }), n = S.apply(s, m);
    if (/王手/.test(n.result?.reason ?? '') && s.hands.every((h) => h.some(Boolean))) { hit = { s, m }; break; }
    s = n;
  }
  if (part('始め')) {
    const a = await trio(ctx, 'shogi', ['oute=on'], '始め', two);
    await from(a);
    await scene(ctx, a, calc, '始め', out);
    await a.close();
  }
  const c = await trio(ctx, 'shogi', ['oute=on'], '途中と結果', two), { keys, checks, ...rest } = hit.s; // 千日手の数え（Map など）は init の物のまま
  await from(c, { ...rest, ...(Array.isArray(keys) ? { keys } : {}), ...(Array.isArray(checks) ? { checks } : {}) });
  await scene(ctx, c, calc, '途中', out);
  for (const [i, p] of c.pages.entries()) await setSkin(p, DARK[i]);
  await act(c, await seatPage(c, hit.s.turn), hit.m);
  c.ok('前提: 「王手！」が出る', (await Promise.all(c.pages.map((p) => waitFor(p, () => !!document.querySelector('.sg-oute'), null, 8000)))).every(Boolean));
  await sleep(300);
  await Promise.all(c.pages.map((p, i) => shot(p, `shogi-王手-${i}-${DARK[i]}`)));
  c.ok('前提: 判子が出る', (await Promise.all(c.pages.map((p) => waitFor(p, () => !!window.__stamp, null, 12000)))).every(Boolean));
  await sleep(500);
  await Promise.all(c.pages.map((p, i) => shot(p, `shogi-判子-${i}-${DARK[i]}`)));
  await sleep(4500);
  await c.stay();
  await scene(ctx, c, calc, '結果', out);
  // 「王手！」の字は一瞬で消えるので、同じ部品を止めて置き、幅と色の組を変えて測る
  for (const w of [390, 320]) {
    await c.host.setViewportSize({ width: w, height: 844 });
    const v = await q(c.host, () => { const e = document.createElement('div'); e.className = 'sg-oute'; e.textContent = '王手！'; e.style.cssText = 'animation:none;opacity:1'; document.querySelector('#board').append(e); const a = e.getBoundingClientRect(), b = document.querySelector('.sg-grid').getBoundingClientRect(), o = e.parentElement.getBoundingClientRect(); return { 字: [Math.round(a.left), Math.round(a.right)], 盤: [Math.round(b.left), Math.round(b.right)], 中: Math.round((a.left + a.right - o.left - o.right) / 2) }; });
    c.ok(`3 幅${w}: 「王手！」が盤（段の字も入れて）のまんなかで、マスの並びの幅に収まる`, v.字[0] >= v.盤[0] && v.字[1] <= v.盤[1] && Math.abs(v.中) <= 2, v);
    const L = [];
    for (const sk of SKINS) { await setSkin(c.host, sk); await sleep(120); L.push([sk, (await contrast(c.host, calc)).find((x) => x.c.includes('sg-oute'))?.ratio]); }
    c.ok(`4 幅${w}: 「王手！」の字がどの色の組でも読める（明るさの差3以上）`, L.every((x) => x[1] >= 3), L);
    out[`王手の字・幅${w}`] = { ...v, L };
    await q(c.host, () => document.querySelectorAll('.sg-oute').forEach((e) => e.remove()));
  }
  return out;
}
