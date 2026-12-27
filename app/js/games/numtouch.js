// 数字タッチ。ばらばらに並んだ数字を 1 から順に押し、早く押し終えた人ほど高い点。2〜10人・足りない分は CPU（弱め）。
// 2026-11-03 本人の決定（Claude が出した案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認）:
//   - 全員同じ並び。押しまちがえたら1秒押せない。
//   - 3回勝負。早く押し終えた順に 3点・2点・それ以降は1点（迷路早抜けと同じ）。
//   - 名前の札に、いま何番まで押したかを出す。
//   - 詳細設定「盤の大きさ」: 4×4・5×5（最初。1〜25）・6×6。
// Claude の判断:
//   - 制限時間は 4×4 40秒・5×5 60秒・6×6 90秒。最初に押し終えた人から15秒で締め切る（制限時間のほうが先なら制限時間で）。全員押し終えたら1.5秒。
//   - 送るのは押し終えた時間だけ（{ t: 'done', q, ms }）。1つあたり0.1秒より速いものは弾く。
//   - いま何番かは見た目だけなので手の一覧に入れず、押すたびに送りっぱなしにする（o.stream。0.15秒より短い間は1回にまとめる）。
//   - CPU の押す間は種から決める（1つあたり 4×4 0.95秒・5×5 1.05秒・6×6 1.15秒の 0.6〜1.4倍）。全員の端末で同じ計算をするので、CPU の進み具合もどの画面にも出せる。
//     制限時間に間に合わない回は押し終えない。
//   - 押しまちがえたら盤を少しゆらし、1秒のあいだ灰色にする（その間に押しても数えない）。
// 詳細設定「取り合い」（2026-12-09 の57回目の案。本人が選んだ。鍵は share。なし（最初）・あり）: 全員で1つの盤を使い、次の数を先に押した人のものになる。分かれ目は Claude の判断:
//   - 次の数はみんな同じ（1 から順）。だれかが取ったら次の数へ進む。取った数の多い人がその回の勝ちで、取った数がそのまま点（3回の合計）。
//   - だれのものかは、押した人のうち手の中の ms（各自の画面でその数が「つぎ」になってから押すまで）のいちばん小さい人（同じなら席の番号の小さい人）。届いた順で決めない
//     （流しそうめんの ownerOf と同じわけ）。局面の tk[数-1] に押した人を [席, ms] で全部覚える。次の数より先の数は押せない。
//     盤が出てからの時間で比べない: 取った人の画面には次の数がすぐ出て、ほかの人には通信の遅れのぶん遅れて出るので、取った人が次も取りやすくなっていた
//     （人が2人の部屋で、同じ速さで押し合うとゲストが16個とも取った。tools/probes/numtouch-share-two.mjs）。つぎになってから0.1秒より速い手は弾く。
//   - 取った数は盤の上でその人の席の色になる。押しまちがい（次でもなく、まだだれも取っていない数）は今までどおり1秒押せない。
//   - 全部の数が取られたら 1.5秒で締め切る（あとから届いた速い手を待つ）。制限時間は今までと同じ。だれかが押し終えたあとの短い締め切りは使わない。
//   - ありのときだけ局面に share・tk を持つ（なしでは局面の形が前と全く同じ）。
//   - 押した手が局面に入っていなければ 0.5秒ごとに同じ ms で送り直す（lostTakes。流しそうめんと同じわけ）。
//   - CPU は次の数が見えてから（ホストの画面で）1つあたりの間の 0.8〜1.8倍で押す（手の ms はその待った長さ）。
//   - 取り合いの「何秒差」（2026-12-09 の UI・UX の29回目。本人の答え「おすすめの6つを作る」の1つ。.claude/rules/puzzle-games.md）: 自分も押したのにほかの人に取られた数の上に
//     「0.08秒差」を出す（押して取れなかった人の画面だけ）。分かれ目は Claude の判断（2026-12-10）:
//     - 差は局面の tk[数-1] の、自分の ms と取った人の ms の差（lostBy）。自分の手が局面に入ってから出す（入る前は、あとから届いた自分の手で取り返すこともあるため）。
//     - 小数2けたの秒で、0.01秒に切り上げる（gapText。1ms の差で負けても「0.00秒差」と出ないように）。ms が同じで席の番号で負けたときは「同時」。その回の結果の間も残す（盤は結果の間も同じ）。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next …（迷路早抜けと同じ）
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'done', q, ms } / 取り合い: { p, t: 'take', q, v: 押した数, ms }

import { mulberry32, shuffle, esc } from './util.js';
import { since, scoreChips, leaders, winnersText, timeBar, afterBar, afterMs, afterOver, secText, fitInView, SEAT_COLORS, cpuAt } from './party.js';
import { pointsOf } from './make10.js';
import { play } from '../sound.js';

const READY_MS = 3000;
const SHOWN_MS = 3500;
const GRACE_MS = 1500;
const AFTER_MS = 15000;
const LOCK_MS = 1000;
const ROUNDS = 3;
const SIZES = [[4, '4×4（1〜16）'], [5, '5×5（1〜25）'], [6, '6×6（1〜36）']];
const LIMITS = { 4: 40000, 5: 60000, 6: 90000 };
const CPU_STEP = { 4: 950, 5: 1050, 6: 1150 };
const sizeOf = (r) => (SIZES.some(([v]) => v === r.size) ? r.size : 5);
const limitOf = (s) => LIMITS[s.size];
let fitKey = null; // 低い画面で盤まで送ったのはどの回か
// 低い画面でも盤が全部見えるように送る（1回に1度だけ。盤の上では指でページを送れないため。style.css の .nt-grid）
const fitOnce = (key, card, grid) => { if (fitKey !== key) { fitKey = key; fitInView(card, grid); } };
const qKey = (s, q = s.q) => `numtouch:${s.seed}:${q}`;
const clone = (s) => {
  const c = { ...s, scores: s.scores.slice(), solved: s.solved.slice() };
  if (s.tk) c.tk = s.tk.map((x) => x.slice());
  return c;
};
const doneOf = (s, p) => s.solved[p] !== null;

// 取り合い: 数 v を取った人（まだなら null）。ms のいちばん小さい人、同じなら席の番号の小さい人
export function ownerOf(s, v) {
  const c = s.tk[v - 1];
  if (!c?.length) return null;
  return c.reduce((a, b) => (b[1] < a[1] || (b[1] === a[1] && b[0] < a[0]) ? b : a))[0];
}
// 取り合い: 席 me が数 v を押したのにほかの人に取られたとき、取った人との ms の差（押していない・取ったなら null）
export function lostBy(s, v, me) {
  const own = ownerOf(s, v);
  const mine = s.tk[v - 1]?.find(([p]) => p === me);
  if (own === null || own === me || !mine) return null;
  return mine[1] - s.tk[v - 1].find(([p]) => p === own)[1];
}
export const gapText = (ms) => (ms <= 0 ? '同時' : `${(Math.ceil(ms / 10) / 100).toFixed(2)}秒差`); // 1ms でも遅ければ 0.01秒差（0.00秒差と出して負けに見えなくならないよう切り上げ）
// 取り合い: 次に押す数（全部取られたら total + 1）
export const nextOf = (s) => { const i = s.tk.findIndex((c) => !c.length); return i < 0 ? s.tk.length + 1 : i + 1; };
// 取り合い: 席ごとの取った数
export const countsOf = (s) => { const n = Array(s.n).fill(0); for (let v = 1; v <= s.tk.length; v++) { const p = ownerOf(s, v); if (p !== null) n[p] += 1; } return n; };

// 取り合い: この端末で押した数（`${seed}:${q}:${v}` → { seed, q, v, ms }）。手が消えたときに同じ ms で送り直す
const myTakes = new Map();
export function lostTakes(s, me, takes = [...myTakes.values()]) {
  if (!s.share || s.phase !== 'open' || me === null) return [];
  return takes.filter((x) => x.seed === s.seed && x.q === s.q && x.v <= s.tk.length && !s.tk[x.v - 1].some(([p]) => p === me)).map(({ q, v, ms }) => ({ t: 'take', q, v, ms }));
}

// CPU が k 個目を押し終える時刻（ms）の一覧。種・何回目・席から決めるので全員の端末で同じ
export function cpuTimes(s, q, p) {
  const rnd = mulberry32((s.seed * 31 + q * 7 + p * 1009 + 99991) >>> 0);
  const out = [];
  let t = 0;
  for (let k = 0; k < s.size * s.size; k++) { t += CPU_STEP[s.size] * (0.6 + rnd() * 0.8); out.push(Math.round(t)); }
  return out;
}
const cpuCount = (s, p, t) => cpuTimes(s, s.q, p).filter((x) => x <= t).length;

let loc = null; // この端末の進み具合 { key, next, lockUntil, sent }
let ui = null;
const others = new Map(); // 席 → { key, k }（ほかの人の進み具合）
let lastSend = 0, sendTimer = null;
const cpuShare = new Map(); // 取り合い: CPU が次の数を見た時刻と押す時刻（`${問題の鍵}:${数}:${席}` → { seen, at }。どちらも盤が出てからの ms）
const nextKey = (key, v) => `${key}:n${v}`; // 取り合い: 数 v がこの画面で「つぎ」になった時刻を since で覚える鍵

export default {
  id: 'numtouch',
  name: '数字タッチ',
  icon: '👆',
  desc: 'ばらばらの数字を 1 から順に押す。早く押し終えるほど高い点',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'size', label: '盤の大きさ', desc: '大きいほど数字が多い', def: 5, choices: SIZES },
    { key: 'share', label: '取り合い', desc: 'ありなら、全員で1つの盤を使い、次の数を先に押した人のものになる。取った数がそのまま点', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { size: 5, ...rules };
    const size = sizeOf(r);
    const rnd = mulberry32(seed);
    const qs = Array.from({ length: ROUNDS }, () => shuffle(Array.from({ length: size * size }, (_, i) => i + 1), rnd));
    const s = { n, seed, rules: r, size, qs, q: -1, phase: 'ready', solved: Array(n).fill(null), scores: Array(n).fill(0), last: null, log: [], step: 0 };
    if (r.share === 'on') Object.assign(s, { share: true, tk: [] }); // なしでは局面の形を前と同じにする
    return s;
  },

  turn() { return null; },
  canAct(s) { return s.phase === 'open'; },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' ? 'question' : b.last.winners.includes(me) ? 'correct' : 'pop';
    if (m.t === 'take') return null; // 取り合い: 押した音は押した画面で鳴らす（局面が届くたびに鳴らすと、ほかの人の分で鳴りっぱなしになる）
    return m.p === me ? 'goal' : null;
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    if (s.phase === 'open') return `第${s.q + 1}回 / ${s.qs.length}`;
    return `第${s.q + 1}回の結果`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open' && s.share) {
      if (nextOf(s) > s.tk.length) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'open' + s.q, ms: limitOf(s) + GRACE_MS, move: { t: 'close' } };
    }
    if (s.phase === 'open') {
      if ([...Array(s.n).keys()].every((p) => doneOf(s, p))) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      if (s.solved.some((v) => v !== null)) return { key: 'solved' + s.q, ms: afterMs(qKey(s), limitOf(s), AFTER_MS, GRACE_MS), move: { t: 'close' } };
      return { key: 'open' + s.q, ms: limitOf(s) + GRACE_MS, move: { t: 'close' } };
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
        s.solved = Array(s.n).fill(null);
        if (s.share) s.tk = Array.from({ length: s.size * s.size }, () => []);
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open' && s0.share) {
        // 取り合い: 取った数がそのまま点
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const pts = countsOf(s);
        const best = Math.max(...pts);
        const winners = best > 0 ? pts.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0) : [];
        pts.forEach((v, p) => { s.scores[p] += v; });
        s.last = { winners, pts };
        s.log = [...s0.log, { cnt: pts, winners }];
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const times = s.solved.filter((v) => v !== null);
        const best = times.length ? Math.min(...times) : null;
        const winners = best === null ? [] : s.solved.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0);
        const pts = pointsOf(s.solved);
        pts.forEach((v, p) => { s.scores[p] += v; });
        s.last = { winners, pts };
        s.log = [...s0.log, { solved: s.solved.slice(), winners }];
        return s;
      }
      return null;
    }
    if (s0.share) {
      // 取り合い: 次の数までなら押せる（もう取られた数も、自分の画面でまだ取られていなかった速い手なら取り替わる）。同じ人が同じ数を2回押した手は弾く
      if (m.t !== 'take' || s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
      if (!Number.isInteger(m.v) || m.v < 1 || m.v > s0.tk.length || m.v > nextOf(s0) || s0.tk[m.v - 1].some(([p]) => p === m.p)) return null;
      if (typeof m.ms !== 'number' || !(m.ms >= 100) || m.ms > limitOf(s0) + 500) return null; // ms は、その数がつぎになってから押すまで
      const s = clone(s0);
      s.step += 1;
      s.tk[m.v - 1] = [...s.tk[m.v - 1], [m.p, Math.round(m.ms)]];
      return s;
    }
    if (m.t !== 'done' || s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || doneOf(s0, m.p)) return null;
    if (typeof m.ms !== 'number' || !(m.ms >= s0.size * s0.size * 100) || m.ms > limitOf(s0) + 500) return null;
    const s = clone(s0);
    s.step += 1;
    s.solved[m.p] = Math.round(m.ms);
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' ? 200 : 500; },
  cpu(s, p, rules, took, own) {
    if (s.share) {
      // 取り合い: 次の数が見えてから 1つあたりの間の 0.8〜1.8倍で押す
      if (s.phase !== 'open') return null;
      const v = nextOf(s);
      if (v > s.tk.length) return null;
      const key = qKey(s);
      const t = since(key);
      const pk = `${key}:${v}:${p}`;
      let plan = cpuShare.get(pk);
      if (plan === undefined) {
        plan = { seen: t, at: t + CPU_STEP[s.size] * (0.8 + Math.random()) };
        cpuShare.set(pk, plan);
        if (cpuShare.size > 400) cpuShare.delete(cpuShare.keys().next().value);
      }
      return t >= plan.at && t < limitOf(s) ? { t: 'take', q: s.q, v, ms: Math.max(100, Math.round(plan.at - plan.seen)) } : null;
    }
    if (afterOver(qKey(s), AFTER_MS)) return null; // だれかが解いたあとの短い帯が0になったら答えない（締め切りの猶予の間に答えていた。2026-11-26 の Codex の点検）
    if (s.phase !== 'open' || doneOf(s, p)) return null;
    // 始めから CPU の席（own）の札の数は元の予定のまま進むので、ホストが読み込み直しても終わる時刻を遅らせない（「25/25」のまま「クリア！」にならなかった）
    const last = cpuTimes(s, s.q, p).at(-1), end = Math.round(own ? last : cpuAt(qKey(s), took, last, limitOf(s)));
    if (end >= limitOf(s)) return null;
    const t = since(qKey(s));
    return t >= end ? { t: 'done', q: s.q, ms: Math.max(end, Math.round(t)) } : null;
  },

  // ほかの人の進み具合（見た目だけ）
  onStream(d, from) {
    if (!d || !Number.isInteger(d.k) || typeof d.key !== 'string' || from < 0) return;
    others.set(from, { key: d.key, k: d.k });
    ui?.paintChips?.();
  },

  // 取り合い: 1つの盤。取られた数はその人の席の色になる。盤は回ごとに1回だけ作り、局面が届いたら色と札だけ塗り直す
  renderShare(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const key = qKey(s);
    const total = s.size * s.size;
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const extra = (p) => {
      if (s.phase === 'open') return `<span class="nt-prog">${countsOf(s)[p]}個</span>`;
      if (s.phase === 'shown' && s.last) return s.last.pts[p] > 0 ? `<span class="pt-ok">+${s.last.pts[p]}</span>` : '<span class="pt-ng">―</span>';
      return '';
    };
    const chips = scoreChips(o, s.scores, { won, extra, steady: true });
    const mount = `share:${s.seed}:${s.q}:${s.phase}:${me}:${!!o.canMove}`;
    if (ui?.mount === mount && root.contains(ui.wrap)) {
      ui.s = s;
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      ui.paint();
      return;
    }
    root.innerHTML = '';
    root.className = 'board kj nt';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    wrap.append(chips);
    root.append(wrap);
    ui = { mount, wrap, chips, s, paint: () => {} }; // 決着の画面は描き足す物が無い（無いと、決着のあとの描き直しで ui.paint が無くて止まった。2026-12-15 の Codex の点検）
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    const card = document.createElement('div');
    card.className = 'kj-card';
    wrap.append(card);
    const limit = limitOf(s);
    if (s.phase === 'ready') {
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">みんなで1つの盤・つぎの数を先に押した人のもの・全${s.qs.length}回</div>`;
      ui.paint = () => {};
      return;
    }
    const head = document.createElement('div');
    head.className = 'nt-next';
    card.append(head);
    if (s.phase === 'open') { since(key); card.append(timeBar(key, limit, { secs: true })); }
    else {
      const t = document.createElement('div');
      t.className = 'kj-sub';
      t.textContent = s.last.winners.length ? `いちばん多く取ったのは ${s.last.winners.map((p) => (p === me ? 'あなた' : o.names[p])).join('・')}（${s.last.pts[s.last.winners[0]]}個）` : 'だれも取れませんでした';
      card.append(t);
    }
    if (loc?.key !== key) loc = { key, next: 1, lockUntil: 0, sent: false };
    const playing = s.phase === 'open' && me !== null && o.canMove;
    const grid = document.createElement('div');
    grid.className = 'nt-grid';
    grid.style.gridTemplateColumns = `repeat(${s.size}, 1fr)`;
    const note = document.createElement('p');
    note.className = 'cc-log';
    const btns = s.qs[s.q].map((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nt-cell';
      b.textContent = v;
      b.dataset.v = v;
      return b;
    });
    ui.paint = () => {
      const st = ui.s;
      for (const b of btns) {
        const v = Number(b.dataset.v);
        const own = ownerOf(st, v);
        b.classList.toggle('taken', own !== null);
        b.classList.toggle('mine', own !== null && own === me);
        if (own !== null) b.style.setProperty('--c', SEAT_COLORS[own % SEAT_COLORS.length]);
        else b.style.removeProperty('--c');
        b.disabled = !playing || own !== null;
        // 自分も押したのにほかの人に取られた数の上に「0.08秒差」（ファイルの先頭の「何秒差」）
        const gap = me !== null && own !== null && own !== me ? lostBy(st, v, me) : null;
        let tag = b.querySelector('.nt-gap');
        if (gap === null) tag?.remove();
        else {
          if (!tag) { tag = document.createElement('span'); tag.className = 'nt-gap'; b.append(tag); }
          tag.textContent = gapText(gap);
        }
      }
      grid.classList.toggle('lock', performance.now() < loc.lockUntil);
      const nx = nextOf(st);
      if (st.phase === 'open' && nx <= total) since(nextKey(key, nx)); // この数がこの画面で「つぎ」になった時刻（押した手の ms はここから数える）
      head.textContent = st.phase !== 'open' ? '' : nx > total ? 'ぜんぶ取られた！' : `つぎは ${nx}`;
      note.textContent = st.phase !== 'open' ? '' : me === null ? '観戦中' : performance.now() < loc.lockUntil ? '❌ まちがい！ 1秒まって' : 'みんなで1つの盤。つぎの数を先に押した人のもの';
    };
    const tap = (b, e) => {
      if (!playing) return;
      e.preventDefault();
      if (performance.now() < loc.lockUntil) return;
      const st = ui.s;
      const v = Number(b.dataset.v);
      const nx = nextOf(st);
      if (v < nx) return; // もう取られた数を押しても何もしない
      if (v !== nx) {
        loc.lockUntil = performance.now() + LOCK_MS;
        play('wrong', 0.5);
        grid.classList.remove('shake');
        void grid.offsetWidth; // ゆらしをもう一度始めるため
        grid.classList.add('shake');
        setTimeout(() => { if (grid.isConnected) ui.paint(); }, LOCK_MS + 20);
        ui.paint();
        return;
      }
      if (since(key) >= limit) return;
      const ms = Math.round(since(nextKey(key, v))); // つぎになってから押すまで（盤が出てからでなく。ファイルの先頭）
      myTakes.set(`${s.seed}:${s.q}:${v}`, { seed: s.seed, q: s.q, v, ms });
      if (myTakes.size > 300) myTakes.delete(myTakes.keys().next().value);
      play('place', 0.4);
      o.onMove({ t: 'take', q: s.q, v, ms });
    };
    for (const b of btns) {
      b.onpointerdown = (e) => tap(b, e); // 指が触れた瞬間に押したことにする（フラッシュ暗算と同じ）
      b.onclick = (e) => { if (e.detail === 0) tap(b, e); }; // キーボードで押したとき
    }
    grid.append(...btns);
    wrap.append(grid, note);
    if (playing) fitOnce(key, card, grid);
    ui.paint();
    if (loc.lockUntil > performance.now()) setTimeout(() => { if (grid.isConnected) ui.paint(); }, loc.lockUntil - performance.now() + 20); // 下の render と同じ
    if (playing) {
      // 消えた手の送り直し（0.5秒ごと）
      const resend = () => {
        if (!wrap.isConnected || ui?.wrap !== wrap) return;
        for (const mv of lostTakes(ui.s, me)) o.onMove(mv);
        setTimeout(resend, 500);
      };
      setTimeout(resend, 500);
    }
  },

  render(root, s, o) {
    if (s.share) { this.renderShare(root, s, o); return; }
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const mount = `${s.seed}:${s.q}:${s.phase}:${me}:${me !== null && doneOf(s, me)}:${s.solved.some((v) => v !== null)}:${!!o.canMove}`;
    const key = qKey(s);
    const total = s.size * s.size;
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const progress = (p) => {
      if (p === me && loc?.key === key) return loc.next - 1;
      if (o.cpu?.[p] && !o.sub?.[p]) return cpuCount(s, p, since(key));
      const v = others.get(p);
      return v?.key === key ? v.k : 0;
    };
    const extra = (p) => {
      if (s.phase === 'open') return s.solved[p] !== null ? `<span class="pt-ok">クリア！</span>` : `<span class="nt-prog">${Math.min(progress(p), total)}/${total}</span>`;
      if (s.phase !== 'shown' || !s.last) return '';
      if (s.solved[p] !== null) return `<span class="pt-ok">○ ${secText(s.solved[p])} +${s.last.pts[p]}</span>`;
      return '<span class="pt-ng">―</span>';
    };
    const chips = scoreChips(o, s.scores, { won, extra, steady: true });
    if (ui?.mount === mount && root.contains(ui.wrap)) { ui.chips.replaceWith(chips); ui.chips = chips; ui.extra = extra; return; }

    root.innerHTML = '';
    root.className = 'board kj nt';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    ui = { mount, wrap, chips, extra }; // extra は描き直しのたびに今の局面の物へ替える（最初の物のままだと、あとから押し終えた人の「クリア！」が数へ戻った）
    // 札の「何番まで」だけを書き直す（CPU の進み具合は時間で進むので、描き直しを待たずに）
    ui.paintChips = () => {
      if (s.phase !== 'open') return;
      ui.chips.querySelectorAll('.cc-opp').forEach((chip, p) => {
        const e = chip.querySelector('.pt-extra');
        if (e) e.innerHTML = ui.extra(p);
      });
    };
    wrap.append(chips);
    root.append(wrap);
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    const card = document.createElement('div');
    card.className = 'kj-card';
    wrap.append(card);
    const limit = limitOf(s);
    if (s.phase === 'ready') {
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">1 から ${total} まで順に押そう・全${s.qs.length}回・1回 ${limit / 1000}秒まで</div>`;
      return;
    }
    card.innerHTML = '';
    const head = document.createElement('div');
    head.className = 'nt-next';
    card.append(head);
    if (s.phase === 'open') {
      since(key);
      const someone = s.solved.some((v) => v !== null);
      card.insertAdjacentHTML('beforeend', `<div class="kj-sub"${someone ? '' : ' style="visibility:hidden"'}>だれかが押し終えた！ もうすぐ締め切り</div>`); // 行の場所はいつも空けておく（出たときに下の盤がずれて、押す所が外れないように）
      card.append(someone ? afterBar(key, limit, AFTER_MS) : timeBar(key, limit, { secs: true }));
    } else {
      const t = document.createElement('div');
      t.className = 'kj-sub';
      t.textContent = s.last.winners.length ? `いちばん速かったのは ${s.last.winners.map((p) => (p === me ? 'あなた' : o.names[p])).join('・')}` : 'だれも押し終えられませんでした';
      card.append(t);
    }

    if (loc?.key !== key) loc = { key, next: 1, lockUntil: 0, sent: false };
    const playing = s.phase === 'open' && me !== null && o.canMove && !doneOf(s, me) && !loc.sent;
    const grid = document.createElement('div');
    grid.className = 'nt-grid';
    grid.style.gridTemplateColumns = `repeat(${s.size}, 1fr)`;
    const note = document.createElement('p');
    note.className = 'cc-log';
    const btns = s.qs[s.q].map((v) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'nt-cell';
      b.textContent = v;
      b.dataset.v = v;
      return b;
    });
    const paint = () => {
      const mine = me !== null && (playing || loc.sent || doneOf(s, me));
      for (const b of btns) {
        const v = Number(b.dataset.v);
        b.classList.toggle('done', mine ? v < loc.next || doneOf(s, me) : false);
        b.disabled = !playing;
      }
      grid.classList.toggle('lock', performance.now() < loc.lockUntil);
      head.textContent = s.phase !== 'open' || me === null ? '' : doneOf(s, me) || loc.sent ? 'クリア！' : `つぎは ${loc.next}`;
      note.textContent = s.phase !== 'open' ? '' : me === null ? '観戦中' : doneOf(s, me) ? `クリア！（${secText(s.solved[me])}）ほかの人を待っています`
        : performance.now() < loc.lockUntil ? '❌ まちがい！ 1秒まって' : `1 から ${total} まで順に押そう`;
    };
    const sendProgress = () => {
      const go = () => { lastSend = performance.now(); sendTimer = null; if (loc?.key === key) o.stream?.({ key, k: loc.next - 1 }); };
      if (sendTimer) return;
      const wait = 150 - (performance.now() - lastSend);
      if (wait <= 0) go(); else sendTimer = setTimeout(go, wait);
    };
    const tap = (b, e) => {
      if (!playing || loc.sent) return;
      e.preventDefault();
      if (performance.now() < loc.lockUntil) return;
      const v = Number(b.dataset.v);
      if (v < loc.next) return; // 押したあとの数字をもう一度押しても何もしない
      if (v !== loc.next) {
        loc.lockUntil = performance.now() + LOCK_MS;
        play('wrong', 0.5);
        grid.classList.remove('shake');
        void grid.offsetWidth; // ゆらしをもう一度始めるため
        grid.classList.add('shake');
        setTimeout(() => { if (grid.isConnected) paint(); }, LOCK_MS + 20);
        paint();
        return;
      }
      loc.next += 1;
      sendProgress();
      if (loc.next > total) {
        const ms = Math.round(since(key));
        if (ms < limit && !afterOver(key, AFTER_MS)) { loc.sent = true; play('place', 0.6); o.onMove({ t: 'done', q: s.q, ms }); }
      } else play('place', 0.35);
      paint();
      ui.paintChips();
    };
    for (const b of btns) {
      b.onpointerdown = (e) => tap(b, e); // 指が触れた瞬間に押したことにする（フラッシュ暗算と同じ）
      b.onclick = (e) => { if (e.detail === 0) tap(b, e); }; // キーボードで押したとき
    }
    grid.append(...btns);
    wrap.append(grid, note);
    if (playing) fitOnce(key, card, grid);
    paint();
    // まちがいの1秒の間に盤を作り直したとき（だれかが押し終えたときなど）も、1秒たったら解けたことを出す（2026-12-23 の点検。前は「まちがい！」が出たままだった）
    if (loc.lockUntil > performance.now()) setTimeout(() => { if (grid.isConnected) paint(); }, loc.lockUntil - performance.now() + 20);
    if (s.phase === 'open') {
      const tick = () => {
        if (!wrap.isConnected || ui?.wrap !== wrap) return;
        ui.paintChips();
        setTimeout(tick, 300);
      };
      setTimeout(tick, 300);
    }
  },

  review(s, me, o) {
    const box = document.createElement('details');
    box.className = 'kj-review mk-review';
    box.open = true;
    const sum = document.createElement('summary');
    sum.textContent = `📝 ふりかえり（全${s.log.length}回）`;
    const list = document.createElement('ol');
    s.log.forEach((x, q) => {
      const li = document.createElement('li');
      const fast = x.winners.map((p) => (p === me ? 'あなた' : o.names?.[p] ?? ''));
      const mine = me === null ? '' : x.cnt ? `${x.cnt[me]}個` : x.solved[me] !== null ? `⭕ ${secText(x.solved[me])}` : '❌'; // cnt は取り合い
      li.innerHTML = `<span class="mk-rv-n">${q + 1}</span><span>${mine}</span><span class="mk-rv-who">${fast.length ? (x.cnt ? '👑' : '⚡') + esc(fast.join('・')) : '―'}</span>`;
      list.append(li);
    });
    box.append(sum, list);
    return box;
  },
};
