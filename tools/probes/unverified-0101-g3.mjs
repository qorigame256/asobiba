// docs/未確認のもの.md の「続けて遊ぶ部屋」と「詳細設定を変えて最後まで」の項目を、別の端末どうしの部屋で確かめる台本（2027-01-01。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-0101-g3.mjs [名前 …]
//   flame-three   … マルバツ: 2連勝で順番の帯の札に 🔥2、3連勝で大きく、負けると 💨 が1回。途中の描き直しでも動きは続きから
//   stay-three    … マルバツの勝ち残りを3人で: 負けた人と観戦の人が2回入れ替わり、入った人だけが打てる
//   line-redraw   … マルバツの決め手: 盤が寄っている間にほかの人の知らせで描き直されても、そろった列の線がずれたまま残らない
//   pts-sevens    … 成績表の「順位で点」: マルバツの待合室で付け、七並べを2局（人2人と CPU 2体）。両方の画面の点が、順位から数えた点の合計と同じ
//   best-two      … 部屋の最高記録 🎯: ブラックジャックを2局。2局目でゲストが抜くと両方の画面で入れ替わり、あとから入った3人目にも同じに見える
//   jama-two      … 五目並べのじゃま石が両方の画面で同じ点に出て、置けない
//   hint-two      … 神経衰弱の「見た札のヒント」が、両方の画面で同じ札に残る
//   peek-one      … ぴったりストップの「時計の見える時間」1秒が、両方の画面で1秒で隠れる
//   mayoi-omosa・mayoi-utsuri・mayoi-tasuu … 相手の迷い（点線）が、つまんでから相手の画面に出るまでの遅れを、本物の中継サーバーで測る
//   tally-frame   … 多数決の陣地の薄い石の枠が、陣地の下の数の字に重ならない
//   heitai-carry・tame-hide・chicken-minus・kioku-two … 持ち越し・ためを隠す・落ちたらマイナス・2つずつ を、2台で最後まで
//   golf-random・kaburi-norepeat・anzan-oni・eitango-reverse・amida-hide・kingyo-nushi・narabe-hint・fukuwarai-hint … 詳細設定を変えて2台で最後まで
//     どれも、1 両方で決着して判子が出る・2 局面が同じ・3 2人とも自分の画面から手を送った・4 相手の手が届いた（tools/probes/auto-two.mjs と同じ見方）に、その設定の見え方を足す
//   end-line      … ボウリング・ミニゴルフ・2色爆弾サバイバル: 決着したあとの盤に「ほかの人を待っています」が残らない
//   fire-gap      … 早押しの連続正解の「🔥4」が、2けたの点の字に重ならない
//   row-gap       … 字が出たり消えたりする行（ビリヤードの一言など4つ）で、下の物が動かない
//   billiards-long … ビリヤードの6個・「長い」狙いの線の始めの絵
//   beg-two       … 初心者マークを押すと、もう1台の画面の名前に 🔰 が付き、外すと消える（待合室と対局中）
//   next-press    … ためてビーム: ゲストの画面が次の回へ替わってすぐ押した手が、捨てられずに入る（手のすれ違いを毎回起こすため、ゲストの送る知らせを0.9秒遅らせる）
//   seesaw-three  … シーソーの3回戦: 落ちて約3秒で、両方の画面に次の回戦の空の板が出て、落とした人から始まる
// 壊す確認の計画は tools/break-plans/unverified-0101-g3.json。直した写しで流すときは APP=<フォルダ> を付ける。
import { kit, q, waitFor, grabState, armStamp, waitStamp } from '../probe-kit.mjs';
import { ruleEvals } from '../play-common.mjs';
import { from } from './unverified-1229b.mjs';

const args = (...x) => [...x, ...(process.env.APP ? ['--app', process.env.APP] : [])];
const r = (...x) => x.flatMap((v) => ['--rule', v]);
export const checks = {
  'flame-three': { game: 'tictactoe', args: args(), max: 180 },
  'stay-three': { game: 'tictactoe', args: args('--guests', '2', ...r('players=2')), max: 180 },
  'line-redraw': { game: 'tictactoe', args: args(), max: 180 },
  'pts-sevens': { game: 'tictactoe', args: args(), max: 180 },
  'best-two': { game: 'blackjack', args: args(...r('rounds=3')), max: 180 },
  'jama-two': { game: 'gomoku', args: args(...r('blocks=true')), max: 120 },
  'hint-two': { game: 'memory', args: args(...r('hint=on', 'size=24')), max: 120 },
  'peek-one': { game: 'pittari', args: args(...r('peek=1')), max: 120 },
  'beg-two': { game: 'tictactoe', args: args(), max: 120 },
  ...Object.fromEntries(['omosa', 'utsuri', 'tasuu'].map((id) => [`mayoi-${id}`, { game: id, args: args(), max: 150 }])),
  'tally-frame': { game: 'tasuu', args: args(), max: 90 },
  'heitai-carry': { game: 'heitai', args: args(...r('carry=true', 'rounds=3'), '--cpus', '1'), max: 150 },
  'tame-hide': { game: 'tamebeam', args: args(...r('hide=true'), '--cpus', '1'), max: 150 },
  'chicken-minus': { game: 'chicken', args: args(...r('minus=true', 'rounds=3'), '--cpus', '1'), max: 150 },
  'kioku-two': { game: 'kioku', args: args(...r('step=2'), '--cpus', '1'), max: 150 },
  'golf-random': { game: 'golf', args: args(...r('order=random', 'holes=3')), max: 150 },
  'end-line': { game: 'bowling', args: args(...r('frames=5')), max: 180 },
  'kaburi-norepeat': { game: 'kaburi', args: args(...r('norepeat=true', 'rounds=5')), max: 180 },
  'anzan-oni': { game: 'anzan', args: args(...r('level=oni', 'rounds=5')), max: 180 },
  'eitango-reverse': { game: 'eitango', args: args(...r('ask=reverse')), max: 180 },
  'fire-gap': { game: 'eitango', args: args(...r('ask=reverse')), max: 90 },
  'amida-hide': { game: 'amida', args: args(...r('hide=2', 'minus=true')), max: 180 },
  'kingyo-nushi': { game: 'kingyo', args: args(...r('poi=5', 'nushi=true', 'time=30')), max: 180 },
  'narabe-hint': { game: 'narabe', args: args(...r('hint=true')), max: 180 },
  'fukuwarai-hint': { game: 'fukuwarai', args: args(...r('hint=true')), max: 180 },
  'row-gap': { game: 'billiards', args: args(...r('balls=6')), max: 90 },
  'billiards-long': { game: 'billiards', args: args(...r('balls=6', 'guide=long')), max: 90 },
  'next-press': { game: 'tamebeam', args: args('--cpus', '1'), max: 120 },
  'seesaw-three': { game: 'seesaw', args: args(...r('games=3')), max: 180 },
};
export default kit({ 'flame-three': flameThree, 'stay-three': stayThree, 'line-redraw': lineRedraw, 'pts-sevens': ptsSevens, 'best-two': bestTwo, 'jama-two': jamaTwo, 'hint-two': hintTwo, 'peek-one': peekOne, 'beg-two': begTwo, ...Object.fromEntries(['omosa', 'utsuri', 'tasuu'].map((id) => [`mayoi-${id}`, (c) => mayoi(c, id)])), 
  'tally-frame': tallyFrame, 'heitai-carry': heitaiCarry, 'tame-hide': tameHide, 'chicken-minus': chickenMinus, 'kioku-two': kiokuTwo, 'golf-random': golfRandom, 'end-line': endLine, 'kaburi-norepeat': kaburiNorepeat, 'anzan-oni': anzanOni, 'eitango-reverse': eitangoReverse,
  'fire-gap': fireGap, 'amida-hide': amidaHide, 'kingyo-nushi': kingyoNushi, 'narabe-hint': narabeHint, 'fukuwarai-hint': fukuwaraiHint, 'row-gap': rowGap, 'billiards-long': billiardsLong, 'next-press': nextPress, 'seesaw-three': seesawThree,
});

/* ---------- 部品 ---------- */
const who = (i) => (i ? `ゲスト${i}` : 'ホスト');
const same = (L) => L.every((v) => JSON.stringify(v) === JSON.stringify(L[0]));
const all = (ctx, fn, arg) => Promise.all(ctx.pages.map((p) => q(p, fn, arg)));
// ページ p の人が m を打ち、全員の画面の局面が変わるまで待つ
async function act(ctx, p, m) {
  const was = await all(ctx, () => JSON.stringify(window.__s));
  await q(p, (m) => window.__o.onMove(m), m);
  const got = await Promise.all(ctx.pages.map((x, i) => waitFor(x, (w) => JSON.stringify(window.__s) !== w, was[i], 6000)));
  if (!got.every(Boolean)) ctx.ok(`前提: 手が全部の画面に届く（${JSON.stringify(m)}）`, false, got);
}
const seatPage = async (ctx, seat) => { for (const p of ctx.pages) if ((await q(p, () => window.__o.me)) === seat) return p; return null; };
// 描き替えごとに、fn の返す値を時刻つきで書き留める
const watch = (p, fn) => q(p, (src) => {
  const f = eval(`(${src})`), id = (window.__wid = (window.__wid ?? 0) + 1);
  window.__w = [];
  const go = () => { if (window.__wid !== id) return; window.__w.push({ t: performance.now(), v: f() }); requestAnimationFrame(go); };
  requestAnimationFrame(go);
}, String(fn));
const watched = (p) => q(p, () => { window.__wid++; return window.__w; });
// 対局していた人が「✅ もう一回」を押し、全員の画面で次の対局が始まるまで待つ
async function again(ctx, players = ctx.pages) {
  const btn = () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('もう一回') && !b.disabled && b.checkVisibility({ visibilityProperty: true }));
  await Promise.all(players.map((p) => waitFor(p, btn, null, 12000)));
  for (const p of players) await p.locator('#dock button:visible', { hasText: 'もう一回' }).first().click({ timeout: 3000 }).catch(() => {});
  const got = await Promise.all(ctx.pages.map((p) => waitFor(p, () => !window.__G.result(window.__s), null, 25000)));
  ctx.ok('前提: もう一回で次の対局が始まる', got.every(Boolean), got);
  await ctx.sleep(2600);
}

// 対局の画面か待合室から「ゲームを変える」で id の待合室へ
async function change(ctx, id, rules = []) {
  const { host, pages, sleep, ok } = ctx;
  await q(host, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); [...document.querySelectorAll('button')].find((b) => b.textContent.includes('ゲームを変える') && !b.closest('.invite-pop')).click(); });
  await host.waitForSelector('.picker-pop:not(.closing) [data-id]');
  await q(host, (id) => document.querySelector(`.picker-pop:not(.closing) [data-id="${id}"]`).click(), id);
  const name = await q(host, async (id) => (await import(new URL('js/games/index.js', location.href).href)).GAMES[id].name, id);
  ok(`前提: みんなが「${name}」の待合室にいる`, (await Promise.all(pages.map((p) => waitFor(p, (n) => document.getElementById('screen-play').classList.contains('in-lobby') && document.getElementById('screen-play').innerText.includes(n), name, 10000)))).every(Boolean));
  await sleep(800);
  for (const x of ruleEvals(id, rules)) await host.evaluate(x.eval);
  for (const p of pages) await q(p, () => { window.__s = null; window.__o = null; });
  ctx.game = id;
}
// 結果の画面から「🏠 みんなで待合室へ」
async function toLobby(ctx) {
  await ctx.menu(ctx.host, 'みんなで待合室へ');
  await ctx.sleep(500);
  await q(ctx.host, () => { const b = [...document.querySelectorAll('.invite-pop:not(.closing) button, .leave-pop:not(.closing) button, .ask-pop:not(.closing) button')].find((x) => /待合室へ|戻る/.test(x.textContent) && !/やめ/.test(x.textContent)); b?.click(); });
  ctx.ok('前提: みんな待合室に戻る', (await Promise.all(ctx.pages.map((p) => waitFor(p, () => document.getElementById('screen-play').classList.contains('in-lobby'), null, 12000)))).every(Boolean));
  await ctx.sleep(1200);
}
// 人の2人がゲームの CPU と同じ考え方で打ち、決着するまで続ける（CPU の間は詰める）
async function autoPlay(ctx, ms = 60000) {
  await all(ctx, () => { const G = window.__G; G.cpuDelay = () => 60; window.__rules = Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])); });
  const t0 = Date.now(), done = () => all(ctx, () => !!(window.__s && window.__G.result(window.__s)));
  while (Date.now() - t0 < ms && !(await done()).every(Boolean)) {
    for (const p of ctx.pages) await q(p, () => { const s = window.__s, o = window.__o, G = window.__G; if (!s || !o?.canMove || G.result(s)) return; const m = G.cpu(s, o.me, { ...window.__rules, ...(s.rules ?? {}) }); if (m !== null && m !== undefined) o.onMove(m); });
    await ctx.sleep(120);
  }
  return ctx.ok('前提: 決着する', (await done()).every(Boolean));
}

/* ---------- マルバツ ---------- */
// 席 seat の人が勝つ手の並び（先に打っても後に打っても、1段目をそろえて勝つ）
const LINE = [0, 1, 2], OTHER = [3, 4, 8];
async function tttWin(ctx, seat, beforeLast = null) {
  for (;;) {
    const s = await q(ctx.host, () => window.__s), left = (s.turn === seat ? LINE : OTHER).filter((i) => s.board[i] === null), last = s.turn === seat && left.length === 1;
    if (last && beforeLast) await beforeLast();
    await act(ctx, await seatPage(ctx, s.turn), left[0]);
    if (last) return;
  }
}
const cards = () => [...document.querySelectorAll('.turn-card[data-m]')].map((c) => {
  const f = c.querySelector('.turn-flame'), s = c.querySelector('.turn-smoke'), id = (e) => (e ? (e.__n ??= window.__n = (window.__n ?? 0) + 1) : 0);
  const prog = (e, name) => { const a = e?.getAnimations({ subtree: true }).find((x) => x.animationName === name); if (!a) return null; const T = a.effect.getComputedTiming(); return a.currentTime < T.delay ? -1 : T.progress ?? 1; }; // -1 = まだ待っている
  return { m: c.dataset.m, me: c.querySelector('.turn-name').textContent === 'あなた', n: f?.querySelector('.tf-n').textContent ?? null, px: f ? parseFloat(getComputedStyle(f.querySelector('.tf-f')).fontSize) : 0, grow: prog(f, 'tf-flare'), smoke: prog(s, 'tf-smoke'), op: s ? Number(getComputedStyle(s).opacity) : null, id: id(f) || id(s) };
});
// 動き（grow か smoke）の進みの列: 0 の近くから 1 まで進むか・いちばん大きく戻った割合（back。描き直した次の1こまで 1〜2こま分戻るのはふつう）・途中で描き直された数（札の中の物が作り直された数）
function run(L, m, k) {
  const P = L.map((x) => ({ t: x.t, ...x.v.find((c) => c.m === m) })).filter((x) => x[k] !== null && x[k] !== undefined && x[k] >= 0), on = P.filter((x) => x[k] < 1);
  return { n: P.length, from: on[0]?.[k] ?? null, to: on.at(-1)?.[k] ?? null, back: Math.round(Math.max(0, ...P.slice(1).map((x, i) => P[i][k] - x[k])) * 100) / 100, ms: on.length ? Math.round(on.at(-1).t - on[0].t) : 0, redrawn: new Set(on.map((x) => x.id)).size - 1 };
}
async function flameThree(ctx) {
  const { ok, sleep, shot, pages, guests: [g] } = ctx, out = {};
  await from(ctx);
  const win = await q(g, () => document.querySelector('.turn-card.mine').dataset.m); // ゲストが3連勝したあと負ける
  // 動きの途中で1回だけ描き直させる（初心者マークを押して戻す）
  const poke = () => all(ctx, () => {
    const t = setInterval(() => {
      const a = document.querySelector('.turn-card .turn-flame.grow, .turn-card .turn-smoke')?.getAnimations({ subtree: true }).find((x) => /tf-flare|tf-smoke/.test(x.animationName));
      const v = a?.effect.getComputedTiming().progress;
      if (v > 0.15 && v < 0.6) { clearInterval(t); const b = document.getElementById('btn-beginner'); b.click(); b.click(); }
    }, 8);
    setTimeout(() => clearInterval(t), 9000);
  });
  const px = [];
  for (const k of [1, 2, 3, 4]) {
    if (k > 1) await again(ctx);
    const seat = await q(g, () => window.__o.me);
    await tttWin(ctx, k < 4 ? seat : 1 - seat, async () => { await poke(); for (const p of pages) await watch(p, cards); });
    if (k === 4) { await waitFor(g, () => window.__w.at(-1)?.v.some((c) => c.smoke > 0.1), null, 9000); await shot(g, 'flame-smoke-guest'); }
    await sleep(k === 4 ? 2200 : 4200);
    if (k > 1 && k < 4) for (const [i, p] of pages.entries()) await shot(p, `flame-${k}-${i}`);
    const L = await Promise.all(pages.map(watched));
    for (const [i, W] of L.entries()) {
      const end = W.at(-1).v, mine = end.find((c) => c.m === win), other = end.find((c) => c.m !== win);
      if (k === 1) ok(`1 ${who(i)}: 1勝目では炎は出ない`, W.every((x) => x.v.every((c) => c.n === null && c.smoke === null)), end);
      else if (k < 4) {
        const R = run(W, win, 'grow');
        ok(`${k} ${who(i)}: ${k}連勝した人の札に 🔥 と「${k}」が出る（相手の札には出ない）`, mine?.n === String(k) && other?.n === null, end);
        ok(`${k} ${who(i)}: 炎は1回だけふくらみ、途中で描き直しても続きから`, R.from !== null && R.from < 0.5 && R.to > 0.8 && R.back < 0.1 && R.redrawn >= 1 && R.ms < 700, R);
        px[i] = [...(px[i] ?? []), mine?.px];
        out[`${k}${who(i)}`] = { ...R, px: mine?.px };
      } else {
        const R = run(W, win, 'smoke'), seen = W.filter((x) => x.v.some((c) => c.smoke !== null && c.smoke < 1)), after = W.slice(W.indexOf(seen.at(-1)) + 1); // 煙が済んだあと（薄くなり切った札は、次に描き直すまで残る）
        ok(`4 ${who(i)}: 負けると炎が消え、煙 💨 が1回だけ上がる`, end.every((c) => c.n === null && !c.op) && R.from !== null && R.from < 0.5 && R.to > 0.8 && R.back < 0.1 && R.redrawn >= 1 && R.ms < 1000 && after.length > 10, { ...R, after: after.length, end });
        ok(`4 ${who(i)}: 煙は薄く始まって濃くなり、消える`, Math.max(...seen.map((x) => x.v.find((c) => c.m === win)?.op ?? 0)) > 0.9 && seen.at(-1).v.find((c) => c.m === win).op < 0.35, seen.length);
        out[`4${who(i)}`] = R;
      }
    }
  }
  px.forEach((v, i) => ok(`3 ${who(i)}: 3連勝の炎は2連勝より大きい`, v[1] > v[0] * 1.1, v));
  return { ...out, px };
}

async function stayThree(ctx) {
  const { ok, sleep, shot, pages, host } = ctx, out = [];
  await host.click('.toggle-chip >> text=勝ち残り');
  ok('前提: ゲストの待合室にも「勝ち残り」の札が出る', (await Promise.all(pages.slice(1).map((p) => waitFor(p, () => [...document.querySelectorAll('.toggle-chip.on')].some((b) => b.textContent.includes('勝ち残り')), null, 6000)))).every(Boolean));
  await from(ctx);
  const seats = () => all(ctx, () => window.__o.me);
  const band = () => all(ctx, () => [...document.querySelectorAll('.turn-card[data-m]')].map((c) => c.dataset.m));
  for (const k of [1, 2]) {
    const was = await seats(), winner = was.indexOf(0), loser = was.indexOf(1), waiting = [0, 1, 2].find((i) => i !== winner && i !== loser); // どちらの回も、先に打つ人が勝つ（2回目は入ったばかりの人）
    await tttWin(ctx, 0);
    await waitStamp(pages);
    await sleep(1500);
    const line = await all(ctx, () => document.getElementById('screen-play').innerText.match(/👑 勝ち残り: [^\n]*/)?.[0] ?? null);
    const want = pages.map((_, i) => (i === waiting ? 'あなた' : waiting === 0 ? 'ホスト' : `ゲスト${waiting}`));
    ok(`${k}回目: 3台とも「👑 勝ち残り: 次は ◯◯ が入ります」が出て、同じ人を指す`, line.every((t, i) => t?.replace(/\s+/g, ' ').includes(`次は ${want[i]} が入ります`)), { line, want });
    await shot(pages[waiting], `stay-${k}-waiting`);
    await shot(pages[loser], `stay-${k}-loser`);
    await again(ctx, [pages[winner], pages[loser]]);
    const now = await seats(), b = await band();
    ok(`${k}回目: 待っていた人が先に打つ席に入り、勝った人が残り、負けた人は観戦へ回る`, now[waiting] === 0 && now[winner] === 1 && !(now[loser] >= 0), { was, now });
    ok(`${k}回目: 3台の順番の帯が同じ2人`, same(b) && b[0].length === 2, b);
    const can = await all(ctx, () => window.__o.canMove);
    ok(`${k}回目: 打てるのは入った人の画面だけ`, can.every((v, i) => v === (i === waiting)), can);
    // 出た人が盤を押しても打てず、入った人が自分の画面のマスを押すと打てる
    await pages[loser].locator('.ttt-cell').nth(4).click({ force: true, timeout: 3000 }).catch(() => {});
    await sleep(700);
    const none = (await all(ctx, () => window.__s.board.filter((v) => v !== null).length)).every((v) => v === 0);
    await pages[waiting].locator('.ttt-cell').nth(0).click();
    const got = await Promise.all(pages.map((p) => waitFor(p, () => window.__s.board[0] === 0, null, 6000)));
    ok(`${k}回目: 出た人が押しても何も起きず、入った人が押すと3台に印が出る`, none && got.every(Boolean), { none, got });
    await shot(pages[loser], `stay-${k}-next`);
    out.push({ was, now, line });
  }
  return out;
}

// 決め手のスローの間（盤が 1.3倍に寄っている）に、相手の画面で初心者マークを押す。その知らせで描き直された画面の線が、そろった3マスの上にあるか
async function lineRedraw(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = [];
  await from(ctx);
  for (const p of pages) await q(p, () => {
    const G = window.__G, f = G.render;
    window.__draws = [];
    G.render = function (root) { if (root?.isConnected) window.__draws.push({ t: Math.round(performance.now()), z: Math.round((root.getBoundingClientRect().width / root.offsetWidth) * 100) / 100 }); return f.apply(this, arguments); };
  });
  const line = () => {
    const e = document.querySelector('.win-line .core'), C = [...document.querySelectorAll('.ttt-cell.win')].map((c) => { const r = c.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
    if (!e || C.length !== 3) return null;
    const M = e.getScreenCTM(), at = (d) => { const p = e.getPointAtLength(d).matrixTransform(M); return { x: p.x, y: p.y }; }, a = at(0), b = at(e.getTotalLength());
    return { dx: Math.round((a.x + b.x) / 2 - C[1].x), dy: Math.round((a.y + b.y) / 2 - C[1].y), over: Math.round(Math.hypot(b.x - a.x, b.y - a.y) - (C[2].x - C[0].x) - C[0].w * 0.56), win: [...document.querySelectorAll('.slow-dim')].length };
  };
  for (const [k, i] of [[1, 0], [2, 1]]) { // i = 線を見る画面。もう1台が知らせを送る
    if (k > 1) await again(ctx);
    for (const p of pages) await q(p, () => { window.__draws.length = 0; });
    const end = Promise.all(pages.map((p) => waitFor(p, () => !!document.querySelector('.slow-dim'), null, 20000)));
    await tttWin(ctx, 0);
    ok(`前提${k}: 決め手のスローに入る`, (await end).every(Boolean));
    await sleep(250);
    await q(pages[1 - i], () => document.getElementById('btn-beginner').click());
    await sleep(3200);
    const v = await q(pages[i], line), D = await q(pages[i], () => window.__draws), other = await q(pages[1 - i], line);
    await shot(pages[i], `line-${k}`);
    ok(`前提${k}: 盤が寄っている間に描き直された`, D.some((x) => x.z > 1.05), D);
    ok(`${k} ${who(i)}: 描き直されても、線はそろった3マスの真ん中を通る`, v && Math.abs(v.dx) <= 3 && Math.abs(v.dy) <= 4 && Math.abs(v.over) <= 4, { v, other, D });
    out.push({ v, other, D });
    await q(pages[1 - i], () => document.getElementById('btn-beginner').click());
    await sleep(500);
  }
  return out;
}

/* ---------- 成績表の「順位で点」と部屋の最高記録 ---------- */
const chips = () => [...document.querySelectorAll('.res-chips.tally .res-chip')].map((e) => e.textContent.replace(/\s+/g, ' ').trim());
const lobbyTally = () => { const d = document.querySelector('.lobby-tally'); if (!d) return null; d.open = true; return { head: d.querySelector('summary')?.textContent.replace(/\s+/g, ' ').trim(), rows: [...d.querySelectorAll('.tally-row')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()), best: (d.innerText.match(/🎯[^\n]*/)?.[0] ?? '').replace(/\s+/g, ' ').trim() }; };
const names = (i) => ['ホスト', 'ゲスト1'].map((n, k) => (k === i ? 'あなた' : n));
async function ptsSevens(ctx) {
  const { ok, sleep, shot, pages, host } = ctx, sum = [0, 0], wins = [0, 0], log = [];
  await host.click('.toggle-chip >> text=順位で点');
  ok('1 マルバツの待合室で付けると、ゲストにも「🏅 順位で点」の札が出る', await waitFor(pages[1], () => [...document.querySelectorAll('.toggle-chip.on')].some((b) => b.textContent.includes('順位で点')), null, 6000));
  await change(ctx, 'sevens');
  const offered = await all(ctx, () => [...document.querySelectorAll('.toggle-chip')].map((b) => b.className + b.textContent));
  ok('1 七並べの待合室にも、付けたままの「🏅 順位で点」の札が両方に出る', offered.every((L) => L.includes('toggle-chip on🏅 順位で点')), offered);
  await host.click('[data-keep="cpu-plus"]'); // CPU をもう1体（4人にする）
  await sleep(500);
  // 短く済むよう、4〜10 をはじめから場に出しておく（残りは1人6枚ほど）
  for (const p of pages) await q(p, async () => {
    const G = (await import(new URL('js/games/index.js', location.href).href)).GAMES.sevens, f = G.init;
    G.init = function () { const s = f.apply(this, arguments); s.hands = s.hands.map((h, p) => { const L = h.filter((c) => { const r = Number(c.slice(1)), on = r >= 4 && r <= 10; if (on) s.field[c] = 'play'; return !on; }); if (!L.length && !s.done.includes(p)) s.done.push(p); return L; }); while (!s.hands[s.turn].length) s.turn = (s.turn + 1) % s.n; return s; };
  });
  for (const k of [1, 2]) {
    if (k === 1) await from(ctx); else await again(ctx);
    if (!(await autoPlay(ctx))) return { k };
    await sleep(3200);
    const v = await all(ctx, () => ({ me: window.__o.me, n: window.__s.n, cpu: window.__o.cpu, rank: window.__G.result(window.__s).ranking }));
    ok(`${k}局目: 4人（人2人と CPU 2体）で、両方の画面の順位が同じ`, v[0].n === 4 && same(v.map((x) => x.rank)), v);
    v.forEach((x, i) => { const at = x.rank.indexOf(x.me); sum[i] += x.n - 1 - at; if (at === 0) wins[i] += 1; }); // 自分より下の順位の人の数
    const shown = await all(ctx, chips);
    shown.forEach((L, i) => ok(`${k}局目 ${who(i)}: 札は「${k}回・順位で点」と、順位から数えた点の合計の2人だけ（CPU は出ない）`, L[0] === `🏆 ${k}回・順位で点` && L.length === 3 && names(i).every((n, p) => L.includes(`${n} ${sum[p]}点`)), { L, sum }));
    log.push({ rank: v[0].rank, seats: v.map((x) => x.me), sum: [...sum], shown });
    await shot(pages[1], `pts-${k}-guest`);
  }
  await toLobby(ctx);
  const t = await all(ctx, lobbyTally);
  await shot(pages[1], 'pts-lobby-guest', { full: true });
  t.forEach((x, i) => ok(`3 ${who(i)}: 待合室の成績表も同じ点（点の多い順）`, x?.head.includes('順位で点') && names(i).every((n, p) => x.rows.some((r) => r.includes(n) && r.includes(`${sum[p]}点・${wins[p]}勝`))) && (sum[0] === sum[1] || x.rows[0].includes(names(i)[sum[0] > sum[1] ? 0 : 1])), { x, sum, wins }));
  await change(ctx, 'tictactoe');
  await host.click('.toggle-chip >> text=順位で点');
  await sleep(1200);
  const off = await all(ctx, lobbyTally);
  off.forEach((x, i) => ok(`4 ${who(i)}: 外すと勝ち数の表に戻る`, x && !x.head.includes('順位で点') && names(i).every((n, p) => x.rows.some((r) => r.includes(n) && r.includes(`${wins[p]}勝`) && !r.includes('点'))), { x, wins }));
  return { log, wins, offered, off };
}
// 七並べと同じく席は毎回まぜるので、配る札を「だれでも20・親は19・次に引くと22」にそろえ、止めた人が勝ち、引いた人が負けるようにする。2局目は持ち点150から
async function bestTwo(ctx) {
  const { ok, sleep, shot, pages, host } = ctx, log = [];
  const fix = (p) => q(p, () => {
    const G = window.__G, init = G.init, apply = G.apply, base = new Map();
    // 親の最初の2枚がブラックジャックの回は、配った直後に結果まで進んでいるので、点と場面も配った所へ戻す
    const set = (s, points) => ({ ...structuredClone(s), points: [...points], phase: 'play', out: null, outFin: null, hands: s.hands.map(() => ['s13', 'h13']), dealer: ['c10', 'd9'], deck: [...s.deck.slice(0, s.pos), ...Array(20).fill('c2')], done: s.done.map(() => false) });
    G.init = function (n, seed, o) { if (!base.has(seed)) base.set(seed, window.__base ?? 100); return set(init.call(this, n, seed, o), Array(n).fill(base.get(seed))); };
    G.apply = function (s, m) { const t = apply.call(this, s, m); return t && m.t === 'next' && !this.ended(t) ? set(t, s.points) : t; };
  });
  for (const p of pages) { await grabState(p, ctx.game); await fix(p); }
  const best = () => document.querySelector('.status-sub.tally')?.innerText.replace(/\s+/g, ' ').trim() ?? null;
  for (const [k, winner] of [[1, 0], [2, 1]]) {
    if (k === 1) await from(ctx); else { await all(ctx, () => { window.__base = 150; }); await again(ctx); }
    for (let n = 0; n < 3; n++) {
      ok(`前提: ${k}局目の${n + 1}回目が配られる`, (await Promise.all(pages.map((p) => waitFor(p, (n) => window.__s.round === n && window.__s.phase === 'play', n, 9000)))).every(Boolean));
      await sleep(300);
      await pages[winner].locator('#board button:visible, #controls button:visible', { hasText: 'スタンド' }).first().click({ timeout: 5000 });
      await pages[1 - winner].locator('#board button:visible, #controls button:visible', { hasText: 'ヒット' }).first().click({ timeout: 5000 });
      await Promise.all(pages.map((p) => waitFor(p, () => window.__s.phase === 'result', null, 6000)));
    }
    ok(`前提: ${k}局目が終わる`, (await Promise.all(pages.map((p) => waitFor(p, () => !!window.__G.result(window.__s), null, 9000)))).every(Boolean));
    await sleep(3000);
    const v = await all(ctx, best), pts = await all(ctx, () => window.__s.points[window.__o.me]);
    const want = (i) => { const [a, b] = names(i); return k === 1 ? `${a} 130点・${b} 70点` : `${b} 180点・${a} 130点`; };
    ok(`前提: ${k}局目の持ち点`, pts.join() === (k === 1 ? '130,70' : '120,180'), pts);
    v.forEach((t, i) => ok(`${k} ${who(i)}: 🎯 に${k === 1 ? '2人の持ち点が多い順に' : '、抜いたゲストが上に入れ替わって'}出る`, !!t && /^🎯 ブラックジャックの持ち点/.test(t) && t.includes(want(i)), { t, want: want(i) }));
    await shot(pages[1], `best-${k}-guest`);
    log.push({ v, pts });
  }
  await toLobby(ctx);
  const g2 = await ctx.join('ゲスト2');
  await g2.waitForSelector('.lobby-tally', { timeout: 10000 }).catch(() => {});
  await sleep(800);
  const t = [...(await all(ctx, lobbyTally)), await q(g2, lobbyTally)];
  await shot(g2, 'best-lobby-guest2', { full: true });
  const want = ['ゲスト1 180点・あなた 130点', 'あなた 180点・ホスト 130点', 'ゲスト1 180点・ホスト 130点'];
  t.forEach((x, i) => ok(`3 ${i === 2 ? 'あとから入った3人目' : who(i)}: 待合室の成績表の 🎯 も同じ`, !!x && x.best.includes(want[i]), { x, want: want[i] }));
  return { log, t };
}

/* ---------- 2026-10-06 の4回目の4つ ---------- */
async function jamaTwo(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await from(ctx);
  const see = () => all(ctx, () => [...document.querySelectorAll('.gm-pt')].map((e, i) => (e.querySelector('.gm-stone.pn') ? i : -1)).filter((i) => i >= 0));
  const B = await see();
  ok('1 じゃま石が、両方の画面で同じ点に出る（3個以上）', B[0].length >= 3 && same(B), B);
  const out = { B };
  for (const t of [0, 1]) {
    const p = await seatPage(ctx, t), i = pages.indexOf(p), n = await all(ctx, () => window.__s.count);
    for (const c of B[0]) await p.locator('.gm-pt').nth(c).click({ force: true });
    await sleep(900);
    const m = await all(ctx, () => window.__s.count);
    ok(`2 ${who(i)}: 自分の番に、じゃま石を全部押しても置かれない`, same([n, m]) && same(await see()), { n, m });
    const free = await q(p, () => window.__s.grid.indexOf(null) + 1 + window.__s.grid.slice(window.__s.grid.indexOf(null) + 1).indexOf(null));
    await p.locator('.gm-pt').nth(free).click();
    ok(`3 ${who(i)}: 空いた点なら置けて、両方の画面に出る`, (await Promise.all(pages.map((x) => waitFor(x, (k) => window.__s.count === k, n[0] + 1, 6000)))).every(Boolean));
    await sleep(500);
  }
  await shot(pages[1], 'jama-guest');
  return out;
}
async function hintTwo(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = [];
  await from(ctx);
  const see = () => all(ctx, () => [...document.querySelectorAll('.mm-grid > *')].map((e, i) => [i, e.querySelector('.mm-hint')?.textContent ?? null]).filter((x) => x[1] !== null));
  ok('前提: 始めはヒントが1つも無い', (await see()).every((L) => L.length === 0));
  const cards = await q(pages[0], () => window.__s.cards), num = (i) => (cards[i].slice(1) === '1' ? 'A' : cards[i].slice(1)), left = cards.map((_, i) => i);
  const pairs = [1, 2, 3].map(() => { const a = left.shift(), b = left.splice(left.findIndex((i) => num(i) !== num(a)), 1)[0]; return [a, b]; }); // どの組もそろわない
  let want = []; // 2枚目までめくった札は次の人がめくるまで表のまま。ヒントはそのあと残る
  for (const [k, pair] of pairs.entries()) {
    const turn = await q(pages[0], () => window.__s.turn), p = await seatPage(ctx, turn);
    await p.locator('.mm-grid > *').nth(pair[0]).click();
    await Promise.all(pages.map((x) => waitFor(x, (i) => window.__s.open.length === 1 && window.__s.open[0] === i, pair[0], 6000)));
    await sleep(700);
    const v = await see(), w = want.map((i) => [i, num(i)]);
    if (k) { ok(`${k}回目（${who(1 - pages.indexOf(p))}がめくった2枚）のあと: 伏せた札に残る数字が、両方の画面で同じ札の正しい数字`, same([...v, w]), { v, w }); out.push(v[1]); }
    if (k === 2) break;
    await p.locator('.mm-grid > *').nth(pair[1]).click();
    ok(`前提: ${k + 1}回目: そろわず、番が替わる`, (await Promise.all(pages.map((x) => waitFor(x, (t) => window.__s.turn !== t, turn, 8000)))).every(Boolean));
    await sleep(1200);
    want = [...want, ...pair].sort((a, b) => a - b);
  }
  await shot(pages[1], 'hint-guest');
  return out;
}
async function peekOne(ctx) {
  const { ok, shot, pages, sleep } = ctx, out = [];
  await from(ctx, null, async () => { for (const p of pages) await watch(p, () => { const c = document.querySelector('.pz-clock'); return { ph: window.__s?.phase ?? null, q: window.__s?.q ?? -1, t: c?.textContent ?? null, hid: !!c?.classList.contains('hidden'), ready: document.querySelector('.kj-sub')?.textContent ?? '' }; }); });
  await Promise.all(pages.map((p) => waitFor(p, () => !!document.querySelector('.pz-clock.hidden'), null, 12000)));
  await sleep(1500);
  await shot(pages[1], 'peek-guest');
  for (const [i, p] of pages.entries()) {
    const W = await watched(p), open = W.filter((x) => x.v.ph === 'open' && x.v.q === 0), seen = open.filter((x) => !x.v.hid && /^\d/.test(x.v.t ?? '')), hid = open.filter((x) => x.v.hid);
    const ms = Math.round(hid[0].t - open[0].t), last = Math.max(...seen.map((x) => Number(x.v.t)));
    ok(`1 ${who(i)}: 始めの説明に「時計は最初の1秒だけ見えます」`, W.some((x) => x.v.ready.includes('時計は最初の1秒だけ見えます')));
    ok(`2 ${who(i)}: 時計は約1秒見えて「?.??」になり、そのあと出てこない`, ms > 900 && ms < 1150 && last > 0.85 && last < 1.01 && hid.length > 40 && hid.every((x) => x.v.t === '?.??') && open.slice(open.indexOf(hid[0])).every((x) => x.v.hid), { ms, last, hid: hid.length });
    out.push({ ms, last });
  }
  return out;
}
async function begTwo(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = [];
  const mark = (p) => q(p, () => [...document.querySelectorAll('.seat-slot li, .lobby-list li[data-m], .turn-card')].map((e) => e.innerText.replace(/\s+/g, ' ')).filter((t) => t.includes('🔰')).length);
  const press = async (i, on, place) => {
    const t0 = Date.now();
    await pages[i].click('#btn-beginner');
    const o = pages[1 - i], got = await waitFor(o, (on) => [...document.querySelectorAll('.seat-slot li, .lobby-list li[data-m], .turn-card')].some((e) => e.innerText.includes('🔰')) === on, on, 12000), ms = Date.now() - t0;
    ok(`${place}: ${who(i)}が${on ? '付けると、もう1台の画面のその人の名前に 🔰 が付く' : '外すと、消える'}`, got, { ms, n: await mark(o) });
    out.push({ place, i, on, ms });
    await sleep(500);
  };
  ok('前提: 始めはどちらの画面にも付いていない', (await Promise.all(pages.map(mark))).every((n) => n === 0));
  await press(1, true, '待合室');
  await shot(pages[0], 'beg-lobby-host');
  await press(1, false, '待合室');
  await from(ctx);
  for (const i of [1, 0]) {
    await press(i, true, '対局中');
    if (i) await shot(pages[0], 'beg-play-host');
    await press(i, false, '対局中');
  }
  return out;
}

/* ---------- 相手の迷いが見えるまでの遅れ ---------- */
// 1番手（ホスト）が自分の画面で押してから、2番手（ゲスト）の画面のそのマスに印が出るまで。2つの画面は同じ PC の別々の入れ物で、時刻はどちらも 1970 年からの ms（同じ時計）にそろえる
const PEEK = {
  // 重さの手番・色うつり四目: 1回目に駒を選ぶと枠（.peek）、行き先にマウスをのせると点線の丸（.peek-aim）。多数決の陣地: 「2回押して置く」の1回目で点線の石（.peek-ghost）
  omosa: { cell: '#board .sg-grid > .sg-cell', flip: 35, tap: [24, 26, 29, 33], hover: [[24, 18], [26, 20], [33, 34], [32, 25]] },
  utsuri: { cell: '#board .ut-grid > .ut-cell', tap: [7, 8, 25, 28], hover: [[7, 1], [8, 2], [25, 31], [28, 34]] },
  tasuu: { cell: '#board .tsu-zone', two: true, tap: [0, 1, 2, 3, 4], hover: [] },
};
async function mayoi(ctx, id) {
  const { ok, sleep, shot, pages } = ctx, P = PEEK[id], L = [], off = [];
  await from(ctx);
  const a = await seatPage(ctx, 0), b = await seatPage(ctx, 1), at = (i) => (P.flip ? P.flip - i : i); // 重さの手番の2番手の盤は180度回っている
  if (P.two) { await ctx.menu(a, '見やすさ'); await a.click('.pv-twoTap ~ .view-seg button:has-text("使う")'); await a.keyboard.press('Escape'); await sleep(500); }
  // 押した・のせた時刻（a）と、印が付いた・消えた時刻（b。描き直しのたびに見る）
  await q(a, () => { window.__ev = []; for (const k of ['click', 'pointerenter']) document.getElementById('board').addEventListener(k, (e) => { if (e.type === 'click' || e.target.closest?.('button')) window.__ev.push({ k, t: performance.timeOrigin + performance.now() }); }, true); });
  await q(b, (sel) => {
    window.__pk = [];
    const look = () => [...document.querySelectorAll(sel)].map((e, i) => (e.classList.contains('peek-aim') ? `aim${i}` : e.classList.contains('peek') ? `sel${i}` : e.querySelector('.peek-ghost') || e.classList.contains('peek-ghost') || e.closest('.peek-ghost') ? `gh${i}` : '')).filter(Boolean).join();
    let was = look();
    new MutationObserver(() => { const now = look(); if (now !== was) { was = now; window.__pk.push({ v: now, t: performance.timeOrigin + performance.now() }); } }).observe(document.getElementById('board'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  }, P.cell);
  const mark = async (kind, i, go) => {
    const n = await q(b, () => window.__pk.length), e0 = await q(a, () => window.__ev.length);
    await go();
    const want = `${kind}${at(i)}`, got = await waitFor(b, ([n, want]) => window.__pk.slice(n).some((x) => x.v.includes(want)), [n, want], 4000);
    const t0 = (await q(a, (e0) => window.__ev.slice(e0), e0))[0]?.t, t1 = got ? (await q(b, (n) => window.__pk.slice(n), n)).find((x) => x.v.includes(want)).t : null;
    L.push({ kind, i, ms: got && t0 ? Math.round(t1 - t0) : null });
  };
  const loc = (i) => a.locator(P.cell).nth(i);
  const dead = () => L.length >= 3 && L.slice(-3).every((x) => x.ms === null); // 3回続けて出なければ、そこでやめる
  for (let round = 0; round < (P.hover.length ? 3 : 5) && !dead(); round++) {
    for (const i of P.tap) { if (dead()) break; await mark(P.two ? 'gh' : 'sel', i, () => loc(i).click()); await sleep(250); }
    if (round === 0) await shot(b, `mayoi-${id}-guest`);
    for (const [f, t] of P.hover) {
      if (round > 1 || dead()) break;
      await mark('sel', f, () => loc(f).click());
      await sleep(250);
      await mark('aim', t, () => loc(t).hover());
      if (!round && t === P.hover[0][1]) await shot(b, `mayoi-${id}-aim-guest`);
      await sleep(250);
    }
  }
  // やめる: 選んだ駒をもう一度押す（2回押して置くのゲームは、ここでは2回目を押して置く）と、印が消える
  const last = P.two ? P.tap.at(-1) : P.tap[0];
  if (!P.two) { await mark('sel', last, () => loc(last).click()); await sleep(300); }
  const n = await q(b, () => window.__pk.length), t0 = Date.now();
  await loc(last).click();
  if (!P.two) await a.mouse.move(5, 5);
  const gone = await waitFor(b, (n) => window.__pk.length > n && !window.__pk.at(-1).v, n, 4000);
  off.push(Date.now() - t0);
  const ms = L.map((x) => x.ms).filter((x) => x !== null).sort((x, y) => x - y), mid = ms[ms.length >> 1];
  console.log(`      （測った数字）${id}: ${L.length}回・真ん中 ${mid}ms・いちばん早い ${ms[0]}ms・いちばん遅い ${ms.at(-1)}ms・出なかった ${L.filter((x) => x.ms === null).length}回`);
  ok(`1 ${L.length}回とも、相手の画面の同じ所に印が出る`, L.length >= 20 && L.every((x) => x.ms !== null), L);
  ok('2 出るまでの真ん中は1秒以下、いちばん遅くても2秒', mid <= 1000 && ms.at(-1) <= 2000, ms);
  ok('3 やめる（置く）と、印が消える', gone, await q(b, () => window.__pk.slice(-3)));
  return { n: L.length, mid, min: ms[0], max: ms.at(-1), ms, off };
}

/* 多数決の陣地の薄い石（2回押して置くの1回目と、相手のそれ）: 枠は石の置き場だけに付き、下の数の字には重ならない */
async function tallyFrame(ctx) {
  const { ok, sleep, shot } = ctx;
  await from(ctx);
  const a = await seatPage(ctx, 0), b = await seatPage(ctx, 1);
  await ctx.menu(a, '見やすさ'); await a.click('.pv-twoTap ~ .view-seg button:has-text("使う")'); await a.keyboard.press('Escape'); await sleep(500);
  await a.locator('#board .tsu-zone').nth(0).click();
  const look = (cls) => [...document.querySelectorAll(`#board .${cls}`)].map((e) => ({ c: e.className, t: e.textContent, line: getComputedStyle(e).outlineStyle }));
  await waitFor(b, () => !!document.querySelector('#board .peek-ghost'), null, 4000);
  const mine = await q(a, look, 'tap-ghost'), its = await q(b, look, 'peek-ghost');
  await shot(a, 'tally-mine'); await shot(b, 'tally-peek');
  for (const [name, L] of [['自分の1回目', mine], ['相手の1回目', its]]) ok(`${name}: 薄い石の置き場に枠が付き、下の数の字には付かない`, L.some((x) => x.c.includes('tsu-slot') && x.line !== 'none') && L.some((x) => x.c.includes('tsu-tally') && x.t === '1') && L.every((x) => x.c.includes('tsu-slot') || x.line === 'none'), L);
  return { mine, its };
}

/* ---------- シーソーにのせる（3回戦） ---------- */
async function seesawThree(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = [];
  await from(ctx);
  const view = () => ({ game: window.__s.game, phase: window.__s.phase, head: document.querySelector('.ss-head')?.textContent ?? '', wt: document.querySelectorAll('.ss-wt:not(.ghost)').length, top: document.getElementById('status')?.innerText.replace(/\s+/g, ' ') ?? '', tags: [...document.querySelectorAll('.cc-opp .pt-extra')].map((e) => e.textContent), turn: window.__s.turn });
  for (let k = 0; k < 3; k++) {
    for (const p of pages) await watch(p, view);
    // 番の人が、自分の画面で右の外側から順に置いて落とす（1回目で選び、2回目で置く）
    for (let n = 0; n < 8 && (await q(pages[0], () => window.__s.phase)) === 'play'; n++) {
      const p = await seatPage(ctx, await q(pages[0], () => window.__s.turn)), step = await q(p, () => window.__s.step);
      const label = `右の${5 - n}番目`;
      for (const t of [0, 1]) { await p.locator(`.ss-hit[aria-label="${label}"]`).click({ timeout: 4000 }); if (!t) await sleep(200); }
      await Promise.all(pages.map((x) => waitFor(x, (v) => window.__s.step > v, step, 6000)));
      await sleep(700);
    }
    const fell = await all(ctx, () => ({ p: window.__s.last?.p, fell: window.__s.last?.fell, falls: window.__s.falls }));
    ok(`${k + 1}回戦: 両方の画面で、同じ人が落とした`, same(fell) && fell[0].fell === true, fell);
    if (k === 0) await shot(pages[1], 'seesaw-fell-guest');
    if (k === 2) break;
    const next = await Promise.all(pages.map((p) => waitFor(p, (g) => window.__s.game === g, k + 1, 8000)));
    await sleep(900);
    if (k === 0) await shot(pages[1], 'seesaw-next-guest');
    const L = await Promise.all(pages.map(watched));
    for (const [i, W] of L.entries()) {
      const a = W.find((x) => x.v.phase === 'gap'), b = W.find((x) => x.v.game === k + 1), e = W.at(-1).v, ms = a && b ? Math.round(b.t - a.t) : null;
      ok(`${k + 1}回戦 ${who(i)}: 落ちると「まもなく${k + 2}回戦…」、約3秒で重りの無い板に替わる`, next[i] && a?.v.head.includes(`💥 落ちた！ まもなく${k + 2}回戦…`) && ms > 2300 && ms < 4500 && b.v.wt === 0 && e.wt === 0, { a: a?.v, b: b?.v, ms });
      ok(`${k + 1}回戦 ${who(i)}: 「${k + 2}回戦」と落とした回数が出て、落とした人から始まる`, e.head.includes(`${k + 2}回戦・`) && e.top.includes(k ? '最終戦' : '2回戦 / 3') && e.turn === fell[0].p && e.tags.every((t, p) => t === (fell[0].falls[p] ? `💥×${fell[0].falls[p]}` : '')), { e, falls: fell[0].falls });
      out.push({ k: k + 1, who: who(i), ms, head: e.head });
    }
  }
  const stamped = await waitStamp(pages);
  await sleep(1000);
  await shot(pages[1], 'seesaw-end-guest');
  const fin = await all(ctx, () => ({ res: window.__G.result(window.__s), st: JSON.stringify(window.__s), stamp: window.__stamp, text: document.getElementById('status').innerText.replace(/\s+/g, ' ').slice(0, 160) }));
  ok('3回戦のあと、両方の画面で同じ決着になり判子が出る', stamped.every(Boolean) && same(fin.map((f) => f.st)) && !!fin[0].res && fin[0].res.falls.reduce((a, b) => a + b) === 3, fin);
  return { out, res: fin[0].res, stamps: fin.map((f) => f.stamp) };
}

/* ---------- 詳細設定を変えて、2台で最後まで ---------- */
// 人の2人が自分の画面から打ち（act が null を返した人は、ゲームの CPU と同じ考え方の手）、決着したら auto-two.mjs と同じ4つを見る。
// patch = 始める前に全員の画面で流す仕掛け（局面を短くする など）・see = 変わったときだけ書き留める画面の中身（window.__w）・play = p の画面で1回ぶん打つ（打ったら true）
const log = (p, fn) => q(p, (src) => {
  const f = eval(`(${src})`), id = (window.__wid = (window.__wid ?? 0) + 1);
  window.__w = [];
  let was = null;
  const go = () => { if (window.__wid !== id) return; const v = f(), j = JSON.stringify(v); if (v && j !== was) { was = j; window.__w.push({ t: performance.now(), v }); } requestAnimationFrame(go); };
  requestAnimationFrame(go);
}, String(fn));
async function full(ctx, { patch = null, see = null, play = null, mid = null } = {}) {
  const { pages, guests, ok, sleep, shot, timeLeft, overTime, game } = ctx;
  for (const p of pages) {
    await grabState(p, game);
    await armStamp(p);
    await q(p, () => {
      const G = window.__G, ap = G.apply;
      Object.assign(window, { __rules: Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), __sent: 0, __applied: new Set() });
      G.apply = function (s, m) { const t = ap.apply(this, arguments); if (t && Number.isInteger(m?.p) && m.p >= 0) window.__applied.add(m.p); return t; };
      const r0 = G.render; // 自分の画面から送った手を数える
      G.render = function (root, s, o) { const send = o?.onMove; return r0.call(this, root, s, root?.isConnected && send && !/^\(\) => \{\s*\}$/.test(String(send)) ? { ...o, onMove: (m) => { window.__sent++; return send(m); } } : o); };
    });
    if (patch) await q(p, patch);
    if (see) await log(p, see);
  }
  await ctx.readyAll();
  await ctx.host.click('#dock button:has-text("始める"):not([disabled])');
  ok('前提: 2台とも始まる', (await Promise.all(pages.map((p) => waitFor(p, () => !!window.__s && !!window.__o, null, 20000)))).every(Boolean));
  await sleep(2600);
  const seats = await all(ctx, () => window.__o.me), t0 = Date.now(), over = () => all(ctx, () => !!window.__G.result(window.__s));
  const aside = mid?.(seats) ?? null; // 途中を撮る・見る係（並べて流す）
  while (!(await over()).every(Boolean) && timeLeft() > 5000) {
    for (const [i, p] of pages.entries()) {
      if (play && (await play(p, i, seats[i]))) continue;
      await q(p, () => { const s = window.__s, o = window.__o, G = window.__G; if (!s || !o?.canMove || G.result(s)) return; const m = G.cpu(s, o.me, { ...window.__rules, ...(s.rules ?? {}) }); if (m !== null && m !== undefined) o.onMove(m); });
    }
    await sleep(200);
  }
  const secs = Math.round((Date.now() - t0) / 1000);
  await aside;
  if (!(await over()).every(Boolean)) { overTime(`決着まで（${secs}秒）`); return null; }
  const stamped = await waitStamp(pages);
  await sleep(1200);
  await shot(guests[0], `${game}-end-guest`);
  const fin = await all(ctx, () => ({ res: window.__G.result(window.__s), st: JSON.stringify(window.__s), sent: window.__sent, applied: [...window.__applied], stamp: window.__stamp }));
  console.log(`      （書き留め）${secs}秒・席 ${JSON.stringify(seats)}・送った手 ${fin.map((f) => f.sent).join('/')}・判子 ${fin.map((f) => f.stamp).join('/')}・結果 ${JSON.stringify(fin[0].res).slice(0, 160)}`);
  ok('1 両方の画面で決着し、判子が出る', fin.every((f) => f.res) && stamped.every(Boolean), fin.map((f) => ({ res: f.res, stamp: f.stamp })));
  ok('2 両方の画面の局面がそろう', same(fin.map((f) => f.st)), fin.map((f) => f.st.slice(0, 400)));
  ok('3 人の2人とも、自分の画面から手を送った', fin.every((f) => f.sent > 0), fin.map((f) => f.sent));
  ok('4 どちらの画面の局面にも、相手の画面から送った手が入った', fin.every((f, i) => f.applied.includes(seats[1 - i])), fin.map((f) => f.applied));
  return { secs, seats, s: JSON.parse(fin[0].st), res: fin[0].res, seen: see ? await Promise.all(pages.map(watched)) : null };
}
// 盤の絵（canvas）に描いた字を、描いた時刻つきで覚える（DOM には出ないため）
const inkOn = (ctx) => all(ctx, () => { if (window.__ink) return; window.__ink = {}; const P = CanvasRenderingContext2D.prototype, f = P.fillText; P.fillText = function (t) { window.__ink[t] = performance.now(); return f.apply(this, arguments); }; });
// 決着した画面の盤に、ほかの人を待つ字が残っていない（前は、全員が終わっても「ほかの人を待っています」のままだった）
async function endInk(ctx, label, word) {
  await ctx.sleep(400);
  const now = await all(ctx, () => Object.entries(window.__ink).filter(([, t]) => performance.now() - t < 300).map(([t]) => t));
  ctx.ok(label, now.some((L) => L.some((t) => t.includes(word))) && now.every((L) => L.length && !L.some((t) => t.includes('待っています'))), now);
}

/* 兵の振り分けの持ち越し: 1回目は全員が20人ずつ（どの戦場も並ぶ）→ 全部が2回目へ。2回目は1人ずつ別の戦場へ60人 → 5つ目だけ並んで3回目へ */
const HEI = (r, p) => (r === 0 ? [20, 20, 20, 20, 20] : [0, 1, 2, 3, 4].map((f) => (f === (r === 1 ? p : p === 0 ? 4 : p) ? 60 : 10)));
async function heitaiCarry(ctx) {
  const { ok, shot, pages } = ctx;
  await q(ctx.host, async (src) => { const G = (await import(new URL('js/games/index.js', location.href).href)).GAMES.heitai, f = eval(`(${src})`); G.cpu = (s, p) => (s.phase === 'open' && s.picks[p] === null ? { t: 'pick', r: s.r, a: f(s.r, p) } : null); }, String(HEI));
  const see = () => { const s = window.__s; if (!s) return null; return { r: s.r, ph: s.phase, vals: [...document.querySelectorAll('.ht-fields .ht-val')].map((e) => e.textContent), note: document.querySelector('.ht-carry-note')?.textContent ?? null, heads: [...document.querySelectorAll('.ht-table.big .ht-tv')].map((e) => e.textContent) }; };
  const done = [new Set(), new Set()];
  const play = async (p, i, me) => {
    const r0 = await q(p, () => (window.__s.phase === 'open' && window.__o.canMove ? window.__s.r : -1));
    if (r0 < 0 || done[i].has(r0)) return true;
    done[i].add(r0);
    if (r0 === 1 && i === 1) await shot(p, 'heitai-round2-guest');
    if (r0 === 0) { await p.click('#board button:has-text("20人ずつ")'); await p.click('#board .kb-go'); } else {
      for (const [f, v] of HEI(r0, me).entries()) for (let k = 0; k < v / 10; k++) await p.locator('.ht-row').nth(f).locator('.ht-step', { hasText: '+10' }).click();
      await p.click('#board .kb-go');
    }
    return true;
  };
  const mid = () => waitFor(pages[1], () => window.__s.r === 1 && window.__s.phase === 'shown' && !!document.querySelector('.ht-carry-note'), null, 60000).then(async () => { await ctx.sleep(1800); await shot(pages[1], 'heitai-carry-guest'); });
  const v = await full(ctx, { see, play, mid });
  if (!v) return null;
  const L = v.s.log, base = L.map((x) => x.values.map((n, f) => n - (x.bonus?.[f] ?? 0))); // 戦場ごとの、その回だけの点
  const pts = Array(4).fill(0), want = [];
  let carry = Array(5).fill(0);
  for (let k = 0; k < 3; k++) { // 持ち越しを、配り方から数え直す
    const val = base[k].map((n, f) => n + carry[f]), plan = [0, 1, 2, 3].map((p) => HEI(k, p)), next = Array(5).fill(0);
    val.forEach((n, f) => { const top = Math.max(...plan.map((a) => a[f])), w = plan.map((a, p) => (a[f] === top ? p : -1)).filter((p) => p >= 0); if (w.length === 1) pts[w[0]] += n; else next[f] = n; });
    want.push({ val, carry });
    carry = next;
  }
  ok('5 全部並んだ回の点は次の回へ乗り、取った人の点に入る', JSON.stringify(v.s.scores) === JSON.stringify(pts) && want[1].carry.every((n) => n > 0), { got: v.s.scores, want: pts, base });
  v.seen.forEach((W, i) => {
    const at = (r) => W.find((x) => x.v.r === r && x.v.ph === 'open' && x.v.vals.length === 5)?.v.vals;
    for (const r of [1, 2]) ok(`6 ${who(i)}: ${r + 1}回目の戦場に、持ち越しの「+点」と合わせた点が出る`, !!at(r) && at(r).every((t, f) => t === '★'.repeat(base[r][f]) + (want[r].carry[f] ? `+${want[r].carry[f]}` : '') + `${want[r].val[f]}点`), { got: at(r), want: want[r] });
    const note = W.filter((x) => x.v.r === 0 && x.v.ph === 'shown').at(-1)?.v.note;
    ok(`7 ${who(i)}: 1回目の結果に「次の回へ持ち越し」と5つの戦場`, /^次の回へ持ち越し: /.test(note ?? '') && note.split('・').length === 5, note);
  });
  return { scores: v.s.scores, secs: v.secs };
}

/* ためてビームの「ためを隠す」: 2回ためてから、3回目にホストとゲストが CPU を1人ずつ撃ち、4回目にホストがゲストを撃って決着（CPU はためるだけ） */
async function tameHide(ctx) {
  const { ok, shot, sleep, pages } = ctx;
  await q(ctx.host, async () => { const G = (await import(new URL('js/games/index.js', location.href).href)).GAMES.tamebeam; G.cpu = (s, p) => (s.life[p] > 0 && s.picks[p] === null ? { t: 'act', r: s.round, a: 'charge' } : null); });
  const see = () => {
    const s = window.__s, o = window.__o;
    if (!s) return null;
    return {
      round: s.round, me: o.me, end: !!window.__G.result(s), ch: s.charge, // ためは「ため 2」「ため ？」の字だけを取り出す
      st: Object.fromEntries([...document.querySelectorAll('.tb-player')].map((e) => [e.dataset.p, e.querySelector('.tb-stat').textContent.match(/^ため (\S+)/)?.[1] ?? null])),
      aim: /だれに撃つ/.test(document.querySelector('.tb-pick .cc-hand-head')?.textContent ?? '') ? [...document.querySelectorAll('.tb-choice')].filter((x) => x.textContent !== 'やめる').map((x) => x.querySelector('small')?.textContent ?? '') : null,
    };
  };
  const done = [0, 0];
  const play = async (p, i) => {
    const s = await q(p, () => ({ can: window.__o.canMove, round: window.__s.round }));
    if (!s.can || done[i] === s.round) return true;
    done[i] = s.round;
    if (s.round <= 2 || (s.round === 4 && i === 1)) { await p.locator('.tb-choice', { hasText: '🔋' }).click(); return true; }
    await p.locator('.tb-choice', { hasText: '⚡' }).click();
    if (s.round === 3) { // 相手が3人いるので、撃つ相手を選ぶ札が出る
      await sleep(150);
      if (i === 1) await shot(p, 'tame-pick-guest');
      const cpu = p.locator('.tb-choice').filter({ hasNotText: /ホスト|ゲスト|やめる/ });
      await (i ? cpu.last() : cpu.first()).click();
    }
    return true;
  };
  const v = await full(ctx, { see, play });
  if (!v) return null;
  ok('5 前提: 4回目で決着し、ホストが勝つ', v.s.round === 5 && v.res.winner === v.seats[0], { round: v.s.round, res: v.res });
  v.seen.forEach((W, i) => {
    const on = W.filter((x) => !x.v.end && Object.keys(x.v.st).length === 4), others = on.flatMap((x) => Object.entries(x.v.st).filter(([p]) => Number(p) !== x.v.me).map(([p, t]) => ({ t, c: x.v.ch[p] }))), aim = W.map((x) => x.v.aim).filter(Boolean);
    ok(`6 ${who(i)}: 対局の間、ほかの人のためは「？」（たまっているときも）`, others.length > 6 && others.every((x) => x.t === '？') && others.some((x) => x.c >= 2), others.filter((x) => x.t !== '？').slice(0, 4));
    ok(`7 ${who(i)}: 自分のためは数で見える`, on.every((x) => x.v.st[x.v.me] === String(x.v.ch[x.v.me])) && on.some((x) => x.v.ch[x.v.me] === 2), on.map((x) => [x.v.st[x.v.me], x.v.ch[x.v.me]]).slice(0, 6));
    ok(`8 ${who(i)}: 撃つ相手を選ぶ3つの札も「ため ？」`, aim.some((L) => L.length === 3) && aim.flat().every((t) => t === 'ため ？'), aim);
    ok(`9 ${who(i)}: 決着したあとは全員の数が見える`, Object.entries(W.at(-1).v.st).every(([p, t]) => t === String(W.at(-1).v.ch[p])), W.at(-1).v);
  });
  return { charge: v.s.charge, secs: v.secs };
}

/* 次の回へ替わってすぐ押した手: 全員がためるだけを続け（だれもやられない）、人の2人は自分の画面が次の回になりしだい押す */
async function nextPress(ctx) {
  const { ok, sleep, host, guests, pages } = ctx, g = guests[0], ROUNDS = 12;
  // ほかの3人の手が先にそろい、ゲストの手はまだ無い一覧が必ず届くようにする（遅れは、自分の手を画面に足しておく1.5秒より短く）
  await g.routeWebSocket(/mqtt/, (ws) => { const srv = ws.connectToServer(); ws.onMessage((m) => setTimeout(() => { try { srv.send(m); } catch { /* 閉じた */ } }, 900)); });
  await g.reload();
  await g.waitForSelector('#dock button:has-text("準備OK")', { timeout: 20000 });
  await sleep(1500);
  for (const p of pages) await grabState(p, ctx.game);
  await q(host, () => { window.__G.cpu = (s, p) => (s.life[p] > 0 && s.picks[p] === null ? { t: 'act', r: s.round, a: 'charge' } : null); window.__G.cpuDelay = () => 150; });
  await ctx.readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  ok('前提: 始まる', (await Promise.all(pages.map((p) => waitFor(p, () => !!window.__o?.canMove, null, 20000)))).every(Boolean));
  await sleep(2600);
  const bad = [], n = [0, 0], at = []; // at[回] = ゲストが押した時刻
  await q(host, () => { window.__at = {}; const go = () => { window.__at[window.__s.round] ??= Date.now(); requestAnimationFrame(go); }; go(); });
  const go = async (p, i) => {
    for (let last = 0; last < ROUNDS;) {
      if (!(await waitFor(p, (last) => window.__o.canMove && window.__s.round > last, last, 8000))) { bad.push({ だれ: who(i), 回: last, 止まった: true }); return; }
      const r = await q(p, () => window.__s.round);
      if (i) at[r] ??= Date.now();
      await p.locator('.tb-choice', { hasText: '🔋' }).click({ timeout: 4000 }).catch(() => {});
      n[i] += 1;
      if (await waitFor(p, (r) => window.__s.round > r, r, 4500)) { last = r; continue; }
      bad.push({ だれ: who(i), 回: r, 自分の手: await q(p, () => window.__s.picks[window.__o.me]?.a ?? null) }); // 捨てられた。もう一度押して先へ進む
      if (bad.length > 3) return;
    }
  };
  await Promise.all(pages.map(go));
  const began = await q(host, () => window.__at), ahead = at.filter((t, r) => t < began[r]).length; // 部屋を作った人の画面がその回になる前に押した数
  const early = await q(g, async () => /function withMine\(/.test(await (await fetch('js/main.js')).text())); // 自分の手を画面にだけ足す作りのときは、先に進んだ画面から押した回があること
  console.log(`      （書き留め）押した数 ${n.join('・')}・ゲストが先に進んだ画面から押した数 ${ahead}・捨てられた ${bad.length}`);
  ok('1 押した手が、どの回も1回で入る', bad.length === 0 && n.every((x) => x >= ROUNDS), bad);
  if (early) ok('前提: ゲストの画面が先に次の回へ進んでから押した回がある', ahead >= 3, ahead);
  return { n, ahead };
}

/* チキンレースの「落ちたらマイナス」: 1回目はゲストが押さずに落ちる */
async function chickenMinus(ctx) {
  const { ok, shot, pages } = ctx;
  const see = () => { const s = window.__s, o = window.__o; if (!s) return null; const me = [...document.querySelectorAll('#board .cc-opp')].find((c) => c.classList.contains('me')); return { q: s.q, ph: s.phase, sc: s.scores, me: o.me, mine: me?.querySelector('.pt-score')?.textContent.replace(/\s+/g, '') ?? null, extra: [...document.querySelectorAll('#board .cc-opp .pt-extra')].map((e) => e.textContent), log: document.querySelector('#board .cc-log')?.textContent ?? '', tags: [...document.querySelectorAll('.ck-tag')].map((e) => e.textContent) }; };
  const play = async (p, i) => { // ホストはいつも、ゲストは2回目から、ゲームの CPU と同じ時刻に本物のボタンを押す
    await q(p, (skip) => { const s = window.__s, o = window.__o; if (s.phase !== 'open' || !o.canMove || (skip && s.q === 0)) return; if (window.__G.cpu(s, o.me, window.__rules)) document.querySelector('.ck-brake:not([disabled])')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }, i === 1);
    return true;
  };
  const mid = () => waitFor(pages[1], () => window.__s.q === 0 && window.__s.phase === 'shown', null, 40000).then(async () => { await ctx.sleep(900); await shot(pages[1], 'chicken-fell-guest'); await shot(pages[0], 'chicken-fell-host'); });
  const v = await full(ctx, { see, play, mid });
  if (!v) return null;
  const g = v.seats[1], first = v.s.log[0];
  ok('5 落ちた回は −2点、ほかの回の点と足した合計が両方の画面の札に出る', first.res[g].fell && first.pts[g] === -2 && v.s.log.every((x) => x.res.every((e, p) => (e.fell ? x.pts[p] === -2 : x.pts[p] >= 0))) && v.s.scores.every((n, p) => n === v.s.log.reduce((a, x) => a + x.pts[p], 0)), v.s.log.map((x) => x.pts));
  v.seen.forEach((W, i) => {
    const sh = W.filter((x) => x.v.q === 0 && x.v.ph === 'shown').at(-1).v, end = W.filter((x) => x.v.ph === 'end').at(-1)?.v;
    ok(`6 ${who(i)}: 1回目の結果に「落ちた -2」と 💥 落ちた`, sh.extra.some((t) => /落ちた\s*[-−]2/.test(t)) && sh.tags.some((t) => t.includes('落ちた')), sh);
    if (i === 1) ok('7 落ちた人の画面: 札の点が −2、一言に「-2点」', /^[-−]2点?$/.test(W.filter((x) => x.v.ph === 'shown' && x.v.q === 0).at(-1).v.mine ?? '') && /落ちてしまった….*[-−]2点/.test(sh.log), sh);
    ok(`8 ${who(i)}: 最後の合計が札と同じ`, end?.mine?.replace('−', '-').replace('点', '') === String(v.s.scores[v.seats[i]]), { end, sc: v.s.scores });
  });
  return { pts: v.s.log.map((x) => x.pts), scores: v.s.scores, secs: v.secs };
}

/* 記憶リレーの「2つずつ」: ホストは全部正しく、ゲストは4回目（9個）でまちがえる。CPU も4回目でまちがえて、そこで決着 */
async function kiokuTwo(ctx) {
  const { ok, shot, pages } = ctx;
  await q(ctx.host, async () => { const G = (await import(new URL('js/games/index.js', location.href).href)).GAMES.kioku, f = G.cpu; G.cpu = function (s, p) { const m = f.apply(this, arguments); if (!m) return m; const len = 3 + s.round * 2, keys = s.seq.slice(0, len); if (s.round >= 3) { keys.length = 4; keys[3] = (keys[3] + 1) % 4; } return { ...m, keys }; }; });
  const see = () => { const s = window.__s; if (!s) return null; return { r: s.round, ph: s.phase, lit: [...document.querySelectorAll('.km-btn')].findIndex((b) => b.classList.contains('lit')), top: document.getElementById('status').innerText.replace(/\s+/g, ' '), msg: document.querySelector('.km-msg')?.textContent ?? '', prog: document.querySelector('.km-prog')?.textContent ?? '' }; };
  const play = async (p, i) => {
    const s = await q(p, () => ({ ok: window.__o.canMove && window.__s.phase === 'input' && !!document.querySelector('.km-btn:not([disabled])'), r: window.__s.round, seq: window.__s.seq }));
    if (!s.ok) return true;
    const keys = s.seq.slice(0, 3 + s.r * 2);
    if (i === 1 && s.r === 3) { keys.length = 5; keys[4] = (keys[4] + 1) % 4; }
    for (const [n, k] of keys.entries()) { await p.locator(`.km-btn.c${k}`).click({ timeout: 2000 }).catch(() => {}); if (i === 1 && s.r === 2 && n === 3) await shot(p, 'kioku-7-guest'); }
    return true;
  };
  const v = await full(ctx, { see, play });
  if (!v) return null;
  ok('5 長さが 3・5・7・9 と増え、ホスト（9個）が1人残って勝つ', v.s.round === 3 && v.s.best[v.seats[0]] === 9 && v.s.best[v.seats[1]] === 7 && JSON.stringify(v.res.winners) === JSON.stringify([v.seats[0]]), { best: v.s.best, res: v.res });
  v.seen.forEach((W, i) => {
    for (let r = 0; r < 4; r++) {
      const show = W.filter((x) => x.v.r === r && x.v.ph === 'show'), lit = show.map((x) => x.v.lit).filter((k, j, a) => k !== a[j - 1]).filter((k) => k >= 0), len = 3 + r * 2;
      // 同じ色が続いても、間で1度消えるので分かれて数えられる
      ok(`6 ${who(i)}: ${r + 1}回目は「${len}個」と出て、${len}個がお手本の順に光る`, show[0]?.v.top.includes(`${r + 1}回目（${len}個）`) && JSON.stringify(lit) === JSON.stringify(v.s.seq.slice(0, len)), { lit, want: v.s.seq.slice(0, len), top: show[0]?.v.top });
    }
    ok(`7 ${who(i)}: 正解した回の結果に「次は2つ長くなります」`, W.filter((x) => x.v.ph === 'shown').every((x) => x.v.msg.includes('次は2つ長くなります')) && W.some((x) => x.v.ph === 'shown'), W.filter((x) => x.v.ph === 'shown').map((x) => x.v.msg));
  });
  return { best: v.s.best, secs: v.secs };
}

/* ミニゴルフの「くじで選ぶ」 */
const PARS = [2, 3, 3, 2, 3, 3, 3, 3, 4]; // コースごとのパー（golf.js の COURSES の並び）
async function golfRandom(ctx) {
  const { ok } = ctx;
  // くじの中身が、順番どおりのときのパー（2・3・3）と全部違う種にする
  const patch = () => { const G = window.__G, f = G.init; G.init = function (n, seed, o) { for (let k = 0; k < 2000; k++) { const s = f.call(this, n, (seed + k) >>> 0, o); if (s.order[0] === 8 && [0, 3].includes(s.order[1]) && s.order[2] > 2) return s; } return f.call(this, n, seed, o); }; };
  const see = () => { const s = window.__s; if (!s) return null; return { par: [...document.querySelectorAll('.gf-par td')].map((e) => e.textContent).join(), line: [...document.querySelectorAll('#board p, #board .cc-log, #board .gf-line')].map((e) => e.textContent).find((t) => /ホール/.test(t)) ?? '', h: s.pl[window.__o.me].h }; };
  const v = await full(ctx, { patch, see, mid: () => ctx.shot(ctx.guests[0], 'golf-start-guest') });
  if (!v) return null;
  const want = v.s.order.map((c) => PARS[c]), row = [...want, want.reduce((a, b) => a + b)].join();
  v.seen.forEach((W, i) => ok(`5 ${who(i)}: 表のパーの行が、くじで出た3つのコースのパー（${want.join('・')}）`, W.filter((x) => x.v.par).length > 0 && W.filter((x) => x.v.par).every((x) => x.v.par === row), { row, got: W.map((x) => x.v.par).filter((t, k, a) => a.indexOf(t) === k), order: v.s.order }));
  return { order: v.s.order, row, scores: v.res, lines: v.seen[1].map((x) => x.v.line).filter((t, k, a) => t && a.indexOf(t) === k).slice(0, 8), secs: v.secs };
}

/* ボウリング・ミニゴルフ・2色爆弾サバイバル: 決着したあとの盤の字 */
async function endLine(ctx) {
  const { pages } = ctx;
  await inkOn(ctx);
  if (!(await full(ctx))) return null;
  await endInk(ctx, '5 ボウリング: 決着したあと、盤の上の字は「おしまい！」だけ', 'おしまい！');
  await change(ctx, 'golf', ['holes=3']);
  if (!(await full(ctx))) return null;
  await endInk(ctx, '6 ミニゴルフ: 決着したあと、盤の上の字は「おしまい！」だけ', 'おしまい！');
  await change(ctx, 'bombs');
  // ゲストが続けて爆発させて脱落し、ホストが残る
  const v = await full(ctx, { play: async (p, i) => { if (i === 1) await q(p, () => { const s = window.__s, o = window.__o; if (o.canMove && s.phase === 'play') o.onMove({ t: 'boom', n: s.boom[o.me] + 1 }); }); else await q(p, () => { const s = window.__s, o = window.__o; if (o.canMove && s.phase === 'play' && !s.sent[o.me]) o.onMove({ t: 'send', n: 1, k: 5 }); }); return true; } });
  if (!v) return null;
  await endInk(ctx, '7 爆弾: 決着したあと、脱落した人の盤の字は「脱落…」と「おしまい！」', '脱落…');
  await ctx.shot(pages[1], 'bombs-out-guest');
  return v.res;
}

/* かぶったら0点の「前と同じ数字は出せない」 */
async function kaburiNorepeat(ctx) {
  const { ok, shot, pages } = ctx;
  const see = () => { const s = window.__s, o = window.__o; if (!s) return null; return { r: s.r, ph: s.phase, mine: s.picks[o.me], nums: [...document.querySelectorAll('.kb-num')].map((b) => `${b.textContent.trim()}${b.disabled ? 'x' : ''}`) }; };
  const done = [-1, -1];
  // 本物のボタンで選ぶ。2回目からは、まず前と同じ数字を押してみる（選べないはず）
  const play = async (p, i) => {
    const s = await q(p, () => ({ ok: window.__o.canMove && window.__s.phase === 'open', r: window.__s.r, prev: window.__s.log[window.__s.r - 1]?.picks[window.__o.me] ?? null }));
    if (!s.ok || done[i] === s.r) return true;
    done[i] = s.r;
    await ctx.sleep(400);
    if (i === 1 && s.r === 1) await shot(p, 'kaburi-ban-guest');
    if (s.prev !== null) await q(p, (v) => document.querySelector(`.kb-num[data-v="${v}"]`).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), s.prev);
    const sel = await q(p, () => !!document.querySelector('.kb-num.sel'));
    if (s.prev !== null) ok(`6 ${who(i)}: ${s.r + 1}回目: 前の数字（${s.prev}）を押しても選ばれない`, !sel);
    const v = [1, 2, 3, 4, 5].filter((n) => n !== s.prev)[(i + s.r) % 4];
    await p.locator(`.kb-num[data-v="${v}"]`).click();
    await p.click('#board .kb-go');
    return true;
  };
  const v = await full(ctx, { see, play });
  if (!v) return null;
  v.seen.forEach((W, i) => {
    for (let k = 0; k < 5; k++) {
      const at = W.find((x) => x.v.r === k && x.v.ph === 'open' && x.v.mine === null && x.v.nums.length)?.v.nums, prev = k ? v.s.log[k - 1].picks[v.seats[i]] : null;
      ok(`5 ${who(i)}: ${k + 1}回目の数字は${k ? `、前に出した ${prev} だけ 🚫 で押せない` : '全部押せる'}`, !!at && at.every((t, n) => t === (n + 1 === prev ? `🚫${prev}x` : String(n + 1))), { at, prev });
    }
  });
  ok('7 だれも（CPU も）前の回と同じ数字を出していない', v.s.log.every((x, k) => !k || x.picks.every((n, p) => n === null || n !== v.s.log[k - 1].picks[p])), v.s.log.map((x) => x.picks));
  return { picks: v.s.log.map((x) => x.picks), secs: v.secs };
}

/* フラッシュ暗算の「おに」（3問に縮める） */
async function anzanOni(ctx) {
  const { ok, shot, pages } = ctx;
  const patch = () => { const G = window.__G, f = G.init; G.init = function () { const s = f.apply(this, arguments); s.qs = s.qs.slice(0, 3); return s; }; };
  const see = () => { const s = window.__s, b = document.querySelector('.az-big'); if (!s) return null; return { q: s.q, ph: s.phase, t: b?.textContent ?? '', ask: !!b?.classList.contains('ask') || !!document.querySelector('.az-key:not([disabled])'), nums: document.querySelector('.az-nums')?.textContent ?? null }; };
  const done = [-1, -1];
  // 本物の数字のボタンで答える（ゲストは2問目だけまちがえる）
  const play = async (p, i) => {
    const s = await q(p, () => ({ ok: window.__o.canMove && window.__s.phase === 'open' && !!document.querySelector('.az-key:not([disabled])'), q: window.__s.q, sum: window.__s.q >= 0 ? window.__s.qs[window.__s.q].reduce((a, b) => a + b, 0) : 0 }));
    if (!s.ok || done[i] === s.q) return true;
    done[i] = s.q;
    for (const c of String(s.sum + (i === 1 && s.q === 1 ? 1 : 0))) await p.locator('.az-key', { hasText: new RegExp(`^${c}$`) }).first().click();
    if (i === 1 && s.q === 0) await shot(p, 'anzan-typed-guest');
    await p.click('.az-key.ok');
    return true;
  };
  const v = await full(ctx, { patch, see, play });
  if (!v) return null;
  v.seen.forEach((W, i) => {
    for (let k = 0; k < 3; k++) {
      const L = W.filter((x) => x.v.q === k && x.v.ph === 'open'), at = L.findIndex((x) => x.v.ask), F = (at < 0 ? L : L.slice(0, at)).filter((x) => x.v.t.trim() && x.v.t !== '？'), gap = F.slice(1).map((x, j) => x.t - F[j].t);
      ok(`5 ${who(i)}: ${k + 1}問目に1桁の数字が15個、答えの並びどおりに出る`, F.map((x) => x.v.t).join() === v.s.qs[k].join() && v.s.qs[k].length === 15 && v.s.qs[k].every((n) => n >= 1 && n <= 9), { got: F.map((x) => x.v.t), want: v.s.qs[k] });
      // 数字の間は0.1秒だけ空く（同じ数字が続いても分かれて見える）。1コマずつの見回りなので、1つずつはゆるく・平均はきつく見る
      ok(`6 ${who(i)}: ${k + 1}問目の数字は約0.4秒ごと`, gap.every((g) => g > 250 && g < 560) && Math.abs((F.at(-1).t - F[0].t) / 14 - 400) < 25, gap.map(Math.round));
      ok(`7 ${who(i)}: ${k + 1}問目の答えに、15個の足し算と合計が出る`, W.find((x) => x.v.q === k && x.v.ph === 'shown')?.v.nums === `${v.s.qs[k].join(' + ')} = ${v.s.qs[k].reduce((a, b) => a + b)}`);
    }
  });
  const [h, g] = v.seats;
  ok('8 3問とも正しいホストは3点以上、1問まちがえたゲストは2点以上で、ホストより上にならない', v.s.scores[h] >= 3 && v.s.scores[g] >= 2 && v.s.scores[g] <= 4, v.s.scores);
  return { scores: v.s.scores, secs: v.secs };
}

/* 英単語クイズの「英単語を選ぶ」（4問に縮める） */
async function eitangoReverse(ctx) {
  const { ok, shot, pages } = ctx;
  const patch = () => { const G = window.__G, f = G.init; G.init = function () { const s = f.apply(this, arguments); s.qs = s.qs.slice(0, 4); s.opts = s.opts.slice(0, 4); return s; }; };
  const see = () => { const s = window.__s; if (!s) return null; return { q: s.q, ph: s.phase, word: document.querySelector('.et-word')?.textContent ?? null, opts: [...document.querySelectorAll('.kj-choice')].map((b) => b.textContent.replace(/^[○×] /, '').replace(/\s+$/, '')), mark: [...document.querySelectorAll('.kj-choice')].map((b) => b.textContent[0]).join(''), ans: document.querySelector('.kj-answer')?.textContent ?? null }; };
  const done = [-1, -1];
  const play = async (p, i) => { // ホストは全部正しく、ゲストは1問おきにまちがえる
    const s = await q(p, () => ({ ok: window.__o.canMove && window.__s.phase === 'open' && !!document.querySelector('.kj-choice:not([disabled])'), q: window.__s.q, s: window.__s.q >= 0 ? { opts: window.__s.opts[window.__s.q], right: window.__s.qs[window.__s.q][0][0] } : null }));
    if (!s.ok || done[i] === s.q) return true;
    done[i] = s.q;
    if (i === 1) { await ctx.sleep(300); if (s.q === 0) await shot(p, 'eitango-open-guest'); }
    const n = i === 1 && s.q % 2 ? s.s.opts.findIndex((t) => t !== s.s.right) : s.s.opts.indexOf(s.s.right);
    await p.locator('.kj-choice').nth(n).click();
    return true;
  };
  const mid = () => waitFor(pages[1], () => window.__s.q === 1 && window.__s.phase === 'shown', null, 60000).then(async () => { await ctx.sleep(700); await shot(pages[1], 'eitango-miss-guest'); });
  const v = await full(ctx, { patch, see, play, mid });
  if (!v) return null;
  v.seen.forEach((W, i) => {
    for (let k = 0; k < 4; k++) {
      const a = W.find((x) => x.v.q === k && x.v.ph === 'open' && x.v.opts.length)?.v, z = W.filter((x) => x.v.q === k && x.v.ph === 'shown').at(-1)?.v ?? W.filter((x) => x.v.q === k).at(-1)?.v, [words, mean] = v.s.qs[k];
      ok(`5 ${who(i)}: ${k + 1}問目は日本語「${mean}」と、英単語4つ（両方の画面で同じ並び）`, a?.word === mean && JSON.stringify(a.opts) === JSON.stringify(v.s.opts[k]) && a.opts.every((t) => /^[A-Za-z' -]+$/.test(t)) && new Set(a.opts).size === 4 && a.opts.includes(words[0]), { a, want: v.s.opts[k] });
      if (z?.ph === 'shown') ok(`6 ${who(i)}: ${k + 1}問目の結果に「答え: ${words[0]}」と、正しい札に ○`, z.ans?.includes(`答え: ${words[0]}`) && z.mark[v.s.opts[k].indexOf(words[0])] === '○', z);
    }
  });
  const [h, g] = v.seats;
  ok('7 全部正しいホストが勝ち、1問おきにまちがえたゲストは下', v.s.scores[h] > v.s.scores[g] && v.s.scores[g] >= 2 && v.res.winners.includes(h), v.s.scores);
  return { scores: v.s.scores, secs: v.secs };
}

/* 連続正解の「🔥4」: 点が2けたで札がいちばん狭いとき（答える前の場面）も、点の字に重ならない（party.js の scoreChips。早押しの20本が使う） */
async function fireGap(ctx) {
  const { ok, sleep, shot, pages } = ctx, solved = (k) => Array.from({ length: 10 }, (_, i) => (i >= 10 - k ? 500 : null)), [a, b] = [solved(4), solved(10)];
  await from(ctx, { scores: [12, 30], log: a.map((v, i) => ({ solved: [v, b[i]], said: [null, null], tries: [0, 0] })) });
  ok('前提: 1問目が出る', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s.phase === 'open' && document.querySelectorAll('.pt-fire').length === 2, null, 8000)))).every(Boolean));
  await sleep(600); // ふくらむ動きが済むまで
  const v = await all(ctx, () => [...document.querySelectorAll('#board .cc-opp')].map((c) => { const g = document.createRange(); g.selectNodeContents(c.querySelector('.pt-score')); const r = g.getBoundingClientRect(), f = c.querySelector('.pt-fire').getBoundingClientRect(), b = c.getBoundingClientRect(); return { t: c.querySelector('.pt-score').textContent + c.querySelector('.pt-fire').textContent, w: +b.width.toFixed(1), over: +(r.right - f.left).toFixed(1), left: +(r.left - b.left).toFixed(1) }; }));
  await shot(pages[1], 'fire-gap-guest');
  console.log(`      （測った数字。over = 点の字の右はし − 印の左はし px）${JSON.stringify(v)}`);
  ok('連続正解の印が点の字に重ならず、点の字も札からはみ出さない', v.flat().length === 4 && v.flat().every((x) => x.over <= 0 && x.left >= 3), v);
  return v;
}

/* あみだくじ陣取りの「隠し線2本・はずれ −3点」 */
async function amidaHide(ctx) {
  const { ok, shot, pages } = ctx;
  const see = () => { const s = window.__s; if (!s) return null; const xy = (e) => ['x1', 'y1', 'x2', 'y2'].map((k) => e.getAttribute(k)).join(); return { r: s.round, ph: s.phase, sc: s.scores, lines: [...document.querySelectorAll('.am-h:not(.mine)')].map((e) => xy(e)).sort(), mine: document.querySelectorAll('.am-h.mine').length, hid: document.querySelectorAll('.am-h.hid:not(.mine)').length, pt: [...document.querySelectorAll('.am-pt')].map((e) => e.textContent), minus: [...document.querySelectorAll('.am-pt.minus')].map((e) => e.textContent), top: document.getElementById('status').innerText.replace(/\s+/g, ' ') }; };
  const mid = async () => { await waitFor(pages[1], () => window.__s.phase === 'shown' || (window.__s.phase === 'hide' && document.querySelectorAll('.am-h.mine').length === 2), null, 60000); await shot(pages[1], 'amida-hide-guest'); await waitFor(pages[1], () => window.__s.phase === 'shown', null, 20000); await ctx.sleep(3500); await shot(pages[1], 'amida-shown-guest'); };
  const v = await full(ctx, { see, mid });
  if (!v) return null;
  v.seen.forEach((W, i) => {
    const hide = W.filter((x) => x.v.ph === 'hide'), rounds = [...new Set(W.map((x) => x.v.r))];
    ok(`5 ${who(i)}: 隠す間は自分の2本だけが見え、ほかの人の線は出ない`, Math.max(...hide.map((x) => x.v.mine)) === 2 && hide.every((x) => x.v.hid === 0) && hide.some((x) => x.v.top.includes('隠し線を2本')), hide.map((x) => [x.v.mine, x.v.hid]).slice(0, 8));
    ok(`6 ${who(i)}: 当たりの 0点 が −3点（赤い字）になっている`, W.filter((x) => x.v.pt.length).every((x) => x.v.minus.join() === '−3点' && !x.v.pt.includes('0点')), W[0].v.pt);
    ok(`7 ${who(i)}: 結果で隠し線が開く`, rounds.every((r) => W.some((x) => x.v.r === r && x.v.ph === 'shown' && x.v.hid > 0)), W.filter((x) => x.v.ph === 'shown').map((x) => x.v.hid));
  });
  const shown = v.seen.map((W) => [0, 1, 2].map((r) => W.filter((x) => x.v.r === r && x.v.ph === 'shown').at(-1)?.v.lines ?? null));
  ok('8 結果の線の並びが両方の画面で同じ', same(shown) && shown[0].every((L) => L?.length), shown.map((L) => L.map((x) => x?.length)));
  return { scores: v.s.scores, secs: v.secs };
}

/* 金魚すくいの「ポイ5枚・ぬし」: 始めの16匹にぬしが1匹いる種にし、ゲストがぬしをすくう */
async function kingyoNushi(ctx) {
  const { ok, shot, sleep, pages } = ctx, g = pages[1];
  const patch = async () => {
    const { fishOf, NF } = await import(new URL('js/games/kingyo.js', location.href).href), G = window.__G, f = G.init;
    G.init = function (n, seed, o) { for (let k = 0; k < 3000; k++) { const F = Array.from({ length: NF }, (_, i) => fishOf((seed + k) >>> 0, i, 0, true)), b = F.filter((x) => x.kind === 3); if (b.length === 1) return f.call(this, n, (seed + k) >>> 0, o); } return f.call(this, n, seed, o); };
  };
  const see = () => { const s = window.__s; if (!s) return null; return { ph: s.phase, sc: s.scores, ready: document.querySelector('.kj-sub')?.textContent ?? '', line: [...document.querySelectorAll('#board p, #board .cc-log, #board .kj-sub')].map((e) => e.textContent).find((t) => t.includes('🥅')) ?? null, chip: [...document.querySelectorAll('#board .cc-opp .pt-score')].map((e) => e.textContent.replace(/\s+/g, '')) }; };
  // ぬしが、ほかの金魚から離れて来る所へポイを入れ、0.2秒で持ち上げる（長く入れると破れる）
  let got = null;
  const mid = async () => {
    await waitFor(g, () => window.__s.phase === 'play', null, 15000);
    await sleep(600);
    await shot(pages[0], 'kingyo-play-host');
    await shot(g, 'kingyo-play-guest');
    for (let n = 0; n < 6 && !got; n++) {
      const b = await g.locator('.kg-canvas').boundingBox(), before = await q(g, () => window.__s.scores[window.__o.me]);
      const at = await q(g, async (ms) => {
        const { fishOf, posOf, NF } = await import(new URL('js/games/kingyo.js', location.href).href), { since } = await import(new URL('js/games/party.js', location.href).href);
        const s = window.__s, F = Array.from({ length: NF }, (_, i) => fishOf(s.seed, i, 0, true)), k = F.findIndex((f) => f.kind === 3);
        for (let i = 0; i < 700; i++) { const t = since(`kingyo:${s.seed}:play`), [x, y] = posOf(F[k], t + ms); if (F.every((f, j) => { const [a, c] = posOf(f, t + ms), l = Math.hypot(a - x, c - y); return j === k ? true : l > 0.1; })) return { x, y }; await new Promise((z) => setTimeout(z, 8)); }
        return null;
      }, 260);
      if (!at) continue;
      await g.mouse.move(b.x + at.x * b.width, b.y + at.y * b.width);
      await g.mouse.down(); await sleep(170); await g.mouse.up();
      if (await waitFor(g, (v) => window.__s.scores[window.__o.me] >= v + 10, before, 1500)) got = { n: n + 1, before, after: await q(g, () => window.__s.scores[window.__o.me]) };
    }
  };
  // ゲストはぬしをすくうまで自分では打たない。ホストはゲームの CPU と同じ手
  const v = await full(ctx, { patch, see, mid, play: async (p, i) => i === 1 && !got });
  if (!v) return null;
  ok('5 ゲストがぬしをすくうと +10点', !!got, v.s.scores);
  v.seen.forEach((W, i) => {
    ok(`6 ${who(i)}: 始めの説明に「ぬし10点」`, W.some((x) => x.v.ready.includes('ぬし10点')), W[0].v.ready);
    ok(`7 ${who(i)}: ポイが5枚から始まる`, W.some((x) => x.v.line?.includes('🥅🥅🥅🥅🥅（のこり5枚）')), W.map((x) => x.v.line).filter((t, k, a) => t && a.indexOf(t) === k));
    ok(`8 ${who(i)}: ゲストの +10点が札に出る`, W.some((x) => x.v.ph === 'play' && x.v.sc[v.seats[1]] >= 10 && x.v.chip.includes(`${x.v.sc[v.seats[1]]}点`)), W.at(-1).v);
  });
  return { got, scores: v.s.scores, secs: v.secs };
}

/* ならべかえ言葉の「1字目のヒント」（2問に縮める）: 1問目はヒントが出るまで待ってから並べる */
async function narabeHint(ctx) {
  const { ok, shot, pages } = ctx;
  const patch = () => { const G = window.__G, f = G.init; G.init = function () { const s = f.apply(this, arguments); s.qs = s.qs.slice(0, 2); return s; }; };
  const see = () => { const s = window.__s; if (!s) return null; const a = document.querySelector('.nb-row .nb-tile'); return { q: s.q, ph: s.phase, t: a?.textContent ?? null, hint: !!a?.classList.contains('hint'), dis: !!a?.disabled, note: document.querySelector('#board .cc-log')?.textContent ?? '' }; };
  const done = [-1, -1];
  const play = async (p, i) => {
    const s = await q(p, async () => { const s = window.__s, x = s.qs[s.q], { WORDS } = await import(new URL('js/games/narabe-data.js', location.href).href).catch(() => ({})); return { ok: window.__o.canMove && s.phase === 'open', q: s.q, hint: !!document.querySelector('.nb-row .nb-tile.hint'), tiles: x?.tiles ?? null, word: x ? window.__G.answer?.(s) ?? (Array.isArray(WORDS) ? null : null) : null }; });
    if (!s.ok || done[i] === s.q || (s.q === 0 && !s.hint)) return true; // 1問目はヒントが出るまで触らない
    done[i] = s.q;
    if (i === 1 && s.q === 0) await shot(p, 'narabe-hint-guest');
    // ヒントの札は押しても戻らない
    if (s.q === 0) await q(p, () => document.querySelector('.nb-row .nb-tile').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await solveNarabe(p);
    return true;
  };
  const v = await full(ctx, { patch, see, play });
  if (!v) return null;
  v.seen.forEach((W, i) => {
    const open = W.filter((x) => x.v.q === 0 && x.v.ph === 'open'), h = open.find((x) => x.v.hint), word = W.find((x) => x.v.q === 0 && x.v.ph === 'shown')?.v.t, ms = h ? Math.round(h.t - open[0].t) : null;
    ok(`5 ${who(i)}: 問題が出て約10秒で、列の先頭に正しい1字目が入って動かせなくなる`, ms > 9800 && ms < 10600 && h.v.t === word && h.v.dis && h.v.note.includes(`💡 1字目は「${word}」`), { ms, h: h?.v, word });
    ok(`6 ${who(i)}: それまでは先頭が空で、入ったあとは押しても外れない`, open.slice(0, open.indexOf(h)).every((x) => !x.v.t) && open.slice(open.indexOf(h)).every((x) => x.v.t === word), open.map((x) => x.v.t));
  });
  ok('7 2人とも1問目を解いて点が入る', v.seats.every((p) => v.s.scores[p] >= 1), v.s.scores);
  return { scores: v.s.scores, secs: v.secs };
}
// 札の字を並べ替えて、正しい並びになるまで本物の札を押す（答えは局面に無いので、問題の一覧から同じ字の言葉を引く）
const solveNarabe = (p) => q(p, async () => {
  const s = window.__s, data = Object.values(await import(new URL('js/games/narabe-data.js', location.href).href)), key = (t) => [...t].sort().join(''), want = key(s.qs[s.q].tiles.join(''));
  const words = data.flatMap((d) => JSON.stringify(d).match(/[ぁ-んァ-ヶー]+/g) ?? []), w = words.find((t) => key(t) === want);
  if (!w) return false;
  for (const c of [...w].slice(document.querySelectorAll('.nb-row .nb-tile.on').length)) { const b = [...document.querySelectorAll('.nb-pool .nb-tile:not(.used)')].find((x) => x.textContent === c); b?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); await new Promise((z) => setTimeout(z, 60)); }
  return true;
});

/* 福笑いの「はじめに顔を見せる」 */
async function fukuwaraiHint(ctx) {
  const { ok, shot, pages } = ctx;
  const see = () => { const s = window.__s, b = document.querySelector('.fw-board'); if (!s) return null; return { q: s.q, ph: s.phase, next: document.querySelector('.fw-next')?.textContent.trim() ?? null, svg: b ? b.innerHTML.length : 0, sig: b ? [...b.innerHTML].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) : 0 }; };
  const done = [-1, -1], early = [null, null];
  const play = async (p, i) => {
    const s = await q(p, () => ({ ok: window.__o.canMove && window.__s.phase === 'open', q: window.__s.q, peek: /おぼえよう/.test(document.querySelector('.fw-next')?.textContent ?? '') }));
    if (!s.ok || done[i] === s.q) return true;
    const b = await p.locator('.fw-board').boundingBox();
    if (s.peek) { // 見せている間に押しても置けない
      if (early[i] === null) { early[i] = false; if (i === 1) await shot(p, 'fukuwarai-peek-guest'); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await ctx.sleep(150); early[i] = await q(p, () => /おぼえよう/.test(document.querySelector('.fw-next')?.textContent ?? '') || /1\/6/.test(document.querySelector('.fw-next')?.textContent ?? '')); }
      return true;
    }
    done[i] = s.q;
    const at = await q(p, async () => (await import(new URL('js/games/fukuwarai.js', location.href).href)).FACES[window.__s.faces[window.__s.q]].at);
    if (i === 1 && s.q === 0) await shot(p, 'fukuwarai-after-guest');
    for (const [x, y] of at) { await p.mouse.click(b.x + ((x + (i ? 60 : 0)) / 1000) * b.width, b.y + (y / 1000) * b.height); await ctx.sleep(60); } // ゲストは少し右へずらす
    return true;
  };
  const v = await full(ctx, { see, play });
  if (!v) return null;
  const sig = v.seen.map((W) => [0, 1, 2].map((k) => W.find((x) => x.v.q === k && /おぼえよう/.test(x.v.next ?? ''))?.v.sig ?? null));
  v.seen.forEach((W, i) => {
    for (const k of [0, 1, 2]) {
      const L = W.filter((x) => x.v.q === k && x.v.ph === 'open' && x.v.next), a = L.find((x) => /おぼえよう/.test(x.v.next)), b = L.find((x) => x.t > (a?.t ?? 0) && /つぎは/.test(x.v.next)), ms = a && b ? Math.round(b.t - a.t) : null;
      ok(`5 ${who(i)}: ${k + 1}回目: 始めの約3秒だけ部品の入った顔が見え、そのあと部品が消えて置けるようになる`, ms > 2800 && ms < 3300 && a.v.svg > b.v.svg + 200, { ms, a: a?.v, b: b?.v });
    }
    ok(`6 ${who(i)}: 見せている間に押しても置かれない`, early[i] === true, early[i]);
  });
  ok('7 見せる顔は両方の画面で同じ', same(sig) && sig[0].every(Boolean), sig);
  const [h, g] = v.seats;
  ok('8 ぴったり置いたホストは満点（180点）、少しずらしたゲストは下', v.s.scores[h] === 180 && v.s.scores[g] < 180 && v.s.scores[g] > 90, v.s.scores);
  return { scores: v.s.scores, secs: v.secs };
}

/* 字が出たり消えたりする行: 空のときも1行ぶんの高さを取り、字が出ても下の物が動かない。ビリヤードは、手玉を置ける番の人（字がある）と相手（空）の台の位置で見る。
   ほかの3つ（難読漢字のヒント・ニアピンの「もう言われています」・10を作れの途中の式）は、同じ部品を画面に置いて高さを測る */
async function rowGap(ctx) {
  const { ok, pages } = ctx;
  await from(ctx);
  const v = await all(ctx, () => { const b = (e) => document.querySelector(e).getBoundingClientRect(); return { t: document.querySelector('.bl-info').textContent, gap: +(b('.ac-canvas').top - b('#board .cc-opps').bottom).toFixed(1) }; });
  const h = await q(pages[0], () => {
    const card = document.createElement('div');
    card.className = 'kj-card';
    document.getElementById('board').append(card);
    const out = Object.fromEntries([['kj-hint', 'ヒント: 「あ」から始まる'], ['kj-sub nq-dup', 'その数はもう言われています'], ['mk-step', '① 3 ＋ 4 ＝ 7']].map(([c, t]) => {
      const e = document.createElement('div');
      e.className = c;
      card.append(e);
      const a = e.getBoundingClientRect().height;
      e.textContent = t;
      return [c, [+a.toFixed(1), +e.getBoundingClientRect().height.toFixed(1)]];
    }));
    card.remove();
    return out;
  });
  console.log(`      （測った数字 px）ビリヤードの札の下から台まで ${JSON.stringify(v)}・空の行と字のある行 ${JSON.stringify(h)}`);
  ok('ビリヤード: 一言のある画面と無い画面で、台の位置が同じ', v.some((x) => x.t) && v.some((x) => !x.t) && Math.abs(v[0].gap - v[1].gap) < 0.5, v);
  for (const [c, [a, b]] of Object.entries(h)) ok(`.${c}: 空の行と字のある行の高さが同じ`, Math.abs(a - b) < 0.5, [a, b]);
  return { v, h };
}

/* ビリヤード6個・「長い」狙いの線（6個の決着は前に見た）: 番の人が引いて、離さずに戻す（打たない） */
async function billiardsLong(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  await from(ctx);
  const a = await seatPage(ctx, await q(pages[0], () => window.__s.turn)), b = pages.find((p) => p !== a);
  ok('前提: 玉は6個と手玉で、並びが両方の画面で同じ', same(await all(ctx, () => window.__s.balls)) && (await q(a, () => window.__s.balls.length)) === 7);
  await shot(b, 'billiards-start');
  // 盤の絵（canvas）に引いた線を、色・点線か・長さ（盤の横幅を1として）で覚える。0.18 の薄い線は盤に元からある線なので数えない
  await all(ctx, () => {
    window.__ln = [];
    const P = CanvasRenderingContext2D.prototype, mt = P.moveTo, lt = P.lineTo, st = P.stroke;
    let at = null, to = null;
    P.moveTo = function (x, y) { at = [x, y]; to = null; return mt.call(this, x, y); };
    P.lineTo = function (x, y) { to = [x, y]; return lt.call(this, x, y); };
    P.stroke = function (...x) { if (at && to) window.__ln.push({ t: performance.now(), c: String(this.strokeStyle).replace(/ /g, ''), dash: this.getLineDash().length > 0, at, to, len: +(Math.hypot(to[0] - at[0], to[1] - at[1]) / document.querySelector('.ac-canvas').clientWidth).toFixed(3) }); at = to = null; return st.apply(this, x); };
  });
  const box = await a.locator('.ac-canvas').boundingBox(), x = box.x + box.width * 0.82, y = box.y + box.height * 0.45;
  await a.mouse.move(x, y); await a.mouse.down(); await a.mouse.move(x - 2, y + 100, { steps: 8 });
  await sleep(900);
  const near = () => window.__ln.filter((l) => performance.now() - l.t < 60 && /^rgba\(255,(255|90)/.test(l.c) && !l.c.endsWith(',0.18)')).filter((l, i, L) => L.findIndex((m) => m.c === l.c && m.dash === l.dash && Math.abs(m.len - l.len) < 0.002) === i);
  const mine = await q(a, near), its = await q(b, near);
  await shot(a, 'billiards-aim-mine'); await shot(b, 'billiards-aim-other');
  await a.mouse.move(x, y, { steps: 4 }); await a.mouse.up();
  console.log(`      （書き留め）打つ人の線 ${JSON.stringify(mine.map((l) => [l.c, l.dash, l.len]))}・相手の画面の線 ${JSON.stringify(its.map((l) => [l.c, l.dash, l.len]))}`);
  const to = mine.find((l) => l.dash && l.c === 'rgba(255,255,255,0.85)'), after = mine.find((l) => l.dash && l.c === 'rgba(255,255,255,0.55)'), ball = mine.find((l) => !l.dash);
  ok('1 打つ人の画面: 手玉から最初の玉までの点線（約0.95）', to?.len > 0.9 && to.len < 1, mine);
  ok('2 打つ人の画面: 当たったあとの手玉の向き（薄い点線）が、当たる所から出る', !!after && Math.hypot(after.at[0] - to.to[0], after.at[1] - to.to[1]) < 1 && after.len > 0.02, mine);
  ok('3 打つ人の画面: 当たった玉が進む向きの長い線（0.35。ふつうは0.12）', ball?.len === 0.35, mine);
  ok('4 相手の画面には、短い点線（0.4まで）だけ', its.length === 1 && its[0].dash && its[0].len <= 0.4 && its[0].len > 0.3, its);
  ok('5 戻して離すと打たない', (await sleep(600), await q(a, () => window.__s.shots)) === 0);
  return { mine: mine.map((l) => l.len), its: its.map((l) => l.len) };
}
