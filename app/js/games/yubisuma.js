// 指スマ。2〜8人。全員、両手（親指2本）から始める。
// 毎回、親が1人決まっていて、全員が「上げる親指の本数」（0〜残っている手の数）を選ぶ。親はそれに加えて数を1つ言う。
// 全員が選び終わったら一斉に開く（通信の遅れで「いっせーので」は画面同士で合わせられないため）。
// 上がった親指の合計が親の言った数と同じなら当たりで、親は片手を下ろす。両手とも下ろした人は抜ける（勝ち抜け）。
// 当たっても外れても、親は次の人（抜けていない人）へ回る。
// 終わり方（詳細設定）: 'last' … 最後の1人が残るまで（その人の負け）。最初はこれ / 'first' … 最初に抜けた人が出たら終わり
// 手: { p, t: 'pick', r: 何回目か, up: 上げる本数, call: 言う数（親のときだけ） }
//   r と「この回はもう選んだか」で、同じ手が2回来ても2回目は反則になる。
// 数え上げ（2026-11-26 の UI・UX の13回目）: 一斉に開いた直後、上がった親指を画面の並び順に1本ずつ光らせて数え（親の数を超えた分は赤い番号）、
//   数え終わったら当たり・はずれを出し、当たりなら親の片手（右端の1つ）が下りる。時刻で進めるので、途中で描き直しても続きから動く。

import { esc, tapUp } from './util.js';
import { replaySteps, restartReplay, seen, since } from './party.js';
import { play } from '../sound.js';

const clone = (s) => ({ ...s, hands: s.hands.slice(), picks: s.picks.slice(), out: s.out.slice() });
const active = (s, p) => s.hands[p] > 0;
const activeList = (s) => Array.from({ length: s.n }, (_, p) => p).filter((p) => active(s, p));
const totalHands = (s) => s.hands.reduce((a, b) => a + b, 0);

function nextActive(s, p) {
  for (let k = 1; k <= s.n; k++) {
    const q = (p + k) % s.n;
    if (active(s, q)) return q;
  }
  return p;
}

function ended(s) {
  if (s.rules.end === 'first') return s.out.length > 0;
  return activeList(s).length <= 1;
}

/* ---------- 画面 ---------- */

let last = null; // 最後に描いた局面と描き方。押している間に作り直されたボタンも、これで描く
let sel = { key: null, up: null, call: null }; // 選び中の内容（通信で描き直されても消えないように外に持つ）
let ring = null; // 当たり・はずれの音を、数え終わったら鳴らす回（ckey）。'now' = 数え終わる前に次の回が開いた（その間は、開いたときに鳴らす）
const ckeyOf = (L) => `ys:${L.round}:${L.call}:${L.ups.join()}:${L.hands.join()}`;
const countMs = (n) => Math.min(3200, Math.max(700, n * 340)); // 親指 n 本を数え上げる時間（始まるまでに 450）

export default {
  id: 'yubisuma',
  name: '指スマ',
  icon: '👍',
  desc: '親が数を言い、みんなで親指を上げる。上がった数が当たったら片手を下ろせる',
  ready: true,
  multi: true,
  realtime: true, // 全員が同時に選ぶ
  minPlayers: 2,
  maxPlayers: 8,
  settings: [
    { key: 'end', label: '終わり方', desc: '人数が多いと「最後の1人まで」は長くなる', def: 'last', choices: [['last', '最後の1人まで（残った人の負け）'], ['first', '最初に抜けた人の勝ちで終わり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    return { n, rules: { end: 'last', ...rules }, hands: Array(n).fill(2), parent: 0, round: 1, picks: Array(n).fill(null), out: [], last: null, step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return !ended(s) && active(s, p) && s.picks[p] === null; },
  // 効果音（sound.js の名前）。a = 前の局面、b = 今の局面、m = 打たれた手、me = 自分の番号
  sound(a, b) {
    if (b.round === a.round || ring === ckeyOf(b.last)) return 'pop'; // 数え上げを見せている画面では、数え終わってから鳴らす（render。先に鳴ると当たったと分かる）
    return b.last.hit ? 'correct' : 'question'; // 全員がそろって開いたら、親が当てたか
  },
  result(s) {
    if (!ended(s)) return null;
    const rest = activeList(s);
    const res = { winner: s.out[0], ranking: [...s.out, ...rest], loser: s.rules.end === 'last' ? rest[0] ?? null : null };
    if (res.loser !== null) res.winners = s.out.slice(); // 最後の1人まで: 残った1人のほかは全員の勝ち（成績表・連勝も。2026-12-25 本人の決定）
    if (s.rules.end === 'first') res.place = s.hands.map((_, p) => (active(s, p) ? 2 : 1)); // 抜けていない人は全員同じ2位（席の順で順位を付けない）
    return res;
  },
  // 親が抜けた回のあとは、数え終わって手が下りるまで待つ（残りが CPU だけだと1秒で次の回が開き、抜けた本人の「当たり！」と音が出なかった。2026-12-26）
  cpuDelay(s) { return s.last?.out && s.last.total ? 450 + countMs(s.last.total) + 600 : 1000; },

  resultText(res, me, pn) {
    const who = (p) => (p === me ? 'あなた' : pn(p));
    let t = res.winner === me ? 'あなたが一番に抜けた！🎉' : `${pn(res.winner)}が一番に抜けた！`;
    if (res.loser !== null) t += `<br>最後に残った${who(res.loser)}の負け`;
    return t;
  },
  phaseText(s, me, pn) {
    const n = activeList(s).length;
    const done = s.picks.filter((x) => x !== null).length;
    const parent = s.parent === me ? 'あなた' : pn(s.parent);
    const on = me >= 0 && active(s, me); // 観戦の人と抜けた人は選ばない
    if (on && s.picks[me] !== null) return `親は${parent}。ほかの人を待っています…（${done}/${n}人）`;
    return `親は<b>${parent}</b>。${on ? '親指の本数を選んでください' : 'みんなが親指の本数を選んでいます'}（${done}/${n}人が選んだ）`;
  },

  apply(s0, m) {
    if (!m || m.t !== 'pick' || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
    const p = m.p;
    if (!this.canAct(s0, p) || m.r !== s0.round) return null;
    if (!Number.isInteger(m.up) || m.up < 0 || m.up > s0.hands[p]) return null;
    const isParent = p === s0.parent;
    if (isParent ? !Number.isInteger(m.call) || m.call < 0 || m.call > totalHands(s0) : m.call !== undefined) return null;
    const s = clone(s0);
    s.step += 1;
    s.picks[p] = isParent ? { up: m.up, call: m.call } : { up: m.up };
    if (activeList(s).every((q) => s.picks[q] !== null)) {
      const ups = s.picks.map((x) => (x ? x.up : null));
      const total = ups.reduce((a, b) => a + (b ?? 0), 0);
      const call = s.picks[s.parent].call;
      const hit = total === call;
      s.last = { round: s.round, parent: s.parent, call, ups, hands: s.hands.slice(), total, hit, out: false };
      if (hit) {
        s.hands[s.parent] -= 1;
        if (!s.hands[s.parent]) { s.out.push(s.parent); s.last.out = true; }
      }
      s.round += 1;
      s.picks = Array(s.n).fill(null);
      if (!ended(s)) s.parent = nextActive(s, s.parent);
    }
    return s;
  },

  // CPU: 本数は適当。親のときは「自分の本数＋ほかの人の手の半分くらい」に少しぶれを足して言う
  cpu(s, p) {
    const up = Math.floor(Math.random() * (s.hands[p] + 1));
    if (p !== s.parent) return { t: 'pick', r: s.round, up };
    const others = totalHands(s) - s.hands[p];
    const guess = up + Math.round(others / 2 + (Math.random() * 2 - 1) * Math.max(1, others / 4));
    return { t: 'pick', r: s.round, up, call: Math.max(up, Math.min(totalHands(s), guess)) };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]); // 観戦で見ている人は名前で出す
    last = { s, o };
    const draw = () => this.render(root, last.s, { ...last.o, fresh: false }); // 選んだだけの描き直しは新しい手でない（fresh のままだと、前の回の数え上げが初めから流れた。2026-11-27 の Codex の点検）
    const can = o.canMove;
    const key = `${o.gk}:${s.n}:${s.round}:${s.hands.join()}`; // o.gk = 対局の鍵（始め直した対局に、選びかけの本数が残らないように）
    if (sel.key !== key) sel = { key, up: null, call: null };
    const res = this.result(s);
    const L = s.last;
    // 動き（結果の帯・親指）は、一斉に開いた直後だけ。だれかが選んだだけの描き直しでは動かさない（2026-10-26 本人の声）
    const anim = o.fresh && s.picks.every((x) => x === null);

    root.innerHTML = '';
    root.className = 'board ys';

    // 前の回の結果。一斉に開いた直後は親指を1本ずつ数え上げてから当たり・はずれを出す（先頭のコメント）
    const ckey = L ? ckeyOf(L) : '';
    if (L && anim) restartReplay(ckey); // 開いた瞬間の画面は今から動かす（party.js の restartReplay）
    // 残りが CPU だけの回は、数え終わる前に次の回が開くので待たない（親が抜けた回だけは CPU が待つ。cpuDelay）
    const rush = !!L && !L.out && activeList(s).every((p) => o.cpu?.[p]);
    if (L && anim) ring = res || rush ? null : ring === null || ring === ckey ? ckey : 'now';
    const counting = !!L && (anim || seen('replay:' + ckey));
    let banner = null;
    let finalText = '';
    if (L) {
      banner = document.createElement('div');
      banner.className = 'ys-last' + (L.hit && !counting ? ' hit' : '') + (anim ? ' pop' : '');
      const parent = nameP(L.parent);
      finalText = `${L.round}回目: 親の${parent}が「${L.call}」→ 上がった親指は ${L.total}本。`;
      if (!L.hit) finalText += 'はずれ';
      else if (L.out) finalText += `当たり！ ${parent}は両手とも下ろして抜けた！`;
      else finalText += `当たり！ ${parent}は片手を下ろした`;
      banner.textContent = finalText;
      root.append(banner);
    }
    const upEls = []; // 上がった親指（画面の並び順）
    let downEl = null; // 当たったときに下りる親の手
    const tells = []; // 数え終わる（done）まで前のままにする所: 当たった親の残りの手・抜けた札・決着の順位（先に変わると、数える前に当たったと分かる）

    // 全員
    const grid = document.createElement('div');
    grid.className = 'ys-players';
    const seats = me === null ? Array.from({ length: s.n }, (_, p) => p) : Array.from({ length: s.n }, (_, k) => (me + k) % s.n);
    for (const p of seats) {
      const box = document.createElement('div');
      const out = !active(s, p);
      box.className = 'ys-player' + (p === me ? ' mine' : '') + (out ? ' out' : '') + (!res && p === s.parent ? ' parent' : '');
      const head = document.createElement('div');
      head.className = 'ys-name';
      head.textContent = nameP(p);
      const tags = [];
      if (res) tags.push(['rank', `${res.place?.[p] ?? res.ranking.indexOf(p) + 1}位`]);
      else if (out) tags.push(['rank', `${s.out.indexOf(p) + 1}番に抜けた`]);
      else if (p === s.parent) tags.push(['last', '親']);
      if (!res && !out) tags.push(s.picks[p] !== null ? ['ok', '選んだ✓'] : ['away', '考え中…']);
      if (o.away[p]) tags.push(['away', '応答なし']);
      else if (o.sub?.[p]) tags.push(['away', 'CPU が代わりに']);
      for (const [cls, text] of tags) {
        const t = document.createElement('span');
        t.className = 'cc-tag ' + cls;
        t.textContent = text;
        if (cls === 'rank' && (res || (L?.out && p === L.parent))) tells.push((done) => { t.style.visibility = done ? '' : 'hidden'; });
        head.append(t);
      }
      box.append(head);
      // 前の回に上げた親指（👍）と下げた手（✊）。抜けた人は何も出さない
      const thumbs = document.createElement('div');
      thumbs.className = 'ys-thumbs' + (anim ? ' pop' : '');
      const hands = L && L.ups[p] !== null ? L.hands[p] : s.hands[p];
      const up = L && L.ups[p] !== null ? L.ups[p] : 0;
      if (!hands) thumbs.textContent = '🙌';
      for (let i = 0; i < hands; i++) {
        const t = document.createElement('span');
        t.className = 'ysm-t';
        t.textContent = i < up ? '👍' : '✊';
        thumbs.append(t);
        if (i < up) upEls.push(t);
        if (L?.hit && p === L.parent && i === hands - 1) downEl = t;
      }
      thumbs.title = L ? '前の回に上げた親指' : '';
      box.append(thumbs);
      const left = document.createElement('div');
      left.className = 'ys-left';
      const hit = !!L?.hit && p === L.parent;
      tells.push((done) => {
        left.textContent = done || !hit ? (out ? '抜けた' : `残り ${s.hands[p]}手`) : `残り ${L.hands[p]}手`;
        if (hit) box.classList.toggle('out', done && out);
      });
      box.append(left);
      grid.append(box);
    }
    root.append(grid);
    const fell = !res && !!L?.out; // 前の回で親が抜けた
    // 抜けた人の文。数え上げより前に作って tells に入れる（あとから足すと、数える指が無い回と、数え終わったあとの描き直しで隠れたままになる）
    let gone = null;
    if (me !== null && !res && !active(s, me)) {
      gone = document.createElement('p');
      gone.className = 'cc-log';
      gone.textContent = o.watching ? `${nameP(me)}は抜けました` : '抜けました！ ほかの人が終わるまで見ていてください';
      if (fell && me === L.parent) tells.push((done) => { gone.style.visibility = done ? '' : 'hidden'; });
      root.append(gone);
    }
    // 状態の欄の文（main.js が phaseText で書いたもの）も、数え終わるまで抜ける前の人数で出す
    const say = fell && counting ? document.querySelector('#status > .status-main') : null;
    if (say) {
      const seat = o.watching || me === null ? -1 : me;
      const text = (x) => this.phaseText(x, seat, (p) => `<b>${esc(p === seat ? 'あなた' : o.names[p])}</b>`);
      let shown = null; // いま出ている文（true = 今の人数、null = 分からない。本数を選んだだけの描き直しでは、欄は前に書いた文のまま）
      tells.push((done) => { if (done !== shown) say.innerHTML = text(done ? s : { ...s, hands: L.hands }); shown = done; });
    }
    if (counting) {
      const parent = nameP(L.parent);
      const n = upEls.length;
      const ms = countMs(n);
      if (anim && res) grid.dataset.endHold = String((n ? 450 + ms : 0) + 600); // 判子と勝ち負けの音・文は、手が下りてから（main.js の render）
      let drawn = !anim; // 開いた手を描いた瞬間に数え終わる回（0本・動きを減らす設定）は、main.js が sound の音を鳴らす
      replaySteps(ckey, grid, n, ms, (k) => {
        upEls.forEach((t, i) => {
          t.classList.toggle('lit', i < k);
          t.classList.toggle('over', i < k && i >= L.call);
          if (i < k) t.dataset.n = i + 1;
          else delete t.dataset.n;
        });
        const done = k >= n;
        for (const f of tells) f(done);
        // 数え終わってすぐの間だけ動かす（あとで描き直したときに、もう一度ぽんと出たり手が下りたりしないように）
        const just = done && since('replay:' + ckey) < 450 + ms + 600;
        if (done && ring) {
          // 裏のタブはタイマーが1秒ごとで、数え終わりに気づくのが遅れる。動き（just）より長く、2秒まで鳴らす
          if (drawn && ring === ckey && since('replay:' + ckey) < 450 + ms + 2000) play(L.hit ? 'correct' : 'question');
          ring = null;
        }
        banner.className = 'ys-last' + (just ? ' pop' : '') + (done && L.hit ? ' hit' : '');
        banner.textContent = done ? finalText : `${L.round}回目: 親の${parent}が「${L.call}」！ 数えると… ${k}本`;
        const back = `${-Math.max(0, Math.round(since('replay:' + ckey) - (n ? 450 + ms : 0)))}ms`; // 描き直しても続きから動かす
        banner.style.animationDelay = back;
        if (downEl) downEl.style.animationDelay = back;
        downEl?.classList.toggle('ysm-down', done);
        downEl?.classList.toggle('still', done && !just);
      }, 450);
      drawn = true;
    } else {
      for (const f of tells) f(true);
      downEl?.classList.add('ysm-down', 'still');
    }

    if (me === null || res || gone) return;
    if (!can) {
      const mine = s.picks[me];
      // 観戦の人が「👀 見る画面」で、まだ選んでいない人の画面を選んだとき（o.watching。その人の席が me に入り、canMove は無い）は、選んだ内容が無いので何も足さない
      // （2026-12-09 に人2人の部屋で見つけた。前は mine が無くて例外になり、下の段（見る画面・部屋のメニュー）ごと消えていた）
      if (!mine) return;
      const p = document.createElement('p');
      p.className = 'cc-log';
      p.textContent = `${o.watching ? `${nameP(me)}は ` : ''}親指 ${mine.up}本${mine.call !== undefined ? `・「${mine.call}」` : ''}で決めました。ほかの人を待っています…`;
      root.append(p);
      return;
    }

    const isParent = me === s.parent;
    const pickRow = (title, n, cur, set) => {
      const box = document.createElement('div');
      box.className = 'ys-pick';
      const h = document.createElement('div');
      h.className = 'cc-hand-head';
      h.textContent = title;
      box.append(h);
      const row = document.createElement('div');
      row.className = 'ys-choices';
      for (let i = 0; i <= n; i++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ys-choice' + (cur === i ? ' on' : '');
        b.textContent = String(i);
        tapUp(b, () => { set(i); draw(); });
        row.append(b);
      }
      box.append(row);
      return box;
    };
    root.append(pickRow(`上げる親指の本数（あなたの手は ${s.hands[me]}つ）`, s.hands[me], sel.up, (i) => { sel.up = i; }));
    if (isParent) root.append(pickRow(`あなたが親です。全員の上がる親指の合計を予想して言う数（0〜${totalHands(s)}）`, totalHands(s), sel.call, (i) => { sel.call = i; }));

    const actions = document.createElement('div');
    actions.className = 'cc-actions';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'btn primary';
    ok.textContent = isParent ? (sel.call === null ? 'いっせーの…' : `いっせーの「${sel.call}」！`) : '決める';
    ok.disabled = sel.up === null || (isParent && sel.call === null);
    tapUp(ok, () => {
      const m = { t: 'pick', r: s.round, up: sel.up };
      if (isParent) m.call = sel.call;
      o.onMove(m);
    });
    actions.append(ok);
    root.append(actions);
  },
};
