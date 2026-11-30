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

import { CPU_SETTING, PEEK_SETTING, peekMark, boardCpu, boardJudge, grabbable, justDragged, col } from './util.js';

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

export function startBoard() {
  const b = Array(CELLS).fill(null);
  ROW0.forEach((t, c) => {
    b[(N - 1) * N + c] = t; // 1番手（席0）
    b[CELLS - 1 - ((N - 1) * N + c)] = 3 + t; // 2番手（席1）。点対称
  });
  return b;
}

// 席 p が打てる手
export function movesOf(b, p) {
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
      if (w === null || (ownerOf(w) !== p && beats(handOf(v), handOf(w)))) out.push(f * CELLS + d);
    }
  }
  return out;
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

export default {
  id: 'sukumi',
  name: '三すくみの駒',
  icon: '✊',
  desc: 'グー・チョキ・パーの駒で、勝てる手の駒だけ取れる。取った駒は取った相手の手に変わる',
  ready: true,
  flip: true, // 盤の向きを変える（⇅）ボタンを出す（main.js）
  keepColor: true, // 続けて遊ぶ間は、その人の色を変えない（util.js の col）
  players: ['赤', '青'],
  settings: [PEEK_SETTING, CPU_SETTING],

  // CPU: 読む深さで強さを変える。実測（2026-11-30。強い方の勝ち・負け・引き分け）: ふつう-よわい 24・6・0（30局）、つよい（3手読み）-ふつう 19・1・0（20局）。
  //   同じ強さどうしは先に動く1番手が勝ちやすい（ふつう 27・13、3手読みのつよい 15・5、4手読みのつよい 12・8）ので、つよいは4手読み（1手の最長 約1秒）にした
  cpu(s, p, rules) {
    return boardCpu(this, s, rules, (x) => movesOf(x.board, x.turn), score, {
      depth: { weak: 1, normal: 2, strong: 4 }, mistake: { weak: 0.35, normal: 0.1, strong: 0 },
    });
  },

  judge(s) { return boardJudge(this, s, (x) => movesOf(x.board, x.turn), score, 2, 120); },

  init({ seed = 0 } = {}) {
    return { board: startBoard(), turn: 0, ply: 0, last: null, won: null, seed }; // seed は選んでいる駒（ui）を対局ごとに分けるためだけ（ルールには使わない）
  },

  turn(s) { return s.turn; },

  apply(s, m) {
    if (s.won || !Number.isInteger(m) || m < 0 || m >= CELLS * CELLS) return null;
    const p = s.turn;
    if (!movesOf(s.board, p).includes(m)) return null;
    const f = Math.floor(m / CELLS);
    const d = m % CELLS;
    const board = s.board.slice();
    const took = board[d];
    board[d] = took === null ? board[f] : p * 3 + handOf(took); // 取ったら、取られた駒の手に変わる
    board[f] = null;
    const ply = s.ply + 1;
    let won = null;
    if (Math.floor(d / N) === goalRow(p)) won = { winner: p, cells: [d], reach: true };
    else if (!board.some((v) => v !== null && ownerOf(v) === 1 - p)) won = { winner: p, cells: [d], all: true };
    else if (!movesOf(board, 1 - p).length) won = { winner: p, cells: [], stuck: true };
    else if (ply >= MAX_PLY) won = { winner: null, long: true, cells: [] };
    return { ...s, board, turn: 1 - p, ply, last: { f, d, took }, won };
  },

  result(s) { return s.won; },

  sound(a, b, m) { return b.last?.took !== null && b.last?.took !== undefined ? 'punch' : 'place'; },

  info(s) {
    const n = (p) => s.board.filter((v) => v !== null && ownerOf(v) === p).length;
    let html = [0, 1].map((p) => `<b class="pl p${col(p)}">${this.players[col(p)]} ${n(p)}個</b>`).join('　−　');
    if (s.won?.long) html += `<br>${MAX_PLY}手になったので引き分け`;
    else if (s.won?.stuck) html += `<br>${this.players[col(1 - s.won.winner)]}は動かせる駒が無くなった`;
    return html;
  },

  render(root, s, o) {
    const draw = () => this.render(root, s, o);
    const over = !!s.won || s.gave !== undefined;
    const key = `${s.seed}:${s.ply}:${o.me}`; // 種を入れないと、始め直した対局に前に選んだ駒が残る
    if (ui.key !== key) ui = { key, from: null };
    const can = o.canMove && !over;
    const legal = can ? movesOf(s.board, s.turn) : [];
    const movable = new Set(legal.map((m) => Math.floor(m / CELLS)));
    const targets = new Set(ui.from === null ? [] : legal.filter((m) => Math.floor(m / CELLS) === ui.from).map((m) => m % CELLS));
    // 自分の辺が下に来るように（観戦と同じ画面の対局では1番手が下。⇅ を押したときは o.view の人）
    const bottom = Number.isInteger(o.view) ? o.view : o.me === 1 ? 1 : 0;
    const cellAt = (k) => (bottom === 0 ? k : CELLS - 1 - k);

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
        pc.className = `sk-piece p${col(q)}` + (s.won?.cells?.includes(i) ? ' win' : '');
        pc.textContent = HAND[handOf(v)];
        const moved = s.last && s.last.d === i;
        pc.dataset.fly = moved ? `mv:${s.ply}` : `sq:${i}`;
        if (moved) {
          Object.assign(pc.dataset, { flyFrom: `sq:${s.last.f}`, flySlide: '' });
          pc.dataset.last = 'still'; // 決め手のスロー（main.js の slowFinish）
          if (o.fresh && s.last.took !== null) pc.classList.add('morph'); // 取って手が変わった
        }
        cell.setAttribute('aria-label', `${this.players[col(q)]}の${HAND_NAME[handOf(v)]}`);
        cell.append(pc);
      }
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
    o.peek?.({ f: ui.from, d: null, a: null }); // 相手の迷いが見える: いまの選びを知らせる
  },
};
