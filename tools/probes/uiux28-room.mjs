// UI・UX の28回目（2026-12-08。room.md「UI・UX の28回目」）のうち部屋の中の分を、人が2〜3人の部屋で確かめる play-two.mjs 用の台本。
//   node tools/play-two.mjs gomoku --rule players=2 --no-start --script tools/probes/uiux28-room.mjs --out <フォルダ>
// 見ること:
//  9 ほかのタブを見ている間に人が入る・対局が始まると、タブの名前に出る。タブに戻ると消える（隠れたタブは visibilityState を書き換えてまねる）
//  2 名前を押すと出る名前の札に 隠す・通報・退出（退出はホストだけ）。待合室に「部屋の人」の列は出ない。対局中は盤に名前の無い人がいれば列が出て、そこから退出させられる
//  3 お知らせが続くと積まれる
//  8 部屋コードを押すと写り、コードの字は残って「コピーしました」が出る（クリップボードは偽物に差し替えて、渡った字を見る）
//  7 音の大きさの小窓のスピーカーの絵と、上のボタンの絵
//  1 鍵のパスワードをまちがえると、パスワードの欄が赤くなって欄の下に一言（お知らせは出ない）
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
const SEL = '.turn-card[data-m], .lobby-list li[data-m], .lobby-faces li[data-m]';
export default async function ({ host, guests, join, readyAll, shot, sleep, code }) {
  const [g1] = guests;
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); if (!v && info !== undefined) console.log('      ' + JSON.stringify(info)); };
  const q = (p, fn, arg) => p.evaluate(fn, arg);
  const hide = (p, on) => q(p, (h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  const openName = (p, name) => q(p, ([sel, n]) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.includes(n)); e?.click(); return !!e; }, [SEL, name]);
  const acts = (p) => q(p, () => [...document.querySelectorAll('.profile-pop .pf-acts button')].map((b) => b.textContent));
  const toasts = (p) => q(p, () => [...document.querySelectorAll('#toast .toast-it:not(.out)')].map((t) => t.textContent));
  await sleep(1500);

  // 9 人が入った（ホストのタブが隠れている間）
  await hide(host, true);
  const g2 = await join('はな');
  await host.waitForFunction(() => document.title.includes('入りました'), null, { timeout: 8000 }).catch(() => {});
  const t1 = await q(host, () => document.title);
  ok('9 隠れたタブで人が入るとタブの名前に出る', /はな.*が入りました/.test(t1) && t1.startsWith('● '), t1);
  await hide(host, false);
  await sleep(200);
  const t2 = await q(host, () => document.title);
  ok('9 タブに戻ると消える', !t2.includes('入りました'), t2);

  // 2 名前の札
  ok('2 待合室に「部屋の人」の列は出ない', !(await q(host, () => document.querySelector('.member-panel'))));
  await openName(host, 'ゲスト1');
  await sleep(300);
  const ha = await acts(host);
  ok('2 ホストの名前の札に 隠す・通報・退出', ha.join('|') === '🙈隠す|🚩通報|🚪退出', ha);
  await shot(host, '2-host-profile');
  await q(host, () => document.body.click());
  await openName(g1, 'ホスト');
  await sleep(300);
  const ga = await acts(g1);
  ok('2 ゲストの名前の札は 隠す・通報 だけ', ga.join('|') === '🙈隠す|🚩通報', ga);
  await g1.click('.profile-pop .pf-acts button:has-text("隠す")');
  await sleep(400);
  ok('2 隠すと名前の札が閉じ、名前が伏せられる', await q(g1, () => !document.querySelector('.profile-pop') && document.getElementById('board').textContent.includes('隠した人')));
  await openName(g1, '隠した人');
  await sleep(300);
  const gb = await acts(g1);
  ok('2 隠した人の札は「隠すのをやめる」', gb[0] === '🙈隠すのをやめる', gb);
  await g1.click('.profile-pop .pf-acts button:has-text("隠すのをやめる")');
  await sleep(2600); // 隠す・やめるのお知らせが消えるまで

  // 3 お知らせを積む
  await g1.click('#btn-beginner');
  await sleep(150);
  await g1.click('#btn-beginner');
  await sleep(350);
  const ts = await toasts(g1);
  ok('3 続けて出たお知らせが2枚積まれる', ts.length === 2 && ts[0].includes('付けました') && ts[1].includes('外しました'), ts);
  await shot(g1, '3-toasts');
  await sleep(3600);
  ok('3 時間がたつと全部消える', (await q(g1, () => document.querySelectorAll('#toast .toast-it').length)) === 0);

  // 8 部屋コード
  await q(host, () => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } }); });
  await host.click('#btn-code');
  await sleep(300);
  const c = await q(host, () => ({ copied: window.__copied, tip: !document.getElementById('code-copied').hidden && document.getElementById('code-copied').textContent, code: document.getElementById('room-code').textContent }));
  ok('8 部屋コードが写り、字は残って「コピーしました」', c.copied === code && c.tip === 'コピーしました' && c.code.includes(code), c);
  await shot(host, '8-code');
  await sleep(1800);
  ok('8 「コピーしました」は消える', await q(host, () => document.getElementById('code-copied').hidden));

  // 7 音の大きさ
  await host.click('#btn-sound');
  await sleep(400);
  const setVol = (k, v) => q(host, ([key, val]) => { const r = document.querySelector(`.vol-box input[data-k="${key}"]`); r.value = String(val); r.dispatchEvent(new Event('input', { bubbles: true })); }, [k, v]);
  const vol = () => q(host, () => ({ btn: document.getElementById('btn-sound').textContent, se: document.querySelectorAll('.vol-row:nth-of-type(1) .wv.on').length, voice: document.querySelectorAll('.vol-row:nth-of-type(2) .wv.on').length, mute: [...document.querySelectorAll('.vol-spk')].map((s) => s.classList.contains('mute')) }));
  const rows = await q(host, () => [...document.querySelectorAll('.vol-box .vol-row')].map((r) => r.querySelectorAll('.vol-spk .wv').length));
  ok('7 棒の横にスピーカーの絵（波3本）が2つ', rows.join() === '3,3', rows);
  await setVol('se', 20); await setVol('voice', 20);
  const v1 = await vol();
  ok('7 小さい音は波1本・ボタンは 🔈', v1.btn === '🔈' && v1.se === 1 && v1.voice === 1, v1);
  await setVol('voice', 50);
  const v2 = await vol();
  ok('7 大きい方の段でボタンが 🔉', v2.btn === '🔉' && v2.se === 1 && v2.voice === 2, v2);
  await shot(host, '7-volume');
  await setVol('se', 0); await setVol('voice', 100);
  const v3 = await vol();
  ok('7 0 は ×・100 は波3本で 🔊', v3.btn === '🔊' && v3.se === 0 && v3.mute[0] && v3.voice === 3 && !v3.mute[1], v3);
  await setVol('se', 80);
  await host.keyboard.press('Escape');
  await sleep(300);

  // 1 鍵のパスワードをまちがえる
  await host.click('.dock-inv, #btn-invite:not([hidden])');
  await host.click('button:has-text("鍵をかける")');
  await host.fill('#ask-lock', 'neko');
  await host.press('#ask-lock', 'Enter');
  await sleep(500);
  await host.keyboard.press('Escape');
  const g3 = await join('けん');
  await g3.waitForSelector('#ask-pw');
  await g3.fill('#ask-pw', 'inu');
  await g3.press('#ask-pw', 'Enter');
  await g3.waitForSelector('.pw-ask .field-note', { timeout: 8000 }).catch(() => {});
  await sleep(300);
  const pw = await q(g3, () => ({ note: document.querySelector('.invite-pop:not(.closing) .pw-ask .field-note')?.textContent, bad: !!document.querySelector('.invite-pop:not(.closing) #ask-pw.field-bad'), toast: [...document.querySelectorAll('#toast .toast-it')].map((t) => t.textContent) }));
  ok('1 パスワードちがいは欄の下に出て、お知らせは出ない', pw.note === 'パスワードがちがいます' && pw.bad && !pw.toast.some((t) => t.includes('ちがいます')), pw);
  await shot(g3, '1-password');
  await g3.fill('#ask-pw', 'i');
  ok('1 打ち直すと消える', await q(g3, () => !document.querySelector('.pw-ask .field-note') && !document.querySelector('#ask-pw.field-bad')));
  await g3.fill('#ask-pw', 'neko');
  await g3.press('#ask-pw', 'Enter');
  await sleep(1500);
  ok('1 正しいパスワードで入れる', await q(host, () => document.getElementById('board').textContent.includes('けん')));

  // 9 対局が始まった（ゲストのタブが隠れている間）
  await hide(g1, true);
  await readyAll();
  await host.click('#dock button:has-text("始める")');
  await sleep(4000);
  const t3 = await q(g1, () => document.title);
  ok('9 隠れたタブで対局が始まるとタブの名前に出る', t3.startsWith('● 始まりました') || t3.startsWith('● あなたのターン'), t3);
  await hide(g1, false);

  // 2 対局中: 盤に名前の無い人（観戦の人）がいれば「部屋の人」の列が出て、そこから退出させられる
  await q(host, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); });
  await sleep(300);
  const chips = await q(host, () => [...document.querySelectorAll('.member-panel .member-chips li')].map((li) => li.textContent));
  ok('2 対局中のメニューに「部屋の人」の名前の列', chips.length >= 1 && chips.some((n) => n.includes('けん') || n.includes('はな')), chips);
  await shot(host, '2-menu-chips', { full: true });
  await host.click('.member-panel .member-chips li:has-text("けん")');
  await sleep(300);
  await host.click('.profile-pop .pf-acts button:has-text("退出")');
  await sleep(500);
  await host.click('.invite-pop:not(.closing) .btn:has-text("退出させる")');
  await sleep(2000);
  ok('2 名前の札から退出させられる', await q(g3, () => document.body.textContent.includes('退出させられました')));

  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return checks;
}
