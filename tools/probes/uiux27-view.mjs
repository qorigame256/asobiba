// 2026-12-08 の UI・UX の27回目の動きを、ゲームの CPU と手で足した手で進めた局面で描かせて撮るための台本（uiux27-view.html から読む。公開しない）。
// 使い方: プロジェクトのフォルダを確認用サーバーで出し（node ../Claudeの使い道/tools/quiet-serve.js . <port>）、
//   http://127.0.0.1:<port>/tools/probes/uiux27-view.html?case=<名前> を開く。前の局面を描いてから、その瞬間の局面を「新しく届いた手」（o.fresh）として描くので、動きが始まる。
//   名前は下の CASES の鍵。&again=<ms> を付けると、その時間のあとに同じ局面を描き直す（途中で描き直したときの形を見る）。&seed=<数> で種を変える。
//   window.__info に、その局面の要点（ダウトの本当／うそ・ポーカーの役 など）を置く。
import doubt from '../../app/js/games/doubt.js';
import hitblow from '../../app/js/games/hitblow.js';
import fusen from '../../app/js/games/fusen.js';
import chicken from '../../app/js/games/chicken.js';
import poker, { evaluate, handName } from '../../app/js/games/poker.js';
import blackjack from '../../app/js/games/blackjack.js';
import { rankOf } from '../../app/js/games/cards.js';

const NAMES = ['あなた', 'ピコ', 'ハナ', 'ゴロ', 'ミミ'];
const q = new URLSearchParams(location.search);
const seed0 = Number(q.get('seed')) || 1;

// CPU が打てる人の手を1つ当てる。打てる人がいなければ進行役（p = -1）の手を当てる。進まなければ null
function step(G, s) {
  for (let p = 0; p < s.n; p++) {
    if (!G.canAct(s, p)) continue;
    const m = G.cpu(s, p);
    if (!m) continue;
    const t = G.apply(s, { ...m, p });
    if (t) return t;
  }
  const r = G.referee?.(s);
  return r ? G.apply(s, { ...r.move, p: -1 }) : null;
}
let lastPrev = null; // drive が止まった局面の1つ前（点数の札が前の点から数え上がるのを見るため、先に描く）
function drive(G, s, stop, limit = 4000) {
  lastPrev = null;
  for (let k = 0; k < limit; k++) {
    if (stop(s)) return s;
    const t = step(G, s);
    if (!t) throw new Error('進まない');
    lastPrev = s;
    s = t;
  }
  throw new Error('終わらない');
}

// ダウト（4人・相乗りあり）: 何回かはみんな通して場の札を増やし、本当（truth）かうそ（lie）の出し札にピコとハナがダウトする
function doubtCase(wantLie, me) {
  for (let seed = seed0; seed < seed0 + 200; seed++) {
    let s = doubt.init(4, seed, { rules: { join: true } });
    let rounds = 0;
    try {
      for (let k = 0; k < 400; k++) {
        if (s.phase === 'play') { s = doubt.apply(s, { ...doubt.cpu(s, s.turn), p: s.turn }); continue; }
        if (s.phase !== 'doubt') break;
        const lie = !s.played.cards.every((c) => rankOf(c) === s.played.num);
        const callers = [1, 2, 3].filter((p) => p !== s.played.p).slice(0, 2);
        if (rounds >= 4 && lie === wantLie && s.played.p !== me && s.pile.length >= 6) {
          let t = s;
          for (const p of callers) t = doubt.apply(t, { p, t: 'doubt', w: t.plays, ms: 500 + p * 120 });
          const before = t;
          let after = doubt.apply(t, { p: -1, t: 'close', w: t.plays });
          let mid = null;
          if (wantLie) { // 捨てる札を選ぶ場面 → みんな捨て終わった局面
            mid = after;
            for (const p of after.tossers) after = doubt.apply(after, { p, t: 'toss', w: after.plays, c: after.hands[p][0] });
          }
          window.__info = { seed, lie, pile: s.pile.length, callers, played: s.played.p, phase: after.phase };
          return [doubt, wantLie ? [before, mid, after] : [before, after], me];
        }
        s = doubt.apply(s, { p: -1, t: 'close', w: s.plays });
        rounds += 1;
      }
    } catch { /* この種はあきらめる */ }
  }
  throw new Error('ダウトの局面が作れない');
}

// ポーカー（4人・チップなし）: 見せ合いで、いちばん強い手と次の手が同じ役になる種を探す
function pokerCase() {
  for (let seed = seed0; seed < seed0 + 400; seed++) {
    const s = drive(poker, poker.init(4, seed, {}), (x) => x.h.phase === 'end');
    if (s.h.result.kind !== 'show') continue;
    const evs = s.h.cards.map((c, p) => (c && !s.h.folded[p] ? evaluate(c) : null)).filter(Boolean).sort((a, b) => (b[0] - a[0]));
    if (evs.length >= 2 && evs[0][0] === evs[1][0] && evs[0][0] >= 1) {
      window.__info = { seed, hands: s.h.cards.map((c) => (c ? handName(evaluate(c)) : null)) };
      return [poker, [lastPrev, s], 0];
    }
  }
  throw new Error('ポーカーの局面が作れない');
}

// ブラックジャック（3人）: 親が3枚以上引く回を探す（bust=1 なら親がバーストする回）
function bjCase(bust) {
  for (let seed = seed0; seed < seed0 + 400; seed++) {
    const s = drive(blackjack, blackjack.init(3, seed, {}), (x) => x.phase === 'result');
    const v = s.dealer.reduce((a, c) => a + Math.min(10, rankOf(c) || 0), 0);
    if (s.dealer.length >= 3 && (bust ? v > 21 : v <= 21)) {
      window.__info = { seed, dealer: s.dealer };
      return [blackjack, [lastPrev, s], 0];
    }
  }
  throw new Error('ブラックジャックの局面が作れない');
}

// 風船（4人）: 1回目でみんなが止めた（1人は割れた）局面
function fusenCase() {
  let s = fusen.init(4, seed0, {});
  s = fusen.apply(s, { p: -1, t: 'next' });
  const pop = s.pops[s.r];
  const ks = [Math.max(1, pop - 2), Math.max(1, Math.floor(pop / 2)), pop, Math.max(1, pop - 1)];
  ks.forEach((k, p) => { s = fusen.apply(s, { p, t: 'stop', r: s.r, k }); });
  const open = s;
  s = fusen.apply(s, { p: -1, t: 'close' });
  window.__info = { pop, ks, phase: s.phase };
  return [fusen, [open, s], 0];
}

// チキンレース（4人）: 1回目で4人が別々の所でブレーキを押した局面
function chickenCase() {
  let s = chicken.init(4, seed0, {});
  s = chicken.apply(s, { p: -1, t: 'next' });
  const T = s.rs[s.q].T;
  [0.55, 0.72, 0.84, 0.97].forEach((f, p) => { s = chicken.apply(s, { p, t: 'brake', q: s.q, ms: Math.round(T * f) }); });
  const open = s;
  s = chicken.apply(s, { p: -1, t: 'close' });
  window.__info = { T, res: s.last.res, pts: s.last.pts };
  return [chicken, [open, s], 0];
}

// ヒット＆ブロー（2人）: CPU どうしで決着まで
function hitblowCase() {
  const s = drive(hitblow, hitblow.init(2, seed0, {}), (x) => x.winners !== null);
  window.__info = { winners: s.winners, rows: s.log.length };
  return [hitblow, [s], 0];
}

const CASES = {
  'db-deal': () => doubtCase(false, 0),
  'db-toss': () => doubtCase(true, 0),
  'hb-end': hitblowCase,
  'fs-reveal': fusenCase,
  'ck-shown': chickenCase,
  'pk-show': pokerCase,
  'bj-result': () => bjCase(false),
  'bj-bust': () => bjCase(true),
};

const name = q.get('case');
const root = document.getElementById('board');
document.getElementById('title').textContent = name;
const [G, states, me] = CASES[name]();
const s = states[states.length - 1];
window.__state = s;
const o = (fresh) => ({ me, fresh, canMove: false, names: NAMES.slice(0, s.n), away: [], sub: null, hidden: null, onMove() {}, stream() {} });
for (const st of states) G.render(root, st, o(true));
const again = Number(q.get('again'));
if (again > 0) setTimeout(() => G.render(root, s, o(false)), again);
