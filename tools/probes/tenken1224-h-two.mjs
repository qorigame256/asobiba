// 2026-12-24 の点検の直し（組 H）のうち、2台の本物の画面の確認（node tools/run-checks.mjs tools/probes/tenken1224-h-two.mjs [名前]。形は tools/probe-kit.mjs）。
//   danmaku-away・bombs-away 裏に回って5秒ほどたった席（ゲストもホストも）を CPU が代わりに動かし、戻ったら返す ／
//   tsuna-hold・sumo-hold 連打のボタンの上で Enter を押しっぱなしにしても1回だけ
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

export const checks = {
  'danmaku-away': { game: 'danmaku', args: ['--rule', 'lives=3', '--rule', 'level=hard', '--rule', 'time=120'], max: 200 },
  'bombs-away': { game: 'bombs', args: ['--rule', 'lives=5', '--rule', 'speed=fast'], max: 200 },
  'tsuna-hold': { game: 'tsuna', args: [], max: 100 },
  'sumo-hold': { game: 'sumo', args: [], max: 100 },
};
export default kit({ 'danmaku-away': (c) => away(c, 'danmaku'), 'bombs-away': (c) => away(c, 'bombs'), 'tsuna-hold': tsunaHold, 'sumo-hold': sumoHold });

// 別のタブを見ている形: 描き替えを止め、裏に回った知らせを出す（予約と通信は動いたまま。PC のブラウザと同じ）
const arm = (p) => q(p, () => {
  const raf = window.requestAnimationFrame.bind(window); let hid = false; let wait = [];
  window.requestAnimationFrame = (f) => (hid ? (wait.push(f), 0) : raf((t) => (hid ? wait.push(f) : f(t))));
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hid ? 'hidden' : 'visible') });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hid });
  window.__hide = (v) => { hid = v; document.dispatchEvent(new Event('visibilitychange')); if (!v) { const w = wait; wait = []; w.forEach((f) => raf(f)); } };
});
const hide = (p, v) => q(p, (v) => window.__hide(v), v);

async function away(ctx, id) {
  const { host, guests: [g], ok, sleep, timeLeft } = ctx;
  for (const p of [host, g]) { await grabState(p, id); await arm(p); }
  await startGame(ctx);
  for (const p of [host, g]) await waitFor(p, () => window.__s?.phase === 'play' && window.__o?.canMove, null, 15000);
  const seat = { host: await q(host, () => window.__o.me), guest: await q(g, () => window.__o.me) };
  const sub = (p) => q(host, (p) => !!window.__o.sub[p], p);
  const lost = (p) => q(g, (p) => (window.__s.hits ?? window.__s.boom)[p], p);
  const alive = (p) => q(g, (p) => window.__s.phase === 'play' && (window.__s.dead ?? window.__s.out)[p] === null, p);
  await hide(g, true);
  await sleep(3000);
  ok('3秒ではまだ代わらない', !(await sub(seat.guest)));
  ok('5秒ほどでゲストの席を CPU が代わる', await waitFor(host, (p) => window.__o.sub[p], seat.guest, 5000));
  await sleep(2000);
  const n0 = await lost(seat.guest);
  await hide(g, false);
  const t0 = Date.now(); // 中継サーバーが遅れることがあるので、かかった時間も書き出す
  const back = await waitFor(host, (p) => !window.__o.sub[p], seat.guest, 8000);
  const took = Date.now() - t0;
  ok('戻ったら返す（次の生存確認より早い）', back && took < 4000, took);
  console.log(`      返すまで ${took}ms`);
  await sleep(1500);
  ok('戻った直後に続けて負けない', (await alive(seat.guest)) && (await lost(seat.guest)) - n0 <= 1, [n0, await lost(seat.guest)]);
  if (id === 'danmaku') ok('止まった対局は、戻った人の自己ベストに数えない', await q(g, (p) => window.__G.record.of(window.__s, p, []) === null, seat.guest));
  // 部屋を作った人自身
  const h0 = await lost(seat.host);
  await hide(host, true);
  await waitFor(host, (p) => window.__o.sub[p], seat.host, 9000);
  ok('5秒ほどでホスト自身の席も CPU が代わる', await sub(seat.host));
  await hide(g, true); // 何もしないゲストが先に負けて終わらないように、ゲストの席も代わってもらう
  let hurt = false;
  while (!hurt && timeLeft() > 15000) { await sleep(1000); hurt = (await lost(seat.host)) > h0; if (!(await alive(seat.host))) break; }
  ok('裏にいるホストの席も当たる', hurt, [h0, await lost(seat.host)]);
  await hide(host, false);
  await sleep(500);
  ok('ホストの席もすぐ返す', !(await sub(seat.host)));
  return { seat };
}

// キーの押しっぱなし（同じキーを down し続けると、2回目からくり返しの keydown になる）
const hold = async (p, sel, ms) => {
  await q(p, (sel) => document.querySelector(sel).focus(), sel);
  const t = Date.now(); let n = 0;
  while (Date.now() - t < ms) { await p.keyboard.down('Enter'); n += 1; await p.waitForTimeout(25); }
  await p.keyboard.up('Enter');
  return n;
};
async function tsunaHold(ctx) {
  const { guests: [g], host, ok, sleep } = ctx;
  for (const p of [host, g]) await grabState(p, 'tsuna');
  await startGame(ctx);
  await waitFor(g, () => window.__s?.phase === 'play' && window.__o?.canMove, null, 15000);
  await sleep(300);
  const n = await hold(g, '.ts-btn', 1500);
  await sleep(1200);
  const v = await q(g, () => window.__s.taps[window.__o.me]);
  ok('綱引き: Enter の押しっぱなしは1回だけ数える', v === 1 && n > 10, { v, n });
  return { v, n };
}
async function sumoHold(ctx) {
  const { host, ok, sleep } = ctx;
  await startGame(ctx);
  const sel = await q(host, () => { const b = [...document.querySelectorAll('#board button')].find((x) => x.onpointerdown && x.offsetParent); b.id = 'tap-btn'; window.__hit = 0; new MutationObserver((l) => { for (const m of l) if (m.type === 'attributes' && b.classList.contains('hit')) window.__hit += 1; }).observe(b, { attributes: true, attributeFilter: ['class'] }); return '#tap-btn'; });
  await sleep(3500);
  const n = await hold(host, sel, 800);
  const v = await q(host, () => window.__hit);
  ok('紙相撲: Enter の押しっぱなしは1回だけ数える', v >= 1 && v <= 2 && n > 10, { v, n });
  return { v, n };
}
