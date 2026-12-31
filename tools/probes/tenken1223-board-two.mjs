// 2026-12-23 の網羅点検の直しを、本物の部屋で確かめる台本（盤とカードの組）。計算で足りる分は tenken1223-board-logic.mjs。
//   PROBE_CHECK=<名前> node tools/play-two.mjs <ゲーム> --no-start --guests <数> --script tools/probes/tenken1223-board-two.mjs …
//   まとめて流すのは tools/run-checks.mjs（形は tools/probe-kit.mjs の先頭）。早く決着させるため、始めの局面だけページの中で差し替える（手と描き方は本物のまま）。
import { kit, q, waitFor, startGame, grabState, armStamp } from '../probe-kit.mjs';

export const checks = {
  'goal-two': { game: 'sugoroku', args: ['--guests', '0'], max: 90 },
  'amida-two': { game: 'amida', args: ['--guests', '0', '--rule', 'hide=0'], max: 120 },
  'race-two': { game: 'race', args: ['--guests', '0', '--cpus', '2'], max: 90 },
  'speed-two': { game: 'speed', args: ['--guests', '0'], max: 60 },
  'hitai-two': { game: 'hitai', args: ['--guests', '0', '--cpus', '2'], max: 60 },
  'sensou-two': { game: 'sensou', args: ['--guests', '2'], max: 60 },
  'yubisuma-two': { game: 'yubisuma', args: ['--guests', '2', '--rule', 'end=first'], max: 120 },
  'utsuri-two': { game: 'utsuri', args: ['--guests', '0'], max: 60 },
  'sukumi-two': { game: 'sukumi', args: ['--guests', '0'], max: 240 },
  'shio-two': { game: 'shio', args: ['--guests', '0'], max: 60 },
  'daifugo-two': { game: 'daifugo', args: ['--guests', '0'], max: 60 },
  'tasuu-two': { game: 'tasuu', args: ['--guests', '0', '--rule', 'big=true'], max: 60 },
  'undo-on': { game: 'sukumi', args: ['--guests', '0'], max: 60 },
  'undo-off': { game: 'sukumi', args: ['--guests', '0', '--rule', 'fuse=true'], max: 60 },
};
export default kit({
  'goal-two': goal, 'amida-two': amida, 'race-two': race, 'speed-two': speed, 'hitai-two': hitai, 'sensou-two': sensou, 'yubisuma-two': yubisuma,
  'undo-on': (c) => undo(c, true), 'undo-off': (c) => undo(c, false),
  'utsuri-two': (c) => reselect(c, '.ut-grid button:not(.target)'), 'sukumi-two': (c) => reselect(c, '.sk-grid button:not(.target)'), 'shio-two': (c) => reselect(c, '.sio-bar button:not(:last-child)'),
  'daifugo-two': (c) => reselect(c, '.df-order'), 'tasuu-two': (c) => reselect(c, '.tsu-bigbtn'),
});

// 始めの局面を書き換える（全員の画面で同じ形に。fn は局面を受け取って書き換えた局面を返す）
const patchInit = (p, id, fn) => q(p, async ([id, src]) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const orig = GAMES[id].init;
  const f = (0, eval)(src);
  GAMES[id].init = function (...a) { return f(orig.apply(this, a)); };
}, [id, String(fn)]);
// 50ms ごとに fn の値を書き留める（window.__log）
const record = (p, fn) => q(p, (src) => { const f = (0, eval)(src); window.__log = []; const t0 = performance.now(); setInterval(() => { try { window.__log.push({ t: Math.round(performance.now() - t0), ...f() }); } catch { /* まだ無い */ } }, 50); }, String(fn));
const begin = async (ctx, id) => { for (const p of ctx.pages) { await grabState(p, id); await armStamp(p); } await startGame(ctx); };

// すごろく: 人が3を出し、CPU が次で上がる形。人の出目も CPU のゴールも、演出を見せ終わってから結果が出る
async function goal(ctx) {
  const { host, ok, shot, sleep } = ctx;
  // 種は対局ごとに変わるので、人の出目が 5 以下・CPU がどの目でも上がれる所に置く
  await patchInit(host, 'sugoroku', (s) => ({ ...s, board: s.board.map(() => null), pos: s.pos.map((_, p) => (p === 0 ? 20 : 29)), turn: 0 }));
  await begin(ctx, 'sugoroku');
  // 席順は混ざるので、自分の席を前に・ほかを 29 に置き直せるよう、番が来るまで待つ
  await waitFor(host, () => window.__s, null, 8000);
  await record(host, () => {
    const s = window.__s;
    const st = document.querySelector('#status .status-main');
    return { step: s.step, end: s.phase === 'end', roll: !!document.querySelector('.sgr-die.rolling'), mov: !!document.querySelector('.sgr-dot.mov'),
      chips: [...document.querySelectorAll('.cc-opp')].map((c) => c.innerText.replace(/\s+/g, ' ')).join('/'), won: !!document.querySelector('.cc-opp.won'),
      band: [...document.querySelectorAll('#status .turn-band')].some((x) => getComputedStyle(x).visibility === 'visible'),
      status: st && getComputedStyle(st).visibility === 'visible' ? st.innerText.replace(/\s+/g, ' ') : '', stamp: !!document.querySelector('.end-stamp') };
  });
  for (let i = 0; i < 40 && !(await q(host, () => window.__s?.phase === 'end')); i++) {
    await q(host, () => { const b = document.querySelector('.sgr-roll:not([disabled])'); if (b && window.__o.canMove) b.click(); });
    await sleep(200);
  }
  await sleep(500);
  await shot(host, 'goal-mid');
  await waitFor(host, () => !!window.__stamp, null, 8000);
  await sleep(700);
  await shot(host, 'goal-end');
  const log = await q(host, () => window.__log);
  const rolls = log.filter((x) => x.roll);
  const at = (f) => log.find(f)?.t ?? null;
  const endAt = at((x) => x.end), noMov = log.find((x) => x.end && x.t > endAt + 100 && !x.mov && !x.roll)?.t ?? null;
  const stampAt = at((x) => x.stamp), wonAt = at((x) => x.won), sayAt = at((x) => x.end && /勝ち/.test(x.status)), goalAt = at((x) => /ゴール/.test(x.chips));
  ok('1 さいころが転がるところを見た', rolls.length > 5, rolls.length);
  let same = true;
  for (let i = 1; i < log.length; i++) if (log[i].roll && log[i - 1].roll && log[i].step === log[i - 1].step && log[i].chips !== log[i - 1].chips) same = false;
  const steps = [...new Set(rolls.map((x) => x.step))];
  const first = steps.map((k) => { const a = log.findLast((x) => x.step < k), b = log.find((x) => x.step === k && x.roll); return !a || !b || a.chips === b.chips; });
  ok('2 転がっている間、名前の札は振る前のまま', same && first.every(Boolean), { first, chips: rolls.map((x) => x.chips).slice(0, 2) });
  ok('3 判子・勝ちの枠・ゴールの札・勝ちの文は、コマが着いてから', noMov !== null && [stampAt, wonAt, sayAt, goalAt].every((x) => x !== null && x >= noMov - 120), { endAt, noMov, stampAt, wonAt, sayAt, goalAt });
  const bandAt = at((x) => x.end && x.band);
  ok('5 勝った人の王冠が付く順番の帯も、コマが着いてから', bandAt !== null && bandAt >= noMov - 120, { bandAt, noMov });
  // 手と手の間: 前の手の演出（0.8秒＋マス×0.18秒）より短い間で次の手が来ない
  const change = steps.map((k) => log.find((x) => x.step === k).t);
  ok('4 前の手の演出の途中で次の手が来ない', change.every((t, i) => !i || t - change[i - 1] >= 950), change);
  return { change, endAt, noMov, stampAt, wonAt, sayAt, goalAt };
}

// あみだくじ陣取り: 結果に入ってから光がたどる3秒の間は、点・「+5」・下の文・当たりの枠の色を出さない
async function amida(ctx) {
  const { host, ok, shot, sleep, timeLeft } = ctx;
  await begin(ctx, 'amida');
  await waitFor(host, () => window.__s, null, 8000);
  await record(host, () => {
    const m = document.querySelector('.am .cc-log');
    return { shown: window.__s.phase === 'shown', pts: [...document.querySelectorAll('.am .pt-score')].map((x) => x.textContent).join('/'), extra: [...document.querySelectorAll('.am .pt-extra')].map((x) => x.textContent).join('/'),
      got: document.querySelectorAll('.am-prize.got').length, msg: m && getComputedStyle(m).visibility === 'visible' ? m.textContent : '', h: Math.round(document.querySelector('.am .cc-opps').getBoundingClientRect().height),
      off: Number(getComputedStyle(document.querySelector('.am-path') ?? document.body).strokeDashoffset) || 0 };
  });
  while (timeLeft() > 0 && !(await q(host, () => window.__s?.phase === 'shown'))) {
    await q(host, () => { if (window.__o?.canMove) { const h = document.querySelector('.am-hit'); h?.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
    await sleep(300);
  }
  await sleep(1000);
  await shot(host, 'amida-mid');
  // 途中で描き直しても続きから
  const offs = await q(host, async () => { const a = getComputedStyle(document.querySelector('.am-path')).strokeDashoffset; window.__G.render(document.getElementById('board'), window.__s, { ...window.__o, fresh: false }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return [parseFloat(a), parseFloat(getComputedStyle(document.querySelector('.am-path')).strokeDashoffset)]; });
  await sleep(2300);
  await shot(host, 'amida-end');
  const log = (await q(host, () => window.__log)).filter((x) => x.shown);
  const t0 = log[0].t;
  const mid = log.filter((x) => x.t - t0 < 2800), end = log.filter((x) => x.t - t0 > 3200);
  ok('1 光がたどっている間は、点・足した点・下の文・枠の色が出ない', mid.length > 20 && mid.every((x) => !/[1-9]/.test(x.pts) && !x.extra.replaceAll('/', '') && !x.got && !x.msg), mid.at(-1));
  ok('2 たどり終わったら全部出る', end.length > 0 && end.at(-1).extra.includes('+') && end.at(-1).got > 0 && /点/.test(end.at(-1).msg), end.at(-1));
  ok('3 名前の札の高さが変わらない', new Set(log.map((x) => x.h)).size === 1, [...new Set(log.map((x) => x.h))]);
  ok('4 途中で描き直しても、光は続きからたどる', offs[1] <= offs[0] + 0.02 && offs[0] < 1, offs);
  return { offs, 前: mid.at(-1), 後: end.at(-1) };
}

// 方眼紙レース: だれかが「決めた」だけの手では車が動き直さない
async function race(ctx) {
  const { host, ok, shot, sleep, timeLeft } = ctx;
  await begin(ctx, 'race');
  await q(host, () => {
    const g = window.__G, orig = g.render;
    window.__r = [];
    g.render = function (root, s, o) {
      const v = orig.apply(this, arguments);
      if (root.isConnected) window.__r.push({ t: performance.now(), k: s.k, picks: s.picks.map((x) => (x ? 1 : 0)).join(''), fresh: !!o.fresh, anim: root.querySelectorAll('animate').length, begin: root.querySelector('animate')?.getAttribute('begin') ?? null });
      return v;
    };
  });
  while (timeLeft() > 0 && (await q(host, () => window.__s?.k ?? 0)) < 4) {
    await sleep(900); // 滑り終わってから選ぶ
    await q(host, () => { if (!window.__o?.canMove) return; const b = [...document.querySelectorAll('.rc-key:not([disabled]):not(.crash)')]; (b.find((x) => x.textContent === '・') ?? b[0] ?? document.querySelector('.rc-key:not([disabled])'))?.click(); });
    await q(host, () => document.querySelector('.rc-go:not([disabled])')?.click());
  }
  await shot(host, 'race');
  const r = await q(host, () => window.__r);
  const moved = r.filter((x, i) => i && x.k > r[i - 1].k && x.k > 0);
  const picked = r.filter((x, i) => i && x.fresh && x.k > 0 && x.k === r[i - 1].k);
  ok('1 一斉に動いた手では車が滑る', moved.length >= 3 && moved.every((x) => x.anim > 0), moved);
  // 滑り終わってから届いた「決めた」では動きを付けない。滑っている途中なら続きから（始めの時刻が前にずれている）
  const lateP = picked.filter((x) => { const m = moved.findLast((y) => y.k === x.k); return m && x.t - m.t > 450; });
  const midP = picked.filter((x) => { const m = moved.findLast((y) => y.k === x.k); return m && x.t - m.t <= 450; });
  ok('2 だれかが決めただけの手では動き直さない', lateP.length > 0 && lateP.every((x) => x.anim === 0) && midP.every((x) => !x.anim || parseFloat(x.begin) < 0), { lateP, midP });
  return { 動いた手: moved.length, 決めただけ: lateP.length, 途中で届いた: midP.length };
}

// スピード: 1枚目を台札へ運ぶ途中に2本目の指でほかの札を押しても、1枚目が出る
async function speed(ctx) {
  const { host, ok, shot, sleep, timeLeft } = ctx;
  await begin(ctx, 'speed');
  const cdp = await host.context().newCDPSession(host);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) });
  await sleep(2500);
  const place = () => q(host, () => {
    const s = window.__s, o = window.__o;
    if (!o?.canMove) return null;
    const val = (c) => Number(c.slice(1));
    const mid = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const cards = [...document.querySelectorAll('.sp-side.mine .usable')];
    const piles = [...document.querySelectorAll('.sp-pile')];
    for (const a of cards) for (const p of piles) {
      const d = Math.abs(val(a.dataset.card) - val(s.piles[p.dataset.pile].at(-1)));
      const b = [...document.querySelectorAll('.sp-side.mine [data-card]')].find((x) => x !== a && x.classList.contains('usable')) ?? null;
      if ((d === 1 || d === 12) && b) return { a: a.dataset.card, b: b.dataset.card, from: mid(a), to: mid(p), other: mid(b) };
    }
    return null;
  });
  let done = 0, stuck = 0, tried = 0;
  while (timeLeft() > 0 && tried < 3 && !(await q(host, () => !!window.__G.result(window.__s)))) {
    const w = await place();
    if (!w) { // 出せる札が2枚そろうまで、1枚ずつ出して進める
      await q(host, () => {
        const f = document.querySelector('.sp-flip');
        if (f) { f.click(); return; }
        const m = window.__G.cpu(window.__s, window.__o.me);
        if (m) window.__o.onMove(m);
      });
      await sleep(250);
      continue;
    }
    tried++;
    const A = (x, y) => [1, x, y];
    await touch('touchStart', [A(...w.from)]);
    await touch('touchMove', [A((w.from[0] + w.to[0]) / 2, (w.from[1] + w.to[1]) / 2)]);
    await touch('touchMove', [A(...w.to)]);
    await touch('touchStart', [[2, ...w.other]]); // 渡すのは、置いた・離した指だけ
    await touch('touchEnd', [A(...w.to)]);
    await sleep(60);
    const after = await q(host, (c) => ({ out: !window.__s.fields.flat().includes(c), drag: document.querySelectorAll('.sp-drag').length }), w.a);
    if (after.out) done++;
    if (after.drag) stuck++;
    await touch('touchEnd', [[2, ...w.other]]);
    await sleep(500);
  }
  await shot(host, 'speed');
  ok('1 二本目の指を置いても、運んだ札が出る（CPU に先を越された分は除く）', tried > 0 && done > 0 && stuck === 0, { tried, done, stuck });
  // 1本指の操作も今までどおり
  const w = await place();
  if (w) { await touch('touchStart', [[3, ...w.from]]); await touch('touchMove', [[3, ...w.to]]); await touch('touchEnd', [[3, ...w.to]]); await sleep(80); }
  ok('2 そのあと1本指でもつまめて、浮いたまま残らない', await q(host, () => document.querySelectorAll('.sp-drag').length === 0), w);
  return { tried, done, stuck };
}

// ひたいカード: 自分が脱落した回の結果は 3.2秒見せ、そのあとは早送り
async function hitai(ctx) {
  const { host, ok, shot, sleep, timeLeft } = ctx;
  await q(host, () => { window.__hold = null; });
  await patchInit(host, 'hitai', (s) => ({ ...s, chips: s.chips.map((_, p) => (p === globalThis.__meSeat ? 0 : 19)), pot: s.pot }));
  await grabState(host, 'hitai');
  // 自分の席が分かるのは始まってから。席を見て、自分の残りの点だけ0にする（始めの1点は払ったあとの形）
  await q(host, () => { const g = window.__G, orig = g.render; g.render = function (root, s, o) { globalThis.__meSeat = o.me; return orig.apply(this, arguments); }; });
  await startGame(ctx);
  await waitFor(host, () => window.__s && Number.isInteger(window.__meSeat), null, 8000);
  await q(host, () => { window.__o.names; });
  await record(host, () => ({ round: window.__s.round, phase: window.__s.phase, out: window.__s.outOrder.join(), chips: window.__s.chips.join() }));
  // 描き直しで局面を当て直すので、席が分かったあとの手から0点の形になる
  while (timeLeft() > 0 && !(await q(host, () => window.__s.outOrder.includes(window.__meSeat)))) {
    await q(host, () => { if (window.__o?.canMove && window.__s.phase === 'bet') [...document.querySelectorAll('#board button')].find((b) => b.textContent.includes('降りる'))?.click(); });
    await sleep(150);
  }
  await sleep(600);
  await shot(host, 'hitai-out');
  await waitFor(host, () => window.__s.round >= 3 || !!window.__G.result(window.__s), null, 15000);
  const log = await q(host, () => window.__log);
  const span = (r) => { const x = log.filter((v) => v.round === r && v.phase === 'end'); return x.length ? x.at(-1).t - x[0].t : null; };
  const outRound = log.find((v) => v.out !== '')?.round;
  ok('1 脱落した回の結果は 3.2秒ほど見える', span(outRound) >= 2900 && span(outRound) <= 3900, { outRound, ms: span(outRound) });
  const next = span(outRound + 1);
  ok('2 次の回からは早送り（別の人が脱落した回でなければ）', next === null || next < 600 || log.findLast((v) => v.round === outRound + 1).out !== log.findLast((v) => v.round === outRound).out, { next });
  return { outRound, ms: span(outRound), next };
}

const stamps = (ctx) => Promise.all(ctx.pages.map(async (p) => { await waitFor(p, () => !!window.__stamp, null, 20000); return q(p, () => ({ stamp: window.__stamp, tags: [...document.querySelectorAll('#board .cc-tag.rank')].map((x) => x.textContent), status: document.querySelector('#status .status-main')?.innerText.replace(/\s+/g, ' ') })); }));
// 戦争: 引き分けなら全員の判子が「引き分け」
async function sensou(ctx) {
  const { ok, pages, sleep, timeLeft, shot, host } = ctx;
  for (const p of pages) await patchInit(p, 'sensou', (s) => ({ ...s, count: 999 })); // 次の1手で引き分け
  await begin(ctx, 'sensou');
  while (timeLeft() > 0 && !(await q(host, () => !!(window.__s && window.__G.result(window.__s))))) {
    for (const p of pages) {
      await q(p, () => { if (!window.__o?.canMove) return; const G = window.__G, m = G.cpu(window.__s, window.__o.me); window.__o.onMove(m); });
    }
    await sleep(300);
  }
  const r = await stamps(ctx);
  await shot(host, 'sensou');
  ok('1 引き分けの判子が全員同じ', r.length === 3 && r.every((x) => x.stamp === '引き分け' && /引き分け/.test(x.status)), r);
  return r;
}
// 指スマ（最初に抜けた人の勝ち）: 抜けていない人は全員「負け」と「2位」
async function yubisuma(ctx) {
  const { ok, pages, sleep, timeLeft, shot, host } = ctx;
  for (const p of pages) await patchInit(p, 'yubisuma', (s) => ({ ...s, hands: s.hands.map(() => 1) }));
  await begin(ctx, 'yubisuma');
  while (timeLeft() > 0 && !(await q(host, () => !!(window.__s && window.__G.result(window.__s))))) {
    // 親は「3」と言い、全員が1本上げる（必ず当たる）
    for (const p of pages) await q(p, () => { const s = window.__s, o = window.__o; if (o?.canMove && s.picks[o.me] === null) o.onMove({ t: 'pick', r: s.round, up: 1, ...(s.parent === o.me ? { call: 3 } : {}) }); });
    await sleep(500);
  }
  const r = await stamps(ctx);
  await sleep(2500);
  await shot(host, 'yubisuma');
  const tags = await q(host, () => [...document.querySelectorAll('#board .cc-tag.rank')].map((x) => x.textContent).sort());
  ok('1 判子は勝ちが1人・ほかは全員「負け」', r.filter((x) => x.stamp === '勝ち！').length === 1 && r.filter((x) => x.stamp === '負け').length === 2, r);
  ok('2 名前の札は1位が1人・ほかは全員2位', tags.join() === '1位,2位,2位', tags);
  return { r, tags };
}

// 色うつり四目・三すくみの駒・満ち潮の島: 駒や手の種類を選び直しても、前の手の動きがくり返されない
async function reselect(ctx, sel) {
  const { host, ok, shot, sleep, timeLeft, game } = ctx;
  await begin(ctx, game);
  // CPU が1手打って自分の番になるまで、自分の番なら CPU の考えで打つ。三すくみは、CPU が駒を取った手を待つ
  const ready = () => q(host, (g) => { const s = window.__s, o = window.__o; return !!(o?.canMove && s?.last && (g !== 'sukumi' || (s.last.took !== null && s.last.took !== undefined)) && (g !== 'daifugo' || s.last.t === 'play')); }, game);
  for (let i = 0; i < 300 && timeLeft() > 15000 && !(await ready()); i++) {
    // 駒を取られる前に対局が終わったら、もう一回（適当に動かすので、運で先に負けることがある）
    if (await q(host, () => !!window.__G.result(window.__s))) { await q(host, () => { const b = document.querySelector('#dock .again-ok'); if (b?.checkVisibility({ visibilityProperty: true })) b.click(); }); await sleep(1500); continue; } // 段は判子と一緒に見える。見えるまで押さない
    if (game === 'sukumi') { // CPU に取られる手が多い手を選ぶ（適当に動かすと、取られるまで運で長くかかった）
      await q(host, () => {
        const s = window.__s, o = window.__o, G = window.__G;
        if (!o?.canMove || G.result(s)) return;
        const next = (x) => { const r = []; for (let m = 0; m < x.board.length ** 2; m++) { const y = G.apply(x, m); if (y) r.push([m, y]); } return r; };
        const best = next(s).map(([m, y]) => [m, (y.last.took === null ? 100 : 0) + (G.result(y) ? -1000 : next(y).filter(([, z]) => z.last.took !== null).length)]).sort((p, r) => r[1] - p[1])[0];
        if (best) o.onMove(best[0]);
      });
      await sleep(700);
      continue;
    }
    await q(host, () => { const o = window.__o; if (o?.canMove && !window.__G.result(window.__s)) { const m = window.__G.cpu(window.__s, o.me, { level: 'weak' }); o.onMove(document.querySelector('.tsu-bigbtn') && m >= 10 ? m % 10 : m); } }); // 多数決: 大きな石は残す（使うと、選び直すボタンが消える）
    await sleep(700);
  }
  const got = await ready();
  await sleep(2500);
  await q(host, () => { window.__an = []; document.addEventListener('animationstart', (e) => { if (e.target.closest?.('#board')) window.__an.push(e.animationName); }, true); });
  const n = await q(host, (sel) => document.querySelectorAll(sel).length, sel);
  const looks = new Set([await q(host, () => document.getElementById('board').innerHTML)]); // 選ぶたびに描き直されているか
  for (let i = 0; i < 3; i++) { await q(host, ([sel, i]) => { const b = [...document.querySelectorAll(sel)]; b[(i + 1) % b.length]?.click(); }, [sel, i]); await sleep(500); looks.add(await q(host, () => document.getElementById('board').innerHTML)); }
  await shot(host, 'reselect');
  const an = await q(host, () => window.__an);
  ok('1 相手の手のあと、選べる形になった', got && n > 0, { got, n });
  ok('2 選び直しても、前の手の動きが出ない', looks.size > 1 && !an.some((x) => /dye|morph|pop|wash|crack|sink|^sio-/i.test(x)), { 絵: looks.size, an });
  return { an, n, 絵: looks.size };
}

// 三すくみの駒: 伏せ駒をありにしたときだけ「待った」が出ない
async function undo(ctx, want) {
  const { host, ok, sleep, shot, game } = ctx;
  await begin(ctx, game);
  for (let i = 0; i < 20 && !(await q(host, () => window.__s?.ply >= 3 && window.__o?.canMove)); i++) {
    await q(host, () => { const o = window.__o; if (o?.canMove && !window.__G.result(window.__s)) o.onMove(window.__G.cpu(window.__s, o.me, { level: 'weak' })); });
    await sleep(700);
  }
  await sleep(400);
  await shot(host, 'undo');
  const has = await q(host, () => [...document.querySelectorAll('#controls button')].map((b) => b.textContent).filter((t) => t.includes('待った')));
  const ply = await q(host, () => window.__s.ply);
  ok(want ? '1 伏せ駒なしなら「待った」が出る' : '1 伏せ駒ありなら「待った」が出ない', ply >= 3 && (has.length > 0) === want, { has, ply });
  return { has, ply };
}
