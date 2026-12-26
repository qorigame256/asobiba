// 2026-12-24 の網羅点検（アプリ版の組）の直しの確認（node tools/probes/tenken1224-q-logic.mjs。数秒・画面なし）。
//   帯広告（ads.js）を、部品の Swift（BannerExecutor.swift）と同じ順で動く偽物の殻で動かす: ページが移っても帯が残る・自動更新の失敗・画面の幅の変化。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const app = new URL('../../app/', import.meta.url);
const tick = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });
let n = 0;
const page = () => import(new URL(`js/ads.js?v=${++n}`, app)); // 開き直したページ（ads.js の覚えは新しくなり、殻に貼った帯は残る）

// 貼ってある帯（sub）はページが移っても残り、知らせの受け口（on）だけ消える。帯の読み込みは st.load() か st.fail() を呼んだときに終わる
function shell() {
  const st = { log: [], sub: null, cur: null, on: {}, win: {}, w: 834, consent: Promise.resolve(), inset: '' };
  const fire = (ev, d) => (st.on[ev] ?? []).slice().forEach((fn) => fn(d));
  const say = (name) => { st.log.push(name); };
  const size = (bv) => fire('bannerAdSizeChanged', { width: bv?.w ?? 0, height: bv ? 61 : 0 });
  const removeView = () => { st.sub = null; };
  st.load = () => { st.sub = st.cur; size(st.sub); }; // 自動更新でも同じ
  st.fail = () => { removeView(); size(null); fire('bannerAdFailedToLoad', { code: 0 }); };
  const admob = {
    addListener: async (ev, fn) => { (st.on[ev] ??= []).push(fn); return { remove: async () => {} }; },
    requestConsentInfo: async () => { await st.consent; return { canRequestAds: true }; },
    trackingAuthorizationStatus: async () => ({ status: 'denied' }),
    initialize: async () => {}, setApplicationMuted: async () => {}, prepareInterstitial: async () => {},
    showBanner: async () => { say('show'); removeView(); st.cur = { hidden: false, w: st.w }; },
    hideBanner: async () => { say('hide'); if (st.sub) st.sub.hidden = true; size(null); },
    resumeBanner: async () => { say('resume'); if (!st.sub) throw new Error('not find subView'); st.sub.hidden = false; size(st.sub); },
    removeBanner: async () => { say('remove'); removeView(); },
  };
  const shop = { addListener: async () => ({ remove: async () => {} }), getPurchases: async () => ({ purchases: [] }) };
  globalThis.window = { addEventListener: (ev, fn) => { (st.win[ev] ??= []).push(fn); }, matchMedia: () => ({ matches: false, addEventListener() {} }), Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true, registerPlugin: (name) => (name === 'AdMob' ? admob : shop) } };
  globalThis.document = { documentElement: { get clientWidth() { return st.w; }, style: { setProperty: (k, v) => { if (k === '--ad-h') st.inset = v; } } }, addEventListener() {}, hidden: false };
  st.visible = () => !!(st.sub && !st.sub.hidden);
  st.winFire = (ev) => (st.win[ev] ?? []).forEach((fn) => fn({}));
  st.leave = () => { st.on = {}; st.win = {}; st.inset = ''; };
  st.count = (name) => st.log.filter((x) => x === name).length;
  return st;
}
// ホームに帯が出ている所まで
async function home(st) {
  const ads = await page();
  ads.setBanner(true);
  await ads.initAds({ muted: false });
  await tick(5);
  st.load();
  assert.ok(st.visible() && st.inset === '61px', '始めの形: ホームに帯が出る');
  return ads;
}

const scenes = {
  // 規約の画面へ移ると帯は隠れる。隠す命令が間に合わずに残っても、戻ったページが用意の始めに外すので、同意の確かめの間に対局へ入っても出ない
  async leave() {
    const st = shell();
    await home(st);
    st.winFire('pagehide');
    await tick(5);
    assert.equal(st.visible(), false, 'ページを離れるとき帯を隠す');
    st.sub.hidden = false; // 間に合わなかった形
    st.leave();
    let go;
    st.consent = new Promise((r) => { go = r; });
    const ads = await page();
    ads.setBanner(true);
    const p = ads.initAds({ muted: false });
    await tick(10);
    assert.equal(st.visible(), false, '戻ったページは、同意の確かめを待たずに前のページの帯を外す');
    ads.setBanner(false); // 対局へ
    go();
    await p;
    await tick(10);
    assert.equal(st.visible(), false, '用意が済んでも、対局の画面に帯は出ない');
    ads.setBanner(true);
    await tick(5);
    st.load();
    assert.ok(st.visible() && st.inset === '61px', 'ホームへ戻ると帯が出る');
  },
  // 出ている帯の自動更新が失敗しても、間をあけて頼み直す
  async retry() {
    const st = shell();
    const real = performance.now.bind(performance);
    let skip = 0;
    performance.now = () => real() + skip;
    const ads = await home(st);
    st.fail();
    assert.equal(st.inset, '0px', '失敗して消えた帯の分はあけない');
    for (let i = 0; i < 5; i++) { ads.setBanner(true); await tick(1); }
    assert.equal(st.count('show'), 1, '失敗のすぐあとは、描き直しのたびに頼み直さない');
    skip = 31000;
    for (let i = 0; i < 5; i++) { ads.setBanner(true); await tick(1); }
    assert.equal(st.count('show'), 2, '間をあけたら、対局へ入らなくても1回だけ頼み直す');
    st.load();
    assert.ok(st.visible() && st.inset === '61px', '頼み直した帯が出る');
  },
  // 向きを変えると今の幅で作り直す。対局の間に変えたら、次に出すとき。幅が同じなら何もしない
  async turn() {
    const st = shell();
    st.w = 1194;
    const ads = await home(st);
    st.winFire('resize');
    await tick(350);
    assert.equal(st.count('show'), 1, '幅が同じなら作り直さない');
    st.w = 834;
    st.winFire('resize');
    await tick(350);
    st.load();
    assert.deepEqual([st.count('show'), st.sub.w, st.visible()], [2, 834, true], 'ホームで向きを変えると、今の幅で作り直す');
    ads.setBanner(false);
    await tick(5);
    st.w = 1194;
    st.winFire('resize');
    await tick(350);
    assert.deepEqual([st.count('show'), st.visible()], [2, false], '対局の間に向きを変えても、帯は出ない');
    ads.setBanner(true);
    await tick(5);
    st.w = 834; // 読み込みの間にも向きを変える
    st.winFire('resize');
    await tick(350);
    st.load();
    await tick(350);
    st.load();
    assert.deepEqual([st.count('show'), st.sub.w, st.visible()], [4, 834, true], '読み込みの間に向きを変えたら、終わってから今の幅で作り直す');
  },
};
const scene = process.argv[1] === fileURLToPath(import.meta.url) ? process.argv[2] : undefined;
if (scene) {
  await scenes[scene]();
  process.exit(0);
}
for (const name of Object.keys(scenes)) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), name], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, `${name}: ${/AssertionError[^\n]*/.exec(r.stderr)?.[0] ?? r.stderr}`);
}
console.log('tenken1224-q OK');
