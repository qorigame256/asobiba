// じゃんけん階段（昔の遊びの「グリコ」）。全員でじゃんけんし、勝った手の人が全員、手に合った段数だけ階段を上る。2〜6人・足りない分は CPU。
// 2026-10-30 本人の決定（Claude が出した案「グリコ」から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認）:
//   - 画面の名前は「じゃんけん階段」（「グリコ」は会社の名前のため）。掛け声は昔ながらの「グリコ」「チヨコレイト」「パイナツプル」のまま。
//   - 2026-12-04 本人の決定: App Store 版だけ、グーの掛け声を「グレコ」にする（江崎グリコの登録がスマホのゲームの区分にあるため。appstore.md の「アプリ版だけ変える名前」）。
//     3文字のままなのでグーは3段のまま（局面には掛け声を持たず、段数は STEPS の字の数だけで決まる）。
//   - グーは3段、チョキとパーは6段。全員で一度にじゃんけんし、勝った手の人が全員進む。あいこはやり直す。
//   - 階段は30段（詳細設定で20段・50段も）。ゴールはちょうどでなくてよい。
// Claude の判断:
//   - 全員が選び終わったら一斉に開く（あっち向いてホイ・指スマと同じ。通信の遅れで「じゃんけんぽん」の瞬間は画面どうしで合わせられないため）。
//   - 同じ回に2人以上がゴールしたら、その人たちは同じ1位。ほかの人は上った段の多い順に順位（同じ段なら同じ順位）。
//   - 300回（あいこを含む）で決着が付かなければ、そのときの段で順位を付けて終わる（あいこばかり続いたとき）。
//   - CPU はどの手も適当に選ぶ。
// 手: { p, t: 'pick', r: 何回目か, v: 'g' | 'c' | 'p' }
//   r と「この回はもう選んだか」で、同じ手が2回来ても2回目は反則になる。
// 詳細設定「出さない手の予告」（2026-12-17 の61回目の案。本人が選んだ。鍵は yokoku。なし（最初）・あり）:
//   毎回、まず全員が「出さない手」を1つこっそり選び、全員が選んだら一斉に見せる。そのあと残りの2つの手からじゃんけんする。
//   Claude の判断:
//   - あいこでやり直す回も、予告からやり直す（回 r が進むたびに予告する。読み合いを毎回させるため）。
//   - 手は { p, t: 'ban', r, v }（出さない手）と { p, t: 'pick', r, v }（予告した手は出せない）。予告の間は pick を、じゃんけんの間は ban を弾く。
//   - ありのときだけ局面に bans（席ごとの出さない手。全員そろうまでは選んだ人の分だけ入る）を持ち、前の回の結果 last にも bans を残す。
//     なしでは局面の形が前と全く同じ（tools/test-logic.mjs が見ている）。
//   - 全員の予告がそろったかは bans が全部埋まっているかで見る（予告の間 = bans に null が残っている）。
//   - CPU は予告も手も適当に選ぶ（手は予告した手を除いた2つから）。
//   - 遊び方なので、おまかせでは抽選する（main.js の KEEP_KEYS に入れない）。
// 予告の ✕ のはんこ（2026-12-17 の UI・UX の33回目。本人の答え「おすすめ8つを作る」のうち1つ。extra-games.md）。Claude の判断:
//   - 予告がそろってじゃんけんしている間は、全員の札（自分も）の下に3つの手を並べ、出さない手を薄くして赤い ✕ を重ね、残りの2つを大きく出す
//     （前は「出さない: ✊」の小さな字）。予告の間は前の回の予告を今までどおり小さな字で出す。
//   - ✕ がぽんと押される動きは、その回の予告がそろったのをこの画面で初めて描いたときだけ（札ごとに 0.12秒ずつずらす）。描き直しでは動かし直さない。

import { jankenWinner } from './acchi.js';
import { SEAT_COLORS, replaySteps, restartReplay, seen } from './party.js';
import { reachTag, tapUp } from './util.js';
import { IS_APP } from '../platform.js';

const HANDS = { g: '✊', c: '✌️', p: '✋' };
const HAND_NAME = { g: 'グー', c: 'チョキ', p: 'パー' };
export const STEPS = { g: IS_APP ? 'グレコ' : 'グリコ', c: 'チヨコレイト', p: 'パイナツプル' }; // 1文字で1段（グーはどちらも3文字）
const GOALS = [[20, '20段'], [30, '30段'], [50, '50段']];
const MAX_ROUNDS = 300;

const stamped = new Set(); // ✕ のはんこを押す動きを見せた回（描き直しで動かし直さない）
const X_MARK = '<svg class="kd-xmark" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19" /></svg>';
const goalOf = (s) => (GOALS.some(([v]) => v === s.rules.goal) ? s.rules.goal : 30);
const clone = (s) => ({ ...s, pos: s.pos.slice(), picks: s.picks.slice(), ...(s.bans ? { bans: s.bans.slice() } : {}) });
const ended = (s) => s.pos.some((v) => v >= goalOf(s)) || s.r > MAX_ROUNDS;
// 出さない手の予告の間か（予告ありで、まだ予告していない人がいる）
const banning = (s) => !!s.bans && s.bans.some((x) => x === null);
const YOKOKU = [[false, 'なし'], [true, 'あり']];
// 席ごとの順位（1 から。上った段の多い順、同じ段は同じ順位。ゴールした人はみな goal 段として数える）
const placesOf = (s) => {
  const v = s.pos.map((x) => Math.min(x, goalOf(s)));
  return v.map((x) => 1 + v.filter((y) => y > x).length);
};

let sel = { key: null, v: null };

export default {
  id: 'kaidan',
  name: 'じゃんけん階段',
  icon: '🪜',
  desc: `じゃんけんで勝ったら ${STEPS.g}で3段・チヨコレイトとパイナツプルで6段`,
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 6,
  settings: [
    { key: 'goal', label: '階段の数', desc: '先にこの段まで上った人の勝ち', def: 30, choices: GOALS },
    { key: 'yokoku', label: '出さない手の予告', desc: '毎回まず全員が「出さない手」を1つ見せ合い、残りの2つの手でじゃんけんする', def: false, choices: YOKOKU },
  ],

  init(n, seed, { rules = {} } = {}) {
    const s = { n, rules: { goal: 30, ...rules }, r: 1, picks: Array(n).fill(null), pos: Array(n).fill(0), last: null, step: 0 };
    // seed: 予告の ✕ を押す動きを見せたかの鍵（render の stampKey）を対局ごとに分けるため（2026-12-17 の Codex の点検）。予告なしでは局面の形を前と同じに保つ
    if (s.rules.yokoku) { s.bans = Array(n).fill(null); s.seed = seed; }
    return s;
  },

  turn() { return null; },
  canAct(s, p) { return !ended(s) && (banning(s) ? s.bans[p] === null : s.picks[p] === null); },
  result(s) {
    if (!ended(s)) return null;
    const place = placesOf(s);
    return { winners: place.map((v, p) => (v === 1 ? p : -1)).filter((p) => p >= 0), place, pos: s.pos.slice() };
  },
  sound(a, b, m, me) {
    if (b.r === a.r) return 'pop';
    const L = b.last;
    if (L.win === null) return 'pop';
    return L.picks[me] === L.win ? 'correct' : 'card';
  },
  cpuDelay() { return 900; },
  resultText(res, me, pn) {
    if (res.winners.length === 1) return res.winners[0] === me ? 'あなたの勝ち！🎉' : `${pn(res.winners[0])}の勝ち！`;
    return `${res.winners.map((p) => (p === me ? 'あなた' : pn(p))).join('・')}が同時にゴール！`;
  },
  phaseText(s, me) {
    if (banning(s)) {
      const nb = s.bans.filter((x) => x !== null).length;
      if (me >= 0 && s.bans[me] !== null) return `出さない手の予告… ほかの人を待っています（${nb}/${s.n}人）`;
      return `<b>出さない手の予告…</b> ${me < 0 ? 'みんなが選んでいます' : '出さない手を1つ選んでください'}（${nb}/${s.n}人が選んだ）`;
    }
    const done = s.picks.filter((x) => x !== null).length;
    if (me >= 0 && s.picks[me] !== null) return `じゃんけん… ほかの人を待っています（${done}/${s.n}人）`;
    return `<b>じゃんけん…</b> ${me < 0 ? 'みんなが選んでいます' : '選んでください'}（${done}/${s.n}人が選んだ）`;
  },

  apply(s0, m) {
    if (!m || (m.t !== 'pick' && m.t !== 'ban') || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
    if (!this.canAct(s0, m.p) || m.r !== s0.r || !Object.hasOwn(HANDS, m.v)) return null;
    if ((m.t === 'ban') !== banning(s0)) return null; // 予告の間は予告だけ、じゃんけんの間はじゃんけんだけ
    if (m.t === 'pick' && s0.bans && s0.bans[m.p] === m.v) return null; // 予告した手は出せない
    const s = clone(s0);
    s.step += 1;
    if (m.t === 'ban') { s.bans[m.p] = m.v; return s; }
    s.picks[m.p] = m.v;
    if (!s.picks.every((x) => x !== null)) return s;
    // 全員そろったので開く
    const picks = s.picks.slice();
    const win = jankenWinner(picks);
    const from = s.pos.slice();
    if (win !== null) picks.forEach((h, p) => { if (h === win) s.pos[p] += STEPS[win].length; });
    s.last = { r: s.r, picks, win, from };
    if (s.bans) { s.last.bans = s.bans; s.bans = Array(s.n).fill(null); }
    s.r += 1;
    s.picks = Array(s.n).fill(null);
    return s;
  },

  // CPU: どれも適当に選ぶ（予告ありでは、予告も適当・手は予告した手を除いた2つから）
  cpu(s, p) {
    const all = Object.keys(HANDS);
    if (banning(s)) return { t: 'ban', r: s.r, v: all[Math.floor(Math.random() * all.length)] };
    const list = s.bans ? all.filter((v) => v !== s.bans[p]) : all;
    return { t: 'pick', r: s.r, v: list[Math.floor(Math.random() * list.length)] };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]); // 観戦で見ている人は名前で出す
    const ban = banning(s);
    const key = `${o.gk}:${s.n}:${s.r}:${ban}`; // o.gk = 対局の鍵（始め直した対局に、前に選んだ印が残らないように）
    if (sel.key !== key) sel = { key, v: null };
    const res = this.result(s);
    const L = s.last;
    const goal = goalOf(s);
    // 一斉に開いた直後だけ動かす（予告ありでは、予告がそろった・予告を選んだ描き直しで動かし直さない）
    const anim = o.fresh && s.picks.every((x) => x === null) && (!s.bans || s.bans.every((x) => x === null));
    root.innerHTML = '';
    root.className = 'board ys ac kd';

    if (L) {
      const banner = document.createElement('div');
      banner.className = 'ys-last' + (L.win !== null ? ' hit' : '') + (anim ? ' pop' : '');
      if (L.win === null) banner.textContent = 'あいこ！ もう一度じゃんけん';
      else {
        const who = L.picks.map((h, p) => (h === L.win ? nameP(p) : null)).filter(Boolean).join('・');
        banner.textContent = `${HAND_NAME[L.win]}の勝ち！ 「${[...STEPS[L.win]].join('・')}」で${who}が${STEPS[L.win].length}段`;
      }
      root.append(banner);
    }

    // 階段（2026-11-26 の UI・UX の13回目。本人が全部採用。extra-games.md）: 全員のコマを1つの階段に並べ、勝った人のコマが1段ずつ跳ねて上る。
    // 跳ねるたびに掛け声の字（パ・イ・ナ・ツ・プ・ル）が1文字ずつ出る（前は名前の横の棒が伸びるだけ）。同じ段のコマは上へ積む。
    // 1段0.26秒・0.25秒おいてから（party.js の replaySteps。描き直しても続きから。その回の結果を開いた瞬間に見た画面だけ動かし、あとから開いた画面は上ったあとの形）
    const stairs = document.createElement('div');
    stairs.className = 'kd-stairs';
    const hill = document.createElement('div');
    hill.className = 'kd-hill';
    const N = goal + 1;
    const stepH = (i) => 8 + (i / goal) * 112;
    for (let i = 0; i <= goal; i++) {
      const st = document.createElement('div');
      st.className = 'kd-step' + (i === goal ? ' goal' : '');
      st.style.left = `${(i / N) * 100}%`;
      st.style.width = `calc(${100 / N}% + 1px)`;
      st.style.height = `${stepH(i)}px`;
      hill.append(st);
    }
    const flag = document.createElement('span');
    flag.className = 'kd-flag';
    flag.textContent = '🏁';
    flag.style.left = `${((goal + 0.5) / N) * 100}%`;
    flag.style.bottom = `${stepH(goal) + 2}px`;
    const chantEl = document.createElement('div');
    chantEl.className = 'kd-chant';
    hill.append(flag, chantEl);
    const pieces = [...Array(s.n).keys()].map((p) => {
      const pc = document.createElement('div');
      pc.className = 'kd-piece' + (p === me ? ' mine' : '');
      pc.style.background = SEAT_COLORS[p % SEAT_COLORS.length];
      pc.textContent = [...nameP(p)][0] ?? '';
      pc.title = nameP(p);
      hill.append(pc);
      return pc;
    });
    const rows = []; // [名前, 段の数]（下の一覧）
    let climbed = null; // 上り終わったか
    const wonTags = []; // 決着の順位の札
    const place = (at, done = true) => {
      const stack = new Map();
      at.forEach((x, p) => {
        const v = Math.min(x, goal);
        const k = stack.get(v) ?? 0;
        stack.set(v, k + 1);
        pieces[p].style.left = `${((v + 0.5) / N) * 100}%`;
        pieces[p].style.bottom = `${stepH(v) + 2 + k * 14}px`;
        rows[p][1].textContent = `${v}/${goal}段`; // 数もコマと一緒に進む（先に進むと、上る前にゴールしたと分かる）
      });
      if (done === climbed) return;
      climbed = done;
      // あと一歩の人に印（2026-11-13。room.md「UI・UX の6回目」）: 次に1回勝てばどの手でも（いちばん短いグリコの3段でも）ゴールに届く人
      rows.forEach(([name], p) => {
        const v = done ? s.pos[p] : L.from[p];
        const near = !(done && res) && v < goal && goal - v <= 3;
        name.querySelector('.reach-tag')?.remove();
        if (done || near) name.append(reachTag('あと1勝', 'kaidan:' + p, near));
      });
      for (const t of wonTags) t.style.visibility = done ? '' : 'hidden';
    };
    stairs.append(hill);
    for (let p = 0; p < s.n; p++) {
      const row = document.createElement('div');
      row.className = 'kd-row' + (p === me ? ' mine' : '');
      const dot = document.createElement('span');
      dot.className = 'kd-dot';
      dot.style.background = SEAT_COLORS[p % SEAT_COLORS.length];
      const name = document.createElement('div');
      name.className = 'kd-name';
      name.textContent = nameP(p);
      const num = document.createElement('div');
      num.className = 'kd-num';
      rows.push([name, num]);
      row.append(dot, name, num);
      stairs.append(row);
    }
    root.append(stairs);
    const chant = L && L.win !== null ? [...STEPS[L.win]] : [];
    const climbers = chant.length ? [...Array(s.n).keys()].filter((p) => L.picks[p] === L.win) : [];
    const akey = L ? `kaidan:${L.r}:${L.from.join()}:${s.pos.join()}` : '';
    if (chant.length && anim && res) hill.dataset.endHold = String(250 + chant.length * 260 + 250); // 判子と勝ち負けの音・文は、コマがゴールに着いてから（main.js の render）
    if (chant.length && anim) restartReplay(akey); // 開いた瞬間の画面は今から動かす（party.js の restartReplay）
    if (chant.length && (anim || seen('replay:' + akey))) {
      let was = 0;
      replaySteps(akey, hill, chant.length, chant.length * 260, (k) => {
        place(s.pos.map((x, p) => (climbers.includes(p) ? Math.min(L.from[p] + k, x) : x)), k >= chant.length);
        if (k === was + 1) {
          const ch = document.createElement('span');
          ch.textContent = chant[k - 1];
          chantEl.append(ch);
          for (const p of climbers) {
            if (L.from[p] + k > Math.min(s.pos[p], goal)) continue; // ゴールに着いたコマは止まる
            pieces[p].classList.remove('hop');
            void pieces[p].offsetWidth;
            pieces[p].classList.add('hop');
          }
        } else chantEl.textContent = chant.slice(0, k).join('');
        was = k;
      }, 250);
    } else {
      place(s.pos);
      chantEl.textContent = chant.join('');
    }

    // 全員が出した手（前の回）
    const grid = document.createElement('div');
    grid.className = 'ys-players';
    const seats = me === null ? [...Array(s.n).keys()] : [...Array(s.n).keys()].map((k) => (me + k) % s.n);
    // 予告がそろったのを、この画面で初めて描くときだけ ✕ を押す動きを見せる
    const stampKey = s.bans && !ban ? `${s.seed}:${s.n}:${s.r}:${s.pos.join()}:${s.bans.join()}` : null;
    const stampNow = !!stampKey && !stamped.has(stampKey);
    if (stampNow) { stamped.add(stampKey); if (stamped.size > 100) stamped.delete(stamped.values().next().value); }
    for (const p of seats) {
      const box = document.createElement('div');
      box.className = 'ys-player' + (p === me ? ' mine' : '') + (L && L.win !== null && L.picks[p] === L.win ? ' parent' : '');
      const head = document.createElement('div');
      head.className = 'ys-name';
      head.textContent = nameP(p);
      const tags = [];
      if (res) { tags.push(res.place[p] === 1 ? ['rank', '1位'] : ['last', `${res.place[p]}位`]); }
      else if (ban) tags.push(s.bans[p] !== null ? ['ok', '予告した✓'] : ['away', '考え中…']);
      else tags.push(s.picks[p] !== null ? ['ok', '選んだ✓'] : ['away', '考え中…']);
      if (o.away[p]) tags.push(['away', '応答なし']);
      else if (o.sub?.[p]) tags.push(['away', 'CPU が代わりに']);
      for (const [cls, text] of tags) {
        const t = document.createElement('span');
        t.className = 'cc-tag ' + cls;
        t.textContent = text;
        if (res && !climbed && (cls === 'rank' || cls === 'last')) { t.style.visibility = 'hidden'; wonTags.push(t); }
        head.append(t);
      }
      const show = document.createElement('div');
      show.className = 'ys-thumbs' + (anim ? ' pop' : '');
      show.textContent = L ? HANDS[L.picks[p]] : '❔';
      box.append(head, show);
      // 出さない手（予告あり）: じゃんけんの間はこの回の予告を ✕ のはんこで、予告の間は前の回の予告を小さく出す
      if (s.bans && !ban && s.bans[p] && !res) {
        const row = document.createElement('div');
        row.className = 'kd-bans' + (stampNow ? ' stamp' : '');
        row.style.setProperty('--d', `${seats.indexOf(p) * 0.12}s`);
        row.title = `出さない: ${HAND_NAME[s.bans[p]]}`;
        row.innerHTML = Object.keys(HANDS).map((v) => (v === s.bans[p] ? `<span class="kd-h ban"><span>${HANDS[v]}</span>${X_MARK}</span>` : `<span class="kd-h"><span>${HANDS[v]}</span></span>`)).join('');
        box.append(row);
        grid.append(box);
        continue;
      }
      const shownBan = s.bans && !ban ? s.bans[p] : L?.bans?.[p];
      if (shownBan) {
        const b = document.createElement('div');
        b.className = 'kd-ban' + (s.bans && !ban ? ' now' : '');
        b.textContent = `出さない: ${HANDS[shownBan]}`;
        box.append(b);
      }
      grid.append(box);
    }
    root.append(grid);

    const note = (t) => { const x = document.createElement('p'); x.className = 'cc-log'; x.textContent = t; root.append(x); };
    if (res) return;
    if (me === null) { note(`観戦中（${goal}段でゴール）`); return; }
    if (!o.canMove) {
      const v = ban ? s.bans[me] : s.picks[me];
      if (v === null) return; // 観戦の人が「見る画面」で選んだ人がまだ選んでいないときは、何も足さない（指スマと同じ）
      note(`${o.watching ? `${o.names[me]}は ` : ''}${HAND_NAME[v]}${ban ? 'を出さないと予告しました' : 'で決めました'}。ほかの人を待っています…`);
      return;
    }

    const box = document.createElement('div');
    box.className = 'ys-pick';
    const h = document.createElement('div');
    h.className = 'cc-hand-head';
    h.textContent = ban ? `出さない手を1つ予告…（${goal}段でゴール）` : `じゃんけん…（${goal}段でゴール）`;
    const row = document.createElement('div');
    row.className = 'ys-choices ac-choices';
    for (const v of Object.keys(HANDS)) {
      const b = document.createElement('button');
      b.type = 'button';
      const off = !ban && s.bans?.[me] === v; // 予告した手は出せない
      b.className = 'ys-choice ac-choice kd-choice' + (ban ? ' kd-x' : '') + (sel.v === v ? ' on' : '');
      b.innerHTML = ban ? `<span>${HANDS[v]}</span><small>出さない</small>` : `<span>${HANDS[v]}</span><small>${off ? '予告した' : `${STEPS[v].length}段`}</small>`;
      b.title = ban ? `${HAND_NAME[v]}を出さない` : `${HAND_NAME[v]}（${STEPS[v]}）`;
      b.setAttribute('aria-label', b.title);
      if (off) b.disabled = true;
      else tapUp(b, () => { sel.v = v; o.onMove({ t: ban ? 'ban' : 'pick', r: s.r, v }); });
      row.append(b);
    }
    box.append(h, row);
    root.append(box);
  },
};
