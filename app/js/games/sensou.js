// 戦争（両手の指で遊ぶもの。「割り箸」とも呼ばれる）。2〜6人。
// 全員、両手とも指1本から始める。順番に、自分の手（指が1本以上）で、ほかの人の手（指が1本以上）をタッチする。
// タッチされた手は、タッチした手の本数だけ指が増える。ちょうど5本になった手は消える（0本）。
//   5本を超えたら、超えた分の本数になる（例: 4本に3本でタッチ → 2本）。
//   （本人の決定・2026-10-03。前は詳細設定で「5本以上で消える」と選べたが、この形に固定した）
//   2026-10-22 本人の決定で、詳細設定「5本を超えた手」（over）に「消える」（dead）を戻した。最初は今までどおり「超えた分が残る」（wrap）。
// 「分ける」（詳細設定でオン・オフ）: 自分の番に、両手の合計を変えずに左右へ配り直す。消えた手にも配れる。
//   左右を入れ替えただけの形や、今と同じ形にはできない。1本の手は4本まで。分けて手を0本にはできない（自分で消すのは不可。Claude の判断）。
// 両手とも消えた人は負けて抜ける。最後に残った1人の勝ち。順位は抜けた順の逆。
// 決着が付かずに続くことがあるので、手数が決めた数に達したら引き分けにする。前は 人数×40（Claude の判断）だったが、2026-10-26 本人の決定で
// 詳細設定「引き分けまでの手数」（limit。40・60・80・100手。最初は40。人数に関係なく全体の手数）にした。
// 手: { p, t: 'atk', from: 自分の手 0左|1右, to: 相手の番号, hand: 相手の手 0|1 } / { p, t: 'split', h: [左, 右] }
// タッチの動き（2026-11-26 の UI・UX の13回目。touchAnim）: タッチした手が相手の手まで伸びて戻り、触れたら相手の指が1本ずつ立つ。
//   ちょうど5本（「5本を超えた手」が「消える」ならそれ以上も）で手がはじけて消える。超えて残るときは5本立ってから数え直す。
//   CPU が0.7秒で次を打つので、全部で0.6秒ほどに収めた。時刻で進めるので、途中で描き直しても続きから動く。

import { replaySteps, restartReplay, seen, since } from './party.js';

const MAX_FINGERS = 4;
const LIMITS = [40, 60, 80, 100];
const limitOf = (s) => (LIMITS.includes(s.rules.limit) ? s.rules.limit : LIMITS[0]);
const HAND_NAME = ['左手', '右手'];

const aliveP = (s, p) => s.hands[p][0] + s.hands[p][1] > 0;
const clone = (s) => ({ ...s, hands: s.hands.map((h) => h.slice()), out: s.out.slice() });

const hitValue = (s, v) => (v < 5 ? v : s.rules.over === 'dead' ? 0 : v - 5);

// p が選べる「分ける」の形
function splitsOf(s, p) {
  if (!s.rules.split) return [];
  const [a, b] = s.hands[p];
  const sum = a + b;
  const list = [];
  for (let l = 1; l <= MAX_FINGERS; l++) {
    const r = sum - l;
    if (r < 1 || r > MAX_FINGERS) continue;
    if ((l === a && r === b) || (l === b && r === a)) continue;
    list.push([l, r]);
  }
  return list;
}

function movesOf(s, p) {
  const list = [];
  for (const from of [0, 1]) {
    if (!s.hands[p][from]) continue;
    for (let q = 0; q < s.n; q++) {
      if (q === p || !aliveP(s, q)) continue;
      for (const hand of [0, 1]) if (s.hands[q][hand]) list.push({ t: 'atk', from, to: q, hand });
    }
  }
  for (const h of splitsOf(s, p)) list.push({ t: 'split', h });
  return list;
}

function nextAlive(s, p) {
  for (let k = 1; k <= s.n; k++) {
    const q = (p + k) % s.n;
    if (aliveP(s, q)) return q;
  }
  return p;
}

/* ---------- 画面 ---------- */

let chosen = null; // 選んだ自分の手 { step, from } / 分ける形を選び中 { step, split: true }
let chosenOf = null; // どの対局の chosen か（種）。手の数だけで見分けると、始め直した対局の同じ手番に前の選びかけが残る

export default {
  id: 'sensou',
  name: '戦争',
  icon: '✌️',
  desc: '両手の指の本数で戦う。相手の手をタッチして指を増やし、ちょうど5本になった手は消える',
  ready: true,
  multi: true,
  minPlayers: 2,
  maxPlayers: 6,
  settings: [
    { key: 'over', label: '5本を超えた手', desc: '地域でルールが違う所。ちょうど5本の手はどちらでも消える', def: 'wrap', choices: [['wrap', '超えた分が残る（4本に3本で2本）'], ['dead', '消える']] },
    { key: 'limit', label: '引き分けまでの手数', desc: 'この手数までに決着しなければ引き分け（全員の手を合わせた数）', def: 40, choices: LIMITS.map((k) => [k, `${k}手`]) },
    { key: 'split', label: '分ける', desc: '自分の番に、両手の指の合計を変えずに左右へ配り直せる（消えた手にも配れる。分けて0本にはできない）', def: true },
  ],

  init(n, seed, { rules = {} } = {}) {
    return {
      n, rules: { split: true, ...rules, over: rules.over === 'dead' ? 'dead' : 'wrap' }, hands: Array.from({ length: n }, () => [1, 1]),
      seed, turn: 0, out: [], count: 0, winner: null, draw: false, step: 0, last: null,
    };
  },

  turn(s) { return s.winner === null && !s.draw ? s.turn : null; },
  canAct(s, p) { return s.winner === null && !s.draw && s.turn === p; },
  // 効果音（sound.js の名前）。a = 前の局面、b = 今の局面、m = 打たれた手、me = 自分の番号
  sound(a, b, m) { return m.t === 'atk' ? 'punch' : 'pop'; },
  result(s) {
    if (s.winner === null && !s.draw) return null;
    const alive = Array.from({ length: s.n }, (_, p) => p).filter((p) => aliveP(s, p));
    const ranking = [...alive, ...s.out.slice().reverse()];
    // 残っている人は全員1位（引き分けの判子が席の順に「2位」「3位」と分かれないように。main.js の stampOf）
    const place = ranking.map((_, p) => (aliveP(s, p) ? 1 : ranking.indexOf(p) + 1));
    return { winner: s.winner, draw: s.draw, ranking, place };
  },
  cpuDelay() { return 700; },
  info(s) { return `手数 ${s.count} / ${limitOf(s)}（ここまでで決着しなければ引き分け）`; },

  resultText(res, me, pn) {
    if (res.draw) return '決着が付かず引き分け！';
    if (res.winner === me) return 'あなたの勝ち！🎉';
    return `${pn(res.winner)}の勝ち！`;
  },

  apply(s0, m) {
    if (!m || !this.canAct(s0, m.p)) return null;
    const p = m.p;
    const s = clone(s0);
    if (m.t === 'atk') {
      const { from, to, hand } = m;
      if (![0, 1].includes(from) || ![0, 1].includes(hand) || !Number.isInteger(to) || to < 0 || to >= s.n || to === p) return null;
      if (!s.hands[p][from] || !s.hands[to][hand]) return null;
      const before = s.hands[to][hand];
      s.hands[to][hand] = hitValue(s, before + s.hands[p][from]);
      s.last = { p, t: 'atk', from, to, hand, before, after: s.hands[to][hand], add: s.hands[p][from] };
      if (!aliveP(s, to)) { s.out.push(to); s.last.out = true; }
    } else if (m.t === 'split') {
      const h = m.h;
      if (!Array.isArray(h) || !splitsOf(s, p).some(([l, r]) => l === h[0] && r === h[1])) return null;
      s.last = { p, t: 'split', before: s.hands[p].slice(), h: h.slice() };
      s.hands[p] = [h[0], h[1]];
    } else {
      return null;
    }
    s.step += 1;
    s.count += 1;
    const alive = Array.from({ length: s.n }, (_, q) => q).filter((q) => aliveP(s, q));
    if (alive.length === 1) s.winner = alive[0];
    else if (s.count >= limitOf(s)) s.draw = true;
    else s.turn = nextAlive(s, p);
    return s;
  },

  // CPU: 相手を倒す・手を消す手を好み、次に消されやすい形を避ける。ただし 3割は適当に選んで弱める
  cpu(s, p) {
    const list = movesOf(s, p);
    if (!list.length) return null;
    if (Math.random() < 0.3) return list[Math.floor(Math.random() * list.length)];
    let best = [];
    let bestScore = -Infinity;
    for (const m of list) {
      const t = this.apply(s, { ...m, p });
      if (!t) continue;
      let sc = Math.random(); // 同点ならばらばらに
      if (m.t === 'atk') {
        if (t.hands[m.to][m.hand] === 0) sc += 10;
        if (!aliveP(t, m.to)) sc += 30;
      }
      // 次に誰かにタッチされて消える自分の手の数
      for (const mine of [0, 1]) {
        const v = t.hands[p][mine];
        if (!v) continue;
        let danger = false;
        for (let q = 0; q < t.n; q++) {
          if (q === p || !aliveP(t, q)) continue;
          if (t.hands[q].some((x) => x && hitValue(t, v + x) === 0)) danger = true;
        }
        if (danger) sc -= 4;
      }
      if (sc > bestScore) { bestScore = sc; best = [m]; }
    }
    return best[0] ?? list[0];
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const can = o.canMove;
    if ((!can && !o.behind) || chosen?.step !== s.step || chosenOf !== s.seed) chosen = null;
    chosenOf = s.seed;
    const draw = () => this.render(root, s, { ...o, fresh: false }); // 選んだだけの描き直しは新しい手でない（fresh のままだと、前の手のタッチが初めから流れた。2026-11-27 の Codex の点検）
    const res = this.result(s);

    const L = s.last;
    const tkey = L?.t === 'atk' ? `ss:${s.step}:${L.p}:${L.from}:${L.to}:${L.hand}:${L.before}:${L.add}:${s.hands.join('/')}` : '';
    if (tkey && o.fresh) restartReplay(tkey); // 新しく届いた手は今から動かす（party.js の restartReplay）
    const touching = !!tkey && (o.fresh || seen('replay:' + tkey));

    root.innerHTML = '';
    root.className = 'board ss';

    const late = []; // 決着の順位・いま消えた人の「負け」は、タッチが当たって指が立ってから
    const rankOf = (p) => (res ? res.ranking.indexOf(p) + 1 : 0);
    const panel = (p) => {
      const box = document.createElement('div');
      const dead = !aliveP(s, p);
      box.className = 'ss-player' + (p === me ? ' mine' : '') + (!res && s.turn === p ? ' turn' : '') + (dead ? ' dead' : '') + (s.winner === p ? ' won' : '');
      const head = document.createElement('div');
      head.className = 'ss-name';
      head.textContent = nameP(p);
      const tags = [];
      if (res && !res.draw) tags.push(['rank', `${rankOf(p)}位`]);
      else if (dead) tags.push(['away', '負け']);
      if (o.away[p]) tags.push(['away', '応答なし']);
      else if (o.sub?.[p]) tags.push(['away', 'CPU が代わりに']);
      for (const [cls, text] of tags) {
        const t = document.createElement('span');
        t.className = 'cc-tag ' + cls;
        t.textContent = text;
        if (cls === 'rank' || (text === '負け' && L?.out && p === L.to)) late.push(t);
        head.append(t);
      }
      box.append(head);
      const hands = document.createElement('div');
      hands.className = 'ss-hands';
      for (const h of [0, 1]) {
        const v = s.hands[p][h];
        let click = null;
        if (can && p === me && v > 0 && !chosen?.split) click = () => { chosen = chosen?.from === h ? null : { step: s.step, from: h }; draw(); };
        else if (can && chosen && !chosen.split && p !== me && v > 0) click = () => { const from = chosen.from; chosen = null; o.onMove({ t: 'atk', from, to: p, hand: h }); };
        const e = handEl(v, h, click ? 'button' : 'div');
        if (click) { e.onclick = click; e.classList.add(p === me ? 'usable' : 'target'); }
        if (p === me && chosen?.from === h) e.classList.add('selected');
        e.dataset.ph = `${p}:${h}`;
        if (o.fresh && !touching && s.last?.t === 'atk' && s.last.to === p && s.last.hand === h) e.classList.add('pop');
        if (o.fresh && s.last?.t === 'split' && s.last.p === p) e.classList.add('pop');
        hands.append(e);
      }
      box.append(hands);
      return box;
    };

    const others = document.createElement('div');
    others.className = 'ss-others';
    for (let k = me === null ? 0 : 1; k < s.n; k++) others.append(panel(((me ?? 0) + k) % s.n));
    root.append(others);

    const log = document.createElement('p');
    log.className = 'cc-log';
    log.textContent = logText(s, nameP);
    root.append(log);

    if (me !== null) root.append(panel(me));
    if (touching) touchAnim(root, L, tkey, late);
    if (touching && o.fresh && res) others.dataset.endHold = String(WAIT_MS + (L.add + 1) * STEP_MS + 400); // 判子と勝ち負けの音・文は、手がはじけてから（main.js の render）

    if (me === null || !can) return;
    const hint = document.createElement('p');
    hint.className = 'ss-hint';
    if (chosen?.split) hint.textContent = '分け方を選んでください';
    else if (chosen) hint.textContent = `${HAND_NAME[chosen.from]}（${s.hands[me][chosen.from]}本）でタッチする相手の手を選んでください`;
    else hint.textContent = 'タッチに使う自分の手を選んでください';
    root.append(hint);

    const actions = document.createElement('div');
    actions.className = 'cc-actions ss-actions';
    const splits = splitsOf(s, me);
    if (chosen?.split) {
      for (const h of splits) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary';
        b.textContent = `左${h[0]}・右${h[1]}`;
        b.onclick = () => { chosen = null; o.onMove({ t: 'split', h }); };
        actions.append(b);
      }
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'btn ghost';
      cancel.textContent = 'やめる';
      cancel.onclick = () => { chosen = null; draw(); };
      actions.append(cancel);
    } else if (s.rules.split) {
      // 分けられないときもボタンを出して、なぜ押せないかを書く（2026-10-26 本人の声「分けるが出ないことがあった」。
      // 左右を入れ替えるだけ・0本の手を作る分け方はできないので、1本と1本・4本と4本・1本だけ などでは分けられない）
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn secondary';
      b.textContent = '分ける';
      b.disabled = !splits.length;
      b.onclick = () => { chosen = { step: s.step, split: true }; draw(); };
      actions.append(b);
      if (!splits.length) {
        const why = document.createElement('small');
        why.className = 'ss-why';
        why.textContent = 'いまの指では分けられません（左右を入れ替えるだけ・0本の手を作る分け方はできないため）';
        actions.append(why);
      }
    }
    if (actions.childElementCount) root.append(actions);
  },
};

// タッチの動き（先頭のコメント）。a はタッチした手、b はタッチされた手（どちらも描き終わった盤の中）
const STEP_MS = 90; // 指が1本立つ間
const WAIT_MS = 150; // 触れるまで（動き始めから 150 + 90 = 240ms で触れる）
const REACH_MS = 480; // 伸びて戻るまで（半分で触れる。CSS の snt-reach と合わせる）
function touchAnim(root, L, key, late) {
  const a = root.querySelector(`[data-ph="${L.p}:${L.from}"]`);
  const b = root.querySelector(`[data-ph="${L.to}:${L.hand}"]`);
  if (!a || !b) return;
  const t = since('replay:' + key);
  if (t < REACH_MS) {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    a.style.setProperty('--dx', `${Math.round((rb.left + rb.width / 2 - ra.left - ra.width / 2) * 0.8)}px`);
    a.style.setProperty('--dy', `${Math.round((rb.top + rb.height / 2 - ra.top - ra.height / 2) * 0.8)}px`);
    a.style.animationDelay = `${-Math.round(t)}ms`;
    a.classList.add('snt-reach');
  }
  const fingers = [...b.querySelectorAll('.ss-finger')];
  const label = b.querySelector('.ss-count');
  const side = HAND_NAME[L.hand][0];
  const n = L.add + 1; // 0: 触れる前 / 1: 触れた / 2〜: 1本ずつ立つ
  replaySteps(key, b, n, n * STEP_MS, (k) => {
    const v = L.before + Math.max(0, k - 1);
    const burst = L.after === 0 && v >= 5;
    const shown = burst ? 0 : v > 5 ? v - 5 : v;
    fingers.forEach((f, i) => f.classList.toggle('up', i < shown));
    b.classList.toggle('gone', burst);
    b.classList.toggle('snt-full', v === 5 && !burst);
    // はじける絵は動き終わってすぐの間だけ（あとで描き直したときに、もう一度はじけないように）
    b.classList.toggle('snt-burst', burst && since('replay:' + key) < WAIT_MS + n * STEP_MS + 600);
    if (k === 1) b.classList.add('snt-hit');
    for (const e of late) e.style.visibility = k >= n ? '' : 'hidden';
    if (label) label.textContent = shown ? `${side} ${shown}` : `${side} ×`;
  }, WAIT_MS);
}

function handEl(v, side, tag) {
  const e = document.createElement(tag);
  if (tag === 'button') e.type = 'button';
  e.className = 'ss-hand' + (v ? '' : ' gone');
  e.setAttribute('aria-label', `${HAND_NAME[side]} ${v}本`);
  const fingers = document.createElement('div');
  fingers.className = 'ss-fingers' + (side === 0 ? ' left' : '');
  for (let i = 0; i < 5; i++) {
    const f = document.createElement('span');
    f.className = 'ss-finger' + (i < v ? ' up' : '');
    fingers.append(f);
  }
  const label = document.createElement('span');
  label.className = 'ss-count';
  label.textContent = v ? `${HAND_NAME[side][0]} ${v}` : `${HAND_NAME[side][0]} ×`;
  e.append(fingers, label);
  return e;
}

function logText(s, nameP) {
  const l = s.last;
  if (!l) return '最初は全員、両手とも指1本。手番の人から順にタッチします';
  if (l.t === 'split') return `${nameP(l.p)}が分けた（左${l.before[0]}・右${l.before[1]} → 左${l.h[0]}・右${l.h[1]}）`;
  const what = `${nameP(l.p)}が\u200B${nameP(l.to)}の${HAND_NAME[l.hand]}をタッチ（${l.before}＋${l.add}）`;
  if (l.out) return `${what} → ${nameP(l.to)}は両手とも消えた！`;
  if (l.after === 0) return `${what} → 消えた！`;
  return `${what} → ${l.after}本`;
}
