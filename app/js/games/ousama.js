// 王様ゲーム。毎回くじで決まる王様が「何番の人が・どのお題に・どの難しさで」挑戦するかを命令し、指名された人がその場で挑戦する。
// 失敗すると顔に落書きが1つ増え、王様が全員に2周まわったら落書きの少ない人の勝ち。3〜8人・足りない分は CPU（弱め）。
// 2026-12-04 本人の決定（Claude が出した「宴会・お座敷の遊び × 1人ずつ挑戦を見守る」の案から本人が選んだ。分かれ目は Claude の問いに本人が答えた）:
//   - 王様は「何番の人か」「3つの候補からお題」「やさしい・ふつう・鬼」を選ぶ。だれが何番かは王様に分からない（本物どおり）。
//   - 失敗すると顔に落書きが1つ増える。王様が全員に2周まわったら、落書きの少ない人の勝ち。
//   - お題はこのサイトの短い遊びを、王様ゲームの中に短く作り直したもの（今あるゲームのファイルは呼ばない）。
// Claude の判断:
//   - 3〜8人（2人だと番号が1つしかなく指名にならないため3人から）。王様の順は、1周ごとに全員を混ぜて決める（2周目の最初が1周目の最後と同じ人にならないように入れ替える）。
//   - 番号は命令ごとに、王様以外の人へ 1〜(人数−1) をくじで付け直す。自分の番号は自分の画面に出す（全員の端末は全部の番号を知っている。CLAUDE.md の「手札の隠し方は簡易」と同じ）。
//   - お題は6つ（CHALLENGES）。命令ごとに3つをくじで候補に出す。王様の端末で選んだものを手として送る。
//   - 挑戦は指名された人の端末で行い、結果（できた・できなかったと、見せる数）を手として送る。ほかの人には、挑戦の様子を stream で送って見せる（見た目だけ。届かなくても勝ち負けは変わらない）。
//     stream は1秒に5通まで（一筆で丸の線と連打の数は 200ms ごとにまとめる。CLAUDE.md の「送る数の見張り」）。
//   - 時間で進む（referee）: 王様が 45秒 選ばなければ「1番・最初のお題・ふつう」で命令したことにする。挑戦が 60秒 で終わらなければ失敗。
//   - CPU の王様は番号・お題・難しさをくじで選ぶ（ふつうが半分）。CPU の挑戦は、やさしい 80%・ふつう 55%・鬼 30% でできたことにする。
//   - 落書きは決まった順に増える（ひげ・ぐるぐるほっぺ・つながりまゆげ・めがね・「肉」…）。10個より多いぶんは数で出す。
//   - 順位は落書きの少ない順（result の place）。全員同じ数なら引き分け。
// 「仕返し」（2026-12-07 の55回目の案。本人が選んだ。詳細設定 revenge、最初は なし）: 「鬼」で指名された人が成功したら、王様の顔に落書きが1つ増える。
// Claude の判断: 王様が45秒選ばなかったときの命令は「ふつう」なので仕返しは起きない。王様が「鬼」を押したら、選ぶ画面に一言出す。CPU の王様の選び方は今のまま。
//   ありのときだけ局面に revenge: true を持ち、仕返しが起きた回の記録（log・last）に revenge: true を付ける（なしなら今までと同じ局面）。
// 手: 王様 { p, t: 'order', i: 何回目の命令, num: 番号, ch: 候補の何番目（0〜2）, lv: 難しさ（0 やさしい・1 ふつう・2 鬼） }
//     挑戦した人 { p, t: 'done', i, ok: true | false, v: 見せる数（整数。お題ごとの意味は CHALLENGES の show） }
//     進行役（p = -1）{ t: 'timeout', i, ph: 'pick' | 'play' }
//   i が局面の命令の回と同じときだけ受け付けるので、同じ手が2回届いても2回目は反則になる。

import { mulberry32, shuffle, esc, noHold } from './util.js';
import { leaders, winnersText, setAway } from './party.js';

export const ROUNDS = 2; // 王様が全員に何周まわるか
export const LEVELS = ['やさしい', 'ふつう', '鬼'];
export const PICK_MS = 45000, PLAY_MS = 60000;
export const CPU_OK = [0.8, 0.55, 0.3];
const now = () => performance.now();
const meOf = (o) => (o.me >= 0 && !o.watching ? o.me : null);

/* ---------- お題 ---------- */
// 各お題: id・名前・絵・難しさごとの決まり（lv）・説明（rule(lv)）・結果の数の見せ方（show(v)）・
//   play(box, lv, api) 挑戦する人の画面（api.done(ok, v)・api.send(中身)）→ 片づける関数、
//   watch(box, lv) 見守る人の画面 → { ev(中身), stop() }

const btn = (text, cls = 'btn primary') => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; return b; };
const div = (cls, text) => { const d = document.createElement('div'); d.className = cls; if (text !== undefined) d.textContent = text; return d; };
const sec = (ms) => (ms / 1000).toFixed(2);

const pittari = {
  id: 'pittari', name: '10秒ぴったり', icon: '⏱️',
  lv: [{ tol: 500, hide: 5000 }, { tol: 300, hide: 3000 }, { tol: 150, hide: 1000 }],
  rule: (l) => `時計が見えなくなっても数えて、10秒ちょうどで止める（±${sec(pittari.lv[l].tol).replace(/0$/, '')}秒まで）`,
  show: (v) => `${sec(v)}秒`,
  play(box, l, api) {
    const { tol, hide } = pittari.lv[l];
    const clock = div('ou-big', '0.00');
    const b = btn('スタート');
    box.append(clock, b);
    let t0 = 0, raf = 0;
    const tick = () => { if (!box.isConnected) return;const t = now() - t0; clock.textContent = t < hide ? sec(t) : '？？.？？'; raf = requestAnimationFrame(tick); };
    b.onclick = () => {
      if (!t0) { t0 = now(); b.textContent = 'ストップ'; api.send({ e: 'go' }); tick(); return; }
      cancelAnimationFrame(raf);
      const ms = Math.round(now() - t0);
      clock.textContent = sec(ms);
      b.disabled = true;
      api.send({ e: 'stop', ms });
      api.done(Math.abs(ms - 10000) <= tol, ms);
    };
    return () => cancelAnimationFrame(raf);
  },
  watch(box, l) {
    const { hide } = pittari.lv[l];
    const clock = div('ou-big', '0.00'), note = div('ou-note', 'スタートを待っています');
    box.append(clock, note);
    let t0 = 0, raf = 0;
    const tick = () => { if (!box.isConnected) return;const t = now() - t0; clock.textContent = sec(t); note.textContent = t < hide ? '' : '（本人には見えていない）'; raf = requestAnimationFrame(tick); };
    return {
      ev(d) {
        if (d.e === 'go' && !t0) { t0 = now(); tick(); }
        if (d.e === 'stop' && Number.isInteger(d.ms)) { cancelAnimationFrame(raf); clock.textContent = sec(d.ms); note.textContent = ''; }
      },
      stop: () => cancelAnimationFrame(raf),
    };
  },
};

// 一筆で丸: 円らしさ（0〜100）
export function roundness(pts) {
  if (pts.length < 12) return 0;
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const rs = pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy));
  const R = rs.reduce((a, r) => a + r, 0) / rs.length;
  if (R < 0.1) return 0; // 小さすぎる
  const sd = Math.sqrt(rs.reduce((a, r) => a + (r - R) ** 2, 0) / rs.length);
  let turn = 0;
  for (let i = 1; i < pts.length; i++) {
    let d = Math.atan2(pts[i][1] - cy, pts[i][0] - cx) - Math.atan2(pts[i - 1][1] - cy, pts[i - 1][0] - cx);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    turn += d;
  }
  const cover = Math.min(1, Math.abs(turn) / (2 * Math.PI * 0.95));
  const gap = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) / R;
  const v = 100 * (1 - (sd / R) * 2.2) * cover - Math.max(0, gap - 0.3) * 30;
  return Math.max(0, Math.min(100, Math.round(v)));
}
function drawLine(ctx, W, pts, color = '#222') {
  ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p[0] * W, p[1] * W) : ctx.moveTo(p[0] * W, p[1] * W)));
  ctx.stroke();
}
function paper(box) {
  const c = document.createElement('canvas');
  c.className = 'ou-paper';
  box.append(c);
  const W = Math.min(260, (box.clientWidth || 300) - 20);
  const dpr = window.devicePixelRatio || 1;
  c.style.width = c.style.height = `${W}px`;
  c.width = c.height = Math.round(W * dpr);
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { c, ctx, W };
}
const maru = {
  id: 'maru', name: '一筆で丸', icon: '⭕',
  lv: [{ need: 75 }, { need: 85 }, { need: 92 }],
  rule: (l) => `指を離さずに、きれいな丸を1つ描く（まんまる度 ${maru.lv[l].need} 以上）`,
  show: (v) => `まんまる度 ${v}`,
  play(box, l, api) {
    const { c, ctx, W } = paper(box);
    const note = div('ou-note', 'ここに描く');
    box.append(note);
    let pts = null, sentN = 0, timer = 0, over = false, pid = null; // pid: 描いている指（2本目の指の動き・離しは見ない。2026-12-04 の Codex の点検）
    // 描いている途中で盤ごと外された（部屋を出た など）ら、送る間隔の見張りも止める（2026-12-08 の Codex の点検）
    const flush = () => { if (!c.isConnected) { clearInterval(timer); return; } if (!pts || pts.length <= sentN) return; api.send({ e: 'pts', a: pts.slice(sentN).flatMap((p) => [Math.round(p[0] * 999), Math.round(p[1] * 999)]) }); sentN = pts.length; };
    const at = (e) => { const r = c.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.width))]; };
    c.addEventListener('pointerdown', (e) => {
      if (pts || over) return;
      pts = [at(e)];
      pid = e.pointerId;
      try { c.setPointerCapture(e.pointerId); } catch { /* 指がもう離れていたとき */ }
      api.send({ e: 'go' });
      timer = setInterval(flush, 200);
      e.preventDefault();
    });
    c.addEventListener('pointermove', (e) => {
      if (!pts || over || e.pointerId !== pid) return;
      const p = at(e), q = pts[pts.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.008) return;
      pts.push(p);
      ctx.clearRect(0, 0, W, W);
      drawLine(ctx, W, pts);
      e.preventDefault();
    });
    const end = (e) => {
      if (!pts || over || e.pointerId !== pid) return;
      over = true;
      clearInterval(timer);
      flush();
      const v = roundness(pts);
      note.textContent = `まんまる度 ${v}`;
      api.send({ e: 'end', v });
      api.done(v >= maru.lv[l].need, v);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    return () => clearInterval(timer);
  },
  // hid(): 描いている人を「この人を隠す」にしているか。隠している間は線を描かない（お絵描き当てと同じく白いまま。2026-12-04 の Codex の点検）
  watch(box, l, hid = () => false) {
    const { ctx, W } = paper(box);
    const note = div('ou-note', '描きはじめを待っています');
    box.append(note);
    const pts = [];
    const paint = () => { ctx.clearRect(0, 0, W, W); if (!hid()) drawLine(ctx, W, pts); };
    return {
      ev(d) {
        if (d.e === 'go') note.textContent = '';
        if (d.e === 'pts' && Array.isArray(d.a)) {
          for (let i = 0; i + 1 < d.a.length && pts.length < 2000; i += 2) if (Number.isFinite(d.a[i]) && Number.isFinite(d.a[i + 1])) pts.push([d.a[i] / 999, d.a[i + 1] / 999]);
          paint();
        }
        if (d.e === 'end' && Number.isInteger(d.v)) note.textContent = `まんまる度 ${d.v}`;
      },
      redraw: paint, // 隠す・隠すのをやめたとき（render から）
      stop() {},
    };
  },
};

// 真ん中で止める: 往復する印の位置（0〜1）
export const swing = (t, per) => { const u = ((t / per) % 1 + 1) % 1; return u < 0.5 ? u * 2 : 2 - u * 2; };
function barEl() {
  const bar = div('ou-bar');
  const zone = div('ou-zone'), mark = div('ou-mark');
  bar.append(zone, mark);
  return { bar, zone, mark };
}
const meoshi = {
  id: 'meoshi', name: '真ん中で止める', icon: '🎯',
  lv: [{ per: 1600, w: 0.09 }, { per: 1100, w: 0.06 }, { per: 700, w: 0.035 }],
  rule: () => '行ったり来たりする印を、真ん中の帯の中で止める（1回だけ）',
  show: (v) => (v === 0 ? 'ど真ん中' : `真ん中から ${v}`),
  play(box, l, api) {
    const { per, w } = meoshi.lv[l];
    const { bar, zone, mark } = barEl();
    zone.style.left = `${(0.5 - w) * 100}%`; zone.style.width = `${w * 200}%`;
    const b = btn('スタート');
    box.append(bar, b);
    let t0 = 0, raf = 0;
    const tick = () => { if (!box.isConnected) return;mark.style.left = `${swing(now() - t0, per) * 100}%`; raf = requestAnimationFrame(tick); };
    b.onclick = () => {
      if (!t0) { t0 = now(); b.textContent = 'とめる！'; api.send({ e: 'go' }); tick(); return; }
      cancelAnimationFrame(raf);
      const at = Math.round(now() - t0);
      const x = swing(at, per);
      mark.style.left = `${x * 100}%`;
      b.disabled = true;
      const d = Math.abs(x - 0.5);
      const v = Math.round(d * 100);
      api.send({ e: 'stop', at });
      api.done(d <= w, v);
    };
    return () => cancelAnimationFrame(raf);
  },
  watch(box, l) {
    const { per, w } = meoshi.lv[l];
    const { bar, zone, mark } = barEl();
    zone.style.left = `${(0.5 - w) * 100}%`; zone.style.width = `${w * 200}%`;
    const note = div('ou-note', 'スタートを待っています');
    box.append(bar, note);
    let t0 = 0, raf = 0;
    const tick = () => { if (!box.isConnected) return;mark.style.left = `${swing(now() - t0, per) * 100}%`; raf = requestAnimationFrame(tick); };
    return {
      ev(d) {
        if (d.e === 'go' && !t0) { t0 = now(); note.textContent = ''; tick(); }
        if (d.e === 'stop' && Number.isInteger(d.at)) { cancelAnimationFrame(raf); mark.style.left = `${swing(d.at, per) * 100}%`; }
      },
      stop: () => cancelAnimationFrame(raf),
    };
  },
};

// 光った順に押す
function grid(box) {
  const g = div('ou-grid');
  const cells = Array.from({ length: 9 }, () => { const c = btn('', 'ou-cell'); g.append(c); return c; });
  box.append(g);
  return cells;
}
// キーボードで押したとき（指・マウスは pointerdown で受けた）。押しっぱなしは1回
const byKey = (b, fn) => { b.addEventListener('click', (e) => { if (e.detail === 0) fn(e); }); noHold(b); };
const flash = (cell, cls = 'lit', ms = 300) => { cell.classList.add(cls); setTimeout(() => cell.classList.remove(cls), ms); };
const kioku = {
  id: 'kioku', name: '光った順に押す', icon: '💡',
  lv: [{ len: 4, gap: 650 }, { len: 5, gap: 520 }, { len: 7, gap: 420 }],
  rule: (l) => `光った ${kioku.lv[l].len}つのマスを、同じ順に押す（1回でもまちがえたら失敗）`,
  show: (v) => `${v}つ目まで`,
  play(box, l, api) {
    const { len, gap } = kioku.lv[l];
    const cells = grid(box);
    const b = btn('スタート');
    box.append(b);
    const timers = [];
    let seq = null, pos = 0, open = false, over = false;
    b.onclick = () => {
      if (seq) return;
      b.remove();
      seq = Array.from({ length: len }, () => Math.floor(Math.random() * 9));
      api.send({ e: 'seq', a: seq });
      seq.forEach((c, i) => timers.push(setTimeout(() => flash(cells[c], 'lit', gap * 0.7), 500 + i * gap)));
      timers.push(setTimeout(() => { open = true; cells.forEach((c) => c.classList.add('playable')); }, 500 + len * gap));
    };
    const tap = (cell, c, e) => {
      e.preventDefault();
      if (!open || over) return;
      const ok = seq[pos] === c;
      flash(cell, ok ? 'hit' : 'miss', 250);
      api.send({ e: 'tap', c, ok });
      if (!ok) { over = true; api.done(false, pos); return; }
      pos++;
      if (pos === len) { over = true; api.done(true, len); }
    };
    cells.forEach((cell, c) => { cell.addEventListener('pointerdown', (e) => tap(cell, c, e)); byKey(cell, (e) => tap(cell, c, e)); });
    return () => timers.forEach(clearTimeout);
  },
  watch(box, l) {
    const { gap } = kioku.lv[l];
    const cells = grid(box);
    const note = div('ou-note', 'スタートを待っています');
    box.append(note);
    const timers = [];
    return {
      ev(d) {
        if (d.e === 'seq' && Array.isArray(d.a)) {
          note.textContent = '';
          d.a.slice(0, 9).forEach((c, i) => { if (cells[c]) timers.push(setTimeout(() => flash(cells[c], 'lit', gap * 0.7), 500 + i * gap)); });
        }
        if (d.e === 'tap' && cells[d.c]) flash(cells[d.c], d.ok ? 'hit' : 'miss', 250);
      },
      stop: () => timers.forEach(clearTimeout),
    };
  },
};

const renda = {
  id: 'renda', name: '5秒で連打', icon: '👆',
  lv: [{ need: 25 }, { need: 33 }, { need: 42 }],
  rule: (l) => `5秒のあいだに、ボタンを ${renda.lv[l].need}回 以上たたく（最初のひとたたきから数える）`,
  show: (v) => `${v}回`,
  play(box, l, api) {
    const { need } = renda.lv[l];
    const count = div('ou-big', `0 / ${need}`), bar = div('ou-time'), b = btn('たたく！', 'btn primary ou-tap');
    box.append(count, bar, b);
    let n = 0, t0 = 0, timer = 0, sendT = 0, raf = 0, over = false;
    const finish = () => { if (over) return; over = true; clearInterval(sendT); cancelAnimationFrame(raf); b.disabled = true; api.send({ e: 'n', c: n, end: 1 }); api.done(n >= need, n); };
    const tick = () => { if (!box.isConnected) return;bar.style.setProperty('--left', String(Math.max(0, 1 - (now() - t0) / 5000))); raf = requestAnimationFrame(tick); };
    const tap = (e) => {
      e.preventDefault();
      if (over) return;
      if (!t0) { t0 = now(); timer = setTimeout(finish, 5000); sendT = setInterval(() => api.send({ e: 'n', c: n }), 200); tick(); }
      n++;
      count.textContent = `${n} / ${need}`;
    };
    b.addEventListener('pointerdown', tap);
    byKey(b, tap);
    return () => { clearTimeout(timer); clearInterval(sendT); cancelAnimationFrame(raf); };
  },
  watch(box, l) {
    const { need } = renda.lv[l];
    const count = div('ou-big', `0 / ${need}`);
    box.append(count);
    return { ev(d) { if (Number.isInteger(d.c)) count.textContent = `${d.c} / ${need}`; }, stop() {} };
  },
};

const don = {
  id: 'don', name: 'ドンで押す', icon: '🥁',
  lv: [{ lim: 450, fake: false }, { lim: 360, fake: false }, { lim: 300, fake: true }],
  rule: (l) => `「ドン！」が出たら ${sec(don.lv[l].lim).replace(/0$/, '')}秒以内に押す。出る前に押したら失敗${don.lv[l].fake ? '（「ボン！」はひっかけ）' : ''}`,
  show: (v) => (v < 0 ? 'おてつき' : `${sec(v)}秒`),
  play(box, l, api) {
    const { lim, fake } = don.lv[l];
    const sign = div('ou-big', '…'), b = btn('スタート', 'btn primary ou-tap');
    box.append(sign, b);
    const timers = [];
    let start = false, at = 0, over = false;
    const push = (e) => {
      e.preventDefault();
      if (over) return;
      if (!start) {
        start = true;
        b.textContent = '押す！';
        sign.textContent = 'まだ…';
        api.send({ e: 'go' });
        const wait = 1500 + Math.random() * 2500;
        if (fake) timers.push(setTimeout(() => { sign.textContent = 'ボン！'; api.send({ e: 'sig', k: 'bon' }); }, wait * (0.4 + Math.random() * 0.3)));
        timers.push(setTimeout(() => { sign.textContent = 'ドン！'; sign.classList.add('go'); at = now(); api.send({ e: 'sig', k: 'don' }); }, wait));
        timers.push(setTimeout(() => { if (!over) { over = true; b.disabled = true; api.send({ e: 'press', ms: -2 }); api.done(false, 9990); } }, wait + 2500));
        return;
      }
      over = true;
      b.disabled = true;
      timers.forEach(clearTimeout);
      if (!at) { sign.textContent = 'おてつき！'; api.send({ e: 'press', ms: -1 }); api.done(false, -1); return; }
      const ms = Math.round(now() - at);
      sign.textContent = `${sec(ms)}秒`;
      api.send({ e: 'press', ms });
      api.done(ms <= lim, ms);
    };
    b.addEventListener('pointerdown', push);
    byKey(b, push);
    return () => timers.forEach(clearTimeout);
  },
  watch(box) {
    const sign = div('ou-big', '…');
    box.append(sign);
    return {
      ev(d) {
        if (d.e === 'go') sign.textContent = 'まだ…';
        if (d.e === 'sig') { sign.textContent = d.k === 'don' ? 'ドン！' : 'ボン！'; sign.classList.toggle('go', d.k === 'don'); }
        if (d.e === 'press' && Number.isInteger(d.ms)) sign.textContent = d.ms === -1 ? 'おてつき！' : d.ms < 0 ? '押せなかった' : `${sec(d.ms)}秒`;
      },
      stop() {},
    };
  },
};

export const CHALLENGES = [pittari, maru, meoshi, kioku, renda, don];
const chById = (id) => CHALLENGES.find((c) => c.id === id);

/* ---------- 局面 ---------- */

export function initState(n, seed) {
  const rng = mulberry32(seed ^ 0x6f75);
  const kings = [];
  for (let c = 0; c < ROUNDS; c++) {
    const perm = shuffle(Array.from({ length: n }, (_, p) => p), rng);
    if (kings.length && perm[0] === kings[kings.length - 1] && n > 1) [perm[0], perm[1]] = [perm[1], perm[0]];
    kings.push(...perm);
  }
  const nums = kings.map((k) => {
    const others = Array.from({ length: n }, (_, p) => p).filter((p) => p !== k);
    const labels = shuffle(others.map((_, j) => j + 1), rng);
    const a = Array(n).fill(0);
    others.forEach((p, j) => { a[p] = labels[j]; });
    return a;
  });
  const cands = kings.map(() => shuffle(CHALLENGES.map((c) => c.id), rng).slice(0, 3));
  return { n, seed, i: 0, phase: 'pick', kings, nums, cands, order: null, marks: Array(n).fill(0), log: [], last: null };
}

export const kingOf = (s) => s.kings[s.i];
const targetOf = (s, i, num) => s.nums[i].indexOf(num);

function finish(s0, ok, v, late = false) {
  const o = s0.order;
  const s = { ...s0, marks: s0.marks.slice(), log: s0.log.slice() };
  if (!ok) s.marks[o.target] += 1;
  const revenge = !!s0.revenge && ok && o.lv === 2; // 仕返し: 鬼で成功されたら王様に落書き
  if (revenge) s.marks[kingOf(s0)] += 1;
  const entry = { i: s0.i, king: kingOf(s0), target: o.target, num: o.num, ch: o.ch, lv: o.lv, ok, v: Number.isInteger(v) ? v : null, late, ...(revenge ? { revenge: true } : {}) };
  s.log.push(entry);
  s.last = entry;
  s.order = null;
  s.i = s0.i + 1;
  s.phase = s.i >= s.kings.length ? 'end' : 'pick';
  return s;
}
function order(s0, num, ci, lv) {
  const target = targetOf(s0, s0.i, num);
  if (target < 0) return null;
  return { ...s0, phase: 'play', order: { num, ch: s0.cands[s0.i][ci], lv, target } };
}

/* ---------- 落書き ---------- */

const INK = 'stroke="#222" stroke-linecap="round" fill="none"';
const DOODLES = [
  `<path d="M33 64 Q42 57 50 63 Q58 57 67 64" ${INK} stroke-width="4"/>`, // ひげ
  `<path d="M27 63 m-1 0 a1.5 1.5 0 1 1 3 0 a3.5 3.5 0 1 1 -6 0 a5.5 5.5 0 1 1 10 0" ${INK} stroke-width="2"/>`, // ぐるぐるほっぺ（左）
  `<path d="M25 37 Q50 27 75 37" ${INK} stroke-width="5"/>`, // つながりまゆげ
  `<circle cx="36" cy="45" r="9" ${INK} stroke-width="2.5"/><circle cx="64" cy="45" r="9" ${INK} stroke-width="2.5"/><path d="M45 45 L55 45" ${INK} stroke-width="2.5"/>`, // めがね
  `<text x="50" y="27" font-size="15" font-weight="700" text-anchor="middle" fill="#222">肉</text>`, // 額に「肉」
  `<path d="M73 63 m-1 0 a1.5 1.5 0 1 1 3 0 a3.5 3.5 0 1 1 -6 0 a5.5 5.5 0 1 1 10 0" ${INK} stroke-width="2"/>`, // ぐるぐるほっぺ（右）
  `<path d="M47 60 L45 65 M50 60 L50 66 M53 60 L55 65" ${INK} stroke-width="1.6"/>`, // 鼻毛
  `<path d="M30 39 L28 35 M35 38 L35 34 M40 39 L42 35 M60 39 L58 35 M65 38 L65 34 M70 39 L72 35" ${INK} stroke-width="1.6"/>`, // まつげ
  `<circle cx="61" cy="76" r="2.6" fill="#222"/>`, // ほくろ
  `<path d="M18 52 L10 49 M18 57 L9 58 M82 52 L90 49 M82 57 L91 58" ${INK} stroke-width="1.8"/>`, // ねこのひげ
];
export const DOODLE_MAX = DOODLES.length;
// 表情（2026-12-04 の UI・UX の22回目。party-games.md）: tense＝指名されて挑戦中（汗が流れ、目が泳ぐ）・happy＝成功（目を細めてにっこり）・sad＝失敗（まゆが下がってしょんぼり）。
// 成功・失敗の顔は、次の命令が出るまで（＝次の人が指名されるまで）その人に残す（faces の moodOf）
const EYES = {
  n: '<circle cx="36" cy="45" r="3.2" fill="#3a2a1a"/><circle cx="64" cy="45" r="3.2" fill="#3a2a1a"/>',
  tense: '<g class="ou-dart"><circle cx="36" cy="45" r="3.2" fill="#3a2a1a"/><circle cx="64" cy="45" r="3.2" fill="#3a2a1a"/></g>',
  happy: '<path d="M30 47 Q36 39 42 47 M58 47 Q64 39 70 47" fill="none" stroke="#3a2a1a" stroke-width="3" stroke-linecap="round"/>',
  sad: '<circle cx="36" cy="47" r="3" fill="#3a2a1a"/><circle cx="64" cy="47" r="3" fill="#3a2a1a"/><path d="M27 41 L42 35 M73 41 L58 35" fill="none" stroke="#3a2a1a" stroke-width="2.4" stroke-linecap="round"/>',
};
const MOUTH = {
  n: '<path d="M40 70 Q50 77 60 70" fill="none" stroke="#a0453a" stroke-width="2.5" stroke-linecap="round"/>',
  tense: '<path d="M42 72 Q46 70 50 72 Q54 74 58 72" fill="none" stroke="#a0453a" stroke-width="2.5" stroke-linecap="round"/>',
  happy: '<path d="M37 66 Q50 84 63 66 Z" fill="#a0453a"/>',
  sad: '<path d="M41 75 Q50 67 59 75" fill="none" stroke="#a0453a" stroke-width="2.5" stroke-linecap="round"/>',
};
const SWEAT = '<path class="ou-sweat" d="M84 30 Q89 39 84 42 Q79 39 84 30 Z" fill="#5aa9e6"/><path class="ou-sweat b" d="M16 38 Q20 45 16 48 Q12 45 16 38 Z" fill="#5aa9e6"/>';
export function faceSvg(marks, { fresh = false, king = false, mood = 'n' } = {}) {
  const shown = Math.min(marks, DOODLES.length);
  const d = DOODLES.slice(0, shown).map((x, j) => (fresh && j === shown - 1 ? `<g class="ou-new">${x}</g>` : x)).join('');
  const m = EYES[mood] ? mood : 'n';
  return `<svg viewBox="0 0 100 100" class="ou-face${m !== 'n' ? ' ' + m : ''}" aria-hidden="true">
<circle cx="50" cy="52" r="40" fill="#ffe0bd" stroke="#8a6a4a" stroke-width="2"/>
${EYES[m]}
<path d="M50 50 L47 58 L53 58" fill="none" stroke="#b08a6a" stroke-width="1.6"/>
${MOUTH[m]}
${d}${m === 'tense' ? SWEAT : ''}${king ? '<text x="50" y="13" font-size="20" text-anchor="middle">👑</text>' : ''}</svg>`;
}

/* ---------- 画面 ---------- */

let ui = null;

// 割り箸の答え合わせ（2026-12-04 の UI・UX の22回目。party-games.md）: 命令が届いたのを見た画面だけ、全員の顔の後ろから割り箸が立ち（0.35秒）、
// 一斉に返って番号が見える（0.6〜1.0秒。王様の箸は先が赤く「王」）。指名された番号の箸が持ち上がって光り、ほかの人は暗くなる（1.1秒〜）。2.9秒から沈んで消える。
// 動きは CSS（.ou-st など）で、描き直したときは負の遅れ（--d）で続きから始める。箸が立つ分、挑戦の間は顔の列の上を空けておく（.ou-faces.stk-room）
const STICK_MS = 3300;
const lessMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
function moodOf(s, p) {
  if (s.phase === 'play') return s.order?.target === p ? 'tense' : 'n';
  return s.last && s.last.target === p ? (s.last.ok ? 'happy' : 'sad') : 'n';
}

function faces(s, o, me) {
  const row = div('ou-faces' + (s.phase === 'play' ? ' stk-room' : ''));
  // 新しく増えた落書きを描く動きは、届いてすぐの描き直しの間だけ（仕返しなら王様の顔）
  const fl = s.last && ui?.flashI === s.last.i && now() - ui.flashAt < 1200 ? (!s.last.ok ? s.last.target : s.last.revenge ? s.last.king : -1) : -1;
  const since = s.phase === 'play' && ui?.revealI === s.i && !lessMotion() ? now() - ui.revealAt : Infinity;
  for (let p = 0; p < s.n; p++) {
    const f = div('ou-who' + (p === me ? ' me' : '') + (s.phase === 'play' && s.order?.target === p ? ' on' : ''));
    const king = s.phase !== 'end' && kingOf(s) === p;
    f.innerHTML = faceSvg(s.marks[p], { fresh: p === fl, king, mood: moodOf(s, p) });
    if (since < STICK_MS) {
      const hit = s.order.target === p;
      f.classList.add('stk');
      if (!king && !hit) f.classList.add('dim');
      f.style.setProperty('--d', `${-Math.round(since)}ms`);
      const box = div('ou-sticks'), st = div('ou-st' + (king ? ' king' : hit ? ' hit' : '')), inner = div('ou-sti');
      inner.append(div('ou-stb'), div('ou-stf', king ? '王' : String(s.nums[s.i][p])));
      st.append(inner);
      box.append(st);
      f.prepend(box);
    }
    const name = div('ou-name', p === me ? 'あなた' : o.names[p]);
    const cnt = div('ou-cnt', s.marks[p] > DOODLE_MAX ? `落書き ${s.marks[p]}` : s.marks[p] ? `落書き ${s.marks[p]}` : '');
    f.append(name, cnt);
    setAway(f, o, p);
    row.append(f);
  }
  return row;
}

function orderText(s, i, o, nameP) {
  const x = i === s.i ? s.order : null;
  if (!x) return '';
  const ch = chById(x.ch);
  return `👑${esc(nameP(kingOf(s)))}「<b>${x.num}番</b>が <b>${ch.icon}${ch.name}【${LEVELS[x.lv]}】</b>！」`;
}

function lastText(s, nameP) {
  const x = s.last;
  if (!x) return '';
  const ch = chById(x.ch);
  const val = x.v === null ? (x.late ? '時間切れ' : '') : ch.show(x.v);
  return `${esc(nameP(x.target))}の ${ch.icon}${ch.name}【${LEVELS[x.lv]}】: ${esc(val)} → ${x.ok ? '<b class="ou-ok">成功！</b>' : '<b class="ou-ng">失敗… 落書き +1</b>'}`
    + (x.revenge ? `<br><b class="ou-ng">仕返し！ 👑${esc(nameP(x.king))}に落書き +1</b>` : '');
}

// 王様の選ぶ画面
function pickPanel(box, s, o) {
  const sel = ui.sel;
  const head = div('ou-head');
  head.innerHTML = '👑 あなたが王様！ だれに何をさせる？';
  box.append(head);
  const row = (label, items, key) => {
    const r = div('ou-row');
    r.append(div('ou-label', label));
    const wrap = div('ou-opts');
    items.forEach(([text, v, title]) => {
      const b = btn(text, 'btn secondary ou-opt' + (sel[key] === v ? ' on' : ''));
      if (title) b.title = title;
      b.onclick = () => { sel[key] = v; ui.stageKey = ''; draw(); };
      wrap.append(b);
    });
    r.append(wrap);
    box.append(r);
  };
  row('番号', Array.from({ length: s.n - 1 }, (_, j) => [`${j + 1}番`, j + 1]), 'num');
  row('お題', s.cands[s.i].map((id, j) => { const c = chById(id); return [`${c.icon}${c.name}`, j]; }), 'ch');
  row('難しさ', LEVELS.map((t, j) => [t, j]), 'lv');
  if (sel.ch !== null) box.append(div('ou-note', chById(s.cands[s.i][sel.ch]).rule(sel.lv ?? 1)));
  if (s.revenge && sel.lv === 2) box.append(div('ou-note ou-warn', '⚠ 仕返しあり: 成功されたら王様の顔に落書き'));
  const go = btn('命令する！');
  ui.lock = () => { go.disabled = sel.num === null || sel.ch === null || sel.lv === null || !!ui.cur.o.behind; }; // 裏から戻って打てない間（o.behind）は押せない
  ui.lock();
  go.onclick = () => { if (!go.disabled) ui.cur.o.onMove({ t: 'order', i: s.i, num: sel.num, ch: sel.ch, lv: sel.lv }); };
  box.append(go);
}

function stopInst() {
  if (ui.inst) { try { ui.inst(); } catch { /* 片づけの失敗は無視 */ } }
  ui.inst = null;
  ui.watcher = null;
}

function draw() {
  const { s, o } = ui.cur;
  const me = meOf(o);
  const nameP = (p) => (p === me ? 'あなた' : o.names[p]);
  ui.facesEl.replaceWith((ui.facesEl = faces(s, o, me)));
  // 前の命令の結果（次の命令を選んでいる間に出す）
  ui.lastEl.innerHTML = lastText(s, nameP);
  const mine = o.canMove || o.behind; // 裏から戻って打てない間（o.behind）も、挑戦の途中・選びかけの命令を捨てない
  const role = s.phase === 'pick' ? (me !== null && kingOf(s) === me && mine ? 'king' : 'wait')
    : s.phase === 'play' ? (me !== null && s.order.target === me && mine ? 'play' : 'watch') : 'end';
  const stageKey = `${s.i}:${s.phase}:${role}`;
  if (ui.stageKey === stageKey) { ui.rename?.(nameP); ui.lock?.(); return; } // 挑戦の途中を消さないよう、名前の字だけ今の名前に替える（「この人を隠す」・席の交代）
  ui.stageKey = stageKey;
  ui.lock = ui.rename = null;
  stopInst();
  const box = ui.stage;
  box.innerHTML = '';
  box.className = 'ou-stage';
  if (role === 'king') { pickPanel(box, s, o); return; }
  const head = div('ou-head');
  if (role === 'wait') {
    ui.rename = (name) => { head.textContent = `👑 ${name(kingOf(s))}が命令を考えています…`; };
    ui.rename(nameP);
    box.append(head);
    if (me !== null) box.append(div('ou-mynum', `あなたは ${s.nums[s.i][me]}番`));
    return;
  }
  if (role === 'end') { box.append(div('ou-head', '王様ゲームおしまい！')); return; }
  const x = s.order, ch = chById(x.ch);
  const reveal = div('ou-reveal');
  ui.rename = (name) => { head.innerHTML = orderText(s, s.i, o, name); reveal.textContent = `${x.num}番は… ${name(x.target)}！`; };
  ui.rename(nameP);
  box.append(head, reveal, div('ou-note', ch.rule(x.lv)));
  const area = div('ou-area');
  box.append(area);
  const i = s.i;
  if (role === 'play') {
    let sent = false;
    // 部屋を出て盤が消えたあと（片づけを呼ばれない）は、送らない・結果を出さない（2026-12-04 の Codex の点検。時計は各お題の tick が盤から外れたら止まる）
    ui.inst = ch.play(area, x.lv, {
      send: (d) => { if (area.isConnected) ui.cur.o.stream?.({ ...d, i }); },
      done: (ok, v) => {
        if (sent) return;
        sent = true;
        const tell = () => {
          if (!area.isConnected || ui.cur.s.i !== i || ui.cur.s.phase !== 'play') return;
          if (ui.cur.o.behind) setTimeout(tell, 200); // 裏から戻ったばかりで送れない間は、送れるまで待つ
          else ui.cur.o.onMove({ t: 'done', i, ok: !!ok, v: Math.round(v) });
        };
        setTimeout(tell, 900); // 結果の数を一瞬見せてから
      },
    });
  } else if (o.cpu?.[x.target] || o.sub?.[x.target]) { // CPU（部屋を出た人の席の代わりを含む）は画面で挑戦しないので、様子は出さない
    area.append(div('ou-note', '🤖 挑戦中…'));
  } else {
    const w = ch.watch(area, x.lv, () => !!ui?.cur.o.hidden?.[x.target]);
    ui.watcher = { i, target: x.target, w };
    ui.inst = () => w.stop();
    for (const d of ui.early.filter((e) => e.i === i)) w.ev(d);
  }
}

export default {
  id: 'ousama',
  name: '王様ゲーム',
  icon: '🤴',
  desc: 'くじで決まる王様が「◯番が△△に挑戦！」と命令。失敗すると顔に落書き。落書きが少ない人の勝ち',
  ready: true,
  multi: true,
  minPlayers: 3,
  maxPlayers: 8,
  settings: [
    { key: 'revenge', label: '仕返し', desc: '「鬼」で指名された人が成功したら、王様の顔に落書きが1つ増える', def: false },
  ],

  init(n, seed, { rules = {} } = {}) {
    const s = initState(n, seed);
    return rules.revenge === true ? { ...s, revenge: true } : s;
  },

  turn(s) { return s.phase === 'pick' ? kingOf(s) : s.phase === 'play' ? s.order.target : null; },
  canAct(s, p) { return (s.phase === 'pick' && kingOf(s) === p) || (s.phase === 'play' && s.order.target === p); },
  turnHead(s) { return s.phase === 'end' ? '' : `命令 ${s.i + 1} / ${s.kings.length}`; },
  // 順番の帯の印（main.js の turnBand）: 席の番号を出すと王様の付ける「何番」と紛らわしいので、いまの王様に 👑・ほかの人に 🙂
  bandMark(s, p) { return s.phase !== 'end' && kingOf(s) === p ? '👑' : '🙂'; },
  result(s) {
    if (s.phase !== 'end') return null;
    const neg = s.marks.map((v) => -v);
    if (s.marks.every((v) => v === s.marks[0])) return { winners: [], marks: s.marks.slice(), draw: true };
    const place = s.marks.map((v) => 1 + s.marks.filter((x) => x < v).length);
    return { winners: leaders(neg), marks: s.marks.slice(), place };
  },
  resultText(res, me, pn) { return res.draw ? '全員の落書きが同じ数で引き分け' : winnersText(res.winners, me, pn); },
  sound(prev, s, m) {
    if (m?.t === 'order') return 'call';
    if (m?.t === 'done' || (m?.t === 'timeout' && m.ph === 'play')) return s.last?.ok ? 'correct' : 'wrong';
    return null;
  },
  cpuDelay(s) { return s.phase === 'pick' ? 1800 : 4500; },
  referee(s) {
    if (s.phase === 'pick') return { key: `pick:${s.i}`, ms: PICK_MS, move: { t: 'timeout', i: s.i, ph: 'pick' } };
    if (s.phase === 'play') return { key: `play:${s.i}`, ms: PLAY_MS, move: { t: 'timeout', i: s.i, ph: 'play' } };
    return null;
  },

  apply(s0, m) {
    if (!m || s0.phase === 'end' || m.i !== s0.i) return null;
    if (m.t === 'timeout') {
      if (m.p !== -1 || m.ph !== s0.phase) return null;
      return s0.phase === 'pick' ? order(s0, 1, 0, 1) : finish(s0, false, null, true);
    }
    if (!this.canAct(s0, m.p)) return null;
    if (m.t === 'order' && s0.phase === 'pick') {
      if (![m.num, m.ch, m.lv].every(Number.isInteger) || m.ch < 0 || m.ch > 2 || m.lv < 0 || m.lv > 2) return null;
      return order(s0, m.num, m.ch, m.lv);
    }
    if (m.t === 'done' && s0.phase === 'play') {
      if (typeof m.ok !== 'boolean' || (m.v !== undefined && !Number.isInteger(m.v))) return null;
      return finish(s0, m.ok, m.v);
    }
    return null;
  },

  // CPU: 王様なら番号・お題・難しさをくじで（ふつうが半分）。挑戦なら難しさごとの割合でできたことにする
  cpu(s, p) {
    if (!this.canAct(s, p)) return null;
    if (s.phase === 'pick') {
      const r = Math.random();
      return { t: 'order', i: s.i, num: 1 + Math.floor(Math.random() * (s.n - 1)), ch: Math.floor(Math.random() * 3), lv: r < 0.25 ? 0 : r < 0.75 ? 1 : 2 };
    }
    const ok = Math.random() < CPU_OK[s.order.lv];
    return { t: 'done', i: s.i, ok, v: cpuValue(s.order.ch, s.order.lv, ok) };
  },

  onStream(d, from) {
    if (!ui || !d || !Number.isInteger(d.i)) return;
    const { s } = ui.cur;
    if (d.i !== s.i) return;
    if (ui.watcher && ui.watcher.i === d.i && ui.watcher.target === from) { ui.watcher.w.ev(d); return; }
    if (s.phase === 'pick' || (s.phase === 'play' && s.order.target === from)) ui.early = [...ui.early.slice(-40), d]; // 盤より先に届いた様子は取っておく
  },

  render(root, s, o) {
    const me = meOf(o);
    const key = `${s.seed}:${me}`;
    const fresh = !(ui?.key === key && root.contains(ui.stage));
    if (fresh) {
      if (ui) stopInst();
      root.innerHTML = '';
      root.className = 'board ou';
      const facesEl = div('ou-faces'), lastEl = div('ou-last'), stage = div('ou-stage');
      root.append(facesEl, lastEl, stage);
      ui = { key, facesEl, lastEl, stage, cur: { s, o }, stageKey: '', inst: null, watcher: null, sel: { i: -1 }, early: [], flashI: -1, flashAt: -1e9, revealI: -1, revealAt: -1e9 };
    }
    ui.cur = { s, o };
    if (ui.sel.i !== s.i) ui.sel = { i: s.i, num: null, ch: null, lv: null };
    if (s.last && o.fresh && !fresh && ui.flashI !== s.last.i) { ui.flashI = s.last.i; ui.flashAt = now(); } // 新しく届いた失敗だけ落書きを描く動きを見せる
    if (s.phase === 'play' && o.fresh && !fresh && ui.revealI !== s.i) { ui.revealI = s.i; ui.revealAt = now(); } // 命令が届いたのを見た画面だけ、割り箸の答え合わせを見せる
    draw();
    ui.watcher?.w.redraw?.(); // 「この人を隠す」を切り替えたとき、描いている途中の丸を消す・出す
  },
};

// CPU の結果に見せる数（できた・できなかったに合う数）
function cpuValue(id, lv, ok) {
  const r = Math.random();
  switch (id) {
    case 'pittari': { const tol = pittari.lv[lv].tol; const d = ok ? Math.round((r * 2 - 1) * tol) : Math.round((tol + 50 + r * 900) * (r < 0.5 ? -1 : 1)); return 10000 + d; }
    case 'maru': { const need = maru.lv[lv].need; return ok ? Math.min(100, need + Math.round(r * (100 - need))) : Math.max(30, need - 1 - Math.round(r * 25)); }
    case 'meoshi': { const w = Math.round(meoshi.lv[lv].w * 100); return ok ? Math.round(r * w) : w + 1 + Math.round(r * 25); }
    case 'kioku': { const len = kioku.lv[lv].len; return ok ? len : Math.floor(r * len); }
    case 'renda': { const need = renda.lv[lv].need; return ok ? need + Math.round(r * 6) : need - 1 - Math.round(r * 8); }
    case 'don': { const lim = don.lv[lv].lim; return ok ? 180 + Math.round(r * (lim - 180)) : r < 0.3 ? -1 : lim + 10 + Math.round(r * 300); }
    default: return 0;
  }
}
