// 2026-12-31 の見直しの直し（組 press）の確認（node tools/probes/review1231-press-logic.mjs。15秒ほど）。
//   押している間にほかの人の手で盤が作り直されても、ボタンが1回だけ効く（ゲーム・場面・ボタンの字の表。2026-12-31 の2巡目で、指さし・メモ・迷路などを足した）・闇鍋のにおいの番号・長い名前の字の幅・重さの手番の帯の数。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で本物のゲームを動かす。1行ずつ OK / NG を出し、NG があれば終了コード 1。
//   盤が下へずれないか（本物のブラウザで測る寸法）は review1231-press.mjs。
import { load, clock, advance, fire, stat, mkBoard, clearTimers, El, rootDoc } from './tenken1224-i-dom.mjs';

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${more}`}`); };
let x0 = 11; // 乱数の種を固定する
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
let asks = 0; globalThis.confirm = () => { asks += 1; return false; }; // askSure（確かめの小窓）の代わり
const { GAMES } = await load('index');
const NAMES = ['ぼく', 'さくら', 'たろう', 'はな', 'けん', 'りん'];
const key = (e) => fire(e, 'click', { detail: 0 }); // キーボードで押す

// 1つのゲームを席 me の画面で動かす小さな部屋。CPU は動かさず、手は put で入れる。next はほかの人の次の手（無ければ、応答なし などでの描き直しだけ）
let seed = 300; // 種は毎回変える（ゲームは種ごとに「画面に出た時刻」を覚えるため）
class Room {
  constructor(id, { n = 4, rules = {}, me = 0, look = {} } = {}) {
    clearTimers(); clock.t += 1e6; asks = 0; this.streams = [];
    this.g = GAMES[id]; this.n = n; this.me = me; this.rules = { ...Object.fromEntries((this.g.settings ?? []).map((x) => [x.key, x.def])), ...rules }; this.look = look; this.sent = [];
    this.s = this.start(); this.root = mkBoard(); this.draw(true);
  }
  start() { return this.g.multi ? this.g.init(this.n, ++seed, { rules: this.rules, prev: null, cpus: this.look.cpus ?? [], names: NAMES.slice(0, this.n) }) : this.g.init({ rules: this.rules, seed: ++seed }); }
  can(p) { return !this.g.result(this.s) && (this.g.multi ? this.g.canAct(this.s, p) : this.g.turn(this.s) === p); }
  bot(p) { const m = this.g.cpu(this.s, p, this.rules, 0); return this.g.multi ? { ...m, p } : m; } // CPU の手（盤のゲームの手には席を付けない）
  play(stop) { while (!stop(this.s)) this.s = this.g.apply(this.s, this.bot([...Array(this.n).keys()].find((p) => this.can(p)))); this.draw(true); return this; }
  draw(fresh = false) {
    const f = Array(this.n).fill(false);
    this.g.render(this.root, this.s, { canMove: this.can(this.me), gk: 'k', onMove: (m) => this.sent.push(m), me: this.me, names: NAMES.slice(0, this.n), cpu: f, sub: f, away: f, hidden: f, watching: false, stream: (d) => this.streams.push(d), fresh, rules: this.rules, ...this.look });
  }
  put(m) { const nx = this.g.apply(this.s, m); if (!nx) throw new Error(`${this.g.id}: 手が通らない ${JSON.stringify(m)}`); this.s = nx; this.draw(true); return this; }
  ref() { return this.put({ ...this.g.referee(this.s).move, p: -1 }); }
  open(phase = 'open') { for (let i = 0; i < 12 && this.s.phase !== phase; i++) this.ref(); return this; }
  other() { if (this.next === undefined) this.draw(); else this.put(typeof this.next === 'object' ? { r: this.s.round, ...this.next } : this.next); }
  all(sel) { return this.root.querySelectorAll(sel); }
  btn(re) { return this.all('button').find((b) => re.test(b.textContent) && !b.disabled); }
}
// ほかの人の様子（名前の札・話した言葉・麻雀の山の残り・自分の海に撃たれた数）。効いたあとの描き直しで、届いた手が消えていないかを見る
const others = (r) => r.all('.cc-opp').map((e) => e.textContent.replace(/✎ メモ|白|怪しい|黒/, '').replace(/👉\d/, '')).join('|') + (r.root.textContent.match(/こんにちは|残り\d+枚/)?.[0] ?? '') + r.all('.ks-sea.small .ks-cell.hit, .ks-sea.small .ks-cell.miss').length;

/* ---------- 押している間に作り直されても、1回だけ効く ---------- */
const open = (id, next, { phase = 'open', ...o } = {}) => () => { const r = new Room(id, o).open(phase); r.next = typeof next === 'function' ? next(r) : next; return r; };
const after = (make, f) => () => { const r = make(); f(r); return r; };
const doubt = () => { const r = new Room('doubt', { me: 1 }); r.put({ ...r.g.cpu(r.s, 0, r.rules), p: 0 }); r.next = { p: 2, t: 'pass', w: r.s.plays }; return r; };
const toss = () => { // 相乗りのダウトが当たり、押した2人が1枚ずつ捨てる所
  for (;;) {
    const r = new Room('doubt', { me: 1, rules: { join: true } }); const lie = r.s.hands[0].find((c) => { const nx = r.g.apply(r.s, { p: 0, t: 'play', cards: [c] }); return nx && r.g.apply(nx, { p: 1, t: 'doubt', w: nx.plays, ms: 500 }); });
    r.put({ p: 0, t: 'play', cards: [lie] }); for (const p of [1, 2]) r.put({ p, t: 'doubt', w: r.s.plays, ms: 500 + p }); r.ref();
    if (r.s.phase === 'toss') { r.next = { p: 2, t: 'toss', w: r.s.plays, c: r.s.hands[2][0] }; return r; }
  }
};
const wolf = (vote) => () => { const r = new Room('wordwolf'); if (vote) { r.put({ p: -1, t: 'tovote' }); r.next = { p: 1, t: 'vote', to: 2, v: 1 }; } return r; };
const heitai = (rules = {}) => open('heitai', (r) => ({ p: 1, t: 'pick', r: r.s.r, a: [20, 20, 20, 20, 20], ...(rules.kessen && { d: 0 }) }), { rules });
const narabe = open('narabe', (r) => ({ p: 1, t: 'pass', q: r.s.q }));
const mizu = open('mizu', (r) => ({ p: 1, t: 'done', q: r.s.q, ops: r.s.qs[r.s.q].path.slice(), ms: 3000 }));
const poured = after(mizu, (r) => key(r.btn(/入れる/)));
const calm = (r) => { const a = r.root.querySelector('[aria-expanded="true"]'); if (a) key(a); const b = r.btn(/鳴きなし中/); if (b) key(b); }; // 前の回で開いた表と「鳴きなし」を戻す
const claim = (...opts) => () => { // ほかの人の捨て牌に、席0（opts が空なら聞かれない）と席1が返事をする所
  for (;;) {
    const r = new Room('mahjong');
    for (let k = 0; k < 120 && r.s.h.phase !== 'end'; k++) {
      if (r.s.h.phase === 'claim' && r.s.h.claim.from > 1) { r.s = structuredClone(r.s); Object.assign(r.s.h.claim, { options: { ...(opts.length && { 0: opts }), 1: ['pon'] }, responses: {} }); r.draw(); calm(r); r.next = { p: 1, a: 'pass', n: r.s.seq }; return r; }
      const p = [0, 1, 2, 3].find((q) => r.g.canAct(r.s, q)); r.s = r.g.apply(r.s, r.s.h.phase === 'claim' ? { p, a: 'pass', n: r.s.seq } : { ...r.g.cpu(r.s, p, r.rules), p });
    }
  }
};
const handEnd = () => { const r = new Room('mahjong'); while (r.s.h.phase !== 'end') { const p = [0, 1, 2, 3].find((q) => r.g.canAct(r.s, q)); r.s = r.g.apply(r.s, { ...r.g.cpu(r.s, p, r.rules), p }); } r.draw(); r.next = { p: 1, a: 'ok', n: r.s.seq }; return r; };
const jinro = () => { const r = new Room('jinro', { n: 6 }); r.next = { p: 1, t: 'say', d: r.s.day, text: 'こんにちは', k: r.s.said[1] + 1 }; return r; };
const poker = () => { const r = new Room('poker'); while (r.s.h.phase !== 'end') { const p = r.s.h.toAct; r.put({ ...[{ t: 'fold' }, { t: 'check' }, { t: 'draw', idx: [] }].find((v) => r.g.apply(r.s, { ...v, p })), p }); } r.next = { p: 1, t: 'next' }; return r; };
const hitai = () => { const r = new Room('hitai'); while (r.s.phase !== 'end') r.put({ p: r.s.toAct, t: 'fold', r: r.s.round }); return r; };
const pot = open('yaminabe', { p: 1, t: 'put', i: 0 }, { phase: 'put' });
const eat = () => { // 自分とほかの2人以上が残り、「もう1口いく？」と聞かれている所
  for (;;) { const r = new Room('yaminabe', { rules: { aan: 'on', nioi: 'on' } }).open('eat'); const q = r.s.out.findIndex((v, p) => p > 0 && v === null); if (r.s.out[0] === null && r.s.out.filter((v) => v === null).length > 2) { r.next = { p: q, t: 'eat', k: r.s.bite, go: true }; return r; } }
};
const aan = after(eat, (r) => key(r.btn(/あーん/)));
// ここから 2026-12-31 の2巡目で足した場面
const { solve, stepOf } = await load('meiro');
const hitblow = (mode) => () => { const r = new Room('hitblow', { rules: { mode }, me: mode === 'race' ? 0 : 1 }); r.next = r.bot(mode === 'race' ? 1 : 0); return r; };
const kachi = () => { for (;;) { const r = new Room('kachikan').open('play'); const p = r.s.nums.indexOf(Math.min(...r.s.nums)); if (p > 0) { r.next = { p, t: 'play', r: r.s.r }; return r; } } }; // いちばん小さい数を持つ人が先に出す
const amida = () => { const r = new Room('amida', { rules: { hide: 1 } }).play((s) => s.phase === 'hide'); r.next = r.bot(1); return r; };
const bombs = () => { const r = new Room('bombs', { rules: { aim: 'pick' } }).ref(); r.next = { p: 1, t: 'boom', n: 1 }; return r; };
const meiro = open('meiro', (r) => ({ p: 1, t: 'done', q: r.s.q, seq: solve(r.s.qs[r.s.q], r.s.size), ms: 4000 }));
const wayOut = (r) => r.btn(stepOf(r.s.qs[r.s.q], r.s.size, 0, 'R') >= 0 ? /^▶/ : /^▼/);
const giveup = (me) => () => { const r = new Room('umigame', { rules: { setter: 'cpu' }, look: { cpus: [3] }, me }); for (const m of [{ p: 3, t: 'pick', idx: 0 }, { p: 0, t: 'pass' }, { p: 1, t: 'reveal' }]) r.put(m); r.next = { p: 2, t: 'see', ok: true }; return r; };
const setter = () => { const r = new Room('umigame'); r.me = r.s.setter; r.put({ p: r.me, t: 'pick', idx: 0 }); r.next = { p: r.s.turn, t: 'ask', text: '男は泣いていましたか' }; return r; };
const daifugo = () => { const r = new Room('daifugo').play((s) => s.phase === 'play'); r.me = (r.s.turn + 2) % 4; r.draw(); if (/マーク順 →/.test(r.root.querySelector('.df-order').textContent)) key(r.root.querySelector('.df-order')); r.next = r.bot(r.s.turn); return r; };
const kaisen = () => { const r = new Room('kaisen', { n: 2 }); for (const p of [0, 1]) r.put(r.bot(p)); r.me = 1 - r.s.turn; r.draw(); r.next = r.bot(r.s.turn); return r; };
const front = (r) => { const a = r.all('.tr-hole'); return a.reduce((k, b, h) => (b.style.visibility === 'visible' && Math.abs(parseFloat(b.style.left) - 50) < Math.abs(parseFloat(a[k].style.left) - 50) ? h : k), a.findIndex((b) => b.style.visibility === 'visible')); }; // いま正面にある穴
const taru = () => { const r = new Room('taru', { me: 1 }); const h = front(r); r.was = h % 8; r.next = { p: 0, t: 'stab', holes: [h === r.s.hit ? (h + 8) % 24 : h] }; return r; }; // 正面の列を刺すので、たるはひとりでには回らない
const wayTo = (r) => { const a = r.streams.filter((d) => Number.isInteger(d.to)); return a.every((d) => d.to > 0) && a.length === r.all('.pt-cnt').length ? a.length : -1; }; // 指さし: 送った数と、札に付いた印

const sent = (f) => (r) => (r.sent.every(f) ? r.sent.length : -1);
const num = (r, k = 0) => parseInt(r.all('.ht-num')[k].textContent, 10);
const amt = (r) => r.all('.wq-amt').map((e) => e.textContent).join();
// [ゲーム, 場面, ボタンの字, 局面の作り方, 押す物, 効いた数]
const table = [
  ['ダウト', '受付', '通す', doubt, (r) => r.btn(/^通す/), sent((m) => m.t === 'pass'), { mouseDown: true }],
  ['ダウト', '受付', 'ダウト！', doubt, (r) => r.btn(/^ダウト！/), sent((m) => m.t === 'doubt'), { mouseDown: true }],
  ['ダウト', '相乗りで捨てる', '手札', toss, (r) => r.root.querySelector('.db-hand .pcard'), sent((m) => m.t === 'toss')],
  ['ワードウルフ', '話し合い', '話し合いを終えて投票へ', wolf(false), (r) => r.btn(/投票へ/), () => asks],
  ['ワードウルフ', '投票', '人の名前', wolf(true), (r) => r.btn(/^たろう/), sent((m) => m.t === 'vote' && m.to === 2)],
  ['打ち上げ花火', '選ぶ', '牡丹', open('hanabi', { p: 1, t: 'pick', k: 0 }, { phase: 'pick' }), (r) => r.root.querySelector('.hb-pick'), sent((m) => m.t === 'pick')],
  ['兵の振り分け', '配る', '+1', heitai(), (r) => r.btn(/^\+1$/), (r) => num(r)],
  ['兵の振り分け', '配る', '+10', heitai(), (r) => r.btn(/^\+10$/), (r) => num(r) / 10],
  ['兵の振り分け', '配る', '20人ずつ', heitai(), (r) => r.btn(/^20人ずつ/), (r) => num(r) / 20],
  ['兵の振り分け', '配る', 'はじめから', after(heitai(), (r) => key(r.btn(/^20人ずつ/))), (r) => r.btn(/^はじめから/), (r) => (num(r) ? 0 : 1)],
  ['兵の振り分け', '配る', 'これで決める', after(heitai(), (r) => key(r.btn(/^20人ずつ/))), (r) => r.btn(/^これで決める/), sent((m) => m.t === 'pick')],
  ['兵の振り分け', '兵を使い切る', '1回分を均等に', heitai({ pool: true }), (r) => r.btn(/^1回分を均等に/), (r) => (num(r) ? 1 : 0)],
  ['兵の振り分け', '決戦場', '戦場の名前', heitai({ kessen: true }), (r) => r.root.querySelector('button.ht-lab'), (r) => r.all('.ht-row.kessen').length],
  ['ならべかえ言葉', '並べる', 'ぜんぶ戻す', after(narabe, (r) => key(r.root.querySelector('.nb-pool button'))), (r) => r.btn(/^ぜんぶ戻す/), (r) => (r.root.querySelector('.nb-row .on') ? 0 : 1)],
  ['ならべかえ言葉', '並べる', 'パス', narabe, (r) => r.btn(/^パス/), sent((m) => m.t === 'pass')],
  ['水はかり', '量る', '入れる', mizu, (r) => r.btn(/入れる/), (r) => (/[1-9]/.test(amt(r)) ? 1 : 0)],
  ['水はかり', '量る', '捨てる', poured, (r) => r.btn(/捨てる/), (r) => (/[1-9]/.test(amt(r)) ? 0 : 1)],
  ['水はかり', '量る', '移す', after(poured, (r) => { r.was = amt(r); }), (r) => r.btn(/移す/), (r) => (r.root.querySelector('.wq-jar.from') || amt(r) !== r.was ? 1 : 0)],
  ['水はかり', '量る', '入れ物', poured, (r) => r.all('.wq-jar').find((b) => !b.disabled), (r) => r.all('.wq-jar.from').length],
  ['麻雀', '返事', 'ロン', claim('ron', 'pon'), (r) => r.btn(/^ロン/), sent((m) => m.a === 'ron')],
  ['麻雀', '返事', 'ポン', claim('pon'), (r) => r.btn(/^ポン/), sent((m) => m.a === 'pon')],
  ['麻雀', '返事', '見送る', claim('pon'), (r) => r.btn(/^見送る/), sent((m) => m.a === 'pass')],
  ['麻雀', '返事', '鳴きなし', claim('ron', 'pon'), (r) => r.btn(/^鳴きなし/), (r) => (r.btn(/鳴きなし中/) ? 1 : 0)],
  ['麻雀', '返事', '📖 役', claim('pon'), (r) => r.btn(/役$/), (r) => r.all('[role="dialog"]').length],
  ['麻雀', 'ほかの人の返事で進む', '鳴きなし', claim(), (r) => r.btn(/^鳴きなし/), (r) => (r.btn(/鳴きなし中/) ? 1 : 0)],
  ['麻雀', 'ほかの人の返事で進む', '📖 役', claim(), (r) => r.btn(/役$/), (r) => r.all('[role="dialog"]').length],
  ['麻雀', '局の結果', '次の局へ', handEnd, (r) => r.btn(/^次の局へ|^結果/), sent((m) => m.a === 'ok')],
  ['人狼', '昼', 'メモ', jinro, (r) => r.root.querySelector('.jr-memo'), (r) => (r.streams.some((d) => Number.isInteger(d.to)) ? -1 : ['✎ メモ', '白', '怪しい'].indexOf(r.root.querySelector('.jr-memo').textContent))], // 札の中のボタンなので、指さしは送らない
  ['ポーカー', '勝負の結果', 'OK（次の勝負へ）', poker, (r) => r.btn(/^OK/), sent((m) => m.t === 'next')],
  ['ひたいカード', '回の結果', '次の回へ', hitai, (r) => r.btn(/^次の回へ/), sent((m) => m.t === 'next')],
  ['闇鍋', '具を選ぶ', '具の札', pot, (r) => r.root.querySelector('.ynb-card'), (r) => (r.root.querySelector('.ynb-card').classList.contains('sel') ? 1 : 0)],
  ['闇鍋', '具を選ぶ', '鍋に入れる', after(pot, (r) => key(r.root.querySelector('.ynb-card'))), (r) => r.btn(/^鍋に入れる/), sent((m) => m.t === 'put')],
  ['闇鍋', 'もう1口いく？', 'もう1口', eat, (r) => r.btn(/^もう1口/), sent((m) => m.t === 'eat' && m.go && m.to === undefined)],
  ['闇鍋', 'もう1口いく？', 'ごちそうさま', eat, (r) => r.btn(/^ごちそうさま/), sent((m) => m.t === 'eat' && !m.go)],
  ['闇鍋', 'もう1口いく？', 'においをかぐ', eat, (r) => r.btn(/においをかぐ/), sent((m) => m.t === 'smell')],
  ['闇鍋', 'もう1口いく？', 'あーん', eat, (r) => r.btn(/^🥢あーん/), (r) => r.all('.ynb-to-l').length],
  ['闇鍋', 'あーんの相手', '人の名前', aan, (r) => r.root.querySelector('.ynb-to'), sent((m) => m.t === 'eat' && m.to > 0)],
  ['闇鍋', 'あーんの相手', 'やめる', aan, (r) => r.btn(/^やめる/), (r) => (r.root.querySelector('.ynb-to-l') ? 0 : 1)],
  ['ヒット＆ブロー', '同時に早当て', 'メモの数字', hitblow('race'), (r) => r.all('.hb-memo-d')[3], (r) => ['', '×', '○'].indexOf(r.all('.hb-memo-d i').map((e) => e.textContent).join(''))],
  ['ヒット＆ブロー', '順番に当てる', 'メモの数字', hitblow('turn'), (r) => r.all('.hb-memo-d')[3], (r) => ['', '×', '○'].indexOf(r.all('.hb-memo-d i').map((e) => e.textContent).join(''))],
  ['価値観ならべ', '出す', '自分の札を出す', kachi, (r) => r.btn(/を出す$/), sent((m) => m.t === 'play')],
  ['あみだくじ陣取り', '隠し線', '線を引く所', amida, (r) => r.root.querySelector('.am-hit'), sent((m) => m.t === 'hide')],
  ['2色爆弾', '送る相手: 選べる', '名前の札', bombs, (r) => r.root.querySelector('.aimable'), (r) => r.all('.cc-opp.aim').length],
  ['人狼', '昼', '指さし', jinro, (r) => r.root.querySelector('.pt-can'), wayTo],
  ['ワードウルフ', '話し合い', '指さし', wolf(false), (r) => r.root.querySelector('.pt-can'), wayTo],
  ['迷路早抜け', '遊ぶ', '矢印', meiro, wayOut, (r) => r.streams.filter((d) => d.c > 0).length],
  ['迷路早抜け', '遊ぶ', 'あきらめる', meiro, (r) => r.btn(/^あきらめる/), sent((m) => m.t === 'pass')],
  ['ウミガメのスープ', '答えを見るか聞く', 'はい、答えを見る', giveup(0), (r) => r.btn(/^はい、答えを見る/), sent((m) => m.t === 'see' && m.ok)],
  ['ウミガメのスープ', '答えを見るか聞く', '取り下げる', giveup(1), (r) => r.btn(/^取り下げる/), sent((m) => m.t === 'see' && !m.ok)],
  ['ウミガメのスープ', '質問を待つ', '答えを明かして終わる', setter, (r) => r.btn(/^答えを明かして終わる/), () => asks],
  ['大富豪', 'ほかの人の番', '並べ方', daifugo, (r) => r.root.querySelector('.df-order'), (r) => (/マーク順 →/.test(r.root.querySelector('.df-order').textContent) ? 1 : 0)],
  ['海戦ゲーム', '相手の番', 'メモ', kaisen, (r) => r.btn(/^✎ メモ/), (r) => (r.btn(/^✎ メモをやめる/) ? 1 : 0)],
  ['海戦ゲーム', '相手の番のメモ', 'マス', after(kaisen, (r) => key(r.btn(/^✎ メモ/))), (r) => r.root.querySelector('button.ks-cell'), (r) => r.all('.ks-cell.memo').length],
  ['海賊のたる', 'ほかの人の番', '▶', taru, (r) => r.btn(/^▶/), (r) => { advance(500); return ((front(r) % 8) - r.was + 8) % 8; }],
];
const F = (o = {}) => ({ pointerType: 'touch', pointerId: 7, clientX: 100, clientY: 100, ...o }), M = { pointerType: 'mouse' };
for (const [game, scene, label, make, find, count, { mouseDown = false } = {}] of table) {
  const tap = (b, o) => { fire(b, 'pointerdown', F(o)); fire(b, 'pointerup', F(o)); fire(b, 'click', { detail: 1 }); };
  const cases = { // [効く数, やること]。描き直したあとの指は、外れたボタンの方へ離した合図が来る（click は来ない端末がある）。マウスは、離した所にある新しい物へ来る
    なぞって送る: [0, (r, b) => { fire(b, 'pointerdown', F()); fire(b, 'pointercancel', F({ clientY: 80 })); }],
    指で押して離す: [1, (r, b) => tap(b)],
    マウスで押して離す: [1, (r, b) => tap(b, M)],
    描き直しのあと指を離す: [1, (r, b) => { fire(b, 'pointerdown', F()); r.other(); r.saw = others(r); fire(b, 'pointerup', F()); }],
    描き直しのあとマウスを離す: [1, (r, b) => { fire(b, 'pointerdown', F(M)); r.other(); r.saw = others(r); fire(find(r) ?? rootDoc.body, 'pointerup', F(M)); }],
    ほかのゲームに替わった: [0, (r, b) => { fire(b, 'pointerdown', F()); r.root.className = 'board zz'; fire(rootDoc.body, 'pointerup', F()); }],
    マウスで外へ: [mouseDown ? 1 : 0, (r, b) => { fire(b, 'pointerdown', F(M)); fire(rootDoc.body, 'pointerup', F({ ...M, clientX: 900 })); }],
    キーボード: [1, (r, b) => key(b)],
  };
  const out = {}; let good = true;
  for (const [c, [want, act]] of Object.entries(cases)) {
    const r = make(), b = find(r); if (!b) { good = false; out[c] = `押す物が無い（${r.root.textContent.slice(0, 60)}）`; break; }
    act(r, b); out[c] = count(r); if (out[c] !== want) good = false;
    if (r.saw !== undefined && others(r) !== r.saw) { good = false; out[c] += ` 届いた手が消えた（${r.saw} → ${others(r)}）`; }
  }
  ok(`${game}（${scene}）の「${label}」: 押している間に作り直されても1回だけ効く`, good, JSON.stringify(out));
}
{ // 押している間に場面が進んだら、離しても何もしない
  const rematch = (r) => { r.s = r.start(); r.draw(); };
  const late = (make, find, go, look) => { const r = make(), b = find(r); fire(b, 'pointerdown', F()); go(r); const was = look(r); fire(b, 'pointerup', F()); return look(r) === was; };
  const res = {
    'ワードウルフ（投票に変わった）': late(wolf(false), (r) => r.btn(/投票へ/), (r) => r.put({ p: -1, t: 'tovote' }), () => asks),
    'ならべかえ言葉（次の問題）': late(after(narabe, (r) => key(r.root.querySelector('.nb-pool button'))), (r) => r.btn(/^ぜんぶ戻す/), (r) => { r.ref().ref().open(); key(r.root.querySelector('.nb-pool button')); }, (r) => r.root.querySelector('.nb-row').textContent),
    '水はかり（時間切れ）': late(mizu, (r) => r.btn(/入れる/), (r) => { r.other(); advance(200000); }, amt), // 先に描き直しが入ると、押したボタンは時間切れでも押せない形にならない
    '人狼（次の対局）': late(jinro, (r) => r.root.querySelector('.jr-memo'), rematch, (r) => r.all('.jr-memo').map((e) => e.textContent).join()),
    'ヒット＆ブロー（次の対局）': late(hitblow('race'), (r) => r.all('.hb-memo-d')[3], rematch, (r) => r.all('.hb-memo-d i').length),
    '2色爆弾（次の対局）': late(bombs, (r) => r.root.querySelector('.aimable'), (r) => { rematch(r); r.ref(); }, (r) => r.all('.cc-opp.aim').length),
    '指さし（投票に変わった）': late(wolf(false), (r) => r.root.querySelector('.pt-can'), (r) => r.put({ p: -1, t: 'tovote' }), (r) => r.streams.length),
    '迷路（次の問題）': late(meiro, wayOut, (r) => { r.ref().ref(); r.open(); }, (r) => r.streams.length),
    'ウミガメ（時間切れで最後の解答に変わった）': late(() => { const r = new Room('umigame', { rules: { setter: 'human', time: 300 } }); r.put({ p: r.s.setter, t: 'pick', idx: 0 }); r.me = r.s.turn; r.draw(); return r; }, (r) => r.btn(/^パス/), (r) => r.put({ p: -1, t: 'timeup' }), (r) => r.sent.length),
    'ウミガメ（決着した）': late(setter, (r) => r.btn(/^答えを明かして終わる/), (r) => r.put({ p: r.me, t: 'reveal' }), () => asks),
  };
  ok('押している間に場面が進んだら、離しても何もしない', Object.values(res).every(Boolean), JSON.stringify(res));
}
{ // 畳んだ欄: 開け閉めしたら、描き直しても（ほかの人が打っても）そのまま
  const second = after(heitai(), (r) => { for (const p of [0, 1, 2, 3]) r.put({ p, t: 'pick', r: r.s.r, a: [20, 20, 20, 20, 20] }); r.ref().open(); });
  for (const [name, make, first] of [['兵の振り分け: 「前の回の配り方」', second, true], ['ポーカー: 「役の強さ」', () => new Room('poker'), false], ['ひたいカード: 「札の強さ」', () => new Room('hitai'), false]]) {
    const r = make(), box = () => r.root.querySelector('details'), title = box().textContent; const set = (v) => { box().open = v; fire(box(), 'toggle'); r.draw(); return box().open; };
    const got = [box().open, set(!first), set(first)];
    ok(`${name}は、閉じても開いても描き直しで変わらない`, got.join() === [first, !first, first].join() && title.includes(/「(.+)」/.exec(name)[1].slice(0, 3)), `${got} ${title.slice(0, 20)}`);
  }
}

/* ---------- 闇鍋: 取り置く具の番号は、かいだ順で変わらない（手の足し直しで順が入れ替わっても、見せた結果が変わらない） ---------- */
{
  const { smellOf, isWeird } = await load('yaminabe'); let n = 0, moved = 0, same = 0, over = 0;
  for (let i = 0; i < 40; i++) {
    const r = eat(), act = r.s.out.map((v, p) => (v === null ? p : -1)).filter((p) => p >= 0); const run = (list) => list.reduce((s, p) => r.g.apply(s, { p, t: 'smell', r: s.round, k: s.bite }), r.s);
    const a = run(act), b = run(act.slice().reverse()); n += 1;
    if (act.some((p) => a.hold[p] !== b.hold[p] || smellOf(a, p) !== smellOf(b, p))) moved += 1;
    if (new Set(act.map((p) => a.hold[p])).size !== act.length) same += 1;
    if (act.some((p) => a.hold[p] < a.taken.length || !(a.hold[p] < a.pot.length))) over += 1;
  }
  ok('闇鍋: においをかいだ順が入れ替わっても、取り置く具と見せた結果が変わらない', n === 40 && moved === 0, `${n}回のうち ${moved}`);
  ok('闇鍋: 全員がかいでも、鍋に残っている別々の具を取り置く', same === 0 && over === 0, `重なり ${same} 範囲の外 ${over}`);
  // 自分がかいで「食べ物」と見たあと、先にかいでいた前の席の人の手が前に入る（ホストの足し直し）
  let flips = 0, all = 0;
  for (let i = 0; i < 80; i++) { const r = eat(), q = r.next.p; const mine = r.g.apply(r.s, { p: 0, t: 'smell', r: r.s.round, k: r.s.bite }); const re = r.g.apply(r.g.apply(r.s, { p: q, t: 'smell', r: r.s.round, k: r.s.bite }), { p: 0, t: 'smell', r: r.s.round, k: r.s.bite }); all += 1; if (isWeird(mine.pot[mine.hold[0]].k) !== isWeird(re.pot[re.hold[0]].k)) flips += 1; }
  ok('闇鍋: ほかの人と同時にかいでも、「食べ物」が「変な物」に化けない', all === 80 && flips === 0, `${all}回のうち ${flips}`);
}

/* ---------- 長い名前（いちばん長くて10文字）の字は、画布の幅に収める ---------- */
{
  const ctx0 = El.prototype.getContext; let log = []; // 字を描く命令を控える
  El.prototype.getContext = function () { const c = ctx0.call(this); c.fillText = (...a) => log.push(['中', this, ...a]); c.strokeText = (...a) => log.push(['縁', this, ...a]); return c; };
  const long = ['ぼく', 'とてもながいなまえだ', 'おなじくながいひとだ'];
  const fits = (re) => { const a = log.filter((x) => re.test(x[2])); return { n: a.length, kinds: [...new Set(a.map((x) => x[0]))].join(''), good: a.length > 0 && a.every((x) => x[5] > 0 && x[5] <= x[6]), widths: [...new Set(a.map((x) => x[5]))].join() }; };
  // 弾幕回避: 砲台の弾で落とした瞬間
  const r = new Room('danmaku', { n: 3, rules: { turret: 'on' }, look: { names: long } }); r.ref(); advance(500, { frames: true }); log = [];
  r.s = { ...r.s, dead: [null, 400, null], downBy: [null, 2, null] }; r.draw(true); El.prototype.getBoundingClientRect.call(r.root); advance(200, { frames: true });
  const cv = r.root.querySelector('canvas'); log.forEach((x) => { x[6] = x[1].width; }); const d = fits(/砲台が命中/);
  ok('弾幕回避: 「◯◯の砲台が命中！」に、画布の幅までの上限を渡す', d.good && cv.width > 0, JSON.stringify({ ...d, 画布: cv.width }));
  // 紙相撲: 勝ちの字（縁と中の字の幅がそろうこと）
  log = []; clearTimers(); clock.t += 1e6; const root = mkBoard();
  const h = GAMES.sumo.mount(root, { mode: 'online', status: new El('div'), me: 0, names: long.slice(1), rules: { players: 2, rounds: 3 }, send() {}, isHost: false, cpuSeats: () => [], onOver() {} });
  h.receive({ k: 'st', ep: 0, g: { round: 0, wins: [0, 1], phase: 'show', phaseT: 0.1, last: 1, over: false }, t: 0.1, w: [[0, 0.5, -1.57, 0, 0, '', 0, 0], [0, -0.5, 1.57, 0, 1, '', 0, 0]] }, 1); advance(300, { frames: true }); h.destroy();
  log.forEach((x) => { x[6] = 340; }); const m = fits(/の勝ち！/); // 画布の中の座標は横 340（sumo.js の SIZE）
  ok('紙相撲: 「◯◯ の勝ち！」の縁と中の字に、同じ幅の上限を渡す', m.good && m.kinds.length === 2 && !m.widths.includes(','), JSON.stringify(m));
  El.prototype.getContext = ctx0;
}

/* ---------- 重さの手番: 動いた順の帯は、画面の幅の1行に収まる数だけ出す ---------- */
{
  const g = GAMES.omosa, rules = Object.fromEntries(g.settings.map((x) => [x.key, x.def])), s0 = g.init(2, 5, { rules }), html = rootDoc.documentElement, miss = [];
  // [画面の幅, 高さ, 帯広告の高さ, 帯の幅（2026-12-31 に本物の画面で測った px）]。交互に動いた丸は1つ 26px、「…」が 16px
  for (const [w, h, ad, room] of [[320, 568, 0, 270], [344, 740, 0, 294], [360, 740, 0, 310], [375, 667, 0, 325], [390, 844, 0, 340], [430, 932, 0, 380], [568, 320, 0, 282], [667, 375, 0, 337], [667, 375, 50, 287], [1280, 800, 0, 450]]) {
    Object.assign(globalThis, { innerWidth: w, innerHeight: h }); html.style.setProperty('--ad-h', `${ad}px`); const root = mkBoard();
    g.render(root, { ...s0, hist: Array.from({ length: 30 }, (_, i) => (i % 2) * 5 + (i % 4)), ply: 30 }, { canMove: true, onMove() {}, me: 0, rules, names: ['あ', 'い'], fresh: false });
    const k = root.querySelectorAll('.om-dot').length; if (!(k >= 9 && k <= 14 && 16 + 26 * k <= room)) miss.push(`${w}x${h}${ad ? `広告${ad}` : ''}:${k}`);
  }
  html.style.removeProperty('--ad-h'); Object.assign(globalThis, { innerWidth: 390, innerHeight: 800 });
  ok('重さの手番: 動いた順の帯の丸は、どの画面の幅でも1行に収まる数（9〜14）', !miss.length, miss.join(' '));
}
const errs = [...new Set(stat.errs.map((e) => e.message + ' @ ' + (e.stack?.split('\n')[1] ?? '').slice(-90)))];
ok('途中で例外が出ない', !errs.length, errs.slice(0, 4).join(' ／ '));
console.log(bad ? `review1231-press-logic NG ${bad}` : 'review1231-press-logic OK');
process.exit(bad ? 1 : 0);
