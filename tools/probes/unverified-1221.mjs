// docs/未確認のもの.md の「2026-12-15 の Codex の点検の直しのうち、画面の中の動き」の残りを、画面に出さないブラウザで場面を作って確かめる（2026-12-21。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1221.mjs [名前 …]
//   press-swallow  … 長押しで遊び方の図を出したあと、クリックが来ないまま押しが終わっても（指をずらした・押しが取り消された）、次に押した札は効く
//                    （main.js の pointerdown で pressSwallow を戻す）。長押しのあとその場で離したときのクリックは、今までどおり捨てる
//   scenes-order   … 名場面は決着の判子より後に出る。決着のあとに描き直しても、最初に出した時刻からの続きで動く（main.js の appendScenes の --past・--hold）
//                    描き直しは「👓 見やすさ」を押して起こすので、決め手のスローは飛ぶ（判子はすぐ出る）
//   scenes-guest   … 人2人でゲストが決着の手を打ち、何も押さない。ホストの成績の知らせで描き直した箱にも判子を待つ分（--hold）が写り、名場面が判子より後に出る
//                    （2026-12-21 にこの台本で見つけて直した。前は描き直した箱に --hold が無く、判子より 0.3秒ほど先に出た）
//   kabu-reload-close … 株トレーダー: 1局 60秒の途中（約20秒）でホストが読み込み直しても、締め切りは取引の始まりから約 61.5秒（kabu.js の referee の elapsed）
//   unlock-midnight … アプリ版の日替わり: 裏から戻ったら次の0時の予約を戻った時刻から数え直す（unlock.js の visibilitychange の tick）。
//                    ウェブ版の画面の中で、unlock.js の中身を読み、閉じる仕組みを付けた写し（gate = true）を読み込んで、端末の時計だけをずらして確かめる
// 壊す確認の計画は tools/break-plans/unverified-1221.json。
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';

export const checks = {
  'press-swallow': { game: 'daifugo', args: ['--guests', '0'], max: 180 },
  'scenes-order': { game: 'tictactoe', args: ['--guests', '0'], max: 240 },
  'unlock-midnight': { game: 'tictactoe', args: ['--guests', '0'], max: 120 },
  'scenes-guest': { game: 'tictactoe', args: ['--guests', '1'], max: 240 },
  'kabu-reload-close': { game: 'kabu', args: ['--guests', '1', '--rule', 'time=60'], max: 240 },
};
export default kit({ 'press-swallow': pressSwallow, 'scenes-order': scenesOrder, 'unlock-midnight': unlockMidnight, 'scenes-guest': scenesGuest, 'kabu-reload-close': kabuReloadClose });

/* ---------- 長押しのあとのクリック ---------- */
async function pressSwallow(ctx) {
  const { host, ok, sleep } = ctx;
  const openPicker = async () => {
    await host.click('#board button:has-text("ゲームを変える")', { timeout: 5000 });
    await host.waitForSelector('.picker-pop:not(.closing) .tile[data-peek]', { timeout: 5000 });
    await sleep(500); // 小窓が出てくる動き
  };
  // 小窓の中の、いまのゲームでない札2つ（押しやすい、画面に見えている札）
  const twoTiles = () => q(host, () => {
    const vis = [...document.querySelectorAll('.picker-pop:not(.closing) .tile[data-peek]:not(.current)')].filter((t) => {
      const r = t.getBoundingClientRect();
      return r.width > 20 && r.top > 80 && r.bottom < innerHeight - 40 && !t.closest('.foldable:not(.open)');
    });
    return vis.slice(0, 2).map((t) => { const r = t.getBoundingClientRect(); return { id: t.dataset.peek, x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  });
  // ゲームの id は待合室の「いま選んでいるゲーム」の札では分からないので、小窓の「いまのゲーム」（.current）で見る
  const currentId = async () => { await openPicker(); const id = await q(host, () => document.querySelector('.picker-pop:not(.closing) .tile.current')?.dataset.peek ?? null); return id; };

  await openPicker();
  const g0 = await q(host, () => document.querySelector('.picker-pop:not(.closing) .tile.current')?.dataset.peek ?? null);
  ok('前提: 小窓の「いまのゲーム」が大富豪', g0 === 'daifugo', g0);

  // (1) その場で長押しして離す → 図が出て、離したときのクリックは捨てる（切り替わらない）
  let [a, b] = await twoTiles();
  ok('前提: 小窓に押せる札が2つある', !!(a && b), { a, b });
  await host.mouse.move(a.x, a.y);
  await host.mouse.down();
  await sleep(800);
  const pop1 = await q(host, () => !!document.querySelector('.peek-pop'));
  await host.mouse.up();
  await sleep(600);
  const after1 = await q(host, () => ({ picker: !!document.querySelector('.picker-pop:not(.closing)'), cur: document.querySelector('.picker-pop:not(.closing) .tile.current')?.dataset.peek ?? null, peek: !!document.querySelector('.peek-pop') }));
  ok('前提: 長押しで遊び方の図（.peek-pop）が出る', pop1, pop1);
  ok('1 長押しのあとその場で離しても、切り替わらない（クリックを捨てる）', after1.picker && after1.cur === 'daifugo' && !after1.peek, after1);

  // (2) 長押しで図を出したあと、クリックが来ないまま押しが終わる（指をずらしてから押しが取り消された）→ すぐ次に押した札は効く
  [a, b] = await twoTiles();
  const swallowed = await q(host, async ({ a }) => {
    const t = document.elementFromPoint(a.x, a.y);
    const opt = { bubbles: true, cancelable: true, isPrimary: true, pointerId: 7, pointerType: 'touch', button: 0, clientX: a.x, clientY: a.y };
    t.dispatchEvent(new PointerEvent('pointerdown', opt));
    await new Promise((r) => setTimeout(r, 800));
    const shown = !!document.querySelector('.peek-pop');
    document.dispatchEvent(new PointerEvent('pointermove', { ...opt, clientX: a.x + 60, clientY: a.y + 5 })); // 指をずらす（10px より動くと図を閉じる）
    document.dispatchEvent(new PointerEvent('pointercancel', { ...opt, clientX: a.x + 60, clientY: a.y + 5 })); // 押しが取り消される（クリックは来ない）
    return { shown, gone: !document.querySelector('.peek-pop') };
  }, { a });
  ok('前提: 2回目の長押しでも図が出て、ずらすと消える', swallowed.shown && swallowed.gone, swallowed);
  await host.mouse.click(b.x, b.y); // 400ms の中で次の札を押す
  await sleep(800);
  const after2 = await q(host, () => ({ picker: !!document.querySelector('.picker-pop:not(.closing)') }));
  const cur2 = await currentId();
  ok('2 クリックが来ないまま長押しが終わったあと、すぐ押した札で切り替わる', !after2.picker && cur2 === b.id, { after2, cur2, want: b.id });
  await ctx.shot(host, 'press-swallow');
  return { g0, a, b, cur2 };
}

/* ---------- 名場面の出る順 ---------- */
async function scenesOrder(ctx) {
  const { host, ok, sleep, timeLeft, overTime } = ctx;
  await grabState(host, 'tictactoe');
  await armStamp(host);
  // 名場面の箱（.scenes）が作られた時刻と、最初の行が見えた時刻（不透明度 0.5 より上）を書き留める
  await q(host, () => {
    window.__boxes = [];
    window.__sceneAt = null;
    new MutationObserver((recs) => {
      for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1 && n.classList?.contains('scenes')) window.__boxes.push({ at: performance.now(), still: n.classList.contains('still'), past: n.style.getPropertyValue('--past'), hold: n.style.getPropertyValue('--hold') });
    }).observe(document.body, { subtree: true, childList: true });
    const look = () => {
      const s = document.querySelector('.scenes .scene');
      if (s && !window.__sceneAt && parseFloat(getComputedStyle(s).opacity) > 0.5) window.__sceneAt = performance.now();
      if (!window.__sceneAt) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await startGame(ctx);
  let first = true, over = false;
  while (timeLeft() > 0) {
    const st = await q(host, () => ({ end: !!(window.__s && window.__G.result(window.__s)), can: !!window.__o?.canMove }));
    if (st.end) { over = true; break; }
    if (!st.can) { await sleep(200); continue; }
    if (first) { await sleep(3600); first = false; } // 3秒より長く考えた手は名場面（いちばん長く考えた手）になる
    // 勝てる所 → ふさぐ所 → まんなか → 空いた所
    const i = await q(host, () => {
      const b = window.__s.board, me = window.__o.me, L = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
      const win = (p) => { for (const l of L) { const v = l.map((k) => b[k]); if (v.filter((x) => x === p).length === 2 && v.includes(null)) return l[v.indexOf(null)]; } return -1; };
      const w = win(me); if (w >= 0) return w;
      const d = win(1 - me); if (d >= 0) return d;
      if (b[4] === null) return 4;
      return b.findIndex((x) => x === null);
    });
    await host.click(`#board .ttt-cell >> nth=${i}`);
    await sleep(400);
  }
  if (!over) { overTime('決着まで'); return null; }
  // 決着のあと、判子が出るまでの間に描き直させる（「👓 見やすさ」で字の大きさを替えると boardSig が変わり render が呼ばれる）
  await ctx.menu(host, '👓 見やすさ');
  await host.click('.view-row:has(.pv-big) .view-opt[data-v="1"]', { timeout: 5000 });
  await q(host, () => [...document.querySelectorAll('.invite-pop .btn')].find((b) => b.textContent === '閉じる')?.click());
  const [stamped] = await waitStamp([host], 15000);
  await waitFor(host, () => !!window.__sceneAt, null, 8000);
  await sleep(500);
  const v = await q(host, () => ({ stampAt: window.__stampAt, sceneAt: window.__sceneAt, boxes: window.__boxes, res: window.__G.result(window.__s), lines: [...document.querySelectorAll('.scenes .scene')].map((e) => e.textContent) }));
  await ctx.shot(host, 'scenes-order');
  ok('前提: 決着の判子が出る', stamped, v);
  ok('前提: 名場面の行が出る', v.lines.length > 0 && !!v.sceneAt, v);
  ok('前提: 名場面が出る前に、名場面の箱が2回以上作られた（描き直しが起きた）', v.boxes.filter((x) => x.at < (v.sceneAt ?? Infinity)).length >= 2, v.boxes);
  ok('1 描き直しても、名場面は判子より後に出る', v.sceneAt > v.stampAt, { stampAt: v.stampAt, sceneAt: v.sceneAt });
  ok('2 描き直した箱も動きを止めない（still が付かない）', v.boxes.every((x) => !x.still), v.boxes);
  return v;
}

// 人2人: ゲストが決着の手を打つ（決め手のスローで判子が 1.25秒遅れる）。その 0.3〜0.7秒あとにホストの成績の知らせ（countResult の sendState）が届いて描き直す。
// 画面は何も押さない（押すとスローが飛ぶ）。ゲストの画面で、名場面が判子より後に出るか
async function scenesGuest(ctx) {
  const { host, guests, ok, sleep, timeLeft, overTime } = ctx;
  const g = guests[0];
  for (const p of [host, g]) {
    await grabState(p, 'tictactoe');
    await armStamp(p);
    await q(p, () => {
      window.__boxes = [];
      window.__sceneAt = null;
      new MutationObserver((recs) => {
        for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1 && n.classList?.contains('scenes')) window.__boxes.push({ at: performance.now(), still: n.classList.contains('still'), past: n.style.getPropertyValue('--past'), hold: n.style.getPropertyValue('--hold') });
      }).observe(document.body, { subtree: true, childList: true });
      const look = () => {
        const s = document.querySelector('.scenes .scene');
        if (s && !window.__sceneAt && parseFloat(getComputedStyle(s).opacity) > 0.5) window.__sceneAt = performance.now();
        if (!window.__sceneAt) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  }
  await startGame(ctx);
  const pick = (p, winner) => q(p, (winner) => {
    const b = window.__s.board, me = window.__o.me, L = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    const win = (pl) => { const out = []; for (const l of L) { const v = l.map((k) => b[k]); if (v.filter((x) => x === pl).length === 2 && v.includes(null)) out.push(l[v.indexOf(null)]); } return out; };
    const empty = b.map((x, i) => (x === null ? i : -1)).filter((i) => i >= 0);
    if (winner) { const w = win(me); if (w.length) return w[0]; return b[4] === null ? 4 : empty[0]; }
    const bad = new Set([...win(me), ...win(1 - me)]); // ホストは勝たず、ふさがない
    return empty.find((i) => !bad.has(i)) ?? empty[0];
  }, winner);
  let first = true, over = false;
  while (timeLeft() > 0) {
    const st = await Promise.all([host, g].map((p) => q(p, () => ({ end: !!(window.__s && window.__G.result(window.__s)), can: !!window.__o?.canMove }))));
    if (st[0].end || st[1].end) { over = true; break; }
    const k = st[1].can ? 1 : st[0].can ? 0 : -1;
    if (k < 0) { await sleep(200); continue; }
    if (k === 1 && first) { await sleep(3600); first = false; } // ゲストの名場面（いちばん長く考えた手）
    const p = k ? g : host;
    const i = await pick(p, k === 1);
    await p.click(`#board .ttt-cell >> nth=${i}`);
    await sleep(500);
  }
  if (!over) { overTime('決着まで'); return null; }
  await waitStamp([g], 15000);
  await waitFor(g, () => !!window.__sceneAt, null, 8000);
  await sleep(800);
  const v = await q(g, () => ({ stampAt: window.__stampAt, sceneAt: window.__sceneAt, boxes: window.__boxes, res: window.__G.result(window.__s), me: window.__o.me, lines: [...document.querySelectorAll('.scenes .scene')].map((e) => e.textContent) }));
  await ctx.shot(g, 'scenes-guest');
  ok('前提: ゲストが勝った', v.res?.winner === v.me, v.res);
  ok('前提: ゲストの画面に判子と名場面の行が出る', !!v.stampAt && v.lines.length > 0 && !!v.sceneAt, v);
  ok('前提: 名場面が出る前に、名場面の箱が2回以上作られた（ホストの知らせで描き直した）', v.boxes.filter((x) => x.at < (v.sceneAt ?? Infinity)).length >= 2, v.boxes);
  ok('1 描き直しても、名場面は判子より後に出る', v.sceneAt > v.stampAt, { stampAt: v.stampAt, sceneAt: v.sceneAt, boxes: v.boxes });
  return v;
}

/* ---------- 株トレーダー: 読み込み直したホストの締め切り ---------- */
// 1局 60秒。始まって約20秒でホストが読み込み直す。締め切り（close の手）は、取引が始まってから約 60＋1.5秒で来るか（直す前は読み込み直してから丸ごと 60秒＋1.5秒）
async function kabuReloadClose(ctx) {
  const { host, guests, ok, sleep } = ctx;
  const g = guests[0];
  for (const p of [host, g]) await grabState(p, 'kabu');
  await startGame(ctx);
  const opened = await waitFor(g, () => window.__s?.phase === 'open', null, 20000);
  const t0 = Date.now();
  ok('前提: 取引が始まる', opened, await q(g, () => window.__s?.phase));
  await sleep(19000);
  // 両方が1回ずつ買う（読み込み直した画面の時計は、局面の中でいちばん新しい売り買いの目盛りから続ける）
  for (const p of [g, host]) await q(p, () => document.querySelector('.kbu-buy:not([disabled])')?.click());
  await sleep(1500);
  const before = await q(g, () => ({ phase: window.__s.phase, trades: window.__s.trades.length }));
  await host.reload();
  await host.waitForSelector('#screen-play:not([hidden])', { timeout: 15000 });
  const tR = Date.now();
  const ended = await waitFor(g, () => window.__s?.phase === 'end', null, 90000);
  const tEnd = Date.now();
  const sec = (tEnd - t0) / 1000;
  await ctx.shot(g, 'kabu-reload-close');
  ok('前提: 読み込み直す前に取引が始まっていて、売り買いがある', before.phase === 'open' && before.trades > 0, before);
  ok('1 ホストが読み込み直しても、締め切りは取引の始まりから約 61.5秒（58〜70秒）', ended && sec >= 58 && sec <= 70, { ended, sec, reloadAt: (tR - t0) / 1000 });
  return { sec, reloadAt: (tR - t0) / 1000 };
}

/* ---------- 日替わりの0時の予約 ---------- */
async function unlockMidnight(ctx) {
  const { host, ok } = ctx;
  const r = await q(host, async () => {
    const base = new URL('js/', location.href).href;
    let src = await (await fetch(base + 'unlock.js', { cache: 'no-store' })).text();
    const n0 = src.length;
    src = src.replace(/let gate = IS_APP;/, 'let gate = true;').replace(/from '\.\/([^']+)'/g, (_, f) => `from '${base}${f}'`);
    if (src.length === n0) return { err: 'gate の行が見つからない' };
    const RealDate = Date;
    let off = 0;
    class FakeDate extends RealDate {
      constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + off); }
      static now() { return RealDate.now() + off; }
    }
    // 閉じる仕組みを付けた写しを読む（いまの時刻のまま。次の0時の予約は本当の0時）
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const m = await import(url);
    let fired = [];
    m.onOpenChange(() => fired.push(m.dayKey(new Date())));
    const today = m.dayKey(new RealDate());
    // 端末の時計を今日の 23:59:57 へ進めて、裏から戻ったことにする（戻った時刻から次の0時を数え直すなら、約5秒で日付が替わった知らせが来る）
    const t = new RealDate(); t.setHours(23, 59, 57, 0);
    off = t - RealDate.now();
    globalThis.Date = FakeDate;
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      const firedAtReturn = fired.length;
      await new Promise((res) => setTimeout(res, 7000));
      return { today, firedAtReturn, fired, hidden: document.hidden };
    } finally { globalThis.Date = RealDate; }
  });
  ok('前提: 写しを読めた・画面が表に出ている', !r.err && r.hidden === false, r);
  ok('前提: 戻った時刻（23:59:57）はまだ同じ日なので、戻ったときには知らせない', r.firedAtReturn === 0, r);
  ok('1 戻った時刻から数え直した0時の予約で、約5秒後に日付が替わった知らせが来る', r.fired.length === 1 && r.fired[0] !== r.today, r);
  return r;
}
