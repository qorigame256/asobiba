// 2027-01-01 の直しを別の目で読み返して見つかった、部屋とホームの不具合の確かめ（tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/review0101-main.mjs [名前 …]（直した写しで流すとき: APP=<フォルダ> を付ける）
//   cross-1・cross-2 … みんなで一斉に選ぶ遊び7本: 2人がほぼ同時に決めても、友だちの画面で、開いた局面が「新しい手」として1回だけ描かれる（答えが先に出てから、数え上げや札めくりが始めから流れない）
//   cross-end     … 指スマの決着の回を2人同時に: 友だちの画面で、数え上げ → 勝ち負けの見出しと判子 の順に出て、判子は1回だけ
//   press-lobby   … 待合室の「＋」（CPU を足す）・CPU の丸・「詳細設定」の見出し・名前の札を、マウスで押している間に描き直されても効く
//   press-shift   … 待合室の詳細設定を押している間に、人が入って一覧が伸び、段が下へずれても、押した行の設定だけが変わる（前からある行の同じ字の札を押さない）。離した所がずれたとき・小窓が開いて隠れたときは、押したことにしない
//   press-seat    … 盤のゲームの待合室の、席の枠も同じ
//   press-cut     … 下の半分が下の段に隠れた席の枠・名前の札も、見えている所を押していれば効く。段が下へずれて、押した札が下の段の後ろへ入っても効く
//   press-renum   … 席を選んで別の席の CPU を押している間に、友だちがその席に座ったら、何も起きない（残りの CPU と入れ替わらない）
//   press-menu    … 対局中の「⚙ 部屋のメニュー」も同じ
//   home-hit      … 字でさがした結果を下へ送って部屋へ入り、出ると、見ていた所へ戻る（さがしていないときも）
//   home-sum      … さがした結果から部屋へ入って1局遊び、出たとき: 上に「部屋のまとめ」の札が足されても、消えても、見ていた札が同じ所にある
//   invite-count  … 友だちがタブを閉じて招待のリンクを開き直すと、名前の小窓の人数に、出ていった自分を数えない
//   invite-host   … 部屋を作った人が、自分の部屋の招待のリンクを別のタブで開くと、遊びと自分の名前・ほかの人の数が出る（「だれかいます」にならない）
//   refit-1〜3    … 横にしたスマホで、対局の途中に待合室を見て（ページは頭へ戻る）、「対局の画面に戻る」で戻ったら、盤が見える所までもう一度送る。
//                   「？遊び方」を読んでいる間に問題が出たときは、閉じたときに送る（1問に1回だけ送る遊び12本）
//   end-1・end-2  … iPhone SE の大きさと背の低い PC の窓で、早回しで最後まで進め、決着したら「◯◯の勝ち！」の見出しが画面の中に見える（遊びの間に下へ送ったままにしない）
//   menu-left     … 前の対局で開けたままの「⚙ 部屋のメニュー」が、決着で盤が低くなって画面に入ってきても、見出しへ戻す。決着の前からメニューを見ていたときは動かさない。「みんなで待合室へ」では、いつも頭から見せる
//   howto-left    … 横にしたスマホで「？遊び方」を開いたまま、盤まで送って遊んで決着したら、見出しが下の大きなボタンに隠れずに見える
//   howto-play    … 「？遊び方」を開いたまま自分で盤まで送って遊ぶ人: 自分の1手（色水づくりの続けて押す絵の具）でも、ほかの人の答えでも、ページが動かない
//   howto-once    … 同じ開け方で、ページを送る機会が1回しか無い遊び（積み上げタワー・1問だけの数字つなぎ）でも、決着したら見出しが見える
//   howto-back    … 送ったあとで頭へ戻って「？遊び方」を開け、同じ問題のうちに閉じると、盤の所へ送り直す
//   next-room     … ページを下へ送る遊びの途中で部屋を出て、別の部屋で五目並べ: 勝ちが決まったあと、決め手が見えている所からページが勝手に動かない
//   next-refit    … 横にしたスマホで、部屋を出て同じ画面のまま入り直したとき、まだ続いている同じ問題でも、盤が見える所まで送る
// 壊す確認の計画は tools/break-plans/review0101-main.json。cross-* は、同じブラウザの中だけの部屋（unverified-0101-g4.mjs の localRoom）で流す。
import { kit, q, waitFor, startGame, grabState, rejoinByCode } from '../probe-kit.mjs';
import { localRoom } from './unverified-0101-g4.mjs';
import { from } from './unverified-1229b.mjs';

const app = process.env.APP ? ['--app', process.env.APP] : [];
const g = (n) => ['--guests', String(n), ...app];
const NIM = { game: 'nim', args: g(0), max: 100 };
export const checks = {
  'cross-1': NIM, 'cross-2': NIM, 'cross-end': NIM,
  'press-lobby': { game: 'nim', args: g(1), max: 75 },
  'press-shift': { game: 'doubt', args: g(2), max: 90 },
  'press-seat': { game: 'reversi', args: g(1), max: 75 },
  'press-menu': { game: 'yubisuma', args: g(1), max: 75 },
  'press-cut': NIM, 'press-renum': NIM, 'next-room': NIM, 'next-refit': NIM,
  'howto-play': NIM, 'howto-once': NIM, 'howto-back': NIM,
  'home-hit': { game: 'nim', args: g(0), max: 90 },
  'home-sum': { ...NIM, max: 100 },
  'invite-count': { game: 'nim', args: g(1), max: 75 }, 'invite-host': NIM,
  'refit-1': { ...NIM, max: 120 }, 'refit-2': { ...NIM, max: 120 }, 'refit-3': { ...NIM, max: 120 },
  'end-1': { ...NIM, max: 120 }, 'end-2': { ...NIM, max: 120 }, 'menu-left': { ...NIM, max: 90 }, 'howto-left': { ...NIM, max: 90 },
};
export default kit({
  'cross-1': (c) => cross(c, [['yubisuma'], ['acchi'], ['kaidan'], ['tamebeam', ['lives=3']]]), 'cross-2': (c) => cross(c, [['seri'], ['hitblow', ['mode=race']], ['blackjack', [], 1]]), 'cross-end': crossEnd,
  'press-lobby': pressLobby, 'press-shift': pressShift, 'press-seat': pressSeat, 'press-menu': pressMenu, 'press-cut': pressCut, 'press-renum': pressRenum, 'next-room': nextRoom, 'next-refit': nextRefit, 'howto-play': howtoPlay, 'howto-once': howtoOnce, 'howto-back': howtoBack, 'home-hit': homeHit, 'home-sum': homeSum, 'invite-count': inviteCount, 'invite-host': inviteHost,
  'refit-1': (c) => refit(c, [['anzan'], ['nearpin'], ['numtouch'], ['tower']]), 'refit-2': (c) => refit(c, [['hitofude'], ['iraira'], ['tsunagi'], ['iromizu']]), 'refit-3': (c) => refit(c, [['kotoba'], ['fukuwarai'], ['kaijo', ['steal=true']], ['yaminabe']]),
  'end-1': (c) => endHead(c, [['hitofude', 375, 553], ['numtouch', 375, 553], ['kotoba', 375, 553]]), 'end-2': (c) => endHead(c, [['fukuwarai', 375, 553], ['suika', 375, 553], ['kotoba', 1366, 650]]), 'menu-left': menuLeft, 'howto-left': howtoLeft,
});

/* ---------- みんなで一斉に選ぶ ---------- */
// 2人が同じ瞬間に打つ（ms は、2つの画面の打つ時刻をそろえるための待ち）
const both = (pages, moves) => { const at = Date.now() + 120; return Promise.all(pages.map((p, i) => q(p, ([at, m]) => new Promise((done) => { setTimeout(() => { if (m) window.__o.onMove(m); done(1); }, at - Date.now()); }), [at, moves[i]]))); };
// 描いた局面を、新しい手として描いたか（fresh）と一緒に書き留める
const armFresh = (p) => q(p, () => {
  const G = window.__G, R = G.render;
  window.__r = [];
  G.render = function (root, s, o) { if (root?.isConnected && !/^\(\) => \{\s*\}$/.test(String(o?.onMove))) window.__r.push({ t: Math.round(performance.now()), k: JSON.stringify(s), fresh: !!o.fresh }); return R.apply(this, arguments); };
});
async function cross(ctx, list) {
  const out = {};
  for (const [id, rules = [], rounds = 3] of list) {
    const c = await localRoom(ctx, id, { rules, names: ['みか'], w: 390 });
    for (const p of c.pages) await grabState(p, id);
    await armFresh(c.guests[0]);
    await startGame(c);
    const bad = [], seen = [];
    for (let k = 0; k < rounds; k++) {
      const can = await Promise.all(c.pages.map((p) => waitFor(p, () => !!window.__o?.canMove && !window.__G.result(window.__s), null, 12000)));
      if (!can.every(Boolean)) { seen.push('両方が選べる場面が来ない'); break; }
      await c.sleep(500);
      const moves = [];
      for (const p of c.pages) moves.push(await q(p, () => { const v = window.__o.me, m = window.__G.cpu(window.__s, v); return m && { ...m }; }));
      const n = await q(c.guests[0], () => window.__r.length);
      await both(c.pages, moves);
      await c.sleep(1100);
      const L = (await q(c.guests[0], (n) => window.__r.slice(n), n));
      // 同じ局面が、2回目より後に「新しい手」として描かれた / 一度進んだ局面が、前へ戻った
      const keys = [...new Set(L.map((x) => x.k))], row = L.map((x) => `${keys.indexOf(x.k)}${x.fresh ? '*' : ''}`).join(' ');
      const late = L.filter((x, i) => x.fresh && L.findIndex((y) => y.k === x.k) < i).length, back = L.filter((x, i) => i && x.k !== L[i - 1].k && L.findIndex((y) => y.k === x.k) < i).length;
      seen.push(row);
      if (late || back) bad.push({ 回: k + 1, あとから新しい手になった: late, 前へ戻った: back, 描いた順: row });
      await c.sleep(900);
    }
    out[id] = seen;
    c.ok('前提: どの回も2人同時に選べて、局面が進んだ', seen.length === rounds && seen.every((x) => x.includes('1*')), seen);
    c.ok('1 友だちの画面で、開いた局面が「新しい手」として1回だけ描かれ、前へ戻らない', !bad.length, bad);
    await c.close();
  }
  return out;
}
async function crossEnd(ctx) {
  const c = await localRoom(ctx, 'yubisuma', { names: ['みか'], w: 390 }), [mika] = c.guests;
  await from(c);
  await q(mika, () => {
    window.__L = []; let was = ''; const t0 = performance.now();
    const look = () => {
      const m = document.querySelector('#status .status-main'), v = m && getComputedStyle(m).visibility !== 'hidden' && Number(getComputedStyle(m).opacity) > 0.1 ? m.textContent.replace(/\s+/g, '') : '（隠れている）', b = document.querySelector('.ys-last')?.textContent ?? '';
      const s = { 帯: /数える/.test(b) ? '数え上げ' : /上がった親指は/.test(b) ? '答え' : b ? 'ほか' : '', 見出し: /勝ち|負け|抜けた/.test(v) ? v : '', 判子: document.querySelectorAll('.end-stamp').length, もう一回: !!document.querySelector('#dock button')?.checkVisibility({ visibilityProperty: true }) };
      const k = JSON.stringify(s);
      if (k !== was) { was = k; window.__L.push({ t: Math.round(performance.now() - t0), ...s }); }
      requestAnimationFrame(look);
    };
    look();
  });
  const sees = [];
  for (let k = 0; k < 6; k++) { // 親がいつも当てる（2人とも1本上げて「2」）。3回目で、先に親になった人が抜ける
    const can = await Promise.all(c.pages.map((p) => waitFor(p, () => !!window.__o?.canMove && !window.__G.result(window.__s), null, 9000)));
    if (!can.every(Boolean)) break;
    await c.sleep(400);
    const moves = await Promise.all(c.pages.map((p) => q(p, () => { const s = window.__s; return { t: 'pick', r: s.round, up: 1, ...(window.__o.me === s.parent ? { call: 2 } : {}) }; })));
    const n = await q(mika, () => window.__L.length);
    await both(c.pages, moves);
    await c.sleep(4200);
    sees.push(await q(mika, (n) => window.__L.slice(n), n));
    if (await q(mika, () => !!window.__G.result(window.__s))) break;
  }
  const L = sees.at(-1) ?? [], first = (f) => L.findIndex(f), count = first((x) => x.帯 === '数え上げ'), ans = first((x) => x.帯 === '答え'), head = first((x) => x.見出し), st = first((x) => x.判子 > 0);
  await c.shot(mika, 'cross-end');
  c.ok('前提: 3回目で決着した', sees.length === 3 && count >= 0 && head >= 0, sees);
  c.ok('1 友だちの画面: 数え上げが先で、答え・見出し・判子・「もう一回」はそのあと', count < ans && count < head && count < st && !L.slice(0, count + 1).some((x) => x.見出し || x.もう一回 || x.判子), L);
  c.ok('2 判子は1回だけ出て、見出しは出たあと消えない', L.filter((x, i) => x.判子 && !L[i - 1]?.判子).length === 1 && L.slice(head).every((x) => x.見出し), L);
  await c.close();
  return sees;
}

/* ---------- 押している間に描き直される物 ---------- */
// ページ p で sel の物をマウスで押し、other() で描き直させてから離す。押した物が外れたかを返す
async function holdOn(ctx, p, sel, other, off = 40) {
  await ctx.sleep(700);
  const at = await q(p, ([sel, off]) => { const e = document.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); window.__held = e; return [r.left + Math.min(off, r.width / 2), r.top + Math.min(20, r.height / 2)]; }, [sel, off]);
  if (!at) { ctx.ok(`前提: ${sel} がある`, false); return false; }
  await p.mouse.move(...at); await p.mouse.down();
  await other();
  const re = await p.waitForFunction(() => !window.__held.isConnected, null, { timeout: 6000, polling: 10 }).then(() => true, () => false);
  await p.mouse.up();
  await ctx.sleep(500);
  return re;
}
async function pressLobby(ctx) {
  const { host, ok, shot, guests: [a] } = ctx, out = {};
  const ready = () => a.locator('#dock button:visible', { hasText: '準備' }).first().click();
  const cpus = () => q(host, () => document.querySelectorAll('.lobby-list li.cpu').length);
  await host.waitForSelector('[data-keep="cpu-plus"]'); await a.waitForSelector('#dock button:has-text("準備OK")');
  await waitFor(host, () => document.querySelectorAll('.lobby-list li[data-m]').length === 2, null, 8000); await ctx.sleep(800); // 人が入ると、先に入っていた CPU が席をゆずる
  const n0 = await cpus(), plus = await holdOn(ctx, host, '[data-keep="cpu-plus"]', ready), n1 = await cpus();
  ok('1 「＋」を押している間に描き直されても、CPU が1人増える', plus && n1 === n0 + 1, { plus, n0, n1 });
  if (n1 === n0) { await host.click('[data-keep="cpu-plus"]'); await ctx.sleep(500); }
  const m0 = await cpus(), minus = await holdOn(ctx, host, '[data-keep="cpu-minus"]', ready), m1 = await cpus();
  ok('2 CPU の丸を押している間に描き直されても、CPU が1人減る', minus && m1 === m0 - 1, { minus, m0, m1 });
  const isOpen = () => q(host, () => document.querySelector('.lobby-rules').open), o0 = await isOpen(), sum = await holdOn(ctx, host, '.lobby-rules > summary', ready), o1 = await isOpen();
  ok('3 「詳細設定」の見出しを押している間に描き直されても、1回だけ開く（閉じる）', sum && o1 === !o0, { sum, o0, o1 });
  out.name = { re: await holdOn(ctx, host, '.lobby-list li[data-m]:nth-child(2)', ready), pop: await q(host, () => document.querySelectorAll('.profile-pop').length) };
  ok('4 名前の札を押している間に描き直されても、その人の小さな札が1つ開く', out.name.re && out.name.pop === 1, out.name);
  await shot(host, 'press-lobby');
  // 友だちの画面: 見出しを押している間に、部屋を作った人が設定を変えて、見出しの後ろに「変えた設定」が付く
  await q(host, () => { document.querySelector('.lobby-rules').open = true; });
  const head = () => q(a, () => [document.querySelector('.lobby-rules').open, document.querySelector('.lobby-rules > summary').textContent]), h0 = await head();
  const r5 = await holdOn(ctx, a, '.lobby-rules > summary', () => q(host, () => { document.querySelector('.lobby-rules [data-rule] .rule-opt:not(.on), .lobby-rules .rule-sw').click(); })), h1 = await head();
  ok('5 「詳細設定」の見出しの字が替わっても、押した見出しが1回だけ開く', r5 && h0[1] !== h1[1] && h1[0] === !h0[0], { r5, h0, h1 });
  return { n0, n1, m0, m1, o0, o1, h0, h1, ...out };
}
async function pressShift(ctx) {
  const { host, ok, sleep, shot, guests: [a] } = ctx, out = {};
  const opt = (key, text) => q(host, ([key, text]) => { const e = [...document.querySelectorAll(`.lobby-rules [data-rule="${key}"] .rule-opt`)].find((b) => b.textContent === text), r = e.getBoundingClientRect(); window.__held = e; return [r.left + r.width / 2, r.top + r.height / 2, r.height]; }, [key, text]);
  const now = () => q(host, () => Object.fromEntries(['free', 'join'].map((k) => [k, document.querySelector(`.lobby-rules [data-rule="${k}"] .rule-opt.on`)?.textContent])));
  // CPU がいると、人が入ったときに席をゆずるだけで一覧が伸びないので、先に減らしておく
  await waitFor(host, () => document.querySelectorAll('.lobby-list li[data-m]').length === 3, null, 8000); await sleep(600);
  for (let i = 0; i < 9 && await q(host, () => { const b = document.querySelector('[data-keep="cpu-minus"]'); b?.click(); return !!b; }); i++) await sleep(250);
  // ブラウザがずれを自分で戻すこと（overflow-anchor）があるので、止めておく（戻すかどうかは、その時々で変わる）
  await q(host, () => { document.documentElement.style.overflowAnchor = 'none'; document.body.style.overflowAnchor = 'none'; document.querySelector('.lobby-rules').open = true; }); await sleep(600);
  await q(host, () => document.querySelector('.lobby-rules [data-rule="join"]').scrollIntoView({ block: 'center' })); await sleep(300);
  // 離すときに、1つ上の行（同じ「あり」「なし」の行）が真下に来る所を押す
  const was = await now(), to = was.join === 'あり' ? 'なし' : 'あり', at = await opt('join', to), up = await opt('free', to); await opt('join', to);
  await host.mouse.move(at[0], at[1] - at[2] / 2 + 3); await host.mouse.down();
  await ctx.join('あとから来た人');
  const re = await waitFor(host, () => !window.__held.isConnected && document.querySelectorAll('.lobby-list li[data-m]').length === 4, null, 9000); await sleep(900); // 名前の札が入ってくる動きが済むまで
  const moved = (await opt('join', to))[1] - at[1], under = await q(host, ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-rule]')?.dataset.rule ?? null, [at[0], at[1] - at[2] / 2 + 3]);
  await host.mouse.up(); await sleep(600);
  const v = (out.ずれた = { 一覧: await q(host, () => [...document.querySelectorAll('.lobby-list li')].map((e) => e.className + (e.dataset.m ? '人' : ''))), 送り: await q(host, () => Math.round(scrollY)), 前: was, あと: await now(), 行の間: Math.round(at[1] - up[1]), 下へずれたpx: Math.round(moved), 離した所の行: under });
  await shot(host, 'press-shift');
  ok('前提: 押している間に人が入り、段が下へずれて、離した所は押した行ではない', re && moved > 10 && under !== 'join', v);
  ok('1 押した行（join）の設定だけが変わる', v.あと.join === to && v.あと.free === was.free, v);
  // 押したまま横へ動かして離したら、押したことにしない（ブラウザのふつうの押しと同じ）
  const b = await now(), t2 = b.free === 'あり' ? 'なし' : 'あり', p2 = await opt('free', t2);
  await host.mouse.move(p2[0], p2[1]); await host.mouse.down();
  await a.locator('#dock button:visible', { hasText: '準備' }).first().click();
  const re2 = await waitFor(host, () => !window.__held.isConnected, null, 8000);
  await host.mouse.move(p2[0], p2[1] - 120, { steps: 6 }); await host.mouse.up(); await sleep(600);
  out.動かして離した = { 前: b, あと: await now() };
  ok('2 押したまま動かして、離れた所で離したら、変わらない', re2 && JSON.stringify(out.動かして離した.あと) === JSON.stringify(b), out.動かして離した);
  // 押している間に小窓が開いて隠れたら、押したことにしない
  const c = await now(), p3 = await opt('free', c.free === 'あり' ? 'なし' : 'あり');
  await host.mouse.move(p3[0], p3[1]); await host.mouse.down();
  await q(host, () => { const d = document.createElement('div'); d.id = 'probe-pop'; d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0008'; document.body.append(d); });
  await a.locator('#dock button:visible', { hasText: '準備' }).first().click();
  const re3 = await waitFor(host, () => !window.__held.isConnected, null, 8000);
  await host.mouse.up(); await q(host, () => document.getElementById('probe-pop').remove()); await sleep(600);
  out.小窓が開いた = { 前: c, あと: await now() };
  ok('3 押している間に小窓が開いて隠れたら、変わらない', re3 && JSON.stringify(out.小窓が開いた.あと) === JSON.stringify(c), out.小窓が開いた);
  return out;
}
async function pressSeat(ctx) {
  const { host, ok, guests: [a] } = ctx, ready = () => a.locator('#dock button:visible', { hasText: '準備' }).first().click(), pick = () => q(host, () => [...document.querySelectorAll('.seat-slot')].map((e) => e.getAttribute('aria-pressed')).join());
  await host.waitForSelector('.seat-slot'); await a.waitForSelector('#dock button:has-text("準備OK")');
  const p0 = await pick(), re = await holdOn(ctx, host, '.seat-slot:nth-child(2)', ready), p1 = await pick();
  ok('1 席の枠を押している間に描き直されても、その席が選ばれる', re && p0 === 'false,false' && p1 === 'false,true', { re, p0, p1 });
  // 選んだ席に、観戦の列の CPU の札 → ほかの席の札 の順に押して座らせる・入れ替える
  const sit = () => q(host, () => [...document.querySelectorAll('.seat-slot li')].map((e) => (e.dataset.m ? '人' : 'CPU')).join()), s0 = await sit();
  const r2 = await holdOn(ctx, host, '.seat-watch li.cpu', ready), s1 = await sit();
  ok('2 観戦の列の CPU の札を押している間に描き直されても、CPU がその席に座る', r2 && s0 === '人,人' && s1 === '人,CPU', { r2, s0, s1 });
  await host.click('.seat-slot:nth-child(1) .seat-slot-h'); await ctx.sleep(400);
  const r3 = await holdOn(ctx, host, '.seat-slot:nth-child(2) li', ready), s2 = await sit();
  ok('3 ほかの席の CPU の札を押している間に描き直されても、席が入れ替わる', r3 && s2 === 'CPU,人', { r3, s1, s2 });
  return { p0, p1, s0, s1, s2 };
}
async function pressMenu(ctx) {
  const { host, ok, guests: [a], pages } = ctx;
  for (const p of pages) await grabState(p, ctx.game);
  await startGame(ctx);
  ok('前提: 始まって2人とも選べる', (await Promise.all(pages.map((p) => waitFor(p, () => !!window.__o?.canMove, null, 15000)))).every(Boolean));
  await ctx.sleep(2500);
  const open = () => q(host, () => document.querySelector('.play-menu')?.open), o0 = await open();
  const re = await holdOn(ctx, host, '.play-menu > summary', () => q(a, () => { const s = window.__s; window.__o.onMove({ t: 'pick', r: s.round, up: 1, ...(window.__o.me === s.parent ? { call: 2 } : {}) }); }));
  const o1 = await open();
  ok('1 「⚙ 部屋のメニュー」を押している間に友だちの手が届いても、1回だけ開く', re && o0 === false && o1 === true, { re, o0, o1 });
  // 友だちの手は1回に1度だけなので、自分も打って次の回へ進めてから、もう一度
  const mine = (p) => q(p, () => { const s = window.__s; window.__o.onMove({ t: 'pick', r: s.round, up: 1, ...(window.__o.me === s.parent ? { call: 0 } : {}) }); });
  await mine(host);
  ok('前提: 次の回になる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s.round === 2 && !!window.__o?.canMove, null, 15000)))).every(Boolean));
  await ctx.sleep(1500);
  const r2 = await holdOn(ctx, host, '.member-chips li', () => mine(a)), pop = await q(host, () => document.querySelectorAll('.profile-pop').length);
  ok('2 メニューの中の「部屋の人」の名前を押している間に友だちの手が届いても、その人の小さな札が1つ開く', r2 && pop === 1, { r2, pop });
  return { re, o0, o1, r2, pop };
}
// 下の半分が下の段（#dock）に隠れた物・ずれて隠れた物
async function pressCut(ctx) {
  const out = {};
  for (const [id, sel, hit] of [['shogi', '.seat-slot:nth-child(3)', () => document.querySelector('.seat-slot:nth-child(3)').getAttribute('aria-pressed') === 'true'], ['nim', '.lobby-list li[data-m]:nth-child(3)', () => document.querySelectorAll('.profile-pop').length === 1]]) {
    const c = await localRoom(ctx, id, { names: ['みか', 'けん'], w: 1280, h: 600 }), { host: p, guests: [a], ok, sleep } = c;
    await sleep(1200);
    await q(p, () => scrollTo(0, 0)); await sleep(300);
    const at = await q(p, (sel) => { const e = document.querySelector(sel), r = e.getBoundingClientRect(), d = document.querySelector('#dock').getBoundingClientRect(), x = r.left + Math.min(60, r.width / 2), y = (r.top + Math.min(r.bottom, d.top)) / 2; window.__held = e; return { x, y, 札: [r.top, r.bottom].map(Math.round), 下の段の上: Math.round(d.top), 見えている: e.contains(document.elementFromPoint(x, y)) }; }, sel);
    const was = await q(p, hit);
    await p.mouse.move(at.x, at.y); await p.mouse.down(); await sleep(80);
    await a.locator('#dock button:visible', { hasText: '準備' }).first().click();
    const re = await waitFor(p, () => !window.__held.isConnected, null, 6000); await sleep(60);
    await p.mouse.up(); await sleep(500);
    out[id] = { at, re, was, あと: await q(p, hit) };
    ok(`前提: 真ん中は下の段に隠れ、押した所は見えていて、押している間に描き直された`, re && !was && at.見えている && (at.札[0] + at.札[1]) / 2 > at.下の段の上, out[id]);
    ok('1 見えている所を押したので、効く', out[id].あと, out[id]);
    await c.close();
  }
  // 段が下へずれて、押した札が下の段の後ろへ入る
  const c = await localRoom(ctx, 'nim', { me: 'ぬし', names: ['みか', 'けん'], w: 500, h: 650 }), { host: p, ok, sleep } = c;
  for (let i = 0; i < 9 && await q(p, () => { const b = document.querySelector('[data-keep="cpu-minus"]'); b?.click(); return !!b; }); i++) await sleep(200);
  await q(p, () => { document.documentElement.style.overflowAnchor = 'none'; document.body.style.overflowAnchor = 'none'; document.querySelector('.lobby-rules').open = true; }); await sleep(600); // ブラウザがずれを自分で戻すこと（overflow-anchor）があるので、止めておく
  const a = await p.context().newPage(), code = new URL(p.url()).searchParams.get('room');
  const at = await q(p, () => {
    const d = document.querySelector('#dock').getBoundingClientRect(), e = [...document.querySelectorAll('.lobby-rules [data-rule] .rule-opt:not(.on):not(:disabled)')].find((b) => b.offsetParent);
    scrollBy(0, e.getBoundingClientRect().bottom - d.top + 6); // 札の下の端が、下の段のすぐ上に来る所
    const r = e.getBoundingClientRect(); window.__held = e; window.__k = [e.closest('[data-rule]').dataset.rule, e.textContent];
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, 札: [r.top, r.bottom].map(Math.round), 下の段の上: Math.round(d.top), 設定: window.__k };
  });
  const now = () => q(p, () => { const e = [...document.querySelectorAll(`.lobby-rules [data-rule="${window.__k[0]}"] .rule-opt`)].find((b) => b.textContent === window.__k[1]), r = e.getBoundingClientRect(); return { 選ばれた: e.classList.contains('on'), 札: [r.top, r.bottom].map(Math.round) }; });
  const n0 = await q(p, () => document.querySelectorAll('.lobby-list li').length), was = await now();
  await p.mouse.move(at.x, at.y); await p.mouse.down();
  await a.goto(`${ctx.base}?room=${code}`); // 名前の小窓を開くと、入ろうとしている人の空の札が一覧に足される
  const re = await waitFor(p, (n0) => !window.__held.isConnected && document.querySelectorAll('.lobby-list li').length > n0, n0, 9000); await sleep(900);
  const held = await now();
  await p.mouse.up(); await sleep(600);
  out.ずれた = { at, was, 離すとき: held, あと: await now() };
  ok('前提: 押している間に段が下へずれて、札の真ん中が下の段の後ろへ入った', re && !was.選ばれた && (held.札[0] + held.札[1]) / 2 > at.下の段の上, out.ずれた);
  ok('2 その場で離したので、押した札が選ばれる', out.ずれた.あと.選ばれた, out.ずれた);
  await c.close();
  return out;
}
async function pressRenum(ctx) {
  const c = await localRoom(ctx, 'reversi', { me: 'ぬし', late: ['players=3'], w: 1280, h: 900 }), { host: p, ok, sleep } = c, out = {};
  const seats = () => q(p, () => [...document.querySelectorAll('.seat-slot li')].map((e) => (e.dataset.m ? e.childNodes[0].textContent.trim() : 'CPU')));
  await sleep(900);
  out.始め = await seats();
  const code = new URL(p.url()).searchParams.get('room'), a = await p.context().newPage();
  await p.click('.seat-slot:nth-child(1) .seat-slot-h'); await sleep(300); // 自分の席を選ぶ
  await a.goto(`${ctx.base}?room=${code}`); await a.fill('#ask-name', 'みか'); await sleep(1500);
  const at = await q(p, () => { const e = document.querySelector('.seat-slot:nth-child(2) li'), r = e.getBoundingClientRect(); window.__held = e; return [r.left + r.width / 2, r.top + r.height / 2]; });
  await p.mouse.move(...at); await p.mouse.down();
  await a.press('#ask-name', 'Enter');
  const came = await waitFor(p, () => [...document.querySelectorAll('.seat-slot li')].some((e) => /みか/.test(e.textContent)), null, 9000); await sleep(200);
  out.離すとき = await seats();
  await p.mouse.up(); await sleep(700);
  out.離したあと = await seats();
  ok('前提: 押している間に、友だちが2つ目の席に座った', came && out.始め[1] === 'CPU' && out.離すとき[1] === 'みか' && out.離すとき[2] === 'CPU', out);
  ok('1 離しても、席はどれも動かない', out.離したあと.join() === out.離すとき.join(), out);
  await c.close();
  return out;
}

/* ---------- 前の部屋の遊びがページを送った印を、次の部屋へ持ち越さない ---------- */
async function leaveRoom(p, sleep) {
  await p.click('#btn-leave'); await sleep(500);
  const b = p.locator('.leave-pop:not(.closing) button', { hasText: /^(出る|先に出る|ホームへ)$/ });
  if (await b.count()) await b.first().click();
  await p.waitForSelector('#screen-home:not([hidden])', { timeout: 8000 }); await sleep(900);
}
async function nextRoom(ctx) {
  const c = await localRoom(ctx, 'kotoba', { w: 375, h: 553, me: 'ぬし' }), { host: p, ok, sleep } = c, out = {};
  await grabState(p, 'kotoba');
  await startGame(c);
  await waitFor(p, () => !!window.__o?.canMove, null, 20000); await sleep(1200);
  out.前の遊びの途中 = await q(p, () => Math.round(scrollY));
  await leaveRoom(p, sleep);
  await q(p, () => scrollTo(0, 0));
  await p.click('.game-cat:not([data-cat="fav"]):not([data-cat="recent"]) .tile[data-id="gomoku"]');
  await p.click('.game-sheet button:has-text("部屋を作る")');
  await p.waitForSelector('#dock button:has-text("始める")', { timeout: 15000 }); await sleep(900);
  await grabState(p, 'gomoku');
  // あと1手で5つ並ぶ盤（下の方の段）から始める
  await q(p, () => { const G = window.__G, f = G.init; G.init = function () { const s = f.apply(this, arguments), g = s.grid.slice(), n = s.size; for (const x of [4, 5, 6, 7]) { g[13 * n + x] = 0; g[1 * n + x] = 1; } return { ...s, grid: g, last: null }; }; });
  await startGame(c);
  await waitFor(p, () => !!window.__o?.canMove && window.__o.me === window.__s.turn, null, 15000); await sleep(2600);
  await q(p, () => { const b = document.querySelector('#board').getBoundingClientRect(); scrollBy(0, Math.max(0, b.bottom + 8 - innerHeight)); }); await sleep(300); // 盤の下の端が見える所まで、自分でページを送る
  const where = () => q(p, () => { const r = document.querySelector('.gm-stone.last')?.getBoundingClientRect(); return { 送り: Math.round(scrollY), 決め手: r ? [r.top, r.bottom].map(Math.round) : null }; });
  await q(p, () => window.__o.onMove(13 * window.__s.size + 8));
  const end = await waitFor(p, () => !!window.__G.result(window.__s), null, 8000);
  await sleep(700); out.決め手のスロー = await where();
  await sleep(2600); out.決着のあと = await where();
  await c.shot(p, 'next-room', { full: false });
  ok('前提: 前の部屋でページが送られていて、次の部屋で決着した', out.前の遊びの途中 > 100 && end && out.決め手のスロー.送り > 100 && !!out.決着のあと.決め手, out);
  ok('1 決着のあと、決め手が見えている所からページが動かない', Math.abs(out.決着のあと.送り - out.決め手のスロー.送り) <= 2, out);
  await c.close();
  return out;
}
async function nextRefit(ctx) {
  const c = await localRoom(ctx, 'mizu', { names: ['みか'], w: 844, h: 390 }), { guests: [a], ok, sleep } = c;
  await grabState(a, 'mizu');
  await startGame(c);
  const open = await waitFor(a, () => !!window.__o?.canMove && window.__s.phase === 'open', null, 20000); await sleep(1000);
  const see = () => q(a, () => { const r = document.getElementById('board').getBoundingClientRect(); return { 送り: Math.round(scrollY), 盤: [r.top, r.bottom].map(Math.round), 局面: [window.__s?.phase, window.__s?.q] }; });
  const was = await see(), code = new URL(a.url()).searchParams.get('room');
  await leaveRoom(a, sleep);
  await rejoinByCode(a, code);
  await waitFor(a, () => !!document.querySelector('#board:not(.lobby)') && document.getElementById('board').childElementCount > 0, null, 12000); await sleep(1800);
  const v = { 出る前: was, 入り直し: await see() };
  ok('前提: 同じ問題が続いている', open && was.送り > 100 && JSON.stringify(v.入り直し.局面) === JSON.stringify(was.局面), v);
  ok('1 入り直しても、盤の下の端が見える所まで送る', v.入り直し.送り > 100 && v.入り直し.盤[1] <= 400, v);
  await c.close();
  return v;
}

/* ---------- ホーム ---------- */
async function homeHit(ctx) {
  const { host, ok, sleep, shot } = ctx, out = {};
  await host.setViewportSize({ width: 375, height: 667 }); // さがした結果が、送れる長さになる大きさ
  const leave = async () => {
    await host.click('#btn-leave');
    await sleep(500);
    const b = host.locator('.leave-pop:not(.closing) button:has-text("出る")');
    if (await b.count()) await b.first().click();
    await host.waitForSelector('#screen-home:not([hidden])', { timeout: 8000 });
    await sleep(900);
  };
  await leave();
  for (const [word, y, list] of [['早', 700, '#game-hits'], ['はやおし', 300, '#game-hits'], ['', 1500, '#game-list']]) {
    await q(host, () => scrollTo(0, 0));
    await host.fill('#game-search', word);
    await sleep(500);
    await q(host, (y) => scrollTo(0, y), y);
    await sleep(300);
    const was = await q(host, () => Math.round(scrollY));
    await q(host, (list) => [...document.querySelectorAll(`${list} .tile`)].find((e) => { const r = e.getBoundingClientRect(); return e.offsetParent && r.top > 200 && r.bottom < innerHeight - 50; }).click(), list);
    await host.waitForSelector('.game-sheet');
    await host.click('.game-sheet button:has-text("部屋を作る")');
    await host.waitForSelector('#dock button', { timeout: 15000 });
    await sleep(1000);
    await leave();
    const v = (out[word || '（さがしていない）'] = { 前: was, 戻った: await q(host, () => Math.round(scrollY)), 字: await host.inputValue('#game-search') });
    if (word === '早') await shot(host, 'home-hit');
    ok(`1 ${word ? `「${word}」でさがした結果` : '一覧'}の、見ていた所へ戻る`, was === y && v.戻った === was && v.字 === word, v);
  }
  return out;
}
async function inviteCount(ctx) {
  const { guests: [a], ok, sleep, shot, base, code } = ctx, cx = a.context();
  await a.waitForSelector('#dock button:has-text("準備OK")');
  await sleep(600);
  await a.close({ runBeforeUnload: false });
  await sleep(1200);
  const p = await cx.newPage();
  p.setDefaultTimeout(10000);
  await p.goto(`${base}?room=${code}`);
  await p.waitForSelector('#ask-name');
  await waitFor(p, () => { const t = document.querySelector('.room-peek')?.innerText ?? ''; return !!t && !t.includes('確かめています'); }, null, 12000);
  const t = await q(p, () => document.querySelector('.room-peek')?.innerText.replace(/\s+/g, ' ') ?? '');
  await shot(p, 'invite-count');
  ok('1 部屋に残っているのは1人なので、名前の小窓に「ほか1人」と出ない', /ホスト/.test(t) && !/ほか/.test(t), t);
  return t;
}

/* ---------- 横向きの、待合室から戻ったとき・遊び方を閉じたときの送り直し ---------- */
async function refit(ctx, list) {
  const out = {};
  for (const [id, rules = []] of list) {
    const c = await localRoom(ctx, id, { rules, names: ['みか'], w: 734, h: 342 }), { guests: [a], sleep } = c;
    await grabState(a, id);
    const top = () => q(a, () => Math.round(scrollY));
    // 遊び方を開いたまま始まる
    await a.click('#btn-howto'); await sleep(300);
    await startGame(c);
    const can = await waitFor(a, () => !!window.__o?.canMove && !/^(ready|intro)$/.test(window.__s?.phase), null, 20000);
    await sleep(700);
    const read = await top();
    await a.click('#btn-howto'); await sleep(200);
    await sleep(400);
    const shut = await top();
    await c.menu(a, '待合室へ');
    await a.click('.invite-pop button:has-text("待合室へ")');
    await waitFor(a, () => !!document.querySelector('#screen-play.in-lobby'), null, 8000); await sleep(500);
    const lobby = await top();
    await a.click('button:has-text("対局の画面に戻る")');
    await waitFor(a, () => !document.querySelector('#screen-play.in-lobby'), null, 8000); await sleep(800);
    const back = await top();
    out[id] = { can, read, shut, lobby, back, 場面: await q(a, () => window.__s.phase) };
    console.log(`   ${id}`, JSON.stringify(out[id]));
    await c.close();
  }
  for (const [id, v] of Object.entries(out)) {
    ctx.ok(`${id}: 遊び方を読んでいる間は動かさず、閉じたら盤が見える所まで送る`, v.can && v.read <= 20 && v.shut > v.read + 20, v);
    ctx.ok(`${id}: 待合室では頭から見え、戻ると同じ所までもう一度送る`, v.can && v.lobby === 0 && v.back > 40 && Math.abs(v.back - v.shut) <= 8, v);
  }
  return out;
}

/* ---------- 決着の見出し ---------- */
const headNow = (p) => q(p, () => { const b = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return [r.top, r.bottom].map(Math.round); }; return { 送り: Math.round(scrollY), 見出し: b(document.querySelector('#status .status-main')), 盤: b(document.getElementById('board')), メニュー: b(document.querySelector('.play-menu')) }; });
const FEW = { hitofude: ['rounds=1'] }; // 回数を少なくできる遊び
async function endHead(ctx, list) {
  const out = {};
  for (const [id, w, h] of list) {
    const c = await localRoom(ctx, id, { rules: FEW[id] ?? [], w, h, tag: `${id} ${w}x${h}` }), { host, ok, sleep } = c;
    await grabState(host, id);
    await q(host, () => { const g = window.__G, R = g.referee; g.referee = function () { const v = R.apply(this, arguments); return v ? { ...v, ms: Math.min(v.ms, 900) } : v; }; }); // 締め切りを早める
    await startGame(c);
    const end = await waitFor(host, () => { const s = window.__s, r = !!s && !!window.__G.result(s); if (s && !r) window.__top = Math.max(window.__top ?? 0, scrollY); return r; }, null, 45000);
    await sleep(1600);
    const v = { 遊びの間の送り: await q(host, () => Math.round(window.__top)), ...await headNow(host) };
    ok('決着したら、見出しが画面の中に見える', end && v.遊びの間の送り > 170 && v.見出し[0] >= 0 && v.見出し[1] <= h, v);
    out[`${id} ${w}x${h}`] = v;
    await c.close();
  }
  return out;
}
async function menuLeft(ctx) {
  const out = {};
  for (const see of [false, true]) {
    const c = await localRoom(ctx, 'tower', { names: ['みか'], w: 844, h: 390, tag: see ? 'メニューを見ている' : '開けたまま' }), { guests: [a], ok, sleep } = c;
    for (const p of c.pages) await grabState(p, 'tower');
    await startGame(c);
    await waitFor(a, () => window.__s?.phase === 'ready' && !!document.querySelector('.play-menu'), null, 15000); await sleep(500);
    await q(a, () => { document.querySelector('.play-menu > summary').click(); scrollTo(0, 0); });
    await waitFor(a, () => window.__s?.phase === 'play' && !!window.__o?.canMove, null, 20000); await sleep(900);
    if (see) { await q(a, () => scrollTo(0, 9999)); await sleep(200); }
    const play = await headNow(a);
    for (const p of c.pages) await q(p, () => window.__o.onMove({ t: 'over', k: 0 }));
    const end = await waitFor(a, () => window.__s?.phase === 'end', null, 15000); await sleep(1500);
    const v = await headNow(a);
    if (see) {
      ok('決着しても動かさない', end && play.メニュー[0] < 330 && v.送り > 150, { play, v });
      const host0 = await headNow(c.host);
      await q(c.host, () => scrollTo(0, 9999)); await sleep(200);
      const host1 = await headNow(c.host);
      await c.menu(c.host, 'みんなで待合室へ');
      const lobby = await waitFor(a, () => !!document.querySelector('#screen-play.in-lobby'), null, 8000); await sleep(600);
      ok('下まで見ていた人の画面でも、待合室は頭から見える', lobby && (await headNow(a)).送り === 0, await headNow(a));
      // 決着で頭へ戻ったあと、自分で結果を下まで読んでいた人（ゲームが送ったページではない）
      ok('結果を自分で下まで送っていた人の画面でも、待合室は頭から見える', host0.送り === 0 && host1.送り > 100 && (await headNow(c.host)).送り === 0, { host0, host1, いま: await headNow(c.host) });
    }
    else ok('決着したら、見出しが見える', end && play.送り > 100 && play.メニュー[0] > 330 && v.見出し[0] >= 0 && v.メニュー[1] > v.メニュー[0] + 60, { play, v });
    out[see] = { play, v };
    await c.close();
  }
  return out;
}

/* ---------- 1局遊んでホームへ・自分の招待のリンク ---------- */
async function homeSum(ctx) {
  const c = await localRoom(ctx, 'nim', { w: 375, h: 667, me: 'ぬし' }), { host: p, ok, sleep } = c, out = {};
  const leave = async () => {
    await p.click('#btn-leave'); await sleep(500);
    const b = p.locator('.leave-pop:not(.closing) button:has-text("出る")');
    if (await b.count()) await b.first().click();
    await p.waitForSelector('#screen-home:not([hidden])', { timeout: 8000 }); await sleep(900);
  };
  const at = () => q(p, () => ({ 札の上: Math.round(document.querySelector('#game-hits .tile[data-id="nim"]').getBoundingClientRect().top), まとめ: !!document.querySelector('.room-sum') }));
  await leave();
  await q(p, () => scrollTo(0, 0)); await sleep(300); // 下へ送った所へ戻ると、さがす欄は 🔍 を押すまで隠れている
  for (const w of 'いとりしかんくる') { // 石取りが、画面2つ分より下に出る字
    await p.fill('#game-search', w); await sleep(350);
    if (await q(p, () => { const e = document.querySelector('#game-hits .tile[data-id="nim"]'); return !!e && e.getBoundingClientRect().top + scrollY > 1100; })) { out.字 = w; break; }
  }
  await q(p, () => scrollTo(0, document.querySelector('#game-hits .tile[data-id="nim"]').getBoundingClientRect().top + scrollY - 320)); await sleep(400);
  out.出る前 = await at();
  await p.click('#game-hits .tile[data-id="nim"]');
  await p.click('.game-sheet button:has-text("部屋を作る")');
  await p.waitForSelector('#dock button:has-text("始める")', { timeout: 15000 }); await sleep(900);
  await grabState(p, 'nim');
  await startGame(c);
  const end = await waitFor(p, () => { const s = window.__s, o = window.__o, G = window.__G; if (!s || !o) return false; if (G.result(s)) return true; if (o.canMove) { const m = G.cpu(s, o.me, undefined, 0, false); if (m) o.onMove({ ...m }); } return false; }, null, 40000);
  await sleep(2500);
  await leave();
  out.戻った = await at();
  const gone = await waitFor(p, () => !document.querySelector('.room-sum'), null, 16000);
  await sleep(700);
  out.消えたあと = await at();
  ok('1 部屋のまとめの札が上に足されても、さがした結果の見ていた札が同じ所にある', !!out.字 && end && out.戻った.まとめ && Math.abs(out.戻った.札の上 - out.出る前.札の上) <= 3, out);
  ok('2 まとめの札が消えても、見ていた札が動かない', gone && Math.abs(out.消えたあと.札の上 - out.戻った.札の上) <= 3, out);
  await c.close();
  return out;
}
async function inviteHost(ctx) {
  const out = {};
  for (const names of [[], ['みか']]) {
    const c = await localRoom(ctx, 'nim', { me: 'ぬし', names }), code = new URL(c.host.url()).searchParams.get('room');
    await c.sleep(800);
    const ls = await q(c.host, () => Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i), localStorage.getItem(localStorage.key(i))])));
    const p = await c.host.context().newPage();
    await p.addInitScript((mine) => { const m = new Map(Object.entries(mine)); Object.defineProperty(window, 'localStorage', { value: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } } }); }, ls);
    await p.goto(`${ctx.base}?room=${code}`);
    await waitFor(p, () => { const t = document.querySelector('.room-peek')?.innerText ?? ''; return !!t && !t.includes('確かめています'); }, null, 9000);
    const t = await q(p, () => document.querySelector('.room-peek')?.innerText.replace(/\s+/g, ' ') ?? '');
    c.ok(`${names.length ? '2 友だちが1人いる' : '1 自分だけの'}部屋: 遊びと「ぬし${names.length ? ' ほか1人' : ''}」が出る`, /石取り/.test(t) && /ぬし/.test(t) && /ほか1人/.test(t) === !!names.length, t);
    out[names.length] = t;
    await c.close();
  }
  return out;
}
async function howtoLeft(ctx) {
  const c = await localRoom(ctx, 'oxquiz', { rules: ['rounds=5'], w: 844, h: 390 }), { host, ok, sleep } = c;
  await grabState(host, 'oxquiz');
  await q(host, () => { const g = window.__G, R = g.referee; g.referee = function () { const v = R.apply(this, arguments); return v ? { ...v, ms: Math.min(v.ms, 1100) } : v; }; });
  await host.click('#btn-howto'); await sleep(300);
  await startGame(c);
  await waitFor(host, () => window.__s?.phase === 'open', null, 15000); await sleep(400);
  const read = (await headNow(host)).送り;
  const own = await q(host, () => { scrollTo(0, document.getElementById('status').getBoundingClientRect().top + scrollY - 60); return Math.round(scrollY); }); // 遊び方を開いたまま、自分で見出しの所まで送る。盤の下は、答え合わせでゲームが送る
  let play = null, k = 0;
  for (; k < 5; k++) {
    if (!await waitFor(host, (k) => window.__s?.phase === 'open' && window.__s.q >= k && !!document.querySelector('#board .ox-btn:not(:disabled)'), k, 15000)) break;
    await q(host, () => document.querySelector('#board .ox-btn:not(:disabled)').click());
    await waitFor(host, () => window.__s?.phase !== 'open', null, 15000); await sleep(500);
    play = await headNow(host);
  }
  const end = await waitFor(host, () => !!window.__G.result(window.__s), null, 30000); await sleep(1600);
  const v = { ...await headNow(host), ボタンの上: await q(host, () => Math.round(document.getElementById('dock').getBoundingClientRect().top)) };
  await c.shot(host, 'howto-left', { full: false });
  ok('決着したら、見出しがボタンに隠れずに見える', read < 30 && k === 5 && play.送り > own + 8 && end && v.見出し[0] >= 0 && v.見出し[1] <= v.ボタンの上, { read, own, play, v });
  await c.close();
  return { read, play, v };
}
// 締め切りなどの時計を早める（ms = 場面の名前 → 上限。無い場面は all）
const hurry = (p, ms) => q(p, (ms) => { const g = window.__G, R = g.referee; g.referee = function (s) { const v = R.apply(this, arguments), m = ms[s.phase] ?? ms.all; return v && m ? { ...v, ms: Math.min(v.ms, m) } : v; }; }, ms);
const posOf = (p) => q(p, () => Math.round(scrollY));
// ニアピン: 部屋を作った人が答え、友だちの画面の盤が作り直されるまで待つ
const answer = async (host, a) => {
  await q(a, () => { window.__old = document.querySelector('.az-pad'); });
  await q(host, () => window.__o.onMove({ t: 'ans', q: window.__s.q, v: 1, ms: 1000 }));
  return waitFor(a, () => !window.__old.isConnected && !!document.querySelector('.az-pad') && window.__s.phase === 'open', null, 8000);
};
async function howtoPlay(ctx) {
  const out = {};
  for (const [id, w, h, sel] of [['iromizu', 375, 553, '.im-pad'], ['iromizu', 667, 375, '.im-pad'], ['nearpin', 375, 553, '.az-pad']]) {
    const c = await localRoom(ctx, id, { names: ['みか'], w, h, tag: `${id} ${w}x${h}` }), { host, guests: [a], ok, sleep } = c;
    for (const p of c.pages) await grabState(p, id);
    await startGame(c);
    await waitFor(a, () => window.__s?.phase === 'ready', null, 15000);
    await q(a, () => scrollTo(0, 0));
    await a.click('#btn-howto');
    const can = await waitFor(a, () => !!window.__o?.canMove && !/^(ready|intro)$/.test(window.__s?.phase), null, 20000); await sleep(900);
    const v = { read: await posOf(a) };
    await q(a, (sel) => scrollBy(0, document.querySelector(sel).getBoundingClientRect().bottom + 10 - innerHeight), sel); await sleep(300); // 遊び方を開けたまま、押す段の下の端が見える所まで、自分で送る
    v.own = await posOf(a);
    const at = await q(a, (sel) => { const r = document.querySelector(`${sel} button`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
    v.y = [];
    if (id === 'iromizu') {
      for (let i = 0; i < 3; i++) { await a.mouse.click(...at); await sleep(300); v.y.push(await posOf(a)); }
      v.色 = await q(a, () => document.querySelector('.im-row')?.innerText.replace(/\s+/g, ' '));
      ok('2 続けて3回押すと、同じ絵の具が3滴入る', /赤3/.test(v.色), v);
    } else {
      v.届いた = await answer(host, a); await sleep(600);
      v.y.push(await posOf(a));
    }
    ok(`1 ${id === 'iromizu' ? '自分で押しても' : 'ほかの人が答えても'}、ページが動かない`, can && v.read <= 20 && v.own > 100 && v.y.every((y) => y === v.own) && v.届いた !== false, v);
    out[`${id} ${w}x${h}`] = v;
    await c.close();
  }
  return out;
}
async function howtoOnce(ctx) {
  const out = {};
  for (const [id, w, h, rules, cpu] of [['tower', 667, 375, []], ['tsunagi', 375, 553, ['rounds=1']], ['tsunagi', 667, 375, ['rounds=1']]]) {
    const c = await localRoom(ctx, id, { rules, w, h, tag: `${id} ${w}x${h}` }), { host, ok, sleep } = c;
    await grabState(host, id);
    await hurry(host, { all: 900, open: 4000, play: 4000 });
    await q(host, () => scrollTo(0, 0));
    await host.click('#btn-howto'); await sleep(200);
    await startGame(c);
    const can = await waitFor(host, () => /^(open|play)$/.test(window.__s?.phase) && !!window.__o?.canMove, null, 15000); await sleep(400);
    const own = await q(host, () => { scrollTo(0, document.getElementById('board').getBoundingClientRect().top + scrollY - 4); return Math.round(scrollY); });
    if (id === 'tower') await q(host, () => window.__o.onMove({ t: 'over', k: 0 }));
    const end = await waitFor(host, () => !!window.__G.result(window.__s), null, 40000); await sleep(1700);
    const v = { own, ...await headNow(host) };
    ok('決着したら、見出しが画面の中に見える', can && own > 100 && end && v.見出し[0] >= 0 && v.見出し[1] <= h, v);
    out[`${id} ${w}x${h}`] = v;
    await c.close();
  }
  return out;
}
async function howtoBack(ctx) {
  const out = {};
  for (const [id, w, h] of [['nearpin', 375, 553], ['nearpin', 667, 375], ['tower', 667, 375]]) {
    const c = await localRoom(ctx, id, { names: ['みか'], w, h, tag: `${id} ${w}x${h}` }), { host, guests: [a], ok, sleep } = c;
    for (const p of c.pages) await grabState(p, id);
    await startGame(c);
    const can = await waitFor(a, () => /^(open|play)$/.test(window.__s?.phase) && !!window.__o?.canMove, null, 20000); await sleep(900);
    const v = { 送られた: await posOf(a) };
    await q(a, () => scrollTo(0, 0)); await sleep(200);
    await a.click('#btn-howto'); await sleep(300);
    if (id === 'nearpin') { v.届いた = await answer(host, a); await sleep(600); } // 読んでいる間に、ほかの人の答えで盤が作り直される
    v.読んでいる = await posOf(a);
    await a.click('#btn-howto'); await sleep(600);
    v.閉じた = await posOf(a);
    ok('同じ問題のうちに閉じると、盤の所へ送り直す', can && v.送られた > 40 && v.読んでいる <= 20 && Math.abs(v.閉じた - v.送られた) <= 8 && v.届いた !== false, v);
    out[`${id} ${w}x${h}`] = v;
    await c.close();
  }
  return out;
}
