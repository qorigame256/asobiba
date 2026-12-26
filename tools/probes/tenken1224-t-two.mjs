// 2026-12-24 の網羅点検の直しのうち、席を少し離れて戻った人の、画面と通信の確認（tools/run-checks.mjs で流す）。計算の分は tenken1224-t-logic.mjs。
//   peek-umigame … 出題者が待合室を2秒見ても、答えが明かされない / peek-oekaki … 描く人・当てる人が2秒見ても、その回が終わらない
//   peek-typing … 打ち終えていない人が2秒見ても、その席が答えたことにならない / back-nawa … 大縄とびで、画面が3.5秒止まって戻る・読み込み直す
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

export const checks = {
  'peek-umigame': { game: 'umigame', args: ['--guests', '1'], max: 120 },
  'peek-oekaki': { game: 'oekaki', args: ['--guests', '1'], max: 160 },
  'peek-typing': { game: 'typing', args: ['--guests', '2', '--rule', 'kind=short'], max: 120 },
  'back-nawa': { game: 'nawa', args: ['--guests', '1'], max: 120 },
};

async function begin(ctx, id) {
  const { host, guests } = ctx;
  for (const p of [host, ...guests]) await grabState(p, id);
  for (const g of guests) await g.waitForSelector('#dock button:has-text("準備OK")', { timeout: 40000 }); // 中継サーバーが混んでいると、出るまで長くかかる
  await startGame(ctx);
}
const seatOf = (host) => q(host, () => window.__o.names.findIndex((n) => /ゲスト1/.test(n)));
// 待合室を2秒見て戻る。待合室に居た間、部屋を作った人の画面で席が代打になっていたかも返す
async function peek({ host, menu, sleep }, g, seat) {
  await menu(g, '待合室へ');
  await sleep(350);
  await g.click('[role=alertdialog] button:has-text("待合室へ")', { timeout: 1200 }).catch(() => {});
  await sleep(1500);
  const sub = await q(host, (p) => !!window.__o.sub?.[p], seat);
  await sleep(500);
  await g.locator('button', { hasText: /対局に戻る|画面に戻る/ }).first().click({ timeout: 3000 });
  await sleep(900);
  return sub;
}

export default kit({
  'peek-umigame': async (ctx) => {
    const { host, guests: [g], ok, sleep } = ctx;
    await begin(ctx, 'umigame');
    ok('前提: 始まる', await waitFor(host, () => window.__s?.phase === 'pick', null, 30000));
    const A = await seatOf(host);
    if (await q(host, () => window.__s.setter) !== A) { await q(host, (to) => window.__o.onMove({ t: 'hand', to }), A); await waitFor(g, (a) => window.__s?.setter === a, A, 8000); }
    await sleep(500);
    await q(g, () => window.__o.onMove({ t: 'pick', idx: 0 }));
    ok('前提: ゲストの問題が出て質問待ち', await waitFor(host, () => window.__s?.phase === 'ask', null, 10000));
    await sleep(800);
    ok('前提: 待合室に居る間は代打', await peek(ctx, g, A));
    const v = await q(host, () => ({ phase: window.__s.phase, setter: window.__s.setter }));
    ok('出題者が待合室を2秒見ただけでは終わらない', v.phase === 'ask' && v.setter === A, v);
  },
  'peek-oekaki': async (ctx) => {
    const { host, guests: [g], ok, sleep } = ctx;
    await begin(ctx, 'oekaki');
    ok('前提: 始まる', await waitFor(host, () => window.__s && window.__o, null, 30000));
    const A = await seatOf(host);
    const done = {};
    for (let i = 0; i < 90 && (!done.draw || !done.guess); i++) {
      const s = await q(host, () => ({ phase: window.__s.phase, turn: window.__s.turn, me: window.__o.me, dn: window.__s.dn }));
      if (s.phase === 'draw') {
        const role = s.turn === A ? 'draw' : 'guess';
        if (!done[role]) {
          await sleep(1500);
          const sub = await peek(ctx, g, A);
          const v = await q(host, (p) => ({ phase: window.__s.phase, dn: window.__s.dn, out: window.__s.out?.[p] ?? null }), A);
          done[role] = true;
          ok(`${role === 'draw' ? '描く人' : '当てる人'}が待合室を2秒見ただけでは、その回が終わらず、降りたことにもならない`, sub && v.phase === 'draw' && v.dn === s.dn && !v.out, { sub, 前: s, 後: v });
        }
        await q(s.turn === A ? g : host, () => window.__o.onMove({ t: 'giveup', k: window.__s.dn }));
      } else if (s.phase === 'pick') for (const p of [host, g]) await q(p, () => { [...document.querySelectorAll('#board button')].find((x) => !x.disabled)?.click(); });
      await sleep(700);
    }
    ok('描く番と当てる番の両方を見た', !!done.draw && !!done.guess, done);
  },
  'peek-typing': async (ctx) => {
    const { host, guests: [g], ok, sleep } = ctx;
    await begin(ctx, 'typing');
    ok('前提: 1問目が開く', await waitFor(host, () => window.__s?.phase === 'open', null, 30000));
    const A = await seatOf(host);
    await sleep(8000);
    const sub = await peek(ctx, g, A);
    const v = await q(host, (p) => ({ phase: window.__s.phase, q: window.__s.q, solved: window.__s.solved[p] }), A);
    ok('待合室を2秒見た席が、答えたことにならない', sub && v.q === 0 && v.solved === null, { sub, ...v });
  },
  'back-nawa': async (ctx) => {
    const { host, guests: [g], ok, sleep } = ctx;
    // 縄が来る150ミリ秒前に押す
    const jump = (p) => q(p, async () => {
      const { timesOf } = await import(new URL('js/games/nawa.js', location.href).href);
      const { clocksOut } = await import(new URL('js/games/party.js', location.href).href);
      let k = null;
      setInterval(() => {
        const e = window.__s?.phase === 'play' && clocksOut().filter(([x]) => /:play$/.test(x)).at(-1);
        if (!e) return;
        const T = timesOf(window.__s.rules);
        if (k === null || e[1] > T[k] + 300) k = T.findIndex((x) => x - 150 > e[1]);
        if (e[1] >= T[k] - 150) { k++; document.querySelector('.nw-btn')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }
      }, 10);
    });
    await begin(ctx, 'nawa');
    await jump(host);
    await jump(g);
    ok('前提: 始まる', await waitFor(g, () => window.__s?.phase === 'play', null, 25000));
    const me = await q(g, () => window.__o.me);
    const life = () => q(host, (p) => window.__s.lives[p], me);
    await sleep(9000);
    const a = await life();
    await q(g, () => { const e = performance.now() + 3500; while (performance.now() < e); });
    await sleep(900);
    const b = await life();
    ok('画面が3.5秒止まって戻っても、いない間の縄でライフが減らない', a > 0 && b === a, { a, b });
    await sleep(2500);
    const c = await life();
    await g.reload();
    await g.waitForSelector('#board *', { timeout: 15000 });
    await sleep(700);
    const d = await life();
    ok('読み込み直した瞬間にライフが減らない', c > 0 && d === c, { c, d });
  },
});
