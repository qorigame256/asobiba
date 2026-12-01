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
  await g1.evaluate(() => { const d = document.querySelector('#board details.lobby-rules'); if (d) d.open = true; });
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
    await lot.click();
    await sleep(120);
    out.lotAnimHost = await host.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.lobby-pick')).length);
    await sleep(600);
    out.lotAnimGuestAfter = await g1.evaluate(() => document.querySelector('.lobby-pick')?.textContent);
  }
  // 抽選: ホストが始めて、1人目が1つ選ぶ
  await host.click('text=🎰 遊びの抽選');
  await sleep(1500);
  await g1.evaluate(() => document.querySelector('.draw-tiles .vote-tile')?.click());
  await sleep(1500);
  out.drawMarks = await host.evaluate(() => [...document.querySelectorAll('.draw-tiles .voter')].map((x) => `${x.className}|${x.textContent}`));
  await shot(host, 'host-draw', { full: true });
  await shot(g1, 'guest-draw', { full: true });
  return out;
}
