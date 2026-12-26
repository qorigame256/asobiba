// テーブルサッカー。棒についた人形を左右に動かして玉をけり、相手のゴールへ入れる。2人（1対1）か4人（2対2）で全員同時に動く。
// 2026-12-07 本人の決定（Claude が出した「ゲームセンターの遊び × 全員同時にわいわい」の3案から本人が選んだ。分かれ目は4つとも Claude の推奨を本人が承認）:
//   - 人数は 2人と 2対2 の両方（詳細設定「人数」）。2対2 では1人が後ろの棒（キーパー・守り）、もう1人が前の棒（攻め）を持つ。足りない席は CPU（弱め）。
//   - 自分の棒は全部いっしょに動く（盤のどこでも指を左右に動かす）。
//   - 玉は人形に当たれば自動でける（当てた位置で向きが変わる）。
//   - 1チームの棒は3本（キーパー1体・守り2体・攻め3体）。
// Claude の判断:
//   - 名前は「テーブルサッカー」、仲間はアクション、決まりは action-games.md。オンラインのみ（待合室から）。チームは雪合戦・玉入れと同じ 赤（席の番号が偶数）と 白（奇数）。
//     4人のとき、席 0・1 が後ろ（キーパー・守り）、席 2・3 が前（攻め）。
//   - 何点で勝ちかは詳細設定「何点で勝ち」（鍵は points）: 3点・5点（最初）・7点。長さなので、おまかせでは抽選しない（main.js の KEEP_KEYS の points）。
//   - 盤は横 1000 × 縦 1600（数は全部整数。端末ごとに結果が割れないように、局面の計算に小数を残さない）。赤のゴールは y=0 側、白は y=1600 側。画面では自分のゴールを下にする。
//     棒は赤のゴールから順に 赤キーパー・赤守り・白攻め・赤攻め・白守り・白キーパー（RODS）。人形は 土台の位置 ＋ 動かした量 c（−100〜100）× 動ける幅 ÷ 100（figsOf）。
//   - 玉は棒から棒へまっすぐ進み、横の壁では跳ね返る。棒に着いたとき、人形の真ん中から HIT（人形の半分の幅 ＋ 玉の半径）以内なら「けった」。
//     けった玉は必ず相手のゴールの向きへ飛び、横の速さは当たった所のずれ ÷ HIT × 速さ × 0.8。速さは最初のキックが 440、けるたびに 25 ずつ上がって 800 まで（1点ごとに戻る）。
//     当たらなければ通り抜ける。奥の壁では、ゴールの口（横 300〜700）ならゴール、外なら跳ね返ってキーパーの棒へ戻る。
//   - 点が入ったら、入れられたチームの攻めの棒へ向かって、まん中からゆっくり玉が出る（最初の1回は種で決める）。
//   - CPU（弱め）: 棒ごとに、玉が速いほど見落とす（CPU_MISS。いちばん遅い玉〜いちばん速い玉で、キーパーは 3割〜5割・守りと攻めは 5割〜7割）。見落とさなければ、少ない動きで届く人形を当てる（当てる所は散らす）。
//     CPU の動かし方は種と何本目の玉かだけで決まる（cpuC。Math.random を使わない）ので、どの端末でも CPU の人形は同じに動いて見える。
// 通信の作り（羽根つきと同じ考え方。エアホッケーのように玉の動きを端末どうしで渡し合わない）:
//   - 手は「玉が棒に着いたとき、その棒を持つ人の端末が、自分の画面での c を知らせる」{ p, t: 'at', n: 何本目の脚か, c }。けったか通り抜けたかは apply が c から決める。
//     n が今の脚と同じで、p がその棒を持つ人のときだけ受け付けるので、同じ手が2回届いても2回目は反則になる。
//   - ホストが時間を計って足す手（p = -1）: 'serve'（玉を出す）・'goal'（ゴール）・'late'（棒を持つ人から 2.5秒たっても届かないとき、通り抜けた扱いにする）。
//   - 玉の時計（elapsedOf）は端末ごと。新しい脚は「前の脚が自分の画面で棒に着いた時刻」から数え始める（手が届いた時刻からではない。いちばん長くて 1秒さかのぼる）。
//     手が届くまでの間は、人形の見えている位置で「けった・通り抜けた」を仮に決めて、先の脚（3本まで）を進めておく（外れたら、届いた手のとおりに 0.14秒でなめらかに直す）。
//     自分の棒を仮に過ぎたときの c は覚えておき、局面が追いついたらその c を送る（自分の画面で見えたとおりに決まる）。
//     こうしないと、玉を出したホストの画面だけ、相手の棒のたびに手が往復する間（測ったときは 0.6秒のうち次の棒までを引いた 0.2秒ほど）玉が止まって見える。
//   - 人形の位置は見た目だけの送りっぱなし（o.stream / onStream。動かしている間だけ 0.25秒おき＝1秒に4通、止めたら1秒後に1回。CLAUDE.md の「中継サーバーは…1秒ごとに10通まで」）。

import { scoreChips, teamIntro } from './party.js';
import { mulberry32 } from './util.js';
import { fitCanvas, clamp } from './action.js';

export const W = 1000;
export const L = 1600;
export const R = 24; // 玉の半径
export const GOAL = [300, 700]; // ゴールの口（玉の真ん中がこの間なら入る）
export const FIG = 40; // 人形の半分の幅
export const HIT = FIG + R;
export const RODS = [
  { y: 130, team: 0, kind: 'gk' }, { y: 390, team: 0, kind: 'df' }, { y: 650, team: 1, kind: 'fw' },
  { y: 950, team: 0, kind: 'fw' }, { y: 1210, team: 1, kind: 'df' }, { y: 1470, team: 1, kind: 'gk' },
];
export const FIGS = { gk: { base: [500], travel: 170 }, df: { base: [300, 700], travel: 170 }, fw: { base: [220, 500, 780], travel: 130 } };
export const BASE_SP = 440;
export const MAX_SP = 800;
export const ACC = 25;
export const SERVE_V = 300;
const SPREAD = 80; // けった玉の横の速さ（いちばん端に当てたとき、速さの何%か）
export const POINTS = [[5, '5点'], [3, '3点'], [7, '7点']];
export const CPU_MISS = { gk: [0.3, 0.2], df: [0.5, 0.2], fw: [0.5, 0.2] }; // CPU が見落とす割合（棒ごと）: いちばん遅い玉 ＋ 玉の速さで増える分
const READY_MS = 2600;
const NEXT_MS = 5000; // 点が入ってから次の玉まで。2026-12-07 の UI・UX の25回目「ゴールの瞬間をもう一度」の分だけ 2000 から延ばした（下の replayPhase）
const WORD_MS = 1700; // 「ゴール！」の字を出す長さ（もう一度を流さない画面。前の NEXT_MS − 300）
export const LATE_MS = 2500;
const HEAD_MAX = 1000;
const CHAIN_MAX = 3;
const SEND_MS = 250;
const SETTLE_MS = 1000; // 止めてから、同じ位置をもう1回送るまで（loop）
const NET = 60; // ゴールの奥行き（盤の外に描く）
const TEAM = ['赤', '白'];
const TEAM_FILL = ['#e04b3c', '#f4f4f4'];
const TEAM_EDGE = ['#8f2318', '#5a6470'];

export const teamOf = (p) => p % 2;
// その棒を持つ席。2人なら自分のチームの棒は全部その人。4人なら後ろ（キーパー・守り）が席 0・1、前（攻め）が席 2・3
export const holderOf = (n, rod) => (n >= 4 && RODS[rod].kind === 'fw' ? RODS[rod].team + 2 : RODS[rod].team);
export const figsOf = (rod, c) => { const f = FIGS[RODS[rod].kind]; return f.base.map((b) => b + Math.round((c * f.travel) / 100)); };
const roleOf = (n, p) => (n >= 4 ? (p < 2 ? '後ろ' : '前') : '');
const clone = (s) => ({ ...s, score: s.score.slice(), c: s.c.slice() });
const okC = (c) => Number.isInteger(c) && c >= -100 && c <= 100;
const rngOf = (s, salt) => mulberry32((Math.imul(s.seed | 0, 2654435761) ^ Math.imul(s.k + 1, 40503) ^ Math.imul(salt + 7, 9973)) >>> 0);

// 横の壁で折り返した位置と、向きが逆になったか
const SPAN = W - 2 * R;
export function foldX(x) {
  let u = (x - R) % (2 * SPAN);
  if (u < 0) u += 2 * SPAN;
  return u <= SPAN ? [R + u, false] : [R + 2 * SPAN - u, true];
}

// いまの脚（玉が次に棒かゴールに着くまで）。T = 着くまでのミリ秒、x = 着く所の横の位置。
// 奥の壁で跳ね返ってキーパーの棒へ戻る脚は back（tw = 壁に当たる時刻、yw = 壁の位置）。flip = 横の向きが着いたときに逆になっているか
export function legOf(s) {
  if (s.phase !== 'fly') return null;
  const dir = s.vy > 0 ? 1 : -1;
  const sp = Math.abs(s.vy);
  const at = (t) => foldX(s.x + Math.round((s.vx * t) / 1000));
  let rod = -1;
  if (dir > 0) rod = RODS.findIndex((r) => r.y > s.y);
  else for (let i = RODS.length - 1; i >= 0; i--) if (RODS[i].y < s.y) { rod = i; break; }
  if (rod >= 0) {
    const T = Math.round((Math.abs(RODS[rod].y - s.y) * 1000) / sp);
    const [x, flip] = at(T);
    return { T, kind: 'rod', rod, x, flip, tw: null, yw: null, back: false };
  }
  const yw = dir > 0 ? L - R : R;
  const tw = Math.round((Math.abs(yw - s.y) * 1000) / sp);
  const [xw] = at(tw);
  if (xw >= GOAL[0] && xw <= GOAL[1]) return { T: tw, kind: 'goal', side: dir > 0 ? 0 : 1, x: xw, tw, yw, back: false };
  rod = dir > 0 ? RODS.length - 1 : 0;
  const T = tw + Math.round((Math.abs(yw - RODS[rod].y) * 1000) / sp);
  const [x, flip] = at(T);
  return { T, kind: 'rod', rod, x, flip, tw, yw, back: true };
}

// 玉が棒に着いた: 席 p の動かした量 c（届かなかったときは null）から、けったか通り抜けたかを決めて次の脚にする
export function arrive(s0, leg, c, p) {
  const s = clone(s0);
  s.step += 1;
  s.k += 1;
  s.x = leg.x;
  s.y = RODS[leg.rod].y;
  const fx = okC(c) ? figsOf(leg.rod, c).find((f) => Math.abs(leg.x - f) <= HIT) : undefined;
  if (fx === undefined) {
    s.vx = leg.flip ? -s0.vx : s0.vx;
    s.vy = leg.back ? -s0.vy : s0.vy;
    s.last = { t: 'pass', rod: leg.rod, p };
  } else {
    const sp = Math.min(MAX_SP, Math.max(BASE_SP, s0.sp + ACC));
    s.sp = sp;
    s.vy = (RODS[leg.rod].team === 0 ? 1 : -1) * sp;
    s.vx = Math.round(((leg.x - fx) * sp * SPREAD) / (HIT * 100));
    s.kicks += 1;
    s.last = { t: 'kick', rod: leg.rod, p };
  }
  if (okC(c) && Number.isInteger(p) && p >= 0 && p < s.n) s.c[p] = c;
  return s;
}

// CPU が棒に着いたときの動かした量。種と何本目の脚かだけで決まる（どの端末でも同じ）
export function cpuC(s, p) {
  const leg = legOf(s);
  const cur = s.c[p] ?? 0;
  if (!leg || leg.kind !== 'rod') return cur;
  const rnd = rngOf(s, p);
  const f = FIGS[RODS[leg.rod].kind];
  const aim = Math.round((rnd() * 2 - 1) * HIT * 0.75); // 当てる所（けった玉の向きを散らす）
  const fast = clamp((Math.abs(s.vy) - SERVE_V) / (MAX_SP - SERVE_V), 0, 1);
  const [m0, m1] = CPU_MISS[RODS[leg.rod].kind];
  const miss = rnd() < m0 + m1 * fast;
  const hits = (c) => figsOf(leg.rod, c).some((x) => Math.abs(leg.x - x) <= HIT);
  if (!miss) {
    const cands = f.base.map((b) => Math.round(((leg.x - aim - b) * 100) / f.travel)).filter((c) => Math.abs(c) <= 100 && hits(c));
    if (cands.length) return cands.reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a));
  }
  // 見落とし（か、どの人形も届かない）: いまの所から少し動いた、玉に当たらない所
  const want = clamp(Math.round(cur + (rnd() * 2 - 1) * 40), -100, 100);
  for (let d = 0; d <= 200; d += 5) {
    for (const c of [want + d, want - d]) if (Math.abs(c) <= 100 && !hits(c)) return c;
  }
  return want;
}

// 玉の時計（端末ごと）: いまの脚が始まってからのミリ秒。続きの脚は、前の脚がこの端末の画面で棒に着いた時刻から数える
const clock = { id: null, k: -1, t0: 0, T: null };
export function elapsedOf(s) {
  const now = performance.now();
  const id = `${s.seed}:${s.n}`;
  if (clock.id !== id || clock.k !== s.k) {
    let t0 = now;
    if (clock.id === id && s.k === clock.k + 1 && clock.T !== null) {
      const over = now - clock.t0 - clock.T;
      if (over > 0) t0 = now - Math.min(over, HEAD_MAX);
    }
    Object.assign(clock, { id, k: s.k, t0, T: s.phase === 'fly' ? legOf(s).T : null });
  }
  return now - clock.t0;
}

let ui = null;
// 確認の台本（tools/probes/tsoccer-two.mjs）が、いま画面に出している玉と人形の位置を読む。ゲームでは使わない
export const peekUi = () => (ui ? { rep: replayPhase(performance.now())?.mode ?? null, kickAge: ui.kick ? performance.now() - ui.kick.at : null, ball: ui.ball, k: ui.cur.s.k, leg: ui.leg && { kind: ui.leg.kind, T: ui.leg.T, holder: ui.leg.kind === 'rod' ? holderOf(ui.cur.s.n, ui.leg.rod) : -1 }, can: !!ui.cur.o.canMove, guess: ui.guess.slice(), phase: ui.cur.s.phase, score: ui.cur.s.score.slice(), flip: ui.flip, me: ui.me, u: ui.u, rods: Object.fromEntries(Object.entries(ui.rods).map(([q, r]) => [q, Math.round(r.disp)])) } : null);

// 脚の途中の玉の位置（描くためだけ。小数になる）。t が T を過ぎたら着いた所で止める（ゴールは網の中まで進める）
function alongLeg(s, leg, t) {
  const u = Math.max(0, leg.kind === 'goal' ? Math.min(t, leg.T + 90) : Math.min(t, leg.T));
  const x = foldX(s.x + (s.vx * u) / 1000)[0];
  const y = leg.tw !== null && leg.kind === 'rod' && u > leg.tw ? leg.yw - (s.vy * (u - leg.tw)) / 1000 : s.y + (s.vy * u) / 1000;
  return [x, y];
}

// CPU が動かしている席か（合図が途切れた人の代わりも。o.sub はホスト、o.away はほかの端末が知る）。人形を、けった所と同じ所に描く
const cpuRod = (o, q) => !!(o.cpu?.[q] || o.sub?.[q] || o.away?.[q]);
function seatC(q) {
  if (q === ui.me) return ui.flip ? -ui.u : ui.u;
  return ui.rods[q]?.disp ?? 0;
}
const myC = () => clamp(Math.round(ui.flip ? -ui.u : ui.u), -100, 100);
const sameBall = (a, b) => a.k === b.k && a.phase === b.phase && a.x === b.x && a.y === b.y && a.vx === b.vx && a.vy === b.vy;

// いま画面に出す玉の位置。棒に着いたのに手がまだ届いていない先の脚は、見えている人形の位置で仮に決めて進める（ui.chain。いちばん先で CHAIN_MAX 本）。
// 仮の脚は、自分の画面の玉がその棒を過ぎた描き替えで1回だけ決める（あとから人形が動いても変えない）。自分の棒を仮に過ぎたときの c も覚えておき、
// 局面が追いついたらその c を送る（decide）。中継サーバーの往復（測ったときは約0.6秒）のあいだ玉を止めないため
function ballNow(s, t) {
  if (s.phase !== 'fly') return [W / 2, L / 2];
  if (ui.chain.k !== s.k) ui.chain = { k: s.k, list: [] };
  let cur = s;
  let leg = ui.leg;
  let rest = t;
  for (let i = 0; ; i++) {
    if (rest <= leg.T || leg.kind === 'goal') return alongLeg(cur, leg, rest);
    let item = ui.chain.list[i];
    if (!item) {
      if (i >= CHAIN_MAX) return alongLeg(cur, leg, leg.T);
      const q = holderOf(cur.n, leg.rod);
      const c = q === ui.me ? myC() : cpuRod(ui.cur.o, q) ? cpuC(cur, q) : clamp(Math.round(seatC(q)), -100, 100);
      const next = arrive(cur, leg, c, q);
      item = { s: next, leg: legOf(next), c, q };
      ui.chain.list.push(item);
      if (next.last.t === 'kick') { ui.fx = { x: next.x, y: next.y, at: performance.now() }; noteKick(leg.rod, c, next.x); }
    }
    rest -= leg.T;
    cur = item.s;
    leg = item.leg;
  }
}

function decide() {
  if (!ui || ui.me === null) return;
  const { s, o } = ui.cur;
  if (s.phase !== 'fly' || !o.canMove) return;
  const leg = ui.leg;
  if (leg.kind !== 'rod' || holderOf(s.n, leg.rod) !== ui.me || elapsedOf(s) < leg.T) return;
  const now = performance.now();
  if (ui.sent?.k === s.k) {
    // 届けば局面が進んで k が変わる。届いていなければ 0.5秒ごとに同じ c で送り直す
    if (now - ui.sent.at >= 500) { ui.sent.at = now; o.onMove({ t: 'at', n: s.k, c: ui.sent.c }); }
    return;
  }
  // 自分の画面の玉がこの棒を過ぎたときに仮に決めてあれば、その c（画面で見えたとおりの結果にする）
  const head = ui.chain.k === s.k ? ui.chain.list[0] : null;
  ui.sent = { k: s.k, c: head && head.q === ui.me ? head.c : myC(), at: now };
  o.onMove({ t: 'at', n: s.k, c: ui.sent.c });
}

function draw(now) {
  const { s, o } = ui.cur;
  const g = ui.ctx;
  const k = ui.scale / W;
  const t = s.phase === 'fly' ? elapsedOf(s) : 0;
  const dt = Math.min(100, now - ui.last);
  ui.last = now;
  const sx = (x) => (ui.flip ? W - x : x) * k;
  const sy = (y) => (NET + (ui.flip ? y : L - y)) * k;
  // 人形の位置: ほかの人は届いた位置へ寄せ、CPU は決めた所へ脚の8割の時間で動かす
  for (let q = 0; q < s.n; q++) {
    if (q === ui.me) continue;
    const r = (ui.rods[q] ??= { disp: s.c[q] ?? 0, target: s.c[q] ?? 0, k: -1, from: 0, goal: null });
    if (cpuRod(o, q)) {
      if (r.k !== s.k) { r.k = s.k; r.from = r.disp; r.goal = s.phase === 'fly' && ui.leg.kind === 'rod' && holderOf(s.n, ui.leg.rod) === q ? cpuC(s, q) : null; }
      if (r.goal !== null) { const u = clamp(t / (ui.leg.T * 0.8), 0, 1); r.disp = r.from + (r.goal - r.from) * u * u * (3 - 2 * u); }
    } else r.disp += (r.target - r.disp) * (1 - Math.exp(-dt / 70));
  }
  g.clearRect(0, 0, ui.scale, ui.scale * ((L + 2 * NET) / W));
  const rp = replayPhase(now);
  if (rp && (rp.mode === 'play' || rp.mode === 'fade')) { drawReplay(rp, g, k, sx, sy); return; }
  drawField(g, k, s, seatC, sx, sy);
  // 玉
  let [bx, by] = ballNow(s, t);
  if (ui.blend) {
    const u = (now - ui.blend.at) / 140;
    if (u >= 1) ui.blend = null;
    else { bx = ui.blend.x + (bx - ui.blend.x) * u; by = ui.blend.y + (by - ui.blend.y) * u; }
  }
  ui.ball = [bx, by];
  if (s.phase === 'fly') remember(now, bx, by);
  kickMarks(g, k, s, now, sx, sy);
  if (ui.fx && now - ui.fx.at < 200) {
    const u = (now - ui.fx.at) / 200;
    g.strokeStyle = `rgba(255,236,130,${1 - u})`;
    g.lineWidth = 3;
    g.beginPath(); g.arc(sx(ui.fx.x), sy(ui.fx.y), (R + 60 * u) * k, 0, Math.PI * 2); g.stroke();
  }
  drawBall(g, k, sx(bx), sy(by));
  // 玉を出す向き（始まる前と、点が入ったあと）
  if (s.phase === 'ready') {
    const up = (s.to === 0) !== ui.flip; // 画面の上へ出るか
    const cx = (W / 2) * k;
    const cy = (NET + L / 2) * k + (up ? -1 : 1) * 70 * k;
    g.fillStyle = TEAM_FILL[s.to];
    g.strokeStyle = TEAM_EDGE[s.to];
    g.beginPath();
    g.moveTo(cx, cy + (up ? -1 : 1) * 34 * k); g.lineTo(cx - 30 * k, cy); g.lineTo(cx + 30 * k, cy);
    g.closePath(); g.fill(); g.stroke();
  }
  // ゴールの字: 局面に入る前（自分の画面で玉が口に入ったとき）から出す。もう一度を流す画面では、流し始めるまで（決着の点でも出す）
  const scored = s.last?.t === 'goal' && s.phase !== 'fly' ? s.last.side : s.phase === 'fly' && ui.leg.kind === 'goal' && t >= ui.leg.T ? ui.leg.side : null;
  if (scored !== null) { const gk = s.phase === 'fly' ? s.k : s.k - 1; startReplay(now, `${s.seed}:${gk}`, gk); }
  if (scored !== null && (rp ? rp.mode === 'pre' : s.phase !== 'end' && (s.phase === 'fly' || now - ui.stateAt < WORD_MS))) {
    const gy = sy(scored === 0 ? L - 330 : 330); // 入ったゴールの手前（まん中の玉・矢印・点の数字に重ねない）
    g.font = `bold ${Math.round(130 * k)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 6;
    g.strokeStyle = TEAM_EDGE[scored];
    g.fillStyle = TEAM_FILL[scored];
    g.strokeText('ゴール！', (W / 2) * k, gy);
    g.fillText('ゴール！', (W / 2) * k, gy);
  }
  if (rp?.mode === 'dim') { g.fillStyle = `rgba(0,0,0,${(DIM_A * rp.a).toFixed(3)})`; g.fillRect(0, NET * k, W * k, L * k); }
  g.textBaseline = 'alphabetic';
}

// 盤・ゴール・点・棒と人形（ふつうの描き替えと、ゴールの瞬間をもう一度の両方で使う）。cOf(q) は席 q の人形の動かした量
function drawField(g, k, s, cOf, sx, sy) {
  // ゴール（盤の外）: 下が見ている側のチーム
  const view = ui.flip ? 1 : 0;
  for (const [top, team] of [[true, 1 - view], [false, view]]) {
    const y0 = top ? 0 : (NET + L) * k;
    g.fillStyle = '#26323b';
    g.fillRect(GOAL[0] * k - R * k, y0, (GOAL[1] - GOAL[0] + 2 * R) * k, NET * k);
    g.strokeStyle = TEAM_FILL[team];
    g.lineWidth = 3;
    g.strokeRect(GOAL[0] * k - R * k + 1.5, y0 + 1.5, (GOAL[1] - GOAL[0] + 2 * R) * k - 3, NET * k - 3);
  }
  // 盤
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#2f9159' : '#2a8551';
    g.fillRect(0, (NET + (L / 8) * i) * k, W * k, (L / 8) * k + 1);
  }
  g.strokeStyle = 'rgba(255,255,255,.55)';
  g.lineWidth = 2;
  g.strokeRect(1, NET * k + 1, W * k - 2, L * k - 2);
  g.beginPath(); g.moveTo(0, (NET + L / 2) * k); g.lineTo(W * k, (NET + L / 2) * k); g.stroke();
  g.beginPath(); g.arc((W / 2) * k, (NET + L / 2) * k, 140 * k, 0, Math.PI * 2); g.stroke();
  // 点（盤のまん中に薄く。下が見ている側）
  g.fillStyle = 'rgba(255,255,255,.28)';
  g.font = `bold ${Math.round(120 * k)}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(s.score[1 - view]), (W / 2) * k, (NET + L / 2 - 250) * k);
  g.fillText(String(s.score[view]), (W / 2) * k, (NET + L / 2 + 250) * k);
  // 棒と人形
  for (let i = 0; i < RODS.length; i++) {
    const rod = RODS[i];
    const q = holderOf(s.n, i);
    const y = sy(rod.y);
    g.strokeStyle = '#cfd5dc';
    g.lineWidth = Math.max(2, 9 * k);
    g.beginPath(); g.moveTo(0, y); g.lineTo(W * k, y); g.stroke();
    const mine = q === ui.me && s.n >= 4;
    for (const fx of figsOf(i, cOf(q))) drawFig(g, k, sx(fx), y, rod.team, mine);
  }
}

function drawFig(g, k, x, y, team, mine) {
  const w = FIG * 2 * k;
  const h = 56 * k;
  g.fillStyle = TEAM_FILL[team];
  g.strokeStyle = mine ? '#f2c230' : TEAM_EDGE[team];
  g.lineWidth = mine ? 2.5 : 1.5;
  g.beginPath();
  if (g.roundRect) g.roundRect(x - w / 2, y - h / 2, w, h, 5); else g.rect(x - w / 2, y - h / 2, w, h);
  g.fill(); g.stroke();
  g.fillStyle = TEAM_EDGE[team];
  g.beginPath(); g.arc(x, y, 13 * k, 0, Math.PI * 2); g.fill();
}

function drawBall(g, k, x, y) {
  g.fillStyle = 'rgba(0,0,0,.25)';
  g.beginPath(); g.arc(x + 2, y + 3, R * k, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#fff';
  g.strokeStyle = '#333';
  g.lineWidth = 1.5;
  g.beginPath(); g.arc(x, y, R * k, 0, Math.PI * 2); g.fill(); g.stroke();
}

// ---------- 当てた所と向き（2026-12-07 の UI・UX の25回目。本人がおすすめの6つを選んだ。action-games.md） ----------
// Claude の判断: けった人形の、当たった側（人形の幅を3つに分けた 左はし・まん中・右はし。けった玉の横の向きはここで決まる）を0.5秒光らせ、
//   けられてからの玉の通り道に、けったチームの色の短い尾を0.7秒引く（尾は描き替えで覚えた位置のうち、いまから TAIL_MS 前まで）。
//   前からある黄色い輪（ui.fx。0.2秒）は残す。けったかは、自分の画面で仮に決めた続き（ballNow）か、届いた局面（onState）で知る（noteKick）。
const KICK_GLOW = 500;
const KICK_TAIL = 700;
const TAIL_MS = 220;
function noteKick(rod, c, x) {
  if (!okC(c)) return;
  const fl = figsOf(rod, c);
  const fi = fl.findIndex((f) => Math.abs(x - f) <= HIT); // arrive と同じく最初に届いた人形
  if (fi < 0) return;
  const off = x - fl[fi];
  ui.kick = { at: performance.now(), rod, fi, side: off < -HIT / 3 ? 0 : off > HIT / 3 ? 2 : 1, team: RODS[rod].team };
}
function kickMarks(g, k, s, now, sx, sy) {
  const kk = ui.kick;
  if (!kk || lessMotion()) return; // 動きを減らす設定（動き: ひかえめ も）では光と尾を出さない（room.md の演出の共通の決まり。2026-12-08 の Codex の点検）
  const age = now - kk.at;
  if (age < KICK_GLOW) {
    const fx = figsOf(kk.rod, seatC(holderOf(s.n, kk.rod)))[kk.fi];
    if (fx !== undefined) {
      const third = (FIG * 2) / 3;
      const a = sx(fx - FIG + kk.side * third);
      const b = sx(fx - FIG + (kk.side + 1) * third);
      g.save();
      g.shadowColor = '#ffe066';
      g.shadowBlur = 10;
      g.fillStyle = `rgba(255,228,110,${(1 - age / KICK_GLOW).toFixed(3)})`;
      g.fillRect(Math.min(a, b), sy(RODS[kk.rod].y) - 28 * k, Math.abs(b - a), 56 * k);
      g.restore();
    }
  }
  if (age < KICK_TAIL && s.phase === 'fly') {
    const pts = ui.trail.filter((f) => f.t >= kk.at && f.t >= now - TAIL_MS);
    if (pts.length >= 2) {
      const a = (1 - age / KICK_TAIL) * 0.85;
      g.save();
      g.strokeStyle = kk.team === 0 ? `rgba(224,75,60,${a.toFixed(3)})` : `rgba(255,255,255,${a.toFixed(3)})`;
      g.lineWidth = Math.max(3, 18 * k);
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(sx(pts[0].x), sy(pts[0].y));
      for (const p of pts.slice(1)) g.lineTo(sx(p.x), sy(p.y));
      g.stroke();
      g.restore();
    }
  }
}

// ---------- ゴールの瞬間をもう一度（2026-12-07 の UI・UX の25回目。本人がおすすめの6つを選んだ。action-games.md） ----------
// Claude の判断: 描き替えごとに、画面に出した玉と全員の人形の位置を4秒ぶん覚える（ui.trail）。自分の画面で点が入ったら、
//   「ゴール！」を REP_PRE 見せてから盤を暗くし、最後にけった時刻から入った時刻までを流し直す（0.6倍。流す長さが REP_PLAY を超えるときは
//   REP_PLAY に収まる速さにし、けったのが REP_SPAN より前なら REP_SPAN 前から流して輪は付けない）。玉の通り道に線を残し、けった人形を金色の輪で囲む。
//   次の玉を出すまで（NEXT_MS）は、いちばん長い流し方（0.7＋0.25＋2.8＋0.3＋0.25 ≒ 4.3秒）が収まるよう 5秒にした。
//   決着の点では、流し終わるまで判子を待たせる（render の data-end-hold）。次の玉が出た局面が届いたら途中でやめる（onState）。
//   動きを減らす設定の端末と、玉が飛ぶのを見ていなかった画面（途中から開いた など）では流さない。どの端末で流すかは送らない（各画面の見た目だけ）。
const REP_PRE = 700;
const REP_DIM = 250;
const REP_SLOW = 0.6;
const REP_PLAY = 2800;
const REP_SPAN = 2800;
const REP_HOLD = 300;
const REP_FADE = 250;
const DIM_A = 0.48;
const lessMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function remember(now, x, y) {
  const s = ui.cur.s;
  const cs = [];
  for (let q = 0; q < s.n; q++) cs.push(seatC(q));
  ui.trail.push({ t: now, x, y, cs });
  while (ui.trail.length > 2 && ui.trail[0].t < now - 4000) ui.trail.shift();
}
function startReplay(now, key, gk) {
  if (ui.repKey === key) return;
  ui.repKey = key;
  ui.rep = null;
  if (lessMotion()) return;
  const last = ui.trail[ui.trail.length - 1];
  if (!last || now - last.t > 400) return;
  const kick = ui.kick && ui.kick.at >= last.t - REP_SPAN ? ui.kick : null;
  const from = kick ? kick.at : last.t - REP_SPAN;
  const frames = ui.trail.filter((f) => f.t >= from - 20);
  if (frames.length < 4) return;
  const span = frames[frames.length - 1].t - frames[0].t;
  const play = Math.min(span / REP_SLOW, REP_PLAY);
  ui.rep = { at: now, k: gk, frames, kick, span, play, end: now + REP_PRE + REP_DIM + play + REP_HOLD + REP_FADE };
}
function replayPhase(now) {
  const r = ui.rep;
  if (!r) return null;
  if (now >= r.end) { ui.rep = null; return null; }
  const e = now - r.at;
  if (e < REP_PRE) return { mode: 'pre', r };
  if (e < REP_PRE + REP_DIM) return { mode: 'dim', r, a: (e - REP_PRE) / REP_DIM };
  if (e < REP_PRE + REP_DIM + r.play + REP_HOLD) return { mode: 'play', r, u: Math.min(1, (e - REP_PRE - REP_DIM) / r.play), a: 1 };
  return { mode: 'fade', r, u: 1, a: clamp(1 - (e - REP_PRE - REP_DIM - r.play - REP_HOLD) / REP_FADE, 0, 1) };
}
function drawReplay(p, g, k, sx, sy) {
  const { s } = ui.cur;
  const { r } = p;
  const ft = r.frames[0].t + r.span * p.u;
  let i = 0;
  while (i < r.frames.length - 2 && r.frames[i + 1].t <= ft) i++;
  const a = r.frames[i];
  const b = r.frames[Math.min(i + 1, r.frames.length - 1)];
  const w = b.t > a.t ? clamp((ft - a.t) / (b.t - a.t), 0, 1) : 0;
  const bx = a.x + (b.x - a.x) * w;
  const by = a.y + (b.y - a.y) * w;
  drawField(g, k, s, (q) => a.cs[q] ?? 0, sx, sy);
  g.fillStyle = `rgba(0,0,0,${(DIM_A * p.a).toFixed(3)})`;
  g.fillRect(0, NET * k, W * k, L * k);
  g.save();
  g.globalAlpha = p.a;
  // 通り道
  g.strokeStyle = '#ff7a5c';
  g.shadowColor = '#ff6a4a';
  g.shadowBlur = 8;
  g.lineWidth = Math.max(2.5, 12 * k);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(sx(r.frames[0].x), sy(r.frames[0].y));
  for (let j = 1; j <= i; j++) g.lineTo(sx(r.frames[j].x), sy(r.frames[j].y));
  g.lineTo(sx(bx), sy(by));
  g.stroke();
  g.shadowBlur = 0;
  // けった人形（金色の輪）
  if (r.kick) {
    const fx = figsOf(r.kick.rod, a.cs[holderOf(s.n, r.kick.rod)] ?? 0)[r.kick.fi];
    if (fx !== undefined) {
      const x = sx(fx);
      const y = sy(RODS[r.kick.rod].y);
      drawFig(g, k, x, y, r.kick.team, false);
      g.strokeStyle = '#ffd23f';
      g.lineWidth = 3;
      g.beginPath(); g.arc(x, y, FIG * k + 6 + 2 * Math.sin(performance.now() / 110), 0, Math.PI * 2); g.stroke();
    }
  }
  drawBall(g, k, sx(bx), sy(by));
  g.fillStyle = '#fff';
  g.font = `bold ${Math.max(12, Math.round(44 * k))}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('▶ もう一度', 8, NET * k + 16);
  g.restore();
  g.textBaseline = 'alphabetic';
}

function loop() {
  const me = ui;
  const step = (now) => {
    if (ui !== me || !me.canvas.isConnected) return;
    draw(now);
    decide();
    const { s, o } = ui.cur;
    // 人形の位置は動かしたときだけ送り、止めたら SETTLE_MS 後にもう1回だけ同じ位置を送る（止めた位置が届かなかったときの埋め合わせ）。
    // 2026-12-08 の Codex の点検のあと本人が推奨を承認。前は描き直しのたびに sentC を戻して同じ位置を送り直し、2対2・CPU 入りで1秒に最多9通になった
    if (ui.me !== null && s.phase !== 'end') {
      const c = clamp(Math.round(ui.flip ? -ui.u : ui.u), -100, 100);
      if (c !== ui.sentC) { if (now - ui.lastSend >= SEND_MS) { ui.sentC = c; ui.lastSend = now; ui.settled = false; o.stream({ c }); } }
      else if (!ui.settled && now - ui.lastSend >= SETTLE_MS) { ui.lastSend = now; ui.settled = true; o.stream({ c }); }
    }
    if (s.phase !== 'end' || me.rep) requestAnimationFrame(step); // 決着の点のもう一度は、流し終わるまで描き替える
  };
  requestAnimationFrame(step);
}

// 新しい局面が届いた: けった所を光らせ、玉が飛んで見えないようにつなぐ
function onState(s, o) {
  const prev = ui.cur.s;
  ui.cur = { s, o };
  if (s.step === prev.step) return;
  const now = performance.now();
  const old = ui.ball;
  ui.stateAt = now;
  ui.leg = legOf(s);
  // 仮に決めてあった続きと同じ玉なら、その先の仮の脚を残す（玉も時計もそのまま続く）。違ったら捨てて、届いた局面から描き直す
  const head = ui.chain.k === prev.k ? ui.chain.list[0] : null;
  const hit = !!head && sameBall(head.s, s);
  if (head) ui.guess[hit ? 0 : 1] += 1;
  ui.chain = { k: s.k, list: hit ? ui.chain.list.slice(1) : [] };
  if (s.last?.t === 'kick' && !hit) { ui.fx = { x: s.x, y: s.y, at: now }; noteKick(s.last.rod, s.c[s.last.p], s.x); }
  if (ui.rep && s.phase === 'fly' && s.k >= ui.rep.k + 2) ui.rep = null; // 次の玉が出たら、もう一度は途中でやめる
  if (s.phase === 'fly' && old) {
    const [nx, ny] = ballNow(s, elapsedOf(s));
    if (Math.hypot(nx - old[0], ny - old[1]) > 45 && prev.phase === 'fly') ui.blend = { x: old[0], y: old[1], at: now };
  }
}

function noteText(s, me) {
  if (me === null) return '観戦中';
  const role = s.n >= 4 ? `あなたは${TEAM[teamOf(me)]}の${roleOf(s.n, me)}（${me < 2 ? 'キーパーと守り' : '攻め'}。金色のふち）` : '';
  if (s.phase === 'ready' && s.k === 0) return `${role ? role + '。' : ''}指（マウス）を左右に動かすと、人形がそろって動きます`;
  return role;
}

export default {
  id: 'tsoccer',
  name: 'テーブルサッカー',
  icon: '⚽',
  desc: '棒についた人形を左右に動かして玉をけり、相手のゴールへ。2人か2対2で同時に動く',
  ready: true,
  multi: true,
  realtime: true,
  evenTeams: true,
  minPlayers: 2,
  maxPlayers: 4,
  settings: [
    { key: 'players', label: '人数', desc: '2対2では、1人が後ろの棒（キーパーと守り）、もう1人が前の棒（攻め）を動かす', def: 2, choices: [[2, '2人（1対1）'], [4, '4人（2対2）']] },
    { key: 'points', label: '何点で勝ち', desc: '先にこの点を取ったチームの勝ち', def: 5, choices: POINTS },
  ],
  seats(rules) { return Number(rules?.players) === 4 ? 4 : 2; },

  init(n, seed, { rules = {} } = {}) {
    const max = Number(rules.points);
    return {
      n, seed, phase: 'ready', score: [0, 0], max: POINTS.some(([v]) => v === max) ? max : 5,
      k: 0, step: 0, x: W / 2, y: L / 2, vx: 0, vy: 0, sp: 0, to: Math.abs(seed | 0) % 2, c: Array(n).fill(0), kicks: 0, last: null,
    };
  },

  turn() { return null; },
  canAct(s, p) {
    const leg = legOf(s);
    return !!leg && leg.kind === 'rod' && holderOf(s.n, leg.rod) === p;
  },
  result(s) {
    if (s.phase !== 'end') return null;
    const team = s.score[0] > s.score[1] ? 0 : 1;
    return { winners: s.c.map((_, p) => (teamOf(p) === team ? p : -1)).filter((p) => p >= 0), team, teams: s.score.slice() };
  },
  sound(a, b, m, me) {
    if (b.last?.t === 'goal') return me >= 0 && teamOf(me) !== b.last.side ? 'pop' : 'goal';
    if (b.last?.t === 'kick') return 'smack';
    if (b.last?.t === 'serve') return 'place';
    return null;
  },
  resultText(res, me, pn) {
    const sc = `${TEAM[0]} ${res.teams[0]} − ${res.teams[1]} ${TEAM[1]}`;
    if (res.winners.length === 1) return res.winners[0] === me ? `あなたの勝ち！🎉（${sc}）` : `${pn(res.winners[0])}の勝ち！（${sc}）`;
    return `${res.winners.includes(me) ? 'あなたのチーム（' + TEAM[res.team] + '）の勝ち！🎉' : TEAM[res.team] + 'チーム（' + res.winners.map(pn).join('・') + '）の勝ち！'}（${sc}）`;
  },
  phaseText(s) {
    const sc = `${TEAM[0]} ${s.score[0]} − ${s.score[1]} ${TEAM[1]}`;
    return s.phase === 'ready' && s.k === 0 ? 'まもなくキックオフ…' : `${sc}（${s.max}点で勝ち）`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'r' + s.k, ms: s.k === 0 ? READY_MS : NEXT_MS, move: { t: 'serve', n: s.k } };
    if (s.phase !== 'fly') return null;
    const leg = legOf(s);
    // ゴールは、ホストの画面の玉がもう進んだ分（elapsedOf。ゲストがけった手が届くまでの間に先へ進めている）を引いて待つ。
    // 引かないと、玉が網に着いてから点が入るまで最大1秒ほど空いた（2026-12-08 の Codex の点検のあと本人が推奨を承認）
    return leg.kind === 'goal' ? { key: 'g' + s.k, ms: Math.max(0, Math.round(leg.T - elapsedOf(s))), move: { t: 'goal', n: s.k } } : { key: 'l' + s.k, ms: leg.T + LATE_MS, move: { t: 'late', n: s.k } };
  },

  apply(s0, m) {
    if (!m || m.n !== s0.k || s0.phase === 'end') return null;
    if (m.p === -1) {
      if (m.t === 'serve' && s0.phase === 'ready') {
        const s = clone(s0);
        s.step += 1;
        s.x = W / 2;
        s.y = L / 2;
        s.vx = Math.round((rngOf(s0, 99)() * 2 - 1) * 110);
        s.vy = (s0.to === 0 ? 1 : -1) * SERVE_V; // 入れられたチームの攻めの棒へ
        s.sp = 0;
        s.k += 1;
        s.phase = 'fly';
        s.last = { t: 'serve' };
        return s;
      }
      const leg = legOf(s0);
      if (!leg) return null;
      if (m.t === 'goal' && leg.kind === 'goal') {
        const s = clone(s0);
        s.step += 1;
        s.k += 1;
        s.score[leg.side] += 1;
        s.to = 1 - leg.side;
        s.x = W / 2;
        s.y = L / 2;
        s.vx = 0;
        s.vy = 0;
        s.phase = s.score[leg.side] >= s.max ? 'end' : 'ready';
        s.last = { t: 'goal', side: leg.side };
        return s;
      }
      if (m.t === 'late' && leg.kind === 'rod') return arrive(s0, leg, null, -1);
      return null;
    }
    if (m.t !== 'at' || !okC(m.c) || !Number.isInteger(m.p)) return null;
    const leg = legOf(s0);
    if (!leg || leg.kind !== 'rod' || holderOf(s0.n, leg.rod) !== m.p) return null;
    return arrive(s0, leg, m.c, m.p);
  },

  // CPU は玉が棒に着く時刻（ホストの画面の時計）まで待ってから、決めてある c を手にする
  cpuDelay(s) {
    const leg = legOf(s);
    return leg ? clamp(Math.round(leg.T - elapsedOf(s)) + 4, 16, 400) : 200;
  },
  cpu(s, p) {
    const leg = legOf(s);
    if (!leg || leg.kind !== 'rod' || holderOf(s.n, leg.rod) !== p) return null;
    return elapsedOf(s) >= leg.T ? { t: 'at', n: s.k, c: cpuC(s, p) } : null;
  },

  onStream(d, from) {
    if (!ui || !Number.isInteger(from) || from === ui.me || !okC(d?.c)) return;
    const { s, o } = ui.cur;
    if (from < 0 || from >= s.n || o.cpu?.[from]) return;
    const r = (ui.rods[from] ??= { disp: d.c, target: d.c, k: -1, from: 0, goal: null });
    r.target = d.c;
  },

  render(root, s, o) {
    if (s.n >= 4 && s.phase === 'ready' && s.k === 0) teamIntro(root, 'tsoccer:' + s.seed, o, s.n, (p) => teamOf(p), 2);
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const won = s.phase === 'end' ? s.c.map((_, p) => (teamOf(p) === (s.score[0] > s.score[1] ? 0 : 1) ? p : -1)).filter((p) => p >= 0) : [];
    const chips = scoreChips(o, s.c.map((_, p) => s.score[teamOf(p)]), {
      won, steady: true, gain: false,
      extra: (p) => `<span style="color:${teamOf(p) ? 'var(--muted)' : 'var(--red-ink, #c0392b)'}">${TEAM[teamOf(p)]}${roleOf(s.n, p) ? '・' + roleOf(s.n, p) : ''}</span>`,
    });
    const key = `${s.seed}:${s.n}:${me}:${o.me}`;
    if (ui?.key === key && root.contains(ui.canvas)) {
      const ended = ui.cur.s.phase === 'end';
      onState(s, o);
      chips.scrollLeft = ui.chips.scrollLeft;
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      ui.note.textContent = noteText(s, me);
      if (s.phase === 'end' && !ended) {
        draw(performance.now());
        // 決着の点のもう一度を流している間は、判子と勝ち負けの音を待たせる（main.js が盤の中の data-end-hold を見る）
        if (o.fresh && ui.rep) ui.wrap.dataset.endHold = String(Math.max(0, Math.round(ui.rep.end - performance.now())) + 200);
      }
      return;
    }
    root.innerHTML = '';
    root.className = 'board ac tsc';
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
    const view = o.me >= 0 ? teamOf(o.me) : 0;
    ui = {
      key, canvas, ctx: canvas.getContext('2d'), wrap, chips, note, me, flip: view === 1, cur: { s, o }, leg: legOf(s), chain: { k: -1, list: [] }, guess: prev?.guess ?? [0, 0],
      u: prev?.u ?? 0, rods: prev?.rods ?? {}, drag: null, sent: prev?.sent ?? null, sentC: prev?.sentC ?? null, lastSend: prev?.lastSend ?? 0, settled: prev?.settled ?? true,
      last: performance.now(), stateAt: prev?.stateAt ?? performance.now(), ball: null, blend: null, fx: null, scale: 300,
      trail: prev?.trail ?? [], kick: prev?.kick ?? null, rep: prev?.rep ?? null, repKey: prev?.repKey ?? null, // 当てた所と向き・ゴールの瞬間をもう一度（25回目）
    };
    const fit = () => { if (canvas.isConnected) ui.scale = fitCanvas(canvas, ui.ctx, (L + 2 * NET) / W, { maxW: 340, below: 44 }); };
    fit();
    const onResize = () => { if (!canvas.isConnected) { window.removeEventListener('resize', onResize); return; } fit(); if (ui.cur.s.phase === 'end') draw(performance.now()); };
    window.addEventListener('resize', onResize);
    const own = ui;
    const span = () => canvas.getBoundingClientRect().width || 1;
    canvas.addEventListener('pointerdown', (e) => {
      if (own.me === null) return;
      e.preventDefault();
      if (e.pointerType === 'mouse' || own.drag) return; // 2本目の指では持ち替えない（2026-12-23 の点検）
      own.drag = { id: e.pointerId, x: e.clientX, u: own.u };
      try { canvas.setPointerCapture?.(e.pointerId); } catch { /* 指がもう離れている */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (own.me === null) return;
      if (e.pointerType === 'mouse') {
        // マウスは押さなくても、盤の上の横の位置がそのまま人形の位置になる
        const r = canvas.getBoundingClientRect();
        own.u = clamp(((e.clientX - r.left) / (r.width || 1) - 0.5) * 240, -100, 100);
        return;
      }
      if (!own.drag || own.drag.id !== e.pointerId) return;
      own.u = clamp(own.drag.u + ((e.clientX - own.drag.x) / span()) * 280, -100, 100); // 指は、押した所からの動いた量で動かす
    });
    const up = (e) => { if (own.drag?.id === e.pointerId) own.drag = null; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    if (s.phase === 'end' && !ui.rep) draw(performance.now());
    else loop();
    // 描き替えが止まっている間（タブが裏に回ったとき）も、自分の棒の手は時計で送る
    const tick = () => { if (ui !== own || !canvas.isConnected) return; decide(); if (ui.cur.s.phase !== 'end') setTimeout(tick, 120); };
    setTimeout(tick, 120);
  },
};
