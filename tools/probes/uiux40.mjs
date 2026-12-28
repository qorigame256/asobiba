// UI・UX の40回目（2026-12-28。対局の外の画面）の確かめ: 仲間の札5つ・さがした結果・あり／なしの札・投票の小窓・ほかの遊び・お開きと、直し2つ（赤い点・横への広がり）。
//   JOBS=4 node tools/run-checks.mjs tools/probes/uiux40.mjs [home first rules flag2 vote again late bye bye2]   （4本同時で1分半ほど）
// 壊す確認は組ごとに流す: node tools/break-each.mjs tools/break-plans/uiux40.json
import { kit, q, waitFor, startGame } from '../probe-kit.mjs';

export const checks = {
  home: { game: 'nim', args: ['--guests', '0'], max: 120 },
  first: { game: 'nim', args: ['--guests', '0'], max: 90 },
  rules: { game: 'daifugo', args: ['--guests', '0', '--rule', 'miyako=true'], max: 120 },
  flag2: { game: 'kaisen', args: ['--guests', '0', '--rule', 'sonar=on', '--rule', 'again=on'], max: 90 },
  vote: { game: 'yacht', args: ['--guests', '2'], max: 150 },
  again: { game: 'tictactoe', args: ['--guests', '1'], max: 120 },
  late: { game: 'tictactoe', args: ['--guests', '1'], max: 120 },
  bye: { game: 'tictactoe', args: ['--guests', '1'], max: 150 },
  bye2: { game: 'tictactoe', args: ['--guests', '1'], max: 150 },
};
export default kit({ home, first, rules, flag2, vote, again, late, bye, bye2 });

const wide = (p) => q(p, () => document.documentElement.scrollWidth <= innerWidth);
const flat = (p, sel) => q(p, (s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() ?? null, sel);
const toasts = (p) => q(p, () => [...document.querySelectorAll('#toast .toast-it')].map((e) => e.textContent).join(' '));
const pops = (p) => q(p, () => [...document.querySelectorAll('.invite-pop:not(.closing)')].map((e) => e.className.replace('invite-pop', '').trim()));
const lobbyUp = (p, ms = 9000) => waitFor(p, () => !!document.querySelector('#board.lobby') && !document.querySelector('#screen-play').hidden, null, ms);
// 別の端末のふり（保存が別々のページ）
async function newPhone({ host, errs }, who, store = {}, size = { width: 390, height: 844 }) {
  const c = await host.context().browser().newContext({ viewport: size, deviceScaleFactor: 2, locale: 'ja-JP' });
  const p = await c.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  await p.addInitScript((s) => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, store);
  return p;
}
const ownerOf = (host) => q(host, () => ({ ...localStorage }));

// 1・2 ホームの札とさがした結果
async function home(ctx) {
  const { base, ok, sleep, shot, host } = ctx;
  const p = await newPhone(ctx, 'ホーム', { ...(await ownerOf(host)), 'bg-favs': JSON.stringify(['oekaki', 'shogi']), 'bg-records': JSON.stringify({ games: { nim: { p: 1, w: 0 } } }) });
  await p.goto(base); await p.waitForSelector('#game-list .tile'); await sleep(700);
  // 5つの札: 画面の中に同じ幅で並び、字が切れない（1文字が同じ幅の字体でも。iPhone の字に合わせるため）
  const chips = () => q(p, () => { const b = [...document.querySelectorAll('#game-cats .cat-btn')].filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e.querySelector('span')); return { t: e.querySelector('span').textContent, l: e.getAttribute('aria-label'), w: Math.round(r.width), in: r.left >= 0 && r.right <= innerWidth, fit: g.getBoundingClientRect().width <= r.width - 2 }; }); return { n: b.length, w: [...new Set(b.map((x) => x.w))], ok: b.every((x) => x.in && x.fit), names: b.map((x) => x.l).join(), b }; });
  const heads = await q(p, () => [...document.querySelectorAll('#game-list .foldable')].map((e) => e.dataset.cat));
  const all = [];
  await p.addStyleTag({ content: '.cat-btn span { font-family: "Yu Gothic", "Meiryo" !important; }' });
  for (const width of [390, 360, 320]) for (const y of [0, 1200]) { await p.setViewportSize({ width, height: 700 }); await q(p, (v) => scrollTo(0, v), y); await sleep(420); all.push([width, y, await chips()]); }
  ok('1 仲間の札が5つとも画面の中に同じ幅で並び、字が切れない（幅390・360・320、上と下へ送ったとき）', all.every(([, , c]) => c.n === 5 && c.w.length <= 2 && Math.min(...c.w) >= 40 && Math.max(...c.w) - Math.min(...c.w) <= 1 && c.ok), all.map(([w, y, c]) => [w, y, c.w, c.b.filter((x) => !x.fit || !x.in)]));
  ok('1 読み上げは一覧の見出しの名前', all[0][2].names === '盤のゲーム,カード・牌,パーティー,早押し・早解き,アクション', all[0][2].names);
  ok('1 札の並びは一覧の仲間と同じ', heads.join() === 'board,card,party,quick,action', heads);
  await p.setViewportSize({ width: 390, height: 844 }); await q(p, () => scrollTo(0, 0)); await sleep(300);
  // さがす
  const hits = () => q(p, () => { const seen = (e) => e.offsetParent !== null; const t = [...document.querySelectorAll('#screen-home .tile')].filter(seen); return { ids: t.map((e) => e.dataset.id), heads: [...document.querySelectorAll('#screen-home .cat-h')].filter(seen).length, chips: [...document.querySelectorAll('#game-cats .cat-btn')].filter(seen).length, n: document.querySelector('#game-hit-n').innerText.trim(), nHid: document.querySelector('#game-hit-n').hidden, none: !document.querySelector('#game-search-none').hidden, bottom: t.length ? Math.round(Math.max(...t.map((e) => e.getBoundingClientRect().bottom)) + scrollY) : 0 }; });
  const h0 = await hits();
  await p.fill('#game-search', '絵'); await sleep(200);
  const h1 = await hits(); await shot(p, 'find');
  ok('2 さがすと、当たったゲームが1回ずつ1つの段に並ぶ（見出しも仲間の札も出ない）', h1.ids.length >= 3 && new Set(h1.ids).size === h1.ids.length && h1.heads === 0 && h1.chips === 0 && h1.ids.includes('oekaki'), h1);
  ok('2 本数が、出ている札の数と合う', h1.n === `${h1.ids.length}本`, h1.n);
  ok('2 前（見出しと重なりあり）は 834px だった下の端が、600px より上', h1.bottom < 600, h1.bottom);
  const want = await q(p, async () => { const { GAMES, GAME_ORDER } = await import(new URL('js/games/index.js', location.href).href); return GAME_ORDER.filter((id) => GAMES[id].ready && (GAMES[id].name + (GAMES[id].desc ?? '')).includes('絵')); });
  ok('2 名前か説明に「絵」のあるゲームが、もれなく出る', want.every((id) => h1.ids.includes(id)), [want, h1.ids]);
  await p.fill('#game-search', 'しょうぎ'); await sleep(200);
  const h2 = await hits();
  ok('2 名前がちょうど合うゲームが先頭', h2.ids[0] === 'shogi' && h2.ids.includes('hasami') && h2.ids.length < 6, h2.ids);
  // 1文字ずつ打っても、残る札は作り直さない
  await q(p, () => { document.querySelector('#game-hits .tile[data-id="shogi"]').__same = 1; });
  await p.fill('#game-search', '将棋'); await sleep(200);
  ok('2 打つたびに札を作り直さない', await q(p, () => document.querySelector('#game-hits .tile[data-id="shogi"]').__same === 1));
  // 人数の札と一緒に効く
  await p.fill('#game-search', 'かーど'); await sleep(150); const c0 = await hits();
  await p.click('.people-btn[data-k="5"]'); await sleep(500); const c1 = await hits();
  ok('2 人数の札と一緒に効き、本数も変わる', c1.ids.length < c0.ids.length && c1.ids.length > 0 && c1.n === `${c1.ids.length}本` && !c1.ids.includes('speed'), [c0.ids, c1.ids]);
  await p.click('.people-btn[data-k="5"]');
  // ★ を付けると、さがした結果の札にも付く
  await p.click('#game-hits .tile[data-id="poker"]'); await p.waitForSelector('.sheet-pop'); await p.click('.sheet-pop .fav-btn'); await sleep(300); await p.keyboard.press('Escape'); await sleep(300);
  ok('2 お気に入りにすると、結果の札にも ★ が付く', await q(p, () => document.querySelector('#game-hits .tile[data-id="poker"]').classList.contains('fav')));
  // 1本も無い
  await p.fill('#game-search', 'しょうがいぶつ'); await sleep(250); const z = await hits();
  ok('2 1本も無いときは「見つかりませんでした」だけで、「0本」とは出さない', z.none && z.nHid, z);
  await p.fill('#game-search', ''); await sleep(250); const h3 = await hits();
  ok('2 欄を空にすると、元の一覧に戻る', h3.ids.length === h0.ids.length + 1 && h3.heads === h0.heads && h3.chips === 5 && h3.nHid, [h0.ids.length, h3.ids.length, h3.heads, h3.chips]);
  // 下へ送ったままさがす
  await q(p, () => { document.activeElement.blur(); scrollTo(0, 2200); }); await sleep(500);
  await p.click('#btn-find-open'); await sleep(400); await p.keyboard.type('い'); await sleep(500); // 当たりが多く、ページが長いまま残る字
  const top = await q(p, () => { const t = document.querySelector('#game-hits .tile').getBoundingClientRect(), f = document.querySelector('#game-find').getBoundingClientRect(); return { tile: Math.round(t.top), band: Math.round(f.bottom), n: document.querySelectorAll('#game-hits .tile').length }; });
  ok('2 下へ送ったまま打っても、先頭の札が帯のすぐ下に見える', top.tile >= top.band && top.tile < top.band + 60 && top.n > 30, top);
  await p.fill('#game-search', 'かーど'); await sleep(200);
  await p.setViewportSize({ width: 390, height: 420 }); await q(p, () => { document.activeElement.blur(); scrollTo(0, 9999); }); await sleep(600);
  const band = await q(p, () => ({ stuck: document.querySelector('#game-find').classList.contains('stuck'), n: document.querySelector('#game-hit-n').innerText.trim(), btn: document.querySelector('#btn-find-open').offsetWidth }));
  ok('2 さがす欄が隠れている間は、打った字も本数の前に出る', band.stuck && band.btn > 30 && /^「かーど」\s*\d+本$/.test(band.n), band);
  ok('横にはみ出さない', await wide(p));
  return { all: all.map(([w, y, c]) => [w, y, c.w]), bottom: h1.bottom };
}

// 直し: 1本も遊んでいない端末では点を付けず、はじめて1本遊ぶと付く
async function first(ctx) {
  const { base, ok, sleep, host } = ctx;
  const own = await ownerOf(host); delete own['bg-records'];
  const p = await newPhone(ctx, 'はじめて', own);
  await p.goto(base); await p.waitForSelector('#game-list .tile'); await sleep(500);
  const dots = () => q(p, () => ({ dots: document.querySelectorAll('#game-list .tile-new').length, all: document.querySelectorAll('#game-list .foldable .tile').length, me: !!document.querySelector('#game-list .foldable .tile[data-id="tictactoe"] .tile-new'), chip: !!document.querySelector('.new-btn')?.offsetParent }));
  const d0 = await dots();
  ok('直し 1本も遊んでいない端末では、点も「まだ」も出ない', d0.dots === 0 && !d0.chip && d0.all > 100, d0);
  await p.click('#game-list .foldable .tile[data-id="tictactoe"]'); await p.click('.sheet-pop button:has-text("この画面で2人で")');
  await p.waitForSelector('.ttt-cell');
  for (const i of [0, 3, 1, 4, 2]) { await p.click(`.ttt-cell >> nth=${i}`); await sleep(120); }
  await waitFor(p, () => /勝ち/.test(document.querySelector('#status').innerText), null, 5000);
  await p.click('#btn-leave'); await sleep(300);
  const yes = p.locator('.leave-pop button:has-text("ホームへ")'); if (await yes.count()) await yes.click();
  await waitFor(p, () => !document.querySelector('#screen-home').hidden, null, 4000); await sleep(2600);
  const d1 = await dots();
  ok('直し はじめて1本遊んで戻ると、ほかの札に点が付き、遊んだ札には付かない', d1.dots >= d1.all - 1 && !d1.me && d1.chip, d1);
  return { d0, d1 };
}

// 5 あり／なしの札 ＋ 直し（人が入ったときの横への広がり）
async function rules(ctx) {
  const { host, ok, sleep, shot, join } = ctx;
  await q(host, () => { window.__w = 0; window.__y = 0; const f = () => { window.__w = Math.max(window.__w, document.documentElement.scrollWidth); if (document.getAnimations().some((x) => x.animationName === 'cpu-yield')) window.__y++; requestAnimationFrame(f); }; f(); });
  const g = await join('ゲスト1');
  await waitFor(host, () => document.querySelector('#board').textContent.includes('ゲスト1'), null, 8000); await sleep(1200);
  const slip = await q(host, () => ({ w: window.__w, y: window.__y }));
  ok('直し 人が入って CPU の札が右へ滑っても、ページが横へ広がらない', slip.w <= 390 && slip.y > 0, slip);
  const open = (p) => q(p, () => { const d = [...document.querySelectorAll('#board details.lobby-rules')].find((e) => e.querySelector('summary').textContent.startsWith('詳細設定')); if (!d.open) d.querySelector('summary').click(); });
  await open(host); await open(g); await sleep(300);
  const st = (p) => q(p, () => { const d = document.querySelector('.rule-flags'); return { n: d.querySelectorAll('.flag').length, on: [...d.querySelectorAll('.flag.on')].map((e) => e.dataset.rule), chg: [...d.querySelectorAll('.flag.chg')].map((e) => e.dataset.rule), tip: d.querySelector('.flag-tip')?.innerText.replace(/\s+/g, ' ') ?? null, who: [...d.querySelectorAll('.flag-who')].map((e) => e.textContent), rows: [...d.parentElement.querySelectorAll('.rule-row')].map((e) => e.dataset.rule), lit: [...d.querySelectorAll('.flag.rule-lit')].map((e) => e.dataset.rule), sum: d.parentElement.querySelector('summary').innerText, h: d.parentElement.offsetHeight }; });
  const f = (k) => `.flag[data-rule="${k}"]`;
  const s0 = await st(host);
  ok('5 あり／なしの16個が札になり、行で残るのは「何回か勝負」だけ', s0.n === 16 && s0.rows.join() === 'match', s0);
  ok('5 前は 886px だった詳細設定が 460px より短い（「最初の設定に戻す」が出ているとき）', s0.h < 460, s0.h);
  ok('5 道具（--rule）で、あり／なしの札も押せる', s0.on.includes('miyako') && s0.chg.join() === 'miyako', s0);
  const five = await q(host, () => document.querySelector('.flag:not(.on)').dataset.rule), rev = s0.on[0];
  await host.click(f(five)); await waitFor(g, (s) => document.querySelector(s).classList.contains('on'), f(five), 5000); await sleep(150);
  const s1 = await st(host), g1 = await st(g);
  ok('5 作った人が押すと「あり」になり、説明が下に1つ出る', s1.on.includes(five) && s1.chg.includes(five) && s1.tip?.length > 6 && await q(host, (s) => document.querySelector(s).getAttribute('aria-checked') === 'true' && document.querySelector(s).classList.contains('pick'), f(five)), s1);
  ok('5 友だちの札も変わり、変わった札が光る', g1.on.includes(five) && g1.lit.includes(five) && g1.tip === null, g1);
  await shot(host, 'flags-host');
  // 友だち: 押しても設定は変わらず、説明と ✋
  await g.click(f('miyako')); await sleep(200); const g2 = await st(g);
  ok('5 友だちが押すと説明と「✋ 無しにしたい」（設定は変わらない）', g2.on.join() === g1.on.join() && g2.tip?.includes('無しにしたい') && g2.tip.includes('都落ち'), g2);
  const off = await q(g, () => [...document.querySelectorAll('.flag:not(.on)')].at(-1).dataset.rule);
  await g.click(f(off)); await sleep(150); ok('5 「なし」の札では「✋ 入れたい」', (await st(g)).tip?.includes('入れたい'), (await st(g)).tip);
  await g.click('.flag-tip button'); await waitFor(host, () => document.querySelector('.flag-who'), null, 5000);
  const s3 = await st(host), g3 = await st(g); await shot(g, 'flags-guest');
  ok('5 ✋ が作った人の札と見出しに出て、だれの希望かが下に並ぶ', s3.who.length === 1 && s3.who[0].includes('ゲスト1') && s3.sum.includes('✋1') && await q(host, (s) => document.querySelector(s).textContent.includes('✋1'), f(off)), s3);
  ok('5 友だちの説明は「✋ 希望中」に変わる', g3.tip?.includes('希望中'), g3.tip);
  await host.click(f(off)); await waitFor(g, (s) => document.querySelector(s).classList.contains('on'), f(off), 5000); await sleep(200);
  const s4 = await st(host);
  ok('5 作った人がその設定を変えると、✋ は消える', s4.on.includes(off) && s4.who.length === 0 && !s4.sum.includes('✋'), s4);
  await host.click('#board .lobby-rules button:has-text("最初の設定に戻す")'); await sleep(400); const s5 = await st(host);
  ok('5 「最初の設定に戻す」で、点も全部消える', s5.chg.length === 0 && s5.on.includes(rev) && !s5.on.includes(five), s5);
  ok('横にはみ出さない', (await wide(host)) && (await wide(g)));
  return { h: s0.h, slip };
}

// 5 値が「あり・なし」の2択（true/false でない）の設定も同じ札になり、対局に効く
async function flag2(ctx) {
  const { host, ok, sleep } = ctx;
  const st = () => q(host, () => ({ on: [...document.querySelectorAll('.flag.on')].map((e) => e.dataset.rule).sort().join(), n: document.querySelectorAll('.flag').length, rows: [...document.querySelectorAll('.rule-row')].map((e) => e.dataset.rule), mem: JSON.parse(localStorage.getItem('bg-rules') ?? '{}').kaisen ?? null }));
  await q(host, () => { const d = [...document.querySelectorAll('#board details.lobby-rules')].find((e) => e.querySelector('summary').textContent.startsWith('詳細設定')); if (!d.open) d.querySelector('summary').click(); });
  await sleep(300); const s = await st();
  ok('5 「あり・なし」の2択も札になり、道具（--rule）で「あり」にできる', s.n === 5 && s.on === 'again,sonar' && s.mem?.sonar === 'on', s);
  await host.click('.flag[data-rule="sonar"]'); await sleep(200); const s1 = await st();
  ok('5 もう一度押すと、値も「なし」に戻る', s1.on === 'again' && s1.mem?.sonar !== 'on', s1);
  // あり／なしが2つまでのゲームは今までどおりの行
  await host.click('.lg-acts button:has-text("ゲームを変える")'); await host.fill('.picker-pop input', 'ぽーかー'); await host.click('.picker-pop .game-hits .tile[data-id="poker"]'); await sleep(700);
  const poker = await st();
  ok('5 あり／なしが2つまでのゲームは、行のまま', poker.n === 0 && poker.rows.length > 0, poker);
  return { s, poker };
}

// 6 投票の小窓
async function vote(ctx) {
  const { host, guests: [a, b], ok, sleep, shot, menu, readyAll } = ctx;
  await sleep(500);
  const len = await q(a, () => document.documentElement.scrollHeight);
  ok('6 待合室の下に、全部のゲームの札が続かない', len < 1400 && await q(a, () => !document.querySelector('.vote-pick') && document.querySelectorAll('#board .vote-tile').length === 0), len);
  ok('6 投票のボタンは友だちだけに出る', (await flat(a, '.lg-acts')).includes('投票') && !(await flat(host, '.lg-acts')).includes('投票'));
  await a.click('.lg-vote'); await a.waitForSelector('.picker-pop .tile'); await sleep(300); await shot(a, 'vote');
  ok('6 「ゲームを変える」と同じ小窓が「遊びたいゲームに投票」で開く', (await flat(a, '.picker-pop h3')) === '遊びたいゲームに投票' && await q(a, () => document.querySelectorAll('.picker-pop .cat-btn').length === 5));
  await a.fill('.picker-pop input', 'よっと'); await sleep(200);
  ok('6 いまのゲームには投票できない', await q(a, () => document.querySelector('.picker-pop .game-hits .tile[data-id="yacht"]').disabled));
  await a.fill('.picker-pop input', 'かーど'); await sleep(200);
  const find = await q(a, () => { const t = [...document.querySelectorAll('.picker-pop .tile')].filter((e) => e.offsetParent); return { n: t.length, uniq: new Set(t.map((e) => e.dataset.id)).size, said: document.querySelector('.picker-pop .hit-n').innerText.trim(), heads: [...document.querySelectorAll('.picker-pop .cat-h')].filter((e) => e.offsetParent).length }; });
  ok('2 小窓でも、さがした結果は1つの段に1回ずつ', find.n === find.uniq && find.n > 5 && find.heads === 0 && find.said === `${find.n}本`, find);
  await a.click('.picker-pop .game-hits .tile[data-id="poker"]');
  const tile = (g) => `#board .vote-tile[data-peek="${g}"]`;
  ok('6 札を押すと1票。作った人の待合室に絵の札で出る', await waitFor(host, (s) => document.querySelector(s)?.innerText.includes('1票'), tile('poker'), 5000) && (await pops(a)).length === 0);
  ok('6 自分の票の札に枠が付く', await waitFor(a, (s) => document.querySelector(s)?.classList.contains('mine'), tile('poker'), 5000));
  // ほかの人も同じ小窓から。1票目を見て押せる
  await waitFor(b, (s) => !!document.querySelector(s), tile('poker'), 5000); await b.click('.lg-vote'); await b.waitForSelector('.picker-pop .tile'); await sleep(200);
  ok('6 票の入ったゲームは、小窓のいちばん上に出る', (await q(b, () => document.querySelector('.picker-pop .game-cat')?.innerText)).includes('ポーカー') && await q(b, () => !document.querySelector('.picker-pop .tile.mine')));
  await b.click('.picker-pop .tile[data-id="poker"]');
  ok('6 2人が同じ遊びに入れると2票', await waitFor(host, (s) => document.querySelector(s)?.innerText.includes('2票'), tile('poker'), 5000));
  await a.click('.lg-vote'); await a.waitForSelector('.picker-pop .tile.mine'); await a.click('.picker-pop .tile.mine');
  ok('6 自分の票の札をもう一度押すと取り消し', await waitFor(host, (s) => document.querySelector(s)?.innerText.includes('1票'), tile('poker'), 5000) && await q(a, (s) => !document.querySelector(s).classList.contains('mine'), tile('poker')));
  // だれでも変えられる部屋でも、投票は残る
  await host.click('button:has-text("だれでも変える")'); await waitFor(a, () => document.querySelectorAll('.lg-acts .btn').length === 3, null, 5000);
  const three = await q(a, () => { const e = [...document.querySelectorAll('.lg-acts .btn')]; return { t: e.map((x) => x.innerText.trim()), l: e[0].getAttribute('aria-label'), rows: new Set(e.map((x) => Math.round(x.getBoundingClientRect().top))).size }; });
  ok('6 だれでも変えられる部屋では「変える・投票・抽選」が1行に並ぶ', three.rows === 1 && three.t.map((x) => x.replace(/^\S+\s*/, '')).join() === '変える,投票,抽選' && three.l === 'ゲームを変える', three);
  await a.click('.lg-acts .btn >> nth=0'); await a.waitForSelector('.picker-pop .tile'); ok('6 「変える」は投票でなく、ゲームを変える小窓', (await flat(a, '.picker-pop h3')) === 'ゲームを変える'); await a.keyboard.press('Escape'); await sleep(300);
  await host.click('button:has-text("だれでも変える")');
  // 始まると、開いたままの小窓は閉じる
  await readyAll(); await a.click('.lg-vote'); await a.waitForSelector('.picker-pop .tile'); await sleep(200);
  await host.click('#dock button:has-text("始める"):not([disabled])');
  ok('6 小窓を開いたまま始まると、小窓は閉じて盤が見える', await waitFor(a, () => !document.querySelector('.picker-pop') && !document.querySelector('#board.lobby'), null, 8000), await pops(a));
  // 対局の途中で見に来た待合室からも投票できる
  await sleep(800); await menu(a, '待合室へ'); await sleep(500);
  const yes = a.locator('.invite-pop button:has-text("待合室へ")'); if (await yes.count()) await yes.first().click();
  await a.waitForSelector('.lobby-me .lg-vote'); await a.click('.lobby-me .lg-vote'); await a.click('.picker-pop .tile[data-id="oekaki"]'); await sleep(400);
  ok('6 対局の途中で見に来た待合室からも投票できる', await waitFor(a, (s) => document.querySelector(s)?.classList.contains('mine'), tile('oekaki'), 6000), await flat(a, '#board')); // 投票より前に作った人が送った知らせがあとから届くと、少しの間だけ前の票に戻る
  ok('横にはみ出さない', (await wide(host)) && (await wide(a)));
  return { len, find, three };
}

// 参りましたで決着させる（番の人が押す）
async function finish({ host, guests, sleep }) {
  for (let i = 0; i < 40; i++) {
    for (const p of [host, guests[0]]) {
      const b = p.locator('#controls button:has-text("参りました")');
      if (await b.count()) { await b.first().click(); await p.locator('.invite-pop button:has-text("参りました")').first().click(); return; }
    }
    await sleep(200);
  }
  throw new Error('参りましたが出ない');
}
const DOCK = '#dock button:has-text("もう一回")';

// 9 結果からそのまま「ほかの遊び」・抽選で選んだ人は準備OK
async function again(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  await startGame(ctx); await finish(ctx); await host.waitForSelector(DOCK); await g.waitForSelector(DOCK); await sleep(300);
  const dock = await q(g, () => { const b = [...document.querySelectorAll('#dock .btn')], r = b.map((e) => e.getBoundingClientRect()); return { t: b.map((e) => e.innerText.trim()), l: b.at(-1).getAttribute('aria-label'), rows: new Set(r.map((x) => Math.round(x.top + x.height / 2))).size }; });
  await shot(host, 'dock');
  ok('9 結果の下の段は「もう一回」「ほかの遊び」「🏠（待合室へ）」が1段', dock.rows === 1 && dock.t.length === 3 && dock.t[1].includes('ほかの遊び') && dock.l === '待合室へ', dock);
  await g.click('#dock button:has-text("ほかの遊び")');
  const up = await Promise.all([host, g].map((p) => waitFor(p, () => !!document.querySelector('.draw-pop .vote-tile') && !!document.querySelector('#board.lobby'), null, 7000)));
  ok('9 友だちが「ほかの遊び」を押すと、全員の画面で待合室と抽選が開く', up.every(Boolean), up);
  ok('9 「待合室を選んだので」のお知らせは出さない', !(await toasts(host)).includes('待合室を選んだ'), await toasts(host));
  const id = await q(host, () => document.querySelector('.draw-pop .vote-tile[data-peek]:not([data-peek="tictactoe"])').dataset.peek);
  for (const p of [host, g]) await p.click(`.draw-pop .vote-tile[data-peek="${id}"]`);
  const set = await waitFor(host, (x) => document.querySelector('#screen-play').dataset.game === x && !document.querySelector('.draw-pop'), id, 6000);
  await waitFor(g, (x) => document.querySelector('#screen-play').dataset.game === x, id, 6000); await sleep(500);
  const r = await q(g, () => ({ me: document.querySelector('#dock').innerText.replace(/\s+/g, ' ') }));
  ok('9 決まると、選んだ友だちは「準備OK」を押さなくても準備OK', set && await q(host, () => !document.querySelector('#dock button.primary, #dock .btn:not(.secondary)')?.disabled) && (await flat(host, '#dock')).includes('1/1人'), [r, await flat(host, '#dock')]);
  await shot(host, 'after-draw');
  // 同じ部屋で、いまの遊びに決まったときも準備OK（待合室の「抽選」から。いまの遊びは候補に出ないことがあるので、出たときだけ見る）
  await host.click('#dock button:has-text("始める"):not([disabled])');
  ok('9 そのまま始められる', await waitFor(g, () => !document.querySelector('#board.lobby'), null, 8000));
  return { dock, id };
}

// 9 選ばなかった人は準備OK にしない・🏠 は抽選を始めない
async function late(ctx) {
  const { host, guests: [g], ok, sleep } = ctx;
  await startGame(ctx); await finish(ctx); await host.waitForSelector(DOCK); await sleep(300);
  await host.click('#dock .dock-home');
  ok('9 🏠 では待合室へ戻るだけ（抽選は始まらない）', (await lobbyUp(host)) && (await lobbyUp(g)) && await q(host, () => !document.querySelector('.draw-pop')), await flat(host, '#dock'));
  await host.click('.lg-draw'); await host.click('.draw-menu button >> nth=0'); await host.waitForSelector('.draw-pop .vote-tile');
  const id = await q(host, () => document.querySelector('.draw-pop .vote-tile[data-peek]:not([data-peek="tictactoe"])').dataset.peek);
  await host.click(`.draw-pop .vote-tile[data-peek="${id}"]`);
  const set = await waitFor(host, (x) => document.querySelector('#screen-play').dataset.game === x && !document.querySelector('.draw-pop'), id, 26000); await sleep(500);
  ok('9 抽選で選ばなかった友だちは、自分で「準備OK」を押す', set && (await flat(host, '#dock')).includes('0/1人') && (await flat(g, '#dock')).includes('準備OK'), [set, await flat(host, '#dock'), await flat(g, '#dock')]);
  return { id };
}

const leaveAsk = async (p) => { await p.click('#btn-leave'); await p.waitForSelector('.leave-pop'); };
// 11 みんなで「お開き」
async function bye(ctx) {
  const { host, guests: [g], ok, sleep, shot, join } = ctx;
  await leaveAsk(host);
  ok('11 まだ1回も決着していない部屋では、今までの確認', (await flat(host, '.leave-pop')).includes('みんなは次の対局を始められません') && await q(host, () => !document.querySelector('.end-go')), await flat(host, '.leave-pop'));
  await host.click('.leave-pop button:has-text("残る")'); await sleep(300);
  await startGame(ctx); await sleep(300); await leaveAsk(host);
  ok('11 対局の途中でも、今までの確認', (await flat(host, '.leave-pop')).includes('みんなの対局が止まります') && await q(host, () => !document.querySelector('.end-go')), await flat(host, '.leave-pop'));
  await host.click('.leave-pop button:has-text("残る")'); await sleep(300);
  await finish(ctx); await host.waitForSelector(DOCK); await sleep(300);
  const w = await join('見る人'); await waitFor(w, () => !!document.querySelector('#board')?.children.length, null, 8000); await sleep(600); // 1局も遊んでいない人
  await leaveAsk(g); ok('11 友だちが出るときは、今までの確認', await q(g, () => !document.querySelector('.end-go'))); await g.click('.leave-pop button:has-text("残る")'); await sleep(200);
  await leaveAsk(host); await sleep(300); await shot(host, 'end-ask');
  const btn = await q(host, () => [...document.querySelectorAll('.leave-pop .btn')].map((e) => e.innerText.trim()));
  ok('11 1回決着した部屋では「みんなでお開き」がいちばん大きいボタン', btn.length === 3 && btn[0].includes('みんなでお開き') && btn[1] === '残る' && btn[2] === '先に出る' && await q(host, () => document.querySelector('.end-go').offsetWidth > document.querySelector('.leave-pop .invite-actions').offsetWidth * 0.9), btn);
  await host.click('.end-go');
  const up = await Promise.all([host, g, w].map((p) => waitFor(p, () => !!document.querySelector('.end-pop .end-sum'), null, 6000)));
  await sleep(2600); await shot(g, 'end-guest'); await shot(w, 'end-watch');
  const [th, tg, tw] = await Promise.all([host, g, w].map((p) => flat(p, '.end-pop')));
  ok('11 全員の画面に「今日はここまで！」と順位・遊んだ遊び・自分の局数', up.every(Boolean) && [th, tg].every((t) => t.includes('今日はここまで！') && t.includes('1位') && t.includes('⭕') && t.includes('1局')) && /1勝/.test(th + tg), [th, tg]);
  ok('11 1局も遊んでいない人には、局数と「残す」を出さない', tw.includes('今日はここまで！') && !tw.includes('あなたは') && !tw.includes('残す') && tw.includes('ホームへ'), tw);
  // 作った人が先に出ても、友だちの画面に「部屋を作った人が出ました」を重ねない
  await host.click('.end-pop button:has-text("ホームへ")'); await waitFor(host, () => !document.querySelector('#screen-home').hidden, null, 4000);
  await waitFor(g, () => document.querySelector('#presence-text')?.textContent.includes('2人') || !document.querySelector('#presence-text')?.textContent.includes('3人'), null, 5000); await sleep(1200);
  const [pg, pw] = [await pops(g), await pops(w)];
  ok('11 作った人が出ても、友だちの小窓はお開きのまま', pg.join() === 'award-pop end-pop' && pw.join() === 'award-pop end-pop', [pg, pw]);
  ok('11 ホームに同じまとめの札を繰り返さない', await q(host, () => !document.querySelector('.room-sum')));
  // 外を押して残ると、今までの知らせ
  await w.mouse.click(5, 5); await sleep(500);
  ok('11 小窓の外を押して部屋に残ると、「部屋を作った人が出ました」が出る', (await flat(w, '.invite-pop:not(.closing)'))?.includes('部屋を作った人が出ました'), await flat(w, '.invite-pop:not(.closing)'));
  await g.click('.end-pop button:has-text("ホームへ")');
  ok('11 友だちも1回でホームへ（まとめの札は出ない）', await waitFor(g, () => !document.querySelector('#screen-home').hidden, null, 4000) && await q(g, () => !document.querySelector('.room-sum, .invite-pop:not(.closing)')), await pops(g));
  return { btn, th, tw };
}

// 11 お開きのあとも部屋は残る・「先に出る」は今までどおり
async function bye2(ctx) {
  const { host, guests: [g], ok, sleep } = ctx;
  await startGame(ctx); await finish(ctx); await host.waitForSelector(DOCK); await sleep(300);
  await leaveAsk(host); await host.click('.end-go'); await g.waitForSelector('.end-pop'); await sleep(600);
  // 結果の「もう一回」の締め切り（20秒）が、お開きの小窓の下で切れても、小窓は残って待合室へ移る
  ok('11 お開きを見ている間に「もう一回」の時間が切れても、小窓は残り、下は待合室', (await lobbyUp(host, 26000)) && (await lobbyUp(g, 5000)) && (await pops(host)).join() === 'award-pop end-pop' && (await pops(g)).join() === 'award-pop end-pop', [await pops(host), await pops(g)]);
  await host.mouse.click(5, 5); await g.mouse.click(5, 5); await sleep(500);
  ok('11 外を押すと閉じて、部屋に残る', (await pops(host)).length === 0 && (await pops(g)).length === 0);
  await startGame(ctx);
  ok('11 お開きのあとも、続けて遊べる', await waitFor(g, () => !!document.querySelector('.ttt-cell'), null, 6000));
  await finish(ctx); await host.waitForSelector(DOCK); await leaveAsk(host); await host.click('.leave-pop button:has-text("先に出る")');
  ok('11 「先に出る」は今までどおり: 友だちに「部屋を作った人が出ました」、自分のホームにまとめの札', await waitFor(g, () => document.querySelector('.invite-pop:not(.closing)')?.innerText.includes('部屋を作った人が出ました'), null, 6000) && await waitFor(host, () => !!document.querySelector('.room-sum'), null, 4000), await flat(g, '.invite-pop:not(.closing)'));
  return {};
}
