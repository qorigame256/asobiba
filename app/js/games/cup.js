// コップのどれ？ 玉を入れたコップが目の前でまざる。玉の入ったコップを当てる。2〜10人・足りない分は CPU。
// 2026-11-12 本人の決定（Claude が出した12の新しいゲームの案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認）:
//   - まざり終わったら全員が同時に1つ選ぶ。
//   - 点は 2026-11-14 本人の依頼（「早く選択した人の点を上げる」。形は推奨を承認）で、当てた人のうち速い順に 3点・2点・それ以降は1点にした（前は当てた人全員に1点）。
//     速さは各自の画面でまざり終わってから押すまで（ms。ほかの早押しと同じく、通信の遅れで不利にならないように）。同じ ms なら同じ点（make10.js の pointsOf）。
//   - 全部で5回。回が進むほど難しく（コップは3個から始めて最後は5個、まぜる速さも上げる）。
// 詳細設定（2026-11-12 の40回目の案。本人が選んだ。分かれ目は Claude の判断）:
//   - 「回数」3回・5回（最初）・8回（鍵は rounds）: 3回は ROUNDS の1・3・5回目、8回は LONG（同じく3個から5個へ、まぜる回数と速さを上げていく）。
//   - 「難しさ」やさしい・ふつう（最初）・むずかしい（鍵は level）: やさしいはコップを最大4個に、むずかしいは最初から5個（2026-11-14 から後半は6個で、まぜる回数と速さも上げる。planOf）にする。
//     むずかしいの上がり方は 2026-11-16 本人の依頼（「5回目までがとても簡単で、6回目が難しすぎる」）で、回数に関わらず同じ幅ずつ上げる形にした（HARD。数は Claude の判断）。
//   - 「はずれたら脱落」なし（最初）・あり（鍵は drop）: 外したか選ばなかった人はそこで脱落し、最後まで残った人の勝ち（点は今までどおり数える）。
//     残っている全員が外した回は、だれも脱落しない。残りが1人になったら（2人以上で始めたとき）その人の勝ちで終わる。○×クイズの脱落と同じ形。
//   - 3つとも最初の値のときの問題は前と全く同じ（makeRounds の乱数の使い方を変えていない）。
// Claude の判断:
//   - 回ごとのコップの数・入れ替えの回数・1回の入れ替えの長さは ROUNDS（5回のとき）。
//   - 最初にコップを持ち上げて玉を1秒見せ、下ろしてからまぜる。入れ替えは2つのコップが弧を描いて場所を交換する（1つが奥、1つが手前を通る）。
//   - 選べるのは自分の画面でまざり終わってから6秒。全員が選んだら0.7秒で締め切る。結果は全部のコップを持ち上げて2.5秒見せ、だれがどれを選んだかを並べる。
//   - ほかの人が選んだコップは結果まで見せない（まねできないように。札に ✔ だけ出す）。
//   - CPU はまざり終わって0.5〜1.7秒で選び、当たる割合は 1回目9割から最後は5割まで下げる（回数が違っても最初と最後は同じ。まちがえるときはほかのコップから1つ）。
//   - 玉の場所と入れ替えは種から作る（全員の端末で同じ動き）。動きは各自の画面で回が始まった時刻から計る。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next … → end
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'ans', q, c: 選んだ場所（左から 0〜）, ms: まざり終わってから押すまで }

import { mulberry32, keyForGame } from './util.js';
import { since, scoreChips, leaders, winnersText, SEAT_COLORS, cpuFrom, fitLand } from './party.js';
import { pointsOf } from './make10.js';

// 回ごとの難しさ: cups = コップの数、swaps = 入れ替えの回数、dur = 1回の入れ替えの長さ（ms）
// 2026-11-14 本人の依頼（「むずかしいでも簡単すぎる」。どこまで上げるかは「全部の難しさを上げる」を本人が選んだ）で、どの難しさも入れ替えを多く・速くした。
// 前の表（5回）は 3個5回560ms → 5個12回280ms。数は Claude の判断
export const ROUNDS = [
  { cups: 3, swaps: 7, dur: 420 },
  { cups: 4, swaps: 9, dur: 360 },
  { cups: 4, swaps: 11, dur: 300 },
  { cups: 5, swaps: 13, dur: 260 },
  { cups: 5, swaps: 16, dur: 220 },
];
// 8回のとき
const LONG = [
  { cups: 3, swaps: 6, dur: 460 },
  { cups: 3, swaps: 8, dur: 400 },
  { cups: 4, swaps: 9, dur: 360 },
  { cups: 4, swaps: 11, dur: 300 },
  { cups: 5, swaps: 12, dur: 270 },
  { cups: 5, swaps: 14, dur: 240 },
  { cups: 5, swaps: 16, dur: 220 },
  { cups: 5, swaps: 18, dur: 200 },
];
const ROUND_CHOICES = [[3, '3回'], [5, '5回'], [8, '8回']];
const LEVELS = [['mid', 'ふつう'], ['easy', 'やさしい（コップは4個まで）'], ['hard', 'むずかしい（5〜6個・速い）']];
// むずかしい（2026-11-16 から）: コップは前半5個・後半6個。入れ替えの回数と1回の長さは、1回目の値から最後の回の値まで同じ幅ずつ変える（回数が3・5・8のどれでも、始まりと終わりは同じ）。
// 前（2026-11-14）は ふつうの表の 1.4倍の回数・0.8倍の長さで、8回では 9回368ms から 26回160ms まで上がり、216ms（5回目）までは簡単すぎ、192ms（6回目）からは速すぎた
const HARD = { swaps: [13, 20], dur: [240, 200] };
// 詳細設定から回ごとの難しさの表を作る
export function planOf(rules = {}) {
  let plan = rules.rounds === 3 ? [ROUNDS[0], ROUNDS[2], ROUNDS[4]] : rules.rounds === 8 ? LONG : ROUNDS;
  if (rules.level === 'easy') plan = plan.map((r) => ({ ...r, cups: Math.min(r.cups, 4) }));
  if (rules.level === 'hard') {
    const at = ([a, b], i) => Math.round(a + ((b - a) * i) / Math.max(1, plan.length - 1));
    plan = plan.map((r, i) => ({ cups: i < plan.length / 2 ? 5 : 6, swaps: at(HARD.swaps, i), dur: at(HARD.dur, i) }));
  }
  return plan;
}
const cpuOk = (q, total) => (total <= 1 ? 0.9 : 0.9 - (0.4 * q) / (total - 1));
const LIFT = 350; // 持ち上げる・下ろす長さ
const HOLD = 1000; // 玉を見せる長さ
const GAP = 250; // 下ろしてからまぜ始めるまで
export const START = LIFT + HOLD + LIFT + GAP; // まぜ始める時刻
export const LIMIT = 6000; // まざり終わってから選べる時間
const READY_MS = 3000;
const SHOWN_MS = 2500;
const GRACE_MS = 700;
// 締め切りの余裕: ゲストの画面は回の始まりが通信の分だけ遅れ、答えも通信の分だけ遅れて届く。往復でこれより遅いと、自分の画面では間に合った答えが時間切れになる
// （0.8秒だった。2026-11-12 の Codex の点検。○×クイズは1秒・風船ふくらましは1.5秒）
const LATE_MS = 1500;

export const animMs = (x) => START + x.swaps.length * x.dur; // まざり終わる時刻

// 5回分の問題。ball = 玉の入ったコップ（最初の場所の番号）、swaps = 入れ替える2つの場所、ans = まざり終わったときの玉の場所
export function makeRounds(seed, plan = ROUNDS) {
  const rnd = mulberry32(seed);
  return plan.map((r) => {
    const ball = Math.floor(rnd() * r.cups);
    const swaps = [];
    for (let i = 0; i < r.swaps; i++) {
      let a;
      let b;
      do {
        a = Math.floor(rnd() * r.cups);
        b = Math.floor(rnd() * r.cups);
      } while (a === b || (swaps.length && sameSwap(swaps.at(-1), a, b)));
      swaps.push(a < b ? [a, b] : [b, a]);
    }
    const slot = slotsAfter(r.cups, swaps, swaps.length);
    return { cups: r.cups, dur: r.dur, ball, swaps, ans: slot[ball] };
  });
}
const sameSwap = (s, a, b) => (s[0] === a && s[1] === b) || (s[0] === b && s[1] === a);

// k 回入れ替えたあとの、コップごとの場所（slot[コップ] = 場所）
export function slotsAfter(cups, swaps, k) {
  const slot = [...Array(cups).keys()];
  for (let i = 0; i < k; i++) {
    const [a, b] = swaps[i];
    const ca = slot.indexOf(a);
    const cb = slot.indexOf(b);
    slot[ca] = b;
    slot[cb] = a;
  }
  return slot;
}

// 時刻 t（ms）のコップの見た目: pos[コップ] = { x: 場所（小数）, dy: 上下のずれ（-1〜1）}、lift = 持ち上げ（0〜1）
export function poseAt(x, t) {
  let lift = 0;
  if (t < LIFT) lift = t / LIFT;
  else if (t < LIFT + HOLD) lift = 1;
  else if (t < LIFT + HOLD + LIFT) lift = 1 - (t - LIFT - HOLD) / LIFT;
  const k = t < START ? 0 : Math.min(x.swaps.length, Math.floor((t - START) / x.dur));
  const slot = slotsAfter(x.cups, x.swaps, k);
  const pos = slot.map((s) => ({ x: s, dy: 0 }));
  if (t >= START && k < x.swaps.length) {
    const f = (t - START - k * x.dur) / x.dur;
    const e = 0.5 - 0.5 * Math.cos(Math.PI * f);
    const [a, b] = x.swaps[k];
    const ca = slot.indexOf(a);
    const cb = slot.indexOf(b);
    pos[ca] = { x: a + (b - a) * e, dy: -Math.sin(Math.PI * f) };
    pos[cb] = { x: b + (a - b) * e, dy: Math.sin(Math.PI * f) * 0.6 };
  }
  return { pos, lift };
}

const qKey = (s, q = s.q) => `cup:${s.seed}:${q}`;
const clone = (s) => ({ ...s, scores: s.scores.slice(), picks: s.picks.slice(), ms: s.ms.slice(), out: s.out.slice() });
const alive = (s, p) => s.out[p] === null;
const doneOf = (s, p) => !alive(s, p) || s.picks[p] !== null;
const cpuPlan = new Map();

// 結果（脱落ありの順位を含む。○×クイズと同じ形）
function finish(s) {
  if (!s.rules.drop) return { winners: leaders(s.scores), scores: s.scores };
  const all = [...Array(s.n).keys()];
  const live = all.filter((p) => alive(s, p));
  const top = live.length ? Math.max(...live.map((p) => s.scores[p])) : 0;
  const winners = live.filter((p) => s.scores[p] === top);
  // 強さ: 残った人は点で、脱落した人は脱落した回が後ろほど上
  const power = (p) => (alive(s, p) ? 1e6 + s.scores[p] : s.out[p]);
  const place = all.map((p) => 1 + all.filter((x) => power(x) > power(p)).length);
  return { winners, scores: s.scores, place };
}

export default {
  id: 'cup',
  name: 'コップのどれ？',
  icon: '🥤',
  desc: '玉の入ったコップがまざる。どのコップに入っているか当てよう',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'rounds', label: '回数', desc: '1回の対局で当てる回数（回が進むほどコップが増えて速くなる）', def: 5, choices: ROUND_CHOICES },
    { key: 'level', label: '難しさ', desc: 'コップの数と速さ。やさしいは4個まで、むずかしいは5〜6個で速い', def: 'mid', choices: LEVELS },
    { key: 'drop', label: 'はずれたら脱落', desc: '外したか選ばなかった人は脱落。最後まで残った人の勝ち（全員外した回はだれも脱落しない）', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { rounds: 5, level: 'mid', drop: false, ...rules };
    return { n, seed, rules: r, rs: makeRounds(seed, planOf(r)), q: -1, phase: 'ready', picks: Array(n).fill(null), ms: Array(n).fill(null), out: Array(n).fill(null), scores: Array(n).fill(0), last: null, log: [], step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'open' && (p === undefined || alive(s, p)); },
  result(s) { return s.phase === 'end' ? finish(s) : null; },
  sound(a, b, m, me) {
    if (m.p === -1) {
      if (m.t === 'next') return 'question';
      if (m.t === 'close' && me !== null && me >= 0 && me < b.n && alive(a, me)) return b.last?.ok[me] ? 'correct' : 'wrong';
      return null;
    }
    return m.p === me ? 'chip' : null; // ほかの人が選んだ音は鳴らさない（選んだことが分かるとせかされるため）
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    return `${s.q + 1}回目 / ${s.rs.length}`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open') {
      if ([...Array(s.n).keys()].every((p) => doneOf(s, p))) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'open' + s.q, ms: animMs(s.rs[s.q]) + LIMIT + LATE_MS, move: { t: 'close' } };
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
        const live = [...Array(s.n).keys()].filter((p) => alive(s, p)).length;
        if (s.q + 1 >= s.rs.length || (s.rules.drop && s.n >= 2 && live <= 1)) { s.phase = 'end'; return s; }
        s.q += 1;
        s.phase = 'open';
        s.picks = Array(s.n).fill(null);
        s.ms = Array(s.n).fill(null);
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const ans = s.rs[s.q].ans;
        const ok = s.picks.map((c) => c === ans);
        const pts = pointsOf(ok.map((v, p) => (v ? s.ms[p] : null)));
        pts.forEach((v, p) => { s.scores[p] += v; });
        const live = [...Array(s.n).keys()].filter((p) => alive(s, p));
        let dropped = [];
        if (s.rules.drop) {
          dropped = live.filter((p) => !ok[p]);
          if (dropped.length === live.length) dropped = []; // 全員外したら、だれも脱落しない
          for (const p of dropped) s.out[p] = s.q;
        }
        s.last = { ok, dropped, pts };
        s.log = [...s0.log, { picks: s.picks.slice(), ok, live: live.length }];
        return s;
      }
      return null;
    }
    if (m.t !== 'ans' || s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || doneOf(s0, m.p)) return null;
    if (!Number.isInteger(m.c) || m.c < 0 || m.c >= s0.rs[s0.q].cups) return null;
    if (typeof m.ms !== 'number' || !(m.ms >= 0) || m.ms > LIMIT + 300) return null;
    const s = clone(s0);
    s.step += 1;
    s.picks[m.p] = m.c;
    s.ms[m.p] = Math.round(m.ms);
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' ? 200 : 500; },
  cpu(s, p, rules, took, own) {
    if (s.phase !== 'open' || doneOf(s, p)) return null;
    const x = s.rs[s.q];
    const key = qKey(s) + ':' + p;
    let plan = cpuPlan.get(key);
    if (!plan) {
      const others = [...Array(x.cups).keys()].filter((c) => c !== x.ans);
      const ok = Math.random() < cpuOk(s.q, s.rs.length);
      plan = { at: animMs(x) + 500 + Math.random() * 1200, c: ok ? x.ans : others[Math.floor(Math.random() * others.length)] };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 300) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    const late = Math.max(0, cpuFrom(qKey(s), took) - animMs(x)); // まざり終わったあとに代わった分
    // 代わりの席は、代わった所から数え直した速さで答える。始めから CPU の席（own）は、ホストの読み込み直しでは予定の速さのまま（離れていた分を足すと、CPU だけが答えられずに脱落した）
    const ms = Math.round(plan.at - animMs(x) + (late && !own ? late + 1500 : 0));
    return since(qKey(s)) >= animMs(x) + ms + (own ? late : 0) && ms < LIMIT ? { t: 'ans', q: s.q, c: plan.c, ms } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const won = s.phase === 'end' ? finish(s).winners : [];
    const justOut = (p) => s.phase === 'shown' && s.last?.dropped?.includes(p);
    const extra = (p) => {
      if (!alive(s, p) && !justOut(p)) return '<span class="pt-ng">脱落</span>';
      if (s.phase === 'open') return doneOf(s, p) ? '<span class="pt-ok">✔</span>' : '';
      if (s.phase !== 'shown' || !s.last) return '';
      if (s.last.ok[p]) return `<span class="pt-ok">○ +${s.last.pts?.[p] ?? 1}</span>`;
      return `<span class="pt-ng">${s.picks[p] === null ? '―' : '×'}${justOut(p) ? ' 脱落' : ''}</span>`;
    };
    root.innerHTML = '';
    root.className = 'board cp';
    root.append(scoreChips(o, s.scores, { won, extra, steady: true }));
    if (s.phase === 'end') { root.append(this.review(s, me)); return; }
    const head = document.createElement('p');
    head.className = 'cp-head';
    root.append(head);
    if (s.phase === 'ready') {
      head.textContent = `よーい… 玉の入ったコップをよく見て当てよう（全${s.rs.length}回・当てた人に速い順で3・2・1点${s.rules.drop ? '・はずれたら脱落' : ''}）`;
      return;
    }
    const x = s.rs[s.q];
    const key = qKey(s);
    const total = animMs(x);
    head.textContent = `コップ${x.cups}個・${x.swaps.length}回まぜる`; // 何回目かは上の状態の欄（phaseText）に出ている

    const stage = document.createElement('div');
    stage.className = 'cp-stage';
    const ball = document.createElement('div');
    ball.className = 'cp-ball';
    stage.append(ball);
    const w = `min(84px, ${78 / x.cups}%)`;
    ball.style.width = `calc(${w} * .42)`;
    const cups = [...Array(x.cups).keys()].map((cup) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cp-cup';
      b.style.width = w;
      b.disabled = true;
      stage.append(b);
      return b;
    });
    const finalSlot = slotsAfter(x.cups, x.swaps, x.swaps.length);
    const ballCup = x.ball;
    const place = (t) => {
      const shown = s.phase === 'shown';
      const { pos, lift } = shown ? { pos: finalSlot.map((v) => ({ x: v, dy: 0 })), lift: 1 } : poseAt(x, t);
      cups.forEach((b, cup) => {
        const p = pos[cup];
        b.style.left = `${((p.x + 0.5) / x.cups) * 100}%`;
        b.style.transform = `translate(-50%, ${-lift * 70 + p.dy * 14}%) scale(${1 + p.dy * -0.06})`;
        b.style.zIndex = p.dy < 0 ? 1 : 3;
      });
      ball.style.left = `${((pos[ballCup].x + 0.5) / x.cups) * 100}%`;
      ball.style.opacity = lift > 0 ? 1 : 0;
    };
    const can = () => s.phase === 'open' && me !== null && o.canMove && !doneOf(s, me) && alive(s, me) && since(key) >= total && since(key) < total + LIMIT;
    const enable = () => {
      if (!stage.isConnected) return;
      place(total);
      const ok = can();
      cups.forEach((b) => { b.disabled = !ok; });
      note.textContent = noteText();
    };
    cups.forEach((b, cup) => {
      const c = finalSlot[cup];
      b.setAttribute('aria-label', `左から${c + 1}番目のコップ`);
      if (s.phase === 'shown') {
        if (c === x.ans) b.classList.add('ans');
        if (me !== null && s.picks[me] === c) b.classList.add('mine');
      } else if (me !== null && s.picks[me] === c) b.classList.add('mine');
      const hit = (e) => {
        if (!can() || b.dataset.sent) return;
        e.preventDefault();
        cups.forEach((y) => { y.disabled = true; y.dataset.sent = '1'; });
        b.classList.add('mine');
        o.onMove({ t: 'ans', q: s.q, c, ms: Math.max(0, Math.round(since(key) - total)) });
      };
      b.onpointerdown = hit; // 押した瞬間に選ぶ（指を離すまで待たない）
      b.onclick = (e) => { if (e.detail === 0) hit(e); }; // キーボードで押したときだけ
    });
    root.append(stage);

    // 結果: だれがどのコップを選んだか
    if (s.phase === 'shown') {
      const row = document.createElement('div');
      row.className = 'cp-picks';
      row.style.gridTemplateColumns = `repeat(${x.cups}, minmax(0, 1fr))`;
      for (let c = 0; c < x.cups; c++) {
        const col = document.createElement('div');
        col.className = 'cp-col' + (c === x.ans ? ' ans' : '');
        s.picks.forEach((v, p) => {
          if (v !== c) return;
          const tag = document.createElement('span');
          tag.className = 'cp-who';
          tag.style.borderColor = SEAT_COLORS[p % SEAT_COLORS.length];
          tag.textContent = p === me ? 'あなた' : o.names[p];
          // 選ぶまでの時間（2026-11-16 本人の依頼「他プレイヤーと自分のコップ選択時間を表示」）: まざり終わってから押すまで。点の速さと同じ数
          if (Number.isFinite(s.ms[p])) tag.append(Object.assign(document.createElement('small'), { className: 'cp-ms', textContent: `${(s.ms[p] / 1000).toFixed(2)}秒` }));
          col.append(tag);
        });
        row.append(col);
      }
      root.append(row);
      fitLand(`${key}:shown`, stage, row);
    }

    const note = document.createElement('p');
    note.className = 'cc-log';
    const noteText = () => {
      if (me === null) return '観戦中';
      if (!alive(s, me) && !justOut(me)) return '脱落しました。最後まで見守ろう';
      if (s.phase === 'shown') return s.last?.ok[me] ? `⭕ 当たり！ +${s.last.pts?.[me] ?? 1}点` : (s.picks[me] === null ? '時間切れ…' : '❌ はずれ…') + (justOut(me) ? ' 脱落' : '');
      if (doneOf(s, me)) return '選びました。みんなを待とう';
      const t = since(key);
      if (t < total) return '👀 よく見て…';
      if (t >= total + LIMIT) return '時間切れ…';
      return `玉はどのコップ？ 押して選ぼう${x.cups <= 9 ? `（PC は 1〜${x.cups} キーでも）` : ''}`;
    };
    note.textContent = noteText();
    root.append(note);
    if (s.phase === 'open') fitLand(key, head, root); // 横向きの低い画面では、答え合わせで名前が出る台の下まで先に見せておく（場所は style.css が空けている）

    // 動き: 各自の画面で回が始まった時刻から計る（描き直しても続きから動く）
    if (s.phase === 'shown') { place(0); return; }
    const t0 = since(key);
    setTimeout(enable, Math.max(0, total + LIMIT - t0 + 30)); // 選べる時間が終わったら押せない形と「時間切れ…」に（まざり終わったあとに描き直されたときも）
    if (t0 >= total) { enable(); return; }
    place(t0);
    const tick = () => {
      if (!stage.isConnected) return;
      const t = since(key);
      if (t >= total) { enable(); return; }
      place(t);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // 画面が隠れていて requestAnimationFrame がほとんど動かないときも、まざり終わったら選べるように
    setTimeout(enable, total - t0 + 30);
  },

  review(s, me) {
    const box = document.createElement('details');
    box.className = 'kj-review mk-review';
    box.open = true;
    const sum = document.createElement('summary');
    sum.textContent = `📝 ふりかえり（全${s.log.length}回）`;
    const list = document.createElement('ol');
    s.log.forEach((x, q) => {
      const r = s.rs[q];
      const li = document.createElement('li');
      const hits = x.ok.filter(Boolean).length;
      const mine = me === null ? '' : s.out[me] !== null && q > s.out[me] ? '―' : x.ok[me] ? '⭕' : '❌';
      li.innerHTML = `<span class="mk-rv-n">${q + 1}</span><span>コップ${r.cups}個・${r.swaps.length}回まぜる</span><span>${mine}</span><span class="mk-rv-who">当てた人 ${hits}/${x.live ?? s.n}</span>`;
      list.append(li);
    });
    box.append(sum, list);
    return box;
  },
};

// PC の数字キー（1〜コップの数）で選ぶ（対局の画面にコップが出ているときだけ）
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    if (!/^[1-9]$/.test(e.key)) return;
    if (e.target?.closest?.('input, textarea, select')) return;
    const cups = [...document.querySelectorAll('.board.cp .cp-cup')];
    if (!cups.length) return;
    const c = Number(e.key) - 1;
    const b = cups.find((y) => y.getAttribute('aria-label') === `左から${c + 1}番目のコップ`);
    if (!b || b.disabled || !keyForGame(e, b.closest('.board'))) return;
    e.preventDefault();
    b.onpointerdown?.(e);
  });
}
