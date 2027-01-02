// 矢印の盤（2026-11-30 本人が選んだ、Claude が考えた独自ルール。分かれ目は本人が Claude の推奨どおりに答えた）。2人。
// 全部のマスに矢印がある。自分の番に「駒を足元の矢印の向きへ1マス進める」か「どこか1マスの矢印を回す」。先に向かい側の端へ着いた人の勝ち。
//
// 本人の答え（2026-11-30）: 矢印は右回りに 90° ずつだけ回る。相手の駒が乗っているマスの矢印は回せない（自分の足元は回せる）。
// Claude の判断:
//   - 盤は 7×7。1番手は下の辺のまん中から上の辺へ、2番手は上の辺のまん中から下の辺へ。
//   - 始めの矢印は対局の種から決める。盤のまん中をはさんで向かい合うマスは逆向き（点対称）にして、どちらの人にも同じ形にする。
//     まん中のマスはどちらの人にも同じになるよう、左か右を向く。
//   - 進む先が盤の外か相手の駒のマスなら進めない（そのときは回すしかない）。
//   - 2人合わせて MAX_PLY 手で決まらなければ引き分け。
//
// 局面: { arrows: マスごとの向き（0 上・1 右・2 下・3 左。盤の上から見た向き）, pos: [席0の駒のマス, 席1の駒のマス], turn, ply, last, won, seed }。
//   last = { t: 'go', f: 元のマス, d: 行き先 } か { t: 'rot', c: 回したマス }。
// 手 = 回すマスの番号（段*7+列。段0が一番上）か GO（足元の矢印の向きへ進む）。
//
// 「すべる矢印」（2026-12-07 の55回目の案。本人が選んだ。詳細設定 slide、最初は なし）: 進んだ先の矢印も同じ向きなら、止まらずに進み続ける。
// Claude の判断: 止まるのは「着いたマスの矢印の向きが違う」「その先が盤の外」「その先が相手の駒のマス」「自分のゴールの辺に着いた」のどれか（slideEnd）。
//   すべるのは1手で、途中のマスの矢印は変わらない。ゴールまでの番の数（distOf）も、1回進むと止まるマスまで行く数え方にする（CPU と「ゴールまで あと◯回」がこれを使う）。
//   ありのときだけ局面に slide: true を持つ（なしなら今までと同じ局面）。

import { CPU_SETTING, mulberry32, boardCpu, boardJudge, col, upAgo } from './util.js';

const N = 7;
const CELLS = N * N;
export const GO = 99;
export const MAX_PLY = 120;
const STEP = [[-1, 0], [0, 1], [1, 0], [0, -1]]; // 上・右・下・左
const START = [(N - 1) * N + (N - 1) / 2, (N - 1) / 2];
const goalRow = (p) => (p === 0 ? 0 : N - 1);

// マス c から向き e へ1マス先（盤の外なら -1）
export function stepOf(c, e) {
  const r = Math.floor(c / N) + STEP[e][0];
  const cc = (c % N) + STEP[e][1];
  return r < 0 || r >= N || cc < 0 || cc >= N ? -1 : r * N + cc;
}

export function startArrows(seed) {
  const rnd = mulberry32(seed >>> 0);
  const a = new Array(CELLS);
  const mid = (CELLS - 1) / 2;
  for (let i = 0; i < mid; i++) {
    a[i] = Math.floor(rnd() * 4);
    a[CELLS - 1 - i] = (a[i] + 2) % 4;
  }
  a[mid] = rnd() < 0.5 ? 1 : 3;
  return a;
}

// すべる矢印: 向き e へ進んでマス d に着いたあと、止まるマス。d の矢印も e なら、もう1マス進む（盤の外・相手の駒 other の手前・ゴールの辺 gr で止まる）
export function slideEnd(arrows, d, e, other, gr) {
  for (;;) {
    if (Math.floor(d / N) === gr || arrows[d] !== e) return d;
    const nx = stepOf(d, e);
    if (nx < 0 || nx === other) return d;
    d = nx;
  }
}

// 席 p が進めるときの行き先（進めなければ -1）。すべる矢印なら、すべって止まるマス
export function goDest(s, p = s.turn) {
  const e = s.arrows[s.pos[p]];
  const d = stepOf(s.pos[p], e);
  if (d < 0 || d === s.pos[1 - p]) return -1;
  return s.slide ? slideEnd(s.arrows, d, e, s.pos[1 - p], goalRow(p)) : d;
}

// 打てる手（進む手と、相手の駒のマス以外を回す手）
export function movesOf(s) {
  const p = s.turn;
  const out = goDest(s, p) >= 0 ? [GO] : [];
  for (let c = 0; c < CELLS; c++) if (c !== s.pos[1 - p]) out.push(c);
  return out;
}

// 席 p がゴールまでに要る自分の番の数（矢印がいまのままとして）。足元から向き e へ出るには、足元を右へ (e − 矢印) 回回してから1回進む。
// 相手の駒のマスは通れないとして数える。すべる矢印なら、1回進むとすべって止まるマスまで行く（途中のマスには止まれない）。
// prev を渡すと、いちばん近い道の1つ前に止まるマスを、dirs を渡すとそこから出た向きを書き込む
export function distOf(s, p, prev, dirs) {
  const dist = new Array(CELLS).fill(Infinity);
  const done = new Array(CELLS).fill(false);
  const other = s.pos[1 - p];
  const gr = goalRow(p);
  dist[s.pos[p]] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < CELLS; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0) return { d: Infinity, at: -1 };
    if (Math.floor(u / N) === gr) return { d: dist[u], at: u };
    done[u] = true;
    for (let e = 0; e < 4; e++) {
      let v = stepOf(u, e);
      if (v < 0 || v === other) continue;
      if (s.slide) v = slideEnd(s.arrows, v, e, other, gr);
      if (done[v]) continue;
      const nd = dist[u] + ((e - s.arrows[u] + 4) % 4) + 1;
      if (nd < dist[v]) { dist[v] = nd; if (prev) prev[v] = u; if (dirs) dirs[v] = e; }
    }
  }
}
// 直前に回した矢印を回す前に戻した向きの並び（直前の手が回す手のときだけ使う。右回りに 90° なので、1つ左回りに戻す）
function unrotated(s) {
  const a = s.arrows.slice();
  a[s.last.c] = (a[s.last.c] + 3) % 4;
  return a;
}
// 席 p のいちばん近い道のマス（足元から順。ゴールのマスは入れない）。すべる矢印でも、すべって通り過ぎるマスを入れる
export function pathOf(s, p) {
  const prev = new Array(CELLS).fill(-1);
  const dirs = new Array(CELLS).fill(-1);
  const { at } = distOf(s, p, prev, dirs);
  const stops = []; // 止まるマス（足元は入れない。ゴールのマスは入れる）
  for (let c = at; c >= 0 && prev[c] >= 0; c = prev[c]) stops.unshift(c);
  const out = [];
  let u = s.pos[p];
  for (const v of stops) {
    out.push(u);
    for (let c = stepOf(u, dirs[v]); c !== v; c = stepOf(c, dirs[v])) out.push(c);
    u = v;
  }
  return out;
}

/* ---------- CPU ---------- */

// p から見た点数: 相手と自分のゴールまでの番の数の差。番が回ってくる側を少し得に見る
export function score(s, p) {
  const me = distOf(s, p).d;
  const op = distOf(s, 1 - p).d;
  return (Math.min(op, 30) - Math.min(me, 30)) * 10 + (s.turn === p ? 5 : -5);
}
// CPU が読む手（全部の手を読むと広すぎるので絞る）: 進む・自分の足元・自分の道の先の3マス・相手の道（足元を除く）の先の5マス
function cpuMoves(s) {
  const p = s.turn;
  const set = new Set();
  if (goDest(s, p) >= 0) set.add(GO);
  set.add(s.pos[p]);
  for (const c of pathOf(s, p).slice(1, 4)) set.add(c);
  for (const c of pathOf(s, 1 - p).slice(1, 6)) set.add(c);
  return [...set];
}

let ui = { key: null };
let relitShown = null; // 組み変わった道を光らせた手（種:手の数）
let slideFx = null; // すべった道を光らせ始めた手（種:手の数）と時刻（描き直しても続きから光らせる）

// すべった道が光る（2026-12-07 の UI・UX の25回目。本人がおすすめの6つを選んだ。board-games.md）
// Claude の判断: すべる矢印で2マス以上進んだ手だけ。駒は進んだマスの数だけ長く、だんだん速く滑り（main.js の flyPlay が data-fly-ms・data-fly-ease を見る。傾ける盤と同じ速さの付き方）、
//   元のマスと通り過ぎたマスの矢印は、駒がそこを通る時刻に順に光って押し出すように見える（style.css の .yj-cell.slid。時刻は速さの付き方の曲線から逆に求める）。
//   止まったマスで少しつんのめり（.yj-stop）、「◯マス」が浮かんで消える（.yj-slidn）。新しく届いた手（o.fresh）のときだけ。
const SLIDE_MS = (dist) => 200 + 110 * dist;
const SLIDE_EASE = 'cubic-bezier(.45, 0, .95, .7)';
const EASE_PTS = [0.45, 0, 0.95, 0.7];
// 速さの付き方（cubic-bezier）で、進みが p になる時刻の割合
function timeAt(p) {
  const [x1, y1, x2, y2] = EASE_PTS;
  const B = (t, a, b) => 3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t;
  for (let i = 0; i <= 200; i++) { const t = i / 200; if (B(t, y1, y2) >= p) return B(t, x1, x2); }
  return 1;
}
// 直前のすべった手の道: 光らせるマス（元のマス＋通り過ぎたマス）と光る時刻・進んだマスの数・長さ・向き。1マスだけならすべっていないので null
function slidePath(s) {
  const e = s.arrows[s.last.f];
  const cells = [];
  for (let c = s.last.f; c !== s.last.d; c = stepOf(c, e)) {
    if (c < 0 || cells.length > N) return null;
    cells.push(c);
  }
  if (cells.length < 2) return null;
  const dist = cells.length;
  const ms = SLIDE_MS(dist);
  return { e, dist, ms, at: new Map(cells.map((c, j) => [c, j === 0 ? 0 : Math.round(timeAt(j / dist) * ms)])) };
}

export default {
  id: 'yajirushi',
  name: '矢印の盤',
  icon: '↗️',
  desc: '駒は足元の矢印の向きにしか進めない。進むか、どこかの矢印を回すか。先に向かい側へ着いた人の勝ち',
  ready: true,
  flip: true, // 盤の向きを変える（⇅）ボタンを出す（main.js）
  keepColor: true, // 続けて遊ぶ間は、その人の色を変えない（util.js の col）
  players: ['赤', '青'],
  settings: [
    { key: 'slide', label: 'すべる矢印', desc: '進んだ先の矢印も同じ向きなら、止まらずに進み続ける（向きの違う矢印のマス・盤の端・相手の駒の手前・ゴールの辺で止まる）', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    CPU_SETTING,
  ],

  // CPU: 読む深さで強さを変える（読む手は cpuMoves で絞る）
  cpu(s, p, rules) {
    return boardCpu(this, s, rules, cpuMoves, score, {
      depth: { weak: 1, normal: 2, strong: 4 }, mistake: { weak: 0.35, normal: 0.1, strong: 0 },
    });
  },

  judge(s) { return boardJudge(this, s, cpuMoves, score, 2, 30); },

  init({ rules = {}, seed = 0 } = {}) {
    const s = { arrows: startArrows(seed), pos: START.slice(), turn: 0, ply: 0, last: null, won: null, seed };
    return rules.slide === true ? { ...s, slide: true } : s;
  },

  turn(s) { return s.turn; },

  apply(s, m) {
    if (s.won || !Number.isInteger(m)) return null;
    const p = s.turn;
    let next;
    if (m === GO) {
      const d = goDest(s, p);
      if (d < 0) return null;
      const pos = s.pos.slice();
      pos[p] = d;
      next = { ...s, pos, last: { t: 'go', f: s.pos[p], d } };
    } else {
      if (m < 0 || m >= CELLS || m === s.pos[1 - p]) return null;
      const arrows = s.arrows.slice();
      arrows[m] = (arrows[m] + 1) % 4;
      next = { ...s, arrows, last: { t: 'rot', c: m } };
    }
    next.ply = s.ply + 1;
    next.turn = 1 - p;
    if (m === GO && Math.floor(next.pos[p] / N) === goalRow(p)) next.won = { winner: p, cells: [next.pos[p]] };
    else if (next.ply >= MAX_PLY) next.won = { winner: null, long: true, cells: [] };
    return next;
  },

  result(s) { return s.won; },

  sound(a, b, m) { return m === GO ? 'place' : 'line'; },

  info(s) {
    const over = !!s.won || s.gave !== undefined;
    // 回した矢印の効き目（2026-11-30 の UI・UX の15回目。本人が選んだ案。かべ置きレースの壁の効き目と同じ形）: 直前の手が矢印を回す手で、
    // それで「ゴールまで」が変わった人は、数字が前の数から数え上がり（下がり）、横に「+1」（遠くなった）・「−1」（近くなった）が出る（次の手まで）。
    // 数え上がりは style.css の .kw-up（数は ::after に出すので、読み上げ用に aria-label を付ける）
    const before = s.last?.t === 'rot' ? { ...s, arrows: unrotated(s) } : null;
    const ago = before ? -upAgo(`${s.seed}:${s.ply}`) : 0; // 描き直しても続きから
    const d = (p) => {
      const x = distOf(s, p).d;
      if (!Number.isFinite(x)) return '−';
      const was = before && !over ? distOf(before, p).d : x;
      if (!Number.isFinite(was) || was === x) return x;
      return `<span class="kw-up" style="--from:${was};--to:${x};--ago:${ago}ms" aria-label="${x}"></span><b class="kw-plus${x < was ? ' kw-minus' : ''}" style="--ago:${ago}ms">${x > was ? '+' : '−'}${Math.abs(x - was)}</b>`;
    };
    let html = '<small>ゴールまで</small> ' + [0, 1].map((p) => `<b class="pl p${col(p)}">${this.players[col(p)]}</b> ${d(p)}回`).join('　'); // かべ置きレースと同じ書き方（人ごとに「ゴールまで あと」を書くと、幅320では数が変わるたびに2段に折れて盤が動いた。2027-01-02）
    if (s.won?.long) html += `<br>${MAX_PLY}手になったので引き分け`;
    else if (!over) html += `<br><small class="yj-left">あと${MAX_PLY - s.ply}手で引き分け</small>`;
    return html;
  },

  render(root, s, o) {
    const over = !!s.won || s.gave !== undefined;
    const can = o.canMove && !over;
    const p = s.turn;
    const key = `${s.seed}:${s.ply}`;
    if (ui.key !== key) ui = { key };
    // 自分の辺が下に来るように（観戦と同じ画面の対局では1番手が下。⇅ を押したときは o.view の人）
    const bottom = Number.isInteger(o.view) ? o.view : o.me === 1 ? 1 : 0;
    const cellAt = (k) => (bottom === 0 ? k : CELLS - 1 - k); // 画面の k 番目のマス
    const turnArr = bottom === 0 ? 0 : 2; // 画面での矢印の向きのずらし
    const dest = can ? goDest(s, p) : -1;
    const pathList = can ? pathOf(s, p) : [];
    const pathMe = new Set(pathList);
    // 回された矢印で自分の近道が組み変わったら、新しい道を足元から順に光らせる（同じ15回目。上の info の「+1」と同じ手）。同じ手で描き直したときは2回出さない
    // 新しい手でない描き直し（「↺ さっきの手」の1手前の画面 など）で覚えを消す。消さないと、さっきの手をもう一度見せるときに光らなかった（2026-11-30 の Codex の点検。海戦ゲームの fxKey と同じ）
    if (!o.fresh) relitShown = null;
    const relit = o.fresh && can && s.last?.t === 'rot' && relitShown !== `${s.seed}:${s.ply}` && pathOf({ ...s, arrows: unrotated(s) }, p).join() !== pathList.join();
    if (relit) relitShown = `${s.seed}:${s.ply}`;
    // すべった道: 新しく届いた手で始め、そのあとの描き直し（自分の手が中継サーバーから戻ったとき など）でも、始めた時刻からの続きで光らせる
    // （相手がすぐ次の手を打っても、すべった駒がそのマスにいる間は続ける。CPU は0.6秒ほどで打つので、そこで消すと「◯マス」が見えない）
    if (o.fresh && s.slide && s.last?.t === 'go') { const sp = slidePath(s); slideFx = sp ? { seed: s.seed, ply: s.ply, p: s.pos.indexOf(s.last.d), d: s.last.d, t0: Date.now(), ...sp } : null; }
    const slid = slideFx && slideFx.seed === s.seed && s.ply >= slideFx.ply && s.pos[slideFx.p] === slideFx.d && Date.now() - slideFx.t0 < slideFx.ms + 1500 ? slideFx : null;
    const ago = slid ? Date.now() - slid.t0 : 0;

    root.innerHTML = '';
    root.className = 'board yj';
    const frame = document.createElement('div');
    frame.className = 'yj-frame';
    // ゴールの辺: 上の辺は下の人のゴール、下の辺は上の人のゴール
    for (const [edge, q] of [['top', bottom], ['bottom', 1 - bottom]]) {
      const g = document.createElement('span');
      g.className = `yj-goal ${edge} p${col(q)}`;
      frame.append(g);
    }
    const grid = document.createElement('div');
    grid.className = 'yj-grid';
    for (let k = 0; k < CELLS; k++) {
      const c = cellAt(k);
      const who = s.pos[0] === c ? 0 : s.pos[1] === c ? 1 : -1;
      const rotatable = can && who !== 1 - p;
      const cell = document.createElement(rotatable ? 'button' : 'div');
      cell.className = 'yj-cell';
      if (s.last && ((s.last.t === 'rot' && s.last.c === c) || (s.last.t === 'go' && (s.last.f === c || s.last.d === c)))) cell.classList.add('last');
      if (pathMe.has(c)) cell.classList.add('path');
      if (relit && pathMe.has(c)) { cell.classList.add('relit'); cell.style.setProperty('--dl', `${300 + pathList.indexOf(c) * 90}ms`); }
      if (slid?.at.has(c)) { cell.classList.add('slid'); cell.style.setProperty('--dl', `${slid.at.get(c) - ago}ms`); }
      if (c === dest) cell.classList.add('dest');
      if (s.won?.cells?.includes(c)) cell.classList.add('win');
      const arr = document.createElement('span');
      arr.className = 'yj-arr';
      arr.style.setProperty('--r', String((s.arrows[c] + turnArr) % 4));
      if (o.fresh && s.last?.t === 'rot' && s.last.c === c) arr.classList.add('spin');
      arr.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2 L17 10 H12.5 V18 H7.5 V10 H3 Z"/></svg>';
      cell.append(arr);
      if (who >= 0) {
        cell.classList.add('has-pawn');
        const pawn = document.createElement('span');
        pawn.className = `yj-pawn p${col(who)}` + (who === p && !over ? ' turn' : '');
        const moved = s.last?.t === 'go' && s.last.d === c;
        pawn.dataset.fly = moved ? `mv:${s.ply}` : `yj:${who}`;
        if (moved) Object.assign(pawn.dataset, { flyFrom: `yj:${who}`, flySlide: '' });
        if (moved) pawn.dataset.last = 'still'; // 決め手のスロー（main.js の slowFinish）
        cell.append(pawn);
        if (slid && who === slid.p && c === slid.d) {
          if (moved) { pawn.dataset.flyMs = String(slid.ms); pawn.dataset.flyEase = SLIDE_EASE; }
          const sd = (slid.e + turnArr) % 4; // 画面での進んだ向き
          pawn.style.setProperty('--bx', [0, 4, 0, -4][sd] + 'px');
          pawn.style.setProperty('--by', [-4, 0, 4, 0][sd] + 'px');
          const left = slid.ms - ago;
          if (left > 0) setTimeout(() => { if (pawn.isConnected) pawn.classList.add('yj-stop'); }, left);
          else if (left > -260) { pawn.classList.add('yj-stop'); pawn.style.animationDelay = left + 'ms'; }
          const bd = document.createElement('span');
          bd.className = 'yj-slidn' + (k < N ? ' below' : ''); // いちばん上の段では駒の下に出す
          bd.textContent = `${slid.dist}マス`;
          bd.style.setProperty('--dl', left + 'ms');
          bd.setAttribute('aria-hidden', 'true');
          cell.append(bd);
        }
      }
      if (rotatable) {
        cell.type = 'button';
        const mine = who === p;
        cell.setAttribute('aria-label', mine ? (dest >= 0 ? '進む' : '足元の矢印を回す') : `${Math.floor(c / N) + 1}段目 ${c % N + 1}列目の矢印を回す`);
        // 自分の駒を押すと進む（進めないときは足元を回す）。ほかのマスを押すとその矢印を右へ回す
        cell.onclick = () => o.onMove(mine && dest >= 0 ? GO : c);
      }
      grid.append(cell);
    }
    frame.append(grid);
    root.append(frame);
    // 下の段: 進む・足元を回す（自分の駒を押すと進むので、足元を回すのはここから）
    // 2回押して置くの1回目は、薄い駒でなく押した所の輪（main.js の ghostOne の代わりの印）になる。駒は矢印のあるマスに足す形で、矢印を回す手は向きだけが変わり、
    // どちらも空きの入れ物が埋まる形でないため（2026-11-30 の Codex の点検で「薄い駒が出ない」と挙がった。輪は出る）
    if (can) {
      const bar = document.createElement('div');
      bar.className = 'yj-bar';
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'btn go';
      go.textContent = '👣 進む';
      go.disabled = dest < 0;
      go.onclick = () => o.onMove(GO);
      const rot = document.createElement('button');
      rot.type = 'button';
      rot.className = 'btn secondary';
      rot.textContent = '↻ 足元の矢印を回す';
      rot.onclick = () => o.onMove(s.pos[p]);
      bar.append(go, rot);
      root.append(bar);
    }
  },
};
