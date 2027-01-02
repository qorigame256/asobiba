// 2027-01-02 の直しの確かめ: 通信の部品（index.html が外の置き場所から読む mqtt）だけが届かなかったときの「↻ もう一度つなぐ」と、招待のリンクで開いたときの「読み込めませんでした」「↻ もう一度」。
//   node tools/run-checks.mjs tools/probes/waku0102-b.mjs [make back link slow app old cut look calm]   （どれも1分ほど）
//   make = 部屋を作る・コードで入る・貼ったリンクで入る／ back = 読み込み直して前の席へ戻る／ link = 招待のリンクで開く／ slow = 遅れて届くだけ／ app = アプリ版
//   old・cut = 招待の道で、前の版の main.js・混ざった・404・途中で切れた・途中で止まった／ look = 招待の道の字の色と収まり／ calm = ふつうに開けたときは出ない（読み終わるまでの時間も書き出す）
// 壊す確認: node tools/break-each.mjs tools/break-plans/waku0102-b.json --jobs 1。ホームの道の同じ知らせは home-fail.mjs
import { kit, q, waitFor } from '../probe-kit.mjs';
import { ownerMark } from '../play-common.mjs';
import { site, cutIn } from './home-fail.mjs';

const ONE = ['--guests', '0', ...(process.env.APP ? ['--app', process.env.APP] : [])]; // APP=<app/ の写し> で写しを見せる
const T = { make, back, link, slow, app, old, cut, look, calm };
export const checks = Object.fromEntries(Object.keys(T).map((n) => [n, { game: 'nim', args: ONE, max: 110 }]));
export default kit(T);

const { ownerKey, storeKey } = ownerMark();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const secs = (t) => Math.round((Date.now() - t) / 100) / 10;
const NOTE = '↻ もう一度つなぐ';
// 別の端末のふり。how = 通信の部品の届き方: 'cut' 届かない・数 その秒だけ遅れる（あとから p.part.how を替えられる）。渡さなければ触らない（route を使うと、その画面ではブラウザの控えが切れるため、控えを見る確かめでは渡さない）
async function phone({ host, errs }, who, { owner = false, store = {}, size = { width: 390, height: 844 }, how = null, halts = false, init } = {}) {
  const c = await host.context().browser().newContext({ viewport: size, deviceScaleFactor: 2, locale: 'ja-JP' });
  const p = await c.newPage();
  p.setDefaultTimeout(10000);
  if (!halts) p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  p.part = { how, asked: [] };
  if (how !== null) await p.route('**/mqtt.min.js', async (r) => {
    p.part.asked.push(r.request().url());
    const h = p.part.how;
    if (h === 'cut') { await r.abort().catch(() => {}); return; }
    if (h) await sleep(h * 1000);
    await r.continue().catch(() => {});
  });
  await p.addInitScript((s) => {
    for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
    new MutationObserver(() => { const t = document.querySelector('.early-bar')?.textContent ?? ''; if (t.includes('読み込めませんでした')) sessionStorage.setItem('said', '1'); }).observe(document, { subtree: true, childList: true, characterData: true });
  }, { ...store, ...(owner ? { [storeKey]: ownerKey } : {}) });
  if (init) await p.addInitScript(init);
  return p;
}
const words = (p, sel = 'body') => q(p, (s) => (document.querySelector(s) ?? document.body).innerText.replace(/\s+/g, ' ').slice(0, 160), sel).catch(() => p.url());
// 部屋の画面に「つながりませんでした」と「↻ もう一度つなぐ」が出ている
const stuck = (p, ms = 8000) => waitFor(p, (n) => document.querySelector('#screen-play')?.hidden === false && /つながりませんでした/.test(document.querySelector('#status').textContent) && [...document.querySelectorAll('#controls button')].some((b) => b.textContent === n && b.offsetParent), NOTE, ms);
const press = (p) => p.click(`#controls button:has-text("${NOTE}")`);
const roomOf = (p) => q(p, () => new URL(location.href).searchParams.get('room'));
const lobby = (p, name, ms = 15000) => waitFor(p, (n) => document.querySelector('#screen-play')?.hidden === false && document.querySelector('.lobby-list')?.textContent.includes(n) && !/つながりませんでした/.test(document.querySelector('#status').textContent) && !/通信できません|接続中…/.test(document.querySelector('#presence-text').textContent), name, ms); // 部屋を作った人の待合室は、つながる前から出るので、帯の字も見る
const ids = (p) => q(p, () => [...document.querySelectorAll('.lobby-list li[data-m]')].map((e) => e.dataset.m).sort().join());
const ruleOf = (p) => q(p, () => [...document.querySelectorAll('#board [data-rule]')].map((e) => `${e.dataset.rule}=${e.querySelector('[aria-checked="true"], [aria-pressed="true"], .on')?.textContent ?? ''}`).join(' '));
// まだ届かないうちに押す → 同じ知らせに戻る ／ 届くようになってから押す → 部屋に入れる
async function twice({ ok }, p, what, name) {
  const t0 = await stuck(p), code = await roomOf(p), url = p.url();
  await q(p, () => { window.__same = true; });
  const before = p.part.asked.length;
  await press(p);
  await waitFor(p, () => !/つながりませんでした/.test(document.querySelector('#status').textContent), null, 2000);
  const again = await stuck(p), same = await q(p, () => window.__same === true).catch(() => false);
  ok(`${what}: まだ届かないときに押すと、部品を取りに行って、同じ画面のまま同じ知らせに戻る`, t0 && again && same && p.part.asked.length > before && p.url() === url, [t0, again, same, before, p.part.asked.length, await words(p)]);
  p.part.how = 0;
  const at = Date.now();
  await press(p).catch(() => {});
  const in_ = await lobby(p, name, 10000), took = secs(at);
  console.log(`  ${what}: 押してから ${in_ ? took : '（入れない）'} 秒`);
  ok(`${what}: 届くようになってから押すと、画面を読み込み直さずに部屋に入れる（部屋の番号も同じ）`, in_ && await roomOf(p) === code && await q(p, () => window.__same === true), [took, code, await roomOf(p), await words(p)]);
  return took;
}

async function make(ctx) {
  const { base, code, host, ok, shot } = ctx;
  await Promise.all([
    (async () => {
      const p = await phone(ctx, '作る人', { owner: true, how: 'cut', store: { 'bg-name': 'つくるひと', 'bg-mark': '🐰', 'bg-rules': '{"nim":{"last":"win","heaps":3}}' } });
      await p.goto(base);
      await p.click('.game-cat:not([data-cat="fav"]) .tile[data-id="nim"]');
      await p.click('button:has-text("部屋を作る")');
      await stuck(p);
      await shot(p, 'make-stuck');
      await twice(ctx, p, '部屋を作る', 'つくるひと');
      const s = [await words(p, '.lobby-list'), await ruleOf(p)];
      ok('部屋を作る: 名前・マーク・詳細設定がそのまま', /🐰 つくるひと/.test(s[0]) && /last=最後の1個で勝ち/.test(s[1]) && /heaps=3つ/.test(s[1]), s);
      await shot(p, 'make-in');
      await p.context().close();
    })(),
    (async () => {
      const p = await phone(ctx, '遊びを決めずに開く人', { owner: true, how: 'cut', store: { 'bg-name': 'ひらくひと' } });
      await p.goto(base);
      await p.click('#btn-open-room');
      await stuck(p);
      await p.keyboard.press('Escape'); // 招待の小窓
      await twice(ctx, p, '部屋を開いて招待', 'ひらくひと');
      await p.context().close();
    })(),
    (async () => {
      const p = await phone(ctx, 'コードの人', { owner: true, how: 'cut' });
      await p.goto(base);
      await p.click('#btn-join-open');
      await p.waitForTimeout(400);
      await p.click('#join-code');
      await p.keyboard.type(code);
      await p.fill('#ask-name', 'こーど');
      await p.press('#ask-name', 'Enter');
      await twice(ctx, p, 'コードで入る', 'こーど');
      ok('コードで入る: 部屋を作った人の画面にも並ぶ', await waitFor(host, () => /こーど/.test(document.querySelector('.lobby-list').textContent), null, 5000));
      await p.context().close();
    })(),
    (async () => {
      const p = await phone(ctx, 'リンクを貼る人', { how: 'cut' });
      await p.goto(base);
      await p.click('#join-code');
      await p.fill('#join-code', `${base}?room=${code}&openExternalBrowser=1`);
      await p.fill('#ask-name', 'はるひと');
      await p.press('#ask-name', 'Enter');
      await twice(ctx, p, 'リンクを貼って入る', 'はるひと');
      await p.context().close();
    })(),
  ]);
  // もう開いてある部屋に入る前に届くようになった: 押さなくても、そのまま入る
  const p = await phone(ctx, '先に直った人', { how: 'cut' });
  await p.goto(`${base}`);
  p.part.how = 0;
  await p.click('#join-code');
  await p.keyboard.type(code);
  await p.fill('#ask-name', 'なおった');
  const at = Date.now();
  await p.press('#ask-name', 'Enter');
  const in_ = await lobby(p, 'なおった', 10000);
  console.log(`  ホームにいる間に届くようになった: 「入る」から ${secs(at)} 秒`);
  ok('ホームにいる間に届くようになったら、押さなくても入れる', in_, await words(p));
  await p.context().close();
}

// 読み込み直して前の席へ戻る（友だち・部屋を作った人）
async function back(ctx) {
  const { base, code, host, ok } = ctx;
  const g = await phone(ctx, '戻る友だち', { how: 0 });
  await g.goto(`${base}?room=${code}`);
  await g.fill('#ask-name', 'もどるひと');
  await g.press('#ask-name', 'Enter');
  await lobby(g, 'もどるひと');
  await host.click('#board [data-rule="last"] button:has-text("最後の1個で勝ち")').catch(async () => { await q(host, () => { for (const d of document.querySelectorAll('#board details')) d.open = true; }); await host.click('#board [data-rule="last"] button:has-text("最後の1個で勝ち")'); });
  const rule = /last=最後の1個で勝ち/, was = await ids(host);
  const h = { how: 'cut', asked: [] };
  host.part = h;
  await host.route('**/mqtt.min.js', async (r) => { h.asked.push(r.request().url()); await (h.how === 'cut' ? r.abort() : r.continue()).catch(() => {}); });
  for (const [p, what, name] of [[g, '友だちが前の席へ戻る', 'もどるひと'], [host, '部屋を作った人が前の席へ戻る', 'ホスト']]) {
    p.part.how = 'cut';
    await p.reload();
    await twice(ctx, p, what, name);
    const s = [was, await ids(p), await ids(host), await ruleOf(p), await words(p, '#board')];
    ok(`${what}: 同じ席・同じ詳細設定のまま`, s[1] === was && s[2] === was && (p === g || rule.test(s[3])), s);
  }
  ok('前の席へ戻る: 友だちの画面の詳細設定も変わらない', /最後の1個で勝ち/.test(await q(g, () => document.querySelector('#board').textContent)));
  // 対局の途中で読み込み直しても、盤に戻って続きを打てる（番の人が石を取れば、もう1人の画面にも届く）
  await g.click('#dock button:has-text("準備OK")');
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(3000);
  g.part.how = 'cut';
  await g.reload();
  const t = await stuck(g);
  g.part.how = 0;
  const at = Date.now();
  await press(g);
  const on = await waitFor(g, () => !/つながりませんでした/.test(document.querySelector('#status').textContent) && document.querySelectorAll('#board .nim-stone').length > 5, null, 10000);
  console.log(`  対局の途中で戻る: 押してから ${secs(at)} 秒`);
  const left = (x) => q(x, () => document.querySelectorAll('#board .nim-stone:not(.gone)').length);
  const n = await left(host);
  let moved = false;
  for (const end = Date.now() + 12000; Date.now() < end && !moved;) {
    for (const x of [g, host]) await q(x, () => (document.querySelector('.nim-actions .btn.primary') ?? document.querySelector('.nim-stone.playable'))?.click());
    await sleep(700);
    const [a, b] = [await left(host), await left(g)];
    moved = a < n && a === b;
  }
  ok('対局の途中で読み込み直しても、押すと盤に戻り、続きを打てる', t && on && moved, [t, on, n, await left(host), await left(g), await words(g)]);
  await g.context().close();
}

const told = (p, ms = 8000) => waitFor(p, () => { const b = document.querySelector('.early-bar'); return b?.firstChild.textContent === '読み込めませんでした' && b.querySelector('button')?.textContent === '↻ もう一度' && document.querySelector('.name-ask .btn.primary')?.disabled !== false; }, null, ms);
const pressLink = (p) => p.click('.early-bar button');
const typed = (p, name, ms = 12000) => waitFor(p, (n) => document.querySelector('#ask-name')?.value === n && !document.querySelector('.early-bar') && !document.documentElement.classList.contains('early'), name, ms); // 名前が残ったまま、先へ進んだ
async function enterAs(ctx, p, what, name) {
  await p.press('#ask-name', 'Enter');
  ctx.ok(`${what}: そのまま部屋に入れる`, await waitFor(ctx.host, (n) => document.querySelector('.lobby-list')?.textContent.includes(n), name, 10000), await words(p));
}

// 招待のリンクで開いたときに、通信の部品だけが届かない
async function link(ctx) {
  const { base, code, ok, shot } = ctx;
  const p = await phone(ctx, '招待の人', { how: 'cut' });
  await p.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
  await p.fill('#ask-name', 'しょうたい');
  ok('招待のリンク: 「読み込めませんでした」と「↻ もう一度」が出る', await told(p), await words(p));
  await shot(p, 'link-told');
  await pressLink(p);
  await p.waitForTimeout(800);
  ok('招待のリンク: まだ届かないときに押すと、打った名前が残ったまま同じ知らせに戻る', await told(p, 10000) && await q(p, () => document.querySelector('#ask-name').value === 'しょうたい'), await words(p));
  p.part.how = 0;
  const at = Date.now();
  await pressLink(p);
  const on = await typed(p, 'しょうたい'), took = secs(at);
  console.log(`  招待のリンク: 押してから ${took} 秒で先へ進む`);
  ok('招待のリンク: 届くようになってから押すと、名前が残ったまま先へ進む', on, await words(p));
  await enterAs(ctx, p, '招待のリンク', 'しょうたい');
  await p.context().close();
  const p2 = await phone(ctx, '本文の遅い人', { how: 'cut' });
  await p2.route(/\?room=/, async (r) => { const res = await r.fetch(); await r.fulfill({ response: res, body: cutIn(await res.text(), '</head>', '<script src="late.js"></script></head>') }); });
  await p2.route('**/late.js', async (r) => { await sleep(900); await r.fulfill({ contentType: 'text/javascript', body: '' }); });
  await p2.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
  await p2.fill('#ask-name', 'おそいほん');
  ok('招待のリンク: 本文が遅れて届いても、知らせが出る', await told(p2), await words(p2));
  await p2.context().close();
}

// ただ遅れて届く: 押さなくても先へ進む
async function slow(ctx) {
  const { base, code, ok } = ctx;
  const list = (p, ms) => waitFor(p, () => document.querySelectorAll('#game-list .tile').length > 100, null, ms);
  await Promise.all([
    ...[10, 30].map(async (s) => {
      const p = await phone(ctx, `ホーム ${s}秒`, { owner: true, how: s, store: { 'bg-name': 'おそいほむ' } }), at = Date.now();
      await p.goto(base, { waitUntil: 'commit' });
      const on = await list(p, (s + 8) * 1000), t = secs(at);
      await p.click('.game-cat:not([data-cat="fav"]) .tile[data-id="nim"]');
      await p.click('button:has-text("部屋を作る")');
      const in_ = await lobby(p, 'おそいほむ', 15000);
      console.log(`  ${s}秒遅れ・ホーム: 一覧が出るまで ${t} 秒・部屋に入るまで ${secs(at)} 秒`);
      ok(`${s}秒遅れて届いても、押さずに部屋を作れる`, on && in_ && p.part.asked.length === 1, [t, p.part.asked.length, await words(p)]);
      await p.context().close();
    }),
    ...[10, 30].map(async (s) => {
      const p = await phone(ctx, `招待 ${s}秒`, { how: s }), name = `おそい${s}`, at = Date.now();
      await p.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
      await p.fill('#ask-name', name);
      await p.press('#ask-name', 'Enter');
      const in_ = await lobby(p, name, (s + 15) * 1000);
      console.log(`  ${s}秒遅れ・招待: 部屋に入るまで ${secs(at)} 秒`);
      ok(`${s}秒遅れて届いても、招待からは押さずに入れて、知らせも出ない`, in_ && !await q(p, () => sessionStorage.getItem('said')), await words(p));
      p.part.how = s;
      const t = Date.now();
      await p.reload({ waitUntil: 'commit' });
      const back_ = await lobby(p, name, (s + 15) * 1000);
      console.log(`  ${s}秒遅れ・読み込み直し: 部屋に戻るまで ${secs(t)} 秒`);
      ok(`${s}秒遅れて届いても、読み込み直した人は押さずに前の席へ戻る`, back_, await words(p));
      await p.context().close();
    }),
    (async () => { // 部屋を作った人: 取り直しの返事がいつまでも来ない
      const p = await phone(ctx, '返事の来ない人', { owner: true, how: 'cut', store: { 'bg-name': 'まつひと' } });
      await p.goto(base);
      await p.click('#btn-open-room');
      await stuck(p);
      await p.keyboard.press('Escape');
      p.part.how = 24;
      const at = Date.now();
      await press(p);
      const note = await stuck(p, 14000), t = secs(at), in_ = await lobby(p, 'まつひと', 20000);
      console.log(`  部屋を作った人・押してから24秒遅れて届く: もう一度押せるまで ${t} 秒・つながるまで ${secs(at)} 秒`);
      ok('部屋を作った人も、10秒返事が無ければ、つながらないと分かってもう一度押せる。そのあとで届けば、押さなくてもつながる', note && t > 9 && in_, [note, t, in_, await words(p)]);
      await p.context().close();
    })(),
    (async () => { // 一度届かず、押したあとは遅れて届く（10秒を過ぎるともう一度押せる。押しても二重につながない）
      const p = await phone(ctx, '押してから遅い人', { how: 'cut', store: { 'bg-name': 'おしてまつ' } });
      await p.goto(base);
      await p.click('#join-code');
      await p.keyboard.type(code);
      await p.press('#ask-name', 'Enter');
      await stuck(p);
      p.part.how = 14;
      const at = Date.now(), lines = [];
      p.on('websocket', (w) => lines.push([new URL(w.url()).hostname, secs(at)]));
      await press(p);
      ok('押したあとで遅れているときも、10秒を過ぎたら「↻ もう一度つなぐ」が出る', await waitFor(p, (n) => [...document.querySelectorAll('#controls button')].some((b) => b.textContent === n), NOTE, 12000) && secs(at) > 9, [secs(at), await words(p)]);
      await press(p);
      const in_ = await lobby(p, 'おしてまつ', 12000);
      await sleep(1500);
      const first = lines.filter(([, t]) => t - lines[0][1] < 4); // あとの分は、6秒返事が無いときの作り直し（main.js の renewCheck）
      console.log(`  押してから14秒遅れて届く: つないだ時刻 ${lines.map(([h, t]) => `${h} ${t}`).join('・')} 秒`);
      ok('待っている間に押し直しても、届いたらつながり、二重にはつながない（中継サーバー2つに1本ずつ）', in_ && first.length === 2 && new Set(first.map(([h]) => h)).size === 2, [in_, lines, await words(p)]);
      await p.context().close();
    })(),
  ]);
}

// アプリ版: 部品は端末の中（vendor/）。ふつうは届かないことが無いが、届かなくても害が無いこと
async function app(ctx) {
  const { base, ok } = ctx;
  const init = () => { window.Capacitor = { isNativePlatform: () => true, isPluginAvailable: () => false }; };
  const web = await (await fetch(base)).text(), from = /https:\/\/unpkg\.com\/mqtt@[^"]+/.exec(web)[0];
  const html = cutIn(web, from, 'vendor/mqtt.min.js'), body = await (await fetch(from)).text(); // tools/build-native.mjs と同じ替え方
  const open = async (who, how) => {
    const p = await phone(ctx, who, { init, store: { 'bg-name': who } });
    p.part = { how, asked: [] };
    await p.route('**/mqtt.min.js', async (r) => { p.part.asked.push(new URL(r.request().url()).pathname); await (p.part.how === 'cut' ? r.abort() : r.fulfill({ contentType: 'text/javascript', body })).catch(() => {}); });
    await p.route((u) => u.pathname === '/', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await p.goto(base);
    await p.click('#btn-open-room');
    return p;
  };
  const a = await open('あぷり', 0);
  ok('アプリ版: ふつうに部屋を作れて、部品は1回しか読まない', await lobby(a, 'あぷり') && a.part.asked.length === 1, [a.part.asked, await words(a)]);
  await a.context().close();
  const b = await open('あぷりこ', 'cut');
  await stuck(b);
  await b.keyboard.press('Escape');
  await twice(ctx, b, 'アプリ版', 'あぷりこ');
  ok('アプリ版: 取り直すのも端末の中の部品（外へは取りに行かない）', b.part.asked.every((u) => u === '/vendor/mqtt.min.js'), b.part.asked);
  await b.context().close();
}

const mainJs = async (base) => (await fetch(new URL('js/main.js', base))).text();
// 招待の道で、1回目だけ file に how を返し、知らせ → 1回押す → 名前が残ったまま先へ進む → 部屋に入れる、を見る
async function oneShot(ctx, [what, file, how], i) {
  const { base, code, ok } = ctx;
  const sv = await site(base, (at, nth) => (at === file && nth === 1 ? how : null));
  const p = await phone(ctx, what, { halts: true }), name = `なまえ${i}`;
  await p.goto(`${sv.base}?room=${code}`, { waitUntil: 'commit' });
  await p.fill('#ask-name', name);
  ok(`${what}: 「読み込めませんでした」と「↻ もう一度」が出る`, await told(p), await words(p));
  const at = Date.now();
  await pressLink(p);
  const on = await typed(p, name);
  console.log(`  ${what}: 1回押してから ${on ? secs(at) : '（進まない）'} 秒`);
  if (ok(`${what}: 1回押すと直り、打った名前が残ったまま先へ進む`, on, await words(p))) await enterAs(ctx, p, what, name);
  await p.context().close();
  sv.close();
}
async function old(ctx) {
  const main = await mainJs(ctx.base);
  await Promise.all([
    ['前の版の main.js が、無くなった部品を読もうとした', '/js/main.js', `import './gone.js';\n${main}`],
    ['前の版の部品が混ざった', '/js/near.js', 'export const before = 1;'],
    ['部品が 404', '/js/near.js', 404],
  ].map((x, i) => oneShot(ctx, x, i)));
}
async function cut(ctx) {
  const near = await (await fetch(new URL('js/near.js', ctx.base))).text();
  await Promise.all([
    ['部品が途中で切れた', '/js/near.js', 'cut'],
    ['main.js が途中で切れた', '/js/main.js', 'cut'],
    ['部品が途中で止まった', '/js/near.js', `${near}\nthrow new Error('ため');`],
    ['見た目が途中で切れた', '/css/style.css', 'cut'],
  ].map((x, i) => oneShot(ctx, x, i + 3)));
}

// 招待の道の知らせの字の色と収まり
async function look(ctx) {
  const { base, code, ok, shot } = ctx;
  const small = { width: 320, height: 568 }, big = { 'bg-view': '{"big":true}' };
  await Promise.all([['いつもの色', {}], ['夜', { store: { 'bg-skin': 'yoru' } }], ['夜・大きい字・幅320', { store: { 'bg-skin': 'yoru', ...big }, size: small }], ['横向き', { size: { width: 667, height: 375 } }]].map(async ([what, o]) => {
    const p = await phone(ctx, what, { ...o, halts: true });
    await p.route('**/js/near.js', (r) => r.abort());
    await p.goto(`${base}?room=${code}`, { waitUntil: 'commit' });
    await p.fill('#ask-name', 'みため');
    const t = await told(p);
    await sleep(400);
    const TONES = () => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const diff = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return Math.round((x + 0.05) / (y + 0.05) * 100) / 100; };
      const box = document.querySelector('.early-pop .invite-box'), bar = document.querySelector('.early-bar'), say = bar.firstChild, btn = bar.querySelector('button'), css = (e) => getComputedStyle(e), x = box.getBoundingClientRect(), b = btn?.getBoundingClientRect();
      const root = document.documentElement, was = root.dataset.skin, skins = [...document.querySelector('#early-css').textContent.matchAll(/data-skin="([a-z]+)"/g)].map((k) => k[1]);
      const now = diff(css(say).color, css(bar).backgroundColor);
      const all = ['', ...skins].map((k) => { if (k) root.dataset.skin = k; else delete root.dataset.skin; return diff(css(say).color, css(bar).backgroundColor); });
      if (was) root.dataset.skin = was; else delete root.dataset.skin;
      return { now, low: Math.min(...all), n: all.length, inside: x.left >= 0 && x.right <= innerWidth && root.scrollWidth <= innerWidth, hit: !btn || document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) === btn, bar: Math.round(bar.getBoundingClientRect().height) };
    };
    const m = await q(p, TONES);
    await shot(p, `look-${what}`);
    if (process.env.SHOT_DIR) await p.locator('.early-pop .invite-box').screenshot({ path: `${process.env.SHOT_DIR}/link-${what}.png` }); // 前と後を並べる絵（SHOT_DIR=<フォルダ>）
    console.log(`  ${what}: 「読み込めませんでした」の明るさの差 ${m.now}・いちばん小さい色の組 ${m.low}（${m.n}組）・帯の高さ ${m.bar}px`);
    ok(`${what}: 招待の道の「読み込めませんでした」が、どの色の組でも読める（明るさの差 4.5 以上）`, t && m.n > 15 && m.low >= 4.5, m);
    ok(`${what}: 知らせが画面の幅に収まり、ボタンを押せる`, m.inside && m.hit, m);
    await p.context().setOffline(true);
    let free;
    await p.route((u) => u.pathname === '/', async (r) => { await new Promise((f) => { free = f; }); await r.abort().catch(() => {}); });
    await p.context().setOffline(false);
    await pressLink(p);
    await waitFor(p, () => document.querySelector('.early-bar')?.textContent === '読み込んでいます…', null, 3000);
    const w = await q(p, TONES);
    ok(`${what}: 押したあとの「読み込んでいます…」も同じ`, w.low >= 4.5, [m, w]);
    free?.();
    await p.context().close();
  }));
}

// ふつうに開けたとき: 一瞬も出ない・読み終わるまでの時間（3回ずつ。前の版は APP=<写し> で測る）
async function calm(ctx) {
  const { base, code, ok } = ctx;
  for (const [what, at, owner] of [['招待', `?room=${code}`, false], ['ホーム', '', true]]) {
    const t = [];
    let said = false;
    for (let i = 0; i < 3; i++) {
      const sv = await site(base), p = await phone(ctx, `${what}${i}`, { owner });
      for (let k = 0; k < 2; k++) { // 1回目（控えなし）と2回目（控えあり）
        await p.goto(sv.base + at, { waitUntil: 'commit' });
        await waitFor(p, (o) => (o ? document.querySelectorAll('#game-list .tile').length > 100 : !document.documentElement.classList.contains('early') && !!document.querySelector('#ask-name')), owner, 15000);
        await p.waitForLoadState('load');
        t.push(await q(p, () => Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd || performance.now())));
      }
      await sleep(300);
      said ||= !!await q(p, () => sessionStorage.getItem('said'));
      await p.context().close();
      sv.close();
    }
    console.log(`  ${what}: 読み終わるまで 1回目 ${t.filter((_, i) => i % 2 === 0).join('・')}ms／2回目 ${t.filter((_, i) => i % 2).join('・')}ms`);
    ok(`${what}: ふつうに開けたときは「読み込めませんでした」が一瞬も出ない`, !said);
  }
}
