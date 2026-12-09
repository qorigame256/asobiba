// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-09 の4回目に確かめるもの（2026-11-24 の Codex の点検（c514775..fd4aaa7）の直しの残り）の play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1209.mjs。名前は np-watch・np-clue・nudge-three・hockey-ep・sumo-flag・hane-flag・iraira-finger・oto-leave）。
//   np-watch … node tools/play-two.mjs nanpure --rule size=6 --rule clue=false --guests 2 --script <この台本>（hook の写しで。UNV_CHECK=np-watch）
//     1 見ている人の完成の盤: ゲスト1が先に解いて、名前の札で部屋を作った人の盤を見る。部屋を作った人が残り1マスまで埋めたら、ゲスト1の画面で送りっぱなしの盤（stream）を
//       捨て始める（net.js の __drop）。部屋を作った人が最後のマスを埋めると、送りっぱなしの全部埋まった盤は届かず、完成の手だけが届く。そのときゲスト1の画面の盤
//       （作り直さない道。nanpure.js の render の先頭の ui.paintBoard と viewBoard の cur.s）が答えの盤に替わることを見る。
//     2 全部埋めたあとの直しの送り方: ゲスト2が2つのマスを入れ替えた形（W1 に W2 の答え・W2 に W1 の答え）で全部埋め、W1 を2つの数字で 90ms おきに12回書き換える。
//       部屋を作った人の画面に届いたゲスト2の送りっぱなしの盤の数が、0.4秒に1回の割合に収まる（直す前は書き換えるたびにすぐ送っていた）。
//       （まちがいが1マスだけだと、ほかの数字は「埋め終わった数字」になって押せないので、2マスを入れ替えて書き換える）
//   np-clue … node tools/play-two.mjs nanpure --rule size=6 --rule clue=true --guests 0 --cpus 1 --script <この台本>（UNV_CHECK=np-clue）
//     正しい数字を A に入れ、9秒後に A を消してすぐ B に正しい数字を入れる（同じ処理の中で。0.5秒ごとの数え直しの間に入るように）。正しい数字の数は同じだが、
//     入れた時点で時間でヒントの時計が0に戻るので、A を入れてから12秒の時点でまだヒントが出ていない。B を入れてから11.5秒で出ることも見る（時計そのものは動いている）。
//   nudge-three … node tools/play-two.mjs nanpure --guests 2 --no-start --script <この台本>（UNV_CHECK=nudge-three）
//     待合室で部屋を作った人が「📣 せかす」を押し、2秒後にゲスト1が準備OK を押す（下の段が作り直され、押せないボタンが新しく出る）。押してから10秒たったとき、
//     その時点で出ているボタン（押してから10秒の内に作り直されたもの）が押せるようになっていることを見る（main.js の nudgeButton の2つ目のタイマー）。
//   hockey-ep … node tools/play-two.mjs hockey --script <この台本>（hook の写しで。UNV_CHECK=hockey-ep）
//     「試合の番号を合わせてからマレットの位置を受け取る」。部屋を作った人が「もう一回」（onlineRestart。写しで globalThis.__hk に出した）を始め、ゲストの画面では始め直しの知らせ（k: restart）を捨てる。
//     A ゲストが新しい試合の番号の位置の知らせ（k: s）を初めて受け取ったとき、始め直し（onlineReset）のあとに部屋を作った人のマレットの動き（net.mt）が残っている。
//     B そのあと、前の試合の位置の知らせ（捨てる前に取っておいたもの）を渡しても、マレットの動きが変わらない。
//   sumo-flag・hane-flag … node tools/play-two.mjs sumo|hane --guests 0 --no-start --script <この台本>（UNV_CHECK=name-flag、UNV_NAME=sumo|hane）
//     ゲストの名前を国旗の絵文字で終わる名前（紙相撲は6字「あいうえお🇯🇵」・羽根つきは7字「あいうえおか🇯🇵」。どちらも名札の上限の字数ちょうど）にして入れ、
//     部屋を作った人の画面の canvas に描いた字（CanvasRenderingContext2D の fillText を包んで書き留める）に、その名前が切れずに出ること・国旗の半分だけの字が無いことを見る。
//   iraira-finger … node tools/play-two.mjs iraira --guests 0 --cpus 1 --script <この台本>（UNV_CHECK=iraira-finger）
//     指の番号つきの合図（PointerEvent）を盤に送る: 1本目で玉をつかむ → 2本目を動かしても玉は動かない → 2本目を離してもつかんだまま → 1本目を動かすと玉が動く。
//   oto-leave … node tools/play-two.mjs oto --guests 0 --cpus 1 --no-start --script <この台本>（UNV_CHECK=oto-leave）
//     音の読み込みと鳴らす所（Response の arrayBuffer・decodeAudioData・AudioBufferSourceNode の start）を包み、鳴った音のファイルの名前を書き留める。
//     1問目はそのまま聞き（手がかりのドと問題の音が鳴ることを見る）、2問目が出た直後に部屋を出る。出たあとに音当ての音（sounds/o_*.wav）が鳴らないことを見る（oto.js の ring の live）。
// hook の写しは unverified-1209.mjs が作る（net.js の __drop(msg, 渡す関数) と、hockey.js の globalThis.__hk）。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。ページの例外も数え、あれば NG にする。

const CHECK = process.env.UNV_CHECK;

export default async function (ctx) {
  const { host, guests } = ctx;
  const checks = {};
  const ok = (name, v, info) => {
    checks[name] = info === undefined ? !!v : [!!v, info];
    console.log(`${v ? 'OK' : 'NG'}  ${name}`);
    if (!v && info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1500));
  };
  const errs = [];
  const watchErr = (who, p) => p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  watchErr('ホスト', host);
  guests.forEach((g, i) => watchErr(`ゲスト${i + 1}`, g));
  const join = async (name) => { const g = await ctx.join(name); watchErr(name, g); return g; };
  const T = { 'np-watch': npWatch, 'np-clue': npClue, 'nudge-three': nudgeThree, 'hockey-ep': hockeyEp, 'name-flag': nameFlag, 'iraira-finger': irairaFinger, 'oto-leave': otoLeave }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, join, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);

// ゲームの render を包んで、最後に描いた局面と描き方を window.__s・window.__o に置く（ゲームのファイルは変えない）
const grabState = (p, id) => q(p, async (id) => {
  const { GAMES } = await import('./js/games/index.js');
  const g = GAMES[id];
  if (g.__grab) return;
  const orig = g.render;
  g.render = function (root, s, o) { window.__s = s; window.__o = o; return orig.apply(this, arguments); };
  g.__grab = true;
}, id);

/* ---------- ナンプレ早解き ---------- */

// ページの中の道具: マスを選んで数字を押す（0 は ⌫）。盤の作り直しに備えて、毎回探し直す
const npTools = (p) => q(p, () => {
  const tiles = () => [...document.querySelectorAll('#board .np-grid > button')];
  const keys = () => [...document.querySelectorAll('#board .np-pad .np-key')]; // 1〜N、最後が ⌫
  window.__npPut = (i, v) => {
    tiles()[i].click();
    const k = keys();
    (v ? k[v - 1] : k[k.length - 1]).click();
  };
  window.__npView = () => tiles().map((t) => (t.querySelector('.np-memo') ? '' : t.textContent.trim()));
});
const blanksOf = (s) => s.puzzle.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);

async function npWatch({ host, guests, sleep, shot, ok }) {
  const [g1, g2] = guests;
  const pages = [host, g1, g2];
  for (const p of pages) { await grabState(p, 'nanpure'); await npTools(p); }
  const open = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'open' && !!document.querySelector('#board .np-pad'), null, 20000)));
  ok('前提: 3人とも問題が開いて数字を押せる', open.every(Boolean), open);
  if (!open.every(Boolean)) return {};
  const s = await q(host, () => ({ puzzle: window.__s.puzzle, answer: window.__s.answer, me: window.__o.me }));
  const blanks = blanksOf(s);
  const seatOf = (p) => q(p, () => window.__o.me);
  const hostSeat = s.me;
  // 部屋を作った人の画面: 届いた送りっぱなしの盤の時刻を書き留める（捨てない）／ゲスト1の画面: 合図で送りっぱなしの盤を捨て始める
  await q(host, () => {
    window.__got = [];
    globalThis.__drop = (msg) => { if (msg.type === 'stream' && msg.d && typeof msg.d.g === 'string') window.__got.push(Date.now()); return false; };
  });
  await q(g1, () => {
    window.__np = { drop: false, dropped: 0 };
    globalThis.__drop = (msg) => {
      if (window.__np.drop && msg.type === 'stream' && msg.d && typeof msg.d.g === 'string') { window.__np.dropped++; return true; }
      return false;
    };
  });

  // ---- 1 ゲスト1が解く → 部屋を作った人の盤を見る ----
  for (const i of blanks) await q(g1, ([i, v]) => window.__npPut(i, v), [i, s.answer[i]]);
  const g1Seat = await seatOf(g1);
  const solved1 = await waitFor(g1, (p) => window.__s?.solved?.[p] !== null && !!document.querySelector('#board .np-who'), g1Seat, 10000);
  ok('前提: ゲスト1が解き終わり、ほかの人の盤を見る名前の札が出る', solved1);
  if (!solved1) return {};
  const picked = await q(g1, () => {
    const b = [...document.querySelectorAll('#board .np-who button')].find((x) => x.textContent.includes('ホスト'));
    b?.click();
    return !!b && b.classList.contains('on');
  });
  ok('前提: ゲスト1が名前の札で部屋を作った人の盤を選んだ', picked);
  const last = blanks.at(-1);
  for (const i of blanks.slice(0, -1)) await q(host, ([i, v]) => window.__npPut(i, v), [i, s.answer[i]]);
  await sleep(1500);
  const before = await q(g1, () => window.__npView());
  const emptyBefore = before.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  ok('前提: 部屋を作った人が残り1マスまで埋めた盤が、ゲスト1の画面に出ている', emptyBefore.length === 1 && emptyBefore[0] === last, { emptyBefore, last });
  // 送りっぱなしの盤を捨て始め、盤の入れ物に印を付ける（作り直さない道を通ったかを見る）
  await q(g1, () => { window.__np.drop = true; document.querySelector('#board .np-grid').dataset.mark = '1'; });
  await q(host, ([i, v]) => window.__npPut(i, v), [last, s.answer[last]]);
  const hostDone = await waitFor(g1, (p) => window.__s?.solved?.[p] !== null, hostSeat, 10000);
  ok('前提: 部屋を作った人の完成の手がゲスト1に届いた', hostDone);
  await sleep(400);
  const after = await q(g1, () => ({ view: window.__npView(), same: document.querySelector('#board .np-grid')?.dataset.mark === '1', dropped: window.__np.dropped, phase: window.__s.phase }));
  const fullAnswer = after.view.every((v, i) => Number(v) === s.answer[i]);
  ok('前提: 全部埋まった盤の送りっぱなしの知らせを捨てた・盤は作り直していない・まだ対局中', after.dropped >= 1 && after.same && after.phase === 'open', { dropped: after.dropped, same: after.same, phase: after.phase });
  ok('1 見ている人の完成の手が届くと、送りっぱなしの盤が欠けていても答えの盤に替わる', fullAnswer, { empty: after.view.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0), last });
  await shot(g1, 'np-watch-1');

  // ---- 2 ゲスト2が2マスを入れ替えて全部埋め、そのうち1マスを書き換え続ける ----
  const w1 = blanks[0];
  const w2 = blanks.find((i) => s.answer[i] !== s.answer[w1]);
  const a1 = s.answer[w1], a2 = s.answer[w2];
  for (const i of blanks) if (i !== w1 && i !== w2) await q(g2, ([i, v]) => window.__npPut(i, v), [i, s.answer[i]]);
  await q(g2, ([w1, w2, a1, a2]) => { window.__npPut(w1, a2); window.__npPut(w2, a1); }, [w1, w2, a1, a2]);
  await sleep(1500);
  const full = await q(g2, () => window.__npView().every((v) => v));
  ok('前提: ゲスト2の盤が全部埋まり、まちがいがある（2マスを入れ替えた）', full);
  const span = await q(g2, async ([w1, a1, a2]) => {
    const t0 = Date.now();
    for (let k = 0; k < 12; k++) { window.__npPut(w1, k % 2 ? a2 : a1); await new Promise((r) => setTimeout(r, 90)); }
    return { t0, t1: Date.now(), still: window.__npView().every((v) => v) && !document.querySelector('#board .np-who') };
  }, [w1, a1, a2]);
  await sleep(1800);
  const got = await q(host, () => window.__got.slice());
  const inWin = got.filter((t) => t >= span.t0 && t <= span.t1 + 1500).length;
  ok('前提: 書き換えている間、ゲスト2の盤は全部埋まったまま解けていない', span.still, span);
  ok('2 全部埋めたあとに12回書き換えても、送りっぱなしの盤は0.4秒に1回の割合まで（届いた数が2〜5）', inWin >= 2 && inWin <= 5, { inWin, ms: span.t1 - span.t0 });
  await shot(g2, 'np-watch-2');
  return { blanks: blanks.length, inWin, toggleMs: span.t1 - span.t0 };
}

async function npClue({ host, sleep, shot, ok }) {
  await grabState(host, 'nanpure');
  await npTools(host);
  const open = await waitFor(host, () => window.__s?.phase === 'open' && !!document.querySelector('#board .np-pad'), null, 20000);
  ok('前提: 問題が開いて数字を押せる', open);
  if (!open) return {};
  const s = await q(host, () => ({ puzzle: window.__s.puzzle, answer: window.__s.answer }));
  const blanks = blanksOf(s);
  const left = (d) => blanks.filter((i) => s.answer[i] === d).length;
  // A: その数字の空きが2つ以上（入れても「埋め終わった数字」にならず、消せる）・B: A と別の数字
  const A = blanks.find((i) => left(s.answer[i]) >= 2);
  const B = blanks.find((i) => i !== A && s.answer[i] !== s.answer[A]);
  const clues = () => q(host, () => document.querySelectorAll('#board .np-cell.clue').length);
  const t0 = await q(host, ([i, v]) => { window.__npPut(i, v); return Date.now(); }, [A, s.answer[A]]);
  await sleep(8600);
  await waitFor(host, (t) => Date.now() >= t, t0 + 9000, 3000);
  const sw = await q(host, ([A, B, b]) => {
    const pre = document.querySelectorAll('#board .np-cell.clue').length;
    window.__npPut(A, 0);
    window.__npPut(B, b);
    const v = window.__npView();
    return { pre, t1: Date.now(), a: v[A], b: v[B] };
  }, [A, B, s.answer[B]]);
  ok('前提: 9秒後まではヒントが出ていない・A を消して B に正しい数字が入った', sw.pre === 0 && sw.a === '' && Number(sw.b) === s.answer[B], sw);
  await waitFor(host, (t) => Date.now() >= t, t0 + 12000, 5000);
  const at12 = await clues();
  ok('1 A を消してすぐ B に正しい数字を入れると時計が戻り、A を入れてから12秒でもヒントが出ない', at12 === 0, { at12, since: sw.t1 - t0 });
  await waitFor(host, (t) => Date.now() >= t, sw.t1 + 11500, 15000);
  const after = await clues();
  ok('2 B を入れてから11.5秒で、ヒントが1マス出る（時計は動いている）', after >= 1, { after });
  await shot(host, 'np-clue');
  return { A, B, at12, after };
}

/* ---------- 待合室の「📣 せかす」（3人の部屋） ---------- */

async function nudgeThree({ host, guests, sleep, shot, ok }) {
  const [g1] = guests;
  const sel = '#dock .dock-nudge';
  const has = await waitFor(host, (s) => !!document.querySelector(s), sel, 10000);
  ok('前提: 部屋を作った人の下の段に「📣 せかす」が出る', has);
  if (!has) return {};
  // ボタンの作り直しを見張る（出た時刻・押せるようになった時刻・消えた時刻）
  await q(host, (sel) => {
    const els = new Map();
    const L = (window.__nd = []);
    setInterval(() => {
      const now = Date.now();
      for (const [el, x] of els) {
        if (x.gone === null && !el.isConnected) x.gone = now;
        if (x.enabledAt === null && el.isConnected && !el.disabled && x.disabledAtBirth) x.enabledAt = now;
        if (x.pressedAt === null && el.disabled && !x.disabledAtBirth) x.pressedAt = now;
      }
      const b = document.querySelector(sel);
      if (b && !els.has(b)) { const x = { born: now, disabledAtBirth: b.disabled, enabledAt: null, pressedAt: null, gone: null }; els.set(b, x); L.push(x); }
    }, 50);
  }, sel);
  await sleep(300);
  await host.locator(sel).click();
  const t0 = await q(host, () => Date.now());
  await sleep(2000);
  await g1.locator('#dock button:has-text("準備OK")').click();
  const tReady = await q(host, () => Date.now());
  await waitFor(host, (t) => Date.now() >= t, t0 + 10800, 15000);
  const list = await q(host, () => window.__nd);
  const rebuilt = list.filter((x) => x.born > t0 && x.born < t0 + 10000 && x.disabledAtBirth);
  // 押してから10秒たった時刻（＋0.4秒）にまだ出ていたもの
  const live = rebuilt.filter((x) => x.gone === null || x.gone > t0 + 10400);
  ok('前提: せかすを押すとボタンが押せなくなり、ゲスト1の準備OK で下の段が作り直されて押せないボタンが新しく出た', list[0]?.pressedAt !== null && rebuilt.some((x) => x.born >= tReady - 200), { list, t0, tReady });
  ok('1 作り直されたボタンも、押してから10秒で押せるようになる（3人の部屋）', live.length >= 1 && live.every((x) => x.enabledAt !== null && x.enabledAt <= t0 + 10400), { live: live.map((x) => ({ born: x.born - t0, enabledAt: x.enabledAt && x.enabledAt - t0, gone: x.gone && x.gone - t0 })) });
  await shot(host, 'nudge-three');
  return { rebuilt: rebuilt.map((x) => ({ born: x.born - t0, enabledAt: x.enabledAt && x.enabledAt - t0, gone: x.gone && x.gone - t0 })) };
}

/* ---------- エアホッケー: もう一回の受け取り順 ---------- */

async function hockeyEp({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  const started = await Promise.all([host, g].map((p) => waitFor(p, () => globalThis.__hk?.net?.started === true, null, 25000)));
  ok('前提: 2台とも試合が始まった（写しの __hk が出ている）', started.every(Boolean), started);
  if (!started.every(Boolean)) return {};
  await q(g, () => {
    const L = (window.__hd = { old: null, armed: false, droppedRestart: 0, first: null });
    globalThis.__drop = (msg, deliver) => {
      const d = msg.type === 'live' ? msg.d : null;
      if (!d) return false;
      const net = globalThis.__hk.net;
      if (!L.armed) {
        if (d.k === 's' && d.ep === net.ep && Array.isArray(d.m) && d.m.length && Array.isArray(d.c) && d.c.length) L.old = { msg: JSON.parse(JSON.stringify(msg)), deliver };
        return false;
      }
      if (d.k === 'restart') { L.droppedRestart++; return true; }
      if (d.k === 's' && !L.first && d.ep > net.ep) {
        const epBefore = net.ep;
        deliver(msg);
        const p = d.c[0];
        const mt = globalThis.__hk.net.mt[p];
        L.first = { epBefore, epAfter: globalThis.__hk.net.ep, p, mt: mt ? { fx: mt.fx, fy: mt.fy, t0: mt.t0 } : null, sent: d.m.find((e) => e[0] === p) ?? null };
        return true;
      }
      return false;
    };
  });
  // 部屋を作った人のマレットを動かして、前の試合の位置の知らせを取っておく
  await sleep(1500);
  const hadOld = await q(g, () => !!window.__hd.old);
  ok('前提: 前の試合（試合の番号 0）の位置の知らせを取っておけた', hadOld);
  await q(g, () => { window.__hd.armed = true; });
  await q(host, () => globalThis.__hk.restart());
  const got = await waitFor(g, () => !!window.__hd.first, null, 5000);
  const first = await q(g, () => window.__hd.first);
  const dropped = await q(g, () => window.__hd.droppedRestart);
  ok('前提: 始め直しの知らせを捨て、新しい試合の番号の位置の知らせで始め直した（0 → 1）', got && dropped >= 1 && first?.epBefore === 0 && first?.epAfter === 1, { dropped, first });
  ok('A 新しい試合の位置の知らせで始め直したあとも、部屋を作った人のマレットの動きが残る', !!first?.mt, first);
  const B = await q(g, () => {
    const L = window.__hd;
    const p = L.first.p;
    const net = globalThis.__hk.net;
    const pick = () => { const k = net.mt[p]; return k ? JSON.stringify([k.fx, k.fy, k.t0, k.dur]) : null; };
    const before = pick();
    const ep = net.ep;
    L.old.deliver(L.old.msg);
    return { before, after: pick(), ep, epAfter: net.ep, oldEp: L.old.msg.d.ep };
  });
  ok('B 前の試合の位置の知らせがあとから届いても、マレットの動きを変えない', B.before !== null && B.before === B.after && B.epAfter === B.ep && B.oldEp < B.ep, B);
  await shot(g, 'hockey-ep');
  return { first, B };
}

/* ---------- 紙相撲・羽根つき: 国旗の絵文字で終わる名前の名札 ---------- */

const FLAG_NAMES = { sumo: 'あいうえお🇯🇵', hane: 'あいうえおか🇯🇵' };
async function nameFlag({ host, join, readyAll, sleep, shot, ok }) {
  const name = FLAG_NAMES[process.env.UNV_NAME];
  if (!name) throw new Error('UNV_NAME は sumo か hane');
  await join(name);
  await host.waitForFunction((n) => document.querySelector('#board')?.textContent.includes(n), name, { timeout: 10000 });
  await q(host, () => {
    const seen = (window.__ft = new Set());
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t) { if (seen.size < 300) seen.add(String(t)); return orig.apply(this, arguments); };
  });
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(5000);
  const drawn = await q(host, () => [...window.__ft].filter((t) => t.includes('あいうえ')));
  const ri = (t) => [...t].filter((c) => c.codePointAt(0) >= 0x1f1e6 && c.codePointAt(0) <= 0x1f1ff).length;
  ok('前提: 部屋を作った人の画面の canvas にゲストの名札を描いた', drawn.length >= 1, drawn);
  ok('1 国旗の絵文字で終わる名前が、名札の上限の字数ちょうどなら切れずに出る（国旗の半分だけの字が無い）', drawn.includes(name) && drawn.every((t) => ri(t) % 2 === 0), { drawn, name });
  await shot(host, process.env.UNV_NAME + '-flag');
  return { drawn };
}

/* ---------- イライラ棒: 2本目の指 ---------- */

async function irairaFinger({ host, sleep, shot, ok }) {
  const ready = await waitFor(host, () => !!document.querySelector('#board .irb-ball') && document.querySelector('#board .cc-log')?.textContent.includes('玉に触れて'), null, 20000);
  ok('前提: 問題が開いて、玉に触れて動かせる', ready);
  if (!ready) return {};
  await sleep(300);
  const r = await q(host, () => {
    const ball = document.querySelector('#board .irb-ball');
    const svg = ball.ownerSVGElement;
    const W = svg.viewBox.baseVal.width;
    const pos = () => [Number(ball.getAttribute('cx')), Number(ball.getAttribute('cy'))];
    const grab = () => ball.classList.contains('grab');
    const fire = (type, id, x, y) => {
      const b = svg.getBoundingClientRect();
      svg.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: b.left + (x / W) * b.width, clientY: b.top + (y / W) * b.height, bubbles: true, cancelable: true }));
    };
    const [x0, y0] = pos();
    const d = 0.8;
    const out = { start: [x0, y0] };
    fire('pointerdown', 1, x0, y0);
    out.grab1 = grab();
    fire('pointermove', 2, x0 + d, y0);
    out.afterMove2 = pos();
    out.grab2 = grab();
    fire('pointerup', 2, x0 + d, y0);
    out.grab3 = grab();
    fire('pointermove', 1, x0 + d, y0);
    out.afterMove1 = pos();
    out.grab4 = grab();
    return out;
  });
  const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
  ok('前提: 1本目の指で玉をつかめる', r.grab1, r);
  ok('1 2本目の指を動かしても玉は動かず、つかんだまま', same(r.afterMove2, r.start) && r.grab2, r);
  ok('2 2本目の指を離しても、1本目のつかみは切れない', r.grab3, r);
  ok('3 つかんだ1本目の指を動かすと玉が動く（見張りが効いている）', !same(r.afterMove1, r.start) && r.grab4, r);
  await shot(host, 'iraira-finger');
  return r;
}

/* ---------- 音当て: 問題が出た直後に部屋を出る ---------- */

async function otoLeave({ host, sleep, shot, ok }) {
  // 鳴った音のファイルを書き留める（読み込んだ中身 → ファイルの名前、音の形 → ファイルの名前）
  await q(host, () => {
    const abUrl = new WeakMap();
    const bufUrl = new WeakMap();
    const ab0 = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function () { const b = await ab0.call(this); abUrl.set(b, this.url); return b; };
    const dec0 = BaseAudioContext.prototype.decodeAudioData;
    BaseAudioContext.prototype.decodeAudioData = function (b, ...rest) {
      const u = abUrl.get(b);
      return dec0.call(this, b, ...rest).then((r) => { if (u) bufUrl.set(r, u); return r; });
    };
    const L = (window.__ot = { starts: [], open: {}, left: null, home: null });
    const st0 = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function () {
      const u = bufUrl.get(this.buffer) ?? '';
      L.starts.push({ t: performance.now(), f: u.split('/').pop() });
      return st0.apply(this, arguments);
    };
  });
  // 2問目が出たら、すぐに部屋を出る（ページの中で。往復の待ちを入れない）
  await q(host, async () => {
    const { GAMES } = await import('./js/games/index.js');
    const g = GAMES.oto;
    const orig = g.render;
    const L = window.__ot;
    const leave = async () => {
      document.getElementById('btn-leave').click();
      for (let k = 0; k < 100; k++) {
        const b = [...document.querySelectorAll('.leave-pop:not(.closing) button')].find((x) => x.textContent.includes('出る'));
        if (b) { b.click(); L.left = performance.now(); return; }
        await new Promise((r) => setTimeout(r, 20));
      }
    };
    g.render = function (root, s, o) {
      if (s.phase === 'open' && L.open[s.q] === undefined) L.open[s.q] = performance.now();
      if (s.phase === 'open' && s.q === 1 && L.left === null && !L.leaving) { L.leaving = true; setTimeout(leave, 0); }
      return orig.apply(this, arguments);
    };
  });
  await host.click('#dock button:has-text("始める"):not([disabled])');
  const left = await waitFor(host, () => window.__ot.left !== null && !document.getElementById('screen-home').hidden, null, 60000);
  ok('前提: 2問目が出た直後に部屋を出て、ホームに戻った', left);
  if (!left) return {};
  await sleep(3500);
  const L = await q(host, () => ({ starts: window.__ot.starts, open: window.__ot.open, left: window.__ot.left }));
  const note = (x) => /^o_/.test(x.f);
  const q0 = L.starts.filter((x) => note(x) && x.t >= L.open[0] && x.t < L.open[1]).map((x) => [Math.round(x.t - L.open[0]), x.f]);
  const late = L.starts.filter((x) => note(x) && x.t >= L.left).map((x) => [Math.round(x.t - L.open[1]), x.f]);
  ok('前提: 1問目では手がかりのドと問題の音が鳴った（鳴った音を見分けられている）', q0.length >= 3 && q0.some(([, f]) => f === 'o_do.wav'), q0);
  ok('前提: 2問目が出てから問題の音（1.5秒）より前に部屋を出た', L.left - L.open[1] < 1400, { leftAfter: Math.round(L.left - L.open[1]) });
  ok('1 部屋を出たあとに、音当ての音が鳴らない', late.length === 0, { late });
  await shot(host, 'oto-leave');
  return { q0, late, leftAfter: Math.round(L.left - L.open[1]) };
}
