// 難読漢字の読み当て。全員に同じ漢字が出て、ひらがなで読みを打ち込む。いちばん速く正解した人に1点。10問（詳細設定「問題の数」で15問・20問も）。
// 何度でも答え直せる。誰かが正解したら、少し待って締め切る（ほかの人の正解が通信で遅れて届く分を待つ）。
// 速さは各自の端末で「画面に出てから正解を送るまで」を測る（party.js の since）。
//
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open →（正解が出たら5秒＋猶予1.5秒 / 制限時間）→ close → shown → next …
// 詳細設定「ヒント」（2026-10-06 本人の決定。最初はなし）: 制限時間の4割（25秒なら10秒）がたつと、読みの1文字目を見せる。
//   見せるだけなので手の一覧には入れず、各自の端末で「画面に出てから」の時間で出す（Claude の判断）。読みが2つ以上あるときは最初の読みの1文字目。
// 詳細設定「答え方」（2026-10-06 本人の決定。最初は 打ち込む）: 4つから選ぶ では、読みを打たずに4つのボタンから1つ選ぶ。
//   正しい読み（最初の読み）のほかの3つは、同じ難しさのほかの問題の読みから文字数の近いものを選ぶ（choicesOf。種と何問目かから作るので全員同じ）。
//   答えられるのは1問に1回だけ（何度も試せると当てずっぽうで取れるため）。全員が答えたら、正解がいなくても1.5秒待って締め切る。
// 詳細設定「問題の数」（2026-10-07 本人の決定。最初は10問）: 10・15・20問。まぜた問題の並びの先頭から取るだけなので、10問のときは前と全く同じ。
//   同じ問題は出さない。難しさの問題が足りなければ、出せる数まで（今はどの難しさも20語以上あるので足りなくならない）。問題の数は qs の長さで見る。
// 「ふりかえり」（2026-10-07 本人の決定。詳細設定にせず、いつも出す）: 対局が終わった画面に、出た漢字と正しい読みを出た順に並べる
//   （自分が正解した問題に ⭕、まちがえた・答えなかった問題に ❌。観戦の人には印を付けない。いちばん速く正解した人の名前も小さく添える）。
//   見せるだけで手・点は変えない。そのために締め切り（close）のとき、その問題でだれが何秒で正解したかを局面の log に足していく（reviewOf）。
// 2026-10-26 本人の依頼で変えた所:
//   点: 前は「いちばん速く正解した人に1点」。正解した人は全員が点をもらい、速い順に 3点・2点・それ以降は1点（同じ速さは同じ点。PTS）。
//     そのため、誰かが正解したらすぐ締め切らず、AFTER_MS（5秒）待つか、全員が正解かパスをしたら締め切る（Claude の判断）。
//   パス: その問題を降りる（{ p, t: 'pass', q }）。全員が正解かパスなら次の問題へ。CPU は正解しない問題では、答える予定の時刻にパスする。
//   残り時間を数字でも出す（party.js の timeBar の secs）。
//   4つから選ぶ: 送りがなのある漢字（躊躇う など）では、まちがいの読みも同じ送りがなで終わるものから選ぶ（送りがなで答えが分かってしまうため）。
// 難しさ「読み間違いやすい」（2026-11-07 本人の依頼）: 早急（さっきゅう）のように、よく読みまちがえる漢字。問題は kanji-data.js の misread。
//   4つから選ぶでは、よくある読みまちがいを必ず混ぜる（choicesOf の wrong）。正解を見せるときに読みまちがいも添える。ぜんぶまぜるには入れない（NANDOKU）。
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'try', q: 問題番号, text: 答え, ms, n: その問題で何回目の答えか } / { p, t: 'pass', q }

import { mulberry32, shuffle, esc, mayFocus } from './util.js';
import { since, kana, scoreChips, leaders, winnersText, timeBar, afterBar, afterMs, afterOver, untilOver, secText, speedLine, pickedBy, cpuAt, landPick, fitLand } from './party.js';
import { KANJI } from './kanji-data.js';

const ROUNDS = [[10, '10問'], [15, '15問'], [20, '20問']]; // 問題の数（詳細設定）
const READY_MS = 3000;
const SHOWN_MS = 3500;
const GRACE_MS = 1500;
const AFTER_MS = 5000; // 誰かが正解してから締め切るまで（ほかの人も答えられるように）
const PTS = [3, 2]; // 速い順の点。それより後ろは1点
const HINT_AT = 0.4; // ヒント（詳細設定）を出すのは、制限時間のこの割合がたったとき
const LEVELS = { easy: 'ふつう', hard: 'むずかしい', expert: '超むずかしい', mix: 'ぜんぶまぜる', misread: '読み間違いやすい' };
const CPU_RATE = { easy: 0.55, hard: 0.4, expert: 0.3, mix: 0.4, misread: 0.45 };
const NANDOKU = ['easy', 'hard', 'expert']; // 難読漢字の3つの難しさ（ぜんぶまぜるはこの3つ。読み間違いやすいは入れない。2026-11-07 本人の決定）
const CHOICES = 4; // 答え方「4つから選ぶ」のボタンの数
// まちがいの読みを作るときの、近い音のかな（同じ行の別の段と、濁点を付け外ししたもの）
const ROWS = ['あいうえお', 'かきくけこ', 'がぎぐげご', 'さしすせそ', 'ざじずぜぞ', 'たちつてと', 'だぢづでど', 'なにぬねの', 'はひふへほ', 'ばびぶべぼ', 'まみむめも', 'らりるれろ', 'やゆよ'];
const VOICE = { か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご', さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ', た: 'だ', ち: 'ぢ', つ: 'づ', て: 'で', と: 'ど', は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ' };
function nearKana(c) {
  const row = ROWS.find((r) => r.includes(c)) ?? '';
  const v = VOICE[c] ?? Object.keys(VOICE).find((k) => VOICE[k] === c);
  return [...row].filter((x) => x !== c).concat(v ? [v] : []);
}

const limitOf = (s) => Number(s.rules.time) * 1000;
const roundsOf = (r) => (ROUNDS.some(([v]) => v === r.rounds) ? r.rounds : 10);
const qKey = (s, q = s.q) => `kanji:${s.seed}:${q}`;
const poolOf = (level) => (level === 'mix' ? NANDOKU.flatMap((l) => KANJI[l]) : KANJI[level] ?? KANJI.easy);
// 「づ・ぢ」と「ず・じ」はそろえて比べる（跪く＝ひざまずく・ひざまづく。現代仮名遣いはどちらの書き方も認めている）
const zu = (t) => kana(t).replace(/づ/g, 'ず').replace(/ぢ/g, 'じ');
export const isRight = (yomis, text) => yomis.some((y) => zu(y) === zu(text));

// 答え方「4つから選ぶ」の4つの読み。正しい読みは最初の読み。ほかの3つは、その漢字と同じ難しさのほかの問題の最初の読みから、
// 答えと同じ読み・同じ読みどうしを除いて、文字数の近いものを選ぶ。並べ方とまちがいの選び方は種と何問目かだけで決まる
export function choicesOf(seed, q, [word, yomis, miss = []]) {
  const rnd = mulberry32((Math.imul(seed >>> 0, 0x9e3779b1) ^ Math.imul(q + 1, 0x85ebca6b)) >>> 0);
  const level = Object.keys(KANJI).find((l) => KANJI[l].some(([w]) => w === word)) ?? 'easy';
  const ans = yomis[0];
  const len = [...ans].length;
  const used = new Set(yomis);
  // 難しさ「読み間違いやすい」の問題は、よくある読みまちがい（kanji-data.js の > の後ろ）を必ず混ぜる（2026-11-07 本人の決定）。ほかの問題では空なので前と同じ
  const wrong = miss.filter((y) => !used.has(y)).slice(0, CHOICES - 1);
  for (const y of wrong) used.add(y);
  const others = [];
  for (const [w, ys] of shuffle(KANJI[level], rnd)) {
    if (w === word || used.has(ys[0])) continue;
    used.add(ys[0]);
    others.push(ys[0]);
  }
  // 送りがな（漢字のうしろのひらがな）がある漢字は、まちがいの読みも同じ送りがなで終わるものだけにする（2026-10-26 本人の依頼。送りがなで答えが分かってしまうため）。
  // 同じ難しさで足りなければほかの難しさから、それでも足りなければ答えの送りがなでない1文字を別のかなに替えた読みを作る（Claude の判断）
  const tail = okuri(word);
  const near = (a, b) => Math.abs([...a].length - len) - Math.abs([...b].length - len); // 文字数の差が小さい順（同じ中はまぜた順のまま）
  if (!tail) return shuffle([ans, ...wrong, ...others.sort(near).slice(0, CHOICES - 1 - wrong.length)], rnd);
  const pick = [...wrong, ...others.filter((y) => y.endsWith(tail)).sort(near)];
  for (const [w, ys] of shuffle(NANDOKU.flatMap((l) => KANJI[l]), rnd)) {
    if (pick.length >= CHOICES - 1) break;
    if (w !== word && ys[0].endsWith(tail) && !used.has(ys[0])) { used.add(ys[0]); pick.push(ys[0]); }
  }
  const stem = [...ans].slice(0, [...ans].length - [...tail].length);
  for (let guard = 0; pick.length < CHOICES - 1 && guard < 200 && stem.length; guard++) {
    const k = stem.length > 1 ? 1 + Math.floor(rnd() * (stem.length - 1)) : 0; // 1文字目は替えない（読み始めで見分けが付くため）
    let near = nearKana(stem[k]);
    if (!near.length) near = [...ROWS.join('')]; // わ・ん など近い音を決めていないかなは、どれかのかなに
    const c = near[Math.floor(rnd() * near.length)];
    const y = [...stem.slice(0, k), c, ...stem.slice(k + 1)].join('') + tail;
    if (!used.has(y)) { used.add(y); pick.push(y); }
  }
  return shuffle([ans, ...pick.slice(0, CHOICES - 1)], rnd);
}

// 漢字のうしろに続くひらがな（送りがな）。無ければ ''
export const okuri = (word) => word.match(/[ぁ-ゖ]+$/)?.[0] ?? '';

const clone = (s) => ({ ...s, scores: s.scores.slice(), tries: s.tries.slice(), solved: s.solved.slice(), said: s.said.slice(), passed: (s.passed ?? Array(s.n).fill(false)).slice() });
// その問題でもう答えない人（正解・パス・4つから選ぶで答えた）
const doneOf = (s, p) => s.solved[p] !== null || !!s.passed?.[p] || (!!s.opts && s.tries[p] > 0);
// 締め切りのとき、正解した人の点（速い順に PTS、それより後ろは1点。同じ速さは同じ点）
export function pointsOf(solved) {
  return solved.map((v) => {
    if (v === null) return 0;
    const rank = solved.filter((x) => x !== null && x < v).length; // 自分より速い人の数
    return PTS[rank] ?? 1;
  });
}

// 「ふりかえり」の中身（画面に依存しない）。出た順に { n: 何問目, word, yomi: 読み（2つ以上は「／」で）, mark: ⭕・❌・''（観戦）, fast: いちばん速く正解した人の番号の一覧, ms }。
// log は締め切りのたびに足した { solved: 各自の正解の時間（ms か null）, winners }。締め切っていない問題は出さない
export function reviewOf(s, me = null) {
  return (s.log ?? []).map((x, q) => {
    const [word, yomis] = s.qs[q];
    const mine = me === null || me < 0 || me >= s.n ? '' : x.solved[me] !== null ? '⭕' : '❌';
    return { n: q + 1, word, yomi: yomis.join('／'), mark: mine, fast: x.winners.slice(), ms: x.winners.length ? x.solved[x.winners[0]] : null };
  });
}

// ふりかえりの見た目（style.css には入れず、使うときに足す）。1問1行。読みが長いときはその欄の中で折り返す
// 行の並べ方は mk-review（style.css。ほかの34のゲームが kj-review と一緒に付ける）には効かせない。一度足すとページに残るので、効かせると
// 難読漢字・英単語クイズのあとに遊んだゲームのふりかえりで、2つ目の欄が1.5字の幅に押し込まれて縦書きになっていた（2026-11-16 本人の指摘「かぶったら0点」）
export const REVIEW_CSS = `
.kj-review { background: var(--panel); border: 1.5px solid var(--line); border-radius: var(--radius); padding: 8px 12px; }
.kj-review summary { cursor: pointer; font-weight: 700; }
.kj-review ol { list-style: none; margin: 6px 0 0; padding: 0; }
.kj-review:not(.mk-review) li { display: grid; grid-template-columns: 1.7em 1.5em auto minmax(0, 1fr) auto; gap: 6px; align-items: baseline; padding: 5px 0; border-top: 1px solid var(--line); }
.kj-rv-n { font-size: .78rem; color: var(--muted); text-align: right; }
.kj-rv-word { font-weight: 800; font-size: 1.15rem; white-space: nowrap; font-family: "Hiragino Mincho ProN", "Yu Mincho", "YuMincho", serif; }
.kj-rv-yomi { color: var(--up-ink, #2f8a4a); font-weight: 700; overflow-wrap: anywhere; }
.kj-rv-who { font-size: .75rem; color: var(--muted); max-width: 6.5em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.kj-review.watch:not(.mk-review) li { grid-template-columns: 1.7em auto minmax(0, 1fr) auto; }
`;

/* ---------- 画面 ---------- */

// 「パス」（2026-10-26）。押したらその問題はもう答えない。全員が正解かパスなら次の問題へ
function passButton(s, o) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn ghost kj-pass';
  b.textContent = 'パス（この問題をとばす）';
  b.onclick = () => { b.disabled = true; o.onMove({ t: 'pass', q: s.q }); };
  return b;
}

// 答えを打っている途中に描き直しが来ても入力欄を作り直さない（作り直すとスマホのキーボードが閉じる）
let ui = null; // { mount, wrap, form, input, note, chips, card, n }
const cpuPlan = new Map();

export default {
  id: 'kanji',
  name: '難読漢字',
  icon: '🈂️',
  desc: '読めそうで読めない漢字の読みを当てる。正解すれば点、速いほど高い点',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'level', label: '難しさ', desc: '出る漢字の難しさ（「読み間違いやすい」は、ふだんの言葉でよく読みまちがえる漢字）', def: 'easy', choices: Object.entries(LEVELS) },
    { key: 'time', label: '制限時間', desc: '1問あたりの時間', def: '25', choices: [['15', '15秒'], ['25', '25秒'], ['40', '40秒']] },
    { key: 'rounds', label: '問題の数', desc: '1回の対局で出る問題の数', def: 10, choices: ROUNDS },
    { key: 'hint', label: 'ヒント', desc: '制限時間の4割（25秒なら10秒）がたつと、読みの1文字目を見せる', def: false },
    { key: 'choice', label: '答え方', desc: '読みを打ち込むか、4つの読みから選ぶか（選ぶときは1問に1回だけ）', def: false, choices: [[false, '打ち込む'], [true, '4つから選ぶ']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { level: 'easy', time: '25', hint: false, choice: false, ...rules };
    const qs = shuffle(poolOf(r.level), mulberry32(seed)).slice(0, roundsOf(r)); // 足りなければ出せる数まで（同じ問題は出さない）
    return {
      n, seed, rules: r, qs, q: -1, phase: 'ready',
      tries: Array(n).fill(0), solved: Array(n).fill(null), said: Array(n).fill(''), scores: Array(n).fill(0), last: null, step: 0,
      ...(r.choice ? { opts: qs.map((x, i) => choicesOf(seed, i, x)) } : {}), // 4つから選ぶときの各問題の4つの読み
    };
  },

  turn() { return null; },
  canAct(s) { return s.phase === 'open'; },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  // 効果音（sound.js の名前）。a = 前の局面、b = 今の局面、m = 打たれた手、me = 自分の番号
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' ? 'question' : b.last.winners.includes(me) ? 'correct' : 'pop';
    if (m.t === 'pass') return m.p === me ? 'pop' : null;
    if (m.p === me) return b.solved[me] !== null ? 'correct' : 'wrong';
    return b.solved[m.p] !== null ? 'pop' : null; // ほかの人が正解したときだけ
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    if (s.phase === 'open') return `第${s.q + 1}問 / ${s.qs.length}`;
    return `第${s.q + 1}問の答え`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open') {
      if ([...Array(s.n).keys()].every((p) => doneOf(s, p))) return { key: 'all' + s.q, ms: GRACE_MS, move: { t: 'close' } }; // 全員が正解・パス・（4つから選ぶで）答えた
      if (s.solved.some((v) => v !== null)) return { key: 'solved' + s.q, ms: afterMs(qKey(s), limitOf(s), AFTER_MS, GRACE_MS), move: { t: 'close' } }; // 帯が0になってから猶予を足して締め切る（2026-12-23 本人の決定。なぞなぞ早押しと同じ）
      return { key: 'open' + s.q, ms: limitOf(s) + GRACE_MS, move: { t: 'close' } };
    }
    if (s.phase === 'shown') return { key: 'shown' + s.q, ms: SHOWN_MS, move: { t: 'next' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t === 'next' && (s0.phase === 'ready' || s0.phase === 'shown')) {
        const s = clone(s0);
        s.step += 1;
        if (s.q + 1 >= s.qs.length) { s.phase = 'end'; return s; }
        s.q += 1;
        s.phase = 'open';
        s.tries = Array(s.n).fill(0);
        s.solved = Array(s.n).fill(null);
        s.said = Array(s.n).fill('');
        s.passed = Array(s.n).fill(false);
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const times = s.solved.filter((v) => v !== null);
        const best = times.length ? Math.min(...times) : null;
        const winners = best === null ? [] : s.solved.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0);
        const pts = pointsOf(s.solved);
        pts.forEach((v, p) => { s.scores[p] += v; });
        s.last = { winners, best, pts };
        s.log = [...(s0.log ?? []), { solved: s.solved.slice(), winners }]; // ふりかえり用（点には使わない）
        return s;
      }
      return null;
    }
    if (m.t === 'pass') {
      if (s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n || doneOf(s0, m.p)) return null;
      const s = clone(s0);
      s.step += 1;
      s.passed[m.p] = true;
      return s;
    }
    if (m.t !== 'try' || s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
    if (typeof m.text !== 'string' || !m.text || m.text.length > 30) return null;
    if (typeof m.ms !== 'number' || !(m.ms >= 0) || m.ms > limitOf(s0) + 500) return null;
    if (m.n !== s0.tries[m.p] + 1 || s0.solved[m.p] !== null || s0.passed?.[m.p]) return null;
    if (s0.opts && (s0.tries[m.p] > 0 || !s0.opts[s0.q].includes(m.text))) return null; // 4つから選ぶ: 1回だけ・4つのどれか
    const s = clone(s0);
    s.step += 1;
    s.tries[m.p] = m.n;
    s.said[m.p] = m.text;
    if (isRight(s.qs[s.q][1], m.text)) s.solved[m.p] = m.ms;
    return s;
  },

  // CPU: 難しさに応じた確率で、4秒〜制限時間の7割のあいだに正解する。正解しないときは何も答えない
  // （4つから選ぶときは、正解しない分は同じ時刻に4つから適当に選ぶ。たまたま当たることもある）
  cpuDelay(s) { return s.phase === 'open' ? 250 : 500; },
  cpu(s, p, rules, took) {
    if (afterOver(qKey(s), AFTER_MS)) return null; // だれかが解いたあとの短い帯が0になったら答えない（締め切りの猶予の間に答えないように。なぞなぞ早押しと同じ）
    if (s.phase !== 'open' || doneOf(s, p)) return null;
    const key = qKey(s) + ':' + p;
    let plan = cpuPlan.get(key);
    if (!plan) {
      plan = { at: 4000 + Math.random() * (limitOf(s) * 0.7 - 4000), ok: Math.random() < (CPU_RATE[s.rules.level] ?? 0.4), done: false };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 200) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    const t = since(qKey(s));
    if (plan.done || t < cpuAt(qKey(s), took, plan.at, limitOf(s))) return null;
    plan.done = true;
    const ms = Math.round(t);
    if (s.opts) {
      if (s.tries[p]) return null;
      const opts = s.opts[s.q];
      return { t: 'try', q: s.q, text: plan.ok ? s.qs[s.q][1][0] : opts[Math.floor(Math.random() * opts.length)], ms, n: 1 };
    }
    if (!plan.ok) return { t: 'pass', q: s.q }; // 分からない問題はパス（全員パスで次へ進めるように）
    return { t: 'try', q: s.q, text: s.qs[s.q][1][0], ms, n: s.tries[p] + 1 };
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null; // 観戦の人が「見る画面」で選んだ人の席は、自分の席にしない（押せないボタンや入力欄を出さない）
    // 4つから選ぶときは、自分が答えたら（○×を付けるため）作り直す
    const mount = `${s.seed}:${s.q}:${s.phase}:${me}:${me !== null && s.solved[me] !== null}:${me !== null && !!s.passed?.[me]}${s.opts && me !== null ? ':' + s.tries[me] : ''}`;
    const shown = s.phase === 'shown' || s.phase === 'end';
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const extra = (p) => {
      if (s.phase === 'open') return s.solved[p] !== null ? '<span class="pt-ok">正解！</span>' : s.passed?.[p] ? '<span class="pt-ng">パス</span>' : '';
      if (!shown || !s.last || s.q < 0) return '';
      const got = s.last.pts?.[p] ?? (s.last.winners.includes(p) ? 1 : 0);
      if (s.solved[p] !== null) return `<span class="pt-ok">○ ${secText(s.solved[p])}${got ? ` +${got}` : ''}</span>`;
      if (s.passed?.[p]) return '<span class="pt-ng">パス</span>';
      return s.tries[p] ? '<span class="pt-ng">×</span>' : '<span class="pt-ng">―</span>';
    };
    const chips = scoreChips(o, s.scores, { won, extra, steady: true, log: s.log });

    // 同じ問題・同じ場面なら、点数の札と案内だけ差し替える
    if (ui?.mount === mount && root.contains(ui.wrap)) {
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      if (s.phase === 'open' && !ui.after && s.solved.some((v) => v !== null)) { // だれかが正解したら、残り時間の帯だけ短い帯に替える（入力欄は作り直さない）
        const bar = afterBar(qKey(s), limitOf(s), AFTER_MS);
        ui.bar.replaceWith(bar);
        ui.bar = bar;
        ui.after = true;
      }
      this.note(s, me);
      if (s.phase === 'open') ui.cut?.();
      return;
    }

    root.innerHTML = '';
    root.className = 'board kj';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    ui = { mount, wrap, chips, n: 0 };
    wrap.append(chips);
    if (s.phase === 'end') { // 対局が終わった画面は、最後の問題の札の代わりにふりかえり
      wrap.append(this.review(s, me, o));
      root.append(wrap);
      return;
    }

    const card = document.createElement('div');
    card.className = 'kj-card';
    if (s.phase === 'ready') {
      const short = s.qs.length < roundsOf(s.rules) ? `（この難しさは問題が${s.qs.length}問しかありません）` : ''; // 今はどの難しさも足りている
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">難しさ: ${LEVELS[s.rules.level] ?? ''}・全${s.qs.length}問・1問 ${s.rules.time}秒${short}</div>`;
      wrap.append(card);
      root.append(wrap);
      return;
    }
    const [word, yomis, miss] = s.qs[s.q];
    const key = qKey(s);
    const limit = limitOf(s);
    card.innerHTML = `<div class="kj-word"></div>`;
    card.querySelector('.kj-word').textContent = word;
    if (s.phase === 'open') {
      since(key); // 画面に出た時刻を覚える
      ui.after = s.solved.some((v) => v !== null);
      ui.bar = ui.after ? afterBar(key, limit, AFTER_MS) : timeBar(key, limit, { secs: true });
      card.append(ui.bar);
      if (s.rules.hint) {
        const hint = document.createElement('div');
        hint.className = 'kj-hint';
        card.append(hint);
        setTimeout(() => {
          if (hint.isConnected) hint.textContent = `ヒント: 「${[...yomis[0]][0]}」から始まる`;
        }, Math.max(0, limit * HINT_AT - since(key)));
      }
    } else {
      const ans = document.createElement('div');
      ans.className = 'kj-answer';
      ans.textContent = `読み: ${yomis.join('／')}`;
      card.append(ans);
      if (miss) { // 読み間違いやすい漢字は、よくある読みまちがいも添える（Claude の判断）
        const ng = document.createElement('div');
        ng.className = 'kj-sub';
        ng.textContent = `「${miss.join('」「')}」は読みまちがい`;
        card.append(ng);
      }
    }
    wrap.append(card);

    const note = document.createElement('p');
    note.className = 'cc-log';
    ui.note = note;

    if (s.opts && s.q >= 0) {
      wrap.append(this.choiceGrid(s, me, o, key, limit, note));
      if (s.phase === 'open' && me !== null && !doneOf(s, me)) wrap.append(passButton(s, o));
    } else if (s.phase === 'open' && me !== null && s.solved[me] === null && !s.passed?.[me]) {
      const form = document.createElement('form');
      form.className = 'kj-form';
      form.innerHTML = '<input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="send" maxlength="30" placeholder="ひらがなで（送りがなも）"><button type="submit" class="btn primary">答える</button>';
      const input = form.querySelector('input');
      form.onsubmit = (e) => {
        e.preventDefault();
        const text = input.value.trim();
        const ms = Math.round(since(key));
        if (!text || ms >= limit || afterOver(key, AFTER_MS)) return;
        const now = Math.max(ui.n, s.tries[me]) + 1;
        ui.n = now;
        ui.sent = text;
        input.value = '';
        o.onMove({ t: 'try', q: s.q, text, ms, n: now });
      };
      ui.form = form;
      ui.input = input;
      wrap.append(form, passButton(s, o));
      ui.cut = () => setTimeout(() => { // 途中で短い帯に替わったら掛け直す
        if (!form.isConnected) return;
        input.disabled = true;
        form.querySelector('button').disabled = true;
        note.textContent = '時間切れ！';
      }, untilOver(key, limit, AFTER_MS));
      ui.cut();
    }
    wrap.append(note);
    if (s.phase === 'shown') wrap.append(speedLine(o, s.solved, key)); // 早押しの速さの線（2026-11-17。party.js の speedLine）
    if (s.opts) landPick(key, wrap, s.phase === 'open' && me !== null && !doneOf(s, me), s.phase === 'shown');
    else if (s.phase === 'shown') fitLand(`${key}:shown`, card, wrap); // 打ち込む出し方は縦に積んだまま、答え合わせだけ送る（打っている間はキーボードが出ていて、端末が自分で送るため。2027-01-01）
    root.append(wrap);
    this.note(s, me);
    // スマホは勝手にキーボードを出さない。選択欄や小窓（「ゲームを変える」など）を触っているときも取り上げない（util.js の mayFocus）
    if (ui.input && mayFocus()) ui.input.focus();
  },

  // ふりかえり（開け閉めできる欄。最初は開いておく。同じ場面のうちは作り直さないので、閉じたら閉じたまま）
  review(s, me, o) {
    if (!document.getElementById('kj-review-css')) {
      const st = document.createElement('style');
      st.id = 'kj-review-css';
      st.textContent = REVIEW_CSS;
      document.head.append(st);
    }
    const rows = reviewOf(s, me);
    const box = document.createElement('details');
    box.className = 'kj-review' + (me === null ? ' watch' : '');
    box.open = true;
    const right = rows.filter((r) => r.mark === '⭕').length;
    const sum = document.createElement('summary');
    sum.textContent = `📝 ふりかえり（全${rows.length}問${me !== null ? `・あなたの正解 ${right}問` : ''}）`;
    const list = document.createElement('ol');
    for (const r of rows) {
      const li = document.createElement('li');
      const who = r.fast.map((p) => (p === me ? 'あなた' : o.names?.[p] ?? `プレイヤー${p + 1}`)); // 名前は外から来た文字なので esc を通す
      const title = who.length ? `いちばん速く正解: ${who.join('・')}（${secText(r.ms)}）` : '正解した人はいませんでした';
      li.innerHTML = `<span class="kj-rv-n">${r.n}</span>`
        + (me !== null ? `<span class="kj-rv-mark" aria-label="${r.mark === '⭕' ? '正解' : 'まちがい'}">${r.mark}</span>` : '')
        + `<span class="kj-rv-word">${esc(r.word)}</span><span class="kj-rv-yomi">${esc(r.yomi)}</span>`
        + `<span class="kj-rv-who" title="${esc(title)}">${who.length ? '⚡' + esc(who.join('・')) : '―'}</span>`;
      list.append(li);
    }
    box.append(sum, list);
    return box;
  },

  // 答え方「4つから選ぶ」の4つのボタン（2×2）。答えたあと・答えを見せる場面では押せない形にして、○×を付ける
  choiceGrid(s, me, o, key, limit, note) {
    if (document.activeElement?.classList?.contains("kj-choice")) document.activeElement.blur(); // 前の問題で押した札に残った focus を外す（2026-11-03）
    const grid = document.createElement('div');
    grid.className = 'kj-choices';
    grid.style.cssText = 'display: grid; grid-template-columns: 1fr 1fr; gap: 10px; touch-action: manipulation;';
    const right = s.qs[s.q][1][0];
    const shown = s.phase !== 'open';
    const mine = me !== null && s.tries[me] ? s.said[me] : null;
    const canPick = s.phase === 'open' && me !== null && !doneOf(s, me); // パスしたあとも押せない形にする（英単語クイズと同じ）
    const btns = s.opts[s.q].map((text) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn secondary kj-choice';
      // .board button.btn は丸い小さめのボタンなので、押しやすい大きさの四角にする
      b.style.cssText = 'min-height: 64px; padding: 10px 6px; border-radius: 12px; font-size: 1.2rem; overflow-wrap: anywhere; line-height: 1.3;';
      const ok = text === right && (shown || mine === right);
      const ng = text === mine && text !== right;
      b.textContent = (ok ? '○ ' : ng ? '× ' : '') + text;
      if (ok) b.style.cssText += 'background: #2f8a4a; border-color: #2f8a4a; color: #fff;';
      else if (ng) b.style.cssText += 'background: #d9534f; border-color: #d9534f; color: #fff;';
      else if (!canPick) b.style.cssText += 'opacity: .55;';
      b.disabled = !canPick;
      b.onclick = () => {
        const ms = Math.round(since(key));
        if (ui.sent || ms >= limit || afterOver(key, AFTER_MS)) return;
        ui.sent = text;
        for (const x of btns) x.disabled = true;
        o.onMove({ t: 'try', q: s.q, text, ms, n: 1 });
      };
      if (s.phase === 'shown') pickedBy(b, s.said, text, me, o); // みんなの答えが選択肢に並ぶ（2026-11-24。party.js の pickedBy）
      return b;
    });
    grid.append(...btns);
    if (canPick) {
      ui.cut = () => setTimeout(() => { // 途中で短い帯に替わったら掛け直す
        if (!grid.isConnected) return;
        for (const x of btns) x.disabled = true;
        note.textContent = '時間切れ！';
      }, untilOver(key, limit, AFTER_MS));
      ui.cut();
    }
    return grid;
  },

  // 入力欄の下の案内
  note(s, me) {
    const note = ui?.note;
    if (!note) return;
    if (s.phase === 'open') {
      const someone = s.solved.some((v) => v !== null);
      if (me !== null && s.solved[me] !== null) note.textContent = `正解！（${secText(s.solved[me])}）ほかの人を待っています`;
      else if (me !== null && s.passed?.[me]) note.textContent = 'パスしました。ほかの人を待っています';
      else if (me !== null && s.tries[me] && s.said[me]) note.textContent = `${s.opts ? '× ' : ''}「${s.said[me]}」はちがいます${s.opts ? '（この問題はもう答えられません）' : ''}${someone ? '（ほかの人が正解しました。もうすぐ締め切り）' : ''}`;
      else if (me === null) note.textContent = '観戦中';
      else if (someone) note.textContent = 'ほかの人が正解しました。もうすぐ締め切り！ 正解すれば点がもらえます';
      else note.textContent = s.opts ? '4つから1つ選んでください（答えられるのは1回だけ）' : 'カタカナで打っても大丈夫です';
    } else if (s.phase === 'shown' && s.last) {
      note.textContent = s.last.winners.length ? '' : '正解した人はいませんでした';
    } else {
      note.textContent = '';
    }
  },
};
