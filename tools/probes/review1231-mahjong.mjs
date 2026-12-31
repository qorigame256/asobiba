// 2026-12-31 の見直しで直した所のうち、画面でしか見られないもの（probe-kit.mjs の形。6本で約2分）。計算で見られる分は review1231-mahjong-logic.mjs。
// 流し方: node tools/run-checks.mjs tools/probes/review1231-mahjong.mjs [名前 …]
//   mj-ware        割れ目のサイコロが、始まりの顔合わせの間に押しても出て、見えたあとにもう1回押すとすぐ消える。割れ目の人の手を見ている観戦の人に「あなた」と出さず、名前で出す
//   fling-taru ほか 滑っているページを触って止めただけの指では、たるの穴・地図・的・間違いの絵を押したことにならず、そのあとの普通の1回は効く（本物のタッチの合図で見る）
//   choices        10人の答え合わせが横にはみ出さず、選んだ人の名前が読める（幅320〜390・文字の大きさ「大」）。問題を解いている間の選択肢の場所と大きさは、答え合わせのために変えていない
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const fling = (game) => ({ game, args: ['--guests', '0'], max: 150 });
export const checks = {
  'mj-ware': { game: 'mahjong', args: ['--guests', '1', '--rule', 'wareme=true'], max: 120 },
  'fling-taru': { ...fling('taru'), args: ['--guests', '0', '--rule', 'pick=choose'] },
  'fling-todofuken': fling('todofuken'),
  'fling-darts': fling('darts'),
  'fling-machigai': fling('machigai'),
  choices: { game: 'mannaka', args: ['--guests', '0'], max: 180 },
};

/* ---------- 割れ目のサイコロ ---------- */
async function mjWare(ctx) {
  const { host, guests: [guest], join, ok, sleep, shot } = ctx;
  for (const p of [host, guest]) {
    await grabState(p, 'mahjong');
    await q(p, () => {
      const d = window.__d = {}, now = () => Math.round(performance.now());
      setInterval(() => {
        const b = document.querySelector('.mj-dice'), seen = b && b.style.visibility !== 'hidden';
        if (!d.table && document.querySelector('.board.mj')) d.table = now();
        if (!d.dice && seen) d.dice = now();
        if (d.dice && !seen && !d.gone) d.gone = now();
      }, 16);
    });
  }
  // ゲストは、卓を描いたその場（次の1コマより前）で1回押す
  await q(guest, () => new MutationObserver((_, mo) => {
    if (!document.querySelector('.board.mj .mj-dice')) return;
    mo.disconnect();
    window.__d.tap = Math.round(performance.now());
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerType: 'touch' }));
  }).observe(document.body, { subtree: true, childList: true }));
  await startGame(ctx);
  ok('顔合わせが出る', await waitFor(host, () => window.__d.table && document.querySelector('.vs-fx'), null, 8000));
  await sleep(200);
  const early = await q(host, () => window.__d.dice ?? null);
  await host.mouse.click(195, 300);
  const tap = await q(host, () => Math.round(performance.now()));
  await waitFor(host, () => !!window.__d.dice, null, 3000);
  const a = await q(host, () => ({ ...window.__d }));
  ok('顔合わせの間に1回押すと、割れ目のサイコロがすぐ出る', early === null && a.dice - tap < 400, { early, tap, ...a });
  await sleep(300);
  await shot(host, 'mj-dice');
  const still = await q(host, () => !window.__d.gone);
  await host.mouse.click(195, 300);
  const tap2 = await q(host, () => Math.round(performance.now()));
  await waitFor(host, () => !!window.__d.gone, null, 1500);
  const b = await q(host, () => ({ ...window.__d }));
  ok('見えたあとにもう1回押すと、すぐ消える', still && b.gone - tap2 < 150, { still, tap2, ...b });
  const g = await q(guest, () => ({ ...window.__d }));
  ok('卓が出た瞬間に押しても、サイコロは出る', g.tap && g.dice >= g.tap, g);
  // 観戦の人が、割れ目の人の手を見る
  const w = await join('みる人');
  await waitFor(w, () => !!document.querySelector('#controls select option') && !!document.querySelector('.mj-wname'), null, 15000);
  const ware = await q(host, () => ({ p: window.__s.h.ware, me: window.__o.me, name: window.__o.names[window.__s.h.ware] }));
  const seen = await q(w, async () => {
    const out = [];
    for (const { value } of [...document.querySelectorAll('#controls select option')]) {
      const s = document.querySelector('#controls select');
      s.value = value; s.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      out.push([value, document.querySelector('.mj-wname')?.textContent]);
    }
    return out;
  });
  ok('観戦の人には、だれの手を見ていても割れ目の人を名前で出す', seen.length >= 4 && seen.every(([, t]) => t === `・割れ目 ${ware.name.replace(/^🤖/, '')}`), { ware, seen });
  ok('割れ目が自分の人には「あなた」と出す', (await q(host, () => document.querySelector('.mj-wname')?.textContent === '・割れ目 あなた')) === (ware.p === ware.me), ware);
  return { a, b, g, ware, seen };
}

/* ---------- 滑りを止めた指 ---------- */
// 押す所と、押したことになった数の数え方
const SPOT = {
  taru: { sel: '.tr-hole:not([disabled])', count: () => document.querySelectorAll('.tr-hole.sel').length },
  todofuken: { sel: '.tf-map.live', count: () => window.__s.taps[window.__o.me] ? window.__s.step : 0 },
  darts: { sel: '.dt-canvas', count: () => window.__s.darts[window.__o.me].length + window.__s.q * 3 },
  machigai: { sel: '.mg-pic', count: () => window.__miss + window.__s.got[window.__o.me].length },
};
const flingCheck = (game) => async (ctx) => {
  const { host, base, code, ok, sleep, watchErr, timeLeft, overTime } = ctx;
  const { sel, count } = SPOT[game];
  // タッチの画面で部屋に入る（play-two.mjs の画面はマウスなので、指の合図が作れない）
  const c = await host.context().browser().newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'ja-JP' });
  const p = await c.newPage();
  watchErr('指の人', p);
  await p.goto(`${base}?room=${code}`);
  await p.fill('#ask-name', '指の人');
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#screen-play:not([hidden])');
  await grabState(p, game);
  await p.click('#dock button:has-text("準備OK")');
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await q(p, () => {
    window.__miss = 0; window.__clicks = 0;
    new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.nodeName.toLowerCase() === 'text' && n.parentNode?.classList?.contains('mg-miss')) window.__miss++; }).observe(document.body, { subtree: true, childList: true });
    window.addEventListener('click', () => { window.__clicks++; }, true);
    // 触れてから離すまでの長さと、指でページを送ってから1秒以内の最初の指だったか（util.js の finger の byClick と同じ見分け）
    let t0 = 0, panned = false, movedAt = -1e9;
    window.addEventListener('pointercancel', () => { panned = true; }, true);
    window.addEventListener('scroll', () => { movedAt = performance.now(); }, true);
    window.addEventListener('pointerdown', () => { t0 = performance.now(); window.__soon = panned && t0 - movedAt < 1000; panned = false; }, true);
    window.addEventListener('pointerup', () => { window.__hold = performance.now() - t0; }, true);
  });
  const cdp = await c.newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  const tap = async ([x, y]) => { await touch('touchStart', x, y); await sleep(60); await touch('touchEnd'); };
  // 番が来る（問題が出る）まで待つ。たるは、相手の番なら相手に刺してもらう
  const ready = async () => {
    for (let i = 0; i < 100; i++) {
      if (await q(p, (sel) => !!window.__o?.canMove && !!document.querySelector('#board ' + sel), sel)) return true;
      if (game === 'taru') await q(host, () => { const b = [...document.querySelectorAll('.tr-hole:not([disabled])')].at(0); if (b) { b.click(); [...document.querySelectorAll('#board button')].find((x) => /刺す/.test(x.textContent) && !x.disabled)?.click(); } });
      await sleep(200);
    }
    return false;
  };
  const spot = (k) => q(p, ([sel, k]) => {
    const H = innerHeight;
    if (sel !== '.tr-hole:not([disabled])') { const r = document.querySelector('#board ' + sel).getBoundingClientRect(); return [r.left + r.width * [0.55, 0.45, 0.6][k], Math.max(130, Math.min(H - 130, r.top + r.height * [0.45, 0.6, 0.5][k]))]; }
    const l = [...document.querySelectorAll('#board ' + sel)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 14 && r.top > 40 && r.bottom < H - 60);
    const r = l[Math.min(l.length - 1, Math.floor((l.length * (k + 1)) / 4))];
    return [r.left + r.width / 2, r.top + r.height / 2];
  }, [sel, k]);
  // 送り始める所（盤の canvas の外）
  const from = () => q(p, () => [600, 570, 540, 520, 480, 160, 130, 110, 90].find((y) => { const e = document.elementFromPoint(200, y); return e && !e.closest('canvas, .cc-opps, #dock, .tr-stage'); }) ?? 520);
  const pan = async (steps, gap, far) => { const y = await from(); await touch('touchStart', 200, y); for (let i = 1; i <= steps; i++) { await sleep(gap); await touch('touchMove', 200, y - (far * i) / steps); } };
  ok('番が来る', await ready());
  await sleep(600);
  // たるは、選んだ穴を全部外してから数える（3つまでしか選べない）
  const clear = () => q(p, () => { for (const h of [...document.querySelectorAll('.tr-hole.sel')].map((e) => e.getAttribute('aria-label'))) document.querySelector(`.tr-hole[aria-label="${h}"]`).dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })); });
  // do1 を、うまくいくまで繰り返す（PC が込んでいると、滑り終わってから触れる・問題が締め切られる・押すのが長くなる、が起きるため）
  const again = async (times, do1) => {
    let r = {};
    for (let i = 0; i < times && !r.good; i++) {
      if (timeLeft() < 12000) return { ...r, late: true };
      if (!(await ready())) break;
      await clear(); await sleep(game === 'machigai' ? 2200 : 500); // 間違い探しは、お手つきの休みが明けてから
      r = await do1(i);
    }
    return r;
  };
  const say = (label, r) => (r.late ? overTime(label) : ok(label, r.good, r));
  const mark = () => q(p, () => { window.__clicks = 0; window.__hold = null; });

  // ① はじいて滑らせ、滑っている間に触れて止める（滑っていた・短く押した・ブラウザが click を出さなかった回だけを見る）
  const stop = async (i) => {
    await q(p, () => scrollTo(0, 0)); await sleep(250);
    const n0 = await q(p, count);
    await mark();
    await pan(4, 6, [80, 70, 90][i % 3]); await touch('touchEnd');
    const y = await q(p, () => scrollY); await sleep(30);
    const slid = (await q(p, () => scrollY)) !== y;
    await tap(await spot(0)); await sleep(500);
    const { clicks, hold } = await q(p, () => ({ clicks: window.__clicks, hold: window.__hold }));
    return { good: slid && clicks === 0 && hold < 250, n0, n1: await q(p, count), slid, clicks, hold };
  };
  const a = await again(8, stop);
  if (a.good) ok('滑りを止めただけの指は、押したことにならない', a.n1 === a.n0, a);
  else overTime('滑っている間に触れる ' + JSON.stringify(a));

  // ② ゆっくり送って止まってから、1秒以内に押す（ブラウザの click に任せる道）
  const b = await again(4, async () => {
    await q(p, () => scrollTo(0, 0)); await sleep(250);
    const n0 = await q(p, count);
    await pan(8, 20, 60); await sleep(250); await touch('touchEnd'); await sleep(150);
    await mark();
    await tap(await spot(1)); await sleep(500);
    const n1 = await q(p, count), { soon, clicks } = await q(p, () => ({ soon: window.__soon, clicks: window.__clicks }));
    return { good: soon && clicks > 0 && n1 > n0, soon, clicks, n0, n1 };
  });
  say('ページを送り終えてすぐの、普通の1回は効く', b);

  // ③ しばらくしてからの、普通の1回
  const d = await again(4, async () => {
    await sleep(1100);
    const n0 = await q(p, count);
    await tap(await spot(2)); await sleep(500);
    const n1 = await q(p, count);
    return { good: n1 > n0, n0, n1 };
  });
  say('しばらくしてからの、普通の1回も効く', d);

  // ④ たるだけ: 滑りを止めたあと、キーボードで穴を選ぶ（止めた指の穴まで一緒に選ばない）
  let k = null;
  if (game === 'taru') {
    k = await again(8, stop);
    if (k.good) {
      await q(p, () => [...document.querySelectorAll('.tr-hole:not([disabled])')].at(-1).focus({ preventScroll: true }));
      await p.keyboard.press('Enter'); await sleep(300);
      k.n2 = await q(p, count);
      ok('滑りを止めたあとキーボードで選ぶと、選んだ1つだけが増える', k.n2 === k.n0 + 1, k);
    } else overTime('滑っている間に触れる ' + JSON.stringify(k));
  }
  await c.close();
  return { a, b, d, k };
};

/* ---------- 答え合わせのはみ出し ---------- */
const PICKS = [['mannaka', {}], ['kanjiplus', {}], ['kanjiplus', { level: 'hard' }], ['suretsu', {}], ['suretsu', { level: 'hard' }], ['kage', {}], ['kage', { choice: 6 }], ['sakkaku', {}], ['nazo', {}], ['cup', {}], ['cup', { level: 'hard' }]];
async function choices(ctx) {
  const { host, base, ok, shot, sleep } = ctx;
  await host.goto(base); // 部屋を出て、対局の画面だけを出す（待合室の描き直しに、描いた盤を消されないように）
  await sleep(800);
  await q(host, async (names) => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    for (const e of document.querySelectorAll('.screen')) e.hidden = e.id !== 'screen-play';
    await document.fonts.ready;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const F = Array(10).fill(false);
    let id = 0;
    const draw = (game, s, rules, onMove = () => {}) => {
      const g = GAMES[game], b = document.createElement('div');
      b.id = 'board'; b.className = 'board'; document.getElementById('board').replaceWith(b); document.getElementById('screen-play').dataset.game = game; scrollTo(0, 0);
      g.render(b, s, { gk: `見本${++id}`, canMove: !g.result(s) && g.canAct(s, 0), onMove, names, away: F, sub: F, hidden: F, cpus: F, cpu: F, me: 0, watching: false, stream() {}, fresh: false, rules });
      return b;
    };
    const answer = (g, s, r, cs) => {
      for (let p = 0; p < 10; p++) s = g.apply(s, { t: 'ans', q: s.q, c: cs[p % cs.length], ms: 2000 + p * 130, p }) ?? s;
      for (let i = 0; i < 4 && s.phase !== 'shown'; i++) s = g.apply(s, { ...g.referee(s, r).move, p: -1 }) ?? s;
      return s;
    };
    const open = (game, rules, seed) => { const g = GAMES[game], r = Object.fromEntries((g.settings ?? []).map((x) => [x.key, rules[x.key] ?? x.def])); return [g.apply(g.init(10, seed, { rules: r, prev: null, cpus: [] }), { t: 'next', p: -1 }), r]; };
    const grid = (b) => b.querySelector('.mn-choices, .sq-choices, .sk-choices, .sak-choices, .nz-choices');
    window.__pick = {
      // 10人が別々の答えに割れた答え合わせを描いて、はみ出しと名前の見える字の数を測る
      async shown(game, rules, seed) {
        const g = GAMES[game]; let [s, r] = open(game, rules, seed);
        const got = [];
        if (game === 'cup') { while (s.q < s.rs.length - 1) { s = answer(g, s, r, [0]); while (s.phase === 'shown') s = g.apply(s, { ...g.referee(s, r).move, p: -1 }); } got.push(...Array.from({ length: s.rs[s.q].cups }, (_, i) => i)); } // コップがいちばん多い最後の回
        else for (let i = 0, k = grid(draw(game, s, r)).children.length; i < k; i++) { const b = grid(draw(game, s, r, (m) => got.push(m.c))).children[i]; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true })); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, isPrimary: true })); b.click(); }
        const cs = [...new Set(got)];
        s = answer(g, s, r, cs);
        const b = draw(game, s, r);
        await wait(60);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // 速さの線の名前は、次の1コマで並べ直す（party.js の spreadNames）
        for (const a of document.getAnimations()) try { a.finish(); } catch { /* 終わりの無い動き */ }
        const W = document.documentElement.clientWidth, toks = [...b.querySelectorAll('.pk-tok, .cp-who')];
        const out = [...b.querySelectorAll('*')].filter((e) => !e.closest('svg, .cc-opps')).reduce((v, e) => { const x = e.getBoundingClientRect(); return x.width < 2 ? v : Math.max(v, x.right - W, -x.left); }, 0);
        // 札からはみ出した（見えない）名前の字の数
        const lost = toks.map((t) => { const x = t.getBoundingClientRect(), n = t.firstChild; return [...n.data].filter((_, i) => { const R = document.createRange(); R.setStart(n, i); R.setEnd(n, i + 1); const y = R.getBoundingClientRect(); return y.right > x.right + 0.6 || y.bottom > x.bottom + 0.6; }).length; });
        const spill = Math.max(...toks.map((t) => { const x = t.getBoundingClientRect(), y = t.closest('button, .cp-col').getBoundingClientRect(); return Math.max(x.right - y.right, y.left - x.left); })); // 選択肢の外へ出た長さ
        return { phase: s.phase, k: cs.length, n: toks.length, spill: Math.round(spill), page: document.documentElement.scrollWidth - W, out: Math.round(out), lost: Math.max(...lost), high: Math.round(Math.max(...toks.map((t) => t.getBoundingClientRect().height))) };
      },
      // 問題を解いている間の選択肢の場所と大きさを、列の幅を 1fr（中身で広がる書き方）にしたときと比べる
      async open(game, rules, from, seeds) {
        let far = 0, n = 0, ex = null;
        for (let seed = from + 1; seed <= from + seeds; seed++) {
          const [s, r] = open(game, rules, seed), g = grid(draw(game, s, r));
          if (!g) return { n: 0 };
          const at = () => [...g.children].map((e) => { const x = e.getBoundingClientRect(); return [x.left, x.top, x.width, x.height]; });
          const a = at(); g.style.gridTemplateColumns = `repeat(${getComputedStyle(g).gridTemplateColumns.split(' ').length}, 1fr)`; const c = at();
          const d = Math.max(...a.flatMap((v, i) => v.map((x, j) => Math.abs(x - c[i][j]))), ...[...g.children].map((e) => e.scrollWidth - e.clientWidth));
          n += a.length; if (d > far) { far = d; ex = [seed, [...g.children].map((e) => e.textContent).join(' ')]; }
        }
        return { n, far: Math.round(far * 100) / 100, ex };
      },
    };
  }, ['ながいなまえのひとあ', 'さくらさくらさくらさ', 'たろうたろうたろうた', 'はなはなはなはなはな', 'ごろうごろうごろうご', 'ろくみろくみろくみろ', 'ななななななななななな', 'はちはちはちはちはち', 'きゅうきゅうきゅうき', 'とおとおとおとおとお']);
  const wide = [], short = [], moved = [], all = {};
  let seed = 0; // 幅ごとに種を変える（同じ問題を使い回すと、前の幅で描いた時から数えて時間切れになり、押せない）
  for (const [w, h, big] of [[320, 568, false], [360, 640, true], [375, 667, false], [390, 844, false]]) {
    seed += 100;
    await host.setViewportSize({ width: w, height: h });
    await q(host, (big) => document.documentElement.classList.toggle('big-text', big), big);
    await sleep(200);
    for (const [game, rules] of PICKS) {
      const tag = `${w}${big ? '大' : ''} ${game} ${Object.values(rules).join('')}`;
      const a = await q(host, ([g, r, seed]) => window.__pick.shown(g, r, seed), [game, rules, seed]);
      if (w === 320 || w === 390) await shot(host, `choices-${w}-${game}-${Object.values(rules).join('') || 'def'}`);
      all[tag] = a;
      if (a.phase !== 'shown' || a.n !== 10 || a.page > 0 || a.out > 1 || a.spill > 1) wide.push([tag, a]);
      if (a.lost > 0) short.push([tag, a.lost]);
      if (game === 'cup') continue;
      const b = await q(host, ([g, r, seed]) => window.__pick.open(g, r, seed, 25), [game, rules, seed]);
      if (!b.n || b.far > 0.5) moved.push([tag, b]);
    }
  }
  ok('10人の答え合わせが、画面の横にも選択肢の外にもはみ出さない', wide.length === 0, wide);
  ok('選んだ人の名前が、切れずに全部読める', short.length === 0, short);
  ok('問題を解いている間の選択肢は、場所も大きさも前と同じ', moved.length === 0, moved);
  return all;
}

export default kit({
  'mj-ware': mjWare, 'fling-taru': flingCheck('taru'), 'fling-todofuken': flingCheck('todofuken'), 'fling-darts': flingCheck('darts'), 'fling-machigai': flingCheck('machigai'), choices,
});
