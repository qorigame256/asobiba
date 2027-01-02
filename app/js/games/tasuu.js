// 多数決の陣地（2026-11-27 本人が選んだ、Claude が考えた独自ルール。分かれ目は Claude の推奨を本人が承認）。2〜4人（詳細設定「人数」）。
// 点の付いた5つの陣地に、順番に石を1つずつ置く。陣地が埋まったら、そこにいちばん多く置いた人がその点を取る。全部の陣地が埋まったら、点の多い人の勝ち。
//
// 本人が承認した分かれ目: 陣地は5つで、点の 2〜6 を対局ごとに並べ替える（対局の種 seed から。全員の端末で同じ並び）。1つの陣地に石は5つまで。
//   いちばん多い人が並んだら、その陣地はだれも取らない。全部の陣地が埋まったら終わり。
// Claude の判断: 置けるのは埋まっていない陣地ならどこでも。順番は席の順に回る（石は全部で25個なので、2人なら1番手が13個・2番手が12個置く。
//   3人は 9・8・8、4人は 7・6・6・6。もう一回では順番が回る）。陣地は5つ目の石が置かれたその場で決まる。
//   点のいちばん多い人が並んだら引き分け（3〜4人は成績表で順位の点）。2人では1つの陣地で並ぶことは無い（5つは奇数）。
// おまけ点（本人の選択「後の席におまけ点」。2026-11-27）: 2人は2番手に4点（本人が承認した数）。2人を読み切ると、点の並び120通りのすべてで
//   最善どうしなら1番手が4点差で勝つため（おまけ4点で最善どうしは引き分け。つよいどうし20局が全部引き分け）。
//   3〜4人の数は Claude の判断: つよいどうし（試し打ち）で、並んだら頭数で分けた席ごとの取り分を比べて決めた。
//   3人 0・1・2点 → 36%・36%・27%（並んだ局 53%）。なし 43%・29%・28%、0・1・1 は 40%・44%・15%、0・0.5・1 は 50%・41%・10%。
//   4人 0・1・2・2点 → 32%・23%・30%・15%（並んだ局 49%）。なし 81%・8%・9%・1%、0・1・2・3 は 27%・15%・25%・33%、0・2・2・2 は 8%・55%・22%・14%。
//   CPU は「自分の点 − いちばん多い人の点」で打つので、おまけ点を持った席がほかの CPU に狙われ、数を変えると取り分が大きく入れ替わる（人どうしの釣り合いは未確認）。
//
// 局面: { n, pts: 陣地ごとの点, bonus: 席ごとのおまけ点, zones: 陣地ごとに置いた人の席を置いた順に並べた配列, turn, last: 直前に置いた陣地（無ければ null）, moves: 置いた数 }。
// 手 = 陣地の番号 0〜4。
//
// 「一斉に置く」（2026-11-27 の49回目の案。本人が選んだ。詳細設定 together、最初は なし）: 1回ごとに全員がこっそり陣地を選び、そろったら同時に開いて置く。
// Claude の判断: 盤のゲームは番の人が1人ずつ打つ作りなので、選ぶのは席の順だが、全員が選び終わるまでほかの人の選びは画面に出さない（自分の選びだけ薄く出す）。
//   簡易の隠し方（全員の端末が知っている）。CPU はほかの人の選びを見ないで選ぶ。「相手の迷いを見せる」は使わない（noPeek）。
//   1つの陣地に空きより多くの石が来たら、その陣地を選んだ石は全部はじかれ（置かれない）、その陣地はその場で締め切り、いまの石で決まる（石が5つ無くても）。
//   はじめは「先に入る人から入れる」にしたが、最後の1つの空きを毎回同じ席が取り、2人のつよいどうしで 1番手 74勝・2番手 24勝（100局）と偏ったため、席で差の出ないこの形にした。
//   全部の陣地が埋まるか締め切られたら終わり。おまけ点は付けない（実測は BONUS の下）。
//   ありのときだけ局面に tog: true・pend: [席ごとのこの回の選び か null]・shut: [陣地ごとの締め切りか]・rev: 直前に開いた回 { picks: 選び, got: 入ったか } を持つ（なしなら今までと同じ局面）。
//   turn はまだ選んでいない人のうち席の番号の小さい人。
//
// 「大きな石」（2026-11-30 の50回目の案。本人が選んだ。詳細設定 big、最初は なし）: 1人1個だけ、1つで2個分に数える石を置ける。
// Claude の判断: 置き場は1つ分（陣地の石は5つまでのまま、全部で25個のまま）。手 = 陣地の番号 + BIG（10）。「大きな石で置く」を押してから陣地を押す。
//   一斉に置くでは使えない（together が先。両方ありなら一斉に置くだけになる）。ありのときだけ局面に big: [席ごとに 使っていなければ null・使ったら { z: 陣地, k: その陣地で何番目の石か }] を持つ。
//   おまけ点は今と同じ（BONUS）。つよいどうしの実測（2026-11-30）: 2人 おまけ 4点で 1番手 9勝・2番手 24勝・引き分け 67（100局）。おまけ 3点では 75・25・0、0点では 78・17・5（100局ずつ）と
//   1番手に大きく寄るので、4点のままがいちばん釣り合う。3人 6・4・5・引き分け 45、4人 3・2・0・0・引き分け 55（60局ずつ。CPU どうしは同じ打ち方なので並びやすい）。
//   CPU は2人でも読み切らず、試し打ち（rolloutBig）で大きな石の手も比べる。形勢は数えない。
//   強さの順（2人、60局・40局）: ふつう-よわい 38・15・7、よわい-ふつう 1・57・2、つよい-ふつう 19・15・6、ふつう-つよい 1・34・5。1手の最長 約0.2秒
//
// 「石を動かす」（2026-12-07 の55回目の案。本人が選んだ。詳細設定 shift、最初は なし）: 1人1回だけ、石を置くかわりに、まだ埋まっていない陣地にある自分の石を1つ、
// ほかの埋まっていない陣地へ移せる。
// Claude の判断: 手 = SHIFT（100）+ 元の陣地 * 5 + 行き先の陣地。動かすのは元の陣地の自分のふつうの石のうち、いちばんあとに置いたもの（大きな石は動かせない）。
//   動かす手は石を置かないので、全部で25個置くまで続くのは同じ（そのぶん番が1つ多く回る）。行き先がそれで埋まったら、置いたときと同じくその場で決まる。
//   一斉に置くでは使えない（together が先）。大きな石とは一緒に使える。「石を動かす」を押し、元の陣地 → 行き先の陣地の順に押す。
//   ありのときだけ局面に shift: [席ごとに 使っていなければ null・使ったら { f, t }]・mv: 直前の手が動かす手なら { p, f, t }（ほかの手では null）を持つ。
//   CPU は、だれかが動かす手を残している間は2人でも読み切らず、大きな石と同じ試し打ち（rolloutBig）で動かす手も比べる（試しの中ではだれも動かさない）。形勢も数えない。
//   2人の2番手のおまけ点は3点にする（SHIFT_BONUS2。3〜4人は今のまま）。CPU どうし160局ずつの実測（2026-12-07。1番手の勝ち・2番手の勝ち・引き分け）:
//     おまけ4点 つよいどうし 15・61・84、ふつうどうし 35・96・29（2番手に大きく寄る）／おまけ3点 つよいどうし 101・59・0、ふつうどうし 61・99・0（合わせて 162・158）。
//   動かす手は CPU どうしで1局に 1.3〜1.9回使った。強さの順（2人・60局。強い方の勝ち・負け）: ふつう-よわい 54・4、つよい-ふつう 41・9（おまけ4点で測った）。

import { CPU_SETTING, TAP_PEEK_SETTING, col, mulberry32, shuffle, judgeOf, noteLine } from './util.js';

const ZONES = 5;
const CAP = 5;
const POINTS = [2, 3, 4, 5, 6];
// 後の席のおまけ点（決め方と実測はファイルの先頭）
export const BONUS = { 2: [0, 4], 3: [0, 1, 2], 4: [0, 1, 2, 2] };
// 一斉に置くときは、おまけ点を付けない。席で差が出ないため（つよいどうし、2026-11-27 の実測）:
//   2人 1番手 38勝・2番手 37勝・引き分け 125（200局）、3人 35・29・42・引き分け 14（120局）、4人 13・11・14・10・引き分け 72（120局）。
//   強さの順: ふつう-よわい 90・5・5、つよい-ふつう 75・9・16 と 81・7・12（各100局）。1手の最長 33ms

// 一斉に置く: そろった回の選びを置く。空きより多く来た陣地は全部はじいて締め切る。席ごとに入ったかを返す（zones と shut を書き換える）
function placeRound(zones, shut, picks, n) {
  const got = new Array(n).fill(false);
  for (let z = 0; z < ZONES; z++) {
    const who = [];
    for (let p = 0; p < n; p++) if (picks[p] === z) who.push(p);
    if (!who.length) continue;
    if (who.length > CAP - zones[z].length) { shut[z] = true; continue; }
    zones[z] = [...zones[z], ...who];
    for (const p of who) got[p] = true;
  }
  return got;
}

// 陣地 z の石の数（席ごと）。plus: 大きな石をこの陣地に置いた席の一覧（その席は1つ多く数える）
const countIn = (n, z, plus = null) => {
  const c = new Array(n).fill(0);
  for (const p of z) c[p]++;
  if (plus) for (const p of plus) c[p]++;
  return c;
};
// 大きな石: 陣地 i に大きな石を置いた席の一覧（大きな石を使わない遊び方なら null）
export const bigsAt = (s, i) => (s.big ? s.big.map((b, p) => (b && b.z === i ? p : -1)).filter((p) => p >= 0) : null);
// 埋まった（shut なら締め切った）陣地を取った人（並んだら -1。石が無いときも -1。埋まっていなければ null）。plus は countIn と同じ
export function ownerOf(n, z, shut = false, plus = null) {
  if (z.length < CAP && !shut) return null;
  const c = countIn(n, z, plus);
  const top = Math.max(...c);
  const w = c.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0);
  return w.length === 1 ? w[0] : -1;
}
// 席ごとの取った点
export function scoresOf(s) {
  const sc = s.bonus.slice();
  s.zones.forEach((z, i) => {
    const w = ownerOf(s.n, z, !!s.shut?.[i], bigsAt(s, i));
    if (w !== null && w >= 0) sc[w] += s.pts[i];
  });
  return sc;
}
// 決まった陣地の石を、人ごとの列に並べた形（2026-11-27 の UI・UX の14回目「数比べ」）。列は席の順、いちばん多い人の列（取った人）に lead。
// stones: 置いた順の石の要素（無ければ作る）。bigK: 大きな石の、置いた順の番号の Set（作るときに大きく描く）。返すのは入れ物
function groupEl(n, z, w, stones, bigK = null) {
  const grp = document.createElement('div');
  const seats = [...new Set(z)].sort((a, b) => a - b);
  grp.className = 'tsu-grp' + (seats.length > 2 ? ' many' : ''); // many: 3列・4列では列の余白と枠を無くして石に幅を回す（前は4人のスマホで石が 4px ほどに縮んでいた。2026-12-29）
  grp.style.setProperty('--nc', seats.length);
  const cols = new Map(seats.map((p) => {
    const c = document.createElement('div');
    c.className = 'tsu-col p' + col(p) + (p === w ? ' lead' : '');
    grp.append(c);
    return [p, c];
  }));
  z.forEach((p, k) => {
    const sl = document.createElement('span');
    sl.className = 'tsu-slot';
    sl.append(stones?.[k] ?? Object.assign(document.createElement('span'), { className: 'tsu-stone p' + col(p) + (bigK?.has(k) ? ' big' : '') }));
    cols.get(p).append(sl);
  });
  return grp;
}
// 数比べの動き: いまの石の置き場（slots）を、人ごとの列（groupEl）へ滑らせて並べ替え、取った人の列を光らせてから、点の札をその人の点の数字（状態の欄）へ飛ばす。
// 測るのは描き直しが済んでから（setTimeout。CLAUDE.md の「描き直しの途中で測らない」）。途中で描き直されたら（要素が外れたら）やめる
const TAG_MS = 560 + 650; // 並べ替え始めてから、点の札が着くまで
// いま決まった陣地の並べ替えが始まるまで。一斉に置く回は石が落ちてから、動かした石で埋まったときは飛んで着いてから
const regroupAt = (s) => (s.tog ? 1250 : s.mv ? FLY_LAND + 250 : 450);
function regroupLater(box, slots, stones, z, n, w, pt, delay) {
  setTimeout(() => {
    if (!box.isConnected || !slots.isConnected) return;
    const first = stones.map((e) => e.getBoundingClientRect());
    const grp = groupEl(n, z, -2, stones.map((e) => { e.classList.remove('pop', 'last', 'drop'); return e; }));
    slots.replaceWith(grp);
    stones.forEach((e, k) => {
      const l = e.getBoundingClientRect();
      e.animate([{ transform: `translate(${first[k].left - l.left}px, ${first[k].top - l.top}px)` }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2, .8, .2, 1)' });
    });
    setTimeout(() => {
      if (!grp.isConnected) return;
      if (w >= 0) grp.querySelector(`.tsu-col.p${col(w)}`)?.classList.add('lead');
      const to = w >= 0 ? document.querySelector(`[data-roll="tsu${w}"]`) : null;
      const a = pt.getBoundingClientRect();
      const b = to?.getBoundingClientRect();
      if (!b?.width || !a.width) return;
      const fly = pt.cloneNode(true);
      fly.classList.add('tsu-fly');
      Object.assign(fly.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', margin: '0', zIndex: '60', pointerEvents: 'none' });
      document.body.append(fly);
      const dx = b.left + b.width / 2 - (a.left + a.width / 2);
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      const anim = fly.animate([
        { transform: 'none', opacity: 1 },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 30}px) scale(1.15)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${dx}px, ${dy}px) scale(.45)`, opacity: 0.25 },
      ], { duration: 650, easing: 'ease-in-out' });
      anim.onfinish = anim.oncancel = () => fly.remove();
    }, 560);
  }, delay);
}

// 動かした石が飛んで移る（2026-12-07 の UI・UX の25回目。本人がおすすめの6つを選んだ。board-games.md）
// Claude の判断: 石を動かす手が届いたら、その石の写しを元の陣地の石があった所から持ち上げ（FLY_LIFT）、弧を描いて行き先の陣地の石の所へ飛ばし（FLY_MS）、着いたら少しつぶれる。
//   飛んでいる間は行き先の石を隠し、2つの陣地の席ごとの数は動かす前の数を出しておき、着いたら今の数にして「−1」「+1」を浮かべる（動かした人の色）。
//   元の石があった所は、前に描いた陣地の並び（seenZones）と比べて見つける（無ければいちばん上の石の所）。
//   描き直されても、始めた時刻からの続きで飛ぶ（自分の手が中継サーバーから戻ったとき など。写しは描き直しのたびに作り直す）。動きを減らす設定では出さない。
const FLY_LIFT = 200;
const FLY_MS = 550;
const FLY_LAND = FLY_LIFT + FLY_MS;
let shiftFx = null; // 飛ばし始めた動かす手（鍵・時刻・席・元と行き先の陣地・元の石の番号）
let seenZones = null; // 前に画面に描いた陣地の並び（点の並びが同じ対局のときだけ使う）
let flyEls = []; // 飛んでいる写しと浮かぶ数（描き直すたびに消して作り直す）
const tallyHtml = (c) => {
  const mx = Math.max(...c);
  return c.map((v, p) => (v ? `<b class="p${col(p)}${v === mx ? ' lead' : ''}">${v}</b>` : '')).filter(Boolean).join('');
};
function shiftFly(fx, from, to, dest, tallies) {
  for (const e of flyEls) e.remove();
  const made = [];
  flyEls = made;
  const ago = Date.now() - fx.t0;
  const pc = `var(--p${col(fx.p)})`;
  if (ago < FLY_LAND && from && to) {
    const a = from.getBoundingClientRect();
    const b = to.getBoundingClientRect();
    if (a.width && b.width) {
      const g = document.createElement('span');
      g.className = 'tsu-stone tsu-flyst';
      g.setAttribute('aria-hidden', 'true');
      g.style.setProperty('--pc', pc);
      Object.assign(g.style, { left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px' });
      document.body.append(g);
      made.push(g);
      const dx = b.left - a.left;
      const dy = b.top - a.top;
      const arc = 36 + Math.abs(dx) * 0.15;
      const lift = FLY_LIFT / FLY_LAND;
      const kf = [{ transform: 'translate(0px, 0px) scale(1)', offset: 0 }, { transform: 'translate(0px, -8px) scale(1.14)', offset: lift }];
      for (let i = 1; i <= 6; i++) {
        const u = i / 6;
        kf.push({ transform: `translate(${(dx * u).toFixed(1)}px, ${(-8 + (dy + 8) * u - arc * Math.sin(Math.PI * u)).toFixed(1)}px) scale(${(1.14 - 0.14 * u).toFixed(3)})`, offset: lift + (1 - lift) * u });
      }
      g.animate(kf, { duration: FLY_LAND, delay: -ago, fill: 'both' });
    }
  }
  // 行き先の石: 着くまで隠し、着いたら少しつぶれる
  if (dest) {
    if (ago < FLY_LAND) { dest.style.opacity = '0'; setTimeout(() => { if (dest.isConnected) { dest.style.opacity = ''; dest.classList.add('tsu-land'); } }, FLY_LAND - ago); }
    else if (ago < FLY_LAND + 220) { dest.classList.add('tsu-land'); dest.style.animationDelay = `${FLY_LAND - ago}ms`; }
  }
  // 2つの陣地の数: 着くまでは動かす前の数。着いたら今の数にして「−1」「+1」（数の欄は空だと幅が無いので、浮かぶ数は陣地の枠の下のほうを基準にする）
  const rects = tallies.map(([, , , box]) => box?.getBoundingClientRect() ?? null);
  tallies.forEach(([el, old, now]) => {
    if (!el) return;
    if (ago < FLY_LAND) { el.innerHTML = tallyHtml(old); setTimeout(() => { if (el.isConnected) el.innerHTML = tallyHtml(now); }, FLY_LAND - ago); }
  });
  if (ago < FLY_LAND + 900) {
    tallies.forEach((_, k) => {
      const r = rects[k];
      if (!r?.width) return;
      const f = document.createElement('span');
      f.className = 'tsu-float';
      f.textContent = k === 0 ? '−1' : '+1';
      f.style.setProperty('--pc', pc);
      f.style.setProperty('--dl', `${FLY_LAND - ago}ms`);
      Object.assign(f.style, { left: r.left + r.width / 2 + 'px', top: r.bottom - 24 + 'px' });
      document.body.append(f);
      made.push(f);
      setTimeout(() => f.remove(), Math.max(0, FLY_LAND + 900 - ago));
    });
  }
  setTimeout(() => { for (const e of made) if (!e.classList.contains('tsu-float')) e.remove(); }, Math.max(0, FLY_LAND - ago) + 40);
}

let bigSel = { key: null, on: false }; // 大きな石で置くを押している途中か（この端末だけ。描き直しで消えないよう外に持つ）
let shiftSel = { key: null, on: false, from: null }; // 石を動かすを押している途中か・選んだ元の陣地（同じ）
const doneAt = (s, i) => s.zones[i].length >= CAP || !!s.shut?.[i]; // 埋まったか締め切った陣地
const legalOf = (s) => s.zones.map((z, i) => (doneAt(s, i) ? -1 : i)).filter((i) => i >= 0);
export const BIG = 10; // 大きな石で置く手 = 陣地の番号 + BIG
const bigLeft = (s, p = s.turn) => !!s.big && s.big[p] === null;
const legalAll = (s) => { const m = legalOf(s); return bigLeft(s) ? [...m, ...m.map((i) => i + BIG)] : m; }; // 大きな石の手も入れた一覧（CPU）
export const SHIFT = 100; // 石を動かす手 = SHIFT + 元の陣地 * ZONES + 行き先の陣地
export const SHIFT_BONUS2 = 3; // 石を動かすありの2人の、2番手のおまけ点（決め方はファイルの先頭）
const shiftLeft = (s, p = s.turn) => !!s.shift && s.shift[p] === null;
// 席 p が陣地 z で動かせる石の、置いた順の番号（大きな石は除いて、いちばんあとに置いたもの。無ければ -1）
const movableAt = (s, z, p) => {
  const bigK = s.big?.[p]?.z === z ? s.big[p].k : -1;
  for (let k = s.zones[z].length - 1; k >= 0; k--) if (s.zones[z][k] === p && k !== bigK) return k;
  return -1;
};
// 石を動かす手の一覧（元は埋まっていない陣地で自分のふつうの石がある所、行き先はほかの埋まっていない陣地）
export function shiftMoves(s, p = s.turn) {
  if (!shiftLeft(s, p) || s.tog) return [];
  const open = legalOf(s);
  const out = [];
  for (const f of open) if (movableAt(s, f, p) >= 0) for (const t of open) if (t !== f) out.push(SHIFT + f * ZONES + t);
  return out;
}
const shiftOpen = (s) => !!s.shift && s.shift.some((x) => x === null); // だれかが動かす手を残している

/* ---------- CPU ---------- */

// 速く数えるため、CPU の中では陣地ごと・席ごとの石の数（cnt[陣地][席]。大きな石は2つと数える）と陣地の石の数（len）で持つ
const countsOf = (s) => ({ cnt: s.zones.map((z, i) => countIn(s.n, z, bigsAt(s, i))), len: s.zones.map((z, i) => (s.shut?.[i] ? CAP : z.length)) }); // 締め切った陣地は埋まったと数える
// 埋まった陣地を取った人（並んだら -1）
function winnerOfCnt(c) {
  let top = -1, who = -1;
  for (let p = 0; p < c.length; p++) {
    if (c[p] > top) { top = c[p]; who = p; } else if (c[p] === top) who = -1;
  }
  return who;
}

// 2人の読み切り。手ごとに、手番の人から見た「これから取る点 − 相手がこれから取る点」（両者が最善）を返す。
// 2人の局面の数は始めからでも約55万で、手元の PC で 0.13 秒（2026-11-27 の実測）。陣地ごとの (1番手の数, 2番手の数) を36進で1つの数にして覚える。
// 1つの陣地に5つなので、2人では並ぶことが無い（多い方が取る）
// 同じ局面をまた聞かれたとき（観戦の形勢の帯は描き直すたびに聞く）のために、答えだけを最近の30局面ぶん覚えておく（読みの途中の表は捨てる。始めの局面の表は約44MB）
const solved = new Map();
function solve2(s) {
  const sig = `${s.pts}|${s.turn}|${s.zones.map((z) => z.join('')).join('/')}`;
  const hit = solved.get(sig);
  if (hit) return hit;
  const out = solve2raw(s);
  solved.set(sig, out);
  if (solved.size > 30) solved.delete(solved.keys().next().value);
  return out;
}
function solve2raw(s) {
  const { cnt } = countsOf(s);
  const a = cnt.map((c) => c[0]);
  const b = cnt.map((c) => c[1]);
  const memo = new Map();
  // turn の人がマス i に置いた（mine[i] は置いたあと）ときに取る点
  const gainOf = (i, mine) => (a[i] + b[i] === CAP ? (mine[i] * 2 > CAP ? s.pts[i] : -s.pts[i]) : 0);
  const rec = (turn) => {
    let key = 0;
    for (let i = 0; i < ZONES; i++) key = key * 36 + a[i] * 6 + b[i];
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    const mine = turn === 0 ? a : b;
    let best = -Infinity;
    for (let i = 0; i < ZONES; i++) {
      if (a[i] + b[i] >= CAP) continue;
      mine[i]++;
      const v = gainOf(i, mine) - rec(1 - turn);
      mine[i]--;
      if (v > best) best = v;
    }
    if (best === -Infinity) best = 0;
    memo.set(key, best);
    return best;
  };
  const mine = s.turn === 0 ? a : b;
  const moves = legalOf(s).map((i) => {
    mine[i]++;
    const v = gainOf(i, mine) - rec(1 - s.turn);
    mine[i]--;
    return { i, v };
  });
  return { moves, rest: moves.length ? Math.max(...moves.map((x) => x.v)) : 0 };
}
const best2 = (s) => {
  const { moves, rest } = solve2(s);
  return moves.filter((x) => x.v === rest).map((x) => x.i);
};

// 3〜4人: 手ごとに「その手のあと、全員が空いた陣地へ適当に置いて最後まで行く」試しを tries 回して、
// 自分の点 − ほかの人でいちばん多い人の点（おまけ点も入れる）の平均がいちばん良い手
function rollout(s, tries) {
  const { cnt: c0, len: l0 } = countsOf(s);
  const moves = legalOf(s);
  const n = s.n;
  const me = s.turn;
  let bestV = -Infinity;
  let top = [];
  for (const m of moves) {
    let sum = 0;
    for (let t = 0; t < tries; t++) {
      const cnt = c0.map((c) => c.slice());
      const len = l0.slice();
      let turn = me;
      let z = m;
      for (;;) {
        cnt[z][turn]++;
        len[z]++;
        turn = (turn + 1) % n;
        const open = [];
        for (let i = 0; i < ZONES; i++) if (len[i] < CAP) open.push(i);
        if (!open.length) break;
        z = open[Math.floor(Math.random() * open.length)];
      }
      const sc = s.bonus.slice();
      for (let i = 0; i < ZONES; i++) { const w = winnerOfCnt(cnt[i]); if (w >= 0) sc[w] += s.pts[i]; }
      let other = -Infinity;
      for (let p = 0; p < n; p++) if (p !== me && sc[p] > other) other = sc[p];
      sum += sc[me] - other;
    }
    const v = sum / tries;
    if (v > bestV) { bestV = v; top = [m]; } else if (v === bestV) top.push(m);
  }
  return top;
}

// よわい: 4割は適当。ほかは、置いて陣地が埋まり自分が取れるならそこ、なければ埋まって取られる陣地を避けて適当
// ふつう: 2人は読み切りの手を選ぶが 2割は適当。3〜4人は試し40回で選び、1割は適当
// つよい: 2人は読み切り。3〜4人は試し300回
// 120局の実測（強い方の勝ち・負け・引き分け。2026-11-27。おまけ点あり）: 2人 ふつう-よわい 103・12・5、つよい-ふつう（60局）37・0・23、
//   3人 ふつう-よわい 102・11・7、つよい-よわい 107・4・9、4人 93・15・12、102・11・7。1手の最長は 2人の読み切りの始めの手で約0.2〜0.35秒（一時的に約44MB）、3〜4人 28ms
const LEVEL = { weak: { slip: 0.4 }, normal: { slip2: 0.2, slip: 0.1, tries: 40 }, strong: { slip2: 0, slip: 0, tries: 300 } };
function weakPick(s) {
  const moves = legalOf(s);
  const good = [];
  const safe = [];
  for (const i of moves) {
    if (s.zones[i].length === CAP - 1) {
      const w = ownerOf(s.n, [...s.zones[i], s.turn]);
      if (w === s.turn) good.push(i);
    } else safe.push(i);
  }
  return good.length ? good : safe.length ? safe : moves;
}
// 一斉に置く: 手ごとに「この回のほかの人の選びは空いた陣地から適当（実際の選びは見ない）、そのあとも全員が適当に選んで最後まで行く」試しを tries 回して、
// 自分の点 − ほかの人でいちばん多い人の点の平均がいちばん良い手
function rolloutTog(s, tries) {
  const { cnt: c0, len: l0 } = countsOf(s);
  const moves = legalOf(s);
  const n = s.n;
  const me = s.turn;
  let bestV = -Infinity;
  let top = [];
  for (const m of moves) {
    let sum = 0;
    for (let t = 0; t < tries; t++) {
      const cnt = c0.map((c) => c.slice());
      const len = l0.slice();
      const pick = new Array(n);
      const many = new Array(ZONES);
      for (let first = true; ; first = false) {
        const open = [];
        for (let i = 0; i < ZONES; i++) if (len[i] < CAP) open.push(i);
        if (!open.length) break;
        many.fill(0);
        for (let p = 0; p < n; p++) { pick[p] = first && p === me ? m : open[Math.floor(Math.random() * open.length)]; many[pick[p]]++; }
        for (let i = 0; i < ZONES; i++) if (many[i] > CAP - len[i]) { len[i] = CAP; many[i] = -1; } // 空きより多く来たら締め切り（石は入らない）
        for (let p = 0; p < n; p++) { const z = pick[p]; if (many[z] > 0) { cnt[z][p]++; len[z]++; } }
      }
      const sc = s.bonus.slice();
      for (let i = 0; i < ZONES; i++) { const w = winnerOfCnt(cnt[i]); if (w >= 0) sc[w] += s.pts[i]; }
      let other = -Infinity;
      for (let p = 0; p < n; p++) if (p !== me && sc[p] > other) other = sc[p];
      sum += sc[me] - other;
    }
    const v = sum / tries;
    if (v > bestV) { bestV = v; top = [m]; } else if (v === bestV) top.push(m);
  }
  return top;
}
// 一斉に置くの強さ: よわい 4割は適当・ほかは試し6回、ふつう 1割は適当・試し40回、つよい 試し300回
const LEVEL_TOG = { weak: { slip: 0.4, tries: 6 }, normal: { slip: 0.1, tries: 40 }, strong: { slip: 0, tries: 300 } };

// 大きな石: 2人でも読み切らず（大きな石の有無で局面が増え、表が大きくなりすぎるため）、3〜4人と同じ試し打ちで選ぶ。
// 手は大きな石の手も入れ、試しの中では、大きな石がある人は置くたびに「残りの自分の番の数」分の1の見込みで使う（最後の番までには必ず使う）
// 石を動かす手（SHIFT 以上）も最初の手としてだけ比べる（試しの中ではだれも動かさない）
function rolloutBig(s, tries, moves = legalAll(s)) {
  const { cnt: c0, len: l0 } = countsOf(s);
  const n = s.n;
  const me = s.turn;
  const left0 = s.big ? s.big.map((b) => b === null) : new Array(n).fill(false);
  let bestV = -Infinity;
  let top = [];
  for (const m of moves) {
    let sum = 0;
    for (let t = 0; t < tries; t++) {
      const cnt = c0.map((c) => c.slice());
      const len = l0.slice();
      const left = left0.slice();
      let total = len.reduce((a, b) => a + b, 0);
      let turn = me;
      let z = m % BIG;
      let big = m >= BIG && m < SHIFT;
      if (m >= SHIFT) { // 動かす: 元の陣地から1つ抜き、下の「置く」で行き先へ足す
        const f = Math.floor((m - SHIFT) / ZONES);
        z = (m - SHIFT) % ZONES;
        cnt[f][me]--;
        len[f]--;
        total--;
      }
      for (;;) {
        cnt[z][turn] += big ? 2 : 1;
        if (big) left[turn] = false;
        len[z]++;
        total++;
        turn = (turn + 1) % n;
        const open = [];
        for (let i = 0; i < ZONES; i++) if (len[i] < CAP) open.push(i);
        if (!open.length) break;
        z = open[Math.floor(Math.random() * open.length)];
        const mine = Math.ceil((ZONES * CAP - total) / n); // この人の残りの番のおよその数
        big = left[turn] && Math.random() * Math.max(1, mine) < 1;
      }
      const sc = s.bonus.slice();
      for (let i = 0; i < ZONES; i++) { const w = winnerOfCnt(cnt[i]); if (w >= 0) sc[w] += s.pts[i]; }
      let other = -Infinity;
      for (let p = 0; p < n; p++) if (p !== me && sc[p] > other) other = sc[p];
      sum += sc[me] - other;
    }
    const v = sum / tries;
    if (v > bestV) { bestV = v; top = [m]; } else if (v === bestV) top.push(m);
  }
  return top;
}
// 大きな石の強さ: よわい 4割は適当・ほかは試し6回、ふつう 1割は適当・試し40回、つよい 試し300回（一斉に置くと同じ）
const LEVEL_BIG = LEVEL_TOG;

function tasuuCpu(s, rules) {
  const moves = legalOf(s);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  if (s.big || shiftOpen(s)) {
    const all = [...legalAll(s), ...shiftMoves(s)];
    if (all.length === 1) return all[0];
    if (!s.big) { // 石を動かすだけ（大きな石なし）
      const lb = LEVEL_BIG[rules?.cpu] ?? LEVEL_BIG.weak;
      return Math.random() < lb.slip ? pick(moves) : pick(rolloutBig(s, lb.tries, all));
    }
    // 自分の最後の番で大きな石が残っていたら、必ず使う（持ったまま終わらない）。
    // つよいは、どの陣地に置くかも試し打ちで選ぶ（前はどの強さもくじで、勝てる陣地を捨てることがあった。2026-11-30 の Codex の点検のあと本人が推奨を承認。よわい・ふつうはくじのまま）
    const rest = s.zones.reduce((a, z, i) => a + (doneAt(s, i) ? 0 : CAP - z.length), 0);
    if (bigLeft(s) && Math.ceil(rest / s.n) <= 1) return rules?.cpu === 'strong' ? pick(rolloutBig(s, LEVEL_BIG.strong.tries, moves.map((z) => z + BIG))) : pick(moves) + BIG;
    const lb = LEVEL_BIG[rules?.cpu] ?? LEVEL_BIG.weak;
    return Math.random() < lb.slip ? pick(moves) : pick(rolloutBig(s, lb.tries, all));
  }
  if (moves.length === 1) return moves[0];
  if (s.tog) {
    const lt = LEVEL_TOG[rules?.cpu] ?? LEVEL_TOG.weak;
    return Math.random() < lt.slip ? pick(moves) : pick(rolloutTog(s, lt.tries));
  }
  const lv = LEVEL[rules?.cpu] ?? LEVEL.weak;
  if (Math.random() < (s.n === 2 && lv.slip2 !== undefined ? lv.slip2 : lv.slip)) return pick(moves);
  if (!lv.tries) return pick(weakPick(s));
  return pick(s.n === 2 ? best2(s) : rollout(s, lv.tries));
}

// 形勢（2人の観戦の帯・ふりかえり）: 読み切りの点の差（おまけ点を入れる）を、1番手から見た −100〜100 にする（Math.random を使わない）
function judge2(s) {
  if (s.n !== 2 || s.tog || s.big || shiftOpen(s)) return null; // 一斉に置くは読み切れない（同時に選ぶため）。大きな石・石を動かす手が残っている間も読み切らない（rolloutBig）
  const sc = scoresOf(s);
  const res = s.moves >= ZONES * CAP;
  if (res) return sc[0] === sc[1] ? 0 : sc[0] > sc[1] ? 100 : -100;
  const rest = solve2(s).rest * (s.turn === 0 ? 1 : -1); // 1番手から見たこれからの点の差
  const d = sc[0] - sc[1] + rest;
  return d === 0 ? 0 : judgeOf(d, 4);
}

const fullOf = (s) => s.zones.every((_, i) => doneAt(s, i)); // 全部の陣地が埋まるか締め切った

function applyMove(s0, m) {
  // 石を動かす（SHIFT + 元 * ZONES + 行き先）: 1人1回だけ。元の陣地の自分のふつうの石（いちばんあとに置いたもの）を行き先の陣地の上に移す
  if (Number.isInteger(m) && m >= SHIFT && m < SHIFT + ZONES * ZONES) {
    const f = Math.floor((m - SHIFT) / ZONES);
    const t = (m - SHIFT) % ZONES;
    const p = s0.turn;
    if (!shiftLeft(s0, p) || s0.tog || f === t || doneAt(s0, f) || doneAt(s0, t)) return null;
    const k = movableAt(s0, f, p);
    if (k < 0) return null;
    const zones = s0.zones.slice();
    zones[f] = zones[f].filter((_, j) => j !== k);
    zones[t] = [...zones[t], p];
    const sh = s0.shift.slice();
    sh[p] = { f, t };
    const next = { ...s0, zones, shift: sh, mv: { p, f, t }, turn: (p + 1) % s0.n, last: t };
    // 抜いた石より後ろにある大きな石は、置いた順の番号が1つ前へずれる
    if (s0.big) next.big = s0.big.map((b) => (b && b.z === f && b.k > k ? { z: f, k: b.k - 1 } : b));
    return next;
  }
  const clr = s0.shift ? { mv: null } : {}; // 直前の手が動かす手だった印を消す
  // 大きな石（陣地の番号 + BIG）: 1人1回だけ。置くと、その石は2つと数える
  const big = Number.isInteger(m) && m >= BIG && m < BIG + ZONES && bigLeft(s0);
  const z = big ? m - BIG : m;
  if (!Number.isInteger(z) || z < 0 || z >= ZONES || !s0.zones[z] || doneAt(s0, z)) return null;
  if (big) {
    const zones = s0.zones.slice();
    zones[z] = [...zones[z], s0.turn];
    const bg = s0.big.slice();
    bg[s0.turn] = { z, k: zones[z].length - 1 };
    return { ...s0, ...clr, zones, big: bg, turn: (s0.turn + 1) % s0.n, last: z, moves: s0.moves + 1 };
  }
  if (s0.tog) {
    if (fullOf(s0)) return null;
    const pend = s0.pend.slice();
    pend[s0.turn] = z;
    const next = pend.indexOf(null);
    if (next >= 0) return { ...s0, pend, turn: next };
    // 全員そろった: 同時に開いて置く
    const zones = s0.zones.slice();
    const shut = s0.shut.slice();
    const got = placeRound(zones, shut, pend, s0.n);
    const placed = got.filter(Boolean).length;
    return { ...s0, zones, shut, pend: new Array(s0.n).fill(null), turn: 0, rev: { picks: pend, got }, moves: s0.moves + placed };
  }
  const zones = s0.zones.slice();
  zones[z] = [...zones[z], s0.turn];
  return { ...s0, ...clr, zones, turn: (s0.turn + 1) % s0.n, last: z, moves: s0.moves + 1 };
}

export default {
  id: 'tasuu',
  name: '多数決の陣地',
  icon: '🗳️',
  desc: '点の付いた陣地に交代で石を置き、埋まったらいちばん多く置いた人が点を取る。2〜4人',
  ready: true,
  keepColor: true, // 続けて遊ぶ間は、その人の色を変えない（util.js の col）
  players: ['赤', '青', '緑', '紫'],
  seatCount(rules) { return rules?.players ?? 2; },
  settings: [
    { key: 'players', label: '人数', desc: '順番に石を置く人数（石は全部で25個）', def: 2, choices: [[2, '2人'], [3, '3人'], [4, '4人']] },
    { key: 'together', label: '一斉に置く', desc: '1回ごとに全員がこっそり陣地を選び、そろったら同時に開いて置く（おまけ点なし）。空きより多く重なった陣地は、石が入らずにその場で締め切り', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    { key: 'big', label: '大きな石', desc: '1人1個だけ、1つで2個分に数える大きな石を置ける（置き場は1つ分）。一斉に置くでは使えない', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    { key: 'shift', label: '石を動かす', desc: '1人1回だけ、石を置くかわりに、まだ埋まっていない陣地にある自分の石を1つ、ほかの埋まっていない陣地へ移せる。一斉に置くでは使えない', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    TAP_PEEK_SETTING,
    CPU_SETTING,
  ],
  noPeek(rules) { return rules?.together === true; }, // 一斉に置くときは「相手の迷いを見せる」を使わない（main.js の peekOn）
  noUndo(rules) { return rules?.together === true; }, // 一斉に置くときは「待った」を出さない（開いた選びを見てから選び直せてしまうため。2026-12-23 本人の決定）
  // 2回押して置くの薄い石（main.js の ghostOne）を、回がそろう手では出さない（当てた局面にはほかの人の選びが開いているため）
  noGhost(s) { return !!s.tog && s.pend.filter((x) => x === null).length === 1; },

  cpu(s, p, rules) { return tasuuCpu(s, rules); },
  // 一斉に置くで石が開いたあとと、陣地が決まったあと（人ごとの列に並べ替わり、点の札が飛ぶ）は、見せ終わるまで待つ（2026-12-25）
  cpuDelay(s) {
    if (s.tog) return s.rev && s.pend.every((x) => x === null) ? (s.rev.picks.some((z) => doneAt(s, z)) ? 2500 : 1400) : undefined;
    return Number.isInteger(s.last) && doneAt(s, s.last) ? (s.mv ? 2250 : 1700) : undefined;
  },
  judge(s) {
    // 決着した局面（参りましたも）は結果のとおり（util.js の boardJudge と同じ。前は参りましたのあとも、参る前の形勢のままだった。2026-11-27 の Codex の点検）
    const r = this.result(s);
    if (r && s.n === 2 && !s.tog) return r.winner === null ? 0 : r.winner === 0 ? 100 : -100;
    return judge2(s);
  },
  judgeLate(s) { return s.n === 2 && !s.tog && !s.big && shiftOpen(s); }, // 2人とも石を動かし終えたら数えられる（動かさずに終わることもある）

  init({ rules = {}, seed = 0 } = {}) {
    const n = [2, 3, 4].includes(rules.players) ? rules.players : 2;
    const pts = shuffle(POINTS, mulberry32((seed ^ 0x7a50) >>> 0));
    const s = { n, pts, bonus: BONUS[n].slice(), zones: Array.from({ length: ZONES }, () => []), turn: 0, last: null, moves: 0 };
    if (rules.together === true) return { ...s, bonus: new Array(n).fill(0), tog: true, pend: new Array(n).fill(null), shut: new Array(ZONES).fill(false), rev: null };
    const b = rules.big === true ? { ...s, big: new Array(n).fill(null) } : s;
    return rules.shift === true ? { ...b, ...(n === 2 ? { bonus: [0, SHIFT_BONUS2] } : {}), shift: new Array(n).fill(null), mv: null } : b;
  },

  turn(s) { return s.turn; },

  apply(s0, z) { return applyMove(s0, z); },

  result(s) {
    if (s.tog ? !fullOf(s) : s.moves < ZONES * CAP) return null;
    const sc = scoresOf(s);
    const top = Math.max(...sc);
    const winners = sc.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0);
    return { winner: winners.length === 1 ? winners[0] : null, cells: [], scores: sc }; // scores: 成績表の順位で点・表彰台（3〜4人）
  },

  info(s) {
    const sc = scoresOf(s);
    // 陣地が決まった手では、点の札が飛んで着くころまで前の数のまま待つ（main.js の rollNums）。参りましたの手では札が飛ばない
    const took = s.gave === undefined && (s.tog ? !!s.rev && s.pend.every((x) => x === null) && s.rev.picks.some((z) => doneAt(s, z)) : Number.isInteger(s.last) && doneAt(s, s.last));
    const wait = took ? ` data-roll-wait="${regroupAt(s) + TAG_MS}"` : '';
    // seat-n・n2（style.css）と、使った人の「大きな石」「動かす」を見えない形で残すこと: 人ごとの段の折れ方を変えない（途中で段が減って盤が動かないように。2027-01-02）
    const tag = (on, text, title) => `<small class="tsu-bonus"${on ? ` title="${title}"` : ' style="visibility:hidden"'}>${text}</small>`;
    const open = !this.result(s);
    return sc.map((v, p) => `<span class="seat-n"><b class="pl p${col(p)}">${this.players[col(p)]} <span class="n2" data-roll="tsu${p}" data-v="${v}"${wait}>${v}</span>点</b>`
      + (s.bonus[p] ? `<small class="tsu-bonus">おまけ${s.bonus[p]}</small>` : '')
      + (s.big && open ? tag(bigLeft(s, p), '大きな石', '大きな石がまだある') : '')
      + (s.shift && open ? tag(shiftLeft(s, p), '動かす', '石を動かす手がまだある') : '')
      + (s.tog && open ? `<small class="tsu-pick">${s.pend[p] !== null ? '✓' : '…'}</small>` : '') + '</span>').join('　')
      + (s.tog ? this.bounceText(s) : '')
      + (s.shift && open ? noteLine(s.mv ? `${this.players[col(s.mv.p)]}が石を ${s.pts[s.mv.f]}点から ${s.pts[s.mv.t]}点の陣地へ動かした` : '') : '');
  },

  // 一斉に置く: 直前に開いた回で、空きより多く来て締め切った陣地（だれの石がはじかれたか）
  bounceText(s) {
    const out = [];
    for (let i = 0; i < ZONES && s.rev; i++) {
      const who = s.rev.picks.map((z, p) => (z === i && !s.rev.got[p] ? p : -1)).filter((p) => p >= 0);
      if (who.length) out.push(`${s.pts[i]}点（${who.map((p) => this.players[col(p)]).join('・')}）`);
    }
    return out.length || !this.result(s) ? noteLine(out.length ? `${out.length > 1 ? '' : '重なって'}締め切り: ${out.join('　')}` : '') : '';
  },

  render(root, s, o) {
    root.innerHTML = '';
    root.className = 'board tsu';
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const res = this.result(s);
    const sc = scoresOf(s);
    const top = res ? Math.max(...sc) : null;
    const row = document.createElement('div');
    row.className = 'tsu-row';
    const me = Number.isInteger(o.me) && o.me >= 0 ? o.me : null;
    const mine = s.tog && me !== null ? s.pend[me] : null; // 一斉に置く: この回の自分の選び（自分の画面にだけ薄く出す）
    // 大きな石: 自分の番で、まだ持っているときだけ「大きな石で置く」を出す（押してから陣地を押す）
    const canBig = o.canMove && me !== null && bigLeft(s, me) && s.turn === me;
    // 局面に種が無いので、点の並び（対局ごとに変わる）と置いた数で分ける。石を動かす手は石の数を変えないので、動かした数も入れる
    const bk = `${s.pts}:${s.moves}:${me}:${s.shift ? s.shift.filter(Boolean).length : 0}`;
    // 押せない盤（main.js の ghostOne が2回押しの薄い石を作るために、1手先の局面を描く）では覚えを触らない。触ると、1手先の局面の鍵に替わって
    // 「大きな石で置く」を押した覚えが消え、2回目に同じ陣地を押しても普通の石の1回目になっていた（2026-11-30 の Codex の点検）
    if (canBig && bigSel.key !== bk) bigSel = { key: bk, on: false };
    // 石を動かす（2026-12-07 の55回目の案）: 「石を動かす」を押し、元の陣地 → 行き先の陣地の順に押す。覚え方は大きな石と同じ（押せない盤では触らない）
    const shiftList = o.canMove && me !== null && s.turn === me ? shiftMoves(s, me) : [];
    const canShift = shiftList.length > 0;
    if (canShift && shiftSel.key !== bk) shiftSel = { key: bk, on: false, from: null };
    const useShift = canShift && shiftSel.key === bk && shiftSel.on;
    const shiftFrom = useShift ? shiftSel.from : null;
    const useBig = canBig && bigSel.key === bk && bigSel.on && !useShift;
    // 参りましたの手（util.js の withGiveUp。s.last・s.rev は参る前の手のまま）では、前の手の動きをもう一度出さない（同じ点検）
    const moved = s.gave === undefined;
    // 動かした石が飛んで移る（上の shiftFly）。2回押しの薄い石を作る1手先の盤（画面に付いていない入れ物）では、覚えも動きも触らない。
    // CPU が0.6秒ほどで次の手を打っても、動かした石が行き先にあるうちは続ける
    const live = root.isConnected;
    if (live && o.fresh && moved && s.mv && !quiet) {
      const before = seenZones?.pts === String(s.pts) ? seenZones.zones[s.mv.f] : null;
      const after = s.zones[s.mv.f];
      let j = before && before.length === after.length + 1 ? before.findIndex((x, k) => x !== after[k]) : -1;
      if (j < 0) j = after.length;
      shiftFx = { pts: String(s.pts), t0: Date.now(), p: s.mv.p, f: s.mv.f, t: s.mv.t, j, dk: s.zones[s.mv.t].length - 1 };
    }
    const sfx = live && !quiet && shiftFx && shiftFx.pts === String(s.pts) && Date.now() - shiftFx.t0 < FLY_LAND + 900 && s.zones[shiftFx.t][shiftFx.dk] === shiftFx.p ? shiftFx : null;
    if (live) seenZones = { pts: String(s.pts), zones: s.zones.map((z) => z.slice()) };
    const fxEls = { from: null, to: null, dest: null, tallies: [[null], [null]] };
    s.zones.forEach((z, i) => {
      const w = ownerOf(s.n, z, !!s.shut?.[i], bigsAt(s, i));
      const c = countIn(s.n, z, bigsAt(s, i));
      const bigK = new Set((bigsAt(s, i) ?? []).map((p) => s.big[p].k)); // この陣地の大きな石の、置いた順の番号
      // 一斉に置く: 直前に開いた回で、この陣地に入った石の数・この陣地が開いた回に選ばれたか
      // 動かすのは回がそろって開いた手のときだけ（だれも選んでいない）。次の回にだれかが選んだだけの手では、前の回の rev が残っていても動かさない（2026-11-27 の Codex の点検）
      const opened = s.tog && o.fresh && moved && !!s.rev && s.pend.every((x) => x === null);
      const fresh = opened ? s.rev.picks.filter((x, p) => x === i && s.rev.got[p]).length : 0;
      const hit = opened && s.rev.picks.includes(i);
      const box = document.createElement('button');
      box.type = 'button';
      box.className = 'tsu-zone' + (w !== null ? (w >= 0 ? ` won p${col(w)}` : ' tie') : '')
        + (w !== null && w >= 0 && res && (res.gave !== undefined ? w === res.winner : sc[w] === top) ? ' win' : '') // 参りましたで終わったら参らなかった人（2026-11-27 の Codex の点検）
        // いま決まった陣地を光らせる（前は上の行のコメントの後ろに入っていて、どの陣地も光らなかった。2026-11-30 の Codex の点検）
        + ((o.fresh && moved && s.last === i) || hit ? (w !== null ? ' just' : '') : '')
        + (s.shut?.[i] ? ' shut' : '') + (hit && s.shut?.[i] && fresh === 0 && s.rev.picks.filter((x) => x === i).length ? ' bounce' : '');
      // 点の札
      const pt = document.createElement('div');
      pt.className = 'tsu-pt';
      pt.textContent = s.pts[i];
      box.append(pt);
      // 数比べ（2026-11-27 の UI・UX の14回目）: 決まった陣地の石は人ごとの列に並べて出す。いま決まった陣地は、置き場の形で描いてから列へ並べ替える（regroupLater）
      const justDone = w !== null && !quiet && ((o.fresh && moved && s.last === i && !s.tog) || hit);
      if (w !== null && !justDone) box.append(groupEl(s.n, z, w, null, bigK));
      else {
      // 石の置き場（下から順に積む。空きも描く。2回押しの薄い石はこの空きに入る）
      const slots = document.createElement('div');
      slots.className = 'tsu-slots';
      const stoneEls = [];
      for (let k = CAP - 1; k >= 0; k--) {
        const sl = document.createElement('span');
        sl.className = 'tsu-slot';
        if (k < z.length) {
          const st = document.createElement('span');
          const last = s.last === i && k === z.length - 1;
          const isNew = k >= z.length - fresh; // 一斉に置く: この回に入った石（せーので落ちる）
          const pop = (last && o.fresh) || isNew;
          st.className = 'tsu-stone p' + col(z[k]) + (bigK.has(k) ? ' big' : '') + (last ? ' last' : '') + (pop ? (isNew && !quiet ? ' drop' : ' pop') : '')
            + (shiftFrom === i && k === movableAt(s, i, me) ? ' lift' : ''); // 石を動かす: 選んだ元の陣地で動く石を浮かせる
          if (last) st.dataset.last = '';
          sl.append(st);
          stoneEls[k] = st;
          if (sfx && i === sfx.t && k === sfx.dk) { st.classList.remove('pop'); fxEls.to = sl; fxEls.dest = st; }
        } else if (mine === i && k === z.length) {
          const st = document.createElement('span');
          st.className = 'tsu-stone pend p' + col(me);
          sl.append(st);
        }
        if (sfx && i === sfx.f && k === sfx.j) fxEls.from = sl;
        slots.append(sl);
      }
      box.append(slots);
      // 一斉に置く回は石が落ちてから。動かした石で埋まった陣地は、石が飛んで着いてから
      if (justDone) {
        const wait = sfx && sfx.t === i ? Math.max(450, FLY_LAND + 250 - (Date.now() - sfx.t0)) : regroupAt(s);
        regroupLater(box, slots, stoneEls, z, s.n, w, pt, wait);
        if (res && res.gave === undefined) row.dataset.endHold = String(Math.round(wait + TAG_MS)); // 最後の数比べ: 判子は点の札が着いてから（main.js の render）
      }
      }
      // 一斉に置く: 重なってはじかれた石は、陣地の上に浮かんでから寄ってぶつかり、弾け飛ぶ（せーので落ちる。同じ14回目）
      if (hit && !quiet) {
        const out = s.rev.picks.map((x, p) => (x === i && !s.rev.got[p] ? p : -1)).filter((p) => p >= 0);
        out.forEach((p, k) => {
          const b = document.createElement('span');
          b.className = 'tsu-stone tsu-burst p' + col(p);
          b.setAttribute('aria-hidden', 'true');
          b.style.setProperty('--sx', `${(k - (out.length - 1) / 2) * 26}px`);
          b.style.setProperty('--dir', k < (out.length - 1) / 2 ? -1 : 1);
          box.append(b);
        });
      }
      // 席ごとの数（いちばん多い人が分かるように）と、決まったあとの持ち主
      const tally = document.createElement('div');
      tally.className = 'tsu-tally';
      if (w !== null) tally.textContent = (s.shut?.[i] ? '締め切り・' : '') + (w >= 0 ? `${this.players[col(w)]}の陣地` : 'だれも取らない');
      else if (z.length) tally.innerHTML = tallyHtml(c);
      box.append(tally);
      // 動かした石: 元の陣地は1つ多い数、行き先は1つ少ない数を、石が着くまで出す（shiftFly）
      if (sfx && w === null && (i === sfx.f || i === sfx.t)) {
        const old = c.slice();
        old[sfx.p] += i === sfx.f ? 1 : -1;
        fxEls.tallies[i === sfx.f ? 0 : 1] = [tally, old, c, box];
      }
      if (box.classList.contains('bounce') && !quiet) box.style.animationDelay = '.85s'; // はじかれた石がぶつかるときに揺れる
      box.setAttribute('aria-label', `${s.pts[i]}点の陣地（石 ${z.length}/${CAP}）`);
      if (o.canMove && w === null && useShift) {
        // 石を動かす: 元を選ぶ前は自分の石がある陣地だけ、選んだあとはほかの空いた陣地を押せる。選んだ元の陣地をもう一度押すと選び直し
        const can = shiftFrom === null ? shiftList.some((m) => Math.floor((m - SHIFT) / ZONES) === i) : shiftFrom !== i;
        if (shiftFrom === i) {
          box.classList.add('tsu-from', 'p' + col(me));
          box.onclick = () => { shiftSel.from = null; this.render(root, s, { ...o, fresh: false }); };
        } else if (can) {
          box.classList.add('playable', 'p' + col(me));
          box.onclick = shiftFrom === null ? () => { shiftSel.from = i; this.render(root, s, { ...o, fresh: false }); } : () => o.onMove(SHIFT + shiftFrom * ZONES + i);
        } else {
          box.tabIndex = -1;
          box.classList.add('tsu-dim');
        }
      } else if (o.canMove && w === null) {
        box.classList.add('playable', 'p' + col(s.turn));
        box.onclick = () => o.onMove(useBig ? i + BIG : i);
      } else {
        box.tabIndex = -1;
        box.disabled = w !== null;
      }
      row.append(box);
    });
    root.append(row);
    // 測るのは描き直しが済んでから（CLAUDE.md の「描き直しの途中で測らない」）
    if (sfx) setTimeout(() => { if (row.isConnected) shiftFly(sfx, fxEls.from, fxEls.to, fxEls.dest, fxEls.tallies); }, 0);
    // 大きな石・石を動かすのボタンは1つの入れ物にまとめる。ボタンを出さないときも空の入れ物を置く（2回押しの薄い石を作る main.js の ghostOne は、
    // 押せない形で描いた1手先の盤と子の数で並びを比べるため。前は大きな石が残っている番だけ子の数が合わず、薄い石が出ずに輪だけになっていた。
    // 2026-11-30 の Codex の点検。満ち潮の島の sio-bar と同じ）
    const acts = document.createElement('div');
    if (canBig) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn small tsu-bigbtn ' + (useBig ? 'primary' : 'secondary');
      b.setAttribute('aria-pressed', String(useBig));
      b.innerHTML = `<span class="tsu-stone big p${col(me)}"></span>${useBig ? '大きな石で置く（陣地を押す）' : '大きな石で置く（1回だけ・2つ分）'}`;
      b.onclick = () => { bigSel.on = !bigSel.on; if (bigSel.on) shiftSel.on = false; this.render(root, s, { ...o, fresh: false }); };
      acts.append(b);
    }
    if (canShift) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn small tsu-bigbtn ' + (useShift ? 'primary' : 'secondary');
      b.setAttribute('aria-pressed', String(useShift));
      b.textContent = !useShift ? '↔ 石を動かす（1回だけ）' : shiftFrom === null ? '↔ 動かす石の陣地を押す（やめる）' : '↔ 行き先の陣地を押す（やめる）';
      b.onclick = () => { shiftSel.on = !shiftSel.on; shiftSel.from = null; if (shiftSel.on) bigSel.on = false; this.render(root, s, { ...o, fresh: false }); };
      acts.append(b);
    }
    if (canBig || canShift || s.big || s.shift) root.append(acts);
  },
};
