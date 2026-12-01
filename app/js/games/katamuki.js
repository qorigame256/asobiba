// 傾ける盤（2026-12-01 本人が選んだ、Claude が考えた独自ルール）。2〜4人（詳細設定「人数」）。
// 自分の番に「空いたマスに石を1つ置く」か「盤を上下左右のどれかに傾ける（全部の石がその向きの端まで滑る）」。自分の色を4つ並べたら勝ち。
//
// 本人が決めた分かれ目（2026-12-01。どれも Claude の推奨どおり）:
//   傾けた結果、傾けた人とほかの人の4つ並びが同時にできたら、傾けた人の勝ち。傾けた人が並ばず、ほかの人だけが並んだら、その人の勝ち。
//   だれも並ばずに盤が埋まったら、3つの並び（同じ色が3つ続く所。4つ続く所は2つと数える）がいちばん多い人の勝ち（3〜4人で引き分けが多かったため）。
// Claude の判断:
//   盤は 2人 5×5・3人 6×6・4人 8×8。2人 6×6 では つよいどうしで1番手が 20局全勝・ふつうどうしで 51勝9敗（3手読みで1番手の勝ち筋が早く見つかる）、
//   7×7 は 20勝0敗・55勝5敗とさらに偏ったが、5×5 では つよいどうし 22勝18敗・ふつうどうし 68勝28敗・引き分け4 だった。
//   3人は 6×6 のふつうどうしで 21・18・20勝（7×7 は 25・18・17勝で、つよいどうしは引き分けが3割）。4人は 8×8 のふつうどうしで 24・14・9・11勝・引き分け2
//   （7×7 は 20・13・5・11勝・引き分け11）。どれも 2026-12-01 の実測。
//   石は空いたマスならどこにでも置ける。傾ける手は、1つも石が動かない向きには打てない（盤が埋まると打てる手が無くなり、そこで終わる）。
//   傾けてほかの人が2人以上同時に並んだら、傾けた人の次の番から順に数えて最初の人の勝ち。
//   手数の上限（2人 50・3人 72・4人 128 手。盤のマスの数の2倍）でも終わり、盤が埋まったときと同じく3つの並びの数で決める（傾け合いで終わらなくならないように）。
//   3つの並びの数も並んだら引き分け。3〜4人の順位の点には3つの並びの数（scores）を使う。
//
// 局面: { n, k: 一辺, board: マスごとの石の持ち主の席（空きは null）, ids: マスごとの石の番号（置いた手の番号。滑る動きの目印）, turn, ply,
//   last: { c: 置いたマス } | { d: 傾けた向き, moved: 動いた石の数 } | null, won, seed }。
// 手 = マスの番号（段*k+列。段0が一番上）か、TILT + 向き（0 上・1 下・2 左・3 右）。

import { CPU_SETTING, TAP_PEEK_SETTING, boardCpu, boardJudge, winLine, col } from './util.js';

export const SIZE = { 2: 5, 3: 6, 4: 8 };
export const TILT = 1000;
export const NEED = 4;
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]]; // 上・下・左・右（dr, dc）
const DIR_NAME = ['上', '下', '左', '右'];
const ARROW = ['▲', '▼', '◀', '▶'];
export const maxPly = (k) => k * k * 2;

// 盤を向き d へ傾けたあとの { board, ids, moved: 動いた石の数 }
export function tiltBoard(k, board, ids, d) {
  const [dr, dc] = DIRS[d];
  const nb = new Array(k * k).fill(null);
  const ni = new Array(k * k).fill(null);
  let moved = 0;
  for (let line = 0; line < k; line++) {
    // 進む先の端から順のマス
    const cells = [];
    for (let i = 0; i < k; i++) {
      const t = dr === 1 || dc === 1 ? k - 1 - i : i;
      cells.push(dr !== 0 ? t * k + line : line * k + t);
    }
    let j = 0;
    for (const x of cells) {
      if (board[x] === null) continue;
      const to = cells[j++];
      nb[to] = board[x];
      ni[to] = ids[x];
      if (to !== x) moved++;
    }
  }
  return { board: nb, ids: ni, moved };
}

// 長さ len の並びの窓（マスの番号の列）
const winCache = new Map();
function windowsOf(k, len) {
  const key = k * 10 + len;
  if (!winCache.has(key)) {
    const out = [];
    for (let r = 0; r < k; r++) for (let c = 0; c < k; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const er = r + dr * (len - 1);
        const ec = c + dc * (len - 1);
        if (er < 0 || er >= k || ec < 0 || ec >= k) continue;
        out.push(Array.from({ length: len }, (_, i) => (r + dr * i) * k + c + dc * i));
      }
    }
    winCache.set(key, out);
  }
  return winCache.get(key);
}
// 席 p の4つ並びのマス（全部。無ければ空）
export function linesOf(k, board, p) {
  const set = new Set();
  for (const w of windowsOf(k, NEED)) if (w.every((x) => board[x] === p)) for (const x of w) set.add(x);
  return [...set];
}
// 席 p の4つ並びの1本目（線を引く。端から順のマス）
export function firstLine(k, board, p) {
  return windowsOf(k, NEED).find((w) => w.every((x) => board[x] === p)) ?? [];
}
// 席ごとの3つの並びの数（盤が埋まったときの決め方）
export function threesOf(n, k, board) {
  const sc = new Array(n).fill(0);
  for (const w of windowsOf(k, 3)) {
    const v = board[w[0]];
    if (v !== null && board[w[1]] === v && board[w[2]] === v) sc[v]++;
  }
  return sc;
}

// 打てる手（空いたマス・石が動く向き）
export function legalOf(s) {
  if (s.won) return [];
  const out = [];
  for (let i = 0; i < s.board.length; i++) if (s.board[i] === null) out.push(i);
  for (let d = 0; d < 4; d++) if (tiltBoard(s.k, s.board, s.ids, d).moved) out.push(TILT + d);
  return out;
}

// 決着のときの勝ち（盤が埋まったか手数の上限）: 3つの並びの数で決める
function byThrees(s, board, why) {
  const sc = threesOf(s.n, s.k, board);
  const top = Math.max(...sc);
  const ws = sc.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0);
  return { winner: ws.length === 1 ? ws[0] : null, cells: [], scores: sc, [why]: true };
}

/* ---------- CPU ---------- */

// p から見た点数（4つの窓ごとに、ほかの色が無ければ自分の数で足し、自分の色が無くほかの1人の色だけなら引く）
const W = [0, 1, 6, 30];
export function score(s, p) {
  let v = 0;
  for (const w of windowsOf(s.k, NEED)) {
    let mine = 0;
    let other = 0;
    let who = -1;
    let mixed = false;
    for (const x of w) {
      const q = s.board[x];
      if (q === null) continue;
      if (q === p) mine++;
      else { if (who >= 0 && who !== q) mixed = true; who = q; other++; }
    }
    if (mine && !other) v += W[mine];
    else if (other && !mine && !mixed) v -= W[other] * (s.n > 2 ? 0.8 : 1);
  }
  return v;
}

// 3〜4人の CPU: 勝てる手があれば打つ。ほかの人に次の番で勝たれる手は避ける（ふつうは次の人だけ、つよいは全員を見る）。あとは点数の良い手。
// よわいは 5割、ふつうは 15% を適当に打つ。
const LEVEL = { weak: { slip: 0.5, look: 0 }, normal: { slip: 0.15, look: 1 }, strong: { slip: 0, look: 9 } };
function multiCpu(game, s, rules) {
  const lv = LEVEL[rules?.cpu] ?? LEVEL.weak;
  const p = s.turn;
  const ms = legalOf(s);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const kids = ms.map((m) => ({ m, t: game.apply(s, m) })).filter((x) => x.t);
  const wins = kids.filter((x) => x.t.won?.winner === p);
  if (wins.length) return pick(wins).m;
  if (Math.random() < lv.slip) return pick(kids).m;
  const safe = kids.filter(({ t }) => {
    if (t.won) return t.won.winner === p || t.won.winner === null;
    for (let i = 1; i <= Math.min(lv.look, s.n - 1); i++) {
      const q = (p + i) % s.n;
      const tq = { ...t, turn: q };
      if (legalOf(tq).some((m) => game.apply(tq, m)?.won?.winner === q)) return false;
    }
    return true;
  });
  const pool = safe.length ? safe : kids;
  let best = -Infinity;
  let top = [];
  for (const { m, t } of pool) {
    const v = t.won ? 0 : score(t, p);
    if (v > best) { best = v; top = [m]; } else if (v === best) top.push(m);
  }
  return pick(top);
}

let ui = { key: null, tipped: null }; // 盤を傾ける動きを出した手（描き直しで動きをくり返さないように）

export default {
  id: 'katamuki',
  name: '傾ける盤',
  icon: '🛝',
  desc: '石を置くか、盤を傾けて全部の石を滑らせる。自分の色を4つ並べたら勝ち。2〜4人',
  ready: true,
  keepColor: true, // 続けて遊ぶ間は、その人の色を変えない（util.js の col）
  players: ['赤', '青', '緑', '紫'],
  seatCount(rules) { return rules?.players ?? 2; },
  settings: [
    { key: 'players', label: '人数', desc: '順番に打つ人数（盤は 2人 5×5・3人 6×6・4人 8×8）', def: 2, choices: [[2, '2人'], [3, '3人'], [4, '4人']] },
    TAP_PEEK_SETTING,
    CPU_SETTING,
  ],

  // CPU: 2人は何手先まで読むかで強さを変える（boardCpu）。3〜4人は multiCpu（2人用の読みは3人以上で使えないため）
  cpu(s, p, rules) {
    if (s.n > 2) return multiCpu(this, s, rules);
    return boardCpu(this, s, rules, legalOf, score, {
      depth: { weak: 1, normal: 2, strong: 3 }, mistake: { weak: 0.4, normal: 0.12, strong: 0 },
    });
  },

  // 形勢（util.js の boardJudge）: 2人だけ。4つの窓の数え方を2手先まで読む
  judge(s) { return s.n === 2 ? boardJudge(this, s, legalOf, score, 2, 40) : null; },

  init({ rules = {}, seed = 0 } = {}) {
    const n = [2, 3, 4].includes(rules.players) ? rules.players : 2;
    const k = SIZE[n];
    return { n, k, board: new Array(k * k).fill(null), ids: new Array(k * k).fill(null), turn: 0, ply: 0, last: null, won: null, seed };
  },

  turn(s) { return s.turn; },

  apply(s, m) {
    if (s.won || !Number.isInteger(m)) return null;
    const p = s.turn;
    let board;
    let ids;
    let last;
    if (m >= TILT && m < TILT + 4) {
      const t = tiltBoard(s.k, s.board, s.ids, m - TILT);
      if (!t.moved) return null;
      ({ board, ids } = t);
      last = { d: m - TILT, moved: t.moved };
    } else {
      if (m < 0 || m >= s.k * s.k || s.board[m] !== null) return null;
      board = s.board.slice();
      ids = s.ids.slice();
      board[m] = p;
      ids[m] = s.ply;
      last = { c: m };
    }
    const ply = s.ply + 1;
    const t = { ...s, board, ids, turn: (p + 1) % s.n, ply, last, won: null };
    // 4つ並び: 打った人が先。打った人が並ばなければ、次の番から順に最初に並んでいる人
    for (let i = 0; i < s.n; i++) {
      const q = (p + i) % s.n;
      const cells = linesOf(s.k, board, q);
      if (cells.length) { t.won = { winner: q, cells, scores: threesOf(s.n, s.k, board) }; return t; }
    }
    if (!board.includes(null)) t.won = byThrees(s, board, 'full');
    else if (ply >= maxPly(s.k)) t.won = byThrees(s, board, 'long');
    return t;
  },

  result(s) { return s.won; },

  sound(prev, s, m) { return m >= TILT ? 'stone' : 'place'; }, // 傾けたときは石がこすれる音（Claude の判断。本人はまだ聞いていない）

  info(s) {
    const over = !!s.won || s.gave !== undefined;
    const th = threesOf(s.n, s.k, s.board);
    const empty = s.board.filter((v) => v === null).length;
    // 3つの並びの数（盤が埋まったときの決め方）。人ごとの区切りの所でだけ折り返す（.ktm-th）
    let html = '<small>3つ並び</small> ' + Array.from({ length: s.n }, (_, p) => `<b class="pl ktm-th p${col(p)}">${this.players[col(p)]} ${th[p]}</b>`).join(' ');
    if (s.won?.full) html += '<br>盤が埋まったので、3つの並びの数で決めた';
    else if (s.won?.long) html += `<br>${maxPly(s.k)}手になったので、3つの並びの数で決めた`;
    else if (!over) html += `　<small class="ktm-left">空き ${empty}マス</small>`;
    return html;
  },

  render(root, s, o) {
    const over = !!s.won || s.gave !== undefined;
    const can = o.canMove && !over;
    const legal = new Set(can ? legalOf(s) : []);
    const win = new Set(s.won?.cells ?? []);
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    root.innerHTML = '';
    root.className = 'board ktm';
    root.style.setProperty('--k', s.k);
    const frame = document.createElement('div');
    frame.className = 'ktm-frame';
    // 傾けるボタン（盤の上下左右）。押すとその向きへ傾ける。石が1つも動かない向きは押せない
    const tiltBtn = (d) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `ktm-tilt d${d}` + (s.last?.d === d && !over ? ' last' : '');
      b.textContent = ARROW[d];
      b.setAttribute('aria-label', `${DIR_NAME[d]}へ傾ける`);
      b.title = `${DIR_NAME[d]}へ傾ける`;
      if (legal.has(TILT + d)) b.onclick = () => o.onMove(TILT + d);
      else b.disabled = true;
      return b;
    };
    const grid = document.createElement('div');
    grid.className = 'ktm-grid';
    grid.style.setProperty('--pt', `var(--p${col(s.turn)})`); // 置ける所の印に使う、番の人の色
    // 傾けた手が届いたら、盤がその向きへ一度傾いて戻る（石は flyPlay が前の位置から滑らせる）
    const tipKey = `${s.seed}:${s.ply}`;
    if (o.fresh && s.last?.d !== undefined && !quiet && ui.tipped !== tipKey) {
      ui = { ...ui, tipped: tipKey };
      grid.classList.add('tip', 'tip' + s.last.d);
    }
    const line1 = s.won?.cells?.length ? firstLine(s.k, s.board, s.won.winner) : [];
    const winEls = [];
    for (let i = 0; i < s.k * s.k; i++) {
      const v = s.board[i];
      const isPlace = legal.has(i);
      const cell = document.createElement(isPlace ? 'button' : 'div');
      cell.className = 'ktm-cell' + (isPlace ? ' playable' : '');
      if (s.last?.c === i) cell.classList.add('last');
      if (v !== null) {
        const st = document.createElement('span');
        st.className = 'ktm-stone p' + col(v) + (win.has(i) ? ' win' : '');
        st.dataset.fly = 'kt:' + s.ids[i]; // 傾けたとき、同じ番号の石を前の位置から滑らせる（main.js の flyPlay）
        if (s.last?.c === i) {
          st.dataset.last = ''; // 決め手のスロー（main.js の slowFinish）: 置いた石が落ちてくる
          if (o.fresh) st.classList.add('pop');
        } else if (s.last?.d !== undefined && line1[0] === i) st.dataset.last = 'still'; // 傾けて決まったら、並びの端の石へ寄せるだけ
        cell.append(st);
        cell.setAttribute('aria-label', `${this.players[col(v)]}の石`);
      }
      if (line1.includes(i)) winEls.push([line1.indexOf(i), cell]);
      if (isPlace) {
        cell.type = 'button';
        cell.setAttribute('aria-label', `${Math.floor(i / s.k) + 1}段目 ${i % s.k + 1}列目に置く`);
        cell.onclick = () => o.onMove(i);
      }
      grid.append(cell);
    }
    frame.append(tiltBtn(0), tiltBtn(2), grid, tiltBtn(3), tiltBtn(1));
    root.append(frame);
    const lineEls = winEls.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    if (lineEls.length) winLine(grid, lineEls, o.fresh, 'ktm:' + line1.join(','), s.last?.d !== undefined ? 520 : 420);
  },
};
