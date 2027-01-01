// docs/未確認のもの.md に「画面で見ていない」と残っていたアクションのゲーム（雪合戦・スイカ割り・スロットカー・チキンレース・紙相撲・エアホッケー）の動きを、
// 人が2人以上の部屋の全員の画面で確かめる台本（2027-01-01。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-0101-g8.mjs [名前 …]
//   直した写しで流すとき: APP=<フォルダ> node tools/run-checks.mjs tools/probes/unverified-0101-g8.mjs <名前>
//   yuki-hit     … 雪合戦: 当てた人に「◯◯に当てた！」、当てられた人に「◯◯の雪玉！」が点線と一緒に約1.3秒。相手が上のふち・隅にいても字が盤の中。あと1回でおしまいの人だけ盤のふちが赤く光る
//   yuki-corner  … 雪合戦: 相手が上のほうにいるときも、その字の帯が、左上のチームのライフの字・当てられた人の丸と名前に重ならない。隅に立つ人の名前が、盤の左右で切れない
//   edge-danmaku・edge-beach … 弾幕回避・ビーチフラッグス: 左右のふちに寄った人の下の名前が、盤の外へ切れない
//   yuki-mate    … 雪合戦: 味方と同時に別々の敵へ当てたとき、自分が当てた相手の名前が出る（2つの当たりが1回の描き直しで届いたときも）
//   yuki-one     … 雪合戦のライフ1: 盤のふちは光らない
//   suika-walk   … スイカ割り: 割る人が10秒歩く様子が、見ている人の画面で止まらず・跳ばず・向きも戻らずに見え、着いた所が合う
//   chicken-two  … チキンレース: 自分の車がどのコマも速さ×時間どおりの所にいて、押した瞬間から遅くなり、止まった所が点に使う位置と合う
//   chicken-late … チキンレース: ほかの人のブレーキの知らせが遅れて届いても、その人の車が後ろへ飛ばず、落ちていないのに落ちて見えない
//   chicken-cross … チキンレース: 押した直後にほかの人のブレーキとすれ違っても、自分の車が走り直さず、ボタンが押せる形に戻らない
//   chicken-turn … チキンレースの「順番に走る」: 見ている人の画面で、止まった人の車は落ちて見えず、落ちた人の車は次の人の番になる前に落ちるところが見える
//   slot-board   … スロットカー: 左の順位表の板にかかって止まった車が、板の下に暗く沈まない（2〜4人で板にかかる形の数も数える）
//   sumo-time    … 紙相撲（3人）: 30秒の時間切れの決着では流し直しが始まらない（だれも倒れない形・終わる直前に1人だけ倒れた形）
//   sumo-lag     … 紙相撲（3人）: トンを押してから、ゲストの画面で力士が動き出すまでの遅れ（ホストのトン・自分のトン）と、2つの画面の位置の差
//   sumo-replay  … 紙相撲: ゲストの画面で、決まる直前の動きが半分の速さで1回だけ流れ、次の回の前に消え、押すと止まる
//   sumo-mark    … 紙相撲（4人）: 流し直しの ◀◀ の印と、土俵の外へ出た力士の名札が、丸く切り抜いた絵の中に全部入る。流し直しの力士が、決まった所まで動く。
//     状態の欄で、色の名前と人の名前が行をまたいで離れない
//   hk-cpu3      … エアホッケー（人2+CPU）: CPU の席のゴール・差がある時間切れ・同点の時間切れから延長の1点まで、2台でそろう
//   hk-replay    … エアホッケー: ゲストの画面で、決まる直前の動きがゆっくり1回だけ流れ、押すと止まり、終わったあとパックが決められた側の陣地にある
//   hk-mark      … エアホッケー（人2+CPU）: 流し直しの ◀◀ の印が盤の左はしで切れない。状態の欄で、色の名前と人の名前が行をまたいで離れない
//   mine-keep    … ぴったりストップ（同時に動くゲームの代表）: 2人がほぼ同時に止めてすれ違っても、ゲストの画面が「まだ止めていない」形へ戻らない。断られた手・1.5秒より前の手は出さない
//   id-cpu       … 四目並べ: 入った人の番号のくじで「cpu…」を引いても、CPU と扱われない（名前が出る・その人の番を CPU が打たない・自分で打てる）
//   hk-weight4・hk-weight3 … エアホッケー4人・3人: 30秒打ち合って、ほかの人の位置が届く間隔・描き替えの間隔・パックが1コマで飛ぶ長さを測る
//     （重さを測るので、ほかの重い処理と重ねない。測る秒数は WEIGHT_SEC）
// 壊す確認の計画は tools/break-plans/unverified-0101-g8.json。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const app = process.env.APP ? ['--app', process.env.APP] : [];
const g = (n) => ['--guests', String(n), ...app], r = (...x) => x.flatMap((v) => ['--rule', v]);
export const checks = {
  'yuki-hit': { game: 'yuki', args: [...g(1), ...r('lives=5', 'walls=0', 'time=120')], max: 105 },
  'yuki-corner': { game: 'yuki', args: [...g(1), ...r('lives=5', 'walls=0', 'time=120')], max: 90 },
  'yuki-mate': { game: 'yuki', args: [...g(1), ...r('lives=5', 'walls=0', 'time=120')], max: 105 },
  'yuki-one': { game: 'yuki', args: [...g(1), ...r('lives=1', 'walls=0')], max: 90 },
  'suika-walk': { game: 'suika', args: g(1), max: 90 },
  'chicken-two': { game: 'chicken', args: [...g(1), ...r('rounds=3')], max: 90 },
  'chicken-late': { game: 'chicken', args: [...g(1), ...r('rounds=3')], max: 90 },
  'chicken-cross': { game: 'chicken', args: [...g(1), ...r('rounds=3')], max: 90 },
  'chicken-turn': { game: 'chicken', args: [...g(1), ...r('rounds=3', 'turn=true')], max: 75 },
  'slot-board': { game: 'slotcar', args: [...g(1), '--cpus', '2'], max: 90 },
  'sumo-time': { game: 'sumo', args: [...g(1), ...r('players=3', 'rounds=1')], max: 90 },
  'sumo-lag': { game: 'sumo', args: [...g(1), ...r('players=3', 'rounds=1')], max: 105 },
  'sumo-replay': { game: 'sumo', args: g(1), max: 90 },
  'sumo-mark': { game: 'sumo', args: [...g(1), ...r('players=4', 'rounds=1')], max: 75 },
  'hk-cpu3': { game: 'hockey', args: [...g(1), ...r('players=3', 'time=60')], max: 105 },
  'hk-replay': { game: 'hockey', args: g(1), max: 90 },
  'hk-mark': { game: 'hockey', args: [...g(1), ...r('players=3')], max: 75 },
  'mine-keep': { game: 'pittari', args: g(1), max: 75 },
  'id-cpu': { game: 'connect4', args: g(0), max: 75 },
  'edge-danmaku': { game: 'danmaku', args: [...g(1), ...r('level=easy', 'lives=3')], max: 75 },
  'edge-beach': { game: 'beach', args: [...g(0), '--cpus', '1'], max: 75 },
  'hk-weight4': { game: 'hockey', args: [...g(3), ...r('players=4', 'time=180')], max: 150 },
  'hk-weight3': { game: 'hockey', args: [...g(2), ...r('players=3', 'time=180')], max: 150 },
};
export default kit({ 'yuki-hit': yukiHit('hit'), 'yuki-corner': yukiHit('corner'), 'yuki-mate': yukiMate, 'yuki-one': yukiOne, 'suika-walk': suikaWalk, 'chicken-two': race('own', [[30, 75], [95, 50]]), 'chicken-late': race('late', [[93, 95], [96, null]]), 'chicken-cross': race('cross', [[50, 45], [92, 88]]), 'chicken-turn': chickenTurn, 'slot-board': slotBoard, 'sumo-time': sumoTime, 'sumo-lag': sumoLag, 'sumo-replay': sumoReplay, 'sumo-mark': sumoMark, 'hk-cpu3': hkCpu3, 'hk-replay': hkReplay, 'hk-mark': hkMark, 'mine-keep': mineKeep, 'id-cpu': idCpu, 'edge-danmaku': edgeDanmaku, 'edge-beach': edgeBeach, 'hk-weight4': hkWeight(4), 'hk-weight3': hkWeight(3) });

/* ---------- 部品 ---------- */
const NAME = process.env.PROBE_CHECK;
const who = (i) => (i ? `ゲスト${i}` : 'ホスト');
const near = (a, b, d) => Math.abs(a - b) <= d;
const round = (v, n = 3) => (Array.isArray(v) ? v.map((x) => round(x, n)) : typeof v === 'number' ? +v.toFixed(n) : v);
// 読み込むファイルの行を差し替えてから、部屋に入ったまま全員の画面を読み込み直す。files = { 'js/games/x.js': [[前, 後], …] }（前は、そのファイルにちょうど1か所）
async function hook(ctx, files) {
  for (const p of ctx.pages) {
    for (const [f, pairs] of Object.entries(files)) await p.route(`**/${f}*`, async (rt) => {
      const res = await rt.fetch();
      let t = await res.text();
      for (const [a, b] of pairs) { if (t.split(a).length !== 2) throw new Error(`差し替える行が1つでない: ${a}`); t = t.replace(a, () => b); }
      await rt.fulfill({ response: res, body: t });
    });
    await p.reload();
    await p.waitForSelector('#screen-play:not([hidden])', { timeout: 15000 });
    await ctx.sleep(1200);
  }
  await ctx.host.waitForSelector('#dock button:has-text("始める")', { timeout: 15000 });
}
// net.js の受け取りの頭に「globalThis.__drop(知らせ, 渡す) が true を返した知らせは渡さない」を足す行
const DROP = (() => { const a = 'if (msg.from === myId) { onSelf?.(msg); return; }'; return [a, 'if (msg.from !== myId && globalThis.__drop?.(msg, onMessage)) return; ' + a]; })();

/* ---------- 雪合戦 ---------- */
const H = 1.3, PR = 0.035;
// 中の状態を出し、CPU は立ったままにする（投げない・よけない。当たりはいつもどおり決まる）
const YUKI = { 'js/net.js': [DROP], 'js/games/yuki.js': [['\nlet ui = null;\n', '\nlet ui = null;\nglobalThis.__yui = () => ui;\n'], ['      if (c.hits < capOf(s, p)) stepCpu(c, p, s, h, now);\n', '']] };
// だれの雪玉かの点線・字の帯・字と、同じ1枚の人の名前（＝人のいる所）を描くたびに書き留める
const armFx = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype, { beginPath, moveTo, lineTo, stroke, fillRect, fillText } = P, L = (window.__fx = []);
  let seg = [], names = {}, man = null; // man = いちばん新しい人の丸のまん中
  const { arc } = P;
  P.arc = function (x, y, r, ...m) { if (r > 9) man = [x, y]; return arc.call(this, x, y, r, ...m); };
  const put = (x) => L.push({ at: performance.now(), names, ...x });
  P.beginPath = function () { seg = []; return beginPath.call(this); };
  P.moveTo = function (x, y) { seg.push([x, y]); return moveTo.call(this, x, y); };
  P.lineTo = function (x, y) { seg.push([x, y]); return lineTo.call(this, x, y); };
  P.stroke = function (...a) { if (this.strokeStyle === '#e8590c' && seg.length === 2) put({ k: 'line', a: seg[0], b: seg[1], dash: this.getLineDash().length }); return stroke.apply(this, a); };
  P.fillRect = function (x, y, w, h) { if (this.fillStyle === '#eef6fb') names = {}; if (this.fillStyle === '#e8590c') put({ k: 'box', x, y, w, h, op: this.globalAlpha }); return fillRect.call(this, x, y, w, h); };
  P.fillText = function (t, x, y, ...m) { const w = this.measureText(t).width; if (/の雪玉！$|に当てた！$/.test(t)) put({ k: 'text', t, x, y, w }); else names[t] = [x, y, w, this.textAlign, parseFloat(/[\d.]+px/.exec(this.font)[0]), man]; return fillText.call(this, t, x, y, ...m); };
});
const fxTake = (p) => q(p, () => window.__fx.splice(0));
// 始めて、撃ち合える所まで待つ。[{ p, me, flip, name }]（name は画面に出る6文字まで）
async function yukiStart(ctx, { swap = null } = {}) {
  const { ok, pages, host } = ctx;
  await hook(ctx, YUKI);
  for (const p of pages) { await grabState(p, 'yuki'); await armFx(p); }
  if (swap) await swap();
  await startGame(ctx);
  const go = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play' && !document.querySelector('.team-intro'), null, 20000)));
  ok('前提: どの画面でも撃ち合いが始まる', go.every(Boolean), go);
  const names = (await q(host, () => window.__o.names)).map((n) => [...n].slice(0, 6).join(''));
  return Promise.all(pages.map(async (p) => { const me = await q(p, () => window.__o.me); return { p, me, flip: me % 2 === 1, name: names[me], names }; }));
}
// その人の画面の、盤の座標（横 0〜1・縦 0〜1.3。見えている向きのまま）を押す
const tap = async (w, u, v) => { const b = await w.p.locator('#board canvas').boundingBox(); await w.p.mouse.click(b.x + u * b.width, b.y + v * b.width); };
const toView = (w, [x, y]) => (w.flip ? [1 - x, H - y] : [x, y]);
const selfAt = (w) => q(w.p, () => { const u = globalThis.__yui(); return [u.self.x, u.self.y]; });
// 席 seat の人を、w の画面に見えている所
const ghostAt = (w, seat) => q(w.p, (seat) => { const g = globalThis.__yui().ghosts.get(seat); return [g.dx ?? g.x, g.dy ?? g.y]; }, seat);
const scaleOf = (p) => q(p, () => globalThis.__yui().scale);
// 1つの画面に出た字を調べる: 字・出ていた長さ・帯が盤の中か・点線の両はしが投げた人と当てられた人のまん中か
function fxLook(L, k, fromName, toName) {
  const T = L.filter((x) => x.k === 'text'), B = L.filter((x) => x.k === 'box'), N = L.filter((x) => x.k === 'line');
  if (!T.length) return null;
  const mid = (x, n) => x.names[n]?.[5];
  const off = N.map((x) => { const a = mid(x, fromName), b = mid(x, toName); return a && b ? Math.max(Math.hypot(x.a[0] - a[0], x.a[1] - a[1]), Math.hypot(x.b[0] - b[0], x.b[1] - b[1])) : 999; });
  return {
    texts: [...new Set(T.map((x) => x.t))], ms: Math.round(T.at(-1).at - T[0].at), n: T.length, lines: N.length, dash: N.every((x) => x.dash === 2), off: round(Math.max(...off), 2),
    left: round(Math.min(...B.map((x) => x.x)), 1), right: round(k - Math.max(...B.map((x) => x.x + x.w)), 1), top: round(Math.min(...B.map((x) => x.y)), 1), bottom: round(H * k - Math.max(...B.map((x) => x.y + x.h)), 1),
    fit: T.every((x, i) => B[i] && x.w <= B[i].w && near(x.x, B[i].x + B[i].w / 2, 1)), onName: B.some((b) => b.names[toName] && hitBox(b, b.names[toName])), over: [...new Set(B.flatMap((b) => Object.entries(b.names).filter(([n, e]) => / ❤\d/.test(n) && hitBox(b, e)).map(([n]) => n)))], names: L.at(-1).names,
  };
}
// 帯 b が字 e（[x, y, 幅, 寄せ, 大きさ]。y は字の下の線）に重なるか
const hitBox = (b, [x, y, w, al, px]) => { const l = al === 'center' ? x - w / 2 : x; return l < b.x + b.w && b.x < l + w && y - px * 0.85 < b.y + b.h && b.y < y; };
// part = hit（字・点線・盤の中・赤いふち）/ corner（上のほうの人で、字の帯がほかの字と人に重ならないか）
function yukiHit(part) { return async (ctx) => {
  const { ok, sleep, shot } = ctx;
  const [h, c] = await yukiStart(ctx);
  ok('前提: 2人は敵どうし', h.me % 2 !== c.me % 2, [h.me, c.me]);
  const out = {}, pinch = (w) => q(w.p, () => document.querySelector('#board canvas').classList.contains('pinch'));
  // [名前, 投げる人, 当てられる人, 当てられる人が立つ所（投げる人の画面での位置）]
  const V = part === 'hit' ? [['左上の隅', h, c, [PR, PR]], ['上のまん中', h, c, [0.5, PR]], ['右上の隅', h, c, [1 - PR, PR]], ['ふつうの所', c, h, [0.5, 0.3]], ['4回目', h, c, [0.3, 0.2]]]
    : [['左上の隅', h, c, [PR, PR]], ['3人の組の始めの立ち位置', h, c, [0.25, 0.13]], ['上のまん中', h, c, [0.5, PR]], ['帯が上へ移る境目', c, h, [0.2, 0.21]]];
  for (const [n, [name, a, b, at]] of V.entries()) {
    if (name === '4回目') { const v = await Promise.all([pinch(h), pinch(c)]); ok('4 残り2回のうちは、どちらの盤も光らない', !v[0] && !v[1], v); }
    const world = a.flip ? [1 - at[0], H - at[1]] : at; // 投げる人の画面の位置を、盤の位置に直す
    await tap(b, ...toView(b, world));
    const came = await Promise.all([waitFor(b.p, ([x, y]) => { const u = globalThis.__yui(); return Math.hypot(u.self.x - x, u.self.y - y) < 0.01 && performance.now() > u.safeUntil; }, world, 9000), waitFor(a.p, ([x, y, s]) => { const g = globalThis.__yui().ghosts.get(s); return Math.hypot(g.dx - x, g.dy - y) < 0.01; }, [...world, b.me], 9000)]);
    ok(`前提: ${name}: 当てられる人がそこに立つ（両方の画面）`, came.every(Boolean), { came, self: await selfAt(b), ghost: await ghostAt(a, b.me) });
    await fxTake(a.p); await fxTake(b.p);
    await tap(a, ...at);
    const seen = await Promise.all([a, b].map((w) => waitFor(w.p, () => window.__fx.some((x) => x.k === 'text'), null, 6000)));
    await sleep(250);
    await Promise.all([shot(a.p, `${NAME}${n + 1}-thrower`), shot(b.p, `${NAME}${n + 1}-hit`)]);
    await sleep(1700);
    const [La, Lb] = [await fxTake(a.p), await fxTake(b.p)], [ka, kb] = [await scaleOf(a.p), await scaleOf(b.p)];
    const va = fxLook(La, ka, 'あなた', b.name), vb = fxLook(Lb, kb, a.name, 'あなた');
    out[name] = { va: { ...va, names: undefined }, vb: { ...vb, names: undefined } };
    ok(`1 ${name}: 投げた人の画面に「${b.name}に当てた！」、当てられた人の画面に「${a.name}の雪玉！」だけが出る`, seen.every(Boolean) && va.texts.join() === `${b.name}に当てた！` && vb.texts.join() === `${a.name}の雪玉！`, { va, vb });
    if (!va || !vb) continue;
    ok(`1 ${name}: どちらも約1.3秒で消え、その間ずっと点線がある`, [va, vb].every((v) => near(v.ms, 1290, 60) && v.lines === v.n && v.dash), { va, vb });
    ok(`1 ${name}: 点線は投げた人のまん中から当てられた人のまん中まで（1px まで）`, va.off <= 1 && vb.off <= 1, { va, vb });
    ok(`2 ${name}: 字の帯が盤の中に全部入り、字は帯からはみ出さない`, [va, vb].every((v) => v.fit && v.left >= 0 && v.right >= 0 && v.top >= 0 && v.bottom >= 0), { va, vb });
    if (part === 'corner') {
      ok(`3 ${name}: 字の帯が、隅のチームのライフの字（「白 ❤4」）に重ならない`, !va.over.length && !vb.over.length, { va, vb });
      // 当てられた人の丸と名前（投げた人の画面）
      const m = await ghostAt(a, b.me), [x, y] = toView(a, m).map((e) => e * ka), d = Math.hypot(Math.max(va.left - x, 0, x - (ka - va.right)), Math.max(va.top - y, 0, y - (H * ka - va.bottom)));
      ok(`3 ${name}: 字の帯が、当てられた人の丸と名前に重ならない`, d >= PR * ka - 1 && !va.onName, { d: round(d, 1), va });
      const cut = [[va, ka], [vb, kb]].flatMap(([v, k]) => Object.entries(v.names).filter(([n, e]) => e[3] === 'center' && h.names.concat('あなた').includes(n)).map(([n, e]) => [n, round(Math.min(e[0] - e[2] / 2, k - e[0] - e[2] / 2), 1)]));
      ok(`4 ${name}: どちらの画面でも、人の下の名前が盤の左右で切れない`, cut.length === 4 && cut.every((x) => x[1] >= 0), cut);
    }
  }
  if (part === 'corner') return out;
  // 5 あと1回でおしまい（ライフ5で4回当たった人）: その人の盤だけ、ふちが赤く光る
  const v = await Promise.all([pinch(c), pinch(h)]), hits = await q(h.p, () => window.__s.hits);
  ok('前提: 4回当たって残り1回', hits[c.me] === 4, hits);
  ok('5 残り1回の人の盤だけが光る', v[0] && !v[1], v);
  const glow = await q(c.p, () => { const e = document.querySelector('#board canvas'), a = e.getAnimations()[0], at = (t) => { a.currentTime = t; return getComputedStyle(e).boxShadow; }; a.pause(); const v = [at(0), at(1000)]; return { ms: a.effect.getTiming().duration, v }; });
  ok('5 光は2秒で1回ゆっくり強まり、いちばん強いときも赤 0.4 まで', glow.ms === 2000 && !/0\.\d/.test(glow.v[0]) && /rgba\(210, 59, 59, 0\.4\) 0px 0px 0px 2px/.test(glow.v[1]), glow);
  await shot(c.p, 'yuki-pinch');
  await q(c.p, () => document.querySelector('#board canvas').getAnimations()[0].play());
  return out;
}; }
async function yukiMate(ctx) {
  const { ok, sleep, shot, host } = ctx;
  // 待合室で、ゲストと CPU を入れ替えて、人2人を味方にする
  const swap = async () => {
    await host.click('[data-keep="cpu-plus"]');
    await host.waitForSelector('#board li[data-cpu][data-team="0"]', { timeout: 8000 });
    await host.locator('.team-acts button', { hasText: '入れ替える' }).click();
    await host.locator('#board li[data-m][data-team="1"]').first().click({ position: { x: 12, y: 12 } });
    await sleep(200);
    await host.locator('#board li[data-cpu][data-team="0"]').first().click({ position: { x: 12, y: 12 } });
    await sleep(800);
  };
  const [h, c] = await yukiStart(ctx, { swap });
  ok('前提: 2人は味方どうし', h.me % 2 === c.me % 2, [h.me, c.me]);
  const foes = [0, 1, 2, 3].filter((x) => x % 2 !== h.me % 2), out = [];
  ok('前提: CPU の敵が2人いて、どちらの画面でも立ち位置にいる', foes.length === 2 && (await q(h.p, () => window.__o.cpu)).filter(Boolean).length === 2, foes);
  // ゲストには、当たりの知らせを1つの描き直しにまとめて渡す（together）・届いたまま渡す、の両方。ねらう相手も入れ替える（名前の取り違えは席の順で決まるため）
  for (const [n, [fh, fc, together]] of [[foes[0], foes[1], true], [foes[1], foes[0], true], [foes[0], foes[1], false], [foes[1], foes[0], false]].entries()) {
    await waitFor(h.p, () => { const u = globalThis.__yui(), t = performance.now(); return [...u.blink.values()].every((x) => x < t) && t - u.lastThrow > 1100; }, null, 5000);
    for (const w of [h, c]) await fxTake(w.p);
    if (together) await q(c.p, () => { window.__held = []; globalThis.__drop = (m, pass) => { if (m.type !== 'move' && m.type !== 'state') return false; window.__held.push({ m, go: () => pass(m) }); return true; }; });
    const was = await q(h.p, () => window.__s.hits.slice());
    const at = [await ghostAt(c, fh), await ghostAt(c, fc)];
    await Promise.all([tap(h, ...toView(h, at[0])), tap(c, ...toView(c, at[1]))]);
    const both = await waitFor(h.p, ([a, b, was]) => window.__s.hits[a] > was[a] && window.__s.hits[b] > was[b], [fh, fc, was], 6000);
    ok(`前提: ${n + 1}回目: 2人の雪玉が別々の敵に当たる`, both, { was, now: await q(h.p, () => window.__s.hits) });
    // 2つとも入った手の一覧が届くまで待つ（PC や中継サーバーがつかえて遅れることがある）
    if (together) await waitFor(c.p, (k) => (window.__held.at(-1)?.m.moves ?? []).filter((x) => x.t === 'hit').length >= k, await q(h.p, () => window.__s.hits.reduce((a, b) => a + b)), 8000);
    else await sleep(500);
    if (together) {
      const m = await q(c.p, () => { globalThis.__drop = null; const L = window.__held.splice(0), a = window.__s.hits.slice(); L.at(-1)?.go(); return { n: L.length, a, b: window.__s.hits.slice() }; });
      ok(`前提: ${n + 1}回目: ゲストの画面に、2つの当たりが1回の描き直しで届く`, m.b[fh] === m.a[fh] + 1 && m.b[fc] === m.a[fc] + 1, m);
    }
    await sleep(250);
    if (n < 2) await Promise.all([shot(h.p, `yuki-mate${n + 1}-host`), shot(c.p, `yuki-mate${n + 1}-guest`)]);
    await sleep(1500);
    const [vh, vc] = [fxLook(await fxTake(h.p), await scaleOf(h.p), 'あなた', h.names[fh]), fxLook(await fxTake(c.p), await scaleOf(c.p), 'あなた', h.names[fc])];
    ok(`3 ${n + 1}回目（${together ? '1回の描き直しで届く' : '届いたまま'}）: それぞれの画面に、自分が当てた相手の名前だけが出る`, vh?.texts.join() === `${h.names[fh]}に当てた！` && vc?.texts.join() === `${h.names[fc]}に当てた！` && vh.off <= 1 && vc.off <= 1, { want: [h.names[fh], h.names[fc]], vh, vc });
    out.push([vh?.texts, vc?.texts]);
  }
  return out;
}
async function yukiOne(ctx) {
  const { ok, sleep } = ctx;
  const W = await yukiStart(ctx);
  const seen = [];
  for (let i = 0; i < 10; i++) { seen.push(...await Promise.all(W.map((w) => q(w.p, () => document.querySelector('#board canvas').className)))); await sleep(200); }
  const left = await q(W[0].p, () => { const u = globalThis.__yui(); return { hits: u.hits.length, lives: window.__s.rules.lives, phase: window.__s.phase }; });
  ok('前提: ライフ1で、まだ当たっていない（残り1回）', left.hits === 0 && left.lives === '1' && left.phase === 'play', left);
  ok('6 ライフ1の設定では、残り1回でも盤のふちは光らない', seen.every((x) => !/pinch/.test(x)), [...new Set(seen)]);
  return left;
}

/* ---------- スイカ割り ---------- */
// 歩いている所と向きを、描き替えごとに両方の画面で書き留める。割る人 = 端末の中の位置、見ている人 = canvas に描いた丸と棒（cm と度に直す）
const armWalk = (p) => q(p, () => {
  window.__walk = [];
  const P = CanvasRenderingContext2D.prototype, { arc, lineTo, stroke } = P;
  let c = null, to = null;
  P.arc = function (x, y, r, ...m) { if (r === 12 && this.canvas.className === 'swr-canvas') c = [x, y]; return arc.call(this, x, y, r, ...m); };
  P.lineTo = function (x, y) { to = [x, y]; return lineTo.call(this, x, y); };
  P.stroke = function (...a) {
    if (c && this.lineWidth === 4 && this.canvas.className === 'swr-canvas') {
      const W = parseFloat(this.canvas.style.width), H = parseFloat(this.canvas.style.height), k = Math.min(W / 1300, H / 1020);
      window.__walk.push({ at: performance.timeOrigin + performance.now(), x: (c[0] - W / 2) / k, y: (H - 8 - c[1]) / k - 260, h: (Math.atan2(to[0] - c[0], c[1] - to[1]) * 180) / Math.PI, k });
      c = null;
    }
    return stroke.apply(this, a);
  };
  const f = () => { const w = globalThis.__sw?.walker; if (w && document.querySelector('.swr-canvas.blind')) window.__walk.push({ at: performance.timeOrigin + performance.now(), x: w.x, y: w.y, h: w.h }); requestAnimationFrame(f); };
  requestAnimationFrame(f);
});
const turnOf = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
async function suikaWalk(ctx) {
  const { ok, pages, sleep, shot } = ctx;
  await hook(ctx, { 'js/games/suika.js': [['\nlet live = null; // ', '\nlet live = null; globalThis.__sw = { get walker() { return walker; } }; // ']] });
  for (const p of pages) { await grabState(p, 'suika'); await armWalk(p); }
  await startGame(ctx);
  ok('前提: 1人目が歩く場面になる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'walk', null, 20000)))).every(Boolean));
  const b = await q(pages[0], () => window.__s.r % window.__s.n), me = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  const w = pages[me.indexOf(b)], v = pages[me.findIndex((x) => x !== b)];
  // 「歩く」を 10秒押したまま、曲がる・まっすぐ を繰り返す（前の半分は右、後の半分は左）
  const hold = (sel, n, down) => q(w, ([sel, n, down]) => document.querySelectorAll(sel)[n].dispatchEvent(new PointerEvent(down ? 'pointerdown' : 'pointerup', { bubbles: true, cancelable: true, pointerId: 7 + n })), [sel, n, down]);
  const t0 = await q(w, () => performance.timeOrigin + performance.now());
  await hold('.swr-btn.walk', 0, true);
  const turns = [];
  for (let i = 0; i < 6; i++) {
    const side = i < 3 ? 1 : 0; // .turn は 0 = 左・1 = 右
    await sleep(800);
    const a = await q(w, () => performance.timeOrigin + performance.now());
    await hold('.swr-btn.turn', side, true);
    if (i === 1) await Promise.all([shot(w, 'suika-walk-breaker'), shot(v, 'suika-walk-viewer')]);
    await sleep(i === 1 ? 500 : 820);
    await hold('.swr-btn.turn', side, false);
    turns.push([a, await q(w, () => performance.timeOrigin + performance.now()), side ? 1 : -1]);
  }
  await hold('.swr-btn.walk', 0, false);
  const t1 = await q(w, () => performance.timeOrigin + performance.now());
  await sleep(1500);
  const [W, V] = await Promise.all([w, v].map((p) => q(p, () => window.__walk)));
  const A = W.filter((x) => x.at >= t0 - 300), B = V.filter((x) => x.at >= t0 - 300);
  // 見ている人の画面の1コマごとの動き
  const mv = B.slice(1).map((x, i) => ({ at: x.at, dt: x.at - B[i].at, cm: Math.hypot(x.x - B[i].x, x.y - B[i].y), deg: turnOf(x.h - B[i].h) })), go = mv.filter((x) => x.at > t0 + 700 && x.at < t1);
  let still = 0, longest = 0;
  for (const x of go) { still = x.cm * B[0].k < 0.02 && Math.abs(x.deg) < 0.05 ? still + x.dt : 0; longest = Math.max(longest, still); }
  // 曲がっている間に、反対へ回ったコマ（押し始めから遅れの分 0.5秒を外す）
  const back = turns.flatMap(([a, z, s]) => mv.filter((x) => x.at > a + 500 && x.at < z + 150 && x.deg * s < -0.5));
  const e = A.at(-1), f = B.at(-1), k = B[0].k;
  // 何 ms 遅れて見ると、割る人の道といちばん合うか
  const at = (L, t) => { const i = L.findIndex((x) => x.at >= t); return i < 0 ? L.at(-1) : L[i]; };
  const fit = (lag) => { const S = B.filter((x) => x.at > t0 + 700 && x.at < t1); return S.reduce((s, x) => { const y = at(A, x.at - lag); return s + Math.hypot(x.x - y.x, x.y - y.y); }, 0) / S.length; };
  const lag = Array.from({ length: 41 }, (_, i) => i * 25).reduce((m, l) => (fit(l) < fit(m) ? l : m), 0);
  const T = go.map((x) => x.cm / x.dt * 1000).sort((a, b) => a - b), pct = (p) => round(T[Math.floor(p * (T.length - 1))], 1);
  const out = { 秒: round((t1 - t0) / 1000, 1), コマ: go.length, 一番大きい1コマcm: round(Math.max(...go.map((x) => x.cm)), 2), 一番大きい1コマpx: round(Math.max(...go.map((x) => x.cm)) * k, 2), 一番大きい向き: round(Math.max(...go.map((x) => Math.abs(x.deg))), 1), 止まっていたms: Math.round(longest), 遅れms: lag, 道のずれcm: round(fit(lag), 1), 速さ: { 下1割: pct(0.1), まん中: pct(0.5), 上1割: pct(0.9) }, 着いた所: { 割る人: round([e.x, e.y, turnOf(e.h)], 1), 見る人: round([f.x, f.y, turnOf(f.h)], 1) } };
  ok('前提: 両方の画面で、10秒ほど歩いた', A.length > 300 && B.length > 300 && Math.hypot(e.x, e.y) < 600 && out.秒 > 9, out);
  ok('1 歩いている間、見ている人の画面で 0.3秒より長く止まらない', longest < 300, out);
  // 届いた位置へ1コマに残りの4分の1ずつ寄せる作りなので、知らせの間（0.2〜0.35秒 × 90cm/秒）の4分の1＝ 4.5〜8cm が、歩く人の1コマ（1.5cm）より大きくなるのは作りどおり。届いた位置へ飛び移ると 18cm より大きくなる
  ok('2 1コマで 9cm（画面では 2.5px）を超えて跳ばない', Math.max(...go.map((x) => x.cm)) <= 9, out);
  ok('3 曲がっている間、向きが反対へ戻らない・1コマで 10° より多く回らない', !back.length && Math.max(...go.map((x) => Math.abs(x.deg))) <= 10, { ...out, back: back.slice(0, 5) });
  ok('4 止まったあと、見ている人の画面の位置と向きが割る人の画面と合う（2cm・2° まで）', Math.hypot(e.x - f.x, e.y - f.y) <= 2 && Math.abs(turnOf(e.h - f.h)) <= 2, out);
  ok('5 見ている人の画面の道は、少し遅れて割る人の道をなぞる（遅れ 0.7秒・ずれ 8cm まで）', lag <= 700 && fit(lag) <= 8, out);
  const thin = (L) => L.filter((x) => x.at <= t1 + 800).map((x) => [Math.round(x.at - t0), round(x.x, 1), round(x.y, 1), round(turnOf(x.h), 1)]);
  return { out, 割る人: thin(A), 見る人: thin(B) };
}

/* ---------- チキンレース ---------- */
// 車線ごとの車の位置（m）と濃さ（落ちて消えていく途中は 1 より小さい）を、ゲームが置き直すたびに書き留める。__brk の所まで来たら、その瞬間にブレーキを押す
const armLanes = (p) => q(p, () => {
  window.__lanes = []; window.__brk = null; window.__press = null;
  const posOf = (l) => { const a = l.getBoundingClientRect(), c = l.querySelector('.ck-car').getBoundingClientRect(); return ((c.right - a.left - 48) / (a.width - 48)) * 112; }; // 車の前の端（崖の側）
  new MutationObserver(() => {
    const L = [...document.querySelectorAll('#board .ck-lane')];
    if (!L.length || window.__s?.phase !== 'open') return;
    const t = performance.now(), m = L.map(posOf);
    window.__lanes.push({ t, q: window.__s.q, cur: window.__s.cur, m, op: L.map((l) => Number(l.querySelector('.ck-car').style.opacity)), btn: document.querySelector('.ck-brake')?.disabled === false });
    if (window.__brk !== null && m[0] >= window.__brk) { window.__brk = null; window.__press = { t, m: m[0], q: window.__s.q }; document.querySelector('.ck-brake').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); }
  }).observe(document.querySelector('#board'), { subtree: true, attributes: true, attributeFilter: ['style'] });
});
// goals = 回ごとの [ホスト・ゲスト が止まる所（崖まで 100m のうち何m か。null は押さずに落ちる）]。part = 見るもの（own 自分の車・late 相手の車・cross すれ違ったときの自分の車）
function race(part, goals) {
  return async (ctx) => {
    const { ok, pages, shot, sleep } = ctx;
    if (part === 'cross') await hook(ctx, { 'js/net.js': [DROP] });
    for (const p of pages) { await grabState(p, 'chicken'); await armLanes(p); }
    // 自分が押したあとに、ほかの人から届いた「自分のブレーキの入っていない手の一覧」を数える
    if (part === 'cross') for (const p of pages) await q(p, () => { window.__lack = []; globalThis.__drop = (m) => { const w = window.__press; if (w && m.type === 'move' && !m.moves.some((x) => x.t === 'brake' && x.p === window.__o.me && x.q === w.q)) window.__lack.push([w.q, Math.round(performance.now() - w.t)]); return false; }; });
    await startGame(ctx);
    for (const p of pages) await waitFor(p, () => !!window.__o, null, 15000);
    const me = await Promise.all(pages.map((p) => q(p, () => window.__o.me))), out = [];
    for (const [n, goal] of goals.entries()) {
      for (const [i, p] of pages.entries()) ok(`前提: ${n + 1}回目 ${who(i)}: 走り出す`, await waitFor(p, (n) => window.__s.phase === 'open' && window.__s.q === n && !!document.querySelector('.ck-brake'), n, 20000));
      for (const [i, p] of pages.entries()) await q(p, async ([m, n]) => { const { slideOf } = await import(new URL('js/games/chicken.js', location.href).href); window.__lanes = []; window.__press = null; window.__brk = m === null ? null : m - slideOf(window.__s.rs[n]); }, [goal[i], n]);
      ok(`前提: ${n + 1}回目: 押すはずの人が押した`, await waitFor(pages[0], (w) => w.every(([p, on]) => !on || window.__s.brakes[p] !== null), me.map((p, i) => [p, goal[i] !== null]), 9000));
      await Promise.all(pages.map((p, i) => shot(p, `${NAME}-${n + 1}-${i}`)));
      for (const p of pages) await waitFor(p, (n) => window.__s.phase === 'shown' && window.__s.q === n, n, 9000);
      if (goal[1] === null) { await sleep(300); await Promise.all(pages.map((p, i) => shot(p, `${NAME}-${n + 1}-shown-${i}`))); }
      for (const [i, p] of pages.entries()) {
        const v = await q(p, async (n) => {
          const { finalOf, vOf } = await import(new URL('js/games/chicken.js', location.href).href), s = window.__s, w = document.querySelector('#board .ck-lane').getBoundingClientRect().width;
          return { L: window.__lanes.filter((x) => x.q === n), lack: (window.__lack ?? []).filter((x) => x[0] === n).map((x) => x[1]), press: window.__press, tb: s.brakes, fin: s.brakes.map((b) => finalOf(s.rs[n], b)), v: vOf(s.rs[n]), px: (w - 48) / 112, tags: [...document.querySelectorAll('#board .ck-tag')].map((e) => e.textContent) };
        }, n);
        const V = v.v, ACC = 0.00005, mine = me[i], other = me[1 - i], L = v.L, label = `${n + 1}回目 ${who(i)}`;
        const step = (j) => L.slice(1).map((e, a) => ({ t: e.t, dt: e.t - L[a].t, d: e.m[j] - L[a].m[j], m: e.m[j], op: e.op[j] }));
        const r = { 画面: label, 速さ: round(V * 1000, 1), コマ: L.length };
        if (v.press && part !== 'late') {
          // 走り出しの時刻を、ブレーキより前の等速のコマから出し、どのコマも式どおりの所にいるかを見る
          const before = L.filter((e) => e.m[0] > 0.5 && e.t < v.press.t), t0 = before.reduce((a, e) => a + e.t - e.m[0] / V, 0) / before.length, tb = v.press.t - t0;
          const ideal = (t, b) => { if (t <= 0) return 0; if (t < b) return V * t; const d = Math.min(t - b, V / ACC); return V * b + V * d - (ACC * d * d) / 2; };
          const bad = L.map((e) => ({ at: Math.round(e.t - v.press.t), off: round(e.m[0] - ideal(e.t - t0, v.tb[mine]), 2) })), off = Math.max(...bad.map((e) => Math.abs(e.off))), S = step(0).filter((e) => e.t - t0 > 30), slow = S.filter((e) => e.t > v.press.t && e.t < v.press.t + 250);
          const again = L.filter((e) => e.t > v.press.t && e.btn).length;
          Object.assign(r, { 押した所: round(v.press.m, 1), 押した時刻の差ms: round(tb - v.tb[mine], 0), 式とのずれm: off, 止まった所: round(L.at(-1).m[0], 2), 点に使う所: v.fin[mine].pos, 一番長いコマms: Math.round(Math.max(...S.map((e) => e.dt))), 自分のブレーキの無い一覧が届いたms: v.lack, 押したあとにボタンが押せたコマ: again });
          if (part === 'cross') {
            if (i) ok(`前提: ${label}: 押したあとに、ホストのブレーキだけが入った一覧が届く（すれ違った）`, v.lack.length > 0 && v.tb[mine] !== null, r);
            ok(`6 ${label}: すれ違っても、自分の車は押した所から式どおりに止まる（走り直さない。0.3m まで）`, off <= 0.3, { r, bad: bad.filter((e) => Math.abs(e.off) > 0.3).filter((_, k, a) => k % Math.ceil(a.length / 6) === 0) });
            ok(`6 ${label}: 押したあと、ブレーキのボタンが押せる形に戻らない`, again === 0, r);
          } else {
            ok(`1 ${label}: 自分の車は、どのコマも速さ×時間どおりの所にいる（0.3m まで。止まる・戻る・跳ぶコマが無い）`, off <= 0.3 && S.every((e) => e.d >= -0.001), r);
            ok(`2 ${label}: 押した瞬間から遅くなる（押した時刻との差 20ms まで・0.25秒たつと 1% より遅い）`, near(tb, v.tb[mine], 20) && slow.length > 5 && slow.at(-1).d / slow.at(-1).dt < V * 0.99, { r, slow: slow.map((e) => round(e.d / e.dt, 4)) });
            ok(`3 ${label}: 自分の車の止まった所が、点に使う位置と 0.5m 以内で合う`, near(L.at(-1).m[0], v.fin[mine].pos, 0.5), r);
          }
        }
        if (part === 'late') {
          // 相手の車: ブレーキの知らせは、押してから通信の遅れの分あとに届く。届いたときに後ろへ飛ばないか・落ちていないのに落ちて見えないか
          const O = step(1), back = O.reduce((m, e) => (e.d < m.d ? e : m), { d: 0 }), fell = v.fin[other].fell, faint = Math.min(...O.map((e) => e.op)), far = Math.max(...O.map((e) => e.m));
          Object.assign(r, { 相手の一番大きい戻りm: round(back.d, 2), 相手の一番大きい戻りpx: round(back.d * v.px, 1), 相手の一番先m: round(far, 1), 相手の止まった所: round(L.at(-1).m[1], 2), 相手の点に使う所: fell ? '落ちた' : v.fin[other].pos, 相手の一番うすい濃さ: round(faint, 2), 札: v.tags });
          ok(`4 ${label}: 相手の車が、1コマで 10px より多く後ろへ飛ばない`, back.d * v.px > -10, r);
          if (fell) ok(`5 ${label}: 落ちた相手の車は、崖の下へ消えていく（札も「落ちた」）`, faint < 0.7 && v.tags[1] === '💥 落ちた', r);
          else { ok(`5 ${label}: 落ちていない相手の車は、落ちて見えない（薄くならない・崖を越えない）`, faint === 1 && far <= 100.2, r); ok(`3 ${label}: 相手の車も、点に使う位置と 0.5m 以内で止まる`, near(L.at(-1).m[1], v.fin[other].pos, 0.5), r); }
        }
        out.push(r);
      }
    }
    return out;
  };
}

// 1回目の1人目は 95m で止まり、2人目は押さずに落ちる。見ている人の画面の、走っている人の車を見る
async function chickenTurn(ctx) {
  const { ok, pages, shot } = ctx, out = [];
  for (const p of pages) { await grabState(p, 'chicken'); await armLanes(p); }
  await startGame(ctx);
  for (const p of pages) await waitFor(p, () => !!window.__o, null, 15000);
  const me = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  for (const [k, stop] of [[0, 95], [1, null]]) {
    ok(`前提: ${k + 1}人目の番になる`, (await Promise.all(pages.map((p) => waitFor(p, (k) => window.__s.phase === 'open' && window.__s.q === 0 && window.__s.cur === k, k, 20000)))).every(Boolean));
    const run = await q(pages[0], () => window.__s.order[window.__s.cur]), i = me.indexOf(run), v = pages[1 - i];
    for (const p of pages) await q(p, () => { window.__lanes = []; window.__press = null; window.__brk = null; });
    if (stop !== null) await q(pages[i], async (m) => { const { slideOf, xOf } = await import(new URL('js/games/chicken.js', location.href).href); window.__brk = m - slideOf(xOf(window.__s, window.__o.me)); }, stop);
    if (stop === null) await waitFor(v, () => window.__lanes.some((e) => e.op[1] < 1), null, 9000).then(() => shot(v, 'chicken-turn-fall'));
    ok(`前提: ${k + 1}人目の番が終わる`, await waitFor(v, (k) => window.__s.phase !== 'open' || window.__s.cur !== k, k, 12000));
    const L = (await q(v, () => window.__lanes)).filter((e) => e.cur === k), faint = Math.min(...L.map((e) => e.op[1])), far = Math.max(...L.map((e) => e.m[1])), fall = L.filter((e) => e.op[1] < 1);
    const r = { 番: k + 1, 走った人: who(i), 止まる所: stop, コマ: L.length, 一番先m: round(far, 1), 一番うすい濃さ: round(faint, 2), 落ちて見えたms: fall.length ? Math.round(fall.at(-1).t - fall[0].t) : 0, 最後の位置m: round(L.at(-1).m[1], 1) };
    out.push(r);
    if (stop !== null) ok('1 止まった人の車は、見ている人の画面で落ちて見えず、止まった所に着く', faint === 1 && far <= 100.2 && near(r.最後の位置m, stop, 1), r);
    else ok('2 落ちた人の車は、次の番になる前に、落ちるところが 0.15秒以上見えて、消えるまで落ちきる', faint <= 0.05 && r.落ちて見えたms >= 150, r);
  }
  return out;
}

/* ---------- スロットカー ---------- */
// 描き替えごとに、車の体と順位表の板を描いた順と、描き終わったあとの車の体の色を書き留める（window.__want を立てた間だけ）
const armCars = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype, { fill, drawImage } = P, COL = ['#e0553a', '#2f6fb3', '#2e9a52', '#d9a20c'];
  let L = [];
  window.__cars = null;
  P.drawImage = function (...a) { // 1枚の描き始め（コースの絵）: ここで、前の1枚の描き上がりの色を読む
    if (this.canvas.className.startsWith('ac-canvas') && this.canvas.isConnected) {
      if (window.__want && L.length) {
        const k = parseFloat(this.canvas.style.width) / 1040, dpr = window.devicePixelRatio, board = L.findIndex((x) => !x.m);
        window.__cars = L.map((x, i) => x.m && { col: x.col, over: i > board, x: Math.round(x.m.e / dpr / k - 520), y: Math.round(720 - x.m.f / dpr / k), px: [...this.getImageData(x.m.a * -12 * k + x.m.c * 8 * k + x.m.e, x.m.b * -12 * k + x.m.d * 8 * k + x.m.f, 1, 1).data].slice(0, 3) }).filter(Boolean);
      }
      L = [];
    }
    return drawImage.apply(this, a);
  };
  P.fill = function (...a) { const m = this.getTransform(); if (COL.includes(this.fillStyle) && this.globalAlpha === 1 && m.e) L.push({ col: this.fillStyle, m }); else if (this.fillStyle === 'rgba(30, 18, 8, 0.6)') L.push({}); return fill.apply(this, a); };
});
async function slotBoard(ctx) {
  const { ok, pages, sleep, shot } = ctx;
  for (const p of pages) {
    await grabState(p, 'slotcar');
    await q(p, async () => {
      const m = await import(new URL('js/games/slotcar.js', location.href).href), { SEGS, START, LAP } = m, G = window.__G, f = G.init;
      window.__slc = m;
      const at = (L, g) => (SEGS[L].slice(0, g).reduce((a, b) => a + b, 0) - START + LAP) % LAP;
      // 4台とも、左の上（区間3）か下（区間7）のカーブへ、押したまま入る所から始める。まん中の2台はゆっくり入り、カーブの終わりの近くで飛び出す。CPU も押したままの車にする
      const from = [[7, 12], [3, 8], [7, 8], [3, 12]];
      G.init = function () { const s = f.apply(this, arguments); s.c.forEach((c, i) => { const [g, v] = from[i]; Object.assign(c, { d: at(s.lane[i], g), v, th: 1 }); }); return s; };
      G.cpu = () => null;
      window.__want = true;
    });
    await armCars(p);
  }
  // 計算: 2〜4人で、左の2つのカーブへいろいろな速さで入って飛び出したときに、止まった車が板にかかる形の数（車は 50×26）。走っているだけの車は板にかかるか
  const geo = await q(pages[0], () => {
    const { SEGS, START, LAP, OFFS, geomAt, run, segOf, posOf, lanesFor } = window.__slc, G = window.__G, out = {};
    const cover = (x0, y0, a, H) => { let n = 0, k = 0; for (let i = -24; i <= 24; i += 4) for (let j = -12; j <= 12; j += 3) { const x = x0 + Math.cos(a) * i - Math.sin(a) * j, y = y0 + Math.sin(a) * i + Math.cos(a) * j; k++; if (x > -515 && x < -283 && Math.abs(y) < H / 2) n++; } return n / k; };
    for (const n of [2, 3, 4]) {
      const H = n * 46 + 52; let all = 0, hit = 0, half = 0, on = 0;
      for (const [i, L] of lanesFor(n).entries()) {
        for (let d = 0; d < LAP; d += 10) { const [x, y, a] = geomAt(OFFS[L], d, L); on = Math.max(on, cover(x, y, a, H)); }
        for (const g of [3, 7]) for (let v = 8; v <= 20; v += 0.5) {
          const s = { ...G.init(n, 1, {}), phase: 'play' }, c = s.c[i];
          s.c.forEach((e) => { e.off = 1e9; }); Object.assign(c, { off: 0, d: (SEGS[L].slice(0, g).reduce((a, b) => a + b, 0) - START + LAP) % LAP, v, th: 1 });
          while (!c.off && segOf(L, posOf(c.d))[0] === g) run(s, s.t + 1);
          if (!c.fv) continue;
          const [x, y, h] = geomAt(OFFS[L], posOf(c.d), L), t = g === 7 ? -1 : 1, r = 60 + c.fv * 9, e = cover(Math.max(-486, x + Math.cos(h - t * 0.45) * r), y + Math.sin(h - t * 0.45) * r, h + 5.5 * t, H);
          all++; if (e) hit++; if (e > 0.5) half++;
        }
      }
      out[n + '人'] = { 板の高さ: H, 飛び出し: all, 板にかかる: hit, 半分より多く: half, 走る車のかかり: +on.toFixed(2) };
    }
    return out;
  });
  ok('1 ふつうに走っている車は、2〜4人のどの板にもかからない', Object.values(geo).every((x) => x.走る車のかかり === 0), geo);
  await startGame(ctx);
  const went = await Promise.all(pages.map((p) => waitFor(p, () => { const c = window.__slc.peekUi()?.cars; return c && [1, 2].every((i) => c[i].off > 30 && c[i].off < 95); }, null, 20000)));
  ok('前提: まん中の2台が、左のカーブで飛び出して止まる', went.every(Boolean), await q(pages[0], () => window.__slc.peekUi()));
  const see = async (size) => { for (const [i, p] of pages.entries()) { const v = await q(p, () => window.__cars); await shot(p, `slot-board-${size}-${i}`); const on = v.filter((c) => c.x > -515 && c.x < -283 && Math.abs(c.y) < 118), rgb = (h) => [1, 3, 5].map((j) => parseInt(h.slice(j, j + 2), 16)); ok(`前提: ${size}・${who(i)}: 板にかかって止まった車が2台ある`, on.length === 2, v); ok(`2 ${size}・${who(i)}: 板にかかった車も、板の下に暗く沈まず、車の色のまま見える`, on.length > 0 && on.every((c) => c.over && Math.hypot(...rgb(c.col).map((e, j) => e - c.px[j])) < 40), on); } };
  await see('幅390');
  for (const p of pages) await p.setViewportSize({ width: 1280, height: 800 });
  await sleep(150);
  await see('幅1280');
  return geo;
}

// 状態の欄の「赤 ホスト」「緑 🤖…」ごとに、色の名前と、そのすぐ後ろの字が同じ行にあるか。名前の長さは部屋ごとに違うので、欄の幅を狭めていって、どこで折れても同じ行かを見る
const nameLines = (p) => q(p, () => {
  const box = document.querySelector('#status .status-sub'), was = box.style.width, out = new Map();
  const same = (e) => {
    let n = e.nextSibling; const r = document.createRange(), at = n.textContent.search(/\S/);
    if (at < 0) n = n.nextSibling;
    if (n.nodeType === 3) { r.setStart(n, Math.max(0, at)); r.setEnd(n, Math.max(0, at) + 1); } else r.selectNode(n);
    const a = e.getBoundingClientRect(), b = r.getBoundingClientRect();
    return [e.textContent + ' ' + n.textContent.trim().slice(0, 8), Math.abs(a.top + a.height / 2 - b.top - b.height / 2) < 8];
  };
  for (let w = box.clientWidth; w >= 120; w -= 6) { box.style.width = w + 'px'; for (const e of box.querySelectorAll('span[style*="color"]')) { const [k, v] = same(e); out.set(k, (out.get(k) ?? true) && v); } }
  box.style.width = was;
  return [...out];
});

/* ---------- 紙相撲 ---------- */
// 中の状態を出す。CPU は、__noCpu の間はトンを押さない
const SUMO = { 'js/games/sumo.js': [['  let heardPT = 0;\n', '  let heardPT = 0;\n  globalThis.__sm = { me, get game() { return game; }, get ring() { return ring; }, get ws() { return host ? ring.w : shown.w; }, toScreen };\n'], ['    for (const p of cpuSeatsNow()) {\n', '    for (const p of globalThis.__noCpu ? [] : cpuSeatsNow()) {\n']] };
// 描き替えごとに、描いた力士の位置（画面の px と生きているか）と、流し直し（◀◀ と金の輪の力士）を書き留める
const armSm = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype, { fillText, arc, stroke, clearRect } = P, now = () => performance.timeOrigin + performance.now();
  window.__rep = []; window.__pos = []; window.__noCpu = true;
  let c = null, L = [];
  P.clearRect = function (...a) { L = []; window.__tags = []; return clearRect.apply(this, a); };
  P.arc = function (...a) { c = [a[0], a[1]]; return arc.apply(this, a); };
  P.stroke = function (...a) { if (this.strokeStyle === '#f2c230') L.push(c); return stroke.apply(this, a); };
  P.fillText = function (t, ...a) {
    const w = this.measureText(t).width, x = this.textAlign === 'center' ? a[0] - w / 2 : a[0];
    if (t === '◀◀') window.__rep.push({ t: now(), w: L, ph: globalThis.__sm.game.phase, box: [x, a[1] - 13, x + w, a[1] + 1] });
    else if (this.font.includes('12px')) window.__tags.push({ t, box: [x - 5, a[1] - 12, x + w + 5, a[1] + 4] }); // 名札の白い下地
    return fillText.call(this, t, ...a);
  };
  const f = () => { const s = globalThis.__sm; if (s) window.__pos.push({ t: now(), ph: s.game.phase, rd: s.game.round, w: s.ws.map((w) => [...s.toScreen(w.x, w.y), w.alive]) }); requestAnimationFrame(f); };
  requestAnimationFrame(f);
});
const smFight = (ctx) => Promise.all(ctx.pages.map((p) => waitFor(p, () => globalThis.__sm?.game.phase === 'fight' && !globalThis.__sm.game.over, null, 20000)));
async function smGo(ctx) {
  await hook(ctx, SUMO);
  for (const p of ctx.pages) await armSm(p);
  await startGame(ctx);
  ctx.ok('前提: どの画面でも取り組みが始まる', (await smFight(ctx)).every(Boolean));
  return Promise.all(ctx.pages.map((p) => q(p, () => globalThis.__sm.me)));
}
// 席 p の力士に、土俵の外へ向かう勢いを付ける（ホストの画面で。at = この時刻まで取り組みの時計が進んだら）
const smPush = (host, p, v, at = 0) => q(host, ([p, v, at]) => { const f = () => { const r = globalThis.__sm.ring; if (r.t < at) { requestAnimationFrame(f); return; } const w = r.w[p], d = Math.hypot(w.x, w.y); w.vx = (w.x / d) * v; w.vy = (w.y / d) * v; }; f(); }, [p, v, at]);
async function sumoTime(ctx) {
  const { pages, host, ok, sleep, shot } = ctx, me = await smGo(ctx), cpu = [0, 1, 2].find((s) => !me.includes(s)), out = [];
  for (const [n, name] of ['だれも倒れない', '終わる直前に1人だけ倒れる'].entries()) {
    for (const p of pages) await q(p, () => { window.__rep = []; window.__pos = []; });
    await q(host, () => { globalThis.__sm.ring.t = 27.8; }); // 30秒の終わりの近くまで、取り組みの時計を進める
    if (n) await smPush(host, cpu, 3, 29.1);
    ok(`前提: ${name}: 時間切れで決まる`, (await Promise.all(pages.map((p) => waitFor(p, () => globalThis.__sm.game.phase === 'show', null, 8000)))).every(Boolean));
    await sleep(700);
    await Promise.all(pages.map((p, i) => shot(p, `sumo-time-${n + 1}-${i}`)));
    await sleep(1500);
    const ring = await q(host, () => { const s = globalThis.__sm; return { t: +s.ring.t.toFixed(2), alive: s.ring.w.map((w) => w.alive), why: s.ring.w.map((w) => w.why), last: s.game.last }; });
    ok(`前提: ${name}: 30秒たって、${n ? 2 : 3}人が残っている`, ring.t >= 30 && ring.alive.filter(Boolean).length === (n ? 2 : 3), ring);
    for (const [i, p] of pages.entries()) {
      const v = await q(p, (cpu) => { const e = window.__pos.find((x) => x.ph === 'show'), L = window.__pos.filter((x) => x.t <= e.t && e.t - x.t <= 900); return { rep: window.__rep.length, from: L[0].w[cpu][2], to: e.w[cpu][2] }; }, cpu);
      if (n) ok(`前提: ${name} ${who(i)}: 決まる前の 0.9秒の間に、この画面でも1人が倒れた`, v.from && !v.to, v);
      ok(`1 ${name} ${who(i)}: 時間切れの決着のあと、流し直しが始まらない`, v.rep === 0, v);
      out.push({ name, 画面: who(i), ...v });
    }
    if (!n) { await host.locator('#board button', { hasText: 'もう一回' }).click({ timeout: 6000 }); ok('前提: もう一回で次の試合になる', (await smFight(ctx)).every(Boolean)); }
  }
  return out;
}
async function sumoLag(ctx) {
  const { pages, host, ok, sleep } = ctx, [g] = ctx.guests, me = await smGo(ctx), lag = [[], []], gap = [];
  const press = (p) => q(p, () => { document.querySelector('.sm-tap').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return performance.timeOrigin + performance.now(); });
  for (let i = 0; i < 20; i++) {
    // 力士を始めの位置で止め、ゲストの画面でも止まるまで待ってから、2人が同時に1回ずつ押す（押す時刻は、送る間隔の中でばらける）
    await q(host, () => { const r = globalThis.__sm.ring; r.t = 1; r.w.forEach((w, p) => { const a = Math.PI / 2 + (2 * Math.PI * p) / r.w.length; Object.assign(w, { x: Math.cos(a) * 0.5, y: Math.sin(a) * 0.5, vx: 0, vy: 0, dir: a + Math.PI, wob: 0 }); }); });
    await sleep(700 + Math.random() * 200);
    ok(`前提: ${i + 1}回目: ゲストの画面でも力士が止まる`, await waitFor(g, () => { const L = window.__pos, z = L.at(-1); return z && z.t - L[0].t > 300 && L.every((x) => x.t < z.t - 300 || x.w.every((c, p) => Math.hypot(c[0] - z.w[p][0], c[1] - z.w[p][1]) < 0.5)); }, null, 4000));
    for (const p of pages) await q(p, () => { window.__pos = []; });
    const t = await Promise.all([press(host), press(g)]);
    await sleep(1100);
    const [H, G] = await Promise.all(pages.map((p) => q(p, () => window.__pos)));
    for (const k of [0, 1]) { const a = G[0].w[me[k]], e = G.find((x) => Math.hypot(x.w[me[k]][0] - a[0], x.w[me[k]][1] - a[1]) > 1); lag[k].push(e ? e.t - t[k] : Infinity); }
    // 同じ時刻の、ホストの力士の位置の差（土俵の半径を 1 とする。向きは画面ごとに回っているので、まん中からでなく始めの所から動いた長さで比べる）
    const run = (L, x) => Math.hypot(x.w[me[0]][0] - L[0].w[me[0]][0], x.w[me[0]][1] - L[0].w[me[0]][1]) / (340 * 0.42);
    for (const x of G.filter((x) => x.t > t[0])) { const y = H.findLast((y) => y.t <= x.t); if (y) gap.push(Math.abs(run(H, y) - run(G, x))); }
  }
  const S = lag.map((L) => [...L].sort((a, b) => a - b)), mid = (L) => L[Math.floor(L.length / 2)], late = (L) => L.filter((x) => x === Infinity).length; // 1.1秒たっても動き出さなかった回。公開の中継サーバーがつかえることがあるので、20回のうち2回までは見のがす
  gap.sort((a, b) => a - b);
  const out = { ホストのトンms: { まん中: Math.round(mid(S[0])), 一番早い: Math.round(S[0][0]), 一番遅い: Math.round(S[0].filter(Number.isFinite).at(-1)), 届かない: late(S[0]) }, 自分のトンms: { まん中: Math.round(mid(S[1])), 一番早い: Math.round(S[1][0]), 一番遅い: Math.round(S[1].filter(Number.isFinite).at(-1)), 届かない: late(S[1]) }, 位置の差: { まん中: round(mid(gap)), 一番大きい: round(gap.at(-1)) }, 送る間隔: 200 };
  ok('1 ホストがトンを押してから、ゲストの画面でその力士が動き出すまでの真ん中の値が1秒以下（20回）', S[0].length === 20 && mid(S[0]) <= 1000 && late(S[0]) <= 2, out);
  ok('2 ゲストが自分のトンを押してから、自分の画面で動き出すまでの真ん中の値も1秒以下（20回）', S[1].length === 20 && mid(S[1]) <= 1000 && late(S[1]) <= 2, out);
  return out;
}
async function sumoReplay(ctx) {
  const { pages, host, ok, sleep, shot } = ctx, [g] = ctx.guests, me = await smGo(ctx), out = [], B = await g.locator('#board canvas').boundingBox();
  // 3回戦: [負ける人（0 ホスト・1 ゲスト）, ゲストの画面で流している間に土俵を押すか]
  for (const [n, [lose, tap]] of [[1, false], [0, true], [0, false]].entries()) {
    ok(`前提: ${n + 1}回戦が始まる`, (await smFight(ctx)).every(Boolean));
    for (const p of pages) await q(p, () => { window.__rep = []; window.__pos = []; });
    await sleep(1100);
    await smPush(host, me[lose], 2.2);
    ok(`前提: ${n + 1}回戦: ゲストの画面で決まり、流れ始める`, await waitFor(g, () => globalThis.__sm.game.phase === 'show' && window.__rep.length > 5, null, 6000));
    let hit = null;
    if (tap) { await g.mouse.click(B.x + B.width / 2, B.y + B.height / 2); hit = await q(g, () => performance.timeOrigin + performance.now()); } else { await sleep(600); await shot(g, `sumo-replay-${n + 1}`); }
    await waitFor(g, () => globalThis.__sm.game.phase === 'count' || globalThis.__sm.game.over, null, 6000);
    await sleep(500);
    // この台本の描き替えはゲームより先に呼ばれるので、ゲームがそのコマに描いた位置は1つ後に読める
    const { rep, pos } = await q(g, () => ({ rep: window.__rep, pos: window.__pos })), i1 = pos.findIndex((x) => x.ph === 'show'), end = pos[i1 + 1], next = pos.find((x) => x.t > end.t && x.ph === 'count'), F = pos.slice(pos.findIndex((x) => x.t >= pos[i1].t - 900) + 1, i1 + 12); // 決まったあとの10コマ（本当の位置へ寄せ切るまで）も流す
    const runs = rep.slice(1).filter((x, i) => x.t - rep[i].t > 200).length + 1, ms = Math.round(rep.at(-1).t - rep[0].t);
    // 流し直しの k（0〜1。1.8秒で1）の位置が、元の動きの同じ割合の所（前後1.5コマまで）とどれだけ離れているか。寄せている間（最後の10コマ）は sumo-mark で見る
    const at = (i, p) => { const k = Math.max(0, Math.min(F.length - 2, Math.floor(i))), u = Math.max(0, Math.min(1, i - k)); return [0, 1].map((c) => F[k].w[p][c] * (1 - u) + F[k + 1].w[p][c] * u); };
    const off = Math.max(...rep.map((x) => ({ ...x, i: ((x.t - rep[0].t) / 1800) * (F.length - 1) })).filter((x) => x.i < F.length - 11).map((x) => Math.min(...[-1.5, -1, -0.5, 0, 0.5, 1, 1.5].map((e) => Math.max(...x.w.map((c, p) => { const y = at(x.i + e, p); return Math.hypot(c[0] - y[0], c[1] - y[1]); }))))));
    const way = F.slice(1).reduce((a, x, i) => a + Math.hypot(x.w[me[lose]][0] - F[i].w[me[lose]][0], x.w[me[lose]][1] - F[i].w[me[lose]][1]), 0);
    const r = { 回: n + 1, runs, ms, 元の動きとのずれpx: round(off, 1), 負けた力士の動いた長さpx: round(way, 1), 段階: [...new Set(rep.map((x) => x.ph))], 次の数えまでms: next && Math.round(next.t - rep.at(-1).t), 押してから止まるまでms: hit && Math.round(rep.at(-1).t - hit) };
    out.push(r);
    ok(`前提: ${n + 1}回戦: 決まる前の 0.9秒に、負けた力士が土俵の外へ動いている`, way > 25 && !end.w[me[lose]][2], r);
    if (tap) ok(`3 ${n + 1}回戦: 流れている間に土俵を押すと、そこで止まり、残りは流れない`, runs === 1 && rep.at(-1).t - hit <= 50 && ms < 1400, r);
    else ok(`1 ${n + 1}回戦: 決まる直前の 0.9秒の動きが、1回だけ、倍の 1.8秒かけて流れて終わる（元の動きとのずれ 6px まで）`, runs === 1 && near(ms, 1790, 80) && off <= 6, r);
    ok(`2 ${n + 1}回戦: 次の回の数えが始まる前に消えている`, r.段階.join() === 'show' && (!next || rep.at(-1).t < next.t), r);
    // 流し終わったあとの力士: 決まったときの所にいて、次の回ではホストと同じ始めの所に戻る
    const still = pos.filter((x) => x.ph === 'show' && x.t > rep.at(-1).t), now = await Promise.all(pages.map((p) => q(p, () => { const s = globalThis.__sm; return { over: s.game.over, w: s.ws.map((w) => [w.x, w.y, w.alive]) }; })));
    ok(`2 ${n + 1}回戦: 流し終わったあと、力士がホストの画面と同じ所にいる（土俵の半径の 1% まで）`, still.length > 5 && now[0].w.every((w, p) => near(w[0], now[1].w[p][0], 0.01) && near(w[1], now[1].w[p][1], 0.01) && w[2] === now[1].w[p][2]) && (n < 2 ? now[1].w.every((w) => w[2]) : now[1].over), { r, now });
  }
  return out;
}
async function sumoMark(ctx) {
  const { pages, host, ok, sleep, shot } = ctx, me = await smGo(ctx), cpu = [0, 1, 2, 3].filter((s) => !me.includes(s)), out = [];
  await sleep(600);
  for (const p of pages) await q(p, () => { window.__rep = []; });
  // 人2人と CPU 1人を土俵の外へ押し出す（自分の力士は、どちらの画面でも下へ出る）。最後の1人は勢いよく出す（ゲストの画面の位置が、決まった所から遅れる）
  await Promise.all([me[0], cpu[0]].map((s) => smPush(host, s, 1.9)));
  await sleep(800);
  await smPush(host, me[1], 3.5);
  ok('前提: どの画面でも決まって、流れ始める', (await Promise.all(pages.map((p) => waitFor(p, () => window.__rep.length > 5, null, 6000)))).every(Boolean));
  await sleep(500);
  await Promise.all(pages.map((p, i) => shot(p, `sumo-mark-${i}`)));
  await sleep(1400);
  // 絵は丸く切り抜いて見せている（style.css の border-radius）ので、四角の角が全部、半径 170 の丸の中にあるか
  const inside = ([a, b, c, d]) => [[a, b], [c, b], [a, d], [c, d]].every(([x, y]) => Math.hypot(x - 170, y - 170) <= 170.5);
  for (const [i, p] of pages.entries()) {
    const v = await q(p, () => ({ round: getComputedStyle(document.querySelector('.sm-canvas')).borderRadius, tags: window.__tags, mark: window.__rep[0].box, last: window.__rep.at(-1).w, end: globalThis.__sm.ws.map((w) => [...globalThis.__sm.toScreen(w.x, w.y), w.alive]) }));
    const r = { 画面: who(i), 印: round(v.mark, 0), 名札: v.tags.map((x) => [x.t, round(x.box, 0), inside(x.box)]), 負けた力士の残りpx: v.end.map((w, k) => (w[2] ? null : round(Math.hypot(w[0] - v.last[k][0], w[1] - v.last[k][1]), 1))) };
    out.push(r);
    ok(`前提: ${who(i)}: 絵が丸く切り抜かれていて、力士3人が土俵の外へ出た`, v.round === '50%' && v.end.filter((w) => !w[2]).length === 3 && v.tags.length === 4, r);
    ok(`1 ${who(i)}: ◀◀ の印が、切り抜いた丸の中に全部入る`, inside(v.mark), r);
    ok(`2 ${who(i)}: 4人の名札が、切り抜いた丸の中に全部入る`, v.tags.every((x) => inside(x.box)), r);
    ok(`3 ${who(i)}: 流し直しの力士が、決まった所（✕ の所）まで動いて終わる（3px まで）`, r.負けた力士の残りpx.every((x) => x === null || x <= 3), r);
    const names = await nameLines(p);
    ok(`4 ${who(i)}: 状態の欄で、色の名前と人の名前が同じ行にある`, names.length === 4 && names.every((x) => x[1]), names);
  }
  return out;
}

/* ---------- エアホッケー ---------- */
const HOCKEY = { 'js/net.js': [DROP], 'js/games/hockey.js': [['  function onlineRestart() {', '  globalThis.__hk = { net, get st() { return st; }, get T() { return T; }, dv: () => driven(), get limit() { return limit; }, toScreen, levels: CPU_LEVELS, get replay() { return replay; } };\n  function onlineRestart() {']] };
// 流し直し（暗くする幕・金の跡・半透明のパック・◀◀）を、描き替えごとに書き留める
const armHk = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype, { fillText, arc, clearRect, fillRect } = P;
  window.__rep = []; let c = null, dim = 0;
  P.clearRect = function (...a) { c = null; dim = 0; return clearRect.apply(this, a); };
  P.fillRect = function (...a) { if (this.fillStyle === 'rgba(0, 0, 0, 0.3)') dim++; return fillRect.apply(this, a); };
  P.arc = function (...a) { c = [a[0], a[1]]; return arc.apply(this, a); };
  P.fillText = function (t, ...a) { if (t === '◀◀') { const w = this.measureText(t).width; const h = globalThis.__hk, F = h.replay?.frames; if (F && window.__frames?.src !== F) window.__frames = { src: F, t0: h.replay.t0, list: F.map((e) => ({ t: e.t, p: h.toScreen(...e.p[0]) })) }; window.__rep.push({ t: performance.now(), x: c?.[0], y: c?.[1], dim, pause: globalThis.__hk.st.pause, left: this.textAlign === 'center' ? a[0] - w / 2 : a[0] }); } return fillText.call(this, t, ...a); };
  // 流し直しの元になる、描いたパックの位置（ゴールのあとの止まっている間は覚えない）
  window.__path = [];
  const f = () => { const h = globalThis.__hk, u = h?.st.pucks[0]; if (u && h.st.pause <= 0) window.__path.push({ t: performance.now(), p: h.toScreen(u.x + (u.ox ?? 0), u.y + (u.oy ?? 0)), n: h.st.lost.join() }); requestAnimationFrame(f); };
  requestAnimationFrame(f);
});
async function hkGo(ctx) {
  const { pages, ok, sleep } = ctx;
  await hook(ctx, HOCKEY);
  for (const p of pages) await armHk(p);
  await startGame(ctx);
  const st = await Promise.all(pages.map((p) => waitFor(p, () => globalThis.__hk?.net?.started === true, null, 25000)));
  ok('前提: どの画面でも試合が始まった', st.every(Boolean), st);
  await sleep(1200);
  return Promise.all(pages.map((p) => q(p, () => globalThis.__hk.dv())));
}
const hkSee = (p) => q(p, () => { const { st, net, T } = globalThis.__hk, u = st.pucks[0]; return { lost: st.lost.slice(), rank: st.over?.rank.slice() ?? null, timeUp: st.timeUp, banner: st.banner, zone: T.zone(u), owner: net.owners[0], pause: +st.pause.toFixed(2), played: +st.played.toFixed(2), text: document.querySelector('#status .status-main')?.textContent, again: [...document.querySelectorAll('#board button')].some((b) => b.textContent.includes('もう一回')) }; });
// パックを席 s の陣地へ渡し（持っている画面で動かす）、その席の画面で、マレットの横からゴールへ流し込む
async function hkGive(ctx, pageOf, s) {
  for (const p of ctx.pages) await q(p, (s) => { const { st, T, net, dv } = globalThis.__hk; if (net.owners[0] === s || !dv().includes(net.owners[0])) return; const h = T.home(s); Object.assign(st.pucks[0], { x: T.n === 2 ? h.x : h.x * 0.8, y: T.n === 2 ? (s ? 0.5 : T.h - 0.5) : h.y * 0.8, vx: 0, vy: 0 }); }, s);
  return waitFor(pageOf(s), (s) => globalThis.__hk.net.owners[0] === s, s, 6000);
}
const hkIn = (p, s, near0 = true, go = 1) => q(p, ([s, near0, go]) => {
  const { st, T } = globalThis.__hk, u = st.pucks[0];
  if (T.n === 2) Object.assign(u, { x: T.w / 2 + 0.12, y: s ? (near0 ? 0.05 : 0.62) : T.h - (near0 ? 0.05 : 0.62), vx: 0, vy: (s ? -1 : 1) * (near0 ? 3 : 1.3) * go });
  else { const h = T.home(s), l = Math.hypot(h.x, h.y), e = { x: h.x / l, y: h.y / l }, r = T.geo.A - 0.06; Object.assign(u, { x: e.x * r - e.y * 0.12, y: e.y * r + e.x * 0.12, vx: e.x * 3 * go, vy: e.y * 3 * go }); }
}, [s, near0, go]);
async function hkCpu3(ctx) {
  const { pages, host, ok, sleep, shot } = ctx, [g] = ctx.guests;
  const dv = await hkGo(ctx), [me, cpu] = dv[0], [gs] = dv[1], pageOf = (s) => (s === gs ? g : host), out = {};
  ok('前提: ホストが自分と CPU の席を、ゲストが自分の席を動かしている', dv[0].length === 2 && dv[1].length === 1 && new Set([me, cpu, gs]).size === 3, dv);
  const lost = [0, 0, 0];
  const goal = async (s, label) => {
    ok(`前提: ${label}: パックが席${s}の陣地へ渡る`, await hkGive(ctx, pageOf, s));
    lost[s]++;
    await hkIn(pageOf(s), s);
    const same = await Promise.all(pages.map((p) => waitFor(p, (w) => globalThis.__hk.st.lost.join() === w, lost.join(), 6000)));
    const v = await Promise.all(pages.map(hkSee));
    ok(`1 ${label}: 失点が2台で同じに増える（${lost.join('・')}）`, same.every(Boolean) && v.every((x) => x.text.startsWith(`失点 ${lost.join(' ・ ')}`) || x.rank), v);
    return v;
  };
  // (a) CPU の席のゴールへ
  const v1 = await goal(cpu, 'CPU の席のゴール');
  await sleep(250);
  await Promise.all(pages.map((p, i) => shot(p, `hk-cpu3-goal-${i}`)));
  ok('2 入ったパックは、2台とも CPU の陣地から置き直される（持ち主も CPU の席）', v1.every((x) => x.zone === cpu && x.owner === cpu), v1);
  const was = await Promise.all(pages.map(hkSee));
  const on = await waitFor(host, (t) => { const { st } = globalThis.__hk; return st.pause <= 0 && st.played > t + 1.5; }, was[0].played, 8000);
  const v2 = await Promise.all(pages.map(hkSee));
  ok('3 そのあとも、2台とも時計が進んで試合が続く（決着にならない・「もう一回」も出ない）', on && v2.every((x, i) => x.played > was[i].played && !x.rank && !x.again), { was, v2 });
  // (b) 失点に差がある形で時間切れ
  await goal(cpu, 'CPU の2点目'); await sleep(1300);
  await goal(gs, 'ゲストの失点'); await sleep(1300);
  const toEnd = async () => { for (const p of pages) await q(p, () => { const h = globalThis.__hk; h.st.played = h.limit - 0.5; }); return Promise.all(pages.map((p) => waitFor(p, () => globalThis.__hk.st.timeUp === true, null, 6000))); };
  ok('前提: 2台とも時間切れになる', (await toEnd()).every(Boolean));
  await sleep(700);
  const v3 = await Promise.all(pages.map(hkSee));
  await Promise.all(pages.map((p, i) => shot(p, `hk-cpu3-rank-${i}`)));
  const want = []; want[me] = 1; want[gs] = 2; want[cpu] = 3;
  ok('4 失点に差があると、2台とも同じ順位で終わり、字もその順位になる', v3.every((x) => x.rank?.join() === want.join()) && v3[0].text.startsWith('あなたの勝ち') && v3[1].text === 'あなたは2位' && v3.every((x) => x.again), v3);
  // (c) もう一回 → いちばん少ない2人が同点で時間切れ → 延長 → 次の1点で決着
  await host.locator('#board button', { hasText: 'もう一回' }).click();
  ok('前提: もう一回で、2台とも 0 から始まる', (await Promise.all(pages.map((p) => waitFor(p, () => { const { st, net } = globalThis.__hk; return !st.over && !st.timeUp && st.lost.join() === '0,0,0' && net.started; }, null, 12000)))).every(Boolean));
  lost.fill(0);
  await sleep(1200);
  await goal(cpu, '2試合目の CPU の失点'); await sleep(1300);
  ok('前提: 2試合目も時間切れになる', (await toEnd()).every(Boolean));
  await sleep(500);
  const v4 = await Promise.all(pages.map(hkSee));
  await Promise.all(pages.map((p, i) => shot(p, `hk-cpu3-extra-${i}`)));
  ok('5 同点の時間切れでは終わらず、2台に「（延長: 次の1点で決着）」と「同点！次の1点で決着」が出る', v4.every((x) => !x.rank && x.timeUp && x.text.includes('（延長: 次の1点で決着）') && x.banner === '同点！次の1点で決着'), v4);
  await goal(gs, '延長でゲストの失点');
  await sleep(600);
  const v5 = await Promise.all(pages.map(hkSee));
  const end = []; end[me] = 1; end[gs] = end[cpu] = 2;
  ok('6 次の1点で、2台とも同じ順位で決着する', v5.every((x) => x.rank?.join() === end.join() && x.again) && v5[0].text.startsWith('あなたの勝ち') && v5[1].text === 'あなたは2位', v5);
  await Promise.all(pages.map((p, i) => shot(p, `hk-cpu3-end-${i}`)));
  return Object.assign(out, { v1, v3, v4, v5 });
}
// 流し直しの記録をまとめる: 続きの数・長さ・始めと終わりの位置（盤の幅を 1 とした画面の位置）・元の動き（決まる直前の 0.7秒）との一番大きいずれ
const repLook = (L, W, path, was, F) => { const runs = []; for (const x of L) { const r = runs.at(-1); if (r && x.t - r.at(-1).t < 200) r.push(x); else runs.push([x]); } return runs.map((r) => ({ ms: Math.round(r.at(-1).t - r[0].t), n: r.length, from: [r[0].x / W, r[0].y / W].map((v) => round(v, 2)), to: [r.at(-1).x / W, r.at(-1).y / W].map((v) => round(v, 2)), len: round(r.slice(1).reduce((a, x, i) => a + Math.hypot(x.x - r[i].x, x.y - r[i].y), 0) / W, 2), dim: r.every((x) => x.dim === 1), pause: round(Math.min(...r.map((x) => x.pause)), 2), off: round(offOf(r, path.filter((x) => x.n === was), F) / W, 3), 元の長さms: Math.round(F.t0 - F.list[0].t) })); };
// ①覚えたコマの位置と、そのころ（前後のコマの間）に本当に描いていた位置とのずれ ②流した位置と、覚えたコマの同じ割合の所（前後 1.5コマまで）とのずれ。大きい方
const offOf = (r, P, { t0, list: F }) => {
  const seg = (x, a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = d[0] ** 2 + d[1] ** 2, u = l ? Math.max(0, Math.min(1, ((x[0] - a[0]) * d[0] + (x[1] - a[1]) * d[1]) / l)) : 0; return Math.hypot(a[0] + d[0] * u - x[0], a[1] + d[1] * u - x[1]); };
  const line = (x, L) => Math.min(...L.slice(1).map((b, k) => seg(x, L[k], b))), at = (v) => { const w = Math.max(0, Math.min(F.length - 1, v)), k = Math.min(F.length - 2, Math.floor(w)); return [0, 1].map((c) => F[k].p[c] + (F[k + 1].p[c] - F[k].p[c]) * (w - k)); };
  const a = F.map((e) => { const j = P.findIndex((x) => x.t >= e.t), i = j < 0 ? P.length : Math.max(1, j); return line(e.p, P.slice(Math.max(0, i - 2), i + 2).map((x) => x.p)); });
  const b = r.map((x) => { const i = ((x.t - t0) / 1200) * (F.length - 1), L = [at(i - 1.5)]; for (let k = Math.ceil(i - 1.5); k < i + 1.5; k++) L.push(at(k)); return line([x.x, x.y], [...L, at(i + 1.5)]); });
  return Math.max(...a, ...b);
};
async function hkReplay(ctx) {
  const { pages, host, ok, sleep, shot } = ctx, [g] = ctx.guests;
  const dv = await hkGo(ctx), pageOf = (s) => pages[dv.findIndex((d) => d[0] === s)], out = [], lost = [0, 0];
  const W = (p) => q(p, () => parseFloat(document.querySelector('#board canvas').style.width));
  // [決められる席の画面, 流している間に押すか]。1つ目と2つ目はゲストが自分で決められる・決める側、3つ目はゲストの画面を押して止める
  for (const [n, [p, tap]] of [[host, false], [g, false], [host, true]].entries()) {
    const s = dv[pages.indexOf(p)][0];
    ok(`前提: ${n + 1}点目: パックが決められる側の陣地にある`, await hkGive(ctx, pageOf, s));
    await hkIn(p, s, false, 0); // 置いたまま 1.3秒 待つ（置いた瞬間の飛びを、流し直す 0.7秒に入れない）
    await sleep(1300);
    for (const x of pages) await q(x, () => { window.__rep = []; window.__path = []; });
    const was = lost.join(), B = await g.locator('#board canvas').boundingBox();
    lost[s]++;
    await hkIn(p, s, false); // 陣地の中ほどから、マレットの横を通ってゴールへ
    const came = await Promise.all(pages.map((x) => waitFor(x, (w) => globalThis.__hk.st.lost.join() === w, lost.join(), 6000)));
    ok(`前提: ${n + 1}点目: 2台とも点が入る`, came.every(Boolean), await Promise.all(pages.map(hkSee)));
    if (tap) {
      ok('前提: 押す前は流れている', await waitFor(g, () => window.__rep.length > 5, null, 3000));
      await g.mouse.click(B.x + B.width * 0.2, B.y + B.height * 0.6);
      const a = await q(g, () => window.__rep.length); await sleep(150); const b = await q(g, () => window.__rep.length);
      ok('3 流れている間に画面を押すと、そこで止まる', b - a <= 1, { a, b });
    } else { await sleep(450); await shot(g, `hk-replay-${n + 1}`); }
    await sleep(1500);
    for (const [i, x] of pages.entries()) {
      const r = repLook(await q(x, () => window.__rep), await W(x), await q(x, () => window.__path), was, await q(x, () => ({ t0: window.__frames.t0, list: window.__frames.list }))), v = await hkSee(x), down = dv[i][0] === s;
      out.push({ 点: n + 1, 画面: who(i), r, v });
      if (tap && x === g) ok('3 止めた画面では、残りが流れない', r.length === 1 && r[0].ms < 900, r);
      else {
        ok(`1 ${n + 1}点目 ${who(i)}: 決まる直前の動きが1回だけ、約1.2秒かけて流れて終わる（元は 0.7秒）`, r.length === 1 && near(r[0].ms, 1190, 80) && r[0].dim, { r, v });
        // 決められた側の画面では下のゴール、決めた側では上のゴールへ向かう（盤の高さは幅の 1.6倍）
        // 打った人でない画面は、位置が届く前に点の知らせが来ると、ゴールの手前までしか描いていない（通信が混んだとき）。そのときは、描いた最後の所で終わればよい
        const w = await W(x), drew = await q(x, (was) => window.__path.filter((a) => a.n === was).at(-1)?.p ?? [9e3, 9e3], was), late = x !== p && !(down ? drew[1] / w > 1.42 : drew[1] / w < 0.18);
        ok(`1 ${n + 1}点目 ${who(i)}: 流れるのは決まる直前の 0.7秒の動き（描いた位置とのずれは盤の幅の 5% まで）で、ゴールの口で終わる`, r.length === 1 && r[0].off <= 0.05 && near(r[0].元の長さms, 670, 60) && (late ? Math.hypot(r[0].to[0] - drew[0] / w, r[0].to[1] - drew[1] / w) <= 0.06 : r[0].len > 0.4 && (down ? r[0].to[1] > 1.48 : r[0].to[1] < 0.12)), { r, v, late, drew: drew.map((c) => round(c / w, 2)) });
        ok(`1 ${n + 1}点目 ${who(i)}: 次の打ち合いが始まる前に消える`, r.length === 1 && r[0].pause > -0.05, { r, v });
      }
      ok(`2 ${n + 1}点目 ${who(i)}: 流し終わったあと、パックは決められた側の陣地にあり、試合が続く`, v.zone === s && v.pause <= 0 && !v.rank, v);
    }
  }
  return out;
}
async function hkMark(ctx) {
  const { pages, host, ok, sleep, shot } = ctx, [g] = ctx.guests, dv = await hkGo(ctx), s = dv[0][0];
  ok('前提: パックが決められる側の陣地にある', await hkGive(ctx, () => host, s));
  await hkIn(host, s, false);
  ok('前提: 2台とも点が入って流れ始める', (await Promise.all(pages.map((p) => waitFor(p, () => window.__rep.length > 5, null, 6000)))).every(Boolean));
  await sleep(200);
  await shot(g, 'hk-mark');
  const left = await Promise.all(pages.map((p) => q(p, () => window.__rep.at(-1).left)));
  ok('1 ◀◀ の左はしが、どちらの画面でも盤の中にある', left.every((x) => x >= 2), left);
  const names = await Promise.all(pages.map(nameLines));
  ok('2 状態の欄で、色の名前と人の名前が同じ行にある', names.every((L) => L.length === 3 && L.every((x) => x[1])), names);
  return { left, names };
}
// n 人で打ち合う。全員の画面で、CPU（ふつう）の狙い方でマウスを動かし、届いた時刻・描き替えの時刻・描いたパックの位置を書き留める
function hkWeight(n) {
  return async (ctx) => {
    const { pages, ok, sleep, shot } = ctx, sec = Number(process.env.WEIGHT_SEC) || 30, dv = await hkGo(ctx);
    ok(`前提: ${n}台が別々の席を動かしている`, dv.map((d) => d.join()).sort().join() === [...Array(n).keys()].join(), dv);
    for (const p of pages) await q(p, () => {
      const h = globalThis.__hk, me = h.dv()[0], cv = document.querySelector('#board canvas'), W = (window.__wt = { came: {}, raf: [], puck: [], busy: [] }), ids = new WeakMap(), raf0 = window.requestAnimationFrame.bind(window);
      // 描き替え1回ごとに、ゲームの計算にかかった時間（描き替えが少ないのが、ゲームの重さか PC の混み具合かを分ける）
      window.requestAnimationFrame = (cb) => raf0((now) => { const a = performance.now(); cb(now); W.busy.push(performance.now() - a); });
      globalThis.__drop = (m) => { if (m.type === 'live' && m.d?.k === 's') (W.came[m.d.c[0]] ??= []).push(performance.now()); return false; };
      setInterval(() => {
        const a = h.T.cpu(me, h.st.pucks[0], h.st.mallets[me], h.levels.normal, Math.random, h.st.mallets), [x, y] = h.toScreen(a.x, a.y), r = cv.getBoundingClientRect();
        cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, pointerType: 'mouse', pointerId: 1, clientX: r.left + x, clientY: r.top + y }));
      }, 50);
      // パックの位置（描く所・計算の所）・失点の合計・持ち主・中身が入れ替わった回数（＝届いた位置に直した・置き直した）
      let ver = 0;
      const f = (now) => { const u = h.st.pucks[0]; if (!ids.has(u)) ids.set(u, ++ver); W.raf.push(now); W.puck.push([u.x + (u.ox ?? 0), u.y + (u.oy ?? 0), h.st.lost.reduce((a, b) => a + b), h.net.owners[0], ids.get(u), u.x, u.y]); raf0(f); };
      raf0(f);
    });
    await sleep(sec * 1000);
    const V = await Promise.all(pages.map((p) => q(p, () => ({ ...window.__wt, w: globalThis.__hk.T.w, me: globalThis.__hk.dv()[0], rtt: globalThis.__hk.net.rtt, rttMax: globalThis.__hk.net.rttMax }))));
    await Promise.all(pages.map((p, i) => shot(p, `${NAME}-${i}`)));
    const gaps = (L) => L.slice(1).map((x, i) => x - L[i]).sort((a, b) => a - b), at = (L, k) => Math.round(L[Math.floor(k * (L.length - 1))]), out = [];
    for (const [i, v] of V.entries()) {
      const r = { 画面: who(i), 往復ms: [Math.round(v.rtt), Math.round(v.rttMax)], 届く間隔: {} }, D = gaps(v.raf), span = (v.raf.at(-1) - v.raf[0]) / 1000;
      for (const [s, L] of Object.entries(v.came)) { const G = gaps(L); r.届く間隔['席' + s] = { 数: L.length, まん中: at(G, 0.5), 上5分: at(G, 0.95), 一番長い: at(G, 1), '1秒より長い': G.filter((x) => x > 1000).length }; }
      // 1コマで動いた長さ（点が入って置き直されたコマは除く。台の幅を 1 とする）を、届いた位置に直したコマと、ふつうに動いたコマに分ける
      const step = v.puck.slice(1).map((x, k) => ({ t: Math.round(v.raf[k + 1] - v.raf[0]), ms: Math.round(v.raf[k + 1] - v.raf[k]), len: Math.hypot(x[0] - v.puck[k][0], x[1] - v.puck[k][1]) / v.w, goal: x[2] !== v.puck[k][2], fix: x[4] !== v.puck[k][4], err: Math.hypot(x[5] - v.puck[k][0], x[6] - v.puck[k][1]) / v.w, rest: Math.hypot(x[0] - x[5], x[1] - x[6]) / v.w })).filter((x) => !x.goal);
      const J = step.map((x) => x.len).sort((a, b) => a - b), far = step.filter((x) => x.fix && x.len > 0.25 && x.rest < x.err * 0.1), slow = step.filter((x) => x.len > 0.25 && !far.includes(x)), fixes = step.filter((x) => x.fix).map((x) => x.err).sort((a, b) => a - b);
      Object.assign(r, { 描き替え: { 秒: round(span, 1), '1秒に': round((v.raf.length - 1) / span, 1), まん中ms: at(D, 0.5), 上1分ms: at(D, 0.99), 一番長いms: at(D, 1) }, 'ゲームの計算ms まん中・上1分': [0.5, 0.99].map((k) => round(v.busy.sort((a, b) => a - b)[Math.floor(k * (v.busy.length - 1))], 1)), パックの1コマ: { 一番長い: round(J.at(-1), 3), 上1分: round(J[Math.floor(0.99 * (J.length - 1))], 3), '0.1より長い': J.filter((x) => x > 0.1).length, '直した回数': fixes.length, '直した長さ まん中・上1割・最大': fixes.length ? [0.5, 0.9, 1].map((k) => round(fixes[Math.floor(k * (fixes.length - 1))], 3)) : null, '4分の1より長く飛び移った': far.map((x) => [x.t, x.ms, round(x.len, 2)]), '4分の1より長く寄せた': slow.map((x) => [x.t, x.ms, round(x.len, 2)]) }, 点: v.puck.at(-1)[2] - v.puck[0][2], 持ち主が替わった数: v.puck.slice(1).filter((x, k) => x[3] !== v.puck[k][3]).length });
      out.push(r);
      const C = Object.values(r.届く間隔);
      ok(`前提: ${who(i)}: 打ち合いが続いた（パックが4回より多く人の間を渡った）`, r.持ち主が替わった数 > 4, r);
      // パックを持っている間だけ送るのが遅くなると、真ん中の値は変わらない（持っている人は1人なので）。長いほうから5% の所も見る（2027-01-01 の14回で 257〜312ms）
      ok(`1 ${who(i)}: ほかの ${n - 1}人の位置が届く間隔の真ん中が 150〜300ms で、長いほうから5% の所も 450ms まで`, C.length === n - 1 && C.every((x) => x.まん中 >= 150 && x.まん中 <= 300 && x.上5分 <= 450), r);
      ok(`2 ${who(i)}: 1秒より長い途切れが、30秒に1回まで`, C.every((x) => x['1秒より長い'] <= 1), r);
      // ブラウザを何枚も動かす PC が混んでいると、同じ版でも 42〜58回とばらつく。そのときは計算にかかった時間で見る
      ok(`3 ${who(i)}: 描き替えが1秒に50回以上（届かないときは、ゲームの計算が1回 8ms 以内）`, r.描き替え['1秒に'] >= 50 || r['ゲームの計算ms まん中・上1分'][1] <= 8, r);
      // 飛び移り＝届いた位置に直したコマで、描く位置とのずれが残らない。寄せる形（OFFSET_T）では、ずれの残りが1コマに2〜4割ずつ減る（描き替えの間が 17〜50ms のとき）ので、
      // 描き替えの間があいたコマは4分の1より長く動くことがある。描き替えが1秒に50回以上のときは、それも無い
      ok(`4 ${who(i)}: パックが1コマで、台の幅の4分の1より長く飛び移らない`, !far.length && (!slow.length || slow.every((x) => x.ms > 25)), r);
    }
    return out;
  };
}

/* ---------- 同時に動くゲーム（main.js の withMine） ---------- */
async function mineKeep(ctx) {
  const { pages, host, ok, sleep, shot } = ctx, [g] = ctx.guests, out = [];
  await hook(ctx, { 'js/net.js': [DROP], 'js/main.js': [['function pushMove(move) {', "globalThis.__mine = typeof keepMine === 'function' ? { keepMine, withMine } : null;\nfunction pushMove(move) {"]] });
  for (const p of pages) await grabState(p, 'pittari');
  // ゲストの画面を描き替えごとに書き留める: 止めた数字が出ているか・ボタンが押せるか。自分の「ストップ」の入っていない一覧が届いた時刻も
  await q(g, () => {
    window.__look = []; window.__lack = []; window.__at = null;
    const f = () => { if (window.__at !== null) window.__look.push([Math.round(performance.now() - window.__at), !!document.querySelector('#board .pz-clock.done'), !!document.querySelector('#board .pz-stop:not([disabled])'), window.__s.phase]); requestAnimationFrame(f); };
    requestAnimationFrame(f);
    globalThis.__drop = (m) => { if (window.__at !== null && m.type === 'move' && !m.moves.some((x) => x.t === 'stop' && x.p === window.__o.me && x.q === window.__s.q)) window.__lack.push(Math.round(performance.now() - window.__at)); return false; };
  });
  await startGame(ctx);
  for (const n of [0, 1]) {
    for (const [i, p] of pages.entries()) ok(`前提: ${n + 1}回目 ${who(i)}: 止めるボタンが出る`, await waitFor(p, (n) => window.__s?.phase === 'open' && window.__s.q === n && !!document.querySelector('#board .pz-stop:not([disabled])'), n, 20000));
    await sleep(900);
    const press = (p) => q(p, () => { window.__at = performance.now(); window.__look = []; window.__lack = []; document.querySelector('#board .pz-stop').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); });
    await Promise.all([press(g), press(host)]);
    await sleep(350);
    await shot(g, `${NAME}-${n + 1}`);
    await waitFor(g, () => window.__s.phase === 'shown', null, 9000);
    const v = await q(g, () => ({ L: window.__look.filter((x) => x[3] === 'open' && x[0] > 60), lack: window.__lack, stops: window.__s.stops })), back = v.L.filter((x) => !x[1] || x[2]);
    const r = { 回: n + 1, コマ: v.L.length, 自分の手の無い一覧が届いたms: v.lack, 元の形に戻っていたms: back.length ? [back[0][0], back.at(-1)[0]] : null, 止めた時刻: v.stops };
    out.push(r);
    ok(`前提: ${n + 1}回目: 止めたあとに、ホストの手だけが入った一覧が届く（すれ違った）`, v.lack.length > 0 && v.stops.every((x) => x !== null), r);
    ok(`1 ${n + 1}回目: 止めた数字が出たままで、「ストップ」のボタンに戻らない`, v.L.length > 20 && !back.length, r);
  }
  // 決まりだけを、作り物のゲームで見る（no = 断る局面）
  const f = (p) => q(p, async () => {
    const M = globalThis.__mine, game = { realtime: true, apply: (st, m) => (st.no ? null : { ...st, got: [...(st.got ?? []), m.z] }) }, see = (st) => M.withMine(game, st).got ?? [];
    if (!M) return null;
    M.keepMine({ z: 1 }); const a = see({}); see({ no: true }); const b = see({});
    M.keepMine({ z: 2 }); const c = see({}), now = Date.now; Date.now = () => now() + 1600; const d = see({}); Date.now = now; // 本当に待つと、その間の描き直しが、この作り物の手を断られた手として消してしまう
    return { 打ったばかり: a, 断られたあと: b, 次の手: c, 'それから1.6秒': d };
  });
  const v = await f(g), h = await f(host);
  out.push({ v, h });
  ok('2 打ったばかりの手は足し、いちど断られた手と、1.5秒より前の手は足さない', JSON.stringify(v && Object.values(v)) === '[[1],[],[2],[]]', v);
  ok('2 部屋を作った人の画面では足さない', !!h && Object.values(h).every((x) => !x.length), h);
  return out;
}

/* ---------- 人の番号（main.js の newId） ---------- */
// この台本を流している途中で、入った人の番号が本当に「cpu」で始まり（4万6千分の1）、待合室に「CPUsoo42l33t」と出て進まなくなった。入る人のくじの頭の3文字だけを仕掛けて同じことを起こす
async function idCpu(ctx) {
  const { host, guests, pages, ok, sleep, shot, watchErr, base, code } = ctx;
  const c = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP' });
  await c.addInitScript(() => {
    const f = crypto.getRandomValues.bind(crypto); let again = false; // すぐ引き直した分には仕掛けない
    window.__forced = 0;
    crypto.getRandomValues = (a) => { f(a); if (a instanceof Uint32Array && a.length === 12 && !again) { a.set([2, 15, 20]); window.__forced++; again = true; queueMicrotask(() => { again = false; }); } return a; };
  });
  const gst = await c.newPage();
  gst.setDefaultTimeout(10000);
  watchErr('ゲスト1', gst);
  await gst.goto(`${base}?room=${code}`);
  await gst.fill('#ask-name', 'ゲスト1');
  await gst.press('#ask-name', 'Enter');
  await gst.waitForSelector('#screen-play:not([hidden])');
  guests.push(gst); pages.push(gst);
  ok('前提: 番号のくじで「cpu」が出た', (await q(gst, () => window.__forced)) > 0);
  const named = await Promise.all(pages.map((p) => waitFor(p, () => document.querySelector('#board').textContent.includes('ゲスト1'), null, 6000)));
  const raw = await Promise.all(pages.map((p) => q(p, () => /CPU[a-z0-9]{9}/.exec(document.querySelector('#board').textContent)?.[0] ?? null)));
  await Promise.all(pages.map((p, i) => shot(p, `id-cpu-${i}`)));
  const good = named.every(Boolean) && raw.every((x) => x === null);
  ok('1 待合室のどちらの画面でも、入った人の名前が出て、CPU と扱われない', good, { named, raw });
  if (!good) return { raw };
  for (const p of pages) await grabState(p, 'connect4');
  await startGame(ctx);
  const put = async (p, m) => { const r = await waitFor(p, () => !!window.__o?.canMove, null, 12000); await q(p, (m) => window.__o.onMove(m), m); return r; };
  ok('前提: 部屋を作った人が先に打つ', await put(host, 3));
  ok('前提: 入った人の番になる', await waitFor(gst, () => !!window.__o?.canMove, null, 6000));
  const at = () => Promise.all(pages.map((p) => q(p, () => JSON.stringify(window.__s)))), a = await at();
  await sleep(4000); // CPU（よわい）は 1〜2秒で打つ
  const b = await at();
  ok('2 入った人の番を、CPU が代わりに打たない', a.every((x, i) => x === b[i]), { a, b });
  await put(gst, 2);
  ok('3 入った人が打つと、部屋を作った人の番になる', await waitFor(host, () => !!window.__o?.canMove, null, 6000));
  return { named, raw };
}

/* ---------- 盤のふちの名前 ---------- */
// まん中寄せで書いた字と、その直前に描いた物（機体の三角・人の丸）の横の位置を書き留める
const armNames = (p) => q(p, () => {
  const P = CanvasRenderingContext2D.prototype, { fillText } = P; let at = 0;
  window.__nm = [];
  for (const k of ['moveTo', 'arc', 'ellipse']) { const f = P[k]; P[k] = function (x, ...m) { at = x; return f.call(this, x, ...m); }; }
  P.fillText = function (t, x, y, ...m) { if (this.textAlign === 'center' && this.canvas.isConnected) window.__nm.push([t, x, this.measureText(t).width, this.canvas.clientWidth, at]); return fillText.call(this, t, x, y, ...m); };
});
// 0.5秒のあいだに書いた名前 nm の、盤の左右のふちまでの近い方の残り（負なら切れている）と、その人のいる所（盤の幅を 1 とする）
async function nameLeft(ctx, p, nm) {
  await q(p, () => { window.__nm = []; });
  await ctx.sleep(500);
  const L = (await q(p, () => window.__nm)).filter((x) => x[0] === nm);
  return L.length ? { 名前: nm, 数: L.length, 残りpx: round(Math.min(...L.map(([, x, w, k]) => Math.min(x - w / 2, k - x - w / 2))), 1), いる所: round(L.at(-1)[4] / L.at(-1)[3], 3) } : { 名前: nm, 数: 0 };
}
async function edgeDanmaku(ctx) {
  const { pages, ok, sleep, shot } = ctx, out = [];
  for (const p of pages) { await grabState(p, 'danmaku'); await armNames(p); }
  await startGame(ctx);
  for (const p of pages) await p.waitForSelector('#board canvas');
  await sleep(1500);
  // ホストは左のふち、ゲストは右のふちへ
  for (const [i, p] of pages.entries()) { const b = await p.locator('#board canvas').boundingBox(); await p.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.5); await p.mouse.move(b.x + b.width * (i ? 0.99 : 0.01), b.y + b.height * 0.6, { steps: 4 }); }
  await sleep(1500);
  for (const [i, p] of pages.entries()) {
    const v = await nameLeft(ctx, p, i ? 'ホスト' : 'ゲスト1');
    await shot(p, `edge-danmaku-${i}`);
    out.push({ 画面: who(i), ...v });
    ok(`前提: ${who(i)}の画面で、もう1人の機体がふちに寄った`, v.数 > 10 && (i ? v.いる所 <= 0.03 : v.いる所 >= 0.97), v);
    ok(`1 ${who(i)}の画面で、ふちの機体の名前が切れない`, v.残りpx >= 0, v);
  }
  return out;
}
async function edgeBeach(ctx) {
  const { host, ok, sleep, shot } = ctx, out = [];
  await hook(ctx, { 'js/games/beach.js': [['\nlet ui = null;\n', '\nlet ui = null;\nglobalThis.__bui = () => ui;\n']] });
  await grabState(host, 'beach'); await armNames(host);
  await startGame(ctx);
  ok('前提: 始まって自分の人が出る', await waitFor(host, () => !!globalThis.__bui()?.self, null, 15000));
  for (const [side, x] of [['左', 0.03], ['右', 0.97]]) {
    await q(host, (x) => { clearInterval(window.__pin); window.__pin = setInterval(() => { const m = globalThis.__bui()?.self; if (m) m.x = x; }, 5); }, x);
    await sleep(400);
    const v = await nameLeft(ctx, host, 'あなた');
    await shot(host, `edge-beach-${side === '左' ? 'l' : 'r'}`);
    out.push({ side, ...v });
    ok(`前提: ${side}のふちにいる`, v.数 > 10 && near(v.いる所, x, 0.005), v);
    ok(`1 ${side}のふちで、自分の名前が切れない`, v.残りpx >= 0, v);
  }
  return out;
}
