// 招待でない開き方（ホーム画面のアイコン・ブックマーク・部屋の読み込み直し）で、部品が届かない・動き出さないときの「読み込めませんでした」「↻ もう一度」（2027-01-01。app/index.html の earlyHome）の確かめ。
//   node tools/run-checks.mjs tools/probes/home-fail.mjs [mix lost halt calm back app look]   （どれも1分以内）
//   mix = 前の版のファイルが控えに残って混ざった・lost = 届かない・halt = 途中で例外が出た・calm = ふつうに開けたときは一瞬も出ない・back = 部屋へ戻る読み込み直し・app = アプリ版・look = 見た目
// 招待の道の同じ知らせは tools/probes/uiux42.mjs の bad・mix。壊す確認: node tools/break-each.mjs tools/break-plans/home-fail.json --jobs 2
import crypto from 'node:crypto';
import http from 'node:http';
import { kit, q, waitFor } from '../probe-kit.mjs';
import { ownerMark } from '../play-common.mjs';

const ONE = ['--guests', '0', ...(process.env.APP ? ['--app', process.env.APP] : [])]; // APP=<app/ の写し> で写しを見せる
export const checks = Object.fromEntries(['mix', 'lost', 'halt', 'calm', 'back', 'app', 'look'].map((n) => [n, { game: 'nim', args: ONE, max: 110 }]));
export default kit({ mix, lost, halt, calm, back, app, look });

const { ownerKey, storeKey } = ownerMark();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 公開サイトと同じ控え（届いたものは10分・404 は覚えない）を付けて返すサーバー。route を使うとブラウザの控えが切れるため。
//   swap(道, 何回目に頼まれたか) が返した物を、本物の代わりに送る: 字・404・'cut'（半分まで送って切る）・null＝本物。約束を返せば、済むまで待たせる。sent = [道, 中身まで送ったか]
export async function site(base, swap = () => null) {
  const times = {}, sent = [];
  const s = http.createServer(async (req, res) => {
    const at = new URL(req.url, base).pathname;
    times[at] = (times[at] ?? 0) + 1;
    const own = await swap(at, times[at]), r = await fetch(new URL(at.slice(1), base)), real = Buffer.from(await r.arrayBuffer());
    if (own === 404 || (own === null && !r.ok)) { res.writeHead(404, { 'content-type': 'text/html' }); res.end('404'); return; }
    const type = r.ok ? r.headers.get('content-type') : 'text/javascript';
    if (own === 'cut') { res.writeHead(200, { 'content-type': type, 'content-length': real.length }); res.write(real.subarray(0, real.length >> 1)); setTimeout(() => res.destroy(), 100); return; }
    const body = own === null ? real : Buffer.from(own), etag = `"${crypto.createHash('sha1').update(body).digest('hex')}"`, same = req.headers['if-none-match'] === etag;
    sent.push([at, !same]);
    res.writeHead(same ? 304 : 200, { 'content-type': type, 'cache-control': 'max-age=600', etag });
    res.end(same ? undefined : body);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  return { base: `http://localhost:${s.address().port}/`, sent, close: () => { s.closeAllConnections(); s.close(); } };
}
// 別の端末のふり。owner = 持ち主の端末（ほかの人のホームには一覧が無い）。知らせが一瞬でも出たら、タブごとの保存に書き留める（読み込み直しても残る）
async function phone({ host, errs }, who, { owner = false, store = {}, size = { width: 390, height: 844 }, halts = false, init } = {}) {
  const c = await host.context().browser().newContext({ viewport: size, deviceScaleFactor: 2, locale: 'ja-JP' });
  const p = await c.newPage();
  p.setDefaultTimeout(10000);
  if (!halts) p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`)); // わざと止める画面では数えない
  await p.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    new MutationObserver(() => { if (document.querySelector('.early-pop')) sessionStorage.setItem('said', '1'); }).observe(document, { subtree: true, childList: true });
  }, { ...store, ...(owner ? { [storeKey]: ownerKey } : {}) });
  if (init) await p.addInitScript(init);
  return p;
}
const TOLD = () => { const b = document.querySelector('.early-home .early-bar'); return b?.firstChild.textContent === '読み込めませんでした' && b.querySelector('button')?.textContent === '↻ もう一度' && b.getBoundingClientRect().height > 0; };
const told = (p) => waitFor(p, TOLD, null, 8000);
const press = (p) => p.click('.early-home button');
const said = (p) => q(p, () => sessionStorage.getItem('said') === '1');
// ホームが出た: 知らせが無く、持ち主なら一覧、ほかの人なら一言がある
const HOME = (owner) => !!document.querySelector('main') && !document.querySelector('.early-pop') && !document.documentElement.classList.contains('early') && getComputedStyle(document.querySelector('main')).visibility === 'visible' && document.querySelector('#screen-home').getBoundingClientRect().height > 0
  && (localStorage.getItem(owner) ? document.querySelectorAll('#game-list .tile').length > 100 : document.querySelector('#home-lead').textContent === '部屋は持ち主が作ります。');
const home = (p, ms = 10000) => waitFor(p, HOME, storeKey, ms);
const words = (p) => q(p, () => (document.querySelector('.early-pop') ?? document.body).innerText.replace(/\s+/g, ' ').slice(0, 120));
export const cutIn = (text, at, put) => { if (text.split(at).length !== 2) throw new Error(`1か所でない: ${at}`); return text.replace(at, () => put); };
const mainJs = async (base) => (await fetch(new URL('js/main.js', base))).text();

// 前の版のファイルが控えに残っていて、新しい版と混ざった
async function mix(ctx) {
  const { base, ok, shot } = ctx;
  // (a) 書き出しの名前が合わない部品
  const sv = await site(base, (at, nth) => (at === '/js/near.js' && nth === 1 ? 'export const before = 1;' : null)); // 今の main.js が読むものが無い、前の版の near.js
  const p = await phone(ctx, '混ざった人', { owner: true, halts: true });
  await p.goto(sv.base, { waitUntil: 'commit' });
  ok('前の版のファイルが混ざると、「読み込めませんでした」と「↻ もう一度」が出る', await told(p), await words(p));
  await shot(p, 'mix');
  await p.context().setOffline(true);
  await q(p, () => { const b = document.querySelector('.early-bar'); window.__say = []; new MutationObserver(() => window.__say.push(b.firstChild.textContent)).observe(b, { subtree: true, childList: true, characterData: true }); });
  await press(p);
  const stay = await told(p), say = await q(p, () => window.__say ?? null).catch(() => null);
  ok('電波の無いまま押すと、「読み込んでいます…」のあと、ブラウザのエラーの画面にならずに元の知らせに戻る', stay && say?.includes('読み込んでいます…'), [say, await words(p).catch(() => p.url())]);
  await p.context().setOffline(false);
  const n = sv.sent.length;
  await press(p);
  ok('電波が戻ってから押すと直り、ホームの一覧が出る', await home(p), await words(p));
  const asked = sv.sent.slice(n).filter(([at]) => /\.(js|css)$/.test(at)), got = asked.filter(([, body]) => body).map(([at]) => at);
  ok('全部のファイルを確かめ、中身を取り直すのは違うファイルだけ', asked.length > 180 && got.join() === '/js/near.js', [asked.length, got]);
  await p.context().close();
  sv.close();
  // (b) もう無くなった部品を、前の版の main.js が読もうとする（読み込み直すだけでは、控えの main.js をまた使って直らない）
  const old = `import './gone.js';\n${await mainJs(base)}`;
  const sv2 = await site(base, (at, nth) => (at === '/js/main.js' && nth === 1 ? old : null));
  const p2 = await phone(ctx, '前の main.js の人', { halts: true });
  await p2.goto(sv2.base, { waitUntil: 'commit' });
  ok('前の版の main.js が、無くなった部品を読もうとしたときも出る', await told(p2), await words(p2));
  await press(p2);
  ok('押すと、控えの main.js も取り直して直る', await home(p2), await words(p2));
  await p2.context().close();
  sv2.close();
}

// 届かない（404・途中で切れた）
async function lost(ctx) {
  const { base, ok } = ctx;
  const one = async ([what, file, how, owner]) => {
    let free;
    const rest = new Promise((r) => { free = r; });
    const css = file.endsWith('.css');
    const sv = await site(base, async (at, nth) => { if (at === '/js/robo.js' && nth === 1) await rest; return at === file && nth === 1 ? how : null; }); // 残りがまだ届いていないうちに知らせるかも見る
    const p = await phone(ctx, what, { owner, halts: true });
    await p.goto(sv.base, { waitUntil: 'commit' });
    const t = await told(p);
    ok(`${what}と、残りを待たずに「読み込めませんでした」と「↻ もう一度」が出る`, t, await words(p));
    free();
    if (css) { await sleep(1500); const m = await q(p, () => getComputedStyle(document.querySelector('main')).visibility); ok(`${what}: 残りが届いても、見た目の無いホームは出さない`, await q(p, TOLD) && m === 'hidden', [m, await words(p)]); }
    await press(p);
    ok(`${what}: 押すと直り、ホームが出る`, await home(p), await words(p));
    await p.context().close();
    sv.close();
  };
  await Promise.all([['部品が 404 だ', '/js/near.js', 404, true], ['部品が途中で切れる', '/js/near.js', 'cut', false], ['main.js が途中で切れる', '/js/main.js', 'cut', true]].map(one));
  await Promise.all([['main.js が 404 だ', '/js/main.js', 404, false], ['見た目が 404 だ', '/css/style.css', 404, true], ['見た目が途中で切れる', '/css/style.css', 'cut', false]].map(one));
  // 本文が遅れて届き、知らせを出す台本より先に失敗が分かったとき（本文の前に、0.6秒かかる台本をはさむ）
  const html = cutIn(await (await fetch(base)).text(), '</head>', '<script src="late.js"></script></head>');
  const sv = await site(base, async (at) => { if (at === '/late.js') { await sleep(600); return ''; } return at === '/' ? html : at === '/css/style.css' ? 404 : null; });
  const p = await phone(ctx, '本文の遅い人', { halts: true });
  await p.goto(sv.base, { waitUntil: 'commit' });
  ok('見た目が届かないことが、知らせを出す台本より先に分かったときも出る', await told(p), await words(p));
  await p.context().close();
  sv.close();
}

// 全部届いたのに、途中で例外が出た
async function halt(ctx) {
  const { base, ok, shot } = ctx;
  const main = await mainJs(base), near = await (await fetch(new URL('js/near.js', base))).text(), stop = "throw new Error('ため');\n";
  await Promise.all([
    ['部品の中で', '/js/near.js', near + '\n' + stop, false],
    ['main.js の途中（一覧を作ったあと）で', '/js/main.js', cutIn(main, '\nfunction startUp() {', `\n${stop}function startUp() {`), true],
    ['起動の終わり（ホームを出したあと）で', '/js/main.js', cutIn(main, '    if (appRoom) appRoomNotice(appRoom);', `    ${stop}`), true],
  ].map(async ([what, file, body, listed], i) => {
    const sv = await site(base, (at, nth) => (at === file && nth === 1 ? body : null));
    const p = await phone(ctx, what, { owner: true, halts: true });
    await p.goto(sv.base, { waitUntil: 'commit' });
    ok(`${what}例外が出ると、知らせと「↻ もう一度」が出る`, await told(p), await words(p));
    await shot(p, `halt-${i}`);
    await p.keyboard.press('Escape');
    await p.mouse.click(195, 40); // 幕を押す
    await sleep(300);
    const s = await q(p, () => ({ tiles: document.querySelectorAll('#game-list .tile').length, grip: !!document.querySelector('.early-pop .pop-grip'), guard: history.state?.bgGuard === true }));
    ok(`${what}: 動き出せていない画面なので、引いて・戻るで・幕を押して閉じられない`, await q(p, TOLD) && !s.grip && !s.guard && (s.tiles > 100) === listed, s);
    await press(p);
    ok(`${what}: 押すと直り、ホームの一覧が出る`, await home(p), await words(p));
    await p.context().close();
    sv.close();
  }));
  // 知らせたあとで動き出した（ブラウザによって load の順が違ったときの守り。部品の1つを、読めてから2秒待たせて作る）
  const sv = await site(base, (at) => (at === '/js/near.js' ? near + '\nawait new Promise((r) => { setTimeout(r, 2000); });' : null));
  const p = await phone(ctx, 'あとから動く人', { owner: true });
  await p.goto(sv.base, { waitUntil: 'commit' });
  const first = await told(p);
  ok('知らせたあとで動き出したら、知らせが消えてホームの一覧が出る', first && await home(p), [first, await words(p)]);
  await p.context().close();
  sv.close();
}

// ふつうに開けたとき・遅いだけのときは、一瞬も出ない
async function calm(ctx) {
  const { base, ok } = ctx;
  const late = (file, ms) => async (at, nth) => { if (at === file && nth === 1) await sleep(ms); return null; };
  const unmarked = cutIn(await mainJs(base), 'window.earlyHome ?? null', 'null'); // この知らせを知らない、前の版の main.js
  await Promise.all([
    ['ふつうに開けた（持ち主・夜）', { owner: true, store: { 'bg-skin': 'yoru' } }, () => null],
    ['ふつうに開けた（ほかの人）', {}, () => null],
    ['部品が12秒遅れた', { owner: true }, late('/js/near.js', 12000), 20000],
    ['見た目が4秒遅れた', {}, late('/css/style.css', 4000)],
    ['前の版の main.js が控えから動いた', { owner: true }, (at, nth) => (at === '/js/main.js' && nth === 1 ? unmarked : null)],
  ].map(async ([what, o, swap, ms]) => {
    const sv = await site(base, swap), p = await phone(ctx, what, o);
    await p.goto(sv.base, { waitUntil: 'commit' });
    const open = await home(p, ms ?? 12000);
    await p.waitForLoadState('load');
    await sleep(700);
    ok(`${what}ときは、知らせは一瞬も出ずにホームが出る`, open && !await said(p) && await q(p, HOME, storeKey), [open, await said(p), await words(p)]);
    await p.context().close();
    sv.close();
  }));
  // 読み込みの途中で、読み込み直す・ほかのページへ移る
  const sv = await site(base, late('/js/near.js', 2500)), p = await phone(ctx, '途中で移る人', { halts: true });
  await p.goto(sv.base, { waitUntil: 'commit' });
  await sleep(600);
  await p.reload({ waitUntil: 'commit' });
  ok('途中で読み込み直しても、出ない', await home(p) && !await said(p), await words(p));
  await p.context().close();
  const sv2 = await site(base, late('/js/near.js', 2500)), p2 = await phone(ctx, '途中で規約へ移る人', { halts: true });
  await p2.goto(sv2.base, { waitUntil: 'commit' });
  await sleep(600);
  await p2.click('a[href="privacy.html"]');
  await p2.waitForURL(/privacy/);
  ok('途中でほかのページへ移っても、出ない', !await said(p2), await said(p2));
  await p2.context().close();
  sv.close();
  sv2.close();
}

// 部屋の人の読み込み直し（?room= があり、前の席へ戻る人）
async function back(ctx) {
  const { host, base, ok, join } = ctx;
  const g = await join('みか');
  ctx.errs.length = 0;
  const asked = [];
  for (const p of [g, host]) p.on('dialog', (d) => asked.push(d.type()));
  const who = (p) => q(p, () => [...document.querySelectorAll('.lobby-faces li[data-m]')].map((e) => (/みか/.test(e.textContent) ? 'みか ' : '') + e.dataset.m).sort().join()); // 待合室の人の id。入り直した（別の人になった）なら替わる
  await waitFor(host, () => /みか/.test(document.querySelector('#board').textContent), null, 8000);
  const was = await who(host);
  const inRoom = (p) => waitFor(p, () => !document.querySelector('.early-pop') && !document.querySelector('.invite-pop') && !document.querySelector('#screen-play').hidden && /みか/.test(document.querySelector('#board').textContent), null, 10000);
  const gone = (r) => r.fulfill({ status: 404, body: '404' });
  for (const [p, what, file, change] of [
    [g, '友だちの端末に部品が届かない', '**/js/near.js', gone],
    [g, '友だちが部屋へ入ったあとで止まった', '**/js/main.js', async (r) => r.fulfill({ contentType: 'text/javascript', body: cutIn(await mainJs(base), '\n  takeEarly()?.pop?.remove();', "\n  throw new Error('ため');") })],
    [host, '部屋を作った人の端末に部品が届かない', '**/js/near.js', gone],
  ]) {
    await p.route(file, change);
    await p.reload({ waitUntil: 'commit' });
    ok(`${what}ときは、部屋の読み込み直しでも知らせが出る（名前は聞かない）`, await told(p) && await q(p, () => !document.querySelector('#ask-name')), await words(p));
    await p.unroute(file);
    asked.length = 0;
    await press(p);
    ok(`${what}: 押すと、確認の窓を出さずに、同じ人のまま部屋へ戻る`, await inRoom(p) && !asked.length && await who(g) === was && await who(host) === was, [asked, was, await who(g), await who(host), await words(p)]);
  }
  ctx.errs.length = 0; // わざと止めた分
}

// アプリ版（部品はいつも端末の中）: ふつうに開けたときも、途中で例外が出たときも、今までどおり
async function app(ctx) {
  const { base, ok } = ctx;
  const init = () => { window.Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => false }; };
  const p = await phone(ctx, 'アプリの人', { init });
  await p.goto(base);
  const tiles = (x) => waitFor(x, () => document.querySelectorAll('#game-list .tile').length > 100, null, 10000);
  ok('アプリ版: ふつうに開けたら、一覧が出て、知らせは出ない', await tiles(p) && !await said(p), await words(p));
  await p.context().close();
  const sv = await site(base, async (at) => (at === '/js/main.js' ? cutIn(await mainJs(base), '    if (appRoom) appRoomNotice(appRoom);', "    throw new Error('ため');") : null));
  const p2 = await phone(ctx, 'アプリで止まった人', { init, halts: true });
  await p2.goto(sv.base);
  await tiles(p2);
  await sleep(500);
  ok('アプリ版: 途中で例外が出ても、知らせで画面をふさがない（読み込み直しても同じなので）', !await said(p2), await words(p2));
  await p2.click('#game-list .tile');
  ok('アプリ版: 出ていた一覧は、今までどおり押せる', await waitFor(p2, () => !!document.querySelector('.invite-pop'), null, 3000));
  await p2.context().close();
  sv.close();
}

// 見た目: 字の大きさ・幅320・横向き・暗い色の組・style.css が届かないとき
async function look(ctx) {
  const { base, ok, shot } = ctx;
  const small = { width: 320, height: 568 }, big = { 'bg-view': '{"big":true}' };
  for (const set of [
    [['いつもの色', {}], ['夜', { store: { 'bg-skin': 'yoru' } }], ['夜・大きい字・幅320', { store: { 'bg-skin': 'yoru', ...big }, size: small }], ['横向き', { size: { width: 667, height: 375 } }]],
    [['見た目なし', {}, true], ['見た目なし・夜・大きい字・幅320', { store: { 'bg-skin': 'yoru', ...big }, size: small }, true], ['PC', { size: { width: 1280, height: 800 } }]],
  ]) await Promise.all(set.map(async ([what, o, bare]) => {
    const p = await phone(ctx, what, { ...o, halts: true });
    await p.route(bare ? '**/css/style.css' : '**/js/near.js', (r) => r.abort());
    await p.goto(base, { waitUntil: 'commit' });
    const t = await told(p);
    await sleep(400);
    const m = await q(p, () => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const diff = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return Math.round((x + 0.05) / (y + 0.05) * 100) / 100; };
      const box = document.querySelector('.early-pop .invite-box'), bar = document.querySelector('.early-bar'), say = bar.firstChild, btn = bar.querySelector('button'), css = (e) => getComputedStyle(e), b = btn.getBoundingClientRect(), x = box.getBoundingClientRect();
      const root = document.documentElement, was = root.dataset.skin, skins = [...document.querySelector('#early-css').textContent.matchAll(/data-skin="([a-z]+)"/g)].map((k) => k[1]);
      const tones = ['', ...skins].map((k) => { if (k) root.dataset.skin = k; else delete root.dataset.skin; return [k || 'std', diff(css(say).color, css(bar).backgroundColor), diff(css(btn).color, css(btn).backgroundColor)]; });
      if (was) root.dataset.skin = was; else delete root.dataset.skin;
      return { box: [x.left, x.top, x.width, x.height].map(Math.round), btn: [b.width, b.height].map(Math.round), font: Math.round(say.getBoundingClientRect().height / 1.6 * 10) / 10, wide: root.scrollWidth - innerWidth, inside: x.left >= 0 && x.right <= innerWidth && x.top >= 0 && x.bottom <= innerHeight, top: document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === btn, main: css(document.querySelector('main')).visibility, low: Math.min(...tones.flatMap((k) => k.slice(1))), tones: tones.length };
    });
    await shot(p, `look-${what}`);
    console.log(`  ${what}: 箱 ${m.box.join(' ')}・ボタン ${m.btn.join('×')}・字 ${m.font}px・明るさの差がいちばん小さい色の組 ${m.low}（${m.tones}組）`);
    ok(`${what}: 知らせが画面の中に収まり、ボタンを押せる`, t && m.inside && m.wide <= 0 && m.top && m.btn[1] >= 30, m);
    ok(`${what}: どの色の組でも読める（明るさの差 4.5 以上）`, m.tones > 15 && m.low >= 4.5, m);
    ok(`${what}: 後ろのホームは、見た目が無いときだけ隠す`, m.main === (bare ? 'hidden' : 'visible'), m.main);
    if (/大きい字/.test(what)) ok(`${what}: 「字の大きさ: 大きい」が効いている`, m.font > 15, m.font);
    await p.context().close();
  }));
}
