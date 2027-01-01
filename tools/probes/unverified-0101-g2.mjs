// docs/未確認のもの.md に残っていた、待合室と知らせ（部屋の帯・催促・番の知らせ・見出し）の動きを、人が2〜3人いる部屋の全部の画面で確かめる台本（2027-01-01。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-0101-g2.mjs [名前 …]   環境変数 APP=<app/ の写し> で写しを見せる
//   last-live    … 「↩ さっきの部屋へ」の部屋のいまの様子: 人3人の部屋でタブを閉じた人のホームに「待合室（2人）」→「◯◯を対局中（2人）」→「待合室（2人）」と出て、押すと戻れる
//   room-name    … 部屋の名前の欄: 幅 390・375・320 で、空のとき・16文字入れたとき・付けたあとも、部屋コードやほかのボタンと重ならない（大きい字・かなの広い字体でも）
//   game-banner  … ゲームが変わったら名前の帯: 上の外から下りて止まり、上へ消える（ホストとゲスト）。長い名前が2行になっても字が切れない
//   team-three   … 3チームの綱引きの待合室: 3列に分かれ、長い名前と「🌱 はじめて」が札に収まる。3台とも同じ組
//   team-intro   … 玉入れの始まり: 名前の札がまん中から赤と白へ分かれ、待合室の組と同じで、始まると消える（3台とも）
//   nudge        … せかす・始めよう: 受けた人の画面で「番が来た」の音が1回鳴り、お知らせが出て「準備OK」「始める」が揺れる。10秒以内の2回目は鳴らない
//   nudge-app    … せかす（2台ともアプリ版のふり）: 受けた人の端末だけが1回振動する
//   dock-fit     … 待合室の下の段: 幅 390・375・360・320 で「せかす」「始めよう」などの字がボタンに収まる（かなの広い字体でも）
//   board-back   … 盤へ戻る: 何コマもかけてすっと動く。指で触っている間は戻らず、離して約0.9秒で戻る。待つ間に番が終わったら戻らない
//   ttt-news     … マルバツの知らせ: 番が来た印（裏に回したタブの名前と絵）・対局の時間・待合室で替えたマークが、もう1台にも同じに届く
//   ttt-undo     … マルバツのくじ（1番手）と待った（だめ・いいよ）が、もう1台にも同じに届く
//   fugo-bomber  … 大富豪の12ボンバーを人が使う（人2人＋観戦1人＋CPU 2）: 3台とも同じ札が減り同じ文が出る。観戦の人数は入ると出て、出ると消える
//   dark-bands   … 暗い色の組3つで、「次の色」までの帯・対局の札の帯・成績表の棒の字と棒が地に沈まない
//   dark-wait    … 暗い色の組3つで、「ホスト（◯◯）の通信を待っています ◯秒」の帯の字が地に沈まない
//   lines-1〜24  … 全部のゲームを CPU と決着まで早送りし、途中で出た見出し・その下の一言・記録の行が、幅390で言葉の途中で折れない（LINES=<id,…> でゲームを絞る。絞ったときは lines-1 だけが全部を見る。SEED=<数> で別の対局、ALT=1 で詳細設定を変えて CPU を足した対局にする）
//   lines-made   … 早送りでは出にくい長い見出し（先に終えて待つ間・負けたとき など）も、幅390で言葉の途中で折れない（局面を作り、ゲームの文をそのまま測る）
// 壊す確認の計画は tools/break-plans/unverified-0101-g2.json。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, q, waitFor, grabState, armStamp, waitStamp } from '../probe-kit.mjs';
import { GAMES, ownerMark, ruleEvals } from '../play-common.mjs';
import { fingers } from './unverified-1222c.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
const g = (n) => ['--guests', String(n), ...APP], r = (...x) => x.flatMap((v) => ['--rule', v]), max = 150;
const PARTS = 24, SEED = Number(process.env.SEED ?? 1), IDS = process.env.LINES?.split(',') ?? null, ALL = Object.keys(GAMES).filter((id) => !GAMES[id].live); // エアホッケー・紙相撲は状態の欄を main.js が書かないので見ない
export const checks = {
  'last-live': { game: 'tictactoe', args: [...g(2), ...r('players=2')], max },
  'room-name': { game: 'daifugo', args: g(1), max },
  'game-banner': { game: 'tictactoe', args: g(1), max },
  'team-three': { game: 'tsuna', args: [...g(0), ...r('teams=3')], max },
  'team-intro': { game: 'tamaire', args: g(2), max }, // 3人なので、CPU が1体入って4人になる
  'nudge': { game: 'daifugo', args: g(2), max },
  'nudge-app': { game: 'tictactoe', args: g(0), max },
  'dock-fit': { game: 'daifugo', args: g(0), max },
  'board-back': { game: 'reversi', args: g(1), max },
  'ttt-news': { game: 'tictactoe', args: g(1), max },
  'ttt-undo': { game: 'tictactoe', args: g(1), max },
  'fugo-bomber': { game: 'daifugo', args: [...g(1), ...r('bomber=true')], max },
  'dark-bands': { game: 'tictactoe', args: g(1), max },
  'dark-wait': { game: 'tictactoe', args: g(1), max },
  'lines-made': { game: 'tictactoe', args: g(0), max },
  ...Object.fromEntries(Array.from({ length: PARTS }, (_, i) => [`lines-${i + 1}`, { game: 'tictactoe', args: g(0), max: 105 }])),
};
export default kit({
  'last-live': lastLive, 'room-name': roomName, 'game-banner': gameBanner, 'team-three': teamThree, 'team-intro': teamIntro, 'nudge': nudge, 'nudge-app': nudgeApp, 'dock-fit': dockFit,
  'board-back': boardBack, 'ttt-news': tttNews, 'ttt-undo': tttUndo, 'fugo-bomber': fugoBomber, 'dark-bands': darkBands, 'dark-wait': darkWait, 'lines-made': linesMade,
  ...Object.fromEntries(Array.from({ length: PARTS }, (_, i) => [`lines-${i + 1}`, (ctx) => lines(ctx, IDS ? (i ? [] : IDS) : ALL.filter((_, k) => k % PARTS === i))])),
});

/* ---------- 部品 ---------- */
const who = (i) => (i ? 'ゲスト' + i : 'ホスト');
const near = (a, b, d) => Math.abs(a - b) <= d;
const saved = (p, code) => q(p, (c) => JSON.parse(sessionStorage.getItem('bg2-room-' + c)), code);
const until = async (fn, ms = 10000) => { const end = Date.now() + ms; let v; do { v = await fn(); if (v) return v; await new Promise((f) => setTimeout(f, 150)); } while (Date.now() < end); return v; };
// 始める（待合室の下の段は、人の様子が届くたびに作り直される。PC が混むと click が押す前に消えて時間切れになるので、命令で押す）
const begin = async ({ host, readyAll, sleep }) => {
  await readyAll();
  await host.waitForFunction(() => { const b = [...document.querySelectorAll('#dock button')].find((x) => x.textContent.includes('始める') && !x.disabled); b?.click(); return !!b; }, null, { timeout: 15000, polling: 200 });
  await sleep(600);
};
const size = (p, w, h = 844) => p.setViewportSize({ width: w, height: h });
// 描き替えごとに、fn の返す値を時刻つきで書き留める
const watch = (p, fn) => q(p, (src) => {
  const f = eval(`(${src})`), id = (window.__wid = (window.__wid ?? 0) + 1);
  window.__w = [];
  const go = () => { if (window.__wid !== id) return; window.__w.push({ t: performance.now(), v: f() }); requestAnimationFrame(go); };
  requestAnimationFrame(go);
}, String(fn));
const watched = (p) => q(p, () => { window.__wid++; return window.__w; });
// 出たお知らせの字を、出た順に書き留める
const armToast = (p) => q(p, () => { window.__toast = []; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.dataset?.t) window.__toast.push(n.dataset.t); }).observe(document.getElementById('toast'), { childList: true }); });
const toastOf = (p) => q(p, () => window.__toast);
// 「ゲームを変える」の小窓から選ぶ
async function pickGame(host, id) {
  await host.click('.lg-acts button:has-text("ゲームを変える")');
  await host.locator(`.picker-pop .game-cat:not([data-cat="fav"]):not([data-cat="vote"]) .tile[data-id="${id}"]`).first().click();
}
// 待合室の CPU を n 体にする（人が入ると CPU は席をゆずって減るので、全員が入ったあとに呼ぶ）
async function addCpu({ host, sleep }, n) {
  for (let i = 0; i < 6 && (await q(host, () => document.querySelectorAll('.lobby-list > li[data-cpu]').length)) < n; i++) { await host.click('[data-keep="cpu-plus"]'); await sleep(200); }
}
// 字の幅が広い字体（iPhone の字体はかなの幅が広いので、Windows ではメイリオで近い幅にする）
const wide = (p, on = true) => q(p, (on) => { const s = document.getElementById('wide-font') ?? document.head.appendChild(Object.assign(document.createElement('style'), { id: 'wide-font', textContent: 'body, body * { font-family: Meiryo, sans-serif !important; }' })); s.disabled = !on; }, on);
const hide = (p, on) => q(p, (h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
const quit = async (p) => { await p.click('#btn-leave'); await p.click('.invite-pop:not(.closing) button:has-text("出る")'); };

/* ---------- 「↩ さっきの部屋へ」の部屋のいまの様子 ---------- */
async function lastLive(ctx) {
  const { host, guests: [a, b], ok, code, base, sleep, shot, watchErr } = ctx;
  await until(() => q(b, () => JSON.parse(localStorage.getItem('bg-last-room') ?? 'null')?.data?.members?.length === 3)); // 部屋に入れてもらってからでないと、覚えが残らない
  const cx = b.context(), me = (await saved(b, code)).myId;
  // タブを閉じて、同じ端末でホームを開き直す。閉じてからの15秒と、確かめ直す間（15秒おき）だけ縮める
  await b.close();
  await cx.addInitScript(() => {
    const st = window.setTimeout.bind(window);
    window.setTimeout = (f, ms, ...x) => st(f, ms === 15000 ? 3000 : ms, ...x);
    try { const k = 'bg-last-room-at', v = JSON.parse(localStorage.getItem(k)); if (v && !sessionStorage.getItem('aged')) { sessionStorage.setItem('aged', '1'); localStorage.setItem(k, JSON.stringify({ ...v, at: v.at - 60000 })); } } catch { /* 覚えが無い */ }
  });
  const t = await cx.newPage();
  t.setDefaultTimeout(10000);
  watchErr('タブを閉じた人', t);
  await t.goto(base);
  const live = () => q(t, () => { const e = document.querySelector('#last-room .last-live'); return e && !document.getElementById('last-room').hidden ? { t: e.textContent, busy: e.classList.contains('busy'), dot: getComputedStyle(e, '::before').backgroundColor } : null; });
  const see = (re) => until(async () => { const v = await live(); return re.test(v?.t ?? '') && v; }, 12000);
  const v1 = await see(/^待合室/);
  ok('1 残った2人が待合室にいる間は「待合室（2人）」', v1?.t === '待合室（2人）' && !v1.busy, v1);
  await shot(t, 'last-live-lobby');
  await begin({ ...ctx, readyAll: () => a.click('#dock button:has-text("準備OK")') });
  const v2 = await see(/対局中/);
  ok('2 始めると「マルバツを対局中（2人）」に替わり、点の色も替わる', v2?.t === '⭕ マルバツを対局中（2人）' && v2.busy && v2.dot !== v1?.dot, v2);
  await shot(t, 'last-live-play');
  await ctx.menu(host, 'みんなで待合室へ');
  await host.locator('.invite-pop .btn:has-text("待合室へ")').first().click();
  const v3 = await see(/^待合室/);
  ok('3 待合室へ戻ると、表示も戻る', v3?.t === '待合室（2人）' && !v3.busy && v3.dot === v1?.dot, v3);
  await t.click('#last-room button');
  ok('4 押すと、同じ人のまま部屋に戻る', await until(async () => { const s = await saved(t, code); return s?.myId === me && s.members?.length === 3; }, 12000), me);
  await sleep(300);
  return { v1, v2, v3 };
}

/* ---------- 部屋の名前の欄 ---------- */
async function roomName(ctx) {
  const { host, guests: [gst], ok, sleep, shot } = ctx, out = {};
  // 帯の中の見えている物どうしの重なり・画面の外・字の切れ
  const bar = (p) => q(p, () => {
    const B = document.getElementById('room-bar'), R = (e) => e.getBoundingClientRect(), W = innerWidth;
    const L = [...B.querySelectorAll('#btn-code, .presence, .nm-chip, #btn-invite, #room-name, .lobby-roomname > span, .lobby-roomname input')].filter((e) => R(e).width > 1 && getComputedStyle(e).visibility !== 'hidden').map((e) => ({ k: e.id || e.className || e.tagName, l: R(e).left, r: R(e).right, t: R(e).top, b: R(e).bottom, cut: e.scrollWidth > e.clientWidth + 1, h: R(e).height }));
    const hit = [];
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j], x = Math.min(a.r, b.r) - Math.max(a.l, b.l), y = Math.min(a.b, b.b) - Math.max(a.t, b.t); if (x > 0.5 && y > 0.5) hit.push(`${a.k}×${b.k} ${Math.round(x)}x${Math.round(y)}`); }
    const box = R(B), I = B.querySelector('.lobby-roomname input');
    return { hit, out: L.filter((x) => x.l < box.left - 0.5 || x.r > box.right + 0.5 || x.r > W).map((x) => x.k), h: Math.round(box.height), names: L.map((x) => x.k), input: I ? { w: Math.round(R(I).width), h: Math.round(R(I).height), v: I.value, cut: I.scrollWidth > I.clientWidth + 1 } : null, code: L.find((x) => x.k === 'btn-code')?.cut, docW: document.documentElement.scrollWidth - W };
  });
  const LONG = 'あいうえおかきくけこさしすせそた'; // 16文字
  const look = async (name) => {
    for (const w of [390, 375, 320]) {
      await size(host, w);
      await sleep(120);
      const v = (out[`${name} ${w}`] = await bar(host));
      ok(`1 ${name}・幅${w}: 欄・部屋コード・ほかのボタンが重ならず、帯からはみ出さない`, !v.hit.length && !v.out.length && v.docW <= 0 && !v.code && v.names.includes('btn-code'), v);
      if (w !== 375) await shot(host, `room-name-${name}-${w}`);
    }
    await size(host, 390);
  };
  const open = async () => { await host.click('.nm-chip'); await host.waitForSelector('.lobby-roomname input'); };
  await open();
  await look('空');
  ok('2 欄の幅は、幅320でも字を打てる広さがある（160px より広い）', out['空 320'].input?.w >= 160, out['空 320'].input);
  await host.keyboard.type(LONG + 'たち');
  await look('16文字');
  ok('2 16文字ちょうど入り、それより長くは入らない', out['16文字 390'].input?.v === LONG, out['16文字 390'].input);
  await host.keyboard.press('Enter');
  await host.waitForSelector('.lobby-roomname', { state: 'detached' });
  await look('付けたあと');
  await waitFor(gst, () => !document.getElementById('room-name').hidden, null, 6000);
  for (const w of [390, 320]) {
    await size(gst, w); await sleep(150);
    const v = (out[`ゲスト ${w}`] = await bar(gst));
    ok(`3 ゲストの帯の名前・幅${w}: 部屋コードと重ならない`, !v.hit.length && !v.out.length && v.docW <= 0 && v.names.includes('room-name'), v);
    await shot(gst, `room-name-guest-${w}`);
  }
  // 大きい字と、かなの広い字体
  await q(host, () => document.documentElement.classList.add('big-text'));
  await wide(host);
  await look('大きい字・付けたあと');
  await open();
  await look('大きい字・開いたまま');
  console.log('      ' + Object.entries(out).map(([k, v]) => `${k}: 帯${v.h}px${v.input ? `・欄${v.input.w}px` : ''}`).join(' / '));
  return out;
}

/* ---------- ゲームが変わったら名前の帯 ---------- */
async function gameBanner(ctx) {
  const { ok, sleep, shot, pages, host } = ctx, out = {};
  const LOOK = () => { const e = document.querySelector('.game-banner'); if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top * 10) / 10, b: Math.round(b.bottom * 10) / 10 }; };
  const TEXT = () => { // 止まっているときの字: 行の数・帯や画面からのはみ出し・重なり
    const e = document.querySelector('.game-banner'), B = e.getBoundingClientRect(), R = document.createRange(), lines = (x) => { R.selectNodeContents(x); return [...R.getClientRects()].filter((c) => c.width > 1); };
    const nm = lines(e.querySelector('b')), sd = lines(e.querySelector('span')), all = [...nm, ...sd];
    return { txt: e.textContent, 行: new Set(all.map((c) => Math.round(c.bottom / 8))).size, 帯: [B.left, B.top, B.right, B.bottom].map(Math.round), 外: all.filter((c) => c.left < B.left || c.right > B.right || c.top < B.top - 1 || c.bottom > B.bottom + 1).length, 画面の外: B.left < 0 || B.right > innerWidth, 重なり: nm.some((a) => sd.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4)) };
  };
  for (const [w, id, name] of [[390, 'atodashi', '後出しじゃんけん早押し'], [320, 'tataite', 'たたいてかぶってじゃんけん'], [320, 'atodashi', '後出しじゃんけん早押し']]) {
    for (const p of pages) { await size(p, w); await watch(p, LOOK); }
    await pickGame(host, id);
    const came = await Promise.all(pages.map((p) => waitFor(p, () => document.querySelector('.game-banner')?.classList.contains('show'), null, 6000)));
    ok(`前提 ${name}・幅${w}: 両方の画面に帯が出る`, came.every(Boolean), came);
    await sleep(700);
    const txt = await Promise.all(pages.map((p) => q(p, TEXT)));
    for (const [i, p] of pages.entries()) await shot(p, `banner-${id}-${w}-${i ? 'guest' : 'host'}`);
    await sleep(2900);
    for (const [i, p] of pages.entries()) {
      // 動いた時間は、動き出す前の最後のこまから、着いた最初のこままでで測る（混んだ画面では、上の外に置かれてから滑り出すまで間があく）
      const L = (await watched(p)).filter((x) => x.v), top = L[0].v.t, k0 = L.findIndex((x) => near(x.v.t, 10, 0.6)), k1 = L.findLastIndex((x) => near(x.v.t, 10, 0.6)), s0 = L.findLastIndex((x, j) => j < k0 && near(x.v.t, top, 0.2));
      const down = L.slice(s0, k0 + 1), up = L.slice(k1), d = (A) => Math.round(A.at(-1).t - A[0].t), mono = (A, s) => A.slice(1).every((x, j) => (x.v.t - A[j].v.t) * s >= -0.2);
      const v = { 始め: L[0].v, 下りる: d(down), 下りるこま: down.length, 出ている: Math.round(L[k1].t - L[0].t), 上がる: d(up), 上がるこま: up.length, 終わり: up.at(-1).v };
      out[`${name} ${w} ${who(i)}`] = { ...v, 字: txt[i] };
      ok(`1 ${name}・幅${w}・${who(i)}: 画面の上の外から、0.35秒ほどで下りてくる（戻らない）`, v.始め.b <= 0 && v.下りる >= 220 && v.下りる <= 520 && v.下りるこま >= 6 && mono(down, 1), v);
      ok(`2 ${name}・幅${w}・${who(i)}: 約2.5秒出て止まり、上へ 0.35秒ほどで外まで消える`, near(v.出ている, 2500, 250) && mono(L.slice(k0, k1 + 1), 1) && v.上がる >= 220 && v.上がる <= 520 && mono(up, -1) && v.終わり.b <= 12 && !(await q(p, () => document.querySelector('.game-banner'))), v);
      ok(`3 ${name}・幅${w}・${who(i)}: 字が帯と画面に収まり、重ならない`, txt[i].txt === `${name}に変わりました` && !txt[i].外 && !txt[i].画面の外 && !txt[i].重なり, txt[i]);
    }
  }
  console.log('      ' + JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, `下りる${v.下りる} 出ている${v.出ている} 上がる${v.上がる}ms ${v.字.行}行`]))));
  return out;
}

/* ---------- 3チームの綱引きの待合室 ---------- */
const teamsOf = (p) => q(p, () => Object.fromEntries([...document.querySelectorAll('.lobby-list.team-cols > li[data-team]:not(.team-head)')].map((li) => [li.dataset.m ?? li.dataset.cpu, Number(li.dataset.team)])));
async function teamThree(ctx) {
  const { host, join, ok, sleep, shot, pages } = ctx, out = {};
  await join('いちばんながいなまえ'); // 10文字（名前の上限）
  await join('ABCDEFGHIJ');
  pages.push(...ctx.guests.filter((x) => !pages.includes(x)));
  await waitFor(host, () => document.querySelectorAll('.team-cols > li[data-m]').length === 3, null, 8000);
  await addCpu(ctx, 3);
  await sleep(900);
  const LOOK = () => {
    const ul = document.querySelector('.lobby-list.team-cols'), R = (e) => e.getBoundingClientRect(), U = R(ul), rg = document.createRange();
    const li = [...ul.querySelectorAll(':scope > li[data-team]')].map((e) => {
      const b = R(e), bad = [];
      const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.data.trim() || n.parentElement.closest('.sr-only')) continue; rg.selectNodeContents(n); for (const c of rg.getClientRects()) if (c.width > 1 && (c.right > b.right || c.left < b.left || c.bottom > b.bottom)) bad.push(n.data.trim().slice(0, 12)); }
      for (const c of e.querySelectorAll('.face-new, .sig-bars, .face-key')) if (R(c).right > b.right - 1) bad.push(`${c.className} ${Math.round((R(c).right - b.right) * 10) / 10}px`);
      return { team: Number(e.dataset.team), head: e.classList.contains('team-head'), t: e.innerText.replace(/\s+/g, ' ').trim(), l: Math.round(b.left), r: Math.round(b.right), h: Math.round(b.height), bad };
    });
    const cols = [0, 1, 2].map((t) => li.filter((x) => x.team === t));
    return { n: cols.map((c) => c.filter((x) => !x.head).length), heads: cols.map((c) => c.find((x) => x.head)?.t), x: cols.map((c) => [Math.min(...c.map((x) => x.l)), Math.max(...c.map((x) => x.r))]), out: li.filter((x) => x.bad.length || x.l < U.left - 1 || x.r > U.right + 1).map((x) => [x.t, x.bad]), li: li.map((x) => `${x.t}｜${x.r - x.l}x${x.h}`), 印: ul.querySelectorAll('.face-new').length, docW: document.documentElement.scrollWidth - innerWidth };
  };
  for (const [name, font] of [['ふつう', 0], ['かなの広い字体', 1]]) {
    if (font) for (const p of pages) await wide(p);
    for (const w of [390, 375, 320]) {
      for (const p of pages) await size(p, w);
      await sleep(300);
      for (const [i, p] of pages.entries()) {
        const v = (out[`${name} ${w} ${who(i)}`] = await q(p, LOOK));
        ok(`1 ${name}・幅${w}・${who(i)}: 赤・白・青の3列に2人ずつ並び、列どうしが重ならない`, v.n.join() === '2,2,2' && v.heads.join() === '赤チーム,白チーム,青チーム' && v.x[0][1] <= v.x[1][0] && v.x[1][1] <= v.x[2][0], v);
        ok(`2 ${name}・幅${w}・${who(i)}: 名前と「🌱 はじめて」が札からはみ出さず、画面も横へ広がらない`, v.印 >= 1 && !v.out.length && v.docW <= 0, v);
      }
      await shot(host, `team-three-${font ? 'wide-' : ''}${w}-host`); await shot(pages[1], `team-three-${font ? 'wide-' : ''}${w}-guest`);
    }
  }
  const key = (x) => JSON.stringify(Object.entries(x).sort());
  const T = await Promise.all(pages.map(teamsOf));
  ok('3 3台とも同じ組', T.every((x) => key(x) === key(T[0])) && Object.keys(T[0]).length === 6, T);
  return out;
}

/* ---------- 玉入れのチーム分けの札 ---------- */
async function teamIntro(ctx) {
  const { ok, sleep, shot, pages, code } = ctx, out = {};
  await waitFor(pages[0], () => document.querySelectorAll('.team-cols > li[data-team]:not(.team-head)').length === 4, null, 8000);
  await sleep(800);
  const T = await teamsOf(pages[0]), names = (await saved(pages[0], code)).names, ids = await Promise.all(pages.map(async (p) => (await saved(p, code)).myId));
  for (const p of pages) { await grabState(p, 'tamaire'); await watch(p, () => { const b = document.querySelector('.team-intro'); return { ph: window.__s?.phase ?? null, op: b ? Number(getComputedStyle(b).opacity) : null, L: b ? [...b.querySelectorAll('.team-chip')].map((c) => { const r = c.getBoundingClientRect(), s = getComputedStyle(c); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top), l: Math.round(r.left), r: Math.round(r.right), t: c.textContent, team: c.dataset.team ?? '', bg: s.backgroundColor }; }) : [] }; }); }
  await begin(ctx);
  const seen = await Promise.all(pages.map((p) => waitFor(p, () => document.querySelectorAll('.team-chip[data-team]').length === 4, null, 12000)));
  ok('前提: 3台とも名前の札が出る', seen.every(Boolean), seen);
  await sleep(800);
  for (const [i, p] of pages.entries()) await shot(p, `team-intro-${i}`);
  await sleep(4200);
  for (const [i, p] of pages.entries()) {
    const L = await watched(p), F = L.filter((x) => x.v.L.length === 4 && x.v.op > 0.95), a = F[0].v.L, z = F.at(-1).v.L, W = await q(p, () => innerWidth), B = await q(p, () => { const b = document.getElementById('board').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; });
    const mid = (B[0] + B[1]) / 2, qt = (B[1] - B[0]) / 4, xs = new Set(F.map((x) => x.v.L[0].x)).size;
    ok(`1 ${who(i)}: 札はまん中から出て、赤は左・白は右へ滑る`, a.every((c) => near(c.x, mid, 4)) && z.every((c) => near(c.x, c.team === '赤' ? mid - qt : mid + qt, 6)) && xs >= 8, { a: a.map((c) => c.x), z: z.map((c) => [c.team, c.x]), xs });
    const s = await q(p, () => ({ me: window.__o.me, names: window.__o.names })), my = ids[i];
    const shown = (t) => z.filter((c) => c.team === t).map((c) => c.t.trim()).sort();
    const want = (t) => s.names.map((n, k) => (k === s.me ? 'あなた' : n.replace('🤖', '').trim())).filter((_, k) => k % 2 === t).sort();
    ok(`2 ${who(i)}: 札の組は席の組と同じで、待合室で見た組のまま`, shown('赤').join() === want(0).join() && shown('白').join() === want(1).join() && T[my] === s.me % 2, { 赤: shown('赤'), 白: shown('白'), want: [want(0), want(1)], 待合室: Object.fromEntries(Object.entries(T).map(([k, v]) => [names[k] ?? k, v])) });
    ok(`3 ${who(i)}: 色は赤い地と白い地`, z.every((c) => c.bg === (c.team === '赤' ? 'rgb(224, 75, 60)' : 'rgb(244, 244, 244)')), z.map((c) => c.bg));
    ok(`4 ${who(i)}: 札どうしが重ならず、画面の中にある`, z.every((c, k) => c.l >= 0 && c.r <= W && z.every((d, j) => j <= k || Math.min(c.r, d.r) - Math.max(c.l, d.l) <= 0 || Math.abs(c.y - d.y) >= 26)), z.map((c) => [c.l, c.r, c.y]));
    const gone = L.find((x) => x.t > F.at(-1).t && !x.v.L.length), play = L.find((x) => x.v.ph === 'play');
    ok(`5 ${who(i)}: 札は始まる（よーいが終わる）までに消える`, !!gone && !!play && gone.t <= play.t + 400 && !(await q(p, () => document.querySelector('.team-intro'))), { 消えた: Math.round(gone?.t - F[0].t), 始まった: Math.round(play?.t - F[0].t) });
    out[who(i)] = { 出ている: Math.round(F.at(-1).t - F[0].t), 消えた: Math.round(gone?.t - F[0].t), 始まった: Math.round(play?.t - F[0].t) };
  }
  console.log('      ' + JSON.stringify(out));
  return out;
}

/* ---------- せかす ---------- */
// 鳴った音は、音の長さで見分ける（app/sounds/turn.wav と同じ長さの音はほかに無い）
const wavSec = (file) => { const b = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'sounds', file)), at = b.indexOf('data'); return (b.readUInt32LE(at + 4) / b.readUInt16LE(32) / b.readUInt32LE(24)).toFixed(2); };
async function nudge(ctx) {
  const { host, guests: [a, b], pages, ok, sleep, shot } = ctx, turn = wavSec('turn.wav');
  for (const p of pages) {
    await armToast(p);
    await p.click('#board'); // 音の準備（最初の操作でできる）
    await q(p, (turn) => { window.__snd = []; const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { const d = this.buffer.duration.toFixed(2); window.__snd.push({ t: performance.now(), n: d === turn ? 'turn' : d }); return o.apply(this, a); }; }, turn);
  }
  await sleep(1200);
  // 揺れ = 描かれている左右のずれ（段の並びが変わって動いた分は数えない）。made = いくつ目に作られたボタンか
  const shaking = (p, name) => watch(p, `() => { const b = [...document.querySelectorAll('#dock .btn')].find((x) => x.textContent === '${name}'); if (!b) return null; b.__n ??= (window.__made = (window.__made ?? 0) + 1); return { x: Math.round(new DOMMatrix(getComputedStyle(b).transform).m41 * 100) / 100, made: b.__n }; }`);
  const shake = async (p) => { const L = (await watched(p)).filter((x) => x.v), M = L.filter((x) => x.v.x); return { ms: Math.round((M.at(-1)?.t ?? 0) - (M[0]?.t ?? 0)), 左: -Math.min(...L.map((x) => x.v.x)), 右: Math.max(...L.map((x) => x.v.x)), 作り直し: new Set(M.map((x) => x.v.made)).size - 1, 終わり: L.at(-1).v.x }; };
  const good = (v) => v.ms >= 1100 && v.ms <= 1500 && v.左 > 1 && v.右 > 1 && !v.終わり;
  const turns = (p) => q(p, () => window.__snd.filter((x) => x.n === 'turn').length), heard = (p) => toastOf(p).then((L) => L.filter((t) => t.includes('準備OKを待っています')).length);
  const later = (p) => q(p, () => { const d = Date.now.bind(Date); Date.now = () => d() + 11000; document.querySelector('#dock .dock-nudge').disabled = false; }); // 送る側の10秒の待ちを外す
  await shaking(a, '✋ 準備OK');
  await host.click('#dock .dock-nudge');
  const came = await Promise.all([a, b].map((p) => waitFor(p, () => window.__toast.includes('📣 ホストが準備OKを待っています'), null, 6000)));
  ok('1 まだの2人の画面に「📣 ホストが準備OKを待っています」と出る', came.every(Boolean), [await toastOf(a), await toastOf(b)]);
  await q(b, () => [...document.querySelectorAll('#dock .btn')].find((x) => x.textContent === '✋ 準備OK').click()); // 揺れている間に、もう1人が準備OK（下の段が作り直される）
  await shot(a, 'nudge-guest');
  await sleep(1700);
  ok('2 「番が来た」の音が1回だけ鳴る（せかした人の画面では鳴らない）', (await turns(a)) === 1 && (await turns(b)) === 1 && (await turns(host)) === 0, [await q(a, () => window.__snd), await q(host, () => window.__snd)]);
  const v1 = await shake(a);
  ok('3 自分の「✋ 準備OK」が1.3秒ほど左右に揺れて止まる。揺れている間に段が作り直されても続く', good(v1) && v1.作り直し >= 1, v1);
  ok('4 せかした人の画面には「◯◯に知らせました」と出て、ボタンは押せなくなる', (await toastOf(host)).includes('📣 ゲスト1・ゲスト2に知らせました') && (await host.locator('#dock .dock-nudge').isDisabled()), await toastOf(host));
  await later(host);
  await host.click('#dock .dock-nudge');
  await sleep(1500);
  ok('5 10秒以内の2回目では、鳴らず、お知らせも出ない', (await turns(a)) === 1 && (await heard(a)) === 1 && (await toastOf(host)).includes('📣 ゲスト1に知らせました'), { 鳴った: await turns(a), 出た: await heard(a), host: await toastOf(host) });
  await sleep(7000);
  await later(host);
  await host.click('#dock .dock-nudge');
  ok('6 10秒たったあとの催促では、まだの人にだけまた鳴る', (await waitFor(a, () => window.__snd.filter((x) => x.n === 'turn').length === 2, null, 6000)) && (await turns(b)) === 1, [await turns(a), await turns(b)]);
  // 全員そろったら、ゲストから「始めよう」
  await a.click('#dock button:has-text("準備OK")');
  ok('7 全員が準備OK になると「せかす」が消え、ゲストに「📣 始めよう」が出る', (await waitFor(host, () => !document.querySelector('#dock .dock-nudge') && !!document.querySelector('#dock .ready-go'), null, 5000)) && (await waitFor(a, () => document.querySelector('#dock .dock-nudge')?.textContent === '📣 始めよう', null, 5000)));
  await sleep(600);
  await shaking(host, '始める');
  await a.click('#dock .dock-nudge');
  ok('8 ホストの画面に「📣 ゲスト1が始めるのを待っています」と出て、音が1回鳴る', (await waitFor(host, () => window.__toast.includes('📣 ゲスト1が始めるのを待っています'), null, 6000)) && (await turns(host)) === 1, [await toastOf(host), await turns(host)]);
  await sleep(200);
  await shot(host, 'nudge-host');
  await sleep(1700);
  const v2 = await shake(host);
  ok('9 ホストの「始める」が1.3秒ほど揺れて止まる', good(v2), v2);
  return { turn, 準備OK: v1, 始める: v2 };
}
// アプリ版のふり（振動の部品だけがある）。アプリ版の部屋はアプリ版どうしでしか入れないので、2台ともアプリ版で開く
async function nudgeApp(ctx) {
  const { host: web, ok, sleep, shot, base, watchErr } = ctx, br = web.context().browser();
  const open = async (name) => {
    const cx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP', isMobile: true, hasTouch: true });
    await cx.addInitScript(() => {
      window.__vib = [];
      const say = (k) => (a) => { window.__vib.push([k, a?.type ?? a?.style]); return Promise.resolve({}); };
      window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: (n) => n === 'Haptics', registerPlugin: (n) => (n === 'Haptics' ? { notification: say('notification'), impact: say('impact') } : null) };
    });
    const p = await cx.newPage();
    p.setDefaultTimeout(10000);
    watchErr(name, p);
    return p;
  };
  const a = await open('アプリのホスト'), b = await open('アプリのゲスト');
  await a.goto(base);
  await a.waitForSelector('.game-cat[data-cat="today"] .tile');
  const id = await q(a, async () => { // 今日の遊びから、2人で始められるもの
    const { todayGames } = await import(new URL('js/unlock.js', location.href).href), { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    return todayGames().find((x) => GAMES[x].multi && GAMES[x].minPlayers <= 2 && !GAMES[x].evenTeams);
  });
  await a.click(`.game-cat[data-cat="today"] .tile[data-id="${id}"]`);
  await a.click('button:has-text("部屋を作る")');
  await a.fill('#ask-name', 'ホスト');
  await a.press('#ask-name', 'Enter');
  await a.waitForSelector('#dock button:has-text("始める")');
  const code = new URL(a.url()).searchParams.get('room');
  await b.goto(`${base}?room=${code}&app=1`);
  await b.fill('#ask-name', 'ゲスト1');
  await b.press('#ask-name', 'Enter');
  await b.waitForSelector('#dock button:has-text("準備OK")');
  await a.waitForSelector('#dock .dock-nudge');
  await sleep(600);
  const before = [await q(a, () => window.__vib.length), await q(b, () => window.__vib.length)];
  await a.click('#dock .dock-nudge');
  await waitFor(b, (n) => window.__vib.length > n, before[1], 6000);
  await sleep(1200);
  const va = (await q(a, () => window.__vib)).slice(before[0]), vb = (await q(b, () => window.__vib)).slice(before[1]);
  await shot(b, 'nudge-app');
  ok('1 受けた人の端末が、「番が来た」の振動を1回だけする', JSON.stringify(vb) === '[["notification","WARNING"]]', vb);
  ok('2 せかした人の端末は振動しない', !va.length, va);
  await q(b, () => localStorage.setItem('bg-haptics', '0')); // 見やすさの「振動」を切った人
  await q(a, () => { const d = Date.now.bind(Date); Date.now = () => d() + 11000; document.querySelector('#dock .dock-nudge').disabled = false; });
  await q(b, () => { const d = Date.now.bind(Date); Date.now = () => d() + 11000; });
  await armToast(b);
  await a.click('#dock .dock-nudge');
  ok('3 「振動」を切った端末では、お知らせだけが出て振動しない', (await waitFor(b, () => window.__toast.some((t) => t.includes('準備OKを待っています')), null, 6000)) && (await q(b, () => window.__vib)).length === before[1] + 1, await q(b, () => window.__vib));
  return { id, va, vb };
}

/* ---------- 待合室の下の段 ---------- */
async function dockFit(ctx) {
  const { host, join, ok, sleep, shot } = ctx, out = {};
  const LOOK = () => {
    const R = document.createRange(), L = [...document.querySelectorAll('#dock > *')].filter((e) => e.offsetParent !== null).map((e) => { const b = e.getBoundingClientRect(); R.selectNodeContents(e); const T = [...R.getClientRects()].filter((c) => c.width > 1); return { t: e.textContent, btn: e.matches('.btn'), l: b.left, r: b.right, tl: Math.min(...T.map((c) => c.left)), tr: Math.max(...T.map((c) => c.right)), lines: new Set(T.map((c) => Math.round(c.top / 10))).size }; });
    return { L: L.map((x) => `${x.t} ${Math.round(x.l)}〜${Math.round(x.r)}（字 ${Math.round(x.tl)}〜${Math.round(x.tr)}・${x.lines}行）`), bad: L.filter((x) => (x.btn ? x.tl < x.l + 3 || x.tr > x.r - 3 : false) || x.l < 0 || x.r > innerWidth).map((x) => x.t), hit: L.some((x, i) => i && x.l < L[i - 1].r - 0.5) };
  };
  const look = async (p, name) => {
    for (const [font, on] of [['', false], ['かなの広い字体', true]]) {
      await wide(p, on);
      for (const w of [390, 375, 360, 320]) {
        await size(p, w);
        await sleep(120);
        const v = (out[`${name} ${font} ${w}`] = await q(p, LOOK));
        ok(`1 ${name}・幅${w}${font && '・' + font}: 字がボタンに収まり、となりと重ならない`, v.L.length > 0 && !v.bad.length && !v.hit, v);
        if (w === 320) await shot(p, `dock-${name}-${on ? 'wide' : 'normal'}`);
      }
    }
  };
  await look(host, 'ひとりのホスト');
  const a = await join('ゲスト1');
  await host.waitForSelector('#dock .dock-nudge');
  await look(host, 'まだの人がいるホスト');
  await look(a, 'まだのゲスト');
  await a.click('#dock button:has-text("準備OK")');
  await a.waitForSelector('#dock .dock-nudge:has-text("始めよう")');
  await look(a, '準備OKのゲスト');
  const b = await join('ゲスト2');
  await b.waitForSelector('#dock button:has-text("準備OK")');
  await a.waitForSelector('#dock .dock-nudge:has-text("せかす")');
  await look(a, '準備OKで待つゲスト');
  return out;
}

/* ---------- 盤へ戻る ---------- */
async function boardBack(ctx) {
  const { host, guests: [gst], pages, ok, sleep, shot } = ctx, out = {};
  for (const p of pages) await grabState(p, 'reversi');
  await begin(ctx);
  ok('前提: ホストが先に打つ', await waitFor(host, () => !!window.__o?.canMove, null, 12000));
  await sleep(1500);
  await size(gst, 375, 553); // iPhone SE の Safari で見えている広さ。下に成績や記録が並んだ長い画面のかわりに、余白を足す
  await q(gst, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); document.getElementById('screen-play').style.paddingBottom = '700px'; window.addEventListener('touchend', () => { window.__up = performance.now(); }, { capture: true }); });
  const put = async (p) => { const n = await q(p, () => [...document.querySelectorAll('#board .rv-cell')].findIndex((c) => c.classList.contains('playable'))); await p.locator('#board .rv-cell').nth(n).click(); };
  const mine = (p) => waitFor(p, () => !!window.__o.canMove, null, 8000), wait = (p) => waitFor(p, () => !window.__o.canMove, null, 8000);
  const down = async () => { await q(gst, () => window.scrollTo(0, 99999)); await sleep(1300); return q(gst, () => { const b = document.getElementById('board').getBoundingClientRect(); return { y: scrollY, 見えている: Math.round((Math.min(b.bottom, innerHeight) - Math.max(b.top, 0)) / b.height * 100) / 100, 欄: Math.round(scrollY + document.getElementById('status').getBoundingClientRect().top - 8) }; }); };
  // (a) 触っていないとき
  const a = await down();
  ok('前提: 下まで送ると、盤が半分も見えない', a.見えている < 0.5 && a.y > a.欄 + 60, a);
  await watch(gst, () => scrollY);
  await put(host);
  ok('前提: ゲストの番になる', await mine(gst));
  await sleep(1700);
  const A = await watched(gst), ys = A.map((x) => x.v), mv = A.filter((x, i) => i && x.v !== A[i - 1].v), to = Math.max(0, a.欄);
  const turnY = await q(gst, () => Math.round(document.getElementById('status').getBoundingClientRect().top));
  out.a = { ...a, こま: mv.length, ms: Math.round(mv.at(-1)?.t - mv[0]?.t), 着いた: ys.at(-1), 欄の上: turnY };
  ok('1 何コマもかけてすっと上がり、飛ばない', mv.length >= 8 && ys.slice(1).every((y, i) => y <= ys[i] + 0.5) && Math.max(...ys.slice(1).map((y, i) => ys[i] - y)) < (a.y - to) * 0.5, out.a);
  ok('2 状態の欄が画面のいちばん上に来た所で止まる', near(ys.at(-1), to, 1.5) && near(turnY, 8, 2), out.a);
  await shot(gst, 'board-back');
  // (b) 指で触っている間
  const f = await fingers(gst);
  await put(gst); await wait(gst);
  const b = await down();
  await f.down(1, 180, 300);
  await put(host);
  ok('前提: もう一度ゲストの番になる', await mine(gst));
  await sleep(4600); // 触っている間は4秒おきに見直すので、それより長く待つ
  const hold = await q(gst, () => scrollY);
  ok('3 指で触っている間は戻らない', near(hold, b.y, 1), { b, hold });
  await watch(gst, () => scrollY);
  await f.up(1);
  await sleep(2600);
  const B = await watched(gst), up = await q(gst, () => window.__up), go = B.find((x, i) => i && x.v < B[i - 1].v - 0.3);
  out.b = { 離してから: Math.round(go?.t - up), 着いた: B.at(-1).v, 欄: b.欄 };
  ok('4 指を離して約0.9秒で戻る', out.b.離してから >= 850 && out.b.離してから <= 1350 && near(B.at(-1).v, Math.max(0, b.欄), 1.5), out.b);
  // (c) 待っている間に番が終わったら
  await put(gst); await wait(gst);
  const c = await down();
  await f.down(1, 180, 300);
  await put(host);
  await mine(gst);
  await sleep(300);
  await q(gst, () => window.__o.onMove(window.__G.cpu(window.__s, window.__o.me, { cpu: 'easy' }))); // 触ったまま番が終わる（持ち時間切れなどと同じ形）
  await wait(gst);
  await f.up(1);
  await sleep(2200);
  const last = await q(gst, () => scrollY);
  ok('5 待っている間に自分の番が終わったら戻らない', near(last, c.y, 1), { c, last });
  console.log('      ' + JSON.stringify(out));
  return out;
}

/* ---------- マルバツの知らせ ---------- */
const tttTools = ({ host, pages, ok }) => {
  const cell = (p, i) => p.locator('#board .ttt-cell').nth(i).click(), count = (p) => q(p, () => window.__s.board.filter((x) => x !== null && x !== undefined && x !== -1).length);
  const put = async (p, i) => { const n = await count(host); ok(`前提: ${n + 1}手目を打てる`, await waitFor(p, () => !!window.__o.canMove, null, 8000)); await cell(p, i); await Promise.all(pages.map((x) => waitFor(x, (n) => window.__s.board.filter((v) => v !== null && v !== undefined && v !== -1).length === n + 1, n, 8000))); };
  return { cell, count, put };
};
async function tttNews(ctx) {
  const { host, guests: [gst], pages, ok, sleep, shot, code } = ctx, out = {};
  for (const p of pages) { await grabState(p, 'tictactoe'); await armStamp(p); await armToast(p); }
  const { cell, put } = tttTools(ctx);
  const base = await gst.title(), icon = () => q(gst, () => document.querySelector('link[rel="icon"]').getAttribute('href').slice(0, 14)), i0 = await icon();
  await begin(ctx);
  // (a) 裏に回したタブの名前
  await waitFor(host, () => !!window.__o?.canMove, null, 12000);
  await hide(gst, true);
  await sleep(200);
  ok('前提: 番でないときのタブの名前は、いつものまま', (await gst.title()) === base || /始まりました/.test(await gst.title()), await gst.title());
  await cell(host, 0);
  ok('1 ホストが打つと、裏に回したゲストのタブの名前が「● あなたのターン - …」になる', await waitFor(gst, (b) => document.title === `● あなたのターン - ${b}`, base, 6000), await gst.title());
  ok('1 タブの絵にも赤い点が付く', (await until(icon).then(() => until(async () => (await icon()) !== i0, 4000))) === true && (await icon()).startsWith('data:image/png'), [i0, await icon()]);
  await hide(gst, false);
  await cell(gst, 3);
  ok('2 打つと、タブの名前も絵も戻る', (await waitFor(gst, (b) => document.title === b, base, 6000)) && (await icon()) === i0, [await gst.title(), await icon()]);
  // (b) 対局の時間
  await put(host, 1); await put(gst, 4); await put(host, 2);
  const stamped = await waitStamp(pages);
  const timeOf = (p) => until(() => q(p, () => [...document.querySelectorAll('.res-chip')].map((e) => e.textContent).find((t) => t.startsWith('⏱')) ?? null), 8000);
  const times = await Promise.all(pages.map(timeOf));
  ok('3 決着すると、対局の時間が2台に同じ字で出る', stamped.every(Boolean) && /^⏱ (\d+分)?\d+秒$/.test(times[0] ?? '') && times[0] === times[1], times);
  await shot(gst, 'ttt-time');
  out.times = times;
  // (c) 待合室で替えたマーク
  await sleep(1500);
  await host.click('#dock button[aria-label="待合室へ"]');
  await Promise.all(pages.map((p) => p.waitForSelector('.seat-board li[data-tag]')));
  const me = (await saved(gst, code)).myId;
  const tag = (p) => q(p, (id) => document.querySelector(`.seat-board li[data-m="${id}"]`)?.innerText.replace(/\s+/g, ' ').trim() ?? null, me);
  for (const m of ['🐸', '🚀']) {
    await gst.click(`.seat-board li[data-m="${me}"]`);
    await gst.click('.profile-pop .pf-acts button[aria-label="名前を変える"]');
    await gst.locator('.name-ask .mark-btn', { hasText: m }).click();
    await gst.click('.name-ask button:has-text("変える")');
    ok(`4 待合室でゲストがマークを ${m} に替えると、ホストの画面の札も替わる`, await until(async () => (await tag(host))?.startsWith(`${m} `) || (await tag(host))?.startsWith(m), 8000), [await tag(host), await tag(gst)]);
  }
  ok('4 前のマークは残らない', !(await tag(host)).includes('🐸'), await tag(host));
  await shot(host, 'ttt-mark');
  return out;
}
// くじと待った
async function tttUndo(ctx) {
  const { host, guests: [gst], pages, ok, sleep, shot, code } = ctx;
  for (const p of pages) { await grabState(p, 'tictactoe'); await armToast(p); }
  const { count, put } = tttTools(ctx), me = (await saved(gst, code)).myId;
  await Promise.all(pages.map((p) => p.waitForSelector('.seat-slot li[data-tag]')));
  // (a) くじ
  const order = (p) => q(p, () => [...document.querySelectorAll('.seat-slot li[data-tag]')].map((li) => li.dataset.tag).join());
  const first = await order(host);
  for (const [i, rand] of [0.1, 0.9, 0.1].entries()) { // 0.1 = 入れ替わる・0.9 = そのまま
    const was = await order(host), n = await Promise.all(pages.map((p) => q(p, () => window.__toast.length)));
    await q(host, (v) => { window.__rand ??= Math.random; Math.random = () => v; }, rand);
    await host.click('.lobby-lot');
    await q(host, () => { Math.random = window.__rand; });
    await Promise.all(pages.map((p, k) => waitFor(p, (n) => window.__toast.slice(n).some((t) => t.startsWith('🎲 くじの結果')), n[k], 6000)));
    await sleep(900);
    const say = await Promise.all(pages.map((p, k) => q(p, (n) => window.__toast.slice(n).find((t) => t.startsWith('🎲 くじの結果')) ?? null, n[k]))), now = await Promise.all(pages.map(order)), mineFirst = now[0].split(',')[0] === me;
    ok(`1 くじ${i + 1}回目: どちらの画面にも同じ人の名前で結果が出る`, say[0] === `🎲 くじの結果: 1番手は ${mineFirst ? 'ゲスト1' : 'あなた'}` && say[1] === `🎲 くじの結果: 1番手は ${mineFirst ? 'あなた' : 'ホスト'}`, { say, now });
    ok(`1 くじ${i + 1}回目: 席の並びが2台で同じ（${rand < 0.5 ? '入れ替わる' : 'そのまま'}）`, now[0] === now[1] && (now[0] !== was) === rand < 0.5, { was, now });
    if (!i) await shot(gst, 'ttt-lot');
  }
  ok('前提: くじ3回で元の並びに戻る', (await order(host)) === first);
  // (b) 待った
  await begin(ctx);
  const empty = () => !!window.__o?.canMove && window.__s.board.every((v) => v === null || v === undefined || v === -1);
  ok('前提: 次の対局が始まる', await until(async () => (await q(host, empty)) || (await q(gst, empty)), 12000));
  const seq = (await q(host, empty)) ? [[host, 0], [gst, 4]] : [[gst, 0], [host, 4], [gst, 1]], N = seq.length; // 最後に打ったのがゲストになるまで
  for (const [p, i] of seq) await put(p, i);
  await ctx.menu(gst, '待った');
  ok('2 ゲストの「待った」が、ホストの画面に届く', await waitFor(host, () => /ゲスト1が待ったを頼んでいます（1手戻す）/.test(document.querySelector('.undo-ask')?.textContent ?? ''), null, 6000), await q(host, () => document.querySelector('.undo-ask')?.textContent ?? null));
  await shot(host, 'ttt-undo');
  await host.click('.undo-ask button:has-text("だめ")');
  ok('3 「だめ」を押すと、ゲストの画面に「待ったは断られました」と出て、頼みごとが消える', (await waitFor(gst, () => window.__toast.includes('待ったは断られました') && !document.querySelector('.undo-ask'), null, 6000)) && !(await q(host, () => document.querySelector('.undo-ask'))), await toastOf(gst));
  ok('3 手は戻らない（2台とも同じ数のまま）', (await count(host)) === N && (await count(gst)) === N, [N, await count(host), await count(gst)]);
  await put(host, 2); await put(gst, 6);
  ok('4 続きが打てる', (await count(host)) === N + 2 && (await count(gst)) === N + 2, [N, await count(host), await count(gst)]);
  await ctx.menu(gst, '待った');
  await host.click('.undo-ask button:has-text("いいよ")');
  ok('5 「いいよ」なら、2台とも1手戻り、ゲストが打ち直せる', (await until(async () => (await count(host)) === N + 1 && (await count(gst)) === N + 1, 8000)) && (await waitFor(gst, () => !!window.__o.canMove, null, 6000)), [N, await count(host), await count(gst)]);
  await put(gst, 5);
}

/* ---------- 大富豪の12ボンバーと観戦の人数 ---------- */
async function fugoBomber(ctx) {
  const { host, guests: [gst], join, pages, ok, sleep, shot, timeLeft, overTime } = ctx;
  for (const p of pages) await grabState(p, 'daifugo');
  // 4人とも Q と J を1枚ずつ持つ配り（種 24）にし、CPU は弱い札を出すかパスだけにする
  await q(host, () => {
    const G = window.__G, cpu = G.cpu, rnd = crypto.getRandomValues.bind(crypto);
    G.cpu = function (s) { return s.phase !== 'play' || s.pend ? cpu.apply(this, arguments) : s.field ? { t: 'pass' } : { t: 'play', cards: [s.hands[s.turn][0]] }; };
    G.cpuDelay = () => (window.__stop ? 600000 : 300);
    crypto.getRandomValues = (a) => { rnd(a); if (a instanceof Uint32Array && a.length === 1) a[0] = 24; return a; };
  });
  await addCpu(ctx, 2);
  await begin(ctx);
  await waitFor(host, () => window.__s?.phase === 'play', null, 12000);
  ok('前提: 4人で始まる', (await q(host, () => window.__s.hands.length)) === 4);
  const watchText = (p) => q(p, () => document.querySelector('#status .watch')?.textContent ?? null);
  ok('前提: はじめは観戦の人がいない', (await watchText(host)) === null && (await watchText(gst)) === null);
  const w = await join('みる人');
  await grabState(w, 'daifugo');
  pages.push(w);
  const came = await Promise.all([host, gst].map((p) => waitFor(p, () => document.querySelector('#status .watch')?.textContent === '👀 1人が観戦中（みる人）', null, 8000)));
  ok('1 観戦の人が入ると、対局している2人の画面に「👀 1人が観戦中（みる人）」と出る', came.every(Boolean), [await watchText(host), await watchText(gst)]);
  ok('1 観戦の人の画面では「（あなた）」', await waitFor(w, () => document.querySelector('#status .watch')?.textContent === '👀 1人が観戦中（あなた）', null, 8000), await watchText(w));
  await waitFor(w, () => !!window.__s, null, 8000);
  // ゲストが Q を出すまで進める
  let out = false;
  while (timeLeft() > 12000) {
    const Q = await q(gst, () => { const o = window.__o, s = window.__s; if (!o.canMove || s.pend) return null; const c = document.querySelector('.df-hand .usable[data-fly*="12#"]'); return c ? c.dataset.fly : s.field ? 'pass' : 'lead'; });
    if (Q && Q !== 'pass' && Q !== 'lead') { await gst.click(`.df-hand [data-fly="${Q}"]`, { position: { x: 8, y: 20 } }); await q(host, () => { window.__stop = true; }); await gst.click('.cc-actions button:has-text("出す")'); out = true; break; }
    if (Q === 'pass') await q(gst, () => window.__o.onMove({ t: 'pass' }));
    await q(host, () => { const o = window.__o, s = window.__s; if (o.canMove && !s.pend) o.onMove(s.field ? { t: 'pass' } : { t: 'play', cards: [s.hands[o.me][0]] }); });
    await sleep(250);
  }
  if (!out) { overTime('ゲストが Q を出すまで'); return null; }
  ok('2 Q を出したゲストに、数字のボタンが13個出る', await waitFor(gst, () => document.querySelectorAll('.df-bomb button').length === 13, null, 6000));
  const wait = await Promise.all([host, w].map((p) => waitFor(p, () => document.querySelector('.df-bomb-wait')?.textContent === '💣 ゲスト1が 12ボンバーの数字を選んでいます…', null, 6000)));
  ok('2 ほかの2人の画面には「ゲスト1が 12ボンバーの数字を選んでいます…」', wait.every(Boolean), wait);
  await sleep(1800); // 「12ボンバー！」の大きな字が消えるまで
  await shot(gst, 'bomber-pick'); await shot(w, 'bomber-wait');
  const before = await q(host, () => window.__s.hands.map((h) => h.length)), have = await q(host, () => window.__s.hands.map((h) => h.filter((c) => c.slice(1) === '11').length));
  await gst.locator('.df-bomb button', { hasText: /^J/ }).click();
  await Promise.all(pages.map((p) => waitFor(p, () => window.__s.last?.t === 'bomb', null, 8000)));
  await sleep(700);
  const V = await Promise.all(pages.map((p) => q(p, () => ({ st: JSON.stringify(window.__s), n: window.__s.hands.map((h) => h.length), j: window.__s.hands.flat().filter((c) => c.slice(1) === '11').length, hits: window.__s.last.hits, log: document.querySelector('.cc-log').textContent, me: window.__o.me, names: window.__o.names.map((n) => n.replace('🤖', '').trim()), opp: [...document.querySelectorAll('.cc-opp')].map((e) => [e.querySelector('.cc-opp-name').textContent, Number(e.querySelector('.cc-opp-count').textContent.replace(/\D/g, ''))]), mine: Number(document.querySelector('.cc-hand-head')?.textContent.match(/（(\d+)枚/)?.[1] ?? -1) }))));
  for (const [i, p] of pages.entries()) await shot(p, `bomber-${['host', 'guest', 'watch'][i]}`);
  ok('3 3台とも局面が同じで、J がだれの手札にも残っていない', V.every((v) => v.st === V[0].st && v.j === 0) && have.every((k) => k === 1), { have, j: V.map((v) => v.j) });
  ok('3 J を持っていた4人の枚数が1枚ずつ減る', V[0].n.every((n, k) => n === before[k] - have[k]), { before, after: V[0].n });
  const say = (v) => { const nm = (k) => (k === v.me ? 'あなた' : v.names[k]), g = V[1].me; return `${nm(g)}が 12ボンバー：J を指定（${v.hits.map(([k, n]) => `${nm(k)} ${n}枚`).join('・')}）`; };
  ok('4 3台とも「◯◯が 12ボンバー：J を指定（…）」と、だれが何枚捨てたかが出る', V.every((v) => v.log.startsWith(say(v)) && v.hits.length === 4), V.map((v) => [v.log, say(v)]));
  ok('5 画面に出ている枚数も、3台とも局面と合う', V.every((v) => v.opp.every(([name, n]) => n === v.n[v.names.indexOf(name)]) && (v.me < 0 || v.mine === v.n[v.me])) && V.map((v) => v.opp.length).join() === '3,3,4', V.map((v) => [v.opp, v.mine, v.n]));
  await quit(w);
  const gone = await Promise.all([host, gst].map((p) => waitFor(p, () => !document.querySelector('#status .watch'), null, 8000)));
  ok('6 観戦の人が部屋を出ると、2人の画面から消える', gone.every(Boolean), [await watchText(host), await watchText(gst)]);
  await shot(host, 'bomber-gone');
  return { before, after: V[0].n, log: V.map((v) => v.log) };
}

/* ---------- 暗い色の組の帯と棒 ---------- */
const darkSee = ({ host, ok, sleep, shot }, out) => {
  // 字の色（計算後の色）と、字を消して撮った地の色の差。bars は棒・帯の色と、その溝・まわりの地の色の差
  const LUM = (v) => { const a = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const ratio = (a, b) => { const [x, y] = [LUM(a), LUM(b)].sort((m, n) => n - m); return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100; };
  const measure = async (p, sel, bars) => {
    const L = await q(p, ({ sel, bars }) => {
      const rg = document.createRange(), px = (c) => { const g = new OffscreenCanvas(1, 1).getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const T = [];
      for (const e of document.querySelectorAll(sel)) for (const n of e.childNodes) { const t = n.nodeType === 3 ? n.data.replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').trim() : ''; if (!t) continue; rg.selectNodeContents(n); const c = [...rg.getClientRects()].find((c) => c.width > 2); if (c) T.push({ t: `${e.className || e.tagName}「${t.slice(0, 14)}」`, c: px(getComputedStyle(e).color), r: [c.left, c.top, c.width, c.height] }); }
      const B = bars.flatMap(([k, a, b]) => [...document.querySelectorAll(a)].map((e) => { const r = e.getBoundingClientRect(), f = (b ? e.closest(b) : e).getBoundingClientRect(); return { k, r: [r.left, r.top, r.width, r.height], f: [f.left, f.top, f.width, f.height] }; })); // f = 溝
      return { T, B };
    }, { sel, bars });
    await q(p, (sel) => { const st = document.createElement('style'); st.id = 'no-ink'; st.textContent = `${sel} { color: transparent !important; text-shadow: none !important; }`; document.head.append(st); }, sel);
    const b64 = (await p.screenshot({ scale: 'css', animations: 'disabled' })).toString('base64');
    await q(p, () => document.getElementById('no-ink').remove());
    const at = (list) => q(p, async ({ b64, list }) => { const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()), g = new OffscreenCanvas(im.width, im.height).getContext('2d'); g.drawImage(im, 0, 0); return list.map(([x, y, w, h]) => { const d = g.getImageData(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) s[k] += d[i + k]; return s.map((v) => v / (d.length / 4)); }); }, { b64, list });
    const bg = await at(L.T.map((x) => x.r)), fill = await at(L.B.map((x) => [x.r[0] + 2, x.r[1] + 2, Math.max(1, x.r[2] - 4), Math.max(1, x.r[3] - 4)])), ditch = await at(L.B.map((x) => [x.f[0] + x.f[2] - 4, x.f[1] + 2, 2, Math.max(1, x.f[3] - 4)])), ground = await at(L.B.map((x) => [x.f[0] + x.f[2] - 4, x.f[1] + x.f[3] + 2, 2, 2]));
    return { 字: L.T.map((x, i) => [x.t, ratio(x.c, bg[i])]), 棒: L.B.map((x, i) => [x.k, x.r[2] > 3 ? ratio(fill[i], ditch[i]) : null, x.r[2] > 3 ? ratio(fill[i], ground[i]) : null, Math.round(x.r[2])]) };
  };
  const see = async (name, at, sel, bars, p = host) => { // at = 画面のまん中に置く物
    for (const sk of ['yoru', 'sumi', 'hoshi']) {
      await q(p, ([sk, at]) => { document.documentElement.dataset.skin = sk; document.querySelector(at).scrollIntoView({ block: 'center' }); }, [sk, at]);
      await sleep(350);
      const v = (out[`${name} ${sk}`] = await measure(p, sel, bars));
      ok(`1 ${name}・${sk}: 字と地の明るさの差が2以上`, v.字.length > 0 && v.字.every(([, x]) => x >= 2), v.字);
      if (bars.length) ok(`2 ${name}・${sk}: 伸びた棒が、溝とも地とも見分けられる（差 1.5 以上）`, v.棒.every(([, a, b, w]) => w <= 3 || (a >= 1.5 && b >= 1.5)) && v.棒.some(([, , , w]) => w > 3), v.棒);
      await shot(p, `dark-${name}-${sk}`);
    }
    await q(p, () => { delete document.documentElement.dataset.skin; });
  };
  return see;
};
async function darkBands(ctx) {
  const { host, pages, ok, sleep } = ctx, out = {}, see = darkSee(ctx, out);
  await q(host, () => {
    localStorage.setItem('bg-view', JSON.stringify({ goal: true }));
    localStorage.setItem('bg-records', JSON.stringify({ played: 5, hwins: 0, best: {}, cpus: {}, games: {}, days: [], recent: [], seen: [] }));
  });
  await host.reload();
  await host.waitForSelector('#dock button:has-text("始める")');
  for (const p of pages) await grabState(p, 'tictactoe');
  const play = async () => {
    await begin(ctx);
    const end = Date.now() + 25000;
    while (Date.now() < end && !(await q(host, () => !!document.querySelector('.again-box, #dock .again-ok')))) {
      for (const p of pages) await q(p, () => { const s = window.__s, o = window.__o; if (!o?.canMove) return; const i = s.board.findIndex((v) => v === null || v === undefined || v === -1); if (i >= 0) o.onMove(i); });
      await sleep(250);
    }
    await sleep(1500);
    await waitFor(host, () => !document.querySelector('.get-pop, .toast-it'), null, 9000); // 下に出る札とお知らせが消えてから測る
  };
  await play();
  ok('前提: 結果に「次の色」までの帯が出る', await waitFor(host, () => /次の色「.+」まで あと \d+局/.test(document.querySelector('.goal-band')?.textContent ?? ''), null, 8000), await q(host, () => document.querySelector('.goal-band')?.textContent ?? null));
  await see('次の色', '.goal-band', '.goal-band .goal-text, .goal-band b', [['帯', '.goal-band .goal-track i', '.goal-track']]);
  await host.click('#dock button[aria-label="待合室へ"]');
  await host.waitForSelector('.lobby-history');
  await sleep(600);
  await play();
  await host.click('#dock button[aria-label="待合室へ"]');
  await host.waitForSelector('.lobby-tally');
  await q(host, () => { for (const d of document.querySelectorAll('details.lobby-history')) if (!d.open) d.querySelector('summary').click(); });
  await sleep(1400);
  await host.locator('.hist-card').last().click();
  await sleep(500);
  await see('対局の札', '.hist-pop', '.hist-strip .hist-n, .hist-strip .hist-win, .hist-pop b, .hist-pop span', []);
  await host.addStyleTag({ content: '.tally-track i { width: 50% !important; transition: none !important; }' }); // 2人とも1勝で棒が溝いっぱいなので、溝も見えるように縮める
  await see('成績表の棒', '.tally-bars', '.tally-row b, .tally-row .tally-n', [['棒', '.tally-track i', '.tally-track']]);
  console.log('      ' + Object.entries(out).map(([k, v]) => `${k}: 字 ${Math.min(...v.字.map(([, x]) => x))}〜${v.棒.length ? `・棒 ${v.棒.filter((b) => b[3] > 3).map((b) => b.slice(1, 3).join('/')).join(' ')}` : ''}`).join(' ／ '));
  return out;
}
// ホストの合図が途切れたときの帯（ゲストの画面）
async function darkWait(ctx) {
  const { host, guests: [gst], pages, ok, sleep } = ctx, out = {}, see = darkSee(ctx, out);
  for (const p of pages) await grabState(p, 'tictactoe');
  await begin(ctx);
  await waitFor(gst, () => !!window.__o, null, 8000);
  await sleep(1500);
  await q(host, () => { WebSocket.prototype.send = () => {}; });
  ok('前提: ホストの送る通信が止まると、ゲストの画面に「ホスト（ホスト）の通信を待っています」の帯が出る', await waitFor(gst, () => /^⏳ホスト（ホスト）の通信を待っています\d+秒$/.test(document.querySelector('#host-wait:not([hidden])')?.textContent ?? ''), null, 25000), await q(gst, () => document.querySelector('#host-wait')?.textContent ?? null));
  await see('通信を待つ帯', '#host-wait', '#host-wait .host-wait-text, #host-wait .host-wait-sec', [], gst);
  return out;
}

/* ---------- 全部のゲームの見出しと一言の折り返し ---------- */
// 見出し・一言・記録の行は、空白・句読点・かっこの所だけで折れる（style.css の keep-all）。切れ目の無い所が1行より長い文だけが、言葉の途中で折れる。
// 出た文を全部拾い、切れ目の無いいちばん長い所の幅が置き場所に入るかを見る。部屋は中継サーバーの代わり（同じ入れ物の中だけで配る）で作り、画面の時計を早送りする（unverified-1226-u6.mjs の tour と同じやり方）
const FAKE_MQTT = `window.mqtt = { connect() { const ls = {}, bc = new BroadcastChannel('g2'); let topic = null, open = true; const emit = (e, ...a) => (ls[e] || []).forEach((f) => f(...a));
  const c = { on(e, f) { (ls[e] = ls[e] || []).push(f); return c; }, subscribe(t, o, cb) { topic = t; setTimeout(() => cb && cb(null), 5); }, publish(t, p) { if (!open) return; bc.postMessage([t, p]); setTimeout(() => { if (open && t === topic) emit('message', t, p); }, 15); }, end() { open = false; bc.close(); }, stream: { destroy() {} } };
  bc.onmessage = (e) => { if (open && e.data[0] === topic) emit('message', e.data[0], e.data[1]); };
  setTimeout(() => emit('connect'), 10); return c; } };`;
// 同じ入れ物の別のタブを、別の端末に見せる（覚えをそのタブだけの物に替える）
const OWN_STORE = () => { const m = new Map(); Object.defineProperty(window, 'localStorage', { value: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } }); };
// 早く決着する設定: 回数・時間などはいちばん小さい値（0＝決めない は除く）
const QUICK = { mahjong: ['length=one'], daruma: ['length=short'], yacht: ['short=true'], nanpure: ['size=6', 'clue=false'], slide: ['size=3'], jigsaw: ['size=3'], tsunagi: ['size=5'], memory: ['size=24'], poker: ['end=hands', 'hands=5'], mancala: ['pits=4', 'stones=3'], kaisen: ['size=8'], colors: ['deal=5'], beach: ['mode=count'], kachikan: ['lives=1'] };
const quick = (id) => [...(QUICK[id] ?? []), ...(GAMES[id].settings ?? []).filter((x) => x.choices && ['rounds', 'time', 'points', 'laps', 'frames', 'holes', 'limit'].includes(x.key)).map((x) => [x.key, Math.min(...x.choices.map(([v]) => v).filter((v) => typeof v === 'number' && v > 0))]).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => `${k}=${v}`)];
const NAME10 = 'いちばんながいなまえ';
// ALT=<n>: 残りの設定を、最初の値の n つ先の値にし、CPU を 2n 体足す（設定を変えたとき・人が多いときだけ出る文を見る）
const ALT = Number(process.env.ALT ?? 0);
const other = (id) => { const has = quick(id).map((x) => x.split('=')[0]); return (GAMES[id].settings ?? []).filter((x) => ALT && !has.includes(x.key)).map((x) => { const v = x.choices?.map(([v]) => v); return `${x.key}=${v ? v[(v.indexOf(x.def) + ALT) % v.length] : !x.def}`; }); };
const COLLECT = (LONG) => {
  const seen = (window.__lines = {});
  const look = () => {
    for (const e of document.querySelectorAll('#status .status-main, #status .status-sub, #board .cc-log')) {
      const t = e.textContent.replace(/\s+/g, ' ').trim(), k = `${[...e.classList][0]}｜${t}`;
      if (!t || seen[k] || !e.clientWidth) continue;
      const c = e.cloneNode(true);
      c.style.cssText += ';position:absolute;visibility:hidden;width:min-content;min-width:0;max-width:none;overflow-wrap:normal;animation:none';
      e.parentElement.append(c);
      const need = (font) => { c.style.fontFamily = font; return Math.round(c.getBoundingClientRect().width); }, now = [need(''), need('Meiryo')]; // いまの字体・かなの広い字体で要る幅
      for (const n of c.querySelectorAll('cpu-n')) n.replaceWith(LONG); // CPU の顔の絵の前では折れるので、人の名前（字だけ）に替えて測る
      c.normalize();
      const names = (window.__o?.names ?? []).map((x) => String(x).replace('🤖', '').trim()).filter((x) => x && x !== LONG), w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) for (const x of names) if (n.data.includes(x)) n.data = n.data.replaceAll(x, LONG);
      seen[k] = { now, long: [need(''), need('Meiryo')], room: e.clientWidth }; // long = CPU も、付けられる一番長い名前（10文字）の人にしたとき
      c.remove();
    }
  };
  const mo = new MutationObserver(() => { mo.disconnect(); look(); watch(); });
  const watch = () => { for (const id of ['status', 'board']) mo.observe(document.getElementById(id), { childList: true, subtree: true, characterData: true }); };
  look(); watch();
};
async function lines(ctx, ids) {
  const { ok, timeLeft, overTime, errs, base } = ctx, br = ctx.host.context().browser(), { ownerKey, storeKey } = ownerMark(), queue = [...ids], res = {};
  const one = async (id) => {
    const t0 = Date.now(), cx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', reducedMotion: 'reduce' });
    try {
      await cx.route(/mqtt(\.min)?\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_MQTT }));
      await cx.addInitScript(([k, v]) => { try { localStorage.setItem(k, v); } catch { /* about:blank */ } }, [storeKey, ownerKey]);
      const pages = [];
      const open = async (url, own) => {
        const p = await cx.newPage();
        await p.addInitScript((a) => { Math.random = () => { a = (a + 0x6D2B79F5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }, SEED * 1000 + pages.length); // ページごとに違う種（同じだと id が重なる）
        p.setDefaultTimeout(15000);
        p.on('pageerror', (e) => errs.push(`${id}: ${String(e.message).slice(0, 200)}`));
        await p.clock.install();
        if (own) await p.addInitScript(OWN_STORE);
        await p.goto(url);
        return p;
      };
      const enter = async (p, name) => { await p.fill('#ask-name', name); await p.press('#ask-name', 'Enter'); };
      const p = await open(base);
      pages.push(p);
      await p.click(`.game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`);
      await p.click('button:has-text("部屋を作る")');
      await enter(p, NAME10);
      await p.waitForSelector('#dock button:has-text("始める")');
      for (const r of ruleEvals(id, quick(id))) await p.evaluate(r.eval);
      for (const r of ruleEvals(id, other(id))) await p.evaluate(r.eval).catch(() => {}); // ほかの設定しだいで欄が無くなる物は、そのまま
      for (let i = 0; i < ALT * 2; i++) await q(p, () => document.querySelector('[data-keep="cpu-plus"]:not([disabled])')?.click()); // ほかの人どうしの文も出るように、CPU を増やす
      await grabState(p, id);
      await p.clock.runFor(600);
      const can = () => p.locator('#dock button:has-text("始める"):not([disabled])').count();
      while (!(await can()) && pages.length < 4) { // 1人では始められないゲームは、友だちを足す
        const x = await open(`${base}?room=${new URL(p.url()).searchParams.get('room')}`, true);
        pages.push(x);
        await enter(x, ['つぎにながいなまえだ', 'さんばんめのなまえよ', 'よんばんめのなまえさ'][pages.length - 2]);
        await x.click('#dock button:has-text("準備OK")');
        await grabState(x, id);
        for (let i = 0; i < 6 && !(await can()); i++) for (const y of pages) await y.clock.runFor(400);
      }
      await p.click('#dock button:has-text("始める"):not([disabled])');
      for (const x of pages) await q(x, COLLECT, NAME10);
      let over = false;
      const end = Date.now() + Math.min(IDS ? 60000 : 20000, timeLeft() - 9000);
      for (let i = 0; !over && Date.now() < end; i++) for (const x of pages) {
        over = await q(x, () => { const s = window.__s, o = window.__o, G = window.__G; if (!s) return false; if (G.result?.(s)) return true; if (!o?.canMove || !G.cpu) return false; let m = null; try { m = G.cpu(s, o.me, { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) }); } catch { /* 人の席では考えられない場面 */ } if (m !== null && m !== undefined) o.onMove(m); return false; }) || over;
        if (pages.length > 1 && i > 20) await x.clock.fastForward(3000); else await x.clock.runFor(700); // 人だけのゲームは、だれも答えずに時間切れで進める
      }
      if (over) for (const x of pages) await x.clock.runFor(4000);
      return { over, L: Object.assign({}, ...(await Promise.all(pages.map((x) => q(x, () => window.__lines))))) };
    } catch (e) { return { note: '止まった: ' + String(e.message).split('\n')[0].slice(0, 140) }; } finally { await cx.close().catch(() => {}); console.log(`      ${id} ${Math.round((Date.now() - t0) / 1000)}秒`); }
  };
  await Promise.all([0, 1, 2].map(async () => { while (queue.length && timeLeft() > 20000) { const id = queue.shift(); res[id] = await one(id); } }));
  const bad = [], long = [];
  let n = 0;
  for (const [id, r] of Object.entries(res)) for (const [k, v] of Object.entries(r.L ?? {})) { n++; if (Math.max(...v.now) > v.room) bad.push(`${id}｜${k}｜${v.now.join('/')} > ${v.room}`); else if (Math.max(...v.long) > v.room) long.push(`${id}｜${k}｜${v.long.join('/')} > ${v.room}`); }
  const note = Object.entries(res).filter(([, r]) => r.note || !r.over).map(([id, r]) => `${id}: ${r.note ?? '決着の前まで'}`);
  console.log(`      見た ${Object.keys(res).length}本・文 ${n}・決着まで ${Object.values(res).filter((r) => r.over).length}本${note.length ? '／' + note.join('・') : ''}${queue.length ? '／時間切れで見ていない: ' + queue.join(',') : ''}`);
  ok('1 見出し・一言・記録の行が、言葉の途中で折れない（かなの広い字体でも）', !bad.length, bad);
  ok('2 名前が10文字でも折れない', !long.length, long);
  ok('前提: 文を拾えた', n > 0 || !ids.length, n);
  if (queue.length) overTime('残り ' + queue.join(','));
  return { n, left: queue, texts: Object.fromEntries(Object.entries(res).map(([id, r]) => [id, Object.keys(r.L ?? {})])) };
}
async function linesMade({ host, ok }) {
  await q(host, COLLECT, NAME10);
  const L = await q(host, async () => {
    const { GAMES: G } = await import(new URL('js/games/index.js', location.href).href), st = document.getElementById('status');
    const T = [
      G.bowling.phaseText({ pl: [{ done: true }] }, 0), G.golf.phaseText({ pl: [{ done: true }] }, 0), G.blackjack.phaseText({ phase: 'bet', wager: [10, null], round: 0, rounds: 5 }, 0),
      G.nim.resultText({ loser: 0 }, 0), G.wordwolf.phaseText({ phase: 'guess', accused: 1 }, 0),
    ];
    for (const t of T) { st.innerHTML = `<div class="status-main">${t}</div>`; await new Promise((f) => setTimeout(f, 60)); }
    return window.__lines;
  });
  const rows = Object.entries(L).map(([k, v]) => [k, ...v.now, v.room]);
  ok('前提: 5つの文を測れた', rows.length === 5, rows);
  ok('1 どれも、かなの広い字体でも言葉の途中で折れない', rows.every(([, a, b, w]) => Math.max(a, b) <= w), rows);
  return rows;
}
