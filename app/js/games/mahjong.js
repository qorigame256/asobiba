// 麻雀（リーチ麻雀）。4人・3人・5人。役・符・点数・向聴数は mahjong-engine.js（本人が別に作っている麻雀アプリ＝元のアプリのエンジンを写したもの）。
//
// 決めごと（本人の判断・2026-10-03）: 元のアプリの通常ルールを流用し、作りはシンプルに。
//   長さは東風戦・半荘戦を詳細設定で選ぶ（2026-10-07 の21回目の案で「1局だけ」も足した。親が和了っても流局でも、東1局の1局で終わり、その点で順位を決める）。3人麻雀も詳細設定で選ぶ。鳴き・ロンはできる人だけに聞き、答えるまで待つ
//   （2026-10-04 本人の決定で、前の「10秒で自動で見送る」をやめた。古い手の一覧の timeout は当て直しのため受け付ける）。
//   省いたもの: 途中流局（九種九牌・四風連打）・流し満貫・責任払い・延長戦・ウマとオカ・ダブロン（打った人に近い1人だけ和了）。
// 元のアプリから写した決めごと: 喰いタン・後付けあり、一発・裏ドラ（リーチした人だけ）・カンドラ（カンしたその場でめくる）、
//   赤ドラ（4人は五萬・五筒・五索を1枚ずつ、3人は五筒・五索）、喰い替え禁止（ポンは現物、チーは現物と筋）、
//   フリテン（捨て牌・同巡・リーチ後。ツモ和了は止めない）、形式聴牌・空聴も聴牌、リーチは聴牌のときだけ・海底ではできない、
//   リーチ後はツモ切りだけ（待ちが変わらない暗槓はできる・加槓はできない）、カンは1局4回まで、山が0枚なら鳴けない（ロンだけ）、
//   人和は役満、オーラスの親がトップで和了したら終わり（アガリやめ）、0点未満でトビ終了（詳細設定「トビ」を なし にすると、マイナスのまま最後の局まで続ける。2026-10-07）、ノーテン罰符は4人3000点・3人2000点、
//   本場は1本300点（3人は200点）、持ち点は4人25000点・3人35000点。
//   3人麻雀: 二萬〜八萬を抜いた108枚、チーなし、北は抜きドラ（抜いた北1枚で1翻）と役牌、ツモ損（いない北家の分は誰も払わない）、
//   ドラ表示牌が一萬なら九萬・九萬なら一萬がドラ。
// 5人麻雀（2026-10-05 本人の決定）: 5人が同時に1つの卓を囲む。親から数えて5人目は自風なし。ツモは4人麻雀と同じ1人あたりの額を
//   ほかの4人が払う。卓は五角形（5人を72度ずつ回して置く）。Claude の推奨を本人が承認したもの: 持ち点25000点・東風戦は5局・
//   チーは上家からだけ・ノーテン罰符3000点・136枚で王牌14枚。
// 詳細設定（2026-10-06 本人の決定）: 「赤ドラ」なしでは赤い五も普通の五として描き、ドラに数えない。「喰いタン」なしでは鳴いた手（暗槓だけは鳴いていない扱い）の断幺九を付けない。
//   どちらも最初は「あり」。喰いタンなしは mahjong-engine.js を変えずに、ここで候補からタンヤオを外して一番高い形を選び直す（noKuitanBest）。
// 詳細設定「待ち牌の表示」（2026-10-07 本人の決定。最初は「なし」）: 聴牌している間、自分の手牌の上の段に待ちの牌（フリテンなら「フリテン」も）を出す。
//   自分の番で切る前は、選んだ牌を切ったときの待ちを出す（Claude の判断）。見せるだけで、手の一覧・apply は変えない（waitView・waitsEl）。
// 詳細設定「ツモ切りの表示」（2026-10-07 本人の決定。最初は「なし」）: 河の牌のうち、引いた牌をそのまま捨てたもの（ツモ切り）を少し暗く描く。
//   相手の手を読む手がかり。河にはもとから tsumogiri を覚えているので、描き方だけ変える（riverEl。手の一覧・apply は変えない）。
//   鳴いたあとの打牌は引いていないので手出し。リーチ中の自動の打牌はツモ切り。
// 詳細設定「安全な牌に印」（2026-10-28 の29回目の案。本人が選んだ。分かれ目は Claude の判断。最初は「なし」）: ほかの人がリーチしている間、
//   自分の手牌のうち、リーチした人が前に捨てた牌と同じ種類の牌（現物。フリテンなのでその人にはロンされない）に緑の ✓ を付ける。
//   リーチが2人以上なら、全員の現物になっている牌だけ。リーチのあとにほかの人が通した牌（同巡・見逃し）は数えない（局面に通った順を持っていないため）。
//   見せるだけで、手の一覧・apply は変えない（safeKinds）。初めての人向けの手伝いなので、待合室のおまかせでは抽選しない（main.js の KEEP_KEYS）。
// 詳細設定「割れ目」（2026-12-29 の65回目の案。本人が選んだ。実際にあるローカルルール。鍵は wareme、最初は「なし」）: 局の始めのサイコロ2つで決まった1人が「割れ目」になり、
//   その人が和了ると受け取る点が2倍、その人が払う点（放銃・ほかの人のツモ）も2倍。
//   Claude の判断: 席は本物の山の割り方と同じで、親を1と数えてサイコロの目の数だけ右回りに進んだ人（wareOf）。サイコロは種と局の番号から決める（山の並びは変えない）。連荘でも毎局振り直す。
//   2倍にするのは和了の点だけで、本場の点・供託（リーチ棒）・ノーテン罰符はそのまま。ありのときだけ局面に h.dice と h.ware を持つ（なしのときは今までと全く同じ形）。
//   CPU の打ち方は変えない。真ん中の点数の横に「割」の印、場の情報に名前、局の結果に2倍になったことを出す。
// 役の早見表（2026-10-07 本人の決定。詳細設定ではなく、いつも出す）: 場の情報の段の「📖 役」で、和了れる役の一覧を盤の上に重ねて開く。
//   観戦の人も見られる。見せるだけ（YAKU_GUIDE・yakuPanel）。表の役の名前と翻数は tools/test-mahjong.mjs がエンジンと突き合わせる。
// 鳴きなし（2026-10-24 本人の決定。詳細設定ではなく、各自が手牌の下のボタンで付け外しする）: 付けている間は、ロンできない確認（鳴けるだけ）を
//   聞かずに自分の端末が「見送る」を送る。ロンできるときは今どおり聞き、ポン・チー・カンのボタンは出さない。手の中身は今と同じ（noCallOn・noCallEl）。
// Claude の判断: 暗槓への国士無双のロンは作らない（ごくまれなため）。抜いた北へのロンはできる（槍槓は付かない）。
//   リーチ中で和了れない・カンできないときは1秒で自動でツモ切りする。局の結果は全員が「次へ」を押すか30秒で次の局へ。
//
// 牌は 0〜135 の番号（種類 = 番号 ÷ 4。赤ドラは 16・52・88）。手は必ず「いまの手順番号 n」を持ち、古い手は弾く
// （同時に動くゲームなので、ぶつかった手をホストが後ろに足し直しても2回目は反則になる）。

import { mulberry32, shuffle, tapUp } from './util.js';
import * as E from './mahjong-engine.js';
import { introClock } from './util.js';
import { play } from '../sound.js';

const RED_IDS = new Set([16, 52, 88]);
const isRed = (s, id) => s.rules.red !== false && RED_IDS.has(id);
const TANYAO = E.YAKU_NAMES.indexOf('断幺九');
const kindOf = (id) => id >> 2;
const END_MS = 30000;
const AUTO_MS = 1000;

/* ---------- 局の始まりと山 ---------- */

// 2026-12-29 の UI・UX の41回目（本人が選んだ。分かれ目は Claude の判断）:
//   - 割れ目をサイコロで決めて見せる: 局の始め（まだだれも切っていない所を初めて描いたとき）に、サイコロ2つを振り、親から数えて席が順に光り、止まった席に「割」を大きく置く（約2秒。diceMs）。
//     見せるだけで、手の一覧と局面は変えない。どこかを押すか、だれかが切ると消える。CPU はその間待つ（cpuDelay）。動きを減らす設定では出さない。
//   - 「×2」を矢印の上に: 2倍になった矢印の点を元の点から2倍へ替え、「×2」を押す（赤い字の行はやめた）。元の点は e.plain（割れ目がかかわる和了だけ）。
// 割れ目の席: 親を1と数えて、サイコロの目の合計だけ進んだ人
const wareOf = (dealer, dice, n) => (dealer + dice[0] + dice[1] - 1) % n;

function startHand(s) {
  const rng = mulberry32((s.seed ^ Math.imul(s.handNo + 1, 0x9e3779b1)) >>> 0);
  const ids = [];
  for (let id = 0; id < 136; id++) if (!(s.n === 3 && kindOf(id) >= 1 && kindOf(id) <= 7)) ids.push(id);
  const wall = shuffle(ids, rng);
  const n = s.n;
  const dealer = s.kyoku % n;
  const h = {
    wall, L: wall.length, draw: 0, rinshan: 0, kans: 0,
    hands: Array.from({ length: n }, () => []), melds: Array.from({ length: n }, () => []), nuki: Array.from({ length: n }, () => []),
    rivers: Array.from({ length: n }, () => []), riichi: Array(n).fill(0), ippatsu: Array(n).fill(false),
    furitenTemp: Array(n).fill(false), furitenRiichi: Array(n).fill(false), waits: Array(n).fill(null),
    discards: Array(n).fill(0), draws: Array(n).fill(0), noCalls: true,
    turn: dealer, phase: 'turn', drawn: null, afterKan: false, kuikae: [], claim: null, riichiPending: null,
    end: null, acks: [],
  };
  for (let r = 0; r < 13; r++) for (let i = 0; i < n; i++) h.hands[(dealer + i) % n].push(wall[h.draw++]);
  if (s.rules.wareme) {
    const roll = mulberry32((s.seed ^ Math.imul(s.handNo + 1, 0x85ebca6b)) >>> 0);
    h.dice = [1 + Math.floor(roll() * 6), 1 + Math.floor(roll() * 6)];
    h.ware = wareOf(dealer, h.dice, n);
  }
  s.h = h;
  for (let p = 0; p < n; p++) h.waits[p] = waitsOf(s, p);
  beginTurn(s, dealer, false);
}

const liveLeft = (h) => h.L - 14 - h.rinshan - h.draw;
// ドラ表示牌（i 番目）と裏ドラ表示牌。山の末尾から並べる
const doraInd = (h, i) => h.wall[h.L - 1 - 2 * i];
const uraInd = (h, i) => h.wall[h.L - 2 - 2 * i];

function drawTile(h, rinshan) {
  if (rinshan) return h.wall[h.L - 11 - h.rinshan++];
  if (liveLeft(h) <= 0) return null;
  return h.wall[h.draw++];
}

function beginTurn(s, p, rinshan) {
  const h = s.h;
  const t = drawTile(h, rinshan);
  if (t === null) { exhaustiveDraw(s); return; }
  h.hands[p].push(t);
  h.draws[p]++;
  h.turn = p;
  h.phase = 'turn';
  h.drawn = t;
  h.afterKan = rinshan;
  h.kuikae = [];
  h.claim = null;
  h.furitenTemp[p] = false; // 同巡フリテンは自分のツモ番で解ける
  s.seq++;
}

/* ---------- 手の形 ---------- */

const countsOf = (ids) => {
  const c = Array(E.KINDS).fill(0);
  for (const id of ids) c[kindOf(id)]++;
  return c;
};
function engineMelds(melds) {
  return melds.map((m) => {
    const k = Math.min(...m.tiles.map(kindOf));
    if (m.type === 'chi') return { type: E.SHUNTSU, first: k, open: true };
    if (m.type === 'pon') return { type: E.KOUTSU, first: k, open: true };
    return { type: E.KANTSU, first: k, open: m.type !== 'ankan' };
  });
}
const isMenzen = (h, p) => h.melds[p].every((m) => m.type === 'ankan');

// 13枚（と副露）の待ちの種類。聴牌でなければ []
const waitsOf = (s, p) => waitsIn(s, s.h.hands[p], s.h.melds[p]);
// 自分の手牌と副露で4枚とも使っている牌（5枚目）は待ちに数えない（2026-11-19 の Codex 点検。前はリーチ・流局の聴牌料・親の連荘が通っていた）
function waitsIn(s, hand, melds) {
  const c = countsOf(hand);
  if (E.shanten(c, melds.length) !== 0) return [];
  const fixed = engineMelds(melds);
  const own = countsOf([...hand, ...melds.flatMap((m) => m.tiles)]);
  const out = [];
  for (let k = 0; k < E.KINDS; k++) {
    if (s.n === 3 && k >= 1 && k <= 7) continue;
    if (own[k] >= 4) continue;
    c[k]++;
    if (E.decompose(c, fixed).length) out.push(k);
    c[k]--;
  }
  return out;
}

const roundWind = (s) => E.EAST + Math.floor(s.kyoku / s.n);
const dealerOf = (s) => s.kyoku % s.n;
// 5人麻雀の5人目は自風なし（-1 はどの牌の種類とも一致しないので、自風の役も雀頭の符も付かない）
const seatWind = (s, p) => { const i = (p - dealerOf(s) + s.n) % s.n; return i < 4 ? E.EAST + i : -1; };

// 和了れるなら点数の結果、和了れないなら null。tile = ロンの牌（ツモなら null。手にもう入っている）
function winResult(s, p, tile, { tsumo = false, chankan = false } = {}) {
  const h = s.h;
  const ids = tile === null ? h.hands[p] : [...h.hands[p], tile];
  const win = tile === null ? h.drawn : tile;
  if (win === null || win === undefined) return null;
  const c = countsOf(ids);
  const fixed = engineMelds(h.melds[p]);
  const last = liveLeft(h) <= 0;
  const first = h.noCalls && h.discards[p] === 0;
  const dealer = p === dealerOf(s);
  const ctx = {
    tsumo, roundWind: roundWind(s), seatWind: seatWind(s, p), riichi: h.riichi[p] === 1, doubleRiichi: h.riichi[p] === 2,
    ippatsu: h.ippatsu[p], rinshan: tsumo && h.afterKan, chankan, haitei: tsumo && last && !h.afterKan, houtei: !tsumo && !chankan && last,
    tenho: tsumo && dealer && first, chiho: tsumo && !dealer && first, renho: !tsumo && !dealer && first && h.draws[p] === 0,
    northYakuhai: s.n === 3,
  };
  const all = [...ids, ...h.melds[p].flatMap((m) => m.tiles), ...h.nuki[p]];
  const sanma = s.n === 3;
  const count = (indicators) => indicators.reduce((a, ind) => a + all.filter((id) => kindOf(id) === E.doraKind(kindOf(ind), sanma)).length, 0);
  const inds = Array.from({ length: 1 + h.kans }, (_, i) => doraInd(h, i));
  const uras = h.riichi[p] ? Array.from({ length: 1 + h.kans }, (_, i) => uraInd(h, i)) : [];
  const dora = { dora: count(inds), ura: count(uras), red: all.filter((id) => isRed(s, id)).length, nuki: h.nuki[p].length };
  const doraHan = dora.dora + dora.ura + dora.red + dora.nuki;
  const open = h.melds[p].some((m) => m.type !== 'ankan');
  const r = s.rules.kuitan === false && open ? noKuitanBest(c, fixed, kindOf(win), ctx, doraHan) : E.bestHand(c, fixed, kindOf(win), ctx, doraHan);
  return r ? { ...r, dora, ura: uras, ctx } : null;
}

// 喰いタンなしの和了の形: E.bestHand と同じ選び方で、役の一覧から断幺九を外したもの
function noKuitanBest(concealed, fixed, win, ctx, doraHan) {
  let best = null;
  for (const c of E.candidates(concealed, fixed, win, ctx)) {
    const yaku = c.yaku.filter((y) => y.id !== TANYAO);
    if (!yaku.length) continue;
    const r = { shape: c.shape, placement: c.placement, yaku, han: 0, fu: 0, base: 0, yakumanCount: 0 };
    let ymHan = 0;
    for (const y of yaku) { if (y.yakuman) ymHan += y.han; else r.han += y.han; }
    if (ymHan) { r.han = ymHan + doraHan; } else { r.han += doraHan; r.fu = E.evaluateFu(c.shape, c.placement, ctx, yaku); }
    r.base = E.basePoints(r.han, r.fu);
    if (r.han >= E.YAKUMAN_HAN) r.yakumanCount = Math.floor(r.han / E.YAKUMAN_HAN);
    if (!best || r.base > best.base || (r.base === best.base && (r.han > best.han || (r.han === best.han && r.fu > best.fu)))) best = r;
  }
  return best;
}

const furiten = (s, p) => {
  const h = s.h;
  return h.furitenTemp[p] || h.furitenRiichi[p] || h.rivers[p].some((x) => h.waits[p].includes(kindOf(x.id)));
};

// 詳細設定「安全な牌に印」: ほかの人がリーチしているとき、その全員の現物になっている牌の種類（リーチがいなければ null）
function safeKinds(s, p) {
  const h = s.h;
  const rs = [...Array(s.n).keys()].filter((q) => q !== p && h.riichi[q]);
  if (!rs.length) return null;
  const sets = rs.map((q) => new Set(h.rivers[q].map((x) => kindOf(x.id))));
  return new Set([...sets[0]].filter((k) => sets.every((x) => x.has(k))));
}

// 詳細設定「待ち牌の表示」で自分の画面に出す中身（見せるだけ。局面は変えない）。
// 13枚の形（打ったあと・ほかの人の番）は局面に入っている待ち（h.waits）。リーチ中も切る牌が決まっているので同じ。
// 14枚の形（自分の番で切る前）は、選んだ牌 sel を切ったときの待ちを waitsOf で数え直す（選んでいなければ出さない）。
// 戻り値は { kinds: 待ちの牌の種類（聴牌でなければ []）, furiten, after: 選んだ牌を切ったときの待ちか }
function waitView(s, p, sel = null) {
  const h = s.h;
  if (h.hands[p].length % 3 === 1 || h.riichi[p]) {
    const kinds = h.waits[p].slice();
    // ロンするか選んでいる間は、見送る前なのでフリテンと出さない（openClaim が先に furitenTemp を立てている）
    // 見送った（ロンのほかを返事した）あとは、ほかの人の返事待ちの間もフリテンと出す（2026-11-19 の Codex の点検）
    const ans = h.claim?.responses?.[p];
    const canRon = h.phase === 'claim' && !!h.claim?.options?.[p]?.includes('ron') && (!ans || ans.a === 'ron');
    return { kinds, furiten: kinds.length > 0 && !canRon && furiten(s, p), after: false };
  }
  if (sel === null || !h.hands[p].includes(sel)) return { kinds: [], furiten: false, after: false };
  const t = { ...s, h: { ...h, hands: h.hands.slice() } };
  t.h.hands[p] = h.hands[p].filter((id) => id !== sel);
  const kinds = waitsOf(t, p);
  // 切った牌も河に入る。同巡フリテンは自分のツモ（か鳴き）で解けているので、河と切る牌だけを見る
  const gone = [...h.rivers[p].map((x) => kindOf(x.id)), kindOf(sel)];
  return { kinds, furiten: kinds.some((k) => gone.includes(k)), after: true };
}

/* ---------- できること ---------- */

function turnOptions(s) {
  const h = s.h;
  const p = h.turn;
  const c = countsOf(h.hands[p]);
  const o = { tsumo: false, ankan: [], kakan: [], nuki: false, riichi: [] };
  if (h.drawn !== null && winResult(s, p, null, { tsumo: true })) o.tsumo = true;
  const canKan = h.drawn !== null && liveLeft(h) > 0 && h.kans < 4;
  for (let k = 0; k < E.KINDS; k++) {
    if (canKan && c[k] === 4) {
      if (!h.riichi[p]) o.ankan.push(k);
      else if (kindOf(h.drawn) === k) {
        // リーチ後は、ツモった牌で待ちが変わらないときだけ
        const t = { ...s, h: { ...h, hands: h.hands.slice(), melds: h.melds.slice() } };
        t.h.hands[p] = h.hands[p].filter((id) => kindOf(id) !== k);
        t.h.melds[p] = [...h.melds[p], { type: 'ankan', tiles: h.hands[p].filter((id) => kindOf(id) === k) }];
        const before = h.waits[p].join();
        if (before && waitsOf(t, p).join() === before) o.ankan.push(k);
      }
    }
    if (canKan && !h.riichi[p] && c[k] >= 1 && h.melds[p].some((m) => m.type === 'pon' && kindOf(m.tiles[0]) === k)) o.kakan.push(k);
  }
  if (s.n === 3 && h.drawn !== null && liveLeft(h) > 0 && c[E.NORTH] > 0 && (!h.riichi[p] || kindOf(h.drawn) === E.NORTH)) o.nuki = true;
  const seen = new Set();
  for (const id of h.hands[p]) {
    if (seen.has(kindOf(id))) continue;
    seen.add(kindOf(id));
    if (canRiichi(s, id)) o.riichi.push(kindOf(id));
  }
  return o;
}

// この牌を切ってリーチできるか（門前・山が残っている・切ったあと聴牌）
function canRiichi(s, id) {
  const h = s.h;
  const p = h.turn;
  if (h.riichi[p] || !isMenzen(h, p) || liveLeft(h) <= 0 || !canDiscard(s, id)) return false;
  return waitsIn(s, h.hands[p].filter((x) => x !== id), h.melds[p]).length > 0; // 5枚目だけを待つ形は聴牌にしない
}

// 局面の写し。山は変えないので共有する。ほかの配列は手を受け付けるたびに書き換えるので写す
function clone(s) {
  const h = s.h;
  return {
    ...s, scores: s.scores.slice(),
    h: {
      ...h, hands: h.hands.map((x) => x.slice()), melds: h.melds.map((x) => x.slice()), nuki: h.nuki.map((x) => x.slice()),
      rivers: h.rivers.map((x) => x.slice()), riichi: h.riichi.slice(), ippatsu: h.ippatsu.slice(), furitenTemp: h.furitenTemp.slice(),
      furitenRiichi: h.furitenRiichi.slice(), waits: h.waits.slice(), discards: h.discards.slice(), draws: h.draws.slice(),
      acks: h.acks.slice(), claim: h.claim && { ...h.claim, responses: { ...h.claim.responses } },
    },
  };
}

// 打てる牌か（リーチ後のツモ切り・喰い替え）
function canDiscard(s, id) {
  const h = s.h;
  const p = h.turn;
  if (!h.hands[p].includes(id)) return false;
  if (h.riichi[p]) return id === h.drawn;
  return !h.kuikae.includes(kindOf(id));
}

// 捨て牌（と加槓・抜き）に誰が何をできるか。{ 席: ['ron', 'pon', 'kan', 'chi'] }、チーの組み合わせは chiOptions
function claimOptions(s, from, id, src) {
  const h = s.h;
  const k = kindOf(id);
  const out = {};
  for (let i = 1; i < s.n; i++) {
    const q = (from + i) % s.n;
    const acts = [];
    if (h.waits[q].includes(k)) {
      if (!furiten(s, q) && winResult(s, q, id, { chankan: src === 'kakan' })) acts.push('ron');
    }
    if (src === 'discard' && !h.riichi[q] && liveLeft(h) > 0) {
      const c = countsOf(h.hands[q]);
      if (c[k] >= 2) acts.push('pon');
      if (c[k] >= 3 && h.kans < 4) acts.push('kan');
      if (s.n !== 3 && i === 1 && chiOptions(s, q, id).length) acts.push('chi');
    }
    if (acts.length) out[q] = acts;
  }
  return out;
}

// チーに使う手の2枚の組（赤でない牌から先に使う）。喰い替えで打てる牌が無くなる組は出さない
function chiOptions(s, q, id) {
  const h = s.h;
  const k = kindOf(id);
  if (E.isHonor(k)) return [];
  const num = E.numberOf(k);
  const out = [];
  for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]]) {
    if (num + a < 1 || num + b > 9) continue;
    const ta = pickTile(h.hands[q], k + a);
    const tb = pickTile(h.hands[q], k + b);
    if (ta === null || tb === null) continue;
    const ban = kuikaeKinds('chi', k, [k + a, k + b]);
    const rest = h.hands[q].filter((x) => x !== ta && x !== tb);
    if (rest.some((x) => !ban.includes(kindOf(x)))) out.push([ta, tb]);
  }
  return out;
}
const pickTile = (hand, k) => {
  const xs = hand.filter((id) => kindOf(id) === k);
  return xs.find((id) => !RED_IDS.has(id)) ?? xs[0] ?? null;
};
function kuikaeKinds(type, k, uses) {
  if (type !== 'chi') return [k];
  const lo = Math.min(...uses);
  const hi = Math.max(...uses);
  const ban = [k];
  if (k < lo && hi + 1 <= Math.floor(k / 9) * 9 + 8) ban.push(hi + 1); // 6 を 45 で → 3 も（下の筋）
  if (k > hi && lo - 1 >= Math.floor(k / 9) * 9) ban.push(lo - 1);
  return ban;
}

/* ---------- 進行 ---------- */

function discard(s, id, riichi) {
  const h = s.h;
  const p = h.turn;
  h.hands[p] = h.hands[p].filter((x) => x !== id);
  h.rivers[p].push({ id, riichi: !!riichi, taken: false, tsumogiri: id === h.drawn });
  if (h.riichi[p]) h.ippatsu[p] = false; // 一発はリーチ後の1巡だけ
  if (riichi) h.riichiPending = { p, double: h.noCalls && h.discards[p] === 0 };
  h.discards[p]++;
  h.drawn = null;
  h.afterKan = false;
  h.waits[p] = waitsOf(s, p);
  openClaim(s, p, id, 'discard');
}

function openClaim(s, from, id, src) {
  const h = s.h;
  const options = claimOptions(s, from, id, src);
  // 待ちの牌を見送った人はフリテン（役が無くてロンできなかったときも）
  for (let q = 0; q < s.n; q++) {
    if (q === from || !h.waits[q].includes(kindOf(id))) continue;
    h.furitenTemp[q] = true;
    if (h.riichi[q]) h.furitenRiichi[q] = true;
  }
  if (!Object.keys(options).length) { afterClaim(s, from, id, src); return; }
  h.phase = 'claim';
  h.claim = { from, id, src, options, responses: {} };
  s.seq++;
}

function finishRiichi(s) {
  const h = s.h;
  const r = h.riichiPending;
  if (!r) return;
  h.riichiPending = null;
  h.riichi[r.p] = r.double ? 2 : 1;
  h.ippatsu[r.p] = true;
  s.scores[r.p] -= 1000;
  s.kyotaku++;
}

const callMade = (h) => { h.ippatsu.fill(false); h.noCalls = false; };

// 誰も鳴かなかった・ロンしなかったとき
function afterClaim(s, from, id, src) {
  const h = s.h;
  h.claim = null;
  finishRiichi(s);
  if (src === 'kakan') { callMade(h); h.kans++; beginTurn(s, from, true); return; }
  if (src === 'nuki') { callMade(h); beginTurn(s, from, true); return; }
  if (liveLeft(h) <= 0) { exhaustiveDraw(s); return; }
  beginTurn(s, (from + 1) % s.n, false);
}

function resolveClaim(s) {
  const h = s.h;
  const { from, id, src, responses } = h.claim;
  for (let i = 1; i < s.n; i++) { // ロンは打った人に近い1人だけ（ダブロンなし）
    const q = (from + i) % s.n;
    if (responses[q]?.a === 'ron') {
      if (src === 'kakan') {
        const mi = h.melds[from].findIndex((x) => x.type === 'kakan' && x.tiles.includes(id));
        h.melds[from][mi] = { ...h.melds[from][mi], type: 'pon', tiles: h.melds[from][mi].tiles.filter((x) => x !== id) };
      }
      if (src === 'nuki') h.nuki[from] = h.nuki[from].filter((x) => x !== id);
      settleWin(s, q, from, winResult(s, q, id, { chankan: src === 'kakan' }));
      return;
    }
  }
  const caller = Object.keys(responses).map(Number).find((q) => ['pon', 'kan'].includes(responses[q].a))
    ?? Object.keys(responses).map(Number).find((q) => responses[q].a === 'chi');
  if (caller === undefined) { afterClaim(s, from, id, src); return; }
  finishRiichi(s);
  const r = responses[caller];
  const k = kindOf(id);
  let uses;
  if (r.a === 'chi') uses = r.c;
  else {
    const mine = h.hands[caller].filter((x) => kindOf(x) === k).sort((a, b) => RED_IDS.has(a) - RED_IDS.has(b));
    uses = mine.slice(0, r.a === 'kan' ? 3 : 2);
  }
  h.hands[caller] = h.hands[caller].filter((x) => !uses.includes(x));
  const river = h.rivers[from];
  river[river.length - 1] = { ...river[river.length - 1], taken: true };
  h.melds[caller].push({ type: r.a === 'kan' ? 'minkan' : r.a, tiles: [...uses, id], called: id, from });
  callMade(h);
  h.furitenTemp[caller] = false;
  h.claim = null;
  if (r.a === 'kan') { h.kans++; beginTurn(s, caller, true); return; }
  h.turn = caller;
  h.phase = 'turn';
  h.drawn = null;
  h.afterKan = false;
  h.kuikae = kuikaeKinds(r.a, k, uses.map(kindOf));
  s.seq++;
}

/* ---------- 局の終わり ---------- */

function settleWin(s, w, from, r) {
  const h = s.h;
  const dealer = dealerOf(s);
  const deltas = Array(s.n).fill(0);
  const tsumo = from === null;
  // 割れ目: 和了った人か払う人が割れ目なら、本場の分を除いた和了の点が2倍
  const pays = (pay, noHonba, q) => (w === h.ware || q === h.ware ? pay + noHonba : pay);
  const plain = {}; // 割れ目で2倍になった人の、2倍にする前の払う点（結果の矢印に出す）
  if (tsumo) {
    const [fd, fo] = E.tsumoPayment(r, w === dealer, s.honba), [bd, bo] = E.tsumoPayment(r, w === dealer, 0);
    for (let q = 0; q < s.n; q++) if (q !== w) { const one = q === dealer ? fd : fo, pay = pays(one, q === dealer ? bd : bo, q); if (pay !== one) plain[q] = one; deltas[q] -= pay; deltas[w] += pay; }
  } else {
    const one = E.ronPayment(r, w === dealer, s.honba, s.n), pay = pays(one, E.ronPayment(r, w === dealer, 0, s.n), from);
    if (pay !== one) plain[from] = one;
    deltas[from] -= pay;
    deltas[w] += pay;
  }
  deltas[w] += s.kyotaku * 1000;
  s.kyotaku = 0;
  const yaku = r.yaku.map((y) => ({ name: E.yakuName(y), han: y.han, yakuman: y.yakuman }));
  // 役満にもドラは乗る（元のアプリの決まり）
  if (r.dora.dora) yaku.push({ name: 'ドラ', han: r.dora.dora });
  if (r.dora.red) yaku.push({ name: '赤ドラ', han: r.dora.red });
  if (r.dora.ura) yaku.push({ name: '裏ドラ', han: r.dora.ura });
  if (r.dora.nuki) yaku.push({ name: '抜きドラ', han: r.dora.nuki });
  finishHand(s, {
    type: tsumo ? 'tsumo' : 'ron', winner: w, from, deltas, yaku, han: r.han, fu: r.fu, limit: E.limitName(r),
    hand: h.hands[w].slice(), melds: h.melds[w].map((m) => m.tiles.slice()), win: tsumo ? h.drawn : h.claim.id,
    ura: r.ura.slice(), points: deltas[w], ...(h.ware !== undefined && (w === h.ware || tsumo || from === h.ware) ? { ware: h.ware, plain } : {}),
  }, w === dealer, w);
}

function exhaustiveDraw(s) {
  const h = s.h;
  finishRiichi(s);
  const tenpai = Array.from({ length: s.n }, (_, p) => waitsOf(s, p).length > 0); // 5枚目だけを待つ形は聴牌にしない
  const k = tenpai.filter(Boolean).length;
  const deltas = Array(s.n).fill(0);
  const pot = s.n === 3 ? 2000 : 3000;
  if (k > 0 && k < s.n) for (let p = 0; p < s.n; p++) deltas[p] = tenpai[p] ? pot / k : -pot / (s.n - k);
  finishHand(s, { type: 'draw', tenpai, deltas, hands: h.hands.map((x, p) => (tenpai[p] ? x.slice() : null)) }, tenpai[dealerOf(s)], null);
}

function finishHand(s, end, renchan, winner) {
  const h = s.h;
  end.deltas.forEach((d, p) => { s.scores[p] += d; });
  const last = s.rules.length === 'south' ? 2 * s.n - 1 : s.rules.length === 'one' ? 0 : s.n - 1;
  const dealer = dealerOf(s);
  let over = s.rules.tobi !== false && s.scores.some((x) => x < 0); // トビ（詳細設定で なし なら、マイナスのまま続ける）
  if (!over && s.kyoku === last && winner === dealer && s.scores[dealer] >= Math.max(...s.scores)) over = true; // アガリやめ
  const next = { kyoku: renchan ? s.kyoku : s.kyoku + 1, honba: end.type === 'draw' || renchan ? s.honba + 1 : 0 };
  if (!over && next.kyoku > last) over = true;
  if (s.rules.length === 'one') over = true; // 1局だけ: 親の連荘・流局の本場でも続けない
  end.over = over;
  end.next = next;
  end.title = handTitle(s);
  h.end = end;
  h.phase = 'end';
  h.claim = null;
  h.acks = [];
  s.seq++;
}

function proceed(s) {
  const end = s.h.end;
  s.handNo++;
  if (end.over) {
    s.over = true;
    // 順位: 持ち点の高い順。同点なら最後の局の親から数えた席順が前の人が上
    const dealer = dealerOf(s);
    s.ranking = [...Array(s.n).keys()].sort((a, b) => s.scores[b] - s.scores[a] || ((a - dealer + s.n) % s.n) - ((b - dealer + s.n) % s.n)); if (s.kyotaku) { s.scores[s.ranking[0]] += s.kyotaku * 1000; s.kyotakuTop = s.kyotaku; s.kyotaku = 0; } // 流局のまま終わって残った供託は1位に渡す（2026-11-19 本人の決定。前は誰にも入らず点の合計が減った。順位は渡す前の点で決める）
    s.seq++;
    return;
  }
  s.kyoku = end.next.kyoku;
  s.honba = end.next.honba;
  startHand(s);
}

const WIND_NAMES = ['東', '南', '西', '北', '－']; // 最後は5人麻雀の5人目（自風なし）
const handTitle = (s) => `${WIND_NAMES[Math.floor(s.kyoku / s.n)]}${(s.kyoku % s.n) + 1}局${s.honba ? ` ${s.honba}本場` : ''}`;

/* ---------- 手を受け付ける ---------- */

function applyMove(s0, m) {
  if (!m || typeof m !== 'object' || s0.over || m.n !== s0.seq) return null;
  const s = clone(s0);
  const h = s.h;
  const p = m.p;
  if (h.phase === 'end') {
    if (m.a === 'next' && p === -1) { proceed(s); return s; }
    if (m.a !== 'ok' || p < 0 || h.acks.includes(p)) return null;
    h.acks.push(p);
    if (h.acks.length === s.n) proceed(s);
    return s;
  }
  if (h.phase === 'claim') {
    const c = h.claim;
    if (m.a === 'timeout' && p === -1) {
      for (const q of Object.keys(c.options)) c.responses[q] ??= { a: 'pass' };
      resolveClaim(s);
      return s;
    }
    const acts = c.options[p];
    if (!acts || c.responses[p]) return null;
    if (m.a === 'chi') {
      if (!acts.includes('chi') || !Array.isArray(m.c) || !chiOptions(s, p, c.id).some(([a, b]) => a === m.c[0] && b === m.c[1])) return null;
    } else if (m.a !== 'pass' && !acts.includes(m.a)) return null;
    c.responses[p] = m.a === 'chi' ? { a: 'chi', c: m.c.slice() } : { a: m.a };
    // ロンが出たら、それより打った人に近い人がロンできる場合だけ待つ。ほかは全員の答えがそろうまで待つ
    const pending = Object.keys(c.options).map(Number).filter((q) => !c.responses[q]);
    const dist = (q) => (q - c.from + s.n) % s.n;
    const ron = Object.keys(c.responses).map(Number).filter((q) => c.responses[q].a === 'ron');
    if (!pending.length || (ron.length && pending.every((q) => !c.options[q].includes('ron') || dist(q) > Math.min(...ron.map(dist))))) resolveClaim(s);
    return s;
  }
  // 手番の手
  const auto = p === -1 && m.a === 'd' && h.riichi[h.turn] && m.t === h.drawn; // リーチ中の自動ツモ切り
  if (p !== h.turn && !auto) return null;
  const me = h.turn;
  if (m.a === 'tsumo') {
    const r = h.drawn !== null ? winResult(s, me, null, { tsumo: true }) : null;
    if (!r) return null;
    settleWin(s, me, null, r);
    return s;
  }
  if (m.a === 'd') {
    if (!canDiscard(s, m.t)) return null;
    if (m.r && !canRiichi(s, m.t)) return null;
    discard(s, m.t, !!m.r);
    return s;
  }
  const o = turnOptions(s);
  if (m.a === 'ankan') {
    if (!o.ankan.includes(m.k)) return null;
    const tiles = h.hands[me].filter((id) => kindOf(id) === m.k);
    h.hands[me] = h.hands[me].filter((id) => kindOf(id) !== m.k);
    h.melds[me].push({ type: 'ankan', tiles, called: null, from: null });
    h.kans++;
    callMade(h);
    h.waits[me] = waitsOf(s, me);
    beginTurn(s, me, true);
    return s;
  }
  if (m.a === 'kakan') {
    if (!o.kakan.includes(m.k)) return null;
    const id = h.hands[me].find((x) => kindOf(x) === m.k);
    h.hands[me] = h.hands[me].filter((x) => x !== id);
    const mi = h.melds[me].findIndex((x) => x.type === 'pon' && kindOf(x.tiles[0]) === m.k);
    h.melds[me][mi] = { ...h.melds[me][mi], type: 'kakan', tiles: [...h.melds[me][mi].tiles, id] };
    h.drawn = null; // 一発を消すのは afterClaim（だれもロンしなかったとき）
    h.waits[me] = waitsOf(s, me);
    openClaim(s, me, id, 'kakan');
    return s;
  }
  if (m.a === 'nuki') {
    if (!o.nuki) return null;
    const id = h.riichi[me] ? h.drawn : h.hands[me].find((x) => kindOf(x) === E.NORTH);
    h.hands[me] = h.hands[me].filter((x) => x !== id);
    h.nuki[me].push(id);
    h.drawn = null; // 一発を消すのは afterClaim（だれもロンしなかったとき）
    h.waits[me] = waitsOf(s, me);
    openClaim(s, me, id, 'nuki');
    return s;
  }
  return null;
}

/* ---------- CPU ---------- */

// テンパイに近づく牌を切る。向聴数が同じなら受け入れ（向聴数が下がる牌の残り枚数）が多いほう、その次に字牌・端の牌から切る。
// テンパイしたら門前ならリーチ。リーチした人がいて自分がまだ遠いときは、その人の捨て牌（安全な牌）を優先して切る。
function cpuTurn(s) {
  const h = s.h;
  const p = h.turn;
  const n = s.seq;
  const o = turnOptions(s);
  if (o.tsumo) return { a: 'tsumo', n };
  if (o.nuki && countsOf(h.hands[p])[E.NORTH] === 1) return { a: 'nuki', n };
  if (h.riichi[p]) return { a: 'd', t: h.drawn, n };
  const fixed = h.melds[p].length;
  // 鳴かれた牌（taken）は副露の牌にも入っているので、河の分は数えない（二重に数えると、残っている牌を無いと見てしまう。2026-11-19 の Codex の点検）
  const visible = countsOf([...h.hands[p], ...h.rivers.flat().filter((x) => !x.taken).map((x) => x.id), ...h.melds.flat().flatMap((m) => m.tiles), doraInd(h, 0)]);
  const choices = [];
  const seen = new Set();
  for (const id of h.hands[p]) {
    const k = kindOf(id);
    if (seen.has(k) || !canDiscard(s, id)) continue;
    seen.add(k);
    const rest = countsOf(h.hands[p].filter((x) => x !== id));
    const sh = E.shanten(rest, fixed);
    let ukeire = 0;
    for (let t = 0; t < E.KINDS; t++) {
      if (s.n === 3 && t >= 1 && t <= 7) continue;
      if (rest[t] >= 4) continue;
      rest[t]++;
      if (E.shanten(rest, fixed) < sh) ukeire += 4 - visible[t];
      rest[t]--;
    }
    const isolated = E.isHonor(k) ? 2 : E.isTerminal(k) ? 1 : 0;
    choices.push({ id: pickDiscardId(h.hands[p], k), k, sh, ukeire, isolated });
  }
  // 降り: 他家がリーチしていて自分が2向聴以上なら、その人の捨て牌を切る
  const threat = [...Array(s.n).keys()].find((q) => q !== p && h.riichi[q]);
  const best = Math.min(...choices.map((c) => c.sh));
  if (threat !== undefined && best >= 2) {
    const safe = choices.filter((c) => h.rivers[threat].some((x) => kindOf(x.id) === c.k));
    if (safe.length) return { a: 'd', t: safe[0].id, n };
  }
  choices.sort((a, b) => a.sh - b.sh || b.ukeire - a.ukeire || b.isolated - a.isolated);
  const pick = choices[0];
  const riichi = o.riichi.includes(pick.k) && pick.sh === 0;
  return { a: 'd', t: pick.id, n, ...(riichi ? { r: true } : {}) };
}
// 同じ種類なら赤でない牌から切る
const pickDiscardId = (hand, k) => pickTile(hand, k);

function cpuClaim(s, p) {
  const h = s.h;
  const c = h.claim;
  const acts = c.options[p];
  if (acts.includes('ron')) return { a: 'ron', n: s.seq };
  const k = kindOf(c.id);
  const yakuhai = E.isDragon(k) || k === roundWind(s) || k === seatWind(s, p) || (s.n === 3 && k === E.NORTH);
  if (acts.includes('pon') && yakuhai) return { a: 'pon', n: s.seq };
  return { a: 'pass', n: s.seq };
}

/* ---------- 画面 ---------- */

const SUIT_CHAR = ['萬', '筒', '索'];
const HONOR_CHAR = ['東', '南', '西', '北', '白', '發', '中'];
function tileEl(id, { small = false, back = false, side = false } = {}) {
  const e = document.createElement('span');
  e.className = 'mj-tile' + (small ? ' small' : '') + (side ? ' side' : '');
  if (back) { e.classList.add('back'); return e; }
  // 牌の絵は img/mj/（FluffyStuff の riichi-mahjong-tiles。CC0）。土台（Front）の上に模様を重ねる
  const k = kindOf(id);
  const face = E.isHonor(k) ? TILE_HONOR[k - E.EAST] : TILE_SUIT[E.suitOf(k)] + E.numberOf(k) + (showRed && RED_IDS.has(id) ? '-Dora' : '');
  // ドラの牌は土台を薄い黄色にして目立たせる（本人の希望。赤ドラは絵が赤いので、表示牌から決まるドラだけ）
  const dora = doraKinds.has(k);
  e.style.backgroundImage = `url(img/mj/${face}.svg), url(img/mj/${dora ? 'Front-Dora' : 'Front'}.svg)`;
  e.setAttribute('role', 'img');
  e.setAttribute('aria-label', tileText(k) + (showRed && RED_IDS.has(id) ? '（赤）' : '') + (dora ? '（ドラ）' : ''));
  return e;
}
let doraKinds = new Set(); // いま描いている局のドラの種類（render の始めに決める）
let showRed = true; // 赤ドラを赤く描くか（render の始めに決める）
const TILE_SUIT = ['Man', 'Pin', 'Sou'];
const TILE_HONOR = ['Ton', 'Nan', 'Shaa', 'Pei', 'Haku', 'Hatsu', 'Chun'];
const sortHand = (ids) => ids.slice().sort((a, b) => kindOf(a) - kindOf(b) || RED_IDS.has(b) - RED_IDS.has(a));
const tileText = (k) => (E.isHonor(k) ? HONOR_CHAR[k - E.EAST] : `${E.numberOf(k)}${SUIT_CHAR[E.suitOf(k)]}`);

let ui = { key: null, sel: null, riichi: false };
let last = null; // 最後に描いた { s, o }（ボタンの中から描き直すときは、作ったときの局面でなくこれを使う）
let keepH = { key: null, h: 0 }; // 1局の間の盤の一番高いところ（render の先頭のコメント）

// 鳴きなし（2026-10-24。28回目の案）: 付けている間は、ポン・チー・カンを聞かずに自分の端末が「見送る」を送る（ロンは今どおり聞く）。
// 付けたかどうかは端末ごとに覚える（初心者マークと同じ。localStorage の bg-mj-nocall）。Node の自動確認からも読まれるので、読み込み時には触らない。
const NOCALL_KEY = 'bg-mj-nocall';
let noCall = null; // null = まだ読んでいない
let autoPassed = null; // 自動で見送った確認（同じ確認に2回送らないため）
function noCallOn() {
  if (noCall === null) { try { noCall = localStorage.getItem(NOCALL_KEY) === '1'; } catch { noCall = false; } }
  return noCall;
}
function setNoCall(on) {
  noCall = on;
  try { localStorage.setItem(NOCALL_KEY, on ? '1' : '0'); } catch { /* 保存できない端末でも、ページを開いている間は効く */ }
}

function meldsEl(h, p, small) {
  const box = document.createElement('div');
  box.className = 'mj-melds';
  for (const m of h.melds[p]) {
    const g = document.createElement('span');
    g.className = 'mj-meld';
    m.tiles.forEach((id, i) => g.append(tileEl(id, { small, back: m.type === 'ankan' && (i === 0 || i === 3), side: id === m.called })));
    box.append(g);
  }
  if (h.nuki[p].length) {
    const g = document.createElement('span');
    g.className = 'mj-meld';
    h.nuki[p].forEach((id) => g.append(tileEl(id, { small })));
    box.append(g);
  }
  return box;
}

// 河。実際の卓と同じく6枚ごとに折り返し、自分の方へ段を重ねる
// tg（詳細設定「ツモ切りの表示」）なら、ツモ切りの牌を少し暗く描く
function riverEl(h, p, tg) {
  const box = document.createElement('div');
  box.className = 'mj-river';
  let row = null;
  h.rivers[p].forEach((x, i) => {
    if (i % 6 === 0) { row = document.createElement('div'); row.className = 'mj-river-row'; box.append(row); }
    const t = tileEl(x.id, { side: x.riichi });
    // 捨て牌が河へ滑る（2026-11-09。main.js の flyPlay）: 自分の牌は手牌の同じ鍵の牌から、ほかの人の牌はその人の伏せた手牌から飛んでくる
    Object.assign(t.dataset, { fly: `mj:${x.id}`, flyFrom: `mjh:${p}` });
    if (x.riichi) t.dataset.flyBase = 'rotate(-90deg)'; // リーチの横向きの牌（style.css の .mj-tile.side）
    if (x.taken) t.classList.add('taken');
    if (tg && x.tsumogiri) { t.classList.add('tg'); t.title = 'ツモ切り'; }
    row.append(t);
  });
  if (h.claim && h.claim.from === p && h.claim.src === 'discard') row?.lastChild?.classList.add('latest');
  return box;
}

// 割れ目をサイコロで決めて見せる（ファイルの先頭）。描き直しのたびに卓は作り直されるので、時刻から今の形を決めて塗る
const DICE_ROLL = 700, DICE_REST = 750, FIRST_WAIT = 2200; // 転がる長さ・止まった席を見せる長さ・対局の1局目に CPU が足して待つ長さ（始まりの顔合わせの分）
const diceStep = (h) => Math.min(160, 1100 / (h.dice[0] + h.dice[1])); // 席を1つ数える長さ
export const diceMs = (h) => (h.dice ? DICE_ROLL + diceStep(h) * (h.dice[0] + h.dice[1]) + DICE_REST : 0);
const freshHand = (h) => h.phase === 'turn' && h.discards.every((v) => v === 0) && h.noCalls;
let dice = { key: null, at: 0, off: true };
function diceOn(s) {
  if (s.h.ware === undefined) return false;
  const key = `${s.seed}:${s.handNo}`;
  if (dice.key !== key) {
    const d = dice = { key, at: Math.max(Date.now(), introClock.until), wait: introClock.until, off: !freshHand(s.h) || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) };
    if (!d.off) {
      const skip = () => { if (!d.off && Date.now() < d.at) return; /* まだ見えていない（顔合わせを飛ばした押し） */ d.off = true; document.removeEventListener('pointerdown', skip, true); };
      document.addEventListener('pointerdown', skip, true);
      const tick = () => {
        if (introClock.until > d.at) d.at = d.wait = introClock.until; // 始まりの顔合わせが消えてから振る
        else if (d.wait > Date.now() && introClock.until < d.wait) d.at = d.wait = Date.now(); // 顔合わせを押して飛ばしたら、すぐ振る
        const root = document.querySelector('.board.mj'), el = Date.now() - d.at;
        if (dice !== d || !root) d.off = true;
        if (el >= diceMs(s.h)) d.off = true;
        if (el >= 0 && !d.off && !d.rung) { d.rung = true; play('dice'); }
        if (root) paintDice(root, s, d, el);
        if (d.off) skip(); else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }
  if (!freshHand(s.h)) dice.off = true; // だれかが切った
  return !dice.off;
}
function paintDice(root, s, d, el) {
  root.classList.toggle('rolling', !d.off);
  const box = root.querySelector('.mj-dice');
  if (!box) return;
  if (d.off) { root.querySelectorAll('.mj-dice, .mj-lit').forEach((x) => x.remove()); return; }
  const h = s.h, sum = h.dice[0] + h.dice[1], n = Math.min(sum, Math.floor((el - DICE_ROLL) / diceStep(h)) + 1), done = el >= DICE_ROLL + diceStep(h) * sum;
  box.style.visibility = el < 0 || done ? 'hidden' : '';
  box.querySelectorAll('.mj-die').forEach((x, i) => { x.style.transform = el < DICE_ROLL ? `rotate(${Math.round(Math.max(0, el) * 0.9 + i * 70)}deg)` : ''; });
  box.lastChild.textContent = n > 0 ? n : '';
  const at = done ? h.ware : n > 0 ? (dealerOf(s) + n - 1) % s.n : -1;
  root.querySelectorAll('.mj-lit').forEach((x) => { x.classList.toggle('on', Number(x.dataset.p) === at); x.classList.toggle('set', done && Number(x.dataset.p) === at); });
}
function diceEl(h) {
  const box = document.createElement('div');
  box.className = 'mj-dice';
  box.setAttribute('aria-hidden', 'true'); // だれが割れ目かは、上の場の情報に字で出ている
  const PIPS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
  for (const v of h.dice) {
    const d = document.createElement('div');
    d.className = 'mj-die' + (v === 1 ? ' one' : '');
    for (let i = 0; i < 9; i++) { const c = document.createElement('i'); if (PIPS[v - 1].includes(i)) c.className = 'o'; d.append(c); }
    box.append(d);
  }
  box.append(document.createElement('b'));
  box.style.visibility = 'hidden'; // 出すのは paintDice
  return box;
}

// 卓。真ん中に場の情報と各人の風・点数、そのまわりに4人の河、いちばん外に手牌（自分以外は裏向き）と副露。
// 各人の席は「自分の席（下）」と同じ形に作り、正方形ごと回して置く（下家は右・対面は上・上家は左）。
// 自分の手牌は卓の下に大きく出すので、卓の中の自分の席には副露だけを置く
function tableEl(s, o, me, watching) {
  const h = s.h;
  const table = document.createElement('div');
  table.className = 'mj-table' + (s.n === 5 ? ' five' : '');
  const rolls = diceOn(s);
  const turns = s.n === 3 ? [0, -90, 90] : s.n === 5 ? [0, -72, -144, 144, 72] : [0, -90, 180, 90];
  const center = document.createElement('div');
  center.className = 'mj-center';
  center.dataset.flySrc = 'wall'; // ツモった牌が飛んでくる所（2026-11-09）
  const mid = document.createElement('div');
  mid.className = 'mj-center-mid';
  mid.innerHTML = `<b></b><span></span>`;
  mid.firstChild.textContent = handTitle(s);
  mid.lastChild.textContent = `残り${Math.max(0, liveLeft(h))}${s.kyotaku ? `・供託${s.kyotaku}` : ''}`;
  center.append(mid);
  for (let i = 0; i < s.n; i++) {
    const p = (me + i) % s.n;
    const seat = document.createElement('div');
    seat.className = 'mj-zone' + (i === 0 ? ' mine' : '');
    seat.style.transform = `rotate(${turns[i]}deg)`;
    seat.dataset.flyRot = turns[i]; // 席ごと回してあるので、牌を滑らせる向きを直す（main.js の flyAnim）
    seat.append(riverEl(h, p, s.rules.tsumogiri));
    const edge = document.createElement('div');
    edge.className = 'mj-edge';
    const name = document.createElement('span');
    name.className = 'mj-name';
    // CPU の名前には 🤖 が付くので「（CPU）」は部屋を出た人の席を CPU が代わりに打つときだけ（2026-11-17 見た目の点検。名札の幅に収まらず「（CP…」と切れていた）
    name.textContent = (i === 0 && !watching ? 'あなた' : o.names[p]) + (o.cpu[p] && o.sub?.[p] ? '（CPU）' : '') + (o.away[p] ? '（応答なし）' : '');
    if (i > 0 || watching) {
      const hidden = document.createElement('span');
      hidden.className = 'mj-hidden';
      hidden.dataset.flySrc = `mjh:${p}`; // この人の捨て牌が飛び立つ所（2026-11-09）
      const drew = h.turn === p && h.drawn !== null && h.hands[p].includes(h.drawn);
      h.hands[p].forEach((_, j) => {
        const t = tileEl(0, { back: true });
        if (drew && j === h.hands[p].length - 1) t.classList.add('drawn');
        hidden.append(t);
      });
      edge.append(hidden);
    }
    edge.append(meldsEl(h, p, false));
    seat.append(edge);
    if (rolls) {
      const lit = document.createElement('div');
      lit.className = 'mj-lit';
      lit.dataset.p = p;
      lit.innerHTML = `<b style="rotate: ${-turns[i]}deg">割</b>`;
      seat.append(lit);
    }
    table.append(seat);
    // 名前は回さずに、その人に近い卓の角へ（逆さや縦の文字にしない）
    // 5人は 右下・右上・左上・左下 の角へ順に。観戦で自分の席の名前も左下に出すときは、左の人を少し上へずらす
    const tag = s.n === 5 ? ['bl', 'br', 'tr', 'tl', watching ? 'bl2' : 'bl'][i] : ['bl', 'br', 'tr', 'tl'][[0, -90, 180, 90].indexOf(turns[i])];
    name.classList.add('mj-tag', tag);
    if (h.phase === 'turn' && h.turn === p) name.classList.add('active');
    if (i > 0 || watching) table.append(name);

    // 真ん中の、その人の側の風と点数（その人の方へ向ける）
    const side = document.createElement('div');
    side.className = 'mj-side' + (h.phase === 'turn' && h.turn === p ? ' active' : '');
    side.style.transform = `rotate(${turns[i]}deg)`;
    const wind = WIND_NAMES[(p - dealerOf(s) + s.n) % s.n];
    side.innerHTML = `<span class="mj-wind${p === dealerOf(s) ? ' dealer' : ''}">${wind}</span><span class="mj-score" data-roll="mj${p}" data-v="${s.scores[p]}" data-comma="">${s.scores[p].toLocaleString()}</span>`
      + (h.ware === p ? '<span class="mj-ware" title="割れ目（この局は、受け取る点も払う点も2倍）">割</span>' : '')
      + (h.riichi[p] ? '<span class="mj-stick" title="リーチ"></span>' : '');
    center.append(side);
  }
  table.append(center);
  if (rolls) table.append(diceEl(h));
  return table;
}

// 待ち牌の表示（詳細設定）。手牌の上の段（ツモった牌を出す所。いつも空けてある）の左側に重ねて置くので、
// 出たり消えたりしても盤の高さは変わらない（keepH を壊さない）。style.css は使わず、ここで見た目を付ける
function waitsEl(v) {
  const box = document.createElement('div');
  box.className = 'mj-waits';
  Object.assign(box.style, {
    position: 'absolute', left: '0', right: 'calc(var(--hw) + 8px)', bottom: 'calc(100% + 12px)', width: 'auto', minWidth: '0',
    display: 'flex', alignItems: 'center', gap: '2px', overflow: 'hidden', whiteSpace: 'nowrap', pointerEvents: 'none',
    fontSize: 'clamp(11px, calc(var(--hw) * .4), 15px)', color: 'var(--muted)', transition: 'none',
  });
  const label = document.createElement('span');
  label.textContent = v.after ? '切ると待ち:' : '待ち:';
  label.style.cssText = 'flex: none; margin-right: 2px;';
  box.append(label);
  for (const k of v.kinds) {
    const t = tileEl(k * 4 + 1); // 赤でない牌の番号で描く
    t.style.cssText += 'width: min(calc(var(--hw) * .72), 30px); flex: 0 1 auto; min-width: 0;';
    box.append(t);
  }
  if (v.furiten) {
    const f = document.createElement('span');
    f.textContent = 'フリテン';
    f.title = '自分の捨て牌に待ちの牌がある・見送った などで、ロンでは和了れません（ツモはできます）';
    f.style.cssText = 'flex: none; margin-left: 4px; padding: 0 4px; border: 1px solid var(--red-ink, #c62d1f); border-radius: 4px; color: var(--red-ink, #c62d1f); font-weight: 700;';
    box.append(f);
  }
  return box;
}

// テンパイまであと何枚（詳細設定。2026-10-07 の18回目の案）。向聴数を言い換えて出す（見せるだけ。局面は変えない）。
// 13枚の形はいまの手、14枚の形（自分の番で切る前）は、選んだ牌があればそれを切ったとき、無ければ一番良く切ったとき
// （14枚のまま向聴数を数えると、一番良い牌を切ったときの数になる）。戻り値は { n: 向聴数（-1 = 和了りの形）, after: 選んだ牌を切ったときか }
function shantenView(s, p, sel = null) {
  const h = s.h;
  const hand = h.hands[p];
  const fixed = h.melds[p].length;
  const cut = (id) => hand.filter((x) => x !== id);
  // 待ちの牌を自分で4枚とも使っている形は聴牌と数えない（リーチ・流局と同じ waitsIn で見る）
  const real = (hd) => waitsIn(s, hd, h.melds[p]).length > 0;
  const full = hand.length % 3 === 2;
  if (full && sel !== null && hand.includes(sel)) {
    const n = E.shanten(countsOf(cut(sel)), fixed);
    return { n: n === 0 && !real(cut(sel)) ? 1 : n, after: true };
  }
  const n = E.shanten(countsOf(hand), fixed);
  if (n !== 0) return { n, after: false };
  // 14枚で選ぶ前は、どれかを切って聴牌になるときだけ 0（同じ種類の牌は1回だけ見る）
  const ok = full ? hand.some((id, i) => hand.findIndex((x) => kindOf(x) === kindOf(id)) === i && real(cut(id))) : real(hand);
  return { n: ok ? 0 : 1, after: false };
}

// 待ち牌の表示と同じ所（手牌の上の段の左側）に出す。待ち牌の表示があって聴牌しているときは、そちらを出す
function shantenEl(v) {
  const box = document.createElement('div');
  box.className = 'mj-shanten';
  Object.assign(box.style, {
    position: 'absolute', left: '0', right: 'calc(var(--hw) + 8px)', bottom: 'calc(100% + 12px)', width: 'auto', minWidth: '0',
    overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', pointerEvents: 'none',
    fontSize: 'clamp(11px, calc(var(--hw) * .4), 15px)', color: 'var(--muted)', transition: 'none',
  });
  const head = v.after ? '切ると ' : '';
  if (v.n < 0) box.textContent = '和了りの形';
  else if (v.n === 0) box.textContent = head + 'テンパイ';
  else box.textContent = `${head}テンパイまで あと${v.n}枚`;
  if (v.n <= 0) Object.assign(box.style, { color: 'var(--up-ink, #1f7a3a)', fontWeight: '700' });
  return box;
}

/* ---------- 役の早見表（2026-10-07） ---------- */

// このゲームで和了れる役。翻数の少ない順で、役満は最後。names は mahjong-engine.js の YAKU_NAMES の名前
// （エンジンは変えないので、表をエンジンに合わせる。tools/test-mahjong.mjs が、エンジンで実際に数えた翻数と食い違わないかを見る）。
// han = 鳴かないときの翻、yakuman = 役満の何倍か、open = 鳴いたときの翻（0 は鳴くと付かない。無ければ鳴いても同じ）、
// double = 2倍役満になるとき、sanma = 3人麻雀だけの役
const YAKU_GUIDE = [
  { names: ['立直'], label: '立直', yomi: 'リーチ', han: 1, open: 0, desc: '鳴かずに聴牌して宣言する' },
  { names: ['一発'], label: '一発', yomi: 'イッパツ', han: 1, open: 0, desc: 'リーチから1巡のうちに和了る' },
  { names: ['門前清自摸和'], label: '門前清自摸和', yomi: 'メンゼンツモ', han: 1, open: 0, desc: '鳴かずにツモで和了る' },
  { names: ['平和'], label: '平和', yomi: 'ピンフ', han: 1, open: 0, desc: '順子だけ・役牌でない雀頭・両面待ち' },
  { names: ['断幺九'], label: '断幺九', yomi: 'タンヤオ', han: 1, desc: '2〜8の牌だけで作る' },
  { names: ['一盃口'], label: '一盃口', yomi: 'イーペーコー', han: 1, open: 0, desc: '同じ順子を2つ' },
  { names: ['役牌 白', '役牌 發', '役牌 中'], label: '役牌 白・發・中', yomi: 'ヤクハイ', han: 1, desc: '白・發・中を3枚（1種類ごとに1翻）' },
  { names: ['役牌 場風'], label: '役牌 場風', yomi: 'バカゼ', han: 1, desc: '場の風（東場なら東）を3枚' },
  { names: ['役牌 自風'], label: '役牌 自風', yomi: 'ジカゼ', han: 1, desc: '自分の風の牌を3枚' },
  { names: ['役牌 北'], label: '役牌 北', yomi: 'ペー', han: 1, sanma: true, desc: '北を3枚（3人麻雀だけ）' },
  { names: ['嶺上開花'], label: '嶺上開花', yomi: 'リンシャンカイホウ', han: 1, desc: 'カンして引いた牌でツモ' },
  { names: ['槍槓'], label: '槍槓', yomi: 'チャンカン', han: 1, desc: 'ほかの人の加槓の牌でロン' },
  { names: ['海底摸月'], label: '海底摸月', yomi: 'ハイテイ', han: 1, desc: '山の最後の牌でツモ' },
  { names: ['河底撈魚'], label: '河底撈魚', yomi: 'ホウテイ', han: 1, desc: '最後の捨て牌でロン' },
  { names: ['ダブル立直'], label: 'ダブル立直', yomi: 'ダブルリーチ', han: 2, open: 0, desc: '最初の捨て牌でリーチ（鳴きの前）' },
  { names: ['七対子'], label: '七対子', yomi: 'チートイツ', han: 2, open: 0, desc: '違う対子（同じ牌2枚）を7組' },
  { names: ['対々和'], label: '対々和', yomi: 'トイトイ', han: 2, desc: '刻子（同じ牌3枚）を4つ' },
  { names: ['三暗刻'], label: '三暗刻', yomi: 'サンアンコー', han: 2, desc: '鳴かずに作った刻子が3つ' },
  { names: ['三色同刻'], label: '三色同刻', yomi: 'サンショクドウコー', han: 2, desc: '萬・筒・索で同じ数の刻子' },
  { names: ['三色同順'], label: '三色同順', yomi: 'サンショク', han: 2, open: 1, desc: '萬・筒・索で同じ数の順子' },
  { names: ['一気通貫'], label: '一気通貫', yomi: 'イッツー', han: 2, open: 1, desc: '同じ色で123・456・789' },
  { names: ['混全帯幺九'], label: '混全帯幺九', yomi: 'チャンタ', han: 2, open: 1, desc: 'どの組と雀頭にも1・9か字牌' },
  { names: ['三槓子'], label: '三槓子', yomi: 'サンカンツ', han: 2, desc: 'カンを3回する' },
  { names: ['小三元'], label: '小三元', yomi: 'ショウサンゲン', han: 2, desc: '白發中の2つが刻子、1つが雀頭' },
  { names: ['混老頭'], label: '混老頭', yomi: 'ホンロウトウ', han: 2, desc: '1・9と字牌だけで作る' },
  { names: ['二盃口'], label: '二盃口', yomi: 'リャンペーコー', han: 3, open: 0, desc: '一盃口を2つ' },
  { names: ['純全帯幺九'], label: '純全帯幺九', yomi: 'ジュンチャン', han: 3, open: 2, desc: 'どの組と雀頭にも1か9（字牌なし）' },
  { names: ['混一色'], label: '混一色', yomi: 'ホンイツ', han: 3, open: 2, desc: '1つの色と字牌だけ' },
  { names: ['清一色'], label: '清一色', yomi: 'チンイツ', han: 6, open: 5, desc: '1つの色だけ（字牌なし）' },
  { names: ['国士無双'], label: '国士無双', yomi: 'コクシムソウ', yakuman: 1, open: 0, double: '13面待ちは2倍', desc: '1・9・字牌13種を1枚ずつ＋1枚' },
  { names: ['四暗刻'], label: '四暗刻', yomi: 'スーアンコー', yakuman: 1, open: 0, double: '単騎待ちは2倍', desc: '鳴かずに作った刻子が4つ' },
  { names: ['大三元'], label: '大三元', yomi: 'ダイサンゲン', yakuman: 1, desc: '白・發・中を全部刻子' },
  { names: ['字一色'], label: '字一色', yomi: 'ツーイーソー', yakuman: 1, desc: '字牌だけで作る' },
  { names: ['小四喜'], label: '小四喜', yomi: 'ショウスーシー', yakuman: 1, desc: '風の牌の3つが刻子、1つが雀頭' },
  { names: ['大四喜'], label: '大四喜', yomi: 'ダイスーシー', yakuman: 2, desc: '風の牌4つとも刻子' },
  { names: ['緑一色'], label: '緑一色', yomi: 'リューイーソー', yakuman: 1, desc: '2・3・4・6・8索と發だけ' },
  { names: ['清老頭'], label: '清老頭', yomi: 'チンロウトウ', yakuman: 1, desc: '1と9の牌だけで作る' },
  { names: ['九蓮宝燈'], label: '九蓮宝燈', yomi: 'チューレンポウトウ', yakuman: 1, open: 0, double: '9面待ちは2倍', desc: '1色で1112345678999＋1枚' },
  { names: ['四槓子'], label: '四槓子', yomi: 'スーカンツ', yakuman: 1, desc: 'カンを4回する' },
  { names: ['天和'], label: '天和', yomi: 'テンホー', yakuman: 1, desc: '親が配られた14枚で和了る' },
  { names: ['地和'], label: '地和', yomi: 'チーホー', yakuman: 1, desc: '子が最初のツモで和了る（鳴きの前）' },
  { names: ['人和'], label: '人和', yomi: 'レンホー', yakuman: 1, desc: '子が最初のツモの前にロン' },
];

// その対局の表（人数と喰いタンで少し変わる）。見せるだけ
function yakuGuide({ n = 4, kuitan = true } = {}) {
  return YAKU_GUIDE.filter((r) => !r.sanma || n === 3).map((r) => {
    if (r.names[0] === '断幺九' && !kuitan) return { ...r, open: 0 };
    if (r.names[0] === '役牌 自風' && n === 5) return { ...r, desc: r.desc + '（5人目には無い）' };
    return r;
  });
}
const guideHan = (r) => (r.yakuman ? (r.yakuman > 1 ? `${r.yakuman}倍役満` : '役満') : `${r.han}翻`);
const guideOpen = (r) => (r.open === 0 ? '鳴くと付かない' : r.open ? `鳴くと${r.open}翻` : '');

// 開いているかと、一覧のスクロールの位置（この端末だけで覚える。描き直しても開いたまま・同じ所を見たまま）
const yakuView = { open: false, top: 0 };

// 「📖 役」で開く一覧。場の情報の段（.mj-info）の下に、盤の上へ重ねて出す（中身の流れに入れないので盤の高さは変わらず、keepH を壊さない）。
// style.css は使わず、ここで見た目を付ける
function yakuPanel(s, close) {
  const box = document.createElement('div');
  box.className = 'mj-yaku-guide';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', '役の早見表');
  Object.assign(box.style, {
    position: 'absolute', top: 'calc(100% + 4px)', left: '0', right: '0', zIndex: '30', maxHeight: 'min(70vh, 520px)', overflowY: 'auto',
    overscrollBehavior: 'contain', background: 'var(--panel)', color: 'var(--ink)', border: '1.5px solid var(--line)', borderRadius: '12px',
    boxShadow: '0 6px 20px rgba(0, 0, 0, .18)', padding: '8px 10px 10px', fontSize: '.85rem', lineHeight: '1.45', textAlign: 'left',
  });
  const head = document.createElement('div');
  head.style.cssText = 'display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px;';
  const title = document.createElement('b');
  title.textContent = '役の早見表';
  title.style.fontSize = '.95rem';
  const shut = button('閉じる', 'ghost', close);
  shut.style.cssText = 'padding: 4px 10px; font-size: .85rem;';
  head.append(title, shut);
  box.append(head);
  const note = document.createElement('p');
  note.style.cssText = 'margin: 0 0 6px; color: var(--muted); font-size: .78rem;';
  note.textContent = `役が1つ以上ないと和了れません。ドラ・赤ドラ・裏ドラ${s.n === 3 ? '・抜いた北' : ''}は役ではなく、役があるときに1枚につき1翻増えます。`
    + '「鳴く」はポン・チー・明槓（暗槓は入りません）。';
  box.append(note);
  const list = document.createElement('ul');
  list.style.cssText = 'list-style: none; margin: 0; padding: 0;';
  let lastYakuman = false;
  for (const r of yakuGuide({ n: s.n, kuitan: s.rules.kuitan !== false })) {
    if (!!r.yakuman !== lastYakuman) {
      lastYakuman = true;
      const sep = document.createElement('li');
      sep.textContent = '役満（13翻。2倍役満は26翻）';
      sep.style.cssText = 'margin-top: 8px; padding: 2px 4px; font-weight: 700; color: var(--accent); border-bottom: 1.5px solid var(--accent);';
      list.append(sep);
    }
    const li = document.createElement('li');
    li.style.cssText = 'display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 8px; align-items: start; padding: 4px; border-bottom: 1px dashed var(--line);';
    const left = document.createElement('div');
    left.style.minWidth = '0';
    const name = document.createElement('b');
    name.textContent = r.label;
    const yomi = document.createElement('span');
    yomi.textContent = `（${r.yomi}）`;
    yomi.style.cssText = 'color: var(--muted); font-size: .78rem;';
    const desc = document.createElement('div');
    desc.textContent = r.desc + (r.double ? `。${r.double}` : '');
    desc.style.cssText = 'color: var(--muted); font-size: .78rem;';
    left.append(name, yomi, desc);
    const right = document.createElement('div');
    right.style.cssText = 'text-align: right; white-space: nowrap;';
    const han = document.createElement('b');
    han.textContent = guideHan(r);
    right.append(han);
    const open = guideOpen(r);
    if (open) {
      const o = document.createElement('div');
      o.textContent = open;
      o.style.cssText = `font-size: .72rem; color: ${r.open === 0 ? 'var(--red-ink, #c62d1f)' : 'var(--muted)'};`;
      right.append(o);
    }
    li.append(left, right);
    list.append(li);
  }
  box.append(list);
  box.addEventListener('scroll', () => { yakuView.top = box.scrollTop; }, { passive: true });
  // 描き直しで作り直しても、見ていた所に戻す（作り終えてから。描き直しの途中で長さを読まないため）
  queueMicrotask(() => { if (box.isConnected) box.scrollTop = yakuView.top; });
  return box;
}

function button(text, cls, fn) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn ' + cls;
  b.textContent = text;
  tapUp(b, fn); // 押している間にほかの人の返事が届くと作り直される
  return b;
}

// 和了を一つずつ見せる（2026-11-06 の UI・演出・アニメーションの案。本人が決めたことは mahjong.md の「演出」）:
// 局の結果で、「ロン！」「ツモ！」の大きな字（game.cutin → main.js の cutInFx）のあと、題・牌・裏ドラ・役（1つずつ）・点（くるくる増える）・
// 満貫などの判子（傾けない。決着の判子と同じ）・点の動きの順に出す。「次の局へ」のボタンは最初から出しておく（待たせない）。
// 結果の欄は描き直しのたびに作り直されるので、出し始めた時刻（reveal.start）からの経過で、部品ごとの動きを途中から続ける（負の animation-delay）。
// どこかを押すと最後まで飛ばす。新しく届いた手で局が終わったときだけ動かす（読み込み直し・あとから見た人には全部出ている形）。動きを減らす設定の端末では動かさない
const REVEAL_LEAD = 950; // 大きな字が出ている間は待つ
let reveal = { key: null, start: -Infinity };
function revealAt(s, o) {
  const key = `${s.seed}:${s.handNo - (s.over ? 1 : 0)}`; // 対局の終わり（proceed）でも局の番号が進むので、最終結果の画面で見終わった和了をもう一度出さないよう戻す
  if (reveal.key !== key) {
    const go = !!o.fresh && s.h.end.type !== 'draw' && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    reveal = { key, start: go ? Date.now() : -Infinity };
    if (go) {
      const skip = () => {
        document.removeEventListener('pointerdown', skip, true);
        if (reveal.key !== key) return;
        reveal.start = -Infinity;
        for (const x of document.querySelectorAll('.mj-end [data-at]')) { x.style.animation = 'none'; delete x.dataset.at; }
        for (const x of document.querySelectorAll('.mj-end .mj-pts')) x.textContent = x.dataset.v;
      };
      document.addEventListener('pointerdown', skip, true);
      setTimeout(() => document.removeEventListener('pointerdown', skip, true), 10000);
    }
  }
  return Date.now() - reveal.start; // 出し始めてからの ms（Infinity なら全部出ている）
}
const RV_MS = { rise: 300, pop: 220, slide: 300, stamp: 380 };
// 部品 x を start ms（出し始めから）に、動き kind で出す。t は今の経過。もう出終わっていれば何もしない
function revealPart(x, kind, start, t) {
  if (t >= start + RV_MS[kind]) return;
  x.dataset.at = '1';
  x.style.animation = `rv-${kind} ${RV_MS[kind]}ms cubic-bezier(.2, .8, .3, 1) ${Math.round(start - t)}ms both`;
}

function endPanel(s, o, me) {
  const h = s.h;
  const e = h.end;
  const box = document.createElement('div');
  box.className = 'mj-end';
  const name = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
  const t = e.type === 'draw' ? Infinity : revealAt(s, o);
  const title = document.createElement('h3');
  if (e.type === 'draw') title.textContent = `${e.title} 流局`;
  else title.textContent = `${e.title} ${name(e.winner)}の${e.type === 'tsumo' ? 'ツモ' : 'ロン'}和了`;
  box.append(title);
  let next = REVEAL_LEAD; // 次の部品を出す時刻
  revealPart(title, 'rise', next, t);
  if (e.type !== 'draw') {
    const hand = document.createElement('div');
    hand.className = 'mj-end-hand';
    sortHand(e.hand.filter((id) => !(e.type === 'tsumo' && id === e.win))).forEach((id) => hand.append(tileEl(id, { small: true })));
    const w = tileEl(e.win, { small: true });
    w.classList.add('win');
    hand.append(w);
    for (const m of e.melds) { const g = document.createElement('span'); g.className = 'mj-meld'; m.forEach((id) => g.append(tileEl(id, { small: true }))); hand.append(g); }
    box.append(hand);
    next += 100;
    for (const x of hand.children) { revealPart(x, 'pop', next, t); next += 35; }
    next += 200;
    if (e.ura.length) {
      const u = document.createElement('div');
      u.className = 'mj-end-ura';
      u.append('裏ドラ表示 ');
      e.ura.forEach((id) => u.append(tileEl(id, { small: true })));
      box.append(u);
      revealPart(u, 'rise', next, t);
      next += 300;
    }
    const ul = document.createElement('ul');
    ul.className = 'mj-yaku';
    for (const y of e.yaku) {
      const li = document.createElement('li');
      li.innerHTML = `<span>${y.name}</span><span>${y.yakuman ? (y.yakuman > 1 ? `${y.yakuman}倍役満` : '役満') : `${y.han}翻`}</span>`;
      ul.append(li);
      revealPart(li, 'slide', next, t);
      next += 380;
    }
    box.append(ul);
    const sum = document.createElement('p');
    sum.className = 'mj-sum';
    const line = document.createElement('span');
    line.textContent = `${e.fu ? `${e.fu}符 ` : ''}${e.han}翻　`;
    const pts = document.createElement('b');
    pts.className = 'mj-pts';
    pts.dataset.v = e.points.toLocaleString();
    pts.textContent = pts.dataset.v;
    line.append(pts, '点');
    sum.append(line);
    box.append(sum);
    revealPart(sum, 'rise', next, t);
    countUp(pts, e.points, next, t);
    next += 800;
    if (e.limit) {
      const lim = document.createElement('span');
      lim.className = 'mj-limit';
      lim.textContent = e.limit;
      sum.append(lim);
      revealPart(lim, 'stamp', next, t);
      next += 350;
    }
  } else {
    const p = document.createElement('p');
    const ten = e.tenpai.map((t, i) => (t ? name(i) : null)).filter(Boolean);
    p.textContent = ten.length ? `聴牌: ${ten.join('、')}` : '全員ノーテン';
    box.append(p);
  }
  if (e.type !== 'draw') {
    box.append(flowPanel(s, e, me, name, next, t));
    next += 1300 + (e.ware !== undefined ? WARE_MS : 0);
  } else {
    const table = document.createElement('ul');
    table.className = 'mj-deltas';
    revealPart(table, 'rise', next, t);
    for (let p = 0; p < s.n; p++) {
      const li = document.createElement('li');
      const d = e.deltas[p];
      li.innerHTML = `<span></span><span class="${d > 0 ? 'plus' : d < 0 ? 'minus' : ''}">${d > 0 ? '+' : ''}${d.toLocaleString()}</span><span>${s.scores[p].toLocaleString()}</span>`;
      li.firstChild.textContent = name(p);
      table.append(li);
    }
    box.append(table);
  }
  if (e.over) {
    box.insertAdjacentHTML('beforeend', '<p class="mj-note">これで対局は終わりです</p>');
    revealPart(box.lastChild, 'rise', next, t);
  }
  if (me >= 0 && o.canMove && !h.acks.includes(me)) {
    box.append(button(e.over ? '最終結果へ' : '次の局へ', 'primary', () => o.onMove({ a: 'ok', n: s.seq })));
  } else if (me >= 0) {
    box.insertAdjacentHTML('beforeend', '<p class="mj-note">ほかの人を待っています…（30秒で自動で進みます）</p>');
  }
  return box;
}

// 点の受け渡しを矢印で（2026-11-19 の UI・UX の10回目。本人が決めたことは mahjong.md）: 和了の局の結果で、点の増減の表の代わりに小さな卓を描き、
// 席（自分が下。観戦の人は席0が下）に名前・増減・新しい点を置いて、払った人から和了した人へ金の矢印を伸ばし、点を回して変える（表と同じ中身なので表は出さない。Claude の判断）。
// 矢印は払った分（ロンは放銃した人1本、ツモはほかの全員）。供託（リーチ棒）は和了した人の増減に入るだけで矢印にしない。流局は今までどおり表（だれがだれに払うかが決まらないため）。
// 時刻の決め方は和了を一つずつ見せるのと同じ（start ms から。描き直しで途中から続け、押せば飛ばす）
const FLOW_W = 100, FLOW_H = 64;
const FLOW_TOP = 15; // 上の席の真ん中をこれより上に置かない（増減の点が卓のふちに重なっていた。2026-12-29）
const WARE_MS = 700; // 「×2」を押して点を2倍に替える分、増減を待たせる長さ
// 矢印の形と、点の字・「×2」の置き場所（2026-12-31。決め打ちの場所では、4人・5人で払った点や席の札に重なっていた）
//   矢印: 席と席を結ぶ線の 24〜72%。席の札や、その上の増減の点に触れるときは、線にそってずらし、足りなければ縮める。ふくらみはいつも上へ（下へふくらませると、下の席の増減の点に触れる）。
//         4人・5人の斜めの隣どうしは間が狭いので、卓の外側の角を回す（真ん中寄りの席の横と、外の席の増減の点の上か札の下をつなぐ）。
//   点の字: いつもの所（矢印のふくらみの外）で重ならなければそのまま。重なるときは、線の上か線のすぐ横から選ぶ（線から離すと、どの矢印の点か分からなくなる）。
//   「×2」: 点の字のすぐ横・上下・斜めの8か所（名前が長くて場所が無いときは12か所）から、点の字と一緒に選ぶ。
//   よける物: 席の札・増減の点・「割」・矢じり・ほかの字と「×2」（0.5 あける。くっつくと、よその「×2」に見える）。ほかの矢印の線にはいちばん強く触れさせない（触れると、その矢印の点に見える）。
//   短い矢印から決めて2回まわす（あとから決まった字を、先に決めた字がよけ直すため）。大きさは測らず目安の四角で見る（描き直しの途中で測ると画面が跳ぶ）。同じ局面なら同じ場所になる。
//   重みは、3〜5人・勝った席・ツモとロン・点の大きさの全部の組で数えて決めた（tools/probes/review1231-mahjong-logic.mjs）
const X2_R = 4; // 「×2」の丸の半径
const lap = (a, b) => Math.max(0, a[2] + b[2] - Math.abs(a[0] - b[0])) * Math.max(0, a[3] + b[3] - Math.abs(a[1] - b[1])); // 四角 [真ん中x, y, 半分の幅, 高さ] の重なり
const ARROW_ROOT = 1.2, ARROW_HEAD = 3; // 矢印の始まり・終わりの点を、札と増減の点から離す長さ（矢じりは、終わりの点から先へ1.6・横へ2.6）
// 払った人の席 P から和了した人の席 W への矢印の [始まり, ふくらみ, 終わり, 角を回すか]。席は { x, y, boxes: [札, 増減の点] }
function flowArrow(P, W) {
  const dx = W.x - P.x || 1e-9, dy = W.y - P.y || 1e-9, mid = FLOW_W / 2;
  const cuts = (S, gap) => S.boxes.map(([x, y, w, h]) => { // 席と席を結ぶ線が、四角の中にいる間（0 = P の真ん中、1 = W の真ん中）
    const u = [(x - w - gap - P.x) / dx, (x + w + gap - P.x) / dx], v = [(y - h - gap - P.y) / dy, (y + h + gap - P.y) / dy];
    return [Math.max(Math.min(...u), Math.min(...v)), Math.min(Math.max(...u), Math.max(...v))];
  }).filter(([i, o]) => i < o);
  if (dx * dx + dy * dy < 43 * 43 && Math.abs(dx) > 6 && Math.abs(dy) > 6) { // 4人・5人の斜めの隣どうし（間は 42 まで。1つ飛ばしと3人は 44 から）
    const [C, D] = Math.abs(P.x - mid) < Math.abs(W.x - mid) ? [P, W] : [W, P]; // 真ん中寄りの席と、外の席
    const gap = (S) => (S === P ? ARROW_ROOT : ARROW_HEAD), side = D.x < mid ? -1 : 1, up = C.y < D.y;
    const cx = C.x + side * (C.boxes[0][2] + gap(C)), cy = C.y + (up ? -5 : 2);
    const kx = mid + side * Math.min(mid - 4.5, Math.max(Math.abs(D.x - mid), Math.abs(cx - mid) + 8));
    const ends = [[cx, cy], [kx, up ? Math.min(...D.boxes.map((b) => b[1] - b[3])) - gap(D) : D.y + D.boxes[0][3] + gap(D)]];
    if (P !== C) ends.reverse();
    return [ends[0], [kx, cy], ends[1], true];
  }
  const from = Math.max(...cuts(P, ARROW_ROOT).map((c) => c[1])), to = Math.min(...cuts(W, ARROW_HEAD).map((c) => c[0]));
  const t0 = Math.max(from, Math.min(0.24, to - 0.48)), t1 = Math.min(to, Math.max(0.72, from + 0.48)), k = dx < 0 ? -0.18 : 0.18;
  const sx = P.x + dx * t0, sy = P.y + dy * t0, ex = P.x + dx * t1, ey = P.y + dy * t1;
  return [[sx, sy], [(sx + ex) / 2 + (ey - sy) * k, (sy + ey) / 2 + (sx - ex) * k], [ex, ey], false];
}
function flowSpots(s, e, at, name) {
  const still = [], arcs = [];
  const seat = (q) => { // 札の幅は、広く見すぎると矢印が短くなるので、下の hw より実物に近く見る
    const [x, y] = at(q), w = Math.min(17, Math.max(8.8, [...name(q)].reduce((v, c) => v + (c < '\u0100' ? 0.86 : 1.56), 1.6)));
    return { x, y, boxes: [[x, y, w, 6.6], ...(e.deltas[q] ? [[x, y - 9.4, Math.abs(e.deltas[q]).toLocaleString().length * 1.15 + 3.1, 2.7]] : [])] };
  };
  for (let q = 0; q < s.n; q++) {
    const [x1, y1] = at(q);
    const hw = Math.min(17, Math.max(10.9, [...name(q)].reduce((v, c) => v + (c < '\u0100' ? 1.1 : 2), 2))); // 席の札の半分の幅（名前の長さから。短い名前は幅320の画面での幅。style.css の .mj-fseat）
    still.push([x1, y1, hw, 6.6]);
    if (e.deltas[q]) still.push([x1, y1 - 9.8, 9, 2.3]);
    if (q === e.ware) still.push([x1 + hw + 0.5, y1 + 6.6, 4, 3.6, 4]); // 「割」は字の上に載って隠すので、4倍に数える
    if (q === e.winner || e.deltas[q] >= 0) continue;
    const [[sx, sy], [mx, my], [ex, ey], turn] = flowArrow(seat(q), seat(e.winner)), nx = mx - (sx + ex) / 2, ny = my - (sy + ey) / 2;
    const on = (t) => [(1 - t) ** 2 * sx + 2 * t * (1 - t) * mx + t * t * ex, (1 - t) ** 2 * sy + 2 * t * (1 - t) * my + t * t * ey]; // 線の上の点
    const w = (-e.deltas[q]).toLocaleString().length * 1.25 + 0.6, L = Math.sqrt(nx * nx + ny * ny), beside = (Math.abs(nx) * w + Math.abs(ny) * 2.3) / L + 0.6; // beside: 字が線のすぐ横に来るずれ
    const len = (ex - sx) ** 2 + (ey - sy) ** 2, spots = [[mx, my]];
    if (len < 100) spots.push([mx, y1 - 9.4]); // 札と札の間に字が入らないとき（上の2人の名前が長い）は、間のすぐ上
    const edge = turn && Math.abs(mx - FLOW_W / 2) > 45; // 名前が長くて、角が卓のふちまで来ている（外側に字が入らないので、線の端の横も使う）
    for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, ...(turn ? [0.15, 0.85] : []), ...(edge ? [0, 1] : [])]) {
      const [x, y] = on(t), wide = w + (t > 0.8 || t < 0.1 ? 3 : 1.4);
      for (const [px, py] of turn ? [[0, 0], [wide, 0], [-wide, 0], [0, 3.1], [0, -3.1]] : [0, beside, -beside].map((d) => [(nx / L) * d, (ny / L) * d])) spots.push([x + px, y + py]);
    }
    const hl = Math.sqrt((ex - mx) ** 2 + (ey - my) ** 2) || 1;
    still.push([ex - (ex - mx) / hl, ey - (ey - my) / hl, 2.6, 2.6]); // 矢じり
    arcs.push({ q, sx, sy, ex, ey, mx, my, w, spots, line: [0.05, 0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.95].map((t) => [...on(t), 1.2, 1.2]), len, edge, put: [] });
  }
  const inside = ([x, y, w, h]) => x - w > 1.6 && x + w < FLOW_W - 1.6 && y - h > 1.6 && y + h < FLOW_H - 1.6; // 卓のふちの内側
  const order = arcs.slice().sort((a, b) => a.len - b.len);
  for (const a of [...order, ...order]) {
    const others = arcs.filter((b) => b !== a), full = [...still, ...others.flatMap((b) => b.put.map(([x, y, w, h]) => [x, y, w + 0.5, h + 0.5]))], lines = others.flatMap((b) => b.line);
    const cost = (m, k) => full.reduce((v, b) => v + lap(m, b) * (b[4] ?? 1), 0) + lines.reduce((v, b) => v + (lap(m, b) ? k : 0), 0);
    const X = a.w + X2_R + 0.2, Y = X2_R + 2.6, U = a.w * 0.8, V = Y - 0.4;
    let best = null;
    for (const [x, y] of a.spots) {
      const m = [x, y, a.w, 2.3], side = x < FLOW_W / 2 ? -1 : 1;
      if (!inside(m)) continue;
      const c0 = cost(m, 40) + (Math.abs(x - a.mx) + Math.abs(y - a.my)) * 0.3; // いつもの所に近いほど先
      const twos = e.plain?.[a.q] ? [[X, 0], [-X, 0], [0, Y], [0, -Y], [U, V], [-U, V], [U, -V], [-U, -V], ...(a.edge ? [[a.w / 2, Y], [-a.w / 2, Y], [a.w / 2, -Y], [-a.w / 2, -Y]] : [])].map(([dx, dy]) => [x + dx * side, y + dy, X2_R, X2_R]).filter(inside) : [null];
      for (const r of twos) { const c = c0 + (r ? cost(r, 10) : 0); if (!best || c < best[0] - 0.01) best = [c, r ? [m, r] : [m]]; }
    }
    a.put = best?.[1] ?? [[a.mx, a.my, a.w, 2.3]];
  }
  return arcs;
}
function flowPanel(s, e, me, name, start, t) {
  const box = document.createElement('div');
  box.className = 'mj-flow';
  const base = me >= 0 ? me : 0;
  const late = e.ware !== undefined ? WARE_MS : 0;
  const at = (p) => {
    const a = Math.PI / 2 - (((p - base + s.n) % s.n) * 2 * Math.PI) / s.n; // 下から反時計回り（右が次の人）
    return [FLOW_W / 2 + 36 * Math.cos(a), Math.max(FLOW_TOP, FLOW_H / 2 + 22 * Math.sin(a))];
  };
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${FLOW_W} ${FLOW_H}`);
  svg.innerHTML = '<defs><marker id="mj-ah" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#f2c230"/></marker></defs>';
  for (const { q, sx, sy, ex, ey, mx, my, put: [[lx, ly], two] } of flowSpots(s, e, at, name)) {
    const g = document.createElementNS(NS, 'g');
    const f1 = (v) => v.toFixed(1);
    g.innerHTML = `<path class="mj-arrow" pathLength="1" d="M${f1(sx)},${f1(sy)} Q${f1(mx)},${f1(my)} ${f1(ex)},${f1(ey)}" marker-end="url(#mj-ah)"/>`
      + `<text class="mj-alab" x="${f1(lx)}" y="${f1(ly + 1.4)}" text-anchor="middle">${(-e.deltas[q]).toLocaleString()}</text>`;
    flowPart(g.firstChild, 'mj-arrow', 550, start, t);
    const lab = g.lastChild;
    if (two) { // 割れ目: 元の点 → 「×2」→ 2倍の点
      lab.classList.add('ware2');
      lab.insertAdjacentHTML('beforebegin', `<text class="mj-alab pre" x="${f1(lx)}" y="${f1(ly + 1.4)}" text-anchor="middle">${e.plain[q].toLocaleString()}</text>`);
      g.insertAdjacentHTML('beforeend', `<g class="mj-x2"><circle cx="${f1(two[0])}" cy="${f1(two[1])}" r="${X2_R}"/><text x="${f1(two[0])}" y="${f1(two[1] + 1.5)}" text-anchor="middle">×2</text></g>`);
      flowPart(g.querySelector('.pre'), 'mj-was', late + 150, start + 350, t);
      flowPart(g.querySelector('.mj-x2'), 'mj-x2', 300, start + 800, t);
      flowPart(lab, 'mj-alab', 200, start + 350 + late, t);
    } else flowPart(lab, 'mj-alab', 250, start + 350, t);
    svg.append(g);
  }
  box.append(svg);
  for (let p = 0; p < s.n; p++) {
    const [x, y] = at(p);
    const seat = document.createElement('div');
    seat.className = 'mj-fseat' + (p === e.winner ? ' win' : '') + (p === e.ware ? ' ware' : '');
    seat.style.left = `${(x / FLOW_W) * 100}%`;
    seat.style.top = `${(y / FLOW_H) * 100}%`;
    const nm = document.createElement('span');
    nm.textContent = name(p);
    const pts = document.createElement('b');
    pts.className = 'mj-pts';
    pts.dataset.v = s.scores[p].toLocaleString();
    pts.textContent = pts.dataset.v;
    seat.append(nm, pts);
    const d = e.deltas[p];
    if (d) {
      const dl = document.createElement('i');
      dl.className = 'mj-fdelta ' + (d > 0 ? 'plus' : 'minus');
      dl.textContent = (d > 0 ? '+' : '−') + Math.abs(d).toLocaleString();
      flowPart(dl, 'mj-fdelta', 400, start + 600 + late, t);
      seat.append(dl);
      rollPts(pts, s.scores[p] - d, s.scores[p], start + 600 + late, t);
    }
    box.append(seat);
  }
  return box;
}
// 部品 x に、start ms（出し始めから）に kind の動きを付ける（revealPart と同じ考え方。SVG の部品にも使う）
function flowPart(x, kind, ms, start, t) {
  if (t >= start + ms) return;
  x.dataset.at = '1';
  x.style.animation = `${kind} ${ms}ms ease-out ${Math.round(start - t)}ms both`;
}
// 点を from から to へ回す（countUp と同じ考え方。押して飛ばしたら dataset.v に戻る）
function rollPts(x, from, to, start, t) {
  const COUNT = 700;
  if (t >= start + COUNT) return;
  const t0 = Date.now() - t;
  const step = () => {
    if (!x.isConnected && x.dataset.go) return;
    x.dataset.go = '1';
    const k = Math.min(1, Math.max(0, (Date.now() - t0 - start) / COUNT));
    x.textContent = reveal.start === -Infinity || k >= 1 ? x.dataset.v : Math.round(from + (to - from) * (1 - (1 - k) ** 3)).toLocaleString();
    if (k < 1 && reveal.start !== -Infinity) requestAnimationFrame(step);
  };
  step();
  setTimeout(() => { if (x.isConnected) x.textContent = x.dataset.v; }, Math.max(0, start + COUNT - t) + 50);
}

// 点をくるくる増やす（和了を一つずつ見せる）。start ms（出し始めから）に 0 から始めて 750ms で value に。描き直しで外れたら止める。
// 裏のタブで描き替えが止まっても、最後は必ず正しい点にする
function countUp(x, value, start, t) {
  const COUNT = 750;
  if (t >= start + COUNT) return;
  const t0 = Date.now() - t; // 出し始めた時刻
  const step = () => {
    if (!x.isConnected && x.dataset.go) return;
    x.dataset.go = '1';
    const k = Math.min(1, Math.max(0, (Date.now() - t0 - start) / COUNT));
    x.textContent = reveal.start === -Infinity || k >= 1 ? x.dataset.v : Math.round(value * (1 - (1 - k) ** 3)).toLocaleString();
    if (k < 1 && reveal.start !== -Infinity) requestAnimationFrame(step);
  };
  step();
  setTimeout(() => { if (x.isConnected) x.textContent = x.dataset.v; }, Math.max(0, start + COUNT - t) + 50);
}

function render(root, s, o) {
  const h = s.h;
  const me = o.me >= 0 ? o.me : 0;
  const watching = o.me < 0;
  const looking = watching || !!o.watching; // 人を選んで見ている間も、自分の卓の道具（鳴きなし・待ち・テンパイまで・安全な牌）は出さない
  showRed = s.rules.red !== false;
  doraKinds = new Set(Array.from({ length: 1 + h.kans }, (_, i) => E.doraKind(kindOf(doraInd(h, i)), s.n === 3)));
  // 下へスクロールしているとき、ページが短くなると上へ引き戻される（iPhone で牌を押すと戻された）。
  // 手牌の下のボタンや説明は出たり消えたりするので、1局の間は盤の高さを今までで一番高いところより縮めない
  // （作り直しの途中で縮まないよう、前の高さは root の min-height に残したまま。測るのは作り終えてから）
  root.innerHTML = '';
  root.className = 'board mj';
  const handKey = `${o.me}:${handTitle(s)}:${window.innerWidth}`;
  if (h.phase === 'end' || keepH.key !== handKey) keepH = { key: handKey, h: 0 };
  queueMicrotask(() => {
    if (h.phase === 'end') { root.style.minHeight = ''; return; }
    // min-height を外して測ると、その瞬間にページが縮んで引き戻されるので、中身の下端から測る
    const top = root.getBoundingClientRect().top;
    const bottom = Math.max(0, ...[...root.children].map((c) => c.getBoundingClientRect().bottom - top));
    keepH.h = Math.max(keepH.h, Math.ceil(bottom + parseFloat(getComputedStyle(root).paddingBottom || 0)));
    root.style.minHeight = keepH.h + 'px';
  });
  const key = `${s.seed}:${s.seq}:${o.me}`; // 種を入れないと、始め直した対局の同じ手番に、1回押した牌やリーチが残る
  if (ui.key !== key) ui = { key, sel: null, riichi: false };
  last = { s, o };
  const draw = () => render(root, last.s, last.o);

  // 場の情報
  const info = document.createElement('div');
  info.className = 'mj-info';
  const title = document.createElement('span');
  title.textContent = `${handTitle(s)}${s.kyotaku ? `・供託${s.kyotaku}` : ''}・残り${Math.max(0, liveLeft(h))}枚`;
  if (h.ware !== undefined) {
    const w = document.createElement('span');
    w.className = 'mj-wname';
    w.textContent = `・割れ目 ${h.ware === me && !looking ? 'あなた' : o.names[h.ware]}`;
    title.append(w);
  }
  const dora = document.createElement('span');
  dora.className = 'mj-dora';
  dora.append('ドラ表示 ');
  for (let i = 0; i < 1 + h.kans; i++) dora.append(tileEl(doraInd(h, i), { small: true }));
  // 役の早見表（いつも出す。観戦の人も見られる）。一覧は場の情報の段の下に重ねて出す
  const toggle = () => { yakuView.open = !yakuView.open; yakuView.top = 0; draw(); };
  const yb = button('📖 役', 'secondary', toggle);
  yb.style.cssText = 'padding: 2px 10px; font-size: .8rem; flex: none;';
  yb.setAttribute('aria-expanded', String(yakuView.open));
  const right = document.createElement('span');
  right.style.cssText = 'display: inline-flex; align-items: center; gap: 8px; margin-left: auto;';
  right.append(dora, yb);
  info.style.position = 'relative';
  info.append(title, right);
  if (yakuView.open) info.append(yakuPanel(s, toggle));
  root.append(info);

  root.append(tableEl(s, o, me, watching));
  root.classList.toggle('rolling', !dice.off && h.ware !== undefined); // サイコロを見せている間は、だれが割れ目かを先に出さない

  if (h.phase === 'end') { info.after(endPanel(s, o, watching ? -1 : me)); return; } // 結果はスマホでもすぐ見えるよう上に出す

  const myTurn = !watching && o.canMove && h.phase === 'turn' && h.turn === me;
  const opts = myTurn ? turnOptions(s) : null;
  // 手牌は13枚で横幅いっぱい。ツモった牌は右端の上の段に出す（その分1枚ずつを大きくできる）
  const hand = document.createElement('div');
  hand.className = 'mj-hand';
  const row = document.createElement('div');
  row.className = 'mj-hand-row';
  hand.append(row);
  const ids = sortHand(h.hands[me].filter((id) => !(h.turn === me && id === h.drawn)));
  if (h.turn === me && h.drawn !== null && h.hands[me].includes(h.drawn)) ids.push(h.drawn);
  const safe = s.rules.safe && !looking ? safeKinds(s, me) : null;
  ids.forEach((id) => {
    const isDrawn = h.turn === me && id === h.drawn;
    if (watching) { row.append(tileEl(id, { back: true })); return; }
    const ok = myTurn && canDiscard(s, id) && (!ui.riichi || opts.riichi.includes(kindOf(id)));
    const b = document.createElement(ok ? 'button' : 'span');
    b.className = 'mj-hand-tile' + (isDrawn ? ' drawn' : '') + (ui.sel === id ? ' selected' : '') + (ok ? ' playable' : '') + (myTurn && !ok ? ' dim' : '') + (safe?.has(kindOf(id)) ? ' safe' : '');
    if (safe?.has(kindOf(id))) b.title = 'リーチした人の現物（ロンされない牌）';
    // 捨て牌が河へ滑る（2026-11-09）: 手牌の牌に河の牌と同じ鍵を付ける（切ると手牌から河へ滑り、残りの牌は詰まる）。ツモった牌は卓のまん中から入る
    b.dataset.fly = `mj:${id}`;
    if (isDrawn) b.dataset.flyFrom = 'wall';
    b.append(tileEl(id));
    if (ok) {
      b.type = 'button';
      b.onclick = () => {
        if (ui.sel === id) { o.onMove({ a: 'd', t: id, n: s.seq, ...(ui.riichi ? { r: true } : {}) }); return; }
        ui.sel = id;
        draw();
      };
    }
    row.append(b);
  });
  let waitShown = false;
  if (s.rules.waits && !looking) {
    const v = waitView(s, me, myTurn ? ui.sel : null);
    if (v.kinds.length) { row.append(waitsEl(v)); waitShown = true; }
  }
  if (s.rules.shanten && !looking && !waitShown && h.hands[me]?.length) row.append(shantenEl(shantenView(s, me, myTurn ? ui.sel : null)));
  root.append(hand);

  const actions = document.createElement('div');
  actions.className = 'mj-actions';
  const hint = document.createElement('p');
  hint.className = 'mj-hint';
  if (myTurn) {
    if (opts.tsumo) actions.append(button('ツモ', 'primary', () => o.onMove({ a: 'tsumo', n: s.seq })));
    if (opts.riichi.length) actions.append(button(ui.riichi ? 'リーチをやめる' : 'リーチ', ui.riichi ? 'secondary' : 'primary', () => { ui.riichi = !ui.riichi; ui.sel = null; draw(); }));
    for (const k of opts.ankan) actions.append(button(`カン（${tileText(k)}）`, 'secondary', () => o.onMove({ a: 'ankan', k, n: s.seq })));
    for (const k of opts.kakan) actions.append(button(`カン（${tileText(k)}）`, 'secondary', () => o.onMove({ a: 'kakan', k, n: s.seq })));
    if (opts.nuki) actions.append(button('北を抜く', 'secondary', () => o.onMove({ a: 'nuki', n: s.seq })));
    hint.textContent = ui.riichi ? 'リーチして切る牌を2回タップ（光っている牌だけ）' : '切る牌を2回タップしてください（1回目で選ぶ）';
  } else if (h.phase === 'claim' && !watching && h.claim.options[me] && !h.claim.responses[me] && o.canMove && noCallOn() && !h.claim.options[me].includes('ron')) {
    // 鳴きなし: 鳴けるだけ（ロンできない）なら聞かずに見送る。描き直しの途中で手を送らないよう、描き終えてから1回だけ送る
    const passKey = `${s.seed}:${s.handNo}:${s.seq}:${me}`;
    if (autoPassed !== passKey) {
      autoPassed = passKey;
      setTimeout(() => o.onMove({ a: 'pass', n: s.seq }), 0);
    }
    hint.textContent = '鳴きなし: 見送りました';
  } else if (h.phase === 'claim' && !watching && h.claim.options[me] && !h.claim.responses[me] && o.canMove) {
    const c = h.claim;
    const acts = noCallOn() ? c.options[me].filter((a) => a === 'ron') : c.options[me]; // 鳴きなしでもロンは聞く（ポン・チー・カンのボタンは出さない）
    const p = document.createElement('div');
    p.className = 'mj-claim';
    p.append(`${c.from === me ? '' : o.names[c.from]}の${c.src === 'discard' ? '捨て牌' : c.src === 'kakan' ? '加槓' : '抜いた北'} `);
    p.append(tileEl(c.id, { small: true }));
    actions.append(p);
    if (acts.includes('ron')) actions.append(button('ロン', 'primary', () => o.onMove({ a: 'ron', n: s.seq })));
    if (acts.includes('pon')) actions.append(button('ポン', 'secondary', () => o.onMove({ a: 'pon', n: s.seq })));
    if (acts.includes('kan')) actions.append(button('カン', 'secondary', () => o.onMove({ a: 'kan', n: s.seq })));
    if (acts.includes('chi')) {
      for (const pair of chiOptions(s, me, c.id)) {
        const label = [...pair, c.id].map(kindOf).sort((a, b) => a - b).map((k) => E.numberOf(k)).join('');
        actions.append(button(`チー（${label}）`, 'secondary', () => o.onMove({ a: 'chi', c: pair, n: s.seq })));
      }
    }
    actions.append(button('見送る', 'ghost', () => o.onMove({ a: 'pass', n: s.seq })));
  } else if (h.phase === 'claim') {
    hint.textContent = '鳴き・ロンの確認を待っています…';
  } else if (!looking && h.riichi[me]) {
    hint.textContent = 'リーチ中です（和了れない牌は自動でツモ切りします）';
  }
  root.append(actions, hint);
  if (!watching) root.append(meldsEl(h, me, false));
  if (!looking) root.append(noCallEl(draw));
}

// 「鳴きなし」の切り替え（自分の画面だけ。観戦の人には出さない）。style.css は使わず、ここで見た目を付ける
function noCallEl(draw) {
  const on = noCallOn();
  const wrap = document.createElement('div');
  wrap.style.cssText = 'display: flex; justify-content: flex-end; margin-top: 6px;';
  const b = button(on ? '🙅 鳴きなし中' : '鳴きなし', on ? 'primary' : 'ghost', () => {
    setNoCall(!noCallOn());
    draw();
  });
  b.style.cssText = 'padding: 2px 10px; font-size: .8rem;';
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? 'ポン・チー・カンを聞かずに見送っています（ロンは聞きます）。押すと元に戻します' : '押すと、ポン・チー・カンを聞かずに見送ります（ロンは聞きます）。この端末で覚えます';
  wrap.append(b);
  return wrap;
}

/* ---------- ゲームの約束 ---------- */

export default {
  id: 'mahjong',
  name: '麻雀',
  icon: '🀄',
  desc: 'リーチ麻雀。4人・3人・5人、足りない席は CPU',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 3,
  maxPlayers: 5,
  settings: [
    { key: 'length', label: '長さ', desc: '東風戦は親が1周（4人なら4局ほど）、半荘戦は2周。1局だけは東1局の1局で終わる（お試し・時間の無いとき向け）', def: 'east', choices: [['east', '東風戦'], ['south', '半荘戦'], ['one', '1局だけ']] },
    { key: 'red', label: '赤ドラ', desc: '赤い五（4人・5人は五萬・五筒・五索、3人は五筒・五索）を1枚ずつ入れ、持っているだけで1翻', def: true },
    { key: 'kuitan', label: '喰いタン', desc: '鳴いた手でも断幺九（2〜8だけの手）が役になる', def: true },
    { key: 'waits', label: '待ち牌の表示', desc: '聴牌したら、何で和了れるか（待ちの牌）を自分の画面に出す。初めての人向け', def: false },
    { key: 'shanten', label: 'テンパイまであと何枚', desc: '自分の手が、あと何枚でテンパイになるか（向聴数）を自分の画面に出す。切る牌を選ぶと、それを切ったときの枚数になる。初めての人向け', def: false },
    { key: 'tobi', label: 'トビ', desc: '持ち点が0点を下回った人が出たら、その局で対局が終わる。なし では、マイナスのまま最後の局まで続ける（だれも途中で抜けない）', def: true },
    { key: 'wareme', label: '割れ目', desc: '局の始めにサイコロで1人が「割れ目」になり、その人は受け取る点も払う点も2倍になる（本場・リーチ棒・流局の点はそのまま）。逆転が増える', def: false },
    { key: 'safe', label: '安全な牌に印', desc: 'ほかの人がリーチしたら、自分の手牌のうち、その人が前に捨てた牌と同じ牌（ロンされない牌）に ✓ を付ける。初めての人向け', def: false },
    { key: 'tsumogiri', label: 'ツモ切りの表示', desc: '引いた牌をそのまま捨てた牌（ツモ切り）を、河で少し暗く出す。相手の手を読む手がかりになる', def: false },
    { key: 'players', label: '人数', desc: '3人麻雀は二萬〜八萬を抜いた108枚・チーなし・北は抜きドラ。5人麻雀は5人目に自風がなく、ツモは4人から受け取る', def: 4, choices: [[4, '4人'], [3, '3人（三人麻雀）'], [5, '5人（五人麻雀）']] },
  ],
  seats(rules) { return rules.players === 3 ? 3 : rules.players === 5 ? 5 : 4; },

  init(n, seed, { rules = {} } = {}) {
    const s = {
      n, seed, rules: { length: ['south', 'one'].includes(rules.length) ? rules.length : 'east', red: rules.red !== false, kuitan: rules.kuitan !== false, waits: rules.waits === true, tsumogiri: rules.tsumogiri === true, shanten: rules.shanten === true, tobi: rules.tobi !== false, ...(rules.safe === true ? { safe: true } : {}), ...(rules.wareme === true ? { wareme: true } : {}) }, scores: Array(n).fill(n === 3 ? 35000 : 25000),
      kyoku: 0, honba: 0, kyotaku: 0, handNo: 0, seq: 0, over: false, ranking: null, h: null,
    };
    startHand(s);
    return s;
  },

  turn(s) { return !s.over && s.h.phase === 'turn' ? s.h.turn : null; },
  canAct(s, p) {
    if (s.over) return false;
    const h = s.h;
    if (h.phase === 'turn') return h.turn === p;
    if (h.phase === 'claim') return !!h.claim.options[p] && !h.claim.responses[p];
    return !h.acks.includes(p);
  },
  apply: applyMove,
  result(s) { return s.over ? { winner: s.ranking[0], ranking: s.ranking, scores: s.scores.slice(), kyotaku: s.kyotakuTop ?? 0 } : null; },
  // 効果音（sound.js の名前）。a = 前の局面、b = 今の局面、m = 打たれた手、me = 自分の番号
  // 技の名前（2026-11-06 の UI・演出・アニメーションの案。mahjong.md の「演出」）: リーチ・ポン・チー・カン・ロン・ツモで大きな字（main.js の cutInFx）。
  // ロン・ツモの字のあとに結果の欄を一つずつ出す（endPanel の REVEAL_LEAD）
  cutin(a, b, m) {
    if (b.h.phase === 'end' && a.h.phase !== 'end') return b.h.end.type === 'draw' ? null : { text: b.h.end.type === 'tsumo' ? 'ツモ！' : 'ロン！', color: '#c62d1f' };
    if (a.handNo !== b.handNo) return null; // 次の局へ進んだ手（鳴きの数を前の局と比べない）
    if (m.a === 'd' && m.r) return { text: 'リーチ！', color: '#e0663c' };
    if (m.a === 'ankan' || m.a === 'kakan') return { text: 'カン！', color: '#7d3cc8' };
    for (let p = 0; p < b.n; p++) {
      if (b.h.melds[p].length <= a.h.melds[p].length) continue;
      const k = b.h.melds[p][b.h.melds[p].length - 1].type;
      return k === 'pon' ? { text: 'ポン！', color: '#2e9a52' } : k === 'chi' ? { text: 'チー！', color: '#2f6fb3' } : { text: 'カン！', color: '#7d3cc8' };
    }
    return null;
  },
  sound(a, b, m) {
    if (b.h.phase === 'end' && a.h.phase !== 'end') return b.h.end.type === 'draw' ? 'question' : b.h.end.type; // 流局か、和了（'ron' | 'tsumo'。読み上げ）
    const melds = (s) => s.h.melds.reduce((n, x) => n + x.length, 0);
    if (m.a === 'ok' || m.a === 'next') return null; // 局の結果の画面での「次の局へ」
    if (melds(b) > melds(a) || m.a === 'nuki') return 'call';
    if (m.a === 'd') return m.r ? 'riichi' : 'tile';
    return null; // 鳴きの見送りなど
  },
  cpu(s, p) {
    const h = s.h;
    if (h.phase === 'end') return { a: 'ok', n: s.seq };
    if (h.phase === 'claim') return cpuClaim(s, p);
    return cpuTurn(s);
  },
  cpuDelay(s) { return s.h.phase === 'claim' ? 350 : s.h.phase === 'end' ? 1000 : 450 + (s.h.dice && freshHand(s.h) ? diceMs(s.h) + (s.handNo === 0 ? FIRST_WAIT : 0) : 0); },
  referee(s) {
    if (s.over) return null;
    const h = s.h;
    if (h.phase === 'end') return { key: `e${s.seq}`, ms: END_MS, move: { a: 'next', n: s.seq } };
    if (h.riichi[h.turn] && h.drawn !== null) {
      const o = turnOptions(s);
      if (!o.tsumo && !o.ankan.length && !o.nuki) return { key: `r${s.seq}`, ms: AUTO_MS, move: { a: 'd', t: h.drawn, n: s.seq } };
    }
    return null;
  },
  phaseText(s, me, pn) {
    const h = s.h;
    if (h.phase === 'claim') return h.claim.options[me] && !h.claim.responses[me] ? '鳴きますか？' : '鳴き・ロンの確認中…';
    if (h.phase === 'end') return h.end.type === 'draw' ? '流局' : `${pn(h.end.winner)}の和了`;
    return '';
  },
  resultText(res, me, pn) {
    const rows = res.ranking.map((p, i) => `${i + 1}位 ${pn(p)} ${res.scores[p].toLocaleString()}点`).join('<br>');
    return `${res.winner === me ? 'あなたの勝ち！🎉' : `${pn(res.winner)}の勝ち！`}<div class="status-sub">${rows}${res.kyotaku ? `<br>（残った供託${res.kyotaku}本は1位へ）` : ''}</div>`;
  },
  render,
};

// テスト用
export const _test = { wareOf, turnOptions, claimOptions, winResult, waitsOf, waitView, shantenView, safeKinds, liveLeft, kindOf, chiOptions, seatWind, YAKU_GUIDE, yakuGuide };
