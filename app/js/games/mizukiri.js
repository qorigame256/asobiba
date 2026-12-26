// 水切り。川に石を投げ、水面を何回跳ねるかを競う。全員が同時に自分の画面で投げる。1〜10人・足りない分は CPU（弱め）。
// 2026-12-17 本人の決定（Claude が出した4つの案から本人が選んだ。分かれ目4つは Claude の問いに本人が答えた。action-games.md の「水切り」）:
//   - 引っぱって離す強さと、水面に当たる角度で跳ねる回数が決まる。
//   - 全員が自分の画面で同時に投げ、ほかの人の石は半透明で見える（ボウリング・ダーツと同じ形）。
//   - 石が水面に当たる瞬間に押せたら勢いが落ちにくく、ずれると足が短くなる。
//   - 勝ち負けは3投の跳ねた回数の合計（投げる回数は詳細設定で変えられる）。
//   - 流れてくる葉っぱに当たると1回おまけ、岩に当たると止まる。葉っぱと岩の並びは1投ごとに変わり、同じ投目は全員同じ。
// Claude の判断:
//   - 横から見た川。石は左の岸から右へ飛ぶ（長さは m、時間は秒）。葉っぱと岩は右から左へ流れてくる（毎秒 DRIFT m。位置は「その投目が始まってからの時刻」で決まる）。
//   - 投げ方: 盤のどこかを押して引っぱり、離すと引いたのと逆の向きへ飛ぶ（下へ引くほど上向き）。引いた長さで速さ（毎秒 5〜14m）。前へ飛ばない向きと、ほんの少しの引きでは投げない。
//     引いている間は、最初に水に着くまでの道を点線で見せ、着く所の印の色で入る角度のよさを見せる（緑＝よい・黄＝浅い/深い・赤＝深すぎて沈む）。
//   - 最初に水に入る角度（縦の速さ ÷ 横の速さ = r）: 0.35 がいちばんよく、離れるほど1回目で勢いが落ちる（`entryEff`。強く平らに投げると浅すぎ、上へ投げすぎると深すぎる）。r が STEEP 以上なら1回目で沈む（ぽちゃん）。
//     2回目からは、跳ねた石は横の速さの HOP 倍の縦の速さで上がる（形はいつも同じ。速さが落ちるほど小さく速く跳ねる）。
//   - 押す瞬間: 水に当たった時刻と押した時刻のずれ d（ms）で、横の速さが残る割合 k が決まる（`kOf`。35ms 以内 0.93 → 250ms 以上 0.70。押さなかったときも 0.70）。
//     1回の着水に数える押し方は「前の着水のあとの受け付けの終わりから、この着水の lt 秒後まで」に押した1回（lt は LATE ms まで。終わり近くの短い跳ねでは、次の跳ねの半分まで縮める）。その間に2回以上押したら押さなかったのと同じ（連打で得をしないように）。
//   - 横の速さが VMIN を下回ったら、その着水で沈む（その着水は数えない）。着水した所に葉っぱがあれば +1（1枚につき1回）。着水した所に岩があれば止まる（その着水は数えない）。
//     岩は「着水した所」で見る（飛んでいる途中の高さで見ると、終わりの低く小さい跳ねが岩を越えられず、上手に投げた石ほど必ず岩で止まった。2026-12-17 の試算で、ぴったり押す投げ方の500投が全部岩で止まった）。
//   - 跳ねた回数は、投げた人の端末で押した時刻を集め、石が止まってから1つの手で送る。受け取った側も同じ計算（四則と平方根だけ）で数え直すので、手に回数は入れない。
//   - 1投の時間: 投げられるのは始まってから THROW_MS まで。締め切りは LIMIT（石が飛ぶ時間を見込む）。全員投げ終えたら GRACE_MS で締める。結果を見せる間は SHOWN_MS。
//   - ほかの人の石: その人の手が届いたときから、同じ計算の通り道を自分の画面で頭から流す（半透明・席の色）。上の帯（ミニ地図）に、全員の石と葉っぱ・岩の位置を出す。
//   - 投げる回数は 1・3（最初）・5投（rounds。KEEP_KEYS の rounds なので、おまかせで抽選しない）。同じ合計の人は同じ順位。
//   - CPU は始まってから 1.5〜5秒で投げる。強さと角度をばらつかせ、着水ごとに ±CPU_NOISE ms ずれて押し、ときどき（CPU_MISS）押し忘れる（`cpuThrow`）。手は石が止まる時刻まで待って送る。
//   - 音は今ある効果音だけ（投げる chip・跳ねる pop・ぴったり hit・沈む drop・岩 wall・葉っぱ correct）。
// 詳細設定「葉っぱは早い者勝ち」（2026-12-17 の61回目の案。本人が選んだ。鍵は grab。なし（最初）・あり）:
//   葉っぱのおまけ（+1回）をもらえるのは、その葉っぱにいちばん早く着水した1人だけ。早く投げるほど取りやすいが、狙いを詰める時間は減る。
//   Claude の判断:
//   - 「早い」は、その投目が始まってからの時刻（離した時刻 at ＋ 離してから着水までの時間）で比べる。手が届いた順では比べない（通信の遅れで不利にならないように）。
//     同じ時刻なら席の番号の小さい人。取られた葉っぱに着水しても、ふつうの1回は数える（石の動きは葉っぱに左右されない）。
//   - だれがどの葉っぱを取ったか（`leafTakes`）は、届いている全員の投げ方から毎回数え直す。あとから届いた手のほうが早ければ、葉っぱはその人へ移る。
//     そのため、ありでは投げた手で合計（total）を足さず、締め切り（close）でその投目の回数を足す（res の n は、そのとき届いている手で数えた仮の回数）。
//   - 自分の画面では、ほかの人に先に取られた葉っぱは薄くなって消え、そこに着水したら「🍃 取られた」（+1 にならない）。
//   - 遊び方なので、おまかせでは抽選する（main.js の KEEP_KEYS に入れない）。なしでは局面と合計の足し方が前と全く同じ（tools/test-logic.mjs が見ている）。
// 演出（2026-12-17 の UI・UX の33回目。本人の答え「おすすめ8つを作る」のうち2つ。action-games.md の「水切りの演出」）。Claude の判断:
//   - 跳ねた所の番号: 自分の石が着水して数が決まるたび（着水の lt 秒後）、水面の下にその時点の合計（葉っぱは +2）を白い丸の番号で残す（隣と重ならないよう上下に互い違い）。
//     石が止まって数が決まったら、右上の「◯回」の箱を、はんこのように大きく押した札に替える。
//   - みんなの石の道: 結果を見せる間（shown）は、川を引いて投目の全部（いちばん遠い石＋5m）が入るように縮め、届いている全員の通り道を席の色の線で
//     1.2秒かけて一斉に引き直す。いちばん跳ねた人（同じなら全員）を太く、止まった所に「名前 ◯回」の札（いちばんの人は 👑 と金の地）。縮めた分、縦の倍率は少し上げる。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next … → end
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'throw', q: 何投目, x, y: 引いた量（盤の横幅を 1000 とした整数。画面の向き）, at: 始まってから離すまでの ms, k: [離してから押した ms, …] }

import { mulberry32, keyForGame } from './util.js';
import { scoreChips, since, leaders, winnersText, timeBar, SEAT_COLORS, cpuFrom } from './party.js';
import { play } from '../sound.js';

const ROUND_CHOICES = [[1, '1投'], [3, '3投'], [5, '5投']];
export const roundsOf = (r) => (ROUND_CHOICES.some(([v]) => v === Number(r?.rounds)) ? Number(r.rounds) : 3);
export const G = 9.8; // 重さの強さ（m/s²）
export const H0 = 0.35; // 離す高さ（m）
export const V_LO = 5, V_HI = 14; // 投げる速さ（m/s）
export const PULL_MAX = 320; // いっぱいに引いた長さ（盤の横幅を 1000 として）
export const PULL_MIN = 40; // これより短い引きでは投げない
export const HOP = 0.25; // 跳ねたあとの縦の速さ ÷ 横の速さ
export const BEST_R = 0.35; // いちばんよく跳ねる、最初に入る角度（縦 ÷ 横）
export const STEEP = 0.8; // これより深く入ると1回目で沈む
export const VMIN = 1.6; // 横の速さがこれを下回ると沈む（m/s）
export const LATE = 120; // 着水のあとに押しても数える ms
export const MAX_HOPS = 40;
export const DRIFT = 0.35; // 葉っぱと岩が流れてくる速さ（m/s。左向き）
export const LEAF_W = 0.6; // 葉っぱの半分の幅（m）
export const ROCK_W = 0.35, RH = 0.22; // 岩の半分の幅と高さ（m。高さは見た目だけ）
export const THROW_MS = 15000;
export const LIMIT = 28000;
const READY_MS = 3000;
const GRACE_MS = 1500;
const SHOWN_MS = 4000;
const MAP_M = 75; // 上の帯に出す長さ（m）
const VW = 18; // 画面に出す横の長さ（m）
const YK = 2.2; // 縦を大きく見せる倍率（跳ねる高さが小さく見えにくいため）
const CPU_NOISE = 300;
const CPU_MISS = 0.2;

// 押した時刻のずれ（ms。null は押していない）→ 横の速さが残る割合
export function kOf(d) {
  if (d === null || d === undefined) return 0.7;
  const u = Math.max(0, Math.min(1, (d - 35) / 215));
  return 0.93 - 0.23 * u;
}
// 最初に入る角度 r（縦 ÷ 横）のよさ（0〜1）
export function entryEff(r) {
  const u = (r - BEST_R) / 0.3;
  return Math.max(0, Math.min(1, 1 - u * u));
}
// 引いた量（画面の向き）→ 投げる速さ { vx, vy }（上が +）。投げないときは null
export function launchOf(x, y) {
  const len = Math.sqrt(x * x + y * y);
  if (!(len >= PULL_MIN)) return null;
  const ux = -x / len, uy = y / len;
  if (ux < 0.2) return null; // 前へ飛ばない向き
  const v = V_LO + (V_HI - V_LO) * Math.min(1, len / PULL_MAX);
  return { vx: v * ux, vy: v * uy, f: Math.min(1, len / PULL_MAX) };
}
// 最初に水に着くまで（時間 t・届く x・入る角度 r）
export function firstArc(l) {
  const t = (l.vy + Math.sqrt(l.vy * l.vy + 2 * G * H0)) / G;
  const vyHit = l.vy - G * t;
  return { t, x: l.vx * t, r: -vyHit / l.vx };
}

// その投目の葉っぱと岩（x = 始まった時刻の位置。全員同じ）
export function layoutOf(seed, q) {
  const rnd = mulberry32((seed * 211 + q * 7907 + 29) >>> 0);
  const spread = (n, lo, hi, gap) => {
    const out = [];
    for (let tries = 0; out.length < n && tries < 200; tries++) {
      const x = Math.round((lo + rnd() * (hi - lo)) * 10) / 10;
      if (out.every((e) => Math.abs(e - x) >= gap)) out.push(x);
    }
    return out.sort((a, b) => a - b);
  };
  const rocks = spread(2, 24, 66, 12);
  const leaves = spread(5, 6, 72, 5).filter((x) => rocks.every((r) => Math.abs(r - x) >= 2.5));
  return { leaves, rocks };
}
// 始まってから T 秒のときの、流れてくる物の位置
export const driftX = (x0, T) => x0 - DRIFT * T;

// 1投ぶんの石の動き。th = { x, y, at, k }、lay = layoutOf。四則と平方根だけで数える（全員の端末で同じになるように）
// 返り値: { hops: [{ t, x, y, vx, vy, tau }], ev: [{ kind: 'skip'|'sink'|'steep'|'rock', t, x, d, sd, leaf }], n, end, dist, why }
export function simulate(th, lay) {
  const l = launchOf(th.x, th.y);
  const out = { hops: [], ev: [], n: 0, end: 0, dist: 0, why: 'none' };
  if (!l) return out;
  const atS = th.at / 1000;
  const presses = Array.isArray(th.k) ? th.k : [];
  const used = new Set();
  let t = 0, x = 0, y = H0, vx = l.vx, vy = l.vy, pi = 0, from = -1e9;
  for (let i = 0; i < MAX_HOPS; i++) {
    const tau = (vy + Math.sqrt(vy * vy + 2 * G * y)) / G;
    const h = { t, x, y, vx, vy, tau };
    out.hops.push(h);
    const t1 = t + tau, x1 = x + vx * tau;
    if (lay.rocks.some((rx) => Math.abs(x1 - driftX(rx, atS + t1)) <= ROCK_W)) {
      out.ev.push({ kind: 'rock', t: t1, x: x1, lt: 0 });
      Object.assign(out, { end: t1, dist: x1, why: 'rock' });
      return out;
    }
    // この着水に数える押し方（間に2回以上押したら数えない。twice）。着水のあとに押してよい間 lt は LATE まで、ただし次の跳ねのいちばん短い長さの半分まで
    // （終わり近くは跳ねる間が LATE より短くなり、次の着水を押したのまで前の着水に数えて「2回押した」になったため）
    const lt = Math.min(LATE / 1000, (HOP * vx * (i === 0 ? 0.7 * 0.55 : 0.7)) / G);
    const to = t1 + lt;
    while (pi < presses.length && presses[pi] / 1000 <= from) pi++;
    let d = null, sd = null, twice = false;
    const first = pi;
    while (pi < presses.length && presses[pi] / 1000 <= to) pi++;
    if (pi - first === 1) { sd = Math.round(presses[first] - t1 * 1000); d = Math.abs(sd); }
    else if (pi - first > 1) twice = true;
    const k = kOf(d);
    let nvx;
    if (i === 0) {
      const r = (G * tau - vy) / vx;
      if (r >= STEEP) {
        out.ev.push({ kind: 'steep', t: t1, x: x1, d, sd, twice, lt });
        Object.assign(out, { end: t1, dist: x1, why: 'steep' });
        return out;
      }
      nvx = vx * k * (0.55 + 0.45 * entryEff(r));
    } else nvx = vx * k;
    if (nvx < VMIN) {
      out.ev.push({ kind: 'sink', t: t1, x: x1, d, sd, twice, lt });
      Object.assign(out, { end: t1, dist: x1, why: 'sink' });
      return out;
    }
    let leaf = -1;
    lay.leaves.forEach((lx, j) => { if (leaf < 0 && !used.has(j) && Math.abs(x1 - driftX(lx, atS + t1)) <= LEAF_W) leaf = j; });
    if (leaf >= 0) used.add(leaf);
    out.n += leaf >= 0 ? 2 : 1;
    out.ev.push({ kind: 'skip', t: t1, x: x1, d, sd, twice, lt, leaf });
    from = to;
    t = t1; x = x1; y = 0; vx = nvx; vy = nvx * HOP;
  }
  Object.assign(out, { end: t, dist: x, why: 'cap' });
  return out;
}
// 葉っぱは早い者勝ち: 届いている投げ方（res。席ごと、無い席は null）から、葉っぱごとに取った人 { p, T }（T = 投目が始まってからの秒）を出す
export function leafTakes(res, lay) {
  const own = new Map();
  res.forEach((r, p) => {
    if (!r) return;
    const sim = simulate(r, lay);
    for (const e of sim.ev) {
      if (e.kind !== 'skip' || e.leaf < 0) continue;
      const T = r.at / 1000 + e.t;
      const o = own.get(e.leaf);
      if (!o || T < o.T || (T === o.T && p < o.p)) own.set(e.leaf, { p, T });
    }
  });
  return own;
}
// 1人の石の回数（葉っぱは早い者勝ち）: 自分より早くほかの人に取られた葉っぱは +1 にしない
export function grabCount(sim, p, takes) {
  return sim.ev.reduce((a, e) => a + (e.kind !== 'skip' ? 0 : e.leaf >= 0 && takes.get(e.leaf)?.p === p ? 2 : 1), 0);
}
// 時刻 T（離してからの秒）の石の位置 { x, y, gone }。gone = 沈んだ・止まったあと
export function stoneAt(sim, T) {
  if (!sim.hops.length) return { x: 0, y: H0, gone: false };
  if (T >= sim.end) {
    const last = sim.ev.at(-1);
    return { x: sim.dist, y: last?.kind === 'rock' ? RH : 0, gone: true };
  }
  let h = sim.hops[0];
  for (const e of sim.hops) if (e.t <= T) h = e;
  const u = Math.min(T, h.t + h.tau) - h.t;
  return { x: h.x + h.vx * u, y: Math.max(0, h.y + h.vy * u - (G / 2) * u * u), gone: false };
}

// CPU の1投（rnd = 0〜1 の乱数）: { x, y, at, k, sim }
export function cpuThrow(lay, rnd = Math.random) {
  const at = Math.round(1500 + rnd() * 3500);
  const len = Math.round(PULL_MAX * (0.55 + rnd() * 0.45));
  const sl = -0.08 + rnd() * 0.5; // 上向きの傾き（縦 ÷ 横）
  const ux = 1 / Math.sqrt(1 + sl * sl);
  const th = { x: -Math.round(ux * len), y: Math.round(sl * ux * len), at, k: [] };
  for (let i = 0; i < MAX_HOPS; i++) {
    const sim = simulate(th, lay);
    const imp = sim.ev.filter((e) => e.kind !== 'rock');
    if (i >= imp.length) return { ...th, sim };
    const e = imp[i];
    if (rnd() < CPU_MISS) continue; // 押し忘れ
    const last = th.k.at(-1) ?? -1;
    const floor = i > 0 ? Math.ceil((imp[i - 1].t + imp[i - 1].lt) * 1000 + 1) : 0;
    th.k.push(Math.max(last + 1, floor, Math.round(e.t * 1000 + (rnd() + rnd() - 1) * CPU_NOISE)));
  }
  return { ...th, sim: simulate(th, lay) };
}

const qKey = (s, q = s.q) => `mizukiri:${s.seed}:${q}`;
const clone = (s) => ({ ...s, total: s.total.slice(), res: s.res.slice(), log: s.log.slice() });
const cpuPlan = new Map();
const ghostAt = new Map(); // `${qKey}:${席}` → その人の石を流し始めた時刻（この端末の performance.now）
let fly = null; // この端末で投げた石 { key, th: { x, y, at, k }, t0, sentAt, said: 何個目の知らせまで音を鳴らしたか }
let ui = null;

export default {
  id: 'mizukiri',
  name: '水切り',
  icon: '💦',
  desc: '川に石を投げて、水面を何回跳ねるか。当たる瞬間に押すとよく跳ねる',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 1,
  maxPlayers: 10,
  settings: [
    { key: 'rounds', label: '投げる回数', desc: '1回の対局で投げる数。跳ねた回数の合計で勝負', def: 3, choices: ROUND_CHOICES },
    { key: 'grab', label: '葉っぱは早い者勝ち', desc: '葉っぱのおまけ（+1回）は、その葉っぱにいちばん早く着いた1人だけ。早く投げるほど取りやすい', def: false, choices: [[false, 'なし'], [true, 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { rounds: 3, ...rules };
    return { n, seed, rules: r, q: -1, phase: 'ready', total: Array(n).fill(0), res: Array(n).fill(null), log: [], step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'open' && (p === undefined || !s.res[p]); },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.total), scores: s.total } : null; },
  sound(a, b, m) { return m.p === -1 && m.t === 'next' && b.phase === 'open' ? 'question' : null; },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    return `${Math.min(s.q + 1, roundsOf(s.rules))}投目 / ${roundsOf(s.rules)}`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open') {
      if (s.res.every((r) => r)) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'open' + s.q, ms: LIMIT, move: { t: 'close' } };
    }
    if (s.phase === 'shown') return { key: 'shown' + s.q, ms: SHOWN_MS, move: { t: 'next' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t === 'next' && (s0.phase === 'ready' || s0.phase === 'shown')) {
        const s = clone(s0);
        s.step += 1;
        if (s.q + 1 >= roundsOf(s.rules)) { s.phase = 'end'; return s; }
        s.q += 1;
        s.phase = 'open';
        s.res = Array(s.n).fill(null);
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        if (s.rules.grab) s.res.forEach((r, p) => { if (r) s.total[p] += r.n; }); // 早い者勝ちは締め切りで足す（あとから届いた早い手で葉っぱが移るため）
        s.log = [...s0.log, s.res.map((r) => (r ? { n: r.n, dist: r.dist, why: r.why } : null))];
        return s;
      }
      return null;
    }
    if (m.t !== 'throw' || s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || s0.res[m.p]) return null;
    if (![m.x, m.y, m.at].every(Number.isInteger) || Math.abs(m.x) > 1500 || Math.abs(m.y) > 1500 || m.at < 0 || m.at > THROW_MS) return null;
    if (!Array.isArray(m.k) || m.k.length > 60 || !m.k.every((v, i) => Number.isInteger(v) && v >= 0 && v <= 20000 && (i === 0 || v > m.k[i - 1]))) return null;
    if (!launchOf(m.x, m.y)) return null;
    const th = { x: m.x, y: m.y, at: m.at, k: m.k.slice() };
    const lay = layoutOf(s0.seed, s0.q);
    const sim = simulate(th, lay);
    const s = clone(s0);
    s.step += 1;
    s.res[m.p] = { ...th, n: sim.n, dist: Math.round(sim.dist * 10) / 10, why: sim.why };
    if (!s.rules.grab) { s.total[m.p] += sim.n; return s; }
    // 葉っぱは早い者勝ち: 届いている全員の回数を数え直す（合計は締め切りで足す）
    const takes = leafTakes(s.res, lay);
    s.res = s.res.map((r, p) => (r ? { ...r, n: grabCount(simulate(r, lay), p, takes) } : r));
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' ? 200 : 500; },
  cpu(s, p, rules, took) {
    if (s.phase !== 'open' || s.res[p]) return null;
    const from = cpuFrom(qKey(s), took);
    const key = `${qKey(s)}:${p}${from ? ':' + took : ''}`;
    let plan = cpuPlan.get(key);
    if (!plan) {
      plan = cpuThrow(layoutOf(s.seed, s.q));
      if (from) { plan.at = Math.round(from + 1000); plan.sim = simulate(plan, layoutOf(s.seed, s.q)); } // 途中から代わったら今から投げる（葉と岩は投げる時刻で動くので数え直す）
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 200) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    if (plan.at > THROW_MS || since(qKey(s)) < plan.at + plan.sim.end * 1000 + 600) return null;
    return { t: 'throw', q: s.q, x: plan.x, y: plan.y, at: plan.at, k: plan.k };
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const won = s.phase === 'end' ? leaders(s.total) : [];
    const extra = (p) => {
      if (s.phase === 'open') return s.res[p] ? `<span class="pt-ok">${s.res[p].n}回</span>` : '';
      if (s.phase !== 'shown') return '';
      const r = s.res[p];
      return r ? `<span class="${r.n ? 'pt-ok' : 'pt-ng'}">+${r.n}</span>` : '<span class="pt-ng">投げず</span>';
    };
    const chips = scoreChips(o, s.total, { won, extra, steady: true });
    chips.querySelectorAll('.cc-opp-name').forEach((el, p) => { el.style.borderBottom = `3px solid ${SEAT_COLORS[p % SEAT_COLORS.length]}`; });
    // 同じ場面のうちは札だけ差し替え、川は作り直さない（ほかの人の手が届くたびに作り直すと、引っぱっている途中の指が切れる）
    const mount = `${s.seed}:${s.q}:${s.phase}:${me}`;
    if (ui?.mount === mount && root.contains(ui.chips)) {
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      ui.s = s;
      ui.o = o; // 待合室から戻った直後の canMove = false を見続けないように（2026-12-22 の点検）
      return;
    }
    ui = { mount, chips, s, o, aim: null, cam: -3, view: VW, born: performance.now() };
    root.innerHTML = '';
    root.className = 'board mzk';
    root.append(chips);
    if (s.phase === 'end') { root.append(review(s, me)); return; }
    if (s.phase === 'ready') {
      root.insertAdjacentHTML('beforeend', `<p class="cp-head">よーい… 石を投げて、水面を何回跳ねるか（全${roundsOf(s.rules)}投の合計）</p>`);
      return;
    }
    const key = qKey(s);
    since(key);
    const lay = layoutOf(s.seed, s.q);
    if (s.phase === 'open') {
      const head = document.createElement('div');
      head.className = 'kj-card mzk-head';
      head.append(timeBar(key, THROW_MS));
      root.append(head);
    }
    const cv = document.createElement('canvas');
    cv.className = 'mzk-canvas';
    const note = document.createElement('p');
    note.className = 'cc-log';
    root.append(cv, note);
    ui.cv = cv;

    const mine = () => (fly?.key === key ? fly : null);
    const canThrow = () => s.phase === 'open' && me !== null && ui.o.canMove && !mine() && !ui.s.res[me] && since(key) < THROW_MS;
    const pull = (e) => {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - ui.aim.sx) / r.width) * 1000, ((e.clientY - ui.aim.sy) / r.width) * 1000];
    };
    ui.press = () => {
      const f = mine();
      if (!f || f.sentAt) return;
      const t = Math.round(performance.now() - f.t0);
      if (f.th.k.length >= 60 || t <= (f.th.k.at(-1) ?? -1) || t > 20000) return;
      f.th.k.push(t);
      f.tap = performance.now();
    };
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (mine()) { ui.press(); return; }
      if ((ui.aim && !e.isPrimary) || !canThrow()) return; // 引いている間の2本目の指には持ち替えない（isPrimary は、ほかに触れている指が無いとき）
      cv.setPointerCapture?.(e.pointerId);
      // id: 引き始めた指を離したときだけ投げる
      ui.aim = { sx: e.clientX, sy: e.clientY, x: 0, y: 0, id: e.pointerId };
    });
    cv.addEventListener('pointermove', (e) => {
      if (!ui.aim || ui.aim.id !== e.pointerId) return;
      [ui.aim.x, ui.aim.y] = pull(e);
    });
    cv.addEventListener('pointerup', (e) => {
      if (!ui.aim || ui.aim.id !== e.pointerId) return;
      const [x, y] = pull(e).map(Math.round);
      ui.aim = null;
      if (!canThrow() || !launchOf(x, y)) return;
      fly = { key, th: { x, y, at: Math.round(since(key)), k: [] }, t0: performance.now(), sentAt: 0, said: 0, q: s.q };
      play('chip', 0.7);
    });
    cv.addEventListener('pointercancel', (e) => { if (ui.aim?.id === e.pointerId) ui.aim = null; });

    const loop = () => {
      if (!cv.isConnected) return;
      const cur = ui.mount === mount ? ui.s : s;
      const f = mine();
      let sim = null, T = 0;
      if (f) {
        sim = simulate(f.th, lay);
        T = (performance.now() - f.t0) / 1000;
        const lost = lostLeaves(cur, lay, me, sim, f.th.at);
        // 鳴らす音（着水ごと。押し方が決まる LATE のあとで鳴らす）
        while (f.said < sim.ev.length && sim.ev[f.said].t + sim.ev[f.said].lt <= T) {
          const e = sim.ev[f.said++];
          const leaf = e.leaf >= 0 && !lost.has(e.leaf);
          if (e.kind === 'skip') play(leaf ? 'correct' : e.d !== null && e.d <= 40 ? 'hit' : 'pop', leaf ? 0.6 : 0.5);
          else play(e.kind === 'rock' ? 'wall' : 'drop', 0.7);
        }
        // 止まったら送る。局面に入っていなければ 0.5秒ごとに送り直す（手の一覧とすれ違って消えたときのため。同じ手が2回届いても2回目は弾かれる）
        if (T > sim.end + LATE / 1000 + 0.3 && cur.phase === 'open' && !cur.res[me] && performance.now() - f.sentAt > 500) {
          f.sentAt = performance.now();
          o.onMove({ t: 'throw', q: f.q, ...f.th, k: f.th.k.slice() });
        }
      }
      draw(cv, ui, cur, lay, me, key, sim, T, o);
      if (me === null) note.textContent = '観戦中';
      else if (s.phase === 'shown') note.textContent = cur.res[me] ? `${cur.res[me].n}回 跳ねた（${whyText(cur.res[me].why)}）` : '投げなかった…';
      else if (f) note.textContent = T < sim.end + 0.3 ? '水に当たる瞬間に押す！（PC はスペースキー）' : `${myCount(sim, lostLeaves(cur, lay, me, sim, f.th.at))}回 跳ねた！（${whyText(sim.why)}）`;
      else if (cur.res[me]) note.textContent = `${cur.res[me].n}回 跳ねた。ほかの人を待っています`;
      else if (since(key) >= THROW_MS) note.textContent = '時間切れ…';
      else note.textContent = ui.aim ? '離すと投げる（下へ引くほど上向き）' : '盤を押して、うしろへ引っぱって離すと投げる';
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },
};

// 葉っぱは早い者勝ち: 自分の石（sim・離した時刻 at）より先に、ほかの人に取られた葉っぱの番号（なしでは空）
function lostLeaves(s, lay, me, sim, at) {
  const out = new Set();
  if (!s.rules.grab) return out;
  const takes = leafTakes(s.res.map((r, p) => (p === me ? null : r)), lay);
  for (const e of sim.ev) {
    if (e.kind !== 'skip' || e.leaf < 0) continue;
    const o = takes.get(e.leaf);
    const T = at / 1000 + e.t;
    if (o && (o.T < T || (o.T === T && o.p < me))) out.add(e.leaf);
  }
  return out;
}
// 自分の石の回数（取られた葉っぱは +1 にしない）
const myCount = (sim, lost, upTo = Infinity) => sim.ev.filter((e) => e.kind === 'skip' && e.t + e.lt <= upTo).reduce((a, e) => a + (e.leaf >= 0 && !lost.has(e.leaf) ? 2 : 1), 0);
// 葉っぱは早い者勝ち: ほかの人が取った葉っぱと、取った時刻（投目が始まってからの秒）
function othersTakes(s, lay, me) {
  if (!s.rules.grab) return new Map();
  return leafTakes(s.res.map((r, p) => (p === me ? null : r)), lay);
}

const whyText = (w) => ({ sink: '沈んだ', steep: '深く入って沈んだ', rock: '岩に当たった', cap: 'どこまでも', none: '' }[w] ?? '');

// 川を描く
function draw(cv, ui, s, lay, me, key, sim, T, o) {
  const W = Math.min(560, Math.max(260, (cv.parentElement?.clientWidth || 360) - 4));
  const Hc = Math.round(W * 0.62);
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hc * dpr); cv.style.width = W + 'px'; cv.style.height = Hc + 'px'; }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const Y0 = Hc * 0.62;
  const now = performance.now();
  const Topen = since(key) / 1000; // 始まってからの秒（流れてくる物の位置）
  // 結果を見せる間は、全員の石の道が入るように川を引いて縮める（演出の節）
  const shown = s.phase === 'shown';
  if (shown && ui.allStep !== s.step) {
    ui.allStep = s.step;
    ui.all = s.res.map((r, p) => (r ? { p, sim: simulate(r, lay), n: r.n } : null)).filter(Boolean);
  }
  const all = shown ? ui.all : [];
  const viewWant = shown ? Math.max(VW, ...all.map((a) => a.sim.dist + 5)) : VW;
  ui.view += (viewWant - ui.view) * 0.12;
  const S = W / ui.view;
  const yk = YK * Math.pow(ui.view / VW, 0.6);
  // 自分の石の位置と、カメラ
  const myPos = sim ? stoneAt(sim, T) : (s.res[me] && shown ? { x: s.res[me].dist, y: 0, gone: true } : null);
  const want = shown ? -2 : myPos ? Math.max(-3, myPos.x - VW * 0.32) : -3;
  ui.cam += (want - ui.cam) * 0.15;
  const cam = ui.cam;
  const sx = (x) => (x - cam) * S, sy = (y) => Y0 - y * S * yk;

  // 空と向こう岸
  const sky = g.createLinearGradient(0, 0, 0, Y0);
  sky.addColorStop(0, '#9fd3f2'); sky.addColorStop(1, '#e3f3fb');
  g.fillStyle = sky; g.fillRect(0, 0, W, Y0);
  g.fillStyle = '#6aa85a';
  g.fillRect(0, Y0 - 26, W, 26);
  g.fillStyle = '#4f8f45';
  for (let i = Math.floor((cam * 0.6) / 3) - 1; i < (cam * 0.6 + VW) / 3 + 1; i++) {
    const x = (i * 3 - cam * 0.6) * S, h = 10 + ((((i * 37) % 7) + 7) % 7) * 3;
    g.beginPath(); g.ellipse(x, Y0 - 24, 16, h, 0, Math.PI, 0); g.fill();
  }
  // 距離の札（10m ごと）
  g.font = 'bold 11px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
  g.textAlign = 'center';
  for (let m = 10; m <= 120; m += 10) {
    const x = sx(m);
    if (x < -20 || x > W + 20) continue;
    g.fillStyle = '#7a5a3a'; g.fillRect(x - 1, Y0 - 40, 2, 16);
    g.fillStyle = '#fff'; g.fillRect(x - 14, Y0 - 52, 28, 13);
    g.fillStyle = '#7a5a3a'; g.fillText(`${m}m`, x, Y0 - 42);
  }
  // 水
  const wat = g.createLinearGradient(0, Y0, 0, Hc);
  wat.addColorStop(0, '#4a9fd0'); wat.addColorStop(1, '#1d5f8f');
  g.fillStyle = wat; g.fillRect(0, Y0, W, Hc - Y0);
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    const yy = Y0 + 8 + i * 9, off = ((now / 60 + i * 37) % 40) - (cam * S) % 40;
    g.beginPath();
    for (let x = off - 40; x < W; x += 40) { g.moveTo(x, yy); g.lineTo(x + 14, yy); }
    g.stroke();
  }
  // 手前の岸と投げる人
  if (sx(0) > 0) {
    g.fillStyle = '#c9b27a'; g.fillRect(0, Y0 - 4, sx(0), Hc - Y0 + 4);
    const bx = sx(-0.7);
    g.strokeStyle = '#333'; g.lineWidth = 3; g.lineCap = 'round';
    g.beginPath(); g.arc(bx, Y0 - 44, 6, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(bx, Y0 - 38); g.lineTo(bx + 2, Y0 - 18); g.lineTo(bx - 6, Y0 - 4); g.moveTo(bx + 2, Y0 - 18); g.lineTo(bx + 8, Y0 - 4);
    g.moveTo(bx, Y0 - 32); g.lineTo(sx(0), sy(H0)); g.stroke();
  }
  // 葉っぱと岩（自分の石が飛んでいる間は、その時刻の位置。石が止まったらそこで止める）
  const Tl = sim ? Math.min(T, sim.end) + fly.th.at / 1000 : Topen;
  const usedLeaves = new Set((sim?.ev ?? []).filter((e) => e.kind === 'skip' && e.leaf >= 0 && e.t <= T).map((e) => e.leaf));
  const lost = sim ? lostLeaves(s, lay, me, sim, fly.th.at) : new Set();
  // 早い者勝ちで、ほかの人に取られた葉っぱ（取られた時刻を過ぎたら消す。自分が先に取った葉っぱは自分の石のとおり）
  const gone = new Set([...othersTakes(s, lay, me)].filter(([j, o]) => o.T <= Tl && !(usedLeaves.has(j) && !lost.has(j))).map(([j]) => j));
  lay.leaves.forEach((lx, j) => {
    const x = sx(driftX(lx, Tl));
    if (x < -20 || x > W + 20 || gone.has(j)) return;
    g.save(); g.translate(x, Y0 + 1); g.rotate(-0.15);
    g.fillStyle = usedLeaves.has(j) ? 'rgba(120,170,80,.45)' : '#5fae3e';
    g.beginPath(); g.ellipse(0, 0, LEAF_W * S, 4, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2f6e1e'; g.lineWidth = 1; g.beginPath(); g.moveTo(-LEAF_W * S, 0); g.lineTo(LEAF_W * S, 0); g.stroke();
    g.restore();
  });
  for (const rx of lay.rocks) {
    const x = sx(driftX(rx, Tl));
    if (x < -30 || x > W + 30) continue;
    const w = ROCK_W * S, h = RH * S * YK;
    g.fillStyle = '#7d7f83';
    g.beginPath(); g.moveTo(x - w - 3, Y0 + 2); g.quadraticCurveTo(x - w, Y0 - h, x, Y0 - h - 2); g.quadraticCurveTo(x + w, Y0 - h, x + w + 3, Y0 + 2); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.25)'; g.beginPath(); g.ellipse(x - w * 0.3, Y0 - h * 0.6, w * 0.3, h * 0.2, -0.4, 0, Math.PI * 2); g.fill();
  }

  // ほかの人の石（手が届いたときから頭から流す。半透明）
  const ghosts = [];
  s.res.forEach((r, p) => {
    if (!r || p === me || shown) return;
    const gk = key + ':' + p;
    if (!ghostAt.has(gk)) { ghostAt.set(gk, s.phase === 'open' ? now : now - 1e6); if (ghostAt.size > 300) ghostAt.delete(ghostAt.keys().next().value); }
    const gs = simulate(r, lay);
    const gt = (now - ghostAt.get(gk)) / 1000;
    ghosts.push({ p, pos: stoneAt(gs, gt), sim: gs, gt });
  });
  for (const gh of ghosts) {
    drawSplashes(g, gh.sim, gh.gt, sx, Y0, S, 0.35);
    if (gh.pos.gone && gh.gt > gh.sim.end + 1.2) continue;
    g.globalAlpha = 0.45;
    drawStone(g, sx(gh.pos.x), sy(gh.pos.y) - 3, SEAT_COLORS[gh.p % SEAT_COLORS.length], gh.pos.gone);
    g.globalAlpha = 1;
  }

  // みんなの石の道（結果を見せる間。演出の節）
  if (shown && all.length) {
    const u = Math.min(1, (now - ui.born) / 1200);
    const best = Math.max(...all.map((a) => a.n));
    g.lineJoin = 'round';
    for (const a of [...all].sort((x, y) => (x.n === best) - (y.n === best))) {
      const top = a.n === best;
      g.strokeStyle = SEAT_COLORS[a.p % SEAT_COLORS.length];
      g.lineWidth = top ? 3.5 : 2;
      g.globalAlpha = top ? 1 : 0.8;
      g.beginPath();
      const endT = a.sim.end * u;
      for (let i = 0; i <= 160; i++) {
        const tt = (endT * i) / 160;
        const q = stoneAt(a.sim, Math.min(tt, a.sim.end - 1e-6));
        if (i) g.lineTo(sx(q.x), sy(q.y)); else g.moveTo(sx(q.x), sy(q.y));
      }
      g.stroke();
      g.globalAlpha = 1;
    }
    if (u >= 1) {
      g.font = 'bold 12px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
      // 札は左から順に、前の札と重ならないいちばん上の段に置く（2026-12-17 の Codex の点検のあと本人が推奨を承認。前は2段を交互に使い、
      //   同じ所で止まった3人目の札が1人目に重なった）。段は水面の下に入るだけ（幅 355px で3段）。
      //   どの段も止まった所では重なるときは、その段の前の札の右へずらす（ずれがいちばん小さい段）。右の端からもはみ出すときだけ重ねる
      const rows = Math.max(1, Math.floor((Hc - Y0 - 12 - 19) / 22) + 1);
      const rowEnd = Array(rows).fill(-Infinity);
      [...all].sort((x, y) => x.sim.dist - y.sim.dist).forEach((a) => {
        const top = a.n === best;
        const nm = a.p === me ? 'あなた' : [...String(o.names?.[a.p] ?? '')].slice(0, 6).join('');
        const t = `${top ? '👑' : ''}${nm} ${a.n}回`;
        const w = g.measureText(t).width + 12;
        const want = Math.max(2, Math.min(W - w - 2, sx(a.sim.dist) - w / 2));
        let r = -1, lx = want;
        rowEnd.forEach((e, k) => {
          const x = Math.max(want, e + 4);
          if (x + w <= W - 2 && (r < 0 || x < lx)) { r = k; lx = x; }
        });
        if (r < 0) { r = rowEnd.indexOf(Math.min(...rowEnd)); lx = want; }
        rowEnd[r] = lx + w;
        const y = Y0 + 12 + r * 22;
        g.fillStyle = top ? '#fff3c4' : 'rgba(255,255,255,.92)';
        g.beginPath(); g.roundRect(lx, y, w, 19, 7); g.fill();
        g.strokeStyle = SEAT_COLORS[a.p % SEAT_COLORS.length]; g.lineWidth = top ? 2.5 : 1.5; g.stroke();
        g.fillStyle = '#2d2a26'; g.textAlign = 'center'; g.fillText(t, lx + w / 2, y + 14);
      });
    }
  }

  // 自分の石
  if (sim && !shown) {
    drawSplashes(g, sim, T, sx, Y0, S, 1);
    // 次に水に着く所の輪（近づくほど小さくなる）
    const next = sim.ev.find((e) => e.t > T && e.kind !== 'rock');
    if (next && !myPos.gone) {
      const left = next.t - T;
      if (left < 0.6) {
        g.strokeStyle = `rgba(255,255,255,${0.9 - left})`; g.lineWidth = 2;
        g.beginPath(); g.ellipse(sx(next.x), Y0, 8 + left * 60, 3 + left * 20, 0, 0, Math.PI * 2); g.stroke();
      }
    }
    // 影
    if (!myPos.gone) { g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(sx(myPos.x), Y0 + 2, 7 - Math.min(5, myPos.y * 3), 2, 0, 0, Math.PI * 2); g.fill(); }
    drawStone(g, sx(myPos.x), sy(myPos.y) - 3, '#555', myPos.gone && sim.why !== 'rock');
    // 着水ごとの一言（いちばん新しい1つだけ。終わり近くは跳ねる間が短く、重なって読めないため）
    const said = sim.ev.filter((e) => e.kind === 'skip' && T - e.t - e.lt >= 0 && T - e.t - e.lt <= 0.8);
    for (const e of said.slice(-1)) {
      const age = T - e.t - e.lt;
      const word = e.leaf >= 0 ? (lost.has(e.leaf) ? '🍃 取られた' : '🍃 +1') : e.twice ? '2回押した' : e.d !== null && e.d <= 40 ? 'ぴったり！' : e.d !== null && e.d <= 110 ? 'いいね' : e.sd === null ? '' : e.sd < 0 ? 'はやい' : 'おそい';
      if (!word) continue;
      g.globalAlpha = 1 - age / 0.8;
      g.fillStyle = e.leaf >= 0 ? (lost.has(e.leaf) ? '#555' : '#1f7a1f') : e.d <= 40 ? '#d4570c' : '#fff';
      g.font = 'bold 14px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
      g.fillText(word, sx(e.x), Y0 - 22 - age * 30);
      g.globalAlpha = 1;
    }
    // 跳ねた所の番号（数が決まった着水ごと。演出の節）
    let cum = 0, nth = 0;
    g.font = 'bold 11px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
    g.textBaseline = 'middle';
    const nums = [];
    for (const e of sim.ev) {
      if (e.kind !== 'skip') continue;
      cum += e.leaf >= 0 && !lost.has(e.leaf) ? 2 : 1;
      const age = T - e.t - e.lt;
      if (age < 0) break;
      nums.push({ e, age, cum, X: sx(e.x), row: nth++ % 2 });
    }
    // 終わり近くの短い跳ねでは丸が重なるので、新しい番号から置き、同じ段の丸に重なる古い番号は出さない（2026-12-22）
    const left = [Infinity, Infinity];
    for (const { e, age, cum, X, row } of nums.reverse()) {
      if (left[row] - X < 17) continue;
      left[row] = X;
      const sc = age < 0.2 ? 0.5 + (age / 0.2) * 0.5 : 1;
      const Yn = Y0 + 14 + row * 15;
      if (X < -12 || X > W + 12) continue;
      g.save(); g.translate(X, Yn); g.scale(sc, sc);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, 8, 0, Math.PI * 2); g.fill();
      g.fillStyle = e.leaf >= 0 && !lost.has(e.leaf) ? '#1f7a1f' : '#1d5f8f'; g.fillText(String(cum), 0, 0.5);
      g.restore();
    }
    g.textBaseline = 'alphabetic';
    const n = myCount(sim, lost, T);
    const doneAt = sim.end + LATE / 1000 + 0.2; // 数が決まった時刻（止まったあと押しても数えない間を過ぎたら）
    if (T < doneAt) {
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(W - 92, 26, 86, 34);
      g.fillStyle = '#fff'; g.font = 'bold 22px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'right';
      g.fillText(`${n}回`, W - 12, 52);
    } else {
      // 決まった数を、はんこのように押す
      const a = T - doneAt;
      const sc = a < 0.25 ? 1.7 - (a / 0.25) * 0.7 : 1;
      g.save(); g.translate(W - 62, 46); g.scale(sc, sc); g.rotate(-0.08);
      g.globalAlpha = Math.min(1, a / 0.12);
      g.fillStyle = '#fff8dc'; g.beginPath(); g.roundRect(-48, -22, 96, 42, 10); g.fill();
      g.lineWidth = 3.5; g.strokeStyle = '#d4570c'; g.stroke();
      g.fillStyle = '#d4570c'; g.font = 'bold 26px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'center';
      g.fillText(`${n}回`, 0, 9);
      g.restore();
    }
    g.textAlign = 'center';
  } else if (myPos && !shown) {
    drawStone(g, sx(myPos.x), sy(0) - 3, '#555', true);
  } else if (me !== null && s.phase === 'open') {
    // 手の中の石と、引っぱっている間の狙い
    const hx = sx(0), hy = sy(H0);
    drawStone(g, hx, hy, '#555', false);
    const l = ui.aim ? launchOf(Math.round(ui.aim.x), Math.round(ui.aim.y)) : null;
    if (l) {
      const a = firstArc(l);
      g.setLineDash([4, 5]); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 2;
      g.beginPath();
      for (let i = 0; i <= 24; i++) {
        const t = (a.t * i) / 24;
        const X = sx(l.vx * t), Y = sy(H0 + l.vy * t - (G / 2) * t * t);
        if (i) g.lineTo(X, Y); else g.moveTo(X, Y);
      }
      g.stroke(); g.setLineDash([]);
      const e = entryEff(a.r);
      g.fillStyle = a.r >= STEEP ? '#e0352b' : e >= 0.6 ? '#3bd16f' : '#f2c230';
      g.beginPath(); g.ellipse(sx(a.x), Y0, 9, 3.5, 0, 0, Math.PI * 2); g.fill();
      // 強さの目盛り
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(8, Hc - 18, 90, 8);
      g.fillStyle = '#ffd84a'; g.fillRect(8, Hc - 18, 90 * l.f, 8);
    }
  }

  // 上の帯: 全員の石と、葉っぱ・岩の位置（0〜MAP_M m）
  const mx = (x) => 10 + ((W - 20) * Math.max(0, Math.min(MAP_M, x))) / MAP_M;
  g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(4, 4, W - 8, 16);
  g.strokeStyle = '#4a9fd0'; g.lineWidth = 2; g.beginPath(); g.moveTo(mx(0), 12); g.lineTo(mx(MAP_M), 12); g.stroke();
  lay.leaves.forEach((lx, j) => { if (!gone.has(j)) { g.fillStyle = '#5fae3e'; g.fillRect(mx(driftX(lx, Tl)) - 2, 10, 4, 4); } });
  for (const rx of lay.rocks) { g.fillStyle = '#6b6d70'; g.beginPath(); g.moveTo(mx(driftX(rx, Tl)) - 4, 16); g.lineTo(mx(driftX(rx, Tl)), 7); g.lineTo(mx(driftX(rx, Tl)) + 4, 16); g.fill(); }
  for (const gh of ghosts) { g.fillStyle = SEAT_COLORS[gh.p % SEAT_COLORS.length]; g.beginPath(); g.arc(mx(gh.pos.x), 12, 3.5, 0, Math.PI * 2); g.fill(); }
  if (myPos) { g.fillStyle = me !== null ? SEAT_COLORS[me % SEAT_COLORS.length] : '#555'; g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.beginPath(); g.arc(mx(myPos.x), 12, 5, 0, Math.PI * 2); g.fill(); g.stroke(); }
  // 押したときの光（自分の画面だけ）
  if (fly?.tap && now - fly.tap < 150 && sim) { g.strokeStyle = `rgba(255,255,255,${1 - (now - fly.tap) / 150})`; g.lineWidth = 4; g.strokeRect(2, 2, W - 4, Hc - 4); }
}

function drawStone(g, x, y, color, gone) {
  if (gone) return;
  g.fillStyle = color;
  g.beginPath(); g.ellipse(x, y, 7, 4, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 1; g.stroke();
}
// 着水の波紋（時刻 T までに着いた所）
function drawSplashes(g, sim, T, sx, Y0, S, alpha) {
  for (const e of sim.ev) {
    const age = T - e.t;
    if (age < 0 || age > 1.2) continue;
    g.strokeStyle = `rgba(255,255,255,${alpha * (1 - age / 1.2)})`; g.lineWidth = 1.5;
    g.beginPath(); g.ellipse(sx(e.x), Y0 + 1, 4 + age * 30, 1.5 + age * 8, 0, 0, Math.PI * 2); g.stroke();
    if (e.kind !== 'skip' && e.kind !== 'rock' && age < 0.5) {
      g.fillStyle = `rgba(255,255,255,${alpha * (1 - age * 2)})`;
      for (let i = -2; i <= 2; i++) { g.beginPath(); g.arc(sx(e.x) + i * 4, Y0 - age * 40 * (1 - Math.abs(i) * 0.25) + age * age * 60, 2, 0, Math.PI * 2); g.fill(); }
    }
  }
}

function review(s, me) {
  const box = document.createElement('details');
  box.className = 'kj-review mk-review';
  box.open = true;
  const sum = document.createElement('summary');
  sum.textContent = `📝 ふりかえり（全${s.log.length}投）`;
  const list = document.createElement('ol');
  s.log.forEach((x, q) => {
    const li = document.createElement('li');
    const r = me === null ? undefined : x[me];
    const mine = r === undefined ? '' : r ? `${r.n}回（${r.dist}m・${whyText(r.why)}）` : '投げず';
    const best = Math.max(0, ...x.map((e) => e?.n ?? 0));
    li.innerHTML = `<span class="mk-rv-n">${q + 1}</span><span>${mine}</span><span class="mk-rv-who">いちばん ${best}回</span>`;
    list.append(li);
  });
  box.append(sum, list);
  return box;
}

// PC のスペースキー・Enter で「押す」（対局の画面に水切りの川が出ていて、自分の石が飛んでいるときだけ）
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    if (e.repeat || (e.key !== ' ' && e.key !== 'Enter') || e.target?.closest?.('input, textarea, select')) return;
    if (!document.querySelector('.board.mzk .mzk-canvas') || !ui?.press || !fly || fly.sentAt || !keyForGame(e, document.querySelector('.board.mzk'))) return;
    e.preventDefault();
    ui.press();
  });
}
