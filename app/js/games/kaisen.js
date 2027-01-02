// 海戦ゲーム（バトルシップ）。2人。10×10 の自分の海に、5・4・3・3・2マスの船5隻をたてかよこに並べる（2026-10-05 本人承認）。
// 先手が並べ終えたら後手が並べ、そのあと交代で相手の海のマスを1つずつ撃つ。当たっても外れても次は相手の番（本人承認）。
// 詳細設定「当たったらもう一度」（2026-10-06 本人の決定。最初はなし）: 当たったら（沈めたときも）続けてもう1回撃てる。外れたら相手の番。
// 詳細設定「ソナー」（2026-10-06 本人の決定。最初はなし）: 撃つ代わりに1回だけ、相手の海の 3×3（盤の端では欠ける）を調べて、
//   まだ撃っていないマスのうち船のマスがいくつあるかが分かる（Claude の判断: 数まで出す・使ったら相手の番・相手にも場所と数が見える）。
// 船のマスを全部撃たれたら、その船は沈む。相手の船を先に全部沈めた方の勝ち。
// 決まりごと（Claude の判断）: 船どうしは となり合ってもよい（重なるのはだめ。下の「船をくっつけない」で禁止にできる）。どの船を沈めたかは相手にも知らせる。
// 相手の船は画面に出さないが、手札と同じ簡易の隠し方（全員の端末が全部の配置を知っている）。同じ画面の2人では隠せないので、オンラインだけ（noLocal）。
// 詳細設定「海の広さ」（2026-10-06 の8回目）: 10×10（最初。船 5・4・3・3・2）か 8×8（船 4・3・3・2）。一辺は局面の size に持つ。
//   ソナー（3×3）・当たったらもう一度・CPU の考え方は、どちらの広さでも同じ（Claude の判断）。
// 詳細設定「船をくっつけない」（2026-10-07 の12回目。最初はなし）: 船どうしを上下左右・ななめのどれでもとなりに置けない（1マス以上あける）。
//   局面の apart。並べる手がこれに反していたら反則。おまかせ・CPU の並べ方も守る。CPU は、沈めた船のまわりなど船がないと分かるマスを撃たない（Claude の判断）。
//   なしのときは前と全く同じ（おまかせの乱数の使い方も同じ）。
// 詳細設定「サルボ」（2026-10-07 の15回目。最初はなし）: 1回の番で、自分のまだ沈んでいない船の数（最初は 10×10 で5発・8×8 で4発）だけ
//   マスを選んで一度に撃つ。結果は全部撃ってから一度に出る。決まりごと（Claude の判断）: ありのときは「当たったらもう一度」は効かない（局面の again を false にする）・
//   まだ撃っていないマスが船の数より少なければ、その数だけ撃つ（salvoCount）・ソナーは「その番に撃つ代わり」のまま・
//   選んでいる途中のマスはこの端末だけで覚える（salvoSel。手の一覧に入れない）。
// マスの番号 = 段*一辺+列（段0が一番上。10×10 なら 段*10+列 で、前と同じ）。
// 手: 並べる { t: 'place', ships: [[段, 列, たてか], …]（FLEETS のその広さの船の順） } / 撃つ = マスの番号 / ソナー { t: 'sonar', c: 真ん中のマスの番号 }
//   / サルボ { t: 'salvo', cells: [マスの番号, …], n: 何手目か（局面の count） }。n があるので、同じ手が2回届いても2回目は反則になる。

// 詳細設定「人数」（2026-10-26 本人の依頼。key は players）: 2人（最初）・3人。3人では、1回撃つと残っている2人の海の同じマスに同時に当たる（本人の選択）。
//   作り（Claude の判断）: 3人のときだけ局面に np: 3 と out（脱落したか）・outAt（何手目で脱落したか）を持ち、2人の局面は前と全く同じ形。
//   並べる順は 0 → 1 → 2、撃つ番は脱落していない人を順に回る。shots[p] は「p がそのマスを撃ったか」で、残っている相手みんなの海に効く。
//   ある人の海のマスは、ほかのだれかが撃っていれば撃たれたと見る（だれの弾でも当たり・沈むは同じ）。船を全部沈められた人は脱落し、最後に残った人の勝ち。
//   1発で2人とも脱落させたら撃った人の勝ち（2人は同じ順位）。ソナー・当たったらもう一度・サルボは3人では使わない（盤が2つあって分かりにくいため）。
//   CPU は、当たりを追っている相手（いなければくじ）を1人決め、その人の海で2人のときと同じ考え方で選ぶ（ほかの人が撃ったあとも見る）。
//   手は2人のときと同じ（並べる { t: 'place', ships } / 撃つ = マスの番号）。
// 4人（2026-11-13 本人の依頼。Claude の推奨を本人が承認）: 3人と同じ作りで np: 4。1回撃つと残っている3人の海の同じマスに同時に当たる。
//   画面は4つの海（相手3つ＋自分）を2列に並べる（style.css の .ks.ks4）。
// 詳細設定「勝ち方」（2026-11-22 本人の依頼「ヒット数で競うルール」。key は win）: 生き残り（最初。今まで）・ヒット数。3人・4人だけ（2人では、相手を全部沈めた人の
//   ヒット数が必ず多くなり、今までと同じ結果になるため。本人が承認）。ヒット数では局面に hitN（席ごとの数）を持ち、撃った人に、当たった海のうち
//   まだだれも当てていないマスの数だけ足す（ほかの人が当てたあとのマスに当たっても数えない。Claude の判断）。終わりは今までどおり最後の1人になったとき。
//   勝ち負けは resultHits（ヒット数の多い順。1位が2人以上なら引き分け）。生き残りのときは局面に hitN を持たないので、前と全く同じ形。
// 詳細設定「船を動かす」（2026-11-30 の50回目の案。本人が選んだ。key は move、最初は なし）: 撃つ代わりに、まだ1発も当たっていない自分の船を1隻、上下左右へ1マスずらせる。
//   Claude の判断: 2人だけ（ソナーと同じ）。1人3回まで（MOVES。回数を決めないと、逃げてばかりで撃たない番が続けられるため）。使ったら相手の番。
//   相手がもう撃ったマス（はずれのマス）へは動かせない（動かした先で、前の弾が急に当たりに変わらないように）。盤の外・ほかの船と重なる所・
//   船をくっつけないでは となり合う所へも動かせない。相手には「船を1隻動かした」とだけ出し、どの船かは出さない（局面には入っている簡易の隠し方）。
//   ありのときだけ局面に shift（席ごとの残りの回数）を持つ（なしなら前と全く同じ形）。
//   手 { t: 'move', k: 船の番号, d: 向き（0 上・1 右・2 下・3 左） }。CPU は自分の船と相手が撃ったマスだけを見て、まわりに弾が集まってきた船を逃がす（moveCpu）。

import { CPU_SETTING, esc, tapUp } from './util.js';

// 海の見出しの名前（2026-11-22 本人の依頼「〇番手の海を○○（設定してある名前）の海に」）: オンラインでは main.js が席ごとの名前を o.names で渡す。
// 名前は外から来た文字なので、見出しは textContent で出し、innerHTML に入れるときは esc を通す。名前が無い（同じ画面の確認など）ときは席の呼び名
const seatName = (q, o) => (typeof o?.names?.[q] === 'string' && o.names[q] ? o.names[q] : game.players[q]);
// 自分の海の見出し。観戦の人がほかの人の画面を見ているとき（o.watching。me はその人の席）は名前で出す（room.md）
const mySea = (me, o) => (o.watching ? `${seatName(me, o)}の海` : 'あなたの海');

export const N = 10; // 最初の一辺
export const SHIPS = [5, 4, 3, 3, 2]; // 10×10 の船
export const FLEETS = { 10: SHIPS, 8: [4, 3, 3, 2] }; // 一辺 → 船の長さの一覧
export const fleetOf = (n) => FLEETS[n] ?? SHIPS;
const sizeOf = (s) => s.size ?? N;
const shipName = (len) => `${len}マスの船`;

// まわり8マス（盤の外は除く）。n は一辺
function around(i, n) {
  const r0 = Math.floor(i / n);
  const c0 = i % n;
  const out = [];
  for (let r = r0 - 1; r <= r0 + 1; r++) for (let c = c0 - 1; c <= c0 + 1; c++) if ((r !== r0 || c !== c0) && r >= 0 && r < n && c >= 0 && c < n) out.push(r * n + c);
  return out;
}
// 別の船どうしが（ななめも含めて）となり合っているか。grid は各マスの船の番号（-1 は海）
const touching = (grid, n) => grid.some((k, i) => k >= 0 && around(i, n).some((j) => grid[j] >= 0 && grid[j] !== k));

// 並べ方 → 各マスの船の番号（-1 は海）。並べられなければ null。n は一辺。apart は「船をくっつけない」
export function layout(ships, n = N, apart = false) {
  const SHIPS = fleetOf(n);
  const N = n;
  if (!Array.isArray(ships) || ships.length !== SHIPS.length) return null;
  const grid = Array(N * N).fill(-1);
  for (let k = 0; k < SHIPS.length; k++) {
    const x = ships[k];
    if (!Array.isArray(x) || x.length !== 3) return null;
    const [r, c, v] = x;
    if (!Number.isInteger(r) || !Number.isInteger(c) || typeof v !== 'boolean') return null;
    for (let j = 0; j < SHIPS[k]; j++) {
      const rr = r + (v ? j : 0);
      const cc = c + (v ? 0 : j);
      if (rr < 0 || rr >= N || cc < 0 || cc >= N || grid[rr * N + cc] !== -1) return null;
      grid[rr * N + cc] = k;
    }
  }
  if (apart && touching(grid, N)) return null;
  return grid;
}

// おまかせの並べ方（CPU と「おまかせ」ボタン。ホストか自分の端末だけで動くので Math.random を使ってよい）
// apart（船をくっつけない）のときは、まわり8マスにほかの船が無い所にだけ置く（なしのときは前と全く同じ）
export function randomShips(n = N, apart = false) {
  const SHIPS = fleetOf(n);
  const N = n;
  for (;;) {
    const ships = [];
    const grid = Array(N * N).fill(-1);
    let ok = true;
    for (let k = 0; k < SHIPS.length && ok; k++) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const v = Math.random() < 0.5;
        const r = Math.floor(Math.random() * (v ? N - SHIPS[k] + 1 : N));
        const c = Math.floor(Math.random() * (v ? N : N - SHIPS[k] + 1));
        const cells = Array.from({ length: SHIPS[k] }, (_, j) => (r + (v ? j : 0)) * N + c + (v ? 0 : j));
        if (cells.every((i) => grid[i] === -1 && (!apart || around(i, N).every((j) => grid[j] === -1)))) {
          cells.forEach((i) => { grid[i] = k; });
          ships.push([r, c, v]);
          placed = true;
        }
      }
      ok = placed;
    }
    if (ok) return ships;
  }
}

// マス c を真ん中にした 3×3（盤の外は除く）。n は一辺
export function sonarArea(c, n = N) {
  const N = n;
  const r0 = Math.floor(c / N);
  const c0 = c % N;
  const out = [];
  for (let r = r0 - 1; r <= r0 + 1; r++) for (let k = c0 - 1; k <= c0 + 1; k++) if (r >= 0 && r < N && k >= 0 && k < N) out.push(r * N + k);
  return out;
}

// p が撃った結果から、沈めた船の番号の一覧
const sunkList = (s, p) => fleetOf(sizeOf(s)).map((_, k) => k).filter((k) => s.grid[1 - p].every((g, i) => g !== k || s.shots[p][i]));
const hitsOf = (s, p) => s.shots[p].filter((x, i) => x && s.grid[1 - p][i] >= 0).length;

// サルボで p がこの番に撃つ数: p のまだ沈んでいない船の数（まだ撃っていないマスがそれより少なければ、その数）
export function salvoCount(s, p) {
  const left = fleetOf(sizeOf(s)).length - sunkList(s, 1 - p).length;
  return Math.min(left, s.shots[p].filter((x) => !x).length);
}

/* ---------- 船を動かす ---------- */

export const MOVES = 3; // 1人が船を動かせる回数
export const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // 上・右・下・左
const ARROW = ['↑', '→', '↓', '←'];
// p の船 k のマスの一覧
const cellsOf = (grid, k) => grid.map((g, i) => (g === k ? i : -1)).filter((i) => i >= 0);
// p の船 k を向き d へ1マス動かした並び（動かせなければ null）
export function shiftGrid(s, p, k, d) {
  const N = sizeOf(s);
  const grid = s.grid[p];
  if (!grid || !Number.isInteger(k) || !Number.isInteger(d) || !DIRS[d]) return null;
  const cells = cellsOf(grid, k);
  if (!cells.length || cells.some((i) => s.shots[1 - p][i])) return null; // 1発でも当たった船は動かせない
  const [dr, dc] = DIRS[d];
  const g = grid.map((x) => (x === k ? -1 : x));
  for (const i of cells) {
    const r = Math.floor(i / N) + dr;
    const c = (i % N) + dc;
    if (r < 0 || r >= N || c < 0 || c >= N) return null;
    const j = r * N + c;
    if (g[j] !== -1 || s.shots[1 - p][j]) return null; // ほかの船・相手がもう撃ったマスへは動かせない
    g[j] = k;
  }
  if (s.apart && touching(g, N)) return null;
  return g;
}
// p が動かせる手の一覧
export const shiftMoves = (s, p) => {
  if (!s.shift || !(s.shift[p] > 0) || !s.grid[p]) return [];
  const out = [];
  fleetOf(sizeOf(s)).forEach((_, k) => DIRS.forEach((_, d) => { if (shiftGrid(s, p, k, d)) out.push({ t: 'move', k, d }); }));
  return out;
};

// CPU が船を動かすか: 自分の船のまわり（上下左右）に、相手が撃ったマスがいくつあるか（多いほど狙われている）を数え、
// 一番多い船が ふつう 4つ・つよい 3つ以上なら、その数が一番減る向きへ動かす（減らなければ動かさない）。よわいは動かさない。どれも自分の船と相手が撃ったマスしか見ない。
// 動かすと1発撃てない分だけ遅れるので、すぐ動かすと弱くなる（ふつう 3つ・つよい 2つでは、ふつう-よわい 142・158（300局）と、動かさないときの 167・133 より弱かった）。
// 4つ・3つの実測（2026-11-30）: ふつう-よわい 169・131、よわい-ふつう 122・178（300局ずつ）、つよい-ふつう 159・41、ふつう-つよい 43・157（200局ずつ）。1局に動かすのは 0.5〜1.5回
function moveCpu(s, p, rules) {
  const level = rules?.cpu === 'strong' ? 'strong' : rules?.cpu === 'normal' ? 'normal' : 'weak';
  if (level === 'weak' || !s.shift || !(s.shift[p] > 0)) return null;
  const N = sizeOf(s);
  const shot = s.shots[1 - p];
  const heat = (grid, k) => {
    const near = new Set();
    for (const i of cellsOf(grid, k)) {
      const r = Math.floor(i / N);
      const c = i % N;
      for (const [dr, dc] of DIRS) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr >= 0 && rr < N && cc >= 0 && cc < N && shot[rr * N + cc] && grid[rr * N + cc] !== k) near.add(rr * N + cc);
      }
    }
    return near.size;
  };
  const need = level === 'strong' ? 3 : 4;
  let best = null;
  for (const m of shiftMoves(s, p)) {
    const now = heat(s.grid[p], m.k);
    if (now < need) continue;
    const gain = now - heat(shiftGrid(s, p, m.k, m.d), m.k);
    if (gain > 0 && (!best || gain > best.gain || (gain === best.gain && now > best.now))) best = { m, gain, now };
  }
  return best ? best.m : null;
}

/* ---------- CPU ---------- */

// 船をくっつけないときに、船がないと分かるマスも true にした「撃ったマス」の写し（CPU が見てよい情報だけを使う）:
// 沈めた船のまわり8マス・沈んでいない船の当たりのななめ・当たりが2つ並んでいたらその横（船はまっすぐなので）
function noShipCells(shot, opp, sunk, N) {
  const out = shot.slice();
  const hit = (i) => shot[i] && opp[i] >= 0;
  for (let i = 0; i < N * N; i++) {
    if (!hit(i)) continue;
    const r = Math.floor(i / N);
    const c = i % N;
    if (sunk.has(opp[i])) { for (const j of around(i, N)) if (!hit(j)) out[j] = true; continue; }
    for (const j of around(i, N)) if (Math.floor(j / N) !== r && j % N !== c) out[j] = true; // ななめ
    const side = (rr, cc) => rr >= 0 && rr < N && cc >= 0 && cc < N && hit(rr * N + cc);
    if (side(r, c - 1) || side(r, c + 1)) { if (r > 0) out[i - N] = true; if (r < N - 1) out[i + N] = true; } // よこに並ぶ → 上下は海
    if (side(r - 1, c) || side(r + 1, c)) { if (c > 0) out[i - 1] = true; if (c < N - 1) out[i + 1] = true; } // たてに並ぶ → 左右は海
  }
  return out;
}

// 撃ったマスの結果だけを見て選ぶ（相手の船の位置はのぞかない）。
// よわい: 適当に撃ち、当たったあとは半分だけそのまわりを狙う。ふつう: 当たったらまわりを狙う。
// つよい: それに加えて、残っている船が入れるマスの数で狙いを決める（市松模様に近い撃ち方になる）
// pending（サルボで、この番にもう選んだマスの Set）: 撃ったマスと同じに扱って選ばない。当たったかどうかはまだ分からないので、当たりとしては見ない
function kaisenCpu(s, p, rules, pending = null) {
  const level = rules?.cpu === 'strong' ? 'strong' : rules?.cpu === 'normal' ? 'normal' : 'weak';
  const N = sizeOf(s);
  const SHIPS = fleetOf(N);
  const opp = s.grid[1 - p];
  const sunk = new Set(sunkList(s, p));
  // 船をくっつけない: 船がないと分かるマスは、撃ったマスと同じに扱う（撃たない）
  let shot = s.apart ? noShipCells(s.shots[p], opp, sunk, N) : s.shots[p];
  if (pending?.size) { shot = shot.slice(); for (const i of pending) shot[i] = true; }
  // 沈んでいない船に当たったマス（CPU が知っている情報: 当たったか・どの船が沈んだか）
  const open = [];
  for (let i = 0; i < N * N; i++) if (s.shots[p][i] && opp[i] >= 0 && !sunk.has(opp[i])) open.push(i);
  const free = (r, c) => r >= 0 && r < N && c >= 0 && c < N && !shot[r * N + c];
  let untried = Array.from({ length: N * N }, (_, i) => i).filter((i) => !shot[i]);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  const target = () => {
    const cand = new Map();
    const add = (r, c, w) => { if (free(r, c)) cand.set(r * N + c, (cand.get(r * N + c) ?? 0) + w); };
    for (const i of open) {
      const r = Math.floor(i / N);
      const c = i % N;
      for (const [dr, dc] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        add(r + dr, c + dc, 1);
        // 当たりが2つ並んでいたら、その向きの先を強く狙う
        if (open.includes((r - dr) * N + (c - dc)) && r - dr >= 0 && r - dr < N && c - dc >= 0 && c - dc < N) add(r + dr, c + dc, 4);
      }
    }
    if (!cand.size) return null;
    const best = Math.max(...cand.values());
    return pick([...cand].filter(([, w]) => w === best).map(([i]) => i));
  };

  if (open.length && (level !== 'weak' || Math.random() < 0.5)) {
    const t = target();
    if (t !== null) return t;
  }
  // 残っている船が置ける並び方の数（つよいが使う。ソナーの場所選びにも使う）
  const scoreMap = () => {
    const left = SHIPS.filter((_, k) => !sunk.has(k));
    const score = Array(N * N).fill(0);
    for (const len of left) {
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          for (const v of [false, true]) {
            if (v ? r + len > N : c + len > N) continue;
            const cells = Array.from({ length: len }, (_, j) => (r + (v ? j : 0)) * N + c + (v ? 0 : j));
            if (cells.some((i) => shot[i])) continue;
            for (const i of cells) score[i] += 1;
          }
        }
      }
    }
    return score;
  };
  // ソナー: 当たりを追っていないときに使う（6発撃ったあと。よわいは毎回3割の見込みで）。
  // 場所は よわい 適当・ふつう まだ撃っていないマスが多い所・つよい 船が入れる見込みが大きい所。どれも盤の端に寄らない
  const shots = s.shots[p].filter(Boolean).length; // 実際に撃った数（船がないと分かるマスは数えない）
  if (s.sonarOn && !s.sonar[p] && !pending?.size && shots >= 6 && (level !== 'weak' || Math.random() < 0.3)) {
    const centers = [];
    for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) centers.push(r * N + c);
    if (level === 'weak') return { t: 'sonar', c: pick(centers) };
    const sc = level === 'strong' ? scoreMap() : null;
    const val = (c) => sonarArea(c, N).reduce((a, i) => a + (shot[i] ? 0 : sc ? sc[i] : 1), 0);
    const top = Math.max(...centers.map(val));
    return { t: 'sonar', c: pick(centers.filter((c) => val(c) === top)) };
  }
  // ソナーの結果を使う: まだ見つけていない船のマスが残っていればその中を撃ち、残っていなければその中は撃たない
  // 調べたあとに相手が船を動かしていたら、そのソナーは使わない（船が入ったり出たりしているかもしれないため。2026-11-30 の Codex の点検のあと本人が推奨を承認。
  // 人の画面の数字は調べた時の結果として残す）
  const sn = s.sonar?.[p] && !(s.shift && s.sonar[p].left !== undefined && s.shift[1 - p] < s.sonar[p].left) ? s.sonar[p] : null;
  if (sn) {
    const zone = sn.cells.filter((i) => !shot[i]);
    const rest = sn.n - sn.cells.filter((i) => s.shots[p][i] && opp[i] >= 0).length; // 実際に撃ったマスだけ（pending の当たり外れは見ない）
    if (rest > 0 && zone.length) untried = zone;
    else if (zone.length && zone.length < untried.length) untried = untried.filter((i) => !zone.includes(i));
  }
  if (!untried.length) return null; // サルボで選べるマスが残っていない（下の salvoCpu が残りから選ぶ）
  if (level !== 'strong') return pick(untried);
  // つよい: 残っている船が置ける並び方の数が多いマスを撃つ
  const score = scoreMap();
  const best = Math.max(...untried.map((i) => score[i]));
  return pick(untried.filter((i) => score[i] === best));
}

// サルボの CPU: 撃つ数だけ、いつもの考え方で1マスずつ選ぶ（選んだマスは結果が分からないまま、もう選ばない）。
// 1つ目でソナーを選んだら、その番はソナーだけ
function salvoCpu(s, p, rules) {
  const want = salvoCount(s, p);
  const pending = new Set();
  while (pending.size < want) {
    let c = kaisenCpu(s, p, rules, pending);
    if (c && c.t === 'sonar') return c;
    if (!Number.isInteger(c) || pending.has(c) || s.shots[p][c]) {
      // 船がないと分かるマスしか残っていないときなど: まだ撃っていないマスから適当に
      const rest = s.shots[p].map((x, i) => i).filter((i) => !s.shots[p][i] && !pending.has(i));
      c = rest[Math.floor(Math.random() * rest.length)];
    }
    pending.add(c);
  }
  return { t: 'salvo', cells: [...pending], n: s.count };
}

/* ---------- 3人（np: 3） ---------- */

const np = (s) => s.np ?? 2;
const aliveList = (s) => Array.from({ length: np(s) }, (_, q) => q).filter((q) => !s.out?.[q]);
// q の海のマス i を、q 以外のだれかが撃ったか
const shotOn = (s, q, i) => s.shots.some((sh, r) => r !== q && sh[i]);
// q の沈んだ船の番号（だれの弾でも）
const sunk3 = (s, q) => fleetOf(sizeOf(s)).map((_, k) => k).filter((k) => s.grid[q].every((g, i) => g !== k || shotOn(s, q, i)));
const nextAlive = (s, p) => { for (let k = 1; k <= np(s); k++) { const q = (p + k) % np(s); if (!s.out[q]) return q; } return p; };

function apply3(s, m) {
  const N = sizeOf(s);
  if (s.phase === 'place') {
    if (!m || m.t !== 'place') return null;
    const grid = layout(m.ships, N, !!s.apart);
    if (!grid) return null;
    const g = s.grid.slice();
    g[s.turn] = grid;
    const t = { ...s, grid: g, count: s.count + 1, last: { p: s.turn, placed: true } };
    if (s.turn < np(s) - 1) t.turn = s.turn + 1;
    else { t.phase = 'fire'; t.turn = 0; }
    return t;
  }
  const p = s.turn;
  if (!Number.isInteger(m) || m < 0 || m >= N * N || s.shots[p][m]) return null;
  const shots = s.shots.slice();
  shots[p] = shots[p].slice();
  shots[p][m] = true;
  const t = { ...s, shots, out: s.out.slice(), outAt: s.outAt.slice(), count: s.count + 1 };
  const hits = [];
  const sunks = [];
  const outs = [];
  if (s.hitN) t.hitN = s.hitN.slice();
  for (const q of aliveList(s)) {
    if (q === p) continue;
    if (s.grid[q][m] < 0) continue;
    if (s.hitN && !shotOn(s, q, m)) t.hitN[p] += 1; // ヒット数の勝ち方: まだだれも当てていない船のマスだけ数える
    hits.push(q);
    const before = sunk3(s, q);
    const after = sunk3(t, q);
    for (const k of after) if (!before.includes(k)) sunks.push([q, k]);
    if (after.length === fleetOf(N).length) {
      t.out[q] = true; t.outAt[q] = t.count; outs.push(q);
      // 脱落したときに撃たれていたマスを覚える（見た目だけに使う。脱落した人の海に、そのあとの弾のあとを付けないため。2026-11-19 の Codex の点検）
      t.sealed = (t.sealed ?? []).slice();
      t.sealed[q] = s.grid[q].map((_, i) => shotOn(t, q, i));
    }
  }
  t.last = { p, cell: m, hits, sunks, outs };
  const left = aliveList(t);
  if (left.length === 1) t.won = left[0];
  else t.turn = nextAlive(t, p);
  return t;
}

function result3(s) {
  if (s.hitN) return resultHits(s);
  // 順位: 勝った人が1位、ほかは脱落が遅い人ほど上（同じ手で脱落した人は同じ順位）
  const place = Array.from({ length: np(s) }, (_, q) => (q === s.won ? 1 : 1 + Array.from({ length: np(s) }, (_, r) => r).filter((r) => r === s.won || (s.outAt[r] ?? 0) > (s.outAt[q] ?? 0)).length));
  return { winner: s.won, cells: [], place, ranking: Array.from({ length: np(s) }, (_, q) => q).sort((a, b) => place[a] - place[b]) };
}

// ヒット数の勝ち方（2026-11-22 本人の依頼。3人・4人だけ）: 終わるのはいつもどおり最後の1人になったとき（s.won に残った人）。
// 順位はヒット数の多い順（同じ数は同じ順位）。1位が2人以上なら引き分け（winner: null。だれも勝ちにしない。マンカラの3人と同じ）
function resultHits(s) {
  const n = np(s);
  const place = Array.from({ length: n }, (_, q) => 1 + s.hitN.filter((h) => h > s.hitN[q]).length);
  const top = Array.from({ length: n }, (_, q) => q).filter((q) => place[q] === 1);
  return { winner: top.length === 1 ? top[0] : null, cells: [], place, ranking: Array.from({ length: n }, (_, q) => q).sort((a, b) => place[a] - place[b] || a - b), hits: s.hitN.slice() };
}

// 3人の CPU: 相手を1人決めて、その人の海を2人のときと同じ考え方で撃つ
function cpu3(s, p, rules) {
  if (s.phase === 'place') return { t: 'place', ships: randomShips(sizeOf(s), !!s.apart) };
  const N = sizeOf(s);
  const foes = aliveList(s).filter((q) => q !== p);
  const chasing = foes.filter((q) => {
    const sk = new Set(sunk3(s, q));
    return s.grid[q].some((k, i) => k >= 0 && !sk.has(k) && shotOn(s, q, i));
  });
  const pool = chasing.length ? chasing : foes;
  const q = pool[Math.floor(Math.random() * pool.length)];
  // 2人の局面に見立てる: 0 = 自分、1 = 相手 q。撃ったマス = 自分が撃ったマス ＋ q の海でほかの人が撃ったマス
  const seen = Array.from({ length: N * N }, (_, i) => s.shots[p][i] || shotOn(s, q, i));
  const v = { size: N, apart: s.apart, sonarOn: false, sonar: [null, null], salvo: false, grid: [s.grid[p], s.grid[q]], shots: [seen, Array(N * N).fill(false)] };
  const c = kaisenCpu(v, 0, rules);
  if (Number.isInteger(c) && !s.shots[p][c]) return c;
  const rest = s.shots[p].map((x, i) => (x ? -1 : i)).filter((i) => i >= 0);
  return rest[Math.floor(Math.random() * rest.length)];
}

function info3(s) {
  const l = s.last;
  if (!l || s.phase === 'place' || s.won !== null || s.gave !== undefined) return '';
  if (l.placed) return '　'; // 1発目の前も1行空けておく（1発目で行が増え、海が約24px下がった。2027-01-02）
  const name = (q) => `<b class="pl p${q}">${game.players[q]}</b>`;
  const who = name(l.p);
  if (!l.hits.length) return `${who}の弾は ${np(s) > 3 ? 'どの海も' : 'どちらの海も'} はずれ`;
  const sunk = l.sunks.map(([q, k]) => `${name(q)}の${shipName(fleetOf(sizeOf(s))[k])}`).join('と');
  const outs = l.outs.length ? `。${l.outs.map(name).join('と')}は全部の船が沈んだ！` : '';
  return `${who}の弾が${l.hits.map(name).join('と')}の海に<b>命中！</b>${sunk ? `${sunk}を沈めた` : ''}${outs}`;
}

// 3人の海の盤。owner の海に、ほかのだれかが撃ったあとを出す（いちばん新しい弾には印）
function sea3(s, owner, { title, showShips, onShoot = null, small = false, mine = null }) {
  const box = document.createElement('div');
  box.className = 'ks-sea' + (small ? ' small' : '');
  const head = document.createElement('div');
  head.className = 'ks-title';
  head.textContent = title;
  const N = sizeOf(s);
  const grid = document.createElement('div');
  grid.className = 'ks-grid';
  grid.style.gridTemplateColumns = `repeat(${N}, 1fr)`;
  const ships = s.grid[owner];
  const sunk = ships ? new Set(sunk3(s, owner)) : new Set();
  for (let i = 0; i < N * N; i++) {
    const shot = ships ? (s.sealed?.[owner] ? s.sealed[owner][i] : shotOn(s, owner, i)) : false;
    const k = ships ? ships[i] : -1;
    const can = onShoot && !s.shots[mine][i];
    const cell = document.createElement(can ? 'button' : 'div');
    let cls = 'ks-cell';
    if (k >= 0 && (showShips || sunk.has(k))) cls += ' ship' + (sunk.has(k) ? ' sunk' : '');
    if (shot) cls += k >= 0 ? ' hit' : ' miss';
    else if (mine !== null && mine !== owner && !s.out[owner] && s.shots[mine][i]) cls += ' miss'; // 自分の海と脱落した人の海には付けない（2026-11-19 の Codex の点検）。 自分が撃ったマス（この海にはまだだれも撃っていない形でも、もう撃てない）
    // いちばん新しい弾の枠も、脱落した人の海には付けない（脱落させた弾だけは付ける。前は、脱落のあとの弾の枠だけが印の無いマスに出ていた。2026-11-19）
    if (s.last && !s.last.placed && s.last.cell === i && s.last.p !== owner && (!s.out[owner] || s.last.outs?.includes(owner))) cls += ' last';
    if (can) {
      cell.type = 'button';
      cls += ' playable';
      cell.onclick = () => onShoot(i);
      cell.setAttribute('aria-label', `${Math.floor(i / N) + 1}段目 ${(i % N) + 1}列目`);
    }
    cell.className = cls;
    grid.append(cell);
  }
  box.append(head, grid);
  return box;
}

function render3(root, s, o) {
  const me = Number.isInteger(o.me) && o.me >= 0 ? o.me : null;
  const over = s.won !== null || s.gave !== undefined; // gave: 参りましたで終わった（util.js の withGiveUp）
  const status = document.createElement('p');
  status.className = 'cc-log';
  const left = (q) => fleetOf(sizeOf(s)).length - sunk3(s, q).length;
  status.innerHTML = '残りの船: ' + Array.from({ length: np(s) }, (_, q) => `<b class="pl p${q}">${q === me && !o.watching ? 'あなた' : esc(seatName(q, o))}</b> ${s.out[q] ? '脱落' : `${left(q)}隻`}${s.hitN ? `・ヒット ${s.hitN[q]}` : ''}`).join(' ／ ')
    // ほかの人の番の間も、自分の画面では見えない字で場所を空けておく（番が替わるたびに、海が約46px上下に動いた。2027-01-02）
    + (o.canMove || (me !== null && !over && !o.watching) ? `<br><span${o.canMove ? '' : ' class="keep-room"'}>マスを押すと、残っている${np(s) > 3 ? '全員' : '2人'}の海の同じマスに撃ちます</span>` : '');
  root.append(status);
  const n = np(s);
  if (n > 3) root.classList.add('ks4');
  const order = me === null ? Array.from({ length: n }, (_, q) => q) : Array.from({ length: n - 1 }, (_, d) => (me + d + 1) % n);
  for (const q of order) {
    const shoot = o.canMove && me !== null && !s.out[q] ? (i) => o.onMove(i) : null;
    root.append(sea3(s, q, { title: `${seatName(q, o)}の海${s.out[q] ? '（脱落）' : ''}`, showShips: over || s.out[q], onShoot: shoot, mine: me, small: me === null && n < 4 }));
  }
  if (me !== null) root.append(sea3(s, me, { title: mySea(me, o), showShips: true, small: n < 4, mine: me }));
}

/* ---------- 画面 ---------- */

let plc = { key: null, ships: [], sel: 0, vert: false }; // 並べている途中（描き直しで消えないよう外に持つ）
// 推理のメモ（2026-11-11 本人の選択。room.md「UI・UX の4回目」）: 2人のとき、相手の海のまだ撃っていないマスに「ここには無い」の × を付けられる（自分の画面だけ。送らない・保存しない）。
// 「✎ メモ」を押している間は、マスを押すと撃たずに × を付け外しする（相手の番の間も付けられる）。key は自分の席（対局が替わったら、船を並べる間に消す）
let ksMemo = { key: null, cells: new Set(), on: false };
let last = null; // 最後に描いた局面と描き方。押している間に作り直されたボタンとマスも、これで描く
let sonarMode = null; // ソナーで調べる所を選んでいる途中なら「対局の鍵:手の数:自分の番号」（描き直しで消えないよう外に持つ）
const SHELL_GAP = 140; // 一斉射撃の弾を1発ずつずらす ms
let fxKey = null; // 着弾の動きを付けた手（同じ手で描き直したとき、推理のメモの付け外しなど、もう一度落とさない）
let salvoSel = { key: null, cells: [] }; // サルボで選んでいる途中のマス（この端末だけ。手の一覧に入れない。key は「対局の鍵:手の数:自分の番号」）
let shiftMode = { key: null, k: null }; // 船を動かす: 動かす船を選んでいる途中なら key に「対局の鍵:手の数:自分の番号」、k に選んだ船の番号

const game = {
  id: 'kaisen',
  name: '海戦ゲーム',
  icon: '🚢',
  desc: '自分の海に船を隠して並べ、交代で相手の海を撃つ。相手の船を先に全部沈めた方の勝ち',
  ready: true,
  noLocal: true,
  noUndo: true, // オンラインの「待った」は付けない（外れたマスを知ったまま撃ち直せてしまうため。2026-10-06 本人の決定）
  players: ['1番手', '2番手', '3番手', '4番手'],
  seatCount(rules) { return rules?.players === 3 || rules?.players === 4 ? rules.players : 2; },
  settings: [
    CPU_SETTING,
    { key: 'players', label: '人数', desc: '3人・4人では、1回撃つと残っているほかの全員の海の同じマスに同時に撃ちます（ソナー・当たったらもう一度・サルボは使えません）', def: 2, choices: [[2, '2人'], [3, '3人'], [4, '4人']] },
    { key: 'sonar', label: 'ソナー', desc: '撃つ代わりに1回だけ、相手の海の 3×3 に船のマスがいくつあるか調べられる（使ったら相手の番）', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'again', label: '当たったらもう一度', desc: '当たったら（沈めたときも）続けてもう1回撃てる。外れたら相手の番（サルボありのときは効かない）', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'size', label: '海の広さ', desc: '8×8 は船が4隻（4・3・3・2マス）で、早く終わる', def: 10, choices: [[10, '10×10（船5隻）'], [8, '8×8（船4隻）']] },
    { key: 'apart', label: '船をくっつけない', desc: '船どうしを、ななめも含めてとなりに置けない（よくある決まり）', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'salvo', label: 'サルボ', desc: '1回の番で、自分の残っている船の数だけマスを選んでまとめて撃つ（「当たったらもう一度」は効かない）', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'move', label: '船を動かす', desc: `2人のときだけ。撃つ代わりに、まだ当たっていない自分の船を1隻、上下左右へ1マスずらせる（1人${MOVES}回まで。相手がもう撃ったマスへは動かせない）`, def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'win', label: '勝ち方', desc: '3人・4人のときだけ。ヒット数では最後の1人になるまで続け、ほかの人の海に当てたマスが一番多い人の勝ち（だれかがもう当てたマスは数えない）', def: 'survive', choices: [['survive', '生き残り'], ['hits', 'ヒット数']] },
  ],

  init({ rules = {} } = {}) {
    const n = Number(rules.size) === 8 ? 8 : N;
    if (rules.players === 3 || rules.players === 4) {
      const k = rules.players;
      const each = (x) => Array.from({ length: k }, x);
      return { np: k, size: n, salvo: false, again: false, apart: rules.apart === 'on', sonarOn: false, sonar: each(() => null), phase: 'place', turn: 0, grid: each(() => null), shots: each(() => Array(n * n).fill(false)), out: each(() => false), outAt: each(() => 0), last: null, won: null, count: 0, ...(rules.win === 'hits' ? { hitN: each(() => 0) } : {}) };
    }
    const salvo = rules.salvo === 'on';
    const s = { size: n, salvo, again: rules.again === 'on' && !salvo, apart: rules.apart === 'on', sonarOn: rules.sonar === 'on', sonar: [null, null], phase: 'place', turn: 0, grid: [null, null], shots: [Array(n * n).fill(false), Array(n * n).fill(false)], last: null, won: null, count: 0 };
    return rules.move === 'on' ? { ...s, shift: [MOVES, MOVES] } : s;
  },

  turn(s) { return s.turn; },

  apply(s, m) {
    if (s.won !== null) return null;
    if (np(s) > 2) return apply3(s, m);
    const N = sizeOf(s);
    if (s.phase === 'place') {
      if (!m || m.t !== 'place') return null;
      const grid = layout(m.ships, N, !!s.apart);
      if (!grid) return null;
      const g = s.grid.slice();
      g[s.turn] = grid;
      const t = { ...s, grid: g, count: s.count + 1, last: { p: s.turn, placed: true } };
      if (s.turn === 0) t.turn = 1;
      else { t.phase = 'fire'; t.turn = 0; }
      return t;
    }
    const p = s.turn;
    if (m && m.t === 'sonar') {
      if (!s.sonarOn || s.sonar?.[p] || !Number.isInteger(m.c) || m.c < 0 || m.c >= N * N) return null;
      const cells = sonarArea(m.c, N).filter((i) => !s.shots[p][i]);
      const n = cells.filter((i) => s.grid[1 - p][i] >= 0).length;
      const sonar = s.sonar.slice();
      // 船を動かすがありのときだけ、調べた時の相手の残りの動かせる回数（left）を覚える（CPU が、そのあと相手が動かしたかを見る。下の kaisenCpu）
      sonar[p] = s.shift ? { c: m.c, n, cells, left: s.shift[1 - p] } : { c: m.c, n, cells };
      return { ...s, sonar, turn: 1 - p, count: s.count + 1, last: { p, sonar: m.c, n } };
    }
    if (m && m.t === 'move') {
      if (!s.shift || !(s.shift[p] > 0)) return null;
      const g = shiftGrid(s, p, m.k, m.d);
      if (!g) return null;
      const grid = s.grid.slice();
      grid[p] = g;
      const shift = s.shift.slice();
      shift[p] -= 1;
      return { ...s, grid, shift, turn: 1 - p, count: s.count + 1, last: { p, moved: true, k: m.k, d: m.d } };
    }
    if (m && m.t === 'salvo') {
      // サルボ: 撃つ数ちょうど・重ならない・まだ撃っていないマスだけ。何手目か（n）が合わない手（同じ手が2回届いたときなど）は反則
      if (!s.salvo || m.n !== s.count || !Array.isArray(m.cells) || m.cells.length !== salvoCount(s, p)) return null;
      const seen = new Set();
      for (const c of m.cells) {
        if (!Number.isInteger(c) || c < 0 || c >= N * N || s.shots[p][c] || seen.has(c)) return null;
        seen.add(c);
      }
      const shots = s.shots.slice();
      shots[p] = shots[p].slice();
      for (const c of m.cells) shots[p][c] = true;
      const t = { ...s, shots, turn: 1 - p, count: s.count + 1 };
      const before = sunkList(s, p);
      const sunks = sunkList(t, p).filter((k) => !before.includes(k));
      const hits = m.cells.filter((c) => s.grid[1 - p][c] >= 0).length;
      t.last = { p, salvo: m.cells.slice(), hit: hits > 0, hits, sunk: sunks.length ? sunks[0] : null, sunks };
      if (hitsOf(t, p) === fleetOf(N).reduce((a, b) => a + b, 0)) t.won = p;
      return t;
    }
    if (s.salvo || !Number.isInteger(m) || m < 0 || m >= N * N) return null; // サルボありのときは1マスずつは撃てない
    if (s.shots[p][m]) return null;
    const shots = s.shots.slice();
    shots[p] = shots[p].slice();
    shots[p][m] = true;
    const k = s.grid[1 - p][m];
    const t = { ...s, shots, turn: s.again && k >= 0 ? p : 1 - p, count: s.count + 1 };
    const before = sunkList(s, p);
    const after = k >= 0 ? sunkList(t, p) : before;
    t.last = { p, cell: m, hit: k >= 0, sunk: after.length > before.length ? k : null };
    if (hitsOf(t, p) === fleetOf(N).reduce((a, b) => a + b, 0)) t.won = p;
    return t;
  },

  result(s) {
    if (s.won === null) return null;
    if (np(s) > 2) return result3(s);
    return { winner: s.won, cells: [] };
  },

  cpu(s, p, rules) {
    if (np(s) > 2) return cpu3(s, p, rules);
    if (s.phase === 'place') return { t: 'place', ships: randomShips(sizeOf(s), !!s.apart) };
    return moveCpu(s, p, rules) ?? (s.salvo ? salvoCpu(s, p, rules) : kaisenCpu(s, p, rules));
  },

  // 一斉射撃（サルボ）は、最後の弾の当たり外れが出るまで待つ（2026-12-25。1発のときは今までどおり）
  cpuDelay(s) {
    const n = s.last?.salvo?.length ?? 1;
    return n > 1 ? (n - 1) * SHELL_GAP + 850 : undefined;
  },

  sound(a, b) {
    const l = b.last;
    if (!l || l.placed || l.moved) return 'place';
    if (l.sonar !== undefined) return 'question';
    if (Array.isArray(l.hits)) return l.sunks.length ? 'punch' : l.hits.length ? 'hit' : 'pop'; // 3人（サルボの hits は当たった数なので、ここに入れない。入れると当たっても外れの音になる）
    return l.sunk !== null ? 'punch' : l.hit ? 'hit' : 'pop';
  },

  info(s) {
    if (np(s) > 2) return info3(s);
    const l = s.last;
    if (!l || s.phase === 'place' || s.won !== null || s.gave !== undefined) return '';
    if (l.placed) return '　'; // 1発目の前も1行空けておく（info3 と同じ）
    const who = `<b class="pl p${l.p}">${game.players[l.p]}</b>`;
    // ソナー・もう一度は、幅320・字「大きい」でも1行に収まる長さで（2行に折れるたびに、海が約24px上下に動いた。2027-01-02）
    if (l.sonar !== undefined) return `<small>${who}のソナー: 撃っていない船のマス <b>${l.n}つ</b></small>`;
    if (l.moved) return `${who}が船を1隻<b>動かした</b>（のこり ${s.shift[l.p]}回）`;
    if (l.salvo) {
      const n = l.salvo.length;
      const sunk = l.sunks.length ? `。${l.sunks.map((k) => shipName(fleetOf(sizeOf(s))[k])).join('と')}を沈めた！` : '';
      return `${who}のサルボ（${n}発）: ${l.hits ? `<b>命中 ${l.hits}</b>` : '命中 0'}・はずれ ${n - l.hits}${sunk}`;
    }
    const more = s.again && l.hit ? '（もう1回）' : '';
    if (l.sunk !== null) return `<small>${who}が${shipName(fleetOf(sizeOf(s))[l.sunk])}を沈めた！${more}</small>`;
    return `${who}の弾は${l.hit ? '<b>命中！</b>' : 'はずれ'}${more}`;
  },

  // 着弾（2026-11-27 の UI・UX の14回目）: 新しく撃ったマス（.last のうち撃ったあとのあるもの）に、弾が上から落ちてきて、はずれは水しぶきの輪、当たり（沈めたも）は火花。
  // 印（・と ✕）と当たりの色は、弾が着いてから出す。サルボは1発ずつ少しずらす。沈めたときに船の形を出す動きは本人が不採用にした
  render(root, s, o) {
    last = { s, o };
    this.renderSeas(root, s, o);
    // 新しい手でない描き直し（「↺ さっきの手」の1手前の画面・次の対局の並べる画面 など）で覚えを消す。消さないと、同じ手をもう一度見せるときや、
    // 次の対局の1発目が前の対局と同じときに弾が落ちなかった（2026-11-27 の Codex の点検）。推理のメモの付け外しは同じ o（fresh のまま）で描き直すので、そのときは落とさない
    if (!o.fresh) fxKey = null;
    // ソナーは撃っていないので落とさない（撃ったあとのマスを真ん中に調べると、前の弾がもう一度落ちていた。同じ点検）
    // 参りましたの手（util.js の withGiveUp。s.last は参る前の弾のまま）でも落とさない（描き直しで覚えが消えたあとに参ると、前の弾がもう一度落ちた。2026-11-30 の Codex の点検）
    if (!o.fresh || !s.last || s.last.placed || s.last.sonar !== undefined || s.gave !== undefined || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    const key = `${o.me}:${s.turn}:${JSON.stringify(s.last)}`;
    if (fxKey === key) return;
    fxKey = key;
    let k = 0;
    for (const c of root.querySelectorAll('.ks-cell.last')) {
      if (!c.matches('.hit, .miss')) continue;
      c.classList.add('impact');
      c.style.setProperty('--d', `${k++ * SHELL_GAP}ms`);
      const shell = document.createElement('span');
      shell.className = 'ks-shell';
      const fx = document.createElement('span');
      fx.className = 'ks-fx ' + (c.classList.contains('hit') ? 'hit' : 'miss');
      for (const e of [shell, fx]) { e.setAttribute('aria-hidden', 'true'); c.append(e); }
    }
    if (k && this.result(s)) root.querySelector('.ks-cell.impact').dataset.endHold = String((k - 1) * 140 + 870); // 判子は最後の弾の火花が消えてから（main.js の render）
  },

  renderSeas(root, s, o) {
    const me = Number.isInteger(o.me) && o.me >= 0 ? o.me : null; // 観戦（-1）と同じ画面（null）はどちらの船も見せない
    root.innerHTML = '';
    root.className = 'board ks';
    const over = s.won !== null || s.gave !== undefined; // gave: 参りましたで終わった（util.js の withGiveUp）

    if (s.phase === 'place') {
      // 並べている間に推理のメモを忘れる（次の対局で自分の船を前と同じ形に並べると、前の対局のメモが残っていた。2026-11-11 Codex の点検）
      ksMemo = { key: null, cells: new Set(), on: false };
      if (o.canMove && me !== null) { renderPlace(root, s, o); return; }
      if (np(s) > 2) {
        const p = document.createElement('p');
        p.className = 'cc-log';
        p.textContent = `${seatName(s.turn, o)}が船を並べています…`;
        root.append(p);
        if (me !== null && s.grid[me]) root.append(sea3(s, me, { title: mySea(me, o), showShips: true, mine: me }));
        return;
      }
      const p = document.createElement('p');
      p.className = 'cc-log';
      p.textContent = me === s.turn || over ? '' : `${seatName(s.turn, o)}が船を並べています…`;
      root.append(p);
      if (over) {
        // 並べている途中の参りました: ふつうに終わったときと同じく、並べ終わった人の海を船つきで見せる（観戦・参った人にも。2026-11-12 の Codex の点検）
        for (const q of [0, 1]) if (s.grid[q]) root.append(sea(s, q, { title: q === me ? mySea(me, o) : `${seatName(q, o)}の海`, showShips: true, small: q !== me }));
        return;
      }
      if (me !== null && s.grid[me]) root.append(sea(s, me, { title: mySea(me, o), showShips: true }));
      return;
    }

    if (np(s) > 2) { render3(root, s, o); return; }
    const status = document.createElement('p');
    status.className = 'cc-log';
    if (me !== null) {
      const left = (p) => fleetOf(sizeOf(s)).length - sunkList(s, p).length;
      const [mine, his] = o.watching ? [seatName(me, o), seatName(1 - me, o)] : ['あなた', '相手'];
      status.textContent = `残りの船: ${mine} ${left(1 - me)}隻 ／ ${his} ${left(me)}隻` + (s.salvo && !over ? `（サルボ: 1回に ${salvoCount(s, me)}発）` : '')
        + (s.shift && !over ? `　船を動かせる回数: ${mine} ${s.shift[me]} ／ ${his} ${s.shift[1 - me]}` : '');
    }
    root.append(status);

    if (me === null) {
      // 観戦: 両方の海の撃たれたあとだけ（終わったら船も）
      root.append(sea(s, 1, { title: `${seatName(1, o)}の海（${seatName(0, o)}が撃つ）`, showShips: over, small: true }));
      root.append(sea(s, 0, { title: `${seatName(0, o)}の海（${seatName(1, o)}が撃つ）`, showShips: over, small: true }));
      return;
    }
    const canSonar = o.canMove && s.sonarOn && !s.sonar[me];
    const canShift = o.canMove && !!s.shift && s.shift[me] > 0 && shiftMoves(s, me).length > 0;
    const now = `${o.gk}:${s.count}:${me}`; // 選んでいる途中の鍵。対局の鍵（o.gk）も入れないと、始め直した対局の同じ手番に残った
    const shifting = canShift && shiftMode.key === now;
    if (!shifting && shiftMode.key) shiftMode = { key: null, k: null };
    if (shifting && sonarMode) sonarMode = null;
    const aiming = !shifting && canSonar && sonarMode === now;
    // サルボ: 押すと選ぶ・もう一度押すと外す。決まった数を選ぶと「撃つ」が押せる
    const salvo = o.canMove && s.salvo;
    const want = salvo ? salvoCount(s, me) : 0;
    if (salvo && salvoSel.key !== now) salvoSel = { key: now, cells: [] };
    const picked = salvo ? salvoSel.cells : [];
    const draw = () => game.render(root, last.s, last.o);
    const foe = `${seatName(1 - me, o)}の海`;
    const title = aiming ? `${foe} — ソナーで調べる所（3×3の真ん中）を選ぶ`
      : salvo ? `${foe} — 撃つマスを${want}つ選ぶ（${picked.length < want ? `あと${want - picked.length}つ` : '「撃つ」を押す'}）`
      : o.canMove ? `${foe} — 撃つマスを選ぶ` : foe;
    const toggle = (i) => {
      const k = picked.indexOf(i);
      if (k >= 0) picked.splice(k, 1);
      else if (picked.length < want) picked.push(i);
      else return; // もう決まった数を選んでいる（外してから選び直す）
      draw();
    };
    // 鍵は自分の席だけ（対局が替わったときは、上の並べている間の描き直しで消える）。前は自分の船の並びも入れていて、「船を動かす」で自分の船を動かすと、
    // 相手の海は変わっていないのにメモが全部消えた（2026-11-30 の Codex の点検）
    const mk = String(me);
    if (ksMemo.key !== mk) ksMemo = { key: mk, cells: new Set(), on: false };
    const memoOn = ksMemo.on && !over && !aiming;
    const noteCell = (i) => { if (ksMemo.cells.has(i)) ksMemo.cells.delete(i); else ksMemo.cells.add(i); draw(); };
    const shoot = shifting ? null : memoOn ? noteCell : aiming ? (i) => { sonarMode = null; o.onMove({ t: 'sonar', c: i }); } : salvo ? toggle : o.canMove ? (i) => o.onMove(i) : null;
    root.append(sea(s, 1 - me, { title: shifting ? foe : memoOn ? `${foe} — 「ここには無い」と思うマスを押して × を付ける（もう一度で消す）` : title, showShips: over, onShoot: shoot, aiming, picked, memo: over ? null : ksMemo.cells }));
    if (!over && !o.watching) {
      const row = document.createElement('div');
      row.className = 'cc-actions ks-acts';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn small ' + (memoOn ? 'primary' : 'ghost');
      b.textContent = memoOn ? '✎ メモをやめる（撃つに戻る）' : '✎ メモ（無いマスに × を付ける）';
      b.setAttribute('aria-pressed', String(memoOn));
      tapUp(b, () => { ksMemo.on = !ksMemo.on; draw(); }); // 押している間に相手が撃つと作り直される
      row.append(b);
      root.append(row);
    }
    if (salvo || canSonar || canShift) {
      const acts = document.createElement('div');
      acts.className = 'cc-actions ks-acts';
      const btn = (text, cls, fn, disabled = false) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn small ' + cls;
        b.textContent = text;
        b.disabled = disabled;
        b.onclick = fn;
        acts.append(b);
      };
      if (shifting) {
        // 動かす船を選んだら、動かせる向きだけ押せる
        const k = shiftMode.k;
        DIRS.forEach((_, d) => btn(ARROW[d], 'secondary ks-dir', () => { shiftMode = { key: null, k: null }; o.onMove({ t: 'move', k, d }); }, k === null || !shiftGrid(s, me, k, d)));
        btn('やめて撃つ', 'ghost', () => { shiftMode = { key: null, k: null }; draw(); });
        root.append(acts);
        const movable = new Set(shiftMoves(s, me).map((m) => m.k));
        root.append(sea(s, me, { title: k === null ? 'あなたの海 — 動かす船を選ぶ（まだ当たっていない船だけ）' : 'あなたの海 — 動かす向きを上の矢印で選ぶ', showShips: true, pick: { movable, sel: k, onPick: (j) => { shiftMode = { ...shiftMode, k: j }; draw(); } } }));
        return;
      }
      if (canShift) btn(`🚢 船を動かす（のこり${s.shift[me]}回）`, 'secondary', () => { shiftMode = { key: now, k: null }; sonarMode = null; draw(); });
      if (salvo && !aiming) {
        btn(`🎯 撃つ（${picked.length}/${want}）`, 'primary', () => {
          if (picked.length !== want) return;
          const cells = picked.slice();
          salvoSel = { key: null, cells: [] };
          o.onMove({ t: 'salvo', cells, n: s.count });
        }, picked.length !== want);
        if (picked.length) btn('選び直す', 'ghost', () => { picked.length = 0; draw(); });
      }
      if (canSonar) btn(aiming ? 'ソナーをやめて撃つ' : '📡 ソナーを使う（1回だけ）', aiming ? 'ghost' : 'secondary', () => { sonarMode = aiming ? null : now; draw(); });
      root.append(acts);
    }
    root.append(sea(s, me, { title: mySea(me, o), showShips: true, small: true }));
  },
};

// 海の盤。owner の海に、相手（1 - owner）が撃ったあとを出す
// pick（船を動かすで船を選ぶとき）: { movable: 動かせる船の番号の Set, sel: 選んだ船, onPick(船の番号) }
function sea(s, owner, { title, showShips, onShoot = null, small = false, aiming = false, picked = [], memo = null, pick = null }) {
  const box = document.createElement('div');
  box.className = 'ks-sea' + (small ? ' small' : '');
  const head = document.createElement('div');
  head.className = 'ks-title';
  head.textContent = title;
  const N = sizeOf(s);
  const grid = document.createElement('div');
  grid.className = 'ks-grid';
  grid.style.gridTemplateColumns = `repeat(${N}, 1fr)`; // 見た目の列の数は style.css では10の決め打ちなので、ここで一辺に合わせる
  const shooter = 1 - owner;
  const ships = s.grid[owner];
  const sunk = ships ? new Set(sunkList(s, shooter)) : new Set();
  const sn = s.sonar?.[shooter] ?? null; // この海を調べたソナー
  const zone = sn ? new Set(sonarArea(sn.c, N)) : null;
  for (let i = 0; i < N * N; i++) {
    const shot = s.shots[shooter][i];
    const k = ships ? ships[i] : -1;
    const can = onShoot && (aiming || !shot);
    const pickable = !!pick && k >= 0 && pick.movable.has(k);
    const cell = document.createElement(can || pickable ? 'button' : 'div');
    let cls = 'ks-cell';
    if (k >= 0 && (showShips || sunk.has(k))) cls += ' ship' + (sunk.has(k) ? ' sunk' : '') + (pick && k === pick.sel ? ' on' : '');
    // 船を動かした人の海: 動かした船を縁取る（次の手まで。相手の画面では船を出さないので見えない）
    if (k >= 0 && showShips && s.last?.moved && s.last.p === owner && s.last.k === k) cls += ' moved';
    if (pickable) {
      cell.type = 'button';
      cls += ' playable';
      cell.onclick = () => pick.onPick(k);
      cell.setAttribute('aria-label', `${shipName(fleetOf(N)[k])}を選ぶ`);
    }
    if (shot) cls += k >= 0 ? ' hit' : ' miss';
    if (s.last && !s.last.placed && (s.last.cell === i || s.last.sonar === i || s.last.salvo?.includes(i)) && s.last.p === shooter) cls += ' last';
    if (zone?.has(i)) cls += ' sonar';
    if (memo?.has(i) && !shot) cls += ' memo'; // 推理のメモの ×（2026-11-11）
    if (can) {
      cell.type = 'button';
      cls += ' playable';
      tapUp(cell, () => onShoot(i)); // メモの × は相手の番にも付けられるので、押している間に作り直される
      cell.setAttribute('aria-label', `${Math.floor(i / N) + 1}段目 ${(i % N) + 1}列目${memo?.has(i) && !shot ? '（メモ: 無い）' : ''}`);
    }
    const pk = picked.indexOf(i);
    if (pk >= 0) {
      // サルボで選んだマス（style.css には足さず、ここで色を付ける）。選んだ順の番号を出す
      cell.style.background = '#ffe08a';
      cell.setAttribute('aria-pressed', 'true');
      const b = document.createElement('span');
      b.className = 'ks-sonar-n';
      b.style.background = '#e8590c';
      b.style.color = '#fff';
      b.textContent = pk + 1;
      cell.append(b);
    }
    if (sn && sn.c === i) {
      const b = document.createElement('span');
      b.className = 'ks-sonar-n';
      b.textContent = sn.n;
      b.title = `ソナー: 船のマスが${sn.n}つ`;
      cell.append(b);
    }
    cell.className = cls;
    grid.append(cell);
  }
  if (aiming) grid.classList.add('aiming');
  box.append(head, grid);
  return box;
}

// 船を並べる画面
function renderPlace(root, s, o) {
  const N = sizeOf(s);
  const SHIPS = fleetOf(N);
  const key = `${N}:${s.count}:${s.turn}:${!!s.apart}`; // 一辺と「船をくっつけない」も入れる（変えた次の対局で、前の並べ方を使わないように）
  if (plc.key !== key) plc = { key, ships: SHIPS.map(() => null), sel: 0, vert: false };
  const draw = () => game.render(root, s, o);
  const all = () => (plc.ships.every(Boolean) ? plc.ships : null);
  const occupied = () => {
    const g = Array(N * N).fill(-1);
    plc.ships.forEach((x, k) => {
      if (!x) return;
      for (let j = 0; j < SHIPS[k]; j++) g[(x[0] + (x[2] ? j : 0)) * N + x[1] + (x[2] ? 0 : j)] = k;
    });
    return g;
  };
  const occ = occupied();

  const head = document.createElement('p');
  head.className = 'cc-log';
  head.textContent = plc.sel === null ? '全部並べました。よければ「これで決める」' : `${shipName(SHIPS[plc.sel])}を置くマス（左上のはし）⁠を選ぶ。置いた船を押すと持ち上げます${s.apart ? '（船どうしは、ななめも含めてとなりに置けません）' : ''}`;
  root.append(head);

  const list = document.createElement('div');
  list.className = 'ks-ships';
  SHIPS.forEach((len, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ks-ship' + (plc.sel === k ? ' on' : '') + (plc.ships[k] ? ' done' : '');
    b.innerHTML = '<i></i>'.repeat(len);
    b.setAttribute('aria-label', shipName(len));
    b.onclick = () => { plc.ships[k] = null; plc.sel = k; draw(); };
    list.append(b);
  });
  root.append(list);

  const grid = document.createElement('div');
  grid.className = 'ks-grid place';
  grid.style.gridTemplateColumns = `repeat(${N}, 1fr)`;
  for (let i = 0; i < N * N; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ks-cell playable' + (occ[i] >= 0 ? ' ship' + (occ[i] === plc.sel ? ' on' : '') : '');
    b.onclick = () => {
      if (occ[i] >= 0) { const k = occ[i]; plc.ships[k] = null; plc.sel = k; draw(); return; }
      if (plc.sel === null) return;
      const trial = plc.ships.slice();
      trial[plc.sel] = [Math.floor(i / N), i % N, plc.vert];
      // ほかの船と重ならず盤に収まるか（船をくっつけないときは、となり合わないかも。まだ置いていない船は確かめない）
      const g = Array(N * N).fill(-1);
      let ok = true;
      trial.forEach((x, k) => {
        if (!x || !ok) return;
        for (let j = 0; j < SHIPS[k]; j++) {
          const r = x[0] + (x[2] ? j : 0);
          const c = x[1] + (x[2] ? 0 : j);
          if (r >= N || c >= N || g[r * N + c] !== -1) { ok = false; return; }
          g[r * N + c] = k;
        }
      });
      if (!ok || (s.apart && touching(g, N))) return;
      plc.ships = trial;
      const next = plc.ships.findIndex((x) => !x);
      plc.sel = next < 0 ? null : next;
      draw();
    };
    grid.append(b);
  }
  root.append(grid);

  const acts = document.createElement('div');
  acts.className = 'cc-actions ks-acts';
  const btn = (text, cls, fn, disabled = false) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn small ' + cls;
    b.textContent = text;
    b.disabled = disabled;
    b.onclick = fn;
    acts.append(b);
  };
  btn(plc.vert ? '向き: たて ↕' : '向き: よこ ↔', 'secondary', () => { plc.vert = !plc.vert; draw(); });
  btn('おまかせ', 'secondary', () => { plc.ships = randomShips(N, !!s.apart); plc.sel = null; draw(); });
  btn('やり直す', 'ghost', () => { plc.ships = SHIPS.map(() => null); plc.sel = 0; draw(); });
  btn('これで決める', 'primary', () => { if (all()) o.onMove({ t: 'place', ships: all() }); }, !all());
  root.append(acts);
}

export default game;
