// UI・UX の42回目（2026-12-29。対戦の外）の確かめ: 先に出す名前の小窓・LINE の目印・待つ画面・古い画面の知らせ・遊びを決めずに開く部屋・投票した遊びの抽選・成績表の続き・メダルの棚。
//   node tools/run-checks.mjs tools/probes/uiux42.mjs [early enter bad mix calm wait typed old gap und vote again medal]   （どれも1分ほど）
//   bad・mix・calm・gap は、2027-01-01 の見直しの直し（読み込めない・動き出さないときの「↻ もう一度」、控えに残った古いファイル、見た目があとから届いたとき、同じ公開の2〜3秒のずれと電波の無いとき）。
// 壊す確認: node "<共通の道具>/break-check.js" tools/break-plans/uiux42.json --parallel 4（壊し方ごとに env の CHECK_ONLY で組を選んである。5分ほど）。見直しの直しの分は tools/break-plans/review1231-early-two.json（--parallel 3 で3分半ほど）
import crypto from 'node:crypto';
import http from 'node:http';
import { kit, q, waitFor } from '../probe-kit.mjs';

const ONE = ['--guests', '0', ...(process.env.APP ? ['--app', process.env.APP] : [])]; // APP=<app/ の写し> で写しを見せる（流している間に本体を直せるように）
export const checks = {
  early: { game: 'nim', args: ONE, max: 150 },
  enter: { game: 'nim', args: ONE, max: 150 },
  bad: { game: 'nim', args: ONE, max: 150 },
  mix: { game: 'nim', args: ONE, max: 150 },
  calm: { game: 'nim', args: ONE, max: 150 },
  wait: { game: 'nim', args: ONE, max: 150 },
  typed: { game: 'nim', args: ONE, max: 150 },
  old: { game: 'tictactoe', args: ONE, max: 150 },
  gap: { game: 'nim', args: ONE, max: 150 },
  und: { game: 'nim', args: ONE, max: 150 },
  vote: { game: 'nim', args: ONE, max: 150 },
  again: { game: 'tictactoe', args: ONE, max: 150 },
  medal: { game: 'tictactoe', args: ONE, max: 150 },
};
export default kit({ early, enter, bad, mix, calm, wait, typed, old, gap, und, vote, again, medal });

// 別の端末のふり（保存が別々のページ）。store = はじめから入れておく保存の中身
async function newPhone({ host, errs }, who, store = {}, size = { width: 390, height: 844 }) {
  const c = await host.context().browser().newContext({ viewport: size, deviceScaleFactor: 2, locale: 'ja-JP' });
  const p = await c.newPage();
  p.setDefaultTimeout(10000);
  p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  await p.addInitScript((s) => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, store);
  return p;
}
// 部品の1つ（near.js）を、open() を呼ぶまで届かなくする
async function gate(p, file = '**/js/near.js') {
  let open;
  const go = new Promise((r) => { open = r; });
  await p.route(file, async (r) => { await go; await r.continue().catch(() => {}); });
  return open;
}
const flat = (p, sel) => q(p, (s) => document.querySelector(s)?.innerText.replace(/\s+/g, ' ').trim() ?? null, sel);
const LOOK = () => { // 小窓の見た目（場所と、色・字の大きさ）
  const box = document.querySelector('.name-ask');
  const at = (s) => { const e = box.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return [r.left, r.top, r.width, r.height].map((x) => Math.round(x * 10) / 10).concat([c.color, c.backgroundColor, c.fontSize, c.fontWeight, c.borderTopColor, c.borderRadius]); };
  const b = box.getBoundingClientRect();
  return { box: [b.left, b.top, b.width, b.height].map((x) => Math.round(x * 10) / 10).concat([getComputedStyle(box).backgroundColor]), title: at('.invite-title'), peek: at('.room-peek')?.slice(0, 6), input: at('#ask-name'), mark: at('.mark-btn:nth-child(3)'), on: at('.mark-btn.on'), note: at('.invite-note'), ok: at('.btn.primary'), no: at('.btn.secondary'), back: getComputedStyle(document.body).backgroundColor };
};

// 1 先に出す名前の小窓: 見た目が替わらない・打ちかけの欄がそのまま残る
async function early(ctx) {
  const { base, code, ok, sleep, shot } = ctx;
  for (const [skin, big] of [['', false], ['yoru', false], ['', true]]) {
    const name = skin || (big ? '大きい字' : 'いつもの色');
    const p = await newPhone(ctx, name, { ...(skin ? { 'bg-skin': skin } : {}), ...(big ? { 'bg-view': '{"big":true}' } : {}), 'bg-mark': '🐰' });
    const open = await gate(p);
    await p.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
    await p.waitForSelector('#ask-name', { state: 'visible' });
    await sleep(700);
    const b = await q(p, () => { window.__in = document.querySelector('#ask-name'); return { early: document.documentElement.classList.contains('early'), main: getComputedStyle(document.querySelector('main')).visibility, dis: document.querySelector('.name-ask .btn.primary').disabled, w: parseFloat(document.querySelector('.early-bar').style.getPropertyValue('--w')), focus: document.activeElement === window.__in, marks: document.querySelectorAll('.mark-btn').length, css: document.querySelector('link[href="css/style.css"]').media }; });
    ok(`1 ${name}: 残りを待たずに名前の小窓が出て、後ろは隠れている`, b.early && b.main === 'hidden' && b.marks === 20 && b.css === 'all', b);
    ok(`1 ${name}: 名前が空の間は「入る」を押せない・進み具合の帯が伸びる`, b.dis && await waitFor(p, () => { const w = parseFloat(document.querySelector('.early-bar').style.getPropertyValue('--w')); return w > 50 && w < 98; }, null, 8000), b);
    if (!big) await shot(p, `early-${skin || 'std'}-a`);
    await p.keyboard.type('みか');
    ok(`1 ${name}: 打つと「入る」を押せる（欄にはじめから入っている）`, b.focus && await q(p, () => !document.querySelector('.name-ask .btn.primary').disabled && window.__in.value === 'みか'));
    await sleep(250);
    const a = await q(p, LOOK);
    open();
    ok(`1 ${name}: 用意ができたら後ろの画面が出る`, await waitFor(p, () => !document.documentElement.classList.contains('early') && getComputedStyle(document.querySelector('main')).visibility === 'visible', null, 8000));
    const c = await q(p, () => ({ same: window.__in === document.querySelector('#ask-name'), v: window.__in.value, focus: document.activeElement === window.__in, pops: document.querySelectorAll('.invite-pop').length, grip: !!document.querySelector('.name-ask .pop-grip'), bar: !!document.querySelector('.early-bar'), back: history.state?.bgGuard === true }));
    ok(`1 ${name}: 打ちかけの欄は同じ物のまま（字も、入っていることも）・小窓は1つ`, c.same && c.v === 'みか' && c.focus && c.pops === 1 && !c.bar, c);
    ok(`1 ${name}: つまみと「戻る」の受け皿も付く`, c.grip && c.back, c);
    await waitFor(p, () => /の部屋/.test(document.querySelector('.room-peek')?.textContent ?? ''), null, 8000);
    await sleep(500);
    const d = await q(p, LOOK);
    ok(`1 ${name}: 引き継いだあとも、小窓の場所と見た目が替わらない`, JSON.stringify(a) === JSON.stringify(d), [a, d]);
    if (!big) await shot(p, `early-${skin || 'std'}-b`);
    if (skin) { await p.context().close(); continue; }
    if (big) { await p.context().close(); continue; }
    await p.keyboard.press('Enter');
    ok('1 引き継いだあとの「入る」で部屋に入る', await waitFor(ctx.host, () => document.querySelector('#board')?.textContent.includes('みか'), null, 8000));
    // 読み込み直しでは、名前を聞かずに戻る（先に出す小窓も出ない）
    const open2 = await gate(p, '**/js/robo.js');
    await p.reload({ waitUntil: 'commit' });
    await sleep(800);
    ok('1 部屋の人が読み込み直したときは、先に出さない', await q(p, () => !document.querySelector('.invite-pop') && !document.documentElement.classList.contains('early')));
    open2();
    ok('1 そのまま部屋に戻る', await waitFor(p, () => !document.querySelector('#screen-play').hidden && /みか/.test(document.querySelector('#board').textContent), null, 8000));
    await p.context().close();
  }
}

// 1 用意ができる前に押す・やめる・使えない名前／2 LINE の目印
async function enter(ctx) {
  const { host, base, code, ok, sleep, shot } = ctx;
  const start = async (who, store = {}, file = undefined) => {
    const p = await newPhone(ctx, who, store);
    const open = await gate(p, file);
    await p.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
    await p.waitForSelector('#ask-name', { state: 'visible' });
    return [p, open];
  };
  // 早く押す
  const [p1, open1] = await start('早い');
  await p1.fill('#ask-name', 'はや');
  await p1.click('.mark-btn:nth-child(5)');
  await p1.click('.name-ask .btn.primary');
  await sleep(300);
  const a = await q(p1, () => ({ bar: document.querySelector('.early-bar').textContent, dis: document.querySelector('.name-ask .btn.primary').disabled, saved: localStorage.getItem('bg-name'), mark: localStorage.getItem('bg-mark') }));
  ok('1 用意の前に「入る」を押すと、このまま入ると出る', a.bar === '準備ができたら、このまま入ります' && a.dis && a.saved === null && a.mark === '🐻', a);
  await shot(p1, 'enter-go');
  await p1.fill('#ask-name', 'はやい');
  ok('1 押したあとに名前を直すと、押す前に戻る', await q(p1, () => document.querySelector('.early-bar').textContent === '準備しています…' && !document.querySelector('.name-ask .btn.primary').disabled));
  await p1.press('#ask-name', 'Enter');
  open1();
  ok('1 用意ができたら、もう押さなくても部屋に入る（名前とマークも）', await waitFor(host, () => /🐻 はやい/.test(document.querySelector('#board')?.textContent ?? ''), null, 8000), await flat(host, '#board'));
  ok('1 入った画面に小窓が残らない', await waitFor(p1, () => !document.querySelector('.invite-pop') && !document.querySelector('#screen-play').hidden && !document.documentElement.classList.contains('early'), null, 3000));
  await p1.context().close();
  // やめる
  const [p2, open2] = await start('やめる人');
  await p2.fill('#ask-name', 'やめ');
  await p2.click('.name-ask .btn.secondary');
  const b = await q(p2, () => ({ url: location.search, text: document.querySelector('.early-pop')?.innerText.trim(), input: !!document.querySelector('#ask-name') }));
  ok('1 用意の前に「やめる」を押すと、名前の欄が消えて準備だけが残る', b.url === '' && b.text === '準備しています…' && !b.input, b);
  open2();
  ok('1 用意ができたらホームが出る', await waitFor(p2, () => !document.querySelector('.invite-pop') && !document.querySelector('#screen-home').hidden && getComputedStyle(document.querySelector('main')).visibility === 'visible' && !location.search, null, 8000));
  await p2.context().close();
  // 使えない名前
  const [p3, open3] = await start('使えない名前');
  await p3.fill('#ask-name', 'しね');
  await p3.press('#ask-name', 'Enter');
  open3();
  ok('1 使えない名前で早く押したら、入らずに小窓に一言が出る', await waitFor(p3, () => !!document.querySelector('.name-ask .field-note') && !document.querySelector('.early-bar') && document.querySelector('#screen-play').hidden, null, 8000));
  await p3.fill('#ask-name', 'なおした');
  await p3.press('#ask-name', 'Enter');
  ok('1 直せばそのまま入れる', await waitFor(p3, () => !document.querySelector('#screen-play').hidden, null, 5000));
  await p3.context().close();
  // ふつうに開いたとき
  const p5 = await newPhone(ctx, 'ふつう', { 'bg-skin': 'sakura' });
  const open5 = await gate(p5);
  await p5.goto(base, { waitUntil: 'commit' });
  await p5.waitForSelector('h1', { state: 'visible' });
  const n = await q(p5, () => ({ pop: !!document.querySelector('.invite-pop'), early: document.documentElement.classList.contains('early'), skin: document.documentElement.dataset.skin, media: document.querySelector('link[href="css/style.css"]').media, bg: getComputedStyle(document.body).backgroundColor }));
  ok('1 ふつうに開いたときは今までどおり（小窓も出ず、色の組も先に当たる）', !n.pop && !n.early && n.skin === 'sakura' && n.media === '' && n.bg === 'rgb(251, 240, 243)', n);
  open5();
  await p5.context().close();
  // 2 LINE の目印
  await q(host, () => { navigator.share = undefined; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__copied = t; } } }); });
  await q(host, () => [...document.querySelectorAll('button')].find((x) => x.textContent === '招待する' && x.offsetParent).click());
  await host.click('.pop-foot button:has-text("リンクを送る")');
  const text = await q(host, () => window.__copied);
  const href = text.split('\n').at(-1);
  ok('2 招待のリンクに、LINE への目印が付く', new RegExp(`\\?room=${code}&openExternalBrowser=1$`).test(href), text);
  await host.keyboard.press('Escape');
  const p6 = await newPhone(ctx, 'LINE から');
  await p6.goto(href);
  await p6.fill('#ask-name', 'らいん');
  await p6.press('#ask-name', 'Enter');
  ok('2 目印の付いたリンクで部屋に入れる', await waitFor(host, () => document.querySelector('#board')?.textContent.includes('らいん'), null, 8000));
  ok('2 入ったら住所から目印が外れる', await q(p6, () => location.search) === `?room=${code}`, await q(p6, () => location.search));
  await p6.context().close();
}

// 1 読み込めない・届いたのに動き出さない（どちらも「↻ もう一度」）・遅いだけ（何も言わずに待つ）
const NEAR = '**/js/near.js', CSS = '**/css/style.css';
const failed = (p) => waitFor(p, () => /読み込めませんでした/.test(document.querySelector('.early-bar')?.textContent ?? '') && !!document.querySelector('.early-bar button') && document.querySelector('.name-ask .btn.primary')?.disabled !== false, null, 8000);
const kept = (p, name) => waitFor(p, (n) => document.querySelector('#ask-name')?.value === n && !!document.querySelector('.room-peek') && !document.querySelector('.early-bar'), name, 10000); // 名前が残ったまま、先へ進んだ
async function bad(ctx) {
  const { host, base, code, ok, sleep, shot } = ctx;
  const halt = async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: `${await res.text()}\nthrow new Error('ため');` }); };
  const open = async (who) => { const p = await newPhone(ctx, who); p.removeAllListeners('pageerror'); return p; }; // わざと止めるので、例外は数えない
  for (const [what, file, fail] of [['通信の部品が読み込めない', '**/mqtt.min.js', (r) => r.abort()], ['部品が読み込めない', NEAR, (r) => r.abort()], ['見た目が読み込めない', CSS, (r) => r.abort()], ['部品が途中で止まる', NEAR, halt]]) {
    const p = await open(what);
    let broken = true, go;
    const pressed = new Promise((r) => { go = r; });
    await p.route(file, async (r) => { await pressed; await (broken ? fail(r) : r.continue()).catch(() => {}); });
    const rest = fail === halt ? () => {} : await gate(p, '**/js/robo.js'); // 残りがまだ届いていないうちに知らせるかも見る（途中で止まる分は、全部届くまで分からない）
    await p.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
    await p.fill('#ask-name', 'もういちど');
    await p.click('.name-ask .btn.primary');
    go();
    if (ok(`1 ${what}と、「入る」を押してあっても、一言と「↻ もう一度」が出る`, await failed(p), await flat(p, '.early-bar'))) {
      await shot(p, `bad-${what}`);
      broken = false;
      rest();
      await p.click('.early-bar button');
      ok(`1 ${what}: 押すと読み込み直し、打った名前が残っている`, await kept(p, 'もういちど'), await flat(p, '.name-ask'));
    }
    await p.context().close();
  }
  // 「やめる」を押してから
  const p1 = await open('やめた人');
  let broken = true, go1;
  const quit = new Promise((r) => { go1 = r; });
  await p1.route(NEAR, async (r) => { await quit; await (broken ? halt(r) : r.continue()).catch(() => {}); });
  await p1.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
  await p1.click('.name-ask .btn.secondary');
  go1();
  if (ok('1 「やめる」を押したあとでも、「↻ もう一度」が出る', await failed(p1) && await q(p1, () => !document.querySelector('#ask-name')), await flat(p1, '.early-pop'))) {
    broken = false;
    await p1.click('.early-bar button');
    ok('1 やめた人は、押すとホームが出る', await waitFor(p1, () => !document.querySelector('.invite-pop') && document.querySelector('#screen-home')?.hidden === false && getComputedStyle(document.querySelector('main')).visibility === 'visible' && !location.search, null, 10000));
  }
  await p1.context().close();
  // 本文が遅れて届き、小窓を作る台本より先に失敗が分かったとき（小窓の前に、0.6秒かかる台本をはさむ）
  const p2 = await open('本文の遅い人');
  await p2.route(/\?room=/, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: (await res.text()).replace('</head>', '<script src="late.js"></script></head>') }); });
  await p2.route('**/late.js', async (r) => { await sleep(600); await r.fulfill({ contentType: 'text/javascript', body: '' }); });
  await p2.route(CSS, (r) => r.abort());
  await p2.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
  ok('1 小窓より先に読み込めなかったときも、「↻ もう一度」が出る', await failed(p2), await flat(p2, '.early-bar'));
  await p2.context().close();
  // 「動き出さない」と知らせたあとで動き出した（ブラウザによって load の順が違ったときの守り。部品の1つを、読めてから2秒待たせて作る）。待つ間に「もう一度」も押してある
  const p3 = await open('あとから動く人');
  let nth = 0, late;
  const held = new Promise((r) => { late = r; });
  await p3.route('**/js/robo.js', async (r) => { if (nth++) await held; await r.continue().catch(() => {}); });
  await p3.route(NEAR, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: `${await res.text()}\nawait new Promise((r) => { setTimeout(r, 2000); });` }); });
  await p3.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
  await p3.fill('#ask-name', 'あとから');
  await q(p3, () => { window.__in = document.querySelector('#ask-name'); });
  const told = await failed(p3);
  await p3.click('.early-bar button');
  const took = await waitFor(p3, () => !document.documentElement.classList.contains('early') && !document.querySelector('.early-bar'), null, 8000);
  late();
  await sleep(1000);
  ok('1 知らせたあとで動き出したら、読み込み直さずに、そのまま引き継ぐ', told && took && await q(p3, () => !!window.__in && window.__in === document.querySelector('#ask-name') && window.__in.value === 'あとから' && !document.querySelector('.name-ask .btn.primary').disabled), [told, took, await flat(p3, '.name-ask')]);
  await p3.context().close();
  // 電波の無いまま「もう一度」を押す
  const p4 = await open('電波の無い人');
  let cut = true;
  await p4.route(NEAR, (r) => (cut ? r.abort() : r.continue()).catch(() => {}));
  await p4.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
  await p4.fill('#ask-name', 'でんぱなし');
  await failed(p4);
  await p4.context().setOffline(true);
  await p4.click('.early-bar button');
  const stay = await failed(p4).catch(() => false) && await q(p4, () => document.querySelector('#ask-name').value === 'でんぱなし'), t4 = await flat(p4, '.early-bar').catch(() => p4.url());
  ok('1 電波の無いまま「↻ もう一度」を押しても、小窓と打った名前が残り、また押せる', stay, t4);
  if (stay) {
    await shot(p4, 'bad-offline');
    cut = false;
    await p4.context().setOffline(false);
    await p4.click('.early-bar button');
    ok('1 電波が戻ってから押すと、名前が残ったまま先へ進む', await kept(p4, 'でんぱなし'), await flat(p4, '.name-ask'));
  }
  await p4.context().close();
  // 遅いだけ
  await Promise.all([['部品', NEAR, 'おそいひと'], ['見た目', CSS, 'おそいいろ']].map(async ([what, file, name]) => {
    const p = await newPhone(ctx, `${what}の遅い人`);
    await p.addInitScript(() => { window.__said = []; new MutationObserver(() => { const t = document.querySelector('.early-bar')?.textContent; if (t && !window.__said.includes(t)) window.__said.push(t); }).observe(document, { subtree: true, childList: true, characterData: true }); });
    const come = await gate(p, file);
    await p.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
    await p.fill('#ask-name', name);
    await p.press('#ask-name', 'Enter');
    await sleep(4000);
    come();
    const got = await waitFor(host, (n) => document.querySelector('#board')?.textContent.includes(n), name, 8000), said = await q(p, () => window.__said);
    ok(`1 ${what}が遅いだけなら、「読み込めませんでした」と言わずに待って、届いたら入る`, got && said.includes('準備ができたら、このまま入ります') && !said.some((t) => /読み込めませんでした/.test(t)), [got, said]);
    await p.context().close();
  }));
}

// 1 前の版のファイルが端末の控えに残っていて、新しい版と混ざったとき。route を使うとブラウザの控えが切れるので、公開サイトと同じ控え（10分）を付けて返すサーバーをはさむ。
//   swap(道, 何回目に頼まれたか) が返した物を、本物の代わりに送る（null なら本物。約束を返せば、それが済むまで待たせる）。sent = [道, 中身まで送ったか]
async function cached(base, swap) {
  const times = {}, sent = [];
  const s = http.createServer(async (req, res) => {
    const at = new URL(req.url, base).pathname;
    times[at] = (times[at] ?? 0) + 1;
    const own = await swap(at, times[at]), r = await fetch(new URL(at.slice(1), base));
    const body = own ?? Buffer.from(await r.arrayBuffer()), etag = `"${crypto.createHash('sha1').update(body).digest('hex')}"`, same = req.headers['if-none-match'] === etag;
    sent.push([at, !same]);
    res.writeHead(same ? 304 : r.status, { 'content-type': r.headers.get('content-type'), 'cache-control': 'max-age=600', etag });
    res.end(same ? undefined : body);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { base: `http://localhost:${s.address().port}/`, sent, close: () => { s.closeAllConnections(); s.close(); } };
}
async function mix(ctx) {
  const { host, base, code, ok, shot } = ctx;
  const before = Buffer.from('export const before = 1;'); // 今の main.js が読むものが無い、前の版の near.js
  const start = async (who, hold, short = false) => { // 取り直しのとき、robo.js だけは hold が済むまで返さない。short = 30秒の打ち切りを1.5秒に縮めて見る
    const sv = await cached(base, async (at, nth) => { if (at === '/js/robo.js' && nth === 2) await hold; return at === '/js/near.js' && nth === 1 ? before : null; });
    const p = await newPhone(ctx, who);
    p.removeAllListeners('pageerror');
    if (short) await p.addInitScript(() => { const real = window.setTimeout; window.setTimeout = (f, ms, ...a) => real(f, ms === 30000 ? 1500 : ms, ...a); });
    await p.goto(`${sv.base}?room=${code}`, { waitUntil: 'commit' });
    await p.fill('#ask-name', 'まざった');
    return [p, sv];
  };
  let go;
  const [p, sv] = await start('混ざった人', new Promise((r) => { go = r; }));
  ok('1 前の版のファイルが混ざって動き出さないときも、「↻ もう一度」が出る', await failed(p), await flat(p, '.early-bar'));
  const n = sv.sent.length;
  await p.click('.early-bar button');
  const width = () => { const e = document.querySelector('.early-bar'); return [e?.textContent, !!e?.querySelector('i'), parseFloat(e?.style.getPropertyValue('--w'))]; };
  ok('1 押すと「読み込んでいます…」に替わり、済んだ分だけ帯が伸びる', await waitFor(p, () => { const e = document.querySelector('.early-bar'), w = parseFloat(e?.style.getPropertyValue('--w')); return e?.textContent === '読み込んでいます…' && !!e.querySelector('i') && w > 90 && w < 100; }, null, 8000), await q(p, width));
  await shot(p, 'mix-wait');
  await p.fill('#ask-name', 'まぜなおし');
  go();
  ok('1 取り直したら読み込み直し、名前（待つ間に打ち直した分）が残ったまま先へ進む', await kept(p, 'まぜなおし'), await q(p, () => document.querySelector('#ask-name')?.value));
  const asked = sv.sent.slice(n).filter(([at]) => /\.(js|css)$/.test(at)), got = asked.filter(([, body]) => body).map(([at]) => at);
  ok('1 全部のファイルを確かめ、中身を取り直すのは違うファイルだけ', asked.length > 180 && got.join() === '/js/near.js', [asked.length, got]);
  await p.press('#ask-name', 'Enter');
  ok('1 そのまま部屋に入れる', await waitFor(host, () => document.querySelector('#board')?.textContent.includes('まぜなおし'), null, 8000), await flat(host, '#board'));
  await p.context().close();
  sv.close();
  // 取り直しが途中で止まったまま
  const [p2, sv2] = await start('止まった人', new Promise(() => {}), true);
  await failed(p2);
  await q(p2, () => { window.__was = true; });
  await p2.click('.early-bar button');
  ok('1 取り直しが止まったままなら、そこまでにして読み込み直す', await waitFor(p2, () => !window.__was && document.querySelector('#ask-name')?.value === 'まざった', null, 8000), await q(p2, width));
  await p2.context().close();
  sv2.close();
  // 混ざっていて、電波も無い
  const [p3, sv3] = await start('電波の無い人', null);
  await failed(p3);
  await p3.context().setOffline(true);
  await p3.click('.early-bar button');
  const stay = await failed(p3).catch(() => false), left = await q(p3, width).catch(() => p3.url());
  ok('1 混ざったまま電波が無いときに押しても、小窓が残り、また押せる', stay && await q(p3, () => document.querySelector('#ask-name').value === 'まざった' && !document.querySelector('.early-bar i')), left);
  if (stay) {
    await p3.context().setOffline(false);
    await p3.click('.early-bar button');
    ok('1 電波が戻ってから押すと、取り直して先へ進む', await kept(p3, 'まざった'), await q(p3, width));
  }
  await p3.context().close();
  sv3.close();
}

// 1 style.css が main.js より後に届いても、それを読むもの（「動き: ひかえめ」の写し・判子と帯の字体の先読み）が効く
async function calm(ctx) {
  const { base, code, ok } = ctx;
  const p = await newPhone(ctx, 'ひかえめ', { 'bg-view': '{"calm":true}' });
  const open = await gate(p, CSS);
  await p.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
  const first = await waitFor(p, () => document.getElementById('calm-css')?.textContent === '', null, 8000); // main.js は動き出したが、写す物がまだ無い
  open();
  await waitFor(p, () => !document.documentElement.classList.contains('early'), null, 8000);
  const a = await q(p, () => { const t = document.createElement('div'); t.className = 'toast-it'; document.body.append(t); const s = getComputedStyle(t).animationDuration; t.remove(); return [document.getElementById('calm-css')?.textContent.length, s]; });
  ok('1 見た目があとから届いても、「動き: ひかえめ」が効く', first && a[0] > 1000 && a[1] === '0.01s', [first, a]);
  const fonts = () => [...document.fonts].filter((f) => /asobi-(fude|goku)/.test(f.family)).map((f) => f.status);
  ok('1 見た目があとから届いても、判子と帯の字体を先に読む', await waitFor(p, () => { const f = [...document.fonts].filter((x) => /asobi-(fude|goku)/.test(x.family)); return f.length === 2 && f.every((x) => x.status === 'loaded'); }, null, 5000), await q(p, fonts));
  await p.context().close();
}

// 3 待つ画面
async function wait(ctx) {
  const { host, base, code, ok, shot } = ctx;
  await host.goto('about:blank'); // 部屋を作った人がほかのアプリへ行って、通信が止まった
  const p = await newPhone(ctx, '友だち');
  await p.goto(`${base}?room=${code}`);
  ok('3 名前の小窓は「返事を待っています」（赤い字で「だれもいません」と言わない）', await waitFor(p, () => /部屋を作った人の返事を待っています/.test(document.querySelector('.room-peek')?.textContent ?? ''), null, 12000) && await q(p, () => !document.querySelector('.room-peek.gone') && !/だれもいません/.test(document.body.innerText)), await flat(p, '.room-peek'));
  await shot(p, 'wait-ask');
  await p.fill('#ask-name', 'みか');
  await p.press('#ask-name', 'Enter');
  ok('3 入ったあとは「部屋を作った人を待っています」', await waitFor(p, () => /部屋を作った人を待っています/.test(document.querySelector('#status')?.innerText ?? ''), null, 12000), await flat(p, '#status'));
  const a = await q(p, () => ({ st: document.querySelector('#status').innerText.replace(/\s+/g, ' ').trim(), box: !!document.querySelector('.no-room'), steps: document.querySelectorAll('.wait-steps .cs-step').length, hop: document.querySelectorAll('.wait-hop').length }));
  ok('3 箱は出さず、「戻ってきたら、このまま入ります」と出る', /戻ってきたら、このまま入ります/.test(a.st) && !a.box && a.steps === 2 && a.hop === 1, a);
  await shot(p, 'wait-host');
  await q(p, () => { window.__hop = document.querySelector('.wait-hop'); });
  await p.click('.wait-fix button');
  const b = await q(p, () => ({ st: document.querySelector('#status').innerText.replace(/\s+/g, ' ').trim(), box: !!document.querySelector('.no-room'), focus: document.activeElement?.closest('.no-room') !== null }));
  ok('3 「部屋コードを直す」で、今までの箱に替わって打てる', /だれもいません/.test(b.st) && b.box && b.focus, b);
  await p.reload();
  ok('3 読み込み直しても、待つ画面のまま', await waitFor(p, () => !!document.querySelector('.wait-host'), null, 14000));
  // 部屋を作った人が戻る
  await host.goto(`${base}?room=${code}`);
  ok('3 部屋を作った人が戻ると、そのまま入る', await waitFor(host, () => /みか/.test(document.querySelector('#board')?.textContent ?? ''), null, 15000), await flat(host, '#board'));
  ok('3 友だちの画面は待合室になる', await waitFor(p, () => !!document.querySelector('.lobby-game') && !document.querySelector('.wait-host'), null, 5000));
}

// 3 手で打ったコードは今までの画面。その箱にリンクを貼ると、待つ画面
async function typed(ctx) {
  const { host, base, code, ok } = ctx;
  await host.goto('about:blank');
  const t = await newPhone(ctx, '手で打つ人');
  await t.goto(base);
  await t.waitForSelector('#join-code');
  await t.click('#join-code');
  await t.keyboard.type('ZZZZ9');
  await t.waitForSelector('#ask-name');
  ok('3 手で打ったコードは、今までどおり「だれもいません」', await waitFor(t, () => /だれもいません/.test(document.querySelector('.room-peek.gone')?.textContent ?? ''), null, 12000));
  await t.fill('#ask-name', 'てうち');
  await t.press('#ask-name', 'Enter');
  ok('3 手で打った人の待つ画面は、今までの箱', await waitFor(t, () => !!document.querySelector('.no-room') && /だれもいません/.test(document.querySelector('#status').innerText), null, 12000));
  await q(t, (c) => { const i = document.querySelector('.no-room input'); i.value = `https://example.com/?room=${c}&openExternalBrowser=1`; i.dispatchEvent(new Event('input', { bubbles: true })); }, code);
  ok('3 貼った招待のリンクで入り直すと、待つ画面になる', await waitFor(t, () => !!document.querySelector('.wait-host'), null, 14000), await flat(t, '#status'));
}

// 4 古い画面の知らせ。版（document.lastModified）は、ページごとに差し替えて試す。読み込み直したあと（bg-upd が付いたあと）の版も選べる
const VER = { old: '12/20/2026 10:00:00', new: '12/21/2026 10:00:00' };
const setVer = (p, first, then = first) => p.addInitScript(([a, b]) => Object.defineProperty(Document.prototype, 'lastModified', { configurable: true, get: () => (sessionStorage.getItem('bg-upd') ? b : a) }), [first, then]);
async function enterVer(ctx, who, first, then) { // その版の友だちとして入る
  const p = await newPhone(ctx, who);
  if (first) await setVer(p, first, then);
  if (who === '前の版') await p.route('**/js/main.js', async (r) => { const res = await r.fetch(); const s = await res.text(); if (!s.includes('v: MY_VER, ')) throw new Error('v を外せない'); await r.fulfill({ response: res, body: s.replaceAll('v: MY_VER, ', '') }); });
  await p.goto(`${ctx.base}?room=${ctx.code}`);
  await p.fill('#ask-name', who);
  await p.press('#ask-name', 'Enter');
  await waitFor(ctx.host, (n) => document.querySelector('#board')?.textContent.includes(n), who, 10000);
  return p;
}
async function old(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await setVer(host, VER.new);
  await host.reload();
  await host.waitForSelector('#dock button:has-text("始める")');
  const enterAs = (...a) => enterVer(ctx, ...a);
  const tags = () => q(host, () => Object.fromEntries([...document.querySelectorAll('#board li[data-m]')].map((li) => [li.textContent.replace(/↻.*$/, '').trim(), !!li.querySelector('.face-old')])));
  const band = (p) => q(p, () => document.querySelector('.ver-band')?.innerText.replace(/\s+/g, ' ').trim() ?? null);
  const a = await enterAs('ふるい', VER.old, VER.new);
  ok('4 古い画面の友だちの待合室に、帯が出る', await waitFor(a, () => !!document.querySelector('.ver-band'), null, 5000), await band(a));
  ok('4 帯の字', await band(a) === '↻ 新しくなりました 押すと読み込み直して、この部屋に戻ります', await band(a));
  await shot(a, 'old-guest'); await shot(host, 'old-host');
  const [b, c] = await Promise.all([enterAs('あたらしい', VER.new), enterAs('前の版', null)]);
  await sleep(600);
  const tg = await tags();
  const by = (n) => Object.entries(tg).find(([k]) => k.includes(n))?.[1];
  ok('4 部屋を作った人の画面では、古い人（版を送らない前の版の人も）の札に「↻ 古い画面」', by('ふるい') === true && by('前の版') === true && by('あたらしい') === false && by('ホスト') === false, tg);
  ok('4 新しい画面の人・版の分からない人・部屋を作った人には、帯を出さない', await band(b) === null && await band(c) === null && await band(host) === null);
  for (const p of [b, c]) { await p.click('#btn-leave'); await p.click('.invite-pop button:has-text("出る")'); }
  await waitFor(host, () => document.querySelectorAll('#board li[data-m]').length === 2, null, 8000);
  // 対局の途中は出さない・結果で出す・押すと戻る
  await a.click('#dock button:has-text("準備OK")');
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await waitFor(a, () => !!document.querySelector('#board .cell, #board .ttt, #board button') && !document.querySelector('.lobby'), null, 8000);
  ok('4 対局の途中は出さない', await band(a) === null && await q(a, () => !document.querySelector('.lobby')));
  const mover = await waitFor(a, () => [...document.querySelectorAll('#controls button')].some((b) => /参りました/.test(b.textContent)), null, 2000) ? a : host; // 参りましたは、番の人にだけ出る
  await mover.click('#controls button:has-text("参りました")');
  await mover.click('.invite-pop button:has-text("参りました")');
  ok('4 結果の画面では出す', await waitFor(a, () => !!document.querySelector('#controls .ver-band'), null, 8000));
  await shot(a, 'old-result', { full: true });
  await q(a, () => { const f = window.fetch; window.__got = []; window.fetch = (u, o) => { window.__got.push([String(u), o?.cache]); return f(u, o); }; window.addEventListener('beforeunload', () => sessionStorage.setItem('got', JSON.stringify(window.__got))); });
  const n0 = ctx.dialogs?.length ?? 0;
  await a.click('.ver-band');
  ok('4 押すと、読み込んでいる間の字に替わる', /読み込んでいます/.test(await band(a) ?? '読み込んでいます') );
  ok('4 読み込み直して、同じ対局の結果に戻る（帯は消える）', await waitFor(a, () => !!sessionStorage.getItem('got') && !document.querySelector('#screen-play').hidden && document.querySelector('#screen-play').dataset.game === 'tictactoe' && !document.querySelector('.ver-band') && !document.querySelector('.invite-pop'), null, 20000));
  const got = JSON.parse(await q(a, () => sessionStorage.getItem('got')) ?? '[]');
  ok('4 読み込んであったファイルを、控えを使わずに取り直している', got.length > 180 && got.every(([, m]) => m === 'reload') && got.some(([u]) => /main\.js$/.test(u)) && got.some(([u]) => /style\.css$/.test(u)) && !got.some(([u]) => /unpkg/.test(u)), [got.length, n0]);
  await host.click('#dock button[aria-label="待合室へ"]').catch(() => {});
  ok('4 札の「↻ 古い画面」も消える', await waitFor(host, () => !!document.querySelector('.lobby') && !document.querySelector('.face-old'), null, 8000));
  // 読み込み直しても版が新しくならなかったら、同じ知らせを繰り返さない
  const d = await enterAs('かわらない', VER.old, VER.old);
  const had = await waitFor(d, () => !!document.querySelector('.ver-band'), null, 5000);
  await d.click('.ver-band');
  await waitFor(d, () => !!sessionStorage.getItem('bg-upd') && !document.querySelector('.ver-band.busy') && !!document.querySelector('.lobby'), null, 20000);
  await host.click('.room-toggles button:has-text("だれでも変える"), #board button:has-text("だれでも変える")'); // 部屋を作った人の様子が届いたしるし（友だちに「ゲームを変える」が出る）
  if (!await waitFor(d, () => [...document.querySelectorAll('.lg-acts button')].some((x) => /変える/.test(x.textContent)), null, 20000)) throw new Error('様子が届かない'); // 中継サーバーへのつなぎ直しが遅れることがある（アプリは10秒でつなぎ方を作り直す）
  ok('4 読み込み直しても古いままなら、もう帯を出さない（札には付く）', had && await band(d) === null && await waitFor(host, () => !!document.querySelector('.face-old'), null, 4000), await band(d));
  await d.context().close();
  await a.context().close();
}

// 4 同じ公開でも、公開サイトは返すサーバーによって時刻が2〜3秒ずれる。それでは知らせず、別の公開（いままでのいちばん短い間隔は8分）なら知らせる／電波の無いときに押しても、部屋の画面が消えない
async function gap(ctx) {
  const { host, ok, shot } = ctx;
  const at = (s) => { const d = new Date(Date.parse(VER.new) + s * 1000), z = (n) => String(n).padStart(2, '0'); return `${z(d.getMonth() + 1)}/${z(d.getDate())}/${d.getFullYear()} ${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`; };
  await setVer(host, at(0));
  await host.reload();
  await host.waitForSelector('#dock button:has-text("始める")');
  const seen = async (p, who) => [await flat(p, '.ver-band'), await flat(host, '.ver-band'), await q(host, (n) => !![...document.querySelectorAll('#board li[data-m]')].find((x) => x.textContent.includes(n))?.querySelector('.face-old'), who)]; // 友だちの帯・作った人の帯・友だちの札
  for (const [who, s] of [['2秒早い', -2], ['3秒遅い', 3]]) {
    const p = await enterVer(ctx, who, at(s));
    await waitFor(p, () => /ホスト/.test(document.querySelector('.lobby')?.parentElement?.textContent ?? ''), null, 8000); // 作った人の様子（版も入っている）が届いた
    await p.waitForTimeout(600);
    const r = await seen(p, who);
    ok(`4 同じ公開で${who}だけなら、どちらの画面にも何も出さない`, r.join() === ',,false', r);
    await p.context().close();
  }
  const b = await enterVer(ctx, '9分遅い', at(540));
  ok('4 9分遅い（あとの公開の）人が入ると、作った人の画面に帯が出る', await waitFor(host, () => !!document.querySelector('.ver-band'), null, 5000), await seen(b, '9分遅い'));
  await b.context().close();
  const a = await enterVer(ctx, '9分早い', at(-540), at(2)); // 読み込み直したら、同じ公開の別のサーバーの版になる
  ok('4 9分早い（前の公開の）人には帯が出て、作った人の画面では札が付く', await waitFor(a, () => !!document.querySelector('.ver-band'), null, 5000) && (await seen(a, '9分早い'))[2], await seen(a, '9分早い'));
  // 招待でない開き方（部屋を作った人）でも、読み込んだファイルの覚えが既定の250件で切れない（取り直すファイルの一覧に使う）
  const marks = await q(host, async () => { for (let i = 0; i < 10; i++) await Promise.all(Array.from({ length: 30 }, (_, k) => fetch(`manifest.webmanifest?n=${i * 30 + k}`).then((r) => r.text()))); return performance.getEntriesByType('resource').length; });
  ok('4 ふつうに開いた画面でも、読み込んだファイルを250件より多く覚えている', marks > 400, marks);
  // 電波の無いとき
  const left = () => waitFor(a, () => !!document.querySelector('.lobby') && /新しくなりました/.test(document.querySelector('.ver-band:not(.busy)')?.textContent ?? '') && /読み込めませんでした/.test(document.querySelector('#toast')?.textContent ?? ''), null, 14000);
  const now = () => q(a, () => [document.querySelector('.ver-band')?.textContent, !!document.querySelector('.lobby'), document.querySelector('#toast')?.textContent]).catch(() => a.url());
  await a.context().setOffline(true);
  const t0 = Date.now();
  await a.click('.ver-band');
  const still = await left(), ms = Date.now() - t0;
  ok('4 電波の無いときに押しても、部屋の画面が残り、すぐ元の帯に戻る', still && ms < 4000, [ms, await now()]);
  await shot(a, 'gap-off');
  if (!still) return;
  await a.context().setOffline(false);
  await host.click('.room-toggles button:has-text("だれでも変える"), #board button:has-text("だれでも変える")'); // 作った人の様子が届いて描き直したしるし（友だちに「ゲームを変える」が出る）
  await waitFor(a, () => [...document.querySelectorAll('.lg-acts button')].some((x) => /変える/.test(x.textContent)), null, 9000);
  if (!ok('4 電波が戻っても、帯は出たままで、また押せる', await q(a, () => !!document.querySelector('.ver-band:not(.busy)')), await now())) return;
  await waitFor(a, () => !document.querySelector('#toast')?.textContent, null, 6000);
  const open = await gate(a);
  await a.click('.ver-band');
  await waitFor(a, () => parseFloat(document.querySelector('.ver-band.busy')?.style.getPropertyValue('--w')) >= 90, null, 15000);
  await a.context().setOffline(true);
  open();
  ok('4 取り直している途中で電波が切れても、部屋の画面が残る', await left(), await now());
  await a.context().setOffline(false);
  await a.click('.ver-band');
  ok('4 電波が戻ってから押すと、読み込み直して同じ部屋に戻る（帯は消える）', await waitFor(a, () => !!sessionStorage.getItem('bg-upd') && !!document.querySelector('.lobby') && !document.querySelector('.ver-band'), null, 20000), await now());
  ok('4 札も消える', await waitFor(host, () => !document.querySelector('.face-old'), null, 8000));
  await a.context().close();
}

// 部屋の様子を書き換えて読み込み直す（ほかの人の票・成績など、1台では作れない様子を作る）。change は画面の中で動く
async function patchRoom(p, change, arg = null) {
  await q(p, ([src, a]) => window.addEventListener('pagehide', () => {
    const k = Object.keys(sessionStorage).find((x) => x.startsWith('bg2-room-'));
    const s = JSON.parse(sessionStorage.getItem(k));
    (0, eval)(`(${src})`)(s, a);
    sessionStorage.setItem(k, JSON.stringify(s));
    Storage.prototype.setItem = () => {}; // このあとの保存で元に戻されないように
  }), [change.toString(), arg]);
  await p.reload();
}

// 5 先に部屋を開いて、遊びは集まってから
const savedRoom = (p) => q(p, () => JSON.parse(sessionStorage.getItem('bg2-room-' + new URL(location.href).searchParams.get('room')))); // いま開いている部屋（前の部屋の保存も残っているため）
async function und(ctx) {
  const { host, base, ok, shot, sleep } = ctx;
  await host.goto(base);
  await host.waitForSelector('#btn-open-room:not([hidden])');
  await sleep(600);
  const names = await q(host, () => [...new Set([...document.querySelectorAll('#game-list .tile .tile-nm')].map((x) => x.textContent.trim()))]);
  const pos = await q(host, () => ({ btn: document.querySelector('#btn-open-room').getBoundingClientRect().toJSON(), tools: document.querySelector('.home-tools').getBoundingClientRect().top, wide: document.documentElement.scrollWidth }));
  ok('5 ホームの道具の段の上に、大きなボタン', pos.btn.bottom < pos.tools && pos.btn.width > 340 && pos.btn.height >= 44 && pos.wide === 390, pos);
  await shot(host, 'und-home');
  // 決めない間は、仮の遊びの名前がどこにも出ない
  const leak = (p) => q(p, (ns) => { const s = [document.querySelector('#screen-play').innerText, ...[...document.querySelectorAll('.invite-pop, .game-banner, .toast-it')].map((e) => e.innerText)].join('\n'); return ns.filter((n) => s.includes(n)); }, names);
  await host.click('#btn-open-room');
  ok('5 1回押すと、部屋ができて招待の小窓まで開く', await waitFor(host, () => !!document.querySelector('.invite-pop .invite-qr') && !!new URL(location.href).searchParams.get('room'), null, 8000));
  const code = await q(host, () => new URL(location.href).searchParams.get('room'));
  await q(host, () => Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.__share = d; } }));
  await host.click('.invite-pop button:has-text("リンクを送る")');
  const share = await q(host, () => window.__share);
  ok('5 招待の文に、遊びの名前を出さない', share?.text === `いっしょに遊ぼう！ 部屋コード: ${code}`, share);
  await shot(host, 'und-invite');
  await host.click('.invite-pop .pop-foot button:has-text("閉じる")');
  const lobby = (p) => q(p, () => ({ card: document.querySelector('.lobby-game.und')?.innerText.replace(/\s+/g, ' ').trim() ?? null, seats: !!document.querySelector('.seat-dots, .lobby-rules, .lobby-total, #board .cpu, .face-new, .lobby-game .hf'), how: document.querySelector('#btn-howto').hidden, dock: document.querySelector('#dock').hidden ? null : [...document.querySelectorAll('#dock .btn')].map((b) => b.textContent + (b.disabled ? '×' : '')).join('・'), chips: [...document.querySelectorAll('.toggle-chip')].map((b) => b.textContent).join('・') }));
  const a = await lobby(host);
  ok('5 作った人の待合室: 点線の札とゲームを選ぶ・抽選だけ', a.card === '🎲 次の遊び なにで遊ぶ？ 🔍 ゲームを選ぶ 🎰 抽選' && !a.seats && a.how && a.dock === '招待する・始める×' && a.chips === '🔄 だれでも変える・🏅 順位で点', a);
  await shot(host, 'und-alone');
  // 友だちが招待から入る
  const p = await newPhone(ctx, 'みか');
  await p.goto(`${base}?room=${code}`);
  ok('5 名前の小窓には「遊びを選んでいる部屋」', await waitFor(p, () => /遊びを選んでいる部屋/.test(document.querySelector('.room-peek')?.textContent ?? ''), null, 10000), await flat(p, '.room-peek'));
  await shot(p, 'und-peek');
  await p.fill('#ask-name', 'みか');
  await p.press('#ask-name', 'Enter');
  await waitFor(host, () => document.querySelector('#board').textContent.includes('みか'), null, 10000);
  ok('5 友だちの待合室', await waitFor(p, () => !!document.querySelector('.lobby-game.und'), null, 8000));
  await sleep(1000); // つながるまで跳ねていた 🎲 が、札の絵へ飛び終わるまで
  const b = await lobby(p), c = await lobby(host);
  ok('5 友だちの待合室: 投票と抽選だけ・準備OK は出さない', b.card === '🎲 次の遊び なにで遊ぶ？ 🗳 投票 🎰 抽選' && !b.seats && b.dock === null, b);
  ok('5 友だちが来ても「始める」は押せず、準備OK も数えない', c.dock === '始める×', c);
  await shot(host, 'und-host'); await shot(p, 'und-guest');
  const [la, lb] = [await leak(host), await leak(p)];
  ok('5 仮の遊びの名前がどこにも出ていない', !la.length && !lb.length, [la, lb]);
  // 読み込み直しても決まっていないまま
  await host.reload();
  ok('5 読み込み直しても、決まっていないまま戻る', await waitFor(host, () => !!document.querySelector('.lobby-game.und') && document.querySelector('#board').textContent.includes('みか'), null, 10000));
  // 仮と同じ遊びを選んでも、決まる
  const room = await savedRoom(host), id = room.gameId;
  if (room.und !== true) throw new Error('決めていない部屋の保存でない');
  const nm = await q(host, async (g) => (await import('./js/games/index.js')).GAMES[g].name, id);
  await host.click('.lg-acts button:has-text("ゲームを選ぶ")');
  await host.waitForSelector('.picker-pop');
  ok('5 小窓の見出しは「ゲームを選ぶ」・いまのゲームの印は無い', await q(host, () => document.querySelector('.picker-pop h3').textContent === 'ゲームを選ぶ' && !document.querySelector('.picker-pop .tile.current')));
  await host.click(`.picker-pop .tile[data-id="${id}"]`);
  const won = (n) => document.querySelector('.lobby-game:not(.und) .lobby-game-name')?.textContent === n;
  ok('5 仮と同じ遊びを選んでも決まる（2台とも）', await waitFor(host, won, nm, 8000) && await waitFor(p, won, nm, 8000), [id, nm]);
  const band = await q(p, () => document.querySelector('.game-banner')?.textContent ?? null);
  ok('5 帯は「に決まりました」', band === nm + 'に決まりました', band);
  const d = await lobby(p), e = await lobby(host);
  ok('5 決まると、準備OK と「始める」に戻る', /準備OK/.test(d.dock ?? '') && /始める/.test(e.dock) && !d.card, [d, e]);
  await shot(p, 'und-done');
  await p.context().close();
}

// 6 投票した遊びは必ず抽選に出る。人と票と成績は、保存しておいた部屋の様子に足して読み込み直す（合図の無い人なので、抽選では待たれない）
async function vote(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await patchRoom(host, (s) => {
    s.members = [s.myId, 'ga', 'gb', 'gc', 'gd', 'ge'];
    s.names = { ...s.names, ga: 'ゆう', gb: 'みか', gc: 'たろう', gd: 'はな', ge: 'けん' };
    s.votes = { ga: 'shogi', gb: 'shogi', gc: 'mancala', gd: 'gomoku', ge: 'mancala', [s.myId]: 'reversi' };
    s.history = Array.from({ length: 10 }, () => ({ g: 'shogi', w: [], i: [], p: [] }));
    s.tally = { games: 10, wins: {}, played: {} };
  });
  await waitFor(host, () => document.querySelector('#board')?.textContent.includes('けん'), null, 10000);
  const opts = async () => (await savedRoom(host)).draw?.opts ?? null;
  const tiles = () => q(host, () => [...document.querySelectorAll('.draw-tiles .vote-tile')].map((x) => [x.querySelector('.dz-nm b').textContent, x.querySelector('.tile-vote')?.textContent ?? '']));
  const start = async () => { await host.click('.lg-acts .lg-draw'); await host.click('.draw-menu button:has-text("みんなで選ぶ")'); await host.waitForSelector('.draw-tiles'); };
  await start();
  const o1 = await opts(), t1 = await tiles();
  ok('6 票のある遊びは3つとも、票の多い順に抽選に入る（直近に遊んだ遊びでも）', o1.length === 5 && new Set(o1).size === 5 && ['shogi', 'mancala'].every((g) => o1.slice(0, 2).includes(g)) && o1[2] === 'gomoku', o1);
  ok('6 札の角に票の数。票の無い札には付けない', JSON.stringify(t1.map((x) => x[1])) === JSON.stringify(['🗳 2', '🗳 2', '🗳 1', '', '', '']), t1);
  await sleep(300);
  await shot(host, 'vote-draw');
  // 引き直すと、前に出たものは票があっても出さない
  await host.click('.draw-tiles .vote-tile:last-child');
  await waitFor(host, (n) => { const k = Object.keys(sessionStorage).find((x) => x.startsWith('bg2-room-')); const d = JSON.parse(sessionStorage.getItem(k)).draw; return d && JSON.stringify(d.opts) !== n; }, JSON.stringify(o1), 8000);
  const o2 = await opts();
  ok('6 「ほかの遊び」で引き直すと、前に出た札は票があっても出ない', o2.length === 5 && !o2.some((g) => o1.includes(g)), [o1, o2]);
  // 4つ目からは入れない（3枚まで）
  await patchRoom(host, (s) => { s.draw = null; s.votes = { ga: 'shogi', gb: 'mancala', gc: 'gomoku', gd: 'reversi', ge: 'dots' }; s.history = []; });
  await waitFor(host, () => document.querySelector('#board')?.textContent.includes('けん') && !document.querySelector('.draw-tiles'), null, 10000);
  await start();
  const o3 = await opts(), five = ['shogi', 'mancala', 'gomoku', 'reversi', 'dots'];
  ok('6 入れるのは3枚まで（先頭の3枚が票のある遊び・あとの2枚はくじ。148本から引くので、2枚とも票のある遊びになるのは1万回に1回ほど）', o3.slice(0, 3).every((g) => five.includes(g)) && !o3.slice(3).every((g) => five.includes(g)) && o3.length === 5 && new Set(o3).size === 5, o3);
}

// 8 成績表を前回の続きから
async function giveUp(pages) { // 番の人が参りました（どの画面が番かは分からないので、出ている画面で押す）
  for (let i = 0; i < 40; i++) {
    for (const p of pages) if (await q(p, () => { const b = [...document.querySelectorAll('#controls button')].find((x) => /参りました/.test(x.textContent)); b?.click(); return !!b; })) { await p.click('.invite-pop button:has-text("参りました")'); return p; }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('参りましたのボタンが出ない');
}
async function again(ctx) {
  const { host, base, ok, shot, sleep, code } = ctx;
  const enter = async (p, who, room) => { await p.goto(`${base}?room=${room}`); if (await p.waitForSelector('#ask-name', { timeout: 3000 }).catch(() => null)) { await p.fill('#ask-name', who); await p.press('#ask-name', 'Enter'); } await waitFor(host, (n) => document.querySelector('#board')?.textContent.includes(n), who, 10000); };
  const kept = () => q(host, () => JSON.parse(localStorage.getItem('bg-last-tally') ?? '[]'));
  const games = (n) => waitFor(host, ([c, x]) => JSON.parse(sessionStorage.getItem('bg2-room-' + c))?.tally?.games === x, [new URL(host.url()).searchParams.get('room'), n], 8000);
  const mika = await newPhone(ctx, 'みか');
  await enter(mika, 'みか', code);
  await mika.click('#dock button:has-text("準備OK")');
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await giveUp([host, mika]);
  await games(1);
  const k1 = await kept();
  ok('8 友だちとの対局が決着すると、作った人の端末に成績が残る', k1.length === 1 && k1[0].code === code && k1[0].tally.games === 1 && Object.values(k1[0].names).sort().join() === 'みか,ホスト' && Object.values(k1[0].devs).length >= 1, k1);
  ok('8 友だちの端末には残さない', await q(mika, () => localStorage.getItem('bg-last-tally') === null));
  // 次の部屋。前回は4人で9回遊んだことにする（ゆう・たろうは、端末の印の無い人）
  await q(host, () => {
    const l = JSON.parse(localStorage.getItem('bg-last-tally')), r = l[0];
    const mk = Object.keys(r.names).find((id) => r.names[id] === 'みか');
    r.at = new Date(2026, 11, 27, 21).getTime();
    Object.assign(r.names, { yy: 'ゆう', tt: 'たろう' });
    r.tally = { games: 9, wins: { [r.me]: 3, [mk]: 4, yy: 2 }, played: { [r.me]: 9, [mk]: 9, yy: 9, tt: 5 }, pts: { [r.me]: 3, [mk]: 4, yy: 2 } };
    r.history = [...Array(4).fill({ g: 'tictactoe', w: ['みか'], i: [mk], p: [r.me, mk] }), ...Array(3).fill({ g: 'shogi', w: ['ホスト'], i: [r.me], p: [r.me, mk, 'yy'] }), ...Array(2).fill({ g: 'nim', w: ['ゆう'], i: ['yy'], p: [r.me, 'yy', 'tt'] })];
    localStorage.setItem('bg-last-tally', JSON.stringify(l));
  });
  await host.click('#btn-leave');
  await host.click('.invite-pop button:has-text("出る")');
  await host.click('#btn-open-room');
  await host.click('.invite-pop .pop-foot button:has-text("閉じる")');
  const room = await q(host, () => new URL(location.href).searchParams.get('room'));
  const card = () => q(host, () => document.querySelector('.cont-card')?.innerText.replace(/\s+/g, ' ').trim() ?? null);
  ok('8 1人の間は出さない', room !== code && await card() === null);
  const hana = await newPhone(ctx, 'はな');
  await enter(hana, 'はな', room);
  await sleep(300);
  ok('8 前回いなかった人だけなら出さない', await card() === null);
  await q(mika, () => localStorage.setItem('bg-name', 'みかん')); // 名前を変えても、同じ端末なら同じ人
  await enter(mika, 'みかん', room);
  ok('8 前回の友だちが入ると札が出る', await waitFor(host, () => !!document.querySelector('.cont-card'), null, 5000));
  ok('8 札の字（日・いる人から順に名前・回数）', await card() === '🏆 前回の続きから数える 12/27（日）・みか・ゆう・たろう・9回 ＋', await card());
  await shot(host, 'again-card');
  await host.click('.cont-card');
  const rows = (p) => q(p, () => { const d = document.querySelector('.lobby-tally'); if (d && !d.open) d.open = true; return [d?.querySelector('summary').textContent ?? null, ...[...document.querySelectorAll('.lobby-tally .tally-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim())]; });
  await waitFor(host, () => !!document.querySelector('.lobby-tally[open]'), null, 3000);
  const a = await rows(host);
  ok('8 押すと、成績表が続きから（来ていない人も名前で）', a[0].startsWith('🏆 この部屋の成績（9回') && a.length === 5 && a[1].startsWith('みかん 4勝') && a[2].startsWith('あなた 3勝') && a[3].startsWith('ゆう 2勝') && a[4].startsWith('はな 0勝'), a);
  await waitFor(mika, () => !!document.querySelector('.lobby-tally'), null, 5000);
  const b = await rows(mika);
  ok('8 友だちの画面でも続きから', b[1]?.startsWith('あなた 4勝') && b[2]?.startsWith('ホスト 3勝') && !await q(mika, () => !!document.querySelector('.cont-card')), b);
  await host.click('#board li[data-m]:has-text("みかん")');
  const vs = await flat(host, '.profile-pop');
  ok('8 名前の札の「あなたと」も続きから', /あなたと[:：]? ?3勝・4敗/.test(vs ?? ''), vs);
  await shot(host, 'again-on');
  await q(host, () => document.body.click());
  // あとから来た前回の人（名前が同じ）は、その人の分を続ける
  const yuu = await newPhone(ctx, 'ゆう');
  await enter(yuu, 'ゆう', room);
  await waitFor(yuu, () => !!document.querySelector('.lobby-tally'), null, 5000);
  const c = await rows(yuu), s = await savedRoom(host);
  ok('8 あとから来た人にも、前回の分が続く', c[0].startsWith('🏆 この部屋の成績（9回') && c.filter((x) => x.startsWith('あなた 2勝')).length === 1 && c.filter((x) => x.includes('ゆう')).length === 0 && JSON.stringify(Object.keys(s.past)) === '["tt"]' && !('yy' in s.names), [c, s.past, s.names]);
  ok('8 続けたあとは札が出ない', await card() === null);
  ok('8 決着するまでは、前の部屋の分がそのまま残っている', (await kept()).map((r) => [r.code, r.tally.games]).join() === `${code},9`, await kept());
  // 決着の前に0に戻すと、前の部屋の分は残っていて、もう一度選べる
  const zero = async () => { await q(host, () => { const d = document.querySelector('.lobby-tally'); if (!d.open) d.open = true; }); await host.click('.lobby-tally button:has-text("成績を0に戻す")'); await host.click('.invite-pop button:has-text("0に戻す")'); };
  await zero();
  ok('8 決着の前に0に戻すと、札がまた出る', await waitFor(host, () => !!document.querySelector('.cont-card') && !document.querySelector('.lobby-tally'), null, 4000));
  await host.click('.cont-card');
  await waitFor(host, () => !!document.querySelector('.lobby-tally'), null, 4000);
  ok('8 もう一度選んでも同じ続き（ゆうも、もう部屋にいる人として）', (await rows(host)).filter((x) => /^(みかん 4勝|あなた 3勝|ゆう 2勝)/.test(x)).length === 3 && JSON.stringify(Object.keys((await savedRoom(host)).past)) === '["tt"]', await rows(host));
  // 1局決着すると、もとの部屋の分と置き換わる
  for (const p of [hana, yuu]) { await p.click('#btn-leave'); await p.click('.invite-pop button:has-text("出る")'); }
  await waitFor(host, () => document.querySelectorAll('#board li[data-m]').length === 2, null, 8000);
  await host.click('.lg-acts button:has-text("ゲームを選ぶ")');
  await host.click('.picker-pop .tile[data-id="tictactoe"]');
  await mika.click('#dock button:has-text("準備OK")');
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await giveUp([host, mika]);
  await games(10);
  const k2 = await kept();
  ok('8 1局決着すると、今の部屋の10回に置き換わる（来ていない人の名前も残る）', k2.length === 1 && k2[0].code === room && k2[0].tally.games === 10 && Object.values(k2[0].names).sort().join() === ['たろう', 'ホスト', 'みかん', 'ゆう'].sort().join(), k2);
  await host.click('#dock button[aria-label*="待合室"]');
  await waitFor(host, () => !!document.querySelector('.lobby-tally'), null, 5000);
  await zero();
  ok('8 「成績を0に戻す」で、端末に残した分も消える', await waitFor(host, () => !document.querySelector('.lobby-tally') && !document.querySelector('.cont-card') && localStorage.getItem('bg-last-tally') === '[]', null, 4000), await kept());
  await mika.click('#btn-leave');
  await mika.click('.invite-pop button:has-text("出る")');
  await waitFor(host, () => document.querySelectorAll('#board li[data-m]').length === 1, null, 8000);
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await giveUp([host]);
  ok('8 CPU だけの対局では残さない', await games(1) && (await kept()).length === 0, await kept());
  for (const p of [mika, hana, yuu]) await p.context().close();
}

// 9 メダルの棚
async function medal(ctx) {
  const { host, base, ok, shot } = ctx;
  await q(host, () => window.addEventListener('pagehide', () => {
    localStorage.removeItem('bg-achv');
    localStorage.removeItem('bg-new');
    localStorage.setItem('bg-records', JSON.stringify({ played: 40, hwins: 3, games: { nim: { p: 20, w: 11 }, shogi: { p: 10, w: 6 }, gomoku: { p: 6, w: 4 }, mancala: { p: 4, w: 0 }, mukashi: { p: 9, w: 9 } }, cpus: {}, days: {}, best: {}, recent: [], seen: [] }));
    Storage.prototype.setItem = () => {};
  }));
  await host.reload();
  await host.waitForSelector('#dock button:has-text("始める")');
  const total = await q(host, async () => Object.keys((await import('./js/games/index.js')).GAMES).length);
  ok('9 前からある記録で、最初に1回だけ埋まる', await q(host, () => { const a = JSON.parse(localStorage.getItem('bg-achv')); return a.wins === 21 && a.best === 1 && a.human === true && a.cpuhard === false && a.played.length === 4; }), await q(host, () => localStorage.getItem('bg-achv')));
  ok('9 はじめに埋まったときも、ホームの 🏆 に印', await q(host, () => !!JSON.parse(localStorage.getItem('bg-new') ?? '{}').rank));
  await q(host, () => localStorage.removeItem('bg-new'));
  // 5種類目の遊びで1局
  await host.click('#dock button:has-text("始める"):not([disabled])');
  const t0 = Date.now();
  await waitFor(host, () => JSON.parse(localStorage.getItem('bg-achv')).played.length === 5, null, 8000);
  await host.waitForTimeout(4700); // 札は、取ってから 4.2秒で出る（main.js の GET_WAIT_MS）
  ok('9 対局が始まったときに取ったメダルは、対局の間は札を出さない', await q(host, () => !document.querySelector('.get-pop') && !document.querySelector('.again-box')));
  ok('9 取ったら、ホームの 🏆 に印を付ける', await q(host, () => !!JSON.parse(localStorage.getItem('bg-new') ?? '{}').rank));
  await giveUp([host]);
  ok('9 取ったメダルが、結果のあとの札に出る', await waitFor(host, () => /メダル/.test(document.querySelector('.get-pop')?.textContent ?? ''), null, 12000), Date.now() - t0);
  await host.waitForTimeout(500);
  const get = await q(host, () => ({ names: document.querySelector('.get-pop .get-sub')?.textContent, imgs: [...document.querySelectorAll('.get-medals img')].map((i) => [i.getAttribute('src'), i.naturalWidth]) }));
  ok('9 札の絵と名前', get.names === '5種類' && JSON.stringify(get.imgs) === '[["img/medal/kinds5.webp",160]]', get);
  await shot(host, 'medal-get');
  await host.click('#btn-leave');
  await host.click('.invite-pop button:has-text("出る")').catch(() => {});
  await host.waitForSelector('#screen-home:not([hidden])');
  ok('9 ホームの 🏆 に新しい印', await q(host, () => !!document.querySelector('#btn-rank .tool-dot:not(.off)')));
  await host.click('#btn-rank');
  await host.waitForSelector('.medal-shelf');
  await waitFor(host, () => [...document.querySelectorAll('.medal-shelf img')].every((i) => i.naturalWidth === 160), null, 5000);
  const m = await q(host, () => ({ head: document.querySelector('.medal-shelf').previousElementSibling.textContent, list: [...document.querySelectorAll('.medal-shelf li')].map((li) => `${li.className}:${li.querySelector('b').textContent}:${li.querySelector('small').textContent}`), img: [...document.querySelectorAll('.medal-shelf img')].every((i) => i.naturalWidth === 160), over: document.querySelector('.rank-box').scrollWidth > document.querySelector('.rank-box').clientWidth, next: document.querySelector('.medal-shelf').nextElementSibling.className }));
  ok('9 棚の見出しと、まだのメダルの数', m.head === 'メダル（4/10）' && m.next === 'rank-days', m);
  ok('9 棚の10個', JSON.stringify(m.list) === JSON.stringify(['ok:初勝利:取りました', 'ok:10勝:取りました', ':50勝:21/50', ':3連勝:1/3', 'ok:人と対局:取りました', 'ok:5種類:取りました', ':20種類:5/20', `:全種類:5/${total}`, ':つよい CPU:まだ', ':5人部屋:まだ']) && m.img && !m.over, m);
  await shot(host, 'medal-shelf');
  ok('9 同じ対局を2回数えない・勝ちは増えていない', await q(host, () => { const a = JSON.parse(localStorage.getItem('bg-achv')); return a.wins === 21 && a.streak === 0 && a.seen.length === 1; }));
}
