// 横向きのスマホで、見て押す遊び4本（記憶リレー・たたいてかぶってじゃんけん・だるまさんがころんだ・羽根つき）の、見る物・押す物・答え合わせが一緒に画面の中に収まるかの確かめ（2027-01-02）。
//   fit-<id>   … 667x375・734x342・844x390 の4人と、アプリ版の帯広告 50px（667x375・734x342）で、場面を本当の順に続けて描く。全部が画面の中か・押す物が 38px 以上か・字が切れたり重なったりしないか・場面の途中でページが動かないか
//   crowd-<id> … 同じことを、いちばん多い人数・10文字の名前・字の大きさ「大きい」・夜の色・中身が多くなる設定で。観戦の人の画面も
//   press … 本物のマウスで、色の板・打つ絵・ボタンの端とまん中を押し、押した物が選ばれるか
//   send-<id>  … 場面が替わったら1回だけ送り、人が送ったあとは引き戻さない・待合室・遊び方・決着で戻す・縦向きでは送らない
//   real  … 記憶リレーを本物の流れで。1回目を覚えて押し、2回目をまちがえて決着 → 「◯◯の勝ち！」が見える所へ戻る → もう一回 → 途中で待合室
//   same-<id>  … 縦向き（390x844・320x568）と PC（1280x800）で、直す前の版と、盤の中の全部の部品の四角・字の大きさ・色と、盤の絵が同じか。比べる相手は yoko-figures.mjs と同じ（HEAD。BEFORE・BEFORE_APP・BEFORE_GIT で替える）
//   使い方: node tools/run-checks.mjs tools/probes/waku0102-e.mjs [名前 …]
//     大きさを絞る: SIZES="734x342" ／ 場面ごとの px を出す: PX=1 ／ 絵を残す: SHOTS=1（絵はログの「絵:」の所。盤の上の端をそろえて撮る: SHOTS=top） ／ ほかの版を測る: APP=<app のフォルダ>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { ROOT, startServer } from '../play-common.mjs';

const ALL = ['kioku', 'tataite', 'daruma', 'hane'];
const APP = process.env.APP ? ['--app', process.env.APP] : [];
const BASE = { game: 'nim', args: ['--guests', '0', '--cpus', '1', ...APP], max: 110 }; // 自分の番で止まる石取りの部屋に、ほかの遊びを描く
const each = (kind) => Object.fromEntries(ALL.map((id) => [`${kind}-${id}`, BASE]));
export const checks = { ...each('fit'), ...each('crowd'), press: BASE, ...each('send'), real: { game: 'kioku', args: ['--guests', '0', '--size', '734x342', ...APP], max: 110 }, ...each('same') };
export default kit({
  ...Object.fromEntries(ALL.flatMap((id) => [[`fit-${id}`, (ctx) => fit(ctx, id)], [`crowd-${id}`, (ctx) => crowd(ctx, id)], [`send-${id}`, (ctx) => send(ctx, id)], [`same-${id}`, (ctx) => same(ctx, id)]])), press, real,
});

const sizesOf = (def) => (process.env.SIZES ?? def).split(' ').map((v) => v.split('x').map(Number));
const LONG = Array.from({ length: 10 }, (_, i) => `${'あいうえおかきくけこ'.slice(i)}${'さしすせそたちつてと'.slice(0, i)}`); // 10文字の名前
const MOST = { kioku: 10, tataite: 10, daruma: 10, hane: 6 };
const HARD = { kioku: { lives: 3, step: 2, reverse: 'mix' }, tataite: { wait: true, rounds: 15 }, daruma: { oni: 'human' }, hane: { drops: 7, window: 'loose' } };
// 本当の順に続く場面。[名前, 前の場面から続けて描く（ページを頭へ戻さない）, 前の場面からページが動いてはいけない]
const SCENES = {
  kioku: [['ready'], ['show', 1, 1], ['input', 1, 1], ['done', 1, 1], ['shown', 1, 1], ['show2', 1, 1], ['input2', 1, 1], ['miss2', 1, 1]],
  tataite: [['ready'], ['pick', 1, 1], ['picked', 1, 1], ['hide', 1, 1], ['act', 1, 1], ['acted', 1, 1], ['shown', 1, 1], ['pick2', 1, 1]],
  daruma: [['ready'], ['run', 1, 1], ['look', 1, 1], ['run2', 1, 1], ['oni', 1, 1]],
  hane: [['ready'], ['fly', 1, 1], ['mine', 1, 1], ['drop', 1, 1]],
};

async function begin(ctx) {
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
  window.__seen = (e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.height > 1 && b.width > 1 && c.visibility !== 'hidden' && c.opacity !== '0'; };
  const flat = (e) => (getComputedStyle(e).display === 'contents' ? [...e.children].flatMap(flat) : [e]);
  window.__parts = () => [...document.querySelector('#board > .kj-wrap').children].filter((e) => !e.matches('.cc-opps')).flatMap(flat).filter((e) => window.__seen(e) && !(e.matches('.cc-log') && !e.textContent)); // 名前の札は、上へ隠れていてよい
  document.head.insertAdjacentHTML('beforeend', '<style>*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;transition:none!important}</style>');
});
async function resize({ host, sleep }, [width, height], { big = false, ad = 0, skin = null } = {}) {
  await host.setViewportSize({ width, height });
  await q(host, ([b, a, k]) => { const d = document.documentElement; d.classList.toggle('big-text', b); d.style.setProperty('--ad-h', `${a}px`); if (k) d.dataset.skin = k; else delete d.dataset.skin; }, [big, ad, skin]);
  await sleep(150);
}

// 場面を作って描く（ページの中で動く）。手は席と種だけで決めるので、どの版でも同じ場面になる
async function paintIn({ id, scene, rules: over = {}, n = 4, seed = 11, names = null, stay = false, watching = false, me = 0, twice = false }) {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const G = GAMES[id], box = document.getElementById('board'), rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...over };
  const put = (s, m) => (m && G.apply(s, m)) || s;
  const referee = (s) => put(s, { p: -1, ...(G.referee(s)?.move ?? {}) });
  const turn = Number(/\d+$/.exec(scene)?.[0] ?? 1) - 1, at = scene.replace(/\d+$/, ''); // 場面の名前の後ろの数は、何回目か
  let s = G.init(n, seed, { rules }), skip = 0, pre = null; // pre: 先に描いておく場面（光るのを見終わってからでないと押せないので）
  if (id === 'kioku') {
    const len = (r) => 3 + r * (rules.step === 2 ? 2 : 1);
    const goal = (r) => { const k = s.seq.slice(0, len(r)); return rules.reverse === 'all' || (rules.reverse === 'mix' && r % 2) ? k.reverse() : k; };
    const all = (off) => { for (let p = 0; p < n; p++) s = put(s, { p, t: 'in', r: s.round, keys: off(p) ? [(goal(s.round)[0] + 1) % 4] : goal(s.round) }); };
    if (at !== 'ready') s = referee(s);
    for (let r = 0; r < turn; r++) { s = referee(s); all(() => false); s = referee(s); s = referee(s); }
    if (!['ready', 'show'].includes(at)) { pre = s; s = referee(s); skip = 700 + len(turn) * 700 + 60; }
    if (at === 'done') s = put(s, { p: me, t: 'in', r: s.round, keys: goal(s.round) });
    if (at === 'shown' || at === 'miss') { all((p) => p % 4 === 3 || (at === 'miss' && p === me)); s = referee(s); }
    if (at === 'end') while (s.phase !== 'end') { if (s.phase === 'input') all((p) => p !== 1); s = referee(s); }
  } else if (id === 'tataite') {
    const hand = (p) => ['g', 'c', 'p'][(p * 2 + seed + s.r) % 3];
    const acts = (from) => { for (let p = from; p < n; p++) s = put(s, { p, t: 'act', r: s.r, a: (p + seed) % 3 ? 'hit' : 'cover', ms: 400 + p * 37 }); };
    if (at !== 'ready') s = referee(s);
    for (let r = 0; r < turn; r++) { for (let p = 0; p < n; p++) s = put(s, { p, t: 'hand', r: s.r, h: hand(p) }); s = referee(s); acts(0); s = referee(s); s = referee(s); }
    if (at === 'picked') s = put(s, { p: me, t: 'hand', r: s.r, h: hand(me) });
    if (['hide', 'act', 'acted', 'shown', 'end'].includes(at)) { for (let p = 0; p < n; p++) s = put(s, { p, t: 'hand', r: s.r, h: hand(p) }); s = referee(s); if (at !== 'hide') skip = 2050 * !!rules.wait; }
    if (at === 'acted') s = put(s, { p: me, t: 'act', r: s.r, a: 'hit', ms: 512 });
    if (at === 'shown' || at === 'end') { acts(0); s = referee(s); }
    while (at === 'end' && s.phase !== 'end') s = referee(s);
  } else if (id === 'daruma') {
    const cyc = (d = 9) => { if (rules.oni === 'human') s = put(s, { p: -1, t: 'turn', k: s.k }); for (let p = 0; p < n; p++) s = put(s, { p, t: 'cyc', k: s.k, d: d + (p % 4), out: p % 5 === 2 }); };
    if (at !== 'ready') s = referee(s);
    for (let r = 0; r < turn; r++) { cyc(); s = put(s, { p: -1, t: 'next' }); }
    if (at === 'oni') while (s.phase === 'run' && s.k < 40 && (rules.oni === 'human' ? (s.k + seed) % n !== me : s.k < 2)) { cyc(1); s = put(s, { p: -1, t: 'next' }); }
    if (at === 'look') { if (rules.oni === 'human') s = put(s, { p: -1, t: 'turn', k: s.k }); }
    while (at === 'end' && s.phase !== 'end') { cyc(); s = put(s, { p: -1, t: 'next' }); }
  } else {
    const miss = () => { s = put(s, { p: -1, t: 'drop', n: s.k }); };
    if (at !== 'ready') s = referee(s);
    for (let i = 0; i < n * 2 && at === 'mine' && s.to !== me; i++) s = put(s, { p: s.to, t: 'hit', n: s.k, ms: s.d });
    if (at === 'drop') { for (let i = 0; i < 3; i++) { miss(); s = referee(s); } miss(); }
    while (at === 'end' && s.phase !== 'end') { if (s.phase === 'fly') miss(); else s = referee(s); }
  }
  if (!stay) scrollTo(0, 0);
  window.__sent = [];
  const o = { cpu: [], sub: [], away: [], ...window.__o, watching, rules, hidden: [], canMove: !watching && G.canAct(s, me), me: watching ? 1 : me, fresh: false, stream: () => 0, onMove: (m) => { window.__sent.push(m); },
    names: names ?? Array.from({ length: n }, (_, i) => (i ? `友だち${i}` : 'ホスト')) };
  document.getElementById('screen-play').dataset.game = id; // 盤の幅は遊びごとの決まり（style.css の [data-game]）
  const draw = () => G.render(box, s, o), frames = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))); });
  const go = (ms) => { if (window.__fix === null) window.__ahead += ms; else window.__fix += ms; };
  if (pre) { G.render(box, pre, o); go(skip); skip = 0; }
  draw();
  if (twice) draw();
  if (skip) { go(skip); draw(); } // 光り終わって押せる所・「ばらばら」の手が見える所まで進める
  if (id === 'daruma' && at === 'look') { await frames(); go(rules.oni === 'human' ? 300 : (await import(new URL('js/games/daruma.js', location.href).href)).cycleOf(s.seed, s.k).walk + 150); } // 振り向いた所まで
  await frames(); // ページを送る（描いて2コマあと）のが終わるまで
  window.__redraw = draw; window.__state = s;
  return s.phase;
}
const paint = (p, a) => q(p, paintIn, a);

// いまの画面を測る。low = 帯広告を除いた、見える高さ
const look = (p, ad = 0) => q(p, (ad) => {
  const root = document.querySelector('#board > .kj-wrap'), low = innerHeight - ad, seen = window.__seen, parts = window.__parts(), r = (e) => e.getBoundingClientRect();
  const cls = (e) => `${(e.getAttribute('class') ?? e.tagName).split(' ').filter((c) => !['kj-sub', 'btn', 'primary'].includes(c))[0] ?? 'kj-sub'}「${(e.textContent ?? '').replace(/\s+/g, '').slice(0, 10)}」`;
  const px = (b) => [Math.round(b.top), Math.round(b.bottom)], outside = (b) => b.top < -1 || b.bottom > low + 1 || b.left < -1 || b.right > innerWidth + 1;
  const words = [...root.querySelectorAll('*')].filter((e) => !e.closest('.cc-opps, .dr-track') && seen(e) && [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim())).map((e) => {
    const g = document.createRange(), t = [...e.childNodes].filter((c) => c.nodeType === 3 && c.data.trim());
    g.setStartBefore(t[0]); g.setEndAfter(t.at(-1));
    const k = e.closest('.dr-name, .tt-name') ? r(e.closest('.dr-name, .tt-name')) : null; // 「…」で切る作りの名前は、見えている箱の中だけを数える
    return { e, l: [...g.getClientRects()].map((b) => (k ? { left: Math.max(b.left, k.left), right: Math.min(b.right, k.right), top: b.top, bottom: b.bottom, width: Math.min(b.right, k.right) - Math.max(b.left, k.left) } : b)).filter((b) => b.width > 1) };
  });
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
  const over = [], cut = [];
  words.forEach((w, i) => {
    for (const v of words.slice(i + 1)) if (!w.e.contains(v.e) && !v.e.contains(w.e) && w.l.some((a) => v.l.some((b) => hit(a, b)))) over.push(`${cls(w.e)}×${cls(v.e)}`);
    const b = r(w.e.closest('button') ?? w.e);
    if (!w.e.matches('.dr-name, .tt-name') && w.l.some((a) => a.left < b.left - 1 || a.right > b.right + 1)) cut.push(cls(w.e));
  });
  // 部品どうしの重なり（押す物・見る物・字の箱）
  parts.forEach((a, i) => { for (const b of parts.slice(i + 1)) { const x = r(a), y = r(b); if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1) over.push(`箱 ${cls(a)}×${cls(b)}`); } });
  const inner = [...root.querySelectorAll('.km-pad > *, .km-msg, .km-prog, .km-rev, .pt-timebar, .hn-canvas, .dr-lane, .tt-res')].filter(seen);
  const btn = [...root.querySelectorAll('button')].filter(seen).map((e) => r(e).height), pic = root.querySelector('.km-pad, .hn-canvas, .dr-lanes');
  const lanes = [...root.querySelectorAll('.dr-track')].map(r), men = [...root.querySelectorAll('.dr-man')].map(r);
  const all = [...parts, ...inner].map(r);
  return {
    絵: pic && px(r(pic)), 絵の幅: pic ? Math.round(r(pic).width) : null, 全部: [Math.round(Math.min(...all.map((b) => b.top))), Math.round(Math.max(...all.map((b) => b.bottom)))], 見える高さ: low, 押す物の高さ: btn.length ? Math.round(Math.min(...btn)) : null,
    札の列の幅: Math.round((r(root.querySelector(':scope > .cc-opps')).width / r(root).width) * 100), 列の間: lanes.length > 1 ? Math.round(lanes[1].top - lanes[0].top) : null, 走る人: men.length ? Math.round(men[0].height) : null,
    外: [...parts, ...inner].filter((e) => outside(r(e))).map((e) => `${cls(e)}${px(r(e)).join('-')}`).slice(0, 6), 字の外: words.filter((w) => w.l.some(outside)).map((w) => `${cls(w.e)}${px(w.l.find(outside)).join('-')}`).slice(0, 4), 重なり: over.slice(0, 6), 切れ: cut.slice(0, 6), 横のはみ出し: Math.max(0, document.documentElement.scrollWidth - innerWidth), 送り: Math.round(scrollY),
  };
}, ad);
const wrong = (v) => v.札の列の幅 < 95 || v.外.length > 0 || v.字の外.length > 0 || v.重なり.length > 0 || v.切れ.length > 0 || v.横のはみ出し > 0 || (v.押す物の高さ !== null && v.押す物の高さ < 38) || (v.列の間 !== null && v.列の間 < 22);
const say = (what, v) => { if (process.env.PX) console.log(`      ${what} ${JSON.stringify(v)}`); };

let walks = 0; // 同じ種だと、前に描いたときの時計の続きになる
// 場面を続けて描き、収まっているかと、ページが動かないかを見る
async function walk(ctx, id, label, a, ad = 0) {
  const { host, ok, shot } = ctx, bad = [], jump = [];
  a = { ...a, seed: a.seed + 10 * walks++ };
  let last = null;
  for (const [scene, stay, still] of SCENES[id]) {
    if (scene === 'hide' && !a.rules?.wait) continue;
    await paint(host, { ...a, id, scene, stay: !!stay });
    const v = await look(host, ad);
    say(`${id}（${label}） ${scene}`, v);
    if (wrong(v)) bad.push({ 場面: scene, ...v });
    if (still && Math.abs(v.送り - last) > 1) jump.push([scene, last, v.送り]);
    last = v.送り;
    if (process.env.SHOTS === 'top') await q(host, () => scrollBy(0, Math.min(...window.__parts().map((e) => e.getBoundingClientRect().top)) - 4)); // ページを送らない版と、盤の所をそろえて並べるとき
    if (process.env.SHOTS) await shot(host, `${id}-${label}-${scene}`.replace(/[^\w一-龠ぁ-んァ-ヶー-]/g, '_'), { full: false });
  }
  // 決着: 盤は頭から見せるので、画面に全部は入らない。崩れていないかだけ
  await paint(host, { ...a, id, scene: 'end' });
  const e = await look(host, ad);
  say(`${id}（${label}） end`, e);
  if (process.env.SHOTS) await shot(host, `${id}-${label}-end`.replace(/[^\w一-龠ぁ-んァ-ヶー-]/g, '_'), { full: true });
  ok(`決着の盤も、字が切れず重ならない: ${id}（${label}）`, e.送り === 0 && !e.重なり.length && !e.切れ.length && !e.横のはみ出し, e);
  ok(`見る物と押す物が一緒に画面の中で、字が切れず重ならない: ${id}（${label}）`, !bad.length, bad);
  ok(`場面が替わっても、ページが動かない: ${id}（${label}）`, !jump.length && last > 30, { jump, last });
}
async function fit(ctx, id) {
  await begin(ctx);
  for (const size of sizesOf('667x375 734x342 844x390')) {
    for (const ad of size[0] < 800 ? [0, 50] : [0]) {
      await resize(ctx, size, { ad });
      await walk(ctx, id, `${size.join('x')}${ad ? ' 帯広告' : ''}`, { seed: 20 + size[1] }, ad);
    }
  }
}
async function crowd(ctx, id) {
  await begin(ctx);
  for (const size of sizesOf('667x375 734x342')) {
    const a = { n: MOST[id], names: LONG, seed: 300 + size[1] };
    await resize(ctx, size, { skin: 'yoru' });
    await walk(ctx, id, `${size.join('x')} ${MOST[id]}人 夜の色`, a);
    await resize(ctx, size, { big: true, ad: 50 });
    await walk(ctx, id, `${size.join('x')} ${MOST[id]}人 むずかしい設定 大きい字 帯広告`, { ...a, rules: HARD[id] }, 50);
    if (id === 'kioku') { // いちばん長くなったとき（29個。30個の回は決着になる）の、正しい押し順の字
      await paint(ctx.host, { ...a, id, scene: 'miss14', rules: { lives: 3, step: 2, reverse: 'all' }, seed: 77 });
      const v = await look(ctx.host, 50), text = await q(ctx.host, () => document.querySelector('.km-msg').textContent);
      ctx.ok(`29個の正しい押し順も、画面の中に収まる: ${id}（${size.join('x')}）`, !wrong(v) && text.split('→').length === 29, [text, v]);
    }
    await resize(ctx, size, {});
    await walk(ctx, id, `${size.join('x')} 2人`, { ...a, n: 2 });
    await walk(ctx, id, `${size.join('x')} ${MOST[id]}人 観戦`, { ...a, watching: true });
  }
}

// 本当に押して、押した物が選ばれるか
async function press(ctx) {
  const { host, ok } = ctx; await begin(ctx);
  const SPOTS = [[0.06, 0.06], [0.94, 0.06], [0.5, 0.5], [0.06, 0.94], [0.94, 0.94]];
  const spots = (sel, k = 0) => q(host, ([sel, k, l]) => { const b = document.querySelectorAll(sel)[k].getBoundingClientRect(); return l.map(([u, v]) => [b.left + b.width * u, b.top + b.height * v]); }, [sel, k, SPOTS]);
  let seed = 5000;
  for (const size of sizesOf('667x375 734x342')) {
    await resize(ctx, size);
    const label = size.join('x'), wrongs = { kioku: [], hands: [], acts: [], hane: [] };
    for (let k = 0; k < 4; k++) for (let j = 0; j < SPOTS.length; j++) { // 光る板: 4枚の、四すみ（丸い角の内側）とまん中
      await paint(host, { id: 'kioku', scene: 'input', seed: seed++ });
      await host.mouse.click(...(await spots('.km-btn', k))[j]);
      const got = await q(host, () => ({ 光った: [...document.querySelectorAll('.km-btn')].findIndex((b) => b.classList.contains('lit')), 数: document.querySelector('.km-prog')?.textContent }));
      if (got.光った !== k || !got.数.startsWith('1')) wrongs.kioku.push([k, j, got]);
    }
    for (let k = 0; k < 3; k++) for (const j of [0, 2, 4]) {
      await paint(host, { id: 'tataite', scene: 'pick', seed: seed++ });
      await host.mouse.click(...(await spots('.tt-hand', k))[j]);
      const got = await q(host, () => window.__sent[0]?.h);
      if (got !== ['g', 'c', 'p'][k]) wrongs.hands.push([k, j, got]);
    }
    for (let k = 0; k < 2; k++) for (const j of [0, 2, 4]) {
      await paint(host, { id: 'tataite', scene: 'act', seed: seed++ });
      await host.mouse.click(...(await spots('.tt-act', k))[j]);
      const got = await q(host, () => window.__sent[0]?.a);
      if (got !== ['hit', 'cover'][k]) wrongs.acts.push([k, j, got]);
    }
    for (const sel of ['.hn-canvas', '.hn-hit']) for (let j = 0; j < SPOTS.length; j++) {
      await paint(host, { id: 'hane', scene: 'mine', seed: seed++ });
      await host.mouse.click(...(await spots(sel))[j]);
      const got = await q(host, () => window.__sent[0]?.t);
      if (got !== 'hit') wrongs.hane.push([sel, j, got]);
    }
    for (const [k, v] of Object.entries(wrongs)) ok(`押した物が選ばれる: ${{ kioku: '記憶リレーの板', hands: 'じゃんけんの手', acts: 'たたく・かぶる', hane: '羽根つきの絵とボタン' }[k]}（${label}）`, !v.length, v);
    await paint(host, { id: 'daruma', scene: 'run', seed: seed++ });
    const c = (await spots('.dr-btn'))[2], left = () => q(host, () => document.querySelector('.dr-lane.mine .dr-man').getBoundingClientRect().left);
    const a = await left(); await host.mouse.move(...c); await host.mouse.down(); await ctx.sleep(500); const b = await left(); await host.mouse.up(); await ctx.sleep(80); const d = await left(); await ctx.sleep(300); const e = await left();
    ok(`だるま: 押している間だけ進む（${label}）`, b > a && Math.abs(e - d) < 0.5, [a, b, d, e]);
  }
}

async function send(ctx, id) {
  const { host, ok, sleep } = ctx; await begin(ctx);
  const at = async (a) => { await paint(host, a); await sleep(400); return q(host, () => Math.round(scrollY)); };
  const first1 = { kioku: 'show', tataite: 'pick', daruma: 'run', hane: 'fly' }, next = { kioku: 'shown', tataite: 'shown', daruma: 'run2', hane: 'drop' };
  const back = (lobby = false) => q(host, async (lobby) => { const { fitBack } = await import(new URL('js/games/party.js', location.href).href); fitBack(lobby); return Math.round(scrollY); }, lobby);
  await resize(ctx, [734, 342]);
  {
    const i = ALL.indexOf(id), a = { id, scene: first1[id], seed: 8000 + i }, first = await at(a);
    const own = await q(host, async () => { scrollBy(0, -90); const y = scrollY; window.__redraw(); await new Promise((r) => { setTimeout(r, 400); }); return [y, scrollY].map(Math.round); });
    ok(`場面が出たら送り、人が送ったあとは引き戻さない: ${id}`, first > 90 && own[0] === first - 90 && own[1] === own[0], [first, own]);
    const same = { kioku: 'input', tataite: 'act', daruma: null, hane: 'mine' }[id];
    if (same) { const y = await at({ ...a, scene: same, stay: true }); ok(`同じ回の続きの場面でも、引き戻さない: ${id}`, y === own[0], [own, y]); }
    const then = await at({ ...a, scene: next[id], stay: true });
    ok(`次の場面では、もう1回送る: ${id}`, then === first, [first, own, then]);
    const re = await q(host, async () => { const { fitBack } = await import(new URL('js/games/party.js', location.href).href); const b = document.getElementById('board'); b.replaceChildren(); b.className = 'board lobby'; fitBack(true); const y = scrollY; window.__redraw(); await new Promise((r) => { setTimeout(r, 400); }); return [y, scrollY].map(Math.round); });
    ok(`待合室は頭から見え、戻ったらもう一度送る: ${id}`, re[0] === 0 && re[1] === first, [first, re]);
    ok(`描いてすぐ盤が作り直されても、新しい盤で送る: ${id}`, (await at({ ...a, seed: 8050 + i, twice: true })) === first, first);
    ok(`決着では、送ったページを頭へ戻す: ${id}`, (await back()) === 0, first);
    const end = await at({ ...a, scene: 'end' });
    ok(`決着の場面では送らない: ${id}`, end === 0, end);
    // 「？遊び方」を読んでいる間は送らず、閉じたときに送る
    await at({ ...a, seed: 8100 + i });
    await q(host, () => { const h = document.getElementById('howto'); h.hidden = false; h.innerHTML = '<p style="height:180px">読んでいる所</p>'; scrollTo(0, 0); });
    const read = [await at({ ...a, seed: 8200 + i }), await at({ ...a, seed: 8200 + i, scene: next[id], stay: true })];
    const shut = await q(host, async () => { scrollTo(0, 0); document.getElementById('btn-howto').click(); await new Promise((r) => { setTimeout(r, 400); }); return Math.round(scrollY); });
    ok(`遊び方を読んでいる間は動かず、閉じたら送る: ${id}`, read.every((y) => y === 0) && shut > 60, [read, shut]);
  }
  await resize(ctx, [390, 844]); await back(true);
  const tall = [];
  for (const [scene] of SCENES[id]) tall.push(await at({ id, scene, seed: 8300 }));
  ok(`縦向きでは送らない: ${id}`, tall.every((y) => y === 0), tall);
}

// 本物の流れ
async function real(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'kioku'); await startGame(ctx);
  await q(host, () => { window.__seen = (e) => { const b = e.getBoundingClientRect(); return b.height > 1 && b.width > 1; }; window.__parts = () => [...document.querySelector('#board > .kj-wrap').children].filter((e) => !e.matches('.cc-opps')); });
  const phase = (ph, r) => waitFor(host, ([ph, r]) => window.__s?.phase === ph && window.__s.round === r, [ph, r], 20000);
  ok('前提: 1回目が光り始める', await phase('show', 0));
  await sleep(350);
  const v = await look(host);
  ok('本物の流れ: 最初に光る前に、4枚の板が全部画面の中', !v.外.length && !v.重なり.length, v);
  ok('前提: 押せる', await waitFor(host, () => !!document.querySelector('.km-btn:not(:disabled)'), null, 20000));
  const y = () => q(host, () => Math.round(scrollY)), sent = await y();
  // 押すのは場所で（host.click は、押し直しのときに自分でページを送る）
  const press = async (k) => { const [x, y] = await q(host, (k) => { const b = document.querySelector(`.km-btn.c${k}`).getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, k); await host.mouse.click(x, y); await sleep(120); };
  for (const k of await q(host, () => window.__s.seq.slice(0, 3))) await press(k);
  ok('前提: 正解した', await waitFor(host, () => window.__s.done[window.__o.me] === true, null, 5000));
  const w = await look(host);
  await shot(host, 'real-done', { full: false });
  ok('本物の流れ: 押したあとも、全部が画面の中で、ページは動かない', !w.外.length && !w.重なり.length && (await y()) === sent, [w, sent]);
  ok('前提: 2回目（CPU が1回目でまちがえたときは、決着）', await waitFor(host, () => window.__s.phase === 'end' || document.querySelector('.km-btn:not(:disabled)') && window.__s.round === 1, null, 30000));
  if (await q(host, () => window.__s.phase !== 'end')) await press(await q(host, () => (window.__s.seq[0] + 1) % 4));
  const over = await waitFor(host, () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('もう一回')), null, 30000);
  await sleep(900);
  const end = await q(host, () => { const b = document.querySelector('#status .status-main').getBoundingClientRect(); return { 送り: Math.round(scrollY), 見出し: [b.top, b.bottom].map(Math.round), 字: document.querySelector('#status .status-main').textContent }; });
  await shot(host, 'real-end', { full: false });
  ok('本物の流れ: 決着したらページが頭へ戻り、「◯◯の勝ち！」が見える', sent > 90 && over && end.送り === 0 && end.見出し[0] >= 0 && end.見出し[1] <= 342, { sent, end });
  await host.click('#dock button:has-text("もう一回")');
  ok('前提: 次の対局が始まる', await phase('show', 0));
  await sleep(700);
  const sent2 = await y();
  await ctx.menu(host, 'みんなで待合室へ');
  await host.click('.invite-pop button:has-text("待合室へ")');
  const lobby = await waitFor(host, () => !!document.querySelector('#screen-play.in-lobby'), null, 8000);
  await sleep(500);
  ok('本物の流れ: 途中で待合室へ戻ったら、待合室の頭から見える', sent2 > 50 && lobby && (await y()) === 0, { sent2, y: await y() });
}

// 直す前の版の app/（見た目に関わるものだけ）を一時フォルダに取り出す
function beforeApp() {
  if (process.env.BEFORE_APP) return [process.env.BEFORE_APP, () => {}];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'waku-before-'));
  execFileSync('git', ['-C', process.env.BEFORE_GIT ?? ROOT, 'archive', '--format=tar', '-o', path.join(dir, 'app.tar'), process.env.BEFORE ?? 'HEAD', 'app/index.html', 'app/js', 'app/css', 'app/img', 'app/fonts']);
  execFileSync('tar', ['-xf', 'app.tar'], { cwd: dir });
  return [path.join(dir, 'app'), () => fs.rmSync(dir, { recursive: true, force: true })];
}
// 2枚の絵の、色のちがう点の数・いちばん大きい差・その場所（左・上・右・下）
const inkDiff = (p, l) => q(p, async (l) => {
  const [x, y] = await Promise.all(l.map(async (v) => { const m = new Image(); m.src = `data:image/png;base64,${v}`; await m.decode(); const c = document.createElement('canvas'); c.width = m.width; c.height = m.height; const g = c.getContext('2d'); g.drawImage(m, 0, 0); return g.getImageData(0, 0, m.width, m.height); }));
  if (x.width !== y.width || x.height !== y.height) return { 差: 255, 大きさ: [x.width, x.height, y.width, y.height] };
  let n = 0, most = 0; const at = [1e9, 1e9, 0, 0];
  for (let i = 0; i < x.data.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map((k) => Math.abs(x.data[i + k] - y.data[i + k])));
    if (d) { const u = (i / 4) % x.width, v = Math.floor(i / 4 / x.width); n++; most = Math.max(most, d); at[0] = Math.min(at[0], u); at[1] = Math.min(at[1], v); at[2] = Math.max(at[2], u); at[3] = Math.max(at[3], v); }
  }
  return { ちがう点: n, 差: most, 場所: at };
}, l.map((v) => v.toString('base64')));
async function same(ctx, id) {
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
    const parts = (p) => q(p, () => [...document.querySelectorAll('main, #board, #board *')].map((e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return [`${e.tagName}.${[...e.classList].join('.')}`, b.x + scrollX, b.y + scrollY, b.width, b.height, c.fontSize, c.color, c.display].join(' '); }));
    for (const [w, h] of sizesOf('390x844 320x568 1280x800')) {
      for (const p of pages) { await p.setViewportSize({ width: w, height: h }); await q(p, () => { window.__fix = 1e6; }); }
      {
        const i = ALL.indexOf(id), bad = []; let count = 0;
        const list = [...SCENES[id].map(([scene]) => ({ scene })), { scene: 'end' }, ...SCENES[id].slice(1).map(([scene]) => ({ scene, n: MOST[id], names: LONG, rules: HARD[id] })), { scene: SCENES[id].at(-1)[0], n: MOST[id], names: LONG, watching: true }];
        for (const [k, x] of list.entries()) {
          await Promise.all(pages.map((p) => paint(p, { ...x, id, seed: 7000 + i * 31 + k })));
          const [[now, pic], [was, wasPic]] = await Promise.all(pages.map(async (p) => [await parts(p), await p.locator('#board').screenshot()])), d = now.findIndex((v, j) => v !== was[j]);
          if (d >= 0 || now.length !== was.length) bad.push({ 場面: x, 部品の数: [now.length, was.length], いま: now[d], 前: was[d] });
          else if (!pic.equals(wasPic)) { const ink = await inkDiff(host, [pic, wasPic]); if (ink.差 > 1) bad.push({ 場面: x, 四角は同じだが絵がちがう: ink }); } // 同じ版どうしでも、ふちの点の色が 255 分の1だけ違うことがある
          count += now.length;
        }
        ok(`直す前と、全部の部品の四角と絵が同じ: ${id}（${w}x${h}。場面 ${list.length}・部品 ${count}個）`, !bad.length && count > 200, bad.slice(0, 3));
      }
    }
  } finally { old.stop(); clean(); }
}
