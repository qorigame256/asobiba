// 2026-12-23 の網羅点検（アプリ版・規約・遊び方の組）の直しの確認（node tools/probes/tenken1223-app-logic.mjs。数秒・画面なし）。
//   ads.js（読み込みの遅い帯・リワード広告の消音）と unlock.js（券の返金）は、偽物の殻を置いてアプリ版として動かす。
//   ほかに、遊び方の締め切りの秒とコードの秒・規約と端末に残す情報の鍵・check-private.mjs の見分けを突き合わせる。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const app = new URL('../../app/', import.meta.url);
const tick = (ms = 0) => new Promise((r) => { setTimeout(r, ms); });

// loadMs が 'hand' なら、帯の読み込みは st.load() を呼んだときに終わる（PC が混んで待ち時間が延びても、順番が変わらないように）
// 偽物の殻（帯は部品の Swift と同じ順: 読み込みが終わってから貼って高さを知らせ、隠すのは貼ってある帯だけに効く）
function shell({ owned, loadMs }) {
  const st = { calls: [], onScreen: false, made: false, inset: '', on: {}, owned: new Set(owned) };
  const fire = (ev, d) => (st.on[ev] ?? []).forEach((fn) => fn(d));
  const listen = async (ev, fn) => { (st.on[ev] ??= []).push(fn); return { remove: async () => {} }; };
  const say = (name, r = {}) => async (a) => { st.calls.push(a === undefined ? name : `${name} ${JSON.stringify(a)}`); return r; };
  const admob = {
    addListener: listen,
    requestConsentInfo: async () => ({ canRequestAds: true }),
    trackingAuthorizationStatus: async () => ({ status: 'authorized' }),
    initialize: async () => {},
    setApplicationMuted: say('muted'),
    prepareInterstitial: async () => {},
    showBanner: async () => { st.calls.push('show'); const done = () => { st.made = true; st.onScreen = true; fire('bannerAdSizeChanged', { width: 390, height: 50 }); }; if (loadMs === 'hand') st.load = done; else setTimeout(done, loadMs); },
    hideBanner: async () => { st.calls.push('hide'); if (st.made) st.onScreen = false; fire('bannerAdSizeChanged', { width: 0, height: 0 }); },
    resumeBanner: async () => { if (!st.made) throw new Error('not found'); st.onScreen = true; fire('bannerAdSizeChanged', { width: 390, height: 50 }); },
    removeBanner: async () => { st.made = st.onScreen = false; },
    prepareRewardVideoAd: async () => {},
    showRewardVideoAd: async () => { setTimeout(() => { fire('onRewardedVideoAdReward', {}); fire('onRewardedVideoAdDismissed', {}); }, 5); return {}; },
  };
  const shop = {
    addListener: listen,
    getPurchases: async () => { if (st.offline) throw new Error('offline'); return { purchases: [...st.owned].map((productIdentifier) => ({ productIdentifier })) }; },
  };
  st.fire = fire;
  globalThis.window = { addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true, registerPlugin: (n) => (n === 'AdMob' ? admob : shop) } };
  globalThis.document = { documentElement: { style: { setProperty: (k, v) => { st.inset = v; } } }, addEventListener() {}, hidden: false };
  return st;
}

// 場面ごとに別の node で動かす（ads.js・platform.js は読み込んだときの殻を覚えるため）
const scenes = {
  // 帯を頼んだ直後に対局へ: 読み込みが終わっても帯は出たままにならない。待合室へ戻れば出る
  async banner() {
    const st = shell({ owned: [], loadMs: 'hand' });
    const ads = await import(new URL('js/ads.js', app));
    ads.setBanner(true);
    await ads.initAds({ muted: false });
    await tick(5);
    // 読み込みの間にホームへ戻ってまた対局へ: 帯をもう1枚作らない（作ると、隠しても1枚残りうる）
    ads.setBanner(false);
    await tick(2);
    ads.setBanner(true);
    await tick(2);
    ads.setBanner(false);
    await tick(2);
    st.load();
    await tick(10);
    assert.equal(st.calls.filter((c) => c === 'show').length, 1, '読み込みの間に帯を2枚作らない');
    assert.ok(st.made, '帯の読み込みは終わった');
    assert.equal(st.onScreen, false, '読み込みの遅い帯が対局の画面に残らない');
    assert.equal(st.inset, '0px');
    assert.ok(st.calls.filter((c) => c === 'hide').length <= 3, '隠し直しを繰り返さない');
    ads.setBanner(true);
    await tick(10);
    assert.equal(st.onScreen, true, 'ホームへ戻ると帯が出る');
    assert.equal(st.inset, '50px');
    ads.setBanner(false);
    await tick(10);
    assert.equal(st.onScreen, false);
    // 読み込みの間に行って戻った: 読み込みが終われば出て、下もあく
    st.fire('bannerAdFailedToLoad', {});
    st.made = false;
    st.calls.length = 0;
    ads.setBanner(true);
    await tick(5);
    ads.setBanner(false);
    await tick(2);
    ads.setBanner(true);
    await tick(2);
    st.load();
    await tick(10);
    assert.deepEqual([st.calls.filter((c) => c === 'show').length, st.onScreen, st.inset], [1, true, '50px'], '読み込みの間に行って戻っても、帯は1枚だけ出る');
  },
  // 「広告を消す」を買った人: 1回目のリワード広告のあとの消音の切り替えも部品に届く
  async mute() {
    const st = shell({ owned: ['io.github.qorigame256.asobiba.removeads'], loadMs: 0 });
    const ads = await import(new URL('js/ads.js', app));
    await ads.initAds({ muted: false });
    assert.equal(await ads.showReward(), 'rewarded');
    ads.setAdsMuted(true);
    await tick(5);
    assert.equal(st.calls.filter((c) => c.startsWith('muted')).at(-1), 'muted {"muted":true}', '買った人の2回目の広告にも消音が効く');
    assert.equal(await ads.showReward(), 'rewarded');
  },
  // 券の返金: 選んだ遊びは閉じ、買い直すと同じ遊びが戻る。iPhone に聞けるまで・聞けない間は開けておく
  async refund() {
    const st = shell({ owned: ['io.github.qorigame256.asobiba.pick5'], loadMs: 0 });
    const ads = await import(new URL('js/ads.js', app));
    const u = await import(new URL('js/unlock.js', app));
    const kept = {};
    u._test.setStore({ getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } });
    const now = new Date();
    const closed = u.appIds().filter((id) => !u.todayGames(now).includes(id)).slice(0, 5);
    kept['bg-picks'] = JSON.stringify(closed);
    st.offline = true;
    await ads.initAds({ muted: true });
    assert.ok(closed.every((id) => u.isOpen(id, now)), '聞けないうちは、選んだ遊びを閉じない');
    st.offline = false;
    st.fire('transactionUpdated', {});
    await tick(10);
    assert.ok(closed.every((id) => u.isOpen(id, now)), '券を買ってあれば開いている');
    st.owned.clear();
    st.fire('transactionUpdated', {});
    await tick(10);
    assert.ok(closed.every((id) => !u.isOpen(id, now)), '券を返金したら、選んだ遊びは閉じる');
    assert.ok(closed.every((id) => !u.openList(now).includes(id)), '返金した券の遊びは、部屋へ送る一覧にも入らない');
    assert.deepEqual(u.picks(), []);
    st.owned.add('io.github.qorigame256.asobiba.pick5');
    st.fire('transactionUpdated', {});
    await tick(10);
    assert.deepEqual(u.picks(), closed, '買い直すと、前に選んだ遊びが戻る');
  },
};
const scene = process.argv[1] === fileURLToPath(import.meta.url) ? process.argv[2] : undefined;
if (scene) {
  await scenes[scene]();
  process.exit(0); // unlock.js の0時の予約で終わらないため
}
for (const name of Object.keys(scenes)) {
  const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), name], { encoding: 'utf8', timeout: 60000 });
  assert.equal(r.status, 0, `${name}: ${/AssertionError[^\n]*/.exec(r.stderr)?.[0] ?? r.stderr}`);
}

// 遊び方の締め切りの秒が、コードの AFTER_MS と合っている（かるたの1.5秒は、遅れて届く手を待つ分なので書かない）
const { GAMES } = await import(new URL('js/games/index.js', app));
let seen = 0;
for (const f of fs.readdirSync(new URL('js/games/', app))) {
  const m = /^const AFTER_MS = (\d+)/m.exec(fs.readFileSync(new URL(`js/games/${f}`, app), 'utf8'));
  const id = f.replace(/\.js$/, '');
  if (!m || id === 'karuta') continue;
  seen++;
  assert.ok(GAMES[id].howto.some((t) => new RegExp(`から?${m[1] / 1000}秒|たら${m[1] / 1000}秒`).test(t) && /締め切/.test(t)), `${GAMES[id].name}: 遊び方に「だれかが…したら${m[1] / 1000}秒で締め切り」がある`);
}
assert.ok(seen >= 20, '締め切りのあるゲームを見つけられている');
assert.ok(GAMES.darts.howto.some((t) => t.includes('10ラウンドで決まらなければ')), 'ダーツ: 301の打ち切りが書いてある');
assert.ok(!GAMES.kioku.howto.some((t) => t.includes('3回まで間違え')), '記憶リレー: 3回目で脱落することが読める');

// 規約: 端末に残す情報の鍵が、どれも下の表にある（足したら規約にも書いて、ここに言葉を足す）
{
  const WORDS = {
    'bg-name': '名前・マーク', 'bg-mark': '名前・マーク', 'bg-beginner': '初心者マーク', 'bg-mute': '音を消したかどうか', 'bg-vol-se': '音の大きさ', 'bg-vol-voice': '音の大きさ',
    'bg-mj-nocall': '鳴きなし', 'bg-favs': 'お気に入り', 'bg-rules': '前に選んだ詳細設定', 'hockey-prefs': 'エアホッケーの設定', 'bg-skin': '選んだ色', 'bg-dark': 'ダークモード', 'bg-skin-dark': 'ダークモード',
    'bg-cat-fold': '畳んだゲームの仲間', 'bg-view': '見やすさの設定', 'bg-df-order': '大富豪の手札の並べ方', 'bg-hold-see': '役やお題の札を隠しておく設定', 'bg-open-day': '最後にホームを開いた日',
    'bg-records': '遊んだ日ごとの対局の数', 'bg-len': '最近の対局の長さ', 'bg-rank-seen': '前に見た自己ベスト', 'bg-new': 'ホームのボタンに点', 'bg-last-room': 'いま入っている部屋の様子', 'bg-last-room-at': '最後に部屋にいた時刻',
    'bg-dev': '前の席を引き継ぐための、無作為の番号', 'bg-kicked-': '退出させられたかどうか', 'bg-owner': '持ち主の端末', 'bg-open-ad': '広告を見て開けた遊び', 'bg-picks': '券」で選んだ遊び',
    'bg-last-tally': '友だちと遊んだ部屋の成績', 'bg-upd': '「新しくなりました」を押したときの画面の版',
    'bg-haptics': '振動', 'bg-achv': 'メダル（実績）のための数', 'bg-gc': 'ログインできたかどうか', 'bg2-room-': 'いま入っている部屋の様子',
  };
  // 鍵の決まり文字（◯_KEY = 'bg-…'・頭に付ける文字）と、getItem・setItem・removeItem に直に書いた文字（こちらは頭の形を問わない）。`bg-x-${id}` は ${ の前まで
  const storeKeys = (t) => [
    ...[...t.matchAll(/(?:\b(?:\w*_)?KEY\s*=\s*|=>\s*)['"`]((?:bg2?|hockey)-[a-z0-9-]+)/g)].map((m) => m[1]),
    ...[...t.matchAll(/\b(?:get|set|remove)Item\(\s*(?:'([^']*)'|"([^"]*)"|`([^`$]*))/g)].map((m) => m[1] ?? m[2] ?? m[3]),
    ...[...t.matchAll(/VOL_KEYS\s*=\s*\{([^}]*)\}/g)].flatMap((m) => [...m[1].matchAll(/['"`]([^'"`]+)['"`]/g)].map((x) => x[1])),
  ];
  const html = fs.readFileSync(new URL('privacy.html', app), 'utf8');
  const part = html.slice(html.indexOf('<h3>2. 端末の中だけに残す情報</h3>'), html.indexOf('<h3>3. お問い合わせ'));
  const keys = new Set();
  for (const f of fs.readdirSync(new URL('js/', app), { recursive: true })) {
    if (!/\.js$/.test(f)) continue;
    const t = fs.readFileSync(new URL(`js/${String(f).replaceAll('\\', '/')}`, app), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    for (const k of storeKeys(t)) keys.add(k);
    // 名前の付いた鍵は ◯KEY（◯_KEYS）か、下の4つの引数・関数に入れる。ほかの名前だと、上の拾い方に当たらないまま規約への書き漏れに気づけない
    for (const m of t.matchAll(/\bsetItem\(\s*([A-Za-z_$][\w$]*)/g)) assert.ok(/KEYS?$|^(roomKey|kickedKey|key|k)$/.test(m[1]), `規約: ${f} の setItem(${m[1]}) の鍵は、名前が KEY で終わる定数に入れる`);
  }
  assert.deepEqual(['setItem(\'bg-top10\', 1)', 'setItem(\'keiba-last\', 1)', 'setItem("bg-topten", 1)', 'setItem(`bg-best-${id}`, 1)', 'const LAST_KEY = "bg-a1"'].flatMap(storeKeys), ['bg-top10', 'keiba-last', 'bg-topten', 'bg-best-', 'bg-a1'], '規約: どの書き方で足した鍵も拾う');
  for (const k of keys) assert.ok(WORDS[k], `規約: 端末に残す鍵 ${k} が、プライバシーポリシーの第2条の2と突き合わせてある`);
  for (const k of Object.keys(WORDS)) assert.ok(keys.has(k), `規約: 鍵 ${k} をコードから拾えている`);
  for (const [k, w] of Object.entries(WORDS)) assert.ok(part.includes(w), `規約: 第2条の2に「${w}」（${k}）がある`);
  assert.ok(!html.includes('ホームの「🏅 実績」'), '規約: 実績の場所が今の画面と合う');
  assert.ok(!html.includes('そのタブやアプリを閉じるまで）残ります'), '規約: 部屋を出ずに閉じると残ることが書いてある');
}

// check-private.mjs の見分け（見本の文字はその場で組み立てる。このファイルに書くと、その検査に当たるため）
{
  const { scan, addedLines, appName, decode } = await import('../check-private.mjs');
  const U = 'Users';
  const kinds = (t, f) => scan(t, 'tarou', f).map((x) => `${x.line}:${x.kind}`);
  assert.deepEqual(kinds(`a\nC:/${U}/hanako/Desktop`), ['2:path'], '混入の検査: / 区切りのパス');
  assert.deepEqual(kinds(`C:\\${U}\\hanako`), ['1:path'], '混入の検査: \\ 区切りのパス');
  assert.deepEqual(kinds(`"C:\\\\${U}\\\\hanako"`), ['1:path'], '混入の検査: JSON の中のパス');
  assert.deepEqual(kinds(`cd /c/${U}/hanako`), ['1:path'], '混入の検査: Git Bash のパス');
  assert.deepEqual(kinds(`/${U}/hanako/asobiba`), ['1:path'], '混入の検査: Mac のパス');
  assert.deepEqual(kinds('ログに Tarou-PC'), ['1:name'], '混入の検査: ユーザー名');
  assert.deepEqual(kinds('tarouzakura と kintarou'), [], '混入の検査: 別の言葉の中の並びには当てない');
  assert.deepEqual(kinds(`C:/${U}/<名前>/ と /${U}/… と %USERPROFILE%`), [], '混入の検査: 書き方の見本には当てない');
  assert.deepEqual(kinds(`C:\\${U}\\Fluffy\\a.png`, 'app/img/mj/Man1.svg'), [], '混入の検査: 牌の絵の作者のパスは数えない');
  assert.deepEqual(kinds(`C:\\${U}\\Fluffy\\a.png`, 'docs/a.md'), ['1:path'], '混入の検査: 牌の絵のほかでは数える');
  // PowerShell の > が書く形（UTF-16）・URL の形・逃がし文字のすぐ後ろ
  assert.deepEqual(kinds(decode(Buffer.from(`\ufeff1行目\nC:\\${U}\\hanako と tarou`, 'utf16le'))), ['2:path'], '混入の検査: UTF-16 のファイル');
  assert.deepEqual(kinds(Buffer.from('a tarou b', 'utf16le').toString('utf8')), ['1:name'], '混入の検査: 印の無い UTF-16');
  assert.deepEqual(kinds(`file:///C%3A%5C${U}%5Chanako\nC:%2F${U}%2Fhanako`), ['1:path', '2:path'], '混入の検査: URL の形のパス');
  assert.deepEqual(kinds('"a\\ntarou"'), ['1:name'], '混入の検査: 逃がし文字のすぐ後ろのユーザー名');
  assert.deepEqual(scan('document.root.className と :root', 'root'), [], '混入の検査: クラウドの決まった利用者名は、名前では探さない');
  assert.deepEqual(scan(`/${U}/hanako`, 'root').map((x) => x.kind), ['path'], '混入の検査: 決まった利用者名でもパスは見る');
  // 書かない名前（見本の名前は作り物）
  const secret = appName(['C:', U, 'x', 'Desktop', 'ひみつ工房', 'a', 'b.json'].join('/'));
  assert.equal(secret, 'ひみつ工房', '混入の検査: 書かない名前を場所の書き方から取り出す');
  assert.deepEqual(scan(`あ\nこれはひみつ工房の写し\n${encodeURIComponent('ひみつ工房')}`, 'tarou', '', secret).map((x) => `${x.line}:${x.kind}`), ['2:app', '3:app'], '混入の検査: 書かない名前');
  assert.deepEqual(scan(decode(Buffer.from('\ufeffひみつ工房', 'utf16le')), 'tarou', '', secret).map((x) => x.kind), ['app'], '混入の検査: UTF-16 のファイルの日本語');
  assert.equal(appName(undefined), '', '混入の検査: 場所の設定が無ければ名前を見ない');
  assert.deepEqual(addedLines('diff --git a/x b/x\n--- a/x\n+++ b/x y\n@@ -1 +1,2 @@\n-old\n+new\n+++ 中身'), [{ file: 'x y', text: 'new' }, { file: 'x y', text: '++ 中身' }], '混入の検査: 差分の足した行とファイルの名前を見分ける');
}
console.log('tenken1223-app OK');
