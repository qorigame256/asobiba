// 2026-12-22 の Claude の網羅点検で直したところを、画面に出さないブラウザで確かめる（node tools/run-checks.mjs tools/probes/check-1222.mjs [名前 …]）。
import { kit, q, waitFor, startGame, grabState, rejoinByCode } from '../probe-kit.mjs';

export const checks = {
  'strike-back': { game: 'strike', args: ['--rule', 'share=true'], max: 150 },
  'tower-back': { game: 'tower', args: [], max: 150 },
  'suika-walk': { game: 'suika', args: [], max: 150 },
  'darts-finger': { game: 'darts', args: ['--guests', '0'], max: 120 },
  'meiro-finger': { game: 'meiro', args: ['--guests', '0', '--rule', 'level=s'], max: 120 },
  'katachi-finger': { game: 'katachi', args: ['--guests', '0'], max: 120 },
  'c4-was': { game: 'connect4', args: ['--guests', '0', '--rule', 'lastcol=on'], max: 120 },
  'room-code': { game: 'isutori', args: [], max: 150 },
  'lobby-drawn': { game: 'isutori', args: [], max: 150 },
  'hitofude-draw': { game: 'hitofude', args: ['--guests', '0', '--rule', 'author=on'], max: 120 },
};
export default kit({ 'strike-back': strikeBack, 'tower-back': towerBack, 'suika-walk': suikaWalk, 'darts-finger': dartsFinger, 'meiro-finger': meiroFinger, 'katachi-finger': katachiFinger, 'c4-was': c4Was, 'room-code': roomCode, 'lobby-drawn': lobbyDrawn, 'hitofude-draw': hitofudeDraw });

const S = (p, f) => q(p, `(${f})(window.__s, window.__o)`);
const phase = (p, x, ms = 20000) => waitFor(p, (x) => window.__s?.phase === x, x, ms);
const box = async (p, sel = '#board canvas') => { const c = p.locator(sel).first(); await c.scrollIntoViewIfNeeded(); return c.boundingBox(); };
async function fingers(p) { // CDP のタッチ（unverified-1222b.mjs と同じ）
  const c = await p.context().newCDPSession(p), pts = new Map();
  const send = (type, list = [...pts]) => c.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([id, a]) => ({ id, x: a[0], y: a[1] })) });
  return {
    down: async (id, x, y) => { pts.set(id, [x, y]); await send('touchStart'); },
    move: async (id, x, y) => { pts.set(id, [x, y]); await send('touchMove'); },
    up: async (id) => { const a = pts.get(id); pts.delete(id); await send('touchEnd', [[id, a]]); },
  };
}
// 送られた手を書き留める
const armMoves = (p) => q(p, () => { const G = window.__G, r = G.render; window.__m = []; G.render = function (root, s, o) { const f = o.onMove; return r.call(this, root, s, /^\(\) => \{\s*\}$/.test(String(f)) ? o : { ...o, onMove: (m) => { window.__m.push(m); return f(m); } }); }; });
// 待合室へ行って、戻る
async function awayBack({ sleep, menu }, g) {
  await menu(g, '待合室へ'); await sleep(500);
  await g.click('[role=alertdialog] button:has-text("待合室へ")', { timeout: 1200 }).catch(() => {});
  await g.waitForSelector('button:has-text("対局の画面に戻る")', { timeout: 8000 }); await sleep(3500);
  await g.click('button:has-text("対局の画面に戻る")');
  await waitFor(g, () => window.__o?.canMove === true && !document.querySelector('#board').hidden, null, 8000); await sleep(1200);
}

async function strikeBack(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  for (const p of [host, g]) await grabState(p, 'strike');
  await startGame(ctx); await phase(g, 'play'); await sleep(600);
  const me = await S(g, '(s,o)=>o.me');
  const pull = async () => { const b = await box(g); const x = b.x + b.width / 2, y = b.y + b.height * 0.5; await g.mouse.move(x, y); await g.mouse.down(); await g.mouse.move(x + 10, y + b.width * 0.13, { steps: 4 }); await g.mouse.up(); await sleep(1500); };
  await pull();
  const u1 = (await S(g, 's=>s.used'))[me];
  ok('前提: 1球投げられる', u1 === 1, u1);
  await awayBack(ctx, g);
  const u2 = (await S(g, 's=>s.used'))[me];
  ok('いない約4秒で、代わりの CPU が投げるのは3球まで', u2 - u1 <= 3, [u1, u2]);
  await pull();
  const u3 = (await S(g, 's=>s.used'))[me];
  ok('待合室から戻っても投げられる', u3 === u2 + 1, [u2, u3]);
  // 観戦の画面: 取られた板は立っていない（穴の真ん中より少し左上は、板の白でなく暗い）
  await q(g, () => { window.__G.render(document.getElementById('board'), window.__s, { ...window.__o, watching: true, canMove: false }); }); await sleep(500);
  await shot(g, 'strike-watch');
  return { u1, u2, u3 };
}
async function towerBack(ctx) {
  const { host, guests: [g], ok, sleep } = ctx;
  for (const p of [host, g]) await grabState(p, 'tower');
  await armMoves(g);
  await startGame(ctx); await phase(g, 'play'); await sleep(500);
  await awayBack(ctx, g);
  await q(g, () => { window.__m.length = 0; });
  ok('戻ると「落とす！」が押せる', await waitFor(g, () => { const b = document.querySelector('.tw-btn'); return b && !b.disabled; }, null, 4000));
  await sleep(1200); await g.click('.tw-btn'); await sleep(300);
  ok('戻ってから押すと手が送られる', (await q(g, () => window.__m.length)) > 0);
}
async function suikaWalk(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  for (const p of [host, g]) await grabState(p, 'suika');
  await startGame(ctx);
  // 歩き始めの帯
  await phase(host, 'walk', 25000);
  const bar = await q(host, () => { const f = document.querySelector('.swr-head .pt-timebar div'); return f.getBoundingClientRect().width / f.parentElement.getBoundingClientRect().width; });
  ok('歩き始めの残り時間の帯は、ほぼいっぱい', bar > 0.96, bar);
  const [h, w] = (await S(host, '(s,o)=>o.me')) === 0 ? [host, g] : [g, host];
  await phase(w, 'walk', 5000); await phase(h, 'walk', 5000); await sleep(300);
  const lum = (p, sel) => q(p, (sel) => {
    const L = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const out = {};
    for (const k of ['yoru', 'sumi', 'hoshi', 'cream']) { document.documentElement.dataset.skin = k; const e = document.querySelector(sel); const c = getComputedStyle(e), a = L(c.color), b = L(c.backgroundColor); out[k] = +((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2); }
    document.documentElement.dataset.skin = 'yoru';
    return out;
  }, sel);
  const c1 = await lum(w, '.swr-btn.vL'), c2 = await lum(h, '.swr-btn.walk');
  ok('声と歩くのボタンの字が、どの色でも読める（4.5以上）', Object.values(c1).every((v) => v >= 4.5) && Object.values(c2).every((v) => v >= 4.5), [c1, c2]);
  await sleep(400); await shot(w, 'suika-watch-yoru'); await shot(h, 'suika-walk-yoru');
  // 割る人が抜ける: 見ている画面で、位置がとばずに続く
  await h.locator('.swr-btn.walk').dispatchEvent('pointerdown', { pointerId: 1 }); await sleep(1500); await h.locator('.swr-btn.walk').dispatchEvent('pointerup', { pointerId: 1 });
  if (h === g) {
    await ctx.menu(g, '待合室へ'); await sleep(400); await g.click('[role=alertdialog] button:has-text("待合室へ")', { timeout: 1200 }).catch(() => {});
    await sleep(1500);
    ok('割る人が抜けてすぐには振らない', (await S(host, 's=>s.phase')) === 'walk');
    ok('代わりの CPU が道の終わりで振る', await phase(host, 'shown', 14000));
  }
  return { bar, c1, c2, breaker: h === g ? 'ゲスト' : 'ホスト' };
}
async function dartsFinger(ctx) {
  const { host, ok, sleep } = ctx;
  await grabState(host, 'darts'); await armMoves(host); await startGame(ctx);
  await waitFor(host, () => window.__o?.canMove && document.querySelector('#board canvas'), null, 20000); await sleep(2500);
  const b = await box(host), f = await fingers(host), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await f.down(1, x, y); await sleep(200); await f.down(2, x + 60, y + 60); await sleep(150); await f.up(2); await sleep(250);
  ok('2本目の指を離しても投げない', (await q(host, () => window.__m.length)) === 0, await q(host, () => window.__m));
  await f.move(1, x + 20, y); await sleep(100); await f.up(1); await sleep(250);
  ok('1本目の指を離すと投げる', (await q(host, () => window.__m.filter((m) => m.t === 'throw').length)) === 1, await q(host, () => window.__m));
}
async function meiroFinger(ctx) {
  const { host, ok, sleep } = ctx;
  await grabState(host, 'meiro'); await armMoves(host); await startGame(ctx);
  await waitFor(host, () => window.__o?.canMove && document.querySelector('#board canvas'), null, 20000); await sleep(1500);
  // 正解の道のマス（スタートから）
  const cells = await q(host, async () => {
    const m = await import(new URL('js/games/meiro.js', location.href).href); const s = window.__s, maze = s.qs[s.q], n = s.size;
    const sol = m.solve(maze, n);
    if (typeof sol[0] === 'number') return sol;
    let c = 0; const out = [0]; for (const d of sol) { c = m.stepOf(maze, n, c, d); out.push(c); } return out;
  });
  const b = await box(host), f = await fingers(host), k = b.width / 9, at = (c) => [b.x + (c % 9 + 0.5) * k, b.y + (Math.floor(c / 9) + 0.5) * k];
  const half = Math.floor(cells.length / 2);
  await f.down(1, ...at(cells[0]));
  for (const c of cells.slice(1, half)) { await f.move(1, ...at(c)); await sleep(30); }
  await f.down(2, ...at(cells[half - 1]).map((v) => v + 5)); await f.up(2); await sleep(100);
  for (const c of cells.slice(half)) { await f.move(1, ...at(c)); await sleep(30); }
  await f.up(1); await sleep(400);
  ok('2本目の指が触れて離れても、1本目でゴールまで行ける', await q(host, () => window.__m.some((m) => m.t === 'done')), { cells });
}
async function katachiFinger(ctx) {
  const { host, ok, sleep } = ctx;
  await grabState(host, 'katachi'); await armMoves(host); await startGame(ctx);
  await phase(host, 'open'); await waitFor(host, () => window.__o?.canMove, null, 5000); await sleep(400);
  const sel = await q(host, () => { const e = [...document.querySelectorAll('#board svg')].find((x) => x.onpointerdown); e.id = 'pad-x'; return '#pad-x'; });
  const b = await box(host, sel), f = await fingers(host), X = (u) => b.x + b.width * u, Y = (v) => b.y + b.height * v;
  await f.down(1, X(0.3), Y(0.3));
  for (let i = 1; i <= 8; i++) await f.move(1, X(0.3 + i * 0.05), Y(0.3));
  await f.down(2, X(0.9), Y(0.9)); await f.up(2); await sleep(100);
  ok('2本目の指を離しても送らない', (await q(host, () => window.__m.length)) === 0);
  for (let i = 1; i <= 8; i++) await f.move(1, X(0.7), Y(0.3 + i * 0.05));
  await f.up(1); await sleep(300);
  const pts = await q(host, () => window.__m.find((m) => m.t === 'draw')?.pts ?? []);
  ok('描きかけの線が消えず、1本目の線が全部送られる', pts.length >= 24 && pts[0] < 80 && pts.at(-1) > 120, pts);
}
async function c4Was(ctx) {
  const { host, ok, sleep } = ctx;
  await grabState(host, 'connect4'); await startGame(ctx); await sleep(2500);
  const seen = [];
  for (let k = 0; k < 3; k++) {
    if (!(await waitFor(host, () => window.__o?.canMove === true && !document.querySelector('.end-stamp'), null, 12000))) break;
    const c = await q(host, (k) => { const b = [...document.querySelectorAll('#board .playable')]; b[(k * 2) % b.length].click(); return true; }, k);
    await sleep(700); if (!(await waitFor(host, () => window.__o?.canMove === true, null, 12000))) break; await sleep(700);
    await host.click('button:has-text("さっきの手")').catch(() => ctx.menu(host, 'さっきの手'));
    let was = null;
    for (let i = 0; i < 25 && !was?.length; i++) { await sleep(80); was = await q(host, () => [...document.querySelectorAll('#board .was')].map((e) => [...document.querySelectorAll('#board .c4-col')].indexOf(e.closest('.c4-col')))); }
    seen.push(was); await sleep(2600);
  }
  ok('「さっきの手」で光る列は1つだけ', seen.length >= 2 && seen.every((w) => w && new Set(w).size === 1), seen);
  return seen;
}
async function roomCode(ctx) {
  const { guests: [g], ok, sleep, code } = ctx;
  await g.click('#btn-leave'); await g.click('.leave-pop button:has-text("出る")', { timeout: 2000 }).catch(() => {});
  await waitFor(g, () => !document.querySelector('#screen-home').hidden, null, 5000); await sleep(500);
  const bad = 'ZZZZ7';
  await rejoinByCode(g, bad);
  ok('前提: だれもいない部屋の箱が出る', await waitFor(g, () => !!document.querySelector('.no-room input'), null, 15000));
  await g.fill('.no-room input', ''); await g.focus('.no-room input'); await g.keyboard.type('CU');
  const vis = (v) => q(g, (v) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await vis('hidden'); await sleep(3500); await vis('visible');
  let gone = 0, blur = 0;
  for (let i = 0; i < 40; i++) { await sleep(100); const r = await q(g, () => [!!document.querySelector('.no-room input'), document.activeElement?.closest?.('.no-room') !== null]); if (!r[0]) gone++; if (!r[1]) blur++; }
  ok('裏から戻っても、箱もカーソルも消えない', gone === 0 && blur === 0, { gone, blur });
  // 正しいコードに直して入り、出て、もう一度まちがえたコードで入る
  await g.fill('.no-room input', ''); await g.keyboard.type(code);
  ok('直したコードで部屋に入れる', await waitFor(g, () => !!document.querySelector('.lobby-game'), null, 12000));
  await g.click('#btn-leave'); await g.click('.leave-pop button:has-text("出る")', { timeout: 2000 }).catch(() => {});
  await waitFor(g, () => !document.querySelector('#screen-home').hidden, null, 5000); await sleep(500);
  await rejoinByCode(g, bad);
  await waitFor(g, () => !!document.querySelector('.no-room input'), null, 15000);
  const v = await q(g, () => document.querySelector('.no-room input')?.value);
  ok('もう一度まちがえると、いまのコードが入っている', v === bad, v);
}
async function lobbyDrawn(ctx) {
  const { host, guests: [g], ok, sleep } = ctx;
  const arm = (p) => q(p, () => { window.__b = []; new MutationObserver(() => { const e = document.querySelector('.game-banner'); if (e) window.__b.push(e.textContent); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  for (const p of [host, g]) await arm(p);
  await host.click('.lg-acts button:has-text("抽選")'); await sleep(500);
  await host.click('button:has-text("すぐ決める")'); await sleep(2500);
  const b = [await q(host, () => window.__b.at(-1)), await q(g, () => window.__b.at(-1))];
  ok('「すぐ決める」で、2人とも「に決まりました」と出る', b.every((t) => t?.includes('に決まりました')), b);
  // 観戦に回ったホストが1人になっても戻れる
  await host.click('button:has-text("ゲームを変える")').catch(() => {}); await host.keyboard.press('Escape'); await sleep(400);
  const named = await q(host, () => { const e = [...document.querySelectorAll('[data-m]')][0]; e?.click(); return e?.outerHTML.slice(0, 160); }); await sleep(500);
  const rest = await host.click('button:has-text("次は見る")', { timeout: 3000 }).then(() => true, () => false);
  await host.keyboard.press('Escape'); await sleep(500);
  if (ok('前提: ホストが観戦に回れる', rest, named)) {
    await g.click('#btn-leave'); await g.click('.leave-pop button:has-text("出る")', { timeout: 2000 }).catch(() => {}); await sleep(2500);
    ok('1人になっても「次は遊ぶ」が出ている', await waitFor(host, () => [...document.querySelectorAll('#controls button')].some((b) => b.textContent.includes('次は遊ぶ')), null, 5000));
  }
  return b;
}
async function hitofudeDraw(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'hitofude'); await host.setViewportSize({ width: 375, height: 667 });
  await startGame(ctx); await phase(host, 'draw'); await sleep(1500);
  const m = () => q(host, () => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; }; const btns = [...document.querySelectorAll('.ft-go, .ft-go ~ button')]; return { h: innerHeight, paper: r('.ft-draw'), go: r('.ft-go'), last: Math.round(Math.max(...btns.map((b) => b.getBoundingClientRect().bottom))) }; });
  const a = await m(); await shot(host, 'ft-375');
  ok('375x667: 紙と「この図を出題する」が一緒に見える', a.paper[0] >= 0 && a.last <= a.h, a);
  await host.setViewportSize({ width: 740, height: 360 }); await sleep(400);
  await q(host, () => document.querySelector('.ft-draw').scrollIntoView({ block: 'start' })); await sleep(300);
  const b = await m(); await shot(host, 'ft-740');
  ok('740x360: 紙と「この図を出題する」が一緒に見える', b.go[1] <= b.h, b);
  return { a, b };
}
