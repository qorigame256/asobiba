// ためてビーム（手遊びの CCレモン・バトルじゃんけん・せんだめ・チャージ などと同じ遊び）。2〜6人。
// 毎回、全員が同時に技を1つ選ぶ。全員が選び終わったら一斉に開く（通信の遅れで「いっせーので」は画面同士で合わせられないため。指スマと同じ）。
// 技: ため（ためが1増える）/ ガード（ビームを防ぐ）/ ビーム（ため1を使う）/ 大ビーム（ため3を使う。ガードを破り、ビームに勝つ）。
// ビームと大ビームは相手を1人選ぶ（2人のときは相手が決まっている）。
// 当たり方（A が T を撃ったとき）:
//   T も A を撃っていた … 同じ強さなら相殺（どちらにも当たらない）。強いほうだけが当たる
//   T がガード … ビームは防がれ、大ビームは破って当たる
//   それ以外（ため・ほかの人を撃っていた） … 当たる
// 当たった人はライフが1減る（何人に当てられても、1回に減るのは1つ。Claude の判断）。ライフが0になった人は抜ける。
// 最後の1人が残ったらその人の勝ち。残っていた人が同じ回に全員抜けたら引き分け。LIMIT 回を超えたら引き分け（ガードだけで終わらないとき）。
// 手: { p, t: 'act', r: 何回目か, a: 'charge'|'guard'|'beam'|'big', to: 撃つ相手（ビーム・大ビームのときだけ） }
// 詳細設定「選ぶ時間」（time。2026-10-26 本人の依頼）: 5・10・20秒にすると、ホストが時間を計って { p: -1, t: 'timeout', r } を足し、
//   まだ選んでいない人を「ため」にして開く（いちばん無難な技なので。Claude の判断）。なしのときは rules に time を入れず、前と同じ形。
// 当たって lives が0になることを画面では「やられた」と言う（2026-10-26 本人の依頼で「抜けた」から替えた）。
//   r と「この回はもう選んだか」で、同じ手が2回来ても2回目は反則になる。
// 詳細設定「ためを隠す」（hide。2026-11-19 の45回目の案。本人が選んだ。分かれ目は Claude の判断。extra-games.md の「ためてビーム」）:
//   ほかの人のためが画面に出ない（「ため ？」。撃つ相手を選ぶボタンにも出さない）。自分のためは見える。
//   前の回にだれが何を出したかの帯と札はいつもどおり出す（数えれば分かる。覚えて読むのが遊びの中身）。観戦の人と、決着したあとは全員のためを見せる。
//   見せ方だけで、局面は rules に hide: true が入るだけ（なしでは今までと全く同じ局面）。CPU は今までどおり全員のためを見て選ぶ（弱めの CPU なので変えない）。
// 詳細設定「チーム戦」（team）と「かばいガード」（cover）。2026-12-04 本人の依頼「チーム戦を作る かばう かばいガードを追加」。分かれ目は Claude の判断（extra-games.md の「ためてビーム」）:
//   技「かばう」（cover。ため0）: ほかの1人を選んで守る。その人へのビームは防ぐ（大ビームは破る。ガードと同じ強さ）。かばった本人は守られない。
//     チーム戦では味方だけを守れる（チーム戦なら「かばいガード」なしでも使える）。チーム戦でないときは「かばいガード」ありのときだけ使え、だれでも守れる。
//   かばいガードあり: かばった相手へのビームを防げたら、かばった人のためが1増える（何本防いでも1回に1つ。相手がガードしていて防げたときは、ガードの手柄で増えない）。
//     チーム戦でかばいガードなしのときは増えない（味方を守ること自体が得になるため）。
//   チーム戦: 赤と白の2チーム。チームは席の番号で決める（偶数の席が赤、奇数の席が白。席順は main.js が毎回まぜる。玉入れ・綱引きと同じ）。
//     人数は待合室で偶数にそろえる（evenTeams と teamCount。チーム戦でないときは teamCount が1なのでそろえない）。味方は撃てない。
//     相手のチームが全員やられたら勝ち（やられた味方も勝ち）。両チームが同じ回に全員やられたら引き分け。
//   どちらもありのときだけ rules に team・cover が入り、チーム戦では種（seed）も持つ（始まりのチーム分けの見せ方の鍵）。なしでは今までと全く同じ局面。

import { timeBar, teamIntro, endTeamIntro } from './party.js';
import { tapUp } from './util.js';

const COST = { charge: 0, guard: 0, beam: 1, big: 3, cover: 0 };
const POWER = { beam: 1, big: 2 };
const LABEL = { charge: 'ため', guard: 'ガード', beam: 'ビーム', big: '大ビーム', cover: 'かばう' };
const ICON = { charge: '🔋', guard: '🛡️', beam: '⚡', big: '💥', cover: '🤝' };
const TEAM = ['赤', '白'];
const LIMIT = 100;
const TIMES = [5, 10, 20];
const GRACE_MS = 1000; // ゲストの手が届くのを待つ分
const BEAM_FLY = 420; // 飛ぶ線が届くまで（beams）
const BEAM_END = 1400; // 飛ぶ線と印が消え終わるまで
const BAND_LEAD = 320; // かばう帯を伸ばす間（ビームはこのあとに飛ぶ）
const DOT_MS = 560, DOT_GAP = 50, DOTS = 5; // かばいガードの光の粒（ビームが届いたときに防いだ所から出る）
const GAIN_AT = BEAM_FLY + DOT_GAP * (DOTS - 1) + DOT_MS; // 最後の粒が「ため」に着く
const REVIVE_AT = BEAM_FLY + 450, GLOW_AT = BEAM_FLY + 700; // チームの勝ち: 起き上がる・光る
const beamAt = new Map(); // 回の鍵 → 一斉に開いたのを見た時刻

const clone = (s) => ({ ...s, life: s.life.slice(), charge: s.charge.slice(), picks: s.picks.slice(), outAt: s.outAt.slice() });
const active = (s, p) => s.life[p] > 0;
const activeList = (s) => Array.from({ length: s.n }, (_, p) => p).filter((p) => active(s, p));
const isAttack = (a) => a === 'beam' || a === 'big';
// チーム（チーム戦でないときは1人ずつ別のチーム）
const teamOf = (s, p) => (s.rules.team ? p % 2 : p);
const ally = (s, p, q) => p !== q && teamOf(s, p) === teamOf(s, q);
const aliveTeams = (s) => new Set(activeList(s).map((p) => teamOf(s, p))).size;
const ended = (s) => s.draw || aliveTeams(s) <= 1;
// 「かばう」が使えるか・p が q をかばえるか
const canCover = (s) => !!(s.rules.team || s.rules.cover);
const coverable = (s, p, q) => canCover(s) && q !== p && active(s, q) && (!s.rules.team || ally(s, p, q));
// p が撃てる相手（味方は撃てない）
const shootable = (s, p, q) => q !== p && active(s, q) && !ally(s, p, q);

// 一斉に開いたときの当たり方。picks[p] = { a, to } → { hit: [当たった人], ev: [{ from, to, kind: 'hit'|'block'|'cover'|'cancel'|'lose', by?, broke? }], saved: [防いだかばった人] }
//   cover … かばった人（by。何人もいれば番号の小さい人）が防いだ。broke … 大ビームが破ったかばい（'cover'。ガードを破ったときは付けない）
function resolve(s, picks) {
  const hit = new Set();
  const ev = [];
  const saved = new Set();
  const list = activeList(s);
  const coversOf = (t) => list.filter((q) => picks[q]?.a === 'cover' && picks[q].to === t);
  for (const a of list) {
    const pa = picks[a];
    if (!isAttack(pa.a)) continue;
    const t = pa.to;
    const pt = picks[t];
    const cv = coversOf(t);
    if (isAttack(pt.a) && pt.to === a) {
      if (POWER[pa.a] > POWER[pt.a]) { hit.add(t); ev.push({ from: a, to: t, kind: 'hit' }); }
      else if (POWER[pa.a] === POWER[pt.a]) { if (a < t) ev.push({ from: a, to: t, kind: 'cancel' }); }
      else ev.push({ from: a, to: t, kind: 'lose' });
    } else if (pt.a === 'guard' && pa.a === 'beam') ev.push({ from: a, to: t, kind: 'block' });
    else if (cv.length && pa.a === 'beam') {
      ev.push({ from: a, to: t, kind: 'cover', by: cv[0] });
      for (const q of cv) saved.add(q);
    } else {
      hit.add(t);
      const e = { from: a, to: t, kind: 'hit' };
      // ガードを破ったときは印を付けない（チーム戦・かばいガードなしで今までと全く同じ局面にするため。画面は撃たれた人の技がガードかで見分ける。2026-12-04 の Codex の点検）
      if (pt.a !== 'guard' && cv.length) { e.broke = 'cover'; e.by = cv[0]; }
      ev.push(e);
    }
  }
  return { hit: [...hit], ev, saved: [...saved] };
}

// 全員の技がそろったら一斉に開く（s を書き換える）
function settle(s, s0) {
  const picks = s.picks;
  const { hit, ev, saved } = resolve(s, picks);
  for (const q of activeList(s)) s.charge[q] += picks[q].a === 'charge' ? 1 : -COST[picks[q].a];
  const gain = s.rules.cover ? saved.sort((x, y) => x - y) : []; // かばいガード: 防げたら ため+1
  for (const q of gain) s.charge[q] += 1;
  s.last = { round: s.round, picks, charge: s0.charge.slice(), hit, ev, out: [] };
  if (gain.length) s.last.gain = gain;
  for (const q of hit) {
    s.life[q] -= 1;
    if (!s.life[q]) { s.outAt[q] = s.round; s.last.out.push(q); }
  }
  if (activeList(s).length === 0) s.draw = true; // 残っていた人が同じ回に全員やられた
  else if (s.round >= LIMIT && aliveTeams(s) > 1) s.draw = true;
  s.round += 1;
  s.picks = Array(s.n).fill(null);
}

/* ---------- 画面 ---------- */

let last = null; // 最後に描いた局面と描き方。押している間に作り直されたボタンも、これで描く
let sel = { key: null, a: null }; // 撃つ相手を選んでいる途中の技（通信で描き直されても消えないように外に持つ）

export default {
  id: 'tamebeam',
  name: 'ためてビーム',
  icon: '🔋',
  desc: 'みんなで同時に「ため・ガード・ビーム」を出し合う手遊び。CCレモン・せんだめ などとも呼ばれる',
  ready: true,
  multi: true,
  realtime: true, // 全員が同時に選ぶ
  minPlayers: 2,
  maxPlayers: 6,
  settings: [
    { key: 'lives', label: 'ライフ', desc: '何回当たったらやられるか', def: 1, choices: [[1, '1（当たったら負け）'], [3, '3']] },
    { key: 'time', label: '選ぶ時間', desc: '時間内に選ばなかった人は自動で「ため」になる', def: 0, choices: [[0, 'なし'], [5, '5秒'], [10, '10秒'], [20, '20秒']] },
    { key: 'hide', label: 'ためを隠す', desc: 'ほかの人がいくつためているかが見えない（自分のためだけ見える）。前の回にだれが何を出したかは見えるので、覚えて読む', def: false },
    { key: 'team', label: 'チーム戦', desc: '赤と白の2チームに分かれる（人数は偶数にそろえ、足りない分は CPU）。味方は撃てず、「かばう」で味方を守れる。相手のチームを全員やっつけたら勝ち', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    { key: 'cover', label: 'かばいガード', desc: '「かばう」でほかの1人を守れる（ビームを防ぎ、大ビームには破られる）。守った人へのビームを防げたら、ためが1増える', def: false, choices: [[false, 'なし'], [true, 'あり']] },
  ],
  // チーム戦のときだけ、待合室で人数を偶数にそろえる（main.js の lineup。1チームなら そろえない）
  evenTeams: true,
  teamCount: (rules) => (rules?.team === true ? 2 : 1),

  init(n, seed, { rules = {} } = {}) {
    const lives = rules.lives === 3 ? 3 : 1;
    const time = TIMES.includes(rules.time) ? rules.time : 0;
    const team = rules.team === true;
    const r = time ? { lives, time } : { lives };
    if (rules.hide === true) r.hide = true;
    if (team) r.team = true;
    if (rules.cover === true) r.cover = true;
    return { n, ...(time || team ? { seed } : {}), rules: r, life: Array(n).fill(lives), charge: Array(n).fill(0), round: 1, picks: Array(n).fill(null), outAt: Array(n).fill(0), draw: false, last: null, step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return !ended(s) && active(s, p) && s.picks[p] === null; },
  // 効果音: 一斉に開いた回に当たりがあれば punch、撃ち合い・防いだだけなら hit、ほかは pop
  sound(a, b) {
    if (b.round === a.round) return 'pop';
    if (b.last.hit.length) return 'punch';
    return b.last.ev.length ? 'hit' : 'pop';
  },
  result(s) {
    if (!ended(s)) return null;
    const alive = activeList(s);
    if (s.rules.team) {
      // チーム戦: 残ったチームの全員が1位（やられた味方も）、相手のチームは2位
      const all = Array.from({ length: s.n }, (_, p) => p);
      if (s.draw || !alive.length) return { winner: null, draw: true, ranking: all, team: null, place: all.map(() => 1) }; // place: 全員同じ順位（判子に「2位」などを出さない。main.js の stampOf）
      const t = teamOf(s, alive[0]);
      const winners = all.filter((p) => teamOf(s, p) === t);
      return { winner: winners[0], winners, draw: false, team: t, ranking: [...winners, ...all.filter((p) => teamOf(s, p) !== t)], place: all.map((p) => (teamOf(s, p) === t ? 1 : 2)) };
    }
    // 順位: 残った人 → 抜けたのが遅い人から（同じ回に抜けた人は同じ順位）
    const out = Array.from({ length: s.n }, (_, p) => p).filter((p) => !active(s, p)).sort((x, y) => s.outAt[y] - s.outAt[x]);
    const ranking = [...alive, ...out];
    // place: 席ごとの順位（同じ回にやられた人どうしは同じ順位。成績表の順位で点と引き分けの判子が使う。2026-12-04 の Codex の点検）
    const later = (p) => (active(s, p) ? Infinity : s.outAt[p]);
    const place = Array.from({ length: s.n }, (_, p) => 1 + Array.from({ length: s.n }, (_, q) => q).filter((q) => later(q) > later(p)).length);
    if (alive.length === 1 && !s.draw) return { winner: alive[0], draw: false, ranking, place };
    return { winner: null, draw: true, ranking, place };
  },
  cpuDelay() { return 900; },
  // 選ぶ時間があるとき、締め切りの手をホストが足す（main.js の scheduleReferee）
  referee(s) {
    if (!s.rules.time || ended(s)) return null;
    return { key: 'r' + s.round, ms: s.rules.time * 1000 + GRACE_MS, move: { t: 'timeout', r: s.round } };
  },

  resultText(res, me, pn) {
    if (res.draw) return '決着が付かず引き分け！';
    if (Number.isInteger(res.team)) return res.winners.includes(me) ? 'あなたのチームの勝ち！🎉' : `${TEAM[res.team]}チームの勝ち！`;
    return res.winner === me ? 'あなたの勝ち！🎉' : `${pn(res.winner)}の勝ち！`;
  },
  phaseText(s, me, pn) {
    const n = activeList(s).length;
    const done = s.picks.filter((x) => x !== null).length;
    const on = me >= 0 && active(s, me); // 観戦の人とやられた人は選ばない
    if (on && s.picks[me] !== null) return `${s.round}回目。ほかの人を待っています…（${done}/${n}人）`;
    return `${s.round}回目。${on ? '技を選んでください' : 'みんなが技を選んでいます'}（${done}/${n}人が選んだ）`;
  },

  apply(s0, m) {
    if (m && m.p === -1 && m.t === 'timeout') {
      if (!s0.rules.time || ended(s0) || m.r !== s0.round) return null;
      const s = clone(s0);
      s.step += 1;
      for (const q of activeList(s)) if (s.picks[q] === null) s.picks[q] = { a: 'charge', auto: true };
      settle(s, s0);
      return s;
    }
    if (!m || m.t !== 'act' || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
    const p = m.p;
    if (!this.canAct(s0, p) || m.r !== s0.round || !(m.a in COST)) return null;
    if (s0.charge[p] < COST[m.a]) return null;
    const aimed = isAttack(m.a) || m.a === 'cover';
    if (aimed) {
      if (!Number.isInteger(m.to) || m.to < 0 || m.to >= s0.n) return null;
      if (isAttack(m.a) ? !shootable(s0, p, m.to) : !coverable(s0, p, m.to)) return null;
    } else if (m.to !== undefined) return null;
    const s = clone(s0);
    s.step += 1;
    s.picks[p] = aimed ? { a: m.a, to: m.to } : { a: m.a };
    if (activeList(s).every((q) => s.picks[q] !== null)) settle(s, s0);
    return s;
  },

  // CPU: 弱め。ためが3あれば半分ほど大ビーム、ためが無ければ ため（撃たれそうならときどきガード）、ほかはため・ビーム・ガードを適当に
  // チーム戦では味方を撃たない。「かばう」が使えるときは、撃たれそうな人（ためが0の人。CPU はそこを狙いやすい）をときどきかばう
  cpu(s, p) {
    const r = s.round;
    const foes = activeList(s).filter((q) => shootable(s, p, q));
    if (!foes.length) return null;
    if (canCover(s)) {
      const mates = activeList(s).filter((q) => coverable(s, p, q));
      const weak = mates.filter((q) => s.charge[q] === 0);
      const shooters = foes.some((q) => s.charge[q] >= 1);
      const k = s.rules.team ? 0.25 : 0.15;
      // チーム戦でないときは3人以上残っているときだけ（2人なら、かばえるのは撃ってくる相手だけなので）
      if (mates.length && shooters && (s.rules.team || activeList(s).length >= 3) && Math.random() < k) {
        const pool = weak.length ? weak : mates;
        return { t: 'act', r, a: 'cover', to: pool[Math.floor(Math.random() * pool.length)] };
      }
    }
    const anyFoe = () => foes[Math.floor(Math.random() * foes.length)];
    // 撃つ相手: ためが0の人（撃ち返してこない）を少しだけ選びやすく
    const target = () => {
      const empty = foes.filter((q) => s.charge[q] === 0);
      return empty.length && Math.random() < 0.5 ? empty[Math.floor(Math.random() * empty.length)] : anyFoe();
    };
    const c = s.charge[p];
    const threat = foes.some((q) => s.charge[q] >= 1);
    const big = foes.some((q) => s.charge[q] >= 3);
    const x = Math.random();
    if (c >= 3 && x < 0.5) return { t: 'act', r, a: 'big', to: target() };
    if (c === 0) return { t: 'act', r, a: threat && x < 0.35 ? 'guard' : 'charge' };
    const g = threat ? (big ? 0.2 : 0.3) : 0.05;
    if (x < g) return { t: 'act', r, a: 'guard' };
    if (x < g + 0.4) return { t: 'act', r, a: 'charge' };
    return { t: 'act', r, a: 'beam', to: target() };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    last = { s, o };
    const draw = () => this.render(root, last.s, { ...last.o, fresh: false }); // 選んだだけの描き直しで、前の手の動きをくり返さない
    const key = `${o.gk}:${s.n}:${s.round}`; // o.gk = 対局の鍵（始め直した対局に、選びかけの技が残らないように）
    if (sel.key !== key) sel = { key, a: null };
    const res = this.result(s);
    const L = s.last;
    const lives = s.rules.lives;
    // 動き（開いた回の帯・揺れ）は、一斉に開いた直後だけ。だれかが選んだだけの描き直しでは動かさない（2026-10-26 本人の声）
    const anim = o.fresh && s.picks.every((x) => x === null);
    // ためを隠す: 対局している人の画面では、ほかの人のためを「？」にする（観戦の人と決着後は見せる）。
    // 観戦の人が「👀 見る画面」でだれかの手元を選んでいると o.me にその席が入る（o.watching）ので、そのときも全員のためを見せる
    // （2026-11-22 本人の依頼「観戦者が他プレイヤーのためを見れるようにする」。前は選んだ人以外が「？」になっていた）
    const chargeText = (p) => (s.rules.hide && me !== null && !o.watching && p !== me && !res ? '？' : String(s.charge[p]));

    // 撃ち合いを飛ぶ線で見せる（下の beams）。一斉に開いた瞬間を見た画面だけ、その時刻から BEAM_END まで（描き直しても続きから）
    // 局面に種が無い（選ぶ時間なしのとき）ので、回の番号にライフとためを足して、次の対局の同じ回と見分ける。同じ鍵でも3秒たっていれば新しく始める
    const bkey = L ? `${s.seed ?? ''}:${L.round}:${s.life.join()}:${s.charge.join()}` : '';
    // かばった人がいる回は、かばう帯を先に伸ばしてから（BAND_LEAD）ビームを飛ばす（2026-12-04 の UI・UX の22回目）
    const lead = L && L.picks.some((x) => x?.a === 'cover' && x.to !== undefined) ? BAND_LEAD : 0;
    if (L && anim && (L.ev.length || lead) && !(Date.now() - (beamAt.get(bkey) ?? -Infinity) < 3000)) {
      beamAt.set(bkey, Date.now());
      if (beamAt.size > 30) beamAt.delete(beamAt.keys().next().value);
    }
    const bt = beamAt.has(bkey) ? Date.now() - beamAt.get(bkey) : Infinity;
    const beaming = bt < BEAM_END + lead && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const bb = bt - lead; // ビームが飛び始めてからの時間
    // チーム戦の決着（同じく22回目）: 勝ったチームのやられた人の札も起き上がり（REVIVE_AT）、チーム全員の札がチームの色で光る（GLOW_AT）。字は出さない（本人の直し）
    const wonTeam = res && s.rules.team && Number.isInteger(res.team) ? res.team : null;
    const wonLive = wonTeam !== null && beaming;

    root.innerHTML = '';
    root.className = 'board tb';

    // 前の回に起きたこと
    if (L) {
      const banner = document.createElement('div');
      banner.className = 'tb-last' + (L.hit.length ? ' hit' : '') + (anim ? ' pop' : '');
      const head = document.createElement('div');
      head.className = 'tb-last-head';
      head.textContent = `${L.round}回目`;
      banner.append(head);
      const lines = L.ev.map((e) => {
        const a = `${nameP(e.from)}の${LABEL[L.picks[e.from].a]}`;
        if (e.kind === 'hit') return `${a} → ${nameP(e.to)}に当たった！${!e.broke && L.picks[e.to].a === 'guard' ?'（ガードを破った）' : e.broke === 'cover' ? `（${nameP(e.by)}のかばいを破った）` : ''}`;
        if (e.kind === 'block') return `${a} → ${nameP(e.to)}がガードで防いだ`;
        if (e.kind === 'cover') return `${a} → ${nameP(e.by)}が${nameP(e.to)}をかばって防いだ`;
        if (e.kind === 'cancel') return `${nameP(e.from)}と${nameP(e.to)}のビームがぶつかって相殺`;
        return `${a} → ${nameP(e.to)}の大ビームに負けた`;
      });
      if (!lines.length) lines.push('だれも撃たなかった');
      for (const q of L.gain ?? []) lines.push(`${nameP(q)}はかばって ため +1`);
      for (const q of L.picks.map((x, q) => (x?.auto ? q : -1)).filter((q) => q >= 0)) lines.push(`${nameP(q)}は時間切れで「ため」`);
      for (const q of L.out) lines.push(`${nameP(q)}はやられた`);
      for (const t of lines) {
        const d = document.createElement('div');
        d.textContent = t;
        banner.append(d);
      }
      root.append(banner);
    }

    // 全員
    const grid = document.createElement('div');
    grid.className = 'tb-players';
    const seats = me === null ? Array.from({ length: s.n }, (_, p) => p) : Array.from({ length: s.n }, (_, k) => (me + k) % s.n);
    // 順位: 自分より上（残っている・自分より後の回にやられた）人の数 + 1。同じ回にやられた人は同じ順位
    const later = (q, p) => (active(s, q) ? !active(s, p) : !active(s, p) && s.outAt[q] > s.outAt[p]);
    const rankOf = (p) => s.life.filter((_, q) => later(q, p)).length + 1;
    for (const p of seats) {
      const box = document.createElement('div');
      const out = !active(s, p);
      // 当たった札は揺れる。飛ぶ線を見せているときは、線が届いたときに揺らす
      const shake = L && L.hit.includes(p) && (beaming ? bb < BEAM_FLY + 400 : anim);
      const won = wonTeam !== null && teamOf(s, p) === wonTeam;
      box.className = 'tb-player' + (p === me ? ' mine' : '') + (out && !won ? ' out' : '') + (shake && !won ? ' shake' : '') + (s.rules.team ? ` tbm-team${teamOf(s, p)}` : '')
        + (won ? ` tbm-won tbm-won${wonTeam}` + (wonLive ? ' live' + (out ? ' revive' : '') : '') : '');
      if (shake && !won && beaming) box.style.animationDelay = `${BEAM_FLY - bb}ms`;
      if (wonLive) { box.style.setProperty('--rd', `${REVIVE_AT - bb}ms`); box.style.setProperty('--gd', `${GLOW_AT - bb}ms`); }
      box.dataset.p = p;
      const head = document.createElement('div');
      head.className = 'tb-name';
      head.textContent = nameP(p);
      const tags = [];
      if (s.rules.team) tags.push([`tbm-tag${teamOf(s, p)}`, TEAM[teamOf(s, p)]]);
      if (res && !res.draw && s.rules.team) tags.push(['rank', res.winners.includes(p) ? '勝ち' : '負け']);
      else if (res && !res.draw) tags.push(['rank', `${rankOf(p)}位`]);
      else if (out) tags.push(['rank', 'やられた']);
      if (!res && !out) tags.push(s.picks[p] !== null ? ['ok', '選んだ✓'] : ['away', '考え中…']);
      if (o.away[p]) tags.push(['away', '応答なし']);
      else if (o.sub?.[p]) tags.push(['away', 'CPU が代わりに']);
      for (const [cls, text] of tags) {
        const t = document.createElement('span');
        t.className = 'cc-tag ' + cls;
        t.textContent = text;
        head.append(t);
      }
      box.append(head);
      // 前の回に出した技
      const act = document.createElement('div');
      act.className = 'tb-act' + (anim ? ' pop' : '');
      const pk = L && L.picks[p];
      act.textContent = pk ? `${ICON[pk.a]} ${LABEL[pk.a]}${pk.to !== undefined ? ` → ${nameP(pk.to)}` : ''}` : '　';
      box.append(act);
      const st = document.createElement('div');
      st.className = 'tb-stat';
      st.textContent = `ため ${chargeText(p)}` + (lives > 1 ? `　❤️ ${s.life[p]}` : '');
      // かばいガードで ため +1: 光の粒が着くまでは前の数を出し、着いたら新しい数がはねる（描き直さなくても CSS で入れ替わる）
      if (beaming && L.gain?.includes(p) && chargeText(p) !== '？' && bb < GAIN_AT) {
        st.textContent = 'ため ';
        const was = document.createElement('span'), now1 = document.createElement('span');
        was.className = 'tbm-was'; was.textContent = String(s.charge[p] - 1);
        now1.className = 'tbm-now'; now1.textContent = String(s.charge[p]);
        st.style.setProperty('--gain', `${GAIN_AT - bb}ms`);
        const sw = document.createElement('span');
        sw.className = 'tbm-swap';
        sw.append(was, now1);
        st.append(sw);
        if (lives > 1) st.append(`　❤️ ${s.life[p]}`);
      }
      box.append(st);
      grid.append(box);
    }
    root.append(grid);
    if (beaming) queueMicrotask(() => this.beams(grid, L, bt, lead)); // CPU の名前の 🤖 が顔の絵に替わって（main.js の見張り）、札の高さが決まってから測る
    if (wonLive && o.fresh) grid.dataset.endHold = String(Math.max(0, Math.round(GLOW_AT + 600 - bb))); // 起き上がって光るまで、判子を待たせる
    else if (res && beaming && o.fresh && L.ev.length) grid.dataset.endHold = String(Math.max(0, Math.round(BEAM_END - bb))); // 最後のビームが飛び終わるまで
    // チーム戦の始まりに、名前の札が赤と白へ分かれる（玉入れ・綱引きと同じ。party.js の teamIntro）
    if (s.rules.team && !L) teamIntro(root, `tamebeam:${s.seed}:${s.n}`, o, s.n, (p) => teamOf(s, p), 2);
    else if (s.rules.team) endTeamIntro(); // 全員が急いで選び終えたら、名前の札をビームに重ねない

    // 選ぶ時間の帯（各自の画面に出てからの時間。締め切りはホストの時計）
    if (s.rules.time && !res) root.append(timeBar(`tb:${s.seed}:${s.round}`, s.rules.time * 1000, { secs: true }));

    if (me === null || res) return;
    if (!active(s, me)) {
      const p = document.createElement('p');
      p.className = 'cc-log';
      p.textContent = o.watching ? `${nameP(me)}はやられました` : 'やられました。ほかの人が終わるまで見ていてください';
      root.append(p);
      return;
    }
    if (!o.canMove) {
      const mine = s.picks[me];
      const p = document.createElement('p');
      p.className = 'cc-log';
      p.textContent = mine ? `${o.watching ? `${nameP(me)}は ` : ''}${ICON[mine.a]} ${LABEL[mine.a]}${mine.to !== undefined ? ` → ${nameP(mine.to)}` : ''} に決めました。ほかの人を待っています…` : '';
      root.append(p);
      return;
    }

    const foes = activeList(s).filter((q) => shootable(s, me, q));
    const mates = activeList(s).filter((q) => coverable(s, me, q)); // かばえる人
    const aimed = (a) => isAttack(a) || a === 'cover';
    const send = (a, to) => { sel = { key, a: null }; o.onMove(aimed(a) ? { t: 'act', r: s.round, a, to } : { t: 'act', r: s.round, a }); };
    const pickBox = document.createElement('div');
    pickBox.className = 'tb-pick';
    const h = document.createElement('div');
    h.className = 'cc-hand-head';
    if (sel.a === 'cover') h.textContent = 'だれをかばう？';
    else if (sel.a) h.textContent = `${LABEL[sel.a]}をだれに撃つ？`;
    else h.textContent = `技を選んでください（あなたのため: ${s.charge[me]}）`;
    pickBox.append(h);
    const row = document.createElement('div');
    row.className = 'tb-choices';
    const btn = (text, on, onclick, disabled = false, sub = '') => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tb-choice' + (on ? ' on' : '');
      b.disabled = disabled;
      b.textContent = text;
      if (sub) {
        const sm = document.createElement('small');
        sm.textContent = sub;
        b.append(sm);
      }
      tapUp(b, onclick);
      row.append(b);
    };
    if (sel.a) {
      for (const q of sel.a === 'cover' ? mates : foes) btn(nameP(q), false, () => send(sel.a, q), false, `ため ${chargeText(q)}`);
      btn('やめる', false, () => { sel.a = null; draw(); });
    } else {
      const pick = (a) => () => {
        const who = a === 'cover' ? mates : foes;
        if (!aimed(a)) send(a);
        else if (who.length === 1) send(a, who[0]);
        else { sel.a = a; draw(); }
      };
      const sub = { charge: 'ため +1', guard: 'ビームを防ぐ', cover: s.rules.cover ? '守れたら ため +1' : '味方を守る' };
      for (const a of ['charge', 'guard', 'beam', 'big', ...(canCover(s) ? ['cover'] : [])]) {
        btn(`${ICON[a]} ${LABEL[a]}`, false, pick(a), s.charge[me] < COST[a] || (a === 'cover' && !mates.length), COST[a] ? `ため ${COST[a]}` : sub[a]);
      }
    }
    pickBox.append(row);
    root.append(pickBox);
  },

  // 撃ち合いを飛ぶ線で見せる（2026-11-26 の UI・UX の13回目。本人が全部採用。extra-games.md）: 一斉に開いたら、ビームが撃った人の札のまん中から狙った人の札へ飛ぶ（0.42秒）。
  // 当たり … 狙った札のまん中まで届いて 💥、札が揺れる。ガード … 札のふちで 🛡️ に止まる。大ビームがガードを破った … 🛡️ が出て、届いたら 💥。
  // 相殺 … 2人の線がまん中でぶつかって ✨。ビームが大ビームに負けた … ビームはまん中で ✨（大ビームはそのまま相手へ届く）。
  // 線は札の上を通る（札が隣り合っているので、札の下だとすき間しか見えないため）。0.9秒から消え始め、1.4秒で消える。字の帯（tb-last）は今までどおり。
  // bt は開いてからの時間（描き直したときは、CSS の動きを負の遅れで続きから始める）
  // かばう帯と光の粒（2026-12-04 の UI・UX の22回目）: かばった人がいる回は、まず かばった人の札から守る人の札へ金色の帯が伸び（0.3秒）、まん中に 🤝。
  // ビームはそのあと（lead だけ遅れて）飛ぶ。かばいガードで ため +1 のときは、防いだ所から光の粒がかばった人の「ため」へ飛ぶ（着いたら数がはねる。render の tbm-was・tbm-now）
  beams(grid, L, btRaw, lead = 0) {
    const bt = btRaw - lead; // ここから下の「ビーム」の時間は、帯のあとから数える
    const r0 = grid.getBoundingClientRect();
    if (!r0.width) return;
    const rect = (p) => {
      const r = grid.querySelector(`.tb-player[data-p="${p}"]`)?.getBoundingClientRect();
      return r && { x: r.left - r0.left + r.width / 2, y: r.top - r0.top + r.height / 2, hw: r.width / 2, hh: r.height / 2 };
    };
    // to の札のふちのうち、from から来た所
    const edge = (from, to) => {
      const dx = from.x - to.x, dy = from.y - to.y;
      const k = Math.min(dx ? to.hw / Math.abs(dx) : Infinity, dy ? to.hh / Math.abs(dy) : Infinity, 1);
      return { x: to.x + dx * k, y: to.y + dy * k };
    };
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'tbm-rays'); // tb- で始まる名前はてんびん当て（tenbin.js の .tb-beam など）とぶつかるので tbm- にする
    svg.setAttribute('viewBox', `0 0 ${r0.width} ${r0.height}`);
    grid.append(svg);
    const beam = (a, b, big) => {
      const l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', a.x);
      l.setAttribute('y1', a.y);
      l.setAttribute('x2', b.x);
      l.setAttribute('y2', b.y);
      l.setAttribute('class', 'tbm-ray' + (big ? ' big' : ''));
      const len = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
      l.style.strokeDasharray = `${len}`;
      l.style.strokeDashoffset = `${len}`;
      l.style.animationDelay = `${-bt}ms, ${900 - bt}ms`;
      svg.append(l);
    };
    const fx = (cls, at, text, from) => {
      const d = document.createElement('div');
      d.className = 'tbm-fx ' + cls;
      d.textContent = text;
      d.style.left = at.x + 'px';
      d.style.top = at.y + 'px';
      d.style.animationDelay = `${from - bt}ms`;
      grid.append(d);
    };
    // かばう帯（ビームより先に、ビームの線の下に）
    if (lead) {
      L.picks.forEach((pk, p) => {
        if (pk?.a !== 'cover' || pk.to === undefined) return;
        const a = rect(p), b = rect(pk.to);
        if (!a || !b) return;
        const l = document.createElementNS(NS, 'line');
        l.setAttribute('x1', a.x); l.setAttribute('y1', a.y); l.setAttribute('x2', b.x); l.setAttribute('y2', b.y);
        l.setAttribute('class', 'tbm-band');
        const len = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
        l.style.strokeDasharray = `${len}`;
        l.style.strokeDashoffset = `${len}`;
        l.style.animationDelay = `${-btRaw}ms, ${900 + lead - btRaw}ms`;
        svg.prepend(l);
        fx('band-ico', mid(a, b), ICON.cover, 250 - lead);
      });
    }
    const gained = new Set();
    const dots = (from, by) => { // 防いだ所から、かばった人の「ため」の数へ
      if (!L.gain?.includes(by) || gained.has(by)) return;
      gained.add(by);
      const sr = grid.querySelector(`.tb-player[data-p="${by}"] .tb-stat`)?.getBoundingClientRect();
      if (!sr) return;
      const to = { x: sr.left - r0.left + sr.width / 2, y: sr.top - r0.top + sr.height / 2 };
      for (let i = 0; i < DOTS; i++) {
        const d = document.createElement('div');
        d.className = 'tbm-dot';
        d.style.left = from.x + 'px';
        d.style.top = from.y + 'px';
        grid.append(d);
        const dx = to.x - from.x, dy = to.y - from.y, bend = (i - (DOTS - 1) / 2) * 14;
        d.animate([
          { transform: 'translate(-50%, -50%) scale(.4)', opacity: 0 },
          { transform: `translate(calc(-50% + ${dx * 0.45 + bend}px), calc(-50% + ${dy * 0.45 - 40}px)) scale(1.1)`, opacity: 1, offset: 0.45 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.7)`, opacity: 0.9 },
        ], { duration: DOT_MS, delay: BEAM_FLY + i * DOT_GAP - bt, easing: 'ease-in-out', fill: 'both' }).onfinish = () => d.remove();
      }
    };
    for (const e of L.ev) {
      const a = rect(e.from), t = rect(e.to);
      const pa = L.picks[e.from], pt = L.picks[e.to];
      if (!a || !t || !pa || !pt) continue;
      if (e.kind === 'cancel') {
        const m = mid(a, t);
        beam(a, m, pa.a === 'big');
        beam(t, m, pt.a === 'big');
        fx('spark', m, '✨', BEAM_FLY);
      } else if (e.kind === 'lose') {
        const m = mid(a, t);
        beam(a, m, false);
        fx('spark', m, '✨', BEAM_FLY);
      } else if (e.kind === 'block' || e.kind === 'cover') {
        // かばって防いだときは、盾の代わりに 🤝
        const g = edge(a, t);
        beam(a, g, false);
        fx('shield', g, e.kind === 'cover' ? ICON.cover : '🛡️', 0);
        // 同じ人を何人もでかばったら、ためが増えた全員へ粒を飛ばす（e.by は番号の小さい1人だけ。2026-12-04 の Codex の点検）
        if (e.kind === 'cover') for (const q of L.gain ?? []) if (L.picks[q]?.a === 'cover' && L.picks[q].to === e.to) dots(g, q);
      } else {
        beam(a, t, pa.a === 'big');
        if (e.broke === 'cover') fx('shield break', edge(a, t), ICON.cover, 0);
        else if (pt.a === 'guard') fx('shield break', edge(a, t), '🛡️', 0);
        fx('spark', t, '💥', BEAM_FLY);
      }
    }
  },
};
