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
// 詳細設定「内緒の調子」（2026-12-22 の63回目の案。本人が選んだ。鍵 hidden。最初はなし。分かれ目は Claude の判断）:
//   - 6頭のうち3頭の調子だけが見える（ほかは「？」）。見える3頭は人ごとに違う組み合わせで、レースごとに変わる。1番目と2番目に配る組は裏返し（2人なら、どの馬もどちらか1人だけが知っている）。
//     得意なコースは今までどおり全員に見える。締め切ったら全部の調子を見せる。
//   - 賭ける前に、全員が同時に「おすすめの馬」を1頭言う（うそでもよい。20秒。言わなければ「言わなかった」）。全員の分がそろってから見え、賭ける場面と賭けの一覧に名前の色の札で出る。
//   - 観戦の人には、見ている人の分だけ見せる（だれも選んでいなければ全部「？」）。CPU は自分の3頭の調子だけを見て、ほかの馬は「ふつう」とみなす。おすすめは6割で知っている中のいちばん良い馬、残りはくじ。
//   - ありのときだけ局面に tips（席ごとのおすすめ。まだなら null・言わなかった人は −1）を持つ。始めの場面は 'tip'。手 { p, t: 'tip', r, h: 馬 } と { p: -1, t: 'tips' } が増える。
// UI・UX の37回目（2026-12-22 本人が選んだ。分かれ目は Claude の判断）:
//   - 締め切ったあと、見ている人が賭けた馬の札に「来たら +◯」（賭けた点 × 倍率。戻ってくる点なので、賭けた点を引かない）。ゴールのあとは消す。
//   - レースの絵の下に1行: 走る間は、いまの先頭がそのまま勝ったら自分がいくらもらえるか。先頭の馬の札も光る（絵の並びから読むだけで、局面には入れない）。
//   - ゴールのあと、名前の札の「賭け」の行と一番下の一覧に、そのレースの差し引き（もらった点 − 賭けた点）を全員分出す。
//   - 内緒の調子: 賭ける場面では、おすすめした人を顔の丸にして得意の札の横に並べる（行を高くすると決まりのボタンが画面の下に出る）。前の着順は馬の絵の角へ。4人以上は3つ目を「+人数」に。
//     締め切ったあとの札では、自分のおすすめの馬に1点も賭けていない人に「賭けてない！」を付ける。
// 進行（ホストが時間を計って p = -1 の手を足す）: bet → close → open → run → run → done →（shown → next → bet …）→ end
// 手: { p, t: 'bet', r: 何レース目, b: [6頭それぞれに賭ける点] } / { p: -1, t: 'close' | 'run' | 'done' | 'next' }

import { mulberry32, shuffle } from './util.js';
import { scoreChips, since, leaders, winnersText, timeBar, SEAT_COLORS, cpuAt } from './party.js';
import { play } from '../sound.js';
import { drawRace, drawHorse, racePlan, raceMs, goalMs, clockOf, orderAt, CAPS, CAP_INK, GATE_MS } from './keiba-draw.js';

export const HORSES = 6;
export const START = 100;
export const BONUS = 10;
export const BET_MS = 45000;
export const TIP_MS = 20000;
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
// 内緒の調子: p に調子の見える3頭。6頭から3頭の組は20通り（裏返しの10組）で、10人までなら全員ちがう
export function knownOf(seed, round, p) {
  const rnd = raceRnd(seed, round, 2);
  const pairs = [];
  for (let a = 1; a < HORSES; a++) for (let b = a + 1; b < HORSES; b++) { const x = [0, a, b]; pairs.push([x, [0, 1, 2, 3, 4, 5].filter((h) => !x.includes(h))]); }
  return shuffle(pairs, rnd).flatMap((v) => (rnd() < 0.5 ? v : [v[1], v[0]]))[p];
}
const hiddenOf = (s) => s.rules.hidden === 'on';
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
// 締め切ったあとの last から: その馬が勝ったら p がもらえる点・ゴールのあとの p の差し引き
export const payOf = (last, p, h) => Math.floor((last.bets[p][h] * last.odds[h]) / 10);
export const netOf = (last, p) => last.gain[p] - last.bets[p].reduce((a, v) => a + v, 0);
// 自分のおすすめの馬に1点も賭けていない（おすすめを言わなかった人は当たらない）
export const bluffed = (s, p) => !!s.tips && s.tips[p] >= 0 && !!s.last && s.last.bets[p][s.tips[p]] === 0;
export const oddsText = (o) => `${Math.floor(o / 10)}.${o % 10}倍`;

const sum = (a) => a.reduce((x, y) => x + y, 0);
const clone = (s) => ({ ...s, pts: s.pts.slice(), bets: s.bets.slice(), ...(s.tips && { tips: s.tips.slice() }) });
const cpuPlan = new Map();
// CPU から見た勝ちやすさ（内緒の調子では、知らない馬は「ふつう」とみなす）
export function cpuLook(s, p) {
  const know = hiddenOf(s) ? knownOf(s.seed, s.round, p) : null;
  const race = know ? { ...s.race, cond: s.race.cond.map((c, h) => (know.includes(h) ? c : 2)) } : s.race;
  return s.horses.map((x, h) => weightOf(x, race, h));
}
function cpuTip(s, p) {
  const know = knownOf(s.seed, s.round, p), look = cpuLook(s, p);
  if (Math.random() < 0.6) return know.reduce((a, h) => (look[h] > look[a] ? h : a), know[0]);
  return Math.floor(Math.random() * HORSES);
}
function cpuBet(s, p) {
  const look = cpuLook(s, p).map((v) => v * (0.5 + Math.random()));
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

// 馬の名前・調子・得意（know = 調子の見える馬の一覧。null なら全部見える）
function horseInfo(s, h, know, dots = null) {
  const x = s.horses[h];
  const info = mk('div', 'kba-info');
  const top = mk('div', 'kba-name');
  top.append(numBadge(h), mk('b', '', x.name));
  const sub = mk('div', 'kba-sub');
  const c = s.race.cond[h];
  sub.append(!know || know.includes(h) ? mk('span', `kba-cond k${c}`, `${CONDS[c][0]} ${CONDS[c][1]}`) : mk('span', 'kba-cond hid', '？ ひみつ'),
    mk('span', `kba-tag ${x.surf === s.race.surf ? 'on ' + x.surf : ''}`, surfName(x.surf)), mk('span', `kba-tag ${x.long === s.race.long ? 'on' : ''}`, distName(x.long)));
  const past = s.log.map((r) => r.order.indexOf(h) + 1);
  if (dots) sub.append(dots);
  else if (past.length) sub.append(mk('span', 'kba-past', `前${past.at(-1)}着`));
  info.append(top, sub);
  return info;
}
// その馬をおすすめした人の札
function tipRow(s, h, o, colors) {
  const row = mk('div', 'kba-tips');
  s.tips.forEach((v, p) => {
    if (v !== h) return;
    const c = mk('span', `kba-tip${bluffed(s, p) ? ' lie' : ''}`, `📣${p === o.me && !o.watching ? 'あなた' : o.names[p]}`);
    c.style.setProperty('--seat', colors[p]);
    row.append(c);
    if (bluffed(s, p)) row.append(mk('b', 'kba-lie', '賭けてない！'));
  });
  return row;
}
// おすすめした人を顔の丸で（CPU は名前の前の 🤖 が main.js の faceCpus で顔になる。丸からはみ出す名前は隠れる）
function tipDots(s, h, o, colors) {
  const box = mk('span', 'kba-dots');
  const who = s.tips.map((v, p) => (v === h ? p : -1)).filter((p) => p >= 0);
  const show = who.length > 3 ? who.slice(0, 2) : who;
  for (const p of show) {
    const mine = p === o.me && !o.watching, name = String(o.names[p]);
    const c = mk('i', `kba-dot${name.startsWith('🤖') ? ' cpu' : ''}`, mine ? '自' : name.startsWith('🤖') ? name : [...name][0]);
    c.style.setProperty('--seat', colors[p]);
    c.title = name;
    box.append(c);
  }
  if (who.length > 3) box.append(mk('i', 'kba-dot more', `+${who.length - 2}`));
  if (who.length) { box.setAttribute('role', 'img'); box.setAttribute('aria-label', `おすすめした人: ${who.map((p) => (p === o.me && !o.watching ? 'あなた' : o.names[p])).join('、')}`); }
  return box;
}
// 差し引きの字（賭けていない人は「賭けなし」）
const netEl = (s, p) => {
  const v = netOf(s.last, p);
  return sum(s.last.bets[p]) ? mk('b', `kba-net ${v > 0 ? 'up' : v < 0 ? 'dn' : ''}`, v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '±0') : mk('span', 'kba-net', '賭けなし');
};
const knowFor = (s, view) => (hiddenOf(s) ? (view === null ? [] : knownOf(s.seed, s.round, view)) : null);

let ui = null; // いま出している欄 { mount, wrap, chips }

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
    { key: 'hidden', label: '内緒の調子', desc: '調子が見えるのは6頭のうち3頭だけ（人ごとに違う）。賭ける前に、全員がおすすめの馬を1頭言う。うそでもよい', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { rounds: 5, ...rules };
    if (r.hidden !== 'on') delete r.hidden; // なしのときは局面の形を今までと同じにする
    return { n, seed, rules: r, round: 0, phase: r.hidden ? 'tip' : 'bet', ...(r.hidden && { tips: Array(n).fill(null) }), horses: makeHorses(seed), race: makeRace(seed, 0), pts: Array(n).fill(START), bets: Array(n).fill(null), last: null, log: [], step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'tip' ? s.tips[p] === null : s.phase === 'bet' && s.bets[p] === null; },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.pts), scores: s.pts.slice() } : null; },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    const r = `第${s.round + 1}レース / ${roundsOf(s.rules)}・`;
    if (s.phase === 'tip') return `${r}おすすめの馬を言おう（うそでもよい）`;
    if (s.phase === 'bet') return `${r}どの馬に賭ける？`;
    if (s.phase === 'open') return `${r}まもなくスタート`;
    if (s.phase === 'run') return `${r}🏇 レース中`;
    if (s.phase === 'shown') return `${r}まもなく次のレース`;
    return '';
  },
  sound(a, b, m, me) {
    if (m.p !== -1) return m.p === me ? 'chip' : null;
    if (m.t === 'close' || m.t === 'tips') return 'flip';
    if (m.t === 'done') return me >= 0 && b.last.gain[me] > 0 ? 'correct' : null;
    return m.t === 'next' ? 'question' : null;
  },
  trail(s) { return ((s.phase === 'bet' || s.phase === 'tip') && s.round === 0) || s.phase === 'shown' || s.phase === 'end' ? s.pts : null; }, // 賭けて減った途中の点は線に入れない

  referee(s) {
    if (s.phase === 'tip') return s.tips.every((v) => v !== null) ? { key: 'tip-all' + s.round, ms: ALL_MS, move: { t: 'tips' } } : { key: 'tip' + s.round, ms: TIP_MS + 1000, move: { t: 'tips' } };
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
      if (m.t === 'tips' && s0.phase === 'tip') { s.tips = s.tips.map((v) => v ?? -1); s.phase = 'bet'; return s; }
      if (m.t === 'close' && s0.phase === 'bet') {
        s.bets = s.bets.map((b) => b ?? Array(HORSES).fill(0));
        const odds = oddsOf(s.bets, sum(s0.pts));
        const order = makeOrder(s.seed, s.round, s.horses, s.race);
        s.pts = s.pts.map((v, p) => v - sum(s.bets[p]));
        s.last = { bets: s.bets, odds, order, gain: s.bets.map((_, p) => payOf({ bets: s.bets, odds }, p, order[0])) };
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
        s.phase = hiddenOf(s) ? 'tip' : 'bet';
        if (hiddenOf(s)) s.tips = Array(s.n).fill(null);
        s.race = makeRace(s.seed, s.round);
        s.pts = s.pts.map((v) => v + BONUS);
        s.bets = Array(s.n).fill(null);
        s.last = null;
        return s;
      }
      return null;
    }
    if (m.t === 'tip') {
      if (s0.phase !== 'tip' || m.r !== s0.round || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || s0.tips[m.p] !== null || !Number.isInteger(m.h) || m.h < 0 || m.h >= HORSES) return null;
      const s = clone(s0);
      s.step += 1;
      s.tips[m.p] = m.h;
      return s;
    }
    if (m.t !== 'bet' || s0.phase !== 'bet' || m.r !== s0.round || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || !this.canAct(s0, m.p)) return null;
    if (!Array.isArray(m.b) || m.b.length !== HORSES || !m.b.every((v) => Number.isInteger(v) && v >= 0) || sum(m.b) > s0.pts[m.p]) return null;
    const s = clone(s0);
    s.step += 1;
    s.bets[m.p] = m.b.slice();
    return s;
  },

  cpuDelay() { return 300; },
  cpu(s, p, rules, took) {
    if (!this.canAct(s, p)) return null;
    if (s.phase === 'tip') {
      const tk = `keiba:tip:${s.seed}:${s.round}`;
      let t = cpuPlan.get(tk + ':' + p);
      if (!t) { t = { at: 1500 + Math.random() * 4000, h: cpuTip(s, p) }; cpuPlan.set(tk + ':' + p, t); }
      return since(tk) >= cpuAt(tk, took, t.at, TIP_MS) ? { t: 'tip', r: s.round, h: t.h } : null;
    }
    const key = `keiba:${s.seed}:${s.round}`;
    let plan = cpuPlan.get(key + ':' + p);
    if (!plan) {
      plan = { at: 2500 + Math.random() * 6000, b: cpuBet(s, p) };
      cpuPlan.set(key + ':' + p, plan);
      if (cpuPlan.size > 200) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    return since(key) >= cpuAt(key, took, plan.at, BET_MS) ? { t: 'bet', r: s.round, b: plan.b } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    const view = o.me >= 0 ? o.me : null; // 観戦で見ている人の賭け方も光らせる
    const colors = Array.from({ length: s.n }, (_, p) => SEAT_COLORS[p % SEAT_COLORS.length]);
    const res = this.result(s);
    const over = s.phase === 'shown' || s.phase === 'end';
    const extra = (p) => {
      if (s.phase === 'tip') return s.tips[p] !== null ? '<span class="pt-ok">✔</span>' : '';
      if (s.phase === 'bet') return s.bets[p] !== null ? '<span class="pt-ok">✔</span>' : '';
      if (over) return netEl(s, p).outerHTML;
      return `<span class="kba-put">賭け ${sum(s.last.bets[p])}</span>`;
    };
    const chips = scoreChips(o, s.pts, { won: res ? res.winners : [], extra, steady: true });
    [...chips.children].forEach((c, p) => c.style.setProperty('--seat', colors[p])); // 賭けの札・▼ と同じ色の線
    // 賭ける・おすすめの間は、自分の側が同じなら名前の札だけ替えて欄を残す（ほかの人の手が届くたびに作り直すと、押して離す間にボタンが入れ替わって
    // 「＋」が効かなかった。2026-12-23 の点検。「これで決まり」は戻せないので、押した瞬間に効かせる形にはしない）
    const mount = s.phase !== 'tip' && s.phase !== 'bet' ? null
      : JSON.stringify([s.seed, s.round, s.phase, o.me, me, !!o.canMove, me === null ? null : [s.bets[me], s.tips?.[me] ?? null], o.names]);
    if (mount && ui?.mount === mount && root.contains(ui.wrap)) { ui.chips.replaceWith(chips); ui.chips = chips; return; }
    root.innerHTML = '';
    root.className = 'board kba';
    const wrap = mk('div', 'kj-wrap');
    root.append(wrap);
    ui = { mount, wrap, chips };
    wrap.append(chips);
    wrap.append(courseHead(s));
    if (s.phase === 'tip') this.renderTip(wrap, s, o, me, view);
    else if (s.phase === 'bet') this.renderBet(wrap, s, o, me, view, colors);
    else this.renderRace(wrap, s, o, view, colors, over);
  },

  // 内緒の調子: おすすめの馬を1頭言う（うそでもよい）
  renderTip(wrap, s, o, me, view) {
    const key = `keiba:tip:${s.seed}:${s.round}`;
    since(key);
    wrap.append(timeBar(key, TIP_MS));
    const know = knowFor(s, view);
    const can = me !== null && s.tips[me] === null && o.canMove;
    const list = mk('div', 'kba-list');
    let sent = false;
    s.horses.forEach((x, h) => {
      const row = mk('div', 'kba-row');
      row.append(horsePic(h), horseInfo(s, h, know));
      if (me !== null) {
        const b = mk('button', `kba-say${s.tips[me] === h ? ' sel' : ''}`, s.tips[me] === h ? '📣 言った' : 'おすすめ');
        b.type = 'button';
        b.disabled = !can;
        b.setAttribute('aria-label', `${h + 1}番をおすすめする`);
        b.onclick = () => {
          if (sent) return;
          sent = true;
          list.querySelectorAll('button').forEach((v) => { v.disabled = true; });
          b.classList.add('sel');
          o.onMove({ t: 'tip', r: s.round, h });
        };
        row.append(b);
      }
      list.append(row);
    });
    wrap.append(list);
    if (me === null) wrap.append(mk('p', 'cc-log', 'みんながおすすめの馬を考えています'));
    else if (s.tips[me] !== null) wrap.append(mk('p', 'cc-log', 'みんなを待っています…'));
  },

  renderBet(wrap, s, o, me, view, colors) {
    const know = knowFor(s, view);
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
      row.append(horsePic(h), horseInfo(s, h, know, s.tips ? tipDots(s, h, o, colors) : null));
      if (s.tips && s.log.length) row.append(mk('span', 'kba-past corner', `前${s.log.at(-1).order.indexOf(h) + 1}着`));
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
    const line = mk('p', 'cc-log kba-if');
    wrap.append(line);
    const grid = mk('div', 'kba-grid');
    const viewName = view === null ? '' : view === o.me && !o.watching ? 'あなた' : o.names[view];
    let lead = null;
    const tellLead = (ms) => { // いまの先頭がそのまま勝ったら
      const h = ms < GATE_MS + 700 ? -1 : orderAt(plan, Math.min(1, clockOf(plan, ms)))[0];
      const goal = ms >= goalMs(plan), id = `${h}:${goal}`;
      if (id === lead) return;
      lead = id;
      [...grid.children].forEach((c) => c.classList.toggle('lead', Number(c.dataset.h) === h));
      if (h < 0) { line.textContent = 'スタート！'; return; }
      line.replaceChildren(goal ? '🏆 1着 ' : 'いま先頭 ', numBadge(h));
      if (view === null || !sum(bets[view])) return;
      const v = payOf(s.last, view, h);
      line.append(goal ? ` ${viewName} ` : ` このままなら ${viewName} `, mk('b', v ? 'up' : 'dn', v ? `+${v}` : 'はずれ'));
    };
    const key = `keiba:run:${s.seed}:${s.round}`;
    const heard = playedOf(key);
    const loop = () => {
      if (!cv.isConnected && cv.dataset.on) return;
      cv.dataset.on = '1';
      const W = stage.clientWidth || 320, H = Math.round(W * 0.72), dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); } // 見た目の高さは中身の比で決まる（style.css の height: auto）
      const g = cv.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const ms = s.phase === 'run' ? since(key) : over ? goalMs(plan) : 0;
      if (s.phase === 'run') {
        for (const [name, at, snd, vol] of [['gate', GATE_MS, 'drop', 0.7], ['goal', goalMs(plan), 'goal', 0.7]]) if (ms >= at && !heard.has(name)) { heard.add(name); if (ms - at < 500) play(snd, vol); }
      }
      drawRace(g, W, H, plan, ms, { surf: s.race.surf, marks });
      if (s.phase === 'run') { tellLead(ms); requestAnimationFrame(loop); }
    };
    const show = over ? order : s.horses.map((_, h) => h); // 終わったら着順に並べる
    show.forEach((h, i) => {
      const card = mk('div', `kba-card${over && i === 0 ? ' win' : ''}${view !== null && bets[view][h] ? ' mine' : ''}`);
      card.dataset.h = h;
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
      card.append(top, mk('div', 'kba-cn', s.horses[h].name));
      if (s.tips) { const c = s.race.cond[h]; card.append(mk('div', `kba-cond k${c}`, `${CONDS[c][0]} ${CONDS[c][1]}`), tipRow(s, h, o, colors)); }
      card.append(who);
      if (!over && view !== null && bets[view][h]) card.append(mk('div', 'kba-pay', `来たら +${payOf(s.last, view, h)}`));
      grid.append(card);
    });
    wrap.append(grid);
    loop();
    if (s.phase !== 'run') {
      requestAnimationFrame(loop); // 止まった絵も、画面に付いて幅が決まってからもう一度描く
      if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (stage.isConnected) loop(); }).observe(stage); // 画面の向きが変わったら描き直す（2026-12-22 の点検。前は横に伸びたままだった）
    }
    if (over) {
      const w = order[0];
      line.textContent = `🏆 1着は ${w + 1}番 ${s.horses[w].name}（${oddsText(odds[w])}）`;
      if (view !== null) line.textContent += gain[view] ? `　${viewName}に +${gain[view]}点` : sum(bets[view]) ? '　はずれ…' : '';
      const list = mk('div', 'kba-nets');
      list.append(mk('span', 'kba-nets-h', 'このレースの差し引き'));
      bets.map((_, p) => p).sort((a, b) => netOf(s.last, b) - netOf(s.last, a) || a - b).forEach((p) => {
        const c = mk('span', `kba-netc${p === view ? ' me' : ''}`);
        c.style.setProperty('--seat', colors[p]);
        c.append(mk('span', 'nm', p === o.me && !o.watching ? 'あなた' : o.names[p]), netEl(s, p));
        list.append(c);
      });
      wrap.append(list);
    } else if (s.phase === 'open') line.textContent = 'みんなの賭けがそろいました。まもなくスタート';
  },
};
