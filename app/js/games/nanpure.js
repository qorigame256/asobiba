// ナンプレ早解き。全員に同じナンプレ（ナンバープレース）を1問出し、早く解いた順に順位を付ける。「数独」はニコリの登録商標なので使わない。
// 2026-10-28 本人の決定（Claude が出した案から本人が選んだ。分かれ目は Claude の推奨を本人が承認）:
//   名前は「ナンプレ早解き」。1問で早く解いた順に順位。大きさは 9×9（最初）・6×6（短い版）。
//   まちがえた数字を入れても知らせず、全部埋まって正しいときに完成。ほかの人が何マス埋めたかは割合で見える。
// Claude の判断:
//   - 問題は tools/make-nanpure.mjs が前もって作って nanpure-data.js に書き出したもの（答えが1つだけになる問題。画面で作ると時間がかかるため）。
//     9×9 は最初から46マス、6×6 は18マス埋まっている（2026-10-30 本人の依頼で、34マス・14マスから増やした。2026-11-03 本人の依頼「もう少し簡単に」で 9×9 を40マスから46マスへ）。
//   - 制限時間は 9×9 が20分、6×6 が8分。全員が解くかあきらめたら1.5秒で締め切る。解けなかった人は同じ最下位。
//   - 送るのは解いた盤（数字の文字列）。apply で答えと同じかを確かめる。進み具合は見た目だけ送りっぱなし（o.stream）。
//   - 同じ数字・選んだマスの段と列と枠を薄く光らせる（まちがいの場所は光らせない）。PC は数字キー・矢印キー・Backspace でも入れられる。
// 2026-10-28 の29回目の案（本人が選んだ。分かれ目は Claude の判断）:
//   - 「まちがいの知らせ」（鍵は hint。なし（最初）・あり）: 答えとちがう数字を入れたら赤く出す（たて・よこのぶつかりではなく、答えとちがうか）。
//     手伝いの好みなので、待合室のおまかせでは抽選しない（main.js の KEEP_KEYS の hint）。
//   - 「問題の数」（鍵は rounds。1問（最初）・3問）: 3問は 6×6 のときだけ（9×9 は1問で10分以上かかるため、9×9 では1問のまま）。
//     全員に同じ3問を同じ順で出し、各自が解いたらすぐ次の問題へ進む（ほかの人を待たない）。3問ぜんぶ解くまでの時間で順位。制限時間は15分。
//     1問のときの局面の形と問題の選び方は前と同じ（3問のときも puzzle・answer は1問目）。
// 2026-10-30 本人の依頼: 「仮置き」を足した。数字の下の「✏️ 仮置き」を付けている間は、押した数字をマスの中に小さく書く（もう一度押すと消す。PC は M キーで切り替え）。
//   Claude の判断: 仮置きは自分の画面だけ（送らない）。本当の数字を入れたマスでは仮置きを隠し、消すと元に戻る。仮置き中の ⌫ はそのマスの仮置きを全部消す。
//   本当の数字を入れたら、同じ段・列・枠の仮置きからその数字を消す（手で消す手間を省く）。
// 2026-11-03 本人の依頼: 埋め終わった数字（その数字が入るマスが全部、正しい数字で埋まった）は、下の数字のボタンを灰色にして押せなくし、
//   その数字の入ったマスも消したり書き換えたりできなくする（灰色の字）。まちがいが1つでも混じっていればそのまま（本人の選択）。自分の画面だけ（送らない）。
// 2026-11-22 本人の依頼（3つ）: ①自分で入れた数字を朱色から青に（まちがいの赤と見分ける。style.css の --np-ink）
//   ②解き終わったら・あきらめたら、ほかの人の盤を見られる（観戦の人も。render の canWatch）③詳細設定「時間でヒント」（鍵は clue。あり（最初）・なし）:
//   10秒のあいだ正しい数字が1つも増えなかったら、1マス答えを入れる（render の ui.tick）。clue は手伝いの好みなので、おまかせで抽選しない（KEEP_KEYS）。
// 進行: ready →（3秒）open →（全員済み1.5秒 / 制限時間）end
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'done', grid, ms, k?（3問のとき何問目か。0 から） } / { p, t: 'pass' }

import { mulberry32, shuffle, askSure } from './util.js';
import { NANPURE } from './nanpure-data.js';
import { since, scoreChips, timeBar, secText } from './party.js';

const READY_MS = 3000;
const GRACE_MS = 1500;
export const SHAPES = { 9: { n: 9, br: 3, bc: 3, givens: 46 }, 6: { n: 6, br: 2, bc: 3, givens: 18 } };

/* ---------- 作る・解く（画面に依存しない。tools/make-nanpure.mjs と自動確認も使う） ---------- */

const peersCache = {};
function peersOf(sh) {
  if (peersCache[sh.n]) return peersCache[sh.n];
  const { n, br, bc } = sh;
  const out = [];
  for (let i = 0; i < n * n; i++) {
    const r = Math.floor(i / n), c = i % n, set = new Set();
    for (let k = 0; k < n; k++) { set.add(r * n + k); set.add(k * n + c); }
    const r0 = r - (r % br), c0 = c - (c % bc);
    for (let y = 0; y < br; y++) for (let x = 0; x < bc; x++) set.add((r0 + y) * n + c0 + x);
    set.delete(i);
    out.push([...set]);
  }
  return (peersCache[n] = out);
}
// 解の数を limit まで数える（g は 0 が空き。書き換えずに使う）。rnd を渡すと最初の解を無作為な順で探し、first に入れる
export function countSolutions(g0, sh, limit = 2, rnd = null, first = null) {
  const g = g0.slice();
  const peers = peersOf(sh);
  let count = 0;
  const rec = () => {
    let best = -1, bestOpts = null;
    for (let i = 0; i < g.length; i++) {
      if (g[i]) continue;
      const used = new Set(peers[i].map((j) => g[j]));
      const opts = [];
      for (let v = 1; v <= sh.n; v++) if (!used.has(v)) opts.push(v);
      if (!opts.length) return;
      if (!bestOpts || opts.length < bestOpts.length) { best = i; bestOpts = opts; if (opts.length === 1) break; }
    }
    if (best < 0) { count++; if (first && count === 1) first.push(...g); return; }
    for (const v of rnd ? shuffle(bestOpts, rnd) : bestOpts) {
      g[best] = v;
      rec();
      if (count >= limit) return;
    }
    g[best] = 0;
  };
  rec();
  return count;
}
// 種から1問作る。{ puzzle, answer }（どちらも数字の並び。puzzle の 0 が空き）
export function makePuzzle(size, seed) {
  const sh = SHAPES[size];
  const rnd = mulberry32(seed);
  const answer = [];
  countSolutions(Array(sh.n * sh.n).fill(0), sh, 1, rnd, answer);
  const g = answer.slice();
  let left = g.length;
  for (const i of shuffle([...g.keys()], rnd)) {
    if (left <= sh.givens) break;
    const keep = g[i];
    g[i] = 0;
    if (countSolutions(g, sh, 2) === 1) left--;
    else g[i] = keep;
  }
  return { puzzle: g, answer };
}
// nanpure-data.js の1行（「9:問題:答え」）
export const PUZZLES = NANPURE.trim().split(/\s+/).map((row) => {
  const [n, p, a] = row.split(':');
  return { size: Number(n), puzzle: [...p].map(Number), answer: [...a].map(Number) };
});

const sizeOf = (r) => (Number(r.size) === 6 ? 6 : 9);
const countOf = (s) => s.qs?.length ?? 1;
const limitOf = (s) => (s.size === 6 ? (countOf(s) > 1 ? 15 : 8) : 20) * 60000;
const KEY = (s) => `nanpure:${s.seed}`;
const clone = (s) => ({ ...s, solved: s.solved.slice(), passed: s.passed.slice(), ...(s.qs ? { prog: s.prog.slice() } : {}) });
const progOf = (s, p) => (s.qs ? s.prog[p] : s.solved[p] !== null ? 1 : 0); // 解いた問題の数
const qOf = (s, k) => (s.qs ? s.qs[k] : s); // k 問目の { puzzle, answer }
const doneOf = (s, p) => s.solved[p] !== null || s.passed[p];
// 順位（1 から）。解いた人は速い順、解けなかった人は全員同じ最下位
export function placesOf(solved) {
  const ok = solved.filter((v) => v !== null);
  return solved.map((v) => (v === null ? ok.length + 1 : 1 + ok.filter((x) => x < v).length));
}

let loc = null; // { key, cells, sel, sent }
const locs = new Map(); // 問題ごとの loc（鍵は loc.key）
let ui = null;
const progress = new Map(); // 席 → 埋めたマスの数（見た目だけ）
const boards = new Map(); // 席 → { k: 何問目か, g: 盤の数字の文字列 }（解き終わったあとにほかの人の盤を見るため。見た目だけ）
let watch = { key: '', p: undefined }; // 解き終わった人・観戦の人がいま見ている席（undefined は最初の見え方）
const CLUE_MS = 10000; // 時間でヒント: 正しい数字が増えないままこの時間がたったら、1マス答えを入れる
// 時間でヒントを見る時計（1つだけ。描き直しでは増やさない）
if (typeof setInterval === 'function' && typeof document !== 'undefined') setInterval(() => ui?.tick?.(), 500);
const cpuPlan = new Map();
let keysBound = false;
function bindKeys() {
  if (keysBound || typeof document === 'undefined') return;
  keysBound = true;
  document.addEventListener('keydown', (e) => {
    if (!ui?.press || !ui.wrap.isConnected || e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')) return;
    // 小窓（「あきらめますか？」の askSure など）が出ている間は盤に入れない（ブラウザの confirm は止めていた。2026-12-08 の Codex の点検）
    if (document.querySelector('body > .invite-pop:not(.closing)')) return;
    if (ui.press(e.key)) e.preventDefault();
  });
}

export default {
  id: 'nanpure',
  name: 'ナンプレ早解き',
  icon: '9️⃣',
  desc: 'たて・よこ・枠に同じ数字が入らないように埋める。早く解いた人の勝ち',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'size', label: '大きさ', desc: '9×9 は1問10分前後。6×6 は数分で解ける短い版', def: '9', choices: [['9', '9×9'], ['6', '6×6（短い版）']] },
    { key: 'rounds', label: '問題の数', desc: '3問は 6×6 のときだけ。続けて解き、3問ぜんぶ解くまでの時間で順位', def: 1, choices: [[1, '1問'], [3, '3問（6×6 のとき）']] },
    { key: 'hint', label: 'まちがいの知らせ', desc: '答えとちがう数字を入れたら赤く出す', def: false },
    { key: 'clue', label: '時間でヒント', desc: '10秒のあいだ正しい数字が1つも増えなかったら、空いているマスを1つ答えで埋める（緑の字）', def: true },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { size: '9', ...rules };
    const size = sizeOf(r);
    const pool = PUZZLES.filter((x) => x.size === size);
    const base = { n, seed, rules: r, size, phase: 'ready', solved: Array(n).fill(null), passed: Array(n).fill(false), step: 0 };
    if (size === 6 && Number(r.rounds) === 3) {
      const qs = shuffle(pool, mulberry32(seed)).slice(0, 3).map((x) => ({ puzzle: x.puzzle, answer: x.answer }));
      return { ...base, puzzle: qs[0].puzzle, answer: qs[0].answer, qs, prog: Array(n).fill(0) };
    }
    const pz = pool[mulberry32(seed)() * pool.length | 0];
    return { ...base, puzzle: pz.puzzle, answer: pz.answer };
  },

  turn() { return null; },
  canAct(s) { return s.phase === 'open'; },
  result(s) {
    if (s.phase !== 'end') return null;
    const place = placesOf(s.solved);
    const any = s.solved.some((v) => v !== null);
    return { winners: any ? place.map((v, p) => (v === 1 ? p : -1)).filter((p) => p >= 0) : [], place, times: s.solved, draw: !any };
  },
  sound(a, b, m, me) { return m.p === me && m.t === 'done' ? 'correct' : m.p === -1 && m.t === 'next' ? 'question' : 'pop'; },
  resultText(res, me, pn) {
    if (!res.winners.length) return 'だれも解けませんでした';
    const who = res.winners.map((p) => (p === me ? 'あなた' : pn(p))).join('・');
    return `${who}がいちばん速く解いた！${res.winners.includes(me) ? '🎉' : ''}（${secText(res.times[res.winners[0]])}）`;
  },
  phaseText(s) { return s.phase === 'ready' ? 'まもなく始まります…' : `${s.size}×${s.size}`; },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open') {
      if ([...Array(s.n).keys()].every((p) => doneOf(s, p))) return { key: 'all', ms: GRACE_MS, move: { t: 'close' } };
      return { key: 'open', ms: limitOf(s) + GRACE_MS, move: { t: 'close' } };
    }
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t === 'next' && s0.phase === 'ready') return { ...clone(s0), phase: 'open', step: s0.step + 1 };
      if (m.t === 'close' && s0.phase === 'open') return { ...clone(s0), phase: 'end', step: s0.step + 1 };
      return null;
    }
    if (s0.phase !== 'open' || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || doneOf(s0, m.p)) return null;
    if (m.t === 'pass') { const s = clone(s0); s.step += 1; s.passed[m.p] = true; return s; }
    if (m.t !== 'done' || typeof m.ms !== 'number' || !(m.ms >= 0) || m.ms > limitOf(s0) + 500) return null;
    const k = progOf(s0, m.p);
    if ((m.k ?? 0) !== k || m.grid !== qOf(s0, k).answer.join('')) return null;
    const s = clone(s0);
    s.step += 1;
    if (s.qs) { s.prog[m.p] += 1; if (s.prog[m.p] < s.qs.length) return s; }
    s.solved[m.p] = Math.round(m.ms);
    return s;
  },

  // CPU: 9×9 は6割・6×6 は7割の確率で、制限時間の35〜85%のころに解く。解かないときは同じころにあきらめる
  cpuDelay() { return 1000; },
  cpu(s, p) {
    if (s.phase !== 'open' || doneOf(s, p)) return null;
    const key = KEY(s) + ':' + p;
    let plan = cpuPlan.get(key);
    if (!plan) {
      plan = { at: limitOf(s) * (0.35 + Math.random() * 0.5), ok: Math.random() < (s.size === 6 ? 0.7 : 0.6), done: false };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 100) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    const t = since(KEY(s));
    const k = progOf(s, p), cnt = countOf(s);
    // 3問のときは、決めたころまでに等しい間を空けて1問ずつ解く（あきらめるときは決めたころに）
    if (plan.done || t < (plan.ok ? (plan.at * (k + 1)) / cnt : plan.at)) return null;
    if (!plan.ok) { plan.done = true; return { t: 'pass' }; }
    if (k + 1 >= cnt) plan.done = true;
    return { t: 'done', grid: qOf(s, k).answer.join(''), ms: Math.round(t), ...(s.qs ? { k } : {}) };
  },

  onStream(d, from) {
    if (!d || !Number.isInteger(d.f)) return;
    progress.set(from, d.f);
    // 盤の数字（2026-11-22 から。前の版の端末は送らない）: 外から来た値なので、数字だけの文字列のときだけ使う
    if (typeof d.g === 'string' && /^[0-9]{36,81}$/.test(d.g)) boards.set(from, { k: Number.isInteger(d.k) && d.k >= 0 && d.k < 3 ? d.k : 0, g: d.g });
    if (ui?.refresh) ui.refresh();
    ui?.paintBoard?.(from);
  },

  render(root, s, o) {
    bindKeys();
    const s0 = s;
    const me = o.me >= 0 ? o.me : null;
    const sh = SHAPES[s.size];
    const N = sh.n;
    const key = KEY(s);
    const blanks = s.puzzle.filter((v) => !v).length; // 1問ぶん（同じ大きさならどの問題も同じ）
    const cnt = countOf(s);
    const res = this.result(s);
    const chipsOf = () => {
      const s = ui?.s ?? s0;
      const res = this.result(s);
      const extra = (p) => {
        if (res) return s.solved[p] !== null ? `<span class="pt-ok">${res.place[p]}位 ${secText(s.solved[p])}</span>` : '<span class="pt-ng">―</span>';
        if (s.solved[p] !== null) return `<span class="pt-ok">解いた！ ${secText(s.solved[p])}</span>`;
        if (s.passed[p]) return '<span class="pt-ng">あきらめ</span>';
        const done = cnt > 1 ? `${progOf(s, p)}/${cnt}問` : '';
        if ((p === me && !o.watching) || !progress.has(p)) return done ? `<span>${done}</span>` : '';
        return `<span>${done ? done + ' ' : ''}${Math.floor((Math.max(0, progress.get(p) - progOf(s, p) * blanks) / blanks) * 100)}%</span>`;
      };
      const c = scoreChips(o, s.solved.map(() => 0), { won: res?.winners ?? [], extra, steady: true });
      c.querySelectorAll('.pt-score').forEach((x) => x.remove());
      return c;
    };
    const mine = me !== null ? Math.min(progOf(s, me), cnt - 1) : 0; // この端末が解いている問題
    const mount = `${s.seed}:${s.phase}:${me}:${me !== null && doneOf(s, me)}:${mine}:${!!o.canMove}:${!!o.watching}`; // 動かせるかが変わったら作り直す（観戦から席に入ったとき）
    // 見ているほかの人の盤も描き直す（その人の完成の手が届いたら、送りっぱなしの盤が欠けていても答えの盤にする。2026-11-24 の Codex の点検）
    if (ui?.mount === mount && root.contains(ui.wrap)) { ui.s = s; ui.refresh(); ui.paintBoard?.(watch.p); return; }

    root.innerHTML = '';
    root.className = 'board kj np';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    ui = { mount, wrap, s };
    const cur = ui; // 同じ画面のまま届いた局面は cur.s（上の「見ているほかの人の盤も描き直す」）
    let chips = chipsOf();
    Object.assign(ui, { refresh: () => { const c = chipsOf(); chips.replaceWith(c); chips = c; } });
    wrap.append(chips);
    root.append(wrap);
    const card = document.createElement('div');
    card.className = 'kj-card';
    wrap.append(card);
    if (s.phase === 'ready') {
      progress.clear();
      boards.clear();
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">${N}×${N}${cnt > 1 ? `・${cnt}問続けて` : ''}・${limitOf(s) / 60000}分まで。たて・よこ・太い枠のどれにも 1〜${N} が1つずつ入るように埋める</div>`;
      return;
    }
    if (s.phase === 'open') {
      since(key);
      if (cnt > 1) card.insertAdjacentHTML('beforeend', `<div class="kj-num">第${mine + 1}問 / ${cnt}</div>`);
      card.append(timeBar(key, limitOf(s), { secs: true }));
    } else card.innerHTML = `<div class="kj-sub">答え${cnt > 1 ? `（第${mine + 1}問）` : ''}</div>`;

    const q = qOf(s, mine);
    const lkey = key + ':' + mine;
    // 問題ごとに埋めた分を覚えておく（3問のとき、通信の行き違いで一度前の問題に戻ってからまた進むと、埋めた数字が消えていた。2026-10-28 Codex の点検の指摘）
    loc = locs.get(lkey);
    if (!loc) {
      // clue = 時間でヒントが埋めたマス・good = 正しく埋まっているマスの数・goodAt = 正しい数字が最後に増えた時刻（時間でヒント。2026-11-22）
      loc = { key: lkey, cells: q.puzzle.slice(), memo: q.puzzle.map(() => []), memoOn: false, sel: -1, sent: false, clue: new Set(), good: 0, goodAt: Date.now() };
      locs.set(lkey, loc);
      if (locs.size > 30) locs.delete(locs.keys().next().value);
    }
    // o.canMove も見る: 観戦の人がほかの人の画面を選ぶと me にその席が来るので、見ているだけで埋められて「送った」が残り、
    // あとでその席に入ると解いても送れなかった（2026-10-28 Codex の点検の指摘）
    const playing = s.phase === 'open' && me !== null && o.canMove && !doneOf(s, me) && !loc.sent;
    const showCells = s.phase === 'end' ? q.answer : me === null ? q.puzzle : loc.cells;
    // 解き終わったら（あきらめたあとも）ほかの人の盤を見られる（2026-11-22 本人の依頼「解き終わったら他の人の盤面を観戦できるようにする」）。観戦の人も見られる。
    // Claude の判断: 盤の上に名前の札を並べ、押した人の盤を自分の盤の場所に大きく出す。中身は各自が送りっぱなし（o.stream）で送る盤の数字で、届いていなければ問題のまま。
    // 解き終わる前は見せない（写せてしまうため）。CPU の盤は送られないので並べない
    const mineSeat = me !== null && !o.watching ? me : null; // この端末の人の席（観戦でほかの人の手元を見ているときは無し）
    const canWatch = s.phase === 'open' && (mineSeat === null || doneOf(s, mineSeat) || loc.sent);
    if (watch.key !== key) watch = { key, p: undefined };
    const viewOf = () => (canWatch && watch.p !== undefined ? watch.p : me); // 見ている席（null は問題だけ）
    // いま出す盤: { q: その盤の問題, cells, mine: この端末で埋めている盤か }
    const viewBoard = () => {
      const vp = viewOf();
      if (s.phase !== 'open' || vp === mineSeat) return { q, cells: showCells, mine: showCells === loc.cells };
      if (vp === null) return { q, cells: q.puzzle, mine: false };
      if (cur.s.solved[vp] !== null) { const vq = qOf(s, cnt - 1); return { q: vq, cells: vq.answer, mine: false }; }
      const b = boards.get(vp);
      if (!b || b.g.length !== N * N) return { q, cells: q.puzzle, mine: false };
      const vq = qOf(s, Math.min(b.k, cnt - 1));
      return { q: vq, cells: [...b.g].map(Number), mine: false };
    };
    const grid = document.createElement('div');
    grid.className = 'np-grid';
    grid.style.setProperty('--n', N);
    const note = document.createElement('p');
    note.className = 'cc-log';
    const tiles = [];
    const keys = []; // 下の数字のボタン（1〜N）
    // 埋め終わった数字: その数字が入るマスが全部、正しい数字で埋まっている（まちがいが混じっていれば入れない）。
    // ほかのマスにまちがえて同じ数字を入れていても入れない（入れると、まちがえたマスまで固まって消せず、解けなくなった。2026-11-04 Codex の点検の指摘）
    const doneDigits = () => new Set(Array.from({ length: N }, (_, k) => k + 1).filter((d) => q.answer.every((a, i) => (a === d) === (loc.cells[i] === d))));
    const locked = (i) => !q.puzzle[i] && !!loc.cells[i] && doneDigits().has(loc.cells[i]);
    const draw = () => {
      const vb = viewBoard();
      const vq = vb.q;
      const cells = vb.cells;
      const sel = vb.mine ? loc.sel : -1;
      const done = playing ? doneDigits() : new Set();
      const sv = sel >= 0 ? cells[sel] : 0;
      const sr = Math.floor(sel / N), sc = sel % N;
      tiles.forEach((t, i) => {
        const r = Math.floor(i / N), c = i % N;
        const v = cells[i];
        const mm = !v && vb.mine && cells === loc.cells ? loc.memo[i] : null;
        if (mm?.length) t.innerHTML = `<span class="np-memo" style="--m:${sh.bc}">${Array.from({ length: N }, (_, k) => `<i>${mm.includes(k + 1) ? k + 1 : ''}</i>`).join('')}</span>`;
        else t.textContent = v || '';
        const same = sel >= 0 && (r === sr || c === sc || (Math.floor(r / sh.br) === Math.floor(sr / sh.br) && Math.floor(c / sh.bc) === Math.floor(sc / sh.bc)));
        t.className = 'np-cell' + (vq.puzzle[i] ? ' given' : '') + (i === sel ? ' sel' : same ? ' near' : '') + (v && v === sv && i !== sel ? ' same' : '')
          + (s.rules.hint && s.phase === 'open' && vb.mine && me !== null && v && !vq.puzzle[i] && v !== vq.answer[i] ? ' bad' : '')
          + (vb.mine && loc.clue.has(i) && s.phase === 'open' ? ' clue' : '')
          + (playing && v && !q.puzzle[i] && done.has(v) ? ' locked' : '')
          + (c % sh.bc === sh.bc - 1 && c < N - 1 ? ' br' : '') + (r % sh.br === sh.br - 1 && r < N - 1 ? ' bb' : '');
      });
      keys.forEach((b, k) => { const d = done.has(k + 1); b.disabled = d; b.classList.toggle('done', d); });
      const filled = loc.cells.filter((v, i) => v && !q.puzzle[i]).length;
      if (s.phase !== 'open') note.textContent = '';
      else if (mineSeat === null) note.textContent = '観戦中'; // ほかの人の画面を見ているときも（me にその席が来る。2026-12-23 の点検）
      else if (s.solved[me] !== null) note.textContent = `解けた！（${secText(s.solved[me])}）ほかの人を待っています`;
      else if (s.passed[me]) note.textContent = 'あきらめました。ほかの人を待っています';
      else if (filled === blanks) note.textContent = s.rules.hint ? '全部埋まったけれど、赤い数字がちがいます' : '全部埋まったけれど、どこかがちがいます（まちがいの場所は教えません）';
      else note.textContent = `マスを選んで下の数字を押す（${filled} / ${blanks}マス）`;
    };
    for (let i = 0; i < N * N; i++) {
      const t = document.createElement('button');
      t.type = 'button';
      t.disabled = !playing;
      t.onclick = () => { loc.sel = i; draw(); };
      tiles.push(t);
      grid.append(t);
    }
    let lastSend = -1e9;
    let sendT = 0;
    let wasFull = loc.cells.every((x, i) => x || q.puzzle[i]);
    // 進み具合と盤を送りっぱなしで送る（0.4秒に1回まで。間に合わなかった分は少しあとにまとめて送る。盤は解き終わった人・観戦の人が見る）
    const sendProgress = (force = false) => {
      if (!o.stream) return;
      const now = performance.now();
      const go = () => {
        sendT = 0;
        lastSend = performance.now();
        const filled = loc.cells.filter((x, i) => x && !q.puzzle[i]).length;
        o.stream({ f: mine * blanks + filled, k: mine, g: loc.cells.join('') });
      };
      if (force || now - lastSend > 400) { clearTimeout(sendT); go(); }
      else if (!sendT) sendT = setTimeout(() => { if (wrap.isConnected) go(); else sendT = 0; }, 400 - (now - lastSend));
    };
    // 埋めたあとに: 送る・描く・そろったら完成を送る（put と時間でヒントから）
    const changed = () => {
      const filled = loc.cells.filter((x, i) => x && !q.puzzle[i]).length;
      // 全部埋まった瞬間だけすぐ送る（埋まったまま直している間は 0.4秒に1回まで。送る数の見張りに捨てられないように。2026-11-24 の Codex の点検）
      sendProgress(filled === blanks && !wasFull);
      wasFull = filled === blanks;
      draw();
      if (loc.cells.join('') === q.answer.join('')) {
        const ms = Math.round(since(key));
        if (ms < limitOf(s)) { loc.sent = true; o.onMove({ t: 'done', grid: loc.cells.join(''), ms, ...(s.qs ? { k: mine } : {}) }); }
      }
    };
    const put = (v) => {
      if (!playing || loc.sent || loc.sel < 0 || q.puzzle[loc.sel] || locked(loc.sel) || loc.clue.has(loc.sel)) return; // 時間でヒントが埋めたマスは動かせない
      if (v && doneDigits().has(v)) return; // 埋め終わった数字は押せない
      if (loc.memoOn) { // 仮置き: 小さく書く・消す（送らない）
        const m = loc.memo[loc.sel];
        loc.memo[loc.sel] = !v ? [] : m.includes(v) ? m.filter((x) => x !== v) : [...m, v];
        draw();
        return;
      }
      const was = loc.cells[loc.sel];
      loc.cells[loc.sel] = v;
      if (v) for (const j of peersOf(sh)[loc.sel]) loc.memo[j] = loc.memo[j].filter((x) => x !== v);
      // 正しい数字を入れたら、時間でヒントの時計をすぐ0に戻す（0.5秒ごとの数え直しの間に1つ消して1つ入れると、数が同じで戻らなかった。2026-11-24 の Codex の点検）。
      // もう正しい数字が入っているマスに同じ数字を押し直しても戻さない（正しい数字が増えていないため。同日の2回目の点検）
      if (v && v !== was && v === q.answer[loc.sel]) { loc.good = loc.cells.filter((x, i) => !q.puzzle[i] && x === q.answer[i]).length; loc.goodAt = Date.now(); }
      changed();
    };
    // 時間でヒント（詳細設定 clue。2026-11-22 本人の依頼「10秒間正しい答えが一つも入らなかったら、ランダムで一つ答えを埋める」。最初は あり は本人の選択）:
    // 正しく埋まっているマスの数が増えたら時計を0に戻し、増えないまま10秒たったら、空いているかまちがっているマスを1つくじで選んで答えを入れる（緑の字・動かせない）。
    // Claude の判断: 自分の画面だけで決める（送る手は今までと同じ「解いた盤」だけ。くじは Math.random でよい）。消して減ったときは時計を戻さない。仮置き中も数える
    ui.tick = playing && s.rules.clue !== false ? () => {
      if (!playing || loc.sent || !wrap.isConnected || since(key) >= limitOf(s)) return;
      const now = Date.now();
      const good = loc.cells.filter((v, i) => !q.puzzle[i] && v === q.answer[i]).length;
      if (good > loc.good) { loc.good = good; loc.goodAt = now; return; }
      loc.good = good;
      if (now - loc.goodAt < CLUE_MS) return;
      const open = q.answer.map((a, i) => i).filter((i) => !q.puzzle[i] && loc.cells[i] !== q.answer[i]);
      if (!open.length) return;
      const i = open[Math.floor(Math.random() * open.length)];
      loc.cells[i] = q.answer[i];
      loc.memo[i] = [];
      for (const j of peersOf(sh)[i]) loc.memo[j] = loc.memo[j].filter((x) => x !== q.answer[i]);
      loc.clue.add(i);
      loc.good = good + 1;
      loc.goodAt = now;
      changed();
    } : null;
    // ほかの人の盤を見る名前の札（解き終わったあと・観戦の人）
    if (canWatch) {
      const seats = s.solved.map((_, p) => p).filter((p) => p !== mineSeat && (!o.cpu?.[p] || o.sub?.[p])); // 部屋を出た人の席（o.sub）は、出る前に届いた盤を見せる（15パズルのほかの人の盤と同じ）
      const who = document.createElement('div');
      who.className = 'np-who';
      const btns = [];
      const opts = [...(mineSeat !== null ? [[mineSeat, 'あなた']] : me !== null ? [[me, o.names[me]]] : [[null, '問題']]), ...seats.filter((p) => p !== me).map((p) => [p, o.names[p]])];
      const paintWho = () => btns.forEach(([p, b]) => b.classList.toggle('on', viewOf() === p));
      for (const [p, name] of opts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn small ghost';
        b.textContent = name;
        b.onclick = () => { watch.p = p; paintWho(); draw(); };
        btns.push([p, b]);
        who.append(b);
      }
      if (opts.length > 1) {
        const cap = document.createElement('div');
        cap.className = 'np-who-cap';
        cap.textContent = '👀 ほかの人の盤を見る';
        wrap.append(cap, who);
        paintWho();
      }
      ui.paintBoard = (from) => { if (viewOf() === from) draw(); };
    } else ui.paintBoard = null;
    wrap.append(grid, note);
    if (playing) {
      const pad = document.createElement('div');
      pad.className = 'np-pad';
      pad.style.setProperty('--n', N + 1);
      for (let v = 1; v <= N; v++) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary np-key';
        b.textContent = v;
        b.onclick = () => put(v);
        keys.push(b);
        pad.append(b);
      }
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn secondary np-key'; // 数字のボタンと同じ枠に（2026-11-17 見た目の点検。⌫ だけ枠が無かった）
      del.textContent = '⌫';
      del.setAttribute('aria-label', '消す');
      del.onclick = () => put(0);
      pad.append(del);
      const memoBtn = document.createElement('button');
      memoBtn.type = 'button';
      const paintMemo = () => {
        memoBtn.className = 'btn np-memo-btn ' + (loc.memoOn ? 'primary' : 'ghost');
        memoBtn.textContent = loc.memoOn ? '✏️ 仮置き中（押すと戻る）' : '✏️ 仮置き';
        memoBtn.setAttribute('aria-pressed', String(loc.memoOn));
      };
      memoBtn.onclick = () => { loc.memoOn = !loc.memoOn; paintMemo(); };
      paintMemo();
      ui.memoBtn = memoBtn;
      const pass = document.createElement('button');
      pass.type = 'button';
      pass.className = 'btn ghost kj-pass';
      pass.textContent = 'あきらめる';
      pass.onclick = () => { askSure('あきらめますか？（このあとは解けません）').then((ok) => { if (ok) { pass.disabled = true; o.onMove({ t: 'pass' }); } }); };
      wrap.append(pad, memoBtn, pass);
      ui.press = (k) => {
        const MOV = { ArrowUp: -N, ArrowDown: N, ArrowLeft: -1, ArrowRight: 1 };
        if (MOV[k] !== undefined) { loc.sel = loc.sel < 0 ? 0 : Math.max(0, Math.min(N * N - 1, loc.sel + MOV[k])); draw(); return true; }
        if (/^[1-9]$/.test(k) && Number(k) <= N) { put(Number(k)); return true; }
        if (k === 'Backspace' || k === 'Delete' || k === '0') { put(0); return true; }
        if (k === 'm' || k === 'M') { ui.memoBtn?.click(); return true; }
        return false;
      };
    } else ui.press = null;
    draw();
  },
};
