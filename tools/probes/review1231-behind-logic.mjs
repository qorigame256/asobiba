// 2026-12-31 の見直しの直しの確かめ（node tools/probes/review1231-behind-logic.mjs。画面なし・10秒ほど。test-logic.mjs からも流れる）。
//   1・2: 裏から戻って、ホストの手の一覧が届くまで打てない間の印 o.behind（main.js の fallBehind）。選びかけ・書きかけ・挑戦の途中が残り、押しても捨てられるボタンが残らず、裏にいる間に手が進んでいたら捨てる。
//   1の2: ホストの一覧に入っていない自分の手を、1回だけ送り直す（main.js の unheardMoves。2027-01-01）。
//   3: 七並べの並べ替え・ジョーカーが次の対局に残らない ／ 4: 風船を CPU が代わりに決めた回の数 ／ 5: かるた・兵の振り分けの時間切れ ／ 6: 人狼・ワードウルフ・ウミガメ・王様ゲームの名前の字。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で、本物の main.js と本物のゲームを動かす。自分はゲストで、ホストの知らせは台本が送る。1行ずつ OK / NG を出し、NG があれば終了コード 1。
//   本物の部屋で裏へ3.4秒回るのは review1231-behind.mjs。壊す確認の計画は tools/break-plans/review1231-behind.json。
import fs from 'node:fs';
import { El, clock, advance, fire, has, stat, $, $$, boot, openRoom, net, rootDoc } from './tenken1224-i-dom.mjs';
globalThis.Option ??= class extends El { constructor(t, v) { super('option'); this.textContent = t; this.value = v; } };

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
let x0 = 31;
const reseed = (v) => { x0 = v >>> 0; };
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const D = await boot();
const S = await openRoom(D, 'yubisuma', { cpus: 2 });
const ME = S.myId;
const rulesOf = (id, over = {}) => ({ ...Object.fromEntries((D.GAMES[id].settings ?? []).map((x) => [x.key, x.def])), ...over });
let round = 9000;
let last = null; // 最後に盤へ渡した局面と描き方
const calls = []; // ゲームが onMove に渡した手（main.js が捨てた分も）
function spy(id) {
  const g = D.GAMES[id];
  if (g.__spy) return;
  g.__spy = true;
  const orig = g.render;
  g.render = function (root, s, o) {
    if (o.onMove.spied) return orig.call(this, root, s, o); // ゲームの中の描き直し
    last = { s, o };
    const onMove = (m) => { calls.push(m); return o.onMove(m); };
    onMove.spied = true;
    return orig.call(this, root, s, { ...o, onMove });
  };
}
const NAMES = { h9: 'えま', h1: 'あおい', h2: 'いつき', h3: 'うみ', h4: 'おと', h5: 'かい', [ME]: 'ぼく' };
function put(id, { order = [ME, 'h1', 'h2'], rules = {}, seed = 5, moves = [], away = [] } = {}) { // 自分はゲスト（部屋を作った人は h9）
  spy(id);
  Object.assign(S, { gameId: id, isHost: false, cpuKeys: {}, members: [...new Set(['h9', 'h1', 'h2', ...order.filter((x) => x !== ME), ME])], names: { ...S.names, ...NAMES }, order, pick: order.slice(), moves: moves.slice(), seed,
    round: round += 1, shownKey: null, lobbyView: false, review: null, watchId: null, away, hidden: [], undo: 0, behindAt: 0 });
  S.rules = { ...S.rules, [id]: rulesOf(id, rules) };
  for (const p of S.members) S.seen[p] = Date.now();
  D.render();
}
const go = async (ms, by = 50) => { for (let t = 0; t < ms; t += by) { advance(Math.min(by, ms - t), { frames: true }); await null; } };
const press = (b) => { for (const t of ['pointerdown', 'pointerup', 'click']) fire(b, t, { pointerType: 'touch' }); };
const say = (from, msg) => { const c = net.clients.filter((x) => !x.dead).at(-1); c.emit('message', c.topic, JSON.stringify({ from, ...msg })); };
// 部屋を作った人の手の一覧が届く（つなぎ直したばかりなので、つながるまで少し進めてから）
const state = async (moves = S.moves, over = {}) => { await go(300, 20); say('h9', { type: 'state', gameId: S.gameId, round: S.round, first: 0, seed: S.seed, order: S.order, cpus: 0, moves, members: S.members, names: S.names, rules: S.rules, u: 0, away: S.away, ...over }); };
const hide = (on) => { rootDoc.visibilityState = on ? 'hidden' : 'visible'; rootDoc.hidden = on; fire(rootDoc, 'visibilitychange'); };
const leave = (ms = 5000) => { hide(true); clock.t += ms; hide(false); }; // 裏にいる間は時計だけ進み、タイマーは止まっている
const btn = (re, root = $('#board')) => root.querySelectorAll('button').find((b) => re.test(b.textContent.trim()));
// 1つのまとまり。前の版で部品が無くて止まっても、残りのまとまりは流す
const part = async (name, f) => { try { await f(); } catch (e) { ok(`${name}: 途中で止まらない`, false, String(e?.stack ?? e).slice(0, 300)); } };
const seat = (st) => { const g = D.GAMES[S.gameId]; return g.multi ? [...S.order.keys()].find((p) => g.canAct(st, p)) : g.turn(st); };
// want(局面) になるまで、全員の席を CPU の手（と、時間で進む所は進行役の手）で進めた手の一覧。1手は必ず進める。着く前に決着したら null
function until(moves, want, max = 400) {
  const g = D.GAMES[S.gameId], rules = S.rules[S.gameId], out = moves.slice();
  let st = D.replay({ ...S, moves: out });
  for (let i = 0; i < max && !(i > 0 && want(st)); i++) {
    if (g.result(st)) return null;
    const by = (p) => { const m = g.cpu(st, p, rules); return m === null || m === undefined ? null : g.multi ? { ...m, p } : m; };
    let nx = null, mv = null;
    for (const p of S.order.keys()) {
      if (nx || !(g.multi ? g.canAct(st, p) : g.turn(st) === p)) continue;
      mv = by(p); nx = mv === null ? null : g.apply(st, mv);
    }
    const f = nx ? null : g.referee?.(st);
    if (f) { mv = { ...f.move, p: -1 }; nx = g.apply(st, mv); }
    if (!nx) return null;
    st = nx; out.push(mv);
  }
  return want(st) ? out : null;
}

/* ---------- 1. main.js の印 ---------- */
{
  put('sensou'); await go(4000, 100);
  const flags = () => `${last.o.canMove}/${last.o.behind}`;
  const a = flags();
  leave(); const b = flags(), n = S.moves.length;
  D.onBoardMove({ t: 'atk', from: 0, to: 1, hand: 0 }); const kept = S.moves.length === n;
  await state(); const c = flags();
  ok('裏から戻って打てない間だけ、ゲームに behind が付く（打つのは止めたまま）', a === 'true/false' && b === 'false/true' && kept && c === 'true/false', { a, b, kept, c });
  leave(); await go(13000, 100);
  ok('ホストの返事が無いまま打てるように戻ったら、behind も消える', flags() === 'true/false', flags());

  put('sensou', { away: [ME] }); await go(4000, 100); leave();
  ok('自分の席を CPU が代わりに打っている間は、behind が付かない', S.behindAt > 0 && flags() === 'false/false', `${S.behindAt} ${flags()}`);
  put('sensou', { order: ['h1', ME, 'h2'] }); await go(4000, 100); leave();
  ok('ほかの人の番で裏から戻ったときは、behind が付かない', S.behindAt > 0 && flags() === 'false/false', `${S.behindAt} ${flags()}`);
  put('sensou', { order: ['h1', 'h9', 'h2'] }); await go(4000, 100); leave();
  ok('観戦の人には、behind が付かない', S.behindAt > 0 && flags() === 'false/false', `${S.behindAt} ${flags()}`);
  put('hitblow'); await go(3000, 100); leave();
  ok('同時に動くゲーム（ヒット＆ブロー）では、behind が付かず、そのまま打てる', S.behindAt > 0 && flags() === 'true/false', `${S.behindAt} ${flags()}`);

  put('tictactoe', { order: [ME, 'h1'], rules: { time: 10 } }); await go(3000, 100);
  const t0 = flags(); await go(11000, 100); const t1 = flags(); leave();
  ok('持ち時間が切れたあと（ホストのおまかせを待つ間）は、behind が付かない', t0 === 'true/false' && t1 === 'false/false' && S.behindAt > 0 && flags() === 'false/false', { t0, t1, now: flags(), at: S.behindAt });
}

/* ---------- 1の2. ホストの一覧に入っていない自分の手を、1回だけ送り直す（main.js の unheardMoves） ---------- */
await part('届いていなかった自分の手', async () => {
  const from = (n) => net.sent.slice(n).filter((m) => m.type === 'move'), J = JSON.stringify;
  // 部屋を作った人が裏で止まっている間に自分が答え、戻った端末で CPU が先に答えた
  put('oxquiz', { order: [ME, 'h9', 'cpu1'] }); await go(500, 100);
  S.moves = until([], (s) => s.phase === 'open'); D.render(); await go(500, 100);
  const g = D.GAMES.oxquiz, st0 = D.replay(S), [mine, cpus] = [[0, true, 2000], [2, false, 2600]].map(([p, c, ms]) => ({ t: 'ans', q: st0.q, c, ms, p }));
  const open = S.moves.slice(), a = [...open, mine], b = [...open, cpus];
  ok('（前提）○×クイズで、自分も CPU も答えられる', !!g.apply(st0, mine) && !!g.apply(st0, cpus));
  S.moves = a.slice(); D.render();
  let n = net.sent.length; await state(b); await go(400, 50);
  ok('部屋を作った人の一覧に自分の答えが無ければ、合わせたあと1回だけ送る（足してもらう）', J(S.moves) === J(b) && from(n).length === 1 && J(from(n)[0].moves) === J(a), [S.moves.length, from(n)]);
  n = net.sent.length; await state(b); await go(400, 50);
  ok('同じ一覧がもう一度届いても、送り続けない', from(n).length === 0, from(n));
  S.moves = a.slice(); n = net.sent.length; await state([...b, mine]); await go(400, 50);
  ok('順番が違うだけで自分の答えが入っていれば、送らない', S.moves.length === b.length + 1 && from(n).length === 0, from(n));
  // つなぎ直す間に部屋を作った人も答えると、手の一覧（move）が先に届いて替わり、そのあとに state が来る
  const list = async (moves) => { await go(300, 20); say('h9', { type: 'move', gameId: S.gameId, round: S.round, moves, u: 0 }); await go(20, 20); };
  const soon = async (wait, back = b) => { S.moves = a.slice(); S.unsaid = null; await list(b); const swapped = J(S.moves) === J(b), n0 = net.sent.length; await go(wait, 100); await state(back); await go(400, 50); return { swapped, sent: from(n0) }; };
  let v = await soon(100);
  ok('作った人の一覧が先に届いて自分の答えが消えても、続けて届く state のときに1回だけ送る', v.swapped && v.sent.length === 1 && J(v.sent[0].moves) === J(a), v);
  n = net.sent.length; await state(b); await go(400, 50);
  ok('そのあとの state では、もう送らない', from(n).length === 0, from(n));
  v = await soon(100, [...b, mine]);
  ok('state に自分の答えが入っていれば、送らない', v.swapped && v.sent.length === 0, v);
  v = await soon(4000);
  ok('一覧が進んでいなければ、少しあとの state でも送る', v.swapped && v.sent.length === 1, v);
  v = await soon(100, [...b, { p: -1, t: 'close' }]);
  ok('控えたあとに一覧が進んでいたら、送り直さない（断られた手が、あとの局面で勝手に打たれない）', v.swapped && v.sent.length === 0, v);
  S.moves = a.slice(); S.unsaid = null; await list(b); S.round += 1; n = net.sent.length; await state(b); await go(400, 50); S.round -= 1;
  ok('次の対局になっていたら、送り直さない', from(n).length === 0, from(n));
  S.unsaid = null; S.moves = a.slice(); n = net.sent.length; await list(b);
  ok('手の一覧が届いただけでは、送り返さない', from(n).length === 0, from(n));
  S.unsaid = null;
  S.order = ['h1', 'h9', 'cpu1']; S.moves = a.slice(); n = net.sent.length; await state(b); await go(400, 50);
  ok('観戦の人は送らない', J(S.moves) === J(b) && from(n).length === 0, from(n));
});

/* ---------- 2. 選びかけが残り、押しても捨てられるボタンが無い ---------- */
const at = (sel) => $$('#board ' + sel);
const on = (sel, cls) => at(sel).map((e, i) => (e.classList.contains(cls) ? i : -1)).filter((i) => i >= 0).join();
const text = (sel) => at(sel).map((e) => e.textContent).join('｜');
const write = (t, v) => { if (!t) return; t.value = v; t.focus(); fire(t, 'input'); };
// 見たい配りになる種
const dealt = (id, rules, want, from = 1) => { for (let seed = from; seed < 900; seed++) if (want(D.GAMES[id].init(3, seed, { rules: rulesOf(id, rules), prev: null, cpus: [] }))) return seed; throw new Error(`${id}: 見たい配りが無い`); };
// 盤の中の押せる物を1つずつ押し、手を送ろうとした物を返す（打てない間は送っても捨てられる）。押して選びかけが変わったら、始めから作り直す
async function pressAll(begin, shown) {
  const dead = [], was = shown();
  for (let i = 0; i < 90; i++) {
    const e = [...$('#board').walk()].filter((x) => !x.disabled && has(x, 'click', 'change', 'pointerdown', 'pointerup'))[i];
    if (!e) break;
    const n = calls.length;
    if (e.localName === 'select') { e.querySelectorAll('option').forEach((x, k) => { x.selected = k === 1; }); fire(e, 'change'); } else press(e);
    if (calls.length > n) dead.push(`${e.getAttribute('class')}「${e.textContent.slice(0, 12)}」`);
    if (shown() !== was) await begin();
  }
  return dead;
}
const NUM = /^[rygb]\d$/;
const seen = (e) => e.style.visibility !== 'hidden' && !e.disabled;
const stones = () => (btn(/^やめる$/) ? `${on('.nim-stone', 'sel')}/${on('.nim-pile', 'picking')}/${text('.nim-actions button')}` : '');
const nim = (kind, rules, pick) => ({ name: `石取り（${kind}）`, id: 'nim', rules, pick, shown: stones, send: () => at('.nim-actions button').filter((b) => /(取る|分ける)$/.test(b.textContent)) });
const colors = (kind, rules, want, pick, send) => ({ name: `いろあわせ（${kind}）`, id: 'colors', rules, seed: dealt('colors', rules, (s) => s.turn === 0 && want(s.hands[0], s)), pick, shown: () => text('.cc-picker'), send: () => at(send) });
const fits = (s, c) => c[0] === s.color || c[1] === s.discard.at(-1)[1];
const pair = (h, s) => h.find((c, i) => NUM.test(c) && fits(s, c) && h.some((d, j) => j !== i && NUM.test(d) && d[1] === c[1]));
const PICKS = [
  { name: '戦争', id: 'sensou', pick: () => press(at('.ss-hand.usable')[0]), shown: () => on('.ss-hand', 'selected'), send: () => at('.ss-hand.target') },
  { name: 'ペンギンの氷割り', id: 'koori', pick: () => { press(at('button.koori-cell')[2]); press(at('button.koori-cell')[7]); }, shown: () => on('.koori-cell', 'sel'), send: () => at('.cc-actions button'), hint: '「たたく」で決める' },
  { name: 'シーソーにのせる', id: 'seesaw', pick: () => press(at('.ss-hit')[3]), shown: () => on('.ss-spot', 'sel'), send: () => at('.cc-actions button'), hint: 'もう一度押すとのせる' },
  { name: '海賊のたる', id: 'taru', rules: { pick: 'choose' }, pick: () => { at('.tr-hole').filter(seen)[0].click(); at('.tr-hole').filter(seen)[2].click(); }, shown: () => on('.tr-hole', 'sel'), send: () => at('.cc-actions button') },
  { name: 'かべ置きレース', id: 'kabe', order: [ME, 'h1'], pick: () => { press(btn(/^🧱/)); fire(at('.kw-grid')[0], 'click', { clientX: 150, clientY: 150 }); }, shown: () => at('.kw-wall.ghost').map((e) => e.style.cssText).join(), send: () => at('.kw-bar button').filter((b) => /^ここに置く/.test(b.textContent)) },
  nim('1つの山', {}, () => press(at('.nim-stone.playable')[1])),
  nim('3つの山・分ける', { heaps: 3, split: true }, () => press(at('.nim-stone.playable')[1])),
  nim('残りを隠す', { hide: true }, () => press(btn(/^2個$/))),
  nim('3つの山・残りを隠す', { heaps: 3, hide: true }, () => { press(at('.nim-hpile.playable')[1]); press(btn(/^2個$/)); }),
  colors('色選び', {}, (h) => h.filter((c) => c === 'W').length === 1, () => press(at('.cc-hand .k-W.playable')[0]), '.cc-pick'),
  colors('まとめ出し', { multi: true }, (h, s) => pair(h, s), () => { const s = D.replay(S), i = s.hands[0].indexOf(pair(s.hands[0], s)); press(at('.cc-hand .ccard')[i]); press(at('.cc-hand .playable:not(.picked)')[0]); }, '.cc-picker .btn.primary'),
  colors('7で交換の相手', { sevenZero: true }, (h, s) => h.some((c) => NUM.test(c) && c[1] === '7' && fits(s, c)), () => press(at('.cc-hand .k-7.playable')[0]), '.cc-picker .btn.secondary'),
  { name: '王様ゲーム（命令）', id: 'ousama', seed: dealt('ousama', {}, (s) => s.kings[0] === 0), pick: () => { for (const i of [0, 1, 2]) press(at('.ou-row')[i].querySelectorAll('button')[1]); }, shown: () => text('.ou-opt.on'), send: () => at('.ou-stage button').filter((b) => /^命令する/.test(b.textContent)), again: (st) => st.phase === 'pick' && D.GAMES.ousama.turn(st) === 0 },
];
let deal = 100;
for (const c of PICKS) {
  await part(c.name, async () => {
    const begin = async () => { reseed(7); put(c.id, { order: c.order, rules: c.rules, seed: c.seed ?? (deal += 1) }); await go(4000, 100); c.pick(); await go(100); }; // 種を変える（同じだと、前に選んだ印が残っている）
    const ready = () => c.send().filter((b) => !b.disabled);
    await begin();
    const a = c.shown(), r0 = ready().length, h0 = text('.cc-log').includes(c.hint);
    leave();
    const b = c.shown(), r1 = ready().length, h1 = text('.cc-log').includes(c.hint);
    await state();
    const d = c.shown(), n = S.moves.length, h2 = text('.cc-log').includes(c.hint);
    if (c.hint) ok(`${c.name}: 打てない間は「押すと決まる」の案内を出さず、届いたら戻る`, h0 && !h1 && h2, { h0, h1, h2 });
    if (ready().length) press(ready()[0]);
    ok(`${c.name}: 裏から戻って打てない間も選びかけが残り、ホストの一覧が届いたらそのまま送れる`, a !== '' && r0 > 0 && b === a && d === a && S.moves.length === n + 1, { a, r0, b, d, sent: S.moves.length - n });
    await begin(); leave();
    const dead = await pressAll(async () => { await begin(); leave(); }, c.shown);
    ok(`${c.name}: 打てない間に、押しても捨てられるボタンが無い`, r1 === 0 && !dead.length, { r1, dead });
    await begin();
    let mv = null;
    for (let k = 0; k < 40 && !mv; k++) mv = until(S.moves, c.again ?? ((st) => seat(st) === 0)); // 離れている間に CPU が代わりに打ち、番がひと回りした
    leave(); await state(mv);
    ok(`${c.name}: 裏にいる間に手が進んでいたら、選びかけは捨てる`, last.o.canMove && S.moves.length === mv.length && c.shown() === '', { mv: mv.length, now: S.moves.length, can: last.o.canMove, shown: c.shown() });
  });
}
await part('いろあわせの宣言', async () => {
  const g = D.GAMES.colors, rules = { call: true };
  const call = () => at('.cc-call')[0]?.getAttribute('aria-pressed') ?? '無い';
  const one = () => at('.cc-hand .playable').find((e) => !/k-W/.test(e.className));
  const begin = async (seed) => { reseed(7); put('colors', { rules, seed }); await go(4000, 100); press(at('.cc-call')[0]); await go(100); };
  const s1 = dealt('colors', rules, (s) => s.turn === 0 && s.hands[0].some((c) => NUM.test(c) && fits(s, c)));
  await begin(s1); const a = call(); leave(); await state(); const b = call(); press(one());
  ok('いろあわせ: 「いろあわせ！」の宣言は、裏から戻っても残り、出す札に付く', a === 'true' && b === 'true' && S.moves.at(-1)?.call === true, { a, b, m: S.moves.at(-1) });
  await begin(s1); const mv = until(S.moves, (st) => seat(st) === 0); leave(); await state(mv); const c = call(); press(one());
  ok('いろあわせ: 裏にいる間に番がひと回りしていたら、前の番の宣言は消える', c === 'false' && S.moves.length === mv.length + 1 && !S.moves.at(-1).call, { c, m: S.moves.at(-1) });
  await begin(dealt('colors', rules, (s) => s.turn === 0 && g.apply(s, { t: 'draw', p: 0 }).turn === 0)); press(at('.cc-table .playable')[0]); await go(100);
  const drew = S.moves.at(-1)?.t; const e = call(); leave(); await state();
  ok('いろあわせ: 山から引いたあとは同じ番が続くので、宣言は残る', drew === 'draw' && e === 'true' && call() === 'true', { drew, e, now: call() });
});
await part('ウミガメのスープ', async () => {
  const box = (k) => at(`.um-act textarea[data-k="${k}"]`)[0];
  const hot = () => at('.um-act button, .um-act select, .um-fix').filter((e) => !e.disabled).length;
  put('umigame'); await go(3000, 100);
  at('.um-own')[0].open = true;
  const q = box('q'); write(q, '男が橋の上で笑った。'); const h0 = hot();
  leave();
  const kept = box('q') === q && at('.um-own')[0]?.open === true && document.activeElement === q, h1 = hot();
  write(box('a'), '友だちが下で手を振っていた。');
  await state(); const h2 = hot(), n = S.moves.length; press(at('.um-own button')[0]);
  ok('ウミガメのスープ: 自分で書いている問題の欄は、裏から戻って打てない間も閉じず、そのまま続きを書ける', kept && S.moves.length === n + 1 && S.moves.at(-1).a === '友だちが下で手を振っていた。', { kept, m: S.moves.at(-1) });
  ok('ウミガメのスープ（出題者）: 打てない間はボタンと選択欄が押せない形で、届いたら戻る', h0 > 0 && h1 === 0 && h2 === h0, { h0, h1, h2 });
  const first = [{ t: 'pick', idx: 0, p: 0 }];
  put('umigame', { order: ['h1', ME, 'h2'], seed: 6, moves: first }); await go(3000, 100);
  const t = box('ask'); write(t, '男は泣いていましたか？'); const k0 = hot();
  leave(); const same = box('ask') === t && document.activeElement === t, k1 = hot(); await state(); const k2 = hot();
  ok('ウミガメのスープ: 質問の欄も、打てない間は開いたまま。ボタンは押せない形で、届いたら戻る', same && k0 > 0 && k1 === 0 && k2 === k0, { same, k0, k1, k2 });
  leave(); await state([...first, { t: 'pass', p: 1 }]); const shut = !box('ask');
  await state([...first, { t: 'pass', p: 1 }, { t: 'pass', p: 2 }]);
  ok('ウミガメのスープ: 裏にいる間に番が過ぎていたら欄は閉じ、書いた字は次の番に残る', shut && box('ask')?.value === '男は泣いていましたか？', { shut, v: box('ask')?.value });
  put('umigame', { seed: 7, moves: [...first, { t: 'ask', text: '男は泣いた？', p: 1 }, { t: 'reply', r: 'yes', p: 0 }, { t: 'ask', text: '夜でしたか？', p: 2 }] }); await go(3000, 100);
  const f = () => `${hot()}/${at('.um-fix').filter((e) => !e.disabled).length}`;
  const f0 = f(); leave(); const f1 = f(), dead = await pressAll(async () => {}, () => ''); await state(); const f2 = f();
  ok('ウミガメのスープ: 質問に答えるボタンと「直す」も、打てない間は押せない形で、届いたら戻る', /^[1-9]\d*\/1$/.test(f0) && f1 === '0/0' && !dead.length && f2 === f0, { f0, f1, f2, dead });
});
const hideMan = (id) => { fire($(`[data-m="${id}"]`), 'click'); fire($$('.profile-pop button').find((x) => /隠す$/.test(x.textContent.trim())), 'click'); }; // 名前の札 → 「🙈 隠す」
await part('王様ゲーム', async () => {
  const seed = dealt('ousama', {}, (s) => s.kings[0] !== 0 && s.cands[0].includes('pittari')); // 10秒ぴったりで自分が指名される
  const s0 = D.GAMES.ousama.init(3, seed, { rules: rulesOf('ousama') }), told = { seed, moves: [{ t: 'order', i: 0, num: s0.nums[0][0], ch: s0.cands[0].indexOf('pittari'), lv: 1, p: s0.kings[0] }] };
  const begin = async () => { put('ousama', told); await go(3000, 100); press(btn(/^スタート/)); await go(4000); };
  await begin(); const stop = btn(/^ストップ/);
  leave(); const still = !!stop && btn(/^ストップ/) === stop;
  hideMan('h1'); await go(100); const hid = S.hidden.includes('h1') && btn(/^ストップ/) === stop;
  const n = S.moves.length; if (stop) press(stop); await go(1500); const held = S.moves.length === n; const c0 = calls.length;
  await state(); await go(500);
  const m = S.moves.at(-1);
  ok('王様ゲーム: 挑戦の途中で裏から戻っても、そのまま続く', still, text('.ou-area'));
  ok('王様ゲーム: 打てない間に「この人を隠す」を押しても、挑戦は消えない', hid, text('.ou-area'));
  ok('王様ゲーム: 打てない間に終えた結果は、ホストの一覧が届いてから1回だけ送る', held && S.moves.length === n + 1 && m.t === 'done' && calls.length === c0 + 1 && Math.abs(m.v - 9100) < 60, { held, m, calls: calls.length - c0 });
  await begin(); leave(); if (btn(/^ストップ/)) press(btn(/^ストップ/)); await go(1500); const c1 = calls.length;
  await state([...S.moves, { t: 'timeout', i: 0, ph: 'play', p: -1 }]); await go(1500);
  ok('王様ゲーム: 裏にいる間に時間切れになっていたら、前の挑戦の結果は送らない', S.moves.length === 2 && calls.length === c1, { n: S.moves.length, calls: calls.length - c1 });
  put('ousama', { ...told, away: [ME] }); await go(3000, 100); leave();
  ok('王様ゲーム: 自分の席を CPU が代わりに打っている間は、見守る画面', S.behindAt > 0 && !btn(/^スタート/), text('.ou-area'));
});

/* ---------- 3. 七並べ: 前の対局の並べ替え・選びかけが残らない ---------- */
await part('七並べ', async () => {
  const hand = () => at('.sv-hand > *').map((e) => e.dataset.fly.slice(2)).join();
  put('sevens', { seed: 1 }); await go(3000, 100);
  const was = hand(), tail = at('.sv-hand > *').at(-1), to = (x) => ({ pointerType: 'touch', clientX: x, clientY: 150 });
  fire(tail, 'pointerdown', to(280)); for (const [t, x] of [['pointermove', 200], ['pointermove', 20], ['pointerup', 20]]) fire(rootDoc.body, t, to(x)); // いちばん後ろの札をつまんで、先頭へずらす
  const moved = hand(); D.render();
  ok('七並べ: 指でずらした手札の順は、その対局の間は残る', was === D.replay(S).hands[0].join() && moved === [was.split(',').at(-1), ...was.split(',').slice(0, -1)].join() && hand() === moved, { was, moved, now: hand() });
  put('sevens', { seed: 2 }); await go(3000, 100);
  ok('七並べ: 次の対局の手札は、マークと数の順に並ぶ', hand() === D.replay(S).hands[0].join(), hand());
  const rules = { joker: true }, mine = (s) => s.turn === 0 && s.hands[0].includes('JK'), one = dealt('sevens', rules, mine);
  put('sevens', { rules, seed: one }); await go(3000, 100); press(at('.sv-hand .usable').find((e) => e.dataset.fly === 'c:JK')); const spots = at('.sv-spot').length;
  put('sevens', { rules, seed: dealt('sevens', rules, mine, one + 1) }); await go(3000, 100);
  ok('七並べ: 選びかけのジョーカーは、次の対局の同じ手番に残らない', spots > 0 && !at('.sv-spot').length, { spots, now: at('.sv-spot').length });
  const some = ['tamebeam', 'kaidan']; // 種を使う設定のときだけ持つ
  const none = Object.keys(D.GAMES).filter((id) => D.GAMES[id].multi && !D.GAMES[id].live && !some.includes(id) && /\bs\.seed\b/.test(fs.readFileSync(new URL(`../../app/js/games/${id}.js`, import.meta.url), 'utf8'))
    && D.GAMES[id].init(D.GAMES[id].minPlayers ?? 2, 77, { rules: rulesOf(id), prev: null, cpus: [] }).seed !== 77);
  ok('対局ごとの覚えの鍵に種（s.seed）を使う遊びは、どれも局面に種を持っている', !none.length, none);
});

/* ---------- 4. 風船ふくらまし: 押していた途中に、CPU が代わりに決めた ---------- */
await part('風船ふくらまし', async () => {
  const see = () => `${text('.fs-count')} ／ ${text('.fs-stop')}`;
  const begin = async () => { put('fusen', { seed: deal += 1 }); S.moves = until([], (st) => st.phase === 'open'); D.render(); await go(1000); press(at('.fs-pump')[0]); await go(100); return D.replay(S); };
  for (const burst of [false, true]) {
    const st = await begin(), pop = st.pops[st.r], was = see();
    await state([...S.moves, { t: 'stop', r: st.r, k: burst ? pop : pop - 1, p: 0 }]);
    ok(`風船ふくらまし: 途中まで押した回を CPU が代わりに決めたら、決まった数が出る（${burst ? '割れた' : '割れない'}）`, was.startsWith('1 点') && see() === (burst ? '割れた！ この回は0点 ／ 割れた…' : `${pop - 1} 点 ／ ${pop - 1}点で決めた`), { was, now: see(), pop });
  }
  const st = await begin(), open = S.moves.slice(); press(at('.fs-pump')[0]); press(at('.fs-stop')[0]);
  const k = S.moves.at(-1)?.k; S.moves = [...open, { t: 'stop', r: st.r, k: 3, p: 1 }]; D.render(); // ほかの人の手と行き違って、自分の手が一覧から落ちた
  const now = see(); await go(700);
  ok('風船ふくらまし: 自分で決めた手がまだ届いていない間は、自分の数のまま送り直す', k === 2 && now === '2 点 ／ 2点で決めた' && S.moves.at(-1).p === 0 && S.moves.at(-1).k === 2, { k, now, m: S.moves.at(-1) });
});

/* ---------- 5. ことわざかるた・兵の振り分け: 時間が切れたら押せない ---------- */
const LATE = [
  ['ことわざかるた・読み上げなし', 'karuta', { voice: false }, 800, 'button.kr-card', () => {}, { t: 'take', c: 0, ms: 900 }],
  ['ことわざかるた・読み上げあり', 'karuta', { voice: true }, 800, 'button.kr-card', () => {}, { t: 'take', c: 0, ms: 900 }],
  ['兵の振り分け', 'heitai', {}, 1000, 'button.kb-go, .kj-wrap button', () => press(btn(/^20人ずつ/)), { t: 'pick', a: [20, 20, 20, 20, 20] }],
  ['兵の振り分け・使い回し', 'heitai', { pool: true }, 1000, 'button.kb-go, .kj-wrap button', () => press(at('.ht-step').find((b) => b.textContent === '+10')), { t: 'pick', a: [20, 0, 0, 0, 0] }],
  ['兵の振り分け・決戦場', 'heitai', { kessen: true }, 1000, 'button.kb-go, .kj-wrap button', () => { press(btn(/^20人ずつ/)); press(at('button.ht-lab')[1]); }, { t: 'pick', a: [20, 20, 20, 20, 20], d: 0 }],
];
for (const [name, id, rules, grace, sel, fill, other] of LATE) {
  await part(name, async () => {
    const live = () => at(sel).filter((b) => !b.disabled && !b.closest('.cc-opps, details')), note = () => at('.cc-log').at(-1)?.textContent ?? '';
    const begin = async () => { put(id, { rules, seed: deal += 1 }); S.moves = until([], (st) => st.phase === 'open'); D.render(); await go(100); fill(); return D.GAMES[id].referee(D.replay(S)).ms - grace; }; // 受け付ける時間（ホストの締め切りは、その grace あと）
    const left = await begin(), first = note();
    await go(left - 500, 100); const n0 = live().length, go0 = id === 'karuta' || at('.kb-go')[0].disabled === false, before = note();
    await go(700); const n1 = live().length, after = note(), n = S.moves.length;
    at(sel).filter((b) => !b.closest('.cc-opps, details')).forEach(press);
    const s = D.replay(S); await state([...S.moves, { ...other, p: 1, ...(id === 'karuta' ? { q: s.q, c: s.reads[s.q], ms: 900 } : { r: s.r }) }]); // ほかの人の手が届いて作り直された
    ok(`${name}: 時間が切れたら「時間切れ！」と出て押せなくなり、作り直されてもそのまま`, n0 > 0 && go0 && before === first && n1 === 0 && after === '時間切れ！' && S.moves.length === n + 1 && !live().length && note() === '時間切れ！', { n0, go0, before, n1, after, sent: S.moves.length - n - 1, again: live().length, last: note() });
    const again = await begin(), m = S.moves.length; press(id === 'karuta' ? live()[0] : at('.kb-go')[0]); await go(again + 200, 200); // 札ごとに時間が違う
    ok(`${name}: 時間の中で決めた1回は送られ、あとで「時間切れ！」に替わらない`, S.moves.length === m + 1 && note() !== '時間切れ！', { sent: S.moves.length - m, note: note() });
  });
}

/* ---------- 6. 「この人を隠す」・入り直しで、盤の中の名前も替わる ---------- */
await part('人狼', async () => {
  const six = [ME, 'h1', 'h2', 'h3', 'h4', 'h5'], id = (q) => six[q], nameOf = (q) => NAMES[id(q)];
  const upto = (want) => { for (let k = 0; k < 60; k++) { const mv = until([], want); if (mv) return mv; } throw new Error('人狼: 見たい場面まで進まない'); };
  const act = () => text('.jr-act'), btns = () => at('.jr-act button');
  for (const [what, want] of [['投票', (st) => st.phase === 'vote' && st.alive[0]], ['夜の行動', (st) => st.phase === 'night' && st.alive[0]]]) {
    put('jinro', { order: six, seed: 3 }); S.moves = upto(want); D.render(); await go(300); // 席0は騎士
    const b0 = btns(), who = D.replay(S).alive.findIndex((v, q) => v && q > 0), was = act();
    hideMan(id(who)); await go(100);
    const same = btns().length === b0.length && b0.every((b, i) => b === btns()[i]), now = act(), n = S.moves.length; press(b0[0]);
    ok(`人狼（${what}）: 隠した人の名前は、選ぶボタンの字も替わる。ボタンは作り直さない`, was.includes(nameOf(who)) && !now.includes(nameOf(who)) && now.includes('隠した人') && same && S.moves.length === n + 1 && S.moves.at(-1).to === who, { was, now, same, m: S.moves.at(-1) });
  }
  put('jinro', { order: six, seed: 3 }); S.moves = upto((st) => st.phase === 'vote' && st.vote === 2 && st.alive[0] && st.cands.some((q) => q > 0)); D.render(); await go(300);
  const q = D.replay(S).cands.find((x) => x > 0), was = act(); hideMan(id(q)); await go(100);
  ok('人狼: 「票が並んだので…」の文の名前も替わる', /票が並んだので/.test(was) && was.includes(nameOf(q)) && !act().includes(nameOf(q)) && /票が並んだので、.*隠した人/.test(act()), { was, now: act() });
  // 投票・夜の行動を終えて待つ間の文（「隠す」では盤ごと作り直され、席の交代・名前の変更では字だけ替わる）
  for (const [what, want, mine, re] of [['投票', (st) => st.phase === 'vote' && st.alive[0], (st, to) => ({ t: 'vote', to, v: st.vote, d: st.day }), /^(.+)に投票しました。みんなを待っています…$/], ['夜の行動', (st) => st.phase === 'night' && st.alive[0], (st, to) => ({ t: 'guard', to, d: st.day }), /^(.+)を守ることにしました。朝を待っています…$/]]) {
    put('jinro', { order: six, seed: 3 }); S.moves = upto(want); const st = D.replay(S), who = st.alive.findIndex((v, k) => v && k > 0); S.moves = [...S.moves, { p: 0, ...mine(st, who) }]; D.render(); await go(300);
    const line = () => re.exec(text('.jr-act .cc-log').split('｜').at(-1))?.[1], p0 = at('.jr-act .cc-log').at(-1), a = line();
    S.names = { ...S.names, [id(who)]: 'いろは' }; D.render(); const b = line(), kept = at('.jr-act .cc-log').at(-1) === p0;
    hideMan(id(who)); await go(100);
    ok(`人狼（${what}を終えた人）: 待っている間の文の名前も、入り直し・隠すで替わる`, a === nameOf(who) && b === 'いろは' && kept && /隠した人$/.test(line()), { a, b, kept, c: line() });
  }
});
await part('王様ゲームの見出しの名前', async () => {
  const seed = dealt('ousama', {}, (s) => s.kings[0] === 1 && s.cands[0].includes('pittari')), s0 = D.GAMES.ousama.init(3, seed, { rules: rulesOf('ousama') });
  const order = (to) => [{ t: 'order', i: 0, num: s0.nums[0][to], ch: s0.cands[0].indexOf('pittari'), lv: 1, p: 1 }], head = () => text('.ou-head, .ou-reveal');
  put('ousama', { seed, moves: order(0) }); await go(3000, 100); press(btn(/^スタート/)); await go(4000);
  const stop = btn(/^ストップ/), a = head(); S.names = { ...S.names, h1: 'いろは' }; D.render(); const b = head(); hideMan('h1'); await go(100); const c = head(), kept = !!stop && btn(/^ストップ/) === stop, n = S.moves.length;
  await go(5900); press(stop); await go(1500); const m = S.moves.at(-1);
  ok('王様ゲーム: 自分の挑戦の途中で王様が入り直す・隠すと、見出しの名前が替わり、挑戦はそのまま続く', a.includes('あおい') && b.includes('いろは') && !b.includes('あおい') && /隠した人/.test(c) && !/いろは/.test(c) && kept && S.moves.length === n + 1 && m.t === 'done' && m.ok === true, { a, b, c, kept, m });
  put('ousama', { seed, moves: order(2) }); await go(3000, 100); const area = at('.ou-area')[0], d = head(); S.names = { ...S.names, h2: 'いろは' }; D.render();
  ok('王様ゲーム: ほかの人の挑戦を見ている間も、「◯番は…」の名前が替わり、様子の欄は作り直さない', /番は… いつき！/.test(d) && /番は… いろは！/.test(head()) && at('.ou-area')[0] === area, { d, now: head() });
  put('ousama', { seed }); await go(500, 100); const e = head(); S.names = { ...S.names, h1: 'いろは' }; D.render();
  ok('王様ゲーム: 命令を待つ間の「◯◯が命令を考えています…」の名前も替わる', e === '👑 あおいが命令を考えています…' && head() === '👑 いろはが命令を考えています…', { e, now: head() });
});
await part('ワードウルフ・ウミガメのスープの名前', async () => {
  const seed = dealt('wordwolf', {}, (s) => s.wolves[0] === 0);
  put('wordwolf', { seed, moves: [{ p: 0, t: 'tovote' }, { p: 0, t: 'vote', to: 1, v: 1 }, { p: 1, t: 'vote', to: 0, v: 1 }, { p: 2, t: 'vote', to: 0, v: 1 }] }); await go(5000, 100);
  const input = at('.ww-guess input')[0]; write(input, 'ねこ'); const chips = () => text('.cc-opp-name'), was = chips();
  hideMan('h1'); S.names = { ...S.names, h2: 'いろは' }; D.render(); // 1人は隠し、1人は別の名前で入り直した
  ok('ワードウルフ（当てる場面）: 名前の札の字が替わり、打っている途中の欄はそのまま', was.includes('あおい') && was.includes('いつき') && !/あおい|いつき/.test(chips()) && /隠した人/.test(chips()) && /いろは/.test(chips()) && at('.ww-guess input')[0] === input && input.value === 'ねこ', { was, now: chips() });
  put('umigame', { seed: 8 }); await go(3000, 100);
  const sel = at('.um-act select').at(-1), before = sel.textContent; at('.um-own')[0].open = true;
  hideMan('h1');
  ok('ウミガメのスープ: 「出題者を代わる」の選択欄の名前も替わり、書いている欄は閉じない', before.includes('あおいに代わってもらう') && !sel.textContent.includes('あおい') && sel.textContent.includes('隠した人に代わってもらう') && sel.isConnected && at('.um-own')[0].open, { before, now: sel.textContent });
});

ok('例外が出ない', stat.errs.length === 0, stat.errs.map((e) => String(e?.stack ?? e).slice(0, 300)).join('\n'));
console.log(bad ? `NG ${bad}件` : 'review1231-behind-logic OK');
process.exit(bad ? 1 : 0);
