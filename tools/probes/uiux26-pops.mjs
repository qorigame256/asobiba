// UI・UX の26回目の小窓の分（2026-12-07。main.js の askYesNo・showHostLeft）を、2人の部屋で確かめる play-two.mjs 用の台本。
//   node tools/play-two.mjs gomoku --rule players=2 --script tools/probes/uiux26-pops.mjs --out <フォルダ>
// 見ること:
//  6 「みんなで待合室へ」「待合室へ」の確認がアプリの小窓で出る（ブラウザの確認の窓は1回も出ない）・目立つボタン（安全な側）で閉じると何も起きない・する側で進む
//  5 部屋を作った人が部屋を出ると、ゲストの画面に「部屋を作った人が出ました」の小窓。「盤を見る」で閉じる・「ホームへ」でホームへ戻る
// ゲームの中の確認（util.js の askSure）は tools/probes/uiux26-resign-steps.json（play-shot.mjs 用。将棋の投了）。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
export default async function ({ host, guests, menu, shot, sleep }) {
  const [g1] = guests;
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); };
  const q = (p, fn, arg) => p.evaluate(fn, arg);
  // ブラウザの確認の窓が出たら数える（出ないはず）
  for (const p of [host, g1]) await q(p, () => { window.__native = 0; for (const k of ['confirm', 'alert', 'prompt']) window[k] = () => { window.__native++; return true; }; });
  const pop = (p) => q(p, () => { const x = document.querySelector('.leave-pop:not(.closing)'); return x ? { title: x.querySelector('.invite-title')?.textContent, say: x.querySelector('.leave-say')?.textContent ?? '', pic: !!x.querySelector('.leave-pic, .host-left-sum'), btns: [...x.querySelectorAll('.invite-actions .btn')].map((b) => `${b.textContent}:${b.classList.contains('primary') ? 'primary' : 'secondary'}`) } : null; });
  const press = (p, text) => p.click(`.leave-pop:not(.closing) .invite-actions .btn:has-text("${text}")`);
  const inLobby = (p) => q(p, () => document.getElementById('screen-play').classList.contains('in-lobby')); // 2026-12-10 から状態の欄に「待合室」の行は無い
  await sleep(3000);

  // 6 ゲスト: 待合室へ（自分だけ）
  await menu(g1, '待合室へ');
  await sleep(900);
  const a = await pop(g1);
  ok('6 ゲストの「待合室へ」が小窓で出る', a?.title === '待合室へ行きますか？' && a.pic && a.btns[0] === '残る:primary', a);
  await shot(g1, '1-guest-away');
  await press(g1, '残る');
  await sleep(500);
  ok('6 「残る」で小窓が閉じて盤のまま', !(await pop(g1)) && !(await inLobby(g1)));
  await menu(g1, '待合室へ');
  await sleep(400);
  await press(g1, '待合室へ');
  await sleep(800);
  ok('6 「待合室へ」で待合室を見る', await inLobby(g1));
  await g1.click('text=対局に戻る').catch(() => {});
  await sleep(800);

  // 6 ホスト: みんなで待合室へ
  await menu(host, 'みんなで待合室へ');
  await sleep(900);
  const b = await pop(host);
  ok('6 「みんなで待合室へ」が小窓で出る', b?.title === 'みんなで待合室へ戻りますか？' && b.say === '途中の対局は成績に数えません' && b.pic && b.btns[0] === '続ける:primary', b);
  await shot(host, '2-host-all');
  await host.keyboard.press('Escape');
  await sleep(500);
  ok('6 Esc で閉じると何も起きない', !(await pop(host)) && !(await inLobby(host)));

  // 5 部屋を作った人が出る
  await host.click('#btn-leave');
  await sleep(600);
  await press(host, '出る');
  await sleep(2500);
  const c = await pop(g1);
  ok('5 ゲストに「部屋を作った人が出ました」の小窓', c?.title === '部屋を作った人が出ました' && c.btns[0] === 'ホームへ:primary' && c.btns.length === 2, c);
  await shot(g1, '3-host-left');
  await press(g1, c?.btns[1]?.split(':')[0] ?? '盤を見る');
  await sleep(500);
  ok('5 「盤を見る」で閉じて部屋に残る', !(await pop(g1)) && !(await q(g1, () => document.getElementById('screen-play').hidden)));
  ok('6 ブラウザの確認の窓は1回も出ていない', (await q(host, () => window.__native)) === 0 && (await q(g1, () => window.__native)) === 0);

  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : v === false)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / ') + '\n' + JSON.stringify(checks, null, 1));
  return checks;
}
