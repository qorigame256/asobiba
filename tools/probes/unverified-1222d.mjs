// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、画面で場面を作れるものを確かめる（2026-12-22 の4回目。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1222d.mjs [名前 …]
//   fly-shogi    … 将棋（人2人と観戦1人）: 指した駒・取った駒が、ゲストと観戦の人の画面でも、元のマスから行き先まで少しずつ動く
//   fly-daifugo  … 大富豪（人2人・CPU 2人と、途中から来た観戦の人）: ほかの人が出した札が、その人の席から場まで飛んでくる
//   targets-two  … 的の早押し（人2人）: 描かれてから押すまでが速い人が、いつもその的を取る（ホストでもゲストでも同じ）
//   reach-doubt  … ダウト: 手札が残り1枚になった人の名前の札に「あと1枚」が付く（両方の画面）
//   reversi-white … リバーシ（人2人）: もう一回で白の人が先に打ち、最後まで打てて、勝ちの字が石の数と合う
//   katachi-time … かたち描き: 指を置いたまま時間切れになると、描いた所までが送られて点の対象になる
//   iraira-two   … イライラ棒: 2本目の指が触れても・動いても・離れても、玉は1本目の指に付いたまま
//   hockey4      … エアホッケー4人（4台）: 点が全部の画面でそろい、決着と順位の字が出て、もう一回で次の試合が始まる
//   bars-stuck   … 部屋の帯の通信の棒: 最初の合図から戻らないと12秒で1本になり、戻ると3本になる
//   rhythm-beat  … リズムまね: お手本の音と光がお手本どおりの間隔で出て、たたいたずれの数字が実際のずれと合う
//   ff-daifugo・ff-sevens … 自分が上がって CPU だけになると、CPU の手の間が0.2秒ほどになる
//   haba-amida・haba-narabe・haba-tower … 幅375で最後まで遊んで、横にはみ出さず、押す所が画面に入る
//   eitango-spell … 英単語クイズのスペル打ち: 1文字ずつ打って最後の問題まで（正解・まちがえて打ち直し・パス・時間切れ・ヒントの出る時刻・ふりかえり）
// 壊す確認の計画は tools/break-plans/unverified-1222d-*.json。
// エアホッケーの部品と指の合図は unverified-1222c.mjs のものを使う。
import { kit, q, waitFor, startGame, grabState, armStamp } from '../probe-kit.mjs';
import { fingers, seatOf, hkStart, hkView, oneGoal } from './unverified-1222c.mjs';

const solo = ['--guests', '0', '--cpus', '1'], g1 = ['--guests', '1'], low = ['--size', '375x667'];
export const checks = {
  'fly-shogi': { game: 'shogi', args: g1, max: 200 },
  'fly-daifugo': { game: 'daifugo', args: [...g1, '--cpus', '2'], max: 240 },
  'targets-two': { game: 'targets', args: [...g1, '--rule', 'time=30'], max: 200 },
  'reach-doubt': { game: 'doubt', args: [...g1, '--cpus', '1', '--rule', 'window=3'], max: 400 },
  'reversi-white': { game: 'reversi', args: [...g1, '--rule', 'size=6'], max: 300 },
  'katachi-time': { game: 'katachi', args: [...solo, '--rule', 'time=5', '--rule', 'rounds=3'], max: 200 },
  'iraira-two': { game: 'iraira', args: solo, max: 160 },
  'hockey4': { game: 'hockey', args: ['--guests', '3', '--rule', 'players=4', '--rule', 'points=3'], max: 300 },
  'bars-stuck': { game: 'reversi', args: g1, max: 160 },
  'rhythm-beat': { game: 'rhythm', args: [...solo, '--rule', 'rounds=3', '--rule', 'level=hard'], max: 200 },
  'ff-daifugo': { game: 'daifugo', args: ['--guests', '0', '--cpus', '4'], max: 600 },
  'ff-sevens': { game: 'sevens', args: ['--guests', '0', '--cpus', '3'], max: 600 },
  'haba-amida': { game: 'amida', args: [...solo, ...low, '--rule', 'hide=2', '--rule', 'minus=true'], max: 400 },
  'haba-narabe': { game: 'narabe', args: [...solo, ...low], max: 500 },
  'haba-tower': { game: 'tower', args: [...solo, ...low], max: 240 },
  'eitango-spell': { game: 'eitango', args: [...solo, ...low, '--rule', 'ask=spell', '--rule', 'time=15'], max: 400 },
};
export default kit({
  'fly-shogi': flyShogi, 'fly-daifugo': flyDaifugo, 'targets-two': targetsTwo, 'reach-doubt': reachDoubt, 'reversi-white': reversiWhite, 'katachi-time': katachiTime,
  'iraira-two': irairaTwo, hockey4, 'bars-stuck': barsStuck, 'rhythm-beat': rhythmBeat, 'ff-daifugo': (c) => ffOne(c, 'daifugo'), 'ff-sevens': (c) => ffOne(c, 'sevens'),
  'haba-amida': habaAmida, 'haba-narabe': habaNarabe, 'haba-tower': habaTower, 'eitango-spell': eitangoSpell,
});

/* ---------- 部品 ---------- */
// ゲームの cpu() と同じ考え方の手を、その人の画面から1つ打つ（打てたら true）
const autoMove = (p) => q(p, () => {
  const s = window.__s, o = window.__o, G = window.__G;
  if (!s || !o?.canMove || G.result(s)) return false;
  const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
  const m = G.cpu(s, o.me, rules);
  if (m === null || m === undefined) return false;
  o.onMove(m);
  return true;
});
// 盤の中で動いている物（main.js の flyAnim の動き）の位置を、描き替えごとに書き留める。src = 出どころの物のまん中（盤の左上から）
const armFly = (p) => q(p, () => {
  window.__fly = [];
  const live = new Map();
  const mid = (e, B) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2 - B.left, r.top + r.height / 2 - B.top]; };
  const f = () => {
    const board = document.querySelector('#board'), B = board.getBoundingClientRect(), now = performance.now();
    for (const e of board.querySelectorAll('[data-fly]')) {
      const run = e.getAnimations().some((a) => !a.animationName && !a.transitionProperty && a.playState === 'running');
      let r = live.get(e.dataset.fly);
      if (run && !r) {
        const from = e.dataset.flyFrom, key = from?.replace(/^sq:/, 'at:'), src = from && [...board.querySelectorAll('[data-fly-src]')].find((x) => x.dataset.flySrc === key);
        r = { key: e.dataset.fly, from, src: src ? mid(src, B) : null, turn: e.classList.contains('fly-turn'), pts: [], end: null };
        live.set(r.key, r); window.__fly.push(r);
      }
      if (run) r.pts.push([Math.round(now), ...mid(e, B).map((v) => Math.round(v * 10) / 10)]);
      else if (r) { r.end = mid(e, B); live.delete(r.key); }
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
// 1つの動きが「出どころの近くから始まり、少しずつ行き先へ寄って、着く」か
const flew = (r) => {
  if (!r?.src || !r.end || r.pts.length < 5) return { good: false, why: 'short', n: r?.pts.length, src: r?.src, end: r?.end, from: r?.from };
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), P = r.pts.map((x) => x.slice(1)), D = d(r.src, r.end);
  const step = Math.max(...P.slice(1).map((x, i) => d(x, P[i])));
  return { good: D > 15 && d(P[0], r.src) < D * 0.35 + 8 && d(P.at(-1), r.end) < D * 0.2 + 8 && step < D * 0.6, D: Math.round(D), first: Math.round(d(P[0], r.src)), last: Math.round(d(P.at(-1), r.end)), step: Math.round(step), n: P.length, ms: r.pts.at(-1)[0] - r.pts[0][0], head: r.pts.slice(0, 4), src: r.src, end: r.end, turn: r.turn };
};
// 横にはみ出していないか・決めた物が画面の中に見えているか
const fits = (p, sels = []) => q(p, (sels) => {
  const W = document.documentElement.clientWidth;
  const out = [...document.querySelectorAll('#board *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && (r.right > W + 1 || r.left < -1) && getComputedStyle(e).visibility !== 'hidden'; }).slice(0, 4).map((e) => [String(e.className.baseVal ?? e.className), Math.round(e.getBoundingClientRect().left), Math.round(e.getBoundingClientRect().right)]);
  const hid = sels.filter((s) => { const e = document.querySelector(s); if (!e) return true; const r = e.getBoundingClientRect(); return r.top < -1 || r.bottom > innerHeight + 1; }).map((s) => [s, document.querySelector(s) && Math.round(document.querySelector(s).getBoundingClientRect().bottom)]);
  return { ok: !out.length && !hid.length && document.documentElement.scrollWidth <= W, out, hid, docW: document.documentElement.scrollWidth, y: Math.round(scrollY) };
}, sels);

/* ---------- 札や駒の動きを、ゲストと観戦の人の画面で ---------- */
async function flyShogi(ctx) {
  const { ok, sleep, shot } = ctx, pages = [...ctx.pages];
  for (const p of pages) await grabState(p, 'shogi');
  await startGame(ctx);
  // 3人目は始めたあとに入れる（待合室で3人そろうと、3人の将棋になるため）
  const w = await ctx.join('観戦する人');
  await grabState(w, 'shogi');
  await q(w, () => window.dispatchEvent(new Event('resize')));
  pages.push(w);
  for (const p of ctx.pages) await waitFor(p, () => !!window.__o, null, 15000);
  await sleep(3000);
  const me = await Promise.all(ctx.pages.map(seatOf));
  const seats = [0, 1].map((s) => pages.find((p, i) => me[i] === s)), watch = w;
  ok('前提: 2人が席にいて、1人が観戦', seats.every(Boolean) && !(await q(w, () => window.__o?.canMove)), me);
  for (const p of pages) await armFly(p);
  const out = {};
  // ７六歩・３四歩・２二角成（角を取る）・同じ所を銀で取る
  const line = [{ f: 56, t: 47 }, { f: 24, t: 33 }, { f: 64, t: 16, pr: true }, { f: 8 - 2, t: 16 }];
  for (const [i, m] of line.entries()) {
    for (let k = 0; k < 6 && !(await waitFor(seats[i % 2], (n) => window.__s.ply === n, i + 1, 400)); k++) await q(seats[i % 2], (m) => window.__o.canMove && window.__o.onMove(m), m); // 2回押して置く端末の設定では、1回目は薄い駒だけ
    const got = await Promise.all(pages.map((p) => waitFor(p, (n) => window.__s?.ply === n, i + 1, 6000)));
    if (!ok(`前提: ${i + 1}手目が3つの画面に届く`, got.every(Boolean), { got, s: await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o?.me, can: window.__o?.canMove, ply: window.__s?.ply, st: document.querySelector('#status').innerText.replace(/\s+/g, ' ').slice(0, 80) })))) })) return out;
    if (i === 2) { await sleep(120); await shot(watch, 'fly-shogi-watch-mid'); }
    await sleep(1100);
    for (const [name, p] of [['先手', seats[0]], ['後手', seats[1]], ['観戦', watch]]) {
      const rec = await q(p, () => window.__fly.splice(0));
      const mv = flew(rec.find((r) => r.key === `mv:${i + 1}`));
      ok(`1 ${i + 1}手目: ${name}の画面で、駒が元のマスから行き先まで動く`, mv.good, { mv, keys: rec.map((r) => r.key) });
      if (i >= 2) { const h = flew(rec.find((r) => r.key.startsWith(`hand:${i % 2}:`))); ok(`2 ${i + 1}手目: ${name}の画面で、取った駒が持ち駒の台へ動く`, h.good, { h, keys: rec.map((r) => r.key) }); out[`h${i}${name}`] = h; }
      out[`${i}${name}`] = mv;
    }
  }
  return out;
}

async function flyDaifugo(ctx) {
  const { host, guests: [g], join, ok, sleep, shot, timeLeft } = ctx;
  for (const p of [host, g]) await grabState(p, 'daifugo');
  await startGame(ctx);
  for (const p of [host, g]) ok('前提: 始まる', await waitFor(p, () => !!window.__o, null, 15000));
  const w = await join('観戦する人');
  await grabState(w, 'daifugo');
  const all = [host, g, w];
  const res = { host: [], g: [], w: [] }, names = ['host', 'g', 'w'];
  await sleep(3500);
  await q(w, () => { document.querySelector('#btn-beginner')?.click(); document.querySelector('#btn-beginner')?.click(); }); // 描き直させて局面を拾う
  for (const p of all) await armFly(p);
  // ほかの人が札を出すたびに、飛んでくるはずの出どころ（その人の席）を書き留める
  for (const p of all) await q(p, () => { window.__exp = []; const G = window.__G, r0 = G.render; G.render = function (root, s, o) { if (root?.isConnected && o?.fresh && s.last?.t === 'play' && !(o.me === s.last.p && !o.watching)) window.__exp.push(`opp:${s.last.p}`); return r0.apply(this, arguments); }; });
  let shotDone = false;
  while (timeLeft() > 6000 && Object.values(res).some((x) => x.length < 6)) {
    for (const p of [host, g]) await autoMove(p);
    await sleep(350);
    for (const [i, p] of all.entries()) res[names[i]].push(...await q(p, () => { const d = window.__fly.filter((r) => r.end && r.from?.startsWith('opp:')); window.__fly = window.__fly.filter((r) => !r.end); return d; }));
    if (!shotDone && res.w.length) { shotDone = true; await shot(w, 'fly-daifugo-watch'); }
    if (await q(host, () => !!window.__G.result(window.__s))) break;
  }
  ok('前提: 観戦の人は席にいない', await q(w, () => !(window.__o?.me >= 0)));
  const v = {};
  for (const [i, n] of names.entries()) {
    const f = res[n].map(flew);
    // 1回に出した札（何枚でも）を1つに数えて、出した回数と比べる（最後の1回は、まだ飛んでいる途中のことがある）
    const exp = await q(all[i], () => window.__exp.length), came = new Set(res[n].map((r) => `${r.from}@${Math.round(r.pts[0]?.[0] / 400)}`)).size;
    ok(`0 ${{ host: 'ホスト', g: 'ゲスト', w: '観戦の人' }[n]}の画面で、ほかの人が札を出すたびに飛んでくる`, exp >= 3 && came >= exp - 1, { exp, came });
    v[n] = { n: f.length, bad: f.filter((x) => !x.good).slice(0, 3), ms: f[0]?.ms };
    ok(`1 ${{ host: 'ホスト', g: 'ゲスト', w: '観戦の人' }[n]}の画面で、ほかの人の札が席から場へ飛ぶ（3枚以上・全部）`, f.length >= 3 && f.every((x) => x.good), v[n]);
    ok(`2 ${{ host: 'ホスト', g: 'ゲスト', w: '観戦の人' }[n]}の画面で、飛んでくる札が裏から表に返る`, f.length > 0 && f.every((x) => x.turn), v[n]);
  }
  return v;
}

/* ---------- 的の早押し（2台） ---------- */
async function targetsTwo(ctx) {
  const { pages, ok, sleep } = ctx;
  for (const p of pages) await grabState(p, 'targets');
  await startGame(ctx);
  // 的が画面に描かれてから決まった時間で押す。どちらが速いかは的の番号で決める（番号を3で割った余りが0ならホスト・1ならゲストが速い。2は同じ速さ）
  await Promise.all(pages.map((p, i) => q(p, (i) => {
    window.__log = {};
    const seen = new Set();
    const f = () => {
      for (const e of document.querySelectorAll('.tg-target')) {
        if (seen.has(e)) continue;
        seen.add(e);
        const s = window.__s, x = parseFloat(e.style.left), y = parseFloat(e.style.top);
        const tg = s.targets.find((t) => Math.abs(t.x * 100 - x) < 0.06 && Math.abs(t.y * 100 - y) < 0.06 && e.classList.contains(t.kind) && !window.__log[t.id]);
        if (!tg || tg.kind === 'bomb') continue;
        const wait = tg.id % 3 === 2 ? 450 : tg.id % 3 === i ? 330 : 520, at = performance.now();
        const L = window.__log[tg.id] = { wait, pressed: false };
        setTimeout(() => { L.there = e.isConnected; L.real = Math.round(performance.now() - at); if (L.there) { e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); L.pressed = true; } }, wait);
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }, i)));
  const me = await Promise.all(pages.map(seatOf));
  ok('前提: 最後まで進む', (await Promise.all(pages.map((p) => waitFor(p, () => !!window.__s && window.__G.result(window.__s), null, 60000)))).every(Boolean));
  await sleep(500);
  const [a, b] = await Promise.all(pages.map((p) => q(p, () => ({ log: window.__log, best: window.__s.best, scores: window.__G.result(window.__s).scores }))));
  const ids = Object.keys(a.log).filter((k) => b.log[k]).map(Number);
  const rows = ids.map((id) => ({ id, quick: id % 3, host: a.log[id], guest: b.log[id], got: me.indexOf(a.best[id]?.p), ms: a.best[id]?.ms }));
  const [h, g, t] = [0, 1, 2].map((k) => rows.filter((r) => r.quick === k));
  ok('前提: 速い人を決めた的が、それぞれ4つ以上出た', h.length >= 4 && g.length >= 4, [h.length, g.length, t.length]);
  ok('1 ホストが速い的は、全部ホストのもの', h.every((r) => r.got === 0), h.filter((r) => r.got !== 0));
  ok('2 ゲストが速い的は、全部ゲストのもの（押す前に的が消えない）', g.every((r) => r.got === 1 && r.guest.pressed), g.filter((r) => r.got !== 1 || !r.guest.pressed));
  ok('3 測った速さが、描かれてから押すまでの実際の時間と合う（差 30ms まで）', rows.filter((r) => r.got >= 0).every((r) => Math.abs(r.ms - [r.host, r.guest][r.got].real) <= 30), rows.map((r) => [r.ms, r.host.real, r.guest.real]));
  ok('4 両方の画面で、的の持ち主と点が同じ', JSON.stringify(a.best) === JSON.stringify(b.best) && a.scores.join() === b.scores.join(), [a.scores, b.scores]);
  return { host: h.length, guest: g.length, same: t.map((r) => r.got), lateHost: h.map((r) => r.guest.pressed) };
}

/* ---------- ダウトの「あと1枚」 ---------- */
async function reachDoubt(ctx) {
  const { pages, ok, sleep, shot, timeLeft } = ctx;
  for (const p of pages) await grabState(p, 'doubt');
  // 短く終わるように、配る札を1人3枚に減らす（どの画面でも同じ減らし方なので局面はそろう）
  for (const p of pages) await q(p, () => { const G = window.__G, i0 = G.init; G.init = function () { const s = i0.apply(this, arguments); s.hands = s.hands.map((h) => h.slice(0, 3)); return s; }; });
  await startGame(ctx);
  for (const p of pages) await waitFor(p, () => !!window.__o, null, 15000);
  const see = () => Promise.all(pages.map((p) => q(p, () => {
    const s = window.__s, G = window.__G; if (!s || G.result(s)) return null;
    const cards = [...document.querySelectorAll('#board .cc-opp[data-seat]')].sort((a, b) => a.dataset.seat - b.dataset.seat);
    const want = s.hands.map((h) => h.length === 1);
    return { want, got: cards.map((c) => c.querySelector('.turn-reach')?.textContent === 'あと1枚'), hands: s.hands.map((h) => h.length), n: cards.length };
  })));
  const seen = [0, 0], bad = [];
  let over = false;
  while (!over && timeLeft() > 25000 && Math.min(...seen) < 5) {
    for (const p of pages) await autoMove(p);
    await sleep(250);
    for (const [i, v] of (await see()).entries()) {
      if (!v?.want) continue;
      if (v.want.join() !== v.got.join()) bad.push([i, v]);
      if (v.want.some(Boolean)) { if (!seen[i]) await shot(pages[i], `reach-doubt-${i}`); seen[i]++; }
    }
    over = await q(pages[0], () => !!window.__G.result(window.__s));
  }
  ok('前提: 残り1枚の人がいる場面が、両方の画面で出た', seen.every((x) => x > 0), seen);
  ok('1 残り1枚の人の札にだけ「あと1枚」が付く（見たすべての場面）', !bad.length, bad.slice(0, 3));
  return { seen, bad: bad.length };
}

/* ---------- リバーシで白が先 ---------- */
async function reversiWhite(ctx) {
  const { pages, ok, sleep, shot, timeLeft, overTime } = ctx;
  for (const p of pages) { await grabState(p, 'reversi'); await armStamp(p); }
  await startGame(ctx);
  for (const p of pages) await waitFor(p, () => !!window.__o, null, 15000);
  await sleep(2800);
  const me = await Promise.all(pages.map(seatOf)), first = pages[me.indexOf(0)], second = pages[me.indexOf(1)];
  // 1局目は、先手（黒）が参りましたで終える
  await q(first, () => window.__o.onMove({ give: true }));
  for (const p of pages) ok('前提: 1局目が終わる', await waitFor(p, () => !!window.__G.result(window.__s), null, 8000));
  await sleep(2500);
  // もう一回（2人とも）。2人目を押したら、顔合わせの札の位置を書き留める
  await q(second, () => { window.__vs = []; const t0 = performance.now(); const f = () => { const r = document.querySelector('.vs-fx .vs-row'); if (r) window.__vs.push([Math.round(performance.now() - t0), ...[...r.querySelectorAll('.vs-plate')].map((e) => { const b = e.getBoundingClientRect(); return Math.round(b.left + b.width / 2); })]); requestAnimationFrame(f); }; requestAnimationFrame(f); });
  for (const p of pages) await p.locator('button:visible', { hasText: 'もう一回' }).first().click();
  ok('前提: 2局目が始まる', await waitFor(second, () => !window.__G.result(window.__s) && window.__o.me === 0, null, 15000), await seatOf(second));
  const note = await second.locator('.vs-note').textContent({ timeout: 3000 }).catch(() => null);
  await shot(second, 'reversi-vs');
  ok('1 白のまま先になった人に「今度はあなたが1番手（白のまま）」と出る', /今度はあなたが1番手/.test(note ?? '') && /白/.test(note ?? ''), note);
  await sleep(3000);
  const vs = await q(second, () => window.__vs);
  const cross = vs.length > 5 && vs[0][1] > vs[0][2] && vs.at(-1)[1] < vs.at(-1)[2];
  ok('2 顔合わせの2枚の札が、反対側から交差して入れ替わる', cross && vs.length >= 8, { n: vs.length, first: vs[0], last: vs.at(-1) });
  ok('3 白の人が先に打てる', await q(second, () => window.__o.canMove) && !(await q(first, () => window.__o.canMove)));
  const before = await q(second, () => document.querySelectorAll('.rv-disc.p1').length);
  await autoMove(second);
  await waitFor(first, () => window.__s.last !== null, null, 6000);
  await sleep(700);
  for (const [n, p] of [['先（白）', second], ['後（黒）', first]]) ok(`4 ${n}の画面で、最初に置かれた石とはさんだ石が白`, await q(p, () => document.querySelector('.rv-cell.last .rv-disc')?.classList.contains('p1') && document.querySelectorAll('.rv-disc.p1').length === 4 && document.querySelectorAll('.rv-disc.p0').length === 1), { before, now: await q(p, () => [document.querySelectorAll('.rv-disc.p1').length, document.querySelectorAll('.rv-disc.p0').length]) });
  await shot(first, 'reversi-first');
  while (timeLeft() > 8000 && !(await q(first, () => !!window.__G.result(window.__s)))) { for (const p of pages) await autoMove(p); await sleep(250); }
  if (!(await q(first, () => !!window.__G.result(window.__s)))) { overTime('決着まで'); return { note }; }
  await sleep(3500);
  const fin = await Promise.all([second, first].map((p) => q(p, () => ({ r: window.__G.result(window.__s), white: document.querySelectorAll('.rv-disc.p1').length, black: document.querySelectorAll('.rv-disc.p0').length, text: document.querySelector('#status').innerText.replace(/\s+/g, ' ').slice(0, 160) }))));
  await shot(first, 'reversi-end');
  const w = fin[0].white - fin[0].black;
  ok('5 最後まで打てて、両方の画面の石の数が同じ', fin.every((f) => f.r) && fin[0].white === fin[1].white && fin[0].black === fin[1].black, fin);
  ok('6 勝ちの字が石の数と合う（白の人・黒の人）', w === 0 ? fin.every((f) => /引き分け/.test(f.text)) : /あなたの勝ち/.test(fin[w > 0 ? 0 : 1].text) && !/あなたの勝ち/.test(fin[w > 0 ? 1 : 0].text), fin);
  return { note, vs: [vs[0], vs.at(-1)], fin: fin[0] };
}

/* ---------- かたち描き（指を置いたまま時間切れ） ---------- */
async function katachiTime(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'katachi');
  await startGame(ctx);
  ok('前提: 1回目が始まる', await waitFor(host, () => window.__s?.phase === 'open' && !!document.querySelector('.kt-pad.live'), null, 20000));
  const me = await seatOf(host), f = await fingers(host);
  const draw = async () => { const b = await host.locator('.kt-pad').boundingBox(), at = (a) => [b.x + b.width * (0.5 + 0.35 * Math.cos(a)), b.y + b.height * (0.5 + 0.35 * Math.sin(a))]; await f.down(1, ...at(0)); for (let i = 1; i <= 24; i++) { await f.move(1, ...at((i / 24) * 6)); await sleep(15); } return at; };
  const at = await draw(), y0 = await q(host, () => scrollY);
  ok('前提: まだ送っていない（指を置いたまま）', await q(host, (p) => window.__s.draws[p] === null, me));
  const sent = await waitFor(host, (p) => window.__s.draws[p] !== null || window.__s.q !== 0, me, 12000);
  const v = await q(host, (p) => ({ n: window.__s.draws[p]?.length, ph: window.__s.phase, q: window.__s.q, y: scrollY }), me);
  ok('1 指を置いたまま時間切れになると、描いた所までが送られる', sent && v.n >= 20 && v.q === 0, v);
  await f.move(1, ...at(3)); // まだ置いたままの指を動かしても
  ok('前提: 結果になる', await waitFor(host, () => window.__s.phase === 'shown', null, 8000));
  const r = await q(host, (p) => ({ like: window.__s.likes[p], n: window.__s.draws[p]?.length, text: document.querySelector('#board .cc-log').textContent }), me);
  await shot(host, 'katachi-shown');
  ok('2 似ている度が付いて、結果に出る', r.like > 0 && r.text.includes(`似ている度 ${r.like}%`) && r.n === v.n, r);
  ok('3 指で描いている間、ページが動かない', v.y === y0, [y0, v.y]);
  await f.up(1);
  // 次の回も、ふつうに指で描ける
  await waitFor(host, () => window.__s.phase === 'open' && window.__s.q === 1 && !!document.querySelector('.kt-pad.live'), null, 12000);
  await draw(); await f.up(1);
  ok('4 次の回は、指を離すとすぐ送られる', await waitFor(host, (p) => window.__s.q === 1 && window.__s.draws[p] !== null, me, 2500));
  return { v, r };
}

/* ---------- イライラ棒（2本の指） ---------- */
async function irairaTwo(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'iraira');
  await startGame(ctx);
  ok('前提: 1問目が始まる', await waitFor(host, () => window.__s?.phase === 'open' && !!document.querySelector('.irb-fig.live'), null, 20000));
  await q(host, () => document.querySelector('.irb-fig').scrollIntoView({ block: 'center' }));
  await sleep(300);
  const f = await fingers(host), b = await host.locator('.irb-fig.live').boundingBox();
  const c = await q(host, () => { const c = window.__s.qs[window.__s.q]; return { pts: c.pts, u: c.u }; });
  const px = ([x, y]) => [b.x + (x / 100) * b.width, b.y + (y / 100) * b.height];
  const ball = () => q(host, () => { const e = document.querySelector('.irb-fig .irb-ball'); return { x: +e.getAttribute('cx'), y: +e.getAttribute('cy'), grab: e.classList.contains('grab'), hits: document.querySelectorAll('.irb-marks text').length, zoom: visualViewport.scale, y0: scrollY }; });
  const near = (v, p) => Math.hypot(v.x - p[0], v.y - p[1]) < 1.2;
  const go = async (i) => { const [a, d] = [c.pts[i - 1], c.pts[i]]; for (let k = 1; k <= 5; k++) { await f.move(1, ...px([a[0] + ((d[0] - a[0]) * k) / 5, a[1] + ((d[1] - a[1]) * k) / 5])); await sleep(15); } };
  const s0 = await ball();
  await f.down(1, ...px(c.pts[0]));
  await go(1);
  const a = await ball();
  ok('前提: 1本目の指で玉が動く', a.grab && near(a, c.pts[1]), { a, want: c.pts[1] });
  // 2本目: 道から離れた所に置いて動かす
  const far = [b.x + b.width - 30, b.y + 30];
  await f.down(2, ...far); await sleep(60);
  const p1 = await ball();
  for (let k = 1; k <= 6; k++) { await f.move(2, far[0] - k * 12, far[1] + k * 12); await sleep(20); }
  const p2 = await ball();
  await shot(host, 'iraira-two');
  ok('1 2本目の指を置いても・動かしても、玉は1本目の指の所のまま', [p1, p2].every((v) => v.grab && near(v, c.pts[1]) && v.hits === 0), { p1, p2 });
  await go(2);
  const p3 = await ball();
  ok('2 2本目を置いたまま、1本目で続きを運べる', p3.grab && near(p3, c.pts[2]) && p3.hits === 0, { p3, want: c.pts[2] });
  await f.up(2); await sleep(60);
  await go(3);
  const p4 = await ball();
  ok('3 2本目を離しても、つかんだまま続けられる', p4.grab && near(p4, c.pts[3]) && p4.hits === 0, { p4, want: c.pts[3] });
  ok('4 2本の指でページが拡大されたり動いたりしない', p4.zoom === 1 && p4.y0 === s0.y0, [p4.zoom, p4.y0, s0.y0]);
  await f.up(1); await sleep(60);
  ok('5 1本目を離すと、玉がその場に残る', !(await ball()).grab && near(await ball(), c.pts[3]), await ball());
  return { a, p4 };
}

/* ---------- エアホッケー（4人・4台） ---------- */
async function hockey4(ctx) {
  const { pages, ok, sleep, shot } = ctx;
  const dv = await hkStart(ctx);
  ok('前提: 4台が別々の席を動かしている', dv.map((d) => d.join()).sort().join() === '0,1,2,3', dv);
  const at = (seat) => pages[dv.findIndex((d) => d[0] === seat)];
  const lost = [0, 0, 0, 0];
  // パックが今ほかの席の陣地なら、動かしている画面でその席の陣地へ動かし、持ち主が渡るのを待つ
  const give = async (s) => { for (const p of pages) await q(p, (s) => { const { st, T, net, dv } = globalThis.__hk; if (net.owners[0] === s || !dv().includes(net.owners[0])) return; const h = T.home(s); Object.assign(st.pucks[0], { x: h.x * 0.8, y: h.y * 0.8, vx: 0, vy: 0 }); }, s); return waitFor(at(s), (s) => globalThis.__hk.net.owners[0] === s, s, 5000); };
  for (const s of [1, 2, 2, 0, 0, 0]) { ok(`前提: パックが席${s}の陣地へ渡る`, await give(s)); lost[s]++; const r = await oneGoal(pages, at(s), lost, sleep); ok(`1 ${lost.join('・')}: 失点が4台ともそろう`, r.all.every(Boolean), { r, v: await Promise.all(pages.map(hkView)) }); }
  await sleep(1500);
  const v = await Promise.all([0, 1, 2, 3].map((s) => hkView(at(s))));
  await shot(at(3), 'hockey4-end');
  ok('2 4台とも決着して、順位が 4・2・3・1', v.every((x) => x.rank?.join() === '4,2,3,1'), v);
  ok('3 それぞれの画面に自分の順位の字が出る', v[0].text === 'あなたは4位' && v[1].text === 'あなたは2位' && v[2].text === 'あなたは3位' && v[3].text.startsWith('あなたの勝ち'), v.map((x) => x.text));
  ok('4 4台とも「もう一回」が出ている', v.every((x) => x.again), v.map((x) => x.again));
  for (const p of pages) await p.locator('button:visible', { hasText: 'もう一回' }).first().click().catch(() => {});
  const again = await Promise.all(pages.map((p) => waitFor(p, () => !globalThis.__hk.st.over && globalThis.__hk.st.lost.join() === '0,0,0,0' && globalThis.__hk.net?.started === true, null, 20000)));
  ok('5 もう一回で、4台とも 0点から次の試合が始まる', again.every(Boolean), { again, v: await Promise.all(pages.map(hkView)) });
  return { rank: v[0].rank };
}

/* ---------- 通信の棒 ---------- */
async function barsStuck(ctx) {
  const { host, ok, sleep, shot } = ctx;
  // 自分の合図（ping）が戻っても、時刻を消して「戻っていない」ことにする。読み込み直して、最初の合図から戻らない形にする
  await host.addInitScript(() => {
    window.__stuck = true;
    const str = JSON.stringify, par = JSON.parse;
    JSON.stringify = function (v) { if (v?.type === 'ping' && v.from) window.__myId = v.from; return str.apply(this, arguments); };
    JSON.parse = function () { const v = par.apply(this, arguments); if (window.__stuck && v?.type === 'ping' && (!window.__myId || v.from === window.__myId) && 't' in v) { window.__cut = (window.__cut ?? 0) + 1; v.t = null; } return v; };
  });
  await host.reload();
  const t0 = Date.now();
  ok('前提: 部屋に戻る', await waitFor(host, () => !document.querySelector('#screen-play').hidden && /接続中|遅れ/.test(document.querySelector('#presence-text')?.textContent ?? ''), null, 15000));
  const bar = () => q(host, () => { const b = document.querySelector('#presence-text .pres-sig'); return { sig: b ? [...b.classList].find((c) => /^sig\d$/.test(c)) : null, title: b?.title ?? null, text: document.querySelector('#presence-text').textContent, cut: window.__cut ?? 0 }; });
  const seen = [];
  while (Date.now() - t0 < 32000) { const v = await bar(); if (!seen.length || seen.at(-1).sig !== v.sig) seen.push({ at: Date.now() - t0, ...v }); if (v.sig) break; await sleep(250); }
  const v = await bar();
  await shot(host, 'bars-stuck');
  ok('前提: 戻った合図を1通は止めた', v.cut > 0, v);
  ok('1 最初の合図から戻らないと、12秒あまりで棒が1本出る（それまでは出ない）', v.sig === 'sig1' && seen.at(-1).at > 11500 && seen.at(-1).at < 24000, seen);
  ok('2 字は「通信が遅れています」、押した棒の言葉は「合図が戻ってきません」', v.text.includes('通信が遅れています') && v.title === '合図が戻ってきません', v);
  await host.click('#presence-text .pres-sig');
  ok('3 棒を押すと、同じことがお知らせに出る', await waitFor(host, () => document.body.innerText.includes('通信の合図が戻ってきません'), null, 2000));
  await q(host, () => { window.__stuck = false; });
  ok('4 合図が戻るようになると、3本に直る', await waitFor(host, () => !!document.querySelector('#presence-text .pres-sig.sig3'), null, 15000), await bar());
  return seen;
}

/* ---------- リズムまね ---------- */
async function rhythmBeat(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'rhythm');
  await q(host, () => {
    window.__snd = []; window.__lamp = [];
    const st = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function () { window.__snd.push(performance.now()); return st.apply(this, arguments); };
    new MutationObserver((l) => { for (const m of l) if (m.target.classList?.contains('rz-lamp') && m.target.classList.contains('on')) if (!(performance.now() - window.__lamp.at(-1) < 30)) window.__lamp.push(performance.now()); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
  await startGame(ctx);
  const me = await waitFor(host, () => !!window.__o, null, 15000) && await seatOf(host), out = [];
  for (let n = 0; n < 3; n++) {
    ok(`前提: ${n + 1}回目が始まる`, await waitFor(host, (n) => window.__s.phase === 'open' && window.__s.q === n, n, 20000));
    const v = await q(host, async () => {
      const { LEAD, openAt } = await import(new URL('js/games/rhythm.js', location.href).href), { since } = await import(new URL('js/games/party.js', location.href).href);
      const s = window.__s, at = s.pats[s.q], key = `rhythm:${s.seed}:${s.q}`, t0 = performance.now() - since(key), open = t0 + openAt(at);
      window.__snd.length = 0; window.__lamp.length = 0;
      while (performance.now() < open - 60) await new Promise((r) => setTimeout(r, 20));
      const snd = window.__snd.map((x) => Math.round(x - t0 - LEAD)), lamp = window.__lamp.map((x) => Math.round(x - t0 - LEAD));
      while (document.querySelector('.rz-tap').disabled) await new Promise((r) => setTimeout(r, 10));
      // お手本の間隔に、1つおきに 90ms 足してたたく
      const b0 = performance.now() + 100, real = [];
      for (const [i, x] of at.entries()) { const w = b0 + x + (i % 2 ? 90 : 0); while (performance.now() < w - 8) await new Promise((r) => setTimeout(r, 4)); while (performance.now() < w); real.push(performance.now()); document.querySelector('.rz-tap').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); }
      const d = real.slice(1).map((x) => x - real[0]);
      return { at, snd, lamp, err: d.reduce((a, x, i) => a + Math.abs(x - at[i + 1]), 0) / d.length };
    });
    const good = (l) => l.length === v.at.length && l.every((x, i) => Math.abs(x - v.at[i]) <= 25);
    ok(`1 ${n + 1}回目: お手本の音が、お手本どおりの間隔で鳴る（ずれ 25ms まで）`, good(v.snd), v);
    ok(`2 ${n + 1}回目: 光も同じ間隔で光る`, good(v.lamp), v);
    ok(`前提: ${n + 1}回目の結果が出る`, await waitFor(host, (n) => window.__s.phase === 'shown' && window.__s.q === n, n, 15000));
    const r = await q(host, (p) => ({ err: window.__s.errs[p], text: document.querySelector('#board .cc-log').textContent }), me);
    if (n === 0) await shot(host, 'rhythm-shown');
    ok(`3 ${n + 1}回目: 出たずれが、実際にたたいたずれと合う（差 6ms まで）`, Math.abs(r.err - v.err) <= 6 && /ずれ ±0\.\d+秒/.test(r.text), { r, err: v.err });
    out.push({ beats: v.at.length, off: Math.max(...v.snd.map((x, i) => Math.abs(x - v.at[i]))), err: r.err });
  }
  return out;
}

/* ---------- CPU だけになったら早送り ---------- */
async function ffOne(ctx, id) {
  const { host, ok, sleep, shot, timeLeft, overTime } = ctx;
  await grabState(host, id);
  // 局面が変わった時刻と、自分がまだ打つことがあるか（あとで見る）を書き留める
  await q(host, () => { window.__hist = []; const G = window.__G, r0 = G.render; let was = ''; G.render = function (root, s, o) { const k = JSON.stringify(s); if (root?.isConnected && k !== was) { was = k; window.__hist.push({ t: performance.now(), mine: o?.me >= 0 && G.canAct(s, o.me), over: !!G.result(s) }); } return r0.apply(this, arguments); }; });
  // 大富豪は、配る札を1人7枚に減らして1局を短くする（手の間は変わらない）
  if (id === 'daifugo') await q(host, () => { const G = window.__G, i0 = G.init; G.init = function () { const s = i0.apply(this, arguments); s.hands = s.hands.map((h) => h.slice(0, 7)); return s; }; });
  await startGame(ctx);
  await waitFor(host, () => !!window.__o, null, 15000);
  let games = 0;
  while (timeLeft() > 60000) {
    games++;
    while (timeLeft() > 40000 && !(await q(host, () => !!window.__G.result(window.__s)))) { await autoMove(host); await sleep(120); }
    const h = await q(host, () => window.__hist.splice(0));
    const last = h.findLastIndex((x) => x.mine), end = h.findIndex((x, i) => i > last && x.over);
    // 自分の最後の手が当たった局面（last + 1）のあとの間
    const rest = h.slice(last + 1, end < 0 ? undefined : end + 1), gaps = rest.slice(1).map((x, i) => Math.round(x.t - rest[i].t)), mid = (l) => l.slice().sort((a, b) => a - b)[Math.floor(l.length / 2)];
    const early = h.slice(0, last), eg = early.slice(1).map((x, i) => [Math.round(x.t - early[i].t), early[i].mine]).filter((x) => !x[1]).map((x) => x[0]);
    if (gaps.length >= 5) {
      await shot(host, `ff-${id}`);
      ok('前提: 自分がいる間の CPU の手の間は、0.4秒より長い', mid(eg) > 400, { mid: mid(eg), eg: eg.slice(0, 20) });
      ok('1 自分が上がったあとは、CPU の手の間が0.35秒より短い（まん中の値）', mid(gaps) < 350, { mid: mid(gaps), gaps });
      return { games, before: mid(eg), after: mid(gaps), n: gaps.length };
    }
    await sleep(2500);
    await host.locator('button:visible', { hasText: 'もう一回' }).first().click();
    await waitFor(host, () => !window.__G.result(window.__s), null, 15000);
  }
  overTime(`CPU だけが5手以上残る対局が出るまで（${games}局）`);
  return { games };
}

/* ---------- 幅375の3つ ---------- */
async function habaAmida(ctx) {
  const { host, ok, sleep, shot, timeLeft } = ctx;
  await grabState(host, 'amida');
  await startGame(ctx);
  await waitFor(host, () => !!window.__o, null, 15000);
  await sleep(3000);
  const bad = [], seen = {}, small = [];
  while (timeLeft() > 25000) {
    const v = await q(host, () => ({ ph: window.__s.phase, r: window.__s.round, can: document.querySelectorAll('#board .am-hit').length, over: !!window.__G.result(window.__s) }));
    const f = await fits(host);
    if (!f.ok) bad.push([v, f]);
    const k = `${v.ph}${v.can ? '-自分' : ''}`;
    if (!seen[k]) { seen[k] = 1; await sleep(v.ph === 'shown' ? 2500 : 0); await shot(host, `amida-${k}`); }
    if (v.over) break;
    if (v.can) { // 線を引く所を、画面を押して引く
      const hits = await host.locator('#board .am-hit').all(), h = hits[Math.floor(hits.length * 0.4)], b = await h.boundingBox();
      small.push([Math.round(b.width), Math.round(b.height)]);
      await h.click();
    }
    await sleep(400);
  }
  ok('1 3回戦の終わりまで、画面を押して遊べる', await q(host, () => !!window.__G.result(window.__s)), await q(host, () => window.__s.phase));
  ok('2 ずっと横にはみ出さない', !bad.length, bad.slice(0, 3));
  ok('3 線を引く所が、横44px・縦20px 以上ある', small.length > 5 && small.every(([w, h]) => w >= 44 && h >= 20), small.slice(0, 4));
  return { small: small[0], seen: Object.keys(seen) };
}

async function habaNarabe(ctx) {
  const { host, ok, sleep, shot, timeLeft } = ctx;
  await grabState(host, 'narabe');
  // CPU は1.5秒で、奇数の問題は正解・偶数の問題はパスする（待ち時間を縮める。ほかの人が正解したときの行も出る）
  await q(host, async () => { const { since } = await import(new URL('js/games/party.js', location.href).href), { NARABE } = await import(new URL('js/games/narabe-data.js', location.href).href); window.__G.cpu = (s, p) => { if (s.phase !== 'open' || s.solved[p] !== null || s.passed[p]) return null; const t = since(`narabe:${s.seed}:${s.q}`); return t < 1500 ? null : s.q % 2 ? { t: 'pass', q: s.q } : { t: 'ok', q: s.q, w: NARABE[s.qs[s.q].i][0], ms: Math.round(t) }; }; });
  await startGame(ctx);
  await waitFor(host, () => !!window.__o, null, 15000);
  const me = await seatOf(host), bad = [], tiles = [];
  let solved = 0;
  while (timeLeft() > 25000) {
    const v = await q(host, async () => { const { NARABE } = await import(new URL('js/games/narabe-data.js', location.href).href); const s = window.__s; return { ph: s.phase, q: s.q, done: s.solved[window.__o.me] !== null, over: !!window.__G.result(s), word: s.q >= 0 && s.q < s.qs.length ? NARABE[s.qs[s.q].i][0] : null }; });
    if (v.over) break;
    if (v.ph === 'open' && !v.done) {
      const f = await fits(host, ['#board .nb-pool']);
      if (!f.ok) bad.push([v, f]);
      const btns = host.locator('#board .nb-pool button');
      // 正しい順に、下の札を画面で押す
      for (const ch of [...v.word]) {
        const list = await btns.evaluateAll((l) => l.map((e) => [e.textContent, e.disabled, Math.round(Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))]));
        const i = list.findIndex(([t, off]) => t === ch && !off);
        if (i < 0) break;
        if (list[i][2] > 0) tiles.push(list[i][2]); // 0 は、測る間に札が作り直された分
        await btns.nth(i).click({ timeout: 2000 }).catch(() => {});
        await sleep(60);
      }
      if (v.q === 0 || [...v.word].length >= 6) await shot(host, `narabe-${v.q}-${[...v.word].length}字`);
      if (await waitFor(host, ([p, n]) => window.__s.q !== n || window.__s.solved[p] !== null, [me, v.q], 2500)) solved++;
      else await host.locator('#board button', { hasText: 'パス' }).first().click({ timeout: 1000 }).catch(() => {});
    } else if (v.ph === 'shown') { const f = await fits(host); if (!f.ok) bad.push([v, f]); }
    await sleep(300);
  }
  await sleep(2500);
  const f = await fits(host);
  await shot(host, 'narabe-end', { full: true });
  ok('1 10問を最後まで、札を押して解ける', solved === 10 && await q(host, () => !!window.__G.result(window.__s)), solved);
  ok('2 ずっと横にはみ出さず、押す札が画面に入る', !bad.length && f.ok, [bad.slice(0, 3), f]);
  ok('3 押す札が 40px 以上ある', tiles.length > 20 && Math.min(...tiles) >= 40, Math.min(...tiles));
  return { solved, tile: Math.min(...tiles) };
}

async function habaTower(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'tower');
  await startGame(ctx);
  ok('前提: 始まる', await waitFor(host, () => window.__s?.phase === 'play' && !!document.querySelector('.tw-btn'), null, 20000));
  await sleep(300);
  const f0 = await fits(host, ['.tw-canvas', '.tw-btn']);
  // ブロックの位置を式から出して、14段まで狙って落とし、そのあとはずして終える
  const v = await q(host, async () => {
    const { xOf, stack, BASE } = await import(new URL('js/games/tower.js', location.href).href), { since } = await import(new URL('js/games/party.js', location.href).href);
    const key = `tower:${window.__s.seed}`;
    let top = { x: 0, w: BASE }, at = 1000, k = 0;
    const frame = () => new Promise((r) => requestAnimationFrame(r)), press = () => document.querySelector('.tw-btn').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    while (k < 14) { const t = since(key); if (t >= at + 200 && Math.abs(xOf(k, t - at) - top.x) < 0.02) { const t1 = since(key); press(); top = stack(top.x, top.w, xOf(k, t1 - at)) ?? top; at = t1 + 350; k++; } await frame(); }
    return { k, note: document.querySelector('.tw-canvas').closest('.kj-wrap').querySelector('.cc-log').textContent };
  });
  await sleep(300);
  await shot(host, 'tower-14');
  const f1 = await fits(host, ['.tw-canvas', '.tw-btn']);
  ok('1 押して14段まで積める', /^14段/.test(v.note), v);
  ok('2 はみ出さず、絵と「落とす！」が画面に入る（始め・14段）', f0.ok && f1.ok, [f0, f1]);
  for (let i = 0; i < 30 && !(await q(host, () => /おしまい/.test(document.querySelector('.tw-canvas')?.closest('.kj-wrap').querySelector('.cc-log').textContent ?? 'おしまい'))); i++) { await host.click('.tw-btn', { timeout: 1500 }).catch(() => {}); await sleep(430); }
  ok('3 決着する', await waitFor(host, () => !!window.__G.result(window.__s), null, 60000));
  await sleep(2500);
  const f2 = await fits(host);
  await shot(host, 'tower-end');
  ok('4 結果の画面も横にはみ出さない', f2.ok, f2);
  return v;
}

/* ---------- スペル打ち ---------- */
async function eitangoSpell(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'eitango');
  await q(host, () => { window.__G.cpu = (s, p) => (s.phase === 'open' && s.solved[p] === null && !s.passed[p] ? { t: 'pass', q: s.q } : null); }); // CPU はすぐパスする（待ち時間を縮める）
  await startGame(ctx);
  await waitFor(host, () => !!window.__o, null, 15000);
  const me = await seatOf(host), marks = [], bad = [];
  const type = async (w) => { await host.click('.kj-form input'); await host.keyboard.type(w, { delay: 35 }); await host.keyboard.press('Enter'); };
  for (let n = 0; n < 10; n++) {
    if (!ok(`前提: ${n + 1}問目が出る`, await waitFor(host, (n) => window.__s.phase === 'open' && window.__s.q === n && !!document.querySelector('.kj-form input'), n, 30000))) return marks;
    const w = await q(host, (n) => ({ words: window.__s.qs[n][0], mean: window.__s.qs[n][1], card: document.querySelector('.et-word').textContent, hint: document.querySelector('.et-blanks').textContent, focus: document.activeElement?.tagName }), n);
    const f = await fits(host, ['.kj-form input', '.kj-form button']);
    if (!f.ok) bad.push([n, f]);
    const solved = () => waitFor(host, ([p, n]) => (window.__s.q === n && window.__s.solved[p] !== null) || window.__s.log[n]?.solved?.[p] != null, [me, n], 3000);
    const word = w.words[0];
    if (n === 0) {
      ok('1 意味が大きく出て、つづりの文字数が見える', w.card === w.mean && w.hint.includes(`（${[...word].length}文字）`) && !/[a-z]/i.test(w.hint), w);
      ok('2 入力の欄に、はじめから打てる', w.focus === 'INPUT', w.focus);
      await shot(host, 'eitango-q');
      await type(word); marks.push(await solved());
      ok('3 1文字ずつ打って Enter で正解になる', marks[0], await q(host, () => document.querySelector('#board .cc-log').textContent));
    } else if (n === 1) {
      await type(word + 'x'); await sleep(900);
      ok('4 まちがえると「ちがいます」と出て、欄が空になって打ち直せる', await q(host, () => /はちがいます/.test(document.querySelector('#board .cc-log').textContent) && document.querySelector('.kj-form input')?.value === ''), await q(host, () => document.querySelector('#board .cc-log').textContent));
      await type(word.toUpperCase()); marks.push(await solved());
      ok('5 大文字で打っても正解になる', marks[1]);
    } else if (n === 2) {
      await host.locator('#board button', { hasText: 'パス' }).first().click(); marks.push(false);
    } else if (n === 3) {
      // 打たずに待って、ヒントの出た時刻を書き留める（15秒の2割 = 3秒・5割 = 7.5秒）
      const t = await q(host, async () => { const { since } = await import(new URL('js/games/party.js', location.href).href); const s = window.__s, key = `eitango:${s.seed}:${s.q}`, out = []; let was = null; while (since(key) < 9000 && document.querySelector('.et-blanks')) { const h = document.querySelector('.et-blanks').textContent, c = (h.replace(/（.*/, '').match(/[a-z]/gi) ?? []).length; if (c !== was) { was = c; out.push([c, Math.round(since(key)), h]); } await new Promise((r) => setTimeout(r, 40)); } return out; });
      const len = [...word].length;
      ok('6 1文字目が3秒、2文字目（3文字以上の単語）が7.5秒で出る', t[0][0] === 0 && Math.abs(t[1]?.[1] - 3000) < 250 && (len < 3 || Math.abs(t[2]?.[1] - 7500) < 250), { t, word });
      ok('7 時間切れになると、欄が押せなくなって答えが出る', await waitFor(host, () => window.__s.phase === 'shown' && /^答え: /.test(document.querySelector('.kj-answer')?.textContent ?? ''), null, 20000));
      await shot(host, 'eitango-shown');
      marks.push(false);
    } else { await type(word); marks.push(await solved()); }
  }
  ok('前提: 最後まで進む', await waitFor(host, () => !!window.__G.result(window.__s), null, 30000));
  await sleep(2500);
  const r = await q(host, () => ({ n: document.querySelectorAll('.et-review li').length, sum: document.querySelector('.et-review summary')?.textContent, marks: [...document.querySelectorAll('.et-review .kj-rv-mark')].map((e) => e.textContent), words: [...document.querySelectorAll('.et-review .kj-rv-word')].map((e) => e.textContent), want: window.__s.qs.map((x) => x[0][0]) }));
  await shot(host, 'eitango-end', { full: true });
  const f = await fits(host);
  ok('8 ふりかえりに10問が並び、正解の印と数が合う', r.n === 10 && r.marks.map((m) => m === '⭕').join() === marks.join() && r.sum.includes(`正解 ${marks.filter(Boolean).length}問`) && r.words.every((w, i) => w.includes(r.want[i])), { r, marks });
  ok('9 ずっと横にはみ出さず、入力の欄が画面に入る', !bad.length && f.ok, [bad.slice(0, 2), f]);
  return { marks, sum: r.sum };
}
