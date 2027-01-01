// 灯りの陣取り（2026-11-27 本人が選んだ、Claude が考えた独自ルール。分かれ目は Claude の推奨を本人が承認）。2〜4人（詳細設定「人数」）。
// 9×9 の盤に、順番に灯りを1つずつ置く。どのマスも「いちばん近い灯り」を置いた人の陣地になり、置くたびに境い目が動く。
// 灯りを全部置き終えたとき、陣地（灯りのマスも入る）が広い人の勝ち。いちばん広い人が並んだら引き分け（3〜4人は成績表で順位の点）。
//
// 本人が承認した分かれ目: 盤は 9×9。灯りは1人 6個（2人）・5個（3人）・4個（4人）。近さはまっすぐの距離（マスの中心どうし）で測り、
//   いちばん近い灯りが2人以上（ちがう人）にあるマスはだれの陣地にもしない（同じ人の灯りどうしが同じ近さなら、その人の陣地）。
// Claude の判断: 置けるのは灯りの無いマスならどこでも（ほかの人の陣地の中にも置ける）。順番は席の順に回る（2人なら後手が最後の1つを置く。
//   もう一回では先手と後手が入れ替わる）。距離は2乗のまま整数で比べる（端末ごとに丸めがずれないように）。
//
// 局面: { n, k: 一辺, per: 1人の灯りの数, lamps: マスごとに灯りを置いた人の席（無ければ null）, order: 置いた順のマス, turn, last }。手 = マスの番号（段*k+列）。
//
// 「隠し灯り」（2026-11-27 の49回目の案。本人が選んだ。詳細設定 hide、最初は なし）: 1人1つだけ、置いた場所をほかの人に見せずに灯りを置ける。全部置き終えたら開く。
// Claude の判断: 隠し灯りの手 = マス + HIDE。いつ使うかは自由。隠し灯りもほかの灯りと同じく陣地を作るが、画面（と状態の欄の広さ）では
//   置いた人にだけ見え、ほかの人・観戦の人には空きマスに見える。ほかの人がそのマスを選ぶと、その灯りが「見つかって」全員に見えるようになり、
//   選んだ人はもう一度選ぶ（灯りは減らない）。自分の隠し灯りのマスには置けない（ふつうの灯りと同じ）。
//   簡易の隠し方（全員の端末が場所を知っている）。CPU はほかの人の隠し灯りを見ないで選ぶ（viewOf）。CPU は自分の残りの灯りが2つのときに隠す。
//   隠すときは「相手の迷いを見せる」を使わない（1回目に押した所が見えてしまうため。noPeek）。
//   ありのときだけ局面に hide: [席ごとの隠し灯りのマス か null]・open: [席ごとの見つかったか] を持つ（なしなら今までと同じ局面）。
//   見つかった直後は found: { c, q: 灯りの持ち主, by: 選んだ人 } を持ち、次に灯りを置いたら消す。
//
// 「引っ越し」（2026-12-01 の51回目の案。本人が選んだ。詳細設定 move、最初は なし）: 1人1回、灯りを置くかわりに、置いてある自分の灯りを1つ別の空いたマスへ移せる。
// Claude の判断: 引っ越しの手 = MV + 元のマス*100 + 先のマス。手持ちの灯りが残っている間だけ使える（置くかわりの1手。手持ちの灯りは減らない）。
//   そのため引っ越した人は置く番が1回あとまで続く。手持ちの灯りが無くなった人の番は飛ばす（引っ越しなしなら、だれかの手持ちが先に尽きることは無いので今までと同じ順）。
//   隠し灯りは移せない（移した先で隠れたままか開くかの決まりを増やさないため）。移す先がほかの人のまだ見つかっていない隠し灯りなら、置くときと同じく見つかって、選び直す（引っ越しは使っていないまま）。
//   ありのときだけ局面に mv: [席ごとに使ったか] を持つ（なしなら今までと同じ局面）。直前の手が引っ越しなら moved: { from, to } を持ち、次の手で消す。
//   order は移した灯りを元の位置から抜いて最後に足す（last と order の最後が同じになる。render の光の広がりが使う）。
//   CPU は手持ちが最後の1つの番に、今より良くなる引っ越し先があれば使う（よわいは半分の番で考えない）。
//   席の偏りは変わらなかった（2026-12-01。2人100局の 1番手・2番手・引き分け: ふつうどうし なし 9・86・5 → あり 10・83・7、つよいどうし なし 11・85・4 → あり 12・80・8）。
//   2番手がもとから勝ち越すのは引っ越しなしでも同じ（もう一回で入れ替わる）。

import { CPU_SETTING, TAP_PEEK_SETTING, col } from './util.js';

const SIZE = 9;
const PER = { 2: 6, 3: 5, 4: 4 };
export const HIDE = 100; // 隠し灯りの手 = マス + HIDE（盤は 81 マス）
export const MV = 10000; // 引っ越しの手 = MV + 元のマス*100 + 先のマス
export const moveOf = (from, to) => MV + from * 100 + to;
// 席 p の手持ちの灯りの数
export const leftOf = (s, p) => s.per - s.order.filter((c) => s.lamps[c] === p).length;
// p の次の番の人（手持ちの灯りが無い人は飛ばす。全員無ければただの次の席）
function nextTurn(s, p) {
  for (let i = 1; i <= s.n; i++) if (leftOf(s, (p + i) % s.n) > 0) return (p + i) % s.n;
  return (p + 1) % s.n;
}

// マス c の灯りが、席 viewer から見えない（ほかの人の、まだ見つかっていない隠し灯り）か。決着の判定・点はいつも全部の灯りで数える
function hiddenFrom(s, c, viewer) {
  if (!s.hide) return false;
  const q = s.hide.indexOf(c);
  return q >= 0 && !s.open[q] && q !== viewer;
}
// 席 viewer から見た局面（見えない灯りを除く）。viewer が null・undefined（同じ画面の対局）なら全部見える。-1 はだれの隠し灯りも見えない（観戦・状態の欄）
export function viewOf(s, viewer) {
  if (!s.hide || viewer === null || viewer === undefined || !s.order.some((c) => hiddenFrom(s, c, viewer))) return s;
  const lamps = s.lamps.slice();
  for (const c of s.order) if (hiddenFrom(s, c, viewer)) lamps[c] = null;
  return { ...s, lamps, order: s.order.filter((c) => lamps[c] !== null) };
}

const dist2 = (k, a, b) => {
  const dr = Math.floor(a / k) - Math.floor(b / k);
  const dc = (a % k) - (b % k);
  return dr * dr + dc * dc;
};

// マスごとの { best: いちばん近い灯りまでの距離の2乗, who: 陣地の人の席（-1 はだれのものでもない） }
function field(s, lamps = s.order) {
  const N = s.k * s.k;
  const best = new Array(N).fill(Infinity);
  const who = new Array(N).fill(-1);
  for (const c of lamps) {
    const p = s.lamps[c] ?? s.turn;
    for (let x = 0; x < N; x++) {
      const d = dist2(s.k, c, x);
      if (d < best[x]) { best[x] = d; who[x] = p; } else if (d === best[x] && who[x] !== p) who[x] = -1;
    }
  }
  return { best, who };
}

// 陣地の広さ（席ごと）
function countOf(n, who) {
  const sc = new Array(n).fill(0);
  for (const p of who) if (p >= 0) sc[p]++;
  return sc;
}
export const scoresOf = (s) => countOf(s.n, field(s).who);

// 席 p がマス c に灯りを置いたあとの陣地の持ち主（f = 置く前の field）
function whoAfter(s, f, c, p) {
  const N = s.k * s.k;
  const who = f.who.slice();
  for (let x = 0; x < N; x++) {
    const d = dist2(s.k, c, x);
    if (d < f.best[x]) who[x] = p;
    else if (d === f.best[x] && who[x] !== p) who[x] = -1;
  }
  return who;
}
function bestAfter(s, f, c) {
  const best = f.best.slice();
  for (let x = 0; x < best.length; x++) best[x] = Math.min(best[x], dist2(s.k, c, x));
  return best;
}

/* ---------- CPU ---------- */

// 席 p から見た差（自分の広さ − ほかの人でいちばん広い人の広さ）
const margin = (sc, p) => sc[p] - Math.max(...sc.filter((_, q) => q !== p));

// 置いたあとの値打ちは、2人なら差、3〜4人なら自分の広さ（3〜4人で差を見ると、かえって弱くなった）。
// よわい: 5割は空いたマスから適当に置き、ほかは自分の広さだけを見て一番広がる所。
// ふつう: 値打ちの良い方から5か所について、次の人がその人にいちばん良い所へ置き返したあとの値打ちで選ぶ（15% は良い方から5つのどれか）。
// つよい: 同じ読みを良い方から14か所で行う（適当なし）。最後の1つは読まずに一番良い所。
// 120局の実測（強い方の勝ち・負け・引き分け。2026-11-27）: 2人 ふつう-よわい 107・11・2、つよい-ふつう 93・15・12、
//   3人 ふつう-よわい 76・36・8、つよい-よわい 89・25・6、4人 49・61・10、70・40・10。1手の最長 5ms
const LEVEL = { weak: { slip: 0.5, own: true }, normal: { slip: 0.15, top: 5, look: 5 }, strong: { slip: 0, look: 14 } };
function akariCpu(s, rules) {
  const lv = LEVEL[rules?.cpu] ?? LEVEL.weak;
  const p = s.turn;
  const free = s.lamps.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  if (Math.random() < lv.slip && !lv.top) return pick(free);
  const f = field(s);
  const rated = free.map((c) => {
    const sc = countOf(s.n, whoAfter(s, f, c, p));
    return { c, v: lv.own || s.n > 2 ? sc[p] : margin(sc, p) };
  }).sort((a, b) => b.v - a.v);
  if (lv.top && Math.random() < lv.slip) return pick(rated.slice(0, lv.top)).c;
  const left = s.n * s.per - s.order.length; // 自分の分を入れた残りの灯りの数
  if (lv.look && left > 1) {
    const q = (p + 1) % s.n;
    let bestV = -Infinity;
    let top = [];
    for (const { c } of rated.slice(0, lv.look)) {
      const t = { ...s, lamps: s.lamps.slice() };
      t.lamps[c] = p;
      const f2 = { who: whoAfter(s, f, c, p), best: bestAfter(s, f, c) };
      // 次の人（q）は、2人なら自分の差、3〜4人なら自分の広さがいちばん良くなる所に置き返す。そのあとの自分の差（3〜4人は広さ）で比べる
      let qBest = -Infinity;
      let mine = 0;
      for (let x = 0; x < t.lamps.length; x++) {
        if (t.lamps[x] !== null) continue;
        const sc = countOf(s.n, whoAfter(t, f2, x, q));
        const qv = s.n === 2 ? margin(sc, q) : sc[q];
        const v = s.n === 2 ? margin(sc, p) : sc[p];
        if (qv > qBest || (qv === qBest && v < mine)) { qBest = qv; mine = v; }
      }
      if (mine > bestV) { bestV = mine; top = [c]; } else if (mine === bestV) top.push(c);
    }
    return pick(top);
  }
  const topV = rated[0].v;
  return pick(rated.filter((r) => r.v === topV)).c;
}

// ボタンや灯りを押してこの画面だけ描き直すとき（下の render の中）は fresh を外す（外さないと、直前の手の光の広がりがもう一度動いた。2026-12-01 に画面で見つけた）
// 引っ越しの CPU: 自分の見える灯り（隠し灯りでない）を1つ抜いて、空いたマスのうち値打ち（akariCpu と同じ。2人は差、3〜4人は自分の広さ）が一番良い所へ移す。
// 今の値打ちより良くならなければ null（使わない）。ほかの人の隠し灯りは見ない
function moveCpu(s0, rules) {
  if ((rules?.cpu ?? 'weak') === 'weak' && Math.random() < 0.5) return null;
  const s = viewOf(s0, s0.turn);
  const p = s.turn;
  const val = (who) => { const sc = countOf(s.n, who); return s.n === 2 ? margin(sc, p) : sc[p]; };
  let best = val(field(s).who);
  let out = null;
  for (const from of s.order) {
    if (s.lamps[from] !== p || (s.hide && s.hide[p] === from)) continue;
    const t = { ...s, lamps: s.lamps.slice(), order: s.order.filter((c) => c !== from) };
    t.lamps[from] = null;
    const f = field(t);
    for (let to = 0; to < t.lamps.length; to++) {
      if (to === from || t.lamps[to] !== null) continue;
      const v = val(whoAfter(t, f, to, p));
      if (v > best) { best = v; out = moveOf(from, to); }
    }
  }
  return out;
}

let ui = { key: null, hide: false, move: false, from: null }; // 「隠して置く」「引っ越し」を押しているか・引っ越す灯り（通信で描き直されても消えないよう外に持つ）

// はね返った灯り（render の ak-hit）を、状態の欄のその人の残りの灯りの数（info の data-left）へ飛ばす。見つからなければその場で消す
function bounceBack(hit, p) {
  if (!hit.isConnected) return;
  const to = document.querySelector(`.ak-left[data-left="${p}"]`);
  const a = hit.getBoundingClientRect();
  const b = to?.getBoundingClientRect();
  if (!b?.width || !a.width) { hit.remove(); return; }
  const fly = hit.cloneNode(true);
  fly.classList.remove('ak-hit');
  Object.assign(fly.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', margin: '0', zIndex: '60', pointerEvents: 'none' });
  // 灯りの見た目（.ak .ak-lamp・.ak .p◯ の色）は .ak の中でだけ効くので、.ak の入れ物に入れてページに置く（盤の外へ出すと見えなくなっていた。2026-11-27 の Codex の点検）
  const wrap = document.createElement('div');
  wrap.className = 'ak';
  wrap.append(fly);
  document.body.append(wrap);
  hit.remove();
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const anim = fly.animate([
    { transform: 'none', opacity: 1 },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 40}px) scale(1.1)`, opacity: 1, offset: 0.45 },
    { transform: `translate(${dx}px, ${dy}px) scale(.4)`, opacity: 0.2 },
  ], { duration: 620, easing: 'ease-in-out' });
  anim.onfinish = () => { wrap.remove(); to.classList.remove('ak-got'); void to.offsetWidth; to.classList.add('ak-got'); };
  anim.oncancel = () => wrap.remove();
}

// 引っ越した灯り（2026-12-01 の UI・UX の16回目。Claude の判断）: 先のマスの灯り（ak-arrive で隠してある）の形を、元のマスから弧を描いて飛ばし、着いたら本物を出す。
// 元の陣地は飛んでいる間にしぼみ、新しい陣地は着いてから広がる（render の --wd）。飛ばせなければ（画面が変わった・測れない）その場で出す
// 途中で描き直されたら（次の手が届いた など）、始めた時刻からの続きで飛ばす（前は、すぐ出た本物と飛び続ける写しで灯りが2つに見えた。2027-01-01 に人2人の部屋で見つけた）
const FLY_MS = 820;
let flyFx = null; // 飛んでいる灯り（{ from, to, p, seed, t0: 飛び始める時刻, wrap: 写し }）
function flyLamp(fromCell, lamp, fx) {
  if (!lamp.isConnected) return; // また描き直された（そちらが続きを飛ばす）
  fx.wrap?.remove(); // 描き直す前の写し
  const show = () => { if (flyFx === fx) flyFx = null; if (lamp.isConnected) { lamp.classList.remove('ak-arrive'); lamp.classList.add('pop'); } };
  const ago = Math.max(0, Date.now() - fx.t0);
  const a = fromCell.getBoundingClientRect();
  const b = lamp.getBoundingClientRect();
  if (!a.width || !b.width || ago >= FLY_MS) return show();
  const fly = document.createElement('span');
  fly.className = 'ak-lamp ak-flying p' + col(fx.p);
  const x0 = a.left + a.width / 2 - b.width / 2;
  const y0 = a.top + a.height / 2 - b.height / 2;
  Object.assign(fly.style, { position: 'fixed', left: x0 + 'px', top: y0 + 'px', width: b.width + 'px', height: b.height + 'px', margin: '0', zIndex: '60', pointerEvents: 'none' });
  const wrap = document.createElement('div'); // 灯りの見た目は .ak の中でだけ効く（bounceBack と同じ）
  wrap.className = 'ak';
  wrap.append(fly);
  document.body.append(wrap);
  fx.wrap = wrap;
  const dx = b.left - x0;
  const dy = b.top - y0;
  const up = Math.min(70, 20 + Math.hypot(dx, dy) * 0.25);
  const anim = fly.animate([
    { transform: 'none' },
    { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - up}px) scale(1.35)`, offset: 0.5 },
    { transform: `translate(${dx}px, ${dy}px)` },
  ], { duration: FLY_MS, delay: -ago, easing: 'ease-in-out' });
  const done = () => { wrap.remove(); show(); };
  anim.onfinish = done;
  anim.oncancel = done;
  setTimeout(() => { if (wrap.isConnected) done(); }, FLY_MS - ago + 400); // 画面が隠れていて終わりの知らせが遅れても、本物を出す
}

const COUNT_GAP = 260; // 数え上げで人が替わる間
// 決着の数え上げの時刻（ms）: 始まり（開いた隠し灯りの「ポン」を見てから）・1マスの間・終わり
const countPlan = (sc) => {
  const sum = sc.reduce((a, b) => a + b, 0);
  const from = 500, step = Math.min(60, 1500 / Math.max(1, sum));
  return { from, step, end: from + step * sum + COUNT_GAP * sc.length };
};

export default {
  id: 'akari',
  name: '灯りの陣取り',
  icon: '🏮',
  desc: '交代で灯りを置き、いちばん近い灯りの人の陣地になる。陣地が広い人の勝ち。2〜4人',
  ready: true,
  keepColor: true, // 続けて遊ぶ間は、その人の色を変えない（util.js の col）
  players: ['赤', '青', '緑', '紫'],
  seatCount(rules) { return rules?.players ?? 2; },
  settings: [
    { key: 'players', label: '人数', desc: '順番に灯りを置く人数（灯りは 2人 6個・3人 5個・4人 4個ずつ）', def: 2, choices: [[2, '2人'], [3, '3人'], [4, '4人']] },
    { key: 'hide', label: '隠し灯り', desc: '1人1つだけ、置いた場所をほかの人に見せずに灯りを置ける（全部置き終えたら開く）。ほかの人の隠し灯りのマスを選ぶと、その灯りが見つかって表になり、選んだ人はもう一度選ぶ', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    { key: 'move', label: '引っ越し', desc: '1人1回、灯りを置くかわりに、置いてある自分の灯りを1つ別の空いたマスへ移せる（手持ちの灯りは減らない。隠し灯りは移せない）', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    TAP_PEEK_SETTING,
    CPU_SETTING,
  ],
  noPeek(rules) { return rules?.hide === true; }, // 隠し灯りがあるときは「相手の迷いを見せる」を使わない（main.js の peekOn）
  noUndo(rules) { return rules?.hide === true; }, // 隠し灯りがあるときは「待った」を出さない（見つけた場所を知ったまま置き直せてしまうため。2026-12-23 本人の決定）
  // 2回押して置くの薄い灯り（main.js の ghostOne）を、最後の1つでは出さない（当てた局面は決着で、まだ見えない隠し灯りが開くため）
  noGhost(s) {
    if (!s.hide) return false;
    return s.order.length + 1 >= s.n * s.per && s.hide.some((c, q) => c !== null && !s.open[q]);
  },
  // 2回押して置くの薄い灯り（main.js の ghostOne）は、番の人から見た局面（ほかの人のまだ見つかっていない隠し灯りが無い盤）に当てて作る。
  // ほかの人の隠し灯りのマスを押しても、空きマスと同じく薄い灯りが出る（2026-11-30 の Codex の点検。前の点検の直しでそのマスだけ輪にしたため、
  // 1回押すだけで、輪になるマスが隠し灯りの場所だと分かった。さらに前は当てた局面で灯りが見つかって表になっていた）
  ghostBase(s) {
    if (!s.hide) return s;
    const v = viewOf(s, s.turn);
    return { ...v, hide: s.hide.map((c, q) => (q === s.turn || s.open[q] ? c : null)) };
  },

  cpuDelay() { return 1200; }, // 灯りの色が広がり終わるまで待つ（2026-12-25）
  cpu(s, p, rules) {
    const mv = s.mv && !s.mv[s.turn] && leftOf(s, s.turn) === 1 ? moveCpu(s, rules) : null; // 引っ越し: 手持ちが最後の1つの番に考える
    if (mv !== null) return mv;
    const c = akariCpu(viewOf(s, s.turn), rules); // ほかの人の隠し灯りは見ないで選ぶ
    const mine = s.order.filter((x) => s.lamps[x] === s.turn).length;
    return s.hide && s.hide[s.turn] === null && s.per - mine === 2 ? c + HIDE : c;
  },

  init({ rules = {}, seed = 0 } = {}) {
    const n = [2, 3, 4].includes(rules.players) ? rules.players : 2;
    const s = { n, k: SIZE, per: PER[n], lamps: new Array(SIZE * SIZE).fill(null), order: [], turn: 0, last: null, seed }; // seed は「隠して置く」（ui）を対局ごとに分けるためだけ（ルールには使わない）
    const h = rules.hide === true ? { ...s, hide: new Array(n).fill(null), open: new Array(n).fill(false) } : s;
    return rules.move === true ? { ...h, mv: new Array(n).fill(false) } : h;
  },

  turn(s) { return s.turn; },

  apply(s0, m) {
    if (!Number.isInteger(m)) return null;
    if (m >= MV) return this.applyMove(s0, Math.floor((m - MV) / 100), (m - MV) % 100);
    const hide = m >= HIDE;
    const c = hide ? m - HIDE : m;
    if (c < 0 || c >= s0.lamps.length || s0.order.length >= s0.n * s0.per) return null;
    if (hide && (!s0.hide || s0.hide[s0.turn] !== null)) return null;
    if (s0.lamps[c] !== null) {
      // ほかの人の、まだ見つかっていない隠し灯りのマス: その灯りが見つかって表になり、選んだ人はもう一度選ぶ
      if (!hiddenFrom(s0, c, s0.turn)) return null;
      const q = s0.hide.indexOf(c);
      return { ...s0, open: s0.open.map((v, i) => v || i === q), found: { c, q, by: s0.turn } };
    }
    const s = { ...s0, lamps: s0.lamps.slice(), order: [...s0.order, c], last: c };
    delete s.found;
    delete s.moved;
    s.lamps[c] = s0.turn;
    if (hide) s.hide = s0.hide.map((v, i) => (i === s0.turn ? c : v));
    s.turn = nextTurn(s, s0.turn);
    return s;
  },

  // 引っ越し（詳細設定 move）: 番の人の灯り from を空いたマス to へ移す
  applyMove(s0, from, to) {
    const p = s0.turn;
    const N = s0.lamps.length;
    if (!s0.mv || s0.mv[p] || s0.order.length >= s0.n * s0.per || leftOf(s0, p) <= 0) return null;
    if (from < 0 || from >= N || to < 0 || to >= N || from === to || s0.lamps[from] !== p) return null;
    if (s0.hide && s0.hide[p] === from) return null; // 隠し灯りは移せない
    if (s0.lamps[to] !== null) {
      // ほかの人の、まだ見つかっていない隠し灯りのマス: 置くときと同じく見つかって、もう一度選ぶ（引っ越しは使っていないまま）
      if (!hiddenFrom(s0, to, p)) return null;
      const q = s0.hide.indexOf(to);
      return { ...s0, open: s0.open.map((v, i) => v || i === q), found: { c: to, q, by: p } };
    }
    const s = { ...s0, lamps: s0.lamps.slice(), order: [...s0.order.filter((c) => c !== from), to], last: to, moved: { from, to }, mv: s0.mv.map((v, i) => v || i === p) };
    delete s.found;
    s.lamps[from] = null;
    s.lamps[to] = p;
    s.turn = nextTurn(s, p);
    return s;
  },

  result(s) {
    if (s.order.length < s.n * s.per) return null;
    const sc = scoresOf(s);
    const top = Math.max(...sc);
    const winners = sc.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0);
    return { winner: winners.length === 1 ? winners[0] : null, cells: [], scores: sc }; // scores: 成績表の順位で点・表彰台（3〜4人）
  },

  info(s) {
    const over = !!this.result(s);
    const v = over ? s : viewOf(s, -1); // 広さは、だれの隠し灯りも入れずに数える（決着したら全部）
    const sc = scoresOf(v);
    const left = (p) => s.per - s.order.filter((c) => s.lamps[c] === p).length;
    // data-roll: 置いて広さが変わったら数字が回り「+4」「−1」が浮かぶ（main.js の rollNums。決着の数え上げの間は render が待たせる）。data-left: はね返った灯りが飛んでいく先（render）
    const rows = sc.map((x, p) => `<b class="pl p${col(p)}">${this.players[col(p)]} <span data-roll="ak${p}" data-v="${x}">${x}</span></b><small class="ak-left" data-left="${p}">🏮${left(p)}</small>`);
    // 4人は間を半分に（4人とも2けたになると、字「大きい」・幅360で2段に折れ、盤が27px下がった。2027-01-01）。それでも入らない幅320では、始めから2人ずつの2段にする（style.css の .ak-br）
    let html = s.n > 3 ? `${rows[0]}\u2002${rows[1]}<i class="ak-br">\u2002</i>${rows[2]}\u2002${rows[3]}` : rows.join('　');
    // 引っ越し（詳細設定 move）: 直前の手が引っ越しならそう出し、まだ使っていない人を並べる
    if (s.mv && !over) {
      // 使えるのは、まだ使っていず、手持ちの灯りが残り、移せる灯り（隠し灯りでない）を置いてある人（render の canMv と同じ。前は手持ちが無い人も「使える」と出た。
      // 2026-12-01 の Codex の点検のあと本人が推奨を承認。だれも使えなければ「🚚 引っ越し」の部分を出さない）
      const can = s.mv.map((u, p) => (!u && left(p) > 0 && s.order.some((c) => s.lamps[c] === p && !(s.hide && s.hide[p] === c)) ? p : -1)).filter((p) => p >= 0);
      const note = (s.moved ? `${this.players[col(s.lamps[s.moved.to])]}が灯りを引っ越した　` : '')
        + (can.length ? `🚚 ${s.moved ? 'あと' : '引っ越し'} ` + can.map((p) => `<b class="pl p${col(p)}">${this.players[col(p)]}</b>`).join('・') + (s.moved ? '' : ' が使える') : ''); // 2つ並ぶときは短く（4人・字「大きい」・幅360で、行の幅が残り2px。かなの幅が広い iPhone の字では折れる）
      html += '<br><small>' + (note || '　') + '</small>'; // 書くことが無くても1行空けておく（前は1手目で行が増え、みんなが使うと消えて、盤が約24pxずつ動いた。2027-01-01）
    }
    if (s.found) html += `<br>${this.players[col(s.found.q)]}の隠し灯りが見つかった`;
    else if (!over && s.hide) html += `<br><small>${v !== s ? '隠し灯りは数えていない（終わったら開く）' : '　'}</small>`; // だれも隠していない間も1行空けておく（同じ）
    return html;
  },

  render(root, s, o) {
    root.innerHTML = '';
    root.className = 'board ak';
    root.style.setProperty('--n', s.k);
    const res = this.result(s);
    const me = Number.isInteger(o.me) ? o.me : null;
    const v = res ? s : viewOf(s, me); // この画面から見える灯り（ほかの人の隠し灯りを除く。決着したら全部）
    const f = field(v);
    const sc = res ? countOf(s.n, f.who) : null;
    const top = res ? Math.max(...sc) : null;
    // 種を入れないと、始め直した対局に前の「隠して置く」が残る（2026-11-27 の Codex の点検。かべ置きレースと同じ）。引っ越しは灯りの数が変わらないので、使った数も入れる
    const key = `${s.seed}:${s.order.length}:${me}:${s.mv ? s.mv.filter(Boolean).length : 0}`;
    // 押せる画面のときだけ覚え直す（2回押して置くの薄い灯りは、1つ先の局面を押せない形で描くので、そこで消すと「隠して置く」が外れていた。同じ点検）
    if (o.canMove && ui.key !== key) ui = { key, hide: false, move: false, from: null };
    const canHide = o.canMove && !res && !!s.hide && s.hide[s.turn] === null;
    const hiding = canHide && ui.hide;
    // 引っ越し（詳細設定 move）: 「引っ越し」を押したら、移す自分の灯りを選び、次に空いたマスを押す
    const movable = (c) => s.lamps[c] === s.turn && !(s.hide && s.hide[s.turn] === c);
    const canMv = o.canMove && !res && !!s.mv && !s.mv[s.turn] && leftOf(s, s.turn) > 0 && s.order.some(movable);
    const moving = canMv && ui.move;
    const from = moving && ui.from !== null && movable(ui.from) ? ui.from : null;
    const quiet = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 光が広がって陣地が移る（2026-11-27 の UI・UX の14回目）: さっき置いた灯り（src）から近い順に、持ち主が変わったマスを波のように塗り替える。
    // 見えない灯りなら何も変わらない。隠し灯りが見つかった手では、見つかった灯りから（その灯りが今まで見えていなかった人の画面だけ）。
    // 決着の手では塗り替えず、下の数え上げにする（2つの動きを同じマスに重ねないため。Claude の判断）
    let src = null;
    let before = null;
    let moveFx = null; // 引っ越した灯りが飛ぶ（下の flyLamp）: { from, to, p }
    if (o.fresh && !res) {
      if (s.found) {
        if (me !== null && me !== s.found.q && v.lamps[s.found.c] !== null) { src = s.found.c; before = field(v, v.order.filter((c) => c !== src)).who; }
      } else if (s.moved && v.lamps[s.moved.to] !== null) {
        // 引っ越し: 灯りが元のマスにあったときの陣地から、移した先を中心に塗り替える
        const t = { ...v, lamps: v.lamps.slice(), order: [...v.order.slice(0, -1), s.moved.from] };
        t.lamps[s.moved.from] = v.lamps[s.moved.to];
        t.lamps[s.moved.to] = null;
        src = s.moved.to;
        before = field(t).who;
        if (!quiet) moveFx = { from: s.moved.from, to: s.moved.to, p: v.lamps[s.moved.to] };
      } else if (s.last !== null && v.order[v.order.length - 1] === s.last) { src = s.last; before = field(v, v.order.slice(0, -1)).who; }
    }
    // 飛んでいる灯り。途中の描き直しでは続きから飛ばし、その灯りが無くなった（待った など）・決着したら写しを消す。画面に付いていない盤（2回押しの薄い灯り）では触らない
    if (root.isConnected) {
      if (moveFx || (flyFx && (res || flyFx.seed !== s.seed || v.lamps[flyFx.to] !== flyFx.p))) { flyFx?.wrap?.remove(); flyFx = null; }
      if (moveFx) flyFx = { ...moveFx, seed: s.seed, t0: Date.now() + 30 };
    }
    const flying = root.isConnected ? flyFx : null;
    const fromBg = (p) => (p >= 0 ? `color-mix(in srgb, var(--p${col(p)}) 42%, #262d45)` : v.order.length > 1 ? '#33395a' : '#262d45');
    // 終わったら陣地を数え上げる（同じ14回目）: 決着の手が届いたとき、1人ずつ自分の陣地が1マスずつ灯り、盤の下の数が0から数え上がる。
    // 判子と勝ち負けの音は数え終わるまで待たせる（grid の data-end-hold。main.js の render が見る）
    const counting = !!res && !!(o.fresh || o.gaveNow) && !quiet; // gaveNow: 参りましたで決着した手（main.js は新しい手として渡さない。数え上げは前と同じく出す）
    const cntAt = new Array(s.k * s.k).fill(null); // マスが灯る時刻（ms）
    let cntEnd = 0;
    if (counting) {
      const plan = countPlan(sc);
      let t = plan.from;
      for (let p = 0; p < s.n; p++) {
        for (let c = 0; c < f.who.length; c++) if (f.who[c] === p) { cntAt[c] = t; t += plan.step; }
        t += COUNT_GAP;
      }
      cntEnd = plan.end;
    }
    const grid = document.createElement('div');
    grid.className = 'ak-grid' + (hiding ? ' hiding' : '') + (moving ? ' moving' : '');
    // 引っ越す灯りを選んでいるときの、のせた所の見せ方の元（その灯りを抜いた盤）
    let pvBase = v;
    let pvField = f;
    if (from !== null) {
      pvBase = { ...v, lamps: v.lamps.slice(), order: v.order.filter((c) => c !== from) };
      pvBase.lamps[from] = null;
      pvField = field(pvBase);
    }
    if (counting) {
      grid.dataset.endHold = String(Math.round(cntEnd + 200));
      // 状態の欄の数は、盤の下で数え終わるまで前の数のまま待たせる（main.js の rollNums の data-roll-wait）。
      // 数え上げを見せるときだけ付ける（決着で必ず付けると、待合室にいる間に決着した人が戻ったあとも、数秒だけ前の数が残った）
      for (const e of document.querySelectorAll('#status [data-roll^="ak"]')) e.dataset.rollWait = String(Math.round(cntEnd));
    }
    grid.style.setProperty('--pt', `var(--p${col(s.turn)})`); // のせたマスの見せ方に使う、番の人の色
    const cells = [];
    const clearPv = () => { for (const e of cells) e.classList.remove('pv', 'pv-lose'); };
    for (let c = 0; c < s.k * s.k; c++) {
      const e = document.createElement('button');
      e.type = 'button';
      const w = f.who[c];
      // 光らせるのは勝った人の陣地（参りましたで終わったら参らなかった人。陣地の広さでは決めない。2026-11-27 の Codex の点検）
      const winner = res ? (res.gave !== undefined ? w === res.winner : sc[w] === top) : false;
      e.className = 'ak-cell' + (w >= 0 ? ' own p' + col(w) : v.order.length ? ' tie' : '') + (w >= 0 && winner ? ' win' : '');
      if (s.moved?.from === c && !res && v.lamps[c] === null) e.classList.add('ak-was'); // 引っ越す前に灯りがあったマス（次の手まで、点線の輪）
      if (before && before[c] !== w) {
        e.classList.add('wave');
        e.style.setProperty('--from', fromBg(before[c]));
        // 引っ越し（16回目）: 引っ越した人の陣地でなくなるマスは元のマスから近い順に先にしぼみ、引っ越した人の陣地になるマスは灯りが着いてから先のマスから広がる
        const wd = !moveFx ? Math.sqrt(dist2(s.k, src, c)) * 90
          : w === moveFx.p ? FLY_MS + Math.sqrt(dist2(s.k, moveFx.to, c)) * 90 : Math.sqrt(dist2(s.k, moveFx.from, c)) * 60;
        e.style.setProperty('--wd', Math.round(wd) + 'ms');
      }
      if (counting) {
        e.classList.add(cntAt[c] === null ? 'cnt-wait' : 'cnt');
        e.style.setProperty('--cd', Math.round(cntAt[c] ?? cntEnd) + 'ms');
      }
      const lp = v.lamps[c];
      if (lp !== null) {
        const l = document.createElement('span');
        const hid = s.hide && s.hide[lp] === c; // 隠し灯り（置いた人の画面と、見つかったあと・決着のあと）
        const shown = hid && (res || s.open[lp]); // 開いた隠し灯り
        l.className = 'ak-lamp p' + col(lp) + (c === s.last ? ' last' : '') + (flying?.to === c ? ' ak-arrive' : o.fresh && c === s.last ? ' pop' : '') // 引っ越した灯りは飛んで着くまで隠す
          // 参りましたで決着したときも隠し灯りが開く。決着で開くのはまだ見つかっていない灯りだけ（見つかった灯りがもう一度開いていた。2026-12-01 の Codex の点検）
          + (hid && !shown ? ' hid' : '') + (shown && ((o.fresh && s.found?.c === c) || ((o.fresh || o.gaveNow) && res && !s.open[lp])) ? ' pop open' : '');
        if (c === s.last) l.dataset.last = '';
        if (c === from) l.classList.add('sel');
        e.append(l);
        e.setAttribute('aria-label', `${this.players[col(lp)]}の${hid ? '隠し' : ''}灯り`);
        if (moving && movable(c)) {
          // 引っ越す灯りを選ぶ（もう一度押すと選び直し）
          e.classList.add('pick');
          e.setAttribute('aria-label', `${this.players[col(lp)]}の灯りを${c === from ? '引っ越す灯りから外す' : '引っ越す灯りに選ぶ'}`);
          e.onclick = () => { ui = { ...ui, from: c === from ? null : c }; this.render(root, s, { ...o, fresh: false }); };
        } else e.tabIndex = -1;
      } else if (o.canMove && (!moving || from !== null)) {
        // 番の人の色は付けない（陣地の色の p◯ と重なり、後ろに書いた色の指定が勝って、ほかの人の陣地が番の人の色に見えた。2026-11-27 の Codex の点検。のせた所の色は grid の --pt）
        e.classList.add('playable');
        e.setAttribute('aria-label', moving ? 'ここへ引っ越す' : hiding ? '隠し灯りを置く' : '灯りを置く');
        e.onclick = () => o.onMove(moving ? moveOf(from, c) : hiding ? c + HIDE : c);
        // PC でマスにのせたら、置いたときに自分の陣地になる所（と、ほかの人から取れる所）を明るく見せる（引っ越しでは、移す灯りを抜いた盤から）
        e.addEventListener('pointerenter', (ev) => {
          if (ev.pointerType !== 'mouse') return;
          clearPv();
          const after = whoAfter(pvBase, pvField, c, s.turn);
          after.forEach((v, x) => {
            if (v === s.turn && f.who[x] !== s.turn) cells[x].classList.add('pv');
            else if (v !== f.who[x] && f.who[x] >= 0) cells[x].classList.add('pv-lose'); // 並んでだれのものでもなくなる所
          });
        });
        e.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') clearPv(); });
      } else {
        e.tabIndex = -1;
      }
      cells.push(e);
      grid.append(e);
    }
    root.append(grid);
    // 引っ越した灯りが元のマスから弧を描いて飛ぶ（16回目）。元のマスに手放したマスの数「−3」、先のマスに取ったマスの数「+5」を浮かべる
    if (moveFx) {
      const lose = before.filter((b, c) => b === moveFx.p && f.who[c] !== moveFx.p).length;
      const gain = before.filter((b, c) => b !== moveFx.p && f.who[c] === moveFx.p).length;
      const pm = (c, txt, delay) => {
        const x = document.createElement('span');
        x.className = 'ak-pm';
        x.setAttribute('aria-hidden', 'true');
        x.textContent = txt;
        x.style.animationDelay = delay + 'ms';
        cells[c].append(x);
      };
      if (lose) pm(moveFx.from, '−' + lose, 0);
      if (gain) pm(moveFx.to, '+' + gain, FLY_MS);
    }
    if (flying) setTimeout(() => flyLamp(cells[flying.from], cells[flying.to].querySelector('.ak-lamp'), flying), 30); // 測るのは描き直しが済んでから
    // 決着のあとの盤の下の数（数え上げの間は0から増える）
    if (res) {
      const row = document.createElement('div');
      row.className = 'ak-count';
      const nums = sc.map((x, p) => {
        const b = document.createElement('b');
        b.className = 'pl p' + col(p);
        b.textContent = this.players[col(p)] + ' ';
        const n = document.createElement('span');
        n.textContent = counting ? '0' : String(x);
        b.append(n);
        row.append(b);
        return n;
      });
      root.append(row);
      if (counting) {
        cntAt.forEach((t, c) => {
          if (t === null) return;
          const p = f.who[c];
          setTimeout(() => { if (nums[p].isConnected) nums[p].textContent = String(Number(nums[p].textContent) + 1); }, t);
        });
      }
    }
    // 見つけた灯りがはね返る（同じ14回目）: ほかの人の隠し灯りのマスを選んだ人の灯りが、落ちてきて当たり、その人の残りの灯りの数（状態の欄）へはね返る
    if (o.fresh && s.found && !res && !quiet) {
      const hit = document.createElement('span');
      hit.className = 'ak-lamp ak-hit p' + col(s.found.by);
      hit.setAttribute('aria-hidden', 'true');
      cells[s.found.c].append(hit);
      setTimeout(() => bounceBack(hit, s.found.by), 420); // 測るのは描き直しが済んでから（CLAUDE.md の「描き直しの途中で測らない」）
    }
    // 隠し灯り（詳細設定 hide）: 押すと次に置く灯りが隠し灯りになる。もう一度押すとやめる
    if (canHide) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn secondary ak-hide' + (hiding ? ' on' : '');
      b.textContent = hiding ? '🙈 隠して置く（やめる）' : '🙈 隠して置く（1回だけ）';
      b.setAttribute('aria-pressed', hiding ? 'true' : 'false');
      b.onclick = () => { ui = { ...ui, hide: !ui.hide, move: false, from: null }; this.render(root, s, { ...o, fresh: false }); };
      root.append(b);
    } else if (s.hide) root.append(slot()); // ボタンを出さないときも空の入れ物を置く（下の slot）
    // 引っ越し（詳細設定 move）: 押すと、移す自分の灯り → 先の空いたマスの順に選ぶ。もう一度押すとやめる
    if (canMv) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn secondary ak-hide ak-move' + (moving ? ' on' : '');
      b.textContent = !moving ? '🚚 引っ越し（1回だけ）' : from === null ? '🚚 移す灯りを選ぶ（やめる）' : '🚚 移す先を選ぶ（やめる）';
      b.setAttribute('aria-pressed', moving ? 'true' : 'false');
      b.onclick = () => { ui = { ...ui, move: !ui.move, from: null, hide: false }; this.render(root, s, { ...o, fresh: false }); };
      root.append(b);
    } else if (s.mv) root.append(slot());
  },
};

// ボタンの代わりに置く見えない入れ物。2回押しの薄い灯りを作る main.js の ghostOne は、押せない形で描いた1手先の盤と子の数で並びを比べるので、
// 押せる画面にだけボタンがあると盤の根元で数が合わず、薄い灯りが出ずに輪だけになっていた（2026-12-01 の Codex の点検。多数決の陣地の大きな石のボタンと同じ）
function slot() {
  const d = document.createElement('div');
  d.hidden = true;
  return d;
}
