// 兵の振り分け。各自 100人の兵を5つの戦場に同時に配り、一斉に見せる。戦場ごとに一番多く置いた人がその戦場の点を取る。2〜6人・足りない分は CPU。
// 2026-11-11 本人の決定（Claude が出した案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認。extra-games.md の「兵の振り分け」）:
//   - 戦場の点は 1〜5点で、回ごとにくじで変わり、配る前に見える。
//   - 5回の合計点で勝負し、前の回にみんながどう配ったかが見える。
//   - 一番多い人が並んだ戦場は、だれも取らない。
// Claude の判断:
//   - 1回60秒。時間内に決めなかった人は、5つの戦場に20人ずつ配ったことにする（0点にすると、遅れた人がその回まるごと置いていかれるため）。
//   - 配り方を作る間は何度でも直せて、ちょうど100人配ったときだけ「これで決める」を押せる（決めたら変えられない）。決めた配り方は全員の端末が知っている
//     （手札と同じ簡易の隠し方）。画面には「✔ 決めた」だけを出す。
//   - 全員が決めたら0.8秒で見せる。見せる間は7秒（だれがどこに何人置いたかを読む時間）。
//   - 戦場の点は対局の種から作る（全員の端末で同じ）。5つとも同じ点になる回は作り直す（どこに置いても同じになり、読み合いが無くなるため）。
//   - 同じ合計点の人は同じ順位。
//   - CPU は、点の高い戦場を多めに選んで3〜4か所に寄せ、残りは捨てる。3割は適当に配って弱める。読み合い（ほかの人のくせを読む）はしない。3〜12秒で決める。
// 2026-11-11 の39回目の案（本人が選んだ。分かれ目は Claude の判断。extra-games.md の「兵の振り分け」）:
//   - 詳細設定「回数」（rounds）3・5（最初）・7回。
//   - 詳細設定「兵を回をまたいで使う」（pool）: 全部の回で合わせて 回数×80人（5回なら400人）を持ち、回ごとに 0人〜のこり全部 を配る。
//     使わなかった兵は次の回へ残り、最後の回で残った兵は使われない。時間内に決めなかった人は「のこり ÷ 残りの回の数」（切り捨て）を均等に配ったことにする。
//     のこりの人数は全員に見える（前の回の配り方から誰でも数えられるので）。CPU は、その回の点の合計が平均（15点）より高いほど多めに使う。
//     ありのときだけ局面に pool・left を持つ（なしでは今までと全く同じ局面）。
// 2026-11-19 の45回目の案（本人が選んだ。分かれ目は Claude の判断。extra-games.md の「兵の振り分け」）:
//   - 詳細設定「並んだ戦場は持ち越し」（carry）: だれも取れなかった戦場（一番多い人が並んだ・だれも置かなかった）の点を、次の回の同じ戦場の点に足す。
//     持ち越しは何回でも重なる。最後の回で取られなかった点はなくなる。
//     ありのときだけ局面に carry（次の回へ持ち越す点）・bonus（いまの回の点に入っている持ち越しの点）を持つ（なしでは今までと全く同じ局面）。
//     values は持ち越しを足した点なので、点の数え方も CPU（点の高い戦場を選びやすい）もそのまま持ち越しを見る。
// 2026-12-07 の55回目の案（本人が選んだ。分かれ目は Claude の判断。extra-games.md の「兵の振り分け」）:
//   - 詳細設定「決戦場」（kessen）: 毎回、配り方と一緒に自分だけの決戦場を1つ選び、そこに置いた兵は2倍に数える（だれの決戦場がどこかは、一斉に見せるときに分かる）。
//     選ぶのは戦場の名前を押す（もう一度押すと外す）。選ぶまで「これで決める」は押せない。時間内に決めなかった人は、いちばん点の高い戦場（並んだら上の戦場）を決戦場にする。
//     一番多いか・並んだかは2倍にしたあとの数で比べる。兵を回をまたいで使う・並んだ戦場は持ち越しとも一緒に使える。
//     CPU は、いちばん多く置いた戦場を決戦場にする（3割は置いた戦場から適当に選ぶ）。
//     ありのときだけ局面に kessen・dbl（席ごとのこの回の決戦場）を持ち、ふりかえりの1回ぶん（log）にも dbl を持つ（なしでは今までと全く同じ局面）。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next … → end
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'pick', r: 何回目（0 から）, a: [5つの戦場の人数], d: 決戦場（決戦場ありのときだけ。0〜4） }
//   r が今の回と同じで、その人がまだ決めていないときだけ受け付けるので、同じ手が2回届いても2回目は反則になる。

import { flipTimes, FLIP_AFTER, since, scoreChips, leaders, winnersText, timeBar, timeUp, cpuAt } from './party.js';
import { mulberry32, tapUp } from './util.js';

export const FIELDS = 5;
export const TROOPS = 100;
const ROUNDS = 5;
export const POOL_PER = 80; // 兵を回をまたいで使うとき、1回あたりの兵（全部で 回数×80人）
const LIMIT = 60000;
const KX_MS = 1500; // 決戦場ありの回で、表が返ってから点を出すまでの足し（style.css の .ht.kx の 1500ms とそろえる）
const READY_MS = 3000;
const SHOWN_MS = 7000;
const GRACE_MS = 800;
const EVEN = Array(FIELDS).fill(TROOPS / FIELDS);
const FIELD_NAMES = ['北の丘', '西の森', '中央の砦', '東の川', '南の港'];

// 回ごとの戦場の点（1〜5点）。種から作り、5つとも同じ点の回は作り直す
export function valuesOf(seed, r) {
  const rng = mulberry32((seed ^ Math.imul(r + 1, 0x9e3779b1)) >>> 0);
  for (;;) {
    const v = [...Array(FIELDS)].map(() => 1 + Math.floor(rng() * 5));
    if (new Set(v).size > 1) return v;
  }
}

export const okAlloc = (a) => Array.isArray(a) && a.length === FIELDS && a.every((x) => Number.isInteger(x) && x >= 0 && x <= TROOPS)
  && a.reduce((x, y) => x + y, 0) === TROOPS;

// 兵を回をまたいで使うとき: 0人〜のこり（left）までを5つに
export const okSpend = (a, left) => Array.isArray(a) && a.length === FIELDS && a.every((x) => Number.isInteger(x) && x >= 0 && x <= left)
  && a.reduce((x, y) => x + y, 0) <= left;
// のこり left 人を k 回で使うときの、1回分を均等に（決めなかった人の配り方）
export function evenSpend(left, k) {
  const amt = Math.floor(left / Math.max(1, k));
  const a = Array(FIELDS).fill(Math.floor(amt / FIELDS));
  for (let f = 0; f < amt % FIELDS; f++) a[f] += 1;
  return a;
}
const sum = (a) => a.reduce((x, y) => x + y, 0);

// 席 p が戦場 f に置いた兵の数え方（決戦場なら2倍）。dbl は席ごとの決戦場（決戦場なしなら null）
export const effOf = (allocs, dbl, p, f) => allocs[p][f] * (dbl && dbl[p] === f ? 2 : 1);
// 1回ぶんの結果: 戦場ごとに取った人（並んだら・だれも置かなければ null）と、席ごとの点
export function scoreRound(allocs, values, dbl = null) {
  const owner = values.map((_, f) => {
    const top = Math.max(...allocs.map((_, p) => effOf(allocs, dbl, p, f)));
    if (top <= 0) return null;
    const who = allocs.map((_, p) => (effOf(allocs, dbl, p, f) === top ? p : -1)).filter((p) => p >= 0);
    return who.length === 1 ? who[0] : null;
  });
  const pts = allocs.map((_, p) => owner.reduce((t, o, f) => t + (o === p ? values[f] : 0), 0));
  return { owner, pts };
}

const rKey = (s, r = s.r) => `heitai:${s.seed}:${r}`;
const clone = (s) => ({ ...s, scores: s.scores.slice(), picks: s.picks.slice(), ...(s.pool ? { left: s.left.slice() } : {}), ...(s.carry ? { carry: s.carry.slice(), bonus: s.bonus.slice() } : {}), ...(s.kessen ? { dbl: s.dbl.slice() } : {}) });
const okPick = (s, p, a) => (s.pool ? okSpend(a, s.left[p]) : okAlloc(a));
const okField = (d) => Number.isInteger(d) && d >= 0 && d < FIELDS;
const lateAlloc = (s, p) => (s.pool ? evenSpend(s.left[p], s.total - s.r) : EVEN.slice());
export const lateDbl = (values) => values.indexOf(Math.max(...values)); // 決めなかった人の決戦場（いちばん点の高い戦場。並んだら上）
// CPU の決戦場: いちばん多く置いた戦場（並んだら上）。3割は置いた戦場から適当に
export function cpuDbl(a, rnd = Math.random) {
  const used = a.map((x, f) => (x > 0 ? f : -1)).filter((f) => f >= 0);
  if (used.length && rnd() < 0.3) return used[Math.floor(rnd() * used.length)];
  return a.indexOf(Math.max(...a));
}
const cpuPlan = new Map();
const drafts = new Map(); // この端末で作っている（まだ決めていない）配り方。描き直しても消えないように回ごとに覚える
const draftDbl = new Map(); // 同じく、選んでいる決戦場
let paintNow = null; // 最後に描いた箱を塗る（押している間にほかの人が決めると箱ごと作り直されるので、押した物の中からはこれで塗る）
let prevOpen = true; // 「前の回の配り方」を開いているか（閉じても、ほかの人が決めるたびに開いていた）

// CPU の配り方。点の高い戦場を選びやすく、3〜4か所に寄せる。3割は適当
export function cpuAlloc(values, rnd = Math.random, troops = TROOPS) {
  const w = rnd() < 0.3 ? values.map(() => rnd()) : values.map((v) => v ** 1.3 * (0.5 + rnd()));
  const keep = rnd() < 0.5 ? 3 : 4;
  const order = w.map((x, f) => [x, f]).sort((a, b) => b[0] - a[0]).map(([, f]) => f);
  const use = new Set(order.slice(0, keep));
  const ws = w.map((x, f) => (use.has(f) ? x + 0.2 : 0));
  const sum = ws.reduce((a, b) => a + b, 0);
  const a = ws.map((x) => Math.floor((x / sum) * troops));
  let left = troops - a.reduce((x, y) => x + y, 0);
  for (let i = 0; left > 0; i++, left--) a[order[i % keep]] += 1;
  return a;
}
// 兵を回をまたいで使うときに、この回に使う人数。点の合計が平均（15点）より高い回ほど多め。最後の回は全部。3割は適当
export function cpuBudget(values, left, roundsLeft, rnd = Math.random) {
  if (roundsLeft <= 1) return left;
  if (rnd() < 0.3) return Math.min(left, Math.floor((left * 2 * rnd()) / roundsLeft));
  const v = sum(values);
  return Math.min(left, Math.round(((left * v) / (v + 15 * (roundsLeft - 1))) * (0.7 + 0.6 * rnd())));
}

export default {
  id: 'heitai',
  name: '兵の振り分け',
  icon: '🏰',
  desc: '100人の兵を5つの戦場にこっそり配る。一番多く置いた人がその戦場の点を取る',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 6,
  settings: [
    { key: 'rounds', label: '回数', desc: 'この回数をくり返して、合計点で勝負', def: 5, choices: [[3, '3回'], [5, '5回'], [7, '7回']] },
    { key: 'pool', label: '兵を回をまたいで使う', desc: `毎回100人ではなく、全部の回で合わせて「回数×${POOL_PER}人」（5回なら400人）を持ち、どの回に何人使うかも決める。使わなかった兵は次の回へ残る`, def: false },
    { key: 'carry', label: '並んだ戦場は持ち越し', desc: 'だれも取れなかった戦場（一番多い人が並んだ・だれも置かなかった）の点が、次の回の同じ戦場の点に足される。最後の回の分はなくなる', def: false },
    { key: 'kessen', label: '決戦場', desc: '毎回、自分だけの決戦場を1つこっそり選び、そこに置いた兵は2倍に数える（だれの決戦場がどこかは、見せるときに分かる）', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const total = [3, 5, 7].includes(Number(rules.rounds)) ? Number(rules.rounds) : ROUNDS;
    const s = {
      n, seed, total, r: -1, phase: 'ready', values: valuesOf(seed, 0),
      picks: Array(n).fill(null), scores: Array(n).fill(0), last: null, log: [], step: 0,
    };
    if (rules.pool === true) { s.pool = true; s.left = Array(n).fill(POOL_PER * total); }
    if (rules.carry === true) { s.carry = Array(FIELDS).fill(0); s.bonus = Array(FIELDS).fill(0); }
    if (rules.kessen === true) { s.kessen = true; s.dbl = Array(n).fill(null); }
    return s;
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'open' && s.picks[p] === null; },
  result(s) {
    if (s.phase !== 'end') return null;
    return { winners: leaders(s.scores), scores: s.scores };
  },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' ? 'question' : m.t === 'close' ? 'card' : null;
    return m.p === me ? 'chip' : null;
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    return `${s.r + 1}回目 / ${s.total}`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open') {
      if (s.picks.every((v) => v !== null)) return { key: 'all' + s.r, ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'open' + s.r, ms: LIMIT + 1000, move: { t: 'close' } };
    }
    if (s.phase === 'shown') return { key: 'shown' + s.r, ms: SHOWN_MS, move: { t: 'next' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t === 'next' && (s0.phase === 'ready' || s0.phase === 'shown')) {
        const s = clone(s0);
        s.step += 1;
        if (s.r + 1 >= s.total) { s.phase = 'end'; return s; }
        s.r += 1;
        s.phase = 'open';
        s.values = valuesOf(s.seed, s.r);
        if (s.carry) {
          s.bonus = s.carry;
          s.values = s.values.map((v, f) => v + s.bonus[f]);
          s.carry = Array(FIELDS).fill(0);
        }
        s.picks = Array(s.n).fill(null);
        if (s.kessen) s.dbl = Array(s.n).fill(null);
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const late = s.picks.map((a) => a === null);
        const allocs = s.picks.map((a, p) => a ?? lateAlloc(s, p));
        const dbl = s.kessen ? s.dbl.map((d) => d ?? lateDbl(s.values)) : null;
        const { owner, pts } = scoreRound(allocs, s.values, dbl);
        pts.forEach((v, p) => { s.scores[p] += v; });
        s.picks = allocs;
        s.last = { owner, pts, late };
        const x = { values: s.values.slice(), picks: allocs, owner, pts, late };
        if (dbl) { s.dbl = dbl; x.dbl = dbl.slice(); }
        if (s.pool) { allocs.forEach((a, p) => { s.left[p] -= sum(a); }); x.left = s.left.slice(); }
        if (s.carry) {
          s.carry = owner.map((o, f) => (o === null ? s.values[f] : 0));
          x.bonus = s.bonus.slice();
          x.carry = s.r + 1 < s.total ? s.carry.slice() : Array(FIELDS).fill(0); // 最後の回の分は持ち越さない
        }
        s.log = [...s0.log, x];
        return s;
      }
      return null;
    }
    if (m.t !== 'pick' || s0.phase !== 'open' || m.r !== s0.r || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || s0.picks[m.p] !== null) return null;
    if (!okPick(s0, m.p, m.a)) return null;
    if (s0.kessen && !okField(m.d)) return null;
    const s = clone(s0);
    s.step += 1;
    s.picks[m.p] = m.a.slice();
    if (s.kessen) s.dbl[m.p] = m.d;
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' ? 200 : 500; },
  cpu(s, p, rules, took) {
    if (s.phase !== 'open' || s.picks[p] !== null) return null;
    const key = rKey(s) + ':' + p;
    let plan = cpuPlan.get(key);
    if (!plan) {
      plan = { at: 3000 + Math.random() * 9000, a: s.pool ? cpuAlloc(s.values, Math.random, cpuBudget(s.values, s.left[p], s.total - s.r)) : cpuAlloc(s.values) };
      if (s.kessen) plan.d = cpuDbl(plan.a);
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 300) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    return since(rKey(s)) >= cpuAt(rKey(s), took, plan.at, LIMIT) ? { t: 'pick', r: s.r, a: plan.a, ...(s.kessen ? { d: plan.d } : {}) } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const pool = (p) => (s.pool && s.phase !== 'end' ? `<span class="ht-pool" title="のこりの兵">🪖${s.left[p]}</span>` : '');
    const extra = (p) => pool(p) + extra0(p);
    const extra0 = (p) => {
      if (s.phase === 'open') return s.picks[p] !== null ? '<span class="pt-ok">✔ 決めた</span>' : '';
      if (s.phase !== 'shown' || !s.last) return '';
      return s.last.pts[p] ? `<span class="pt-ok flip-after">+${s.last.pts[p]}</span>` : '<span class="pt-ng flip-after">0</span>'; // 表が返ってから出す（一斉に裏返す。2026-11-16）
    };
    root.innerHTML = '';
    // 2倍になる瞬間（2026-12-07 の UI・UX の25回目。本人がおすすめの6つを選んだ。extra-games.md）: 決戦場ありの回を見せるときは、表が返ったあと
    // 決戦場のマスに ⚔ が刺さり、数が2倍へ数え上がってから、戦場ごとに取った人の色が付き、点が出る（style.css の .ht.kx。点は KX_MS 遅らせる）
    const kx = s.phase === 'shown' && !!s.log?.[s.log.length - 1]?.dbl;
    root.className = 'board kj ht' + (kx ? ' kx' : '');
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    wrap.append(scoreChips(o, s.scores, { won, extra, steady: true, gainDelay: s.phase === 'shown' ? FLIP_AFTER + (kx ? KX_MS : 0) : 0 }));
    root.append(wrap);
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    if (s.phase === 'ready') {
      const card = document.createElement('div');
      card.className = 'kj-card';
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">${s.pool ? `全部で${POOL_PER * s.total}人の兵を、${s.total}回に分けて5つの戦場に配ろう` : '100人の兵を5つの戦場に配ろう'}。一番多く置いた人がその戦場の点を取る・全${s.total}回${s.carry ? '。だれも取れなかった戦場の点は次の回へ持ち越し' : ''}${s.kessen ? '。⚔ 決戦場に選んだ戦場の兵は2倍' : ''}</div>`;
      wrap.append(card);
      return;
    }
    const key = rKey(s);
    if (s.phase === 'shown') {
      // 一斉に裏返して見せる（2026-11-16 の UI・UX の7回目。本人の選択）: 全員の配り方の表のマスを同時に返す
      flipTimes(root, key + ':shown', o.fresh);
      const tb = this.table(s.log[s.log.length - 1], me, o, true, kx);
      tb.querySelector('table').classList.add('flip-rows');
      wrap.append(tb);
      return;
    }
    since(key);
    wrap.append(timeBar(key, LIMIT, { secs: true }));
    const mine = me !== null ? s.picks[me] : null;
    const todo = me !== null && o.canMove && mine === null;
    const can = () => todo && since(key) < LIMIT; // 押したときにも見る（時間切れのあとも押せる形のまま残っていた）
    const dk = key + ':' + me;
    if (!drafts.has(dk)) { drafts.set(dk, Array(FIELDS).fill(0)); if (drafts.size > 50) drafts.delete(drafts.keys().next().value); }
    const draft = mine ?? drafts.get(dk);
    // 決戦場（詳細設定 kessen）: 戦場の名前を押して選ぶ。決めたあとは局面の dbl、決める前はこの端末の覚え（draftDbl）
    const dblNow = () => (!s.kessen ? null : mine !== null ? s.dbl[me] : draftDbl.get(dk) ?? null);
    const cap = s.pool ? (me !== null ? s.left[me] : 0) : TROOPS; // この回に配れる上限
    const lastRound = s.r + 1 >= s.total;
    const box = document.createElement('div');
    box.className = 'ht-fields';
    const left = document.createElement('div');
    left.className = 'ht-left';
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'btn primary kb-go';
    const rows = [];
    const paint = () => {
      const used = sum(draft);
      const rest = cap - used;
      if (s.pool) {
        left.innerHTML = mine !== null ? `この回は ${used}人で決めました`
          : `この回に <b>${used}</b> 人・のこり <b>${rest}</b> 人${lastRound ? '（最後の回。残った兵は使われない）' : '（使わなかった兵は次の回へ）'}`;
      } else {
        left.innerHTML = mine !== null ? '配り終えました' : `のこり <b>${rest}</b> 人`;
        left.classList.toggle('done', rest === 0);
      }
      const dsel = dblNow();
      rows.forEach(({ row, num, bar, btns }, f) => {
        num.textContent = String(draft[f]) + (dsel === f ? '×2' : '');
        bar.style.width = (cap > 0 ? Math.min(100, (draft[f] / cap) * 100) : 0) + '%';
        btns.forEach(([b, d]) => { b.disabled = !can() || draft[f] + d < 0 || (d > 0 && rest <= 0); });
        row.classList.toggle('kessen', dsel === f);
      });
      if (s.pool) {
        go.disabled = !can();
        go.textContent = mine !== null ? 'これで決めた' : used === 0 ? '0人で決める（この回は休む）' : `${used}人で決める`;
      } else {
        go.disabled = !can() || rest !== 0;
        go.textContent = mine !== null ? 'これで決めた' : rest === 0 ? 'これで決める' : `あと ${rest}人 配ろう`;
      }
      if (s.kessen && mine === null && dsel === null && !go.disabled) { go.disabled = true; go.textContent = '⚔ 決戦場（戦場の名前）を選ぼう'; }
    };
    s.values.forEach((v, f) => {
      const row = document.createElement('div');
      row.className = 'ht-row';
      // 決戦場ありでは、戦場の名前を押して決戦場を選ぶ（もう一度押すと外す）
      const lab = document.createElement(s.kessen && can() ? 'button' : 'div');
      lab.className = 'ht-lab';
      const bonus = s.bonus?.[f] ?? 0; // 前の回から持ち越した点（並んだ戦場は持ち越し）
      lab.innerHTML = `<span class="ht-name">${s.kessen ? '<i class="ht-kchip" aria-hidden="true">⚔</i>' : ''}${FIELD_NAMES[f]}</span><span class="ht-val">${'★'.repeat(v - bonus)}${bonus ? `<b class="ht-carry">+${bonus}</b>` : ''}<small>${v}点</small></span>`;
      if (s.kessen && can()) {
        lab.type = 'button';
        lab.setAttribute('aria-label', `${FIELD_NAMES[f]}を決戦場にする`);
        tapUp(lab, () => { if (!can()) return; draftDbl.set(dk, dblNow() === f ? null : f); if (draftDbl.size > 50) draftDbl.delete(draftDbl.keys().next().value); paintNow(); });
      }
      const meter = document.createElement('div');
      meter.className = 'ht-meter';
      const bar = document.createElement('div');
      bar.className = 'ht-bar';
      const num = document.createElement('span');
      num.className = 'ht-num';
      meter.append(bar, num);
      const ctl = document.createElement('div');
      ctl.className = 'ht-ctl';
      const btns = [];
      for (const d of [-10, -1, 1, 10]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ht-step';
        b.textContent = d > 0 ? `+${d}` : String(d).replace('-', '−');
        tapUp(b, () => {
          if (!can()) return;
          const rest = cap - sum(draft);
          draft[f] = Math.max(0, draft[f] + (d > 0 ? Math.min(d, rest) : d));
          paintNow();
        });
        btns.push([b, d]);
        ctl.append(b);
      }
      row.append(lab, meter, ctl);
      rows.push({ row, num, bar, btns });
      box.append(row);
    });
    const tools = document.createElement('div');
    tools.className = 'ht-tools';
    const mk = (text, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn secondary small'; // 種類を付ける（2026-11-17 見た目の点検。種類の無い btn は .board button に負けて枠も地も出なかった）
      b.textContent = text;
      b.disabled = !can();
      tapUp(b, () => { if (can()) { fn(); paintNow(); } });
      return b;
    };
    tools.append(
      s.pool ? mk('1回分を均等に', () => evenSpend(cap, s.total - s.r).forEach((v, f) => { draft[f] = v; })) : mk('20人ずつ', () => draft.fill(TROOPS / FIELDS)),
      mk('はじめから', () => draft.fill(0)),
    );
    tapUp(go, () => {
      if (!can() || go.dataset.sent || !okPick(s, me, draft)) return;
      if (s.kessen && !okField(dblNow())) return;
      go.dataset.sent = box.dataset.sent = '1';
      go.disabled = true;
      o.onMove({ t: 'pick', r: s.r, a: draft.slice(), ...(s.kessen ? { d: dblNow() } : {}) });
    });
    wrap.append(left, box);
    if (mine === null && me !== null) wrap.append(tools);
    wrap.append(go);
    paintNow = paint;
    paint();
    const note = document.createElement('p');
    note.className = 'cc-log';
    if (me === null) note.textContent = '観戦中';
    else if (mine !== null) note.textContent = 'ほかの人が決めるのを待っています…';
    else note.textContent = (s.pool ? '時間内に決めないと、のこりを残りの回の数で割った人数を\u200B均等に配ったことになります' : '時間内に決めないと、20人ずつ配ったことになります')
      + (s.kessen ? '（決戦場はいちばん点の高い戦場）' : '');
    wrap.append(note);
    if (todo) timeUp(box, note, LIMIT - since(key), () => { [go, ...tools.children].forEach((b) => { b.disabled = true; }); });
    if (s.log.length) {
      const prev = document.createElement('details');
      prev.className = 'ht-prev';
      prev.open = prevOpen;
      prev.ontoggle = () => { prevOpen = prev.open; };
      const sum = document.createElement('summary');
      sum.textContent = `前の回（${s.r}回目）の配り方`;
      prev.append(sum, this.table(s.log[s.log.length - 1], me, o, false));
      wrap.append(prev);
    }
  },

  // 1回ぶんの表: 戦場ごとの点と、席ごとの人数。取った人のマスに印
  table(x, me, o, big, kx = false) {
    const t = document.createElement('table');
    t.className = 'ht-table' + (big ? ' big' : '');
    const head = document.createElement('tr');
    head.innerHTML = '<th></th>' + x.values.map((v, f) => `<th><span class="ht-tn">${FIELD_NAMES[f]}</span><span class="ht-tv">${v}点${x.bonus?.[f] ? `<small class="ht-carry" title="前の回から持ち越した点">+${x.bonus[f]}</small>` : ''}</span></th>`).join('') + '<th>点</th>' + (x.left ? '<th>のこり</th>' : '');
    t.append(head);
    x.picks.forEach((a, p) => {
      const tr = document.createElement('tr');
      if (p === me) tr.className = 'me';
      const th = document.createElement('th');
      th.textContent = (p === me ? 'あなた' : o.names[p]) + (x.late[p] ? '⏰' : '');
      tr.append(th);
      a.forEach((v, f) => {
        const td = document.createElement('td');
        td.textContent = String(v);
        const ev = effOf(x.picks, x.dbl ?? null, p, f); // 決戦場なら2倍に数えた数
        if (x.dbl?.[p] === f) { // 決戦場: ⚔ と「×2」を添える
          td.classList.add('dbl');
          td.title = `決戦場（${ev}人と数える）`;
          if (kx) {
            // 2倍になる瞬間: 数は ::after に出す（読み上げ用に aria-label）。もとの数は下に小さく「25×2」
            td.textContent = '';
            td.insertAdjacentHTML('beforeend', `<i class="ht-kchip" aria-hidden="true">⚔</i><span class="ht-dn" style="--from:${v};--to:${ev}" aria-label="${ev}"></span><small class="ht-x2b">${v}×2</small>`);
          } else {
            td.insertAdjacentHTML('afterbegin', '<i class="ht-kchip" aria-hidden="true">⚔</i>');
            td.insertAdjacentHTML('beforeend', '<small class="ht-x2">×2</small>');
          }
        }
        if (kx) td.style.setProperty('--wi', f); // 取った人の色を戦場の順に少しずつずらして付ける
        if (x.owner[f] === p) td.classList.add('win');
        else if (x.owner[f] === null && ev > 0 && ev === Math.max(...x.picks.map((_, q) => effOf(x.picks, x.dbl ?? null, q, f)))) td.classList.add('tie');
        tr.append(td);
      });
      const pt = document.createElement('td');
      pt.className = 'ht-pt';
      pt.textContent = '+' + x.pts[p];
      tr.append(pt);
      if (x.left) { const lf = document.createElement('td'); lf.className = 'ht-pt'; lf.textContent = String(x.left[p]); tr.append(lf); }
      t.append(tr);
    });
    const box = document.createElement('div');
    box.className = 'ht-tbox';
    box.append(t);
    if (x.late.some(Boolean)) {
      const n = document.createElement('div');
      n.className = 'kj-sub';
      n.textContent = x.left ? '⏰ = 時間内に決めず、のこりを均等に配った' : '⏰ = 時間内に決めず、20人ずつ配った';
      box.append(n);
    }
    if (x.carry?.some((v) => v > 0)) {
      const n = document.createElement('div');
      n.className = 'kj-sub ht-carry-note' + (big ? ' flip-after' : ''); // 表が返ってから出す（返る前に見えると結果が分かる。2026-11-19 Codex の点検）
      n.textContent = '次の回へ持ち越し: ' + x.carry.map((v, f) => (v ? `${FIELD_NAMES[f]} +${v}点` : '')).filter(Boolean).join('・');
      box.append(n);
    }
    return box;
  },

  review(s, me, o) {
    const box = document.createElement('details');
    box.className = 'kj-review mk-review';
    box.open = true;
    const sum = document.createElement('summary');
    sum.textContent = `📝 ふりかえり（全${s.log.length}回）`;
    box.append(sum);
    s.log.forEach((x, r) => {
      const h = document.createElement('div');
      h.className = 'ht-rv';
      h.textContent = `${r + 1}回目`;
      box.append(h, this.table(x, me, o, false));
    });
    return box;
  },
};
