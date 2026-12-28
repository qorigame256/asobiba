// あっち向いてホイ。2〜6人。全員でじゃんけんし、勝った人は指を差す向き、負けた人は顔を向ける向きを同時に選ぶ。
// 2026-10-28 本人の決定（Claude が出した案から本人が選んだ。分かれ目は Claude の推奨を本人が承認）:
//   勝った人の指と同じ向きを負けた人が向いたら、指した人に1点。先に3点取った人の勝ち。向きは上・下・左・右の4つ。
// Claude の判断:
//   - じゃんけんがあいこ（全員同じ・3種類とも出た）なら、じゃんけんをやり直す。
//   - 勝った人が2人以上なら、それぞれの指ごとに数える（同じ負けた人を2人が当てたら2人とも1点）。
//   - 同じ回に目標の点に届いた人が2人以上なら、点の多い人（同じなら同点で両方）の勝ち。詳細設定で目標を 3点（最初）・5点。
//   - 全員が選び終わったら一斉に開く（指スマと同じ。通信の遅れで「ホイ」の瞬間は画面どうしで合わせられないため）。
// 手: { p, t: 'pick', r: 何回目か, v: 'g' | 'c' | 'p'（じゃんけん）| 'u' | 'd' | 'l' | 'r'（向き） }
//   r と「この回はもう選んだか」で、同じ手が2回来ても2回目は反則になる。
// ホイの動き（2026-11-26 の UI・UX の13回目）: 一斉に開いた直後、「あっち向いて…」で指は ✊・顔は正面、「ホイ！」で指と顔が同時に向きを変え、
//   同じ向きだった顔に赤い輪、当てた人に「+1点」（同じ回に何人も当てたらその数）。時刻で進めるので、途中で描き直しても続きから動く。

import { reachTag, tapUp } from './util.js';
import { replaySteps, restartReplay, seen, since } from './party.js';
import { play } from '../sound.js';

const HANDS = { g: '✊', c: '✌️', p: '✋' };
const HAND_NAME = { g: 'グー', c: 'チョキ', p: 'パー' };
const DIRS = ['u', 'd', 'l', 'r'];
const FINGER = { u: '👆', d: '👇', l: '👈', r: '👉' };
const FACE = { u: '⬆️', d: '⬇️', l: '⬅️', r: '➡️' };
const DIR_NAME = { u: '上', d: '下', l: '左', r: '右' };
const BEATS = { g: 'c', c: 'p', p: 'g' };

const clone = (s) => ({ ...s, scores: s.scores.slice(), picks: s.picks.slice() });
const goalOf = (s) => (s.rules.goal === 5 ? 5 : 3);
// いまの回に選ぶ人（じゃんけんは全員、ホイは勝った人と負けた人の全員＝じゃんけんに出た人全員）
const choosers = (s) => [...Array(s.n).keys()];
const ended = (s) => Math.max(...s.scores) >= goalOf(s);

// じゃんけんの勝ち負け。あいこなら null、そうでなければ勝った手
export function jankenWinner(hands) {
  const kinds = new Set(hands);
  if (kinds.size !== 2) return null;
  const [a, b] = [...kinds];
  return BEATS[a] === b ? a : b;
}

let sel = { key: null, v: null };
let ring = null; // 当たり・はずれの音を、当たりの輪が出るときに鳴らす回（hoiKey）
const hoiKey = (s) => (s.last?.kind === 'hoi' ? `acchi:${s.last.r}:${s.last.picks.join('')}:${s.scores.join()}` : '');
const hitSound = (L, me) => (L.hits.some(([w]) => w === me) ? 'correct' : L.hits.some(([, l]) => l === me) ? 'wrong' : 'pop');

export default {
  id: 'acchi',
  name: 'あっち向いてホイ',
  icon: '👉',
  desc: 'じゃんけんで勝ったら指を差す。同じ向きを向かせたら1点',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 6,
  settings: [
    { key: 'goal', label: '目標の点', desc: '先にこの点を取った人の勝ち', def: 3, choices: [[3, '3点'], [5, '5点']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    return { n, rules: { goal: 3, ...rules }, phase: 'janken', r: 1, win: null, hands: null, picks: Array(n).fill(null), scores: Array(n).fill(0), last: null, step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return !ended(s) && s.picks[p] === null; },
  result(s) {
    if (!ended(s)) return null;
    const top = Math.max(...s.scores);
    return { winners: s.scores.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0), scores: s.scores };
  },
  sound(a, b, m, me) {
    if (b.r === a.r) return 'pop';
    const L = b.last;
    if (L.kind === 'janken') return L.win === null ? 'pop' : 'question';
    if (ring === hoiKey(b)) return 'pop'; // 「あっち向いて…」の動きを見せている画面では、輪が出るときに鳴らす（render。先に鳴ると当たったと分かる。2026-12-29）
    return hitSound(L, me);
  },
  cpuDelay() { return 900; },
  resultText(res, me, pn) {
    if (res.winners.length === 1) return res.winners[0] === me ? 'あなたの勝ち！🎉' : `${pn(res.winners[0])}の勝ち！`;
    return `${res.winners.map((p) => (p === me ? 'あなた' : pn(p))).join('・')}が同点で勝ち！`;
  },
  phaseText(s, me) {
    const done = s.picks.filter((x) => x !== null).length;
    const what = s.phase === 'janken' ? 'じゃんけん…' : 'あっち向いて…';
    if (me >= 0 && s.picks[me] !== null) return `${what} ほかの人を待っています（${done}/${s.n}人）`;
    return `<b>${what}</b> ${me < 0 ? 'みんなが選んでいます' : '選んでください'}（${done}/${s.n}人が選んだ）`;
  },

  apply(s0, m) {
    if (!m || m.t !== 'pick' || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
    if (!this.canAct(s0, m.p) || m.r !== s0.r) return null;
    const ok = s0.phase === 'janken' ? Object.hasOwn(HANDS, m.v) : DIRS.includes(m.v);
    if (!ok) return null;
    const s = clone(s0);
    s.step += 1;
    s.picks[m.p] = m.v;
    if (!choosers(s).every((p) => s.picks[p] !== null)) return s;
    // 全員そろったので開く
    const picks = s.picks.slice();
    if (s.phase === 'janken') {
      const win = jankenWinner(picks);
      s.last = { kind: 'janken', r: s.r, picks, win };
      if (win !== null) { s.phase = 'hoi'; s.win = win; s.hands = picks; }
    } else {
      const winners = [], losers = [];
      s.hands.forEach((h, p) => (h === s.win ? winners : losers).push(p));
      const hits = [];
      for (const w of winners) for (const l of losers) if (picks[w] === picks[l]) { hits.push([w, l]); s.scores[w] += 1; }
      s.last = { kind: 'hoi', r: s.r, picks, hands: s.hands, win: s.win, winners, hits };
      s.phase = 'janken';
      s.win = null;
      s.hands = null;
    }
    s.r += 1;
    s.picks = Array(s.n).fill(null);
    return s;
  },

  // CPU: どれも適当に選ぶ
  cpu(s) {
    const list = s.phase === 'janken' ? Object.keys(HANDS) : DIRS;
    return { t: 'pick', r: s.r, v: list[Math.floor(Math.random() * list.length)] };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]); // 観戦で見ている人は名前で出す
    const key = `${o.gk}:${s.n}:${s.r}`; // o.gk = 対局の鍵（始め直した対局に、前に選んだ印が残らないように）
    if (sel.key !== key) sel = { key, v: null };
    const res = this.result(s);
    const L = s.last;
    const anim = o.fresh && s.picks.every((x) => x === null);
    root.innerHTML = '';
    root.className = 'board ys ac';

    // ホイの動き（先頭のコメント）
    const hkey = hoiKey(s);
    if (anim) ring = hkey && !res ? hkey : null; // 決着の回は main.js が勝ち負けの音を輪のあとに鳴らす
    if (hkey && anim) restartReplay(hkey); // 開いた瞬間の画面は今から動かす（party.js の restartReplay）
    const hoiAnim = !!hkey && (anim || seen('replay:' + hkey));
    let banner = null;
    let finalText = '';
    if (L) {
      banner = document.createElement('div');
      banner.className = 'ys-last' + (L.kind === 'hoi' && L.hits.length && !hoiAnim ? ' hit' : '') + (anim ? ' pop' : '');
      if (L.kind === 'janken') finalText = L.win === null ? 'あいこ！ もう一度じゃんけん' : `${HAND_NAME[L.win]}の勝ち！ あっち向いて…`;
      else if (!L.hits.length) finalText = 'ホイ！ だれも同じ向きを向かなかった';
      else finalText = 'ホイ！ ' + L.hits.map(([w, l]) => `${nameP(w)}が${nameP(l)}を${DIR_NAME[L.picks[w]]}に向かせた（+1点）`).join('、');
      banner.textContent = finalText;
      root.append(banner);
    }
    const fingers = []; // [指の span, 向き]
    const faces = []; // [顔の span, 矢印の span, 向き, 同じ向きだったか]
    const pluses = []; // [入れ物, 当てた数]
    const ptsEls = []; // [席, 点の欄]
    const wonTags = []; // 決着の「勝ち」の札

    // 全員（前の回に出したものを出す）
    const grid = document.createElement('div');
    grid.className = 'ys-players';
    const seats = me === null ? [...Array(s.n).keys()] : [...Array(s.n).keys()].map((k) => (me + k) % s.n);
    for (const p of seats) {
      const box = document.createElement('div');
      const winSide = s.phase === 'hoi' && s.hands[p] === s.win;
      box.className = 'ys-player' + (p === me ? ' mine' : '') + (winSide ? ' parent' : '');
      const head = document.createElement('div');
      head.className = 'ys-name';
      head.textContent = nameP(p);
      const tags = [];
      if (res) { if (res.winners.includes(p)) tags.push(['rank', '勝ち']); }
      else {
        if (s.phase === 'hoi') tags.push(winSide ? ['last', '指す'] : ['away', '向く']);
        tags.push(s.picks[p] !== null ? ['ok', '選んだ✓'] : ['away', '考え中…']);
      }
      if (o.away[p]) tags.push(['away', '応答なし']);
      else if (o.sub?.[p]) tags.push(['away', 'CPU が代わりに']);
      for (const [cls, text] of tags) {
        const t = document.createElement('span');
        t.className = 'cc-tag ' + cls;
        t.textContent = text;
        if (res && cls === 'rank') wonTags.push(t);
        head.append(t);
      }
      const show = document.createElement('div');
      show.className = 'ys-thumbs' + (anim ? ' pop' : '');
      if (L?.kind === 'janken') show.textContent = HANDS[L.picks[p]];
      else if (L?.kind === 'hoi') {
        show.classList.add('acm-show');
        const dir = L.picks[p];
        if (L.hands[p] === L.win) {
          const f = document.createElement('span');
          f.className = 'acm-finger';
          show.append(f);
          fingers.push([f, dir]);
          const got = L.hits.filter(([w]) => w === p).length;
          if (got) pluses.push([show, got]);
        } else {
          const face = document.createElement('span');
          face.className = 'acm-face';
          face.textContent = '🙂';
          const arrow = document.createElement('span');
          arrow.className = 'acm-arrow';
          arrow.textContent = FACE[dir];
          show.append(face, arrow);
          faces.push([face, arrow, dir, L.hits.some(([, l]) => l === p)]);
        }
      } else show.textContent = '❔';
      const pts = document.createElement('div');
      pts.className = 'ys-left';
      ptsEls.push([p, pts]);
      box.append(head, show, pts);
      grid.append(box);
    }
    root.append(grid);
    // 点・王冠・「あと1点」・決着の「勝ち」。ホイで当たった分は、当たりの輪が出る（done）まで足さない（先に増えると「ホイ！」の前に当たったと分かる）
    const paintPts = (done) => {
      const sc = done ? s.scores : s.scores.map((v, p) => v - L.hits.filter(([w]) => w === p).length);
      const top = Math.max(...sc);
      const over = done && res;
      for (const [p, pts] of ptsEls) {
        pts.textContent = `${sc[p]}点` + (sc[p] === top && top > 0 && !over ? ' 👑' : '');
        // あと一歩の人に印（2026-11-13。room.md「UI・UX の6回目」）: あと1点で勝ちの人
        const near = !over && sc[p] === goalOf(s) - 1;
        if (done || near) pts.append(reachTag('あと1点', 'acchi:' + p, near));
      }
      for (const t of wonTags) t.style.visibility = done ? '' : 'hidden';
    };
    if (L?.kind === 'hoi') {
      // k: 0「あっち向いて…」/ 1「ホイ！」で指と顔が向く / 2 当たりの輪と「+1点」。動かさないときは 2 の形だけ（輪と点の動きは付けない）
      const MS = 900, WAIT = 250;
      let drawn = !anim; // 開いた手を描いた瞬間に終わる（動きを減らす設定）なら、main.js が sound の音を鳴らす
      const paint = (k, moving) => {
        paintPts(k === 2);
        if (k === 2 && ring === hkey) {
          if (drawn && since('replay:' + hkey) < WAIT + MS + 2000) play(hitSound(L, o.watching || me === null ? -1 : me)); // 裏のタブで大きく遅れたら鳴らさない（指スマと同じ）
          ring = null;
        }
        const gone = moving ? since('replay:' + hkey) - (k === 1 ? WAIT + MS / 2 : WAIT + MS) : 0; // この段が始まってからの時間
        const back = `${-Math.max(0, Math.round(gone))}ms`; // 描き直しても続きから動かす
        const just = moving && since('replay:' + hkey) < WAIT + MS + 700; // 動き終わってすぐの間だけ（あとの描き直しで動き直さないように）
        for (const [f, dir] of fingers) {
          f.textContent = k ? FINGER[dir] : '✊';
          f.className = 'acm-finger' + (k ? ' to-' + dir : '') + (k === 1 && moving ? ' swing' : '');
          f.style.animationDelay = back;
        }
        for (const [face, arrow, dir, hit] of faces) {
          face.className = 'acm-face' + (k ? ' to-' + dir : '') + (k === 2 && hit ? ' hit' + (just ? ' ring' : '') : '');
          face.style.setProperty('--rd', back);
          arrow.classList.toggle('on', k > 0);
        }
        for (const [box, got] of pluses) {
          box.querySelector('.acm-plus')?.remove();
          if (k < 2 || !just) continue;
          const t = document.createElement('span');
          t.className = 'acm-plus';
          t.textContent = `+${got}点`;
          t.style.animationDelay = back;
          box.append(t);
        }
        if (moving) {
          banner.textContent = k === 0 ? 'あっち向いて…' : k === 1 ? 'ホイ！' : finalText;
          banner.className = 'ys-last' + (k === 2 && L.hits.length ? ' hit' : '') + (k === 1 || (k === 2 && just) ? ' pop' : '');
          banner.style.animationDelay = back;
        }
      };
      if (anim && res) grid.dataset.endHold = String(WAIT + MS + 450); // 判子と勝ち負けの音・文は、当たりの輪が出てから（main.js の render）
      if (hoiAnim) replaySteps(hkey, grid, 2, MS, (k) => paint(k, true), WAIT);
      else paint(2, false);
      drawn = true;
    } else paintPts(true);

    const note = (t) => { const x = document.createElement('p'); x.className = 'cc-log'; x.textContent = t; root.append(x); };
    if (res) return;
    if (me === null) { note(`観戦中（${goalOf(s)}点先取）`); return; }
    if (!o.canMove) {
      const v = s.picks[me];
      if (v === null) return; // 観戦の人が「見る画面」で選んだ人がまだ選んでいないときは、何も足さない（指スマと同じ）
      note(`${o.watching ? `${o.names[me]}は ` : ''}${s.phase === 'janken' ? `${HAND_NAME[v]}で` : `${DIR_NAME[v]}に`}決めました。ほかの人を待っています…`);
      return;
    }

    const box = document.createElement('div');
    box.className = 'ys-pick';
    const h = document.createElement('div');
    h.className = 'cc-hand-head';
    const iWon = s.phase === 'hoi' && s.hands[me] === s.win;
    h.textContent = s.phase === 'janken' ? `じゃんけん…（${goalOf(s)}点先取）` : iWon ? 'あなたの勝ち！ 指を差す向きを選ぶ' : '負けた… 顔を向ける向きを選ぶ（指と同じ向きなら相手に1点）';
    const row = document.createElement('div');
    row.className = 'ys-choices ac-choices';
    const opts = s.phase === 'janken' ? Object.keys(HANDS) : DIRS;
    for (const v of opts) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ys-choice ac-choice' + (sel.v === v ? ' on' : '');
      b.textContent = s.phase === 'janken' ? HANDS[v] : iWon ? FINGER[v] : FACE[v];
      b.title = s.phase === 'janken' ? HAND_NAME[v] : DIR_NAME[v];
      b.setAttribute('aria-label', b.title);
      tapUp(b, () => { sel.v = v; o.onMove({ t: 'pick', r: s.r, v }); });
      row.append(b);
    }
    box.append(h, row);
    root.append(box);
  },
};
