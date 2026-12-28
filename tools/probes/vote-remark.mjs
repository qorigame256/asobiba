// 投票と抽選の札の印が、選び直し・入れ直しでもう一度落ちてくるか（2026-12-01 の Codex の点検の直し2つ。main.js の voterMarks と voteTile・投票の欄の覚えの消し方）を見る play-two.mjs 用の台本。
//   node tools/play-two.mjs tictactoe --no-start --script tools/probes/vote-remark.mjs --out <フォルダ>
// すること: ゲストが投票の小窓（2026-12-28 から。前は待合室の下の欄）で A → B → A と選び直す → A をもう一度押して取り消す（0票）→ A に入れ直す。
//   そのたびに、部屋を作った人とゲストの画面の「みんなが遊びたいゲーム」（.vote-top）の札に、落ちてくる印（.voter.voter-in）が足されたかを見張る。
//   続けて部屋を作った人が「🎰 遊びの抽選」を始め、ゲストが抽選の札（.draw-tiles）で A → B → A と選び直す。
//   投票の札の A → B → A は、0票の札の覚えを消す所（votedTiles）でも通るので、voterMarks の「ほかの札の覚えを消す」行を見分けるのは抽選の札のほう（壊す確認で確かめた）。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
export default async function ({ host, guests, shot, sleep }) {
  const [g] = guests;
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); };
  const watch = () => {
    window.__vin = [];
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        for (const v of [n, ...n.querySelectorAll('.voter')]) {
          const ctx = v.closest('.draw-tiles') ? 'draw' : v.closest('.vote-top') ? 'vote' : null;
          if (!v.matches('.voter.voter-in') || !ctx) continue;
          window.__vin.push({ t: Date.now(), ctx, g: v.closest('.vote-tile')?.querySelector('.vote-name, .dz-nm b')?.textContent ?? '' }); // .dz-nm b は抽選の札（2026-12-22 から）
        }
      }
    }).observe(document.body, { subtree: true, childList: true });
  };
  await host.waitForSelector('#board .seat-board');
  await g.waitForSelector('.lg-vote');
  await sleep(800);
  await host.evaluate(watch);
  await g.evaluate(watch);
  await g.click('.lg-vote'); await g.waitForSelector('.picker-pop .tile');
  const names = await g.evaluate(() => [...document.querySelectorAll('.picker-pop .game-cat[data-cat="board"] .tile:not([disabled]) .tile-nm')].slice(0, 2).map((e) => e.textContent));
  await g.keyboard.press('Escape'); await sleep(300);
  const [A, B] = names;
  const vote = (name) => g.evaluate((name) => {
    document.querySelector('.lg-vote').click();
    [...document.querySelectorAll('.picker-pop:not(.closing) .tile')].find((t) => t.querySelector('.tile-nm')?.textContent === name).click();
  }, name);
  // 押してから 2 秒のうちに、その札に落ちてくる印が足されたか（部屋を作った人・ゲスト）。押した本人の画面は押したその場で描き直すので、押す前から数える
  const fell = async (name, ctx = 'vote', act = vote) => {
    const t0 = Date.now() - 20;
    await act(name);
    await sleep(2000); // 中継サーバーが混んでいると、部屋を作った人の画面に届くまで1秒を超えることがある
    const look = (p) => p.evaluate(([t0, name, ctx]) => window.__vin.filter((x) => x.t >= t0 && x.g === name && x.ctx === ctx).length, [t0, name, ctx]);
    return { host: await look(host), guest: await look(g) };
  };
  const tops = (p) => p.evaluate(() => [...document.querySelectorAll('.vote-top .vote-tile')].map((t) => `${t.querySelector('.vote-name')?.textContent}:${t.querySelectorAll('.voter').length}`).join(' '));

  const f1 = await fell(A);
  ok(`1回目の A（${A}）で印が落ちてくる`, f1.host > 0 && f1.guest > 0, JSON.stringify(f1));
  const f2 = await fell(B);
  ok(`B（${B}）に選び直すと印が落ちてくる`, f2.host > 0 && f2.guest > 0, JSON.stringify(f2));
  const f3 = await fell(A);
  ok('A に選び直すと、2回目の A の印も落ちてくる', f3.host > 0 && f3.guest > 0, `${JSON.stringify(f3)}／${await tops(host)}`);
  await shot(host, 'aba-host');
  await vote(A); // 同じ札をもう一度押すと取り消し（0票）
  await sleep(1200);
  ok('取り消すと札が消える（0票）', (await tops(host)) === '', await tops(host));
  const f4 = await fell(A);
  ok('最後の1票を取り消して入れ直すと印が落ちてくる', f4.host > 0 && f4.guest > 0, `${JSON.stringify(f4)}／${await tops(host)}`);
  await shot(host, 'revote-host');

  // 抽選の札
  await host.click('.lg-acts .lg-draw'); // 2026-12-10 から「🎰 抽選」の「👥 みんなで選ぶ」（UI・UX の32回目の5）
  await host.click('.draw-menu button:has-text("みんなで選ぶ")');
  await g.waitForSelector('.draw-tiles .vote-tile');
  await sleep(800);
  const [DA, DB] = await g.evaluate(() => [...document.querySelectorAll('.draw-tiles .vote-tile .dz-nm b')].slice(0, 2).map((e) => e.textContent));
  const pick = (name) => g.evaluate((name) => [...document.querySelectorAll('.draw-tiles .vote-tile')].find((t) => t.querySelector('.dz-nm b')?.textContent === name).click(), name);
  const d1 = await fell(DA, 'draw', pick);
  ok(`抽選: 1回目の A（${DA}）で印が落ちてくる`, d1.host > 0 && d1.guest > 0, JSON.stringify(d1));
  const d2 = await fell(DB, 'draw', pick);
  ok(`抽選: B（${DB}）に選び直すと印が落ちてくる`, d2.host > 0 && d2.guest > 0, JSON.stringify(d2));
  const d3 = await fell(DA, 'draw', pick);
  ok('抽選: A に選び直すと、2回目の A の印も落ちてくる', d3.host > 0 && d3.guest > 0, JSON.stringify(d3));
  await shot(host, 'draw-aba-host');
  if (Object.values(checks).some((v) => (Array.isArray(v) ? !v[0] : !v))) throw new Error('NG: ' + JSON.stringify(checks));
  return checks;
}
