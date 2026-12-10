// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-10 の3回目に確かめるもの（11-04 の金魚すくい・11-06 の紙相撲・11-09 の雪合戦・11-10 の切り紙あて）の play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1210.mjs。名前は下の見出し）。
//   kg-open … node tools/play-two.mjs kirigami --rule rounds=5 --script <この台本>（UNV_CHECK=kg-open）
//     切り紙あての答えのときに紙が開く動きの途中（11-10）: 人2人が1問目に答えて締め切り、正解の紙（.kg-open）が出てから1.4秒、両方の画面で毎フレームその切り抜き（clip-path）を読む。
//     出た瞬間は折った形（clipOf）で、0.08秒・0.2秒の所で撮った絵は途中まで開いた形（撮り終えた直後に読んだ広さでも、まだ全体でない）。広さは途中の値を何段もとって減らずに広がり、1.3秒までに紙の全体になる。動きの途中で紙が作り直されて折った形へ戻らない。
//   yuki-cpu-safe … node tools/play-two.mjs yuki --rule lives=5 --rule walls=0 --script <この台本>（hook の写しで。UNV_CHECK=yuki-cpu-safe）
//     雪合戦で当たった直後に CPU と代わったとき（11-09 の直し。yuki.js の cpu() の safeUntil）: ゲストの画面で、部屋を作った人の雪玉をゲストの上に置いて当て、すぐ部屋を出る。
//     部屋を作った人の画面で、その席の CPU の動きができたら、部屋を作った人の雪玉を CPU の位置に毎フレーム置き続ける。CPU の当たらない時間は、当たりが届いたときの点滅の終わりを引き継ぎ、
//     その時刻より前には当たらず、過ぎるとすぐ当たる（前は CPU に代わった瞬間に当たっていた）。
//   sumo-late … node tools/play-two.mjs sumo --rule rounds=1 --script <この台本>（hook の写しで。UNV_CHECK=sumo-late）
//     紙相撲の最初の対局の1回戦の途中でホストが読み込み直し、つながるまでに2秒以上かかったとき（11-06 の直し。sumo.js の progOf の端数と、送る速さ vx・vy）:
//     取り組みが始まって3秒たってから、ゲストがトンを4回押し、すぐ部屋を作った人が読み込み直す。読み込み直した画面は、中継サーバーの受け取りを 2.6秒遅らせる（写しの net.js）。
//     部屋を作った人の画面は、つながる前に2秒の数えを終えて取り組みに入っていて（そのときの前は、どちらも「1回戦の取り組み」で並んで引き継がなかった）、
//     ゲストが覚えている続き（have）を引き継ぐ: 段階・経った時間・力士の位置・速さがゲストの覚えと同じで、速さは0でない（勢いが続く）。そのあと2台の力士の位置がそろう（始めの位置へ戻らない）。
//   kingyo-reload … node tools/play-two.mjs kingyo --rule time=90 --script <この台本>（UNV_CHECK=kingyo-reload）
//     金魚すくいのポイを途中まで破ってから読み込み直したとき・部屋を出た人の代わりの CPU（11-04 の Codex の点検の直し。kingyo.js の broke）:
//     ゲストがポイを水に入れたまま1枚破り、局面の破れた枚数が1になったら読み込み直す。読み込み直したゲストの画面は「のこり2枚」から続く。
//     そのあとゲストが部屋を出ると、部屋を作った人の画面の CPU が続きの枚数から破る（最初の破る手が n=1 で、局面の破れた枚数が2になる）。
// hook の写しは unverified-1210.mjs が作る（yuki: yuki.js の ui を globalThis.__yui() で読む。sumo: net.js の受け取りの登録を sessionStorage の __netDelay ミリ秒遅らせる1行と、
//   sumo.js の試合の状態を globalThis.__sm に出し、引き継ぐ前と後を globalThis.__smPre・__smAdopted に残す3行）。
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
  const T = { 'kg-open': kgOpen, 'yuki-cpu-safe': yukiCpuSafe, 'sumo-late': sumoLate, 'kingyo-reload': kingyoReload }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs, watchErr });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);
// ゲームの render を包んで、最後に描いた局面と描き方を window.__s・window.__o に置く（ゲームのファイルは変えない）
const grabState = (p, id) => q(p, async (id) => {
  const { GAMES } = await import('./js/games/index.js');
  const g = GAMES[id];
  if (g.__grab) return;
  const orig = g.render;
  g.render = function (root, s, o) { window.__s = s; window.__o = o; return orig.apply(this, arguments); };
  g.__grab = true;
}, id);
const leaveRoom = async (p) => { await p.click('#btn-leave'); await p.click('.leave-pop button:has-text("出る")', { timeout: 5000 }); await p.waitForSelector('#screen-home:not([hidden])', { timeout: 8000 }); };

/* ---------- 切り紙あての紙が開く動きの途中 ---------- */
// 切り抜きの多角形（"polygon(a% b%, …)"）の広さ（紙全体の何 % か）
const areaOf = (clip) => {
  const pts = [...String(clip).matchAll(/(-?[\d.]+)%\s+(-?[\d.]+)%/g)].map((m) => [+m[1], +m[2]]);
  if (pts.length < 3) return clip === 'none' ? 100 : null;
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2 / 100;
};
// 正解の紙（.kg-open）が出た瞬間から 1.4秒、毎フレーム切り抜きを書き留める（1問目の分だけ）
const armKg = (p) => q(p, () => {
  const W = (window.__kg = { t0: null, samples: [], els: [] });
  const board = document.getElementById('board');
  const loop = () => {
    const t = performance.now() - W.t0;
    const el = board.querySelector('.kg-open');
    if (el && !W.els.includes(el)) W.els.push(el);
    W.samples.push([Math.round(t), el ? getComputedStyle(el).clipPath : null, W.els.indexOf(el)]);
    if (t < 1400) requestAnimationFrame(loop);
  };
  new MutationObserver((_, mo) => {
    const el = board.querySelector('.kg-open');
    if (!el || W.t0 !== null) return;
    W.t0 = performance.now();
    W.els.push(el);
    W.samples.push([0, getComputedStyle(el).clipPath, 0]); // 出た瞬間（動きが始まる前）
    requestAnimationFrame(loop);
    mo.disconnect();
  }).observe(board, { subtree: true, childList: true });
});
async function kgOpen({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) { await grabState(p, 'kirigami'); await armKg(p); }
  const open = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'open' && window.__s.q === 0, null, 20000)));
  ok('前提: 2台とも1問目が出た', open.every(Boolean), open);
  const folds = await q(host, () => ({ easy: 1, normal: 2, hard: 3 }[window.__s.rules?.level ?? 'normal'] ?? 2));
  await sleep(500);
  // 2人とも答えて締め切る（答えを見せる間に紙が開く）
  await Promise.all(pages.map((p) => q(p, () => window.__o.onMove({ t: 'ans', q: window.__s.q, c: 0, ms: 900 }))));
  const shown = await waitFor(host, () => window.__kg.t0 !== null, null, 8000);
  ok('前提: 正解の紙が出た', shown);
  const at = [];
  for (const ms of [80, 200]) {
    await waitFor(host, (ms) => performance.now() - window.__kg.t0 >= ms, ms, 3000);
    await shot(host, `kg-open-${ms}`);
    // 撮り終えた直後に読む（撮った絵はこれより前の形なので、これが全体でなければ絵も途中の形）
    const cur = await q(host, () => [Math.round(performance.now() - window.__kg.t0), getComputedStyle(document.querySelector('#board .kg-open')).clipPath]);
    at.push({ ms, t: cur[0], area: areaOf(cur[1]) });
  }
  await Promise.all(pages.map((p) => waitFor(p, () => window.__kg.samples.length && window.__kg.samples.at(-1)[0] >= 1400, null, 5000)));
  await shot(host, 'kg-open-end');
  const res = await Promise.all(pages.map((p) => q(p, () => window.__kg)));
  // 折った形の広さ（kirigami.js の clipOf と同じ写し方で REGION を % にして測る）
  const REGION = await q(host, async () => (await import('./js/games/kirigami.js')).REGION);
  const pc = (v) => ((v + 0.04) / 1.08) * 100;
  const want0 = areaOf(`polygon(${REGION[folds].map(([x, y]) => `${pc(x)}% ${pc(y)}%`).join(', ')})`);
  const view = res.map((W) => {
    const areas = W.samples.map(([t, c, i]) => [t, areaOf(c), i]);
    const first = areas[0]?.[1];
    const full = areas.find(([, a]) => a !== null && a >= 99.5);
    const mids = new Set(areas.filter(([, a]) => a !== null && a > first + 1 && a < 99.5).map(([, a]) => a.toFixed(1)));
    const drops = areas.filter(([, a], k) => k > 0 && a !== null && areas[k - 1][1] !== null && a < areas[k - 1][1] - 0.2);
    return { first, fullAt: full?.[0] ?? null, mids: mids.size, drops: drops.length, els: W.els.length, frames: areas.length };
  });
  ok(`1 紙が出た瞬間は折った形（${folds}回折り。広さ約 ${want0.toFixed(1)}%）`, view.every((v) => Math.abs(v.first - want0) < 1), { want0, view });
  ok('2 0.08秒・0.2秒の所で撮った絵は途中まで開いた形（撮り終えた直後の広さが、0.08秒より0.2秒のほうが広く、まだ全体ではない）', at[0].area > want0 + 1 && at[1].area > at[0].area && at[1].area < 99.5, at);
  ok('3 開く途中の広さを何段もとって、減らずに広がる（両方の画面）', view.every((v) => v.mids >= 8 && v.drops === 0), view);
  ok('4 1.3秒までに紙の全体になる（両方の画面）', view.every((v) => v.fullAt !== null && v.fullAt >= 500 && v.fullAt <= 1300), view);
  ok('5 動きの途中で紙が作り直されない（両方の画面）', view.every((v) => v.els === 1), view);
  return { folds, at, view };
}

/* ---------- 雪合戦で当たった直後に CPU と代わったとき ---------- */
async function yukiCpuSafe({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  const live = await Promise.all([host, g].map((p) => waitFor(p, () => globalThis.__yui?.()?.cur?.s?.phase === 'play' && !!globalThis.__yui().self, null, 20000)));
  ok('前提: 2台とも雪合戦が始まった', live.every(Boolean), live);
  await sleep(1200);
  const seat = await q(g, () => globalThis.__yui().me);
  const hostSeat = await q(host, () => globalThis.__yui().me);
  ok('前提: 部屋を作った人とゲストが別のチーム', (seat + hostSeat) % 2 === 1, { seat, hostSeat });
  // 部屋を作った人の画面: 当たりが届いた時刻・点滅の終わり・CPU の動きができた時刻と当たらない時間の終わり・CPU に当たった時刻を書き留め、CPU の位置に雪玉を置き続ける
  await q(host, async ({ seat, hostSeat }) => {
    const { sims } = await import('./js/games/yuki.js');
    const key = `${globalThis.__yui().cur.s.seed}:${seat}`;
    const W = (window.__yk = { start: performance.now(), tHit: null, blink: null, tCpu: null, safe0: null, hits0: null, tHit2: null, pins: 0 });
    const loop = () => {
      const u = globalThis.__yui();
      const now = performance.now();
      if (W.tHit === null && u.cur.s.hits[seat] >= 1) W.tHit = now;
      if (W.tHit !== null && W.blink === null && u.blink.has(seat)) W.blink = u.blink.get(seat);
      const c = sims.get(key);
      if (c && W.tCpu === null) { W.tCpu = now; W.safe0 = c.safeUntil; W.hits0 = c.hits; }
      if (c && W.tHit2 === null) {
        if (c.hits > W.hits0) W.tHit2 = now;
        else {
          let b = u.balls.find((x) => x.id === '__pin');
          if (!b) { b = { id: '__pin', from: hostSeat, x: c.x, y: c.y, vx: 0, vy: 0 }; u.balls.push(b); W.pins++; }
          b.x = c.x; b.y = c.y;
        }
      }
      if (W.tHit2 === null && now - W.start < 25000) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }, { seat, hostSeat });
  // ゲストの画面: 部屋を作った人の雪玉をゲストの上に置く（ゲストの画面が当たりを決めて送る）→ 当たったらすぐ部屋を出る
  await q(g, (hostSeat) => { const u = globalThis.__yui(); u.balls.push({ id: '__hit', from: hostSeat, x: u.self.x, y: u.self.y, vx: 0, vy: 0 }); }, hostSeat);
  const hit = await waitFor(g, () => globalThis.__yui().hits.length >= 1, null, 3000);
  ok('前提: ゲストの画面で当たった', hit);
  await leaveRoom(g);
  const done = await waitFor(host, () => window.__yk.tHit2 !== null, null, 15000);
  await shot(host, 'yuki-cpu-safe-host');
  const W = await q(host, () => window.__yk);
  ok('前提: 部屋を作った人の画面に当たりが届き、点滅の終わりを覚えた', W.tHit !== null && W.blink !== null, W);
  ok('前提: 点滅している間に、出た人の席を CPU が代わった', W.tCpu !== null && W.tCpu < W.blink - 150, W);
  ok('1 CPU の当たらない時間は、人だったときの点滅の終わりを引き継ぐ', W.safe0 !== null && Math.abs(W.safe0 - W.blink) < 1, W);
  ok('2 CPU は当たらない時間の終わりより前には当たらない（雪玉を置き続けても）', done && W.tHit2 >= W.safe0 - 20, { ...W, early: W.tHit2 - W.safe0 });
  ok('3 当たらない時間が過ぎると、置いた雪玉がすぐ当たる（0.6秒のうち）', done && W.tHit2 - W.safe0 < 600, { ...W, late: W.tHit2 - W.safe0 });
  return W;
}

/* ---------- 紙相撲でホストが読み込み直し、つながるまでに2秒以上かかったとき ---------- */
const smView = (p) => q(p, () => {
  const S = globalThis.__sm;
  if (!S) return null;
  return { phase: S.game.phase, round: S.game.round, phaseT: +S.game.phaseT.toFixed(3), heardPT: S.heardPT, w: S.ring.w.map((w) => [+w.x.toFixed(3), +w.y.toFixed(3), +w.vx.toFixed(3), +w.vy.toFixed(3)]) };
});
async function sumoLate({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  const fight = await Promise.all([host, g].map((p) => waitFor(p, () => globalThis.__sm?.game.phase === 'fight' && globalThis.__sm.game.round === 0, null, 20000)));
  ok('前提: 2台とも1回戦の取り組みが始まった', fight.every(Boolean), fight);
  await sleep(3000);
  // ゲストがトンを4回押す（0.3秒おき）
  for (let i = 0; i < 4; i++) {
    await q(g, () => document.querySelector('#board canvas').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })));
    await sleep(300);
  }
  const before = await smView(g);
  ok('前提: ゲストが覚えている状態は1回戦の取り組みの途中で、力士が動いている', before?.phase === 'fight' && before.round === 0 && before.w.some((w) => Math.hypot(w[2], w[3]) > 0.005), before);
  // 部屋を作った人が読み込み直す（読み込み直した画面は、中継サーバーの受け取りを 2.6秒遅らせる）
  await q(host, () => sessionStorage.setItem('__netDelay', '2600'));
  await host.reload();
  // 読み込み直したあとのゲストの覚え（前のホストの最後の状態で止まる。新しいホストの状態は前へ戻っているので受け入れない）。
  // 読み込み直す直前にも前のホストから状態が届くことがあるので、before ではなくこれと比べる
  const have = await smView(g);
  const adopted = await waitFor(host, () => !!globalThis.__smAdopted, null, 20000);
  const pre = await q(host, () => globalThis.__smPre ?? null);
  const ad = await q(host, () => globalThis.__smAdopted ?? null);
  await sleep(1500);
  await shot(host, 'sumo-late-host');
  await shot(g, 'sumo-late-guest');
  const after = await Promise.all([host, g].map(smView));
  ok('前提: 読み込み直した画面は、つながる前に2秒の数えを終えて取り組みに入っていた', pre?.phase === 'fight' && pre.round === 0, pre);
  ok('1 読み込み直した部屋を作った人の画面が、ゲストの覚えている続きを引き継ぐ（段階・経った時間）', adopted && ad?.phase === 'fight' && ad.round === 0 && Math.abs(ad.phaseT - have.heardPT) < 0.01 && have.heardPT - before.heardPT < 1, { before: { phase: before.phase, heardPT: before.heardPT }, ad, have });
  const near = (a, b, e) => a.length === b.length && a.every((w, i) => w.every((v, k) => Math.abs(v - b[i][k]) < e));
  ok('2 力士の位置と速さもゲストの覚えと同じで、速さは0でない（勢いが続く）', ad && near(ad.w, have.w, 0.002) && ad.w.some((w) => Math.hypot(w[2], w[3]) > 0.005), { ad: ad?.w, have: have.w });
  ok('3 そのあと2台の力士の位置がそろい、始めの位置へ戻らない', after.every(Boolean) && near(after[0].w.map((w) => w.slice(0, 2)), after[1].w.map((w) => w.slice(0, 2)), 0.06) && after[0].phase === 'fight' && after[0].phaseT > before.heardPT,
    { after: after.map((v) => v && { phase: v.phase, phaseT: v.phaseT, w: v.w }), before: before.w });
  return { before, pre, ad, after };
}

/* ---------- 金魚すくいのポイを途中まで破ってから読み込み直したとき ---------- */
async function kingyoReload({ host, guests, sleep, shot, ok, watchErr }) {
  const [g] = guests;
  for (const p of [host, g]) await grabState(p, 'kingyo');
  const play = await Promise.all([host, g].map((p) => waitFor(p, () => window.__s?.phase === 'play' && !!document.querySelector('#board .kg-canvas'), null, 20000)));
  ok('前提: 2台とも始まった', play.every(Boolean), play);
  const seat = await q(g, () => window.__o.me);
  // ゲストがポイを水に入れたまま（動かさない）にして、1枚破れるのを待つ
  const box = await g.locator('#board .kg-canvas').boundingBox();
  await g.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  await g.mouse.down();
  const broke = await waitFor(host, (seat) => (window.__s.broke?.[seat] ?? 0) === 1, seat, 12000);
  await g.mouse.up();
  ok('前提: ゲストのポイが1枚破れ、部屋を作った人の局面の破れた枚数が1になった', broke);
  await sleep(500);
  await g.reload();
  await g.waitForSelector('#board .kg-canvas', { timeout: 15000 });
  const note = await waitFor(g, () => /のこり\d枚/.test(document.querySelector('#board .cc-log')?.textContent ?? ''), null, 8000);
  const text = await q(g, () => document.querySelector('#board .cc-log')?.textContent ?? '');
  await shot(g, 'kingyo-reload-guest');
  ok('1 読み込み直したゲストの画面は「のこり2枚」から続く', note && text.includes('のこり2枚'), text);
  // 部屋を作った人の画面: CPU の手を書き留める
  await q(host, async (seat) => {
    const { GAMES } = await import('./js/games/index.js');
    const G = GAMES.kingyo;
    window.__cpuMoves = [];
    const orig = G.cpu;
    G.cpu = function (s, p) { const m = orig.apply(this, arguments); if (m && p === seat) window.__cpuMoves.push({ ...m, brokeBefore: s.broke?.[p] ?? 0 }); return m; };
  }, seat);
  await leaveRoom(g);
  const cpuBroke = await waitFor(host, (seat) => (window.__s.broke?.[seat] ?? 0) >= 2 || window.__s.phase === 'end', seat, 80000);
  const res = await q(host, (seat) => ({ broke: window.__s.broke?.[seat] ?? 0, out: window.__s.out[seat], phase: window.__s.phase, moves: window.__cpuMoves.filter((m) => m.t === 'break') }), seat);
  await shot(host, 'kingyo-reload-host');
  ok('前提: 出た人の席の CPU が時間内にポイを破った', cpuBroke && res.moves.length > 0, res);
  ok('2 CPU は続きの枚数から破る（最初の破る手が n=1 で、局面の破れた枚数が2になる）', res.moves[0]?.n === 1 && res.broke >= 2, res);
  return { text, res };
}
