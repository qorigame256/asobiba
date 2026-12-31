// 爆弾解除（2026-12-28）を、2人の画面から本物の押し方で遊んで見る（node tools/run-checks.mjs tools/probes/kaijo-two.mjs。1分半ほど）。
//   kaijo-size … 仕掛けごとに、小さい画面（320x568・375x667）・横向き（740x360）・夜の色で、横にはみ出さない・押す所が画面の中にある
//   kaijo-play … むずかしいで、ホストは1回まちがえてから4つとも解く・ゲストはまちがえずに解く。時計が10秒減る・点が残りの秒数・ほかの人の画面にも同じ点・2個目は放っておくと爆発して0点
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

export const checks = { 'kaijo-play': { game: 'kaijo', args: ['--rule', 'level=hard', '--cpus', '2'], max: 260 },
  'kaijo-size': { game: 'kaijo', args: ['--guests', '0', '--rule', 'level=hard', '--cpus', '1'], max: 90 } };
export default kit({ 'kaijo-play': play, 'kaijo-size': size });

const sec = (p) => q(p, () => Number(document.querySelector('.kjo-clock')?.textContent));
export const progress = (p) => q(p, () => document.querySelectorAll('.kjo-top .kjo-lamps i.on').length);
// いまの仕掛けを、画面の部品を押して正しく解く（review1231-kaijo.mjs も使う）
export async function solve(p) {
  const n = await progress(p);
  const m = await q(p, (n) => window.__s.qs[window.__s.q][n], n);
  if (m.t === 'wire') await p.locator('.kjo-wire').nth(m.ans).click();
  if (m.t === 'button') { for (let i = 0; i < m.ans; i++) await p.click('.kjo-push'); await p.click('.kjo-row .primary'); }
  if (m.t === 'keys') for (const x of m.ans) await p.locator('.kjo-key').nth(m.keys.indexOf(x)).click();
  if (m.t === 'sw') { for (let i = 0; i < m.ans.length; i++) if (m.ans[i] !== m.start[i]) await p.locator('.kjo-sw').nth(i).click(); await p.click('.kjo-row .primary'); }
  return m.t;
}
export async function miss(p) {
  const n = await progress(p);
  const m = await q(p, (n) => window.__s.qs[window.__s.q][n], n);
  if (m.t === 'wire') await p.locator('.kjo-wire').nth((m.ans + 1) % m.wires.length).click();
  if (m.t === 'button') { for (let i = 0; i < (m.ans === 1 ? 2 : 1); i++) await p.click('.kjo-push'); await p.click('.kjo-row .primary'); }
  if (m.t === 'keys') await p.locator('.kjo-key').nth(m.keys.indexOf(m.ans[1])).click();
  if (m.t === 'sw') await p.click('.kjo-row .primary');
}

async function play(ctx) {
  const { host, guests, pages, ok, sleep, shot } = ctx;
  const g = guests[0];
  for (const p of pages) await grabState(p, 'kaijo');
  await startGame(ctx);
  for (const p of pages) await waitFor(p, () => document.querySelector('.kjo-mod'), null, 15000);
  await sleep(2600); // 席の紹介の演出が消えるまで
  const same = await Promise.all(pages.map((p) => q(p, () => JSON.stringify(window.__s.qs))));
  ok('1 全員に同じ爆弾が出る', same.every((x) => x === same[0]));
  const a = await sec(host);
  await miss(host);
  await sleep(200);
  const b = await sec(host);
  await shot(host, 'kaijo-miss');
  ok('2 まちがえると時計が10秒減る', a - b >= 10 && a - b <= 12, { a, b });
  await waitFor(g, () => window.__s.miss.some((x) => x === 1), null, 5000);
  ok('3 ほかの人の時計は減らない', Math.abs((await sec(g)) - (await sec(host)) - 10) <= 2, { g: await sec(g), h: await sec(host) });
  await sleep(700);
  for (let i = 0; i < 4; i++) {
    await shot(host, `kaijo-mod${i}`);
    const wide = await q(host, () => document.documentElement.scrollWidth - innerWidth);
    ok(`4-${i + 1} 横にはみ出さない・仕掛けが解ける`, wide <= 0, wide);
    const t = await solve(host);
    ok(`4-${i + 1} 解けたら次へ（${t}）`, await waitFor(host, (n) => document.querySelectorAll('.kjo-top .kjo-lamps i.on').length === n, i + 1, 4000));
    await solve(g);
    await sleep(300);
  }
  await waitFor(host, () => document.querySelector('.kjo-bomb.safe'), null, 5000);
  await sleep(400);
  await shot(host, 'kaijo-safe');
  const left = await Promise.all(pages.map((p) => q(p, () => JSON.stringify(window.__s.left.map((v) => v)))));
  const me = await q(host, () => ({ left: window.__s.left[window.__o.me], shown: document.querySelector('.kjo-clock').textContent }));
  ok('5 残った秒数が点（まちがえなかったゲストのほうが高い）', JSON.parse(left[1])[await q(g, () => window.__o.me)] > me.left && String(me.left) === me.shown, { left, me });
  await waitFor(host, () => window.__s.phase === 'shown', null, 125000);
  await sleep(300);
  await shot(host, 'kaijo-ans');
  await waitFor(g, () => window.__s.phase === 'shown', null, 5000);
  const sc = await Promise.all(pages.map((p) => q(p, () => JSON.stringify(window.__s.scores))));
  ok('6 点が両方の画面で同じ', sc[0] === sc[1] && JSON.parse(sc[0])[await q(host, () => window.__o.me)] === me.left, sc);
  // 2個目: まちがい続けると爆発（むずかしい = 120秒 → 12回で0）
  await waitFor(host, () => window.__s.phase === 'open' && document.querySelector('.kjo-mod button'), null, 12000);
  await q(host, () => { const el = performance.now.bind(performance); const t0 = el(); performance.now = () => el() + (el() - t0) * 14; }); // この画面の時計だけ早回し
  ok('7 時計が0になると爆発して0点', await waitFor(host, () => document.querySelector('.kjo-bomb.burst') && window.__s.left[window.__o.me] === 0, null, 20000), await sec(host));
  await sleep(600);
  await shot(host, 'kaijo-boom');
  ok('8 ほかの人の画面にも爆発が届く', await waitFor(g, () => window.__s.left.includes(0) && /💥/.test(document.querySelector('.board').textContent), null, 5000));
  return { scores: sc[0] };
}

async function size(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'kaijo');
  await startGame(ctx);
  await waitFor(host, () => document.querySelector('.kjo-mod button'), null, 15000);
  await sleep(2600);
  for (let i = 0; i < 4; i++) {
    for (const [w, h, skin] of [[320, 568, ''], [740, 360, ''], [375, 667, 'yoru']]) {
      await host.setViewportSize({ width: w, height: h });
      await q(host, (k) => { if (k) document.documentElement.dataset.skin = k; else delete document.documentElement.dataset.skin; }, skin);
      await sleep(250);
      const r = await q(host, () => {
        const B = document.querySelector('.kjo-bomb').getBoundingClientRect(), M = document.querySelector('.kjo-man').getBoundingClientRect();
        const out = [...document.querySelectorAll('.kjo-mod button')].filter((b) => { const x = b.getBoundingClientRect(); return x.left < B.left || x.right > B.right; }).length;
        return { wide: document.documentElement.scrollWidth - innerWidth, out, both: Math.round(Math.max(B.bottom, M.bottom) - B.top), h: innerHeight };
      });
      ok(`${i + 1} ${w}x${h} 横にはみ出さない`, r.wide <= 0 && r.out === 0, r);
      console.log(`   ${i + 1} ${w}x${h} 爆弾と説明書の高さ ${r.both} / 画面 ${r.h}`);
      await shot(host, `size${i}-${w}`);
    }
    await solve(host);
    await sleep(400);
  }
}
