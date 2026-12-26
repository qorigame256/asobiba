// 2026-12-24 の点検の直し（組 B）を、画面に出さないブラウザで見る（node tools/run-checks.mjs tools/probes/tenken1224-b-two.mjs）。部屋は作った人と CPU だけ。
//   yaji-undo   … 矢印の盤: 待ったで戻して別の矢印を回しても、「ゴールまで」の数が最初から数え上がる
//   hasami-undo … はさみ将棋: かくれ大将ありでは「待った」が出ない
//   nim-tally   … 石取り3人: 「勝ち！」の判子が出た人は、部屋の成績でも勝ちに数えられる
import { kit, q, waitFor, startGame, grabState, armStamp } from '../probe-kit.mjs';

export const checks = {
  'yaji-undo': { game: 'yajirushi', args: ['--guests', '0'], max: 90 },
  'hasami-undo': { game: 'hasami', args: ['--guests', '0', '--rule', 'king=on'], max: 90 },
  'nim-tally': { game: 'nim', args: ['--guests', '0', '--cpus', '2'], max: 120 },
};
export default kit({ 'yaji-undo': yajiUndo, 'hasami-undo': hasamiUndo, 'nim-tally': nimTally });

const myTurn = (p) => waitFor(p, () => window.__o?.canMove && !window.__G.result(window.__s), null, 20000);
const undoBtn = (p) => q(p, () => [...document.querySelectorAll('#controls button')].filter((b) => b.textContent.includes('待った')).length);

async function yajiUndo({ host, ok, sleep, shot }) {
  await grabState(host, 'yajirushi');
  await startGame({ host, readyAll: async () => {}, sleep });
  // 数え上がりが出る k 番目の回し方を打ち、出てすぐの --ago（ms。負の遅れ）を返す
  const rot = (k) => q(host, (k) => {
    const s = window.__s, G = window.__G, list = [];
    for (let c = 0; c < s.arrows.length; c++) { const n = G.apply(s, c); if (n && G.info(n).includes('kw-up')) list.push(c); } // 手はマスの番号（その矢印を回す）
    if (!list[k]) return { none: list.length };
    window.__o.onMove(list[k]);
    const e = document.querySelector('#status .kw-up');
    return { ply: window.__s.ply, ago: e ? parseFloat(e.style.getPropertyValue('--ago')) : null };
  }, k);
  await myTurn(host);
  const a = await rot(0);
  await sleep(1800);
  await myTurn(host);
  ok('1 CPU が打って自分の番に戻ると「待った」が出る', await undoBtn(host) > 0);
  await host.click('#controls button:has-text("待った")');
  await waitFor(host, (ply) => window.__s.ply === ply - 1 && window.__o.canMove, a.ply, 8000);
  const b = await rot(1);
  await shot(host, 'yaji-undo');
  ok('2 打ち直した手でも最初から数え上がる', a.ply === b.ply && Math.abs(a.ago) < 300 && Math.abs(b.ago) < 300, { a, b });
  return { a, b };
}

async function hasamiUndo({ host, ok, sleep, shot }) {
  await grabState(host, 'hasami');
  await startGame({ host, readyAll: async () => {}, sleep });
  for (let i = 0; i < 3; i++) {
    await myTurn(host);
    await q(host, () => { const s = window.__s, G = window.__G; if (s.king?.[s.turn] === null) { window.__o.onMove({ king: s.board.indexOf(s.turn) }); return; } window.__o.onMove(G.cpu(s, s.turn, { cpu: 'weak' })); });
    await sleep(300);
  }
  await myTurn(host);
  await shot(host, 'hasami-undo');
  const ply = await q(host, () => window.__s.ply);
  ok('1 かくれ大将ありでは「待った」が出ない', ply >= 2 && await undoBtn(host) === 0, { ply });
  return { ply };
}

async function nimTally({ host, ok, sleep, shot, timeLeft, overTime }) {
  await grabState(host, 'nim');
  await armStamp(host);
  await startGame({ host, readyAll: async () => {}, sleep });
  const over = () => q(host, () => !!window.__s && !!window.__G.result(window.__s));
  while (timeLeft() > 0 && !(await over())) {
    await q(host, () => { if (window.__o?.canMove && !window.__G.result(window.__s)) window.__o.onMove(window.__G.cpu(window.__s, window.__o.me, { cpu: 'strong' })); });
    await sleep(400);
  }
  if (!(await over())) return overTime('決着まで');
  await waitFor(host, () => !!window.__stamp, null, 15000);
  await sleep(1500);
  await shot(host, 'nim-tally');
  const r = await q(host, () => ({ stamp: window.__stamp, me: window.__o.me, res: window.__G.result(window.__s), chips: [...document.querySelectorAll('#status .res-chip')].map((e) => e.textContent) }));
  ok('2 勝ちなら部屋の成績でも1勝になる', r.chips.includes('あなた 1勝') === (r.stamp === '勝ち！'), r);
  return r;
}
