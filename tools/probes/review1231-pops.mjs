// 2026-12-31 の見直しの直しのうち、小窓の重なり・決着の見せる順・下に留めた段（「もう一回」）・「まだ届いていません」の札を、人2〜3人の部屋の画面で見る。
//   JOBS=3 node tools/run-checks.mjs tools/probes/review1231-pops.mjs [pop end-… chip-… dock-…]   （全部で5分ほど。直す前の版で落ちるのを見るときは、APP に前の app のフォルダを書く）
//   pop        … もう一回で始まったら、お開きの小窓が閉じる・抽選の小窓は表彰の下・作った人が出たら抽選をやめる
//   end-<id>   … 決め手のスロー: 1局目は待つ・2局目は 600ms で押して飛ばす。結果の文・判子・王冠・形勢の帯・名場面・段の出る順（ゲスト2は観戦）
//   chip-<id>  … 「まだ届いていません」の札が、状態の欄の字にも盤の字にも重ならない（ふつう・大きい字・幅320）
//   dock-<id>  … 段は判子と一緒に出て押せる・20秒は判子から。待つ間に、待合室へ行って戻る・ルールを変える・ゲームを変える・観戦の画面でも、見えないまま残らない
//   calm-<id>  … 部屋を作った人だけ「動きを減らす」（判子を待たない）でも、友だちの残り時間の帯が減りきるころに待合室へ戻る（2027-01-01）
//   even-<id>  … 最後の1打を指で打った人だけ判子が早くても、2人の残り時間がそろう（同じ日）
// 早く決着させるため、始めの局面を差し替える遊びがある（NEAR）。手は、ゲームの CPU と同じ考え方の手を自分の画面から送る。計算で足りる分は review1231-pops-logic.mjs
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
const DOCKS = ['connect4', 'dots', 'akari', 'sugoroku', 'wanage', 'sunayama', 'billiards', 'slotcar', 'tsoccer'];
const RULES = { connect4: ['--rule', 'players=2'], dots: ['--rule', 'size=3', '--rule', 'players=2'], akari: ['--rule', 'players=2'] };
export const checks = {
  pop: { game: 'gomoku', args: ['--guests', '1', ...APP], max: 120 },
  'end-shogi': { game: 'shogi', args: ['--guests', '2', '--rule', 'oute=on', '--rule', 'players=2', ...APP], max: 120 },
  'end-connect4': { game: 'connect4', args: ['--guests', '2', '--rule', 'players=2', ...APP], max: 120 },
  ...Object.fromEntries(['mahjong', 'katamuki', 'reversi'].map((id) => [`chip-${id}`, { game: id, args: ['--guests', '0', ...APP], max: 60 }])),
  ...Object.fromEntries(DOCKS.map((id) => [`dock-${id}`, { game: id, args: ['--guests', '2', ...(RULES[id] ?? []), ...APP], max: 240 }])),
  'calm-wanage': { game: 'wanage', args: ['--guests', '1', ...APP], max: 120 },
  'even-billiards': { game: 'billiards', args: ['--guests', '1', ...APP], max: 120 },
};
export default kit({ pop, 'end-shogi': end, 'end-connect4': end, ...Object.fromEntries(Object.keys(checks).filter((k) => /^(chip|dock|calm|even)-/.test(k)).map((k) => [k, { chip, dock, calm, even }[k.split('-')[0]]])) });

const OK = '#dock .again-ok';
const press = (p, re, root = '') => q(p, ([re, root]) => { const b = [...document.querySelectorAll(`${root} button`)].find((x) => new RegExp(re).test(x.textContent.trim()) && !x.closest('.closing')); b?.click(); return !!b; }, [re, root]);
const top = (p) => q(p, () => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('.invite-pop')?.className.replace('invite-pop', '').trim() ?? 'なし');
const playing = (p) => waitFor(p, () => !document.querySelector('#screen-play').classList.contains('in-lobby') && !document.querySelector('.again-box') && !!document.querySelector('#controls button'), null, 9000);

/* ---------- 小窓の重なり ---------- */
async function pop(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  const giveUp = async () => {
    for (let i = 0; i < 60; i++) for (const p of pages) {
      if (!(await press(p, '参りました', '#controls'))) { await sleep(100); continue; }
      await p.click('.invite-pop button:has-text("参りました")');
      for (const x of pages) await x.waitForSelector(OK);
      await sleep(300);
      return;
    }
    throw new Error('参りましたが出ない');
  };
  const party = async () => { await host.click('#btn-leave'); await host.waitForSelector('.leave-pop.party'); };
  const watch = async (ms) => { const out = [], t0 = Date.now(); while (Date.now() - t0 < ms) { const t = await top(g); if (out.at(-1)?.[1] !== t) out.push([Date.now() - t0, t]); await sleep(100); } return out; };
  await startGame(ctx);
  await giveUp();
  await g.click(OK);
  await party(); await host.click('.end-go'); await g.waitForSelector('.end-pop'); await sleep(400);
  await host.keyboard.press('Escape'); await sleep(300);
  await host.click(OK);
  for (const p of pages) await playing(p);
  await sleep(600); await shot(g, 'next-guest');
  ok('1 もう一回で始まったら、友だちのお開きの小窓が閉じて盤が見える', (await top(g)) === 'なし', await top(g));

  await q(g, () => { for (const x of document.querySelectorAll('.invite-pop')) x.remove(); }); // 残る版でも先へ進む
  await giveUp();
  await host.click(OK); await party();
  await g.click(OK); await playing(g); await sleep(600); await shot(host, 'next-host');
  ok('1 作った人のお開き付きの「部屋を出ますか？」も閉じ、部屋には残っている', (await top(host)) === 'なし' && await q(host, () => !document.querySelector('#screen-play').hidden && !document.querySelector('.again-box')), await top(host));

  await q(host, () => { for (const x of document.querySelectorAll('.invite-pop')) x.remove(); });
  await giveUp();
  await g.click('#dock button:has-text("ほかの遊び")');
  for (const p of pages) await p.waitForSelector('.draw-pop');
  await sleep(300);
  await host.click('.draw-pop .draw-close');
  await party(); await host.click('.end-go'); await g.waitForSelector('.end-pop'); await sleep(200);
  await q(host, () => document.querySelector('.draw-box .vote-tile').click()); // 友だちの画面が描き直される
  const over = await watch(2500); await shot(g, 'draw-guest');
  ok('2 抽選の間にお開きを押しても、友だちの画面でお開きがいちばん上', over.every(([, t]) => t.includes('end-pop')), over);
  await g.keyboard.press('Escape'); await sleep(400);
  ok('2 お開きを閉じると、抽選の続きが見える', (await top(g)).includes('draw-pop'), await top(g));

  await host.keyboard.press('Escape'); await sleep(200);
  await party(); await host.click('.leave-pop button:has-text("先に出る")');
  await g.waitForSelector('.host-left-pop'); await sleep(300);
  await q(g, () => document.getElementById('btn-beginner').click()); // 描き直す
  const left = await watch(1500); await shot(g, 'left-guest');
  ok('3 抽選の間に作った人が出たら、知らせの小窓がいちばん上のまま', left.every(([, t]) => t.includes('host-left-pop')), left);
  return { over, left };
}

/* ---------- 決着の見せる順を、1コマごとに書き留める ---------- */
// 決着した局面が描かれた時を 0 とし、見えているものが変わるたびに window.__rec.log に残す。次の対局の決着では書き直す
const record = (p) => q(p, () => {
  if (window.__rec) return;
  const W = window.__rec = { gk: null, log: [], t0: 0 };
  const vis = (e) => (e ? Number(getComputedStyle(e).visibility !== 'hidden') : null);
  const run = (e) => { const a = e?.getAnimations({ subtree: true })[0]; return !e ? null : !a ? 'none' : a.playState === 'finished' ? 'fin' : a.effect.getComputedTiming().progress > 0.01 ? 'run' : 'wait'; };
  const tick = () => {
    requestAnimationFrame(tick);
    const s = window.__s, G = window.__G;
    if (!s || !G?.result(s)) return;
    if (W.gk !== window.__o.gk) { W.gk = window.__o.gk; W.log = []; W.t0 = performance.now(); W.hold = Number(document.querySelector('#board [data-end-hold]')?.dataset.endHold) || 0; W.click = null; }
    const st = document.getElementById('status'), d = document.getElementById('dock'), jb = st.querySelector(':scope > .judge-bar'), band = st.querySelector(':scope > .turn-band');
    const drain = d.querySelector('.again-ok .again-drain')?.getAnimations()[0];
    const row = {
      text: vis(st.querySelector(':scope > .status-main')), stamp: Number(!!document.querySelector('.end-stamp')), lobby: Number(document.getElementById('screen-play').classList.contains('in-lobby')),
      dock: d.hidden ? 'なし' : (vis(d) ? '見える' : '隠れている') + (d.querySelector('.again-ok') ? '' : '（ほか）'), crown: vis(band) ? run(band.querySelector('.turn-crown')) : null,
      judge: jb && vis(jb) ? /勝ちそう/.test(jb.textContent) : null, scenes: [...document.querySelectorAll('.scene')].some((e) => Number(getComputedStyle(e).opacity) > 0.3),
      left: document.querySelector('.again-left')?.textContent ?? null, drain: drain ? Math.floor((drain.effect.getComputedTiming().progress ?? 0) * 20) : null,
    };
    const k = JSON.stringify(row);
    if (k !== W.last || !W.log.length) { W.last = k; W.log.push([Math.round(performance.now() - W.t0), row]); }
  };
  requestAnimationFrame(tick);
});
const read = async (p) => { const r = await q(p, () => ({ hold: window.__rec.hold, click: window.__rec.click, log: window.__rec.log, me: window.__o.me })); r.at = (f, from = 0) => r.log.find(([t, x]) => t >= from && f(x))?.[0] ?? null; return r; };
const decided = (p, ms) => waitFor(p, () => window.__rec.gk === window.__o?.gk && window.__rec.log.length > 0, null, ms);
const near = (a, b, d) => a !== null && b !== null && Math.abs(a - b) <= d;

/* ---------- 決め手のスロー ---------- */
// 席の番号と手。将棋は王手将棋（2局目は席が入れ替わるので、同じ人が続けて勝つ）、四目並べは縦に4つ
const MV = {
  shogi: [[[0, { f: 54, t: 45, pr: false }], [1, { f: 24, t: 33, pr: false }], [0, { f: 62, t: 53, pr: false }], [1, { f: 16, t: 56, pr: true }]],
    [[0, { f: 56, t: 47, pr: false }], [1, { f: 26, t: 35, pr: false }], [0, { f: 64, t: 24, pr: true }]]],
  connect4: [[[0, 6], [1, 0], [0, 6], [1, 0], [0, 5], [1, 0], [0, 5], [1, 0]], [[0, 0], [1, 1], [0, 0], [1, 1], [0, 0], [1, 1], [0, 0]]],
};
const SKIP = 600;
async function end(ctx) {
  const { host, guests, pages, ok, sleep, shot, game } = ctx;
  for (const p of pages) { await grabState(p, game); await record(p); }
  await startGame(ctx);
  const out = [];
  for (const [i, moves] of MV[game].entries()) {
    await waitFor(host, () => !!window.__o && !window.__G.result(window.__s), null, 15000);
    await sleep(3000);
    const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
    for (const [k, [seat, m]] of moves.entries()) {
      const p = pages[seats.indexOf(seat)];
      await waitFor(p, () => window.__o.canMove, null, 12000); await sleep(200);
      const send = q(p, (m) => window.__o.onMove(m), m);
      if (i && k === moves.length - 1) await Promise.all([send, ...pages.map(async (x, n) => { // 押して飛ばす（どの画面でも、決着から SKIP ms のとき）
        await decided(x, 9000);
        await sleep(Math.max(0, SKIP - await q(x, () => performance.now() - window.__rec.t0)));
        await q(x, () => { window.__rec.click = Math.round(performance.now() - window.__rec.t0); });
        await x.mouse.click(12, 400);
        if (!n) await shot(host, 'skip-host');
      })]);
      else await send;
    }
    await sleep(4500);
    const rows = [];
    for (const [n, p] of pages.entries()) {
      const r = await read(p), who = `${i ? '押して飛ばす' : '待つ'} ${['ホスト', 'ゲスト1', '観戦'][n]}`;
      const v = { text: r.at((x) => x.text === 1), stamp: r.at((x) => x.stamp), crown: r.at((x) => x.crown === 'run'), judge: r.at((x) => x.judge), scenes: r.at((x) => x.scenes), dock: r.at((x) => x.dock === '見える'), click: r.click };
      v.fall = v.crown === null ? 0 : (r.at((x) => x.crown !== 'run', v.crown) ?? 9999) - v.crown; // 王冠が落ちている時間（動きの長さは 0.6秒ほど。途中から動くと短い）
      rows.push([who, v]);
      ok(`${who}: 結果の文が判子より先に読めない`, v.text !== null && v.stamp !== null && v.text > v.stamp - 120, v);
      ok(`${who}: 王冠は判子のころに落ちてくる`, near(v.crown, v.stamp, 200) && v.fall > 400, v);
      if (v.scenes !== null) ok(`${who}: 名場面は判子の1秒ほどあと`, v.scenes > v.stamp - 120 && v.scenes < v.stamp + 1300, v);
      if (r.me < 0) ok(`${who}: 形勢の帯が判子より先に「勝ちそう」と読めない`, v.judge !== null && v.judge > v.stamp - 120, v);
      else ok(`${who}: 「もう一回」の段は判子と一緒に出る`, near(v.dock, v.text, 60) && near(v.dock, v.stamp, 200), v);
    }
    for (const [who, v] of rows) console.log(`      （書き留め）${who} ${JSON.stringify(v)}`);
    out.push(rows);
    if (!i) for (const p of [host, guests[0]]) await p.click(OK);
  }
  return out;
}

/* ---------- 「まだ届いていません」の札 ---------- */
async function chip(ctx) {
  const { host, ok, sleep, shot, game } = ctx;
  await grabState(host, game);
  await startGame(ctx);
  await waitFor(host, () => !!window.__s, null, 15000);
  await sleep(6000); // 配る札・顔合わせが終わるまで
  const out = {};
  for (const [name, w, big] of [['ふつう', 390, false], ['大きい字', 390, true], ['幅320', 320, false]]) {
    await host.setViewportSize({ width: w, height: 844 });
    await q(host, (big) => document.documentElement.classList.toggle('big-text', big), big);
    await sleep(700);
    const v = await q(host, () => {
      const st = document.getElementById('status');
      st.querySelector('.send-chip')?.remove();
      st.append(Object.assign(document.createElement('div'), { className: 'send-chip lost', textContent: 'まだ届いていません。つなぎ直しています…' })); // main.js の showSendMark と同じ
      const c = st.lastChild.getBoundingClientRect();
      // 字の高さ（上下の余白を除く）で、いちばん深く重なった所
      const over = (root) => {
        let max = 0, what = '';
        const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) {
          const t = w.currentNode, e = t.parentElement;
          if (!t.data.trim() || st.lastChild.contains(t) || getComputedStyle(e).visibility === 'hidden' || Number(getComputedStyle(e).opacity) < 0.1) continue;
          const r = document.createRange(); r.selectNodeContents(t);
          for (const b of r.getClientRects()) {
            if (!b.width || b.left >= c.right || b.right <= c.left) continue;
            const cut = Math.max(0, (b.height - parseFloat(getComputedStyle(e).fontSize)) / 2), y = Math.min(b.bottom - cut, c.bottom) - Math.max(b.top + cut, c.top);
            if (y > max) { max = Math.round(y * 10) / 10; what = t.data.trim().slice(0, 12); }
          }
        }
        return [max, what];
      };
      return { 高さ: Math.round(c.height), 欄: over(st), 盤: over(document.getElementById('board')) };
    });
    await shot(host, `chip-${w}${big ? '-big' : ''}`);
    out[name] = v;
    ok(`${name}: 札が状態の欄の字に重ならない`, v.欄[0] < 2, v);
    ok(`${name}: 札が盤の字に重ならない`, v.盤[0] < 2, v);
  }
  console.log('      （書き留め）' + JSON.stringify(out));
  return out;
}

/* ---------- 下に留めた段は、判子と一緒に出す ---------- */
// 決着の近くから始める（全員の画面で同じ形に）
const NEAR = {
  sugoroku: (s) => ({ ...s, board: s.board.map(() => null), pos: s.pos.map(() => 29) }),
  wanage: (s) => ({ ...s, k: s.n * s.rules.rounds - 2, stacks: s.stacks.map((a, i) => (i < 4 ? [i % s.n] : a)), stackK: s.stackK.map((a, i) => (i < 4 ? [i] : a)) }),
  billiards: (s) => ({ ...s, balls: [s.balls[0], [9, 2200, 3000]] }),
  slotcar: (s) => ({ ...s, laps: 1 }),
  tsoccer: (s) => ({ ...s, max: 1 }),
};
const patchInit = (p, id, f = NEAR[id]) => q(p, async ([id, src]) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const orig = GAMES[id].init, f = (0, eval)(src);
  GAMES[id].init = function (...a) { return f(orig.apply(this, a)); };
}, [id, String(f)]);
const autoPlay = (p) => q(p, () => {
  const G = window.__G, rules = Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def]));
  setInterval(() => {
    const s = window.__s, o = window.__o;
    if (!s || !o?.canMove || G.result(s)) return;
    const m = G.id === 'connect4' ? s.grid.filter((v) => v !== null).length % 2 : G.cpu(s, o.me, { ...rules, ...(s.rules ?? {}) }); // 四目並べは縦に4つ
    if (m !== null && m !== undefined) o.onMove(m);
  }, 250);
});
async function dock(ctx) {
  const { host, guests: [g, w], pages, ok, sleep, shot, game, timeLeft, overTime } = ctx;
  for (const p of pages) { if (NEAR[game]) await patchInit(p, game); await grabState(p, game); await record(p); }
  if (await q(host, () => window.__G.multi)) { await w.click('.face-self'); await w.click('.profile-pop button:has-text("次は見る")'); await sleep(800); } // ゲスト2は観戦
  for (const p of [host, g]) await autoPlay(p);
  const over = async () => { const r = await Promise.all(pages.map((p) => decided(p, Math.max(1000, timeLeft() - 8000)))); if (!r.every(Boolean)) overTime('決着まで'); return r.every(Boolean); };
  const line = (n, r, v) => console.log(`      （書き留め）${n} 待ち ${r.hold ? r.hold + 'ms' : 'スロー'} ${JSON.stringify(v)}`); // 画面ごとに、決着の届いた時を 0 とした時刻

  // 1局目: 待つ間に、友だちは待合室へ行って戻り、作った人は次のルールを変える（変えられる遊びだけ）
  await startGame(ctx);
  if (!(await over())) return null;
  const went = await press(g, '^🏠 待合室へ$', '#controls');
  const changed = await q(host, () => {
    const b = document.querySelector('.again-rules .rule-opt:not(.on)'), s = document.querySelector('.again-rules select');
    if (b) b.click(); else if (s) { s.selectedIndex = s.selectedIndex ? 0 : 1; s.dispatchEvent(new Event('change')); }
    return !!(b ?? s);
  });
  await sleep(150);
  const back = await press(g, '対局の画面に戻る', '#controls');
  if (await waitFor(host, () => window.__rec.log.at(-1)?.[1].stamp || window.__rec.log.some(([, x]) => x.stamp), null, 15000)) await shot(host, 'stamp-host');
  await waitFor(host, () => document.getElementById('screen-play').classList.contains('in-lobby'), null, 30000);
  await waitFor(g, () => document.getElementById('screen-play').classList.contains('in-lobby'), null, 8000); // 公開の中継サーバーが遅いとき
  await sleep(700); await shot(host, 'lobby-host');
  const [h1, g1, w1] = await Promise.all(pages.map(read));
  const t1 = (r) => ({ 文: r.at((x) => x.text === 1 && !x.lobby), 判子: r.at((x) => x.stamp), 段: r.at((x) => x.dock === '見える'), 帯5: r.at((x) => x.drain === 1), 待合室: r.at((x) => x.lobby, 9000) });
  const last = Math.max(...[h1, g1, w1].map((r) => r.hold || (r.at((x) => x.stamp) ?? 0))); // 部屋でいちばん遅い判子（ビリヤードなどは、最後に打った人だけ早い）。20秒はここから
  const a = t1(h1), b = t1(g1), c = { left: w1.log.map(([t, x]) => [t, x.left]).filter(([, x], i, l) => x && x !== l[i - 1]?.[1]).slice(0, 4), 判子: w1.at((x) => x.stamp) };
  line('1局目 ホスト', h1, { ...a, ルールを変えた: changed }); line('1局目 ゲスト1', g1, { ...b, 待合室へ: went, 戻った: back }); line('1局目 観戦', w1, c);
  ok('1 作った人: 段は、結果の文・判子と一緒に出る（それまで隠れている）', h1.log[0][1].dock === '隠れている' && near(a.段, a.文, 60) && near(a.段, a.判子, 250), a);
  ok('1 友だち: 待つ間に待合室へ行って戻っても、段が文と一緒に出る', went && back && near(b.段, b.文, 60) && near(b.段, g1.hold || a.段, 400), [b, g1.hold]);
  ok('1 作った人: いちばん遅い判子から20秒で待合室へ戻る', near(a.待合室, last + 20000, 800), [a, last]);
  ok('1 友だち: 残り時間の帯も、いちばん遅い判子から減る', near(b.帯5, last + 1000, 600), [b, last]);
  const num = (x) => Number(/\d+/.exec(x)?.[0]);
  ok('1 観戦の人の「残り ◯秒」は 20 から始まり、判子から減る', num(c.left[0]?.[1]) === 20 && num(c.left[1]?.[1]) === 19 && c.left[1][0] > c.判子 + 800, c);
  const lobbyDock = (p) => q(p, () => { const d = document.getElementById('dock'); return d.hidden || getComputedStyle(d).visibility === 'hidden' ? null : d.textContent; });
  const d1 = await Promise.all([host, g].map(lobbyDock));
  ok('1 待合室へ戻ったあと、「始める」「準備OK」の段が見える', /始める/.test(d1[0]) && /準備OK/.test(d1[1]), d1);

  // 2局目: 段が出たらすぐ、2人とも指で押す
  await startGame(ctx);
  if (!(await over())) return null;
  const gk = await q(host, () => window.__o.gk);
  const at = await Promise.all([host, g].map(async (p) => { await p.click(OK, { timeout: 20000 }); return q(p, () => Math.round(performance.now() - window.__rec.t0)); }));
  const [h2, g2] = await Promise.all([host, g].map(read));
  const next = await Promise.all(pages.map((p) => waitFor(p, (gk) => window.__o.gk !== gk, gk, 6000))); // 決着していないかは見ない（すごろくは最初の1手でゴールするので、始まってすぐ決着していることがある）
  const [a2, b2] = [h2, g2].map(t1);
  line('2局目 ホスト', h2, { ...a2, 押せた: at[0] }); line('2局目 ゲスト1', g2, { ...b2, 押せた: at[1] });
  for (const [who, v] of [['作った人', a2], ['友だち', b2]]) ok(`2 ${who}: 段は、結果の文・判子と一緒に出る`, near(v.段, v.文, 60) && near(v.段, v.判子, 250), v);
  ok('2 段が出たらすぐ押せて、次の対局が始まる', next.every(Boolean) && at.every((t, i) => t - [a2, b2][i].段 < 1500), { at, next });

  // 3局目: 待つ間に、作った人がゲームを変える（みんなで待合室へ）
  if (!(await over())) return null;
  await press(host, 'ゲームを変える', '#controls');
  await host.waitForSelector('.picker-pop:not(.closing) [data-id="nim"]');
  await q(host, () => document.querySelector('.picker-pop:not(.closing) [data-id="nim"]').click());
  for (const p of [host, g]) await waitFor(p, () => document.getElementById('screen-play').classList.contains('in-lobby'), null, 8000);
  await sleep(500); await shot(host, 'changed-host');
  const d3 = await Promise.all([host, g].map(lobbyDock));
  ok('3 待つ間にゲームを変えても、待合室の段が見える', /始める/.test(d3[0]) && /準備OK/.test(d3[1]), d3);
  return { h1: a, g1: b, w1: c, h2: a2, g2: b2, at };
}

/* ---------- 部屋を作った人だけ「動きを減らす」 ---------- */
async function calm(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot, game } = ctx;
  await host.emulateMedia({ reducedMotion: 'reduce' });
  for (const p of pages) { await patchInit(p, game); await grabState(p, game); await record(p); await autoPlay(p); }
  await startGame(ctx);
  for (const p of pages) if (!(await decided(p, 60000))) return ok('決着まで進む', false);
  await sleep(15000); await shot(g, 'calm-guest');
  for (const p of pages) await waitFor(p, () => document.getElementById('screen-play').classList.contains('in-lobby'), null, 30000);
  const [h, r] = await Promise.all(pages.map(read)), left = h.log.map(([t, x]) => [t, x.left]).filter(([, x], i, l) => x && x !== l[i - 1]?.[1]).slice(0, 3);
  const v = { 作った人の段: h.at((x) => x.dock === '見える'), 作った人の字: left, 友だちの待ち: r.hold, 友だちの段: r.at((x) => x.dock === '見える'), 帯が1つ減った: r.at((x) => x.drain === 1), 待合室: r.at((x) => x.lobby, 9000) };
  console.log('      （書き留め）' + JSON.stringify(v));
  ok('比べ: 作った人の段はすぐ出て、友だちは判子まで待つ', v.作った人の段 < 400 && v.友だちの待ち > 3000 && near(v.友だちの段, v.友だちの待ち, 400), v);
  ok('友だちの判子から20秒で待合室へ戻る（残り時間の帯が減りきるまで待つ）', near(v.待合室, v.友だちの段 + 20000, 800), v);
  ok('作った人の「残り ◯秒」も、友だちの判子まで 20 のまま', left[0]?.[1] === '残り 20秒' && left[1]?.[1] === '残り 19秒' && near(left[1][0], v.友だちの待ち + 1000, 900), v);
  return v;
}

/* ---------- 最後に打った人だけ、判子が早い ---------- */
async function even(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot, game } = ctx;
  for (const p of pages) { await patchInit(p, game, (s) => ({ ...s, hand: false, balls: [[0, 3000, 4000], [9, 1300, 1600]] })); await grabState(p, game); await record(p); } // 9番が左上のポケットの前
  await startGame(ctx);
  await waitFor(host, () => !!window.__s, null, 15000);
  await sleep(3500);
  const [p, other] = await q(host, () => window.__o.canMove) ? [host, g] : [g, host];
  const [x0, y0, w] = await q(p, () => { const r = document.querySelector('#board canvas').getBoundingClientRect(); return [r.left, r.top, r.width]; }), at = (x, y) => [x0 + x * w, y0 + y * w];
  const d = [0.07 - 0.3, 0.07 - 0.4], l = Math.hypot(...d);
  await p.mouse.move(...at(0.5, 1)); await p.mouse.down(); await p.mouse.move(...at(0.5 - (d[0] / l) * 0.2, 1 - (d[1] / l) * 0.2), { steps: 6 }); await p.mouse.up();
  for (const x of pages) if (!(await decided(x, 12000))) { await shot(p, 'even-shot'); return ok('決着まで進む', false); }
  for (const x of pages) await waitFor(x, () => document.getElementById('screen-play').classList.contains('in-lobby'), null, 40000);
  const [a, b] = await Promise.all([p, other].map(read)), last = Math.max(a.hold, b.hold);
  const row = (r) => ({ 待ち: r.hold, 段: r.at((x) => x.dock === '見える'), 帯が1つ減った: r.at((x) => x.drain === 1), 待合室: r.at((x) => x.lobby, 9000) }), v = { 打った人: row(a), もう1人: row(b), 作った人が打った: p === host };
  console.log('      （書き留め）' + JSON.stringify(v));
  ok('比べ: 打った人の方が、判子が早い', a.hold > 0 && a.hold + 400 < b.hold, v);
  ok('2人とも、残り時間の帯は遅い方の判子から減る', [v.打った人, v.もう1人].every((x) => near(x.帯が1つ減った, last + 1000, 600)), v);
  ok('2人とも、遅い方の判子から20秒で待合室へ戻る', [v.打った人, v.もう1人].every((x) => near(x.待合室, last + 20000, 1200)), v);
  return v;
}
