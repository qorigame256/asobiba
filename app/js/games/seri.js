// せりあい（「ハゲタカのえじき」風。元の商品名は使わない）。2〜6人。
// 点数の札は -5〜-1 と 1〜10 の15枚。毎回1枚ずつ表にし、全員が手持ちの数字の札（1〜15。各1回ずつ使える）を同時に1枚出す。
// 同じ数字を出した人どうしは打ち消し合い、残った人の中で、点数の札がプラスなら一番大きい数を出した人が、
// マイナスなら一番小さい数を出した人が取る。全員が打ち消し合ったら、その点数の札は次の回に持ち越す（2026-10-05 本人承認）。
// 15回で終わり、取った点数の合計が多い人の勝ち。
// 決まりごと（Claude の判断）: 持ち越した札がたまったときは、いちばん新しく表にした札の向き（プラスかマイナスか）で決め、
// たまった札は全部まとめて取る。最後の回で持ち越しになった札は誰も取らない。
// 詳細設定「次の札」（2026-10-07。10回目の案）: 見せるにすると、次の回に表になる点数の札を、いまの札の横に小さく見せる（山の順番は前から決まっているので、見せるだけ）。
//   CPU は次の札を見ない（今までどおりの腕前のまま）。
// 詳細設定「プラスの札だけ」（2026-10-07 本人の決定。21回目の案。最初は なし）: マイナスの札を抜いた 1〜10 の10枚で競る。
//   Claude の判断: 回数も10回にし、数字の札も 1〜10 の10枚にする（15枚のままだと5枚余り、小さい札を捨て札にできて駆け引きが変わるため）。
//   なしのときは今までと全く同じ（山の切り方も同じ）。局面の rules.plus で見分ける。
// 詳細設定「2枚から選ぶ」（2026-12-15 の60回目の案。本人が選んだ。鍵は two、最初は なし）: 点数の札が毎回2枚表になる。
//   打ち消し合わずに残った人のうち、一番大きい数を出した人が点の多い方の札を取り、2番目に大きい数を出した人が残りを引き取る（札の向きでは変えない）。
//   Claude の判断: 回数と数字の札はそのままにするため、点数の札を2組まぜて山にする（15回・30枚。プラスの札だけなら10回・20枚）。
//   札は左右2つの置き場（pot・pot2）に1枚ずつ足していく。残った人が1人なら点の多い方だけを取り、もう一方は持ち越す。全員打ち消したら両方持ち越す。
//   点の多い方は置き場の合計で比べ、同じなら左（pot）。どちらを取るかは自動で決める（点が多い方がいつも得なので、選ぶ手は作らない）。
//   ありのときだけ局面に pot2 を持つ（なしでは今までと同じ局面と山）。CPU は、点の多い方がプラスなら今までどおり大きさに見合う札を出し、
//   両方ゼロ以下なら小さい札で取らないようにする。
// 詳細設定「出した札は次の人へ」（2026-12-28 の64回目の案。本人が選んだ。鍵は pass、最初は なし）: 出した数字の札が、次の回から次の席の人（名前の札の並びで右どなり。最後の人は先頭の人）の手札になる。
//   Claude の判断: 打ち消し合った札も渡る。手札はいつも同じ枚数のまま減らず、同じ数字を2枚以上持つことがある（札に ×2 と出す）。回数・取る人の決まりは変えない。
//   もらった札は、前の回の数字が開き終わるまで見せない（先に見せると、となりの人の出した数字が分かるため）。渡るかは rules.pass で見分ける。
// 手: { p, t: 'bid', r: 何回目か（0から）, v: 出す数 }。r と「この回はもう出したか」で、同じ手が2回来ても2回目は反則になる。

import { mulberry32, shuffle, esc, tapUp } from './util.js';
import { scoreChips, leaders, winnersText, ranks } from './party.js';

const POINTS = [-5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const PLUS = POINTS.filter((v) => v > 0); // プラスの札だけ（詳細設定）
const roundsOf = (s) => (s.pot2 ? s.deck.length / 2 : s.deck.length); // 回数 = 点数の札の数（2枚から選ぶでは半分） = 数字の札の数（15 か 10）
const clone = (s) => ({ ...s, bids: s.bids.slice(), hands: s.hands.map((h) => h.slice()), scores: s.scores.slice(), pot: s.pot.slice(), taken: s.taken.map((t) => t.slice()), ...(s.pot2 ? { pot2: s.pot2.slice() } : {}) });
const sum = (a) => a.reduce((x, y) => x + y, 0);

// 競りの結果を順に見せる（2026-11-25 の UI・UX の12回目。本人が選んだ案）: 出した数字を小さい順に1つずつ開き、
// 全部開いたら同じ数字どうしに打ち消しの線が入り、取った人の札が光って点（+8 など）が出る。
// Claude の判断: 1つごとに OPEN_STEP（多くても全部で2.4秒）、開き終わってから JUDGE_GAP で打ち消しと勝ち。それまで上の点数の札は足す前の点のまま
//   （先に点が増えると、だれが取ったかが分かるため）。札は席の順に並べたまま、開く順だけ小さい順にする。
//   演出は新しく決まった回を初めて描いたときだけ始め、描き直されても続きから出す。動きを減らす設定の端末では今までどおりいちどに出す。
const openStep = (n) => Math.min(450, 2400 / Math.max(1, n));
const JUDGE_GAP = 350;
const openAt = new Map(); // 対局の種:回 → 開き始めた時刻
let openTimer = null;
const quiet = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

let last = null; // 最後に描いた局面と描き方。押している間に作り直されたボタンも、これで描く
let sel = { key: null, v: null }; // 選び中の札（通信で描き直されても消えないように外に持つ）

export default {
  id: 'seri',
  name: 'せりあい',
  icon: '🦅',
  desc: '表になった点数の札を、数字の札を同時に出して競り落とす。同じ数字を出した人どうしは打ち消し合う',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 6,
  settings: [
    { key: 'plus', label: 'プラスの札だけ', desc: 'マイナスの札を抜いて、1〜10 の点数の札を 1〜10 の数字の札で競る（10回）。決まりが分かりやすい', def: false },
    { key: 'peek', label: '次の札', desc: '次の回に表になる点数の札を、先に見せる（いまの札を見送って次を狙う駆け引きができる）', def: false, choices: [[false, '見せない'], [true, '見せる']] },
    { key: 'two', label: '2枚から選ぶ', desc: '点数の札が毎回2枚表になる。一番大きい数を出した人が点の多い方を取り、2番目に大きい数を出した人が残りを引き取る（マイナスの札を押し付けられることも）', def: false },
    { key: 'pass', label: '出した札は次の人へ', desc: '使った数字の札が、次の回から次の人の手札になる。強い札を出すと、次の人が強くなる', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    if (rules.two) {
      const base = rules.plus ? PLUS : POINTS;
      const deck = shuffle([...base, ...base], mulberry32(seed));
      return {
        n, deck, rules: { peek: false, ...rules }, round: 0, pot: [deck[0]], pot2: [deck[1]], bids: Array(n).fill(null),
        hands: Array.from({ length: n }, () => Array.from({ length: base.length }, (_, i) => i + 1)),
        scores: Array(n).fill(0), taken: Array.from({ length: n }, () => []), last: null, step: 0,
      };
    }
    const deck = shuffle(rules.plus ? PLUS : POINTS, mulberry32(seed));
    return {
      n, deck, rules: { peek: false, ...rules }, round: 0, pot: [deck[0]], bids: Array(n).fill(null),
      hands: Array.from({ length: n }, () => Array.from({ length: deck.length }, (_, i) => i + 1)),
      scores: Array(n).fill(0), taken: Array.from({ length: n }, () => []), last: null, step: 0,
    };
  },

  ended(s) { return s.round >= roundsOf(s); },
  turn() { return null; },
  canAct(s, p) { return !this.ended(s) && p >= 0 && p < s.n && s.bids[p] === null; },
  cpuDelay() { return 1000; },
  startSound: 'shuffle',
  sound(a, b, m, me) {
    if (b.round > a.round) return 'chip';
    return m.p === me ? 'pop' : null;
  },

  result(s) {
    if (!this.ended(s)) return null;
    const winners = leaders(s.scores);
    const rk = ranks(s.scores);
    const ranking = Array.from({ length: s.n }, (_, p) => p).sort((a, b) => rk[a] - rk[b]);
    return { winner: winners[0], winners, ranking, place: rk }; // place: 席ごとの順位（同点は同じ。成績表の順位で点）
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s, me) {
    const done = s.bids.filter((x) => x !== null).length;
    if (me >= 0 && s.bids[me] !== null) return `ほかの人を待っています…（${done}/${s.n}人）`;
    return `${me < 0 ? 'みんなが出す札を選んでいます' : '出す札を選んでください'}（${done}/${s.n}人が出した）`;
  },

  apply(s0, m) {
    if (!m || m.t !== 'bid' || !Number.isInteger(m.p) || !this.canAct(s0, m.p) || m.r !== s0.round) return null;
    if (!s0.hands[m.p].includes(m.v)) return null;
    const s = clone(s0);
    s.step += 1;
    s.bids[m.p] = m.v;
    s.hands[m.p].splice(s.hands[m.p].indexOf(m.v), 1); // 1枚だけ減らす（次の人へ渡す遊び方では同じ数字を2枚持つことがある）
    if (s.bids.some((x) => x === null)) return s;
    if (s.rules.pass) s.hands = s.hands.map((h, p) => [...h, s.bids[(p - 1 + s.n) % s.n]].sort((a, b) => a - b));

    // 全員出したら開く
    const counts = {};
    for (const v of s.bids) counts[v] = (counts[v] ?? 0) + 1;
    const alive = s.bids.map((v, p) => (counts[v] === 1 ? p : -1)).filter((p) => p >= 0);
    if (s.pot2) return openTwo(this, s, counts, alive);
    const card = s.pot[s.pot.length - 1];
    let who = -1;
    if (alive.length) {
      const pick = card > 0 ? Math.max(...alive.map((p) => s.bids[p])) : Math.min(...alive.map((p) => s.bids[p]));
      who = s.bids.indexOf(pick);
    }
    s.last = { round: s.round, bids: s.bids.slice(), pot: s.pot.slice(), who, cancel: s.bids.map((v) => counts[v] > 1) };
    if (who >= 0) {
      s.scores[who] += sum(s.pot);
      s.taken[who].push(...s.pot);
      s.pot = [];
    }
    s.round += 1;
    s.bids = Array(s.n).fill(null);
    if (!this.ended(s)) s.pot.push(s.deck[s.round]);
    else s.last.lost = s.pot.slice(); // 最後に持ち越した札は誰も取らない
    return s;
  },

  // CPU: 点数の札の大きさ（の絶対値）に見合う強さの札を、手持ちの中からぶれを足して選ぶ
  cpu(s, p) {
    const hand = s.hands[p];
    // 2枚から選ぶ: 一番大きい数の人が点の多い方を取るので、その札の点に見合う強さで出す。両方ゼロ以下なら取りに行かない（小さい札）
    const val = s.pot2 ? Math.max(0, sum(s.pot), sum(s.pot2)) : Math.abs(sum(s.pot));
    // みんなが一番強い札に集まると打ち消し合うので、大きい札のときも上の方で散らす
    const want = Math.min(0.85, val / 12) * (hand.length - 1) + (Math.random() * 2 - 1) * Math.max(1, hand.length / 3);
    const i = Math.max(0, Math.min(hand.length - 1, Math.round(want)));
    return { t: 'bid', r: s.round, v: hand[i] };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    last = { s, o };
    const draw = () => this.render(root, last.s, { ...last.o, fresh: false }); // 選んだだけの描き直しで、前の手の動きをくり返さない
    const key = `${o.gk}:${s.round}:${s.n}`; // o.gk = 対局の鍵（始め直した対局の1回目に、前に選びかけた札が残らないように）
    if (sel.key !== key) sel = { key, v: null };
    const res = this.result(s);
    root.innerHTML = '';
    root.className = 'board sr';

    // 競りの結果を順に見せている途中か（left = 残りの時間）
    const L0 = s.last;
    const okey = L0 ? `${s.deck.join()}:${s.n}:${L0.round}` : ''; // 局面に種が無いので、山の並びで対局を見分ける
    if (L0 && o.fresh && !openAt.has(okey) && !quiet()) { openAt.set(okey, performance.now()); if (openAt.size > 40) openAt.delete(openAt.keys().next().value); }
    const passed = L0 && openAt.has(okey) ? performance.now() - openAt.get(okey) : Infinity;
    const judgeAt = L0 ? openStep(s.n) * s.n + JUDGE_GAP : 0;
    const opening = passed < judgeAt + 400;
    clearTimeout(openTimer);
    if (opening) openTimer = setTimeout(() => { if (root.isConnected && root.classList.contains('sr')) this.render(root, s, { ...o, fresh: false }); }, judgeAt + 430 - passed);
    const held = opening && passed < judgeAt && L0.who >= 0 ? s.scores.map((v, p) => v - gainOf(L0, p)) : s.scores;
    root.append(scoreChips({ ...o, me }, held, {
      won: res && !opening ? res.winners : [],
      extra: (p) => (res ? '' : s.bids[p] !== null ? '<span class="pt-ok">出した✓</span>' : '考え中…'),
    }));

    // 前の回の結果
    const L = s.last;
    if (L) {
      const box = document.createElement('div');
      box.className = 'sr-last' + (o.fresh && s.bids.every((x) => x === null) ? ' pop' : '') + (opening ? ' opening' : '');
      if (opening) box.style.setProperty('--j', `${Math.round(judgeAt - passed)}ms`);
      if (opening && res) box.dataset.endHold = String(Math.round(judgeAt + 400 - passed)); // 最後の回: 判子と勝ち負けの音・文は、取った人が出てから（main.js の render）
      const head = document.createElement('div');
      if (L.got) {
        // 2枚から選ぶ: 置き場ごとに、だれが取ったか（取った人がいなければ持ち越し）
        const side = (pile, p) => `${pile.map(potText).join('・')} → ${p >= 0 ? `<b>${esc(nameP(p))}</b>` : '持ち越し'}`;
        head.innerHTML = `${L.round + 1}回目: ` + (L.who >= 0 ? `${side(L.pot, L.got[0])}　／　${side(L.pot2, L.got[1])}` : '全員打ち消し合って、2枚とも次の回に持ち越し');
      } else {
        const pot = L.pot.map(potText).join('・');
        head.innerHTML = `${L.round + 1}回目（${pot}）: ` + (L.who >= 0 ? `<b>${esc(nameP(L.who))}</b>が取った` : '全員打ち消し合って、次の回に持ち越し');
      }
      const row = document.createElement('div');
      row.className = 'sr-bids';
      L.bids.forEach((v, p) => {
        const e = document.createElement('span');
        const took = tookAny(L, p);
        e.className = 'sr-bid' + (L.cancel[p] ? ' cancel' : '') + (took ? ' win' : '');
        e.innerHTML = `${esc(nameP(p))} <b>${v}</b>` + (took ? `<i class="sr-got">${potText(gainOf(L, p))}</i>` : '');
        if (opening) e.style.setProperty('--d', `${Math.round(openStep(s.n) * L.bids.filter((x, q) => x < v || (x === v && q < p)).length - passed)}ms`);
        row.append(e);
      });
      box.append(head, row);
      if (L.lost?.length) {
        const x = document.createElement('div');
        x.textContent = `最後に持ち越した ${L.lost.map(potText).join('・')} は誰も取れませんでした`;
        box.append(x);
      }
      root.append(box);
    }

    if (res) return;

    // いまの点数の札
    const now = document.createElement('div');
    now.className = 'sr-now';
    const card = s.pot[s.pot.length - 1];
    const pt = (v, small = '') => `<span class="sr-point${small}${v < 0 ? ' minus' : ''}">${potText(v)}</span>`;
    if (s.pot2) {
      // 2枚から選ぶ: 左右2つの置き場。点の多い方（一番大きい数の人が取る方）に印
      const nx = s.rules?.peek ? [s.deck[(s.round + 1) * 2], s.deck[(s.round + 1) * 2 + 1]] : null;
      const nextHtml = !nx ? '' : nx[0] === undefined ? '<span class="sr-next">次の札<br>なし（最後）</span>'
        : `<span class="sr-next">次の札${pt(nx[0], ' small')}${pt(nx[1], ' small')}</span>`;
      const big = sum(s.pot) >= sum(s.pot2) ? 0 : 1;
      const pile = (p, k) => `<span class="sr-pile${k === big ? ' big' : ''}">${p.map((v) => pt(v)).join('')}${p.length > 1 ? `<small>合計 ${potText(sum(p))}</small>` : ''}</span>`;
      now.innerHTML = `<div class="um-label">${s.round + 1}回目 / ${roundsOf(s)}</div>`
        + `<div class="sr-pots">${pile(s.pot, 0)}${pile(s.pot2, 1)}${nextHtml}</div>`
        + '<small>一番<b>大きい</b>数を出した人が点の多い方を、<b>2番目</b>の人が残りを取る</small>';
      root.append(now);
    } else {
      const next = s.rules?.peek ? s.deck[s.round + 1] : undefined;
      const nextHtml = next === undefined ? (s.rules?.peek ? '<span class="sr-next">次の札<br>なし（最後）</span>' : '')
        : `<span class="sr-next">次の札<span class="sr-point small${next < 0 ? ' minus' : ''}">${potText(next)}</span></span>`;
      now.innerHTML = `<div class="um-label">${s.round + 1}回目 / ${roundsOf(s)}</div>`
        + `<div class="sr-pots">${s.pot.map((v) => `<span class="sr-point${v < 0 ? ' minus' : ''}">${potText(v)}</span>`).join('')}${nextHtml}</div>`
        + `<small>${s.pot.length > 1 ? `持ち越し込みで合計 ${potText(sum(s.pot))}。` : ''}${card > 0 ? '一番<b>大きい</b>数を出した人が取る' : '一番<b>小さい</b>数を出した人が取る（取りたくない札）'}</small>`;
      root.append(now);
    }

    if (me === null) return;
    const head = document.createElement('div');
    head.className = 'cc-hand-head';
    const say = document.createElement('span'); // 文は1つの部品にまとめる（見出しは横並びなので、CPU の顔の絵が文と分かれて1段目に残った）
    say.textContent = o.canMove ? '出す数字の札を選ぶ（同じ数字を出した人とは打ち消し合います）'
      : `${o.watching ? `${o.names[me]}は ` : ''}${s.bids[me] === null ? '札を選んでいます…' : `${s.bids[me]} を出しました。ほかの人を待っています…`}`; // 観戦の人がこの席の画面を見ているとき、まだ出していないことがある
    head.append(say);
    root.append(head);
    // 次の人へ渡す遊び方: 前の人からもらった札（開き終わるまでは見せない）
    const pass = !!s.rules?.pass;
    const got = pass && L ? L.bids[(me - 1 + s.n) % s.n] : null;
    const hidden = got !== null && opening && passed < judgeAt;
    const hand = s.hands[me].slice();
    if (hidden && hand.includes(got)) hand.splice(hand.indexOf(got), 1);
    if (pass) {
      const note = document.createElement('p');
      note.className = 'sr-pass';
      note.innerHTML = `${got !== null && !hidden ? `<b>${esc(nameP((me - 1 + s.n) % s.n))}</b>から <b>${got}</b> をもらった・` : ''}出した札は <b>${esc(nameP((me + 1) % s.n))}</b> へ渡る`;
      root.append(note);
    }
    const row = document.createElement('div');
    row.className = 'sr-hand';
    for (let v = 1; v <= roundsOf(s); v++) {
      const num = hand.filter((x) => x === v).length;
      const has = num > 0;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sr-card' + (sel.v === v ? ' on' : '') + (!has ? ' used' : '') + (s.bids[me] === v ? ' sent' : '') + (v === got && !hidden && has ? ' got' : '');
      b.textContent = String(v);
      if (num > 1) b.insertAdjacentHTML('beforeend', `<small>×${num}</small>`);
      b.disabled = !has || !o.canMove;
      tapUp(b, () => { sel.v = v; draw(); });
      row.append(b);
    }
    root.append(row);
    if (o.canMove) {
      const act = document.createElement('div');
      act.className = 'cc-actions';
      const ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'btn primary';
      // 前の回の発表の途中は出せない（全員がすぐ出すと次の回の結果で発表が途中で消えた。2026-11-25 の Codex の点検のあと本人が推奨を承認）。札は選んでおける
      ok.textContent = opening ? '発表中…' : sel.v === null ? '札を選んでください' : `${sel.v} を出す`;
      ok.disabled = sel.v === null || opening;
      tapUp(ok, () => o.onMove({ t: 'bid', r: s.round, v: sel.v }));
      act.append(ok);
      root.append(act);
    }
  },
};

const potText = (v) => (v > 0 ? '+' + v : String(v));

// 2枚から選ぶ（詳細設定 two）の開き方。s は写した局面（出した札はもう入れてある）
function openTwo(g, s, counts, alive) {
  const order = alive.slice().sort((a, b) => s.bids[b] - s.bids[a]);
  const piles = [s.pot, s.pot2];
  const big = sum(s.pot) >= sum(s.pot2) ? 0 : 1; // 点の多い方（同じなら左）
  const [first = -1, second = -1] = order;
  // got: 置き場ごとに取った人（-1 は持ち越し）
  const got = [-1, -1];
  if (first >= 0) got[big] = first;
  if (second >= 0) got[1 - big] = second;
  s.last = { round: s.round, bids: s.bids.slice(), pot: s.pot.slice(), pot2: s.pot2.slice(), who: first, got, cancel: s.bids.map((v) => counts[v] > 1) };
  got.forEach((p, k) => {
    if (p < 0) return;
    s.scores[p] += sum(piles[k]);
    s.taken[p].push(...piles[k]);
    piles[k] = [];
  });
  [s.pot, s.pot2] = piles;
  s.round += 1;
  s.bids = Array(s.n).fill(null);
  if (!g.ended(s)) { s.pot = [...s.pot, s.deck[s.round * 2]]; s.pot2 = [...s.pot2, s.deck[s.round * 2 + 1]]; } else s.last.lost = [...s.pot, ...s.pot2];
  return s;
}
// 席 p がその回に取った点（2枚から選ぶでは置き場ごとの got から。なしでは who だけが pot を取る）
const gainOf = (L, p) => (L.got ? L.got.reduce((a, q, k) => (q === p ? a + sum(k ? L.pot2 : L.pot) : a), 0) : p === L.who ? sum(L.pot) : 0);
const tookAny = (L, p) => (L.got ? L.got.includes(p) : p === L.who);
