// 横向きのスマホで、絵と地図の遊び9本（人ごみさがし・道案内早押し・時計あわせ・てんびん当て・角度あわせ・コップのどれ？・水はかり・都道府県タッチ・かたち描き）の、問題・押す物・答え合わせに出る物が画面の中に収まるかの確かめ（2027-01-01）。
//   fit   … 667x375・734x342・844x390・568x320 の4人で、答える → 自分が答えたあと → 答え合わせ → 次の問題 → ページを手で頭へ戻したあとの答え合わせ。
//           全部が画面の中か・絵が画面の高さいっぱいか・押す物が 38px 以上か・字が切れたり重なったりしないか・答えてから答え合わせまでページが飛ばないか
//   crowd … 同じことを、10文字の名前の10人・字の大きさ「大きい」・夜の色・むずかしい設定・アプリ版の帯広告で見る。問題を40通りに変えて、いちばん背が高くなるときも画面に入るか
//   press … 押した所を絵の上の場所に直す5本（都道府県タッチ・角度あわせ・時計あわせ・かたち描き・人ごみさがし）を、縮んだ絵の端とまん中で本当に押し、決まった所とのずれを測る
//   same  … 縦向き（390x844・320x568）と PC（1280x800）で、直す前の版と、盤の中の全部の部品の四角・字の大きさ・色と、盤の絵が同じか
//           比べる相手は、コミットしてある版（HEAD）の app/（一時フォルダに取り出す。別の版なら環境変数 BEFORE=<コミット>、別のフォルダなら BEFORE_APP=<app のフォルダ>。git の無い写しで流すときは BEFORE_GIT=<git のあるフォルダ>）。
//           並べ方を変えたら、コミットの前に流す（コミットしたあとは、同じもの同士を比べるだけになる）
//   使い方: node tools/run-checks.mjs tools/probes/yoko-figures.mjs [fit crowd press same]
//     遊びを絞る: IDS="michi tenbin" ／ 大きさを絞る: SIZES="734x342" ／ 場面ごとの px を出す: PX=1 ／ 絵を残す: SHOTS=1（絵はログの「絵:」の所） ／ ほかの版を測る: APP=<app のフォルダ>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { ROOT, startServer } from '../play-common.mjs';

const BEFORE = process.env.BEFORE ?? 'HEAD';
const BASE = { game: 'nim', args: ['--guests', '0', '--cpus', '1', ...(process.env.APP ? ['--app', process.env.APP] : [])], max: 120 }; // 自分の番で止まる石取りの部屋に、ほかの遊びを描く（時間で進む遊びの部屋だと、描いた絵が作り直される）
export const checks = { fit: BASE, crowd: BASE, press: BASE, same: BASE };
export default kit({ fit, crowd, press, same });

const ALL = ['hitogomi', 'michi', 'tokei', 'tenbin', 'kakudo', 'cup', 'mizu', 'todofuken', 'katachi'];
const IDS = (process.env.IDS ?? ALL.join(' ')).split(' ');
const sizesOf = (def) => (process.env.SIZES ?? def).split(' ').map((v) => v.split('x').map(Number));
const LONG = Array.from({ length: 10 }, (_, i) => `なまえのながいひと${'一二三四五六七八九十'[i]}`); // 10文字

// 石取りの部屋を始めて、盤を借りる。時計は、止める（__fix）・進める（__ahead）ことができる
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
  window.__root = () => document.querySelector('#board > .kj-wrap') ?? document.getElementById('board');
  const flat = (e) => (getComputedStyle(e).display === 'contents' ? [...e.children].flatMap(flat) : [e]);
  window.__parts = () => [...window.__root().children].filter((e) => !e.matches('.cc-opps')).flatMap(flat).filter(window.__seen); // 名前の札は、上へ隠れていてよい
  document.head.insertAdjacentHTML('beforeend', '<style>*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;transition:none!important}</style>');
});
async function resize({ host, sleep }, [width, height], { big = false, ad = 0, skin = null } = {}) {
  await host.setViewportSize({ width, height });
  await q(host, ([b, a, k]) => { const d = document.documentElement; d.classList.toggle('big-text', b); d.style.setProperty('--ad-h', `${a}px`); if (k) d.dataset.skin = k; else delete d.dataset.skin; }, [big, ad, skin]);
  await sleep(150);
}

// 場面を作って描く（ページの中で動く）。答えは席と種だけで決めるので、どの版でも同じ場面になる。phase: open 答える・done 自分だけ答えた・shown 答え合わせ・end ふりかえり。
// turn: 何問目か ／ stay: 前に描いた所のまま、ページを頭へ戻さない ／ same: 全員が同じ（正しい）答え ／ early: 2人目だけ、ほかの人よりずっと早い ／ weighs: てんびんではかった回数 ／ quick: ページを送り終わるのを待たない
async function paintIn({ id, rules: over = {}, phase = 'open', n = 4, seed = 11, names = null, turn = 0, stay = false, same = false, early = false, weighs = 0, me = 0, quick = false }) {
  const at = (f) => import(new URL(`js/games/${f}.js`, location.href).href);
  const { GAMES } = await at('index'), { innerPoint } = await at('todofuken'), { animMs } = await at('cup');
  const G = GAMES[id], box = document.getElementById('board'), rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...over };
  const say = (s, p) => {
    const x = (s.qs ?? s.rs ?? [])[s.q], off = !same && p % 4 === 3, ms = early && p === 1 ? 300 : 3000 + p * 900; // 4人に1人は外す
    if (id === 'hitogomi') return { t: 'ans', q: s.q, c: off ? (x.target + 1) % x.people.length : x.target, ms };
    if (id === 'michi') return { t: 'ans', q: s.q, c: off ? (x.end + 1) % 36 : x.end, ms };
    if (id === 'tokei') return off ? null : { t: 'done', q: s.q, ms };
    if (id === 'tenbin') return { t: 'ans', q: s.q, b: off ? (x + 1) % s.size : x, w: 1 + (p % 2), ms };
    if (id === 'kakudo') return { t: 'ans', q: s.q, a: (x.t + (same ? 0 : [4, 352, 15, 330][p % 4])) % 360, ms };
    if (id === 'cup') return { t: 'ans', q: s.q, c: same ? x.ans : (x.ans + [0, 0, 1, 2][p % 4]) % x.cups, ms: 420 + p * 130 };
    if (id === 'mizu') return off ? null : { t: 'done', q: s.q, ops: x.path, ms: 9000 + p * 1300 };
    if (id === 'todofuken') { const [a, b] = innerPoint(x); return { t: 'tap', q: s.q, x: Math.max(0, Math.min(980, a + [0, 60, -90, 150][p % 4])), y: Math.max(20, Math.min(950, b + [0, 30, -70, 90][p % 4])), ms }; }
    return { t: 'draw', q: s.q, pts: [30, 30, 170, 30, 170 - p * 8, 170, 30, 170 - p * 6, 30, 34] };
  };
  const put = (s, m) => (m && G.apply(s, m)) || s;
  const referee = (s) => put(s, { p: -1, ...(G.referee(s)?.move ?? {}) });
  let s = G.init(n, seed, { rules });
  const everyone = () => {
    if (s.share) { while (s.win === null) s = put(s, { p: s.turnP, q: s.q, tn: s.tn, t: 'ans', b: s.qs[s.q] }); return; }
    for (let p = 0; p < n; p++) s = put(s, { p, ...say(s, p) });
  };
  for (let i = 0; i < 60 && !(s.phase === 'open' && s.q >= turn) && s.phase !== 'end'; i++) { if (s.phase === 'open') everyone(); s = referee(s); }
  for (let i = 0; i < weighs && s.share; i++) s = put(s, { p: s.turnP, q: s.q, tn: s.tn, t: 'weigh', L: [0, 1, 2, 3, 4, 5, 6, 7, 8].slice(0, s.size / 3), R: [9, 10, 11, 12, 13, 14, 15, 16, 17].map((v) => (s.size === 27 ? v : v - 5)).slice(0, s.size / 3) });
  if (phase === 'done') s = put(s, { p: me, ...say(s, me) });
  if (phase === 'shown' || phase === 'end') { everyone(); s = referee(s); }
  for (let i = 0; i < 60 && phase === 'end' && s.phase !== 'end'; i++) { if (s.phase === 'open') everyone(); s = referee(s); }
  if (!stay) scrollTo(0, 0);
  window.__sent = null;
  const o = { cpu: [], sub: [], away: [], watching: false, ...window.__o, rules, hidden: [], canMove: true, me, fresh: false, stream: () => 0, onMove: (m) => { window.__sent = m; },
    names: names ?? Array.from({ length: n }, (_, i) => (i ? `友だち${i}` : 'ホスト')) };
  document.getElementById('screen-play').dataset.game = id; // 盤の幅は遊びごとの決まり（style.css の [data-game]）
  const draw = () => G.render(box, s, o), frames = () => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 30))); });
  draw();
  if (id === 'cup' && phase === 'open') { await frames(); if (window.__fix === null) window.__ahead += animMs(s.rs[s.q]) + 50; else window.__fix += animMs(s.rs[s.q]) + 50; draw(); } // まざり終わって、選べる所まで進める（ページを送るのは、まざり始めに描いたときの1回）
  if (!quick) await frames(); // ページを送る（描いて2コマあと）のが終わるまで。決まった時間で待つと、PC が混んでいるときに送る前を測る
  window.__redraw = draw;
  return s.phase;
}
const paint = (p, a) => q(p, paintIn, a);

// いまの画面を測る。low = 帯広告を除いた、見える高さ
const look = (p, ad = 0) => q(p, (ad) => {
  const root = window.__root(), low = innerHeight - ad, seen = window.__seen, parts = window.__parts(), r = (e) => e.getBoundingClientRect();
  const cls = (e) => `${(e.getAttribute('class') ?? e.tagName).split(' ').filter((c) => !['kj-sub', 'btn', 'secondary'].includes(c))[0] ?? 'kj-sub'}「${(e.textContent ?? '').replace(/\s+/g, '').slice(0, 10)}」`;
  const px = (b) => [Math.round(b.top), Math.round(b.bottom)], outside = (b) => b.top < -1 || b.bottom > low + 1 || b.left < -1 || b.right > innerWidth + 1;
  // 字: 絵（svg・コップの台・入れ物）の中と名前の札を除いた、字を持つ部品ごとの四角
  const words = [...root.querySelectorAll('*')].filter((e) => !e.closest('svg, .cc-opps, .cp-stage, .wq-jar') && seen(e) && [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim())).map((e) => {
    const g = document.createRange(), t = [...e.childNodes].filter((c) => c.nodeType === 3 && c.data.trim());
    g.setStartBefore(t[0]); g.setEndAfter(t.at(-1));
    // 「…」で切る作りの字（かたち描きの名前・速さの線）は、見えている箱の中だけを数える
    const c = e.closest('.kt-mini b, .sl-nm'), k = c && getComputedStyle(c).overflow !== 'visible' ? r(c) : null;
    return { e, l: [...g.getClientRects()].map((b) => (k ? { left: Math.max(b.left, k.left), right: Math.min(b.right, k.right), top: Math.max(b.top, k.top), bottom: Math.min(b.bottom, k.bottom), width: Math.min(b.right, k.right) - Math.max(b.left, k.left) } : b)).filter((b) => b.width > 1) };
  });
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
  const over = [], cut = [];
  words.forEach((w, i) => {
    for (const v of words.slice(i + 1)) if (!w.e.contains(v.e) && !v.e.contains(w.e) && w.l.some((a) => v.l.some((b) => hit(a, b)))) over.push(`${cls(w.e)}×${cls(v.e)}`);
    const b = r(w.e.closest('button, .cp-who, .kt-mini') ?? w.e);
    if (w.e.matches('.sl-nm')) return; // 速さの線の長い名前は、もとから「…」で切る
    if (w.e.scrollWidth > w.e.clientWidth + 1 && getComputedStyle(w.e).overflow !== 'visible') cut.push(cls(w.e));
    else if (w.l.some((a) => a.left < b.left - 1 || a.right > b.right + 1)) cut.push(cls(w.e));
  });
  const pic = [...root.querySelectorAll('svg, .mch-map, .cp-stage, .wq-row')].filter((e) => !e.closest('.cc-opps, .cp-who, .kt-sample, .kt-mini'))[0], fig = pic && r(pic), rest = parts.filter((e) => !e.querySelector('svg.tb-scale') && !e.matches('svg, .mch-map, .cp-stage, .wq-row, .tk-box, .tb-tray')).map(r);
  const names = [...root.querySelectorAll('.cp-who, .kt-mini, .tf-who > span')].map(r);
  const onPic = words.filter((w) => pic && !pic.contains(w.e) && w.l.some((a) => Math.min(a.right, fig.right) - Math.max(a.left, fig.left) > 0.5 && Math.min(a.bottom, fig.bottom) - Math.max(a.top, fig.top) > 4)).map((w) => cls(w.e));
  // 速さの線で、広い画面の長さ（9em）なら秒まで出る名前が、途中で切れている
  const early = [...root.querySelectorAll('.sl-nm')].filter((e) => { const g = document.createRange(); g.selectNodeContents(e); const w = g.getBoundingClientRect().width; return w > r(e).width + 0.1 && w <= 9 * parseFloat(getComputedStyle(e).fontSize); }).map(cls);
  const btn = [...root.querySelectorAll('button')].filter((e) => seen(e) && !e.matches('.cp-cup')).map((e) => r(e).height), man = [...root.querySelectorAll('.hg-hit')].map((e) => r(e).height);
  return {
    絵: fig && px(fig), 絵の幅: fig ? Math.round(fig.width) : 0, 札の列の幅: Math.round((r(root.querySelector(':scope > .cc-opps')).width / r(root).width) * 100), 見える名前: [names.filter((b) => b.bottom <= low + 1 && b.top >= -1).length, names.length], ほか: rest.length ? [Math.round(Math.min(...rest.map((b) => b.top))), Math.round(Math.max(...rest.map((b) => b.bottom)))] : null, 押す物の高さ: btn.length + man.length ? Math.round(Math.min(...btn, ...man) * 10) / 10 : null, 送り: Math.round(scrollY),
    名前のすき間: Math.round(Math.max(0, ...[...root.querySelectorAll('.cp-col')].flatMap((c) => [...c.children].map((e, i, l) => r(e).top - (i ? r(l[i - 1]).bottom : r(c).top))))), 外: [...parts.filter((e) => outside(r(e))).map((e) => `${cls(e)}${px(r(e)).join('-')}`), ...words.filter((w) => w.l.some(outside)).map((w) => `字 ${cls(w.e)}${px(w.l.find(outside)).join('-')}`)].slice(0, 6), 重なり: over.slice(0, 5), 重なりの数: over.length, 絵にかかる字: onPic.slice(0, 5), 秒の切れ: early.slice(0, 5), 切れ: cut.slice(0, 5), 横のはみ出し: document.documentElement.scrollWidth - innerWidth,
  };
}, ad);
const wrong = (v) => v.絵の幅 < 150 || v.札の列の幅 < 95 || v.名前のすき間 > 6 || v.外.length > 0 || v.重なりの数 > 0 || v.絵にかかる字.length > 0 || v.秒の切れ.length > 0 || v.切れ.length > 0 || v.横のはみ出し > 0 || (v.押す物の高さ !== null && v.押す物の高さ < 38);
const say = (what, v) => { if (process.env.PX) console.log(`      ${what} ${JSON.stringify(v)}`); };

async function fit(ctx) {
  const { host, ok, shot } = ctx; await begin(ctx);
  for (const size of sizesOf('667x375 734x342 844x390 568x320')) {
    await resize(ctx, size);
    for (const [i, id] of IDS.entries()) {
      const bad = [], seed = 20 + i * 7 + size[1], name = `${id}（${size.join('x')}）`;
      const scroll = [];
      for (const [k, [phase, turn, stay]] of [['open', 0, false], ['done', 0, true], ['shown', 0, true], ['open', 1, true], ['shown', 1, false]].entries()) {
        await paint(host, { id, phase, turn, stay, seed });
        const v = await look(host), at = ['答える', '答えたあと', '答え合わせ', '次の問題', '頭へ戻したあとの答え合わせ'][k];
        scroll.push(v.送り);
        say(`${name} ${at}`, v);
        const big = ['tenbin', 'mizu'].includes(id) || v.絵の幅 > size[0] * 0.49 || v.絵の幅 > 415 || (v.絵 && v.絵[1] - v.絵[0] > (size[1] - 12 - (id === 'michi' ? 18 : 0)) * 0.97); // 絵は、画面の半分の幅か、画面の高さ（道案内は上の「北↑」を引く）か、上限の 420px まで大きく
        if (wrong(v) || !big) bad.push({ 場面: at, 絵が大きい: big, ...v });
        if (process.env.SHOTS && (k === 0 || k === 2)) await shot(host, `${id}-${size[0]}-${phase}`, { full: false });
      }
      ok(`全部が画面の中で、絵は大きく、押す物は 38px 以上、字が切れず重ならない: ${name}`, !bad.length, bad);
      ok(`答えてから答え合わせまで、ページが飛ばない: ${name}`, Math.max(...scroll.slice(0, 3)) - Math.min(...scroll.slice(0, 3)) <= 2, scroll);
    }
    // 送るのは場面ごとに1回だけ: 人が送った所は、ほかの人の答えで描き直されても引き戻さない
    await paint(host, { id: 'michi', seed: 900 + size[1] });
    const back = await q(host, async () => { const a = scrollY; scrollBy(0, -120); const b = scrollY; window.__redraw(); await new Promise((r) => { setTimeout(r, 400); }); return [a, b, scrollY].map(Math.round); });
    ok(`人が送った所を、描き直しで引き戻さない（${size.join('x')}）`, back[0] > 100 && back[1] === back[2], back);
  }
}

// 中身がいちばん多くなる設定
const HARD = { hitogomi: { level: 'hard', neg: 'on' }, michi: { level: 'hard' }, tokei: { say: 'mix', calc: true }, tenbin: { size: 27 }, kakudo: { level: 'hard' }, cup: { level: 'hard' }, mizu: { level: 'hard' }, todofuken: { capital: 'city' }, katachi: { shapes: 'more' } };
const CPUS = ['ホスト', ...['ロボたろう', 'ポンコツ号', 'カラクリ', 'ギア助', 'メカ吉', 'ネジ子', 'プログラ', 'ちびロボ', 'デンデン'].map((v) => `🤖${v}`)];
// いろいろな問題（40通り）で、いちばん上の部品からいちばん下の部品までが、いちばん高くなったとき
const tallest = (p, a) => q(p, async ([src, a]) => {
  const f = (0, eval)(`(${src})`); let most = [0];
  for (let seed = 1; seed <= 40; seed++) for (const phase of ['open', 'shown']) {
    await f({ ...a, seed, phase, quick: true });
    const b = window.__parts().map((e) => e.getBoundingClientRect()), h = Math.round(Math.max(...b.map((x) => x.bottom)) - Math.min(...b.map((x) => x.top)));
    if (h > most[0]) most = [h, seed, phase];
  }
  return most;
}, [paintIn.toString(), a]);
async function crowd(ctx) {
  const { host, ok, shot } = ctx; await begin(ctx);
  const cases = [
    ['10文字の名前の10人・夜の色', { n: 10, names: LONG }, { skin: 'yoru' }],
    ['10文字の名前の10人・むずかしい設定・大きい字', { n: 10, names: LONG, hard: true }, { big: true }],
    ['5人・むずかしい設定・帯広告 50px', { n: 5, names: ['ホスト', 'ロボたろう', 'ポンコツ号', 'カラクリ', '東京都庁前駅A'], hard: true }, { ad: 50 }], // 5人目は、速さの線で、人数が少ないときの幅（9em）なら秒まで出て、多いときの幅（8.3em）では切れる長さ
    ['ふつうの長さの名前の10人', { n: 10, names: CPUS }, {}],
  ];
  for (const size of sizesOf('667x375 734x342')) {
    for (const [c, [label, a, look0]] of cases.entries()) {
      await resize(ctx, size, look0);
      for (const [i, id] of IDS.entries()) {
        for (const mode of id === 'tenbin' && a.hard ? ['solo', 'share'] : id === 'cup' ? ['ばらばら', '全員が同じコップ', 'コップ3個で全員が同じ'] : [null]) {
          const bad = [], seed = 300 + c * 50 + i * 7 + size[1], rules = a.hard ? { ...HARD[id], ...(id === 'tenbin' && { mode }) } : {};
          const one = !!mode?.includes('同じ'), crush = one && a.names === LONG; // 10文字の名前の10人が1つの列に並ぶと入りきらない。正解（台）と、上から7人の名前までは見せる
          for (const phase of ['open', 'shown']) {
            await paint(host, { id, phase, stay: phase === 'shown', seed, n: a.n, names: a.names, rules, turn: id !== 'cup' ? 1 : mode === 'コップ3個で全員が同じ' ? 0 : 4, same: one, weighs: 3 });
            if (mode === 'solo' && phase === 'open' && a.names === LONG) await weigh3(host);
            const v = await look(host, look0.ad ?? 0), at = phase === 'open' ? '答える' : '答え合わせ';
            say(`${id}${mode ? ` ${mode}` : ''}（${size.join('x')}・${label}） ${at}`, v);
            if (crush && phase === 'shown' ? v.絵[0] < -1 || v.見える名前[0] < 7 || v.重なりの数 || v.切れ.length : wrong(v)) bad.push({ 場面: at, ...v });
            if (process.env.SHOTS) await shot(host, `${id}${id === 'cup' ? (mode === 'ばらばら' ? '' : 'same') : mode ?? ''}-${size[0]}-c${c}-${phase}`);
          }
          ok(`${label}でも崩れない: ${id}${mode ? ` ${mode}` : ''}（${size.join('x')}）`, !bad.length, bad);
        }
      }
    }
    await resize(ctx, size);
    for (const [i, id] of IDS.filter((v) => ['hitogomi', 'michi'].includes(v)).entries()) { // 名前が線の左の端へ寄る
      await paint(host, { id, phase: 'shown', n: 6, names: LONG, seed: 600 + i * 7 + size[1], early: true });
      const v = await look(host); say(`${id}（${size.join('x')}・1人だけずっと早い）`, v);
      ok(`1人だけずっと早くても、速さの線の名前が絵にかからない: ${id}（${size.join('x')}）`, !wrong(v), v);
    }
    const room = size[1] - 5; // 上に 4px あけて送るので
    for (const id of IDS.filter((v) => v !== 'cup')) {
      const most = await tallest(host, { id, n: 10, names: LONG, rules: HARD[id] });
      ok(`どの問題でも、上から下までが画面に入る: ${id}（${size.join('x')}。いちばん高くて ${most[0]}px／${room}px）`, most[0] > 100 && most[0] <= room, most);
    }
  }
}
// てんびんに玉を9個ずつのせて、3回はかる（記録が3つ並ぶ）
const weigh3 = (p) => q(p, async () => {
  const b = [...document.querySelectorAll('.tb-tray button')], go = document.querySelector('.tb-btns .btn');
  b.slice(0, 18).forEach((e, i) => { e.click(); if (i >= 9) e.click(); });
  for (let k = 0; k < 3; k++) { go.click(); for (let t = 0; t < 60 && go.disabled; t++) await new Promise((r) => { setTimeout(r, 50); }); }
  return document.querySelectorAll('.tb-hist li').length;
});
// 本当に押して、押した所と、決まった所（画面に出た印・棒・針・線・選ばれた人）のずれを測る
async function press(ctx) {
  const { host, ok } = ctx; await begin(ctx);
  const box = (sel) => q(host, (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; }, sel);
  const at = (b, u, v) => [b[0] + b[2] * u, b[1] + b[3] * v];
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), worst = (l) => Math.round(Math.max(...l) * 100) / 100;
  const PLACES = [[0.03, 0.04], [0.97, 0.04], [0.5, 0.5], [0.03, 0.96], [0.97, 0.96], [0.3, 0.7]];
  let seed = 5000;
  const scene = (id, rules = {}) => paint(host, { id, seed: seed++, rules });
  for (const size of sizesOf('667x375 734x342')) {
    await resize(ctx, size);
    const label = size.join('x');
    if (IDS.includes('todofuken')) { // 押した所に出る点のまん中
      const miss = [];
      for (const [u, v] of PLACES) {
        await scene('todofuken');
        const p = at(await box('.tf-map'), u, v);
        await host.mouse.click(...p);
        miss.push(far(p, at(await box('.tf-dot.mine'), 0.5, 0.5)));
      }
      ok(`都道府県タッチ: 押した所に点が付く（${label}。いちばんずれて ${worst(miss)}px）`, worst(miss) < 1.5, miss);
    }
    if (IDS.includes('kakudo')) { // 棒の向き。端（半径140px の手前）と、まん中の近く
      const miss = [], sent = [];
      for (const [deg, k] of [[20, 0.92], [115, 0.92], [200, 0.92], [290, 0.92], [65, 0.25], [250, 0.25]]) {
        await scene('kakudo');
        const b = await box('.kdo-fig'), c = at(b, 0.5, 0.5), R = (b[2] / 2) * k, p = [c[0] + R * Math.cos((deg * Math.PI) / 180), c[1] - R * Math.sin((deg * Math.PI) / 180)];
        await host.mouse.click(...p);
        const knob = at(await box('.kdo-knob'), 0.5, 0.5), dir = (Math.atan2(c[1] - knob[1], knob[0] - c[0]) * 180) / Math.PI;
        miss.push(Math.abs(((dir - deg + 540) % 360) - 180));
        await host.click('.kdo-ok');
        sent.push(await q(host, () => window.__sent?.t));
      }
      ok(`角度あわせ: 押した向きに棒が来て、決定で送る（${label}。いちばんずれて ${worst(miss)}度）`, worst(miss) <= 0.6 && sent.every((t) => t === 'ans'), [miss, sent]);
    }
    if (IDS.includes('tokei')) { // 数字の向き（長い針も短い針も止まれる30度ごと）を押すと、近いほうの針がそこへ来る。端と、まん中の近く
      const miss = [];
      for (const [deg, k] of [[60, 0.9], [150, 0.9], [240, 0.9], [330, 0.9], [90, 0.3], [270, 0.3]]) {
        await scene('tokei', { level: 'hard' });
        const b = await box('.tk-clock'), c = at(b, 0.5, 0.5), R = (b[2] / 2) * k, p = [c[0] + R * Math.sin((deg * Math.PI) / 180), c[1] - R * Math.cos((deg * Math.PI) / 180)];
        await host.mouse.move(...p); await host.mouse.down();
        const hands = await Promise.all(['.tk-min .tk-knob', '.tk-hour .tk-knob'].map((sel) => box(sel))), diff = hands.map((h) => { const t = at(h, 0.5, 0.5), dir = (Math.atan2(t[0] - c[0], c[1] - t[1]) * 180) / Math.PI; return Math.abs(((dir - deg + 540) % 360) - 180); });
        await host.mouse.up();
        miss.push(Math.min(...diff));
      }
      ok(`時計あわせ: 押した向きに針が来る（${label}。いちばんずれて ${worst(miss)}度）`, worst(miss) <= 1, miss);
    }
    if (IDS.includes('katachi')) { // なぞった角と、送られた線の点
      await scene('katachi');
      const b = await box('.kt-pad'), corners = [[0.03, 0.03], [0.97, 0.03], [0.97, 0.97], [0.5, 0.5], [0.03, 0.97]].map(([u, v]) => at(b, u, v));
      await host.mouse.move(...corners[0]); await host.mouse.down();
      for (const c of corners.slice(1)) await host.mouse.move(...c, { steps: 6 });
      await host.mouse.up();
      const pts = await q(host, () => { const m = document.querySelector('.kt-pad').getScreenCTM(), f = window.__sent?.pts ?? [], out = []; for (let i = 0; i < f.length; i += 2) { const p = new DOMPoint(f[i], f[i + 1]).matrixTransform(m); out.push([p.x, p.y]); } return out; });
      const miss = corners.map((c) => Math.min(999, ...pts.map((p) => far(p, c))));
      ok(`かたち描き: なぞった所に線が引かれ、その線を送る（${label}。いちばんずれて ${worst(miss)}px）`, pts.length >= 5 && worst(miss) < 3, miss);
    }
    if (IDS.includes('hitogomi')) { // 四すみとまん中の人の、体のまん中と、四角の端から3px 内側
      const wrongPick = [];
      for (const level of ['normal', 'hard']) {
        for (const [u, v] of PLACES.slice(0, 5)) {
          for (const edge of [false, true]) {
            await scene('hitogomi', { level });
            const c = at(await box('.hg-fig'), u, v);
            const [i, b] = await q(host, (c) => [...document.querySelectorAll('.hg-p')].map((g) => { const r = g.querySelector('.hg-hit').getBoundingClientRect(); return [Number(g.dataset.i), [r.left, r.top, r.width, r.height], Math.hypot(r.left + r.width / 2 - c[0], r.top + r.height / 2 - c[1])]; }).sort((a, b) => a[2] - b[2])[0], c);
            await host.mouse.click(...(edge ? [b[0] + 3, b[1] + b[3] / 2] : at(b, 0.5, 0.5)));
            const got = await q(host, () => window.__sent?.c);
            if (got !== i) wrongPick.push({ level, u, v, edge, 押した人: i, 選ばれた人: got });
          }
        }
      }
      ok(`人ごみさがし: 押した人が選ばれる（${label}。20回のうちちがった数 ${wrongPick.length}）`, !wrongPick.length, wrongPick);
    }
  }
}

// 直す前の版の app/（見た目に関わるものだけ）を一時フォルダに取り出す
function beforeApp() {
  if (process.env.BEFORE_APP) return [process.env.BEFORE_APP, () => {}];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoko-before-'));
  execFileSync('git', ['-C', process.env.BEFORE_GIT ?? ROOT, 'archive', '--format=tar', '-o', path.join(dir, 'app.tar'), BEFORE, 'app/index.html', 'app/js', 'app/css', 'app/img', 'app/fonts']);
  execFileSync('tar', ['-xf', 'app.tar'], { cwd: dir });
  return [path.join(dir, 'app'), () => fs.rmSync(dir, { recursive: true, force: true })];
}
// 2枚の絵の、色のちがう点の数・いちばん大きい差・その場所（左・上・右・下）
const inkDiff = (p, [a, b]) => q(p, async (l) => {
  const [x, y] = await Promise.all(l.map(async (v) => { const m = new Image(); m.src = `data:image/png;base64,${v}`; await m.decode(); const c = document.createElement('canvas'); c.width = m.width; c.height = m.height; const g = c.getContext('2d'); g.drawImage(m, 0, 0); return g.getImageData(0, 0, m.width, m.height); }));
  if (x.width !== y.width || x.height !== y.height) return { 大きさ: [x.width, x.height, y.width, y.height] };
  let n = 0, most = 0; const at = [1e9, 1e9, 0, 0];
  for (let i = 0; i < x.data.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map((k) => Math.abs(x.data[i + k] - y.data[i + k])));
    if (d) { const u = (i / 4) % x.width, v = Math.floor(i / 4 / x.width); n++; most = Math.max(most, d); at[0] = Math.min(at[0], u); at[1] = Math.min(at[1], v); at[2] = Math.max(at[2], u); at[3] = Math.max(at[3], v); }
  }
  return { ちがう点: n, 差: most, 場所: at };
}, [a, b].map((v) => v.toString('base64')));
async function same(ctx) {
  const { host, ok, base, sleep } = ctx;
  const [dir, clean] = beforeApp(), old = await startServer(dir), pages = [];
  try {
    for (const url of [base, old.base]) {
      const c = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP' }), p = await c.newPage();
      await p.goto(url); await p.waitForSelector('#board', { state: 'attached' }); await sleep(800);
      await q(p, () => { document.getElementById('screen-home').hidden = true; document.getElementById('screen-play').hidden = false; document.getElementById('toast')?.remove(); });
      await lend(p); pages.push(p);
      await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important}' }); // 動き続ける飾りは、撮った瞬間で絵が変わる
    }
    // ページの入れ物（main）と、盤の中の全部の部品の種類と四角。display: contents（まとめるだけの入れ物）は場所を持たないので数えない
    const parts = (p) => q(p, () => [...document.querySelectorAll('main, #board, #board *')].filter((e) => getComputedStyle(e).display !== 'contents').map((e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return [`${e.tagName}.${[...e.classList].filter((x) => x !== 'land-fig').join('.')}`, b.x + scrollX, b.y + scrollY, b.width, b.height, c.fontSize, c.color].join(' '); }));
    // 2つの版の、四角と絵のちがい（無ければ null）。同じ版どうしでも、影のふちの十数点の色が 255 分の1だけ違うことがあるので、その差は数えない
    let seen = 0;
    const differ = async () => {
      const [[now, pic], [was, wasPic]] = await Promise.all(pages.map(async (p) => [await parts(p), await p.locator('#board').screenshot()])), d = now.findIndex((v, j) => v !== was[j]);
      seen = now.length;
      if (d >= 0 || now.length !== was.length) return { 部品の数: [now.length, was.length], いま: now[d], 前: was[d] };
      const ink = pic.equals(wasPic) ? { 差: 0 } : await inkDiff(host, [pic, wasPic]);
      return ink.差 <= 1 ? null : { 四角は同じだが絵がちがう: ink };
    };
    const scenes = [{ phase: 'open' }, { phase: 'done' }, { phase: 'shown' }, { phase: 'end' }, { phase: 'open', n: 10, names: LONG, hard: true }, { phase: 'shown', n: 10, names: LONG, hard: true }];
    for (const [w, h] of sizesOf('390x844 320x568 1280x800')) {
      for (const p of pages) { await p.setViewportSize({ width: w, height: h }); await q(p, () => { window.__fix = 1e6; }); }
      for (const [i, id] of IDS.entries()) {
        const bad = []; let count = 0;
        for (const mode of id === 'tenbin' ? ['solo', 'share'] : [null]) {
          for (const [k, x] of scenes.entries()) {
            const rules = { ...(x.hard ? HARD[id] : {}), ...(mode && { mode }) };
            await Promise.all(pages.map((p) => paint(p, { ...x, id, rules, seed: 7000 + i * 31 + k, weighs: 2 })));
            let d = await differ();
            if (d) { await sleep(500); d = await differ(); } // 描いた少しあとに動く物（てんびんの傾き）は、落ち着いてから比べる
            if (d) bad.push({ 場面: `${mode ?? ''} ${x.phase} ${x.n ?? 4}人`, ...d });
            count += seen;
          }
        }
        ok(`直す前と、全部の部品の四角と絵が同じ: ${id}（${w}x${h}。部品 ${count}個）`, !bad.length && count > 100, bad.slice(0, 3));
      }
    }
  } finally { old.stop(); clean(); }
}
