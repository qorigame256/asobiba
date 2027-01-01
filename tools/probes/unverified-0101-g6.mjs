// docs/未確認のもの.md に残っていた、話すゲームとパーティーゲームの「画面で見ていない動き」を、人が2〜7人いる部屋の全員の画面で確かめる台本（2027-01-01。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-0101-g6.mjs [名前 …]（環境変数 APP=<フォルダ> で、直した写しの app を見る）
//   hold-ww      … ワードウルフ（3人）: お題の札を「かくす」と、押している間だけ見える。ほかの人の画面は変わらず、描き直しと投票になっても隠れたまま。押しても札の高さは変わらない
//   hold-jinro   … 人狼: 1本目の指で役の札を押したまま、2本目の指で別の所をたたいて離しても見えたまま。1本目を離すと隠れる
//   point-seven  … ワードウルフ（7人・名前の札が2段）: 段をまたぐ指さし・同じ段の遠い人の矢印が、全員の画面で指した人から相手の札へ結ばれる。幅 390・320
//   point-jinro  … 人狼の昼（8人）: 指さしが相手の画面に出る・発言で描き直しても残る・やられた人は指せない・投票が始まると消える
//   bad-umi・bad-ww・bad-oekaki … ウミガメ（自分で作る問題・質問・解答）・ワードウルフ（ウルフの最後の答え）・お絵描き当てで、一覧の言葉は送る前に止まる。
//     お知らせが出て、打った字は欄に残り、相手の画面は変わらない。直した文は送れる
//   bad-umi-late … ウミガメ: 一覧の言葉で止まったあと時間切れになって欄が作り直されても、打った字が残る
//   umi-left     … ウミガメの「残りの質問」が、答えるたびに2台とも同じ数だけ減る・読み込み直しても同じ
//   umi-last     … ウミガメの質問を使い切ると、2台とも最後の解答に進み、外すと出題者の勝ちで終わる
//   hide-ishin   … 以心伝心の対局中に「隠す」と、隠した人の画面だけで名前と答えが 🙈 になり、やめると戻る。点は変わらない
//   king-revenge … 王様ゲームの仕返し: 「鬼」を成功されると王様に落書きが1つ増え、2台に「仕返し！」が出る（王様が自分・相手の両方）。失敗・鬼でない成功・最後の順位も
//   beam-cover   … ためてビームのチーム戦（本物の対局）: かばって防ぐ回（帯 → ビーム → 🤝 → 光の粒 → ため +1）と、大ビームがかばいを破る回（💥・ライフが減る）が2台で同じ順に流れる
//   wanage-steal … 輪投げ: 相手が投げた輪が手もとから棒へ飛ぶ・横取りの一言と、前の持ち主の札の点が減って投げた人の札へ移るのが見える・輪が着く前に結果の字が出ない
//   cloth-grab   … テーブルクロス引き: 番の人が指を置くと、相手の画面に ✋ と「◯◯がクロスをつかんだ…」が出て、引くと消える
//   isu-bump     … 椅子取りの取り合い（通信の遅い人の速い手が後から届く）: 座っていた人がはじき出されて「◯◯に取られた！」・空いた椅子へ押し直せる・
//     相手の画面では遅い人がもう座っている椅子へも押し直せる・全部ふさがって1.5秒で締まる・「のこり◯人」
//   left-nawa    … 大縄とび: 脱落すると「のこり◯人」が盤の上に出て消える。どの色の組でも同じ色の字で出る
//   lag-suna・lag-sugo … 砂山崩し・すごろく: 次の番の人の「あなたのターン」の帯が、前の人の動きを見せ終わってから横切る（輪投げ・クロス引きは wanage-steal・cloth-grab で見る）
// 壊す確認の計画は tools/break-plans/unverified-0101-g6.json。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { isBad, BAD_TEXT_NOTE } from '../../app/js/filter.js';
import { SHORT } from '../../app/js/ngwords.js';

const app = process.env.APP ? ['--app', process.env.APP] : [];
const g = (n, ...r) => [...app, '--guests', String(n), ...r.flatMap((v) => ['--rule', v])], cpus = (n) => ['--cpus', String(n)], max = 200;
export const checks = {
  'hold-ww': { game: 'wordwolf', args: g(2), max },
  'hold-jinro': { game: 'jinro', args: g(1), max },
  'point-seven': { game: 'wordwolf', args: g(6), max },
  'point-jinro': { game: 'jinro', args: [...g(1), ...cpus(3)], max },
  'bad-umi': { game: 'umigame', args: g(1), max },
  'bad-umi-late': { game: 'umigame', args: g(1, 'time=300'), max },
  'bad-ww': { game: 'wordwolf', args: g(2), max },
  'bad-oekaki': { game: 'oekaki', args: g(1), max },
  'umi-left': { game: 'umigame', args: g(1, 'limit=20'), max },
  'umi-last': { game: 'umigame', args: g(1, 'limit=20'), max },
  'hide-ishin': { game: 'ishin', args: [...g(1), ...cpus(1)], max }, // CPU は2人
  'king-revenge': { game: 'ousama', args: g(1, 'revenge=true'), max },
  'beam-cover': { game: 'tamebeam', args: g(1, 'team=true', 'cover=true', 'lives=3'), max },
  'wanage-steal': { game: 'wanage', args: g(1, 'rounds=3'), max },
  'cloth-grab': { game: 'cloth', args: g(1), max },
  'isu-bump': { game: 'isutori', args: g(1, 'chair=true'), max },
  'left-nawa': { game: 'nawa', args: [...g(1, 'lives=1'), ...cpus(1)], max },
  'lag-suna': { game: 'sunayama', args: g(1), max },
  'lag-sugo': { game: 'sugoroku', args: g(1), max },
};
export default kit({
  'hold-ww': holdWw, 'hold-jinro': holdJinro, 'point-seven': pointSeven, 'point-jinro': pointJinro,
  'bad-umi': badUmi, 'bad-umi-late': badUmiLate, 'bad-ww': badWw, 'bad-oekaki': badOekaki, 'umi-left': umiLeft, 'umi-last': umiLast,
  'hide-ishin': hideIshin, 'king-revenge': kingRevenge, 'beam-cover': beamCover, 'wanage-steal': wanageSteal, 'cloth-grab': clothGrab, 'isu-bump': isuBump, 'left-nawa': leftNawa, 'lag-suna': turnLag, 'lag-sugo': turnLag,
});

/* ---------- 部品 ---------- */
const nm = (i) => (i ? `ゲスト${i}` : 'ホスト');
const near = (a, b, d) => Math.abs(a - b) <= d;
// f(始めの局面, init の3つめの引数) が返す欄で、始めの局面を上書きして始める（全員の画面で同じ物になる）
async function begin(ctx, f = null, settle = 2600) {
  for (const p of ctx.pages) {
    await grabState(p, ctx.game);
    if (f) await q(p, (src) => { const f = eval(`(${src})`), G = window.__G, init = G.init; G.init = function (...a) { const s = init.apply(this, a); return { ...s, ...f(s, a[2] ?? {}) }; }; }, String(f));
  }
  await startGame(ctx);
  for (const p of ctx.pages) ctx.ok('前提: 始まる', await waitFor(p, () => !!window.__o, null, 20000));
  await ctx.sleep(settle); // 席の紹介が済むまで
}
const meOf = (p) => q(p, () => window.__o.me);
const all = (ctx, fn, arg, ms = 8000) => Promise.all(ctx.pages.map((p) => waitFor(p, fn, arg, ms)));
// 盤が描き直されるまで待つための印
const mark = (p) => q(p, () => { window.__o.__mark = 1; });
const redrawn = (p, ms = 8000) => waitFor(p, () => !window.__o.__mark, null, ms);
// 指（CDP のタッチ）。1本ずつ押す・離す
async function fingers(p) {
  const c = await p.context().newCDPSession(p), pts = new Map();
  const send = (type, id) => c.send('Input.dispatchTouchEvent', { type, touchPoints: [{ id, x: pts.get(id)[0], y: pts.get(id)[1] }] });
  return { down: async (id, x, y) => { pts.set(id, [x, y]); await send('touchStart', id); }, up: async (id) => { await send('touchEnd', id); pts.delete(id); } };
}
const midOf = async (p, sel) => { const e = p.locator(sel).first(); await e.scrollIntoViewIfNeeded(); const b = await e.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

/* ---------- 札を隠す ---------- */
// 札の見え方。見えているのは、ぼかしも薄さも掛かっていないとき
const cardOf = (p, card, word) => q(p, ([card, word]) => {
  const c = document.querySelector(card), w = c?.querySelector(word);
  if (!w) return null;
  const s = getComputedStyle(w);
  return { 見える: s.filter === 'none' && Number(s.opacity) > 0.9, 伏せ: c.classList.contains('hold-shut'), 入: c.classList.contains('hold'), 案内: c.querySelector('.hold-tip').checkVisibility({ visibilityProperty: true }), 字: c.querySelector('.hold-tgl').textContent, 高さ: Math.round(c.getBoundingClientRect().height * 10) / 10 };
}, [card, word]);

async function holdWw(ctx) {
  const { host, ok, sleep, shot, pages } = ctx, guests = [...ctx.guests], W = (p) => cardOf(p, '.ww-card', '.ww-word'); // ctx.guests には、あとから入れた観戦の人も足される
  await begin(ctx);
  ok('前提: はじめは3台ともお題が見えている', (await Promise.all(pages.map(W))).every((v) => v?.見える && !v.入), await Promise.all(pages.map(W)));
  await host.click('.ww-card .hold-tgl');
  const a = await W(host);
  ok('1 「かくす」を押すと、お題が伏せられて「押している間だけ見えます」が出る', !a.見える && a.伏せ && a.案内 && a.字.includes('いつも見せる'), a);
  await shot(host, 'hold-ww-shut');
  ok('2 ほかの2人の画面は変わらない', (await Promise.all(guests.map(W))).every((v) => v.見える && !v.入), await Promise.all(guests.map(W)));
  const [x, y] = await midOf(host, '.ww-card');
  await host.mouse.move(x, y);
  await host.mouse.down();
  await sleep(150);
  const b = await W(host);
  ok('3 押している間はお題が見える', b.見える && !b.伏せ && !b.案内, b);
  ok('3 押しても札の高さは変わらない（下の物がずれない）', near(a.高さ, b.高さ, 0.6), [a.高さ, b.高さ]);
  await shot(host, 'hold-ww-held');
  // 押したまま、観戦の人が入って盤が描き直される
  await mark(host);
  await ctx.join('見る人');
  ok('前提: 押している間に盤が描き直された', await redrawn(host));
  await sleep(300);
  ok('4 押したまま描き直されても、見えたまま', (await W(host)).見える, await W(host));
  await host.mouse.up();
  await sleep(150);
  ok('5 離すと隠れる', !(await W(host)).見える && (await W(host)).伏せ, await W(host));
  await q(host, () => window.__o.onMove({ t: 'tovote' }));
  ok('前提: 投票が始まる', (await all(ctx, () => window.__s.phase === 'vote')).every(Boolean));
  await sleep(600);
  ok('6 投票になって描き直されても、隠れたまま', !(await W(host)).見える && (await W(host)).伏せ, await W(host));
  ok('7 ほかの2人は、そのあとも見えたまま', (await Promise.all(guests.map(W))).every((v) => v.見える), await Promise.all(guests.map(W)));
  await host.click('.ww-card .hold-tgl');
  ok('8 「いつも見せる」で元に戻る', (await W(host)).見える && !(await W(host)).入, await W(host));
  return { a, b };
}

async function holdJinro(ctx) {
  const { host, guests: [gst], ok, sleep, shot } = ctx, W = (p) => cardOf(p, '.jr-role', '.jr-role-name');
  await begin(ctx);
  await q(host, () => { window.__pt = []; for (const t of ['pointerdown', 'pointerup', 'pointercancel']) addEventListener(t, (e) => window.__pt.push([t, e.pointerId, e.pointerType]), true); });
  await host.click('.jr-role .hold-tgl');
  ok('前提: 役の札が伏せられる', !(await W(host)).見える, await W(host));
  const f = await fingers(host), [x, y] = await midOf(host, '.jr-role'), seen = [];
  const look = async (name, want) => { await sleep(150); const v = await W(host); seen.push([name, v.見える, v.高さ]); ok(name, v.見える === want, v); };
  await f.down(1, x, y);
  await look('1 1本目の指で押すと見える', true);
  const far = await q(host, () => { const r = document.querySelector('.cc-opps').getBoundingClientRect(); return [r.left + 2, r.bottom + 2]; }); // 札の並びの下のすき間（札を指ささない所）
  await f.down(2, ...far);
  await look('2 2本目の指で別の所を押しても見えたまま', true);
  await shot(host, 'hold-jinro-two');
  await f.up(2);
  await look('3 2本目を離しても、1本目を離すまで見えたまま', true);
  await f.down(3, x - 40, y + 4);
  await f.up(3);
  await look('4 同じ札の上を別の指でたたいても見えたまま', true);
  await f.up(1);
  await look('5 1本目を離すと隠れる', false);
  await shot(host, 'hold-jinro-shut');
  ok('5 押しても離しても札の高さは変わらない（下の物がずれない）', seen.every((v) => near(v[2], seen[0][2], 0.6)), seen);
  const pt = await q(host, () => window.__pt), ids = (t) => pt.filter((e) => e[0] === t && e[2] === 'touch').map((e) => e[1]);
  ok('前提: 指の合図は3本分がばらばらに届いている', new Set(ids('pointerdown')).size === 3 && ids('pointerup').length === 3 && ids('pointerup').at(-1) === ids('pointerdown')[0], pt);
  ok('6 相手の画面の役の札は変わらない', (await W(gst)).見える, await W(gst));
  return { seen, pt };
}

/* ---------- 指さし ---------- */
// いまの矢印: 端がどの札の上のふちに着いているかを席の番号で返す。over = 矢印が通る、ほかの人の名前の字
const arrows = (p) => q(p, () => {
  const C = [...document.querySelectorAll('.cc-opps > .cc-opp')], R = C.map((c) => c.getBoundingClientRect());
  const T = C.map((c) => { const r = document.createRange(); r.selectNodeContents(c.querySelector('.cc-opp-name')); return r.getBoundingClientRect(); });
  const top = ([x, y]) => R.findIndex((r) => x >= r.left - 1 && x <= r.right + 1 && Math.abs(y - r.top) <= 4);
  const L = [...document.querySelectorAll('.pt-line')].map((e) => {
    const m = e.getScreenCTM(), n = e.getTotalLength(), at = (d) => { const a = e.getPointAtLength(d).matrixTransform(m); return [a.x, a.y]; };
    const from = top(at(0)), to = top(at(n)), over = new Set();
    for (let d = 0; d <= n; d += 2) { const [x, y] = at(d); T.forEach((t, i) => { if (i !== from && i !== to && x >= t.left && x <= t.right && y >= t.top && y <= t.bottom) over.add(i); }); }
    return { from, to, mine: e.classList.contains('mine'), op: Number(getComputedStyle(e).opacity), over: [...over], len: Math.round(n), 頭: !!e.nextElementSibling?.classList.contains('pt-head') };
  }).sort((a, b) => a.from - b.from);
  return { L, 段: new Set(R.map((r) => Math.round(r.top))).size, 並び: R.map((r) => [Math.round(r.left), Math.round(r.top), Math.round(r.width)]), 数: C.map((c) => c.querySelector('.pt-cnt')?.textContent ?? '') };
});
const pairs = (v) => v.L.map((x) => `${x.from}>${x.to}`).join(' ');

async function pointSeven(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await begin(ctx, null, 3200);
  const seat = await Promise.all(pages.map(meOf)), page = (s) => pages[seat.indexOf(s)];
  const tap = async (s, to) => { await page(s).locator('.cc-opps > .cc-opp').nth(to).click(); await sleep(60); };
  const want = async (name, exp) => {
    const x = exp.map(([a, b]) => `${a}>${b}`).sort().join(' '), t0 = Date.now();
    let V;
    do { await sleep(250); V = await Promise.all(pages.map(arrows)); } while (!V.every((v) => pairs(v) === x) && Date.now() - t0 < 6000); // 向きが替わっただけだと本数が同じなので、結び先で待つ
    const same = ok(`${name}: 7台とも、指した人の札から相手の札の上のふちへ結ばれる`, V.every((v) => pairs(v) === x), { x, got: V.map(pairs) });
    ok(`${name}: 自分の矢印だけが濃い`, V.every((v, i) => v.L.every((a) => a.mine === (a.from === seat[i]) && a.頭)), V.map((v) => v.L.map((a) => [a.from, a.mine])));
    return same ? V : null;
  };
  for (const w of [390, 320]) {
    for (const p of pages) await p.setViewportSize({ width: w, height: 844 });
    await sleep(500);
    const v0 = await arrows(pages[0]), rows = [...new Set(v0.並び.map((r) => r[1]))].sort((a, b) => a - b), row = (i) => v0.並び.map((r, s) => (r[1] === rows[i] ? s : -1)).filter((s) => s >= 0);
    ok(`前提: 幅 ${w} で名前の札が2段より多い`, v0.段 >= 2, v0.並び);
    const A = row(0), B = row(rows.length - 1), one = A.length > 2 ? A : B;
    // 上の段 → 下の段・下の段 → 上の段・同じ段の遠い人
    const set = [[A[0], B.at(-1)], [B[0], A.at(-1)], [one.at(-1), one[0]]].filter((x, i, L) => x[0] !== x[1] && L.findIndex((y) => y[0] === x[0]) === i);
    for (const [a, b] of set) await tap(a, b);
    const V = await want(`幅 ${w}`, set);
    if (!V) return out; // 結び先が合わなければ、続けても同じ
    const cnt = Array(7).fill(0);
    for (const [, b] of set) cnt[b]++;
    ok(`幅 ${w}: 指された人の札に 👉 と数が出る`, V.every((v) => v.数.every((t, s) => t === (cnt[s] ? `👉${cnt[s]}` : ''))), V.map((v) => v.数));
    out[w] = { 段: v0.段, 並び: v0.並び, set, 通る名前: V[0].L.map((a) => [a.from, a.to, a.over]) };
    await shot(page(set[0][0]), `point7-${w}-mine`);
    await shot(page([0, 1, 2, 3, 4, 5, 6].find((s) => !set.some((x) => x[0] === s))), `point7-${w}-other`);
    for (const [a, b] of set) await tap(a, b); // もう一度押して消す
    await want(`幅 ${w}・もう一度押す`, []);
  }
  // 向きを替える: 前の矢印が消えて1本だけになる。そのまま投票へ
  await tap(0, 6);
  await want('ひとり目', [[0, 6]]);
  await tap(0, 3);
  await want('向きを替える', [[0, 3]]);
  await q(pages[0], () => window.__o.onMove({ t: 'tovote' }));
  ok('前提: 投票が始まる', (await all(ctx, () => window.__s.phase === 'vote')).every(Boolean));
  await sleep(500);
  const n = await Promise.all(pages.map((p) => q(p, () => document.querySelectorAll('.pt-line, .pt-head, .pt-cnt').length)));
  ok('投票が始まると、7台とも矢印と 👉 が全部消える', n.every((x) => x === 0), n);
  console.log('      （書き留め）' + JSON.stringify(out));
  return out;
}

async function pointJinro(ctx) {
  const { host, guests: [gst], ok, sleep, shot, pages } = ctx;
  // CPU の村人を1人、始めからやられた人にする
  await begin(ctx, (s, { cpus = [] }) => { const d = cpus.find((c) => s.roles[c] === 'villager') ?? cpus.find((c) => s.roles[c] !== 'wolf'); return { alive: s.alive.map((a, p) => a && p !== d) }; }, 3200);
  const [h, k] = await Promise.all(pages.map(meOf)), dead = await q(host, () => window.__s.alive.indexOf(false)), n = await q(host, () => window.__s.n);
  ok('前提: 8人で、CPU が1人やられている', n === 8 && dead >= 0, { n, dead });
  const other = await q(host, ([h, k]) => window.__s.alive.findIndex((a, p) => a && p !== h && p !== k), [h, k]);
  const tap = (p, to) => p.locator('.cc-opps > .cc-opp').nth(to).locator('.cc-opp-name').click();
  await tap(host, other);
  await tap(gst, h);
  const x = [`${h}>${other}`, `${k}>${h}`].sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).join(' ');
  const see = async (name) => { const V = await Promise.all(pages.map(arrows)); return ok(name, V.every((v) => pairs(v) === x), { x, got: V.map((v) => [pairs(v), v.段]) }) && V; };
  await all(ctx, () => document.querySelectorAll('.pt-line').length === 2, null, 6000);
  await sleep(400);
  const V = await see('1 昼の指さしが、2台とも同じ人から同じ人へ出る');
  await shot(host, 'pointj-host');
  await shot(gst, 'pointj-guest');
  // 発言が届いて描き直されても残る
  for (const p of pages) await mark(p);
  await q(gst, () => window.__o.onMove({ t: 'say', text: 'この人があやしいと思う', k: window.__s.said[window.__o.me], d: window.__s.day }));
  ok('前提: 発言で2台とも描き直された', (await Promise.all(pages.map((p) => redrawn(p)))).every(Boolean));
  await sleep(300);
  await see('2 発言で描き直されても、矢印が残る');
  // やられた人は指せない
  const can = await Promise.all(pages.map((p) => q(p, (d) => document.querySelectorAll('.cc-opps > .cc-opp')[d].classList.contains('pt-can'), dead)));
  await tap(host, dead);
  await sleep(700);
  ok('3 やられた人の札は押せる形でなく、押しても矢印が変わらない', !can.some(Boolean) && (await Promise.all(pages.map(arrows))).every((v) => pairs(v) === x), can);
  await q(host, () => window.__o.onMove({ t: 'tovote', d: window.__s.day }));
  ok('前提: 投票が始まる', (await all(ctx, () => window.__s.phase === 'vote')).every(Boolean));
  await sleep(400);
  const left = () => Promise.all(pages.map((p) => q(p, () => document.querySelectorAll('.pt-line, .pt-head, .pt-cnt').length)));
  ok('4 投票が始まると、2台とも矢印が消える', (await left()).every((c) => c === 0), await left());
  // 夜まで進めても出ない
  for (let i = 0; i < 40 && (await q(host, () => window.__s.phase)) === 'vote'; i++) { for (const p of pages) await q(p, () => { const s = window.__s, o = window.__o; if (o.canMove && s.phase === 'vote') o.onMove({ t: 'vote', to: s.cands.find((c) => c !== o.me && s.roles[c] === 'villager') ?? s.cands.find((c) => c !== o.me), v: s.vote, d: s.day }); }); await sleep(400); }
  const ph = await q(host, () => window.__s.phase);
  await sleep(500);
  ok('5 夜になっても矢印は無い', ph === 'night' && (await left()).every((c) => c === 0), { ph, left: await left() });
  await shot(host, 'pointj-night');
  return { h, k, other, dead, 段: V && V[0].段, 通る名前: V && V[0].L.map((a) => [a.from, a.to, a.over]) };
}

/* ---------- 汚い言葉のふるい ---------- */
// 一覧の言葉を入れた文（言葉そのものは、ここにも書き出しにも出さない）
const badOf = (kind, make = (w) => w) => SHORT.words.filter((x) => x.length === 1).map(([w]) => make(w)).find((t) => isBad(t, kind));
const states = (ctx) => Promise.all(ctx.pages.map((p) => q(p, () => JSON.stringify(window.__s))));
// 欄に打って送ると、お知らせが出て止まり、字が残り、どの画面も変わらない
async function stopped(ctx, p, name, input, text, send) {
  const was = await states(ctx);
  await q(p, () => { document.getElementById('toast').innerHTML = ''; });
  await p.fill(input, text);
  await send();
  const note = await waitFor(p, (t) => document.getElementById('toast').textContent.includes(t), BAD_TEXT_NOTE, 2000);
  await ctx.sleep(900);
  const now = await states(ctx), val = await p.inputValue(input).catch(() => null);
  const seen = await Promise.all(ctx.pages.map((x) => q(x, (t) => document.getElementById('board').innerText.includes(t), text)));
  ctx.ok(`${name}: お知らせが出て、送られない（どの画面の局面も変わらない）`, note && now.every((x, i) => x === was[i]), { note, same: now.map((x, i) => x === was[i]) });
  ctx.ok(`${name}: 打った字が欄に残り、どの画面の盤にも出ない`, val === text && !seen.some(Boolean), { left: val === text, seen });
}
const btn = (p, text, box = '#board') => p.locator(`${box} button`, { hasText: text }).first().click({ timeout: 5000 });
// ウミガメの出題者と回答者の画面
const umiPages = async (ctx) => { const s = await q(ctx.host, () => window.__s.setter), i = (await Promise.all(ctx.pages.map(meOf))).indexOf(s); return [ctx.pages[i], ctx.pages[1 - i]]; };
const ASK = '#board textarea[data-k="ask"]';

async function badUmi(ctx) {
  const { ok, sleep, shot } = ctx, bad = badOf('sentence', (w) => `その人は${w}と言いましたか`);
  ok('前提: 一覧の言葉を入れた文がふるいに当たる', !!bad);
  await begin(ctx);
  const [S, A] = await umiPages(ctx), Q = '#board .um-own textarea[data-k="q"]', T = '#board .um-own textarea[data-k="a"]', go = () => btn(S, 'この問題で始める', '#board .um-own');
  await S.click('#board .um-own summary');
  await S.fill(T, '傘を持っていたから');
  await stopped(ctx, S, '1 自分で作る問題の文', Q, bad, go);
  await S.locator(Q).scrollIntoViewIfNeeded();
  await shot(S, 'bad-umi-own');
  const story = '雨の日に、男は外を歩いたのにぬれなかった。なぜか。';
  await S.fill(Q, story);
  await stopped(ctx, S, '2 自分で作る答えの文', T, bad, go);
  await S.fill(T, '傘を持っていたから');
  await go();
  ok('3 直した文なら始まり、2台に同じ問題が出る', (await all(ctx, (t) => window.__s.phase === 'ask' && document.querySelector('.um-q').textContent === t, story)).every(Boolean));
  await sleep(500);
  await stopped(ctx, A, '4 質問', ASK, bad, () => btn(A, '質問する'));
  await shot(A, 'bad-umi-ask');
  await stopped(ctx, A, '5 解答', ASK, bad, () => btn(A, '答えを言う'));
  await A.fill(ASK, '男は傘を持っていましたか');
  await btn(A, '質問する');
  ok('6 直した質問は送れて、2台に出る', (await all(ctx, () => window.__s.pending?.text === '男は傘を持っていましたか' && document.querySelector('.um-pending')?.textContent.includes('男は傘を持っていましたか'))).every(Boolean));
}

async function badUmiLate(ctx) {
  const { host, ok, sleep, shot } = ctx, bad = badOf('sentence', (w) => `その人は${w}と言いましたか`);
  await grabState(host, 'umigame');
  await q(host, () => { const G = window.__G, f = G.referee; G.referee = function (s) { const r = f.call(this, s); return r && { ...r, ms: 11000 }; }; }); // 5分の時計を11秒にする
  await begin(ctx);
  const [S, A] = await umiPages(ctx);
  await btn(S, 'この問題で始める');
  ok('前提: 質問の番になる', (await all(ctx, () => window.__s.phase === 'ask')).every(Boolean));
  await sleep(400);
  await stopped(ctx, A, '1 質問', ASK, bad, () => btn(A, '質問する'));
  ok('前提: そのまま時間切れになって、欄が作り直された', !(await q(A, () => window.__s.timeUp)) && await waitFor(A, () => window.__s.timeUp === true && document.querySelector('.um-act').textContent.includes('最後の解答'), null, 20000));
  await sleep(300);
  const v = await A.inputValue(ASK);
  ok('2 作り直された欄にも、打った字が残る', v === bad, v.length);
  await shot(A, 'bad-umi-late');
}

async function badWw(ctx) {
  const { host, ok, sleep, shot, pages } = ctx, bad = badOf('short');
  await begin(ctx);
  const wolf = await q(host, () => window.__s.wolves[0]), seat = await Promise.all(pages.map(meOf)), W = pages[seat.indexOf(wolf)];
  await q(host, () => window.__o.onMove({ t: 'tovote' }));
  ok('前提: 投票が始まる', (await all(ctx, () => window.__s.phase === 'vote')).every(Boolean));
  for (const p of pages) await q(p, (w) => { const s = window.__s, o = window.__o; o.onMove({ t: 'vote', v: s.vote, to: o.me === w ? s.cands.find((c) => c !== w) : w }); }, wolf);
  ok('前提: ウルフが最後の答えを書く番になる', (await all(ctx, () => window.__s.phase === 'guess', null, 15000)).every(Boolean));
  await W.waitForSelector('#board .ww-guess input', { timeout: 8000 });
  await sleep(300);
  await stopped(ctx, W, '1 ウルフの最後の答え', '#board .ww-guess input', bad, () => btn(W, '答える'));
  await shot(W, 'bad-ww');
  await W.fill('#board .ww-guess input', 'りんごジャム');
  await btn(W, '答える');
  ok('2 直した答えは送れて、3台とも答え合わせになる', (await all(ctx, () => window.__s.phase === 'judge' && window.__s.guess === 'りんごジャム' && document.getElementById('board').innerText.includes('りんごジャム'))).every(Boolean));
}

async function badOekaki(ctx) {
  const { ok, shot, pages } = ctx, bad = badOf('short'), I = '#board .oe-form input';
  await begin(ctx);
  ok('前提: 描く番になる', (await all(ctx, () => window.__s.phase === 'draw', null, 15000)).every(Boolean));
  const turn = await q(pages[0], () => window.__s.turn), seat = await Promise.all(pages.map(meOf)), G = pages[seat.findIndex((s) => s !== turn)];
  await stopped(ctx, G, '1 当てる人の答え', I, bad, () => G.press(I, 'Enter'));
  await shot(G, 'bad-oekaki');
  await G.fill(I, 'ちがうもの');
  await G.press(I, 'Enter');
  ok('2 直した答えは送れて、2台の盤に出る', (await all(ctx, () => document.getElementById('board').innerText.includes('ちがうもの'))).every(Boolean));
}

/* ---------- ウミガメの残りの質問 ---------- */
const leftOf = (p) => q(p, () => document.querySelector('.um-left')?.textContent ?? null);
const replyWith = async (ctx, S, A, text, r) => {
  await A.fill(ASK, text);
  await btn(A, '質問する');
  ctx.ok('前提: 質問が出題者に届く', await waitFor(S, (t) => window.__s?.pending?.text === t || document.querySelector('.um-pending')?.textContent.includes(t), text, 8000));
  await ctx.sleep(200);
  await S.locator('#board .um-act button').getByText(r, { exact: true }).click({ timeout: 5000 });
};
async function umiLeft(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await begin(ctx);
  const [S, A] = await umiPages(ctx), same = (n) => all(ctx, (n) => document.querySelector('.um-left')?.textContent === `残りの質問 ${n}回（全員で）`, n);
  await btn(S, 'この問題で始める');
  ok('1 問題が出ると、2台とも「残りの質問 20回（全員で）」', (await same(20)).every(Boolean), await Promise.all(pages.map(leftOf)));
  for (const [i, [text, r]] of [['男は1人でしたか', 'はい'], ['夜の出来事ですか', '部分的にはい'], ['お金が関係しますか', 'いいえ']].entries()) {
    await replyWith(ctx, S, A, text, r);
    ok(`${i + 2} 「${r}」で答えると、2台とも ${19 - i}回になる`, (await same(19 - i)).every(Boolean), await Promise.all(pages.map(leftOf)));
  }
  await sleep(300);
  await shot(S, 'umi-left-setter');
  await shot(A, 'umi-left-asker');
  // 回答者・出題者の順に読み込み直す
  for (const [who, p] of [['回答者', A], ['出題者', S]]) {
    await p.reload();
    await p.waitForSelector('#board .um-left', { timeout: 20000 });
    await sleep(1200);
    ok(`5 ${who}の画面を読み込み直しても 17回`, (await same(17)).every(Boolean), await Promise.all(pages.map(leftOf)));
    await grabState(p, 'umigame');
  }
  await sleep(600);
  await replyWith(ctx, S, A, '動物が出てきますか', '関係ありません');
  ok('6 読み込み直したあとも、続きから2台とも 16回になる', (await same(16)).every(Boolean), await Promise.all(pages.map(leftOf)));
}

async function umiLast(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await begin(ctx, () => ({ limit: 2 }));
  const [S, A] = await umiPages(ctx), left = () => Promise.all(pages.map(leftOf));
  await btn(S, 'この問題で始める');
  ok('前提: 残り2回で始まる', (await all(ctx, () => document.querySelector('.um-left')?.textContent.includes('残りの質問 2回'))).every(Boolean), await left());
  await sleep(400);
  await replyWith(ctx, S, A, '男は1人でしたか', 'はい');
  ok('1 1回答えると残り1回', (await all(ctx, () => document.querySelector('.um-left')?.textContent.includes('残りの質問 1回'))).every(Boolean), await left());
  await replyWith(ctx, S, A, '夜の出来事ですか', 'いいえ');
  ok('2 使い切ると、2台とも「質問を使い切りました。最後の解答（あと1人）」', (await all(ctx, () => document.querySelector('.um-left')?.textContent === '質問を使い切りました。最後の解答（あと1人）')).every(Boolean), await left());
  await sleep(300);
  const act = await q(A, () => document.querySelector('.um-act').innerText.replace(/\s+/g, ' '));
  ok('3 回答者は、質問はもうできず、解答かパスだけになる', !act.includes('質問する') && act.includes('答えを言う') && act.includes('パス') && act.includes('あなたの番はこれが最後'), act);
  await shot(A, 'umi-last-asker');
  await shot(S, 'umi-last-setter');
  await A.fill(ASK, 'ぜんぶ夢だった');
  await btn(A, '答えを言う');
  await S.waitForSelector('#board .um-act button:has-text("ちがいます")', { timeout: 8000 });
  await btn(S, 'ちがいます');
  ok('4 最後の解答が外れると、2台とも出題者の勝ちで終わる', (await all(ctx, () => window.__s.phase === 'end' && window.__s.winner === window.__s.setter)).every(Boolean));
  ok('5 終わったあとは「質問を使い切りました」だけになる', (await all(ctx, () => document.querySelector('.um-left')?.textContent === '質問を使い切りました', null, 4000)).every(Boolean), await left());
}

/* ---------- 以心伝心の「この人を隠す」 ---------- */
const HID = '🙈 隠した人';
// 部屋のメニューの名前の札を押し、小窓の「隠す」か「隠すのをやめる」を押す
async function hide(ctx, p, name, label) {
  await q(p, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); });
  await ctx.sleep(300);
  await p.locator('li.can-profile', { hasText: name }).first().click({ timeout: 5000 });
  await p.locator('.profile-pop button', { hasText: label }).first().click({ timeout: 5000 });
  await ctx.sleep(300);
  await q(p, () => { const d = document.querySelector('details.play-menu'); if (d?.open) d.querySelector('summary').click(); scrollTo(0, 0); });
}
async function hideIshin(ctx) {
  const { host, guests: [gst], ok, sleep, shot, pages } = ctx;
  await grabState(host, 'ishin');
  await q(host, () => { const G = window.__G; G.cpuDelay = () => 250; G.cpu = (s, p) => (s.phase === 'open' && !s.said[p] ? { t: 'ans', q: s.q, text: 'ふが' + 'あいうえ'[p] } : null); }); // CPU どうしはそろわない
  await begin(ctx, null, 1500);
  const [h, k] = await Promise.all(pages.map(meOf)), c = [0, 1, 2, 3].find((p) => p !== h && p !== k), MASK = '（隠している人の言葉）';
  const see = (p) => q(p, () => ({ 盤: document.getElementById('board').innerText.replace(/\s+/g, ' ') + ' ' + document.getElementById('status').innerText.replace(/\s+/g, ' '), 札: [...document.querySelectorAll('.flip-card')].map((e) => [e.querySelector('.fc-front').textContent, e.querySelector('.fc-name').textContent]), 点: [...document.querySelectorAll('.cc-opp .pt-score')].map((e) => parseInt(e.textContent, 10)), 名前: [...document.querySelectorAll('.cc-opp-name')].map((e) => e.textContent) }));
  const say = (p, text) => p.fill('#board form input', text).then(() => p.press('#board form input', 'Enter'));
  const open = (n) => all(ctx, (n) => window.__s?.phase === 'open' && window.__s.q === n && !!document.querySelector('#board form input'), n, 20000);
  const shown = (n) => all(ctx, (n) => window.__s?.phase === 'shown' && window.__s.q === n, n, 20000);
  ok('前提: 1問目が出る', (await open(0)).every(Boolean));
  await hide(ctx, host, 'ゲスト1', '隠す');
  const a = await see(host), b = await see(gst);
  ok('1 書いている間: 隠した人の画面だけで、名前の札が 🙈 になる（入力欄は残る）', a.名前[k] === HID && !a.盤.includes('ゲスト1') && await q(host, () => !!document.querySelector('#board form input')), a);
  ok('2 隠された人の画面は変わらない', b.名前[h] === 'ホスト' && !b.盤.includes('🙈'), b);
  // 1問目: 2人が同じ答え（そろって点）
  await say(host, 'ほげほげ');
  await say(gst, 'ほげほげ');
  ok('前提: 1問目の答えを見せる', (await shown(0)).every(Boolean));
  await sleep(2600);
  const v = await Promise.all(pages.map(see));
  ok('3 答えの札: 隠した人の名前が 🙈 に、答えが「隠している人の言葉」になり、ほかの人の札はそのまま', v[0].札[k][1] === HID && v[0].札[k][0] === MASK && v[0].札[h][0] === 'ほげほげ' && v[0].札[c][0] === 'ふが' + 'あいうえ'[c] && !v[0].盤.includes('ゲスト1'), v[0]);
  ok('4 隠された人の画面の札は、ふつうに出る', v[1].札[h][0] === 'ほげほげ' && v[1].札[h][1] === 'ホスト' && !/🙈|隠して/.test(v[1].盤), v[1]);
  ok('5 そろった点は、2台とも同じだけ付く（隠しても数える）', v.every((x) => x.点.every((n, p) => n === (p === h || p === k ? 1 : 0))), v.map((x) => x.点));
  await shot(host, 'hide-ishin-shown');
  await shot(gst, 'hide-ishin-guest');
  // 2問目: 隠した人だけが違う答え
  ok('前提: 2問目が出る', (await open(1)).every(Boolean));
  await say(host, 'ふが' + 'あいうえ'[c]);
  await say(gst, 'ぴよぴよ');
  ok('前提: 2問目の答えを見せる', (await shown(1)).every(Boolean));
  await sleep(1500);
  const w = await see(host);
  ok('6 隠した人だけの答えは、まとめの欄にも出ない', !w.盤.includes('ぴよぴよ') && w.盤.includes(HID) && w.盤.includes(MASK), w.盤);
  await hide(ctx, host, HID, '隠すのをやめる');
  const u = await see(host);
  ok('7 「隠すのをやめる」で、名前も答えも戻る', u.札[k][0] === 'ぴよぴよ' && u.札[k][1] === 'ゲスト1' && !/🙈|隠して/.test(u.盤), u);
  await shot(host, 'hide-ishin-back');
  return { 点: v.map((x) => x.点) };
}

/* ---------- 王様ゲームの仕返し ---------- */
async function kingRevenge(ctx) {
  const { host, guests: [gst], ok, sleep, shot, pages } = ctx;
  await grabState(host, 'ousama');
  // CPU は王様なら window.__order の命令、指名されたら window.__ok のとおり
  await q(host, () => { const G = window.__G; G.cpuDelay = () => 700; G.cpu = (s, p) => (!G.canAct(s, p) ? null : s.phase === 'pick' ? { t: 'order', i: s.i, ...window.__order(s) } : { t: 'done', i: s.i, ok: true, v: 45 }); });
  // 王様の順を 人A・人B・CPU・人A・人B・CPU にし、番号は席の順、お題は連打にそろえる
  await begin(ctx, (s, { cpus = [] }) => {
    const c = cpus[0], H = [0, 1, 2].filter((p) => p !== c), kings = [H[0], H[1], c, H[0], H[1], c];
    return { kings, nums: kings.map((k) => { let n = 0; return [0, 1, 2].map((p) => (p === k ? 0 : ++n)); }), cands: kings.map(() => ['renda', 'don', 'maru']) };
  });
  const seat = await Promise.all(pages.map(meOf)), c = [0, 1, 2].find((p) => !seat.includes(p)), pg = (p) => pages[seat.indexOf(p)];
  const names = await q(host, () => window.__o.names.map((n) => n.replace(/^🤖/, '')));
  const nameOn = (x, p) => (x === p ? 'あなた' : names[x]); // p の画面での x の名前
  const face = (p) => q(p, () => [...document.querySelectorAll('.ou-who')].map((e) => ({ 数: e.querySelector('.ou-cnt').textContent, 新: !!e.querySelector('.ou-new') })));
  const last = (p) => q(p, () => document.querySelector('.ou-last').innerText.replace(/\s+/g, ' '));
  const at = (i, phase) => all(ctx, ([i, phase]) => window.__s.i === i && window.__s.phase === phase, [i, phase], 15000);
  // 王様の画面で、番号・連打・難しさを押して命令する
  const command = async (i, to, lv) => {
    const s = await q(host, () => window.__s), K = pg(s.kings[i]), opt = (row, t) => K.locator('.ou-row').nth(row).locator('.ou-opt', { hasText: t }).click();
    await K.waitForSelector('.ou-opt', { timeout: 8000 });
    await opt(0, `${s.nums[i][to]}番`);
    await opt(1, '連打');
    await opt(2, lv);
    const warn = await q(K, () => document.querySelector('.ou-warn')?.textContent ?? '');
    if (i === 0) { ok('1 「鬼」を選ぶと、王様の画面に「仕返しあり」の一言が出る', warn.includes('仕返しあり'), warn); await shot(K, 'king-pick'); }
    await K.locator('#board button', { hasText: '命令する' }).click();
    ok(`前提: ${i + 1}回目の命令が2台に届く`, (await at(i, 'play')).every(Boolean));
  };
  // 指名された人の画面で、ボタンを n 回たたく
  const tap = (p, n) => q(p, async (n) => {
    for (let i = 0; i < 60 && !document.querySelector('.ou-area .ou-tap'); i++) await new Promise((r) => setTimeout(r, 100));
    const b = document.querySelector('.ou-area .ou-tap'), r = b.getBoundingClientRect(), o = { clientX: r.left + 9, clientY: r.top + 9, pointerId: 5, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true };
    for (let i = 0; i < n; i++) { b.dispatchEvent(new PointerEvent('pointerdown', o)); b.dispatchEvent(new PointerEvent('pointerup', o)); await new Promise((r) => setTimeout(r, 60)); }
  }, n);
  const marks = [0, 0, 0];
  const check = async (i, name, { king, target, success, rev }) => {
    ok(`前提: ${i + 1}回目が終わる`, (await at(i + 1, i + 1 < 6 ? 'pick' : 'end')).every(Boolean));
    await sleep(350);
    const F = await Promise.all(pages.map(face));
    if (!success) marks[target]++;
    if (rev) marks[king]++;
    const L = await Promise.all(pages.map(last)), want = (p) => `仕返し！ 👑${nameOn(king, p)}に落書き +1`;
    const said = ok(`${name}: ${rev ? '2台とも「仕返し！ 👑◯◯に落書き +1」が出る' : '「仕返し」は出ない'}`, L.every((t, j) => (rev ? t.includes(want(seat[j])) && t.includes('成功！') : !t.includes('仕返し'))), L);
    const fit = ok(`${name}: 落書きの数が2台とも合う`, F.every((f) => f.every((x, p) => x.数 === (marks[p] ? `落書き ${marks[p]}` : ''))), { marks, F });
    return [fit, said, !rev || ok(`${name}: 新しい落書きは王様の顔だけに描かれる（2台とも）`, F.every((f) => f.every((x, p) => x.新 === (p === king))), F)].every(Boolean);
  };
  const [A, B] = await q(host, () => window.__s.kings);
  await command(0, B, '鬼');
  await tap(pg(B), 46);
  if (!(await check(0, '2 人が王様・人が鬼を成功', { king: A, target: B, success: true, rev: true }))) return null; // ここで崩れたら、続けても数が合わないだけなので終える
  await shot(pg(A), 'king-rev-a');
  await shot(pg(B), 'king-rev-b');
  await command(1, A, '鬼');
  await tap(pg(A), 46);
  await q(host, (a) => { window.__order = (s) => ({ num: s.nums[s.i][a], ch: 0, lv: 2 }); }, A); // 次の CPU の王様は、鬼で A を指名する
  await check(1, '3 王様と受けた人が入れ替わっても', { king: B, target: A, success: true, rev: true });
  ok('前提: CPU の王様の命令が届く', (await at(2, 'play')).every(Boolean));
  await tap(pg(A), 3);
  await q(host, (b) => { window.__order = (s) => ({ num: s.nums[s.i][b], ch: 0, lv: 1 }); }, B);
  await check(2, '4 鬼で失敗したとき', { king: c, target: A, success: false, rev: false });
  await command(3, c, '鬼');
  await check(3, '5 CPU が鬼を成功', { king: A, target: c, success: true, rev: true });
  await command(4, A, 'やさしい');
  await tap(pg(A), 28);
  await check(4, '6 鬼でない成功', { king: B, target: A, success: true, rev: false });
  ok('前提: 最後の命令が届く', (await at(5, 'play')).every(Boolean));
  await tap(pg(B), 2);
  await check(5, '7 ふつうの失敗', { king: c, target: B, success: false, rev: false });
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ marks: window.__s.marks, res: window.__G.result(window.__s) }))));
  const place = marks.map((v) => 1 + marks.filter((x) => x < v).length);
  ok('8 終わりの落書きの数と順位が、2台で同じ（落書きの少ない順）', fin.every((f) => JSON.stringify(f.marks) === JSON.stringify(marks) && JSON.stringify(f.res.place) === JSON.stringify(place)), { marks, place, fin });
  await sleep(2500);
  await shot(host, 'king-end-host');
  await shot(gst, 'king-end-guest');
  return { A, B, c, marks, place };
}

/* ---------- ためてビームのかばう ---------- */
// 描き替えごとに、帯・ビーム・印・粒・札の数を window.__b に書き留める
const armBeam = (p) => q(p, () => {
  window.__b = [];
  const f = () => {
    const G = document.querySelector('.tb-players'), B = G?.getBoundingClientRect();
    if (G?.querySelector('.tbm-rays')) {
      const line = (e) => { const c = getComputedStyle(e), L = parseFloat(c.strokeDasharray), v = (k) => Number(e.getAttribute(k)); return { from: [v('x1'), v('y1')], to: [v('x2'), v('y2')], k: L ? 1 - parseFloat(c.strokeDashoffset) / L : 0, op: Number(c.opacity), big: e.classList.contains('big') }; };
      const box = (e) => { const r = e.getBoundingClientRect(); return [r.left - B.left, r.top - B.top, r.right - B.left, r.bottom - B.top].map((v) => Math.round(v * 10) / 10); };
      window.__b.push({ t: performance.now(), r: window.__s.last?.round, band: [...G.querySelectorAll('.tbm-band')].map(line), ray: [...G.querySelectorAll('.tbm-ray')].map(line),
        fx: [...G.querySelectorAll('.tbm-fx')].map((e) => ({ c: e.className, t: e.textContent, x: parseFloat(e.style.left), y: parseFloat(e.style.top), op: Number(getComputedStyle(e).opacity) })),
        dot: [...G.querySelectorAll('.tbm-dot')].filter((e) => Number(getComputedStyle(e).opacity) > 0.3).length, now: Number(getComputedStyle(G.querySelector('.tbm-now') ?? G).opacity) > 0.5 && !!G.querySelector('.tbm-now'),
        shake: [...G.querySelectorAll('.tb-player.shake')].map((e) => Number(e.dataset.p)), card: Object.fromEntries([...G.querySelectorAll('.tb-player')].map((e) => [e.dataset.p, box(e)])) });
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
// 動きの始まった順（名前と、いちばん初めからの ms）
function beamOrder(L) {
  const t0 = L[0]?.t, first = (f) => { const x = L.find(f); return x ? Math.round(x.t - t0) : null; }, fx = (c) => first((x) => x.fx.some((e) => e.c.includes(c) && e.op > 0.3));
  const E = { 帯: first((x) => x.band.some((b) => b.k > 0.1)), ビーム: first((x) => x.ray.some((b) => b.k > 0.05)), 印: fx('shield'), 爆発: fx('spark'), 粒: first((x) => x.dot > 0), 新しい数: first((x) => x.now) };
  return { E, 順: Object.entries(E).filter(([, v]) => v !== null).sort((a, b) => a[1] - b[1]).map(([k]) => k).join(' → ') };
}
async function beamCover(ctx) {
  const { host, guests: [gst], ok, sleep, shot, pages } = ctx;
  await grabState(host, 'tamebeam');
  await q(host, () => { window.__plan = {}; const G = window.__G; G.cpuDelay = () => 300; G.cpu = (s, p) => ({ t: 'act', r: s.round, ...(window.__plan[p] ?? { a: 'charge' }) }); });
  // CPU の名前は、顔の絵に替わると札の中で折り返す長さにそろえる（札の高さが変わるので、線を引く所を測る時が早いとずれる）
  for (const p of pages) { await grabState(p, 'tamebeam'); await q(p, () => { const G = window.__G, r = G.render; G.render = function (root, s, o) { return r.call(this, root, s, { ...o, names: o.names.map((n) => (n.startsWith('🤖') ? '🤖プログラ' : n)) }); }; }); }
  await host.click('[data-keep="cpu-plus"]'); // 人2人と CPU 2体（チーム戦は偶数にそろう）
  await begin(ctx, null, 3800);
  const seat = await Promise.all(pages.map(meOf)), [H, K] = seat, S4 = [0, 1, 2, 3], foe = (a, b) => a % 2 !== b % 2, mate = (p) => S4.find((x) => x !== p && !foe(x, p)), split = foe(H, K);
  const names = await q(host, () => window.__o.names.map((n) => n.replace(/^🤖/, ''))), nameOn = (x, p) => (x === p ? 'あなた' : names[x]), pg = (p) => pages[seat.indexOf(p)];
  ok('前提: 4人で赤白2人ずつ', (await q(host, () => window.__s.n)) === 4, [seat, names]);
  // 1回分: moves = { 席: [技, 相手] }。人は画面のボタン、CPU は決めた手。書いていない席は「ため」
  const ICON = { charge: '🔋', beam: '⚡', big: '💥', cover: '🤝' };
  const round = async (moves = {}, snap = null) => {
    const r = await q(host, () => window.__s.round);
    await q(host, (m) => { window.__plan = m; }, Object.fromEntries(Object.entries(moves).filter(([p]) => !seat.includes(Number(p))).map(([p, [a, to]]) => [p, { a, to }])));
    for (const p of pages) await q(p, () => { window.__b = []; });
    for (const p of seat) {
      const [a, to] = moves[p] ?? ['charge'];
      await pg(p).locator('.tb-choice', { hasText: ICON[a] }).first().click({ timeout: 8000 });
      if (a === 'beam' || a === 'big') await pg(p).locator('.tb-pick .tb-choice', { hasText: nameOn(to, p) }).first().click({ timeout: 5000 });
    }
    const pics = snap ? pages.map(async (p, i) => { await waitFor(p, () => [...document.querySelectorAll('.tbm-fx.shield, .tbm-fx.spark')].some((e) => Number(getComputedStyle(e).opacity) > 0.6), null, 12000); await shot(p, `${snap}-${i ? 'guest' : 'host'}`); }) : [];
    ok(`前提: ${r}回目が一斉に開く`, (await all(ctx, (r) => window.__s.round === r + 1 || window.__s.last?.round === r, r, 12000)).every(Boolean));
    await Promise.all(pics);
    await sleep(snap ? 2300 : 500);
  };
  for (const p of pages) await armBeam(p);
  const lastOf = (p) => q(p, () => document.querySelector('.tb-last').innerText.replace(/\s+/g, '')); // CPU の名前の前の顔の絵で空きが入るので、空きは抜いて比べる
  const stat = (p, x) => q(p, (x) => { const e = document.querySelector(`.tb-player[data-p="${x}"] .tb-stat`), old = e.querySelector('.tbm-was'), t = e.innerText; return (old && Number(getComputedStyle(old).opacity) < 0.5 ? t.replace(old.textContent, '') : t).replace(/\s+/g, ' '); }, x); // 消えた前の数は抜く
  const touch = (b, [x, y]) => Math.min(Math.abs(x - b[0]), Math.abs(x - b[2]), Math.abs(y - b[1]), Math.abs(y - b[3])) < 2 && x > b[0] - 2 && x < b[2] + 2 && y > b[1] - 2 && y < b[3] + 2;
  const out = { split };
  await round();
  // (a) ホストが味方をかばって防ぐ
  const T1 = mate(H), C1 = split ? K : S4.find((x) => foe(x, H));
  await round({ [H]: ['cover', T1], [C1]: ['beam', T1] }, 'beam-cover');
  const ord = [];
  for (const [i, p] of pages.entries()) {
    const me = seat[i], t = await lastOf(p), L = await q(p, () => window.__b), R = beamOrder(L), ray = L.flatMap((x) => x.ray.map((e) => ({ ...e, card: x.card }))).at(-1), sh = L.flatMap((x) => x.fx).find((e) => e.c.includes('shield')), band = L[0].band[0];
    ord.push(R);
    ok(`1 ${nm(i)}: 帯の字に「◯◯が◯◯をかばって防いだ」と「かばって ため +1」`, t.includes(`${nameOn(C1, me)}のビーム→${nameOn(H, me)}が${nameOn(T1, me)}をかばって防いだ`) && t.includes(`${nameOn(H, me)}はかばってため+1`), t);
    ok(`2 ${nm(i)}: かばう帯が先に伸び、そのあとビーム → 🤝 → 光の粒 → 新しい数の順に出る`, R.E.帯 < R.E.ビーム && R.E.ビーム <= R.E.印 && R.E.印 < R.E.粒 && R.E.粒 < R.E.新しい数, R);
    ok(`3 ${nm(i)}: ビームは守られた人の札のふちで止まり、そこに 🤝 が出る`, ray && !ray.big && touch(ray.card[T1], ray.to) && sh?.t === '🤝' && near(sh.x, ray.to[0], 2) && near(sh.y, ray.to[1], 2), { to: ray?.to, card: ray?.card[T1], sh });
    ok(`4 ${nm(i)}: 帯はかばった人の札から守られた人の札へ`, band && [[H, band.from], [T1, band.to]].every(([s, [x, y]]) => near(x, (L[0].card[s][0] + L[0].card[s][2]) / 2, 2) && near(y, (L[0].card[s][1] + L[0].card[s][3]) / 2, 2)), band);
    ok(`5 ${nm(i)}: かばった人のためが 2、ライフはだれも減らない`, (await stat(p, H)).includes('ため 2') && (await Promise.all(S4.map((x) => stat(p, x)))).every((x) => x.includes('❤️ 3')), await Promise.all(S4.map((x) => stat(p, x))));
  }
  out.防いだ = ord.map((x) => x.E);
  ok('6 動きの順が2台で同じ', ord[0].順 === ord[1].順, ord);
  await round();
  // (b) ゲストが味方をかばうが、大ビームに破られる
  const T2 = mate(K), C2 = split ? H : S4.find((x) => foe(x, K) && x !== C1);
  await round({ [K]: ['cover', T2], [C2]: ['big', T2] }, 'beam-break');
  const ob = [];
  for (const [i, p] of pages.entries()) {
    const me = seat[i], t = await lastOf(p), L = await q(p, () => window.__b), R = beamOrder(L), ray = L.flatMap((x) => x.ray.map((e) => ({ ...e, card: x.card }))).at(-1), c = ray?.card[T2];
    ob.push(R);
    ok(`7 ${nm(i)}: 帯の字に「…に当たった！（◯◯のかばいを破った）」`, t.includes(`${nameOn(C2, me)}の大ビーム→${nameOn(T2, me)}に当たった！（${nameOn(K, me)}のかばいを破った）`) && !t.includes('ため+1'), t);
    ok(`8 ${nm(i)}: かばう帯 → 大ビーム → 割れる 🤝 → 札のまん中で 💥`, R.E.帯 < R.E.ビーム && R.E.ビーム <= R.E.印 && R.E.印 < R.E.爆発 && R.E.粒 === null && L.some((x) => x.fx.some((e) => e.c.includes('break') && e.t === '🤝')) && ray?.big && near(ray.to[0], (c[0] + c[2]) / 2, 2) && near(ray.to[1], (c[1] + c[3]) / 2, 2), { R, to: ray?.to, c });
    ok(`9 ${nm(i)}: 当たった人の札だけが揺れ、ライフが 3 から 2 に減る`, L.some((x) => x.shake.includes(T2)) && L.every((x) => x.shake.every((s) => s === T2)) && (await stat(p, T2)).includes('❤️ 2') && (await Promise.all(S4.filter((x) => x !== T2).map((x) => stat(p, x)))).every((x) => x.includes('❤️ 3')), await Promise.all(S4.map((x) => stat(p, x))));
  }
  out.破った = ob.map((x) => x.E);
  ok('10 動きの順が2台で同じ', ob[0].順 === ob[1].順, ob);
  const fin = await Promise.all(pages.map((p) => q(p, () => JSON.stringify([window.__s.life, window.__s.charge, window.__s.round]))));
  ok('11 2台の局面がそろう', fin[0] === fin[1], fin);
  console.log('      （書き留め）' + JSON.stringify(out));
  return out;
}

/* ---------- 輪投げ ---------- */
// 飛んでいる輪（影の楕円）・結果の字・札の点を、描き替えごとに書き留める
const armRing = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype, el = P.ellipse, fill = P.fill, text = P.fillText;
  let last = null, fx = false;
  window.__ring = []; window.__say = []; window.__chip = []; window.__info = []; window.__fx = [];
  P.ellipse = function (...a) { last = a; return el.apply(this, a); };
  P.fill = function (...a) { const W = this.canvas.clientWidth; if (last && this.fillStyle === 'rgba(0, 0, 0, 0.18)') window.__ring.push([performance.now(), last[0] / W, last[1] / W]); last = null; return fill.apply(this, a); };
  P.fillText = function (...a) { if (/横取り|かかった|おしい|はずれ/.test(a[0]) && window.__say.at(-1)?.[1] !== a[0]) window.__say.push([performance.now(), a[0]]); return text.apply(this, a); };
  const f = () => {
    const t = performance.now(), c = [...document.querySelectorAll('.cc-opp .pt-score')].map((e) => parseInt(e.textContent, 10)).join(), i = document.querySelector('.wn-info')?.textContent ?? '';
    if (window.__chip.at(-1)?.[1] !== c) window.__chip.push([t, c]);
    if (window.__info.at(-1)?.[1] !== i) window.__info.push([t, i]);
    if (document.querySelector('.turn-fx')) { if (!fx) window.__fx.push(t); fx = true; } else fx = false; // 「あなたのターン」の帯が出た時刻
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
// 手もとから (x, y) へ、なでて投げる（落ちる所から、なでる速さと向きを逆算する。ばらつきの乱数だけ真ん中に固定する）
const toss = (p, x, y, sx) => q(p, ([x, y, sx]) => {
  const c = document.querySelector('.ac-canvas'), r = c.getBoundingClientRect(), dx = x - sx, dy = 1.42 - y, sp = (Math.hypot(dx, dy) - 0.25) / 0.36 + 0.5, a = Math.atan2(dx, dy), T = 90, t0 = performance.now();
  const ev = (type, t) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: r.left + (sx + Math.sin(a) * sp * (t - T) / 1000) * r.width, clientY: r.top + (1.46 - Math.cos(a) * sp * t / 1000) * r.width }));
  ev('pointerdown', 0);
  for (let t = 10; t < T; t += 10) { while (performance.now() - t0 < t); ev('pointermove', t); }
  while (performance.now() - t0 < T);
  const R = Math.random;
  Math.random = () => 0.5;
  try { ev('pointerup', T); } finally { Math.random = R; }
}, [x, y, sx]);
async function wanageSteal(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await begin(ctx);
  for (const p of pages) { await armRing(p); await p.locator('.ac-canvas').scrollIntoViewIfNeeded(); }
  const seat = await Promise.all(pages.map(meOf)), names = ['', ''];
  seat.forEach((s, i) => { names[s] = nm(i); });
  const pts = [0, 0];
  // 投げた順の席 0・1・1・0。まん中の棒（3点）を 1 が横取り、左手前の棒（1点）を 0 が横取り
  for (const [k, [who, peg, v, from]] of [[0, [0.5, 0.7], 3, null], [1, [0.5, 0.7], 3, 0], [1, [0.2, 1.0], 1, null], [0, [0.2, 1.0], 1, 1]].entries()) {
    const T = pages[seat.indexOf(who)], W = pages[seat.indexOf(1 - who)], label = `${k + 1}投目（${nm(seat.indexOf(who))}）`;
    ok(`前提: ${label}の番`, await waitFor(T, (k) => window.__s.k === k && window.__o.canMove, k, 8000));
    await sleep(900);
    for (const p of pages) await q(p, () => { window.__ring = []; window.__say = []; window.__chip = window.__chip.slice(-1); window.__info = window.__info.slice(-1); window.__fx = []; });
    await toss(T, peg[0], peg[1], peg[0] < 0.4 ? 0.3 : 0.5);
    if (k === 1 || k === 3) { await waitFor(W, () => window.__ring.length > 20, null, 5000); await shot(W, `wanage-fly-${k}`); }
    ok(`前提: ${label}が2台に届いて、ねらった棒にかかる`, (await all(ctx, ([k, v]) => window.__s.k === k + 1 && window.__s.last.peg >= 0 && window.__G && window.__say.length > 0, [k, v], 8000)).every(Boolean), await q(W, () => [window.__s.k, window.__s.last, window.__say]));
    if (from !== null) await shot(W, `wanage-steal-${k}`);
    await sleep(1300);
    const next = k % 2 === 0; // 次に投げるのが、見ている人
    if (next) ok(`前提: ${label}のあと、次の人に「あなたのターン」の帯が出る`, await waitFor(W, () => window.__fx.length > 0, null, 5000));
    const R = await q(W, () => ({ ring: window.__ring, say: window.__say, chip: window.__chip, info: window.__info, fx: window.__fx })), me = seat[pages.indexOf(W)], nameOn = (s) => (s === me ? 'あなた' : names[s]);
    const [a, z] = [R.ring[0], R.ring.at(-1)], back = R.ring.slice(1).filter((x, i) => x[2] > R.ring[i][2] + 0.002).length;
    ok(`1 ${label}: 相手の画面で、輪が手もとから棒まで戻らずに飛ぶ`, R.ring.length >= 15 && a[2] > 1.2 && near(z[1], peg[0], 0.05) && near(z[2], peg[1], 0.05) && back === 0 && near(z[0] - a[0], 900, 150), { n: R.ring.length, a, z, back });
    const msg = from === null ? `${nameOn(who)}: ${v}点の棒にかかった！` : `${nameOn(who)}が\u200B${nameOn(from)}から${v}点を横取り！`; // \u200B = 名前が長いとき、ここで折れる
    ok(`2 ${label}: 相手の画面に「${from === null ? '◯点の棒にかかった！' : '◯◯が◯◯から◯点を横取り！'}」`, R.say[0]?.[1] === msg && R.info.at(-1)[1].startsWith(msg), { msg, say: R.say, info: R.info });
    const info = R.info.find((x) => x[1].startsWith(msg))?.[0];
    ok(`3 ${label}: 輪が着く前に、結果の字が出ない`, R.say[0][0] >= z[0] - 20 && info >= z[0] - 20, { 盤の字: Math.round(R.say[0][0] - z[0]), 上の行の字: Math.round(info - z[0]) });
    if (from === null) { pts[who] += v; ok(`4 ${label}: 札の点が増える`, R.chip.at(-1)[1] === pts.join(), R.chip); } else {
      const mid = pts.slice(); mid[from] -= v;
      pts[from] -= v; pts[who] += v;
      ok(`4 ${label}: 輪が着いてから、前の持ち主の札の点が先に減り、そのあと投げた人の札に足される`, R.chip[1]?.[1] === mid.join() && R.chip[1][0] > z[0] && R.chip.at(-1)[1] === pts.join(), { mid, pts, chip: R.chip }); // 足される点は1つずつ回って増える
    }
    if (next) ok(`5 ${label}: 「あなたのターン」の帯は、輪が棒を下りて止まってから出る`, R.fx[0] - z[0] > 600, Math.round(R.fx[0] - z[0]));
    out[label] = { 帯: next ? Math.round(R.fx[0] - z[0]) : null, 枚数: R.ring.length, 始まり: a.slice(1), 終わり: z.slice(1), 上の行の字: Math.round(info - z[0]), 盤の字: Math.round(R.say[0][0] - z[0]), 札: R.chip.map((x) => [Math.round(x[0] - z[0]), x[1]]) };
  }
  console.log('      （書き留め）' + JSON.stringify(out));
  return out;
}

/* ---------- テーブルクロス引き ---------- */
// クロスのはしをつかみ、hold ミリ秒たったら手前へ一気に引く（混んだ PC でも同じ速さになるよう、ページの中で時刻をそろえて動かす）
const pull = (p, hold) => q(p, async (hold) => {
  const c = document.querySelector('.ac-canvas'), r = c.getBoundingClientRect(), ev = (type, y) => c.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true, clientX: r.left + 0.5 * r.width, clientY: r.top + y * r.width }));
  ev('pointerdown', 0.9);
  await new Promise((f) => setTimeout(f, hold));
  const t0 = performance.now();
  for (let k = 1; k <= 6; k++) { while (performance.now() - t0 < k * 12); ev('pointermove', 0.9 + k * 0.06); }
  ev('pointerup', 1.26);
}, hold);
async function clothGrab(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await begin(ctx);
  // canvas に描いた ✋ と「つかんだ」の字・「満点」の案内を、描いた時刻で書き留める
  for (const p of pages) await q(p, () => { const P = CanvasRenderingContext2D.prototype, t = P.fillText; window.__d = { hand: [], say: [], pull: [], ready: [], fx: [] }; P.fillText = function (...a) { const s = String(a[0]), n = performance.now(); if (s === '✋') window.__d.hand.push([n, a[1] / this.canvas.clientWidth, a[2] / this.canvas.clientWidth]); if (s.includes('つかんだ')) window.__d.say.push([n, s]); if (s.startsWith('速さ')) window.__d.pull.push(n); if (s.startsWith('クロスのはし')) window.__d.ready.push(n); return t.apply(this, a); }; let on = false; const f = () => { const e = !!document.querySelector('.turn-fx'); if (e && !on) window.__d.fx.push(performance.now()); on = e; requestAnimationFrame(f); }; f(); });
  const seat = await Promise.all(pages.map(meOf)), turn = await q(pages[0], () => window.__G.turn(window.__s)), i = seat.indexOf(turn), P = pages[i], W = pages[1 - i], name = nm(i);
  const clear = () => Promise.all(pages.map((p) => q(p, () => { window.__d = { hand: [], say: [], pull: [], ready: [], fx: [] }; return performance.now(); })));
  await P.locator('.ac-canvas').scrollIntoViewIfNeeded();
  const b = await P.locator('.ac-canvas').boundingBox(), at = (x, y) => [b.x + x * b.width, b.y + y * b.width];
  await clear();
  ok('前提: つかむ前は ✋ が出ていない', (await q(W, () => new Promise((r) => setTimeout(() => r(window.__d.hand.length), 300)))) === 0);
  await P.mouse.move(...at(0.5, 0.92));
  await P.mouse.down();
  ok('1 指を置くと、相手の画面に ✋ と「◯◯がクロスをつかんだ…」が出る', await waitFor(W, (n) => window.__d.hand.length > 0 && window.__d.say.some((x) => x[1] === `${n}がクロスをつかんだ…`), name, 3000), await q(W, () => window.__d));
  await sleep(1000);
  await shot(W, 'cloth-grab-watch');
  await shot(P, 'cloth-grab-me');
  const live = (p) => q(p, () => new Promise((r) => { const n = performance.now(); setTimeout(() => r({ 手: window.__d.hand.some((x) => x[0] > n), 字: window.__d.say.some((x) => x[0] > n) }), 200); }));
  const v = await live(W), m = await live(P);
  ok('2 指を置いたまま1秒たっても出ている。自分の画面には字が出ない', v.手 && v.字 && m.手 && !m.字, { v, m });
  // 引かずに離す
  await P.mouse.up();
  const t0 = Date.now();
  let gone = null;
  while (Date.now() - t0 < 6000) { if (!(await live(W)).字) { gone = Date.now() - t0; break; } }
  ok('3 引かずに離したあと、しばらくして相手の画面から消える（つかんでから4秒まで）', gone !== null && gone < 4000, gone);
  await sleep(300);
  // もう一度つかんで引く
  await clear();
  const pulled = pull(P, 1500);
  ok('前提: つかみ直すと、また出る', await waitFor(W, () => window.__d.say.length > 0, null, 1400));
  await pulled;
  ok('前提: 引いた手が相手に届く', await waitFor(W, () => window.__s.k === 1, null, 5000));
  await sleep(300);
  const w = await live(W);
  ok('4 引くと、相手の画面から ✋ と字が消える', !w.手 && !w.字, w);
  await shot(W, 'cloth-pull-watch');
  ok('前提: 次の人に「あなたのターン」の帯が出る', await waitFor(W, () => window.__d.fx.length > 0 && window.__d.ready.length > 0, null, 12000));
  const D = await q(W, () => [window.__d.fx[0], window.__d.ready[0]]);
  ok('5 「あなたのターン」の帯は、引いた結果を見せ終わって、次の人が引けるようになってから出る', D[0] >= D[1], Math.round(D[0] - D[1]));
  await shot(W, 'cloth-turn');
  return { 離してから消えるまで: gone, 引けるようになってから帯まで: Math.round(D[0] - D[1]) };
}

/* ---------- 椅子の取り合い ---------- */
// 「のこり◯人」が出た時刻・字・濃さの最大・盤のまん中からのずれ・消えた時刻
const armLeft = (p) => q(p, () => {
  window.__left = [];
  const f = () => {
    const e = document.querySelector('.left-flash'), t = Date.now();
    for (const x of window.__left) if (!x.gone && x.e !== e) x.gone = t;
    if (e) {
      let x = window.__left.find((y) => y.e === e);
      if (!x) { const r = e.getBoundingClientRect(), b = document.getElementById('board').getBoundingClientRect(); window.__left.push((x = { e, t, 字: e.textContent, 濃さ: 0, 横: Math.round(r.left + r.width / 2 - b.left - b.width / 2), 縦: [Math.round(r.top - b.top), Math.round(b.bottom - r.bottom)] })); }
      x.濃さ = Math.max(x.濃さ, Number(getComputedStyle(e).opacity));
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
const leftLog = (p) => q(p, () => window.__left.map(({ e, t, gone, ...x }) => ({ ...x, 出ていた: gone ? gone - t : null })));
// 出た「のこり◯人」の形のまま止めて、色の組ごとに撮る（動いている間は 1.3秒しか出ないため）
async function leftSkins(ctx, p, name) {
  const C = [];
  for (const skin of ['', 'yoru', 'sumi', 'hoshi']) {
    await q(p, ([skin, text]) => {
      if (skin) document.documentElement.dataset.skin = skin; else delete document.documentElement.dataset.skin;
      document.getElementById('still')?.remove();
      const b = document.getElementById('board').getBoundingClientRect(), d = document.createElement('div');
      d.id = 'still'; d.className = 'left-flash'; d.textContent = text;
      d.style.cssText = `animation:none;opacity:.45;left:${b.left + b.width / 2}px;top:${Math.max(60, Math.min(innerHeight - 60, b.top + b.height / 2))}px`;
      document.body.append(d);
      const c = getComputedStyle(d);
      return `${c.color} / ${c.textShadow}`;
    }, [skin, 'のこり 3人']).then((c) => C.push(c));
    await ctx.sleep(250);
    await ctx.shot(p, `${name}-${skin || 'hiru'}`);
  }
  await q(p, () => { document.getElementById('still')?.remove(); delete document.documentElement.dataset.skin; });
  ctx.ok('「のこり◯人」の字の色が、どの色の組でも同じ（盤の色がどの色の組でも同じなので）', C.every((c) => c === C[0]), C);
}
async function isuBump(ctx) {
  const { host, guests: [gst], ok, sleep, shot, pages } = ctx, out = {};
  await grabState(host, 'isutori');
  // CPU は window.__cpu の決めた手（椅子 c を、止まってから ms に）だけを押す
  await q(host, () => {
    window.__cpu = {};
    const G = window.__G, left = (s, m) => { const T = window.__tm(s); return T.intro + T.wait + m.ms - window.__since(`isutori:${s.seed}:${s.r}`); };
    G.cpuDelay = (s, p) => { const m = window.__cpu[p]; return m && m.r === s.r && s.phase === 'wait' ? Math.max(30, left(s, m)) : 400; };
    G.cpu = (s, p) => { const m = window.__cpu[p]; return m && m.r === s.r && s.tried[p] < m.ms && left(s, m) <= 5 ? { t: 'sit', r: s.r, ms: m.ms, c: m.c } : null; };
  });
  for (const p of pages) await q(p, async () => {
    const at = (m) => import(new URL(m, location.href).href);
    window.__tm = (await at('js/games/isutori.js')).timing; window.__since = (await at('js/games/party.js')).since;
    const send = WebSocket.prototype.send, go = (w, d) => { if (w.readyState === 1) send.call(w, d); }; // 通信の遅れ: window.__lag ミリ秒遅れて送る。__held があれば、__free() までためておく
    WebSocket.prototype.send = function (d) { if (window.__held) window.__held.push([this, d]); else if (window.__lag) setTimeout(go, window.__lag, this, d); else send.call(this, d); };
    window.__free = () => { const L = window.__held; window.__held = null; for (const x of L) go(...x); };
  });
  await host.click('[data-keep="cpu-plus"]'); // 人2人と CPU 2体
  await begin(ctx, () => ({ seed: 138579 }), 300); // 1回目も2回目も、光が回り始めて3秒ほどで止まる種
  for (const p of pages) await armLeft(p);
  const [H, K] = await Promise.all(pages.map(meOf)), C = [0, 1, 2, 3].filter((p) => p !== H && p !== K);
  ok('前提: 4人（椅子3つ）', (await q(host, () => window.__s.n)) === 4);
  // 止まってから ms に椅子 c を押す（本物の pointerdown）。押した時刻を __press に残す
  const press = (p, ms, c) => q(p, ([ms, c]) => { const f = () => { if (!document.querySelector('#board .it-field.stopped')) { requestAnimationFrame(f); return; } setTimeout(() => { window.__press = Date.now(); document.querySelectorAll('.it-chair')[c].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true })); }, ms); }; f(); }, [ms, c]);
  const faces = (p) => q(p, () => [...document.querySelectorAll('.it-chair')].map((e) => e.textContent).join(''));
  const msg = (p) => q(p, () => document.querySelector('.mq-msg').textContent);
  // 「取られた！」が出た時刻（ゲスト）と、椅子が全部ふさがって最後に席が替わった時刻・締めた時刻（ホスト）
  await q(gst, () => { window.__lost = null; const f = () => { if (!window.__lost && document.querySelector('.mq-msg')?.textContent.includes('取られた')) window.__lost = Date.now(); requestAnimationFrame(f); }; f(); });
  for (const p of pages) await q(p, () => { window.__ev = []; let was = ''; const f = () => { const s = window.__s, k = `${s.r}:${s.phase}:${(s.seat ?? []).join()}:${s.tried?.join()}`; if (k !== was) { was = k; window.__ev.push([Date.now(), s.r, s.seat?.join(), s.tried?.join()]); } requestAnimationFrame(f); }; f(); });
  // 1回目: 椅子2が空いている。ゲストが 0.35秒で椅子0に座る。ホストは 0.15秒で同じ椅子を押していたが、通信が 0.6秒遅い
  await q(host, ([a, b]) => { window.__lag = 600; window.__cpu = { [a]: { r: 1, ms: 500, c: 1 }, [b]: { r: 1, ms: 900, c: 1 } }; }, C);
  await press(host, 150, 0);
  await press(gst, 350, 0);
  ok('1 ゲストは先に椅子へ座れて見える', await waitFor(gst, () => document.querySelectorAll('.it-chair')[0].classList.contains('mine') && document.querySelector('.mq-msg').textContent.includes('座った'), null, 20000), await msg(gst));
  await shot(gst, 'isu-sat');
  const lost = await waitFor(gst, () => window.__lost, null, 6000), m1 = await msg(gst), f1 = await faces(gst);
  const bumped = ok('2 遅れて届いた速い手で、ゲストは椅子から離れ「ホストに取られた！ ほかの椅子へ」と出る', lost && m1 === 'ホストに取られた！ ほかの椅子へ' && !(await q(gst, () => document.querySelectorAll('.it-chair')[0].classList.contains('mine'))) && f1.startsWith('🧑'), { m1, f1 });
  await shot(gst, 'isu-lost');
  out.座っていた間 = await q(gst, () => window.__lost - window.__press);
  await q(gst, () => document.querySelectorAll('.it-chair')[2].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true })));
  const sat = ok('3 空いた椅子を押し直すと座れて、2台の座り方が同じになる', (await all(ctx, ([h, k]) => window.__s.seat[h] === 0 && window.__s.seat[k] === 2, [H, K], 5000)).every(Boolean), await Promise.all(pages.map((p) => q(p, () => window.__s.seat))));
  if (!bumped || !sat) return out; // ここで崩れたら、あとは比べられない
  await q(host, () => { window.__lag = 0; });
  await sleep(250);
  const F = await Promise.all(pages.map(faces));
  ok('4 椅子の絵も、2台とも自分が 🧍・ほかの人が 🧑', F[0] === '🧍🧑🧑' && F[1] === '🧑🧑🧍', F);
  await shot(gst, 'isu-again');
  ok('前提: 座れなかった CPU が抜けて2回目へ進む', (await all(ctx, (b) => window.__s.r === 2 && window.__s.last.out.join() === String(b), C[1], 15000)).every(Boolean), await q(host, () => window.__s.last));
  if (!ok('5 脱落すると、2台とも「のこり 3人」が盤の上に出る', (await all(ctx, () => window.__left.some((x) => x.字 === 'のこり 3人' && x.濃さ > 0.4), null, 4000)).every(Boolean), await Promise.all(pages.map(leftLog)))) return out;
  await shot(host, 'isu-left3-host');
  await shot(gst, 'isu-left3-guest');
  // 2回目（3人・椅子2つ）: ゲストがまた取られ、すぐ空いて見える椅子1を押す。その手は、ホストの画面で遅い CPU が椅子1に座ったあとに届く
  await q(host, (a) => { window.__lag = 600; window.__cpu = { [a]: { r: 2, ms: 3900, c: 1 } }; }, C[0]);
  await q(gst, () => {
    window.__lost = null; window.__again = null;
    const f = () => { if (!window.__lost) { requestAnimationFrame(f); return; } setTimeout(() => { window.__held = []; window.__again = Date.now(); document.querySelectorAll('.it-chair')[1].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true })); }, 150); };
    f();
  });
  for (const p of pages) await q(p, () => { window.__ev = []; });
  await press(host, 300, 0);
  await press(gst, 500, 0);
  ok('前提: 2回目も、ゲストが取られて押し直す', await waitFor(gst, () => window.__again, null, 25000));
  ok('前提: ホストの画面では、CPU が先に椅子1に座る', await waitFor(host, (a) => window.__s.seat?.[a] === 1, C[0], 8000));
  await q(gst, () => window.__free());
  ok('前提: 2回目が締まる', (await all(ctx, () => window.__s.last?.r === 2, null, 15000)).every(Boolean));
  const L2 = await Promise.all(pages.map((p) => q(p, () => window.__s.last))), ev = await Promise.all(pages.map((p) => q(p, () => window.__ev)));
  const r2 = ev[0].filter((e) => e[1] === 2), took = r2.some((e) => e[2].split(',')[C[0]] === '1'), seat2 = r2.filter((e, i) => i > 0 && e[2] !== r2[i - 1][2]).at(-1), close = ev[0].find((e) => e[1] === 3);
  ok('6 押し直した椅子に遅い CPU が先に座っていても、速かったゲストが座る（2台で同じ。CPU が抜ける）', took && L2.every((l) => l.out.join() === String(C[0]) && l.acts[K] > l.acts[H] && l.acts[K] < 3900) && L2[0].acts.join() === L2[1].acts.join(), { took, L2 });
  ok('7 椅子が全部ふさがり、座る人が決まってから1.5秒で締まる', close && near(close[0] - seat2[0], 1500, 200), close && close[0] - seat2[0]);
  out.二回目 = { 押した: L2[0].acts, 締めるまで: close && close[0] - seat2[0] };
  for (const p of pages) await q(p, () => { window.__lag = 0; });
  await sleep(1600);
  out.のこり = await Promise.all(pages.map(leftLog));
  ok('8 「のこり◯人」は 1.3秒ほどで消える。盤のまん中に重なる', out.のこり.every((L) => L.length >= 1 && L.every((x) => x.出ていた !== null && near(x.出ていた, 1300, 250) && Math.abs(x.横) <= 3 && near(x.濃さ, 0.45, 0.06))), out.のこり);
  await leftSkins(ctx, gst, 'isu-left');
  console.log('      （書き留め）' + JSON.stringify({ ...out, ev }));
  return out;
}

/* ---------- 大縄とびの「のこり◯人」 ---------- */
async function leftNawa(ctx) {
  const { host, guests: [gst], ok, sleep, shot, pages } = ctx;
  await grabState(host, 'nawa');
  await q(host, () => { window.__G.cpu = () => null; }); // CPU は引っかからない
  await begin(ctx, null, 300);
  for (const p of pages) await armLeft(p);
  ok('前提: 始まる', (await all(ctx, () => window.__s.phase === 'play', null, 15000)).every(Boolean));
  const n = await q(host, () => window.__s.n);
  await q(gst, () => window.__o.onMove({ t: 'miss', k: 0 }));
  ok('1 ゲストが脱落すると、2台とも「のこり 3人」が出る', n === 4 && (await all(ctx, () => window.__left.some((x) => x.字 === 'のこり 3人' && x.濃さ > 0.3), null, 4000)).every(Boolean), { n, L: await Promise.all(pages.map(leftLog)) });
  await shot(host, 'nawa-left3-host');
  await shot(gst, 'nawa-left3-guest');
  // ホストは跳ばないので、次の縄で引っかかる
  ok('2 続けて1人減ると「のこり 2人」に替わる', (await all(ctx, () => window.__left.some((x) => x.字 === 'のこり 2人' && x.濃さ > 0.3), null, 9000)).every(Boolean), await Promise.all(pages.map(leftLog)));
  await sleep(1700);
  const L = await Promise.all(pages.map(leftLog));
  ok('3 どちらも 1.3秒ほどで消え、盤のまん中に重なる', L.every((l) => l.length === 2 && l.every((x) => x.出ていた !== null && x.出ていた <= 1550 && Math.abs(x.横) <= 3)) && L.every((l) => near(l.at(-1).出ていた, 1300, 250)), L);
  await leftSkins(ctx, gst, 'nawa-left');
  return L;
}

/* ---------- 「あなたのターン」の帯 ---------- */
// 砂山崩し・すごろく: 先に打つ人が打ち、次の人の画面で、動きが終わった時刻と帯が出た時刻を比べる
async function turnLag(ctx) {
  const { ok, sleep, shot, pages } = ctx, sand = ctx.game === 'sunayama';
  await begin(ctx, sand ? null : (s) => ({ board: s.board.map(() => null) })); // すごろくは、もう1回・入れ替えのマスをなくして、必ず次の人の番にする
  const seat = await Promise.all(pages.map(meOf)), turn = await q(pages[0], () => window.__G.turn(window.__s)), i = seat.indexOf(turn), P = pages[i], W = pages[1 - i];
  await q(W, async (sand) => {
    const peek = sand ? (await import(new URL('js/games/sunayama.js', location.href).href)).peekUi : null;
    window.__d = { mov: [], fx: null };
    const f = () => { const t = performance.now(); if (sand ? peek()?.rep : document.querySelector('.sgr-dot.mov')) window.__d.mov.push(t); if (document.querySelector('.turn-fx')) window.__d.fx ??= t; requestAnimationFrame(f); };
    f();
  }, sand);
  await sleep(1200); // 3秒より長く待った人にだけ帯が出る
  await q(P, () => { const s = window.__s, o = window.__o; o.onMove(window.__G.cpu(s, o.me)); });
  await waitFor(W, () => window.__d.mov.length > 8, null, 8000);
  await sleep(500);
  await shot(W, `${ctx.name ?? ctx.game}-mid`);
  ok('前提: 前の人の動きが流れ、そのあと帯が出る', await waitFor(W, () => window.__d.fx && window.__d.mov.length > 8 && performance.now() - window.__d.mov.at(-1) > 200, null, 12000));
  const D = await q(W, () => ({ 動き: Math.round(window.__d.mov.at(-1) - window.__d.mov[0]), 帯: Math.round(window.__d.fx - window.__d.mov.at(-1)) }));
  ok('1 「あなたのターン」の帯は、前の人の動きが終わってから出る', D.動き > 400 && D.帯 > 0, D);
  await shot(W, `${ctx.game}-turn`);
  return D;
}
