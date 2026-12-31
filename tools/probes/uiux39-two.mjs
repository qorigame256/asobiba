// UI・UX の39回目（2026-12-28）を、人2人の部屋で確かめる（node tools/run-checks.mjs tools/probes/uiux39-two.mjs。2本同時で1分ほど）。
//   wait-kaijo … 説明書の行の消し込み・待つ人に見えるほかの人の爆弾・結果の棒 ／ see-iromizu … お手本の人だけに見える色水・まねた／ちがうの判子
// 闇鍋のボタンとかべ置きレースの盤のずれは tools/probes/ideas64-two.mjs の nioi-yaminabe・gate-kabe が見る。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

export const checks = {
  'wait-kaijo': { game: 'kaijo', args: ['--rule', 'level=easy', '--cpus', '2'], max: 120 },
  'see-iromizu': { game: 'iromizu', args: ['--rule', 'author=on', '--cpus', '1'], max: 150 },
};
export default kit({ 'wait-kaijo': kaijo, 'see-iromizu': iromizu });
const wide = (p) => q(p, () => document.documentElement.scrollWidth <= innerWidth);
async function begin(ctx) {
  const all = [ctx.host, ...ctx.guests];
  for (const p of all) { await grabState(p, ctx.game); if (process.env.SKIN) await q(p, (k) => { document.documentElement.dataset.skin = k; }, process.env.SKIN); }
  await startGame(ctx);
  for (const p of all) await waitFor(p, () => !!window.__s, null, 10000);
  return all;
}

const mod = (p) => q(p, () => window.__s.qs[window.__s.q][document.querySelectorAll('.kjo-bomb .kjo-lamps i.on').length]);
async function solve(p) {
  const m = await mod(p);
  if (m.t === 'wire') await p.click(`.kjo-wire >> nth=${m.ans}`);
  if (m.t === 'button') { for (let i = 0; i < m.ans; i++) await p.click('.kjo-push'); await p.click('.kjo-row button:has-text("決定")'); }
  if (m.t === 'keys') for (const x of m.ans) await p.click(`.kjo-key >> nth=${m.keys.indexOf(x)}`);
  if (m.t === 'sw') { for (const [i, v] of m.ans.entries()) if (v !== m.start[i]) await p.click(`.kjo-sw >> nth=${i}`); await p.click('.kjo-row button:has-text("決定")'); }
}
async function miss(p) {
  const m = await mod(p);
  if (m.t === 'wire') await p.click(`.kjo-wire >> nth=${(m.ans + 1) % m.wires.length}`);
  if (m.t === 'button') { for (let i = 0; i < (m.ans === 1 ? 2 : 1); i++) await p.click('.kjo-push'); await p.click('.kjo-row .primary'); }
  if (m.t === 'keys') await p.click(`.kjo-key >> nth=${m.keys.indexOf(m.ans[1])}`);
  if (m.t === 'sw') await p.click('.kjo-row .primary');
}
async function kaijo(ctx) {
  const { ok, shot, sleep } = ctx;
  const [a, b] = await begin(ctx);
  for (const p of [a, b]) await waitFor(p, () => document.querySelector('.kjo-mod button'), null, 15000);
  await sleep(2600); // 席の紹介の演出が消えるまで
  let rows = false;
  for (let i = 0; i < 2; i++) {
    if (!rows && (await mod(a)).rows) {
      rows = true;
      await a.click('.kjo-man li >> nth=0');
      await a.click('.kjo-man li >> nth=1');
      await a.click('.kjo-man li >> nth=1'); // もう一度押すと戻る
      const off = () => q(a, () => [...document.querySelectorAll('.kjo-man li')].map((x) => (x.classList.contains('off') ? 1 : 0)).join(''));
      ok('1 押した行だけ消し込まれ、もう一度押すと戻る', /^10+$/.test(await off()), await off());
      ok('2 ほかの人の説明書には付かない', await q(b, () => !document.querySelector('.kjo-man li.off')));
      await shot(a, 'kaijo-off');
    }
    await solve(a);
    if (i === 0) { await sleep(500); ok('3 次の仕掛けの説明書には、前の印が残らない', await q(a, () => !document.querySelector('.kjo-man li.off'))); }
  }
  if (!rows) ok('1 線かボタンの仕掛けが出なかったので、消し込みは見ていない（流し直す）', false);
  await waitFor(a, () => document.querySelector('.kjo-minis'), null, 5000);
  ok('4 待つ人に、ほかの全員の爆弾が出る・解いている人には出ない', (await q(a, () => document.querySelectorAll('.kjo-mini').length === window.__s.n - 1)) && (await q(b, () => !document.querySelector('.kjo-mini'))));
  const g = await q(b, () => window.__o.me);
  const seat = await q(a, (g) => window.__s.left.map((_, p) => p).filter((p) => p !== window.__o.me).indexOf(g), g);
  const read = () => q(a, (k) => { const e = document.querySelectorAll('.kjo-mini')[k]; return { c: Number(e.querySelector('.kjo-clock').textContent), on: e.querySelectorAll('.on').length }; }, seat);
  const v0 = await read(), own = await q(b, () => Number(document.querySelector('.kjo-clock').textContent));
  ok('5 小さい時計が、その人の画面の時計と1秒以内で合う', Math.abs(v0.c - own) <= 1, { v0, own });
  await q(a, () => { document.querySelector('.kjo-mini').__same = 1; });
  await miss(b);
  await sleep(700);
  const v1 = await read();
  ok('6 まちがえると、見ている画面でも10秒減る', v0.c - v1.c >= 10 && v0.c - v1.c <= 13, { v0, v1 });
  await solve(b);
  ok('7 1つ解くと灯りが1つ付く', await waitFor(a, (k) => document.querySelectorAll('.kjo-mini')[k].querySelectorAll('.on').length === 1, seat, 4000));
  ok('8 部品は作り直していない・横にはみ出さない', (await q(a, () => document.querySelector('.kjo-mini').__same === 1)) && (await wide(a)));
  await shot(a, 'kaijo-wait');
  await sleep(500);
  await solve(b);
  ok('9 解除すると緑の枠と点', await waitFor(a, (k) => { const e = document.querySelectorAll('.kjo-mini')[k]; return e.classList.contains('safe') && Number(e.querySelector('.kjo-clock').textContent) > 0; }, seat, 4000));
  await waitFor(a, () => window.__s.phase === 'shown' && document.querySelector('.kjo-bars'), null, 60000);
  await sleep(1500);
  await shot(a, 'kaijo-bars');
  const r = await q(a, () => ({
    pts: window.__s.last.pts, head: document.querySelector('.kjo-who').textContent,
    rows: [...document.querySelectorAll('.kjo-bar')].map((x) => ({ p: Number(x.querySelector('em').textContent.replace(/[^0-9]/g, '')), w: [...x.querySelectorAll('i')].reduce((t, i) => t + parseFloat(i.style.width), 0), miss: !!x.querySelector('.miss'), me: x.classList.contains('me') })),
  }));
  ok('10 棒は点の多い順・全員が端まで', r.rows.map((x) => x.p).join() === r.pts.slice().sort((x, y) => y - x).join() && r.rows.every((x) => Math.abs(x.w - 100) < 0.1), r);
  ok('11 まちがえていない自分の棒に赤が無い・見出しは残した秒数', r.rows.find((x) => x.me).miss === false && r.head.startsWith('いちばん秒数を残したのは'), r.head);
  ok('12 横にはみ出さない', await wide(a));
}

async function iromizu(ctx) {
  const { ok, shot, sleep } = ctx;
  const all = await begin(ctx);
  const drop = async (p, name, n) => { for (let i = 0; i < n; i++) { await p.click(`.im-paint:has-text("${name}")`); await sleep(120); } };
  for (const p of all) await waitFor(p, () => window.__s.phase === 'make', null, 15000);
  for (const p of all) { await drop(p, '赤', 2); await drop(p, '黄', 2); await p.click('.cc-actions button:has-text("お手本にする")'); }
  let seen = 0;
  for (let k = 0; k < 3 && seen < 1; k++) {
    for (const p of all) await waitFor(p, (k) => window.__s.phase === 'open' && window.__s.q === k, k, 40000);
    const by = await q(all[0], () => window.__s.authors[window.__s.q]);
    const i = (await q(all[0], () => window.__o.me)) === by ? 0 : (await q(all[1], () => window.__o.me)) === by ? 1 : -1;
    if (i < 0) { for (const p of all) { await drop(p, '赤', 1); await p.click('.cc-actions button:has-text("これで決定")'); } continue; }
    seen += 1;
    const a = all[i], b = all[1 - i], g = await q(b, () => window.__o.me);
    const at = await q(a, (g) => window.__s.mix.map((_, p) => p).filter((p) => p !== window.__o.me).indexOf(g), g);
    ok('1 お手本の人にだけ、作っている全員の色水が見える', (await q(a, () => document.querySelectorAll('.im-all .im-cup').length === window.__s.n - 1)) && (await q(b, () => !document.querySelector('.im-all'))));
    const col = () => q(a, (n) => getComputedStyle(document.querySelectorAll('.im-all .im-liquid')[n]).backgroundColor, at);
    const c0 = await col();
    await drop(b, '青', 3);
    await sleep(1400);
    const c1 = await col(), mine = await q(b, () => getComputedStyle(document.querySelector('.im-glass.mine .im-liquid')).backgroundColor);
    ok('2 1滴ごとに色が変わり、作っている人の画面と同じ色になる', c0 !== c1 && c1 === mine, { c0, c1, mine });
    await shot(a, 'iromizu-see');
    await b.click('.cc-actions button:has-text("これで決定")');
    ok('3 決めた人に ✔', await waitFor(a, (n) => document.querySelectorAll('.im-all .im-label')[n].textContent.includes('✔'), at, 4000));
    ok('4 横にはみ出さない', await wide(a));
    for (const p of all) await waitFor(p, () => window.__s.phase === 'shown', null, 40000);
    await sleep(1300);
    await shot(b, 'iromizu-stamp');
    const r = await q(b, (by) => ({ s: [...document.querySelectorAll('.im-stamp')].map((x) => x.classList.contains('ng')), me: [...document.querySelectorAll('.im-all .im-cup')].find((x) => x.textContent.includes('あなた')).querySelector('.im-stamp').textContent, why: document.querySelector('.im-why').textContent, pts: window.__s.last.pts[by], n: window.__s.n }), by);
    const ng = r.s.filter(Boolean).length;
    ok('5 まねできなかった人に「ちがう」、お手本の下の人数と点が合う', r.s.length === r.n - 1 && r.me === 'ちがう' && r.why === `まねできない人 ${ng}人 → +${r.pts}点` && r.pts === Math.min(3, ng), r);
    ok('6 横にはみ出さない', await wide(b));
  }
  if (!seen) ok('人がお手本の回が来た', false);
}
