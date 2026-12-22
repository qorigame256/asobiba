// UI・UX の21回目（2026-12-03）の部屋の分を、人が2人いる部屋で撮る play-two.mjs 用の台本。
// 使い方: node tools/play-two.mjs tictactoe --guests 1 --no-start --script tools/probes/uiux21-room.mjs --out <フォルダ>
// 見るもの: 「🌱 はじめて」の印（両方の画面・遊んだことのある端末に替えたら消える）・招待の QR を押すと画面いっぱい・
//   1局打ったあとの名前の札の「あなたと ◯勝・◯敗」・お開きの表彰を下の順位からめくる。
export default async function ({ host, guests, readyAll, menu, shot, sleep }) {
  const [g1] = guests;
  const out = {};
  const faces = (p) => p.evaluate(() => [...document.querySelectorAll('.lobby-list li, .lobby-faces li')].map((li) => li.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)));

  // 1: はじめての印（だれもまだマルバツを遊んでいない）
  await sleep(2500);
  out.newHost = await faces(host);
  out.newGuest = await faces(g1);
  await shot(host, 'lobby-new', { full: true });
  // ゲストの端末を「マルバツを遊んだことがある」に替えて開き直す → 両方の画面からゲストの印が消える
  await g1.evaluate(() => { const r = JSON.parse(localStorage.getItem('bg-records') ?? '{}'); localStorage.setItem('bg-records', JSON.stringify({ ...r, games: { ...(r.games ?? {}), tictactoe: { p: 1, w: 0 } } })); });
  await g1.reload();
  await sleep(4500);
  out.afterPlayedHost = await faces(host);
  out.afterPlayedGuest = await faces(g1);

  // 2: 招待の QR コードを押すと画面いっぱい
  await host.click('.dock-inv, #btn-invite:not([hidden])');
  await host.waitForSelector('.invite-qr.can-zoom', { timeout: 8000 });
  await host.click('.invite-qr.can-zoom');
  await sleep(500);
  out.qrFull = await host.evaluate(() => { const f = document.querySelector('.qr-full'); const s = f?.querySelector('svg')?.getBoundingClientRect(); return f ? { svg: [Math.round(s.width), Math.round(s.height)], code: f.querySelector('.qr-full-code')?.textContent, bg: getComputedStyle(f).backgroundColor } : null; });
  await shot(host, 'qr-full');
  await host.click('.qr-full');
  await sleep(300);
  out.qrClosed = await host.evaluate(() => !document.querySelector('.qr-full') && !!document.querySelector('.invite-qr'));
  await host.keyboard.press('Escape');
  await sleep(300);
  await host.evaluate(() => document.querySelector('.invite-pop .btn, .invite .btn-close, [data-close]')?.click());

  // 3: 1局打つ（番の来た人が自分の列のマスを押す。ホストは上の段、ゲストは中の段）
  await readyAll();
  await host.click('#dock button:has-text("始める")');
  await sleep(3000);
  // 先に打った人が自分の段をそろえて勝つ（もう一回で1番手が入れ替わるので、3局で 2勝・1勝 になる）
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
  out.status = await host.evaluate(() => document.querySelector('#status')?.textContent.trim().slice(0, 60));

  // 4: 名前の札（順番の帯の相手の札）に「あなたと」
  for (const [p, nm] of [[host, 'host'], [g1, 'guest']]) {
    await p.evaluate(() => { for (const c of document.querySelectorAll('.turn-card[data-m]')) { c.click(); if (document.querySelector('.profile-pop .pf-vs')) return; } });
    await sleep(900);
    out['vs_' + nm] = await p.evaluate(() => { const v = document.querySelector('.profile-pop .pf-vs'); return v ? { text: v.textContent.trim(), bar: [...v.querySelectorAll('.pf-vs-bar i')].map((i) => Math.round(i.getBoundingClientRect().width)) } : document.querySelector('.profile-pop')?.textContent ?? null; });
    await shot(p, 'profile-' + nm);
    await p.mouse.click(5, 5);
  }

  // あと2局（2局目はゲストが1番手で勝つ・3局目はホストが勝つ）→ ホスト2勝・ゲスト1勝
  for (let n = 0; n < 2; n++) {
    for (const p of [host, g1]) await p.click('button.again-ok').catch(() => {});
    await sleep(4500);
    await playOne();
  }
  for (const [p, nm] of [[host, 'host'], [g1, 'guest']]) {
    await p.evaluate(() => { for (const c of document.querySelectorAll('.turn-card[data-m]')) { c.click(); if (document.querySelector('.profile-pop .pf-vs')) return; } });
    await sleep(900);
    out['vs3_' + nm] = await p.evaluate(() => document.querySelector('.profile-pop .pf-vs')?.textContent.trim() ?? null);
    if (nm === 'host') await shot(p, 'profile3-host');
    await p.mouse.click(5, 5);
  }

  // 5: お開きの表彰（ホストが待合室へ戻って押す）。下の順位から表になるか、時刻ごとに伏せた札の数を見る
  out.rounds = await host.evaluate(() => document.querySelector('.tally, .room-tally')?.textContent.trim().slice(0, 60) ?? null);
  await menu(host, '待合室へ').catch(() => { out.menuSkipped = true; }); // もう一回がそろわず待合室へ戻っていたら押さない
  await sleep(2500);
  out.awardClick = await host.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('お開きの表彰')); b?.click(); return !!b; });
  const t0 = Date.now();
  const covers = () => g1.evaluate(() => [...document.querySelectorAll('.award-row')].map((r) => { const c = r.querySelector('.aw-cover'); return `${r.textContent.replace(/\s+/g, ' ').trim().slice(0, 18)}|${c ? getComputedStyle(c).opacity.slice(0, 4) : '-'}`; }));
  out.award = [];
  for (const at of [300, 1000, 1700, 2600]) {
    await sleep(Math.max(0, at - (Date.now() - t0)));
    out.award.push([at, await covers()]);
    if (at === 1000) await shot(g1, 'award-mid');
  }
  await shot(g1, 'award-end');
  return out;
}
