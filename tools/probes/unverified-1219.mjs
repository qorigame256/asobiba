// docs/未確認のもの.md の「2026-12-15 の Codex の点検の直しのうち、画面の中の動き」の残りを、画面に出さないブラウザで場面を作って確かめる（2026-12-19。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1219.mjs [名前 …]
//   suna-restart … 砂山崩し: 1回押したまま、砂の無い所を点の数の上限（MAX_PTS）より多くなぞってから山をなぞって離すと、手が送られて番が進む
//                  （上限で下限に届かなければ、なぞった分を捨ててはじめからなぞり直す。sunayama.js の hook の add）
//   meiro-pass   … 迷路（近道の鍵）: 鍵のマスで止まらずになぞって通り過ぎても、鍵を拾う（meiro.js の step の grab）。
//                  鍵が行き止まりのマスにある問題（約3割）は通り過ぎられないので次の問題へ進む。3問とも行き止まり（約3%）なら「前提」で落ちるので流し直す
// 壊す確認の計画は tools/break-plans/unverified-1219.json。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

export const checks = {
  'suna-restart': { game: 'sunayama', args: ['--guests', '1'], max: 240 },
  'meiro-pass': { game: 'meiro', args: ['--guests', '1', '--rule', 'key=true'], max: 240 },
};
export default kit({ 'suna-restart': sunaRestart, 'meiro-pass': meiroPass });

/* ---------- 砂山崩し ---------- */
async function sunaRestart(ctx) {
  const { host: h0, guests: g0, ok, sleep } = ctx;
  for (const p of [h0, ...g0]) await grabState(p, 'sunayama');
  await startGame(ctx);
  // 席順はまぜるので、番の来た画面を「なぞる人」にする（もう1人は見る人）
  const mine = (p) => waitFor(p, () => window.__s && window.__o?.canMove && window.__s.turn === window.__o.me, null, 8000);
  const hostFirst = await mine(h0);
  const host = hostFirst ? h0 : g0[0];
  const guests = [hostFirst ? g0[0] : h0];
  await sleep(2500); // 席の紹介の演出
  const { MAX_PTS } = await q(host, async () => { const m = await import(new URL('js/games/sunayama.js', location.href).href); return { MAX_PTS: m.MAX_PTS }; });
  const k0 = await q(host, () => window.__s.k);
  ok('前提: どちらかの画面に番が来る', await q(host, () => window.__s.turn === window.__o.me && window.__o.canMove), await q(host, () => ({ turn: window.__s.turn, me: window.__o.me })));
  const box = await host.locator('#board canvas').boundingBox();
  const gauge = () => q(host, () => ({ w: parseFloat(document.querySelector('.sy-fill').style.width) || 0, t: document.querySelector('.sy-gtext').textContent }));
  // 左下の角（砂の無い平らな地面）を、毎回ちがう点になるよう左右に往復しながら MAX_PTS より多くなぞる
  const X = (f) => box.x + box.width * f, Y = (f) => box.y + box.height * f;
  await host.mouse.move(X(0.02), Y(0.95));
  await host.mouse.down();
  const N = MAX_PTS + 120;
  for (let i = 0; i < N; i++) {
    const f = i % 36; // 1歩を絵の約3.6点ぶん空けて、続く2点が同じにならないようにする（同じ点は数えない）
    await host.mouse.move(X(0.02 + 0.01 * (f < 18 ? f : 36 - f)), Y(0.9 + 0.01 * (i % 5)));
  }
  const g1 = await gauge();
  ok('前提: 砂の無い所をなぞっている間は、すくった砂が0のまま', g1.w === 0, g1);
  ok('上限を超えてなぞっても、まだなぞれる（「もっとすくう」のまま）', g1.t === 'もっとすくう', g1);
  // 押したまま山のまん中へ動かし、下限に届くまでなぞる
  let g2 = g1;
  for (let i = 0; i < 600 && !/離すと決まる|手いっぱい|倒れた/.test(g2.t) && (await q(host, (k) => window.__s.k === k, k0)); i++) {
    const a = i * 0.37;
    await host.mouse.move(X(0.5 + 0.12 * Math.cos(a) * (0.4 + (i % 13) / 20)), Y(0.62 + 0.1 * Math.sin(a * 1.3)));
    if (i % 10 === 9) g2 = await gauge();
  }
  g2 = await gauge();
  ok('前提: 山をなぞると、下限に届く（または倒れる）', /離すと決まる|手いっぱい|倒れた/.test(g2.t) || (await q(host, (k) => window.__s.k !== k, k0)), g2);
  await host.mouse.up();
  const went = await waitFor(host, (k) => window.__s.k !== k, k0, 6000);
  const after = await q(host, () => ({ k: window.__s.k, turn: window.__s.turn, phase: window.__s.phase }));
  ok('離すと手が送られて、局面が進む', went, after);
  const gWent = await waitFor(guests[0], (k) => window.__s.k !== k, k0, 8000);
  ok('ゲストの画面でも局面が進む', gWent, await q(guests[0], () => ({ k: window.__s.k, turn: window.__s.turn })));
  return { k0, after, g1, g2 };
}

/* ---------- 迷路（近道の鍵） ---------- */
async function meiroPass(ctx) {
  const { host, guests, ok, sleep } = ctx;
  for (const p of [host, ...guests]) await grabState(p, 'meiro');
  await startGame(ctx);
  const ARROW = { U: 'ArrowUp', D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight' };
  const walkKeys = async (p, seq) => { await q(p, () => document.activeElement?.blur()); for (const d of seq) await p.keyboard.press(ARROW[d]); };
  // その問題で、スタートから鍵を通らずに歩いて行けるマスと、そこから1回なぞると鍵を通り過ぎて止まるマス（meiro.js の toward と同じ進み方をまねて探す）。
  //   鍵が行き止まりのマスにあると通り過ぎられないので、見つからなければ2人ともゴールして次の問題へ進む
  const planOf = () => q(host, async () => {
    const { stepOf, solve } = await import(new URL('js/games/meiro.js', location.href).href);
    const s = window.__s, n = s.size, mz = s.qs[s.q], key = s.kd[s.q].key;
    const way = Array(n * n).fill(null); way[0] = '';
    const qq = [0];
    for (let i = 0; i < qq.length; i++) for (const d of 'UDLR') { const t = stepOf(mz, n, qq[i], d); if (t >= 0 && t !== key && way[t] === null) { way[t] = way[qq[i]] + d; qq.push(t); } }
    const greedy = (from, tx, ty) => {
      let c = from; const cells = [];
      for (let k = 0; k < 2 * n; k++) {
        const x = c % n, y = Math.floor(c / n);
        if (x === tx && y === ty) break;
        const opts = [];
        if (tx !== x) opts.push(tx > x ? 'R' : 'L');
        if (ty !== y) opts.push(ty > y ? 'D' : 'U');
        if (Math.abs(ty - y) > Math.abs(tx - x)) opts.reverse();
        const d = opts.find((dd) => stepOf(mz, n, c, dd) >= 0);
        if (!d) break;
        c = stepOf(mz, n, c, d); cells.push(c);
      }
      return cells;
    };
    for (const from of qq) for (let t = 0; t < n * n; t++) {
      const cells = greedy(from, t % n, Math.floor(t / n));
      if (cells.includes(key) && cells.at(-1) !== key) return { q: s.q, n, key, from, keys: way[from], target: t, cells };
    }
    return { q: s.q, n, key, target: null, deg: 'UDLR'.split('').filter((d) => stepOf(mz, n, key, d) >= 0).length, solve: solve(mz, n) };
  });
  let plan = null;
  for (let tries = 0; tries < 3; tries++) {
    const open = await waitFor(host, (qn) => window.__s?.phase === 'open' && window.__s.q === qn && window.__o?.canMove, tries, 30000);
    ok(`前提: ${tries + 1}問目が始まる`, open, await q(host, () => ({ phase: window.__s?.phase, q: window.__s?.q })));
    if (!open) return { tries };
    await sleep(500);
    plan = await planOf();
    if (plan.target !== null) break;
    await walkKeys(host, plan.solve);
    await walkKeys(guests[0], plan.solve);
  }
  ok('前提: 鍵を通り過ぎて止まるなぞり方が見つかる（3問のどれかで）', plan.target !== null, plan);
  if (plan.target === null) return plan;
  await walkKeys(host, plan.keys);
  await sleep(300);
  ok('前提: なぞり始めるマスまで歩いた時点では、まだだれも鍵を持っていない', await q(host, () => window.__s.holder === null), await q(host, () => ({ holder: window.__s.holder })));
  const box = await host.locator('#board canvas').boundingBox();
  const cx = box.x + ((plan.target % plan.n) + 0.5) * (box.width / plan.n), cy = box.y + (Math.floor(plan.target / plan.n) + 0.5) * (box.height / plan.n);
  await host.mouse.click(cx, cy);
  const got = await waitFor(host, () => window.__s.holder === window.__o.me, null, 5000);
  ok('なぞって鍵のマスを通り過ぎても、鍵を拾って持ち主になる', got, await q(host, () => ({ holder: window.__s.holder, me: window.__o.me })));
  const gGot = await waitFor(guests[0], (me) => window.__s.holder === me, await q(host, () => window.__o.me), 8000);
  ok('ゲストの画面でも同じ人が鍵の持ち主になる', gGot, await q(guests[0], () => ({ holder: window.__s.holder })));
  return { plan };
}
