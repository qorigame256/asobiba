// 光線の鏡（2026-12-01 本人が選んだ、Claude が考えた独自ルール）。2人。
// 自分の番に「空いたマスに斜めの鏡（／か＼）を置く」か「どれかの鏡を回す（／と＼を入れ替える）」。
// 2人が1手ずつ打つたびに、両側の出口から光が同時に出て鏡で曲がり、光が初めて通ったマスがその人の色になる（あとから変わらない）。
// 決まった手数を打ったら、色の多いほうの勝ち。
//
// 本人が決めたこと（2026-12-01。どれも Claude の推奨どおり。board-games.md の「2026-12-01 に選んだ傾ける盤」）:
//   相手の的を壊す形はやめ、「光の陣取り」の形で作る。同じ回に2本とも通ったマスはどちらの色にもならない。先に打つ人は1回ごとに交代（A・B → 光 → B・A → 光 → …）。
// Claude の判断（2026-12-01。試し版 tools/probes/mirror-paint-sim.mjs の実測から）:
//   盤は 7×7、1人10手（全部で20手・光るのは10回）。1番手の光は下のふちの左から3列目から上へ、2番手の光は上のふちの右から3列目から下へ出る（盤を180度回すと同じ形）。
//   2手読みどうし100局で 1番手38・2番手52・引き分け10（8手 40・45・15、12手 44・49・7）。手数で大きくは変わらないので、1局が長すぎない10手にした。
//   鏡は色の付いたマスにも置ける。回せるのはだれの鏡でも（鏡に持ち主は無い）。光は鏡の両面ではね返る。同じマスと向きを2回通ったら（輪になったら）そこで止まる。
//   同じ数なら引き分け（試し版の2手読みで1割ほど）。
//
// 局面: { k: 一辺, mir: マスごとの鏡（0 なし・1 ／・2 ＼）, pt: マスごとの色（席の番号。無色は null）, turn, ply, sc: [席ごとの色のマスの数],
//   beams: 最後に光った回の [席ごとの通り道（マスの番号の列）], ends: [席ごとの光の出口（{ r, c } 盤の外の点。輪で止まったら null）], newc: 最後に光った回に色の付いたマス,
//   lit: 最後に光った回の何回目か（0 はまだ）,
//   last: { c: 置いたマス, rot: 回したか } | null, won, seed }
// 手 = 置く: マス*2 + (0 ／・1 ＼)、回す: ROT + マス。

import { CPU_SETTING, boardCpu, boardJudge, col } from './util.js';

export const K = 7;
export const MOVES = 10; // 1人が打つ手の数
export const ROT = 1000;
export const EMIT = [2, 4]; // 席ごとの光の出口の列（1番手は下のふちから上へ、2番手は上のふちから下へ）
const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // 上・右・下・左（dr, dc）
const SL = [1, 0, 3, 2]; // ／ に当たったときの向き
const BS = [3, 2, 1, 0]; // ＼ に当たったときの向き
export const totalPly = () => MOVES * 2;

// ply 手目（0 から）を打つ席: 2手ごとの回で、偶数の回は 0→1、奇数の回は 1→0
export function turnAt(ply) {
  const pos = ply & 1;
  return (ply >> 1) % 2 === 0 ? pos : 1 - pos;
}

// 席 p の光の通り道 { path: マスの番号の列, end: 出ていった盤の外の点 { r, c } | null（輪で止まった） }
export function traceOf(k, mir, p) {
  let r = p === 0 ? k - 1 : 0;
  let c = EMIT[p];
  let d = p === 0 ? 0 : 2;
  const seen = new Uint8Array(k * k * 4); // CPU が何万回も呼ぶので Set でなく配列で
  const path = [];
  while (r >= 0 && r < k && c >= 0 && c < k) {
    const i = r * k + c;
    const key = i * 4 + d;
    if (seen[key]) return { path, end: null };
    seen[key] = 1;
    path.push(i);
    if (mir[i] === 1) d = SL[d];
    else if (mir[i] === 2) d = BS[d];
    r += DIRS[d][0];
    c += DIRS[d][1];
  }
  return { path, end: { r, c } };
}

// 両方の光を出して色を塗った { pt, sc, beams, ends, got: [席ごとに新しく塗った数], newc: 新しく塗ったマス }
export function shine(k, mir, pt, sc) {
  const t = [traceOf(k, mir, 0), traceOf(k, mir, 1)];
  const both = new Set(t[0].path.filter((i) => t[1].path.includes(i)));
  const np = pt.slice();
  const nsc = sc.slice();
  const got = [0, 0];
  const newc = [];
  for (let p = 0; p < 2; p++) {
    for (const i of t[p].path) {
      if (np[i] !== null || both.has(i)) continue;
      np[i] = p;
      nsc[p]++;
      got[p]++;
      newc.push(i);
    }
  }
  return { pt: np, sc: nsc, beams: [t[0].path, t[1].path], ends: [t[0].end, t[1].end], got, newc };
}

export function legalOf(s) {
  if (s.won) return [];
  const out = [];
  for (let i = 0; i < s.k * s.k; i++) {
    if (s.mir[i] === 0) out.push(i * 2, i * 2 + 1);
    else out.push(ROT + i);
  }
  return out;
}

/* ---------- CPU ---------- */

// CPU が読む手: 今の光の通り道の上に置く・通り道の上の鏡を回す手と、何も変えない手（通り道の外の空いたマスに置く）を1つ。
// 通り道の外に置く・回す手はどれもその回の光を変えないので、1つにまとめて読む数を減らす（全部の手を読むと、つよいの1手が2秒ほどかかった）
export function cpuLegal(s) {
  if (s.won) return [];
  const on = new Uint8Array(s.k * s.k);
  for (const p of [0, 1]) for (const i of traceOf(s.k, s.mir, p).path) on[i] = 1;
  const out = [];
  let idle = -1; // 通り道の外の空いたマスに置く手。無ければ通り道の外の鏡を回す手（どちらも光を変えない）
  let idleRot = -1;
  for (let i = 0; i < s.k * s.k; i++) {
    if (on[i]) out.push(s.mir[i] ? ROT + i : i * 2, ...(s.mir[i] ? [] : [i * 2 + 1]));
    else if (idle < 0 && s.mir[i] === 0) idle = i * 2;
    else if (idleRot < 0 && s.mir[i] !== 0) idleRot = ROT + i;
  }
  if (idle >= 0) out.push(idle);
  else if (idleRot >= 0) out.push(idleRot);
  return out.length ? out : legalOf(s);
}

// p から見た点数: 塗ったマスの差に、いまの鏡のまま光ったら増える分の差を半分だけ足す（試し版の2手読みより、次に光る分を見られるように）
export function score(s, p) {
  const got = gainOf(s.k, s.mir, s.pt);
  return (s.sc[p] - s.sc[1 - p]) + (got[p] - got[1 - p]) * 0.5;
}
// いまの鏡のまま光ったら席ごとに増えるマスの数（shine の got と同じ数。CPU 用に盤を写さずに数える）
export function gainOf(k, mir, pt) {
  const a = traceOf(k, mir, 0).path;
  const b = traceOf(k, mir, 1).path;
  const mark = new Uint8Array(k * k);
  for (const i of a) mark[i] |= 1;
  for (const i of b) mark[i] |= 2;
  const got = [0, 0];
  for (let i = 0; i < k * k; i++) if (pt[i] === null && (mark[i] === 1 || mark[i] === 2)) got[mark[i] - 1]++;
  return got;
}

const STEP = 55; // 光が1マス進む時間（ms）
const FIRE_MS = 300; // 光る前の「ため」（render の FIRE）
const SEN_MS = 400; // 光が着いてから「先」の印が滑り出すまで
const SLIDE_MS = 650; // 「先」の印が滑る長さ
let ui = { orient: 1 }; // orient: 置く鏡の向き（1 ／・2 ＼。端末ごとに覚える）

const COUNT_GAP = 260; // 数え上げで人が替わる間
// 決着の数え上げの時刻（ms）: 始まり・1マスの間・終わり
const countPlan = (s) => {
  const sum = s.sc[0] + s.sc[1];
  const step = Math.min(60, 1500 / Math.max(1, sum));
  const from = FIRE_MS + (Math.max(s.beams[0].length, s.beams[1].length) + 1) * STEP + 450;
  return { from, step, end: from + step * sum + COUNT_GAP * 2 };
};

export default {
  id: 'kousen',
  name: '光線の鏡',
  icon: '🔦',
  desc: '鏡を置くか回して、光の通り道を変える。光が通ったマスが自分の色になり、多いほうの勝ち。2人',
  ready: true,
  flip: true, // 盤の向きを変える（⇅）ボタンを出す（main.js）。2番手は光の出口が上にあるので、自分の出口が下に来るように盤を180度回す（2026-12-01 の Codex の点検のあと本人が推奨を承認）
  keepColor: true, // 続けて遊ぶ間は、その人の色を変えない（util.js の col）
  players: ['赤', '青'],
  settings: [CPU_SETTING],

  // CPU: 何手先まで読むかで強さを変える（boardCpu。続けて2手打つ番も、util.js の negamax が同じ人の手として読む）
  cpu(s, p, rules) {
    return boardCpu(this, s, rules, cpuLegal, score, {
      depth: { weak: 1, normal: 2, strong: 3 }, mistake: { weak: 0.4, normal: 0.12, strong: 0 },
    });
  },

  // 光った手のあとは、光が走って色が付き、「先」の印が滑り終わり、「もう1手！」が出て読めるまで待つ（続けて同じ人の番なので、CPU がすぐ打つと光が途中で消えた。2026-12-25）
  cpuDelay(s) {
    return s.ply % 2 === 0 && s.lit > 0 ? FIRE_MS + (Math.max(s.beams[0].length, s.beams[1].length) + 1) * STEP + SEN_MS + SLIDE_MS + 900 : undefined;
  },

  // 形勢: 色のマスの差と次に光る分を2手先まで読む
  judge(s) { return boardJudge(this, s, cpuLegal, score, 2, 6); },

  init({ seed = 0 } = {}) {
    const n = K * K;
    return { k: K, mir: new Array(n).fill(0), pt: new Array(n).fill(null), turn: 0, ply: 0, sc: [0, 0], beams: [[], []], ends: [null, null], newc: [], lit: 0, last: null, won: null, seed };
  },

  turn(s) { return s.turn; },

  apply(s, m) {
    if (s.won || !Number.isInteger(m)) return null;
    const n = s.k * s.k;
    const mir = s.mir.slice();
    let last;
    if (m >= ROT && m < ROT + n) {
      const c = m - ROT;
      if (mir[c] === 0) return null;
      mir[c] = 3 - mir[c];
      last = { c, rot: true };
    } else if (m >= 0 && m < n * 2) {
      const c = m >> 1;
      if (mir[c] !== 0) return null;
      mir[c] = (m & 1) + 1;
      last = { c, rot: false };
    } else return null;
    const ply = s.ply + 1;
    const t = { ...s, mir, ply, turn: turnAt(ply), last };
    // 2人が1手ずつ打ったら光る
    if (ply % 2 === 0) {
      const sh = shine(s.k, mir, s.pt, s.sc);
      t.pt = sh.pt;
      t.sc = sh.sc;
      t.beams = sh.beams;
      t.ends = sh.ends;
      t.lit = s.lit + 1;
      t.newc = sh.newc;
    }
    if (ply >= totalPly()) {
      const [a, b] = t.sc;
      t.won = { winner: a > b ? 0 : b > a ? 1 : null, cells: [], scores: t.sc.slice() };
    }
    return t;
  },

  result(s) { return s.won; },

  sound(prev, s) { return s.ply % 2 === 0 ? 'line' : 'place'; }, // 光った手は「シュッ」（Claude の判断。本人はまだ聞いていない）

  info(s) {
    const over = !!s.won || s.gave !== undefined;
    // data-roll: 色のマスの数が変わったら数字が回り「+3」などが浮かぶ（main.js の rollNums。決着の数え上げの間は render が待たせる）
    let html = '<small>色のマス</small> ' + [0, 1].map((p) => `<b class="pl p${col(p)}">${this.players[col(p)]} <span data-roll="ksn${p}" data-v="${s.sc[p]}">${s.sc[p]}</span></b>`).join(' ');
    if (!over) {
      const left = MOVES - (s.ply >> 1); // 残りの光る回の数（今の回を入れて）
      html += `<br><small>${s.ply % 2 === 0 ? 'あと2手で光る' : '次の手で光る'}（光るのは あと${left}回）</small>`;
    }
    return html;
  },

  render(root, s, o) {
    const over = !!s.won || s.gave !== undefined;
    const can = o.canMove && !over;
    const k = s.k;
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 光ったばかりの回（届いた手が光る手）なら、光が出口から進んでいき、通ったマスが順に色づく。
    // 同じ回を2度動かさない見張りは main.js の fresh に任せる（手数で覚えると、待ったで戻して打ち直した手と「さっきの手」で光らなかった。2026-12-01 の Codex の点検）
    const anim = o.fresh && !quiet && s.ply % 2 === 0 && s.lit > 0 && s.last;
    // 光る前の「ため」（2026-12-02 の UI・UX の18回目）: 光る手では、両方の出口が強く光ってから FIRE ms 後に光が出る
    const FIRE = anim ? FIRE_MS : 0;
    const fresh = new Map(); // 今の回に色が付いたマス → 光が着くまでの ms
    const cross = []; // 同じ回に2本とも通って色が付かなかったマス（18回目）: [マス, 遅く着いた光が来る ms]
    if (anim) {
      // 今の回で色の付いたマスは、光がそのマスに着いたころに色づく
      const got = new Set(s.newc);
      // 同じ光が同じマスを2回通るときは、初めて通ったときに色づく
      for (let p = 0; p < 2; p++) s.beams[p].forEach((i, j) => { if (got.has(i) && s.pt[i] === p && !fresh.has(i)) fresh.set(i, FIRE + (j + 1) * STEP); });
      // 2本とも通って、まだだれの色でもないマス（前の回から無色のまま、もう一度交わったマスも入れる）。火花は遅く着いた方の光が来たときに出す
      const at1 = new Map();
      s.beams[1].forEach((i, j) => { if (!at1.has(i)) at1.set(i, j); });
      const seen = new Set();
      s.beams[0].forEach((i, j) => {
        if (seen.has(i) || !at1.has(i) || s.pt[i] !== null) return;
        seen.add(i);
        cross.push([i, FIRE + (Math.max(j, at1.get(i)) + 1) * STEP]);
      });
    }
    const longest = Math.max(s.beams[0].length, s.beams[1].length);
    // 決着の数え上げ（18回目。灯りの陣取り・傾ける盤と同じ形）: 最後の光で色づき終わってから、1人ずつ自分の色のマスを1マスずつ光らせ、盤の下の数を0から数え上げる。
    // 判子と勝ち負けの音は数え終わるまで待たせる（grid の data-end-hold）。参りましたで決まったときは数えない（色の数で決まったのでないため。Claude の判断）
    const counting = !!(anim && s.won);
    const cntAt = new Map(); // マス → 光る ms
    let cntEnd = 0;
    if (counting) {
      const plan = countPlan(s);
      let t = plan.from;
      for (let p = 0; p < 2; p++) {
        for (let i = 0; i < k * k; i++) if (s.pt[i] === p) { cntAt.set(i, t); t += plan.step; }
        t += COUNT_GAP;
      }
      cntEnd = plan.end;
    }
    // 「先」の印（18回目）: この回に先に打つ人の出口の横に付ける。光る手では前の回の先の人の出口に出し、光り終わったら次の回の先の人の出口へ滑らせる
    const firstNow = turnAt(s.ply - (s.ply & 1));
    const senFrom = anim && !s.won ? 1 - firstNow : firstNow;

    root.innerHTML = '';
    root.className = 'board ksn';
    root.style.setProperty('--k', k);
    // 自分の光の出口が下に来るように（観戦と同じ画面の対局では1番手が下。⇅ を押したときは o.view の人）。2番手が下なら盤を180度回して描く（鏡の ／ ＼ は回しても同じ形）
    const bottom = Number.isInteger(o.view) ? o.view : o.me === 1 ? 1 : 0;
    const at = (d) => (bottom === 0 ? d : k * k - 1 - d); // 画面の d 番目のマス → 盤のマス
    const frame = document.createElement('div');
    frame.className = 'ksn-frame';
    // 光の出口（上と下のふちの外）: 下に来る人の出口が下、もう1人の出口が上
    // 回の1手目のあと（次の手で光る間）は両方の出口がためるように明滅し（charge）、光る手では強く光ってから光が出る（fire）。18回目
    const lamps = [];
    const lamp = (p) => {
      const low = p === bottom;
      const row = document.createElement('div');
      row.className = 'ksn-lamps ' + (low ? 'bottom' : 'top');
      for (let c = 0; c < k; c++) {
        const d = document.createElement('div');
        if (c === (bottom === 0 ? EMIT[p] : k - 1 - EMIT[p])) {
          d.className = `ksn-lamp p${col(p)}` + (anim ? ' fire' : !over && s.ply % 2 === 1 ? ' charge' : '');
          d.textContent = low ? '▲' : '▼';
          d.setAttribute('aria-label', `${this.players[col(p)]}の光の出口`);
          lamps[p] = d;
        }
        row.append(d);
      }
      return row;
    };
    const grid = document.createElement('div');
    grid.className = 'ksn-grid';
    const pick = ui.orient;
    for (let di = 0; di < k * k; di++) {
      const i = at(di);
      const v = s.mir[i];
      const p = s.pt[i];
      const playable = can; // 空いたマスは置く、鏡のマスは回す
      const cell = document.createElement(playable ? 'button' : 'div');
      cell.className = 'ksn-cell' + (playable ? ' playable' : '');
      if (playable) cell.type = 'button';
      if (p !== null) {
        cell.classList.add('paint', 'p' + col(p));
        if (cntAt.has(i)) { // 決着の数え上げ。今の回に色づいたマスは、色づく動き（ksn-paint）のあとに光る（ksn-cnt）。遅らせる長さは動きの順に並べる
          cell.classList.add('cnt');
          if (fresh.has(i)) cell.classList.add('new');
          cell.style.animationDelay = (fresh.has(i) ? fresh.get(i) + 'ms, ' : '') + Math.round(cntAt.get(i)) + 'ms';
        } else if (fresh.has(i)) {
          cell.classList.add('new');
          cell.style.animationDelay = fresh.get(i) + 'ms';
        }
      }
      if (s.last?.c === i) cell.classList.add('last');
      if (v) {
        const m = document.createElement('span');
        m.className = 'ksn-mir ' + (v === 1 ? 'sl' : 'bs') + (s.last?.c === i && o.fresh && !quiet ? (s.last.rot ? ' spin' : ' pop') : '');
        cell.append(m);
      } else if (playable) cell.dataset.pick = pick === 1 ? '／' : '＼';
      const where = `${Math.floor(di / k) + 1}段目 ${di % k + 1}列目`; // 画面で見た位置
      const color = p === null ? '' : `（${this.players[col(p)]}の色）`;
      if (playable) {
        cell.setAttribute('aria-label', v ? `${where}の${v === 1 ? '／' : '＼'}を回す${color}` : `${where}に${pick === 1 ? '／' : '＼'}を置く${color}`);
        cell.onclick = () => o.onMove(v ? ROT + i : i * 2 + (pick - 1));
      } else if (v || p !== null) cell.setAttribute('aria-label', `${where}${v ? (v === 1 ? 'の／' : 'の＼') : ''}${color}`);
      grid.append(cell);
    }
    // 最後に光った回の光の線（盤に重ねる）。交わったマスの火花も同じ SVG に描く（盤の入れ物に子を足すと、main.js の ghostOne が2回押しの薄い石の盤と並びを比べられなくなるため）
    if (s.lit > 0) grid.append(this.beamSvg(s, anim, STEP, bottom, FIRE, cross));
    frame.append(lamp(1 - bottom), grid, lamp(bottom));
    root.append(frame);
    // 「先」の印は出口の中に入れる（出口の外の空いた入れ物に入れると、ghostOne が次の局面の印を薄く写してしまうため）
    if (!over) {
      const sen = document.createElement('span');
      sen.className = 'ksn-sen';
      sen.textContent = '先';
      sen.setAttribute('aria-hidden', 'true');
      lamps[senFrom].append(sen);
      // 光ったあとは、いま打った人がまた打つ番（turnAt）。その人の出口の横（「先」の印の反対側）に「もう1手！」を出す（2027-01-02 本人の決定。重さの手番・点と線とそろえる）。
      // 新しい手かどうかでなく局面で決める（途中から開いた画面・描き直した画面でも出るように）。光が走る画面では、「先」の印が滑り終わってから跳ねて出す
      // （時刻で決めると、画面が一瞬止まったときに、滑る前に出た）
      const again = document.createElement('span');
      again.className = 'ksn-again' + (anim ? ' in' : '');
      again.textContent = 'もう1手！';
      again.setAttribute('data-noghost', '');
      const showAgain = () => lamps[s.turn].append(again);
      if (s.lit > 0 && s.ply % 2 === 0 && senFrom === firstNow) showAgain();
      if (senFrom !== firstNow) {
        // 光り終わったら次の回の先の人の出口へ滑らせる。測るのは描き直しが済んでから（render の途中で大きさを読まない。CLAUDE.md の「壊しやすい所」）
        setTimeout(() => {
          if (!sen.isConnected || !lamps[firstNow].isConnected) return;
          const a = sen.getBoundingClientRect();
          lamps[firstNow].append(sen);
          const b = sen.getBoundingClientRect();
          const slide = sen.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: `translate(${(a.left - b.left) / 2}px, ${(a.top - b.top) / 2}px) scale(1.25)`, offset: 0.5 }, { transform: 'none' }],
            { duration: SLIDE_MS, easing: 'cubic-bezier(.4, 0, .2, 1)' });
          slide.onfinish = showAgain;
        }, FIRE + (longest + 1) * STEP + SEN_MS);
      }
    }
    // 決着のあとの盤の下の数（数え上げの間は0から増える）。決着の前も隠した入れ物を置く（最後の1手の2回押しで、ghostOne が決着した盤と子の数で並びを比べるため）
    const row = document.createElement('div');
    row.className = 'ksn-count';
    if (!s.won) {
      row.hidden = true;
      root.append(row);
    } else {
      const nums = [0, 1].map((p) => {
        const b = document.createElement('b');
        b.className = 'pl p' + col(p);
        b.textContent = this.players[col(p)] + ' ';
        const n = document.createElement('span');
        n.textContent = counting ? '0' : String(s.sc[p]);
        b.append(n);
        row.append(b);
        return n;
      });
      root.append(row);
      cntAt.forEach((t, i) => setTimeout(() => { const n = nums[s.pt[i]]; if (n.isConnected) n.textContent = String(Number(n.textContent) + 1); }, t));
    }
    // 置く鏡の向き（押せる間だけ。自分の画面だけで、送らない）
    if (can) {
      const bar = document.createElement('div');
      bar.className = 'ksn-pick';
      const lab = document.createElement('span');
      lab.textContent = '置く鏡';
      bar.append(lab);
      for (const [v, t] of [[1, '／'], [2, '＼']]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary ksn-ori' + (pick === v ? ' on' : '');
        b.textContent = t;
        b.setAttribute('aria-pressed', pick === v ? 'true' : 'false');
        b.setAttribute('aria-label', `置く鏡を ${t} にする`);
        b.onclick = () => { ui = { ...ui, orient: v }; this.render(root, s, { ...o, fresh: false }); };
        bar.append(b);
      }
      root.append(bar);
    } else {
      // ボタンを出さないときも見えない入れ物を置く（2回押しの薄い石を作る main.js の ghostOne が、押せない形で描いた盤と子の数で並びを比べるため。傾ける盤のくぎ石と同じ）
      const d = document.createElement('div');
      d.hidden = true;
      root.append(d);
    }
    // 最後の光の回は、光と色づきが終わるまで判子を待たせる（main.js の data-end-hold）
    if (counting) {
      grid.dataset.endHold = String(Math.round(cntEnd + 200));
      // 状態の欄の数も、数え上げを見せるときだけ、数え終わるまで前の数のまま待たせる（灯りの陣取りと同じ）
      for (const e of document.querySelectorAll('#status [data-roll^="ksn"]')) e.dataset.rollWait = String(Math.round(cntEnd));
    }
  },

  // 光の線（SVG）。盤の中を k×k の目で測る（マスの間は無いものとする）。出口の外から入り、出ていく所まで
  // fire: 光が出るまで待つ ms（出口が光る間）。cross: 交わって色が付かなかったマスの火花 [マス, ms]（18回目）
  beamSvg(s, anim, STEP, bottom = 0, fire = 0, cross = []) {
    const k = s.k;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'ksn-ov' + (anim ? '' : ' old'));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('data-noghost', ''); // 2回押しの薄い鏡（main.js の ghostOne）は光の絵を比べない（光は撃つ回だけ増えるので、並びがずれる）
    svg.setAttribute('viewBox', `0 0 ${k} ${k}`);
    svg.setAttribute('preserveAspectRatio', 'none');
    for (let p = 0; p < 2; p++) {
      const path = s.beams[p];
      if (!path.length) continue;
      const pts = [[EMIT[p] + 0.5, p === 0 ? k + 0.5 : -0.5]];
      for (const i of path) pts.push([(i % k) + 0.5, Math.floor(i / k) + 0.5]);
      const e = s.ends[p];
      if (e) {
        const [lc, lr] = pts[pts.length - 1];
        pts.push([lc + (e.c + 0.5 - lc) * 0.5, lr + (e.r + 0.5 - lr) * 0.5]); // 盤のふちまで
      }
      if (bottom === 1) for (const q of pts) { q[0] = k - q[0]; q[1] = k - q[1]; } // 盤を180度回して描くとき
      const ln = document.createElementNS(NS, 'polyline');
      ln.setAttribute('points', pts.map(([x, y]) => `${x},${y}`).join(' '));
      ln.setAttribute('class', `p${col(p)}`);
      if (anim) {
        let len = 0;
        for (let j = 1; j < pts.length; j++) len += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
        ln.style.setProperty('--len', len.toFixed(2));
        ln.style.animationDuration = Math.round((path.length + 1) * STEP) + 'ms';
        if (fire) ln.style.animationDelay = fire + 'ms';
        ln.classList.add('go');
      }
      svg.append(ln);
    }
    // 交わったマスの火花（18回目）: 白い光が広がり、8本の光の筋が飛び、薄い ✕ が少し残って消える。どれも CSS の動き（--xd だけ遅らせる）
    for (const [i, ms] of cross) {
      let x = (i % k) + 0.5, y = Math.floor(i / k) + 0.5;
      if (bottom === 1) { x = k - x; y = k - y; }
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'ksn-x');
      g.setAttribute('transform', `translate(${x} ${y})`);
      g.style.setProperty('--xd', ms + 'ms');
      const glow = document.createElementNS(NS, 'circle');
      glow.setAttribute('r', '0.42');
      glow.setAttribute('class', 'glow');
      g.append(glow);
      for (let a = 0; a < 360; a += 45) {
        const r = document.createElementNS(NS, 'g');
        r.setAttribute('transform', `rotate(${a})`);
        const ln = document.createElementNS(NS, 'line');
        ln.setAttribute('class', 'ray');
        ln.setAttribute('x1', '0'); ln.setAttribute('y1', '-0.12'); ln.setAttribute('x2', '0'); ln.setAttribute('y2', '-0.3');
        r.append(ln);
        g.append(r);
      }
      for (const [x1, y1, x2, y2] of [[-0.17, -0.17, 0.17, 0.17], [-0.17, 0.17, 0.17, -0.17]]) {
        const ln = document.createElementNS(NS, 'line');
        ln.setAttribute('class', 'mark');
        ln.setAttribute('x1', x1); ln.setAttribute('y1', y1); ln.setAttribute('x2', x2); ln.setAttribute('y2', y2);
        g.append(ln);
      }
      svg.append(g);
    }
    return svg;
  },
};
