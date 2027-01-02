// 2027-01-02 の直しを読み返して見つけた不具合（もう直したもの）が、戻っていないかの確かめ。
//   band-6 … ババ抜き・いろあわせの6人で、順番の帯が PC と横向きのスマホで1段のまま・言葉の有る無しと長さで高さが変わらない・盤も動かない・PC でババ抜きの手札が画面に収まる
//   band-5・band-7 … 大富豪の5人は1段、ババ抜き・いろあわせの7人は PC で1段・横向きのスマホで2段（どれも高さは変わらない）
//   said-2・said-3 … 幅390・375 の2人と3人（2人は幅320も）で、いちばん長い吹き出しの言葉も「…」で切れない・字は 8.8px（.55rem）より小さくならない
//   said-notch … 切り欠きのある iPhone を横にした6人で、「♦8と♠8を捨てた」の終わりが切れない
//   speed・speed-beg … スピードで「どちらも出せません」の見出しが出ている間と、出たあとで、盤の上の端が同じ（speed-beg は初心者マークつき）
//   again … 招待のリンクの「↻ もう一度」が、1つも届かなければ 10秒＋10秒で押し直せる・1つでも届いていれば30秒待つ（時計は代用品で、時間切れをここから起こす）
//   review-shio・review-kabe … 終わったあとの「ふりかえり」で、盤の上に空きが残らない・終わりの画面へ戻っても同じ
//   thin … 満ち潮の島・かべ置きレース・重さの手番で、相手の番の間、自分の番だけのボタンが同じ場所に薄く見えていて押せない・海戦ゲームの押し方の字は見えない
//   billi … ビリヤードで、ファウルのあと自分の番が来ても、台の上の端が動かない（幅320）
//   使い方: node tools/run-checks.mjs tools/probes/waku0102-k.mjs [名前 …]
//     ほかの版を測る: APP=<app のフォルダ> ／ 絵を残す: SHOTS=<名前に付ける字>
//   わざと壊す計画: node tools/break-each.mjs tools/break-plans/waku0102-k.json
// 作り: 部屋は1つの画面と CPU だけで開く（waku0102-d.mjs の openRoom）。吹き出しの言葉・配る札・CPU の打ち方は、ゲームの関数を差し替えて決める（どの札が配られても同じ場面になるように）。
import { kit, q, waitFor, grabState } from '../probe-kit.mjs';
import { openRoom, begin } from './waku0102-d.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
const WORDS = ['♠10と♥10を捨てた', '♠7と♥7を捨てた', 'ジョーカーを♠7に', 'ジョーカーと交換', 'パスしすぎて脱落', '7枚引いて休み', 'チャレンジ成功', '出さずに次へ', '♠10 ♥10 ♦10', '♠2 → 上がり', '1枚引いた', 'パス'];

// main.js の描き直しを外から呼べる部屋（読み込むファイルの最後に1行足す）
function hook(ctx) {
  const real = ctx.host.context().browser();
  return { ...ctx, host: { context: () => ({ browser: () => ({ newContext: async (o) => {
    const box = await real.newContext(o);
    await box.route(/\/js\/main\.js/, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()) + '\n;window.__wk = { render };\n' }); });
    return box;
  } }) }) } };
}
const snap = async (ctx, p, name) => { if (process.env.SHOTS) await ctx.shot(p, `k-${name}-${process.env.SHOTS}`); };
// 画面の大きさを変えて、描き直しまで済ませる
const resize = async (p, [w, h]) => {
  await p.setViewportSize({ width: w, height: h });
  await q(p, async () => { const f = () => new Promise((r) => requestAnimationFrame(r)); await f(); window.__wk?.render(); await f(); await f(); });
};
const spread = (L) => Math.round((Math.max(...L) - Math.min(...L)) * 10) / 10;

/* ---------- 順番の帯と吹き出し ---------- */
// 部屋を開いて、ほかの人が全員1回ずつ打ったあとの自分の番で止める
async function bandRoom(ctx, id, seats, size) {
  const p = await openRoom(hook(ctx), { id, seats, size });
  await grabState(p, id);
  await q(p, (W) => { window.__G.said = (a, b, m) => (window.__word === undefined ? W[m.p % W.length] : window.__word); }, WORDS);
  await begin(p, id, { fast: 40, auto: false });
  const got = await waitFor(p, (seats) => {
    const s = window.__s, o = window.__o, G = window.__G;
    if (!s || !o?.canMove) return false;
    if (document.querySelectorAll('.turn-said').length === seats - 1) return true;
    const m = G.cpu(s, o.me, { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) }, 0, false);
    if (m) o.onMove(m);
    return false;
  }, seats, 30000);
  ctx.ok(`前提: ${id} の${seats}人で、ほかの全員の言葉が出ている自分の番になる`, got);
  return p;
}
// いまの帯（word: undefined = 席ごとに違う言葉、null = 言葉なし、文字 = 全員その言葉）
const bandAt = (p, word) => q(p, (word) => {
  window.__word = word === 'それぞれ' ? undefined : word;
  window.__wk.render();
  const b = document.querySelector('#status > .turn-band'), top = (e) => { let y = 0; for (; e; e = e.offsetParent) y += e.offsetTop; return y; };
  const low = Math.max(...[...document.querySelectorAll('#board .fan-hand, #board .pcard, #board .ccard')].map((e) => e.getBoundingClientRect()).filter((r) => r.height).map((r) => r.bottom + scrollY));
  return {
    高さ: b.offsetHeight, 段: new Set([...b.querySelectorAll('.turn-card')].map((e) => e.offsetTop)).size, 人: b.querySelectorAll('.turn-card').length, 盤: top(document.querySelector('#board')), 札の下: Math.round(low), 横: document.documentElement.scrollWidth - innerWidth,
    言葉: [...b.querySelectorAll('.turn-said')].map((e) => ({ 字: e.textContent, 切れた: e.scrollWidth > e.clientWidth ? `${e.clientWidth}/${e.scrollWidth}` : '', px: Math.round(parseFloat(getComputedStyle(e).fontSize) * 10) / 10 })),
  };
}, word);
async function rows(ctx, id, seats, sizes, lines, handIn) {
  const { ok } = ctx, p = await bandRoom(ctx, id, seats, sizes[0]), name = { babanuki: 'ババ抜き', colors: 'いろあわせ', daifugo: '大富豪' }[id] + `${seats}人`;
  try {
    const rec = (await q(p, () => window.__rec)).filter((e) => !e.res);
    ok(`1 ${name}: 始まってから自分の番まで、だれかが打っても帯の高さが変わらない`, new Set(rec.map((e) => e.band)).size === 1 && new Set(rec.map((e) => e.said)).size > 1, [...new Set(rec.map((e) => `帯${e.band}/言葉${e.said}`))]);
    for (const size of sizes) {
      await resize(p, size);
      const L = [];
      for (const w of [null, 'パス', WORDS[0], 'それぞれ']) L.push([w, await bandAt(p, w)]);
      const v = L.map(([w, x]) => `${w ?? '言葉なし'}: ${x.段}段 高さ${x.高さ} 盤${x.盤} 札の下${x.札の下}`), want = typeof lines === 'function' ? lines(size) : lines, at = `${name}（${size.join('x')}）`;
      console.log(`      ${at} ${v.join(' ｜ ')}`);
      ok(`1 ${at}: 順番の帯が${want}段`, L.every(([, x]) => x.段 === want && x.人 === seats && x.横 <= 0), v);
      ok(`1 ${at}: 言葉の有る無し・長さで、帯の高さも盤の上の端も変わらない`, spread(L.map(([, x]) => x.高さ)) === 0 && spread(L.map(([, x]) => x.盤)) === 0, v);
      if (handIn?.includes(size[0])) ok(`1 ${at}: 手札の下の端が、画面に収まる`, L.every(([, x]) => x.札の下 <= size[1]), v);
      await snap(ctx, p, `${id}${seats}-${size[0]}`);
    }
  } finally { await p.context().close(); }
}
const LAND = [[1280, 720], [844, 390], [667, 375]];
const band6 = (ctx) => Promise.all([rows(ctx, 'babanuki', 6, LAND, 1, [1280]), rows(ctx, 'colors', 6, LAND, 1)]);
const band5 = (ctx) => rows(ctx, 'daifugo', 5, [[667, 375], [1280, 720]], 1);
const band7 = (ctx) => Promise.all([rows(ctx, 'babanuki', 7, LAND, ([, h]) => (h >= 500 ? 1 : 2)), rows(ctx, 'colors', 7, LAND, ([, h]) => (h >= 500 ? 1 : 2), [1280])]);
async function saidNotch(ctx) {
  const { ok } = ctx, p = await bandRoom(ctx, 'babanuki', 6, [852, 393]), cdp = await p.context().newCDPSession(p);
  try {
    for (const [w, h, side] of [[852, 393, 59], [874, 402, 62], [844, 390, 47]]) {
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: side, right: side, bottom: 21 } });
      await resize(p, [w, h]);
      const all = [];
      for (const x of ['♦8と♠8を捨てた', '♣3と♥3を捨てた', 'ジョーカーと交換']) all.push(...(await bandAt(p, x)).言葉);
      console.log(`      ${w}x${h}・切り欠き${side}: いちばん小さい字 ${Math.min(...all.map((x) => x.px))}px`);
      ok(`2 6人・${w}x${h}・切り欠き${side}: よく出る言葉の終わりが「…」で切れない`, all.length === 15 && all.every((x) => !x.切れた), all.filter((x) => x.切れた));
      await snap(ctx, p, `notch-${w}`);
    }
  } finally { await p.context().close(); }
}

async function saidCut(ctx, seats) {
  const { ok } = ctx, p = await bandRoom(ctx, 'babanuki', seats, [390, 844]);
  try {
    for (const size of [[390, 844], [375, 667], ...(seats === 2 ? [[320, 568]] : [])]) { // 2人は札を1段に2枚分の広さで出すので、幅320でも入る
      await resize(p, size);
      const all = [], hs = [];
      for (const w of [null, ...WORDS]) { const v = await bandAt(p, w); hs.push(v.高さ); all.push(...v.言葉); }
      const px = Math.min(...all.map((x) => x.px)), at = `${seats}人・幅${size[0]}`;
      console.log(`      ${at}: 言葉 ${all.length / (seats - 1)}種・いちばん小さい字 ${px}px・帯の高さ ${[...new Set(hs)].join('/')}`);
      ok(`2 ${at}: いちばん長い言葉も「…」で切れない`, all.length === WORDS.length * (seats - 1) && all.every((x) => !x.切れた), all.filter((x) => x.切れた));
      ok(`2 ${at}: 吹き出しの字は 8.8px より小さくならない`, px >= 8.8, all.filter((x) => x.px < 8.8));
      ok(`2 ${at}: どの言葉でも、帯の高さは同じ`, new Set(hs).size === 1, hs);
      await bandAt(p, WORDS[0]);
      await snap(ctx, p, `said${seats}-${size[0]}`);
    }
  } finally { await p.context().close(); }
}

/* ---------- スピードの見出し ---------- */
async function speed(ctx, beginner) {
  const { ok } = ctx, p = await openRoom(hook(ctx), { id: 'speed', seats: 2, size: [390, 844], beginner }), who = beginner ? '初心者マークつき' : 'マークなし';
  try {
    await grabState(p, 'speed');
    // 配ったときから2人とも出せず、めくると2人とも出せるようになる札を選んで配る。CPU は動かない
    await q(p, () => {
      const G = window.__G, init = G.init.bind(G), stuck = (s) => /出せません/.test(G.phaseText(s, 0));
      const both = (s) => [0, 1].every((x) => G.cpu(s, x)?.t === 'play');
      let seed = 0;
      for (let i = 1; i < 20000 && !seed; i++) { const s = init(2, i, {}); if (stuck(s)) { const n = G.apply(s, { p: 0, t: 'flip', f: s.flips }); if (n && both(n)) seed = i; } }
      window.__seed = seed;
      G.init = (n, _, o) => init(n, seed, o);
      G.cpuDelay = () => 3600000;
    });
    await begin(p, 'speed', { fast: 0, auto: false });
    const look = async (when) => {
      const out = [];
      for (const size of [[390, 844], [375, 667], [320, 568]]) {
        await resize(p, size);
        out.push(await q(p, () => { let y = 0; for (let e = document.querySelector('#board'); e; e = e.offsetParent) y += e.offsetTop; const m = document.querySelector('.status-main'), h = document.querySelector('.beg-hint'); return { 幅: innerWidth, 盤: y, 見出し: m.textContent, 見出しの高さ: m.offsetHeight, 光の行: !h ? 'なし' : h.classList.contains('idle') ? '見えない' : '見える', はみ出し: document.documentElement.scrollWidth - innerWidth }; }));
        await snap(ctx, p, `speed-${beginner ? 'beg-' : ''}${when}-${size[0]}`);
      }
      return out;
    };
    const a = await look('stuck');
    ok(`3 前提（${who}）: 「どちらも出せません」の見出しが出ている`, a.every((x) => /どちらも出せません/.test(x.見出し)) && (a[0].光の行 !== 'なし') === beginner, a);
    await p.click('#board button:has-text("スピード！")');
    ok(`3 前提（${who}）: 押すと、出せるようになる`, await waitFor(p, () => /早い者勝ち/.test(document.querySelector('.status-main')?.textContent), null, 8000));
    const b = await look('play');
    for (const [i, x] of a.entries()) {
      console.log(`      ${who} 幅${x.幅}: 出せないとき 盤${x.盤}・見出し${x.見出しの高さ} → 出せるとき 盤${b[i].盤}・見出し${b[i].見出しの高さ}（光の行 ${x.光の行} → ${b[i].光の行}）`);
      ok(`3 ${who}・幅${x.幅}: 「どちらも出せません」が出ても、盤の上の端が動かない`, Math.abs(x.盤 - b[i].盤) <= 1 && x.はみ出し <= 0, [x, b[i]]);
    }
  } finally { await p.context().close(); }
}

/* ---------- 招待のリンクの「↻ もう一度」 ---------- */
async function again(ctx) {
  const { host, base, ok } = ctx;
  const one = async (what, pass, wants) => {
    const box = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
    try {
      // 「もう一度」を押してから頼まれた 10秒・30秒の時間切れは、本物の時計で待たずに、ここから起こす
      await box.addInitScript(() => {
        const set = window.setTimeout, clear = window.clearTimeout, T = window.__T = { on: false, list: [] };
        window.setTimeout = (f, ms, ...a) => (T.on && (ms === 10000 || ms === 30000) ? 9000000 + T.list.push({ ms, go: () => f(...a), live: true }) - 1 : set.call(window, f, ms, ...a));
        window.clearTimeout = (n) => { if (n >= 9000000 && T.list[n - 9000000]) T.list[n - 9000000].live = false; else clear.call(window, n); };
      });
      let hang = false, pages = 0;
      await box.route('**/*', async (r) => {
        const u = r.request().url();
        if (/\/js\/main\.js/.test(u)) { if (!hang) await r.abort().catch(() => {}); return; }
        if (!hang || pass(u)) { await r.continue().catch(() => {}); return; }
        if (!/\.(js|css|png|woff|webp|webmanifest)/.test(u)) pages += 1; // 返事をしないまま置いておく
      });
      const p = await box.newPage();
      p.setDefaultTimeout(15000);
      await p.goto(`${base}?room=ABCDE`);
      await p.waitForSelector('.early-bar button');
      let loads = 0;
      p.on('framenavigated', () => { loads += 1; });
      hang = true;
      await q(p, () => { window.__T.on = true; document.querySelector('.early-bar button').click(); });
      const live = () => q(p, () => window.__T.list.filter((x) => x.live).map((x) => x.ms).join());
      const fire = () => q(p, () => { const x = window.__T.list.find((x) => x.live); x.live = false; x.go(); });
      const seen = [];
      for (const [i, want] of wants.entries()) {
        const got = await waitFor(p, (w) => window.__T.list.filter((x) => x.live).map((x) => x.ms).join() === w, String(want), 8000), now = await live(), btn = await p.locator('.early-bar button').count();
        seen.push(now);
        if (!ok(`4 ${what}: ${i ? '画面の本体が取れるかは' : 'ファイルの取り直しは'}、${want / 1000}秒待つ（その間、ボタンは出ない）`, got && !btn && pages === i, { 待ち: now, ボタン: btn, 本体を取りに行った回数: pages })) return seen;
        await fire();
        if (!i) await waitFor(p, () => window.__T.list.some((x) => x.live), null, 5000);
      }
      const back = await waitFor(p, () => document.querySelector('.early-bar button')?.textContent.includes('もう一度'), null, 5000);
      console.log(`      ${what}: ${seen.map((x) => x / 1000 + '秒').join(' ＋ ')} で「↻ もう一度」に戻る`);
      ok(`4 ${what}: 時間がたつと、読み込み直さずに「↻ もう一度」が押せるようになる`, back && loads === 0 && (await live()) === '', { back, loads, 残り: await live() });
      return seen;
    } finally { await box.close(); }
  };
  return Promise.all([one('1つも届かないとき', () => false, [10000, 10000]), one('1つは届いたとき', (u) => /style\.css/.test(u), [30000, 10000])]);
}

/* ---------- ふりかえりの盤の上の空き ---------- */
// 空き = 上の知らせの下の端から、盤のマスの上の端まで（横向きでは盤が知らせの隣に来るので、盤の入れ物の上の端から）
async function review(ctx, id, sel) {
  const { ok, sleep } = ctx, name = { shio: '満ち潮の島', kabe: 'かべ置きレース' }[id], p = await openRoom(hook(ctx), { id, seats: 2, rules: ['players=2'] });
  const sizes = [[390, 844], [375, 667], [812, 375]];
  const look = async () => {
    const out = {};
    for (const size of sizes) {
      await resize(p, size);
      out[size.join('x')] = await q(p, (sel) => { const b = document.querySelector(`#board ${sel}`).getBoundingClientRect(), s = document.querySelector('#status').getBoundingClientRect(), r = document.querySelector('.review-bar')?.getBoundingClientRect(); return { 空き: Math.round(b.top - (innerWidth > innerHeight ? document.querySelector('#board').getBoundingClientRect().top : s.bottom)), 見えない段: document.querySelectorAll('#board .keep-room').length, 送るボタン: r ? Math.round(r.bottom + scrollY) : null }; }, sel);
    }
    return out;
  };
  try {
    await begin(p, id, { fast: 60 });
    let n = 0;
    const end = Date.now() + 20000;
    while (n < 6 && Date.now() < end) { const was = await q(p, () => JSON.stringify(window.__s)); if (await waitFor(p, (was) => JSON.stringify(window.__s) !== was, was, 4000)) n += 1; }
    await q(p, () => { window.__hold = true; });
    const mine = await waitFor(p, () => window.__o.canMove && !window.__G.result(window.__s), null, 15000);
    const held = await q(p, () => document.querySelectorAll('#board .keep-room').length);
    const now = mine ? '' : await q(p, () => [document.querySelector('#status').innerText, document.querySelector('#room-bar').innerText, document.visibilityState, window.__G.turn(window.__s), window.__o.canMove].join(' ｜ ').replace(/\s+/g, ' ')); // 番が来ないときの手がかり（通信が切れていると打てない）
    await q(p, () => window.__o.onMove({ give: true }));
    ok(`5 前提（${name}）: 何手か打って参りましたで終わり、「ふりかえり」が出る`, mine && n >= 6 && (await waitFor(p, () => [...document.querySelectorAll('#controls button')].some((b) => b.textContent.includes('ふりかえり')), null, 15000)), [n, mine, held, now]);
    await sleep(600); // 終わりの画面の出る動き
    const a = await look();
    await p.click('#controls button:has-text("ふりかえり")');
    await p.waitForSelector('.review-bar');
    const L = [['始めの局面', await look()]];
    for (const k of [1, 2]) { await p.click('.review-bar button[aria-label="1手進む"]'); await waitFor(p, (k) => document.querySelector('#status').textContent.includes(`${k}手目 /`), k, 5000); L.push([`${k}手目`, await look()]); }
    await snap(ctx, p, `review-${id}`);
    await p.click('.review-bar button[aria-label="終わりの局面へ"]');
    await waitFor(p, () => !document.querySelector('.review-bar'), null, 5000);
    const z = await look();
    for (const size of sizes.map((x) => x.join('x'))) {
      const v = { 終わり: a[size], ...Object.fromEntries(L.map(([k, x]) => [k, x[size]])), 戻る: z[size] };
      console.log(`      ${name} ${size}: 空き ${Object.entries(v).map(([k, x]) => `${k}${x.空き}`).join(' → ')}（送るボタンの下の端 ${v.始めの局面.送るボタン}）`);
      ok(`5 ${name}（${size}）: ふりかえりの盤の上に、終わりの画面より大きい空きが無い`, L.every(([, x]) => x[size].空き <= a[size].空き + 2 && x[size].見えない段 === 0), v);
      ok(`5 ${name}（${size}）: 終わりの画面へ戻っても、盤の上の空きは元のまま`, Math.abs(z[size].空き - a[size].空き) <= 1, v);
    }
  } finally { await p.context().close(); }
}

/* ---------- 相手の番の薄いボタン（2027-01-02 本人の選択） ---------- */
// CPU を止めて相手の番のままにし、自分の番だけのボタンの段が、同じ場所に薄く見えていて、マウスでもキーボードでも押せないことを見る
const THIN = { shio: ['満ち潮の島', '.sio-bar', 2, ['ebb=true']], kabe: ['かべ置きレース', '.kw-bar', 2, ['gate=true']], omosa: ['重さの手番', '.om-wait', 2, ['wait=true']], kaisen: ['海戦ゲーム', '#board .cc-log br + span', 3, ['players=3']] };
async function thin(ctx) {
  const { ok, sleep } = ctx;
  await Promise.all(Object.entries(THIN).map(async ([id, [name, sel, seats, rules]]) => {
    const p = await openRoom(ctx, { id, seats, rules });
    const look = () => q(p, (sel) => {
      const row = document.querySelector(sel);
      if (!row) return null;
      const r = row.getBoundingClientRect(), st = getComputedStyle(row), b = row.matches('button') ? [row] : [...row.querySelectorAll('button')];
      return { 上と高さ: [Math.round(r.top + scrollY), Math.round(r.height)], 薄さ: Number(st.opacity), 見える: st.visibility === 'visible', 選んだ物: b.map((x) => x.className + x.getAttribute('aria-pressed')).join('｜'), 場所: b.map((x) => { const z = x.getBoundingClientRect(); return [z.left + z.width / 2, z.top + z.height / 2]; }), 選べる: b.filter((x) => { x.focus(); const on = document.activeElement === x; x.blur(); return on; }).length, 局面: JSON.stringify(window.__s) };
    }, sel);
    try {
      await begin(p, id, { fast: 60, auto: false });
      const put = (stop) => q(p, (stop) => { const s = window.__s, o = window.__o, G = window.__G; if (!o?.canMove) return; if (stop) G.cpuDelay = () => 1e8; o.onMove(G.cpu(s, o.me, { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}), cpu: 'weak' })); }, stop);
      const end = Date.now() + 20000, mineNow = () => q(p, (sel) => !!window.__o?.canMove && !!document.querySelector(sel), sel);
      while (!(await mineNow()) && Date.now() < end) { await put(false); await sleep(150); } // 海戦ゲームは、船を置き終わるまで進める
      ok(`6 前提（${name}）: 自分の番が来る`, await mineNow());
      await sleep(900);
      const mine = await look();
      for (let i = 0; i < 12 && await q(p, () => window.__o.canMove); i++) { await put(true); await sleep(250); } // 続けて動ける遊び（重さの手番）では、相手の番になるまで打つ
      ok(`6 前提（${name}）: 相手の番で止まる`, await q(p, () => !window.__o.canMove && !window.__G.result(window.__s)));
      await sleep(900); // 手の動きが終わるまで
      const a = await look();
      ok(`6 ${name}: 相手の番も、段の場所と高さが自分の番と同じ`, !!mine && !!a && mine.上と高さ.every((v, i) => Math.abs(v - a.上と高さ[i]) <= 1), [mine?.上と高さ, a?.上と高さ]);
      if (id === 'kaisen') { ok(`6 ${name}: 押し方の字は、自分の番だけ見える`, mine?.見える && a && !a.見える, [mine, a]); return; }
      ok(`6 ${name}: 自分の番だけのボタンが、相手の番は薄く見える`, mine.薄さ === 1 && a.見える && a.薄さ === 0.35 && a.場所.length === mine.場所.length, [mine, a]);
      for (const [x, y] of a.場所) await p.mouse.click(x, y);
      await sleep(200);
      const b = await look();
      ok(`6 ${name}: 薄いボタンを押しても、選んだ物も局面も変わらない`, b.選んだ物 === a.選んだ物 && b.局面 === a.局面, [a.選んだ物, b.選んだ物]);
      ok(`6 ${name}: 薄いボタンは、キーボードでも選べない（自分の番は選べる）`, a.選べる === 0 && mine.選べる > 0, [mine.選べる, a.選べる]);
    } finally { await p.context().close(); }
  }));
}

/* ---------- ビリヤードのファウルのあと ---------- */
async function billi(ctx) {
  const { ok } = ctx, p = await openRoom(ctx, { id: 'billiards', seats: 2, size: [320, 568] });
  try {
    await grabState(p, 'billiards');
    // だれが打っても、手玉が少し動くだけでどの玉にも当たらない
    await q(p, () => {
      window.__miss = (s, me) => { const cue = s.balls.find(([id]) => id === 0), b = s.balls.map((x) => x.slice()); b.find(([id]) => id === 0)[2] += 300; return { t: 'shot', p: me, n: s.shots, cx: cue[1], cy: cue[2], vx: 0, vy: 300, b, pot: [], first: null, d: 300 }; };
      window.__G.cpu = (s, me) => (s.winner === null && s.turn === me ? window.__miss(s, me) : null);
      const L = window.__tab = [];
      const f = () => {
        requestAnimationFrame(f);
        const c = document.querySelector('#board canvas'), i = document.querySelector('#board .bl-info');
        if (!c || !i || !window.__o) return;
        let y = 0;
        for (let e = c; e; e = e.offsetParent) y += e.offsetTop;
        const v = [window.__o.canMove ? '自分' : '相手', y, i.offsetHeight, i.textContent, window.__s.shots];
        if (JSON.stringify(v) !== JSON.stringify(L.at(-1))) L.push(v);
      };
      requestAnimationFrame(f);
    });
    await begin(p, 'billiards', { fast: 1000, auto: false });
    const ready = (n) => waitFor(p, (n) => { const v = window.__tab.at(-1); return v?.[0] === '自分' && v[4] >= n && /手玉を好きな所に置ける/.test(v[3]); }, n, 15000); // 一言が出たのを書き留めてから次を打つ
    let turns = 0;
    for (let n = 0; turns < 3; turns++) { // 自分の番 → 打つ → 相手が打つ → 自分の番
      if (!(await ready(n))) break;
      await q(p, () => { window.__o.onMove(window.__miss(window.__s, window.__o.me)); });
      n = (await q(p, () => window.__s.shots)) + 1;
    }
    const L = await q(p, () => window.__tab), has = (w, re) => L.some((x) => x[0] === w && re.test(x[3]));
    await snap(ctx, p, 'billi');
    console.log(`      ${[...new Set(L.map((x) => `${x[0]}: 台${x[1]}・一言${x[2]}px「${x[3]}」`))].join(' ｜ ')}`);
    ok('6 前提: ファウルのあとの相手の番（わけが出る）と、自分の番（手玉を置ける）の両方が出た', turns === 3 && has('相手', /どの玉にも当たらなかった/) && has('自分', /手玉を好きな所に置ける/), L);
    ok('6 ビリヤード（幅320）: ファウルのあと自分の番が来ても、台の上の端が動かない', spread(L.map((x) => x[1])) <= 1, L);
    ok('6 ビリヤード（幅320）: 手玉を置くときは、ファウルだったことも分かる', L.some((x) => x[0] === '自分' && /ファウル.*手玉を好きな所に置ける/.test(x[3])), L);
  } finally { await p.context().close(); }
}

const T = {
  'band-6': band6, 'band-5': band5, 'band-7': band7, 'said-notch': saidNotch, 'said-2': (ctx) => saidCut(ctx, 2), 'said-3': (ctx) => saidCut(ctx, 3),
  speed: (ctx) => speed(ctx, false), 'speed-beg': (ctx) => speed(ctx, true), again,
  'review-shio': (ctx) => review(ctx, 'shio', '.sio-grid'), 'review-kabe': (ctx) => review(ctx, 'kabe', '.kw-frame'), thin, billi,
};
export const checks = Object.fromEntries(Object.keys(T).map((n) => [n, { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 120 }]));
export default kit(T);
