// 2026-12-29 の小さな直しの確かめ（node tools/probes/fix1229-logic.mjs。画面なし。10秒ほど）。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で、本物の main.js と本物のゲームを動かす。1行ずつ OK / NG を出し、NG があれば終了コード 1。
//   見た目（色・はみ出し・折り返し・横画面での送り）は、本物のブラウザの fix1229-two.mjs。
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { El, clock, advance, fire, stat, $, $$, tick, boot, openRoom, net, rootDoc, mq } from './tenken1224-i-dom.mjs';
globalThis.Option ??= class extends El { constructor(t, v) { super('option'); this.textContent = t; this.value = v; } };

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${more}`}`); };
let x0 = 29;
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const played = globalThis.__fxplayed = [];
registerHooks({ load(url, ctx, next) {
  if (!url.startsWith('file:') || !url.split('?')[0].endsWith('/app/js/sound.js')) return next(url, ctx);
  const src = fs.readFileSync(fileURLToPath(url), 'utf8');
  const out = src.replace('export function play(name, vol = 1) {', (m) => m + ' globalThis.__fxplayed.push([name, performance.now()]);');
  if (out === src) throw new Error('sound.js の play が見つからない');
  return { format: 'module', source: out, shortCircuit: true };
} });

const D = await boot();
const S = await openRoom(D, 'yubisuma', { cpus: 2 });
const ME = S.myId;
const rulesOf = (id, over = {}) => ({ ...Object.fromEntries((D.GAMES[id].settings ?? []).map((x) => [x.key, x.def])), ...over });
let round = 7000;
function put(id, { order = [ME, 'h1', 'h2'], rules = {}, seed = 5, moves = [] } = {}) { // 自分はゲスト（部屋を作った人は h9）
  Object.assign(S, { gameId: id, isHost: false, cpuKeys: {}, members: ['h9', 'h1', 'h2', ME], names: { ...S.names, h9: 'えま', h1: 'あおい', h2: 'いつき', [ME]: 'ぼく' }, order, pick: order.slice(), moves: moves.slice(), seed,
    round: round += 1, shownKey: null, lobbyView: false, review: null, watchId: null, away: [], undo: 0, behindAt: 0 });
  S.rules = { ...S.rules, [id]: rulesOf(id, rules) };
  for (const p of S.members) S.seen[p] = Date.now();
  D.render();
}
const go = async (ms, by = 50) => { for (let t = 0; t < ms; t += by) { advance(Math.min(by, ms - t), { frames: true }); await null; } };
const show = (moves) => { S.moves = moves.slice(); D.render(); };
const press = (b) => { fire(b, 'pointerdown', { pointerType: 'touch' }); fire(b, 'pointerup', { pointerType: 'touch' }); fire(b, 'click'); };
const say = (from, msg) => { const c = net.clients.filter((x) => !x.dead).at(-1); c.emit('message', c.topic, JSON.stringify({ from, ...msg })); };
const stateMsg = (over = {}) => ({ type: 'state', gameId: S.gameId, round: S.round, first: 0, seed: S.seed, order: S.order, cpus: 0, moves: S.moves, members: S.members, names: S.names, rules: S.rules, u: 0, ...over });
const hide = (on) => { rootDoc.visibilityState = on ? 'hidden' : 'visible'; rootDoc.hidden = on; fire(rootDoc, 'visibilitychange'); };

/* ---------- 始め直した対局の1回目に、前に選びかけた印が残らない ---------- */
for (const [id, name, sel, rules] of [
  ['seri', 'せりあい', '.sr-card', {}], ['kaidan', 'じゃんけん階段', '.kd-choice', {}], ['acchi', 'あっち向いてホイ', '.ac-choice', {}], ['yubisuma', '指スマ', '.ys-choice', {}],
]) {
  put(id, { rules }); await go(4000, 100);
  const b = $$('#board ' + sel).find((x) => !x.disabled);
  press(b); await go(100);
  const on = $$('#board ' + sel + '.on').length === 1 || S.moves.length === 1; // 押すとすぐ決まる遊びでは、押した手が入ったこと
  put(id, { rules, seed: 6 }); await go(4000, 100);
  ok(`${name}: 始め直した対局に、前に選んだ印が残らない`, on && $$('#board ' + sel).length > 0 && $$('#board ' + sel + '.on').length === 0, `前 ${on} あと ${$$('#board ' + sel + '.on').length}`);
}
{
  const mv = [0, 1, 2].map((p) => ({ t: 'act', p, r: 1, a: 'charge' }));
  put('tamebeam', { moves: mv }); await go(4000, 100);
  const aim = () => /をだれに撃つ？/.test($('#board').textContent);
  const b = $$('#board button').find((x) => /^⚡/.test(x.textContent.trim()) && !x.disabled);
  if (b) press(b); await go(100);
  const on = aim();
  put('tamebeam', { moves: mv, seed: 6 }); await go(4000, 100);
  ok('ためてビーム: 始め直した対局に、選びかけの技が残らない', on && !aim(), `前 ${on} あと ${aim()} ${$('#board').textContent.slice(-120)}`);
}

/* ---------- あっち向いてホイの音 ---------- */
{
  const J = [{ t: 'pick', p: 0, r: 1, v: 'g' }, { t: 'pick', p: 1, r: 1, v: 'c' }, { t: 'pick', p: 2, r: 1, v: 'c' }];
  const hoi = (a, b, c) => [{ t: 'pick', p: 0, r: 2, v: a }, { t: 'pick', p: 1, r: 2, v: b }, { t: 'pick', p: 2, r: 2, v: c }];
  for (const [what, order, last, want] of [['当てた人', [ME, 'h1', 'h2'], hoi('u', 'u', 'l'), 'correct'], ['向かされた人', ['h1', ME, 'h2'], hoi('u', 'u', 'l'), 'wrong'], ['だれも当たらない回', [ME, 'h1', 'h2'], hoi('u', 'd', 'l'), 'pop']]) {
    put('acchi', { order, moves: [...J, ...last.slice(0, 2)] }); await go(4000, 100);
    const t0 = clock.t; show([...J, ...last]);
    let band = null;
    for (let t = 0; t < 3000; t += 20) { if (band === null && /^ホイ！ ./.test($('#board .ys-last').textContent)) band = clock.t - t0; if (t === 400) D.render(); await go(20, 20); }
    const snd = played.filter(([n, at]) => at >= t0 && ['correct', 'wrong', 'pop'].includes(n)).map(([n, at]) => [n, at - t0]);
    const hit = snd.filter(([n]) => n === want).at(-1);
    ok(`あっち向いてホイ: 当たり・外れの音は、輪と文が出るときに1回（${what}）`, band > 1000 && hit && Math.abs(hit[1] - band) <= 20 && snd.filter(([n]) => n !== 'pop').length === (want === 'pop' ? 0 : 1), JSON.stringify({ band, snd }));
  }
  mq.reduce = true;
  put('acchi', { moves: [...J, ...hoi('u', 'u', 'l').slice(0, 2)] }); await go(4000, 100);
  const t0 = clock.t; show([...J, ...hoi('u', 'u', 'l')]); await go(3000, 50);
  const snd = played.filter(([n, at]) => at >= t0 && n === 'correct').map(([, at]) => at - t0);
  ok('あっち向いてホイ: 動きを減らす設定では、その場で1回だけ鳴る', snd.length === 1 && snd[0] <= 20, JSON.stringify(snd));
  mq.reduce = false;
}

/* ---------- テーブルクロス引き: 動きを減らす設定の決着 ---------- */
{
  const g = D.GAMES.cloth, order = [ME, 'h1'];
  put('cloth', { order }); const s0 = D.replay(S);
  let s = s0; const mv = [];
  while (!g.result(s)) { const p = g.turn(s); const m = { ...g.cpu(s, p), p }; if (!g.canAct(g.apply(s, m), 0) && !g.canAct(g.apply(s, m), 1)) m.res = m.res.map((r) => [r[0], r[1], 0]); s = g.apply(s, m); mv.push(m); } // 最後の引きは必ず点が入る形にする（0点だと、動きの途中かどうかが点の札で分からない）
  const chips = () => $$('#board .pt-score').map((e) => parseInt(e.textContent, 10)).join();
  for (const reduce of [false, true]) {
    mq.reduce = reduce;
    put('cloth', { order, seed: reduce ? 8 : 7, moves: mv.slice(0, -1) }); // 種を変える（同じだと前の盤を使い回し、引きを見せ終わったことになる）
    await go(9000, 50);
    show(mv); await go(40, 20);
    const at = chips(), done = at === s.scores.join(), hold = $('#board [data-end-hold]')?.dataset.endHold ?? null;
    if (reduce) ok('テーブルクロス引き: 動きを減らす設定では、決着の引きが判子と一緒に最後の形で出る', done, `${at} / ${s.scores}`);
    else ok('テーブルクロス引き: ふつうの設定では、今までどおり引く動きを見せて判子を待たせる', Number(hold) > 1000 && !done, `${hold} ${at}`);
  }
  mq.reduce = false;
}

/* ---------- 裏から戻った直後 ---------- */
{
  const g = D.GAMES.daifugo;
  put('daifugo', { order: [ME, 'h1', 'h2'] }); await go(4000, 100);
  const mv = [];
  let st = D.replay(S);
  while (g.turn(st) !== 0) { const p = g.turn(st), m = { ...g.cpu(st, p, rulesOf('daifugo')), p }; st = g.apply(st, m); mv.push(m); }
  show(mv); await go(2000, 100);
  const can = () => D.canMove(g, D.replay(S), null);
  const before = can();
  hide(true); clock.t += 60000; hide(false);
  const back = can();
  const mine = { ...g.cpu(st, 0, rulesOf('daifugo')) };
  const n = S.moves.length; D.onBoardMove(mine);
  ok('裏から戻った直後は、ホストの一覧が届くまで札を出せない', before && !back && S.moves.length === n, JSON.stringify({ before, back, n, now: S.moves.length }));
  await go(300, 20);
  const tags = () => $$('#board .cc-tag').filter((e) => e.textContent === '応答なし').length;
  const t1 = tags(), bar1 = $('#presence-text').textContent;
  ok('裏から戻った直後に「応答なし」が付かない', t1 === 0 && !/応答がありません/.test(bar1), `${t1} ${bar1}`);
  say('h9', stateMsg({ moves: S.moves }));
  ok('ホストの state が届いたら、すぐ打てる', can(), String(S.behindAt));
  await go(4000, 100); // 自分の合図は戻り、ほかの人の合図はまだ
  ok('自分の通信が戻って数秒のあいだも「応答なし」が付かない', tags() === 0, String(tags()));
  await go(50000, 250); // ほかの人は、ずっと合図が無い
  ok('本当に合図が途切れた人には「応答なし」が付く', tags() >= 2 && /応答がありません/.test($('#presence-text').textContent), `${tags()} ${$('#presence-text').textContent}`);
  hide(true); clock.t += 60000; hide(false); await go(11000, 100);
  const still = can(); await go(2000, 100);
  ok('ホストの返事が無いままなら、12秒で打てるように戻る', !still && can(), `${still} ${can()}`);
  // 同時に動くゲームは止めない
  put('hitblow'); await go(3000, 100);
  hide(true); clock.t += 60000; hide(false);
  ok('同時に動くゲーム（ヒット＆ブロー）は、戻った直後も止めない', D.canMove(D.GAMES.hitblow, D.replay(S), null));
}

/* ---------- 低い画面で、盤まで1回だけ送る ---------- */
for (const [id, name, sel] of [['tsunagi', '数字つなぎ', 'svg.tg-board'], ['hitofude', '一筆書き', 'svg.ft-board'], ['iraira', 'イライラ棒', 'svg.irb-fig'], ['fukuwarai', '福笑い', '.fw-board']]) {
  const g = D.GAMES[id];
  let n = 0; globalThis.scrollBy = () => { n += 1; };
  put(id, {}); const r = g.referee(D.replay(S)); // 1問目を始める合図
  const box = El.prototype.getBoundingClientRect;
  El.prototype.getBoundingClientRect = () => ({ left: 0, top: 200, width: 300, height: 700, right: 300, bottom: 900, x: 0, y: 200 });
  await go(500, 50); const wait = n;
  show([{ ...r.move, p: -1 }]); await go(600, 20);
  const first = n, shown = !!$('#board ' + sel);
  D.render(); await go(600, 20); D.render(); await go(600, 20);
  El.prototype.getBoundingClientRect = box;
  ok(`${name}: 問題が始まったときに1回だけ、盤まで送る`, shown && wait === 0 && first === 1 && n === 1, JSON.stringify({ shown, wait, first, n }));
}

ok('例外が出ない', stat.errs.length === 0, stat.errs.map((e) => String(e?.stack ?? e).slice(0, 300)).join('\n'));
console.log(bad ? `NG ${bad}件` : 'fix1229-logic OK');
process.exit(bad ? 1 : 0);
