// docs/未確認のもの.md の「2026-12-08 の Codex の点検（a6659c6..be82259 の8本）の直しのうち、画面でまだ見ていないもの」を、人が1〜2人の部屋で確かめる play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1208.mjs。壊す確認は tools/break-plans/unverified-1208b.json）。
//   room-kick   … node tools/play-two.mjs tictactoe --no-start --script <この台本>（UNV_CHECK=room-kick）
//     人が2人の対局で「部屋の人」の列が出ない（順番の帯は #status にある。main.js の appendMemberPanel）／
//     退出させられたら、開いていた名前の札が閉じ、隠れたタブの「● 始まりました」が消える（main.js の onKicked の closeProfile・tabNote）
//   lobby-keys  … node tools/play-two.mjs tictactoe --no-start --script <この台本>（UNV_CHECK=lobby-keys）
//     盤の席決めで、席の枠を Enter で選んだあと Tab で CPU の札へ行き、Enter で座らせられる（renderBoardLobby の tagOf の tabIndex）／
//     QR の全画面の裏に抽選の小窓が出たとき、「戻る」は見えている QR から閉じる（main.js の topPop）／
//     「もしかして」の札から遊んでホームへ戻ると、その札の「まだ遊んでいない」点が消える（main.js の playFresh の #game-maybe）
//   host-back   … node tools/play-two.mjs tictactoe --no-start --app <net.js に __drop を足した写し> --script <この台本>（UNV_CHECK=host-back）
//     部屋を作った人が出て戻ったとき、その人の hello を受け損ね state だけが届いても「部屋を作った人が出ました」の小窓が閉じる（main.js の adoptState）。
//     写しは unverified-1208.mjs が作る（net.js の受け取りの頭に `if (globalThis.__drop?.(msg)) return;` を足す。__drop を置かなければ何もしない）
//   hitai-force … node tools/play-two.mjs hitai --guests 0 --cpus 3 --rule force=true --script <この台本>（UNV_CHECK=hitai-force）
//     取り替えさせるで、飛んできた裏の札の写しが着いたら消え（FX.in）、本物の札が表に返るのが見える（hitai.js の forceFly）
//   tsoccer-calm … node tools/play-two.mjs tsoccer --guests 0 --rule points=7 --script <この台本>（UNV_CHECK=tsoccer-calm）
//     「動き: ひかえめ」では、けったときの光（shadowColor #ffe066）と赤の尾（rgba(224,75,60,…)）を描かない（tsoccer.js の kickMarks）。
//     前後に、ふつうの設定で光が描かれることを見て、ひかえめの間も CPU がけっていたことの裏付けにする
//   doubt-join  … node tools/play-two.mjs doubt --guests 0 --rule join=true --rule window=6 --script <この台本>（UNV_CHECK=doubt-join）
//     相乗りで、受付の途中（6秒の帯が約6割のとき）にダウトを押すと、帯が2秒の帯に替わって満タンから減る（doubt.js の joinWait）
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
// ページの例外も数え、あれば NG にする（play-two.mjs は result.json に書くだけで止まらないため）。

const CHECK = process.env.UNV_CHECK;

export default async function (ctx) {
  const { host, guests } = ctx;
  const checks = {};
  const ok = (name, v, info) => {
    checks[name] = info === undefined ? !!v : [!!v, info];
    console.log(`${v ? 'OK' : 'NG'}  ${name}`);
    if (!v && info !== undefined) console.log('      ' + JSON.stringify(info));
  };
  const errs = [];
  for (const [who, p] of [['ホスト', host], ...guests.map((g, i) => [`ゲスト${i + 1}`, g])]) p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  const T = { 'room-kick': roomKick, 'lobby-keys': lobbyKeys, 'host-back': hostBack, 'hitai-force': hitaiForce, 'tsoccer-calm': tsoccerCalm, 'doubt-join': doubtJoin }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  await T({ ...ctx, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return checks;
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
// 隠れたタブをまねる（uiux28-room.mjs と同じ）
const hide = (p, on) => q(p, (h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
const NAME_SEL = '.turn-card[data-m], #board [data-m]';
const clickName = (p, name) => q(p, ([sel, n]) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.includes(n)); e?.click(); return !!e; }, [NAME_SEL, name]);
const openMenu = (p, open) => q(p, (o) => { const d = document.querySelector('details.play-menu'); if (d && d.open !== o) d.querySelector('summary').click(); }, open);
async function leaveRoom(p) {
  await q(p, () => document.getElementById('btn-leave').click()); // 抽選の小窓などが上にあっても押す（マウスの位置で押すと小窓に当たる）
  await p.waitForSelector('.leave-pop:not(.closing)');
  await q(p, () => [...document.querySelectorAll('.leave-pop:not(.closing) .btn')].find((b) => b.textContent.includes('出る')).click()); // 通信の棒の段が変わって描き直すと、抽選の小窓が作り直されて上に重なることがある（2026-12-28）
  await p.waitForSelector('#screen-home:not([hidden])');
}

/* ---------- 人が2人の対局の「部屋の人」の列・退出させられたあとの名前の札とタブ ---------- */
async function roomKick({ host, guests, readyAll, shot, sleep, ok }) {
  const [g] = guests;
  await sleep(1200);
  await hide(g, true);
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(3500); // 席の紹介の演出
  const t0 = await q(g, () => document.title);
  ok('前提: 隠れたゲストのタブの名前に「●」が出る', t0.startsWith('● '), t0);

  for (const [who, p] of [['ホスト', host], ['ゲスト', g]]) {
    await openMenu(p, true);
    await sleep(300);
    const r = await q(p, () => ({ panel: !!document.querySelector('.member-panel'), inStatus: document.querySelectorAll('#status .turn-card[data-m]').length }));
    ok(`7 人が2人の対局で、部屋のメニューに「部屋の人」の列が出ない（${who}）`, !r.panel, r);
    ok(`前提: 順番の帯（#status）に2人の名前の札（${who}）`, r.inStatus >= 2, r);
    if (who === 'ホスト') await shot(p, 'room-kick-menu', { full: true });
    await openMenu(p, false);
  }

  // ゲストが部屋を作った人の名前の札を開いたまま、退出させられる
  const opened = await clickName(g, 'ホスト');
  await sleep(400);
  ok('前提: ゲストが名前の札を開いた', opened && (await q(g, () => !!document.querySelector('.profile-pop'))));
  await clickName(host, 'ゲスト1');
  await sleep(400);
  await host.click('.profile-pop .pf-acts button:has-text("退出")');
  await sleep(500);
  await host.click('.invite-pop:not(.closing) .btn:has-text("退出させる")');
  const kicked = await waitFor(g, () => document.body.textContent.includes('退出させられました'), null, 10000);
  await sleep(600);
  const after = await q(g, () => ({ pop: !!document.querySelector('.profile-pop'), title: document.title }));
  await shot(g, 'room-kick-guest');
  ok('前提: ゲストが退出させられた', kicked);
  ok('4 退出させられたら、開いていた名前の札が閉じる', kicked && !after.pop, after);
  ok('4 退出させられたら、隠れたタブの「●」が消える', kicked && !after.title.startsWith('●'), after);
}

/* ---------- 席決めの Tab・QR の全画面と抽選の小窓の「戻る」・「もしかして」の点 ---------- */
async function lobbyKeys({ host, guests, shot, sleep, ok }) {
  const [g] = guests;
  await sleep(1200);

  // 8 席の枠を Enter で選び、Tab で CPU の札へ
  await host.focus('.seat-slot[data-slot="1"]');
  await host.keyboard.press('Enter');
  await sleep(300);
  const picking = await q(host, () => !!document.querySelector('.seat-slot.pick[data-slot="1"]'));
  ok('前提: 2つ目の席の枠を Enter で選べる', picking);
  await host.focus('.seat-slot.pick');
  let found = false;
  const seen = [];
  for (let i = 0; i < 12 && !found; i++) {
    await host.keyboard.press('Tab');
    const a = await q(host, () => { const e = document.activeElement; return { cpu: !!e?.matches?.('li.cpu'), d: `${e?.tagName}.${e?.className}:${(e?.textContent ?? '').trim().slice(0, 10)}` }; });
    seen.push(a.d);
    found = a.cpu;
  }
  ok('8 席の枠を選んだあと、Tab で CPU の札へ行ける', found, seen);
  if (found) { await host.keyboard.press('Enter'); await sleep(500); }
  ok('8 CPU の札で Enter を押すと、選んだ席に CPU が座る', await q(host, () => !!document.querySelector('.seat-slot[data-slot="1"] li.cpu')));
  await shot(host, 'lobby-keys-seat');

  // 3 ゲストが招待の QR を画面いっぱいに出している間に、部屋を作った人が抽選を始める
  await g.click('#btn-invite');
  const can = await waitFor(g, () => !!document.querySelector('.invite-pop .invite-qr.can-zoom'), null, 15000);
  if (can) await g.click('.invite-pop .invite-qr.can-zoom');
  await sleep(500);
  const qr = await q(g, () => !!document.querySelector('body > .qr-full'));
  await host.click('.lg-acts .lg-draw'); await host.click('.draw-menu button:has-text("みんなで選ぶ")'); // 2026-12-10 から「🎰 抽選」の中
  const dp = await waitFor(g, () => !!document.querySelector('body > .draw-pop:not(.closing)'), null, 8000);
  ok('前提: ゲストの画面で、QR の全画面の裏に抽選の小窓が出た', qr && dp, { qr, dp });
  await shot(g, 'lobby-keys-qr');
  await g.goBack();
  await sleep(600);
  const r1 = await q(g, () => ({ qr: !!document.querySelector('body > .qr-full'), draw: !!document.querySelector('body > .draw-pop:not(.closing)') }));
  ok('3 「戻る」で、見えている QR の全画面から閉じ、裏の抽選の小窓は残る', !r1.qr && r1.draw, r1);
  await shot(g, 'lobby-keys-back');

  // 5 部屋を作った人がホームへ戻り、打ちまちがえた「しよき」の「もしかして」から将棋を遊ぶ
  await q(host, () => localStorage.setItem('bg-records', JSON.stringify({ games: { reversi: { p: 1, w: 0 } } }))); // 1本も遊んでいない端末には「まだ」の点が付かない（2026-12-28。UI・UX の40回目の直し）
  await leaveRoom(host);
  await host.evaluate(() => scrollTo(0, 0)); // 下へ送ってあると検索の欄は隠れている（2026-12-22。UI・UX の38回目の1）
  await host.fill('#game-search', 'しよき');
  await sleep(700);
  const mb = await q(host, () => [...document.querySelectorAll('#game-maybe .tile')].map((t) => `${t.dataset.id}${t.querySelector('.tile-new') ? '・点' : ''}`));
  ok('前提: 「もしかして」に将棋の札（まだ遊んでいない点つき）', mb.includes('shogi・点'), mb);
  await host.click('#game-maybe .tile[data-id="shogi"]');
  await host.click('button:has-text("部屋を作る")');
  if (await host.isVisible('#ask-name')) { await host.fill('#ask-name', 'ホスト'); await host.press('#ask-name', 'Enter'); }
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(3000);
  await host.click('text=投了');
  await sleep(700);
  await host.click('.leave-pop:not(.closing) .invite-actions .btn.secondary');
  const over = await waitFor(host, () => /負け|勝ち/.test(document.getElementById('status')?.textContent ?? ''), null, 10000);
  ok('前提: 将棋を投了して対局が終わった', over, await q(host, () => document.getElementById('status')?.textContent.slice(0, 60)));
  await sleep(800);
  await leaveRoom(host);
  await q(host, () => document.getElementById('game-maybe')?.scrollIntoView({ block: 'center' }));
  await sleep(1800); // 点がはじけて消えるまで（playFresh は 900ms）
  const r2 = await q(host, () => ({
    search: document.getElementById('game-search').value,
    maybe: [...document.querySelectorAll('#game-maybe .tile')].map((t) => `${t.dataset.id}${t.querySelector('.tile-new') ? '・点' : ''}`),
    hidden: document.getElementById('game-maybe').hidden,
  }));
  await shot(host, 'lobby-keys-maybe');
  ok('前提: ホームに戻っても、検索の字と「もしかして」の将棋の札が残っている', r2.search === 'しよき' && !r2.hidden && r2.maybe.some((x) => x.startsWith('shogi')), r2);
  ok('5 「もしかして」の将棋の札から「まだ遊んでいない」点が消える', r2.maybe.includes('shogi'), r2);
}

/* ---------- 部屋を作った人の hello を受け損ねても、state で「部屋を作った人が出ました」が閉じる ---------- */
async function hostBack({ host, guests, base, code, shot, sleep, ok }) {
  const [g] = guests;
  await sleep(1500);
  const hooked = await q(g, () => fetch('js/net.js').then((r) => r.text()).then((t) => t.includes('globalThis.__drop')));
  ok('前提: 受け取りを捨てられる写しで動いている', hooked);
  const saved = await q(host, (c) => sessionStorage.getItem('bg2-room-' + c), code);
  ok('前提: 部屋を作った人の部屋の覚えを読めた', !!saved);
  await q(g, () => {
    window.__dropped = 0;
    window.__drop = (m) => { if (m.type === 'hello' && m.isHost === true) { window.__dropped++; return true; } return false; };
  });
  await leaveRoom(host);
  const popped = await waitFor(g, () => !!document.querySelector('.host-left-pop:not(.closing)'), null, 8000);
  ok('前提: ゲストに「部屋を作った人が出ました」の小窓が出た', popped);
  await shot(g, 'host-back-left');
  // 部屋を出ると覚えが消えるので書き戻し、同じ部屋へ部屋を作った人として戻る（つながると hello と state を送る）
  await q(host, ([c, v]) => sessionStorage.setItem('bg2-room-' + c, v), [code, saved]);
  await host.goto(`${base}?room=${code}`);
  const closed = await waitFor(g, () => !document.querySelector('.host-left-pop:not(.closing)'), null, 12000);
  await sleep(300);
  const info = await q(g, () => ({ dropped: window.__dropped, toasts: [...document.querySelectorAll('#toast .toast-it')].map((t) => t.textContent) }));
  await shot(g, 'host-back-closed');
  ok('前提: 部屋を作った人の hello を受け損ねた', info.dropped > 0, info);
  ok('6 state だけが届いても「部屋を作った人が出ました」が閉じる', closed, info);
  ok('6 「部屋を作った人が戻りました」と出る', info.toasts.some((t) => t.includes('戻りました')), info);
}

/* ---------- ひたいカードの取り替えさせる: 着いた写しが消え、本物の札が表に返るのが見える ---------- */
async function hitaiForce({ host, shot, sleep, ok }) {
  await sleep(2500);
  // 自分の番に、まだ降りていない相手がいれば「取り替えさせる」が出る。出ない回（相手がみんな降りた）は降りて次の回へ
  let mine = false;
  const until = Date.now() + 90000;
  while (!mine && Date.now() < until) {
    const st = await q(host, () => {
      const bs = [...document.querySelectorAll('button')];
      const has = (t) => bs.some((b) => b.textContent.includes(t) && !b.disabled);
      return { force: has('🔁 取り替えさせる'), fold: has('降りる'), next: has('次の回へ') };
    });
    if (st.force) { mine = true; break; }
    if (st.next) await q(host, () => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('次の回へ'))?.click());
    else if (st.fold) await q(host, () => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '降りる')?.click());
    await sleep(400);
  }
  ok('前提: 自分の番に「取り替えさせる」が出た', mine);
  if (!mine) return;
  await host.click('button:has-text("🔁 取り替えさせる")');
  await sleep(300);
  const r = await q(host, async () => {
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const t = document.querySelector('.cc-opp.ht-target');
    if (!t) return { err: '取り替えさせる相手の札が無い' };
    const seat = t.dataset.seat;
    t.click();
    const t0 = performance.now();
    while (!document.querySelector('.ht-flyc') && performance.now() - t0 < 3000) await wait(16);
    if (!document.querySelector('.ht-flyc')) return { err: '飛ぶ札が出ない' };
    // FX: in 1250（写しが着く）・flip 1450・end 1650（写しを全部消す。直す前は in の写しがここまで残った）
    const look = () => {
      const card = document.querySelector(`.cc-opp[data-seat="${seat}"] .ht-card > .pcard`);
      if (!card) return { card: false };
      const R = card.getBoundingClientRect();
      const cx = R.left + R.width / 2;
      const cy = R.top + R.height / 2;
      const over = [...document.querySelectorAll('.ht-flyc')].filter((e) => {
        const b = e.getBoundingClientRect();
        return Number(getComputedStyle(e).opacity) > 0.05 && cx >= b.left && cx <= b.right && cy >= b.top && cy <= b.bottom;
      }).length;
      const seen = [...document.querySelectorAll('.ht-flyc')].filter((e) => Number(getComputedStyle(e).opacity) > 0.05).length;
      return { card: true, over, seen, flip: card.classList.contains('ht-flipin'), shown: card.style.opacity === '', at: Math.round(performance.now() - t0) };
    };
    await wait(Math.max(0, 1100 - (performance.now() - t0)));
    const mid = look();
    await wait(Math.max(0, 1450 - (performance.now() - t0)));
    return { mid, end: look() };
  });
  await shot(host, 'hitai-force');
  ok('前提: 取り替えさせる札が飛んだ', !r.err, r);
  if (r.err) return;
  ok('前提: 着く前（1.1秒）は、飛んでくる写しが見えていて、本物の札は隠れている', r.mid.card && r.mid.seen >= 1 && !r.mid.shown, r.mid);
  ok('1 写しが着いたあと、相手の札の上に写しが残らない', r.end.card && r.end.over === 0, r.end);
  ok('1 本物の札が表に返って見えている', r.end.flip && r.end.shown, r.end);
}

/* ---------- テーブルサッカーの「動き: ひかえめ」: けったときの光と尾を描かない ---------- */
async function tsoccerCalm({ host, sleep, ok }) {
  await sleep(2500);
  await q(host, () => {
    window.__glow = 0;
    window.__tail = 0;
    const P = CanvasRenderingContext2D.prototype;
    const sc = Object.getOwnPropertyDescriptor(P, 'shadowColor');
    Object.defineProperty(P, 'shadowColor', { configurable: true, get: sc.get, set(v) { if (v === '#ffe066') window.__glow++; sc.set.call(this, v); } });
    const ss = Object.getOwnPropertyDescriptor(P, 'strokeStyle');
    Object.defineProperty(P, 'strokeStyle', { configurable: true, get: ss.get, set(v) { if (typeof v === 'string' && v.startsWith('rgba(224,75,60,')) window.__tail++; ss.set.call(this, v); } });
  });
  const count = () => q(host, () => { const v = { glow: window.__glow, tail: window.__tail }; window.__glow = 0; window.__tail = 0; return v; });
  const setCalm = (on) => q(host, async (o) => {
    const m = await import(new URL('js/calm.js', location.href).href);
    m.setCalm(o);
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, on);
  await sleep(10000);
  const a = await count();
  ok('前提: ふつうの設定では、けったときの光が描かれる（前の10秒）', a.glow > 0, a);
  ok('前提: 「動き: ひかえめ」になった', await setCalm(true));
  await count();
  await sleep(12000);
  const b = await count();
  ok('2 「動き: ひかえめ」の12秒は、けったときの光と赤の尾を描かない', b.glow === 0 && b.tail === 0, b);
  ok('前提: ふつうに戻した', !(await setCalm(false)));
  await count();
  await sleep(10000);
  const c = await count();
  ok('前提: ふつうに戻すと、また光が描かれる（あとの10秒。ひかえめの間も対局が続いていた裏付け）', c.glow > 0, c);
}

/* ---------- ダウトの相乗り: だれかがダウトを押したら、帯が2秒の帯に替わる ---------- */
async function doubtJoin({ host, shot, sleep, ok }) {
  await sleep(2500);
  const deadline = Date.now() + 150000;
  const tries = [];
  let got = null;
  while (!got && Date.now() < deadline) {
    // 自分の番なら札を1枚出す・当たって捨てる番なら1枚捨てる・受付ならはかる
    const st = await q(host, () => {
      const go = [...document.querySelectorAll('.cc-actions button.primary')].find((b) => b.textContent.includes('出す') || b.textContent.includes('札をえらんで'));
      const head = document.querySelector('.cc-hand-head small')?.textContent ?? '';
      return { play: !!go, toss: head.includes('捨てる札'), doubt: !!document.querySelector('button.db-call'), over: !!document.querySelector('#dock button') && !document.querySelector('.db-hand') };
    });
    if (st.over) break;
    // 手札は扇形に重なっているので、マウスの位置でなく札そのものを押す
    if (st.toss) { await q(host, () => document.querySelector('.db-hand button')?.click()); await sleep(400); continue; }
    if (st.play) {
      await q(host, () => (document.querySelector('.db-hand button.usable') ?? document.querySelector('.db-hand button'))?.click());
      await sleep(150);
      await q(host, () => [...document.querySelectorAll('.cc-actions button.primary')].find((b) => b.textContent.includes('出す') && !b.disabled)?.click());
      await sleep(400);
      continue;
    }
    if (!st.doubt) { await sleep(150); continue; }
    const r = await q(host, async () => {
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const width = () => { const f = document.querySelector('.pt-timebar > div'); return f ? Number.parseFloat(f.style.width) : null; };
      const t0 = performance.now();
      await wait(2300);
      const wa = width();
      await wait(200);
      const b = document.querySelector('button.db-call');
      const w0 = width();
      if (!b) return { skip: '受付が先に終わった', w0 };
      // 6秒の帯なら 0.2 秒で約3%減る（だれかが先に押して2秒の帯に替わっていれば約10%）
      if (!(w0 > 40 && w0 < 72) || !(wa - w0 < 6)) return { skip: '6秒の帯でない（だれかが先に押した）', wa, w0 };
      const bar0 = document.querySelector('.pt-timebar');
      b.click();
      const s = [];
      const tc = performance.now();
      while (performance.now() - tc < 700) {
        const bar = document.querySelector('.pt-timebar');
        s.push([Math.round(performance.now() - tc), bar ? (bar === bar0 ? 'old' : 'new') : 'none', width()]);
        await wait(50);
      }
      return { w0, at: Math.round(tc - t0), s };
    });
    tries.push(r);
    if (!r.skip) got = r;
    else await sleep(500);
  }
  ok('前提: 受付の途中（6秒の帯が4〜7割）でダウトを押せた', !!got, tries.slice(-4));
  if (!got) return;
  await shot(host, 'doubt-join');
  // 押してから 0.1〜0.3 秒の間に描き直された帯（new）が9割以上あり、古い帯の続き（4〜7割）のままでない
  const early = got.s.filter(([t, kind]) => t >= 100 && t <= 300 && kind !== 'none');
  ok('9 ダウトを押すと、帯が満タンの帯（相乗りの2秒）に替わる', early.length > 0 && early.every(([, kind, w]) => kind === 'new' && w >= 85), got);
  // 2秒の帯なら1秒に約50%減る（6秒の帯なら約17%）。みんなが選び終えると 0.3 秒で締め切られ、次の帯（捨てる札を選ぶ10秒）に替わるので、
  // 押した直後から、帯が満タンに戻る（替わる）手前までの間で測る
  const seg = [];
  for (const x of got.s) {
    if (x[1] === 'none' || (seg.length && x[2] > seg[seg.length - 1][2] + 0.5)) break;
    seg.push(x);
  }
  const a = seg.find(([t]) => t >= 50);
  const b = seg[seg.length - 1];
  const rate = a && b && b[0] - a[0] >= 100 ? ((a[2] - b[2]) / (b[0] - a[0])) * 1000 : null;
  ok('9 替わった帯は2秒で空になる速さで減る（1秒に約50%）', rate !== null && rate > 35 && rate < 70, { rate, seg, s: got.s });
}
