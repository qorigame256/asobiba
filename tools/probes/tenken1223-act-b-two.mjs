// 2026-12-23 の網羅点検の直しのうち、画面・操作の確認（node tools/run-checks.mjs tools/probes/tenken1223-act-b-two.mjs [名前]。形は tools/probe-kit.mjs）。
//   danmaku-touch 2本目の指・矢印とスペース・抜けて戻った席の位置の送り ／ danmaku-watch 観戦で選んだ人の機体 ／ tsoccer-touch 2本目の指 ／
//   hane-any 絵の外を押しても打てる ／ darts-cross 投げた直後にほかの人の一覧とすれ違っても狙いが切れない・消えた手を送り直す
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

export const checks = {
  'danmaku-touch': { game: 'danmaku', args: ['--rule', 'lives=3', '--rule', 'level=easy', '--rule', 'slow=on'], max: 150 },
  'danmaku-watch': { game: 'danmaku', args: ['--rule', 'lives=3', '--rule', 'level=easy', '--rule', 'dark=on', '--rule', 'slow=on'], max: 150 },
  'tsoccer-touch': { game: 'tsoccer', args: [], max: 120 },
  'hane-any': { game: 'hane', args: ['--rule', 'window=loose'], max: 150 },
  'darts-cross': { game: 'darts', args: [], max: 150 },
};
export default kit({ 'danmaku-touch': danmakuTouch, 'danmaku-watch': danmakuWatch, 'tsoccer-touch': tsoccerTouch, 'hane-any': haneAny, 'darts-cross': dartsCross });

// 送った位置（o.stream）を window.__sent に書き留める
const grabStream = (p, id) => q(p, async (id) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const orig = GAMES[id].render;
  window.__sent = [];
  GAMES[id].render = function (root, s, o) {
    const st = o.stream;
    if (st) o.stream = (d, i) => { window.__sent.push(JSON.parse(JSON.stringify(d))); if (window.__sent.length > 200) window.__sent.shift(); st(d, i); };
    return orig.call(this, root, s, o);
  };
}, id);
const touch = async (p) => {
  const c = await p.context().newCDPSession(p);
  return (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
};
const boxOf = (p, sel) => q(p, (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, sel);
const phase = (p, ph, ms = 15000) => waitFor(p, (ph) => window.__s?.phase === ph && window.__o?.canMove, ph, ms);

// 1本目の指でなぞる → 2本目が触れて離れる → 1本目を続ける。val は「いま送っている値」
async function twoFingers(p, sel, val, sleep) {
  const t = await touch(p);
  const b = await boxOf(p, sel);
  const y = b.y + b.h * 0.7, x0 = b.x + b.w * 0.6;
  await t('touchStart', [[x0, y, 1]]);
  await t('touchMove', [[x0 - b.w * 0.1, y, 1]]);
  await sleep(600);
  const one = await val();
  await t('touchStart', [[x0 - b.w * 0.1, y, 1], [b.x + b.w * 0.9, y, 2]]);
  await sleep(100);
  await t('touchEnd', [[b.x + b.w * 0.9, y, 2]]); // 離した指だけを書く
  await t('touchMove', [[x0 - b.w * 0.3, y, 1]]);
  await sleep(600);
  const two = await val();
  await t('touchEnd', []);
  return { one, two };
}

async function danmakuTouch(ctx) {
  const { host, guests: [g], ok, sleep, menu, shot } = ctx;
  for (const p of [host, g]) { await grabState(p, 'danmaku'); await grabStream(p, 'danmaku'); }
  await startGame(ctx);
  await phase(g, 'play');
  await sleep(300);
  const seat = await q(g, () => window.__o.me);
  const x = () => q(g, (seat) => window.__sent.flatMap((d) => d.a).filter((e) => e[0] === seat).at(-1)?.[1], seat);
  const r = await twoFingers(g, '.ac-canvas', x, sleep);
  ok('弾幕回避: 2本目の指が触れて離れても、1本目の指で動かし続けられる', r.two < r.one - 0.1, r);
  // 矢印キー・スペース: 入力欄にいる間は止めない
  const type = async (label) => {
    await q(g, () => { document.getElementById('kb')?.remove(); const i = Object.assign(document.createElement('input'), { id: 'kb' }); document.body.append(i); i.focus({ preventScroll: true }); });
    for (const k of ['a', 'b', 'Space', 'c', 'ArrowLeft', 'x']) await g.keyboard.press(k);
    const v = await q(g, () => { const v = document.getElementById('kb').value; document.getElementById('kb').blur(); return v; });
    ok(`弾幕回避: ${label}、入力欄でスペースと矢印キーが効く`, v === 'ab xc', v);
  };
  await type('遊んでいる最中でも');
  ok('弾幕回避: 入力欄のスペースでスローを使わない', await q(g, (seat) => window.__s.slow[seat] === null, seat));
  await g.keyboard.down('ArrowRight');
  const x1 = await x();
  await sleep(700);
  await g.keyboard.up('ArrowRight');
  ok('弾幕回避: 入力欄の外では矢印キーで動く', (await x()) > x1 + 0.1 || (await x()) > 0.9, [x1, await x()]);
  // 待合室へ行って CPU が代わる → 戻ったら、ホストはその席の位置を送らない
  const n0 = await q(host, () => window.__sent.length);
  await menu(g, '待合室へ');
  await g.locator('[role="alertdialog"] button', { hasText: '待合室へ' }).click();
  await sleep(1800);
  const during = await q(host, ([seat, n0]) => window.__sent.slice(n0).flatMap((d) => d.a).filter((e) => e[0] === seat).length, [seat, n0]);
  ok('弾幕回避: 抜けている間は CPU がその席を動かす', during > 0, during);
  await type('待合室に戻ったあと');
  await g.locator('button', { hasText: '対局の画面に戻る' }).first().click();
  await sleep(1500);
  await q(host, () => { window.__sent.length = 0; });
  await sleep(2000);
  const after = await q(host, (seat) => ({ all: window.__sent.length, seat: window.__sent.flatMap((d) => d.a).filter((e) => e[0] === seat).length, dead: window.__s.dead }), seat);
  ok('弾幕回避: 戻った人の席の古い動きを、ホストが送り続けない', after.all > 0 && after.seat === 0, after);
  await shot(host, 'danmaku-host');
  return { r, during, after };
}

async function danmakuWatch(ctx) {
  const { host, guests, ok, sleep, shot, join } = ctx;
  await grabState(host, 'danmaku');
  await startGame(ctx);
  const w = await join('みる人');
  await grabState(w, 'danmaku');
  await phase(host, 'play');
  await w.waitForSelector('select', { state: 'visible', timeout: 10000 });
  const id = await q(w, () => { const e = [...document.querySelectorAll('#controls select')].find((x) => [...x.options].some((o) => o.textContent.endsWith(' の画面'))); const op = [...e.options].filter((o) => o.textContent.endsWith(' の画面')); e.value = op[0].value; e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); return op.map((o) => o.textContent); });
  await sleep(500);
  const seat = await q(w, () => window.__o.me);
  const p = seat === (await q(host, () => window.__o.me)) ? host : guests[0];
  // 見ている画面で、その人の名前の字（機体の下に出る）を描いた位置を拾う
  await q(w, (seat) => {
    const f = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, x, y) { if (t === window.__o.names[seat]) window.__at = [x / (this.canvas.clientWidth || 1), y / (this.canvas.clientWidth || 1)]; return f.apply(this, arguments); };
  }, seat);
  const b = await boxOf(p, '.ac-canvas');
  const seen = [];
  for (const fx of [0.25, 0.75]) {
    await p.mouse.move(b.x + b.w * fx, b.y + b.h * 0.6, { steps: 4 });
    await sleep(1500);
    seen.push(await q(w, () => window.__at ?? null));
  }
  ok('弾幕回避: 観戦で選んだ人の機体が、その人の動いた所へ動く', seen.every(Boolean) && Math.abs(seen[0][0] - 0.25) < 0.08 && Math.abs(seen[1][0] - 0.75) < 0.08, { id, seat, seen });
  // 見ている人がスローを使うと、観戦の弾の時計も合わせる（まん中の字で見る）。暗やみの案内は出さない
  await q(w, () => { const f = CanvasRenderingContext2D.prototype.fillText; window.__txt = new Set(); CanvasRenderingContext2D.prototype.fillText = function (t) { window.__txt.add(String(t).slice(0, 7)); return f.apply(this, arguments); }; });
  await p.locator('.dm-slow-btn').click();
  await waitFor(w, () => [...window.__txt].some((t) => t.startsWith('⏱ スロー あ')), null, 12000); // 途中から見に来た人の時計は、来た時に始まるので遅れて効く
  ok('弾幕回避: 観戦でも、見ている人のスローが出る', await q(w, () => [...window.__txt].some((t) => t.startsWith('⏱ スロー あ'))), await q(w, () => [...window.__txt]));
  ok('弾幕回避: 観戦では暗やみの案内を出さない', await q(w, () => !document.querySelector('#status').textContent.includes('暗やみ')), await q(w, () => document.querySelector('#status').textContent));
  await shot(w, 'danmaku-watch');
  return seen;
}

async function tsoccerTouch(ctx) {
  const { host, guests: [g], ok, sleep } = ctx;
  for (const p of [host, g]) { await grabState(p, 'tsoccer'); await grabStream(p, 'tsoccer'); }
  await startGame(ctx);
  await waitFor(g, () => !!window.__o?.canMove && !!document.querySelector('#board canvas'), null, 15000);
  await sleep(2500);
  const r = await twoFingers(g, '#board canvas', () => q(g, () => window.__sent.at(-1)?.c), sleep);
  ok('テーブルサッカー: 2本目の指が触れて離れても、1本目の指で動かし続けられる', Math.abs(r.two) > Math.abs(r.one) + 20, r); // 上の側の人は左右が逆に見えるので、大きさで見る
  return r;
}

async function haneAny(ctx) {
  const { host, ok, shot, timeLeft, overTime } = ctx;
  await grabState(host, 'hane');
  await startGame(ctx);
  // 自分の番に、羽根が輪に入る時刻に sel の所を本物のマウスで押す。打てたら true
  const press = async (label, at) => {
    while (timeLeft() > 0) {
      const mine = await waitFor(host, () => window.__s?.phase === 'fly' && window.__s.to === window.__o.me && window.__o.canMove && document.querySelector('.hn-hit:not([disabled])'), null, 15000);
      if (!mine) continue;
      const v = await q(host, async (at) => {
        const { since } = await import(new URL('js/games/party.js', location.href).href);
        const { fKey } = await import(new URL('js/games/hane.js', location.href).href);
        const s = window.__s, t = since(fKey(s));
        if (t > s.d - 250) return null; // もう間に合わない
        const r = document.querySelector(at.sel).getBoundingClientRect();
        return { k: s.k, wait: s.d - t, x: r.left + r.width * at.fx, y: at.below ? r.bottom + at.below : r.top + r.height / 2 };
      }, at);
      if (!v) { await waitFor(host, () => window.__s.phase !== 'fly' || window.__s.to !== window.__o.me, null, 8000); continue; }
      await host.mouse.move(v.x, v.y);
      await new Promise((r) => setTimeout(r, Math.max(0, v.wait - 30)));
      await host.mouse.down();
      await host.mouse.up();
      await waitFor(host, (k) => window.__s.k !== k || window.__s.phase !== 'fly', v.k, 5000);
      const r = await q(host, (v) => ({ phase: window.__s.phase, last: window.__s.last, me: window.__o.me, el: document.elementFromPoint(v.x, v.y)?.outerHTML.slice(0, 60) }), v);
      return ok(`羽根つき: ${label}`, at.no ? r.last?.ok !== true || r.last.p !== r.me : r.last?.ok === true && r.last.p === r.me, r);
    }
    overTime(label);
  };
  await press('案内文の上を押しても打てる', { sel: '.hn .cc-log', fx: 0.5 });
  await press('ボタンの下の空いた所を押しても打てる', { sel: '.hn-hit', fx: 0.05, below: 60 });
  await press('絵を押しても打てる', { sel: '.hn-canvas', fx: 0.5 });
  await shot(host, 'hane');
  // ほかのボタンを押したときは打たない（合図だけ見る。音のボタンを押す）
  await press('ほかのボタンを押したときは打たない', { sel: '#btn-sound', fx: 0.5, no: true });
}

async function dartsCross(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  for (const p of [host, g]) await grabState(p, 'darts');
  // window.__drop が立っている間の投げを1つ捨てる（手が届かずに消えた形）
  await q(g, async () => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    const orig = GAMES.darts.render;
    GAMES.darts.render = function (root, s, o) { const mv = o.onMove; o.onMove = (m) => { if (window.__drop) { window.__drop = false; window.__dropped = m; return; } mv(m); }; return orig.call(this, root, s, o); };
  });
  await startGame(ctx);
  await phase(g, 'open');
  await phase(host, 'open');
  const c = '.dt-canvas';
  const hold = async (p, dx = 0) => { const b = await boxOf(p, c); await p.mouse.move(b.x + b.w / 2 + dx, b.y + b.h * 0.4); await p.mouse.down(); };
  const res = [];
  for (let r = 0; r < 3; r++) {
    await phase(g, 'open', 20000);
    await sleep(300);
    const seat = await q(g, () => window.__o.me);
    await Promise.all([hold(host), hold(g)]);
    await sleep(300);
    await Promise.all([host.mouse.up(), g.mouse.up()]); // 同時に離す
    await hold(g, 10); // ゲストはすぐ次の狙いで押し続ける
    const cv = await g.$(c);
    const seen = await q(g, async (seat) => { const a = []; for (let t = 0; t < 1500; t += 16) { const n = window.__s.darts[seat].length; if (a.at(-1) !== n) a.push(n); await new Promise((f) => setTimeout(f, 16)); } return a; }, seat);
    const kept = await cv.evaluate((e) => e.isConnected);
    await g.mouse.up();
    await sleep(700);
    const n = await q(g, (seat) => window.__s.darts[seat].length, seat);
    res.push({ seen, kept, n });
    if (r === 0) await shot(g, 'darts');
    // 残りを投げて次のラウンドへ
    for (const [p, k] of [[g, 1], [host, 2]]) for (let i = 0; i < k; i++) { await hold(p); await sleep(150); await p.mouse.up(); await sleep(400); }
  }
  ok('ダーツ: 投げた直後にすれ違っても、押している的が作り直されず2本目が刺さる', res.every((x) => x.kept && x.n === 2), res);
  ok('ダーツ: すれ違い（自分の矢が一度消える）が実際に起きた回がある', res.some((x) => x.seen.length > 1 && x.seen.some((v, i) => i && v < x.seen[i - 1])), res);
  // 手が消えても、0.5秒ごとの送り直しで入る
  await phase(g, 'open', 20000);
  await sleep(300);
  await q(g, () => { window.__drop = true; });
  await hold(g);
  await sleep(150);
  await g.mouse.up();
  const mine = () => q(g, () => ({ n: window.__s.darts[window.__o.me].length, dropped: !!window.__dropped }));
  const a = await mine();
  await sleep(1300);
  const b = await mine();
  ok('ダーツ: 消えた手を送り直す（1本だけ入る）', a.dropped && a.n === 0 && b.n === 1, { a, b });
  return res;
}
