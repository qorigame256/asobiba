// 横向きのスマホで、待って押す遊び（風船ふくらまし・あみだくじ陣取り・打ち上げ花火）と、お金ぴったり払い・10を作れ・マッチ棒パズル早解きの、見る物・押す物・答え合わせが一緒に画面の中に収まるかの確かめ（2027-01-02）。
//   fit   … 667x375・734x342・844x390 で、遊ぶ場面と答え合わせの全部。全部が画面の中か・絵が大きいか・押す物の高さ・字が切れたり重なったりしないか・人が送った所を描き直しで引き戻さないか
//   small … 同じことを、いちばん小さい横向き（568x320）と、背の低い広い窓（1024x520）で
//   crowd … 同じことを、いちばん多い人数・10文字の名前・字の大きさ「大きい」・夜の色・帯広告 50px で
//   press … あみだくじの線を、縮んだ絵の端とまん中で本当に押し、押した所の線が引かれるか。風船の「プシュッ」「やめる」、花火の形のボタンも、画面の中の実物を押す
//   same  … 縦向き（390x844・320x568）と PC（1280x800）で、直す前の版と、盤の中の全部の部品の四角と絵が同じか（比べる相手の選び方は yoko-figures.mjs の先頭と同じ。BEFORE_APP=<app のフォルダ> など）
//   real-<遊び> … 本当に始めて、送られるのが場面ごとに1回だけか・決着で「◯◯の勝ち！」が見えるか・待合室が頭から見えるか・「？遊び方」を読んでいる間は動かないか
//   使い方: node tools/run-checks.mjs tools/probes/waku0102-f.mjs [名前 …]
//     遊びを絞る: IDS="amida" ／ 大きさを絞る: SIZES="734x342" ／ 場面ごとの px を出す: PX=1 ／ 絵を残す: SHOTS=1（top なら、中身の頭まで送って撮る。前の版用） ／ ほかの版を測る: APP=<app のフォルダ>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';
import { ROOT, startServer } from '../play-common.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
const BASE = { game: 'nim', args: ['--guests', '0', '--cpus', '1', ...APP], max: 110 }; // 自分の番で止まる石取りの部屋に、ほかの遊びを描く
const REAL = (game, ...more) => ({ game, args: ['--guests', '0', '--cpus', game === 'amida' ? '2' : '3', '--size', '734x342', ...more, ...APP], max: 110 });
export const checks = { fit: BASE, small: BASE, crowd: BASE, press: BASE, same: BASE, 'real-hanabi': REAL('hanabi'), 'real-fusen': REAL('fusen'), 'real-amida': REAL('amida'), 'real-okane': REAL('okane'), 'real-make10': REAL('make10'), 'real-matchbo': REAL('matchbo') };
export default kit({ fit, small: (ctx) => fit(ctx, '568x320 1024x520'), crowd, press, same, 'real-hanabi': realHanabi, 'real-fusen': realFusen, 'real-amida': realAmida, 'real-okane': (ctx) => realSolve(ctx, 'okane', 'お金ぴったり払い'), 'real-make10': (ctx) => realSolve(ctx, 'make10', '10を作れ'), 'real-matchbo': (ctx) => realSolve(ctx, 'matchbo', 'マッチ棒パズル') });

const IDS = (process.env.IDS ?? 'fusen amida hanabi okane make10 matchbo').split(' ');
const sizesOf = (def) => (process.env.SIZES ?? def).split(' ').map((v) => v.split('x').map(Number));
const LONG = Array.from({ length: 10 }, (_, i) => `なまえのながいひと${'一二三四五六七八九十'[i]}`); // 10文字
const MANY = { fusen: 10, amida: 4, hanabi: 10, okane: 10, make10: 10, matchbo: 10 };
const SOLVE = [['解く', 'open'], ['押している途中', 'big'], ['だれかが解いた', 'late'], ['解いて待つ', 'done'], ['観戦', 'watch'], ['答え合わせ', 'shown'], ['だれも解けない', 'none']];
// 遊びごとの場面。[名前, 場面の作り方（paintIn の at）]
const SCENES = {
  fusen: [['押す前', 'open'], ['大きくふくらんだ', 'big'], ['割れた', 'popped'], ['やめて待つ', 'done'], ['観戦', 'watch'], ['答え合わせ', 'shown']],
  amida: [['自分の番', 'mine'], ['ほかの人の番', 'other'], ['隠し線を引く', 'hide'], ['隠し線を引いて待つ', 'hidden'], ['光がたどる', 'trace'], ['答え合わせ', 'shown']],
  hanabi: [['形を選ぶ', 'pick'], ['選んで待つ', 'done'], ['打ち上げ', 'fly'], ['高さが出る', 'shown']],
  okane: SOLVE, make10: SOLVE, matchbo: SOLVE,
};

// iPhone の字（ヒラギノ）は、かなも全角の幅。Windows の Yu Gothic UI はかなが約2割狭く、段の数が少なく出るので、幅の同じ字体で測る（yoko-choices.mjs と同じ）
const KANA = [['100 500', 'Regular'], ['600 900', 'Bold']].map(([w, f]) => `@font-face{font-family:"Hiragino Sans";src:local("Yu Gothic ${f}");font-weight:${w}}`).join('');
async function begin(ctx) {
  await q(ctx.host, (css) => { document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`); }, KANA);
  await grabState(ctx.host, 'nim'); await startGame(ctx);
  await waitFor(ctx.host, () => !!window.__s, null, 20000);
  await ctx.sleep(2500); // 始まりの「スタート！」が消えてから
  await lend(ctx.host);
}
const lend = (p) => q(p, async () => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  window.__ahead = 0; window.__fix = null;
  for (const c of [performance, Date]) { const now = c.now.bind(c); c.now = () => window.__fix ?? now() + window.__ahead; }
  const orig = GAMES.nim.render; // 石取りは、もう盤に描かない
  GAMES.nim.render = function (...a) { if (!window.__lent) return orig.apply(this, a); };
  window.__lent = true;
  window.__root = () => document.querySelector('#board > .kj-wrap') ?? document.getElementById('board');
  const flat = (e) => (getComputedStyle(e).display === 'contents' ? [...e.children].flatMap(flat) : [e]);
  window.__seen = (e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.height > 1 && b.width > 1 && c.visibility !== 'hidden' && c.opacity !== '0'; };
  window.__parts = () => [...window.__root().children].filter((e) => !e.matches('.cc-opps')).flatMap(flat).filter(window.__seen); // 名前の札は、上へ隠れていてよい
  document.head.insertAdjacentHTML('beforeend', '<style>*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;transition:none!important}</style>');
});
async function resize({ host, sleep }, [width, height], { big = false, ad = 0, skin = null } = {}) {
  await host.setViewportSize({ width, height });
  await q(host, ([b, a, k]) => { const d = document.documentElement; d.classList.toggle('big-text', b); d.style.setProperty('--ad-h', `${a}px`); if (k) d.dataset.skin = k; else delete d.dataset.skin; }, [big, ad, skin]);
  await sleep(150);
}

// 場面を作って描く（ページの中で動く）。手は席と種だけで決めるので、どの版でも同じ場面になる。stay: 前に描いた所のまま、ページを頭へ戻さない
async function paintIn({ id, at, n = 4, seed = 11, names = null, rules: over = {}, stay = false }) {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const G = GAMES[id], box = document.getElementById('board'), rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...over };
  const put = (s, m) => G.apply(s, m) ?? s, referee = (s) => put(s, { p: -1, ...(G.referee(s)?.move ?? {}) });
  let s = G.init(n, seed, { rules: id === 'hanabi' && at === 'shown' ? { ...rules, rounds: 3 } : rules }), me = 0, press = 0, fresh = false;
  if (id === 'fusen') {
    s = referee(s);
    const pop = s.pops[0], stop = (p) => { s = put(s, { p, t: 'stop', r: 0, k: p % 4 === 3 ? pop : Math.max(0, pop - 1 - (p % 3)) }); };
    if (at === 'big') press = pop - 1;
    if (at === 'popped') press = pop;
    if (at === 'done') stop(0);
    if (at === 'watch') me = -1;
    if (at === 'shown') { for (let p = 0; p < n; p++) stop(p); s = referee(s); }
  } else if (id === 'amida') {
    if (at === 'other') me = 1;
    const draw = () => { const m = G.cpu(s, G.turn(s)); s = put(s, { p: G.turn(s), ...m }); }, hide = (p) => { for (let i = 0; i < (s.hides ?? 1); i++) s = put(s, { p, ...G.cpu(s, p) }); };
    const rnd = Math.random; let r = seed * 7919; Math.random = () => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return r / 4294967296; }; // CPU の手も種で決める
    try {
      if (['hide', 'hidden', 'trace', 'shown'].includes(at)) while (s.phase === 'draw') draw();
      if (at === 'hidden') hide(0);
      for (let i = 0; i < 200 && at === 'end' && s.phase !== 'end'; i++) { if (s.phase === 'draw') draw(); else s = referee(s); }
      if (['trace', 'shown'].includes(at)) { for (let p = 0; p < n; p++) hide(p); s = referee(s); fresh = at === 'trace'; }
    } finally { Math.random = rnd; }
  } else if (id !== 'hanabi') { // 早解き3本
    const { wanted } = await import(new URL('js/games/okane.js', location.href).href);
    const solve = (p) => { const q = s.q, Q = s.qs[q], ms = 5000 + p * 777; s = put(s, { p, q, ms, ...(id === 'okane' ? { t: 'pay', c: wanted(s, q) } : id === 'make10' ? { t: 'try', text: Q.ex } : { t: 'done', mv: p % 2 && Q.altMv ? Q.altMv : Q.sol }) }); };
    s = referee(s);
    if (at === 'watch') me = -1;
    if (at === 'late') { solve(1); solve(2); }
    if (at === 'done') solve(0);
    if (at === 'shown' || at === 'end') { for (let p = 0; p < n; p++) solve(p); s = referee(s); }
    if (at === 'none') s = put(s, { p: -1, t: 'close' });
    if (at === 'big') press = 12;
  } else {
    if (at === 'done') s = put(s, { p: 0, t: 'pick', r: 0, k: 7 });
    if (['fly', 'shown', 'end'].includes(at)) { for (let p = 0; p < n; p++) s = put(s, { p, t: 'pick', r: 0, k: p % 8 }); s = referee(s); }
    if (['shown', 'end'].includes(at)) s = referee(s);
  }
  if (at === 'end') for (let i = 0; i < 200 && s.phase !== 'end'; i++) s = referee(s);
  if (!stay) scrollTo(0, 0);
  window.__sent = null;
  const o = { cpu: [], sub: [], away: [], watching: me < 0, ...window.__o, rules, hidden: [], canMove: me >= 0, me: Math.max(0, me), fresh, stream: () => 0, onMove: (m) => { window.__sent = m; }, names: names ?? Array.from({ length: n }, (_, i) => (i ? `友だち${i}` : 'ホスト')) };
  o.watching = me < 0; o.canMove = me >= 0; o.me = Math.max(0, me);
  document.getElementById('screen-play').dataset.game = id; // 盤の幅は遊びごとの決まり（style.css の [data-game]）
  const draw = () => G.render(box, s, { ...o, fresh: false }), frames = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))); });
  box.replaceChildren(); // 風船は、同じ局面なら作り直さない
  G.render(box, s, o);
  await frames();
  for (let i = 0; i < press; i++) { // ボタンを端から順に押す（お金は1種類ずつ・式は数字と記号・棒は1本だけ）
    const l = [...document.querySelectorAll({ fusen: '.fs-pump', okane: '.ok-tray button', make10: '.mk-row:not(:last-of-type) button:not(:disabled)', matchbo: '.mb-undo' }[id])], e = l[i % l.length];
    if (!e || (id === 'matchbo' && i)) break;
    if (id === 'make10') e.click(); else e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  }
  if (press) await frames();
  window.__redraw = draw; window.__state = s;
  return s.phase;
}
const paint = (p, a) => q(p, paintIn, a);

// いまの画面を測る
const look = (p, ad = 0) => q(p, (ad) => {
  const root = window.__root(), low = innerHeight - ad, seen = window.__seen, parts = window.__parts(), r = (e) => e.getBoundingClientRect();
  const cls = (e) => `${(e.getAttribute('class') ?? e.tagName).split(' ').filter((c) => !['kj-sub', 'btn', 'secondary', 'primary'].includes(c))[0] ?? 'kj-sub'}「${(e.textContent ?? '').replace(/\s+/g, '').slice(0, 10)}」`;
  const px = (b) => [Math.round(b.top), Math.round(b.bottom)], outside = (b) => b.top < -1 || b.bottom > low + 1 || b.left < -1 || b.right > innerWidth + 1;
  const words = [...root.querySelectorAll('*')].filter((e) => !e.closest('svg, .cc-opps') && seen(e) && [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim())).map((e) => {
    const g = document.createRange(), t = [...e.childNodes].filter((c) => c.nodeType === 3 && c.data.trim());
    g.setStartBefore(t[0]); g.setEndAfter(t.at(-1));
    return { e, l: [...g.getClientRects()].filter((b) => b.width > 1) };
  });
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
  const over = [], cut = [];
  words.forEach((w, i) => {
    for (const v of words.slice(i + 1)) if (!w.e.contains(v.e) && !v.e.contains(w.e) && w.l.some((a) => v.l.some((b) => hit(a, b)))) over.push(`${cls(w.e)}×${cls(v.e)}`);
    const b = r(w.e.matches('.ok-n') ? w.e : w.e.closest('button, .fs-one') ?? w.e); // お金の枚数の丸は、ボタンの外へ少し出る作り
    if (w.e.scrollWidth > w.e.clientWidth + 1 && getComputedStyle(w.e).overflow !== 'visible') cut.push(cls(w.e));
    else if (w.l.some((a) => a.left < b.left - 1 || a.right > b.right + 1 || a.top < b.top - 2 || a.bottom > b.bottom + 2)) cut.push(cls(w.e));
  });
  const pic = root.querySelector('.land-fig'), fig = pic && r(pic), btn = [...root.querySelectorAll('button')].filter(seen).map((e) => r(e).height), line = [...root.querySelectorAll('.am-hit')].map((e) => r(e).height);
  const onPic = words.filter((w) => pic && !pic.contains(w.e) && w.l.some((a) => Math.min(a.right, fig.right) - Math.max(a.left, fig.left) > 0.5 && Math.min(a.bottom, fig.bottom) - Math.max(a.top, fig.top) > 4)).map((w) => cls(w.e));
  const all = parts.map(r);
  return {
    絵: fig && px(fig), 絵の幅: fig ? Math.round(fig.width) : 0, 全体: [Math.round(Math.min(...all.map((b) => b.top))), Math.round(Math.max(...all.map((b) => b.bottom)))], 見える高さ: low,
    ボタンの高さ: btn.length ? Math.round(Math.min(...btn) * 10) / 10 : null, 線を引く所の高さ: line.length ? Math.round(Math.min(...line) * 10) / 10 : null, 送り: Math.round(scrollY), 札の列の幅: Math.round((r(root.querySelector(':scope > .cc-opps')).width / r(root).width) * 100),
    外: [...parts.filter((e) => outside(r(e))).map((e) => `${cls(e)}${px(r(e)).join('-')}`), ...words.filter((w) => w.l.some(outside)).map((w) => `字 ${cls(w.e)}${px(w.l.find(outside)).join('-')}`)].slice(0, 6), 重なり: over.slice(0, 5), 絵にかかる字: onPic.slice(0, 5), 切れ: cut.slice(0, 5), 横のはみ出し: document.documentElement.scrollWidth - innerWidth,
  };
}, ad);
const wrong = (v) => v.外.length > 0 || v.重なり.length > 0 || v.絵にかかる字.length > 0 || v.切れ.length > 0 || v.横のはみ出し > 0 || v.札の列の幅 < 95 || (v.ボタンの高さ !== null && v.ボタンの高さ < 38);
const say = (what, v) => { if (process.env.PX) console.log(`      ${what} ${JSON.stringify(v)}`); };

async function fit(ctx, sizes = '667x375 734x342 844x390') {
  const { host, ok, shot } = ctx; await begin(ctx);
  for (const size of sizesOf(sizes)) {
    await resize(ctx, size);
    for (const id of IDS) {
      const bad = [], name = `${id}（${size.join('x')}）`;
      for (const [k, [label, at]] of SCENES[id].entries()) {
        await paint(host, { id, at, seed: 20 + k });
        const v = await look(host); say(`${name} ${label}`, v);
        const big = !v.絵 || v.絵の幅 > size[0] * 0.49 || v.絵の幅 > 415 || v.絵[1] - v.絵[0] > (size[1] - 12) * 0.97; // 絵は、画面の半分の幅か、画面の高さか、上限の 420px まで大きく
        if (wrong(v) || !big) bad.push({ 場面: label, 絵が大きい: big, ...v });
        if (process.env.SHOTS === 'top') await q(host, () => scrollBy(0, window.__parts()[0].getBoundingClientRect().top - 4)); // 送らない前の版を、いちばんよく見える所まで送って撮る
        if (process.env.SHOTS) await shot(host, `${id}-${size[0]}-${at}`, { full: false });
      }
      ok(`どの場面も全部が画面の中で、字が切れず重ならない: ${name}`, !bad.length, bad);
      // 送るのは場面ごとに1回だけ: 人が送った所は、描き直しで引き戻さない
      await paint(host, { id, at: SCENES[id][0][1], seed: 900 + size[1] });
      const back = await q(host, async () => { const a = scrollY; scrollBy(0, -60); const b = scrollY; document.getElementById('board').replaceChildren(); window.__redraw(); await new Promise((r) => { setTimeout(r, 400); }); return [a, b, scrollY].map(Math.round); });
      ok(`人が送った所を、描き直しで引き戻さない: ${name}`, back[0] > 50 && back[1] < back[0] && back[1] === back[2], back);
    }
  }
}

async function crowd(ctx) {
  const { host, ok, shot } = ctx; await begin(ctx);
  const HARD = { fusen: { bonus: true, range: 'high' }, amida: { hide: 2, minus: true }, hanabi: { rounds: 3 }, okane: { level: 'hard', wallet: true, shop: true }, make10: { goal: 'mix' }, matchbo: { take: true, bonus: true } };
  const cases = [['10文字の名前・夜の色', { skin: 'yoru' }, {}], ['10文字の名前・大きい字・設定を全部', { big: true }, HARD], ['10文字の名前・帯広告 50px・設定を全部', { ad: 50 }, HARD]];
  for (const size of sizesOf('667x375 734x342 844x390')) for (const [c, [label, opt, hard]] of cases.entries()) {
    await resize(ctx, size, opt);
    for (const id of IDS) {
      const bad = [], name = `${MANY[id]}人・${label}: ${id}（${size.join('x')}）`;
      for (const [k, [what, at]] of SCENES[id].entries()) {
        await paint(host, { id, at, n: MANY[id], names: LONG, rules: hard[id], seed: 300 + c * 10 + k });
        const v = await look(host, opt.ad ?? 0); say(`${name} ${what}`, v);
        if (wrong(v)) bad.push({ 場面: what, ...v });
        if (process.env.SHOTS) await shot(host, `${id}-${size[0]}-c${c}-${at}`, { full: false });
      }
      ok(name, !bad.length, bad);
    }
  }
}

async function press(ctx) {
  const { host, ok } = ctx; await begin(ctx);
  const mid = (sel, i = 0) => q(host, ([sel, i]) => { const b = [...document.querySelectorAll(sel)].at(i).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, b.left, b.top, b.width, b.height]; }, [sel, i]);
  for (const size of sizesOf('667x375 734x342')) {
    await resize(ctx, size); const label = size.join('x');
    if (IDS.includes('amida')) { // 引ける所の四すみ・まん中。線の上のまん中と、その四角の上下の端から 2px 内側
      const miss = [];
      for (const [u, v] of [[0.05, 0.05], [0.95, 0.05], [0.5, 0.5], [0.05, 0.95], [0.95, 0.95]]) for (const edge of [0, -1, 1]) {
        await paint(host, { id: 'amida', at: 'mine', seed: 4000 + size[1] + Math.round(u * 1000 + v * 100) + edge });
        const want = await q(host, ([u, v]) => {
          const f = document.querySelector('.am-svg').getBoundingClientRect(), x = f.left + f.width * u, y = f.top + f.height * v;
          const d = (e) => { const b = e.getBoundingClientRect(); return Math.hypot(b.left + b.width / 2 - x, b.top + b.height / 2 - y); }, e = [...document.querySelectorAll('.am-hit')].sort((a, b) => d(a) - d(b))[0], b = e.getBoundingClientRect();
          return { c: Math.round((Number(e.getAttribute('x')) - 56) / 100), r: Math.round((Number(e.getAttribute('y')) - 71) / 36), b: [b.left, b.top, b.width, b.height] };
        }, [u, v]);
        const [x, y, w, h] = want.b;
        await host.mouse.click(x + w / 2, edge ? y + h / 2 + edge * (h / 2 - 2) : y + h / 2);
        const got = await q(host, () => window.__sent);
        if (got?.r !== want.r || got?.c !== want.c) miss.push({ want, got });
      }
      ok(`あみだくじ: 押した所に線を引く（${label}。15回のうちちがった数 ${miss.length}）`, !miss.length, miss);
    }
    if (IDS.includes('fusen')) {
      await paint(host, { id: 'fusen', at: 'open', seed: 4200 + size[1] });
      const [x, y] = await mid('.fs-pump'), y0 = await q(host, () => scrollY);
      await host.mouse.click(x, y); await host.mouse.click(x, y);
      const n = await q(host, () => document.querySelector('.fs-count').textContent.trim());
      const [x2, y2] = await mid('.fs-stop');
      await host.mouse.click(x2, y2);
      const got = await q(host, () => [window.__sent, scrollY]);
      ok(`風船: 画面の中のボタンを押して2回ふくらませ、やめる（${label}）`, /^2/.test(n) && got[0]?.k === 2 && got[1] === y0, [n, got, y0]);
    }
    if (IDS.includes('hanabi')) {
      const miss = [];
      for (let k = 0; k < 8; k++) { await paint(host, { id: 'hanabi', at: 'pick', seed: 4300 + size[1] + k }); const [x, y] = await mid('.hb-pick', k); await host.mouse.click(x, y); const got = await q(host, () => window.__sent?.k); if (got !== k) miss.push([k, got]); }
      ok(`花火: 8つの形のどれも、画面の中で押せる（${label}）`, !miss.length, miss);
    }
    const tap = async (sel, i) => { const [x, y] = await mid(sel, i); await host.mouse.click(x, y); };
    if (IDS.includes('okane')) { // 正しい枚数を1枚ずつ押して「払う」。出したお金を押すと1枚戻る
      await paint(host, { id: 'okane', at: 'open', seed: 4400 + size[1], rules: { level: 'hard' } });
      const want = await q(host, async () => (await import(new URL('js/games/okane.js', location.href).href)).wanted(window.__state, 0));
      for (const [i, k] of want.entries()) for (let n = 0; n < k; n++) await tap('.ok-tray button', i);
      const first = want.findIndex((k) => k), count = () => q(host, (i) => document.querySelectorAll('.ok-paid .ok-stack')[i].textContent.split('×')[1] ?? '0', first);
      await tap('.ok-paid .ok-stack', first); const less = Number(await count()); await tap('.ok-tray button', first);
      await tap('.ok-pay', 0);
      const got = await q(host, () => window.__sent?.c);
      ok(`お金: 出す・1枚戻す・払うを、画面の中で押せる（${label}）`, less === want[first] - 1 && String(got) === String(want), { want, less, got });
    }
    if (IDS.includes('make10')) {
      await paint(host, { id: 'make10', at: 'open', seed: 4500 + size[1] });
      const ex = await q(host, () => window.__state.qs[0].ex), used = [];
      for (const c of ex) {
        if (/\d/.test(c)) { const i = await q(host, ([c, used]) => window.__state.qs[0].nums.findIndex((n, j) => String(n) === c && !used.includes(j)), [c, used]); used.push(i); await tap('.mk-n', i); } else await tap('.mk-op', '+-*/()'.indexOf(c));
      }
      await tap('.mk-row:last-of-type button', 2);
      const got = await q(host, () => window.__sent?.text);
      ok(`10を作れ: 式を組んで「答える」を、画面の中で押せる（${label}）`, got === ex, [ex, got]);
    }
    if (IDS.includes('matchbo')) { // 動かす棒と置く場所のまん中を押す
      const miss = [];
      for (let k = 0; k < 4; k++) {
        await paint(host, { id: 'matchbo', at: 'open', seed: 4600 + size[1] + k });
        const sol = await q(host, () => window.__state.qs[0].sol);
        await tap('.mb-hit', sol[0]); await tap('.mb-hit', sol[1]);
        const got = await q(host, () => window.__sent?.mv);
        if (String(got) !== String(sol)) miss.push([sol, got]);
      }
      ok(`マッチ棒: 押した棒が、押した所へ動く（${label}。4問）`, !miss.length, miss);
    }
  }
}

// 直す前の版の app/ を一時フォルダに取り出す（yoko-figures.mjs と同じ）
function beforeApp() {
  if (process.env.BEFORE_APP) return [process.env.BEFORE_APP, () => {}];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waku0102f-before-'));
  execFileSync('git', ['-C', process.env.BEFORE_GIT ?? ROOT, 'archive', '--format=tar', '-o', path.join(dir, 'app.tar'), process.env.BEFORE ?? 'HEAD', 'app/index.html', 'app/js', 'app/css', 'app/img', 'app/fonts']);
  execFileSync('tar', ['-xf', 'app.tar'], { cwd: dir });
  return [path.join(dir, 'app'), () => fs.rmSync(dir, { recursive: true, force: true })];
}
// 2枚の絵の、色のちがう点の数・いちばん大きい差・その場所（左・上・右・下）
const inkDiff = (p, l) => q(p, async (l) => {
  const [x, y] = await Promise.all(l.map(async (v) => { const m = new Image(); m.src = `data:image/png;base64,${v}`; await m.decode(); const c = document.createElement('canvas'); c.width = m.width; c.height = m.height; const g = c.getContext('2d'); g.drawImage(m, 0, 0); return g.getImageData(0, 0, m.width, m.height); }));
  if (x.width !== y.width || x.height !== y.height) return { 大きさ: [x.width, x.height, y.width, y.height] };
  let n = 0, most = 0; const at = [1e9, 1e9, 0, 0];
  for (let i = 0; i < x.data.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map((k) => Math.abs(x.data[i + k] - y.data[i + k])));
    if (d) { const u = (i / 4) % x.width, v = Math.floor(i / 4 / x.width); n++; most = Math.max(most, d); at[0] = Math.min(at[0], u); at[1] = Math.min(at[1], v); at[2] = Math.max(at[2], u); at[3] = Math.max(at[3], v); }
  }
  return { ちがう点: n, 差: most, 場所: at };
}, l.map((v) => v.toString('base64')));
async function same(ctx) {
  const { host, ok, base, sleep } = ctx;
  const [dir, clean] = beforeApp(), old = await startServer(dir), pages = [];
  try {
    for (const url of [base, old.base]) {
      const c = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP' }), p = await c.newPage();
      await p.goto(url); await p.waitForSelector('#board', { state: 'attached' }); await sleep(800);
      await q(p, () => { document.getElementById('screen-home').hidden = true; document.getElementById('screen-play').hidden = false; document.getElementById('toast')?.remove(); });
      await lend(p); pages.push(p);
      await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important}' });
    }
    // 横向きのときだけ働く印（land-fig・land-pick）と、まとめるだけの入れ物（.ok-side。場所を持たない）は、比べない
    const parts = (p) => q(p, () => [`送り ${Math.round(scrollY)}`, ...[...document.querySelectorAll('main, #board, #board *')].filter((e) => !e.matches('.ok-side')).map((e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return [`${e.tagName}.${[...e.classList].filter((x) => !['land-fig', 'land-pick'].includes(x)).join('.')}`, b.x + scrollX, b.y + scrollY, b.width, b.height, c.fontSize, c.color, c.display].join(' '); })]);
    const pixels = (p) => p.locator('#board').screenshot();
    let seen = 0;
    const differ = async () => {
      const [[now, pic], [was, wasPic]] = await Promise.all(pages.map(async (p) => [await parts(p), await pixels(p)])), d = now.findIndex((v, j) => v !== was[j]);
      seen = now.length;
      if (d >= 0 || now.length !== was.length) return { 部品の数: [now.length, was.length], いま: now[d], 前: was[d] };
      const ink = pic.equals(wasPic) ? { 差: 0 } : await inkDiff(host, [pic, wasPic]); // 同じ版どうしでも、影のふちの色が 255 分の1だけ違うことがある（yoko-figures.mjs）
      return ink.差 <= 1 ? null : { 四角は同じだが絵がちがう: ink };
    };
    for (const [w, h] of sizesOf('390x844 320x568 1280x800')) {
      for (const p of pages) { await p.setViewportSize({ width: w, height: h }); await q(p, () => { window.__fix = 1e6; }); }
      for (const [i, id] of IDS.entries()) {
        const bad = []; let count = 0;
        for (const [k, [label, at]] of [...SCENES[id].filter(([, at]) => at !== 'trace'), ['決着', 'end']].entries()) for (const many of [false, true]) {
          await Promise.all(pages.map((p) => paint(p, { id, at, seed: 7000 + i * 31 + k, ...(many && { n: MANY[id], names: LONG }) })));
          let d = await differ();
          if (d) { await sleep(400); d = await differ(); }
          if (d) bad.push({ 場面: `${label} ${many ? MANY[id] : 4}人`, 違い: d });
          count += seen;
        }
        ok(`直す前と、全部の部品の四角と絵が同じ: ${id}（${w}x${h}。部品 ${count}個）`, !bad.length && count > 100, bad.slice(0, 3));
      }
    }
  } finally { old.stop(); clean(); }
}

/* ---------- 本当に始める ---------- */
const Y = (p) => q(p, () => Math.round(scrollY));
// 場面が phase になって、送り終わるまで待つ
const until = async ({ host, sleep }, phase, ms = 30000) => { const v = await waitFor(host, (x) => x.split('|').includes(window.__s?.phase), phase, ms); await sleep(450); return v; };
const inView = (p) => q(p, () => {
  const seen = (e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.height > 1 && b.width > 1 && c.visibility !== 'hidden'; }, flat = (e) => (getComputedStyle(e).display === 'contents' ? [...e.children].flatMap(flat) : [e]);
  const root = document.querySelector('#board > .kj-wrap') ?? document.getElementById('board'), l = [...root.children].filter((e) => !e.matches('.cc-opps')).flatMap(flat).filter(seen).map((e) => e.getBoundingClientRect());
  return { 全体: [Math.min(...l.map((b) => b.top)), Math.max(...l.map((b) => b.bottom))].map(Math.round), 見える高さ: innerHeight, 送り: Math.round(scrollY), 入った: l.length > 0 && l.every((b) => b.top >= -1 && b.bottom <= innerHeight + 1) };
});
const heading = (p) => q(p, () => { const e = document.querySelector('#status .status-main'), b = e.getBoundingClientRect(); return { 字: e.innerText.replace(/\s+/g, ''), 上下: [b.top, b.bottom].map(Math.round), 送り: Math.round(scrollY), 見える: b.top >= 0 && b.bottom <= innerHeight }; });
const openHowto = (p) => q(p, () => { scrollTo(0, 0); document.getElementById('howto').hidden || document.querySelector('#btn-howto')?.click(); [...document.querySelectorAll('button')].find((b) => b.textContent.includes('遊び方') && b.offsetParent)?.click(); return !document.getElementById('howto').hidden; });
const closeHowto = (p) => q(p, () => { [...document.querySelectorAll('button')].find((b) => b.textContent.includes('遊び方') && b.offsetParent)?.click(); return document.getElementById('howto').hidden; });
async function toLobby(ctx, name) {
  const { host, ok } = ctx;
  await q(host, () => { scrollTo(0, 200); });
  await ctx.menu(host, 'みんなで待合室へ');
  await host.click('.invite-pop button:has-text("待合室へ")').catch(() => {});
  const lobby = await waitFor(host, () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('始める')), null, 8000);
  ok(`${name}: 待合室は、頭から見える`, lobby && (await Y(host)) === 0, { lobby, y: await Y(host) });
}

async function realHanabi(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'hanabi'); await armStamp(host); await startGame(ctx); await until(ctx, 'pick'); await sleep(600);
  const a = await inView(host); ok('打ち上げ花火: 形を選ぶ場面が、手で送らなくても画面に入る', a.入った && a.送り > 50, a);
  if (process.env.SHOTS) await shot(host, 'real-hanabi-pick', { full: false });
  await q(host, () => scrollBy(0, -50)); const y = await Y(host), step = await q(host, () => window.__s.step);
  await waitFor(host, (x) => window.__s.step > x, step, 6000); await sleep(500);
  ok('打ち上げ花火: 自分で送った所を、ほかの人が選んだ描き直しで引き戻さない', (await Y(host)) === y, [y, await Y(host)]);
  await q(host, () => document.querySelectorAll('.hb-pick')[2].scrollIntoView({ block: 'nearest' })); await host.click('.hb-pick >> nth=2');
  await until(ctx, 'fly'); const f = await inView(host); ok('打ち上げ花火: 打ち上げの場面も画面に入る', f.入った, f);
  await waitStamp([host], 20000); await sleep(600);
  const h = await heading(host); ok('打ち上げ花火: 決着したら、勝った人の見出しが見える', h.見える && /いちばん高く上がった/.test(h.字), h);
  if (process.env.SHOTS) await shot(host, 'real-hanabi-end', { full: false });
  await toLobby(ctx, '打ち上げ花火');
}
async function realFusen(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await q(host, async () => { const { GAMES } = await import(new URL('js/games/index.js', location.href).href), g = GAMES.fusen, init = g.init; g.init = function (...a) { const s = init.apply(this, a); s.r = s.total - 3; return s; }; }); // 終わりの2回だけ遊ぶ
  await grabState(host, 'fusen'); await armStamp(host); await startGame(ctx); await until(ctx, 'open'); await sleep(400);
  const a = await inView(host); ok('風船ふくらまし: ふくらませる場面が、手で送らなくても画面に入る', a.入った && a.送り > 50, a);
  await q(host, () => scrollBy(0, -50)); const y = await Y(host);
  await host.click('.fs-pump'); await host.click('.fs-pump'); await host.click('.fs-stop'); await sleep(700);
  ok('風船ふくらまし: 自分で送った所を、押したあとの描き直しで引き戻さない', (await Y(host)) === y, [y, await Y(host)]);
  await until(ctx, 'shown'); const s = await inView(host); ok('風船ふくらまし: 答え合わせも画面に入る', s.入った, s);
  const open = await openHowto(host); const r0 = await Y(host);
  await until(ctx, 'open'); ok('風船ふくらまし: 「？遊び方」を読んでいる間に次の回になっても、動かない', open && (await Y(host)) === r0, [open, r0, await Y(host)]);
  const shut = await closeHowto(host); await sleep(300); const b = await inView(host); ok('風船ふくらまし: 閉じたら、その場で送る', shut && b.入った, [shut, b]);
  await host.click('.fs-stop'); await waitStamp([host], 40000); await sleep(600);
  const h = await heading(host); ok('風船ふくらまし: 決着したら、勝った人の見出しが見える', h.見える && /勝ち|1位/.test(h.字), h);
  if (process.env.SHOTS) await shot(host, 'real-fusen-end', { full: false });
  await toLobby(ctx, '風船ふくらまし');
}
async function realAmida(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await q(host, async () => { const { GAMES } = await import(new URL('js/games/index.js', location.href).href), g = GAMES.amida, init = g.init; g.init = function (...a) { const s = init.apply(this, a); s.round = 2; return s; }; }); // 3回目だけ遊ぶ
  await grabState(host, 'amida'); await armStamp(host); await startGame(ctx); await until(ctx, 'draw'); await sleep(900);
  const a = await inView(host); ok('あみだくじ: 線を引く場面が、手で送らなくても画面に入る', a.入った && a.送り > 50, a);
  await q(host, () => scrollBy(0, -50)); const y = await Y(host), moved = [];
  for (let i = 0; i < 60 && (await q(host, () => window.__s.phase)) === 'draw'; i++) { await q(host, () => { const o = window.__o, e = document.querySelector('.am-hit'); if (o.canMove && e) { const m = window.__G.cpu(window.__s, o.me); o.onMove(m); } }); moved.push(await Y(host)); await sleep(300); }
  ok('あみだくじ: 自分で送った所を、ほかの人が線を引いた描き直しで引き戻さない', moved.every((v) => v === y), [y, moved]);
  await until(ctx, 'hide'); await q(host, () => { const o = window.__o; o.onMove(window.__G.cpu(window.__s, o.me)); });
  await until(ctx, 'shown'); const s = await inView(host); ok('あみだくじ: 光がたどる場面も画面に入る', s.入った, s);
  if (process.env.SHOTS) { await sleep(3000); await shot(host, 'real-amida-shown', { full: false }); }
  await waitStamp([host], 20000); await sleep(600);
  const h = await heading(host); ok('あみだくじ: 決着したら、勝った人の見出しが見える', h.見える && /勝ち|1位/.test(h.字), h);
  await toLobby(ctx, 'あみだくじ');
}
// 早解き3本: 終わりの2問だけ。1問目で人が送った所を見て、2問目で遊び方を開けて読む
async function realSolve(ctx, id, name) {
  const { host, ok, sleep } = ctx;
  await q(host, async (id) => { const { GAMES } = await import(new URL('js/games/index.js', location.href).href), g = GAMES[id], init = g.init; g.init = function (...a) { const s = init.apply(this, a); s.q = s.qs.length - 3; return s; }; }, id);
  await grabState(host, id); await armStamp(host); await startGame(ctx); await until(ctx, 'open'); await sleep(400);
  const a = await inView(host); ok(`${name}: 解く場面が、手で送らなくても画面に入る`, a.入った && a.送り > 50, a);
  await q(host, () => scrollBy(0, -50)); const y = await Y(host);
  const solve = () => q(host, async () => { const { wanted } = await import(new URL('js/games/okane.js', location.href).href), s = window.__s, Q = s.qs[s.q], id = window.__G.id; window.__o.onMove({ q: s.q, ms: 3000, ...(id === 'okane' ? { t: 'pay', c: wanted(s, s.q) } : id === 'make10' ? { t: 'try', text: Q.ex } : { t: 'done', mv: Q.sol }) }); });
  await solve(); await sleep(700);
  ok(`${name}: 自分で送った所を、解いたあとの描き直しで引き戻さない`, (await Y(host)) === y, [y, await Y(host)]);
  await until(ctx, 'shown', 60000); const s = await inView(host); ok(`${name}: 答え合わせも画面に入る`, s.入った, s);
  const open = await openHowto(host), r0 = await Y(host);
  await until(ctx, 'open'); ok(`${name}: 「？遊び方」を読んでいる間に次の問題になっても、動かない`, open && (await Y(host)) === r0, [open, r0, await Y(host)]);
  const shut = await closeHowto(host); await sleep(300); const b = await inView(host); ok(`${name}: 閉じたら、その場で送る`, shut && b.入った, [shut, b]);
  await solve(); await waitStamp([host], 60000); await sleep(600);
  const h = await heading(host); ok(`${name}: 決着したら、勝った人の見出しが見える`, h.見える && /勝ち|1位/.test(h.字), h);
  await toLobby(ctx, name);
}
