// 2026-12-23 の網羅点検の直し（main.js の同期・復帰・席の引き継ぎ）を、2〜4人の部屋で確かめる台本。
//   node tools/run-checks.mjs tools/probes/tenken1223-main.mjs [名前]
//   sit    席に入る合図とほかの人の手が行き違っても、入った人が打てる（#64・#71）
//   host   部屋を作った人が招待リンクで入り直しても、作った人のまま戻る。打ちまちがえたコードで前の部屋の覚えが消えない（#59）
//   again  入り直した人の連勝・「隠す」が続き、「ゲスト の代わりに」と出ない（#60・#61・#113）
//   lobby  待合室を読み込み直しても、選んだ人数のまま（#63・#68）
//   prev   大富豪で入り直した人がいてもカード交換が続き（#69）、人数が減ったら交換なしで始まる（#67）
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const wide = ['--rule', 'size=wide', '--rule', 'players=3'];
export const checks = {
  sit: { game: 'tictactoe', args: [...wide, '--guests', '3'], max: 120 },
  host: { game: 'tictactoe', args: [...wide, '--guests', '2'], max: 180 },
  again: { game: 'tictactoe', args: [...wide, '--guests', '2'], max: 120 },
  lobby: { game: 'tictactoe', args: ['--guests', '1'], max: 90 },
  prev: { game: 'daifugo', args: ['--guests', '2'], max: 120 },
};
export default kit({ sit, host: hostBack, again, lobby, prev });

// いまの部屋の中身（タブごとの保存）。edit で書き換えてから読み込み直すと、その中身で始まる
const saved = (p, code) => q(p, (c) => JSON.parse(sessionStorage.getItem('bg2-room-' + c)), code);
const patch = async (p, code, v) => {
  await q(p, ([c, x]) => { const k = 'bg2-room-' + c; sessionStorage.setItem(k, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(k)), ...x })); Storage.prototype.setItem = () => {}; }, [code, v]); // 閉じるときの保存（main.js の pagehide）で書き換えを消さない
  await p.reload();
  await p.waitForSelector('#screen-play:not([hidden])');
};
const until = async (fn, ms = 10000) => { const end = Date.now() + ms; let v; do { v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 150)); } while (Date.now() < end); return v; };
const toasts = (p) => q(p, () => {
  window.__toasts = [];
  new MutationObserver((rs) => rs.forEach((r) => r.addedNodes.forEach((n) => window.__toasts.push(n.textContent)))).observe(document.getElementById('toast'), { childList: true, subtree: true });
});
// 同じ端末の新しいタブで、招待リンクから入る（名前を聞かれなければ、そのまま入れている）
async function newTab(page, base, code, name) {
  const t = await page.context().newPage();
  t.setDefaultTimeout(10000);
  await t.goto(`${base}?room=${code}`);
  const asked = await t.waitForSelector('#ask-name', { timeout: 1500 }).then(() => true, () => false);
  if (asked) { await t.fill('#ask-name', name); await t.press('#ask-name', 'Enter'); }
  await t.waitForSelector('#screen-play:not([hidden])');
  return [t, asked];
}

async function sit(ctx) {
  const { host, guests: [a, b, x], ok, code, sleep, shot, pages } = ctx;
  for (const p of pages) await grabState(p, 'tictactoe');
  await startGame(ctx);
  await sleep(2500);
  const ids = [];
  for (const p of pages) ids.push((await saved(p, code)).myId);
  const order = (await saved(host, code)).order;
  ok('席は ホスト・ゲスト1・ゲスト2、ゲスト3は観戦', JSON.stringify(order) === JSON.stringify(ids.slice(0, 3)), { order, ids });
  await q(host, () => window.__o.onMove(0));
  await until(async () => (await saved(a, code)).moves.length === 1);
  await b.click('#btn-leave');
  await b.locator('.invite-pop button', { hasText: '出る' }).first().click();
  const sitBtn = x.locator('#controls button', { hasText: 'の代わりに入る' });
  await sitBtn.waitFor();
  await toasts(x);
  // 席に入る合図のすぐあとに、番のゲスト1が打つ（ゲスト1の手が、ホストの「席を替えた」知らせより先に届く）
  await sitBtn.click({ noWaitAfter: true });
  await sleep(60); // 合図がホストに先に着くように少しだけ待つ（席の知らせが戻ってくるより前に打つ。待たないと運で手が先に着き、行き違いにならない）
  await q(a, () => window.__o.onMove(1));
  const seated = await until(async () => { const s = await saved(x, code); return s.order[2] === ids[3] && s.moves.length === 2; }, 8000);
  ok('入った人の画面の席が替わる', seated, await saved(x, code).then((s) => [s.order, s.moves]));
  ok('見ていた人の画面の席も替わる', await until(async () => (await saved(a, code)).order[2] === ids[3], 5000));
  ok('「代わりに入りました」と出る', (await q(x, () => window.__toasts)).some((t) => /あなたが .*ゲスト2.* の代わりに入りました/.test(t)), await q(x, () => window.__toasts));
  ok('入った人が打てる番になる', await waitFor(x, () => /あなたのターン/.test(document.getElementById('status').textContent), null, 5000));
  await shot(x, 'sit');
  await q(x, () => window.__o.onMove(2));
  ok('入った人の手が全員に届く', await until(async () => (await saved(host, code)).moves.length === 3 && (await saved(a, code)).moves.length === 3, 6000));
}

async function hostBack(ctx) {
  const { host, guests: [a], ok, code, sleep, shot, base, watchErr } = ctx;
  await startGame(ctx);
  await sleep(1500);
  const before = await saved(host, code);
  const cx = host.context();
  await host.close();
  // 閉じてすぐ: 前のタブの印が新しい間は返事を待ち、切れたら作った人として戻る
  const [t, asked] = await newTab({ context: () => cx }, base, code, 'ホスト');
  watchErr('ホスト2', t);
  const early = await q(t, () => JSON.parse(localStorage.getItem('bg-last-room')).data);
  ok('入り直しても前の部屋の覚えが残る', asked && early.isHost === true && early.myId === before.myId, [asked, early.isHost, early.members]);
  const back = await until(async () => { const s = await saved(t, code); return s.isHost && s.order?.length === 3 && s; }, 25000);
  ok('作った人のまま対局の続きに戻る', back && back.myId === before.myId && back.seed === before.seed, back);
  await sleep(1500);
  await shot(t, 'host-back');
  ok('盤が出て、待っている字が無い', await q(t, () => !/返事を待って|情報を待って/.test(document.getElementById('screen-play').textContent) && document.querySelectorAll('#board button').length > 10));
  ok('友だちの画面の部屋の人が3人のまま', (await saved(a, code)).members.length === 3);
  // 閉じて時間がたったあと: 名前も聞かずに戻る。先に、まちがえたコードを打って戻っても覚えが残る
  await t.close();
  const t2 = await cx.newPage();
  t2.setDefaultTimeout(10000);
  watchErr('ホスト3', t2);
  const wrong = code.slice(0, 4) + (code[4] === 'A' ? 'B' : 'A');
  await t2.goto(`${base}?room=${wrong}`);
  await t2.fill('#ask-name', 'ホスト');
  await t2.press('#ask-name', 'Enter');
  await t2.waitForSelector('#screen-play:not([hidden])');
  await sleep(6000);
  const keep = await q(t2, () => [JSON.parse(localStorage.getItem('bg-last-room')), JSON.parse(localStorage.getItem('bg-last-room-at'))]);
  ok('まちがえたコードで入っても前の部屋の覚えが残る', keep[0].code === code && keep[0].data.isHost && keep[1].code === code, [keep[0].code, keep[1]]);
  await t2.click('#btn-leave');
  await t2.waitForSelector('#screen-home:not([hidden])');
  ok('ホームに「↩ さっきの部屋へ」が出る', await waitFor(t2, () => /さっきの部屋へ/.test(document.getElementById('last-room').textContent), null, 20000));
  await shot(t2, 'last-room');
  await t2.goto(`${base}?room=${code}`);
  ok('時間がたったあとの招待リンクは、名前を聞かずに作った人で戻る', await until(async () => { const s = await saved(t2, code); return s?.isHost && s.order?.length === 3; }, 5000));
}

async function again(ctx) {
  const { host, guests: [a, b], ok, code, sleep, shot, base, watchErr } = ctx;
  await startGame(ctx);
  await sleep(1500);
  const s0 = await saved(host, code);
  const old = (await saved(a, code)).myId;
  // 3連勝の途中と「隠す」を、保存の書き換えで置く
  await patch(host, code, { hidden: [old], streak: { key: `tictactoe:${[...s0.order].sort().join(',')}`, counted: 'x', wins: { [old]: 3 } } });
  await patch(b, code, { hidden: [old] });
  await until(async () => (await saved(b, code)).streak?.wins?.[old] === 3);
  ok('比べ: 入り直す前は「3連勝中」が出ている', await waitFor(b, () => /3連勝中/.test(document.getElementById('screen-play').textContent), null, 5000));
  await toasts(b);
  await a.close();
  const [t] = await newTab(a, base, code, 'ゲスト1');
  watchErr('ゲスト1の2回目', t);
  const neu = (await until(async () => { const s = await saved(t, code); return s.order && s; })).myId;
  ok('新しい id で同じ席に戻る', neu !== old && (await until(async () => (await saved(b, code)).order.includes(neu))));
  await sleep(1000);
  const h = await saved(host, code), g = await saved(b, code);
  ok('連勝が続く', h.streak.wins[neu] === 3 && /3連勝中/.test(await q(b, () => document.getElementById('screen-play').textContent)), h.streak);
  ok('ホストの「隠す」が続く', h.hidden.length === 1 && h.hidden[0] === neu, h.hidden);
  ok('ゲストの「隠す」も続く', g.hidden.includes(neu) && g.hidden.every((id) => id === old || id === neu), g.hidden); // ゲストの画面は、前の id も残す（2026-12-25。途中の対局の席は前の id のまま残ることがある）
  ok('隠した人の名前が出ない', (await q(b, () => !/ゲスト1/.test(document.getElementById('screen-play').textContent))));
  const ts = await q(b, () => window.__toasts);
  ok('「代わりに入りました」と出ない', !ts.some((x) => /代わりに/.test(x)), ts);
  await shot(b, 'again');
}

async function lobby(ctx) {
  const { host, guests: [a], ok, code, sleep } = ctx;
  const players = async (p) => (await saved(p, code)).rules?.tictactoe?.players;
  await q(host, () => { const lab = [...document.querySelectorAll('#board button')].find((x) => x.textContent.trim() === '4人'); lab.click(); });
  ok('比べ: 4人を選ぶとゲストにも届く', await until(async () => (await players(a)) === 4), await players(a));
  await host.reload();
  await host.waitForSelector('#dock button:has-text("始める")');
  await sleep(2500);
  ok('読み込み直しても4人のまま', (await players(host)) === 4 && (await players(a)) === 4, [await players(host), await players(a)]);
}

async function prev(ctx) {
  const { host, guests: [a, b], ok, code, sleep, base, watchErr } = ctx;
  const [h, g1, g2] = [(await saved(host, code)).myId, (await saved(a, code)).myId, (await saved(b, code)).myId];
  // 前の対局の順位（大貧民がゲスト1）を保存の書き換えで置く
  await patch(host, code, { cpus: 1, carry: { [h]: 0, [g2]: 1, cpu1: 2, [g1]: 3 } });
  await a.close();
  const [t] = await newTab(a, base, code, 'ゲスト1');
  watchErr('ゲスト1の2回目', t);
  const neu = (await until(async () => { const s = await saved(t, code); return s.members?.includes(s.myId) && s; })).myId;
  ctx.guests[0] = t;
  await sleep(500);
  ok('前の順位が新しい id に替わる', (await saved(host, code)).carry[neu] === 3, (await saved(host, code)).carry);
  await startGame(ctx);
  const s1 = await saved(host, code);
  ok('入り直した人がいても前の順位が渡る', s1.prev && s1.order.every((id, i) => s1.prev[i] === { [h]: 0, [g2]: 1, cpu1: 2, [neu]: 3 }[id]), [s1.order, s1.prev]);
  // 最下位の人が抜けて人数が減った形: 前の順位を渡さず、対局の画面が出る
  await patch(host, code, { order: null, moves: [], prev: null, round: s1.round + 1, cpus: 0, carry: { [h]: 0, [g2]: 1, [neu]: 2, cpu1: 3 } });
  await sleep(1500);
  await startGame(ctx);
  const s2 = await saved(host, code);
  ok('人数が減ったら前の順位を渡さない', s2.order?.length === 3 && s2.prev === null, [s2.order, s2.prev]);
  ok('手札が出る', await waitFor(host, () => document.querySelectorAll('#board .pcard').length > 5, null, 5000));
}
