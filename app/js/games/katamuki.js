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
//
// 「くぎ石」（2026-12-01 の51回目の案。本人が選んだ。詳細設定 pin、最初は なし）: 1人1回、置く石を「くぎ石」にできる。くぎ石は盤を傾けても滑らず、
// ほかの石はその手前で止まる。
// Claude の判断: くぎ石の手 = PIN + マス。いつ使うかは自由で、使ったら取り消せない（ほかの石と同じく並びに数える。持ち主も変わらない）。
//   くぎ石を飛び越して滑ることはない（くぎ石の向こう側の石は、くぎ石のすぐ後ろで止まる）。石が1つも動かない向きに傾けられないのは今までどおり。
//   ありのときだけ局面に pin: [席ごとのくぎ石のマス か null] を持つ（なしなら今までと同じ局面）。くぎ石は動かないので、マスの番号のまま持てる。
//   CPU は、くぎ石を使える間は点数に少し足して（PIN_KEEP）、得になる所でだけ使う（同じ値打ちなら早くに使ってしまわないように）。
// 本人の選択（2026-12-01。Claude の推奨）: 盤のまん中（一辺が奇数なら中央の1マス、偶数なら中央の4マス。centerOf）にはくぎ石を置けない。
//   作ってつよいどうし（2人）で測ると、1番手が1手目にまん中へくぎ石を置けば 30勝0敗だった（まん中のとなり 5勝25敗・ななめ 0勝30敗・まん中のふつうの石 8勝22敗）。

import { CPU_SETTING, TAP_PEEK_SETTING, boardCpu, boardJudge, winLine, col } from './util.js';

export const SIZE = { 2: 5, 3: 6, 4: 8 };
export const TILT = 1000;
export const PIN = 2000; // くぎ石の手 = PIN + マス
export const NEED = 4;
const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]]; // 上・下・左・右（dr, dc）
const DIR_NAME = ['上', '下', '左', '右'];
const ARROW = ['▲', '▼', '◀', '▶'];
export const maxPly = (k) => k * k * 2;

// 局面のくぎ石のマス（無ければ空）
export const pinsOf = (s) => (s.pin ? s.pin.filter((c) => c !== null) : []);
// くぎ石を置けない盤のまん中（2026-12-01 本人の選択。一辺が奇数なら中央の1マス、偶数なら中央の4マス）
export function centerOf(k) {
  const h = Math.floor(k / 2);
  return k % 2 ? [h * k + h] : [(h - 1) * k + h - 1, (h - 1) * k + h, h * k + h - 1, h * k + h];
}

// 盤を向き d へ傾けたあとの { board, ids, moved: 動いた石の数 }。pins（くぎ石のマス）の石は動かず、ほかの石はその手前で止まる
export function tiltBoard(k, board, ids, d, pins = []) {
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
    for (let i = 0; i < k; i++) {
      const x = cells[i];
      if (board[x] === null) continue;
      if (pins.length && pins.includes(x)) { nb[x] = board[x]; ni[x] = ids[x]; j = i + 1; continue; } // くぎ石: その場に残り、うしろの石はそのすぐ手前まで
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
  const pins = pinsOf(s);
  for (let d = 0; d < 4; d++) if (tiltBoard(s.k, s.board, s.ids, d, pins).moved) out.push(TILT + d);
  if (s.pin && s.pin[s.turn] === null) {
    const mid = centerOf(s.k);
    for (let i = 0; i < s.board.length; i++) if (s.board[i] === null && !mid.includes(i)) out.push(PIN + i);
  }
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
  if (s.pin) for (let q = 0; q < s.n; q++) if (s.pin[q] === null) v += q === p ? PIN_KEEP : -PIN_KEEP / (s.n - 1);
  return v;
}
// くぎ石を使わずに持っている値打ち（CPU の点数）。まん中を禁じたあと、つよいどうし2人（60局）で 3 → 1番手 12勝・2番手 48勝、10 → 18・42、30 → 41・19
// （くぎ石なしは 38・22）、ふつうどうし（100局）で 30 → 75・23・引き分け2（なしは60局で 46・14）。なしに一番近い 30 にした（2026-12-01）
const PIN_KEEP = 30;

// 3〜4人の CPU: 勝てる手があれば打つ。ほかの人に次の番で勝たれる手は避ける（ふつうは次の人だけ、つよいは全員を見る）。あとは点数の良い手。
// よわいは 5割、ふつうは 15% を適当に打つ。
const LEVEL = { weak: { slip: 0.5, look: 0 }, normal: { slip: 0.15, look: 1 }, strong: { slip: 0, look: 9 } };
function multiCpu(game, s, rules) {
  const lv = LEVEL[rules?.cpu] ?? LEVEL.weak;
  const p = s.turn;
  // くぎ石の手は、その場ではふつうに置く手と同じ盤になるので、読むのはふつうの手だけ（8×8 で手が倍になり、つよいの1手が数秒かかった）。決めた手をあとで pinOrNot でくぎ石にする
  const plain = (t) => legalOf(t).filter((m) => m < PIN);
  const ms = plain(s);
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
      if (plain(tq).some((m) => game.apply(tq, m)?.won?.winner === q)) return false;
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
  return pinOrNot(s, pick(top));
}
// 3〜4人の CPU のくぎ石: 置く石で、自分の色だけの4つの窓に自分の石が3つそろうなら、その石をくぎ石にする（傾けられて崩されないように）
function pinOrNot(s, m) {
  if (!s.pin || s.pin[s.turn] !== null || m >= TILT || centerOf(s.k).includes(m)) return m;
  const p = s.turn;
  const b = s.board.slice();
  b[m] = p;
  return windowsOf(s.k, NEED).some((w) => w.includes(m) && w.filter((x) => b[x] === p).length === 3 && w.every((x) => b[x] === p || b[x] === null)) ? PIN + m : m;
}

let ui = { key: null, tipped: null, pin: false }; // tipped: 盤を傾ける動きを出した手（描き直しで動きをくり返さないように）。pin: 「くぎ石で置く」を押しているか（key の手の間だけ）

/* ---------- 演出（2026-12-01 の UI・UX の16回目。本人が「おすすめ5つを作る」と選んだうちの4つ） ---------- */
// Claude の判断:
//   前の局面は局面から作り直せない（傾けると元の位置が分からない）ので、画面に出した最後の盤を覚えておき（seen）、
//   届いた手がその次の手のときだけ、前の盤と比べる演出（滑る長さ・新しい3つ並び）を出す。待った・ふりかえり・入り直しでは出さない。
//   「2回押して置く」の薄い石（main.js の ghostOne）は画面に付いていない入れ物に描くので、覚えない（root.isConnected で見分ける）。
let seen = null; // { key: 種:手数, board, ids }
const SLIDE_MS = (dist) => 90 + 95 * dist; // 滑ったマスの数だけ長く（5×5 の端から端で 470ms、8×8 で 755ms）
const SLIDE_EASE = 'cubic-bezier(.45, 0, .95, .7)'; // 傾いた盤を転がるので、だんだん速く
// 盤を d へ傾けたとき、動いた石の番号ごとに { dist: 滑ったマスの数, hit: ぶつかって止まった相手のマス（新しい盤の。壁なら null） }（tiltBoard と同じ数え方）
function slidesOf(k, board, ids, d, pins) {
  const [dr, dc] = DIRS[d];
  const out = new Map();
  for (let line = 0; line < k; line++) {
    const cells = [];
    for (let i = 0; i < k; i++) {
      const t = dr === 1 || dc === 1 ? k - 1 - i : i;
      cells.push(dr !== 0 ? t * k + line : line * k + t);
    }
    let j = 0;
    for (let i = 0; i < k; i++) {
      const x = cells[i];
      if (board[x] === null) continue;
      if (pins.includes(x)) { j = i + 1; continue; }
      const slot = j++;
      if (slot !== i) out.set(ids[x], { dist: i - slot, hit: slot > 0 ? cells[slot - 1] : null });
    }
  }
  return out;
}
// 3つ並び（窓）ごとの { p: 席, w: マス, sig: 石の番号の組 }（threesOf と同じ数え方。4つ続く所は2つ）
function threeRuns(k, board, ids) {
  const out = [];
  for (const w of windowsOf(k, 3)) {
    const v = board[w[0]];
    if (v !== null && board[w[1]] === v && board[w[2]] === v) out.push({ p: v, w, sig: w.map((x) => ids[x]).sort((a, b) => a - b).join(',') });
  }
  return out;
}
// 盤（.ktm-grid）に重ねる線の入れ物。マスの間（3px）は無いものとして、盤の中を k×k の目で測る（ずれは 1px ほど）
function overlay(grid, k) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'ktm-ov');
  svg.setAttribute('data-noghost', ''); // 盤の子の数を比べる所（main.js の ghostOne・cellsOf）では数えない
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', `0 0 ${k} ${k}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  grid.append(svg);
  return (w, p, cls) => {
    const [a, b] = [w[0], w[w.length - 1]];
    const ln = document.createElementNS(NS, 'line');
    ln.setAttribute('x1', (a % k) + 0.5); ln.setAttribute('y1', Math.floor(a / k) + 0.5);
    ln.setAttribute('x2', (b % k) + 0.5); ln.setAttribute('y2', Math.floor(b / k) + 0.5);
    ln.setAttribute('class', `${cls} p${col(p)}`);
    svg.append(ln);
    return ln;
  };
}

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
    { key: 'pin', label: 'くぎ石', desc: '1人1回、置く石を「くぎ石」にできる。くぎ石は盤を傾けても滑らず、ほかの石はその手前で止まる', def: false, choices: [[false, 'なし'], [true, 'あり']] },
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
    const s = { n, k, board: new Array(k * k).fill(null), ids: new Array(k * k).fill(null), turn: 0, ply: 0, last: null, won: null, seed };
    return rules.pin === true ? { ...s, pin: new Array(n).fill(null) } : s;
  },

  turn(s) { return s.turn; },

  apply(s, m) {
    if (s.won || !Number.isInteger(m)) return null;
    const p = s.turn;
    let board;
    let ids;
    let last;
    let pin = s.pin;
    if (m >= TILT && m < TILT + 4) {
      const t = tiltBoard(s.k, s.board, s.ids, m - TILT, pinsOf(s));
      if (!t.moved) return null;
      ({ board, ids } = t);
      last = { d: m - TILT, moved: t.moved };
    } else {
      const isPin = m >= PIN;
      const c = isPin ? m - PIN : m;
      if (c < 0 || c >= s.k * s.k || s.board[c] !== null) return null;
      if (isPin) {
        if (!s.pin || s.pin[p] !== null || centerOf(s.k).includes(c)) return null;
        pin = s.pin.map((v, i) => (i === p ? c : v));
      }
      board = s.board.slice();
      ids = s.ids.slice();
      board[c] = p;
      ids[c] = s.ply;
      last = { c };
    }
    const ply = s.ply + 1;
    const t = { ...s, board, ids, turn: (p + 1) % s.n, ply, last, won: null };
    if (pin) t.pin = pin;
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

  sound(prev, s, m) { return m >= TILT && m < TILT + 4 ? 'stone' : 'place'; }, // 傾けたときは石がこすれる音（Claude の判断。本人はまだ聞いていない）

  info(s) {
    const over = !!s.won || s.gave !== undefined;
    const th = threesOf(s.n, s.k, s.board);
    const empty = s.board.filter((v) => v === null).length;
    // 3つの並びの数（盤が埋まったときの決め方）。人ごとの区切りの所でだけ折り返す（.ktm-th）
    // data-roll: 3つ並びの数が変わったら数字が回り「+1」「−1」が浮かぶ（main.js の rollNums。2026-12-01 の UI・UX の16回目。決着の数え上げの間は render が待たせる）
    let html = '<small>3つ並び</small> ' + Array.from({ length: s.n }, (_, p) => `<b class="pl ktm-th p${col(p)}">${this.players[col(p)]} <span data-roll="ktm${p}" data-v="${th[p]}">${th[p]}</span></b>`).join(' ');
    if (s.won?.full) html += '<br>盤が埋まったので、3つの並びの数で決めた';
    else if (s.won?.long) html += `<br>${maxPly(s.k)}手になったので、3つの並びの数で決めた`;
    else if (!over) html += `　<small class="ktm-left">空き ${empty}マス</small>`;
    // くぎ石（詳細設定 pin）: まだ使っていない人
    if (s.pin && !over) {
      const can = Array.from({ length: s.n }, (_, p) => p).filter((p) => s.pin[p] === null);
      html += '<br><small>📌 くぎ石 ' + (can.length ? can.map((p) => `<b class="pl p${col(p)}">${this.players[col(p)]}</b>`).join('・') + ' が使える' : 'は全員使った') + '</small>';
    }
    return html;
  },

  render(root, s, o) {
    const over = !!s.won || s.gave !== undefined;
    const can = o.canMove && !over;
    const legal = new Set(can ? legalOf(s) : []);
    const win = new Set(s.won?.cells ?? []);
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    // くぎ石（詳細設定 pin）: 「くぎ石で置く」を押している間は、置く石がくぎ石になる。手が進んだら外す（押せる画面のときだけ覚え直す。灯りの陣取りの隠し灯りと同じ）
    const key = `${s.seed}:${s.ply}`;
    if (o.canMove && ui.key !== key) ui = { ...ui, key, pin: false };
    const canPin = can && !!s.pin && s.pin[s.turn] === null;
    const pinning = canPin && ui.pin;
    const pins = new Set(pinsOf(s));
    // 前の盤（上の seen）: 届いた手がちょうど次の手のときだけ
    const here = `${s.seed}:${s.ply}`;
    const prev = o.fresh && !quiet && seen?.key === `${s.seed}:${s.ply - 1}` ? seen : null;
    if (root.isConnected) seen = { key: here, board: s.board, ids: s.ids };
    // 遠くまで滑る石ほど長く滑り、ぶつかって止まる（16回目）: 石の番号 → { dist, hit }
    const slides = prev && s.last?.d !== undefined ? slidesOf(s.k, prev.board, prev.ids, s.last.d, pinsOf(s)) : null;
    const tilter = (s.turn + s.n - 1) % s.n; // 直前に打った人（決着の手でも番は次へ進めてある）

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
    grid.className = 'ktm-grid' + (pinning ? ' pinning' : '');
    grid.style.setProperty('--pt', `var(--p${col(s.turn)})`); // 置ける所の印に使う、番の人の色
    // 傾けた手が届いたら、盤がその向きへ一度傾いて戻る（石は flyPlay が前の位置から滑らせる）
    const tipKey = `${s.seed}:${s.ply}`;
    if (!o.fresh && ui.tipped !== tipKey) ui = { ...ui, tipped: null }; // 1手前に戻った盤（「↺ さっきの手」・待った）を描いたら忘れる
    if (o.fresh && s.last?.d !== undefined && !quiet && ui.tipped !== tipKey) {
      ui = { ...ui, tipped: tipKey };
      grid.classList.add('tip', 'tip' + s.last.d);
    }
    const line1 = s.won?.cells?.length ? firstLine(s.k, s.board, s.won.winner) : [];
    const byThree = !!(s.won?.full || s.won?.long); // 3つ並びの数で決まった（下で数え上げる）
    const winEls = [];
    const stoneAt = new Map(); // マス → 石の要素（ぶつかった相手を揺らす）
    let slideEnd = 0; // いちばん長く滑る石が止まるまで（ms）
    for (let i = 0; i < s.k * s.k; i++) {
      const v = s.board[i];
      const isPlace = legal.has(pinning ? PIN + i : i); // くぎ石で置く間は、まん中のマスは押せない
      const cell = document.createElement(isPlace ? 'button' : 'div');
      cell.className = 'ktm-cell' + (isPlace ? ' playable' : '');
      if (s.last?.c === i) cell.classList.add('last');
      if (v !== null) {
        const st = document.createElement('span');
        st.className = 'ktm-stone p' + col(v) + (win.has(i) ? ' win' : '') + (pins.has(i) ? ' pin' : '');
        st.dataset.fly = 'kt:' + s.ids[i]; // 傾けたとき、同じ番号の石を前の位置から滑らせる（main.js の flyPlay）
        stoneAt.set(i, st);
        const sl = slides?.get(s.ids[i]);
        if (sl) {
          // 滑ったマスの数だけ長く、だんだん速く（main.js の flyPlay が data-fly-ms・data-fly-ease を見る）。止まったら少しつぶれ、ぶつかった相手が揺れる
          const ms = SLIDE_MS(sl.dist);
          st.dataset.flyMs = String(ms);
          st.dataset.flyEase = SLIDE_EASE;
          slideEnd = Math.max(slideEnd, ms);
          setTimeout(() => {
            if (!st.isConnected) return;
            st.classList.add('ktm-land', s.last.d < 2 ? 'v' : 'h');
            const t = sl.hit === null ? null : stoneAt.get(sl.hit);
            if (!t) return;
            const [dr, dc] = DIRS[s.last.d];
            t.style.setProperty('--nx', dc * 9 + '%');
            t.style.setProperty('--ny', dr * 9 + '%');
            t.classList.remove('ktm-hit', 'ktm-land'); // 先に止まってつぶれている途中なら、押される動きに替える
            void t.offsetWidth; // 同じ石に続けて当たったら揺れ直す（描き直しが済んだあとなので測ってよい）
            t.classList.add('ktm-hit');
          }, ms);
        }
        if (s.last?.c === i) {
          // 決め手のスロー（main.js の slowFinish）: 置いた石が落ちてくる。3つ並びの数で決まった手では付けない（決め手は数え上げなので。
          // 付けるとスローが先に判子を出し、数え上げの data-end-hold が効かない。印が無ければ slowFinish は何もしない）
          if (!byThree) st.dataset.last = '';
          if (o.fresh) st.classList.add('pop');
        } else if (s.last?.d !== undefined && line1[0] === i) st.dataset.last = 'still'; // 傾けて決まったら、並びの端の石へ寄せるだけ
        cell.append(st);
        cell.setAttribute('aria-label', `${this.players[col(v)]}の${pins.has(i) ? 'くぎ' : ''}石`);
      }
      if (line1.includes(i)) winEls.push([line1.indexOf(i), cell]);
      if (isPlace) {
        cell.type = 'button';
        cell.setAttribute('aria-label', `${Math.floor(i / s.k) + 1}段目 ${i % s.k + 1}列目に${pinning ? 'くぎ石を' : ''}置く`);
        cell.onclick = () => o.onMove(pinning ? PIN + i : i);
      }
      grid.append(cell);
    }
    frame.append(tiltBtn(0), tiltBtn(2), grid, tiltBtn(3), tiltBtn(1));
    root.append(frame);
    const draw =byThree || (prev && !s.won) ? overlay(grid, s.k) : null;
    // 新しくできた3つ並びに一瞬線（16回目）: 前の盤に同じ石の組の3つ並びが無かった所。石が止まってから引き、消える。決着の手では出さない（4つ並びの線・数え上げと重ねない）
    if (prev && !s.won) {
      const old = new Set(threeRuns(s.k, prev.board, prev.ids).map((r) => r.sig));
      const at = (slides ? slideEnd : 250) + 60;
      for (const r of threeRuns(s.k, s.board, s.ids)) if (!old.has(r.sig)) draw(r.w, r.p, 'flash').style.animationDelay = at + 'ms';
    }
    // 盤が埋まった・手数の上限で決まったら、3つ並びを1本ずつ線で引いて数え上げる（16回目。灯りの陣取りの数え上げと同じく、判子と勝ち負けの音は数え終わるまで待たせる）。
    // 描き直し（決着の手が届いたあとの画面）では、全部の線と数を最後の形で出す
    if (byThree) {
      const runs = threeRuns(s.k, s.board, s.ids).sort((a, b) => a.p - b.p); // 席の順に
      const counting = !!o.fresh && !quiet;
      const row = document.createElement('div');
      row.className = 'ktm-count';
      const nums = Array.from({ length: s.n }, (_, p) => {
        const b = document.createElement('b');
        b.className = 'ktm-cn p' + col(p);
        b.textContent = this.players[col(p)] + ' ';
        const n = document.createElement('span');
        n.textContent = String(counting ? 0 : runs.filter((r) => r.p === p).length);
        b.append(n);
        row.append(b);
        return n;
      });
      root.append(row);
      const step = Math.min(380, 3600 / Math.max(1, runs.length)); // 多くても数え上げは4秒ほどに収める
      let t = (slides ? slideEnd : 300) + 400;
      runs.forEach((r, j) => {
        if (!counting) { draw(r.w, r.p, 'cnt still'); return; }
        if (j && runs[j - 1].p !== r.p) t += 250; // 人が替わる所で一息
        draw(r.w, r.p, 'cnt').style.animationDelay = t + 'ms';
        const n = nums[r.p];
        setTimeout(() => {
          if (!n.isConnected) return;
          n.textContent = String(Number(n.textContent) + 1);
          n.classList.remove('bump');
          void n.offsetWidth;
          n.classList.add('bump');
        }, t);
        t += step;
      });
      if (counting) {
        grid.dataset.endHold = String(Math.round(t + 200));
        // 状態の欄の「3つ並び」の数も、数え終わるまで前の数のまま待たせる（main.js の rollNums の data-roll-wait。灯りの陣取りと同じ）
        for (const e of document.querySelectorAll('#status [data-roll^="ktm"]')) e.dataset.rollWait = String(Math.round(t));
      }
    } else {
      // 数え上げの段を出さないときも見えない入れ物を置く（2回押しの薄い石を作る main.js の ghostOne が、3つ並びで決まる最後の1手の先の盤と子の数で並びを比べるため。
      // 前はその1手だけ、薄い石が出ずに輪だけになっていた。2026-12-01 の2回目の Codex の点検のあと本人が推奨を承認）
      const d = document.createElement('div');
      d.hidden = true;
      root.append(d);
    }
    // 傾けてほかの人がそろったら、だれの傾きかを帯で出す（16回目）。傾けた人が勝ったとき・置いた手では出さない
    if (s.won?.cells?.length && s.last?.d !== undefined && s.won.winner !== tilter) {
      const band = document.createElement('div');
      band.className = 'ktm-band' + (o.fresh && !quiet ? ' in' : '');
      if (o.fresh && !quiet) band.style.animationDelay = (slides ? slideEnd : 450) + 700 + 'ms';
      const chip = (p) => `<b class="ktm-chip p${col(p)}">${this.players[col(p)]}</b>`;
      band.innerHTML = `<span class="ktm-tm">${ARROW[s.last.d]}</span>${chip(tilter)}の傾きで${chip(s.won.winner)}がそろった`;
      root.append(band);
    }
    if (canPin) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn secondary ktm-pin' + (pinning ? ' on' : '');
      b.textContent = pinning ? '📌 くぎ石で置く（やめる）' : '📌 くぎ石で置く（1回だけ）';
      b.setAttribute('aria-pressed', pinning ? 'true' : 'false');
      b.onclick = () => { ui = { ...ui, pin: !ui.pin }; this.render(root, s, { ...o, fresh: false }); }; // 押して描き直すときは、直前の手の動き（置いた石が落ちる など）をくり返さない
      root.append(b);
    } else if (s.pin) {
      // ボタンを出さないときも見えない入れ物を置く（2回押しの薄い石を作る main.js の ghostOne は、押せない形で描いた1手先の盤と子の数で並びを比べるため。
      // 前はくぎ石ありの間、盤の根元で数が合わず、薄い石が出ずに輪だけになっていた。2026-12-01 の Codex の点検。多数決の陣地の大きな石のボタンと同じ）
      const d = document.createElement('div');
      d.hidden = true;
      root.append(d);
    }
    const lineEls = winEls.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    if (lineEls.length) winLine(grid, lineEls, o.fresh, 'ktm:' + line1.join(','), s.last?.d !== undefined ? 520 : 420);
  },
};
