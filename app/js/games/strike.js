// ストラックアウト。3×3 に並んだ9枚の数字の板を、玉を投げて抜く。全員が自分の画面で同時に投げる。1〜10人・足りない分は CPU（弱め）。
// 2026-12-18 本人の決定（Claude が出した4つの案から本人が選んだ。分かれ目は Claude の問いに本人が答えた。action-games.md の「ストラックアウト・スイカ割り」）:
//   - 全員が自分の画面で同時に投げ、ほかの人の的は画面の端に小さく映る。
//   - 投げ方は引っぱって離す（向きと強さの両方に腕前が出る。弱いと玉が落ちて下の板に当たる）。
//   - 勝ち負けは抜いた枚数（推奨の「数字の合計＋列のおまけ」でなく本人の選択）。
// Claude の判断:
//   - 的は正面から見た 3×3。板は1辺 C、板と板の間の枠は B、まわりの枠は F（単位は的の中の長さ。真ん中が 0,0、上が +）。
//   - 投げ方: 盤のどこかを押して下へ引っぱり、離すと玉が飛ぶ。横に引いた向き（左へ引くと右へ）で左右、引いた長さで高さが決まる
//     （短いと低く、長いと高い。いっぱいに引くと的の上を越える）。届く所は見せない（強さの目盛りと向きの矢印だけ）。当たった所に跡が残るので、それを見て直す。
//   - 当たり: 板の中なら抜ける（もう抜けた所はすり抜けてはずれ）。板と板の間の枠のまん中（DB の幅）に当たり、両どなりの板が残っていれば2枚とも抜ける（本物でも起きる「2枚抜き」）。
//     ほかの枠・枠の交わる所は跳ね返ってはずれ。
//   - 球は 9・12（最初。本物と同じ）・15球（鍵 rounds。KEEP_KEYS の rounds なので、おまかせで抽選しない）。9枚全部抜いたらそこで上がり（パーフェクト）。
//   - 時間は全員で 90秒（LIMIT）。全員が投げ終えたら GRACE_MS で締める。同じ枚数の人は同じ順位。
//   - 当たった所は投げた人の端末で計算するが、手には引いた量（整数）だけを入れ、受け取った側も同じ計算（四則と平方根だけ）で当て直す（水切りと同じ考え方）。
//   - CPU は 2.2〜4秒に1球、残っている板のどれかの真ん中を狙い、上下左右にばらつかせて投げる（`cpuThrow`。12球でおよそ5枚。tools/probes/strike-logic.mjs が測る）。
//   - 音は今ある効果音だけ（投げる smack・抜けた hit・2枚抜き pins・枠 wall・はずれ drop・パーフェクト correct）。
// 詳細設定「的」（鍵 share。1人ずつ（最初）・みんなで1つ。2026-12-18 の62回目の案。本人が選んだ。分かれ目は Claude の判断）:
//   - みんなで1つでは、全員が同じ9枚の板をねらい、先に当てた人の板になる。取った枚数で勝負（1人ずつと同じく s.out[席] がその人の取った板）。
//   - 「先に」は届いた順で比べない（通信の遅れでゲストが不利になるため）。手に、その人の画面で投げてからの時刻 ms（since）を入れ、
//     ms ＋ 飛ぶ時間（durMs。引いた量から決まる）で着いた順に並べ直して、毎回はじめから当て直す（derive。同じ時刻なら席の番号・何球目の順）。
//     あとから届いた早い球に板が移ることがある（そのときは遅かった球は「すり抜け」か「枠」になる）。
//   - 9枚とも抜けたら全員が投げ終えたことにして締める。ほかの人の的は小さく映さない（同じ的なので）。抜けた板は取った人の席の色で倒れる。
//   - CPU も同じ的の残っている板をねらう。
//   - ありのときだけ局面に throws（届いた球の一覧 { p, b, x, y, ms }）と board（板ごとの取った席。-1 は立っている）を持つ（1人ずつでは今までと全く同じ局面）。
// 演出（2026-12-18 の UI・UX の35回目。本人が選んだ。分かれ目は Claude の判断。どれも画面だけで、局面と手は変えない）:
//   - 当たった跡は何球目かの番号の丸（いちばん新しい跡だけ大きく、ほかは薄く）。上を越えた球は画面の上の端に寄せて ↑、横に外れた球は左右の端に寄せて ← →、
//     手前に落ちた球は砂の上のその場所（手の中の玉に隠れる所なら玉の上に寄せて ↓）。抜けた板の穴には薄く番号（2枚抜きは2枚とも。みんなで1つの的では穴に取った人の字があるので出さない）。
//   - 引いている間だけ、この端末で投げた1つ前の球の向きを薄い点線と「前の球」の札で、強さを目盛りの「前」の線で出す（届く所は今までどおり見せない。開き直すと前の球は忘れる）。
//   - みんなで1つの的では、倒れ終わった穴を取った人の席の色で薄く塗り、名前の1文字目を入れる（結果の場面も同じ盤のまま）。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → play → close → end
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'throw', b: 何球目（0から）, x, y: 引いた量（盤の横幅を 1000 とした整数。画面の向き。下へ引くと y が +）, ms: 投げた時刻（みんなで1つのときだけ） }

import { scoreChips, since, leaders, winnersText, timeBar, fitInView, landCap, SEAT_COLORS, cpuFrom } from './party.js';
import { play } from '../sound.js';
import { initialOf } from './beach.js';

const BALL_CHOICES = [[9, '9球'], [12, '12球'], [15, '15球']];
export const ballsOf = (r) => (BALL_CHOICES.some(([v]) => v === Number(r?.rounds)) ? Number(r.rounds) : 12);
export const C = 100, B = 12, F = 22; // 板・間の枠・まわりの枠
export const HALF = (3 * C + 2 * B) / 2; // 板の並びの半分（162）
export const OUTER = HALF + F; // 枠の外のふち（184）
export const DB = 2.5; // 枠のまん中から ±DB に当たると2枚抜き
export const PULL_MIN = 60, PULL_MAX = 380; // 引いた長さ（盤の横幅を 1000 として）
export const KX = 420; // 横の向き（sin）→ 的の上の横の位置
export const KY = 648; // 引いた長さの割合 → 的の上の高さ
export const MID_F = 0.55; // 的のまん中に届く引いた長さの割合
export const LIMIT = 90000;
const READY_MS = 3000;
const GRACE_MS = 2500;
const NUM = [1, 2, 3, 4, 5, 6, 7, 8, 9];

// 引いた量 → 的の上の届く所 { X, Y, f }（上が +）。投げないときは null
export function aimOf(x, y) {
  const len = Math.sqrt(x * x + y * y);
  if (!(len >= PULL_MIN) || y < 0.2 * len) return null; // 短すぎる・下へ引いていない
  const f = Math.min(1, (len - PULL_MIN) / (PULL_MAX - PULL_MIN));
  return { X: Math.round((-x / len) * KX), Y: Math.round((f - MID_F) * KY), f };
}
// 届く所 → 引く量（CPU と確認の台本が使う）
export function pullFor(X, Y) {
  const f = Math.max(0, Math.min(1, Y / KY + MID_F));
  const len = PULL_MIN + f * (PULL_MAX - PULL_MIN);
  const sn = Math.max(-0.95, Math.min(0.95, X / KX));
  const x = -sn * len;
  return { x: Math.round(x), y: Math.round(Math.sqrt(len * len - x * x)) };
}
// 板 i（0 = 左上の1、右へ、下へ）の四すみ（左・上・右・下）
export function panelRect(i) {
  const r = Math.floor(i / 3), c = i % 3;
  const l = -HALF + c * (C + B), t = HALF - r * (C + B);
  return { l, t, r: l + C, b: t - C };
}
// 届いた所 X, Y と、今抜けている板（長さ9の 0/1）→ { kind, hits: [抜けた板] }
// kind: hit（1枚）・double（2枚抜き）・hole（抜けた所をすり抜け）・frame（枠）・high・low・wide（的の外）
export function hitAt(X, Y, out) {
  if (Y > OUTER) return { kind: 'high', hits: [] };
  if (Y < -OUTER) return { kind: 'low', hits: [] };
  if (Math.abs(X) > OUTER) return { kind: 'wide', hits: [] };
  if (Math.abs(X) > HALF || Math.abs(Y) > HALF) return { kind: 'frame', hits: [] };
  const u = X + HALF, v = HALF - Y; // 左から・上から
  const c = Math.min(2, Math.floor(u / (C + B))), r = Math.min(2, Math.floor(v / (C + B)));
  const wx = u - c * (C + B), wy = v - r * (C + B);
  const onV = wx > C, onH = wy > C; // 縦の枠（c と c+1 の間）・横の枠（r と r+1 の間）
  if (onV && onH) return { kind: 'frame', hits: [] };
  const mid = C + B / 2;
  if (onV) {
    const a = r * 3 + c, b2 = a + 1;
    if (Math.abs(wx - mid) <= DB && !out[a] && !out[b2]) return { kind: 'double', hits: [a, b2] };
    return { kind: 'frame', hits: [] };
  }
  if (onH) {
    const a = r * 3 + c, b2 = a + 3;
    if (Math.abs(wy - mid) <= DB && !out[a] && !out[b2]) return { kind: 'double', hits: [a, b2] };
    return { kind: 'frame', hits: [] };
  }
  const i = r * 3 + c;
  return out[i] ? { kind: 'hole', hits: [] } : { kind: 'hit', hits: [i] };
}
// 1球を当てる: 引いた量と今の板 → { X, Y, f, kind, hits }（投げないときは null）
export function shotOf(x, y, out) {
  const a = aimOf(x, y);
  return a ? { ...a, ...hitAt(a.X, a.Y, out) } : null;
}
export const countOut = (out) => out.reduce((a, v) => a + (v ? 1 : 0), 0);
// みんなで1つの的: 抜けている板（長さ9の 0/1）
export const boardOut = (s) => s.board.map((o) => (o >= 0 ? 1 : 0));
const shared = (s) => !!s.rules.share;
const doneOf = (s, p) => s.used[p] >= ballsOf(s.rules) || countOut(shared(s) ? boardOut(s) : s.out[p]) >= 9;
// 引きすぎた分を、向きを保ったまま縮める（強さは PULL_MAX で頭打ちなので飛び方は同じ）。広い画面で遠くまで引くと、手の上限（±2000）を超えて弾かれ、そのあとの球も全部弾かれた（2026-12-22 の点検）
export function clampPull(x, y) {
  const len = Math.sqrt(x * x + y * y);
  const max = PULL_MAX * 2; // ちょうど PULL_MAX にすると、整数に丸めたときに強さが頭打ちを下回ることがある
  const k = len > max ? max / len : 1;
  return [Math.round(x * k), Math.round(y * k)];
}
// 飛ぶ時間（ms）。画面の玉の動きと、みんなで1つの的の着いた順に使う
export function durMs(x, y) {
  const a = aimOf(x, y);
  return a ? Math.round((0.42 + 0.22 * (1 - a.f)) * 1000) : 0;
}
// みんなで1つの的: 届いた球を着いた順に並べ直して、はじめから当て直す（届いた順によらず同じ局面になる）
export function derive(s) {
  const order = s.throws.map((t) => ({ ...t, land: t.ms + durMs(t.x, t.y) }));
  order.sort((a, b) => a.land - b.land || a.p - b.p || a.b - b.b);
  s.board = Array(9).fill(-1);
  s.out = Array.from({ length: s.n }, () => Array(9).fill(0));
  s.shots = Array.from({ length: s.n }, () => []);
  s.full = null; // 9枚目が抜けた時刻（まだなら null）
  for (const t of order) {
    const sh = shotOf(t.x, t.y, boardOut(s));
    for (const i of sh.hits) { s.board[i] = t.p; s.out[t.p][i] = 1; }
    s.shots[t.p][t.b] = { X: sh.X, Y: sh.Y, k: sh.kind };
    if (s.full === null && !s.board.includes(-1)) s.full = t.land;
  }
  return s;
}

// CPU の1球（rnd = 0〜1 の乱数）: 残っている板のどれかの真ん中を狙い、ばらつかせる
export function cpuThrow(out, rnd = Math.random) {
  const left = NUM.map((_, i) => i).filter((i) => !out[i]);
  const i = left[Math.floor(rnd() * left.length)] ?? 4;
  const pr = panelRect(i);
  const g = () => (rnd() + rnd() + rnd() - 1.5) * 170;
  return pullFor((pr.l + pr.r) / 2 + g(), (pr.t + pr.b) / 2 + g());
}

const gKey = (s) => `strike:${s.seed}`;
const clone = (s) => {
  const c = { ...s, out: s.out.map((o) => o.slice()), used: s.used.slice(), shots: s.shots.map((x) => x.slice()) };
  if (s.throws) { c.throws = s.throws.slice(); c.board = s.board.slice(); }
  return c;
};
const cpuPlan = new Map();
const seenOut = new Map(); // 席 → 前に描いた抜けた板（ほかの人の小さな的で、新しく抜けた板を光らせる）
let loc = null; // この端末で投げた球 { key, moves: [{ x, y }], fly: [{ b, shot, t0, dur }], sentAt }
let ui = null;

export default {
  id: 'strike',
  name: 'ストラックアウト',
  icon: '⚾',
  desc: '玉を投げて9枚の板を抜く。全員同時に、抜いた枚数で勝負',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 1,
  maxPlayers: 10,
  settings: [
    { key: 'rounds', label: '球の数', desc: '1人が投げられる球の数。抜いた板の枚数で勝負', def: 12, choices: BALL_CHOICES },
    { key: 'share', label: '的', desc: 'みんなで1つにすると、全員が同じ9枚の板をねらい、先に当てた人の板になる（取った枚数で勝負）', def: false, choices: [[false, '1人ずつ'], [true, 'みんなで1つ']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { rounds: 12, ...rules };
    const s = { n, seed, rules: r, phase: 'ready', out: Array.from({ length: n }, () => Array(9).fill(0)), used: Array(n).fill(0), shots: Array.from({ length: n }, () => []), step: 0 };
    if (shared(s)) Object.assign(s, { throws: [], board: Array(9).fill(-1), full: null });
    return s;
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'play' && (p === undefined || !doneOf(s, p)); },
  result(s) {
    if (s.phase !== 'end') return null;
    const scores = s.out.map(countOut);
    return { winners: leaders(scores), scores };
  },
  sound(a, b, m) { return m.p === -1 && m.t === 'next' && b.phase === 'play' ? 'question' : null; },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) { return s.phase === 'ready' ? 'まもなく始まります…' : shared(s) ? `${ballsOf(s.rules)}球で、みんなで9枚を取り合う` : `${ballsOf(s.rules)}球で何枚抜けるか`; },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'play') {
      if (s.used.every((_, p) => doneOf(s, p))) return { key: 'all', ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'play', ms: Math.max(1000, LIMIT + 1000 - since(gKey(s))), move: { t: 'close' } }; // 残り時間で返す（9枚から8枚に戻ると 'all' から戻ってきて計り直しになるため）
    }
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t === 'next' && s0.phase === 'ready') return { ...clone(s0), phase: 'play', step: s0.step + 1 };
      if (m.t === 'close' && s0.phase === 'play') return { ...clone(s0), phase: 'end', step: s0.step + 1 };
      return null;
    }
    if (m.t !== 'throw' || s0.phase !== 'play' || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
    // みんなで1つ: 9枚抜けたあとに届いた球も、9枚目より早く着いていたなら受け付ける（届いた順で比べない。2026-12-22 の点検。前は最後の1枚だけ、先に届いた人の板になった）
    if (shared(s0) ? s0.used[m.p] >= ballsOf(s0.rules) || (s0.full !== null && !(m.ms + durMs(m.x, m.y) <= s0.full)) : doneOf(s0, m.p)) return null;
    if (m.b !== s0.used[m.p] || !Number.isInteger(m.x) || !Number.isInteger(m.y) || Math.abs(m.x) > 2000 || Math.abs(m.y) > 2000) return null;
    const sh = shotOf(m.x, m.y, s0.out[m.p]);
    if (!sh) return null;
    const s = clone(s0);
    s.step += 1;
    s.used[m.p] += 1;
    if (shared(s0)) {
      if (!Number.isInteger(m.ms) || m.ms < 0 || m.ms > LIMIT + 5000) return null;
      s.throws.push({ p: m.p, b: m.b, x: m.x, y: m.y, ms: m.ms });
      return derive(s);
    }
    for (const i of sh.hits) s.out[m.p][i] = 1;
    s.shots[m.p].push({ X: sh.X, Y: sh.Y, k: sh.kind });
    return s;
  },

  cpuDelay(s) { return s.phase === 'play' ? 250 : 500; },
  cpu(s, p, rules, took) {
    if (s.phase !== 'play' || doneOf(s, p)) return null;
    const b = s.used[p];
    const seat = `${gKey(s)}:${p}${cpuFrom(gKey(s), took) ? ':' + took : ''}`; // 途中から代わるたびに予定を作り直す（前に代わったときの予定が過ぎていて、代わった瞬間に投げた）
    const key = `${seat}:${b}`;
    let plan = cpuPlan.get(key);
    if (!plan) {
      // 前の球の予定から数える。途中で抜けた人の代わりに打ち始めたときは今から（前は開始から数え、たまった分を一気に投げた。2026-12-22 の点検）
      const prev = Math.max(cpuPlan.get(`${seat}:${b - 1}`)?.at ?? -600, since(gKey(s)) - 600);
      plan = { at: prev + 2200 + Math.random() * 1800, ...cpuThrow(shared(s) ? boardOut(s) : s.out[p]) };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 300) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    if (since(gKey(s)) < plan.at) return null;
    return shared(s) ? { t: 'throw', b, x: plan.x, y: plan.y, ms: Math.round(since(gKey(s))) } : { t: 'throw', b, x: plan.x, y: plan.y };
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const view = o.me >= 0 ? o.me : null; // 大きな的に映す人（観戦の人は「見る画面」で選んだ人）
    const scores = s.out.map(countOut);
    const won = s.phase === 'end' ? leaders(scores) : [];
    const balls = ballsOf(s.rules);
    const extra = (p) => {
      if (scores[p] >= 9) return '<span class="pt-ok">パーフェクト！</span>';
      if (s.phase !== 'play') return '';
      return doneOf(s, p) ? '<span class="pt-ng">投げ終えた</span>' : `<span class="pt-ok">のこり${balls - s.used[p]}球</span>`;
    };
    const chips = scoreChips(o, scores, { won, extra, steady: true });
    chips.querySelectorAll('.cc-opp-name').forEach((el, p) => { el.style.borderBottom = `3px solid ${SEAT_COLORS[p % SEAT_COLORS.length]}`; });
    chips.querySelectorAll('.pt-score small').forEach((e) => { e.textContent = '枚'; });
    const share = shared(s);
    const minis = share ? document.createElement('div') : miniBoards(s, view, o);
    if (share) sharedFalls(s, me);
    // 同じ場面のうちは札と小さな的だけ差し替え、自分の的は作り直さない（ほかの人の手が届くたびに作り直すと、引っぱっている途中の指が切れる）
    const mount = `${s.seed}:${s.phase}:${me}:${view}`;
    if (ui?.mount === mount && root.contains(ui.chips)) {
      ui.chips.replaceWith(chips);
      ui.minis.replaceWith(minis);
      Object.assign(ui, { chips, minis, s, o, names: o.names });
      return;
    }
    ui = { mount, chips, minis, s, o, aim: null, names: o.names }; // o は毎回入れ替える（待合室から戻った直後の canMove = false を見続けないように）
    root.innerHTML = '';
    root.className = 'board sko';
    root.append(chips, minis);
    if (s.phase === 'ready') {
      root.insertAdjacentHTML('beforeend', `<p class="cp-head">よーい… ${share ? `${balls}球で、みんなで1つの的の9枚を取り合う` : `${balls}球で9枚の板を何枚抜けるか`}</p>`);
      return;
    }
    const key = gKey(s);
    since(key);
    if (loc?.key !== key) loc = { key, moves: [], fly: [], sentAt: 0, fall: new Map() };
    if (s.phase === 'play') {
      const head = document.createElement('div');
      head.className = 'kj-card sko-head';
      head.append(timeBar(key, LIMIT));
      root.append(head);
    }
    const cv = document.createElement('canvas');
    cv.className = 'sko-canvas';
    const note = document.createElement('p');
    note.className = 'cc-log';
    root.append(cv, note);
    fit(cv); // 描く前から大きさを決める（既定の150pxの間に、ページの送りが切り詰められないように）
    if (s.phase === 'play' && (me !== null || landCap(1, 1) !== Infinity)) fitInView(cv, note); // 低い画面でも、手の玉と強さの目盛りまで見えるように（2026-12-22 の点検）。結果の場面では送らない（見出しが隠れる）

    // 自分の板（届いている局面に、まだ局面に入っていない自分の球を当てたもの）
    const localOut = () => {
      const cur = ui.s;
      if (me === null) return share ? boardOut(cur) : view === null ? Array(9).fill(0) : cur.out[view].slice();
      const out = share ? boardOut(cur) : cur.out[me].slice();
      for (let b = cur.used[me]; b < loc.moves.length; b++) {
        const sh = shotOf(loc.moves[b].x, loc.moves[b].y, out);
        if (sh) for (const i of sh.hits) out[i] = 1;
      }
      return out;
    };
    const thrown = () => (me === null ? 0 : Math.max(loc.moves.length, ui.s.used[me]));
    const flying = () => loc.fly.some((f) => performance.now() - f.t0 < f.dur * 1000 + 250);
    const canThrow = () => ui.s.phase === 'play' && me !== null && ui.o.canMove && !flying() && thrown() < balls && countOut(localOut()) < 9 && since(key) < LIMIT;
    const pull = (e) => {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - ui.aim.sx) / r.width) * 1000, ((e.clientY - ui.aim.sy) / r.width) * 1000];
    };
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if ((ui.aim && !e.isPrimary) || !canThrow()) return; // 引いている間の2本目の指には持ち替えない（isPrimary は、ほかに触れている指が無いとき）
      cv.setPointerCapture?.(e.pointerId);
      ui.aim = { sx: e.clientX, sy: e.clientY, x: 0, y: 0, id: e.pointerId };
    });
    cv.addEventListener('pointermove', (e) => {
      if (!ui.aim || ui.aim.id !== e.pointerId) return;
      [ui.aim.x, ui.aim.y] = pull(e);
    });
    cv.addEventListener('pointerup', (e) => {
      if (!ui.aim || ui.aim.id !== e.pointerId) return;
      const [x, y] = clampPull(...pull(e));
      ui.aim = null;
      if (!canThrow()) return;
      const sh = shotOf(x, y, localOut());
      if (!sh) return;
      const b = thrown();
      loc.moves[b] = share ? { x, y, ms: Math.round(since(key)) } : { x, y };
      loc.fly.push({ b, shot: sh, t0: performance.now(), dur: durMs(x, y) / 1000, said: false });
      if (loc.fly.length > 4) loc.fly.shift();
      play('smack', 0.6);
      loc.sentAt = performance.now();
      ui.o.onMove({ t: 'throw', b, ...loc.moves[b] });
    });
    cv.addEventListener('pointercancel', (e) => { if (ui.aim?.id === e.pointerId) ui.aim = null; });

    const loop = () => {
      if (!cv.isConnected) return;
      const cur = ui.s;
      const now = performance.now();
      // 局面に入っていない自分の球を 0.5秒ごとに送り直す（手の一覧とすれ違って消えたときのため。同じ球が2回届いても b で弾かれる）
      if (me !== null && cur.phase === 'play' && cur.used[me] < loc.moves.length && now - loc.sentAt > 500) {
        loc.sentAt = now;
        const b = cur.used[me];
        ui.o.onMove({ t: 'throw', b, ...loc.moves[b] });
      }
      // 着いた球の音と、板が倒れる動き
      for (const f of loc.fly) {
        if (f.said || now - f.t0 < f.dur * 1000) continue;
        f.said = true;
        f.landAt = now;
        for (const i of f.shot.hits) loc.fall.set(i, now);
        const k = f.shot.kind;
        if (k === 'double') play('pins', 0.8);
        else if (k === 'hit') play('hit', 0.7);
        else if (k === 'frame') play('wall', 0.6);
        else play('drop', 0.5);
        if ((k === 'hit' || k === 'double') && !share) { if (countOut(localOut()) >= 9) setTimeout(() => play('correct', 0.8), 350); }
      }
      draw(cv, ui, cur, me, localOut(), now, view);
      const last = loc.fly.at(-1);
      const out9 = countOut(localOut());
      if (me === null) note.textContent = share || view === null ? '観戦中' : `${String(ui.names?.[view] ?? '')}の的を観戦中`;
      else if (cur.phase === 'end') note.textContent = `${scores[me]}枚 抜いた`;
      else if (out9 >= 9) note.textContent = share ? `板がぜんぶ抜けた！（あなたは${countOut(cur.out[me])}枚）` : 'パーフェクト！ ほかの人を待っています';
      else if (last && !last.said) note.textContent = '…';
      else if (last && now - last.t0 < last.dur * 1000 + 1200) note.textContent = WORD[last.shot.kind](last.shot.hits);
      else if (thrown() >= balls) note.textContent = `投げ終えました（${out9}枚）。ほかの人を待っています`;
      else if (since(key) >= LIMIT) note.textContent = '時間切れ…';
      else note.textContent = ui.aim ? '離すと投げる（横へ引くと反対へ・長く引くほど高い）' : `${thrown() + 1}球目: 盤を押して、下へ引っぱって離すと投げる`;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },
};

const WORD = {
  hit: (h) => `${NUM[h[0]]}番 ぬけた！`,
  double: (h) => `2枚抜き！（${NUM[h[0]]}・${NUM[h[1]]}番）`,
  hole: () => '抜けた所をすり抜けた…',
  frame: () => '枠に当たった…',
  high: () => '高すぎた…',
  low: () => '届かなかった…',
  wide: () => 'はずれ…',
};

// みんなで1つの的: ほかの人が新しく取った板を倒し始める（自分の球の板は、球が着いたときに倒す）
function sharedFalls(s, me) {
  const k = `${s.seed}:board`;
  const before = seenOut.get(k);
  seenOut.set(k, s.board.slice());
  if (!before || !loc || loc.key !== gKey(s)) return;
  const now = performance.now();
  let any = false;
  s.board.forEach((o, i) => {
    if (o >= 0 && before[i] < 0 && o !== me && !loc.fall.has(i)) { loc.fall.set(i, now); any = true; }
  });
  if (any) play('hit', 0.35);
}

// ほかの人の小さな的（画面の端に並べる）
function miniBoards(s, big, o) { // big: 大きな的に映している人（小さな的には出さない）
  const box = document.createElement('div');
  box.className = 'sko-minis';
  s.out.forEach((out, p) => {
    if (p === big) return;
    const k = `${s.seed}:${p}`;
    const before = seenOut.get(k) ?? [];
    seenOut.set(k, out.slice());
    if (seenOut.size > 60) seenOut.delete(seenOut.keys().next().value);
    const m = document.createElement('div');
    m.className = 'sko-mini';
    m.style.borderColor = SEAT_COLORS[p % SEAT_COLORS.length];
    const g = document.createElement('div');
    g.className = 'sko-mini-g';
    out.forEach((v, i) => {
      const c = document.createElement('span');
      c.className = v ? (before[i] ? 'off' : 'off pop') : 'on';
      g.append(c);
    });
    const nm = document.createElement('div');
    nm.className = 'sko-mini-n';
    nm.textContent = `${[...String(o.names?.[p] ?? '')].slice(0, 5).join('')} ${countOut(out)}`;
    m.append(g, nm);
    box.append(m);
  });
  return box;
}

// 的の絵の大きさを決める（suika.js の fit と同じ役目）
function fit(cv) {
  const pw = (cv.parentElement?.clientWidth || 360) - 4;
  const W = Math.round(Math.min(460, Math.max(260, pw), landCap(pw, 1.08)));
  const Hc = Math.round(W * 1.08);
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(Hc * dpr); cv.style.width = W + 'px'; cv.style.height = Hc + 'px'; }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, W, Hc };
}

// 自分の的を描く
function draw(cv, ui, s, me, out, now, view = me) {
  const { g, W, Hc } = fit(cv);
  const S = (W * 0.66) / (OUTER * 2); // 的の長さ → 画面の px
  const CX = W / 2, CY = Hc * 0.36;
  const bx = (X) => CX + X * S, by = (Y) => CY - Y * S;
  const HX = W / 2, HY = Hc * 0.86; // 手の中の玉

  // 背景（バッティングセンターの緑の網と、地面）
  const sky = g.createLinearGradient(0, 0, 0, Hc);
  sky.addColorStop(0, '#2d5b3f'); sky.addColorStop(0.62, '#3f7a52'); sky.addColorStop(0.63, '#b99b6b'); sky.addColorStop(1, '#d7bd8c');
  g.fillStyle = sky; g.fillRect(0, 0, W, Hc);
  g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 1;
  for (let x = -Hc; x < W; x += 14) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + Hc * 0.62, Hc * 0.62); g.moveTo(x + Hc * 0.62, 0); g.lineTo(x, Hc * 0.62); g.stroke(); }
  // 的の脚
  g.fillStyle = '#5c5f66';
  g.fillRect(bx(-OUTER * 0.7) - 4, by(-OUTER), 8, Hc * 0.62 - by(-OUTER) + 4);
  g.fillRect(bx(OUTER * 0.7) - 4, by(-OUTER), 8, Hc * 0.62 - by(-OUTER) + 4);
  // 枠
  g.fillStyle = '#2b3a67';
  g.fillRect(bx(-OUTER), by(OUTER), OUTER * 2 * S, OUTER * 2 * S);
  g.fillStyle = '#0f1630';
  g.fillRect(bx(-HALF), by(HALF), HALF * 2 * S, HALF * 2 * S); // 板の向こう（抜けた所から見える暗がり）
  // 板（まだ着いていない球で抜ける板は、着くまで立てておく）
  const flies = loc?.fly ?? [];
  const pending = new Set(flies.filter((f) => !f.said).flatMap((f) => f.shot.hits));
  for (let i = 0; i < 9; i++) {
    const r = panelRect(i);
    const fallAt = loc?.fall.get(i);
    const fa = pending.has(i) || !out[i] ? -1 : fallAt ? (now - fallAt) / 380 : 2; // 0〜1 で倒れていく
    if (fa >= 1) continue;
    const w = C * S, h0 = C * S;
    const k = fa >= 0 ? 1 - fa : 1; // 縦に縮んで向こうへ倒れる
    const x = bx(r.l), yb = by(r.b), h = h0 * k;
    const owner = s.board ? (s.board[i] >= 0 ? s.board[i] : me) : null; // みんなで1つの的では、取った人の色で倒れる
    g.fillStyle = fa >= 0 ? (owner !== null && owner >= 0 ? SEAT_COLORS[owner % SEAT_COLORS.length] : '#f3c24a') : '#f7f2e6';
    g.fillRect(x, yb - h, w, h);
    g.strokeStyle = '#c9b98f'; g.lineWidth = 2; g.strokeRect(x + 2, yb - h + 2, w - 4, h - 4);
    if (k > 0.35) {
      g.save(); g.translate(x + w / 2, yb - h / 2); g.scale(1, k);
      g.fillStyle = '#c2352b'; g.font = `bold ${Math.round(w * 0.6)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(NUM[i]), 0, w * 0.03);
      g.restore();
    }
  }
  const font = (px) => `bold ${px}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  // みんなで1つの的: 倒れ終わった穴を、取った人の席の色で薄く塗り、名前の1文字目を入れる（結果の場面も同じ盤のまま）
  if (s.board) {
    for (let i = 0; i < 9; i++) {
      const p = s.board[i];
      if (p < 0 || pending.has(i)) continue;
      const fallAt = loc?.fall.get(i);
      if (fallAt && now - fallAt < 380) continue; // まだ倒れている
      const r = panelRect(i), col = SEAT_COLORS[p % SEAT_COLORS.length];
      const x = bx(r.l), y = by(r.t), w = C * S;
      g.globalAlpha = 0.38; g.fillStyle = col; g.fillRect(x, y, w, w); g.globalAlpha = 1;
      g.strokeStyle = col; g.lineWidth = 2.5; g.strokeRect(x + 1.5, y + 1.5, w - 3, w - 3);
      g.fillStyle = '#fff'; g.font = font(Math.round(w * 0.42)); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(initialOf(ui.names?.[p]), x + w / 2, y + w / 2 + w * 0.02);
    }
  }
  // 当たった跡（自分の球。局面の分と、この端末で着いた分）。跡は何球目かの番号の丸で、いちばん新しい跡だけ大きく。
  // 上を越えた・横に外れた球は盤の端に寄せて矢印を付け、抜けた板の穴には薄く番号（みんなで1つの的では穴に取った人の字があるので出さない）
  const marks = [];
  if (view !== null) {
    const got = s.shots[view];
    got.forEach((m, b) => {
      const f = flies.find((x) => x.b === b);
      if (f && !f.said) return; // まだ飛んでいる
      marks.push({ ...m, b, at: f?.landAt ?? 0 });
    });
    for (const f of flies) if (f.said && f.b >= got.length) marks.push({ X: f.shot.X, Y: f.shot.Y, k: f.shot.kind, b: f.b, at: f.landAt });
  }
  const newest = marks.reduce((a, m) => Math.max(a, m.b), -1);
  for (const m of marks) {
    const fresh = m.at && now - m.at < 600;
    if (m.k === 'hit' || m.k === 'double') {
      if (s.board) continue;
      for (const i of hitAt(m.X, m.Y, Array(9).fill(0)).hits) {
        const r = panelRect(i);
        g.fillStyle = 'rgba(255,255,255,.3)'; g.font = font(Math.round(C * S * 0.36)); g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(String(m.b + 1), bx((r.l + r.r) / 2), by((r.t + r.b) / 2));
      }
      continue;
    }
    let x = bx(m.X), y = by(m.Y), arrow = '';
    if (y < 14) { y = 14; arrow = '↑'; }
    if (y > HY - 36) { y = HY - 36; arrow = '↓'; } // 手前に落ちた球は、手の中の玉に隠れないよう玉の上に寄せる
    if (x < 14) { x = 14; arrow = '←'; } else if (x > W - 14) { x = W - 14; arrow = '→'; }
    const big = m.b === newest, rad = big ? 11 : 8;
    if (fresh) {
      g.strokeStyle = `rgba(255,255,255,${1 - (now - m.at) / 600})`; g.lineWidth = 2;
      g.beginPath(); g.arc(x, y, rad + ((now - m.at) / 600) * 24, 0, Math.PI * 2); g.stroke();
    }
    g.globalAlpha = big ? 1 : 0.6;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2d2a26'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#2d2a26'; g.font = font(big ? 13 : 10); g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(m.b + 1), x, y + 1);
    if (arrow) {
      g.fillStyle = '#fff'; g.font = font(14);
      if (arrow === '↑' || arrow === '↓') g.fillText(arrow, x - rad - 8, y + 1); else g.fillText(arrow, x + (arrow === '←' ? rad + 8 : -rad - 8), y + 1);
    }
    g.globalAlpha = 1;
  }
  // 飛んでいる球（手から的まで。遠くへ行くほど小さく）
  for (const f of loc?.fly ?? []) {
    const u = (now - f.t0) / (f.dur * 1000);
    if (u >= 1) continue;
    const tx = bx(Math.max(-W, Math.min(W, f.shot.X))), ty = by(Math.max(-OUTER * 1.6, Math.min(OUTER * 1.7, f.shot.Y)));
    const x = HX + (tx - HX) * u, y = HY + (ty - HY) * u - Math.sin(u * Math.PI) * Hc * 0.12;
    const rad = 16 * (1 - u) + 6 * u;
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(x, HY - (HY - Hc * 0.62) * u, rad, rad * 0.3, 0, 0, Math.PI * 2); g.fill();
    ball(g, x, y, rad);
  }
  // 手の中の球と、引っぱっている間の向きと強さ
  const playing = s.phase === 'play' && me !== null;
  const busy = (loc?.fly ?? []).some((f) => now - f.t0 < f.dur * 1000 + 250);
  const left = me === null ? 0 : ballsOf(s.rules) - Math.max(loc?.moves.length ?? 0, s.used[me]);
  if (playing && !busy && left > 0 && countOut(out) < 9) {
    const a = ui.aim ? aimOf(Math.round(ui.aim.x), Math.round(ui.aim.y)) : null;
    let x = HX, y = HY;
    if (ui.aim) { const r = cv.getBoundingClientRect(); x = HX + (ui.aim.x / 1000) * r.width * 0.35; y = HY + Math.min(22, (ui.aim.y / 1000) * r.width * 0.35); }
    ball(g, x, y, 16);
    // 向きの点線（len は強さで伸びる）の先
    const tip = (q) => { const len = 40 + q.f * 90, sn = q.X / KX; return [HX + sn * len, HY - 22 - Math.sqrt(Math.max(0, 1 - sn * sn)) * len]; };
    // 前の球の引き方（引いている間だけ。この端末で投げた1つ前の球）を薄く。届く所は見せない
    const pm = ui.aim && loc?.moves.length ? loc.moves[loc.moves.length - 1] : null;
    const pa = pm ? aimOf(pm.x, pm.y) : null;
    if (pa) {
      const [tx, ty] = tip(pa);
      g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 3; g.setLineDash([6, 6]);
      g.beginPath(); g.moveTo(HX, HY - 22); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(tx, ty, 5, 0, Math.PI * 2); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.6)'; g.stroke();
      const lx = tx + 52 > W - 4 ? tx - 52 : tx + 8; // 右の端からはみ出すときは左へ
      g.fillStyle = 'rgba(45,42,38,.7)'; g.beginPath(); g.roundRect(lx, ty - 9, 44, 18, 6); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 11px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('前の球', lx + 22, ty + 1);
    }
    if (a) {
      const [tx, ty] = tip(a);
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; g.setLineDash([6, 6]);
      g.beginPath(); g.moveTo(HX, HY - 22); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]);
    }
    if (ui.aim) {
      // 強さの目盛り（左の縦の棒）と、前の球の強さの「前」の線
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(12, Hc - 150, 12, 130);
      if (a) { g.fillStyle = a.f >= 1 ? '#e0352b' : '#ffd84a'; g.fillRect(12, Hc - 20 - 130 * a.f, 12, 130 * a.f); }
      if (pa) {
        const ty = Hc - 20 - 130 * pa.f;
        g.fillStyle = '#fff'; g.fillRect(9, ty - 1.5, 18, 3);
        g.font = 'bold 11px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillText('前', 30, ty + 1);
      }
    }
  }
  // 残りの球（右下に並べる）
  if (me !== null && s.phase === 'play') {
    for (let i = 0; i < left; i++) ball(g, W - 14 - (i % 8) * 14, Hc - 14 - Math.floor(i / 8) * 14, 5);
  }
  // パーフェクト
  if (countOut(out) >= 9 && me !== null && !s.board) {
    g.save(); g.translate(W / 2, CY); g.rotate(-0.08);
    g.fillStyle = '#fff8dc'; g.beginPath(); g.roundRect(-110, -28, 220, 52, 12); g.fill();
    g.lineWidth = 4; g.strokeStyle = '#d4570c'; g.stroke();
    g.fillStyle = '#d4570c'; g.font = 'bold 28px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('パーフェクト！', 0, 0);
    g.restore();
  }
}

function ball(g, x, y, r) {
  g.fillStyle = '#fbfbf7';
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1; g.stroke();
  if (r >= 8) {
    g.strokeStyle = '#d2342c'; g.lineWidth = Math.max(1, r / 9);
    g.beginPath(); g.arc(x - r * 1.25, y, r * 0.9, -0.6, 0.6); g.stroke();
    g.beginPath(); g.arc(x + r * 1.25, y, r * 0.9, Math.PI - 0.6, Math.PI + 0.6); g.stroke();
  }
}
