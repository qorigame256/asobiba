// スイカ割り。1人ずつ順に割る人になり、ほかの人は声で助ける。2〜10人・足りない分は CPU（弱め）。
// 2026-12-18 本人の決定（Claude が出した4つの案から本人が選んだ。分かれ目は Claude の問いに本人が答えた。action-games.md の「ストラックアウト・スイカ割り」）:
//   - 割る人の画面はほとんど真っ暗で、足もとの砂だけ見える。見ている人がボタンで声をかける。
//   - スイカの真ん中に近いほど高い点。割れたら声をかけた人にも点。
//   - 声は全員の声がばらばらに、押されたとおり全部そのまま割る人に届く（推奨の「いちばん多い向きだけ」でなく本人の選択）。
//   - 始まりは、その場で回されて向きが分からなくなる。スイカの位置は毎回少しずつ変わる。
// Claude の判断:
//   - 上から見た砂浜（長さは cm）。割る人はいつも (0, 0) から始まり、スイカは前（+y）へ 3.8〜5.2m・左右 ±1.5m のどこか（`layoutOf`）。
//     回されたあとの向きは 0〜359°のどれか（0 = +y、右回り）。どちらも種と何人目かで決まり、全員同じ。
//   - 割る人の操作: 「↺」「↻」を押している間その場で向きを変え（毎秒 TURN 度）、「歩く」を押している間前へ歩き（毎秒 WALK cm）、「振りおろす」で1回だけ振る（PC は ←→↑ とスペース）。
//     振ると、向いている方へ REACH cm 先を打つ。打った所とスイカの真ん中の距離で点: 12cm 以内 10点（真っ二つ）・30cm 以内 6点（割れた）・50cm 以内 2点（かすった）・それより遠いと 0点。
//     割れた（6点以上）ら、その人の番に1回でも声をかけた人みんなに VOICE_PTS 点。
//   - 割る人の画面: 真っ暗で、足もとの半径およそ 70cm の砂だけが見える（向きを変えると砂が回り、歩くと流れる。スイカは見えない）。届いた声は、名前と言葉を画面のばらばらな所に大きく出す。
//   - 見ている人の画面: 上から見た砂浜（スイカ・割る人と向いている方）と、声のボタン5つ（ひだり・まえ・みぎ・うしろ・そこ！）。向きは割る人から見た向き。
//     声は1人 0.4秒に1回まで・1回の番で 60回まで。
//   - 割る人の位置と向きは見た目だけの中身として 0.2秒ごとに送りっぱなしにする（o.stream / onStream）。点に関わる振った所は、手 swing に入れる。
//     振った所 px, py は割る人の端末で三角関数から出して手に入れ、apply は三角関数を使わずに距離（平方根）だけで点を数える（端末ごとに点が割れないように）。
//   - 1人の持ち時間は LIMIT（回される SPIN_MS のあと）。振らずに時間が来たら 0点。全員が1回ずつ（詳細設定「回数」で2回ずつ）割る人になる。順は席の順。
//   - CPU が割る人のとき: 種から決まる道（向きを変える → 歩く → 振る）を全員の端末が同じに描く（`cpuPath`）。スイカの方へ向きと距離をずらして歩く（声は聞かない）。
//     CPU が見ている人のとき: 2〜3.5秒に1回、割る人から見た正しい向きを言う。ときどき（CPU_WRONG）違う向きを言う。
//   - 声は VOICEVOX の声のファイル（VOICE_TEXTS。2026-12-18 本人の答え「声にする」）。届いた声を、言った人ごとに鍵を分けて言う（重なっても止めない）。
//     ほかは今ある効果音（回される question・振る smack・真っ二つ boom・割れた correct・かすった hit・空振り wrong）。
// 詳細設定「うそつき」（鍵 liar。なし（最初）・あり。2026-12-18 の62回目の案。本人が選んだ。分かれ目は Claude の判断）:
//   - 3人以上のとき、毎回、見ている人の中の1人がこっそりうそつきになる（liarOf。種と何人目かで決まり、局面には持たない。2人では見ている人が1人なので、いない）。
//     うそつきの画面にだけ「あなたはうそつき」と出る（ほかの端末も知っている簡易の隠し方）。声のボタンはほかの人と同じで、うそを言うかどうかも本人しだい。
//   - 割れた（6点以上）ら、声をかけた人みんなに VOICE_PTS 点。ただしうそつきには入らない。
//     割れなかった（かすった・空振り・時間切れ）ら、うそつきに LIAR_PTS 点。ただしその番に1回でも声をかけていたときだけ（黙っているだけで点が入らないように）。
//   - 結果の場面で、だれがうそつきだったかを全員に見せる。ふりかえりにも出す。
//   - CPU のうそつきは、言うたびに LIAR_LIE の割合でうその向き（正しい向きでないどれか）を言う（いつもうそだとすぐ見抜かれるため）。
//   - ありのときだけ結果の記録（log）に liar・lp（うそつきに入った点）を持つ（なしでは今までと全く同じ局面）。
// 演出（2026-12-18 の UI・UX の35回目。本人が選んだ。分かれ目は Claude の判断。どれも画面だけで、局面と手は変えない）:
//   - 振った結果の札（呼び名と点・真ん中からの距離）と、打った所の拡大（10点・6点・2点の輪と ✕ と距離。遠い空振りは輪の外の端に寄せる）を、地図の下（声のボタンがあった所）に出す（resultStrip）。
//     地図の上には打った所の ✕ だけ（前は地図のまん中に札を重ねていて、スイカと打った所が隠れた）。
//   - 見ている人の声のボタン5つを幅390の画面に収める: ボタンの上の説明を1行に・声のボタンの高さ 56→46px・見ている人の地図の高さを横幅の 0.9→0.84 倍（縮尺は横幅で決まるので変わらない）。
//   - 1人終わるごとに、この端末で見た割る人の道を席の色の点線で引き、声をかけた所の近くに吹き出し（新しい声から、ほかと重ならない所に置ける10個まで）を並べ、届いたときの割る人の位置から見て合っていた声は ○、違った声は ✕（voiceOk）。
//     うそつきありでは、うそつきの声に「うそつき」の札。下の文に「合っていた声 ◯・違った声 ◯」。道と声の位置はこの端末で見たもの（trace）で、局面にも手にも入れない（途中から開いた画面では出ない）。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → spin → go → walk → (swing | close) → shown → next … → end
// 手: { p: -1, t: 'next' | 'go' | 'close' } / { p, t: 'voice', r: 何番目, n: その人のこの番の何回目の声（0から）, v: 'L'|'F'|'R'|'B'|'S' } /
//     { p, t: 'swing', r, x, y, h: 振ったときの位置（cm）と向き（度）, px, py: 打った所（cm） }

import { mulberry32, keyForGame } from './util.js';
import { scoreChips, since, leaders, winnersText, timeBar, fitInView, landCap, SEAT_COLORS, cpuFrom } from './party.js';
import { play, speak, preloadVoice } from '../sound.js';

const ROUND_CHOICES = [[1, '1回ずつ'], [2, '2回ずつ']];
export const roundsOf = (r) => (Number(r?.rounds) === 2 ? 2 : 1);
export const REACH = 90; // 振りおろす所までの長さ（cm）
export const TURN = 110; // 向きを変える速さ（度/秒）
export const WALK = 90; // 歩く速さ（cm/秒）
export const FIELD = 650; // 歩ける広さ（±cm）
export const VOICE_PTS = 3;
export const LIAR_PTS = 4;
const LIAR_LIE = 0.6;
export const LIMIT = 30000;
export const SPIN_MS = 2600;
const READY_MS = 3000;
const SHOWN_MS = 4000;
const SEND_MS = 200;
const VOICE_GAP = 400;
const MAX_VOICES = 60;
const CPU_WRONG = 0.2;
export const WORDS = { L: 'ひだり！', F: 'まえ！', R: 'みぎ！', B: 'うしろ！', S: 'そこ！' };
// 声のファイルにする言葉（tools/voice-texts.mjs が集め、tools/make-voice.mjs が VOICEVOX で作る）
export const VOICE_TEXTS = Object.values(WORDS);
const VOICE_KEYS = ['L', 'F', 'R', 'B', 'S'];

// 打った所とスイカの真ん中の距離（cm）→ 点と呼び名
export function ptsOf(d) {
  if (d <= 12) return { pts: 10, word: '真っ二つ！' };
  if (d <= 30) return { pts: 6, word: '割れた！' };
  if (d <= 50) return { pts: 2, word: 'かすった' };
  return { pts: 0, word: '空振り…' };
}
// r 番目のスイカの位置と、回されたあとの向き（全員同じ）
export function layoutOf(seed, r) {
  const rnd = mulberry32((seed * 131 + r * 7919 + 5) >>> 0);
  const my = 380 + Math.floor(rnd() * 140);
  const mx = Math.floor(rnd() * 300) - 150;
  const h0 = Math.floor(rnd() * 360);
  return { mx, my, h0 };
}
export const breakerOf = (s, r = s.r) => r % s.n;
// r 番目のうそつきの席（うそつきなし・2人のときは -1）。見ている人の中から種で選ぶ
export function liarOf(s, r = s.r) {
  if (!s.rules?.liar || s.n < 3 || r < 0) return -1;
  const b = breakerOf(s, r);
  const watchers = Array.from({ length: s.n }, (_, p) => p).filter((p) => p !== b);
  const rnd = mulberry32((s.seed * 977 + r * 31337 + 3) >>> 0);
  return watchers[Math.floor(rnd() * watchers.length)];
}
// 1回の番の終わりに、うそつきの点を足して記録を残す（割れた: 声の人へ。割れなかった: 声をかけたうそつきへ）
function settle(s, b, pts, d) {
  const liar = liarOf(s);
  const helpers = pts >= 6 ? s.vc.map((c, p) => (c > 0 && p !== b && p !== liar ? p : -1)).filter((p) => p >= 0) : [];
  for (const p of helpers) s.total[p] += VOICE_PTS;
  const entry = { b, pts, d, helpers };
  if (liar >= 0) {
    const lp = pts < 6 && s.vc[liar] > 0 ? LIAR_PTS : 0;
    s.total[liar] += lp;
    Object.assign(entry, { liar, lp });
  }
  s.log.push(entry);
}
const rad = (h) => (h * Math.PI) / 180;
const norm = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
// 向き h で (x, y) から REACH 先の打つ所
export const strikeAt = (x, y, h) => ({ px: Math.round(x + Math.sin(rad(h)) * REACH), py: Math.round(y + Math.cos(rad(h)) * REACH) });
// 割る人から見たスイカの向き（度。右が +）
export const relAngle = (x, y, h, mx, my) => norm((Math.atan2(mx - x, my - y) * 180) / Math.PI - h);

// CPU が割る人のときの道（全員の端末で同じ。rnd は種から）: 歩き始めてから t 秒の { x, y, h, end: 振る時刻 }
// from: 途中で抜けた人の代わりに歩くとき、その人がいた所と向き（無ければスタートから）
export function cpuPath(seed, r, t, from = null) {
  const lay = layoutOf(seed, r);
  const at = from ?? { x: 0, y: 0, h: lay.h0 };
  const rnd = mulberry32((seed * 17 + r * 104729 + 11) >>> 0);
  const errA = (rnd() + rnd() - 1) * 18, errD = (rnd() + rnd() - 1) * 70;
  const dx = lay.mx - at.x, dy = lay.my - at.y;
  const want = (Math.atan2(dx, dy) * 180) / Math.PI + errA;
  const turn = norm(want - at.h);
  const dist = Math.max(0, Math.sqrt(dx * dx + dy * dy) - REACH + errD);
  const t1 = 0.9, t2 = t1 + Math.abs(turn) / TURN, t3 = t2 + 0.4, t4 = t3 + dist / WALK, end = t4 + 0.6;
  const h = t < t1 ? at.h : t < t2 ? at.h + Math.sign(turn) * TURN * (t - t1) : at.h + turn;
  const w = t < t3 ? 0 : Math.min(dist, WALK * (t - t3));
  const hh = at.h + turn;
  return { x: at.x + Math.sin(rad(hh)) * w, y: at.y + Math.cos(rad(hh)) * w, h, end };
}

const tKey = (s, r = s.r) => `suika:${s.seed}:${r}`;
// 歩く場面だけの時計。持ち時間・CPU の道と声はこれで数える（tKey は回される時間から数え始めるので、持ち時間が 2.6秒短くなり、CPU の向きが歩き始めに飛んだ。2026-12-22 の点検）
const wKey = (s) => `${tKey(s)}:walk`;
let cpuWalk = null; // CPU がいまの割る人を動かしている { key, at: 代わった時刻（秒）, from: 代わったときの位置（始めからなら null）}
// 割る人が途中で抜けたら、その時刻とその人がいた所から道を始める（前は始めからの道の途中へ飛んで、すぐ振った。2026-12-22 の点検）
function markCpuWalk(s, o) {
  const key = tKey(s), b = breakerOf(s);
  if (!o.cpu?.[b] && !o.sub?.[b]) { if (cpuWalk?.key === key) cpuWalk = null; return; }
  if (cpuWalk?.key === key) return;
  const t = since(wKey(s)) / 1000;
  const was = live?.key === key ? live : walker?.key === key ? walker : null;
  cpuWalk = t < 0.5 || !was ? { key, at: t < 0.5 ? 0 : t, from: null } : { key, at: t, from: { x: was.x, y: was.y, h: was.h } };
}
const cpuTime = (s) => since(wKey(s)) / 1000 - (cpuWalk?.key === tKey(s) ? cpuWalk.at : 0);
const cpuPos = (s) => cpuPath(s.seed, s.r, cpuTime(s), cpuWalk?.key === tKey(s) ? cpuWalk.from : null);
const clone = (s) => ({ ...s, total: s.total.slice(), vc: s.vc.slice(), voices: s.voices.slice(), log: s.log.slice() });
const cpuPlan = new Map();
let cpuSeats = []; // ホストの画面で CPU が動かしている席（render が覚える。cpu() が使う）
let walker = null; // この端末の割る人 { key, x, y, h, swung, sentAt, lastSend }
let live = null; // ほかの端末の割る人の位置 { key, x, y, h }（送りっぱなしで届いたもの）
let loc = null; // この端末の声 { key, vs: [v…], sentAt, at }
let trace = null; // この端末で見た割る人の道と、声が届いたときの割る人の位置 { key, pts: [{ x, y }], vs: [{ p, v, x, y, h }], last }（結果の場面で並べる。見た目だけ）
let ui = null;

export default {
  id: 'suika',
  name: 'スイカ割り',
  icon: '🍉',
  desc: '目隠しでスイカを割る。見ている人は声で「みぎ！」「まえ！」と助ける',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'rounds', label: '回数', desc: '1人が割る人になる回数', def: 1, choices: ROUND_CHOICES },
    { key: 'liar', label: 'うそつき', desc: '3人以上で、毎回見ている人の中の1人がこっそりうそつきになる。割れなかったら、声をかけたうそつきに点（割れたら声の点はうそつきに入らない）', def: false, choices: [[false, 'なし'], [true, 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { rounds: 1, ...rules };
    return { n, seed, rules: r, r: -1, phase: 'ready', total: Array(n).fill(0), vc: Array(n).fill(0), voices: [], hit: null, log: [], step: 0 };
  },

  turn() { return null; },
  canAct(s, p) {
    if (s.phase !== 'walk') return false;
    if (p === undefined) return true;
    return p === breakerOf(s) ? !s.hit : s.vc[p] < MAX_VOICES;
  },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.total), scores: s.total } : null; },
  sound(a, b, m, me) {
    if (m.p === -1 && m.t === 'next' && b.phase === 'spin') return 'question';
    if (m.t === 'swing' && b.hit) return b.hit.pts >= 10 ? 'boom' : b.hit.pts >= 6 ? 'correct' : b.hit.pts > 0 ? 'hit' : 'wrong';
    if (m.p === -1 && m.t === 'close') return 'wrong';
    return null;
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s, me, pn) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    const b = breakerOf(s);
    return `${s.r + 1}人目 / ${s.n * roundsOf(s.rules)}: ${b === me ? 'あなた' : pn(b)}が割る番`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'spin') return { key: 'spin' + s.r, ms: SPIN_MS, move: { t: 'go' } };
    if (s.phase === 'walk') return { key: 'walk' + s.r, ms: LIMIT + 800, move: { t: 'close' } };
    if (s.phase === 'shown') return { key: 'shown' + s.r, ms: SHOWN_MS, move: { t: 'next' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t === 'next' && (s0.phase === 'ready' || s0.phase === 'shown')) {
        const s = clone(s0);
        s.step += 1;
        if (s.r + 1 >= s.n * roundsOf(s.rules)) { s.phase = 'end'; return s; }
        Object.assign(s, { r: s.r + 1, phase: 'spin', vc: Array(s.n).fill(0), voices: [], hit: null });
        return s;
      }
      if (m.t === 'go' && s0.phase === 'spin') return { ...clone(s0), phase: 'walk', step: s0.step + 1 };
      if (m.t === 'close' && s0.phase === 'walk') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        s.hit = { pts: 0, d: null, timeout: true };
        settle(s, breakerOf(s), 0, null);
        return s;
      }
      return null;
    }
    if (s0.phase !== 'walk' || m.r !== s0.r || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
    const b = breakerOf(s0);
    if (m.t === 'voice') {
      if (m.p === b || m.n !== s0.vc[m.p] || s0.vc[m.p] >= MAX_VOICES || !VOICE_KEYS.includes(m.v)) return null;
      const s = clone(s0);
      s.step += 1;
      s.vc[m.p] += 1;
      s.voices.push([m.p, m.v]);
      return s;
    }
    if (m.t !== 'swing' || m.p !== b || s0.hit) return null;
    if (![m.x, m.y, m.h, m.px, m.py].every(Number.isInteger) || Math.abs(m.x) > FIELD + 5 || Math.abs(m.y) > FIELD + 5 || m.h < 0 || m.h >= 360) return null;
    const reach = Math.sqrt((m.px - m.x) ** 2 + (m.py - m.y) ** 2);
    if (Math.abs(reach - REACH) > 3) return null;
    const lay = layoutOf(s0.seed, s0.r);
    const d = Math.sqrt((m.px - lay.mx) ** 2 + (m.py - lay.my) ** 2);
    const { pts } = ptsOf(d);
    const s = clone(s0);
    s.step += 1;
    s.phase = 'shown';
    s.total[b] += pts;
    s.hit = { pts, d: Math.round(d), x: m.x, y: m.y, h: m.h, px: m.px, py: m.py };
    settle(s, b, pts, Math.round(d));
    return s;
  },

  cpuDelay(s) { return s.phase === 'walk' ? 200 : 500; },
  cpu(s, p, rules, took) {
    if (s.phase !== 'walk') return null;
    const b = breakerOf(s);
    const t = since(wKey(s)) / 1000;
    if (p === b) {
      if (s.hit) return null;
      const c = cpuPos(s);
      if (cpuTime(s) < c.end && t < LIMIT / 1000 - 0.5) return null; // 途中で代わって時間が足りないときは、着いた所で振る
      const h = ((Math.round(c.h) % 360) + 360) % 360;
      const x = Math.round(c.x), y = Math.round(c.y);
      return { t: 'swing', r: s.r, x, y, h, ...strikeAt(x, y, h) };
    }
    if (s.vc[p] >= MAX_VOICES || s.hit) return null;
    const seat = `${tKey(s)}:${p}${cpuFrom(wKey(s), took) ? ':' + took : ''}`; // 途中から代わるたびに予定を作り直す（前に代わったときの予定が過ぎていて、代わった瞬間に声をかけた）
    const key = `${seat}:${s.vc[p]}`;
    let plan = cpuPlan.get(key);
    if (!plan) {
      const prev = Math.max(cpuPlan.get(`${seat}:${s.vc[p] - 1}`)?.at ?? 0, t - 0.5); // 途中で代わったときは今から数える（たまった分をまとめて言わない）
      plan = { at: prev + 2 + Math.random() * 1.5, wrong: Math.random() < CPU_WRONG ? VOICE_KEYS[Math.floor(Math.random() * 5)] : null, lie: p === liarOf(s) && Math.random() < LIAR_LIE, pick: Math.random() };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 300) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    if (t < plan.at) return null;
    const pos = cpuSeats[b] || cpuWalk?.key === tKey(s) ? cpuPos(s) : live?.key === tKey(s) ? live : walker?.key === tKey(s) ? walker : { x: 0, y: 0, h: layoutOf(s.seed, s.r).h0 }; // まだ位置が届いていなければ、画面と同じくスタートの所
    const lay = layoutOf(s.seed, s.r);
    const right = rightWord(pos, lay);
    if (plan.lie) { const no = VOICE_KEYS.filter((v) => v !== right); return { t: 'voice', r: s.r, n: s.vc[p], v: no[Math.floor(plan.pick * no.length)] }; }
    return { t: 'voice', r: s.r, n: s.vc[p], v: plan.wrong ?? right };
  },

  onStream(d, from) {
    if (!ui || !d || d.k !== 'pos') return;
    const s = ui.s;
    if (d.r !== s.r || from !== breakerOf(s) || ![d.x, d.y, d.h].every(Number.isFinite)) return;
    live = { key: tKey(s), x: clamp(d.x, -FIELD, FIELD), y: clamp(d.y, -FIELD, FIELD), h: d.h, at: performance.now() };
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null;
    if (o.cpu) cpuSeats = o.cpu.slice();
    if (s.phase === 'walk') markCpuWalk(s, o);
    const won = s.phase === 'end' ? leaders(s.total) : [];
    const b = s.r >= 0 ? breakerOf(s) : -1;
    const extra = (p) => {
      if (s.phase === 'end') return '';
      if (p === b && s.phase !== 'ready') return '<span class="pt-ok">🙈 割る番</span>';
      if (s.phase === 'shown' && s.hit) {
        if (p === b) return '';
        const lg = s.log.at(-1);
        if (lg?.liar === p) return `<span class="pt-ng">🤫うそつき${lg.lp ? ` +${lg.lp}` : ''}</span>`;
        return lg?.helpers.includes(p) ? `<span class="pt-ok">+${VOICE_PTS}</span>` : '';
      }
      return s.vc[p] ? `<span class="pt-ok">📣${s.vc[p]}</span>` : '';
    };
    const chips = scoreChips(o, s.total, { won, extra, steady: true });
    chips.querySelectorAll('.cc-opp-name').forEach((el, p) => { el.style.borderBottom = `3px solid ${SEAT_COLORS[p % SEAT_COLORS.length]}`; });
    const mount = `${s.seed}:${s.r}:${s.phase}:${me}`;
    if (ui?.mount === mount && root.contains(ui.chips)) {
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      ui.s = s;
      ui.o = o;
      return;
    }
    ui = { mount, chips, s, o, hold: new Set(), bubbles: [], seen: 0, view: null };
    preloadVoice(VOICE_TEXTS);
    root.innerHTML = '';
    root.className = 'board swr';
    root.append(chips);
    if (s.phase === 'ready') {
      root.insertAdjacentHTML('beforeend', `<p class="cp-head">よーい… 1人ずつ目隠しでスイカを割ります。見ている人は声で助けよう</p>`);
      return;
    }
    if (s.phase === 'end') { root.append(review(s, o, me)); return; }
    const key = tKey(s);
    since(key);
    const lay = layoutOf(s.seed, s.r);
    const blind = me === b && s.phase !== 'shown'; // 割る人の画面（真っ暗）
    ui.blind = blind;
    // 自分の声と割る人の動きは、番が替わったら覚え直す
    if (loc?.key !== key) loc = { key, vs: [], sentAt: 0, at: 0 };
    if (walker?.key !== key) walker = { key, x: 0, y: 0, h: lay.h0, swung: null, sentAt: 0, lastSend: 0 };
    if (trace?.key !== key) trace = { key, pts: [], vs: [], got: new Set(), last: 0 };
    ui.seen = new Map(); // 席 → 出した声の数。一覧の何番目かで数えない（ほぼ同時の声は、ホストの一覧に合わせて順が入れ替わり、自分の声が2回・相手の声が0回になった。2026-12-22）
    const late = s.phase === 'walk' && since(wKey(s)) > 1500; // 途中から開いた・見る画面を替えた
    if (s.phase !== 'walk' || late) for (const [p] of s.voices) ui.seen.set(p, (ui.seen.get(p) ?? 0) + 1); // 歩き始めてすぐだけは、すでに届いている声も出す
    if (late && !trace.pts.length) trace.late = true; // 前の声を見ていないので、○✕ の数は出さない

    if (s.phase === 'walk') {
      const head = document.createElement('div');
      head.className = 'kj-card swr-head';
      head.append(timeBar(wKey(s), LIMIT));
      root.append(head);
    }
    const cv = document.createElement('canvas');
    cv.className = 'swr-canvas' + (blind ? ' blind' : '');
    const note = document.createElement('p');
    note.className = 'cc-log';
    root.append(cv, note);
    // 振った結果: 札と、打った所の拡大（地図の下、声のボタンがあった所。演出の節）
    if (s.phase === 'shown' && s.hit) root.append(resultStrip(s, lay));
    const pad = document.createElement('div');
    pad.className = 'swr-pad';
    root.append(pad);

    if (blind && s.phase === 'walk') {
      const mk = (cls, label, act) => {
        const bt = document.createElement('button');
        bt.type = 'button';
        bt.className = 'btn swr-btn ' + cls;
        bt.textContent = label;
        bt.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          try { bt.setPointerCapture?.(e.pointerId); } catch { /* 指が離れたあとの知らせなど。捕まえられなくても動かす */ }
          if (act === 'swing') swing(); else ui.hold.add(act);
        });
        const up = () => ui.hold.delete(act);
        bt.addEventListener('pointerup', up);
        bt.addEventListener('pointercancel', up);
        bt.addEventListener('lostpointercapture', up);
        return bt;
      };
      pad.append(mk('turn', '↺ 左を向く', 'L'), mk('walk', '⬆ 歩く', 'F'), mk('turn', '↻ 右を向く', 'R'), mk('swing', '🔨 振りおろす', 'swing'));
    } else if (me !== null && me !== b && s.phase === 'walk') {
      const say = (v) => {
        const cur = ui.s;
        if (cur.phase !== 'walk' || cur.hit || !ui.o.canMove || loc.vs.length >= MAX_VOICES || performance.now() - loc.at < VOICE_GAP) return;
        const n = Math.max(loc.vs.length, cur.vc[me]);
        loc.vs[n] = v;
        loc.at = loc.sentAt = performance.now();
        o.onMove({ t: 'voice', r: cur.r, n, v });
      };
      [['L', '⬅ ひだり'], ['F', '⬆ まえ'], ['R', '➡ みぎ'], ['B', '⬇ うしろ'], ['S', '🔨 そこ！']].forEach(([v, label]) => {
        const bt = document.createElement('button');
        bt.type = 'button';
        bt.className = 'btn swr-btn voice v' + v;
        bt.textContent = label;
        bt.addEventListener('pointerdown', (e) => { e.preventDefault(); say(v); });
        bt.onclick = (e) => { if (e.detail === 0) say(v); }; // キーボードで押したとき
        pad.append(bt);
      });
    }

    fit(cv, blind ? 0.9 : 0.84); // 描く前から大きさを決める（既定の150pxの間に、ページの送りが切り詰められないように。比は drawBlind・drawBeach と同じ）
    if (s.phase === 'walk' && me !== null) fitInView(cv, pad); // 低い画面でもボタンが全部見えるように
    else if (landCap(1, 1) !== Infinity) fitInView(cv, cv); // 横向きの低い画面では、結果の場面でも地図の全体を見せる

    const swing = () => {
      const cur = ui.s;
      if (!ui.blind || cur.phase !== 'walk' || cur.hit || walker.swung || !ui.o.canMove) return;
      const h = ((Math.round(walker.h) % 360) + 360) % 360;
      const x = Math.round(walker.x), y = Math.round(walker.y);
      walker.swung = { t: 'swing', r: cur.r, x, y, h, ...strikeAt(x, y, h) };
      walker.sentAt = performance.now();
      play('smack', 0.8);
      o.onMove(walker.swung);
    };
    ui.swing = swing;

    let last = performance.now();
    const loop = () => {
      if (!cv.isConnected) return;
      const cur = ui.s, oo = ui.o;
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // 割る人: 押しているボタンのとおりに動き、位置を送る
      if (ui.blind && cur.phase === 'walk' && !walker.swung && !cur.hit && oo.canMove && since(wKey(cur)) < LIMIT) {
        const hold = new Set([...ui.hold, ...(keys.L ? ['L'] : []), ...(keys.R ? ['R'] : []), ...(keys.F ? ['F'] : [])]);
        if (hold.has('L')) walker.h -= TURN * dt;
        if (hold.has('R')) walker.h += TURN * dt;
        walker.h = ((walker.h % 360) + 360) % 360;
        if (hold.has('F')) {
          walker.x = clamp(walker.x + Math.sin(rad(walker.h)) * WALK * dt, -FIELD, FIELD);
          walker.y = clamp(walker.y + Math.cos(rad(walker.h)) * WALK * dt, -FIELD, FIELD);
        }
        if (now - walker.lastSend >= SEND_MS && o.stream) {
          walker.lastSend = now;
          o.stream({ k: 'pos', r: cur.r, x: Math.round(walker.x), y: Math.round(walker.y), h: Math.round(walker.h) });
        }
      }
      // 振った手が局面に入っていなければ 0.5秒ごとに送り直す（同じ手が2回届いても2回目は弾かれる）
      if (walker.swung && cur.phase === 'walk' && !cur.hit && now - walker.sentAt > 500) { walker.sentAt = now; o.onMove(walker.swung); }
      // 声が局面に入っていなければ送り直す（n がそろわないと、あとの声が全部弾かれるため）
      if (me !== null && me !== b && cur.phase === 'walk' && cur.vc[me] < loc.vs.length && now - loc.sentAt > 500) {
        loc.sentAt = now;
        o.onMove({ t: 'voice', r: cur.r, n: cur.vc[me], v: loc.vs[cur.vc[me]] });
      }
      const pos = breakerPos(cur, oo, key, now);
      // 割る人の道を覚える（結果の場面で引く）
      if (cur.phase === 'walk' && now - trace.last > 120 && trace.pts.length < 600) { trace.last = now; trace.pts.push({ x: pos.x, y: pos.y }); }
      // 新しく届いた声を吹き出しにする（そのときの割る人の位置も覚え、結果の場面で ○✕ を付けて並べる）
      if (ui.heard !== cur.voices) {
        ui.heard = cur.voices;
        const nth = new Map();
        for (const [p, v] of cur.voices) {
          const n = nth.get(p) ?? 0; // その人の何回目の声か
          nth.set(p, n + 1);
          if (n < (ui.seen.get(p) ?? 0)) continue;
          ui.seen.set(p, n + 1);
          if (!trace.got.has(`${p}:${n}`)) { trace.got.add(`${p}:${n}`); trace.vs.push({ p, v, x: pos.x, y: pos.y, h: pos.h }); }
          ui.bubbles.push({ p, v, at: now, i: p * MAX_VOICES + n });
          speak(WORDS[v], 'suika:' + p); // 人ごとに鍵を分け、ほかの人の声と重なっても言う（全員の声がばらばらに届く）
        }
      }
      ui.bubbles = ui.bubbles.filter((x) => now - x.at < 1600);
      if (ui.blind) drawBlind(cv, cur, oo, now, key);
      else drawBeach(cv, cur, oo, me, lay, pos, now, key);
      if (!ui.blind && me !== null && cur.phase !== 'shown' && liarOf(cur) === me) liarBadge(cv);
      note.textContent = noteOf(cur, me, b, oo);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },
};

const clamp = (v, a, b2) => Math.max(a, Math.min(b2, v));
// 割る人から見た正しい声（CPU が言う）
function rightWord(pos, lay) {
  const { px, py } = strikeAt(pos.x, pos.y, pos.h);
  if (Math.sqrt((px - lay.mx) ** 2 + (py - lay.my) ** 2) <= 28) return 'S';
  const a = relAngle(pos.x, pos.y, pos.h, lay.mx, lay.my);
  if (Math.abs(a) > 120) return 'B';
  if (a > 22) return 'R';
  if (a < -22) return 'L';
  return 'F';
}

// いまの割る人の位置（この端末で動かしている・CPU の道・送られてきた位置）
function breakerPos(s, o, key, now) {
  const b = breakerOf(s);
  const lay = layoutOf(s.seed, s.r);
  if (s.hit && s.hit.x !== undefined) return { x: s.hit.x, y: s.hit.y, h: s.hit.h };
  if (s.phase === 'spin') { const u = Math.min(1, since(key) / SPIN_MS); return { x: 0, y: 0, h: lay.h0 - (1 - u) * (1 - u) * 1080 }; }
  if (o.cpu?.[b] || cpuWalk?.key === key) return cpuPos(s);
  if (walker?.key === key && b === (o.me >= 0 && !o.watching ? o.me : -1)) return walker;
  if (live?.key !== key) return { x: 0, y: 0, h: lay.h0 };
  // なめらかに追いかける
  if (!ui.view || ui.view.key !== key) ui.view = { key, x: live.x, y: live.y, h: live.h };
  const v = ui.view;
  v.x += (live.x - v.x) * 0.25;
  v.y += (live.y - v.y) * 0.25;
  v.h += norm(live.h - v.h) * 0.25;
  return v;
}

function noteOf(s, me, b, o) {
  const liar = liarOf(s);
  const liarNote = liar >= 0 ? '（声の中に1人、うそつきがいます）' : '';
  if (s.phase === 'spin') return me === b ? `ぐるぐる… 目が回る…${liarNote}` : me !== null && liar === me ? '🤫 あなたはうそつき。うその声で割る人を外させよう' : 'ぐるぐる回して、向きを分からなくしています';
  if (s.phase === 'shown') {
    const h = s.hit;
    const lg = s.log.at(-1);
    const who = lg?.liar >= 0 ? `・うそつきは${lg.liar === me ? 'あなた' : String(o.names?.[lg.liar] ?? '')}${lg.lp ? `（+${lg.lp}点）` : ''}` : '';
    // 呼び名と距離は地図の下の札に出すので、ここは声の点・うそつき・声の ○✕ の数だけ
    const t = voiceTally(s);
    const tally = t.ok + t.ng ? `合っていた声 ${t.ok}・違った声 ${t.ng}` : '';
    const helpers = lg?.helpers ?? [];
    return [helpers.length ? `声をかけた人に +${VOICE_PTS}点` : '', who.slice(1), tally].filter(Boolean).join('・');
  }
  if (me === null) return '観戦中';
  if (me === b) return walker?.swung ? '振りおろした！' : `声をたよりに歩いて、スイカの前で振りおろす（PC は ←→↑ とスペース）${liarNote}`;
  if (liar === me) return `🤫 声をかけて、割れなかったら +${LIAR_PTS}点`; // 1行に収める（「あなたはうそつき」は地図の左上の札にある）
  // 声のボタン5つが画面に収まるよう1行にする（演出の節）
  return `向きは割る人から見て言おう${liar >= 0 ? '（声の中に1人うそつき）' : ''}`;
}

// 声が、届いたときの割る人の位置から見て合っていたか（見た目だけ。点には使わない）
// そこ: 振ればかする所（50cm 以内）にスイカがある。まえ: スイカが ±45°。みぎ・ひだり: 15〜150°。うしろ: 110° より後ろ
export function voiceOk(v, pos, lay) {
  if (v === 'S') { const { px, py } = strikeAt(pos.x, pos.y, pos.h); return Math.sqrt((px - lay.mx) ** 2 + (py - lay.my) ** 2) <= 50; }
  const a = relAngle(pos.x, pos.y, pos.h, lay.mx, lay.my);
  if (v === 'F') return Math.abs(a) <= 45;
  if (v === 'R') return a >= 15 && a <= 150;
  if (v === 'L') return a <= -15 && a >= -150;
  return Math.abs(a) >= 110;
}
// この端末で見た、今の番の声の ○✕ の数
function voiceTally(s) {
  const key = tKey(s);
  if (trace?.key !== key || trace.late) return { ok: 0, ng: 0 };
  const lay = layoutOf(s.seed, s.r);
  let ok = 0, ng = 0;
  for (const v of trace.vs) if (v) { if (voiceOk(v.v, v, lay)) ok += 1; else ng += 1; }
  return { ok, ng };
}

// 振った結果の札と、打った所の拡大（10点・6点・2点の輪と ✕ と距離）
function resultStrip(s, lay) {
  const h = s.hit;
  const box = document.createElement('div');
  box.className = 'swr-res';
  const card = document.createElement('div');
  card.className = 'swr-card' + (h.pts >= 6 ? ' broke' : '');
  const big = document.createElement('b');
  big.textContent = h.timeout ? '時間切れ' : `${ptsOf(h.d).word}${h.pts ? ` +${h.pts}` : ''}`;
  const sm = document.createElement('small');
  sm.textContent = h.timeout ? '振れなかった' : `スイカの真ん中から ${h.d}cm`;
  card.append(big, sm);
  const cv = document.createElement('canvas');
  cv.className = 'swr-zoom';
  const W = 150, H = 136, dpr = window.devicePixelRatio || 1;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#ecd9a8'; g.fillRect(0, 0, W, H);
  const cx = W / 2, cy = 60, K = 1.05; // 1cm → 1.05px（50cm の輪が半径 52px）
  [[50, '#e9d6a0'], [30, '#e2c27f'], [12, '#d8a75a']].forEach(([cm, c]) => {
    g.fillStyle = c; g.beginPath(); g.arc(cx, cy, cm * K, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#a07a3a'; g.lineWidth = 1.2; g.stroke();
  });
  melon(g, cx, cy, 9, 0);
  if (!h.timeout && h.px !== undefined) {
    let dx = (h.px - lay.mx) * K, dy = -(h.py - lay.my) * K;
    const d = Math.sqrt(dx * dx + dy * dy), lim = 62;
    if (d > lim) { dx *= lim / d; dy *= lim / d; } // 遠い空振りは輪の外の端に寄せる
    const x = cx + dx, y = cy + dy;
    g.lineCap = 'round';
    for (const [c, lw] of [['#fff', 6], ['#d2342c', 3]]) {
      g.strokeStyle = c; g.lineWidth = lw;
      g.beginPath(); g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6); g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6); g.stroke();
    }
    g.font = 'bold 11px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const ly = clamp(y + (y < cy ? 16 : -16), 8, H - 22), lx = clamp(x, 22, W - 22);
    g.fillStyle = 'rgba(255,253,248,.9)'; g.beginPath(); g.roundRect(lx - 21, ly - 8, 42, 16, 5); g.fill();
    g.fillStyle = '#2d2a26'; g.fillText(`${h.d}cm`, lx, ly + 1);
  }
  g.fillStyle = '#7a5a2a'; g.font = 'bold 10px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText('輪は内側から 10・6・2点', cx, H - 6);
  box.append(card, cv);
  return box;
}

// 結果の場面: この端末で見た割る人の道を点線で引き、声をかけた所に吹き出しと ○✕（新しい10個まで）。うそつきの声には札
function drawReplay(g, W, H, s, o, sx, sy, col) {
  const lay = layoutOf(s.seed, s.r);
  const hit = s.hit;
  const lg = s.log.at(-1);
  const pts = trace.pts.slice();
  if (hit.x !== undefined) pts.push({ x: hit.x, y: hit.y });
  if (pts.length > 1) {
    g.strokeStyle = col; g.lineWidth = 3; g.lineCap = 'round'; g.setLineDash([2, 6]);
    g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(sx(p.x), sy(p.y)) : g.moveTo(sx(p.x), sy(p.y)))); g.stroke(); g.setLineDash([]);
  }
  const font = (px) => `bold ${px}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
  // 吹き出しは、声をかけた所の左右・上下へ少しずつ離した所から、ほかの吹き出しと重ならない所を探して置く。置けない声は出さない（新しい声から置く）
  const placed = [];
  const spots = [];
  for (const v of trace.vs.filter(Boolean).reverse()) {
    if (spots.length >= 10) break;
    const px = sx(v.x), py = sy(v.y), tall = lg?.liar === v.p ? 38 : 24;
    for (const [dx, dy] of [[-46, -6], [46, -6], [-46, 22], [46, 22], [-46, -34], [46, -34], [-100, -6], [100, -6], [-100, 22], [100, 22], [0, -40], [0, 34]]) {
      const bx = clamp(px + dx, 30, W - 34), by = clamp(py + dy, 22, H - 30);
      const r = { l: bx - 30, t: by - 13, r: bx + 38, b: by - 13 + tall };
      if (placed.some((q) => r.l < q.r && q.l < r.r && r.t < q.b && q.t < r.b)) continue;
      placed.push(r);
      spots.push({ v, px, py, bx, by });
      break;
    }
  }
  spots.forEach(({ v, px, py, bx, by }) => {
    const ok = voiceOk(v.v, v, lay), pc = SEAT_COLORS[v.p % SEAT_COLORS.length];
    g.strokeStyle = 'rgba(45,42,38,.35)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(px, py); g.lineTo(bx, by); g.stroke();
    g.fillStyle = pc; g.beginPath(); g.arc(px, py, 3, 0, Math.PI * 2); g.fill();
    g.font = font(12);
    const w = Math.max(g.measureText(WORDS[v.v]).width + 14, 44);
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(bx - w / 2, by - 11, w, 22, 8); g.fill();
    g.strokeStyle = pc; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = '#2d2a26'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(WORDS[v.v], bx, by + 1);
    g.fillStyle = ok ? '#2e9a52' : '#c2352b'; g.beginPath(); g.arc(bx + w / 2, by - 11, 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = font(10); g.fillText(ok ? '○' : '✕', bx + w / 2, by - 10);
    if (lg?.liar === v.p) {
      g.fillStyle = '#8a4fc0'; g.beginPath(); g.roundRect(bx - 24, by + 11, 48, 15, 5); g.fill();
      g.fillStyle = '#fff'; g.font = font(10); g.fillText('うそつき', bx, by + 19);
    }
  });
  g.textBaseline = 'alphabetic';
}

// うそつきの画面にだけ出す札（砂浜の左上）
function liarBadge(cv) {
  const g = cv.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.font = 'bold 15px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
  const label = '🤫 あなたはうそつき';
  const w = g.measureText(label).width + 20;
  g.fillStyle = 'rgba(70,30,90,.88)';
  g.beginPath(); g.roundRect(8, 8, w, 30, 10); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText(label, 18, 24);
  g.textBaseline = 'alphabetic';
}

// 割る人の画面: 真っ暗で、足もとの砂だけ。届いた声をばらばらな所に出す
function drawBlind(cv, s, o, now, key) {
  const { g, W, H } = fit(cv, 0.9);
  g.fillStyle = '#07070a'; g.fillRect(0, 0, W, H);
  const cx = W / 2, cy = H * 0.62;
  const spinning = s.phase === 'spin';
  const h = spinning ? -since(key) * 0.4 : walker.h;
  const k = (W * 0.2) / 70; // 70cm を半径 W*0.2 に
  // 足もとの砂（割る人の向きで回り、歩くと流れる）
  g.save();
  g.beginPath(); g.arc(cx, cy, W * 0.2, 0, Math.PI * 2); g.clip();
  const grd = g.createRadialGradient(cx, cy, 4, cx, cy, W * 0.2);
  grd.addColorStop(0, '#6b5a3c'); grd.addColorStop(1, '#07070a');
  g.fillStyle = grd; g.fillRect(cx - W * 0.2, cy - W * 0.2, W * 0.4, W * 0.4);
  g.translate(cx, cy); g.rotate(-rad(h));
  const wx = spinning ? 0 : walker.x, wy = spinning ? 0 : walker.y;
  for (let gx = Math.floor((wx - 90) / 15) * 15; gx < wx + 90; gx += 15) {
    for (let gy = Math.floor((wy - 90) / 15) * 15; gy < wy + 90; gy += 15) {
      const j = (((gx * 73856093) ^ (gy * 19349663)) >>> 0) % 97;
      const px = (gx - wx + (j % 11) - 5) * k, py = -(gy - wy + ((j * 7) % 11) - 5) * k;
      const d = Math.sqrt(px * px + py * py) / (W * 0.2);
      if (d > 1) continue;
      g.fillStyle = `rgba(${200 + (j % 40)},${170 + (j % 30)},${120 + (j % 20)},${0.55 * (1 - d)})`;
      g.fillRect(px, py, 2, 2);
    }
  }
  g.restore();
  // 自分の足
  g.fillStyle = 'rgba(230,200,160,.55)';
  g.beginPath(); g.ellipse(cx - 9, cy + 6, 5, 9, 0, 0, Math.PI * 2); g.ellipse(cx + 9, cy + 6, 5, 9, 0, 0, Math.PI * 2); g.fill();
  if (spinning) {
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 3;
    for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(cx, cy, 30 + i * 22, now / 200 + i, now / 200 + i + 3.6); g.stroke(); }
  }
  // 目隠しの字
  g.fillStyle = 'rgba(255,255,255,.18)'; g.font = 'bold 16px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'center';
  g.fillText('🙈 目隠し中', W / 2, 26);
  drawBubbles(g, W, H, o, now, true);
  if (s.phase === 'walk' && walker.swung) {
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = 'bold 30px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif';
    g.fillText('えいっ！', W / 2, H * 0.32);
  }
}

// 声の吹き出し（名前と言葉）。割る人の画面では、ばらばらな所に大きく出す
function drawBubbles(g, W, H, o, now, big, at) {
  for (const x of ui.bubbles) {
    const age = (now - x.at) / 1600;
    const r = mulberry32((x.i * 2654435761) >>> 0);
    const side = r() < 0.5 ? -1 : 1; // 見ている人の画面では、割る人の左右に出す（上に出すとスイカが隠れるため）
    const bx = at ? clamp(at.x + side * (62 + r() * 40), 50, W - 50) : W * (0.16 + r() * 0.68);
    const by = at ? at.y + 10 + (r() - 0.5) * 50 - age * 20 : H * (0.14 + r() * 0.36) - age * 18;
    const nm = x.p === (o.me >= 0 && !o.watching ? o.me : -1) ? 'あなた' : [...String(o.names?.[x.p] ?? '')].slice(0, 5).join('');
    const word = WORDS[x.v];
    g.globalAlpha = Math.max(0, 1 - age * age);
    const fs = big ? 26 : 15;
    g.font = `bold ${fs}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    const w = Math.max(g.measureText(word).width, 40) + 18;
    g.fillStyle = '#fff';
    g.beginPath(); g.roundRect(bx - w / 2, by - fs - 6, w, fs + 14, 10); g.fill();
    g.strokeStyle = SEAT_COLORS[x.p % SEAT_COLORS.length]; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#2d2a26'; g.textAlign = 'center'; g.fillText(word, bx, by);
    g.font = `bold ${big ? 12 : 10}px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif`;
    g.fillStyle = big ? '#fff' : '#2d2a26';
    g.fillText(nm, bx, by - fs - 10);
    g.globalAlpha = 1;
  }
}

function fit(cv, ratio) {
  const pw = (cv.parentElement?.clientWidth || 360) - 4;
  const W = Math.round(Math.min(480, Math.max(260, pw), landCap(pw, ratio)));
  const H = Math.round(W * ratio);
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, W, H };
}

// 見ている人の画面: 上から見た砂浜
function drawBeach(cv, s, o, me, lay, pos, now, key) {
  const { g, W, H } = fit(cv, 0.84); // 0.9 から縮めた（見ている人の声のボタン5つが画面に収まるように。縮尺は横幅で決まるので変わらない）
  const X0 = -FIELD, X1 = FIELD, Y0 = -260, Y1 = 760; // 見せる広さ（cm）
  const k = Math.min(W / (X1 - X0), H / (Y1 - Y0));
  const sx = (x) => W / 2 + x * k, sy = (y) => H - 8 - (y - Y0) * k;
  // 砂と海
  g.fillStyle = '#ecd9a8'; g.fillRect(0, 0, W, H);
  const sea = g.createLinearGradient(0, 0, 0, H * 0.14);
  sea.addColorStop(0, '#2f8fcf'); sea.addColorStop(1, '#7cc7e8');
  g.fillStyle = sea; g.fillRect(0, 0, W, H * 0.12);
  g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3;
  g.beginPath();
  for (let x = 0; x <= W; x += 8) { const y = H * 0.12 + Math.sin(x / 22 + now / 600) * 3; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
  g.stroke();
  g.fillStyle = 'rgba(160,120,60,.18)';
  for (let i = 0; i < 70; i++) { const r = mulberry32(i * 99991 + 7); g.fillRect(r() * W, H * 0.14 + r() * H * 0.86, 2, 2); }
  // スタートの印
  g.strokeStyle = 'rgba(120,80,30,.5)'; g.setLineDash([5, 5]); g.lineWidth = 2;
  g.beginPath(); g.arc(sx(0), sy(0), 22, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  // スイカ（シートの上）
  const mx = sx(lay.mx), my = sy(lay.my);
  g.fillStyle = '#4a7fc4'; g.fillRect(mx - 34, my - 26, 68, 52);
  const hit = s.phase === 'shown' ? s.hit : null;
  const broke = hit && hit.pts >= 6;
  const age = hit ? since(key + ':shown') : 0;
  if (broke) {
    const sp = Math.min(1, age / 300) * (hit.pts >= 10 ? 18 : 10);
    melon(g, mx - sp, my, 20, -1);
    melon(g, mx + sp, my, 20, 1);
  } else melon(g, mx, my, 20, 0);
  // 割る人と、向いている方
  // 地図の外（後ろへ歩いたとき など）へ出ても、ふちに寄せて見せる（2026-12-22 の点検。前は消えて、どちらを向いているか分からなかった）
  const bx = clamp(sx(pos.x), 14, W - 14), by = Math.min(sy(pos.y), H - 16);
  const lost = sy(pos.y) > H + 4;
  const b = breakerOf(s);
  const col = SEAT_COLORS[b % SEAT_COLORS.length];
  if (hit && trace?.key === key) drawReplay(g, W, H, s, o, sx, sy, col);
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.beginPath(); g.moveTo(bx, by);
  g.arc(bx, by, REACH * k * 1.4, rad(pos.h) - Math.PI / 2 - 0.35, rad(pos.h) - Math.PI / 2 + 0.35); g.closePath(); g.fill();
  g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 2;
  g.beginPath(); g.arc(bx, by, 12, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = '#222'; g.fillRect(bx - 11, by - 4, 22, 5); // 目隠し
  // 棒（向いている方へ）
  const swingU = hit && hit.x !== undefined ? Math.min(1, age / 180) : 0;
  const sl = 14 + (REACH * k - 14) * (hit && hit.x !== undefined ? 1 : 0.55);
  const ex = bx + Math.sin(rad(pos.h)) * sl, ey = by - Math.cos(rad(pos.h)) * sl;
  g.strokeStyle = '#8b5a2b'; g.lineWidth = 4; g.lineCap = 'round';
  g.beginPath(); g.moveTo(bx, by); g.lineTo(ex, ey); g.stroke();
  if (hit && hit.x !== undefined) {
    const hx = sx(hit.px), hy = sy(hit.py);
    g.strokeStyle = `rgba(255,255,255,${1 - Math.min(1, age / 900)})`; g.lineWidth = 3;
    g.beginPath(); g.arc(hx, hy, 6 + swingU * 30, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#d2342c'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.fillText('✕', hx, hy + 6);
  }
  // 名前
  g.fillStyle = '#2d2a26'; g.font = 'bold 12px "Hiragino Sans", "Yu Gothic UI", Meiryo, sans-serif'; g.textAlign = 'center';
  const nm = b === me ? 'あなた' : [...String(o.names?.[b] ?? '')].slice(0, 6).join('');
  g.fillText(`🙈 ${nm}${lost ? '（▼地図の外）' : ''}`, clamp(bx, 60, W - 60), by + 28 > H - 3 ? by - 20 : by + 28);
  // 結果の場面では、届いた声の吹き出しは出さず、道と声を並べる（drawReplay）。結果の札は地図の下（resultStrip）
  if (!hit) drawBubbles(g, W, H, o, now, false, { x: bx, y: by });
}

// スイカの絵（side: 0 = まるごと、-1/1 = 割れた左右）
function melon(g, x, y, r, side) {
  g.save();
  if (side) { g.beginPath(); g.rect(side < 0 ? x - r - 2 : x, y - r - 2, r + 2, r * 2 + 4); g.clip(); }
  g.fillStyle = '#2f8a3a'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#123f19'; g.lineWidth = 2.2;
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(x + i * r * 0.38, y - r * 0.92); g.quadraticCurveTo(x + i * r * 0.5 + 3, y, x + i * r * 0.38, y + r * 0.92); g.stroke(); }
  if (side) {
    g.fillStyle = '#e8434a'; g.beginPath(); g.ellipse(x, y, r * 0.28, r * 0.9, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#222'; for (let i = -1; i <= 1; i++) g.fillRect(x - 1, y + i * r * 0.4 - 1, 2, 3);
  }
  g.restore();
}

// 終わったあとのふりかえり
function review(s, o, me) {
  const box = document.createElement('details');
  box.className = 'kj-review mk-review';
  box.open = true;
  const sum = document.createElement('summary');
  sum.textContent = '📝 ふりかえり';
  const list = document.createElement('ol');
  s.log.forEach((x) => {
    const li = document.createElement('li');
    const nm = x.b === me ? 'あなた' : String(o.names?.[x.b] ?? '');
    const a = document.createElement('span');
    a.className = 'mk-rv-n';
    a.textContent = `🙈 ${nm}`;
    const c = document.createElement('span');
    c.textContent = x.d === null ? '時間切れ' : `${ptsOf(x.d).word}（${x.d}cm）+${x.pts}`;
    const d = document.createElement('span');
    d.className = 'mk-rv-who';
    const lw = x.liar >= 0 ? `🤫 ${x.liar === me ? 'あなた' : String(o.names?.[x.liar] ?? '')}${x.lp ? ` +${x.lp}` : ''}` : '';
    d.textContent = [x.helpers.length ? `声 +${VOICE_PTS}: ${x.helpers.length}人` : '', lw].filter(Boolean).join('・');
    li.append(a, c, d);
    list.append(li);
  });
  box.append(sum, list);
  return box;
}

// PC の矢印キー（←→ で向き・↑ で歩く）とスペース（振りおろす）。スイカ割りの割る人の画面が出ているときだけ
const keys = { L: false, R: false, F: false };
if (typeof document !== 'undefined') {
  const map = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'F' };
  document.addEventListener('keydown', (e) => {
    if (!ui?.blind || !document.querySelector('.board.swr .swr-canvas.blind') || !keyForGame(e, document.querySelector('.board.swr'))) return;
    if (map[e.key]) { e.preventDefault(); keys[map[e.key]] = true; }
    else if (e.key === ' ' && !e.repeat) { e.preventDefault(); ui.swing?.(); }
  });
  document.addEventListener('keyup', (e) => { if (map[e.key]) keys[map[e.key]] = false; });
  window.addEventListener('blur', () => { keys.L = keys.R = keys.F = false; });
}
