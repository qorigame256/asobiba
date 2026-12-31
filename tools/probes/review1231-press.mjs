// 2026-12-31 の見直しの直し（組 press）を、画面に出さないブラウザで確かめる台本（計算の分は review1231-press-logic.mjs）。
//   押したり手が進んだりしたときに、押す物や盤が上下にずれないか: 色水づくり「みんながお手本」・かべ置きレース「自分だけの門」・重さの手番の動いた順の帯。
//   使い方: node tools/run-checks.mjs tools/probes/review1231-press.mjs [make-iromizu bar-kabe hist-omosa]（3本で1分ほど。play-two.mjs に PROBE_CHECK=<名前> を付けて直に流してもよい）
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
export const checks = {
  'make-iromizu': { game: 'iromizu', args: ['--guests', '0', '--cpus', '1', '--rule', 'author=on'], max: 120 },
  'bar-kabe': { game: 'kabe', args: ['--guests', '0', '--rule', 'gate=true'], max: 120 },
  'hist-omosa': { game: 'omosa', args: ['--guests', '0'], max: 120 },
};
export default kit({ 'make-iromizu': iromizu, 'bar-kabe': kabe, 'hist-omosa': omosa });

// 画面の大きさ [横, 縦, 大きい字か, App Store 版の帯広告の高さ]。横向きは、盤の幅が画面の高さで決まる
const TALL = [[320, 568], [344, 740], [360, 740], [375, 667], [390, 844], [430, 932], [360, 740, true], [390, 844, true]];
const LOW = [[568, 320], [667, 375], [667, 375, false, 50]];
const label = ([w, h, big, ad]) => `${w}x${h}${big ? '大きい字' : ''}${ad ? '広告あり' : ''}`;
async function resize({ host, sleep }, [width, height, big = false, ad = 0]) {
  await host.setViewportSize({ width, height });
  await q(host, ([b, a]) => { document.documentElement.classList.toggle('big-text', b); document.documentElement.style.setProperty('--ad-h', `${a}px`); }, [big, ad]);
  await sleep(300);
}
async function begin(ctx) {
  await grabState(ctx.host, ctx.game); await startGame(ctx);
  await waitFor(ctx.host, () => !!window.__s, null, 20000); await ctx.sleep(2500); // 始まりの「スタート！」が消えてから
}

// 色水づくり: お手本を作る間、1滴目を入れても水を捨てても、絵の具の段が動かない（押している間に下がると、続けて押した指が外れる）
async function iromizu(ctx) {
  const { host, ok, sleep, shot } = ctx; await begin(ctx);
  await waitFor(host, () => window.__s.phase === 'make' && !!document.querySelector('.im-pad'), null, 20000);
  const at = () => q(host, () => Math.round((document.querySelector('.im-pad').getBoundingClientRect().top - document.querySelector('#board').getBoundingClientRect().top) * 10) / 10);
  const press = async (sel, k = 0) => { await q(host, ([s, i]) => document.querySelectorAll(s)[i].click(), [sel, k]); await sleep(300); };
  for (const size of [[390, 844], [360, 740, true], [320, 568]]) {
    await resize(ctx, size); const y = { 始め: await at() };
    for (const k of [0, 1, 2, 3]) { await press('.im-paint', k); y[`${k + 1}滴目`] = await at(); }
    if (size[0] === 390) await shot(host, 'make');
    await press('#board .cc-actions button'); y.捨てたあと = await at();
    ok(`お手本を作る間、絵の具の段が動かない（${label(size)}）`, Math.max(...Object.values(y)) - Math.min(...Object.values(y)) < 2, y);
  }
}

// かべ置きレース: 門ありでも、押す段（動く・壁・門）が1段のまま。4人で門を使っても、残りの壁の行が短くならない（どちらも変わると盤が動く）
async function kabe(ctx) {
  const { host, ok, shot } = ctx; await begin(ctx);
  for (const size of [...TALL, ...LOW]) {
    await resize(ctx, size);
    const v = await q(host, () => {
      const G = window.__G, root = document.getElementById('board'), st = document.getElementById('status'), keep = st.innerHTML; const high = (e) => Math.round(e.getBoundingClientRect().height);
      const rulesOf = (players) => ({ ...Object.fromEntries(G.settings.map((x) => [x.key, x.def])), gate: true, players }), names = ['ホスト', '🤖ピコ', '🤖ロボたろう', '🤖メカ吉'];
      const s = G.init({ rules: rulesOf(2), seed: 3 });
      const bar = [[10, 1], [9, 1], [9, 0], [0, 0]].map(([left, gate]) => { G.render(root, { ...s, left: [left, left], gates: [gate, gate] }, { ...window.__o, rules: rulesOf(2), names, canMove: true, me: 0, fresh: false, onMove: () => 0 }); return high(root.querySelector('.kw-bar')); });
      const four = G.init({ rules: rulesOf(4), seed: 3 }); const line = [[1, 1, 1, 1], [0, 1, 1, 1], [0, 0, 1, 1], [0, 0, 0, 0]].map((gates) => { st.innerHTML = `<div class="status-sub">${G.info({ ...four, gates })}</div>`; return high(st); });
      st.innerHTML = keep; return { bar, line };
    });
    ok(`門ありでも、押す段が1段のまま（${label(size)}）`, v.bar.every((h) => h > 30 && h < 60), v);
    ok(`4人で門を使っても、残りの壁の行の高さが変わらない（${label(size)}）`, v.line.every((h) => h > 0 && h === v.line[0]), v);
    if (size[0] === 320) await shot(host, 'bar');
  }
}

// 重さの手番: 何手進んでも（交互でも、同じ人が続けても）、動いた順の帯が1行のまま。帯は盤の上にあるので、2行になると盤が下がる
async function omosa(ctx) {
  const { host, ok, shot } = ctx; await begin(ctx);
  for (const size of [...TALL, ...LOW, [844, 390]]) {
    await resize(ctx, size);
    const v = await q(host, () => {
      const G = window.__G, root = document.getElementById('board'), rules = Object.fromEntries(G.settings.map((x) => [x.key, x.def])), s = G.init({ rules, seed: 5 }); const tops = new Set(), highs = new Set(); let dots = 0, a = 7;
      const rnd = () => { a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff; return a / 0x7fffffff; };
      for (let k = 0; k < 90; k++) { // 前の41回は交互に k 手、後ろは5〜40手を同じ人が続けて動くのも混ぜて
        let p = 0; const n = k < 41 ? k : 5 + Math.floor(rnd() * 36), hist = Array.from({ length: n }, () => { if (k < 41 || rnd() < 0.65) p = 1 - p; return p * 5 + Math.floor(rnd() * 4); });
        G.render(root, { ...s, hist, ply: n, mv: -1 }, { ...window.__o, rules, canMove: true, me: 0, fresh: false, onMove: () => 0 });
        tops.add(Math.round(root.querySelector('.sg-grid').getBoundingClientRect().top + scrollY)); highs.add(Math.round(root.querySelector('.om-hist').getBoundingClientRect().height)); dots = Math.max(dots, root.querySelectorAll('.om-dot').length);
      }
      G.render(root, { ...s, hist: Array.from({ length: 30 }, (_, i) => (i % 2) * 5 + (i % 4)), ply: 30, mv: -1 }, { ...window.__o, rules, canMove: true, me: 0, fresh: false, onMove: () => 0 }); // 絵に残す形
      return { 盤の上の端: [...tops], 帯の高さ: [...highs], 丸: dots };
    });
    ok(`何手進んでも、盤が動かない（${label(size)}）`, v.盤の上の端.length === 1 && v.丸 >= 9, v);
    if (size[0] < 740) ok(`動いた順の帯が1行のまま（${label(size)}）`, v.帯の高さ.every((h) => h <= 24), v); // 幅 740px からの横向きは、帯が盤の右の細い列へ回る
    if (size[0] === 320 || size[0] === 667) await shot(host, `hist-${label(size)}`);
  }
}
