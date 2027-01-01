// スピード。2〜4人で同時に札を出し合う早い者勝ちのゲーム。
// 2人: プレイヤー0 は赤（♥♦）、プレイヤー1 は黒（♠♣）の26枚ずつ。
// 3人: 52枚をまぜて17枚ずつ配り、余った1枚は使わない（2026-10-05 本人の決定）。
// 4人: 52枚をまぜて13枚ずつ配る（余りなし。2026-11-13 本人の決定）。
// 手元に4枚を表向きに並べ、残りは自分の山。真ん中の台札は1人1か所（2人なら2か所、3人なら3か所、4人なら4か所）。
// どの台札の一番上とも、数字が1つ違う札（K と A もつながる）なら出せる。
// 詳細設定「同じ数字」（2026-10-07。10回目の案）: ありにすると、台札と同じ数字の札も出せる（なしなら今までどおり前後の数字だけ）。
// 手元が空いたら自分の山から自動で補充。まだ上がっていない全員が出せなくなったら「スピード！」で、それぞれ自分の山の一番上を
// 自分の台札に出し直す（山が無ければ手元の札から出す）。札を全部出し切った順に順位が付く。
// 2人なら先に出し切った方の勝ち。3人・4人なら残りが1人になるまで続ける（本人の決定）。同時に出し切ったら同じ順位。
// 手: { p, t: 'play', card: 出す札, pile: 台札の番号 } / { p, t: 'flip', f: 押したときの s.flips }（スピード！）
//   f は、同じ「スピード！」が2回通らないための印（2人が同時に押した・ホストが手を足し直した とき、めくったあとも全員出せないままだと2回めくれていた。2026-11-13 Codex の点検）。
//   f の無い手は前の版の手として通す（前の版と混ざった部屋で手の一覧を当て直せるように）
// 札そのもので手を表すので、通信で同じ手が2回届いても2回目は反則として弾かれる（main.js の rebase が頼りにしている）。
// スワイプ（2026-10-26 本人の依頼）: 自分の札を指で押したまま台札へ動かして離すと出せる。
//   2026-10-30 本人の依頼で、出せる台札の上まで動かしてから離したときだけ出すようにした（タップで出す・台札の外で離しても近い台札へ出す、はやめた）。
//   ほかの人の手が届くと画面を作り直すので、つかんでいる札は外（drag）に持ち、指の動きは window で受ける。
//   スワイプの間ページが動かないよう、自分の札の列は touch-action: none（style.css の .sp-side.mine .sp-row）。

import { mulberry32, shuffle } from './util.js';
import { rankOf, cardEl, cardLabel } from './cards.js';

const SLOTS = 4;
const DELAYS = { slow: 2400, normal: 1500, fast: 900 };

function makeHalf(suits) {
  const d = [];
  for (const s of suits) for (let r = 1; r <= 13; r++) d.push(s + r);
  return d;
}

// s は局面（詳細設定「同じ数字」を見る）
const fits = (s, card, top) => {
  const d = Math.abs(rankOf(card) - rankOf(top));
  return d === 1 || d === 12 || (d === 0 && !!s.rules?.same); // K と A もつながる
};
const tops = (s) => s.piles.map((pl) => pl[pl.length - 1]);
const seats = (s) => s.piles.map((_, i) => i);
const active = (s) => seats(s).filter((p) => s.place[p] === null); // まだ上がっていない人

function movesOf(s, p) {
  const list = [];
  const t = tops(s);
  for (const card of s.fields[p]) {
    if (!card) continue;
    for (const pile of seats(s)) if (fits(s, card, t[pile])) list.push({ t: 'play', card, pile });
  }
  return list;
}

const stuck = (s) => active(s).every((p) => !movesOf(s, p).length);
const cardsLeft = (s, p) => s.decks[p].length + s.fields[p].filter(Boolean).length;
const over = (s) => active(s).length <= 1;

const clone = (s) => ({
  ...s, decks: s.decks.map((d) => d.slice()), fields: s.fields.map((f) => f.slice()), piles: s.piles.map((pl) => pl.slice()),
  place: s.place.slice(),
});

// 出し切った人に順位を付ける。同時に出し切った人は同じ順位。残りが1人になったら、その人が最下位
function checkEnd(s) {
  const done = active(s).filter((p) => cardsLeft(s, p) === 0);
  const rank = seats(s).length - active(s).length + 1;
  for (const p of done) s.place[p] = rank;
  const rest = active(s);
  if (done.length && rest.length === 1) s.place[rest[0]] = rank + done.length;
}

/* ---------- 画面 ---------- */


export default {
  id: 'speed',
  name: 'スピード',
  icon: '⚡',
  desc: '2〜4人で同時に、真ん中の札と数字が1つ違う札をどんどん出す早い者勝ち',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 4,
  settings: [
    { key: 'cpu', label: 'CPU の速さ', desc: 'CPU が1枚出すまでの間。速いほど強い', def: 'slow', choices: [['slow', 'ゆっくり'], ['normal', 'ふつう'], ['fast', 'はやい']] },
    { key: 'same', label: '同じ数字', desc: '台札と同じ数字の札も出せる（なしなら前後の数字だけ）。札がどんどん出て早く終わる', def: false, choices: [[false, 'なし'], [true, '出せる']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const rng = mulberry32(seed);
    let decks;
    let aside = null;
    if (n >= 3) {
      const all = shuffle(makeHalf(['h', 'd', 's', 'c']), rng);
      if (n === 3) aside = all.pop(); // 3人は余りの1枚を使わない。4人は13枚ずつで余りなし
      const each = Math.floor(52 / n);
      decks = Array.from({ length: n }, (_, i) => all.slice(i * each, i * each + each));
    } else {
      decks = [shuffle(makeHalf(['h', 'd']), rng), shuffle(makeHalf(['s', 'c']), rng)];
    }
    const fields = decks.map((d) => d.splice(-SLOTS));
    const piles = decks.map((d) => [d.pop()]);
    return { n, rules: { cpu: 'slow', same: false, ...rules }, decks, fields, piles, aside, place: decks.map(() => null), step: 0, last: null, flips: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return !over(s) && (p === undefined || p < 0 || s.place[p] === null); },
  // ranking は順位の順。winner は1位が1人だけのときその人、draw は全員が同じ順位
  result(s) {
    if (!over(s)) return null;
    const ranking = seats(s).sort((a, b) => s.place[a] - s.place[b]);
    const firsts = ranking.filter((p) => s.place[p] === 1);
    const res = { winner: firsts.length === 1 ? firsts[0] : null, draw: firsts.length === ranking.length, ranking, place: s.place.slice() };
    // 1位が並んだときだけ winners を付ける（sound.js の endSound は winners があると、ほかの全員を負けにする）
    if (firsts.length > 1 && !res.draw) res.winners = firsts;
    return res;
  },
  startSound: 'shuffle',
  // 効果音（sound.js の名前）。a = 前の局面、b = 今の局面、m = 打たれた手、me = 自分の番号
  sound(a, b, m) { return m.t === 'flip' ? 'draw' : 'card'; },
  cpuDelay(s) { return stuck(s) ? 1200 : DELAYS[s.rules.cpu] ?? DELAYS.slow; },

  resultText(res, me, pn) {
    if (res.draw) return '引き分け！';
    if (res.ranking.length > 2) {
      const order = res.ranking.map((p) => `${res.place[p]}位 ${pn(p)}`).join('・');
      if (me >= 0) return `あなたは${res.place[me]}位${res.place[me] === 1 ? '！🎉' : ''}（${order}）`;
      return order;
    }
    if (me >= 0) return res.winner === me ? 'あなたの勝ち！🎉' : 'あなたの負け…';
    return `${pn(res.winner)}の勝ち！`;
  },
  phaseText(s, me) {
    if (stuck(s)) return `${s.piles.length > 2 ? 'だれ' : 'どちら'}も出せません。${me < 0 || s.place[me] !== null ? '「スピード！」を待っています…' : '「スピード！」を押してください'}`; // 上がった人にはボタンが無い
    if (me >= 0 && s.place[me] !== null) return `あなたは${s.place[me]}位で上がりました。ほかの人の勝負を見守ろう`;
    return '早い者勝ち！ 出せる札をどんどん出そう';
  },

  apply(s0, m) {
    if (!m || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.piles.length || !this.canAct(s0, m.p)) return null;
    const s = clone(s0);
    const p = m.p;
    s.step += 1;
    if (m.t === 'play') {
      const slot = s.fields[p].indexOf(m.card);
      if (slot < 0 || !Number.isInteger(m.pile) || !s.piles[m.pile] || !fits(s, m.card, tops(s)[m.pile])) return null;
      s.piles[m.pile].push(m.card);
      s.fields[p][slot] = s.decks[p].length ? s.decks[p].pop() : null;
      s.last = { p, t: 'play', card: m.card, pile: m.pile };
    } else if (m.t === 'flip') {
      if (!stuck(s) || (m.f !== undefined && m.f !== s0.flips)) return null;
      for (const q of active(s)) {
        let card = s.decks[q].pop();
        if (!card) {
          const slot = s.fields[q].findIndex(Boolean);
          card = s.fields[q][slot];
          s.fields[q][slot] = null;
        }
        if (card) s.piles[q].push(card);
      }
      s.flips += 1;
      s.last = { p, t: 'flip' };
    } else {
      return null;
    }
    checkEnd(s);
    return s;
  },

  // CPU: 出せる札から適当に1枚。速さは詳細設定の cpuDelay で決まる。自分だけ出せないときは待つ（null）
  cpu(s, p) {
    if (s.place[p] !== null) return null;
    const list = movesOf(s, p);
    if (!list.length) return stuck(s) ? { t: 'flip', f: s.flips } : null;
    const { card, pile } = list[Math.floor(Math.random() * list.length)];
    return { t: 'play', card, pile };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    cur = { s, o, root };
    queueMicrotask(() => bounceBack(root, s, o.me >= 0 ? o.me : null)); // 先を越された札がはね返る（2026-11-19）。描き終えてから
    if (drag && (!o.canMove || !s.fields[me ?? 0]?.includes(drag.card))) endDrag();
    const n = s.piles.length;
    const bottom = me ?? 0;
    const others = seats(s).filter((p) => p !== bottom).sort((a, b) => ((a - bottom + n) % n) - ((b - bottom + n) % n));
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const can = o.canMove;
    const draw = () => this.render(root, s, o);
    const t = tops(s);

    root.innerHTML = '';
    root.className = 'board sp';

    const drawn = this.result(s)?.draw; // 引き分け（全員1位）では勝ちの色を付けない
    const side = (p, mine) => {
      const box = document.createElement('div');
      box.className = 'sp-side' + (mine ? ' mine' : '') + (n > 2 ? ' sp3' : '') + (n > 3 ? ' sp4' : '') + (s.place[p] === 1 && !drawn ? ' won' : '');
      const head = document.createElement('div');
      head.className = 'sp-head';
      const left = cardsLeft(s, p);
      head.textContent = `${nameP(p)}${n === 2 ? (p === 0 ? '（赤）' : '（黒）') : ''}・残り${left}枚（山 ${s.decks[p].length}）`;
      if (s.place[p] !== null && n > 2) head.textContent = `${nameP(p)}・${s.place[p]}位${left ? `（残り${left}枚）` : 'で上がり'}`;
      if (o.away[p]) head.textContent += '・応答なし';
      else if (o.sub?.[p]) head.textContent += '・CPU が代わりに';
      const row = document.createElement('div');
      row.className = 'sp-row';
      for (const card of s.fields[p]) {
        if (!card) {
          const empty = document.createElement('div');
          empty.className = 'pcard sp-empty';
          row.append(empty);
          continue;
        }
        const piles = seats(s).filter((i) => fits(s, card, t[i]));
        const ok = mine && can && piles.length > 0;
        const e = cardEl(card, 'div');
        e.dataset.card = card;
        if (ok) {
          e.classList.add('usable');
          e.onpointerdown = (ev) => {
            if (ev.button > 0) return;
            // つまんでいる間のほかの指は無視する（1枚目が台札の上に浮いたまま残った）。いちばん初めの指なら、離した知らせが届かなかった前の札を戻してつまみ直す
            if (drag && drag.id !== ev.pointerId) { if (!ev.isPrimary) return; endDrag(); }
            drag = { id: ev.pointerId, card, x0: ev.clientX, y0: ev.clientY, dx: 0, dy: 0, moved: false };
          };
        }
        if (drag?.card === card && drag.moved) { e.classList.add('sp-drag'); e.style.transform = `translate(${drag.dx}px, ${drag.dy}px)`; }
        row.append(e);
      }
      box.append(head, row);
      return box;
    };

    for (const p of others) root.append(side(p, false));

    const center = document.createElement('div');
    center.className = 'sp-center' + (n > 3 ? ' sp4' : '');
    seats(s).forEach((i) => {
      const e = cardEl(t[i], 'div');
      e.classList.add('sp-pile');
      e.dataset.pile = i;
      if (o.fresh && s.last?.pile === i && s.last.t === 'play') e.classList.add('pop');
      if (n > 2) {
        const slot = document.createElement('div');
        slot.className = 'sp-slot';
        const cap = document.createElement('span');
        cap.textContent = nameP(i); // 「スピード！」で札を出し直す人
        slot.append(e, cap);
        center.append(slot);
      } else center.append(e);
    });
    root.append(center);

    const msg = document.createElement('p');
    msg.className = 'cc-log';
    if (s.last?.t === 'flip') msg.textContent = `${nameP(s.last.p)}が「スピード！」`;
    else if (s.last) msg.textContent = `${nameP(s.last.p)}が ${cardLabel(s.last.card)} を出した`;
    else msg.textContent = '光っている札を、出せる台札の上まで動かして離すと出せます';
    root.append(msg);

    if (can && stuck(s)) {
      const actions = document.createElement('div');
      actions.className = 'cc-actions';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn primary sp-flip';
      b.textContent = 'スピード！';
      b.onclick = () => o.onMove({ t: 'flip', f: s.flips });
      actions.append(b);
      root.append(actions);
    }

    root.append(side(bottom, me !== null));
  },
};

/* ---------- スワイプ ---------- */

let cur = null; // いちばん新しい描き直しの { s, o, root }
let drag = null; // つかんでいる札 { id, card, x0, y0, dx, dy, moved }

// 先を越された札がはね返る（2026-11-19 の UI・UX の10回目。本人が決めたことは card-games.md）:
// 自分の札を出すと、自分の画面ではすぐ台札に乗る（main.js が手を先に足して送る）。ほかの人が一瞬早く同じ台札に出していると、ホストが自分の手を弾き（main.js の rebase）、
// 届いた手の一覧では札が手元に戻る。そのとき、戻った札を台札の所から手元へはね返して見せる。
// 見分け方（Claude の判断）: 出した札を sent に覚え、台札に乗ったのを見たあとで（landed）、3秒以内にその札が手元にまた現れたら弾かれたとみなす（出した札が手元に戻ることはほかに無い）
const BOUNCE_WAIT = 3000;
const BOUNCE_MS = 650;
// 返事を待つ間に次の札を出しても1枚目を見失わないよう、出した札は1枚ずつ別に覚える（2026-11-19 の Codex の点検。前は最後の1枚だけだった）
let sent = []; // 出した札 { card, pile, at, landed }
// はね返っている札（t0 = 始めた時刻）。ホストは弾いたあとに同じ一覧をもう一度送るので、0.1〜0.2秒後に盤が作り直される。そこで切れないよう、続きから動かす（2027-01-01）
let bounced = [];
function bounceBack(root, s, me) {
  if (me === null) { sent = []; bounced = []; return; }
  const now = Date.now();
  sent = sent.filter((x) => now - x.at <= BOUNCE_WAIT);
  for (const x of sent) if (s.piles[x.pile]?.includes(x.card)) x.landed = true;
  const back = sent.filter((x) => x.landed && s.fields[me]?.includes(x.card));
  sent = sent.filter((x) => !back.includes(x));
  bounced = [...bounced, ...back.map((x) => ({ card: x.card, pile: x.pile, t0: now }))]
    .filter((x) => now - x.t0 < BOUNCE_MS && s.fields[me]?.includes(x.card) && drag?.card !== x.card);
  for (const x of bounced) bounceOne(root, x.card, x.pile, now - x.t0);
}
function bounceOne(root, card, pile, ago) {
  const e = root.querySelector(`.sp-side.mine [data-card="${card}"]`);
  const p = root.querySelector(`.sp-pile[data-pile="${pile}"]`);
  if (!e || !p || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  const a = e.getBoundingClientRect(), b = p.getBoundingClientRect();
  const dx = b.left - a.left, dy = b.top - a.top;
  e.animate([
    { transform: `translate(${dx}px, ${dy}px)`, offset: 0 },
    { transform: `translate(${dx * 0.78}px, ${dy * 0.78}px) rotate(-9deg)`, offset: 0.18 },
    { transform: 'translate(0, 0) rotate(5deg)', offset: 0.7 },
    { transform: 'translate(0, 0) rotate(-3deg)', offset: 0.85 },
    { transform: 'translate(0, 0)' },
  ], { duration: BOUNCE_MS, delay: -ago, easing: 'ease-out' });
}

function cardNode() { return drag && cur?.root.querySelector(`.sp-side.mine [data-card="${drag.card}"]`); }
function endDrag() {
  const e = cardNode();
  if (e) { e.classList.remove('sp-drag'); e.style.transform = ''; }
  cur?.root.querySelectorAll('.sp-pile.drop').forEach((x) => x.classList.remove('drop'));
  drag = null;
}
// 指の下にある、その札を出せる台札の番号（無ければ -1）
function pileAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest?.('.sp-pile');
  if (!el || !cur?.root.contains(el)) return -1;
  const i = Number(el.dataset.pile);
  return fits(cur.s, drag.card, tops(cur.s)[i]) ? i : -1;
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    drag.dx = ev.clientX - drag.x0;
    drag.dy = ev.clientY - drag.y0;
    if (!drag.moved && Math.hypot(drag.dx, drag.dy) > 12) drag.moved = true;
    if (!drag.moved) return;
    const e = cardNode();
    if (e) { e.classList.add('sp-drag'); e.style.transform = `translate(${drag.dx}px, ${drag.dy}px)`; }
    const i = pileAt(ev.clientX, ev.clientY);
    cur.root.querySelectorAll('.sp-pile').forEach((x) => x.classList.toggle('drop', Number(x.dataset.pile) === i));
  });
  window.addEventListener('pointerup', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const { card, moved } = drag;
    const pile = moved ? pileAt(ev.clientX, ev.clientY) : -1; // 出せる台札の上で離したときだけ出す
    endDrag();
    if (pile >= 0 && cur.o.canMove) {
      sent.push({ card, pile, at: Date.now(), landed: false });
      cur.o.onMove({ t: 'play', card, pile });
    }
  });
  window.addEventListener('pointercancel', (ev) => { if (drag && ev.pointerId === drag.id) endDrag(); });
}
