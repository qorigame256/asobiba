// UI・UX の41回目（2026-12-29）を、人2人の部屋（別の入れ物＝別の端末）で見る確かめ（probe-kit.mjs の形）。
// 流し方: node tools/run-checks.mjs tools/probes/uiux41-two.mjs [名前 …]
//   bl-aim     番の人が引いている間、相手の画面にねらいが届いて薄いキューが描かれ、打ったあとは消える
//   bl-final   決着の1打で、判子が「玉が止まる＋流し直し」のあとに出る（両方の画面）。それまで結果の文が読めない
//   sg-oute    王手将棋の決着で「王手！」が先に出て、判子はそのあと（両方の画面）。結果の文も判子まで読めない
//   mj-dice    割れ目のサイコロが始まりの顔合わせのあとに出る。止まるまで割れ目の席が読めない。押すと飛ぶ
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';

export const checks = {
  'bl-aim': { game: 'billiards', args: ['--rule', 'balls=15', '--no-start'] },
  'bl-final': { game: 'billiards', args: ['--rule', 'balls=6', '--no-start'] },
  'sg-oute': { game: 'shogi', args: ['--rule', 'oute=on', '--no-start'] },
  'mj-dice': { game: 'mahjong', args: ['--rule', 'wareme=true', '--no-start'] },
};
// 結果の文が読めた時刻と、目当ての物が初めて出た時刻を書き留める
const watch = (p, sel) => q(p, (sel) => {
  window.__first = null; window.__read = null;
  window.__w = setInterval(() => {
    if (sel && !window.__first && document.querySelector(sel) && window.__s && window.__G.result(window.__s)) window.__first = performance.now();
    const st = document.getElementById('status');
    if (!window.__read && window.__s && window.__G.result(window.__s) && /勝ち|負け/.test(st.textContent) && getComputedStyle(st).visibility !== 'hidden' && [...st.querySelectorAll('*')].every((e) => getComputedStyle(e).visibility !== 'hidden')) window.__read = performance.now();
  }, 16);
}, sel);
const auto = async ({ pages, sleep, timeLeft }, rules) => {
  while (timeLeft() > 20000) {
    const done = await Promise.all(pages.map((p) => q(p, (rules) => {
      const s = window.__s, o = window.__o, G = window.__G;
      if (!s || !o) return false;
      if (G.result(s)) return true;
      if (o.canMove && window.__at !== JSON.stringify(s)) { window.__at = JSON.stringify(s); const m = G.cpu(s, o.me ?? G.turn(s), { ...Object.fromEntries(G.settings.map((x) => [x.key, x.def])), ...rules }); if (m) o.onMove(m); }
      return false;
    }, rules)));
    if (done.every(Boolean)) return true;
    await sleep(150);
  }
  return false;
};
const T = {
  async 'bl-aim'(ctx) {
    const { pages, sleep, shot, ok } = ctx;
    for (const p of pages) { await grabState(p, 'billiards'); await q(p, () => { window.__got = []; const f = window.__G.onStream; window.__G.onStream = function (d, from) { window.__got.push({ d, from, at: performance.now() }); return f.apply(this, arguments); }; }); }
    await startGame(ctx);
    await sleep(3000);
    const mine = await Promise.all(pages.map((p) => q(p, () => !!window.__o?.canMove)));
    const a = pages[mine.indexOf(true)], b = pages[mine.indexOf(false)];
    const box = await (await a.$('#board canvas')).boundingBox();
    const cy = box.y + Math.min(box.height * 0.45, 300), cx = box.x + box.width / 2;
    await a.mouse.move(cx, cy); await a.mouse.down();
    for (let i = 1; i <= 25; i++) { await a.mouse.move(cx - i, cy + i * 4); await sleep(50); }
    await sleep(500);
    await shot(a, 'aim-mine'); await shot(b, 'aim-other');
    const got = await q(b, () => window.__got);
    ok('相手の画面にねらいが届く', got.some((g) => g.d.a && g.d.a[2] > 0), got.slice(-2));
    ok('届く間隔が平均 180ms より空いている', got.length < 3 || (got.at(-1).at - got[0].at) / (got.length - 1) > 180, got.map((g) => Math.round(g.at)));
    ok('番でない人は送らない', (await q(a, () => window.__got.length)) === 0);
    await a.mouse.up();
    await sleep(6500);
    ok('打った玉が両方の画面でそろう', (await q(a, () => JSON.stringify(window.__s))) === (await q(b, () => JSON.stringify(window.__s))));
    return { n: got.length };
  },
  async 'bl-final'(ctx) {
    const { pages, ok, shot, sleep } = ctx;
    for (const p of pages) { await grabState(p, 'billiards'); await armStamp(p); await watch(p, null); }
    await startGame(ctx);
    for (const p of pages) await q(p, () => { window.__endAt = null; window.__e = setInterval(() => { if (!window.__endAt && window.__s && window.__G.result(window.__s)) { window.__endAt = performance.now(); window.__hold = Number(document.querySelector('#board .ac-field, #board [data-end-hold]')?.dataset.endHold); } }, 16); });
    ok('決着まで打てた', await auto(ctx, { balls: 6 }));
    const hold = await q(pages[0], () => window.__hold - (performance.now() - window.__endAt));
    await sleep(Math.max(0, hold - 900));
    await shot(pages[0], 'final-rep');
    ok('判子が両方に出る', (await waitStamp(pages)).every(Boolean));
    await sleep(500);
    for (const [i, p] of pages.entries()) {
      const r = await q(p, () => ({ end: window.__endAt, hold: window.__hold, stamp: window.__stampAt, read: window.__read }));
      ok(`${i}: 判子は流し直しのあと`, r.hold > 1800 && r.stamp - r.end > r.hold - 250, r);
      ok(`${i}: 結果の文が判子より先に読めない`, r.read && r.read > r.stamp - 250, r);
    }
    await shot(pages[0], 'final-end');
  },
  async 'sg-oute'(ctx) {
    const { pages, ok, shot, sleep } = ctx;
    for (const p of pages) { await grabState(p, 'shogi'); await armStamp(p); await watch(p, '.sg-oute'); }
    await startGame(ctx);
    // 7六歩 → 相手は1四歩 → 3三角で王手。勝てる手があればいつもそれを指す
    for (const p of pages) await q(p, async () => {
      const { _test: T } = await import(new URL('js/games/shogi.js', location.href).href);
      const G = window.__G, cpu = G.cpu;
      G.cpu = (s, me, r) => T.legalMoves(s.board, s.hands, s.turn, false, false).find((m) => G.apply(s, m)?.result) ?? (s.board[56] === 1 && s.board[47] === 0 && G.turn(s) === 0 ? { f: 56, t: 47, pr: false } : s.board[26] === -1 ? { f: 26, t: 35, pr: false } : cpu.call(G, s, me, r));
    });
    ok('決着まで指せた', await auto(ctx, { cpu: 'weak', oute: 'on' }));
    await waitFor(pages[0], () => !!window.__first, null, 8000);
    ok('「王手！」の間は紙吹雪が降らない', !(await q(pages[0], () => !!document.querySelector('.confetti'))));
    await sleep(350); await shot(pages[0], 'oute-call');
    ok('判子が両方に出る', (await waitStamp(pages)).every(Boolean));
    await sleep(400); await shot(pages[0], 'oute-stamp');
    for (const [i, p] of pages.entries()) {
      const r = await q(p, () => ({ call: window.__first, stamp: window.__stampAt, read: window.__read, reason: window.__s.result?.reason }));
      ok(`${i}: 「王手！」の約1秒あとに判子`, r.call && r.stamp - r.call > 800 && r.stamp - r.call < 1500, r);
      ok(`${i}: 結果の文が判子より先に読めない`, r.read && r.read > r.stamp - 250, r);
    }
  },
  async 'mj-dice'(ctx) {
    const { pages, ok, shot, sleep } = ctx;
    for (const p of pages) { await grabState(p, 'mahjong'); await q(p, () => { window.__d = {}; setInterval(() => {
      const d = window.__d, t = performance.now(), b = document.querySelector('.mj-dice'), n = document.querySelector('.mj-wname');
      if (!d.board && document.querySelector('.board.mj')) d.board = t;
      if (!d.show && b && b.style.visibility !== 'hidden') d.show = t;
      if (!d.set && document.querySelector('.mj-lit.set')) d.set = t;
      if (!d.name && n && getComputedStyle(n).visibility !== 'hidden') d.name = t;
      if (!d.cut && window.__s?.h.discards.some((v) => v)) d.cut = t;
    }, 16); }); }
    await startGame(ctx);
    await waitFor(pages[0], () => !!window.__d.show, null, 9000);
    await sleep(300); await shot(pages[0], 'dice-roll');
    await pages[1].mouse.click(195, 60); // ゲストは押して飛ばす
    await waitFor(pages[0], () => !!window.__d.set, null, 5000);
    await sleep(250); await shot(pages[0], 'dice-set');
    await waitFor(pages[0], () => !!window.__d.name, null, 5000);
    const [a, b] = await Promise.all(pages.map((p) => q(p, () => window.__d)));
    ok('サイコロ → 「割」 → 名前 の順', a.show < a.set && a.set < a.name, a);
    ok('サイコロが終わるまで、だれも切らない', !a.cut || a.cut > a.set, a);
    ok('押すと飛ばせる', b.name && !b.set, b);
    return { a, b };
  },
};
export default kit(T);
