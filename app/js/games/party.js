// パーティーゲーム（旗揚げ・難読漢字・的の早押し・石取り・ウミガメのスープ）で共通に使う小道具。
//
// 速さの測り方: 問題や的が「この端末の画面に出た時刻」を since(key) で覚え、押すまでの時間を手に入れて送る。
// 通信の遅れは「画面に出るのが遅れる」だけなので、ゲストが不利にならない。ホストはこの値を比べて順位を決める。
// CPU の速さも、ホストの画面に出てからの経過時間で表す（cpu() はホストの端末だけで動くので、ここの時計を使ってよい）。

import { esc, tapUp } from './util.js';

const shownAt = new Map();
// 途中から開いた画面（見に来た人・読み込み直した人）に、遊んでいる人の時計を渡す（2026-12-24。前は開いた時から数え始め、「残り◯秒」や動く物が遅れていた）。
// ホストが clocksOut() を送り（main.js の type: 'clocks'）、受けた画面は lendClocks で控えておく。その鍵を初めて渡されたときだけ、控えた時刻から数える。
// もう数え始めた鍵は動かさない。控えとの差が LENT_MIN より短いときも使わない（通信の遅れの分だけ、押した速さが不利にならないように）。
// 早送り（replay:）は渡さない（見始めたかどうかを seen で見分けているため）
const LENT_MIN = 700;
const lent = new Map(); // 鍵 → 始まった時刻（この端末の performance.now）
export function clocksOut() {
  const now = performance.now();
  return [...shownAt].filter(([k]) => !k.startsWith('replay:')).slice(-60).map(([k, at]) => [k, Math.round(now - at)]);
}
// list = clocksOut() の形。外から来た値なので確かめる。ago = 作られてからたった時間（ミリ秒）
export function lendClocks(list, ago = 0) {
  if (!Array.isArray(list) || !(ago >= 0)) return;
  if (lent.size > 200) lent.clear();
  const now = performance.now();
  for (const x of list.slice(0, 60)) {
    if (Array.isArray(x) && typeof x[0] === 'string' && x[0].length <= 200 && Number.isFinite(x[1]) && x[1] >= 0) lent.set(x[0], now - x[1] - ago);
  }
}
// key が初めて渡されてからの経過ミリ秒。描き直しのたびに呼んでよい（最初の1回の時刻が残る）
export function since(key) {
  const now = performance.now();
  if (!shownAt.has(key)) {
    const at = lent.get(key);
    lent.delete(key);
    shownAt.set(key, at !== undefined && now - at > LENT_MIN ? at : now);
    if (shownAt.size > 400) shownAt.delete(shownAt.keys().next().value); // 古いものから捨てる
  }
  return now - shownAt.get(key);
}
export const seen = (key) => shownAt.has(key);
// 途中から代わった CPU（部屋を抜けた人・待合室を見に行った人の席。ホストが読み込み直したときの全部の CPU）が、過ぎた時刻に答えたり、代わった瞬間に答えたりしないための時計（2026-12-25）。
// took = main.js が cpu() と cpuDelay() に渡す「この席を CPU が打ち始めた時刻」。cpuFrom は key の時計でその時刻を返す（始めから CPU の席は0）
export function cpuFrom(key, took) {
  const at = took === undefined ? 0 : since(key) - (performance.now() - took);
  return at > 500 ? at : 0; // 描き直しのわずかな遅れは「途中から」と見ない
}
const SIT_MS = 2500; // 代わってから考え始めるまで。待合室を少し見て戻った人の問題を、いない間に解いてしまわないように
// 予定の時刻 at（始めから数えた ms）を、代わった所から数え直す。limit（締め切り）があれば残り時間に合わせて縮め、締め切りまでに打つはずだった CPU は必ず打つ
//（そのまま足すと、残りの人が終わっても CPU を待って次へ進まない）。limit が無ければそのまま足す。open = 打てるようになる時刻（出題の動きのあるゲーム）。それより前に代わったなら予定のまま
export function cpuAt(key, took, at, limit = Infinity, open = 0) {
  const from = cpuFrom(key, took);
  if (!from || from <= open || !(at < limit)) return at;
  if (limit === Infinity) return from + at;
  if (from >= limit) return Infinity; // 締め切りのあとの猶予の間に代わったら、もう打たない
  const start = from + Math.min(SIT_MS, (limit - from) / 3);
  return start + ((at - open) * (limit - start)) / (limit - open);
}
// key の経過時間を ms まで進める（戻さない）。途中から開いた画面の時計を、遊んでいる人の時計に合わせるとき（弾幕回避）
export function sinceAtLeast(key, ms) {
  const gap = ms - since(key);
  if (gap > 0) shownAt.set(key, shownAt.get(key) - gap);
}

// 名前を n 字までに切る。String の slice で切ると、🔰 などの絵文字が半分に割れて文字化けした（2026-12-23 の点検）
export const cutName = (name, n) => [...String(name ?? '')].slice(0, n).join('');

// 答え合わせ用に文字をそろえる: 全角半角・カタカナ→ひらがな・空白や記号を取る
export function kana(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s、。・,.!?！？「」『』（）()]/g, '')
    .toLowerCase();
}

// 点数の順位。同じ点は同じ順位。返り値は各プレイヤーの順位（1 から）
export function ranks(scores) {
  return scores.map((v) => 1 + scores.filter((w) => w > v).length);
}

// いちばん点の高い人たち
export function leaders(scores) {
  const top = Math.max(...scores);
  return scores.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0);
}

// 結果の文。winners が1人ならその人の勝ち、2人以上なら同点
export function winnersText(winners, me, pn) {
  if (winners.length === 1) return winners[0] === me ? 'あなたの勝ち！🎉' : `${pn(winners[0])}の勝ち！`;
  const mine = winners.includes(me);
  return `${winners.map(pn).join('・')}が同点で1位！${mine ? '🎉' : ''}`;
}

// 参加者の札（名前と点数）を並べる。extra(p) で名前の下に足す HTML（esc 済みのもの）を返せる
// steady = true: 札を1列に並べ（はみ出したら横に送る）、extra の行をいつも1行ぶん取っておく。札に字が入っても札の高さと段の数が変わらず、
//   下のボタンが押し下げられない（2026-10-30 本人の依頼。ぴったりストップ・色ちがい早押し・ことわざかるた・ビンゴ）
// gain = false: 点が増えても「+3」を出さない（数が点でないゲーム。綱引き連打の回数・ミニゴルフの打数・羽根つきの墨・玉入れの玉）
// 逆転の知らせ・勝ちまでの見通し（2026-11-13）は 2026-11-14 本人の依頼でやめた（「逆転！」と「1位まで あと◯点」「2位と◯点差」）
// gainDelay = 「+3」を何 ms 遅らせて出すか（一斉に裏返す場面で、札が返る前に点が分からないように。2026-11-16）
// 連続で正解している人に炎（2026-11-24 本人の選択。UI・UX の11回目。quick-games.md）: 問題ごとの記録（log。各回の solved）を渡すと、
// いちばん新しい回から続けて正解している数が2以上の人の札に「🔥2」を付ける。数が変わったときだけふくらむ。
export function streakOf(log, p) {
  let k = 0;
  for (let i = (log?.length ?? 0) - 1; i >= 0 && log[i].solved?.[p] != null; i--) k++;
  return k;
}
const fireSeen = new Map(); // 席 → 前に出した数（描き直しのたびにふくらませないため）

// みんなの答えが選択肢に並ぶ（2026-11-24 本人の選択。UI・UX の11回目。quick-games.md）: 答えを出している間、選択肢のボタンの中に、
// それを選んだ人の名前を並べる。落ちてくる動きは、その答えの組を初めて描いたときだけ。
let pickSig = ''; let pickAt = 0;
export function pickedBy(btn, said, c, me, o) {
  const who = said.map((v, p) => (v === c ? p : -1)).filter((p) => p >= 0);
  if (!who.length) return;
  const sig = said.join('|');
  if (sig !== pickSig) { pickSig = sig; pickAt = performance.now(); }
  const fresh = performance.now() - pickAt < 300;
  const row = document.createElement('span');
  row.className = 'pk-who';
  who.forEach((p, i) => {
    const t = document.createElement('span');
    t.className = 'pk-tok' + (p === me ? ' me' : '') + (fresh ? ' drop' : '');
    t.style.animationDelay = (i * 0.12) + 's';
    t.textContent = p === me && !o.watching ? 'あなた' : cutName(o.names?.[p], 6); // 観戦で見ている人は、印だけ付けて名前で出す（scoreChips と同じ。2026-11-24 の2回目の Codex の点検）
    row.append(t);
  });
  btn.append(row);
}

export function scoreChips(o, scores, { turn = null, won = [], extra = null, steady = false, gain = true, gainDelay = 0, log = null } = {}) {
  if (gain) noteGains(o, scores, gainDelay);
  const box = document.createElement('div');
  box.className = 'cc-opps' + (steady ? ' cc-steady' : '');
  scores.forEach((v, p) => {
    const chip = document.createElement('div');
    chip.className = 'cc-opp' + (p === turn ? ' turn' : '') + (won.includes(p) ? ' won' : '') + (p === o.me ? ' me' : '');
    const name = document.createElement('div');
    name.className = 'cc-opp-name';
    name.textContent = p === o.me && !o.watching ? 'あなた' : o.names[p]; // 観戦で見ている人の札は、印だけ付けて名前で出す
    const val = document.createElement('div');
    val.className = 'pt-score';
    val.innerHTML = `${v}<small>点</small>`;
    chip.append(name, val);
    if (gain) showGain(chip, val, p, v);
    if (extra) {
      // 札の下の行は、中身が無いときも空の行として必ず置く（2026-11-22 本人の依頼「名前の四角に『正解』などが足されると、下のボタンがずれて押し間違える」。
      // 前は中身があるときだけ足していたので、札が高くなった瞬間に下のボタンが押し下げられた。高さは style.css の .pt-extra の min-height）
      const x = extra(p);
      {
        const e = document.createElement('div');
        e.className = 'pt-extra';
        e.innerHTML = x;
        chip.append(e);
      }
    }
    if (log) {
      const k = streakOf(log, p);
      if (k >= 2) {
        const f = tag('pt-fire' + (fireSeen.get(p) !== k ? ' pop' : ''), '🔥' + k);
        chip.append(f);
      }
      fireSeen.set(p, k);
    }
    setAway(chip, o, p);
    box.append(chip);
  });
  return box;
}

// 札に「応答なし」「CPU が代わりに」の印を付ける・外す。札を作り直さないゲームは、描き直すたびに呼ぶ
export function setAway(chip, o, p) {
  const text = o.away?.[p] ? '応答なし' : o.sub?.[p] ? 'CPU が代わりに' : '';
  const old = chip.querySelector('.cc-tag.away');
  if ((old?.textContent ?? '') === text) return;
  old?.remove();
  if (text) chip.append(tag('away', text));
}

// 対局中に盤を作り直さないゲームで、名前の字だけを今の名前に替える（「この人を隠す」・席の交代）。list = [席, 要素] の並び
export function renameEls(list, nameP) {
  list?.forEach(([p, el]) => {
    const t = nameP(p), now = el.textContent;
    // CPU の名前は、出たあとに頭の 🤖 が顔の絵に替わっている（main.js の faceText）。そのまま比べると毎回「違う」と見て書き直し、PC のマウスで押している間に字が作り直されて、押したのが消えた（2027-01-02）
    if (now === t || (t.includes('🤖') && el.querySelector('.robo') && now === t.replaceAll('🤖', ''))) return;
    el.textContent = t;
  });
}

function tag(cls, text) {
  const t = document.createElement('span');
  t.className = 'cc-tag ' + cls;
  t.textContent = text;
  return t;
}

// 点が入ったら「+3」（2026-11-06 の UI・演出・アニメーションの案。本人が決めたことは party-games.md）:
// 新しく届いた手（o.fresh）で点が増えた人の札に、増えた数を飛び出させ、数字をくるくる増やす（GAIN_MS の間）。
// 札は描き直しのたびに作り直されるので、増えた時刻を覚えておき、その間に描き直したら続きから出す（将棋の王手の知らせと同じ考え方）。
// 「+3」は札の中に出す（横に送れる札の段 .cc-steady は、はみ出した所が切れるため）。動きを減らす設定の端末では出さない。
// どの札の組かは名前の並びと人数で見分ける（次の対局で点が0に戻ったときは、増えていないので出ない）。
const GAIN_MS = 900;
const COUNT_MS = 500;
const gains = { key: '', vals: [], at: [], from: [], down: [] };
function noteGains(o, scores, delay = 0) {
  const key = (o.names || []).join('\u0001') + '#' + scores.length;
  if (gains.key !== key) { Object.assign(gains, { key, vals: scores.slice(), at: [], from: [], down: [] }); return; }
  const now = Date.now();
  scores.forEach((v, p) => {
    const was = gains.vals[p];
    const fin = Number.isFinite(v) && Number.isFinite(was);
    if (o.fresh && fin && v > was) { gains.at[p] = now + delay; gains.from[p] = was; gains.down[p] = false; }
    // 遅らせて見せる結果（ブラックジャックの親の札が返り終わるまで など）で減ったときは、その時まで前の点のままにし、そのあと数え下げる
    //（すぐ減らすと、結果を見せる前に負けが分かるため。「+」の字は出さない。showGain）
    else if (o.fresh && fin && v < was && delay > 0) { gains.at[p] = now + delay; gains.from[p] = was; gains.down[p] = true; }
    else if (!(v >= was)) delete gains.at[p]; // 点が減った（同じ顔ぶれのもう一回で0に戻った など）ら、前の「+3」の続きを出さない（「+-5」になるため）
    gains.vals[p] = v;
  });
}
const quiet = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function showGain(chip, val, p, v) {
  const t = Date.now() - (gains.at[p] ?? -Infinity);
  if (t >= GAIN_MS || quiet()) return;
  const from = gains.from[p];
  if (!gains.down[p]) { // 減ったとき（noteGains の down）は「+」の字も札の光りも出さず、数え下げるだけ
    const plus = document.createElement('span');
    plus.className = 'pt-plus';
    plus.textContent = '+' + Math.round((v - from) * 10) / 10;
    plus.style.animationDelay = `${-t}ms`; // 描き直したときは続きから（遅らせて出すときは t が負で、その分待つ）
    chip.classList.add('gain');
    chip.style.animationDelay = `${-t}ms`;
    chip.append(plus);
  }
  // 「12」の字（後ろの <small>点</small> はそのまま）。札を受け取ったあとで .pt-score の中身を書き直すゲーム（価値観ならべの「クリア」など）があるので、字は毎回探し直す
  const put = (x) => { const n = [...val.childNodes].find((c) => c.nodeType === 3); if (n) n.nodeValue = String(x); };
  const whole = Number.isInteger(v) && Number.isInteger(from);
  const start = Date.now() - t;
  let first = true; // 最初の1回は札がまだ画面に付いていない（scoreChips の中で呼ぶため）
  const step = () => {
    const k = Math.max(0, Math.min(1, (Date.now() - start) / COUNT_MS)); // 遅らせて出すときは、始まるまで前の数のまま
    if (k >= 1 || (!first && !val.isConnected)) return put(v); // 描き直しで外れた札は止める
    first = false;
    const x = from + (v - from) * (1 - (1 - k) ** 3);
    put(whole ? Math.round(x) : Math.round(x * 10) / 10);
    requestAnimationFrame(step);
  };
  step();
  setTimeout(() => put(v), Math.max(0, COUNT_MS - t) + 50); // 裏のタブで描き替えが止まっても、数は必ず正しい値に戻す
}

// 残り時間の帯。ms 後に空になる。帯の要素が画面から外れたら勝手に止まる
// secs = true なら、帯の下に残りの秒数も数字で出す（2026-10-26 本人の依頼。難読漢字）。そのときは帯と数字を包んだ要素を返す
// 低い画面（iPhone SE など）で、押す所（bottom）が画面の下にはみ出すとき、top の上の端が隠れない範囲でページを送る（2026-12-22）。
// 収まっていれば何もしない。描き直しの途中で長さを測らない決まり（CLAUDE.md）のため、描き終わってから測る。
// canvas の大きさは次の描き替えで決まるので、描き替えを2回待つ（すぐ測ると送り足りない）。画面が隠れて描き替えが止まっているときは 0.3秒で測る
const adHigh = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ad-h')) || 0; // App Store 版の帯広告の高さ（画面の下に重なる。ウェブ版は 0）
let pageSent = false; // ページを送った（読んでいて送れなかったときも入れる。fitBack で戻すまで）
let waiting = null; // 読んでいる間に送れなかった分（見終わったら fitLate で送る）
let held = null; // その分の鍵（fitOnce）。同じ鍵の描き直しでは送らない（遊び方を開けたまま自分で盤まで送って遊んでいる人の、指の下が動いた）
let lastFit = null; // いま画面にある盤の [top, bottom]（「？遊び方」を閉じたときに、もう一度送る）
// 「？遊び方」か、開いた「⚙ 部屋のメニュー」が見えている間と、選択欄を開いている間は送らない（2027-01-01。問題が替わるたびに、読んでいる所が消え、押そうとした指の下が盤に替わった）。
// 見終わったとき（fitLate）か、次の問題で送る
export const reading = () => document.activeElement?.tagName === 'SELECT' || [...document.querySelectorAll('#howto:not([hidden]), .play-menu[open]')].some((e) => { const r = e.getBoundingClientRect(); return Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0) > 60; });
export function fitInView(top, bottom, go = () => true, key = null) { // go: 測る直前に呼び、false なら送らない（fitOnce）
  let done = false;
  lastFit = [top, bottom];
  const fit = () => {
    if (done || !top.isConnected || !bottom.isConnected) return;
    if (reading() || (key !== null && held === key)) { held = key; waiting = fit; pageSent = true; return; }
    if (!go()) return;
    done = true;
    waiting = held = null; // 前の問題で送れなかった分は、もう要らない
    sendTo(top, bottom);
  };
  requestAnimationFrame(() => requestAnimationFrame(fit));
  setTimeout(fit, 300);
}
function sendTo(top, bottom) {
  const over = Math.max(bottom.getBoundingClientRect().bottom, top.getBoundingClientRect().bottom) + 8 - (window.innerHeight - adHigh()); // 横向きでは絵とボタンが横に並ぶので、低いほうを見る
  const y = top.getBoundingClientRect().top - 4;
  if (over > 0) window.scrollBy(0, Math.min(over, Math.max(0, y)));
  else if (y < -4 && isLandLow()) window.scrollBy(0, y); // 横向きの低い画面では、下へ送りすぎていたときも絵の上の端に合わせる
  else return;
  pageSent = true;
}
// main.js が、「？遊び方」を閉じたときと「⚙ 部屋のメニュー」を畳んだときに呼ぶ: 読んでいる間に送れなかった分を、その場で送る（2027-01-01。次の描き直しまで待つと、押そうとしたときに動く）
// again（「？遊び方」を閉じたとき）: もう送ってあった問題の途中で頭へ戻って開けた人も、盤の所へ送り直す
export function fitLate(again = false) {
  const f = waiting;
  waiting = held = null;
  if (f) f();
  else if (again && lastFit?.every((e) => e.isConnected) && !reading()) sendTo(...lastFit);
}
// 上で送ったページを戻す。main.js が、決着したとき（判子と一緒に）と、対局の画面から待合室へ移ったとき（lobby。いつも頭へ）に呼ぶ
// （2027-01-01。戻さないと、「◯◯の勝ち！」の見出しと待合室の頭が画面の上に隠れた）。決着では、ここで送っていないページは動かさず、横向きの低い画面はいちばん上へ。ほかの画面（iPhone SE・背の低い PC の窓 など）は、見出しが画面の上に隠れたときだけ、見出しの所まで（いつも頭まで戻すと盤の下が隠れる）。
// busy: 決着の前から遊び方やメニューを見ていた（決着の盤は低くなるので、描き直したあとで見ると、前の対局で開いたままの下のメニューが画面に入ってきて「見ている」になる）
export function fitBack(lobby = false, busy = reading()) {
  waiting = held = lastFit = landFit = null;
  if (lobby) fitDone = null; // 対局の途中で見に行った待合室から戻ったら、もう一度送る
  else if (!pageSent || busy) return;
  const guide = !document.getElementById('howto').hidden; // 「？遊び方」を開いたまま下へ送って遊んでいた人は、頭まで戻すと、遊び方が画面をうめて見出しが見えない
  if (lobby || (isLandLow() && !guide)) { pageSent = false; window.scrollTo(0, 0); return; }
  const top = document.querySelector('#status .status-main')?.getBoundingClientRect().top;
  if (top < 0 || isLandLow()) window.scrollBy(0, top - 8);
}

// スマホを横にしたとき（style.css の「横向きの低い画面」と同じ条件）の、絵の横幅の上限。絵を左に画面の高さいっぱいまで、右にボタンを並べる。
// ratio: 絵の高さ ÷ 横幅。share: 盤の横幅のうち絵が使ってよい割合。横向きの低い画面でなければ上限なし（2026-12-22 の点検）
const isLandLow = () => typeof window !== 'undefined' && window.innerWidth > window.innerHeight && window.innerHeight <= 560;
// 鍵（1問・1回）ごとに1度だけ、押す物（bottom）が見える所までページを送る（描き直すたびに送ると、自分で動かした画面が引き戻される）
let fitDone = null; // 送り終えた鍵。描いてすぐ盤が作り直されると、先に描いた盤は画面から外れていて測れないので、測れたときに「済み」にする
export function fitOnce(key, top, bottom) {
  landFit = [key, top, bottom]; // 問題の途中で横に向けたときに送り直す分（下の resize）
  if (fitDone !== key) fitInView(top, bottom, () => fitDone !== key && !!(fitDone = key), key);
  else lastFit = [top, bottom];
}
// 同じことを、横向きの低い画面でだけする（2027-01-01。縦向きでは前から送っていない遊びで使う）
// 縦のときは覚えるだけにして、対局の途中で横に向けたときに、その場で1度送る（2027-01-02。次の描き直しまで待つと、押そうとしたときに動く）
let landFit = null;
export function fitLand(key, top, bottom) {
  landFit = [key, top, bottom];
  if (isLandLow()) fitOnce(key, top, bottom);
}
if (typeof window !== 'undefined') {
  let was = isLandLow();
  window.addEventListener?.('resize', () => {
    const turned = !was && isLandLow();
    was = isLandLow();
    if (!turned || !landFit?.[1].isConnected) return;
    fitDone = null; // 前に横だったときに送った問題でも、縦から戻ったら送り直す
    fitOnce(...landFit);
  });
}
// 選択肢の早押しの、横向きの低い画面での並べ方と送り（2027-01-01。並べ方は style.css の「選択肢の早押し」= .land-pick）。盤を作るたびに呼ぶ。
// 送るのは、まだ答えていない人（todo）の問題が出たときと、答え合わせ（shown）になったときの1回ずつ。問題の札の上から、盤のいちばん下まで
export function landPick(key, wrap, todo, shown) {
  wrap.classList.add('land-pick');
  if (todo || shown) fitLand(shown ? `${key}:shown` : key, wrap.querySelector('.kj-card, .fl-card'), wrap);
}
export function landCap(boardW, ratio, share = 0.6) {
  if (!isLandLow()) return Infinity;
  return Math.max(160, Math.min(boardW * share, (window.innerHeight - adHigh() - 12) / ratio));
}

export function timeBar(key, limit, { secs = false } = {}) {
  const bar = document.createElement('div');
  bar.className = 'pt-timebar';
  const fill = document.createElement('div');
  bar.append(fill);
  const num = secs ? document.createElement('div') : null;
  if (num) num.className = 'pt-secs';
  // 前と同じ値は書かない（毎回書くと、長い帯（15パズル早解きの3分など）でも1秒に60回ページの組み直しが起き、遅いスマホで重くなる。
  // 2026-11-14 本人の報告「15パズルで友人の動作がとても重い」から。Claude の判断）
  let was = '';
  const tick = () => {
    if (!bar.isConnected && bar.dataset.started) return;
    bar.dataset.started = '1';
    const left = Math.max(0, 1 - since(key) / limit);
    // 残り時間の帯の終わり（2026-11-09 本人の選択。本人の指示で控えめに）: 残り5秒で帯がゆっくり小さく脈打ち、帯の右上に秒の数字を小さく出す。
    // 8秒より短い帯は、ほとんどの間ずっと脈打ってしまうので出さない（Claude の判断）。秒を字で出す帯（secs）は数字を重ねない
    const leftMs = left * limit;
    const hurry = limit >= 8000 && left > 0 && leftMs <= 5000;
    const w = (left * 100).toFixed(1);
    const sec = Math.ceil(leftMs / 1000);
    const now = `${w}|${sec}|${hurry}`;
    if (now !== was) {
      was = now;
      fill.style.width = w + '%';
      bar.classList.toggle('low', left < 0.3);
      bar.classList.toggle('hurry', hurry);
      if (!num) bar.dataset.sec = hurry ? String(sec) : '';
      if (num) {
        num.textContent = `残り ${sec}秒`;
        num.classList.toggle('low', left < 0.3);
      }
    }
    if (left > 0) requestAnimationFrame(tick);
  };
  tick();
  if (!num) return bar;
  const box = document.createElement('div');
  box.append(bar, num);
  return box;
}

// だれかが解いたあと「after ミリ秒で締め切る」ゲーム（迷路早抜け・15パズル早解き）の帯と、ホストが締め切るまでの時間。
// どちらも「after」と「もとの制限時間 limit までの残り」の短いほう（制限時間を過ぎた答えは受け付けないので、帯が残っていても着けなくなっていた。
// 2026-10-29 Codex の点検の指摘。本人承認）。key は問題の since の鍵。残りは同じ速さで減るので、どちらの帯を出すかは途中で入れ替わらない
export function afterBar(key, limit, after) {
  return after - since(key + ':after') <= limit - since(key) ? timeBar(key + ':after', after, { secs: true }) : timeBar(key, limit, { secs: true });
}
// ホストが締め切るのは、after にも制限時間と同じ猶予 grace を足した時刻（猶予が無いと、ゲストの画面で after の最後に送った手（15パズルの部分点は1秒おいて送る）が届く前に締め切られた。
// 2026-11-25 の Codex の点検のあと本人が推奨を承認。帯と手を止める時刻は after のまま）
export const afterMs = (key, limit, after, grace) => Math.round(Math.min(after + grace, Math.max(0, limit + grace - since(key))));
// だれかが解いたあとの短い帯（afterBar）が0になったか。なったら答え・CPU の手を送らない（上の猶予の間に新しく押した答えが点になっていた。2026-11-26 の Codex の点検）。
// 帯をまだ出していない（だれも解いていない）ときは false（ここで時計を始めない）
export const afterOver = (key, after) => seen(key + ':after') && since(key + ':after') >= after;
// 答えを受け付けなくなる（制限時間か短い帯が0になる）までの残り。早押しの「時間切れ！」を出す時計に使う（前は制限時間だけを見て、短い帯が0になってもボタンが押せる見た目のままだった）
export const untilOver = (key, limit, after) => Math.max(0, Math.min(limit - since(key), seen(key + ':after') ? after - since(key + ':after') : Infinity));
// 「時間切れ！」の形にする（押す所 box の中のボタンを押せなくし、案内 note を替える）。まだ答えていない人の画面で、盤を作るたびに呼ぶ（答えた人・観戦・答えを見せる場面では呼ばない）。
// left = 受け付けなくなるまでの残り（短い帯のあるゲームは untilOver）。残りがあれば時計を掛け、もう0なら（時間切れのあとに、ほかの人の答えが届いて作り直された など）その場で同じ形にする。
// 時計だけだと、作り直されたときに案内が「4つから1つ選んでください」などへ戻る（2026-12-26 の見直し）。送ったあと（data-sent の印）と、外れた画面では何もしない。also = ボタンのほかに塗る所
export function timeUp(box, note, left, also = null) {
  const cut = () => {
    if (box.dataset.sent || box.querySelector('[data-sent]')) return;
    box.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    also?.();
    note.textContent = '時間切れ！';
  };
  if (left <= 0) cut();
  else setTimeout(() => { if (box.isConnected) cut(); }, left);
}

export const secText = (ms) => (ms / 1000).toFixed(2) + '秒';

// 早押しの速さの線（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 1問ごとの答えを見せる場面で、正解した人の押した速さ（各自の端末で測った ms）を
// 1本の線の上に点で並べる。正解しなかった人（まちがえた・押さなかった）は線の右の外に点線の丸で並べる（理由の字は出さない）。
// solved[p] = 正解した人の ms（ほかは null）。key = その問題の since の鍵（描き直しても点が出る動きを続きから見せる）。
// Claude の判断: 線の長さは「いちばん遅い正解の 1.2倍」を 0.5秒単位で切り上げた長さ（最短1秒。制限時間にすると点が左に固まるため）。
// 点が出る順は速い順で、出るまでの間は押した速さに比例（最後の点が 0.9秒ごろ）。名前は上下交互に出し、近い速さで重なるときは空いている段へ移す（spreadNames）。
// 置き場所は各ゲームの下の段の一番下（ボタンを押し下げないように）。動きを減らす設定の端末では出た形で出す
// 名前を4つの段（線の上・下と、その外側）に、重ならないように置く（2026-12-23。上下交互だけだと、3人以上が近い速さのとき1人目と3人目が重なって読めなかった）。
// 左から順に、いつもの段 → 反対側 → 外側の段の順で空いている所を探し、どこも空いていなければいちばん重なりの少ない段に置く。線の端からはみ出す名前は内側へ寄せる
function spreadNames(axis) {
  const W = axis.clientWidth, PAD = 28, ends = [-Infinity, -Infinity, -Infinity, -Infinity]; // 上・下・上の外・下の外の、置いた名前の右端
  const pins = [...axis.querySelectorAll('.sl-pin')];
  let full = false;
  pins.forEach((pin, i) => {
    const nm = pin.querySelector('.sl-nm'), half = nm.offsetWidth / 2, x = (parseFloat(pin.style.left) / 100) * W;
    const cx = Math.min(Math.max(x, half - PAD), W + PAD - half);
    if (cx !== x) nm.style.marginLeft = `${cx - x}px`;
    const side = i % 2, order = [side, 1 - side, side + 2, 3 - side];
    const k = order.find((r) => ends[r] + 4 <= cx - half) ?? (full = true, order.reduce((a, b) => (ends[b] < ends[a] ? b : a)));
    ends[k] = Math.max(ends[k], cx + half);
    pin.classList.toggle('up', k % 2 === 0);
    pin.classList.toggle('down', k % 2 === 1);
    pin.classList.toggle('far', k > 1);
    if (k === 3) axis.classList.add('deep');
  });
  if (full && pins.length > 4) spreadSix(axis, pins, W, PAD);
}
// 5人以上で、4つの段に入り切らないときは6つの段にする（2027-01-02。重ねて置くと読めないため）。
// 速い順に 上・下・上の外・下の外・そのまた外 と1人ずつ配り、7人目からはまた上の段から。同じ段に来るのは多くて2人（部屋は10人まで）なので、左右へよければ全員が同じ速さでも入る。1人の幅は段の半分まで。
// 横向きの低い画面では、8人までは4つの段に2人ずつ（下に「正解しなかった人」の段も出るので、6つにすると画面からはみ出す）
function spreadSix(axis, pins, W, PAD) {
  const R = isLandLow() && pins.length < 9 ? 4 : 6;
  axis.classList.toggle('tall', R === 6);
  const names = pins.map((pin) => pin.querySelector('.sl-nm')), lo = -PAD, hi = W + PAD;
  for (const nm of names) nm.style.maxWidth = `${Math.floor((hi - lo - 4) / 2)}px`;
  const at = names.map((nm, i) => { const half = nm.offsetWidth / 2, x = (parseFloat(pins[i].style.left) / 100) * W; return { x, half, cx: Math.min(Math.max(x, lo + half), hi - half) }; });
  at.slice(R).forEach((b, i) => { // 同じ段の2人（左 a・右 b）。重なる分を半分ずつよけ、線の端からはみ出すなら内側へ
    const a = at[i], over = a.cx + a.half + 4 - (b.cx - b.half);
    if (over <= 0) return;
    a.cx = Math.min(Math.max(a.cx - over / 2, lo + a.half), hi - b.half * 2 - 4 - a.half);
    b.cx = a.cx + a.half + 4 + b.half;
  });
  pins.forEach((pin, i) => {
    const r = i % R;
    names[i].style.marginLeft = `${at[i].cx - at[i].x}px`;
    pin.classList.toggle('up', r % 2 === 0);
    pin.classList.toggle('down', r % 2 === 1);
    pin.classList.toggle('far', r === 2 || r === 3);
    pin.classList.toggle('far2', r > 3);
  });
}
export function speedLine(o, solved, key) {
  const box = document.createElement('div');
  box.className = 'speed-line';
  const hits = solved.map((ms, p) => ({ p, ms })).filter((x) => typeof x.ms === 'number').sort((a, b) => a.ms - b.ms || a.p - b.p);
  const outs = solved.map((ms, p) => (typeof ms === 'number' ? -1 : p)).filter((p) => p >= 0);
  const span = Math.max(1000, Math.ceil(((hits.at(-1)?.ms ?? 0) * 1.2) / 500) * 500);
  const name = (p) => (p === o.me && !o.watching ? 'あなた' : o.names?.[p] ?? `プレイヤー${p + 1}`);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const t = since(key + ':speed');
  const axis = document.createElement('div');
  axis.className = 'sl-axis';
  for (const v of [0, span / 2, span]) {
    const tick = document.createElement('span');
    tick.className = 'sl-tick';
    tick.style.left = (v / span) * 100 + '%';
    tick.textContent = (v / 1000).toFixed(1) + '秒';
    axis.append(tick);
  }
  const last = hits.at(-1)?.ms || 1;
  hits.forEach((x, i) => {
    const pin = document.createElement('span');
    pin.className = 'sl-pin ' + (i % 2 ? 'down' : 'up') + (i === 0 ? ' first' : '');
    pin.style.left = (x.ms / span) * 100 + '%';
    pin.style.background = SEAT_COLORS[x.p % SEAT_COLORS.length];
    if (!still) pin.style.animationDelay = `${(x.ms / last) * 900 - t}ms`;
    const nm = document.createElement('span');
    nm.className = 'sl-nm';
    nm.textContent = `${name(x.p)} ${(x.ms / 1000).toFixed(2)}`;
    pin.append(nm);
    axis.append(pin);
  });
  box.append(axis);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (axis.isConnected) spreadNames(axis); }); // 描かれる前に、実際の幅で並べ直す
  if (outs.length) {
    const rest = document.createElement('div');
    rest.className = 'sl-outs';
    for (const p of outs) {
      const s = document.createElement('span');
      s.className = 'sl-out';
      s.style.setProperty('--c', SEAT_COLORS[p % SEAT_COLORS.length]);
      s.textContent = name(p);
      rest.append(s);
    }
    box.append(rest);
  }
  return box;
}

// 席ごとの色（10人ぶん。最初の4つは --p0〜--p3 と同じ）。迷路早抜け・すごろくのコマ。どのスキンでも変えない
export const SEAT_COLORS = ['#d9643a', '#2f6fb3', '#2e9a52', '#8a4fc0', '#d4a20c', '#d24a8c', '#1a9aa0', '#7a5a3a', '#5a6470', '#9acd32'];
export { esc };

// 開票を1票ずつ見せる（2026-11-16 の UI・UX の7回目。本人の選択で、見本より速く。party-games.md の「ワードウルフ」「人狼」）。
// box = 名前の札が並んだ要素（.cc-opps）、chips[p] = p の札、votes = [[入れた人, 入れられた人], …]（この順に1本ずつ引く）。
// 札から札へ曲がった矢印を引き、矢印が届くたびに入れられた人の札の右上の数が1つ増える。
// 盤は描き直しのたびに作り直されるので、引き始めた時刻を key ごとに覚え、引いている間に描き直したら続きから引く（cards.js の turnUp と同じ考え）。
// fresh = 新しく届いた手で開票になった（読み込み直し・あとから見た人には引き終わった形で出す）。矢印は開票の結果を見せている間ずっと残す。
// 札に当たらない票（ワードウルフの「ウルフはいない」）は呼ぶ側で除く。動きを減らす設定の端末では引き終わった形で出す
// 名前の札から札への矢印の形（開票の矢印と、話し合いの間の指さしで使う）。r0 は矢印を描く入れ物の場所。線と頭の2つの path を返す（札が無ければ null）
function arrowShape(r0, from, to) {
  const a = from?.getBoundingClientRect(), z = to?.getBoundingClientRect();
  if (!a || !z) return null;
  const x1 = a.left + a.width / 2 - r0.left, y1 = a.top + a.height / 2 - r0.top;
  const x2 = z.left + z.width / 2 - r0.left, y2 = z.top + z.height / 2 - r0.top;
  const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L;
  // 札の真ん中からでなく、ふちのあたりから出してふちのあたりで止める（横に並んだ札が多いので、横は札の幅の半分ほど）
  const cut = (r) => Math.min(Math.abs(ux) > 0.01 ? r.width / 2 / Math.abs(ux) : Infinity, Math.abs(uy) > 0.01 ? r.height / 2 / Math.abs(uy) : Infinity) * 0.8;
  const sx = x1 + ux * cut(a), sy = y1 + uy * cut(a), ex = x2 - ux * (cut(z) + 2), ey = y2 - uy * (cut(z) + 2);
  const bend = Math.min(60, L * 0.28); // 右へ向かう矢印は上へ、左へ向かう矢印は下へふくらむ（行き違いの2本が重ならない）
  const mx = (sx + ex) / 2 + uy * bend, my = (sy + ey) / 2 - ux * bend;
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`);
  const g = Math.atan2(ey - my, ex - mx), s = 8;
  const h = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  h.setAttribute('d', `M${ex.toFixed(1)} ${ey.toFixed(1)} L${(ex - s * Math.cos(g - 0.45)).toFixed(1)} ${(ey - s * Math.sin(g - 0.45)).toFixed(1)} L${(ex - s * Math.cos(g + 0.45)).toFixed(1)} ${(ey - s * Math.sin(g + 0.45)).toFixed(1)}Z`);
  return [p, h];
}

// 話し合いの間の指さし（2026-11-18 本人の選択。room.md「UI・UX の9回目」・party-games.md の「UI・UX の9回目」）: ワードウルフ・人狼の話し合いの間、
// ほかの人の名前の札を押すと「この人が怪しい」の矢印がみんなの画面に出る。投票には数えない。何度でも向け直せて、同じ札をもう一度押すと下ろす。
// 手の一覧に入れず、送りっぱなし（o.stream）で { pt: key, to }（to = -1 は下ろした）を送る。届かないことがあるので、話し合いを初めて描いた端末は
// { pt: key, ask: 1 } を送り、受け取った人は自分の向きをもう一度送る。key（どの話し合いか）が替わったら全部消す（投票が始まると呼ばれなくなり、矢印も消える）。
// Claude の判断: 矢印は投票の赤と見分けるため点線で、指した人ごとの色にしない（人の色を持たないゲームのため）。入れられた人の札に 👉 と数。
// 動きを減らす設定の端末でも矢印は出す（引く動きだけ止める）
const point = { key: null, to: new Map(), draw: null, asked: null, me: null, o: null, can: null };
// 指さしの矢印の形: 札の上のふちから出て、札の上を越える弧で相手の札の上のふちに下りる（名前の札は横に並んでとなりどうしが多く、
// 開票の矢印のように横のふちから出すと、すき間が狭くてほとんど見えないため）。右へ向かう矢印と左へ向かう矢印は高さと出る位置をずらす
function pointShape(r0, from, to) {
  const a = from?.getBoundingClientRect(), z = to?.getBoundingClientRect();
  if (!a || !z) return null;
  const right = z.left > a.left;
  const shift = right ? 6 : -6;
  const sx = a.left + a.width / 2 + shift - r0.left, sy = a.top - r0.top + 2;
  const ex = z.left + z.width / 2 - shift - r0.left, ey = z.top - r0.top - 1;
  const lift = 18 + Math.min(40, Math.abs(ex - sx) * 0.12) + (right ? 0 : 10);
  const mx = (sx + ex) / 2, my = Math.min(sy, ey) - lift;
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`);
  const g = Math.atan2(ey - my, ex - mx), s = 8;
  const h = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  h.setAttribute('d', `M${ex.toFixed(1)} ${ey.toFixed(1)} L${(ex - s * Math.cos(g - 0.45)).toFixed(1)} ${(ey - s * Math.sin(g - 0.45)).toFixed(1)} L${(ex - s * Math.cos(g + 0.45)).toFixed(1)} ${(ey - s * Math.sin(g + 0.45)).toFixed(1)}Z`);
  return [p, h];
}
export function pointTalk(key, me, o, box, chips, canPoint) {
  if (point.key !== key) Object.assign(point, { key, to: new Map(), draw: null });
  Object.assign(point, { me, o, can: canPoint });
  for (const [p, to] of point.to) if (!canPoint(p) || !canPoint(to)) point.to.delete(p); // 部屋を出た・やられた人の矢印は外す
  box.classList.add('va-box');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'va-svg pt-svg');
  svg.setAttribute('aria-hidden', 'true');
  box.append(svg);
  point.svg = svg;
  const drawn = new Map(); // 前に描いた矢印（向きが変わった矢印だけ引く動きを付ける）
  const draw = () => {
    if (!svg.isConnected) return;
    const r0 = box.getBoundingClientRect();
    if (!r0.width) return;
    svg.setAttribute('viewBox', `0 0 ${r0.width} ${r0.height}`);
    svg.innerHTML = '';
    const count = new Map();
    for (const [from, to] of point.to) {
      count.set(to, (count.get(to) ?? 0) + 1);
      const shape = pointShape(r0, chips[from], chips[to]);
      if (!shape) continue;
      const [p, h] = shape;
      p.setAttribute('class', 'va-line pt-line' + (from === me ? ' mine' : ''));
      h.setAttribute('class', 'va-head pt-head' + (from === me ? ' mine' : ''));
      svg.append(p, h);
      if (drawn.get(from) !== to && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
        h.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
      }
    }
    drawn.clear();
    for (const [from, to] of point.to) drawn.set(from, to);
    chips.forEach((c, p) => {
      c.querySelector('.pt-cnt')?.remove();
      const n = count.get(p);
      if (!n) return;
      const b = document.createElement('span');
      b.className = 'pt-cnt';
      b.textContent = `👉${n}`;
      c.append(b);
    });
  };
  point.draw = draw;
  for (const [p, c] of chips.entries()) {
    if (p === me || me === null || !canPoint(me) || !canPoint(p)) continue;
    c.classList.add('pt-can');
    c.tabIndex = 0;
    c.setAttribute('role', 'button');
    c.setAttribute('aria-label', `${c.querySelector('.cc-opp-name')?.textContent ?? ''}を指さす（投票には数えない）`);
    const go = (e, down) => {
      if (down.target.closest('button')) return; // 札の中のボタン（人狼の推理のメモ）は今までどおり
      if (point.key !== key || !point.svg.isConnected || !point.can(p)) return; // 話し合いが終わった・その人が抜けた
      const on = point.to.get(me) !== p;
      if (on) point.to.set(me, p); else point.to.delete(me);
      point.o.stream?.({ pt: key, to: on ? p : -1 });
      point.draw(); // 押している間にほかの人の言葉が届くと札ごと作り直されるので、いまの札に描く
    };
    tapUp(c, go);
    c.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === c) { e.preventDefault(); go(e, e); } });
  }
  draw();
  requestAnimationFrame(draw);
  let w = box.clientWidth;
  const ro = new ResizeObserver(() => { if (!svg.isConnected) { ro.disconnect(); return; } if (box.clientWidth !== w) { w = box.clientWidth; draw(); } });
  ro.observe(box);
  // あとから来た・読み込み直した人は、いまの向きを聞く（読み込み直した直後はまだ中継サーバーにつながっていないことがあるので、少しあとに2回聞き直す）
  if (point.asked !== key) {
    point.asked = key;
    for (const ms of [0, 1500, 4000]) setTimeout(() => { if (point.key === key) point.o?.stream?.({ pt: key, ask: 1 }); }, ms);
  }
}
// 届いた指さし（ゲームの onStream から呼ぶ）。指さしの知らせなら true
export function pointStream(d, from) {
  if (typeof d?.pt !== 'string') return false;
  if (d.pt !== point.key || !point.can) return true;
  const ok = (p) => Number.isInteger(p) && p >= 0 && point.can(p);
  if (d.ask) { // 聞かれたら（観戦の人からでも）、知っている矢印を全部送る（聞いた人が読み込み直す前に指していた矢印も、それで戻る）
    if (point.to.size) point.o?.stream?.({ pt: point.key, all: [...point.to] });
    return true;
  }
  if (Array.isArray(d.all)) { // 聞いた答え: まだ知らない人の矢印だけ足す（自分で知っている新しい向きを古い答えで上書きしない）
    for (const x of d.all.slice(0, 20)) if (Array.isArray(x) && ok(x[0]) && ok(x[1]) && x[0] !== x[1] && !point.to.has(x[0])) point.to.set(x[0], x[1]);
    point.draw?.();
    return true;
  }
  if (!ok(from) || !Number.isInteger(d.to) || d.to === from || (d.to >= 0 && !ok(d.to))) return true;
  if (d.to < 0) point.to.delete(from); else point.to.set(from, d.to);
  point.draw?.();
  return true;
}

const VOTE_STEP = 330; // 1票ごとの間（見本は 800ms。本人の「もっとはやく」から Claude が決めた）
const VOTE_DRAW = 260; // 1本の矢印を引く長さ
const voteAt = new Map();
export function voteArrows(box, chips, votes, key, fresh) {
  const now = Date.now();
  if (fresh && !voteAt.has(key) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    voteAt.set(key, now);
    if (voteAt.size > 50) voteAt.delete(voteAt.keys().next().value);
  }
  const start = voteAt.get(key) ?? -Infinity;
  box.classList.add('va-box');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'va-svg');
  svg.setAttribute('aria-hidden', 'true');
  box.append(svg);
  // 入れられた人の札の数
  const badge = new Map();
  votes.forEach(([, to], i) => {
    if (!chips[to]) return;
    if (!badge.has(to)) {
      const b = document.createElement('span');
      b.className = 'va-cnt';
      chips[to].append(b);
      badge.set(to, { b, at: [] });
    }
    badge.get(to).at.push(i * VOTE_STEP + VOTE_DRAW);
  });
  const t = now - start;
  for (const { b, at } of badge.values()) {
    const put = (n, bump) => {
      b.textContent = n;
      b.hidden = !n;
      if (bump) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    };
    put(at.filter((x) => x <= t).length, false);
    at.filter((x) => x > t).forEach((x, k, rest) => setTimeout(() => { if (b.isConnected) put(at.length - rest.length + k + 1, true); }, x - t));
  }
  const draw = () => {
    const t = Date.now() - start;
    const r0 = box.getBoundingClientRect();
    if (!r0.width) return;
    svg.setAttribute('viewBox', `0 0 ${r0.width} ${r0.height}`);
    svg.innerHTML = '';
    votes.forEach(([from, to], i) => {
      const shape = arrowShape(r0, chips[from], chips[to]);
      if (!shape) return;
      const [p, h] = shape;
      p.setAttribute('class', 'va-line');
      h.setAttribute('class', 'va-head');
      svg.append(p, h);
      const d = i * VOTE_STEP - t; // この矢印を引き始めるまで（負なら引き始めてからの時間）
      if (d + VOTE_DRAW <= 0) return; // もう引き終わった
      const len = p.getTotalLength();
      p.style.cssText = `stroke-dasharray:${len};--len:${len};animation-delay:${d}ms`;
      p.classList.add('va-anim');
      h.style.animationDelay = `${d + VOTE_DRAW}ms`;
      h.classList.add('va-anim');
    });
  };
  // 札が並び終わってから測る（呼ぶ側が box を画面に入れたあとに呼ぶ。入れる前に呼ばれても、次の描き替えで測り直す）
  draw();
  if (!svg.childNodes.length) requestAnimationFrame(draw);
  let w = box.clientWidth;
  const ro = new ResizeObserver(() => { if (!svg.isConnected) { ro.disconnect(); return; } if (box.clientWidth !== w) { w = box.clientWidth; draw(); } });
  ro.observe(box);
}

// 一斉に裏返して見せる（2026-11-16 の UI・UX の7回目。本人の選択。かぶったら0点・以心伝心・兵の振り分け）。
// 全員が決めて見せ合う場面になったら、伏せた札が少し間をおいて同時にぱたっと返り、そのあとで結果（点・まとまり）が出る。
// flipTimes(root, key, fresh) が始めた時刻を key ごとに覚え（描き直しても続きから。読み込み直し・あとから見た人には返し終わった形）、
// root に CSS の変数 --fd（札が返り始めるまで）・--fa（結果を出すまで）を置く。返す物は flipCard で作り、あとで出す物には class="flip-after" を付ける。
// 秒数は Claude の判断（伏せたまま見せる 0.35秒・返すのに 0.45秒）。動きを減らす設定の端末では style.css が止める
export const FLIP_WAIT = 350;
export const FLIP_TURN = 450;
export const FLIP_AFTER = FLIP_WAIT + FLIP_TURN; // 結果を出すまで（点数の札の gainDelay に渡す）
const flipAt = new Map();
export function flipTimes(root, key, fresh) {
  const now = Date.now();
  if (fresh && !flipAt.has(key)) {
    flipAt.set(key, now);
    if (flipAt.size > 50) flipAt.delete(flipAt.keys().next().value);
  }
  const t = Math.min(1e7, now - (flipAt.get(key) ?? -Infinity));
  root.style.setProperty('--fd', `${FLIP_WAIT - t}ms`);
  root.style.setProperty('--fa', `${FLIP_WAIT + FLIP_TURN - t}ms`);
}
// 伏せた札1枚。face = 表の字、name = 下に出す名前、dup = かぶった（返ったあとで揺れる）
export function flipCard(face, name, dup = false) {
  const d = document.createElement('div');
  d.className = 'flip-card' + (dup ? ' dup' : '');
  d.innerHTML = '<div class="fc-in"><div class="fc-face fc-back"></div><div class="fc-face fc-front"></div></div><div class="fc-name"></div>';
  d.querySelector('.fc-front').textContent = face;
  d.querySelector('.fc-name').textContent = name;
  return d;
}

// 役とお題は、押している間だけ見える（2026-11-24 本人の選択。UI・UX の11回目。party-games.md）: 同じ部屋に集まって遊ぶとき、となりの人に見えないように。
// 端末ごとの設定（localStorage の bg-hold-see。最初は今までどおり出したまま）。札の右上のボタンで切り替える。
// 札は描き直しのたびに作り直されるので、押している最中かどうかはここで覚える（押したまま描き直されても見えたままにする）。
const HOLD_KEY = 'bg-hold-see';
let holdOn = (() => { try { return typeof localStorage !== 'undefined' && localStorage.getItem(HOLD_KEY) === '1'; } catch { return false; } })();
let holding = false;
let holdPid = null; // 札を押している指の番号（ほかの指を離しても隠さない。2026-11-24 の2回目の Codex の点検）
let holdCard = null;
if (typeof window !== 'undefined') {
  for (const k of ['pointerup', 'pointercancel', 'blur']) {
    window.addEventListener(k, (e) => {
      if (k !== 'blur' && holding && e.pointerId !== holdPid) return;
      holding = false;
      holdPid = null;
      if (holdCard?.isConnected && holdOn) holdCard.classList.add('hold-shut');
    });
  }
}
export function holdToSee(card) {
  const tgl = document.createElement('button');
  tgl.type = 'button';
  tgl.className = 'hold-tgl';
  const tip = document.createElement('div');
  tip.className = 'hold-tip';
  tip.textContent = '押している間だけ見えます';
  const set = () => {
    tgl.textContent = holdOn ? '👁 いつも見せる' : '🙈 かくす';
    card.classList.toggle('hold', holdOn);
    card.classList.toggle('hold-shut', holdOn && !holding);
  };
  tgl.onpointerdown = (e) => e.stopPropagation();
  tgl.onclick = (e) => {
    e.stopPropagation();
    holdOn = !holdOn;
    try { localStorage.setItem(HOLD_KEY, holdOn ? '1' : '0'); } catch { /* 覚えられなくても遊べる */ }
    set();
  };
  // 2本目の指で押しても、最初に押した指の番号のまま（上書きすると、2本目を離しただけで隠れた。2026-11-25 の Codex の点検）
  card.addEventListener('pointerdown', (e) => { if (!holdOn) return; if (!holding) holdPid = e.pointerId; holding = true; card.classList.remove('hold-shut'); });
  card.addEventListener('contextmenu', (e) => { if (holdOn) e.preventDefault(); }); // 長押しのメニューを出さない
  card.append(tip, tgl);
  holdCard = card;
  set();
}

// だれかが脱落したら「のこり◯人」（2026-11-24 本人の選択「文字を透過させる」。UI・UX の11回目。action-games.md・quick-games.md）: 生き残りを競う遊びで、
// 生きている人の数が減った瞬間に、盤のまん中へ半透明の大きな字を1秒ほど出す。最後の1人（決着）では出さない。途中から開いた画面は、最初の1回は覚えるだけ。
// 盤は描き直しで中身が消えるので、字は body に置いて盤のまん中の位置に重ねる。
const leftSeen = new Map(); // 対局の鍵 → 前に見た数（いまの対局の分だけ持つ）
let leftEl = null; // いま出ている「のこり◯人」の字
// dark は、盤の地が暗いゲーム（2色爆弾・弾幕回避）が渡す: 白い字にする（暗い字は暗い地でほぼ読めなかった。2026-12-26）
export function leftFlash(host, key, alive, dark = false) {
  const prev = leftSeen.get(key);
  leftSeen.clear();
  leftSeen.set(key, alive);
  if (prev === undefined || alive >= prev || typeof document === 'undefined') return;
  leftEl?.remove(); // 続けて減ったら前の字は消して、新しい数だけ出す（重なっていた。2026-11-24 の2回目の Codex の点検）。決着（1人以下）のときも前の字を消す（「のこり2人」が残った。2026-11-25 の Codex の点検）
  leftEl = null;
  if (alive < 2) return;
  const r = host.getBoundingClientRect();
  if (!r.width) return;
  const d = document.createElement('div');
  leftEl = d;
  d.className = 'left-flash' + (dark ? ' on-dark' : '');
  d.textContent = 'のこり ' + alive + '人';
  d.style.left = (r.left + r.width / 2) + 'px';
  d.style.top = Math.max(60, Math.min(window.innerHeight - 60, r.top + r.height / 2)) + 'px';
  document.body.append(d);
  setTimeout(() => d.remove(), 1300);
}

// 始まる前に名前の札がチームへ分かれる（2026-11-24 本人の選択「2回光る演出のみ消す」。UI・UX の11回目。action-games.md）: チームで分かれる遊びの「よーい」の間、
// 全員の名前の札がまん中から自分のチームの側へ滑り、チームの色になる（味方を光らせる動きは付けない）。対局ごとに1回だけ。
// 盤は描き直しで中身が消えるので、札は body に置いて盤の上に重ねる（押せない。2.6秒で消える）。点数の札に重ならないよう、盤の上から3割ほど下げる。
const TEAM_INTRO = [['#e04b3c', '#fff', '赤'], ['#f4f4f4', '#333', '白'], ['#2f6fb3', '#fff', '青']];
let introKey = null;
export function teamIntro(host, key, o, n, teamOf, k) {
  if (introKey === key || typeof document === 'undefined') return;
  introKey = key;
  const start = () => {
    if (introKey !== key) return;
    if (document.querySelector('.vs-fx')) { setTimeout(start, 100); return; } // 顔合わせの幕（main.js）の裏で終わらないように、消えてから
    const r = host.getBoundingClientRect();
    if (!r.width) return;
    const box = document.createElement('div');
    box.className = 'team-intro';
    box.style.cssText = 'left:' + r.left + 'px;top:' + (Math.max(0, r.top) + Math.min(r.height * 0.3, 170)) + 'px;width:' + r.width + 'px;';
    const rows = Array(k).fill(0);
    const chips = [];
    for (let p = 0; p < n; p++) {
      const t = teamOf(p);
      const c = document.createElement('div');
      c.className = 'team-chip';
      c.textContent = p === o.me && !o.watching ? 'あなた' : cutName(o.names?.[p], 8);
      c.style.top = (rows[t] * 34) + 'px';
      c.style.left = '50%';
      rows[t] += 1;
      box.append(c);
      chips.push([c, t]);
    }
    box.style.height = (Math.max(...rows) * 34) + 'px';
    document.body.append(box);
    setTimeout(() => {
      for (const [c, t] of chips) {
        c.style.left = (((t + 0.5) / k) * 100) + '%';
        c.style.background = TEAM_INTRO[t][0];
        c.style.color = TEAM_INTRO[t][1];
        c.dataset.team = TEAM_INTRO[t][2];
      }
    }, 350);
    setTimeout(() => box.classList.add('bye'), 2300);
    setTimeout(() => box.remove(), 2650);
  };
  requestAnimationFrame(start);
}
export function endTeamIntro() {
  introKey = null;
  if (typeof document !== 'undefined') document.querySelector('.team-intro')?.remove();
}

// 答えを見せる間の早送り（2026-11-26 の UI・UX の13回目。puzzle-games.md）: いちばん速かった人の動かし方・答えの手順などを、答えを見せる間（多くは4秒）に早送りで見せる。
// key ごとに見せ始めた時刻を覚え（since）、描き直しても続きから動かす（あとから開いた画面は、開いた時から）。
// n 段を ms ミリ秒で流し（wait ミリ秒おいてから）、paint(k) を k = 0〜n で呼ぶ（k はここまで見せた段の数。同じ k では続けて呼ばない）。
// el が画面から外れたら止める（最初の1回は、まだ画面に付いていない el でも描く）。動きを減らす設定の端末では、すぐ最後の段（k = n）だけ描く。
// 新しく届いた手で同じ key の早送りを始めるときに呼ぶ（もう一度遊んで同じ回・同じ手になると key が前の対局と同じになり、前の時刻のまま動かなかった。2026-11-26 の Codex の点検）
export const restartReplay = (key) => { shownAt.delete('replay:' + key); };
export function replaySteps(key, el, n, ms, paint, wait = 300) {
  const tk = 'replay:' + key;
  let last = -1;
  const tick = () => {
    if (last >= 0 && !el.isConnected) return;
    const t = since(tk) - wait;
    const k = quiet() || n <= 0 ? n : Math.max(0, Math.min(n, Math.floor((t / ms) * n)));
    if (k !== last) { last = k; paint(k); }
    if (k < n) setTimeout(tick, Math.max(16, Math.min(80, ms / n)));
  };
  tick();
}
