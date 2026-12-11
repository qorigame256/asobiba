// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-11 の2回目に確かめるものの play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（名前は下の見出し）。
//   suna-guest … node tools/play-two.mjs sunayama --script <この台本> --timeout 240（UNV_CHECK=suna-guest）
//     砂山崩しの UI・UX の31回目を、なぞっていない人の画面で（12-10）: 人2人が交代でなぞって倒れるまで。
//     1手おきに、見ている人の画面の送りっぱなしの様子（onStream）を受け取らない形にして、届いた手を最初から流し直させる。
//     1 様子を受け取っていない手では、なぞった人の画面で崩れが砂つぶの出る量（SLIDE_MIN）を超えたら、見ている人の画面にも流し直しの間に砂つぶが出る。
//     2 倒れたあと、両方の画面のふりかえり（ui.hist）に全部の手（両方の人の道）が入る。3 判子（.end-stamp）は両方の画面で、倒れてからふりかえりを引き終わるまで待って出る。
//   slot-guest … node tools/play-two.mjs slotcar --rule laps=3 --cpus 1 --script <この台本> --timeout 200（UNV_CHECK=slot-guest）
//     スロットカーのゴールのスローを、ゲストの画面で（12-10）: 人2人は押さずに見ていて、CPU が3周を走り切って決着する。
//     1 ゲストの画面でもスローが始まる（盤の data-end-hold が付く）。2 判子はゲストの画面でもスロー（REP_LEAD+REP_MS+REP_TAIL）のあとに出る。3 部屋を作った人の画面も同じ。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。ページの例外も数え、あれば NG にする。

const CHECK = process.env.UNV_CHECK;

export default async function (ctx) {
  const { host, guests } = ctx;
  const checks = {};
  const ok = (name, v, info) => {
    checks[name] = info === undefined ? !!v : [!!v, info];
    console.log(`${v ? 'OK' : 'NG'}  ${name}`);
    if (!v && info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1500));
  };
  const errs = [];
  const watchErr = (who, p) => p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  watchErr('ホスト', host);
  guests.forEach((g, i) => watchErr(`ゲスト${i + 1}`, g));
  const T = { 'suna-guest': sunaGuest, 'slot-guest': slotGuest, 'bil-two': bilTwo, 'mato-late': matoLate, 'tame-anim': (c) => pickAnim('tamebeam', c), 'yubi-anim': (c) => pickAnim('yubisuma', c), 'gomoku-draw': gomokuDraw }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);
// 判子（.end-stamp）が出た時刻を書き留める
const armStamp = (p) => q(p, () => {
  window.__stampAt = null;
  new MutationObserver((_, mo) => { if (document.querySelector('.end-stamp')) { window.__stampAt = performance.now(); mo.disconnect(); } }).observe(document.body, { subtree: true, childList: true });
});

/* ---------- 砂山崩し ---------- */
async function sunaGuest({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) {
    await q(p, async () => {
      const m = await import(new URL('js/games/sunayama.js', location.href).href);
      const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
      const G = GAMES.sunayama;
      const orig = G.onStream;
      window.__drop = false;
      window.__dropped = 0;
      G.onStream = function () { if (window.__drop) { window.__dropped++; return; } return orig.apply(this, arguments); };
      // 毎フレーム: 手の数ごとに、砂つぶの数の最大（流し直しの間とそれ以外）と崩れの最大を覚える。倒れた時刻も
      const W = (window.__sw = { byK: {}, dur: {}, fallAt: null, last: null });
      window.__tracing = null;
      const f = () => {
        const u = m.peekUi();
        if (u) {
          const b = (W.byK[u.k] ??= { rep: 0, other: 0, slide: 0, repSeen: false });
          if (u.rep) { b.repSeen = true; b.rep = Math.max(b.rep, u.parts); } else b.other = Math.max(b.other, u.parts);
          // なぞっている間（なぞる人の画面は自分のなぞり、見ている人の画面は様子）。手を送ったあとも数えるので、箱はなぞり始めた手の数で分ける
          if (window.__tracing !== null && !u.rep) { const t = (W.dur[window.__tracing] ??= { parts: 0 }); t.parts = Math.max(t.parts, u.parts); }
          b.slide = Math.max(b.slide, u.slideMax);
          if (u.fall && W.fallAt === null) W.fallAt = performance.now();
          W.last = u;
        }
        requestAnimationFrame(f);
      };
      f();
      window.__sy = m;
    });
    await armStamp(p);
  }
  const peek = (p) => q(p, () => window.__sy.peekUi());
  const trace = (page, path) => q(page, async (P) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const c = document.querySelector('.sy-canvas');
    const r = c.getBoundingClientRect();
    const f = r.width / 360;
    const at = (p) => ({ clientX: r.left + p[0] * f, clientY: r.top + p[1] * f, pointerId: 5, bubbles: true, pointerType: 'touch', isPrimary: true });
    c.dispatchEvent(new PointerEvent('pointerdown', at(P[0])));
    for (let i = 1; i < P.length; i++) {
      const [x0, y0] = P[i - 1], [x1, y1] = P[i];
      for (let k = 1; k <= 12; k++) { c.dispatchEvent(new PointerEvent('pointermove', at([x0 + ((x1 - x0) * k) / 12, y0 + ((y1 - y0) * k) / 12]))); await wait(16); }
    }
    c.dispatchEvent(new PointerEvent('pointerup', at(P[P.length - 1])));
  }, path);
  const paths = [
    [[46, 230], [80, 222], [118, 214], [80, 205], [50, 200], [90, 196]],
    [[310, 230], [280, 222], [250, 214], [285, 205], [312, 200], [270, 196]],
    [[150, 262], [180, 252], [215, 262], [180, 270], [140, 268], [175, 250]],
    [[180, 240], [180, 200], [180, 150], [180, 112], [150, 130], [215, 130], [180, 112], [180, 150], [150, 125]],
    [[120, 160], [180, 140], [240, 160], [180, 125], [130, 140], [230, 140]],
  ];
  const play = await Promise.all(pages.map((p) => waitFor(p, () => window.__sy.peekUi()?.phase === 'play', null, 20000)));
  ok('前提: 2台とも始まった', play.every(Boolean), play);
  await sleep(2600);
  const moves = [];
  for (let i = 0; i < 16; i++) {
    const a = await peek(host);
    if (a.phase !== 'play') break;
    const [digP, watchP] = a.turn === a.me ? [host, g] : [g, host];
    const k0 = a.k;
    const drop = i % 2 === 0;
    await q(watchP, (d) => { window.__drop = d; }, drop);
    for (const p of pages) await q(p, (k) => { window.__tracing = k; }, k0);
    const tr = trace(digP, paths[(i * 2 + 3) % paths.length]);
    if (!drop && i < 2) { await sleep(900); await shot(watchP, `suna-watch-ghost-${i}`); } // 様子を見ている人の画面（砂つぶ）
    await tr;
    await sleep(250);
    for (const p of pages) await q(p, () => { window.__tracing = null; });
    // 届いて流し直し終わるまで
    await waitFor(watchP, (k) => { const u = window.__sy.peekUi(); return u.k > k && !u.rep; }, k0, 8000);
    if (i === 0) await shot(watchP, 'suna-watch-after1');
    await sleep(2600); // 流し直しの砂つぶが消えてから次の人がなぞる（様子の間の砂つぶと混ぜないため）
    await q(watchP, () => { window.__drop = false; });
    const k1 = (await peek(host)).k;
    if (k1 === k0) { // 下限に届かなかった: もう一度なぞる
      i--;
      continue;
    }
    moves.push({ k: k0, digger: digP === host ? 'host' : 'guest', drop, dropped: await q(watchP, () => window.__dropped) });
  }
  const end = await Promise.all(pages.map((p) => waitFor(p, () => window.__sy.peekUi()?.phase === 'end' && window.__stampAt !== null, null, 15000)));
  await sleep(500);
  await shot(host, 'suna-end-host');
  await shot(g, 'suna-end-guest');
  const W = await Promise.all(pages.map((p) => q(p, () => ({ byK: window.__sw.byK, dur: window.__sw.dur, fallAt: window.__sw.fallAt, stampAt: window.__stampAt, last: window.__sw.last }))));
  ok('前提: 倒れて決着し、両方の画面に判子が出た', end.every(Boolean), W.map((w) => w.last));
  const rows = moves.map((m) => {
    const d = W[m.digger === 'host' ? 0 : 1], w = W[m.digger === 'host' ? 1 : 0];
    return { ...m, digSlide: d.byK[m.k]?.slide ?? 0, digParts: d.dur[m.k]?.parts ?? 0, watchRep: w.byK[m.k + 1]?.repSeen ?? false, watchRepParts: w.byK[m.k + 1]?.rep ?? 0, watchGhostParts: w.dur[m.k]?.parts ?? 0 };
  });
  const dropRows = rows.filter((r) => r.drop && r.digParts > 0 && r.watchRep);
  ok('前提: 様子を受け取らずに流し直した手のうち、なぞった人の画面に砂つぶが出た手がある', dropRows.length > 0, rows);
  ok('1 その手では、見ている人の画面にも流し直しの間に砂つぶが出る', dropRows.length > 0 && dropRows.every((r) => r.watchRepParts > 0), rows);
  // 12-11 の直し（本人の決定「直す」）: 様子が届いている手でも、見ている人の画面になぞっている間に砂つぶが出る
  const streamRows = rows.filter((r) => !r.drop && r.digParts > 0);
  ok('前提: 様子を受け取った手のうち、なぞった人の画面に砂つぶが出た手がある', streamRows.length > 0, rows);
  ok('1b 様子を受け取った手では、見ている人の画面に、なぞっている様子の間に砂つぶが出る', streamRows.length > 0 && streamRows.every((r) => r.watchGhostParts > 0), rows);
  const kEnd = W[0].last.k;
  ok('2 両方の画面のふりかえりに全部の手が入る（両方の人の道）', W.every((w) => w.last.hist === kEnd) && new Set(moves.map((m) => m.digger)).size === 2, { kEnd, hist: W.map((w) => w.last.hist), moves: moves.length });
  const reviewLen = (n) => 500 + n * Math.min(700, Math.max(120, 3000 / Math.max(1, n))) + 500;
  const need = 700 + reviewLen(kEnd);
  const gaps = W.map((w) => Math.round(w.stampAt - w.fallAt));
  ok(`3 判子は両方の画面で、倒れてからふりかえりを引き終わるまで（約 ${need}ms）待って出る`, gaps.every((x) => x >= need - 400), { gaps, need });
  return { rows, gaps, kEnd };
}

/* ---------- ビリヤード ---------- */
// --no-start で開いた待合室で、局面を拾う仕掛けを入れてから始める（始めてから入れると、最初の描き方に間に合わず、描き直されるまで局面を拾えない）
const startGame = async ({ host, readyAll, sleep }) => {
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(600);
};
// ゲームの render を包んで、最後に描いた局面と描き方を window.__s・window.__o に置く
const grabState = (p, id) => q(p, async (id) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const g = GAMES[id];
  if (g.__grab) return;
  const orig = g.render;
  // 手が届いたときの動き（main.js の4823行など）で前の局面を「何もしない onMove」で描くことがあるので、それは拾わない
  g.render = function (root, s, o) { if (!/^\(\) => \{\s*\}$/.test(String(o?.onMove))) { window.__s = s; window.__o = o; } return orig.apply(this, arguments); };
  g.__grab = true;
}, id);
async function bilTwo(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) await grabState(p, 'billiards');
  await startGame(ctx);
  const ready = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.shots === 0 && !!document.querySelector('#board canvas'), null, 20000)));
  ok('前提: 2台とも台が出た', ready.every(Boolean), ready);
  await sleep(2600);
  const rows = [];
  const jit = [0.03, -0.05, 0.02, -0.02, 0.04, -0.03];
  for (let i = 0; i < 6; i++) {
    const st = await q(host, () => ({ shots: window.__s.shots, turn: window.__s.turn, win: window.__s.winner }));
    if (st.win !== null) break;
    const meH = await q(host, () => window.__o.me);
    const [sh, wa] = st.turn === meH ? [host, g] : [g, host];
    // 打つ人の画面: 手玉から、いちばん小さい番号の玉の向き（少しずらす）へ、台の上のどこかから引っぱって離す（本物のマウスの動き）
    const plan = await q(sh, async (jit) => {
      const m = await import(new URL('js/games/billiards.js', location.href).href);
      const s = window.__s;
      const c = document.querySelector('#board canvas');
      const r = c.getBoundingClientRect();
      const k = r.width;
      const cue = s.balls.find(([id]) => id === 0) ?? [0, 5000, 16000];
      const low = s.balls.find(([id]) => id === m.lowestOf(s));
      let dx = (low[1] - cue[1]) / 1e4, dy = (low[2] - cue[2]) / 1e4;
      const a = Math.atan2(dy, dx) + jit;
      dx = Math.cos(a); dy = Math.sin(a);
      const from = { x: 0.5, y: 0.95 };
      const len = 0.32 * 0.75;
      return { x0: r.left + from.x * k, y0: r.top + from.y * k, x1: r.left + (from.x - dx * len) * k, y1: r.top + (from.y - dy * len) * k };
    }, jit[i]);
    await sh.mouse.move(plan.x0, plan.y0);
    await sh.mouse.down();
    await sh.mouse.move(plan.x1, plan.y1, { steps: 8 });
    await sh.mouse.up();
    // 見ている人の画面に届くまで
    const got = await waitFor(wa, (n) => window.__s.shots > n, st.shots, 15000);
    const tGot = Date.now();
    await sleep(350);
    const midA = await q(wa, () => document.querySelector('#board canvas').toDataURL().length);
    if (i === 0) await shot(wa, 'bil-watch-mid');
    await sleep(250);
    const midB = await q(wa, () => document.querySelector('#board canvas').toDataURL().length);
    // 見ている人の画面の再生（billiards.js の render と同じ計算）の最後の形と、送られた止まった位置の差
    const cmp = await q(wa, async () => {
      const m = await import(new URL('js/games/billiards.js', location.href).href);
      const s = window.__s, x = s.last;
      const U = 1e4;
      const start = x.from.filter(([id]) => id !== 0).map(([id, bx, by]) => ({ id, x: bx / U, y: by / U })).concat([{ id: 0, x: x.cx / U, y: x.cy / U }]);
      const res = m.simulate(start, x.vx / U, x.vy / U, { record: true });
      const last = res.frames[res.frames.length - 1];
      let max = 0;
      for (const [id, bx, by] of s.balls) {
        const f = last.find((b) => b[0] === id);
        if (f) max = Math.max(max, Math.hypot(f[1] - bx / U, f[2] - by / U));
      }
      const potSame = JSON.stringify(res.pot.filter((v) => v > 0).sort()) === JSON.stringify(x.pot.slice().sort());
      return { maxPx: +(max * document.querySelector('#board canvas').getBoundingClientRect().width).toFixed(2), frames: res.frames.length, potSame, pot: x.pot, foul: x.foul, firstSame: res.first };
    });
    // 待って、再生が終わったあとの画面
    await sleep(Math.max(0, (cmp.frames * 1000) / 30 + 900 - (Date.now() - tGot)));
    if (i === 0) await shot(wa, 'bil-watch-end');
    rows.push({ shooter: sh === host ? 'host' : 'guest', got, moving: midA !== midB, ...cmp });
  }
  ok('前提: 打った手が相手の画面に届いた（3回以上）', rows.length >= 3 && rows.every((r) => r.got), rows);
  ok('1 見ている人の画面で、打球の動きが再生される（0.35秒と0.6秒で絵が変わる）', rows.every((r) => r.moving), rows);
  ok('2 再生の最後の形が、送られた止まった位置に合う（どの玉も1px 未満のずれ）', rows.every((r) => r.maxPx < 1), rows);
  ok('3 再生で落ちる玉が、送られた落ちた玉と同じ', rows.every((r) => r.potSame), rows);
  ok('4 打った人と見ている人の両方が打った（ホストとゲストの両方の向き）', new Set(rows.map((r) => r.shooter)).size === 2, rows.map((r) => r.shooter));
  return rows;
}

/* ---------- 的の早押しで、描くのが遅れた端末 ---------- */
// ゲストの画面の描き替え（requestAnimationFrame）を、ねらった的の出る予定の 0.05秒前から 0.5秒止めて、的を遅れて描かせる。
// 部屋を作った人は自分の画面に出てから約0.7秒で押す。ゲストの画面では、その知らせが届いても、描いた時刻から0.7秒たつまで的が残る（前は予定の時刻から数えて、届いたらすぐ消えた）。
async function matoLate(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) await grabState(p, 'targets'); // 的の早押しは始めたあとも描き直しが続くので、始めてから包んでも局面を拾える（--no-start で始めると、ねらった的が部屋を作った人の画面に出なかった。わけは追っていない）
  const play = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play', null, 20000)));
  ok('前提: 2台とも始まった', play.every(Boolean), play);
  const rows = [];
  for (let round = 0; round < 3; round++) {
    // ねらう的: ドクロでなく、出るまで1.5秒より先で、1.5秒以上出ている的
    const tg = await q(g, async () => {
      const { since } = await import(new URL('js/games/party.js', location.href).href);
      const s = window.__s;
      const t = since(`targets:${s.seed}:go`);
      const tg = s.targets.filter((x) => x.kind !== 'bomb' && x.at > t + 1500 && x.life >= 1500 && !s.best[x.id]).sort((a, b) => a.at - b.at)[0];
      return tg ? { id: tg.id, at: tg.at, life: tg.life, x: tg.x, y: tg.y } : null;
    });
    if (!tg) break;
    // ゲストの画面: 予定の 0.05秒前から 0.5秒、描き替えを止める。的の要素が出た・消えた時刻と、押した知らせが届いた時刻を書き留める
    await q(g, async (tg) => {
      const { since } = await import(new URL('js/games/party.js', location.href).href);
      const seed = window.__s.seed;
      const W = (window.__ml = { add: null, rm: null, best: null, frozeAt: null, thawAt: null, sinceAtAdd: null });
      const raf0 = window.__raf0 ?? (window.__raf0 = window.requestAnimationFrame.bind(window));
      let held = [];
      window.requestAnimationFrame = (cb) => {
        if (W.frozeAt !== null && W.thawAt === null) { held.push(cb); return 0; }
        return raf0(cb);
      };
      const wait = () => {
        const t = since(`targets:${seed}:go`);
        if (t < tg.at - 50) return setTimeout(wait, 5);
        W.frozeAt = performance.now();
        setTimeout(() => { W.thawAt = performance.now(); const h = held; held = []; h.forEach((cb) => raf0(cb)); }, 500);
      };
      wait();
      // 位置は数で比べる（tg.x * 100 の端数は、style.left に入れると丸められて文字では一致しないことがある）
      const isIt = (n) => n.classList?.contains('tg-target') && Math.abs(parseFloat(n.style.left) - tg.x * 100) < 0.01 && Math.abs(parseFloat(n.style.top) - tg.y * 100) < 0.01;
      const field = document.querySelector('#board .tg-target')?.parentElement ?? document.querySelector('#board');
      new MutationObserver((recs) => {
        for (const r of recs) {
          for (const n of r.addedNodes) if (isIt(n) && W.add === null) { W.add = performance.now(); W.sinceAtAdd = since(`targets:${seed}:go`); }
          for (const n of r.removedNodes) if (isIt(n) && W.add !== null && W.rm === null) W.rm = performance.now();
        }
      }).observe(field, { subtree: true, childList: true });
      const poll = () => { if (window.__s.best[tg.id] && W.best === null) { W.best = performance.now(); W.bestMs = window.__s.best[tg.id].ms; } if (W.rm === null) setTimeout(poll, 5); };
      poll();
    }, tg);
    // 部屋を作った人の画面: その的が自分の画面に出てから約0.7秒で押す
    const pressed = await q(host, async (tg) => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      for (let i = 0; i < 1500; i++) {
        const e = [...document.querySelectorAll('#board .tg-target')].find((x) => Math.abs(parseFloat(x.style.left) - tg.x * 100) < 0.01 && Math.abs(parseFloat(x.style.top) - tg.y * 100) < 0.01);
        if (e) {
          await wait(700);
          e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
          return true;
        }
        await wait(10);
      }
      return false;
    }, tg);
    const done = await waitFor(g, () => window.__ml.rm !== null, null, 6000);
    if (round === 0) await shot(g, 'mato-late-guest');
    const W = await q(g, () => window.__ml);
    const row = {
      pressed, done, bestMs: W.bestMs,
      drawLate: W.sinceAtAdd === null ? null : Math.round(W.sinceAtAdd - tg.at), // 予定の時刻から何 ms 遅れて描いたか
      shownFor: W.rm === null || W.add === null ? null : Math.round(W.rm - W.add), // 描いてから消えるまで
      bestBeforeRm: W.best !== null && W.rm !== null ? Math.round(W.rm - W.best) : null, // 知らせが届いてから消えるまで
      bestAfterAdd: W.best !== null && W.add !== null ? Math.round(W.best - W.add) : null,
    };
    rows.push(row);
    await q(g, () => { window.requestAnimationFrame = window.__raf0; });
    await sleep(800);
  }
  ok('前提: 3回とも、ゲストの画面で的を予定より0.4秒以上遅れて描き、部屋を作った人が押した', rows.length === 3 && rows.every((r) => r.pressed && r.done && r.drawLate >= 400), rows);
  ok('前提: 押した知らせは、ゲストの画面に的を描いたあとに届いた', rows.every((r) => r.bestAfterAdd > 0), rows);
  ok('1 ゲストの画面では、描いた時刻から押した人の速さだけ的が残る（差 0.08秒まで）', rows.every((r) => Math.abs(r.shownFor - r.bestMs) <= 80), rows);
  ok('2 知らせが届いてすぐには消えない（0.1秒より長く残る）', rows.every((r) => r.bestBeforeRm > 100), rows);
  return rows;
}

/* ---------- ためてビーム・指スマで、だれかが選んでも結果の動きが動き直さない ---------- */
// 人2人が1回目を選んで開いたあと、部屋を作った人の画面で、開いた直後に出た回数の決まった動き（CSS のアニメーション。結果の帯・揺れなど）の名前を集める。
// 3秒待ってからゲストだけが2回目を選び、部屋を作った人の画面で新しく始まった回数の決まった動きに、集めた名前が無いこと（前は選ぶたびに結果の帯・揺れが動き直した）。
async function pickAnim(id, ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) await grabState(p, id);
  await startGame(ctx);
  const play = await waitFor(g, () => window.__s?.round === 1 && Array.isArray(window.__s.picks), null, 20000);
  ok('前提: 始まった', play);
  await sleep(2600);
  // 回数の決まった CSS のアニメーション（名前と、付いている要素の class）
  const anims = (p, fresh) => q(p, (fresh) => document.getAnimations()
    .filter((a) => a instanceof CSSAnimation && document.getElementById('board')?.contains(a.effect?.target) && Number.isFinite(a.effect.getComputedTiming().iterations))
    .filter((a) => fresh === null || (a.currentTime ?? 0) < fresh)
    .map((a) => ({ name: a.animationName, cls: String(a.effect.target.className).slice(0, 40), t: Math.round(a.currentTime ?? 0) })), fresh);
  // 選ぶ（指スマは up 本を上げ、親なら 1 と言う。ためてビームは a の技。ビームはもう1人へ撃つ）
  const pick = (p, up, a = 'charge') => q(p, ([up, a]) => {
    const s = window.__s, o = window.__o;
    const m = window.__id === 'yubisuma' ? { t: 'pick', r: s.round, up, ...(s.parent === o.me ? { call: 1 } : {}) }
      : a === 'beam' ? { t: 'act', r: s.round, a, to: 1 - o.me } : { t: 'act', r: s.round, a };
    o.onMove(m);
  }, [up, a]);
  for (const p of pages) await q(p, (id) => { window.__id = id; }, id);
  // 1回目: 2人とも選ぶ（部屋を作った人の画面は、ゲストが選んだ知らせで描き直されてから局面を拾える）
  await pick(g, 0);
  await waitFor(host, () => window.__s?.picks?.some((x) => x !== null), null, 8000);
  await pick(host, 1);
  let opened = await waitFor(host, () => window.__s.round === 2 && !!window.__s.last, null, 8000);
  if (id === 'tamebeam' && opened) {
    // 2回目: 部屋を作った人がゲストへビーム、ゲストはため（ゲストに当たって揺れる）
    await sleep(1500);
    await pick(g, 0, 'charge');
    await waitFor(host, () => window.__s.picks.some((x) => x !== null), null, 8000);
    await pick(host, 0, 'beam');
    opened = await waitFor(host, () => window.__s.round === 3 && window.__s.last?.hit?.length === 1, null, 8000);
  }
  ok('前提: 選んだ回が開いた（ためてビームはゲストに当たった）', opened);
  const R = new Map();
  for (let i = 0; i < 8; i++) { for (const a of await anims(host, null)) R.set(a.name, a.cls); await sleep(150); }
  await shot(host, `${id}-opened`);
  ok('前提: 開いた直後に、回数の決まった動きが出た', R.size > 0, [...R]);
  await sleep(3000);
  // 2回目: ゲストだけが選ぶ
  await pick(g, 1);
  const seenPick = await waitFor(host, () => window.__s.picks.some((x) => x !== null), null, 8000);
  ok('前提: ゲストが選んだのが部屋を作った人の画面に届いた', seenPick);
  const P = [];
  for (let i = 0; i < 4; i++) { P.push(...(await anims(host, 300))); await sleep(80); }
  await shot(host, `${id}-after-pick`);
  const again = P.filter((a) => R.has(a.name));
  ok(`1 ${id}: ゲストが選んでも、部屋を作った人の画面で開いたときの動きが動き直さない`, again.length === 0, { again, R: [...R], P });
  const shakeNow = await q(host, () => document.querySelectorAll('#board .shake').length);
  ok(`2 ${id}: 揺れ（.shake）が付き直さない`, shakeNow === 0, shakeNow);
  return { R: [...R], P };
}

/* ---------- 五目並べの引き分け ---------- */
// 13路で、黒と白を (x + 2y) mod 4 の縞に置いていく（横は2つずつ・縦は1つずつ・斜めも2つまでしか並ばない）。人2人が交互に置き、引き分けで終わる画面を両方で見る。
async function gomokuDraw(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) { await grabState(p, 'gomoku'); await armStamp(p); }
  await startGame(ctx);
  const n = 13;
  let B = [], W = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) ((x + 2 * y) % 4 < 2 ? B : W).push(y * n + x);
  if (B.length < W.length) [B, W] = [W, B]; // 黒（1番手）が1つ多い
  const order = [];
  for (let i = 0; i < B.length; i++) { order.push(B[i]); if (W[i] !== undefined) order.push(W[i]); }
  // 局面を拾うため、2台とも1回描き直させる（はじめの描き方は包む前に済んでいる）
  await sleep(2600);
  const me = await Promise.all(pages.map((p) => q(p, () => window.__o?.me ?? null)));
  let k = 0;
  for (const i of order) {
    // いまの番の人の画面から置く（どちらの画面も局面を拾えていなければ、席の番号で決める: 1番手はホストの席）
    const st = await q(host, () => window.__s ? { count: window.__s.count, turn: window.__s.turn, end: !!(window.__s.won || window.__s.grid.every((v) => v !== null)) } : null);
    if (st?.end) break;
    const turn = st ? st.turn : k % 2;
    const mover = (me[0] ?? 0) === turn ? host : g;
    await waitFor(mover, (k) => (window.__s?.count ?? 0) >= k && window.__o?.canMove, k, 6000); // 置く人の画面に前の手が届いてから
    await q(mover, (i) => window.__o.onMove(i), i);
    k++;
    const got = await waitFor(host, (k) => (window.__s?.count ?? 0) >= k || window.__s?.won, k, 6000);
    if (!got) break;
    if (me[0] === null) me[0] = await q(host, () => window.__o?.me ?? null);
  }
  const ended = await Promise.all(pages.map((p) => waitFor(p, () => window.__stampAt !== null, null, 10000)));
  await sleep(600);
  await shot(host, 'gomoku-draw-host');
  await shot(g, 'gomoku-draw-guest', { full: true });
  const R = await Promise.all(pages.map((p) => q(p, () => ({
    count: window.__s.count, won: window.__s.won, full: window.__s.grid.every((v) => v !== null),
    stamp: document.querySelector('.end-stamp')?.textContent ?? null, stampCls: document.querySelector('.end-stamp')?.className ?? null,
    status: document.getElementById('status')?.textContent.replace(/\s+/g, ' ').slice(0, 160),
    slow: !!document.querySelector('.slow-dim, .slowmo, [class*="slow"]'),
  }))));
  ok('前提: 置いた手が全部通り、勝ちなしで終わった', R.every((r) => !r.won) && k >= 100, { k, R });
  ok('1 2台とも「引き分け」の判子が出る', ended.every(Boolean) && R.every((r) => r.stamp?.includes('引き分け')), R);
  ok('2 2台とも状態の欄が引き分けを伝える', R.every((r) => /引き分け/.test(r.status ?? '')), R.map((r) => r.status));
  return { k, R };
}

/* ---------- スロットカー ---------- */
async function slotGuest({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) {
    await armStamp(p);
    await q(p, async () => {
      window.__slc = await import(new URL('js/games/slotcar.js', location.href).href);
      window.__sl = { endAt: null, holdAt: null, hold: null };
      const f = () => {
        const u = window.__slc.peekUi();
        if (u?.phase === 'end' && window.__sl.endAt === null) window.__sl.endAt = performance.now();
        const h = document.querySelector('#board [data-end-hold]');
        if (h && window.__sl.holdAt === null) { window.__sl.holdAt = performance.now(); window.__sl.hold = Number(h.dataset.endHold); }
        if (window.__stampAt === null) requestAnimationFrame(f);
      };
      f();
    });
  }
  const play = await Promise.all(pages.map((p) => waitFor(p, () => window.__slc.peekUi()?.phase === 'play', null, 20000)));
  ok('前提: 2台とも走り始めた', play.every(Boolean), play);
  const end = await Promise.all(pages.map((p) => waitFor(p, () => window.__sl.endAt !== null, null, 120000)));
  ok('前提: 2台とも決着した', end.every(Boolean), end);
  await sleep(900);
  await shot(g, 'slot-guest-slow');
  await Promise.all(pages.map((p) => waitFor(p, () => window.__stampAt !== null, null, 8000)));
  await shot(g, 'slot-guest-stamp');
  const R = await Promise.all(pages.map((p) => q(p, () => ({ ...window.__sl, stampAt: window.__stampAt, cars: window.__slc.peekUi().cars.map((c) => c.d) }))));
  const want = 300 + 2000 + 400;
  ok('1 ゲストの画面でもスローが始まる（盤に data-end-hold が付く）', R[1].hold === want, R[1]);
  const gap = R.map((r) => (r.stampAt === null ? null : Math.round(r.stampAt - r.endAt)));
  ok(`2 判子はゲストの画面でもスロー（${want}ms）のあとに出る`, gap[1] !== null && gap[1] >= want - 100, { gap, R });
  ok('3 部屋を作った人の画面も同じ', R[0].hold === want && gap[0] !== null && gap[0] >= want - 100, { gap, R });
  return { gap, R };
}
