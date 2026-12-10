// UI・UX の32回目（2026-12-10）の、人が2人いる部屋で見る所を確かめる play-two.mjs 用の台本。
// 使い方: node tools/play-two.mjs tictactoe --no-start --script tools/probes/uiux32-two.mjs --out <フォルダ>
// 見るもの: ゲストの待合室（4 題名なし・5 札の中は「🎰 抽選」だけで押すとすぐみんなで選ぶ・10 部屋を作った人の札に 🔑・自分の札は朱の枠）、
//   対局の途中で見に来た待合室（4 知らせだけ）、結果の画面（1 下の段・2 人2人の成績の札）
export default async function ({ host, guests, readyAll, menu, shot, sleep }) {
  const g = guests[0];
  const out = {};
  await sleep(1500);
  out.guestLobby = await g.evaluate(() => ({
    title: getComputedStyle(document.getElementById('play-title')).display,
    acts: [...document.querySelectorAll('.lg-acts .btn')].map((b) => b.textContent),
    keyOn: [...document.querySelectorAll('.face-key')].map((k) => k.closest('li')?.dataset.m),
    selfName: document.querySelector('.face-self')?.textContent,
    hostId: null,
  }));
  await shot(g, 'guest-lobby');
  // ゲストの「🎰 抽選」はすぐみんなで選ぶ
  await g.click('.lg-acts .lg-draw');
  await host.waitForSelector('.draw-pop', { timeout: 8000 });
  out.drawOnHost = true;
  await shot(host, 'host-drawpop');
  // 抽選の小窓を閉じてから「🎰 抽選」で小窓に戻せる
  await host.click('.draw-pop .draw-close');
  await sleep(400);
  out.closed = await host.evaluate(() => !document.querySelector('.draw-pop'));
  await host.click('.lg-acts .lg-draw');
  await sleep(500);
  out.reopened = await host.evaluate(() => !!document.querySelector('.draw-pop'));
  // 2人とも同じ札を選ぶと決まる
  const pick = await host.evaluate(() => document.querySelector('.draw-pop .vote-tile')?.dataset.peek);
  await host.click('.draw-pop .vote-tile >> nth=0');
  await g.click('.draw-pop .vote-tile >> nth=0');
  await sleep(2500);
  out.drawn = { pick, now: await host.evaluate(() => document.getElementById('screen-play').dataset.game) };
  return out;
}
