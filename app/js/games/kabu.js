// 株トレーダー。3つの会社の株の値段が決まったチャートで動き続け、全員が好きなときに1株ずつ買う・売る。終わったときの持ち金＋株の時価が多い人の勝ち。2〜10人・足りない分は CPU（弱め）。
// 2026-12-14 本人の案（本人の言葉は「株トレーダー」だけ）。作る前に聞いた分かれ目（本人の答え。選び方は docs/出した案の一覧.md の 12-14 の回）:
//   - 値段は決まったチャート（種から作る乱数のチャートで動き、売り買いでは変わらない。全員が同じチャートを見る）。
//   - ずっと動き続ける（いつでも押して売り買い）。銘柄は3つ。1局の長さは設定で選ぶ（60秒・90秒・3分）。
//   - ほかの人の売り買いはその場で見える（チャートの上にその人の色の印と名前）。空売りは入れない。1回押すと1株。
// Claude の判断（作ったあとに本人へ伝える）:
//   - 最初の持ち金は 1000円。会社は 🍙 おむすび食品（100円から。ゆっくり動く）・🚀 ロケット工業（60円から。大きく揺れる）・🎮 ピコピコ遊具（150円から。ときどき急に上げ下げする）。
//     どの会社にも急な上げ下げ（1回で 12〜30%）がまれに入る。上げ下げの向きの流れ（trend）は 8〜24目盛りごとに替わる。値段は1円より下がらない。
//   - 目盛り（tick）は 0.5秒に1つ。値段は目盛りごとに変わる。1局の長さの最初の値は 90秒（本人に伝えた Claude の推奨）。
//   - 勝ち方は、最後の目盛りの値段で数えた「持ち金＋持ち株の時価」が多い人（同じなら同じ順位）。
//   - CPU は 1〜3秒ごとに1つの会社を見て、直前の2秒で上がっていれば買い、下がっていれば売る（遅れて流れに乗るので、あまり儲からない）。4回に1回は適当に売り買いする。
// 同期（CLAUDE.md の「realtime のゲーム」）: チャートは種から全員の端末で同じに作る（init の px）。手は { t: 'buy' | 'sell', c: 会社, k: 押した人の画面の目盛り, n: その人の何回目の売り買いか }。
//   値段は押した人の画面の目盛りで決める（早押しの ms と同じ考え方。通信の遅れで不利にならない）。n はその人の売り買いの数と同じでないと弾く（同じ手が2回届いても1回だけ）。
//   1人の持ち金と持ち株はその人の手だけで変わるので、ホストがほかの人の手と並べ替えても結果は変わらない。k はその人の前の手より前に戻れない。
// 進行（ホストが時間を計って p = -1 の手を足す）: ready →（3秒）go → open →（長さ＋1.5秒）close → end
// 壊しやすい所: 押した手が局面に入っていなければ 0.7秒ごとに送り直す（ui.pending。チキンレースの送り直しと同じわけ。外さないこと）。
//   チャートの値段の計算（makeChart）は Math.random・Math.sin などを使わない（mulberry32 と四則だけ。端末ごとに値段が割れないように）。

import { mulberry32 } from './util.js';
import { leaders, winnersText, SEAT_COLORS, setAway } from './party.js';
import { play } from '../sound.js';

export const TICK_MS = 500;
export const CASH0 = 1000;
const READY_MS = 3000;
const GRACE_MS = 1500; // 時間切れのあと、ゲストの最後の手が届くのを待つ
const PRESS_MAX = 6; // 直近1秒に押せる回数・1回に送り直す数の上限（下の press）
const KEEP_MS = 5000; // 局面に入った自分の手を、ホストの一覧で消えないか見張る長さ（送り直し）
const sentAtOf = new WeakMap(); // 送り直しを待つ手 → 最後に送った時刻（手そのものに時刻を足すと送る中身に入るため、別に覚える）
const TIME_CHOICES = [[60, '60秒'], [90, '90秒'], [180, '3分']];
const timeOf = (r) => (TIME_CHOICES.some(([v]) => v === Number(r.time)) ? Number(r.time) : 90);
export const ticksOf = (r) => (timeOf(r) * 1000) / TICK_MS;
export const COMPANIES = [
  { icon: '🍙', name: 'おむすび食品', p0: 100, vol: 0.016, jump: 0.006, swing: 0.006 },
  { icon: '🚀', name: 'ロケット工業', p0: 60, vol: 0.04, jump: 0.008, swing: 0.012 },
  { icon: '🎮', name: 'ピコピコ遊具', p0: 150, vol: 0.022, jump: 0.025, swing: 0.008 },
];

// 会社 c の値段の列（長さ nt + 1。添え字は目盛り）。種が同じなら全員の端末で同じになる
export function makeChart(seed, c, nt) {
  const co = COMPANIES[c];
  const rnd = mulberry32((seed * 31 + c * 977 + 7) >>> 0);
  let x = co.p0;
  let d = 0;
  let left = 0;
  const out = [co.p0];
  for (let k = 1; k <= nt; k++) {
    if (left <= 0) { d = (rnd() * 2 - 1) * co.swing; left = 8 + Math.floor(rnd() * 17); }
    left -= 1;
    // 最初の値段からかけ離れたら流れを戻す（0円に張り付いたり、桁が増えすぎたりしないように）
    let dd = d;
    if (x < co.p0 * 0.4) dd = Math.abs(d) + co.swing * 0.5;
    else if (x > co.p0 * 2.6) dd = -Math.abs(d) - co.swing * 0.5;
    x *= 1 + dd + co.vol * (rnd() + rnd() + rnd() - 1.5);
    if (rnd() < co.jump) x *= rnd() < 0.5 ? 1 - (0.12 + rnd() * 0.18) : 1 + (0.12 + rnd() * 0.18);
    if (x < 1) x = 1;
    out.push(Math.max(1, Math.round(x)));
  }
  return out;
}

// 詳細設定「決算」（2026-12-14 の59回目の案。本人が選んだ。鍵 kessan。分かれ目は Claude の判断）:
//   1局の長さで 60秒は1回・90秒は2回・3分は3回。1回ごとに別の会社。時刻は局を回数+1に分けた区切りのあたり（区切りの3分の1の幅でずらす）。
//   決算の 15秒前（LEAD 目盛り）から全員に知らせ、その目盛りから先の値段を 20〜40% 上か下へずらす。向きは跳ぶまで見せない。
//   向きは直前 10秒（20目盛り）の流れと同じ向きが7割（流れが無ければ上向きと見る）。ずらすのは決算の目盛りから先だけなので、直前の値段では売れる。
//   決算は局面の ev（[{ c, k, up, pct }]）に持つ。なしのときは ev を持たず、チャートも今までと同じ。
// 詳細設定「株の数に限り」（同じ回。鍵 limit）: 会社ごとに全員で LIMIT 株まで。だれかが持っている分は買えず、売ると戻る。
//   ホストが並べ替えると最後の1株を2人が買ったうちの片方が弾かれるので、その人の画面では送り直しを待つ手から外す（render の paint の dropDead）。
export const LEAD = 30;
export const LIMIT = 10;
export function makeEvents(seed, nt, px) {
  const rnd = mulberry32((seed * 131 + 4049) >>> 0);
  const n = nt <= 120 ? 1 : nt <= 180 ? 2 : 3;
  const cos = [0, 1, 2];
  for (let i = cos.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cos[i], cos[j]] = [cos[j], cos[i]]; }
  const gap = Math.floor(nt / (n + 1));
  const ev = [];
  for (let i = 0; i < n; i++) {
    let k = gap * (i + 1) + Math.floor((rnd() - 0.5) * (gap / 3));
    k = Math.max(LEAD + 6, Math.min(nt - 10, k));
    const c = cos[i];
    const trend = px[c][k - 1] - px[c][Math.max(0, k - 21)];
    const prefer = trend >= 0;
    const up = rnd() < 0.7 ? prefer : !prefer;
    const pct = 20 + Math.floor(rnd() * 21);
    ev.push({ c, k, up, pct });
  }
  return ev;
}
// 決算を入れた値段の列（元の列は変えない）
export function withEvents(px, ev) {
  const out = px.map((a) => a.slice());
  for (const e of ev) {
    const a = out[e.c];
    // 決算の目盛りの値段を、その前の目盛りの値段から pct% 上か下にし、そのあとの値段も同じ割合で動かす
    //   （2026-12-15 の Codex の点検。前はその目盛りの値段に掛けていて、同じ目盛りのふつうの値飛びと重なると、上げの決算でも値段が下がりえた）
    const to = Math.max(1, Math.round((a[e.k - 1] * (e.up ? 100 + e.pct : 100 - e.pct)) / 100));
    const f = to / a[e.k];
    for (let k = e.k; k < a.length; k++) a[k] = Math.max(1, Math.round(a[k] * f));
  }
  return out;
}
// 会社 c の、全員が持っている株の数
export const heldAll = (s, c) => s.hold.reduce((a, h) => a + h[c], 0);

// 席 p の時価（目盛り k の値段で数える）
export const worthOf = (s, p, k) => s.cash[p] + s.hold[p].reduce((a, h, c) => a + h * s.px[c][Math.min(k, s.nt)], 0);
const clone = (s) => ({ ...s, cash: s.cash.slice(), hold: s.hold.map((h) => h.slice()), cnt: s.cnt.slice(), lastK: s.lastK.slice() });

// ---------- 演出（2026-12-17 の UI・UX の33回目。本人の答え「おすすめ8つを作る」のうち3つ。party-games.md の「株トレーダーの演出」） ----------
// Claude の判断:
//   - 買った値段は平均（買うたびに足し、売っても平均は変えない＝持っている株の平均の値段）。持ち株の下に「売ると ±◯円」（いまの値段で全部売ったときの、買った値段との差）。
//     チャートには自分の色の点線と「買った ◯円」。持っていない会社には出さない。まだ届いていない自分の手も数える（押した瞬間に出るように）。
//   - チャートの横幅は ZOOM_TICKS（30秒ぶん）と「いまの目盛り × 1.25」（右に2割の余白）の大きい方で、局の長さを超えない（縮め始めは 24.5秒。30秒きっかりで切り替えると急に縮むため。
//     2026-12-17 の Codex の点検のあと、この動きのまま party-games.md の文を合わせた）。
//     決算の知らせが出ていれば、その時刻＋3秒までは入れる（縦の点線が右へ外れないように）。3つの会社のチャートは同じ横幅にそろえる。終わったら局の全部。
//   - ふりかえりの線は、全員の「持ち金＋株の時価」を目盛りごとに数え直したもの（局面に足さない。trades と px から作る）。勝った人（同じなら全員）を太く。
export const ZOOM_TICKS = 60;
// 買った値段の平均。list は [買ったか, 値段] の並び（その会社の、自分の売り買いの順）。持っていなければ null
export function costAvg(list) {
  let n = 0, cost = 0;
  for (const [b, px] of list) {
    if (b) { n += 1; cost += px; } else if (n > 0) { cost -= cost / n; n -= 1; }
  }
  return n > 0 ? cost / n : null;
}
// チャートの横幅（目盛りの数）。k = いまの目盛り
export function chartSpan(s, k) {
  if (s.phase === 'end') return s.nt;
  let span = Math.max(ZOOM_TICKS, Math.ceil(k * 1.25));
  for (const e of s.ev ?? []) if (k >= e.k - LEAD) span = Math.max(span, e.k + 6);
  return Math.min(s.nt, span);
}
// 全員の「持ち金＋株の時価」の目盛りごとの並び（長さ nt + 1）
export function worthSeries(s) {
  return Array.from({ length: s.n }, (_, p) => {
    const mine = s.trades.filter((t) => t.p === p);
    let cash = CASH0, j = 0;
    const hold = COMPANIES.map(() => 0);
    const out = [];
    for (let i = 0; i <= s.nt; i++) {
      while (j < mine.length && mine[j].k <= i) {
        const t = mine[j++];
        const px = s.px[t.c][t.k];
        cash += t.b ? -px : px;
        hold[t.c] += t.b ? 1 : -1;
      }
      out.push(cash + hold.reduce((a, h, c) => a + h * s.px[c][i], 0));
    }
    return out;
  });
}

// 画面の時計: 取引が始まったのを見た時刻から数える。読み込み直したときは、局面の中でいちばん新しい売り買いの目盛りから続ける
// （0 から数え直すと、自分の前の手より前の目盛りになって手が弾かれるため）
const clocks = new Map();
const clockKey = (s) => `kabu:${s.seed}:${s.nt}`;
export function elapsed(s) {
  const key = clockKey(s);
  if (!clocks.has(key)) {
    const K = s.trades.reduce((a, t) => Math.max(a, t.k), 0);
    clocks.set(key, performance.now() - K * TICK_MS);
    if (clocks.size > 50) clocks.delete(clocks.keys().next().value);
  }
  return performance.now() - clocks.get(key);
}
// 待っている間（ready）は時計を始めない（始めると、取引の始まりより前から数えてしまう）
export const tickNow = (s) => (s.phase === 'end' ? s.nt : s.phase === 'ready' ? 0 : Math.min(s.nt, Math.max(0, Math.floor(elapsed(s) / TICK_MS))));
const lenText = (r) => TIME_CHOICES.find(([v]) => v === timeOf(r))[1];

const cpuNext = new Map();
let ui = null;

const KABU = {
  id: 'kabu',
  name: '株トレーダー',
  icon: '📈',
  desc: '動き続ける3つの株を、好きなときに1株ずつ売り買い。最後にいちばんお金持ちの人の勝ち',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'time', label: '1局の長さ', desc: '売り買いできる時間', def: 90, choices: TIME_CHOICES },
    { key: 'kessan', label: '決算', desc: '前もって知らせた時刻に、1つの会社の値段が大きく上か下へ跳ぶ（向きは跳ぶまで分からない）', def: false },
    { key: 'limit', label: '株の数に限り', desc: `会社ごとに全員で ${LIMIT}株まで。だれかが持っている分は買えない`, def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { time: 90, ...rules };
    const nt = ticksOf(r);
    const px = COMPANIES.map((_, c) => makeChart(seed, c, nt));
    const s = {
      n, seed, rules: r, nt, px, phase: 'ready',
      cash: Array(n).fill(CASH0), hold: Array.from({ length: n }, () => COMPANIES.map(() => 0)), cnt: Array(n).fill(0), lastK: Array(n).fill(0), trades: [], step: 0,
    };
    if (r.kessan) {
      s.ev = makeEvents(seed, nt, px);
      s.px = withEvents(px, s.ev);
    }
    return s;
  },

  turn() { return null; },
  canAct(s) { return s.phase === 'open'; },
  result(s) {
    if (s.phase !== 'end') return null;
    const scores = Array.from({ length: s.n }, (_, p) => worthOf(s, p, s.nt));
    return { winners: leaders(scores), scores };
  },
  sound(a, b, m) { return m.p === -1 && m.t === 'go' ? 'question' : null; }, // 自分の売り買いの音は押したときに鳴らしている。ほかの人の売り買いは鳴らさない（数が多く、うるさいため）
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) { return s.phase === 'ready' ? 'まもなく取引が始まります…' : '取引中'; },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'go' } };
    // 締め切りまでは画面の時計（elapsed）の残り。読み込み直したホストで、画面の残りと締め切りが別々に進まないように（2026-12-15 の Codex の点検。前は読み込み直すと1局の長さを丸ごと待った）
    if (s.phase === 'open') return { key: 'open', ms: Math.max(0, Math.round(s.nt * TICK_MS - elapsed(s))) + GRACE_MS, move: { t: 'close' } };
    return null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t === 'go' && s0.phase === 'ready') return { ...s0, phase: 'open', step: s0.step + 1 };
      if (m.t === 'close' && s0.phase === 'open') return { ...s0, phase: 'end', step: s0.step + 1 };
      return null;
    }
    const { p, c, k } = m;
    if ((m.t !== 'buy' && m.t !== 'sell') || s0.phase !== 'open' || !Number.isInteger(p) || p < 0 || p >= s0.n) return null;
    if (!Number.isInteger(c) || c < 0 || c >= COMPANIES.length || !Number.isInteger(k) || k < s0.lastK[p] || k >= s0.nt || m.n !== s0.cnt[p]) return null;
    const price = s0.px[c][k];
    if (m.t === 'buy' ? s0.cash[p] < price : s0.hold[p][c] < 1) return null;
    if (m.t === 'buy' && s0.rules.limit && heldAll(s0, c) >= LIMIT) return null;
    const s = clone(s0);
    s.step += 1;
    s.cash[p] += m.t === 'buy' ? -price : price;
    s.hold[p][c] += m.t === 'buy' ? 1 : -1;
    s.cnt[p] += 1;
    s.lastK[p] = k;
    s.trades = [...s0.trades, { p, c, k, b: m.t === 'buy' ? 1 : 0 }];
    return s;
  },

  cpuDelay(s) { return s.phase === 'open' ? 150 : 500; },
  cpu(s, p, rules, took) {
    if (s.phase !== 'open') return null;
    const k = tickNow(s);
    if (k >= s.nt) return null;
    const key = `${s.seed}:${s.nt}:${p}`;
    let plan = cpuNext.get(key);
    if (!plan || plan.took !== took) { // 途中から代わったら、代わるたびに今の目盛りから数える（始めから数えると予定が過ぎていて、代わった瞬間に売り買いした）
      const from = took === undefined ? 0 : Math.max(0, Math.floor((elapsed(s) - (performance.now() - took)) / TICK_MS));
      plan = { took, next: from + 2 + Math.floor(Math.random() * 4) };
      cpuNext.set(key, plan);
      if (cpuNext.size > 200) cpuNext.delete(cpuNext.keys().next().value);
    }
    if (k < plan.next || k < s.lastK[p]) return null;
    plan.next = k + 2 + Math.floor(Math.random() * 5);
    // 決算の知らせが出ている会社の株を持っていれば、3回に1回はそれを売る（決算を怖がる。向きは CPU にも分からない形にする）
    const near = (s.ev ?? []).find((e) => k >= e.k - LEAD && k < e.k && s.hold[p][e.c] > 0);
    const c = near && Math.random() < 0.34 ? near.c : Math.floor(Math.random() * COMPANIES.length);
    const price = s.px[c][k];
    const canBuy = s.cash[p] >= price && !(s.rules.limit && heldAll(s, c) >= LIMIT);
    const canSell = s.hold[p][c] > 0;
    let t = null;
    if (near && c === near.c) t = 'sell';
    else if (Math.random() < 0.25) t = Math.random() < 0.5 ? 'buy' : 'sell';
    else {
      const up = price - s.px[c][Math.max(0, k - 4)];
      t = up > 0 ? 'buy' : up < 0 ? 'sell' : null;
    }
    if ((t === 'buy' && !canBuy) || (t === 'sell' && !canSell)) t = null;
    return t ? { t, c, k, n: s.cnt[p] } : null;
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching && o.me < s.n ? o.me : null;
    const mount = `${s.seed}:${s.nt}:${s.phase}:${me}`;
    if (ui?.mount === mount && ui.root === root && root.isConnected && root.contains(ui.box)) {
      ui.s = s;
      ui.o = o;
      // 空いた席にほかの人が入ったら、札の名前も替える（2026-12-15 の Codex の点検）
      ui.nameEls?.forEach((el, p) => { const t = p === me ? 'あなた' : o.names[p]; if (el.textContent !== t) el.textContent = t; });
      ui.chipEls?.forEach((el, p) => setAway(el, o, p));
      return;
    }
    const keep = ui?.seed === s.seed && ui?.nt === s.nt ? ui : null; // 同じ対局なら、送り直しを待っている手と、印の出た時刻を引き継ぐ
    ui = { mount, root, s, o, seed: s.seed, nt: s.nt, pending: keep?.pending ?? [], sentAt: keep?.sentAt ?? 0, seenAt: keep?.seenAt ?? new Map(), panels: [] };
    if (!keep) s.trades.forEach((_, i) => ui.seenAt.set(i, 0)); // 読み込み直す前の売り買いには名前の吹き出しを出さない
    root.innerHTML = '';
    root.className = 'board kbu';
    const box = document.createElement('div');
    box.className = 'kbu-box';
    ui.box = box;
    root.append(box);

    const chips = document.createElement('div');
    chips.className = 'cc-opps cc-steady';
    const chipEls = Array.from({ length: s.n }, (_, p) => {
      const chip = document.createElement('div');
      chip.className = 'cc-opp' + (p === me ? ' me' : '');
      chip.style.setProperty('--seat', SEAT_COLORS[p % SEAT_COLORS.length]);
      const name = document.createElement('div');
      name.className = 'cc-opp-name kbu-name';
      name.textContent = p === me ? 'あなた' : o.names[p];
      (ui.nameEls ??= []).push(name);
      const val = document.createElement('div');
      val.className = 'pt-score';
      const ex = document.createElement('div');
      ex.className = 'pt-extra';
      chip.append(name, val, ex);
      setAway(chip, o, p);
      (ui.chipEls ??= []).push(chip);
      chips.append(chip);
      return { chip, val, ex, was: '' };
    });
    box.append(chips);

    if (s.phase === 'ready') {
      const head = document.createElement('p');
      head.className = 'cp-head';
      head.textContent = `よーい… 持ち金 ${CASH0}円で、安く買って高く売ろう（${lenText(s.rules)}）`;
      box.append(head);
    }

    // 残り時間と自分の持ち金
    const top = document.createElement('div');
    top.className = 'kbu-top';
    const cashEl = document.createElement('div');
    cashEl.className = 'kbu-cash';
    const leftEl = document.createElement('div');
    leftEl.className = 'kbu-left';
    top.append(cashEl, leftEl);
    const bar = document.createElement('div');
    bar.className = 'pt-timebar';
    const fill = document.createElement('div');
    bar.append(fill);
    if (s.phase !== 'ready') box.append(top, bar);

    const open = s.phase === 'open';
    for (let c = 0; c < COMPANIES.length; c++) {
      const co = COMPANIES[c];
      const panel = document.createElement('div');
      panel.className = 'kbu-co';
      const head = document.createElement('div');
      head.className = 'kbu-co-head';
      const nm = document.createElement('span');
      nm.className = 'kbu-co-name';
      nm.textContent = `${co.icon} ${co.name}`;
      const price = document.createElement('span');
      price.className = 'kbu-price';
      const diff = document.createElement('span');
      diff.className = 'kbu-diff';
      const evEl = document.createElement('span');
      evEl.className = 'kbu-ev';
      head.append(nm, price, diff, evEl);
      // チャートの右に、持ち株と「買う」「売る」を縦に並べる（3つの会社が狭い画面でもなるべく1画面に入るように）
      const body = document.createElement('div');
      body.className = 'kbu-co-body';
      const cv = document.createElement('canvas');
      cv.className = 'kbu-chart';
      const row = document.createElement('div');
      row.className = 'kbu-side';
      const held = document.createElement('span');
      held.className = 'kbu-held';
      row.append(held);
      const gain = document.createElement('span');
      gain.className = 'kbu-gain';
      if (me !== null) row.append(gain);
      body.append(cv, row);
      let buy = null, sell = null;
      if (me !== null && s.phase !== 'end') {
        sell = document.createElement('button');
        sell.type = 'button';
        sell.className = 'btn secondary kbu-sell';
        sell.textContent = '売る';
        buy = document.createElement('button');
        buy.type = 'button';
        buy.className = 'btn primary kbu-buy';
        buy.textContent = '買う';
        const press = (t) => (e) => {
          e?.preventDefault?.();
          const cur = ui.s;
          if (cur.phase !== 'open' || !ui.o.canMove) return;
          const k = Math.max(tickNow(cur), cur.lastK[me]);
          if (k >= cur.nt) return;
          const mine = myView(cur, me);
          const n = mine.cnt;
          if (k < mine.lastK) return;
          const px = cur.px[c][k];
          if (t === 'buy' ? mine.cash < px : mine.hold[c] < 1) return;
          if (t === 'buy' && cur.rules.limit && leftOf(cur, c, me, mine) < 1) return;
          // 押す速さは直近1秒に6回まで（手は確実に届く送り方 qos 1 で送るので、連打すると中継サーバーの1秒10通を超えて捨てられる。
          //   CLAUDE.md の中継サーバーの項。2026-12-15 の Codex の点検のあと本人が推奨を承認）
          const t0 = performance.now();
          ui.pressAt = (ui.pressAt ?? []).filter((x) => t0 - x < 1000);
          if (ui.pressAt.length >= PRESS_MAX) return;
          ui.pressAt.push(t0);
          const m = { t, c, k, n };
          ui.pending.push(m);
          ui.sentAt = performance.now();
          sentAtOf.set(m, ui.sentAt);
          play('chip');
          ui.o.onMove(m);
          paint(true);
        };
        buy.onpointerdown = press('buy');
        buy.onclick = (e) => { if (e.detail === 0) press('buy')(e); };
        sell.onpointerdown = press('sell');
        sell.onclick = (e) => { if (e.detail === 0) press('sell')(e); };
        row.append(buy, sell);
      }
      panel.append(head, body);
      box.append(panel);
      ui.panels.push({ c, price, diff, evEl, cv, held, gain, buy, sell, was: '' });
    }

    const note = document.createElement('p');
    note.className = 'cc-log kbu-note';
    box.append(note);
    if (s.phase === 'end') box.append(this.review(s, me, o));

    // 描く。force = 目盛りが変わっていなくても描く
    let lastKey = '';
    const paint = (force) => {
      const cur = ui.s;
      const k = tickNow(cur);
      const now = performance.now();
      // 新しく局面に入った売り買いに、見えた時刻を付ける（名前の吹き出しを出す長さに使う）
      for (let i = 0; i < cur.trades.length; i++) if (!ui.seenAt.has(i)) ui.seenAt.set(i, cur.phase === 'end' ? 0 : now);
      // 送り直し（上の「壊しやすい所」）
      if (me !== null) {
        // 自分の一覧には送った時に手が入るので、局面に入った手も KEEP_MS のあいだは覚えておき、ホストの一覧に合わせて消えたら送り直す
        //   （2026-12-15 の Codex の点検。前は局面に入った時点で覚えを捨てていて、ホストに届かなかった手を送り直せなかった）
        const held = ui.pending.filter((m) => m.n < cur.cnt[me] && now - (sentAtOf.get(m) ?? 0) < KEEP_MS);
        // dropDead: 局面に当てると弾かれる手（株の数に限りで、最後の1株をほかの人に先に取られた など）から後ろは送り直さない
        let t = cur;
        const live = [];
        for (const m of ui.pending.filter((x) => x.n >= cur.cnt[me])) {
          const nx = KABU.apply(t, { ...m, p: me });
          if (!nx) break;
          live.push(m);
          t = nx;
        }
        ui.pending = [...held, ...live];
        if (live.length && cur.phase === 'open' && now - ui.sentAt > 700) {
          ui.sentAt = now;
          for (const m of live.slice(0, PRESS_MAX)) ui.o.onMove(m); // 送り直しも1回に6通まで（残りは次の回。ホストは n の順に受け付けるので前から送る）
        }
      }
      const mine = me !== null ? myView(cur, me) : null;
      const fresh = cur.trades.some((_, i) => now - ui.seenAt.get(i) < 2000);
      const key = `${k}|${cur.trades.length}|${ui.pending.length}|${cur.phase}`;
      if (!force && key === lastKey && !fresh) return;
      lastKey = key;
      const left = Math.max(0, cur.nt - k);
      fill.style.width = ((left / cur.nt) * 100).toFixed(1) + '%';
      bar.classList.toggle('low', left / cur.nt < 0.3);
      leftEl.textContent = cur.phase === 'end' ? 'おしまい' : left > 0 ? `残り ${Math.ceil((left * TICK_MS) / 1000)}秒` : 'しめきり';
      cashEl.innerHTML = mine ? `💴 持ち金 <b>${mine.cash}</b>円` : '👀 観戦中';
      // 名前の札: いまの時価と、最初からの増え減り
      chipEls.forEach((e, p) => {
        const w = p === me && mine ? mine.cash + mine.hold.reduce((a, h, c) => a + h * cur.px[c][k], 0) : worthOf(cur, p, k);
        const d = w - CASH0;
        const txt = `${w}|${d}`;
        if (txt === e.was) return;
        e.was = txt;
        e.val.innerHTML = `${w}<small>円</small>`;
        e.ex.innerHTML = d === 0 ? '±0' : `<span class="${d > 0 ? 'kbu-up' : 'kbu-down'}">${d > 0 ? '+' : ''}${d}</span>`;
      });
      for (const pn of ui.panels) {
        const now0 = cur.px[pn.c][k];
        // 値段の色は最初の値段との上下（チャートの線の色と同じ。直前の目盛りとの上下にすると、目盛りごとに色が替わって落ち着かない）
        const d0 = now0 - cur.px[pn.c][0];
        pn.price.textContent = `${now0}円`;
        pn.price.classList.toggle('up', d0 > 0);
        pn.price.classList.toggle('down', d0 < 0);
        pn.diff.textContent = d0 === 0 ? '±0' : `${d0 > 0 ? '▲' : '▼'}${Math.abs(d0)}`;
        pn.diff.className = 'kbu-diff' + (d0 > 0 ? ' kbu-up' : d0 < 0 ? ' kbu-down' : '');
        const room = cur.rules.limit ? leftOf(cur, pn.c, me, mine) : null;
        const leftTxt = room === null ? '' : `<span class="kbu-left-n${room < 1 ? ' none' : ''}">残り ${room}株</span>`;
        if (mine) pn.held.innerHTML = `持ち株 <b>${mine.hold[pn.c]}</b>${leftTxt}`;
        else pn.held.innerHTML = leftTxt;
        // 買った値段と「売ると ±◯円」（演出の節）
        const avg = mine && mine.hold[pn.c] > 0 ? myAvg(cur, me, pn.c) : null;
        if (mine) {
          const g = avg === null ? null : Math.round((now0 - avg) * mine.hold[pn.c]);
          const gt = g === null ? '' : `売ると <b>${g > 0 ? '+' : g < 0 ? '−' : '±'}${Math.abs(g)}円</b>`;
          if (pn.gain.innerHTML !== gt) pn.gain.innerHTML = gt;
          pn.gain.className = 'kbu-gain' + (g > 0 ? ' up' : g < 0 ? ' down' : '');
        }
        // 決算の知らせ（知らせてから跳ぶまで: 残り秒・跳んでから4秒: 向きと幅・そのあと: 小さく残す）
        const ev = (cur.ev ?? []).find((e) => e.c === pn.c && k >= e.k - LEAD);
        const evTxt = !ev ? '' : k < ev.k ? `📣 決算まで ${Math.ceil(((ev.k - k) * TICK_MS) / 1000)}秒` : `${k < ev.k + 8 ? '💥' : '決算'} ${ev.up ? '+' : '−'}${ev.pct}%`;
        if (pn.evEl.textContent !== evTxt) {
          pn.evEl.textContent = evTxt;
          pn.evEl.className = 'kbu-ev' + (!ev ? '' : k < ev.k ? ' soon' : k < ev.k + 8 ? (ev.up ? ' jump kbu-up' : ' jump kbu-down') : ev.up ? ' kbu-up' : ' kbu-down');
          if (ev && cur.phase === 'open' && k === ev.k) play('boom');
          else if (ev && cur.phase === 'open' && k === ev.k - LEAD) play('call');
        }
        if (pn.buy) {
          const can = cur.phase === 'open' && ui.o.canMove && k < cur.nt;
          pn.buy.disabled = !can || mine.cash < now0 || room === 0;
          pn.sell.disabled = !can || mine.hold[pn.c] < 1;
        }
        drawChart(pn.cv, cur, pn.c, k, me, ui.o.names, ui.seenAt, ui.pending, now, avg);
      }
      // いちばん新しい売り買いの一言
      const last = cur.trades[cur.trades.length - 1];
      const soon = cur.phase === 'open' ? (cur.ev ?? []).find((e) => k >= e.k - LEAD && k < e.k) : null;
      if (soon) {
        note.textContent = `📣 あと${Math.ceil(((soon.k - k) * TICK_MS) / 1000)}秒で ${COMPANIES[soon.c].icon} ${COMPANIES[soon.c].name}の決算！ 値段が大きく上か下へ跳びます`;
        note.classList.add('kbu-note-ev');
      } else if (cur.phase === 'open') {
        note.classList.remove('kbu-note-ev');
        note.textContent = last && now - ui.seenAt.get(cur.trades.length - 1) < 3000
          ? `${last.p === me ? 'あなた' : ui.o.names[last.p]}が ${COMPANIES[last.c].icon} を${last.b ? '買った' : '売った'}（${cur.px[last.c][last.k]}円）`
          : me !== null ? '安く買って、高く売ろう（1回押すと1株）' : '観戦中';
      } else if (cur.phase === 'end') {
        note.classList.remove('kbu-note-ev');
        note.textContent = '';
      }
    };
    ui.paint = paint;
    const loop = () => {
      if (!box.isConnected || ui?.box !== box) return;
      paint(false);
      if (ui.s.phase !== 'end') requestAnimationFrame(loop);
    };
    paint(true);
    requestAnimationFrame(loop);
    // 画面の幅が変わったらチャートを描き直す
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { if (ui?.box === box) paint(true); }).observe(box);
  },

  review(s, me, o) {
    const box = document.createElement('details');
    box.className = 'kj-review mk-review';
    box.open = true;
    const sum = document.createElement('summary');
    sum.textContent = '📝 ふりかえり';
    const list = document.createElement('ol');
    const order = [...Array(s.n).keys()].sort((a, b) => worthOf(s, b, s.nt) - worthOf(s, a, s.nt));
    for (const p of order) {
      const w = worthOf(s, p, s.nt);
      const d = w - CASH0;
      const n = s.trades.filter((t) => t.p === p).length;
      const li = document.createElement('li');
      const nm = document.createElement('span');
      nm.className = 'mk-rv-who';
      nm.textContent = p === me ? 'あなた' : o.names[p];
      li.innerHTML = `<span class="mk-rv-n" style="color:${SEAT_COLORS[p % SEAT_COLORS.length]}">●</span>`;
      li.append(nm);
      li.insertAdjacentHTML('beforeend', `<span>${w}円</span><span class="${d > 0 ? 'kbu-up' : d < 0 ? 'kbu-down' : ''}">${d > 0 ? '+' : ''}${d}</span><span>売り買い ${n}回</span>`);
      list.append(li);
    }
    // 全員の「持ち金＋株の時価」の移り変わりの線（演出の節）
    const wcv = document.createElement('canvas');
    wcv.className = 'kbu-worth';
    wcv.setAttribute('aria-label', '持ち金と株の時価の移り変わり');
    const lines = worthSeries(s);
    const names = Array.from({ length: s.n }, (_, p) => (p === me ? 'あなた' : o.names[p]));
    const drawW = () => { if (wcv.isConnected) drawWorth(wcv, s, lines, names); };
    requestAnimationFrame(drawW);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(drawW).observe(wcv);
    box.append(sum, wcv, list);
    if (s.ev?.length) {
      const evs = document.createElement('p');
      evs.className = 'kbu-review-ev';
      evs.textContent = '決算: ' + s.ev.map((e) => `${COMPANIES[e.c].icon} ${e.up ? '+' : '−'}${e.pct}%（${Math.round((e.k * TICK_MS) / 1000)}秒）`).join('・');
      box.append(evs);
    }
    return box;
  },
};
export default KABU;

// 株の数に限り: 会社 c の、まだ買える株の数（自分の画面では、まだ届いていない自分の手も数える）
function leftOf(s, c, me, mine) {
  const mineNow = me !== null && mine ? mine.hold[c] : 0;
  const others = heldAll(s, c) - (me !== null ? s.hold[me][c] : 0);
  return Math.max(0, LIMIT - others - mineNow);
}

// ふりかえりの線を描く（左に目盛りの点線、右に名前と金額。勝った人を太く）
function drawWorth(cv, s, lines, names) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(160, Math.round(cv.clientWidth * dpr));
  const H = Math.max(80, Math.round(cv.clientHeight * dpr));
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, W, H);
  const ink = getComputedStyle(cv).color;
  const bg = getComputedStyle(cv.closest('.kj-review') ?? cv).backgroundColor;
  let lo = CASH0, hi = CASH0;
  for (const l of lines) for (const v of l) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const pad = Math.max(10, (hi - lo) * 0.08);
  lo -= pad;
  hi += pad;
  g.font = `bold ${11 * dpr}px sans-serif`;
  const finals = lines.map((l) => l[s.nt]);
  const labels = finals.map((v, p) => `${names[p]} ${v}`);
  const padR = Math.min(W * 0.42, Math.max(...labels.map((t) => g.measureText(t).width)) + 26 * dpr); // 26: 👑 と余白
  const padL = 4 * dpr, padT = 8 * dpr, padB = 14 * dpr;
  const X = (i) => padL + ((W - padL - padR - 6 * dpr) * i) / s.nt;
  const Y = (v) => padT + (H - padT - padB) * (1 - (v - lo) / (hi - lo));
  // 最初の持ち金の点線
  g.strokeStyle = ink;
  g.globalAlpha = 0.3;
  g.setLineDash([4 * dpr, 4 * dpr]);
  g.lineWidth = 1 * dpr;
  g.beginPath();
  g.moveTo(padL, Y(CASH0));
  g.lineTo(X(s.nt), Y(CASH0));
  g.stroke();
  g.globalAlpha = 1;
  // 決算の時刻
  g.textBaseline = 'bottom';
  for (const e of s.ev ?? []) {
    g.strokeStyle = '#e0a020';
    g.setLineDash([3 * dpr, 3 * dpr]);
    g.lineWidth = 1.5 * dpr;
    g.beginPath();
    g.moveTo(X(e.k), padT);
    g.lineTo(X(e.k), H - padB);
    g.stroke();
    g.fillStyle = '#c88a10';
    g.font = `bold ${10 * dpr}px sans-serif`;
    const t = `決算 ${COMPANIES[e.c].icon}${e.up ? '+' : '−'}${e.pct}%`;
    g.fillText(t, Math.min(X(e.k) + 2 * dpr, X(s.nt) - g.measureText(t).width), H);
  }
  g.setLineDash([]);
  // 線（勝った人を最後に太く）
  const won = new Set(leaders(finals));
  const order = [...lines.keys()].sort((a, b) => won.has(a) - won.has(b));
  g.lineJoin = 'round';
  for (const p of order) {
    g.strokeStyle = SEAT_COLORS[p % SEAT_COLORS.length];
    g.lineWidth = (won.has(p) ? 3.5 : 1.8) * dpr;
    g.globalAlpha = won.has(p) ? 1 : 0.8;
    g.beginPath();
    lines[p].forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))));
    g.stroke();
  }
  g.globalAlpha = 1;
  // 右の名前（重ならないように下へずらし、はみ出したら上へ戻す）
  const lh = 13 * dpr;
  const ys = finals.map((v, p) => ({ p, y: Y(v) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ys.length; i++) ys[i].y = Math.max(ys[i].y, ys[i - 1].y + lh);
  const over = ys.length ? ys[ys.length - 1].y - (H - 2 * dpr) : 0;
  if (over > 0) for (const it of ys) it.y = Math.max(lh / 2, it.y - over);
  g.font = `bold ${11 * dpr}px sans-serif`;
  g.textBaseline = 'middle';
  for (const { p, y } of ys) {
    const t = (won.has(p) ? '👑' : '') + labels[p];
    g.lineWidth = 3 * dpr;
    g.strokeStyle = bg;
    g.strokeText(t, W - padR, y);
    g.fillStyle = SEAT_COLORS[p % SEAT_COLORS.length];
    g.fillText(t, W - padR, y);
  }
}

// 自分の、会社 c の買った値段の平均（局面に、まだ届いていない自分の手を足したもの。演出の節の costAvg）
function myAvg(s, me, c) {
  const list = s.trades.filter((t) => t.p === me && t.c === c).map((t) => [t.b === 1, s.px[c][t.k]]);
  let n = s.cnt[me];
  for (const m of ui?.pending ?? []) {
    if (m.n !== n) continue;
    n += 1;
    if (m.c === c) list.push([m.t === 'buy', s.px[c][m.k]]);
  }
  return costAvg(list);
}

// 自分の画面での持ち金と持ち株（局面に、まだ届いていない自分の手を足したもの）
function myView(s, me) {
  const v = { cash: s.cash[me], hold: s.hold[me].slice(), cnt: s.cnt[me], lastK: s.lastK[me] };
  for (const m of ui?.pending ?? []) {
    if (m.n !== v.cnt) continue;
    const px = s.px[m.c][m.k];
    if (m.t === 'buy') { v.cash -= px; v.hold[m.c] += 1; } else { v.cash += px; v.hold[m.c] -= 1; }
    v.cnt += 1;
    v.lastK = m.k;
  }
  return v;
}

// チャートを描く。横はその局の全部の目盛り、縦はここまでの値段の幅
function drawChart(cv, s, c, k, me, names, seenAt, pending, now, avg = null) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.max(100, Math.round(cv.clientWidth * dpr));
  const H = Math.max(60, Math.round(cv.clientHeight * dpr));
  if (cv.width !== W) cv.width = W;
  if (cv.height !== H) cv.height = H;
  const g = cv.getContext('2d');
  g.clearRect(0, 0, W, H);
  const px = s.px[c];
  const upto = Math.min(k, s.nt);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= upto; i++) { lo = Math.min(lo, px[i]); hi = Math.max(hi, px[i]); }
  const pad = Math.max(4, (hi - lo) * 0.15);
  lo = Math.max(0, lo - pad);
  hi += pad;
  const padL = 4 * dpr, padR = 4 * dpr, padT = 14 * dpr, padB = 6 * dpr;
  const span = chartSpan(s, upto); // 横幅（演出の節）
  const X = (i) => padL + ((W - padL - padR) * i) / span;
  const Y = (v) => padT + (H - padT - padB) * (1 - (v - lo) / (hi - lo));
  const ink = getComputedStyle(cv).color;
  // 最初の値段の点線
  g.strokeStyle = ink;
  g.globalAlpha = 0.3;
  g.setLineDash([4 * dpr, 4 * dpr]);
  g.lineWidth = 1 * dpr;
  g.beginPath();
  g.moveTo(padL, Y(px[0]));
  g.lineTo(W - padR, Y(px[0]));
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = 1;
  // 知らせの出た決算の時刻に縦の点線と「決算」（跳んだあとも残す）
  for (const e of s.ev ?? []) {
    if (e.c !== c || k < e.k - LEAD) continue;
    g.strokeStyle = '#e0a020';
    g.globalAlpha = 0.9;
    g.setLineDash([3 * dpr, 3 * dpr]);
    g.lineWidth = 1.5 * dpr;
    g.beginPath();
    g.moveTo(X(e.k), padT - 2 * dpr);
    g.lineTo(X(e.k), H - padB);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#e0a020';
    g.font = `bold ${10 * dpr}px sans-serif`;
    g.textBaseline = 'top';
    const tw = g.measureText('決算').width;
    g.fillText('決算', Math.min(W - padR - tw, X(e.k) + 2 * dpr), 1 * dpr);
    g.globalAlpha = 1;
  }
  // 買った値段の点線と「買った ◯円」（自分の色。演出の節）
  if (avg !== null && me !== null) {
    const col = SEAT_COLORS[me % SEAT_COLORS.length];
    const y = Y(avg);
    g.strokeStyle = col;
    g.globalAlpha = 0.95;
    g.setLineDash([5 * dpr, 4 * dpr]);
    g.lineWidth = 1.6 * dpr;
    g.beginPath();
    g.moveTo(padL, y);
    g.lineTo(W - padR, y);
    g.stroke();
    g.setLineDash([]);
    g.globalAlpha = 1;
    const label = `買った ${Math.round(avg)}円`;
    g.font = `bold ${10 * dpr}px sans-serif`;
    const tw = g.measureText(label).width + 8 * dpr, th = 14 * dpr;
    const ly = y - th - 2 * dpr < 0 ? y + 2 * dpr : y - th - 2 * dpr;
    g.fillStyle = col;
    g.beginPath();
    g.roundRect(W - padR - tw, ly, tw, th, 4 * dpr);
    g.fill();
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.fillText(label, W - padR - tw + 4 * dpr, ly + th / 2 + 0.5 * dpr);
  }
  // 値段の線（最初の値段より上は緑、下は赤）
  g.lineWidth = 2 * dpr;
  g.lineJoin = 'round';
  for (let i = 1; i <= upto; i++) {
    g.strokeStyle = (px[i] + px[i - 1]) / 2 >= px[0] ? '#2e9a52' : '#d24a3c';
    g.beginPath();
    g.moveTo(X(i - 1), Y(px[i - 1]));
    g.lineTo(X(i), Y(px[i]));
    g.stroke();
  }
  // いまの点
  g.fillStyle = ink;
  g.beginPath();
  g.arc(X(upto), Y(px[upto]), 3 * dpr, 0, Math.PI * 2);
  g.fill();
  // 売り買いの印（▲ 買う・▼ 売る。その人の色）と、出たばかりの印の名前
  const marks = s.trades.map((t, i) => ({ ...t, at: seenAt.get(i) ?? 0 }));
  if (me !== null) for (const m of pending) if (m.n >= s.cnt[me]) marks.push({ p: me, c: m.c, k: m.k, b: m.t === 'buy' ? 1 : 0, at: now });
  const r = 5 * dpr;
  const boxes = [];
  const bg = getComputedStyle(cv.closest('.kbu-co') ?? cv).backgroundColor; // 名前の縁取りは札の地の色（暗い色の組でも字が読めるように）
  g.font = `bold ${11 * dpr}px sans-serif`;
  g.textBaseline = 'bottom';
  for (const t of marks) {
    if (t.c !== c || t.k > upto) continue;
    const x = X(t.k), y = Y(px[t.k]);
    g.fillStyle = SEAT_COLORS[t.p % SEAT_COLORS.length];
    g.strokeStyle = bg;
    g.lineWidth = 1.2 * dpr;
    g.beginPath();
    if (t.b) { g.moveTo(x, y + 2 * dpr); g.lineTo(x - r, y + 2 * dpr + r * 1.6); g.lineTo(x + r, y + 2 * dpr + r * 1.6); }
    else { g.moveTo(x, y - 2 * dpr); g.lineTo(x - r, y - 2 * dpr - r * 1.6); g.lineTo(x + r, y - 2 * dpr - r * 1.6); }
    g.closePath();
    g.fill();
    g.stroke();
    const age = now - t.at;
    if (t.at && age < 2000) {
      g.globalAlpha = age < 1500 ? 1 : (2000 - age) / 500;
      const label = `${t.p === me ? 'あなた' : names[t.p]} ${t.b ? '買' : '売'}`;
      const tw = g.measureText(label).width;
      const lx = Math.min(Math.max(padL, x - tw / 2), W - padR - tw);
      let ly = t.b ? Math.min(H - 1, y + 2 * dpr + r * 1.6 + 13 * dpr) : Math.max(12 * dpr, y - 2 * dpr - r * 1.6 - 2 * dpr);
      // 前に描いた名前と重なるなら、上か下へずらす（同じころに何人も売り買いしたとき）
      const lh = 12 * dpr;
      for (let i = 0; i < 4 && boxes.some((b) => lx < b.x + b.w && b.x < lx + tw && ly - lh < b.y && b.y - lh < ly); i++) ly = Math.min(H - 1, Math.max(lh, ly + (t.b ? lh : -lh)));
      boxes.push({ x: lx, y: ly, w: tw });
      g.lineWidth = 3 * dpr;
      g.strokeStyle = bg;
      g.strokeText(label, lx, ly);
      g.fillText(label, lx, ly);
      g.globalAlpha = 1;
    }
  }
}
