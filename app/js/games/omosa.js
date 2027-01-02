// 重さの手番（2026-11-27 本人が選んだ、Claude が考えた独自ルール。分かれ目は Claude の推奨を本人が承認）。2人。
// 駒で相手の王を取り合う。手番は交互でなく、動かした駒の重さだけ自分の時計が進み、時計が遅れている人が動く（続けて何手も動けることがある）。
//
// 本人が承認した分かれ目: 6×6 の盤。駒は各自 王1（周り1マス・重さ2）・兵4（前と斜め前へ1マス・重さ1）・槍1（たて・よこへ何マスでも・重さ3）・
//   騎1（ななめへ何マスでも・重さ3）。取った駒は使えない。王を取ったら勝ち（王手の決まりは無し）。時計が同じになったら、直前に動かなかった人が動く。
// Claude の判断: 並べ方は 1番手が下の2段（兵は2段目の列1・3・4・6、1段目は列2から 騎・王・槍）、2番手はそれを180度回した形。最初は 1番手から（時計はどちらも0）。
//   並べ方はつよいどうしの先手・後手の勝ち数で選んだ（2026-11-27）。兵を列2〜5に並べた形は先に動く側が不利すぎた（つよいどうし 1番手 4勝・2番手 25勝・引き分け 11）。
//   いまの形は 1番手 33勝・2番手 19勝・引き分け 8（60局）、ふつうどうし 46・54・0、よわいどうし 48・52・0（各100局）。
//   どの駒も、行き先が空きか相手の駒なら動ける（兵も前・斜め前のどれでも取れる）。槍・騎はほかの駒を飛び越えられない。
//   兵は成らない（向こうの端まで行くと動けなくなる）。番が来たのに動かせる駒が無い人の負け。200手で決まらなければ引き分け。
//   時計の差はいつも3以内（遅れている人か同じ時計の人だけが動き、1回で進むのは3まで）。動く人の時計がいつも小さい方なので、
//   動かしたあとの時計も小さい方から3先まで。盤の上の物差しは小さい方の時計から4目盛りだけ見せる。
//
// 局面: { board: マスごとの駒（null か 席*4+種類。種類 0 王・1 兵・2 槍・3 騎）, t: [席ごとの時計], mv: 直前に動いた席（始めは -1）, turn,
//   taken: [席ごとの取った駒の種類], last: { f, d, cap: 取った駒の種類か null }, ply, won }。
// 手 = 動かす駒のマス * 36 + 行き先のマス（マス = 段*6+列。段0が一番上）。待つ手は WAIT（36*36）。
//
// 「待つ」（2026-11-27 の49回目の案。本人が選んだ。詳細設定 wait、最初は なし）: 駒を動かさずに、自分の時計を1つ進めて番を回せる。
// Claude の判断: 時計が進むのは1だけ（兵と同じ）。待ったあとも時計が遅れていれば続けて自分の番。
//   待てるのは1人3回まで（WAITS）。回数を決めないと、つよいどうしは手の75%が待つになり、にらみ合いで引き分けが増えた
//   （40局で 1番手 19勝・2番手 7勝・引き分け 14、平均82手）。3回では 24・11・5（平均43手、待つは1局に約2回）で、待つなしの 33・19・8（60局）と偏りが近い。
//   1回 18・16・6、2回 27・8・5、5回 20・13・7（平均56手）。2026-11-27 の実測。
//   動かせる駒が無くても待つが残っていれば負けにならない（待つしかない）。
//   ありのときだけ局面に wait: [席ごとの残りの回数] を持つ（なしなら今までと同じ局面）。直前の手が待つなら last は { f: -1, d: -1, cap: null, wait: true }。
//
// 「取られた重さ」（2026-12-02 の52回目の案「取られた重さは相手の時計へ」。本人が選んだ。詳細設定 burden、最初は なし）:
//   駒を取られた人は、取られた駒の重さだけ自分の時計が進む（取った人の時計は、いつもどおり動かした駒の重さだけ進む）。
// Claude の判断: 王を取った手は決着なので時計は動かさない。ありのときだけ局面に burden: true を持つ（なしなら今までと同じ局面）。
//   時計の差は3より開く（遅れている人が取るたびに、取られた人の時計がさらに先へ進む。遅れている人が兵で槍・騎を取り続けると差は2ずつ開き、9 と 16 のように7以上にもなる）。
//   ありのときは物差しの目盛りを SPAN_BURDEN にし、差がそれより開いたら、差が収まるだけ目盛りを増やす（clockSpan。2026-12-02 の Codex の点検のあと本人が推奨を承認。前は右端で印が重なった）。
//   実測（2026-12-02）: つよいどうし 120局で 1番手 29勝・2番手 91勝（なしは 60局で 31・19・引き分け10）、ふつうどうし 100局 62・38、よわいどうし 100局 47・53。
//   平均の手数は つよいどうしで 52手 → 17手に縮む。つよいどうしは時計が1つ先に進んだ側が 60局全部負けるほど、始めの1手の差が効く。
//   取られた人の時計を「1だけ」「重さの半分（切り上げ・切り捨て）」進める形も測ったが、どれも 1番手と2番手のどちらかへ 7対3 ほど偏った。

import { CPU_SETTING, PEEK_SETTING, peekMark, boardCpu, boardJudge, grabbable, justDragged, noteLine } from './util.js';

const N = 6;
const CELLS = N * N;
const KING = 0;
const PAWN = 1;
const LANCE = 2;
const KNIGHT = 3;
const KIND = ['王', '兵', '槍', '騎'];
export const WEIGHT = [2, 1, 3, 3];
const MAX_PLY = 200;
const SPAN = 4; // 物差しの目盛りの数（小さい方の時計から3先まで）
const SPAN_BURDEN = 7; // 「取られた重さ」があるときの目盛りの数（6先まで。差がもっと開いたら clockSpan が増やす）
// 物差しの目盛りの数（どちらの時計も目盛りの中に収まる数）
export const clockSpan = (s) => (s.burden ? Math.max(SPAN_BURDEN, Math.abs(s.t[0] - s.t[1]) + 1) : SPAN);
// 動いた順の帯に出す数（新しい方から。多くて14）。丸1つは続かないとき 26px、端の「…」と枠で 66px。画面の幅から決めて1行に収める（2行になると盤が下へ約25pxずれた）。
// 横向きの低い画面では、盤の幅（style.css の land-board の --board と同じ計算）に収める。幅 740px からは帯が盤の右の細い列へ回り、何行になっても盤は動かないので、そのまま
export const histMax = () => {
  const w = globalThis.innerWidth || 400, h = globalThis.innerHeight || 800;
  const ad = parseFloat(globalThis.document?.documentElement.style.getPropertyValue?.('--ad-h')) || 0; // App Store 版の帯広告（ads.js）
  const room = w > h && h <= 560 && w < 740 ? Math.min(w * 0.58, h - 20 - ad) + 32 : w;
  return Math.max(6, Math.min(14, Math.floor((room - 66) / 26)));
};
export const WAIT = CELLS * CELLS; // 待つ手
export const WAITS = 3; // 1人が待てる回数（決め方はファイルの先頭）

const owner = (v) => v >> 2;
const kindOf = (v) => v & 3;
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const AROUND = [...ORTH, ...DIAG];

// 時計が遅れている人が動く。同じなら直前に動かなかった人（始めは 1番手）
export function nextTurn(t, mv) {
  if (t[0] !== t[1]) return t[0] < t[1] ? 0 : 1;
  return mv === 0 ? 1 : 0;
}

function startBoard() {
  const b = Array(CELLS).fill(null);
  const put = (r, c, p, k) => { b[r * N + c] = p * 4 + k; };
  for (const c of [0, 2, 3, 5]) { put(4, c, 0, PAWN); put(1, N - 1 - c, 1, PAWN); }
  put(5, 1, 0, KNIGHT); put(5, 2, 0, KING); put(5, 3, 0, LANCE);
  put(0, 4, 1, KNIGHT); put(0, 3, 1, KING); put(0, 2, 1, LANCE);
  return b;
}

// マス f の駒が行けるマスの一覧
export function targetsOf(b, f) {
  const v = b[f];
  if (v === null || v === undefined) return [];
  const p = owner(v);
  const k = kindOf(v);
  const r0 = Math.floor(f / N);
  const c0 = f % N;
  const out = [];
  const step = (dr, dc) => {
    const r = r0 + dr;
    const c = c0 + dc;
    if (r < 0 || r >= N || c < 0 || c >= N) return;
    const w = b[r * N + c];
    if (w === null || owner(w) !== p) out.push(r * N + c);
  };
  const ray = (dr, dc) => {
    for (let r = r0 + dr, c = c0 + dc; r >= 0 && r < N && c >= 0 && c < N; r += dr, c += dc) {
      const w = b[r * N + c];
      if (w === null) { out.push(r * N + c); continue; }
      if (owner(w) !== p) out.push(r * N + c);
      break;
    }
  };
  if (k === KING) for (const [dr, dc] of AROUND) step(dr, dc);
  else if (k === PAWN) { const fw = p === 0 ? -1 : 1; step(fw, -1); step(fw, 0); step(fw, 1); }
  else for (const [dr, dc] of k === LANCE ? ORTH : DIAG) ray(dr, dc);
  return out;
}

// p が打てる手の一覧（取る手を先に。CPU の読みが早く切れるように）
function movesOf(b, p) {
  const cap = [];
  const quiet = [];
  for (let f = 0; f < CELLS; f++) {
    if (b[f] === null || owner(b[f]) !== p) continue;
    for (const d of targetsOf(b, f)) (b[d] === null ? quiet : cap).push(f * CELLS + d);
  }
  return cap.concat(quiet);
}
const hasMove = (b, p) => b.some((v, f) => v !== null && owner(v) === p && targetsOf(b, f).length > 0);
// 手番の人が打てる手（待つがありなら、最後に待つ手）
const canWait = (s, p) => !!s.wait && s.wait[p] > 0;
const legalOf = (s) => (canWait(s, s.turn) ? [...movesOf(s.board, s.turn), WAIT] : movesOf(s.board, s.turn));
// 番が来た人が何も打てない（動かせる駒が無く、待つも残っていない）
const stuckOf = (s, board, turn) => !hasMove(board, turn) && !canWait(s, turn);

/* ---------- CPU ---------- */

// p から見た点数: 駒の値打ち（兵1・騎4・槍5）＋ 兵の進み ＋ 時計の遅れ（遅れているほど先に動ける）
const VALUE = [0, 1, 5, 4];
function score(s, p) {
  let v = 0;
  for (let i = 0; i < CELLS; i++) {
    const x = s.board[i];
    if (x === null) continue;
    const q = owner(x);
    const k = kindOf(x);
    let a = VALUE[k];
    if (k === PAWN) a += 0.12 * (q === 0 ? 4 - Math.floor(i / N) : Math.floor(i / N) - 1);
    v += q === p ? a : -a;
  }
  return v + 0.35 * (s.t[1 - p] - s.t[p]);
}

let ui = { key: null, from: null }; // 選んでいる駒（通信で描き直されても消えないよう外に持つ）

// 取られた駒が重りになって時計へ飛ぶ（2026-12-02 の UI・UX の18回目。render の flyW）。
// 重りは body に置き、盤と物差しの外をまたいで画面の座標で飛ばす（重さの手番は「2回押して置く」の TWO_TAP_GAMES に入っていないので、ghostOne とは関係しない）。
// WEIGHT_AT ms に飛び立ち、WEIGHT_LAND ms に印に着いて少し沈み、印と一緒に重さの分だけ滑って消える（印が滑る動きは CSS の om-step を遅らせたもの）
const WEIGHT_AT = 320;
const WEIGHT_FLY = 600;
const WEIGHT_LAND = WEIGHT_AT + WEIGHT_FLY + 160;
function flyWeight(cell, tok, w) {
  if (!cell.isConnected || !tok.isConnected) return;
  const a = cell.getBoundingClientRect();
  const t = tok.getBoundingClientRect();
  // 印は重りが着くまで前の位置にいる（om-step を遅らせて止めている。測った t はその前の位置）。滑る長さは印の --dx（物差しの左端で切った目盛りの数）
  const run = -Number(tok.style.getPropertyValue('--dx') || 0) * t.width;
  const tx = t.left + t.width / 2 - 13;
  const ty = t.top - 20;
  const sx = a.left + a.width / 2 - 13;
  const sy = a.top + a.height / 2 - 11;
  const chip = document.createElement('div');
  chip.className = 'om-wchip';
  chip.textContent = String(w);
  chip.setAttribute('aria-hidden', 'true');
  chip.style.left = sx + 'px';
  chip.style.top = sy + 'px';
  document.body.append(chip);
  const dx = tx - sx, dy = ty - sy;
  const fly = chip.animate([
    { transform: 'translate(0, 0) scale(1.5)', opacity: 0.4 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) scale(1.1)`, opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1 },
  ], { duration: WEIGHT_FLY, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'forwards' });
  // 重りが飛んでいる途中で描き直されて印が無くなったら（次の手が届いた など）、重りもその場で消す
  const gone = () => { if (!tok.isConnected) { chip.remove(); return true; } return false; };
  fly.onfinish = () => {
    if (gone()) return;
    if (tok.dataset.after) tok.textContent = tok.dataset.after;
    // 印に乗って少し沈み、印と一緒に滑る（om-step と同じ .45s）。滑り終えたら消える
    const ride = chip.animate([
      { transform: `translate(${dx}px, ${dy}px)`, opacity: 1 },
      { transform: `translate(${dx}px, ${dy + 6}px) scaleY(.85)`, opacity: 1, offset: 0.2 },
      { transform: `translate(${dx}px, ${dy}px)`, opacity: 1, offset: 0.3 },
      { transform: `translate(${dx + run}px, ${dy}px)`, opacity: 1, offset: 0.8 },
      { transform: `translate(${dx + run}px, ${dy + 8}px)`, opacity: 0 },
    ], { duration: 820, easing: 'ease-out', fill: 'forwards' });
    ride.onfinish = () => chip.remove();
    const plus = document.createElement('div');
    plus.className = 'om-wplus';
    plus.textContent = '+' + w;
    plus.setAttribute('aria-hidden', 'true');
    plus.style.left = (t.left + t.width / 2 + run) + 'px';
    plus.style.top = (t.top - 22) + 'px';
    document.body.append(plus);
    plus.animate([{ opacity: 0, transform: 'translate(-50%, 6px)' }, { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.25 }, { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.8 }, { opacity: 0, transform: 'translate(-50%, -8px)' }],
      { duration: 1400, delay: 300, fill: 'both' }).onfinish = () => plus.remove();
  };
}

export default {
  id: 'omosa',
  name: '重さの手番',
  icon: '🏋️',
  flip: true, // 盤の向きを変える（⇅）ボタンを出す（main.js）
  desc: '重い駒を動かすほど自分の時計が進み、時計が遅れている人が続けて動ける。相手の王を取ったら勝ち',
  ready: true,
  players: ['1番手（黒）', '2番手（赤）'],
  settings: [
    { key: 'wait', label: '待つ', desc: '駒を動かさずに、自分の時計を1つ進めて番を回せる', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    { key: 'burden', label: '取られた重さ', desc: '駒を取られた人は、その駒の重さだけ時計が進む（待たされる）', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    PEEK_SETTING,
    CPU_SETTING,
  ],

  // CPU: 何手先まで読むかで強さを変える（手番が続くこともあるので、読みの「手」は動く人に関係なく1手ずつ数える）。
  //   よわい も2手読む（1手だと、次に王を取られる手を平気で打ち、抵抗にならなかった）。そのぶん適当に打つ割合を4割にした。
  //   40局の実測（強い方の勝ち・負け・引き分け。2026-11-27）: ふつう-よわい 37・3・0、つよい-ふつう 39・0・1。1手の最長 35ms
  cpuDelay(s) { return s.burden && Number.isInteger(s.last?.cap) && s.last.cap !== KING ? 1800 : undefined; }, // 取られた重さ: 重りが時計に着いて「+n」が出るまで待つ（2026-12-25）
  cpu(s, p, rules) {
    return boardCpu(this, s, rules, legalOf, score, {
      depth: { weak: 2, normal: 3, strong: 4 }, mistake: { weak: 0.4, normal: 0.1, strong: 0 },
    });
  },

  // 形勢（util.js の boardJudge）: 駒の値打ちと時計の遅れを2手先まで読む
  judge(s) { return boardJudge(this, s, legalOf, score, 2, 4); },

  init({ rules = {}, seed = 0 } = {}) {
    const s = { board: startBoard(), t: [0, 0], mv: -1, turn: 0, taken: [[], []], last: null, ply: 0, won: null, hist: [], seed }; // seed は選んでいる駒（ui）を対局ごとに分けるためだけ（ルールには使わない）
    return { ...s, ...(rules.wait === true ? { wait: [WAITS, WAITS] } : {}), ...(rules.burden === true ? { burden: true } : {}) };
  },

  turn(s) { return s.turn; },

  apply(s, m) {
    if (s.won || !Number.isInteger(m) || m < 0 || m > WAIT || (m === WAIT && !canWait(s, s.turn))) return null;
    if (m === WAIT) {
      const p = s.turn;
      const t = s.t.slice();
      t[p] += 1;
      const wait = s.wait.map((v, q) => (q === p ? v - 1 : v));
      const turn = nextTurn(t, p);
      const ply = s.ply + 1;
      const next = { ...s, t, wait, mv: p, turn, last: { f: -1, d: -1, cap: null, wait: true }, ply, won: null, hist: [...(s.hist ?? []), p * 5 + 4] };
      if (stuckOf(next, s.board, turn)) next.won = { winner: 1 - turn, stuck: true };
      else if (ply >= MAX_PLY) next.won = { winner: null, long: true };
      return next;
    }
    const f = Math.floor(m / CELLS);
    const d = m % CELLS;
    const v = s.board[f];
    if (v === null || owner(v) !== s.turn || !targetsOf(s.board, f).includes(d)) return null;
    const p = s.turn;
    const board = s.board.slice();
    const capV = board[d];
    board[d] = v;
    board[f] = null;
    const t = s.t.slice();
    t[p] += WEIGHT[kindOf(v)];
    const cap = capV === null ? null : kindOf(capV);
    if (s.burden && cap !== null && cap !== KING) t[1 - p] += WEIGHT[cap]; // 取られた重さ: 取られた人の時計が進む
    const taken = cap === null ? s.taken : s.taken.map((a, q) => (q === p ? [...a, cap] : a));
    const turn = nextTurn(t, p);
    const ply = s.ply + 1;
    let won = null;
    if (cap === KING) won = { winner: p, king: d };
    else if (stuckOf(s, board, turn)) won = { winner: 1 - turn, stuck: true };
    else if (ply >= MAX_PLY) won = { winner: null, long: true };
    return { ...s, board, t, mv: p, turn, taken, last: { f, d, cap }, ply, won, hist: [...(s.hist ?? []), p * 5 + kindOf(v)] };
  },

  result(s) { return s.won ? { ...s.won, cells: [] } : null; },

  sound(a, b) { return b.last?.cap !== null && b.last?.cap !== undefined ? 'punch' : 'place'; },

  info(s) {
    const tk = (p) => (s.taken[p].length ? s.taken[p].map((k) => KIND[k]).join('') : 'なし');
    let html = `<small>取った駒</small> <b>1番手 ${tk(0)}</b><i class="om-br"> − </i><b class="om-red">2番手 ${tk(1)}</b>`; // om-br: 1段に入りきらない幅320・字「大きい」では、始めから1人1段にする（style.css。取るうちに折れて盤が動かないように。2027-01-02）
    if (s.won?.long) html += `<br>${MAX_PLY}手になったので引き分け`;
    else if (s.won?.stuck) html += `<br>${this.players[1 - s.won.winner]}は動かせる駒が無くなった`;
    else if ((s.wait || s.burden) && !s.won && s.gave === undefined) html += noteLine(s.last?.wait ? `${s.mv === 0 ? '1番手' : '2番手'}は待った（時計 +1）`
      : s.burden && s.last && s.last.cap !== null ? `${s.mv === 0 ? '2番手' : '1番手'}は${KIND[s.last.cap]}を取られて時計 +${WEIGHT[s.last.cap]}` : '');
    return html;
  },

  render(root, s, o) {
    const draw = () => this.render(root, s, { ...o, fresh: false }); // 駒を選んだだけの描き直しは新しい手でない（fresh のままだと、取られた重さの重りが選ぶたびに飛び直した。2026-12-02 の Codex の点検。戦争・氷と同じ）
    const bottom = Number.isInteger(o.view) ? o.view : o.me === 1 ? 1 : 0; // 自分の駒が下に来るように。観戦と同じ画面の対局では 1番手が下。盤の向きを変えた（⇅）ときは o.view の人が下
    const cellAt = (k) => (bottom === 0 ? k : CELLS - 1 - k);
    const over = !!s.won || s.gave !== undefined;
    const key = `${s.seed}:${s.ply}:${o.me}`; // 種を入れないと、始め直した対局に前に選んだ駒が残る（2026-11-27 の Codex の点検。かべ置きレースと同じ）
    if (ui.key !== key) ui = { key, from: null };
    const can = o.canMove && !over;
    const legal = can ? movesOf(s.board, s.turn) : []; // 駒を動かす手（待つ手は下のボタン）
    const movable = new Set(legal.map((m) => Math.floor(m / CELLS)));
    const targets = new Set(ui.from === null ? [] : legal.filter((m) => Math.floor(m / CELLS) === ui.from).map((m) => m % CELLS));

    root.innerHTML = '';
    root.className = 'board sg om';
    root.style.setProperty('--n', N);

    // 時計の物差し: 上が相手・下が自分（下に来る人）。いま選んでいる駒（相手の迷いが見えるときは、番の人がつまんでいる駒）を動かしたあとの時計を薄く出す
    const peekF = Number.isInteger(o.peekIn?.f) && s.board[o.peekIn.f] !== null && s.board[o.peekIn.f] !== undefined && owner(s.board[o.peekIn.f]) === s.turn ? o.peekIn.f : null;
    const sel = ui.from ?? peekF;
    const add = sel !== null && !over ? WEIGHT[kindOf(s.board[sel])] : 0;
    const base = Math.min(s.t[0], s.t[1]);
    const span = clockSpan(s);
    const lostW = s.burden && s.last?.cap !== null && s.last?.cap !== undefined && s.last.cap !== KING ? WEIGHT[s.last.cap] : 0; // 直前に取られた駒の重さ（取られた人の時計が進んだ分）
    // 選んだ駒の行き先に取れる駒があると、取ったときだけ番の行方が変わることがある（取られた重さ）。そのときは「取ればもう1手」と出す
    const selTurns = (after) => {
      if (!s.burden) return null;
      const outs = new Set(targetsOf(s.board, sel).map((d) => {
        const w = s.board[d] === null || kindOf(s.board[d]) === KING ? 0 : WEIGHT[kindOf(s.board[d])];
        const t2 = after.slice();
        t2[1 - s.turn] += w;
        return nextTurn(t2, s.turn);
      }));
      return outs.size > 1 ? '取ればもう1手' : null;
    };
    // 取られた駒が重りになって飛ぶ（2026-12-02 の UI・UX の18回目）: 取られた駒の重さが、盤のそのマスから取られた人の時計の印へ飛んで乗り、印を重さの分だけ押し進める。
    // 印が滑るのは重りが着いてから（WEIGHT_LAND ms 遅らせる）。動きを減らす設定のときは前と同じくすぐ滑る
    const quietMo = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const flyW = !!(o.fresh && lostW && !quietMo);
    let victimTok = null;
    const clock = document.createElement('div');
    clock.className = 'om-clock';
    for (const p of [1 - bottom, bottom]) {
      const row = document.createElement('div');
      row.className = `om-row p${p}` + (s.turn === p && !over ? ' turn' : '');
      const name = document.createElement('span');
      name.className = 'om-name';
      name.textContent = p === 0 ? '1番手' : '2番手';
      const track = document.createElement('div');
      track.className = 'om-track';
      track.style.setProperty('--span', span);
      const tok = (val, cls) => {
        const e = document.createElement('span');
        e.className = 'om-tok ' + cls;
        e.style.setProperty('--x', Math.min(val - base, span - 1));
        return e;
      };
      const mine = tok(s.t[p], 'p' + p);
      mine.textContent = s.t[p];
      // 滑り始めは物差しの左端より外にしない（時計が並んで物差しの左端が進んだとき、目盛りの外から滑っていた。2026-11-27 の Codex の点検）
      if (o.fresh && s.mv === p && s.last) { mine.classList.add('step'); mine.style.setProperty('--dx', -Math.min(s.last.wait ? 1 : WEIGHT[kindOf(s.board[s.last.d])], Math.min(s.t[p] - base, span - 1))); }
      // 取られた重さ: 取られた人の時計も、取られた駒の重さだけ滑る
      if (o.fresh && lostW && s.mv === 1 - p) {
        mine.classList.add('step');
        mine.style.setProperty('--dx', -Math.min(lostW, Math.min(s.t[p] - base, span - 1)));
        if (flyW) { // 印の数字も、重りが着くまでは取られる前の時計のまま（flyWeight が着いたときに書き換える）
          victimTok = mine;
          mine.style.animationDelay = WEIGHT_LAND + 'ms';
          mine.style.animationFillMode = 'backwards';
          mine.textContent = s.t[p] - lostW;
          mine.dataset.after = String(s.t[p]);
        }
      }
      track.append(mine);
      row.append(name, track);
      // 続けて動けるときの「もう1手！」（2026-11-27 の UI・UX の14回目）: 動かしたあとも同じ人の番のとき、その人の行に跳ねて出す（あなたのターンの帯は長く待ったあとの番でしか出ないため）
      if (o.fresh && !over && s.mv === p && s.turn === p && !add) {
        const again = document.createElement('span');
        again.className = 'om-again';
        again.textContent = 'もう1手！';
        if (flyW) again.style.animationDelay = (WEIGHT_LAND + 450) + 'ms'; // 取られた重さで番が続いたときは、相手の時計が押し進んでから出す
        row.append(again);
      }
      if (add && p === s.turn) {
        const after = s.t.slice();
        after[p] += add;
        const g = tok(after[p], 'ghost p' + p);
        g.textContent = `+${add}`;
        track.append(g);
        const tag = document.createElement('span');
        tag.className = 'om-tag';
        tag.textContent = nextTurn(after, p) === p ? 'もう1手' : (selTurns(after) ?? '相手へ');
        // 「取ればもう1手」は右の列（約67px）に1行で入らず、かなの幅が広い字体では時計の枠の外へ出ていた。物差しを狭めないよう2行にする（2026-12-30）
        if (tag.textContent === '取ればもう1手') { tag.classList.add('two'); tag.innerHTML = '取れば<br>もう1手'; }
        row.append(tag);
      }
      clock.append(row);
    }
    // 待つ（詳細設定 wait）: 番の人だけに出す。相手の番と使い切ったあとも、押せない薄い形で残す（番が替わるたびに、盤が約50px上下に動いた。2027-01-02）
    const seat = can ? s.turn : Number.isInteger(o.me) && o.me >= 0 && !over ? o.me : null;
    if (s.wait && seat !== null) {
      const w = document.createElement('button');
      w.type = 'button';
      w.className = 'btn secondary om-wait' + (can ? '' : ' keep-room');
      w.disabled = !can || !canWait(s, s.turn);
      w.textContent = `⏳ 待つ（時計 +1・あと${s.wait[seat]}回）`;
      w.onclick = () => { ui = { ...ui, from: null }; o.onMove(WAIT); };
      clock.append(w);
    }
    // 動いた順の帯（同じ14回目）: これまで動いた順を、動かした駒の字の丸で並べる（待つは ⏳）。同じ人が続けて動いた所は1本の帯にまとめる。
    // 長くなったら新しい方の histMax() 個だけ（古い方は「…」）。hist の無い古い局面（この版より前の手の一覧）では出さない。
    // 1手目の前も空の帯を置く（前は1手目で帯が現れ、盤が下へ約32pxずれた。2026-12-29）
    if (s.hist) {
      const strip = document.createElement('div');
      strip.className = 'om-hist';
      strip.setAttribute('aria-label', '動いた順');
      const from = Math.max(0, s.hist.length - histMax());
      if (from > 0) strip.append('…');
      let run = null;
      for (let k = from; k < s.hist.length; k++) {
        const p = Math.floor(s.hist[k] / 5);
        const kind = s.hist[k] % 5;
        if (!run || run.p !== p) { run = { p, el: document.createElement('span') }; run.el.className = 'om-run p' + p; strip.append(run.el); }
        const dot = document.createElement('span');
        dot.className = 'om-dot' + (o.fresh && k === s.hist.length - 1 ? ' pop' : '');
        dot.textContent = kind === 4 ? '⏳' : KIND[kind];
        run.el.append(dot);
      }
      clock.append(strip);
    }
    root.append(clock);

    const grid = document.createElement('div');
    grid.className = 'sg-grid';
    const caught = o.fresh && s.last?.cap !== null && s.last?.cap !== undefined ? s.last.d : null;
    let capCell = null; // 取られた駒のマス（重りが飛び立つ所）
    for (let k = 0; k < CELLS; k++) {
      const i = cellAt(k);
      const v = s.board[i];
      const isTarget = targets.has(i);
      const isMovable = movable.has(i);
      const cell = document.createElement(isTarget || isMovable ? 'button' : 'div');
      cell.className = 'sg-cell';
      if (s.last && (s.last.d === i || s.last.f === i)) cell.classList.add('last');
      if (s.last?.d === i && o.fresh) cell.classList.add('pop');
      if (s.last?.d === i) cell.dataset.last = 'still'; // 決め手のスロー（main.js の slowFinish）: 駒は滑ってくるので寄せるだけ
      if (caught === i) cell.classList.add('caught');
      if (flyW && s.last?.d === i) capCell = cell;
      if (s.won?.king === i) cell.classList.add('om-king');
      if (i === ui.from) cell.classList.add('selected');
      if (isTarget) { cell.classList.add('target'); cell.dataset.drop = i; } // data-drop: つまんだ駒を離せる所
      peekMark(cell, i, o, isTarget, () => ({ f: ui.from, d: null })); // 相手の迷いが見える（main.js の o.peek・o.peekIn）: 相手の選び・PC のねらい
      if (v !== null) {
        const p = owner(v);
        const piece = document.createElement('span');
        piece.className = 'sg-piece' + (p === bottom ? '' : ' flip') + (p === 1 ? ' promoted' : '');
        piece.textContent = KIND[kindOf(v)];
        // 選んだ駒が浮く（main.js の flyPlay）: 動かした駒は元のマスから浮いたまま滑ってきて置かれる（はさみ将棋と同じ形）
        const moved = s.last && s.last.d === i;
        // 鍵はマスと駒（持ち主と種類）で作る。前は動かした駒だけ mv:手数 にしていたので、同じ駒を続けて動かすと、前の画面にその駒の sq: が無くて滑らなかった（2026-11-27 の Codex の点検）。
        // 取られた駒は駒が違うので、行き先のマスの前の駒から滑ることは無い
        piece.dataset.fly = `sq:${i}:${v}`;
        if (moved) Object.assign(piece.dataset, { flyFrom: `sq:${s.last.f}:${v}`, flySlide: '', flyLift: '' });
        if (piece.classList.contains('flip')) piece.dataset.flyBase = 'rotate(180deg)';
        const w = document.createElement('span');
        w.className = 'om-w';
        w.textContent = WEIGHT[kindOf(v)];
        cell.append(piece, w);
      }
      if (isTarget || isMovable) {
        cell.type = 'button';
        cell.setAttribute('aria-label', `${Math.floor(i / N) + 1}段目 ${i % N + 1}列目`);
        cell.onclick = () => {
          if (justDragged()) return;
          if (isTarget) { const f = ui.from; ui = { ...ui, from: null }; o.onMove(f * CELLS + i); return; }
          ui = { ...ui, from: ui.from === i ? null : i };
          draw();
        };
        // 指でつまんで動かす（util.js の grabbable）: 自分の駒を行き先まで引っぱって動かせる
        if (isMovable) grabbable(cell, { piece: () => cell.querySelector('.sg-piece'), pick: () => { ui = { ...ui, from: i }; draw(); }, drop: (t) => { if (t !== null && ui.from === i) { ui = { ...ui, from: null }; o.onMove(i * CELLS + Number(t)); } } });
      }
      grid.append(cell);
    }
    root.append(grid);
    if (flyW && victimTok && capCell) {
      const w = lostW;
      // 測るのは描き直しが済んでから（render の途中で大きさを読まない）。動かした駒が滑ってきて取ってから飛ばす
      setTimeout(() => flyWeight(capCell, victimTok, w), WEIGHT_AT);
    }
    o.peek?.({ f: ui.from, d: null, a: null }); // 相手の迷いが見える: いまの選びを知らせる
  },
};
