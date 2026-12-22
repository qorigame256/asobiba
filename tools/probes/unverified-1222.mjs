// docs/未確認のもの.md の「2026-12-15 の Codex の点検の直しのうち、画面の中の動き」の残り全部を、画面に出さないブラウザで場面を作って確かめる（2026-12-22。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1222.mjs [名前 …]
//   keshi-ring   … 消しゴム落とし: 決着のスローを流し終えたら、決めた人（残った人）の消しゴムの位置に金の輪が出る
//                  （回は残りが1つ以下で終わるので、決めた人が机に残っていれば必ず最後に残った人と同じ。2人で見れば足りる）
//   keshi-resend … 消しゴム落とし: ホストに届かなかったゲストのはじきが、ホストの一覧に合わせて消えたあと送り直されて届く（resend）
//   keshi-aim    … 順番にはじく（3人）: 引いたまま止めても、見ている人の矢印が消えない（AIM_KEEP_MS）・前の番の人の狙いが遅れて届いても消えない（onStream の人ごとの覚え）
//   slot-tap     … スロットカー: 描き替えの間に押して離しても、押した・離したの2回が局面に入る（pointerdown の noteHold）
//   slot-reload  … スロットカー: ホストに届かなかった手を覚えたまま読み込み直し、ホストの一覧に合わせて数が戻っても、押せばまた走れる（sendHold の数え直し）
//   slot-timeout … スロットカー: 時間切れの決着で、1位の車に金の輪・ほかの車に「あと◯周」・1位の大きな字が「時間切れ！ 1位」（draw の終わりの drawEndMarks）
//   suna-stream  … 砂山崩し: 短く押して離すのを続けても、様子の送りの間が 0.2秒より詰まらない（sendLate。2026-12-22 にこの台本で、離したときの予約が次のなぞりの送りのすぐあとに重なるのを見つけて直した）・短い古い様子が後から届いても戻らない（onStream）
//   suna-tilt    … 砂山崩し: 1°に満たない（丸めると1°になる）傾きでは角度の字を出さず、1°以上なら出す（drawTilt の前の比べ）
//   kabu-resend  … 株トレーダー: ホストに届かなかったゲストの「買う」が、ホストの一覧で消えたあと送り直されて届く
//   meiro-late   … 迷路（近道の鍵）: 先に拾ったゲストの手がホストに届かず、後から拾ったホストが持ち主になっても、送り直してゲストが持ち主になる（keyLost）
//   meiro-door   … 迷路（近道の鍵）: 扉を通ってゴールを送ったあとで鍵を取られたら、扉の前へ戻り、そこから歩いてゴールできる（loc.sent を戻す）
// 届かない手は、受け取る画面の JSON.parse を包んで作る（net.js の message は JSON.parse の答えが空なら捨てる。armNet）。
// canvas の輪と字は、描く命令（arc・fillText）を包んで書き留める（armCanvas）。
// 壊す確認の計画は tools/break-plans/unverified-1222.json。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const g1 = ['--guests', '1'];
export const checks = {
  'keshi-ring': { game: 'keshigomu', args: [...g1, '--rule', 'rounds=3'], max: 300 },
  'keshi-resend': { game: 'keshigomu', args: g1, max: 240 },
  'keshi-aim': { game: 'keshigomu', args: ['--guests', '2', '--rule', 'turn=on'], max: 240 },
  'slot-tap': { game: 'slotcar', args: g1, max: 240 },
  'slot-reload': { game: 'slotcar', args: g1, max: 240 },
  'slot-timeout': { game: 'slotcar', args: [...g1, '--rule', 'laps=3'], max: 300 },
  'suna-stream': { game: 'sunayama', args: g1, max: 240 },
  'suna-tilt': { game: 'sunayama', args: g1, max: 240 },
  'kabu-resend': { game: 'kabu', args: g1, max: 240 },
  'meiro-late': { game: 'meiro', args: [...g1, '--rule', 'key=true'], max: 240 },
  'meiro-door': { game: 'meiro', args: [...g1, '--rule', 'key=true'], max: 240 },
};
export default kit({
  'keshi-ring': keshiRing, 'keshi-resend': keshiResend, 'keshi-aim': keshiAim, 'slot-tap': slotTap, 'slot-reload': slotReload, 'slot-timeout': slotTimeout,
  'suna-stream': sunaStream, 'suna-tilt': sunaTilt, 'kabu-resend': kabuResend, 'meiro-late': meiroLate, 'meiro-door': meiroDoor,
});

/* ---------- 部品 ---------- */
// 受け取りを包む: window.__drop(msg) が true なら届かなかったことにする。送りっぱなしの様子は window.__streams に残す
const armNet = (p) => q(p, () => {
  const jp = JSON.parse;
  window.__drop = null;
  window.__dropped = 0;
  window.__streams = [];
  JSON.parse = function (...a) {
    const v = jp.apply(this, a);
    if (!v || typeof v !== 'object' || typeof v.from !== 'string' || typeof v.type !== 'string') return v;
    if (window.__drop?.(v)) { window.__dropped++; return null; }
    if (v.type === 'stream') window.__streams.push({ at: performance.now(), from: v.from, d: v.d });
    return v;
  };
});
// ある席の手が入った一覧を、受け取った画面で捨てる（kinds: 手の t。null なら全部の手）
const dropMoves = (p, seat, kinds, hello = false) => q(p, ({ seat, kinds, hello }) => {
  window.__drop = (v) => (v.type === 'move' && v.moves?.some((m) => m.p === seat && kinds.includes(m.t))) || (hello && v.type === 'hello');
}, { seat, kinds, hello });
const undrop = (p) => q(p, () => { window.__drop = null; });
// canvas の輪（arc）と字（fillText）を、色と位置つきで直近の分だけ書き留める
const armCanvas = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype;
  window.__cv = [];
  const put = (x) => { window.__cv.push({ at: performance.now(), ...x }); if (window.__cv.length > 6000) window.__cv.splice(0, 3000); };
  const arc = P.arc, stroke = P.stroke, text = P.fillText, begin = P.beginPath;
  let last = null;
  P.beginPath = function (...a) { last = null; return begin.apply(this, a); };
  P.arc = function (...a) { last = { x: a[0], y: a[1], r: a[2] }; return arc.apply(this, a); };
  P.stroke = function (...a) { if (last) put({ k: 'ring', ...last, col: this.strokeStyle }); return stroke.apply(this, a); };
  P.fillText = function (...a) { put({ k: 'text', t: String(a[0]), x: a[1], y: a[2] }); return text.apply(this, a); };
});
// 描いた局面の値を順に書き留める（消えてすぐ送り直すと、間をあけて見る形では消えた瞬間を取りこぼすため）。get は局面から値を取り出す関数の中身
const armSeen = (p, get) => q(p, (get) => {
  const f = new Function('s', `return ${get}`), G = window.__G, r = G.render;
  window.__seen = [];
  G.render = function (root, s, o) { const v = f(s); if (window.__seen.at(-1) !== v) window.__seen.push(v); return r.apply(this, arguments); };
}, get);
const seatOf = (p) => q(p, () => window.__o.me);
const prep = async (pages, id, cv = false) => { for (const p of pages) { await armNet(p); if (cv) await armCanvas(p); await grabState(p, id); } };
const mod = (id) => `js/games/${id}.js`;
const peek = (p, id) => q(p, async (m) => (await import(new URL(m, location.href).href)).peekUi(), mod(id));
const until = async (fn, ms, every = 100) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, every)); } };

/* ---------- 消しゴム落とし ---------- */
async function keshiRing(ctx) {
  const { pages, ok, shot, timeLeft, overTime } = ctx;
  await prep(pages, 'keshigomu', true);
  await startGame(ctx);
  let seen = null;
  while (!seen && timeLeft() > 0) {
    for (const p of pages) {
      await q(p, () => {
        const s = window.__s, o = window.__o, G = window.__G;
        if (!s || !G.canAct(s, o.me) || performance.now() - (window.__shotAt ?? 0) < 900) return;
        const m = G.cpu(s, o.me);
        if (m) { window.__shotAt = performance.now(); o.onMove(m); }
      });
    }
    const v = await peek(pages[0], 'keshigomu');
    if (v?.rep?.done && v.phase === 'show') seen = v;
    if (await q(pages[0], () => window.__s?.phase === 'end')) break;
    await ctx.sleep(100);
  }
  if (!seen) { overTime('スローの流れる決着まで'); return null; }
  await ctx.sleep(500); // 輪が縮み終わる（0.3秒）
  const res = await q(pages[0], () => {
    const s = window.__s, w = document.querySelector('#board canvas').getBoundingClientRect().width;
    const k = w / 1120;
    const t = performance.now();
    const rings = window.__cv.filter((x) => x.k === 'ring' && x.col === '#ffd34d' && t - x.at < 150).map((x) => ({ x: x.x / k - 60, y: x.y / k - 60, r: x.r / k }));
    // 輪の所にある名前（名前は消しゴムのまん中の 57 下。届くのが遅れたはじきの直しで、描いた位置は局面の位置とずれることがあるので、描いた名前と比べる）
    const c = rings.at(-1);
    const names = c ? [...new Set(window.__cv.filter((x) => x.k === 'text' && t - x.at < 150 && Math.abs(x.x / k - 60 - c.x) < 3 && Math.abs(x.y / k - 60 - c.y - 57) < 3).map((x) => x.t))] : [];
    return { rings: rings.slice(-1), names, me: window.__o.me, all: window.__o.names, place: s.place, e: s.e.map((e) => ({ x: e.x, y: e.y, alive: e.alive })), phase: s.phase };
  });
  await shot(pages[0], 'keshi-ring');
  const win = res.place?.indexOf(1);
  const e = res.e[win];
  const who = win === res.me ? 'あなた' : String(res.all[win]);
  ok('前提: 1人だけ机に残った回', res.e.filter((x) => x.alive).length === 1 && e.alive, res);
  ok('1 スローを流し終えると、残った人（決めた人）の消しゴムの所に金の輪が出る', res.names.length === 1 && res.names[0] === who, { who, ...res });
  return { who, win };
}

async function keshiResend(ctx) {
  const { host, guests: [g], ok, pages } = ctx;
  await prep(pages, 'keshigomu');
  await startGame(ctx);
  ok('前提: 回が始まる', await waitFor(g, () => window.__s?.phase === 'play', null, 15000));
  const seat = await seatOf(g);
  await dropMoves(host, seat, ['f']);
  // 弱くはじく（落ちないように）
  const box = await g.locator('#board canvas').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await g.mouse.move(cx, cy);
  await g.mouse.down();
  await g.mouse.move(cx + 25, cy, { steps: 4 });
  await g.mouse.up();
  ok('前提: はじいた手が、ゲストの自分の局面に入る', await waitFor(g, (p) => window.__s.e[p].f === 1, seat, 3000));
  const gone = await waitFor(g, (p) => window.__s.e[p].f === 0, seat, 8000);
  ok('前提: ホストに届かず、ホストの一覧に合わせてゲストの局面から消える', gone && (await q(host, () => window.__dropped)) > 0, { gone, dropped: await q(host, () => window.__dropped) });
  await undrop(host);
  const back = await waitFor(host, (p) => window.__s.e[p].f >= 1, seat, 5000);
  ok('1 送り直して、ホストの局面に入る', back, await peek(g, 'keshigomu'));
  return { seat };
}

async function keshiAim(ctx) {
  const { pages, ok, sleep, shot } = ctx;
  await prep(pages, 'keshigomu');
  await startGame(ctx);
  ok('前提: 回が始まる', await waitFor(pages[0], () => window.__s?.phase === 'play', null, 15000));
  await sleep(400);
  const seats = await Promise.all(pages.map(seatOf));
  const pageOf = (seat) => pages[seats.indexOf(seat)];
  const hold = async (p) => { // 引いたまま止める
    const b = await p.locator('#board canvas').boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + 18, y + 8, { steps: 3 });
  };
  const aimer1 = await q(pages[0], () => window.__s.cur);
  const p1 = pageOf(aimer1);
  await hold(p1);
  const other = pages.find((p) => p !== p1);
  const got = await until(async () => (await peek(other, 'keshigomu')).aim, 4000);
  ok('前提: 見ている人に矢印が出る', !!got && got.p === aimer1, got);
  const a = [];
  for (let i = 0; i < 20; i++) { a.push(!!(await peek(other, 'keshigomu')).aim); await sleep(200); }
  ok('1 引いたまま4秒止めても、矢印が出たまま', a.every(Boolean), a);
  await p1.mouse.up();
  const next = await until(async () => { const v = await peek(pages[0], 'keshigomu'); return v.aimP !== null && v.aimP !== aimer1 ? v.aimP : null; }, 15000);
  ok('前提: 次の人の番になる', next !== null, next);
  if (next === null) return null;
  const p2 = pageOf(next);
  const viewer = pages.find((p) => p !== p1 && p !== p2);
  await hold(p2);
  const got2 = await until(async () => { const v = (await peek(viewer, 'keshigomu')).aim; return v?.p === next ? v : null; }, 5000);
  ok('前提: 次の人の矢印が、3人目の画面に出る', !!got2, got2);
  // 前の番の人が送った最後の狙いを、届いたことにする（遅れて届いた形）
  const late = await q(viewer, async ({ aimer1, m }) => {
    const { peekUi } = await import(new URL(m, location.href).href);
    const s = window.__s;
    const old = window.__streams.map((x) => x.d).filter((d) => d?.sh !== undefined && d.sh < s.shot).at(-1);
    if (!old) return { old: null };
    window.__G.onStream(old, aimer1);
    const out = [];
    for (let i = 0; i < 6; i++) { await new Promise((r) => requestAnimationFrame(r)); const v = peekUi(); out.push(v.aim?.p ?? null); }
    return { old, out };
  }, { aimer1, m: mod('keshigomu') });
  ok('前提: 前の番の人の古い狙いを受け取ってあった', !!late.old, late);
  ok('2 前の番の人の狙いが遅れて届いても、いまの人の矢印は消えない', late.out?.every((x) => x === next), late);
  await shot(viewer, 'keshi-aim');
  await p2.mouse.up();
  return { aimer1, next };
}

/* ---------- スロットカー ---------- */
const padDown = (p, id = 1) => q(p, (id) => document.querySelector('#board canvas').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: id })), id);
const padUp = (p, id = 1) => q(p, (id) => document.querySelector('#board canvas').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: id })), id);
const slotPlay = (p) => waitFor(p, () => window.__s?.phase === 'play', null, 20000);

async function slotTap(ctx) {
  const { host, guests: [g], ok, sleep, pages } = ctx;
  await prep(pages, 'slotcar');
  await startGame(ctx);
  ok('前提: レースが始まる', await slotPlay(g));
  await sleep(800);
  const seat = await seatOf(g);
  const f0 = await q(g, (p) => window.__s.c[p].f, seat);
  await q(g, () => { // 同じ描き替えの間に、押して離す
    const c = document.querySelector('#board canvas');
    for (const t of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1 }));
  });
  const both = await waitFor(host, ({ seat, f }) => window.__s.c[seat].f === f, { seat, f: f0 + 2 }, 5000);
  ok('1 描き替えの間に押して離しても、押した・離したの2回がホストの局面に入る', both, { f0, host: await q(host, (p) => window.__s.c[p].f, seat) });
  return { f0 };
}

async function slotReload(ctx) {
  const { host, guests: [g], ok, sleep, pages, code } = ctx;
  await prep(pages, 'slotcar');
  await startGame(ctx);
  ok('前提: レースが始まる', await slotPlay(g));
  await sleep(500);
  const seat = await seatOf(g);
  const f0 = await q(host, (p) => window.__s.c[p].f, seat);
  await dropMoves(host, seat, ['th'], true);
  await q(host, (f0) => { window.__f0 = f0; }, f0);
  await padDown(g); await sleep(120); await padUp(g);
  // ホストの次の「時計を進める」手に合わせて消える前に、覚えて（sessionStorage）読み込み直す
  const mem = await waitFor(g, ({ code, seat }) => (sessionStorage.getItem('bg2-room-' + code) ?? '').includes('"t":"th"') && window.__s.c[seat].f > 0, { code, seat }, 3000);
  ok('前提: 押した・離したを、この端末の部屋の覚えに入れた', mem);
  await g.reload();
  await g.waitForSelector('#board canvas', { timeout: 15000 });
  await grabState(g, 'slotcar');
  const p0 = await peek(g, 'slotcar');
  ok('前提: 読み込み直した画面は、覚えの数から数え始める', p0?.tg?.base > f0, { p0, f0 });
  const back = await until(async () => { const v = await peek(g, 'slotcar'); return v?.cars[seat].f === f0 ? v : null; }, 12000);
  ok('前提: ホストの一覧に合わせて、局面の数が覚えより前へ戻る', !!back, await peek(g, 'slotcar'));
  await undrop(host);
  await sleep(300);
  await padDown(g);
  const went = await waitFor(host, ({ seat, f0 }) => window.__s.c[seat].f > f0, { seat, f0 }, 5000);
  ok('1 数が戻ったあとも、押せばホストの局面に入る', went, { tg: (await peek(g, 'slotcar')).tg });
  await sleep(1200);
  const v = await peek(g, 'slotcar');
  ok('2 自分の画面の車も走り出す', v.cars[seat].v > 1 || v.cars[seat].off > 0, v.cars[seat]);
  await padUp(g);
  return { f0, p0 };
}

async function slotTimeout(ctx) {
  const { host, guests: [g], ok, sleep, pages, shot } = ctx;
  await prep(pages, 'slotcar', true);
  await startGame(ctx);
  ok('前提: レースが始まる', await slotPlay(host));
  await sleep(400);
  await padDown(host); await sleep(700); await padUp(host); // ホストだけ少し走る
  const end = await waitFor(host, () => window.__s?.phase === 'end', null, 130000);
  ok('前提: 90秒の時間切れで決着する', end, await q(host, () => ({ t: window.__s.t, ph: window.__s.phase })));
  await waitFor(g, () => window.__s?.phase === 'end', null, 5000);
  await sleep(500);
  const out = [];
  for (const [who, p] of [['ホスト', host], ['ゲスト', g]]) {
    const r = await q(p, () => {
      const s = window.__s, k = document.querySelector('#board canvas').getBoundingClientRect().width;
      const done = s.c.some((c) => c.d >= s.laps * 1 && c.d > 20000);
      window.__cv = [];
      window.dispatchEvent(new Event('resize')); // 決着のあとは止まっているので、描き直させて書き留める
      return { done, k, d: s.c.map((c) => c.d), rings: window.__cv.filter((x) => x.k === 'ring' && x.col === '#ffd54a').length, texts: [...new Set(window.__cv.filter((x) => x.k === 'text' && /^あと/.test(x.t)).map((x) => x.t))], big: [...new Set(window.__cv.filter((x) => x.k === 'text' && /ゴール|時間切れ|位でおわり/.test(x.t)).map((x) => x.t))] };
    });
    out.push(r);
    ok(`1 ${who}の画面: 1位の車に金の輪が1つ`, r.rings === 1, r);
    ok(`2 ${who}の画面: もう1台に「あと◯周」`, r.texts.length === 1 && /^あと[\d.]+周$/.test(r.texts[0]), r);
    ok(`3 ${who}の画面の大きな字が「ゴール」と言わない（${who === 'ホスト' ? '時間切れ！ 1位' : '2位でおわり'}）`, r.big.length === 1 && r.big[0] === (who === 'ホスト' ? '時間切れ！ 1位' : '2位でおわり'), r);
  }
  await shot(host, 'slot-timeout');
  return out;
}

/* ---------- 砂山崩し ---------- */
const sunaSides = async ({ host, guests: [g], ok, sleep }) => {
  const mine = await waitFor(host, () => window.__s && window.__o?.canMove && window.__s.turn === window.__o.me, null, 6000);
  await sleep(2500); // 席の紹介の演出
  ok('前提: 番の人が決まる', await q(mine ? host : g, () => window.__s.turn === window.__o.me && window.__o.canMove));
  return mine ? [host, g] : [g, host];
};
async function sunaStream(ctx) {
  const { ok, sleep, pages } = ctx;
  await prep(pages, 'sunayama');
  await startGame(ctx);
  const [digr, view] = await sunaSides(ctx);
  // 送る側の画面で、送った時刻を書き留める
  await q(digr, () => {
    window.__sent = [];
    const js = JSON.stringify;
    JSON.stringify = function (v, ...a) { if (v?.type === 'stream' && v.d?.d !== undefined) window.__sent.push({ at: performance.now(), d: v.d }); return js.call(this, v, ...a); };
  });
  const box = await digr.locator('#board canvas').boundingBox();
  const X = (f) => box.x + box.width * f, Y = (f) => box.y + box.height * f;
  // 砂の無い角（左下）で、短く押して離すのを 40ms おきに続ける（下限に届かないので手にならない）
  for (let i = 0; i < 60; i++) {
    await digr.mouse.move(X(0.02 + 0.005 * (i % 20)), Y(0.92));
    await digr.mouse.down();
    await digr.mouse.move(X(0.03 + 0.005 * (i % 20)), Y(0.94));
    await digr.mouse.up();
    await sleep(40);
  }
  await sleep(500);
  const sent = await q(digr, () => window.__sent);
  const gaps = sent.slice(1).map((x, i) => Math.round(x.at - sent[i].at));
  ok('前提: 様子を5回より多く送った', sent.length > 5, sent.length);
  ok('1 短く押して離すのを続けても、送りの間が 0.2秒より詰まらない', gaps.every((x) => x >= 190), gaps);
  const reach = await until(async () => { const n = (await peek(view, 'sunayama')).ghostN; return n > 0 && (await q(view, (d) => window.__streams.at(-1)?.d.d === d, sent.at(-1).d.d)) ? n : null; }, 5000);
  ok('2 最後に離したところまでが、見ている人に届く', !!reach, { reach, n: sent.length });
  const late = await q(view, async (m) => {
    const { peekUi } = await import(new URL(m, location.href).href);
    const st = window.__streams.filter((x) => x.d?.d !== undefined);
    const a = peekUi().ghostN;
    window.__G.onStream(st[0].d, window.__s.turn);
    return { a, b: peekUi().ghostN, first: st[0].d.d.length, last: st.at(-1).d.d.length };
  }, mod('sunayama'));
  ok('前提: 最初の様子は最後の様子より短い', late.first < late.last, late);
  ok('3 短い古い様子が後から届いても、見ている山が戻らない', late.a > 0 && late.b === late.a, late);
  return { gaps, late };
}

// すくったあとの傾きの差（度。丸める前）が、ほしい幅に入るすくい方を CPU の打ち方の中から探して打つ
async function sunaTilt(ctx) {
  const { ok, pages, sleep, shot, timeLeft } = ctx;
  await prep(pages, 'sunayama', true);
  await startGame(ctx);
  await sunaSides(ctx);
  const seen = {};
  const wants = { small: [0.55, 0.95], big: [1.05, 40] };
  for (let turn = 0; turn < 8 && timeLeft() > 20000 && (!seen.small || !seen.big); turn++) {
    const turnSeat = await q(pages[0], () => window.__s.turn);
    const p = (await Promise.all(pages.map(seatOf))).indexOf(turnSeat);
    const page = pages[p];
    await waitFor(page, () => window.__o.canMove && window.__s.turn === window.__o.me, null, 5000);
    const need = !seen.small ? 'small' : 'big';
    const hit = await q(page, async ({ m, lo, hi }) => {
      const M = await import(new URL(m, location.href).href);
      const s = window.__s;
      const th = (h) => (0.5 * M.danger(M.support(h, s.hb), s.s0) ** 1.5 * 180) / Math.PI;
      let any = null;
      for (let i = 0; i < 400; i++) {
        const mv = M.cpuMove(s);
        const n = mv && M.default.apply(s, { ...mv, p: s.turn });
        if (!n || n.phase === 'end') continue;
        const raw = th(n.h) - th(s.h);
        any = mv;
        if (Math.abs(raw) >= lo && Math.abs(raw) < hi) { window.__o.onMove(mv); return { raw, k: n.k }; }
        if (i % 20 === 19) await new Promise((r) => setTimeout(r));
      }
      if (any) window.__o.onMove(any);
      return { raw: null, k: s.k + 1 };
    }, { m: mod('sunayama'), lo: wants[need][0], hi: wants[need][1] });
    for (const x of pages) await waitFor(x, (k) => window.__s.k >= k, hit.k, 6000);
    await sleep(3000); // なぞりの流し直しが終わるまで
    if (hit.raw === null) continue;
    const texts = await Promise.all(pages.map((x) => q(x, () => { const t = performance.now(); return [...new Set(window.__cv.filter((c) => c.k === 'text' && /°$/.test(c.t) && t - c.at < 400).map((c) => c.t))]; })));
    const tk = await Promise.all(pages.map((x) => peek(x, 'sunayama')));
    seen[need] = { raw: Math.round(hit.raw * 100) / 100, texts, rep: tk.map((x) => x.rep), tiltK: tk.map((x) => x.tiltK), k: tk.map((x) => x.k) };
    if (need === 'big') await shot(pages[0], 'suna-tilt-big');
  }
  ok('前提: 0.55°〜0.95° の傾きのすくい方ができた（傾いた分を覚えて、流し直しは終わっている）', !!seen.small && seen.small.rep.every((x) => !x) && seen.small.tiltK.every((x, i) => x === seen.small.k[i]), seen);
  ok('1 1°に満たない傾きでは、角度の字を出さない', !!seen.small && seen.small.texts.every((t) => t.length === 0), seen.small);
  ok('2 比べ: 1°以上の傾きでは、角度の字を出す', !!seen.big && seen.big.texts.every((t) => t.length === 1), seen.big);
  return seen;
}

/* ---------- 株トレーダー ---------- */
async function kabuResend(ctx) {
  const { host, guests: [g], ok, pages, sleep } = ctx;
  await prep(pages, 'kabu');
  await startGame(ctx);
  ok('前提: 取引が始まる', await waitFor(g, () => window.__s?.phase === 'open', null, 15000));
  await sleep(500);
  const seat = await seatOf(g);
  const buy = (p) => q(p, () => {
    const s = window.__s;
    let c = 0;
    for (let i = 1; i < s.px.length; i++) if (s.px[i][0] < s.px[c][0]) c = i;
    document.querySelectorAll('#board .kbu-buy')[c].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  });
  await dropMoves(host, seat, ['buy']);
  await buy(g);
  ok('前提: 買った手が、ゲストの自分の局面に入る', await waitFor(g, (p) => window.__s.cnt[p] === 1, seat, 3000));
  ok('前提: その手はホストに届いていない', await waitFor(host, () => window.__dropped > 0, null, 5000) && (await q(host, (p) => window.__s.cnt[p], seat)) === 0);
  await undrop(host); // 届かないのは最初の1通だけ（送り直しは捨てない）
  await armSeen(g, `s.cnt[${seat}]`);
  await buy(host); // ホストの一覧が別の手で進む → ゲストはホストに合わせ、自分の手が消える
  const gone = await waitFor(g, () => window.__seen.includes(0), null, 5000);
  ok('前提: ホストの一覧に合わせて、ゲストの局面から消える', gone, await q(g, () => window.__seen));
  const back = await waitFor(host, (p) => window.__s.cnt[p] === 1, seat, 5000);
  ok('1 送り直して、ホストの局面に入る', back, await q(host, () => window.__s.cnt));
  await sleep(2500);
  const n = await Promise.all(pages.map((p) => q(p, (x) => window.__s.cnt[x], seat)));
  ok('2 送り直しは1回分だけ（2株にならない）', n.every((x) => x === 1), n);
  return { n };
}

/* ---------- 迷路（近道の鍵） ---------- */
const ARROW = { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight' };
const walkKeys = async (p, seq) => { await q(p, () => document.activeElement?.blur()); for (const d of seq) await p.keyboard.press(ARROW[d]); };
const meiroPlan = (p) => q(p, async () => {
  const { stepOf, keyDoorPath } = await import(new URL('js/games/meiro.js', location.href).href);
  const s = window.__s, n = s.size, mz = s.qs[s.q], { key, door } = s.kd[s.q];
  const way = (from, to) => { const w = Array(n * n).fill(null); w[from] = ''; const qq = [from]; for (let i = 0; i < qq.length; i++) for (const d of 'UDLR') { const t = stepOf(mz, n, qq[i], d); if (t >= 0 && w[t] === null) { w[t] = w[qq[i]] + d; qq.push(t); } } return w[to]; };
  return { q: s.q, toKey: way(0, key), keyToDoor: way(key, door.d), exitToGoal: way(door.e, n * n - 1), doorToGoal: way(door.d, n * n - 1), full: keyDoorPath(mz, n, key, door) };
});
const meiroOpen = async (ctx) => {
  await prep(ctx.pages, 'meiro');
  await startGame(ctx);
  for (const p of ctx.pages) ctx.ok('前提: 1問目が始まる', await waitFor(p, () => window.__s?.phase === 'open' && window.__o?.canMove, null, 20000));
  await ctx.sleep(300);
};

async function meiroLate(ctx) {
  const { host, guests: [g], ok } = ctx;
  await meiroOpen(ctx);
  const plan = await meiroPlan(host);
  const [hs, gs] = [await seatOf(host), await seatOf(g)];
  await dropMoves(host, gs, ['key']);
  await walkKeys(g, plan.toKey);
  ok('前提: ゲストが先に鍵を拾う（自分の画面）', await waitFor(g, (x) => window.__s.holder === x, gs, 3000));
  ok('前提: その手はホストに届いていない', await waitFor(host, () => window.__dropped > 0, null, 5000) && (await q(host, () => window.__s.holder)) === null);
  await undrop(host); // 届かないのは最初の1通だけ（送り直しは捨てない）
  await armSeen(g, 's.holder');
  await armSeen(host, 's.holder');
  await walkKeys(host, plan.toKey);
  ok('前提: 届いていないホストの画面では、後から拾ったホストが持ち主になる', await waitFor(host, (x) => window.__seen.includes(x), hs, 3000));
  ok('前提: ゲストの画面も、いったんホストが持ち主になる', await waitFor(g, (x) => window.__seen.includes(x), hs, 5000));
  const h = await waitFor(host, (x) => window.__s.holder === x, gs, 6000);
  ok('1 送り直して、先に拾ったゲストが持ち主になる（ホストの画面）', h, await q(host, () => ({ holder: window.__s.holder, ms: window.__s.holdMs })));
  ok('2 ゲストの画面でも', await waitFor(g, (x) => window.__s.holder === x, gs, 6000));
  return { hs, gs };
}

async function meiroDoor(ctx) {
  const { host, guests: [g], ok, shot } = ctx;
  await meiroOpen(ctx);
  const plan = await meiroPlan(host);
  const [hs, gs] = [await seatOf(host), await seatOf(g)];
  await walkKeys(g, plan.toKey);
  for (const p of [host, g]) ok('前提: ゲストが鍵の持ち主になる', await waitFor(p, (x) => window.__s.holder === x, gs, 6000));
  await dropMoves(host, gs, ['done']);
  await walkKeys(g, plan.keyToDoor + plan.exitToGoal);
  ok('前提: ゲストが扉を通ってゴールする（自分の画面）', await waitFor(g, (x) => window.__s.solved[x] !== null, gs, 4000), await q(g, () => window.__s.solved));
  // ホストは、もっと早く鍵を拾っていた（その手が今ごろ届いた形）
  await q(host, (seq) => { const s = window.__s; window.__o.onMove({ t: 'key', q: s.q, seq, ms: Math.max(1, s.holdMs - 50) }); }, plan.toKey);
  const lost = await waitFor(g, ({ hs, gs }) => window.__s.holder === hs && window.__s.solved[gs] === null, { hs, gs }, 6000);
  ok('前提: 鍵がホストに移り、ゲストのゴールが消える', lost, await q(g, () => ({ h: window.__s.holder, s: window.__s.solved, ph: window.__s.phase })));
  await undrop(host);
  const note = await until(() => q(g, () => (document.querySelector('#board').textContent.includes('扉の前に戻った') ? document.querySelector('#board').textContent.slice(0, 200) : null)), 3000);
  ok('1 「鍵を先に取られて、扉の前に戻った。」と出る', !!note, await q(g, () => document.querySelector('#board').textContent.slice(0, 200)));
  await shot(g, 'meiro-door');
  await walkKeys(g, plan.doorToGoal);
  const done = await waitFor(host, (x) => window.__s.solved[x] !== null, gs, 6000);
  ok('2 扉の前から歩き続けて、ゴールできる', done, await q(host, () => ({ s: window.__s.solved, ph: window.__s.phase })));
  return { hs, gs };
}
