// 広告と追跡（App Store 版だけ。2026-10-17・10-22 本人の決定。.claude/rules/appstore.md の「本人が決めたこと」の 3）。ウェブ版では何もしない。
// 広告は Google の AdMob を、Capacitor の部品 @capacitor-community/admob（native/package.json）で出す。
// 部品は殻の中の本物の画面（ウェブの画面の上）に描くので、帯広告の高さだけウェブの画面の下をあける（CSS の --ad-h）。
// - 帯広告: ホーム画面と待合室の一番下だけ（対局の画面には出さない。Google の決まりで、遊んでいる画面とボタンのすぐ横は不可）。
// - 全画面広告: 決着した対局を AD_EVERY 回数えるごとに1回、前の広告から AD_GAP_MS 以上あける。結果の画面でその人が自分で
//   「もう一回」「メンバーを変える」「← ホーム」を押したときに出し、閉じてから押した動きを進める（beforeLeaveResult）。
// - 追跡の許可（ATT）: 初めて開いたときに iPhone の画面だけを出す（先に説明を出さない。本人の選択）。2回目からは iPhone が聞かない。
// 数えた回数・時刻は覚えない（アプリを閉じると0から。端末に残す情報を増やさないため。Claude の判断）。
// 「広告を消す」（買い切り。2026-10-22 本人の決定。下のセット SET_ID でも同じに消える）: 買った人には帯も全画面も出さない。課金の部品は @capgo/native-purchases（Apple と直接やり取りし、
// 外のサーバーを通らない）。買ったかどうかは起動のたびに iPhone に聞き（Apple の記録。返金されたものは入らない）、端末には覚えない。
// 起動のときに買ってあれば、広告の仕組みも追跡の許可の画面も動かさない（広告を出さないので聞く理由が無い）。
// 日替わりの遊びを開ける分（2026-12-04 本人の決定。開け閉めは unlock.js）: リワード広告（showReward）と、買い切り3つ（ALL_GAMES_ID・PICK5_ID・SET_ID。
// セットは「広告を消す」も兼ねる）。

import { IS_APP } from './platform.js';

// いまは Google の試験用の番号（https://developers.google.com/admob/ios/test-ads）。本物の番号は本人の AdMob 登録のあとに替える。
// アプリの番号（~ の付いたほう）は native/ios/App/App/Info.plist の GADApplicationIdentifier にある。
export const AD_UNITS = {
  banner: 'ca-app-pub-3940256099942544/2435281174', // 試験用（帯・幅に合わせる形）
  interstitial: 'ca-app-pub-3940256099942544/4411468910', // 試験用（全画面）
  reward: 'ca-app-pub-3940256099942544/1712485313', // 試験用（リワード。見終わると遊びが開く。unlock.js）
};
// 広告の年齢の上限は「T（十代以上向け）」まで（2026-12-10 本人の決定。審査 2.5.18「広告はアプリの年齢区分に合うこと」で、アプリは 13+）。
// 部品の initialize に渡すと、全部の広告の頼みに効く（AdMob の管理画面の設定より厳しいほうが効く見込み。未確認）
const AD_INIT = { maxAdContentRating: 'Teen' };
// 「広告を消す」の商品の番号（App Store Connect に「非消耗型」で同じ番号を登録する。Claude の判断。登録したら変えられない）
export const NO_ADS_ID = 'io.github.qorigame256.asobiba.removeads';
// 遊びを開ける買い切り（2026-12-04 本人の決定。unlock.js）。どれも「非消耗型」で登録する（番号は Claude の判断）。
// セットは「全部の遊び」と「広告を消す」の両方が効く。
export const ALL_GAMES_ID = 'io.github.qorigame256.asobiba.allgames';
export const PICK5_ID = 'io.github.qorigame256.asobiba.pick5';
export const SET_ID = 'io.github.qorigame256.asobiba.allgamesnoads';
const AD_EVERY = 3;
const AD_GAP_MS = 3 * 60 * 1000;
const BANNER_WAIT_MS = 30 * 1000; // 出ている帯の読み込みに失敗したら、次に頼むまでこの時間をあける（待合室は描き直すたびに setBanner を呼ぶので、続けて頼まないように。Claude の判断）
export const SHOW_WAIT_MS = 120 * 1000; // 全画面広告が閉じた知らせが来なくても、この時間がたったら先へ進める（止まったままにしない）

let admob = null; // 部品（使えないときは null のまま。ウェブ版・部品の無い殻）
let shop = null; // 課金の部品（使えないときは null）
let noAds = false; // 「広告を消す」を買ってある
let started = false; // 広告の仕組みを動かし始めた（買ってある人には動かさない）
let muted0 = false;
const noAdsWatchers = new Set();
let owned = new Set(); // 買ってある商品の番号（「広告を消す」と買う色）
let ownedKnown = false; // iPhone に一度聞けた（聞けるまでは、覚えている色を外さない）
const ownedWatchers = new Set();
let ready = false; // 広告を頼んでよい
let wantBanner = false;
let bannerOn = false; // 帯広告を出している（隠しているときは false）
let bannerMade = false; // showBanner で作った（2回目からは resumeBanner で戻す）
let bannerLoading = false; // 作った帯を読み込んでいる間（まだ貼られていないので resumeBanner は断られる）
let bannerAgainAt = 0; // 失敗のあと、帯をまた頼んでよい時刻（performance.now）
let againTimer = 0;
let bannerW = 0; // 帯を作ったときの画面の幅
let loaded = false; // 全画面広告を用意できている
let loading = false;
let counted = 0; // 前の全画面広告のあとに決着した対局の数
let lastShown = -Infinity; // 前の全画面広告を出した時刻（performance.now）
const seen = new Set(); // 数えた対局（同じ対局の描き直しで2回数えない）

const setInset = (px) => document.documentElement.style.setProperty('--ad-h', px > 0 ? px + 'px' : '0px');

// 起動のときに1回。帯広告を出したい状態なら、用意ができしだい出す
export async function initAds({ muted }) {
  if (!IS_APP) return;
  muted0 = !!muted;
  const cap = window.Capacitor;
  shop = cap?.isPluginAvailable?.('NativePurchases') ? cap.registerPlugin?.('NativePurchases') ?? null : null;
  if (shop) {
    // 家族の承認（承認を待つ買い物）が通ったとき・返金されたときに iPhone から届く
    try { await shop.addListener('transactionUpdated', () => { checkOwned(); }); } catch { /* 届かなくても起動のたびに確かめる */ }
    await checkOwned();
  }
  if (!noAds) await startAds();
}

// 買ってあるもの（「広告を消す」と買う色）を iPhone に聞き直す（いまも使える買い物だけ。返金されたものは入らない）
async function checkOwned() {
  if (!shop) return noAds;
  try {
    const { purchases = [] } = await shop.getPurchases({ productType: 'inapp', onlyCurrentEntitlements: true });
    owned = new Set(purchases.filter((p) => !p.revocationDate).map((p) => p.productIdentifier));
    ownedKnown = true;
    setNoAds(owned.has(NO_ADS_ID) || owned.has(SET_ID));
    ownedWatchers.forEach((fn) => fn());
  } catch (e) {
    console.warn('買ったかどうかを確かめられませんでした', e); // そのときは前のまま
  }
  return noAds;
}

function setNoAds(on) {
  if (noAds === !!on) return;
  noAds = !!on;
  if (noAds) syncBanner(); // 帯を隠す（全画面は beforeLeaveResult が出さない）
  else if (!started) startAds(); // 返金で戻ったとき
  else syncBanner();
  noAdsWatchers.forEach((fn) => fn(noAds));
}

async function startAds() {
  if (started) return;
  started = true;
  admob = window.Capacitor?.registerPlugin?.('AdMob') ?? null;
  if (!admob || !window.Capacitor?.isPluginAvailable?.('AdMob')) { admob = null; return; }
  try {
    // 部品は、帯を出す・戻すと高さを、隠す・読み込みに失敗すると0を知らせる。隠したあとの0は、こちらで先に0にしてあるので見なくてよい
    await admob.addListener('bannerAdSizeChanged', (s) => {
      if (s?.height > 0) { bannerLoading = false; onTurn(); } // 読み込みの間に向きが変わっていたら作り直す
      if (bannerOn) setInset(Math.ceil(s?.height ?? 0));
      else if (s?.height > 0) hideLate();
    });
    // 殻に貼った帯はページが移っても残る（規約の画面から戻った・iOS が画面を読み直した）。同意の確かめ（通信）を待つ前に、前のページの帯を外す
    await admob.removeBanner().catch(() => {});
    window.addEventListener('pagehide', () => setBanner(false)); // 規約の画面へ持ち越さない
    window.addEventListener('resize', onTurn);
    // 読み込みに失敗すると部品が帯を消すので、次に出すときは作り直す
    await admob.addListener('bannerAdFailedToLoad', bannerLost);
    await admob.addListener('interstitialAdLoaded', () => { loaded = true; loading = false; });
    await admob.addListener('interstitialAdFailedToLoad', () => { loaded = false; loading = false; });
    // ヨーロッパなどで要る同意の画面（Google の UMP）。配信は日本だけなので AdMob に文面は作っていないが、配る国を増やしたときのために聞いておく
    let consent = null;
    try { consent = await admob.requestConsentInfo(); } catch { /* 聞けなくても日本では広告を頼める */ }
    if (consent?.isConsentFormAvailable && consent.status === 'REQUIRED') consent = await admob.showConsentForm();
    if (consent && consent.canRequestAds === false) return;
    // 追跡の許可は、広告の仕組みを動かす前に聞く（許可した人には最初の広告から個人に合わせた広告になる）
    try {
      const t = await admob.trackingAuthorizationStatus();
      if (t?.status === 'notDetermined') await admob.requestTrackingAuthorization();
    } catch { /* 聞けなくても広告は出せる */ }
    await admob.initialize(AD_INIT);
    await admob.setApplicationMuted({ muted: muted0 });
    ready = true;
    prepare();
    syncBanner();
  } catch (e) {
    console.warn('広告を用意できませんでした', e);
  }
}

// 🔇 のときは広告の音も消す
export function setAdsMuted(muted) {
  muted0 = !!muted;
  if (ready || rewardOnly) admob.setApplicationMuted({ muted: !!muted }).catch(() => {});
}

// 帯広告を出す画面（ホーム・待合室）かどうか。画面が替わるたびに呼ぶ
export function setBanner(on) {
  wantBanner = !!on;
  syncBanner();
}

let syncing = Promise.resolve();
// 帯を出さない画面へ移ったあとで、頼んであった帯の読み込みが終わった: 読み込みの前の hideBanner は、まだ貼られていない帯には効かないので隠し直す（対局の画面に帯が重なっていた）
function hideLate() {
  syncing = syncing.then(async () => {
    if (bannerOn) return; // 待つ間に帯を出す画面へ戻った
    try { await admob.hideBanner(); } catch (e) { console.warn('帯広告', e); }
  });
}
function bannerLost() {
  bannerMade = bannerLoading = false;
  if (!bannerOn) return; // 隠している間の失敗では間をあけない（ホームへ戻ったらすぐ頼む）
  bannerOn = false; // true のままだと、対局へ1回入るまで頼み直せない
  setInset(0);
  bannerAgainAt = performance.now() + BANNER_WAIT_MS;
  // ホームでは画面を開いたときにしか setBanner が呼ばれないので、間があいたら自分で頼み直す（早く鳴って上の時刻の条件で断られないよう、少し足す）
  clearTimeout(againTimer);
  againTimer = setTimeout(syncBanner, BANNER_WAIT_MS + 100);
}
// 帯の幅は作ったときの画面の幅で決まるので、向きや窓の幅が変わったら作り直す（隠している間なら、次に出すときに作る）
const pageW = () => document.documentElement.clientWidth;
let turnTimer = 0;
function onTurn() {
  clearTimeout(turnTimer);
  turnTimer = setTimeout(() => {
    if (!bannerMade || bannerLoading || pageW() === bannerW) return;
    bannerMade = false;
    if (bannerOn && wantBanner) { bannerOn = false; syncBanner(); }
  }, 300);
}
function syncBanner() {
  if (!ready) return;
  syncing = syncing.then(async () => {
    const want = wantBanner && !noAds;
    if (want === bannerOn || (want && performance.now() < bannerAgainAt)) return;
    try {
      if (want) {
        bannerOn = true;
        let shown = false;
        if (bannerMade && bannerLoading) shown = true; // 読み込みが終われば出る。もう1つ作ると帯が2枚になり、隠すときに1枚残りうる
        else if (bannerMade) shown = await admob.resumeBanner().then(() => true, () => false); // 帯が無くなっていると断られる
        if (!shown) {
          bannerW = pageW();
          bannerMade = bannerLoading = true; // 頼む前に付ける（失敗の知らせが先に届いても消せるように）
          await admob.showBanner({ adId: AD_UNITS.banner, adSize: 'ADAPTIVE_BANNER', position: 'BOTTOM_CENTER', margin: 0 }).catch((e) => { bannerLost(); throw e; });
        }
      } else {
        bannerOn = false;
        setInset(0); // 先に下をあけるのをやめる（隠したあとで中身が下に寄るのを待たない）
        await admob.hideBanner();
      }
    } catch (e) {
      console.warn('帯広告', e);
    }
  });
}

function prepare() {
  if (!ready || noAds || loaded || loading) return;
  loading = true;
  admob.prepareInterstitial({ adId: AD_UNITS.interstitial }).catch(() => { loading = false; });
}

// 結果の画面に出た対局を数える（key はその対局を見分ける文字。同じ対局は1回だけ）
export function countFinished(key) {
  if (!IS_APP || seen.has(key)) return;
  seen.add(key);
  counted++;
}

let showing = false;
// 結果の画面のボタン（もう一回など）を押したとき、押した動きの前に呼ぶ。出すときは広告が閉じるまで待つ。
// 出している間にもう一度押されたら、その押した分は捨てる（false を返す）。onShow = 出すと決まったときに1回だけ呼ぶ。
export async function beforeLeaveResult(onShow) {
  if (showing) return false;
  if (!ready || noAds || !loaded || counted < AD_EVERY || performance.now() - lastShown < AD_GAP_MS) {
    prepare();
    return true;
  }
  showing = true;
  loaded = false;
  onShow?.();
  try {
    await new Promise((resolve) => {
      const done = () => { clearTimeout(timer); handles.forEach((h) => h.then((x) => x.remove()).catch(() => {})); resolve(); };
      const timer = setTimeout(done, SHOW_WAIT_MS);
      const handles = [admob.addListener('interstitialAdDismissed', done), admob.addListener('interstitialAdFailedToShow', done)];
      admob.showInterstitial().then(() => { counted = 0; lastShown = performance.now(); }, done);
    });
  } finally {
    showing = false;
    prepare();
  }
  return true;
}

/* ---------- リワード広告（2026-12-04 本人の決定。見終わると遊びが開く。開けるのは unlock.js） ---------- */
// 押したときに読み込んで出す（先に読んでおかない。押さない人の分まで読まないため。Claude の判断）。
// 部品の showRewardVideoAd は、見終わった（ごほうびが出た）ときにだけ返事が来て、途中で閉じると返事が来ないので、
// 部品の知らせ（ごほうび・閉じた・出せなかった）で終わりを見分ける。ごほうびは広告を閉じてから渡す（'rewarded'）。
// 「広告を消す」を買った人には広告の仕組みを動かしていないので、押したときにリワード広告のためだけに部品を用意する（追跡の許可は聞かない。帯も全画面も出さない）。
// 見たあとすぐ全画面の広告が出ないように、見た時刻を前の全画面広告の時刻として数える（Claude の判断）。
const REWARD_WAIT_MS = 5 * 60 * 1000; // 閉じた知らせが来なくても、この時間がたったら先へ進める
let rewardBusy = false;
let rewardOnly = false; // 「広告を消す」を買った人のために、リワード広告のためだけに部品を用意した
export const canReward = () => IS_APP && !!window.Capacitor?.isPluginAvailable?.('AdMob');
async function rewardReady() {
  if (ready || rewardOnly) return true;
  if (started || !noAds) return false; // 広告の仕組みを用意している途中か、同意の画面で断られた
  admob = window.Capacitor?.registerPlugin?.('AdMob') ?? null;
  if (!admob || !canReward()) { admob = null; return false; }
  try {
    await admob.initialize(AD_INIT);
    await admob.setApplicationMuted({ muted: muted0 });
    rewardOnly = true;
    return true;
  } catch (e) {
    console.warn('リワード広告を用意できませんでした', e);
    return false;
  }
}
// 'rewarded'（最後まで見た）・'closed'（途中で閉じた）・'error'（読み込めない・出せない）を返す
export async function showReward() {
  if (!canReward() || rewardBusy || showing) return 'error';
  rewardBusy = true;
  try {
    if (!(await rewardReady())) return 'error';
    await admob.prepareRewardVideoAd({ adId: AD_UNITS.reward });
    let got = false;
    let failed = false;
    let finish;
    const end = new Promise((resolve) => { finish = resolve; });
    const fail = () => { failed = true; finish(); };
    const handles = await Promise.all([
      admob.addListener('onRewardedVideoAdReward', () => { got = true; }),
      admob.addListener('onRewardedVideoAdDismissed', () => finish()),
      admob.addListener('onRewardedVideoAdFailedToShow', fail),
    ]);
    const timer = setTimeout(() => finish(), REWARD_WAIT_MS);
    admob.showRewardVideoAd().then(() => { got = true; }, fail);
    await end;
    clearTimeout(timer);
    handles.forEach((h) => h?.remove?.().catch?.(() => {}));
    if (got) lastShown = performance.now();
    return got ? 'rewarded' : failed ? 'error' : 'closed';
  } catch (e) {
    console.warn('リワード広告', e);
    return 'error';
  } finally {
    rewardBusy = false;
  }
}

/* ---------- 買い切りの商品（「広告を消す」と買う色。2026-10-22 本人の決定。遊びを開ける3つは 2026-12-04） ---------- */
// どちらも App Store Connect に「非消耗型」で登録する。買う色の番号は skin.js の SKIN_PREFIX。

// 課金の部品が使えるか（アプリ版で、殻に部品が入っているとき）
export const canBuyNoAds = () => !!shop;
export const canBuy = canBuyNoAds;
export const hasNoAds = () => noAds;
// 買った・返金されたときに呼ぶ（ボタンの文字を替えるため）
export function onNoAdsChange(fn) { noAdsWatchers.add(fn); }
// その商品を買ってあるか（iPhone に聞けるまでは false）
export const owns = (id) => owned.has(id);
export const ownedChecked = () => ownedKnown;
// 買ってあるものが分かった・変わったときに呼ぶ
export function onOwnedChange(fn) { ownedWatchers.add(fn); }

// 値段（iPhone の国の通貨で、Apple が決めた書き方。"¥300" など）。商品が見つからないときは null
export async function priceOf(id) {
  if (!shop) return null;
  try {
    const { product } = await shop.getProduct({ productIdentifier: id, productType: 'inapp' });
    return product?.priceString || null;
  } catch {
    return null;
  }
}
export const noAdsPrice = () => priceOf(NO_ADS_ID);

// 買う。'bought'（買えた）・'cancelled'（やめた）・'pending'（家族の承認待ちなど）・'error' を返す
export async function buy(id) {
  if (!shop) return 'error';
  try {
    const t = await shop.purchaseProduct({ productIdentifier: id, productType: 'inapp', quantity: 1 });
    if (t?.productIdentifier === id) owned.add(id);
    if ((id === NO_ADS_ID || id === SET_ID) && owned.has(id)) setNoAds(true);
    await checkOwned();
    return owned.has(id) ? 'bought' : 'error';
  } catch (e) {
    const m = String(e?.message ?? e);
    if (/cancel/i.test(m)) return 'cancelled';
    if (/pending/i.test(m)) return 'pending';
    console.warn('買えませんでした', e);
    return 'error';
  }
}
export const buyNoAds = () => buy(NO_ADS_ID);

// 購入を復元（機種を替えたときなど。Apple ID のパスワードを聞かれることがある）。その商品を買ってあったら true
export async function restore(id) {
  if (!shop) return false;
  try { await shop.restorePurchases(); } catch (e) { console.warn('復元できませんでした', e); }
  await checkOwned();
  return owned.has(id);
}
export const restoreNoAds = () => restore(NO_ADS_ID);
