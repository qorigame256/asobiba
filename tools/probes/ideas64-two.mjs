// 2026-12-28 の64回目の案の6つの設定を、人2人の部屋で押して確かめる（node tools/run-checks.mjs tools/probes/ideas64-two.mjs。1本30秒ほど）。
// 絵は play-two.mjs の --out に出る（1つずつ流すとき: PROBE_CHECK=<名前> を付けて play-two.mjs に渡す）。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const R = (...a) => a.flatMap((x) => ['--rule', x]);
export const checks = {
  'pass-seri': { game: 'seri', args: [...R('pass=true'), '--cpus', '1'], max: 90 },
  'bring-anzan': { game: 'anzan', args: [...R('bring=true', 'rounds=5'), '--cpus', '2'], max: 90 },
  'author-iromizu': { game: 'iromizu', args: [...R('author=on'), '--cpus', '1'], max: 120 },
  'steal-kaijo': { game: 'kaijo', args: [...R('steal=true'), '--cpus', '1'], max: 120 },
  'nioi-yaminabe': { game: 'yaminabe', args: [...R('nioi=on', 'aan=on'), '--cpus', '2'], max: 120 },
  'gate-kabe': { game: 'kabe', args: R('gate=true'), max: 90 },
};
export default kit({ 'pass-seri': seri, 'bring-anzan': anzan, 'author-iromizu': iromizu, 'steal-kaijo': kaijo, 'nioi-yaminabe': nabe, 'gate-kabe': kabe });

async function begin(ctx) {
  const all = [ctx.host, ...ctx.guests];
  for (const p of all) { await grabState(p, ctx.game); if (process.env.SKIN) await q(p, (k) => { document.documentElement.dataset.skin = k; }, process.env.SKIN); } // SKIN=<色の組> で暗い色も見られる
  await startGame(ctx);
  for (const p of all) await waitFor(p, () => !!window.__s, null, 10000);
  return all;
}
const phase = (p, name, ms = 15000) => waitFor(p, (n) => window.__s?.phase === n, name, ms);
const same = async (pages) => { const v = await Promise.all(pages.map((p) => q(p, () => JSON.stringify(window.__s)))); return v.every((x) => x === v[0]); };
const wide = (p) => q(p, () => document.documentElement.scrollWidth <= innerWidth); // 横にはみ出さない

async function seri(ctx) {
  const { ok, shot, sleep } = ctx;
  const all = await begin(ctx);
  await sleep(2500);
  const put = async (p, v) => { await p.click(`.sr-hand button:text-matches("^${v}")`); await p.click('.cc-actions button:not([disabled])'); };
  await put(all[0], 15);
  await put(all[1], 9);
  for (const p of all) await waitFor(p, () => window.__s.round === 1, null, 10000);
  const early = await q(all[0], () => document.querySelector('.sr-pass').textContent);
  ok('1 開き終わるまで、もらった札を見せない', !early.includes('もらった'), early);
  await sleep(2600);
  for (const p of all) {
    const v = await q(p, () => {
      const s = window.__s, me = window.__o.me, from = (me - 1 + s.n) % s.n, got = s.last.bids[from];
      return { note: document.querySelector('.sr-pass').textContent, got, from: window.__o.names[from], mark: document.querySelector('.sr-card.got')?.firstChild.textContent, twice: !!document.querySelector('.sr-card.got small'), num: s.hands[me].filter((x) => x === got).length };
    });
    ok('2 もらった札が名前つきで出て、手札に印が付く', v.note.includes(v.from.replace('🤖', '')) && v.note.includes(String(v.got)) && v.mark === String(v.got) && v.twice === (v.num > 1), v);
    ok('3 横にはみ出さない', await wide(p));
  }
  await shot(all[0], 'seri');
  ok('4 2台の局面が同じ', await same(all));
}

async function anzan(ctx) {
  const { ok, shot } = ctx;
  const all = await begin(ctx);
  for (const p of all) await phase(p, 'pick');
  await shot(all[0], 'anzan-pick');
  const pick = [7, 4];
  for (const [i, p] of all.entries()) await p.click(`.az-pad button:text-is("${pick[i]}")`);
  ok('1 選んだ数字に印', await waitFor(all[0], () => document.querySelector('.az-key.picked')?.textContent === '7', null, 3000));
  for (const p of all) await phase(p, 'open');
  const v = await q(all[0], () => { const s = window.__s, me = window.__o.me; return { v: s.qs[0][s.by[0].indexOf(me)], sum: s.qs[0].reduce((a, b) => a + b, 0) }; });
  ok('2 選んだ数字がまざる', v.v === 7, v);
  await all[0].waitForSelector('.az-pad button:not([disabled])', { timeout: 15000 });
  for (const d of String(v.sum)) await all[0].click(`.az-pad button:text-is("${d}")`);
  await all[0].click('.az-pad button:text-is("答える")');
  for (const p of all) await phase(p, 'shown', 16000);
  const t = await q(all[0], () => document.querySelector('.az-nums').innerText.replace(/\s+/g, ''));
  ok('3 答えに、だれの数字かが出る', t.includes('7あなた') && t.includes(await q(all[0], () => window.__o.names[1 - window.__o.me] ?? '').then((x) => x.replace('🤖', '').slice(0, 2))), t);
  ok('4 合計を打って正解', await q(all[0], () => window.__s.scores[window.__o.me] >= 1));
  ok('5 横にはみ出さない', await wide(all[0]));
  await shot(all[0], 'anzan-shown');
}

async function iromizu(ctx) {
  const { ok, shot, sleep } = ctx;
  const all = await begin(ctx);
  for (const p of all) await phase(p, 'make');
  const drop = async (p, name, n) => { for (let i = 0; i < n; i++) { await p.click(`.im-paint:has-text("${name}")`); await sleep(120); } };
  await drop(all[0], '赤', 3);
  ok('1 1色だけではお手本にできない', await q(all[0], () => [...document.querySelectorAll('.cc-actions button')].at(-1).disabled));
  await drop(all[0], '黄', 1);
  await sleep(600);
  await shot(all[0], 'iromizu-make');
  await drop(all[1], '青', 2); await drop(all[1], '白', 3);
  for (const p of all) await p.click('.cc-actions button:has-text("お手本にする")');
  for (const p of all) await phase(p, 'open', 20000);
  ok('2 作った色がお手本になる', await q(all[0], () => { const s = window.__s; return String(s.targets[s.authors.indexOf(window.__o.me)]) === '3,1,0,0'; }));
  let seen = 0;
  for (let k = 0; k < 3 && seen < 2; k++) { // 自分がお手本の回と、作る回の両方を見る
    for (const p of all) await waitFor(p, (k) => window.__s.phase === 'open' && window.__s.q === k, k, 20000);
    for (const [i, p] of all.entries()) {
      const mine = await q(p, () => window.__s.authors[window.__s.q] === window.__o.me);
      const pads = await q(p, () => document.querySelectorAll('.im-paint').length);
      if (i === 0) await shot(p, mine ? 'iromizu-mine' : 'iromizu-play');
      ok(mine ? '3 お手本の人には絵の具が出ない' : '4 ほかの人には絵の具が出る', mine ? pads === 0 : pads === 4, pads);
      if (mine) { seen += 1; continue; }
      const t = await q(p, () => window.__s.targets[window.__s.q]);
      for (const [c, n] of ['赤', '黄', '青', '白'].entries()) await drop(p, n, t[c]);
      await p.click('.cc-actions button:has-text("これで決定")');
    }
    for (const p of all) await phase(p, 'shown', 30000);
    if (k === 0) await shot(all[0], 'iromizu-shown');
    ok('5 横にはみ出さない', await wide(all[0]));
  }
  ok('6 2台の局面が同じ', await same(all));
}

// 説明書どおりに今の仕掛けを1つ解く
async function solve(p) {
  const m = await q(p, () => { const s = window.__s; return s.qs[s.q][document.querySelectorAll('.kjo-lamps i.on').length]; });
  if (m.t === 'wire') await p.click(`.kjo-wire >> nth=${m.ans}`);
  if (m.t === 'button') { for (let i = 0; i < m.ans; i++) await p.click('.kjo-push'); await p.click('.kjo-row button:has-text("決定")'); }
  if (m.t === 'keys') for (const x of m.ans) await p.click(`.kjo-key >> nth=${m.keys.indexOf(x)}`);
  if (m.t === 'sw') { for (const [i, v] of m.ans.entries()) if (v !== m.start[i]) await p.click(`.kjo-sw >> nth=${i}`); await p.click('.kjo-row button:has-text("決定")'); }
}
async function kaijo(ctx) {
  const { ok, shot, sleep } = ctx;
  const all = await begin(ctx);
  for (const p of all) await phase(p, 'aim');
  await shot(all[0], 'kaijo-aim');
  const name = (p) => q(p, () => window.__o.names[window.__o.me]);
  await all[0].click(`.kjo-aims button:has-text("${await name(all[1])}")`);
  await all[1].click(`.kjo-aims button:has-text("${await name(all[0])}")`);
  for (const p of all) await phase(p, 'open');
  await sleep(1200);
  await q(all[1], () => { window.__f = []; new MutationObserver((l) => l.forEach((x) => x.addedNodes.forEach((n) => n.classList?.contains('kjo-minus') && window.__f.push([n.textContent, document.querySelector('.kjo-clock').textContent])))).observe(document.querySelector('.kjo-top'), { childList: true }); });
  await solve(all[0]);
  await waitFor(all[1], () => window.__f.length > 0, null, 6000);
  await shot(all[1], 'kaijo-stolen');
  const f = await q(all[1], () => window.__f);
  ok('1 うばわれた人の時計に、秒数とうばった人の名前', !!f[0] && f[0][0].startsWith('−3秒 '), f);
  await sleep(300);
  const clock = (p) => q(p, () => Number(document.querySelector('.kjo-clock').textContent));
  const [a, b] = [await clock(all[0]), await clock(all[1])];
  ok('2 時計の差が6秒', Math.abs(a - b - 6) <= 1, [a, b]);
  for (let i = 0; i < 2; i++) { await sleep(700); await solve(all[0]); }
  ok('3 解除できる', await waitFor(all[0], () => window.__s.left[window.__o.me] > 0, null, 6000));
  const v = await q(all[0], () => ({ left: window.__s.left[window.__o.me], shown: Number(document.querySelector('.kjo-clock').textContent), adj: window.__s.adj }));
  ok('4 うばった分も点に入る', v.left === v.shown && v.adj.some((x) => x === 9000), v);
  for (let i = 0; i < 3; i++) { await sleep(700); await solve(all[1]); }
  for (const p of all) await phase(p, 'shown', 80000);
  await shot(all[0], 'kaijo-shown');
  ok('5 結果に、だれをねらったかが出る', await q(all[0], () => document.querySelectorAll('.kjo-stole em').length === window.__s.n));
  ok('6 2台の局面が同じ', await same(all));
}

async function nabe(ctx) {
  const { ok, shot, timeLeft, overTime } = ctx;
  const all = await begin(ctx);
  let done = false;
  while (timeLeft() > 25000 && !done) { // 人が2人とも残っている「もう1口？」が来るまで
    const r = await q(all[0], () => window.__s.round);
    for (const p of all) { await waitFor(p, (r) => window.__s.phase === 'put' && window.__s.round === r, r, 15000); await p.click('.ynb-card >> nth=0'); await p.click('.ynb-go'); }
    await waitFor(all[0], () => ['eat', 'shown'].includes(window.__s.phase), null, 20000);
    const both = await q(all[0], () => window.__s.phase === 'eat' && window.__s.out.filter((v) => v === null).length >= 2 && window.__s.out[window.__o.me] === null);
    if (!both) { await waitFor(all[0], (r) => window.__s.round > r, r, 40000); continue; }
    await all[0].click('.ynb-nose');
    await all[0].waitForSelector('.ynb-more.smelt', { timeout: 5000 });
    await shot(all[0], 'nabe-smell');
    const v = await q(all[0], async () => { const { smellOf } = await import(new URL('js/games/yaminabe.js', location.href).href); return { t: document.querySelector('.ynb-more small').textContent, bad: smellOf(window.__s, window.__o.me) }; });
    ok('1 かいだ結果が出る', v.t.includes(v.bad ? '変な物' : '食べ物'), v);
    ok('2 ほかの人には、かいだことだけ見える', await waitFor(all[1], () => !document.querySelector('.ynb-more.smelt') && document.querySelector('.cc-players, .ynb').textContent.includes('👃'), null, 4000));
    await all[0].click('.ynb-more');
    await waitFor(all[0], () => window.__s.phase === 'pull', null, 15000);
    ok('3 かいだとおりの具を引く', await q(all[0], async (bad) => { const { isWeird } = await import(new URL('js/games/yaminabe.js', location.href).href); return isWeird(window.__s.drawn.find((x) => x.p === window.__o.me).k) === bad; }, v.bad));
    ok('4 横にはみ出さない', await wide(all[0]));
    done = true;
  }
  if (!done) overTime('かぐ場面まで');
}

async function kabe(ctx) {
  const { ok, shot, sleep } = ctx;
  const all = await begin(ctx);
  await sleep(2500);
  const me = (await q(all[0], () => window.__s.turn === window.__o.me)) ? 0 : 1;
  const [a, b] = [all[me], all[1 - me]];
  const top = () => q(a, () => document.querySelector('.kw-frame').getBoundingClientRect().top + scrollY);
  const top0 = await top();
  await a.click('.kw-tab:has-text("門")');
  const box = await a.locator('.kw-grid').boundingBox();
  await a.mouse.click(box.x + box.width * (4.5 / 9), box.y + box.height * (1 / 9)); // 相手の目の前の線
  await a.waitForSelector('.kw-wall.ghost.gate');
  await shot(a, 'kabe-ghost');
  await a.click('.kw-bar button:has-text("ここに置く")');
  ok('1 相手の画面にも門が出る', await b.waitForSelector('.kw-wall.gate:not(.ghost)', { timeout: 5000 }).then(() => true, () => false));
  await sleep(1500);
  await shot(b, 'kabe-other');
  const v = await q(b, () => ({ s: window.__s, n: document.querySelectorAll('.kw-cell.target').length }));
  ok('2 相手は目の前の門を通れない（左右の2マスだけ）', v.n === 2, v.n);
  await b.click('.kw-cell.target >> nth=0');
  await waitFor(a, () => window.__s.turn === window.__o.me, null, 5000);
  ok('3 門のボタンは使えなくなる', await a.waitForSelector('.kw-tab:has-text("門")[disabled]', { timeout: 4000 }).then(() => true, () => false));
  const top1 = await top();
  ok('6 門を使ったあとも盤の高さが変わらない', Math.abs(top1 - top0) < 2, [top0, top1]);
  ok('4 横にはみ出さない', (await wide(a)) && (await wide(b)));
  ok('5 2台の局面が同じ', await same(all));
  await shot(a, 'kabe-mine');
}
