// 2026-12-24 の網羅点検の直しのうち、観戦と「この人を隠す」の、画面と通信の確認（tools/run-checks.mjs で流す）。計算の分は tenken1224-o-logic.mjs。
//   watch-kaisen … 海戦ゲームで「見る画面」に人を選ぶと、海と船の数がその人の名前で出る（main.js が watching を渡す所まで）。代打の印の見た目も撮る
//   hide-rejoin … 隠した人が部屋を出て入り直しても隠れたまま・答え待ちの画面で前の名前が残らない / hide-sumo … 紙相撲の対局中に隠すと名札がすぐ替わる
import { kit, q, waitFor, startGame, grabState, rejoinByCode } from '../probe-kit.mjs';

export const checks = {
  'watch-kaisen': { game: 'kaisen', args: ['--guests', '0'], max: 120 },
  'hide-rejoin': { game: 'tokei', args: ['--guests', '2'], max: 150 },
  'hide-sumo': { game: 'sumo', args: ['--guests', '1'], max: 120 },
};

const HID = '🙈 隠した人';
// 名前の札から「隠す」を押す
const hide = async (p, name) => {
  // 札はページを送ると閉じるので、押す位置へ送らずに命令で押す
  await q(p, (name) => { const d = document.querySelector('details.play-menu'); if (d) d.open = true; [...document.querySelectorAll('[data-m].can-profile')].filter((e) => e.textContent.includes(name)).at(-1).click(); [...document.querySelectorAll('.profile-pop button')].find((b) => b.textContent.includes('隠す')).click(); }, name);
};

export default kit({
  'watch-kaisen': async (ctx) => {
    const { host, ok, sleep, shot } = ctx;
    await grabState(host, 'kaisen');
    await startGame(ctx);
    const w = await ctx.join('みる人');
    await grabState(w, 'kaisen');
    await w.waitForSelector('.game-select select', { timeout: 20000 });
    await w.selectOption('.game-select select', { label: 'ホスト の画面' });
    await q(w, () => document.activeElement?.blur());
    ok('前提: ホストの画面を観戦している', await waitFor(w, () => window.__o?.watching === true && window.__o.names[window.__o.me] === 'ホスト', null, 12000));
    const text = () => q(w, () => document.querySelector('#board').textContent);
    const a = await text();
    const go = () => q(host, () => { const s = window.__s, o = window.__o; if (o.canMove) o.onMove(window.__G.cpu(s, o.me, {})); });
    for (let i = 0; i < 40 && (await q(host, () => window.__s.phase)) === 'place'; i++) { await go(); await sleep(400); }
    for (let i = 0; i < 6; i++) { await go(); await sleep(500); }
    await waitFor(w, () => window.__s.phase === 'fire', null, 8000);
    const b = await text();
    ok('海と船の数が、選んだ人の名前で出る', /ホストの海/.test(b) && /残りの船: ホスト \d隻/.test(b), b.slice(0, 200));
    ok('「あなた」と「メモ」のボタンが出ない', !/あなた/.test(a + b) && !/メモ/.test(b), [a.slice(0, 80), b.slice(0, 200)]);
    ok('遊ぶ人は「あなたの海」のまま', (await q(host, () => document.querySelector('#board').textContent)).includes('あなたの海'));
    await shot(w, 'kaisen-watch');
    // 代打の印の見た目（8人・スマホの幅）
    for (const id of ['ousama', 'yacht', 'kabu', 'sunayama']) {
      const v = await q(host, async (id) => {
        const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
        const G = GAMES[id], n = Math.min(8, G.maxPlayers), rules = Object.fromEntries((G.settings ?? []).map((o) => [o.key, o.def]));
        document.getElementById('try')?.remove();
        const d = document.createElement('div');
        d.id = 'try'; d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:var(--bg,#fff);overflow:auto;padding:12px'; d.innerHTML = '<div></div>';
        document.body.append(d);
        const no = Array(n).fill(false), at = (k) => no.map((_, p) => p === k);
        G.render(d.firstChild, G.init(n, 7, { rules, prev: null, cpus: [] }), { me: 0, names: ['ゆうき', 'さくら', 'けんたろう', 'まい', 'たくや', 'はるか', 'しょうた', 'りん'].slice(0, n), cpu: no, sub: at(2), away: at(1), hidden: no, watching: false, canMove: false, fresh: false, onMove() {}, stream() {}, rules });
        return { 字: d.textContent.includes('応答なし') && d.textContent.includes('CPU'), はみ出し: d.scrollWidth - d.clientWidth };
      }, id);
      await sleep(300);
      ok(`${id}: 応答なしと代打の印が出て、横にはみ出さない`, v.字 && v.はみ出し <= 0, v);
      await shot(host, `away-${id}`);
    }
    await q(host, () => document.getElementById('try').remove());
  },
  'hide-rejoin': async (ctx) => {
    const { host, guests: [g1, g2], ok, sleep, shot } = ctx;
    for (const p of [host, g1, g2]) await grabState(p, 'tokei');
    await startGame(ctx);
    await waitFor(g1, () => window.__s?.phase === 'open', null, 30000);
    await hide(g1, 'ゲスト2'); await hide(host, 'ゲスト2');
    await sleep(400);
    await g2.locator('#screen-play button', { hasText: 'ホーム' }).first().click();
    await g2.locator('[role=alertdialog] button', { hasText: '出る' }).first().click();
    ok('前提: 部屋を出た', await waitFor(host, () => window.__o.sub.some(Boolean), null, 15000));
    await sleep(1200);
    await rejoinByCode(g2, ctx.code);
    ok('前提: 入り直した', await waitFor(host, () => document.querySelectorAll('.can-profile[data-m]').length >= 2 && !document.body.textContent.includes('あなたを入れて2人'), null, 20000));
    await sleep(2500);
    const see = (p) => q(p, () => { const d = document.querySelector('details.play-menu'); if (d) d.open = true; const names = [...document.querySelectorAll('[data-m]')].map((e) => e.textContent.trim()); return { names, board: document.querySelector('#board').textContent.replace(/\s+/g, ' '), all: document.querySelector('#screen-play').textContent.includes('ゲスト2') }; });
    for (const [k, p] of [['部屋を作った人', host], ['ゲスト', g1]]) {
      const v = await see(p);
      ok(`${k}の画面: 入り直しても名前が出ない（前の席も）`, !v.all && v.board.includes(HID) && v.names.filter((x) => x.includes('隠した人')).length >= 1, v);
    }
    // 決着まで待たずに、答え合わせの一覧（作り直さない場面）で、ホストを隠す
    await waitFor(g2, () => window.__s?.phase === 'shown', null, 70000);
    ok('前提: 入り直した人は観戦で、ホストの名前が見えている', (await see(g2)).board.includes('ホスト'));
    await hide(g2, 'ホスト');
    await sleep(300);
    const v = await see(g2);
    ok('観戦の画面で隠すと、盤の中に前の名前が残らない', !v.board.includes('ホスト') && v.board.includes(HID), v.board);
    await shot(g2, 'hide-shown');
  },
  'hide-sumo': async (ctx) => {
    const { host, guests: [g], ok, sleep, shot } = ctx;
    await startGame(ctx);
    ok('前提: 状態の欄に相手の名前', await waitFor(host, () => document.querySelector('#status').textContent.includes('ゲスト1'), null, 30000));
    await sleep(1500);
    await hide(host, 'ゲスト1');
    await sleep(300);
    const v = await q(host, () => document.querySelector('#status').textContent);
    ok('隠すと、状態の欄の名前がすぐ替わる', !v.includes('ゲスト1') && v.includes(HID), v);
    await q(host, () => { document.querySelector('.profile-pop')?.remove(); document.querySelector('details.play-menu').open = false; });
    await shot(host, 'sumo-hide');
    ok('隠された人の画面は変わらない', (await q(g, () => document.querySelector('#status').textContent)).includes('ホスト'));
  },
});
