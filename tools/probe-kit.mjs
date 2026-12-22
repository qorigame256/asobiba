// play-two.mjs の --script に書く確かめの台本の、共通の部品（2026-12-12。日付ごとの台本 tools/probes/unverified-1209a〜1211d.mjs が
// 毎回作り直していた部品を1つにした。作り直すたびに書き誤り・待ち方の誤りで流し直しになっていたため）。
//
// ■ 新しい台本を書く前に「見るだけ」で1回流す（CLAUDE.md の決まり）: このファイルをそのまま --script に渡すと、確かめずに中身を書き出すだけの台本になる。
//     node tools/play-two.mjs <ゲーム> --no-start --script tools/probe-kit.mjs [--rule …]
//   部屋の全員の画面で、局面（render に渡る s）と描き方（o）の中身・盤と下の段の押せる部品と字・入れ物の class の数・上の知らせを書き出す。
//   LOOK_AT=<ミリ秒,…>（既定 3000）で、始めてから書き出す時刻をいくつも選べる。--no-start を付けないと最初の描き方に間に合わず、局面が拾えないことがある。
//
// ■ 確かめの台本の形（tools/run-checks.mjs でまとめて流す。1つずつなら play-two.mjs に PROBE_CHECK=<名前> を付けて直に流してもよい）:
//     import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';
//     export const checks = { 'aaa-two': { game: 'aaa', args: ['--rule', 'x=1'], max: 300 }, … };   // run-checks.mjs が読む。args は play-two.mjs の引数（--no-start は付けなくても付く）
//     export default kit({ 'aaa-two': aaaTwo, … });                                                // PROBE_CHECK の名前の関数を呼ぶ
//     async function aaaTwo(ctx) { const { host, guests, ok, timeLeft, overTime } = ctx; … ok('1 …', 条件, 書き出す値); return 値; }
//   ok(名前, 条件, 値) は「OK  名前」「NG  名前」を出す（NG のときだけ値を書き出す）。最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
//   ページの例外は全員の画面で数え、あれば「ページの例外が出ない」を NG にする（ctx.join で入れた人も数える）。
//   決着まで続ける繰り返しは while (timeLeft() > 0) で回し、抜けたあと決着していなければ overTime('決着まで') を呼ぶ。
//   「上限  決着まで」と出て、NG とは分けて数えられる（台本の上限で打ち切っただけで、ゲームが悪いとは限らないため）。
//   timeLeft() は run-checks.mjs が決めた上限（CHECK_LIMIT_S 秒）から、play-two.mjs が後始末に使う 20秒を引いた残り（ミリ秒）。直に流したときは --timeout が分からないので 150秒から数える。
import fs from 'node:fs';

export const q = (p, fn, arg) => p.evaluate(fn, arg);
// 条件が成り立つまで待つ（成り立てば true・時間切れなら false。投げない）
export const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);

// --no-start で開いた待合室で、仕掛け（grabState など）を入れてから始める。始めてから入れると最初の描き方に間に合わない
export const startGame = async ({ host, readyAll, sleep }) => {
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(600);
};

// ゲームの render を包んで、最後に描いた局面と描き方を window.__s・window.__o、ゲームを window.__G に置く。
// 手が届いたときの動き（main.js の replayLast）で前の局面を「何もしない onMove」で描くことがあるので、それは拾わない。
// 画面に出ない入れ物に描いたもの（2回押して置くの1回目の薄い絵。main.js の ghostOne）も拾わない（2026-12-22）
export const grabState = (p, id) => q(p, async (id) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const g = GAMES[id];
  if (!g) throw new Error(`ゲームが無い: ${id}`);
  window.__G = g;
  if (g.__grab) return;
  const orig = g.render;
  g.render = function (root, s, o) { if (root?.isConnected && !/^\(\) => \{\s*\}$/.test(String(o?.onMove))) { window.__s = s; window.__o = o; } return orig.apply(this, arguments); };
  g.__grab = true;
}, id);

// 決着の判子（main.js の .end-stamp）が出たら、字を window.__stamp、時刻を window.__stampAt に書き留める。始める前に入れる
export const armStamp = (p) => q(p, () => {
  window.__stamp = null;
  window.__stampAt = null;
  new MutationObserver((_, mo) => {
    const e = document.querySelector('.end-stamp');
    if (e) { window.__stamp = e.textContent; window.__stampAt = performance.now(); mo.disconnect(); }
  }).observe(document.body, { subtree: true, childList: true });
});
// 全員の画面で判子が出るまで待つ（画面ごとの true/false の並び）
export const waitStamp = (pages, ms = 15000) => Promise.all(pages.map((p) => waitFor(p, () => !!window.__stamp, null, ms)));

// 同じ画面のまま、ホームの「部屋に入る」から部屋コードで入り直す
export async function rejoinByCode(p, code) {
  await p.evaluate(() => { const b = document.getElementById('btn-join-open'); if (b && !b.hidden && !document.getElementById('join-fold').classList.contains('open')) b.click(); });
  await p.waitForTimeout(400);
  await p.click('#join-code');
  await p.keyboard.type(code);
  await p.waitForSelector('#ask-name', { timeout: 8000 });
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#screen-play:not([hidden])', { timeout: 10000 });
}

// 1つの画面の中身を書き出す（「見るだけ」の流しと、台本の途中で様子を見たいとき）
export async function look(p, label = '') {
  const v = await q(p, () => {
    const cut = (x, n) => { let t; try { t = JSON.stringify(x); } catch (e) { t = String(e); } return t && t.length > n ? t.slice(0, n) + '…' : t; };
    const s = window.__s, o = window.__o;
    const txt = (e) => (e.innerText || e.value || e.getAttribute('aria-label') || e.title || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    const parts = (sel) => [...document.querySelectorAll(`${sel} button, ${sel} input, ${sel} select, ${sel} textarea, ${sel} [data-i], ${sel} [role=button]`)]
      .filter((e) => e.offsetParent !== null).slice(0, 40)
      .map((e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}${e.disabled ? '[disabled]' : ''}「${txt(e)}」`);
    const cls = {};
    for (const e of document.querySelectorAll('#board *')) for (const c of e.classList) cls[c] = (cls[c] ?? 0) + 1;
    return {
      状態: s ? { 鍵: Object.keys(s), 中身: cut(s, 1500) } : '（window.__s が無い。grabState を始める前に入れたか）',
      描き方: o ? Object.fromEntries(Object.entries(o).map(([k, x]) => [k, typeof x === 'function' ? 'ƒ' : cut(x, 120)])) : null,
      上の知らせ: document.querySelector('#status')?.innerText.replace(/\s+/g, ' ').slice(0, 120) ?? null,
      判子: document.querySelector('.end-stamp')?.textContent ?? null,
      盤の部品: parts('#board'), 下の段: parts('#controls'), 大きなボタン: parts('#dock'),
      盤の中のclass: Object.entries(cls).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([c, n]) => `${c}×${n}`).join(' '),
      canvas: document.querySelectorAll('#board canvas').length,
    };
  });
  console.log(`---- 見るだけ ${label}`);
  for (const [k, x] of Object.entries(v)) console.log(`  ${k}: ${typeof x === 'string' ? x : JSON.stringify(x)}`);
  return v;
}

// 確かめの台本の入口を作る。T は { 名前: async (ctx) => 値 }。ctx は play-two.mjs の ctx に ok・errs・timeLeft・overTime・pages を足したもの
export function kit(T) {
  return async function (ctx0) {
    const name = process.env.PROBE_CHECK ?? '';
    const fn = T[name];
    if (!fn) throw new Error(`PROBE_CHECK が分からない: 「${name}」（${Object.keys(T).join(' ')}）`);
    const checks = {};
    const ok = (label, v, info) => {
      checks[label] = info === undefined ? !!v : [!!v, info];
      console.log(`${v ? 'OK' : 'NG'}  ${label}`);
      if (!v && info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1500));
      return !!v;
    };
    const over = [];
    const overTime = (label) => { over.push(label); console.log(`上限  ${label}（台本の上限 ${limitS} 秒で打ち切り）`); };
    const errs = [];
    const watchErr = (who, p) => p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
    watchErr('ホスト', ctx0.host);
    ctx0.guests.forEach((g, i) => watchErr(`ゲスト${i + 1}`, g));
    const join = async (who) => { const g = await ctx0.join(who); watchErr(who ?? `ゲスト${ctx0.guests.length}`, g); return g; };
    // 上限: play-two.mjs の --timeout（run-checks.mjs が CHECK_LIMIT_S にも入れる）から、ここまでに使った時間と後始末の 20秒を引く
    const limitS = Number(process.env.CHECK_LIMIT_S) || 150;
    const endAt = Date.now() + (limitS - process.uptime() - 20) * 1000;
    const timeLeft = () => endAt - Date.now();
    const ctx = { ...ctx0, join, ok, errs, watchErr, timeLeft, overTime, pages: [ctx0.host, ...ctx0.guests] };
    const info = await fn(ctx);
    ok('ページの例外が出ない', errs.length === 0, errs);
    const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
    if (bad.length) throw new Error('NG: ' + bad.join(' / '));
    if (over.length) throw new Error('上限: ' + over.join(' / '));
    return { checks, info };
  };
}

// --script にこのファイルを渡したとき: 見るだけ（上の「■ 新しい台本を書く前に」）
export default async function lookOnly(ctx) {
  const { host, guests, sleep } = ctx;
  const pages = [host, ...guests];
  const gid = ctx.game;
  const inLobby = await q(host, () => !!document.querySelector('#dock button') && [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('始める')));
  for (const p of pages) { await grabState(p, gid); await armStamp(p); }
  if (inLobby) await startGame(ctx);
  else console.log('（もう始まっていた。最初の局面は拾えていないことがある。--no-start を付けて流し直すと確実）');
  const at = (process.env.LOOK_AT ?? '3000').split(',').map(Number).filter((n) => n >= 0).sort((a, b) => a - b);
  const t0 = Date.now();
  const out = {};
  for (const ms of at) {
    await sleep(Math.max(0, ms - (Date.now() - t0)));
    for (const [i, p] of pages.entries()) out[`${ms}ms-${i ? 'ゲスト' + i : 'ホスト'}`] = await look(p, `${ms}ms・${i ? 'ゲスト' + i : 'ホスト'}`);
  }
  if (process.env.LOOK_JSON) fs.writeFileSync(process.env.LOOK_JSON, JSON.stringify(out, null, 1));
  return { game: gid, at };
}
