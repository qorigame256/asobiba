// 速さの線の名前・エアホッケーの流し直しの暗さ・数字つなぎの入れ物の名前の確かめ（2027-01-02）。
//   names … 早押しの速さの線（party.js の speedLine）の名前が、5〜10人（10文字の名前）で、全員がほとんど同じ速さ（0.3秒以内）でも1つも重ならず、画面と線の目盛りにもかからないか。
//           並べ方のちがう5本で、乱数で28通りずつ（names は 幅320・390・1280、names-yoko は横向き）。4人以下は、段が4つまでの前の形のままか
//   every … 同じことを、速さの線を使う23本ぜんぶで4通りずつ。横向き（帯広告のあるときも）では、札の上から線の下までが画面に入るか
//   replay … エアホッケーの流し直し（決まった瞬間をもう一度）で、暗くなるのは盤の形の中だけで、◀◀ の印も盤の中にあるか。人数・席（盤の向き）・じゃまブロック・ゴールの広さ・パック2つ・画面の幅を変えて見る
//   tsunagi … 数字つなぎ早解きの名前の札が、ほかの早解き（一筆書き）と同じ形で、盤・線・ボタン・ふりかえりがその下に崩れずに並ぶか。的の早押しの札は1列の形のままか
//   使い方: node tools/run-checks.mjs tools/probes/waku0102-g.mjs [names names-yoko every replay tsunagi]
//     遊びを絞る: IDS="michi oxquiz" ／ 絵を残す: SHOTS=1 ／ ほかの版を測る: APP=<app のフォルダ> ／ 4人以下の四角を全部書き出す（前の版と比べる）: FEW_OUT=<ファイル>
import fs from 'node:fs';
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
const NIM = { game: 'nim', args: ['--guests', '0', '--cpus', '1', ...APP], max: 120 }; // 自分の番で止まる石取りの部屋に、ほかの遊びを描く
export const checks = { names: NIM, 'names-yoko': NIM, every: NIM, replay: NIM, tsunagi: NIM };
export default kit({ names: (c) => names(c, SIZES.slice(0, 3)), 'names-yoko': (c) => names(c, SIZES.slice(3)), every, replay, tsunagi });

const LONG = Array.from({ length: 10 }, (_, i) => `なまえのながいひと${'一二三四五六七八九十'[i]}`); // 10文字
const CHOICE = 'oxquiz kage kanjiplus ooi eitango iroji kirigami nazo oto sakkaku tenkai atodashi'.split(' '); // 選択肢を押す早押し
const LINE = 'goji oxquiz mannaka kage kanjiplus ooi eitango iroji karuta kirigami nazo oto sakkaku tenkai atodashi flags suretsu kanji anzan michi hitogomi hiyoko nukekazu'.split(' ');
// iPhone の字（ヒラギノ）は、かなも全角の幅。Windows の Yu Gothic UI はかなが約2割狭く、重なりが少なく出るので、幅の同じ字体で測る（yoko-choices.mjs と同じ）
const KANA = [['100 500', 'Regular'], ['600 900', 'Bold']].map(([w, f]) => `@font-face{font-family:"Hiragino Sans";src:local("Yu Gothic ${f}");font-weight:${w}}`).join('');
const PICK = (def) => process.env.IDS?.split(' ') ?? def;

// 石取りの盤を借りて、時計を止める（stop = false なら動かしたまま）
async function begin(ctx, stop = true) {
  await grabState(ctx.host, 'nim'); await startGame(ctx);
  await waitFor(ctx.host, () => !!window.__s, null, 20000);
  await ctx.sleep(2500); // 始まりの「スタート！」が消えてから
  await q(ctx.host, async (stop) => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    window.__t = 1e6;
    if (stop) for (const c of [performance, Date]) c.now = () => window.__t;
    const orig = GAMES.nim.render;
    GAMES.nim.render = function (...a) { if (!window.__lent) return orig.apply(this, a); };
    window.__lent = true;
    window.__kept = {};
  }, stop);
  await ctx.host.addStyleTag({ content: `${KANA}*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;transition:none!important}.sl-pin{animation:none!important}` }); // 点が大きくなる途中で測ると、名前の四角も縮んでいる
  await q(ctx.host, () => Promise.all(['400', '700'].map((w) => document.fonts.load(`${w} 16px "Hiragino Sans"`, 'あ'))).then(() => 1));
}
async function resize({ host, sleep }, [width, height, ad = 0], { big = false, skin = '' } = {}) {
  await host.setViewportSize({ width, height });
  await q(host, ([b, a, k]) => { const d = document.documentElement; d.classList.toggle('big-text', b); d.style.setProperty('--ad-h', `${a}px`); if (k) d.dataset.skin = k; else delete d.dataset.skin; }, [big, ad, skin]);
  await sleep(200);
}

// 答え合わせの場面を、決めた速さ（times。null は正解しなかった人）で描いて測る（ページの中で動く）
async function drawIn({ id, times, names, seed }) {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const G = GAMES[id], box = document.getElementById('board'), n = times.length, rules = Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def]));
  const o = { cpu: [], sub: [], away: [], ...window.__o, rules, hidden: [], canMove: true, me: 0, watching: false, fresh: false, stream: () => 0, onMove: () => 0, names: names.slice(0, n) };
  const put = (s, m) => (m && G.apply(s, m)) || s, referee = (s) => put(s, { p: -1, ...(G.referee(s)?.move ?? {}) });
  document.getElementById('screen-play').dataset.game = id;
  const open = () => { // CPU どうしで答えて、答え合わせまで
    let x = seed;
    Math.random = () => (x = (x * 16807) % 2147483647) / 2147483647; // どの版でも同じ答えになるように
    let s = G.init(n, seed, { rules });
    s = put({ ...s, q: -1 }, { p: -1, ...G.referee(s).move });
    G.render(box, s, o);
    for (let k = 0; k < 60 && s.phase === 'open'; k++) for (let p = 0; p < n; p++) { window.__t += 400; const m = G.cpu?.(s, p, rules, 0); s = (m && G.apply(s, { p, ...m })) || s; }
    if (s.phase === 'open') s = referee(s);
    if (s.phase !== 'shown') throw new Error(`${id}: 答え合わせにならない（${s.phase}）`);
    return s;
  };
  const s = structuredClone(window.__kept[`${id}:${n}:${seed}`] ??= open());
  if (id === 'flags') s.last = s.last.map((r, p) => ({ ...r, ok: times[p] !== null, ms: times[p] ?? r.ms }));
  else if (id === 'anzan') { const right = s.qs[s.q].reduce((a, b) => a + b, 0); s.ans = times.map((ms) => ({ v: ms === null ? right + 1 : right, ms: ms ?? 900 })); }
  else s[id === 'karuta' ? 'got' : 'solved'] = times.slice();
  G.render(box, s, o);
  for (let i = 0; i < 2; i++) await new Promise((r) => { requestAnimationFrame(r); });
  const r = (e) => e.getBoundingClientRect(), axis = box.querySelector('.sl-axis'), nm = [...axis.querySelectorAll('.sl-nm')], ticks = [...axis.querySelectorAll('.sl-tick')];
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
  if (nm.some((e) => r(e).width < 20 || r(e).height < 11)) throw new Error('名前の四角が縮んでいる');
  const R = nm.map(r), T = ticks.map(r), A = r(axis), over = [], out = [];
  R.forEach((a, i) => {
    for (let j = i + 1; j < R.length; j++) if (hit(a, R[j])) over.push([i, j]);
    if (T.some((t) => t.width && hit(a, t))) over.push([i, '目盛り']);
    if (a.left < -0.5 || a.right > innerWidth + 0.5 || a.left < A.left - 28.6 || a.right > A.right + 28.6 || a.top < A.top - 0.5) out.push(i);
  });
  const root = box.querySelector(':scope > .kj-wrap') ?? box, seen = (e) => r(e).height > 1 && getComputedStyle(e).visibility !== 'hidden', flat = (e) => (getComputedStyle(e).display === 'contents' ? [...e.children].flatMap(flat) : [e]);
  const parts = [...root.children].filter((e) => !e.matches('.cc-opps')).flatMap(flat).filter(seen).map(r);
  const px = (v) => Math.round(v * 100) / 100;
  return {
    重なり: over, はみ出し: out, 人: nm.length, 高さ: px(A.height), 段が6つ: axis.classList.contains('tall'), 線の幅: px(A.width),
    切れた名前: nm.filter((e) => e.scrollWidth > e.clientWidth + 1).length, 横のはみ出し: document.documentElement.scrollWidth - innerWidth,
    離れ: px(Math.max(0, ...nm.map((e) => { const p = r(e.parentNode), b = r(e); return Math.max(b.left - p.right, p.left - b.right); }))),
    全体: px(Math.max(...parts.map((b) => b.bottom)) - Math.min(...parts.map((b) => b.top))),
    四角: [...axis.querySelectorAll('*')].map((e) => { const b = r(e); return [b.left - A.left, b.top - A.top, b.width, b.height].map(px); }),
  };
}
const draw = (p, a) => q(p, drawIn, a);

// 速さの並び。tight: 全員が 0.3秒以内 ／ two: 2つのかたまり ／ loose: ばらばら
const rnd = (seed) => { let r = seed * 7919 + 13; return () => (r = (r * 16807) % 2147483647) / 2147483647; };
function timesOf(kind, n, seed) {
  const r = rnd(seed), base = 300 + r() * 6000, far = base + 800 + r() * 5000;
  return Array.from({ length: n }, () => Math.round(kind === 'tight' ? base + r() * 300 : kind === 'two' ? (r() < 0.5 ? base : far) + r() * 200 : 300 + r() * 9000));
}
const SIZES = [[320, 568], [390, 844], [1280, 800], [734, 342], [844, 390]];

async function names(ctx, sizes) {
  const { host, ok, shot } = ctx; await begin(ctx);
  const few = {};
  for (const size of sizes) {
    await resize(ctx, size);
    for (const id of PICK(['oxquiz', 'kanjiplus', 'flags', 'michi', 'suretsu'])) { // 横向きの並べ方がちがう5本: 線が右の列・左の列・せまい左の列・絵の右・数を打つ
      const label = `${id}（${size.join('x')}）`, bad = [], old = [];
      let six = 0, cut = 0, away = 0;
      for (let i = 0; i < 28; i++) {
        const n = i < 14 ? 10 : 5 + (i % 6), kind = ['tight', 'tight', 'two', 'loose'][i % 4], v = await draw(host, { id, names: LONG, seed: 40, times: timesOf(kind, n, i + size[0]) });
        six += v.段が6つ; cut += v.段が6つ ? v.切れた名前 : 0; away = Math.max(away, v.離れ);
        if (v.重なり.length || v.はみ出し.length || v.人 !== n || v.横のはみ出し > 0) bad.push({ kind, n, 重なり: v.重なり, はみ出し: v.はみ出し, 線の幅: v.線の幅 });
        if (process.env.SHOTS && i < 2) await shot(host, `names-${id}-${size[0]}-${i}`, { full: true });
      }
      ok(`5〜10人の速さの線の名前が、1つも重ならず画面に入る: ${label}（28通り）`, !bad.length, bad.slice(0, 4));
      const five = [];
      for (let i = 0; i < 12; i++) { // ちょうど5人（2027-01-02。6人からにしていて、5人が近い速さだと必ず重なった）
        const v = await draw(host, { id, names: LONG, seed: 60, times: [...timesOf('tight', 5, 900 + i + size[0]), ...(i % 2 ? [null, null] : [])] });
        if (v.重なり.length || v.はみ出し.length || v.人 !== 5 || v.横のはみ出し > 0) five.push({ i, 重なり: v.重なり, はみ出し: v.はみ出し, 線の高さ: v.高さ });
      }
      ok(`ちょうど5人がほとんど同じ速さでも、重ならない: ${label}（12通り）`, !five.length, five.slice(0, 4));
      console.log(`      ${label}: 段が6つになった ${six}/28・そのとき「…」で切れた名前 ${cut}・点から横にいちばん離れた名前 ${Math.round(away)}px`);
      for (let n = 1; n <= 4; n++) for (const kind of ['tight', 'loose']) for (let i = 0; i < 2; i++) {
        const v = await draw(host, { id, names: LONG, seed: 90, times: [...timesOf(kind, n, 500 + i + n * 10 + size[0]), null] });
        few[`${label}・${n}人・${kind}・${i}`] = { 四角: v.四角, 重なり: v.重なり };
        if (v.段が6つ || ![80, 92].includes(v.高さ)) old.push([n, kind, v.高さ]);
      }
      ok(`4人までは、段が4つまでのまま: ${label}（16通り）`, !old.length, old);
    }
  }
  if (process.env.FEW_OUT) fs.writeFileSync(process.env.FEW_OUT, JSON.stringify(few));
}

async function every(ctx) {
  const { host, ok } = ctx; await begin(ctx);
  for (const size of [...SIZES.slice(0, 2), [667, 375], [667, 375, 50], [734, 342], [844, 390]]) {
    const land = size[0] > size[1], room = size[1] - (size[2] ?? 0) - 5; // 上に 4px あけて送るので
    await resize(ctx, size);
    const bad = [], low = [], tall = [];
    for (const id of PICK(LINE)) {
      for (const [i, n] of [10, 9, 8, 7, 6, 5].entries()) {
        const times = [...timesOf('tight', n, i + size[0]), ...Array(10 - n).fill(null)]; // ほかの人は、正解しなかった
        const v = await draw(host, { id, names: LONG, seed: 70 + i, times }); // 難読漢字と英単語クイズは、同じ問題のままでは線を作り直さない
        if (v.重なり.length || v.はみ出し.length || v.人 !== n || v.横のはみ出し > 0) bad.push({ id, 正解: n, 人: v.人, 重なり: v.重なり, はみ出し: v.はみ出し, 横のはみ出し: v.横のはみ出し });
        if (land && v.高さ > 92) low.push({ id, 正解: n, 線の高さ: v.高さ });
        if (land && !size[2] && v.全体 > room && CHOICE.includes(id)) tall.push({ id, 正解: n, 全体: v.全体, 画面: room });
        if (land && v.全体 > room) console.log(`      画面に入り切らない: ${id}（${size.join('x')}・正解 ${n}人）${v.全体}px／${room}px`);
      }
    }
    ok(`どの遊びでも、名前が重ならない（${size.join('x')}）`, !bad.length, bad.slice(0, 6));
    if (land) ok(`どの遊びでも、横向きの線の高さは段が4つのとき（92px）まで（${size.join('x')}）`, !low.length, low);
    if (land && !size[2]) ok(`選択肢の早押しの答え合わせは、正解が5〜10人でも横向きの画面に入る（${size.join('x')}）`, !tall.length, tall);
  }
}

/* ---------- エアホッケーの流し直し ---------- */
// 盤だけを、ほかの席を CPU にしたオンラインの形で出し、席 to のゴールへ入れて、流し直しの途中の絵を測る。中の状態は、別の名前（?hk）で読んだ hockey.js に1行足して出す
async function playBack({ rules, me, to, width, keep }) {
  const H = (await import(new URL('js/games/hockey.js?hk', location.href).href)).default, n = H.seatCount(rules);
  document.getElementById('hk-box')?.remove();
  const box = document.createElement('div'), root = document.createElement('div'), P = CanvasRenderingContext2D.prototype, { fillText } = P;
  box.id = 'hk-box';
  box.style.cssText = `position:fixed;inset:0;z-index:99999;background:var(--bg);padding:8px;width:${width}px;box-sizing:border-box`;
  box.append(root); document.body.append(box);
  let mark = null, dark = 0;
  P.fillText = function (t, x, y, ...m) { if (t === '◀◀' && this.canvas.closest('#hk-box')) { const v = this.measureText(t); mark = { l: x - v.actualBoundingBoxLeft, r: x + v.actualBoundingBoxRight, t: y - v.actualBoundingBoxAscent, b: y + v.actualBoundingBoxDescent }; } return fillText.call(this, t, x, y, ...m); };
  const others = Array.from({ length: n }, (_, p) => p).filter((p) => p !== me);
  const game = H.mount(root, { mode: 'online', status: document.createElement('div'), me, names: others.map(String).concat('x'), rules, send: () => 0, isHost: true, cpuSeats: () => others, onOver: () => 0 });
  const h = globalThis.__hk, { st, T, view } = h, cv = root.querySelector('canvas'), ctx = cv.getContext('2d'), d = cv.width / view.w;
  const g = T.geo, a = ((90 + (g?.step ?? 0) * to) * Math.PI) / 180, u = g ? { x: Math.cos(a), y: Math.sin(a) } : { x: 0, y: to ? -1 : 1 };
  // 席 to のゴールの前を空けて（マレットは横へどけておく）、まん中の近くに止めたパックを、そこへ打ち込む。始まってから打ち込むまで、CPU に打たせない（先に入ると、流し直しが2つ続く）
  const at = (r, side) => (g ? { x: u.x * r - u.y * side, y: u.y * r + u.x * side } : { x: 0.5 + side, y: T.h / 2 + u.y * r }), aside = (ms, until = () => false, still = false) => new Promise((done) => {
    const t0 = performance.now(), f = () => { for (const m of st.mallets) Object.assign(m, at(0.1, -0.4), { vx: 0, vy: 0 }); if (still) st.pucks.forEach((q, i) => Object.assign(q, at(0.15, i ? -0.2 : 0.08), { vx: 0, vy: 0, ox: 0, oy: 0 })); if (until() || performance.now() - t0 > ms) done(performance.now() - t0); else requestAnimationFrame(f); };
    f();
  });
  const grab = () => ctx.getImageData(0, 0, cv.width, cv.height).data;
  await aside(1300, undefined, true);
  const plain = grab();
  Object.assign(st.pucks[0], { vx: u.x * 1.6, vy: u.y * 1.6 });
  await aside(3000, () => h.replay);
  const t0 = h.replay?.t0; // 流し始め（1.2秒つづく）。0.4秒たった所の絵を撮る
  await aside(3000, () => !h.replay || performance.now() - t0 > 400);
  const on = h.replay, data = grab();
  const t1 = performance.now(); // 重さ: 流し直しを 200回描いて、1回あたりの時間（ms）
  for (let i = 0; i < 200 && !keep; i++) h.drawReplay(t0 + 600); // 絵を残すときは、重ね塗りで真っ黒にならないよう測らない
  grab();
  const cost = Math.round(((performance.now() - t1) / 200) * 1000) / 1000;
  // 盤の形（見ている向きのまま。席の数だけ回しても同じ形）からの離れ（中が負）。px で
  const far = (x, y) => (g ? Math.max(...Array.from({ length: 2 * g.n }, (_, k) => { const b = ((90 - g.step / 2 + (g.step / 2) * k) * Math.PI) / 180; return (x - view.w / 2) * Math.cos(b) + (y - view.h / 2) * Math.sin(b) - g.A * view.s; })) : Math.max(-x, x - view.w, -y, y - view.h));
  const lum = (D, i) => 0.2126 * D[i] + 0.7152 * D[i + 1] + 0.0722 * D[i + 2], rate = [];
  let spill = 0, outside = 0;
  for (let y = 1; y < view.h; y += 2) for (let x = 1; x < view.w; x += 2) {
    const i = (Math.round(y * d) * cv.width + Math.round(x * d)) * 4, f = far(x, y);
    if (f > view.s * 0.06) { outside++; if (data[i + 3] > 8) spill++; } // ゴールの口の光りと、入るパックの分だけ外へ出てよい
    else if (f < -view.s * 0.03 && f > -view.s * 0.06) rate.push(lum(data, i) / lum(plain, i)); // 縁のすぐ内側を1周
  }
  rate.sort((a, b) => a - b);
  const out = { 流れた: !!on, 暗くする: on?.dim, 盤の外の点: outside, 外で色の付いた点: spill, 縁の内側の明るさ: [0.05, 0.5, 0.95].map((k) => Math.round(rate[Math.floor(rate.length * k)] * 100) / 100), 印: mark && Object.values(mark).map(Math.round), 印の外へのはみ出し: mark && Math.round(Math.max(far(mark.l, mark.t), far(mark.r, mark.t), far(mark.l, mark.b), far(mark.r, mark.b)) * 10) / 10, 幅: Math.round(view.w), 描く時間: cost };
  P.fillText = fillText;
  if (keep) { h.hold(); return out; }
  game.destroy(); box.remove();
  return out;
}
async function replay(ctx) {
  const { host, ok, shot } = ctx; await begin(ctx, false);
  await host.addStyleTag({ content: '#toast{display:none!important}' });
  await host.route('**/hockey.js?hk*', async (rt) => {
    const res = await rt.fetch({ url: rt.request().url().replace('?hk', '') }), t = await res.text(), at = '  function onlineRestart() {';
    if (t.split(at).length !== 2) throw new Error('hockey.js の差し込む所が無い');
    await rt.fulfill({ response: res, body: t.replace(at, `  globalThis.__hk = { get st() { return st; }, get T() { return T; }, view, get replay() { return replay; }, drawReplay, hold() { alive = false; cancelAnimationFrame(raf); } };\n${at}`) });
  });
  const CASES = [
    [{ players: 3 }, 0, 0, 374], [{ players: 3 }, 1, 2, 374], [{ players: 3, block: 'on', goal: 'wide' }, 2, 1, 320], [{ players: 4 }, 0, 2, 374], [{ players: 4, goal: 'wide' }, 1, 3, 320], [{ players: 4, block: 'on' }, 3, 0, 480],
    [{ players: 3, pucks: 2 }, 1, 0, 374], [{ players: 4, pucks: 2 }, 2, 1, 374], [{ players: 2 }, 0, 1, 374], [{ players: 2, block: 'on' }, 1, 0, 374], [{ players: 2, pucks: 2 }, 0, 0, 374],
  ];
  const out = [];
  for (const [i, [rules, me, to, width]] of CASES.entries()) {
    await resize(ctx, [width, 800], { skin: i % 2 ? 'yoru' : '' });
    const v = await q(host, playBack, { rules, me, to, width, keep: !!process.env.SHOTS }), label = `${rules.players}人・席${me}から見て席${to}のゴール・幅${width}${rules.block ? '・じゃまブロック' : ''}${rules.goal ? '・ひろいゴール' : ''}${rules.pucks ? '・パック2つ' : ''}`;
    out.push([label, v]);
    if (process.env.SHOTS) await shot(host, `replay-${i}`, { full: false });
    ok(`前提: 流し直しが流れた: ${label}`, v.流れた && v.暗くする === !rules.pucks && v.印 && (rules.players === 2 || v.盤の外の点 > 1000), v);
    ok(`盤の形の外は、暗くならない（透けたまま）: ${label}`, v.外で色の付いた点 === 0, v);
    ok(rules.pucks ? `パック2つでは、暗くしない: ${label}` : `盤の中は、縁のきわまで暗くなる: ${label}`, rules.pucks ? v.縁の内側の明るさ[0] > 0.8 : v.縁の内側の明るさ[2] < 0.8 && v.縁の内側の明るさ[0] > 0.5, v);
    ok(`◀◀ の印が盤の中にある: ${label}`, v.印の外へのはみ出し < -3, v);
  }
  console.log(`      流し直しを1回描く時間（ms）: ${out.map(([, v]) => v.描く時間).join(' ')}`);
  return out;
}

/* ---------- 数字つなぎ早解きの入れ物の名前 ---------- */
// 場面を描いて、部品の四角を測る。phase: ready よーい・open 遊ぶ（線を1本引いた形）・done 本当に全部なぞって解けたあと・shown 答え合わせ・end ふりかえり
async function puzzleIn({ id, phase, n, names }) {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href), G = GAMES[id], box = document.getElementById('board'), rules = Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def]));
  const o = { cpu: [], sub: [], away: [], ...window.__o, rules, hidden: [], canMove: true, me: 0, watching: false, fresh: false, stream: () => 0, onMove: () => 0, names: names.slice(0, n) };
  document.getElementById('screen-play').dataset.game = id;
  const put = (s, m) => (m && G.apply(s, m)) || s, next = (s) => put(s, { p: -1, ...(G.referee(s)?.move ?? {}) });
  const { pathsOf } = await import(new URL('js/games/tsunagi.js', location.href).href), answer = (s) => pathsOf(s.qs[s.q].p, s.qs[s.q].s, s.size);
  const solve = (s, p) => (id === 'tsunagi' ? put(s, { p, t: 'done', q: s.q, paths: answer(s), ms: 9000 + p * 1500 }) : s);
  let s = G.init(n, 7 + (window.__turn = (window.__turn ?? 0) + 1), { rules }); // 同じ問題だと、前になぞった線が残る
  if (phase !== 'ready') s = next(s);
  if (phase === 'shown' || phase === 'end') s = next(solve(solve(s, 0), 1));
  for (let i = 0; i < 40 && phase === 'end' && s.phase !== 'end'; i++) s = next(s);
  scrollTo(0, 0);
  box.replaceChildren();
  G.render(box, s, o);
  if (['open', 'done'].includes(phase) && id === 'tsunagi') { // 答えの線を、端から指でなぞる（open は1本だけ）
    o.onMove = (m) => { s = put(s, { p: 0, ...m }); G.render(box, s, o); };
    for (const path of Object.values(answer(s)).slice(0, phase === 'open' ? 1 : undefined)) {
      const svg = box.querySelector('.tg-board'), b = svg.getBoundingClientRect(), c = b.width / s.size;
      path.forEach((i, k) => svg.dispatchEvent(new PointerEvent(k ? 'pointermove' : 'pointerdown', { pointerId: 1, isPrimary: true, bubbles: true, cancelable: true, clientX: b.left + ((i % s.size) + 0.5) * c, clientY: b.top + (Math.floor(i / s.size) + 0.5) * c, buttons: 1 })));
      svg.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, isPrimary: true, bubbles: true }));
    }
  }
  const svg = box.querySelector('.tg-board');
  for (let i = 0; i < 3; i++) await new Promise((r) => { requestAnimationFrame(r); });
  const B = box.getBoundingClientRect(), r = (e) => { const b = e.getBoundingClientRect(); return [b.left - B.left, b.top - B.top, b.width, b.height].map((v) => Math.round(v * 10) / 10); };
  const chip = box.querySelectorAll('.cc-opps > *'), name = chip[1]?.querySelector('.cc-opp-name'), pt = chip[1]?.querySelector('.pt-score');
  return {
    場面: s.phase, 解けた: !!s.solved?.some((v) => v !== null), 入れ物: box.className, 札の段: r(box.querySelector('.cc-opps')), 札: [...chip].map(r), 名前の下に点: !!name && pt.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - 2,
    盤: svg && r(svg), 部品: [...(box.querySelector('.kj-wrap')?.children ?? box.children)].slice(1).map((e) => [e.getAttribute('class'), ...r(e)]), 線: svg?.querySelectorAll('path, polyline, line').length ?? 0,
    ボタン: [...box.querySelectorAll('.tg-btns button')].map(r), 横のはみ出し: document.documentElement.scrollWidth - innerWidth,
  };
}
async function tsunagi(ctx) {
  const { host, ok, shot } = ctx; await begin(ctx, false);
  const names = ['ホスト', '🤖ロボたろう', 'なまえのながいひと三', '🤖カラクリ'], out = {};
  for (const [size, look] of [[[390, 844], {}], [[320, 568], { skin: 'yoru', big: true }], [[1280, 800], {}], [[734, 342], {}]]) {
    await resize(ctx, size, look);
    const at = size.join('x'), get = (id, phase) => q(host, puzzleIn, { id, phase, n: 4, names }), mate = await get('hitofude', 'open'), aim = await get('targets', 'ready');
    for (const phase of ['ready', 'open', 'done', 'shown', 'end']) {
      const v = await get('tsunagi', phase);
      out[`${at} ${phase}`] = v;
      if (process.env.SHOTS) await shot(host, `tsunagi-${size[0]}-${phase}`, { full: true });
      ok(`数字つなぎの名前の札は、名前の下に点が来る形で、一筆書きと同じ高さ: ${phase}（${at}）`, v.名前の下に点 && v.札.length === 4 && v.札.every((c, i) => Math.abs(c[3] - mate.札[i][3]) < 0.2), [v.札, mate.札]);
      const P = v.部品, land = size[0] === 734 && v.盤, low = P.filter((e) => e[2] < v.札の段[1] + v.札の段[3] - 0.5);
      ok(`数字つなぎの部品が、札の下に崩れずに並ぶ: ${phase}（${at}）`, v.横のはみ出し <= 0 && !low.length && (land || P.every((e, i) => !i || !e[4] || e[2] >= P[i - 1][2] + P[i - 1][4] - 0.5)) && (['ready', 'end'].includes(phase) || v.盤[2] > 150) && (phase !== 'open' || v.ボタン.length === 2), v);
    }
    ok(`数字つなぎは、なぞると線が引け、全部つなぐと解ける（${at}）`, out[`${at} open`].線 === 1 && !out[`${at} open`].解けた && out[`${at} done`].線 > 2 && out[`${at} done`].解けた, [out[`${at} open`], out[`${at} done`]]);
    ok(`的の早押しの名前の札は、名前と点が横に並ぶ形のまま（${at}）`, aim.入れ物.split(' ').includes('tg') && !aim.名前の下に点, aim);
  }
  if (process.env.PX) console.log(JSON.stringify(out));
  return out;
}
