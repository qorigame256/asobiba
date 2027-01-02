// 満ち潮の島（2026-11-30 本人が選んだ、Claude が考えた独自ルール。分かれ目は本人が Claude の推奨どおりに答えた）。2〜4人（詳細設定「人数」）。
// 高さの違うマスの島。自分の番に「石を1つ置く」か「どこか1マスの土を1段盛る・1段掘る」。全員が1回ずつ打つたびに潮が1段上がり、
// 水につかった石は流される。潮が上がるたびに、陸に残った自分の石の数だけ点が入り、点の合計で勝ち負けを決める。
//
// 本人の答え（2026-11-30。.claude/rules/board-games.md）: 土はどこでも掘れる（ほかの人の石の下も）。点は潮が上がるたびに陸の石の数を足す。周ごとに始める人を回す。
//   島のまん中を低い入り江にし、潮の回数を人数ごとに変えて席の偏りを減らす（引き分けが多いのは受け入れる）。
// Claude の判断:
//   - 盤は 7×7。始めの高さはまん中の入り江（2）を囲む輪がいちばん高く、外へ下がる（BASE）。対局の種で ±1 ずらす（盤を 90° 回しても同じになる形にして、どの席にも同じ島にする）。
//     まん中がいちばん高い島では、最初に打つ人がまん中を取ってほぼ勝った（ふつうどうし2人で 56勝1敗）。
//   - 潮は 0 から始まり、全員が1回ずつ打つたびに1段上がる。roundsOf(人数) 回上がったら終わり。高さが潮以下のマスは海。
//     回数は 2人7・3人8・4人6。まん中が低い島では「最後の周で最後に打つ人」が勝ち越し、その席が回数で入れ替わるので、偏りがいちばん小さい回数を選んだ
//     （ふつうどうし300局: 2人 101・93・引き分け106、3人 91・91・55・63、4人 83・58・43・64・52）。
//   - 石は陸（高さが潮より高い）の、石の無いマスに置ける。1マスに石は1つ。石の数に上限は無い（上限・置ける高さの下限を試したが偏りは減らなかった）。
//   - 盛る・掘るは1段ずつ。高さは 0〜MAX_H。海のマスも盛れる（陸にできる）。
//   - 掘って海になったマスの石は、その場で流される（潮が上がったときと同じ）。
//   - 点が並んだら、残った石の数、それも並んだら残った石の高さの合計で比べ、それも並んだら引き分け。
//
// 局面: { n, h: マスごとの高さ, stones: マスごとの石の持ち主の席（無ければ null）, pts: 席ごとの点, tide, first: この周に最初に打つ席, turn, ply, last,
//   washed: 直前の手で流された石 [{ c, q }], gain: 直前の手で潮が上がったときに入った点（上がらなかった手には無い）, seed }。
//   last = { a: 手の種類, c: マス, q: 打った人 }。
// 手 = 種類 * 49 + マス（種類 0 置く・1 盛る・2 掘る。マス = 段*7+列。段0が一番上）。引き潮は EBB * 49（マスは 0）。
//
// 「引き潮」（2026-12-02 の52回目の案。本人が選んだ。詳細設定 ebb、最初は なし）: 1人1回だけ、石を置く・盛る・掘るかわりに潮を1段下げられる。
// Claude の判断: 下がるのは潮の高さだけで、潮が上がる回数（終わるまでの周の数・点が入る回数）は変えない（変えると席の偏りを減らした回数の決め方が崩れるため）。
//   そのため局面に low（これまでに下げた段の数）を持ち、潮の高さは tide − low（levelOf）。潮が 0 の高さのときは下げられない。
//   下げて陸に戻ったマスは、ただの陸（流された石は戻らない）。ありのときだけ局面に ebb: [席ごとの残りの回数]・low を持つ（なしなら今までと同じ局面）。
//   last は { a: EBB, c: -1, q }。

import { CPU_SETTING, TAP_PEEK_SETTING, mulberry32, col, noteLine } from './util.js';

const N = 7;
const CELLS = N * N;
const ROUNDS = { 2: 7, 3: 8, 4: 6 };
export const roundsOf = (n) => ROUNDS[n] ?? 7;
export const MAX_H = 12;
export const PUT = 0;
export const UP = 1;
export const DIG = 2;
export const EBB = 3;
export const BASE = [2, 9, 7, 4]; // まん中からの離れ（チェビシェフ距離 0〜3）ごとの始めの高さ

// 始めの高さ。左上の 4×4 の区画（まん中の段と列を含む）の分だけ種から決め、ほかは 90° ずつ回して写す
export function startHeights(seed) {
  const rnd = mulberry32(seed >>> 0);
  const h = new Array(CELLS).fill(0);
  const m = (N - 1) / 2;
  const rot = (r, c) => [c, N - 1 - r];
  for (let r = 0; r <= m; r++) {
    for (let c = 0; c < m; c++) {
      const d = Math.max(Math.abs(r - m), Math.abs(c - m));
      const v = Math.max(1, BASE[d] + Math.floor(rnd() * 3) - 1);
      let rr = r;
      let cc = c;
      for (let k = 0; k < 4; k++) { h[rr * N + cc] = v; [rr, cc] = rot(rr, cc); }
    }
  }
  h[m * N + m] = BASE[0];
  return h;
}

// 潮の高さ（引き潮で下げた分を引く）。s.tide は潮が上がった回数
export const levelOf = (s) => s.tide - (s.low ?? 0);
export const isLand = (s, c) => s.h[c] > levelOf(s);
const canEbb = (s) => !!s.ebb && s.ebb[s.turn] > 0 && levelOf(s) > 0;
// 打てる手
export function movesOf(s) {
  const out = canEbb(s) ? [EBB * CELLS] : [];
  for (let c = 0; c < CELLS; c++) {
    if (s.stones[c] === null && isLand(s, c)) out.push(PUT * CELLS + c);
    if (s.h[c] < MAX_H) out.push(UP * CELLS + c);
    if (s.h[c] > 0) out.push(DIG * CELLS + c);
  }
  return out;
}

// 席ごとの { 石の数, 高さの合計 }
export function countOf(s) {
  const out = Array.from({ length: s.n }, () => ({ k: 0, sum: 0 }));
  s.stones.forEach((q, c) => { if (q !== null) { out[q].k++; out[q].sum += s.h[c]; } });
  return out;
}

/* ---------- CPU ---------- */

// 席 p の値打ち: いまの点に、自分の石がいまの高さのままこれから入れる点を足す（高さ h の石は、潮が h−1 になるまで残る）。
// 次の潮で流されそうな石（潮より1段だけ高い）は、盛り直さないと点にならないので割り引く
const W_EDGE = 0.5;
const W_STONE = 0.9;
function worth(s, p) {
  const R = roundsOf(s.n);
  let v = s.pts[p];
  const lv = levelOf(s);
  s.stones.forEach((q, c) => {
    if (q !== p) return;
    const k = Math.max(0, Math.min(s.h[c] - 1 - lv, R - s.tide)); // 残りの潮のうち、この石が陸に残る回数
    v += k * (s.h[c] - lv <= 1 ? W_EDGE : W_STONE);
  });
  return v;
}
const values = (s) => Array.from({ length: s.n }, (_, q) => worth(s, q));
const margin = (vs, p) => vs[p] - Math.max(...vs.filter((_, q) => q !== p));

const LEVEL = { weak: { slip: 0.45, own: true }, normal: { slip: 0.3, top: 6 }, strong: { slip: 0, look: 12 } };
function shioCpu(game, s, rules) {
  const lv = LEVEL[rules?.cpu] ?? LEVEL.weak;
  const p = s.turn;
  const moves = movesOf(s);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  if (!lv.top && Math.random() < lv.slip) return pick(moves);
  const valOf = (t) => (lv.own ? worth(t, p) : margin(values(t), p));
  const rated = moves.map((m) => ({ m, v: valOf(game.apply(s, m)) })).sort((a, b) => b.v - a.v);
  if (lv.top && Math.random() < lv.slip) return pick(rated.slice(0, lv.top)).m;
  if (lv.look) {
    // 良い方から look 個について、次の人がその人にいちばん良い手を返したあとの値打ちで選ぶ
    let bestV = -Infinity;
    let top = [];
    // 最後の1手（どの手でも決着する）は全部の手を比べる。値打ちが並ぶ手が look 個より多いと、石の高さで勝てる手が比べる前に落ちていた（2026-12-01 の Codex の点検）
    const last = rated.length > 0 && !!game.result(game.apply(s, rated[0].m));
    for (const { m } of last ? rated : rated.slice(0, lv.look)) {
      const t = game.apply(s, m);
      let v;
      const end = game.result(t);
      // 決着する手は、勝ち負けの決め方（点、並んだら石の数、それも並んだら高さの合計）の差で比べる。値打ち（worth）は点しか見ないので、
      // 点が並ぶ最後の1手で、石の高さで勝てる手と負ける手を同じに見ていた（2026-11-30 の Codex の点検のあと本人が推奨を承認）。100000 で割って点の目盛りにそろえる
      if (end) v = (end.scores[p] - Math.max(...end.scores.filter((_, q) => q !== p))) / 100000;
      else {
        const q = t.turn;
        let qBest = -Infinity;
        v = Infinity;
        for (const m2 of movesOf(t)) {
          const u = game.apply(t, m2);
          const vs = values(u);
          const qv = margin(vs, q);
          const mine = margin(vs, p);
          if (qv > qBest || (qv === qBest && mine < v)) { qBest = qv; v = mine; }
        }
      }
      if (v > bestV + 1e-9) { bestV = v; top = [m]; } else if (Math.abs(v - bestV) <= 1e-9) top.push(m);
    }
    return pick(top);
  }
  const topV = rated[0].v;
  return pick(rated.filter((r) => r.v >= topV - 1e-9)).m;
}

let ui = { key: null, act: PUT }; // 選んでいる手の種類（通信で描き直されても消えないよう外に持つ）

/* ---------- 潮が上がる瞬間（2026-11-30 の UI・UX の15回目。本人が選んだ案） ----------
   潮が上がった手（局面に gain がある手）を新しく受け取ったとき: 盤のふちから波が寄せ、この潮で沈んだマスが外の輪から順に水に変わり、
   流される石は盤の外の向きへ流れ、陸に残った石から「+1」が持ち主の点の数字（info の data-roll）へ飛ぶ。点の数字は「+1」が着くころまで待ってから回る。
   Claude の判断: 時間は下の riseTimes（沈むのは外の輪から 0.12秒おき、「+1」は 0.9秒から。石が多いときは間を詰めて 0.6秒のうちに全部飛ばす）。
   決着の手（最後の潮）では、判子と勝ち負けの音を「+1」が全部着くまで待たせる（盤の data-end-hold。main.js の render）。
   動きを減らす設定の端末では出さない（色はすぐ変わり、点もすぐ変わる）。掘って沈めた手（潮は上がらない）は今までどおり石が流れるだけ。 */
let riseShown = null; // 潮が上がる動きを出した手（種:手の数）
let ebbShown = null; // 引き潮の動きを出した手（同じ形。2026-12-02 の UI・UX の18回目）
const ringOf = (c) => { const r = Math.floor(c / N), k = c % N; return Math.min(r, k, N - 1 - r, N - 1 - k); };
function riseTimes(s) {
  const n = s.stones.filter((q) => q !== null).length;
  const step = n ? Math.min(80, 600 / n) : 0;
  return { sink: (c) => 200 + ringOf(c) * 120, fly: (k) => 900 + k * step, land: 1550, end: 900 + 600 + 650 + 150 };
}
// 陸に残った石から「+1」を、状態の欄のその人の点の数字へ飛ばす（描き直しが済んでから測る。CLAUDE.md の「描き直しの途中で測らない」）
function flyGain(from, q, cls) {
  if (!from.isConnected) return;
  const to = document.querySelector(`[data-roll="sio${q}"]`);
  const a = from.getBoundingClientRect();
  const b = to?.getBoundingClientRect();
  if (!b?.width || !a.width) return;
  const f = document.createElement('span');
  f.className = `sio-plus ${cls}`;
  f.textContent = '+1';
  f.setAttribute('aria-hidden', 'true');
  document.body.append(f);
  const x = a.left + a.width / 2 - f.offsetWidth / 2;
  const y = a.top + a.height / 2 - f.offsetHeight / 2;
  Object.assign(f.style, { left: x + 'px', top: y + 'px' });
  const dx = b.left + b.width / 2 - (x + f.offsetWidth / 2);
  const dy = b.top + b.height / 2 - (y + f.offsetHeight / 2);
  const anim = f.animate([
    { transform: 'translate(0, 0) scale(.6)', opacity: 0 },
    { transform: 'translate(0, -14px) scale(1.1)', opacity: 1, offset: 0.25 },
    { transform: `translate(${dx}px, ${dy}px) scale(.8)`, opacity: 0.9 },
  ], { duration: 650, easing: 'cubic-bezier(.5, 0, .6, 1)' });
  anim.onfinish = anim.oncancel = () => f.remove();
}

export default {
  id: 'shio',
  name: '満ち潮の島',
  icon: '🌊',
  desc: '石を置くか、土を盛る・掘るか。潮が上がるたびに、陸に残った石の数だけ点が入る。点の多い人の勝ち。2〜4人',
  ready: true,
  keepColor: true, // 続けて遊ぶ間は、その人の色を変えない（util.js の col）
  players: ['赤', '青', '緑', '紫'],
  seatCount(rules) { return rules?.players ?? 2; },
  settings: [
    { key: 'players', label: '人数', desc: '順番に打つ人数', def: 2, choices: [[2, '2人'], [3, '3人'], [4, '4人']] },
    { key: 'ebb', label: '引き潮', desc: '1人1回だけ、石を置く・盛る・掘るかわりに潮を1段下げられる（潮が上がる回数は変わらない）', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    TAP_PEEK_SETTING,
    CPU_SETTING,
  ],

  cpu(s, p, rules) { return shioCpu(this, s, rules); },
  cpuDelay(s) { return s.gain ? 1250 : undefined; }, // 潮が上がった直後は、波・沈む色・流される石を見せ終わるまで待つ（riseTimes。2026-12-25）

  init({ rules = {}, seed = 0 } = {}) {
    const n = [2, 3, 4].includes(rules.players) ? rules.players : 2;
    const s = { n, h: startHeights(seed), stones: new Array(CELLS).fill(null), pts: new Array(n).fill(0), tide: 0, first: 0, turn: 0, ply: 0, last: null, washed: [], seed };
    return rules.ebb === true ? { ...s, ebb: new Array(n).fill(1), low: 0 } : s;
  },

  turn(s) { return s.turn; },

  apply(s0, m) {
    if (!Number.isInteger(m) || m < 0 || m > EBB * CELLS || s0.tide >= roundsOf(s0.n)) return null;
    const a = Math.floor(m / CELLS);
    const c = a === EBB ? -1 : m % CELLS;
    const p = s0.turn;
    const s = { ...s0, h: s0.h.slice(), stones: s0.stones.slice(), washed: [] };
    if (a === EBB) { // 引き潮: 潮の高さを1段下げる（潮が上がった回数 tide はそのまま）
      if (!canEbb(s0)) return null;
      s.ebb = s0.ebb.map((v, q) => (q === p ? v - 1 : v));
      s.low = s0.low + 1;
    } else if (a === PUT) {
      if (s.stones[c] !== null || !isLand(s, c)) return null;
      s.stones[c] = p;
    } else if (a === UP) {
      if (s.h[c] >= MAX_H) return null;
      s.h[c]++;
    } else {
      if (s.h[c] <= 0) return null;
      s.h[c]--;
    }
    s.ply = s0.ply + 1;
    s.turn = (p + 1) % s.n;
    if (s.turn === s0.first) { // 全員が1回ずつ打ったら潮が上がり、次の周は次の人から
      s.tide = s0.tide + 1;
      s.first = (s0.first + 1) % s.n;
      s.turn = s.first;
    }
    // 海になったマスの石は流される
    for (let x = 0; x < CELLS; x++) if (s.stones[x] !== null && !isLand(s, x)) { s.washed.push({ c: x, q: s.stones[x] }); s.stones[x] = null; }
    // 潮が上がったら、流されずに陸に残った石の数だけ、その持ち主に点
    if (s.tide !== s0.tide) { s.pts = s0.pts.slice(); s.stones.forEach((q) => { if (q !== null) s.pts[q]++; }); s.gain = s.pts.map((v, q) => v - s0.pts[q]); } else delete s.gain;
    s.last = { a, c, q: p };
    return s;
  },

  result(s) {
    if (s.tide < roundsOf(s.n)) return null;
    const cnt = countOf(s);
    // 強さ: 点、並んだら残った石の数、それも並んだら残った石の高さの合計（石は49個まで・高さの合計は600まで）
    const key = cnt.map((x, q) => s.pts[q] * 100000 + x.k * 1000 + x.sum);
    const top = Math.max(...key);
    const winners = key.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0);
    return { winner: winners.length === 1 ? winners[0] : null, cells: [], scores: key, counts: cnt }; // scores: 成績表の順位で点（3〜4人）
  },

  sound(a, b) {
    if (b.washed?.length) return 'drop';
    return b.last?.a === PUT ? 'stone' : 'place';
  },

  info(s) {
    const cnt = countOf(s);
    const R = roundsOf(s.n);
    const over = s.tide >= R;
    // seat-n・n2（style.css）: 人ごとの区切りの所でだけ折り返し、数が2けたになっても幅を変えない（途中で段が折れて盤が動かないように。2027-01-02）
    let html = cnt.map((x, p) => `<span class="seat-n"><b class="pl p${col(p)}">${this.players[col(p)]} <span class="n2" data-roll="sio${p}" data-v="${s.pts[p]}">${s.pts[p]}</span>点</b><small>（石<span class="n2">${x.k}</span>）</small></span>`).join('　');
    // 潮の目盛り（2026-11-30 の UI・UX の15回目）: 「潮 3　あと4回上がる（高さ 8 以上なら最後まで残る）」の一行を、R 個の目盛りの帯にした。
    // 上がった目盛りは青、いま上がったばかりの1つは .now（render が水の満ちる動きを付ける）。右の端に「◯〜 残る」（この高さ以上のマスは最後まで沈まない）
    if (s.gave !== undefined) { /* 参りましたで終わった */ } else if (over) html += '<br>潮が満ちきった';
    else {
      // 引き潮（詳細設定 ebb）: 数字は潮の高さ（下げた分を引く）、目盛りは上がった回数のまま。最後まで残る高さも下げた分だけ下がる
      const lv = levelOf(s);
      const safe = R - (s.low ?? 0) + 1;
      const seg = Array.from({ length: R }, (_, k) => `<i class="${k < s.tide ? 'on' : ''}${s.gain && k === s.tide - 1 ? ' now' : ''}"></i>`).join('');
      html += `<br><span class="sio-tide" role="img" aria-label="潮 ${lv}　あと${R - s.tide}回上がる（高さ ${safe} 以上なら最後まで残る）">`
        + `<b aria-hidden="true">🌊 <span data-roll="sioT" data-v="${lv}">${lv}</span></b><span class="sio-seg" aria-hidden="true">${seg}<em>${safe}〜 残る</em></span></span>`;
    }
    if (s.ebb && !over) html += `<br><small>引き潮: ${s.ebb.map((v, q) => `${this.players[col(q)]} <span class="sio-eb">${v ? 'あと1回' : '使った'}</span>`).join('　')}</small>`;
    if (over) {
      const res = this.result(s);
      const w = res.winner;
      if (w !== null && s.gave === undefined && s.pts.some((v, q) => q !== w && v === s.pts[w])) {
        html += cnt.some((x, q) => q !== w && s.pts[q] === s.pts[w] && x.k === cnt[w].k) ? '<br><small>点と石の数が並んだので、石の高さの合計で決めた</small>' : '<br><small>点が並んだので、残った石の数で決めた</small>';
      }
    }
    // 潮の一言は1行にまとめる（前は潮が上がる手で1〜3行増え、13手で12回、盤が上下に動いた。2027-01-02）
    const note = [s.last?.a === EBB ? this.players[col(s.last.q)] + (s.gain ? 'の引き潮' : 'が潮を1段下げた') : '', s.gain ? (s.last?.a === EBB ? '' : s.washed?.length ? '🌊 ' : '潮が上がった ') + s.gain.map((g, q) => `${this.players[col(q)]} +${g}`).join('\u2002') : '', s.washed?.length ? `${s.washed.length}個流された` : ''].filter(Boolean);
    if (!over || note.length) html += noteLine(note.join('・'));
    return html;
  },

  render(root, s, o) {
    const over = !!this.result(s) || s.gave !== undefined;
    const can = o.canMove && !over;
    const key = `${s.seed}:${s.ply}`;
    if (ui.key !== key) ui = { key, act: ui.act ?? PUT };
    const p = s.turn;

    root.innerHTML = '';
    root.className = 'board sio';
    root.dataset.sioPly = String(s.ply); // いま出している局面の手の数（下の「+1」の予約が、待ったで戻した盤に飛ばないように見る）
    // 手の種類を選ぶ（置く・盛る・掘る）。段は押せないときも空で置く（2回押して置く・相手の迷いの薄い石は、押せない形で描いた盤と同じ並びで比べるため。main.js の ghostOne）
    const bar = document.createElement('div');
    bar.className = 'sio-bar';
    root.append(bar);
    // 相手の番の間も、自分の画面では押せない薄いボタンで残す（番が替わるたびに、盤が約55px上下に動いた。2027-01-02）
    if (can || (!over && Number.isInteger(o.me) && o.me >= 0)) {
      if (!can) { bar.classList.add('keep-room'); bar.inert = true; } // inert: キーボードでも押せないように
      [[PUT, '⚫ 石を置く'], [UP, '⛰️ 盛る'], [DIG, '⛏️ 掘る']].forEach(([a, label]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary' + (ui.act === a ? ' on' : '');
        b.textContent = label;
        b.setAttribute('aria-pressed', ui.act === a ? 'true' : 'false');
        b.onclick = () => { ui = { ...ui, act: a }; this.render(root, s, { ...o, fresh: false }); }; // 選んだだけなので、前の手の動きをくり返さない
        bar.append(b);
      });
      if (s.ebb) { // 引き潮（詳細設定 ebb）: 押したらすぐ打つ（マスを選ばない手。重さの手番の「待つ」と同じ形）。使えないときも押せない形で残す
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary';
        b.textContent = '🌊 引き潮（1回だけ）';
        b.disabled = !can || !canEbb(s);
        b.onclick = () => o.onMove(EBB * CELLS);
        bar.append(b);
      }
    }
    const grid = document.createElement('div');
    grid.className = 'sio-grid';
    const washedAt = new Map((o.fresh ? s.washed ?? [] : []).map((w) => [w.c, w.q]));
    // 潮が上がる瞬間（上の riseTimes の節）。同じ手を o.fresh のまま描き直しても2回出さない。
    // 波は盤の ::after に描く（盤に子を足すと、main.js の ghostOne が押せない形の盤と並びを比べられなくなる）
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const riseKey = `${s.seed}:${s.ply}`;
    // 新しい手でない描き直し（「↺ さっきの手」の1手前の画面 など）で覚えを消す。消さないと、さっきの手をもう一度見せるときに潮が上がらなかった（2026-11-30 の Codex の点検。海戦ゲームの fxKey と同じ）
    if (!o.fresh) { riseShown = null; ebbShown = null; }
    const rise =!!(o.fresh && s.gain && !quiet && riseShown !== riseKey);
    if (rise) riseShown = riseKey;
    // 引き潮の瞬間（2026-12-02 の UI・UX の18回目）: 盤の上に「🌊 ◯の引き潮」の帯（grid の ::before。盤に子を足さない）を出し、陸に戻ったマスの水が、
    // 島の周りを時計回りに順に外へ引いていく（マスの ::before）。同じ周の最後の手で潮も上がったときは高さが変わらないので、帯だけ出す
    const ebbNow = !!(o.fresh && s.last?.a === EBB && !quiet && ebbShown !== riseKey);
    if (ebbNow) ebbShown = riseKey;
    const ebbAt = new Map(); // 陸に戻ったマス → 水が引き始める ms
    if (ebbNow) {
      grid.classList.add('ebb');
      grid.dataset.ebb = `🌊 ${this.players[col(s.last.q)]}の引き潮`;
      if (!s.gain) {
        const back = [];
        for (let c = 0; c < CELLS; c++) if (s.h[c] === levelOf(s) + 1) back.push(c);
        const ang = (c) => { const a = Math.atan2((c % N) - (N - 1) / 2, -(Math.floor(c / N) - (N - 1) / 2)); return a < 0 ? a + 2 * Math.PI : a; }; // 上から時計回り
        back.sort((x, y) => ang(x) - ang(y)).forEach((c, k) => ebbAt.set(c, 300 + k * Math.min(45, 900 / back.length)));
      }
    }
    const T = riseTimes(s);
    const gainFrom = []; // 「+1」を飛ばす石
    if (rise) {
      grid.classList.add('rise');
      // 点の数字は「+1」が着くころまで回さずに待たせる（main.js の rollNums の data-roll-wait）。「+1」を飛ばすときだけ付ける（灯りの陣取りと同じ）
      s.pts.forEach((_, q) => { const e = document.querySelector(`#status [data-roll="sio${q}"]`); if (e) e.dataset.rollWait = String(T.land); });
      if (this.result(s)) grid.dataset.endHold = String(T.end); // 最後の潮: 判子と勝ち負けの音は「+1」が着いてから
    }
    for (let c = 0; c < CELLS; c++) {
      const life = s.h[c] - levelOf(s); // あと何回上がったら沈むか（0 以下は海）
      const legal = can && (ui.act === PUT ? s.stones[c] === null && life > 0 : ui.act === UP ? s.h[c] < MAX_H : s.h[c] > 0);
      const e = document.createElement(legal ? 'button' : 'div');
      e.className = 'sio-cell ' + (life <= 0 ? `sea d${Math.min(3, -life)}` : `land l${Math.min(5, life)}`) + (s.h[c] > roundsOf(s.n) - (s.low ?? 0) ? ' safe' : '');
      if (s.last?.c === c) e.classList.add('last');
      if (o.fresh && s.last?.c === c && s.last.a !== PUT && s.last.a !== EBB) e.classList.add(s.last.a === UP ? 'up' : 'dig');
      if (ebbAt.has(c)) { // 陸に戻ったマス: かぶっていた水が島の外の向きへ引いていく
        const r = Math.floor(c / N) - (N - 1) / 2, k = (c % N) - (N - 1) / 2, len = Math.hypot(r, k) || 1;
        e.classList.add('ebbed');
        e.style.setProperty('--dl', ebbAt.get(c) + 'ms');
        e.style.setProperty('--wx', `${Math.round((k / len) * 110)}%`);
        e.style.setProperty('--wy', `${Math.round((r / len) * 110)}%`);
      }
      // 周の最後の手で海のマスを盛った（盛る前も潮が上がったあとも海）マスは沈んだのでないので出さない（2026-11-30 の Codex の点検）
      if (rise && s.last?.a !== EBB && s.h[c] === levelOf(s) && !(s.last?.a === UP && s.last.c === c)) { e.classList.add('sink'); e.style.setProperty('--dl', T.sink(c) + 'ms'); } // この潮で沈んだマス
      const hn = document.createElement('small');
      hn.className = 'sio-h';
      hn.textContent = String(s.h[c]);
      e.append(hn);
      // 石の入れ物はいつも置く（空の入れ物に石が入るのを、上の ghostOne が薄い石として写す）
      const slot = document.createElement('span');
      slot.className = 'sio-slot';
      e.append(slot);
      const q = s.stones[c];
      if (q !== null) {
        const st = document.createElement('span');
        st.className = `sio-stone p${col(q)}` + (o.fresh && s.last?.a === PUT && s.last.c === c ? ' pop' : '');
        if (s.last?.a === PUT && s.last.c === c) st.dataset.last = '';
        slot.append(st);
        if (rise) gainFrom.push([c, q]);
      } else if (washedAt.has(c)) {
        const st = document.createElement('span');
        st.className = `sio-stone p${col(washedAt.get(c))} wash`;
        st.setAttribute('aria-hidden', 'true');
        if (rise) { // 潮で流される石は、マスが水に変わるときに盤の外の向きへ流れる
          const r = Math.floor(c / N) - (N - 1) / 2, k = (c % N) - (N - 1) / 2;
          st.style.setProperty('--dl', T.sink(c) + 'ms');
          st.style.setProperty('--wx', `${k * 22 || 18}%`);
          st.style.setProperty('--wy', `${r * 22 || 30}%`);
        }
        slot.append(st);
      }
      e.setAttribute('aria-label', `高さ${s.h[c]}${life <= 0 ? '（海）' : ''}${q !== null ? `・${this.players[col(q)]}の石` : ''}`);
      if (legal) {
        e.type = 'button';
        e.onclick = () => o.onMove(ui.act * CELLS + c);
      }
      grid.append(e);
    }
    grid.style.setProperty('--pt', `var(--p${col(p)})`);
    root.append(grid);
    if (rise) {
      // 飛ばす石は飛ばす時に盤から探し直す（0.9秒のうちに「盛る」「掘る」を選び直したり、CPU の次の手が届いたりして盤を作り直すと、前の石が外れて「+1」が飛ばなかった。
      // 2026-11-30 の Codex の点検）。石がもう無ければ（掘られた など）そのマスから飛ばす
      // 待ったでこの手より前の局面に戻ったら飛ばさない（取り消した点の「+1」が戻した盤から飛んでいた。2026-12-01 の Codex の点検）
      gainFrom.forEach(([c, q], k) => setTimeout(() => {
        if (!(Number(root.dataset.sioPly) >= s.ply)) return;
        const cell = root.querySelector('.sio-grid')?.children[c];
        if (cell) flyGain(cell.querySelector('.sio-stone:not(.wash)') ?? cell, q, 'p' + col(q));
      }, T.fly(k)));
      // 潮の目盛りの、いま上がった1つに水が下から満ちる（info の .now。状態の欄は描き直しのたびに作り直すので、動きは CSS でなくここで1回だけ付ける）
      setTimeout(() => document.querySelector('.sio-seg i.now')?.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 700, easing: 'cubic-bezier(.3, .8, .4, 1)' }), 150);
    }
  },
};
