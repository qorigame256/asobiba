// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、人が2〜3人の部屋で見るものを確かめる play-two.mjs 用の台本（2026-12-08 の4回目）。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1208.mjs。壊す確認は tools/break-plans/unverified-1208d.json）。
//   award-three  … node tools/play-two.mjs tictactoe --guests 2 --rule players=3 --script <この台本>（UNV_CHECK=award-three）
//     人が3人の部屋で3人のマルバツ（5×5・3つ並べ）を6局打ち、ホスト3勝・ゲスト1 2勝・ゲスト2 1勝にしてから、待合室で「🏆 お開きの表彰」を押す。
//     3人の画面とも、伏せた札が 3位→2位→1位 の順に約0.9秒おきにめくれ、1位をめくったあとに紙吹雪が出る（main.js の showAward。UI・UX の21回目）
//   kousen-flip  … node tools/play-two.mjs kousen --no-start --script <この台本>（UNV_CHECK=kousen-flip）
//     光線の鏡を人が2人の部屋で、ホスト（1番手）は「⇅ 盤の向き」で2番手を下にし、「2回押して置く」を使う。ゲスト（2番手）はいつもの向き（自分が下）。
//     回した盤で、交わったマスの火花がそのマスに出る・光の線が出口から出る・「先」の印が次の回に先に打つ人の出口へ移る。
//     火花が出ている間に1回押すと押したマスに薄い鏡が出て置かれず、2回目で置ける。最後の1手も1回目は薄い鏡で、2回目のあと数え上げてから判子（kousen.js。UI・UX の18回目）
//   sukumi-fuse  … node tools/play-two.mjs sukumi --rule fuse=true --script <この台本>（UNV_CHECK=sukumi-fuse）
//     三すくみの駒の伏せ駒を人が2人の部屋で、相手の駒は「？」で手が出ず（字・読み上げの名前とも）、伏せた駒に負ける手で仕掛けて取られたとき、
//     両方の画面で「？」が開いてから勝ち負けが出て、そのあとは開いたまま（sukumi.js の clashFx。50回目の案）
//   kaisen-move  … node tools/play-two.mjs kaisen --rule move=on --script <この台本>（UNV_CHECK=kaisen-move）
//     海戦ゲームの船を動かすを人が2人の部屋で、ホストが船を1隻動かすと、ゲストの画面には「船を1隻動かした」だけが出て、どの船か（「◯マスの船」）も
//     ホストの海の見え方も変わらない。ホストの画面では動かした船が縁取られる（kaisen.js。50回目の案）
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
  const T = { 'award-three': awardThree, 'kousen-flip': kousenFlip, 'sukumi-fuse': sukumiFuse, 'kaisen-move': kaisenMove }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

/* ---------- お開きの表彰: 3人以上なら 3位→2位→1位 の順にめくれる ---------- */
async function awardThree({ host, guests, menu, shot, sleep, ok }) {
  const [g1, g2] = guests;
  const pages = [host, g1, g2];
  const W = 5;
  const ROW = new Map([[host, 0], [g1, 2], [g2, 4]]); // 人ごとに自分の段だけに置く（段の間を1つあけるので、たて・ななめには並ばない）
  const WINNER = [host, host, host, g1, g1, g2]; // ホスト3勝・ゲスト1 2勝・ゲスト2 1勝
  await sleep(2500);
  const n0 = await q(host, () => document.querySelectorAll('#board .ttt-cell').length);
  ok('前提: 3人のマルバツ（5×5）で始まった', n0 === W * W, n0);
  if (n0 !== W * W) return { n0 };
  const ended = () => q(host, () => !!document.querySelector('#board .ttt-cell.win'));
  const playOne = async (winner) => {
    const used = new Map(pages.map((p) => [p, 0]));
    for (let k = 0; k < 60 && !(await ended()); k++) {
      let moved = false;
      for (const p of pages) {
        if (!(await q(p, () => !!document.querySelector('#board .ttt-cell.playable')))) continue;
        const cols = p === winner ? [0, 1, 2] : [0, 2, 4]; // 勝つ人は左から3つ続けて、ほかの人は1つおきに置く
        const c = cols[used.get(p)];
        used.set(p, used.get(p) + 1);
        await p.locator('#board .ttt-cell').nth(ROW.get(p) * W + c).click();
        moved = true;
        break;
      }
      await sleep(moved ? 700 : 300);
    }
    return ended();
  };
  const games = [];
  for (let n = 0; n < WINNER.length; n++) {
    if (n > 0) {
      for (const p of pages) {
        const b = p.locator('button.again-ok');
        await b.waitFor({ timeout: 15000 }).catch(() => {});
        await b.click().catch(() => {});
      }
      await waitFor(host, () => document.querySelectorAll('#board .ttt-cell').length === 25 && !document.querySelector('#board .ttt-cell.win'), null, 15000);
      await sleep(2500); // 始まりの顔合わせ
    }
    const done = await playOne(WINNER[n]);
    const st = await q(host, () => document.querySelector('#status')?.textContent.trim().replace(/\s+/g, ' ').slice(0, 60) ?? '');
    games.push({ n, done, st });
    if (!done) break;
    await sleep(3500); // 決め手のスロー・判子
  }
  ok('前提: 6局とも決めた人が3つ並べて勝った', games.length === WINNER.length && games.every((x) => x.done), games);
  // 待合室へ戻り（結果の画面の「🏠 みんなで待合室へ」は確かめずに戻る）、3人の画面で表彰の小窓を見張ってから、ホストが「🏆 お開きの表彰」を押す
  await menu(host, '待合室へ');
  const inLobby = await Promise.all(pages.map((p) => waitFor(p, () => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('お開きの表彰')) || (document.querySelector('#status')?.textContent ?? '').includes('待合室'), null, 10000)));
  ok('前提: 3人とも待合室へ戻った', inLobby.every(Boolean), inLobby);
  await sleep(2000);
  const watch = () => {
    window.__aw = null;
    const rec = { rows: null, open: {}, confetti: null, t0: null };
    window.__aw = rec;
    const tick = () => {
      const pop = document.querySelector('.award-pop');
      const now = performance.now();
      if (pop && rec.t0 === null) {
        rec.t0 = now;
        rec.rows = [...pop.querySelectorAll('.award-row')].map((r) => r.querySelector('.award-place')?.textContent + ' ' + r.querySelector('.award-who')?.textContent + ' ' + r.querySelector('.award-n')?.textContent);
        rec.flip = [...pop.querySelectorAll('.award-row')].map((r) => r.classList.contains('aw-flip'));
      }
      if (rec.t0 !== null) {
        pop?.querySelectorAll('.award-row').forEach((r, i) => {
          const c = r.querySelector('.aw-cover');
          // めくり始めた（伏せた札が傾き始めた）時刻と、見えなくなった（opacity が半分を切った）時刻
          const tr = c ? getComputedStyle(c).transform : 'none';
          if (c && tr !== 'none' && rec.open[`s${i}`] === undefined) rec.open[`s${i}`] = Math.round(now - rec.t0);
          if (c && Number(getComputedStyle(c).opacity) < 0.5 && rec.open[`h${i}`] === undefined) rec.open[`h${i}`] = Math.round(now - rec.t0);
        });
        if (document.querySelector('.confetti') && rec.confetti === null) rec.confetti = Math.round(now - rec.t0);
      }
      if (rec.t0 === null || now - rec.t0 < 4500) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  for (const p of pages) await q(p, watch);
  const clicked = await q(host, () => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('お開きの表彰')); b?.click(); return !!b; });
  ok('前提: ホストが「🏆 お開きの表彰」を押せた', clicked);
  await sleep(1500);
  await shot(g2, 'award-three-mid');
  await sleep(3500);
  await shot(g1, 'award-three-end');
  const recs = [];
  for (const [who, p] of [['ホスト', host], ['ゲスト1', g1], ['ゲスト2', g2]]) recs.push({ who, ...(await q(p, () => window.__aw)) });
  for (const r of recs) {
    ok(`1 ${r.who}: 表彰が3行（1位 あなたか ホスト 3勝・2位 ゲスト1 2勝・3位 ゲスト2 1勝）`, r.rows?.length === 3 && /1位.*3勝/.test(r.rows[0]) && /2位.*2勝/.test(r.rows[1]) && /3位.*1勝/.test(r.rows[2])
      && (r.who === 'ゲスト1' ? /あなた/.test(r.rows[1]) : /ゲスト1/.test(r.rows[1])) && (r.who === 'ゲスト2' ? /あなた/.test(r.rows[2]) : /ゲスト2/.test(r.rows[2])), r);
    ok(`1 ${r.who}: 3行とも伏せた札で始まる`, r.flip?.length === 3 && r.flip.every(Boolean), r);
    const s = [r.open?.s2, r.open?.s1, r.open?.s0], h = [r.open?.h2, r.open?.h1, r.open?.h0];
    ok(`1 ${r.who}: 3位→2位→1位 の順に、約0.9秒おきにめくれる（めくり始め）`, s.every(Number.isFinite) && s[0] >= 350 && s[0] < 900 && s[1] - s[0] > 700 && s[1] - s[0] < 1150 && s[2] - s[1] > 700 && s[2] - s[1] < 1150, r);
    ok(`1 ${r.who}: めくった札から順に見えなくなる（3位→2位→1位）`, h.every(Number.isFinite) && h[0] < h[1] && h[1] < h[2], r);
    ok(`1 ${r.who}: 紙吹雪は1位をめくり始めたあとに出る`, Number.isFinite(r.confetti) && r.confetti >= s[2], r);
  }
  return { games, recs };
}

/* ---------- 光線の鏡: ⇅ で回した盤の火花・「先」の印・2回押して置く ---------- */
async function kousenFlip({ host, guests, menu, readyAll, shot, sleep, ok }) {
  const [g] = guests;
  const K = 7;
  // ホストの端末だけ「2回押して置く」を使う（見やすさは端末に覚えるので、覚えさせて開き直す）
  await q(host, () => { localStorage.setItem('bg-view', JSON.stringify({ ...JSON.parse(localStorage.getItem('bg-view') || '{}'), twoTap: true })); });
  await host.reload();
  await waitFor(host, () => !!document.querySelector('#dock button'), null, 15000);
  await sleep(3000);
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await waitFor(host, () => document.querySelectorAll('#board .ksn-cell').length === 49, null, 15000);
  // 始まりの顔合わせのほか、始まってから最初の生存確認（main.js の HEARTBEAT_MS＝5秒おき）まで待つ。待合室の「通信の棒」の印（sigKey）が対局で空になるので、
  // 最初の1回だけ盤を描き直し、そこで光っていると光の動きが最後の形へ飛ぶ（2026-12-08 に、ゲストの光る手と重なって火花と「先」の印の動きが消えたのを見つけた）。
  // → 同じ日に main.js で直した（対局の間は通信の棒の段が変わっても描き直さない。確かめは tools/probes/heartbeat-redraw.mjs）。この待ちは直す前に合わせたまま残している
  await sleep(5600);
  const hostFirst = await q(host, () => !!document.querySelector('#board .ksn-cell.playable'));
  ok('前提: ホストが1番手（赤）・ゲストが2番手（青）', hostFirst);
  if (!hostFirst) return {};
  // ホストの盤を ⇅ で回す（下: ゲスト）
  await menu(host, '盤の向き');
  await sleep(800);
  const lampsOf = (p) => q(p, () => ['top', 'bottom'].map((s) => document.querySelector(`#board .ksn-lamps.${s} .ksn-lamp`)?.getAttribute('aria-label') ?? ''));
  const lh = await lampsOf(host), lg = await lampsOf(g);
  ok('前提: ホストの盤は ⇅ で2番手（青）の出口が下になった', /赤/.test(lh[0]) && /青/.test(lh[1]), lh);
  ok('前提: ゲストの盤は自分（青）の出口が下', /赤/.test(lg[0]) && /青/.test(lg[1]), lg);
  const turnAt = (ply) => ((ply >> 1) % 2 === 0 ? ply & 1 : 1 - (ply & 1));
  const dom = (i) => K * K - 1 - i; // 2人とも2番手が下の盤なので、盤のマス i は画面の 48-i 番目
  const cellLoc = (p, i) => p.locator('#board .ksn-grid > .ksn-cell').nth(dom(i));
  // 光の通り道: 赤は (6,2) から上へ、(3,2) の ／ で右へ曲がって (3,4) で青の通り道（4列目を下へ）と交わる。ほかの手は通り道にかからないマス
  const PLAN = [23, 48, 0, 42, 6, 1, 2, 3, 5, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 19];
  const CROSS = 25;
  // 画面の様子: 火花（交わったマスの印）の中心がどの画面のマスにあるか・光の線の始まりが出口の下か・「先」の印がどの出口にあるか
  const look = (p) => q(p, () => {
    const svg = document.querySelector('#board .ksn-ov');
    const cells = [...document.querySelectorAll('#board .ksn-grid > .ksn-cell')];
    const k = 7;
    const sr = svg?.getBoundingClientRect();
    const toScreen = (x, y) => [sr.left + (x / k) * sr.width, sr.top + (y / k) * sr.height];
    // 中心がいちばん近いマス（マスの間のすき間に落ちても拾えるように）。マスの幅の 3割より離れていたら -1
    const cellAtPt = ([x, y]) => {
      let best = -1, bd = Infinity, w = 0;
      cells.forEach((c, j) => { const r = c.getBoundingClientRect(); const d = Math.hypot((r.left + r.right) / 2 - x, (r.top + r.bottom) / 2 - y); if (d < bd) { bd = d; best = j; w = r.width; } });
      return bd < w * 0.3 ? best : -1;
    };
    const sparks = svg ? [...svg.querySelectorAll('.ksn-x')].map((gx) => {
      const m = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(gx.getAttribute('transform'));
      const xy = [Number(m[1]), Number(m[2])];
      const at = cellAtPt(toScreen(...xy));
      const lines = [...svg.querySelectorAll('polyline')].map((ln) => ln.getAttribute('points').split(' ').some((pt) => { const [a, b] = pt.split(',').map(Number); return Math.abs(a - xy[0]) < 1e-6 && Math.abs(b - xy[1]) < 1e-6; }));
      return { xy, at, painted: at >= 0 ? cells[at].classList.contains('paint') : null, onBoth: lines.length === 2 && lines.every(Boolean), xd: gx.style.getPropertyValue('--xd') };
    }) : [];
    const lamps = [...document.querySelectorAll('#board .ksn-lamp')].map((l) => ({ who: l.getAttribute('aria-label'), row: l.parentElement.classList.contains('bottom') ? 'bottom' : 'top', r: l.getBoundingClientRect() }));
    // 光の線の始まり（出口の外の点）が、その人の出口の真下・真上にあるか
    const starts = svg ? [...svg.querySelectorAll('polyline')].map((ln) => {
      const [a, b] = ln.getAttribute('points').split(' ')[0].split(',').map(Number);
      const [x, y] = toScreen(a, b);
      const who = ln.classList.contains('p0') ? '赤' : '青';
      const l = lamps.find((m) => m.who.includes(who));
      return { who, x: Math.round(x), lampL: l ? Math.round(l.r.left) : null, lampR: l ? Math.round(l.r.right) : null, lampRow: l?.row, side: y > sr.bottom ? 'bottom' : y < sr.top ? 'top' : 'in' };
    }) : [];
    const sen = document.querySelector('#board .ksn-sen');
    const sl = sen?.closest('.ksn-lamp');
    const senR = sen?.getBoundingClientRect();
    const senRow = sen ? lamps.find((m) => m.who === sl?.getAttribute('aria-label')) : null;
    return {
      sparks, starts,
      sen: sen && senRow ? { who: sl.getAttribute('aria-label'), row: senRow.row, cy: Math.round((senR.top + senR.bottom) / 2), rowTop: Math.round(senRow.r.top), rowBottom: Math.round(senRow.r.bottom) } : null,
      ghost: [...document.querySelectorAll('#board .ksn-grid > .ksn-cell')].map((c, i) => (c.classList.contains('tap-ghost') ? i : -1)).filter((i) => i >= 0),
      ghostMir: document.querySelector('#board .ksn-cell.tap-ghost .ksn-mir')?.className ?? null,
      hint: !!document.querySelector('#status .tap-hint.on'), // .on = 1回目のあと（2026-12-09 から行は押す前からある）
      status: (document.querySelector('#status')?.textContent ?? '').replace(/\s+/g, ' ').slice(0, 80),
    };
  });
  const turnPage = (ply) => (turnAt(ply) === 0 ? host : g);
  const tapHost = async (i) => { await cellLoc(host, i).click(); await sleep(250); await cellLoc(host, i).click(); };
  const waitPly = async (n) => {
    const a = await waitFor(host, (n) => document.querySelectorAll('#board .ksn-grid > .ksn-cell > .ksn-mir').length >= n, n, 8000);
    const b = await waitFor(g, (n) => document.querySelectorAll('#board .ksn-grid > .ksn-cell > .ksn-mir').length >= n, n, 8000);
    return a && b;
  };
  const log = {};
  let tLit2 = 0; // 2回目の光（3手目。ホストの2回目の押し）の時刻
  for (let ply = 0; ply < PLAN.length; ply++) {
    const p = turnPage(ply);
    const mine = await waitFor(p, () => !!document.querySelector('#board .ksn-cell.playable'), null, 10000);
    if (!mine) { ok(`前提: ${ply}手目の番が来た`, false, { ply }); return log; }
    const i = PLAN[ply];
    if (ply === 4 || ply === 19) {
      // 2回押して置くの1回目（4手目は2回目の光の火花が出ている間。19手目は最後の1手）
      if (ply === 4) await sleep(Math.max(0, 800 - (Date.now() - tLit2))); // 火花は光ってから約0.63秒で出て、✕ が1.6秒ほど残る
      const before = await look(host);
      if (ply === 4) {
        await shot(host, 'kousen-spark-before-tap');
        log.beforeTap = before;
        ok('3 前提: 4手目の1回目を押すとき、ホストの盤（⇅ で回した）に2回目の光の火花が出ている', before.sparks.length === 1, before);
      }
      await cellLoc(host, i).click();
      await sleep(400);
      const a = await look(host);
      const guestMir = await q(g, (d) => !!document.querySelectorAll('#board .ksn-grid > .ksn-cell')[d]?.querySelector('.ksn-mir'), dom(i));
      const tag = ply === 4 ? '3 火花の最中' : '4 最後の1手';
      await shot(host, ply === 4 ? 'kousen-ghost-spark' : 'kousen-ghost-last');
      ok(`${tag}: 1回押すと、押したマス（回した盤の画面の ${dom(i)} 番目）に薄い ／ が出る`, a.ghost.length === 1 && a.ghost[0] === dom(i) && /\bsl\b/.test(a.ghostMir ?? ''), a);
      ok(`${tag}: 1回目では置かれない（「同じ所をもう一度押すと置きます」が出て、ゲストの盤にも鏡が無い）`, a.hint && !guestMir, { a, guestMir });
      log[`ghost${ply}`] = a;
      if (ply === 19) {
        // 2回目 → 数え上げ（盤の下の数が0から増える）→ 判子
        const t0 = Date.now();
        await q(host, () => {
          window.__cnt = [];
          window.__stamp = null;
          const t0 = performance.now();
          new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && (n.matches('.end-stamp') || n.querySelector('.end-stamp')) && window.__stamp === null) window.__stamp = Math.round(performance.now() - t0); })
            .observe(document.body, { subtree: true, childList: true });
          const id = setInterval(() => {
            const nums = [...document.querySelectorAll('#board .ksn-count:not([hidden]) b span')].map((x) => Number(x.textContent));
            const hold = document.querySelector('#board .ksn-grid')?.dataset.endHold ?? null;
            window.__cnt.push([Math.round(performance.now() - t0), nums.join(','), hold, document.querySelectorAll('#board .ksn-cell.cnt').length]);
            if (performance.now() - t0 > 6000) clearInterval(id);
          }, 50);
        });
        await cellLoc(host, i).click();
        await sleep(1800);
        await shot(host, 'kousen-count-mid');
        await sleep(Math.max(0, 6500 - (Date.now() - t0)));
        const r = await q(host, () => ({ cnt: window.__cnt, stamp: window.__stamp }));
        const seq = r.cnt.map((x) => x[1]).filter((v, j, arr) => v && (j === 0 || v !== arr[j - 1]));
        const hold = Number(r.cnt.find((x) => x[2])?.[2] ?? NaN);
        const cells = Math.max(...r.cnt.map((x) => x[3]));
        log.count = { seq, hold, stamp: r.stamp, cells };
        await shot(host, 'kousen-count-end');
        // 1つずつ増える（0.06秒おき）のを 0.05秒おきに見るので、間を飛ばすことはある。減らないこと・赤を数え終えてから青を数えることを見る
        const pairs = seq.map((v) => v.split(',').map(Number));
        const up = pairs.every(([a, b], j) => j === 0 || (a >= pairs[j - 1][0] && b >= pairs[j - 1][1] && (b === 0 || a === 7)));
        ok('4 2回目を押すと置かれて決着し、回した盤の下の数が 0,0 から（赤を数え終えてから青を）7,6 まで増える', seq[0] === '0,0' && seq.at(-1) === '7,6' && seq.length >= 8 && up, log.count);
        ok('4 数え上げの間は自分の色のマスが光る（.cnt が 13マス）', cells === 13, log.count);
        ok('4 判子は数え上げのあと（盤の待たせる長さのあと）に出る', Number.isFinite(hold) && r.stamp !== null && r.stamp >= hold - 100, log.count);
        break;
      }
      await cellLoc(host, i).click(); // 2回目で置く
    } else if (p === host) await tapHost(i);
    else await cellLoc(g, i).click();
    if (ply === 3) tLit2 = Date.now();
    const arrived = await waitPly(ply + 1);
    if (ply === 4) ok('3 火花の最中の1回目のあと、2回目で置けて両方の盤に届いた', arrived);
    if (!arrived) { ok(`前提: ${ply}手目が両方の画面に届いた`, false, { ply }); return log; }
    if (ply === 1) {
      // 1回目の光: 赤と青が (3,4) で交わる。火花の印は描いた時から置いてある（見えるのは --xd のあと）。「先」の印はまだ前の回の先（赤）の出口
      await sleep(350);
      const [a, b] = [await look(host), await look(g)];
      await sleep(600);
      await shot(host, 'kousen-spark-host');
      await shot(g, 'kousen-spark-guest');
      log.light1 = { host: a, guest: b };
      for (const [who, x] of [['ホスト（⇅ で回した）', a], ['ゲスト', b]]) {
        ok(`1 ${who}: 交わったマスの火花が1つ、画面の ${dom(CROSS)} 番目のマス（盤の (3,4) を回した所）に出る`, x.sparks.length === 1 && x.sparks[0].at === dom(CROSS), x.sparks);
        ok(`1 ${who}: 火花のマスは色が付かず、2本の光の線の両方の上にある`, x.sparks.length === 1 && x.sparks[0].painted === false && x.sparks[0].onBoth, x.sparks);
        ok(`1 ${who}: 2本の光の線は、それぞれの人の出口の側（赤は上・青は下）から、出口の幅の中を通って入る`,
          x.starts.length === 2 && x.starts.every((s) => s.side === s.lampRow && s.x >= s.lampL && s.x <= s.lampR), x.starts);
      }
      // 「先」の印: 光る手の直後は前の回の先（赤）の出口にあり、光り終わると次の回の先（青）の出口へ滑る（光ってから約1.2秒後に0.65秒かけて）
      await sleep(1500);
      const [c, d] = [await look(host), await look(g)];
      log.sen1 = { before: [a.sen, b.sen], after: [c.sen, d.sen] };
      await shot(host, 'kousen-sen-host');
      for (const [who, x0, x1] of [['ホスト（⇅ で回した）', a, c], ['ゲスト', b, d]]) {
        ok(`2 ${who}: 光った直後の「先」の印は赤（上の出口）`, /赤/.test(x0.sen?.who ?? '') && x0.sen?.row === 'top', x0.sen);
        ok(`2 ${who}: 光り終わると「先」の印が次の回に先に打つ青（下の出口）へ移り、見た目も下の出口の高さにある`,
          /青/.test(x1.sen?.who ?? '') && x1.sen?.row === 'bottom' && x1.sen.cy >= x1.sen.rowTop - 2 && x1.sen.cy <= x1.sen.rowBottom + 2, x1.sen);
      }
    }
  }
  return log;
}

/* ---------- 三すくみの駒の伏せ駒: 相手の画面に手が出ない・伏せた駒に仕掛けて取られる ---------- */
async function sukumiFuse({ host, guests, shot, sleep, ok }) {
  const [g] = guests;
  const N = 6;
  await sleep(2600);
  // 画面の駒を読む（盤のマス番号に直す。ゲストは2番手なので盤を180度回して描いている）
  const read = (p, flip) => q(p, ({ flip, N }) => [...document.querySelectorAll('#board .sk-grid > .sk-cell')].map((c, k) => {
    const pc = c.querySelector('.sk-piece:not(.sk-ghost)');
    if (!pc) return null;
    return { i: flip ? N * N - 1 - k : k, t: pc.textContent, hid: pc.classList.contains('hid'), veil: pc.classList.contains('veil'), red: pc.classList.contains('p0'), label: c.getAttribute('aria-label') ?? '' };
  }).filter(Boolean), { flip, N });
  const HANDS = ['✊', '✌️', '✋'];
  const NAMES = ['グー', 'チョキ', 'パー'];
  const h0 = await read(host, false), g0 = await read(g, true);
  const leak = (list, foeRed) => list.filter((x) => x.red === foeRed && (!x.hid || x.t !== '？' || NAMES.some((n) => x.label.includes(n)) || HANDS.some((h) => x.label.includes(h))));
  const own = (list, red) => list.filter((x) => x.red === red);
  ok('1 ホストの画面: ゲスト（青）の駒6つは全部「？」で、読み上げの名前も「伏せた駒」（手の名前が出ない）', own(h0, false).length === 6 && leak(h0, false).length === 0, h0);
  ok('1 ゲストの画面: ホスト（赤）の駒6つは全部「？」で、読み上げの名前も「伏せた駒」', own(g0, true).length === 6 && leak(g0, true).length === 0, g0);
  ok('1 自分の駒は手が見え、点線の縁（veil）で「相手には見えていない」と出る（両方の画面）', own(h0, true).every((x) => HANDS.includes(x.t) && x.veil) && own(g0, false).every((x) => HANDS.includes(x.t) && x.veil), { h0, g0 });
  await shot(host, 'sukumi-start-host');
  // 仕掛けて取られる組を選ぶ: ゲストの駒 G がホストの駒 H に勝つ手で、列がなるべく近いもの
  const hand = (t) => HANDS.indexOf(t);
  const beats = (a, b) => (b - a + 3) % 3 === 1;
  const mineH = own(h0, true), mineG = own(g0, false);
  let pick = null;
  for (const H of mineH) for (const G of mineG) {
    if (!beats(hand(G.t), hand(H.t))) continue;
    const d = Math.abs((H.i % N) - (G.i % N));
    if (!pick || d < pick.d) pick = { H, G, d };
  }
  ok('前提: ゲストの駒が勝つ組（ホストの駒が負ける手）がある', !!pick, { mineH, mineG });
  if (!pick) return {};
  const hc = pick.H.i % N, gc = pick.G.i % N;
  // ホストの駒は (5,hc) から上へ3手で (2,gc) へ（列はななめで寄せる）。ゲストの駒は (0,gc) から (1,gc) へ1手。ゲストのほかの手は1段目の駒を横へ1つ動かして戻す
  const hPath = [];
  let c = hc;
  for (let r = 4; r >= 2; r--) { c += Math.sign(gc - c); hPath.push(r * N + c); }
  const side = gc > 0 ? gc - 1 : gc + 1; // 1段目で G のとなりの駒
  const mv = async (p, flip, f, t) => {
    const loc = (i) => p.locator('#board .sk-grid > .sk-cell').nth(flip ? N * N - 1 - i : i);
    await loc(f).click();
    await sleep(200);
    await loc(t).click();
  };
  const myTurn = (p) => waitFor(p, () => !!document.querySelector('#board button.sk-cell'), null, 10000);
  const steps = [
    [host, false, pick.H.i, hPath[0]],
    [g, true, pick.G.i, N + gc],
    [host, false, hPath[0], hPath[1]],
    [g, true, side, gc], // 1段目の となりの駒を G の空いた所へ
    [host, false, hPath[1], hPath[2]],
    [g, true, gc, side], // 戻す
  ];
  for (const [p, flip, f, t] of steps) {
    if (!(await myTurn(p))) { ok('前提: 決めた順に番が来た', false, { f, t }); return {}; }
    await sleep(400);
    await mv(p, flip, f, t);
    await sleep(1200);
  }
  // 仕掛ける直前: ホストの画面で G は「？」、ゲストの画面で H は「？」
  const h1 = await read(host, false), g1 = await read(g, true);
  const at = (list, i) => list.find((x) => x.i === i);
  ok('前提: 仕掛ける直前、ホストの駒は (2,gc)・ゲストの駒は (1,gc) にある', at(h1, hPath[2])?.red === true && at(h1, N + gc)?.red === false, { h1 });
  ok('2 仕掛ける直前: ホストの画面でゲストの駒は「？」、ゲストの画面でホストの駒は「？」（動いても手は出ない）', at(h1, N + gc)?.t === '？' && at(g1, hPath[2])?.t === '？', { a: at(h1, N + gc), b: at(g1, hPath[2]) });
  // ぶつかる動きを両方の画面で 40ms おきに見る: 仕掛けた駒の写し（.sk-ghost。元のマスに出る）の字と、守った駒（(1,gc) のマス）の字。
  // 写しが出た時（その画面でぶつかりの動きが始まった時）からを数える（その前の「？」を数えないため）
  const sampler = (defDom) => {
    window.__sk = [];
    const t0 = performance.now();
    const id = setInterval(() => {
      const gh = document.querySelector('#board .sk-ghost');
      const def = document.querySelectorAll('#board .sk-grid > .sk-cell')[defDom]?.querySelector('.sk-piece:not(.sk-ghost)');
      window.__sk.push({ t: Math.round(performance.now() - t0), ghost: gh ? gh.textContent : null, def: def ? def.textContent : null, bang: !!document.querySelector('#board .sk-bang') });
      if (performance.now() - t0 > 3500) clearInterval(id);
    }, 40);
  };
  if (!(await myTurn(host))) { ok('前提: 仕掛ける番が来た', false); return {}; }
  await q(host, sampler, N + gc);
  await q(g, sampler, N * N - 1 - (N + gc));
  await mv(host, false, hPath[2], N + gc);
  await sleep(700);
  await shot(g, 'sukumi-fight-guest-mid');
  await sleep(2200);
  await shot(host, 'sukumi-fight-host-end');
  const sh = await q(host, () => window.__sk), sg = await q(g, () => window.__sk);
  const from = (s) => s.slice(Math.max(0, s.findIndex((x) => x.ghost !== null)));
  const seqOf = (s, k) => from(s).map((x) => x[k]).filter((v, j, a) => v !== null && (j === 0 || v !== a[j - 1]));
  const bangOf = (s) => s.some((x) => x.bang);
  const hName = pick.H.t, gName = pick.G.t;
  const h2 = await read(host, false), g2 = await read(g, true);
  const stat = await q(host, () => (document.querySelector('#status')?.textContent ?? '').replace(/\s+/g, ' '));
  const statG = await q(g, () => (document.querySelector('#status')?.textContent ?? '').replace(/\s+/g, ' '));
  const info = { pick: { H: hName, G: gName, hc, gc }, host: { ghost: seqOf(sh, 'ghost'), def: seqOf(sh, 'def') }, guest: { ghost: seqOf(sg, 'ghost'), def: seqOf(sg, 'def') }, stat, statG };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  ok('前提: 両方の画面でぶつかりの動き（仕掛けた駒の写し）が出た', sh.some((x) => x.ghost !== null) && sg.some((x) => x.ghost !== null), info);
  ok('3 ホストの画面: 仕掛けた自分の駒（赤）は手のまま近づいて割れる', same(info.host.ghost, [hName]), info);
  ok('3 ホストの画面: 守った青の駒は「？」で始まり、開いて青の手が見えてから、取った赤の手に化ける', same(info.host.def, ['？', gName, hName]), info);
  ok('3 ゲストの画面: 仕掛けてきた赤の駒は「？」で始まり、開いて赤の手が見えてから割れる', same(info.guest.ghost, ['？', hName]), info);
  ok('3 ゲストの画面: 守った自分の駒（青）は自分の手から、取った赤の手に化ける', same(info.guest.def, [gName, hName]), info);
  ok('3 両方の画面で「ポン！」のぶつかりが出る', bangOf(sh) && bangOf(sg), info);
  ok('3 取られたあと: 赤の駒は5つ。(1,gc) の青の駒は両方の画面で開いたまま（「？」でなく H の手）', own(h2, true).length === 5 && at(h2, N + gc)?.t === hName && !at(h2, N + gc)?.hid && at(g2, N + gc)?.t === hName, { h2: at(h2, N + gc), g2: at(g2, N + gc) });
  ok('3 両方の状態の欄に「仕掛けて、伏せていた…に取られた」', /仕掛けて、伏せていた.*に取られた/.test(stat) && /仕掛けて、伏せていた.*に取られた/.test(statG), info);
  ok('3 ほかの伏せた駒は開かない（ホストの画面で青の「？」が5つ、ゲストの画面で赤の「？」が5つ）', own(h2, false).filter((x) => x.hid).length === 5 && own(g2, true).filter((x) => x.hid).length === 5, { h2, g2 });
  return info;
}

/* ---------- 海戦ゲームの船を動かす: 相手には動かしたことだけが出る ---------- */
async function kaisenMove({ host, guests, shot, sleep, ok }) {
  const [g] = guests;
  await sleep(2600);
  for (const p of [host, g]) {
    await p.locator('#board button', { hasText: 'おまかせ' }).click();
    await sleep(200);
    await p.locator('#board button', { hasText: 'これで決める' }).click();
    await sleep(400);
  }
  const hostTurn = await waitFor(host, () => [...document.querySelectorAll('#board button')].some((b) => b.textContent.includes('船を動かす')), null, 15000);
  ok('前提: 2人とも並べ終え、ホストの番に「🚢 船を動かす」が出た', hostTurn);
  if (!hostTurn) return {};
  // ゲストの画面のホストの海（上の海）の見え方。ゲストの番になると押せる形（playable と「◯段目 ◯列目」の読み上げの名前）に変わるので、それは外して比べる
  const foeSea = (p) => q(p, () => {
    const sea = document.querySelector('#board .ks-sea');
    const cells = [...(sea?.querySelectorAll('.ks-grid > *') ?? [])];
    return {
      title: sea?.querySelector('.ks-title')?.textContent ?? '',
      cells: cells.map((c) => [...c.classList].filter((k) => k !== 'playable').join('.') + '|' + c.textContent).join(';'),
      labels: cells.map((c) => c.getAttribute('aria-label') ?? '').filter((t) => !/^\d+段目 \d+列目$/.test(t)),
    };
  });
  const before = await foeSea(g);
  await host.locator('#board button', { hasText: '船を動かす' }).click();
  await sleep(400);
  // 動かせる船を選び（自分の海の押せるマス）、押せる向きを押す
  const picked = await q(host, () => { const b = document.querySelector('#board .ks-sea .ks-cell.ship.playable'); b?.click(); return !!b; });
  await sleep(400);
  const dir = await q(host, () => { const b = [...document.querySelectorAll('#board .ks-dir')].find((x) => !x.disabled); b?.click(); return b?.textContent ?? null; });
  ok('前提: ホストが船を選んで向きを押した', picked && !!dir, { picked, dir });
  const told = await waitFor(g, () => (document.querySelector('#status')?.textContent ?? '').includes('動かした'), null, 8000);
  await sleep(600);
  const after = await foeSea(g);
  const st = await q(g, () => (document.querySelector('#status')?.textContent ?? '').replace(/\s+/g, ' '));
  const all = await q(g, () => document.querySelector('#board')?.textContent ?? '');
  const hostMoved = await q(host, () => document.querySelectorAll('#board .ks-cell.moved').length);
  const hostSt = await q(host, () => (document.querySelector('#status')?.textContent ?? '').replace(/\s+/g, ' '));
  await shot(g, 'kaisen-move-guest');
  await shot(host, 'kaisen-move-host');
  const info = { st, hostSt, hostMoved, title: after.title };
  ok('1 ゲストの画面に「船を1隻動かした」が出る', told && /船を1隻.*動かした/.test(st), info);
  ok('1 ゲストの画面のどこにも、どの船か（「◯マスの船」）が出ない', !/マスの船/.test(st) && !/マスの船/.test(all), info);
  ok('1 ゲストの画面のホストの海は、動かす前と1マスも変わらない（船も縁取りも出ない。押せる形になったことのほか）', before.cells === after.cells && !/\bship\b|\bmoved\b/.test(after.cells), { title: after.title, same: before.cells === after.cells, before: before.cells.slice(0, 300), after: after.cells.slice(0, 300) });
  ok('1 ゲストの画面のホストの海のマスの読み上げの名前は、位置（「◯段目 ◯列目」）だけ', after.labels.length === 0, after.labels);
  ok('1 ホストの画面では、動かした船が縁取られる（2〜5マス）', hostMoved >= 2 && hostMoved <= 5, info);
  ok('1 ゲストの番になり、撃てる', await waitFor(g, () => !!document.querySelector('#board .ks-sea .ks-cell.playable'), null, 5000), info);
  return info;
}
