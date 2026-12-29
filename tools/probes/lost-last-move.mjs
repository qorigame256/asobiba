// 最後の手（や対局の始まり）の知らせが1通届かなかったとき、5秒ごとの合図で気づいて送り直し、両方の画面がそろうかを確かめる（2026-12-24。main.js の healPeer）。
// 使い方: node tools/run-checks.mjs tools/probes/lost-last-move.mjs [名前 …]
//   lost-host  … ホストの手がゲストに届かない      lost-guest … ゲストの手がホストに届かない
//   lost-start … 対局の始まりがゲストに届かない    flood      … 見えない鬼ごっこの CPU の間を 60ms に詰めて決着まで打つ（中継サーバーが捨てた数も書き出す）
// 届かない手は、受け取る画面の JSON.parse を包んで作る（net.js は答えが空なら捨てる）。壊す確認の計画は tools/break-plans/lost-last-move.json。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const g1 = ['--guests', '1'];
export const checks = {
  'lost-host': { game: 'connect4', args: g1, max: 120 },
  'lost-guest': { game: 'connect4', args: g1, max: 120 },
  'lost-start': { game: 'connect4', args: g1, max: 120 },
  'flood': { game: 'oni', args: [...g1, '--cpus', '1'], max: 90 },
};
export default kit({ 'lost-host': (c) => lost(c, 0), 'lost-guest': (c) => lost(c, 1), 'lost-start': lostStart, flood });

// 送った・届いた知らせを window.__log に書き留め、window.__drop（1回だけ捨てる条件）に当たった知らせを捨てる
const arm = (p) => q(p, () => {
  const jp = JSON.parse, js = JSON.stringify;
  const isMsg = (v) => v && typeof v === 'object' && typeof v.from === 'string' && typeof v.type === 'string';
  const gone = new Set();
  window.__log = [];
  window.__drop = null;
  window.__dropped = 0;
  const note = (io, v) => window.__log.push({ io, at: Date.now(), type: v.type, from: v.from, n: v.moves?.length, len: js(v).length });
  JSON.stringify = function (...a) { const v = a[0]; if (isMsg(v)) { window.__me = v.from; note('out', v); } return js.apply(this, a); };
  JSON.parse = function (...a) {
    const v = jp.apply(this, a);
    if (!isMsg(v)) return v;
    note(v.from === window.__me ? 'back' : 'in', v);
    if (gone.has(String(v._n))) return null; // もう1つの中継サーバーから届いた同じ知らせも捨てる（2026-12-29）
    if (v.from !== window.__me && window.__drop?.(v)) { gone.add(String(v._n)); window.__dropped++; window.__drop = null; return null; }
    return v;
  };
});
const prep = async (ctx) => { for (const p of ctx.pages) { await arm(p); await grabState(p, ctx.game); } };
const play = (p) => q(p, () => { const s = window.__s, o = window.__o; if (!o?.canMove || window.__G.result(s)) return false; const m = window.__G.cpu(s, o.me, { level: 'weak' }); if (m == null) return false; o.onMove(m); return true; });
const turnOf = async (pages) => { for (let t = 0; t < 100; t++) { for (const [i, p] of pages.entries()) if (await q(p, () => !!window.__o?.canMove)) return i; await new Promise((r) => setTimeout(r, 100)); } return -1; };
const sends = (p, since) => q(p, (t) => window.__log.filter((x) => x.io === 'out' && x.at >= t && (x.type === 'move' || x.type === 'state')).length, since);

async function lost(ctx, who) {
  const { pages, ok, sleep } = ctx;
  await prep(ctx);
  await startGame(ctx);
  for (const p of pages) ok('前提: 始まる', await waitFor(p, () => !!window.__o, null, 15000));
  await sleep(4000); // 始まりの知らせが落ち着くまで
  if (await turnOf(pages) !== who) { ok('前提: 相手が先に打つ', await play(pages[1 - who])); ok('前提: 番が回る', await waitFor(pages[who], () => window.__o.canMove, null, 8000)); await sleep(1500); }
  const to = pages[1 - who];
  await q(to, () => { window.__drop = (v) => v.type === 'move'; });
  ok('前提: 打つ', await play(pages[who]));
  ok('前提: 相手の画面で1通だけ消える', await waitFor(to, () => window.__dropped === 1, null, 5000));
  await sleep(300);
  ok('前提: 消えた直後は番が来ない', !(await q(to, () => window.__o.canMove)));
  const t0 = Date.now(), back = await waitFor(to, () => window.__o.canMove, null, 14000), ms = Date.now() - t0;
  ok('1 相手に番が来る', back, ms);
  await sleep(1000);
  const t1 = Date.now();
  await sleep(11000); // 合図2回分
  const n = [];
  for (const p of pages) n.push(await sends(p, t1));
  ok('2 そろったあとは送り直さない', n.every((x) => x === 0), n);
  return { ms, n };
}

async function lostStart(ctx) {
  const { pages, guests, ok, sleep } = ctx;
  await prep(ctx);
  await q(guests[0], () => { window.__drop = (v) => v.type === 'state' && !!v.order; });
  await startGame(ctx);
  ok('前提: 始まりの知らせが1通消える', await waitFor(guests[0], () => window.__dropped === 1, null, 8000));
  const t0 = Date.now(), back = await waitFor(guests[0], () => !!window.__o, null, 14000), ms = Date.now() - t0;
  ok('1 ゲストの画面でも始まる', back, ms);
  await sleep(500);
  return { ms, n: pages.length };
}

async function flood(ctx) {
  const { pages, host, ok, sleep, timeLeft, overTime } = ctx;
  await prep(ctx);
  await q(host, () => { window.__G.cpuDelay = () => 60; });
  await startGame(ctx);
  for (const p of pages) ok('前提: 始まる', await waitFor(p, () => !!window.__o, null, 15000));
  const over = () => Promise.all(pages.map((p) => q(p, () => !!window.__G.result(window.__s))));
  let done = false, still = 0, longest = 0, key = '', at = Date.now();
  while (timeLeft() > 6000) {
    if ((await over()).every(Boolean)) { done = true; break; }
    for (const p of pages) await play(p);
    const k = (await Promise.all(pages.map((p) => q(p, () => JSON.stringify(window.__log.filter((x) => x.type === 'move').at(-1)?.n))))).join();
    if (k !== key) { key = k; at = Date.now(); } else { still = Date.now() - at; longest = Math.max(longest, still); if (still > 15000) break; } // 合図3回分より長く止まったら、戻らないとみて打ち切る
    await sleep(80);
  }
  const net = [];
  for (const p of pages) net.push(await q(p, () => {
    const out = window.__log.filter((x) => x.io === 'out'), back = window.__log.filter((x) => x.io === 'back');
    const per = Math.max(0, ...out.map((x) => out.filter((y) => y.at >= x.at && y.at < x.at + 1000).length));
    const moves = (io) => window.__log.filter((x) => x.io === io && x.type === 'move').slice(-8).map((x) => x.n).join(' ');
    return { out: out.length, back: back.length, perSec: per, lastOut: moves('out'), lastBack: moves('back'), lastIn: moves('in') };
  }));
  const info = { longest, net };
  console.log('中継', JSON.stringify(info));
  if (longest > 15000) ok('1 止まっても自力で続きへ進む', false, info);
  else if (!done) overTime('決着まで');
  else ok('1 止まっても自力で続きへ進む', true);
  return info;
}
