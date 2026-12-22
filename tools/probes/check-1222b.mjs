// 2026-12-22 の Claude の網羅点検で直したところの確かめの続き（node tools/run-checks.mjs tools/probes/check-1222b.mjs [名前 …]）。
//   *-finger: 2本目の指が触れて離れても、1本目の操作が続く ／ *-back: 待合室から戻っても操作できる ／ views: 作った局面の色・札の重なり・絵の比
import { kit, q, waitFor, startGame, grabState, rejoinByCode } from '../probe-kit.mjs';

export const checks = {
  'kakudo-finger': { game: 'kakudo', args: ['--guests', '0'], max: 120 },
  'tokei-finger': { game: 'tokei', args: ['--guests', '0'], max: 120 },
  'kotoba-finger': { game: 'kotoba', args: ['--guests', '0'], max: 120 },
  'kingyo-finger': { game: 'kingyo', args: ['--guests', '0'], max: 120 },
  'oekaki-finger': { game: 'oekaki', args: [], max: 180 },
  'nawa-back': { game: 'nawa', args: [], max: 150 },
  'mizukiri-back': { game: 'mizukiri', args: [], max: 150 },
  'kingyo-back': { game: 'kingyo', args: [], max: 150 },
  'nearpin-line': { game: 'nearpin', args: ['--guests', '0', '--rule', 'seq=on'], max: 120 },
  'suika-land': { game: 'suika', args: [], max: 150 },
  'yaminabe-land': { game: 'yaminabe', args: ['--guests', '0'], max: 120 },
  'room-offline': { game: 'strike', args: [], max: 120 },
};
export default kit({ 'kakudo-finger': svgFinger, 'tokei-finger': svgFinger, 'kotoba-finger': kotobaFinger, 'kingyo-finger': kingyoFinger, 'oekaki-finger': oekakiFinger, 'nawa-back': nawaBack, 'mizukiri-back': mizukiriBack, 'kingyo-back': kingyoBack, 'nearpin-line': nearpinLine, 'suika-land': suikaLand, 'yaminabe-land': yaminabeLand, 'room-offline': roomOffline });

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

const canNow = (p) => waitFor(p, () => window.__o?.canMove === true && ['open', 'play'].includes(window.__s?.phase), null, 25000);

// 角度あわせ・時計あわせ: 2本目の指で絵が動かず、1本目でまた動く
async function svgFinger(ctx) {
  const { host, ok, sleep, game } = ctx;
  await grabState(host, game); await startGame(ctx); await canNow(host); await sleep(700);
  await q(host, () => { [...document.querySelectorAll('#board svg')].find((x) => x.onpointerdown).id = 'pad-x'; });
  const b = await box(host, '#pad-x'), f = await fingers(host), at = (deg, r = 0.36) => [b.x + b.width * (0.5 + r * Math.sin(deg * Math.PI / 180)), b.y + b.height * (0.5 - r * Math.cos(deg * Math.PI / 180))];
  const html = () => q(host, () => document.querySelector('#pad-x').innerHTML);
  await f.down(1, ...at(40)); await f.move(1, ...at(80)); await sleep(80);
  const a = await html();
  await f.down(2, ...at(220)); await f.move(2, ...at(230)); await f.up(2); await sleep(80);
  ok('2本目の指では動かない', (await html()) === a);
  await f.move(1, ...at(150)); await sleep(80);
  ok('1本目の指でまた動く', (await html()) !== a);
  await f.up(1);
}
async function kotobaFinger(ctx) {
  const { host, ok, sleep } = ctx;
  await grabState(host, 'kotoba'); await startGame(ctx); await canNow(host); await sleep(700);
  const cell = async (i) => { const b = await host.locator(`.kt-cell[data-i="${i}"]`).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  await host.locator('.kt-cell').first().scrollIntoViewIfNeeded();
  const f = await fingers(host), snap = () => q(host, () => [...document.querySelectorAll('.kt-cell')].map((c) => c.className).join('|'));
  await f.down(1, ...(await cell(0))); await f.move(1, ...(await cell(2))); await sleep(80);
  const a = await snap();
  await f.down(2, ...(await cell(20))); await f.up(2); await sleep(80);
  ok('2本目の指が触れて離れても、なぞっている所が消えない', (await snap()) === a && /sel|on|cur/.test(a), a.slice(0, 200));
  await f.move(1, ...(await cell(3))); await sleep(80);
  ok('1本目の指でなぞり続けられる', (await snap()) !== a);
  await f.up(1);
}
async function kingyoFinger(ctx) {
  const { host, ok, sleep } = ctx;
  await grabState(host, 'kingyo'); await armMoves(host); await startGame(ctx); await canNow(host); await sleep(500);
  const b = await box(host), f = await fingers(host), X = (u) => b.x + b.width * u, Y = (v) => b.y + b.height * v;
  await f.down(1, X(0.2), Y(0.5));
  for (let i = 0; i < 4; i++) { await f.down(2, X(0.9), Y(0.9)); await f.up(2); await f.move(1, X(0.2), Y(0.5)); }
  await sleep(150);
  ok('2本目の指を何度置いても、ポイが破れず、すくいもしない', (await q(host, () => window.__m.length)) === 0, await q(host, () => window.__m));
  await f.up(1);
}
async function oekakiFinger(ctx) {
  const { host, guests: [g], ok, sleep } = ctx;
  for (const p of [host, g]) { await grabState(p, 'oekaki'); await armMoves(p); }
  await startGame(ctx);
  await waitFor(host, () => window.__s?.phase === 'choose', null, 15000); await sleep(500);
  const p = (await S(host, '(s,o)=>s.turn===o.me')) ? host : g;
  await waitFor(p, () => window.__s?.phase === 'choose' && [...document.querySelectorAll('#board button')].some((b) => b.offsetParent), null, 8000);
  await q(p, () => [...document.querySelectorAll('#board button')].find((b) => b.offsetParent && !b.disabled)?.click());
  ok('前提: 描く番になる', await waitFor(p, () => !!document.querySelector('.oe-canvas.drawing'), null, 8000)); await sleep(400);
  const b = await box(p, '.oe-canvas'), f = await fingers(p), X = (u) => b.x + b.width * u, Y = (v) => b.y + b.height * v;
  await q(p, () => { window.__m.length = 0; });
  await f.down(1, X(0.2), Y(0.2)); for (let i = 1; i <= 6; i++) await f.move(1, X(0.2 + i * 0.05), Y(0.2));
  await f.down(2, X(0.9), Y(0.9)); await f.up(2);
  for (let i = 1; i <= 6; i++) await f.move(1, X(0.5), Y(0.2 + i * 0.05));
  await f.up(1); await sleep(700);
  const m = await q(p, () => window.__m.filter((x) => x.t === 'line'));
  ok('描きかけの線が切れず、同じひと筆として送られる', m.length >= 1 && new Set(m.map((x) => x.g)).size === 1 && m.reduce((a, x) => a + x.d.length, 0) >= 36, m);
  // もう1本描ける
  await q(p, () => { window.__m.length = 0; });
  await f.down(1, X(0.7), Y(0.3)); await f.move(1, X(0.8), Y(0.4)); await f.up(1); await sleep(400);
  ok('次の線も描ける', (await q(p, () => window.__m.filter((x) => x.t === 'line').length)) >= 1);
}
async function nawaBack(ctx) {
  const { host, guests: [g], ok, sleep } = ctx;
  for (const p of [host, g]) await grabState(p, 'nawa');
  await startGame(ctx); await phase(g, 'play'); await sleep(300);
  await awayBack(ctx, g);
  const me = await S(g, '(s,o)=>o.me'), a = (await S(g, 's=>s.lives'))[me];
  ok('戻ると「ジャンプ！」が押せる', await waitFor(g, () => { const b = document.querySelector('.nw-btn'); return b && !b.disabled; }, null, 3000));
  await sleep(700);
  const b = (await S(g, 's=>s.lives'))[me];
  ok('戻った瞬間に、いない間の縄でライフをまとめて失わない', a - b <= 1, [a, b]);
}
async function mizukiriBack(ctx) {
  const { host, guests: [g], ok, sleep } = ctx;
  for (const p of [host, g]) await grabState(p, 'mizukiri');
  await armMoves(g); await startGame(ctx); await phase(g, 'open'); await sleep(200);
  await awayBack(ctx, g);
  // 代わりの CPU がもう投げていたら、次の回で見る
  const me = await S(g, '(s,o)=>o.me');
  await waitFor(g, (me) => window.__s.phase === 'open' && !window.__s.res[me] && window.__o.canMove, me, 40000); await sleep(300);
  const b = await box(g); const x = b.x + b.width * 0.5, y = b.y + b.height * 0.5;
  await g.mouse.move(x, y); await g.mouse.down(); await g.mouse.move(x - b.width * 0.3, y + b.width * 0.08, { steps: 5 }); await g.mouse.up();
  ok('戻ってから投げられる', await waitFor(g, () => window.__m.some((m) => m.t === 'throw'), null, 12000));
}
async function kingyoBack(ctx) {
  const { host, guests: [g], ok, sleep } = ctx;
  for (const p of [host, g]) await grabState(p, 'kingyo');
  await armMoves(g); await startGame(ctx); await phase(g, 'play'); await sleep(300);
  await awayBack(ctx, g);
  await q(g, () => { window.__m.length = 0; });
  const b = await box(g); // 速く動かし続けると、ポイが破れる（操作が効いている印）
  await g.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.3); await g.mouse.down();
  for (let i = 0; i < 40; i++) await g.mouse.move(b.x + b.width * (i % 2 ? 0.2 : 0.8), b.y + b.height * (i % 2 ? 0.3 : 0.7));
  await g.mouse.up(); await sleep(400);
  ok('戻ってからポイの操作が効く', (await q(g, () => window.__m.length)) > 0);
}
async function nearpinLine(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'nearpin'); await startGame(ctx); await phase(host, 'open');
  const out = {};
  for (const w of [390, 375, 360]) {
    await host.setViewportSize({ width: w, height: 844 });
    out[w] = await q(host, async () => {
      const G = window.__G; G.__real ??= G.render; G.render = G.__real;
      const s0 = G.apply(G.init(6, 1, { rules: { seq: 'on' } }), { p: -1, t: 'next' });
      const s = { ...s0, ans: s0.ans.map((_, p) => (p < 4 ? { v: 1234567 + p * 11, ms: 1000 } : null)) };
      G.render(document.getElementById('board'), s, { ...window.__o, me: 5, names: ['ながいなまえのひと', 'ながいなまえのふた', 'ながいなまえのさん', 'ながいなまえのよん', 'い', 'う'], watching: false, cpu: null, sub: null });
      G.render = () => {};
      await new Promise((r) => setTimeout(r, 700));
      const r = [...document.querySelectorAll('.nq-sm')].map((e) => e.getBoundingClientRect()); let bad = 0;
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (Math.min(r[i].right, r[j].right) - Math.max(r[i].left, r[j].left) > 1 && Math.min(r[i].bottom, r[j].bottom) - Math.max(r[i].top, r[j].top) > 1) bad++;
      return [r.length, bad];
    });
  }
  await shot(host, 'near4');
  ok('4人が答えた時点で、長い名前と7桁の数の札が重ならない', Object.values(out).every(([n, bad]) => n === 4 && bad === 0), out);
}
// 横向き: 歩く場面と結果の場面が1画面に収まる
async function suikaLand(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  for (const p of [host, g]) { await grabState(p, 'suika'); await p.setViewportSize({ width: 667, height: 375 }); }
  await startGame(ctx); await phase(host, 'walk', 25000); await phase(g, 'walk', 5000); await sleep(900);
  const m = (p, sel) => q(p, (sel) => { const r = [...document.querySelectorAll(sel)].map((e) => e.getBoundingClientRect()); return { h: innerHeight, top: Math.min(...r.map((x) => x.top)), bottom: Math.max(...r.map((x) => x.bottom)), side: document.documentElement.scrollWidth - innerWidth }; }, sel);
  for (const [n, p] of [['ホスト', host], ['ゲスト', g]]) { const r = await m(p, '.swr-canvas, .swr-pad button, .swr-head'); ok(`667x375 ${n}: 絵・時間・ボタンが全部見える`, r.top >= -1 && r.bottom <= r.h + 1 && r.side <= 0, r); }
  const wide = (p) => q(p, () => { const c = document.querySelector('.cc-opps').getBoundingClientRect(), b = document.querySelector('#board').getBoundingClientRect(); return [Math.round(c.width), Math.round(b.width)]; });
  const wd = await wide(host); ok('名前の札は盤の横幅いっぱい', wd[0] >= wd[1] - 40, wd);
  const h = (await S(host, '(s,o)=>o.me')) === 0 ? host : g;
  await h.locator('.swr-btn.swing').dispatchEvent('pointerdown', { pointerId: 1 });
  await phase(h, 'shown', 5000); await sleep(700);
  const r = await m(h, '.swr-canvas, .swr-res'); await shot(h, 'land-shown');
  ok('667x375: 結果の札と地図も横に並び、画面の中に全部見える', r.side <= 0 && r.top >= -1 && r.bottom <= r.h + 1, r);
}
// 横向きの闇鍋: 自分で送ったページが、だれかの手で引き戻されない
async function yaminabeLand(ctx) {
  const { host, ok, sleep } = ctx;
  await grabState(host, 'yaminabe'); await host.setViewportSize({ width: 740, height: 360 });
  await q(host, () => { const G = window.__G, r = G.render; window.__n = 0; G.render = function (...a) { window.__n++; return r.apply(this, a); }; });
  await startGame(ctx); await phase(host, 'put'); await sleep(900);
  const y0 = await q(host, () => scrollY);
  await q(host, () => { window.scrollTo(0, 0); window.__n = 0; });
  await waitFor(host, () => window.__n > 0, null, 8000); await sleep(800);
  const r = await q(host, () => [scrollY, window.__n]);
  ok('描き直しがあっても、送ったページはそのまま', y0 > 20 && r[0] < 5 && r[1] > 0, { y0, r });
}
// 「だれもいません」の箱が出たまま切れたら、つなぎ直していると出す
async function roomOffline(ctx) {
  const { guests: [g], ok, sleep } = ctx;
  await g.click('#btn-leave'); await g.click('.leave-pop button:has-text("出る")', { timeout: 2000 }).catch(() => {});
  await waitFor(g, () => !document.querySelector('#screen-home').hidden, null, 5000); await sleep(500);
  await rejoinByCode(g, 'ZZZZ7');
  await waitFor(g, () => document.querySelector('.nr-h')?.textContent.includes('だれもいません'), null, 15000);
  await g.context().setOffline(true);
  const vis = (v) => q(g, (v) => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await vis('hidden'); await sleep(3500); await vis('visible');
  ok('切れている間は「つなぎ直しています…」で、箱は残る', await waitFor(g, () => document.querySelector('.nr-h')?.textContent.includes('つなぎ直しています') && !!document.querySelector('.no-room input'), null, 15000), await q(g, () => document.querySelector('#status').textContent));
  ok('10秒たつと「もう一度つなぐ」が1つだけ出る', await waitFor(g, () => document.querySelectorAll('.conn-late').length === 1 && [...document.querySelectorAll('button')].filter((b) => b.textContent.includes('もう一度つなぐ') && b.offsetParent).length === 1, null, 14000), await q(g, () => document.querySelector('#screen-play').innerText.slice(0, 300)));
  await g.context().setOffline(false);
  ok('つながると「だれもいません」に戻る', await waitFor(g, () => document.querySelector('.nr-h')?.textContent.includes('だれもいません') && !document.querySelector('.conn-late'), null, 20000));
}
