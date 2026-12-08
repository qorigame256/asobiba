// お開きの表彰をすぐ閉じたとき、勝ちの音と紙吹雪が出ないかを、人が2人いる部屋で見る play-two.mjs 用の台本（2026-12-08）。
// 使い方: node tools/play-two.mjs tictactoe --guests 1 --no-start --script tools/probes/award-close.mjs --out <フォルダ>
//   まとめて流すのは tools/probes/unverified-1203.mjs（award-close）。
// 見るもの: 2026-12-04 の Codex の点検の直し（main.js の showAward の cheer が、閉じている途中（.closing）の小窓では鳴らさない）。
//   表彰の札をめくる形（下の順位から）になるのは、勝ち数のちがう人が2人以上いるときだけなので、マルバツを3局打ってホスト2勝・ゲスト1勝にする。
//   ホストが「🏆 お開きの表彰」を押したらすぐ「閉じる」を押し、その後3秒のあいだに紙吹雪（.confetti）が出たら NG（投げる）。
//   音（勝ちの音）は紙吹雪と同じ所で鳴らすので、紙吹雪で見分ける（鳴らした音の長さも参考に result に残す）。
export default async function ({ host, guests, readyAll, menu, shot, sleep }) {
  const [g1] = guests;
  const out = {};
  await sleep(2500);
  await readyAll();
  await host.click('#dock button:has-text("始める")');
  await sleep(3000);
  // 先に打った人が自分の段をそろえて勝つ（もう一回で1番手が入れ替わるので、3局で ホスト2勝・ゲスト1勝 になる。tools/probes/uiux21-room.mjs と同じ打ち方）
  const plan = new Map([[host, [0, 1, 2, 6, 7]], [g1, [3, 4, 5, 8]]]);
  const playOne = async () => {
    for (let k = 0; k < 12; k++) {
      let moved = false;
      for (const [p, cells] of plan) {
        const free = await p.evaluate((cells) => cells.find((i) => document.querySelectorAll('#board .ttt-cell')[i]?.classList.contains('playable')), cells);
        if (free === undefined) continue;
        await p.locator('#board .ttt-cell').nth(free).click();
        moved = true;
        await sleep(900);
        break;
      }
      if (!moved) await sleep(700);
      if (await host.evaluate(() => !document.querySelector('#board .ttt-cell.playable') && /勝ち|引き分け|負け/.test(document.querySelector('#status')?.textContent ?? ''))) break;
    }
    await sleep(4000);
  };
  await playOne();
  for (let n = 0; n < 2; n++) {
    for (const p of [host, g1]) await p.click('button.again-ok').catch(() => {});
    await sleep(4500);
    await playOne();
  }
  out.tally = await host.evaluate(() => document.querySelector('.tally, .room-tally')?.textContent.trim().slice(0, 80) ?? null);
  await menu(host, '待合室へ').catch(() => { out.menuSkipped = true; }); // もう一回がそろわず待合室へ戻っていたら押さない
  await sleep(1500);
  // 「みんなで待合室へ戻りますか？」の確かめの窓が出ていたら「待合室へ」
  await host.evaluate(() => [...document.querySelectorAll('[role=alertdialog] button')].find((b) => /待合室へ/.test(b.textContent))?.click());
  await sleep(2500);

  // 紙吹雪と鳴らした音を覚える（両方の画面）
  const watch = () => {
    window.__confetti = 0;
    window.__sounds = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('confetti')) window.__confetti++; }).observe(document.body, { childList: true });
    const orig = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) { window.__sounds.push(Math.round((this.buffer?.duration ?? 0) * 1000)); return orig.apply(this, a); };
  };
  await host.evaluate(watch);
  await g1.evaluate(watch);
  out.awardClick = await host.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('お開きの表彰')); b?.click(); return !!b; });
  if (!out.awardClick) throw new Error('NG 「お開きの表彰」が無い ' + JSON.stringify(out));
  await host.waitForSelector('.award-pop .aw-flip', { timeout: 5000 }); // 札をめくる形で開いた（勝ち数のちがう人が2人）
  await host.click('.award-pop:not(.closing) .invite-actions button:has-text("閉じる")');
  await g1.waitForSelector('.award-pop:not(.closing) .invite-actions button', { timeout: 5000 }).then(() => g1.click('.award-pop:not(.closing) .invite-actions button:has-text("閉じる")')).catch(() => { out.guestNoPop = true; });
  await sleep(3000); // 1位をめくる時刻（0.5＋0.9秒＋0.35秒）を過ぎるまで待つ
  out.host = await host.evaluate(() => ({ confetti: window.__confetti, sounds: window.__sounds, pop: !!document.querySelector('.award-pop') }));
  out.guest = await g1.evaluate(() => ({ confetti: window.__confetti, sounds: window.__sounds, pop: !!document.querySelector('.award-pop') }));
  await shot(host, 'after-close');
  if (out.host.confetti || out.guest.confetti) throw new Error('NG すぐ閉じたのに紙吹雪が出た ' + JSON.stringify(out));
  return out;
}
