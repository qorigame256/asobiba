// unverified-1203-view.html から読む（公開しない）。2026-12-03 午後・12-04 の Codex の点検の直しのうち、部屋では作りにくい局面を手で作って描かせ、
// 見立てどおりかをページの中で確かめる。終わったら window.__done = true、結果は window.__result、見立てと違えば window.__error（NG で始まる文）。
// 使い方: プロジェクトのフォルダを確認用サーバーで出し（node tools/serve.js 0 .）、<URL>/tools/probes/unverified-1203-view.html?case=<名前> を開く
//   （まとめて流すのは tools/probes/unverified-1203.mjs。1つだけなら node tools/probes/unverified-1203-view.mjs --run <名前> --out <フォルダ>）。
//   wanage-steal … 輪投げ: 3人が同じ棒に続けてかけ、2つ目の輪が飛んでいる間に3つ目の局面が届く（早送りの CPU）。2つ目の輪の横取りの点が、
//     その下の輪の人（1人目）の札から飛ぶ（札に fly-hit が付く）。3人目の札からではない（2026-12-03 の Codex の点検。wanage.js の landed）
//   tb-cover2 … ためてビーム（かばいガード・4人）: 2人が同じ人をかばってビームを防ぐ → ためが増えた2人ともへ光の粒（1人5粒）が飛び、
//     2人とも「ため」の数は粒が着くまで前の数（.tbm-swap）（2026-12-04。tamebeam.js の dots(g, q)）
//   ou-finger … 王様ゲーム: 自分が「一筆で丸」を描く番に、1本目の指で描いている間に2本目の指を置いて離しても終わらない（1本目を離すと終わる）（2026-12-04。ousama.js の pid）
//   ou-hide … 王様ゲーム: 描いている人を「この人を隠す」にすると、見ている画面の丸が消え、隠している間に届いた線も描かない（2026-12-04。ousama.js の watch の hid・redraw）
//   oekaki-rebuild … お絵描き当て: 描いている途中で盤が作り直されたあと、新しい盤で描いた線を送る区切りが二重にならない（0.5秒ごとのまま）（2026-12-03。oekaki.js の hookPen の isConnected）
//   danmaku-star … 弾幕回避（やられたら砲台・4人）: 右端（0.97）で撃った大砲の ★ を、盤からはみ出さないよう大砲の左に付ける（2026-12-04。danmaku.js の drawGuns）
import wanage from '../../app/js/games/wanage.js';
import tamebeam from '../../app/js/games/tamebeam.js';
import ousama from '../../app/js/games/ousama.js';
import oekaki from '../../app/js/games/oekaki.js';
import danmaku from '../../app/js/games/danmaku.js';

const NAMES = ['あなた', 'ピコ', 'ハナ', 'ゴロ'];
const root = document.getElementById('board');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const baseO = (more) => ({ me: 0, fresh: true, canMove: false, names: NAMES, away: [], sub: null, cpu: null, hidden: null, onMove() {}, stream() {}, ...more });
const ng = (msg, r) => { throw new Error('NG ' + msg + ' ' + JSON.stringify(r)); };
const ink = (c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++; return n; };

const CASES = {
  async 'wanage-steal'() {
    const s0 = wanage.init(3, 11, { rules: { rounds: 3 } });
    const toss = (s) => {
      const p = [0, 1, 2].find((q) => wanage.canAct(s, q));
      const n = wanage.apply(s, { p, t: 'toss', n: s.k, sx: 5000, x: 5000, y: 10000 }); // まん中の手前の棒（PEGS[1]）
      if (!n) throw new Error('手が通らない');
      return n;
    };
    const s1 = toss(s0), s2 = toss(s1), s3 = toss(s2);
    const owners = s3.stacks[1].slice();
    const hits = [];
    new MutationObserver((ms) => {
      for (const m of ms) if (m.target.classList?.contains('fly-hit') && !hits.includes(m.target)) hits.push(m.target);
    }).observe(root, { subtree: true, attributes: true, attributeFilter: ['class'] });
    wanage.render(root, s1, baseO({ fresh: false }));
    await sleep(300);
    wanage.render(root, s2, baseO()); // 2つ目の輪が飛び始める
    await sleep(200);
    wanage.render(root, s3, baseO()); // 飛んでいる間に3つ目が届く → 2つ目はすぐ止まる（landed）
    await sleep(800);
    const idx = hits.map((h) => [...h.parentElement.children].indexOf(h));
    const r = { owners, stealFrom: s2.last.from, flyHitChips: idx };
    if (idx[0] !== owners[0]) ng('横取りの点が下の輪の人の札から飛んでいない', r);
    return r;
  },
  async 'tb-cover2'() {
    const seq = (s, rounds) => rounds.reduce((a, picks, k) => picks.reduce((b, [p, act, to]) => {
      const c = tamebeam.apply(b, to === undefined ? { p, t: 'act', r: k + 1, a: act } : { p, t: 'act', r: k + 1, a: act, to });
      if (!c) throw new Error(`手が通らない: ${k + 1}回目 ${p} ${act} ${to ?? ''}`);
      return c;
    }, a), s);
    const ALL4 = [[0, 'charge'], [1, 'charge'], [2, 'charge'], [3, 'charge']];
    const s = seq(tamebeam.init(4, 5, { rules: { cover: true } }), [ALL4, [[0, 'charge'], [1, 'cover', 0], [2, 'cover', 0], [3, 'beam', 0]]]);
    const L = s.last; // 最後の回のまとめ（tamebeam.js の apply）
    let dots = 0;
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('tbm-dot')) dots++; }).observe(root, { subtree: true, childList: true });
    tamebeam.render(root, s, baseO());
    await sleep(100);
    const swap = [1, 2].map((p) => !!root.querySelector(`.tb-player[data-p="${p}"] .tbm-swap`));
    await sleep(2500);
    const r = { gain: L.gain, ev: L.ev.map((e) => e.kind + (e.by !== undefined ? ':' + e.by : '')), dots, swapBeforeLand: swap };
    if (!(L.gain?.includes(1) && L.gain?.includes(2))) ng('局面で2人ともためが増えていない（作った局面の誤り）', r);
    if (dots !== 10 || !swap.every(Boolean)) ng('粒が2人ともへ飛んでいない', r);
    return r;
  },
  async 'ou-finger'() {
    const { s, seed } = orderFor(0, 0);
    const sent = [];
    ousama.render(root, s, baseO({ canMove: true, onMove: (m) => sent.push(m), stream: () => {} }));
    await sleep(2500);
    const c = root.querySelector('canvas');
    if (!c) ng('描く紙が無い', { seed, phase: s.phase });
    const rc = c.getBoundingClientRect();
    const P = (id, t, a) => c.dispatchEvent(new PointerEvent(t, { pointerId: id, clientX: rc.left + rc.width * (0.5 + 0.3 * Math.cos(a)), clientY: rc.top + rc.height * (0.5 + 0.3 * Math.sin(a)), bubbles: true, isPrimary: id === 1, pointerType: 'touch' }));
    P(1, 'pointerdown', 0);
    for (let i = 1; i <= 12; i++) { await sleep(30); P(1, 'pointermove', (i / 24) * 2 * Math.PI); }
    P(2, 'pointerdown', Math.PI); // 2本目の指
    await sleep(30);
    P(2, 'pointermove', Math.PI + 0.3);
    await sleep(30);
    P(2, 'pointerup', Math.PI + 0.3); // 2本目を離す
    await sleep(1300);
    const afterSecond = sent.filter((m) => m.t === 'done').length;
    for (let i = 13; i <= 24; i++) { await sleep(30); P(1, 'pointermove', (i / 24) * 2 * Math.PI); }
    P(1, 'pointerup', 2 * Math.PI);
    await sleep(1300);
    const r = { seed, doneAfterSecondFinger: afterSecond, doneAfterFirst: sent.filter((m) => m.t === 'done').map((m) => m.v) };
    if (afterSecond) ng('2本目の指を離したら終わった', r);
    if (r.doneAfterFirst.length !== 1) ng('1本目の指を離しても終わらない（作った局面の誤り）', r);
    return r;
  },
  async 'ou-hide'() {
    const { s, seed } = orderFor(0, 1); // 描くのは席0、見るのは席1
    ousama.render(root, s, baseO({ me: 1 }));
    await sleep(2500);
    const c = root.querySelector('canvas');
    if (!c) ng('見る紙が無い', { seed });
    const ring = (from, to) => Array.from({ length: to - from }, (_, j) => { const a = ((from + j) / 24) * 2 * Math.PI; return [Math.round(999 * (0.5 + 0.3 * Math.cos(a))), Math.round(999 * (0.5 + 0.3 * Math.sin(a)))]; }).flat();
    ousama.onStream({ e: 'go', i: 0 }, 0);
    ousama.onStream({ e: 'pts', a: ring(0, 10), i: 0 }, 0);
    await sleep(300);
    const shown = ink(c);
    ousama.render(root, s, baseO({ me: 1, fresh: false, hidden: { 0: true } })); // 「この人を隠す」
    await sleep(200);
    const c2 = root.querySelector('canvas');
    const hiddenNow = ink(c2);
    ousama.onStream({ e: 'pts', a: ring(10, 20), i: 0 }, 0); // 隠している間に届いた線
    await sleep(300);
    const hiddenLater = ink(c2);
    const r = { seed, sameCanvas: c === c2, inkShown: shown, inkAfterHide: hiddenNow, inkAfterMore: hiddenLater };
    if (!shown) ng('隠す前の丸が描かれていない（作った局面の誤り）', r);
    if (hiddenNow || hiddenLater) ng('隠しても丸が見えている', r);
    return r;
  },
  async 'oekaki-rebuild'() {
    const s = oekaki.init(2, 7, { rules: {} });
    const sent = [];
    const o = baseO({ canMove: true, onMove: (m) => sent.push([performance.now(), m]) });
    oekaki.render(root, s, o);
    await sleep(500);
    const c1 = root.querySelector('canvas.drawing');
    if (!c1) ng('描く紙が無い', { phase: s.phase, turn: s.turn });
    const P = (c, t, x, y) => { const r = c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent(t, { pointerId: 1, clientX: r.left + x * r.width, clientY: r.top + y * r.height, bubbles: true, isPrimary: true })); };
    P(c1, 'pointerdown', 0.2, 0.2); // 1本目: 離さないうちに盤が作り直される
    for (let i = 1; i <= 4; i++) { await sleep(50); P(c1, 'pointermove', 0.2 + i * 0.03, 0.2); }
    await sleep(250);
    root.innerHTML = '';
    oekaki.render(root, s, { ...o, fresh: false }); // 盤を作り直す
    await sleep(100);
    const c2 = root.querySelector('canvas.drawing');
    const t0 = performance.now();
    P(c2, 'pointerdown', 0.1, 0.6); // 2本目: 新しい盤で 2.6秒なぞってから離す
    for (let i = 1; i <= 52; i++) { await sleep(50); P(c2, 'pointermove', 0.1 + (i % 26) * 0.03, 0.6 + Math.floor(i / 26) * 0.1); }
    P(c2, 'pointerup', 0.1, 0.8);
    await sleep(300);
    const lines = sent.filter(([t, m]) => t >= t0 && m.t === 'line').map(([t]) => Math.round(t - t0));
    const gaps = lines.slice(1).map((t, i) => t - lines[i]).slice(0, -1); // 最後（離したとき）の区切りは数えない
    const r = { newCanvas: c1 !== c2, sends: lines, minGap: Math.min(...gaps) };
    if (!r.newCanvas) ng('盤が作り直されていない（作った局面の誤り）', r);
    if (lines.length < 4 || r.minGap < 350) ng('区切りが二重に送られている', r);
    return r;
  },
  async 'danmaku-star'() {
    let s = danmaku.init(4, 3, { rules: { turret: 'on' } });
    const ap = (m) => { const n = danmaku.apply(s, m); if (!n) throw new Error('手が通らない ' + JSON.stringify(m)); s = n; };
    ap({ p: -1, t: 'go' });
    ap({ p: 1, t: 'hit', ms: 1000, k: 0 });
    ap({ p: 1, t: 'shot', x: 0.97, ms: 4500, k: 0 });
    ap({ p: 2, t: 'hit', ms: 5000, k: 0, by: 1 });
    const stars = [];
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, x, y, ...a) {
      if (typeof t === 'string' && t.startsWith('★')) stars.push({ t, x: Math.round(x), align: this.textAlign, cw: Math.round(this.canvas.getBoundingClientRect().width), w: this.canvas.width });
      return orig.call(this, t, x, y, ...a);
    };
    danmaku.render(root, s, baseO());
    await sleep(1500);
    const st = stars[stars.length - 1];
    const r = { downBy: s.downBy, star: st ?? null, count: stars.length };
    if (!st) ng('★ が描かれていない（作った局面の誤り）', r);
    const k = Math.min(st.cw, st.w);
    if (st.align !== 'right' || st.x > 0.97 * k) ng('右端の大砲の ★ が大砲の右（盤の外）に付いている', r);
    if (st.x < 0.5 * k) ng('★ の位置がおかしい', r);
    return r;
  },
};

// 王様ゲーム（3人）: 席 target が「一筆で丸」を命令される局面を、くじの種を変えて探す（王様は target でない人・me でない人）
function orderFor(target, me) {
  for (let seed = 1; seed < 500; seed++) {
    const s0 = ousama.init(3, seed, { rules: {} });
    const king = s0.kings[0];
    const ch = s0.cands[0].indexOf('maru');
    if (king === target || king === me || ch < 0) continue;
    const s = ousama.apply(s0, { p: king, t: 'order', i: 0, num: s0.nums[0][target], ch, lv: 0 });
    if (s && s.phase === 'play' && s.order.target === target) return { s, seed };
  }
  throw new Error('局面が作れない');
}

const name = new URLSearchParams(location.search).get('case');
document.getElementById('title').textContent = name;
(async () => {
  try {
    if (!CASES[name]) throw new Error('知らない名前: ' + name);
    window.__result = await CASES[name]();
  } catch (e) {
    window.__error = String(e?.message ?? e);
  }
  window.__done = true;
})();
