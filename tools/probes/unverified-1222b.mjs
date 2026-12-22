// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、画面で場面を作れるものを確かめる（2026-12-22 の2回目。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1222b.mjs [名前 …]
//   near-lines   … ニアピンクイズの順番に答える: 幅390〜360の画面で10人が7桁の数を答えたとき、数の線の札どうしが重ならない（局面を作って描く）
//   strike-steal … ストラックアウトのみんなで1つの的: あとから届いた早い球に板が移り、先に取っていた人の画面でも穴の色と字が替わる・左へ外れた球の跡に ←
//   suika-liar   … スイカ割りのうそつき（人3人）: うそつきの札は本人だけ・外すとうそつきに +4・見ている人の画面に、割る人の道と声の ○✕ と「うそつき」の札が並ぶ
//   suika-low    … スイカ割り: 高さ 667 の画面で、見ている人の声のボタン5つが画面に収まる
//   mizu-leaf    … 水切りの葉っぱは早い者勝ち（人2人）: 先に取られた葉っぱが消え、そこに着水すると「🍃 取られた」で +1 にならない
//   mizu-nums    … 水切り: ぴったり押し続けた長い投げで、跳ねた所の番号が 1 から順に出て重ならず、はんこの数と合う
//   mizu-finger  … 水切り: 1本目で引いている途中に2本目を置いて離しても投げない（指の合図は CDP のタッチ）
//   beach-two    … ビーチフラッグス: 指を2本目に持ち替えて1本目を離しても走り続け、2本目を離すと止まる・取れなかった人が、相手の画面の結果の砂浜で止まった所に立つ
//   meiro-finger … 迷路（近道の鍵）: 指を離さずに鍵のマスと扉を通って、ゴールまでなぞり切れる（扉を通った直後に、玉が扉の上の指へ走って戻らない）
//   dots-ring    … 点と線のパス: 「2回押して置く」の端末で、1回目は輪だけ付いて番が動かず、2回目でパスになる
//   seri-pile    … せりあいの2枚から選ぶ: 持ち越しが重なっても、隠れた札の数が見え、画面からはみ出さない（局面を作って描く）
//   anzan-low    … フラッシュ暗算: 高さ 667 の画面で、「答える」まで画面に収まる
// 壊す確認の計画は tools/break-plans/unverified-1222b.json（迷路は -meiro、2台のものは -two）。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const g1 = ['--guests', '1'], solo = ['--guests', '0', '--cpus', '1'], low = ['--size', '375x667'];
export const checks = {
  'near-lines': { game: 'nearpin', args: [...solo, '--rule', 'seq=on'], max: 200 },
  'strike-steal': { game: 'strike', args: [...g1, '--rule', 'share=true'], max: 200 },
  'suika-liar': { game: 'suika', args: ['--guests', '2', '--rule', 'liar=true'], max: 200 },
  'suika-low': { game: 'suika', args: [...g1, ...low], max: 200 },
  'mizu-leaf': { game: 'mizukiri', args: [...g1, '--rule', 'grab=true', '--rule', 'rounds=5'], max: 200 },
  'mizu-nums': { game: 'mizukiri', args: [...solo, '--rule', 'rounds=1'], max: 200 },
  'mizu-finger': { game: 'mizukiri', args: [...solo, '--rule', 'rounds=1'], max: 200 },
  'beach-two': { game: 'beach', args: [...g1, '--rule', 'mode=count', '--rule', 'rounds=3'], max: 200 },
  'meiro-finger': { game: 'meiro', args: [...solo, '--rule', 'key=true'], max: 200 },
  'dots-ring': { game: 'dots', args: [...g1, '--rule', 'pass=true'], max: 200 },
  'seri-pile': { game: 'seri', args: [...solo, '--rule', 'two=true', '--rule', 'peek=true'], max: 200 },
  'anzan-low': { game: 'anzan', args: [...solo, ...low], max: 200 },
};
export default kit({
  'near-lines': nearLines, 'strike-steal': strikeSteal, 'suika-liar': suikaLiar, 'suika-low': suikaLow, 'mizu-leaf': mizuLeaf, 'mizu-nums': mizuNums,
  'mizu-finger': mizuFinger, 'beach-two': beachTwo, 'meiro-finger': meiroFinger, 'dots-ring': dotsRing, 'seri-pile': seriPile, 'anzan-low': anzanLow,
});

/* ---------- 部品 ---------- */
// canvas に描いた字・輪・塗った丸・四角を、色と画面の位置（css px）つきで直近の分だけ書き留める
const armCanvas = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype;
  window.__cv = [];
  window.__said = new Set(); // 出た字の全部（__cv は古い分を捨てるため）
  const put = (g, k, x, y, more) => {
    const m = g.getTransform(), d = window.devicePixelRatio || 1;
    window.__cv.push({ at: performance.now(), k, x: (m.a * x + m.c * y + m.e) / d, y: (m.b * x + m.d * y + m.f) / d, ...more });
    if (window.__cv.length > 9000) window.__cv.splice(0, 4000);
  };
  const { arc, stroke, fill, fillText, fillRect, beginPath } = P;
  let last = null;
  P.beginPath = function (...a) { last = null; return beginPath.apply(this, a); };
  P.arc = function (...a) { last = { x: a[0], y: a[1], r: a[2] }; return arc.apply(this, a); };
  P.stroke = function (...a) { if (last) put(this, 'ring', last.x, last.y, { r: last.r, col: this.strokeStyle }); return stroke.apply(this, a); };
  P.fill = function (...a) { if (last) put(this, 'disc', last.x, last.y, { r: last.r, col: this.fillStyle }); return fill.apply(this, a); };
  P.fillText = function (...a) { window.__said.add(String(a[0])); put(this, 'text', a[1], a[2], { t: String(a[0]), col: this.fillStyle }); return fillText.apply(this, a); };
  P.fillRect = function (...a) { put(this, 'rect', a[0], a[1], { w: a[2], h: a[3], col: this.fillStyle }); return fillRect.apply(this, a); };
});
const recent = (p, ms = 60) => q(p, (ms) => { const t = Math.max(...window.__cv.slice(-1).map((x) => x.at)); return window.__cv.filter((x) => t - x.at < ms); }, ms);
const texts = async (p, ms) => [...new Set((await recent(p, ms)).filter((x) => x.k === 'text').map((x) => x.t))];
const seenText = (p, t, ms) => waitFor(p, (t) => [...window.__said].some((x) => x.includes(t)), t, ms);
const armDrop = (p) => q(p, () => {
  const jp = JSON.parse;
  window.__drop = null; window.__dropped = 0;
  JSON.parse = function (...a) {
    const v = jp.apply(this, a);
    if (v && typeof v === 'object' && typeof v.from === 'string' && typeof v.type === 'string' && window.__drop?.(v)) { window.__dropped++; return null; }
    return v;
  };
});
const seatOf = (p) => q(p, () => window.__o.me);
const sinceOf = (p, key) => q(p, async (key) => (await import(new URL('js/games/party.js', location.href).href)).since(key), key);
// 盤に、作った局面をその画面のゲームで描き、そのあとの描き直しを止める
const paint = (p, make) => q(p, (make) => {
  const G = window.__G, o = window.__o;
  const board = document.getElementById('board');
  const { s, over } = new Function('G', 'o', `return (${make})(G, o)`)(G, o);
  if (!G.__real) { G.__real = G.render; }
  G.render = G.__real;
  G.render(board, s, { ...o, ...over });
  G.render = () => {};
}, make.toString());
const canvasBox = async (p) => { const c = p.locator('#board canvas').first(); await c.scrollIntoViewIfNeeded(); return c.boundingBox(); };
// 指（CDP のタッチ）。1本だけ離すのは touchEnd に「離す指」を渡す（残りの指で touchMove を送っても離れない。2026-12-22 に届く合図を書き留めて確かめた）
async function fingers(p) {
  const c = await p.context().newCDPSession(p);
  const pts = new Map();
  const send = (type, list = [...pts]) => c.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([id, a]) => ({ id, x: a[0], y: a[1] })) });
  return {
    down: async (id, x, y) => { pts.set(id, [x, y]); await send('touchStart'); },
    move: async (id, x, y) => { pts.set(id, [x, y]); await send('touchMove'); },
    up: async (id) => { const a = pts.get(id); pts.delete(id); await send('touchEnd', [[id, a]]); },
  };
}
const overlaps = (r) => { const out = []; for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) { const w = Math.min(r[i].r, r[j].r) - Math.max(r[i].l, r[j].l), h = Math.min(r[i].b, r[j].b) - Math.max(r[i].t, r[j].t); if (w > 0.5 && h > 0.5) out.push([r[i].s, r[j].s, Math.round(w), Math.round(h)]); } return out; };
const rects = (p, sel) => q(p, (sel) => [...document.querySelectorAll(sel)].map((e) => { const b = e.getBoundingClientRect(); return { s: e.textContent, l: b.left, r: b.right, t: b.top, b: b.bottom }; }), sel);
// 画面の下に留まる段（あれば）の上の端まで
const floor = (p) => q(p, () => { const d = document.querySelector('.dock'); const r = d && d.offsetParent !== null ? d.getBoundingClientRect() : null; return { inner: innerHeight, dock: r && r.height ? Math.round(r.top) : null, scroll: scrollY, page: document.documentElement.scrollHeight }; });

/* ---------- ニアピンクイズ ---------- */
async function nearLines(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await grabState(host, 'nearpin');
  await startGame(ctx);
  ok('前提: 1問目が始まる', await waitFor(host, () => window.__s?.phase === 'open', null, 20000));
  const out = {};
  for (const [w, m] of [[390, 10], [360, 10], [390, 8], [375, 7], [390, 5], [390, 4], [1280, 10]]) {
    await host.setViewportSize({ width: w, height: 844 });
    await paint(host, `(G, o) => {
      const s = G.init(10, 1, { rules: { seq: 'on' } });
      const t = G.apply(s, { p: -1, t: 'next' });
      t.turnN = ${m};
      t.ans = Array.from({ length: 10 }, (_, p) => { const k = (p - t.q % 10 + 10) % 10; return k < ${m} ? { v: 1000000 + ((k * 7) % 10), ms: 2000, i: k } : null; });
      return { s: t, over: { me: 3, watching: false, canMove: false, cpu: Array(10).fill(false), names: ['ホスト', 'アレクサンドラ', '🤖 ロボくん', 'わたし', 'みさき', 'けんたろう', 'ゆうすけ', 'さくら', 'ひろ', 'なな'] } };
    }`);
    await sleep(500);
    const r = await rects(host, '.nq-sm'), box = (await rects(host, '.nq-sl'))[0], ax = (await rects(host, '.nq-sl-axis'))[0];
    const hit = overlaps(r), outside = r.filter((x) => x.l < box.l || x.r > box.r).length, low = r.filter((x) => x.b > ax.t).length;
    out[`${w}-${m}`] = { hit, outside, low, h: Math.round(box.b - box.t), rows: new Set(r.map((x) => Math.round(x.t))).size };
    ok(`幅${w}・${m}人: 札が${m}枚出て、重ならず、枠と線にかからない`, r.length === m && !hit.length && !outside && !low, out[`${w}-${m}`]);
    await shot(host, `near-${w}-${m}`);
  }
  console.log('      （書き留め）' + JSON.stringify(out));
  return out;
}

/* ---------- ストラックアウト ---------- */
async function strikeSteal(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  for (const p of pages) { await armDrop(p); await armCanvas(p); await grabState(p, 'strike'); }
  await startGame(ctx);
  for (const p of pages) ok('前提: 始まる', await waitFor(p, () => window.__s?.phase === 'play', null, 20000));
  const [hs, gs] = [await seatOf(host), await seatOf(g)];
  const names = await q(host, () => window.__o.names);
  const throwAt = async (p, X, Y) => {
    const pull = await q(p, async ([X, Y]) => (await import(new URL('js/games/strike.js', location.href).href)).pullFor(X, Y), [X, Y]);
    const b = await canvasBox(p), x = Math.round(b.x + b.width / 2), y = Math.round(b.y + 60);
    await p.mouse.move(x, y); await p.mouse.down();
    await p.mouse.move(x + (pull.x / 1000) * b.width, y + (pull.y / 1000) * b.width, { steps: 4 });
    await p.mouse.up();
  };
  await q(host, (gs) => { window.__drop = (v) => v.type === 'move' && v.moves?.some((m) => m.p === gs && m.t === 'throw'); }, gs);
  await throwAt(g, 0, 0);
  ok('前提: 先に投げたゲストの画面では、まん中の板はゲストのもの', await waitFor(g, (x) => window.__s.board[4] === x, gs, 3000));
  await sleep(1000);
  await throwAt(host, 0, 0);
  ok('前提: ゲストの球が届いていないホストの画面では、ホストのもの', await waitFor(host, (x) => window.__s.board[4] === x, hs, 3000), await q(host, () => window.__s.board));
  await sleep(1400); // 板が倒れて字が入る
  const before = await texts(host);
  await shot(host, 'strike-before');
  // 届かなかった手は、ゲストが次に投げたときの一覧で届く（捨てたままだと、ゲストの画面にはもう入っているので送り直さない）
  await q(host, () => { window.__drop = null; });
  await throwAt(g, -330, 0);
  ok('1 あとから届いた早い球に、板が移る（ホストの画面）', await waitFor(host, (x) => window.__s.board[4] === x, gs, 6000), await q(host, () => window.__s.throws));
  ok('2 ゲストの画面でも', await waitFor(g, (x) => window.__s.board[4] === x, gs, 6000));
  await sleep(600);
  const after = await texts(host);
  await shot(host, 'strike-after');
  const [hi, gi] = [[...names[hs]][0], [...names[gs]][0]];
  ok('3 ホストの画面の穴の字が、自分の1文字目からゲストの1文字目に替わる', before.includes(hi) && !before.includes(gi) && after.includes(gi) && !after.includes(hi), { hi, gi, before, after });
  const st = await Promise.all(pages.map((p) => q(p, () => JSON.stringify([window.__s.board, window.__s.out]))));
  ok('4 両方の画面の取った板がそろう', st[0] === st[1] && JSON.parse(st[0])[1][hs][4] === 0, st);
  ok('5 左へ外れた球の跡に ← が付く', await seenText(g, '←', 3000), await texts(g));
  const m = (await recent(g)).find((x) => x.k === 'text' && x.t === '←');
  const w = (await canvasBox(g)).width;
  ok('6 その ← は盤の左の端にある', !!m && m.x < w * 0.15, { m, w });
  await shot(g, 'strike-left');
  return { hs, gs };
}

/* ---------- スイカ割り ---------- */
async function suikaLiar(ctx) {
  const { pages, ok, sleep, shot } = ctx;
  for (const p of pages) { await armCanvas(p); await grabState(p, 'suika'); }
  await startGame(ctx);
  for (const p of pages) ok('前提: 歩く場面になる', await waitFor(p, () => window.__s?.phase === 'walk', null, 25000));
  const info = await q(pages[0], async () => { const m = await import(new URL('js/games/suika.js', location.href).href); const s = window.__s, lay = m.layoutOf(s.seed, s.r); return { b: m.breakerOf(s), liar: m.liarOf(s), good: ['L', 'F', 'R', 'B'].filter((v) => m.voiceOk(v, { x: 0, y: 0, h: lay.h0 }, lay)), bad: ['L', 'F', 'R', 'B'].filter((v) => !m.voiceOk(v, { x: 0, y: 0, h: lay.h0 }, lay)) }; });
  const seats = await Promise.all(pages.map(seatOf));
  const at = (seat) => pages[seats.indexOf(seat)];
  const br = at(info.b), li = at(info.liar), honest = pages.find((p) => p !== br && p !== li);
  await sleep(300);
  const badge = await Promise.all(pages.map(async (p) => (await texts(p)).some((t) => t.includes('あなたはうそつき'))));
  ok('1 「あなたはうそつき」は、うそつきの画面にだけ出る', badge.every((v, i) => v === (pages[i] === li)), { badge, seats, info });
  ok('2 割る人の画面に「声の中に1人、うそつきがいます」', (await q(br, () => document.querySelector('#board .cc-log').textContent)).includes('うそつきがいます'));
  await li.click(`.swr-btn.v${info.bad[0]}`);
  await honest.click(`.swr-btn.v${info.good[0]}`);
  await sleep(700);
  // 割る人が歩く（押したまま）
  const wb = await br.locator('.swr-btn.walk').boundingBox();
  await br.mouse.move(wb.x + wb.width / 2, wb.y + wb.height / 2); await br.mouse.down(); await sleep(1500); await br.mouse.up();
  await sleep(500);
  await li.click(`.swr-btn.v${info.bad[1]}`);
  await sleep(900);
  await br.click('.swr-btn.swing');
  for (const p of pages) ok('前提: 結果の場面になる', await waitFor(p, () => window.__s.phase === 'shown', null, 5000));
  await sleep(500);
  const lg = await q(pages[0], () => ({ ...window.__s.log[0], total: window.__s.total }));
  ok('3 割れなかったので、声をかけたうそつきに +4・ほかの声の人は 0', lg.pts < 6 && lg.liar === info.liar && lg.lp === 4 && lg.total[seats[pages.indexOf(honest)]] === 0, lg);
  const res = {};
  for (const [who, p] of [['うそつき', li], ['もう1人', honest], ['割る人', br]]) {
    const cv = await recent(p), t = cv.filter((x) => x.k === 'text').map((x) => x.t);
    const dots = [...new Set(cv.filter((x) => x.k === 'disc' && x.r === 3).map((x) => `${Math.round(x.x)},${Math.round(x.y)}`))].map((x) => x.split(',').map(Number));
    const far = Math.max(0, ...dots.flatMap((a) => dots.map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
    res[who] = { tags: [...new Set(t)], far: Math.round(far) };
    ok(`4 ${who}の画面に、声の ○ と ✕ と「うそつき」の札が並ぶ`, t.includes('○') && t.includes('✕') && t.includes('うそつき'), res[who]);
    ok(`5 ${who}の画面で、歩いたあとの声は歩いた先に付く`, far > 15, { far, dots });
    const note = await q(p, () => document.querySelector('#board .cc-log').textContent);
    ok(`6 ${who}の画面の下の文に、うそつきと声の数`, /うそつきは.+（\+4点）/.test(note) && note.includes('合っていた声'), note);
    const m = /合っていた声 (\d+)・違った声 (\d+)/.exec(note) ?? [], lies = t.length ? new Set(cv.filter((x) => x.k === 'text' && x.t === 'うそつき').map((x) => `${Math.round(x.x)},${Math.round(x.y)}`)).size : 0;
    ok(`7 ${who}の画面で、ほぼ同時の声も入れ替わらずに3つ（うそつきの声は2つ）数える`, Number(m[1]) + Number(m[2]) === 3 && lies === 2, { note, lies });
    await shot(p, `suika-${{ うそつき: 'liar', もう1人: 'honest', 割る人: 'breaker' }[who]}`);
  }
  return { info, lg, res };
}

async function suikaLow(ctx) {
  const { pages, ok, shot, sleep } = ctx;
  for (const p of pages) await grabState(p, 'suika');
  await startGame(ctx);
  for (const p of pages) ok('前提: 歩く場面になる', await waitFor(p, () => window.__s?.phase === 'walk', null, 25000));
  await sleep(400);
  // ページの送りの移り変わりを書き留める（止まってから測る）
  const trail = await Promise.all(pages.map((p) => q(p, async () => { const a = []; for (let i = 0; i < 30; i++) { a.push(Math.round(scrollY)); await new Promise((r) => setTimeout(r, 100)); } return a; })));
  console.log('      （書き留め）送り ' + JSON.stringify(trail));
  const out = {};
  for (const p of pages) {
    const kind = (await q(p, () => !!document.querySelector('.swr-btn.voice'))) ? '見ている人' : '割る人';
    const r = await rects(p, '.swr-btn'), f = await floor(p), cv = await p.locator('.swr-canvas').boundingBox();
    const bottom = Math.max(...r.map((x) => x.b)), top = Math.min(...r.map((x) => x.t));
    out[kind] = { bottom: Math.round(bottom), h: Math.round(Math.min(...r.map((x) => x.b - x.t))), canvas: [Math.round(cv.y), Math.round(cv.width), Math.round(cv.height)], ...f };
    await shot(p, `suika-low-${kind === '割る人' ? 'breaker' : 'watcher'}`);
    ok(`${kind}のボタンが全部、画面の中に収まる`, bottom <= (f.dock ?? f.inner) && top >= 0, out[kind]);
    ok(`${kind}の地図の上の端も見えている`, cv.y >= 0, out[kind]);
  }
  console.log('      （書き留め）' + JSON.stringify(out));
  return out;
}

/* ---------- 水切り ---------- */
const mzKey = (s) => `mizukiri:${s.seed}:${s.q}`;
const mzOpen = async (ctx) => {
  for (const p of ctx.pages) { await armCanvas(p); await grabState(p, 'mizukiri'); }
  await startGame(ctx);
  for (const p of ctx.pages) ctx.ok('前提: 1投目が始まる', await waitFor(p, () => window.__s?.phase === 'open' && window.__o?.canMove, null, 20000));
};
const mzPull = async (p, dx, dy) => { const b = await canvasBox(p), x = Math.round(b.x + b.width * 0.6), y = Math.round(b.y + b.height * 0.35); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx, y + dy, { steps: 3 }); };

async function mizuLeaf(ctx) {
  const { host, guests: [g], ok, shot } = ctx;
  await mzOpen(ctx);
  const w = (await canvasBox(host)).width;
  // どちらも同じ葉っぱに着水する引き方（離す時刻が前後 0.25秒ずれても同じ葉っぱ）を、画面の px の刻みで探す
  const find = () => q(host, async ([w, t1, t2]) => {
    const { simulate, layoutOf, launchOf } = await import(new URL('js/games/mizukiri.js', location.href).href);
    const s = window.__s, lay = layoutOf(s.seed, s.q);
    const find = (at) => {
      const by = new Map();
      for (let dx = -115; dx <= -30; dx += 2) for (let dy = -10; dy <= 70; dy += 2) {
        const x = Math.round((dx / w) * 1000), y = Math.round((dy / w) * 1000);
        if (!launchOf(x, y)) continue;
        const hit = [at - 250, at, at + 250].map((a) => simulate({ x, y, at: a, k: [] }, lay).ev.filter((e) => e.kind === 'skip' && e.leaf >= 0).map((e) => e.leaf).join());
        if (hit[0] !== '' && !hit[0].includes(',') && hit.every((h) => h === hit[0]) && !by.has(hit[0])) by.set(hit[0], { dx, dy });
      }
      return by;
    };
    const a = find(t1), b = find(t2);
    for (const [k, v] of a) if (b.has(k)) return { leaf: Number(k), g: v, h: b.get(k), leaves: lay.leaves };
    return { leaf: null, a: [...a], b: [...b], leaves: lay.leaves };
  }, [w, 3500, 11500]);
  let plan = await find();
  // どの葉っぱも遠くて着けない並びの投目は、2人ともすぐ投げて次の投目へ
  for (let i = 1; plan.leaf === null && i < 5; i++) {
    for (const p of ctx.pages) { await mzPull(p, -60, 60); await p.mouse.up(); }
    for (const p of ctx.pages) await waitFor(p, (i) => window.__s.q === i && window.__s.phase === 'open' && window.__o.canMove, i, 45000);
    plan = await find();
  }
  ok('前提: 2人とも同じ葉っぱに着ける引き方がある', plan.leaf !== null, plan);
  if (plan.leaf === null) return plan;
  const st = await q(host, () => ({ seed: window.__s.seed, q: window.__s.q })), key = mzKey(st);
  const leafDots = async () => new Set((await recent(host, 12)).filter((x) => x.k === 'rect' && x.col === '#5fae3e' && x.w === 4).map((x) => Math.round(x.x))).size;
  const rel = async (p, pull, at) => { await mzPull(p, pull.dx, pull.dy); while ((await sinceOf(p, key)) < at) await ctx.sleep(15); await p.mouse.up(); };
  await rel(g, plan.g, 3500);
  const n0 = await leafDots();
  const [hs, gs] = [await seatOf(host), await seatOf(g)];
  ok('前提: ゲストの石がホストに届く', await waitFor(host, (x) => !!window.__s.res[x], gs, 9000));
  await ctx.sleep(300);
  const n1 = await leafDots();
  ok('1 先に取られた葉っぱが、ホストの画面から1枚消える', n0 === plan.leaves.length && n1 === n0 - 1, { n0, n1, plan });
  await shot(host, 'mizu-gone');
  await rel(host, plan.h, 11500);
  ok('2 そこに着水すると「🍃 取られた」と出る', await seenText(host, '🍃 取られた', 8000));
  await shot(host, 'mizu-taken');
  ok('前提: 投目が終わる', await waitFor(host, () => window.__s.phase !== 'open', null, 25000));
  const r = await q(host, async ([hs, gs]) => {
    const { simulate, layoutOf } = await import(new URL('js/games/mizukiri.js', location.href).href);
    const s = window.__s, lay = layoutOf(s.seed, s.q);
    const of = (p) => { const ev = simulate(s.res[p], lay).ev.filter((e) => e.kind === 'skip'); return { n: s.res[p].n, skips: ev.length, leaf: ev.filter((e) => e.leaf >= 0).map((e) => e.leaf) }; };
    return { h: of(hs), g: of(gs) };
  }, [hs, gs]);
  ok('3 取られた人は +1 なし・取った人は +1', r.h.n === r.h.skips && r.h.leaf.includes(plan.leaf) && r.g.n === r.g.skips + 1, r);
  ok('4 「🍃 +1」はホストの画面に出ていない', !(await q(host, () => window.__said.has('🍃 +1'))));
  return { plan, r };
}

async function mizuNums(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await mzOpen(ctx);
  const w = (await canvasBox(host)).width;
  const plan = await q(host, async (w) => {
    const { simulate, layoutOf, launchOf } = await import(new URL('js/games/mizukiri.js', location.href).href);
    const s = window.__s, lay = layoutOf(s.seed, s.q);
    let best = null;
    for (let dx = -115; dx <= -60; dx += 3) for (let dy = -5; dy <= 60; dy += 3) {
      const th = { x: Math.round((dx / w) * 1000), y: Math.round((dy / w) * 1000), at: 4000, k: [] };
      if (!launchOf(th.x, th.y)) continue;
      let sim = simulate(th, lay);
      for (let i = 0; i < sim.ev.length && i < 40; i++) { th.k.push(Math.round(sim.ev[i].t * 1000)); sim = simulate(th, lay); }
      if (!best || sim.n > best.n) best = { dx, dy, n: sim.n, why: sim.why };
    }
    return best;
  }, w);
  await mzPull(host, plan.dx, plan.dy);
  const key = mzKey(await q(host, () => ({ seed: window.__s.seed, q: window.__s.q })));
  // 離したのを見て、着水の瞬間ごとに押す
  await q(host, async ({ plan, w, key }) => {
    const { simulate, layoutOf } = await import(new URL('js/games/mizukiri.js', location.href).href);
    const { since } = await import(new URL('js/games/party.js', location.href).href);
    const s = window.__s, lay = layoutOf(s.seed, s.q), cv = document.querySelector('#board canvas');
    cv.addEventListener('pointerup', () => {
      const t0 = performance.now(), th = { x: Math.round((plan.dx / w) * 1000), y: Math.round((plan.dy / w) * 1000), at: Math.round(since(key)), k: [] };
      const go = () => {
        const sim = simulate(th, lay), e = sim.ev[th.k.length];
        if (!e) return;
        const left = e.t * 1000 - (performance.now() - t0);
        if (left > 6) { setTimeout(go, left > 30 ? 10 : 1); return; }
        th.k.push(Math.round(performance.now() - t0));
        cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 9 }));
        setTimeout(go, 1);
      };
      go();
    }, { once: true });
  }, { plan, w, key });
  while ((await sinceOf(host, key)) < 4000) await sleep(15);
  await host.mouse.up();
  const me = await seatOf(host);
  ok('前提: 石が止まって手が入る', await waitFor(host, (x) => !!window.__s.res[x], me, 15000));
  await sleep(300);
  await shot(host, 'mizu-nums');
  const n = await q(host, (x) => window.__s.res[x].n, me);
  const all = await q(host, () => window.__cv.filter((x) => x.k === 'text' && /^\d+$/.test(x.t) && (x.col === '#1d5f8f' || x.col === '#1f7a1f')));
  const byAt = new Map(); // 1回の描き替えごとの番号
  let fr = 0, was = -1;
  for (const x of all) { const v = Number(x.t); if (v >= was) fr++; was = v; byAt.set(fr, [...(byAt.get(fr) ?? []), x]); } // 1回の中では新しい番号から描くので、数が増えたら次の回
  byAt.delete(1); // 書き留めの頭は途中で切れていることがある
  const order = [...new Set([...byAt.values()].map((l) => Math.max(...l.map((x) => Number(x.t)))))]; // いちばん新しい番号の移り変わり
  ok('前提: 6回より多く跳ねた', n > 6, { n, plan });
  ok('1 新しい番号が小さい順に出て、最後の番号が回数と同じ', order.length > 4 && order.every((v, i) => !i || v > order[i - 1]) && order.at(-1) === n, { order, n });
  // 同じ瞬間に出ている番号どうしの近さ（丸の半径 8）
  let near = Infinity, pair = null;
  for (const l of byAt.values()) for (const a of l) for (const b of l) if (Number(a.t) < Number(b.t)) { const d = Math.hypot(a.x - b.x, a.y - b.y); if (d < near) { near = d; pair = [a.t, b.t, Math.round(d * 10) / 10]; } }
  ok('2 番号の丸の字が、隣の丸に隠れない（まん中どうしが 12px 以上）', near >= 12, { pair, n });
  ok('3 はんこの字が回数と同じ', await q(host, (t) => window.__cv.some((x) => x.k === 'text' && x.t === t && x.col === '#d4570c'), `${n}回`), await texts(host)); // 重い端末では先に結果の場面へ進むので、書き留めた全部から探す
  console.log('      （書き留め）' + JSON.stringify({ n, order, pair }));
  return { n, order, pair };
}

async function mizuFinger(ctx) {
  const { host, ok, sleep } = ctx;
  await mzOpen(ctx);
  const b = await canvasBox(host), f = await fingers(host), x = b.x + b.width * 0.7, y = b.y + b.height * 0.3;
  const note = () => q(host, () => document.querySelector('#board .cc-log').textContent);
  await f.down(1, x, y);
  for (let i = 1; i <= 5; i++) await f.move(1, x - i * 18, y + i * 5);
  await sleep(150);
  ok('前提: 引いている間の一言が出る', (await note()).includes('離すと投げる'), await note());
  await f.down(2, x + 20, y + 40);
  await sleep(100);
  await f.up(2);
  await sleep(300);
  ok('1 2本目を置いて離しても、投げない', !(await note()).includes('水に当たる'), await note());
  await f.up(1);
  await sleep(300);
  ok('2 そのあと1本目を離しても、投げない（2本目に持ち替わっている）', !(await note()).includes('水に当たる'), await note());
  // 2本目で引き直して、1本目を先に離す
  await f.down(1, x, y);
  await f.move(1, x - 60, y + 15);
  await f.down(2, x, y + 40);
  for (let i = 1; i <= 5; i++) await f.move(2, x - i * 18, y + 40 + i * 5);
  await f.up(1);
  await sleep(300);
  ok('3 2本目で引いている間に1本目を離しても、投げない', !(await note()).includes('水に当たる'), await note());
  await f.up(2);
  ok('4 引いた2本目を離すと、投げる', await waitFor(host, () => document.querySelector('#board .cc-log').textContent.includes('水に当たる'), null, 1500), await note());
  return {};
}

/* ---------- ビーチフラッグス ---------- */
async function beachTwo(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  for (const p of pages) { await armCanvas(p); await grabState(p, 'beach'); }
  await startGame(ctx);
  for (const p of pages) ok('前提: 始まる', await waitFor(p, () => window.__s?.phase === 'run', null, 20000));
  const flag = await q(host, async () => (await import(new URL('js/games/beach.js', location.href).href)).layout(window.__s).flags[0]);
  const mine = async (p) => { const w = (await canvasBox(p)).width; const r = (await recent(p, 40)).filter((x) => x.k === 'text' && x.t === 'あなた').at(-1); return r ? { x: r.x / w, y: r.y / w - 0.064 } : null; };
  const pt = (b, x, y) => [b.x + x * b.width, b.y + y * b.width];
  ok('前提: 笛が鳴る', await seenText(g, 'いま！', 15000));
  await sleep(200);
  const f = await fingers(g), gb = await canvasBox(g);
  const side = flag.x > 0.5 ? 0.12 : 0.88; // 旗と反対の端へ
  await f.down(1, ...pt(gb, side, 0.95));
  await sleep(700);
  const a = await mine(g);
  await f.down(2, ...pt(gb, side, 0.45));
  await sleep(100);
  await f.up(1);
  await sleep(150);
  const b0 = await mine(g);
  await sleep(500);
  const b1 = await mine(g);
  const d = (p, q2) => Math.hypot(p.x - q2.x, p.y - q2.y);
  ok('1 2本目に持ち替えて1本目を離しても、走り続ける', a && b0 && b1 && d(b0, b1) > 0.08, { a, b0, b1 });
  await f.up(2);
  await sleep(150);
  const c0 = await mine(g);
  await sleep(500);
  const c1 = await mine(g);
  ok('2 2本目を離すと、止まる', d(c0, c1) < 0.005, { c0, c1 });
  // ホストが旗を取る
  const hb = await canvasBox(host);
  await host.mouse.move(...pt(hb, flag.x, flag.y)); await host.mouse.down();
  ok('前提: ホストが旗を取る', await waitFor(host, () => window.__s.own[0] || window.__s.r > 1, null, 8000));
  await host.mouse.up();
  ok('前提: 結果の砂浜が出る', await waitFor(host, () => window.__s.last && window.__s.r === 2, null, 8000));
  await sleep(300);
  await shot(host, 'beach-host');
  await shot(g, 'beach-guest');
  const w = (await canvasBox(host)).width;
  const cv = await recent(host, 40);
  const stand = cv.filter((x) => x.k === 'ring' && Math.abs(x.r - 0.03 * w) < 0.5).map((x) => ({ x: x.x / w, y: x.y / w }));
  const gap = stand.length ? Math.min(...stand.map((s) => d(s, c1))) : null;
  ok('3 相手の画面の結果の砂浜で、取れなかった人が止まった所に立つ', gap !== null && gap < 0.03, { stand, c1, gap });
  ok('4 「✕ … 取れず」の札が付く', cv.some((x) => x.k === 'text' && /^✕ .+取れず$/.test(x.t)), await texts(host, 40));
  return { c1, stand, gap };
}

/* ---------- 迷路（近道の鍵） ---------- */
async function meiroFinger(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await armCanvas(host);
  await grabState(host, 'meiro');
  await startGame(ctx);
  ok('前提: 1問目が始まる', await waitFor(host, () => window.__s?.phase === 'open' && window.__o?.canMove, null, 20000));
  await sleep(300);
  const cells = await q(host, async () => {
    const { stepOf } = await import(new URL('js/games/meiro.js', location.href).href);
    const s = window.__s, n = s.size, mz = s.qs[s.q], { key, door } = s.kd[s.q];
    const way = (from, to) => { const w = Array(n * n).fill(null); w[from] = [from]; const qq = [from]; for (let i = 0; i < qq.length; i++) for (const d of 'UDLR') { const t = stepOf(mz, n, qq[i], d); if (t >= 0 && w[t] === null) { w[t] = [...w[qq[i]], t]; qq.push(t); } } return w[to]; };
    // 出口から離れていて、そちらへ向かうと1歩目が必ず進めるマス（指がまだ遠くにある形）
    const away = [...Array(n * n).keys()].find((c) => { const ex = door.e % n, ey = Math.floor(door.e / n), x = c % n, y = Math.floor(c / n); return (x === ex) !== (y === ey) && Math.abs(x - ex) + Math.abs(y - ey) > 1 && stepOf(mz, n, door.e, x > ex ? 'R' : x < ex ? 'L' : y > ey ? 'D' : 'U') >= 0; }) ?? null;
    return { n, key, door, away, path: [...way(0, key), ...way(key, door.d).slice(1), ...way(door.e, n * n - 1)] };
  });
  const b = await canvasBox(host), f = await fingers(host), k = b.width / cells.n;
  const at = (c) => [b.x + ((c % cells.n) + 0.5) * k, b.y + (Math.floor(c / cells.n) + 0.5) * k];
  await f.down(1, ...at(0));
  const me = await seatOf(host);
  let keyAt = null, warp = null;
  // 自分の玉のいるマス（いちばん新しく描いた、白いふちの丸の位置から）
  const ball = async () => { const r = await q(host, () => window.__cv.filter((x) => x.k === 'ring' && x.col === '#ffffff').at(-1) ?? null); return r && Math.floor(r.y / k) * cells.n + Math.floor(r.x / k); };
  for (const c of cells.path.slice(1)) { await f.move(1, ...at(c)); await q(host, () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 20))))); /* 重い端末で途中のマスが飛ぶと脇道へ入るので、描き替えを待つ */ if (c === cells.key) { await sleep(200); keyAt = await q(host, () => window.__s.holder); await shot(host, 'meiro-key'); }
    if (c === cells.door.d && keyAt === me && cells.away !== null && !warp) {
      await f.move(1, ...at(cells.away));
      await sleep(300);
      warp = { pos: await ball(), e: cells.door.e, away: cells.away };
      ok('0 扉を通ったあと、離れた所にある指へは走らない（玉は ✨ のまま）', warp.pos === cells.door.e, warp);
    }
  }
  ok('前提: 指を置いたまま鍵を拾った', keyAt === me, { keyAt, me, cells });
  const done = await waitFor(host, (x) => window.__s.solved[x] !== null, me, 4000);
  ok('1 指を一度も離さずに、鍵と扉を通ってゴールまでなぞれる', done, await q(host, () => ({ s: window.__s.solved, ph: window.__s.phase, h: window.__s.holder })));
  await f.up(1);
  return { steps: cells.path.length };
}

/* ---------- 点と線のパス ---------- */
async function dotsRing(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot, readyAll } = ctx;
  await q(g, () => localStorage.setItem('bg-view', JSON.stringify({ twoTap: true })));
  await g.reload();
  await g.waitForSelector('#screen-play:not([hidden])', { timeout: 15000 });
  await sleep(1500);
  for (const p of pages) await grabState(p, 'dots');
  await startGame({ host, readyAll, sleep });
  for (const p of pages) ok('前提: 始まる', await waitFor(p, () => !!window.__s && !!window.__o, null, 15000));
  await sleep(2600);
  if (await q(host, () => window.__o.canMove)) { await host.click('.dt-pass-btn'); }
  ok('前提: ゲストの番になる', await waitFor(g, () => window.__o.canMove && !!document.querySelector('.dt-pass-btn'), null, 8000));
  const seat = await q(g, () => window.__s.turn);
  await sleep(500);
  await g.click('.dt-pass-btn');
  await sleep(400);
  const v = await q(g, () => { const b = document.querySelector('.dt-pass-btn'); return { turn: window.__s.turn, cls: b?.className, outline: b && getComputedStyle(b).outlineWidth, style: b && getComputedStyle(b).outlineStyle, ghosts: document.querySelectorAll('#board .tap-ghost').length, hint: document.querySelector('#status .tap-hint')?.textContent }; });
  await shot(g, 'dots-ring');
  ok('1 1回目は置かれず、パスのボタンに輪が付く', v.turn === seat && /tap-ghost-ring/.test(v.cls ?? '') && v.style === 'solid' && parseFloat(v.outline) >= 2, v);
  ok('2 盤のほかの所に、薄い線や印が出ない', v.ghosts === 0, v);
  await g.click('.dt-pass-btn');
  ok('3 もう一度押すと、パスになって番が移る（両方の画面）', (await Promise.all(pages.map((p) => waitFor(p, (x) => window.__s.turn !== x && window.__s.passes[x] === 0, seat, 5000)))).every(Boolean));
  return v;
}

/* ---------- せりあいの2枚から選ぶ ---------- */
async function seriPile(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await grabState(host, 'seri');
  await startGame(ctx);
  ok('前提: 始まる', await waitFor(host, () => !!window.__s, null, 15000));
  await sleep(2600);
  const out = {};
  for (const [name, a, b] of [['1回', [7, 3], [-4, 10]], ['2回', [7, 3, -5], [-4, 10, 10]], ['4回', [7, 3, -5, 9, 10], [-4, 10, 10, -1, -2]]]) {
    await paint(host, `(G, o) => { const s = JSON.parse(JSON.stringify(window.__s)); s.pot = ${JSON.stringify(a)}; s.pot2 = ${JSON.stringify(b)}; s.round = 6; s.bids = s.bids.map(() => null); s.last = null; return { s, over: {} }; }`);
    await sleep(200);
    const r = await rects(host, '#board .sr-pile .sr-point'), piles = await rects(host, '#board .sr-pile'), nx = await rects(host, '#board .sr-next'), bd = (await rects(host, '#board'))[0];
    const wide = await q(host, () => document.documentElement.scrollWidth - innerWidth);
    // 隠れる札の数の字が、上に重なる札より上に全部見えている
    const hid = await q(host, () => [...document.querySelectorAll('#board .sr-pile')].flatMap((p) => { const c = [...p.querySelectorAll('.sr-point')]; return c.slice(0, -1).map((e, i) => { const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(), u = c[i + 1].getBoundingClientRect(), m = e.getBoundingClientRect(); return { s: e.textContent, ok: t.top >= m.top - 1 && t.bottom <= u.top + 1, d: [t.top - m.top, t.bottom - u.top] }; }); }));
    out[name] = { hid: hid.filter((x) => !x.ok), piles: overlaps([...piles, ...nx]), out: [...r, ...piles, ...nx].filter((x) => x.l < bd.l - 0.5 || x.r > bd.r + 0.5).length, wide, h: Math.round(Math.max(...piles.map((x) => x.b)) - Math.min(...piles.map((x) => x.t))) };
    ok(`持ち越し${name}: 重なった札の数も全部見え、置き場どうしは重ならず、はみ出さない`, r.length === a.length + b.length && !out[name].hid.length && !out[name].piles.length && !out[name].out && wide <= 0, out[name]);
    await shot(host, `seri-${a.length}`);
  }
  console.log('      （書き留め）' + JSON.stringify(out));
  return out;
}

/* ---------- フラッシュ暗算 ---------- */
async function anzanLow(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await grabState(host, 'anzan');
  await startGame(ctx);
  ok('前提: 答えるボタンが出る', await waitFor(host, () => { const b = document.querySelector('#board .az-key.ok'); return b && b.offsetParent !== null; }, null, 40000));
  await sleep(200);
  const r = await rects(host, '#board .az-key'), f = await floor(host), v = { bottom: Math.round(Math.max(...r.map((x) => x.b))), ...f };
  await shot(host, 'anzan-low');
  ok('1 「答える」まで画面に収まり、問題の数字も見えている', v.bottom <= (f.dock ?? f.inner) && (await rects(host, '#board .az-big'))[0].t >= 0, v);
  console.log('      （書き留め）' + JSON.stringify(v));
  return v;
}
