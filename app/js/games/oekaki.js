// お絵描き当て。2〜10人。CPU は入らない（絵を描いたり当てたりできないため）。
// 1人ずつ順番に描く人になり、お題の絵を描く。ほかの人は答えを文字で打ち込む。全員が1回ずつ描いたら終わり（2026-10-05 本人承認）。
// 答えはひらがなにそろえて自動で答え合わせする（カタカナ・漢字の書き方もお題ごとに正解にしてある）。外れた答えは全員に見える。
// 早く当てた人ほど点が高く、描いた人にも当てた人の数だけ点が入る（2026-10-05 本人承認）。
// 点数（Claude の判断）: 当てた人は 1番目 10点・2番目 8点・3番目 6点・それより後 5点。描いた人は当てた人1人につき3点。
// 1回の制限時間は詳細設定で 60／80（最初）／120秒。全員が当てるか時間が来たら、答えを5秒見せて次の人へ。描く人は「あきらめる」で早く終われる。
// お題は oekaki-data.js から対局の種で選ぶ（同じ対局で同じお題は出ない）。
// 当てる人の画面には、前から答えの文字数（○○○）を出している。詳細設定「ヒント」をありにすると、残り時間が4分の1になったら
// 最初の1文字も見せる（2026-10-06 の8回目。見せるだけで点は変わらない。時間は各端末で画面に出てからの時間で計り、手には入れない）。
// 詳細設定「お題を選ぶ」をありにすると（2026-10-07 の12回目）、描く人の番の始めに、描く人にだけお題を2つ見せて選んでもらう（phase 'choose'）。
// 2つのお題は、なしと同じく対局の種でまぜたお題の並びから、n回目（0から数える）は 2n番目とその次（ほかの回と重ならない。選ばなかったお題もその対局では出ない）。
// 選ぶまでは描けず、答えも打てない。10秒たったら進行役が1つ目に決める（描く人が部屋を出ていても進む）。制限時間は選んだあとから数える。
// なしのときは、お題の並びも局面の形も前と同じ。
// 詳細設定「インクの量」をありにすると（2026-10-07 の14回目）、1回に描ける線の長さが INK まで（絵の幅の8本ぶん）。局面の ink に使った量を持つ
// （ありのときだけ。なしでは局面の形は前と同じ）。量は線の長さだけで数え、太さは関係ない。消しゴムは使わない。
// 「1つ戻す」「全部消す」で消した線のインクは戻る（失敗しても描き直せるように。Claude の判断）。
// 長さは座標の整数から Math.sqrt で数えて丸める（どの端末でも同じ数になるように。Math.hypot は端末で末尾がずれることがある）。
// 足りない線は届いた手の側で、インクがなくなる所で切る（clipInk）。描く人の画面でも同じ所でペンが止まる。
//
// 描いた線は、ペンを動かしている間 0.5秒ごとに区切って「線」の手として送る（離れていても描いている途中が見えるように）。
// 座標は 0〜999（絵の左上が 0）を2文字ずつに縮めて送る（ENC）。手の一覧を毎回まるごと送る作りなので、送る量を小さくしたい。
// 手: { p, t: 'line', k, g: ひと筆の番号, c: 色, w: 太さ, d: 座標の文字列 } / { p, t: 'undo', k } / { p, t: 'clear', k } / { p, t: 'giveup', k }
//     （k = 描く人のこの回の手の数。同じ手が2回届いても2回目は反則になる）
//     { p, t: 'guess', n: その人のこの回の答えの数, text } / 進行役（p = -1）: { t: 'end', turn } / { t: 'next', turn }
//     お題を選ぶ: { p, t: 'choose', k, i: 0 か 1 } / 進行役の時間切れ: { t: 'choose', turn }（1つ目に決める）
//     部屋を出た当てる人の席（CPU が送る）: { p, t: 'skip', turn }（この回は降りる。局面の out に入れ、当てた人と合わせて全員になったら回を終える）
// ほかの人の答えとぶつかると、ホストの一覧に合わせた描く人の局面から、送ったばかりの線が一度消える。そのまま描き続けると手の番号 k が重なって
// 線が弾かれるので、描く人の端末は送った手を drawQueue に持ち、画面と k はそれを足した局面で決め、届いていない分は順に送り直す（2026-12-23 の点検）

import { mulberry32, shuffle, esc, askSure } from './util.js';
import { kana, scoreChips, leaders, ranks, winnersText, timeBar, since } from './party.js';
import { TOPICS } from './oekaki-data.js';
import { shown, isBad } from '../filter.js';

export const COLORS = ['#2d2a26', '#e04b3c', '#2f6fb3', '#3a9d55', '#e8a913', '#8a5a35', '#ffffff'];
const COLOR_NAMES = ['黒', '赤', '青', '緑', '黄', '茶', '消しゴム'];
const WIDTHS = [6, 14, 34];
const SHOW_MS = 5000;
const MAX_TEXT = 20;
const MAX_D = 2400; // 1つの線の手の座標の文字数の上限（0.5秒ぶんには十分）
const GUESS_PT = [10, 8, 6];
const DRAWER_PT = 3;
const HINT_AT = 0.75; // ヒントの最初の1文字を見せる時（制限時間のこの割合がたったら＝残り4分の1）
const PICK_MS = 10000; // お題を選ぶ時間
export const INK = 8000; // インクの量（詳細設定）: 1回に描ける線の長さ（座標 0〜999 で数える。絵の幅の8本ぶん）
const ERASER = COLORS.length - 1;

const ENC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function encode(pts) {
  return pts.map(([x, y]) => [x, y].map((v) => ENC[v >> 6] + ENC[v & 63]).join('')).join('');
}
export function decode(d) {
  const out = [];
  for (let i = 0; i + 3 < d.length; i += 4) {
    const v = (j) => ENC.indexOf(d[i + j]) * 64 + ENC.indexOf(d[i + j + 1]);
    out.push([v(0), v(2)]);
  }
  return out;
}
const validD = (d) => typeof d === 'string' && d.length >= 4 && d.length <= MAX_D && d.length % 4 === 0
  && [...d].every((ch) => ENC.includes(ch)) && decode(d).every(([x, y]) => x < 1000 && y < 1000);

// インクの量: 線の長さ（座標の整数から数える。どの端末でも同じ数になるように丸める）
const segInk = (a, b) => Math.round(Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2));
export function inkOf(pts) {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += segInk(pts[i - 1], pts[i]);
  return n;
}
// 残り rem で描ける所まで線を切る。{ pts, used }（1つも描けなければ pts は1点以下）
export function clipInk(pts, rem) {
  const out = [pts[0]];
  let used = 0;
  for (let i = 1; i < pts.length; i++) {
    const c = segInk(pts[i - 1], pts[i]);
    if (used + c <= rem) { out.push(pts[i]); used += c; continue; }
    const left = rem - used;
    if (left > 0 && c > 0) {
      const [x0, y0] = pts[i - 1];
      const q = [Math.round(x0 + ((pts[i][0] - x0) * left) / c), Math.round(y0 + ((pts[i][1] - y0) * left) / c)];
      const k = segInk(pts[i - 1], q);
      if (k > 0 && used + k <= rem) { out.push(q); used += k; }
    }
    break;
  }
  return { pts: out, used };
}
const strokesInk = (strokes) => strokes.reduce((n, st) => n + (st.c === ERASER ? 0 : inkOf(decode(st.d))), 0);

// 答えの読み（ひらがなだけの書き方）。文字数のヒントに使う
export function readingOf(topic) {
  for (const x of topic) {
    const k = kana(x);
    if (/^[ぁ-ゖー]+$/.test(k)) return k;
  }
  return kana(topic[0]);
}

// 当てる人に見せる答えの形（○○○ や り○○）。on はヒントありか、elapsed はこの回が画面に出てからの時間、limit は制限時間（どちらもミリ秒）。
// 文字数はいつも出す（前から）。ヒントありで残り4分の1になったら、最初の1文字を見せる
export function hintText(reading, elapsed, limit, on) {
  const chars = [...reading];
  const first = on && chars.length > 0 && elapsed >= limit * HINT_AT;
  return { mask: first ? chars[0] + '○'.repeat(chars.length - 1) : '○'.repeat(chars.length), len: chars.length, first: first ? chars[0] : null };
}

const clone = (s) => ({ ...s, strokes: s.strokes.slice(), scores: s.scores.slice(), correct: s.correct.slice(), chat: s.chat.slice(), gn: s.gn.slice() });

// 描く人の端末が持つ「この回に送った手」の列。画面に頼らない（時計と時限は差し替えられる）。
//   sync(局面, 回の鍵, 送る関数) … 届いた局面に、まだ入っていない自分の手を足した局面を返す。足りない分は順に送り直す（同じ k なので、2回届いても1回だけ入る）
//   add(局面, 手) … k を付けて送り、当てたあとの局面を返す（当てられない手なら null）
const RESEND_WAIT = 400; // 送ったのに局面に無い手を送り直すまで（たいていはホストの足し直しで戻ってくる）
const RESEND_GAP = 150; // 続けて送るときの間（中継サーバーは1秒10通まで。net.js の sendBudget の8通に収める）
export function drawQueue(game, { now = () => performance.now(), later = (f, ms) => setTimeout(f, ms), cancel = (t) => clearTimeout(t) } = {}) {
  let key = null, base = 0, list = [], next = 0, at = -Infinity, timer = null, real = null, out = null;
  // まだ局面に入っていない手の数（回が終わっていれば 0）
  const late = () => (real && (real.phase === 'draw' || real.phase === 'choose') ? base + list.length - real.dn : 0);
  const plan = (ms) => { cancel(timer); timer = later(() => { timer = null; push(); }, ms); };
  const push = () => {
    if (late() <= 0) return;
    const { dn } = real;
    next = Math.max(next, dn + 1);
    at = now();
    out(list[dn - base]); // 通れば描き直しから sync が呼ばれて real が進む
    if (late() > 0 && timer === null) plan(real.dn > dn ? RESEND_GAP : RESEND_WAIT);
  };
  const check = () => {
    if (late() <= 0) { cancel(timer); timer = null; } else if (real.dn >= next) plan(Math.max(0, RESEND_GAP - (now() - at))); // まだ一度も送っていない手
    else if (timer === null) plan(RESEND_WAIT);
  };
  return {
    sync(s, k, send) {
      real = s;
      out = send;
      if (k !== key || s.dn < base || s.dn > base + list.length) { key = k; base = s.dn; list = []; next = base; } // 別の回・再読み込みのあと
      let v = s;
      if (late() > 0) {
        for (const m of list.slice(s.dn - base)) {
          const n = game.apply(v, { ...m, p: s.turn });
          if (!n) { list.length = v.dn - base; next = Math.min(next, v.dn); break; } // お題が時間切れで先に決まっていた など
          v = n;
        }
      }
      check();
      return v;
    },
    add(v, m) {
      const mv = { ...m, k: v.dn };
      const n = game.apply(v, { ...mv, p: v.turn });
      if (!n) return null;
      list.push(mv);
      if (late() === 1) push(); else check();
      return n;
    },
    stop() { cancel(timer); timer = null; real = null; },
  };
}

function newTurn(s) {
  s.phase = s.pick ? 'choose' : 'draw';
  s.strokes = [];
  if (s.ink !== undefined) s.ink = 0;
  s.dn = 0;
  s.ver += 1;
  s.correct = [];
  delete s.out; // この回を降りた席（部屋を出た人。いるときだけ持つ）
  s.chat = [];
  s.gn = Array(s.n).fill(0);
}

// お題を選ぶ: この回の2つのうち i 番目に決めて、描き始める
function choose(s, i) {
  s.topics = s.topics.slice();
  s.topics[s.turn] = s.opts[s.turn][i];
  s.phase = 'draw';
}

// 当てる人が全員、当てたか降りたか
const allDone = (s) => s.correct.length + (s.out?.length ?? 0) >= s.n - 1;

function endTurn(s, why) {
  s.phase = 'show';
  s.why = why;
  // strokes: 結果の画面の「絵のふりかえり」に使う（2026-11-25 の UI・UX の12回目）。前の局面と配列を分け合わないよう、足すたびに新しい配列にする
  s.history = s.history.concat({ drawer: s.turn, topic: s.topics[s.turn], correct: s.correct.slice(), strokes: s.strokes });
}

const game = {
  id: 'oekaki',
  name: 'お絵描き当て',
  icon: '🎨',
  desc: '1人が絵を描き、ほかの人が何の絵かを当てる。早く当てるほど高い点。2人から',
  ready: true,
  multi: true,
  realtime: true,
  noCpu: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'time', label: '1回の制限時間', desc: '全員が当てたら、時間の前でも次へ進む', def: 80, choices: [[60, '60秒'], [80, '80秒'], [120, '120秒']] },
    { key: 'hint', label: 'ヒント', desc: '残り時間が4分の1になると、当てる人に答えの最初の1文字を見せる（文字数はいつも見える）', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'ink', label: 'インクの量', desc: '1回に描ける線の長さに限りがある（絵の幅の8本ぶん）。少ない線で伝える工夫を楽しむ。「1つ戻す」「全部消す」でインクは戻る', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'pick', label: 'お題を選ぶ', desc: '描く人が2つのお題から描きやすい方を選んでから描く（選ぶ時間は10秒）', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const order = shuffle(TOPICS.map((_, i) => i), mulberry32(seed));
    const s = {
      n, seed, topics: order.slice(0, n), turn: 0, limit: [60, 80, 120].includes(rules.time) ? rules.time : 80,
      hint: rules.hint === 'on',
      scores: Array(n).fill(0), history: [], ver: 0, why: null, step: 0,
    };
    // お題を選ぶ: 回ごとに、まぜた並びから重ならない2つを持つ。お題は選んだときに決まる（なしでは何も足さない）
    if (rules.pick === 'on') {
      s.pick = true;
      s.opts = Array.from({ length: n }, (_, t) => [order[2 * t], order[2 * t + 1]]);
      s.topics = Array(n).fill(null);
    }
    if (rules.ink === 'on') s.ink = 0; // インクの量: 使った量（なしでは何も足さない）
    newTurn(s);
    return s;
  },

  topic(s) { return s.topics[s.turn] == null ? null : TOPICS[s.topics[s.turn]]; },
  ended(s) { return s.turn >= s.n; },
  turn() { return null; },
  canAct(s, p) {
    if (this.ended(s) || p < 0 || p >= s.n) return false;
    if (s.phase === 'choose') return p === s.turn; // 選ぶ間は描く人だけ
    if (s.phase !== 'draw') return false;
    return p === s.turn || !(s.correct.includes(p) || s.out?.includes(p));
  },
  referee(s) {
    if (this.ended(s)) return null;
    if (s.phase === 'choose') return { key: `choose:${s.turn}`, ms: PICK_MS, move: { t: 'choose', turn: s.turn } };
    if (s.phase === 'draw') return { key: `draw:${s.turn}`, ms: s.limit * 1000, move: { t: 'end', turn: s.turn } };
    return { key: `show:${s.turn}`, ms: SHOW_MS, move: { t: 'next', turn: s.turn } };
  },
  cpuDelay() { return 1500; },
  // CPU は入らないので、ここに来るのは部屋を出た人の席だけ。描く人が出たら、その回を終える。当てる人が出たら、その回は降りる（残りの人が当てたら時間を待たずに次へ）
  // （お題を選ぶ間は何もしない。進行役が10秒で1つ目に決め、そのあと終える）
  cpu(s, p) {
    if (s.phase !== 'draw') return null;
    return p === s.turn ? { t: 'giveup', k: s.dn } : { t: 'skip', turn: s.turn };
  },
  sound(a, b, m, me) {
    if (m.t === 'guess') return b.correct.length > a.correct.length ? 'correct' : m.p === me ? 'wrong' : null;
    if (m.t === 'next') return b.turn === me ? 'turn' : 'pop';
    if (m.t === 'choose') return b.turn === me ? null : 'pop'; // 選び終わった（当てる人はここから）
    if (b.phase === 'show' && a.phase === 'draw') return 'question';
    return null;
  },

  result(s) {
    if (!this.ended(s)) return null;
    const winners = leaders(s.scores);
    const rk = ranks(s.scores);
    return { winner: winners[0], winners, ranking: Array.from({ length: s.n }, (_, p) => p).sort((a, b) => rk[a] - rk[b]), place: rk }; // place: 席ごとの順位（同点は同じ。成績表の順位で点）
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s, me, pn) {
    const who = s.turn === me ? 'あなた' : pn(s.turn);
    if (s.phase === 'show') return `答え合わせ（${s.turn + 1}/${s.n}回目）`;
    if (s.phase === 'choose') {
      if (s.turn === me) return `<b>あなた</b>が描く番です。お題を選んでください（${s.turn + 1}/${s.n}回目）`;
      return `<b>${who}</b>がお題を選んでいます…（${s.turn + 1}/${s.n}回目）`;
    }
    if (s.turn === me) return `<b>あなた</b>が描く番です（${s.turn + 1}/${s.n}回目）`;
    return `<b>${who}</b>が描いています${me < 0 || s.correct.includes(me) || s.out?.includes(me) ? '' : '。何の絵か当ててください'}（${s.turn + 1}/${s.n}回目）`;
  },

  apply(s0, m) {
    if (!m || this.ended(s0)) return null;
    if (m.p === -1) {
      if (m.turn !== s0.turn) return null;
      const s = clone(s0);
      s.step += 1;
      if (m.t === 'end' && s.phase === 'draw') { endTurn(s, 'time'); return s; }
      if (m.t === 'choose' && s.phase === 'choose') { choose(s, 0); return s; }
      if (m.t === 'next' && s.phase === 'show') {
        s.turn += 1;
        if (!this.ended(s)) newTurn(s);
        return s;
      }
      return null;
    }
    if (!Number.isInteger(m.p) || !this.canAct(s0, m.p)) return null;
    const s = clone(s0);
    s.step += 1;
    const drawer = m.p === s.turn;
    if (drawer) {
      if (m.k !== s.dn) return null;
      if (s.phase === 'choose') {
        // 選ぶ間は「選ぶ」だけ。選んだら draw になるので、同じ手が2回届いても2回目は反則
        if (m.t !== 'choose' || (m.i !== 0 && m.i !== 1)) return null;
        choose(s, m.i);
      } else if (m.t === 'line') {
        if (!Number.isInteger(m.c) || m.c < 0 || m.c >= COLORS.length || !Number.isInteger(m.w) || m.w < 0 || m.w >= WIDTHS.length) return null;
        if (!Number.isInteger(m.g) || !validD(m.d)) return null;
        let d = m.d;
        if (s.ink !== undefined && m.c !== ERASER) {
          // インクの量: 足りなければ、なくなる所で切る（1つも描けなければ反則）
          const all = decode(d);
          const cut = clipInk(all, INK - s.ink);
          if (cut.used < inkOf(all)) {
            if (cut.pts.length < 2) return null;
            d = encode(cut.pts);
          }
          s.ink += cut.used;
        }
        s.strokes.push({ g: m.g, c: m.c, w: m.w, d });
      } else if (m.t === 'undo') {
        if (!s.strokes.length) return null;
        const g = s.strokes[s.strokes.length - 1].g;
        while (s.strokes.length && s.strokes[s.strokes.length - 1].g === g) s.strokes.pop();
        if (s.ink !== undefined) s.ink = strokesInk(s.strokes); // 消した線のインクは戻る
        s.ver += 1;
      } else if (m.t === 'clear') {
        if (!s.strokes.length) return null;
        s.strokes = [];
        if (s.ink !== undefined) s.ink = 0;
        s.ver += 1;
      } else if (m.t === 'giveup') {
        endTurn(s, 'giveup');
      } else {
        return null;
      }
      s.dn += 1;
      return s;
    }
    if (m.t === 'skip') {
      if (m.turn !== s.turn) return null;
      s.out = [...(s.out ?? []), m.p];
      if (allDone(s)) endTurn(s, s.correct.length ? 'all' : 'gone');
      return s;
    }
    if (m.t !== 'guess' || m.n !== s.gn[m.p] || typeof m.text !== 'string') return null;
    const text = m.text.trim().slice(0, MAX_TEXT);
    if (!text) return null;
    s.gn[m.p] += 1;
    const ok = this.topic(s).some((x) => kana(x) === kana(text));
    if (ok) {
      const rank = s.correct.length;
      s.correct.push(m.p);
      s.scores[m.p] += GUESS_PT[rank] ?? 5;
      s.scores[s.turn] += DRAWER_PT;
      s.chat.push({ p: m.p, ok: true });
      if (allDone(s)) endTurn(s, 'all');
    } else {
      s.chat.push({ p: m.p, text });
    }
    return s;
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const res = this.result(s);
    const key = res ? `${s.seed}:end` : `${s.seed}:${s.turn}`;
    if (ui.key !== key || ui.root !== root || !root.contains(ui.topic)) build(root, s, key, res);
    // 描く人の画面は、まだ局面に入っていない自分の手も足して描く（先頭の drawQueue の説明）
    if (!res && me === s.turn && !o.watching) s = queue.sync(s, `${key}:${me}`, (m) => { if (ui.canvas.isConnected) ui.o.onMove(m); else queue.stop(); });
    ui.s = s;
    ui.o = o;
    const isDrawer = !res && me === s.turn && s.phase === 'draw';

    // 参加者と点数
    const chips = scoreChips({ ...o, me }, s.scores, {
      won: res ? res.winners : [],
      turn: res ? null : s.turn,
      extra: (p) => (res ? '' : p === s.turn ? '✏️ 描く人' : s.correct.includes(p) ? `<span class="pt-ok">正解 ${s.correct.indexOf(p) + 1}番</span>` : ''),
    });
    ui.chips.replaceWith(chips);
    ui.chips = chips;

    // お題・ヒント・答え
    ui.res = res;
    ui.isDrawer = isDrawer;
    showTopic();

    // お題を選ぶボタン（描く人の画面にだけ出す）
    const choosing = !res && s.phase === 'choose' && me === s.turn && o.canMove;
    ui.pick.hidden = !choosing;
    if (choosing) {
      ui.pick.querySelectorAll('button').forEach((b, i) => { b.textContent = TOPICS[s.opts[s.turn][i]][0]; });
    }

    // 残り時間の帯（場面が替わったら作り直す）。ヒントの最初の1文字も、ここで決めた時刻に出す（render を待たない）
    // 描く時間はこの鍵（…:draw）で計るので、お題を選んだあとから数え始める
    const barKey = res ? '' : `oe:${s.seed}:${s.turn}:${s.phase}`;
    if (ui.barKey !== barKey) {
      ui.barKey = barKey;
      const ms = s.phase === 'draw' ? s.limit * 1000 : s.phase === 'choose' ? PICK_MS : SHOW_MS;
      const bar = barKey ? timeBar(barKey, ms) : document.createElement('div');
      ui.bar.replaceWith(bar);
      ui.bar = bar;
      clearTimeout(ui.hintTimer);
      if (barKey && s.phase === 'draw' && s.hint) {
        ui.hintTimer = setTimeout(() => { if (ui.barKey === barKey) showTopic(); }, Math.max(0, s.limit * 1000 * HINT_AT - since(barKey)) + 30);
      }
    }

    if (res) { showAlbum(s, o, nameP); return; } // 終わったら点数と絵のふりかえりだけ（下の部品は root に入っていない）
    paint(s, !!o.hidden?.[s.turn]); // 「この人を隠す」を押した人の絵は描かない
    // インクの量（詳細設定）: 残りを帯で見せる（当てる人にも見える）
    ui.ink.hidden = res || s.ink === undefined || s.phase !== 'draw';
    if (!ui.ink.hidden) {
      const left = Math.max(0, INK - s.ink);
      ui.ink.querySelector('i').style.width = `${(left / INK) * 100}%`;
      ui.ink.querySelector('span').textContent = left ? `インク 残り ${Math.ceil((left / INK) * 100)}%` : isDrawer ? 'インクがなくなりました（消しゴム・1つ戻すは使えます）' : 'インクがなくなりました';
      ui.ink.classList.toggle('low', left < INK * 0.2);
    }
    ui.canvas.classList.toggle('drawing', isDrawer && o.canMove);
    ui.tools.hidden = !(isDrawer && o.canMove);
    if (!ui.tools.hidden) syncTools();

    // 答えの記録
    const log = document.createElement('div');
    log.className = 'oe-chat';
    for (const c of s.chat.slice(-30)) {
      const line = document.createElement('div');
      line.className = c.ok ? 'ok' : '';
      line.innerHTML = c.ok ? `🎉 <b>${esc(nameP(c.p))}</b>が正解！` : `<b>${esc(nameP(c.p))}</b>: ${esc(shown(c.text, o.hidden?.[c.p]))}`;
      log.append(line);
    }
    if (!s.chat.length && !res) log.innerHTML = '<div class="um-muted">ここに答えが出ます</div>';
    ui.chat.replaceWith(log);
    ui.chat = log;
    log.scrollTop = log.scrollHeight;

    // 答えの入力欄（打っている途中の文字が消えないよう、作り直さずに出し入れだけする）
    const canGuess = !res && me !== null && me !== s.turn && s.phase === 'draw' && o.canMove;
    ui.form.hidden = !canGuess;
    if (!res && me !== null && me !== s.turn && s.correct.includes(me) && s.phase === 'draw') {
      ui.note.textContent = `${o.watching ? `${o.names[me]}は` : ''}正解！ ほかの人が当てるのを待っています`;
    } else if (!res && me !== null && !o.watching && s.out?.includes(me) && s.phase === 'draw') {
      ui.note.textContent = '次の回から答えられます'; // 部屋を出ている間に、この回を降りた
    } else {
      ui.note.textContent = '';
    }
  },
};
export default game;

/* ---------- 画面の部品（描き直しで消えないよう、回ごとに1回だけ作る） ---------- */

const ui = { key: null };
const queue = drawQueue(game);

// お題の欄（お題・文字数とヒント・答え）。render と、ヒントを出す時刻の両方から呼ぶ。同じ中身なら書き換えない
function showTopic() {
  const { s, o, res, isDrawer } = ui;
  const me = o.me >= 0 ? o.me : null;
  const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
  const t = res ? null : TOPICS[s.topics[s.turn]];
  let html;
  if (res) {
    html = '<div class="um-label">おしまい　絵のふりかえり</div><small>絵を押すと、描いた順にもう一度見られます</small>'; // 絵・お題・正解の人数は下の album に並べる
  } else if (s.phase === 'choose') {
    html = isChooser()
      ? '<div class="um-label">描くお題を選んでください（ほかの人には見えません）</div><small>10秒たつと左のお題に決まります</small>'
      : `<div class="um-label">${esc(o.names[s.turn])}がお題を選んでいます…</div><small>選び終わったら、絵が描かれ始めます</small>`;
  } else if (s.phase === 'show') {
    const why = s.why === 'all' ? '全員が当てました！' : s.why === 'giveup' ? '描く人があきらめました' : s.why === 'gone' ? '当てる人がいなくなりました' : '時間切れ';
    html = `<div class="um-label">${why}</div><div class="oe-word">答えは「${esc(t[0])}」</div>`;
  } else if (isDrawer) {
    html = `<div class="um-label">${esc(nameP(s.turn))}が描くお題（ほかの人には見えません）</div><div class="oe-word">${esc(t[0])}</div>${o.watching ? '' : '<small>文字は書かないでください</small>'}`;
  } else {
    // 時間は残り時間の帯と同じ鍵で計る（この端末の画面に出てからの時間）
    const h = hintText(readingOf(t), since(`oe:${s.seed}:${s.turn}:draw`), s.limit * 1000, s.hint);
    const note = !s.hint ? '' : h.first ? `。ヒント: 1文字目は「${esc(h.first)}」` : '。残り4分の1で1文字目が出ます'; // スマホ幅で1行に収まる長さ（出たときに絵が動かない）
    html = `<div class="um-label">${esc(nameP(s.turn))}が描いています</div><div class="oe-hint">${esc(h.mask)}</div><small>ひらがなで${h.len}文字${note}</small>`;
  }
  if (ui.topicHtml !== html) { ui.topic.innerHTML = html; ui.topicHtml = html; }
}
const isChooser = () => ui.o.me === ui.s.turn && ui.o.me >= 0 && !ui.o.watching;

function build(root, s, key, res) {
  root.innerHTML = '';
  root.className = 'board oe';
  ui.key = key;
  ui.root = root;
  ui.topicHtml = null;
  ui.barKey = null;
  ui.drawn = 0;
  ui.ver = -1;
  ui.pts = [];
  ui.curG = null;
  ui.c = ui.c ?? 0;
  ui.w = ui.w ?? 1;

  ui.chips = document.createElement('div');
  ui.topic = document.createElement('div');
  ui.topic.className = 'oe-topic';
  ui.bar = document.createElement('div');

  // お題を選ぶ2つのボタン（お題を選ぶ ありのときだけ使う。中身は render で入れる）
  ui.pick = document.createElement('div');
  ui.pick.className = 'oe-pick';
  ui.pick.hidden = true;
  ui.pick.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0';
  for (const i of [0, 1]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn primary';
    b.style.cssText = 'font-size:1.15em;padding:14px 8px;white-space:normal';
    b.onclick = () => send({ t: 'choose', i });
    ui.pick.append(b);
  }

  ui.wrap = document.createElement('div');
  ui.wrap.className = 'oe-wrap';
  ui.canvas = document.createElement('canvas');
  ui.canvas.width = 600;
  ui.canvas.height = 600;
  ui.canvas.className = 'oe-canvas';
  ui.ctx = ui.canvas.getContext('2d');
  ui.wrap.append(ui.canvas);
  hookPen(ui.canvas);

  ui.ink = document.createElement('div');
  ui.ink.className = 'oe-ink';
  ui.ink.hidden = true;
  ui.ink.innerHTML = '<b><i></i></b><span></span>';

  ui.tools = document.createElement('div');
  ui.tools.className = 'oe-tools';
  ui.tools.hidden = true;
  const colors = document.createElement('div');
  colors.className = 'oe-colors';
  COLORS.forEach((col, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'oe-color' + (i === COLORS.length - 1 ? ' eraser' : '');
    b.style.setProperty('--c', col);
    b.title = COLOR_NAMES[i];
    b.setAttribute('aria-label', COLOR_NAMES[i]);
    // 消しゴムは消しゴムの絵（2026-10-26 本人の依頼。前はスポンジの絵文字 🧽 だった）。絵文字に消しゴムが無いので SVG で描く
    if (i === COLORS.length - 1) b.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><g transform="rotate(-35 12 12)"><rect x="3" y="8" width="18" height="8" rx="2" fill="#f48fb1" stroke="#555" stroke-width="1.2"/><rect x="3" y="8" width="7" height="8" rx="2" fill="#cfe8ff" stroke="#555" stroke-width="1.2"/></g></svg>';
    b.onclick = () => { ui.c = i; syncTools(); };
    colors.append(b);
  });
  const widths = document.createElement('div');
  widths.className = 'oe-widths';
  WIDTHS.forEach((w, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'oe-width';
    b.setAttribute('aria-label', ['細い', 'ふつう', '太い'][i]);
    const dot = document.createElement('i');
    dot.style.width = dot.style.height = Math.max(4, w * 0.6) + 'px';
    b.append(dot);
    b.onclick = () => { ui.w = i; syncTools(); };
    widths.append(b);
  });
  const acts = document.createElement('div');
  acts.className = 'oe-acts';
  const act = (text, cls, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn small ' + cls;
    b.textContent = text;
    b.onclick = fn;
    acts.append(b);
  };
  act('1つ戻す', 'secondary', () => send({ t: 'undo' }));
  act('全部消す', 'secondary', () => { askSure('絵を全部消しますか？').then((ok) => { if (ok) send({ t: 'clear' }); }); });
  act('あきらめる', 'ghost', () => { askSure('この回を終えて答えを見せますか？').then((ok) => { if (ok) send({ t: 'giveup' }); }); });
  ui.tools.append(colors, widths, acts);

  ui.chat = document.createElement('div');
  ui.note = document.createElement('p');
  ui.note.className = 'cc-log';

  ui.form = document.createElement('form');
  ui.form.className = 'oe-form';
  ui.form.hidden = true;
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = MAX_TEXT;
  input.placeholder = '答えを入れる';
  input.className = 'um-input';
  input.autocomplete = 'off';
  input.enterKeyHint = 'send';
  const ok = document.createElement('button');
  ok.type = 'submit';
  ok.className = 'btn primary';
  ok.textContent = '答える';
  // 「答える」を押しても入力欄から外れないようにする（2026-10-26 本人の声「誤答したあと、キーボードで再入力ができない」。
  // スマホではボタンに移るとキーボードが閉じるため。mousedown を止めると、押してもフォーカスが入力欄に残る）
  ok.addEventListener('mousedown', (e) => e.preventDefault());
  ui.form.append(input, ok);
  ui.form.onsubmit = (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text || !ui.o?.canMove) return;
    if (!isBad(text)) input.value = ''; // 使えない言葉なら、言いかえられるように残す（お知らせは main.js が出す）
    const me = ui.o.me;
    ui.o.onMove({ t: 'guess', n: ui.s.gn[me], text });
    input.focus();
  };

  ui.album = document.createElement('div');
  ui.album.className = 'oe-album';
  ui.albumKey = null;
  if (res) root.append(ui.chips, ui.topic, ui.album); // 終わったら点数と絵のふりかえりだけ
  else root.append(ui.chips, ui.topic, ui.pick, ui.bar, ui.wrap, ui.ink, ui.tools, ui.form, ui.note, ui.chat);
}

function syncTools() {
  ui.tools.querySelectorAll('.oe-color').forEach((b, i) => b.classList.toggle('on', i === ui.c));
  ui.tools.querySelectorAll('.oe-width').forEach((b, i) => b.classList.toggle('on', i === ui.w));
}

// 描く人の手を送る（k は drawQueue が付ける）
function send(m) {
  if (!ui.o?.canMove) return;
  const next = queue.add(ui.s, m);
  // 前の手が届くのを待っている間は描き直しが来ないので、ここで進める（すぐ送れたときは、描き直しがもう同じ所まで進めている）
  if (next && next.dn > ui.s.dn) { ui.s = next; paint(next, !!ui.o.hidden?.[next.turn]); }
}

function strokeTo(ctx, pts, c, w) {
  const k = ctx.canvas.width / 1000;
  ctx.strokeStyle = COLORS[c];
  ctx.lineWidth = WIDTHS[w] * k;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0] * k, pts[0][1] * k);
  if (pts.length === 1) ctx.lineTo(pts[0][0] * k + 0.01, pts[0][1] * k);
  for (const [x, y] of pts.slice(1)) ctx.lineTo(x * k, y * k);
  ctx.stroke();
}

// 局面の線を描く。消した・戻したとき（ver が変わったとき）だけ全部描き直し、ふだんは新しい線だけ足す
// hide = 描いている人を「この人を隠す」で隠している（白いままにする。隠すのをやめたら全部描き直す）
function paint(s, hide = false) {
  const ctx = ui.ctx;
  if (ui.ver !== s.ver || ui.drawn > s.strokes.length || ui.hid !== hide) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, ui.canvas.width, ui.canvas.height);
    ui.drawn = 0;
    ui.ver = s.ver;
    ui.hid = hide;
  }
  if (hide) { ui.drawn = s.strokes.length; return; }
  for (const st of s.strokes.slice(ui.drawn)) strokeTo(ctx, decode(st.d), st.c, st.w);
  ui.drawn = s.strokes.length;
}

// 絵のふりかえり（2026-11-25 の UI・UX の12回目。本人が選んだ案）: 結果の画面に、全員の絵・お題・描いた人・正解の人数を並べる。
// Claude の判断: 出たときに1枚ずつ順に、描いた順（線の順）で引き直して見せる（1枚 REPLAY_MS。動きを減らす設定の端末では止めた絵をすぐ出す）。
//   絵を押すと、その1枚をもう一度引き直す。「この人を隠す」を押した人の絵は白いまま。消しゴムの線も描いた順に重ねるので、途中の形もそのまま見える。
const REPLAY_MS = 1400;
let replayTok = 0;
const replayOf = new WeakMap(); // 絵 → いまその絵を引き直している番号（別の絵を押して止まった引き直しは、残りを描き切って止める）
function replay(canvas, strokes, ms, tok) {
  replayOf.set(canvas, tok);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const segs = strokes.map((st) => ({ pts: decode(st.d), c: st.c, w: st.w }));
  if (!ms || !segs.length) { for (const g of segs) strokeTo(ctx, g.pts, g.c, g.w); return Promise.resolve(); }
  // 線を点2つずつの短い線に分け、時間に合わせた数だけ描き足す
  const parts = [];
  for (const g of segs) {
    if (g.pts.length < 2) parts.push(g);
    for (let i = 1; i < g.pts.length; i++) parts.push({ pts: [g.pts[i - 1], g.pts[i]], c: g.c, w: g.w });
  }
  return new Promise((done) => {
    const t0 = performance.now();
    let n = 0;
    const step = () => {
      if (tok !== replayTok || !canvas.isConnected) {
        // 別の絵を押して止まったときは、この絵を描きかけのまま残さない（同じ絵をもう一度押したときは、新しい引き直しに任せる。2026-11-25 の Codex の点検）
        if (replayOf.get(canvas) === tok) for (; n < parts.length; n++) strokeTo(ctx, parts[n].pts, parts[n].c, parts[n].w);
        done();
        return;
      }
      const to = Math.ceil(Math.min(1, (performance.now() - t0) / ms) * parts.length);
      for (; n < to; n++) strokeTo(ctx, parts[n].pts, parts[n].c, parts[n].w);
      if (n >= parts.length) done(); else setTimeout(step, 30);
    };
    step();
  });
}
function showAlbum(s, o, nameP) {
  const key = `${s.seed}:${s.history.length}:${s.history.map((h) => (o.hidden?.[h.drawer] ? 1 : 0)).join('')}`;
  if (ui.albumKey === key) return;
  ui.albumKey = key;
  ui.album.innerHTML = '';
  const tok = ++replayTok;
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const items = s.history.map((h) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'oe-pic';
    const cv = document.createElement('canvas');
    cv.width = cv.height = 300;
    const cap = document.createElement('span');
    cap.innerHTML = `<b>${esc(TOPICS[h.topic][0])}</b>${esc(nameP(h.drawer))}・${h.correct.length}人が正解`;
    b.append(cv, cap);
    const strokes = o.hidden?.[h.drawer] ? [] : h.strokes ?? [];
    replay(cv, strokes, 0, tok); // まず止めた絵を出す（順番が来るまで白いままにしない）
    b.onclick = () => { replay(cv, strokes, still ? 0 : REPLAY_MS, ++replayTok); };
    ui.album.append(b);
    return [cv, strokes];
  });
  if (still) return;
  (async () => { for (const [cv, strokes] of items) { if (tok !== replayTok) return; await replay(cv, strokes, REPLAY_MS, tok); } })();
}

// ペンの動き。動かしている間は手元にすぐ描き、0.5秒ごとに区切って送る
function hookPen(canvas) {
  let timer = null;
  let pid = null; // 描いている指。2本目の指は見ない（2026-12-22 の点検。前は2本目で描きかけの線が切れた）
  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    const clamp = (v) => Math.max(0, Math.min(999, Math.round(v)));
    return [clamp(((e.clientX - r.left) / r.width) * 1000), clamp(((e.clientY - r.top) / r.height) * 1000)];
  };
  const flush = (final) => {
    if (ui.pts.length && (final || ui.pts.length >= 2)) {
      const pts = ui.pts.length === 1 ? [ui.pts[0], ui.pts[0]] : ui.pts;
      if (ui.curG === null) ui.curG = ui.s.dn;
      const last = pts[pts.length - 1];
      send({ t: 'line', g: ui.curG, c: ui.c, w: ui.w, d: encode(pts) });
      ui.pts = final ? [] : [last];
    }
    if (final) { ui.pts = []; ui.curG = null; }
  };
  // インクの量（詳細設定）: この線であと描ける長さ（消しゴム・なしなら限りなし）。送っていない点の分も引く
  const inkLeft = () => (ui.s.ink === undefined || ui.c === ERASER ? Infinity : INK - ui.s.ink - inkOf(ui.pts));
  canvas.addEventListener('pointerdown', (e) => {
    if (!canvas.classList.contains('drawing')) return;
    e.preventDefault();
    if (pid !== null && ui.pts.length) return;
    if (inkLeft() <= 0) return; // インクがない
    pid = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    ui.pts = [at(e)];
    ui.curG = null;
    strokeTo(ui.ctx, ui.pts, ui.c, ui.w);
    clearInterval(timer);
    timer = setInterval(() => { if (!canvas.isConnected) { clearInterval(timer); return; } flush(false); }, 500); // 描いている途中で画面が作り直されたら止める（離した知らせが来ず、送り続けていた。2026-12-03 の Codex の点検）
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!ui.pts.length || e.pointerId !== pid || !canvas.classList.contains('drawing')) return;
    e.preventDefault();
    const p = at(e);
    const q = ui.pts[ui.pts.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 6) return; // 細かすぎる点は送らない
    const cut = clipInk([q, p], inkLeft()); // インクが足りなければ、届いた手と同じ所で止める
    if (cut.pts.length < 2) return;
    strokeTo(ui.ctx, cut.pts, ui.c, ui.w);
    ui.pts.push(cut.pts[1]);
  });
  const up = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    if (!ui.pts.length) return;
    clearInterval(timer);
    flush(true);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
}
