// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、人が2人の部屋で見るものを確かめる play-two.mjs 用の台本（2026-12-08 の5回目）。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1208.mjs。壊す確認は tools/break-plans/unverified-1208e.json）。
//   akari-hide-two … node tools/play-two.mjs akari --rule hide=true --no-start --script <この台本>（UNV_CHECK=akari-hide-two）
//     灯りの陣取りの隠し灯りを人が2人の部屋で、2人とも「2回押して置く」を使う（相手の迷いを見せるは最初のまま「見せる」）。
//     ホストが隠して置く1回目も、置いたあとも、ゲストの画面には何も出ない（相手の迷いを止めた noPeek・見えない灯りを除く viewOf）。
//     ゲストがホストの隠し灯りのマスを1回押すと、空きマスと同じ自分の色の薄い灯りが出る（ghostBase。見つかった形にならない）。
//     最後の1つの1回目は輪だけで、ホストの隠し灯りは出ない（noGhost）。2回目で決着すると開く（49回目の案）
//     あわせて、2回押して置くの一言の行が対局の間いつもあり、1回目を押しても番が替わっても盤が動かないこと（2026-12-09 本人の決定。main.js の render の tap-hint）
//   tasuu-tog-two  … node tools/play-two.mjs tasuu --rule together=true --no-start --script <この台本>（UNV_CHECK=tasuu-tog-two）
//     多数決の陣地の一斉に置くを人が2人の部屋で、2人とも「2回押して置く」を使う。ホストの選びは1回目も選んだあとも、ゲストの画面に出ない（✓ だけ）。
//     ゲストが回をそろえる1回目は輪だけで、ホストの選びは出ない（noGhost）。2回目でそろうと両方の画面に2人の石が開く（49回目の案）
//   omosa-burden-room … node tools/play-two.mjs omosa --rule burden=true --script <この台本>（UNV_CHECK=omosa-burden-room）
//     重さの手番の取られた重さを人が2人の部屋で、ゲストの兵がホストの兵を取る。両方の画面で、取った駒が滑ってきて（main.js の flyPlay）着いてから、
//     取られた駒の重さの重りがそのマスから飛び立ち、ホストの時計の印に着いてから印の数字が変わり、印が滑る（omosa.js の flyWeight。UI・UX の18回目）
//   shio-ebb-room  … node tools/play-two.mjs shio --rule ebb=true --script <この台本>（UNV_CHECK=shio-ebb-room）
//     満ち潮の島の引き潮を人が2人の部屋で、周の最後の手に使う（引き潮と潮が上がるのが同じ手）。両方の画面で、引き潮の帯が出て水の引く動きは出ず、
//     陸の石から「+1」が飛び、点の数字は「+1」が着くまで前の数のまま待ってから回る（shio.js の ebbNow・rise と main.js の rollNums。UI・UX の18回目）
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
  const T = { 'akari-hide-two': akariHideTwo, 'tasuu-tog-two': tasuuTogTwo, 'omosa-burden-room': omosaBurdenRoom, 'shio-ebb-room': shioEbbRoom }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);

// 2人とも「2回押して置く」を使う（見やすさは端末に覚えるので、覚えさせて開き直す）→ ゲストが準備OK → ホストが始める
async function startTwoTap({ host, guests, readyAll, sleep }, cellSel) {
  for (const p of [host, ...guests]) {
    await q(p, () => { localStorage.setItem('bg-view', JSON.stringify({ ...JSON.parse(localStorage.getItem('bg-view') || '{}'), twoTap: true })); });
    await p.reload();
  }
  await waitFor(host, () => !!document.querySelector('#dock button'), null, 15000);
  for (const g of guests) await waitFor(g, () => !!document.querySelector('#dock button'), null, 15000);
  await sleep(3000);
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  const started = await waitFor(host, (s) => document.querySelectorAll(s).length > 0, cellSel, 15000);
  await sleep(2600); // 始まりの顔合わせ
  return started;
}
// 相手の迷い（点線）と2回押しの薄い物が画面にあるか
const ghostsOf = (p) => q(p, () => ({
  peek: document.querySelectorAll('#board .peek-ghost, #board .peek-ghost-ring').length,
  tap: document.querySelectorAll('#board .tap-ghost').length,
  ring: document.querySelectorAll('#board .tap-ghost-ring').length,
}));
const statusOf = (p) => q(p, () => (document.querySelector('#status')?.textContent ?? '').replace(/\s+/g, ' '));

/* ---------- 灯りの陣取りの隠し灯り: 相手の画面に出ない・2回押しの薄い灯りで場所が分からない ---------- */
async function akariHideTwo(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  const CELL = '#board .ak-grid > .ak-cell';
  const started = await startTwoTap(ctx, CELL);
  ok('前提: 対局が始まった（9×9 の盤）', started);
  if (!started) return {};
  const hostFirst = await q(host, () => !!document.querySelector('#board .ak-cell.playable'));
  ok('前提: ホストが1番手（ホストの盤が押せる）', hostFirst);
  if (!hostFirst) return {};
  const A = 40; // ホストの隠し灯り（まん中）
  const HOST = [A, 0, 8, 72, 80, 20];
  const GUEST = [10, 16, 64, 70, 30, 50]; // 最後の 50 が決着の手
  const cell = (p, i) => p.locator(CELL).nth(i);
  // 盤の見え方（押せるかどうか・のせた所の見せ方・動きの印は外して比べる）
  const sig = (p) => q(p, () => [...document.querySelectorAll('#board .ak-grid > .ak-cell')].map((c) => [...c.classList].filter((k) => !['playable', 'wave', 'pv', 'pv-lose', 'cnt', 'cnt-wait'].includes(k)).join('.') + '|' + (c.querySelector('.ak-lamp')?.className ?? '')).join(';'));
  const cellInfo = (p, i) => q(p, (i) => {
    const c = document.querySelectorAll('#board .ak-grid > .ak-cell')[i];
    const l = c?.querySelector('.ak-lamp');
    return { cls: c?.className ?? null, lamp: l ? l.className : null, label: c?.getAttribute('aria-label') ?? null };
  }, i);
  const myTurn = (p) => waitFor(p, () => !!document.querySelector('#board .ak-cell.playable'), null, 10000);
  const log = {};

  // 盤の上の端（画面の中の位置）と、2回押して置くの一言の行（2026-12-09 本人の決定: 対局している間いつも同じ高さの行を置き、1回目を押しても番が替わっても盤を動かさない）
  const topOf = (p) => q(p, () => Math.round(document.getElementById('board').getBoundingClientRect().top));
  const hintOf = (p) => q(p, () => { const h = document.querySelector('#status .tap-hint'); return h ? { cls: h.className, txt: h.textContent, vis: getComputedStyle(h).visibility } : null; });
  const top0 = { host: await topOf(host), guest: await topOf(g), hostHint: await hintOf(host), guestHint: await hintOf(g) };

  // 0手目（ホスト）: 隠して置く → 1回目 → ゲストの画面を見る → 2回目
  const g0 = await sig(g);
  const hideBtn = host.locator('#board button.ak-hide:not(.ak-move)');
  await hideBtn.click();
  await sleep(300);
  // 1回目は押したマスの真ん中を画面の位置で押し、押したあとも同じ位置の下が同じマスかを見る（前は一言の行が増えて盤が 24px 下へずれ、1つ上のマスになっていた）
  const ptA = await q(host, (A) => { const r = document.querySelectorAll('#board .ak-grid > .ak-cell')[A].getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; }, A);
  const topH = await topOf(host);
  await host.mouse.click(ptA.x, ptA.y);
  await sleep(400);
  const tap1 = { top: await topOf(host), hint: await hintOf(host), under: await q(host, ({ x, y }) => [...document.querySelectorAll('#board .ak-grid > .ak-cell')].indexOf(document.elementFromPoint(x, y)?.closest('.ak-cell')), ptA) };
  const h1 = { ghosts: await ghostsOf(host), a: await cellInfo(host, A) };
  ok('前提: ホストの画面で、隠して置く1回目に押したマスに薄い隠し灯りが出る', h1.ghosts.tap === 1 && /tap-ghost/.test(h1.a.cls) && /\bhid\b/.test(h1.a.lamp ?? ''), h1);
  await sleep(2200); // 相手の迷いが届くなら届いている時間（中継サーバーの片道は 0.2〜0.3秒）
  const g1 = { ghosts: await ghostsOf(g), same: (await sig(g)) === g0 };
  await shot(g, 'akari-guest-after-host-tap1');
  log.g1 = g1;
  ok('1 ホストが隠して置く1回目を押しても、ゲストの画面に点線（相手の迷い）が出ず、盤も変わらない', g1.ghosts.peek === 0 && g1.ghosts.tap === 0 && g1.same, g1);
  await cell(host, A).click(); // 2回目で置く
  const gTurn = await myTurn(g);
  ok('前提: ホストが隠し灯りを置いてゲストの番になった', gTurn);
  if (!gTurn) return log;
  await sleep(600);
  const hA = await cellInfo(host, A), gA = await cellInfo(g, A);
  const gSt = await statusOf(g);
  const g2 = { ghosts: await ghostsOf(g), same: (await sig(g)) === g0, gA, gSt };
  log.g2 = g2;
  await shot(g, 'akari-guest-after-hidden');
  ok('前提: ホストの画面には、置いた隠し灯り（.hid）が見える', /\bhid\b/.test(hA.lamp ?? ''), hA);
  ok('2 ゲストの画面: 隠し灯りのマスは空きマスのまま（灯りが無く「灯りを置く」）で、盤はホストが置く前と同じ', gA.lamp === null && gA.label === '灯りを置く' && g2.same && g2.ghosts.peek === 0, g2);
  ok('2 ゲストの状態の欄: ホストの灯りの残りは減り（🏮5）、「隠し灯りは数えていない」と出る（場所は出ない）', /🏮5/.test(gSt) && /隠し灯りは数えていない/.test(gSt), gSt);
  const turned = { host: await topOf(host), guest: await topOf(g), hostHint: await hintOf(host), guestHint: await hintOf(g) };
  const sh = { top0, topH, tap1, turned };
  log.shift = sh;
  ok('6 2回押して置くの一言: 自分の番は「👆 2回押して置きます」、1回目のあとは「同じ所をもう一度押すと置きます」（.on）、ほかの人の番は見えない行（.idle）',
    top0.hostHint?.txt === '👆 2回押して置きます' && top0.hostHint.vis === 'visible' && /\bidle\b/.test(top0.guestHint?.cls ?? '') && top0.guestHint.vis === 'hidden'
    && /\bon\b/.test(tap1.hint?.cls ?? '') && tap1.hint.txt === '👆 同じ所をもう一度押すと置きます'
    && /\bidle\b/.test(turned.hostHint?.cls ?? '') && turned.guestHint?.txt === '👆 2回押して置きます' && turned.guestHint.vis === 'visible', sh);
  ok('6 1回目を押しても盤は動かない（同じ位置の下は同じマス）', tap1.top === topH && topH === top0.host && tap1.under === A, sh);
  // 番が替わったときは、下のふつうの手（4手目 → 5手目）で比べる（隠し灯りを置いた手では状態の欄に「隠し灯りは数えていない」の行が増えて、両方の盤が下がるため）
  // 1手目（ゲスト）: ホストの隠し灯りのマスを1回押す → 自分の色の薄い灯り（空きマスと同じ）。ホストの画面には点線が出ない
  const hostLamp = (/\bp\d\b/.exec(hA.lamp ?? '') ?? [''])[0];
  const h0 = await sig(host);
  await cell(g, A).click();
  await sleep(400);
  const gG = { ghosts: await ghostsOf(g), a: await cellInfo(g, A), st: await statusOf(g) };
  await shot(g, 'akari-guest-tap-hidden-cell');
  log.gG = gG;
  const gColor = (/\bp\d\b/.exec(gG.a.lamp ?? '') ?? [''])[0];
  ok('3 ゲストがホストの隠し灯りのマスを1回押すと、そのマスに薄い灯りが出る（輪だけにならない）', gG.ghosts.tap === 1 && gG.ghosts.ring === 0 && /tap-ghost/.test(gG.a.cls) && !!gG.a.lamp, gG);
  ok('3 その薄い灯りはゲストの色で、ホストの灯り（隠し・開いた形）ではない', !!gColor && gColor !== hostLamp && !/\bhid\b|\bopen\b/.test(gG.a.lamp ?? ''), { gColor, hostLamp, lamp: gG.a.lamp });
  ok('3 1回押しただけでは「見つかった」と出ない', !/見つかった/.test(gG.st), gG.st);
  // マウスをのせたマスで、置いたら自分の陣地になる所を明るく見せる印（.pv）が付いても、盤のマスは正方形のまま
  // （見やすさの小窓の見本の .pv の指定がかかり、行が 72px に伸びて一部が高さ0に潰れていた。2026-12-08 に直した）
  const shape = await q(g, () => {
    const grid = document.querySelector('#board .ak-grid');
    const rows = getComputedStyle(grid).gridTemplateRows.split(' ').map(parseFloat);
    const c = grid.querySelector('.ak-cell').getBoundingClientRect();
    return { pv: grid.querySelectorAll('.ak-cell.pv').length, rows: rows.map(Math.round), w: Math.round(c.width) };
  });
  ok('5 マウスをのせて陣地を明るく見せても（.pv）、盤の9行はどれもマスの幅と同じ高さ', shape.pv > 0 && shape.rows.length === 9 && shape.rows.every((h) => Math.abs(h - shape.w) <= 1), shape);
  await sleep(2200);
  const hG = { ghosts: await ghostsOf(host), same: (await sig(host)) === h0 };
  ok('3 ゲストの1回目は、ホストの画面にも点線で出ない', hG.ghosts.peek === 0 && hG.same, hG);
  // ゲストは別のマスを2回押して置く。あとは交代で置き、最後の1つ（ゲストの6つ目）の1回目を見る
  const dbl = async (p, i) => { await cell(p, i).click(); await sleep(300); await cell(p, i).click(); };
  await cell(g, GUEST[0]).click();
  await sleep(300);
  await cell(g, GUEST[0]).click();
  for (let k = 1; k < 6; k++) {
    if (!(await myTurn(host))) { ok(`前提: ${2 * k}手目（ホスト）の番が来た`, false); return log; }
    await sleep(300);
    const before = k === 2 ? { host: await topOf(host), guest: await topOf(g) } : null;
    await dbl(host, HOST[k]);
    if (!(await myTurn(g))) { ok(`前提: ${2 * k + 1}手目（ゲスト）の番が来た`, false); return log; }
    await sleep(300);
    if (before) {
      const after = { host: await topOf(host), guest: await topOf(g), hostHint: await hintOf(host), guestHint: await hintOf(g) };
      log.turn = { before, after };
      ok('6 ふつうの手で番がホストからゲストへ替わっても、両方の画面で盤の上の端が同じ（一言の行はホストが見えない行・ゲストが見える行）',
        after.host === before.host && after.guest === before.guest && /\bidle\b/.test(after.hostHint?.cls ?? '') && after.guestHint?.vis === 'visible', log.turn);
    }
    if (k < 5) { await dbl(g, GUEST[k]); continue; }
    // 最後の1つ: 1回目は輪だけ（当てた局面は決着で、ホストの隠し灯りが開くため）
    await cell(g, GUEST[k]).click();
    await sleep(400);
    const last = { ghosts: await ghostsOf(g), a: await cellInfo(g, A), st: await statusOf(g) };
    await shot(g, 'akari-guest-last-tap1');
    log.last = last;
    ok('4 最後の1つの1回目は、押したマスに輪だけが付き、薄い灯りの盤を出さない', last.ghosts.tap === 0 && last.ghosts.ring === 1, last);
    ok('4 そのときもゲストの画面にホストの隠し灯りは出ない', last.a.lamp === null, last.a);
    // 開く動き（.ak-lamp.pop.open）は決着の手を描いたときだけ付く（そのあとの描き直しでは外れる）ので、見張って拾う
    await q(g, (A) => {
      window.__open = null;
      const t0 = performance.now();
      const look = () => { const l = document.querySelectorAll('#board .ak-grid > .ak-cell')[A]?.querySelector('.ak-lamp.open'); if (l && window.__open === null) window.__open = { t: Math.round(performance.now() - t0), cls: l.className }; };
      const mo = new MutationObserver(look);
      mo.observe(document.getElementById('board'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
      setTimeout(() => mo.disconnect(), 5000);
    }, A);
    const t0 = Date.now();
    await cell(g, GUEST[k]).click();
    const over = await waitFor(g, () => !!document.querySelector('#board .ak-count'), null, 8000);
    await sleep(Math.max(0, 900 - (Date.now() - t0)));
    const end = { ...(await cellInfo(g, A)), open: await q(g, () => window.__open) };
    await shot(g, 'akari-guest-end');
    log.end = end;
    ok('4 2回目で置くと決着し、ゲストの画面でホストの隠し灯りが開く（開く動きの印が付き、そのあとも赤の隠し灯りとして見える）',
      over && !!end.open && end.open.cls.includes(hostLamp) && /\bpop\b/.test(end.open.cls) && !!end.lamp && end.lamp.includes(hostLamp) && !/\bhid\b/.test(end.lamp) && /隠し灯り/.test(end.label ?? ''), end);
  }
  return log;
}

/* ---------- 多数決の陣地の一斉に置く: 相手の選びが出ない・回をそろえる1回目は輪だけ ---------- */
async function tasuuTogTwo(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  const ZONE = '#board .tsu-zone';
  const started = await startTwoTap(ctx, ZONE);
  ok('前提: 対局が始まった（陣地5つ）', started);
  if (!started) return {};
  const hostFirst = await q(host, () => !!document.querySelector('#board .tsu-zone.playable'));
  ok('前提: ホストが先に選ぶ（ホストの陣地が押せる）', hostFirst);
  if (!hostFirst) return {};
  const zone = (p, i) => p.locator(ZONE).nth(i);
  // 陣地ごとの石（色と、選んだだけの薄い石か）
  const stones = (p) => q(p, () => [...document.querySelectorAll('#board .tsu-zone')].map((z) => [...z.querySelectorAll('.tsu-slots .tsu-stone, .tsu-group .tsu-stone, .tsu-stone:not(.tsu-burst)')].map((s) => s.className)));
  const sig = (p) => q(p, () => [...document.querySelectorAll('#board .tsu-zone')].map((z) => [...z.classList].filter((k) => k !== 'playable').join('.') + '|' + z.innerHTML.replace(/ tap-ghost(-ring)?/g, '')).join(';'));
  const picks = (p) => q(p, () => [...document.querySelectorAll('#status .tsu-pick')].map((x) => x.textContent));
  const myTurn = (p) => waitFor(p, () => !!document.querySelector('#board .tsu-zone.playable'), null, 10000);
  const log = {};
  const Z0 = 0, Z1 = 3; // ホストの選び・ゲストの選び
  const g0 = await sig(g);
  // ホストの1回目
  await zone(host, Z0).click();
  await sleep(400);
  const h1 = await ghostsOf(host);
  ok('前提: ホストの画面で、1回目に押した陣地に薄い石が出る', h1.tap >= 1, h1);
  await sleep(2200);
  const g1 = { ghosts: await ghostsOf(g), same: (await sig(g)) === g0 };
  log.g1 = g1;
  ok('1 ホストの1回目は、ゲストの画面に点線（相手の迷い）で出ず、陣地も変わらない', g1.ghosts.peek === 0 && g1.ghosts.tap === 0 && g1.same, g1);
  // ホストの2回目で選ぶ → ゲストの番
  await zone(host, Z0).click();
  const gTurn = await myTurn(g);
  ok('前提: ホストが選んでゲストの番になった', gTurn);
  if (!gTurn) return log;
  await sleep(600);
  const hS = await stones(host), gS = await stones(g);
  const gP = await picks(g);
  log.after = { hS, gS, gP };
  await shot(g, 'tasuu-guest-after-host-pick');
  await shot(host, 'tasuu-host-after-pick');
  ok('前提: ホストの画面には、選んだ陣地に自分の薄い石（pend）が出る', hS[Z0].length === 1 && /\bpend\b/.test(hS[Z0][0]), hS);
  ok('2 ゲストの画面: どの陣地にも石が無い（ホストの選んだ陣地が分からない）', gS.every((z) => z.length === 0), gS);
  ok('2 ゲストの状態の欄: ホストは ✓、自分は …（選んだことだけ）', gP.length === 2 && gP[0] === '✓' && gP[1] === '…', gP);
  // ゲストの1回目（回をそろえる手）: 輪だけ。ホストの選びは出ない
  const h0 = await sig(host);
  await zone(g, Z1).click();
  await sleep(400);
  const gt = { ghosts: await ghostsOf(g), stones: await stones(g) };
  await shot(g, 'tasuu-guest-tap1');
  log.gt = gt;
  ok('3 回をそろえる1回目は、押した陣地に輪だけが付き、薄い石の盤を出さない', gt.ghosts.tap === 0 && gt.ghosts.ring === 1, gt);
  ok('3 そのときもゲストの画面にホストの石は出ない', gt.stones.every((z) => z.length === 0), gt.stones);
  await sleep(2200);
  const hg = { ghosts: await ghostsOf(host), same: (await sig(host)) === h0 };
  ok('3 ゲストの1回目は、ホストの画面にも点線で出ない', hg.ghosts.peek === 0 && hg.same, hg);
  // 2回目で回がそろって開く
  await zone(g, Z1).click();
  await sleep(2500); // 石が浮かんでから落ちる
  const hE = await stones(host), gE = await stones(g);
  log.end = { hE, gE };
  await shot(g, 'tasuu-guest-open');
  const one = (z, re) => z.length === 1 && re.test(z[0]) && !/\bpend\b/.test(z[0]);
  const hc = (/\bp\d\b/.exec(hS[Z0][0]) ?? [''])[0];
  ok('4 2回目で回がそろい、両方の画面でホストの石とゲストの石が開く（ホストの陣地にホストの色・ゲストの陣地にゲストの色）',
    [hE, gE].every((S) => one(S[Z0], new RegExp(`\\b${hc}\\b`)) && S[Z1].length === 1 && !S[Z1][0].includes(hc) && S.filter((z) => z.length).length === 2), log.end);
  return log;
}

/* ---------- 重さの手番の取られた重さ: 駒が滑ってきてから重りが飛び、着いてから時計の印が進む ---------- */
async function omosaBurdenRoom({ host, guests, shot, sleep, ok }) {
  const [g] = guests;
  const N = 6;
  await sleep(2600);
  const hostFirst = await q(host, () => !!document.querySelector('#board .sg-grid > button.sg-cell'));
  ok('前提: ホストが1番手（ホストの盤が押せる）', hostFirst);
  if (!hostFirst) return {};
  // ゲストは2番手なので盤を180度回して描いている（omosa.js の cellAt）
  const loc = (p, flip, i) => p.locator('#board .sg-grid > .sg-cell').nth(flip ? N * N - 1 - i : i);
  const mv = async (p, flip, f, t) => { await loc(p, flip, f).click(); await sleep(200); await loc(p, flip, t).click(); };
  const myTurn = (p) => waitFor(p, () => !!document.querySelector('#board .sg-grid > button.sg-cell'), null, 10000);
  // 1番手の兵は 4段目（上から5段目）の列 0・2・3・5、2番手の兵は 1段目の列 0・2・3・5。時計 [0,0] → 兵(1) を動かすたびに 1 進む
  const steps = [
    [host, false, 26, 20], // t [1,0]
    [g, true, 8, 14], // t [1,1]（同じなら直前に動かなかった人）
    [host, false, 27, 21], // t [2,1]
  ];
  for (const [p, flip, f, t] of steps) {
    if (!(await myTurn(p))) { ok('前提: 決めた順に番が来た', false, { f, t }); return {}; }
    await sleep(500);
    await mv(p, flip, f, t);
    await sleep(1500);
  }
  if (!(await myTurn(g))) { ok('前提: 取る手の番がゲストに来た', false); return {}; }
  const CAP = 21; // ゲストの兵（14）が、ななめ前（下）のホストの兵（21）を取る。取られたホストの時計は兵の重さ 1 だけ進む: [2,1] → ゲスト 2・ホスト 3
  // 両方の画面で、取る手を描いた時から毎こま見る: 取ったマスの駒の動き・重り（.om-wchip）・ホストの時計の印（数字と位置）・「+1」（.om-wplus）
  const sampler = (dom) => {
    const rec = { t0: null, slideOn: null, slideOff: null, chip: null, chipLast: null, chipGone: null, land: null, tokMove: null, tokEnd: null, plus: null, txt: [] };
    window.__om = rec;
    const start = performance.now();
    const tick = () => {
      const now = performance.now();
      const cell = document.querySelectorAll('#board .sg-grid > .sg-cell')[dom];
      if (rec.t0 === null && cell?.classList.contains('caught')) rec.t0 = now; // 取る手を描いた（.caught は新しく取った手のときだけ付く）
      if (rec.t0 !== null) {
        const t = Math.round(now - rec.t0);
        const pc = cell?.querySelector('.sg-piece');
        // 滑る動き（main.js の flyAnim の element.animate）だけを数える（駒には CSS の transition もかかり、そちらは置いたあと少し長く続く）
        const run = pc ? pc.getAnimations().some((a) => a.playState === 'running' && a.constructor.name === 'Animation') : false;
        if (run && rec.slideOn === null) rec.slideOn = t;
        if (!run && rec.slideOn !== null && rec.slideOff === null) rec.slideOff = t;
        const cr = cell.getBoundingClientRect();
        const chip = document.querySelector('.om-wchip');
        const tok = document.querySelector('#board .om-row.p0 .om-tok.p0:not(.ghost)');
        const tr = tok?.getBoundingClientRect();
        if (chip) {
          const r = chip.getBoundingClientRect();
          const c = [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
          if (rec.chip === null) rec.chip = { t, c, cell: [Math.round(cr.left + cr.width / 2), Math.round(cr.top + cr.height / 2)], txt: chip.textContent };
          rec.chipLast = { t, c };
        } else if (rec.chip && rec.chipGone === null) rec.chipGone = t;
        if (tok) {
          const txt = tok.textContent.trim();
          if (!rec.txt.length || rec.txt.at(-1)[1] !== txt) rec.txt.push([t, txt]);
          if (rec.txt.length > 1 && rec.land === null) rec.land = { t, chip: rec.chipLast?.c ?? null, tok: [Math.round(tr.left + tr.width / 2), Math.round(tr.top)] };
          const x = Math.round(tr.left);
          if (rec.tok0 === undefined) rec.tok0 = x;
          if (x !== rec.tok0 && rec.tokMove === null) rec.tokMove = t;
          rec.tokEnd = x;
        }
        if (document.querySelector('.om-wplus') && rec.plus === null) rec.plus = { t, txt: document.querySelector('.om-wplus').textContent };
      }
      if (now - start < 8000 && (rec.t0 === null || now - rec.t0 < 3200)) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  await q(host, sampler, CAP);
  await q(g, sampler, N * N - 1 - CAP);
  await sleep(500);
  await mv(g, true, 14, CAP);
  await sleep(700);
  await shot(host, 'omosa-weight-fly-host');
  await sleep(3500);
  await shot(g, 'omosa-weight-end-guest');
  const res = {};
  for (const [who, p] of [['ホスト（取られた側）', host], ['ゲスト（取った側）', g]]) {
    const r = await q(p, () => window.__om);
    const tokNow = await q(p, () => document.querySelector('#board .om-row.p0 .om-tok.p0:not(.ghost)')?.textContent.trim());
    res[who] = { ...r, tokNow };
    ok(`1 ${who}: 取った駒が元のマスから滑ってきて（0.2〜0.45秒）置かれる`, r.t0 !== null && r.slideOn !== null && r.slideOn < 80 && r.slideOff - r.slideOn >= 200 && r.slideOff - r.slideOn <= 450, r);
    // 浮いた駒の滑り（flyAnim の data-fly-lift）は、全体の7割の所で行き先の上に着き、そのあと 6px 沈んで収まる
    ok(`2 ${who}: 重り（重さ 1）は、駒が行き先のマスの上に着いてから（滑る動きの7割より後）、取ったマスから飛び立つ`,
      !!r.chip && r.chip.txt === '1' && r.chip.t >= r.slideOn + (r.slideOff - r.slideOn) * 0.7 - 20 && Math.hypot(r.chip.c[0] - r.chip.cell[0], r.chip.c[1] - r.chip.cell[1]) < 10, r);
    ok(`3 ${who}: ホストの時計の印の数字は、重りが着いてから 2 → 3 に変わる（着いたとき重りは印の真上）`,
      r.txt.length === 2 && r.txt[0][1] === '2' && r.txt[1][1] === '3' && !!r.land && r.land.t >= r.chip.t + 500 && !!r.land.chip && Math.abs(r.land.chip[0] - r.land.tok[0]) < 8 && r.land.chip[1] < r.land.tok[1], r);
    ok(`4 ${who}: 印は重りが着いてから滑り始め、右へ1目盛り進む`, r.tokMove !== null && r.tokMove >= r.land.t - 30 && r.tokEnd > r.tok0, r);
    ok(`5 ${who}: 印の上に「+1」が出て、重りは消える`, r.plus?.txt === '+1' && r.plus.t >= r.land.t - 30 && r.chipGone !== null && tokNow === '3', r);
  }
  return res;
}

/* ---------- 満ち潮の島の引き潮: 周の最後の手で潮も上がるとき、帯・「+1」・点の数字が回る順 ---------- */
async function shioEbbRoom({ host, guests, shot, sleep, ok }) {
  const [g] = guests;
  await sleep(2600);
  const cellLoc = (p, c) => p.locator('#board .sio-grid > *').nth(c);
  const myTurn = (p) => waitFor(p, () => !!document.querySelector('#board .sio-grid > button'), null, 10000);
  const hostFirst = await q(host, () => !!document.querySelector('#board .sio-grid > button'));
  ok('前提: ホストが1番手（ホストの盤が押せる）', hostFirst);
  if (!hostFirst) return {};
  // 石は島の高い輪（始めの高さ 8〜10）に置く。1周目: ホスト → ゲスト、2周目は始める人が回って ゲスト → ホスト（ホストの引き潮が周の最後の手）
  const steps = [[host, 16], [g, 18], [g, 30]];
  for (const [p, c] of steps) {
    if (!(await myTurn(p))) { ok('前提: 決めた順に番が来た', false, { c }); return {}; }
    await sleep(2200); // 潮が上がる動き（「+1」が着くまで約1.6秒）を待つ
    await cellLoc(p, c).click();
    await sleep(600);
  }
  if (!(await myTurn(host))) { ok('前提: 2周目の最後の手の番がホストに来た', false); return {}; }
  await sleep(2200);
  const ptsOf = (p) => q(p, () => [...document.querySelectorAll('#status [data-roll="sio0"], #status [data-roll="sio1"]')].map((e) => e.dataset.v));
  const pts0 = { host: await ptsOf(host), guest: await ptsOf(g) };
  ok('前提: 2周目の最後の手の前の点は 赤1・青1', pts0.host.join() === '1,1' && pts0.guest.join() === '1,1', pts0);
  // 両方の画面で、引き潮を描いた時（盤に .ebb が付いた時）から毎こま見る
  const sampler = () => {
    const rec = { t0: null, cls: null, band: null, before: null, ebbed: null, plus: [], plusMax: 0, nums: [] };
    window.__sio = rec;
    const start = performance.now();
    const seen = new Set();
    const tick = () => {
      const now = performance.now();
      const grid = document.querySelector('#board .sio-grid');
      if (rec.t0 === null && grid?.classList.contains('ebb')) {
        rec.t0 = now;
        rec.cls = grid.className;
        rec.band = grid.dataset.ebb ?? null;
        rec.before = getComputedStyle(grid, '::before').content;
        rec.ebbed = grid.querySelectorAll('.sio-cell.ebbed').length;
      }
      if (rec.t0 !== null) {
        const t = Math.round(now - rec.t0);
        const ps = [...document.querySelectorAll('.sio-plus')];
        for (const x of ps) if (!seen.has(x)) { seen.add(x); rec.plus.push([t, x.className]); }
        rec.plusMax = Math.max(rec.plusMax, ps.length);
        const nums = [...document.querySelectorAll('#status [data-roll="sio0"], #status [data-roll="sio1"]')].map((e) => e.firstChild?.textContent ?? '').join(',');
        if (!rec.nums.length || rec.nums.at(-1)[1] !== nums) rec.nums.push([t, nums]);
      }
      if (now - start < 8000 && (rec.t0 === null || now - rec.t0 < 3200)) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  await q(host, sampler);
  await q(g, sampler);
  const ebbBtn = host.locator('#board .sio-bar button', { hasText: '引き潮' });
  ok('前提: ホストの帯に「🌊 引き潮」がある', (await ebbBtn.count()) === 1);
  await ebbBtn.click();
  await sleep(1200);
  await shot(g, 'shio-ebb-rise-guest');
  await sleep(2600);
  await shot(host, 'shio-ebb-rise-host-end');
  const res = {};
  for (const [who, p] of [['ホスト', host], ['ゲスト', g]]) {
    const r = await q(p, () => window.__sio);
    res[who] = r;
    ok(`1 ${who}: 盤に引き潮の帯（「🌊 赤の引き潮」）と潮が上がる印が両方付き、水が引く動きは出ない（高さが変わらないため）`,
      r.t0 !== null && /\bebb\b/.test(r.cls) && /\brise\b/.test(r.cls) && r.band === '🌊 赤の引き潮' && /引き潮/.test(r.before ?? '') && r.ebbed === 0, r);
    ok(`2 ${who}: 陸の石3つから「+1」が、0.85秒より後に順に飛ぶ（赤1・青2）`,
      r.plus.length === 3 && r.plus.every(([t]) => t >= 850) && r.plus.filter(([, c]) => /\bp0\b/.test(c)).length === 1 && r.plus.filter(([, c]) => /\bp1\b/.test(c)).length === 2, r);
    const first = r.nums.find(([, v]) => v !== '1,1');
    ok(`3 ${who}: 点の数字は「+1」が着くまで（約1.5秒）1・1 のまま待ってから回り、赤2・青3 になる`,
      r.nums[0]?.[1] === '1,1' && !!first && first[0] >= 1450 && r.nums.at(-1)[1] === '2,3', r.nums);
  }
  return res;
}
