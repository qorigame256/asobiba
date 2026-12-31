// 2026-12-31 の見直しの直し（組 score）を、本物の画面で見る確かめ: 部屋を出て入り直した人の成績・前回の続きから・みんなでお開き・結果のあとの札。
//   node tools/run-checks.mjs tools/probes/review1231-score.mjs [back card pop]   （どれも1分ほど。APP=<app/ の写し> で、直す前の版などを見せられる）
//   数え方を無作為の出入りで見るのは tools/probes/review1231-score-logic.mjs（画面なし）。壊す確認の計画は tools/break-plans/review1231-score-two.json。
import { kit, q, waitFor } from '../probe-kit.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
export const checks = {
  back: { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 150 },
  card: { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 150 },
  pop: { game: 'tictactoe', args: ['--guests', '0', '--size', '375x667', ...APP], max: 150 }, // 背の低い画面（結果のあとの札と小窓が重なりやすい）
};
export default kit({ back, card, pop });

const flat = (p, sel) => q(p, (s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() ?? null, sel);
const roomOf = (p) => q(p, () => new URL(location.href).searchParams.get('room'));
// 別の端末のふり（保存が別々のページ）で部屋に入る。同じページをもう一度渡すと、同じ端末で入り直す
async function enter(ctx, p, who, room) {
  if (!p) {
    const c = await ctx.host.context().browser().newContext({ viewport: ctx.host.viewportSize(), deviceScaleFactor: 2, locale: 'ja-JP' });
    p = await c.newPage();
    p.setDefaultTimeout(10000);
    ctx.watchErr(who, p);
  }
  await p.goto(`${ctx.base}?room=${room}`);
  await p.fill('#ask-name', who);
  await p.press('#ask-name', 'Enter');
  await waitFor(ctx.host, (n) => [...document.querySelectorAll('#board [data-m], .turn-band, #status')].some((e) => e.textContent.includes(n)), who, 10000);
  await p.waitForSelector('#screen-play:not([hidden])');
  await ctx.sleep(1500);
  return p;
}
async function quit(p) { // 部屋を出る
  await p.click('#btn-leave');
  await p.click('.leave-pop button:text-matches("^(先に出る|出る)$")');
  await p.waitForSelector('#screen-home:not([hidden])');
  await p.waitForTimeout(800);
}
async function start(ctx, friend) {
  if (friend) await friend.click('#dock button:has-text("準備OK")');
  await ctx.host.click('#dock button:has-text("始める"):not([disabled])');
  await ctx.sleep(2500);
}
async function giveUp(pages) { // いま番の人が参りました
  for (let i = 0; i < 60; i++) {
    for (const p of pages) if (await q(p, () => { const b = [...document.querySelectorAll('#controls button')].find((x) => /参りました/.test(x.textContent)); b?.click(); return !!b; })) {
      await p.click('.invite-pop button:has-text("参りました")');
      return waitFor(pages[0], () => !!document.querySelector('.again-box'), null, 8000);
    }
    await pages[0].waitForTimeout(150);
  }
  return false;
}
async function lobby({ host, sleep }) { // 結果の画面から、みんなで待合室へ
  await host.click('#dock button[aria-label*="待合室"]');
  await waitFor(host, () => !!document.querySelector('#screen-play.in-lobby .lobby-tally'), null, 6000);
  await sleep(600);
}
const rows = (p) => q(p, () => { const d = document.querySelector('.lobby-tally'); if (d && !d.open) d.open = true; return [...document.querySelectorAll('.lobby-tally .tally-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()); });
const only = (list, who) => list.filter((x) => x.startsWith(who)).join(' / '); // その人の行
async function chip(p, who) { // 名前の札
  await p.click(`#board [data-m]:has-text("${who}")`);
  const t = await flat(p, '.profile-pop');
  await q(p, () => document.body.click());
  await p.waitForTimeout(200);
  return t ?? '';
}
const vs = async (p, who) => /あなたと ?(\d+勝・\d+敗)/.exec(await chip(p, who))?.[1] ?? 'なし';
async function openRoom({ host, sleep }) { // ホームから、遊びを決めずに部屋を開く
  await host.waitForSelector('#btn-open-room:not([hidden])');
  await sleep(400);
  await host.click('#btn-open-room');
  await host.click('.invite-pop .pop-foot button:has-text("閉じる")');
  await sleep(300);
  return roomOf(host);
}
async function pick(p, id) { // 待合室で遊びを選ぶ
  await p.click('.lg-acts button:has-text("ゲームを選ぶ")');
  await p.click(`.picker-pop .tile[data-id="${id}"]`);
  await waitFor(p, () => !!document.querySelector('#dock button:not([hidden])') && !document.querySelector('.picker-pop:not(.closing)'), null, 6000);
  await p.waitForTimeout(1200);
}

// 友だちが対局の途中で部屋を出て戻る → もう1局 → また出て戻る → 次の部屋で続きから → 1局 → みんなでお開き
async function back(ctx) {
  const { host, ok, shot, code } = ctx;
  const mika = await enter(ctx, null, 'みか', code);
  await start(ctx, mika);
  await quit(mika);
  await enter(ctx, mika, 'みか', code);
  await giveUp([host]);
  await lobby(ctx);
  const a = [only(await rows(host), 'みか'), await vs(host, 'みか')];
  ok('対局の途中で出て戻った友だちの勝ちが、成績表の1行と名前の札に付く', a[0] === 'みか 1勝 100%' && a[1] === '0勝・1敗', a);
  await start(ctx, mika);
  await giveUp([host, mika]);
  await lobby(ctx);
  const before = [only(await rows(host), 'みか'), await vs(host, 'みか')];
  await quit(mika);
  await enter(ctx, mika, 'みか', code);
  const b = [only(await rows(host), 'みか'), await vs(host, 'みか')];
  ok('もう1局のあとで出て戻っても、成績が変わらない', !b[0].includes('/') && b[1] !== 'なし' && JSON.stringify(a) !== JSON.stringify(b) && JSON.stringify(before) === JSON.stringify(b), [before, b]);
  await quit(host);
  const room = await openRoom(ctx);
  await enter(ctx, mika, 'みか', room);
  const card = await flat(host, '.cont-card');
  ok('続きから数える札に、同じ人が1回だけ', /・みか・2回/.test(card ?? '') && card.split('みか').length === 2, card);
  await host.click('.cont-card');
  await ctx.sleep(900);
  await host.click('#btn-leave');
  await ctx.sleep(500);
  const zero = await flat(host, '.leave-pop');
  await shot(host, 'back-leave0');
  ok('続きから数えた部屋で、まだ1局も遊んでいなければ「お開き」を出さない', !!zero && !/お開き/.test(zero), zero);
  await host.click('.leave-pop button:has-text("残る")');
  await ctx.sleep(300);
  await quit(mika);
  await enter(ctx, mika, 'みか', room);
  const c = [only(await rows(host), 'みか'), await vs(host, 'みか')];
  ok('続きから数えた部屋で出て戻っても、続いたまま', JSON.stringify(c) === JSON.stringify(b), [b, c]);
  await pick(host, 'tictactoe');
  await start(ctx, mika);
  await giveUp([host, mika]);
  await lobby(ctx);
  await host.click('#btn-leave');
  await host.click('.leave-pop button:has-text("みんなでお開き")');
  await ctx.sleep(2800);
  const says = [await flat(host, '.award-pop'), await flat(mika, '.award-pop')];
  const icons = await q(host, () => document.querySelectorAll('.award-pop .end-ics i').length);
  await shot(host, 'back-award');
  ok('お開きの小窓は、どちらの画面でもこの部屋の1回分だけ（順位は通算と添える）', icons === 1 && says.every((t) => /この部屋で 1回 遊びました/.test(t ?? '') && /前回の続きからの 3回分/.test(t) && /あなたは 1局/.test(t)), [icons, says]);
  await q(host, () => document.querySelector('.award-pop').click());
  await ctx.sleep(500);
  await quit(host);
  const sum = await flat(host, '.room-sum');
  await shot(host, 'back-home');
  ok('ホームのまとめの札も、この部屋の1局分だけ', /で 1局・[01]勝/.test(sum ?? ''), sum);
  await mika.context().close();
}

const past = (code, day, names, games, wins) => ({ code, at: new Date(2026, 11, day, 21).getTime(), me: 'hh', names: { hh: 'ホスト', ...names }, devs: {}, tally: { games, wins, played: Object.fromEntries(['hh', ...Object.keys(names)].map((k) => [k, games])), pts: wins }, history: Array(Math.min(20, games)).fill({ g: 'shogi', w: ['ホスト'], i: ['hh'], p: ['hh', ...Object.keys(names)] }), pts: false });
// 前回の続きからの札（4人で30回の日と、そのあと2人で1回の日がある）と、遊びを決めていない部屋の名前の札
async function card(ctx) {
  const { host, ok, shot } = ctx;
  await q(host, (l) => localStorage.setItem('bg-last-tally', JSON.stringify(l)), [past('BBBBB', 29, { mm: 'みか' }, 1, { mm: 1 }), past('AAAAA', 27, { mm: 'みか', yy: 'ゆう', tt: 'たろう' }, 30, { hh: 10, mm: 9, yy: 6, tt: 5 })]);
  await host.goto(ctx.base);
  const room = await openRoom(ctx), see = [], p = {};
  for (const who of ['ゆう', 'みか']) { p[who] = await enter(ctx, null, who, room); see.push(await flat(host, '.cont-card')); }
  await shot(host, 'card-two');
  await quit(p.ゆう);
  see.push(await flat(host, '.cont-card'));
  ok('続きから数える札は、いま部屋にいる人といちばん多く合う分（同じ数なら新しい分）', /12\/27.*・30回/.test(see[0]) && /12\/27.*・30回/.test(see[1]) && /12\/29.*・1回/.test(see[2]), see);
  await host.click('#board [data-m]:has-text("みか")');
  await ctx.sleep(300);
  await shot(host, 'card-chip');
  await q(host, () => document.body.click());
  const und = await chip(host, 'みか');
  await pick(host, 'mannaka');
  const multi = await chip(host, 'みか');
  ok('遊びを決めていない部屋では、友だちの札に「観戦へ」を出さない（決めたあとは出す）', /退出/.test(und) && !/観戦へ/.test(und) && /観戦へ/.test(multi), [und, multi]);
  for (const x of Object.values(p)) await x.context().close();
}

// 結果のあとの札（メダル。決着の 4.2秒あとに出て、5.2秒で消える）: 次の対局の間は出さない・出ている間に小窓を開いても、ボタンに重ならない
async function pop(ctx) {
  const { host, ok, shot, sleep, code } = ctx;
  const mika = await enter(ctx, null, 'みか', code), both = [host, mika];
  const seed = () => q(host, () => localStorage.setItem('bg-achv', JSON.stringify({ wins: 0, streak: 0, best: 0, played: ['nim', 'shogi', 'gomoku', 'mancala'], seen: [] }))); // この1局で「人と対局」「5種類」が取れる
  await q(host, () => { // 0.1秒ごとに、札が出ている画面を数える
    window.__at = {};
    setInterval(() => {
      if (!document.querySelector('.get-pop:not(.closing)')) return;
      const k = document.querySelector('#screen-play').hidden ? 'ホーム' : document.querySelector('#screen-play.in-lobby') ? '待合室' : document.querySelector('.again-box') ? '結果' : '対局の途中';
      window.__at[k] = (window.__at[k] ?? 0) + 1;
    }, 100);
  });
  const at = () => q(host, () => { const v = window.__at; window.__at = {}; return v; });
  const shown = (ms) => waitFor(host, () => !!document.querySelector('.get-pop:not(.closing)'), null, ms);
  const more = async () => { for (const p of both) await p.click('#dock button:has-text("もう一回")'); return waitFor(host, () => !document.querySelector('.again-box'), null, 8000); };
  const onTop = () => q(host, () => { const g = document.querySelector('.get-pop:not(.closing)'), r = g?.getBoundingClientRect(); return !!r && [0.1, 0.5, 0.9].every((k) => g.contains(document.elementFromPoint(r.left + r.width * k, r.top + r.height / 2))); });

  await seed();
  await start(ctx, mika);
  await giveUp(both);
  await more(); // 札が出る前に「もう一回」
  await sleep(9000);
  const mid = await at();
  await giveUp(both);
  const late = await shown(9000);
  await sleep(500);
  const top = await onTop();
  await shot(host, 'pop-result');
  ok('すぐ「もう一回」を押したら、札は次の対局の途中には出ず、次の結果の画面で出る', !mid['対局の途中'] && late && top, { mid, late, top });
  const again = await more(); // 札が出ている間に「もう一回」
  await sleep(300);
  await at();
  await sleep(1500);
  const left = await at();
  ok('札が出ている間に「もう一回」を押したら、次の対局の始まりで消える', again && late && !left['対局の途中'], { again, left });

  await seed();
  await sleep(500);
  await giveUp(both);
  await shown(9000);
  await sleep(400);
  await host.click('#btn-leave');
  await sleep(500);
  const hit = await q(host, () => {
    const g = document.querySelector('.get-pop:not(.closing)'), box = document.querySelector('.leave-pop .invite-box');
    if (!g || !box) return null;
    const a = g.getBoundingClientRect(), b = box.getBoundingClientRect(), x = Math.max(a.left, b.left), y = Math.max(a.top, b.top), w = Math.min(a.right, b.right) - x, h = Math.min(a.bottom, b.bottom) - y;
    const front = w > 0 && h > 0 ? document.elementFromPoint(x + w / 2, y + h / 2) : null;
    return { 重なり: `${Math.round(w)}x${Math.round(h)}`, 上にあるもの: !front ? 'なし' : g.contains(front) ? '札' : box.contains(front) ? '小窓' : '幕', 隠れたボタン: [...box.querySelectorAll('button')].filter((v) => { const r = v.getBoundingClientRect(); return !v.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }).map((v) => v.textContent) };
  });
  await shot(host, 'pop-ask');
  ok('札が出ている間に「← ホーム」を押しても、小窓のボタンが札に隠れない', !!hit && hit.上にあるもの !== '札' && !hit.隠れたボタン.length, hit);
  await host.click('.leave-pop button:has-text("残る")', { force: true });

  await sleep(5000);
  await seed();
  await more();
  await sleep(1500);
  await giveUp(both);
  await lobby(ctx);
  const inLobby = await shown(9000);
  await sleep(400);
  const topL = await onTop();
  await shot(host, 'pop-lobby');
  ok('待合室へ戻ったら、待合室で隠れずに出る', inLobby && topL && await q(host, () => !!document.querySelector('#screen-play.in-lobby')), { inLobby, topL });
  await mika.context().close();
}
