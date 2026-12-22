// 競馬の予想。馬の調子と得意なコースを見て、全員が同時に持ち点を賭ける。みんなが賭けた馬ほど当たっても少ししか増えない。2〜10人・足りない分は CPU。
// 2026-12-22 本人の決定（Claude が出した案から本人が選んだ。選び方は docs/出した案の一覧.md）:
//   - 1レース6頭。何頭にでも好きな数だけ分けて賭け、1着の馬の分だけが増える。みんなが賭けた馬ほど増え方が少なく、人気のない馬は大きく増える。
//   - レースが始まったら見て応援するだけ（途中の賭け足しは無し）。最後の直線の追い込みを山場にする。
//   - レースごとに全員が10点もらえる（0点になっても最後まで賭けられる）。1局は5レース（最初の値）。
//   - 馬の調子と得意なコースは「ほどほど」に当てになる（いちばん条件の良い馬が勝つのは3回に1回ほど）。
//   - レースの見え方は「横から・カメラが追う」（絵は keiba-draw.js）。
// Claude の判断:
//   - 最初の持ち点は100点。10点は2レース目から、賭ける前に配る。賭けるのは画面の中の点だけ（お金に見える言葉・絵にしない）。
//   - 6頭は1局の間ずっと同じ馬。得意は 芝か砂・短いか長い の2つで、変わらない（3頭ずつ）。レースごとに変わるのはコースと調子（5段階）。
//   - 勝ちやすさ: 調子（0〜4）×2 ＋ 芝か砂が合えば3 ＋ 距離が合えば3 の合計を WEIGHT の重みにして、くじで1着から順に決める（全部整数の表）。
//     いちばん重い馬の1着は約33%（tools/test-logic.mjs が見ている）。
//   - 倍率 ＝（全員の賭けた合計 ＋ 6×b）÷（その馬への合計 ＋ b）を 0.1 倍で切り捨て（いちばん低くて1.1倍）。b は賭ける前の全員の持ち点の合計の20分の1（10点以上）。
//     b が無いと、2人が同じ馬に賭けたときに増えない・だれも賭けない馬の倍率が決まらないため。もらえる点は 賭けた点 × 倍率（端数切り捨て）。
//   - 賭ける時間は45秒。「これで決まり」を押さなかった人は、時間が来たときの画面の賭け方をその人の画面が送る。全員が決めたら0.7秒で締め切る。1点も賭けなくてもよい。
//   - 締め切ってから5秒、だれがどの馬に賭けたかと倍率を見せてからスタート。ゴールの後は「ゴールの瞬間」の絵で止めて8秒見せる。
//   - 詳細設定「レースの数」（鍵は rounds）: 3・5（最初）・8。長さなので、おまかせでは抽選しない（main.js の KEEP_KEYS の rounds）。
//   - 勝ちは最後の持ち点がいちばん多い人。同じ点は同じ順位。
//   - CPU（弱め）は勝ちやすさをぼんやりとだけ見て1〜3頭に持ち点の2〜5割を賭ける。ほかの人の賭け方は読まない。
//   - 着順は種から決まり、全員の端末が知っている（手札と同じ簡易の隠し方）。もらえる点は、レースが終わる手（done）まで持ち点に足さない（先に足すと点数の札で1着が分かる）。
// 進行（ホストが時間を計って p = -1 の手を足す）: bet → close → open → run → run → done →（shown → next → bet …）→ end
// 手: { p, t: 'bet', r: 何レース目, b: [6頭それぞれに賭ける点] } / { p: -1, t: 'close' | 'run' | 'done' | 'next' }

import { mulberry32, shuffle } from './util.js';
import { scoreChips, since, leaders, winnersText, timeBar, SEAT_COLORS } from './party.js';
import { play } from '../sound.js';
import { drawRace, drawHorse, racePlan, raceMs, goalMs, CAPS, CAP_INK, GATE_MS } from './keiba-draw.js';

export const HORSES = 6;
export const START = 100;
export const BONUS = 10;
export const BET_MS = 45000;
const ALL_MS = 700, OPEN_MS = 5000, SHOWN_MS = 8000;
const ROUNDS = [[3, '3レース'], [5, '5レース'], [8, '8レース']];
const roundsOf = (r) => (ROUNDS.some(([v]) => v === Number(r?.rounds)) ? Number(r.rounds) : 5);
const STEPS = [1, 5, 10, 50];
export const WEIGHT = [10, 12, 14, 17, 21, 25, 30, 36, 43, 52, 62, 74, 89, 107, 128]; // 1つ上がるごとに約1.2倍
const CONDS = [['⬇', '絶不調'], ['↘', '不調'], ['➡', 'ふつう'], ['↗', '好調'], ['⬆', '絶好調']];
const NAMES = ['オニギリダッシュ', 'ネボスケキング', 'プリンアラモード', 'カミナリサンダル', 'モチモチロケット', 'ドラヤキターボ', 'マイペースヒメ', 'ヒルネノオウジャ', 'カツオブシエース',
  'スイカジェット', 'ポンポコスター', 'タコヤキアラシ', 'ニンジンマッテル', 'ツマミグイ', 'ユウヤケランナー', 'コタツデミカン', 'ゲタバキライダー', 'ワタアメクラウド', 'アサネボウズ', 'ハラペコライナー',
  'ミソシルブラザー', 'ヨリミチダイスキ', 'ホットケーキマン', 'ゴハンオカワリ'];
const surfName = (s) => (s === 'grass' ? '芝' : '砂');
const distName = (l) => (l ? '長い' : '短い');

// 1局の6頭
export function makeHorses(seed) {
  const rnd = mulberry32((seed ^ 0x3c6ef372) >>> 0);
  const names = shuffle(NAMES, rnd);
  const surf = shuffle(['grass', 'grass', 'grass', 'dirt', 'dirt', 'dirt'], rnd);
  const long = shuffle([true, true, true, false, false, false], rnd);
  return Array.from({ length: HORSES }, (_, i) => ({ name: names[i], surf: surf[i], long: long[i] }));
}
const raceRnd = (seed, round, k) => mulberry32((seed ^ Math.imul(round * 4 + k + 7, 0x9e3779b1)) >>> 0);
// 何レース目のコースと、馬ごとの調子
export function makeRace(seed, round) {
  const rnd = raceRnd(seed, round, 0);
  return { surf: rnd() < 0.5 ? 'grass' : 'dirt', long: rnd() < 0.5, cond: Array.from({ length: HORSES }, () => Math.floor(rnd() * 5)) };
}
export const weightOf = (horse, race, h) => WEIGHT[race.cond[h] * 2 + (horse.surf === race.surf ? 3 : 0) + (horse.long === race.long ? 3 : 0)];
// 着順（1着から）
export function makeOrder(seed, round, horses, race) {
  const rnd = raceRnd(seed, round, 1);
  const left = horses.map((x, h) => [h, weightOf(x, race, h)]);
  const order = [];
  while (left.length) {
    let r = Math.floor(rnd() * left.reduce((a, x) => a + x[1], 0));
    let i = 0;
    while (r >= left[i][1]) { r -= left[i][1]; i += 1; }
    order.push(left.splice(i, 1)[0][0]);
  }
  return order;
}
// 馬ごとの倍率（10倍した整数）。total = 賭ける前の全員の持ち点の合計
export function oddsOf(bets, total) {
  const b = Math.max(10, Math.floor(total / 20));
  const on = Array.from({ length: HORSES }, (_, h) => bets.reduce((a, x) => a + x[h], 0));
  const all = on.reduce((a, x) => a + x, 0) + HORSES * b;
  return on.map((v) => Math.max(11, Math.floor((all * 10) / (v + b))));
}
export const oddsText = (o) => `${Math.floor(o / 10)}.${o % 10}倍`;

const sum = (a) => a.reduce((x, y) => x + y, 0);
const clone = (s) => ({ ...s, pts: s.pts.slice(), bets: s.bets.slice() });
const cpuPlan = new Map();
function cpuBet(s, p) {
  const look = s.horses.map((x, h) => weightOf(x, s.race, h) * (0.5 + Math.random()));
  const pick = look.map((_, h) => h).sort((a, b) => look[b] - look[a]).slice(0, 1 + Math.floor(Math.random() * 3));
  const b = Array(HORSES).fill(0);
  const use = Math.floor(s.pts[p] * (0.2 + Math.random() * 0.3));
  pick.forEach((h) => { b[h] = Math.floor(use / pick.length); });
  if (!sum(b) && s.pts[p] > 0) b[pick[0]] = 1;
  return b;
}

/* ---------- 画面 ---------- */

const drafts = new Map(); // 決める前の賭け方（描き直しても残す）。鍵 → { b, step, sent }
function draftOf(key) {
  if (!drafts.has(key)) { drafts.set(key, { b: Array(HORSES).fill(0), step: 10, sent: false }); if (drafts.size > 20) drafts.delete(drafts.keys().next().value); }
  return drafts.get(key);
}
const played = new Map(); // レースごとに鳴らした音（描き直しで2回鳴らさない）
function playedOf(key) {
  if (!played.has(key)) { played.set(key, new Set()); if (played.size > 20) played.delete(played.keys().next().value); }
  return played.get(key);
}
const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function numBadge(h) {
  const e = mk('span', 'kba-num', String(h + 1));
  e.style.background = CAPS[h];
  e.style.color = CAP_INK[h];
  return e;
}
function horsePic(h) {
  const c = mk('canvas', 'kba-pic');
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  c.width = Math.round(58 * dpr); c.height = Math.round(50 * dpr);
  const g = c.getContext('2d');
  g.scale(dpr, dpr);
  drawHorse(g, h, 55, 48, 53, 0, 0);
  return c;
}
function courseHead(s) {
  const e = mk('div', 'kba-course');
  e.append(mk('b', '', `第${s.round + 1}レース`), mk('span', `kba-tag on ${s.race.surf}`, surfName(s.race.surf)), mk('span', 'kba-tag on', `${distName(s.race.long)}距離`));
  return e;
}

export default {
  id: 'keiba',
  name: '競馬の予想',
  icon: '🏇',
  desc: '6頭の馬の調子を見て、みんなで同時に持ち点を賭ける。人気のない馬ほど大きく増える',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'rounds', label: 'レースの数', desc: '全部のレースが終わったとき、持ち点のいちばん多い人の勝ち', def: 5, choices: ROUNDS },
  ],

  init(n, seed, { rules = {} } = {}) {
    return { n, seed, rules: { rounds: 5, ...rules }, round: 0, phase: 'bet', horses: makeHorses(seed), race: makeRace(seed, 0), pts: Array(n).fill(START), bets: Array(n).fill(null), last: null, log: [], step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'bet' && s.bets[p] === null; },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.pts), scores: s.pts.slice() } : null; },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    const r = `第${s.round + 1}レース / ${roundsOf(s.rules)}・`;
    if (s.phase === 'bet') return `${r}どの馬に賭ける？`;
    if (s.phase === 'open') return `${r}まもなくスタート`;
    if (s.phase === 'run') return `${r}🏇 レース中`;
    if (s.phase === 'shown') return `${r}まもなく次のレース`;
    return '';
  },
  sound(a, b, m, me) {
    if (m.p !== -1) return m.p === me ? 'chip' : null;
    if (m.t === 'close') return 'flip';
    if (m.t === 'done') return me >= 0 && b.last.gain[me] > 0 ? 'correct' : null;
    return m.t === 'next' ? 'question' : null;
  },
  trail(s) { return (s.phase === 'bet' && s.round === 0) || s.phase === 'shown' || s.phase === 'end' ? s.pts : null; }, // 賭けて減った途中の点は線に入れない

  referee(s) {
    if (s.phase === 'bet') {
      if (s.bets.every((v) => v !== null)) return { key: 'all' + s.round, ms: ALL_MS, move: { t: 'close' } };
      return { key: 'bet' + s.round, ms: BET_MS + 1500, move: { t: 'close' } }; // 1.5秒は、時間が来た画面が送る賭け方が届くまでの猶予
    }
    if (s.phase === 'open') return { key: 'open' + s.round, ms: OPEN_MS, move: { t: 'run' } };
    if (s.phase === 'run') return { key: 'run' + s.round, ms: raceMs(s.race.long) + 400, move: { t: 'done' } };
    if (s.phase === 'shown') return { key: 'shown' + s.round, ms: SHOWN_MS, move: { t: 'next' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      const s = clone(s0);
      s.step += 1;
      if (m.t === 'close' && s0.phase === 'bet') {
        s.bets = s.bets.map((b) => b ?? Array(HORSES).fill(0));
        const odds = oddsOf(s.bets, sum(s0.pts));
        const order = makeOrder(s.seed, s.round, s.horses, s.race);
        s.pts = s.pts.map((v, p) => v - sum(s.bets[p]));
        s.last = { bets: s.bets, odds, order, gain: s.bets.map((b) => Math.floor((b[order[0]] * odds[order[0]]) / 10)) };
        s.phase = 'open';
        return s;
      }
      if (m.t === 'run' && s0.phase === 'open') { s.phase = 'run'; return s; }
      if (m.t === 'done' && s0.phase === 'run') {
        s.pts = s.pts.map((v, p) => v + s.last.gain[p]);
        s.log = [...s0.log, { ...s.last, race: s.race }];
        s.phase = s.round + 1 >= roundsOf(s.rules) ? 'end' : 'shown';
        return s;
      }
      if (m.t === 'next' && s0.phase === 'shown') {
        s.round += 1;
        s.phase = 'bet';
        s.race = makeRace(s.seed, s.round);
        s.pts = s.pts.map((v) => v + BONUS);
        s.bets = Array(s.n).fill(null);
        s.last = null;
        return s;
      }
      return null;
    }
    if (m.t !== 'bet' || m.r !== s0.round || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || !this.canAct(s0, m.p)) return null;
    if (!Array.isArray(m.b) || m.b.length !== HORSES || !m.b.every((v) => Number.isInteger(v) && v >= 0) || sum(m.b) > s0.pts[m.p]) return null;
    const s = clone(s0);
    s.step += 1;
    s.bets[m.p] = m.b.slice();
    return s;
  },

  cpuDelay() { return 300; },
  cpu(s, p) {
    if (!this.canAct(s, p)) return null;
    const key = `keiba:${s.seed}:${s.round}`;
    let plan = cpuPlan.get(key + ':' + p);
    if (!plan) {
      plan = { at: 2500 + Math.random() * 6000, b: cpuBet(s, p) };
      cpuPlan.set(key + ':' + p, plan);
      if (cpuPlan.size > 200) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    return since(key) >= plan.at ? { t: 'bet', r: s.round, b: plan.b } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const view = o.me >= 0 ? o.me : null; // 観戦で見ている人の賭け方も光らせる
    const colors = Array.from({ length: s.n }, (_, p) => SEAT_COLORS[p % SEAT_COLORS.length]);
    const res = this.result(s);
    const over = s.phase === 'shown' || s.phase === 'end';
    root.innerHTML = '';
    root.className = 'board kba';
    const wrap = mk('div', 'kj-wrap');
    root.append(wrap);
    const extra = (p) => {
      if (s.phase === 'bet') return s.bets[p] !== null ? '<span class="pt-ok">✔</span>' : '';
      return `<span class="kba-put">賭け ${sum(s.last.bets[p])}</span>`;
    };
    const chips = scoreChips(o, s.pts, { won: res ? res.winners : [], extra, steady: true });
    [...chips.children].forEach((c, p) => c.style.setProperty('--seat', colors[p])); // 賭けの札・▼ と同じ色の線
    wrap.append(chips);
    wrap.append(courseHead(s));
    if (s.phase === 'bet') this.renderBet(wrap, s, o, me);
    else this.renderRace(wrap, s, o, view, colors, over);
  },

  renderBet(wrap, s, o, me) {
    const key = `keiba:${s.seed}:${s.round}`;
    since(key);
    wrap.append(timeBar(key, BET_MS));
    const d = draftOf(`${key}:${o.me}`);
    const mine = me === null ? null : s.bets[me];
    const can = me !== null && mine === null && o.canMove && !d.sent;
    const shown = mine ?? d.b;
    const have = me === null ? 0 : s.pts[me];
    const list = mk('div', 'kba-list');
    const amounts = [], minus = [], plus = [];
    s.horses.forEach((x, h) => {
      const row = mk('div', 'kba-row');
      const info = mk('div', 'kba-info');
      const top = mk('div', 'kba-name');
      top.append(numBadge(h), mk('b', '', x.name));
      const sub = mk('div', 'kba-sub');
      const c = s.race.cond[h];
      sub.append(mk('span', `kba-cond k${c}`, `${CONDS[c][0]} ${CONDS[c][1]}`),
        mk('span', `kba-tag ${x.surf === s.race.surf ? 'on ' + x.surf : ''}`, surfName(x.surf)), mk('span', `kba-tag ${x.long === s.race.long ? 'on' : ''}`, distName(x.long)));
      const past = s.log.map((r) => r.order.indexOf(h) + 1);
      if (past.length) sub.append(mk('span', 'kba-past', `前${past.at(-1)}着`));
      info.append(top, sub);
      row.append(horsePic(h), info);
      if (me !== null) {
        const box = mk('div', 'kba-bet');
        const a = mk('button', 'kba-pm', '−'), n = mk('b', 'kba-amt'), b = mk('button', 'kba-pm', '＋');
        a.type = b.type = 'button';
        a.setAttribute('aria-label', `${h + 1}番を減らす`); b.setAttribute('aria-label', `${h + 1}番に賭ける`);
        a.onclick = () => { d.b[h] = Math.max(0, d.b[h] - d.step); paint(); };
        b.onclick = () => { d.b[h] += Math.min(d.step, have - sum(d.b)); play('chip', 0.5); paint(); };
        amounts.push(n); minus.push(a); plus.push(b);
        box.append(a, n, b);
        row.append(box);
      }
      list.append(row);
    });
    wrap.append(list);
    if (me === null) { wrap.append(mk('p', 'cc-log', 'みんなが賭ける馬を選んでいます')); return; }
    const foot = mk('div', 'kba-foot');
    const left = mk('span', 'kba-left');
    const steps = mk('div', 'kba-steps');
    const stepBtns = STEPS.map((v) => { const b = mk('button', 'kba-step', String(v)); b.type = 'button'; b.onclick = () => { d.step = v; paint(); }; steps.append(b); return b; });
    const go = mk('button', 'btn kba-go', 'これで決まり');
    go.type = 'button';
    const send = () => {
      if (d.sent || !go.isConnected) return;
      d.sent = true;
      o.onMove({ t: 'bet', r: s.round, b: d.b.slice() });
      paint();
    };
    go.onclick = send;
    foot.append(left, steps, go);
    wrap.append(foot);
    const paint = () => {
      const now = can && !d.sent;
      const rest = have - sum(shown);
      amounts.forEach((n, h) => { n.textContent = String(shown[h]); n.classList.toggle('some', shown[h] > 0); minus[h].disabled = !now || !shown[h]; plus[h].disabled = !now || rest <= 0; });
      left.innerHTML = `残り <b>${rest}</b>点`;
      stepBtns.forEach((b, i) => { b.classList.toggle('sel', STEPS[i] === d.step); b.disabled = !now; });
      go.disabled = !now;
      go.textContent = now ? (sum(shown) ? 'これで決まり' : '賭けずに見る') : 'みんなを待っています…';
    };
    paint();
    if (can) setTimeout(send, Math.max(0, BET_MS - since(key))); // 時間が来たら、いまの賭け方のまま送る（描き直されたら古い方は go が画面に無いので送らない）
  },

  renderRace(wrap, s, o, view, colors, over) {
    const { odds, bets, order, gain } = s.last;
    const plan = racePlan(s.seed, s.round, order, s.race.long);
    const marks = s.horses.map((_, h) => bets.map((b, p) => (b[h] ? { color: colors[p], me: p === view } : null)).filter(Boolean));
    const stage = mk('div', `kba-stage${over ? ' photo' : ''}`);
    const cv = mk('canvas');
    stage.append(cv);
    if (over) stage.append(mk('span', 'kba-photo', 'ゴールの瞬間'));
    wrap.append(stage);
    const key = `keiba:run:${s.seed}:${s.round}`;
    const heard = playedOf(key);
    const loop = () => {
      if (!cv.isConnected && cv.dataset.on) return;
      cv.dataset.on = '1';
      const W = stage.clientWidth || 320, H = Math.round(W * 0.72), dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.height = H + 'px'; }
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const ms = s.phase === 'run' ? since(key) : over ? goalMs(plan) : 0;
      if (s.phase === 'run') {
        for (const [name, at, snd, vol] of [['gate', GATE_MS, 'drop', 0.7], ['goal', goalMs(plan), 'goal', 0.7]]) if (ms >= at && !heard.has(name)) { heard.add(name); if (ms - at < 500) play(snd, vol); }
      }
      drawRace(g, W, H, plan, ms, { surf: s.race.surf, marks });
      if (s.phase === 'run') requestAnimationFrame(loop);
    };
    loop();
    if (s.phase !== 'run') requestAnimationFrame(loop); // 止まった絵も、画面に付いて幅が決まってからもう一度描く

    const grid = mk('div', 'kba-grid');
    const show = over ? order : s.horses.map((_, h) => h); // 終わったら着順に並べる
    show.forEach((h, i) => {
      const card = mk('div', `kba-card${over && i === 0 ? ' win' : ''}${view !== null && bets[view][h] ? ' mine' : ''}`);
      const top = mk('div', 'kba-ct');
      if (over) top.append(mk('span', 'kba-place', `${i + 1}着`));
      top.append(numBadge(h), mk('b', 'kba-odds', oddsText(odds[h])));
      const who = mk('div', 'kba-who');
      bets.forEach((b, p) => {
        if (!b[h]) return;
        const c = mk('span', `kba-chip${p === view ? ' me' : ''}`, String(b[h]));
        c.style.setProperty('--seat', colors[p]);
        c.title = o.names[p];
        who.append(c);
      });
      card.append(top, mk('div', 'kba-cn', s.horses[h].name), who);
      grid.append(card);
    });
    wrap.append(grid);
    const note = mk('p', 'cc-log');
    if (over) {
      const w = order[0];
      note.textContent = `🏆 1着は ${w + 1}番 ${s.horses[w].name}（${oddsText(odds[w])}）`;
      if (view !== null) note.textContent += gain[view] ? `　${view === o.me && !o.watching ? 'あなた' : o.names[view]}は +${gain[view]}点` : sum(bets[view]) ? '　はずれ…' : '';
    } else note.textContent = s.phase === 'open' ? 'みんなの賭けがそろいました。まもなくスタート' : '';
    wrap.append(note);
  },
};
