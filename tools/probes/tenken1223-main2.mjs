// 2026-12-23 の網羅点検の直し（main.js のもう一回・待った・席・部屋コード・名前の表示）を、本物の部屋で確かめる台本。
//   node tools/run-checks.mjs tools/probes/tenken1223-main2.mjs [名前]
//   review  ふりかえりの「もう一回」も全員の OK で始まる（#65）。ホストがふりかえりを見ている間は20秒を止め、見終わってから数え直す（#66）
//   hide    隠した人の名前が、ほかの人の画面の履歴に「隠した人」と出ない（#111）
//   limit   時間切れのお知らせにタグの字が混じらない（#62）
//   seat    席の枠 → CPU の席の札で入れ替わる（#70）。CPU に負けただけの表彰（#82）と成績の画面の文（#74）
//   undo    伏せ駒ありでは「待った」が出ない（#22）
//   code    部屋コードの欄に、招待の文・全角・変換の途中の字を入れる（#72・#73）
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

export const checks = {
  review: { game: 'tictactoe', args: ['--guests', '2', '--rule', 'players=2'], max: 150 },
  hide: { game: 'tictactoe', args: ['--guests', '1'], max: 90 },
  limit: { game: 'tictactoe', args: ['--guests', '1', '--rule', 'time=5'], max: 60 },
  seat: { game: 'gomoku', args: ['--guests', '0'], max: 60 },
  undo: { game: 'sukumi', args: ['--guests', '0', '--rule', 'fuse=true'], max: 90 },
  code: { game: 'tictactoe', args: ['--guests', '0'], max: 60 },
};
export default kit({ review, hide, limit, seat, undo, code });

const saved = (p, c) => q(p, (k) => JSON.parse(sessionStorage.getItem('bg2-room-' + k)), c);
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; do { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 150)); } while (Date.now() < end); return v; };
const text = (p, sel) => q(p, (s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ') ?? '', sel);
const toasts = (p) => q(p, () => {
  window.__toasts = [];
  new MutationObserver((rs) => rs.forEach((r) => r.addedNodes.forEach((n) => window.__toasts.push(n.textContent)))).observe(document.getElementById('toast'), { childList: true, subtree: true });
});
const press = (p, sel, name) => p.locator(sel, { hasText: name }).first().click();
// 参りました
const giveUp = async (p) => { await press(p, '#controls button', '参りました'); await press(p, '.leave-pop .invite-actions button', '参りました'); };

async function review(ctx) {
  const { host, guests: [a, w], ok, code, sleep, shot, pages } = ctx;
  for (const p of pages) await grabState(p, 'tictactoe');
  await startGame(ctx);
  await sleep(2500);
  for (const [p, i, n] of [[host, 0, 1], [a, 3, 2], [host, 1, 3], [a, 4, 4], [host, 2, 5]]) {
    await q(p, (i) => window.__o.onMove(i), i);
    await until(async () => (await Promise.all(pages.map(async (x) => (await saved(x, code)).moves.length === n))).every(Boolean));
  }
  await Promise.all([a, w].map((p) => p.waitForSelector('.again-box', { timeout: 10000 })));
  await sleep(1500);
  const r0 = (await saved(host, code)).round;
  await press(w, '#controls button', 'ふりかえり');
  await sleep(300);
  ok('観戦の人のふりかえりに、始められるボタンが無い', !(await q(w, () => [...document.querySelectorAll('#screen-play button')].some((b) => b.offsetParent && b.textContent.includes('もう一回')))));
  // ホストが見ている間
  await toasts(host);
  await press(host, '#controls button', 'ふりかえり');
  await sleep(600);
  ok('ゲストの画面も止まる（減る帯が無く、OK は押せる）', await q(a, () => !document.querySelector('.again-drain') && !!document.querySelector('#dock .again-ok')?.checkVisibility({ visibilityProperty: true }) && /ふりかえり/.test(document.getElementById('status').innerText)));
  ok('ホストのふりかえりにも OK と待合室へが出る', await q(host, () => ['.again-ok', '.dock-home'].every((c) => document.querySelector('#dock ' + c)?.checkVisibility({ visibilityProperty: true }))), await text(host, '#dock'));
  await shot(host, 'review-host', { full: true });
  await shot(a, 'review-guest');
  await sleep(22000);
  ok('22秒たっても待合室へ戻らない', (await saved(host, code)).round === r0 && !(await q(host, () => window.__toasts)).some((t) => /そろわなかった/.test(t)), await q(host, () => window.__toasts));
  // ゲストがふりかえりから OK しても、ホストの OK を待つ
  await press(a, '#dock button', 'もう一回');
  await sleep(1500);
  ok('ゲストだけの OK では始まらない', (await saved(host, code)).round === r0 && (await saved(host, code)).again?.ids.length === 1, (await saved(host, code)).again);
  await press(host, '#controls button', '終わり');
  await sleep(500);
  const at = await q(host, () => parseFloat(document.querySelector('.again-ok .again-drain')?.style.getPropertyValue('--again-at')));
  const at2 = await q(a, () => parseFloat(document.querySelector('.again-bar .again-drain')?.style.getPropertyValue('--again-at')));
  ok('見終わったら、残り時間がはじめから動く', at < 1500 && at2 < 1500, [at, at2]);
  await shot(host, 'review-end');
  await press(host, '#dock button', 'もう一回');
  ok('全員の OK で次が始まる', await until(async () => { const s = await saved(host, code); return s.round > r0 && s.order && !s.moves.length; }), (await saved(host, code)).round);
}

async function hide(ctx) {
  const { host, guests: [a], ok, code, sleep, shot, menu } = ctx;
  const id = (await saved(a, code)).myId;
  await host.click(`.lobby-faces li[data-m="${id}"]`);
  await press(host, '.profile-pop button', '隠す');
  await startGame(ctx);
  await sleep(2500);
  await giveUp(host);
  await a.waitForSelector('.again-box', { timeout: 10000 });
  await sleep(500);
  await a.click('#dock .dock-home');
  const open = async (p) => { const sum = p.locator('.lobby-history summary', { hasText: 'この部屋の対局' }); await sum.waitFor(); await sleep(800); await sum.click(); await p.click('.hist-card'); return q(p, () => [document.querySelector('.hist-pop').innerText, document.querySelector('.hist-win').textContent, document.querySelector('.hist-card').getAttribute('aria-label')]); };
  const g = await open(a), h = await open(host);
  ok('隠された人の画面には元の名前で出る', /勝ち: .*ゲスト1/.test(g[0]) && !/隠した人/.test(g.join()), g);
  ok('隠した人の画面では伏せる', /勝ち: 🙈 隠した人/.test(h[0]) && h[1] === '🙈' && !/ゲスト1/.test(h.join()), h);
  await shot(host, 'hide-host');
  await shot(a, 'hide-guest');
  await host.click(`.lobby-faces li[data-m="${id}"]`);
  await press(host, '.profile-pop button', '隠すのをやめる');
  await sleep(300);
  ok('隠すのをやめたら前の行も元の名前に戻る', /勝ち: .*ゲスト1/.test(await text(host, '.hist-pop')), await text(host, '.hist-pop'));
}

async function limit(ctx) {
  const { host, guests: [a], ok, sleep } = ctx;
  await startGame(ctx);
  for (const p of [host, a]) await toasts(p);
  await waitFor(a, () => window.__toasts.some((t) => /時間切れ/.test(t)), null, 15000);
  await sleep(300);
  const t = await q(a, () => window.__toasts.find((x) => /時間切れ/.test(x)));
  ok('お知らせに印だけが出る', t === '⏰ ○の時間切れ', t);
}

async function seat(ctx) {
  const { host, ok, code, sleep, shot } = ctx;
  const me = (await saved(host, code)).myId;
  await sleep(1000);
  const tap = async (s) => { await host.click(s); await sleep(500); };
  await tap('.seat-slot[data-slot="0"] .seat-slot-h');
  await tap('.seat-slot[data-slot="1"] li');
  const s1 = await saved(host, code);
  ok('自分の席 → CPU の席の札で入れ替わる', JSON.stringify(s1.pick) === JSON.stringify(['cpu', me]) && !s1.bench?.length, [s1.pick, s1.bench]);
  await shot(host, 'seat-swap');
  await tap('.seat-slot[data-slot="0"] .seat-slot-h');
  await tap('.seat-slot[data-slot="1"] li');
  ok('CPU の席 → 自分の札でも入れ替わる', JSON.stringify((await saved(host, code)).pick) === JSON.stringify([me, 'cpu']), (await saved(host, code)).pick);
  await tap('.seat-slot[data-slot="0"] .seat-slot-h');
  await tap('.seat-watch li[data-tag="cpu-spare"]');
  const s2 = await saved(host, code);
  ok('観戦の列の CPU の札なら、CPU が座って自分は観戦', JSON.stringify(s2.pick) === JSON.stringify(['cpu', 'cpu']) && s2.bench.includes(me), [s2.pick, s2.bench]);
  await tap('.seat-slot[data-slot="0"] .seat-slot-h');
  await tap(`.seat-watch li[data-m="${me}"]`);
  await startGame(ctx);
  await sleep(2500);
  await giveUp(host);
  await host.waitForSelector('.again-box', { timeout: 10000 });
  await sleep(500);
  await host.click('#dock .dock-home');
  await press(host, 'summary', 'この部屋の成績'); // 表彰のボタンは畳んである成績表の中
  await sleep(500);
  await press(host, 'button', 'お開きの表彰');
  await sleep(500);
  const aw = await text(host, '.award-pop');
  ok('CPU に負けただけなら「引き分け」と言わない', /まだ、人の勝ちはありません/.test(aw) && !/引き分け/.test(aw), aw);
  await shot(host, 'award');
  await press(host, '.award-pop button', '閉じる');
  await sleep(500);
  await host.click(`.lobby-faces li[data-m="${me}"]`); // 成績は自分の名前の札の中
  await sleep(300);
  await press(host, '.profile-pop button', '成績');
  await sleep(500);
  const rk = await q(host, () => document.querySelector('.rank-per')?.textContent ?? '');
  ok('成績の画面に「エアホッケーは数えません」が無い', /勝ちはオンライン/.test(rk) && !/エアホッケー/.test(rk), rk);
}

async function undo(ctx) {
  const { host, ok, sleep, shot, timeLeft } = ctx;
  await grabState(host, 'sukumi');
  await startGame(ctx);
  await sleep(2500);
  const has = () => q(host, () => [...document.querySelectorAll('#controls button')].some((b) => b.textContent === '待った'));
  const move = async () => { // 自分の番に1手打ち、また自分の番になるまで待つ
    const n = await q(host, () => window.__o.canMove && (window.__o.onMove(window.__G.cpu(window.__s, window.__o.me, { level: 'weak' })), true));
    await sleep(600);
    await waitFor(host, () => window.__o.canMove || window.__G.result(window.__s), null, Math.min(15000, timeLeft()));
    await sleep(300);
    return n;
  };
  await waitFor(host, () => window.__o?.canMove, null, 10000);
  ok('1手打てた', await move());
  ok('伏せ駒ありでは「待った」が出ない', !(await has()));
  await shot(host, 'undo');
  await q(host, () => { window.__G.noUndo = () => false; });
  await move();
  ok('比べ: 出してよいときは「待った」が出る', await has());
}

async function code(ctx) {
  const { host, ok, sleep, base, shot, watchErr } = ctx;
  const p = await host.context().browser().newContext().then((c) => c.newPage());
  p.setDefaultTimeout(8000);
  watchErr('ホーム', p);
  await p.goto(base);
  if (await p.isVisible('#btn-join-open')) await p.click('#btn-join-open'); // 持ち主でない人のホームでは、はじめから開いている
  await sleep(400);
  const fill = async (t) => { await q(p, (t) => { const e = document.getElementById('join-code'); e.focus(); e.value = t; e.dispatchEvent(new Event('input', { bubbles: true })); }, t); return q(p, () => [document.getElementById('join-code').value, document.getElementById('code-boxes').innerText.replace(/\s+/g, '')]); };
  const r1 = await fill('四目並べで対戦しよう！ いま1人・あと1人入れます。部屋コード: K7QX');
  ok('4文字までは今までの取り方', r1[0].length === 5, r1);
  const r2 = await fill('四目並べで対戦しよう！ いま1人・あと1人入れます。部屋コード: K7QX2');
  ok('招待の文から部屋コードだけを取り出す', r2.join() === 'K7QX2,K7QX2', r2);
  await fill('');
  // 日本語の変換の途中（本物の変換と同じ合図を送る）
  await p.focus('#join-code');
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Input.imeSetComposition', { text: 'Ｋ７Ｑ', selectionStart: 3, selectionEnd: 3 });
  const c1 = await q(p, () => [document.getElementById('join-code').value, document.getElementById('code-boxes').innerText.replace(/\s+/g, '')]);
  ok('変換の途中は欄を書き換えず、箱には半角で出る', c1.join() === 'Ｋ７Ｑ,K7Q', c1);
  await cdp.send('Input.insertText', { text: 'Ｋ７Ｑ' });
  await sleep(100);
  ok('変換が済んだら欄も半角にそろう', (await q(p, () => document.getElementById('join-code').value)) === 'K7Q', await q(p, () => document.getElementById('join-code').value));
  await p.keyboard.type('z2');
  ok('5文字そろうと、その部屋へ入る小窓が出る', await p.waitForSelector('#ask-name').then(() => true, () => false));
  await p.fill('#ask-name', 'ためし');
  await p.press('#ask-name', 'Enter');
  // だれもいない部屋の箱も同じ
  await p.waitForSelector('.no-room input', { timeout: 15000 });
  await p.focus('.no-room input');
  await cdp.send('Input.imeSetComposition', { text: 'Ａ', selectionStart: 1, selectionEnd: 1 });
  const cells = () => q(p, () => [...document.querySelectorAll('.no-room .code-boxes span')].map((c) => c.textContent).join(''));
  ok('その場で直す箱: 続けて打つとはじめから（変換の途中）', (await cells()) === 'A', await cells());
  await cdp.send('Input.insertText', { text: 'Ａ' });
  await sleep(100);
  ok('その場で直す箱: 変換が済んだら半角', (await cells()) === 'A' && (await q(p, () => document.querySelector('.no-room input').value)) === 'A', await cells());
  await shot(p, 'no-room');
  await p.context().close();
}
