// 2026-12-26 の見直しの直し（早押し・クイズと早解きのパズル）の確認（node tools/probes/review1226-f3-logic.mjs。10秒ほど）。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で本物のゲームを動かす。1行ずつ OK / NG を出し、NG があれば終了コード 1。
//   ①時間切れの形（party.js の timeUp）②数を打つ3本とならべかえ言葉のキー・戻す札 ③旗揚げのキー ④ホストの読み込み直しと始めからの CPU
//   ⑤15パズルの代わりの席 ⑥色水づくりの2本の指 ⑦ナンプレの名前 ⑧てんびん当ての代わりの席
import { load, clock, advance, fire, stat, mkBoard, clearTimers, rootDoc } from './tenken1224-i-dom.mjs';

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${more}`}`); };
let x0 = 7;
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { GAMES } = await load('index');
const rulesOf = (g, over = {}) => ({ ...Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def])), ...over });
const F = (o = {}) => ({ pointerType: 'touch', pointerId: 7, clientX: 100, clientY: 100, ...o });

// 1つのゲームを席 me の画面で動かす小さな部屋（人だけ。手は put で入れる）。種は毎回変える（ゲームは種ごとに「画面に出た時刻」を覚えるため）
let roomNo = 900;
class Room {
  constructor(id, { n = 3, rules = {}, me = 0 } = {}) {
    clearTimers(); clock.t += 1e6;
    this.g = GAMES[id]; this.n = n; this.me = me; this.watching = false; this.rules = rulesOf(this.g, rules); this.sent = [];
    this.names = ['ぼく', 'さくら', 'たろう', 'はな'].slice(0, n);
    this.s = this.g.init(n, ++roomNo, { rules: this.rules, prev: null, cpus: [] });
    this.root = mkBoard(); this.draw();
  }
  draw() {
    const f = Array(this.n).fill(false), my = this.me >= 0 && !this.watching;
    this.g.render(this.root, this.s, { canMove: my && !this.g.result(this.s) && this.g.canAct(this.s, this.me), onMove: (m) => { this.sent.push(m); if (!this.hold) this.put({ ...m, p: this.me }); }, me: this.me, names: this.names, cpu: f, sub: f, away: f, hidden: f,
      watching: this.watching, stream() {}, fresh: false, rules: this.rules });
  }
  put(m) { const nx = this.g.apply(this.s, m); if (!nx) return false; this.s = nx; this.draw(); return true; }
  ref() { const r = this.g.referee(this.s); advance(r.ms, { frames: true }); return this.put({ ...r.move, p: -1 }); }
  open() { for (let i = 0; i < 8 && this.s.phase !== 'open'; i++) this.ref(); return this.s.phase === 'open'; }
  cpu(p, ...a) { return this.g.cpu(this.s, p, this.rules, ...a); }
  get note() { return this.root.querySelectorAll('.cc-log').map((e) => e.textContent).join('｜'); }
  // 答えに使う押す所のうち、押せる物の数（パスとぜんぶ戻すは、時間切れのあとも働くので数えない。人ごみさがしは絵の中の人）
  get live() {
    const fig = this.root.querySelector('.hg-p')?.closest('svg');
    return (fig && !fig.classList.contains('locked') ? 1 : 0) + this.root.querySelectorAll('button').filter((b) => !b.closest('.cc-opps') && !b.disabled && !/パス|ぜんぶ戻す/.test(b.textContent)).length;
  }
}
const over = (r) => /時間切れ/.test(r.note);

/* ---------- ①時間切れのあと: 押せない形と「時間切れ！」のまま ---------- */
const QUICK = [['oxquiz'], ['ooi'], ['iroji'], ['atodashi'], ['cup'], ['kirigami'], ['tenkai'], ['anzan'], ['kaburi'], ['hiyoko'], ['nukekazu'], ['suretsu'], ['suretsu', { type: true }], ['nearpin'], ['kanji'], ['kanjiplus'], ['mannaka'], ['nazo'],
  ['narabe'], ['goji'], ['hitogomi'], ['michi'], ['sakkaku'], ['oto'], ['kage'], ['eitango'], ['eitango', { ask: 'spell' }], ['nearpin', { seq: true }], ['kanji', { choice: true }], ['kakudo'], ['mizu']];
for (const [id, rules = {}] of QUICK) {
  const g = GAMES[id], nm = g.name + (Object.keys(rules).length ? `（${Object.values(rules).join('・')}）` : '');
  const r = new Room(id, { rules });
  if (!r.open()) { ok(`${nm}: 時間切れの場面まで進む`, false, r.s.phase); continue; }
  const all = g.referee(r.s).ms, t0 = clock.t;
  // 友だち（席1）の答えは、締め切りの前に押して時間切れのあとに届く
  let late = null, had = 0;
  while (clock.t - t0 < all - 400) { advance(100, { frames: true }); if (!over(r)) had = Math.max(had, r.live); late ??= r.cpu(1, undefined, true); }
  const a = [over(r), r.live]; // 描き直しが来ないまま
  r.names = ['ぼく', '（隠した人）', 'たろう']; r.draw(); advance(1); // 友だちの答えのほかの描き直し（難読漢字は、描き直しのたびに 0ミリ秒の時計で塗り直す）
  const b = [over(r), r.live];
  const got = late ? r.put({ ...late, p: 1 }) : null; advance(50, { frames: true });
  const c = [over(r), r.live];
  ok(`${nm}: 時間切れで押せない形と案内になる`, had > 0 && a[0] && a[1] === 0, `前に押せた物 ${had}・${JSON.stringify(a)}「${r.note}」`);
  ok(`${nm}: 時間切れのあとに描き直されても同じ形`, b[0] && b[1] === 0 && got !== false && c[0] && c[1] === 0, `名前 ${JSON.stringify(b)}・届いた=${got} ${JSON.stringify(c)}「${r.note}」`);
  // 次の問題には残らない
  const no = (s) => s.q ?? s.r, was = no(r.s); for (let i = 0; i < 12 && !(r.s.phase === 'open' && no(r.s) !== was && g.canAct(r.s, 0)); i++) r.ref();
  let next = 0; for (let i = 0; i < 80 && !next && r.s.phase === 'open'; i++) { advance(100, { frames: true }); next = r.live; }
  ok(`${nm}: 次の問題では押せて「時間切れ」が残らない`, r.s.phase === 'open' && next > 0 && !over(r), `${r.s.phase}・押せる物 ${next}「${r.note}」`);
  // 途中で友だちの答えが届いて描き直されたあとに、時間が切れる
  const h = new Room(id, { rules }); h.open(); const t1 = clock.t; let m = null;
  while (clock.t - t1 < all - 2500 && !m) { advance(100, { frames: true }); m = h.cpu(1, undefined, true); }
  if (m && h.put({ ...m, p: 1 })) {
    const e = g.referee(h.s); advance((/^open/.test(e.key) ? all - (clock.t - t1) : e.ms) - 300, { frames: true });
    ok(`${nm}: 途中でほかの人の答えが届いたあとも、時間切れの形になる`, over(h) && h.live === 0, `押せる物 ${h.live}「${h.note}」`);
  }
  // 答えた人と、観戦の人には出ない（答えは CPU の手を借りる。答えない予定なら次の部屋で）
  let bad1 = '';
  const w = new Room(id, { rules, me: 1 }); w.watching = true; w.open(); advance(all - 400, { frames: true });
  if (over(w)) bad1 += '観戦（描き直しなし）';
  w.draw(); advance(1); if (over(w)) bad1 += '観戦（描き直し）';
  let q = null, done = false;
  for (let i = 0; i < 8 && !done; i++) {
    q = new Room(id, { rules }); q.open(); const t1 = clock.t;
    while (clock.t - t1 < all - 400) { advance(100, { frames: true }); if (!done) { const m = q.cpu(0, undefined, true); if (m) done = q.put({ ...m, p: 0 }); } }
  }
  if (!done) bad1 += '答えられない';
  if (over(q)) bad1 += `答えた人（描き直しなし）「${q.note}」`;
  q.draw(); advance(50, { frames: true }); if (over(q)) bad1 += `答えた人（描き直し）「${q.note}」`;
  ok(`${nm}: 答えた人と観戦の人には「時間切れ」が出ない`, !bad1, bad1);
}

{
  // 送った手で盤が作り直されない間（受け付けられるのを待つ間）は、送ったあとの画面を「時間切れ！」に変えない（印は入れ物に付くゲームと、ボタンに付くゲームがある）
  const out = ['oxquiz', 'ooi'].map((id) => { const r = new Room(id); r.open(); advance(500, { frames: true }); r.hold = true; fire(r.root.querySelectorAll('button').find((b) => !b.disabled), 'pointerdown', F()); advance(r.g.referee(r.s).ms - 1000, { frames: true }); return r.sent.length === 1 && !over(r); });
  ok('答えを送ったあとは、盤が作り直される前でも「時間切れ！」に変えない', out.every(Boolean), JSON.stringify(out));
}

/* ---------- ②数を打つ3本: 短い帯が0のあとキーで打っても戻らない／ならべかえ言葉: 札を戻しても戻らない ---------- */
for (const [id, rules = {}, ans] of [['hiyoko', {}, (s) => s.qs[s.q].count], ['nukekazu', {}, (s) => s.qs[s.q].miss], ['suretsu', { type: true }, (s) => s.qs[s.q].ans]]) {
  const r = new Room(id, { rules }); r.open(); advance(3000, { frames: true });
  const hit = r.put({ p: 1, t: 'ans', q: r.s.q, c: ans(r.s), ms: 3000 });
  const wait = r.g.referee(r.s).ms - 300; let had = 0;
  for (let t = 0; t < wait; t += 100) { advance(100, { frames: true }); if (!over(r)) had = Math.max(had, r.live); }
  const box = r.root.querySelector('.sq-n.q'), before = [over(r), r.live, box.textContent];
  const e = fire(rootDoc.body, 'keydown', { key: '3' }); fire(rootDoc.body, 'keydown', { key: 'Enter' });
  ok(`${r.g.name}: 短い帯が0のあとキーで数字を打っても、ボタンが押せる見た目に戻らない`, hit && had > 0 && before[0] && before[1] === 0 && r.live === 0 && box.textContent === before[2] && !r.sent.length, `${JSON.stringify(before)} → 押せる物 ${r.live}・欄「${box.textContent}」・手 ${r.sent.length}・${e.defaultPrevented}`);
}
{
  const r = new Room('narabe'); r.open(); advance(500, { frames: true });
  fire(r.root.querySelectorAll('.nb-pool .nb-tile')[0], 'pointerdown', F()); const placed = r.root.querySelectorAll('.nb-row .nb-tile').filter((b) => !b.disabled).length;
  const all = r.g.referee(r.s).ms; advance(all - 1000, { frames: true });
  const up = r.root.querySelector('.nb-row .nb-tile'); fire(up, 'pointerdown', F()); fire(r.root.querySelectorAll('button').find((b) => /ぜんぶ戻す/.test(b.textContent)), 'click', { detail: 0 });
  ok('ならべかえ言葉: 時間切れのあと並べた札や「ぜんぶ戻す」を押しても、字が押せる形に戻らない', placed === 1 && over(r) && r.live === 0, `並べた札 ${placed}・押せる物 ${r.live}「${r.note}」`);
}

/* ---------- ③旗揚げ: 時間切れのあとキーで旗を押しても例外が出ない ---------- */
{
  const r = new Room('flags'); r.open(); stat.errs.length = 0;
  const b0 = r.root.querySelector('button.fl-btn'); fire(b0, 'click', { detail: 0 }); const n = r.sent.length;
  advance(r.g.referee(r.s).ms - 300, { frames: true }); // キーで1回押すと描き直されるので、いま出ている旗を取り直す
  fire(r.root.querySelector('button.fl-btn'), 'click', { detail: 0 });
  ok('旗揚げ: 「そこまで！」のあとキーで旗を押しても、例外も手も出ない', n === 1 && r.sent.length === 1 && !stat.errs.length && /そこまで/.test(r.note), `手 ${n}→${r.sent.length}・${stat.errs[0]?.message ?? ''}「${r.note}」`);
  stat.errs.length = 0;
}

/* ---------- ④ホストが読み込み直しても、始めから CPU の席（own）の速さは変わらない。人の代わりの席は、代わる前の時刻で打たない ---------- */
// 場面の始めから at の所で took（戻った時刻）が付いた席が、最初に出す手の ms と、戻ってから打つまで
function comeBack(id, at, own, p = 1) {
  const r = new Room(id, { n: 4 }); if (r.s.phase !== 'wait') r.open(); else r.draw();
  const t0 = clock.t; r.cpu(p, undefined, true); advance(at);
  const took = clock.t; let m = null;
  while (clock.t - took < 8000 && !m) { advance(50); m = r.cpu(p, took, own); }
  return { ms: m ? m.ms ?? null : null, m, wait: clock.t - took, r, from: took - t0 };
}
{
  const { animMs } = await load('cup');
  const probe = (id, when, lim) => { // when(r) = 合図（まざり終わり）の時刻
    const own = [], sub = [];
    for (let i = 0; i < 12; i++) for (const o of [true, false]) {
      const peek = new Room(id, { n: 4 }); if (peek.s.phase !== 'wait') peek.open();
      roomNo -= 1; const go = when(peek.s), x = comeBack(id, go + 4200, o); (o ? own : sub).push(x.m && x.ms !== null && x.ms <= lim ? x.ms : Infinity);
    }
    return [Math.max(...own), Math.min(...sub)];
  };
  // 見切り・椅子取り: 合図（止まる）の 4.2秒あとに戻る。前は離れていた分が押した速さに足され、CPU がそろって押せずに脱落した
  const goOf = async (id) => { const M = await load(id); return (s) => { const t = M.timing(s); return t.intro + t.wait; }; };
  const mk = probe('mikiri', await goOf('mikiri'), 3000), is = probe('isutori', await goOf('isutori'), 4000), cp = probe('cup', (s) => animMs(s.rs[s.q]), 6000);
  ok('見切り: ホストの読み込み直しで、始めからの CPU が遅くならない', mk[0] <= 700 && mk[1] === Infinity, `始めから ${mk[0]}・代わりの席 ${mk[1]}`);
  ok('椅子取りゲーム: ホストの読み込み直しで、始めからの CPU が遅くならない', is[0] <= 2000 && is[1] === Infinity, `始めから ${is[0]}・代わりの席 ${is[1]}`);
  ok('コップのどれ？: ホストの読み込み直しで、始めからの CPU が遅くならない', cp[0] <= 1700 && cp[1] >= 4200, `始めから ${cp[0]}・代わりの席 ${cp[1]}`);
  const pit = (own) => Array.from({ length: 12 }, () => { const x = comeBack('pittari', 8000, own); const tg = x.r.s.targets[x.r.s.q] * 1000; return tg > 6500 ? null : x.ms === null ? Infinity : Math.abs(x.ms - tg); }).filter((v) => v !== null);
  const a = pit(true), b = pit(false);
  ok('ぴったりストップ: ホストの読み込み直しで、始めからの CPU が目標から遠くならない', a.length > 0 && Math.max(...a) <= 1000 && b.length > 0 && Math.min(...b) > 1000, `始めから ${a.map(Math.round)}・代わりの席 ${b.map(Math.round)}`);
  // 数字タッチ: 札の数が 25/25 になる時刻と「クリア！」の時刻がそろう
  const { cpuTimes } = await load('numtouch');
  const gap = (own) => Array.from({ length: 6 }, () => { const r = new Room('numtouch'); r.open(); const end = cpuTimes(r.s, r.s.q, 1).at(-1); r.cpu(1, undefined, true); advance(6000); const took = clock.t; let m = null, t = 6000; while (t < 58000 && !m) { advance(100); t += 100; m = r.cpu(1, took, own); } return m ? m.ms - end : Infinity; });
  const ga = gap(true), gb = gap(false);
  ok('数字タッチ: ホストの読み込み直しのあとも、始めからの CPU は 25/25 と同時に「クリア！」', Math.max(...ga) <= 200 && Math.min(...gb) > 1000, `始めから ${ga}・代わりの席 ${gb}`);
}

/* ---------- ⑤15パズル: 最後の1人が待合室を少し見ても「あきらめ」にならない・送った枚数を減らさない ---------- */
{
  // 席0（部屋を作った人）があきらめ、席1（人）の席を CPU が sec 秒だけ代わる
  const peek = (sec, cpus) => {
    const r = new Room('slide', { n: 2 + cpus }); r.open(); advance(2000); r.put({ p: 0, t: 'pass', q: 0 });
    const took = clock.t, out = Array(r.n).fill(null);
    for (let t = 300; t <= sec * 1000; t += 300) { advance(300); for (let p = 1; p < r.n; p++) { const m = out[p] === null ? r.cpu(p, p === 1 ? took : undefined, p !== 1) : null; if (m?.t === 'pass') { out[p] = t; r.put({ ...m, p }); } } }
    return out;
  };
  let quick = 0, cpuQuick = 0, never = 0;
  for (let i = 0; i < 8; i++) { if (peek(2, 0)[1] !== null) quick += 1; if (peek(2, 1)[2] !== null) cpuQuick += 1; const t = peek(14, 0)[1]; if (t === null) never += 1; }
  ok('15パズル: 最後の1人が待合室を2秒見ても、あきらめたことにならない', quick === 0 && cpuQuick === 0, `本人の席 ${quick}/8・ほかの CPU ${cpuQuick}/8`);
  ok('15パズル: 部屋を出たきりなら、代わった CPU があきらめて次へ進む', never === 0, `進まない ${never}/8`);
  const all = new Room('slide', { n: 3 }); all.open(); advance(2000); all.put({ p: 0, t: 'pass', q: 0 }); advance(300); all.cpu(1); all.cpu(2); advance(300);
  ok('15パズル: 残りが始めからの CPU だけなら、すぐあきらめる', all.cpu(1)?.t === 'pass' && all.cpu(2, clock.t, true)?.t === 'pass');
  let less = 0, sentN = 0;
  for (let i = 0; i < 12; i++) {
    const r = new Room('slide', { n: 2 }); r.open(); advance(5000); r.put({ p: 1, t: 'part', q: 0, c: 12, n: 1 });
    const took = clock.t; for (let t = 0; t < 170000 && r.g.canAct(r.s, 1) && r.s.phase === 'open'; t += 500) { advance(500); const m = r.cpu(1, took, false); if (m && (m.t === 'part' || m.t === 'pass') && r.put({ ...m, p: 1 })) { sentN += 1; if (r.s.parts[1] < 12) less += 1; } }
  }
  ok('15パズル: 代わった CPU が、本人の送った枚数を減らさない', less === 0 && sentN > 0, `減った ${less}/${sentN}`);
}

/* ---------- ⑥色水づくり: 2本の指を重ねて続けて押しても、どちらの滴も入る ---------- */
{
  const at = (id, y = 100) => F({ pointerId: id, isPrimary: id === 1, clientY: y });
  const r = new Room('iromizu'); r.open(); advance(300, { frames: true });
  const btn = (re) => r.root.querySelectorAll('button').find((b) => re.test(b.textContent));
  // 1本目を離す前に2本目を置く（2本目が触れたのは、描き直す前のボタン）
  const both = (a, b) => { fire(a, 'pointerdown', at(1)); fire(b, 'pointerdown', at(2)); fire(a, 'pointerup', at(1)); advance(20); fire(b, 'pointerup', at(2)); advance(20, { frames: true }); };
  const paint = (k) => r.root.querySelectorAll('.im-paint')[k];
  for (let i = 0; i < 5; i++) both(paint(0), paint(1));
  ok('色水づくり: 2本の指を重ねて10滴押すと、10滴入る', r.s.ops[0].length === 10, `${r.s.ops[0].length}滴`);
  both(btn(/捨てて/), btn(/決定/));
  ok('色水づくり: 「捨てる」と「決定」を重ねても、0滴のまま決まらない', !r.s.done[0] && r.s.ops[0].at(-1) === 'reset', `決まった=${r.s.done[0]} ${r.s.ops[0].slice(-2)}`);
  for (let i = 0; i < 29; i++) { fire(paint(0), 'pointerdown', at(1)); fire(r.root, 'pointerup', at(1)); }
  both(paint(0), paint(1)); const n30 = r.s.mix[0].reduce((x, y) => x + y, 0); both(btn(/決定/), btn(/決定/)); advance(700, { frames: true });
  ok('色水づくり: 30滴の境で重ねても、そのあとの決定が通る', n30 === 30 && r.s.done[0] && r.s.ops[0].filter((x) => x === 'ok').length === 1, `${n30}滴・決まった=${r.s.done[0]}`);
}

/* ---------- ⑦ナンプレ: 解き終わった人の画面でも、盤を見るボタンの名前が替わる ---------- */
{
  const names = (r) => r.root.querySelectorAll('button').filter((b) => !b.closest('.cc-opps')).map((b) => b.textContent).join('｜');
  const run = (how) => {
    const r = new Room('nanpure'); r.open(); advance(400000);
    if (how === 'done') r.put({ p: 0, t: 'done', grid: r.s.answer.join(''), ms: 400000 }); else if (how === 'pass') r.put({ p: 0, t: 'pass' });
    const was = names(r), wrap = r.root.firstElementChild; r.names = ['ぼく', '隠した人', 'たろう']; r.draw();
    return { was: /さくら/.test(was), now: names(r), same: r.root.firstElementChild === wrap };
  };
  const d = run('done'), p = run('pass'), me = run('open');
  ok('ナンプレ: 解いた人・あきらめた人の画面で、隠した人の名前がボタンに残らない', d.was && p.was && !/さくら/.test(d.now + p.now) && /隠した人/.test(d.now) && /隠した人/.test(p.now), `解いた「${d.now.slice(0, 60)}」・あきらめた「${p.now.slice(0, 60)}」`);
  ok('ナンプレ: 解いている間は、名前が替わっても盤を作り直さない', me.same);
}

/* ---------- ⑧てんびん当て: 代わった CPU は、本人がはかった回数より少ない回数で答えない ---------- */
{
  const run = ({ w, own = false, cap = false, retry = false, self = false }) => {
    const r = new Room('tenbin', { rules: { cap, retry }, me: self ? 1 : 0 }); r.open(); advance(1000, { frames: true });
    const key = `tenbin:${r.s.seed}:${r.s.q}`;
    if (self) for (let i = 0; i < w; i++) { for (const [k, t] of [[0, 1], [1, 2]]) for (let j = 0; j < t; j++) fire(r.root.querySelectorAll('.tb-ball')[k], 'click'); fire(r.root.querySelectorAll('button').find((b) => /はかる/.test(b.textContent)), 'click'); advance(1500, { frames: true }); fire(r.root.querySelectorAll('button').find((b) => /ぜんぶ下ろす/.test(b.textContent)), 'click'); }
    else r.g.onStream({ key, w }, 1);
    const took = clock.t; const out = [];
    for (let t = 0; t < 60000 && r.g.canAct(r.s, 1) && r.s.ans[1] === null; t += 200) { advance(200); const m = r.cpu(1, took, own); if (m?.t === 'ans') { out.push(m.w); if (!r.put({ ...m, p: 1 })) return { out, no: true }; } }
    return { out, key: r.g.id, cap: r.g.id };
  };
  let less = 0, no = 0, none = 0, selfLess = 0, hugeNo = 0;
  for (let i = 0; i < 12; i++) {
    const a = run({ w: 5, retry: i % 2 === 1 }); if (a.out.some((v) => v < 5)) less += 1; if (a.no) no += 1; if (!a.out.length) none += 1;
    const c = run({ w: 1e6, cap: i % 2 === 1 }); if (c.no || !c.out.length) hugeNo += 1;
  }
  const h = run({ w: 3, self: true }); if (!h.out.length || h.out[0] < 3) selfLess = 1;
  ok('てんびん当て: 代わった CPU が、本人のはかった回数より少ない回数で答えない', less === 0 && no === 0 && none === 0, `少ない ${less}・弾かれた ${no}・答えない ${none}（12回）`);
  ok('てんびん当て: 部屋を作った人が自分の画面ではかった回数も見る', !selfLess, JSON.stringify(h.out));
  ok('てんびん当て: 届いた回数が大きすぎても、答えが弾かれない', hugeNo === 0, `${hugeNo}/12`);
  const o = run({ w: 5, own: true });
  ok('てんびん当て: 始めからの CPU は予定の回数で答える', o.out.length > 0 && o.out[0] < 5, JSON.stringify(o.out));
}

if (stat.errs.length) ok('例外が出ない', false, stat.errs[0].stack);
console.log(bad ? `NG ${bad}件` : '全部 OK');
process.exit(bad ? 1 : 0);
