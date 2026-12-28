// イライラ棒。くねくねした道を、玉を壁にさわらせずにゴールまで運ぶ早さを競う。2〜10人・足りない分は CPU（弱め）。
// 2026-11-24 本人の決定（Claude が出した12の新しいゲームの案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認「推奨どおりで」）:
//   - 指かマウスで玉を引っぱって動かす。指を離すと玉はその場で止まり、続きは玉に触れてから動かす（離れた所に指を置いて玉を飛ばせないように）。
//   - 壁にさわったら、最後に通った途中の旗まで戻る（スマホは指で道が隠れるので、毎回スタートまで戻ると厳しすぎるため）。
//   - 3問。早くゴールした順に 3・2・1点（迷路早抜けと同じ）。詳細設定「むずかしさ」で道の太さを やさしい・ふつう（最初）・むずかしい から選ぶ。
//   - ほかの人の玉を自分の画面に薄く出す。送るのは1秒に5回まで（通信の上限より下に収める。CLAUDE.md の「中継サーバーは…1秒ごとに10通まで」）。
// Claude の判断:
//   - 道は種から作る。n×n のます目に迷路（穴掘り法）を作り、左上から右下への道を道筋にする（くねくねと長くなる）。1問目 4×4・2問目 5×5・3問目 6×6。
//     道の中心の折れ線から（道の太さの半分 − 玉の半径）より離れたら壁にさわったことにする（画面の道も同じ折れ線を丸い角で太く描くので、見た目と判定がそろう）。
//   - 道の太さ（ます1つの幅に対する割合）は やさしい 0.62・ふつう 0.5・むずかしい 0.38。玉の半径はます1つの幅の 0.09。
//   - 途中の旗は道筋の3分の1と3分の2のますに置く。旗のますの中心に玉が近づいたら（道の太さの半分以内）通ったことにする。ゴールも同じ。
//   - 指を動かしたら、玉は指の位置へ 0.4（画面の幅 100 に対して）ずつ進み、そのたびに壁を確かめる（速く動かしても壁を抜けないように）。
//   - 指を置いて玉をつかめるのは、玉の中心から ます1つの幅の 0.45 以内（スマホの指でもつかめるように）。
//   - 壁にさわったら、玉は最後の旗（無ければスタート）へ戻り、もう一度玉に触れるまで動かない。さわった回数は自分の画面にだけ出す（点には入れない）。
//   - 1問の制限時間は 1問目45秒・2問目60秒・3問目75秒（むずかしいは1.3倍）。最初にゴールした人から20秒で締め切る（迷路早抜けと同じ）。全員がゴールかあきらめたら1.5秒。
//   - 送るのはゴールした時間だけ（道筋を通ったかは確かめない。ほかの早押しと同じく各自の端末で測った ms を信じる）。
//   - ほかの人の玉の位置は手の一覧に入れず、送りっぱなし（o.stream）。0.2秒より短い間は1回にまとめる。CPU の玉は出さない。
//   - CPU は 1問目12秒・2問目18秒・3問目25秒を目安に（やさしい0.8倍・むずかしい1.4倍）、その0.6〜1.5倍でゴールする。1割の問題はあきらめる。
// 2026-11-24 の46回目の案（本人が選んだ。分かれ目は Claude の判断）:
//   - 詳細設定「動くじゃま」（鍵 bar。なし（最初）・あり）: 道の途中に、道を横切って左右へゆっくり動く棒（1問目1本・2問目2本・3問目3本）を置く。
//     棒は道の向きに長い丸い棒（長さ ます1つの幅の 0.24）。太さの半分は 道の太さ×0.85 − 玉の直径 で、棒が片側へ寄り切る前後（1往復のおよそ半分の時間）だけ反対側を玉が通れる。
//     置き場所は道の折れ線の1区間のまん中（いつもまっすぐな所）で、スタート・ゴールのますに続く区間には置かない（4×4 の短い道では旗のとなりの区間しか残らないことがあるので、旗のとなりにも置く）。置き場所と動き始めは道とは別の乱数で決める（道は なし のときと同じ）。
//     動きは「画面に出てからの時間」だけで決まる（1往復 3.2秒）。棒にさわったら壁と同じく戻る。指でつかんでいる玉に棒が来ても戻る。
//     指を離して止めている玉には当たらない（旗へ戻った玉に棒が重なると、つかむ前から何度も戻り続けるため。棒が離れてからつかめばよい）。CPU は1.15倍かかる。
//   - 詳細設定「戻る場所」（鍵 back。途中の旗（最初）・スタート）: 前に本人が承認した「旗まで戻る」を設定で外す案（最初の値は前の決まりのまま）。
//     スタートのときは旗を出さない（通っても意味がないため）。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open → close → shown → next …（迷路早抜けと同じ）
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'done', q, ms } / { p, t: 'pass', q }

import { mulberry32 } from './util.js';
import { since, scoreChips, leaders, winnersText, timeBar, afterBar, afterMs, afterOver, secText, SEAT_COLORS, cpuAt, fitInView } from './party.js';
import { pointsOf } from './make10.js';
import { play } from '../sound.js';

const READY_MS = 3000;
const SHOWN_MS = 4000;
const GRACE_MS = 1500;
const AFTER_MS = 20000;
export const GRIDS = [4, 5, 6];
const LIMITS = [45000, 60000, 75000];
const CPU_BASE = [12000, 18000, 25000];
const LEVELS = [['easy', 'やさしい（道が太い）'], ['normal', 'ふつう'], ['hard', 'むずかしい（道が細い）']];
const barOn = (r) => r.bar === 'on';
const toStart = (r) => r.back === 'start';
export const levelOf = (r) => (LEVELS.some(([v]) => v === r.level) ? r.level : 'normal');
export const WIDTH = { easy: 0.62, normal: 0.5, hard: 0.38 };
export const BALL = 0.09;
const GRAB = 0.45;
const STEP = 0.4;
export const W = 100;
const SEND_MS = 200;
const BAR_PERIOD = 3.2; // 動くじゃまの1往復（秒）
const BAR_LEN = 0.12; // 棒の半分の長さ（ます1つの幅に対して）

// 迷路の左上から右下への道筋（ますの番号の並び）
function pathOf(n, rnd) {
  const seen = new Set([0]);
  const prev = new Map();
  const stack = [0];
  while (stack.length) {
    const c = stack[stack.length - 1];
    const x = c % n, y = Math.floor(c / n);
    const nb = [];
    if (x > 0) nb.push(c - 1);
    if (x < n - 1) nb.push(c + 1);
    if (y > 0) nb.push(c - n);
    if (y < n - 1) nb.push(c + n);
    const open = nb.filter((t) => !seen.has(t));
    if (!open.length) { stack.pop(); continue; }
    const t = open[Math.floor(rnd() * open.length)];
    seen.add(t);
    prev.set(t, c);
    stack.push(t);
  }
  const out = [n * n - 1];
  while (out[0] !== 0) out.unshift(prev.get(out[0]));
  return out;
}

// 1問の道。pts = 道の中心の折れ線（ますの中心）、cps = 途中の旗の点の番号、u = ます1つの幅、w = 道の太さ、r = 玉の半径
// attempt は作り直しの回数（0 のときは前と同じ道）
export function makeCourse(seed, q, level, attempt = 0) {
  const n = GRIDS[q] ?? GRIDS[GRIDS.length - 1];
  const rnd = mulberry32((seed * 97 + q * 389 + 5 + attempt * 7919) >>> 0);
  const cells = pathOf(n, rnd);
  const u = W / n;
  const pts = cells.map((c) => [(c % n + 0.5) * u, (Math.floor(c / n) + 0.5) * u]);
  const len = pts.length;
  return { n, u, w: u * (WIDTH[level] ?? WIDTH.normal), r: u * BALL, pts, cps: [Math.floor(len / 3), Math.floor((2 * len) / 3)] };
}

// 道の長さ（中心の折れ線の長さ）
export const courseLen = (c) => (c.pts.length - 1) * c.u;
// 3問の道。あとの問題ほど長くする（遊び方の「だんだん長くなります」。前の問題より短ければ作り直す。2026-11-24 の Codex の点検のあと本人が推奨を承認）。
// 300回作り直しても長くならなければ、作った中でいちばん長いもの（種 0〜2999 では最多143回で見つかった。3000通りで0.2秒）
export function makeCourses(seed, level) {
  const out = [];
  for (let q = 0; q < GRIDS.length; q++) {
    const prev = q ? courseLen(out[q - 1]) : 0;
    let best = null;
    for (let a = 0; a < 300; a++) {
      const c = makeCourse(seed, q, level, a);
      if (!best || courseLen(c) > courseLen(best)) best = c;
      if (courseLen(c) > prev) break;
    }
    out.push(best);
  }
  return out;
}

// 点から折れ線までのいちばん近い距離
export function distTo(c, x, y) {
  let best = Infinity;
  for (let i = 0; i + 1 < c.pts.length; i++) {
    const [ax, ay] = c.pts[i], [bx, by] = c.pts[i + 1];
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
export const hitsWall = (c, x, y) => distTo(c, x, y) > c.w / 2 - c.r;

// 動くじゃまの棒。seg = 置く区間（pts[seg] → pts[seg + 1] のまん中）、ph = 動き始め（0〜1）
export function barsOf(seed, q, c) {
  const rnd = mulberry32((seed * 151 + q * 29 + 13) >>> 0);
  const last = c.pts.length - 1;
  const can = [];
  for (let j = 1; j + 1 < last; j++) can.push(j); // スタートとゴールのますに続く区間には置かない
  for (let i = can.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [can[i], can[k]] = [can[k], can[i]]; }
  return can.slice(0, q + 1).sort((a, b) => a - b).map((seg) => ({ seg, ph: Math.round(rnd() * 100) / 100 }));
}
// 棒の太さの半分（当たり判定）。画面の棒もこの2倍の太さで描く（2026-11-24 本人の選択「見た目を判定に合わせて太くする」。
// 前は判定の約半分の太さで描いていて、すき間が見えているのに当たった）。判定と描き方のどちらかだけを変えないこと
export const barHalf = (c) => Math.max(c.w * 0.2, c.w * 0.85 - 2 * c.r);
// 棒の位置: 中心（cx, cy）・道の向き（dx, dy。長さ1）・太さの半分 rb
export function barAt(c, b, sec) {
  const [ax, ay] = c.pts[b.seg], [bx, by] = c.pts[b.seg + 1];
  const dx = (bx - ax) / c.u, dy = (by - ay) / c.u;
  const off = (c.w / 2) * Math.sin(2 * Math.PI * (sec / BAR_PERIOD + b.ph));
  return { cx: (ax + bx) / 2 - dy * off, cy: (ay + by) / 2 + dx * off, dx, dy, rb: barHalf(c) };
}
// 玉（中心 x, y）が棒にさわっているか
export function hitsBar(c, bars, x, y, sec) {
  return bars.some((b) => {
    const p = barAt(c, b, sec);
    const h = c.u * BAR_LEN;
    const t = Math.max(-h, Math.min(h, (x - p.cx) * p.dx + (y - p.cy) * p.dy));
    return Math.hypot(x - p.cx - t * p.dx, y - p.cy - t * p.dy) < p.rb + c.r;
  });
}

const qKey = (s, q = s.q) => `iraira:${s.seed}:${levelOf(s.rules)}:${q}`;
const clone = (s) => ({ ...s, scores: s.scores.slice(), solved: s.solved.slice(), passed: s.passed.slice() });
const doneOf = (s, p) => s.solved[p] !== null || s.passed[p];
const limitOf = (s, q = s.q) => LIMITS[q] * (levelOf(s.rules) === 'hard' ? 1.3 : 1);

let loc = null; // この端末で動かしている玉 { key, x, y, cp, hits, grab, sent, marks }
// 指で隠れる所を、指の上の丸い窓に映す（2026-11-24 本人の選択。UI・UX の11回目。action-games.md）: 指で玉をつかんでいる間だけ、指の少し上に、玉のまわりを
// LENS_ZOOM 倍にした丸い窓を出す。盤のゲームの「小さいマスの拡大鏡」と同じ端末ごとの設定（main.js の viewPref.loupe。localStorage の bg-view）に従い、
// 指で触ったときだけ働く（マウスでは玉が隠れないので出さない）。窓の中身は、つかんだ時の道の写し（玉・棒・× だけ動かす）。
const LENS = 112; // 窓の直径（px）
const LENS_ZOOM = 2;
let lens = null; // { box, view, ball, bars }
const lensWanted = () => {
  try {
    const v = JSON.parse(localStorage.getItem('bg-view') || '{}').loupe;
    return typeof v === 'boolean' ? v : !!window.matchMedia?.('(pointer: coarse)').matches;
  } catch { return false; }
};
const dropLens = () => { lens?.box.remove(); lens = null; };
// つかんだ指を離したら窓を消す。盤の離した合図（pointerup）は、つかんでいる間に盤が作り直された・待合室へ移ったときには届かないので、
// 画面全体でも受ける（窓が待合室に残っていた。2026-11-24 の2回目の Codex の点検）
if (typeof window !== 'undefined') {
  for (const k of ['pointerup', 'pointercancel']) window.addEventListener(k, (e) => { if (lens && e.pointerId === lens.pid) dropLens(); });
}
let ui = null;
let fitKey = null; // 低い画面で道まで送ったのはどの問題か
const others = new Map(); // 席 → { key, x, y }（ほかの人の玉）
const cpuPlan = new Map();
let lastSend = 0, sendTimer = null;

export default {
  id: 'iraira',
  name: 'イライラ棒',
  icon: '💢',
  desc: 'くねくね道を、玉を壁にさわらせずにゴールまで運ぶ早さを競う',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'level', label: 'むずかしさ', desc: '道の太さ。細いほど壁にさわりやすい', def: 'normal', choices: LEVELS },
    { key: 'bar', label: '動くじゃま', desc: '道の途中に、道を横切って左右へ動く棒がある。棒が片側へ寄ったすきに通る', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'back', label: '戻る場所', desc: '壁にさわったときに戻る所。スタートにすると途中の旗が無くなる', def: 'flag', choices: [['flag', '途中の旗'], ['start', 'スタート']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { level: 'normal', ...rules };
    const qs = makeCourses(seed, levelOf(r));
    return {
      n, seed, rules: r, qs, q: -1, phase: 'ready',
      solved: Array(n).fill(null), passed: Array(n).fill(false), scores: Array(n).fill(0), last: null, log: [], step: 0,
    };
  },

  turn() { return null; },
  canAct(s) { return s.phase === 'open'; },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' ? 'question' : b.last?.winners.includes(me) ? 'correct' : 'pop';
    return m.p === me && m.t === 'done' ? 'goal' : 'pop';
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    if (s.phase === 'open') return `第${s.q + 1}問 / ${s.qs.length}`;
    return `第${s.q + 1}問の結果`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open') {
      if ([...Array(s.n).keys()].every((p) => doneOf(s, p))) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } };
      if (s.solved.some((v) => v !== null)) return { key: 'solved' + s.q, ms: afterMs(qKey(s), limitOf(s), AFTER_MS, GRACE_MS), move: { t: 'close' } };
      return { key: 'open' + s.q, ms: limitOf(s) + GRACE_MS, move: { t: 'close' } };
    }
    if (s.phase === 'shown') return { key: 'shown' + s.q, ms: SHOWN_MS, move: { t: 'next' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t === 'next' && (s0.phase === 'ready' || s0.phase === 'shown')) {
        const s = clone(s0);
        s.step += 1;
        if (s.q + 1 >= s.qs.length) { s.phase = 'end'; return s; }
        s.q += 1;
        s.phase = 'open';
        s.solved = Array(s.n).fill(null);
        s.passed = Array(s.n).fill(false);
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const times = s.solved.filter((v) => v !== null);
        const best = times.length ? Math.min(...times) : null;
        const winners = best === null ? [] : s.solved.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0);
        const pts = pointsOf(s.solved);
        pts.forEach((v, p) => { s.scores[p] += v; });
        s.last = { winners, pts };
        s.log = [...s0.log, { solved: s.solved.slice(), winners }];
        return s;
      }
      return null;
    }
    if (s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || doneOf(s0, m.p)) return null;
    if (m.t === 'pass') { const s = clone(s0); s.step += 1; s.passed[m.p] = true; return s; }
    if (m.t !== 'done' || typeof m.ms !== 'number' || !(m.ms >= 0) || m.ms > limitOf(s0) + 500) return null;
    const s = clone(s0);
    s.step += 1;
    s.solved[m.p] = Math.round(m.ms);
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' ? 300 : 500; },
  cpu(s, p, rules, took) {
    if (afterOver(qKey(s), AFTER_MS)) return null; // だれかが解いたあとの短い帯が0になったら答えない（締め切りの猶予の間に答えていた。2026-11-26 の Codex の点検）
    if (s.phase !== 'open' || doneOf(s, p)) return null;
    const key = qKey(s) + ':' + p;
    let plan = cpuPlan.get(key);
    if (!plan) {
      const lv = { easy: 0.8, normal: 1, hard: 1.4 }[levelOf(s.rules)] * (barOn(s.rules) ? 1.15 : 1);
      plan = { at: Math.min(limitOf(s) * 0.9, CPU_BASE[s.q] * lv * (0.6 + Math.random() * 0.9)), ok: Math.random() < 0.9, done: false };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 200) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    const t = since(qKey(s));
    if (plan.done || t < cpuAt(qKey(s), took, plan.at, limitOf(s))) return null;
    plan.done = true;
    return plan.ok ? { t: 'done', q: s.q, ms: Math.round(t) } : { t: 'pass', q: s.q };
  },

  // ほかの人の玉の位置（見た目だけ）
  onStream(d, from) {
    if (!d || typeof d.key !== 'string' || typeof d.x !== 'number' || typeof d.y !== 'number' || from < 0) return;
    others.set(from, { key: d.key, x: d.x, y: d.y });
    ui?.paintOthers?.();
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    // 同じ場面のうちは道と玉を作り直さず、点数の札だけ差し替える（引っぱっている指を切らないため。迷路早抜けと同じ）
    // だれかがゴールしたかは入れない（入れると、引っぱっている途中で道が作り直されて指が切れる。数字つなぎ早解きと同じ。残り時間の帯だけ替える）
    const mount = `${s.seed}:${s.q}:${s.phase}:${me}:${me !== null && doneOf(s, me)}:${!!o.canMove}`;
    const anySolved = s.solved.some((v) => v !== null);
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const extra = (p) => {
      if (s.phase === 'open') return s.solved[p] !== null ? '<span class="pt-ok">ゴール！</span>' : s.passed[p] ? '<span class="pt-ng">あきらめ</span>' : '';
      if (s.phase !== 'shown' || !s.last) return '';
      if (s.solved[p] !== null) return `<span class="pt-ok">○ ${secText(s.solved[p])} +${s.last.pts[p]}</span>`;
      return '<span class="pt-ng">―</span>';
    };
    const chips = scoreChips(o, s.scores, { won, extra, steady: true });
    chips.querySelectorAll('.cc-opp-name').forEach((el, p) => { el.style.borderBottom = `3px solid ${SEAT_COLORS[p % SEAT_COLORS.length]}`; });
    if (ui?.mount === mount && root.contains(ui.wrap)) {
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      ui.s = s;
      ui.bar?.(anySolved);
      ui.paintOthers?.(); // ゴール・あきらめた人の玉を消す
      return;
    }

    root.innerHTML = '';
    root.className = 'board kj irb';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    ui = { mount, wrap, chips, s };
    wrap.append(chips);
    root.append(wrap);
    if (s.phase === 'end') { wrap.append(this.review(s, me, o)); return; }
    const card = document.createElement('div');
    card.className = 'kj-card';
    wrap.append(card);
    if (s.phase === 'ready') {
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">玉を引っぱって 🏁 へ。壁にさわったら ${toStart(s.rules) ? 'スタート' : '🚩'} まで戻る・全${s.qs.length}問</div>`;
      return;
    }
    const key = qKey(s);
    const limit = limitOf(s);
    if (s.phase === 'open') {
      since(key);
      // 「だれかがゴール！」の行はいつも場所を取っておき、見せるかどうかだけを替える（行が足されると道が下へずれ、引っぱっている玉が壁にさわるため。
      // 2026-11-24 の Codex の点検。抜けた数さがしと同じ形）。帯は timeBar と afterBar で同じ高さ
      const line = Object.assign(document.createElement('div'), { className: 'kj-sub', textContent: 'だれかがゴール！ もうすぐ締め切り' });
      const slot = document.createElement('div');
      card.append(line, slot);
      let was = null;
      ui.bar = (any) => {
        if (any === was) return;
        was = any;
        line.style.visibility = any ? '' : 'hidden';
        slot.replaceChildren(any ? afterBar(key, limit, AFTER_MS) : timeBar(key, limit, { secs: true }));
      };
      ui.bar(anySolved);
    } else {
      const t = document.createElement('div');
      t.className = 'kj-sub';
      t.textContent = s.last.winners.length ? `いちばん速かったのは ${s.last.winners.map((p) => (p === me ? 'あなた' : o.names[p])).join('・')}` : 'だれもゴールできませんでした';
      card.append(t);
    }

    const c = s.qs[s.q];
    const [sx, sy] = c.pts[0];
    const [gx, gy] = c.pts[c.pts.length - 1];
    if (loc?.key !== key) loc = { key, x: sx, y: sy, cp: -1, hits: 0, grab: false, sent: false, marks: [] };
    dropLens();
    loc.grab = false; // 作り直した道では、もう一度玉に触れてから動かす
    const playing = s.phase === 'open' && me !== null && o.canMove && !doneOf(s, me) && !loc.sent;
    const ns = 'http://www.w3.org/2000/svg';
    const bars = barOn(s.rules) ? barsOf(s.seed, s.q, c) : [];
    const flags = toStart(s.rules) ? [] : c.cps;
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${W}`);
    svg.setAttribute('class', 'irb-fig' + (playing ? ' live' : ''));
    const d = 'M' + c.pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' L');
    const flag = (x, y, t, cls) => `<text class="${cls}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${(c.u * 0.42).toFixed(2)}" text-anchor="middle" dominant-baseline="central">${t}</text>`;
    svg.innerHTML = `<rect class="irb-wall" x="0" y="0" width="${W}" height="${W}" rx="3"/>`
      + `<path class="irb-edge" d="${d}" stroke-width="${(c.w + 1.2).toFixed(2)}"/>`
      + `<path class="irb-road" d="${d}" stroke-width="${c.w.toFixed(2)}"/>`
      + `<circle class="irb-start" cx="${sx}" cy="${sy}" r="${(c.w * 0.42).toFixed(2)}"/>`
      + flags.map((i) => flag(c.pts[i][0], c.pts[i][1], '🚩', 'irb-cp')).join('')
      + bars.map(() => `<line class="irb-bar" stroke-width="${(2 * barHalf(c)).toFixed(2)}"/>`).join('')
      + flag(gx, gy, '🏁', 'irb-goal')
      + '<g class="irb-others"></g>'
      + `<circle class="irb-ball" r="${c.r.toFixed(2)}"/>`;
    const ball = svg.querySelector('.irb-ball');
    // さわった所に × が残る（2026-11-24 本人の選択。UI・UX の11回目）: 壁や棒にさわった場所に薄い × を残す（自分の画面だけ。その問題の間）
    const marksG = document.createElementNS(ns, 'g');
    marksG.setAttribute('class', 'irb-marks');
    svg.insertBefore(marksG, ball);
    const markEl = (m) => {
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', m[0].toFixed(2));
      t.setAttribute('y', m[1].toFixed(2));
      t.setAttribute('font-size', (c.u * 0.34).toFixed(2));
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('dominant-baseline', 'central');
      t.textContent = '×';
      return t;
    };
    for (const m of loc.marks ?? []) marksG.append(markEl(m));
    const barEls = [...svg.querySelectorAll('.irb-bar')];
    const othersG = svg.querySelector('.irb-others');
    if (me !== null) ball.setAttribute('fill', SEAT_COLORS[me % SEAT_COLORS.length]);
    else ball.style.display = 'none';
    const note = document.createElement('p');
    note.className = 'cc-log';
    const says = () => {
      if (s.phase !== 'open') return '';
      if (me === null) return '観戦中';
      if (s.solved[me] !== null) return `ゴール！（${secText(s.solved[me])}）ほかの人を待っています`;
      if (s.passed[me]) return 'あきらめました。ほかの人を待っています';
      const h = loc.hits ? `　💥 さわった回数 ${loc.hits}` : '';
      return (loc.grab ? '🏁 まで運ぼう' : '玉に触れて、引っぱって動かす') + h;
    };
    const paintBall = () => {
      const done = me !== null && s.solved[me] !== null;
      ball.setAttribute('cx', (done ? gx : loc.x).toFixed(2));
      ball.setAttribute('cy', (done ? gy : loc.y).toFixed(2));
      ball.classList.toggle('grab', loc.grab);
      if (lens) { if (!loc.grab) dropLens(); else { lens.ball.setAttribute('cx', loc.x.toFixed(2)); lens.ball.setAttribute('cy', loc.y.toFixed(2)); } }
      note.textContent = says();
    };
    const paintOthers = () => {
      if (!othersG.isConnected && othersG.dataset.on) return;
      othersG.dataset.on = '1';
      othersG.innerHTML = '';
      const now = ui.s; // 道を作り直さずに描き直すときも、いまの局面で見る
      for (const [p, v] of others) {
        if (v.key !== key || p === me || p >= now.n || doneOf(now, p)) continue;
        const e = document.createElementNS(ns, 'circle');
        e.setAttribute('cx', v.x.toFixed(2));
        e.setAttribute('cy', v.y.toFixed(2));
        e.setAttribute('r', (c.r * 0.85).toFixed(2));
        e.setAttribute('fill', SEAT_COLORS[p % SEAT_COLORS.length]);
        othersG.append(e);
      }
    };
    ui.paintOthers = paintOthers;
    const sendPos = () => {
      const go = () => { lastSend = performance.now(); sendTimer = null; o.stream?.({ key, x: Math.round(loc.x * 10) / 10, y: Math.round(loc.y * 10) / 10 }); };
      if (sendTimer) return;
      const wait = SEND_MS - (performance.now() - lastSend);
      if (wait <= 0) go(); else sendTimer = setTimeout(go, wait);
    };
    const near = (x, y, px, py) => Math.hypot(x - px, y - py) <= c.w / 2;
    const finish = () => {
      if (loc.sent) return;
      const ms = Math.round(since(key));
      if (ms >= limit || afterOver(key, AFTER_MS)) return;
      loc.sent = true;
      loc.grab = false;
      o.onMove({ t: 'done', q: s.q, ms });
    };
    const crash = (hx = loc.x, hy = loc.y) => {
      loc.hits += 1;
      loc.grab = false;
      (loc.marks ??= []).push([hx, hy]);
      marksG.append(markEl([hx, hy]));
      const back = loc.cp >= 0 && flags.length ? c.pts[c.cps[loc.cp]] : c.pts[0];
      loc.x = back[0];
      loc.y = back[1];
      svg.classList.remove('crash');
      void svg.getBoundingClientRect(); // 光らせる動きを最初からやり直す
      svg.classList.add('crash');
      play('wrong', 0.5);
    };
    // 玉を指の位置へ少しずつ進め、そのたびに壁と旗とゴールを確かめる
    const moveTo = (tx, ty) => {
      const dist = Math.hypot(tx - loc.x, ty - loc.y);
      const k = Math.max(1, Math.ceil(dist / STEP));
      const x0 = loc.x, y0 = loc.y;
      for (let i = 1; i <= k; i++) {
        const x = x0 + ((tx - x0) * i) / k, y = y0 + ((ty - y0) * i) / k;
        if (hitsWall(c, x, y) || (bars.length && hitsBar(c, bars, x, y, since(key) / 1000))) { crash(x, y); return; }
        loc.x = x;
        loc.y = y;
        c.cps.forEach((pi, j) => { if (j > loc.cp && near(x, y, ...c.pts[pi])) loc.cp = j; });
        if (near(x, y, gx, gy)) { finish(); return; }
      }
    };
    const at = (e) => {
      const r = svg.getBoundingClientRect();
      return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * W];
    };
    // 丸い窓を指の少し上に置く（上に入らなければ指の横）。映すのは玉のまわり
    const placeLens = (e) => {
      if (!lens) return;
      const r = svg.getBoundingClientRect();
      const v = (W * LENS) / r.width / LENS_ZOOM;
      lens.view.setAttribute('viewBox', `${(loc.x - v / 2).toFixed(2)} ${(loc.y - v / 2).toFixed(2)} ${v.toFixed(2)} ${v.toFixed(2)}`);
      let left = e.clientX - LENS / 2; let top = e.clientY - LENS - 46;
      if (top < 4) { top = Math.max(4, e.clientY - LENS / 2); left = e.clientX > window.innerWidth / 2 ? e.clientX - LENS - 56 : e.clientX + 56; }
      lens.box.style.left = Math.max(4, Math.min(window.innerWidth - LENS - 4, left)) + 'px';
      lens.box.style.top = top + 'px';
    };
    if (playing) {
      // 玉をつかんだ指（pointerId）だけで動かす。ほかの指が触れても動かさず、ほかの指を離してもつかみは切らない（2026-11-24 の Codex の点検）。
      // 玉の上を押し直したときだけ、その指に持ち替える（離した合図を取り逃がして、つかんだままに見えるときも押し直せるように）
      svg.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || loc.sent || since(key) >= limit) return;
        const [x, y] = at(e);
        if (Math.hypot(x - loc.x, y - loc.y) > c.u * GRAB) return;
        e.preventDefault();
        loc.grab = true;
        loc.pid = e.pointerId;
        try { svg.setPointerCapture?.(e.pointerId); } catch { /* 指の番号が古いときは捕まえずに続ける */ }
        dropLens();
        if (e.pointerType === 'touch' && lensWanted()) {
          const box = document.createElement('div');
          box.className = 'irb-lens';
          const view = svg.cloneNode(true);
          view.setAttribute('class', 'irb-lens-view');
          box.append(view);
          document.body.append(box);
          lens = { box, view, pid: e.pointerId, ball: view.querySelector('.irb-ball'), bars: [...view.querySelectorAll('.irb-bar')] };
          placeLens(e);
        }
        paintBall();
      });
      svg.addEventListener('pointermove', (e) => {
        if (!loc.grab || loc.sent || e.pointerId !== loc.pid) return;
        if (since(key) >= limit) { loc.grab = false; paintBall(); return; }
        moveTo(...at(e));
        placeLens(e);
        paintBall();
        sendPos();
      });
      const stop = (e) => { if (loc.grab && e.pointerId === loc.pid) { loc.grab = false; paintBall(); } };
      svg.addEventListener('pointerup', stop);
      svg.addEventListener('pointercancel', stop);
    }
    // 動くじゃまの棒を描き替えごとに動かす。つかんでいる玉に棒が来たら戻る（止めている玉には当たらない）
    if (bars.length) {
      const tick = () => {
        if (!svg.isConnected && svg.dataset.on) return;
        svg.dataset.on = '1';
        const sec = since(key) / 1000;
        bars.forEach((b, i) => {
          const p = barAt(c, b, sec);
          const h = c.u * BAR_LEN;
          barEls[i].setAttribute('x1', (p.cx - p.dx * h).toFixed(2));
          barEls[i].setAttribute('y1', (p.cy - p.dy * h).toFixed(2));
          barEls[i].setAttribute('x2', (p.cx + p.dx * h).toFixed(2));
          barEls[i].setAttribute('y2', (p.cy + p.dy * h).toFixed(2));
          if (lens?.bars[i]) for (const a of ['x1', 'y1', 'x2', 'y2']) lens.bars[i].setAttribute(a, barEls[i].getAttribute(a));
        });
        // 戻った位置も送る（指を止めたまま棒に当たると、ほかの人の画面で玉が当たる前の位置に残っていた。2026-11-24 の2回目の Codex の点検）
        if (playing && loc.grab && !loc.sent && since(key) < limit && hitsBar(c, bars, loc.x, loc.y, sec)) { crash(); paintBall(); sendPos(); }
        requestAnimationFrame(tick);
      };
      tick();
    }
    card.append(svg);
    wrap.append(note);
    if (playing) {
      const pass = document.createElement('button');
      pass.type = 'button';
      pass.className = 'btn ghost kj-pass';
      pass.textContent = 'あきらめる（この問題をとばす）';
      pass.onclick = () => { pass.disabled = true; loc.grab = false; o.onMove({ t: 'pass', q: s.q }); };
      wrap.append(pass);
      if (fitKey !== key) { fitKey = key; fitInView(svg, pass); } // 低い画面でも道が全部見えるように（1問に1回だけ）
    }
    paintBall();
    paintOthers();
  },

  review(s, me, o) {
    const box = document.createElement('details');
    box.className = 'kj-review mk-review';
    box.open = true;
    const sum = document.createElement('summary');
    sum.textContent = `📝 ふりかえり（全${s.log.length}問）`;
    const list = document.createElement('ol');
    s.log.forEach((x, q) => {
      const li = document.createElement('li');
      const fast = x.winners.map((p) => (p === me ? 'あなた' : o.names?.[p] ?? ''));
      const mine = me === null ? '' : x.solved[me] !== null ? `⭕ ${secText(x.solved[me])}` : '❌';
      const sp = (t, c = '') => { const e = document.createElement('span'); e.textContent = t; if (c) e.className = c; return e; };
      li.append(sp(String(q + 1), 'mk-rv-n'), sp(`${GRIDS[q]}×${GRIDS[q]} の道`), sp(mine), sp(fast.length ? '⚡' + fast.join('・') : '―', 'mk-rv-who'));
      list.append(li);
    });
    box.append(sum, list);
    return box;
  },
};
