// 2026-12-26 の確かめ（人が2〜3人の別々の端末での判定。docs/未確認のもの.md の、画面に出さないブラウザで決まる分）。tools/probe-kit.mjs の形。
// 流し方: JOBS=1 CHECK_RECORD=0 node tools/run-checks.mjs tools/probes/unverified-1226-u3.mjs [名前…]
//   tt-first     … たたいてかぶってじゃんけん: 2人が押す時刻を 0.1〜0.5秒ずらし、手が見えてから押すまでが短い方が勝つか。部屋を作った人には、ゲストの手を遅らせて後から届ける回も入れる
//   tn-first     … 展開図あて: 同じ形で、正解を押すまでが短い人が「いちばん速かったのは」になるか（速い人がまちがえた問題・ゲストの答えが後から届く問題も）
//   kg-race      … 金魚すくい（みんなで1つ）: 同じ金魚を約0.15秒差ですくい、遅かった人の画面に「先を越された…」と相手の色の輪が出て、点が戻るか
//   bm-aim       … 2色爆弾（送る相手: 選べる）: 3人で、名前の札を押してねらい、枠をいっぱいにすると、ねらった人の盤にだけ爆弾が降るか
//   kb-limit     … 株トレーダー（株の数に限り）: 残り1株を2人が同時に続けて押したあと、両方の画面の持ち株・持ち金・残り・押せる押せないがそろうか
//   dm-turret    … 弾幕回避（やられたら砲台）: 落ちた人が撃った弾が、ほかの人の画面に白い輪の弾で出て当たるか。落ちた所から命中の線が出るか
//   dm-dark      … 同じ形で暗やみあり（大砲と砲台の弾の見え方の絵を撮る）
//   yk-rescue    … 雪合戦（助け合い）: 倒れた味方まで歩いて触ると、3つの画面で起き上がり、起きた人が自分の画面で歩けるか。倒れた所のずれも測る
//   dt-skull     … 点と線（どくろの四角）: 両方の人が閉じたどくろ・まだのどくろ・金の四角がある盤を描き、いつもの色と暗い色の3つで、ふちと絵文字が地と見分けられるか
//   dr-late      … だるまさんがころんだ（鬼は人が交代で）: 受け取りを 0.3・0.6・1秒遅らせても、振り向いたのが見えてから 0.25秒で離せば見つからず、0.6秒なら見つかるか
// 部品: 読み込むファイルに1行足すのは page.route で差し替える（arm。app/ は変えない）。通信の遅れは net.js の受け取りを順番のまま遅らせて作る（lag）。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

// 環境変数 PROBE_APP=<フォルダ> で、見せる app/ を差し替える（直す前の版や、壊した写しと見比べるとき）
const APP = process.env.PROBE_APP ? ['--app', process.env.PROBE_APP] : [];
export const checks = {
  'tt-first': { game: 'tataite', args: ['--rule', 'rounds=5'], max: 170 },
  'tn-first': { game: 'tenkai', args: ['--rule', 'rounds=5', '--rule', 'level=hard'], max: 170 },
  'kg-race': { game: 'kingyo', args: ['--rule', 'share=true'], max: 170 },
  'bm-aim': { game: 'bombs', args: ['--guests', '2', '--rule', 'aim=pick', '--rule', 'lives=5'], max: 180 },
  'kb-limit': { game: 'kabu', args: ['--rule', 'limit=true'], max: 170 },
  'dm-turret': { game: 'danmaku', args: ['--guests', '2', '--cpus', '2', '--rule', 'turret=on', '--rule', 'level=easy'], max: 180 },
  'dm-dark': { game: 'danmaku', args: ['--guests', '2', '--cpus', '2', '--rule', 'turret=on', '--rule', 'level=easy', '--rule', 'dark=on'], max: 180 },
  'yk-rescue': { game: 'yuki', args: ['--guests', '2', '--rule', 'rescue=true', '--rule', 'lives=1', '--rule', 'walls=0'], max: 180 },
  'dt-skull': { game: 'dots', args: ['--guests', '0', '--rule', 'size=5', '--rule', 'skull=true', '--rule', 'gold=true'], max: 120 },
  'dr-late': { game: 'daruma', args: ['--rule', 'oni=human', '--rule', 'length=long'], max: 180 },
};
for (const c of Object.values(checks)) c.args.push(...APP);
export default kit({
  'tt-first': ttFirst, 'tn-first': tnFirst, 'kg-race': kgRace, 'bm-aim': bmAim, 'kb-limit': kbLimit, 'dm-turret': dmTurret, 'dm-dark': dmTurret, 'yk-rescue': ykRescue, 'dt-skull': dtSkull, 'dr-late': drLate,
});

/* ---------- 部品 ---------- */

// 全員の画面で、net.js の受け取りに遅れを作れるようにし、ゲームのファイルの中の覚え（names）を window.__g() で読めるようにして読み直す
async function arm({ pages, host, sleep }, file, names) {
  for (const p of pages) {
    const patch = (glob, f) => p.route(glob, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: f(await res.text()) }); });
    await patch('**/js/net.js*', (t) => {
      const a = 'if (msg.from === myId) { onSelf?.(msg); return; }';
      if (t.split(a).length !== 2) throw new Error('net.js の差し替える行が1つでない');
      return t.replace(a, () => 'if (msg.from !== myId && globalThis.__late?.(msg, onMessage)) return; ' + a);
    });
    if (names) await patch(`**/js/games/${file}.js*`, (t) => `${t}\nglobalThis.__g = () => ({ ${names.join(', ')} });\n`);
    await p.reload();
    await p.waitForSelector('#screen-play:not([hidden])', { timeout: 20000 });
    await q(p, () => { // 遅れ（window.__lag ミリ秒）。順番は変えない
      window.__lag = 0; window.__lagTo = 0; window.__got = [];
      globalThis.__late = (m, pass) => {
        const now = performance.now();
        if (!window.__lag && now >= window.__lagTo) return false;
        window.__lagTo = Math.max(window.__lagTo + 0.1, now + window.__lag);
        setTimeout(() => pass(m), window.__lagTo - now);
        return true;
      };
    });
    await sleep(1200);
  }
  await host.waitForSelector('#dock button:has-text("始める")', { timeout: 20000 });
}
const lag = (p, ms) => q(p, (ms) => { window.__lag = ms; }, ms);
const seatOf = (p) => q(p, () => window.__o.me);
const state = (p, f, arg) => q(p, new Function('arg', `const s = window.__s, o = window.__o; return (${f});`), arg);
// canvas に描いた字と、ふちだけの丸（輪）を時刻つきで書き留める
const armCanvas = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype, arc = P.arc, stroke = P.stroke, text = P.fillText, begin = P.beginPath, line = P.lineTo, move = P.moveTo;
  window.__cv = [];
  const put = (x) => { window.__cv.push({ at: Date.now(), ...x }); if (window.__cv.length > 20000) window.__cv.splice(0, 10000); };
  let last = null, seg = null;
  P.beginPath = function (...a) { last = null; seg = null; return begin.apply(this, a); };
  P.moveTo = function (...a) { seg = { from: a, to: null }; return move.apply(this, a); };
  P.lineTo = function (...a) { if (seg) seg = seg.to ? null : { from: seg.from, to: a }; return line.apply(this, a); };
  P.arc = function (...a) { last = { x: a[0], y: a[1], r: a[2], full: (a[4] ?? 0) > 6 }; return arc.apply(this, a); };
  P.stroke = function (...a) {
    if (last?.full) put({ k: 'ring', ...last, col: String(this.strokeStyle) });
    else if (seg?.to) put({ k: 'line', from: seg.from, to: seg.to, col: String(this.strokeStyle) });
    return stroke.apply(this, a);
  };
  P.fillText = function (...a) { put({ k: 'text', t: String(a[0]), x: a[1], y: a[2] }); return text.apply(this, a); };
});
const sawText = (p, part, since = 0) => q(p, ({ part, since }) => window.__cv.some((x) => x.k === 'text' && x.at >= since && x.t.includes(part)), { part, since });
// 部品の場所。盤の描き直しと重なると、その瞬間だけ取れない（null）ので、取れるまで少し待つ
const place = async (loc) => { for (let i = 0; i < 40; i++) { const b = await loc.boundingBox({ timeout: 1000 }).catch(() => null); if (b) return b; await new Promise((r) => setTimeout(r, 40)); } throw new Error(`場所が取れない: ${loc}`); };
const box = (p, sel = '#board canvas') => place(p.locator(sel).first());
const until = async (fn, ms, every = 60) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, every)); } };
const same = (a) => a.every((x) => JSON.stringify(x) === JSON.stringify(a[0]));

/* ---------- たたいてかぶってじゃんけん ---------- */
async function ttFirst(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  await arm(ctx, 'tataite', null);
  for (const p of pages) {
    await grabState(p, 'tataite');
    // 手が見えた時刻（たたく・かぶるが押せるようになった時）から押すまでを、ゲームの数え方とは別に測る。acts に入った順も書き留める
    await q(p, () => {
      window.__shown = {}; window.__press = {}; window.__order = {};
      const see = () => {
        const s = window.__s;
        if (s?.phase === 'act' && document.querySelector('.tt-act:not([disabled])') && window.__shown[s.r] === undefined) window.__shown[s.r] = performance.now();
        if (s && s.r >= 0) s.acts.forEach((a, i) => { const L = (window.__order[s.r] ??= []); if (a && !L.includes(i)) L.push(i); });
      };
      new MutationObserver(see).observe(document.getElementById('board'), { subtree: true, childList: true, attributes: true });
      document.addEventListener('pointerdown', (e) => { if (e.target.closest?.('.tt-act')) window.__press[window.__s.r] = performance.now(); }, true);
    });
  }
  await startGame(ctx);
  // 回ごとの筋書き: 勝つ人（0 = 部屋を作った人）・2人が押すまで（部屋を作った人, ゲスト）・ゲストの手を部屋を作った人へ遅らせる長さ
  const plan = [
    { win: 0, at: [400, 700], lag: 0 }, // 勝った人が0.3秒先 → たたいた
    { win: 0, at: [750, 600], lag: 500 }, // 負けた人が0.15秒先だが、届くのは後 → 守った
    { win: 1, at: [750, 600], lag: 500 }, // 勝った人（ゲスト）が0.15秒先だが、届くのは後 → たたいた
    { win: 1, at: [400, 900], lag: 0 }, // 負けた人（部屋を作った人）が0.5秒先 → 守った
    { win: 0, at: [600, 700], lag: 0 }, // 勝った人が0.1秒先 → たたいた
  ];
  const seats = await Promise.all(pages.map(seatOf)).catch(() => null) ?? [];
  const out = [];
  for (let r = 0; r < plan.length; r++) {
    const c = plan[r];
    if (!await waitFor(host, (r) => window.__s?.phase === 'pick' && window.__s.r === r, r, 15000)) { ok(`前提: ${r + 1}回目が始まる`, false); break; }
    await waitFor(g, (r) => window.__s?.phase === 'pick' && window.__s.r === r, r, 5000);
    if (!seats.length) seats.push(...await Promise.all(pages.map(seatOf)));
    await lag(host, c.lag);
    const hand = (i) => (i === c.win ? 0 : 1); // ✊ が ✌️ に勝つ
    await Promise.all(pages.map((p, i) => p.locator('.tt-hand').nth(hand(i)).click({ timeout: 3000 }).catch(() => {})));
    await Promise.all(pages.map(async (p, i) => {
      await p.waitForSelector('.tt-act:not([disabled])', { timeout: 6000 });
      const b = await place(p.locator(i === c.win ? '.tt-act.hit' : '.tt-act.cover'));
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      const wait = await q(p, ({ r, at }) => at - (performance.now() - window.__shown[r]), { r, at: c.at[i] });
      await sleep(Math.max(0, wait));
      await p.mouse.down(); await p.mouse.up();
    }));
    await Promise.all(pages.map((p) => waitFor(p, (r) => window.__s.log.length > r, r, 6000)));
    await lag(host, 0);
    const v = await Promise.all(pages.map((p) => q(p, (r) => ({
      last: window.__s.log[r]?.[0], scores: window.__s.scores.slice(), mine: Math.round(window.__press[r] - window.__shown[r]), order: window.__order[r],
      row: document.querySelector('.tt-res')?.innerText.replace(/\s+/g, ' ') ?? null,
    }), r)));
    if (r === 1) { await shot(host, 'tt-first-host'); await shot(g, 'tt-first-guest'); }
    const real = v.map((x) => x.mine), fast = real[0] < real[1] ? 0 : 1; // 自分の画面で測った、押すまでの長さ
    const L = v[0].last;
    const ms = L ? pages.map((_, i) => L.acts[L.pair.indexOf(seats[i])]?.ms ?? null) : null;
    out.push({ r, real, ms, order: v[0].order, kind: L?.kind, by: L ? seats.indexOf(L.by) : null, fast, row: v.map((x) => x.row), scores: v.map((x) => x.scores), lag: c.lag });
  }
  console.log(JSON.stringify(out));
  ok('前提: 5回とも2人が押した', out.length === 5 && out.every((x) => x.ms?.every((m) => m !== null)), out);
  ok('前提: 押した差が0.02秒以上ある回ばかり（混んだ PC では、押す時刻が数十ミリ秒ずれる）', out.every((x) => Math.abs(x.real[0] - x.real[1]) >= 20), out.map((x) => x.real));
  ok('1 どの回も、自分の画面で手が見えてから先に押した人が決め手になる', out.every((x) => x.by === x.fast), out.map((x) => [x.real, x.by]));
  ok('2 勝った人が先なら「たたいた」、負けた人が先なら「守った」', out.every((x, r) => x.kind === (x.fast === plan[r].win ? 'hit' : 'guard')), out.map((x) => x.kind));
  ok('3 ゲストの手が後から届いた回があり、そこでも先に押したゲストが決め手', out.filter((x) => x.lag && x.order[0] === seats[0] && x.fast === 1 && x.by === 1).length >= 2, out.map((x) => ({ order: x.order, seats, by: x.by })));
  ok('4 画面に出る速さが、押すまでの長さと0.08秒以内で合う', out.every((x) => x.ms.every((m, i) => Math.abs(m - x.real[i]) <= 80)), out.map((x) => [x.ms, x.real]));
  ok('5 2つの画面で点が同じ', out.every((x) => same(x.scores)), out.map((x) => x.scores));
  return out.map((x) => ({ 押すまで: x.real, 決め手: x.by === 0 ? '部屋を作った人' : 'ゲスト', 結果: x.kind, 届いた順: x.order.map((p) => seats.indexOf(p)) }));
}

/* ---------- 展開図あて ---------- */
async function tnFirst(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  await arm(ctx, 'tenkai', null);
  for (const p of pages) {
    await grabState(p, 'tenkai');
    await q(p, () => { // 展開図が押せるようになってから押すまでを、ゲームの数え方とは別に測る
      window.__shown = {}; window.__press = {}; window.__order = {};
      const see = () => {
        const s = window.__s;
        if (s?.phase === 'open' && document.querySelector('.tn-choice:not([disabled])') && window.__shown[s.q] === undefined) window.__shown[s.q] = performance.now();
        if (s && s.q >= 0) for (let i = 0; i < s.n; i++) { const L = (window.__order[s.q] ??= []); if ((s.solved[i] !== null || s.miss[i]) && !L.includes(i)) L.push(i); }
      };
      new MutationObserver(see).observe(document.getElementById('board'), { subtree: true, childList: true, attributes: true });
      document.addEventListener('pointerdown', (e) => { if (e.target.closest?.('.tn-choice')) window.__press[window.__s.q] = performance.now(); }, true);
    });
  }
  await startGame(ctx);
  // 問題ごとの筋書き: 2人が押すまで（部屋を作った人, ゲスト）・まちがえる人・ゲストの答えを部屋を作った人へ遅らせる長さ
  const plan = [{ at: [900, 1200], lag: 0 }, { at: [1200, 1050], lag: 500 }, { at: [1200, 1100], lag: 500 }, { at: [800, 1300], lag: 0, miss: 0 }, { at: [900, 1400], lag: 0 }];
  let seats = null;
  const out = [];
  for (let n = 0; n < plan.length; n++) {
    const c = plan[n];
    if (!(await Promise.all(pages.map((p) => waitFor(p, (n) => window.__s?.phase === 'open' && window.__s.q === n, n, 15000)))).every(Boolean)) { ok(`前提: ${n + 1}問目が始まる`, false); break; }
    seats ??= await Promise.all(pages.map(seatOf));
    await lag(host, c.lag);
    const side = await state(host, 's.qs[s.q].side');
    await Promise.all(pages.map(async (p, i) => {
      const e = p.locator('.tn-choice').nth(c.miss === i ? (side + 1) % 4 : side);
      await e.scrollIntoViewIfNeeded();
      const b = await place(e);
      await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await sleep(Math.max(0, await q(p, ({ n, at }) => at - (performance.now() - window.__shown[n]), { n, at: c.at[i] })));
      await p.mouse.down(); await p.mouse.up();
    }));
    await Promise.all(pages.map((p) => waitFor(p, (n) => window.__s.log.length > n, n, 8000)));
    await lag(host, 0);
    const v = await Promise.all(pages.map((p) => q(p, (n) => ({ last: window.__s.log[n], scores: window.__s.scores.slice(), mine: Math.round(window.__press[n] - window.__shown[n]), order: window.__order[n], text: document.querySelector('#board .kj-card .kj-sub')?.textContent ?? null, chips: [...document.querySelectorAll('#board .pt-extra')].map((e) => e.textContent.trim()) }), n)));
    if (n === 1) { await shot(host, 'tn-first-host'); await shot(g, 'tn-first-guest'); }
    const real = v.map((x) => x.mine), right = [0, 1].filter((i) => i !== c.miss), want = right.sort((a, b) => real[a] - real[b])[0];
    out.push({ n, real, want, win: v.map((x) => x.last?.winners.map((p) => seats.indexOf(p))), ms: seats.map((p) => v[0].last?.solved[p]), order: v[0].order.map((p) => seats.indexOf(p)), text: v.map((x) => x.text), chips: v.map((x) => x.chips), scores: v.map((x) => x.scores), lag: c.lag, miss: c.miss ?? null });
  }
  console.log(JSON.stringify(out));
  const names = [['あなた', 'ゲスト1'], ['ホスト', 'あなた']]; // 画面ごとの、[部屋を作った人, ゲスト] の呼び名
  ok('前提: 5問とも2人が押した（差は0.02秒以上）', out.length === 5 && out.every((x) => x.real.every(Number.isFinite) && Math.abs(x.real[0] - x.real[1]) >= 20), out.map((x) => x.real));
  ok('1 どの問題も、展開図が見えてから正解を押すまでが短い人が一番になる（2つの画面とも）', out.every((x) => x.win.every((w) => w?.length === 1 && w[0] === x.want)), out.map((x) => [x.real, x.want, x.win]));
  ok('2 ゲストの答えが後から届いた問題でも、先に押したゲストが一番', out.filter((x) => x.lag && x.order[0] === 0 && x.want === 1).length >= 2, out.map((x) => [x.lag, x.order, x.want]));
  ok('3 2つの画面に「いちばん速かったのは」その人の名前が出る', out.every((x) => x.text.every((t, i) => t === `いちばん速かったのは ${names[i][x.want]}`)), out.map((x) => x.text));
  ok('4 出る秒が、押すまでの長さと0.08秒以内で合い、点が2つの画面で同じ', out.every((x) => x.ms.every((m, i) => (i === x.miss ? m === null : Math.abs(m - x.real[i]) <= 80)) && same(x.scores)), out.map((x) => [x.ms, x.real, x.scores]));
  return out.map((x) => ({ 押すまで: x.real, 一番: x.want === 0 ? '部屋を作った人' : 'ゲスト', まちがえた人: x.miss, 届いた順: x.order }));
}

/* ---------- 金魚すくい（みんなで1つ） ---------- */
async function kgRace(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot, timeLeft } = ctx;
  await arm(ctx, 'kingyo', ['loc', 'ui']);
  for (const p of pages) { await grabState(p, 'kingyo'); await armCanvas(p); }
  await startGame(ctx);
  ok('前提: みんなで1つの水そうで始まる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play' && window.__s.share === true && !!window.__g().loc, null, 15000)))).every(Boolean));
  const seats = await Promise.all(pages.map(seatOf));
  await sleep(700);
  // 点の動きを、札の数字が変わるたびに書き留める
  for (const p of pages) await q(p, (me) => {
    window.__pts = [];
    const see = () => { const v = document.querySelectorAll('#board .pt-score')[me]?.textContent.trim(); if (v !== undefined && window.__pts.at(-1) !== v) window.__pts.push(v); };
    see();
    new MutationObserver(see).observe(document.getElementById('board'), { subtree: true, childList: true, characterData: true });
  }, await seatOf(p));
  // 両方の画面で出ていて、近くにほかの金魚がいない1匹の、ms ミリ秒あとの場所（その画面の時計で）
  const aimAt = (p, slot, ms) => q(p, async ({ slot, ms }) => {
    const K = await import(new URL('js/games/kingyo.js', location.href).href), { since } = await import(new URL('js/games/party.js', location.href).href);
    const s = window.__s, { loc } = window.__g(), t = since(loc.key) + ms;
    const at = (i) => K.posOf(K.fishOf(s.seed, i, loc.gen[i], false), t);
    const up = [...Array(K.NF).keys()].filter((i) => loc.back[i] <= t - 700);
    const lone = (i) => { const a = at(i); return a[0] > 0.12 && a[0] < 0.88 && a[1] > 0.1 && a[1] < 0.6 && up.every((j) => j === i || Math.hypot(at(j)[0] - a[0], at(j)[1] - a[1]) > 0.17); };
    const i = slot ?? up.find(lone);
    return i === undefined ? null : { i, g: loc.gen[i], at: at(i), v: K.KINDS[K.fishOf(s.seed, i, loc.gen[i], false).kind].v };
  }, { slot, ms });
  // 2つの画面の時計のずれ（始まりの知らせが届いた時刻が違う。先・後はそれぞれの時計で決まる）
  const clock = (p) => q(p, async () => Date.now() - (await import(new URL('js/games/party.js', location.href).href)).since(window.__g().loc.key));
  const begun = await Promise.all(pages.map(clock)); // その画面の 0ミリ秒が、いつか
  const rounds = [];
  for (const [n, first] of [[0, 1], [1, 0], [2, 1], [3, 0]]) { // first: 先にすくう画面（0 = 部屋を作った人）
    if (timeLeft() < 15000) break;
    const pick = await until(() => aimAt(host, undefined, 500), 6000, 200);
    if (!pick) break;
    const later = 1 - first, gap = 150;
    const at = [450, 450]; // 今から何ミリ秒あとに持ち上げるか（それぞれの時計で gap だけ差が付くように）
    at[later] += gap + begun[later] - begun[first];
    const least = Math.min(...at); if (least < 400) at.forEach((_, i) => { at[i] += 400 - least; });
    await Promise.all(pages.map((p) => lag(p, 900))); // 相手のすくった知らせが、自分がすくうまでに届かないように
    const before = await Promise.all(pages.map((p, i) => state(p, 's.scores[arg]', seats[i])));
    await Promise.all(pages.map((p) => q(p, () => { window.__pts.splice(0, window.__pts.length - 1); })));
    const t0 = Date.now();
    await Promise.all(pages.map(async (p, i) => {
      const a = await aimAt(p, pick.i, at[i]), b = await box(p);
      await p.mouse.move(b.x + a.at[0] * b.width, b.y + a.at[1] * b.width);
      await p.mouse.down();
      await sleep(Math.max(0, at[i] - (Date.now() - t0)));
      await p.mouse.up();
    }));
    const took = await Promise.all(pages.map((p) => q(p, () => { const l = window.__g().loc; const x = l.scoops.at(-1); return x ? { n: l.scoops.length, f: x.f, ms: x.ms, v: x.v } : null; })));
    const key = `${pick.i}:${pick.g}`;
    const both = took.every((x) => x?.f?.some(([i, gen]) => i === pick.i && gen === pick.g));
    // 遅かった人の画面に字が出るのを待つ
    const msFirst = took.every(Boolean) ? (took[0].ms < took[1].ms ? 0 : 1) : null, loser = msFirst === null ? later : 1 - msFirst;
    const text = await until(() => sawText(pages[loser], '先を越された', t0), 4000);
    if (text && !rounds.some((x) => x.text)) { await shot(pages[loser], 'kg-race-late'); await shot(pages[1 - loser], 'kg-race-first'); }
    await Promise.all(pages.map((p) => lag(p, 0)));
    await sleep(1500);
    const v = await Promise.all(pages.map((p, i) => q(p, ({ me, key }) => ({ own: window.__s.own[key], score: window.__s.scores[me], all: window.__s.scores.slice(), pts: window.__pts.slice(), lost: window.__g().loc.lost.size }), { me: seats[i], key })));
    const ring = await q(pages[loser], ({ t0 }) => window.__cv.filter((x) => x.k === 'ring' && x.at >= t0 && !x.col.startsWith('rgba(255') && x.r > 0.08 && x.r < 0.2 && x.col !== '#d23b3b').length, { t0 });
    const wrong = await sawText(pages[1 - loser], '先を越された', t0);
    rounds.push({ n, first, both, ms: took.map((x) => x?.ms), kinds: took.map((x) => x?.f?.length), v: took.map((x) => x?.v), before, loser, text: !!text, ring, wrong, own: v.map((x) => x.own), score: v.map((x) => x.score), all: v.map((x) => x.all), pts: v.map((x) => x.pts), one: both && took.every((x) => x.f.length === 1) });
    await sleep(500);
  }
  console.log(JSON.stringify(rounds));
  const race = rounds.filter((x) => x.both);
  ok('前提: 同じ金魚を2人ともすくった回が2回以上（先の人が両方の画面で1回ずつ以上）', race.length >= 2 && new Set(race.map((x) => x.loser)).size === 2, rounds.map((x) => ({ both: x.both, loser: x.loser })));
  ok('1 金魚は、すくった時刻の早い人のものになる（2つの画面で同じ）', race.every((x) => same(x.own) && x.own[0]?.[0] === seats[1 - x.loser]), race.map((x) => x.own));
  ok('2 遅かった人の画面に「先を越された…」が出る', race.every((x) => x.text), race.map((x) => x.text));
  ok('3 先にすくった人の画面には出ない', race.every((x) => !x.wrong), race.map((x) => x.wrong));
  ok('4 遅かった人の点は、いったん増えてから元に戻る', race.filter((x) => x.one).every((x) => x.score[x.loser] === x.before[x.loser] && x.pts[x.loser].length >= 3), race.map((x) => ({ before: x.before, score: x.score, pts: x.pts })));
  ok('5 先の人の点は増えたまま・2つの画面で点が同じ', race.every((x) => x.score[1 - x.loser] === x.before[1 - x.loser] + x.v[1 - x.loser] && same(x.all)), race.map((x) => ({ all: x.all, v: x.v })));
  ok('6 すくわれた所に、先の人の色の輪が出る', race.every((x) => x.ring > 0), race.map((x) => x.ring));
  return race.map((x) => ({ 差ms: Math.abs(x.ms[0] - x.ms[1]), 遅い人の点: x.pts[x.loser], 先の人の点: x.pts[1 - x.loser] }));
}

/* ---------- 2色爆弾（送る相手: 選べる） ---------- */
async function bmAim(ctx) {
  const { host, guests: [a, b], pages, ok, sleep, shot, timeLeft } = ctx;
  await arm(ctx, 'bombs', ['ui']);
  for (const p of pages) { await grabState(p, 'bombs'); await armCanvas(p); }
  await startGame(ctx);
  ok('前提: 「選べる」で始まる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play' && window.__s.rules.aim === 'pick' && !!window.__g().ui, null, 15000)))).every(Boolean));
  const seats = await Promise.all(pages.map(seatOf)); // [部屋を作った人, a, b]
  // 送られる側の2人の盤では、ふつうに出てくる爆弾を片付け続ける（脱落しないように）。届いた爆弾（inc）は数えてから片付ける
  for (const p of [host, b]) await q(p, () => {
    window.__inc = [];
    setInterval(() => {
      const u = window.__g().ui, now = performance.now();
      for (const x of u.bombs) if (x.inc && !window.__inc.some((y) => y.b === x)) window.__inc.push({ b: x, at: Date.now(), t: now });
      u.bombs = u.bombs.filter((x) => x.inc && now - window.__inc.find((y) => y.b === x).t < 5000);
    }, 30);
  });
  await q(a, () => { window.__inc = []; });
  const incOf = (p) => q(p, () => window.__inc.length);
  // a の画面で爆弾を1つ、同じ色の枠へマウスで運ぶ（枠は box = 0 上の5・1 下の10）
  const carry = async (want) => {
    const v = await q(a, (want) => {
      const { ui: u } = window.__g();
      const L = u.bombs.filter((x) => !x.fall && x !== u.held && (want === null || x.c === want.c)).sort((x, y) => x.born + x.fuse - y.born - y.fuse)[0];
      return L ? { c: L.c, x: L.x + L.vx * 0.05, y: L.y + L.vy * 0.05 } : null;
    }, want);
    if (!v) return null;
    const r = await box(a), at = (x, y) => [r.x + x * r.width, r.y + y * r.width];
    const to = [v.c === 0 ? 0.125 : 0.875, want?.big ? 0.92 : 0.39];
    await a.mouse.move(...at(v.x, v.y)); await a.mouse.down();
    await a.mouse.move(...at((v.x + to[0]) / 2, (v.y + to[1]) / 2)); await a.mouse.move(...at(...to)); await a.mouse.up();
    return v;
  };
  const names = await q(a, () => window.__o.names);
  const out = [];
  // 1回目は5個とも運ぶ。2回目からは、あと1個の所から（枠の数だけ先に入れておく）。最後は10の枠
  const plan = [{ to: 2 }, { to: 0 }, { to: 0, again: true }, { to: 2 }, { to: 2, again: true, big: true }];
  for (const [i, c] of plan.entries()) {
    const target = seats[c.to], other = pages[c.to === 0 ? 2 : 0], tp = pages[c.to];
    if (!c.again) { // 名前の札を押してねらう（続けて同じ人をねらうときは押さない）
      await a.locator('#board .cc-opp').nth(target).click();
      await sleep(80);
    }
    const chip = await q(a, (p) => { const e = document.querySelectorAll('#board .cc-opp')[p]; return { aim: e.classList.contains('aim'), pressed: e.getAttribute('aria-pressed') }; }, target);
    const was = { sent: await state(a, 's.sent[arg]', seats[1]), inc: await Promise.all(pages.map((p) => state(host, 's.inc.slice()'))), seen: [await incOf(host), await incOf(b)] };
    const t0 = Date.now();
    if (i) await q(a, (big) => { const u = window.__g().ui; u.counts = big ? [0, 9, 0, 9] : [4, 0, 4, 0]; }, !!c.big);
    let moved = 0;
    while (timeLeft() > 12000 && (await q(a, () => window.__g().ui.sends)) <= was.sent && Date.now() - t0 < 45000) { if (await carry(c.big ? { big: true, c: (await q(a, () => window.__g().ui.bombs.find((x) => !x.fall)?.c)) ?? 0 } : null)) moved++; else await sleep(120); }
    const k = c.big ? 10 : 5;
    const got = await until(() => q(tp, (n) => window.__inc.length >= n, was.seen[c.to === 0 ? 0 : 1] + k), 9000, 100);
    if (i === 0 || c.big) { await shot(a, `bm-aim-${i}-from`); await shot(tp, `bm-aim-${i}-to`); await shot(other, `bm-aim-${i}-other`); }
    await sleep(500);
    const now = await Promise.all(pages.map((p) => state(p, '({ inc: s.inc.slice(), last: s.log.at(-1), out: s.out.slice() })')));
    out.push({ i, target, k, moved, chip, got: !!got, inc: now.map((x) => x.inc.map((v, p) => v - was.inc[0][p])), last: now.map((x) => x.last), seen: [await incOf(host) - was.seen[0], await incOf(b) - was.seen[1]], text: await sawText(a, `${names[target]}へ ${k}個 発射！`, t0), told: await sawText(tp, `${names[seats[1]]}から ${k}個！`, t0), out: now[0].out });
  }
  console.log(JSON.stringify(out));
  ok('前提: 5回とも枠をいっぱいにできた（だれも脱落していない）', out.length === 5 && out.every((x) => x.last[0]?.k === x.k && x.out.every((v) => v === null)), out);
  ok('1 名前の札を押すと、ねらっている印が付く（続けて送るときも残る）', out.every((x) => x.chip.aim && x.chip.pressed === 'true'), out.map((x) => x.chip));
  ok('2 3つの画面とも、ねらった人にだけ届いた数が増える', out.every((x) => x.inc.every((v) => v.every((n, p) => n === (p === x.target ? x.k : 0)))), out.map((x) => [x.target, x.inc]));
  ok('3 ねらった人の盤にだけ、その数の爆弾が降ってくる', out.every((x) => x.got && x.seen[x.target === seats[0] ? 0 : 1] === x.k && x.seen[x.target === seats[0] ? 1 : 0] === 0), out.map((x) => [x.target, x.seen]));
  ok('4 送った画面に「○○へ◯個 発射！」、届いた画面に「○○から◯個！」が出る', out.every((x) => x.text && x.told), out.map((x) => [x.text, x.told]));
  return out.map((x) => ({ ねらい: names[x.target], 枠: x.k, 運んだ数: x.moved, 届いた数: x.seen }));
}

/* ---------- 株トレーダー（株の数に限り） ---------- */
async function kbLimit(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  await arm(ctx, 'kabu', ['ui']);
  for (const p of pages) await grabState(p, 'kabu');
  await startGame(ctx);
  ok('前提: 株の数に限りで取引が始まる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'open' && window.__s.rules.limit === true, null, 15000)))).every(Boolean));
  const seats = await Promise.all(pages.map(seatOf));
  await sleep(400);
  // いちばん安い会社。ボタンはマウスで押す
  const c = await q(host, () => { const s = window.__s; let c = 0; for (let i = 1; i < s.px.length; i++) if (s.px[i][0] < s.px[c][0]) c = i; return c; });
  const at = async (p, sel) => { const e = p.locator('#board ' + sel).nth(c); await e.scrollIntoViewIfNeeded(); const b = await place(e); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const press = async (p, sel, n = 1, every = 60) => { await p.mouse.move(...await at(p, sel)); for (let i = 0; i < n; i++) { await p.mouse.down(); await p.mouse.up(); if (i < n - 1) await sleep(every); } };
  const total = (p) => state(p, 's.hold.reduce((a, h) => a + h[arg], 0)', c);
  // 画面に出ている数と局面（残り・持ち株・持ち金・買うが押せるか・送り直しを待つ手の数）
  const look = (p, i) => q(p, ({ c, me }) => {
    const s = window.__s, pn = document.querySelectorAll('#board .kbu-co')[c], u = window.__g().ui;
    return {
      hold: s.hold.map((h) => h[c]), cash: s.cash.slice(), trades: s.trades.length,
      shown: { held: Number(pn.querySelector('.kbu-held b')?.textContent), left: pn.querySelector('.kbu-left-n')?.textContent ?? null, cash: Number(document.querySelector('.kbu-cash b')?.textContent), off: pn.querySelector('.kbu-buy').disabled },
      mine: { hold: s.hold[me][c], cash: s.cash[me] }, wait: u.pending.filter((m) => m.n >= s.cnt[me]).length,
    };
  }, { c, me: seats[i] });
  const settle = async (label, sum) => {
    await sleep(3200); // 遅れ（0.4秒）と送り直し（0.7秒ごと）が落ち着くまで
    const v = await Promise.all(pages.map(look));
    ok(`${label}: 2つの画面の局面（持ち株・持ち金・売り買いの数）が同じ`, same(v.map(({ hold, cash, trades }) => ({ hold, cash, trades }))), v);
    ok(`${label}: 画面に出ている持ち株・持ち金・残りが局面と同じ`, v.every((x) => x.shown.held === x.mine.hold && x.shown.cash === x.mine.cash && x.shown.left === `残り ${10 - sum}株`), v);
    ok(`${label}: 合わせて${sum}株・買うは${sum === 10 ? '2人とも押せない' : '2人とも押せる'}・送り直しを待つ手が残っていない`, v.every((x) => x.hold.reduce((a, b) => a + b, 0) === sum && x.shown.off === (sum === 10) && x.wait === 0), v);
    return v;
  };
  await press(host, '.kbu-buy', 4, 250);
  await press(g, '.kbu-buy', 3, 250);
  await until(async () => (await Promise.all(pages.map(total))).every((n) => n === 7), 6000);
  await settle('7株まで買った所', 7);
  // 残り3株を、相手の手が届かない間に1人が5回続けて押す → 3回だけ受け付ける
  await Promise.all(pages.map((p) => lag(p, 400)));
  await press(g, '.kbu-buy', 5, 60);
  const mid = await look(g, 1);
  ok('1 残り3株を5回続けて押すと、届く前でも3株で止まる', mid.shown.left === '残り 0株' && mid.shown.off && mid.shown.held === 6, mid);
  await settle('続けて押したあと', 10);
  // 1株ずつ売って残り1株にし、2人が同時に3回ずつ押す。3回くり返す
  const race = [];
  for (let r = 0; r < 3; r++) {
    const seller = r % 2 === 0 ? 1 : 0;
    await lag(host, 0); await lag(g, 0);
    await press(pages[seller], '.kbu-sell');
    if (!await until(async () => (await Promise.all(pages.map(total))).every((n) => n === 9), 6000)) { ok(`前提: ${r + 1}回目に1株売れた`, false, await Promise.all(pages.map(look))); break; }
    await sleep(300);
    await Promise.all(pages.map((p) => lag(p, 400)));
    const was = await Promise.all(pages.map((p, i) => state(p, 's.hold[arg.me][arg.c]', { me: seats[i], c })));
    await Promise.all(pages.map((p) => press(p, '.kbu-buy', 3, 60)));
    const now = await Promise.all(pages.map(look)); // 届く前: 2人とも自分が買えたと見える
    if (r === 0) { await shot(host, 'kb-limit-before-host'); await shot(g, 'kb-limit-before-guest'); }
    const v = await settle(`残り1株を同時に（${r + 1}回目）`, 10);
    if (r === 0) { await shot(host, 'kb-limit-after-host'); await shot(g, 'kb-limit-after-guest'); }
    race.push({ was, shown: now.map((x) => x.shown.held), after: v.map((x) => x.shown.held) });
  }
  const clash = race.filter((x) => x.shown.every((n, i) => n === x.was[i] + 1));
  ok('前提: 2人とも「買えた」と見えた取り合いがあった', clash.length >= 1, race);
  ok('2 取り合いのあとは1人だけが1株増え、もう1人は元の株数に戻る', race.length === 3 && race.every((x) => x.after.reduce((a, n, i) => a + n - x.was[i], 0) === 1), race);
  return { c, race };
}

/* ---------- 弾幕回避（やられたら砲台） ---------- */
async function dmTurret(ctx) {
  const { host, guests: [a, b], pages, ok, sleep, shot, timeLeft } = ctx;
  await arm(ctx, 'danmaku', ['ui', 'shotReg', 'hitAt', 'posOf', 'slowClock']);
  for (const p of pages) { await grabState(p, 'danmaku'); await armCanvas(p); }
  await startGame(ctx);
  ok('前提: 砲台ありで始まる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play' && Array.isArray(window.__s.shots), null, 15000)))).every(Boolean));
  const seats = await Promise.all(pages.map(seatOf));
  // 残る2人（部屋を作った人・b）は、砲台の弾が来るまでふつうの弾に当たらないようにしておき、盤の中ほど（撃たれる所）へ動かす。a はわざと弾に当たって落ちる
  for (const [p, x, y] of [[host, 0.3, 0.45], [b, 0.7, 0.45]]) {
    await q(p, () => { window.__g().ui.safeUntil = 1e9; });
    const r = await box(p);
    await p.mouse.move(r.x + x * r.width, r.y + y * r.width);
  }
  const ga = await box(a);
  const fell = await until(async () => { // a: いちばん近いふつうの弾へマウスを動かす
    const v = await q(a, async () => {
      const { ui: u, posOf } = window.__g(), { since } = await import(new URL('js/games/party.js', location.href).href);
      if (window.__s.dead[u.me] !== null) return { dead: window.__s.dead[u.me] };
      const sec = since(`danmaku:${window.__s.seed}:go`) / 1000, L = u.mine(sec).map((k) => posOf(k, sec + 0.12)).filter(([x, y]) => x > 0.05 && x < 0.95 && y > 0.1 && y < 1.15);
      return L.length ? { at: L.sort((m, n) => Math.hypot(m[0] - u.x, m[1] - u.y) - Math.hypot(n[0] - u.x, n[1] - u.y))[0] } : {};
    });
    if (v.dead !== undefined) return v;
    if (v.at) await a.mouse.move(ga.x + v.at[0] * ga.width, ga.y + v.at[1] * ga.width);
    return null;
  }, 25000, 20);
  ok('前提: 1人がふつうの弾に当たって落ち、砲台になる', !!fell, fell);
  if (!fell) return null;
  await until(() => q(a, () => window.__s.dead[window.__g().ui.me] !== null), 3000);
  const out = [];
  // a が、残っている人の真上を押して撃つ → その人の画面に白い輪の弾が出て、触れたら落ちる
  for (const [i, who] of [[0, 0], [1, 2]]) {
    const p = pages[who], seat = seats[who];
    if (timeLeft() < 14000) break;
    await until(() => q(a, () => window.__cv.some((x) => x.k === 'text' && x.at > Date.now() - 200 && x.t.includes('押すと撃つ'))), 8000);
    const pos = await q(p, () => { const u = window.__g().ui; return [u.x, u.y]; });
    const n0 = await state(p, 's.shots.length');
    const t0 = Date.now();
    const r = await box(a);
    await a.mouse.move(r.x + pos[0] * r.width, r.y + 0.6 * r.width); await a.mouse.down(); await a.mouse.up();
    // 撃たれる人: 白い輪の弾が自機に近づき、ふつうの弾がそばに無いときだけ、当たるようにする
    await q(p, (by) => {
      const f = async () => {
        const { since } = await import(new URL('js/games/party.js', location.href).href);
        const loop = () => {
          const { ui: u, shotReg, posOf } = window.__g(), s = window.__s;
          if (s.dead[u.me] !== null || u.hit) return;
          const sec = since(`danmaku:${s.seed}:go`) / 1000;
          const shots = (shotReg.get(s.seed)?.list ?? []).map((k) => { const [x, y] = posOf({ ...k, t: k.at }, sec); return { by: k.p, d: Math.hypot(x - u.x, y - u.y) }; });
          const least = (L) => L.reduce((m, n) => Math.min(m, n), 9), near = least(shots.filter((k) => k.by === by).map((k) => k.d));
          const plain = least([...u.view(u.bt).map((k) => { const [x, y] = posOf(k, sec); return Math.hypot(x - u.x, y - u.y) - k.r; }), ...shots.filter((k) => k.by !== by).map((k) => k.d - 0.016)]);
          window.__near = Math.min(window.__near ?? 9, near);
          u.safeUntil = near < 0.04 && plain > 0.02 ? 0 : 1e9;
          requestAnimationFrame(loop);
        };
        loop();
      };
      window.__near = 9;
      f();
    }, seats[1]);
    const arrived = await until(() => state(p, 's.shots.length > arg', n0), 5000, 30);
    const seenAt = Date.now();
    const rings = () => q(p, (t0) => { const k = window.__g().ui.scale; return window.__cv.filter((x) => x.k === 'ring' && x.at >= t0 && x.col === '#ffffff' && Math.abs(x.r / k - 0.016) < 0.002).map((x) => ({ at: x.at, x: x.x / k, y: x.y / k })); }, t0);
    await until(async () => (await rings()).filter((x) => Math.abs(x.x - pos[0]) < 0.01).length > 12, 4000, 60); // まん中の弾がしばらく描かれるまで
    if (i === 0) { await shot(p, 'dm-turret-victim-ring'); await shot(a, 'dm-turret-shooter-ring'); }
    // 上のふちから出てきた所（y が 0.02 より上）のうち、ねらった横の位置にいちばん近い弾（前に撃った弾の残り・CPU の砲台の弾と混ぜない）
    const L = await rings(), top = L.filter((x) => x.y < 0.02).sort((m, n) => Math.abs(m.x - pos[0]) - Math.abs(n.x - pos[0]) || m.at - n.at)[0];
    const hit = await until(() => q(a, (seat) => window.__s.dead[seat] !== null, seat), 9000, 20);
    // 命中の線は 0.45秒だけ。3つの画面で撮る（1つ目だけ）
    if (hit && i === 0) await Promise.all([shot(a, 'dm-turret-hit-shooter'), shot(p, 'dm-turret-hit-victim'), shot(b, 'dm-turret-hit-third')]);
    await sleep(700);
    const v = await Promise.all(pages.map((x) => q(x, ({ seat, t0 }) => { const s = window.__s, u = window.__g().ui, k = u.scale; const line = window.__cv.find((y) => y.k === 'line' && y.at >= t0 && y.col === '#ffd54a'); return { by: s.downBy[seat], dead: s.dead[seat], line: line ? { from: line.from.map((n) => +(n / k).toFixed(3)), to: line.to.map((n) => +(n / k).toFixed(3)) } : null, note: window.__cv.some((y) => y.k === 'text' && y.at >= t0 && y.t.includes('の砲台が命中！')), boom: u.boomPos, gun: s.shots.at(-1) }; }, { seat, t0 })));
    out.push({ who, arrived: !!arrived, ms: seenAt - t0, first: top ? { ms: top.at - t0, x: +top.x.toFixed(3), y: +top.y.toFixed(3) } : null, rings: L.filter((x) => Math.abs(x.x - pos[0]) < 0.01).length, aimed: pos.map((n) => +n.toFixed(3)), hit: !!hit, v, near: await q(p, () => window.__near) });
  }
  console.log(JSON.stringify(out));
  ok('前提: 2人を1回ずつねらって撃った', out.length === 2 && out.every((x) => x.arrived), out);
  ok('1 撃った弾が、撃たれる人の画面にも白い輪の弾で、上のふちの近くから出る（1.5秒以内）', out.every((x) => x.rings > 10 && x.first && x.first.ms < 1500), out.map((x) => [x.rings, x.first]));
  ok('2 出る横の位置は、撃った人が押した所（扇のまん中と左右）', out.every((x) => x.first && Math.abs(x.first.x - x.aimed[0]) < 0.03), out.map((x) => [x.first?.x, x.aimed[0]]));
  ok('3 その弾に触れると落ち、3つの画面とも撃った人の砲台で落ちたことになる', out.every((x) => x.hit && x.v.every((y) => y.by === seats[1] && y.dead !== null)), out.map((x) => x.v));
  ok('4 どの画面でも命中の線が、落ちた人のいた所（ずれ0.05以内）から撃った大砲へ出て「砲台が命中！」と出る', out.every((x) => x.v.every((y) => y.note && y.line && Math.hypot(y.line.from[0] - x.aimed[0], y.line.from[1] - x.aimed[1]) < 0.05 && Math.abs(y.line.to[0] - y.gun.x) < 0.05)), out.map((x) => x.v.map((y) => y.line)));
  return out.map((x) => ({ 弾が出るまでms: x.first?.ms, 線: x.v.map((y) => y.line) }));
}

/* ---------- 雪合戦（助け合い） ---------- */
async function ykRescue(ctx) {
  const { host, guests: [foe, mate], pages, ok, sleep, shot } = ctx; // 組は、部屋を作った人とゲスト2が同じ（待合室の並びのまま）
  await arm(ctx, 'yuki', ['ui', 'sims', 'simKey', 'posOf']);
  for (const p of pages) await grabState(p, 'yuki');
  await startGame(ctx);
  ok('前提: 助け合いで始まる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play' && Array.isArray(window.__s.rev), null, 15000)))).every(Boolean));
  const [hs, fs, ms] = await Promise.all(pages.map(seatOf));
  ok('前提: 部屋を作った人とゲスト2が同じ組・ゲスト1は相手', hs % 2 === ms % 2 && fs % 2 !== hs % 2, { hs, fs, ms });
  await q(host, () => { window.__g().ui.safeUntil = 1e12; }); // 起こす人は当たらないようにしておく
  // 盤の座標（その画面での見え方: 白組は上下左右が逆）へ、マウスで押す
  const tap = async (p, x, y) => {
    const r = await box(p), f = await q(p, () => window.__g().ui.flip);
    const [u, v] = f ? [1 - x, 1.3 - y] : [x, y];
    await p.mouse.move(r.x + u * r.width, r.y + v * r.width); await p.mouse.down(); await p.mouse.up();
  };
  const self = (p) => q(p, () => { const u = window.__g().ui; return { x: u.self.x, y: u.self.y, out: u.out }; });
  const ghost = (p, seat) => q(p, (seat) => { const g = window.__g().ui.ghosts.get(seat); return { x: g.x, y: g.y }; }, seat);
  const near = (h) => (h % 2 === 0 ? 0.9 : 0.4); // 自分の陣地の中ほど
  // ゲスト2は左右に歩き続け（位置の知らせが遅れる形）、相手のゲスト1がねらって投げる。当たるまでくり返す
  const t0 = Date.now();
  let left = true, how = 'ゲスト1の雪玉';
  while (Date.now() - t0 < 25000 && !(await state(host, 's.dead[arg]', ms))) {
    await tap(mate, left ? 0.25 : 0.6, near(ms)); left = !left;
    for (let i = 0; i < 3 && !(await state(host, 's.dead[arg]', ms)); i++) { const at = await ghost(foe, ms); await tap(foe, at.x, at.y); await sleep(350); }
  }
  if (!(await state(host, 's.dead[arg]', ms))) { // なかなか当たらないときは、CPU の雪玉をゲスト2の所に置く
    how = '置いた雪玉';
    await q(mate, (cpu) => { const u = window.__g().ui; u.balls.push({ id: `${cpu}:u3x1`, from: cpu, x: u.self.x, y: u.self.y, vx: 0.01, vy: 0.01 }); }, [0, 1, 2, 3].find((p) => p % 2 !== ms % 2 && p !== fs));
    await waitFor(host, (p) => window.__s.dead[p], ms, 4000);
  }
  ok('前提: ゲスト2が倒れる（3つの画面とも）', (await Promise.all(pages.map((p) => waitFor(p, (m) => window.__s.dead[m] && window.__s.phase === 'play', ms, 4000)))).every(Boolean), how);
  await sleep(600);
  const real = await self(mate), seen = await ghost(host, ms), far = await self(host);
  const gap = +Math.hypot(real.x - seen.x, real.y - seen.y).toFixed(3);
  await tap(mate, 0.5, near(ms)); await sleep(500);
  const still = await self(mate);
  ok('1 倒れている間、押しても歩かない', Math.hypot(still.x - real.x, still.y - real.y) < 0.005, { real, still });
  await Promise.all([shot(host, 'yk-down-host'), shot(mate, 'yk-down-mate')]);
  // 部屋を作った人が、自分の画面に見えている倒れた味方の所を押して歩く
  const walk0 = Date.now();
  await tap(host, seen.x, seen.y);
  const up = await Promise.all(pages.map((p) => waitFor(p, (m) => window.__s.rev[m] === 1 && window.__s.dead[m] === false, ms, 9000)));
  const at = await self(host), took = Date.now() - walk0;
  ok('2 歩いて触ると、3つの画面とも起き上がる', up.every(Boolean), { up, at, seen, how });
  await sleep(300);
  await Promise.all([shot(host, 'yk-up-host'), shot(mate, 'yk-up-mate')]);
  const chips = await Promise.all(pages.map((p) => q(p, (m) => document.querySelectorAll('#board .cc-opp')[m].querySelector('.pt-extra').textContent, ms)));
  ok('3 名前の札が 💫 から ❤ に戻る（3つの画面とも）', chips.every((t) => t.includes('❤') && !t.includes('💫')), chips);
  const was = await self(mate);
  await tap(mate, was.x > 0.5 ? 0.2 : 0.8, near(ms));
  await sleep(1300);
  const now = await self(mate), follow = await ghost(host, ms), dead = await state(host, 's.dead[arg]', ms);
  ok('4 起きた人は自分の画面でまた歩け、部屋を作った人の画面でも動く', !dead && !now.out && Math.hypot(now.x - was.x, now.y - was.y) > 0.15 && Math.hypot(follow.x - seen.x, follow.y - seen.y) > 0.1, { was, now, follow, seen, dead });
  ok('5 倒れた所の、2つの画面でのずれが、触ったと見る近さ（0.08）より小さい', gap < 0.0805, { gap, real, seen });
  return { 倒れ方: how, 倒れた所のずれ: gap, 触った時の間: +Math.hypot(at.x - seen.x, at.y - seen.y).toFixed(3), 歩いた長さ: +Math.hypot(far.x - seen.x, far.y - seen.y).toFixed(3), 歩いてからms: took, 起きたあとのずれ: +Math.hypot(now.x - follow.x, now.y - follow.y).toFixed(3) };
}

/* ---------- 点と線（どくろの四角） ---------- */
async function dtSkull(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'dots');
  await startGame(ctx);
  ok('前提: どくろの四角ありで始まる', await waitFor(host, () => Array.isArray(window.__s?.skull) && !!window.__o, null, 15000));
  await sleep(2600);
  // いまの局面から、決まりどおりの手だけを足して、2人ともどくろを1つ以上閉じ、まだのどくろと金の四角が残る盤を作って描く（そのあとは描き直させない）
  const made = await q(host, () => {
    const G = window.__G, s0 = window.__s;
    for (let n = 0; n < 5000; n++) {
      let s = s0;
      const steps = Math.floor(s.lines.length * (0.55 + Math.random() * 0.4));
      for (let i = 0; i < steps; i++) { const free = s.lines.map((v, j) => (v === null ? j : -1)).filter((j) => j >= 0); if (!free.length) break; s = G.apply(s, free[Math.floor(Math.random() * free.length)]) ?? s; }
      const by = s.skull.map((b) => s.boxes[b]);
      if (by.includes(0) && by.includes(1) && by.includes(null) && s.gold.some((b) => s.boxes[b] === null)) {
        const real = G.render;
        G.render = () => {};
        real.call(G, document.getElementById('board'), s, { ...window.__o, canMove: false });
        return { by, n };
      }
    }
    return null;
  });
  ok('前提: 2人が閉じたどくろと、まだのどくろがある盤になる', !!made, made);
  if (!made) return null;
  const out = {};
  for (const skin of ['std', 'yoru', 'sumi', 'hoshi']) {
    await q(host, (skin) => { if (skin === 'std') delete document.documentElement.dataset.skin; else document.documentElement.dataset.skin = skin; }, skin);
    await sleep(700);
    out[skin] = await q(host, () => {
      const rgb = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); return m ? m[1].split(',').map(Number) : null; };
      const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
      const under = (e) => { for (let x = e.parentElement; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c && (c[3] ?? 1) > 0.5) return c; } return [255, 255, 255]; };
      const see = (e) => { const c = getComputedStyle(e), bg = rgb(c.backgroundColor), ring = rgb(c.boxShadow); return { text: e.textContent, dark: (ring[3] ?? 1) > 0.9 && lum(ring) < lum(bg), ring: ratio(ring, bg), board: ratio(bg, under(e)), ringBoard: ratio(ring, under(e)), mark: ratio(rgb(c.color), bg) }; };
      const all = (sel) => [...document.querySelectorAll(sel)];
      return { taken: all('.dt-box.skull').filter((e) => /p[0-3]/.test(e.className)).map(see), open: all('.dt-box.skull').filter((e) => !/p[0-3]/.test(e.className)).map(see).slice(0, 1) };
    });
    const b = await box(host, '#board');
    await host.screenshot({ path: (await shot(host, `dt-skull-${skin}`)), clip: { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, 440) } });
  }
  console.log(JSON.stringify(out));
  const all = Object.entries(out);
  ok('1 閉じたどくろは、どの色の組でも「人の印＋💀」と黒いふちが付き、ふちと地の明るさの差が2倍以上ある', all.every(([, v]) => v.taken.length >= 2 && v.taken.every((x) => /💀/.test(x.text) && x.text.length > 2 && x.dark && x.ring >= 2)), out);
  ok('2 まだのどくろは、どの色の組でも盤の地と見分けが付く（地の差1.4倍以上か、ふちの差3倍以上）', all.every(([, v]) => v.open.length && v.open.every((x) => /💀/.test(x.text) && (x.board >= 1.4 || x.ringBoard >= 3))), out);
  return out;
}

/* ---------- だるまさんがころんだ（鬼は人が交代で） ---------- */
async function drLate(ctx) {
  const { pages, ok, sleep, shot, timeLeft } = ctx;
  await arm(ctx, 'daruma', ['run', 'ui']);
  for (const p of pages) await grabState(p, 'daruma');
  await startGame(ctx);
  ok('前提: 人が交代で鬼になる形で始まる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'run' && window.__s.rules.oni === 'human', null, 15000)))).every(Boolean));
  const seats = await Promise.all(pages.map(seatOf));
  // 遅れ（受け取る走る人の画面だけ）と、見えてから離すまで
  const plan = [[300, 250], [600, 250], [1000, 250], [300, 250], [600, 600], [1000, 250], [600, 250], [300, 600], [1000, 250], [300, 250]];
  const out = [];
  let k = await state(pages[0], 's.k');
  for (const [late, react] of plan) {
    if (timeLeft() < 14000) break;
    if (!(await Promise.all(pages.map((p) => waitFor(p, (k) => window.__s.k >= k && window.__s.phase !== 'ready', k, 12000)))).every(Boolean)) break;
    if ((await state(pages[0], 's.phase')) === 'end') break;
    k = await state(pages[0], 's.k');
    const oni = await q(pages[0], async (k) => (await import(new URL('js/games/daruma.js', location.href).href)).oniOf(window.__s, k), k);
    const oi = seats.indexOf(oni), O = pages[oi], R = pages[1 - oi], me = seats[1 - oi];
    await lag(O, 0); await lag(R, late);
    const pos0 = await state(R, 's.pos[arg]', me);
    for (const p of pages) await p.locator('.dr-btn').scrollIntoViewIfNeeded();
    const b = await place(R.locator('.dr-btn'));
    await R.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    // 走る人: 押し続け、自分の画面の鬼の顔が「見てる」になってから react ミリ秒で離す（指を離した合図は画面の中で出し、時刻を正確にする）
    await q(R, ({ react }) => {
      window.__look = null; window.__off = null;
      const f = () => {
        if (window.__look === null && document.querySelector('.dr-face.look')) { window.__look = performance.now(); window.__lookAt = Date.now(); }
        if (window.__look !== null && performance.now() - window.__look >= react) { const r = window.__g().run; window.__off = performance.now() - window.__look; document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: r.pid ?? 1 })); return; }
        requestAnimationFrame(f);
      };
      f();
    }, { react });
    await R.mouse.down();
    await sleep(1500);
    const ob = await O.locator('.dr-btn:not([disabled])').boundingBox({ timeout: 4000 }).catch(() => null);
    if (!ob) { await R.mouse.up(); k += 1; continue; }
    await O.mouse.move(ob.x + ob.width / 2, ob.y + ob.height / 2);
    const t0 = Date.now();
    await O.mouse.down(); await O.mouse.up();
    const seen = await waitFor(R, () => window.__off !== null, null, 6000);
    const v = await q(R, () => ({ off: Math.round(window.__off), lookAt: window.__lookAt, out: window.__g().run.out, walked: Math.round(window.__g().run.walked), note: document.querySelector('#board .cc-log')?.textContent }));
    if (out.length === 2) { await shot(R, 'dr-late-runner'); await shot(O, 'dr-late-oni'); }
    await R.mouse.up();
    const done = await Promise.all(pages.map((p) => waitFor(p, (k) => window.__s.last?.k === k, k, 9000)));
    const last = await Promise.all(pages.map((p) => state(p, '({ out: s.last?.out[arg], d: s.last?.d[arg], pos: s.pos[arg] })', me)));
    out.push({ k, late, react, off: v.off, shift: v.lookAt - t0, out: v.out, walked: v.walked, last, pos0, seen, done: done.every(Boolean), runner: 1 - oi });
    k += 1;
  }
  for (const p of pages) await lag(p, 0);
  console.log(JSON.stringify(out));
  const quick = out.filter((x) => x.react === 250), slow = out.filter((x) => x.react === 600);
  ok('前提: 遅れ0.3・0.6・1秒のどれも試し、振り向きが遅れて見えた', [300, 600, 1000].every((d) => quick.some((x) => x.late === d && x.shift >= d)) && slow.length >= 1, out.map((x) => [x.late, x.shift]));
  ok('前提: どの回も、見えてから 0.25秒の人は 0.35秒より前に離せた', quick.every((x) => x.off < 345), quick.map((x) => x.off));
  ok('1 見えてから0.25秒で離せば、遅れがあっても見つからない（2つの画面とも）', quick.every((x) => !x.out && x.last.every((y) => y.out === false)), quick);
  ok('2 見えてから0.6秒押していた人は、見つかる（2つの画面とも）', slow.every((x) => x.out && x.last.every((y) => y.out === true && y.pos === 0)), slow);
  ok('3 遅れ0.3・0.6秒なら、進んだ分もその回に数えられる', quick.filter((x) => x.late <= 600).every((x) => x.last.every((y) => y.d > 0 && y.pos === Math.min(150, x.pos0 + y.d))), quick.map((x) => [x.late, x.walked, x.last]));
  const lost = quick.filter((x) => x.late === 1000).map((x) => ({ 進んだms: x.walked, 数えた長さ: x.last[0].d }));
  return { 回: out.map((x) => ({ 遅れ: x.late, 見えるまでms: x.shift, 離すまでms: x.off, 見つかった: x.out, 進み: x.last[0].d })), 遅れ1秒: lost };
}
