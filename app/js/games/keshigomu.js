// 消しゴム落とし。1つの机の上に全員の消しゴム。順番を待たず全員同時に、引っぱって離してはじき、ほかの消しゴムを机から落とす。
// 2026-12-09 本人の決定（Claude が出した「学校の休み時間の遊び × 全員同時にわいわい」の3案から本人が選んだ。分かれ目は4つとも Claude の推奨を本人が承認）:
//   - はじき方は、机のどこでも引っぱって離す（引っぱった反対へ飛ぶ。自分の消しゴムに矢印が出て、引いた長さが強さ）。はじいたら少しためる。
//   - 時間がたつと机がだんだん狭くなり、ふちより外の消しゴムは落ちる（逃げ回るだけで勝てないように）。
//   - 人数は2〜6人。足りない席は CPU（弱め）。
//   - 3回戦で、毎回残った順に点を付け、合計で勝負。
// Claude の判断:
//   - 名前は「消しゴム落とし」、仲間はアクション、決まりは action-games.md。オンラインのみ（待合室から）。
//   - 机は横 1000 × 縦 1300。消しゴムの当たりは半径 46 の円（見た目は 104 × 78 の角の丸い四角。ぶつかると少し回る）。
//     消しゴムのまん中が机のふちより外に出たら落ちる。机は 20秒から狭くなり始め、60秒でなくなる（残っている人は全員そこで落ちて同じ順位）。
//   - 時計は 0.02秒（TICK）ずつ進める。はじいた速さは 1目盛りに最大 46（いっぱいに引くと約 0.84秒で 880 進む＝机の横幅の9割）。こすれで1目盛りごとに 0.8 減り、さらに 1.5% 落ちる。
//     最大を 46 にしたのは、2つがまっすぐ向かい合って飛んでも1目盛りで近づくのが 92（＝当たりの直径）までで、すり抜けないため。
//     ぶつかると、向かい合う向きの速さを分け合う（はね返り 0.75。まっすぐ当てると、当てた方はほぼ止まり、当てられた方が 9割に近い速さで飛ぶ）。
//   - はじいてから次にはじけるまで 1.5秒（CD）。自分の消しゴムのまわりの輪がたまる。
//   - 点は、回ごとに「自分より先に落ちた人の数」（6人なら最後まで残った人が5点、最初に落ちた人が0点。同時に落ちたら同じ点）。
//     詳細設定「何回戦」（鍵は rounds）: 1回・3回（最初）・5回。長さなので、おまかせでは抽選しない（main.js の KEEP_KEYS の rounds。紙相撲と同じ鍵）。
//   - 回の始めは 2.6秒数え、回の終わりは 3.2秒見せる。始めの並びは回ごとに1つずつずらす。
//   - CPU（弱め）: 1.7〜3.5秒おきにはじく。机のふちに近ければ 85% でまん中へ戻り、そうでなければ「ふちに近く・自分に近い」相手をねらう。
//     ねらいは ±18° ぶれ、15% は大きく外す。強さも 8割〜1.1倍にぶれるので、外して自分が落ちることもある。
// 通信の作り（テーブルサッカーと同じく、全員の端末が同じ計算をする。紙相撲のようにホストが動きを配る形にしない）:
//   - 手は「はじいた」{ p, t: 'f', rd: 何回戦目か, n: 何回目か, k: はじいた人の画面の時計, x, y: 速さ（整数） } だけ。apply は動きを進めず、
//     k ＋ DELAY（0.2秒後）に効く「はじき」を局面の pend に積むだけ（届くまでの間にほかの人の画面へ届き、ほかの画面で消しゴムが飛ばないように）。
//     はじいた時刻はその人の画面の時計で決める（通信の遅れで、はじいた人が不利にならないように。ホストの時計で決め直さないこと）。
//     n が今の回数と同じで、前のはじきの k から CD たっているときだけ受け付けるので、同じ手が2回届いても2回目は反則になる。
//   - 局面の動きは、ホストが時間を計って足す手（p = -1）の 'adv'（時計を to まで進める）でだけ進む。ホストは、決着する時刻か、それが2秒より先なら2秒先まで進める。
//     ほかに 'go'（回の始め）・'next'（次の回へ）。
//   - 画面は、届いた局面から自分の時計（nowTick）まで同じ計算で進めて描く（ui.sim）。新しい局面が届いて位置が変わったら、0.1秒ほどかけてなめらかに寄せる（ui.off）。
//     時計は回ごとに、その回が始まった局面をこの端末で初めて見たときから数え、届いた局面の時計より遅れていたら追いつかせる（戻しはしない）。
//   - 動きの計算（tick）は足す・引く・掛ける・割ると平方根だけ。Math.sin などを入れないこと（端末によって最後の桁が違い、消しゴムの行き先が割れる）。
//     始めの並び（startPos）だけは三角関数を使うが、整数に丸めている。
//   - 自分のはじきが局面に入っていなければ、0.5秒ごとに同じ手を送り直す（ゲストの手はホストの一覧とすれ違って消えることがある。流しそうめんと同じ）。
// 詳細設定「順番にはじく」（2026-12-09 の57回目の案。本人が選んだ。鍵は turn。なし（最初）・あり）: 本物の消しゴム落としと同じく、1人ずつ順番に1回はじき、
//   全部の消しゴムが止まってから次の人。分かれ目は Claude の判断:
//   - 回の最初にはじく人は回ごとに1つずつずらす（1回戦は席0）。番は席の順に回り、落ちた人は飛ばす。
//   - 狙う時間は 15秒（AIM_MS）。過ぎたらその番は飛ばす（ホストの進行役の手 'skip'）。自分の消しゴムのまわりの金色の輪が減っていく。
//   - 机は時間でなく周回で狭くなる: はじめの2周は広いまま、3周目から1周ごとに 1/6 ずつ狭くなり、8周目に入るときになくなる（deskLap）。
//     周は「回の最初にはじいた人の席を番がまたいだら1つ進む」（その人が落ちていても数える）。狭くなるのは番が替わる瞬間。
//   - ありのときだけ局面に turn・cur（いまの番）・st0（回の最初の人）・lap（何周目。0から）・roll（転がっている間）・shot（その回のはじいた数）を持つ（なしでは局面が前と全く同じ）。
//   - はじく手は今までと同じ形 { t: 'f', rd, n, k, x, y, q: 狙っていた番の局面の k }。順番ではすぐ効かせる（時計は止まっているので、ほかの画面へ届くまで待たなくてよい）。k は見ない。
//     時計は転がっている間だけ 'adv' で進み、全部止まったら（落ちた消しゴムは数えない）その目盛りで番を回す。
//     画面の時計は、はじいた局面を初めて見たときから数え直す（nowTick の鍵に shot を入れる。入れないと、狙っている間に進んだ時計のぶん一瞬で転がり終わる）。
//   - CPU は自分の番が来てから 0.9〜1.8秒で、止まった机をねらってはじく（ねらいとぶれ方は同時のときと同じ）。
// UI・UX の29回目（2026-12-09 本人の答え「おすすめの6つを作る」のうち4つ。分かれ目は Claude の判断）:
//   - だれに落とされたか: ぶつかったとき、相手へ向かう速さの大きい方を「ぶつけた人」として、ぶつけられた人の側に覚える（ui.hitBy。局面には持たない）。
//     ぶつかってから落ちるまでが3秒（WHO_WIN）より長ければ数えない。落ちたら、ぶつけた人の消しゴムから落ちた所へその人の色の点線と「◯◯が落とした！」を1.4秒（全員の画面）。
//     ほかの大きな字（机がせまくなる・あなたの番）が出ている間は1段下に出す。回が決まった最後の1つは、下のスローで見せる。
//   - 尾: 1目盛りに 5 より速く動いている間、描いた位置（ui.track）の直近 0.2秒を持ち主の色の線でつなぐ。
//   - 決着のスロー: 回が決まったら 0.35秒は落ちていく動きのまま見せ、机を暗くして、決めたはじき（ぶつけた人のはじき・順番では止まっていた最後の目盛り）から
//     落ちて 0.24秒あとまでを 0.5倍で流し直す（落ちる前はいちばん長くて 1.2秒）。通り道を残し、決めた人（分からなければ最後に残った人）を金の輪で囲んで「◯◯が残った！」。
//     流すのは各画面が描いた位置（ui.track）で、局面からは作らない（テーブルサッカーと同じ）。動きの無い決着（机が狭くなって落ちた）・動きを減らす設定では流さない。押すと飛ばせる。
//     そのぶん回の終わりを見せる時間（NEXT_MS）を 3.2秒から 5.2秒にした（いちばん長い流し方で字が出るまで約3.5秒。字は 1.7秒以上見える）。
//   - 順番にはじくで、ほかの人が狙っている矢印: 番の人の画面が引っぱっている向きと強さを 0.2秒おきに送りっぱなしにし（o.stream。1秒に5通まで）、
//     ほかの画面はその人の消しゴムから薄い矢印を出す。CPU の番は送らない: 全員の端末がホストと同じ計算（cpuAim・cpuDelay）で狙いを出せるので、
//     番が来てから CPU がはじくまでに、その向きと強さへ矢印を寄せていく。

import { play } from '../sound.js';
import { mulberry32 } from './util.js';
import { fitCanvas, clamp } from './action.js';
import { scoreChips } from './party.js';

export const W = 1000;
export const H = 1300;
const CX = W / 2;
const CY = H / 2;
const M = 60; // 机のまわりの床（落ちていく消しゴムを描く）
const VW = W + 2 * M;
const VH = H + 2 * M;
export const R = 46; // 消しゴムの当たりの半径
const EW = 104; // 見た目の幅
const EH = 78;
export const TICK = 20; // 時計の1目盛り（ミリ秒）
export const MAXV = 46; // はじいた速さの上限（1目盛りあたり）
export const DEC = 0.8;
const DAMP = 0.985;
const BOUNCE = 0.75;
const SPIN = 0.0025;
const SPIN_KEEP = 0.92;
export const CD = 75; // はじいてから次にはじけるまで（目盛り）
export const DELAY = 10; // はじいてから効くまで（目盛り）
export const AHEAD = 150; // 局面の時計より先の k は、ここまでに詰める
export const SHRINK0 = 1000; // 机が狭くなり始める（20秒）
export const SHRINK1 = 3000; // 机がなくなる（60秒）
export const HORIZON = 100; // ホストが一度に進める長さ（2秒）
const READY_MS = 2600;
const NEXT_MS = 5200; // 決着のスロー（いちばん長くて約3.5秒）のあとも字が見えるように（ファイルの先頭）
// UI・UX の29回目（ファイルの先頭）
const TRACK_MS = 4000; // 描いた位置を覚えておく長さ（尾とスロー）
const TAIL_MS = 200; // 尾の長さ
const TAIL_V = 5; // これより速く動いている間だけ尾を引く（1目盛りあたり）
const WHO_MS = 1400; // 「◯◯が落とした！」を出す長さ
const WHO_WIN = 150; // ぶつかってから落ちるまでがこれ以内（目盛り）なら、ぶつけた人が落としたことにする
const REP_WAIT = 350; // 決着から流し直すまで（落ちていく動きをそのまま見せる）
const REP_DIM = 250; // 机を暗くする間
const REP_PER = 2 * TICK; // 流し直すときの1目盛り（0.5倍）
const REP_BEFORE = 60; // 落ちる前をいちばん長くてここまで流す（目盛り）
const REP_AFTER = 12; // 落ちたあとをここまで流す（目盛り）
const AIM_SEND_MS = 200; // 順番にはじく: 狙っている矢印を送る間隔
const AIM_KEEP_MS = 900; // 同じ狙いのままでも送り直す間隔（受け手が矢印を消す 1.5秒より短く）
export const ROUNDS = 3;
const ROUND_CHOICES = [[3, '3回戦'], [1, '1回勝負'], [5, '5回戦']];
export const roundsOf = (rules) => (ROUND_CHOICES.some(([v]) => v === Number(rules?.rounds)) ? Number(rules.rounds) : ROUNDS);
const COLORS = ['#e0553a', '#2f6fb3', '#2e9a52', '#d9a20c', '#8e5bc8', '#e0679a'];
const FULL_PULL = 420; // いっぱいに引いた長さ（机の目盛りで）
const MIN_PULL = 25;
const FALL_TICKS = 30; // 落ちていく動きの長さ
const OUT = 1e9; // 落ちていない人の「落ちた時刻」
export const AIM_MS = 15000; // 順番にはじく: 狙う時間
export const LAP_FULL = 2; // 順番にはじく: この周まで机は広いまま
export const LAP_END = 7; // 順番にはじく: この周に入ると机がなくなる
export const turnOf = (rules) => rules?.turn === 'on';

/* ---------- 動き（全員の端末と自動確認が使う。画面に依存しない） ---------- */

// 始めの並び。n 人を机のまん中のまわりに等しい間をあけて並べる。回ごとに1つずつずらす
export function startPos(n, rd = 0) {
  return Array.from({ length: n }, (_, p) => {
    const a = Math.PI / 2 + (2 * Math.PI * ((p + rd) % n)) / n; // ずらす前の席0 は下
    return { x: Math.round(CX + Math.cos(a) * 300), y: Math.round(CY + Math.sin(a) * 380), vx: 0, vy: 0, r: (((p * 7) % 5) - 2) / 20, w: 0, alive: true, out: -1, f: 0, lk: -100000 };
  });
}

// 時計 t の机の半分の幅と高さ
export function deskAt(t) {
  if (t <= SHRINK0) return [W / 2, H / 2];
  if (t >= SHRINK1) return [0, 0];
  const f = (SHRINK1 - t) / (SHRINK1 - SHRINK0);
  return [(W / 2) * f, (H / 2) * f];
}

// 順番にはじく: 周 lap の机の半分の幅と高さ
export function deskLap(lap) {
  if (lap < LAP_FULL) return [W / 2, H / 2];
  if (lap >= LAP_END) return [0, 0];
  const f = (LAP_END - lap) / (LAP_END - LAP_FULL + 1);
  return [(W / 2) * f, (H / 2) * f];
}
export const deskOf = (s) => (s.turn ? deskLap(s.lap) : deskAt(s.t));
const gone = (s) => (s.turn ? s.lap >= LAP_END : s.t >= SHRINK1); // 机がなくなった

// 机のふちより外の消しゴムを落とす
function dropOut(s, ev) {
  const [hx, hy] = deskOf(s);
  const all = gone(s);
  for (let p = 0; p < s.n; p++) {
    const e = s.e[p];
    if (e.alive && (all || Math.abs(e.x - CX) > hx || Math.abs(e.y - CY) > hy)) {
      e.alive = false;
      e.out = s.t;
      ev?.('fall', p);
    }
  }
}

// 順番にはじく: 番を次の人へ回す（回の最初の人の席をまたいだら周が進み、机が狭くなる）
function endTurn(s, ev) {
  s.roll = false;
  let q = s.cur;
  for (let i = 0; i < s.n; i++) {
    q = (q + 1) % s.n;
    if (q === s.st0) { s.lap += 1; break; }
    if (s.e[q].alive) break;
  }
  dropOut(s, ev);
  for (let i = 0; i < s.n; i++) {
    s.cur = (s.cur + 1) % s.n;
    if (s.e[s.cur].alive) break;
  }
}

export function clone(s) {
  return { ...s, e: s.e.map((e) => ({ ...e })), pend: s.pend.map((q) => ({ ...q })), pts: s.pts.slice(), gain: s.gain.slice(), place: s.place ? s.place.slice() : null };
}
export const aliveCount = (s) => s.e.reduce((c, e) => c + (e.alive ? 1 : 0), 0);

// 1目盛り進める（s を書き換える）。ev(種類, …) は画面の音と光に使う（局面の計算では渡さない）
function tick(s, ev) {
  if (s.pend.length) {
    const keep = [];
    for (const q of s.pend) {
      if (q.at > s.t) { keep.push(q); continue; }
      const e = s.e[q.p];
      if (e.alive) { e.vx = q.x; e.vy = q.y; ev?.('flick', q.p, s.t); }
    }
    s.pend = keep;
  }
  for (const e of s.e) {
    if (!e.alive) continue;
    if (e.vx !== 0 || e.vy !== 0) {
      e.x += e.vx;
      e.y += e.vy;
      const sp = Math.sqrt(e.vx * e.vx + e.vy * e.vy);
      if (sp <= DEC) { e.vx = 0; e.vy = 0; } else { const f = ((sp - DEC) / sp) * DAMP; e.vx *= f; e.vy *= f; }
    }
    if (e.w !== 0) { e.r += e.w; e.w = Math.abs(e.w) < 0.0005 ? 0 : e.w * SPIN_KEEP; }
  }
  const D2 = 4 * R * R;
  for (let i = 0; i < s.n; i++) {
    const a = s.e[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < s.n; j++) {
      const b = s.e[j];
      if (!b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= D2) continue;
      const d = Math.sqrt(d2);
      const nx = d > 0 ? dx / d : 1;
      const ny = d > 0 ? dy / d : 0;
      const push = (2 * R - d) / 2;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < 0) {
        // 画面の「だれに落とされたか」用: 相手へ向かう速さの大きい方がぶつけた人（ぶつかる前の速さで見る。局面には残さない）
        const ai = ev ? a.vx * nx + a.vy * ny : 0;
        const bj = ev ? -(b.vx * nx + b.vy * ny) : 0;
        const jn = (-(1 + BOUNCE) * vn) / 2;
        a.vx -= jn * nx; a.vy -= jn * ny;
        b.vx += jn * nx; b.vy += jn * ny;
        const vt = (b.vx - a.vx) * -ny + (b.vy - a.vy) * nx;
        a.w -= vt * SPIN;
        b.w -= vt * SPIN;
        ev?.('hit', (a.x + b.x) / 2, (a.y + b.y) / 2, -vn, ai >= bj ? i : j, ai >= bj ? j : i, s.t);
      }
    }
  }
  s.t += 1;
  dropOut(s, ev);
  // 順番にはじく: 全部止まったら番を回す
  if (s.turn && s.roll && s.e.every((e) => !e.alive || (e.vx === 0 && e.vy === 0))) endTurn(s, ev);
}

// 回の終わり: 残った順に点（自分より先に落ちた人の数）
function endRound(s) {
  const at = s.e.map((e) => (e.alive ? OUT : e.out));
  s.gain = at.map((v) => at.filter((u) => u < v).length);
  s.place = at.map((v) => 1 + at.filter((u) => u > v).length);
  s.pts = s.pts.map((v, p) => v + s.gain[p]);
  s.phase = 'show';
}

// 時計を T まで進める（s を書き換えて返す）。決着したらそこで止める
export function run(s, T, ev) {
  while (s.phase === 'play' && s.t < T && (!s.turn || s.roll)) {
    tick(s, ev);
    if (aliveCount(s) <= 1) endRound(s);
  }
  return s;
}

// ホストが次に時計を進める先: 2秒先までに決着すればその時刻、しなければ2秒先
const advMemo = new WeakMap();
export function advTarget(s) {
  if (advMemo.has(s)) return advMemo.get(s);
  const lim = s.t + HORIZON;
  const w = run(clone(s), lim);
  const T = w.phase === 'show' || (w.turn && !w.roll) ? w.t : lim; // 順番にはじく: 全部止まった目盛り
  advMemo.set(s, T);
  return T;
}

// この端末の時計（回ごと）。その回の始まりの局面を初めて見たときから数え、届いた局面より遅れていたら追いつかせる
export const clockSrc = { now: () => performance.now() };
const clock = { id: null, base: 0 };
export function nowTick(s) {
  if (s.phase !== 'play' || (s.turn && !s.roll)) return s.t; // 順番にはじく: 狙っている間は時計が止まっている
  const now = clockSrc.now();
  const id = `${s.seed}:${s.n}:${s.rd}${s.turn ? ':' + s.shot : ''}`;
  if (clock.id !== id) { clock.id = id; clock.base = now - s.t * TICK; }
  const t = Math.floor((now - clock.base) / TICK);
  if (t < s.t) { clock.base = now - s.t * TICK; return s.t; }
  return t;
}

const rngOf = (s, p, salt) => mulberry32((Math.imul(s.seed | 0, 2654435761) ^ Math.imul(p + 1, 40503) ^ Math.imul(s.e[p].f + 7, 9973) ^ Math.imul(s.rd + 3, 5381) ^ Math.imul(salt + 11, 97531)) >>> 0);

// 速さ (vx, vy) を上限の中の整数にする
export function toVel(vx, vy) {
  let x = Math.round(vx);
  let y = Math.round(vy);
  while (x * x + y * y > MAXV * MAXV) { x -= Math.sign(x); y -= Math.sign(y); }
  return [x, y];
}

// CPU のねらい（ホストだけが動かすので三角関数を使ってよい）。T はホストの画面の時計
export function cpuAim(s, p, T) {
  const w = run(clone(s), T);
  if (w.phase !== 'play' || !w.e[p].alive) return null;
  const rnd = rngOf(s, p, 2);
  const me = w.e[p];
  const [hx, hy] = w.turn ? deskLap(w.lap + 1) : deskAt(w.t + 50); // 順番にはじく: 次の周の机で見る
  const room = (e) => Math.min(hx - Math.abs(e.x - CX), hy - Math.abs(e.y - CY));
  const speedFor = (d) => Math.sqrt(2 * DEC * Math.max(0, d)) * 1.15;
  let ang;
  let sp;
  if (room(me) < 170 && rnd() < 0.85) {
    const tx = CX + (rnd() - 0.5) * 240;
    const ty = CY + (rnd() - 0.5) * 240;
    ang = Math.atan2(ty - me.y, tx - me.x);
    sp = speedFor(Math.hypot(tx - me.x, ty - me.y) * 0.8);
  } else {
    let best = -1;
    let bestV = -Infinity;
    w.e.forEach((o, q) => {
      if (q === p || !o.alive) return;
      const v = -room(o) - Math.hypot(o.x - me.x, o.y - me.y) * 0.4 + rnd() * 250;
      if (v > bestV) { bestV = v; best = q; }
    });
    if (best < 0) return null;
    const o = w.e[best];
    ang = Math.atan2(o.y - me.y, o.x - me.x);
    sp = speedFor(Math.hypot(o.x - me.x, o.y - me.y) + 300);
  }
  ang += (rnd() < 0.15 ? 1.2 : 0.32) * (rnd() * 2 - 1);
  sp = Math.min(MAXV, sp) * (0.8 + rnd() * 0.3);
  const v = toVel(Math.cos(ang) * sp, Math.sin(ang) * sp);
  return v[0] || v[1] ? v : null;
}

/* ---------- 画面 ---------- */

let ui = null;
// 確認の台本（tools/probes/）が、いま画面に出している消しゴムの位置を読む。ゲームでは使わない
// （29回目の演出: who＝いま出している「落とした！」・rep＝決着のスロー・aim＝ほかの人の狙いの矢印・tails＝いま尾を引いている席）
export const peekUi = () => (ui ? { t: ui.sim?.st.t ?? ui.cur.s.t, phase: ui.cur.s.phase, me: ui.me, e: (ui.sim?.st ?? ui.cur.s).e.map((e, p) => ({ x: Math.round(e.x + (ui.off[p]?.x ?? 0)), y: Math.round(e.y + (ui.off[p]?.y ?? 0)), alive: e.alive })), sent: ui.sent ? { n: ui.sent.n, tries: ui.sent.tries } : null, offMax: Math.max(0, ...Object.values(ui.off).map((o) => Math.hypot(o.x, o.y))),
  aimP: aimNow(ui.sim?.st ?? ui.cur.s), who: ui.who.map((w) => ({ p: w.p, by: w.by })), rep: ui.rep ? { from: ui.rep.from, to: ui.rep.to, frames: ui.rep.frames.length, done: ui.rep.done } : null, aim: ui.aimDrawn, tails: ui.tailsDrawn, hits: ui.hitBy.size, cpuPlan: ui.cpuAimPlan ? { key: ui.cpuAimPlan.key, p: ui.cpuAimPlan.p, fin: ui.cpuAimPlan.fin } : null } : null);

const FONT = '"Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// だれに落とされたか・決着のスロー用に、ぶつけた人とはじいた目盛りを覚える（局面には持たない。ファイルの先頭）
const rdKey = (p) => `${ui.cur.s.seed}:${ui.cur.s.rd}:${p}`;
function noteSim(kind, a, b, c, by, victim, t) {
  if (!ui) return;
  if (kind === 'hit' && c >= 2) ui.hitBy.set(rdKey(victim), { by, t });
  else if (kind === 'flick') ui.flickT.set(rdKey(a), b); // 同時のときだけ（順番にはじくは手を受け取ったときにすぐ動き出すので、ここを通らない）
}

function onEvent(kind, a, b, c, by, victim, t) {
  if (!ui) return;
  const now = performance.now();
  noteSim(kind, a, b, c, by, victim, t);
  if (kind === 'hit') {
    if (c < 4) return;
    ui.fx.push({ x: a, y: b, at: now, v: c });
    if (now - ui.lastHit > 70) { ui.lastHit = now; play('place'); }
  } else if (kind === 'fall') {
    const key = `${ui.cur.s.rd}:${a}`;
    if (!ui.fell.has(key)) { ui.fell.add(key); play('punch'); }
  }
}

// 届いた局面から、この端末の時計まで進めた局面（画面に出す）
function syncSim() {
  const s = ui.cur.s;
  if (s.phase !== 'play') { ui.sim = null; return; }
  const T = nowTick(s);
  if (ui.sim && ui.sim.base === s) { run(ui.sim.st, T, onEvent); return; }
  let old = null;
  if (ui.sim && ui.sim.st.rd === s.rd && ui.sim.st.seed === s.seed) { run(ui.sim.st, T, onEvent); old = ui.sim.st; }
  const st = run(clone(s), T, noteSim); // 届いた局面からの計算でも、ぶつけた人だけは覚える（音と光は出さない）
  for (let p = 0; p < s.n; p++) {
    const a = old?.e[p];
    const b = st.e[p];
    const o0 = ui.off[p] ?? { x: 0, y: 0 };
    if (a && a.alive && b.alive) {
      const dx = a.x + o0.x - b.x;
      const dy = a.y + o0.y - b.y;
      ui.off[p] = dx * dx + dy * dy > 500 * 500 ? { x: 0, y: 0 } : { x: dx, y: dy };
    } else ui.off[p] = { x: 0, y: 0 };
  }
  ui.sim = { base: s, st };
}

// 順番にはじく: いま狙っている人（転がっている間・順番でないときは null）
const aimNow = (st) => (st.turn && st.phase === 'play' && !st.roll ? st.cur : null);

// 画面に出す局面と、落ちていく動きに使う時計
function viewOf(now) {
  const s = ui.cur.s;
  if (s.phase === 'play' && ui.sim) return { st: ui.sim.st, t: ui.sim.st.t };
  return { st: s, t: s.t + (s.phase === 'show' ? Math.floor((now - ui.stateAt) / TICK) : 0) };
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawDesk(g, k) {
  const x0 = M * k;
  const y0 = M * k;
  g.fillStyle = '#c99556';
  g.fillRect(x0, y0, W * k, H * k);
  // 木目
  g.strokeStyle = 'rgba(120,72,30,.22)';
  g.lineWidth = Math.max(1, 3 * k);
  for (let i = 0; i < 9; i++) {
    const yy = y0 + (H * (i + 0.5) * k) / 9;
    g.beginPath();
    g.moveTo(x0, yy);
    g.bezierCurveTo(x0 + W * 0.3 * k, yy + (i % 2 ? 18 : -14) * k, x0 + W * 0.6 * k, yy + (i % 3 ? -16 : 20) * k, x0 + W * k, yy + (i % 2 ? -6 : 8) * k);
    g.stroke();
  }
  // 鉛筆のらくがき（星）
  g.strokeStyle = 'rgba(60,60,70,.18)';
  g.lineWidth = Math.max(1, 4 * k);
  g.beginPath();
  for (let i = 0; i <= 5; i++) {
    const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
    const px = x0 + (W - 150) * k + Math.cos(a) * 55 * k;
    const py = y0 + 140 * k + Math.sin(a) * 55 * k;
    if (i) g.lineTo(px, py); else g.moveTo(px, py);
  }
  g.stroke();
  g.strokeStyle = '#7a4e22';
  g.lineWidth = Math.max(2, 6 * k);
  g.strokeRect(x0, y0, W * k, H * k);
}

function drawEraser(g, k, x, y, r, col, { alpha = 1, sc = 1, mine = false, ring = null, gold = false, deny = false } = {}) {
  g.save();
  g.globalAlpha = alpha;
  g.translate((x + M) * k, (y + M) * k);
  if (ring !== null) {
    // はじけるまでの輪（順番にはじくでは、狙う残り時間の金色の輪）
    g.lineWidth = Math.max(2, 7 * k);
    g.strokeStyle = deny ? 'rgba(220,50,40,.9)' : 'rgba(255,255,255,.35)';
    g.beginPath(); g.arc(0, 0, (R + 16) * k, 0, Math.PI * 2); g.stroke();
    if (!deny) {
      g.strokeStyle = gold || ring >= 1 ? 'rgba(255,214,80,.95)' : 'rgba(255,255,255,.95)';
      g.beginPath(); g.arc(0, 0, (R + 16) * k, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, ring)); g.stroke();
    }
  }
  g.rotate(r);
  g.scale(sc, sc);
  const w = EW * k;
  const h = EH * k;
  g.fillStyle = 'rgba(0,0,0,.28)';
  roundRect(g, -w / 2 + 5 * k, -h / 2 + 7 * k, w, h, 13 * k);
  g.fill();
  g.fillStyle = '#f7f4ec';
  roundRect(g, -w / 2, -h / 2, w, h, 13 * k);
  g.fill();
  g.strokeStyle = '#cdc5b1';
  g.lineWidth = Math.max(1, 2 * k);
  g.stroke();
  // 紙のカバー
  g.fillStyle = col;
  g.fillRect(-w * 0.2, -h / 2, w * 0.6, h);
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.fillRect(-w * 0.2, -h * 0.1, w * 0.6, h * 0.2);
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.fillRect(-w * 0.2, -h / 2, Math.max(1, 2 * k), h);
  if (mine) {
    g.strokeStyle = '#ffd34d';
    g.lineWidth = Math.max(2, 6 * k);
    roundRect(g, -w / 2 - 4 * k, -h / 2 - 4 * k, w + 8 * k, h + 8 * k, 16 * k);
    g.stroke();
  }
  g.restore();
}

function bigText(g, k, text, y, { size = 110, fill = '#fff', edge = 'rgba(60,30,10,.85)', x = VW / 2, alpha = 1 } = {}) {
  g.save();
  g.globalAlpha = alpha;
  g.font = `bold ${Math.round(size * k)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = Math.max(3, 12 * k);
  g.strokeStyle = edge;
  g.fillStyle = fill;
  g.strokeText(text, x * k, (y + M) * k);
  g.fillText(text, x * k, (y + M) * k);
  g.restore();
}

// 狭くなった所（斜線と赤い点線）
function drawShrunk(g, k, hx, hy) {
  if (hx >= W / 2) return;
  g.save();
  g.beginPath();
  g.rect(M * k, M * k, W * k, H * k);
  g.rect((CX - hx + M) * k, (CY - hy + M) * k, 2 * hx * k, 2 * hy * k);
  g.fillStyle = 'rgba(30,18,10,.62)';
  g.fill('evenodd');
  g.clip('evenodd');
  g.strokeStyle = 'rgba(255,120,90,.25)';
  g.lineWidth = Math.max(1, 6 * k);
  for (let i = -VH; i < VW; i += 70) { g.beginPath(); g.moveTo(i * k, 0); g.lineTo((i + VH) * k, VH * k); g.stroke(); }
  g.restore();
  g.setLineDash([14 * k, 10 * k]);
  g.strokeStyle = '#ff4a3a';
  g.lineWidth = Math.max(2, 6 * k);
  g.strokeRect((CX - hx + M) * k, (CY - hy + M) * k, 2 * hx * k, 2 * hy * k);
  g.setLineDash([]);
}

// 名前（自分は「あなた」）
const nameOfSeat = (p, len = 6) => (p === ui.me ? 'あなた' : [...String(ui.cur.o.names?.[p] ?? '')].slice(0, len).join('')); // 絵文字を途中で割らない

function drawNames(g, k, order, at) {
  g.font = `bold ${Math.round(30 * k)}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (const p of order) {
    const q = at(p);
    if (!q) continue;
    const name = nameOfSeat(p);
    g.lineWidth = Math.max(2, 6 * k);
    g.strokeStyle = 'rgba(40,25,10,.8)';
    g.fillStyle = p === ui.me ? '#ffd34d' : '#fff';
    const low = q[1] + EH / 2 + 18 + 36 > H + M, y = q[1] + M + (low ? -EH / 2 - 18 - 30 : EH / 2 + 18); // 机の下のふちでは、字が切れるので消しゴムの上に出す（2027-01-01）
    g.strokeText(name, (q[0] + M) * k, y * k);
    g.fillText(name, (q[0] + M) * k, y * k);
  }
  g.textBaseline = 'alphabetic';
}

// 矢印（自分が引っぱっている向き・ほかの人が狙っている向き）。(vx, vy) は1目盛りの速さ
function drawArrow(g, k, x, y, vx, vy, col, { alpha = 1, dashed = false } = {}) {
  const sp = Math.hypot(vx, vy);
  if (sp < 0.5) return;
  const str = Math.min(1, sp / MAXV);
  const len = 70 + str * 280;
  const ux = vx / sp;
  const uy = vy / sp;
  const ax = x + ux * len;
  const ay = y + uy * len;
  g.save();
  g.globalAlpha = alpha;
  g.strokeStyle = col;
  g.fillStyle = col;
  g.lineWidth = Math.max(3, (8 + str * 10) * k);
  if (dashed) g.setLineDash([12 * k, 10 * k]);
  g.beginPath(); g.moveTo((x + ux * (R + 10) + M) * k, (y + uy * (R + 10) + M) * k); g.lineTo((ax + M) * k, (ay + M) * k); g.stroke();
  g.setLineDash([]);
  const hw = 26;
  g.beginPath();
  g.moveTo((ax + ux * hw * 1.4 + M) * k, (ay + uy * hw * 1.4 + M) * k);
  g.lineTo((ax - uy * hw + M) * k, (ay + ux * hw + M) * k);
  g.lineTo((ax + uy * hw + M) * k, (ay - ux * hw + M) * k);
  g.closePath();
  g.fill();
  g.restore();
}

// 描いた位置を覚える（尾と決着のスロー。遊んでいる間だけ）
function track(now, st, posOf) {
  if (st.phase !== 'play') return;
  const [hx, hy] = deskOf(st);
  ui.track.push({ now, sd: st.seed, rd: st.rd, t: st.t, d: [hx, hy], p: st.e.map((e, p) => (e.alive ? [...posOf(p), e.r] : null)), v: st.e.map((e) => (e.alive ? Math.hypot(e.vx, e.vy) : 0)) });
  while (ui.track.length && now - ui.track[0].now > TRACK_MS) ui.track.shift();
}

// 尾: 速く動いている間、直近 0.2秒に描いた位置を持ち主の色でつなぐ（ファイルの先頭）
function drawTails(g, k, now, st) {
  ui.tailsDrawn = [];
  if (st.phase !== 'play') return;
  const fr = ui.track.filter((f) => now - f.now <= TAIL_MS && f.sd === st.seed && f.rd === st.rd);
  for (let p = 0; p < st.n; p++) {
    const e = st.e[p];
    const sp = e.alive ? Math.hypot(e.vx, e.vy) : 0;
    if (sp <= TAIL_V) continue;
    const pts = fr.filter((f) => f.p[p]).map((f) => ({ x: f.p[p][0], y: f.p[p][1], u: 1 - (now - f.now) / TAIL_MS }));
    if (pts.length < 2) continue;
    ui.tailsDrawn.push(p);
    const a = Math.min(1, (sp - TAIL_V) / 10) * 0.6;
    g.save();
    g.strokeStyle = COLORS[p % COLORS.length];
    g.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const u = pts[i].u;
      g.globalAlpha = a * u;
      g.lineWidth = Math.max(1, (8 + 26 * u) * k);
      g.beginPath(); g.moveTo((pts[i - 1].x + M) * k, (pts[i - 1].y + M) * k); g.lineTo((pts[i].x + M) * k, (pts[i].y + M) * k); g.stroke();
    }
    g.restore();
  }
}

// だれに落とされたか: 落ちたのを見たら1回だけ、ぶつけた人から落ちた所へ点線（ファイルの先頭）。いま出している中でいちばん新しいものを返す
function drawWho(g, k, now, st, posOf) {
  if (st.phase === 'play') {
    for (let p = 0; p < st.n; p++) {
      const e = st.e[p];
      const key = `${st.seed}:${st.rd}:${p}`;
      if (e.alive || e.out < 0 || ui.told.has(key)) continue;
      ui.told.add(key);
      const h = ui.hitBy.get(key);
      if (h && h.by !== p && e.out - h.t <= WHO_WIN) ui.who.push({ p, by: h.by, at: now, x: clamp(e.x, 0, W), y: clamp(e.y, 0, H) });
    }
  }
  ui.who = ui.who.filter((w) => now - w.at < WHO_MS && st.phase === 'play');
  for (const w of ui.who) {
    const b = st.e[w.by];
    const [bx, by] = b.alive ? posOf(w.by) : [b.x, b.y];
    g.save();
    g.globalAlpha = Math.min(1, (WHO_MS - (now - w.at)) / 250);
    g.setLineDash([16 * k, 12 * k]);
    g.strokeStyle = COLORS[w.by % COLORS.length];
    g.lineWidth = Math.max(2, 7 * k);
    g.lineCap = 'round';
    g.beginPath(); g.moveTo((bx + M) * k, (by + M) * k); g.lineTo((w.x + M) * k, (w.y + M) * k); g.stroke();
    g.restore();
  }
  return ui.who.length ? ui.who[ui.who.length - 1] : null;
}

// 順番にはじく: ほかの人が狙っている矢印（ファイルの先頭）
function drawOthersAim(g, k, now, s, st, posOf, aim) {
  ui.aimDrawn = null;
  if (aim === null || aim === ui.me || !st.e[aim]?.alive) { ui.aimShow = null; return; }
  let v = null;
  if (ui.cur.o.cpu?.[aim]) {
    // CPU: ホストと同じ計算で、はじく向きと強さ・はじくまでの時間を出し、番が来てからそこへ寄せていく
    if (ui.cpuAimPlan?.key !== ui.aimKey) ui.cpuAimPlan = { key: ui.aimKey, p: aim, fin: cpuAim(st, aim, st.t), delay: game.cpuDelay(st, aim) }; // 届いた局面はまだ転がっている途中のことがあるので、画面で止まった局面で計算する（ホストも止まった局面で計算する）
    const c = ui.cpuAimPlan;
    if (!c.fin) return;
    const u = Math.min(1, (now - ui.aimAt) / Math.max(300, c.delay));
    const e = 1 - (1 - Math.min(1, u / 0.8)) ** 3;
    const ang = Math.atan2(c.fin[1], c.fin[0]) - 1.0 * (1 - e) + 0.06 * Math.sin(now / 170) * (1 - u);
    const sp = Math.hypot(c.fin[0], c.fin[1]) * (0.25 + 0.75 * e);
    v = [Math.cos(ang) * sp, Math.sin(ang) * sp];
  } else {
    const a = ui.aimSeen?.[aim];
    if (!a || a.sh !== st.shot || a.rd !== st.rd || a.sd !== s.seed || !a.v || now - a.at > 1500) { ui.aimShow = null; return; }
    const cur = ui.aimShow ?? a.v.slice();
    cur[0] += (a.v[0] - cur[0]) * 0.25;
    cur[1] += (a.v[1] - cur[1]) * 0.25;
    ui.aimShow = cur;
    v = cur;
  }
  const [x, y] = posOf(aim);
  drawArrow(g, k, x, y, v[0], v[1], COLORS[aim % COLORS.length], { alpha: 0.55 });
  ui.aimDrawn = { p: aim, v: [Math.round(v[0]), Math.round(v[1])] };
}

// 順番にはじく: 自分が引っぱっている矢印を、ほかの人の画面へ送る（0.2秒おき・変わったときだけ。ファイルの先頭）
function sendAim(now) {
  const s = ui.cur.s;
  const st = ui.sim?.st ?? s;
  if (!s.turn || ui.me === null || !ui.cur.o.stream || aimNow(st) !== ui.me) { ui.aimSent = null; return; }
  const pv = pullVec();
  const v = pv ? toVel(pv.vx, pv.vy) : null;
  const val = v && (v[0] || v[1]) ? v : null;
  const key = `${st.shot}:${val ? val.join(',') : '-'}`;
  // 同じ狙いでも AIM_KEEP_MS ごとに送り直す（受け手は 1.5秒届かなければ矢印を消すので、引いたまま止めていると消えた。2026-12-15 の Codex の点検）
  if ((ui.aimSent?.key === key && now - ui.aimSent.at < AIM_KEEP_MS) || (ui.aimSent && now - ui.aimSent.at < AIM_SEND_MS)) return;
  if (!ui.aimSent && !val) return; // まだ引いていない
  ui.aimSent = { key, at: now };
  ui.cur.o.stream({ a: val, sh: st.shot, rd: st.rd, sd: s.seed });
}

// 決着のスロー: 流し直す目盛りと、描いた位置を決める（ファイルの先頭）。流さないときは null
function planReplay(now, s) {
  if (reduced() || !s.place) return null;
  const outs = s.e.map((e) => e.out).filter((v) => v >= 0);
  if (!outs.length) return null;
  const fallT = Math.max(...outs);
  const victims = s.e.map((e, p) => (e.out === fallT ? p : -1)).filter((p) => p >= 0);
  const h = ui.hitBy.get(`${s.seed}:${s.rd}:${victims[0]}`);
  const by = h && fallT - h.t <= WHO_WIN ? h.by : null;
  let from = fallT - REP_BEFORE;
  const fl = by === null ? undefined : ui.flickT.get(`${s.seed}:${s.rd}:${by}`);
  if (fl !== undefined && fl - 3 > from && fl < fallT) from = fl - 3;
  const byT = new Map();
  for (const f of ui.track) if (f.sd === s.seed && f.rd === s.rd && f.t <= fallT && f.t >= fallT - REP_BEFORE - 1) byT.set(f.t, f);
  if (s.turn) {
    // 順番にはじく: はじく前の、全部止まっていた最後の目盛りから
    let rest = -1;
    for (const [t, f] of byT) if (t < fallT && f.v.every((v) => v === 0)) rest = Math.max(rest, t);
    if (rest > from) from = rest;
  }
  const frames = [...byT.keys()].filter((t) => t >= from).sort((a, b) => a - b).map((t) => byT.get(t));
  if (frames.length < 4) return null;
  // 動いた消しゴム（通り道を描く）。動きの無い決着（机が狭くなって落ちた）は流さない
  const moved = [];
  for (let p = 0; p < s.n; p++) {
    const pts = frames.map((f) => f.p[p]).filter(Boolean);
    if (pts.length >= 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) > 30) moved.push(p);
  }
  if (!moved.length) return null;
  return { at: now, from: frames[0].t, to: fallT + REP_AFTER, fallT, frames, moved, by, skip: false, done: false };
}

// 決着のスローを描く。描いたら true（まだ流さない間・流さない決着は false）
function drawReplay(g, k, now, s) {
  const key = `${s.seed}:${s.rd}`;
  if (ui.repKey !== key) { ui.repKey = key; ui.rep = planReplay(now, s); }
  const r = ui.rep;
  if (!r) return false;
  const el = now - r.at;
  if (el < REP_WAIT && !r.skip) return false; // まず落ちていく動きをそのまま見せる
  const pt = r.skip ? Infinity : el - REP_WAIT - REP_DIM;
  const tau = Math.min(r.to, r.from + Math.max(0, Math.floor(pt / REP_PER)));
  const dim = r.skip ? 1 : Math.min(1, (el - REP_WAIT) / REP_DIM);
  let fr = r.frames[0];
  for (const f of r.frames) if (f.t <= tau) fr = f;
  g.fillStyle = '#3a332d';
  g.fillRect(0, 0, VW * k, VH * k);
  drawDesk(g, k);
  drawShrunk(g, k, fr.d[0], fr.d[1]);
  g.fillStyle = `rgba(20,12,6,${0.4 * dim})`;
  g.fillRect(0, 0, VW * k, VH * k);
  // 通り道（落ちた消しゴムは落ちた所まで）
  for (const p of r.moved) {
    g.save();
    g.strokeStyle = COLORS[p % COLORS.length];
    g.globalAlpha = 0.6 * dim;
    g.lineWidth = Math.max(2, 12 * k);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    let n = 0;
    for (const f of r.frames) {
      if (f.t > tau || !f.p[p]) continue;
      if (n++) g.lineTo((f.p[p][0] + M) * k, (f.p[p][1] + M) * k); else g.moveTo((f.p[p][0] + M) * k, (f.p[p][1] + M) * k);
    }
    const e = s.e[p];
    if (n && !e.alive && e.out <= tau) g.lineTo((e.x + M) * k, (e.y + M) * k);
    g.stroke();
    g.restore();
  }
  // 落ちていくもの → 机の上のもの（自分を最後）
  for (let p = 0; p < s.n; p++) {
    const e = s.e[p];
    if (e.alive || e.out < r.from || e.out > tau || tau - e.out > FALL_TICKS) continue;
    const age = tau - e.out;
    const u = age / FALL_TICKS;
    drawEraser(g, k, e.x + e.vx * age * 0.5, e.y + e.vy * age * 0.5, e.r + u * 1.5, COLORS[p % COLORS.length], { alpha: 1 - u, sc: 1 - u * 0.55 });
  }
  const order = [...Array(s.n).keys()].filter((p) => p !== ui.me).concat(ui.me !== null ? [ui.me] : []);
  const at = (p) => (fr.p[p] && !(s.e[p].out >= 0 && s.e[p].out <= tau) ? fr.p[p] : null);
  for (const p of order) { const q = at(p); if (q) drawEraser(g, k, q[0], q[1], q[2], COLORS[p % COLORS.length], { mine: p === ui.me }); }
  drawNames(g, k, order, at);
  bigText(g, k, '0.5倍', 70, { size: 44, x: VW - 150, alpha: dim });
  const left = (r.to - r.from) * REP_PER - pt;
  if (left > 0) return true;
  r.done = true;
  const u = r.skip ? 1 : Math.min(1, -left / 300);
  // 決めた人（最後に落ちた人へ最後にぶつけた人）を金の輪で囲む。決めた人が分からない（自分で落ちた・机が狭くなって落ちた）ときは残った人
  //   （2026-12-15 の Codex の点検のあと本人が推奨を承認。rules は「決めた人を金の輪で囲む」で、前は残った人を囲んでいた）
  const ringed = (p) => (r.by !== null && at(r.by) ? p === r.by : s.place[p] === 1);
  for (const p of order) {
    const q = at(p);
    if (!q || !ringed(p)) continue;
    g.save();
    g.globalAlpha = u;
    g.strokeStyle = '#ffd34d';
    g.lineWidth = Math.max(2, 8 * k);
    g.beginPath(); g.arc((q[0] + M) * k, (q[1] + M) * k, (R + 26 + (1 - u) * 40) * k, 0, Math.PI * 2); g.stroke();
    g.restore();
  }
  drawResult(g, k, s, at, u);
  return true;
}

// 回の終わりの大きな字（残った消しゴムに重ねないよう、残った消しゴムが机の上の方にいれば下の方に、ほかは上の方に出す）。at(席) は描いている位置
function drawResult(g, k, s, at, alpha = 1) {
  const top = s.place.map((v, p) => (v === 1 ? p : -1)).filter((p) => p >= 0);
  const who = top.length > 1 ? '' : top[0] === ui.me ? 'あなた' : String(ui.cur.o.names?.[top[0]] ?? '');
  const high = top.some((p) => (at(p)?.[1] ?? H) < H * 0.42);
  bigText(g, k, top.length > 1 ? '同時に落ちた！' : `${who}が残った！`, high ? H - 200 : 200, { size: [...who].length > 6 ? 70 : 96, fill: top.includes(ui.me) ? '#ffe066' : '#fff', alpha });
}

// いま引っぱっている向きと強さ（机の目盛りの速さ）。引いていなければ null
function pullVec() {
  const d = ui.drag;
  if (!d) return null;
  const rect = ui.canvas.getBoundingClientRect();
  const f = VW / (rect.width || 1);
  const dx = (d.x - d.x0) * f;
  const dy = (d.y - d.y0) * f;
  const len = Math.hypot(dx, dy);
  if (len < MIN_PULL) return null;
  const str = Math.min(1, len / FULL_PULL);
  return { vx: (-dx / len) * MAXV * str, vy: (-dy / len) * MAXV * str, str };
}

function draw(now) {
  const g = ui.ctx;
  const k = ui.scale / VW;
  const s = ui.cur.s;
  const { st, t } = viewOf(now);
  const dt = Math.min(100, now - ui.last);
  ui.last = now;
  const fade = Math.exp(-dt / 110);
  for (const o of Object.values(ui.off)) { o.x *= fade; o.y *= fade; }
  const me = ui.me;
  const posOf = (p) => [st.e[p].x + (ui.off[p]?.x ?? 0), st.e[p].y + (ui.off[p]?.y ?? 0)];
  track(now, st, posOf); // 尾と決着のスローのために、描いた位置を覚える
  if (s.phase === 'show' && drawReplay(g, k, now, s)) return; // 決着のスロー（ファイルの先頭）
  g.fillStyle = '#3a332d';
  g.fillRect(0, 0, VW * k, VH * k);
  drawDesk(g, k);
  // 狭くなった所
  const [hx, hy] = st.phase === 'ready' ? deskAt(0) : deskOf(st);
  // 順番にはじく: 周が進んで机が狭くなった瞬間（画面で進めた局面で見る）
  if (st.turn && st.phase === 'play') {
    const lk = `${st.rd}:${st.lap}`;
    if (ui.lapKey !== lk) { if (ui.lapKey && st.lap >= LAP_FULL) ui.shrinkAt = now; ui.lapKey = lk; }
  }
  drawShrunk(g, k, hx, hy);
  // ぶつかった所の光
  ui.fx = ui.fx.filter((f) => now - f.at < 220);
  for (const f of ui.fx) {
    const u = (now - f.at) / 220;
    g.strokeStyle = `rgba(255,240,170,${(1 - u) * 0.9})`;
    g.lineWidth = Math.max(1, 5 * k);
    g.beginPath(); g.arc((f.x + M) * k, (f.y + M) * k, (20 + Math.min(40, f.v * 2) * u) * k, 0, Math.PI * 2); g.stroke();
  }
  drawTails(g, k, now, st); // 持ち主の色の尾（ファイルの先頭）
  // 消しゴム: 落ちていくもの → 机の上のもの（自分を最後）
  for (let p = 0; p < st.n; p++) {
    const e = st.e[p];
    if (e.alive || e.out < 0) continue;
    let age = t - e.out;
    if (st.turn) {
      // 順番にはじく: 全部止まると時計も止まるので、落ちていく動きだけは本物の時間で進める（止めると次の人がはじくまでふちに残る）
      const fk = `${st.rd}:${p}`;
      if (!ui.fallAt.has(fk)) ui.fallAt.set(fk, now - Math.max(0, age) * TICK);
      age = (now - ui.fallAt.get(fk)) / TICK;
    }
    if (age > FALL_TICKS || age < 0) continue;
    const u = age / FALL_TICKS;
    drawEraser(g, k, e.x + e.vx * age * 0.5, e.y + e.vy * age * 0.5, e.r + u * 1.5, COLORS[p % COLORS.length], { alpha: 1 - u, sc: 1 - u * 0.55 });
  }
  const order = [...Array(st.n).keys()].filter((p) => p !== me).concat(me !== null ? [me] : []);
  const T = s.phase === 'play' ? nowTick(s) : 0;
  const aim = aimNow(st); // 順番にはじく: いま狙っている人（転がっている間は null）
  if (aim !== null) {
    const ak = `${st.rd}:${st.shot}:${st.cur}:${st.lap}`; // 飛ばしが1周しても周が進むので、同じ鍵にならない
    if (ui.aimKey !== ak) { ui.aimKey = ak; ui.aimAt = now; }
  }
  for (const p of order) {
    const e = st.e[p];
    if (!e.alive) continue;
    const [x, y] = posOf(p);
    const mine = p === me;
    const deny = mine && now - ui.deny < 260;
    let ring = null;
    let gold = false;
    if (s.turn) {
      // 狙っている人のまわりに、残りの時間の金色の輪
      if (p === aim) { ring = Math.max(0, 1 - (now - ui.aimAt) / AIM_MS); gold = true; }
      else if (deny) ring = 0;
    } else if (mine && s.phase === 'play') ring = (T - s.e[p].lk) / CD;
    drawEraser(g, k, x, y, e.r, COLORS[p % COLORS.length], { mine, ring, gold, deny });
  }
  // 名前
  drawNames(g, k, order, (p) => (st.e[p].alive ? posOf(p) : null));
  // 引っぱっている矢印
  const pv = me !== null && s.phase === 'play' && st.e[me]?.alive ? pullVec() : null;
  if (pv) {
    const [x, y] = posOf(me);
    const ready = s.turn ? aim === me : T >= s.e[me].lk + CD;
    drawArrow(g, k, x, y, pv.vx, pv.vy, ready ? COLORS[me % COLORS.length] : 'rgba(200,200,200,.8)', { dashed: !ready });
  }
  drawOthersAim(g, k, now, s, st, posOf, aim); // 順番にはじく: ほかの人が狙っている矢印（ファイルの先頭）
  const who = drawWho(g, k, now, st, posOf); // だれに落とされたかの点線（字は下）
  // 字
  let busy = false; // 机の上の方に、ほかの大きな字が出ているか
  if (s.phase === 'ready') {
    bigText(g, k, `${s.rd + 1}回戦`, H / 2 - 60, { size: 130 });
    bigText(g, k, s.rounds > 1 ? `（全${s.rounds}回）` : '1回勝負', H / 2 + 60, { size: 56 });
  } else if (s.phase === 'play' && s.turn) {
    if (now - ui.shrinkAt < 1600) { bigText(g, k, '机がせまくなる！', 120, { size: 74, fill: '#ff8a7a' }); busy = true; }
    else if (aim !== null && aim === me && now - ui.aimAt < 1200) { bigText(g, k, 'あなたの番！', 120, { size: 96, fill: '#ffe066' }); busy = true; }
  } else if (s.phase === 'play') {
    if (st.t < 45) bigText(g, k, 'はじけ！', H / 2, { size: 140, fill: '#ffe066' });
    else if (st.t >= SHRINK0 && st.t < SHRINK0 + 90) { bigText(g, k, '机がせまくなる！', 120, { size: 74, fill: '#ff8a7a' }); busy = true; }
  } else if (s.phase === 'show' && s.place && !ui.rep) {
    drawResult(g, k, s, (p) => (st.e[p].alive ? posOf(p) : null)); // 決着のスローを流すときは、流し終わってから出す（drawReplay）
  }
  if (who) {
    const name = nameOfSeat(who.by, 8);
    // 落ちた所が机の上の方なら字は下の方に（点線と重ねない）。上の方にほかの大きな字が出ていれば1段下に
    bigText(g, k, `${name}が落とした！`, who.y < H * 0.4 ? H - 150 : busy ? 230 : 120, { size: [...name].length > 6 ? 54 : 64, fill: who.by === me ? '#ffe066' : '#fff', alpha: Math.min(1, (WHO_MS - (now - who.at)) / 250) });
  }
  g.textBaseline = 'alphabetic';
}

// 札の下の行（机の上・落ちた・順位）。描き替えごとに、変わったときだけ書き換える
function chipExtras(now) {
  const s = ui.cur.s;
  const { st } = viewOf(now);
  const kids = ui.chips.children;
  for (let p = 0; p < s.n; p++) {
    const x = kids[p]?.querySelector('.pt-extra');
    if (!x) continue;
    const text = s.phase === 'show' && s.place ? `${s.place[p]}位` :s.phase === 'play' && !st.e[p].alive ? '💥落ちた' : '';
    if (x.textContent !== text) x.textContent = text;
  }
}

function resend(now) {
  const sent = ui.sent;
  if (!sent || ui.me === null) return;
  const s = ui.cur.s;
  if (s.phase !== 'play' || s.rd !== sent.rd || s.seed !== sent.seed) { ui.sent = null; return; }
  // 自分の一覧には送った時に手が入るので、局面に入っている間は待つ。ホストの一覧に合わせて手が消えたら（ホストに届いていなかったら）送り直す
  //   （2026-12-15 の Codex の点検。前は局面に入った時点で覚えを捨てていて、届かなかった手を送り直せなかった）
  if (s.e[ui.me].f > sent.n) { sent.at = now; return; } // 消えてから 0.5秒待つ（その間にホストが足し直した一覧が届けば送らない）
  if (s.e[ui.me].f < sent.n) { ui.sent = null; return; }
  if (now - sent.at >= 500 && sent.tries < 5) {
    sent.at = now;
    sent.tries += 1;
    ui.cur.o.onMove({ t: 'f', rd: sent.rd, n: sent.n, k: sent.k, x: sent.x, y: sent.y, ...(sent.q !== undefined ? { q: sent.q } : {}) });
  }
}

function frame(now) {
  syncSim();
  draw(now);
  chipExtras(now);
  resend(now);
  sendAim(now);
  // 順番にはじく: 自分の画面では止まって番が来たのに、ホストの「止まった」がまだ届いていない間にはじいた分は、届いてから送る（3秒まで）
  if (ui.want) {
    if (now - ui.want.at > 3000) ui.want = null;
    else if (game.canAct(ui.cur.s, ui.me)) { const w = ui.want; ui.want = null; sendFlick(w.x, w.y); }
  }
}

function sendFlick(x, y) {
  const s = ui.cur.s;
  const mv = { t: 'f', rd: s.rd, n: s.e[ui.me].f, k: s.turn ? s.t : nowTick(s), x, y, ...(s.turn ? { q: s.k } : {}) };
  ui.sent = { ...mv, at: performance.now(), tries: 0, rd: s.rd, seed: s.seed };
  ui.cur.o.onMove(mv);
}

function loop() {
  const me = ui;
  const step = (now) => {
    if (ui !== me || !me.canvas.isConnected) return;
    frame(now);
    if (ui.cur.s.phase !== 'end') requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function fire() {
  const s = ui.cur.s;
  const o = ui.cur.o;
  const me = ui.me;
  const pv = pullVec();
  if (me === null || !pv || s.phase !== 'play' || !ui.sim?.st.e[me].alive || !s.e[me].alive) return;
  if (s.turn) {
    if (aimNow(ui.sim.st) !== me) { ui.deny = performance.now(); return; }
    const [x, y] = toVel(pv.vx, pv.vy);
    if (!x && !y) return;
    play('flip');
    if (game.canAct(s, me)) sendFlick(x, y);
    else ui.want = { x, y, at: performance.now() };
    return;
  }
  const T = nowTick(s);
  if (T < s.e[me].lk + CD) { ui.deny = performance.now(); return; }
  const [x, y] = toVel(pv.vx, pv.vy);
  if (!x && !y) return;
  const mv = { t: 'f', rd: s.rd, n: s.e[me].f, k: T, x, y };
  ui.sent = { ...mv, at: performance.now(), tries: 0, rd: s.rd, seed: s.seed };
  play('flip');
  o.onMove(mv);
}

function noteText(s, me) {
  if (me === null) return '観戦中';
  if (s.phase === 'play' && !s.e[me].alive) return 'この回は落ちました。次の回を待っています'; // 案内より先に（順番にはじくは1周目が長く、その間に落ちることがある）
  if (s.turn && s.rd === 0 && (s.phase === 'ready' || (s.phase === 'play' && s.lap === 0))) return '1人ずつ順番です。自分の番に、どこでも引っぱって離すと金色の消しゴムがはじけます';
  if (s.rd === 0 && (s.phase === 'ready' || (s.phase === 'play' && s.t < 400))) return 'どこでも引っぱって離すと、金色の消しゴムがはじけます';
  return '';
}

const game = {
  id: 'keshigomu',
  name: '消しゴム落とし',
  icon: '🏫',
  desc: '机の上の消しゴムを指ではじいて、ほかの人の消しゴムを落とす。全員同時に',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 6,
  settings: [
    { key: 'rounds', label: '何回戦', desc: '回ごとに、机に残った順で点（あとまで残るほど多い）。合計で勝負', def: ROUNDS, choices: ROUND_CHOICES },
    { key: 'turn', label: '順番にはじく', desc: 'ありなら、1人ずつ順番に1回はじき、全部止まってから次の人（狙う時間は15秒）。机は時間でなく、3周目から1周ごとに狭くなる', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const s = { n, seed, rounds: roundsOf(rules), rd: 0, phase: 'ready', t: 0, k: 0, e: startPos(n, 0), pend: [], pts: Array(n).fill(0), gain: Array(n).fill(0), place: null };
    if (turnOf(rules)) Object.assign(s, { turn: true, cur: 0, st0: 0, lap: 0, roll: false, shot: 0 }); // なしでは局面の形を前と同じにする
    return s;
  },

  turn(s) { return aimNow(s); }, // 順番にはじく の狙う番だけ（同時のときはいつも null）
  turnHead(s) { return `${s.rounds > 1 ? `${s.rd + 1}回戦 / ${s.rounds}` : '1回勝負'}・${s.lap + 1}周目`; },
  canAct(s, p) { return s.phase === 'play' && !!s.e[p]?.alive && (!s.turn || aimNow(s) === p); },
  result(s) {
    if (s.phase !== 'end') return null;
    const best = Math.max(...s.pts);
    const ranking = s.pts.map((_, p) => p).sort((a, b) => s.pts[b] - s.pts[a] || a - b);
    return { winners: ranking.filter((p) => s.pts[p] === best), ranking, pts: s.pts.slice() };
  },
  sound(a, b, m, me) {
    if (b.phase === 'show' && a.phase === 'play') return me >= 0 && b.place?.[me] === 1 ? 'goal' : null;
    if (me >= 0 && aimNow(b) === me && aimNow(a) !== me) return 'turn'; // 順番にはじく: 自分の番が来た（同時のときは aimNow がいつも null）
    return null; // はじいた・ぶつかった・落ちたは画面の計算で鳴らす（onEvent）
  },
  resultText(res, me, pn) {
    const w = res.winners;
    const pt = res.pts[w[0]];
    if (w.length === 1) return w[0] === me ? `あなたの勝ち！🎉（${pt}点）` : `${pn(w[0])}の勝ち！（${pt}点）`;
    return `${w.includes(me) ? 'あなたと' + w.filter((p) => p !== me).map(pn).join('・') : w.map(pn).join('・')}が${pt}点で並んで勝ち！`;
  },
  phaseText(s) {
    const head = s.rounds > 1 ? `${s.rd + 1}回戦 / ${s.rounds}` : '1回勝負';
    if (s.phase === 'ready') return `${head}　まもなく始まります…`;
    if (s.phase === 'play') return `${head}　のこり${aliveCount(s)}人`;
    if (s.phase === 'show') return `${head}　おわり`;
    return head;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'r' + s.rd, ms: READY_MS, move: { t: 'go', rd: s.rd } };
    if (s.phase === 'show') return { key: 'n' + s.rd, ms: NEXT_MS, move: { t: 'next', rd: s.rd } };
    if (s.phase !== 'play') return null;
    if (s.turn && !s.roll) return { key: 'w' + s.k, ms: AIM_MS, move: { t: 'skip', k: s.k } }; // 順番にはじく: 狙う時間が過ぎたら飛ばす
    const to = advTarget(s);
    return { key: 'a' + s.k, ms: Math.max(0, (to - nowTick(s)) * TICK), move: { t: 'adv', to } };
  },

  apply(s0, m) {
    if (!m || typeof m !== 'object') return null;
    if (m.p === -1) {
      if (m.t === 'go') {
        if (s0.phase !== 'ready' || m.rd !== s0.rd) return null;
        const s = clone(s0);
        s.phase = 'play';
        s.t = 0;
        s.k += 1;
        if (s.turn) { s.cur = s.rd % s.n; s.st0 = s.cur; } // 回の最初にはじく人は回ごとに1つずらす
        return s;
      }
      if (m.t === 'next') {
        if (s0.phase !== 'show' || m.rd !== s0.rd) return null;
        const s = clone(s0);
        s.k += 1;
        if (s.rd + 1 >= s.rounds) { s.phase = 'end'; return s; }
        s.rd += 1;
        s.phase = 'ready';
        s.t = 0;
        s.e = startPos(s.n, s.rd);
        s.pend = [];
        s.gain = Array(s.n).fill(0);
        s.place = null;
        if (s.turn) { s.lap = 0; s.roll = false; s.shot = 0; }
        return s;
      }
      if (m.t === 'adv') {
        if (s0.phase !== 'play' || !Number.isInteger(m.to) || m.to <= s0.t || m.to > s0.t + HORIZON) return null;
        if (s0.turn && !s0.roll) return null; // 順番にはじく: 狙っている間は時計が止まっている
        const s = run(clone(s0), m.to);
        s.k += 1;
        return s;
      }
      if (m.t === 'skip') {
        // 順番にはじく: 狙う時間が過ぎた番を飛ばす（その番の局面の k と同じときだけ）
        if (!s0.turn || s0.phase !== 'play' || s0.roll || m.k !== s0.k) return null;
        const s = clone(s0);
        endTurn(s);
        if (aliveCount(s) <= 1) endRound(s);
        s.k += 1;
        return s;
      }
      return null;
    }
    if (m.t !== 'f' || s0.phase !== 'play') return null;
    const p = m.p;
    if (!Number.isInteger(p) || p < 0 || p >= s0.n) return null;
    const e = s0.e[p];
    if (!e.alive || m.n !== e.f) return null;
    // 前の回の手が遅れて届いても、次の回では効かせない（rd。2026-12-15 の Codex の点検。前の版の rd の無い手は通す）
    if (m.rd !== undefined && m.rd !== s0.rd) return null;
    if (![m.k, m.x, m.y].every(Number.isInteger) || (m.x === 0 && m.y === 0) || m.x * m.x + m.y * m.y > MAXV * MAXV) return null;
    if (s0.turn) {
      // 順番にはじく: 狙っている番の人だけ。止まっている机で、すぐ動き出す
      if (s0.roll || p !== s0.cur) return null;
      // 狙っていた番の局面の手の数 q と合う手だけ（時間切れで飛ばされた番のはじきが遅れて届き、次の自分の番で効かないように。2026-12-15 の Codex の点検。q の無い前の版の手は通す）
      if (m.q !== undefined && m.q !== s0.k) return null;
      const s = clone(s0);
      s.e[p].f += 1;
      s.e[p].vx = m.x;
      s.e[p].vy = m.y;
      s.roll = true;
      s.shot += 1;
      s.k += 1;
      return s;
    }
    if (m.k < e.lk + CD) return null;
    const s = clone(s0);
    s.e[p].f += 1;
    s.e[p].lk = m.k;
    s.pend.push({ p, at: Math.max(s0.t, Math.min(m.k, s0.t + AHEAD) + DELAY), x: m.x, y: m.y });
    s.pend.sort((a, b) => a.at - b.at || a.p - b.p);
    s.k += 1;
    return s;
  },

  cpuDelay(s, p) {
    const e = s.e[p];
    if (s.phase !== 'play' || !e?.alive) return 400;
    const rnd = rngOf(s, p, 1);
    if (s.turn) return game.canAct(s, p) ? 900 + Math.floor(rnd() * 900) : 400; // 順番にはじく: 番が来てから 0.9〜1.8秒
    const due = e.f === 0 ? 35 + Math.floor(rnd() * 70) : e.lk + CD + 10 + Math.floor(rnd() * 90);
    return clamp((due - nowTick(s)) * TICK, 60, 5000);
  },
  cpu(s, p) {
    if (s.phase !== 'play') return null;
    const e = s.e[p];
    if (!e?.alive) return null;
    if (s.turn) {
      if (!game.canAct(s, p)) return null;
      const v = cpuAim(s, p, s.t);
      return v ? { t: 'f', rd: s.rd, n: e.f, k: s.t, x: v[0], y: v[1], q: s.k } : null;
    }
    const T = nowTick(s);
    if (T < e.lk + CD) return null;
    const v = cpuAim(s, p, T);
    return v ? { t: 'f', rd: s.rd, n: e.f, k: T, x: v[0], y: v[1] } : null;
  },

  // 順番にはじく: ほかの人が狙っている矢印（見た目だけ。送りっぱなしで届く。ファイルの先頭）
  onStream(d, from) {
    if (!ui || !d || !Number.isInteger(from) || from < 0) return;
    const okV = d.a === null || (Array.isArray(d.a) && d.a.length === 2 && d.a.every(Number.isInteger) && d.a[0] * d.a[0] + d.a[1] * d.a[1] <= MAXV * MAXV);
    if (!okV || !Number.isInteger(d.sh) || !Number.isInteger(d.rd)) return;
    // 人ごとに覚える（前の番の人の狙いが遅れて届いても、いまの番の人の矢印を消さないように。2026-12-15 の Codex の点検）
    ui.aimSeen = { ...ui.aimSeen, [from]: { v: d.a, sh: d.sh, rd: d.rd, sd: d.sd, at: performance.now() } };
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const won = s.phase === 'end' ? game.result(s).winners : s.phase === 'show' && s.place ? s.place.map((v, p) => (v === 1 ? p : -1)).filter((p) => p >= 0) : [];
    const chips = scoreChips(o, s.pts, { won, steady: true, extra: () => '' });
    const key = `${s.seed}:${s.n}:${me}:${o.me}`;
    nowTick(s); // 回の始まりを見た時刻から時計を数える（描き替えが止まっていても）
    if (ui?.key === key && root.contains(ui.canvas)) {
      const prev = ui.cur.s;
      ui.cur = { s, o };
      if (prev.phase !== s.phase || prev.rd !== s.rd) ui.stateAt = performance.now();
      if (s.phase === 'show' && prev.phase !== 'show') s.e.forEach((e, p) => { if (!e.alive) ui.fell.add(`${s.rd}:${p}`); });
      chips.scrollLeft = ui.chips.scrollLeft;
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      ui.note.textContent = noteText(s, me);
      if (s.phase === 'end') frame(performance.now());
      return;
    }
    root.innerHTML = '';
    root.className = 'board ac ksg';
    const wrap = document.createElement('div');
    wrap.className = 'ac-field';
    const canvas = document.createElement('canvas');
    canvas.className = 'ac-canvas';
    const note = document.createElement('p');
    note.className = 'ac-note';
    note.textContent = noteText(s, me);
    wrap.append(canvas);
    root.append(chips, wrap, note);
    const prev = ui?.key === key ? ui : null;
    ui = {
      key, canvas, ctx: canvas.getContext('2d'), wrap, chips, note, me, cur: { s, o }, sim: null, off: {}, drag: null,
      sent: prev?.sent ?? null, deny: 0, fx: [], fell: prev?.fell ?? new Set(), fallAt: prev?.fallAt ?? new Map(), lastHit: 0, last: performance.now(), stateAt: performance.now(), scale: 300,
      // 29回目の演出（ファイルの先頭）。told はもう落ちていた消しゴムを「落とした！」に出さないため
      track: prev?.track ?? [], hitBy: prev?.hitBy ?? new Map(), flickT: prev?.flickT ?? new Map(), who: [], rep: prev?.rep ?? null, repKey: prev?.repKey ?? null,
      told: prev?.told ?? new Set(s.e.flatMap((e, p) => (e.alive ? [] : [`${s.seed}:${s.rd}:${p}`]))), aimSeen: prev?.aimSeen ?? null, aimShow: null, aimSent: null, cpuAimPlan: null, tailsDrawn: [], aimDrawn: null,
    };
    const fit = () => { if (canvas.isConnected) ui.scale = fitCanvas(canvas, ui.ctx, VH / VW, { maxW: 420, below: 44 }); };
    fit();
    const onResize = () => { if (!canvas.isConnected) { window.removeEventListener('resize', onResize); return; } fit(); if (ui.cur.s.phase === 'end') frame(performance.now()); };
    window.addEventListener('resize', onResize);
    const own = ui;
    canvas.addEventListener('pointerdown', (e) => {
      if (ui === own && own.cur.s.phase === 'show' && own.rep && !own.rep.done) { own.rep.skip = true; return; } // 決着のスローは押すと飛ばせる
      if (own.me === null) return;
      e.preventDefault();
      if (own.drag && !e.isPrimary) return; // 引いている間の2本目の指には持ち替えない（isPrimary は、ほかに触れている指が無いとき）
      own.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れている */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!own.drag || own.drag.id !== e.pointerId) return;
      own.drag.x = e.clientX;
      own.drag.y = e.clientY;
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!own.drag || own.drag.id !== e.pointerId) return;
      own.drag.x = e.clientX;
      own.drag.y = e.clientY;
      if (ui === own) fire();
      own.drag = null;
    });
    canvas.addEventListener('pointercancel', (e) => { if (own.drag?.id === e.pointerId) own.drag = null; });
    if (s.phase === 'end') frame(performance.now());
    else loop();
  },
};
export default game;
