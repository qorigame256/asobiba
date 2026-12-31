// 海賊のたる（「黒ひげ危機一発」風。元の名前は使わない）。たるの穴に順番に剣を刺し、当たりの穴に刺した人の負け。2〜10人・足りない分は CPU。
// 2026-10-29 本人の決定（Claude が出した案から本人が選んだ。分かれ目はすべて Claude の推奨を本人が承認）:
//   - 穴は24個、当たりは1つ。当たりを刺した人の負け。
//   - 詳細設定「刺す本数」: 1本だけ（最初）・1〜3本から選べる（選べると駆け引きが生まれる）。
//   - 詳細設定「勝負の回数」: 1回（最初）・3回勝負（負けた回数の少ない人が上）。
//   - 当たりの場所は全員の端末が知っている（手札と同じ簡易の隠し方）。
// Claude の判断:
//   - 当たりの穴は種と何回目かから決める。2本・3本を刺すときは、選んだ順に刺し、当たりを刺したらそこで止まる。
//   - 3回勝負の次の回は、負けた人から刺す。回の終わりに3秒、当たりを見せる。
//   - CPU は運まかせ（当たりを知っていても避けない）。選べるときは 1本5割・2本3割・3本2割。
// 2026-12-14 の59回目の案「本数を決める」（本人がおすすめの6つを選んだうちの1つ。分かれ目は Claude の判断。party-games.md の「海賊のたる」）:
//   - 詳細設定「刺す本数」の3つ目の値「前の人が決める」（pick: 'decide'）。刺し終えて当たりでなかった人が、次の人の刺す本数を1〜3本から決める（局面の phase 'set'）。
//   - 各回の最初の人は1本。決められた本数ちょうどを刺す（残りの穴がそれより少なければ、残りを全部）。
//   - ありのときだけ局面に need（いまの人が刺す本数）を持つ（ほかの値では局面の形が前と同じ）。
//   - CPU は 3本5割・2本3割・1本2割で決める（運まかせのまま）。
// 手: { p, t: 'stab', holes: [穴の番号…] } / { p, t: 'set', k: 1〜3 }（前の人が決める） / { p: -1, t: 'next' }（ホストの進行。3回勝負の次の回へ）

import { mulberry32, shuffle, finger, tapUp } from './util.js';
import { SEAT_COLORS } from './party.js';

export const HOLES = 24;
const SHOWN_MS = 3000;

export const hitOf = (seed, round) => Math.floor(mulberry32((seed ^ Math.imul(round + 7, 0x85ebca6b)) >>> 0)() * HOLES);
const roundsOf = (s) => (Number(s.rules.rounds) === 3 ? 3 : 1);
const maxPick = (s) => (s.rules.pick === 'choose' || s.rules.pick === 'decide' ? 3 : 1);
const decides = (s) => s.rules.pick === 'decide';
// 前の人が決める: いまの人が刺す本数（残りの穴がそれより少なければ残りの数）
export const needOf = (s) => Math.min(s.need, s.stabbed.filter((v) => v === -1).length);
const clone = (s) => ({ ...s, stabbed: s.stabbed.slice(), losses: s.losses.slice() });

let picked = null; // 選びかけの穴 { key, holes }

// 立体のたる（2026-11-14 本人の依頼「3Dで表現できないか」。形は推奨の「回せる樽」を本人が選んだ）:
//   たるのまわりに穴を COLS 列 × ROWS 段（24個）並べ、横になでる（PC はマウスで引っぱる・◀ ▶）とたるが回る。正面に近い穴だけ押せる。
//   Claude の判断: 8列×3段・まんなかがふくらんだ形（halfW）・横を向いた穴（正面から約78°より外）は押せない・なでたあとは列の正面で止める・
//   新しく刺された穴が裏や横なら正面へ回す。回した向き（view.rot）は自分の画面だけのもので、送らない（手と局面は前と同じ）。
//   穴 h は 列 h % COLS・段 floor(h / COLS)。描き方は SVG（胴・板・たが・ふた）と、その上に並べた穴のボタン（左右の位置と横の縮みを角度から計算）。
const COLS = 8;
const ROWS = 3;
const COL_STEP = (Math.PI * 2) / COLS;
const STAVES = 16;
const DRAG_MIN = 6; // これ（画面の点）より動いたら、押したのでなく回したとみる
const TOP_Y = 10; // 胴の上の端（100 を胴の高さとした割合）
const BOT_Y = 94;
const ROW_Y = [32, 52, 72];
const view = { rot: 0, anim: 0, to: null }; // to: 回している途中の行き先
// 高さ y での胴の半分の幅（まんなかがふくらむ）
const halfW = (y) => 33 + 9 * (1 - ((y - 52) / 42) ** 2);
const holeAt = (h) => ({ a: (h % COLS) * COL_STEP, y: ROW_Y[Math.floor(h / COLS) % ROWS] });
const YS = [TOP_Y, 20, 32, 42, 52, 62, 72, 84, BOT_Y];
const bodyPath = () => `M${YS.map((y) => `${(50 - halfW(y)).toFixed(2)} ${y}`).join(' L')} L${[...YS].reverse().map((y) => `${(50 + halfW(y)).toFixed(2)} ${y}`).join(' L')} Z`;
const stavePath = (sin) => `M${YS.map((y) => `${(50 + halfW(y) * sin).toFixed(2)} ${y}`).join(' L')}`;
const hoopPath = (y) => `M${(50 - halfW(y)).toFixed(2)} ${y} Q50 ${y + 3} ${(50 + halfW(y)).toFixed(2)} ${y}`;

export default {
  id: 'taru',
  name: '海賊のたる',
  icon: '🏴‍☠️',
  desc: '順番にたるの穴へ剣を刺す。海賊が飛び出す穴を刺した人の負け',
  ready: true,
  multi: true,
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'pick', label: '刺す本数', desc: '選べると、1回に1〜3本刺せる', def: 'one', choices: [['one', '1本だけ'], ['choose', '1〜3本から選ぶ'], ['decide', '前の人が決める']] },
    { key: 'rounds', label: '勝負の回数', desc: '3回勝負は負けた回数の少ない人が上', def: 1, choices: [[1, '1回'], [3, '3回勝負']] },
  ],

  init(n, seed, { rules = {} } = {}) {
    const r = { pick: 'one', rounds: 1, ...rules };
    const s = { n, seed, rules: r, round: 0, hit: hitOf(seed, 0), stabbed: Array(HOLES).fill(-1), turn: 0, losses: Array(n).fill(0), phase: 'play', last: null, step: 0 };
    if (r.pick === 'decide') s.need = 1;
    return s;
  },

  turn(s) { return s.phase === 'play' || s.phase === 'set' ? s.turn : null; },
  canAct(s, p) { return (s.phase === 'play' || s.phase === 'set') && s.turn === p; },
  result(s) {
    if (s.phase !== 'end') return null;
    if (roundsOf(s) === 1) {
      const loser = s.last.p;
      // 3人以上でも、海賊を飛び出させた人以外は全員の勝ち（画面の「セーフ！あなたの勝ち」と、連勝・成績表の勝ちの数をそろえる）
      return { winners: [...Array(s.n).keys()].filter((p) => p !== loser), loser };
    }
    const best = Math.min(...s.losses);
    const place = s.losses.map((v) => 1 + s.losses.filter((x) => x < v).length);
    return { winners: s.losses.map((v, p) => (v === best ? p : -1)).filter((p) => p >= 0), place, losses: s.losses.slice() };
  },
  resultText(res, me, pn) {
    if (res.losses) {
      const w = res.winners;
      if (w.includes(me)) return `負けが${res.losses[me]}回で、あなたの勝ち！🎉${w.length > 1 ? `（${w.filter((p) => p !== me).map(pn).join('・')}と同点）` : ''}`;
      return `${w.map(pn).join('・')}${w.length > 1 ? 'が同点で' : 'が'}勝ち！`;
    }
    if (res.loser === me) return '🏴‍☠️ 海賊が飛び出した！あなたの負け…';
    return `🏴‍☠️ ${pn(res.loser)}が海賊を飛び出させた！${me !== null && me >= 0 ? 'セーフ！あなたの勝ち🎉' : ''}`;
  },
  phaseText(s, me, pn) {
    if (s.phase === 'shown') return `🏴‍☠️ ${pn(s.last.p)}が当たりを刺した！ まもなく${s.round + 2}回目`;
    return '';
  },
  sound(a, b, m) {
    if (m.p === -1) return 'question';
    if (m.t === 'set') return 'chip';
    return b.last?.out ? 'punch' : 'stab';
  },

  referee(s) {
    return s.phase === 'shown' ? { key: 'next' + s.round, ms: SHOWN_MS, move: { t: 'next' } } : null;
  },

  apply(s0, m) {
    if (!m) return null;
    if (m.p === -1) {
      if (m.t !== 'next' || s0.phase !== 'shown') return null;
      const s = clone(s0);
      s.step += 1;
      s.round += 1;
      s.hit = hitOf(s.seed, s.round);
      s.stabbed = Array(HOLES).fill(-1);
      s.turn = s0.last.p; // 負けた人から
      s.phase = 'play';
      s.last = null;
      if (decides(s0)) s.need = 1;
      return s;
    }
    if (m.t === 'set') { // 前の人が決める: 次の人の本数
      if (!decides(s0) || s0.phase !== 'set' || !this.canAct(s0, m.p) || ![1, 2, 3].includes(m.k)) return null;
      return { ...clone(s0), step: s0.step + 1, phase: 'play', need: m.k, turn: (s0.turn + 1) % s0.n, last: { ...s0.last, set: m.k } };
    }
    if (m.t !== 'stab' || s0.phase !== 'play' || !this.canAct(s0, m.p) || !Array.isArray(m.holes)) return null;
    const hs = m.holes;
    if (hs.length < 1 || hs.length > maxPick(s0) || new Set(hs).size !== hs.length) return null;
    if (decides(s0) && hs.length !== needOf(s0)) return null;
    if (!hs.every((h) => Number.isInteger(h) && h >= 0 && h < HOLES && s0.stabbed[h] === -1)) return null;
    const s = clone(s0);
    s.step += 1;
    const done = [];
    let out = false;
    for (const h of hs) {
      s.stabbed[h] = m.p;
      done.push(h);
      if (h === s.hit) { out = true; break; }
    }
    s.last = { p: m.p, holes: done, out };
    if (out) {
      s.losses[m.p] += 1;
      s.phase = s.round + 1 >= roundsOf(s) ? 'end' : 'shown';
    } else if (decides(s0)) s.phase = 'set'; // 同じ人が次の人の本数を決める
    else s.turn = (s.turn + 1) % s.n;
    return s;
  },

  cpuDelay() { return 900; },
  cpu(s) {
    if (s.phase === 'set') { const r = Math.random(); return { t: 'set', k: r < 0.5 ? 3 : r < 0.8 ? 2 : 1 }; }
    const open = [...Array(HOLES).keys()].filter((h) => s.stabbed[h] === -1);
    const r = Math.random();
    const k = decides(s) ? needOf(s) : Math.min(open.length, maxPick(s) === 1 ? 1 : r < 0.5 ? 1 : r < 0.8 ? 2 : 3);
    return { t: 'stab', holes: shuffle(open, Math.random).slice(0, k) };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const res = this.result(s);
    const key = `${s.seed}:${s.round}:${s.step}`;
    if (picked?.key !== key || (!o.canMove && !o.behind)) picked = null;
    const draw = () => this.render(root, s, { ...o, fresh: false }); // 選んだだけの描き直しで、前の手の動きをくり返さない
    root.innerHTML = '';
    root.className = 'board tr';

    const chips = document.createElement('div');
    chips.className = 'cc-opps';
    for (let p = 0; p < s.n; p++) {
      const chip = document.createElement('div');
      const lost = s.last?.out && s.last.p === p;
      chip.className = 'cc-opp' + ((s.phase === 'play' || s.phase === 'set') && s.turn === p ? ' turn' : '') + (res?.winners?.includes(p) || res?.winner === p ? ' won' : '') + (p === me ? ' me' : '');
      const name = document.createElement('div');
      name.className = 'cc-opp-name';
      name.textContent = nameP(p);
      chip.append(name);
      const st = document.createElement('div');
      st.className = 'pt-extra';
      st.textContent = roundsOf(s) === 3 ? `負け ${s.losses[p]}回` : '';
      if (lost) st.innerHTML = '<span class="pt-ng">🏴‍☠️ 当たり！</span>' + (roundsOf(s) === 3 ? ` 負け ${s.losses[p]}回` : '');
      else if (decides(s) && s.phase === 'play' && s.turn === p) st.innerHTML = `<span class="tr-need">🗡️×${needOf(s)}</span>` + (roundsOf(s) === 3 ? ` 負け ${s.losses[p]}回` : '');
      chip.append(st);
      if (o.away[p] || o.sub?.[p]) chip.append(Object.assign(document.createElement('span'), { className: 'cc-tag away', textContent: o.away[p] ? '応答なし' : 'CPU が代わりに' }));
      chips.append(chip);
    }
    root.append(chips);

    const out = s.last?.out;
    const can = o.canMove && s.phase === 'play';
    const need = decides(s) && s.phase === 'play' ? needOf(s) : null; // 前の人が決める: いま刺す本数
    // 回せる立体のたる（下の「立体のたる」の節）。穴の番号・手・当たりの決め方は前と同じで、並べ方だけ変えた
    const stage = document.createElement('div');
    stage.className = 'tr-stage';
    if (res && out && o.fresh) stage.dataset.endHold = '700'; // 判子は海賊が飛び出してから（style.css の trJump。main.js の render）
    stage.innerHTML = `<svg class="tr-body" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="tr-wood" x1="0" x2="1"><stop offset="0" stop-color="#5a3816"/><stop offset=".22" stop-color="#9c6a33"/><stop offset=".5" stop-color="#cf9a57"/><stop offset=".78" stop-color="#9c6a33"/><stop offset="1" stop-color="#5a3816"/></linearGradient></defs>
      <path d="${bodyPath()}" fill="url(#tr-wood)"/>
      <g class="tr-staves"></g>
      <path d="${hoopPath(TOP_Y + 6)}" class="tr-hoop"/><path d="${hoopPath(BOT_Y - 6)}" class="tr-hoop"/>
      <ellipse cx="50" cy="${TOP_Y}" rx="${halfW(TOP_Y)}" ry="4.5" fill="#3a2410"/><ellipse cx="50" cy="${TOP_Y + 0.6}" rx="${halfW(TOP_Y) - 4}" ry="3" fill="#140c05"/>
    </svg><div class="tr-pirate${out ? ' jump' : ''}" aria-hidden="true">🏴‍☠️</div>`;
    const staves = stage.querySelector('.tr-staves');
    const stavePaths = [...Array(STAVES)].map(() => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      staves.append(p);
      return p;
    });
    const holeEls = [];
    for (let h = 0; h < HOLES; h++) {
      const by = s.stabbed[h];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tr-hole' + (by >= 0 ? ' done' : '') + (picked?.holes.includes(h) ? ' sel' : '') + (out && h === s.hit ? ' hit' : '')
        + (o.fresh && s.last?.holes.includes(h) ? ' pop' : '');
      if (by >= 0) { b.textContent = '🗡️'; b.style.borderColor = SEAT_COLORS[by % SEAT_COLORS.length]; }
      b.dataset.off = !can || by >= 0 ? '1' : '';
      b.setAttribute('aria-label', `${h + 1}番の穴`);
      b.onclick = (e) => { if (e.detail === 0) choose(h); }; // キーボードで押したとき（指やマウスはなでたかどうかを見て下の pointerup で決める）
      stage.append(b);
      holeEls.push(b);
    }
    const choose = (h) => {
      if (holeEls[h].dataset.off) return;
      if (maxPick(s) === 1) { o.onMove({ t: 'stab', holes: [h] }); return; }
      if (!picked) picked = { key, holes: [] };
      const i = picked.holes.indexOf(h);
      if (i >= 0) picked.holes.splice(i, 1);
      else if (picked.holes.length < (need ?? 3)) picked.holes.push(h);
      draw();
    };
    const place = () => {
      stavePaths.forEach((p, k) => {
        const a = (k / STAVES) * Math.PI * 2 + view.rot;
        const c = Math.cos(a);
        p.setAttribute('d', c > 0 ? stavePath(Math.sin(a)) : '');
        p.style.opacity = (0.15 + 0.35 * c).toFixed(2);
      });
      holeEls.forEach((b, h) => {
        const { a, y } = holeAt(h);
        const t = a + view.rot;
        const c = Math.cos(t);
        const seen = c > 0.2;
        b.style.left = `${50 + halfW(y) * 0.96 * Math.sin(t)}%`;
        b.style.top = `${y}%`;
        b.style.transform = `translate(-50%, -50%) scaleX(${Math.max(0.05, c).toFixed(3)})`;
        b.style.zIndex = String(Math.round(10 + c * 10));
        b.style.filter = `brightness(${(0.55 + 0.45 * c).toFixed(2)})`;
        b.style.visibility = c > 0.12 ? 'visible' : 'hidden'; // 真横より向こうは見せない（細い線になって残るため）
        b.disabled = !seen || !!b.dataset.off; // 横を向いた穴は細くて押しまちがえやすいので押せなくする
        b.tabIndex = seen ? 0 : -1;
      });
    };
    // 回す: なでる（指・マウス）・◀ ▶ のボタン・新しく刺された穴が裏なら自動で表へ
    const turnTo = (to, ms = 260) => {
      const from = view.rot;
      const t0 = performance.now();
      const id = ++view.anim;
      view.to = to;
      const step = (now) => {
        if (id !== view.anim || !stage.isConnected) return;
        const k = Math.min(1, (now - t0) / ms);
        view.rot = from + (to - from) * (1 - (1 - k) ** 3);
        place();
        if (k < 1) requestAnimationFrame(step); else view.to = null;
      };
      requestAnimationFrame(step);
      setTimeout(() => { if (id === view.anim && stage.isConnected) { view.rot = to; view.to = null; place(); } }, ms + 60); // 画面が隠れていて描き替えが止まっても最後の形にする
    };
    view.turn = turnTo; // いま画面にある絵を回す（◀ ▶ が使う）
    let drag = null;
    let late = -1; // 滑っているページを止めただけかもしれない指で押した穴。click が来たら効かせる（util.js の finger）
    stage.onpointerdown = (e) => {
      if (e.isPrimary === false) return;
      late = -1;
      view.anim++;
      view.to = null; // 触ったら止まる
      drag = { id: e.pointerId, x: e.clientX, rot: view.rot, moved: false, finger: finger(), hole: holeEls.indexOf(e.target.closest?.('.tr-hole')) };
      try { stage.setPointerCapture(e.pointerId); } catch { /* 取り込めなくても動く */ }
    };
    stage.onpointermove = (e) => {
      if (!drag || drag.id !== e.pointerId || !stage.isConnected) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > DRAG_MIN) drag.moved = true;
      if (!drag.moved) return;
      view.dragging = true;
      view.rot = drag.rot + (dx / stage.clientWidth) * Math.PI * 1.2;
      place();
    };
    const end = (e) => {
      const d = drag;
      if (!d || d.id !== e.pointerId) return;
      drag = null;
      if (!stage.isConnected) return;
      view.dragging = false;
      if (d.moved) { turnTo(Math.round(view.rot / COL_STEP) * COL_STEP, 160); return; } // 列の正面で止める
      if (d.finger.byClick) late = d.hole;
      else if (d.hole >= 0 && !holeEls[d.hole].disabled) choose(d.hole);
    };
    stage.onclick = (e) => { const h = late; late = -1; if (e.detail && h >= 0 && !holeEls[h].disabled) choose(h); }; // detail が 0 はキーボード（穴の onclick が受ける）
    stage.onpointerup = end;
    stage.onpointercancel = (e) => { if (drag?.id !== e.pointerId) return; drag = null; if (!stage.isConnected) return; view.dragging = false; turnTo(Math.round(view.rot / COL_STEP) * COL_STEP, 160); };
    place();
    if (view.dragging) { view.dragging = false; turnTo(Math.round(view.rot / COL_STEP) * COL_STEP, 160); } // なでている間に描き直されたら、列の正面で止める（指を離した合図は前の絵にしか届かない）
    else if (view.to !== null) turnTo(view.to); // 回している途中に描き直されたら、続きから回す
    root.append(stage);
    const spin = document.createElement('div');
    spin.className = 'tr-spin';
    for (const [label, dir, aria] of [['◀', 1, '左へ回す'], ['▶', -1, '右へ回す']]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn ghost';
      b.textContent = label;
      b.setAttribute('aria-label', `たるを${aria}`);
      tapUp(b, () => view.turn(Math.round(view.rot / COL_STEP) * COL_STEP + dir * COL_STEP)); // 押している間にほかの人が刺すと、絵ごと作り直される
      spin.append(b);
    }
    root.append(spin);
    // 新しく刺された穴（当たりなら当たりの穴）が裏や横にあれば、正面へ回して見せる
    if (o.fresh && s.last) {
      const h = out ? s.hit : s.last.holes.at(-1);
      const a = holeAt(h).a;
      if (Math.cos(a + (view.to ?? view.rot)) < (out ? 0.99 : 0.7)) { // 当たりの穴はいつも真正面へ。回している途中なら行き先で見る（途中では見えていても、回り終わると裏へ行くことがある）
        let to = -a;
        while (to - view.rot > Math.PI) to -= Math.PI * 2;
        while (view.rot - to > Math.PI) to += Math.PI * 2;
        turnTo(to, 420);
      }
    }

    const msg = document.createElement('p');
    msg.className = 'cc-log';
    const left = s.stabbed.filter((v) => v === -1).length;
    if (out) msg.textContent = `🏴‍☠️ ${nameP(s.last.p)}が当たりの穴を刺した！`;
    else if (s.last && decides(s)) msg.textContent = s.phase === 'set'
      ? `${nameP(s.last.p)}が${s.last.holes.length}本刺した。セーフ！ ${s.turn === me && !o.watching ? '次の人の本数を決めよう' : '次の人の本数を決めている…'}（残りの穴 ${left}）`
      : `${nameP(s.last.p)}が${s.last.holes.length}本刺した。${nameP(s.turn)}は${need}本刺す（${nameP(s.last.p)}が決めた。残りの穴 ${left}）`;
    else if (s.last) msg.textContent = `${nameP(s.last.p)}が${s.last.holes.length}本刺した。セーフ！（残りの穴 ${left}）`;
    else msg.textContent = `${roundsOf(s) === 3 ? `${s.round + 1}回目 / 3・` : ''}穴を選んで剣を刺そう（残りの穴 ${left}）`;
    root.append(msg);

    if (o.canMove && s.phase === 'set') {
      // 前の人が決める: 次の人の本数のボタン
      const act = document.createElement('div');
      act.className = 'cc-actions tr-set';
      act.insertAdjacentHTML('beforeend', '<span class="tr-set-q">次の人は何本？</span>');
      for (const k of [1, 2, 3]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary';
        b.textContent = `${k}本`;
        b.onclick = () => { act.querySelectorAll('button').forEach((x) => { x.disabled = true; }); o.onMove({ t: 'set', k }); };
        act.append(b);
      }
      root.append(act);
    }
    if (can && maxPick(s) > 1) {
      const act = document.createElement('div');
      act.className = 'cc-actions';
      const n = picked?.holes.length ?? 0;
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'btn primary';
      go.textContent = need !== null ? (n === need ? `${n}本刺す` : `穴を${need}つ選ぶ（あと${need - n}）`) : n ? `${n}本刺す` : '穴を1〜3つ選ぶ';
      go.disabled = need !== null ? n !== need : !n;
      go.onclick = () => { const hs = picked.holes.slice(); picked = null; o.onMove({ t: 'stab', holes: hs }); };
      act.append(go);
      root.append(act);
    }
  },
};
