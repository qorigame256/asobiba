// 2026-12-24 の点検の直し（組 I）を、本物のブラウザの部屋で確かめる（JOBS=1 CHECK_RECORD=0 node tools/run-checks.mjs tools/probes/tenken1224-i-two.mjs [名前 …]）。
//   *-press: 部屋を作った人と CPU 3人で始め、「⚙ 部屋のメニュー」と盤のボタンを、マウス（90ms 押す）と指で30回ずつ押し、効いた数を数える（盤の手はゲームへ渡さずに数だけ数える）。
//   *-swipe: ボタンの上に指を置いてページを送っても押したことにならず、動かさずに離せば1回だけ押したことになる。
//   tap-next: 離した所に別のボタンが出ても、続けて来る click がそのボタンに当たらない（util.js の tapUp）。
//   loupe-redraw: 拡大鏡でねらっている間に描き直されても、離せば窓が消えて、そこに置く。
//   race-press: 方眼紙レースの点（盤）と「ここへ進む」を、マウスと指で押して1回だけ効く。
//   kotoba-hide: ことばさがしの「言葉の一覧を隠す」で、言葉が見つかっても一覧の札の幅と盤の位置が変わらない。
//   sumo-touch: 紙相撲の土俵の上で、押せる間だけページが動かない指定になる。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const cpu3 = ['--guests', '0', '--cpus', '3', '--size', '375x667'];
export const checks = {
  'narabe-press': { game: 'narabe', args: cpu3, max: 200 },
  'numtouch-press': { game: 'numtouch', args: cpu3, max: 200 },
  'jigsaw-swipe': { game: 'jigsaw', args: cpu3, max: 150 },
  'iromizu-swipe': { game: 'iromizu', args: cpu3, max: 150 },
  'kaburi-swipe': { game: 'kaburi', args: [...cpu3.slice(0, 4), '--size', '375x480'], max: 150 },
  'fusen-swipe': { game: 'fusen', args: cpu3, max: 150 },
  'yacht-swipe': { game: 'yacht', args: cpu3, max: 150 },
  'tap-next': { game: 'nim', args: ['--guests', '0'], max: 100 },
  'loupe-redraw': { game: 'gomoku', args: ['--guests', '0', '--size', '375x812'], max: 150 },
  'race-press': { game: 'race', args: ['--guests', '0', '--size', '375x667'], max: 150 },
  'kotoba-hide': { game: 'kotoba', args: [...cpu3, '--rule', 'hide=true'], max: 150 },
  'sumo-touch': { game: 'sumo', args: ['--guests', '0'], max: 120 },
};

// 送る手を window.__sent に書き留める。window.__block の種類の手はゲームへ渡さない
async function begin(ctx) {
  await q(ctx.host, async (id) => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    const g = GAMES[id], orig = g.render;
    window.__sent = [];
    if (orig) g.render = function (root, s, o) { if (o.fresh) window.__fresh = (window.__fresh ?? 0) + 1; const real = o.onMove; return orig.call(this, root, s, { ...o, onMove: (m) => { window.__sent.push(m); if (!window.__block?.includes(m.t)) real(m); } }); };
  }, ctx.game);
  await grabState(ctx.host, ctx.game);
  await startGame(ctx);
  ctx.cdp = await ctx.host.context().newCDPSession(ctx.host);
  ctx.touch = (type, pts = []) => ctx.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
}
// 名前（選び方と、中の字）で、押せる物のまん中
const spot = (p, sel, text = '') => q(p, ([sel, text]) => {
  const e = [...document.querySelectorAll(sel)].find((x) => !x.disabled && x.textContent.includes(text));
  if (!e) return null;
  let r = e.getBoundingClientRect();
  if (r.bottom > innerHeight - 4 || r.top < 4) { e.scrollIntoView({ block: 'center', behavior: 'instant' }); r = e.getBoundingClientRect(); }
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, [sel, text]);
async function press(ctx, at, how, hold = 90) {
  if (how === 'mouse') { await ctx.host.mouse.move(at.x, at.y); await ctx.host.mouse.down(); await ctx.sleep(hold); await ctx.host.mouse.up(); } else { await ctx.touch('touchStart', [at]); await ctx.sleep(hold); await ctx.touch('touchEnd'); }
}
const sentOf = (p, t) => q(p, (t) => window.__sent.filter((m) => m.t === t).length, t);
const kindsOf = (p, t) => q(p, (t) => new Set(window.__sent.filter((m) => m.t === t).map((m) => JSON.stringify(m))).size, t); // 届くまで送り直すゲームがあるので、同じ手は1つと数える

async function menuAndBoard(ctx, board) {
  const { host, ok, sleep } = ctx;
  await begin(ctx);
  await q(host, (b) => { window.__block = b ? [b.t] : []; window.__menu = 0; document.addEventListener('click', (e) => { if (e.target.closest?.('summary')) window.__menu += 1; }, true); }, board);
  ok('前提: 始まる', await waitFor(host, () => window.__s?.phase !== 'ready' && window.__o?.canMove, null, 40000));
  const N = 30, got = {};
  for (const how of ['mouse', 'touch']) {
    for (const what of board ? ['menu', 'board'] : ['menu']) {
      const read = () => (what === 'menu' ? q(host, () => window.__menu) : sentOf(host, board.t));
      let n = 0, hit = 0, skip = 0;
      for (let i = 0; i < N * 3 && n < N; i++) {
        if (!(await q(host, (b) => (!b || !!window.__o?.canMove) && window.__s.phase !== 'end', what === 'board'))) { await sleep(250); continue; }
        const at = what === 'menu' ? await spot(host, 'summary', '部屋のメニュー') : await spot(host, '#board button', board.text);
        if (!at) { await sleep(150); continue; }
        const fresh = () => q(host, () => window.__fresh ?? 0), f0 = await fresh();
        const was = await read(); await press(ctx, at, how); await sleep((how === 'touch' ? 250 : 50) + (i * 37) % 60); // 指の click は遅れて届くことがある
        if ((await fresh()) !== f0) { skip += 1; continue; } // 押している間にほかの人の手が届いた（盤が変わるので、描き直しは要る）。数えない
        n += 1; hit += Math.min(1, (await read()) - was);
      }
      got[`${what}/${how}`] = `${hit}/${n}`; if (skip) got[`${what}/${how}`] += `（手が届いて数えない ${skip}）`;
      ok(`${what === 'menu' ? '部屋のメニュー' : board.text}を${how === 'mouse' ? 'マウス' : '指'}で押すと効く`, n >= 20 && hit >= n - 1, got); // 1回は、ほかの人の手の描き直しに当たりうる
    }
  }
  console.log('      （効いた数）', JSON.stringify(got));
  return got;
}

async function swipe(ctx, { sel = '#board button', text = '', t, ready = null, still = false }) { // still = その上ではページが動かない指定のボタン
  const { host, ok, sleep } = ctx;
  await begin(ctx);
  await q(host, (t) => { window.__block = [t]; }, t);
  ok('前提: 始まる', await waitFor(host, () => window.__o?.canMove && window.__s?.phase !== 'ready', null, 40000));
  await sleep(400);
  if (ready) await ready();
  const got = {};
  for (const [k, move] of [['なぞって送る', true], ['押して離す', false]]) {
    const at = await spot(host, sel, text);
    if (!at) { ok(`前提: ${text}がある`, false); return got; }
    await sleep(100);
    const was = await kindsOf(host, t), y0 = await q(host, () => scrollY);
    await ctx.touch('touchStart', [at]);
    if (move) { // 送れる向きへ送る
      const dir = await q(host, () => (scrollY + innerHeight < document.documentElement.scrollHeight - 130 ? -1 : 1));
      for (let i = 1; i <= 8; i++) { await sleep(16); await ctx.touch('touchMove', [{ x: at.x, y: at.y + dir * i * 15 }]); }
    } else await sleep(90);
    await ctx.touch('touchEnd');
    await sleep(500);
    got[k] = [(await kindsOf(host, t)) - was, Math.round((await q(host, () => scrollY)) - y0)];
  }
  ok('なぞって送っただけでは押したことにならず、ページが動く', got['なぞって送る'][0] === 0 && (still || got['なぞって送る'][1] !== 0), got);
  ok('動かさずに離すと1回だけ効く', got['押して離す'][0] === 1, got);
  return got;
}

async function tapNext(ctx) {
  const { host, ok, sleep } = ctx;
  ctx.cdp = await host.context().newCDPSession(host);
  ctx.touch = (type, pts = []) => ctx.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const got = {};
  for (const how of ['touch', 'mouse']) {
    await q(host, async () => {
      const { tapUp } = await import(new URL('js/games/util.js', location.href).href);
      document.getElementById('t-next')?.remove();
      const box = document.createElement('div'); box.id = 't-next'; box.className = 'board zz'; box.style.cssText = 'position:fixed;left:40px;top:200px;z-index:9999'; document.body.append(box);
      const mk = () => { const b = document.createElement('button'); b.style.cssText = 'width:200px;height:80px;background:#ccc'; box.replaceChildren(b); return b; };
      window.__a = 0; window.__b = 0;
      tapUp(mk(), () => { window.__a += 1; mk().onclick = () => { window.__b += 1; }; });
    });
    await press(ctx, { x: 140, y: 240 }, how); await sleep(500);
    const first = await q(host, () => [window.__a, window.__b]);
    await press(ctx, { x: 140, y: 240 }, how); await sleep(300);
    got[how] = [...first, ...(await q(host, () => [window.__a, window.__b]))].join();
  }
  ok('離した所に出た別のボタンは、次に押したときだけ効く', got.touch === '1,0,1,1' && got.mouse === '1,0,1,1', got);
  return got;
}

async function loupe(ctx) {
  const { host, ok, sleep } = ctx;
  await host.addInitScript(() => { try { localStorage.setItem('bg-view', JSON.stringify({ loupe: true })); } catch { /* 使えない所では何もしない */ } });
  await host.reload();
  await host.waitForSelector('#dock button:has-text("始める"):not([disabled])', { timeout: 20000 });
  await begin(ctx);
  ok('前提: 自分の番が来る', await waitFor(host, () => window.__o?.canMove && document.querySelector('#board .playable'), null, 40000));
  await sleep(600);
  const at = await spot(host, '#board .playable');
  const n = () => q(host, () => document.querySelectorAll('.loupe').length);
  const was = await q(host, () => window.__sent.length);
  await ctx.touch('touchStart', [at]); await sleep(200); const on = await n();
  // 相手のよそ見の知らせなどと同じく、盤が作り直される
  const cut = await q(host, () => { const c = document.querySelector('#board .playable'); const b = document.getElementById('board'); b.replaceChildren(...[...b.childNodes].map((x) => x.cloneNode(true))); return !c.isConnected; });
  await ctx.touch('touchMove', [{ x: at.x + 1, y: at.y }]); await ctx.touch('touchEnd'); await sleep(400);
  const got = { on, cut, left: await n(), sent: (await q(host, () => window.__sent.length)) - was };
  ok('ねらっている間に盤が作り直されても、離すと窓が消える', on === 1 && cut && got.left === 0, got);
  return got;
}

async function race(ctx) {
  const { host, ok, sleep } = ctx;
  await begin(ctx);
  await q(host, () => { window.__block = ['go']; });
  const got = {};
  for (const how of ['mouse', 'touch']) {
    ok(`前提: 自分が選べる（${how}）`, await waitFor(host, () => window.__o?.canMove && document.querySelectorAll('.rc-opt').length > 1, null, 40000));
    // まだ選んでいない点を1つ押すと、その点だけが選ばれる
    const at = await q(host, () => { document.querySelector('.rc-svg').scrollIntoView({ block: 'center', behavior: 'instant' }); const c = [...document.querySelectorAll('.rc-opt:not(.sel)')].at(-1), r = c.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, k: `${c.getAttribute('cx')},${c.getAttribute('cy')}` }; });
    await sleep(150); await press(ctx, at, how); await sleep(200);
    const sel = await q(host, () => { const c = document.querySelector('.rc-opt.sel'); return c && `${c.getAttribute('cx')},${c.getAttribute('cy')}`; });
    const was = await sentOf(host, 'go'); const go = await spot(host, '.rc-go'); await sleep(150); await press(ctx, go, how); await sleep(300);
    got[how] = { 点: sel === at.k, 進む: (await sentOf(host, 'go')) - was };
    ok(`${how === 'mouse' ? 'マウス' : '指'}: 押した点が選ばれ、「ここへ進む」が1回効く`, got[how].点 && got[how].進む === 1, got);
  }
  return got;
}

async function kotobaHide(ctx) {
  const { host, ok } = ctx;
  await begin(ctx);
  ok('前提: 始まる', await waitFor(host, () => window.__s?.phase === 'open' && document.querySelector('.kt-word'), null, 40000));
  const read = () => q(host, () => ({ w: [...document.querySelectorAll('.kt-word')].map((e) => Math.round(e.getBoundingClientRect().width * 2) / 2), top: Math.round(document.querySelector('.kt-grid').getBoundingClientRect().top + scrollY), done: document.querySelectorAll('.kt-word.done').length }));
  const was = await read(); await waitFor(host, () => document.querySelectorAll('.kt-word.done').length >= 3 || window.__s.phase !== 'open', null, 90000); const now = await read();
  ok('言葉が見つかっても、一覧の札の幅と盤の位置が変わらない', now.done >= 3 && was.done === 0 && was.w.join() === now.w.join() && was.top === now.top, { was, now });
  await ctx.shot(host, 'kotoba-hide');
  return { was, now };
}

async function sumo(ctx) {
  const { host, ok, readyAll, sleep } = ctx;
  await readyAll?.(); await host.click('#dock button:has-text("始める"):not([disabled])');
  const read = () => q(host, () => { const c = document.querySelector('.sm-canvas'), b = document.querySelector('.sm-tap'); return c && [getComputedStyle(c).touchAction, b.disabled]; });
  await waitFor(host, () => !!document.querySelector('.sm-canvas'), null, 30000); await sleep(150);
  const first = await read(); await waitFor(host, () => document.querySelector('.sm-tap')?.disabled === false, null, 20000); const live = await read();
  ok('土俵は押せない間は送れて、押せる間だけ動かない', first?.[1] === true && first[0] === 'manipulation' && live?.[0] === 'none', { first, live });
  return { first, live };
}

export default kit({
  'narabe-press': (c) => menuAndBoard(c, { t: 'pass', text: 'パス' }),
  'numtouch-press': (c) => menuAndBoard(c, null),
  'jigsaw-swipe': (c) => swipe(c, { text: 'あきらめる', t: 'pass' }),
  'iromizu-swipe': (c) => swipe(c, { sel: '#board .im-paint', t: 'drop' }),
  'kaburi-swipe': (c) => swipe(c, { text: '決める', t: 'pick', ready: () => q(c.host, () => [...document.querySelectorAll('.kb-pad button, #board button')].find((b) => !b.disabled && /1/.test(b.textContent))?.click()) }),
  'fusen-swipe': (c) => swipe(c, { text: 'やめる', t: 'stop', still: true }),
  'yacht-swipe': (c) => swipe(c, { text: 'サイコロを振る', t: 'roll' }),
  'tap-next': tapNext, 'loupe-redraw': loupe, 'race-press': race, 'kotoba-hide': kotobaHide, 'sumo-touch': sumo,
});
