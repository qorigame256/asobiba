// 裏へ3.4秒回って戻ったゲストの画面を、本物の部屋（人2人）で確かめる台本（2026-12-31 の見直しの直し。tools/probe-kit.mjs の形）。
// ほかの遊びと細かい分かれ目は、画面なしの review1231-behind-logic.mjs が見る。
// まとめて流す: node tools/run-checks.mjs tools/probes/review1231-behind.mjs [名前 …]（1本20秒ほど）
//   ousama-try  … 王様ゲーム: 「10秒ぴったり」の途中で裏へ回って戻る。戻った直後も「ストップ」が残り、すぐ押した結果がホストに届く
//   ousama-king … 王様ゲーム: 命令を選んでいる途中で裏へ回って戻る。選んだ3つが残り、「命令する！」はホストの一覧が届くまで押せない形で、届いたら送れる
//   colors-pick … いろあわせ: 色を選んでいる途中で裏へ回って戻る。4つの色が薄く押せない形で残り、届いたら元の濃さに戻って、押した色がホストに届く
//   koori-pick  … ペンギンの氷割り: 2枚選んだところで裏へ回って戻る。選んだ氷の印が残り、「たたく」と「『たたく』で決める」は届くまで出ない。届いたらそのままたたける
// 壊す確認の計画は tools/break-plans/review1231-behind-two.json。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const args = ['--guests', '1'], max = 120;
export const checks = { 'ousama-try': { game: 'ousama', args, max }, 'ousama-king': { game: 'ousama', args, max }, 'colors-pick': { game: 'colors', args, max }, 'koori-pick': { game: 'koori', args, max } };
export default kit({ 'ousama-try': tryIt, 'ousama-king': kingIt, 'colors-pick': (ctx) => pickIt(ctx, COLORS), 'koori-pick': (ctx) => pickIt(ctx, KOORI) });

// 席順をまぜず（ホスト・ゲスト・CPU の順。first ならゲスト・ホストの順）、want(局面) になる配りで始める
async function begin(ctx, want, first = false) {
  const { host, pages, game } = ctx;
  for (const p of pages) await grabState(p, game);
  await q(host, ([src, first]) => {
    const f = crypto.getRandomValues.bind(crypto), want = new Function(`return ${src}`)();
    let n = 2;
    crypto.getRandomValues = (a) => {
      if (!(a instanceof Uint32Array) || a.length > 10) return f(a);
      if (a.length > 1) { n = a.length; a.forEach((_, i) => { a[i] = first && i === 1 ? 0 : i; }); return a; }
      for (let seed = 1; ; seed++) if (want(window.__G.init(n, seed, { rules: {}, prev: null, cpus: [] }))) { a[0] = seed; return a; }
    };
  }, [String(want), first]);
  await startGame(ctx);
  await ctx.sleep(8200); // 始めて8秒は、ホストにあとからつながった中継サーバーが、始まる前の知らせを送り直す（net.js の KEEP_MS）。つなぎ直した直後に受け取ると、一瞬待合室に戻る
}
const hide = (p, on) => q(p, (h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
// 裏へ3.4秒（3秒より長いと、ホストの一覧が届くまで打てない）
const away = async (ctx, g) => { await hide(g, true); await ctx.sleep(3400); await hide(g, false); };
const flags = 'can: window.__o.canMove, behind: window.__o.behind';
const ousama = (p) => p.evaluate(`({ ${flags}, on: [...document.querySelectorAll('#board .ou-opt.on')].map((e) => e.textContent).join('｜'),
  go: [...document.querySelectorAll('#board .ou-stage button')].filter((b) => /^(命令する|ストップ)/.test(b.textContent)).map((b) => b.textContent + (b.disabled ? '（押せない）' : '')).join() })`);

async function tryIt(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  await begin(ctx, (s) => s.kings[0] === 0 && s.cands[0].includes('pittari')); // ホストが王様
  await q(host, (t) => { const s = window.__s; window.__o.onMove({ t: 'order', i: 0, num: s.nums[0][t], ch: s.cands[0].indexOf('pittari'), lv: 1 }); }, 1);
  await g.locator('#board .ou-area button', { hasText: 'スタート' }).click({ timeout: 15000 });
  await sleep(1500);
  await away(ctx, g);
  const back = await ousama(g);
  await shot(g, 'ousama-try-back');
  const t = Number(await q(g, () => { const b = document.querySelector('#board .ou-area button'); if (/^ストップ/.test(b?.textContent ?? '')) b.click(); return document.querySelector('#board .ou-area .ou-big')?.textContent; }));
  ok('1 戻った直後（まだ打てない間）も、挑戦の「ストップ」が残っている', back.behind && !back.can && back.go === 'ストップ', back);
  const came = await waitFor(host, () => window.__s.i > 0, null, 9000);
  const got = await q(host, () => window.__s.last);
  ok('2 すぐ押した結果が、そのままホストに届く', came && got.v > 4500 && Math.abs(got.v - t * 1000) < 20, { t, got });
  return { back, t, got };
}

async function kingIt(ctx) {
  const { host, guests: [g], ok, shot } = ctx;
  await begin(ctx, (s) => s.kings[0] === 1); // ゲストが王様
  for (const k of [0, 1, 2]) await g.locator('#board .ou-row').nth(k).locator('button').nth(1).click({ timeout: 15000 });
  const was = await ousama(g);
  await away(ctx, g);
  const back = await ousama(g);
  await shot(g, 'ousama-king-back');
  ok('1 戻った直後（まだ打てない間）も選んだ3つが残り、「命令する！」は押せない形', back.behind && was.on.split('｜').length === 3 && back.on === was.on && was.go === '命令する！' && back.go === '命令する！（押せない）', { was, back });
  const can = await waitFor(g, () => window.__o.canMove, null, 9000), then = await ousama(g);
  if (can) await g.locator('#board .ou-stage button', { hasText: '命令する' }).click({ timeout: 3000 }).catch(() => {});
  const came = await waitFor(host, () => !!window.__s.order || window.__s.i > 0, null, 9000), got = await q(host, () => window.__s.order);
  ok('2 ホストの一覧が届いたら押せて、その命令がホストに届く', can && then.on === was.on && then.go === '命令する！' && came && got?.lv === 1 && got.num === Number(/\d+/.exec(was.on)[0]), { can, then, got });
  return { was, back, then, got };
}

// 選びかけの見え方（look）が、戻った直後は back の形（送る物は押せない・出ない）で残り、届いたら was の形に戻って、send で送れる
const COLORS = {
  want: (s) => s.hands[0].filter((c) => c === 'W').length === 1, // 色を選ぶ札を1枚持っている
  pick: (g) => g.locator('#board .cc-hand .k-W').click({ timeout: 8000 }),
  look: "[...document.querySelectorAll('#board .cc-pick')].map((b) => b.textContent + (b.disabled ? '×' : '') + getComputedStyle(b).opacity).join(' ')",
  was: '赤1 黄1 緑1 青1', back: '赤×0.4 黄×0.4 緑×0.4 青×0.4',
  send: (g) => g.locator('#board .cc-pick', { hasText: '緑' }), got: () => window.__s.color === 'g' && window.__s.discard.at(-1) === 'W',
};
const KOORI = {
  want: () => true,
  pick: async (g) => { for (const k of [2, 7]) await g.locator('#board button.koori-cell').nth(k).click({ timeout: 8000 }); },
  look: "[[...document.querySelectorAll('#board .koori-cell')].map((e, i) => (getComputedStyle(e).outlineStyle === 'solid' ? i : '')).filter((x) => x !== '').join('と'), document.querySelector('#board .cc-log').textContent, document.querySelector('#board .cc-actions')?.textContent ?? '-'].join(' ')",
  was: '2と7 2枚えらんだ。「たたく」で決める たたく（2枚）', back: '2と7 2枚えらんだ。 -',
  send: (g) => g.locator('#board .cc-actions button'), got: () => window.__s.last?.c.join() === '2,7',
};
async function pickIt(ctx, c) {
  const { host, guests: [g], ok, shot, game } = ctx;
  await begin(ctx, c.want, true);
  await c.pick(g);
  const look = () => g.evaluate(`({ ${flags}, 盤: ${c.look} })`);
  const was = await look();
  await away(ctx, g);
  const back = await look();
  await shot(g, `${game}-pick-back`);
  ok('1 戻った直後（まだ打てない間）も選びかけが見え、送る物は押せない（出ない）', was.盤 === c.was && back.behind && back.盤 === c.back, { was, back });
  const can = await waitFor(g, () => window.__o.canMove, null, 9000), then = await look();
  if (can) await c.send(g).click({ timeout: 3000 }).catch(() => {});
  const came = await waitFor(host, c.got, null, 9000);
  ok('2 ホストの一覧が届いたら元の見え方に戻り、そのまま送った手がホストに届く', can && then.盤 === c.was && came, { can, then });
  return { was, back, then };
}
