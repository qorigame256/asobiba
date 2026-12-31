// docs/未確認のもの.md の 2026-11-25〜12-02 の項目に残っていた、画面で見ていない動きを、人が2人いる部屋の両方の画面で確かめる台本（2026-12-30。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1230.mjs [名前 …]（1本15〜50秒。名前ごとに別々の run-checks.mjs を4つほど同時に流すと早い）
//   akari-hide   … 灯りの陣取り: 「隠して置く」を押したあと、2回押して置くの1回目・字の大きさの切り替えで描き直されても外れず、置いた灯りが隠し灯りになる
//   omosa-edge   … 重さの手番: 時計が並んで物差しの左端が進んだとき、印が物差しの外から滑り始めない
//   omosa-cap    … 重さの手番の「取られた重さ」: 取ったときだけ番が続く駒を選ぶと「取ればもう1手」、取ると「もう1手！」が出る
//   tame-still   … ためてビーム: 動きを減らす設定の画面では、前の回の帯と名前の札が弾まない（ふつうの画面では弾む）
//   sensou-again … 戦争: もう一回で、前の対局と同じ1手目になっても、タッチと指の動きが流れる
//   after-late   … まんなかの漢字: だれかが解いたあとの短い帯が0になってから押した答えは送られない（0になる前なら届く）
//   tower-ten    … 積み上げタワーの10段勝負: 開き直しても局面の幅から続き、10段積み切った結果に残った幅が出る
//   shio-dark    … 満ち潮の島: 暗い色の組3つで、潮の目盛りの上がった分・まだの分・地が見分けられる
//   shown-slide・shown-meiro・shown-hitofude・shown-make10・shown-mizu … 答えを見せる間の動き（UI・UX の13回目）が、両方の画面で最後の形まで進む
//   lobby-rules  … 待合室: 見ていない間にルールが変わると帯に出る。見ている間なら、ゲストの畳んだ詳細設定の札が光る
//   lobby-lock   … 鍵のかかった部屋: 名前の小窓に 🔒 が付き、作った人の名前は出ない。パスワードで入れる
//   lobby-sig    … 名前の札の通信の棒: 遅れが長いと2本（黄）・合図が途切れると1本（赤）
//   lobby-crown  … 2連勝した人の待合室の札に 👑 と 🔥2。その人が部屋を出ると、まとめの札に「いちばん勝った: あなた」
//   oekaki-replay… お絵描き当てのふりかえり: 引き直しの途中で別の絵を押すと、前の絵が描き切られる
//   hitai-swap   … ひたいカードの「札の取り替え」を待合室で入れて始め、ボタンで取り替えると、両方の画面に出る
// 壊す確認の計画は tools/break-plans/unverified-1230.json。
import { kit, q, waitFor, startGame, grabState, armStamp } from '../probe-kit.mjs';
import { who, near, from } from './unverified-1229b.mjs';

const g1 = ['--guests', '1'], r = (...x) => x.flatMap((v) => ['--rule', v]), max = 180;
export const checks = {
  'akari-hide': { game: 'akari', args: [...g1, ...r('hide=true')], max },
  'omosa-edge': { game: 'omosa', args: g1, max },
  'omosa-cap': { game: 'omosa', args: [...g1, ...r('burden=true')], max },
  'tame-still': { game: 'tamebeam', args: g1, max },
  'sensou-again': { game: 'sensou', args: g1, max },
  'after-late': { game: 'mannaka', args: g1, max },
  'tower-ten': { game: 'tower', args: [...g1, ...r('mode=ten')], max },
  'shio-dark': { game: 'shio', args: g1, max },
  'shown-slide': { game: 'slide', args: [...g1, ...r('size=3', 'rounds=1')], max },
  'shown-meiro': { game: 'meiro', args: [...g1, ...r('level=s')], max },
  'shown-hitofude': { game: 'hitofude', args: [...g1, ...r('rounds=1')], max },
  'shown-make10': { game: 'make10', args: g1, max },
  'shown-mizu': { game: 'mizu', args: g1, max },
  'lobby-rules': { game: 'daifugo', args: g1, max },
  'lobby-lock': { game: 'daifugo', args: g1, max },
  'lobby-sig': { game: 'daifugo', args: g1, max },
  'lobby-crown': { game: 'sensou', args: g1, max },
  'oekaki-replay': { game: 'oekaki', args: g1, max },
  'hitai-swap': { game: 'hitai', args: [...g1, ...r('swap=true')], max },
};
export default kit({
  'akari-hide': akariHide, 'omosa-edge': omosaEdge, 'omosa-cap': omosaCap, 'tame-still': tameStill, 'sensou-again': sensouAgain, 'after-late': afterLate, 'tower-ten': towerTen, 'shio-dark': shioDark,
  ...Object.fromEntries(['slide', 'meiro', 'hitofude', 'make10', 'mizu'].map((id) => [`shown-${id}`, (c) => shownSteps(c, id)])),
  'lobby-rules': lobbyRules, 'lobby-lock': lobbyLock, 'lobby-sig': lobbySig, 'lobby-crown': lobbyCrown, 'oekaki-replay': oekakiReplay, 'hitai-swap': hitaiSwap,
});

/* ---------- 部品 ---------- */
// ページ p の人が m を打ち、全員の画面の局面が変わるまで待つ
async function act(ctx, p, m) {
  const was = await Promise.all(ctx.pages.map((x) => q(x, () => JSON.stringify(window.__s))));
  await q(p, (m) => window.__o.onMove(m), m);
  const got = await Promise.all(ctx.pages.map((x, i) => waitFor(x, (w) => JSON.stringify(window.__s) !== w, was[i], 6000)));
  if (!got.every(Boolean)) ctx.ok(`前提: 手が全部の画面に届く（${JSON.stringify(m)}）`, false, got);
}
const mover = async (ctx) => { for (const p of ctx.pages) if (await q(p, () => window.__o.canMove && (window.__s.turn === undefined || window.__s.turn === window.__o.me))) return p; ctx.ok('前提: 番の人がいる', false); return ctx.pages[0]; };
const seatPage = async (ctx, seat) => { for (const p of ctx.pages) if ((await q(p, () => window.__o.me)) === seat) return p; return null; };
// 描き替えごとに、fn の返す値を時刻つきで window.__w に書き留める
const watch = (p, fn) => q(p, (src) => {
  const f = eval(`(${src})`), id = (window.__wid = (window.__wid ?? 0) + 1);
  window.__w = [];
  const go = () => { if (window.__wid !== id) return; window.__w.push({ t: performance.now(), v: f() }); requestAnimationFrame(go); };
  requestAnimationFrame(go);
}, String(fn));
const watched = (p) => q(p, () => { window.__wid++; return window.__w; });
const steps = (L) => L.map((x) => [x.t, x.v]).filter((x, i, a) => !i || JSON.stringify(x[1]) !== JSON.stringify(a[i - 1][1]));
// 「⚙ 部屋のメニュー」の「👓 見やすさ」で、k の行の「使う」か「大きい」を押す
async function view(ctx, p, k, text) {
  await ctx.menu(p, '見やすさ');
  await p.click(`.pv-${k} ~ .view-seg button:has-text("${text}")`);
  await p.keyboard.press('Escape');
  await ctx.sleep(500);
}
// 両方の画面で「もう一回」を押し、次の対局が始まるまで待つ
async function again(ctx) {
  const seed = await q(ctx.host, () => window.__s.seed);
  await Promise.all(ctx.pages.map((p) => waitFor(p, () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('もう一回') && !b.disabled && b.checkVisibility({ visibilityProperty: true })), null, 12000)));
  for (const p of ctx.pages) await p.locator('#dock button:visible', { hasText: 'もう一回' }).first().click({ timeout: 3000 }).catch(() => {});
  const got = await Promise.all(ctx.pages.map((p) => waitFor(p, (x) => window.__s.seed !== x, seed, 25000)));
  ctx.ok('前提: もう一回で次の対局が始まる', got.every(Boolean), got);
  await ctx.sleep(2600);
}

/* ---------- 灯りの陣取りの「隠して置く」 ---------- */
async function akariHide(ctx) {
  const { ok, sleep, shot } = ctx;
  await from(ctx);
  const p = await mover(ctx), me = await q(p, () => window.__o.me);
  await view(ctx, p, 'twoTap', '使う');
  const on = () => q(p, () => { const b = [...document.querySelectorAll('.ak-hide')].find((x) => x.textContent.includes('隠して置く')); return b && { on: b.getAttribute('aria-pressed') === 'true', t: b.textContent, redrawn: !window.__o.__mark }; });
  const mark = () => q(p, () => { window.__o.__mark = true; });
  await p.click('.ak-hide:has-text("隠して置く")');
  ok('1 「隠して置く」を押すと、押した形になる', (await on())?.on, await on());
  const cell = await q(p, () => { const L = [...document.querySelectorAll('.ak-cell')]; const i = L.findIndex((e) => !e.disabled && !e.querySelector('.ak-lamp')); L[i].dataset.pick = '1'; return i; });
  await p.locator('.ak-cell').nth(cell).click();
  await sleep(400);
  ok('2 2回押して置くの1回目（薄い灯り）では外れず、手にもならない', (await on())?.on && (await q(p, () => window.__s.order.length)) === 0, await on());
  await mark();
  await view(ctx, p, 'big', '大きい');
  ok('3 描き直されても外れない', (await on())?.on && (await on())?.redrawn, await on());
  await shot(p, 'akari-hide');
  for (let k = 0; k < 2 && (await q(p, () => window.__s.order.length)) === 0; k++) { await p.locator('.ak-cell').nth(cell).click(); await sleep(500); }
  const v = await Promise.all(ctx.pages.map((x) => q(x, () => ({ n: window.__s.order.length, hide: window.__s.hide }))));
  ok('4 そのまま置くと、隠し灯りになる（両方の画面）', v.every((x) => x.n === 1 && x.hide[me] !== null), v);
  return v;
}

/* ---------- 重さの手番 ---------- */
// 打てる手の中から、打ったあとの局面が f を満たすもの（f は文字列にした関数）
const pick = (p, f) => q(p, (src) => { const f = eval(`(${src})`), s = window.__s; for (let m = 0; m < 1296; m++) { const t = window.__G.apply(s, m); if (t && f(t, s)) return m; } return null; }, String(f));
async function omosaEdge(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx, { t: [5, 3], mv: 1, turn: 1 });
  for (const [n, name, f] of [[1, '相手を追い越す', (t) => t.t[1] === 6], [2, '時計が並ぶ', (t) => t.t[0] === 6]]) {
    const m = await pick(pages[0], f);
    if (m === null) { ok(`前提: ${name}手がある`, false); return out; }
    for (const p of pages) await watch(p, () => [...document.querySelectorAll('.om-row')].map((row) => { const T = row.querySelector('.om-track').getBoundingClientRect(), e = row.querySelector('.om-tok:not(.ghost)'), b = e.getBoundingClientRect(); return { x: Math.round(b.left - T.left), over: Math.round(b.right - T.right), step: e.classList.contains('step'), t: e.textContent }; }));
    await act(ctx, await mover(ctx), m);
    await sleep(900);
    if (n === 1) await shot(pages[0], 'omosa-edge');
    for (const [i, p] of pages.entries()) {
      const L = (await watched(p)).flatMap((x) => x.v), min = Math.min(...L.map((x) => x.x)), ov = Math.max(...L.map((x) => x.over)), moved = new Set(L.filter((x) => x.step).map((x) => x.x)).size;
      ok(`${n} ${who(i)}: ${name}とき、印が物差しの外へ出ない`, min >= -2 && ov <= 2, { min, ov });
      if (n === 1) ok(`1 ${who(i)}: 印は滑っている（止まったままではない）`, moved >= 5, moved);
      out[n + who(i)] = { min, ov, moved };
    }
  }
  return out;
}
async function omosaCap(ctx) {
  const { ok, sleep, shot, pages } = ctx, b = Array(36).fill(null);
  b[32] = 0; b[3] = 4; b[20] = 1; b[13] = 6; b[5] = 5; // 1番手: 王・兵 ／ 2番手: 王・槍・兵。兵で槍を取れば 2番手の時計が3進む
  await from(ctx, { board: b, t: [4, 4], mv: 1, turn: 0 });
  const p = await mover(ctx);
  await q(p, () => document.querySelector('.sg-piece[data-fly^="sq:20:"]').closest('button').click());
  await sleep(400);
  // 札の字の幅が列に収まるか。iPhone の字体はかなの幅が広いので、Windows ではメイリオに替えて近い幅で測る
  const see = () => q(p, () => { const e = document.querySelector('.om-tag'); if (!e) return null; const R = document.createRange(); R.selectNodeContents(e); const t = R.getBoundingClientRect(), c = e.closest('.om-clock').getBoundingClientRect(), H = Math.round(e.closest('.om-row').getBoundingClientRect().height), T = document.querySelector('.om-track').getBoundingClientRect(), k = document.querySelector('.om-tok'), b = k.getBoundingClientRect(); return { t: e.textContent, 行の高さ: H, 字の幅: Math.round(t.width), 枠の右まで: Math.round(c.right - t.right), 列からはみ出し: Math.round(t.right - e.getBoundingClientRect().right), 物差し: Math.round(T.width), 印: Math.round(b.width), 印の字が切れる: k.scrollWidth > k.clientWidth + 1 }; });
  const tag = {};
  tag['390'] = await see();
  await shot(p, 'omosa-cap-tag');
  await p.addStyleTag({ content: '#board, #board * { font-family: Meiryo, sans-serif !important; }' });
  for (const [k, w, big] of [['390 広いかな', 390], ['320 広いかな', 320], ['320 広いかな・大きい字', 320, 1], ['390 広いかな・大きい字', 390, 1]]) {
    await p.setViewportSize({ width: w, height: 844 });
    if (big && !tag.big) { tag.big = true; await view(ctx, p, 'big', '大きい'); await q(p, () => { if (!document.querySelector('.om-tag')) document.querySelector('.sg-piece[data-fly^="sq:20:"]').closest('button').click(); }); }
    await sleep(400);
    tag[k] = await see();
    await shot(p, `omosa-cap-${w}${big ? '-big' : ''}`);
  }
  delete tag.big;
  console.log('  測った幅: ' + JSON.stringify(tag));
  await p.setViewportSize({ width: 390, height: 844 });
  ok('1 取ったときだけ番が続く駒を選ぶと「取ればもう1手」と出る', Object.values(tag).every((x) => x?.t === '取ればもう1手'), tag);
  ok('2 札が出ても、時計の行の高さ（26px）が変わらない', Object.values(tag).every((x) => x?.行の高さ === 26), tag);
  ok('3 札の字が、せまい画面・大きい字・かなの幅が広い字体でも、列に収まる', Object.values(tag).every((x) => x && x.列からはみ出し <= 1 && x.枠の右まで >= 2), tag);
  const seen = pages.map((x) => waitFor(x, () => document.querySelector('.om-again')?.textContent === 'もう1手！', null, 4000));
  await act(ctx, p, 20 * 36 + 13);
  const got = await Promise.all(seen), s = await q(pages[1], () => ({ t: window.__s.t, turn: window.__s.turn }));
  ok('4 取ると、番が続いて「もう1手！」が出る（両方の画面）', s.turn === 0 && s.t.join() === '5,7' && got.every(Boolean), { s, got });
  return { tag, s };
}

/* ---------- ためてビームの帯 ---------- */
async function tameStill(ctx) {
  const { ok, sleep, shot, pages, guests: [g] } = ctx;
  await g.emulateMedia({ reducedMotion: 'reduce' });
  await from(ctx);
  for (const p of pages) await watch(p, () => document.getAnimations().filter((a) => a instanceof CSSAnimation && a.effect.target?.closest?.('.tb-last, .tb-act')).map((a) => a.animationName).sort().join());
  for (const p of pages) await act(ctx, p, await q(p, () => window.__G.cpu(window.__s, window.__o.me, window.__s.rules)));
  await sleep(1200);
  const [h, c] = (await Promise.all(pages.map(watched))).map((L) => [...new Set(L.map((x) => x.v))].filter(Boolean));
  await shot(g, 'tame-still');
  ok('前提: 帯が両方の画面に出た', (await Promise.all(pages.map((p) => q(p, () => !!document.querySelector('.tb-last.pop, .tb-act.pop'))))).every(Boolean));
  ok('1 ふつうの画面では、帯か札が弾む（測り方の確かめ）', h.length > 0, h);
  ok('2 動きを減らす設定の画面では、弾まない', c.length === 0, c);
  return { h, c };
}

/* ---------- 戦争の、もう一回で同じ手 ---------- */
async function sensouAgain(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx, { hands: [[4, 0], [1, 0]] }); // 1番手の左（4本）が相手の左（1本）に触れると、5本で消えて勝ち
  for (const n of [1, 2]) {
    if (n === 2) await again(ctx);
    for (const p of pages) await watch(p, () => { const e = document.querySelector('[data-ph="1:0"]'); return e && { up: e.querySelectorAll('.ss-finger.up').length, gone: e.classList.contains('gone'), reach: !!document.querySelector('.snt-reach') }; });
    await act(ctx, await seatPage(ctx, 0), { t: 'atk', from: 0, to: 1, hand: 0 });
    if (n === 2) { await sleep(250); await shot(pages[1], 'sensou-again'); }
    await sleep(1500);
    for (const [i, p] of pages.entries()) {
      const L = steps(await watched(p)), ups = L.map((x) => x[1]?.up).filter((v, k, a) => !k || v !== a[k - 1]);
      ok(`${n}局目 ${who(i)}: 手が伸びて、指が1本ずつ増えてから消える`, L.some((x) => x[1]?.reach) && [2, 3, 4].filter((v) => ups.includes(v)).length >= 2 && L.at(-1)[1].gone, ups);
      out[n + who(i)] = ups;
    }
  }
  return out;
}

/* ---------- 短い帯が0になったあとの答え ---------- */
async function afterLate(ctx) {
  const { ok, shot, host, guests: [g], pages } = ctx, out = {};
  await from(ctx);
  // 1問目は帯が0になってから、2問目は0になる前に押す。押す時刻は、ゲストの画面にだれかの正解が届いてからの長さ（帯は5秒）
  for (const [n, wait] of [[0, 5250], [1, 3500]]) {
    ok(`前提: ${n + 1}問目が始まる`, (await Promise.all(pages.map((p) => waitFor(p, (n) => window.__s.phase === 'open' && window.__s.q === n, n, 15000)))).every(Boolean));
    const press = q(g, ([n, wait]) => new Promise((done) => {
      let at = null;
      const go = () => {
        const s = window.__s;
        if (at === null && s.solved.some((v) => v !== null)) at = performance.now();
        if (at !== null && performance.now() - at >= wait) {
          const right = window.__right, b = [...document.querySelectorAll('.mn-choice')].find((x) => x.textContent === right), v = { phase: s.phase, q: s.q, off: b?.disabled, bar: document.querySelector('.pt-timebar')?.outerHTML.slice(0, 160) };
          b?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
          done(v);
          return;
        }
        requestAnimationFrame(go);
      };
      go();
    }), [n, wait]);
    // 正解の字: 選択肢を1つずつ、手元の apply に通して調べる
    const right = await q(host, () => { const s = window.__s, me = window.__o.me; return [...document.querySelectorAll('.mn-choice')].map((b) => b.textContent).find((c) => window.__G.apply(s, { p: me, t: 'ans', q: s.q, c, ms: 1500 })?.solved[me] != null); });
    await q(g, (c) => { window.__right = c; }, right);
    await act(ctx, host, { t: 'ans', q: n, c: right, ms: 1500 });
    const v = await press;
    if (n === 0) await shot(g, 'after-late');
    ok(`前提: ${n + 1}問目を押したとき、まだ締め切られていない`, v.phase === 'open' && v.q === n, v);
    await Promise.all(pages.map((p) => waitFor(p, () => window.__s.phase === 'shown', null, 8000)));
    const got = await q(host, () => ({ said: window.__s.said, solved: window.__s.solved, me: window.__o.me })), sent = got.said[1 - got.me];
    if (n === 0) ok('1 帯が0になってから押した答えは、送られない', sent === null, { v, got }); else ok('2 0になる前に押した答えは、届いて正解になる', sent === right && got.solved[1 - got.me] !== null, { v, got });
    out[n] = { v, got };
  }
  return out;
}

/* ---------- 積み上げタワーの10段勝負 ---------- */
async function towerTen(ctx) {
  const { ok, sleep, shot, host, guests: [g] } = ctx;
  // canvas に塗った四角を1こまごとに覚え、動いているブロック（いちばん上）と下のブロックの真ん中の差で落とす
  const arm = (p) => q(p, () => {
    const P = CanvasRenderingContext2D.prototype, clear = P.clearRect, fill = P.fillRect;
    let cur = [];
    P.clearRect = function (...a) { if (this.canvas.classList.contains('tw-canvas')) { window.__rects = cur; cur = []; } return clear.apply(this, a); };
    P.fillRect = function (...a) { if (this.canvas.classList.contains('tw-canvas') && this.globalAlpha === 1) cur.push({ x: a[0] + a[2] / 2, y: a[1], w: a[2] }); return fill.apply(this, a); };
    window.__drop = (off, until) => new Promise((done) => {
      const seat = () => window.__o.me;
      const go = () => {
        const s = window.__s;
        if (s.phase !== 'play' || s.over[seat()] || s.h[seat()] >= until) { done(s.h[seat()]); return; }
        const R = [...(window.__rects ?? [])].sort((a, b) => a.y - b.y), [m, t] = R;
        if (R.length === s.h[seat()] - Math.max(0, s.h[seat()] - 9) + 2 && t && Math.abs(Math.abs(m.x - t.x) - off) < 2.2) document.querySelector('.tw-btn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
        requestAnimationFrame(go);
      };
      go();
    });
  });
  await from(ctx);
  await arm(g);
  ok('前提: 始まる', await waitFor(g, () => window.__s.phase === 'play', null, 10000));
  const view = () => q(g, () => ({ note: document.querySelector('.cc-log')?.textContent ?? '', h: window.__s.h[window.__o.me], w: window.__s.w[window.__o.me], rects: (window.__rects ?? []).slice().sort((a, b) => a.y - b.y).slice(0, 3).map((r) => Math.round(r.w)) }));
  await q(g, () => window.__drop(9, 3));
  await sleep(500);
  const a = await view();
  ok('前提: 3段積んで、幅が細くなった', a.h === 3 && a.w < 950 && a.w > 300, a);
  await g.reload();
  await grabState(g, 'tower'); await armStamp(g); await arm(g);
  ok('前提: 部屋に戻る', await g.waitForSelector('.tw-btn', { timeout: 15000 }).then(() => true, () => false));
  if (!(await waitFor(g, () => !!window.__s, null, 1500))) { await view0(ctx, g); ok('前提: 開き直したあとの局面が拾える', await waitFor(g, () => !!window.__s, null, 5000)); }
  await sleep(1600);
  const b = await view();
  await shot(g, 'tower-reload');
  ok('1 開き直したあとも、3段と局面の幅から続く', b.h === 3 && b.w === a.w && b.note.includes(`3 / 10段 ・ 幅 ${Math.round(a.w / 10)}%`), { a, b });
  ok('2 次に動くブロックの幅も、前の幅のまま（はじめの幅に戻らない）', b.rects.length === 3 && near(b.rects[0], a.rects[0], 2) && near(b.rects[0], b.rects[1], 2), { a, b });
  await q(g, () => window.__drop(0, 10));
  await sleep(400);
  const c = await view();
  await shot(g, 'tower-ten-done');
  ok('3 10段積むと上がり、残った幅が出る', c.h === 10 && c.note.includes('10段！') && c.note.includes(`${Math.round(c.w / 10)}%`), c);
  await arm(host);
  // ホストは、重ならない所で落として1段も積まずに終わる
  for (let i = 0; i < 200 && !(await q(host, () => window.__s.over[window.__o.me])); i++) { await q(host, () => { const [m, t] = [...(window.__rects ?? [])].sort((x, y) => x.y - y.y); if (t && Math.abs(m.x - t.x) > m.w + 4) document.querySelector('.tw-btn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); }); await sleep(40); }
  ok('前提: 決着する', (await Promise.all(ctx.pages.map((p) => waitFor(p, () => !!window.__G.result(window.__s), null, 8000)))).every(Boolean));
  await sleep(2500);
  const e = await Promise.all(ctx.pages.map((p) => q(p, () => ({ st: document.querySelector('#status')?.innerText.replace(/\s+/g, ' '), res: window.__G.result(window.__s), me: window.__o.me }))));
  await shot(g, 'tower-result');
  ok('4 結果に、10段積んだ人の勝ちと残った幅が出る（両方の画面）', e.every((x) => x.res.winners.join() === String(e[1].me) && x.st.includes(`${Math.round(c.w / 10)}%`)), e);
  return { a, b, c, e };
}
// 読み込み直した画面は、描き直されるまで局面を拾えない。字の大きさを切り替えて描き直させる
async function view0(ctx, p) { await view(ctx, p, 'big', '大きい'); }

/* ---------- 満ち潮の島の目盛り ---------- */
const setSkin = (p, id) => q(p, (id) => { if (id === 'std') delete document.documentElement.dataset.skin; else document.documentElement.dataset.skin = id; }, id);
async function shioDark(ctx) {
  const { ok, sleep, shot, host } = ctx, out = {};
  await from(ctx, { tide: 2 });
  await q(host, () => { const st = document.createElement('style'); st.textContent = '*{transition:none!important;animation:none!important}'; document.head.append(st); });
  for (const id of ['std', 'yoru', 'sumi', 'hoshi']) {
    await setSkin(host, id);
    await sleep(250);
    const pts = await q(host, () => {
      document.querySelector('.sio-seg').scrollIntoView({ block: 'center' });
      const mid = (e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, L = [...document.querySelectorAll('.sio-seg i')], on = L.filter((e) => e.classList.contains('on')), off = L.filter((e) => !e.classList.contains('on')), em = document.querySelector('.sio-seg em').getBoundingClientRect(), s = document.querySelector('.sio-seg').getBoundingClientRect();
      return { on: mid(on[0]), off: mid(off.at(-1)), bg: [s.left + s.width / 2, s.top - 3], em: [em.left + 2, em.top + em.height / 2], n: [on.length, off.length], num: getComputedStyle(document.querySelector('.sio-tide b')).color };
    });
    const b64 = (await host.screenshot({ scale: 'css' })).toString('base64');
    await shot(host, `shio-${id}`);
    const v = await q(host, async ([b64, pts]) => {
      const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
      const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
      const at = ([x, y]) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3), lum = (p) => { const [r, G, b] = p.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * G + 0.0722 * b; }, ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return Math.round((x + 0.05) / (y + 0.05) * 100) / 100; };
      const [on, off, bg, em] = [at(pts.on), at(pts.off), at(pts.bg), at(pts.em)];
      return { on, off, bg, em, '上がった・まだ': ratio(on, off), 'まだ・地': ratio(off, bg), '上がった・地': ratio(on, bg), '残るの字': ratio([255, 255, 255], em), 数字: ratio(pts.num.match(/\d+/g).slice(0, 3).map(Number), bg) };
    }, [b64, pts]);
    out[id] = v;
    ok(`${id}: 上がった目盛りが、まだの目盛りと地から見分けられる`, pts.n[0] === 2 && v['上がった・まだ'] >= 1.8 && v['上がった・地'] >= 1.8, v);
    ok(`${id}: まだの目盛りが、地に沈まない`, v['まだ・地'] >= 1.2, v);
    ok(`${id}: 潮の数字が読める`, v.数字 >= (id === 'std' ? 4 : 4.5), v); // 明るい色の組は、ほかの字と同じ灰色（4.29）
  }
  return out;
}

/* ---------- 答えを見せる間の動き ---------- */
async function shownSteps(ctx, id) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx);
  ok('前提: 1問目が始まる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s.phase === 'open', null, 15000)))).every(Boolean));
  if (id === 'meiro') for (const p of pages) await q(p, () => { const P = CanvasRenderingContext2D.prototype, line = P.lineTo, stroke = P.stroke; let last = null; P.lineTo = function (...a) { last = a; return line.apply(this, a); }; P.stroke = function (...a) { if (last && Math.abs(this.globalAlpha - 0.8) < 0.01) window.__arc = last.map(Math.round); return stroke.apply(this, a); }; }); // 通った道の線（濃さ0.8）の先
  // 答えの手は、ゲームが持っている解き方で作る。ホストが2.2秒で解き、ゲストはあきらめる（水はかりにはあきらめるが無いので、1手むだにして解く）
  const mv = await q(pages[0], async (id) => {
    const M = await import(new URL(`js/games/${id}.js`, location.href).href), s = window.__s, x = s.qs[s.q], b = { q: s.q, ms: 2200 };
    if (id === 'slide') { const seq = M.undoOf(s.size, x.path, 1); return { m: { ...b, t: 'done', seq }, n: seq.length, end: M.solvedBoard(s.size).map((v) => v || '').join() }; }
    if (id === 'meiro') { const seq = M.solve(x, s.size); return { m: { ...b, t: 'done', seq }, n: seq.length }; }
    if (id === 'hitofude') { const path = M.eulerPath(x); return { m: { ...b, t: 'done', path }, n: path.length - 1, end: x.edges.length }; }
    if (id === 'make10') return { m: { ...b, t: 'try', text: x.ex }, n: 3, end: '1:10' };
    return { m: { ...b, t: 'done', ops: x.path }, n: x.path.length, other: { ...b, t: 'done', ops: ['f0', 'e0', ...x.path] }, goal: x.goal };
  }, id);
  const see = {
    slide: () => window.__s.phase === 'shown' ? [...(document.querySelector('.sl-grid')?.children ?? [])].map((e) => e.textContent.trim()).join() : null,
    meiro: () => window.__s.phase === 'shown' ? window.__arc?.join() ?? null : null,
    hitofude: () => window.__s.phase === 'shown' ? document.querySelectorAll('.ft-edge.on').length : null,
    make10: () => { const L = [...document.querySelectorAll('.mk-nums .mk-num')]; return window.__s.phase === 'shown' ? `${L.length}:${L.at(-1)?.textContent}|${document.querySelector('.mk-step')?.textContent ?? ''}` : null; },
    mizu: () => window.__s.phase === 'shown' ? [...document.querySelectorAll('.wq-amt')].map((e) => e.textContent).join() + '|' + (document.querySelector('.wq-count')?.textContent ?? '') : null,
  }[id];
  await act(ctx, pages[0], mv.m);
  await act(ctx, pages[1], mv.other ?? { t: 'pass', q: mv.m.q });
  for (const p of pages) await watch(p, see);
  ok('前提: 答えを見せる場面になる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s.phase === 'shown', null, 8000)))).every(Boolean));
  await sleep(1300);
  await shot(pages[1], `shown-${id}-mid`);
  await sleep(2100);
  await shot(pages[1], `shown-${id}-end`);
  for (const [i, p] of pages.entries()) {
    const L = steps(await watched(p)).filter((x) => x[1] !== null), V = L.map((x) => x[1]), ms = Math.round(L.at(-1)[0] - L[0][0]), last = String(V.at(-1));
    const info = { 段: mv.n, 見えた形: L.length, ms, V: V.length > 14 ? [...V.slice(0, 4), '…', ...V.slice(-3)] : V, end: mv.end };
    ok(`1 ${who(i)}: 1段ずつ進むのが見える`, L.length >= Math.max(3, Math.min(mv.n, 25) * 0.7), info);
    ok(`2 ${who(i)}: 答えを見せる間（3.4秒まで）に最後の形になる`, ms < 3500 && (id === 'slide' ? last === mv.end : id === 'hitofude' ? V.at(-1) === mv.end : id === 'make10' ? last.startsWith(mv.end) && last.includes('③') : id === 'mizu' ? last.includes('できた！') && last.split('|')[0].split(',').includes(`${mv.goal}L`) : new Set(V).size >= mv.n * 0.6), info);
    if (id === 'hitofude') ok(`3 ${who(i)}: 線が減らずに増えていく`, V.slice(1).every((v, k) => v >= V[k]), V);
    out[who(i)] = info;
  }
  if (id === 'meiro') { const e = await Promise.all(pages.map((p) => q(p, () => { const c = document.querySelector('.mz-canvas').getBoundingClientRect(); return [window.__arc[0] / c.width, window.__arc[1] / c.height]; }))); ok('3 両方の画面で、右下のゴールまで伸びる', e.every(([x, y]) => x > 0.85 && y > 0.85), e); }
  return out;
}

/* ---------- 待合室 ---------- */
const hide = (p, on) => q(p, (h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
// ホストが詳細設定の n 番目の「あり／なし」の札を押す（変えた札の字を返す）
const changeRule = (p, n) => q(p, (n) => {
  const d = document.querySelector('#board details.lobby-rules');
  d.open = true;
  const b = [...d.querySelectorAll('[role="switch"]:not([disabled])')][n], t = b.textContent.trim() || b.getAttribute('aria-label');
  b.click();
  return t.slice(0, 24);
}, n);
async function lobbyRules(ctx) {
  const { ok, sleep, shot, host, guests: [g] } = ctx;
  await host.waitForSelector('#board details.lobby-rules');
  await sleep(1500);
  await hide(g, true);
  await sleep(3400);
  const a = await changeRule(host, 0);
  await sleep(700);
  await hide(g, false);
  const got = await waitFor(g, () => !!document.querySelector('.lobby-catchup'), null, 7000), txt = await q(g, () => document.querySelector('.lobby-catchup')?.textContent ?? null);
  await shot(g, 'lobby-rules-band');
  ok('1 見ていない間にルールが変わると、帯に「ルールが1つ変わった」と出る', got && /見ていない間に: .*ルールが1つ変わった/.test(txt), { a, txt });
  ok('2 帯は約6秒で消える', await waitFor(g, () => !document.querySelector('.lobby-catchup'), null, 9000));
  // 見ている間: 畳んだ詳細設定の札
  await q(g, () => { const d = document.querySelector('#board details.lobby-rules'); if (d) d.open = false; window.__lit = []; const f = () => { const L = [...document.querySelectorAll('.rule-lit')].filter((e) => e.offsetParent !== null).map((e) => ({ c: String(e.className), t: e.textContent.trim().slice(0, 24), an: getComputedStyle(e).animationName })); if (L.length) window.__lit.push(...L); requestAnimationFrame(f); }; f(); });
  const b = await changeRule(host, 1);
  await sleep(500);
  await shot(g, 'lobby-rules-lit', { full: true });
  await sleep(1800);
  const lit = await q(g, () => [...new Map(window.__lit.map((x) => [x.c + x.t, x])).values()]), left = await q(g, () => document.querySelectorAll('.rule-lit').length);
  const chip = lit.filter((x) => /rule-chip/.test(x.c)), head = lit.filter((x) => x.c === 'rule-lit'); // 畳んだ中にある設定の行（.flag）にも印が付くが、画面には見えないので数えない
  ok('3 見ている間に変わると、畳んだ詳細設定の、変わった札だけが光る', chip.length === 1 && chip[0].t.includes(b) && chip[0].an !== 'none', { b, lit });
  ok('3 見出しの行も光る', head.length === 1 && head[0].t.includes('詳細設定') && head[0].an !== 'none', { b, lit });
  ok('4 光は1.6秒ほどで消える', left === 0 || (await waitFor(g, () => ![...document.querySelectorAll('.rule-lit')].some((e) => e.getAnimations().some((x) => x.playState === 'running')), null, 2000)), left);
  for (const id of ['yoru', 'hoshi']) { await setSkin(g, id); await sleep(400); await shot(g, `lobby-${id}`, { full: true }); }
  return { a, txt, b, lit };
}
async function lobbyLock(ctx) {
  const { ok, sleep, shot, host, base, code } = ctx;
  await host.locator('button:visible', { hasText: '招待' }).first().click();
  await host.locator('.invite-pop button:visible', { hasText: '鍵をかける' }).first().click();
  await host.fill('#ask-lock', '4649');
  await host.press('#ask-lock', 'Enter');
  await sleep(800);
  await host.keyboard.press('Escape');
  const hostName = await q(host, () => document.querySelector('.lobby-list li.face-self')?.firstChild?.textContent ?? null);
  const c = await host.context().browser().newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage();
  await p.goto(`${base}?room=${code}`);
  await p.waitForSelector('#ask-name');
  ok('前提: 部屋の様子が出る', await waitFor(p, () => /部屋/.test(document.querySelector('.room-peek b')?.textContent ?? ''), null, 9000));
  const v = await q(p, () => document.querySelector('.room-peek').textContent);
  await shot(p, 'lobby-lock-peek');
  ok('1 名前の小窓に 🔒 が付き、人数だけで、作った人の名前は出ない', v.includes('🔒') && /2人/.test(v) && !v.includes('ホスト'), { v, hostName });
  await p.fill('#ask-name', 'さんにんめ');
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#ask-pw', { timeout: 10000 });
  await p.fill('#ask-pw', '0000'); await p.press('#ask-pw', 'Enter');
  await sleep(2000);
  ok('2 まちがったパスワードでは入れない', (await q(host, () => document.querySelectorAll('.lobby-list li[data-m]').length)) === 2);
  await p.waitForSelector('#ask-pw', { timeout: 6000 });
  await p.fill('#ask-pw', '4649'); await p.press('#ask-pw', 'Enter');
  ok('3 正しいパスワードで入れる', await waitFor(host, () => document.querySelector('#board').textContent.includes('さんにんめ'), null, 9000));
  await shot(p, 'lobby-lock-in');
  await c.close();
  return v;
}
async function lobbySig(ctx) {
  const { ok, sleep, shot, host, guests: [g] } = ctx;
  const gid = await q(host, () => document.querySelector('.lobby-list li[data-m]:not(.face-self)').dataset.m);
  const bar = () => q(host, (id) => { const e = document.querySelector(`.lobby-list li[data-m="${id}"] .sig`); return e && { c: e.className, title: e.title || e.getAttribute('aria-label'), col: [...e.querySelectorAll('i')].map((i) => getComputedStyle(i).backgroundColor) }; }, gid);
  ok('1 ふつうは3本（緑）', await waitFor(host, (id) => !!document.querySelector(`.lobby-list li[data-m="${id}"] .sig3`), gid, 15000), await bar());
  const three = await bar();
  await q(host, (id) => { const jp = JSON.parse; window.__mode = 'slow'; JSON.parse = function (...a) { const v = jp.apply(this, a); if (v?.type === 'ping' && v.from === id) { if (window.__mode === 'slow') v.r = 2300; if (window.__mode === 'cut') return null; } return v; }; }, gid);
  ok('2 遅れが1.5秒より長いと2本になる', await waitFor(host, (id) => !!document.querySelector(`.lobby-list li[data-m="${id}"] .sig2`), gid, 15000), await bar());
  const two = await bar();
  await shot(host, 'lobby-sig2');
  await setSkin(host, 'yoru'); await sleep(300); await shot(host, 'lobby-sig2-yoru'); await setSkin(host, 'std');
  await q(host, () => { window.__mode = 'cut'; });
  ok('3 合図が途切れると1本になる', await waitFor(host, (id) => !!document.querySelector(`.lobby-list li[data-m="${id}"] .sig1`), gid, 22000), await bar());
  const one = await bar();
  await shot(host, 'lobby-sig1');
  const cols = [three, two, one].map((x) => x?.col?.[0]);
  ok('4 色が3つとも違う（緑・黄・赤）', new Set(cols).size === 3, cols);
  ok('5 言葉も変わる', two?.title?.includes('2.3秒') && one?.title?.includes('途切れ'), [three, two, one]);
  await q(host, () => { window.__mode = ''; });
  ok('6 戻ると3本に直る', await waitFor(host, (id) => !!document.querySelector(`.lobby-list li[data-m="${id}"] .sig3`), gid, 12000), await bar());
  void g;
  return { three, two, one };
}
// seat が勝つまでの手の並び（2人とも協力した最短）
const winPath = (p, seat) => q(p, (seat) => {
  const G = window.__G, L = [[window.__s, []]], seen = new Set();
  while (L.length) {
    const [s, path] = L.shift();
    if (s.winner !== null) { if (s.winner === seat) return path; continue; }
    if (path.length > 9) return null;
    for (const from of [0, 1]) for (const hand of [0, 1]) { const m = { p: s.turn, t: 'atk', from, to: 1 - s.turn, hand }, t = G.apply(s, m); if (!t) continue; const k = t.turn + JSON.stringify(t.hands) + t.winner; if (!seen.has(k)) { seen.add(k); L.push([t, [...path, m]]); } }
  }
  return null;
}, seat);
async function lobbyCrown(ctx) {
  const { ok, sleep, shot, host, guests: [g], menu } = ctx;
  await from(ctx, { hands: [[0, 1], [2, 4]] }); // どちらの席でも3手までで勝てる形
  for (const n of [1, 2]) {
    if (n === 2) await again(ctx);
    const path = await winPath(host, await q(g, () => window.__o.me));
    if (!path) { ok('前提: ゲストが勝つ手の並びがある', false); return null; }
    for (const { p, ...m } of path) await act(ctx, await seatPage(ctx, p), m);
    ok(`前提: ${n}局目はゲストが勝つ`, (await q(g, () => window.__s.winner === window.__o.me)));
    await sleep(1500);
  }
  await sleep(1500);
  await menu(host, 'みんなで待合室へ');
  await sleep(500);
  await q(host, () => { const b = [...document.querySelectorAll('.invite-pop:not(.closing) button, .leave-pop:not(.closing) button, .ask-pop:not(.closing) button')].find((x) => /待合室へ|戻る/.test(x.textContent) && !/やめ/.test(x.textContent)); b?.click(); });
  ok('前提: 2人とも待合室に戻る', (await Promise.all(ctx.pages.map((p) => p.waitForSelector('.lobby-list li[data-m]', { timeout: 12000 }).then(() => true, () => false)))).every(Boolean));
  await sleep(1200);
  const faces = await Promise.all(ctx.pages.map((p) => q(p, () => [...document.querySelectorAll('.lobby-list li[data-m]')].map((li) => ({ self: li.classList.contains('face-self'), crown: li.querySelector('.face-crown')?.textContent ?? null, flame: li.querySelector('.face-flame')?.textContent ?? null, cut: li.scrollWidth > li.clientWidth + 1 })))));
  await shot(host, 'lobby-crown', { full: true });
  await setSkin(g, 'yoru'); await sleep(300); await shot(g, 'lobby-crown-yoru', { full: true });
  faces.forEach((L, i) => {
    const w = L.find((x) => x.self === (i === 1)), l = L.find((x) => x.self !== (i === 1));
    ok(`1 ${who(i)}: 勝った人の札に 👑 と 🔥2 が付く`, w?.crown === '👑' && w?.flame === '🔥2' && !w.cut, L);
    ok(`2 ${who(i)}: 負けた人の札には付かない`, l && !l.crown && !l.flame, L);
  });
  await q(g, () => document.getElementById('btn-leave').click());
  await g.waitForSelector('.leave-pop:not(.closing)');
  await q(g, () => [...document.querySelectorAll('.leave-pop:not(.closing) .btn')].find((b) => b.textContent.includes('出る')).click());
  await g.waitForSelector('.room-sum', { timeout: 8000 }).catch(() => {});
  await sleep(500);
  const sum = await q(g, () => document.querySelector('.room-sum')?.innerText.replace(/\s+/g, ' ') ?? null);
  await shot(g, 'lobby-sum-yoru');
  ok('3 部屋を出ると、まとめの札に「いちばん勝った: あなた（2勝）」', /2局・2勝/.test(sum ?? '') && /いちばん勝った: あなた（2勝）/.test(sum ?? ''), sum);
  return { faces, sum };
}

/* ---------- お絵描き当てのふりかえり ---------- */
async function oekakiReplay(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await from(ctx);
  for (const t of [0, 1]) {
    ok(`前提: ${t + 1}回目が始まる`, (await Promise.all(pages.map((p) => waitFor(p, (t) => window.__s.phase === 'draw' && window.__s.turn === t, t, 15000)))).every(Boolean));
    const d = await seatPage(ctx, t), o = pages.find((p) => p !== d);
    for (let k = 0; k < 3; k++) {
      const m = await q(d, async ([t, k]) => { const { encode } = await import(new URL('js/games/oekaki.js', location.href).href); return { t: 'line', k: window.__s.dn, g: k, c: k, w: 1, d: encode([...Array(30).keys()].map((i) => [60 + i * 30, 150 + k * 280 + (i % 2 ? 90 : 0) + t * 40])) }; }, [t, k]);
      await act(ctx, d, m);
    }
    const word = await q(o, () => window.__G.topic(window.__s));
    const gm = await q(o, ([w]) => { const s = window.__s, me = window.__o.me; for (const x of [{ t: 'guess', text: w }, { t: 'guess', x: w }, { t: 'guess', w }]) for (const y of [x, { ...x, turn: s.turn }, { ...x, n: s.gn[me] }, { ...x, k: s.gn[me] }, { ...x, turn: s.turn, n: s.gn[me] }, { ...x, turn: s.turn, k: s.gn[me] }]) { let r = null; try { r = window.__G.apply(s, { ...y, p: me }); } catch { /* 形が違う */ } if (r?.correct.includes(me)) return y; } return null; }, [Array.isArray(word) ? word[0] : word]);
    if (!gm) { ok('前提: 答えの手の形が分かる', false, word); return null; }
    await act(ctx, o, gm);
  }
  ok('前提: 決着して、絵が2枚並ぶ', (await Promise.all(pages.map((p) => waitFor(p, () => document.querySelectorAll('.oe-pic canvas').length === 2, null, 15000)))).every(Boolean));
  await sleep(4500); // 出たときに順に引き直す分（1枚1.4秒）が済むまで
  for (const [i, p] of pages.entries()) {
    const v = await q(p, async () => {
      const B = [...document.querySelectorAll('.oe-pic')], C = B.map((b) => b.querySelector('canvas')), wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const ink = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] + d[k + 1] + d[k + 2] < 720) n++; return n; };
      const full = C.map(ink);
      B[0].click(); await wait(450);
      const mid = ink(C[0]);
      B[1].click(); await wait(250);
      const after = ink(C[0]), second = ink(C[1]);
      await wait(1700);
      return { full, mid, after, second, end: C.map(ink) };
    });
    ok(`1 ${who(i)}: 押した絵が、途中から引き直されている`, v.mid > 0 && v.mid < v.full[0] * 0.8 && v.second < v.full[1] * 0.8, v);
    ok(`2 ${who(i)}: 途中で別の絵を押すと、前の絵が描き切られる`, v.after >= v.full[0] * 0.97, v);
    ok(`3 ${who(i)}: 最後は2枚とも描き切られている`, v.end.every((n, k) => n >= v.full[k] * 0.97), v);
    out[who(i)] = v;
  }
  await shot(pages[1], 'oekaki-replay', { full: true });
  return out;
}

/* ---------- ひたいカードの札の取り替え ---------- */
async function hitaiSwap(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await from(ctx);
  const p = await mover(ctx), me = await q(p, () => window.__o.me), o = pages.find((x) => x !== p), was = await q(p, () => window.__s.cards.slice());
  await p.locator('#board button, #controls button', { hasText: '札を取り替える' }).first().click();
  ok('前提: 手が両方に届く', (await Promise.all(pages.map((x) => waitFor(x, (me) => window.__s.swapped[me] !== null, me, 5000)))).every(Boolean));
  await sleep(500);
  const v = await Promise.all([p, o].map((x) => q(x, () => ({ t: document.querySelector('#board').innerText.replace(/\s+/g, ' '), btn: [...document.querySelectorAll('button')].some((b) => b.offsetParent && b.textContent.includes('札を取り替える')), turn: window.__G.turn(window.__s), cards: window.__s.cards }))));
  await shot(p, 'hitai-swap');
  ok('1 自分の番のまま、ボタンが消えて「取り替えました」と出る', v[0].turn === me && !v[0].btn && v[0].t.includes('札を取り替えました'), v[0].t);
  ok('2 相手の画面には「取り替えた」と、新しい札が出る', v[1].t.includes('取り替えた') && v[1].cards[me] !== was[me], v[1].t);
  for (let k = 0; k < 6 && (await q(p, () => window.__s.phase)) !== 'end'; k++) await act(ctx, await mover(ctx), await q(p, () => ({ t: 'bet', r: window.__s.round })));
  await sleep(1800);
  const e = await Promise.all(pages.map((x) => q(x, () => document.querySelector('#board').innerText.replace(/\s+/g, ' '))));
  await shot(o, 'hitai-swap-end');
  ok('3 勝負がつくと、取り替える前の札が両方の画面に出る', e.every((t) => t.includes('取り替える前')), e);
  return e;
}
