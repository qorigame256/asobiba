// 爆弾解除の見直し（2026-12-31）で直したことの、画面の確かめ（node tools/run-checks.mjs tools/probes/review1231-kaijo.mjs。2本で2分ほど）。
//   one-kaijo … 1人の画面で、本物の render に局面を順に渡して見る（通信に頼らないので毎回同じ結果。20秒ほど）:
//     代打の CPU が進めた分へ灯り・仕掛け・時計が追いつく／手の一覧がいったん戻っても例外が出ず、同じ3秒を2回出さない／爆発のもとになったまちがいが結果の棒に出る／
//     二度押しの2回目が次の仕掛けのまちがいにならない／「−3秒 名前」が灯りと仕掛けに重ならない（幅4つ・名前5つ）／説明書の「ボタンの上のランプ」の行がはみ出さない
//   through-kaijo … 5席（人2・CPU3）・むずかしい・時間をうばう ありの通し（1分半ほど。代打が動くまでに1分かかる）:
//     ねらう → ゲストが1つ解いてうばう → 40秒より長く裏に回る（代打の CPU が進める）→ 途中から観戦が入る → ゲストが戻る → 残りを解く → 全員の画面で同じ点
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { solve, progress, miss } from './kaijo-two.mjs';

export const checks = {
  'one-kaijo': { game: 'kaijo', args: ['--guests', '0', '--cpus', '1'], max: 120 },
  'through-kaijo': { game: 'kaijo', args: ['--rule', 'level=hard', '--rule', 'steal=true', '--cpus', '2'], max: 260 },
};
export default kit({ 'one-kaijo': one, 'through-kaijo': through });

// ---------- 1人の画面 ----------
async function one(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'kaijo');
  await startGame(ctx);
  await waitFor(host, () => window.__s?.phase === 'open', null, 15000);
  await sleep(2600); // 席の紹介の演出が消えるまで
  // ここからは main.js に描かせず、T.start・T.draw で局面を渡す。押した手（T.sent）は、その場で自分の局面に当てる
  await q(host, () => {
    const G = window.__G, render = G.render, board = document.querySelector('#board');
    G.render = () => {};
    window.T = {
      G, board, sent: [], s: null,
      o: { me: 0, names: ['あなた', 'さくらんぼたろう', 'けんた', 'みどりこちゃん'], cpu: [], sub: [], away: [], hidden: [], canMove: true, fresh: false, watching: false, stream() {},
        onMove(m) { T.sent.push(m); const s = G.apply(T.s, { ...m, p: 0 }); if (s) T.draw(s); } },
      draw(s) { this.s = s; render.call(G, board, s, this.o); },
      start(n, seed, rules) { // うばう ありでは、席1〜 はあなたを、あなたは席1 をねらう
        let s = G.apply(G.init(n, seed, { rules }), { p: -1, t: 'next' });
        if (s.phase === 'aim') { for (let p = 0; p < n; p++) s = G.apply(s, { p, t: 'aim', q: 0, to: p === 0 ? 1 : 0 }); s = G.apply(s, { p: -1, t: 'go' }); }
        board.replaceChildren(); this.sent = []; this.draw(s);
        return s;
      },
      at: (s, p, k, x = 0) => G.apply(s, { p, t: 'at', q: 0, k, x }),
      wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    };
  });

  const caught = await q(host, async () => {
    const s0 = T.start(2, 77, { level: 'hard' }), first = T.board.querySelector('.kjo-mod button');
    const s1 = T.at(s0, 1, 1); T.draw(s1);
    const kept = T.board.contains(first);
    T.draw(T.at(s1, 0, 2, 1));
    await T.wait(250);
    const head = T.board.querySelector('.kjo-man-h').textContent, clock = Number(T.board.querySelector('.kjo-clock').textContent);
    T.draw(s1); // いったん短い一覧へ戻っても、進みは戻さない
    return { kept, lamps: T.board.querySelectorAll('.kjo-top .kjo-lamps i.on').length, head, want: { wire: '線', button: 'ボタン', keys: '記号', sw: 'スイッチ' }[s0.qs[0][2].t], clock };
  });
  ok('1 代打の CPU が進めた分に、灯り・仕掛け・時計が追いつく（進みが同じ間は、押しかけのボタンを作り直さない）', caught.kept && caught.lamps === 2 && caught.head.includes(caught.want) && caught.clock <= 110, caught);

  // 自分が1つ解く → 自分の手がまだ無いホストの一覧が届く → 足し直した形が届く
  const minus = await q(host, async () => {
    const out = {};
    for (const [name, other] of [['ほかの人がまちがえただけ', (s) => T.at(s, 2, 0, 1)], ['1人がうばう', (s) => T.at(s, 2, 1)], ['2人が続けてうばう', (s) => T.at(T.at(s, 2, 1), 3, 1)]]) {
      const s0 = T.start(4, 41, { level: 'hard', steal: true }), log = [];
      new MutationObserver((l) => l.forEach((x) => x.addedNodes.forEach((e) => e.classList?.contains('kjo-minus') && log.push(e.textContent)))).observe(T.board.querySelector('.kjo-top'), { childList: true });
      let err = null;
      const h = other(s0), re = T.at(h, 0, 1);
      for (const s of [T.at(s0, 0, 1), h, re, T.at(re, 2, 2, re.miss[2])]) { try { T.draw(s); } catch (e) { err ??= e.message; } }
      await T.wait(30);
      out[name] = { err, log };
    }
    return out;
  });
  ok('3 手の一覧がいったん戻っても、例外が出ず、同じ3秒を2回出さない', Object.values(minus).every((x) => !x.err)
    && minus['ほかの人がまちがえただけ'].log.join('|') === '+3秒|−6秒 けんた' && minus['1人がうばう'].log.join('|') === '+3秒|−3秒 けんた|−3秒 けんた' && minus['2人が続けてうばう'].log.join('|') === '+3秒|−6秒 けんた・みどりこちゃ|−3秒 けんた', minus);

  const twice = await q(host, async () => { // ボタンの次に線が来る爆弾で、「決定」を同じ場所で2回押す
    let n = 0, bad = 0, late = 0;
    for (let seed = 1; n < 8 && seed < 900; seed++) {
      const b = T.G.init(2, seed, { rules: { level: 'normal' } }).qs[0];
      if (b[0].t !== 'button' || b[1].t !== 'wire') continue;
      T.start(2, seed, { level: 'normal' });
      for (let i = 0; i < b[0].ans; i++) T.board.querySelector('.kjo-push').click();
      const go = T.board.querySelector('.kjo-row .primary'), r = go.getBoundingClientRect();
      go.click();
      await T.wait(150);
      const wire = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.kjo-wire'), wires = [...T.board.querySelectorAll('.kjo-wire')];
      if (!wire || wires.indexOf(wire) === b[1].ans) continue;
      n++;
      wire.click();
      if (T.s.miss[0]) { bad++; continue; }
      await T.wait(300);
      T.board.querySelectorAll('.kjo-wire')[b[1].ans].click();
      if (T.s.at[0] === 2) late++;
    }
    return { n, bad, late };
  });
  ok('5 二度押しの2回目が、次の仕掛けのまちがいにならない（0.45秒後はふつうに押せる）', twice.n >= 5 && twice.bad === 0 && twice.late === twice.n, twice);

  const boom = await q(host, async () => { // 残り8秒でまちがえて爆発する
    const real = performance.now.bind(performance);
    let add = 0;
    performance.now = () => real() + add;
    T.start(2, 77, { level: 'easy' });
    add += 52000;
    const m = T.s.qs[0][0], $ = (x) => [...T.board.querySelectorAll(x)];
    if (m.t === 'wire') $('.kjo-wire')[(m.ans + 1) % m.wires.length].click();
    if (m.t === 'keys') $('.kjo-key')[m.keys.indexOf(m.ans[1])].click();
    if (m.t === 'button') for (let i = 0; i < (m.ans === 1 ? 2 : 1); i++) $('.kjo-push')[0].click();
    if (m.t === 'button' || m.t === 'sw') $('.kjo-row .primary')[0].click();
    await T.wait(300);
    const v = { sent: T.sent.slice(), miss: T.s.miss[0], left: T.s.left[0] };
    T.draw(T.G.apply(T.s, { p: -1, t: 'close' }));
    performance.now = real;
    return { ...v, bar: T.board.querySelector('.kjo-bar.me').innerText.replace(/\s+/g, ' '), red: !!T.board.querySelector('.kjo-bar.me .miss') };
  });
  ok('4 爆発のもとになったまちがいが、結果の棒に赤で出る', boom.miss === 1 && boom.left === 0 && boom.red, boom);
  await shot(host, 'boom-bar');

  for (const [w, h] of [[320, 568], [375, 667], [390, 844], [740, 360]]) {
    await host.setViewportSize({ width: w, height: h });
    await sleep(250);
    const bad = {};
    for (const [level, name] of [['hard', 'さくら'], ['hard', 'さくらんぼたろう'], ['normal', 'さくらんぼたろう'], ['hard', '🤖ピコ'], ['hard', 'WWWWWWWW']]) {
      const r = await q(host, ([level, name]) => {
        T.o.names = ['あなた', name];
        T.draw(T.at(T.start(2, 41, { level, steal: true }), 1, 1));
        const f = T.board.querySelector('.kjo-minus');
        f.style.animation = 'none';
        const box = (e) => e.getBoundingClientRect(), text = document.createRange();
        text.selectNodeContents(f);
        const rects = [...text.getClientRects()], small = f.querySelector('small');
        return { 字: f.textContent, 右: Math.round(Math.max(...rects.map((x) => x.right))), 灯り: Math.round(box(T.board.querySelector('.kjo-top .kjo-lamps')).left),
          下: Math.round(Math.max(...rects.map((x) => x.bottom))), 仕掛け: Math.round(box(T.board.querySelector('.kjo-mod')).top), 名前の欠け: small ? small.scrollWidth - small.clientWidth : 0 };
      }, [level, name]);
      if (r.右 > r.灯り || r.下 > r.仕掛け || r.名前の欠け > 0) bad[`${level} ${name}`] = r;
    }
    ok(`6 「−3秒 名前」が、灯りと仕掛けに重ならない（幅${w}）`, !Object.keys(bad).length, bad);
    if (w === 320 || w === 390) await shot(host, `minus-${w}`);
    const rows = await q(host, () => {
      let n = 0;
      const wide = [];
      for (let seed = 1; n < 12 && seed < 900; seed++) {
        const m = T.G.init(2, seed, { rules: { level: 'hard' } }).qs[0][0];
        if (m.t !== 'button' || m.rows.filter(([x]) => x.includes('ランプ')).length < 2) continue;
        n++;
        T.start(2, seed, { level: 'hard' });
        if ([...T.board.querySelectorAll('.kjo-man, .kjo-man li, .kjo-man li span')].some((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth)) wide.push(seed);
      }
      return { n, wide };
    });
    ok(`7 説明書の「ボタンの上のランプ」の行がはみ出さない（幅${w}）`, rows.n >= 10 && !rows.wide.length, rows);
    if (w === 320) await shot(host, 'manual-320');
  }
}

// ---------- 5席の通し ----------
// 局面から数えた、席 seat の残り秒（画面の時計と比べる）
const should = (p, seat) => q(p, async (seat) => {
  const { since } = await import(new URL('js/games/party.js', location.href).href), { limitOf } = await import(new URL('js/games/kaijo.js', location.href).href), s = window.__s;
  return Math.ceil((limitOf(s) + s.adj[seat] - since(`kaijo:${s.seed}:${s.q}`) - s.miss[seat] * 10000) / 1000);
}, seat);
const clock = (p) => q(p, () => Number(document.querySelector('.kjo-top .kjo-clock').textContent));
const cut = async (p) => { // 通信が切れて、画面も裏に回る
  await p.context().setOffline(true);
  await q(p, () => { window.__wss.forEach((w) => w.close()); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
};
const mend = async (p) => {
  await p.context().setOffline(false);
  await q(p, () => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
};

async function through(ctx) {
  const { host, guests: [guest], ok, sleep, shot } = ctx;
  await q(guest, () => { const send = WebSocket.prototype.send; window.__wss = new Set(); WebSocket.prototype.send = function (...a) { window.__wss.add(this); return send.apply(this, a); }; });
  for (const p of [host, guest]) await grabState(p, 'kaijo');
  await startGame(ctx);
  for (const p of [host, guest]) await waitFor(p, () => window.__s?.phase === 'aim' && document.querySelector('.kjo-aims button:not([disabled])'), null, 15000);
  await sleep(2600);
  const [h, g] = [await q(host, () => window.__o.me), await q(guest, () => window.__o.me)];
  await host.locator('.kjo-aims button', { hasText: 'ゲスト1' }).click();
  await guest.locator('.kjo-aims button', { hasText: 'ホスト' }).click();
  for (const p of [host, guest]) ok(`1 ねらう相手が決まって始まる（${p === host ? 'ホスト' : 'ゲスト'}）`, await waitFor(p, () => window.__s.phase === 'open' && document.querySelector('.kjo-mod button'), null, 15000));
  await q(host, () => { window.__minus = []; new MutationObserver((l) => l.forEach((x) => x.addedNodes.forEach((e) => e.classList?.contains('kjo-minus') && window.__minus.push(e.textContent)))).observe(document.querySelector('.kjo-top'), { childList: true }); });

  await Promise.all([solve(host), solve(guest)]); // 2人が同時に解く（ゲストの一覧がいったん戻って足し直される）
  for (const p of [host, guest]) await waitFor(p, ([h, g]) => window.__s.at[h] === 1 && window.__s.at[g] === 1, [h, g], 8000);
  const a = await q(host, (g) => ({ minus: window.__minus, want: window.__o.names[g] }), g);
  ok('2 うばわれた人の画面に「−3秒 名前」が1回だけ出る', a.minus.filter((x) => x.includes('−3秒') && x.includes(a.want)).length === 1, a);
  await sleep(300); // 時計の字は0.1秒ごとに書き直すので、局面が替わった直後には読まない
  for (const [p, seat] of [[host, h], [guest, g]]) ok(`3 うばった・うばわれた分が時計に入る（${p === host ? 'ホスト' : 'ゲスト'}）`, Math.abs((await clock(p)) - (await should(p, seat))) <= 1, [await clock(p), await should(p, seat)]);

  await cut(guest);
  const t0 = Date.now();
  const viewer = await ctx.join('見る人').catch(() => ctx.join('見る人')); // 途中から入った人は観戦（PC が混んでいると、開くのに10秒を超えることがある）
  await grabState(viewer, 'kaijo');
  ok('4 前提: 裏に回った席を、代打の CPU が進める', await waitFor(host, (g) => window.__s.at[g] >= 2, g, 100000), Math.round((Date.now() - t0) / 1000));
  ok('5 代打の CPU は、その人のまちがいを増やさない', (await q(host, (g) => window.__s.miss[g], g)) === 0);
  await waitFor(viewer, (g) => window.__s?.at[g] >= 2, g, 5000);
  const seen = await q(viewer, () => ({ on: [...document.querySelectorAll('.kjo-mini')].map((e) => e.querySelectorAll('i.on').length), at: window.__s.at, me: window.__o.me, watching: window.__o.watching }));
  ok('6 観戦の画面の小さな爆弾に、全員の進みが出る', seen.me === -1 && seen.on.length === seen.at.length && seen.on.every((v, p) => v === seen.at[p]), seen);
  await shot(viewer, 'through-watch');

  await mend(guest);
  ok('7 前提: 戻った人の局面がそろう', await waitFor(guest, (g) => window.__s.at[g] >= 2, g, 20000));
  await sleep(1200);
  const back = { clock: await clock(guest), should: await should(guest, g), lamps: await progress(guest), at: await q(guest, (g) => window.__s.at[g], g) };
  await shot(guest, 'through-back');
  ok('8 戻った画面の時計と灯りが、届いている進みに合う', Math.abs(back.clock - back.should) <= 1 && back.lamps === back.at, back);
  for (let i = await progress(guest); i < 4; i++) { await sleep(600); await solve(guest); }
  await miss(host);
  await sleep(800);
  for (let i = await progress(host); i < 4; i++) { await solve(host); await sleep(600); }
  for (const p of [host, guest, viewer]) await waitFor(p, ([h, g]) => window.__s.left[h] !== null && window.__s.left[g] !== null, [h, g], 8000);
  const left = await Promise.all([host, guest, viewer].map((p) => q(p, ([h, g]) => [window.__s.left[h], window.__s.left[g]], [h, g])));
  ok('9 戻って解除した人にも点が付き、3つの画面で同じ', left[0][1] > 0 && left[0][0] > 0 && left.every((x) => String(x) === String(left[0])), left);
  const sum = await q(host, (h) => ({ minus: window.__minus, stole: window.__s.at.reduce((v, k, p) => v + (window.__s.aim[p] === h && p !== h ? k * 3 : 0), 0) }), h);
  // 解除したあとは時計が出ないので、字の合計は「解除するまでにうばわれた分」。解除の前と後の区切りは分からないので、多く出ていないこと（同じ3秒を2回出さない）だけを見る
  ok('10 「−◯秒」の合計が、うばわれた分より多くない', sum.minus.filter((x) => x.startsWith('−') && !x.startsWith('−10秒')).reduce((v, x) => v + parseInt(x.slice(1), 10), 0) <= sum.stole, sum);
  for (const p of [host, guest, viewer]) ok('11 結果の場面へ進む', await waitFor(p, () => window.__s.phase === 'shown' && document.querySelectorAll('.kjo-bar').length === window.__s.n, null, 60000));
  const pts = await Promise.all([host, guest, viewer].map((p) => q(p, () => JSON.stringify([window.__s.last.pts, window.__s.miss, window.__s.adj]))));
  ok('12 点・まちがい・うばった秒が、3つの画面で同じ', pts.every((x) => x === pts[0]), pts);
  await shot(guest, 'through-end');
  return { back, pts: pts[0], minus: sum.minus };
}
