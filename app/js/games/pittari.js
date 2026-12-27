// ぴったりストップ。決められた秒数（5〜15秒）ちょうどで「ストップ」を押し、近い人ほど高い点。5回（詳細設定「回数」で10回も）。
// 時計は最初の3秒だけ見えて、あとは消える（詳細設定「時計の見える時間」で 0秒・5秒にもできる。2026-10-06 本人の決定）。毎回、近い順に 3・2・1点（同じずれは同じ点。押さなかった人は0点）。
// ピタリ賞（2026-10-30 本人の決定）: 画面の数字が「±0.00」になるずれ（PITA_MS ＝ 0.005秒より小さい）で止めたら、その回の点に +5点。
// 時間は各自の端末で「画面に出てから押すまで」を測る（party.js の since）ので、通信の遅れで不利にならない。
//
// 進行（ホストが時間を計って p = -1 の手を足す）: ready → next → open →（全員押した / 秒数＋5秒）→ close → shown → next …
// 詳細設定「回数」（2026-10-07 本人の決定。最初は5回）: 5・10回。秒数は同じ乱数から続けて作るだけなので、5回のときは前と全く同じ
//   （10回の最初の5回も5回のときと同じ秒数）。回数は targets の長さで見る。
// 手: { p: -1, t: 'next' | 'close' } / { p, t: 'stop', q: 何回目, ms }（1回に1人1度だけ。2回目は反則）

import { mulberry32 } from './util.js';
import { since, leaders, winnersText, scoreChips, cpuFrom } from './party.js';

const ROUNDS = [[5, '5回'], [10, '10回']]; // 回数（詳細設定）
const roundsOf = (r) => (ROUNDS.some(([v]) => v === r.rounds) ? r.rounds : 5);
const READY_MS = 3000;
const SHOWN_MS = 4500;
const GRACE_MS = 1500;
// 時計が見えている秒数（詳細設定）。2026-11-03 本人の依頼で「見えない」をやめ、いちばん短いのを1秒にした（前に「見えない」を選んでいた部屋は1秒）
const PEEK_CHOICES = [[1, '1秒'], [3, '3秒'], [5, '5秒']];
const peekMs = (s) => (s.rules.peek === 0 ? 1 : PEEK_CHOICES.some(([v]) => v === s.rules.peek) ? s.rules.peek : 3) * 1000;
const EXTRA_MS = 5000; // 目標の秒数を過ぎても押せる時間
export const PITA_MS = 5; // ずれがこれより小さければピタリ賞（小数2けたで出すと ±0.00 になる）
export const PITA_PTS = 5;

const qKey = (s, q = s.q) => `pittari:${s.seed}:${q}`;
const limitOf = (s) => s.targets[s.q] * 1000 + EXTRA_MS;
const diffOf = (s, p) => (s.stops[p] === null ? Infinity : Math.abs(s.stops[p] - s.targets[s.q] * 1000));
const clone = (s) => ({ ...s, scores: s.scores.slice(), stops: s.stops.slice() });

// 近い順の点（1位3点・2位2点・3位1点。同じずれは同じ順位）
export function pointsOf(diffs) {
  return diffs.map((d) => (d === Infinity ? 0 : Math.max(0, 3 - diffs.filter((e) => e < d).length)));
}

const sec = (ms) => (ms / 1000).toFixed(2);
const signed = (ms) => (ms >= 0 ? '+' : '−') + sec(Math.abs(ms));

const cpuPlan = new Map();
let ui = null; // { mount, wrap, chips, note, btn }

export default {
  id: 'pittari',
  name: 'ぴったりストップ',
  icon: '⏱️',
  desc: '時計を見ずに、決められた秒数ちょうどでストップ',
  ready: true,
  multi: true,
  realtime: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'fixed', label: 'いつも10秒', desc: '止める秒数を毎回10秒にする（いいえ なら5〜15秒で毎回変わる）', def: false },
    { key: 'rounds', label: '回数', desc: '1回の対局で止める回数', def: 5, choices: ROUNDS },
    { key: 'peek', label: '時計の見える時間', desc: '始めに時計が見えている時間。そのあとは自分の感覚だけで数える', def: 3, choices: PEEK_CHOICES },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { fixed: false, ...rules };
    const rnd = mulberry32(seed);
    const targets = Array.from({ length: roundsOf(r) }, () => (r.fixed ? 10 : 5 + Math.floor(rnd() * 11)));
    return { n, seed, rules: r, targets, q: -1, phase: 'ready', stops: Array(n).fill(null), scores: Array(n).fill(0), last: null, step: 0 };
  },

  turn() { return null; },
  canAct(s, p) { return s.phase === 'open' && s.stops[p] === null; },
  result(s) { return s.phase === 'end' ? { winners: leaders(s.scores), scores: s.scores } : null; },
  sound(a, b, m, me) {
    if (m.p === -1) return m.t === 'next' ? 'question' : (b.last.pts[me] ?? 0) >= 3 ? 'correct' : 'pop';
    return m.p === me ? 'pop' : null;
  },
  resultText(res, me, pn) { return winnersText(res.winners, me, pn); },
  phaseText(s) {
    if (s.phase === 'ready') return 'まもなく始まります…';
    if (s.phase === 'open') return `${s.q + 1}回目 / ${s.targets.length}`;
    return `${s.q + 1}回目の結果`;
  },

  referee(s) {
    if (s.phase === 'ready') return { key: 'ready', ms: READY_MS, move: { t: 'next' } };
    if (s.phase === 'open') {
      if (s.stops.every((v) => v !== null)) return { key: 'all' + s.q, ms: 600, move: { t: 'close' } };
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
        if (s.q + 1 >= s.targets.length) { s.phase = 'end'; return s; }
        s.q += 1;
        s.phase = 'open';
        s.stops = Array(s.n).fill(null);
        return s;
      }
      if (m.t === 'close' && s0.phase === 'open') {
        const s = clone(s0);
        s.step += 1;
        s.phase = 'shown';
        const diffs = s.stops.map((v, p) => diffOf(s, p));
        const pita = diffs.map((d) => d < PITA_MS);
        const pts = pointsOf(diffs).map((v, p) => v + (pita[p] ? PITA_PTS : 0));
        pts.forEach((v, p) => { s.scores[p] += v; });
        s.last = { pts, pita };
        return s;
      }
      return null;
    }
    if (m.t !== 'stop' || s0.phase !== 'open' || m.q !== s0.q || !Number.isInteger(m.p) || m.p < 0 || m.p >= s0.n) return null;
    if (typeof m.ms !== 'number' || !(m.ms > 0) || m.ms > limitOf(s0) + 500 || s0.stops[m.p] !== null) return null;
    const s = clone(s0);
    s.step += 1;
    s.stops[m.p] = Math.round(m.ms);
    return s;
  },

  // CPU: 目標から 0.2〜1秒ずれたところで押す（早いか遅いかは半々）。押す時刻はあらかじめ決めて、その値を送る
  cpuDelay(s) { return s.phase === 'open' ? 100 : 500; },
  cpu(s, p, rules, took, own) {
    if (s.phase !== 'open' || s.stops[p] !== null) return null;
    const key = qKey(s) + ':' + p;
    let plan = cpuPlan.get(key);
    if (!plan) {
      const off = (200 + Math.random() * 800) * (Math.random() < 0.5 ? -1 : 1);
      plan = { at: s.targets[s.q] * 1000 + off };
      cpuPlan.set(key, plan);
      if (cpuPlan.size > 200) cpuPlan.delete(cpuPlan.keys().next().value);
    }
    const from = cpuFrom(qKey(s), took);
    const at = from > plan.at ? from + 300 : plan.at; // 予定を過ぎてから代わったら、代わった所で止める
    const ms = own ? plan.at : at; // 始めから CPU の席（own）は、ホストの読み込み直しで目標から遠くしない（予定の所で止めたことにする）
    if (since(qKey(s)) < at || ms >= limitOf(s)) return null;
    return { t: 'stop', q: s.q, ms: Math.round(ms) };
  },

  render(root, s, o) {
    const me = o.me >= 0 && !o.watching ? o.me : null; // 観戦の人が「見る画面」で選んだ人の席は、自分の席にしない（押せないボタンや入力欄を出さない）
    const shown = s.phase === 'shown' || s.phase === 'end';
    const won = s.phase === 'end' ? leaders(s.scores) : [];
    const extra = (p) => {
      if (s.phase === 'open') return s.stops[p] !== null ? '<span class="pt-ok">ストップ</span>' : '';
      if (!shown || !s.last || s.q < 0) return '';
      if (s.stops[p] === null) return '<span class="pt-ng">―</span>';
      const d = s.stops[p] - s.targets[s.q] * 1000;
      const pt = s.last.pts[p];
      return `<span class="${pt ? 'pt-ok' : 'pt-ng'}">${s.last.pita?.[p] ? '🎯' : ''}${sec(s.stops[p])}秒（${signed(d)}）${pt ? ' +' + pt : ''}</span>`;
    };
    const chips = scoreChips(o, s.scores, { won, extra, steady: true });
    const mount = `${s.seed}:${s.q}:${s.phase}:${me}:${me !== null && s.stops[me] !== null}`;
    if (ui?.mount === mount && root.contains(ui.wrap)) {
      ui.chips.replaceWith(chips);
      ui.chips = chips;
      return;
    }

    root.innerHTML = '';
    root.className = 'board pz';
    const wrap = document.createElement('div');
    wrap.className = 'kj-wrap';
    wrap.append(chips);
    ui = { mount, wrap, chips };
    const card = document.createElement('div');
    card.className = 'kj-card';
    wrap.append(card);
    root.append(wrap);

    if (s.phase === 'ready') {
      const peek = peekMs(s);
      card.innerHTML = `<div class="kj-word small">よーい…</div><div class="kj-sub">全${s.targets.length}回・${peek ? `時計は最初の${peek / 1000}秒だけ見えます` : '時計は見えません'}</div>`;
      return;
    }
    const q = s.q;
    const target = s.targets[q];
    card.innerHTML = `<div class="pz-target"><b>${target}</b>秒で止めて！</div><div class="pz-clock"></div>`;
    const clock = card.querySelector('.pz-clock');
    const note = document.createElement('p');
    note.className = 'cc-log';

    if (s.phase === 'open') {
      const key = qKey(s);
      since(key); // 画面に出た時刻を覚える
      const mine = me !== null ? s.stops[me] : null;
      if (mine !== null) {
        clock.textContent = sec(mine);
        clock.classList.add('done');
        note.textContent = `${sec(mine)}秒でストップ（${signed(mine - target * 1000)}）。ほかの人を待っています`;
      } else {
        const tick = () => {
          if (!clock.isConnected) return;
          const t = since(key);
          if (t < peekMs(s)) {
            clock.textContent = sec(t);
            requestAnimationFrame(tick);
          } else {
            clock.textContent = '?.??';
            clock.classList.add('hidden');
          }
        };
        tick();
        if (me !== null) {
          const btn = document.createElement('button');
          btn.className = 'btn primary pz-stop';
          btn.textContent = 'ストップ';
          const stop = (e) => {
            e.preventDefault();
            const ms = Math.round(since(key));
            if (btn.disabled || ms > limitOf(s)) return;
            btn.disabled = true;
            o.onMove({ t: 'stop', q: s.q, ms });
          };
          btn.onpointerdown = stop;
          btn.onclick = (e) => { if (e.detail === 0) stop(e); }; // キーボードで押したとき
          wrap.append(btn);
          setTimeout(() => {
            if (!btn.isConnected) return;
            btn.disabled = true;
            note.textContent = '時間切れ！';
          }, Math.max(0, limitOf(s) - since(key)));
        } else {
          note.textContent = '観戦中';
        }
      }
    } else {
      clock.textContent = '';
      const pita = s.last?.pita?.map((v, p) => (v ? p : -1)).filter((p) => p >= 0) ?? [];
      if (s.phase === 'shown' && pita.length) {
        note.textContent = `🎯 ピタリ賞！ ${pita.map((p) => (p === me && !o.watching ? 'あなた' : o.names[p])).join('・')}（+${PITA_PTS}点）`;
        note.classList.add('pz-pita');
      } else note.textContent = s.last && s.stops.some((v) => v !== null) ? '' : 'だれも押しませんでした';
    }
    wrap.append(note);
  },
};
