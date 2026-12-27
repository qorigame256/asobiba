// 2026-12-26 の確かめ（途中から空いた席に入る・待合室。docs/未確認のもの.md の、画面に出さないブラウザで決まる分）。tools/probe-kit.mjs の形。
// 流し方: JOBS=1 CHECK_RECORD=0 node tools/run-checks.mjs tools/probes/unverified-1226-u2.mjs [名前…]
//   sit-daifugo・sit-babanuki・sit-doubt … カードゲームの3台。1人が部屋を出て、出た人の席の CPU が「打つ直前」のところで観戦の人が「代わりに入る」。
//                  CPU の手が混ざらない・手札が表で出る・画面の札を押して打てる・そのあと決着まで打って2台の局面がそろうか（ダウトは決着まで3分を超えるので、30秒ほど打ち続けるだけ）
//   sit-daruma・sit-slide・sit-nanpure … 同じ流れで、だるまさんがころんだ（押して進む）・15パズル（矢印のキーで解く）・ナンプレ（マスを押して解く）
//   oekaki-sit   … お絵描き当て: この回を降りた席に「代わりに入る」で入ると「次の回から答えられます」だけが出て答えの入力欄は出ず、次の回では答えられるか
//   yacht-away   … ヨット: 決着の手の役の帯が出ている1秒の間にゲストが待合室へ移っても、判子・紙吹雪・勝ち負けの音が出ないか
//   away-four    … 大喜利・せりあい・神経衰弱・ババ抜きの見せ場の途中でゲストが待合室へ移ったあと、遅れて来る描き直しで前の盤が描き戻されないか（AWAY_ONLY=<id,…> でその分だけ）
//   beam-even    … ためてビームのチーム戦: 待合室へ1人ずつ4人まで入れ、1人抜いても、人＋CPU が偶数で赤と白が同じ数・「始める」が押せるか。CPU を足して6人で始めると3対3になり、
//                  「かばう」の相手に味方の2人だけが並ぶか（暗い色の3つの組での赤と白の札の絵と、字と地の明るさの差も書き出す）
//   team-swap    … 玉入れ: 待合室で「⇄ 入れ替える」で人どうし・人と CPU を入れ替えると、ゲストの画面も同じ組になり、その組で始まるか
// 環境変数 PROBE_APP=<フォルダ> で壊した写しを見せ、STOP_NG=1 で NG が1つ出たらそこで終える（壊す確認の計画は tools/break-plans/unverified-1226-u2.json）。
// 部品: CPU の打つ直前で止めるのは、部屋を作った人の画面の setTimeout を包む（armCpu。main.js の scheduleCpu の予約だけを合図まで溜める）。
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';
import { ruleEvals } from '../play-common.mjs';

// 環境変数 PROBE_APP=<フォルダ> で、見せる app/ を差し替える（壊した写しで流すとき）
const APP = process.env.PROBE_APP ? ['--app', process.env.PROBE_APP] : [];
export const checks = {
  'sit-daifugo': { game: 'daifugo', args: ['--cpus', '1'], max: 170 },
  'sit-babanuki': { game: 'babanuki', args: ['--cpus', '1'], max: 170 },
  'sit-doubt': { game: 'doubt', args: ['--cpus', '1'], max: 170 },
  'sit-daruma': { game: 'daruma', args: ['--rule', 'length=long'], max: 150 },
  'sit-slide': { game: 'slide', args: ['--rule', 'size=3', '--rule', 'rounds=1'], max: 150 },
  'sit-nanpure': { game: 'nanpure', args: ['--rule', 'size=6', '--rule', 'rounds=1', '--rule', 'clue=false'], max: 150 },
  'oekaki-sit': { game: 'oekaki', args: ['--guests', '2', '--rule', 'time=120'], max: 150 },
  'yacht-away': { game: 'yacht', args: [], max: 150 },
  'away-four': { game: 'oogiri', args: ['--guests', '2'], max: 180 },
  'beam-even': { game: 'tamebeam', args: ['--guests', '0', '--rule', 'team=true'], max: 150 },
  'team-swap': { game: 'tamaire', args: ['--guests', '2', '--cpus', '1'], max: 120 },
};
for (const c of Object.values(checks)) c.args.push(...APP);
// 環境変数 STOP_NG=1 で、NG が1つ出たらそこで終える（壊す確認を早く終えるため）
const stop = (fn) => (ctx) => fn(process.env.STOP_NG ? { ...ctx, ok: (...a) => { if (!ctx.ok(...a)) throw new Error(`NG: ${a[0]}`); return true; } } : ctx);
export default kit(Object.fromEntries(Object.entries({
  'sit-daifugo': sitCard, 'sit-babanuki': sitCard, 'sit-doubt': sitCard, 'sit-daruma': sitDaruma, 'sit-slide': sitSlide, 'sit-nanpure': sitNanpure,
  'oekaki-sit': oekakiSit, 'yacht-away': yachtAway, 'away-four': awayFour, 'beam-even': beamEven, 'team-swap': teamSwap,
}).map(([k, fn]) => [k, stop(fn)])));

/* ---------- 部品 ---------- */

const say = (x) => console.log('      （書き留め）' + (typeof x === 'string' ? x : JSON.stringify(x)));
// 部屋を出る（左上の戻る → 小窓の「出る」）
async function leaveRoom(p, sleep) {
  await q(p, () => document.getElementById('btn-leave').click());
  await p.waitForSelector('.leave-pop button', { timeout: 8000 });
  await sleep(250);
  await q(p, () => [...document.querySelectorAll('.leave-pop button')].find((b) => /出る/.test(b.textContent))?.click());
}
// 部屋を作った人の画面: CPU の予約（main.js の scheduleCpu の fire）を、__cpuHold の間は走らせずに溜める。__cpuGo() でまとめて走らせ、走らせた数を返す
const armCpu = (host) => q(host, () => {
  const st = window.setTimeout;
  window.__cpuHold = false; window.__cpuHeld = [];
  window.setTimeout = function (fn, ms, ...a) {
    if (typeof fn !== 'function' || !/cpuKeys\[p\]/.test(Function.prototype.toString.call(fn))) return st.call(window, fn, ms, ...a);
    return st.call(window, () => { if (window.__cpuHold) window.__cpuHeld.push(fn); else fn(); }, ms);
  };
  window.__cpuGo = () => { const fs = window.__cpuHeld.splice(0); window.__cpuHold = false; for (const f of fs) f(); return fs.length; };
});
// ゲームの CPU と同じ考え方の手を、自分の画面から送る（自分が打てるときだけ）。詳細設定は最初の値
const auto = (p) => q(p, () => {
  const s = window.__s, o = window.__o, G = window.__G;
  if (!s || !o?.canMove || o.watching || G.result(s)) return false;
  const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
  const m = G.cpu(s, o.me, rules);
  if (m === null || m === undefined) return false;
  o.onMove(m);
  return true;
}).catch(() => false);
const stateOf = (p) => q(p, () => JSON.stringify(window.__s));
const same = async (a, b, ms = 6000) => { const t = Date.now(); for (;;) { const [x, y] = [await stateOf(a), await stateOf(b)]; if (x === y && x !== 'null') return true; if (Date.now() - t > ms) return false; await a.waitForTimeout(150); } };

// 出た人の席の CPU が打つ直前（予約の時刻が来た所）で観戦の人 w が席に入り、入ったあとで予約を走らせる。keep(局面, 席) = 混ざっていないかを見る中身
async function sitDown(ctx, { leaver, w, seat, keep, quiet = 3000, ready = null }) {
  const { host, ok, sleep, shot } = ctx;
  await q(host, () => { window.__cpuHold = true; });
  await leaveRoom(leaver, sleep);
  const held = await waitFor(host, () => window.__cpuHeld.length > 0, null, 20000);
  ok('前提: 出た人の席の CPU が、打つ直前まで来た（予約の時刻が来た）', held);
  const btn = w.locator('#controls button', { hasText: 'の代わりに入る' });
  await btn.waitFor({ timeout: 10000 });
  const label = (await btn.innerText()).trim();
  await shot(w, `${ctx.game}-before`);
  const t0 = Date.now();
  await btn.click();
  const inn = await waitFor(w, (p) => window.__o?.me === p && !window.__o.watching, seat, 8000);
  const ms = Date.now() - t0;
  ok('1 「代わりに入る」を押すと、その席に入る', inn, await q(w, () => ({ me: window.__o?.me, watching: window.__o?.watching })));
  if (ready) await waitFor(host, ready, seat, 15000);
  const a = await q(host, ([f, p]) => JSON.stringify(new Function('s', 'p', `return (${f})(s, p)`)(window.__s, p)), [keep.toString(), seat]);
  const ran = await q(host, () => window.__cpuGo());
  await sleep(quiet);
  const b = await q(host, ([f, p]) => JSON.stringify(new Function('s', 'p', `return (${f})(s, p)`)(window.__s, p)), [keep.toString(), seat]);
  ok('2 打つ直前だった CPU の手が、入ったあとに混ざらない', ran > 0 && a === b, { ran, 前: a.slice(0, 300), 後: b.slice(0, 300) });
  const btnLeft = await q(w, () => [...document.querySelectorAll('#controls button')].filter((x) => /代わりに入る/.test(x.textContent)).length);
  ok('3 入ったあとは「代わりに入る」が消える', btnLeft === 0, btnLeft);
  say(`「${label}」を押してから席に入るまで ${ms}ミリ秒・止めておいた CPU の予約 ${ran}件`);
  return { label, ms, ran };
}

/* ---------- カードゲーム ---------- */

// 画面の部品を押して1手打つ（札 → 出す）。押した中身を返す
async function tapMove(w, id) {
  const m = await q(w, () => {
    const s = window.__s, o = window.__o, G = window.__G;
    const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
    let m = null;
    for (let i = 0; i < 40 && !['play', 'draw'].includes(m?.t); i++) m = G.cpu(s, o.me, rules);
    return m;
  });
  if (!m) return null;
  if (id === 'babanuki') {
    const twice = await q(w, () => !!window.__s.peek);
    const c = w.locator('#board .bb-backs .pcard.usable').first();
    await c.click({ position: { x: 8, y: 20 }, timeout: 5000 });
    if (twice) { await w.waitForTimeout(400); await w.locator('#board .bb-backs .pcard.usable').first().click({ position: { x: 8, y: 20 }, timeout: 5000 }); }
    return { t: 'draw' };
  }
  if (id === 'doubt' && m.n) await w.click(`#board .db-say button >> nth=${await q(w, (n) => [...document.querySelectorAll('#board .db-say button')].findIndex((b) => b.getAttribute('aria-label')?.includes(({ 1: 'A', 11: 'J', 12: 'Q', 13: 'K' })[n] ?? String(n))), m.n)}`, { timeout: 5000 });
  for (const c of m.cards) await q(w, (c) => document.querySelector(`#board .df-hand .pcard[data-fly^="c:${c}"]:not(.selected)`)?.click(), c); // 扇形に重なる札は、中心が隣の札の下になるので、札そのものに click を送る
  await w.waitForTimeout(300);
  await w.locator('#board .cc-actions button', { hasText: id === 'daifugo' ? /^出す$/ : /として/ }).click({ timeout: 5000 });
  return m;
}

async function sitCard(ctx) {
  const { host, guests, ok, sleep, shot, timeLeft, overTime } = ctx;
  const id = ctx.game;
  const g1 = guests[0];
  for (const p of [host, g1]) { await grabState(p, id); await armStamp(p); }
  await armCpu(host);
  await startGame(ctx);
  const on = await Promise.all([host, g1].map((p) => waitFor(p, () => !!window.__s && !!window.__o, null, 15000)));
  ok('前提: 2台とも始まった', on.every(Boolean), on);
  const seat = await q(g1, () => window.__o.me);
  const w = await ctx.join('見る人'); // 始めたあとに入るので観戦
  await grabState(w, id);
  await armStamp(w);
  // 出る人が1手打ってから、出る人の番（大富豪は出せる札があるとき）になるまで進める
  let mine = 0, was = null, there = false;
  const t0 = Date.now();
  while (!there && Date.now() - t0 < 60000) {
    const v = await q(g1, () => {
      const s = window.__s, o = window.__o, G = window.__G;
      const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
      const my = o.canMove && G.turn(s) === o.me && (s.phase === undefined || s.phase === 'play');
      return { over: !!G.result(s), my, can: my && [...Array(30)].some(() => ['play', 'draw'].includes(G.cpu(s, o.me, rules)?.t)), sig: JSON.stringify(s) };
    });
    if (v.over) break;
    if (v.my && v.can && mine > 0 && v.sig !== was) { there = true; break; }
    if (await auto(g1)) { if (v.my) { mine++; was = v.sig; } }
    await auto(host);
    await sleep(300);
  }
  ok('前提: 出る人が1手打ったあと、また出る人の番になった', there, { mine, 秒: Math.round((Date.now() - t0) / 1000) });
  if (!there) return {};
  const seen = await waitFor(w, () => !!window.__s && window.__o.watching !== undefined, null, 8000);
  ok('前提: 途中から入った人は観戦になっている', seen && await q(w, () => window.__o.watching !== false || window.__o.me < 0), await q(w, () => ({ me: window.__o?.me, watching: window.__o?.watching })));
  const info = await sitDown(ctx, { leaver: g1, w, seat, keep: (s) => s });
  const hand = await q(w, (p) => { const cs = [...document.querySelectorAll('#board .df-hand .pcard, #board .bb-hand .pcard')]; return { 局面の枚数: window.__s.hands[p].length, 画面の枚数: cs.length, 裏: cs.filter((c) => c.classList.contains('back')).length }; }, seat);
  ok('4 出た人の手札が、入った人の画面に表で全部出る', hand.局面の枚数 > 0 && hand.局面の枚数 === hand.画面の枚数 && hand.裏 === 0, hand);
  await shot(w, `${id}-seated`);
  const s0 = await stateOf(host);
  const m = await tapMove(w, id);
  const moved = await waitFor(host, (x) => JSON.stringify(window.__s) !== x, s0, 6000);
  ok('5 入った人が画面の札を押して打つと、部屋を作った人の画面の局面も進む', moved && await same(host, w), { m });
  say(`手札 ${JSON.stringify(hand)}・押して打った手 ${JSON.stringify(m)}`);
  // 決着まで: 人の2人が打ち続ける（ダウトは受付を待つので決着まで3分を超える。30秒ほど打ち続けて、そろったままかだけを見る）
  let over = false;
  const t1 = Date.now(), cap = id === 'doubt' ? 30000 : Infinity;
  while (!over && timeLeft() > 22000 && Date.now() - t1 < cap) {
    await auto(host); await auto(w);
    over = (await Promise.all([host, w].map((p) => q(p, () => !!window.__G.result(window.__s))))).every(Boolean);
    await sleep(300);
  }
  if (!over) {
    ok('6 打ち続けても、2台の局面がそろう', await same(host, w));
    say({ 打ち続けた秒: Math.round((Date.now() - t1) / 1000), 手札: await q(host, () => window.__s.hands.map((h) => h.length)) });
    if (id !== 'doubt') overTime('決着まで');
    return info;
  }
  await waitStamp([host, w]);
  ok('6 決着まで打って、2台の局面がそろう', await same(host, w));
  const fin = await Promise.all([host, w].map((p) => q(p, () => ({ 判子: window.__stamp, 結果: document.querySelector('#status')?.innerText.replace(/\s+/g, ' ').slice(0, 60) }))));
  say(fin);
  await shot(w, `${id}-end`);
  return { ...info, fin };
}

/* ---------- だるまさんがころんだ・15パズル・ナンプレ ---------- */

async function openSit(ctx, wait) {
  const { host, guests, ok } = ctx;
  const id = ctx.game;
  for (const p of [host, guests[0]]) { await grabState(p, id); await armStamp(p); }
  await armCpu(host);
  await startGame(ctx);
  const on = await Promise.all([host, guests[0]].map((p) => waitFor(p, wait, null, 20000)));
  ok('前提: 2台とも始まった', on.every(Boolean), on);
  const w = await ctx.join('見る人');
  await grabState(w, id);
  await armStamp(w);
  return { w, seat: await q(guests[0], () => window.__o.me) };
}

async function sitDaruma(ctx) {
  const { host, guests, ok, sleep, shot, timeLeft } = ctx;
  const { w, seat } = await openSit(ctx, () => window.__s?.phase === 'run');
  // 押して進む: 「だるまさんがころんだ」の7割で指を離す（本物のマウス）
  const run = async (p) => {
    if (!await waitFor(p, () => window.__s?.phase === 'run' && !document.querySelector('.dr-btn')?.disabled && !!document.querySelector('.dr-btn') && document.querySelector('.dr-words').textContent.length <= 3, null, 15000)) return false;
    const r = await p.locator('.dr-btn').boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await p.mouse.down();
    await waitFor(p, () => document.querySelector('.dr-words').textContent.length >= 7 || document.querySelector('.dr-face').classList.contains('look'), null, 8000);
    await p.mouse.up();
    return true;
  };
  await run(guests[0]);
  const moved = await waitFor(host, (p) => window.__s.pos[p] > 0, seat, 12000);
  ok('前提: 出る人が、出る前に進んでいる', moved, await q(host, () => window.__s.pos));
  const info = await sitDown(ctx, { leaver: guests[0], w, seat, keep: (s, p) => s.k + ':' + s.sub[p], quiet: 60, ready: (p) => window.__s.phase === 'run' && window.__s.sub[p] === null });
  const p0 = await q(host, (p) => window.__s.pos[p], seat);
  await shot(w, 'daruma-seated');
  let pressed = 0;
  for (let i = 0; i < 2 && timeLeft() > 25000; i++) if (await run(w)) { pressed++; await sleep(2500); }
  const grew = await waitFor(host, ([p, v]) => window.__s.pos[p] > v, [seat, p0], 10000);
  const pos = await Promise.all([host, w].map((p) => q(p, () => window.__s.pos)));
  ok('4 入った人がボタンを押している間、出た人の続きから進む', pressed > 0 && grew, { p0, pos, pressed });
  ok('5 2台の局面がそろう', await same(host, w, 9000), pos);
  await waitFor(w, () => window.__s.phase === 'run', null, 9000);
  const lanes = await Promise.all([host, w].map((p) => q(p, () => Object.fromEntries([...document.querySelectorAll('.dr-lane')].map((l) => [l.querySelector('.dr-name').textContent.trim(), l.querySelector('.dr-man').style.left])))));
  say({ 入ったときの位置: p0, 進んだあと: pos, 画面の列: lanes });
  await shot(w, 'daruma-after');
  await shot(host, 'daruma-after-host');
  return { ...info, p0, pos };
}

async function sitSlide(ctx) {
  const { host, guests, ok, sleep, shot } = ctx;
  const { w, seat } = await openSit(ctx, () => window.__s?.phase === 'open');
  await sleep(1500);
  for (const k of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) await guests[0].keyboard.press(k); // 出る人も少し動かしてから出る
  const info = await sitDown(ctx, { leaver: guests[0], w, seat, keep: (s, p) => JSON.stringify([s.solved[p], s.passed[p]]), quiet: 1500 });
  await shot(w, 'slide-seated');
  const board = () => q(w, () => [...document.querySelectorAll('.sl-grid > .sl-tile')].map((t) => Number(t.textContent) || 0));
  const b0 = await board();
  // 画面に出ている盤を幅優先で解き、矢印のキーで1手ずつ動かす
  const keys = await q(w, (b) => {
    const goal = '123456780', M = { ArrowUp: 3, ArrowDown: -3, ArrowLeft: 1, ArrowRight: -1 }; // 空きの動く先（札は逆へ動く）
    const from = new Map([[b.join(''), null]]);
    let edge = [b.join('')];
    while (edge.length && !from.has(goal)) {
      const next = [];
      for (const s of edge) {
        const z = s.indexOf('0');
        for (const [k, d] of Object.entries(M)) {
          const t = z + d;
          if (t < 0 || t > 8 || (Math.abs(d) === 1 && Math.floor(t / 3) !== Math.floor(z / 3))) continue;
          const a = [...s]; a[z] = a[t]; a[t] = '0';
          const n = a.join('');
          if (!from.has(n)) { from.set(n, [s, k]); next.push(n); }
        }
      }
      edge = next;
    }
    const out = [];
    for (let s = goal; from.get(s); s = from.get(s)[0]) out.unshift(from.get(s)[1]);
    return out;
  }, b0);
  if (!keys.length) { ok('4 入った人の盤が出て、矢印のキーで札が動く', false, { b0, わけ: '出ているのがそろった見本の盤のまま（観戦の人の盤）' }); return info; }
  await w.keyboard.press(keys[0]);
  const b1 = await board();
  ok('4 入った人の盤が出て、矢印のキーで札が動く', b0.length === 9 && b0.join() !== b1.join(), { b0, b1, keys: keys.length });
  for (const k of keys.slice(1)) { await w.keyboard.press(k); await sleep(60); }
  const done = await waitFor(host, (p) => window.__s.solved[p] !== null, seat, 8000);
  ok('5 そろえると、部屋を作った人の画面でもその席がそろったことになる', done, await q(host, () => ({ solved: window.__s.solved, passed: window.__s.passed })));
  await shot(w, 'slide-solved');
  ok('6 2台の局面がそろう', await same(host, w, 9000));
  say({ 入ったときの盤: b0, 手数: keys.length, 結果: await q(host, () => ({ solved: window.__s.solved, last: window.__s.last })) });
  return info;
}

async function sitNanpure(ctx) {
  const { host, guests, ok, sleep, shot } = ctx;
  const { w, seat } = await openSit(ctx, () => window.__s?.phase === 'open' && !!document.querySelector('#board .np-pad'));
  const put = (p, i, v) => q(p, ([i, v]) => { document.querySelectorAll('#board .np-grid > button')[i].click(); document.querySelectorAll('#board .np-pad .np-key')[v - 1].click(); }, [i, v]);
  const s = await q(host, () => ({ puzzle: window.__s.puzzle, answer: window.__s.answer }));
  const blanks = s.puzzle.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  for (const i of blanks.slice(0, 3)) await put(guests[0], i, s.answer[i]); // 出る人も少し入れてから出る
  await sleep(1200);
  const info = await sitDown(ctx, { leaver: guests[0], w, seat, keep: (s, p) => JSON.stringify([s.solved[p], s.passed?.[p]]), quiet: 1500 });
  const pad = await waitFor(w, () => document.querySelectorAll('#board .np-pad .np-key').length > 6, null, 5000);
  const view = () => q(w, () => [...document.querySelectorAll('#board .np-grid > button')].map((t) => (t.querySelector('.np-memo') ? '' : t.textContent.trim())));
  const v0 = await view();
  await shot(w, 'nanpure-seated');
  ok('4 入った人の画面に、マスと数字のボタンが出る', pad && v0.length === 36, { pad, n: v0.length });
  for (const i of blanks) await put(w, i, s.answer[i]);
  const done = await waitFor(host, (p) => window.__s.solved[p] !== null, seat, 8000);
  ok('5 全部入れると、部屋を作った人の画面でもその席が解けたことになる', done, await q(host, () => ({ solved: window.__s.solved })));
  await sleep(500);
  await shot(w, 'nanpure-solved');
  ok('6 2台の局面がそろう', await same(host, w, 9000));
  say({ 入ったときに埋まっていた空きマス: blanks.filter((i) => v0[i]).length, 空きマス: blanks.length, 結果: await q(host, () => window.__s.solved) });
  return info;
}

/* ---------- お絵描き当て: この回を降りた席に入る ---------- */

async function oekakiSit(ctx) {
  const { host, guests, ok, sleep, shot } = ctx;
  for (const p of [host, ...guests]) await grabState(p, 'oekaki');
  await startGame(ctx);
  ok('前提: 描き始めた', await waitFor(host, () => window.__s?.phase === 'draw', null, 20000));
  const w = await ctx.join('見る人');
  await grabState(w, 'oekaki');
  const seats = await Promise.all(guests.slice(0, 2).map((p) => q(p, () => window.__o.me)));
  const turn = await q(host, () => window.__s.turn);
  const li = seats[0] === turn ? 1 : 0; // 描く人でもホストでもない人が出る（当てる人がもう1人残るので、回は続く）
  const seat = seats[li];
  await leaveRoom(guests[li], sleep);
  const out = await waitFor(host, (p) => window.__s.out?.includes(p), seat, 12000);
  ok('前提: 出た人の席が、この回を降りた（回は続いている）', out && await q(host, () => window.__s.phase === 'draw'), await q(host, () => ({ out: window.__s.out, phase: window.__s.phase })));
  const btn = w.locator('#controls button', { hasText: 'の代わりに入る' });
  await btn.waitFor({ timeout: 10000 });
  await btn.click();
  const inn = await waitFor(w, (p) => window.__o?.me === p && !window.__o.watching, seat, 8000);
  ok('1 「代わりに入る」を押すと、その席に入る', inn);
  await sleep(500);
  const see = () => q(w, () => { const f = document.querySelector('#board form'); const n = [...document.querySelectorAll('#board *')].find((e) => !e.children.length && e.textContent.trim() === '次の回から答えられます'); const v = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; return { 一言: v(n), 入力欄: v(f), 回: window.__s.turn, 場面: window.__s.phase }; });
  const a = await see();
  await waitFor(w, () => ![...document.querySelectorAll('.toast-it')].some((e) => e.getClientRects().length > 0 && Number(getComputedStyle(e).opacity) > 0.05), null, 9000); // お知らせが一言に重なるので、消えてから撮る
  await shot(w, 'oekaki-seated');
  ok('2 「次の回から答えられます」と出て、答えの入力欄は出ない', a.一言 && !a.入力欄 && a.場面 === 'draw', a);
  // 次の回へ（描く人があきらめる）。入った人が描く番なら、もう1回進める
  const pages = { [turn]: null };
  for (const p of [host, guests[1 - li], w]) pages[await q(p, () => window.__o.me)] = p;
  let t = turn;
  for (let i = 0; i < 2; i++) {
    await q(pages[t], () => window.__o.onMove({ t: 'giveup', k: window.__s.dn }));
    const next = await waitFor(host, (t) => window.__s.turn > t && window.__s.phase === 'draw', t, 20000);
    if (!next) break;
    t = await q(host, () => window.__s.turn);
    if (t !== seat) break;
    await sleep(600);
  }
  ok('前提: 入った人が当てる側の回になった', t !== turn && t !== seat, { t, seat, turn });
  await sleep(600);
  const b = await see();
  ok('3 次の回では一言が消えて、答えの入力欄が出る', !b.一言 && b.入力欄, b);
  await w.fill('#board form input', 'ねこ');
  await w.press('#board form input', 'Enter');
  ok('4 入った人の答えが、部屋を作った人の画面に届く', await waitFor(host, (p) => window.__s.chat.some((c) => c.p === p && c.text === 'ねこ') || window.__s.correct.includes(p), seat, 6000), await q(host, () => window.__s.chat));
  await shot(w, 'oekaki-next');
  say({ 入った回: a, 次の回: b, 席: seat, 描く人: turn });
  return { a, b };
}

/* ---------- 決着の帯の間に待合室へ（ヨット） ---------- */

async function yachtAway(ctx) {
  const { host, guests, ok, sleep, shot, timeLeft, overTime } = ctx;
  const g = guests[0];
  // ゲストの画面で鳴った音のファイルを書き留める（音を読み込む前に包む。unverified-1223.mjs の somen-gold と同じ）
  await g.addInitScript(() => {
    const abUrl = new WeakMap(), bufUrl = new WeakMap(), ab0 = Response.prototype.arrayBuffer, dec0 = BaseAudioContext.prototype.decodeAudioData, st0 = AudioBufferSourceNode.prototype.start;
    window.__snd = [];
    Response.prototype.arrayBuffer = async function () { const b = await ab0.call(this); abUrl.set(b, this.url); return b; };
    BaseAudioContext.prototype.decodeAudioData = function (b, ...r) { const u = abUrl.get(b); return dec0.call(this, b, ...r).then((x) => { if (u) bufUrl.set(x, u); return x; }); };
    AudioBufferSourceNode.prototype.start = function () { window.__snd.push([performance.now(), (bufUrl.get(this.buffer) ?? '').split('/').pop()]); return st0.apply(this, arguments); };
  });
  await g.reload();
  await g.waitForSelector('#dock button:has-text("準備OK")', { timeout: 15000 });
  await sleep(800);
  for (const p of [host, g]) { await grabState(p, 'yacht'); await armStamp(p); }
  await startGame(ctx);
  const on = await Promise.all([host, g].map((p) => waitFor(p, () => !!window.__s?.pl && !!window.__o, null, 15000)));
  ok('前提: 2台とも始まった', on.every(Boolean), on);
  await sleep(2600);
  // 目は種と席と回から決まる（yacht.js の rollDice と同じ式）。最後の回に3回振って作れる役を先に調べ、その欄だけを最後まで空けておく
  for (const p of [host, g]) {
    await q(p, async () => {
      const { mulberry32 } = await import(new URL('js/games/util.js', location.href).href);
      const { scoreOf } = await import(new URL('js/games/yacht.js', location.href).href);
      const s = window.__s, me = window.__o.me, LAST = 11;
      const roll = (k) => { const rng = mulberry32((s.seed ^ Math.imul(me + 1, 0x9e3779b1) ^ Math.imul(LAST * 4 + k + 1, 0x85ebca6b)) >>> 0); return Array.from({ length: 5 }, () => 1 + Math.floor(rng() * 6)); };
      const [a, b, c] = [roll(1), roll(2), roll(3)], bits = (n) => Array.from({ length: 5 }, (_, i) => !!(n >> i & 1));
      let best = null;
      for (let x = 0; x < 32; x++) for (let y = 0; y < 32; y++) {
        const k2 = bits(x), k3 = bits(y), d2 = a.map((v, i) => (k2[i] ? v : b[i])), d3 = d2.map((v, i) => (k3[i] ? v : c[i]));
        for (let cat = 7; cat <= 11; cat++) if (scoreOf(cat, d3) > 0 && (!best || cat > best.cat)) best = { cat, k2, k3 };
      }
      window.__plan = best;
      window.__go = false; // 最後の手（役を書く）は合図まで待つ
      const none = [false, false, false, false, false];
      window.__auto = setInterval(() => {
        const s = window.__s, o = window.__o;
        if (!s || !o?.canMove || window.__G.result(s)) return;
        const x = s.pl[o.me], r = s.round, sig = `${r}:${x.rolls}:${x.sheet.filter((v) => v !== null).length}`;
        if (window.__sig === sig && performance.now() - window.__sigAt < 1500) return; // 同じ手を続けて送らない
        let m = null;
        if (r < LAST) m = x.rolls === 0 ? { t: 'roll', r, k: 1, keep: none } : { t: 'score', r, cat: x.sheet.findIndex((v, i) => v === null && i !== best?.cat) };
        else if (x.rolls < 3) m = { t: 'roll', r, k: x.rolls + 1, keep: [none, best?.k2 ?? none, best?.k3 ?? none][x.rolls] };
        else if (window.__go) m = { t: 'score', r, cat: x.sheet.findIndex((v) => v === null) };
        if (m) { window.__sig = sig; window.__sigAt = performance.now(); o.onMove(m); }
      }, 100);
    });
  }
  const plan = await q(host, () => window.__plan);
  ok('前提: 部屋を作った人が、最後の回に役を作れる', !!plan, plan);
  const last = await waitFor(host, () => window.__s.round === 11 && window.__s.pl[window.__o.me].rolls === 3, null, Math.max(5000, timeLeft() - 30000));
  if (!last) { overTime('最後の回まで'); return {}; }
  await q(g, () => { window.__go = true; }); // ゲストが先に書き終える
  await waitFor(host, () => window.__s.pl.every((x, i) => i === window.__o.me || x.sheet.every((v) => v !== null)), null, 10000);
  await sleep(1800); // ゲストの役の帯が消えるまで
  // ゲストの画面: 決着の帯が出てから 0.3秒で「🏠 待合室へ」を押し、そのあとの判子・紙吹雪・待合室のままかを描き替えごとに見張る
  await q(g, () => {
    window.__aw = { cut: null, press: null, lobby: null, stamp: null, conf: null, back: false, text: null };
    const t0 = performance.now(), w = window.__aw;
    const tick = () => {
      const now = performance.now(), c = document.querySelector('.cut-fx');
      if (w.cut === null && c && window.__G.result(window.__s)) { w.cut = now; w.text = c.textContent; }
      if (w.cut !== null && w.press === null && now - w.cut >= 300) {
        const d = document.querySelector('details.play-menu'); if (d && !d.open) d.open = true;
        const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '🏠 待合室へ');
        if (b) { w.press = now; w.stampBefore = !!document.querySelector('.end-stamp'); b.click(); }
      }
      const lobby = document.getElementById('screen-play').classList.contains('in-lobby');
      if (w.press !== null && w.lobby === null && lobby) w.lobby = performance.now();
      if (w.lobby !== null && !lobby) w.back = true;
      if (w.stamp === null && document.querySelector('.end-stamp')) w.stamp = now;
      if (w.conf === null && document.querySelector('.confetti')) w.conf = now;
      if (now - t0 < 20000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await q(host, () => { window.__cutAt = null; new MutationObserver(() => { if (window.__cutAt === null && document.querySelector('.cut-fx')) window.__cutAt = performance.now(); }).observe(document.body, { childList: true }); window.__go = true; });
  await waitFor(g, () => window.__aw.lobby !== null, null, 10000);
  await shot(g, 'yacht-lobby-early');
  await sleep(3500);
  await shot(g, 'yacht-lobby');
  const v = await q(g, () => { const w = window.__aw, r = (t) => (t === null ? null : Math.round(t - w.cut)); return { 帯の字: w.text, 押した: r(w.press), 待合室に替わった: r(w.lobby), 押す前に判子: w.stampBefore, 判子: r(w.stamp), 紙吹雪: r(w.conf), 盤へ戻った: w.back, 帯の前に鳴った音: window.__snd.filter(([t]) => t < w.cut).length, 帯のあとの音: window.__snd.filter(([t]) => t >= w.cut).map(([t, n]) => `${Math.round(t - w.cut)}:${n}`) }; });
  const h = await q(host, () => ({ 判子: window.__stamp, 帯から判子まで: window.__stampAt && window.__cutAt ? Math.round(window.__stampAt - window.__cutAt) : null }));
  say({ ゲスト: v, 部屋を作った人: h, 役: plan?.cat });
  ok('前提: 決着の手の帯が出て、部屋を作った人の画面では帯のあとに判子が出た', !!v.帯の字 && !!h.判子 && h.帯から判子まで > 700, { v, h });
  ok('前提: 帯の間（1秒より前）に待合室へ替わった', v.待合室に替わった !== null && v.待合室に替わった < 950 && !v.押す前に判子, v);
  ok('1 待合室へ移ったあと、判子と紙吹雪が出ない', v.判子 === null && v.紙吹雪 === null, v);
  ok('前提: ゲストの画面で音が鳴っている（決着の前）', v.帯の前に鳴った音 > 5, v.帯の前に鳴った音);
  ok('2 勝ち負けの音が鳴らない', !v.帯のあとの音.some((x) => /:(win|lose|draw_game)\./.test(x)), v.帯のあとの音);
  ok('3 待合室の画面のまま', !v.盤へ戻った);
  return { v, h };
}

/* ---------- 見せ場の途中で待合室へ（大喜利・せりあい・神経衰弱・ババ抜き） ---------- */

// 人3人の1つの部屋で、4つのゲームを順に遊ぶ。ゲスト1が、見せ場（遅れて描き直す予約が残っている間）に待合室へ移り、前の盤が描き戻されないかを描き替えごとに見張る
const AWAY = {
  oogiri: { name: '大喜利', rules: [], when: (s) => s.phase === 'shown' }, // 発表が終わる時刻の描き直し
  seri: { name: 'せりあい', rules: [], when: (s, o, M) => { const r = s.last?.round ?? null; if (!('r' in M)) M.r = r; return r !== null && r !== M.r; } }, // 札を開き終わる時刻の描き直し
  memory: { name: '神経衰弱', rules: ['show=short', 'size=24'], when: (s) => s.open.length === 2 }, // はずれの2枚を裏に戻す描き直し
  babanuki: { name: 'ババ抜き', rules: ['peek=on'], when: (s, o) => s.peek && o.names[s.turn] === 'ホスト' }, // 引く人がつまんだ札の知らせ
};
async function awayFour(ctx) {
  const { host, guests, ok, sleep, shot, pages, timeLeft, overTime } = ctx;
  const g = guests[0], got = {};
  const list = Object.keys(AWAY).filter((id) => !process.env.AWAY_ONLY || process.env.AWAY_ONLY.split(',').includes(id));
  for (const [i, id] of list.entries()) {
    const A = AWAY[id];
    if (timeLeft() < 25000) { overTime(`${list.slice(i).join('・')} を始めるまで`); break; }
    if (id !== ctx.game || i) { // ゲームを変える（対局の途中なので、確かめの小窓が出れば「する」側を押す）
      await q(host, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); [...document.querySelectorAll('button')].find((b) => b.textContent.includes('ゲームを変える') && !b.closest('.invite-pop'))?.click(); });
      await host.waitForSelector('.picker-pop:not(.closing) [data-id]');
      await q(host, (id) => document.querySelector(`.picker-pop:not(.closing) [data-id="${id}"]`).click(), id);
      await sleep(500);
      await q(host, () => document.querySelector('.leave-pop:not(.closing) .invite-actions button:not(.primary)')?.click());
      for (const p of pages) await waitFor(p, () => document.getElementById('screen-play').classList.contains('in-lobby'), null, 10000);
      await sleep(700);
      for (const r of ruleEvals(id, A.rules)) await host.evaluate(r.eval);
    }
    for (const p of pages) { await q(p, () => { window.__s = null; window.__o = null; }); await grabState(p, id); }
    await startGame(ctx);
    const on = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__s && !!window.__o, null, 15000)));
    ok(`前提: ${A.name}が3台で始まった`, on.every(Boolean), on);
    await sleep(2600);
    // ゲスト1は「🏠 待合室へ」を押して、確かめの小窓を開けたままにしておく（大喜利は、答えを書いて投票してから）
    const write = async () => { for (const p of pages) await q(p, () => { const s = window.__s, o = window.__o; if (window.__G.id !== 'oogiri' || !o?.canMove) return; if (s.phase === 'write' && !s.said?.[o.me]) o.onMove({ t: 'ans', q: s.q, text: `答え${o.me}` }); }); };
    if (id === 'oogiri') {
      for (let k = 0; k < 40 && !await q(g, () => window.__s.phase === 'vote'); k++) { await write(); await sleep(400); } // 書く場面は画面ごとに少しずれて始まるので、そろうまで繰り返す
      await q(g, () => { const m = window.__G.cpu(window.__s, window.__o.me); if (m) window.__o.onMove(m); });
      await sleep(400);
    }
    await q(g, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); });
    await g.locator('button', { hasText: /^🏠 待合室へ$/ }).first().click();
    await g.waitForSelector('.leave-pop:not(.closing) button', { timeout: 5000 });
    await q(g, (src) => {
      const when = new Function('s', 'o', 'M', `return (${src})(s, o, M)`), G = window.__G, M = {}, me = (window.__awNo = (window.__awNo ?? 0) + 1);
      const w = window.__aw = { at: null, lobby: null, renders: 0, late: 0, seen: [] };
      if (!G.__aw) {
        const r0 = G.render, s0 = G.onStream;
        G.render = function (root) { if (window.__aw?.lobby && root?.isConnected) window.__aw.renders++; return r0.apply(this, arguments); };
        if (s0) G.onStream = function () { if (window.__aw?.lobby) window.__aw.late++; return s0.apply(this, arguments); };
        G.__aw = true;
      }
      if (!window.__awSt) { // ゲームの「盤がまだあるか」を見る遅れの描き直しが、待合室へ移ったあとに走った数
        const st = window.setTimeout;
        window.__awSt = true;
        window.setTimeout = function (fn, ms, ...a) {
          if (typeof fn !== 'function' || !/root\.isConnected/.test(Function.prototype.toString.call(fn))) return st.call(window, fn, ms, ...a);
          return st.call(window, () => { if (window.__aw?.lobby) window.__aw.late++; return fn(); }, ms);
        };
      }
      const tick = () => {
        if (window.__awNo !== me) return;
        const lobby = document.getElementById('screen-play').classList.contains('in-lobby');
        if (w.at === null && window.__s && when(window.__s, window.__o, M)) {
          const b = [...document.querySelectorAll('.leave-pop button')].find((x) => x.textContent.trim() === '待合室へ');
          if (b) { b.click(); w.at = performance.now(); } else w.noPop = true;
        }
        if (w.at !== null && w.lobby === null && lobby) w.lobby = performance.now();
        if (w.lobby !== null) {
          const board = document.getElementById('board'), key = `${board.className}|${lobby ? '待合室' : '盤'}|戻るボタン${[...document.querySelectorAll('#screen-play button')].some((b) => b.textContent.includes('対局の画面に戻る')) ? 'あり' : 'なし'}`;
          if (w.seen.at(-1)?.[1] !== key) w.seen.push([Math.round(performance.now() - w.lobby), key]);
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, A.when.toString());
    // 見せ場が来るまで、ほかの2人が打つ（小窓を開けている間も、ゲスト1の番なら画面から手を送る）
    const t0 = Date.now();
    let gone = false;
    while (!gone && Date.now() - t0 < 25000) {
      for (const p of pages) if (!(id === 'babanuki' && p === host)) await auto(p);
      gone = await q(g, () => window.__aw.lobby !== null);
      if (!gone && id === 'babanuki' && !(await q(g, () => window.__s && window.__o.names[window.__s.turn] === 'ホスト'))) await auto(host);
      await sleep(200);
    }
    ok(`前提: ${A.name}の見せ場でゲスト1が待合室へ移った`, gone, await q(g, () => ({ aw: window.__aw, s: JSON.stringify(window.__s).slice(0, 300) })));
    if (!gone) continue;
    if (id === 'babanuki') { await sleep(300); await host.locator('#board .bb-backs .pcard.usable').first().click({ position: { x: 8, y: 20 }, timeout: 5000 }); }
    await sleep(id === 'oogiri' ? 6000 : 3200);
    const v = await q(g, () => ({ late: window.__aw.late, renders: window.__aw.renders, seen: window.__aw.seen, wait: Math.round(window.__aw.lobby - window.__aw.at) }));
    await shot(g, `away-${id}`);
    got[id] = v;
    ok(`${A.name}: 遅れて来る描き直しが、待合室へ移ったあとに来ていた`, v.late > 0, v);
    ok(`${A.name}: 前の盤が描き戻されず、待合室のまま`, v.renders === 0 && v.seen.length === 1 && v.seen[0][1] === 'board lobby|待合室|戻るボタンあり', v);
  }
  say(got);
  return got;
}

/* ---------- 待合室の人数とチーム（ためてビーム・玉入れ） ---------- */

const lobbyOf = (p) => q(p, () => {
  const li = [...document.querySelectorAll('#board li[data-m], #board li[data-cpu]')].filter((x) => x.offsetParent !== null && x.dataset.team !== undefined);
  const go = [...document.querySelectorAll('#dock button')].find((b) => b.textContent.includes('始める'));
  const team = Object.fromEntries(li.map((x) => [x.dataset.m ?? x.dataset.cpu, Number(x.dataset.team)]));
  return { 人: li.filter((x) => x.dataset.m).length, CPU: li.filter((x) => x.dataset.cpu).length, 赤: li.filter((x) => x.dataset.team === '0').length, 白: li.filter((x) => x.dataset.team === '1').length, 始める: go ? !go.disabled : null, team, 名前: Object.fromEntries(li.map((x) => [x.dataset.m ?? x.dataset.cpu, x.innerText.replace(/\s+/g, ' ').trim().slice(0, 16)])) };
});

async function beamEven(ctx) {
  const { host, ok, sleep, shot, timeLeft } = ctx;
  const rows = [];
  const look = async (label, want) => {
    await waitFor(host, (n) => document.querySelectorAll('#board li[data-m][data-team]').length === n, want, 8000);
    await ctx.readyAll();
    await waitFor(host, () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('始める') && !b.disabled), null, 5000);
    const v = await lobbyOf(host);
    rows.push([label, v.人, v.CPU, v.赤, v.白, v.始める]);
    ok(`${label}: 人${want}人＋CPU が偶数で、赤と白が同じ数、始めるが押せる`, v.人 === want && (v.人 + v.CPU) % 2 === 0 && v.赤 === v.白 && v.赤 + v.白 === v.人 + v.CPU && v.始める === true, v);
    return v;
  };
  await look('1人', 1);
  const gs = [];
  for (let n = 2; n <= 4; n++) { gs.push(await ctx.join(`人${n}`)); await look(`${n}人目が入った`, n); }
  await shot(host, 'beam-lobby-4');
  await leaveRoom(gs[2], sleep);
  ctx.guests.splice(ctx.guests.indexOf(gs[2]), 1);
  const v3 = await look('1人抜けて3人', 3);
  await shot(host, 'beam-lobby-3');
  const same3 = await Promise.all(gs.slice(0, 2).map(lobbyOf));
  ok('ゲストの待合室も同じ顔ぶれと組', same3.every((x) => JSON.stringify(Object.entries(x.team).sort()) === JSON.stringify(Object.entries(v3.team).sort())), { v3: v3.team, same3: same3.map((x) => x.team) });
  if (timeLeft() < 25000) return { rows };
  // CPU を足して6人にして始める（味方が2人いると、だれをかばうかを選ぶ）
  for (let i = 0; i < 3 && (await lobbyOf(host)).赤 < 3; i++) { await host.click('[data-keep="cpu-plus"]'); await sleep(500); }
  const v6 = await look('CPU を足した', 3);
  ok('CPU を足しても偶数のまま、3人ずつになる', v6.赤 === 3 && v6.白 === 3, v6);
  const all = [host, ...gs.slice(0, 2)];
  for (const p of all) await grabState(p, 'tamebeam');
  await startGame(ctx);
  await Promise.all(all.map((p) => waitFor(p, () => !!window.__s && !!window.__o, null, 15000)));
  await sleep(3500); // 始まりの席の紹介とチーム分けの札（.team-intro）が出て消えるまで
  await Promise.all(all.map((p) => waitFor(p, () => !!document.querySelector('.tb-choice') && !document.querySelector('.team-intro'), null, 9000)));
  await sleep(400);
  // 3台とも「かばう」を押す（送る前の、相手を選ぶ所まで）
  for (const p of all) await p.locator('.tb-choice', { hasText: 'かばう' }).click({ timeout: 5000 });
  await sleep(400);
  const play = await Promise.all(all.map((p) => q(p, () => ({
    n: window.__s.n, me: window.__o.me, names: window.__o.names, 札: [...document.querySelectorAll('.tb-player')].map((x) => (x.classList.contains('tbm-team0') ? '赤' : '白')).join(''),
    見出し: document.querySelector('.tb-pick .cc-hand-head')?.textContent ?? null,
    相手: [...document.querySelectorAll('.tb-choice')].map((b) => [...b.childNodes].filter((x) => x.nodeName !== 'SMALL').map((x) => x.textContent).join('').trim()), // 名前だけ（下の小さな「ため 0」を除く）
  }))));
  const plain = (x) => x.replace(/[^\p{L}\p{N}ー]/gu, '');
  ok('始めると、3人ずつの2チームになる', play.every((x) => x.n === 6 && [...x.札].filter((c) => c === '赤').length === 3), play);
  ok('「かばう」を押すと、味方の2人の名前だけが並ぶ（3台とも）', play.every((x) => {
    const mates = x.names.filter((_, q) => q !== x.me && q % 2 === x.me % 2).map(plain).sort();
    return x.見出し === 'だれをかばう？' && JSON.stringify(x.相手.filter((c) => c !== 'やめる').map(plain).sort()) === JSON.stringify(mates) && mates.length === 2;
  }), play);
  await shot(gs[0], 'beam-cover');
  // 暗い色の組での赤と白の札（字と地の明るさの差も測る）
  const dark = {};
  for (const skin of ['yoru', 'sumi', 'hoshi']) {
    await q(gs[0], (k) => { document.documentElement.dataset.skin = k; }, skin);
    await sleep(500);
    dark[skin] = await q(gs[0], () => {
      const rgb = (c) => (c.match(/[\d.]+/g) ?? []).map(Number), lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      return [0, 1].map((t) => { const e = document.querySelector(`.tbm-tag${t}`); if (!e) return null; const cs = getComputedStyle(e), f = lum(rgb(cs.color)), b = lum(rgb(cs.backgroundColor)); return { 字: e.textContent, 色: cs.color, 地: cs.backgroundColor, 差: Number(((Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05)).toFixed(2)) }; });
    });
    await gs[0].evaluate(() => window.scrollTo(0, 0));
    await shot(gs[0], `beam-${skin}`);
  }
  say({ 待合室: rows, 対局: play.map((x) => ({ me: x.me, 札: x.札, 相手: x.相手 })), 暗い色: dark });
  return { rows };
}

async function teamSwap(ctx) {
  const { host, guests, ok, sleep, shot, pages } = ctx;
  await waitFor(host, () => document.querySelectorAll('#board li[data-m][data-team]').length === 3, null, 8000);
  await sleep(500);
  const key = (v) => JSON.stringify(Object.entries(v.team).sort());
  const three = async () => { const t = Date.now(); let v; do { v = await Promise.all(pages.map(lobbyOf)); if (v.every((x) => key(x) === key(v[0]))) break; await sleep(200); } while (Date.now() - t < 3000); return v; };
  const v0 = await three();
  ok('前提: 3台とも同じ組から始まる', v0.every((x) => key(x) === key(v0[0])) && v0[0].人 === 3 && v0[0].CPU >= 1, v0.map((x) => x.team));
  const ids = Object.keys(v0[0].team), humans = ids.filter((x) => !/^cpu/.test(x)), cpu = ids.find((x) => /^cpu/.test(x));
  const chip = (id) => host.locator(`#board li[data-team]${/^cpu/.test(id) ? `[data-cpu="${id}"]` : `[data-m="${id}"]`}`);
  const swap = async (a, b, label, name) => {
    const was = (await lobbyOf(host)).team;
    if (!await host.locator('.team-swapping').count()) await host.locator('.team-acts button', { hasText: '入れ替える' }).click();
    await chip(a).click({ position: { x: 12, y: 12 } });
    await sleep(150);
    await chip(b).click({ position: { x: 12, y: 12 } });
    await sleep(700);
    const v = await three(), now = v[0].team;
    const only = ids.every((x) => (x === a ? now[x] === was[b] : x === b ? now[x] === was[a] : now[x] === was[x]));
    ok(`${label}: 押した2人だけが入れ替わる`, was[a] !== was[b] && only, { was, now, a, b });
    ok(`${label}: ゲスト2人の画面も同じ組になる`, v.every((x) => key(x) === key(v[0])), v.map((x) => x.team));
    await shot(host, `${name}-host`);
    await shot(guests[0], `${name}-guest`);
    return v;
  };
  // 1 人どうし（組の違う2人） 2 人と CPU（組の違う人）
  const t0 = v0[0].team, a = humans[0], b = humans.find((x) => t0[x] !== t0[a]) ?? null;
  if (b) await swap(a, b, '1 人どうし', 'swap1'); else ok('前提: 組の違う人がいる', false, t0);
  const t1 = (await lobbyOf(host)).team;
  await swap(humans.find((x) => t1[x] !== t1[cpu]), cpu, '2 人と CPU', 'swap2');
  const fin = (await lobbyOf(host)).team, names = (await lobbyOf(host)).名前;
  // 始めたあとの組（席の番号の偶数が赤・奇数が白）
  const myId = async (p) => q(p, () => document.querySelector('#board li.me[data-m], #board li[data-m].you')?.dataset.m ?? null);
  const mine = await Promise.all(pages.map(myId));
  for (const p of pages) await grabState(p, 'tamaire');
  await startGame(ctx);
  await Promise.all(pages.map((p) => waitFor(p, () => !!window.__s && !!window.__o, null, 15000)));
  await sleep(1200);
  await shot(guests[0], 'swap-play');
  const play = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, names: window.__o.names }))));
  // 待合室の名前の札から、名前ごとの組を作って比べる
  const label = { ホスト: null, ゲスト1: null, ゲスト2: null };
  for (const [id, n] of Object.entries(names)) for (const k of Object.keys(label)) if (n.includes(k)) label[k] = fin[id];
  const nm = ['ホスト', 'ゲスト1', 'ゲスト2'];
  ok('3 始めたあとの組も、待合室で入れ替えた組と同じ（3台とも）', play.every((x, i) => label[nm[i]] !== null && x.me % 2 === label[nm[i]]), { label, play, fin, names, mine });
  say({ はじめ: t0, 入れ替えたあと: fin, 名前: names, 始めたあとの席: play.map((x) => x.me) });
  return { t0, fin };
}
