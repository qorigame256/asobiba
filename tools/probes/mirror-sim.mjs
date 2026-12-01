// 光線の鏡の作り直し: 相手の的を壊す形の試し版（ルールを差し替えて CPU どうしで打たせ、勝ち数を出す）
// 使い方: [THREAT=1] [OVR='{"stock":8}'] SEED=1 node tools/probes/mirror-sim.mjs <VARIANTS の名前> [局数] [1番手の深さ] [2番手の深さ]
//   VARIANTS の中の鍵: fire（mover 置いた人の光だけ / both / action 光を出すのも1手 / round 2人が置いたら同時 / collide 光どうしがぶつかると止まる）・
//   opp（相手の鏡: reflect はね返す / break 割れて止まる / pass 素通り）・stock（1人の鏡の数）・tri（片面の鏡。裏に当たると割れる）・
//   fragile（鏡は光を1回（2なら2回）はね返すと割れる）・flip（当たると向きが変わる）・trail（自分の光の通り道にだけ置ける）・split（光を分ける鏡の数）・shift（出口を動かせる）。
//   THREAT=1 で「次に当てられるか」も評価に入れる。
const W = 7, H = 7;
const DIR = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up right down left
const SL = [1, 0, 3, 2];   // '/'
const BS = [3, 2, 1, 0];   // '\'
const TRI_OK = [null, [1, 2], [3, 0], [3, 2], [1, 0]]; // 光る面に当たる進む向き
const TRI_CW = [0, 3, 4, 2, 1]; // 右回り 1→3→2→4→1
const TRI_CCW = [0, 4, 3, 1, 2];

let seed = 12345;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

export const VARIANTS = {
  // 前回の形に近いもの（番の人の光だけ・どの鏡もはね返す）
  base: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80 },
  // 相手の鏡は自分の光で割れる（光はそこで止まる）・鏡は1人8枚
  brk: { fire: 'mover', opp: 'break', stock: 8, rotate: 'own', shift: false, need: 3, maxPly: 80 },
  brk12: { fire: 'mover', opp: 'break', stock: 12, rotate: 'own', shift: false, need: 3, maxPly: 80 },
  // 出口を1マス動かせる
  shift: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: true, need: 3, maxPly: 80 },
  brkShift: { fire: 'mover', opp: 'break', stock: 8, rotate: 'own', shift: true, need: 3, maxPly: 80 },
  // 鏡は光を1回はね返すと割れる
  once: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, fragile: true },
  onceShift: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: true, need: 3, maxPly: 80, fragile: true },
  // 自分の鏡は自分の光だけをはね返し、相手の光は素通り
  ghost: { fire: 'mover', opp: 'pass', stock: 99, rotate: 'own', shift: false, need: 3, maxPly: 80 },
  ghostShift: { fire: 'mover', opp: 'pass', stock: 99, rotate: 'own', shift: true, need: 3, maxPly: 80 },
  flip: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, flip: true },
  trail: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, trail: true },
  trailOnce: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, trail: true, fragile: true },
  onceOwn: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'own', shift: false, need: 3, maxPly: 80, fragile: true },
  onceNoRot: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'none', shift: false, need: 3, maxPly: 80, fragile: true },
  tri: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, tri: true },
  tri10: { fire: 'mover', opp: 'reflect', stock: 10, rotate: 'any', shift: false, need: 3, maxPly: 80, tri: true },
  triOwn: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'own', shift: false, need: 3, maxPly: 80, tri: true },
  triAct: { fire: 'action', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, tri: true },
  triBoth: { fire: 'both', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, tri: true },
  once2: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, fragile: 2 },
  collide: { fire: 'collide', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80 },
  collideShift: { fire: 'collide', opp: 'reflect', stock: 99, rotate: 'any', shift: true, need: 3, maxPly: 80 },
  split1: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, split: 1 },
  split2: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, split: 2 },
  split3: { fire: 'mover', opp: 'reflect', stock: 99, rotate: 'any', shift: false, need: 3, maxPly: 80, split: 3 },
};

function init(v) {
  const c = new Int8Array(W * H);      // 0 空 1 '/' 2 '\' 3 的
  const own = new Int8Array(W * H).fill(-1);
  const tg = [1, 3, 5];
  for (const x of tg) { c[(H - 1) * W + x] = 9; own[(H - 1) * W + x] = 0; c[x] = 9; own[x] = 1; }
  return { c, own, hp: new Int8Array(W * H), stock: [v.stock, v.stock], spl: [v.split || 0, v.split || 0], em: [2, W - 1 - 2], lost: [0, 0], turn: 0, ply: 0, win: -2 };
}
function clone(s) { return { c: s.c.slice(), own: s.own.slice(), hp: s.hp.slice(), stock: s.stock.slice(), spl: s.spl.slice(), em: s.em.slice(), lost: s.lost.slice(), turn: s.turn, ply: s.ply, win: s.win }; }

// 光を分ける鏡がある形: 枝分かれをすべて追い、当たった的を全部壊す
function fireSplit(s, p) {
  const st = [[s.em[p], p === 0 ? H - 1 : 0, p === 0 ? 0 : 2]];
  const seen = new Set(), path = [], hits = [];
  while (st.length) {
    let [x, y, d] = st.pop();
    while (x >= 0 && x < W && y >= 0 && y < H) {
      const i = y * W + x, k = i * 4 + d;
      if (seen.has(k)) break;
      seen.add(k); path.push(i);
      const t = s.c[i];
      if (t === 9) { hits.push(i); break; }
      if (t === 1 || t === 2) d = (t === 1 ? SL : BS)[d];
      else if (t === 5 || t === 6) {
        const r = (t === 5 ? SL : BS)[r0(d)];
        st.push([x + DIR[r][0], y + DIR[r][1], r]);
      }
      x += DIR[d][0]; y += DIR[d][1];
    }
  }
  for (const i of new Set(hits)) { if (s.c[i] === 9) { s.c[i] = 0; s.lost[s.own[i]]++; s.own[i] = -1; } }
  return { path, hit: hits[0] };
}
function r0(d) { return d; }
// 壊さずに通り道だけ（光どうしがぶつかる形で使う）
function trace(s, p) {
  let x = s.em[p], y = p === 0 ? H - 1 : 0, d = p === 0 ? 0 : 2;
  const seen = new Set(), path = [];
  while (x >= 0 && x < W && y >= 0 && y < H) {
    const i = y * W + x, k = i * 4 + d;
    if (seen.has(k)) break;
    seen.add(k); path.push(i);
    const t = s.c[i];
    if (t === 9) return { path, end: i };
    if (t === 1 || t === 2) d = (t === 1 ? SL : BS)[d];
    x += DIR[d][0]; y += DIR[d][1];
  }
  return { path, end: -1 };
}
// 2本の光が同じマスを通ると、いちばん早く出会ったマスで両方止まる。止まらずに的に着いた光だけが壊す
function fireCollide(s) {
  const a = trace(s, 0), b = trace(s, 1);
  const ib = new Map(); b.path.forEach((c, k) => { if (!ib.has(c)) ib.set(c, k); });
  let best = null;
  a.path.forEach((c, k) => { if (ib.has(c)) { const m = Math.max(k, ib.get(c)); if (!best || m < best[0]) best = [m, c]; } });
  const ends = [];
  if (!best) { ends.push(a.end, b.end); }
  for (const i of ends) if (i >= 0 && s.c[i] === 9) { s.c[i] = 0; s.lost[s.own[i]]++; s.own[i] = -1; }
  return { a, b, meet: best?.[1] };
}
// p の光を通す。当たった物を返し、盤を書き換える
function fire(s, p, v) {
  if (v.split) return fireSplit(s, p);
  let x = s.em[p], y = p === 0 ? H - 1 : 0, d = p === 0 ? 0 : 2;
  const seen = new Set();
  const path = [];
  while (x >= 0 && x < W && y >= 0 && y < H) {
    const i = y * W + x, k = i * 4 + d;
    if (seen.has(k)) return { path };
    seen.add(k); path.push(i);
    const t = s.c[i];
    if (t === 9) { s.c[i] = 0; s.lost[s.own[i]]++; s.own[i] = -1; return { hit: i, path }; }
    if (v.tri && t >= 1 && t <= 4) {
      // 片面の鏡: 1 '/'左上 2 '/'右下 3 '\'右上 4 '\'左下 が光る面
      if (TRI_OK[t].includes(d)) d = (t <= 2 ? SL : BS)[d];
      else { s.c[i] = 0; s.own[i] = -1; return { broke: i, path }; }
    } else if (t === 1 || t === 2) {
      const mine = s.own[i] === p;
      if (!mine && v.opp === 'break') { s.c[i] = 0; s.own[i] = -1; return { broke: i, path }; }
      if (!mine && v.opp === 'pass') { /* 素通り */ }
      else {
        d = (t === 1 ? SL : BS)[d];
        if (v.fragile === 2) { if (s.hp[i]) { s.c[i] = 0; s.own[i] = -1; s.hp[i] = 0; } else s.hp[i] = 1; }
        else if (v.fragile) { s.c[i] = 0; s.own[i] = -1; }
        else if (v.flip) s.c[i] = 3 - t;
      }
    }
    x += DIR[d][0]; y += DIR[d][1];
  }
  return { path };
}

function moves(s, v) {
  const p = s.turn, out = [];
  let ok = null; // trail: 置けるのは自分の光が今通っているマスだけ
  if (v.trail) ok = new Set(fire(clone(s), p, { ...v, fragile: false, flip: false }).path);
  for (let i = 0; i < W * H; i++) {
    const t = s.c[i];
    if (t === 0 && s.stock[p] > 0 && (!ok || ok.has(i))) {
      if (v.noPlaceRows && (Math.floor(i / W) === 0 || Math.floor(i / W) === H - 1)) continue;
      out.push([0, i, 1], [0, i, 2]); if (v.tri) out.push([0, i, 3], [0, i, 4]);
      if (v.split && s.spl[p] > 0) out.push([0, i, 5], [0, i, 6]);
    }
    else if (t >= 1 && t <= 6 && (v.rotate === 'any' || s.own[i] === p)) {
      if (v.tri) out.push([1, i, 1], [1, i, -1]); else out.push([1, i]);
    }
  }
  if (v.fire === 'action') out.push([4]);
  if (v.shift) { if (s.em[p] > 0) out.push([2, -1]); if (s.em[p] < W - 1) out.push([2, 1]); }
  if (!out.length) out.push([3]); // 打てる手が無ければ光だけ出す
  return out;
}
function play(s, m, v) {
  const n = clone(s), p = n.turn;
  if (m[0] === 0) { n.c[m[1]] = m[2]; n.own[m[1]] = p; if (m[2] >= 5) n.spl[p]--; else n.stock[p]--; }
  else if (m[0] === 1) { const c = n.c[m[1]]; n.c[m[1]] = v.tri ? (m[2] > 0 ? TRI_CW : TRI_CCW)[c] : c >= 5 ? 11 - c : 3 - c; }
  else if (m[0] === 2) n.em[p] += m[1];
  if (v.fire === 'collide') fireCollide(n);
  else if (v.fire === 'action') { if (m[0] === 4) fire(n, p, v); }
  else if (v.fire === 'mover') fire(n, p, v);
  else if (v.fire === 'round') { if (n.ply % 2 === 1) fireBoth(n, v); }
  else { fire(n, p, v); fire(n, 1 - p, v); }
  n.ply++;
  if (v.fire === 'round') {
    // 同時に決まったら、多く壊したほうの勝ち。同じ数なら続ける（的が両方なくなったら引き分け）
    const a = n.lost[1], b = n.lost[0];
    if (Math.max(a, b) >= v.need && a !== b) n.win = a > b ? 0 : 1;
    else if (a === 3 && b === 3) n.win = -1;
    else if (n.ply >= v.maxPly) n.win = -1;
  }
  else if (n.lost[1] >= v.need && n.lost[0] >= v.need) n.win = p;
  else if (n.lost[1] >= v.need) n.win = 0;
  else if (n.lost[0] >= v.need) n.win = 1;
  else if (n.ply >= v.maxPly) n.win = -1;
  if (v.fire === 'round') { const k = n.ply, r = k >> 1, pos = k & 1; n.turn = r % 2 === 0 ? pos : 1 - pos; }
  else n.turn = 1 - p;
  return n;
}
// 両方の光を同じ盤の上で同時に出す（壊れる物は、出す前の盤で決める）
function fireBoth(n, v) {
  const a = clone(n), b = clone(n);
  fire(a, 0, v); fire(b, 1, v);
  for (let i = 0; i < W * H; i++) {
    if (n.c[i] !== 0 && (a.c[i] === 0 || b.c[i] === 0)) {
      if (n.c[i] === 9) n.lost[n.own[i]]++;
      n.c[i] = 0; n.own[i] = -1;
    }
  }
}
function evalFor(s, p) {
  if (s.win === p) return 10000;
  if (s.win === 1 - p) return -10000;
  if (s.win === -1) return 0;
  let e = (s.lost[1 - p] - s.lost[p]) * 100 + (Math.min(s.stock[p], 10) - Math.min(s.stock[1 - p], 10)) * 2;
  if (THREAT && v_cur.fire !== 'collide') {
    const a = clone(s); fire(a, p, v_cur); const b = clone(s); fire(b, 1 - p, v_cur);
    e += (a.lost[1 - p] - s.lost[1 - p]) * 40 - (b.lost[p] - s.lost[p]) * 15;
  }
  return e;
}
const THREAT = !!process.env.THREAT;
let v_cur = null;
// negamax（手番の人から見た点）＋ alpha-beta
function nega(s, depth, v, a, b) {
  if (depth === 0 || s.win !== -2) return evalFor(s, s.turn);
  const ms = moves(s, v);
  let best = -1e9;
  for (const m of ms) {
    const ch = play(s, m, v);
    const val = ch.turn === s.turn ? nega(ch, depth - 1, v, a, b) : -nega(ch, depth - 1, v, -b, -a);
    if (val > best) best = val;
    if (best > a) a = best;
    if (a >= b) break;
  }
  return best;
}
function choose(s, depth, v) {
  const ms = moves(s, v);
  if (!ms.length) return null;
  // 同点の手から乱数で選ぶため、並びを混ぜてから最初に見つけた最善を取る
  for (let i = ms.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ms[i], ms[j]] = [ms[j], ms[i]]; }
  let best = -1e9, pick = ms[0];
  for (const m of ms) {
    const ch = play(s, m, v);
    const val = ch.turn === s.turn ? nega(ch, depth - 1, v, best - 0.0001, 1e9) : -nega(ch, depth - 1, v, -1e9, -best + 0.0001);
    if (val > best) { best = val; pick = m; }
  }
  return pick;
}
export function game(v, dA, dB) {
  v_cur = v;
  let s = init(v);
  while (s.win === -2) {
    const m = choose(s, s.turn === 0 ? dA : dB, v);
    if (!m) { s.win = -1; break; }
    s = play(s, m, v);
  }
  return { win: s.win, ply: s.ply };
}

if (process.argv[1].endsWith('mirror-sim.mjs')) {
  const name = process.argv[2], n = +(process.argv[3] || 20), dA = +(process.argv[4] || 2), dB = +(process.argv[5] || 2);
  seed = +(process.env.SEED || 7);
  const v = { ...VARIANTS[name], ...JSON.parse(process.env.OVR || '{}') };
  const r = { 0: 0, 1: 0, '-1': 0 }; let plies = 0;
  const t0 = Date.now();
  for (let g = 0; g < n; g++) { const o = game(v, dA, dB); r[o.win]++; plies += o.ply; }
  console.log(`${name} d${dA}-d${dB}: 先手 ${r[0]} 後手 ${r[1]} 引分 ${r[-1]} 平均${(plies / n).toFixed(1)}手 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
