// 2026-12-29 の小さな直しのうち、見た目の分の確かめ（本物のブラウザ。tools/probe-kit.mjs の形）。まとめて流すのは: node tools/run-checks.mjs tools/probes/fix1229-two.mjs
//   直す前の版で見るときは APP=<app の写しのフォルダ> を付ける。動きの分は fix1229-logic.mjs。
//   scene-dark … 暗い色の組3つで、名場面の名前の字と地の明るさの差が 4.5 以上（黒い席のある盤は、白いふちで読ませるので見ない）
//   narrow     … 字の大きさ「大きい」・幅320 で、点と線の決着のあと、ページが横に動かない
//   chip-face  … 「まだ届いていません」の札が状態の欄の字に重ならない・CPU の顔と名前が折り返しで分かれない・並べる入れ物の中の形は前のまま
//   team-swap  … チーム分けの「⇄ 入れ替えをやめる」に地の色がある
//   land-<id>  … 横向き 667x375 で、問題が始まったら盤が画面に入る
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
const APP = process.env.APP ? ['--app', process.env.APP] : [];
const G0 = ['--guests', '0'];
const LAND = { tsunagi: ['.tg-board', '--rule', 'size=5'], hitofude: ['.ft-board'], iraira: ['.irb-fig'], fukuwarai: ['.fw-board'] };
export const checks = {
  'scene-dark': { game: 'mancala', args: [...G0, ...APP], max: 120 },
  narrow: { game: 'dots', args: [...G0, '--size', '320x640', '--rule', 'size=3', ...APP], max: 120 },
  'chip-face': { game: 'reversi', args: [...G0, ...APP], max: 120 },
  'team-swap': { game: 'tamaire', args: [...G0, '--cpus', '3', ...APP], max: 120 },
  ...Object.fromEntries(Object.entries(LAND).map(([id, [, ...a]]) => [`land-${id}`, { game: id, args: [...G0, '--size', '667x375', ...a, ...APP], max: 120 }])),
};
export default kit({ 'scene-dark': sceneDark, narrow, 'chip-face': chipFace, 'team-swap': teamSwap, ...Object.fromEntries(Object.entries(LAND).map(([id, [sel]]) => [`land-${id}`, (ctx) => land(ctx, id, sel)])) });

async function begin(ctx) {
  await grabState(ctx.host, ctx.game);
  await startGame(ctx);
  ctx.ok('前提: 始まる', await waitFor(ctx.host, () => !!window.__s && !!window.__o, null, 15000));
}

async function sceneDark(ctx) {
  const { host, ok, shot } = ctx;
  await begin(ctx);
  const out = {};
  for (const skin of ['yoru', 'sumi', 'hoshi']) {
    out[skin] = await q(host, (skin) => {
      document.documentElement.dataset.skin = skin;
      document.querySelector('.scenes')?.remove();
      document.getElementById('status').insertAdjacentHTML('beforeend', `<div class="scenes still">${[0, 1, 2, 3].map((p) => `<div class="scene"><span class="sc-who"><b class="pl p${p}">${p + 1}番手</b> あおい</span><span class="sc-txt">いちばん長く考えた手 12秒</span></div>`).join('')}</div>`);
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = (x) => { c.clearRect(0, 0, 1, 1); c.fillStyle = x; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const lum = (x) => { const [r, g, b] = rgb(x).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const diff = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, r) => r - p); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
      return [...document.querySelectorAll('.scene')].map((e) => diff(getComputedStyle(e.querySelector('.pl')).color, getComputedStyle(e).backgroundColor));
    }, skin);
    await shot(host, `scene-${skin}`);
  }
  ok('1 暗い色の組3つで、4つの席の名前が読める（差 4.5 以上）', Object.values(out).flat().length === 12 && Object.values(out).flat().every((v) => v >= 4.5), out);
  console.log('値 ' + JSON.stringify(out));
  return out;
}

async function narrow(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await begin(ctx);
  await q(host, () => document.documentElement.classList.add('big-text'));
  // 盤を最後まで打つ（自分の番は CPU と同じ手）
  const t0 = Date.now();
  while (Date.now() - t0 < 60000 && !(await q(host, () => !!window.__G.result(window.__s)))) {
    await q(host, () => { const s = window.__s, o = window.__o; if (o.canMove) { const m = window.__G.cpu(s, o.me, Object.fromEntries(window.__G.settings.map((x) => [x.key, x.def]))); if (m !== null && m !== undefined) o.onMove(m); } });
    await sleep(250);
  }
  ok('前提: 決着して「次のルール」の選ぶ欄が出る', await waitFor(host, () => !!document.querySelector('.again-rules select'), null, 15000));
  await sleep(2500);
  const v = await q(host, () => ({ page: document.documentElement.scrollWidth, win: innerWidth, sel: [...document.querySelectorAll('.again-rules select')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }) }));
  await host.evaluate(() => document.querySelector('.again-rules').scrollIntoView({ block: 'center' }));
  await shot(host, 'narrow');
  ok('1 ページが横に動かず、選ぶ欄が画面に収まる', v.page <= v.win && v.sel.every(([a, b]) => a >= 0 && b <= v.win), v);
  console.log('値 ' + JSON.stringify(v));
  return v;
}

async function chipFace(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await begin(ctx);
  await sleep(3000);
  const v = await q(host, () => {
    const st = document.getElementById('status');
    const chip = Object.assign(document.createElement('div'), { className: 'send-chip lost', textContent: 'まだ届いていません。つなぎ直しています…' });
    st.append(chip);
    const c = chip.getBoundingClientRect(), w = document.createTreeWalker(st, NodeFilter.SHOW_TEXT);
    let over = 0;
    while (w.nextNode()) { if (chip.contains(w.currentNode) || !w.currentNode.data.trim()) continue; const r = document.createRange(); r.selectNodeContents(w.currentNode); for (const b of r.getClientRects()) if (b.left < c.right && b.right > c.left) over = Math.max(over, Math.round(Math.min(b.bottom, c.bottom) - Math.max(b.top, c.top))); }
    return { over, chip: [Math.round(c.top), Math.round(c.bottom)], board: Math.round(document.getElementById('board').getBoundingClientRect().top) };
  });
  await shot(host, 'chip');
  ok('1 「まだ届いていません」の札が、状態の欄の字に重ならない', v.over <= 0, v);
  const f = await q(host, async () => {
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:0;top:0;font-size:16px;line-height:24px';
    document.body.append(box);
    let split = 0, seen = 0;
    for (let w = 60; w <= 220; w += 4) {
      const p = document.createElement('p'); p.style.cssText = `width:${w}px;margin:0`; p.textContent = '正しい順は 🤖ピコ、あなた、🤖モモ、🤖ガガ の順でした'; box.append(p);
    }
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px'; row.textContent = '🤖ピコの手札'; box.append(row);
    await new Promise((r) => setTimeout(r, 100));
    for (const r of box.querySelectorAll('p .robo')) {
      seen += 1;
      const t = r.nextSibling, g = document.createRange(); g.setStart(t, 0); g.setEnd(t, 1);
      const a = r.getBoundingClientRect(), b = g.getBoundingClientRect();
      if (b.top > a.bottom - 4 || b.left < a.left) split += 1;
    }
    const flex = { items: row.children.length, wrap: row.querySelectorAll('cpu-n').length, face: row.querySelectorAll('.robo').length };
    box.remove();
    return { seen, split, flex };
  });
  ok('2 CPU の顔と名前が、どの幅でも行の折り返しで分かれない', f.seen >= 40 && f.split === 0, f);
  ok('3 並べる入れ物（flex）の中では、前と同じ形（名前と続きの字の間が空かない）', f.flex.face === 1 && f.flex.wrap === 0 && f.flex.items === 1, f.flex);
  console.log('値 ' + JSON.stringify({ v, f }));
  return { v, f };
}

async function teamSwap(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await host.click('button:has-text("⇄ 入れ替える")');
  await sleep(300);
  const v = await q(host, () => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === '⇄ 入れ替えをやめる'); const c = b && getComputedStyle(b); return b ? { cls: b.className, bg: c.backgroundColor, border: c.borderTopWidth } : null; });
  await host.evaluate(() => document.querySelector('.team-acts')?.scrollIntoView({ block: 'center' }));
  await shot(host, 'team-swap');
  ok('1 「⇄ 入れ替えをやめる」に地の色がある', !!v && !/, 0\)$|transparent/.test(v.bg) && /primary/.test(v.cls), v);
  return v;
}

async function land(ctx, id, sel) {
  const { host, ok, shot, sleep } = ctx;
  await begin(ctx);
  ok('前提: 問題が始まる', await waitFor(host, (sel) => !!document.querySelector('#board ' + sel) && !!window.__o?.canMove, sel, 20000));
  await sleep(900);
  const v = await q(host, (sel) => { const r = document.querySelector('#board ' + sel).getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), win: innerHeight, y: Math.round(scrollY) }; }, sel);
  const seen = Math.min(v.bottom, v.win) - Math.max(v.top, 0);
  await shot(host, `land-${id}`);
  ok('1 盤の9割以上が画面に入る', seen >= (v.bottom - v.top) * 0.9, v);
  console.log('値 ' + JSON.stringify(v));
  return v;
}
