// UI・UX の26回目の待合室の分（2026-12-07。main.js の renderBoardLobby の .seat-board と slideSeats・readyButton の ready-ring・decorateFaces の away・状態の欄）を、3人の部屋で確かめる play-two.mjs 用の台本。
//   node tools/play-two.mjs tictactoe --guests 2 --no-start --script tools/probes/uiux26-lobby.mjs --out <フォルダ>
// 見ること:
//  2 席の枠が2つで名前の札が座る・観戦の列に3人目と（部屋を作った人だけ）予備の CPU の札・席の枠を押してから札を押すと入れ替わり、どの画面でも札が滑る・
//    席を選んでいないときに名前を押しても席は変わらない・ゲストの枠は押せない・くじも今までどおり席が変わる
//  4 状態の欄は「待合室」だけ・ゲストの「✋ 準備OK」に輪（ready-ring）、押すと外れる
//  7 ほかの画面へ行った人の札が薄くなって 💤（away）、戻ると外れる
// 席の丸で CPU（1）と詳細設定（3）は1人で見られるので tools/probes/uiux26-lobby-steps.json（play-shot.mjs 用）。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
export default async function ({ host, guests, shot, sleep }) {
  const [g1, g2] = guests;
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); };
  const q = (p, fn, arg) => p.evaluate(fn, arg);
  const seats = (p) => q(p, () => [...document.querySelectorAll('.seat-slot')].map((s) => s.querySelector('li')?.textContent.replace(/[✋💤🌱👑🔥].*$/u, '').trim() ?? '').join('|'));
  const watch = (p) => q(p, () => [...document.querySelectorAll('.seat-watch li')].map((l) => l.dataset.tag === 'cpu-spare' ? 'CPU予備' : l.textContent.replace(/[✋💤🌱👑🔥].*$/u, '').trim()).join('|'));
  // 動いている札の数のいちばん多いとき（ms の間 見張る）
  const moving = (p, ms) => q(p, (ms) => new Promise((done) => { let n = 0; const t0 = performance.now(); const look = () => { n = Math.max(n, document.getAnimations().filter((a) => a.effect?.target?.matches?.('.seat-board li[data-tag]')).length); if (performance.now() - t0 < ms) setTimeout(look, 20); else done(n); }; look(); }), ms);
  await host.waitForSelector('#board .seat-board');
  await sleep(1500);
  await shot(host, '1-host');
  await shot(g1, '1-guest');

  // 2026-12-10 の UI・UX の32回目の4で「待合室」の行もやめた（状態の欄は知らせがあるときだけ）
  ok('4 状態の欄は空（部屋を作った人）', (await q(host, () => document.getElementById('status').textContent.trim())) === '');
  ok('4 状態の欄は空（ゲスト）', (await q(g1, () => document.getElementById('status').textContent.trim())) === '');
  ok('4 ゲストの準備OK に輪', await q(g1, () => [...document.querySelectorAll('#dock .btn')].some((b) => b.textContent === '✋ 準備OK' && b.classList.contains('ready-ring') && getComputedStyle(b).animationName !== 'none')), await q(g1, () => [...document.querySelectorAll('#dock .btn')].map((b) => `${b.textContent}:${b.className}:${getComputedStyle(b).animationName}`)));
  ok('4 観戦の人の準備OK は光らない', !(await q(g2, () => [...document.querySelectorAll('#dock .btn')].some((b) => b.classList.contains('ready-ring')))));

  const s0 = await seats(host);
  ok('2 席の枠が2つ・名前の札が座る', (await q(host, () => document.querySelectorAll('.seat-slot').length)) === 2 && s0.split('|').every(Boolean), s0);
  ok('2 部屋を作った人の観戦の列に3人目と予備の CPU', (await watch(host)).endsWith('CPU予備') && (await watch(host)).split('|').length === 2, await watch(host));
  ok('2 ゲストの観戦の列に予備の CPU は無い・枠は押せない', !(await watch(g1)).includes('CPU予備') && !(await q(g1, () => !!document.querySelector('.seat-slot.can'))), await watch(g1));
  ok('2 選ぶ欄は無い', !(await q(host, () => !!document.querySelector('#board .seat-board select, #board .lobby-pick'))));

  // 席を選んでいないときに名前を押しても席は変わらない（小さな札が出る）
  await host.click('.seat-watch li[data-m]');
  await sleep(400);
  ok('2 席を選んでいないときは名前を押しても席が変わらない', (await seats(host)) === s0);
  ok('2 名前を押すと小さな札', await q(host, () => !!document.querySelector('.profile-card, .profile-pop, [class*="profile"]:not(.can-profile)')), await q(host, () => [...document.querySelectorAll('[class*="profile"]')].map((e) => e.className).slice(0, 4)));
  await host.keyboard.press('Escape');
  await sleep(300);

  // 2番手の席を選んで、観戦の人を座らせる
  await host.click('.seat-slot[data-slot="1"] .seat-slot-h');
  await sleep(300);
  ok('2 席の枠を押すと選ばれる', await q(host, () => document.querySelector('.seat-slot[data-slot="1"]').classList.contains('pick') && document.querySelector('.seat-board').classList.contains('picking')));
  await shot(host, '2-picked');
  const gBefore = await seats(g1);
  await host.click('.seat-watch li[data-m]');
  const [mh, mg] = await Promise.all([moving(host, 500), moving(g1, 1800)]);
  const s1 = await seats(host);
  ok('2 札を押すとその人が席に座る', s1 !== s0 && s1.split('|')[0] === s0.split('|')[0] && (await watch(host)).startsWith(s0.split('|')[1]), `${s0} → ${s1}／観戦 ${await watch(host)}`);
  ok('2 部屋を作った人の画面で札が滑る', mh >= 2, mh);
  ok('2 ゲストの画面でも席が変わって札が滑る', (await seats(g1)) !== gBefore && mg >= 2, `${gBefore} → ${await seats(g1)}／動いた札 ${mg}`);
  await sleep(600);
  await shot(host, '3-seated');

  // CPU を座らせる・席どうしを入れ替える
  await host.click('.seat-slot[data-slot="1"] .seat-slot-h');
  await host.click('.seat-watch li[data-tag="cpu-spare"]');
  await sleep(500);
  ok('2 予備の CPU の札を押すと CPU が座る', (await seats(host)).split('|')[1] === '🤖 CPU', await seats(host));
  await host.click('.seat-slot[data-slot="1"] .seat-slot-h');
  await host.click('.seat-slot[data-slot="0"] li');
  await sleep(500);
  ok('2 ほかの席の人を押すと入れ替わる', (await seats(host)).split('|')[0] === '🤖 CPU' && (await seats(host)).split('|')[1] === s0.split('|')[0], await seats(host));

  // くじ
  const lot = await host.$('.lobby-lot');
  ok('2 くじのボタンがある', !!lot);

  // 4 準備OK を押すと輪が外れる（席にいる人で見る。いま席にいるのは部屋を作った人と CPU なので、g1 を座らせてから）
  await host.click('.seat-slot[data-slot="0"] .seat-slot-h');
  await host.click('.seat-watch li[data-m]');
  await sleep(1200);
  const seated = (await q(g1, () => [...document.querySelectorAll('#dock .btn')].some((b) => b.classList.contains('ready-ring')))) ? g1 : g2;
  await seated.click('#dock .btn.ready-ring');
  await sleep(600);
  ok('4 準備OK を押すと輪が外れる', !(await q(seated, () => [...document.querySelectorAll('#dock .btn')].some((b) => b.classList.contains('ready-ring')))));

  // 7 よそ見中の印（g2 がほかの画面へ行ったふり）
  const hide = (p, on) => q(p, (on) => { Object.defineProperty(document, 'visibilityState', { value: on ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  await hide(g2, true);
  await sleep(1500);
  ok('7 ほかの画面へ行った人の札が薄くなって 💤', (await q(host, () => document.querySelectorAll('.seat-board li.away .face-away').length)) === 1 && (await q(host, () => Number(getComputedStyle(document.querySelector('.seat-board li.away')).opacity))) < 1);
  await shot(host, '4-away');
  await hide(g2, false);
  await sleep(1500);
  ok('7 戻ると 💤 が外れる', (await q(host, () => document.querySelectorAll('.seat-board li.away').length)) === 0);

  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : v === false)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / ') + '\n' + JSON.stringify(checks, null, 1));
  return checks;
}
