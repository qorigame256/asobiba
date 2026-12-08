// 席を引き継いだあとも、名前の札の「勝った遊び」が残るか（2026-11-18 の Codex の点検の直し。main.js の replaceMember が S.history の i も新しい id に移す）を見る play-two.mjs 用の台本。
//   node tools/play-two.mjs tictactoe --script tools/probes/rejoin-history.mjs --out <フォルダ>
// すること: マルバツで部屋を作った人が「参りました」→ ゲストの勝ち → ゲストが同じ端末（同じ入れ物）の新しいタブで、同じ名前で入り直す（新しい id が前の席を引き継ぐ）
//   → 部屋を作った人がゲストの名前の札を開き、「勝った遊び: マルバツ」があるかを見る。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
export default async function ({ host, guests, shot, sleep, base, code }) {
  const [g] = guests;
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); };
  const q = (p, fn, arg) => p.evaluate(fn, arg);
  const myId = (p) => q(p, () => document.querySelector('.turn-card.mine')?.dataset.m ?? null);
  await sleep(2500);
  // ゲストの番なら1手打ってから、部屋を作った人の番に参りました
  if (!(await q(host, () => !!document.querySelector('#controls button') && [...document.querySelectorAll('#controls button')].some((b) => b.textContent.includes('参りました'))))) {
    await g.waitForSelector('#board .ttt-cell.playable');
    await g.click('#board .ttt-cell.playable >> nth=0');
  }
  await host.waitForSelector('#controls button:has-text("参りました")', { timeout: 15000 });
  await host.click('#controls button:has-text("参りました")');
  await host.click('.leave-pop .invite-actions button:has-text("参りました")');
  await g.waitForSelector('.again-box', { timeout: 15000 });
  const oldId = await myId(g);
  const name = await q(g, () => document.querySelector('.turn-card.mine')?.textContent ?? '');
  await sleep(800);
  // 入り直す前に、名前の札に「勝った遊び」が出ていること（見方が合っているか）
  await host.click(`.turn-card[data-m="${oldId}"]`);
  const before = await q(host, () => document.querySelector('.profile-pop')?.textContent ?? '');
  ok('入り直す前: ゲストの名前の札に「勝った遊び: マルバツ」', before.includes('勝った遊び: マルバツ'), before);
  await host.click(`.turn-card[data-m="${oldId}"]`); // もう一度押すと閉じる
  // 同じ入れ物（同じ端末）の新しいタブで入り直す
  const g2 = await g.context().newPage();
  await g2.goto(`${base}?room=${code}`);
  const ask = g2.locator('#ask-name');
  try { await ask.waitFor({ timeout: 4000 }); await ask.fill('ゲスト1'); await ask.press('Enter'); } catch { /* 名前を覚えていて聞かれない */ }
  await g2.waitForSelector('#screen-play:not([hidden])');
  await sleep(2500);
  const newId = await q(host, (oldId) => [...document.querySelectorAll('.turn-card[data-m]')].map((e) => e.dataset.m).find((m) => m !== oldId && !document.querySelector(`.turn-card.mine[data-m="${m}"]`)) ?? null, oldId);
  ok('入り直したゲストが前の席を引き継いだ（新しい id）', !!newId && newId !== oldId, `${oldId} → ${newId}（${name}）`);
  await host.click(`.turn-card[data-m="${newId}"]`);
  await sleep(300);
  const after = await q(host, () => document.querySelector('.profile-pop')?.textContent ?? '');
  ok('入り直したあと: ゲストの名前の札に「勝った遊び: マルバツ」が残る', after.includes('勝った遊び: マルバツ'), after);
  await shot(host, 'rejoin-profile');
  if (Object.values(checks).some((v) => (Array.isArray(v) ? !v[0] : !v))) throw new Error('NG: ' + JSON.stringify(checks));
  return checks;
}
