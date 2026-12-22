// ニアピンクイズ。数で答える問題（高さ・長さ・年・数など）を出し、答えに一番近い人が点。2〜10人・足りない分は CPU（弱め）。
// 2026-11-06 本人の決定（Claude が出した案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認）:
//   - 答えは数字のボタン（0〜9）で打つ（PC はキーボードでも）。
//   - 点は近い順に 3・2・1点、答えとぴったり同じならさらに +2点。同じ近さの人どうしは先に答えた人を上にする。
//   - 答えを見せるときは、数の目盛りの上に全員の答えと正解を並べる。
//   - 問題は Claude が書く（nearpin-data.js。100問ほど）。誤りに気づいたら本人が知らせる。10問。
// Claude の判断:
//   - 全員が答えられる（早い者勝ちではない）。答えは1問に1回だけ。答える時間は20秒。全員が答えたら1.5秒で締め切る。答えを見せる間は6秒。
//   - 4番目より遠い人は0点（ぴったりなら +2点だけはもらえる）。近さも速さも同じ人どうしは同じ順位で、同じ点。
//   - 打てるのは7桁まで（1から10までをかけた 3628800 が入るように）。
//   - 目盛りは、正解と全員の答えのいちばん小さい数からいちばん大きい数まで（同じなら正解の前後）。名前の札は重ならないよう段を分ける。
//   - CPU は4〜14秒で答える。年の問題は正解から最大140年ずれ、12以下の答えは最大3ずれ、ほかは正解の半分〜2倍くらいを、上から2桁の切りのよい数にする。
//   - 詳細設定「問題の数」（2026-11-06 の36回目の案。鍵は rounds）: 10問（最初）・15問・20問。おまかせでは抽選しない（main.js の KEEP_KEYS の rounds）。
//   - 詳細設定「順番に答える」（2026-12-09 の57回目の案。本人が選んだ。鍵は seq。なし（最初）・あり）: 1人ずつ順番に答え、前の人の答えが見える。同じ数は言えない。
//     答える順は1問ごとに1つずつ回す（第1問は席0 から）。分かれ目は Claude の判断:
//     - 1人の持ち時間は 15秒（SEQ_LIMIT）。過ぎたらその人は答えなかったことにして次の人へ（ホストの手 'pass'）。全員の番が済んだら 1.5秒で締め切る。
//     - 点は今までと同じ数え方。同じ近さの人どうしは、先に答えた人（答えた順）を上にする（答えが見えるので、あとの人が速さで並ばないように）。
//     - ありのときだけ局面に seq・turnN（その問題で済んだ番の数）を持ち、答えに i（何番目の番か）を足す。いまの番の人は (q + turnN) % n。
//     - 答えの ms は、その人の番が自分の画面に出てから答えるまで。目盛りは正解が分かるので、答えている間は答えた順の札だけ並べる。
//     - CPU は番が来てから 1.5〜4秒で答える。3割ほどは、前の人の答えのうち自分の見当にいちばん近いものの「すぐ上・すぐ下」に割り込む（見当の向きへ1つだけずらす）。
//   - 順番に答えるの「答えの数の線」（2026-12-09 の UI・UX の29回目。本人の答え「おすすめの6つを作る」の1つ。.claude/rules/quick-games.md）: 答えている間、答えた順の札の下に、
//     答えを小さい順に並べた数の線を出す（正解は出さない）。分かれ目は Claude の判断（2026-12-10）:
//     - 札は数の大きさでなく小さい順の順位で、線の左から右へ同じ間をあけて並べる（数の差で寄せると、近い答えの札が重なって読めないため。左の端に「小」、右の端に「大」）。
//     - 新しい答えが入ると、前の札は前の位置から新しい位置へ 0.35秒で動き（押し広がる）、入った札はふくらんで出る。動きを減らす設定の端末では動かさない（style.css の .nq-sm）。
//     - 札が4つを超えたら上下2段、7つを超えたら3段に互い違いに置く（SEQ_ONE_ROW・SEQ_TWO_ROWS）。札の幅は 80px まで（長い名前は…で切る）。
//       2段では10人が7桁の数を答えたとき、幅390の画面で隣の札に 24px 重なって数が隠れた（2026-12-22 に撮って見つけた。幅360まで重ならないのを確かめた）。札には答えの数と名前（自分は「あなた」）。
//     - 前の位置は問題ごとにこの端末で覚える（seqPos）。局面には何も足さない（見た目だけ）。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next … → end（フラッシュ暗算と同じ）
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'ans', q: 何問目（0 から）, v: 答え, ms: 問題が出てから答えるまで }
//   q が今の問題と同じで、その人がまだ答えていないときだけ受け付けるので、同じ手が2回届いても2回目は反則になる。

import { mulberry32, shuffle, esc } from './util.js';
import { since, scoreChips, leaders, winnersText, timeBar, fitInView, secText, SEAT_COLORS } from './party.js';
import { NEARPIN } from './nearpin-data.js';

export const ROUNDS = 10;
const ROUND_CHOICES = [[10, '10問'], [15, '15問'], [20, '20問']];
const roundsOf = (r) => (ROUND_CHOICES.some(([v]) => v === Number(r.rounds)) ? Number(r.rounds) : ROUNDS);
const LIMIT = 20000;
const READY_MS = 3000;
const SHOWN_MS = 6000;
const GRACE_MS = 1500;
const MAXLEN = 7;
const PTS = [3, 2, 1];
export const EXACT_BONUS = 2;

export const SEQ_LIMIT = 15000; // 順番に答える: 1人の持ち時間

const qKey = (s, q = s.q) => `nearpin:${s.seed}:${q}`;
const tKey = (s) => `${qKey(s)}:t${s.turnN}`; // 順番に答える: その番が画面に出てからの時間
const clone = (s) => ({ ...s, scores: s.scores.slice(), ans: s.ans.slice() });
// 順番に答える: いま答える人（答えている間だけ。全員の番が済んだら null）
export const seqCur = (s) => (s.seq && s.phase === 'open' && s.turnN < s.n ? (s.q + s.turnN) % s.n : null);
// 点を数えるときの答え（順番では、同じ近さを答えた順で並べる）
const ranked = (s) => (s.seq ? s.ans.map((a) => a && { v: a.v, ms: a.i }) : s.ans);
const fmt = (v) => Number(v).toLocaleString('ja-JP');
const unitOf = (i) => NEARPIN[i][2];
const withUnit = (v, i) => fmt(v) + (unitOf(i) ? ' ' + unitOf(i) : '');

// 1問ぶんの点。ans[p] = { v, ms } | null。近い順（同じ近さは速い順）に 3・2・1点、ぴったりなら +2点
export function nearPoints(ans, right) {
  return ans.map((a) => {
    if (!a) return 0;
    const d = Math.abs(a.v - right);
    const rank = ans.filter((b) => b && (Math.abs(b.v - right) < d || (Math.abs(b.v - right) === d && b.ms < a.ms))).length;
    return (PTS[rank] ?? 0) + (d === 0 ? EXACT_BONUS : 0);
  });
}
// いちばん近かった人たち（近さも速さも同じなら全員）
export function closestOf(ans, right) {
  const got = ans.map((a, p) => (a ? { p, d: Math.abs(a.v - right), ms: a.ms } : null)).filter(Boolean);
  if (!got.length) return [];
  const best = got.reduce((x, y) => (y.d < x.d || (y.d === x.d && y.ms < x.ms) ? y : x));
  return got.filter((x) => x.d === best.d && x.ms === best.ms).map((x) => x.p);
}

let fitKey = null; // 画面の下へ送ったのはどの問題か
let keyHandler = null;
let keysHooked = false;
const typed = new Map(); // 打ちかけの答え（描き直しで消えないように）
const cpuPlan = new Map();
const seqPos = new Map(); // 順番に答える: 数の線の札の位置（問題の鍵 → 席 → { at, top }）。描き直しで札を前の位置から動かすため
const SEQ_ONE_ROW = 4; // 数の線の札がこの数までは1段、超えたら上下2段に互い違い
const SEQ_TWO_ROWS = 7; // これも超えたら3段

// CPU の答え（right の近くの切りのよい数）
function cpuGuess(i) {
  const [, right, unit] = NEARPIN[i];
  const r = Math.random;
  if (r() < 0.06) return right;
  let v;
  if (unit === '年') v = right + (r() * 2 - 1) * (10 + r() * 130);
  else if (right <= 12) v = right + Math.round((r() * 2 - 1) * 3);
  else v = right * Math.exp((r() + r() + r() - 1.5) * 0.7);
  v = Math.max(0, Math.round(v));
  if (unit !== '年' && v >= 100) { const k = 10 ** (Math.floor(Math.log10(v)) - 1); v = Math.round(v / k) * k; }
  return Math.min(v, 10 ** MAXLEN - 1);
}

// 順番に答える: CPU の答え。見当 g のまま答えるか、3割ほどは前の人の答えのすぐ上・すぐ下に割り込む。言われた数は避ける
export function cpuSeqGuess(i, ans) {
  const said = ans.filter(Boolean).map((a) => a.v);
  let v = cpuGuess(i);
  if (said.length && Math.random() < 0.3) {
    const near = said.reduce((x, y) => (Math.abs(y - v) < Math.abs(x - v) ? y : x));
    v = near + (v >= near ? 1 : -1);
  }
  v = Math.max(0, Math.min(v, 10 ** MAXLEN - 1));
  for (let d = 0; said.includes(v); d++) v = Math.max(0, Math.min(10 ** MAXLEN - 1, v + (d % 2 ? -d : d))); // 言われた数ならとなりへ（上限の桁を超えない。2026-12-15 の Codex の点検。超えると apply が弾き、CPU がその番を時間切れにした）
  return v;
}

export default {
  id: 'nearpin',
  name: 'ニアピンクイズ',
  icon: '📏',
  desc: '「富士山の高さは何m？」数で答えて、いちばん近い人が点',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'rounds', label: '問題の数', desc: '1回の対局で出る問題の数', def: 10, choices: ROUND_CHOICES },
    { key: 'seq', label: '順番に答える', desc: 'ありなら、1人ずつ順番に答え、前の人の答えが見える。同じ数は言えない。答える順は1問ごとに回る（1人15秒）', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const qs = shuffle([...NEARPIN.keys()], mulberry32(seed)).slice(0, roundsOf(rules));
    const s = { n, seed, qs, q: -1, phase: 'ready', ans: Array(n).fill(null), scores: Array(n).fill(0), last: null, log: [], step: 0 };
    if (rules.seq === 'on') Object.assign(s, { seq: true, turnN: 0 }); // なしでは局面の形を前と同じにする
    return s;
  },

  turn(s) { return seqCur(s); }, // 順番に答える の答える番だけ（いっせいのときはいつも null）
  turnHead(s) { return `第${s.q + 1}問 / ${s.qs.length}`; },
  canAct(s, p) { return s.phase === 'open' && (!s.seq || seqCur(s) === p); },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  sound(a, b, m, me) {
    if (m.p === -1) {
      if (m.t === 'next') return b.phase === 'end' ? null : 'question';
      if (m.t === 'pass') return me >= 0 && seqCur(b) === me ? 'turn' : null;
      return me >= 0 && b.last?.pts[me] > 0 ? 'correct' : null;
    }
    if (b.seq) return me >= 0 && seqCur(b) === me ? 'turn' : 'pop'; // 順番では、ほかの人の答えも見えるので鳴らす。次が自分なら番の音
    return m.p === me ? 'pop' : null; // ほかの人が答えた音は鳴らさない
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    return `第${s.q + 1}問 / ${s.qs.length}`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open' && s.seq) {
      // 順番に答える: 持ち時間が過ぎたら次の人へ。全員の番が済んだら締め切る
      if (s.turnN >= s.n) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      return { key: `seq${s.q}:${s.turnN}`, ms: SEQ_LIMIT + GRACE_MS, move: { t: 'pass', q: s.q, i: s.turnN } };
    }
    if (s.phase === 'open') {
      if (s.ans.every((a) => a !== null)) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'open' + s.q, ms: LIMIT + GRACE_MS, move: { t: 'close' } };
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
        if (s.q + 1 >= s.qs.length) { s.phase = 'end'; return s; }
        s.q += 1;
        s.phase = 'open';
        s.ans = Array(s.n).fill(null);
        if (s.seq) s.turnN = 0;
        return s;
      }
      if (m.t === 'pass' && s0.seq && s0.phase === 'open' && m.q === s0.q && m.i === s0.turnN && s0.turnN < s0.n) {
        // 順番に答える: 持ち時間が過ぎた人は答えなかったことにして次の人へ
        const s = clone(s0);
        s.step += 1;
        s.turnN += 1;
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const right = NEARPIN[s.qs[s.q]][1];
        const pts = nearPoints(ranked(s), right);
        pts.forEach((v, p) => { s.scores[p] += v; });
        const near = closestOf(ranked(s), right);
        s.last = { pts, near };
        s.log = [...s0.log, { ans: s.ans.slice(), pts, near }];
        return s;
      }
      return null;
    }
    if (m.t !== 'ans' || s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || s0.ans[m.p] !== null) return null;
    if (!Number.isInteger(m.v) || m.v < 0 || m.v >= 10 ** MAXLEN) return null;
    if (typeof m.ms !== 'number' || !(m.ms >= 0) || m.ms > (s0.seq ? SEQ_LIMIT : LIMIT) + 300) return null;
    if (s0.seq && (seqCur(s0) !== m.p || s0.ans.some((a) => a && a.v === m.v))) return null; // 順番に答える: 番の人だけ・言われた数は言えない
    const s = clone(s0);
    s.step += 1;
    s.ans[m.p] = { v: m.v, ms: Math.round(m.ms) };
    if (s.seq) { s.ans[m.p].i = s.turnN; s.turnN += 1; }
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' ? 200 : 500; },
  cpu(s, p) {
    if (s.phase !== 'open' || s.ans[p] !== null) return null;
    if (s.seq) {
      // 順番に答える: 番が来てから 1.5〜4秒
      if (seqCur(s) !== p) return null;
      const key = tKey(s) + ':' + p;
      let plan = cpuPlan.get(key);
      if (!plan) {
        plan = { at: 1500 + Math.random() * 2500, v: cpuSeqGuess(s.qs[s.q], s.ans) };
        cpuPlan.set(key, plan);
        if (cpuPlan.size > 300) cpuPlan.delete(cpuPlan.keys().next().value);
      }
      const t = since(tKey(s));
      return t >= plan.at && t < SEQ_LIMIT ? { t: 'ans', q: s.q, v: plan.v, ms: Math.round(t) } : null;
    }
    const key = qKey(s) + ':' + p;
    let plan = cpuPlan.get(key);
    if (!plan) {
      plan = { at: 4000 + Math.random() * 10000, v: cpuGuess(s.qs[s.q]) };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 300) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    const t = since(qKey(s));
    return t >= plan.at && t < LIMIT ? { t: 'ans', q: s.q, v: plan.v, ms: Math.round(t) } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const i = s.q >= 0 && s.q < s.qs.length ? s.qs[s.q] : null;
    const extra = (p) => {
      if (s.phase === 'open') return s.ans[p] !== null ? '<span class="pt-ok">✔</span>' : '';
      if (s.phase !== 'shown' || !s.last) return '';
      const a = s.ans[p];
      if (!a) return '<span class="pt-ng">―</span>';
      const pt = s.last.pts[p];
      return pt > 0 ? `<span class="pt-ok">${esc(fmt(a.v))} +${pt}</span>` : `<span class="pt-ng">${esc(fmt(a.v))}</span>`;
    };
    keyHandler = null;
    root.innerHTML = '';
    root.className = 'board kj nq';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    wrap.append(scoreChips(o, s.scores, { won, extra, steady: true }));
    root.append(wrap);
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    const card = document.createElement('div');
    card.className = 'kj-card';
    wrap.append(card);
    if (s.phase === 'ready') {
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">数で答える問題です。いちばん近い人が3点、ぴったりなら +2点・全${s.qs.length}問</div>`;
      return;
    }
    const [text, right, , note] = NEARPIN[i];
    const key = qKey(s);
    card.insertAdjacentHTML('beforeend', `<div class="nq-q">${esc(text)}</div>`);
    if (s.phase === 'shown') {
      card.insertAdjacentHTML('beforeend', `<div class="nq-right">答え <b>${esc(withUnit(right, i))}</b></div>` + (note ? `<div class="kj-sub">${esc(note)}</div>` : ''));
      wrap.append(this.line(s, me, o));
      const t = document.createElement('p');
      t.className = 'cc-log';
      const near = s.last.near.map((p) => (p === me ? 'あなた' : o.names[p]));
      t.textContent = near.length ? `いちばん近かったのは ${near.join('・')}` : 'だれも答えませんでした';
      wrap.append(t);
      return;
    }
    since(key);
    // 順番に答える: 時間はその番が画面に出てから数え、持ち時間は1人15秒
    const seq = !!s.seq;
    const cur = seqCur(s);
    const tkey = seq ? tKey(s) : key;
    const lim = seq ? SEQ_LIMIT : LIMIT;
    since(tkey);
    const said = seq ? s.ans.filter(Boolean).map((a) => a.v) : [];
    const mine = me !== null ? s.ans[me] : null;
    const tk = key + ':' + me;
    const big = document.createElement('div');
    big.className = 'nq-big';
    card.append(big);
    if (!seq || cur !== null) card.append(timeBar(tkey, lim, { secs: true }));
    const dupNote = document.createElement('div');
    dupNote.className = 'kj-sub nq-dup';
    if (seq) { card.append(dupNote); wrap.append(this.order(s, me, o), this.seqLine(s, me, o)); }
    const pad = document.createElement('div');
    pad.className = 'az-pad';
    const canNow = () => me !== null && o.canMove && mine === null && (!seq || cur === me) && since(tkey) < lim;
    const show = () => {
      const v = mine ? String(mine.v) : typed.get(tk) || '';
      const dup = !mine && v !== '' && said.includes(Number(v)); // 順番に答える: もう言われた数
      big.innerHTML = v ? `${esc(fmt(v))}<small>${esc(unitOf(i))}</small>` : `？<small>${esc(unitOf(i))}</small>`;
      big.classList.toggle('ask', !v);
      big.classList.toggle('dup', dup);
      dupNote.textContent = dup ? 'その数はもう言われています' : '';
      pad.querySelectorAll('button').forEach((b) => { b.disabled = !canNow() || (dup && b.classList.contains('ok')); });
    };
    const send = () => {
      const t = typed.get(tk);
      if (!canNow() || !t || pad.dataset.sent || said.includes(Number(t))) return;
      pad.dataset.sent = '1';
      pad.querySelectorAll('button').forEach((b) => { b.disabled = true; });
      o.onMove({ t: 'ans', q: s.q, v: Number(t), ms: Math.round(since(tkey)) });
    };
    const press = (k) => {
      if (!canNow() || pad.dataset.sent) return;
      const t = typed.get(tk) || '';
      if (k === 'del') typed.set(tk, t.slice(0, -1));
      else if (k === 'ok') { send(); return; }
      else if (t.length < MAXLEN) typed.set(tk, t === '0' ? k : t + k);
      if (typed.size > 100) typed.delete(typed.keys().next().value);
      show();
    };
    for (const k of ['7', '8', '9', '4', '5', '6', '1', '2', '3', 'del', '0', 'ok']) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'az-key' + (k === 'ok' ? ' ok' : k === 'del' ? ' del' : '');
      b.textContent = k === 'ok' ? '答える' : k === 'del' ? '⌫' : k;
      // 指が触れた瞬間に押したことにし、click はキーボードで押したとき（detail が 0）だけ使う（フラッシュ暗算と同じ。両方で数えると1回で2つ入る）
      b.onpointerdown = (e) => { if (e.button !== 0) return; e.preventDefault(); press(k); };
      b.onclick = (e) => { e.preventDefault(); if (e.detail === 0) press(k); };
      pad.append(b);
    }
    if (me !== null && mine === null) {
      keyHandler = (e) => {
        if (!pad.isConnected) return;
        if (e.key >= '0' && e.key <= '9') press(e.key);
        else if (e.key === 'Backspace') press('del');
        else if (e.key === 'Enter') press('ok');
        else return;
        e.preventDefault();
      };
      // 読み込んだときでなく最初に描くときに1回だけ付ける（tools/test-logic.mjs は Node で読むので window が無い）
      if (!keysHooked) {
        keysHooked = true;
        window.addEventListener('keydown', (e) => {
          if (!keyHandler || e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select')) return;
          keyHandler(e);
        });
      }
    }
    show();
    wrap.append(pad);
    if (me !== null && fitKey !== tkey) { fitKey = tkey; fitInView(card, pad); } // 低い画面でも「答える」まで見えるように（1問に1回だけ）
    const msg = document.createElement('p');
    msg.className = 'cc-log';
    if (me === null) msg.textContent = '観戦中';
    else if (mine) msg.textContent = `✔ 答えました（${secText(mine.ms)}）。ほかの人を待っています`;
    else if (seq && cur === null) msg.textContent = 'みんなの番が終わりました';
    else if (seq && cur !== me) msg.textContent = `${o.names[cur] ?? ''}が答えています…`;
    else if (seq) msg.textContent = '前の人の答えを見て、数字を打って「答える」（同じ数は言えません）';
    else msg.textContent = '数字を打って「答える」（答えられるのは1回だけ）';
    wrap.append(msg);
    if (canNow()) {
      setTimeout(() => {
        if (!pad.isConnected || pad.dataset.sent) return;
        pad.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        msg.textContent = '時間切れ！';
      }, Math.max(0, lim - since(tkey)));
    }
  },

  // 順番に答える: 答える順の札（答えた人は答えの数、いまの番は「考え中」、時間切れは「―」）
  order(s, me, o) {
    const box = document.createElement('div');
    box.className = 'nq-order';
    for (let k = 0; k < s.n; k++) {
      const p = (s.q + k) % s.n;
      const a = s.ans[p];
      const it = document.createElement('div');
      it.className = 'nq-oi' + (k === s.turnN ? ' now' : '') + (p === me ? ' me' : '');
      it.style.setProperty('--c', SEAT_COLORS[p % SEAT_COLORS.length]);
      const name = document.createElement('span');
      name.textContent = `${k + 1}. ${p === me ? 'あなた' : o.names[p] ?? ''}`;
      const val = document.createElement('b');
      val.textContent = a ? fmt(a.v) : k === s.turnN ? '考え中…' : k < s.turnN ? '―' : '';
      it.append(name, val);
      box.append(it);
    }
    return box;
  },

  // 順番に答える: 答えている間の数の線（ファイルの先頭の「答えの数の線」）。正解は出さない
  seqLine(s, me, o) {
    const key = qKey(s);
    const prev = seqPos.get(key) || null; // 前に描いたときの札の位置（席 → 左からの %）。無ければこの問題で初めて描く
    const got = s.ans.map((a, p) => (a ? { p, v: a.v } : null)).filter(Boolean).sort((a, b) => a.v - b.v || a.p - b.p);
    const m = got.length;
    const rows = m > SEQ_TWO_ROWS ? 3 : m > SEQ_ONE_ROW ? 2 : 1; // 多いときは札を2段・3段に互い違いに置く
    const edge = rows > 1 ? 0 : 4; // 左右の端のあき（%）
    const box = document.createElement('div');
    box.className = 'nq-sl';
    const marks = document.createElement('div');
    marks.className = 'nq-sl-marks' + (rows > 1 ? ' many' : '');
    marks.style.setProperty('--rows', rows);
    const axis = document.createElement('div');
    axis.className = 'nq-sl-axis';
    axis.innerHTML = '<span class="nq-sl-end l">小</span><span class="nq-sl-end r">大</span>';
    const now = new Map();
    const moves = [];
    got.forEach((x, k) => {
      const at = m === 1 ? 50 : edge + ((100 - 2 * edge) * k) / (m - 1);
      const top = k % rows;
      now.set(x.p, { at, top });
      const was = prev?.get(x.p);
      const c = SEAT_COLORS[x.p % SEAT_COLORS.length];
      const chip = document.createElement('div');
      chip.className = 'nq-sm' + (x.p === me ? ' me' : '') + (prev && !was ? ' new' : '');
      chip.style.setProperty('--c', c);
      const name = document.createElement('span');
      name.textContent = x.p === me ? 'あなた' : o.names[x.p] ?? '';
      const val = document.createElement('b');
      val.textContent = fmt(x.v);
      chip.append(val, name);
      const dot = document.createElement('i');
      dot.className = 'nq-sd' + (prev && !was ? ' new' : '');
      dot.style.setProperty('--c', c);
      const place = (pos) => {
        chip.style.left = pos.at + '%';
        chip.style.transform = `translateX(-${pos.at}%)`;
        chip.style.top = `calc(var(--row) * ${pos.top})`;
        dot.style.left = pos.at + '%';
      };
      // 前の位置から今の位置へ動かす（新しい答えが入ると、まわりの札が押し広がる）
      if (was && (was.at !== at || was.top !== top)) { place(was); moves.push(() => place({ at, top })); } else place({ at, top });
      marks.append(chip);
      axis.append(dot);
    });
    seqPos.set(key, now);
    if (seqPos.size > 50) seqPos.delete(seqPos.keys().next().value);
    if (moves.length) {
      // 画面に入ってから位置を変えると transition で動く。画面が隠れて requestAnimationFrame が止まっていても setTimeout で今の位置へ
      let done = false;
      const go = () => { if (!done) { done = true; moves.forEach((f) => f()); } };
      requestAnimationFrame(() => requestAnimationFrame(go));
      setTimeout(go, 80);
    }
    box.append(marks, axis);
    return box;
  },

  // 数の目盛り: 正解と全員の答えを並べる
  line(s, me, o) {
    const i = s.qs[s.q];
    const right = NEARPIN[i][1];
    const got = s.ans.map((a, p) => (a ? { p, v: a.v } : null)).filter(Boolean);
    const vals = [right, ...got.map((x) => x.v)];
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (lo === hi) { const d = Math.max(1, Math.round(Math.abs(right) * 0.1)); lo = Math.max(0, right - d); hi = right + d; }
    const pct = (v) => 4 + (92 * (v - lo)) / (hi - lo);
    const box = document.createElement('div');
    box.className = 'nq-line';
    const axis = document.createElement('div');
    axis.className = 'nq-axis';
    axis.innerHTML = `<span class="nq-end l">${esc(fmt(lo))}</span><span class="nq-end r">${esc(fmt(hi))}</span>`;
    const star = document.createElement('div');
    star.className = 'nq-star';
    star.style.left = pct(right) + '%';
    star.style.setProperty('--t', `-${pct(right)}%`);
    star.innerHTML = `<span>★ ${esc(fmt(right))}</span>`;
    axis.append(star);
    box.append(axis);
    // 名前の札: 左から順に、前の札と近すぎない段へ置く
    const rows = [];
    const marks = document.createElement('div');
    marks.className = 'nq-marks';
    got.sort((a, b) => a.v - b.v || a.p - b.p).forEach((x) => {
      const at = pct(x.v);
      let row = rows.findIndex((last) => at - last >= 24);
      if (row < 0) { rows.push(at); row = rows.length - 1; } else rows[row] = at;
      const m = document.createElement('div');
      m.className = 'nq-mark' + (x.p === me ? ' me' : '') + (s.last.near.includes(x.p) ? ' near' : '');
      m.style.left = at + '%';
      m.style.top = row * 2.6 + 'rem';
      m.style.setProperty('--t', `-${at}%`);
      m.style.setProperty('--c', SEAT_COLORS[x.p % SEAT_COLORS.length]);
      const name = document.createElement('span');
      name.className = 'nq-name';
      name.textContent = x.p === me ? 'あなた' : o.names[x.p];
      const val = document.createElement('b');
      val.textContent = fmt(x.v);
      m.append(name, val);
      marks.append(m);
      // 目盛りの上の点
      const dot = document.createElement('i');
      dot.className = 'nq-dot';
      dot.style.left = at + '%';
      dot.style.setProperty('--c', SEAT_COLORS[x.p % SEAT_COLORS.length]);
      axis.append(dot);
    });
    marks.style.height = Math.max(1, rows.length) * 2.6 + 'rem';
    box.append(marks);
    return box;
  },

  review(s, me, o) {
    const box = document.createElement('details');
    box.className = 'kj-review mk-review';
    box.open = true;
    const smy = document.createElement('summary');
    smy.textContent = `📝 ふりかえり（全${s.log.length}問）`;
    const list = document.createElement('ol');
    s.log.forEach((x, q) => {
      const i = s.qs[q];
      const li = document.createElement('li');
      const mine = me === null ? '' : x.ans[me] ? `${fmt(x.ans[me].v)}${x.pts[me] ? ` +${x.pts[me]}` : ''}` : '―';
      const near = x.near.map((p) => (p === me ? 'あなた' : o.names?.[p] ?? ''));
      li.innerHTML = `<span class="mk-rv-n">${q + 1}</span><span class="nq-rv">${esc(NEARPIN[i][0])} <b>${esc(withUnit(NEARPIN[i][1], i))}</b></span><span>${esc(mine)}</span>`;
      const who = document.createElement('span');
      who.className = 'mk-rv-who';
      who.textContent = near.length ? '🎯' + near.join('・') : '―';
      li.append(who);
      list.append(li);
    });
    box.append(smy, list);
    return box;
  },
};
