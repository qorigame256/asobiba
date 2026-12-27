// docs/未確認のもの.md の行を、画面に出さないブラウザの本物の画面で確かめる台本（2026-12-26。tools/probe-kit.mjs の形）。
// まとめて流すのは: node tools/run-checks.mjs tools/probes/unverified-1226-u4.mjs [名前 …]
//   iraira-ball … イライラ棒: 人2人で、玉をつかんで引っぱると、相手の画面でその人の玉が道の上を同じ所まで動く・離しても残る・ゴールすると消える
//   koori-click … ペンギンの氷割り: 人2人が、氷を押して「たたく」を押して決着まで。1手ごとに両方の画面の割れた氷がそろい、終わりの字と判子が合う
//   fugo-give   … 大富豪の何回か勝負: 人2人が大富豪と富豪になった回の間に、札を選んで「渡す」。両方の画面の枚数と、そのあとも打てること
//   type-ime    … タイピング早打ち: 変換を決めていない字（CDP の Input.imeSetComposition）のままでも、正しく打てた時点で送られる・次の問題の欄に前の字が残らない
//   kachi-watch … 価値観ならべ: 人2人と CPU と観戦1人で決着まで。まちがいの知らせ・札・結果が、観戦の画面で「あなた」でなく名前で出る・決着のあとに隠した人の名前が残らない
//   bombs-watch … 2色爆弾: 人2人と CPU と観戦1人で決着まで。送った知らせ・「のこり◯人」・札・結果が、同じく名前で出る・隠した人の名前が残らない
//   sumo-key    … 紙相撲: 小窓（音の大きさ・部屋を出る確認）を開いている間は Space でトンにならない（力士が動かず、送りもしない）。閉じると、なる
// 最後まで打つだけの2台の対局（人ごみさがし・ひよこかぞえ・イライラ棒・氷割り・番の回る盤と札）は tools/probes/auto-two.mjs。
// 壊す確認の計画は tools/break-plans/unverified-1226-u4.json。
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';

// --cpus 1 は、ゲストが入る前に「＋」を1回押す（いつもの CPU に1人足す）
export const checks = {
  'iraira-ball': { game: 'iraira', args: ['--rule', 'level=easy'], max: 180 },
  'koori-click': { game: 'koori', args: [], max: 180 },
  'fugo-give': { game: 'daifugo', args: ['--cpus', '1', '--rule', 'match=3'], max: 180 },
  'type-ime': { game: 'typing', args: ['--rule', 'kind=short', '--rule', 'time=long'], max: 180 },
  'kachi-watch': { game: 'kachikan', args: ['--guests', '2', '--cpus', '1'], max: 180 },
  'bombs-watch': { game: 'bombs', args: ['--guests', '2', '--cpus', '1', '--rule', 'lives=1'], max: 180 },
  'sumo-key': { game: 'sumo', args: [], max: 120 },
};
export default kit({ 'iraira-ball': irairaBall, 'koori-click': kooriClick, 'fugo-give': fugoGive, 'type-ime': typeIme, 'kachi-watch': kachiWatch, 'bombs-watch': bombsWatch, 'sumo-key': sumoKey });

const begin = async (ctx, wait = () => !!window.__s && !!window.__o) => {
  const { pages, ok } = ctx;
  for (const p of pages) { await grabState(p, ctx.game); await armStamp(p); }
  await startGame(ctx);
  ok('前提: 全員の画面で始まった', (await Promise.all(pages.map((p) => waitFor(p, wait, null, 25000)))).every(Boolean));
};
const text = (p, sel) => q(p, (sel) => [...document.querySelectorAll(sel)].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).join(' | '), sel);

/* ---------- イライラ棒 ---------- */
// 道の点（局面の pts）を画面の位置に直す
const roadOf = (p) => q(p, () => {
  const svg = document.querySelector('#board svg.irb-fig'), r = svg.getBoundingClientRect(), W = svg.viewBox.baseVal.width, s = window.__s, c = s.qs[s.q];
  return c.pts.map(([x, y]) => [r.left + (x / W) * r.width, r.top + (y / W) * r.height]);
});
const ballsOf = (p) => q(p, () => {
  const at = (e) => (e ? { x: Number(e.getAttribute('cx')), y: Number(e.getAttribute('cy')), fill: e.getAttribute('fill') } : null);
  return { mine: at(document.querySelector('#board .irb-ball')), others: [...document.querySelectorAll('#board .irb-others circle')].map(at) };
});
// 相手の玉の位置を 40ms ごとに書き留める
const armOthers = (p) => q(p, () => {
  window.__seen = [];
  setInterval(() => { const e = document.querySelector('#board .irb-others circle'); const k = e ? e.getAttribute('cx') + ',' + e.getAttribute('cy') : null; if (window.__seen.at(-1) !== k) window.__seen.push(k); }, 40);
});
async function irairaBall(ctx) {
  const { pages, ok, sleep, shot } = ctx;
  for (const p of pages) await armOthers(p);
  await begin(ctx, () => window.__s?.phase === 'open' && !!document.querySelector('#board svg.irb-fig.live'));
  await sleep(1200);
  const key = await q(pages[0], () => window.__s.q);
  const out = {};
  // from から to（道の割合）まで、玉をつかんだまま引っぱる。0 から始めるときだけつかむ
  const drag = async (p, from, to, ms) => {
    await q(p, () => document.querySelector('#board svg.irb-fig').scrollIntoView({ block: 'center' }));
    const pts = await roadOf(p), a = Math.round((pts.length - 1) * from), b = Math.round((pts.length - 1) * to);
    if (from === 0) { await p.mouse.move(...pts[0]); await p.mouse.down(); }
    const way = pts.slice(a, b + 1), n = Math.max(way.length, Math.round(ms / 70)), t0 = Date.now(); // 約 0.07秒ごとに、道に沿って少しずつ
    for (let i = 1; i <= n; i++) {
      const u = (i / n) * (way.length - 1), k = Math.min(way.length - 2, Math.floor(u)), f = u - k, [x0, y0] = way[k], [x1, y1] = way[k + 1];
      await p.mouse.move(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f);
      await sleep(Math.max(0, t0 + (ms * i) / n - Date.now()));
    }
  };
  for (const [i, who, far] of [[1, 'ゲスト', 0.65], [0, 'ホスト', 0.3]]) { // 2人の玉が重ならない所で止める
    const me = pages[i], you = pages[1 - i];
    await q(you, () => { window.__seen = []; });
    await drag(me, 0, far, 3500);
    await sleep(900); // 送りの間隔（0.2秒）と中継サーバーの分
    const a = (await ballsOf(me)).mine, b = (await ballsOf(you)).others, seen = await q(you, () => window.__seen.filter(Boolean).length);
    out[who] = { mine: a, other: b, seen };
    ok(`1 ${who}の玉が、相手の画面で動く（6か所より多い）`, seen > 6, { seen });
    ok(`2 ${who}の玉が、相手の画面でも同じ所・同じ色で止まる`, b.length === 1 && Math.hypot(b[0].x - a.x, b[0].y - a.y) < 0.5 && b[0].fill === a.fill, { a, b });
    const st = await q(me, () => { const c = window.__s.qs[window.__s.q]; return c.pts[0]; });
    ok(`3 ${who}の玉はスタートから離れている（壁で戻っていない）`, Math.hypot(a.x - st[0], a.y - st[1]) > 10, { a, st });
  }
  await shot(pages[0], 'iraira-host');
  await shot(pages[1], 'iraira-guest');
  // ゲストはつかんだままゴールまで
  await drag(pages[1], 0.65, 1, 4500);
  const goal = await waitFor(pages[0], () => { const s = window.__s, me = window.__o.me; return s.solved.some((v, p) => v !== null && p !== me); }, null, 6000);
  ok('4 ゲストがゴールすると、ホストの画面にも入る', goal, await q(pages[0], () => ({ q: window.__s.q, phase: window.__s.phase, solved: window.__s.solved })));
  await sleep(300);
  const after = await q(pages[0], () => ({ others: document.querySelectorAll('#board .irb-others circle').length, line: [...document.querySelectorAll('#board .kj-sub')].filter((e) => e.style.visibility !== 'hidden').map((e) => e.textContent), q: window.__s.q, phase: window.__s.phase }));
  ok('5 ゴールした人の玉は消え、「だれかがゴール！」が出る', after.others === 0 && (after.phase !== 'open' || after.line.some((t) => t.includes('だれかがゴール'))), after);
  await shot(pages[0], 'iraira-goal-host');
  for (const p of pages) await p.mouse.up();
  return { key, ...out, after };
}

/* ---------- ペンギンの氷割り ---------- */
const iceOf = (p) => q(p, () => ({ step: window.__s.step, phase: window.__s.phase, gone: [...document.querySelectorAll('#board .koori-cell')].map((e, i) => (e.classList.contains('gone') ? i : -1)).filter((i) => i >= 0), ice: window.__s.ice.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0) }));
async function kooriClick(ctx) {
  const { pages, ok, sleep, shot, timeLeft, overTime } = ctx;
  await begin(ctx);
  await sleep(2600);
  let turns = 0, same = true, over = false;
  const bad = [];
  while (!over && timeLeft() > 25000) {
    let i = -1;
    for (let t = 0; t < 80 && i < 0; t++) { for (const [k, p] of pages.entries()) if (i < 0 && await q(p, () => !!window.__o.canMove && window.__s.phase === 'play' && !!document.querySelector('#board button.koori-cell'))) i = k; if (i < 0) await sleep(100); }
    if (i < 0) { ok('前提: 8秒以内にどちらかの番になる', false, await Promise.all(pages.map(iceOf))); break; }
    const p = pages[i], c = await q(p, () => window.__G.cpu(window.__s).c), step = (await iceOf(p)).step;
    for (const k of c) await p.locator('#board .koori-cell').nth(k).click();
    if (turns === 2) await shot(p, 'koori-pick');
    await p.click('#board .cc-actions .btn.primary:not([disabled])');
    turns += 1;
    const got = await Promise.all(pages.map((x) => waitFor(x, (n) => window.__s.step === n, step + 1, 8000)));
    await sleep(150);
    const v = await Promise.all(pages.map(iceOf));
    const eq = got.every(Boolean) && v.every((x) => x.step === v[0].step && x.gone.join() === v[0].gone.join() && x.gone.join() === x.ice.join()) && c.every((k) => v[0].gone.includes(k));
    if (!eq) { same = false; bad.push({ turns, c, v }); }
    over = v.every((x) => x.phase === 'end');
  }
  ok('1 1手ごとに、割れた氷が両方の画面でそろう（押した氷も割れている）', same && turns > 0, bad.slice(0, 2));
  if (!over) { overTime('決着まで'); return { turns }; }
  const stamped = await waitStamp(pages);
  await sleep(600);
  const end = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, res: window.__G.result(window.__s), stamp: window.__stamp, status: document.querySelector('#status').innerText.replace(/\s+/g, ' '), sink: !!document.querySelector('.koori-peng.sink'), tag: document.querySelector('#board .pt-ng')?.closest('.cc-opp')?.innerText.replace(/\s+/g, ' ') }))));
  for (const [i, p] of pages.entries()) await shot(p, `koori-end-${i ? 'guest' : 'host'}`);
  ok('2 両方の画面で、負けた人が同じで、判子と字が席に合う', stamped.every(Boolean) && end.every((e) => e.sink && e.res.loser === end[0].res.loser && (e.res.loser === e.me ? /負け/.test(e.stamp) && /あなたの負け/.test(e.status) : /勝ち/.test(e.stamp) && /あなたの勝ち/.test(e.status))), end);
  ok('3 負けた人の札に「落とした」が付く', end.every((e) => /落とした/.test(e.tag ?? '') && (e.res.loser === e.me ? /あなた/.test(e.tag) : !/あなた/.test(e.tag))), end.map((e) => e.tag));
  return { turns, end };
}

/* ---------- 大富豪: 回の間に札を渡す ---------- */
async function fugoGive(ctx) {
  const { host, guests: [guest], pages, ok, sleep, shot, timeLeft, overTime } = ctx;
  // 人が本当に上がって大富豪・富豪になるように、CPU はいつもパス（場が空なら弱い札を1枚）だけを打つ。CPU の手を考えるのはホストの端末だけ
  await grabState(host, 'daifugo');
  await q(host, () => {
    const G = window.__G, cpu = G.cpu;
    window.__cpu = cpu.bind(G);
    G.cpu = function (s, p) { if (window.__easy !== false && s.phase === 'play' && !s.pend) return s.field ? { t: 'pass' } : { t: 'play', cards: [s.hands[p][0]] }; return cpu.apply(this, arguments); };
    G.cpuDelay = (s) => (s.phase === 'gap' ? 600000 : 250);
  });
  await begin(ctx);
  await sleep(2600);
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  ok('前提: 4人より多い（富豪と貧民の交換もある）', (await q(host, () => window.__s.n)) >= 4, await q(host, () => window.__s.n));
  // 自分の番なら、ゲームの CPU と同じ考え方で打つ
  const step = (p) => q(p, () => { const s = window.__s, o = window.__o; if (s.phase !== 'play' || !o.canMove) return false; const m = (window.__cpu ?? window.__G.cpu.bind(window.__G))(s, o.me); if (m) o.onMove(m); return !!m; });
  const gap = async (no) => { while (timeLeft() > 30000) { if (await q(host, (no) => window.__s.phase === 'gap' && window.__s.match.no === no, no)) return true; for (const p of pages) await step(p); await sleep(200); } return false; };
  if (!(await gap(1))) { overTime('1回目の決着まで'); return { seats }; }
  const rank = await q(host, () => window.__s.ranking);
  ok('前提: 1回目は人2人が大富豪と富豪', seats.includes(rank[0]) && seats.includes(rank[1]), { rank, seats });
  await waitFor(host, () => [...document.querySelectorAll('#board button')].some((b) => b.textContent === '次の回へ'), null, 8000);
  await shot(host, 'fugo-gap');
  await host.click('#board button:has-text("次の回へ")');
  const inEx = await Promise.all(pages.map((p) => waitFor(p, () => window.__s.phase === 'exchange', null, 8000)));
  ok('1 「次の回へ」で、両方の画面がカード交換になる', inEx.every(Boolean), inEx);
  const out = [];
  for (const [i, k] of [[0, 2], [1, 1]]) { // 大富豪は2枚、富豪は1枚
    const seat = rank[i], p = pages[seats.indexOf(seat)], other = pages[1 - seats.indexOf(seat)], title = i ? '富豪' : '大富豪';
    ok(`前提: ${title}の番になる`, await waitFor(p, () => window.__s.phase === 'exchange' && window.__o.canMove, null, 8000));
    await sleep(700);
    const before = await q(p, () => ({ n: window.__s.hands.map((h) => h.length), to: window.__s.gives[0].to, say: document.querySelector('#status').innerText.replace(/\s+/g, ' ') }));
    const wait = await text(other, '#status');
    ok(`2 ${title}の画面に「渡す札を選んでください」、相手の画面に「選んでいます」と出る`, /カード交換: 渡す札を選んでください/.test(before.say) && /渡す札を選んでいます/.test(wait), { say: before.say, wait });
    const btn = p.locator('#board .cc-actions button', { hasText: /^渡す$/ });
    const picked = [];
    ok(`3 ${title}: 選ぶ前は「渡す」が押せない`, await btn.isDisabled());
    for (let j = 0; j < k; j++) {
      const card = p.locator('#board .df-hand button').nth(j * 3);
      picked.push(await card.evaluate((e) => e.dataset.fly));
      await card.click({ position: { x: 8, y: 20 } });
      ok(`4 ${title}: ${k}枚のうち${j + 1}枚選んだときの「渡す」`, (await btn.isEnabled()) === (j + 1 === k), { j, enabled: await btn.isEnabled() });
    }
    await shot(p, `fugo-give-${i ? 'fugo' : 'daifugo'}`);
    const cards = picked.map((x) => x.replace(/^c:/, '').replace(/#\d+$/, ''));
    await btn.click();
    const left = 1 - i; // 残りの交換の数
    const moved = await Promise.all(pages.map((x) => waitFor(x, (n) => (window.__s.gives?.length ?? 0) === n, left, 8000)));
    const after = await Promise.all(pages.map((x) => q(x, () => ({ n: window.__s.hands.map((h) => h.length), hands: window.__s.hands, last: window.__s.last }))));
    ok(`5 ${title}: 渡した${k}枚が、両方の画面で相手へ移る`, moved.every(Boolean) && after.every((a) => a.n[seat] === before.n[seat] - k && a.n[before.to] === before.n[before.to] + k && cards.every((c) => a.hands[before.to].includes(c) && !a.hands[seat].includes(c))), { cards, before, after: after.map((a) => a.n) });
    const shown = await Promise.all(pages.map((x, z) => q(x, () => document.querySelectorAll('#board .df-hand > *').length).then((n) => [n, after[z].n[seats[z]]])));
    ok(`6 ${title}: 画面の手札の数も合う`, shown.every(([a, b]) => a === b), shown);
    out.push({ title, before: before.n, after: after[0].n, cards });
  }
  // そのあとも続けて打てる
  await sleep(500);
  for (const p of pages) ok('前提: 交換が終わって打つ場面になる', await waitFor(p, () => window.__s.phase === 'play', null, 8000));
  await shot(guest, 'fugo-after');
  await q(host, () => { window.__easy = false; });
  const base = await q(host, () => window.__s.step), t0 = Date.now(), sent = [0, 0];
  while (Date.now() - t0 < 25000 && timeLeft() > 15000 && !(sent.every((n) => n > 0) && (await q(host, () => window.__s.step)) >= base + 6)) { for (const [i, p] of pages.entries()) if (await step(p)) sent[i] += 1; await sleep(250); }
  await sleep(1500);
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ step: window.__s.step, st: JSON.stringify(window.__s) }))));
  ok('7 交換のあとも6手より多く進み、2人とも打てる', fin.every((f) => f.step >= base + 6) && sent.every((n) => n > 0), { base, steps: fin.map((f) => f.step), sent });
  return { rank, seats, out, sent };
}

/* ---------- タイピング早打ち: 変換の途中 ---------- */
// ひらがなを、ローマ字入力の途中の形（子音 → かな）で1字ずつ、確定せずに入れる
const compose = async (cdp, sleep, yomi, onStep) => {
  for (const [i] of [...yomi].entries()) {
    const head = [...yomi].slice(0, i).join('');
    for (const t of [head + 'ｋ', [...yomi].slice(0, i + 1).join('')]) {
      await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length });
      await sleep(60);
      await onStep?.(t, t === yomi);
    }
  }
};
async function typeIme(ctx) {
  const { host, guests: [guest], pages, ok, sleep, shot } = ctx;
  await begin(ctx, () => !!window.__o && !!document.querySelector('#board .kj-form input'));
  const cdp = await host.context().newCDPSession(host);
  await q(host, () => {
    window.__ime = [];
    const G = window.__G, r = G.render, seen = new WeakSet();
    const arm = () => { const e = document.querySelector('#board .kj-form input'); if (!e || seen.has(e)) return; seen.add(e); for (const t of ['compositionstart', 'compositionend', 'input']) e.addEventListener(t, (x) => window.__ime.push({ t, c: !!x.isComposing, v: e.value, at: performance.now() })); };
    G.render = function () { const v = r.apply(this, arguments); arm(); return v; };
    arm();
  });
  const openQ = (n) => Promise.all(pages.map((p) => waitFor(p, (n) => window.__s.q === n && window.__s.phase === 'open' && !!document.querySelector('#board .kj-form input'), n, 20000)));
  const field = () => q(host, () => ({ v: document.querySelector('#board .kj-form input').value, q: window.__s.q, phase: window.__s.phase, solved: window.__s.solved[window.__o.me], ime: window.__ime.map((x) => x.t[11] === 'e' ? 'end' : x.t === 'input' ? 'i' : 'start').join(' '), note: document.querySelector('#board .cc-log')?.textContent }));
  const guestAnswer = () => q(guest, () => { const s = window.__s; if (s.solved[window.__o.me] === null) window.__o.onMove({ t: 'type', q: s.q, text: s.qs[s.q][1][0], ms: 2500 }); });
  const out = [];
  for (let n = 0; n < 3; n++) {
    ok(`前提: ${n + 1}問目が両方の画面で始まる`, (await openQ(n)).every(Boolean));
    const at0 = await field();
    ok(`1 ${n + 1}問目の始めの欄は空`, at0.v === '', at0);
    if (n === 0) await host.click('#board .kj-form input');
    const focus = await q(host, () => document.activeElement === document.querySelector('#board .kj-form input'));
    ok(`前提: ${n + 1}問目の欄に入力できる`, focus);
    await q(host, () => { window.__ime = []; });
    const yomi = await q(host, () => window.__s.qs[window.__s.q][1][0]);
    let early = null;
    await compose(cdp, sleep, yomi, async (t, last) => {
      if (last) return;
      const f = await field();
      if (f.solved !== null || f.v !== t) early ??= { t, f };
    });
    ok(`2 ${n + 1}問目: 途中の字は欄に出るだけで、まだ送られない`, !early, early);
    const sent = await Promise.all(pages.map((p, i) => waitFor(p, (i) => window.__s.solved.some((v, k) => v !== null && (i ? k !== window.__o.me : k === window.__o.me)), i, 5000)));
    const f = await field();
    ok(`3 ${n + 1}問目: 変換を決めないまま、正しく打てた時点で送られる（相手の画面にも入る）`, sent.every(Boolean) && f.ime.startsWith('start') && !f.ime.includes('end'), { sent, f, yomi });
    if (n === 0) await shot(host, 'type-composing');
    out.push({ yomi, ime: f.ime, solved: f.solved });
    if (n === 1) { // 2問目は、送られたあとに変換を決める（Enter）。1・3問目は決めないまま次の問題へ
      await cdp.send('Input.insertText', { text: yomi });
      await sleep(100);
      const g = await field();
      ok('4 送られたあとに変換を決めても、字が増えない', g.v === yomi || g.v === '', g);
    }
    await guestAnswer();
  }
  ok('前提: 4問目が始まる', (await openQ(3)).every(Boolean));
  await sleep(300);
  const last = await field();
  ok('5 4問目の始めの欄も空', last.v === '', last);
  await shot(host, 'type-next');
  return { out, last };
}

/* ---------- 観戦の人の画面の名前 ---------- */
// この2つは「見る画面」の欄が出ない（選んでも見え方が変わらない）ので、観戦の人はいつも「みんなの画面」を見る。
// watch-names.mjs は、この2つだけ決着の画面まで進められなかった（NO_END）ので、本物の部屋で終わりまで見る
// 観戦に回る: 自分の名前の札の「👀 次は見る」
const bench = async (p) => { await p.click('.face-self'); await p.click('.profile-pop button:has-text("次は見る")'); };
const WHERE = ['#board', '#status > .status-main', '.end-stamp', '.left-flash', '.cut-fx'];
// 盤・上の大きな知らせ・判子などに出た字を、消えるものも含めて書き留める（「あなた」が一瞬でも出たら分かるように。「👀 1人が観戦中（あなた）」と成績の「あなた 0勝」は自分のことなので見ない）
const armText = (p) => q(p, (WHERE) => {
  window.__said = new Set();
  const take = () => { for (const sel of WHERE) for (const e of document.querySelectorAll(sel)) for (const t of e.innerText.split('\n')) if (t.trim()) window.__said.add(t.trim()); };
  new MutationObserver(take).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
  take();
}, WHERE);
const plain = (x) => x.replace('🤖', ''); // CPU の名前の頭の印は、画面では顔の絵になる
const saidOf = (p, re) => q(p, (re) => [...window.__said].filter((t) => new RegExp(re).test(t)), re);
async function threeSeats(ctx) {
  const { guests: [, eye], pages, ok, sleep } = ctx;
  await bench(eye);
  await sleep(1200);
  await begin(ctx);
  for (const p of pages) await armText(p);
  const me = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  ok('前提: ホストとゲスト1が席に着き、ゲスト2は観戦', me[0] >= 0 && me[1] >= 0 && me[2] < 0, me);
  ok('前提: 「見る画面」の欄は出ない', !(await q(eye, () => document.querySelector('#controls').textContent.includes('見る画面'))));
  return me;
}
// 決着のあと、観戦の人が「この人を隠す」を押す（名前の札はページを送ると閉じるので、命令で押す。tenken1224-o-two.mjs と同じ）→ 盤と上の知らせに元の名前が残らない
async function hideAtEnd(ctx, eye, name, no) {
  const { ok, sleep, shot } = ctx;
  const at = () => q(eye, () => document.querySelector('#board').innerText.replace(/\s+/g, ' ') + ' ／ ' + (document.querySelector('#status > .status-main')?.innerText ?? ''));
  const before = await at();
  await q(eye, (name) => { const d = document.querySelector('details.play-menu'); if (d) d.open = true; [...document.querySelectorAll('[data-m].can-profile')].filter((e) => e.textContent.includes(name)).at(-1).click(); [...document.querySelectorAll('.profile-pop button')].find((b) => /隠す/.test(b.textContent)).click(); }, name);
  await sleep(800);
  await q(eye, () => { document.querySelector('.profile-pop')?.remove(); document.querySelector('details.play-menu').open = false; });
  const after = await at();
  await shot(eye, `${ctx.game}-watch-hide`);
  ok(`${no} 決着のあとに「この人を隠す」を押すと、盤と結果から「${name}」が消える`, before.includes(name) && !after.includes(name) && after.includes('隠した人'), { before, after });
}
async function kachiWatch(ctx) {
  const { host, guests: [g1, eye], ok, sleep, shot, timeLeft, overTime } = ctx;
  // 「まちがい！」の知らせは、まだ札が残っている間だけ出る（最後の1枚なら「クリア！」に替わる）。CPU の札が残るよう、2人が出すまで CPU を待たせる
  await grabState(host, 'kachikan');
  await q(host, () => { const G = window.__G, cpu = G.cpu; G.cpu = function (s) { return s.phase === 'play' && s.order.length < 2 ? null : cpu.apply(this, arguments); }; });
  const me = await threeSeats(ctx);
  const seats = (await q(eye, () => window.__o.names)).map(plain);
  ok('前提: CPU もいる対局', seats.length >= 3, seats);
  const out = [];
  for (let r = 0; r < 4 && timeLeft() > 25000; r++) {
    ok(`前提: お題${r + 1}で言葉を書く場面になる`, await waitFor(eye, (r) => window.__s.r === r && window.__s.phase === 'write', r, 20000));
    for (const p of [host, g1]) { await waitFor(p, () => window.__s.phase === 'write' && window.__o.canMove, null, 8000); await p.fill('#board .kj-form input', `言葉${r}`); await p.click('#board .kj-form button'); }
    ok(`前提: お題${r + 1}で札を出す場面になる`, await waitFor(eye, () => window.__s.phase === 'play', null, 10000));
    // わざと大きい札から出して「まちがい！」を起こす
    const nums = await q(eye, () => window.__s.nums), big = nums[me[0]] > nums[me[1]] ? 0 : 1, order = big ? [g1, host] : [host, g1], names = big ? ['ゲスト1', 'ホスト'] : ['ホスト', 'ゲスト1'];
    await order[0].click('#board .kc-play');
    ok(`前提: お題${r + 1}で1枚目が届く`, (await Promise.all([order[1], eye].map((p) => waitFor(p, () => window.__s.order.length === 1, null, 8000)))).every(Boolean));
    await sleep(400);
    const one = await q(eye, () => [...document.querySelectorAll('#board .kc-n')].map((e) => e.textContent));
    await order[1].click('#board .kc-play');
    await waitFor(eye, () => window.__s.order.length === 2 || window.__s.phase === 'end', null, 8000);
    await sleep(300);
    const say = await q(eye, () => ({ note: document.querySelector('#board .cc-log')?.textContent ?? '', cards: [...document.querySelectorAll('#board .kc-n')].map((e) => e.textContent), phase: window.__s.phase, last: window.__s.last, lives: window.__s.lives }));
    if (r === 0) await shot(eye, 'kachi-watch-miss');
    out.push({ one, ...say });
    const good = (l) => l.length === seats.length && new Set(l).size === l.length && l.every((c) => seats.includes(c));
    ok(`1 お題${r + 1}: 札の下に、全員の名前が出る`, good(one) && (say.phase === 'end' || good(say.cards)), { one, say, seats });
    if (say.phase === 'play' && say.last?.blamed.length) ok(`2 お題${r + 1}: 「まちがい！」の知らせに、2人の名前が出る`, say.note.includes(`${names[1]}の `) && say.note.includes(`${names[0]}が先に出していた`), say);
    if (await waitFor(eye, () => window.__s.phase === 'end', null, 6000)) break;
  }
  if (!(await waitFor(eye, () => window.__s.phase === 'end', null, 15000))) { overTime('決着まで'); return out; }
  await waitStamp([eye]);
  await sleep(1500);
  await shot(eye, 'kachi-watch-end');
  const miss = await saidOf(eye, 'まちがい！|先に出して'), main = await text(eye, '#status > .status-main'), you = await saidOf(eye, 'あなた');
  const players = await Promise.all([host, g1].map((p) => saidOf(p, 'あなた').then((l) => l.length > 0)));
  ok('2 「まちがい！」の知らせに2人の名前が出た回がある', miss.some((t) => t.includes('ホスト') && t.includes('ゲスト1')), { miss, out });
  ok('前提: 遊んでいる2人の画面には「あなた」が出ている', players.every(Boolean), players);
  ok('3 結果まで、観戦の画面に「あなた」が一度も出ず、結果は名前で出る', !you.length && seats.some((x) => main.includes(x)), { you, main, seats });
  await hideAtEnd(ctx, eye, 'ゲスト1', 4);
  return { out, main, miss };
}
async function bombsWatch(ctx) {
  const { host, guests: [, eye], ok, sleep, shot } = ctx;
  await threeSeats(ctx);
  const n = await q(eye, () => window.__s.n);
  ok('前提: 3人より多い対局', n >= 3, n);
  ok('前提: 始まる', await waitFor(eye, () => window.__s.phase === 'play', null, 15000));
  await sleep(400);
  // ホストは5個の枠をいっぱいにした形で送る（送った知らせが観戦の画面に名前で出るか）
  await q(host, () => { const s = window.__s, me = window.__o.me; if (s.phase === 'play' && s.out[me] === null) window.__o.onMove({ t: 'send', n: s.sent[me] + 1, k: 5 }); });
  const sent = await waitFor(eye, () => /ホスト → .+ に 5個/.test(document.querySelector('#status').innerText.replace(/\s+/g, ' ')), null, 6000);
  await shot(eye, 'bombs-watch-play');
  // 人は何もしない（爆弾が爆発して脱落する）
  await waitFor(eye, () => window.__s.out.some((v) => v !== null), null, 60000);
  await sleep(500);
  await shot(eye, 'bombs-watch-left');
  const end = await waitFor(eye, () => window.__s.phase === 'end', null, 60000);
  await waitStamp([eye]);
  await sleep(1500);
  await shot(eye, 'bombs-watch-end');
  const said = await saidOf(eye, 'のこり|→|勝ち|脱落'), you = await saidOf(eye, 'あなた'), main = await text(eye, '#status > .status-main');
  const v = await q(eye, () => ({ names: [...document.querySelectorAll('#board .cc-opp-name')].map((e) => e.textContent), res: window.__G.result(window.__s), seats: window.__o.names }));
  const mine = await saidOf(host, 'あなた');
  ok('1 送った知らせが「ホスト → ◯◯ に 5個」と名前で出る', sent, said);
  ok('2 だれかが脱落すると「のこり◯人」が出る', said.some((t) => new RegExp(`のこり\\s*${n - 1}\\s*人`).test(t)), said);
  ok('前提: 遊んでいる人の画面には「あなた」が出ている', mine.length > 0, mine);
  ok('3 決着まで、観戦の画面に「あなた」が一度も出ない', end && !you.length, { you, said });
  ok('4 結果と札が、席の名前で出る', v.res && main.includes(plain(v.seats[v.res.winners[0]])) && v.names.length === n && v.seats.every((x, i) => v.names[i].includes(plain(x))), { main, v });
  await hideAtEnd(ctx, eye, 'ゲスト1', 5);
  return { main, said };
}

/* ---------- 紙相撲: 小窓を開いている間のキー ---------- */
async function sumoKey(ctx) {
  const { host, guests: [guest], pages, ok, sleep, shot } = ctx;
  // 送った「トン」（ゲスト）と、ホストが送った力士の位置を書き留める。押した動き（ボタンの hit）は両方で数える
  for (const p of pages) await q(p, () => {
    const js = JSON.stringify, jp = JSON.parse;
    window.__taps = 0; window.__hits = 0; window.__st = null;
    JSON.stringify = function (...a) { const v = a[0]; if (v?.type === 'live' && v.d?.k === 'tap') window.__taps++; if (v?.type === 'live' && v.d?.k === 'st') window.__st = jp(js(v.d)); return js.apply(this, a); };
    JSON.parse = function (...a) { const v = jp.apply(this, a); if (v?.type === 'live' && v.d?.k === 'st') window.__st = v.d; return v; };
  });
  await startGame(ctx);
  for (const p of pages) ok('前提: 取り組みが始まる', await waitFor(p, () => window.__st?.g?.phase === 'fight', null, 20000));
  for (const p of pages) await q(p, () => { const b = [...document.querySelectorAll('#board button')].find((x) => x.onpointerdown && x.offsetParent); new MutationObserver((l) => { if (l.some((m) => b.classList.contains('hit'))) window.__hits++; }).observe(b, { attributes: true, attributeFilter: ['class'] }); document.activeElement?.blur?.(); });
  const snap = (p) => q(p, () => ({ taps: window.__taps, hits: window.__hits, w: window.__st?.w.map((x) => [x[0], x[1], x[3]]), phase: window.__st?.g.phase }));
  // 小窓が開いたまま Space を5回（小窓の欄やボタンから選びを外して、ページの上で押した形）
  const press = async (p, n = 5) => { for (let i = 0; i < n; i++) { await q(p, () => document.activeElement?.blur?.()); await p.keyboard.press('Space'); await sleep(60); } };
  const out = {};
  for (const [who, p] of [['ゲスト', guest], ['ホスト', host]]) {
    for (const [name, open, shut] of [['音の大きさ', '#btn-sound', '閉じる'], ['部屋を出ますか', '#btn-leave', '残る']]) {
      await waitFor(p, () => window.__st?.g?.phase === 'fight', null, 8000);
      await p.click(open);
      ok(`前提: ${who}の画面に「${name}」の小窓が開く`, await waitFor(p, () => !!document.querySelector('.invite-pop:not(.closing)'), null, 3000));
      await sleep(400);
      const a = await snap(p);
      await press(p);
      await sleep(500);
      const b = await snap(p), still = await q(p, () => !!document.querySelector('.invite-pop:not(.closing)'));
      if (who === 'ゲスト') await shot(p, name === '音の大きさ' ? 'sumo-vol' : 'sumo-leave');
      ok(`1 ${who}・${name}: 小窓が開いている間の Space 5回で、トンにならない`, still && b.hits === a.hits && b.taps === a.taps, { still, a, b });
      if (who === 'ホスト' && a.phase === 'fight' && b.phase === 'fight') ok(`2 ホスト・${name}: 力士も動かない`, b.w[0].every((v, i) => Math.abs(v - a.w[0][i]) < 0.002), { a: a.w, b: b.w });
      await p.locator('.invite-pop:not(.closing) button', { hasText: shut }).first().click();
      ok(`前提: ${who}の「${name}」が閉じる`, await waitFor(p, () => !document.querySelector('.invite-pop'), null, 3000));
    }
    await waitFor(p, () => window.__st?.g?.phase === 'fight', null, 8000);
    await sleep(200);
    const a = await snap(p);
    await press(p, 2);
    await sleep(600);
    const b = await snap(p);
    out[who] = { a, b };
    ok(`3 ${who}: 小窓を閉じると、Space でトンになる${who === 'ゲスト' ? '（2回送る）' : '（力士が動く）'}`, b.hits > a.hits && (who === 'ゲスト' ? b.taps === a.taps + 2 : Math.hypot(b.w[0][0] - a.w[0][0], b.w[0][1] - a.w[0][1]) > 0.005), { a, b });
  }
  return out;
}
