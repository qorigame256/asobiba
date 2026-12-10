// UI・UX の17回目（2026-12-01）の待合室の分を、人が3人いる部屋で撮る play-two.mjs 用の台本。
// 使い方: node tools/play-two.mjs reversi --guests 2 --no-start --script tools/probes/uiux17-lobby.mjs --out <フォルダ>
// 見るもの: 準備OK の名前の札（点線→緑の ✋）・いま見ている物の印（📖・🔍）・部屋のしかけの札・投票と抽選の札の印・くじで名前が滑る動き。
export default async function ({ host, guests, shot, sleep }) {
  const [g1, g2] = guests;
  const out = {};
  const faces = (p) => p.evaluate(() => [...document.querySelectorAll('.lobby-faces li')].map((li) => `${li.className}|${li.textContent}`));
  await sleep(1500);
  out.before = await faces(host);
  // 1人目のゲストが準備OK
  await g1.click('#dock >> text=✋ 準備OK');
  await sleep(1500);
  out.afterReady = await faces(host);
  // 2人目のゲストが遊び方を開く・1人目がゲームを変える小窓…はゲストに無いので、詳細設定を開く
  await g2.click('#btn-howto');
  // 投票の欄（details.lobby-rules.vote-pick）が先にあるので外す（前は投票の欄を開いていた。2026-12-01 の Codex の点検）
  out.opened = await g1.evaluate(() => { const d = document.querySelector('#board details.lobby-rules:not(.vote-pick)'); if (d) d.open = true; return d?.querySelector('summary')?.textContent ?? null; });
  await sleep(1800);
  out.looks = await host.evaluate(() => [...document.querySelectorAll('.face-look')].map((x) => x.textContent));
  await shot(host, 'host-lobby', { full: true });
  // ホストが部屋のしかけの札（勝ち残り）を押す → ゲストに札が出る
  await host.click('.toggle-chip >> text=勝ち残り');
  await sleep(1500);
  out.hostTip = await host.evaluate(() => document.querySelector('.toggle-tip')?.textContent ?? null);
  out.guestChips = await g1.evaluate(() => [...document.querySelectorAll('.toggle-chip')].map((x) => `${x.className}|${x.textContent}`));
  // 2人目のゲストが投票する（全部のゲームの札の欄を開いて押す）
  await g2.click('#btn-howto');
  await g2.evaluate(() => { const d = document.querySelector('details.vote-pick'); d.open = true; d.querySelector('.vote-tile').click(); });
  await sleep(1500);
  out.voteMarks = await host.evaluate(() => [...document.querySelectorAll('.vote-top .voter')].map((x) => `${x.className}|${x.textContent}`));
  // くじ: ホストが押して、ゲストの画面で名前が動いているか
  const lot = await host.$('.lobby-lot');
  if (lot && !(await lot.isDisabled())) {
    // くじで並びが変わらない回は滑らないので、並びが変わるまで5回まで押し直す（前は1回だけ押し、変わらない回だと動きの数が0のままだった。2026-12-01）
    // 席ごとの名前（ホストは選ぶ欄の値、ゲストは字。選ぶ欄の textContent は選択肢を全部含むので並びが変わっても同じになる）
    // 2026-12-07 から席は名前の札（main.js の renderBoardLobby の .seat-slot。前は .lobby-pick の選ぶ欄）。席ごとの札の鍵（人の id か cpu0…）で並びを見る
    const order = (p) => p.evaluate(() => [...document.querySelectorAll('.seat-slot li[data-tag]')].map((li) => li.dataset.tag).join('|'));
    const count = (p, ms) => p.evaluate((ms) => new Promise((ok) => { let n = 0; const t0 = performance.now(); const look = () => { n = Math.max(n, document.getAnimations().filter((a) => a.effect?.target?.matches?.('.seat-board li[data-tag]')).length); if (performance.now() - t0 < ms) setTimeout(look, 20); else ok(n); }; look(); }), ms);
    out.lotTries = 0;
    for (let i = 0; i < 5; i++) {
      const before = await order(host);
      const gBefore = await order(g1);
      out.lotTries++;
      await (await host.$('.lobby-lot')).click();
      const [h, g] = await Promise.all([count(host, 400), count(g1, 1500)]); // ゲストは届くまで少し待って数える（0 ならゲストの画面では滑っていない）
      if ((await order(host)) !== before) { out.lotAnimHost = h; out.lotAnimGuest = g; out.lotGuestChanged = (await order(g1)) !== gBefore; break; }
      await sleep(600);
    }
    await sleep(600);
    out.lotAnimGuestAfter = await g1.evaluate(() => document.querySelector('.seat-slots')?.textContent);
  }
  // 抽選: ホストが始めて、1人目が1つ選ぶ
  await host.click('.lg-acts .lg-draw'); // 2026-12-10 から「🎰 抽選」の「👥 みんなで選ぶ」（UI・UX の32回目の5）
  await host.click('.draw-menu button:has-text("みんなで選ぶ")');
  await sleep(1500);
  await g1.evaluate(() => document.querySelector('.draw-tiles .vote-tile')?.click());
  await sleep(1500);
  out.drawMarks = await host.evaluate(() => [...document.querySelectorAll('.draw-tiles .voter')].map((x) => `${x.className}|${x.textContent}`));
  await shot(host, 'host-draw', { full: true });
  await shot(g1, 'guest-draw', { full: true });
  return out;
}
