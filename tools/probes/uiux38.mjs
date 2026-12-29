// UI・UX の38回目（2026-12-22。対局の外の画面）の確かめ: 上に残る帯・まだで絞る・まちがえた部屋コード・部屋の帯・席の丸・観戦の切り替え・図で選ぶ抽選・ひとりの間の招待する・同じ知らせを2回出さない・小窓の「閉じる」。
//   node tools/run-checks.mjs tools/probes/uiux38.mjs [home enter lobby draw pops]   （どれも1分ほど）
// 壊す確認は組ごとに流す: CHECK_ONLY=lobby node "…/break-check.js" tools/break-plans/uiux38-checks.json --only "lobby:"（名前の頭が組の名前）
import { kit, q, waitFor } from '../probe-kit.mjs';

export const checks = {
  home: { game: 'nim', args: ['--guests', '0'], max: 120 },
  enter: { game: 'daifugo', args: ['--guests', '0'], max: 150 },
  lobby: { game: 'isutori', args: ['--guests', '2'], max: 150 },
  draw: { game: 'nim', args: ['--guests', '1'], max: 150 },
  pops: { game: 'tictactoe', args: ['--guests', '1'], max: 150 },
};
export default kit({ home, enter, lobby, draw, pops });

// 別の端末のふり（保存が別々のページ）。store = はじめから入れておく保存の中身
async function newPhone({ host, errs }, who, store = {}, size = { width: 390, height: 844 }) {
  const c = await host.context().browser().newContext({ viewport: size, deviceScaleFactor: 2, locale: 'ja-JP' });
  const p = await c.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  await p.addInitScript((s) => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, store);
  return p;
}
const goRoom = async (p, base, code, name) => { await p.goto(`${base}?room=${code}`); await p.fill('#ask-name', name); await p.press('#ask-name', 'Enter'); };
const flat = (p, sel) => q(p, (s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() ?? null, sel);
const toasts = (p) => q(p, () => [...document.querySelectorAll('#toast .toast-it')].map((e) => e.textContent));

// 1・2・3 ホームの一覧
async function home(ctx) {
  const { base, ok, sleep, shot } = ctx;
  const p = await newPhone(ctx, 'ホーム', await q(ctx.host, () => ({ ...localStorage }))); // 持ち主の印が無いと、ホームに一覧が出ない
  await p.goto(base);
  const want = await q(p, async () => { // はじめの100本を遊んだことにする
    const { GAMES, GAME_ORDER } = await import(new URL('js/games/index.js', location.href).href);
    const ids = GAME_ORDER.filter((id) => GAMES[id].ready);
    localStorage.setItem('bg-records', JSON.stringify({ games: Object.fromEntries(ids.slice(0, 100).map((id) => [id, { p: 1, w: 0 }])) }));
    return { all: ids.length, fresh: ids.length - 100 };
  });
  await p.reload(); await p.waitForSelector('#game-list .tile'); await sleep(900);
  const band = () => q(p, () => { const f = document.querySelector('#game-find'), r = f.getBoundingClientRect(), c = document.querySelector('.cats-row').getBoundingClientRect(); return { y: Math.round(scrollY), top: Math.round(r.top), bottom: Math.round(r.bottom), cats: Math.round(c.top), stuck: f.classList.contains('stuck'), open: f.classList.contains('open'), search: getComputedStyle(document.querySelector('#game-search')).visibility, btn: document.querySelector('#btn-find-open').offsetWidth, focus: document.activeElement?.id, x: document.documentElement.scrollWidth - innerWidth }; });
  const shown = () => q(p, () => { const t = [...document.querySelectorAll('.foldable .tile:not([hidden])')].filter((e) => !e.closest('.game-cat').hidden); return { n: t.length, dots: t.filter((e) => e.querySelector('.tile-new')).length, heads: [...document.querySelectorAll('.foldable:not([hidden]) .cat-tog')].reduce((a, e) => a + Number(e.dataset.hit), 0), label: document.querySelector('.new-btn').innerText.trim(), on: document.querySelector('.new-btn').getAttribute('aria-pressed') }; });
  // 2 名前が1行の札は、名前の下を空けない
  const h = await q(p, () => [...document.querySelectorAll('.foldable[data-cat="card"] .tile')].map((t) => t.offsetHeight));
  ok('2 名前が1行の段の札は 82px より低い', Math.min(...h) < 82, h);
  // 1 帯
  const b0 = await band(); await shot(p, 'home-top');
  await q(p, () => scrollTo(0, 1100)); await sleep(500);
  const b1 = await band(); await shot(p, 'home-stuck');
  ok('1 下へ送ると、帯は1段（60px 以下）だけが残る', b1.stuck && !b1.open && b1.bottom <= 60 && b1.bottom > 30 && b1.search === 'hidden', b1);
  ok('1 残っている間だけ 🔍 が出る', b0.btn === 0 && b1.btn > 30, [b0, b1]);
  ok('1 横にはみ出さない', b0.x === 0 && b1.x === 0, [b0.x, b1.x]);
  await p.click('#game-cats .cat-btn[data-cat="party"]'); await sleep(1200);
  const jump = await q(p, () => ({ band: document.querySelector('#game-find').getBoundingClientRect().bottom, head: document.querySelector('.game-cat[data-cat="party"] .cat-h').getBoundingClientRect().top }));
  ok('1 仲間の札を押すと、見出しが帯のすぐ下で止まる', jump.head - jump.band >= 2 && jump.head - jump.band <= 20, jump);
  const y0 = (await band()).y;
  await p.click('#btn-find-open'); await sleep(450);
  const b2 = await band();
  ok('1 🔍 を押すと3段とも下りて、検索の欄に入る', b2.open && b2.top >= 0 && b2.search === 'visible' && b2.focus === 'game-search' && Math.abs(b2.y - y0) <= 1, b2);
  await p.keyboard.type('じゃんけん'); await sleep(500);
  const b3 = await band();
  ok('1 打って札が減っても、検索の欄は見えていて入ったまま', b3.search === 'visible' && b3.focus === 'game-search' && b3.top >= 0, b3);
  ok('1 絞っている間は 🔍 に色が付く', await q(p, () => document.querySelector('#game-find').classList.contains('sifting')));
  await p.fill('#game-search', ''); await q(p, () => document.activeElement.blur()); await q(p, () => scrollTo(0, 900)); await sleep(400);
  const b4 = await band();
  ok('1 欄を出て送ると、また1段になる', b4.stuck && !b4.open && b4.bottom <= 60, b4);
  await q(p, () => scrollTo(0, 0)); await sleep(300);
  // 3 まだ
  const s0 = await shown();
  ok('3 「まだ」に、遊んでいないゲームの数が出る', s0.label === `まだ ${want.fresh}` && s0.on === 'false' && s0.n === want.all, [s0, want]);
  await p.click('.new-btn'); await sleep(500);
  const s1 = await shown(); await shot(p, 'home-fresh');
  ok('3 押すと、まだのゲームだけが残る', s1.on === 'true' && s1.n === want.fresh && s1.dots === want.fresh, s1);
  ok('3 仲間の見出しの数が、出ている札の数になる', s1.heads === s1.n, s1);
  await p.click('.people-btn[data-k="5"]'); await sleep(500);
  const s2 = await shown();
  ok('3 人数の札と一緒に効く', s2.on === 'true' && s2.n < s1.n && s2.n > 0 && s2.dots === s2.n && s2.heads === s2.n, s2);
  await p.click('.people-btn[data-k="5"]'); await p.click('.new-btn'); await sleep(500);
  const s3 = await shown();
  ok('3 もう一度押すと元に戻る', s3.on === 'false' && s3.n === want.all, s3);
  // PC の2列では畳まない（背の低い窓で左の列を送っても、検索の欄は消えない）
  await p.setViewportSize({ width: 1200, height: 30 }); await sleep(400); // これより高いと、左の列を送りきっても帯が隠れる位置まで届かない（2026-12-28 に仲間の札が1段になり、左の列が短くなった）
  await q(p, () => { document.querySelector('.home-side').scrollTop = 9999; dispatchEvent(new Event('scroll')); }); await sleep(300);
  const pc = await band();
  ok('1 PC の2列では畳まない', pc.top < -100 && !pc.stuck && pc.search === 'visible' && pc.btn === 0, pc);
  return { b0, b1, jump, h: Math.min(...h) };
}

// 4 まちがえた部屋コード
async function enter(ctx) {
  const { host, base, code, ok, sleep, shot } = ctx;
  const [a, b, c] = await Promise.all([newPhone(ctx, 'たろう'), newPhone(ctx, 'じろう'), newPhone(ctx, 'さぶろう')]);
  const st = (p) => q(p, () => ({ bar: !document.querySelector('#room-bar').hidden, status: document.querySelector('#status').innerText.replace(/\s+/g, ' '), said: !!document.querySelector('#status .sr-only'), steps: document.querySelectorAll('#status .cs-step').length, box: !!document.querySelector('.no-room') }));
  await Promise.all([goRoom(a, base, 'ZZZZ7', 'たろう'), goRoom(b, base, 'ZZZZ6', 'じろう'), goRoom(c, base, 'ZZZZ5', 'さぶろう')]);
  await a.waitForSelector('#status .cs-step'); const s0 = await st(a); await shot(a, 'enter-conn');
  ok('4 つなぐ間は、部屋の帯を出さず、2つの丸だけ（文は読み上げに残す）', !s0.bar && s0.steps === 2 && s0.said && !s0.box, s0);
  // 2026-12-29 から、招待のリンクで来た人には待つ画面が出て、「部屋コードを直す」で箱に替わる（UI・UX の42回目の3。手で打った人の箱は uiux42.mjs の typed）
  await Promise.all([a, b].map(async (p) => { await p.click('.wait-fix button', { timeout: 20000 }); await p.waitForSelector('.no-room'); }));
  const s1 = await st(a); await shot(a, 'enter-none');
  ok('4 だれの返事も無いと「この部屋には、だれもいません」と5つの箱が出る', s1.box && s1.status.includes('この部屋には、だれもいません') && await a.inputValue('.no-room input') === 'ZZZZ7', s1);
  // 足りないコード・打っている途中。5文字そろった箱に続けて打つと、消さなくてもはじめから
  await a.click('.no-room input'); await a.keyboard.type('abc');
  ok('4 5文字そろった箱に続けて打つと、はじめから打ち直せる', await a.inputValue('.no-room input') === 'ABC', await a.inputValue('.no-room input'));
  await a.click('.no-room button'); await sleep(200);
  ok('4 足りないときは、空いた箱を赤くして「あと2文字」', String(await flat(a, '.no-room')).includes('あと2文字') && await q(a, () => document.querySelectorAll('.no-room .need').length === 2));
  await a.click('.no-room input'); await a.keyboard.press('Control+A'); await a.keyboard.type(code.slice(0, 3));
  for (const width of [1000, 390]) { await a.setViewportSize({ width, height: 844 }); await sleep(250); } // 2列の境（980px）をまたぐと、待合室は描き直す（main.js の LOBBY_WIDE）
  ok('4 打っている途中に描き直しが来ても、欄から外れない', await q(a, (v) => document.activeElement === document.querySelector('.no-room input') && document.activeElement.value === v, code.slice(0, 3)));
  // 同じコードでもう一度
  await b.click('.no-room button'); await sleep(200); const s2 = await st(b);
  ok('4 同じコードのまま「入る」を押すと、もう一度待つ', !s2.box && s2.steps === 2, s2);
  // 直して入る（リンクの貼り付けでもよい）。5文字そろうと、ボタンを押さなくても入る
  await a.fill('.no-room input', `https://example.com/?room=${code}`);
  ok('4 コードを直すと、名前を聞かずにその部屋に入る', await waitFor(a, () => document.querySelector('#board').innerText.includes('ホスト') && document.querySelector('#board').innerText.includes('たろう'), null, 15000) && await q(a, (v) => new URL(location.href).searchParams.get('room') === v, code), await st(a));
  await sleep(300); await shot(a, 'enter-fixed');
  ok('4 入ったら部屋の帯が出る', (await st(a)).bar);
  // 戻る
  await b.waitForSelector('.no-room', { timeout: 12000 }); await b.click('#btn-leave'); await sleep(500);
  ok('4 まだ入れていないときは「ホーム」で聞かずに戻る', await q(b, () => !document.querySelector('#screen-home').hidden && !document.querySelector('.leave-pop')));
  await c.goBack().catch(() => {}); await sleep(600);
  ok('4 ブラウザの「戻る」でも聞かずに戻る', await q(c, () => !document.querySelector('#screen-home').hidden && !document.querySelector('.leave-pop')));
  // 部屋を作った人だけがいない部屋（たろうは残っている）
  await host.context().setOffline(true); await host.close();
  await goRoom(b, base, code, 'じろう');
  ok('4 部屋にだれかいるときは「だれもいません」と言わない', await waitFor(b, () => document.querySelector('#status').innerText.includes('部屋を作った人の返事を待っています'), null, 14000) && !(await st(b)).box, await st(b));
  return { s0, s1, s2 };
}

// 6・7・8・10 待合室
async function lobby(ctx) {
  const { host, guests: [g1, g2], base, code, ok, sleep, shot, join, watchErr } = ctx;
  await sleep(800);
  const bar = (p) => q(p, () => { const b = document.querySelector('#room-bar'), s = document.querySelector('#presence-text > span'); return { h: b.offsetHeight, one: b.classList.contains('one'), warn: b.classList.contains('warn'), said: s.textContent, seen: !s.classList.contains('sr-only'), inv: !document.querySelector('#btn-invite').hidden, dockInv: !!document.querySelector('#dock .dock-inv') }; });
  const [h, g] = [await bar(host), await bar(g1)]; await shot(host, 'lobby'); await shot(g1, 'lobby-guest');
  ok('6 部屋の帯は1行（56px 以下）で、「◯人が接続中」は読み上げだけに残る', [h, g].every((x) => x.one && !x.warn && x.h <= 56 && !x.seen && x.said.includes('3人が接続中')), [h, g]);
  // 部屋の名前
  await host.click('.nm-chip'); await sleep(200); await host.keyboard.type('金曜の集まり'); await host.keyboard.press('Enter');
  ok('6 付けた部屋の名前が、部屋を作った人には札、友だちには帯に出る', await waitFor(g1, () => document.querySelector('#room-name').innerText.includes('金曜の集まり') && !document.querySelector('#room-name').hidden, null, 6000) && await q(host, () => document.querySelector('.nm-chip').innerText.includes('金曜の集まり') && document.querySelector('#room-name').hidden) && (await bar(host)).h <= 56, await bar(host));
  // 席の丸
  const dots = (p) => q(p, () => { const s = [...document.querySelectorAll('.seat-row .seat')].map((e) => e.getBoundingClientRect()); return { n: s.length, rows: new Set(s.map((r) => Math.round(r.top))).size, right: Math.round(s.at(-1).right), inner: Math.round(document.querySelector('.seat-foot').getBoundingClientRect().right), left: document.querySelector('.seat-foot .seat-left').innerText.trim() }; });
  const d = await dots(host);
  ok('7 10席でも丸は1列で、「あと◯人」が下の段に出る', d.n === 10 && d.rows === 1 && d.right <= d.inner && d.left === 'あと 7人', d);
  // せまい画面。部屋コードの字は毎回ちがうので、いちばん幅の広い字にしてから測る（2026-12-22 に、細い字のコードのときだけ通っていた）
  const slim = [];
  for (const width of [320, 360]) {
    await host.setViewportSize({ width, height: 640 }); await sleep(300);
    const w = await q(host, () => {
      const box = (e) => e.getBoundingClientRect(), one = (sel) => document.querySelector(sel), code = one('#room-code'), was = code.textContent;
      code.textContent = 'WWWWW';
      const pad = (e) => { const g = document.createRange(); g.selectNodeContents(e); const t = box(g), b = box(e); return Math.round(Math.min(t.left - b.left, b.right - t.right)); }; // 字と枠のすき間
      const acts = [...document.querySelectorAll('.lg-acts .btn')];
      const r = { pads: [...acts, ...document.querySelectorAll('#dock .btn, #btn-invite')].map((e) => e.innerText.trim() + pad(e)), pad: Math.min(...[...acts, ...document.querySelectorAll('#dock .btn, #btn-invite')].map(pad)), acts: new Set(acts.map((e) => Math.round(box(e).top))).size, chip: one('.nm-chip').offsetWidth, inv: Math.round(box(one('#room-bar')).right - box(one('#btn-invite')).right), x: document.documentElement.scrollWidth - innerWidth, h: one('#room-bar').offsetHeight };
      code.textContent = was;
      return r;
    });
    slim.push({ width, ...w, dots: await dots(host) });
    if (width === 320) await shot(host, 'lobby-320');
  }
  ok('7 幅 320px でも丸は1列で、ボタンの字が切れない', slim.every((w) => w.dots.rows === 1 && w.dots.right <= w.dots.inner && w.pad >= 6 && w.acts === 1 && w.chip >= 30 && w.inv >= 4 && w.x === 0 && w.h <= 56), slim);
  await host.setViewportSize({ width: 390, height: 844 }); await sleep(200);
  // 観戦の切り替え
  const sheet = async (p, sel) => { await p.click(sel); await p.waitForSelector('.profile-pop'); return q(p, () => [...document.querySelectorAll('.profile-pop .pf-acts button')].map((b) => b.innerText.replace(/\s+/g, ' ').trim())); };
  const mine = await sheet(host, '.face-self'); await shot(host, 'lobby-me');
  ok('8 自分の名前の札に「次は見る」がある', mine.some((t) => t.includes('次は見る')) && mine.length === 3, mine);
  await host.keyboard.press('Escape'); await sleep(200);
  const other = await sheet(host, '.lobby-list li[data-m] >> nth=1'); await shot(host, 'lobby-other');
  ok('8 部屋を作った人には、友だちの札に「観戦へ」がある', other.some((t) => t.includes('観戦へ')), other);
  await host.click('.profile-pop button:has-text("観戦へ")');
  ok('8 観戦に回された人にだけ、戻る「次は遊ぶ」のボタンが出る', await waitFor(g1, () => [...document.querySelectorAll('#controls button')].some((b) => b.innerText.includes('次は遊ぶ')), null, 6000) && await q(g2, () => ![...document.querySelectorAll('#controls button')].some((b) => /次は遊ぶ|次は見る/.test(b.innerText))));
  await shot(g1, 'lobby-bench');
  await g1.click('#controls button:has-text("次は遊ぶ")');
  ok('8 押すと、遊ぶ側に戻る', await waitFor(host, () => !document.querySelector('#board').innerText.includes('観戦に回った人'), null, 6000) && await waitFor(g1, () => !/次は遊ぶ|次は見る/.test(document.querySelector('#controls').innerText), null, 3000));
  const self = await sheet(g2, '.face-self'); // 何番目かで押さない（ゲスト1が遊ぶ側へ戻ると、並びが変わる）
  await g2.click('.profile-pop button:has-text("次は見る")');
  ok('8 友だちも、自分の札から観戦に回れる', self.length === 3 && await waitFor(host, () => /観戦に回った人[\s\S]*ゲスト2/.test(document.querySelector('#board').innerText), null, 6000), self);
  // ひとりになったら下に「招待する」
  ok('10 友だちがいる間は、「招待する」は部屋の帯の右', h.inv && !h.dockInv && !g.dockInv, [h, g]);
  for (const p of [g1, g2]) { await p.click('#btn-leave'); await p.click('.leave-pop button:has-text("出る")').catch(() => {}); }
  ok('10 ひとりになると、「招待する」が下の段の目立つボタンになる', await waitFor(host, () => !!document.querySelector('#dock .dock-inv.primary') && document.querySelector('#btn-invite').hidden && [...document.querySelectorAll('#dock .btn')].at(-1).classList.contains('secondary'), null, 8000), await bar(host));
  const lone = await bar(host); await shot(host, 'lobby-alone');
  ok('6 ひとりの間も帯は1行', lone.h <= 56 && !lone.seen, lone);
  await host.click('#dock .dock-inv'); ok('10 押すと招待の小窓が開く', await waitFor(host, () => !!document.querySelector('.invite-pop .invite-box'), null, 3000)); await host.keyboard.press('Escape'); await sleep(300);
  const g3 = await join('ゲスト3');
  ok('10 だれか入ると、部屋の帯の右へ戻る', await waitFor(host, () => !document.querySelector('#dock .dock-inv') && !document.querySelector('#btn-invite').hidden && document.querySelector('#board').innerText.includes('ゲスト3'), null, 15000), await bar(host));
  // 困ったとき: 部屋を作った人が出た
  await waitFor(g3, () => document.querySelector('#board').innerText.includes('ホスト'), null, 10000);
  await host.click('#btn-leave'); await host.click('.leave-pop button:has-text("出る")');
  ok('6 困ったことがあるときは、帯の2段目に文が出る', await waitFor(g3, () => { const b = document.querySelector('#room-bar'), s = document.querySelector('#presence-text > span'); return b.classList.contains('warn') && !s.classList.contains('sr-only') && s.textContent.includes('部屋を作った人が出ました'); }, null, 10000), await bar(g3));
  await shot(g3, 'lobby-warn');
  return { h, g, d, slim, lone, warn: await bar(g3) };
}

// 9・11 抽選
async function draw(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  await sleep(800);
  const zero = () => q(host, () => { window.__rnd ??= Math.random; Math.random = () => 0; });
  const back = () => q(host, () => { Math.random = window.__rnd; });
  const open = async () => { await host.click('.lg-acts .lg-draw'); await host.click('.draw-menu button:has-text("みんなで選ぶ")'); await Promise.all([host, g].map((p) => p.waitForSelector('.draw-tiles .vote-tile'))); await sleep(200); };
  await zero(); await open(); await back();
  const v = await q(host, () => { const b = document.querySelector('.draw-box'); return { n: b.querySelectorAll('.vote-tile').length, figs: b.querySelectorAll('.dz-fig .hf-grid').length, text: b.innerText.replace(/\s+/g, ' '), wait: b.querySelector('.draw-wait').getAttribute('aria-label'), marks: b.querySelectorAll('.draw-wait .voter').length, h: b.offsetHeight }; });
  await shot(host, 'draw');
  ok('9 札は6つで、ゲームの5つには図が出る', v.n === 6 && v.figs === 5, v);
  ok('9 残り秒数・選び方の文は出さず、まだの人は印で出す', !/残り|秒|選ばれた|決まります/.test(v.text) && v.marks === 2 && v.wait === 'まだ選んでいない人: あなた・ゲスト1', v);
  // 全部のゲームの図が札のマスに収まるか（いま出ている札の図を差し替えながら、選び直して描き直させる）
  const fit = await q(host, async () => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    const tiles = () => [...document.querySelectorAll('.draw-tiles .vote-tile[data-peek]')];
    const here = tiles().map((t) => t.dataset.peek), keep = here.map((id) => GAMES[id].drawFig);
    const all = Object.keys(GAMES).filter((id) => GAMES[id].ready), figs = all.map((id) => (here.includes(id) ? keep[here.indexOf(id)] : GAMES[id].drawFig));
    const bad = []; let small = 1, seen = 0;
    const paint = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    for (let i = 0; i < all.length; i += here.length) {
      here.forEach((id, k) => { GAMES[id].drawFig = figs[(i + k) % all.length]; });
      tiles()[(i / here.length) % 2].click(); await paint();
      tiles().forEach((t, k) => {
        const s = t.querySelector('.dz-fig').getBoundingClientRect(), f = t.querySelector('.hf-grid').getBoundingClientRect(); seen += 1;
        small = Math.min(small, Number(t.querySelector('.hf-grid').style.zoom || 1));
        if (f.width < 10 || f.width > s.width + 1 || f.height > s.height + 1) bad.push(`${all[(i + k) % all.length]} ${Math.round(f.width)}x${Math.round(f.height)}`);
      });
    }
    here.forEach((id, k) => { GAMES[id].drawFig = keep[k]; });
    return { games: all.length, seen, bad, small };
  });
  ok('9 どのゲームの図も札のマスに収まる', !fit.bad.length && fit.seen >= fit.games && fit.small > 0.6, fit);
  // 残り時間の帯は、描き直しても続きから縮む
  const left = () => q(host, () => { const i = document.querySelector('.dz-time i'); return i.getBoundingClientRect().width / i.parentElement.getBoundingClientRect().width; });
  const t0 = await left(); await sleep(1500); await host.click('.draw-tiles .vote-tile >> nth=1'); await sleep(100); const t1 = await left();
  ok('9 残り時間の帯は、選び直しても続きから縮む', t1 < t0 - 0.05 && t1 > t0 - 0.2, [t0, t1]);
  // 決まる: 同じ札を選ぶ
  const watch = (p) => q(p, () => { window.__said = []; const see = (e) => { if (e.classList?.contains('toast-it')) window.__said.push('下: ' + e.textContent); if (e.classList?.contains('game-banner')) { window.__said.push('上: ' + e.innerText.replace(/\s+/g, ' ').trim()); new MutationObserver(() => window.__said.push('上: ' + e.innerText.replace(/\s+/g, ' ').trim())).observe(e, { childList: true, subtree: true, characterData: true }); } }; window.__mo?.disconnect(); window.__mo = new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) see(n); }); window.__mo.observe(document.body, { childList: true, subtree: true }); });
  const said = (p) => q(p, () => window.__said);
  await watch(host); await watch(g);
  const pick = await q(host, () => ({ id: document.querySelector('.draw-tiles .vote-tile').dataset.peek, name: document.querySelector('.draw-tiles .vote-tile .dz-nm b').textContent }));
  await host.click('.draw-tiles .vote-tile >> nth=0'); await g.click('.draw-tiles .vote-tile >> nth=0');
  await waitFor(g, (n) => document.querySelector('#board').innerText.includes(n) && !document.querySelector('.draw-box'), pick.name, 8000); await sleep(1500);
  const [sh, sg] = [await said(host), await said(g)]; await shot(g, 'drawn-guest');
  ok('11 抽選で替わったときは、上の帯だけが「に決まりました」と言う（下のお知らせは出ない）', [sh, sg].every((x) => x.at(-1) === `上: ${pick.name}に決まりました` && !x.some((t) => t.startsWith('下: '))), [sh, sg]);
  // いまと同じ遊びに決まった
  await sleep(2500); await watch(host); await watch(g);
  await zero(); await open(); await back();
  const same = await q(host, (id) => [...document.querySelectorAll('.draw-tiles .vote-tile')].findIndex((t) => t.dataset.peek === id), pick.id);
  if (ok('11 いまの遊びも抽選の札に入る（確かめの前提）', same >= 0, same)) {
    for (const p of [host, g]) await p.click(`.draw-tiles .vote-tile >> nth=${same}`);
    await waitFor(g, () => !document.querySelector('.draw-box'), null, 8000); await sleep(1200);
    const [a, b] = [await said(host), await said(g)];
    ok('11 いまと同じ遊びに決まったときは、下のお知らせで言う', [a, b].every((x) => x.filter((t) => t.startsWith('下: ')).length === 1 && x.some((t) => t.includes(`${pick.name} に決まりました`)) && !x.some((t) => t.startsWith('上: '))), [a, b]);
  }
  // すぐ決める
  await sleep(2500); await watch(host); await watch(g);
  await host.click('.lg-acts .lg-draw'); await host.click('.draw-menu button:has-text("すぐ決める")'); await sleep(1800);
  const [r, rg] = [await said(host), await said(g)];
  ok('11 すぐ決めるも、上の帯だけ', r.filter((t) => t.startsWith('上: ')).length === 1 && r[0].endsWith('に決まりました') && !r.some((t) => t.startsWith('下: ')) && rg.length === 1 && rg[0].startsWith('上: '), [r, rg]);
  return { v, fit, sh, sg, r, rg };
}

// 12 小窓の「閉じる」・11 自分で押したことは言わない・3 遊んだあとの本数
async function pops(ctx) {
  const { host, guests: [g], ok, sleep, shot, menu, readyAll } = ctx;
  await sleep(600);
  // 「閉じる」が、小窓の下の端・画面の中にあり、押すと閉じる
  const foot = async (p, name, { long = null } = {}) => {
    await p.waitForSelector('.invite-pop:not(.closing) .pop-foot'); await sleep(450);
    const at = () => q(p, () => { const x = document.querySelector('.invite-pop:not(.closing)'), b = x.querySelector('.invite-box'), f = b.querySelector('.pop-foot'), r = f.getBoundingClientRect(), c = [...f.querySelectorAll('button')].at(-1); return { foot: Math.round(r.bottom), box: Math.round(b.getBoundingClientRect().bottom), h: b.offsetHeight, inner: b.scrollHeight, win: innerHeight, text: c.innerText, cls: c.className, st: b.scrollTop }; });
    if (long) await q(p, long);
    const a = await at(); await shot(p, `pop-${name}`);
    await q(p, () => { const b = document.querySelector('.invite-pop:not(.closing) .invite-box'); b.scrollTop = b.scrollHeight; });
    const z = await at();
    ok(`12 ${name}: 白い枠の「閉じる」が小窓の下の端に留まる`, [a, z].every((v) => Math.abs(v.foot - v.box) <= 2 && v.box <= v.win && v.text === '閉じる' && v.cls.includes('secondary')) && a.st === 0, [a, z]);
    await p.click('.invite-pop:not(.closing) .pop-foot button:has-text("閉じる")');
    ok(`12 ${name}: 押すと閉じる`, await waitFor(p, () => !document.querySelector('.invite-pop:not(.closing)'), null, 2000)); await sleep(250);
    return a;
  };
  const out = {};
  await host.click('#btn-sound'); out.vol = await foot(host, '音の大きさ');
  await host.click('.lg-acts button:has-text("ゲームを変える")'); out.pick = await foot(host, 'ゲームを変える');
  await host.click('#btn-invite'); out.inv = await foot(host, '招待');
  await g.click('.lobby-seat [data-m], .lobby-list li[data-m], [data-m]').catch(() => {}); await g.keyboard.press('Escape');
  // 1局打って、待合室へ戻る
  await readyAll(); await host.click('#dock button:has-text("始める"):not([disabled])');
  await waitFor(host, () => document.querySelectorAll('#board button').length >= 9, null, 8000); await sleep(2500);
  const cells = [0, 3, 1, 4, 2]; // 1番手が上の段をそろえる
  for (const i of cells) {
    for (let t = 0; t < 40; t++) {
      const done = await Promise.all([host, g].map((p) => q(p, (k) => { const b = document.querySelectorAll('#board button')[k]; if (!b || b.disabled || !b.classList.contains('playable')) return false; b.click(); return true; }, i)));
      if (done.some(Boolean)) break; await sleep(150);
    }
    await sleep(500);
  }
  ok('1局が終わる（確かめの前提）', await waitFor(host, () => !!document.querySelector('.end-stamp'), null, 6000), await flat(host, '#status')); await sleep(2600);
  const seeToast = (p) => q(p, () => { window.__t = []; new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('toast-it')) window.__t.push(n.textContent); }).observe(document.querySelector('#toast'), { childList: true }); });
  await seeToast(host); await seeToast(g);
  await host.click('#dock .dock-home'); await sleep(600);
  await host.click('[role=alertdialog] button:has-text("待合室へ")', { timeout: 1200 }).catch(() => {});
  await waitFor(host, () => !!document.querySelector('.lobby-game'), null, 8000); await sleep(900);
  out.toast = [await q(host, () => window.__t), await q(g, () => window.__t)];
  ok('11 待合室へ戻したことは、自分の画面では言わない（友だちの画面では言う）', !out.toast[0].some((t) => t.includes('待合室を選んだ')) && !out.toast[0].some((t) => t.startsWith('あなたが')), out.toast);
  await host.click('summary:has-text("この部屋の成績")'); await host.click('button:has-text("お開きの表彰")'); out.award = await foot(host, '表彰');
  // ホームの小窓。遊んだ1本ぶん「まだ」が減っている
  await host.click('#btn-leave'); await host.click('.leave-pop button:has-text("出る")'); await waitFor(host, () => !document.querySelector('#screen-home').hidden, null, 4000);
  const total = await q(host, () => new Set([...document.querySelectorAll('.foldable .tile')].map((t) => t.dataset.id)).size);
  ok('3 遊んでホームへ戻ると「まだ」が1本減る', await waitFor(host, (n) => { const b = document.querySelector('.new-btn'); return !b.hidden && b.innerText.trim() === `まだ ${n}`; }, total - 1, 4000), await flat(host, '.new-btn'));
  const HOME = [['見やすさ', '#btn-view'], ['CPU 図鑑', '#btn-zukan'], ['ランキング', '#btn-rank', () => { for (const d of document.querySelectorAll('.invite-box details')) d.open = true; }], ['色', '#btn-skin'], ['お問い合わせ', '#btn-about'], ['ゲーム', '.foldable .tile[data-id="mahjong"]']];
  for (const [name, sel, long] of HOME) { await host.click(sel); out[name] = await foot(host, name, { long }); }
  ok('12 見やすさは、844px の画面に収まる', out['見やすさ'].inner <= out['見やすさ'].h + 1 && out['見やすさ'].h < 760, out['見やすさ']);
  return out;
}
