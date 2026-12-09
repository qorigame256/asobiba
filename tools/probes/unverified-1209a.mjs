// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、人が2人の部屋で見るものを確かめる play-two.mjs 用の台本（2026-12-09）。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1209.mjs。壊す確認は tools/break-plans/unverified-1209.json）。
// hook の確認は、unverified-1209.mjs が作る写し（net.js の __drop(msg, 渡す関数)・yuki.js の __yukiUi・danmaku.js の __danmakuUi）で動かす。
//   yuki-late     … node tools/play-two.mjs yuki --cpus 2 --rule lives=5 --rule time=120 --app <写し> --script <この台本>（UNV_CHECK=yuki-late）
//     ゲストの画面で、雪玉の乗った知らせ（stream の t）を 2.5秒遅らせて渡す（ホストと CPU が投げた雪玉が、当たりの手より遅れて届く）。
//     25秒のあいだ、渡すときにもうだれかに当たっていた雪玉（局面の used）が、ゲストの盤（ui.balls）に出ない（yuki.js の onStream。2026-12-03 の Codex の点検）。
//   yuki-batch    … 同じ命令で UNV_CHECK=yuki-batch。対局が始まったら、遅らせる代わりに次の形で渡す:
//       ホストから届く雪玉の乗った知らせと手（move・state）をため、同じ人（ゲストでない人）の当たりが2つたまったら、通信が詰まっていた端末に
//       まとめて届いた形で渡す（雪玉の知らせを全部 → いちばん新しい手の一覧を1つだけ。2つの当たりが1回の描き直しで入る）。
//       手を渡す前にゲストの盤にあった1つ目の雪玉も、渡したあと盤から消える（yuki.js の render の「s.used はすべて消す」。2026-12-04 の Codex の点検）。
//       5秒たっても2つたまらなければ、同じ形で渡して、ため直す。
//   danmaku-slide … node tools/play-two.mjs danmaku --cpus 2 --rule turret=on --rule time=60 --rule lives=3 --rule level=easy --app <写し> --script <この台本>（UNV_CHECK=danmaku-slide）
//     ホストの自機を弾の中へ動かして脱落させ、砲台で1回撃つ（左寄り）。時間切れ（60秒）の少し前に右寄りを押し、大砲が滑っている間に時間切れにする。
//     滑り終わっても撃たず（局面の shots が増えない）、大砲は最後に撃った所へ戻る（danmaku.js の fireAim。2026-12-04 の Codex の点検）。
// 次の3つは本体の app/ で動かす（--no-start。ゲストは「🌙 暗い色」をオンにして開き直してから始める。暗いときの色は最初の「夜」）。2026-11-27 に足した盤のゲームを、人が2人の部屋で決着まで:
//   omosa-two  … node tools/play-two.mjs omosa --no-start --script <この台本>（UNV_CHECK=omosa-two）
//     重さの手番。ホストの1手目はマウスで駒をつまんで行き先まで引っぱって離す（util.js の grabbable）。ホストが槍を選んだ1回目に、ゲストの画面のホストの時計に
//     動かしたあとの薄い印（+3）と「相手へ」が出る（相手の迷いが見える。omosa.js の peekF）。ゲストが「⇅ 盤の向き」で盤を回すと、時計の行と駒の向きが入れ替わる。
//     ホストが槍で王を取って決着: 両方の画面で王のマスが赤く（.om-king）、決め手のスロー（.slow-dim）のあと判子（.end-stamp）。
//   utsuri-two … node tools/play-two.mjs utsuri --no-start --script <この台本>（UNV_CHECK=utsuri-two）
//     色うつり四目。ホストの1手目はマウスでつまんで動かす。ホストが駒を選んだ1回目に、ゲストの画面に相手の迷い（点線）が出る。
//     ゲストの画面で、ホストが動かした駒が元のマスから滑ってきて、色が変わる駒はくるっと回る（.dye）。ホストが上の段に4つ並べて決着: 両方の画面にそろった線とスローと判子。
//   tasuu-four … node tools/play-two.mjs tasuu --rule players=4 --no-start --script <この台本>（UNV_CHECK=tasuu-four）
//     多数決の陣地の4人の盤（人2人・CPU 2人）。ホストは「2回押して置く」: 1回目にホストの画面に薄い石、ゲストの画面に相手の迷い（点線）が出て、2回目で置かれる。
//     4人の盤が横にはみ出さない。決着まで打ち（ホストとゲストは空いている陣地の左から置く）、両方の画面で判子が出る。
//   sukumi-drag … node tools/play-two.mjs sukumi --script <この台本>（UNV_CHECK=sukumi-drag）
//     三すくみの駒。ホストがマウスで駒をつまんで1つ前へ引っぱる: 引っぱっている間、浮いた写し（.grab-ghost）が指の下にあり、離すと動く
//     （写しが画面の下の外に出ていたのを 2026-12-09 に直した。style.css の body > .grab-ghost。色うつり四目と三すくみの駒の2つで起きていた）。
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
  for (const [who, p] of [['ホスト', host], ...guests.map((g, i) => [`ゲスト${i + 1}`, g])]) p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  const T = { 'yuki-late': yukiLate, 'yuki-batch': yukiLate, 'danmaku-slide': danmakuSlide, 'omosa-two': omosaTwo, 'utsuri-two': utsuriTwo, 'sukumi-drag': sukumiDrag, 'tasuu-four': tasuuFour }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

/* ---------- 雪合戦: もう当たった雪玉が遅れて届く・2つの当たりがまとめて届く ---------- */
async function yukiLate(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  const D = 2500; // 雪玉の乗った知らせを遅らせる長さ
  await q(g, (D) => {
    const U = () => globalThis.__yukiUi?.();
    const L = (window.__late = { phase: 'A', A: [], B: [], held: [], holdAt: 0, base: null, pass: 0 });
    const has = (id) => !!U()?.balls.some((b) => b.id === id);
    // ためた知らせを、通信が詰まっていた端末にまとめて届いた形で渡す: 雪玉の乗った知らせを先に全部渡し（雪玉が盤に出る）、そのあといちばん新しい手の一覧を1つだけ渡す
    // （2つの当たりが1回の描き直しで入る）。dbl があれば、その人の新しい当たりの雪玉が、手を渡す前と後に盤にあったかを書き留める
    const release = (dbl) => {
      const held = L.held;
      L.held = [];
      const ui = U();
      for (const h of held) if (h.msg.type === 'stream') h.deliver(h.msg);
      const hand = held.filter((h) => h.msg.type !== 'stream');
      const lastMove = [...hand].reverse().find((h) => h.msg.type === 'move');
      const later = lastMove ? hand.slice(hand.indexOf(lastMove) + 1) : hand; // いちばん新しい手の一覧より後に来た state だけ渡す（前の state は中の手が古い）
      let rec = null;
      if (dbl && lastMove) {
        const [p, mp] = dbl;
        const ks = [...mp.keys()].sort((a, b) => a - b);
        const balls = ks.map((k) => mp.get(k));
        rec = { p: Number(p), ks, balls, before: balls.map(has), hitsBefore: ui.cur.s.hits[p], usedBefore: balls.map((b) => ui.cur.s.used.includes(b)) };
      }
      if (lastMove) lastMove.deliver(lastMove.msg);
      for (const h of later) h.deliver(h.msg);
      if (rec) {
        const s = U().cur.s;
        rec.after = rec.balls.map(has);
        rec.hitsAfter = s.hits[rec.p];
        rec.usedAfter = rec.balls.map((b) => s.used.includes(b));
        setTimeout(() => { rec.after80 = rec.balls.map(has); }, 80);
        L.B.push(rec);
      }
    };
    L.release = release;
    globalThis.__drop = (msg, deliver) => {
      // B: 雪玉の乗った知らせも、手と一緒にためる（ためている間に投げられた雪玉は、まとめて届くときに盤に出る）
      if (L.phase === 'B' && msg.type === 'stream' && Array.isArray(msg.d?.t) && msg.d.t.length) {
        const s = U()?.cur?.s;
        if (!s || s.phase !== 'play') return false;
        if (!L.held.length) { L.holdAt = performance.now(); L.base = s.hits.slice(); }
        L.held.push({ msg, deliver });
        return true;
      }
      // A: 雪玉の乗った知らせを D ミリ秒遅らせて渡す
      if (msg.type === 'stream' && Array.isArray(msg.d?.t) && msg.d.t.length && L.phase === 'A') {
        setTimeout(() => {
          const used = U()?.cur?.s?.used ?? [];
          const ids = msg.d.t.map((e) => e[1]);
          const late = ids.filter((id) => used.includes(id));
          deliver(msg);
          const shown = late.filter(has);
          if (L.phase === 'A') L.A.push({ ids, late, shown });
        }, D);
        return true;
      }
      // B: ホストから届く手をためる
      if (L.phase === 'B' && (msg.type === 'move' || msg.type === 'state')) {
        const ui = U();
        const s = ui?.cur?.s;
        if (!s || s.phase !== 'play') return false;
        if (!L.held.length) { L.holdAt = performance.now(); L.base = s.hits.slice(); }
        L.held.push({ msg, deliver });
        const lastMove = [...L.held].reverse().find((h) => h.msg.type === 'move' && Array.isArray(h.msg.moves));
        const ks = {};
        for (const m of lastMove?.msg.moves ?? []) {
          if (m?.t !== 'hit' || !Number.isInteger(m.p) || !Number.isInteger(m.k) || m.k < (L.base[m.p] ?? 0)) continue;
          (ks[m.p] ??= new Map()).set(m.k, m.b);
        }
        const dbl = Object.entries(ks).find(([p, mp]) => Number(p) !== ui.me && mp.size >= 2);
        if (dbl || performance.now() - L.holdAt > 5000) { L.pass += dbl ? 0 : 1; release(dbl ?? null); }
        return true;
      }
      return false;
    };
  }, D);
  const started = await waitFor(g, () => globalThis.__yukiUi?.()?.cur?.s?.phase === 'play', null, 20000);
  ok('前提: 対局が始まった（ゲストの局面が play）', started);
  if (!started) return {};
  const n = await q(g, () => globalThis.__yukiUi().cur.s.n);
  if (CHECK === 'yuki-batch') return yukiBatch(ctx, n);
  // A: 25秒
  await sleep(12000);
  await shot(g, 'yuki-late-A');
  await sleep(13000);
  const A = await q(g, () => window.__late.A);
  const lateN = A.filter((x) => x.late.length).length;
  const shownN = A.filter((x) => x.shown.length).length;
  const aInfo = { n, delivered: A.length, withBalls: A.reduce((a, x) => a + x.ids.length, 0), late: lateN, lateIds: A.flatMap((x) => x.late).slice(0, 12), shown: A.flatMap((x) => x.shown) };
  ok('前提 A: 遅らせた雪玉のうち、渡すときにもうだれかに当たっていたものがある', lateN >= 1, aInfo);
  ok('A もう当たった雪玉が遅れて届いても、ゲストの盤に出ない', lateN >= 1 && shownN === 0, aInfo);
  return { A: aInfo };
}
async function yukiBatch({ guests, shot, sleep, ok }, n) {
  const [g] = guests;
  // B: 2つの当たりがまとめて届くまで（最長70秒）
  await q(g, () => { window.__late.phase = 'B'; });
  let B = [];
  for (let i = 0; i < 70; i++) {
    await sleep(1000);
    B = await q(g, () => window.__late.B);
    const phase = await q(g, () => globalThis.__yukiUi?.()?.cur?.s?.phase);
    if (B.filter((r) => r.before[0]).length >= 2 || phase !== 'play') break;
  }
  await shot(g, 'yuki-late-B');
  await q(g, () => { const L = window.__late; L.phase = 'off'; if (L.held.length) L.release(null); });
  await sleep(300);
  B = await q(g, () => window.__late.B);
  const passes = await q(g, () => window.__late.pass);
  const firstSeen = B.filter((r) => r.before[0] && !r.usedBefore[0]);
  const bInfo = { batches: B.length, passes, firstSeen: firstSeen.length, recs: B.slice(0, 6) };
  ok('前提 B: 同じ人の当たり2つがまとめて届き（ゲストの局面の当たりが一度に2つ以上増え）、届く前の盤に1つ目の雪玉があった',
    firstSeen.length >= 1 && firstSeen.every((r) => r.hitsAfter - r.hitsBefore >= 2 && r.usedAfter.every(Boolean)), bInfo);
  ok('B まとめて届いた当たりの雪玉は、1つ目も含めて盤から消える', firstSeen.length >= 1 && firstSeen.every((r) => r.after.every((v) => !v) && (r.after80 ?? []).every((v) => !v)), bInfo);
  return { n, B: bInfo };
}

/* ---------- 弾幕回避: 大砲が滑っている間に終わったら、撃たずに最後に撃った所へ戻る ---------- */
async function danmakuSlide(ctx) {
  const { host, shot, sleep, ok } = ctx;
  const U = '__danmakuUi';
  const started = await waitFor(host, (U) => globalThis[U]?.()?.cur?.s?.phase === 'play', U, 20000);
  ok('前提: 対局が始まった（ホストの局面が play）', started);
  if (!started) return {};
  // ページの中から、始まりからの秒（danmaku.js と同じ since）と盤の位置を使えるようにする
  await q(host, async (U) => {
    const { since } = await import(new URL('js/games/party.js', location.href).href);
    const ui = () => globalThis[U]();
    window.__dm = {
      sec: () => since(`danmaku:${ui().cur.s.seed}:go`) / 1000,
      dead: () => ui().cur.s.dead[ui().me],
      me: () => ui().me,
      shots: () => (ui().cur.s.shots ?? []).filter((x) => x.p === ui().me),
      gun: () => ({ at: ui().gunAt.get(ui().me) ?? null, draw: ui().gunDraw.get(ui().me) ?? null, aim: ui().aim }),
      pt: (x, y) => { const r = ui().canvas.getBoundingClientRect(); return { x: r.left + x * r.width, y: r.top + y * r.width }; },
    };
  }, U);
  // 自機を盤の上の方で動かし回して、3回当たって脱落させる（マウスは押さなくても、その位置へ自機が動く）
  let dead = null;
  for (let i = 0; i < 400 && dead === null; i++) {
    const t = i * 0.37;
    const p = await q(host, ([x, y]) => window.__dm.pt(x, y), [0.5 + 0.42 * Math.sin(t), 0.25 + 0.18 * Math.sin(t * 1.7)]);
    await host.mouse.move(p.x, p.y);
    await sleep(100);
    dead = await q(host, () => window.__dm.dead());
  }
  const deadSec = await q(host, () => window.__dm.sec());
  ok('前提: ホストが脱落して砲台になった（50秒より前）', dead !== null && deadSec < 50, { dead, deadSec });
  if (dead === null || deadSec >= 50) return { deadSec };
  // 1回目: 左寄り（0.2）を押して撃つ
  const X1 = 0.2, X2 = 0.9;
  const p1 = await q(host, (x) => window.__dm.pt(x, 0.6), X1);
  await host.mouse.click(p1.x, p1.y);
  await sleep(900);
  const first = { shots: await q(host, () => window.__dm.shots()), gun: await q(host, () => window.__dm.gun()) };
  ok('前提: 1回目を撃った（局面の shots に1つ・大砲は 0.2 にとどまる）', first.shots.length === 1 && Math.abs(first.shots[0].x - X1) < 0.002 && Math.abs(first.gun.at - X1) < 0.002, first);
  // 時間切れ（60秒）の 0.12秒前に右寄り（0.9）を押す。滑る長さは 0.08＋0.22×0.7 ≒ 0.23秒なので、滑っている間に時間切れになる
  const dur = 60;
  const left = dur - 0.12 - (await q(host, () => window.__dm.sec()));
  if (left > 1.2) await sleep((left - 1) * 1000);
  const fired = await q(host, async ({ X2, at }) => {
    const ui = globalThis.__danmakuUi();
    const p = window.__dm.pt(X2, 0.6);
    await new Promise((r) => { const tick = () => (window.__dm.sec() >= at ? r() : requestAnimationFrame(tick)); tick(); });
    const sec = window.__dm.sec();
    ui.canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: p.x, clientY: p.y, pointerId: 7, pointerType: 'mouse', bubbles: true, cancelable: true }));
    ui.canvas.dispatchEvent(new PointerEvent('pointerup', { clientX: p.x, clientY: p.y, pointerId: 7, pointerType: 'mouse', bubbles: true }));
    const aim = ui.aim ? { ...ui.aim } : null;
    // 滑っている間と、そのあと 1.2秒の大砲の位置を 50ms おきに書き留める
    const track = [];
    const t0 = performance.now();
    await new Promise((r) => { const iv = setInterval(() => { const g = window.__dm.gun(); track.push([Math.round(performance.now() - t0), +(g.draw ?? -1).toFixed(3), g.aim ? 1 : 0]); if (performance.now() - t0 > 1200) { clearInterval(iv); r(); } }, 50); });
    return { sec, aim, track };
  }, { X2, at: dur - 0.12 });
  ok('前提: 時間切れの直前に押して、大砲が滑り始めた（滑り終わりが時間切れより後）', !!fired.aim && fired.aim.at < dur && fired.aim.until > dur && Math.abs(fired.aim.to - X2) < 0.002, fired);
  await shot(host, 'danmaku-slide-end');
  const after = { shots: await q(host, () => window.__dm.shots()), gun: await q(host, () => window.__dm.gun()), phase: await q(host, (U) => globalThis[U]().cur.s.phase, U) };
  const peak = Math.max(...fired.track.map((t) => t[1]));
  const info = { fired: { sec: fired.sec, aim: fired.aim }, peak, track: fired.track.filter((_, i) => i % 3 === 0), after };
  ok('滑っている間に時間切れになると撃たない（局面の自分の shots は1つのまま）', after.shots.length === 1, info);
  ok('大砲は滑った先（0.9）にとどまらず、最後に撃った所（0.2）へ戻る', after.gun.aim === null && Math.abs(after.gun.at - X1) < 0.002 && Math.abs(after.gun.draw - X1) < 0.01 && peak > 0.5, info);
  return info;
}

/* ---------- 盤のゲーム（2026-11-27 に足した3つ）を人が2人の部屋で ---------- */
// ゲストは暗い色（夜）、opts.twoTap の人は「2回押して置く」を覚えさせて開き直す → ゲストが準備OK → ホストが始める
async function startWith({ host, guests, readyAll, sleep }, cellSel, opts = {}) {
  for (const p of [host, ...guests]) {
    await q(p, ({ dark, two }) => {
      if (dark) localStorage.setItem('bg-dark', 'on');
      if (two) localStorage.setItem('bg-view', JSON.stringify({ ...JSON.parse(localStorage.getItem('bg-view') || '{}'), twoTap: true }));
    }, { dark: (opts.dark ?? []).includes(p), two: (opts.twoTap ?? []).includes(p) });
    await p.reload();
  }
  await waitFor(host, () => !!document.querySelector('#dock button'), null, 15000);
  for (const g of guests) await waitFor(g, () => !!document.querySelector('#dock button'), null, 15000);
  await sleep(3000);
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  const started = await waitFor(host, (s) => document.querySelectorAll(s).length > 0, cellSel, 15000);
  for (const g of guests) await waitFor(g, (s) => document.querySelectorAll(s).length > 0, cellSel, 15000);
  await sleep(2600); // 始まりの顔合わせ
  return started;
}
const skinOf = (p) => q(p, () => document.documentElement.dataset.skin ?? null);
// 決着の手の前に仕掛け、決め手のスロー（.slow-dim）・判子（.end-stamp）・合わせて見たい印が最初に出た時刻を書き留める
const armEnd = (p, extra) => q(p, (extra) => {
  const t0 = performance.now();
  const rec = (window.__end = { slow: null, stamp: null, extra: null, t0, last: null });
  const tick = () => {
    const t = Math.round(performance.now() - t0);
    if (rec.slow === null && document.querySelector('.slow-dim')) rec.slow = t;
    if (rec.stamp === null && document.querySelector('.end-stamp')) rec.stamp = t;
    if (rec.extra === null && extra && document.querySelector(extra)) {
      rec.extra = t;
      // 決め手のスローが寄せる先（盤の中で最初の [data-last]）の様子
      const L = document.querySelector('#board [data-last]');
      const r = L?.getBoundingClientRect();
      rec.last = L ? { tag: L.tagName, cls: L.className, v: L.dataset.last, w: Math.round(r.width), n: document.querySelectorAll('#board [data-last]').length } : null;
    }
    if (t < 6000) requestAnimationFrame(tick);
  };
  tick();
}, extra ?? null);
// マウスで、from の要素を押して to の要素まで引っぱって離す。途中で浮いた駒（.grab-ghost）が指の下にいるかも返す
// （util.js の grabbable は、駒の高さ h の 3/4 の所が指に来るよう置き、.grab-ghost の scale で真ん中を中心に大きくする。だから浮いた駒の真ん中は、指の横の位置・指より h/4 上）
async function dragTo(p, from, to, sleep) {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  const A = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  const B = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  await p.mouse.move(A.x, A.y);
  await p.mouse.down();
  for (let k = 1; k <= 6; k++) { await p.mouse.move(A.x + ((B.x - A.x) * k) / 6, A.y + ((B.y - A.y) * k) / 6); await sleep(40); }
  const mid = await q(p, () => {
    const g = document.querySelector('.grab-ghost');
    if (!g) return null;
    const r = g.getBoundingClientRect();
    const sc = Number(getComputedStyle(g).scale) || 1;
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), h: Math.round(r.height / sc), pos: getComputedStyle(g).position, txt: g.textContent, cls: g.className };
  });
  await p.mouse.up();
  const near = !!mid && mid.pos === 'fixed' && Math.abs(mid.x - B.x) <= 2 && Math.abs(mid.y - (B.y - mid.h / 4)) <= 2;
  return { mid, at: { x: Math.round(B.x), y: Math.round(B.y) }, near };
}

/* 重さの手番 */
async function omosaTwo(ctx) {
  const { host, guests, shot, sleep, ok, menu } = ctx;
  const [g] = guests;
  const CELL = '#board .sg-grid > .sg-cell';
  const started = await startWith(ctx, CELL, { dark: [g] });
  ok('前提: 対局が始まった（6×6 の盤）', started);
  if (!started) return {};
  const N = 6;
  let gFlip = true; // ゲストは2番手なので、盤を180度回して描いている（omosa.js の bottom）
  const idx = (p, i) => (p === g && gFlip ? N * N - 1 - i : i);
  const loc = (p, i) => p.locator(CELL).nth(idx(p, i));
  const pieceAt = (p, i) => q(p, ([sel, j]) => { const e = document.querySelectorAll(sel)[j]?.querySelector('.sg-piece'); return e ? e.textContent + (e.classList.contains('flip') ? '↓' : '') : null; }, [CELL, idx(p, i)]);
  const myTurn = (p) => waitFor(p, () => !!document.querySelector('#board .sg-grid > button.sg-cell'), null, 10000);
  const mv = async (p, f, t) => { await loc(p, f).click(); await sleep(250); await loc(p, t).click(); };
  const rows = (p) => q(p, () => [...document.querySelectorAll('#board .om-clock .om-row')].map((r) => [...r.classList].find((k) => /^p\d$/.test(k))));
  const log = { skin: await skinOf(g), hostSkin: await skinOf(host) };
  ok('前提: ゲストの画面は暗い色の組（夜）、ホストはいつもの色', log.skin === 'yoru' && log.hostSkin === null, log);
  if (!(await myTurn(host))) { ok('前提: ホストが1番手', false); return log; }
  await sleep(400);
  // 1手目（ホスト）: 兵（27）をマウスでつまんで 22 まで引っぱって離す
  log.drag = await dragTo(host, loc(host, 27), loc(host, 22), sleep);
  const gTurn1 = await myTurn(g);
  log.after1 = { host22: await pieceAt(host, 22), host27: await pieceAt(host, 27), guest22: await pieceAt(g, 22) };
  ok('つまんで動かす: 引っぱっている間、浮いた兵が指（マウス）の下にあり、離すと 22 へ動いてゲストの番になる',
    log.drag.near && log.drag.mid?.txt === '兵' && gTurn1 && log.after1.host22 === '兵' && log.after1.host27 === null && log.after1.guest22 === '兵↓', log);
  if (!gTurn1) return log;
  await sleep(500);
  await mv(g, 6, 12); // 2手目（ゲスト）
  if (!(await myTurn(host))) { ok('前提: 時計が並んで、ホストの番になった', false); return log; }
  await sleep(500);
  // 3手目（ホスト）: 槍（33）を選んだ1回目 → ゲストの画面に、ホストの時計の薄い印（+3）と「相手へ」
  await loc(host, 33).click();
  const peekShown = await waitFor(g, () => !!document.querySelector('#board .om-row.p0 .om-tok.ghost'), null, 4000);
  log.peek = await q(g, () => {
    const row = document.querySelector('#board .om-row.p0');
    const gh = row?.querySelector('.om-tok.ghost');
    return { ghost: gh?.textContent ?? null, x: gh ? getComputedStyle(gh).getPropertyValue('--x').trim() : null, border: gh ? getComputedStyle(gh).borderStyle : null, tag: row?.querySelector('.om-tag')?.textContent ?? null, ring: document.querySelectorAll('#board .peek-ghost, #board .peek-ghost-ring').length };
  });
  await shot(g, 'omosa-guest-peek-dark');
  ok('相手の迷い: ホストが槍を選ぶと、ゲストの画面のホストの時計に「+3」の薄い印（点線）と「相手へ」が出る',
    peekShown && log.peek.ghost === '+3' && log.peek.x === '3' && /dash|dot/.test(log.peek.border ?? '') && log.peek.tag === '相手へ', log.peek);
  await loc(host, 9).click(); // 2回目: 槍で 9 の兵を取る
  if (!(await myTurn(g))) { ok('前提: 槍で取ったあと、ゲストの番になった', false); return log; }
  // ゲストが3手続ける（時計 1 → 4）
  for (const [f, t] of [[11, 17], [17, 23], [12, 18]]) {
    await sleep(500);
    await mv(g, f, t);
    await sleep(900);
  }
  if (!(await myTurn(host))) { ok('前提: ゲストが3手続けたあと、ホストの番になった', false); return log; }
  // ゲストが盤の向きを変える（下: 1番手）
  const rowsBefore = await rows(g);
  await menu(g, '盤の向き');
  gFlip = false;
  await sleep(700);
  log.flip = { rowsBefore, rowsAfter: await rows(g), hostLance: await pieceAt(g, 9), guestKing: await pieceAt(g, 3), hostPawn: await pieceAt(g, 22) };
  await shot(g, 'omosa-guest-flipped-dark');
  ok('盤の向き: ゲストが回すと、時計の行が入れ替わり（上が2番手・下が1番手）、1番手の駒が上向き・2番手の駒が下向きになる',
    rowsBefore.join() === 'p0,p1' && log.flip.rowsAfter.join() === 'p1,p0' && log.flip.hostLance === '槍' && log.flip.guestKing === '王↓' && log.flip.hostPawn === '兵', log.flip);
  // 決着（ホスト）: 槍（9）で王（3）を取る
  await armEnd(host, '#board .om-king');
  await armEnd(g, '#board .om-king');
  await sleep(300);
  await mv(host, 9, 3);
  await sleep(4500);
  log.end = { host: await q(host, () => window.__end), guest: await q(g, () => window.__end), kingCell: await q(g, (s) => [...document.querySelectorAll(s)].findIndex((c) => c.classList.contains('om-king')), CELL) };
  await shot(host, 'omosa-host-end');
  await shot(g, 'omosa-guest-end-dark');
  const good = (e) => e && e.extra !== null && e.slow !== null && e.stamp !== null && e.slow < e.stamp;
  ok('決着: 両方の画面で、王を取ったマスが赤くなり（.om-king）、決め手のスローのあとに判子が出る', good(log.end.host) && good(log.end.guest) && log.end.kingCell === 3, log.end);
  return log;
}

/* 色うつり四目 */
async function utsuriTwo(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  const CELL = '#board .ut-grid > .ut-cell';
  const started = await startWith(ctx, CELL, { dark: [g] });
  ok('前提: 対局が始まった（6×6 の盤）', started);
  if (!started) return {};
  const loc = (p, i) => p.locator(CELL).nth(i);
  const discAt = (p, i) => q(p, ([sel, j]) => { const d = document.querySelectorAll(sel)[j]?.querySelector('.ut-disc'); return d ? [...d.classList].filter((k) => k !== 'ut-disc').join('.') : null; }, [CELL, i]);
  const myTurn = (p) => waitFor(p, () => !!document.querySelector('#board .ut-grid > button.ut-cell'), null, 10000);
  const mv = async (p, f, t) => { await loc(p, f).click(); await sleep(250); await loc(p, t).click(); };
  const log = { skin: await skinOf(g), start: { g1: await discAt(g, 1), g7: await discAt(g, 7) } };
  ok('前提: ゲストの画面は暗い色の組（夜）で、ホストと同じ向きの盤（1 は空き・7 は色の無い駒）', log.skin === 'yoru' && log.start.g1 === null && log.start.g7 === 'none', log);
  if (!(await myTurn(host))) { ok('前提: ホストが1番手', false); return log; }
  await sleep(400);
  // 1手目（ホスト）: 7 の駒をマウスでつまんで 1 へ
  log.drag = await dragTo(host, loc(host, 7), loc(host, 1), sleep);
  const gTurn = await myTurn(g);
  log.after1 = { host1: await discAt(host, 1), guest1: await discAt(g, 1) };
  ok('つまんで動かす: 引っぱっている間、浮いた駒が指（マウス）の所にあり、離すと 1 へ動いて1番手の色になる',
    log.drag.near && /ut-disc/.test(log.drag.mid?.cls ?? '') && gTurn && /^p0/.test(log.after1.host1 ?? '') && /^p0/.test(log.after1.guest1 ?? ''), log);
  if (!gTurn) return log;
  await sleep(500);
  await mv(g, 25, 31);
  if (!(await myTurn(host))) { ok('前提: ホストの番', false); return log; }
  await sleep(500);
  // 3手目（ホスト）: 8 を選んだ1回目 → ゲストの画面に相手の迷い
  await loc(host, 8).click();
  const peek = await waitFor(g, () => document.querySelectorAll('#board [class*="peek"]').length > 0, null, 4000);
  log.peek = await q(g, () => [...document.querySelectorAll('#board [class*="peek"]')].map((e) => e.className).slice(0, 6));
  await shot(g, 'utsuri-guest-peek-dark');
  ok('相手の迷い: ホストが駒を選ぶと、ゲストの画面に点線の印が出る', peek, log.peek);
  // ゲストの画面で、8 → 2 の駒が滑ってきて、色が変わる駒はくるっと回る（毎こま、2 の駒の位置とかかっている動きを書き留める）
  await q(g, (sel) => {
    const rec = (window.__slide = { first: null, track: [], anims: [], dye: false });
    const t0 = performance.now();
    const tick = () => {
      const t = Math.round(performance.now() - t0);
      const cell = document.querySelectorAll(sel)[2];
      const d = cell?.querySelector('.ut-disc');
      if (d) {
        if (rec.first === null) rec.first = t;
        const a = d.getBoundingClientRect();
        const c = cell.getBoundingClientRect();
        rec.track.push([t, Math.round(a.top + a.height / 2 - (c.top + c.height / 2))]);
        if (d.classList.contains('dye')) rec.dye = true;
        for (const an of d.getAnimations()) { const nm = an.animationName ?? an.id ?? 'waapi'; if (!rec.anims.includes(nm)) rec.anims.push(nm); }
      }
      if (t < 4000 && (rec.first === null || t - rec.first < 900)) requestAnimationFrame(tick);
    };
    tick();
  }, CELL);
  await loc(host, 2).click();
  await sleep(2500);
  log.slide = await q(g, () => window.__slide);
  const tr = log.slide.track;
  ok('ゲストの画面: ホストが動かした駒は下（元のマス）から滑ってきて止まり、色が変わるので回る（.dye）',
    tr.length > 3 && tr[0][1] > 20 && Math.abs(tr.at(-1)[1]) <= 1 && log.slide.dye && log.slide.anims.length >= 2, { ...log.slide, track: tr.filter((_, i) => i % 3 === 0) });
  for (const [p, f, t] of [[g, 26, 32], [host, 9, 3], [g, 27, 33]]) {
    if (!(await myTurn(p))) { ok('前提: 決めた順に番が来た', false, { f, t }); return log; }
    await sleep(500);
    await mv(p, f, t);
  }
  if (!(await myTurn(host))) { ok('前提: 決着の手の番がホストに来た', false); return log; }
  await armEnd(host, '#board .ut-disc.win');
  await armEnd(g, '#board .ut-disc.win');
  await sleep(300);
  await mv(host, 10, 4);
  await sleep(4500);
  log.end = { host: await q(host, () => window.__end), guest: await q(g, () => window.__end), wins: await q(g, () => document.querySelectorAll('#board .ut-disc.win').length) };
  await shot(host, 'utsuri-host-end');
  await shot(g, 'utsuri-guest-end-dark');
  const good = (e) => e && e.slow !== null && e.stamp !== null && e.slow < e.stamp;
  ok('決着: 上の段の4つがそろい、両方の画面で決め手のスローのあとに判子が出る', good(log.end.host) && good(log.end.guest) && log.end.wins === 4, log.end);
  return log;
}

/* 三すくみの駒: つまんで動かす（色うつり四目と同じく、写しの元の .sk-piece が position: relative で写しの position: fixed に勝っていた） */
async function sukumiDrag(ctx) {
  const { host, guests, sleep, ok } = ctx;
  const [g] = guests;
  const CELL = '#board .sk-grid > .sk-cell';
  await sleep(2600);
  const hostFirst = await waitFor(host, () => !!document.querySelector('#board .sk-grid > button.sk-cell'), null, 10000);
  ok('前提: ホストが1番手（ホストの盤が押せる）', hostFirst);
  if (!hostFirst) return {};
  const pc = (p, i) => q(p, ([sel, i]) => document.querySelectorAll(sel)[i]?.querySelector('.sk-piece')?.className ?? null, [CELL, i]);
  const before = { f: await pc(host, 32), t: await pc(host, 26) };
  const drag = await dragTo(host, host.locator(CELL).nth(32), host.locator(CELL).nth(26), sleep);
  const gTurn = await waitFor(g, () => !!document.querySelector('#board .sk-grid > button.sk-cell'), null, 10000);
  const after = { f: await pc(host, 32), t: await pc(host, 26) };
  const log = { before, drag, after };
  ok('つまんで動かす: 引っぱっている間、浮いた駒が指（マウス）の下にあり、離すと1つ前（26）へ動く',
    before.t === null && /p0/.test(before.f ?? '') && drag.near && /sk-piece/.test(drag.mid?.cls ?? '') && gTurn && after.f === null && /p0/.test(after.t ?? ''), log);
  return log;
}

/* 多数決の陣地の4人 */
async function tasuuFour(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  const ZONE = '#board .tsu-zone';
  const started = await startWith(ctx, ZONE, { dark: [g], twoTap: [host] });
  ok('前提: 対局が始まった（陣地5つ）', started);
  if (!started) return {};
  const log = { skin: await skinOf(g) };
  ok('前提: ゲストの画面は暗い色の組（夜）', log.skin === 'yoru', log);
  const wide = (p) => q(p, () => ({ doc: document.documentElement.scrollWidth, win: window.innerWidth, board: Math.round(document.getElementById('board').getBoundingClientRect().right) }));
  log.wide = { host: await wide(host), guest: await wide(g) };
  ok('4人の盤が横にはみ出さない（両方の画面・幅390）', [log.wide.host, log.wide.guest].every((w) => w.doc <= w.win && w.board <= w.win), log.wide);
  await shot(g, 'tasuu4-guest-start-dark');
  const myTurn = (p, ms = 15000) => waitFor(p, () => !!document.querySelector('#board .tsu-zone.playable'), null, ms);
  // 判子は押すと消せるので、出たかどうかは始めから見張って覚えておく
  for (const p of [host, g]) await q(p, () => { window.__stamp = false; const iv = setInterval(() => { if (document.querySelector('.end-stamp')) { window.__stamp = true; clearInterval(iv); } }, 50); });
  const stamped = (p) => q(p, () => window.__stamp === true);
  // ホストの番を待って、1回目（薄い石とゲストの画面の点線）を見る
  if (!(await myTurn(host))) { ok('前提: ホストの番が来た', false); return log; }
  await sleep(400);
  const zi = await q(host, () => [...document.querySelectorAll('#board .tsu-zone')].findIndex((z) => z.classList.contains('playable')));
  await host.locator(ZONE).nth(zi).click();
  const peek = await waitFor(g, () => document.querySelectorAll('#board .peek-ghost, #board .peek-ghost-ring').length > 0, null, 4000);
  log.tap1 = { zi, hostTap: await q(host, () => document.querySelectorAll('#board .tap-ghost').length), hostStone: await q(host, () => !!document.querySelector('#board .tap-ghost .tsu-stone, #board .tsu-stone.tap-ghost')), hostHint: await q(host, () => document.querySelector('#status .tap-hint')?.textContent ?? null), guestPeek: await q(g, () => [...document.querySelectorAll('#board .peek-ghost, #board .peek-ghost-ring')].map((e) => e.className)) };
  await shot(host, 'tasuu4-host-tap1');
  await shot(g, 'tasuu4-guest-peek-dark');
  ok('2回押して置く: 1回目にホストの画面に薄い石と「同じ所をもう一度押すと置きます」', log.tap1.hostTap >= 1 && log.tap1.hostStone && /もう一度/.test(log.tap1.hostHint ?? ''), log.tap1);
  ok('相手の迷い: ホストの1回目が、ゲストの画面に点線で見える', peek, log.tap1);
  // 陣地の本物の石の数（相手の迷い・2回押しの写し（.peek-ghost・.tap-ghost）の中の石は数えない）
  const stonesIn = (p, i) => q(p, ([s, i]) => [...(document.querySelectorAll(s)[i]?.querySelectorAll('.tsu-stone:not(.pend)') ?? [])].filter((e) => !e.closest('.peek-ghost, .tap-ghost')).length, [ZONE, i]);
  const before = await stonesIn(g, zi);
  await host.locator(ZONE).nth(zi).click();
  await sleep(1500);
  log.tap2 = { before, after: await stonesIn(g, zi), peekLeft: await q(g, () => document.querySelectorAll('#board .peek-ghost, #board .peek-ghost-ring').length) };
  ok('2回目で置かれ、ゲストの画面の点線は消える', log.tap2.after === log.tap2.before + 1 && log.tap2.peekLeft === 0, log.tap2);
  // 決着まで: 番が来た人が、押せるいちばん左の陣地に置く（ホストは2回押す）
  let moves = 0;
  for (let i = 0; i < 300 && moves < 40; i++) {
    if ((await stamped(host)) && (await stamped(g))) break;
    for (const [p, two] of [[host, true], [g, false]]) {
      const z = await q(p, () => [...document.querySelectorAll('#board .tsu-zone')].findIndex((z) => z.classList.contains('playable')));
      if (z < 0) continue;
      await p.locator(ZONE).nth(z).click();
      if (two) { await sleep(200); await p.locator(ZONE).nth(z).click(); }
      moves++;
      await sleep(400);
    }
    await sleep(300);
  }
  await waitFor(host, () => window.__stamp === true, null, 15000);
  await waitFor(g, () => window.__stamp === true, null, 15000);
  await sleep(1500);
  log.end = { moves, host: await stamped(host), guest: await stamped(g), wide: await wide(g) };
  await shot(g, 'tasuu4-guest-end-dark', { full: true });
  ok('決着: 両方の画面に判子が出て、決まった陣地が並んでも横にはみ出さない', log.end.host && log.end.guest && log.end.wide.doc <= log.end.wide.win, log.end);
  return log;
}
