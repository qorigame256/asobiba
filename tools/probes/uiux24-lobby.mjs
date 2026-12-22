// UI・UX の24回目の待合室の4つ（2026-12-06。main.js の seatDots・renderRoomBar の nm-chip・lobbyDock の dock-inv・drawPanel の draw-q・toast の --dock-h）を、2人の部屋で確かめる play-two.mjs 用の台本。
//   node tools/play-two.mjs daifugo --guests 0 --no-start --script tools/probes/uiux24-lobby.mjs --out <フォルダ>
//   変更前の絵と寸法だけ撮るとき（前の版を --app で見せる）: 環境変数 UIUX24_BEFORE=1 を付ける。
// 見ること:
//  3 席の点（8つ・あと7人 → 人が入ると あと6人）
//  10 ひとりの間は下の段の「招待する」に輪・状態の欄の説明の2行が無い → 人が入ると輪のある「招待する」が消える（置き場所は 2026-12-22 から。UI・UX の38回目の10）
//  11 部屋の名前は 🏷 の札で開き、Enter で決めると閉じて札に名前（2026-12-22 から。38回目の6）。抽選の説明は「？」で開く
//  6 待合室で「📣 せかす」のお知らせが、下に留めた段（#dock）の上に出る（重ならない）
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。寸法は「寸法:」で始まる名前で返す。
export default async function ({ host, join, shot, sleep }) {
  const before = process.env.UIUX24_BEFORE === '1';
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); };
  const q = (p, fn, arg) => p.evaluate(fn, arg);
  const top = (p, sel) => q(p, (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : null; }, sel);
  await host.waitForSelector('#board .lobby-list');
  await sleep(1500);
  await shot(host, '1-alone');
  checks['寸法: 部屋の帯の高さ px'] = await q(host, () => Math.round(document.getElementById('room-bar').getBoundingClientRect().height));
  checks['寸法: 状態の欄の高さ px'] = await q(host, () => Math.round(document.getElementById('status').getBoundingClientRect().height));
  checks['寸法: 人の一覧の上端 px'] = await top(host, '#board .lobby-list');
  checks['寸法: 抽選の欄の高さ px'] = await q(host, () => { const e = document.querySelector('.lg-acts'); return e ? Math.round(e.getBoundingClientRect().height) : null; });
  if (!before) {
    ok('10 ひとりの間は招待するに輪', await q(host, () => getComputedStyle(document.querySelector('#dock .dock-inv') ?? document.body).animationName === 'u24-ring'));
    ok('10 状態の欄の説明の2行が無い', !(await q(host, () => document.querySelector('#status .status-sub')?.textContent ?? '')).includes('招待する'));
    ok('3 席の点が8つ・あと7人', await q(host, () => document.querySelectorAll('.seat-dots .seat').length === 8 && document.querySelector('.seat-left b')?.textContent === '7'), await q(host, () => document.querySelector('.seat-dots')?.getAttribute('aria-label')));
    ok('11 名前の欄は閉じている', !(await q(host, () => !!document.querySelector('#room-bar .lobby-roomname'))));
    await host.click('.nm-chip');
    await sleep(300);
    await shot(host, '2-name-open');
    ok('11 名前を付けるで欄が開く', await q(host, () => document.activeElement?.closest?.('.lobby-roomname') !== null && !!document.activeElement?.closest?.('.lobby-roomname')));
    await host.keyboard.type('金曜の部屋');
    await host.keyboard.press('Enter');
    await sleep(600);
    ok('11 Enter で決めると閉じて帯に名前', await q(host, () => !document.querySelector('#room-bar .lobby-roomname') && document.querySelector('.nm-chip')?.textContent === '🏷 金曜の部屋' && document.getElementById('room-name').hidden));
    // 抽選の説明は 2026-12-10 から「🎰 抽選」の小さな札の下（UI・UX の32回目の5。前は「？」で開いた）
    ok('11 抽選の説明は閉じている', await q(host, () => !document.querySelector('.draw-menu-note')));
    await host.click('.lg-acts .lg-draw');
    await sleep(300);
    await shot(host, '3-named-q');
    // 2026-12-18 から説明の文はやめ、ボタンの中の小さな絵（UI・UX の36回目の8）。説明は読み上げ（aria-label）にだけ残す
    ok('11 抽選を押すとボタンに絵と、読み上げに説明', await q(host, () => document.querySelectorAll('.draw-menu .dm-pic').length === 2 && /直近\d+回/.test(document.querySelector('.draw-menu button')?.getAttribute('aria-label') ?? '') && !document.querySelector('.draw-menu-note')));
    await host.click('.lg-acts .lg-draw');
  }
  await join('はなこ');
  await sleep(700);
  await shot(host, '4-two');
  await sleep(1500);
  if (!before) {
    ok('10 人が入ると輪が止まる', await q(host, () => !document.querySelector('#dock .dock-inv') && !document.getElementById('btn-invite').hidden));
    ok('3 人が入ると あと6人', await q(host, () => document.querySelector('.seat-left b')?.textContent === '6' && document.querySelectorAll('.seat-dots .seat.man').length === 2));
  }
  // 6 お知らせ（ゲストが準備OK をまだ押していないので、ホストに「📣 せかす」が出る）
  await host.click('#dock button:has-text("せかす")');
  await sleep(450);
  await shot(host, '5-toast');
  const r = await q(host, () => {
    const t = document.getElementById('toast').getBoundingClientRect();
    const d = document.getElementById('dock').getBoundingClientRect();
    return { toastBottom: Math.round(t.bottom), dockTop: Math.round(d.top), gap: Math.round(d.top - t.bottom) };
  });
  checks['寸法: お知らせの下端と下の段の上端の間 px（負は重なり）'] = r.gap;
  if (!before) ok('6 お知らせが下の段に重ならない', r.gap >= 0, r);
  const bad = Object.entries(checks).filter(([k, v]) => !k.startsWith('寸法') && !(Array.isArray(v) ? v[0] : v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join('・'));
  return checks;
}
