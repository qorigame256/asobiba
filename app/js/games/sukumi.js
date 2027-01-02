// 三すくみの駒（2026-11-30 本人が選んだ、Claude が考えた独自ルール。分かれ目は本人が Claude の推奨どおりに答えた）。2人。
// グー・チョキ・パーの駒を動かし、勝てる手の駒だけ取れる（駒は両方から見える）。取った駒は、取った相手の手に変わる。
// 相手の駒を全部取るか、向かい側の端へ着いたら勝ち。
//
// 本人の答え（2026-11-30）: 盤は 6×6。1人6個（グー・チョキ・パー2つずつ）。駒は縦横斜めの8方向に1マス動く。
// Claude の判断:
//   - 1番手は一番下の段、2番手は一番上の段に並べる。並びは左から グー・チョキ・パー・グー・チョキ・パー（2番手は盤のまん中をはさんで向かい合う形。点対称）。
//   - 動ける先は空いたマスか、自分の手が勝つ相手の駒のマス（あいこ・負ける相手の駒と、自分の駒のマスへは動けない）。
//   - 取った駒は、取られた駒と同じ手に変わる（グーでチョキを取ると、その駒はチョキになる）。
//   - 向かい側の端の段に着いたら勝ち。相手の駒を全部取っても勝ち。番が来たのに動ける駒が無い人の負け。
//   - 2人合わせて MAX_PLY 手で決まらなければ引き分け。
//
// 局面: { board: マスごとの駒（null 空き・席*3+手。手は 0 グー・1 チョキ・2 パー）, turn, ply, last: { f, d, took: 取った駒 か null }, won, seed }。
// 手 = 動かす駒のマス * 36 + 行き先のマス（マス = 段*6+列。段0が一番上）。
//
// 「伏せ駒」（2026-11-30 の50回目の案。本人が選んだ。詳細設定 fuse、最初は なし）: 相手の駒の手が見えず、ぶつかったときに初めて開く。
// Claude の判断:
//   - ありのときだけ局面に fuse: true と shown（マスごとに、その駒の手がもう両方に見えているか）を持つ（なしなら今までと同じ局面）。
//   - 並びは対局の種から、各自の一番端の段の中でまぜる（決まった並びのままだと伏せても分かるため）。全員の端末が手を知っている簡易の隠し方。
//   - まだ伏せてある相手の駒へは、手に関係なく仕掛けられる。開いている相手の駒へは、今までどおり勝てる手のときだけ。
//   - 伏せた駒に仕掛けたら両方の手を比べる。仕掛けた方が勝てば今までどおり取って進み、負けたら仕掛けた駒が取られる（守った駒はその場で、取った駒の手に変わる）。
//     あいこなら どちらも動かず、両方の手が開く（last.fight に { a: 仕掛けた手, t: 守った手, r: 'win' | 'lose' | 'tie' }）。取って手が変わった駒も開いたまま。
//   - 伏せた駒の手の内訳は、開いた手を数えれば分かる（伏せた駒はまだ一度もぶつかっていないので、最初の手のまま）。CPU はこの内訳だけを使い、
//     どの駒がどの手かは知らないまま、伏せた駒の手をくじで割り振った局面を数通り読んで多数決で選ぶ（cpuFuse）。
//   - 形勢（judge）は決着まで数えない（本当の手で読むと、伏せた駒が分かってしまうため）。
//   - 同じ画面の対局は詳細設定が無いので、伏せ駒にはならない。観戦の人（me = -1）には、どちらの伏せた駒も「？」に見える
//     （灯りの陣取りの隠し灯りと同じ。観戦の人が口で教えられないように。2026-11-30 本人の決定。前はここに「全部見える」と書いてあり、作りと食い違っていた）。
//     観戦の人が「👀 見る画面」で選んだ人の手元を見ているときは、その人から見た形（main.js の watchSeat）。

import { CPU_SETTING, PEEK_SETTING, peekMark, boardCpu, boardJudge, grabbable, justDragged, col, mulberry32, shuffle, negamax, noteLine } from './util.js';

const N = 6;
const CELLS = N * N;
export const MAX_PLY = 100;
export const HAND = ['✊', '✌️', '✋'];
export const HAND_NAME = ['グー', 'チョキ', 'パー'];
const ROW0 = [0, 1, 2, 0, 1, 2];
const DIR8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
export const beats = (a, b) => (b - a + 3) % 3 === 1; // a の手が b の手に勝つ（グー→チョキ→パー→グー）
const goalRow = (p) => (p === 0 ? 0 : N - 1);
export const ownerOf = (v) => (v === null ? -1 : Math.floor(v / 3));
export const handOf = (v) => v % 3;

// rows: 伏せ駒のときの各自の並び（[1番手の左から, 2番手の左から]）。無ければ決まった並び
export function startBoard(rows = null) {
  const b = Array(CELLS).fill(null);
  ROW0.forEach((t, c) => {
    b[(N - 1) * N + c] = rows ? rows[0][c] : t; // 1番手（席0）
    b[CELLS - 1 - ((N - 1) * N + c)] = 3 + (rows ? rows[1][c] : t); // 2番手（席1）。点対称
  });
  return b;
}

// 伏せ駒の並び: 種から各自の6個をまぜる
export function fuseRows(seed) {
  const rng = mulberry32((seed >>> 0) ^ 0x5c3a91);
  return [shuffle(ROW0, rng), shuffle(ROW0, rng)];
}

// 席 p が打てる手。shown（伏せ駒のときだけ）が渡されたら、まだ伏せてある相手の駒へは手に関係なく仕掛けられる
export function movesOf(b, p, shown = null) {
  const out = [];
  for (let f = 0; f < CELLS; f++) {
    const v = b[f];
    if (v === null || ownerOf(v) !== p) continue;
    const r = Math.floor(f / N);
    const c = f % N;
    for (const [dr, dc] of DIR8) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr < 0 || rr >= N || cc < 0 || cc >= N) continue;
      const d = rr * N + cc;
      const w = b[d];
      if (w === null || (ownerOf(w) !== p && ((shown && !shown[d]) || beats(handOf(v), handOf(w))))) out.push(f * CELLS + d);
    }
  }
  return out;
}
const legalOf = (s, p = s.turn) => movesOf(s.board, p, s.fuse ? s.shown : null);

// 席 viewer から、その駒の手が見えないか（伏せ駒で、相手の駒で、まだ開いていない）
export const hiddenTo = (s, i, viewer) => !!s.fuse && Number.isInteger(viewer) && !s.shown[i] && s.board[i] !== null && ownerOf(s.board[i]) !== viewer;

// CPU の伏せ駒: 相手の伏せた駒の手を、伏せた手の内訳のまま、くじで割り振り直した局面
export function guessView(s, p, rng = Math.random) {
  const idx = [];
  for (let i = 0; i < CELLS; i++) if (hiddenTo(s, i, p)) idx.push(i);
  if (!idx.length) return s;
  const hands = shuffle(idx.map((i) => handOf(s.board[i])).sort(), rng); // 並べ替えてから混ぜる（本当の並びが混ぜ方に響かないように）
  const board = s.board.slice();
  idx.forEach((i, k) => { board[i] = (1 - p) * 3 + hands[k]; });
  return { ...s, board };
}

/* ---------- CPU ---------- */

// p から見た点数: 駒の数・いちばん進んだ駒の近さ・前へ出た駒・取られそうな駒
export function score(s, p) {
  const b = s.board;
  let v = 0;
  const best = [0, 0];
  for (let i = 0; i < CELLS; i++) {
    const x = b[i];
    if (x === null) continue;
    const q = ownerOf(x);
    const adv = q === 0 ? N - 1 - Math.floor(i / N) : Math.floor(i / N); // 自分の段から何段進んだか
    if (adv > best[q]) best[q] = adv;
    v += (q === p ? 1 : -1) * (100 + adv * 3);
  }
  v += (best[p] * best[p] - best[1 - p] * best[1 - p]) * 4;
  return v;
}

let ui = { key: null, from: null }; // 選んでいる駒（通信で描き直されても消えないよう外に持つ）
let clashShown = null; // ぶつかりの動きを出した手（種:手の数）

/* ---------- ぶつかりの動き（2026-11-30 の UI・UX の15回目。本人が選んだ案） ----------
   駒を取る手・伏せた駒に仕掛けた手を新しく受け取ったとき、2つの手が「ポン！」とぶつかり、負けた駒が割れて落ち、勝った駒が相手の手に化ける。
   伏せた駒は「？」がくるっと開いてから勝ち負けが出る。あいこは「あいこ」と出て、仕掛けた駒が少し近づいて戻る。
   Claude の判断:
   - ぶつかるのは、駒が滑ってくる動き（main.js の flyPlay。0.3秒）が着くころ（HIT）。盤から消えた駒は、マスに重ねた写し（.sk-ghost）で見せ、割れたら消す。
   - 仕掛けた駒は、滑ってくる間だけ前の手（伏せた駒を取ったときは last.fight.a、ふつうに取ったときは取られた手に勝つ手）を出し、ぶつかってから今の手に化ける。
   - 伏せ駒で、この画面の人から見て相手の駒は「？」で始めて開く（局面に一つ前の開き具合を持たないので、前から開いていた駒でも一瞬「？」に見える）。
   - 動かす向きは、測らずにマスの並びから決める（描き直しの途中で測らないため。駒はマスの 80%、マスの間は駒の大きさの約 131%）。
   - 動きを減らす設定の端末では出さず、今までの裏返る動き（.morph）も出さない（render の fx）。 */
const HIT = 280;
function clashFx(s, cellEl, fxPiece, viewer, bottom) {
  const L = s.last;
  const fg = L.fight;
  const tc = cellEl[L.d];
  const fc = cellEl[L.f];
  if (!tc || !fc) return;
  const blind = (q) => !!s.fuse && Number.isInteger(viewer) && viewer !== q;
  const scr = (i) => { const k = bottom === 0 ? i : CELLS - 1 - i; return [Math.floor(k / N), k % N]; };
  const [r0, c0] = scr(L.f);
  const [r1, c1] = scr(L.d);
  const half = `translate(${((c1 - c0) * 131 * 0.55).toFixed(0)}%, ${((r1 - r0) * 131 * 0.55).toFixed(0)}%)`;
  const ghost = (at, v, hidden) => {
    const g = document.createElement('span');
    g.className = `sk-piece sk-ghost p${col(ownerOf(v))}` + (hidden ? ' hid' : '');
    g.textContent = hidden ? '？' : HAND[handOf(v)];
    g.setAttribute('aria-hidden', 'true');
    at.prepend(g); // 本物の駒より下に描く（取った駒が上から滑ってくる）
    return g;
  };
  // 駒をくるっと回して字を変える（base: 写しを動かしている途中の位置）
  const turnTo = (pc, txt, delay, base = '') => setTimeout(() => {
    if (!pc.isConnected) return;
    const a = pc.animate([{ transform: `${base} rotateY(0)` }, { transform: `${base} rotateY(90deg)` }], { duration: 120, fill: 'forwards' });
    a.onfinish = () => {
      pc.classList.remove('hid');
      pc.textContent = txt;
      pc.animate([{ transform: `${base} rotateY(90deg) scale(1.15)` }, { transform: `${base} rotateY(0) scale(1)` }], { duration: 220, fill: base ? 'forwards' : 'none' });
      a.cancel();
    };
  }, delay);
  const bang = (txt) => setTimeout(() => {
    if (!tc.isConnected) return;
    const b = document.createElement('span');
    b.className = 'sk-bang';
    b.textContent = txt;
    b.setAttribute('aria-hidden', 'true');
    tc.append(b);
    setTimeout(() => b.remove(), 850);
  }, HIT);
  const breakUp = (g, base = '') => setTimeout(() => {
    if (!g.isConnected) return;
    g.getAnimations().forEach((x) => x.cancel());
    const a = g.animate([
      { transform: `${base} rotate(0)`, opacity: 1, clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)' },
      { transform: `${base} translateY(45%) rotate(28deg) scale(.7)`, opacity: 0, clipPath: 'polygon(0 0, 62% 0, 38% 100%, 0 100%)' },
    ], { duration: 600, easing: 'ease-in', fill: 'forwards' });
    a.onfinish = a.oncancel = () => g.remove();
  }, HIT + 20);

  if (L.took !== null && (!fg || fg.r === 'win')) {
    // 取った: 取られた駒の写しが行き先のマスに残り、滑ってきた駒とぶつかって割れる
    const hidden = !!fg && blind(ownerOf(L.took));
    const g = ghost(tc, L.took, hidden);
    if (hidden) turnTo(g, HAND[handOf(L.took)], 60);
    bang('ポン！');
    breakUp(g);
    const me = fxPiece[L.d];
    if (me && !me.hid) {
      // 伏せた駒で取ったとき、取られた側の画面では、仕掛けた駒も「？」で滑ってきて開いてから化ける（前は滑ってくる間から手が見えていた。2026-11-30 の Codex の点検）
      const hidA = !!fg && blind(ownerOf(s.board[L.d]));
      if (hidA) {
        me.pc.textContent = '？';
        me.pc.classList.add('hid');
        turnTo(me.pc, HAND[fg.a], 60);
      } else me.pc.textContent = HAND[fg ? fg.a : (handOf(L.took) + 2) % 3];
      turnTo(me.pc, HAND[handOf(s.board[L.d])], hidA ? HIT + 200 : HIT + 80); // 開いてから化ける（仕掛けて取られたときの守った駒と同じ間）
    }
  } else if (fg?.r === 'lose') {
    // 仕掛けて取られた: 仕掛けた駒の写しが元のマスから半分近づき、ぶつかって割れる。守った駒は開いてから、仕掛けた駒の手に化ける
    const qa = 1 - ownerOf(s.board[L.d]);
    const hiddenA = blind(qa);
    const g = ghost(fc, qa * 3 + fg.a, hiddenA);
    g.animate([{ transform: 'none' }, { transform: half }], { duration: HIT, easing: 'ease-in', fill: 'forwards' });
    if (hiddenA) turnTo(g, HAND[fg.a], 60, half);
    bang('ポン！');
    breakUp(g, half);
    const def = fxPiece[L.d];
    if (def) {
      const hiddenD = blind(1 - qa);
      def.pc.textContent = hiddenD ? '？' : HAND[fg.t];
      if (hiddenD) { def.pc.classList.add('hid'); turnTo(def.pc, HAND[fg.t], 60); }
      turnTo(def.pc, HAND[fg.a], HIT + 200);
    }
  } else if (fg?.r === 'tie') {
    // あいこ: 仕掛けた駒が半分近づいて戻り、両方開いたまま
    const at = fxPiece[L.f];
    const def = fxPiece[L.d];
    if (at) {
      at.pc.animate([{ transform: 'none' }, { transform: half, offset: 0.5 }, { transform: 'none' }], { duration: HIT * 2, easing: 'ease-in-out' });
      if (blind(ownerOf(s.board[L.f]))) { at.pc.textContent = '？'; at.pc.classList.add('hid'); turnTo(at.pc, HAND[fg.a], 60); }
    }
    if (def && blind(ownerOf(s.board[L.d]))) { def.pc.textContent = '？'; def.pc.classList.add('hid'); turnTo(def.pc, HAND[fg.t], 60); }
    bang('あいこ');
  }
}

export default {
  id: 'sukumi',
  name: '三すくみの駒',
  icon: '✊',
  desc: 'グー・チョキ・パーの駒で、勝てる手の駒だけ取れる。取った駒は取った相手の手に変わる',
  ready: true,
  flip: true, // 盤の向きを変える（⇅）ボタンを出す（main.js）
  keepColor: true, // 続けて遊ぶ間は、その人の色を変えない（util.js の col）
  players: ['赤', '青'],
  settings: [
    { key: 'fuse', label: '伏せ駒', desc: '相手の駒がグー・チョキ・パーのどれか見えない。伏せた駒には手に関係なく仕掛けられ、ぶつかったときに開く。負ける手で仕掛けると逆に取られる', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    PEEK_SETTING,
    CPU_SETTING,
  ],

  // CPU: 読む深さで強さを変える。実測（2026-11-30。強い方の勝ち・負け・引き分け）: ふつう-よわい 24・6・0（30局）、つよい（3手読み）-ふつう 19・1・0（20局）。
  //   同じ強さどうしは先に動く1番手が勝ちやすい（ふつう 27・13、3手読みのつよい 15・5、4手読みのつよい 12・8）ので、つよいは4手読み（1手の最長 約1秒）にした
  cpuDelay(s) { return s.last && (s.last.took !== null || s.last.fight) ? 1100 : undefined; }, // 「ポン！」と割れる駒を見せ終わるまで待つ（2026-12-25）
  cpu(s, p, rules) {
    if (s.fuse) return this.cpuFuse(s, p, rules);
    return boardCpu(this, s, rules, (x) => legalOf(x), score, {
      depth: { weak: 1, normal: 2, strong: 4 }, mistake: { weak: 0.35, normal: 0.1, strong: 0 },
    });
  },
  // 伏せ駒の CPU: 相手の伏せた駒の手をくじで割り振った局面を SAMPLES 通り作り、手ごとに読んだ点数を足して、合計がいちばん高い手にする。
  //   勝ち負けの点はそのままだと大きすぎて「少しでも負ける見込みのある手」を全部避けるので、駒20個ぶん（±2000）に縮めて足す。
  //   読みは何通りぶんもかかるので、つよいは3手読み（1手の最長 約0.25秒）。ふつうを2手読みにすると よわい に勝ち越さなかった（30局ずつ 13・17、18・12）ので、
  //   ふつうも3手読みにして、ときどき適当に打つ割合で弱めた。実測（2026-11-30。強い方の勝ち・負け）: ふつう-よわい 28・12、31・9（40局ずつ）、つよい-ふつう 21・9、20・10（30局ずつ）
  cpuFuse(s, p, rules) {
    const SAMPLES = 6;
    const depth = { weak: 1, normal: 3, strong: 3 };
    const mistake = { weak: 0.35, normal: 0.2, strong: 0 };
    const lv = depth[rules?.cpu] !== undefined ? rules.cpu : 'weak';
    const moves = legalOf(s);
    if (moves.length === 1) return moves[0];
    if (Math.random() < mistake[lv]) return moves[Math.floor(Math.random() * moves.length)];
    const legal = (x) => legalOf(x);
    const sum = moves.map(() => 0);
    for (let k = 0; k < SAMPLES; k++) {
      const view = guessView(s, p);
      moves.forEach((m, i) => {
        const child = this.apply(view, m);
        const next = this.result(child) ? p : this.turn(child);
        const d = depth[lv] - 1;
        const v = next === p ? negamax(this, legal, score, child, d, -Infinity, Infinity, p) : -negamax(this, legal, score, child, d, -Infinity, Infinity, next);
        sum[i] += Math.abs(v) >= 1e5 ? Math.sign(v) * 2000 : v;
      });
    }
    const top = Math.max(...sum);
    const best = moves.filter((m, i) => sum[i] === top);
    return best[Math.floor(Math.random() * best.length)];
  },

  // 伏せ駒では決着まで数えない（本当の手で読むと、伏せた駒が分かってしまうため）
  judge(s) { return s.fuse && !this.result(s) ? null : boardJudge(this, s, (x) => legalOf(x), score, 2, 120); },

  init({ rules = {}, seed = 0 } = {}) {
    // seed は選んでいる駒（ui）を対局ごとに分けるため（伏せ駒のときは並びをまぜるのにも使う）
    if (rules.fuse !== true) return { board: startBoard(), turn: 0, ply: 0, last: null, won: null, seed };
    return { board: startBoard(fuseRows(seed)), turn: 0, ply: 0, last: null, won: null, seed, fuse: true, shown: Array(CELLS).fill(false) };
  },

  turn(s) { return s.turn; },

  apply(s, m) {
    if (s.won || !Number.isInteger(m) || m < 0 || m >= CELLS * CELLS) return null;
    const p = s.turn;
    if (!legalOf(s, p).includes(m)) return null;
    const f = Math.floor(m / CELLS);
    const d = m % CELLS;
    const board = s.board.slice();
    const shown = s.fuse ? s.shown.slice() : null;
    const took = board[d];
    const a = handOf(board[f]);
    const blind = took !== null && s.fuse && !s.shown[d]; // 伏せた駒に仕掛けた
    const t = took === null ? null : handOf(took);
    const r = took === null ? null : beats(a, t) ? 'win' : beats(t, a) ? 'lose' : 'tie';
    let moved = true;
    let lost = null; // 仕掛けて取られた駒
    if (r === 'lose') { // 守った駒がその場で、仕掛けた駒の手に変わる
      board[d] = (1 - p) * 3 + a;
      lost = board[f];
      board[f] = null;
      moved = false;
    } else if (r === 'tie') {
      moved = false;
    } else {
      board[d] = took === null ? board[f] : p * 3 + t; // 取ったら、取られた駒の手に変わる
      board[f] = null;
    }
    if (shown) {
      if (moved) { shown[d] = took !== null || shown[f]; shown[f] = false; } // 取った駒は開く（手は取られた駒の手で、両方に見えていた）
      else { shown[d] = true; shown[f] = r === 'tie'; } // あいこは両方開く。負けたら仕掛けた駒は盤から消える
    }
    const ply = s.ply + 1;
    const has = (q) => board.some((v) => v !== null && ownerOf(v) === q);
    let won = null;
    if (moved && Math.floor(d / N) === goalRow(p)) won = { winner: p, cells: [d], reach: true };
    else if (!has(1 - p)) won = { winner: p, cells: [d], all: true };
    else if (!has(p)) won = { winner: 1 - p, cells: [d], all: true };
    else if (!movesOf(board, 1 - p, shown).length) won = { winner: p, cells: [], stuck: true };
    else if (ply >= MAX_PLY) won = { winner: null, long: true, cells: [] };
    const last = { f, d, took: r === 'lose' ? lost : r === 'tie' ? null : took };
    if (blind) last.fight = { a, t, r };
    const next = { ...s, board, turn: 1 - p, ply, last, won };
    if (shown) next.shown = shown;
    return next;
  },

  noUndo(rules) { return rules?.fuse === true; }, // 伏せ駒があるときは「待った」を出さない（開いた手を見てから打ち直せてしまうため。2026-12-23 本人の決定）
  result(s) { return s.won; },

  sound(a, b, m) { return b.last?.took !== null && b.last?.took !== undefined ? 'punch' : 'place'; },

  info(s) {
    const n = (p) => s.board.filter((v) => v !== null && ownerOf(v) === p).length;
    let html = [0, 1].map((p) => `<b class="pl p${col(p)}">${this.players[col(p)]} ${n(p)}個</b>`).join('　−　');
    const fg = s.last?.fight;
    if (fg) {
      const p = 1 - s.turn; // 仕掛けた人
      const A = `${this.players[col(p)]}の${HAND[fg.a]}`;
      const B = `${this.players[col(1 - p)]}の${HAND[fg.t]}`;
      html += noteLine(fg.r === 'win' ? `${A}が伏せた${B}を取った` : fg.r === 'lose' ? `${A}が、伏せた${B}に取られた` : `${A}と伏せた${B}はあいこで動かない`);
    } else if (s.fuse && !s.won && s.gave === undefined) html += noteLine('');
    if (s.won?.long) html += `<br>${MAX_PLY}手になったので引き分け`;
    else if (s.won?.stuck) html += `<br>${this.players[col(1 - s.won.winner)]}は動かせる駒が無くなった`;
    return html;
  },

  render(root, s, o) {
    const draw = () => this.render(root, s, { ...o, fresh: false }); // 選んだだけの描き直しで、前の手の動きをくり返さない
    const over = !!s.won || s.gave !== undefined;
    const key = `${s.seed}:${s.ply}:${o.me}`; // 種を入れないと、始め直した対局に前に選んだ駒が残る
    if (ui.key !== key) ui = { key, from: null };
    const can = o.canMove && !over;
    const legal = can ? legalOf(s) : [];
    const viewer = over || !Number.isInteger(o.me) ? null : o.me; // 伏せ駒: この画面から手が見えない駒（決着したら全部開く。観戦（-1）はどちらの伏せた駒も見えない。null は同じ画面の対局）
    const moveSlid = s.last && !(s.last.fight && s.last.fight.r !== 'win'); // あいこ・仕掛けて取られたときは、駒は動いていない
    const movable = new Set(legal.map((m) => Math.floor(m / CELLS)));
    const targets = new Set(ui.from === null ? [] : legal.filter((m) => Math.floor(m / CELLS) === ui.from).map((m) => m % CELLS));
    // 自分の辺が下に来るように（観戦と同じ画面の対局では1番手が下。⇅ を押したときは o.view の人）
    const bottom = Number.isInteger(o.view) ? o.view : o.me === 1 ? 1 : 0;
    const cellAt = (k) => (bottom === 0 ? k : CELLS - 1 - k);

    // ぶつかりの動き（下の clashFx）。同じ手を o.fresh のまま描き直しても2回出さない
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fxKey = `${s.seed}:${s.ply}`;
    // 新しい手でない描き直し（「↺ さっきの手」の1手前の画面 など）で覚えを消す。消さないと、さっきの手をもう一度見せるときにぶつからなかった（2026-11-30 の Codex の点検。海戦ゲームの fxKey と同じ）
    if (!o.fresh) clashShown = null;
    const fx =!!(o.fresh && !quiet && s.last && (s.last.took !== null || s.last.fight) && clashShown !== fxKey);
    if (fx) clashShown = fxKey;
    const cellEl = {};
    const fxPiece = {};

    root.innerHTML = '';
    root.className = 'board sk';
    const grid = document.createElement('div');
    grid.className = 'sk-grid';
    for (let k = 0; k < CELLS; k++) {
      const i = cellAt(k);
      const v = s.board[i];
      const isTarget = targets.has(i);
      const isMovable = movable.has(i);
      const cell = document.createElement(isTarget || isMovable ? 'button' : 'div');
      cell.className = 'sk-cell' + (Math.floor(k / N) === 0 ? ' goal-top' : Math.floor(k / N) === N - 1 ? ' goal-bottom' : '');
      if (s.last && (s.last.d === i || s.last.f === i)) cell.classList.add('last');
      if (i === ui.from) cell.classList.add('selected');
      if (isTarget) { cell.classList.add('target'); if (v !== null) cell.classList.add('take'); cell.dataset.drop = i; } // data-drop: つまんだ駒を離せる所
      peekMark(cell, i, o, isTarget, () => ({ f: ui.from, d: null })); // 相手の迷いが見える（main.js の o.peek・o.peekIn）
      if (v !== null) {
        const q = ownerOf(v);
        const pc = document.createElement('span');
        const hid = hiddenTo(s, i, viewer);
        const veiled = !!s.fuse && !over && !s.shown[i]; // まだ伏せてある駒（自分の駒は手を出し、点線の縁で「相手には見えていない」と見せる）
        pc.className = `sk-piece p${col(q)}` + (s.won?.cells?.includes(i) ? ' win' : '') + (hid ? ' hid' : veiled ? ' veil' : '');
        pc.textContent = hid ? '？' : HAND[handOf(v)];
        const moved = moveSlid && s.last.d === i;
        pc.dataset.fly = moved ? `mv:${s.ply}` : `sq:${i}`;
        if (moved) {
          Object.assign(pc.dataset, { flyFrom: `sq:${s.last.f}`, flySlide: '' });
          pc.dataset.last = 'still'; // 決め手のスロー（main.js の slowFinish）
          if (o.fresh && s.last.took !== null && !fx) pc.classList.add('morph'); // 取って手が変わった
        } else if (o.fresh && s.last?.fight && (s.last.d === i || s.last.f === i)) {
          if (!fx) pc.classList.add('morph'); // 伏せた駒とぶつかって開いた（あいこ・仕掛けて取られた）
          if (s.last.d === i) pc.dataset.last = 'still';
        }
        if (fx && (s.last.d === i || s.last.f === i)) fxPiece[i] = { pc, hid };
        cell.setAttribute('aria-label', hid ? `${this.players[col(q)]}の伏せた駒` : `${this.players[col(q)]}の${HAND_NAME[handOf(v)]}`);
        cell.append(pc);
      }
      cellEl[i] = cell;
      if (isTarget || isMovable) {
        cell.type = 'button';
        if (v === null) cell.setAttribute('aria-label', `${Math.floor(i / N) + 1}段目 ${i % N + 1}列目へ動かす`);
        cell.onclick = () => {
          if (justDragged()) return;
          if (isTarget) { const f = ui.from; ui = { ...ui, from: null }; o.onMove(f * CELLS + i); return; }
          ui = { ...ui, from: ui.from === i ? null : i };
          draw();
        };
        // 指でつまんで動かす（util.js の grabbable）
        if (isMovable) grabbable(cell, { piece: () => cell.querySelector('.sk-piece'), pick: () => { ui = { ...ui, from: i }; draw(); }, drop: (t) => { if (t !== null && ui.from === i) { ui = { ...ui, from: null }; o.onMove(i * CELLS + Number(t)); } } });
      }
      grid.append(cell);
    }
    grid.style.setProperty('--gt', `var(--p${col(bottom)})`); // 上の段は下の人のゴール
    grid.style.setProperty('--gb', `var(--p${col(1 - bottom)})`);
    root.append(grid);
    if (fx) clashFx(s, cellEl, fxPiece, viewer, bottom);
    o.peek?.({ f: ui.from, d: null, a: null }); // 相手の迷いが見える: いまの選びを知らせる
  },
};
