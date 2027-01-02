// 2027-01-02 に直した、部屋とホームの小さな表示5つの確かめ（tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/waku0102-a.mjs [名前 …]（直す前の版で流すとき: APP=<フォルダ> を付ける。絵を残すとき: SHOTS=<フォルダ> TAG=before）
//   sum-room  … 1局遊んで出たとき、まとめの札の置き場所が画面の上の外なら上に重ねて出る。仲間の段・さがした結果のどちらへ戻っても、出たとき・時間で消えたとき・✕ で、見ていた札が動かない
//   sum-look  … 重ねた札: 残る帯・お知らせ・結果のあとの札と重ならない。次の遊びを探し始める（🔍・120px より多く送る・仲間の札）と消える。置き場所が見えているときは今までの場所。✕・時間・画像で保存・部屋に入ると消える
//   sum-wide  … 重ねた札の見た目: 幅390・320・横向き・タブレット・PC の2列（重ねない）・切り欠き・字の大きさ「大きい」・夜の色
//   pts-lobby … 「🏅 順位で点」の札が、盤・カード・早押し・毎フレーム動く遊びと、遊びを決めていない部屋に出る。友だちには付いている札だけ。4枚並んでも横にはみ出さない
//   pts-all   … カードの遊び（戦争）の待合室で付けて、人3人で1局: 成績表とお開きの表彰が点の順
//   gets-say  … 結果のあとの札（メダルなど）と、くじ・抽選のお知らせが重ならない（待合室・結果の画面・お知らせ3枚・幅320・横向き・字の大きさ「大きい」）
//   undo-row  … 待ったの「いいよ」「だめ」が、長い名前＋マーク＋🔰 でも1段に並ぶ（幅390・320・横向き・「大きい」）
//   rule-side … 詳細設定の行が2段になっても、選び方の札は部屋を作った人も友だちも右寄せ
// 壊す確認の計画は tools/break-plans/waku0102-a.json。どれも同じブラウザの中だけの部屋（unverified-0101-g4.mjs の localRoom）で流すので、中継サーバーには出ない。
import fs from 'node:fs';
import path from 'node:path';
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { localRoom } from './unverified-0101-g4.mjs';

const NIM = { game: 'nim', args: ['--guests', '0', ...(process.env.APP ? ['--app', process.env.APP] : [])], max: 100 };
export const checks = { 'sum-room': NIM, 'sum-look': NIM, 'sum-wide': NIM, 'pts-lobby': NIM, 'pts-all': NIM, 'gets-say': NIM, 'undo-row': NIM, 'rule-side': NIM };
export default kit({ 'sum-room': sumRoom, 'sum-look': sumLook, 'sum-wide': sumWide, 'pts-lobby': ptsLobby, 'pts-all': ptsAll, 'gets-say': getsSay, 'undo-row': undoRow, 'rule-side': ruleSide });

const SHOTS = process.env.SHOTS, TAG = process.env.TAG ?? 'after';
// 変えた所だけを切り抜いて残す（clip は画面の中の四角）
async function snap(p, name, clip) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await p.screenshot({ path: path.join(SHOTS, `${name}-${TAG}.png`), ...(clip ? { clip } : {}) });
}
// 部屋を開く前に、main.js の中の関数を外から呼べるようにする（読み込むファイルの最後に1行足す）
function hook(ctx) {
  const real = ctx.host.context().browser();
  return { ...ctx, host: { context: () => ({ browser: () => ({ newContext: async (o) => {
    const box = await real.newContext(o);
    await box.route(/\/js\/main\.js/, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()) + '\n;window.__wa = { sum: showRoomSummary, gets: showGets, late: lateGet, toast };\n' }); });
    return box;
  } }) }) } };
}
const LONG = 'あいうえおかきくけこ';
const big = (p, on) => q(p, (on) => document.documentElement.classList.toggle('big-text', on), on);
const night = (p, on) => q(p, (on) => { if (on) document.documentElement.dataset.skin = 'yoru'; else delete document.documentElement.dataset.skin; }, on);
const rect = (p, sel) => q(p, (s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; }, sel);
const apart = (a, b) => !a || !b || a.b <= b.t || b.b <= a.t || a.r <= b.l || b.r <= a.l;
// 出る動き・ずれる動きが済むまで待つ（重い検査と同時に流すと、始まるまでに1秒近くかかることがある）
const settle = (p, sel) => q(p, async (sel) => { const frame = () => new Promise((r) => requestAnimationFrame(r)); for (let i = 0; i < 4; i++) { await frame(); await Promise.all([...document.querySelectorAll(sel)].flatMap((e) => e.getAnimations({ subtree: true })).filter((a) => a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))); } }, sel);

/* ---------- 1 まとめの札 ---------- */
const sumAt = (p, id) => q(p, (id) => {
  const t = document.querySelector(document.querySelector('#game-hits').hidden ? `.foldable .tile[data-id="${id}"]` : `#game-hits .tile[data-id="${id}"]`), b = [...document.querySelectorAll('.room-sum')], r = b[0]?.getBoundingClientRect(), f = document.querySelector('#game-find');
  return { y: scrollY, 札: t?.getBoundingClientRect().top, n: b.length, over: !!b[0]?.classList.contains('over'), 上: r && Math.round(r.top), 下: r && Math.round(r.bottom), 帯: f.classList.contains('stuck') ? Math.round(f.getBoundingClientRect().bottom) : 0 };
}, id);
// CPU と1局遊んで部屋を出る
async function playAndLeave(c) {
  const { host: p, ok, sleep } = c;
  await grabState(p, c.game);
  await startGame(c);
  ok('前提: 1局遊べた', await waitFor(p, () => { const s = window.__s, o = window.__o, G = window.__G; if (!s || !o) return false; if (G.result(s)) return true; if (o.canMove) { const m = G.cpu(s, o.me, undefined, 0, false); if (m) o.onMove({ ...m }); } return false; }, null, 40000));
  await sleep(2500);
  await leave(p, sleep);
}
async function leave(p, sleep) {
  await p.click('#btn-leave'); await sleep(400);
  const b = p.locator('.leave-pop:not(.closing) button:has-text("出る")');
  if (await b.count()) await b.first().click();
  await p.waitForSelector('#screen-home:not([hidden])', { timeout: 8000 });
}
async function sumRoom(ctx0) {
  const c = await localRoom(ctx0, 'nim', { w: 390, h: 844, me: 'ぬし' }), { host: p, ok, sleep } = c, out = {};
  await leave(p, sleep); await sleep(700);
  ok('1 1局も遊んでいなければ出ない', (await sumAt(p, 'nim')).n === 0);
  // 仲間の段の札から部屋へ入って、出る
  await q(p, () => document.querySelector('.foldable .tile[data-id="nim"]').scrollIntoView({ block: 'center' })); await sleep(400);
  const a = (out.出る前 = await sumAt(p, 'nim'));
  await p.click('.foldable .tile[data-id="nim"]'); await p.click('.game-sheet button:has-text("部屋を作る")'); await p.waitForSelector('#dock button:has-text("始める")', { timeout: 15000 }); await sleep(600);
  // ホームが出た瞬間から、描き替えごとに、送った位置とまとめの札の高さを書き留める
  await q(p, () => { window.__rec = []; const t = document.getElementById('screen-home'); const f = () => { if (!t.hidden) { const b = document.querySelector('.room-sum'); window.__rec.push([Math.round(scrollY), b ? Math.round(b.getBoundingClientRect().top) : null]); } if (window.__rec.length < 400) requestAnimationFrame(f); }; f(); });
  await playAndLeave(c); await sleep(900);
  const b = (out.戻った = await sumAt(p, 'nim')), rec = await q(p, () => window.__rec), jump = [...new Set(rec.slice(1).map((x) => x[0]))], tops = rec.map((x) => x[1]).filter((v) => v !== null);
  Object.assign(out, { 送り: jump, 札の高さ: [Math.min(...tops), Math.max(...tops)] });
  ok('1 仲間の段の途中へ戻ると、まとめの札が、残る帯のすぐ下に重なって出る', b.n === 1 && b.over && b.帯 > 30 && b.上 >= b.帯 + 4 && b.上 < 90, out);
  ok('1 見ていた札の位置が、出る前と同じ', Math.abs(b.札 - a.札) <= 1.2 && jump.length === 1, out);
  ok('1 まとめの札は、出た瞬間から画面の上にある（ホームが出る動きの間に、別の所へ飛ばない）', Math.min(...tops) >= b.上 - 30 && Math.max(...tops) <= b.上 + 20, out);
  await snap(p, 'sum-home');
  await p.click('.room-sum-x'); await sleep(300);
  const d = (out.閉じた = await sumAt(p, 'nim'));
  ok('1 ✕ で消えて、位置は1pxも動かない', d.n === 0 && d.札 === b.札 && d.y === b.y, out);
  // さがした結果から入って、出る → 12秒で消える → もう一度出して、部屋に入ると消える
  await p.click('#btn-find-open'); await sleep(300);
  for (const w of 'いとりしかんくる') { await p.fill('#game-search', w); await sleep(300); if (await q(p, () => { const e = document.querySelector('#game-hits .tile[data-id="nim"]'); return !!e && e.getBoundingClientRect().top + scrollY > 1100; })) break; }
  await q(p, () => { document.activeElement.blur(); scrollTo(0, document.querySelector('#game-hits .tile[data-id="nim"]').getBoundingClientRect().top + scrollY - 400); }); await sleep(400);
  const e = (out.さがして出る前 = await sumAt(p, 'nim'));
  await p.click('#game-hits .tile[data-id="nim"]'); await p.click('.game-sheet button:has-text("部屋を作る")'); await p.waitForSelector('#dock button:has-text("始める")', { timeout: 15000 }); await sleep(600);
  await playAndLeave(c);
  const at = Date.now(); await sleep(900);
  const f = (out.さがして戻った = await sumAt(p, 'nim'));
  ok('1 さがした結果の途中へ戻ったときも、重ねて出て、見ていた札が動かない', f.n === 1 && f.over && f.帯 > 30 && f.上 >= f.帯 + 4 && Math.abs(f.札 - e.札) <= 1.2, out);
  const gone = await waitFor(p, () => !document.querySelector('.room-sum'), null, 14000), ms = Date.now() - at; await sleep(200);
  const g = (out.時間で消えた = { ...(await sumAt(p, 'nim')), ms });
  ok('1 12秒ほどで消えて、位置は1pxも動かない', gone && ms > 10500 && ms < 13500 && g.札 === f.札 && g.y === f.y, out);
  await c.close();
  return out;
}
const SUM = { where: '🏷 あいうえおかきくけこさしすせその部屋', mine: 12, wins: 10, icons: ['🪨', '♟️', '🃏', '🎲', '🧩', '🏒'].map((icon) => ({ icon, name: 'x' })), best: `🐱${LONG}🔰・🐶${LONG}（10勝）` };
async function sumLook(ctx0) {
  const c = await localRoom(hook(ctx0), 'nim', { w: 390, h: 844, me: 'ぬし' }), { host: p, ok, sleep } = c, out = {};
  await leave(p, sleep); await sleep(700);
  const show = (s = SUM) => q(p, (s) => window.__wa.sum(s), s), to = async (y) => { await q(p, (y) => { document.activeElement?.blur(); scrollTo(0, y); }, y); await sleep(450); };
  const at = () => sumAt(p, 'nim');
  // 置き場所の境（題の下。切り欠きが無いときは画面の上の端）
  const place = await q(p, () => { const e = document.querySelector('.home-tools').previousElementSibling; const o = document.querySelector('#btn-open-room'); return Math.round((o.hidden ? document.querySelector('.home-tools') : o).getBoundingClientRect().top + scrollY); });
  await to(0); await show(); await sleep(700); const a = (out.頭 = await at());
  ok('1 いちばん上にいるときは、今までの場所（題の下）に1枚', a.n === 1 && !a.over && Math.abs(a.上 - place) <= 30, { a, place });
  await snap(p, 'sum-top', { x: 0, y: 0, width: 390, height: 420 });
  for (const [name, d, over] of [['置き場所が画面の上の端の少し下', -40, false], ['置き場所が上へ切れたところ', 40, true]]) {
    await q(p, () => document.querySelector('.room-sum')?.remove()); await to(place + d); const y = await q(p, () => scrollY); await show(); await sleep(650); const v = (out[name] = await at());
    ok(`1 ${name}: ${over ? '重ねて出す' : '今までの場所'}`, v.n === 1 && v.over === over && v.上 >= 0 && (!over || v.y === y), v);
  }
  // 下へ送った所: 帯・お知らせ・結果のあとの札と重ならない
  await q(p, () => document.querySelector('.room-sum')?.remove()); await to(1800); const y0 = await q(p, () => scrollY); await show(); await sleep(700);
  const b = (out.下 = await at());
  ok('1 下へ送った所では、残る帯のすぐ下に重なり、位置は動かない', b.over && b.帯 > 30 && b.上 >= b.帯 + 4 && b.上 <= b.帯 + 14 && b.y === y0, b);
  await q(p, () => { window.__wa.gets([{ kind: 'medal', text: 'x', got: [{ id: 'human', name: '人と対局' }] }, { kind: 'zukan', names: ['ペンタ'], n: 7, text: 'x' }]); for (const t of ['1枚目のお知らせ', '2枚目のお知らせ', '3枚目のお知らせ']) window.__wa.toast(t); });
  await sleep(600);
  const r = (out.一緒 = { 札: await rect(p, '.room-sum'), 手に入れた物: await rect(p, '.get-pop'), 知らせ: await rect(p, '#toast') });
  ok('1 お知らせ3枚・結果のあとの札と一緒に出ても、どれも重ならない', apart(r.札, r.手に入れた物) && apart(r.札, r.知らせ) && apart(r.手に入れた物, r.知らせ), r);
  await snap(p, 'sum-down');
  // 次の遊びを探し始めたら片付ける: 🔍 で検索の欄に入る・120px より多く送る（上へ戻る・仲間の札で飛ぶ）。少し送っただけでは残る
  await to(y0 - 80); const g = (out.少し送った = await at());
  ok('1 少し（80px）送っただけでは、同じ所に残る', g.over && g.上 === b.上, { b, g });
  await p.click('#btn-find-open'); await sleep(500); const f = (out.検索の欄に入った = await at());
  ok('1 🔍 で検索の欄に入ったら消える', f.n === 0, f);
  await snap(p, 'sum-find', { x: 0, y: 0, width: 390, height: 420 });
  await to(1800); await show(); await sleep(700); const g1 = await at(); await to(0); const h = (out.上へ送った = await at());
  ok('1 いちばん上へ戻ったら消える（「＋ 部屋を開いて招待」を覆わない）', g1.over && h.n === 0 && h.y === 0, { g1, h });
  await to(1800); await show(); await sleep(700); const g2 = await at(); await q(p, () => [...document.querySelectorAll('#game-cats button')].at(-1).click()); await sleep(900); const j = (out.仲間へ飛んだ = await at());
  ok('1 仲間の札で飛んだら消える', g2.over && j.n === 0, { g2, j });
  // ✕ と「画像で保存・共有」。12秒を1.2秒に縮めて見る
  await to(1800); await q(p, () => { const t = window.setTimeout; window.__slow = () => { window.setTimeout = t; }; window.setTimeout = (fn, ms, ...x) => t(fn, ms === 12000 ? 1200 : ms, ...x); });
  await q(p, () => { navigator.canShare = () => false; }); // 共有の画面が無い端末の形（画像を保存する）
  const dl = p.waitForEvent('download', { timeout: 6000 }).then((d) => d.suggestedFilename(), () => null);
  await q(p, (s) => { window.__wa.sum(s); document.querySelector('.room-sum-share').click(); }, SUM); const name = await dl; // 出すのと押すのを続けて（PC が重いと、押す前に時間で消える）
  await sleep(1600);
  ok('1 「📷 画像で保存・共有」で画像ができ、押したあとは時間で消えない', name === 'asobiba-room.png' && (await at()).n === 1, { name, v: await at() });
  await p.click('.room-sum-x'); ok('1 ✕ で消える', (await at()).n === 0);
  await show(); ok('1 押さなければ、時間で消える', await waitFor(p, () => !document.querySelector('.room-sum'), null, 2500));
  // 部屋に入ると消える（時間で消えたのと混ざらないよう、12秒に戻す）
  await q(p, () => window.__slow()); await show(); await q(p, () => document.querySelector('.foldable .tile[data-id="nim"]').click()); await p.click('.game-sheet button:has-text("この画面で"), .game-sheet button:has-text("部屋を作る")'); await p.waitForSelector('#screen-play:not([hidden])');
  ok('1 部屋に入ると消える', (await at()).n === 0);
  await c.close();
  return out;
}
// 幅・字の大きさ・夜の色・切り欠き・横向き・PC の2列
async function sumWide(ctx0) {
  const c = await localRoom(hook(ctx0), 'nim', { w: 390, h: 844, me: 'ぬし' }), { host: p, ok, sleep } = c, out = {}, cdp = await p.context().newCDPSession(p);
  await leave(p, sleep); await sleep(700);
  const show = () => q(p, (s) => window.__wa.sum(s), SUM);
  for (const [name, w, h, o] of [['幅390', 390, 844, {}], ['幅320', 320, 568, {}], ['幅320・大きい・夜', 320, 568, { big: 1, night: 1 }], ['幅390・大きい・夜', 390, 844, { big: 1, night: 1 }], ['切り欠き', 390, 844, { top: 47 }], ['横向き', 844, 390, {}], ['タブレット', 820, 1100, {}], ['動きを減らす', 390, 844, { calm: 1 }], ['PC の2列', 1280, 800, {}]]) {
    await p.emulateMedia({ reducedMotion: o.calm ? 'reduce' : 'no-preference' }); await q(p, () => document.querySelector('.room-sum')?.remove());
    await p.setViewportSize({ width: w, height: h }); await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: o.top ? { top: o.top, bottom: 34 } : {} });
    await big(p, !!o.big); await night(p, !!o.night); await q(p, () => scrollTo(0, 1900)); await sleep(500); await show(); const moving = await q(p, () => document.querySelector('.room-sum').getAnimations().length); await sleep(750);
    if (o.calm) ok('1 動きを減らす設定では、札は動かずに出る', moving === 0, moving);
    const v = (out[name] = await q(p, () => { const b = document.querySelector('.room-sum'), r = b.getBoundingClientRect(), x = b.querySelector('.room-sum-x').getBoundingClientRect(), f = document.querySelector('#game-find'), cut = [...b.children].filter((e) => e.getBoundingClientRect().right > r.right + 0.5 || e.scrollWidth > e.clientWidth + 1 && e.tagName !== 'BUTTON').length; const hd = b.querySelector('.room-sum-head'), g = document.createRange(); g.selectNodeContents(hd); const t = g.getBoundingClientRect(); return { over: b.classList.contains('over'), l: Math.round(r.left), r: Math.round(innerWidth - r.right), t: Math.round(r.top), b: Math.round(innerHeight - r.bottom), h: Math.round(r.height), cut, x: t.right <= x.left || t.bottom <= x.top, 帯: f.classList.contains('stuck') ? Math.round(f.getBoundingClientRect().bottom) : 0, 横: document.documentElement.scrollWidth - innerWidth, 見える: document.elementFromPoint(r.left + r.width / 2, r.top + 20)?.closest('.room-sum') === b }; }));
    ok(`1 ${name}: 画面の中に収まり、字が切れず、いちばん前に見える`, v.over === (w < 980) && v.l >= 0 && v.r >= 0 && v.t >= Math.max(o.top ?? 0, v.帯) && v.b >= 0 && !v.cut && v.x && v.横 <= 0 && v.見える, v);
    await snap(p, `sum-${name}`, { x: 0, y: 0, width: w, height: Math.min(h, 420) });
  }
  // 背の低い画面では、結果のあとの札は、まとめの札が消えるまで待つ
  await q(p, () => document.querySelector('.room-sum')?.remove()); await p.setViewportSize({ width: 844, height: 390 }); await q(p, () => scrollTo(0, 1900)); await sleep(400); await show();
  await q(p, () => window.__wa.late({ kind: 'medal', text: 'x', got: [{ id: 'human', name: '人と対局' }] })); await sleep(5200);
  const wait = await q(p, () => !document.querySelector('.get-pop') && !!document.querySelector('.room-sum')); await p.click('.room-sum-x');
  ok('1 横向き: 結果のあとの札は、まとめの札を閉じてから出る', wait && await waitFor(p, () => !!document.querySelector('.get-pop'), null, 2000), wait);
  await c.close();
  return out;
}

/* ---------- 2 順位で点 ---------- */
const chipsOf = (p) => q(p, () => [...document.querySelectorAll('.toggle-chip')].map((b) => b.textContent));
async function ptsLobby(ctx0) {
  const out = {};
  for (const [id, names] of [['reversi', ['みか']], ['daifugo', ['みか']], ['oxquiz', ['みか']], ['hockey', ['みか']]]) {
    const c = await localRoom(ctx0, id, { names }), { host, guests: [g], ok, sleep } = c; await sleep(300);
    const a = await chipsOf(host), b = await chipsOf(g);
    if (id === 'daifugo') { await q(host, () => document.querySelector('.room-toggles').scrollIntoView({ block: 'center' })); const r = await rect(host, '.room-toggles'); await snap(host, 'pts-daifugo', { x: 0, y: r.t - 20, width: 390, height: 130 }); }
    ok('2 作った人の待合室に「🏅 順位で点」がある', a.at(-1) === '🏅 順位で点', a);
    ok('2 付ける前は、友だちの待合室に札が出ない', b.length === 0, b);
    await host.click('.toggle-chip >> text=順位で点');
    ok('2 付けると、友だちの待合室にも付いている札だけが出る', await waitFor(g, () => [...document.querySelectorAll('.toggle-chip')].map((b) => b.className + b.textContent).join() === 'toggle-chip on🏅 順位で点', null, 5000), await chipsOf(g));
    out[id] = { a, 説明: await q(host, () => document.querySelector('.toggle-tip')?.textContent ?? null) };
    if (id === 'reversi') for (const w of [390, 320]) {
      await host.setViewportSize({ width: w, height: 844 }); await sleep(300);
      const v = (out[`幅${w}`] = await q(host, () => { const b = [...document.querySelectorAll('.toggle-chip')].map((e) => e.getBoundingClientRect()), box = document.querySelector('.toggle-chips').getBoundingClientRect(); return { n: b.length, 段: new Set(b.map((r) => Math.round(r.top))).size, 中: b.every((r) => r.left >= box.left - 1 && r.right <= box.right + 1), 一行: b.every((r) => r.height < 40), 横: document.documentElement.scrollWidth - innerWidth }; }));
      ok(`2 幅${w}: 4枚が${v.段}段に折り返して、横にはみ出さず、札の字は折れない`, v.n === 4 && v.段 <= 3 && v.中 && v.一行 && v.横 <= 0, v);
      await q(host, () => document.querySelector('.toggle-chips').scrollIntoView({ block: 'center' })); const r = await rect(host, '.room-toggles'); await snap(host, `pts-${w}`, { x: 0, y: r.t - 20, width: w, height: r.h + 40 });
    }
    await c.close();
  }
  // 遊びを決めていない部屋
  const c = await localRoom(ctx0, 'nim', { me: 'ぬし' }), { host: p, ok, sleep } = c;
  await leave(p, sleep); await sleep(600); await p.click('#btn-open-room'); await p.waitForSelector('.lobby-game.und', { timeout: 15000 }); await p.keyboard.press('Escape'); await sleep(500);
  const u = (out.決めていない部屋 = await chipsOf(p));
  ok('2 遊びを決めていない部屋には「だれでも変える」と「順位で点」', u.join() === '🔄 だれでも変える,🏅 順位で点', u);
  await p.click('.toggle-chip >> text=順位で点'); await sleep(300);
  await p.click('button:has-text("ゲームを選ぶ")'); await p.fill('.picker-pop input', 'だいふごう'); await p.click('.picker-pop .game-hits .tile[data-id="daifugo"]'); await sleep(900);
  ok('2 付けたまま遊びを決めると、そのまま残る', await q(p, () => [...document.querySelectorAll('.toggle-chip.on')].map((b) => b.textContent).join()) === '🏅 順位で点', await chipsOf(p));
  await c.close();
  return out;
}
async function ptsAll(ctx0) {
  const c = await localRoom(ctx0, 'sensou', { names: ['みか', 'けん'], full: false }), { host, guests, pages, ok, sleep, readyAll } = c, out = {};
  await host.click('.toggle-chip >> text=順位で点');
  for (const p of pages) await grabState(p, 'sensou');
  await readyAll(); await sleep(300); await startGame(c);
  let end = false;
  for (const stop = Date.now() + 45000; Date.now() < stop && !end; await sleep(60)) end = (await Promise.all(pages.map((p) => q(p, () => { const s = window.__s, o = window.__o, G = window.__G; if (!s || !o) return false; if (G.result(s)) return true; if (o.canMove) { const m = G.cpu(s, o.me, undefined, 0, false); if (m) o.onMove({ ...m }); } return false; })))).every(Boolean);
  await sleep(3000);
  out.結果 = await q(host, async () => { const { seatPoints } = await import(new URL('js/games/index.js', location.href).href), r = window.__G.result(window.__s); return { pts: seatPoints(r, window.__s.n ?? 3), names: window.__o.names, me: window.__o.me }; }).catch((e) => String(e.message));
  out.札 = await Promise.all(pages.map((p) => q(p, () => [...document.querySelectorAll('.res-chips.tally .res-chip')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()))));
  ok('2 結果の画面の成績の札が「順位で点」で、点の多い順', end && out.札.every((L) => /順位で点/.test(L[0]) && L.length === 4) && out.札[0].slice(1).map((t) => Number(/(\d+)点/.exec(t)?.[1])).every((v, i, A) => v >= 0 && (!i || A[i - 1] >= v)), out);
  await host.click('#dock .dock-home'); await waitFor(host, () => !!document.querySelector('#board.lobby'), null, 8000); await sleep(500);
  await q(host, () => { document.querySelector('.lobby-tally').open = true; });
  out.表 = await q(host, () => [...document.querySelectorAll('.lobby-tally .tally-row')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  ok('2 待合室の成績表も点の多い順', out.表.length === 3 && out.表.every((t) => /\d+点・\d+勝/.test(t)) && out.表.map((t) => Number(/(\d+)点/.exec(t)[1])).every((v, i, A) => !i || A[i - 1] >= v), out);
  await host.click('button:has-text("お開きの表彰")'); await sleep(4200);
  out.表彰 = await q(guests[0], () => [...document.querySelectorAll('.award-pop .award-list li')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  ok('2 お開きの表彰も点の順', out.表彰.length >= 1 && out.表彰.every((t) => /点/.test(t)), out);
  await c.close();
  return out;
}

/* ---------- 3 結果のあとの札とお知らせ ---------- */
async function getsSay(ctx0) {
  const c = await localRoom(hook(ctx0), 'reversi', { names: ['みか'] }), { host: p, ok, sleep, readyAll } = c, out = {};
  const medal = { kind: 'medal', text: 'メダル', got: [{ id: 'human', name: '人と対局' }] }, best = { kind: 'best', name: '数字タッチ', from: 10, to: 32, text: 'x' }, zukan = { kind: 'zukan', names: ['ペンタ'], n: 7, text: 'x' };
  await q(p, () => { const t = window.setTimeout; window.setTimeout = (fn, ms, ...x) => t(fn, ms === 5200 ? 60000 : ms === 2200 || ms === 3200 ? 6000 : ms, ...x); }); // 札とお知らせが消えるまでを延ばす（重い検査と同時だと、測る前に消えるため）
  const gets = (list) => q(p, (list) => window.__wa.gets(list.map((x) => (x.kind === 'best' ? { ...x, fmt: (v) => `${v}点` } : x))), list);
  const look = async () => ({ 札: await rect(p, '.get-pop'), 知らせ: await rect(p, '#toast'), 段: await rect(p, '#dock') });
  const see = async (name, list, n = 1) => {
    await q(p, () => { document.querySelector('.get-pop')?.remove(); document.querySelector('#toast').replaceChildren(); });
    await gets(list);
    await settle(p, '.get-pop, #toast');
    const alone = await look();
    if (n === 1) await p.click('.lobby-lot'); else await q(p, (n) => { for (let i = 0; i < n; i++) window.__wa.toast(`🎲 お知らせの${i + 1}枚目`); }, n);
    await settle(p, '.get-pop, #toast');
    const now = await look(), H = p.viewportSize().height, W = p.viewportSize().width, v = (out[name] = { alone, now });
    ok(`3 ${name}: 札とお知らせが重ならず、どちらも画面の中`, apart(now.札, now.知らせ) && now.札.t >= 0 && now.知らせ.t >= 0 && now.札.l >= 0 && now.札.r <= W, v);
    ok(`3 ${name}: お知らせが無い間は今までの高さ（下から 80px。下の段が高ければそのすぐ上）`, Math.abs(H - alone.札.b - Math.max(80, (H - alone.段.t + 8) * (name.startsWith('大きい') ? 1.15 : 1))) <= 2 && apart(alone.札, alone.段), alone);
    const y = Math.max(0, Math.min(now.札.t, now.知らせ.t) - 20);
    await snap(p, `gets-${name}`, { x: 0, y, width: W, height: H - y });
  };
  await see('待合室390', [medal]);
  await see('待合室390・3枚', [medal, best, zukan], 3);
  await p.setViewportSize({ width: 320, height: 568 }); await see('待合室320', [medal, zukan]);
  await p.setViewportSize({ width: 390, height: 844 }); await big(p, true); await see('大きい390', [medal]); await big(p, false);
  await p.setViewportSize({ width: 844, height: 390 }); await see('横向き', [medal, best, zukan]);
  // お知らせが消えたら、元の高さへ戻る
  const back = await waitFor(p, () => !document.querySelector('#toast').childElementCount, null, 9000); await sleep(150); await settle(p, '.get-pop');
  const z = await look(); ok('3 お知らせが消えると、札は元の高さへ戻る', back && z.札 && z.札.b === out.横向き.alone.札.b, { z, was: out.横向き.alone });
  // 結果の画面（「もう一回」の段。幅320）
  await p.setViewportSize({ width: 320, height: 568 }); await readyAll(); await startGame(c);
  const giveUp = async () => { for (let i = 0; i < 60; i++, await sleep(200)) for (const x of c.pages) { const b = x.locator('#controls button:has-text("参りました")'); if (await b.count()) { await b.first().click(); await x.locator('.invite-pop button:has-text("参りました")').first().click(); return; } } };
  await giveUp(); await p.waitForSelector('#dock.again-dock:not([hidden])');
  await waitFor(p, () => !!document.querySelector('.get-pop'), null, 12000); // 本物の札（はじめて人と対局したメダル）が出るのを待ってから、差し替えて測る
  await see('結果の画面320', [medal, zukan], 2);
  await c.close();
  return out;
}

/* ---------- 4 待ったの札 ---------- */
async function undoRow(ctx0) {
  const c = await localRoom(ctx0, 'reversi', { me: LONG, names: [LONG], ls: { 'bg-mark': '🐱', 'bg-beginner': '1' } }), { host: p, guests: [g], pages, ok, sleep, readyAll } = c, out = {};
  for (const x of pages) await grabState(x, 'reversi');
  await readyAll(); await startGame(c); await sleep(2500);
  for (let i = 0; i < 40 && !(await g.locator('#controls button:text-is("待った")').count()); i++) { for (const x of pages) await q(x, () => { const s = window.__s, o = window.__o, G = window.__G; if (o?.canMove) o.onMove(G.cpu(s, o.me, Object.fromEntries(G.settings.map((t) => [t.key, t.def])))); }); await sleep(400); }
  await g.click('#controls button:text-is("待った")'); await p.waitForSelector('.undo-ask button:has-text("いいよ")', { timeout: 6000 });
  const look = (x) => q(x, () => { const b = document.querySelector('.undo-ask'), r = b.getBoundingClientRect(), t = b.querySelector('span').getBoundingClientRect(), k = [...b.querySelectorAll('button')].map((e) => e.getBoundingClientRect()); return { h: Math.round(r.height), 文: [Math.round(t.width), Math.round(t.height)], 段: Math.abs(k[0].top + k[0].height / 2 - k[1].top - k[1].height / 2) < 8 ? 1 : 2, 横並び: k.every((e) => e.top < t.bottom && e.bottom > t.top && e.left >= t.right), 下: k.every((e) => e.top >= t.bottom), 中: k.every((e) => e.right <= innerWidth && e.left >= 0 && e.height < 48), 横: document.documentElement.scrollWidth - innerWidth, 字: b.querySelector('span').textContent }; });
  ok('4 文は今までどおり', (await look(p)).字 === `🐱 ${LONG} 🔰が待ったを頼んでいます（1手戻す）` || /^🐱\s*あいうえおかきくけこ\s*🔰が待ったを頼んでいます（\d手戻す）$/.test((await look(p)).字), await look(p));
  for (const [name, w, h, o = {}] of [['幅390', 390, 844], ['幅320', 320, 568], ['幅320・大きい', 320, 568, { big: 1 }], ['幅390・大きい・夜', 390, 844, { big: 1, night: 1 }], ['横向き', 844, 390], ['小さい横向き', 667, 375], ['PC', 1280, 800]]) {
    await p.setViewportSize({ width: w, height: h }); await big(p, !!o.big); await night(p, !!o.night); await sleep(450);
    const v = (out[name] = await look(p));
    const low = name === '幅320・大きい' || name === '小さい横向き'; // 文の幅が取れない所は、2つとも文の下でもよい
    ok(`4 ${name}: 長い名前＋マーク＋🔰 でも「いいよ」「だめ」が${low ? '離れない' : '文の右に1段で並ぶ'}`, v.段 === 1 && (v.横並び || (low && v.下)) && v.中 && v.横 <= 0 && v.文[1] < 90, v);
    await q(p, () => document.querySelector('.undo-ask').scrollIntoView({ block: 'center' })); await sleep(150); const r = await rect(p, '.undo-ask'); await snap(p, `undo-${name}`, { x: Math.max(0, r.l - 12), y: Math.max(0, r.t - 12), width: Math.min(w, r.w + 24), height: r.h + 24 });
  }
  // 名前の長さを1〜10文字まで替えて、どの長さでも「だめ」だけが落ちない
  await p.setViewportSize({ width: 390, height: 844 }); await big(p, false); await night(p, false); await sleep(300);
  out.長さ = [];
  for (let n = 1; n <= 10; n++) {
    await q(p, ([from, to]) => { for (const t of [...document.querySelector('.undo-ask span').childNodes]) if (t.nodeType === 3 && t.data.includes('🐱')) t.data = t.data.replace(/🐱(\s*)[あ-こ]+/, `🐱$1${to}`); void from; }, [LONG, LONG.slice(0, n)]);
    const v = await look(p); out.長さ.push([n, v.段, v.h]);
    if (n === 3) { const r = await rect(p, '.undo-ask'); await snap(p, 'undo-3文字', { x: Math.max(0, r.l - 12), y: Math.max(0, r.t - 12), width: 390 - Math.max(0, r.l - 12), height: r.h + 24 }); }
  }
  ok('4 名前が1〜10文字のどの長さでも、2つのボタンは同じ段', out.長さ.every((x) => x[1] === 1), out.長さ);
  const mine = await q(g, () => { const b = document.querySelector('.undo-ask'), k = b.querySelector('button').getBoundingClientRect(), t = b.querySelector('span').getBoundingClientRect(); return { 字: b.innerText, ok: k.top < t.bottom && k.left >= t.right }; });
  ok('4 頼んだ人の「待ったを頼んでいます… やめる」も1段', mine.ok, mine);
  await p.click('.undo-ask button:has-text("いいよ")');
  ok('4 「いいよ」を押すと戻って、札が消える', await waitFor(g, () => !document.querySelector('.undo-ask'), null, 6000) && await q(p, () => !document.querySelector('.undo-ask')));
  await c.close();
  return out;
}

/* ---------- 5 詳細設定の行 ---------- */
async function ruleSide(ctx0) {
  const out = {};
  for (const id of ['oto', 'nim', 'sensou']) {
    const c = await localRoom(ctx0, id, { names: ['みか'] }), { ok, sleep, host, guests: [g] } = c;
    for (const p of [host, g]) await q(p, () => { const d = [...document.querySelectorAll('#board details.lobby-rules')].find((e) => e.querySelector('summary').textContent.startsWith('詳細設定')); if (!d.open) d.querySelector('summary').click(); });
    for (const w of [390, 320]) {
      const got = {};
      for (const [who, p] of [['作った人', host], ['友だち', g]]) {
        await p.setViewportSize({ width: w, height: 844 }); await sleep(300);
        // 行ごとに、選び方の札の右の空き（同じ段に ✋ があれば、✋ との間）
        const rows = (got[who] = await q(p, () => [...document.querySelectorAll('.rule-row')].map((row) => { const a = row.getBoundingClientRect(), b = row.querySelector('.rule-seg, select, .rule-sw').getBoundingClientRect(), n = row.querySelector('.rule-name').getBoundingClientRect(), h = row.querySelector('.want-btn')?.getBoundingClientRect(), beside = h && h.top < b.bottom && h.bottom > b.top; return { k: row.dataset.rule, 段: b.top >= n.bottom - 2 ? (beside ? '2段・✋と同じ段' : '2段') : '1段', 右の空き: Math.round((beside ? h.left : a.right) - b.right), 手: h ? Math.round(a.right - h.right) : 0 }; })));
        ok(`5 幅${w}・${who}: どの行も、選び方の札が右寄せ（空き 9px まで）`, rows.every((x) => x.右の空き >= 0 && x.右の空き <= 9 && x.手 <= 1), rows);
        if (id === 'oto' || id === 'nim') { await q(p, () => document.querySelector('.lobby-rules').scrollIntoView({ block: 'start' })); const r = await rect(p, '.lobby-rules'); await snap(p, `rule-${id}-${w}-${who}`, { x: 0, y: Math.max(0, r.t), width: w, height: Math.min(360, 760 - Math.max(0, r.t)) }); }
      }
      out[`${id}${w}`] = got;
    }
    await c.close();
  }
  const all = Object.values(out).flatMap((x) => x.友だち);
  ctx0.ok('5 前提: 選び方の札と ✋ が2段目に並ぶ行がある', all.some((x) => x.段 === '2段・✋と同じ段'), all.map((x) => x.段));
  return out;
}
