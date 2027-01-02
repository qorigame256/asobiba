// 部屋の側の小さな直し6つの確かめ（2027-01-02）。
//   ffw-kabe・ffw-shogi … 途中から観戦に入った人の早送りが終わっても（とばしても）、見ていた盤が同じ高さに残るか。自分で送っている間・遊び方を見ている間は送らないか
//   sit … 空いた席に入れたら「席に入れるか聞いています…」がすぐ消えるか（返事が来ないときは、今までどおり時間まで残る）
//   gap-colors・gap-daifugo・gap-poker・gap-hitai … 回の合間の「次の回へ」「OK」が、低いスマホ（375x667・390x664）で送らずに押せる所にあるか。ポーカーとひたいカードは、PC（1280x720）で字や札を隠さないか
//   gap-two … 人2人のポーカーで、OK を押しても札が動かないか。観戦の人には押す物が出ないか
//   gap-still … ポーカーとひたいカードで、勝負がついた瞬間と次の勝負が始まった瞬間に、名前の札が動かないか
//   ffw-end … 早送りの途中で決着しても、勝ち負けの見出しが画面の中に見えるか
//   wake … 通信の部品が届かず止まった画面が、画面に戻った・電波が戻ったときに自分でつなぎ直すか
//   judge … 多数決の陣地の「石を動かす」の観戦で、形勢の帯が途中から出ても盤が動かないか
//   使い方: node tools/run-checks.mjs tools/probes/waku0102-i.mjs [名前 …]
//     ほかの版を測る: APP=<app のフォルダ> ／ 絵を残す: SHOTS=<名前に付ける字>（WIDE=1 で横向き・PC・幅320） ／ 合間のボタンを好きな遊びで測る: GAPS="colors:10:match=3+deal=5,poker:6:hands=5"
import { kit, q, waitFor, grabState } from '../probe-kit.mjs';
import { ruleEvals } from '../play-common.mjs';
import { openRoom, begin } from './waku0102-d.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
const parse = (x) => { const [id, seats, r] = x.split(':'); return { id, seats: Number(seats) || 0, rules: r ? r.split('+') : [] }; };

/* ---------- 回の合間のボタン ---------- */
const PHONES = [[375, 667], [390, 664]];
const GAPS = {
  'gap-colors': ['colors:4:match=3+deal=5', 'colors:6:match=3+deal=5', 'colors:10:match=3+deal=5'],
  'gap-daifugo': ['daifugo:4:match=3', 'daifugo:5:match=3', 'daifugo:6:match=3'],
  'gap-poker': ['poker:4:hands=5', 'poker:6:hands=5', 'poker:6:mode=chips+end=hands+hands=5'],
  'gap-hitai': ['hitai:4:rounds=5', 'hitai:6:rounds=5'],
  'gap-env': (process.env.GAPS ?? '').split(',').filter(Boolean),
};
const btnAt = (p) => q(p, () => {
  const b = [...document.querySelectorAll('#board button')].find((x) => /次の回へ|最後の回へ|OK（次の勝負へ）|次の局へ|最終結果へ/.test(x.textContent)), T = (e) => e && Math.round(e.getBoundingClientRect().top + scrollY);
  const r = b?.getBoundingClientRect();
  const hit = r && document.elementFromPoint(r.left + r.width / 2, Math.min(innerHeight - 1, r.top + r.height / 2));
  // ボタンの下に隠れている字と札（字は行ごとの四角で見る。盤の外の飾りと、薄い影の分は数えない）
  const under = [], hide = (x) => { const w = Math.min(x.right, r.right) - Math.max(x.left, r.left), h = Math.min(x.bottom, r.bottom) - Math.max(x.top, r.top); return w > 2 && h > 2 ? `${Math.round(w)}x${Math.round(h)}` : ''; };
  if (r) {
    const W = document.createTreeWalker(document.querySelector('#board'), NodeFilter.SHOW_TEXT);
    for (let n; (n = W.nextNode());) {
      if (!n.data.trim() || n.parentElement.closest('.gap-row, .pcard, details')) continue;
      const g = document.createRange(); g.selectNodeContents(n);
      for (const x of g.getClientRects()) if (hide(x)) under.push(`${n.parentElement.className || n.parentElement.tagName}「${n.data.trim().slice(0, 16)}」${hide(x)}`);
    }
    for (const e of document.querySelectorAll('#board .pcard')) { const x = e.getBoundingClientRect(); if (hide(x)) under.push(`札 ${e.parentElement.className}「${e.getAttribute('aria-label') ?? e.textContent.trim().slice(0, 4)}」${hide(x)}`); }
  }
  return { 隠す: under, 秒: b && getComputedStyle(b, '::after').content !== 'none' ? b.dataset.left ?? '' : '', 字: b?.textContent ?? null, 上: r && Math.round(r.top), 下: r && Math.round(r.bottom), 送り: Math.round(scrollY), 画面: innerHeight, 押せる: !!r && r.top >= 0 && r.bottom <= innerHeight && (hit === b || b.contains(hit)), 盤: T(document.querySelector('#board')), 横: document.documentElement.scrollWidth - innerWidth,
    中: [...document.querySelectorAll('#board > *, #board .cc-gap > *')].map((e) => `${(e.className || e.tagName).split(' ')[0]}:${T(e)}+${Math.round(e.getBoundingClientRect().height)}`).join(' ') };
});
async function gapBtn(ctx, list) {
  const { ok, sleep } = ctx, out = {};
  const rest = list.map(parse);
  await Promise.all([0, 1].map(async () => {
    while (rest.length) {
      const spec = rest.shift(), name = `${spec.id}${spec.seats}人${/chips/.test(spec.rules.join()) ? '（チップ）' : ''}`;
      const p = await openRoom(ctx, { ...spec, size: PHONES[0] });
      try {
        await begin(p, spec.id, { fast: 40, gap: 60000 });
        const got = await waitFor(p, () => !window.__G?.result(window.__s) && [...document.querySelectorAll('#board button')].some((x) => /次の回へ|最後の回へ|OK（次の勝負へ）|次の局へ|最終結果へ/.test(x.textContent)), null, 70000);
        if (!ok(`${name}: 回の合間になる`, got)) continue;
        await sleep(1800);
        const foot = /^(poker|hitai)$/.test(spec.id); // ボタンが画面の下の端に付く遊び
        for (const size of foot ? [...PHONES, [667, 375], [1280, 720]] : PHONES) {
          await p.setViewportSize({ width: size[0], height: size[1] });
          await sleep(200);
          const v = await btnAt(p);
          await q(p, () => scrollTo(0, 0));
          await sleep(60);
          const top = await btnAt(p);
          await q(p, () => scrollTo(0, 1e5)); // 結果の表のいちばん下まで送っても、押せる所に付いてくる
          await sleep(60);
          const end = await btnAt(p);
          ok(`${name}: 合間のボタンが、送らずに押せる（${size.join('x')}）`, v.押せる && top.押せる && top.送り === 0 && v.横 <= 0, [v, top]);
          ok(`${name}: 下まで送っても、押せる（${size.join('x')}）`, end.押せる, end);
          console.log(`      ${name} ${size.join('x')}: ${v.字} 上 ${v.上}・下 ${v.下}／${v.画面}（頭から 下 ${top.下}・いちばん下まで送ると 上 ${end.上}）　盤の上 ${v.盤}　${process.env.PARTS ? v.中 : ''}`);
          if (foot) console.log(`        隠す（頭）: ${top.隠す.join(' ／ ') || 'なし'}`);
          if (foot && size[0] > 1000) ok(`${name}: PC では、合間のボタンが字や札を隠さない`, !top.隠す.length, top);
          if (spec.id === 'poker') ok(`${name}: ボタンに残りの秒数が出て、決め手の一言を隠さない（${size.join('x')}）`, /^\d+$/.test(top.秒) && !top.隠す.some((x) => /pk-why/.test(x)), top);
          if (foot && size[0] === 667) ok(`${name}: 横にしたスマホでも、合間のボタンが役の名前を隠さない（端の 8px まで）`, !top.隠す.some((x) => /cc-tag/.test(x) && Number(/(\d+)x\d+$/.exec(x)[1]) > 8), top);
          if (spec.id === 'hitai') ok(`${name}: 合間のボタンが、場の点とめくられた自分の札を隠さない（${size.join('x')}）`, !top.隠す.some((x) => /pk-pot|pk-hand/.test(x)), top);
          out[`${name} ${size.join('x')}`] = v.下;
        }
        for (const [w, h, dark] of process.env.SHOTS ? (process.env.WIDE ? [[812, 375], [1280, 800], [320, 568, true]] : [PHONES[0]]) : []) { // 幅320 は、夜の色と字「大きい」で
          await p.setViewportSize({ width: w, height: h });
          await q(p, (d) => { if (d) { document.documentElement.dataset.skin = 'yoru'; document.documentElement.classList.add('big-text'); } scrollTo(0, 0); }, dark);
          await sleep(300);
          await ctx.shot(p, `gap-${spec.id}${spec.seats}${process.env.WIDE ? '-' + w : ''}-${process.env.SHOTS}`);
        }
      } finally { await p.context().close(); }
    }
  }));
  return out;
}

// 札と場がそのまま残る遊び（ポーカー・ひたいカード）: 勝負がついた瞬間と、次の勝負が始まった瞬間に、名前の札が上下に動かない（盤の上の端から測る。CPU の手で進めた局面を、部屋の画面に描く）。
// 場は、名前の札に付く印（「◯枚交換」・役の名前）の分だけ前から動くので、値を書き出すだけにする
async function gapStill(ctx) {
  const { host, ok } = ctx, out = {};
  for (const size of [[390, 664], [320, 568]]) {
    await host.setViewportSize({ width: size[0], height: size[1] });
    for (const [id, n, rules] of [['poker', 4, { hands: 5 }], ['poker', 6, { hands: 5 }], ['poker', 4, { mode: 'chips', end: 'hands', hands: 5 }], ['hitai', 4, { rounds: 5 }], ['hitai', 6, { rounds: 5 }]]) {
      const v = await q(host, async ([id, n, rules]) => {
        const G = (await import(new URL('js/games/index.js', location.href).href)).GAMES[id];
        for (const e of document.querySelectorAll('.screen')) e.hidden = e.id !== 'screen-play';
        const root = document.getElementById('board'), names = ['あなた', 'さくら', 'ゆうき', '🤖ロボ太', '🤖ピコ', '🤖ギア'].slice(0, n), all = [...Array(n).keys()];
        const R = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...rules, cpu: 'normal' }, at = (sel) => Math.round(root.querySelector(sel).getBoundingClientRect().top - root.getBoundingClientRect().top);
        const act = (s, p) => (G.canAct ? G.canAct(s, p) : G.turn(s) === p), end = (s) => (id === 'poker' ? s.h.phase : s.phase) === 'end';
        const draw = (s) => { G.render(root, s, { me: 0, names, canMove: !G.result(s) && act(s, 0), onMove() {}, fresh: false, watching: false, away: [], cpu: [], sub: [], hidden: [] }); return [at('.cc-opps'), at('.pk-table'), !!root.querySelector('.gap-row .btn')]; };
        let s = G.init(n, 12345, { rules: R });
        const L = [];
        for (let i = 0; i < 300 && L.length < 4; i++) {
          let t = null;
          for (const p of Number.isInteger(G.turn(s)) ? [G.turn(s)] : all) { const m = G.cpu(s, p, R); t = m && G.apply(s, { p, ...m }); if (t) break; }
          if (!t || G.result(t)) break;
          if (end(s) !== end(t)) L.push([end(t) ? '勝負がつく' : '次が始まる', draw(s), draw(t)]);
          s = t;
        }
        return L;
      }, [id, n, rules]), name = `${{ poker: 'ポーカー', hitai: 'ひたいカード' }[id]}${n}人${rules.mode ? '（チップ）' : ''}・幅${size[0]}`;
      ok(`${name}: 勝負がついても、次が始まっても、名前の札が動かない`, v.length >= 2 && v.some((x) => x[0] === '勝負がつく' && x[2][2]) && v.every(([, a, b]) => a[0] === b[0]), v);
      out[name] = v.map(([w, a, b]) => `${w} 札${a[0]}→${b[0]} 場${a[1]}→${b[1]}`).slice(0, 2).join('・');
    }
  }
  return out;
}

// 人2人のポーカー: OK を押しても札が動かない・押した人には「OK ✓」・待つ人数の字はボタンのすぐ上・観戦の人には押す物が出ない
async function gapTwo(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  for (const p of [host, g]) await grabState(p, 'poker');
  await ctx.readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  for (const p of [host, g]) await waitFor(p, () => !!window.__o, null, 10000);
  const w = await ctx.join('見る人');
  await sleep(2500);
  for (let i = 0; i < 12; i++) { // 交換なしで進める
    const done = await q(host, () => window.__s.h.phase === 'end');
    if (done) break;
    for (const p of [host, g]) await q(p, () => { const o = window.__o, s = window.__s; if (o.canMove) o.onMove(window.__G.cpu(s, o.me, { cpu: 'weak' })); });
    await sleep(500);
  }
  // 位置は offsetTop で見る（手札が沈む・役の札が持ち上がる動きを数えない）
  const see = (p) => q(p, () => { const c = [...document.querySelectorAll('#board .cc-opp, #board .pk-hand .pcard')].map((e) => e.offsetTop), row = document.querySelector('#board .gap-row'), n = document.querySelector('#board .pk-hint'); return { 札: c.join(), 行: row && [row.textContent, Math.round(row.getBoundingClientRect().height)], 字: n && row && Math.round(row.getBoundingClientRect().top - n.getBoundingClientRect().bottom), 押す物: !!row?.querySelector('button'), 場面: window.__s?.h.phase, 回: window.__s?.handNo }; });
  await sleep(2200);
  await q(host, () => scrollTo(0, 1e5)); // いちばん下まで送って、ボタンを画面の端から離してから測る
  await sleep(100);
  const a = await see(host), v = await q(w, () => ({ 行: document.querySelector('#board .gap-row')?.textContent ?? null, 字: document.querySelector('#board .pk-hint')?.textContent ?? null }));
  ok('前提: 勝負がついて、2人に OK のボタンが出ている', a.場面 === 'end' && a.押す物 && (await see(g)).押す物, a);
  ok('「OK ◯/◯人」の字は、ボタンのすぐ上', a.字 >= 0 && a.字 <= 24, a);
  ok('観戦の人には押す物が出ず、待っている人数の字は出る', v.行 === null && /OK 0\/2人/.test(v.字 ?? ''), v);
  await host.click('#board .gap-row button');
  ok('OK を押すと「OK ✓」になる', await waitFor(host, () => document.querySelector('#board .gap-row')?.textContent === 'OK ✓', null, 3000), await see(host));
  const b = await see(host);
  if (process.env.SHOTS) await shot(host, `${process.env.SHOTS}-poker-ok`);
  ok('OK を押しても、札が動かない', b.場面 === 'end' && b.札 === a.札 && b.行?.[1] === a.行[1], [a, b]);
  const size = host.viewportSize(); // 低い画面のいちばん上に戻しても、押した印は画面の下の端に残る
  await host.setViewportSize({ width: 375, height: 480 });
  await q(host, () => scrollTo(0, 0));
  await sleep(100);
  const c = await q(host, () => { const r = document.querySelector('#board .gap-row').getBoundingClientRect(), n = document.querySelector('#board .pk-hint').getBoundingClientRect(); return { 行: [Math.round(r.top), Math.round(r.bottom)], 秒数の字: Math.round(n.top), 画面: innerHeight }; });
  ok('押したあとの「OK ✓」は、ページのいちばん上でも画面の中にある', c.行[0] >= 0 && c.行[1] <= c.画面 && c.秒数の字 > c.画面, c);
  await host.setViewportSize(size);
  await g.click('#board .gap-row button');
  ok('2人とも押すと、次の勝負へ進む', await waitFor(host, () => window.__s.handNo === 2 && !document.querySelector('#board .gap-row'), null, 6000), await see(host));
}

/* ---------- 早送りが終わっても、見ていた盤が跳ばない ---------- */
const keepTop = () => { // 描き替えごとに、早送り中か・盤の上の端（画面の上から）・送った量
  const L = window.__top = [];
  const f = () => { requestAnimationFrame(f); const b = document.getElementById('board'); if (!b?.firstElementChild || document.getElementById('screen-play').hidden) return; L.push([!!document.querySelector('.ffw-bar'), Math.round(b.getBoundingClientRect().top * 10) / 10, Math.round(scrollY)]); };
  requestAnimationFrame(f);
};
async function ffw(ctx) {
  const { host, ok, sleep, game, shot } = ctx;
  await grabState(host, game);
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await waitFor(host, () => !!window.__o, null, 10000);
  await q(host, () => { window.__G.cpuDelay = () => 60; });
  const want = 18, end = Date.now() + 40000;
  while (Date.now() < end && !(await q(host, (n) => window.__o.canMove && (window.__n = JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find((k) => k.startsWith('bg2-room-')))).moves.length) >= n, want))) { // 自分の番で止めておく
    await q(host, () => { const o = window.__o, s = window.__s, G = window.__G; if (!o.canMove) return; const R = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), cpu: 'weak' }; for (let i = 0; i < 20; i++) { const m = G.cpu(s, s.turn ?? 0, R), n = G.apply(s, m); if (n && !G.result(n)) { o.onMove(m); return; } } });
    await sleep(120);
  }
  ok('前提: 手がたまって、部屋を作った人の番で止まっている', await q(host, (n) => window.__n >= n && !window.__G.result(window.__s), want), await q(host, () => window.__n));
  const w = await ctx.join('見る人');
  await w.addInitScript(keepTop);
  // Chrome は、見ている所の上が伸びると自分で送りを直すことがある（iPhone の Safari には長く無かった働き）。直されると送り忘れが隠れるので切る
  await w.addInitScript(() => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'html { overflow-anchor: none; }'; document.head.append(s); }));
  const out = {};
  const one = async (label, size, act, check, pre) => {
    await w.setViewportSize({ width: size[0], height: size[1] });
    await w.reload();
    if (!ok(`${label}（${size.join('x')}）: 早送りが出る`, await waitFor(w, () => !!document.querySelector('.ffw-bar'), null, 9000))) return;
    await sleep(500); // 画面が下から持ち上がって出る動きが終わるまで
    await act?.();
    ok(`${label}（${size.join('x')}）: 早送りが終わる`, await waitFor(w, () => !document.querySelector('.ffw-bar'), null, 9000));
    await sleep(500);
    const L = await q(w, () => window.__top), k = L.findLastIndex((x) => x[0]), was = L[k], now = L.at(-1), room = await q(w, () => document.documentElement.scrollHeight - innerHeight - scrollY);
    const v = { 前: was[1], 後: now[1], 動いた: Math.round((now[1] - was[1]) * 10) / 10, 送った: now[2] - was[2], ページの残り: Math.round(room), 途中: L.slice(k + 1).some((x) => Math.abs(x[1] - now[1]) > 1) };
    console.log(`      ${game} ${label} ${size.join('x')}: 盤の上の端 ${v.前} → ${v.後}（送った ${v.送った}・ページの残り ${v.ページの残り}）`);
    check(`${label}（${size.join('x')}）`, v);
    out[`${label} ${size.join('x')}`] = v.動いた;
    if (process.env.SHOTS) await shot(w, `${process.env.SHOTS}-ffw-${game}-${size[0]}-${out.n = (out.n ?? 0) + 1}`);
  };
  const still = (label, v) => ok(`${label}: 盤が同じ高さに残る（ページの下の端に着いたら、着いた所まで）`, !v.途中 && (Math.abs(v.動いた) <= 1 || (v.ページの残り <= 1 && v.送った > 20)), v);
  const free = (label, v) => ok(`${label}: 送らない`, v.送った === 0, v);
  await one('終わりまで見る', [390, 844], null, still);
  await one('終わりまで見る', [320, 568], null, still);
  await one('終わりまで見る', [812, 375], null, still);
  await one('「⏭ 今の盤へ」で飛ばす', [320, 568], () => q(w, () => [...document.querySelectorAll('#controls button')].find((b) => b.textContent.includes('今の盤へ')).click()), still); // 道具の click は押す前にページを送るので使わない
  await one('盤を押して飛ばす', [320, 568], () => q(w, () => document.getElementById('board').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }))), still);
  // CPU の顔の絵は描き直しのすぐあとに入り、札が1px ほど広がる。1段にちょうど収まっていた順番の帯が2段になると、送る量が91px 足りなかった（390x844 で、CPU の名前しだい）ので、いつも段が増えるように札を広げて見る
  await one('顔の絵が入ると、順番の帯の段が増えるとき', [320, 568], () => q(w, () => { const s = document.createElement('style'); s.textContent = '.turn-band .turn-card:has(.robo) { min-width: 250px !important; }'; document.head.append(s); }), still);
  await one('少し送ってから見る', [320, 568], () => q(w, () => scrollTo(0, 60)), still);
  await one('自分で画面を動かしている間', [320, 568], () => q(w, () => { window.__k = setInterval(() => window.dispatchEvent(new WheelEvent('wheel')), 100); }), free);
  await one('遊び方を見ている間', [390, 844], () => q(w, () => document.getElementById('btn-howto').click()), free);
  return out;
}

// 早送りの途中で、部屋を作った人が参りました（リバーシの20手から）: 早送りが終わったあと、勝ち負けの見出しが画面の中に見える
async function ffwEnd(ctx) {
  const { host, ok, sleep, game, shot } = ctx;
  await grabState(host, game);
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await waitFor(host, () => !!window.__o, null, 10000);
  await q(host, () => { window.__G.cpuDelay = () => 60; });
  const end = Date.now() + 30000, count = () => q(host, () => JSON.parse(sessionStorage.getItem(Object.keys(sessionStorage).find((k) => k.startsWith('bg2-room-')))).moves.length);
  while (Date.now() < end && !((await count()) >= 20 && await q(host, () => window.__o.canMove))) {
    await q(host, () => { const o = window.__o, s = window.__s, G = window.__G; if (!o.canMove) return; const R = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), cpu: 'weak' }; for (let i = 0; i < 30; i++) { const m = G.cpu(s, s.turn ?? 0, R), n = G.apply(s, m); if (n && !G.result(n)) { o.onMove(m); return; } } });
    await sleep(110);
  }
  const w = await ctx.join('見る人');
  await w.setViewportSize({ width: 320, height: 568 });
  await w.reload();
  ok('前提: 早送りが出る', await waitFor(w, () => !!document.querySelector('.ffw-bar'), null, 9000), await count());
  await sleep(600);
  await q(host, () => window.__o.onMove({ t: 'give', give: true }));
  await sleep(300);
  ok('前提: 早送りの途中で決着した', await q(w, () => !!document.querySelector('.ffw-bar')));
  await waitFor(w, () => !document.querySelector('.ffw-bar'), null, 9000);
  await sleep(700);
  const v = await q(w, () => { const r = document.querySelector('#status .status-main').getBoundingClientRect(); return { 見出し: document.querySelector('#status .status-main').textContent, 上: Math.round(r.top), 下: Math.round(r.bottom), 送り: Math.round(scrollY), 画面: innerHeight }; });
  ok('早送りの途中で決着しても、勝ち負けの見出しが画面の中に見える', /勝ち/.test(v.見出し) && v.上 >= 0 && v.下 <= v.画面, v);
  if (process.env.SHOTS) await shot(w, `${process.env.SHOTS}-ffw-end`);
  return v;
}

/* ---------- 空いた席に入れたら、聞いている間の一言は消す ---------- */
async function sit(ctx) {
  const { host, guests: [a], ok, sleep, game, shot } = ctx;
  for (const p of [host, a]) await grabState(p, game);
  await ctx.readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await waitFor(host, () => !!window.__o, null, 10000);
  await sleep(1500);
  const x = await ctx.join('見る人');
  await grabState(x, game);
  await a.click('#btn-leave');
  await a.locator('.invite-pop button', { hasText: '出る' }).first().click();
  const btn = (p) => p.locator('#controls button', { hasText: 'の代わりに入る' });
  const arm = (p) => q(p, () => { const L = window.__t = [], t0 = performance.now(); const f = () => { const v = [...document.querySelectorAll('#toast > :not(.out)')].map((e) => e.textContent).join(' ｜ '); if (v !== (L.at(-1)?.[1] ?? '')) L.push([Math.round(performance.now() - t0), v]); requestAnimationFrame(f); }; f(); });
  // 1 返事が来ないとき: 今までどおり、時間まで残る
  await btn(x).waitFor();
  await q(host, () => { const J = JSON.parse; JSON.parse = function (t) { const m = J.apply(this, arguments); return window.__noSit && m?.type === 'sit' ? null : m; }; window.__noSit = true; });
  await arm(x);
  await btn(x).click();
  await sleep(3200);
  const no = await q(x, () => window.__t), up = no.find((e) => /聞いています/.test(e[1]))?.[0], gone = no.find((e) => e[0] > up && !/聞いています/.test(e[1]))?.[0];
  ok('返事が来ないときは、今までどおり2秒ほど残る', up !== undefined && gone - up > 1500, no);
  await q(host, () => { window.__noSit = false; });
  // 2 入れたとき
  await arm(x);
  await btn(x).click();
  ok('席に入れる', await waitFor(x, () => window.__o?.me >= 0 && document.querySelector('#toast')?.textContent.includes('代わりに入りました'), null, 8000));
  await sleep(300);
  if (process.env.SHOTS) await shot(x, `${process.env.SHOTS}-sit`);
  const yes = await q(x, () => window.__t);
  ok('「代わりに入りました」と一緒に「聞いています…」が残らない', yes.some((e) => /聞いています/.test(e[1])) && yes.some((e) => /あなたが.*代わりに入りました/.test(e[1])) && !yes.some((e) => /聞いています/.test(e[1]) && /代わりに入りました/.test(e[1])), yes);
  return yes;
}

/* ---------- つながりませんでしたの画面に戻ったら、自分でつなぎ直す ---------- */
async function wake(ctx) {
  const { host, base, code, ok, sleep, errs } = ctx;
  const phone = async (who) => {
    const c = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' }), p = await c.newPage();
    p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
    p.part = { cut: true, n: 0 };
    await p.route('**/mqtt.min.js', async (r) => { p.part.n += 1; if (p.part.cut) { await r.abort().catch(() => {}); return; } await r.continue().catch(() => {}); });
    await p.goto(base);
    await p.click('#join-code');
    await p.keyboard.type(code);
    await p.fill('#ask-name', who);
    await p.press('#ask-name', 'Enter');
    return p;
  };
  const stuck = (p) => waitFor(p, () => /つながりませんでした/.test(document.querySelector('#status').textContent) && [...document.querySelectorAll('#controls button')].some((b) => b.textContent.includes('もう一度つなぐ')), null, 8000);
  const inRoom = (p, who) => waitFor(p, (who) => document.querySelector('#board').textContent.includes(who) && !/つながりませんでした/.test(document.querySelector('#status').textContent), who, 12000);
  const go = (p, v) => q(p, (v) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await Promise.all([
    (async () => { // 別のアプリで電波を直して戻る
      const p = await phone('戻る人');
      if (!ok('前提: 部品が届かず「つながりませんでした」', await stuck(p), [p.part.n, await q(p, () => [document.querySelector('#status').textContent, document.querySelector('#controls').textContent, typeof mqtt])])) return;
      const n = p.part.n;
      await go(p, 'hidden');
      await q(p, () => window.dispatchEvent(new Event('online')));
      await sleep(300);
      ok('裏にいる間は、つなぎ直さない', p.part.n === n, [n, p.part.n]);
      await go(p, 'visible');
      const again = await stuck(p);
      await sleep(1500);
      ok('まだ届かないときに戻っても、1回だけ取りに行って同じ知らせに戻る', again && p.part.n === n + 1, [again, n, p.part.n]);
      await go(p, 'hidden');
      p.part.cut = false;
      await go(p, 'visible');
      ok('電波が戻ってから画面に戻ると、押さなくても部屋に入る', await inRoom(p, '戻る人'), await q(p, () => document.querySelector('#status').textContent));
      // つながっている部屋には何もしない
      const m = p.part.n;
      await q(p, () => window.dispatchEvent(new Event('online')));
      await go(p, 'hidden'); await go(p, 'visible');
      await sleep(800);
      ok('つながっているときは、何もしない', p.part.n === m && !(await q(p, () => /つなぎ直して|つながりませんでした/.test(document.body.innerText))), [m, p.part.n]);
    })(),
    (async () => { // 画面を開いたまま電波が戻る
      const p = await phone('待つ人');
      if (!ok('前提: もう1台も「つながりませんでした」', await stuck(p))) return;
      p.part.cut = false;
      await q(p, () => window.dispatchEvent(new Event('online')));
      ok('電波が戻った知らせ（online）だけでも、部屋に入る', await inRoom(p, '待つ人'), await q(p, () => document.querySelector('#status').textContent));
    })(),
  ]);
}

/* ---------- 観戦の形勢の帯が途中から出ても、盤が動かない（多数決の陣地の石を動かす） ---------- */
async function judge(ctx) {
  const { host, guests: [g, w], ok, sleep } = ctx;
  for (const p of [host, g, w]) await grabState(p, 'tasuu');
  await q(host, async () => { window.__T = await import(new URL('js/games/tasuu.js', location.href).href); });
  for (const x of ruleEvals('tasuu', ['players=2', 'shift=true'])) await host.evaluate(x.eval); // 人が3人入ると3人の対局になるので、決め直す
  await sleep(500);
  await ctx.readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  for (const p of [host, g, w]) await waitFor(p, () => !!window.__o, null, 10000);
  await sleep(2500);
  const rec = (p) => q(p, () => { const L = window.__j = []; const f = () => { requestAnimationFrame(f); const b = document.getElementById('board'), j = document.querySelector('#status > .judge-bar'); if (!b.firstElementChild || window.__G.result(window.__s)) return; const v = [Math.round((b.getBoundingClientRect().top + scrollY) * 10) / 10, !j ? 'なし' : getComputedStyle(j).visibility === 'hidden' ? '見えない' : '見える', j?.getAttribute('aria-hidden') ?? '']; if (JSON.stringify(v) !== JSON.stringify(L.at(-1))) L.push(v); }; f(); });
  for (const p of [host, w]) await rec(p);
  const moves = [0, 1, 2, 3, 'shift', 'shift', 4, 0];
  for (const m of moves) {
    const s = await q(host, () => JSON.stringify(window.__s));
    for (const p of [host, g]) await q(p, ([m, T]) => { const o = window.__o, s = window.__s; if (o.canMove) o.onMove(m === 'shift' ? T[0] : m); }, [m, m === 'shift' ? await q(host, () => window.__T.shiftMoves(window.__s)) : null]);
    await waitFor(w, (s) => JSON.stringify(window.__s) !== s, s, 6000);
    await sleep(350);
  }
  const v = await q(w, () => window.__j), me = await q(host, () => window.__j), st = await q(w, () => window.__s.shift.every(Boolean));
  console.log(`      観戦の画面: ${JSON.stringify(v)}`);
  ok('前提: 2人とも石を動かし、観戦の画面に形勢の帯が出た', st && v.at(-1)[1] === '見える', v);
  ok('観戦の画面の盤は、帯が出る前から出たあとまで動かない', new Set(v.map((x) => x[0])).size === 1, v);
  ok('数えられない間の帯は、見えず、読み上げにも出ない', v[0][1] === '見えない' && v[0][2] === 'true' && v.at(-1)[2] === '', v);
  ok('対局している人の画面には、場所も取らない', me.every((x) => x[1] === 'なし'), me);
}

const gapChecks = Object.fromEntries(Object.entries(GAPS).filter(([, l]) => l.length).map(([n, l]) => [n, { game: l[0].split(':')[0], args: ['--guests', '0', ...APP], max: 200 }]));
export const checks = {
  ...gapChecks,
  'gap-two': { game: 'poker', args: ['--guests', '1', '--rule', 'hands=5', ...APP], max: 120 },
  'gap-still': { game: 'poker', args: ['--guests', '0', ...APP], max: 60 },
  'ffw-end': { game: 'reversi', args: ['--guests', '0', ...APP], max: 120 },
  'ffw-kabe': { game: 'kabe', args: ['--guests', '0', '--rule', 'players=4', ...APP], max: 200 },
  'ffw-shogi': { game: 'shogi', args: ['--guests', '0', ...APP], max: 200 },
  sit: { game: 'kaijo', args: ['--guests', '1', '--cpus', '2', '--size', '320x568', ...APP], max: 120 },
  wake: { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 120 },
  judge: { game: 'tasuu', args: ['--guests', '2', '--rule', 'shift=true', ...APP], max: 120 },
};
export default kit({
  ...Object.fromEntries(Object.entries(GAPS).map(([n, l]) => [n, (ctx) => gapBtn(ctx, l)])),
  'gap-two': gapTwo, 'gap-still': gapStill, 'ffw-end': ffwEnd, 'ffw-kabe': ffw, 'ffw-shogi': ffw, sit, wake, judge,
});
