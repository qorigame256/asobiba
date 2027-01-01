// docs/未確認のもの.md のうち、アプリ版のふりの画面・ホーム・画面の幅の行を、画面に出さないブラウザの本物の画面で確かめる（2027-01-01。tools/probe-kit.mjs の形）。
// 流す前に node tools/build-native.mjs（アプリ版の native/www を、いまの app/ から作る）。流すのは node tools/run-checks.mjs tools/probes/unverified-0101-g1.mjs [名前 …]
//   app-ads    … 全画面の広告は3局に1回だけ。「🎰 ほかの遊び」・「← ホーム」・みんなでお開きの「🏠 ホームへ」の前に1回出て、閉じてから押した動きへ進む。「広告を消す」を買った人には出ない
//   app-find   … さがした結果の 🔒 の札で開け方の小窓が出て、閉じると字と結果が残る。広告で開けると結果の札の 🔒 も外れる
//   app-hoshi  … 星空を買うと「暗いときの色」に出て、「端末に合わせる」で端末を暗くすると当たる。買っていない端末とウェブ版には出ない
//   app-day    … 開いたまま0時をまたぐ・裏にいる間に翌日になる・部屋にいる間に0時をまたぐ・部屋の中で広告を見る のどれでも、ホームの「今日の遊び」・🔒・残りの回数がいまの日付と合う
//   app-docs   … アプリ版の規約の2枚を幅390・320と4つの色で。お問い合わせの広告の一言はアプリ版だけ
//   rule-390・rule-320 … 全部のゲームの待合室の詳細設定を、部屋を作った人とゲスト（✋ が付く）の画面で測る。2段になる行の数を書き出し、いちばん高い3つを撮る
//   land-bombs・land-beach … 2色爆弾・ビーチフラッグスを横向き（667x375・812x375・667x300・向きを変えて横に）で始めると、盤が全部見える所へ送られる
//   low-1〜3   … 盤のゲーム全部（yoko-boards.mjs の一覧）を、高さ300（Safari の帯で低いとき）と、左右47pxの切り欠きで。どの押す所も画面の中で触れ、右の列に重ならず、切り欠きの下へ入らない（BOARD=gobble のように付けると、その盤だけ）
//   open-title … その日に初めて開いたときのタイトル。字が左から順にめくれ、約1.5秒で終わる（描き始めが遅れる端末でも途中で打ち切られない）。押すとすぐ終わる。2回目と動きを減らす設定では出ない
//   wide       … パソコンのよくある4つの幅（1366・1536・1920・2560）で、ホームと待合室が2列・横にはみ出さない・列が重ならない。待合室の左右の列の下の空きを書き出す
//   notch      … iPhone の時計・カメラの切り欠き（縦は上59・下34、横は左右59・下21）をまねて、ホーム・待合室・対局・「通信が切れました」の帯の字とボタンが、切り欠きの下へ入らない
//   home-recent … 対局のあとホームへ戻ると「さっき遊んだ」の先頭がいま遊んだゲームになり、見ていた札の位置はそのまま。はじめて遊んだゲームの点は、戻ってからはじけて「まだ」の本数が減る
// 部屋は手元の仮の中継サーバー（fake-broker.mjs）で作り、公開の中継サーバーには増やさない（play-two.mjs が先に作るホストの部屋が1つあるだけ）。
// 直した写しで流すときは APP=<app の写しのフォルダ>。アプリ版はその写しから一時フォルダに作り直す（wwwDir）。壊す計画は tools/break-plans/unverified-0101-g1.json。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kit, q, waitFor, grabState } from '../probe-kit.mjs';
import { ROOT, GAMES, ownerMark, ruleEvals, startServer } from '../play-common.mjs';
import { startBroker, wire } from './fake-broker.mjs';
import { checks as YOKO } from './yoko-boards.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
const G0 = ['--guests', '0', ...APP];
export const checks = {
  'app-ads': { game: 'tictactoe', args: G0, max: 100 },
  'app-find': { game: 'tictactoe', args: G0, max: 100 },
  'app-hoshi': { game: 'tictactoe', args: G0, max: 100 },
  'app-day': { game: 'tictactoe', args: G0, max: 100 },
  'app-docs': { game: 'tictactoe', args: G0, max: 100 },
  'rule-390': { game: 'tictactoe', args: G0, max: 100 },
  'rule-320': { game: 'tictactoe', args: G0, max: 100 },
  'land-bombs': { game: 'tictactoe', args: G0, max: 100 },
  'land-beach': { game: 'tictactoe', args: G0, max: 100 },
  'low-1': { game: 'tictactoe', args: G0, max: 100 },
  'low-2': { game: 'tictactoe', args: G0, max: 100 },
  'low-3': { game: 'tictactoe', args: G0, max: 100 },
  'open-title': { game: 'tictactoe', args: G0, max: 100 },
  'home-recent': { game: 'tictactoe', args: G0, max: 100 },
  'wide': { game: 'tictactoe', args: G0, max: 100 },
  'notch': { game: 'tictactoe', args: G0, max: 100 },
};
export default kit({ 'app-ads': appAds, 'app-find': appFind, 'app-hoshi': appHoshi, 'app-day': appDay, 'app-docs': appDocs, 'rule-390': (ctx) => ruleRows(ctx, 390), 'rule-320': (ctx) => ruleRows(ctx, 320), 'land-bombs': (ctx) => landCanvas(ctx, 'bombs'), 'land-beach': (ctx) => landCanvas(ctx, 'beach'), 'low-1': (ctx) => lowBoards(ctx, 0), 'low-2': (ctx) => lowBoards(ctx, 1), 'low-3': (ctx) => lowBoards(ctx, 2), 'open-title': openTitle, 'home-recent': homeRecent, 'wide': wide, 'notch': notch });

/* ---------- 部品 ---------- */
const P = 'io.github.qorigame256.asobiba.';
const ALL = P + 'allgames', SET = P + 'allgamesnoads', HOSHI = P + 'skin.hoshi';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// アプリ版の中身のフォルダ。APP（直した写し）があれば、build-native.mjs と同じ置き換えをして作り直す
function wwwDir() {
  const www = path.join(ROOT, 'native', 'www');
  if (!process.env.APP) return www;
  const from = path.resolve(process.env.APP), to = fs.mkdtempSync(path.join(os.tmpdir(), 'g1-www-')); // 同時に流しても取り合わないよう、回ごとに別の場所
  process.on('exit', () => fs.rmSync(to, { recursive: true, force: true }));
  fs.cpSync(www, to, { recursive: true });
  fs.cpSync(from, to, { recursive: true });
  const put = (file, pairs) => {
    const f = path.join(to, file);
    let t = fs.readFileSync(f, 'utf8');
    for (const [a, b] of pairs) { if (!t.includes(a)) throw new Error(`${file} に置き換える字が無い: ${a}`); t = t.replace(a, () => b); }
    fs.writeFileSync(f, t);
  };
  put('index.html', [[/https:\/\/unpkg\.com\/mqtt@[^"]+/.exec(fs.readFileSync(path.join(to, 'index.html'), 'utf8'))?.[0] ?? '（mqtt の住所）', 'vendor/mqtt.min.js'], ['<script type="module" src="js/main.js"></script>', '<script src="vendor/capacitor.js"></script>\n<script type="module" src="js/main.js"></script>']]);
  put('js/main.js', [[/https:\/\/unpkg\.com\/qrcode-generator@[^'"]+/.exec(fs.readFileSync(path.join(to, 'js', 'main.js'), 'utf8'))?.[0] ?? '（qrcode の住所）', 'vendor/qrcode.js']]);
  return to;
}
let appBase = null;
const appUrl = async () => (appBase ??= (await startServer(wwwDir())).base);

// アプリの殻の偽物（unlock-shots.mjs・app-ad-again.mjs と同じ作り）。全画面の広告は adMs の間、画面をおおって裏にいる印も出す。リワード広告は見終わる
function fakeShell({ owned, adMs }) {
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  const listeners = {}, m = (name, rtype = 'promise') => ({ name, rtype });
  const fire = (ev, data = {}) => (listeners[ev] ?? []).forEach((fn) => fn(data));
  let hid = false;
  window.__hide = (v) => { hid = v; document.dispatchEvent(new Event('visibilitychange')); };
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hid });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hid ? 'hidden' : 'visible') });
  window.__inter = 0;
  const names = {
    NativePurchases: ['getProduct', 'getPurchases', 'purchaseProduct', 'restorePurchases', 'removeListener'],
    AdMob: ['requestConsentInfo', 'showConsentForm', 'trackingAuthorizationStatus', 'requestTrackingAuthorization', 'initialize', 'setApplicationMuted', 'showBanner', 'hideBanner', 'resumeBanner', 'removeBanner', 'prepareInterstitial', 'showInterstitial', 'prepareRewardVideoAd', 'showRewardVideoAd', 'removeListener'],
  };
  window.Capacitor = {
    PluginHeaders: Object.entries(names).map(([name, list]) => ({ name, methods: [...list.map((x) => m(x)), m('addListener', 'callback')] })),
    nativePromise: async (plugin, method, a) => {
      if (method === 'getProduct') return { product: { identifier: a.productIdentifier, priceString: '¥160' } };
      if (method === 'getPurchases') return { purchases: owned.map((id) => ({ productIdentifier: id })) };
      if (method === 'purchaseProduct') { owned.push(a.productIdentifier); return { productIdentifier: a.productIdentifier }; }
      if (method === 'requestConsentInfo') return { status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true };
      if (method === 'trackingAuthorizationStatus') return { status: 'authorized' };
      if (method === 'prepareInterstitial') setTimeout(() => fire('interstitialAdLoaded'), 100);
      if (method === 'showInterstitial') {
        window.__inter++;
        const c = Object.assign(document.createElement('div'), { id: 'fake-inter', textContent: '全画面の広告' });
        c.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#345;color:#fff;display:grid;place-items:center;font-size:30px';
        document.documentElement.append(c);
        window.__hide(true);
        setTimeout(() => { c.remove(); window.__hide(false); fire('interstitialAdDismissed'); }, adMs);
      }
      if (method === 'showRewardVideoAd') return new Promise((done) => { setTimeout(() => { fire('onRewardedVideoAdReward', { type: 'coin', amount: 1 }); done({ type: 'coin', amount: 1 }); setTimeout(() => fire('onRewardedVideoAdDismissed'), 80); }, 200); });
      return {};
    },
    nativeCallback: (plugin, method, a, cb) => { if (method === 'addListener') (listeners[a.eventName] ??= []).push(cb); return `cb${Math.random()}`; },
  };
}
// 1つの端末（保存が別々の入れ物）を開く。app: アプリ版のふり（{ owned, adMs }）か、null でウェブ版（owner: 部屋を作れる持ち主の端末か）。nets: 仮の中継サーバー。prep: ページを開く前に呼ぶ
async function phone(ctx, who, { app = null, nets = null, w = 390, h = 844, dsf = 2, calm = false, dark = false, ls = {}, prep = null, touch = true, owner = true } = {}) {
  const c = await ctx.host.context().browser().newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', isMobile: touch, hasTouch: touch, colorScheme: dark ? 'dark' : 'light', reducedMotion: calm ? 'reduce' : 'no-preference' });
  const { ownerKey, storeKey } = ownerMark();
  if (app) await c.addInitScript(fakeShell, { owned: app.owned ?? [], adMs: app.adMs ?? 2500 });
  await c.addInitScript((ls) => { try { for (const [k, v] of Object.entries(ls)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, { ...(app || !owner ? {} : { [storeKey]: ownerKey }), 'bg-open-day': new Date().toDateString(), ...ls }); // 開いたときのタイトルは出さない（open-title だけが見る）
  const p = await c.newPage();
  p.setDefaultTimeout(15000);
  ctx.watchErr(who, p);
  p.on('console', (x) => { if (x.type() === 'error' && !x.location().url?.endsWith('/favicon.ico')) ctx.errs.push(`${who}（コンソール）: ${x.text().slice(0, 200)}`); }); // 規約の2枚にはアイコンの指定が無く、ブラウザが自分で探しに行く（アプリの殻では起きない）
  if (nets) await wire(p, who, nets);
  if (prep) await prep(p);
  await p.goto(app ? await appUrl() : ctx.base);
  if (owner) await p.waitForSelector('#game-list .tile'); else await p.waitForSelector('#join-code');
  return p;
}
const brokers = async (limit = 10) => [await startBroker({ lag: 40, limit }), await startBroker({ lag: 60, limit })]; // limit: 1つの接続から1秒に受ける数（本物と同じ10。速く続けてゲームを替える所だけ上げる）
// 見えているボタンを字で押す（押せたら true）。root を絞れる
const press = (p, word, root = 'body') => q(p, ([word, root]) => { const b = [...document.querySelectorAll(`${root} button`)].filter((x) => x.offsetParent && !x.disabled && !x.closest('.closing')).find((x) => (x.innerText || '').includes(word) || (x.getAttribute('aria-label') ?? '').includes(word)); b?.click(); return !!b; }, [word, root]);
const pressWhen = async (p, word, { root, ms = 12000 } = {}) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(120)) if (await press(p, word, root)) return true; return false; };
// ホームからゲームを選んで部屋を作り、待合室で止まる。返すのは部屋コード
async function makeRoom(p, id, name = 'ホスト') {
  await q(p, (id) => document.querySelector(`#game-list .game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`).click(), id);
  await p.click('.game-sheet button:has-text("部屋を作る")');
  await p.waitForSelector('#ask-name, #dock button:has-text("始める")');
  if (await p.locator('#ask-name').count()) { await p.fill('#ask-name', name); await p.press('#ask-name', 'Enter'); }
  await p.waitForSelector('#dock button:has-text("始める")');
  return new URL(p.url()).searchParams.get('room');
}
async function enter(p, code, name) {
  await p.click('#btn-join-open');
  await p.fill('#join-code', code);
  await p.waitForSelector('#ask-name');
  await p.fill('#ask-name', name);
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#screen-play:not([hidden])');
}

/* ---------- 全画面の広告 ---------- */
const adSee = (p) => q(p, () => ({ inter: window.__inter, ad: !!document.getElementById('fake-inter'), home: !document.getElementById('screen-home').hidden, lobby: !!document.querySelector('.lobby-game-name'), draws: window.__draws ?? 0, end: !!document.querySelector('.end-stamp'), again: !!document.querySelector('#dock.again-dock:not([hidden])') }));
// 2人の部屋でマルバツを n 局決着させる。どちらの番でも押せるよう、2人とも同じマスを押す（先手が左の列をそろえる）。最後の局のほかは2人とも「もう一回」
async function playTtt(pair, n, seen) {
  for (let g = 1; g <= n; g++) {
    for (const p of pair) await p.waitForSelector('.ttt-cell');
    for (let k = 0, want = 1; k < 120 && want <= 5; k++) {
      for (const p of pair) await q(p, (i) => document.querySelectorAll('.ttt-cell')[i]?.click(), [0, 1, 3, 4, 6][want - 1]);
      await sleep(120);
      if (await q(pair[0], () => [...document.querySelectorAll('.ttt-cell')].filter((c) => c.querySelector('svg')).length) >= want) want++;
    }
    for (const p of pair) if (!(await waitFor(p, () => !!document.querySelector('#dock.again-dock:not([hidden])') && getComputedStyle(document.getElementById('dock')).visibility !== 'hidden', null, 15000))) return false;
    seen.push(await Promise.all(pair.map(adSee)));
    if (g === n) return true;
    for (const p of pair) if (!(await pressWhen(p, 'もう一回', { root: '#dock' }))) return false;
    for (const p of pair) if (!(await waitFor(p, () => document.querySelectorAll('.ttt-cell').length > 0 && ![...document.querySelectorAll('.ttt-cell')].some((c) => c.querySelector('svg')), null, 12000))) return false;
  }
  return true;
}
// 遊びの抽選の小窓が出た回数を数える（2回進めば2回出る）
const countDraws = (p) => q(p, () => { window.__draws = 0; new MutationObserver((l) => { for (const x of l) for (const n of x.addedNodes) if (n.nodeType === 1 && (n.matches('.draw-pop') || n.querySelector?.('.draw-pop'))) window.__draws++; }).observe(document.body, { childList: true, subtree: true }); });

async function appAds(ctx) {
  const { ok, shot } = ctx, out = {};
  const scene = async (key, hostOwned, guestOwned, run) => {
    const nets = await brokers();
    const host = await phone(ctx, `${key}ホスト`, { app: { owned: [hostOwned] }, nets, dsf: 1 }), guest = await phone(ctx, `${key}ゲスト`, { app: { owned: [guestOwned] }, nets, dsf: 1 });
    const code = await makeRoom(host, 'tictactoe', 'ほすと');
    await enter(guest, code, 'みか');
    ok(`${key} 前提: 2人がそろって始まる`, await pressWhen(guest, '準備OK') && await pressWhen(host, '始める', { root: '#dock' }));
    for (const p of [host, guest]) await countDraws(p);
    const seen = [], full = await playTtt([host, guest], 3, seen);
    ok(`${key} 3局とも決着して「もう一回」の段が出る`, full && seen.length === 3, seen);
    ok(`${key} 1局目と2局目のあとの「もう一回」では、だれにも広告が出ない`, seen.flat().every((x) => x.inter === 0), seen);
    out[key] = await run({ host, guest, nets });
    nets.forEach((b) => b.stop());
    await host.context().close();
    await guest.context().close();
  };
  // 押してから広告の間にもう一度押し、閉じたあとの様子まで見る。go は「進んだ」の見分け
  const watchAdThen = async (key, p, push, go, name) => {
    await push();
    const shown = await waitFor(p, () => !!document.getElementById('fake-inter'), null, 4000);
    const during = await adSee(p);
    await shot(p, `${name}-広告の間`);
    await push(); // 広告の間にもう一度
    await sleep(600);
    const again = await adSee(p);
    ok(`${key} 押すと全画面の広告が1回出て、閉じるまで進まない`, shown && during.inter === 1 && !go(during) && again.ad && !go(again), { during, again });
    await waitFor(p, () => !document.getElementById('fake-inter'), null, 8000);
    const end = Date.now() + 6000;
    let last = null;
    while (Date.now() < end) { last = await adSee(p); if (go(last)) break; await sleep(150); }
    await sleep(1800);
    const after = await adSee(p);
    await shot(p, `${name}-閉じたあと`);
    ok(`${key} 広告を閉じると、押した動きへ進む。広告は1回だけ`, go(last) && after.inter === 1 && !after.ad, { last, after });
    return { during, again, after };
  };
  const leaveBtn = (p, yes) => async () => { await q(p, () => document.getElementById('btn-leave').click()); await pressWhen(p, yes, { root: '.leave-pop:not(.closing)', ms: 2000 }); };
  await Promise.all([
    // 1. 部屋を作った人が「🎰 ほかの遊び」。友だちは「広告を消す」を買っている
    scene('抽選', ALL, SET, async ({ host, guest }) => {
      const r = await watchAdThen('抽選', host, () => press(host, 'ほかの遊び', '#dock'), (x) => x.lobby && x.draws > 0, '1-ほかの遊び');
      const g = await adSee(guest);
      ok('抽選 2人の画面で遊びの抽選が1回だけ始まる', r.after.draws === 1 && g.draws === 1 && g.lobby, { host: r.after, guest: g });
      ok('抽選 「広告を消す」を買った人には1回も出ない', g.inter === 0, g);
      return { r, g };
    }),
    // 2. 友だちが「← ホーム」→ 出る。部屋を作った人は「広告を消す」を買っている
    scene('ホーム', SET, ALL, async ({ host, guest, nets }) => {
      const r = await watchAdThen('ホーム', guest, leaveBtn(guest, '出る'), (x) => x.home, '2-ホームへ');
      await press(host, 'ほかの遊び', '#dock');
      const moved = await waitFor(host, () => !!document.querySelector('.lobby-game-name'), null, 5000), h = await adSee(host);
      const byes = nets[0].log.filter((x) => x.type === 'bye' && x.who === 'ホームゲスト').length;
      ok('ホーム 部屋を出た合図は1回だけ', byes === 1, byes);
      ok('ホーム 「広告を消す」を買った人は、3局のあとでも広告なしですぐ進む', moved && h.inter === 0, h);
      return { r, h, byes };
    }),
    // 3. 部屋を作った人が「← ホーム」→ みんなでお開き。2人とも「🏠 ホームへ」で出る前に広告が1回
    scene('お開き', ALL, ALL, async ({ host, guest }) => {
      await q(host, () => document.getElementById('btn-leave').click());
      ok('お開き 出ようとすると「みんなでお開き」が出る', await pressWhen(host, 'みんなでお開き', { root: '.leave-pop:not(.closing)' }));
      for (const p of [host, guest]) await waitFor(p, () => !!document.querySelector('.end-pop:not(.closing)'), null, 6000);
      const first = await Promise.all([host, guest].map(adSee));
      ok('お開き 小窓が出ただけでは広告は出ない', first.every((x) => x.inter === 0 && !x.home), first);
      const r = [];
      for (const [i, p] of [guest, host].entries()) r.push(await watchAdThen(`お開き${i ? '（作った人）' : '（友だち）'}`, p, () => press(p, 'ホームへ', '.end-pop'), (x) => x.home, `3-お開き-${i ? '作った人' : '友だち'}`));
      return r;
    }),
  ]);
  return out;
}

/* ---------- さがした結果の 🔒 ---------- */
const hitsOf = (p) => q(p, async () => {
  const { isOpen, adLeft } = await import(new URL('js/unlock.js', location.href).href);
  const s = document.querySelector('.game-sheet'), hits = document.getElementById('game-hits');
  return {
    q: document.getElementById('game-search').value, n: document.getElementById('game-hit-n')?.textContent ?? '', shown: !hits.hidden && hits.offsetHeight > 0,
    hits: [...hits.querySelectorAll('.tile')].map((t) => [t.dataset.id, t.classList.contains('locked'), !!t.querySelector('.tile-lock'), isOpen(t.dataset.id)]),
    home: !document.getElementById('screen-home').hidden, left: adLeft(),
    sheet: s && { title: s.querySelector('h3').firstChild.textContent, lock: s.querySelector('.sheet-lock')?.textContent ?? null, week: s.querySelectorAll('.lock-week i').length, btn: [...s.querySelectorAll('.card-actions button')].map((b) => b.textContent), low: Math.round(s.getBoundingClientRect().bottom), h: innerHeight },
  };
});
async function appFind(ctx) {
  const { ok, shot } = ctx;
  const p = await phone(ctx, 'アプリ', { app: {} });
  const { shut, live } = await q(p, async () => {
    const { isOpen } = await import(new URL('js/unlock.js', location.href).href), { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    const ids = [...new Set([...document.querySelectorAll('#game-list .tile')].map((t) => t.dataset.id))];
    const pick = (open) => { const id = ids.find((x) => isOpen(x) === open && GAMES[x].name.length >= 3); return { id, name: GAMES[id].name }; };
    return { shut: pick(false), live: pick(true) };
  });
  await p.fill('#game-search', shut.name);
  await sleep(400);
  const a = await hitsOf(p);
  await shot(p, '1-さがした結果');
  ok('1 お休みの遊びの名前を打つと、結果に 🔒 の札が出る', a.shown && a.hits.some(([id, l, mark]) => id === shut.id && l && mark), { shut, a });
  await p.tap(`#game-hits .tile.locked[data-id="${shut.id}"]`);
  await p.waitForSelector('.game-sheet');
  await sleep(700);
  const b = await hitsOf(p);
  await shot(p, '2-開け方の小窓');
  ok('2 押すと開け方の小窓（今日はお休み・曜日の丸7つ・📺・🛒）が出て、待合室へは進まない', b.home && b.sheet?.title === shut.name && b.sheet.lock?.startsWith('🔒 今日はお休み') && b.sheet.week === 7 && b.sheet.btn.some((t) => t.startsWith('📺 広告を見て5つ開ける（今日あと3回）')) && b.sheet.btn.includes('🛒 買って開ける') && !b.sheet.btn.some((t) => t.includes('部屋を作る')), b);
  ok('3 小窓が画面に収まる', b.sheet.low <= b.sheet.h, b.sheet);
  await press(p, '閉じる', '.game-sheet');
  await waitFor(p, () => !document.querySelector('.game-sheet'), null, 3000);
  const c = await hitsOf(p);
  ok('4 閉じると、打った字と結果がそのまま残る', c.home && c.q === shut.name && c.shown && JSON.stringify(c.hits) === JSON.stringify(a.hits), c);
  // 🛒 からも同じ結果へ戻る
  await p.tap(`#game-hits .tile.locked[data-id="${shut.id}"]`);
  await pressWhen(p, '買って開ける', { root: '.game-sheet' });
  ok('5 🛒 を押すと、遊びを開ける店が出る', await waitFor(p, () => document.querySelectorAll('.unlock-pop .unlock-item').length >= 3, null, 4000));
  await press(p, '閉じる', '.unlock-pop');
  // 広告で開けると、結果の札の 🔒 も今の開け方に合う（何本も当たる字で見る）
  await p.fill('#game-search', 'か');
  await sleep(300);
  const wide = await hitsOf(p), lockedHit = wide.hits.find(([, l]) => l)?.[0];
  ok('前提: 「か」で、開いている札と 🔒 の札が両方出る', wide.hits.length >= 10 && !!lockedHit && wide.hits.some(([, l]) => !l), wide.hits.length);
  await p.tap(`#game-hits .tile.locked[data-id="${lockedHit}"]`);
  await pressWhen(p, '広告を見て5つ開ける', { root: '.game-sheet' });
  ok('6 📺 を見終わると、開いた5つの小窓が出る', await waitFor(p, () => document.querySelectorAll('.opened-pop .tile').length === 5, null, 5000));
  await press(p, '閉じる', '.opened-pop');
  await sleep(400);
  const d = await hitsOf(p);
  await shot(p, '3-広告で開けたあと');
  const was = new Map(wide.hits.map(([id, l]) => [id, l]));
  ok('7 閉じると字と結果が残り、🔒 はいまの開け方のとおり', d.q === 'か' && d.left === 2 && d.hits.length === wide.hits.length && d.hits.every(([, l, mark, open]) => l === !open && mark === !open), { was: wide.hits.length, d: d.hits.filter(([id, l]) => was.get(id) !== l) });
  await p.fill('#game-search', live.name);
  await sleep(300);
  await p.tap(`#game-hits .tile[data-id="${live.id}"]`);
  await p.waitForSelector('.game-sheet');
  const e = await hitsOf(p);
  ok('8 開いている遊びの札では、今までどおり「部屋を作る」の小窓', e.sheet?.title === live.name && e.sheet.lock === null && e.sheet.btn.some((t) => t.includes('部屋を作る')), e.sheet);
  // 🔒 は、どの幅でも遊びの名前の字に重ならない（お休みの札を全部開いて見る）
  await press(p, '閉じる', '.game-sheet');
  await p.fill('#game-search', '');
  await q(p, () => document.querySelectorAll('.rest-tog[aria-expanded="false"]').forEach((b) => b.click()));
  const laps = {};
  for (const w of [320, 375, 390, 430]) {
    await p.setViewportSize({ width: w, height: 844 });
    await sleep(250);
    laps[w] = await q(p, () => [...document.querySelectorAll('#game-list .tile.locked')].filter((t) => t.offsetParent).map((t) => {
      const g = document.createRange(), k = document.createRange();
      g.selectNodeContents(t.querySelector('.tile-nm')); k.selectNodeContents(t.querySelector('.tile-lock'));
      const a = k.getBoundingClientRect(), ic = t.querySelector('.tile-ic').getBoundingClientRect();
      const hit = (r) => Math.min(a.right, r.right) - Math.max(a.left, r.left) > 0.5 && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 0.5;
      return [t.querySelector('.tile-nm').textContent, [...g.getClientRects()].some(hit), t.querySelector('.tile-ic').textContent.length < 4 && hit({ left: (ic.left + ic.right) / 2 - 15, right: (ic.left + ic.right) / 2 + 15, top: ic.top, bottom: ic.bottom })];
    }));
    if (w === 390) { await q(p, () => document.querySelector('.foldable[data-cat="party"]').scrollIntoView()); await sleep(200); await shot(p, '4-お休みの札'); }
  }
  ok('9 🔒 が遊びの名前の字にも絵にも重ならない（幅320・375・390・430）', Object.values(laps).every((l) => l.length > 100 && l.every(([, a, b]) => !a && !b)), Object.fromEntries(Object.entries(laps).map(([w, l]) => [w, `${l.filter(([, a, b]) => a || b).length}/${l.length} ${l.filter(([, a, b]) => a || b).slice(0, 3).map((x) => x[0]).join('・')}`])));
  return { shut, live, hits: wide.hits.length, opened: d.hits.filter(([id, l]) => was.get(id) !== l).map(([id]) => id) };
}

/* ---------- 星空 ---------- */
const darkGrid = (p) => q(p, () => { const h = [...document.querySelectorAll('.skin-pop .rank-head')].find((x) => x.textContent === '暗いときの色'), g = h?.nextElementSibling; return { names: g ? [...g.querySelectorAll('.skin-name')].map((x) => x.textContent) : null, on: g?.querySelector('.skin-btn.on .skin-name')?.textContent ?? null, skin: document.documentElement.dataset.skin ?? 'std', bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() }; });
async function appHoshi(ctx) {
  const { ok, shot } = ctx, out = {};
  const open = async (p) => { await p.click('#btn-skin'); await p.waitForSelector('.skin-pop'); await press(p, '端末に合わせる', '.skin-dark-seg'); await sleep(150); };
  const [had, buy, web] = await Promise.all([phone(ctx, '買ってある端末', { app: { owned: [HOSHI] } }), phone(ctx, '買う端末', { app: {} }), phone(ctx, 'ウェブ版')]);
  // 買ってある端末
  await open(had);
  out.had = await darkGrid(had);
  ok('1 星空を買ってある端末では「暗いときの色」に 夜・墨と朱・星空 が並ぶ', out.had.names?.join('・') === '夜・墨と朱・星空', out.had);
  await q(had, () => [...document.querySelectorAll('.skin-pop .rank-head')].find((x) => x.textContent === '暗いときの色').nextElementSibling.querySelectorAll('.skin-btn')[2].click());
  await sleep(150);
  const light = await darkGrid(had);
  await shot(had, '1-暗いときの色に星空');
  await had.emulateMedia({ colorScheme: 'dark' });
  await sleep(300);
  const dark = await darkGrid(had);
  await shot(had, '2-端末を暗くした');
  ok('2 星空を選ぶと札が選ばれた形になり、端末が明るい間は今の色のまま', light.on === '星空' && light.skin === 'std', light);
  ok('3 端末を暗くすると星空になる', dark.skin === 'hoshi' && dark.bg !== light.bg, dark);
  await press(had, '閉じる', '.skin-pop');
  await had.reload();
  await had.waitForSelector('#game-list .tile');
  await sleep(600);
  const re = await darkGrid(had);
  await shot(had, '3-開き直したホーム');
  await had.emulateMedia({ colorScheme: 'light' });
  await sleep(300);
  const back = await darkGrid(had);
  ok('4 開き直しても星空のまま。端末を明るくすると元の色に戻る', re.skin === 'hoshi' && back.skin === 'std', { re, back });
  // 買っていない端末 → その場で買う
  await open(buy);
  out.before = await darkGrid(buy);
  ok('5 買っていない端末の「暗いときの色」に星空は無い', out.before.names?.join('・') === '夜・墨と朱', out.before);
  await waitFor(buy, () => [...document.querySelectorAll('.skin-pop .skin-need')].some((x) => x.textContent.includes('¥')), null, 4000);
  await q(buy, () => [...document.querySelectorAll('.skin-pop .skin-btn')].find((x) => x.querySelector('.skin-name').textContent === '星空').click());
  await waitFor(buy, () => document.documentElement.dataset.skin === 'hoshi', null, 4000);
  await sleep(200);
  out.after = await darkGrid(buy);
  ok('6 「買う色」の星空を買うと、その場で「暗いときの色」にも出る', out.after.names?.join('・') === '夜・墨と朱・星空' && out.after.skin === 'hoshi', out.after);
  // 色の見本の ⚫ は、見本の地の上で見える（明るい色の組でも、星空にした画面でも）
  const pale = (p) => q(p, () => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgb = (...list) => { c.clearRect(0, 0, 1, 1); for (const x of list) { c.fillStyle = x; c.fillRect(0, 0, 1, 1); } return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = (v) => { const a = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
    return [...document.querySelectorAll('.skin-pop .skin-btn')].map((b) => { const m = b.querySelector('.skin-mini'), s = m.querySelector('.sm-c'), bg = [getComputedStyle(m).backgroundColor, ...(getComputedStyle(m).backgroundImage.match(/rgba?\([^)]+\)/g) ?? []), getComputedStyle(s).backgroundColor], A = lum(rgb(...bg)), B = lum(rgb(...bg, getComputedStyle(s).color)); return [b.querySelector('.skin-name').textContent, Math.round(((Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05)) * 10) / 10]; });
  });
  await had.emulateMedia({ colorScheme: 'light' });
  await open(had);
  const dots = { 明るい: await pale(had) };
  await shot(had, '4-見本-明るい色');
  await had.emulateMedia({ colorScheme: 'dark' });
  await sleep(300);
  dots.星空 = await pale(had);
  await shot(had, '5-見本-星空');
  ok('8 どの色の見本でも、⚫ が見本の地に沈まない（明るさの差 3 以上）', Object.values(dots).every((l) => l.length > 8 && l.every(([, r]) => r >= 3)), Object.fromEntries(Object.entries(dots).map(([k, l]) => [k, l.filter(([, r]) => r < 3)])));
  out.dots = dots;
  // ウェブ版
  await open(web);
  out.web = await darkGrid(web);
  ok('7 ウェブ版の「暗いときの色」に星空は無い', out.web.names?.join('・') === '夜・墨と朱', out.web);
  return out;
}

/* ---------- 日付が替わる ---------- */
// ホームの「今日の遊び」の段が、いまの日付（ページの時計）の組と合っているか
const dayOf = (p) => q(p, async () => {
  const U = await import(new URL('js/unlock.js', location.href).href);
  const top = document.querySelector('.game-cat[data-cat="today"]'), ids = (sel) => [...document.querySelectorAll(sel)].map((t) => t.dataset.id);
  const cats = [...document.querySelectorAll('#game-list .game-cat:not([data-cat="today"]):not([data-cat="opened"]):not([data-cat="recent"]):not([data-cat="fav"]) .tile')];
  const now = new Date();
  return {
    now: `${now.getMonth() + 1}/${now.getDate()} ${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`, home: !document.getElementById('screen-home').hidden,
    head: top?.querySelector('.cat-h span')?.textContent ?? null, want: `📅 ${U.WEEKDAYS[U.weekday(now)]}曜日の遊び`,
    today: ids('.game-cat[data-cat="today"] .tile').sort().join(), wantToday: [...U.todayGames(now)].sort().join(),
    opened: ids('.game-cat[data-cat="opened"] .tile'), ad: U.adOpened(now), left: U.adLeft(now), dots: document.querySelectorAll('.unlock-bar .ad-dots i:not(.off)').length, adText: document.querySelector('.unlock-bar button')?.getAttribute('aria-label') ?? null,
    wrong: cats.filter((t) => t.classList.contains('locked') === U.isOpen(t.dataset.id, now)).map((t) => t.dataset.id),
  };
});
const fits = (v) => v.home && v.head === v.want && v.today === v.wantToday && v.dots === v.left && v.adText?.includes(`あと${v.left}回`) && !v.wrong.length && v.opened.length === v.ad.length;
const brief = (v) => ({ now: v.now, head: v.head, want: v.want, same: v.today === v.wantToday, left: v.left, dots: v.dots, adText: v.adText, opened: v.opened.length, wrong: v.wrong.length, home: v.home });
async function appDay(ctx) {
  const { ok, shot } = ctx, out = {};
  const at = (t) => async (p) => { await p.clock.install({ time: new Date(`${t}+09:00`) }); };
  // ホームの 📺 から広告を1回見て、残り2回にする
  const watchOne = async (p) => {
    await press(p, '広告を見て5つ開ける', '.unlock-bar');
    await pressWhen(p, '見る', { root: '.leave-pop' });
    await waitFor(p, () => document.querySelectorAll('.opened-pop .tile').length === 5, null, 6000);
    await press(p, '閉じる', '.opened-pop');
    await sleep(300);
    return dayOf(p);
  };
  // (a) 日曜の 23:59:50 に開いたまま月曜へ（組み分けも週で替わる）
  const stay = async () => {
    const p = await phone(ctx, '開いたまま', { app: {}, prep: at('2027-01-10T23:59:30') });
    const a = await watchOne(p);
    await shot(p, '1-日曜の広告のあと');
    ok('1 前提: 日曜の組と「開けた遊び」5つ・残り2回', fits(a) && a.head.includes('日曜日') && a.left === 2 && a.opened.length === 5, brief(a));
    const before = a.today;
    await p.clock.runFor(40000);
    await sleep(200);
    const b = await dayOf(p);
    await shot(p, '2-月曜になった');
    ok('2 開いたまま0時をまたぐと、何も押さなくても月曜の組・🔒・残り3回に替わる', fits(b) && b.head.includes('月曜日') && b.left === 3 && b.opened.length === 0 && b.today !== before, brief(b));
    // 続けて次の0時も（予約し直しているか）
    await p.clock.fastForward('24:00:00');
    await sleep(300);
    const c = await dayOf(p);
    ok('3 その次の0時も、同じように火曜の組に替わる', fits(c) && c.head.includes('火曜日'), brief(c));
    out.stay = [a, b, c].map(brief);
  };
  // (b) 裏に回っている間に翌日になり、戻る（裏の間は予約も動かないので、時計だけを進める）
  const away = async () => {
    const p = await phone(ctx, '裏に回った', { app: {}, prep: at('2027-01-12T21:00:00') });
    const a = await watchOne(p);
    await q(p, () => window.__hide(true));
    await p.clock.setSystemTime(new Date('2027-01-13T09:00:00+09:00'));
    const b = await dayOf(p);
    await q(p, () => window.__hide(false));
    await sleep(120);
    const c = await dayOf(p);
    await shot(p, '3-翌日に戻った');
    ok('4 前提: 裏にいる間は火曜の組のまま', fits(a) && a.left === 2 && b.head.includes('火曜日') && b.want.includes('水曜日'), { a: brief(a), b: brief(b) });
    ok('5 翌日に戻ると、すぐ水曜の組・🔒・残り3回に替わる', fits(c) && c.head.includes('水曜日') && c.left === 3 && c.opened.length === 0, brief(c));
    out.away = [a, b, c].map(brief);
  };
  // (c) 部屋にいる間に0時をまたぎ、ホームへ戻る
  const room = async () => {
    const nets = await brokers(), p = await phone(ctx, '部屋の中', { app: {}, nets, prep: at('2027-01-12T23:59:30') });
    const id = await q(p, () => document.querySelector('.game-cat[data-cat="today"] .tile').dataset.id);
    await makeRoom(p, id, 'わたし');
    await p.clock.runFor(60000);
    await sleep(300);
    await q(p, () => document.getElementById('btn-leave').click());
    await pressWhen(p, '出る', { root: '.leave-pop:not(.closing)' });
    await waitFor(p, () => !document.getElementById('screen-home').hidden, null, 5000);
    await sleep(400);
    const a = await dayOf(p);
    await shot(p, '4-部屋から戻ったホーム');
    ok('6 部屋にいる間に0時をまたいでも、ホームへ戻ると水曜の組になっている', fits(a) && a.head.includes('水曜日'), brief(a));
    out.room = brief(a);
    nets.forEach((b) => b.stop());
  };
  // (d) 部屋の中（ゲームを変える の小窓）で広告を見て5つ開け、ホームへ戻る
  const roomAd = async () => {
    const nets = await brokers(), p = await phone(ctx, '部屋で広告', { app: {}, nets });
    const id = await q(p, () => document.querySelector('.game-cat[data-cat="today"] .tile').dataset.id);
    await makeRoom(p, id, 'わたし');
    await pressWhen(p, 'ゲームを変える', { root: '#board' });
    await p.waitForSelector('.picker-pop .tile');
    await q(p, () => [...document.querySelectorAll('.picker-pop .tile.locked')].find((t) => t.offsetParent)?.click() ?? document.querySelector('.picker-pop .tile.locked').click());
    await pressWhen(p, '広告を見て5つ開ける', { root: '.game-sheet' });
    ok('7 前提: 部屋の中で広告を見て5つ開いた', await waitFor(p, () => document.querySelectorAll('.opened-pop .tile').length === 5, null, 6000));
    await press(p, '閉じる', '.opened-pop');
    await sleep(300);
    await q(p, () => document.getElementById('btn-leave').click());
    await pressWhen(p, '出る', { root: '.leave-pop:not(.closing)' });
    await waitFor(p, () => !document.getElementById('screen-home').hidden, null, 5000);
    await sleep(400);
    const a = await dayOf(p);
    await shot(p, '5-部屋で開けて戻ったホーム');
    ok('8 部屋の中で開けた5つが、ホームへ戻ると「開けた遊び」に並び、残り2回になっている', fits(a) && a.left === 2 && a.opened.length === 5, brief(a));
    out.roomAd = brief(a);
    nets.forEach((b) => b.stop());
  };
  await Promise.all([stay(), away(), room(), roomAd()]);
  return out;
}

/* ---------- 規約の2枚とお問い合わせ ---------- */
// 字の色と、字を消した絵のその場所の地の色から、明るさの差を出す（unverified-1226-u6.mjs の contrastOf と同じ考え方。ページ全体を1枚で撮る）
async function readable(p, calc) {
  const list = await q(p, () => {
    const out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue.trim(), e = n.parentElement;
      if (!t || !/[\p{L}\p{N}]/u.test(t) || e.closest('script,style,title')) continue;
      const g = document.createRange(); g.selectNodeContents(n);
      const rs = [...g.getClientRects()].filter((r) => r.width > 1 && r.height > 1).slice(0, 3).map((r) => [r.left + scrollX, r.top + scrollY, r.right + scrollX, r.bottom + scrollY]);
      const cs = getComputedStyle(e);
      if (rs.length && cs.visibility !== 'hidden') out.push({ t: t.slice(0, 20), c: e.tagName.toLowerCase() + (e.className ? '.' + e.className : ''), col: cs.color, rs });
    }
    return out;
  });
  await q(p, () => { const s = document.createElement('style'); s.id = 'g1-hide'; s.textContent = '*{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}'; document.head.append(s); });
  const b64 = (await p.screenshot({ fullPage: true, scale: 'css', animations: 'disabled' })).toString('base64');
  await q(p, () => document.getElementById('g1-hide').remove());
  return calc.evaluate(async ({ b64, list }) => {
    const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const g = new OffscreenCanvas(im.width, im.height).getContext('2d', { willReadFrequently: true });
    g.drawImage(im, 0, 0);
    const one = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const lum = (v) => { const a = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
    return list.map((x) => {
      const [l, t, r, b] = x.rs[0], W = Math.max(1, Math.min(im.width, Math.round(r)) - Math.max(0, Math.round(l))), H = Math.max(1, Math.min(im.height, Math.round(b)) - Math.max(0, Math.round(t)));
      const d = g.getImageData(Math.max(0, Math.round(l)), Math.max(0, Math.round(t)), W, H).data, px = [];
      for (let i = 0; i < d.length; i += 4 * Math.max(1, Math.floor((W * H) / 200))) px.push([d[i], d[i + 1], d[i + 2]]);
      px.sort((a, b) => lum(a) - lum(b));
      const bg = px[px.length >> 1];
      one.fillStyle = `rgb(${bg.join(',')})`; one.fillRect(0, 0, 1, 1); one.fillStyle = x.col; one.fillRect(0, 0, 1, 1);
      const A = lum([...one.getImageData(0, 0, 1, 1).data].slice(0, 3)), B = lum(bg);
      return { t: x.t, c: x.c, ratio: Math.round(((Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05)) * 100) / 100 };
    });
  }, { b64, list });
}
const AD_WORD = '不適切な広告・年齢に合わない広告が出たときも、このフォームで知らせてください。';
async function appDocs(ctx) {
  const { ok, shot } = ctx, rows = [], base = await appUrl();
  const calc = await (await ctx.host.context().browser().newContext()).newPage();
  const one = async (w) => {
    for (const skin of ['std', 'yoru', 'sumi', 'hoshi']) {
      const p = await phone(ctx, `規約${w}${skin}`, { app: { owned: [HOSHI] }, w, h: w === 320 ? 568 : 844, dsf: 1, ls: { 'bg-skin': skin, 'bg-dark': 'off' } });
      for (const doc of ['privacy', 'tokushoho']) {
        await p.goto(`${base}${doc}.html`);
        await p.waitForSelector('main h1');
        await p.evaluate(() => document.fonts.ready);
        const v = await q(p, () => {
          const W = innerWidth, out = [];
          for (const e of document.querySelectorAll('main *')) { const r = e.getBoundingClientRect(); if (r.width && !e.closest('.table-wrap') && (r.right > W + 1 || r.left < -1)) out.push(`${e.tagName}.${e.className} ${Math.round(r.left)}〜${Math.round(r.right)}`); }
          const wrap = [...document.querySelectorAll('.table-wrap')].map((x) => x.scrollWidth - x.clientWidth);
          return { skin: document.documentElement.dataset.skin ?? 'std', page: document.documentElement.scrollWidth, W, out: out.slice(0, 5), wrap };
        });
        const c = await readable(p, calc), low = c.filter((x) => x.ratio < 2), min = Math.min(...c.map((x) => x.ratio));
        rows.push({ doc, w, skin, page: v.page, out: v.out, wrap: v.wrap, n: c.length, min, low, skinNow: v.skin });
        await shot(p, `${doc}-${w}-${skin}`);
        if (w === 390 && skin === 'hoshi') await shot(p, `${doc}-${w}-${skin}-全体`, { full: true });
        await p.tap('a.back');
        const home = await waitFor(p, () => !!document.getElementById('screen-home') && !document.getElementById('screen-home').hidden && !!document.querySelector('#game-list .tile'), null, 8000);
        ok(`${doc}-${w}-${skin} 「← ゲームに戻る」でホームへ戻る`, home && (await q(p, () => document.documentElement.dataset.skin ?? 'std')) === skin);
      }
      await p.context().close();
    }
  };
  const about = async (app) => {
    const p = await phone(ctx, app ? 'お問い合わせ（アプリ）' : 'お問い合わせ（ウェブ）', app ? { app: {} } : {});
    await q(p, () => [...document.querySelectorAll('#screen-home button, #screen-home a')].find((x) => x.textContent.includes('お問い合わせ')).click());
    await p.waitForSelector('.about-pop');
    await sleep(500);
    await shot(p, `お問い合わせ-${app ? 'アプリ' : 'ウェブ'}`);
    return q(p, (w) => ({ has: document.querySelector('.about-pop').innerText.includes(w), privacy: !!document.querySelector('.about-pop a[href="privacy.html"]') }), AD_WORD);
  };
  const [, , a, b] = await Promise.all([one(390), one(320), about(true), about(false)]);
  ok('1 どの幅・どの色でも、ページが横にはみ出さない', rows.length === 16 && rows.every((r) => r.page <= r.w && !r.out.length && r.skinNow === r.skin), rows.filter((r) => r.page > r.w || r.out.length || r.skinNow !== r.skin));
  ok('2 どの色でも、字が地に沈まない（明るさの差 2 以上）', rows.every((r) => r.n > 20 && !r.low.length), rows.filter((r) => r.low.length).map((r) => [r.doc, r.w, r.skin, r.low.slice(0, 4)]));
  ok('3 お問い合わせの小窓の広告の一言は、アプリ版だけに出る', a.has && !b.has && a.privacy && b.privacy, { a, b });
  console.log('値 ' + JSON.stringify(rows.map((r) => [r.doc, r.w, r.skin, r.page, r.min, r.n, r.wrap])));
  return { min: Math.min(...rows.map((r) => r.min)) };
}

/* ---------- 詳細設定の行 ---------- */
// 待合室でゲームを id に替え（部屋を作った人だけ）、詳細設定を開いて、行・名前・札を測る
const measureRules = async ({ id, pick }) => {
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const play = document.getElementById('screen-play');
  if (pick && play.dataset.game !== id) {
    [...document.querySelectorAll('#board button')].find((b) => /ゲームを(変える|選ぶ)/.test(b.textContent)).click();
    document.querySelector(`.picker-pop:not(.closing) .pick-list .tile[data-id="${id}"]`).click();
  }
  for (let i = 0; i < 200 && play.dataset.game !== id; i++) await new Promise((r) => setTimeout(r, 20));
  const det = () => [...document.querySelectorAll('#board details.lobby-rules')].find((d) => d.querySelector('summary').textContent.startsWith('詳細設定'));
  if (play.dataset.game !== id) return { id, err: 'ゲームが替わらない' };
  if (!det()) return { id, none: true };
  if (!det().open) { det().open = true; await frame(); await frame(); }
  const d = det(), W = innerWidth, bad = [], rows = [];
  const box = (e) => e.getBoundingClientRect(), hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  const say = (k, e, more) => bad.push(`${k}: ${(e.textContent || e.className).slice(0, 20)}${more ? ' ' + more : ''}`);
  const inside = (e) => { const r = box(e); if (r.right > W + 0.5 || r.left < -0.5) say('画面の外', e, `${Math.round(r.left)}〜${Math.round(r.right)}`); if (e.scrollWidth > e.clientWidth + 1) say('字が切れる', e, `${e.scrollWidth}/${e.clientWidth}`); };
  let under = null;
  for (const r of d.querySelectorAll('.rule-row, .rule-flags')) {
    const R = box(r), name = r.querySelector('.rule-name'), parts = [...r.querySelectorAll('.rule-opt, select, .rule-sw, .want-btn, .flag')];
    if (under && R.top < under.bottom - 1) say('行が重なる', r);
    under = R;
    inside(r);
    parts.forEach(inside);
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (hit(box(parts[i]), box(parts[j]))) say('札が重なる', parts[i], parts[j].textContent.slice(0, 12));
    for (const x of parts) if (box(x).top < R.top - 1 || box(x).bottom > R.bottom + 1) say('行からはみ出る', x);
    if (!name) continue;
    const ink = [name.querySelector('b'), name.querySelector('.rule-q')];
    for (const x of parts) if (ink.some((n) => hit(box(n), box(x)))) say('名前に重なる', x);
    const tops = new Set(parts.filter((x) => x.matches('.rule-opt')).map((x) => Math.round(box(x).top)));
    const fold = parts.some((x) => box(x).top >= box(name.querySelector('b')).bottom - 1); // 名前の下の段に回った
    rows.push({ k: r.dataset.rule, h: Math.round(R.height), lines: Math.max(tops.size, 1) + (fold ? 1 : 0), name: Math.round(box(name.querySelector('b')).height / 20) });
  }
  return { id, bad, h: Math.round(box(d).height), rows, page: document.documentElement.scrollWidth, W };
};
async function ruleRows(ctx, w) {
  const { ok, shot } = ctx, ids = Object.keys(GAMES).filter((id) => GAMES[id].ready !== false && !GAMES[id].live), out = [], HALF = 2;
  const room = async (k) => {
    const nets = await brokers(1000), opt = { nets, w, h: 844, dsf: 1, calm: true };
    const host = await phone(ctx, `作った人${k}`, opt), code = await makeRoom(host, 'tictactoe', 'あいうえおかきくけこ');
    const guest = await phone(ctx, `ゲスト${k}`, opt);
    await enter(guest, code, 'さしすせそたちつてと');
    for (const id of ids.filter((_, i) => i % HALF === k)) {
      const a = await q(host, measureRules, { id, pick: true }), b = await q(guest, measureRules, { id, pick: false });
      out.push({ id, a, b });
    }
    return { host, guest, nets, k };
  };
  const rooms = await Promise.all(Array.from({ length: HALF }, (_, k) => room(k)));
  const of = (key) => out.map((x) => ({ id: x.id, ...x[key] }));
  const all = [...of('a').map((x) => ({ ...x, who: '作った人' })), ...of('b').map((x) => ({ ...x, who: 'ゲスト' }))];
  const seen = all.filter((x) => !x.none && !x.err);
  ok('1 全部のゲームの待合室を、2人の画面で開けた', out.length === ids.length && !all.some((x) => x.err) && seen.length > ids.length, { n: out.length, ids: ids.length, err: all.filter((x) => x.err), none: all.filter((x) => x.none).map((x) => x.id) });
  ok('2 詳細設定が横にはみ出さない・札の字が切れない・名前や札や行が重ならない', seen.every((x) => !x.bad.length && x.page <= x.W), seen.filter((x) => x.bad.length || x.page > x.W).map((x) => [x.who, x.id, x.bad.slice(0, 4), x.page]));
  // 2段以上になる行
  const two = seen.map((x) => ({ who: x.who, id: x.id, n: x.rows.filter((r) => r.lines > 1).length, most: Math.max(0, ...x.rows.map((r) => r.lines)), all: x.rows.length, h: x.h })).filter((x) => x.n);
  console.log(`値 2段以上の行（作った人）: ${two.filter((x) => x.who === '作った人').map((x) => `${GAMES[x.id].name} ${x.n}/${x.all}`).join('、') || 'なし'}`);
  console.log(`値 2段以上の行（ゲスト）: ${two.filter((x) => x.who === 'ゲスト').length}本のゲーム・3段以上 ${two.filter((x) => x.most > 2).map((x) => `${x.who}:${x.id}`).join(' ') || 'なし'}`);
  const tall = of('a').filter((x) => x.h).sort((a, b) => b.h - a.h).slice(0, 3);
  for (const t of tall) {
    const r = rooms[ids.indexOf(t.id) % HALF];
    await q(r.host, measureRules, { id: t.id, pick: true });
    await q(r.guest, measureRules, { id: t.id, pick: false });
    for (const [who, p] of [['作った人', r.host], ['ゲスト', r.guest]]) { await q(p, () => document.querySelector('#board details.lobby-rules .rule-row, #board details.lobby-rules .rule-flags').scrollIntoView({ block: 'start' })); await shot(p, `${w}-${t.id}-${who}`); }
  }
  rooms.forEach((r) => r.nets.forEach((b) => b.stop()));
  return { games: out.length, twoHost: two.filter((x) => x.who === '作った人').length, twoGuest: two.filter((x) => x.who === 'ゲスト').length, tall: tall.map((x) => [x.id, x.h]) };
}

/* ---------- 横向きの盤 ---------- */
async function start(p) { await p.click('#dock button:has-text("始める"):not([disabled])'); return waitFor(p, () => !!window.__s && !!window.__o, null, 12000); }
const canvasAt = (p) => q(p, () => { const r = document.querySelector('#board canvas').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), h: Math.round(r.height), win: [innerWidth, innerHeight], y: Math.round(scrollY), phase: window.__s?.phase }; });
const whole = (v) => v.top >= 0 && v.bottom <= v.win[1] && v.left >= 0 && v.right <= v.win[0];
async function landCanvas(ctx, id) {
  const { ok, shot } = ctx, out = {};
  const one = async (w, h, turn = false) => {
    const key = `${w}x${h}${turn ? '（縦から横へ）' : ''}`, nets = await brokers();
    const p = await phone(ctx, key, { nets, w: turn ? h : w, h: turn ? w : h, dsf: 1 });
    await makeRoom(p, id);
    await grabState(p, id);
    ok(`${key} 前提: 始まる`, await start(p));
    const first = await canvasAt(p);
    await waitFor(p, () => document.querySelector('.ac-live'), null, 12000);
    if (turn) { await sleep(800); await p.setViewportSize({ width: w, height: h }); }
    await sleep(900);
    const a = await canvasAt(p);
    await shot(p, `${id}-${key}`);
    ok(`${key} 遊べるようになったら、盤が全部画面に入っている`, whole(a), { first, a });
    await sleep(1500);
    const b = await canvasAt(p);
    ok(`${key} 遊んでいる間も、そのまま`, whole(b) && Math.abs(b.top - a.top) <= 2, { a, b });
    out[key] = [first, a, b].map((x) => [x.top, x.bottom, x.y]);
    nets.forEach((x) => x.stop());
  };
  await Promise.all([one(667, 375), one(812, 375), one(667, 300), one(812, 375, true)]);
  console.log('値 ' + JSON.stringify(out));
  return out;
}

// 盤のゲームの、いまの画面の大きさでの並び。盤の中の押す所と下の段のボタンは、1つずつ画面のまん中へ送って、そこに触れるかを見る
const lowSee = () => {
  const B = document.getElementById('board'), W = innerWidth, H = innerHeight, y0 = scrollY, main = getComputedStyle(document.querySelector('main'));
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top + scrollY), r: Math.round(r.right), b: Math.round(r.bottom + scrollY) }; };
  const seen = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.pointerEvents !== 'none' && e.checkVisibility(); }; // checkVisibility: 閉じたメニュー（details）の中は大きさだけがある
  const dead = [];
  let small = Infinity;
  for (const e of [...B.querySelectorAll('button:not([disabled]), [data-i], [role=button]'), ...document.querySelectorAll('#dock button, #controls button')]) {
    if (!seen(e)) continue;
    e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const r = e.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    if (B.contains(e)) small = Math.min(small, r.width, r.height);
    const at = x >= 0 && x <= W && y >= 0 && y <= H ? document.elementFromPoint(x, y) : null;
    if (!at || !(at === e || e.contains(at) || at.contains(e) || at.closest('button, [data-i], [role=button]') === e)) dead.push(`${(e.textContent || e.className).trim().slice(0, 14)} (${Math.round(x)},${Math.round(y)}) ${at ? at.tagName + '.' + (at.className?.baseVal ?? at.className) : '画面の外'}`.slice(0, 90));
  }
  scrollTo(0, 0);
  // 盤の中の物（枠からはみ出した分も）が、右の列の字・ボタンに重なる所
  const side = [...document.querySelectorAll('.play-top > *, #status *, #controls *, #dock *')].filter((e) => seen(e) && !e.childElementCount).map((e) => [e, box(e)]), lap = [];
  for (const e of B.querySelectorAll('button, svg, [data-i], canvas, p, small')) {
    if (!seen(e) || lap.length > 5) continue;
    const a = box(e), hit = side.find(([, b]) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2);
    if (hit) lap.push(`${(e.textContent || String(e.className?.baseVal ?? e.className) || e.tagName).trim().slice(0, 12)} → ${hit[0].textContent.trim().slice(0, 10)}`);
  }
  const parts = [['#board', B], ...['.play-top', '#status', '#controls', '#dock'].map((s) => [s, document.querySelector(s)])].filter(([, e]) => e && e.offsetParent !== null && e.getBoundingClientRect().height > 1).map(([s, e]) => [s, box(e)]);
  const tip = [...B.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().height > 1).reduce((m, e) => Math.max(m, box(e).b), 0);
  const v = { W, H, land: document.getElementById('screen-play').classList.contains('land-board'), pad: [main.paddingLeft, main.paddingRight, main.paddingBottom], parts, docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight, tip, dead: dead.slice(0, 6), deadN: dead.length, small: Math.round(small), lap, tops: new Set([...document.querySelectorAll('.play-top > button')].filter((e) => e.offsetParent).map((e) => Math.round(e.getBoundingClientRect().top / 12))).size };
  scrollTo(0, y0);
  return v;
};
async function lowBoards(ctx, part) {
  const { ok, shot } = ctx, out = {};
  const names = Object.keys(YOKO), list = process.env.BOARD ? [`yoko-${process.env.BOARD}`] : names.filter((_, i) => i % 3 === part);
  const boards = Object.keys(GAMES).filter((id) => GAMES[id].ready !== false && !GAMES[id].multi && !GAMES[id].live);
  ok('前提: 盤のゲームが全部、一覧にある', boards.every((id) => names.some((n) => YOKO[n].game === id)), boards.filter((id) => !names.some((n) => YOKO[n].game === id)));
  const see = async (p, cdp, k, when) => {
    for (const [w, h, cut] of [[812, 300, 0], [667, 300, 0], [812, 375, 47]]) {
      const key = `${k}-${when}-${w}x${h}${cut ? '-切り欠き' : ''}`;
      await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: cut ? { left: cut, right: cut, bottom: 21 } : {} });
      await p.setViewportSize({ width: w, height: h });
      await sleep(250);
      const v = await q(p, lowSee);
      await shot(p, key);
      const b = v.parts[0][1], right = v.parts.slice(1).filter(([, x]) => x.l < b.r && x.t < b.b && x.b > b.t);
      const bad = [];
      if (!v.land) bad.push('横の並べ方でない');
      if (v.docW > w) bad.push(`横にはみ出す ${v.docW}`);
      if (v.docH < v.tip) bad.push(`送っても見えない ${v.docH}/${v.tip}`);
      if (v.deadN) bad.push(`触れない所 ${v.deadN}: ${v.dead.join(' / ')}`);
      if (right.length) bad.push(`盤と重なる ${JSON.stringify(right)}`);
      if (v.lap.length) bad.push(`盤の中の物が右の列に重なる ${v.lap.join('、')}`);
      if (cut && v.pad[0] !== '47px') bad.push(`切り欠きをまねられていない ${v.pad}`);
      if (cut && v.parts.some(([, x]) => x.l < cut || x.r > w - cut)) bad.push(`切り欠きの下に入る ${JSON.stringify(v.parts.filter(([, x]) => x.l < cut || x.r > w - cut))}`);
      if (v.tops > 1) bad.push(`上のボタンが ${v.tops}段に割れる`);
      (out[k] ??= []).push({ key, bad, board: b, small: v.small, docH: v.docH });
    }
  };
  const worker = async (todo) => {
    for (let n = todo.shift(); n; n = todo.shift()) {
      const k = n.replace('yoko-', ''), id = YOKO[n].game, rules = YOKO[n].args.filter((_, i, a) => a[i - 1] === '--rule'), nets = await brokers(1000);
      const p = await phone(ctx, k, { nets, w: 812, h: 300, dsf: 1, calm: true }), cdp = await p.context().newCDPSession(p);
      await makeRoom(p, id);
      for (const r of ruleEvals(id, rules)) await p.evaluate(r.eval);
      await grabState(p, id);
      if (!(await start(p))) { ok(`${k} 始まる`, false); continue; }
      await waitFor(p, () => window.__o?.canMove || window.__G.result(window.__s), null, 6000);
      await see(p, cdp, k, '始め');
      for (let i = 0, sent = 0; i < 16 && sent < 3; i++) {
        if (await q(p, () => { const s = window.__s, o = window.__o, G = window.__G; if (!o?.canMove || G.result(s)) return false; const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) }; let m = null; try { m = G.cpu(s, o.me, rules); } catch { /* 打てない */ } if (m === null || m === undefined) return false; o.onMove(m); return true; })) sent++;
        await sleep(250);
      }
      await waitFor(p, () => window.__o?.canMove || window.__G.result(window.__s), null, 6000);
      await see(p, cdp, k, '途中');
      const end = await q(p, () => { const s = window.__s, G = window.__G, o = window.__o; if (G.result(s)) return true; for (const m of [{ give: true }, { resign: true }]) { try { const n = G.apply(s, m, o.me); if (n && G.result(n)) { o.onMove(m); return true; } } catch { /* この手は無い */ } } return false; });
      if (end && await waitFor(p, () => !!document.querySelector('#dock.again-dock:not([hidden])') && !document.querySelector('main.slow-zoom'), null, 8000)) await see(p, cdp, k, '決着');
      await p.context().close();
      nets.forEach((b) => b.stop());
    }
  };
  const todo = [...list];
  await Promise.all([1, 2, 3, 4].map(() => worker(todo)));
  for (const k of list.map((n) => n.replace('yoko-', ''))) ok(`${k} 低い横向きと切り欠きで、盤もボタンも触れて、はみ出さない`, out[k]?.length >= 6 && out[k].every((x) => !x.bad.length), (out[k] ?? []).filter((x) => x.bad.length).map((x) => [x.key, x.bad]));
  console.log('値 盤の高さと、いちばん小さい押す所: ' + Object.entries(out).map(([k, l]) => `${k} ${l.slice(0, 3).map((x) => `${x.board.b - x.board.t}(${x.small})`).join('/')}`).join('、'));
  return { n: list.length };
}

/* ---------- 開いたときのタイトル ---------- */
async function openTitle(ctx) {
  const { ok, shot } = ctx, out = {};
  const wide = (w) => ({ w, h: w > 900 ? 800 : 844, dsf: w > 900 ? 1 : 2, touch: w < 900 });
  // 描き替えごとに、題の1文字ずつと中身の濃さを書き留める
  const record = (p) => p.addInitScript(() => {
    window.__rec = [];
    const see = () => {
      const h = document.querySelector('#screen-home.opening');
      if (h) window.__rec.push({ t: performance.now(), ch: [...h.querySelectorAll('.op-ch')].map((e) => +getComputedStyle(e).opacity), tf: getComputedStyle(h.querySelector('.op-ch')).transform, up: [...h.querySelectorAll('.op-up')].filter((e) => e.offsetParent).map((e) => [+e.style.getPropertyValue('--op'), +getComputedStyle(e).opacity]) });
      else if (window.__rec.length) window.__endAt ??= performance.now();
      requestAnimationFrame(see);
    };
    requestAnimationFrame(see);
  });
  const title = (p) => q(p, () => { const h = document.querySelector('.home-header h1'); return { text: h.textContent, parts: h.children.length, opening: document.getElementById('screen-home').classList.contains('opening'), ups: document.querySelectorAll('.op-up').length, rec: window.__rec.length }; });
  for (const w of [390, 1280]) {
    const p = await phone(ctx, `題${w}`, { ...wide(w), ls: { 'bg-open-day': '' }, prep: record });
    ok(`${w} 始まって終わる`, await waitFor(p, () => !!window.__endAt, null, 6000));
    const r = await q(p, () => ({ rec: window.__rec, end: window.__endAt })), t0 = r.rec[0].t, after = await title(p);
    const when = (list) => { const i = list.findIndex((v) => v >= 0.5); return i < 0 ? null : Math.round(r.rec[i].t - t0); };
    const ch = r.rec[0].ch.map((_, i) => when(r.rec.map((x) => x.ch[i]))), gap = ch.slice(1).map((v, i) => v - ch[i]);
    const ops = [...new Set(r.rec[0].up.map(([op]) => op))].sort((a, b) => a - b), up = ops.map((op) => when(r.rec.map((x) => x.up.find(([o]) => o === op)[1])));
    out[w] = { frames: r.rec.length, ch, up, end: Math.round(r.end - (r.rec.find((x) => x.ch[0] > 0)?.t ?? 0)), first: r.rec[0].ch, tf: r.rec[0].tf }; // end: 最初の字が動き始めてから
    ok(`${w} 1 題の7文字が、左から順に約70ms おきに出る`, ch.length === 7 && ch.every((v) => v !== null) && gap.every((g) => g >= 30 && g <= 125) && Math.abs(ch[6] - ch[0] - 420) <= 90, { ch, gap });
    ok(`${w} 2 始めは見えず、寝かせた形から起き上がる`, r.rec[0].ch.every((v) => v < 0.5) && /^matrix3d/.test(r.rec[0].tf), { first: r.rec[0].ch, tf: r.rec[0].tf });
    ok(`${w} 3 中身は題のあとから、上の物から順にふわっと出る`, up.length === 12 && up.every((v) => v !== null) && up[0] > 400 && up.every((v, i) => !i || v >= up[i - 1]) && up[11] - up[0] >= 200, { ops, up }); // 0番目（#home-lead）は、部屋を作れる端末では隠れている
    ok(`${w} 4 約1.5秒で終わり、題がふつうの字に戻る`, out[w].end >= 1350 && out[w].end <= 1750 && after.text === 'みんなの遊び場' && after.parts === 0 && !after.opening && after.ups === 0, { end: out[w].end, after });
    await p.reload();
    await p.waitForSelector('#game-list .tile');
    await sleep(700);
    const again = await title(p);
    ok(`${w} 5 同じ日に開き直しても出ない`, again.rec === 0 && again.parts === 0, again);
    await p.context().close();
    // 途中の絵: 終わりの予約を止め、動きを決まった時刻で止めて撮る
    const s = await phone(ctx, `題の絵${w}`, { ...wide(w), ls: { 'bg-open-day': '' }, prep: (p) => p.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => { if ((ms === 1500 || ms === 5000) && document.querySelector('#screen-home.opening')) { window.__fin = fn; return 0; } return st(fn, ms, ...a); }; }) });
    for (const ms of [180, 420, 700]) {
      await q(s, (ms) => { for (const a of document.getAnimations()) if (/^op-/.test(a.animationName ?? '')) { a.pause(); a.currentTime = ms; } }, ms);
      await sleep(80);
      const over = await q(s, () => { const c = [...document.querySelectorAll('.op-ch')].map((e) => e.getBoundingClientRect()); return { page: document.documentElement.scrollWidth - innerWidth, lap: Math.max(...c.slice(1).map((r, i) => Math.round(c[i].right - r.left))) }; });
      await shot(s, `題-${w}-${ms}ms`);
      ok(`${w} 6 ${ms}ms の形で、字が重ならず、横にはみ出さない`, over.page <= 0 && over.lap <= 2, over);
    }
    await q(s, () => window.__fin());
    ok(`${w} 7 止めていた終わりを動かすと、ふつうの題に戻る`, (await title2(s)).parts === 0);
    await s.context().close();
  }
  // 途中で押すとすぐ終わる・動きを減らす設定では出ない・日付が替わればまた出る
  const t = await phone(ctx, '押す', { ls: { 'bg-open-day': '' }, prep: record });
  await waitFor(t, () => window.__rec.length > 3, null, 4000);
  await t.touchscreen.tap(200, 700);
  await sleep(60);
  const cut = await q(t, () => ({ n: Math.round((window.__endAt ?? performance.now()) - window.__rec[0].t), on: document.getElementById('screen-home').classList.contains('opening'), text: document.querySelector('.home-header h1').innerHTML }));
  ok('8 途中で押すと、すぐ終わって題がふつうの字に戻る', !cut.on && cut.n < 1300 && cut.text === 'みんなの遊び場', cut);
  const calm = await phone(ctx, 'ひかえめ', { calm: true, ls: { 'bg-open-day': '' }, prep: record });
  await sleep(700);
  ok('9 動きを減らす設定では出ない', (await title(calm)).rec === 0);
  const next = await phone(ctx, '次の日', { ls: { 'bg-open-day': new Date(Date.now() - 864e5).toDateString() }, prep: record });
  ok('10 日付が替わっていれば、また出る', await waitFor(next, () => window.__rec.length > 3, null, 4000));
  // 題の動きの印が付いた直後（まだ描かれていない）に0.9秒止める。ゲームの札が多く、開いた直後の描き始めが遅れる端末のまね
  const slow = await phone(ctx, '遅い', { ls: { 'bg-open-day': '' }, prep: (p) => record(p).then(() => p.addInitScript(() => new MutationObserver((_, mo) => { if (!document.getElementById('screen-home')?.classList.contains('opening')) return; mo.disconnect(); window.__held = performance.now(); while (performance.now() - window.__held < 900); }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] }))) });
  await waitFor(slow, () => !!window.__endAt, null, 7000);
  const last = await q(slow, () => ({ held: !!window.__held, n: window.__rec.length, ch: window.__rec.at(-1)?.ch, up: window.__rec.at(-1)?.up.map(([, v]) => v) }));
  ok('11 描き始めが0.9秒遅れても、題の最後の字と中身が出そろってから終わる', last.held && last.n > 10 && last.ch.every((v) => v > 0.97) && last.up.every((v) => v > 0.97), last);
  console.log('値 ' + JSON.stringify(out));
  return out;
}
const title2 = (p) => q(p, () => ({ parts: document.querySelector('.home-header h1').children.length }));

/* ---------- 対局のあとのホーム ---------- */
// 手番の人の画面から、ゲームの CPU と同じ手を打って最後まで進める
async function playOut(pages, ms = 40000) {
  const go = () => { const s = window.__s, o = window.__o, G = window.__G; if (!s || !o || G.result(s)) return s && G.result(s) ? 'over' : 'wait'; if (!o.canMove) return 'wait'; const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) }; let m = null; try { m = G.cpu(s, o.me, rules); } catch { /* まだ打てない */ } if (m === null || m === undefined) return 'wait'; o.onMove(m); return 'sent'; };
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) { const r = []; for (const p of pages) r.push(await q(p, go)); if (r.every((x) => x === 'over')) return true; }
  return false;
}
// 戻った直後（点がはじける前）を逃さないよう、back のときはホームが出るまでページの中で待つ
const shelf = (p, id, back = false) => q(p, async ({ id, back }) => {
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  if (back) { for (let i = 0; i < 400 && document.getElementById('screen-home').hidden; i++) await frame(); await frame(); await frame(); }
  const row = (c) => [...document.querySelectorAll(`.game-cat[data-cat="${c}"] .tile`)].map((t) => t.dataset.id), t = document.querySelector(`.foldable .tile[data-id="${id}"]`), sec = t?.closest('.game-cat');
  return { recent: row('recent'), played: row('played'), top: t ? Math.round(t.getBoundingClientRect().top) : null, y: Math.round(scrollY), dot: !!t?.querySelector('.tile-new:not(.gone)'), pg: sec?.querySelector('.pg b')?.textContent ?? null, fresh: document.querySelector('.new-btn:not([hidden]) b')?.textContent ?? null, sum: !!document.querySelector('.room-sum') };
}, { id, back });
async function homeRecent(ctx) {
  const { ok, shot } = ctx, ID = 'nim', out = {};
  const rec = (games, recent) => ({ 'bg-records': JSON.stringify({ played: 3, hwins: 0, best: {}, cpus: {}, seen: [], games: Object.fromEntries(games.map((g) => [g, { p: 1, w: 0 }])), recent }) });
  const home = async (p) => { await q(p, () => document.getElementById('btn-leave').click()); await pressWhen(p, '出る', { root: '.leave-pop:not(.closing)' }); return shelf(p, ID, true); };
  // 前に別のゲームを遊んだ端末（持ち主）が部屋を作り、招待された端末（持ち主でない。このゲームも前に遊んだ）と2人で
  const pair = async () => {
    const nets = await brokers();
    const host = await phone(ctx, '作った人', { nets, ls: rec(['tictactoe', 'reversi'], ['tictactoe', 'reversi']) }), guest = await phone(ctx, '招待された人', { nets, owner: false, ls: rec(['tictactoe', ID], ['tictactoe', ID]) });
    // 部屋を作った人は、上の物が増減しても自分で位置を合わせないブラウザ（iOS 26 までの Safari）の形で通す。「はじめて」の人は、自分で合わせるブラウザのまま
    await q(host, () => { document.documentElement.style.overflowAnchor = 'none'; document.body.style.overflowAnchor = 'none'; });
    await q(host, (id) => document.querySelector(`.foldable .tile[data-id="${id}"]`).scrollIntoView({ block: 'center' }), ID);
    await sleep(200);
    const a = await shelf(host, ID), ga = await shelf(guest, ID);
    const code = await makeRoom(host, ID, 'ほすと');
    await q(guest, (c) => { const i = document.getElementById('join-code'); i.value = c; i.dispatchEvent(new Event('input', { bubbles: true })); }, code);
    await pressWhen(guest, '参加する', { root: '#screen-home', ms: 3000 });
    await guest.waitForSelector('#ask-name, #screen-play:not([hidden])');
    if (await guest.locator('#ask-name').count()) { await guest.fill('#ask-name', 'みか'); await guest.press('#ask-name', 'Enter'); }
    await guest.waitForSelector('#screen-play:not([hidden])');
    for (const p of [host, guest]) await grabState(p, ID);
    await pressWhen(guest, '準備OK');
    await pressWhen(host, '始める', { root: '#dock' });
    ok('1 前提: 2人で最後まで遊べた', await playOut([host, guest]) && await waitFor(host, () => !!document.querySelector('#dock.again-dock:not([hidden])'), null, 15000));
    await waitFor(guest, () => !!document.querySelector('#dock.again-dock:not([hidden])'), null, 15000);
    await sleep(600);
    await home(guest);
    const b = await home(host);
    await shot(host, '1-戻ったホーム');
    await sleep(3200);
    const c = await shelf(host, ID), gc = await shelf(guest, ID);
    await shot(guest, '2-招待された人のホーム');
    ok('2 前に別のゲームを遊んだ端末でも、戻ったホームの「さっき遊んだ」の先頭がいま遊んだゲーム', c.recent.join() === `${ID},tictactoe,reversi`, { a, c });
    ok('3 見ていた札の位置は、部屋へ入る前と同じ（戻った直後は、画面が出る動きの 10px まで）', Math.abs(b.top - a.top) <= 12 && Math.abs(c.top - a.top) <= 3, { a, b, c });
    ok('4 戻った直後は札の点と本数がまだそのままで、はじけてから減る', a.dot && b.dot && b.fresh === a.fresh && b.pg === a.pg && !c.dot && Number(c.fresh) === Number(a.fresh) - 1 && Number(c.pg) === Number(a.pg) + 1, { a, b, c });
    ok('5 持ち主でない端末の「遊んだゲーム」も、いま遊んだ順に並ぶ', ga.played.join() === `tictactoe,${ID}` && gc.played.join() === `${ID},tictactoe`, { ga, gc });
    ok('6 部屋のまとめの札が12秒で消えても、見ている札の位置は動かない（自分で位置を合わせないブラウザ）', c.sum && await waitFor(host, () => !document.querySelector('.room-sum'), null, 12000) && Math.abs((await shelf(host, ID)).top - a.top) <= 3, { a, c, d: await shelf(host, ID) });
    out.pair = { a, b, c, ga: ga.played, gc: gc.played };
    nets.forEach((x) => x.stop());
  };
  // はじめての1局（「さっき遊んだ」の段が増える）。CPU と
  const first = async () => {
    const nets = await brokers(), p = await phone(ctx, 'はじめて', { nets });
    await q(p, (id) => document.querySelector(`.foldable .tile[data-id="${id}"]`).scrollIntoView({ block: 'center' }), ID);
    await sleep(200);
    const a = await shelf(p, ID);
    await makeRoom(p, ID, 'わたし');
    await grabState(p, ID);
    await pressWhen(p, '始める', { root: '#dock' });
    ok('7 前提: CPU と最後まで遊べた', await playOut([p]) && await waitFor(p, () => !!document.querySelector('#dock.again-dock:not([hidden])'), null, 15000));
    await sleep(600);
    const b = await home(p);
    await sleep(3200);
    const c = await shelf(p, ID);
    await shot(p, '3-はじめての1局のあと');
    ok('8 はじめての1局のあとも「さっき遊んだ」に出て、段が増えた分で札の位置がずれない', c.recent.join() === ID && !a.recent.length && Math.abs(b.top - a.top) <= 12 && Math.abs(c.top - a.top) <= 3, { a, b, c });
    ok('9 まとめの札が消えても、札の位置が2重に動かない（自分で位置を合わせるブラウザ）', c.sum && await waitFor(p, () => !document.querySelector('.room-sum'), null, 14000) && Math.abs((await shelf(p, ID)).top - a.top) <= 3, { a, c, d: await shelf(p, ID) });
    out.first = { a, b, c };
    nets.forEach((x) => x.stop());
  };
  await Promise.all([pair(), first()]);
  return out;
}

/* ---------- パソコンの広い画面 ---------- */
async function wide(ctx) {
  const { ok, shot } = ctx, out = {};
  const box = `const box = (s) => { const e = typeof s === 'string' ? document.querySelector(s) : s; if (!e || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
    const over = () => [...document.querySelectorAll('main *')].filter((e) => e.offsetParent && !e.closest('.recent')).filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); }).slice(0, 4).map((e) => e.className || e.tagName);`;
  const see = (p, body) => p.evaluate(`(() => { ${box} return { page: document.documentElement.scrollWidth, W: innerWidth, H: innerHeight, over: over(), ${body} }; })()`);
  const lobby = (p) => see(p, `l: box('.lobby-l'), r: box('.lobby-r'), lb: Math.max(...[...document.querySelectorAll('.lobby-l > *')].map((e) => box(e)?.b ?? 0)), rb: Math.max(...[...document.querySelectorAll('.lobby-r > *')].map((e) => box(e)?.b ?? 0)), n: [document.querySelectorAll('.lobby-l > *').length, document.querySelectorAll('.lobby-r > *').length], dock: box('#dock'), y: scrollY`);
  const one = async (w, h) => {
    const k = `${w}x${h}`, nets = await brokers(1000), o = (out[k] = {});
    const p = await phone(ctx, k, { nets, w, h, dsf: 1, touch: false, ls: { 'bg-records': JSON.stringify({ played: 9, hwins: 0, best: {}, cpus: {}, seen: [], games: { tictactoe: { p: 3, w: 1 }, daifugo: { p: 2, w: 0 }, reversi: { p: 1, w: 1 } }, recent: ['daifugo', 'tictactoe', 'reversi'] }), 'bg-favs': JSON.stringify(['shogi', 'daifugo']) } });
    const home = () => see(p, `side: box('.home-side'), list: box('#game-list'), cols: new Set([...document.querySelectorAll('.foldable[data-cat="board"] .tile')].map((t) => Math.round(t.getBoundingClientRect().left))).size, tile: box('.foldable .tile'), y: scrollY`);
    o.home = await home();
    await shot(p, `${k}-1-ホーム`);
    await q(p, () => window.scrollTo(0, 1600));
    await sleep(250);
    o.down = await home();
    await shot(p, `${k}-2-ホームを送った`);
    const two = (v) => v.side && v.list && v.side.r <= v.list.l && v.list.r - v.list.l > 2 * (v.side.r - v.side.l) && v.cols === 6 && v.page <= v.W && !v.over.length;
    ok(`${k} 1 ホームは2列で、札は6列。横にはみ出さない`, two(o.home) && two(o.down), o.home);
    ok(`${k} 2 下へ送っても、左の列は画面の上に残る`, o.down.y > 1000 && o.down.side.t >= 0 && o.down.side.t <= 20, o.down);
    await q(p, () => window.scrollTo(0, 0));
    await makeRoom(p, 'tictactoe', 'ほすと');
    await sleep(500);
    let friend;
    const lobbies = [['ひとり', null], ['友だちが来た', async () => { friend = await phone(ctx, `${k}友だち`, { nets, dsf: 1 }); await enter(friend, new URL(p.url()).searchParams.get('room'), 'みか'); await waitFor(p, () => /みか/.test(document.querySelector('#board').textContent), null, 6000); }], ['詳細設定を開いた', () => q(p, () => { [...document.querySelectorAll('#board details.lobby-rules')].find((d) => d.querySelector('summary').textContent.startsWith('詳細設定')).open = true; })]];
    for (const [name, go] of lobbies) {
      await go?.();
      await sleep(500);
      const v = o[name] = await lobby(p);
      await shot(p, `${k}-3-待合室-${name}`);
      ok(`${k} 3 待合室（${name}）は2列で、重ならず、横にはみ出さない`, v.l && v.r && v.l.r <= v.r.l && v.n[0] > 0 && v.n[1] > 0 && v.page <= v.W && !v.over.length, v);
    }
    await grabState(p, 'tictactoe');
    ok(`${k} 4 前提: 友だちが準備OKを押すと始められる`, await pressWhen(friend, '準備OK', { root: '#dock' }) && await pressWhen(p, '始める', { root: '#dock' }) && await waitFor(p, () => !!window.__s, null, 8000));
    await sleep(2500); // 始まりの幕が上がるまで
    o.play = await see(p, `board: box('#board'), status: box('#status'), dock: box('#dock'), bar: box('#room-bar')`);
    await shot(p, `${k}-4-対局`);
    ok(`${k} 4 対局の画面が横にはみ出さず、盤が1画面に入る`, o.play.page <= o.play.W && !o.play.over.length && o.play.board.b - o.play.board.t <= o.play.H, o.play);
    nets.forEach((b) => b.stop());
  };
  await Promise.all([one(1366, 768), one(1536, 864), one(1920, 1080), one(2560, 1440)]);
  for (const [k, o] of Object.entries(out)) console.log(`値 ${k} ホームの左の列 ${o.home.side.l}〜${o.home.side.r}・一覧 ${o.home.list.l}〜${o.home.list.r}・札 ${o.home.tile.r - o.home.tile.l}px／待合室 ${o['ひとり'].l.l}〜${o['ひとり'].r.r}・左右の列の下の差（左−右） ${['ひとり', '友だちが来た', '詳細設定を開いた'].map((n) => `${n} ${o[n].lb - o[n].rb}px`).join('・')}`);
  return out;
}

/* ---------- 切り欠き ---------- */
async function notch(ctx) {
  const { ok, shot } = ctx, out = {};
  // 画面に貼り付く物（帯・下の段・さがす段）はいつも、ほかの字とボタンはいちばん上へ送ったときに、切り欠きを避けているか
  const see = (p, cut, fixedOnly = false) => q(p, ({ cut, fixedOnly }) => {
    const W = innerWidth, H = innerHeight, bad = [], stuck = ['#net-banner', '#dock', '.home-find .game-cats', '.toast'];
    const list = fixedOnly ? stuck.flatMap((s) => [...document.querySelectorAll(s)]) : [...document.querySelectorAll('.screen:not([hidden]) :is(button, h1, h2, h3, p, small, input, summary, .net-banner), #net-banner, #dock button')];
    let n = 0;
    for (const e of list) {
      if (!e.checkVisibility() || !(e.textContent || e.placeholder || '').trim()) continue;
      const g = document.createRange(); g.selectNodeContents(e);
      const r = e.matches('input, button') ? e.getBoundingClientRect() : g.getBoundingClientRect();
      if (r.width < 1 || r.bottom < 0 || r.top > H || e.closest('.recent')) continue;
      n++;
      if (r.top < cut.top - 0.5 || r.left < (cut.left ?? 0) - 0.5 || r.right > W - (cut.right ?? 0) + 0.5 || (e.closest('#dock') && r.bottom > H - (cut.bottom ?? 0) + 0.5)) bad.push(`${(e.textContent || e.placeholder).trim().slice(0, 12)} ${Math.round(r.left)},${Math.round(r.top)}〜${Math.round(r.right)},${Math.round(r.bottom)}`);
    }
    return { n, bad: bad.slice(0, 6), y: Math.round(scrollY), banner: document.getElementById('net-banner')?.hidden === false ? Math.round(document.getElementById('net-banner').getBoundingClientRect().top) : null };
  }, { cut, fixedOnly });
  const one = async (k, w, h, cut) => {
    const nets = await brokers(), seen = (out[k] = {});
    const p = await phone(ctx, k, { nets, w, h, dsf: 1, calm: true }), cdp = await p.context().newCDPSession(p);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: cut });
    const top = async (name) => { await q(p, () => scrollTo(0, 0)); await sleep(300); seen[name] = await see(p, cut); await shot(p, `${k}-${name}`); ok(`${k} ${name}: いちばん上で、字もボタンも切り欠きの下へ入らない`, seen[name].n > 3 && !seen[name].bad.length, seen[name]); };
    const down = async (name) => { await q(p, () => scrollTo(0, 700)); await sleep(500); seen[name] = await see(p, cut, true); await shot(p, `${k}-${name}`); ok(`${k} ${name}: 下へ送っても、貼り付く物は切り欠きの下へ入らない`, seen[name].n > 0 && !seen[name].bad.length, seen[name]); };
    await top('1-ホーム');
    await down('2-ホームを送った');
    await makeRoom(p, 'tictactoe', 'わたし');
    await top('3-待合室');
    const under = await q(p, (b) => [0.2, 0.5, 0.8].map((x) => document.elementFromPoint(innerWidth * x, innerHeight - b / 2)).map((e) => e?.closest('#dock') ? 'dock' : (e?.textContent ?? '').trim().slice(0, 10)), cut.bottom);
    ok(`${k} 3 下に留めた段と画面の端のあいだに、後ろの中身が見えない`, under.every((x) => x === 'dock'), under);
    await start2(p);
    await top('4-対局');
    nets.forEach((b) => b.stop()); // 通信が切れた形にする（このあとつなぎ直しに失敗した記録がコンソールに残るのは、ねらいどおり）
    const cutOff = await waitFor(p, () => document.getElementById('net-banner')?.hidden === false, null, 12000);
    await top('5-通信が切れた帯');
    ok(`${k} 5 帯が出て、切り欠きのすぐ下にある`, cutOff && seen['5-通信が切れた帯'].banner >= (cut.top ?? 0), seen['5-通信が切れた帯']);
    await q(p, () => { document.getElementById('screen-play').style.minHeight = '2200px'; }); // マルバツは1枚に収まって送れないので、縦に長い対局の形にする
    await down('6-帯のまま送った');
    ok(`${k} 6 送っても、帯は切り欠きのすぐ下に残る`, seen['6-帯のまま送った'].y > 400 && Math.abs(seen['6-帯のまま送った'].banner - cut.top) <= 1, seen['6-帯のまま送った']);
  };
  const start2 = async (p) => { await grabState(p, 'tictactoe'); await start(p); await sleep(600); };
  await Promise.all([one('縦', 393, 852, { top: 59, bottom: 34 }), one('横', 852, 393, { top: 0, left: 59, right: 59, bottom: 21 })]);
  ctx.errs.splice(0, ctx.errs.length, ...ctx.errs.filter((x) => !/WebSocket|ERR_CONNECTION/.test(x)));
  return out;
}
