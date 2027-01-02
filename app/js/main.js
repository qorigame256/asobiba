// 画面の切り替え・部屋の管理・対局の同期。
//
// 同期の考え方: 盤面そのものは送らず「これまでの手の一覧」を送る。受け取った側は最初の局面から
// 手を順に当て直して盤面を作る。手の一覧は短いので毎回まるごと送り、取りこぼしがあっても次の送信で追いつく。
// 部屋を作った人（ホスト）が正。食い違ったらホストの状態に合わせる。
//
// 部屋: members = いま部屋にいる人の id（先頭がホスト）。人数の上限は MAX_MEMBERS。names = id → 表示名。
// 対局の参加者（ゲームの中のプレイヤー番号 → 人の id）:
//   盤のゲーム: 待合室でホストが先手と後手を選ぶ（pick。人か 'cpu'）。もう一回では先手と後手を入れ替える。
//     席は2つ。詳細設定で人数が決まるゲーム（app/js/games/ を seatCount で検索する）は人数ぶん選び、もう一回では打つ順番を1つずつ回す。
//     ほかの人は観戦。手には p を付けない（どちらの番かは局面で決まる）。
//   カードゲーム（multi）: 対局を始めるときにホストが order を決める。
//   オンラインでは、どちらも order が null の間は待合室。
//     'cpu1' のような id は CPU。シャッフルは seed（対局ごとにホストが決める数）から作るので全員同じ山になる。
// CPU の手はホストの端末が考えて、ふつうの手と同じように手の一覧へ足す。部屋を出た人の席も CPU が代わる。
// 時間で進むゲーム（referee を持つもの）は、ホストの端末が時間を計って「次の問題へ」「締め切り」などの手（p = -1）を足す。
// (gameId, round) が同じなら order と seed も同じ。order や seed を変えるときは必ず round を進める。
// rules = ゲームごとの詳細設定（待合室でホストだけが変えられる）。prev = 前の対局の順位（大富豪のカード交換など）。
//   carry = 次の対局へ持ち越す前の結果（人の id → 順位）。ホストが対局を始めるときに prev へ並べ替える。
// 部屋を作る・同じ画面で遊ぶのは持ち主の端末だけ（owner.js）。ほかの人は招待された部屋に入るだけ。App Store 版はだれでも作れる（canHost）。
// banned = ホストが退出させた人の id。あいさつが来ても入れず、もう一度「退出」を送る。
// streak = 連勝（2026-10-06 本人の決定）。{ key: ゲームと顔ぶれ, counted: 数え終えた対局, wins: 人の id → 連勝の数 }。ホストだけが数えて全員へ送る。
// tally = 部屋の成績表（2026-10-06 本人の決定）。{ games: 決着した対局の数, wins: 人の id → 勝った回数,
//   （preds: 勝敗予想が当たった回数 は 2026-11-16 に勝敗予想と一緒にやめた。古い成績表に残っていても使わない）
//   played: 人の id → 対局した回数（勝率のため。24回目に足した。無いこともある）,
//   pts: 人の id → 順位で点の合計（28回目に足した。無いこともある。ホストが「順位で点」を選んだときだけ表に出す。下の「成績表を順位で点」）,
//   best: 記録の鍵（records.js の recordKey）→ [{ id, n: そのときの表示名, v: 数字 }] 上位3人（部屋の最高記録。2026-10-22 に足した。無いこともある） }。
//   ゲームをまたいで数える。ホストが数えて全員へ送る。
// beg = 初心者マークを付けている人の id の一覧（各自が自分の端末で付け外しし、ホストが集めて全員へ送る）。
// undo = この対局で「待った」をした回数（盤のゲームのオンライン）。待ったをすると手の一覧が短くなり、ふつうの同期（長い方が正）では
//   戻せないので、ホストだけが手を削って undo を1つ進め、受け手は undo が大きい一覧をそのまま受け入れる。対局が替わると 0 に戻る。
// stay = 勝ち残り（2026-10-06 本人の決定。盤のゲームのオンライン）。オンなら、もう一回で負けた人が観戦の人と交代する。line = 交代を待つ人の順番。
//   どちらもホストが決めて全員へ送る（ほかの人の画面にも「次に入る人」を出すため）。

import { setCalm, isCalm } from './calm.js'; // 動き: ひかえめ。いちばん先に読む（ゲームのファイルが読み込みのときに動きの設定を問い合わせても効くように。calm.js の先頭）
import { GAMES, GAME_ORDER, winnersOf, seatPoints, CATEGORIES, categoryOf } from './games/index.js';
import { SEAT_COLORS, clocksOut, lendClocks, fitBack, fitLate, reading } from './games/party.js';
import { connectRoom } from './net.js';
import { esc, introClock, lineHold, finishLine, col, setSeatColors, phraseHtml, setAsker, upAgain } from './games/util.js';
import { isOwner, unlockOwner, forgetOwner } from './owner.js';
import { IS_APP, WEB_URL } from './platform.js';
import { isBad, mask, BAD_TEXT_NOTE } from './filter.js';
import { play, endSound, isMuted, setMuted, isVoice, speak, GREET, getVolume, setVolume } from './sound.js';
import { initAds, setAdsMuted, setBanner, countFinished, beforeLeaveResult, SHOW_WAIT_MS, canBuyNoAds, hasNoAds, onNoAdsChange, noAdsPrice, buyNoAds, restoreNoAds, onOwnedChange, owns, priceOf, buy, restore, canReward, showReward, ALL_GAMES_ID, PICK5_ID, SET_ID } from './ads.js';
import { gated, isOpen, openList, todayGames, adOpened, adLeft, addAdOpen, picks, pickLeft, addPick, nextDayOf, dayIndexOf, onOpenChange, changed as openChanged, AD_OPEN, AD_MAX, PICK_MAX, WEEKDAYS, weekday } from './unlock.js';
import { initNative, haptic, canHaptic, hapticsOn, setHapticsOn, canAchieve, openAchievements, medals, seedMedals, notePlayed, noteResult, noteRoomSize, canShare, shareScreen, canRank, loadBoard } from './native.js';
import { nearTable, nearPick } from './near.js';
import { roboSvg } from './robo.js';
import { readRecords, noteGame, recordKey, rulesText, allBoards, initRecords, onRecords, recentGames as playedLately } from './records.js';
import { SKINS, shownSkins, needText, usable, currentSkin, setSkin, checkSkin, newlyUnlocked, productOf, DARK_MODES, darkMode, setDarkMode, darkSkins, currentDarkSkin, setDarkSkin, onSkinChange } from './skin.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 見間違えやすい I O 0 1 を除く
const CODE_LEN = 5;
const HEARTBEAT_MS = 5000;
const LOST_MS = 40000; // 合図がこれより長く途切れたら抜けたと見る（2026-10-30 に20秒から延ばした。スマホで少し裏に回っただけで「応答なし」にならないように。ホストの端末は同じ長さだけ合図が無い人の番を CPU に打たせる＝下の gone）。よそ見で代わるゲームは下の LOOK_CPU_MS
const MAX_MEMBERS = 10; // 部屋に入れる人数の上限（観戦を含む）
const CPU_DELAY_MS = 600; // CPU が手を打つまでの間（速すぎると何が起きたか追えない）
const NAME_KEY = 'bg-name';
const SPECTATOR = -1;
// これより長く待ったあとで自分の番が来たら、「番が来た」音・振動・名前の読み上げと「あなたのターン」の帯で知らせる（すぐ返ってきた番では知らせない）。
// 2026-11-06 本人の指示で帯を3秒にし、続けて音・振動・読み上げも5秒から3秒にそろえた（本人の指示）
const TURN_PING_MS = 3000;

const el = (id) => document.getElementById(id);

let S = null; // いま遊んでいる部屋・対局の状態。ホーム画面では null

function randomString(n, chars) {
  const a = crypto.getRandomValues(new Uint32Array(n));
  return Array.from(a, (x) => chars[x % chars.length]).join('');
}
// 人の番号など。「cpu」で始まる番号は CPU と見分けがつかない（isCpu）ので引き直す（4万6千回に1回ほど。入った人の名前が「CPUsoo42l33t」になり、その人の席を CPU が打っていた。2027-01-01）
const newId = () => { const id = randomString(12, 'abcdefghijklmnopqrstuvwxyz0123456789'); return id.startsWith('cpu') ? newId() : id; };
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
const sameMove = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isPrefix = (a, b) => a.length <= b.length && a.every((m, i) => sameMove(m, b[i]));
const cleanName = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 10);

function myName() {
  try { const n = cleanName(localStorage.getItem(NAME_KEY)); return isBad(n) ? '' : n; } catch { return ''; } // 前に覚えた名前が一覧に当たるときも使わない
}

// 端末の印（2026-10-26）。人の id は部屋に入るたびに変わるので、抜けた人が入り直すと同じ人が2人並んでいた。
// hello に端末の印を入れ、ホストは同じ印の人が入り直してきたら前の席を引き継がせる（acceptMember）。締め出しも印で見る。
// 同じ端末の別のタブ（試しに2人で入るとき）を1人にまとめないよう、引き継ぐのは名前も同じか、前の人の合図が途切れているときだけ。
const DEV_KEY = 'bg-dev';
function myDev() {
  try {
    let d = localStorage.getItem(DEV_KEY);
    if (!/^[a-z0-9]{12}$/.test(d ?? '')) { d = newId(); localStorage.setItem(DEV_KEY, d); }
    return d;
  } catch { return ''; }
}

/* ---------- 再読み込みしても部屋に戻れるよう、タブごとに覚えておく ---------- */

const SAVED_FIELDS = ['myId', 'isHost', 'gameId', 'round', 'first', 'seed', 'order', 'cpus', 'moves', 'members', 'names', 'rules', 'prev', 'carry', 'pick', 'banned', 'clock', 'undo', 'streak', 'beg', 'tally', 'stay', 'line', 'marks', 'timer', 'history', 'ready', 'votes', 'roomName', 'cpuAuto', 'hidden', 'ptsMode', 'freePick', 'devs', 'bannedDevs', 'again', 'away', 'bench', 'draw', 'colors', 'colorKeep', 'lockPw', 'pw', 'locked', 'teams', 'playersSet', 'swaps', 'refAt', 'lookTook', 'lobbyView', 'viaLink', 'und', 'past', 'pastCode'];
const roomKey = (code) => 'bg2-room-' + code;
function loadRoom(code) {
  try { return JSON.parse(sessionStorage.getItem(roomKey(code))); } catch { return null; }
}
function saveRoom() {
  if (S?.mode !== 'online') return;
  noteSpot();
  const data = Object.fromEntries(SAVED_FIELDS.map((k) => [k, S[k]]));
  if (data.again?.ads) data.again = { ...data.again, ads: undefined }; // 広告を見ている人（onAd）は覚えない。待つ上限の予約は読み込み直すと消えるので、残すと20秒が止まったままになる
  if (S.order && GAMES[S.gameId]?.multi) data.clocks = { at: Date.now(), t: clocksOut() }; // 残り時間などの時計（読み込み直しても続きから数える。party.js の lendClocks）
  try { sessionStorage.setItem(roomKey(S.code), JSON.stringify(data)); } catch { /* 保存できなくても遊べる */ }
  saveLastRoom(data);
}
window.addEventListener('pagehide', () => { noteSeen(); if (!notInYet()) saveRoom(); }); // 最後の手のあとに始まった時計も覚える
// 部屋を作った人は、離れていたのが HOST_CLOCK_MS までのときだけ続きから数える（長く離れて戻ったとき、いまの問題がいきなり時間切れにならないように。開いたままのゲストの時計は動かないので、0のまま締め切りを待つ。作った人の時計に合うのは、新しく見に来た人だけ）
const HOST_CLOCK_MS = 60000;
function lendSaved(saved) {
  const c = saved?.clocks, ago = Date.now() - c?.at;
  if (ago >= 0 && (!saved.isHost || ago <= HOST_CLOCK_MS)) lendClocks(c.t, ago);
  else if (saved) saved.refAt = null; // 時計を最初から数えるときは、締め切りも最初から（scheduleReferee）
}
function forgetRoom(code) {
  try { sessionStorage.removeItem(roomKey(code)); } catch { /* 無視 */ }
  forgetLastRoom(code, S?.myId);
}

/* ---------- さっきの部屋へ戻る（2026-11-13 便利機能の1回目。本人の選択。room.md） ---------- */
// 閉じてしまった部屋へ、ホームの「↩ さっきの部屋へ」で戻れる。出すのは、その部屋にまだ誰か（ホストかほかの人）がいる間だけ（本人の決定）。自分で部屋を出たら出さない。
// 仕組み（Claude の判断）: 部屋にいる間、タブごとの保存（sessionStorage）と同じ中身を端末の保存（localStorage の LAST_KEY）にも写し、
// 部屋にいるタブは HEARTBEAT_MS ごとに LAST_AT_KEY（どの部屋に・いつ・どのタブが）を書く。ホームを開いたとき、それが途切れていれば（そのタブはもう無い）
// 中継サーバーで部屋に type: 'probe' を送り、部屋の人のだれかが 'here' を返したらボタンを出す。返事が無いまま約4分たてば部屋は閉じたと見て覚えを消す。
// ボタンを押すと覚えた中身をタブごとの保存へ戻し、再読み込みと同じ形で部屋へ入る（同じ id なので、ホストも席も前のまま）。
// 前のタブが iPhone で裏に止まっていただけで、あとで動き出したときは、LAST_AT_KEY のタブが替わっているのを見て、そのタブは黙って部屋を出る（同じ id が2つ並ばないように）。
const LAST_KEY = 'bg-last-room';
const LAST_AT_KEY = 'bg-last-room-at';
const TAB_ID = newId();
const LAST_PROBE_MS = 6000; // 部屋の人の返事を待つ長さ
const LAST_SILENT_MAX = 12; // 続けてこの回数（約4分）返事が無ければ、部屋に誰もいないと見て覚えを消す
const LAST_RECHECK_MS = 15000; // ボタンを出している間、部屋にまだだれかいるかを確かめ直す間（2026-11-13 Codex の点検の指摘。空になった部屋のボタンが残っていた）
const readJson = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
// この画面がいま持っている部屋を、別のタブが「さっきの部屋へ」で持っていった（そのタブがいま動いている）
const takenByOther = (at) => !!S && at?.code === S.code && at.id === S.myId && !!at.tab && at.tab !== TAB_ID && Date.now() - at.at < HEARTBEAT_MS * 3;
// この画面（再読み込みすると替わる）が LAST_AT_KEY を書いたことのある部屋。一度書いたあとで別のタブに替わっていたら、もう書かない
// （2026-11-13 Codex の点検の指摘。裏で止まっていた前のタブが動き出して保存すると、戻った新しいタブのほうが部屋を出されていた）。
// 初めて書くとき（部屋に入った・再読み込みした）は、前のタブの印が新しくても書いて持ち主になる
let ownLast = null;
function saveLastRoom(data) {
  if (notInYet()) return; // まだ入れてもらっていない部屋の空の中身で、前の部屋の覚えを消さない（2026-12-23 の点検）
  if (ownLast === S.code && takenByOther(readJson(LAST_AT_KEY))) return;
  try {
    localStorage.setItem(LAST_KEY, JSON.stringify({ code: S.code, data }));
    localStorage.setItem(LAST_AT_KEY, JSON.stringify({ code: S.code, id: S.myId, at: Date.now(), tab: TAB_ID }));
    ownLast = S.code;
  } catch { /* 覚えられなくても遊べる */ }
}
// id を渡したら、その人として覚えた分だけ消す（入れてもらう前にやめた画面・席を譲った前の画面が、同じ部屋のほかの覚えを消さないように）
function forgetLastRoom(code, id = null) {
  try { const last = readJson(LAST_KEY); if (last?.code === code && (!id || last.data?.myId === id)) { localStorage.removeItem(LAST_KEY); localStorage.removeItem(LAST_AT_KEY); } } catch { /* 無視 */ }
}
setInterval(() => {
  if (S?.mode !== 'online') return;
  if (takenByOther(readJson(LAST_AT_KEY))) { yieldRoom(); return; }
  if (notInYet()) { resumeHost(); return; }
  try { localStorage.setItem(LAST_AT_KEY, JSON.stringify({ code: S.code, id: S.myId, at: Date.now(), tab: TAB_ID })); ownLast = S.code; } catch { /* 無視 */ }
}, HEARTBEAT_MS);
// その部屋にいるタブがまだ動いている（か、閉じたばかり）
const lastFresh = (at, code) => at?.code === code && Date.now() - at.at < HEARTBEAT_MS * 3;
// 部屋を作った人が、タブを閉じたあと招待リンクや部屋コードで入り直したとき（2026-12-23 の点検。新しいゲストになり、答えるはずの自分を待ち続けた）:
// 「さっきの部屋へ」と同じく、覚えた中身で作った人のまま戻る。閉じてすぐは印が新しいので、返事を待っている間に印が切れてから戻る（resumeHost）。
// ゲストは、入り直せばホストが前の席を引き継がせる（replaceMember）ので、ここでは戻さない
function savedRoom(code) {
  const saved = loadRoom(code);
  if (saved && (saved.isHost || saved.gameId)) return saved;
  const last = readJson(LAST_KEY);
  return last?.code === code && last.data?.isHost && last.data.myId && !lastFresh(readJson(LAST_AT_KEY), code) ? last.data : saved;
}
// ゲストが同じ部屋へ新しい id で入り直しても、前にいたときの「隠した人」を続ける
function hiddenBefore(code) {
  const last = readJson(LAST_KEY);
  return last?.code === code && Array.isArray(last.data?.hidden) ? last.data.hidden : undefined;
}
function resumeHost() {
  if (S.full || S.lockWait) return; // 部屋を作った人がほかで答えている
  const saved = savedRoom(S.code);
  if (!saved?.isHost) return;
  const net = S.net;
  setTimeout(() => net?.close(), 0);
  enterRoom(S.code, saved);
}
// 別のタブが「さっきの部屋へ」でこの部屋に戻った: この画面は bye を送らずに部屋を出る（送ると、戻った人まで部屋から外れるため）
function yieldRoom() {
  stopLive();
  closeInvite();
  dropBack();
  const net = S.net;
  try { sessionStorage.removeItem(roomKey(S.code)); } catch { /* 無視 */ }
  setTimeout(() => net?.close(), 0);
  S = null;
  nameOpen = false; // 部屋の名前の欄は、次の部屋では閉じたまま始める（2026-12-08 の Codex の点検）
  closeProfile(); // 名前を押すと出る小さな札も閉じる（退出させられたときは renderHome を通らず、札が残って「隠す」で止まった。同じ点検）
  tabNote = ''; // 前の部屋の「● 始まりました」などをタブの名前に残さない（すぐあとの setTurnTitle(false) が書き直す。同じ点検）
  syncDrawPop(); // 遊びの抽選の小窓が出ていれば消す
  setTurnTitle(false);
  setUrlRoom(null);
  showScreen('home');
  toast('別の画面でこの部屋に戻ったので、この画面は部屋を出ました');
}
// lastProbe = いまの問い合わせ（または次に確かめ直す予約）。close で止める。画面を切り替えるたびに checkLastRoom が止めて始め直す
let lastProbe = null;
function checkLastRoom() {
  const box = el('last-room');
  if (!box) return;
  lastProbe?.close();
  lastProbe = null;
  const hide = () => { box.hidden = true; box.innerHTML = ''; };
  hide();
  if (S) return;
  const last = readJson(LAST_KEY);
  if (!last?.code || !last.data?.myId || wasKicked(last.code)) return;
  const at = readJson(LAST_AT_KEY);
  if (lastFresh(at, last.code)) {
    // 部屋にいるタブがまだ動いている（か、閉じたばかり）。印が古くなったら確かめ直す（2026-11-13 Codex の点検の指摘。閉じてすぐホームを開くと、待ってもボタンが出なかった）
    const t = setTimeout(checkLastRoom, HEARTBEAT_MS * 3 - (Date.now() - at.at) + 500);
    lastProbe = { close: () => clearTimeout(t) };
    return;
  }
  // つないだままにして、返事が来たらボタンを出し、LAST_RECHECK_MS ごとに問い合わせ直す（ボタンを出したまま部屋が空になったら消す）
  const probeId = newId();
  let net = null;
  let ready = false;
  let timer = null;
  let got = false;
  let silent = 0; // 続けて返事が無かった回数
  let drops = 0; // つながりが切れた回数（問い合わせを送ってから返事を待つ間に切れたかを見る）
  const done = () => { clearTimeout(timer); try { net?.close(); } catch { /* 無視 */ } if (lastProbe === handle) lastProbe = null; };
  const handle = { close: done };
  const probe = () => {
    got = false;
    const sentReady = ready;
    const sentDrops = drops;
    net.send({ type: 'probe', me: last.data.myId }); // me = 部屋での自分の id（返事の人数から自分を除いてもらう。roomPeek）
    timer = setTimeout(() => {
      if (lastProbe !== handle) return;
      // つなぎ直している間に送った問い合わせ・返事を待つ間に一度でも切れた問い合わせでは決めない（返事を取りこぼしただけかもしれない。
      // 2026-11-14 Codex の点検の指摘。送った直後に切れて6秒以内に戻ると、人がいる部屋のボタンと覚えを消していた）
      if (!ready || !sentReady || drops !== sentDrops) { probe(); return; }
      hide();
      // 相手の画面が裏で止まっているだけのことがあるので、1回では決めない（すぐ消すと、部屋を作った人が作った人として戻れなくなった。2026-12-25）
      // 知らせが片方の向きだけ届いていないこともあるので、つなぎ方も作り直してから聞く（renewCheck と同じわけ。2026-12-28）
      if (++silent < LAST_SILENT_MAX) { timer = setTimeout(probe, LAST_RECHECK_MS); open(); return; }
      done(); forgetLastRoom(last.code); // つながったのに返事が無いまま = 部屋に誰もいない
    }, LAST_PROBE_MS);
  };
  let turn = 0;
  function open() {
    const mine = ++turn, old = net;
    ready = false;
    net = connectRoom(last.code, probeId, (msg) => {
      if (mine !== turn) return;
      if (msg.type !== 'here' || msg.to !== probeId || lastProbe !== handle || got) return;
      got = true;
      silent = 0;
      clearTimeout(timer);
      if (S) { done(); return; }
      if (box.hidden) showLastRoom(box, last);
      lastRoomLive(box, msg);
      timer = setTimeout(probe, LAST_RECHECK_MS);
    }, (status, more) => {
      if (lastProbe !== handle || mine !== turn) return;
      if (more && !got) net.send({ type: 'probe', me: last.data.myId }); // 返事がまだなら、あとからつながった方でも聞く
      const first = status === 'ready' && !ready && !timer;
      if (ready && status !== 'ready') drops++;
      ready = status === 'ready';
      if (first) probe();
    });
    old?.close();
  }
  try { open(); } catch { return; }
  lastProbe = handle;
}
function showLastRoom(box, last) {
  const g = last.data.und ? null : GAMES[last.data.gameId]; // 遊びを決めずに開いた部屋（gameNow）
  const label = [last.data.roomName ? '🏷 ' + last.data.roomName : g?.name, `部屋コード ${last.code}`].filter(Boolean).join('・');
  const b = makeButton('', () => {
    try {
      sessionStorage.setItem(roomKey(last.code), JSON.stringify(last.data));
      localStorage.setItem(LAST_AT_KEY, JSON.stringify({ code: last.code, id: last.data.myId, at: Date.now(), tab: TAB_ID }));
    } catch { toast('この端末では前の部屋を思い出せませんでした'); return; }
    lastProbe?.close();
    joinRoom(last.code);
  });
  b.innerHTML = `↩ さっきの部屋へ<small>${esc(label)}</small>`;
  box.append(b);
  box.hidden = false;
}
// 「↩ さっきの部屋へ」にその部屋のいまの様子（2026-12-04 本人の選択。room.md「UI・UX の23回目」）: 問い合わせの返事（roomPeek）の g・n・p で、
// 「待合室（3人）」か「四目並べを対局中（3人）」を1行添える。問い合わせ直すたびに書き直す。
// Claude の判断: 人数は部屋の members から自分を除いた数（タブを閉じただけでは members から外れないので、probe に付けた me を部屋の人が除いて数える。2027-01-01）。外から来た値なので形の合うものだけ使う
function lastRoomLive(box, msg) {
  const b = box.querySelector('.btn');
  if (!b) return;
  const n = Number.isInteger(msg.n) && msg.n > 0 && msg.n <= MAX_MEMBERS ? `（${msg.n}人）` : '';
  const g = typeof msg.g === 'string' && Object.hasOwn(GAMES, msg.g) ? GAMES[msg.g] : null;
  const text = msg.p && g ? `${g.icon} ${g.name}を対局中${n}` : `待合室${n}`;
  let line = b.querySelector('.last-live');
  if (line?.dataset.text === text) return;
  if (!line) { line = document.createElement('span'); b.append(line); }
  line.className = 'last-live' + (msg.p ? ' busy' : '');
  line.dataset.text = text;
  line.textContent = text;
}
// 退出させられた部屋は、この端末（別のタブも）から入り直せないよう覚えておく
const kickedKey = (code) => 'bg-kicked-' + code;
function wasKicked(code) {
  try { return localStorage.getItem(kickedKey(code)) === '1'; } catch { return false; }
}
function setUrlRoom(code) {
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code); else url.searchParams.delete('room');
  url.searchParams.delete('app'); // アプリの部屋の印（inviteUrl の上）は、ウェブ版で知らせを出したら要らない
  url.searchParams.delete('openExternalBrowser'); // LINE への目印（inviteUrl）も、開いたあとは要らない
  history.replaceState(history.state, '', url); // うっかり閉じない確認の目印（bgGuard）は残す
}

/* ---------- 参加者と局面 ---------- */

const isCpu = (id) => typeof id === 'string' && id.startsWith('cpu');

// CPU の名前（2026-10-06 本人の決定）: 「CPU1」でなく、対局ごとに変わる名前と 🤖。対局の種（seed）と CPU の番号から決めるので、全員の端末で同じ名前になる。
// 種がまだ無い待合室では「CPU1」のまま。同じ対局の CPU どうしで名前がかぶらないよう、名前の数（16）と互いに素な間（5）ずつずらす。
const CPU_NAMES = ['ロボたろう', 'ピコ', 'ガジェ丸', 'ネジ子', 'ポンコツ号', 'ビット', 'メカ吉', 'ボルト', 'ちびロボ', 'カラクリ', 'デンデン', 'ギア助', 'プログラ', 'キカイ姫', 'ドット', 'テツ丸'];
function cpuName(id) {
  const base = cpuBaseName(id);
  return base ? '🤖' + base : 'CPU' + id.slice(3);
}
// 🤖 を付けない名前（CPU 図鑑の鍵）。種がまだ無ければ null
function cpuBaseName(id) {
  const n = Number(id.slice(3)) || 1;
  if (!S?.seed) return null;
  return CPU_NAMES[((S.seed % CPU_NAMES.length) + (n - 1) * 5) % CPU_NAMES.length];
}

// CPU の顔（2026-12-17。room.md「UI・UX の34回目」の1。顔の絵は robo.js）: 名前は文字のまま各ゲームへ渡しているので、画面に出た文字の「🤖」＋CPU の名前を見つけて、🤖 を顔に置き換える。
// Claude の判断: ゲームのファイルを触らずに全部の画面（対局・結果・成績表・知らせ）にそろえるため、body の見張りで行う。🤖 だけ（待合室の席の丸）と「CPU1」は置き換えない。
// 選ぶ欄・入力欄・SVG の中の字は置き換えない（絵を入れられないため）。
const CPU_FACE_RE = new RegExp('🤖(' + [...CPU_NAMES].sort((a, b) => b.length - a.length).join('|') + ')', 'g');
const NO_FACE = new Set(['OPTION', 'TEXTAREA', 'SCRIPT', 'STYLE', 'TITLE', 'INPUT', 'SELECT']);
function faceText(t) {
  const s = t.data;
  if (!s.includes('🤖')) return;
  const p = t.parentNode;
  if (!p || p.nodeType !== 1 || NO_FACE.has(p.nodeName) || p.closest('svg, select')) return;
  CPU_FACE_RE.lastIndex = 0;
  if (!CPU_FACE_RE.test(s)) return;
  CPU_FACE_RE.lastIndex = 0;
  const frag = document.createDocumentFragment();
  let last = 0;
  // 顔と名前は1つの部品に包んで、行の折り返しで分かれないようにする（2026-12-29）。並べる入れ物（flex・grid）の直下では包まない（名前と続きの字の間に、並びのすき間が空くため）。
  // span でなく cpu-n にするのは、ゲームの「.◯◯ span」の見た目がかからないように
  const wrap = !/flex|grid/.test(getComputedStyle(p).display ?? '');
  for (let m; (m = CPU_FACE_RE.exec(s));) {
    if (m.index > last) frag.append(s.slice(last, m.index));
    const f = document.createElement('span');
    f.className = 'robo';
    f.innerHTML = roboSvg(CPU_NAMES.indexOf(m[1]));
    if (wrap) { const n = document.createElement('cpu-n'); n.append(f, m[1]); frag.append(n); } else frag.append(f, m[1]);
    last = m.index + m[0].length;
  }
  if (last < s.length) frag.append(s.slice(last));
  p.replaceChild(frag, t);
}
function faceCpus(n) {
  if (n.nodeType === 3) { faceText(n); return; }
  if (n.nodeType !== 1 || NO_FACE.has(n.nodeName) || !n.textContent.includes('🤖')) return;
  const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
  const list = [];
  while (w.nextNode()) if (w.currentNode.data.includes('🤖')) list.push(w.currentNode);
  for (const t of list) faceText(t);
}
if (typeof document !== 'undefined') {
  new MutationObserver((recs) => {
    for (const r of recs) {
      if (r.type === 'characterData') faceText(r.target);
      else for (const n of r.addedNodes) faceCpus(n);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}

function nameOf(id) {
  return S.hidden?.includes(id) ? HIDDEN_NAME : realName(id); // 「この人を隠す」を押した人
}
// 隠した人も元の名前のまま。ほかの人へ送る名前（履歴・最高記録）はこちら（nameOf を送ると、だれを隠したかが全員に知れた。2026-12-23 の点検）
function realName(id) {
  if (!id) return '（空席）';
  if (isCpu(id)) return cpuName(id);
  const mark = S.marks?.[id];
  return (MARKS.includes(mark) && mark ? mark + ' ' : '') + (S.names?.[id] ? mask(S.names[id]) : 'ゲスト') + (S.beg?.includes(id) ? ' 🔰' : '');
}

/* ---------- 自分のマーク（2026-10-07 本人の決定）: ホーム画面で名前の前に付ける絵文字を選び、部屋のみんなにも見せる ---------- */
// Claude の判断: 選べるのは下の一覧だけ（外から来た値はこの一覧にあるときだけ使うので、そのまま HTML に入れてよい）。
// CPU の 🤖 と初心者マークの 🔰 は見分けがつかなくなるので入れない。付けたかどうかは localStorage の bg-mark。
// ゲストは hello の mark で知らせ、ホストが S.marks（人の id → マーク）に集めて state で送る（初心者マークと同じ形）。
const MARK_KEY = 'bg-mark';
const MARKS = ['', '🐱', '🐶', '🐰', '🐻', '🐼', '🦊', '🐸', '🐧', '🦁', '🐯', '🐨', '🐙', '🦄', '🐢', '🚀', '⭐', '🌸', '🍙', '⚽'];
function myMark() {
  try { const m = localStorage.getItem(MARK_KEY) ?? ''; return MARKS.includes(m) ? m : ''; } catch { return ''; }
}
// ホストが、だれがどのマークを付けているかを覚える
function setMark(id, mark) {
  const now = Object.fromEntries(Object.entries(S.marks ?? {}).filter(([x]) => x !== id && S.members.includes(x)));
  if (MARKS.includes(mark) && mark) now[id] = mark;
  S.marks = now;
}

/* ---------- 初心者マーク（2026-10-06 本人の決定）: 付けた人の画面では、いま選べる所（置ける所・出せる札）を強く光らせる ---------- */
// 付け外しは各自の端末で（localStorage）。名前に 🔰 を付けて、部屋のみんなにも見せる（ホストが集めて state の beg で送る）。
// 光らせるのは選べる所が限られるゲームだけ（全部のマスが置けるゲームで全部光ると、かえって分かりにくい。style.css の body.beginner）
const BEG_KEY = 'bg-beginner';
const BEG_GAMES = new Set(['reversi', 'mancala', 'hasami', 'omosa', 'shogi', 'colors', 'daifugo', 'speed', 'doubt', 'sevens']);
let beginner = false;
try { beginner = localStorage.getItem(BEG_KEY) === '1'; } catch { /* 覚えられなくても使える */ }

function setBeginner(on) {
  beginner = on;
  try { localStorage.setItem(BEG_KEY, on ? '1' : '0'); } catch { /* 無視 */ }
  document.body.classList.toggle('beginner', on);
  showBeginnerBtn();
  if (S?.mode === 'online') {
    if (S.isHost) { setBeg(S.myId, on); sendState(); } else askState();
  }
  if (S) render();
}

// ホストが、だれが初心者マークを付けているかを覚える
function setBeg(id, on) {
  const now = (S.beg ?? []).filter((x) => x !== id && S.members.includes(x));
  if (on) now.push(id);
  S.beg = now;
  saveRoom();
}

/* ---------- 見やすさ（2026-11-11 本人の選択。room.md「UI・UX の4回目」）: 端末ごとの切り替え（2026-11-13 に4つ目の「小さいマスの拡大鏡」を足した） ---------- */
// big = 字の大きさ「大きい」（html の .big-text。状態の欄・ボタン・名前などを style.css の zoom でひと回り大きくする）、
// twoTap = 2回押して置く（TWO_TAP_GAMES。下の「2回押して置く」）、shapes = 色に形を添える（html の .shapes。3〜4人の盤で人ごとの色に ● ▲ ■ ◆ を重ねる）。
// loupe = 小さいマスの拡大鏡（下の「小さいマスの拡大鏡」。最初は指で触る端末で使い、PC で切る。本人の決定。決めていなければ undefined で、loupeDefault で見る）。
// goal = 結果のあとに次に手に入るものまでの帯（2026-12-04。UI・UX の23回目。本人の指示で設定で切り替え、最初はオフ。下の「次に手に入るもの」）。
// loupe のほかは最初は切る（Claude の判断）。この端末だけ（localStorage。送らない）。ホームの「👓 見やすさ」と対局の画面の下の段の「👓 見やすさ」で開く
// （上の段に置くと、スマホでゲームの名前が1行多く折れたため。2026-11-11 にブラウザで見て移した）。
const VIEW_KEY = 'bg-view';
let viewPref = { big: false, twoTap: false, shapes: false };
try { viewPref = { ...viewPref, ...JSON.parse(localStorage.getItem(VIEW_KEY) || '{}') }; } catch { /* 覚えられなくても使える */ }
function applyView() {
  document.documentElement.classList.toggle('big-text', !!viewPref.big);
  document.documentElement.classList.toggle('shapes', !!viewPref.shapes);
}
function setView(k, v) {
  viewPref = { ...viewPref, [k]: v };
  try { localStorage.setItem(VIEW_KEY, JSON.stringify(viewPref)); } catch { /* 無視 */ }
  if (k === 'calm') setCalm(v); // 動き: ひかえめ（calm.js）
  applyView();
  tapGhost = null;
  if (S && !el('screen-play').hidden) render();
}
applyView();
function openView() {
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', '見やすさ');
  const box = document.createElement('div');
  box.className = 'invite-box view-box';
  pop.append(box);
  // 見やすさの小窓は、文のかわりに動く見本で（2026-12-06。UI・UX の24回目の8）: 設定ごとの長い説明の文をやめ、横に小さな見本を置く。「切る／使う」を押すと、その場で見本が変わる。
  // Claude の判断: 説明の文は見本の読み上げ（role="img" の aria-label）にだけ残す（画面には出さない）。「この端末だけの設定です」の一言も見本のとおり出さない。
  // 見本の中身（どれもこの端末のいまの設定で描き、押すと変わる）: 字の大きさ＝名前の札の字が 1.15 倍（.big-text の zoom と同じ）／2回押して置く＝3×3 の盤に石を置いていき、
  // 使うなら薄い印のあとに置く／色に形を添える＝4人の色の丸に ● ▲ ■ ◆／拡大鏡＝小さいマスの盤を指が押し、使うなら指の上に丸い窓／次に手に入るもの＝結果の札の下に帯が伸びる。
  // 動く見本は小窓が開いている間だけ繰り返す（閉じたら止まる）。動きを減らす設定では動かさず、後の形で止める。
  const rows = [
    ['big', '字の大きさ', '状態の欄・ボタン・名前などの字をひと回り大きくします', [[false, 'ふつう'], [true, '大きい']], '<span class="pv-tag">🐱 たろう</span>'],
    ['twoTap', '2回押して置く', 'マルバツ・四目並べ・リバーシ・五目並べ・立体四目並べ・点と線・灯りの陣取り・多数決の陣地・矢印の盤・満ち潮の島・傾ける盤・光線の鏡で、1回目に薄い印が出て、同じ所をもう一度押すと置きます（押し間違いを防ぎます）', [[false, '切る'], [true, '使う']], `<div class="pv-grid">${'<i><b></b></i>'.repeat(9)}</div>`],
    ['shapes', '色に形を添える', '3〜4人の盤で、人ごとの色の上に ● ▲ ■ ◆ を重ねます（色が見分けにくいときに）', [[false, '切る'], [true, '使う']], `<div class="pv-dots">${['●', '▲', '■', '◆'].map((s, i) => `<i style="background:var(--p${i})"><span>${s}</span></i>`).join('')}</div>`],
    ['loupe', '小さいマスの拡大鏡', '五目並べ・リバーシ・点と線・マルバツ・立体四目並べ・海戦ゲームで、指を当てている間は指の上に拡大した丸い窓を出し、指を離した所に置きます（指でずらして合わせられます。指で触る端末だけで働きます）。イライラ棒では、玉をつかんでいる間、玉のまわりを映します', [[false, '切る'], [true, '使う']], `<div class="pv-fine">${'<i></i>'.repeat(36)}</div><span class="pv-lens"><span>${'<i></i>'.repeat(9)}</span></span><span class="pv-finger"></span>`],
    ['goal', '次に手に入るもの', 'オンラインの対局の決着のあと、遊んで解放する色のうち、いちばん近いものまでの帯を結果の画面に出します', [[false, '切る'], [true, '使う']], '<div class="pv-res"><b>勝ち！</b><span class="pv-bar"><span>🍇 7/10</span><i><em></em></i></span></div>'],
    // 動き（2026-12-07 本人の選択。room.md「UI・UX の26回目」の9。calm.js）: ひかえめにすると、端末の「動きを減らす」設定と同じ扱いになる（判子・紙吹雪・スロー・帯などを動かさない）。
    // 見本は判子と紙吹雪。ふつうでは判子が押されて紙吹雪が降るのを繰り返し、ひかえめでは判子が止まって出ているだけ
    ['calm', '動き', '判子・紙吹雪・決め手のスロー・帯などの動きを止めて、すっと出すだけにします（端末の「動きを減らす」設定と同じ扱いです）', [[false, 'ふつう'], [true, 'ひかえめ']], `${['var(--p0)', 'var(--p1)', 'var(--p2)', 'var(--win)', 'var(--p3)', 'var(--p0)'].map((c, i) => `<i class="pv-conf" style="left:${8 + i * 16}%;background:${c};animation-delay:${i * 0.05}s"></i>`).join('')}<span class="pv-stamp">勝ち！</span>`],
    // 振動（App Store 版だけ。2026-12-18 本人の選択。appstore.md・UI・UX の36回目の5）: 前はホームの一番下の「📳 振動: オン」。端末の振動の設定は native.js が持つ（viewPref には入れない）
    ...(canHaptic() ? [['haptics', '振動', '自分の番が来たときなどに、端末を小さく振動させます', [[true, 'オン'], [false, 'オフ']], '<span class="pv-hap">📳</span>']] : []),
  ];
  const now = (k) => (k === 'loupe' ? loupePref() : k === 'haptics' ? hapticsOn() : !!viewPref[k]);
  box.innerHTML = '<div class="invite-title">👓 見やすさ</div>';
  const pvs = {};
  const mark = (k) => {
    const on = now(k);
    pvs[k].classList.toggle('on', on);
    for (const b of pvs[k].closest('.view-row').querySelectorAll('.view-opt')) {
      const hit = (b.dataset.v === '1') === on;
      b.classList.toggle('on', hit);
      b.setAttribute('aria-checked', String(hit));
    }
  };
  for (const [k, label, note, choices, pv] of rows) {
    const row = document.createElement('div');
    row.className = 'view-row';
    row.innerHTML = `<div class="pv pv-${k}" role="img">${pv}</div><div class="rank-head"></div><div class="view-seg" role="radiogroup"></div>`; // 見本の右に、名前と切り替え（2026-12-22。小窓が1画面に収まるように。UI・UX の38回目の12）
    row.querySelector('.rank-head').textContent = label;
    pvs[k] = row.querySelector('.pv');
    pvs[k].setAttribute('aria-label', note);
    const seg = row.querySelector('.view-seg');
    seg.setAttribute('aria-label', label);
    for (const [v, t] of choices) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'view-opt';
      b.dataset.v = v ? '1' : '0';
      b.setAttribute('role', 'radio');
      b.textContent = t;
      b.onclick = () => {
        if (k === 'haptics') { setHapticsOn(v); if (v) { haptic('tap'); pvs.haptics.classList.remove('buzz'); void pvs.haptics.offsetWidth; pvs.haptics.classList.add('buzz'); } } else setView(k, v);
        mark(k);
        if (k === 'twoTap') pvClear();
      };
      seg.append(b);
    }
    box.append(row);
    mark(k);
  }
  // 持ち主の端末の「この端末は持ち主として登録されています／登録を外す」（ウェブ版。2026-12-18 本人の選択。UI・UX の36回目の5。前はホームの一番下）
  if (!IS_APP && isOwner()) box.append(ownerOffRow());
  box.append(closeBar());
  // 2回押して置くの見本: 真ん中・左上・右下・右上・左下の順に置いていき、5つ置いたら消してまた置く
  const cells = [...pvs.twoTap.querySelectorAll('.pv-grid i')];
  const ORDER = [4, 0, 8, 2, 6];
  let n = 0;
  const pvClear = () => { n = 0; for (const c of cells) c.firstChild.className = ''; };
  const tapFx = (c) => { c.classList.remove('tap'); void c.offsetWidth; c.classList.add('tap'); };
  const alive = () => pop.isConnected && !pop.classList.contains('closing');
  if (lessMotion()) {
    cells[ORDER[0]].firstChild.className = 'put';
    cells[ORDER[1]].firstChild.className = 'ghost';
    pvs.loupe.classList.add('down');
    pvs.goal.classList.add('grown');
  } else {
    const twice = () => {
      if (!alive()) return;
      if (n % ORDER.length === 0) pvClear();
      const c = cells[ORDER[n++ % ORDER.length]];
      tapFx(c);
      if (now('twoTap')) {
        c.firstChild.className = 'ghost';
        setTimeout(() => { if (!alive() || c.firstChild.className !== 'ghost') return; tapFx(c); c.firstChild.className = 'put'; }, 800);
      } else c.firstChild.className = 'put';
      setTimeout(twice, 1900);
    };
    setTimeout(twice, 500);
    // 拡大鏡の見本: 指が下りている間だけ（使うなら）窓が出る
    const lens = () => {
      if (!alive()) return;
      pvs.loupe.classList.add('down');
      setTimeout(() => { if (alive()) pvs.loupe.classList.remove('down'); }, 1400);
      setTimeout(lens, 2200);
    };
    setTimeout(lens, 700);
    // 次に手に入るものの見本: 帯が 7/10 から 8/10 へ伸びる
    const goal = () => {
      if (!alive()) return;
      pvs.goal.classList.remove('grown');
      const t = pvs.goal.querySelector('.pv-bar > span');
      t.textContent = '🍇 7/10';
      setTimeout(() => { if (!alive()) return; pvs.goal.classList.add('grown'); t.textContent = '🍇 8/10'; }, 700);
      setTimeout(goal, 2600);
    };
    setTimeout(goal, 300);
  }
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  pop.querySelector('.view-opt.on')?.focus();
}

/* ---------- 小さいマスの拡大鏡（2026-11-13 本人の選択。room.md「UI・UX の6回目」） ---------- */
// 指を当てている間、指の少し上に盤を LOUPE_ZOOM 倍にした丸い窓を出し、指を離した所を押したことにする（押したままずらして合わせられる）。端末ごとの設定（上の「見やすさ」の loupe）。
// Claude の判断: 付ける盤は LOUPE_GAMES（盤を大きくするとマスが小さくなる盤と、マスの多い海戦ゲーム）。押せる所（.playable）があり、そのマスが LOUPE_CELL より小さいときだけ働く
// （マルバツの3×3のような大きいマスでは窓が要らないため。2026-11-13 にブラウザで見て足した）。働かないときはふつうに押せて、スクロールもできる。
// 窓の中身は、指を当てたときの盤の写し（cloneNode。#screen-play の中に置くので [data-game] の色もそのまま）。2本指（拡大の操作）になったら・盤の外で離したら何もしない。
// touchstart で preventDefault するので、その間はブラウザのふつうのクリックとスクロールは起きない（指を離したときに1回だけ押したことにする。2回置かれないように）。
// タッチのときだけ動くので、PC のマウスでは「使う」にしても何も変わらない
const LOUPE_GAMES = new Set(['gomoku', 'reversi', 'dots', 'tictactoe', 'cube4', 'kaisen']);
const LOUPE_R = 62; // 窓の半径（px）
const LOUPE_ZOOM = 2.3;
const LOUPE_CELL = 40; // これより小さい（幅か高さ。px）マスの盤だけで出す
const loupeDefault = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const loupePref = () => (typeof viewPref.loupe === 'boolean' ? viewPref.loupe : loupeDefault());
let loupe = null;
const loupeCancel = () => loupeEnd(null);
function loupeStart(e) {
  loupeCancel(); // 前の窓が残っていれば消す
  if (e.touches.length !== 1) return;
  if (!loupePref() || !S || !LOUPE_GAMES.has(S.gameId) || el('screen-play').hidden) return;
  const board = el('board');
  const cell = board.querySelector('.playable')?.getBoundingClientRect();
  if (!cell || Math.min(cell.width, cell.height) >= LOUPE_CELL) return;
  e.preventDefault();
  // 指を当てている間に盤が描き直されると、あとの合図は外れた要素にだけ届く。盤のほかに、触れた要素でも受ける（同じ関数なので2回目は何もしない）
  e.target.addEventListener('touchmove', loupeMove, { passive: false });
  e.target.addEventListener('touchend', loupeEnd, { passive: false });
  e.target.addEventListener('touchcancel', loupeCancel);
  const rect = board.getBoundingClientRect();
  const wrap = document.createElement('div');
  wrap.className = 'loupe';
  wrap.setAttribute('aria-hidden', 'true');
  const view = board.cloneNode(true);
  view.removeAttribute('id');
  view.classList.add('loupe-view');
  view.style.width = rect.width + 'px';
  view.style.height = rect.height + 'px';
  wrap.append(view);
  el('screen-play').append(wrap);
  loupe = { wrap, view, rect, x: 0, y: 0 };
  loupeMove(e);
}
function loupeMove(e) {
  if (!loupe) return;
  if (e.touches.length !== 1) { loupeEnd(null); return; }
  e.preventDefault();
  const t = e.touches[0];
  loupe.x = t.clientX;
  loupe.y = t.clientY;
  const { wrap, view, rect } = loupe;
  const R = LOUPE_R;
  let top = loupe.y - 2 * R - 44; // 指で隠れないよう指の上に（上が足りなければ下に）
  if (top < 8) top = loupe.y + 44;
  const left = Math.min(Math.max(8, loupe.x - R), window.innerWidth - 2 * R - 8);
  wrap.style.left = left + 'px';
  wrap.style.top = top + 'px';
  view.style.transform = `translate(${R - (loupe.x - rect.left) * LOUPE_ZOOM}px, ${R - (loupe.y - rect.top) * LOUPE_ZOOM}px) scale(${LOUPE_ZOOM})`;
}
function loupeEnd(e) {
  if (!loupe) return;
  const { wrap, x, y } = loupe;
  loupe = null;
  wrap.remove();
  if (!e) return;
  e.preventDefault();
  const board = el('board');
  const r = board.getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
  const target = document.elementFromPoint(x, y);
  if (target && board.contains(target)) target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, view: window }));
}
{
  const b = el('board');
  b.addEventListener('touchstart', loupeStart, { passive: false });
  b.addEventListener('touchmove', loupeMove, { passive: false });
  b.addEventListener('touchend', loupeEnd, { passive: false });
  b.addEventListener('touchcancel', loupeCancel);
}

/* ---------- 長押しで大きく見る（2026-11-16 本人の選択。room.md「UI・UX の7回目」） ---------- */
// 麻雀の牌とトランプの札を押したままにすると、押している間だけ指の上に大きく出す（スマホで小さい捨て牌・場の札を確かめるため）。
// 本人の「長押し時間を少し長くする」から、見本（0.35秒）より長い PRESS_MS にした。
// Claude の判断: 押せる札（button の中の札。自分の手札など、もとから大きく、押すと選ぶもの）と裏向きの札は出さない。スピード（札をつまんで動かすゲーム）でも出さない。
// 押したまま指が少し動いたら（スクロール）やめる。大きく出したあとに指を離したときのクリックは捨てる（下の札を押したことにしない）。PC はマウスを押したままで同じ
const PRESS_MS = 500;
const PRESS_SEL = '.mj-tile:not(.back), .pcard:not(.back)';
const PRESS_OFF = new Set(['speed']);
let press = null; // { timer, x, y, look: 押したときの見た目, big }
let pressSwallow = 0; // この時刻まで、大きく出したあとのクリックを捨てる
function pressEnd() {
  if (!press) return;
  clearTimeout(press.timer);
  press.big?.remove();
  if (press.big) pressSwallow = Date.now() + 400;
  press = null;
}
function pressShow() {
  if (!press) return;
  const { look, x, y } = press;
  const big = document.createElement('div');
  big.className = 'press-big ' + look.cls;
  big.style.backgroundImage = look.bg;
  big.innerHTML = look.html;
  big.setAttribute('aria-hidden', 'true');
  document.body.append(big);
  const w = big.offsetWidth, h = big.offsetHeight;
  let top = y - h - 36; // 指で隠れないよう指の上に（上が足りなければ下に）
  if (top < 8) top = y + 36;
  big.style.left = Math.min(Math.max(8, x - w / 2), window.innerWidth - w - 8) + 'px';
  big.style.top = top + 'px';
  press.big = big;
}
document.addEventListener('pointerdown', (e) => {
  pressEnd();
  if (!e.isPrimary || e.button > 0 || !S || el('screen-play').hidden || PRESS_OFF.has(S.gameId)) return;
  const src = e.target.closest?.(PRESS_SEL);
  if (!src || src.closest('button') || !el('board').contains(src)) return;
  // 見た目は押した時に写しておく（麻雀などは、押している間にほかの人の手で盤が描き直され、押した牌の要素が入れ替わるため）
  const mj = src.classList.contains('mj-tile');
  const look = { cls: mj ? 'mj-tile' : 'pcard' + (src.classList.contains('red') ? ' red' : '') + (src.classList.contains('joker') ? ' joker' : ''), bg: src.style.backgroundImage, html: mj ? '' : src.innerHTML };
  press = { x: e.clientX, y: e.clientY, look, big: null, timer: setTimeout(pressShow, PRESS_MS) };
}, true);
document.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) pressEnd(); }, true);
document.addEventListener('pointerup', pressEnd, true);
document.addEventListener('pointercancel', pressEnd, true);
document.addEventListener('click', (e) => { if (Date.now() < pressSwallow) { pressSwallow = 0; e.preventDefault(); e.stopPropagation(); } }, true);
// 次の押しが始まったら、前の押しのクリックを捨てる予約は消す（大きく出したあと指をずらしてクリックが来なかったとき、次に押したボタンが効かなかった。2026-12-15 の Codex の点検）
document.addEventListener('pointerdown', () => { pressSwallow = 0; }, true);
document.addEventListener('contextmenu', (e) => { if (press || peek) e.preventDefault(); }, true); // 長押しで出るブラウザのメニューを止める

/* ---------- ゲームの札を長押しすると遊び方の図をのぞける（2026-12-10 本人の選択。room.md「UI・UX の30回目」の2） ---------- */
// ゲームを変える小窓・遊びの抽選・遊びたいゲーム（投票）の札（data-peek にゲームの id）を押したままにすると、札の上に遊び方の図（lobbyFigs）がめくれて出る。
// 離すと消え、そのときの押しは捨てる（切り替わらない・選ばない）。すぐ離せば今までどおり。
// Claude の判断: 長さは牌・札の長押しと同じ PRESS_MS。待合室は票や残り秒数で何度も描き直すので、札の要素でなく押した札の場所とゲームの id を覚え、
//   指の動き・離すは document で見る（牌・札の長押しと同じ形）。10px より動いたら（小窓を指で送っている）やめる。図は1枚目からめくる
let peek = null; // { timer, x, y, id, rect, box }
function peekEnd() {
  if (!peek) return;
  clearTimeout(peek.timer);
  peek.box?.remove();
  if (peek.box) pressSwallow = Date.now() + 400;
  peek = null;
}
// 画面の見えている下の端。App Store 版の帯広告は画面の上に描かれるので、出ていればその上の端（帯は iPhone の下の帯のすぐ上に付く）
function viewBottom() {
  const cs = getComputedStyle(document.documentElement);
  const px = (name) => parseFloat(cs.getPropertyValue(name)) || 0;
  const ad = px('--ad-h');
  return innerHeight - (ad ? ad + px('--safe-b') : 0);
}
function peekShow() {
  if (!peek) return;
  const g = GAMES[peek.id];
  const box = document.createElement('div');
  box.className = 'peek-pop';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<div class="peek-name"><span aria-hidden="true">${g.icon ?? ''}</span> ${esc(g.name)}</div>`;
  const figs = lobbyFigs(g.howtoFigs);
  if (figs.classList.contains('hf-flip')) { figs.dataset.t0 = String(Date.now()); flipSync(figs, true); }
  box.append(figs);
  document.body.append(box);
  const w = box.offsetWidth, h = box.offsetHeight, r = peek.rect;
  let top = r.top - h - 10; // 指と札が隠れないよう札の上に（上が足りなければ下に）
  if (top < 8) top = Math.min(r.bottom + 10, viewBottom() - h - 8);
  box.style.left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8) + 'px';
  box.style.top = Math.max(8, top) + 'px';
  peek.box = box;
}
document.addEventListener('pointerdown', (e) => {
  peekEnd();
  if (!e.isPrimary || e.button > 0) return;
  const src = e.target.closest?.('[data-peek]');
  const id = src?.dataset.peek;
  if (!GAMES[id]?.howtoFigs?.length) return;
  peek = { x: e.clientX, y: e.clientY, id, rect: src.getBoundingClientRect(), box: null, timer: setTimeout(peekShow, PRESS_MS) };
}, true);
document.addEventListener('pointermove', (e) => { if (peek && Math.hypot(e.clientX - peek.x, e.clientY - peek.y) > 10) peekEnd(); }, true);
document.addEventListener('pointerup', peekEnd, true);
document.addEventListener('pointercancel', peekEnd, true);

/* ---------- 押している間に作り直されるボタン（2027-01-01） ---------- */
// 待合室と、盤の下の段（準備OK・始める・もう一回 など）と、抽選・投票の札は、ほかの人が押すたびに作り直される。マウスで押している間に作り直されると、押したボタンが外れて click が来ず、
// 同時に押した人の押しが消えた（指なら、ブラウザが離した所のボタンを押したことにする）。作り直された同じボタンを押したことにする。席の丸・席の枠・名前と CPU の札・折りたたみの見出しも同じ。
// ここのボタンは onclick だけで受けること（util.js の tapUp も付けると2回効く）。長押しで図をのぞいただけの押しは、今までどおり上の pressSwallow が捨てる
const REMADE = '#dock button, :is(#controls, .lobby) :is(button, summary, [role="button"], li[data-tag], li[data-cpu]), .turn-card[data-m], .vote-tile';
// 同じ物かは、設定の行（data-rule）と、遊びの id・人や CPU の番号・「＋」「−」・席の番号・折りたたみの名前（無ければ字）で見る。席に座っている CPU は席の番号で見る（cpu0・cpu1 は上から数えた番号で、友だちが席に座るとずれる）
// （字だけだと、段がずれたときに別の設定の「なし」を押す。票の数・名前に付く印・見出しの後ろの「変えた設定」は変わる）
const heldKey = (x) => `${x.closest('[data-rule]')?.dataset.rule}/${x.matches('summary') ? x.parentElement.className : x.dataset.peek ?? x.dataset.m ?? (x.dataset.tag && x.closest('.seat-slot') ? `cpu@${x.closest('.seat-slot').dataset.slot}` : x.dataset.tag) ?? x.dataset.cpu ?? x.dataset.cpuTap ?? x.dataset.slot ?? (x.querySelector('b') ?? x).textContent}`;
const heldSame = (k) => [...document.querySelectorAll(REMADE)].filter((x) => heldKey(x) === k && x.getClientRects().length);
let held = null; // いまマウスで押している物 { b, k: 見分ける鍵, i: 同じ鍵の何番目か, x, y }
document.addEventListener('pointerdown', (e) => {
  const b = e.pointerType === 'mouse' && !e.button ? e.target.closest?.(REMADE) : null, k = b && heldKey(b);
  held = b ? { b, k, i: heldSame(k).indexOf(b), x: e.clientX, y: e.clientY } : null;
});
window.addEventListener('pointerup', (e) => {
  const h = held;
  held = null;
  if (!h || h.b.isConnected) return;
  const list = heldSame(h.k), under = document.elementFromPoint(e.clientX, e.clientY)?.closest(REMADE);
  // 段が下へずれて、離した所に無くても、その場で離したのなら押したことにする（待合室の詳細設定は、人が1人入ると一覧が伸びて46px下がり、1つ上の行の同じ字の札が真下に来る）
  const now = list.includes(under) ? under : Math.hypot(e.clientX - h.x, e.clientY - h.y) < 10 ? list[Math.min(h.i, list.length - 1)] : null;
  const r = now?.getBoundingClientRect(), mid = now && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  // 離した所に無い物は、真ん中が見えているとき（か、ずれて下の段の後ろへ入ったとき）だけ。押している間に開いた小窓の下に隠れた物と、画面の外へ出た物は押さない
  if (now && (now === under || (mid && (now.contains(mid) || mid.closest('#dock'))))) now.click();
});

/* ---------- 部屋の成績表（2026-10-06 本人の決定）: この部屋で決着した対局の数と、だれが何回勝ったか（ゲームをまたいで） ---------- */
// Claude の判断: 人だけを出す（CPU は出さない）。引き分けはだれも勝ちにしない。同点の1位・チームの勝ちは全員を数える。
// 部屋にいる人は0勝でも出し、出た人は勝ちがあれば出す。勝った回数の多い順。待合室と、対局の結果の画面に出す。
// 成績表の見出し（head）と中身（body）。待合室では見出しだけを出して畳み、押すと中身が開く（tallyLine）。結果の画面は rows を札にする（resultChips）
function tallyParts() {
  const t = S.tally;
  if (S.mode !== 'online' || !t?.games) return null;
  const w = (id) => (Number.isInteger(t.wins[id]) ? t.wins[id] : 0); // 届いた数は整数だけ使う（外から来た値なので）
  // 順位で点（28回目の案）: ホストが選んだら点の多い順に「12点（4勝・10戦・40%）」。点を数える前の形の成績表なら一言添えて勝った回数のまま
  const usePts = ptsOn(t);
  const pt = (id) => (usePts && Number.isInteger(t.pts[id]) ? t.pts[id] : 0);
  const ids = [...new Set([...S.members, ...Object.keys(t.wins), ...(usePts ? Object.keys(t.pts) : [])])].filter((id) => !isCpu(id) && (S.members.includes(id) || w(id) || pt(id)));
  ids.sort((a, b) => pt(b) - pt(a) || w(b) - w(a));
  const list = ids.map((id) => {
    const who = `<b>${esc(id === S.myId ? 'あなた' : nameOf(id))}</b>`;
    if (!usePts) return `${who} ${w(id)}勝${rateText(t, id, w(id))}`;
    const rate = rateText(t, id, w(id));
    return `${who} ${pt(id)}点（${w(id)}勝${rate ? '・' + rate.slice(1, -1) : ''}）`;
  }).join('・');
  const head = `🏆 この部屋の成績（${t.games}回${usePts ? '・順位で点' : ''}）`
    + (S.ptsMode && !usePts ? '<small>（点は「成績を0に戻す」のあとから数えます）</small>' : '');
  // 勝敗予想の当たり（2026-10-07。10回目の案）は 2026-11-16 本人の依頼で勝敗予想と一緒にやめた
  // rows = 待合室の棒（tallyBars。UI・UX の23回目）に使う1人1行の数
  const rows = ids.map((id) => ({ id, name: id === S.myId ? 'あなた' : nameOf(id), v: usePts ? pt(id) : w(id), text: usePts ? `${pt(id)}点・${w(id)}勝` : `${w(id)}勝${rateText(t, id, w(id)).replace(/^（\d+戦・/, ' ').replace(/）$/, '')}` }));
  return { head, body: list + roomBestHtml(t), rows, best: roomBestHtml(t) };
}

// 成績表を点で並べるか（ホストが「順位で点」を選んでいて、成績表が点を数えている形のとき）
const ptsOn = (t) => !!S.ptsMode && !!t?.pts && typeof t.pts === 'object';

// 部屋の最高記録（2026-10-22 本人の決定。ランキング）: 自己ベストを取るゲームごと・詳細設定の組み合わせごとに上位3人。名前はそのときの表示名（外から来た文字なので esc）
function roomBestHtml(t) {
  const best = t.best && typeof t.best === 'object' ? t.best : {};
  const rows = Object.entries(best).map(([key, list]) => {
    const game = GAMES[key.split('|')[0]];
    if (!game?.record || !Array.isArray(list) || !list.length) return '';
    const rt = rulesText(game, key);
    const who = list.map((x) => `<b>${esc(x.id === S.myId ? 'あなた' : S.hidden?.includes(x.id) ? HIDDEN_NAME : x.n)}</b> ${esc(game.record.fmt(x.v))}`).join('・');
    return `<br>🎯 ${esc(game.name)}の${esc(game.record.label)}${rt === '最初の設定' ? '' : `（${esc(rt)}）`}: ${who}`;
  });
  return rows.join('');
}

// 届いた部屋の最高記録を整える（外から来た値なので、形の合うものだけ使う）
function cleanBest(b) {
  if (!b || typeof b !== 'object') return undefined;
  const out = {};
  for (const [key, list] of Object.entries(b).slice(0, 60)) {
    if (typeof key !== 'string' || key.length > 200 || !GAMES[key.split('|')[0]]?.record || !Array.isArray(list)) continue;
    const ok = list.slice(0, 3).filter((x) => typeof x?.id === 'string' && typeof x.n === 'string' && Number.isInteger(x.v)).map((x) => ({ id: x.id, n: mask(x.n.slice(0, 30)), v: x.v }));
    if (ok.length) out[key] = ok;
  }
  return out;
}

// 成績表の勝率（2026-10-08。24回目の案。本人が選んだ）:「（3戦・67%）」。対局した回数で割る（観戦していた対局は数えない）。
// 対局した回数を数え始める前の成績表（played が無い・勝ちより少ない）や、対局していない人には出さない（Claude の判断）。
function rateText(t, id, wins) {
  const n = t.played && typeof t.played === 'object' ? t.played[id] : undefined;
  if (!Number.isInteger(n) || n <= 0 || n < wins) return '';
  return `（${n}戦・${Math.round((wins / n) * 100)}%）`;
}

/* ---------- 同じ画面の成績（2026-10-07。21回目の案。Claude の案から本人が推奨どおり選んだ） ---------- */
// 同じ画面の対局でも、結果の画面に「🏆 この画面の成績（3回）: 先手 2勝・後手 1勝・引き分け 0回」を出す。
// Claude の判断: 同じ画面の対局は名前が無く、もう一回でも先手と後手が入れ替わらないので、席（先手・後手）ごとに数える。
// 対局ごとに1回だけ数える（同じ画面の対局は もう一回 で seed を作り直すので、seed で見分ける）。この端末の S の中だけで、ホームに戻ると0に戻る（保存しない）。
function countLocal(game, res) {
  if (S.mode !== 'local' || game.multi) return;
  const t = S.localTally ?? { key: null, games: 0, wins: [], draws: 0 };
  if (t.key === S.seed) return;
  t.key = S.seed;
  t.games += 1;
  if (Number.isInteger(res.winner)) t.wins[res.winner] = (t.wins[res.winner] ?? 0) + 1;
  else t.draws += 1;
  S.localTally = t;
}


// 待合室に出す成績表の行。ホストには「成績を0に戻す」も付ける（2026-10-06 本人の決定。日をまたいで同じ部屋を使うときのため）
// 2026-11-22 本人の依頼（「幅を取っていて邪魔。基本は閉じて、開いて見られるように」）: 見出しの「🏆 この部屋の成績（◯回）」だけを出して畳み、押すと開く。
// 開いたかは端末ごとに S.tallyOpen に覚える（送らない・保存しない。「📜 この部屋の対局」の S.historyOpen と同じ形）。対局の結果の画面の成績は今までどおり開いたまま（tallyHtml）
function tallyLine() {
  const parts = tallyParts();
  if (!parts) return contCard(); // まだ1回も決着していない
  const box = document.createElement('details');
  box.className = 'lobby-history lobby-tally';
  box.open = !!S.tallyOpen;
  const sum = document.createElement('summary');
  sum.innerHTML = parts.head;
  const p = document.createElement('p');
  p.className = 'lobby-note tally';
  p.innerHTML = parts.best.replace(/^<br>/, '');
  const bars = tallyBars(parts.rows);
  box.ontoggle = () => { S.tallyOpen = box.open; if (box.open) growBars(bars); };
  box.append(sum, bars, p);
  if (box.open) growBars(bars, true);
  if (S.isHost) {
    const b = makeButton('成績を0に戻す', async () => {
      const mark = roomMark();
      if (!(await askYesNo({ title: '成績を0に戻しますか？', say: '成績表・連勝・対局の履歴が0に戻ります', pic: tallyPic(), yes: '0に戻す', warn: true })) || !sameRoom(mark) || !S.isHost) return;
      S.tally = null;
      S.history = null;
      S.streak = null;
      S.past = S.pastCode = null;
      storeTallies(lastTallies().filter((r) => r.code !== S.code));
      saveRoom();
      sendState();
      render();
      toast('成績表を0に戻しました');
    }, 'ghost small');
    b.classList.add('tally-reset');
    const aw = makeButton('🏆 お開きの表彰', () => { send({ type: 'award' }); showAward(); }, 'ghost small');
    aw.classList.add('tally-reset');
    p.append(' ', aw, ' ', b);
  }
  return box;
}

/* ---------- 成績表を前回の続きから（2026-12-29 本人の選択。room.md「UI・UX の42回目」の8） ---------- */
// 同じ顔ぶれで次の日も遊ぶと、成績表も名前の札の「あなたと: ◯勝・◯敗」も0からだった。友だちと遊んだ部屋の成績を、部屋を作った人の端末に残しておき（TALLY_KEY。countResult のたび）、
// 次の部屋に前回と同じ友だちが入ると、作った人の待合室の成績表の場所に点線の札「🏆 前回の続きから数える」を出す（contCard）。押すと成績表・対局の履歴・部屋の最高記録が続きからになる。押さなければ0から。
// Claude の判断:
//  - 同じ友だちかは、端末の印（S.devs）→ 名前の順で見る（1台の別のタブの2人は印が同じなので、先に印も名前も同じ人から）。1人でも合えば出し、いま部屋にいる人といちばん多く合う分にする（同じ数なら新しい分）。まだ来ていない人の分も名前ごと残し（S.past = 前回の id → 端末の印。送らない）、あとから入ってきたら、その人の分として続ける（joinPast）。
//  - 残すのは新しい TALLY_ROOMS 部屋。1人で CPU と遊んだだけの部屋は残さない（友だちとの分を押し出さないように）。「成績を0に戻す」を押したら、その部屋の分は消す。
//    続きから数えた部屋で決着したら、もとの部屋の分と置き換える（S.pastCode。同じ顔ぶれの分だけで埋まらないように）。決着の前に「0に戻す」を押したら、もとの分は残り、札がまた出る。
//  - 1回でも決着したら出さない（途中から足すと、続きなのか分からなくなるため）。「順位で点」も前回のまま。連勝は続けない（続けて遊んでいる間のものなので）
const TALLY_KEY = 'bg-last-tally';
const TALLY_ROOMS = 5;
const lastTallies = () => { const l = readJson(TALLY_KEY); return Array.isArray(l) ? l.filter((r) => r?.tally?.games > 0 && r.tally.wins && r.tally.played && r.names && Number.isFinite(r.at)).map(oneEach) : []; };
// 2026-12-31 より前の版で残した分では、部屋を出て入り直した人が2人に分かれている。端末の印も名前も同じ人は、1人にまとめて読む（名前が違えば、1台の別のタブの2人かもしれないのでまとめない）
function oneEach(r) {
  const ids = Object.keys(r.names).filter((id) => id !== r.me);
  const swap = (id) => (ids.includes(id) && r.devs?.[id] && ids.find((x) => r.devs[x] === r.devs[id] && sameName(r.names[x], r.names[id]))) || id;
  const first = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([id]) => swap(id) === id));
  return { ...r, names: first(r.names), devs: first(r.devs), tally: swapTally(r.tally, swap), history: Array.isArray(r.history) ? swapHistory(r.history, swap) : r.history };
}
function storeTallies(list) { try { localStorage.setItem(TALLY_KEY, JSON.stringify(list.slice(0, TALLY_ROOMS))); } catch { /* 残せなくても遊べる */ } }
function keepTally() {
  const ids = Object.keys(S.tally?.played ?? {});
  if (!ids.some((id) => id !== S.myId)) return;
  const some = (o) => Object.fromEntries(ids.filter((id) => o?.[id]).map((id) => [id, o[id]]));
  storeTallies([{ code: S.code, at: Date.now(), me: S.myId, names: some(S.names), devs: some({ ...S.past, ...S.devs }), tally: S.tally, history: S.history, pts: !!S.ptsMode }, ...lastTallies().filter((r) => r.code !== S.code && r.code !== S.pastCode)]);
}
const sameName = (a, b) => !!cleanName(a) && cleanName(a) === cleanName(b) && !/^プレイヤー\d+$/.test(cleanName(a)); // 名前を入れなかった人どうしは同じ人と見ない
// 前回の人の id → いまの部屋の人の id（部屋を作った人のほか）
function samePeople(r) {
  const map = {};
  const old = Object.keys(r.names).filter((id) => id !== r.me);
  const rest = new Set(S.members.filter((id) => id !== S.myId));
  const both = (o, id) => !!S.devs?.[id] && S.devs[id] === r.devs?.[o] && sameName(r.names[o], S.names[id]);
  for (const same of [both, (o, id) => !!r.devs?.[o] && r.devs[o] === S.devs?.[id], (o, id) => sameName(r.names[o], S.names[id])]) {
    for (const o of old) {
      const id = map[o] ? null : [...rest].find((x) => same(o, x));
      if (id) { map[o] = id; rest.delete(id); }
    }
  }
  return map;
}
function contCard() {
  if (S.mode !== 'online' || !S.isHost || S.order || S.tally?.games) return null;
  const here0 = (x) => Object.keys(samePeople(x)).length;
  const r = lastTallies().filter((x) => x.code !== S.code && here0(x)).sort((a, b) => here0(b) - here0(a))[0]; // 新しい順に並んでいて、sort は同じ数の並びを保つ
  if (!r) return null;
  const here = samePeople(r);
  const who = Object.keys(r.names).filter((id) => id !== r.me).sort((a, b) => !!here[b] - !!here[a]); // いま部屋にいる人から
  const at = new Date(r.at);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cont-card';
  b.innerHTML = '<i aria-hidden="true">🏆</i><span><b>前回の続きから数える</b><small></small></span><em aria-hidden="true">＋</em>';
  [`${at.getMonth() + 1}/${at.getDate()}（${'日月火水木金土'[at.getDay()]}）`, ...who.slice(0, 3).map((id) => mask(cleanName(r.names[id]))), ...(who.length > 3 ? [`ほか${who.length - 3}人`] : []), `${r.tally.games}回`].forEach((t, i, all) => {
    const s = document.createElement('span');
    s.textContent = t + (i < all.length - 1 ? '・' : '');
    b.querySelector('small').append(s);
  });
  b.onclick = () => contTally(r);
  return b;
}
function contTally(r) {
  if (!S?.isHost || S.order || S.tally?.games) return;
  const here = { ...samePeople(r), [r.me]: S.myId };
  const swap = (id) => here[id] ?? id;
  const { from: _, ...t } = swapTally(r.tally, swap);
  S.tally = { ...t, from: { games: t.games, wins: t.wins, played: t.played, pts: t.pts } }; // 続きの始まりの数。お開きと部屋のまとめが、この部屋の分だけを言うため（hereCount）
  S.history = swapHistory(Array.isArray(r.history) ? r.history : [], swap);
  S.pastCode = r.code;
  S.past = Object.fromEntries(Object.keys(r.names).filter((id) => !here[id]).map((id) => [id, r.devs?.[id] ?? '']));
  S.names = { ...Object.fromEntries(Object.keys(S.past).map((id) => [id, r.names[id]])), ...S.names };
  S.ptsMode = !!r.pts;
  S.tallyOpen = true;
  saveRoom();
  sendState();
  render();
}
// 続きから数えている部屋に、まだ来ていなかった前回の人が入ってきた
function joinPast(id, dev) {
  const old = Object.keys(S.past ?? {}), byName = (o) => sameName(S.names[o], S.names[id]);
  const mine = old.filter((o) => dev && S.past[o] === dev);
  const hit = mine.length === 1 ? mine[0] : mine.find(byName) ?? old.find(byName); // 同じ端末の人が2人いれば（1台の別のタブ）、名前の同じ方
  if (!hit || !S.tally) return;
  const swap = (x) => (x === hit ? id : x);
  S.tally = swapTally(S.tally, swap);
  if (S.history) S.history = swapHistory(S.history, swap);
  delete S.names[hit];
  delete S.past[hit];
}
// 部屋を出て、いま同じ端末で入り直した人（neu）の、前の id（何回も出入りした人は、その前の id も）。名前を変えて戻った人も同じ人と見る。
// ただし1台の別のタブの人とは混ぜない: まだ部屋にいる人の分は入れない。同じ端末の2人がどちらも出ていれば名前の同じ方だけ（どちらでもなければ新しい人）。前回の続きの、まだ来ていない人（S.past）と名前が同じなら、そちらの人（joinPast）
function pastIds(dev, neu) {
  if (!dev || S.devs?.[neu] === dev) return [];
  const byName = (o) => sameName(S.names[o], S.names[neu]);
  const gone = Object.keys(S.devs ?? {}).filter((o) => S.devs[o] === dev && !S.members.includes(o) && !S.members.includes(S.swaps?.[o]));
  const last = (o) => (gone.includes(S.swaps?.[o]) ? S.swaps[o] : o); // その人の、いちばん新しい id
  const same = gone.filter((o) => byName(last(o)));
  const other = new Set(gone.map(last)).size > 1 || Object.keys(S.past ?? {}).some((o) => S.past[o] === dev && byName(o));
  return same.length || other ? same : gone;
}
// その人の成績と履歴を、新しい id に続ける。席は継がない: 途中の対局の席は前の id のまま残り、その対局の分は countResult が S.swaps（前の id → 今の id）で数える。
// S.swaps はゲストの画面の「隠す」も続くように state で送る。部屋を出た人の分も捨てない（捨てると、出ている間に決着した分が前の id に付いて2人に分かれる）
function joinBack(id, dev) {
  const gone = pastIds(dev, id), swap = (x) => (gone.includes(x) ? id : x);
  if (!gone.length) return false;
  const had = gone.some((o) => S.tally?.played?.[o] || S.tally?.wins?.[o]);
  if (had) S.tally = swapTally(S.tally, swap);
  if (S.history) S.history = swapHistory(S.history, swap);
  S.swaps = Object.fromEntries([...Object.entries(S.swaps ?? {}).map(([k, v]) => [k, swap(v)]), ...gone.map((o) => [o, id])]);
  return had;
}
// 成績の人の id を付け替える（ここと replaceMember）
// 2つの id が同じ人にまとまるときは足す（出て入り直した人。joinBack・oneEach）
function swapKeys(o, swap) {
  if (!o || typeof o !== 'object') return o;
  const out = {};
  for (const [k, v] of Object.entries(o)) out[swap(k)] = (out[swap(k)] ?? 0) + v;
  return out;
}
const swapTally = (t, swap) => ({ ...t, ...(t.from ? { from: swapTally(t.from, swap) } : {}), wins: swapKeys(t.wins, swap), played: swapKeys(t.played, swap), pts: swapKeys(t.pts, swap),
  ...(t.best ? { best: Object.fromEntries(Object.entries(t.best).map(([k, list]) => [k, list.map((b) => ({ ...b, id: swap(b.id) })).filter((b, i, all) => all.findIndex((x) => x.id === b.id) === i)])) } : {}) }); // 部屋の最高記録は高い順なので、同じ人の2つ目を落とす
const swapHistory = (list, swap) => list.map((h) => ({ ...h, ...(Array.isArray(h?.i) ? { i: h.i.map(swap) } : {}), ...(Array.isArray(h?.p) ? { p: h.p.map(swap) } : {}) }));

// 部屋の成績表を棒で（2026-12-04 本人の選択。room.md「UI・UX の23回目」）: 待合室の成績表を1人1行にし、勝ち数（順位で点の部屋は点）の棒を、
// いちばん多い人を端までとして伸ばす。自分の棒にだけ色を付ける。結果の画面の成績は今までどおり1行の文（tallyHtml）。
// Claude の判断: 棒が伸びるのは、欄を開いたときと、成績が変わってから最初に描いたとき（待合室は何度も描き直すので、毎回は伸ばさない。S.tallyFx に覚える）
function tallyBars(rows) {
  const top = Math.max(1, ...rows.map((r) => r.v));
  const box = document.createElement('div');
  box.className = 'tally-bars';
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'tally-row' + (r.id === S.myId ? ' me' : '');
    row.innerHTML = '<b></b><span class="tally-track"><i></i></span><span class="tally-n"></span>';
    row.querySelector('b').textContent = r.name; // 名前は外から来た文字なので textContent
    row.querySelector('.tally-n').textContent = r.text;
    row.querySelector('i').dataset.w = String(Math.round((r.v / top) * 100));
    box.append(row);
  }
  return box;
}
function growBars(box, maybe) {
  const key = JSON.stringify([...box.querySelectorAll('i')].map((i) => i.dataset.w)) + (S.tally?.games ?? 0);
  const anim = !lessMotion() && (!maybe || S.tallyFx !== key);
  S.tallyFx = key;
  const set = () => box.querySelectorAll('i').forEach((i, k) => { i.style.transitionDelay = anim ? `${k * 120}ms` : '0ms'; i.style.width = `${i.dataset.w}%`; });
  if (!anim) { box.classList.add('still'); set(); return; }
  requestAnimationFrame(() => requestAnimationFrame(set));
}

/* ---------- お開きの表彰（2026-10-07。20回目の案。Claude の案から本人が推奨どおり選んだ） ---------- */
// 待合室でホストが「🏆 お開きの表彰」を押すと、部屋の成績表から1〜3位を表彰する小窓と紙吹雪を全員の画面に出す（オンラインだけ）。
// Claude の判断: 表彰するだけで、部屋も成績表もそのまま（閉じればいつもの待合室。続けて遊んでもよい）。成績表に1回でも対局があるときだけ押せる。
// 送るのは「表彰して」という合図（type: 'award'）だけで、順位は受け取った端末がそれぞれ自分の成績表（state で全員同じ）から作る。
// ホストからの合図だけ受け付け、送りっぱなし（あとから入った人には出ない）。勝った回数が同じ人は同じ順位。人の勝ちが無いときは、引き分けとは言い切らない（CPU が勝った回もあるため。2026-12-23 の点検）。
// 紙吹雪は動きを減らす設定の端末では出ない（confetti）。「🔮 予想王」は 2026-11-16 本人の依頼で勝敗予想と一緒にやめた。
// この部屋で決着した分の数（続きから数えた部屋では、続きの始まりの数 S.tally.from を引く）。届いた数は整数だけ使う
function hereCount(key, id) {
  const int = (x) => (Number.isInteger(x) ? x : 0);
  const at = (t) => int(id === undefined ? t?.[key] : t?.[key]?.[id]);
  return Math.max(0, at(S.tally) - at(S.tally?.from));
}
function awardRanks(here = false) { // here = この部屋の分だけ（部屋のまとめの札）。お開きの表彰は成績表どおり（続きからなら通算）
  const t = S.tally;
  const src = ptsOn(t) ? t.pts : t?.wins ?? {}; // 順位で点なら点で表彰する（28回目の案）
  const w = (id) => (here ? hereCount(ptsOn(t) ? 'pts' : 'wins', id) : Number.isInteger(src[id]) ? src[id] : 0);
  const ids = [...new Set([...S.members, ...Object.keys(src)])].filter((id) => !isCpu(id) && w(id) > 0 && (S.members.includes(id) || S.names[id]));
  const counts = [...new Set(ids.map(w))].sort((a, b) => b - a).slice(0, 3);
  return counts.map((n) => ({ n, ids: ids.filter((id) => w(id) === n) })); // 上から順に、同じ勝ち数の人をまとめる
}

function closeAward() { dropPop(document.querySelector('.award-pop:not(.closing)')); }
// みんなで「お開き」（2026-12-28 本人の選択。room.md「UI・UX の40回目」の11）: 1回でも決着した部屋で、部屋を作った人が待合室か結果の画面から出ようとしたとき（ほかに人がいるとき）、
// 部屋を出る確認の小窓（askLeave）に「🏆 表彰して、みんなでお開き」を出す。押すと全員の画面に、この表彰の小窓に遊んだゲームの絵と自分の局数・勝ち数を足した形（end）が出て、
// それぞれ「🏠 ホームへ」で出る。前は、部屋を作った人が出ると、友だちの画面は「部屋を作った人が出ました」「次の対局はもう始められません」で終わっていた。
// Claude の判断: 部屋はそのまま残る（小窓の外を押すと部屋に残る。部屋を作った人が残れば続けて遊べる）。この小窓が出ている間に部屋を作った人が出ても「部屋を作った人が出ました」は重ねず、
//   小窓を閉じて部屋に残ったときに出す。「🏠 ホームへ」で出たときは、同じ中身のまとめの札（showRoomSummary）をホームで繰り返さない。届かなかった人には今までどおりの小窓が出る
const endOpen = () => !!document.querySelector('.award-pop.end-pop:not(.closing)');
async function leaveFromEnd() {
  const s0 = S;
  closeAward();
  if (resultUp && !(await beforeLeaveResult())) return; // 結果の画面から出るときの広告は、「← ホーム」と同じ
  if (S && S === s0) leave(false, false);
}
// この部屋で遊んだゲーム（履歴の新しい順に6種類まで）
const roomIcons = () => [...new Set((S.history ?? []).slice(0, hereCount('games')).map((h) => h.g).filter((g) => GAMES[g]))].slice(0, 6).map((g) => GAMES[g]);
const iconRow = (games) => `<span class="end-ics">${games.map((g) => `<i title="${esc(g.name)}">${g.icon}</i>`).join('')}</span>`;

function showAward(end = false) {
  const games = S.tally?.games;
  if (S.mode !== 'online' || !Number.isInteger(games) || games < 1) return; // 届いた数は整数だけ使う（外から来た値なので）
  const here = hereCount('games');
  closeAward();
  closeInvite();
  const who = (id) => `<b>${esc(id === S.myId ? 'あなた' : nameOf(id))}</b>`; // 名前は外から来た文字なので esc()
  const medal = ['🥇', '🥈', '🥉'];
  const ranks = awardRanks();
  let place = 1; // 同じ勝ち数の人が2人いたら、次は3位（よくある順位の付け方）。3位までを出す
  const rows = [];
  for (const r of ranks) {
    if (place > 3) break;
    rows.push({ place, html: `<span class="award-medal">${medal[place - 1]}</span><span class="award-place">${place}位</span><span class="award-who">${r.ids.map(who).join('・')}</span><span class="award-n">${r.n}${ptsOn(S.tally) ? '点' : '勝'}</span>` });
    place += r.ids.length;
  }
  // お開きの表彰を3位から順にめくる（2026-12-03 本人の選択。room.md「UI・UX の21回目」）: 伏せた札（.aw-cover）を下の順位から AWARD_STEP_MS おきにめくり、
  // 1位をめくったら勝ちの音と紙吹雪。並びは今までの縦の列のまま。Claude の判断: 小窓を押すと残りをすぐ全部めくる。動きを減らす設定の端末では伏せない
  const flip = !lessMotion() && rows.length > 1;
  const at = (i) => AWARD_FIRST_MS + (rows.length - 1 - i) * AWARD_STEP_MS;
  const rowHtml = (r, i) => `<li class="award-row${flip ? ' aw-flip' : ''}"${flip ? ` style="--aw-d:${at(i)}ms"` : ''}>${r.html}${flip ? `<span class="aw-cover" aria-hidden="true">${r.place}位 …</span>` : ''}</li>`;
  const pop = document.createElement('div');
  pop.className = 'invite-pop award-pop' + (end ? ' end-pop' : '');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', 'お開きの表彰');
  pop.innerHTML = `<div class="invite-box award-box">
    <div class="invite-title">${end ? '🏆 今日はここまで！' : '🏆 今日の表彰'}</div>${S.roomName ? `<div class="invite-room">🏷 ${esc(S.roomName)}</div>` : ''}
    <p class="invite-note">${here ? `この部屋で ${here}回 遊びました。おつかれさま！` : ''}${here < games ? `${here ? '<br>' : ''}順位は、前回の続きからの ${games}回分` : ''}</p>
    ${rows.length ? `<ol class="award-list">${rows.map(rowHtml).join('')}</ol>` : `<p class="award-none">${ptsOn(S.tally) ? 'まだ、だれも点を取っていません' : 'まだ、人の勝ちはありません'}</p>`}
  </div>`;
  const box = pop.querySelector('.award-box');
  let row = closeBar(closeAward);
  if (end) {
    const sum = roomSummary(); // 自分が1局も対局していなければ null
    box.insertAdjacentHTML('beforeend', `<div class="end-sum">${iconRow(roomIcons())}${sum ? `<b>あなたは ${sum.mine}局・${sum.wins}勝</b>` : ''}</div>`);
    row = document.createElement('div');
    row.className = 'invite-actions pop-foot';
    if (sum) row.append(makeButton('📷 残す', () => saveSum(sum), 'secondary'));
    row.append(makeButton('🏠 ホームへ', leaveFromEnd));
  }
  box.append(row);
  const shut = () => { closeAward(); if (end && S?.hostLeft) showHostLeft(); };
  pop.addEventListener('click', (e) => { if (e.target === pop) shut(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') shut(); });
  document.body.append(pop);
  row.querySelector('button')?.focus();
  let cheered = false;
  // 閉じている途中（closing。消える動きの間はまだ DOM にある）も鳴らさない。「閉じる」を押すと、その押しが小窓（box）にも届くため（2026-12-04 の Codex の点検）
  const cheer = () => { if (cheered || !pop.isConnected || pop.classList.contains('closing')) return; cheered = true; play('win'); confetti(); };
  if (!flip) { cheer(); return; }
  const timer = setTimeout(cheer, at(0) + 350);
  box.addEventListener('click', () => { if (box.classList.contains('aw-all')) return; box.classList.add('aw-all'); clearTimeout(timer); cheer(); });
}
const AWARD_FIRST_MS = 500; // 小窓が開いてから最初の札（いちばん下の順位）をめくるまで
const AWARD_STEP_MS = 900; // 次の札をめくるまで

/* ---------- 対局の履歴（2026-10-07 本人の決定）: この部屋で遊んだゲームとだれが勝ったかを、待合室に新しい順で出す ---------- */
// Claude の判断: ホストが成績表と同じ所（countResult）で覚え、state の history で送る。新しい順に20回まで。開け閉めできる欄にして、待合室が長くならないようにする。
// 名前は外から来た文字なので、出すときは esc() を通す。「成績を0に戻す」で一緒に消える。
const HISTORY_MAX = 20;
const historyNames = (h) => h.w.map((n, k) => (S.hidden?.includes(h.i?.[k]) ? HIDDEN_NAME : n)); // 勝った人の名前。自分が隠した人は伏せる
function historyLine() {
  const list = S.history ?? [];
  if (S.mode !== 'online' || !list.length) return null;
  const box = document.createElement('details');
  box.className = 'lobby-history';
  box.open = !!S.historyOpen;
  box.ontoggle = () => { S.historyOpen = box.open; };
  box.innerHTML = `<summary>📜 この部屋の対局（左が古い・${list.length}回${list.length >= HISTORY_MAX ? 'まで' : ''}）</summary>`;
  box.append(historyStrip(list));
  return box;
}
// 「📜 この部屋の対局」を絵の札の帯に（2026-12-04 本人の選択。room.md「UI・UX の23回目」）: 左から古い順にゲームの絵の札を並べ、勝った人のマーク
// （無い人は名前の1文字目の丸。CPU だけが勝った回は 🤖、引き分けは「＝」）を角に乗せる。札を押すと、その回の勝った人と対局した人を札の下に出す。
// Claude の判断: 新しい対局が足されたら、その札だけ上から落とす（成績表の対局の数 S.tally.games が前に描いたときより増えたとき。描き直しでは落とさない）。
//   押した札は端末ごと（S.histPick。送らない）。対局した人は履歴の p（人だけ。2026-12-03 より前の履歴には無いので出さない）。帯は右端（新しい側）を見せる
function historyStrip(list) {
  const wrap = document.createElement('div');
  const strip = document.createElement('div');
  strip.className = 'hist-strip';
  const total = S.tally?.games ?? 0;
  const fresh = S.histFx !== undefined && total > S.histFx;
  if (fresh || total < (S.histFx ?? 0)) S.histPick = undefined; // 札が足された・0に戻したら、押した札の番号がずれるので閉じる
  S.histFx = total;
  const old = [...list].reverse();
  const who = (id) => (id === S.myId ? 'あなた' : nameOf(id));
  const badge = (h) => {
    const id = h.i?.[0];
    if (!h.w.length) return { cls: 'draw', text: '＝' };
    if (!id) return { cls: '', text: '🤖' };
    if (S.hidden?.includes(id)) return { cls: '', text: '🙈' };
    const m = S.marks?.[id];
    return m ? { cls: '', text: m } : { cls: 'ini', text: [...(S.names?.[id] ?? h.w[0] ?? '?')][0] ?? '?' };
  };
  old.forEach((h, k) => {
    const g = GAMES[h.g];
    if (!g) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hist-card' + (S.histPick === k ? ' on' : '') + (fresh && k === old.length - 1 ? ' fresh' : '');
    const bd = badge(h);
    b.innerHTML = `<span class="hist-ic" aria-hidden="true">${g.icon}</span><span class="hist-win ${bd.cls}"></span><span class="hist-n">${k + 1}</span>`;
    b.querySelector('.hist-win').textContent = bd.text; // マーク・名前は外から来た文字なので textContent
    b.setAttribute('aria-label', `${k + 1}回目 ${g.name}・${h.w.length ? historyNames(h).join('・') + 'の勝ち' : '引き分け'}`);
    b.onclick = () => { S.histPick = S.histPick === k ? undefined : k; render(); };
    strip.append(b);
  });
  wrap.append(strip);
  const h = old[S.histPick];
  if (h && GAMES[h.g]) {
    const pop = document.createElement('div');
    pop.className = 'hist-pop';
    const head = document.createElement('b');
    head.textContent = `${S.histPick + 1}回目 ${GAMES[h.g].icon} ${GAMES[h.g].name}`;
    const win = document.createElement('span');
    win.textContent = h.w.length ? `👑 勝ち: ${historyNames(h).join('・')}` : '引き分け';
    pop.append(head, win);
    if (Array.isArray(h.p) && h.p.length) {
      const ps = document.createElement('span');
      ps.textContent = `対局した人: ${h.p.map(who).join('・')}`;
      pop.append(ps);
    }
    wrap.append(pop);
  }
  // 最初と札が足されたときだけ右端（新しい札）へ送り、ほかの描き直し（札を押した など）では送った位置のまま（2026-12-04 の Codex の点検。前は押した古い札が画面外へ戻った）
  strip.addEventListener('scroll', () => { S.histX = strip.scrollLeft; }, { passive: true });
  const keepX = fresh || S.histX === undefined ? null : S.histX;
  requestAnimationFrame(() => { strip.scrollLeft = keepX ?? strip.scrollWidth; });
  return wrap;
}

/* ---------- 準備OK（2026-10-07 本人の決定）: 待合室で、部屋に入った人が「準備OK」を押す。ホストの画面にだれが準備できたかが出る ---------- */
// Claude の判断: ホスト以外の部屋の人（観戦の人も）が押せる。ホストは「始める」を押す人なので数えない。
// 2026-11-16 本人の依頼（「他のプレイヤーの準備OKを押させてから開始する」。room.md）: 待つ人（readyNeed）の準備OK がそろうまで、ホストの「始める」は押せない。
//   待つのは、いま始めたら対局する人（カードなどは lineup の humans、盤のゲームは pick の人）だけ。ホスト・観戦の人・CPU・合図が届いていない人（alive でない）は待たない。
// 待合室ごと（S.round）に数え直す: ゲームを変える・対局を始めると round が進むので、前の準備OK は消える。
// ゲストは type: 'ready' を送り、ホストが S.ready（{ round, ids }）に集めて state で送る。全員そろったら、ホストの「始める」が目立つ。
function readyIds() {
  return S.ready?.round === S.round ? S.ready.ids.filter((id) => S.members.includes(id) && id !== S.members[0]) : [];
}
function readyNeed(game = GAMES[S.gameId]) {
  if (S.und) return []; // 遊びが決まるまでは、準備OK を待たない
  const players = game.multi ? lineup(game).humans : boardPick().filter((v) => v !== 'cpu');
  return players.filter((id) => id !== S.members[0] && alive(id));
}
const readyDone = (game = GAMES[S.gameId]) => { const ok = readyIds(); return readyNeed(game).every((id) => ok.includes(id)); };
// 待つ人がいて、全員がそろった（「始める」を目立たせる・一言出す）
const allReady = (game = GAMES[S.gameId]) => readyNeed(game).length > 0 && readyDone(game);
function setReady(id, on) {
  const was = allReady();
  const ids = readyIds().filter((x) => x !== id);
  if (on) ids.push(id);
  S.ready = { round: S.round, ids };
  saveRoom();
  if (S.isHost && !was && allReady()) { toast('✋ 全員の準備ができました！'); play('allready'); }
}
// 待合室の音（2026-12-10 本人の選択。room.md「UI・UX の30回目」の3）: 待合室にいる間だけ、人が入った・出た（みんな）・遊ぶ人の準備OK が全員そろった（ホストだけ。setReady）・
// 遊びの抽選で決まった（みんな。drawnToast）で短い音。対局中は鳴らさない。大きさは「効果音」の棒に従う（play が掛ける）。
// Claude の判断: 入った・出たは部屋の人の並び（members）の前と後を比べる（ホストは acceptMember・bye・doKick、ゲストは adoptState のあと）。
//   前も後も待合室のときだけ鳴らす（対局の間に出入りした分を、待合室へ戻ったときに鳴らさない）。自分が入った・出たときは鳴らさない。
//   入った人と出た人が同時なら入り直し（replaceMember。同じ人が新しい id になる）なので鳴らさない。抽選の「ほかの遊び」で引き直したときも鳴らさない
function lobbyChime(before, wasLobby = true) {
  if (S?.mode !== 'online' || !wasLobby || S.order || !before.includes(S.myId) || !S.members.includes(S.myId)) return;
  const came = S.members.some((id) => !before.includes(id));
  const went = before.some((id) => !S.members.includes(id));
  if (came && !went) play('join');
  else if (went && !came) {
    play('leave');
    // 準備OK を押していない人が出て、残った人の準備がそろったときも、ホストにそろった音（setReady と同じ。2026-12-15 の Codex の点検）
    if (S.isHost) {
      const now = S.members;
      S.members = before;
      const was = allReady();
      S.members = now;
      if (!was && allReady()) { toast('✋ 全員の準備ができました！'); play('allready'); }
    }
  }
}
// 「始める」を画面の下に固定（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 待合室で、ホストの「始める」・ゲストの「準備OK」を
// 画面の下に留める（#dock は position: sticky。スマホでは「始める」が詳細設定の下、2画面ほど下にあった）。準備OK の人数も一緒に出す（待つ人がいるときだけ）。
// Claude の判断: 留めるのはこのボタン1つだけ（CPU を増やす・ゲームを変える などは今の場所のまま。留める段が大きいと盤や一覧が隠れるため）。
// 待合室の中にあった「✋ 準備OK 2/3人: …」の行は 2026-11-22 本人の依頼でやめた。まだの人の名前は、この人数の札の title（PC で上にのせると出る）にだけ残した
function lobbyDock(btn) {
  const dock = el('dock');
  const others = readyNeed();
  const parts = [];
  if (others.length) {
    const okIds = readyIds().filter((id) => others.includes(id));
    const ok = okIds.length;
    const wait = others.filter((id) => !okIds.includes(id));
    const p = document.createElement('span');
    p.className = 'dock-ready' + (ok === others.length ? ' all' : '');
    p.textContent = `✋ ${ok}/${others.length}人`;
    p.title = `準備OK ${ok}/${others.length}人` + (wait.length ? `（まだ: ${wait.map(nameOf).join('・')}）` : '');
    parts.push(p);
    if (wait.length && (S.isHost || okIds.includes(S.myId))) parts.push(nudgeButton(wait));
    // 全員そろったらゲストもホストをせかせる（2026-12-02 本人の選択。room.md「UI・UX の19回目」）: 待つ人がみな準備OK なのにホストが始めないとき、準備OK を押した人に「📣 始めよう」
    else if (!wait.length && !S.isHost && okIds.includes(S.myId) && alive(S.members[0])) parts.push(nudgeButton([S.members[0]], true));
  }
  // ひとりの間は、ここに「招待する」（2026-12-22 本人の選択。room.md「UI・UX の38回目」の10）: 部屋に自分しかいない間は、友だちを呼ぶのを親指の届くこの段の主役にし、「始める」は横に控えめに置く。
  // だれか入ったら部屋の帯の右の「招待する」に戻る（renderRoomBar）。まわりの光る輪も前と同じ（ひとりの間だけ。2026-12-06）
  if (aloneHost()) {
    const inv = makeButton('招待する', invite);
    inv.classList.add('dock-inv');
    btn.classList.replace('primary', 'secondary');
    parts.push(inv);
  }
  parts.push(btn);
  dock.replaceChildren(...parts);
  dock.hidden = false;
  if (!readyIds().includes(S.myId)) shake(btn); // 催促の揺れの続き
}
const aloneHost = () => S.isHost && S.members.length === 1 && inLobby();
// 準備OK の催促（2026-11-22 本人の依頼「待機室、準備待ちの時催促を送れるようにする」。形は Claude の判断）:
//   下に留めた段の人数の札の横に「📣 せかす」を出す。押せるのは、ホストと、もう準備OK を押した人（自分がまだなのに人をせかさないように）。
//   まだの人（readyNeed のうち準備OK でない人）の id を type: 'nudge' で送る。受け取ったまだの人の画面では、「番が来た」と同じ音と振動を鳴らし、
//   「📣 ○○が準備OKを待っています」を出して、自分の「準備OK」を揺らす。同じ人からの催促は10秒に1回まで（送る側のボタンも10秒押せない）。
const NUDGE_MS = 10000;
let nudgeAt = 0; // 自分が最後に催促した時刻
const nudgeGot = new Map(); // 催促した人 → 最後に受け取った時刻
// toHost: ゲストがホストに「始めよう」を送る（2026-12-02）。送る形は同じ（ids にホストの id）で、受け取ったホストの画面で言葉と揺らす物を変える
function nudgeButton(wait, toHost = false) {
  const b = makeButton(toHost ? '📣 始めよう' : '📣 せかす', () => {
    if (Date.now() - nudgeAt < NUDGE_MS) return;
    nudgeAt = Date.now();
    send({ type: 'nudge', ids: wait, round: S.round });
    toast(toHost ? `📣 ${nameOf(wait[0])}に「始めよう」と知らせました` : `📣 ${wait.map(nameOf).join('・')}に知らせました`);
    b.disabled = true;
    setTimeout(() => { if (b.isConnected) b.disabled = false; }, NUDGE_MS);
  }, 'secondary dock-nudge');
  b.disabled = Date.now() - nudgeAt < NUDGE_MS;
  // 押せない間に作り直したボタンも10秒たったら押せるようにする（ほかの人の準備OKで段が作り直されると、前のボタンのタイマーしか無かった。2026-11-24 の Codex の点検）
  if (b.disabled) setTimeout(() => { if (b.isConnected) b.disabled = false; }, NUDGE_MS - (Date.now() - nudgeAt));
  b.title = toHost ? `部屋を作った人（${nameOf(wait[0])}）に、始めるよう知らせる` : `まだの人（${wait.map(nameOf).join('・')}）に、準備OK を押すよう知らせる`;
  return b;
}
function onNudge(msg) {
  if (!Array.isArray(msg.ids) || !msg.ids.includes(S.myId) || msg.round !== S.round || S.order || !S.members.includes(msg.from)) return;
  if (readyIds().includes(S.myId)) return;
  const last = nudgeGot.get(msg.from) ?? 0;
  if (Date.now() - last < NUDGE_MS - 500) return;
  nudgeGot.set(msg.from, Date.now());
  play('turn');
  haptic('turn');
  if (S.isHost) { // ゲストからの「始めよう」（2026-12-02）: 「始める」を揺らす
    toast(`📣 ${nameOf(msg.from)}が始めるのを待っています`, msg.from);
    const go = [...el('dock').querySelectorAll('.btn')].find((x) => x.textContent === '始める');
    shakeAt = Date.now();
    if (go) shake(go);
    return;
  }
  toast(`📣 ${nameOf(msg.from)}が準備OKを待っています`, msg.from);
  const btn = [...el('dock').querySelectorAll('.btn')].find((x) => x.textContent === '✋ 準備OK');
  shakeAt = Date.now();
  if (btn) shake(btn);
}
// 揺れている間に段が作り直されても（ほかの人の準備OK など）、作り直したボタンを続きから揺らす（lobbyDock。2027-01-01。前は揺れが途中で消えた）
const SHAKE_MS = 1350; // style.css の .btn.nudged の長さ（0.45秒を3回）
let shakeAt = 0;
function shake(b) {
  const age = Date.now() - shakeAt;
  if (age >= SHAKE_MS || lessMotion()) return;
  b.classList.remove('nudged');
  void b.offsetWidth;
  b.style.animationDelay = `-${age}ms`;
  b.classList.add('nudged');
  setTimeout(() => { b.classList.remove('nudged'); b.style.animationDelay = ''; }, SHAKE_MS - age); // 揺れ終わったら、まわりの輪・光りに戻す
}
function readyButton() {
  const on = readyIds().includes(S.myId);
  const b = makeButton(on ? '準備をやめる' : '✋ 準備OK', () => {
    setReady(S.myId, !on);
    send({ type: 'ready', on: !on, round: S.round });
    render();
  }, on ? 'secondary' : 'primary');
  // 押すまで「✋ 準備OK」のまわりに輪が広がる（2026-12-07。UI・UX の26回目の4。ひとりの間の「招待する」と同じ光り方）。待たれていない人（観戦）のボタンは光らせない
  if (!on && readyNeed().includes(S.myId)) b.classList.add('ready-ring');
  return b;
}

/* ---------- 自分から観戦に回る（2026-11-13 便利機能の1回目。本人の選択。room.md） ---------- */
// 部屋のだれでも、自分で「👀 次は見るだけ」を付け外しできる。ホストが観戦に回す（S.bench）のと同じ扱いなので、全部のゲームで効き、ホストが席に選び直したら外れる。
// ゲストは type: 'rest' を送り、ホストが S.bench を直して state で送る。いまの対局はそのまま打ち、次の対局から観戦になる。
// Claude の判断: 待合室と結果の画面に出す（部屋に自分しかいないときは出さない。観戦に回ったまま1人になったときは、戻れるように出す）。勝ち残りで勝った人が付けたら、次は待っている人と交代する（stayNext）。
// 待合室の切り替えは名前の札へ（2026-12-22 本人の選択。room.md「UI・UX の38回目」の8）: 待合室では、自分の名前の札に「👀 次は見る／🙋 次は遊ぶ」、部屋を作った人が友だちの札を押すと
//   「👀 観戦へ／🙋 対局へ」（カードなど人数の決まらないゲームだけ。盤のゲームは席の枠で選ぶ）。どちらも openProfile。前は待合室のいちばん下のボタンと「👀 観戦に回す人を選ぶ」の欄だった。
//   Claude の判断: 自分が観戦に回っている間だけ、戻る「🙋 次は遊ぶ」のボタンを待合室のいちばん下に残す（名前を押せば戻れると気づけないと、戻れなくなるため）。結果の画面のボタンは今のまま
function setRest(id, on) {
  S.bench = on ? [...new Set([...(S.bench ?? []), id])] : (S.bench ?? []).filter((x) => x !== id);
  saveRoom();
  if (S.isHost) sendState();
}
function restSelf(on) {
  setRest(S.myId, on);
  if (!S.isHost) send({ type: 'rest', on });
  render();
}
function restButton() {
  const on = !!S.bench?.includes(S.myId);
  const b = makeButton(on ? '🙋 次は遊ぶ' : '👀 次は見るだけ', () => restSelf(!on), 'ghost small');
  b.setAttribute('aria-pressed', String(on));
  b.title = on ? '次の対局から遊ぶ側に戻ります' : '次の対局から観戦します（いまの対局はそのまま）';
  return b;
}
const restable = () => S?.mode === 'online' && S.members.length > 1;

/* ---------- 次のゲームの投票（2026-10-07 本人の決定）: 待合室で、遊びたいゲームに1人1票入れる。決めるのは今までどおりホスト ---------- */
// Claude の判断: 投票するのはホスト以外（ホストは「ゲームを変える」で決める人なので）。票は変えられ、「えらばない」で取り消せる。
// ゲストは type: 'vote' を送り、ホストが S.votes（人の id → ゲームの id）に集めて state で送る。部屋を出た人の票は数えない。
// そのゲームに切り替えたら、そのゲームへの票は消す（かなったので）。ほかのゲームへの票は残る。ホストの「ゲームを変える」の小窓の札に票の数が出る。
function voteCounts() {
  const n = {};
  for (const [id, g] of Object.entries(S.votes ?? {})) {
    if (id !== S.members[0] && S.members.includes(id) && GAMES[g]?.ready) n[g] = (n[g] ?? 0) + 1;
  }
  return n;
}
function setVote(id, g) {
  const now = { ...(S.votes ?? {}) };
  if (GAMES[g]?.ready) now[id] = g; else delete now[id];
  S.votes = now;
  saveRoom();
}
// 2026-11-03 本人の依頼「遊びたいゲーム欄を見やすく。図解など」: 選ぶ欄（select）をやめ、ゲームの絵と名前の札を並べて押す形にした（Claude の判断）。
//   票の入ったゲームは、大きめの札で票の数と一緒に並べる（ホストが押すとそのゲームに替わる）。
// 投票を小窓で（2026-12-28 本人の選択。room.md「UI・UX の40回目」の6）: ゲストは「🗳 投票」（いまのゲームの札の下。lobbyPickRow）で、部屋を作った人の「ゲームを変える」と同じ小窓
//   （openGamePicker(true)）を開き、札を押すと1票（同じ札をもう一度押すと取り消し）。前は、開くと147枚の札が待合室の下へ 4,168px 続く欄だった（さがす欄も無かった）。
function votedTiles() {
  const n = voteCounts();
  // 0票になったゲームの印の覚えを忘れる（ホストの画面は0票の札を描かないので voteTile の消し方が通らず、最後の1票を取り消して入れ直すと印が落ちてこなかった。2026-12-02 の Codex の点検）
  for (const k of voterSeen.keys()) if (k.startsWith('vote:') && !n[k.slice(k.lastIndexOf(':') + 1)]) voterSeen.delete(k);
  const ids = Object.keys(n).sort((a, b) => n[b] - n[a] || gameOrder().indexOf(a) - gameOrder().indexOf(b));
  if (!ids.length) return null;
  const box = document.createElement('div');
  box.className = 'vote-top';
  const head = document.createElement('p');
  head.className = 'lobby-vote';
  head.textContent = S.isHost ? `🗳 みんなが遊びたいゲーム（押すとそのゲームに${S.und ? '決まり' : '替わり'}ます）` : '🗳 みんなが遊びたいゲーム';
  const list = document.createElement('div');
  list.className = 'vote-tiles';
  for (const g of ids) {
    const t = voteTile(g, n[g]);
    // 日替わりの遊び（unlock.js）: 投票のあとにホストの開けた遊びが閉じた（0時をまたいだ など）ときは、替えずに開け方の小窓を出す
    if (S.isHost) t.onclick = () => { if (!roomOpen(g)) openGameSheet(g, { room: true }); else { const mark = roomMark(); askYesNo({ title: `${GAMES[g].name} に${S.und ? '決めますか' : '替えますか'}？`, yes: S.und ? '決める' : '替える' }).then((ok) => { if (ok && sameRoom(mark) && S.isHost) newRound(g, { lobby: true }); }); } };
    else t.onclick = () => castVote(g);
    list.append(t);
  }
  box.append(head, list);
  return box;
}
function voteTile(g, count) {
  const t = document.createElement('button');
  t.type = 'button';
  t.className = 'vote-tile' + (S.votes?.[S.myId] === g && !S.isHost ? ' mine' : '');
  t.dataset.peek = g; // 長押しで遊び方の図（2026-12-10。UI・UX の30回目の2）
  t.innerHTML = `<span class="vote-icon" aria-hidden="true">${GAMES[g].icon ?? ''}</span><span class="vote-name">${esc(GAMES[g].name)}</span><span class="vote-count">${count}票</span>`;
  t.append(voterMarks('vote', g, Object.entries(S.votes ?? {}).filter(([id, v]) => v === g && id !== S.members[0] && S.members.includes(id)).map(([id]) => id)));
  return t;
}

/* ---------- 抽選と投票の札に選んだ人の印（2026-12-01 本人の選択。room.md「UI・UX の17回目」） ---------- */
// 選んだ人のマーク（ホームで選ぶ絵文字）を札に並べる。マークを選んでいない人は名前の1文字目を丸に入れる（本人の選択）。「この人を隠す」の人は 🙈。
// 新しく乗った印（その札で初めて見た「人の id と選んだもの」）は上から落ちてくる。選び直すと前の札から消え、新しい札に落ちてくる。
// Claude の判断: 落ちる動きの経過を覚えて、描き直しても続きから動かす（待合室は何度も描き直すため）。並びは選んだ順でなく部屋の人の順（毎回同じ所に出る）。
const VOTER_FX_MS = 450;
const voterSeen = new Map(); // 'vote|draw:人の id:選んだもの' → 初めて見た時刻
function voterMark(id) {
  const s = document.createElement('span');
  s.className = 'voter';
  const mark = S.marks?.[id];
  if (S.hidden?.includes(id)) s.textContent = '🙈';
  else if (MARKS.includes(mark) && mark) s.textContent = mark;
  else {
    s.classList.add('initial');
    s.textContent = [...(S.names?.[id] ? mask(S.names[id]) : 'ゲスト').trim()][0] ?? '？';
  }
  s.title = id === S.myId ? 'あなた' : nameOf(id);
  return s;
}
function voterMarks(ctx, choice, ids) {
  const box = document.createElement('span');
  box.className = 'voters';
  box.setAttribute('aria-label', '選んだ人: ' + ids.map((id) => (id === S.myId ? 'あなた' : nameOf(id))).join('・'));
  const now = Date.now();
  for (const id of S.members.filter((x) => ids.includes(x))) {
    const key = `${ctx}:${id}:${choice}`;
    if (!voterSeen.has(key)) voterSeen.set(key, now);
    const m = voterMark(id);
    const age = now - voterSeen.get(key);
    if (age < VOTER_FX_MS && !lessMotion()) { m.classList.add('voter-in'); m.style.setProperty('--age', `${age}ms`); }
    box.append(m);
  }
  // 選び直した人の前の印は忘れる（また同じものを選んだら、もう一度落ちてくるように）
  // 1人が選べるのは1つなので、この札に乗った人のほかの札の覚えも忘れる（選んだ人が0になった札は描かれず、上の消し方が通らない。
  // 前は A→B→A と選び直すと、2回目の A の印が落ちてこなかった。2026-12-01 の Codex の点検）
  for (const k of voterSeen.keys()) {
    const [c, id, ch] = k.split(':');
    if (c === ctx && ch === choice && !ids.includes(id)) voterSeen.delete(k);
    if (c === ctx && ch !== choice && ids.includes(id)) voterSeen.delete(k);
  }
  return box;
}
function castVote(g) {
  const v = S.votes?.[S.myId] === g ? null : g; // 同じゲームをもう一度押すと取り消し
  setVote(S.myId, v);
  send({ type: 'vote', g: v });
  toast(v ? `🗳 ${GAMES[v].name} に投票しました` : '投票を取り消しました');
  render();
}
// 「🗳 投票」のボタン（ゲストだけ）。いま票を入れているかは、小窓の札の枠と待合室の札の枠で見せる
function voteButton() {
  const b = makeButton('🗳 投票', () => openGamePicker(true), 'secondary');
  b.classList.add('lg-vote');
  b.setAttribute('aria-label', '遊びたいゲームに投票');
  return b;
}
// 小窓で選んだゲームに投票する
function voteFor(id) {
  closeInvite();
  if (!S || S.mode !== 'online' || S.isHost || id === gameNow()) return; // 小窓を開けている間に、そのゲームへ替わった
  if (!roomOpen(id)) { toast('🔒 ホストが開けていない遊びです'); return; } // 日替わりの遊び（unlock.js）
  castVote(id);
}

/* ---------- 遊びの抽選（2026-11-04 本人の依頼）: 待合室で、ゲームの候補5つと「ほかの遊び」の6つからみんなで選ぶ ---------- */
// 本人の決定: 部屋のだれでも始められる。候補は、この部屋の新しい10回の対局（📜 この部屋の対局。同じゲームを続けて遊んだ回もそれぞれ1回）に出たゲームを除いた全ゲームから5つ
//   （2026-11-16 本人の依頼で「直近に遊んだ5種類を除いて3つ」から変えた。room.md）。
//   みんなが6つから1つ選び、全員が選ぶか DRAW_MS（20秒）たったら、いちばん多いものに決まる（同じ数ならその中からくじ）。「ほかの遊び」に決まったら自動で引き直す。
// Claude の判断: いまの人数で遊べないゲームも外す（ゲームのルーレットと同じ決まり。いまのゲームは外さない）。引き直しでは、その抽選で前に出たゲームも外す
//   （残りが5つに満たなければ、いま出ていた5つだけ外す）。だれも選ばずに時間切れのときは、5つのゲームからくじ（「ほかの遊び」も入れると、だれもいないまま引き直しが続くため）。
//   決まるまでは選び直せる。CPU は選ばない。「全員」は合図が届いている人だけで数える（抜けたまま部屋に名前が残っている人を20秒待たないように）。
//   抽選するのも数えるのもホストの端末（S.draw = { n, by, re, opts, votes: 人の id → ゲームの id か 'other', seen }。state で送る）。ゲストは type: 'drawStart'・'drawVote' を送る。
//   決まったら、ホストが type: 'drawn' を送りっぱなしにして全員に一言出す。対局が始まる・ゲームが替わる（startRound・newRound）と抽選は消える。
//   残りの秒数は、もう一回の OK と同じく各端末が見たときから数える（端末ごとに少しずれる。決めるのはホストの時計）。
const DRAW_MS = 20000;
const DRAW_RECENT = 10; // 除く対局の回数（種類の数ではない）
const DRAW_PICK = 5; // 引くゲームの数（これに「ほかの遊び」が1つ付く）
const DRAW_OTHER = 'other';
// 新しい DRAW_RECENT 回の対局に出たゲーム（S.history は新しい順）
const recentGames = () => [...new Set((S.history ?? []).slice(0, DRAW_RECENT).map((h) => h.g))];
// 投票した遊びは必ず抽選に出る（2026-12-29 本人の選択。room.md「UI・UX の42回目」の6）: 「🗳 投票」の票の多い順に DRAW_VOTED 枚まで先に入れ、残りをいままでどおりくじで引く。
// 札の角に「🗳 2」（drawPanel）。前は、票を入れた遊びも148本からのくじで、出る割合は 3.4% だった。
// Claude の判断: 直近10回に遊んだ遊びでも、票があれば出す。同じ票の数ならくじ。引き直しでは、その抽選で前に出たものは票があっても出さない（同じ札ばかりにならないように）
const DRAW_VOTED = 3;
// 候補を DRAW_PICK まで引く（skip = その抽選で前に出たゲーム）
function drawOpts(skip = []) {
  const recent = recentGames();
  const can = (id) => playableNow(GAMES[id]) && roomOpen(id);
  const votes = voteCounts();
  const voted = Object.keys(votes).filter((id) => can(id) && !skip.includes(id)).map((id) => [id, votes[id] + Math.random()]).sort((a, b) => b[1] - a[1]).slice(0, DRAW_VOTED).map(([id]) => id);
  const need = DRAW_PICK - voted.length;
  const pool = GAME_ORDER.filter((id) => can(id) && !recent.includes(id) && !voted.includes(id));
  let list = pool.filter((id) => !skip.includes(id));
  if (list.length < need) list = pool.filter((id) => !skip.slice(-DRAW_PICK).includes(id));
  if (list.length < need) list = pool;
  list = list.slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return [...voted, ...list.slice(0, need)];
}
const drawNeed = () => S.members.filter(alive);
const drawValid = (d, c) => c === DRAW_OTHER || d.opts.includes(c);
const drawVotes = () => (S.draw ? Object.fromEntries(Object.entries(S.draw.votes ?? {}).filter(([id, c]) => S.members.includes(id) && drawValid(S.draw, c))) : {});
// ホストだけ。by = 抽選を始めた人。redraw = 「ほかの遊び」に決まって引き直す
function startDraw(by, redraw = false) {
  if (!S.isHost || S.mode !== 'online' || S.order) return;
  const seen = redraw ? S.draw?.seen ?? [] : [];
  const opts = drawOpts(seen);
  if (!opts.length) { S.draw = null; toast('いまの人数で遊べるゲームがありません'); render(); return; }
  S.draw = { n: Date.now(), by, re: redraw, opts, votes: {}, seen: [...seen, ...opts] };
  saveRoom();
  sendState();
  render();
}
function onDrawVote(id, n, c) {
  const d = S.draw;
  if (!S.isHost || !d || d.n !== n || !S.members.includes(id) || !drawValid(d, c)) return;
  S.draw = { ...d, votes: { ...d.votes, [id]: c } };
  saveRoom();
  sendState();
  checkDraw();
}
function chooseDraw(c) {
  const d = S.draw;
  if (!d || drawVotes()[S.myId] === c) return;
  if (S.isHost) { onDrawVote(S.myId, d.n, c); render(); return; }
  S.draw = { ...d, votes: { ...d.votes, [S.myId]: c } }; // 先に自分の画面に出す（ホストからの state で置き換わる）
  send({ type: 'drawVote', n: d.n, c });
  render();
}
// ホストだけ。全員が選んだらすぐ、時間切れなら票で決める（抽選の画面を描くたびと、時間切れのときに見る）
function checkDraw() {
  const d = S?.draw;
  if (!S?.isHost || S.mode !== 'online' || !d || S.order) return;
  if (S.drawKey !== d.n) {
    S.drawKey = d.n;
    S.drawStart = Date.now();
    clearTimeout(S.drawTimer);
    const session = S;
    S.drawTimer = setTimeout(() => { if (S === session) checkDraw(); }, DRAW_MS + 50);
  }
  const votes = drawVotes();
  if (!drawNeed().every((id) => votes[id]) && Date.now() - S.drawStart < DRAW_MS) return;
  setTimeout(() => { if (S?.draw?.n === d.n) finishDraw(); }, 0);
}
function finishDraw() {
  const d = S.draw;
  const votes = Object.values(drawVotes());
  const count = (c) => votes.filter((v) => v === c).length;
  const choices = votes.length ? [...d.opts, DRAW_OTHER] : d.opts;
  const top = Math.max(...choices.map(count));
  const tied = choices.filter((c) => count(c) === top);
  const win = tied[Math.floor(Math.random() * tied.length)];
  const tie = tied.length > 1 && votes.length > 0;
  send({ type: 'drawn', g: win, tie });
  drawnToast(win, tie);
  if (win === DRAW_OTHER) { startDraw(d.by, true); return; }
  // 抽選で札を選んだ人は、そのまま準備OK にする（2026-12-28 本人の選択。UI・UX の40回目の9）。選ばなかった人は今までどおり自分で押す。
  // Claude の判断: 決まった音（drawn）と重なるので、「全員の準備ができました」の音と一言は出さない（「始める」は光る）
  const ready = Object.keys(drawVotes()).filter((id) => id !== S.members[0]);
  if (win !== gameNow()) { S.ready = { round: S.round + 1, ids: ready }; newRound(win, { lobby: true }); return; } // 抽選は newRound が消す
  S.ready = { round: S.round, ids: [...new Set([...readyIds(), ...ready])] };
  S.draw = null;
  saveRoom();
  sendState();
  render();
}
// 同じ知らせを2回出さない（2026-12-22 本人の選択。room.md「UI・UX の38回目」の11）: 抽選（すぐ決めるも）で遊びが替わるときは、上から下りてくる帯（gameChangeFx）が「に決まりました」と言うので、
// 下のお知らせは出さない。Claude の判断: 帯が出ないとき（いまと同じ遊びに決まった）だけ、今までどおり下のお知らせで言う。
// ゲストには drawn（決まった知らせ）と state（遊びが替わる）が別々に届くので、どちらが先でもよいように、決まったことを lastDrawn に、帯を出したことを lastBanner に覚えて見比べる
const DRAWN_MS = 3000;
let lastDrawn = null; // { g: ゲームの id, tie: 同じ票だったか, at }
function drawnText(d) { return d.tie ? 'に決まりました（同じ票のくじ）' : 'に決まりました'; }
function drawnToast(g, tie) {
  if (g === DRAW_OTHER) { toast(`🔄 「ほかの遊び」に決まったので、引き直しました${tie ? '（同じ票の中からくじ）' : ''}`); return; }
  lastDrawn = { g, tie, at: Date.now() };
  if (g === gameNow()) {
    if (lastBanner?.g === g && Date.now() - lastBanner.at < DRAWN_MS) lastBanner.said.textContent = drawnText(lastDrawn); // もう帯が出ている（state が先に届いた）
    else toast(`🎰 ${GAMES[g].name} ${drawnText(lastDrawn)}`);
  }
  if (!S.order) play('drawn'); // 待合室の音（lobbyChime の上）。対局が先に始まっていたら鳴らさない（2026-12-15 の Codex の点検）
}
function onDrawn(msg) {
  if (S.isHost || !S.members.length || msg.from !== S.members[0]) return;
  if (msg.g === DRAW_OTHER || GAMES[msg.g]?.ready) drawnToast(msg.g, msg.tie === true);
}
// 待合室の抽選の欄（抽選の間だけ。5つのゲームと「ほかの遊び」の6つの札）
// 図で選ぶ（2026-12-22 本人の選択。room.md「UI・UX の38回目」の9）: 札の説明の文を遊び方の図の1枚（ゲームの drawFig。howto-fig.js の DRAW_FIG）に、「残り ◯秒」を縮んでいく帯に、
// 「まだ: ◯◯」の名前を印（voterMark）に替え、選び方の説明の2行はやめた。長く押すと今までどおり図が全部見られる（data-peek）。
// Claude の判断: 帯は自分の画面に出てからの時間で縮め（決めるのは今までどおりホストの時計）、描き直しても続きから縮む（animation-delay）。図は札のマスに収まるように縮める（fitFigs）
function drawPanel() {
  if (S.mode !== 'online' || S.order) return null;
  const d = S.draw;
  // 抽選の前の「🎰 遊びの抽選」の段は 2026-12-10 にやめた（いまのゲームの札の「🎰 抽選」。lobbyPickRow）
  if (!d) return null;
  checkDraw();
  const votes = drawVotes();
  const asked = voteCounts(); // 「🗳 投票」の票（drawOpts の上）
  S.drawSeen ??= {};
  S.drawSeen[d.n] ??= Date.now();
  const box = document.createElement('div');
  box.className = 'draw-box';
  box.innerHTML = `<p class="draw-head">🎰 遊びの抽選</p><div class="dz-time" role="img" aria-label="${DRAW_MS / 1000}秒で、いちばん多いものに決まります"><i style="animation-duration:${DRAW_MS}ms;animation-delay:-${Date.now() - S.drawSeen[d.n]}ms"></i></div>`;
  const list = document.createElement('div');
  list.className = 'draw-tiles';
  for (const c of [...d.opts, DRAW_OTHER]) {
    const other = c === DRAW_OTHER;
    const ids = Object.keys(votes).filter((id) => votes[id] === c);
    const t = document.createElement('button');
    t.type = 'button';
    t.className = 'vote-tile' + (votes[S.myId] === c ? ' mine' : '');
    t.innerHTML = `<span class="dz-nm">${other ? '' : `<i aria-hidden="true">${GAMES[c].icon ?? ''}</i>`}<b>${other ? 'ほかの遊び' : esc(GAMES[c].name)}</b></span>`;
    t.append(other ? Object.assign(document.createElement('span'), { className: 'dz-fig ic', textContent: '🔄' }) : drawFig(c));
    if (!other && lenText(c)) t.insertAdjacentHTML('beforeend', `<span class="vote-len">⏱ ${lenText(c)}</span>`); // 「⏱ 約◯分」（2026-12-10）
    if (!other && asked[c]) t.insertAdjacentHTML('beforeend', `<span class="tile-vote" title="投票${asked[c]}">🗳 ${asked[c]}</span>`);
    if (ids.length) t.append(voterMarks(`draw${d.n}`, c, ids));
    t.onclick = () => chooseDraw(c);
    if (!other) t.dataset.peek = c; // 長押しで遊び方の図（2026-12-10。UI・UX の30回目の2）
    list.append(t);
  }
  const wait = drawNeed().filter((id) => !votes[id]);
  const line = document.createElement('p');
  line.className = 'draw-wait';
  if (wait.length) {
    line.append('まだ ', ...wait.map(voterMark));
    line.setAttribute('aria-label', `まだ選んでいない人: ${wait.map((id) => (id === S.myId ? 'あなた' : nameOf(id))).join('・')}`);
  }
  box.append(list, line);
  requestAnimationFrame(() => fitFigs(box)); // 描き直しが済んでから測る
  // 抽選の小窓（2026-11-22 本人の依頼「だれかが遊びの抽選を押したらポップアップ表示」）: 抽選の間は、この欄を全員の画面の真ん中に小窓で出す（syncDrawPop）。
  // Claude の判断: 「閉じる」で待合室の中の欄に戻せる（その抽選の間だけ。次の抽選ではまた小窓で出る）。閉じた人には今までどおり待合室の中に出す
  if (S.drawHide !== d.n) {
    const close = makeButton('✕ 閉じる', () => { S.drawHide = d.n; render(); }, 'ghost small');
    close.classList.add('draw-close');
    box.prepend(close);
    drawPopBox = box;
  }
  return drawPopBox === box ? null : box;
}
// 札の中の図。図の無いゲームは絵だけ
function drawFig(id) {
  const f = GAMES[id].drawFig;
  const slot = document.createElement('span');
  slot.className = 'dz-fig';
  slot.setAttribute('aria-hidden', 'true');
  if (f) slot.append(howtoFigs([f]).querySelector('.hf-grid'));
  else { slot.classList.add('ic'); slot.textContent = GAMES[id].icon ?? ''; }
  return slot;
}
function fitFigs(box) {
  for (const g of box.querySelectorAll('.dz-fig > .hf-grid')) {
    const slot = g.parentElement;
    const k = Math.min(1, slot.clientWidth / g.offsetWidth, slot.clientHeight / g.offsetHeight);
    if (k < 1) g.style.zoom = String(Math.floor(k * 100) / 100);
  }
}
// 抽選の小窓を出す・中身を差し替える・消す（render が描き直しのあとに毎回呼ぶ）。小窓は抽選1回につき1つを使い回し、
// 描き直しでは中身だけ替える（毎回作り直すと、出てくる動きが描き直しのたびに繰り返される）
let drawPopBox = null;
let drawPopEl = null;
function syncDrawPop() {
  const box = drawPopBox;
  drawPopBox = null;
  const d = S?.draw;
  if (!box || !d) { // この描き直しで待合室の抽選の欄を作らなかった（決まった・対局が始まった・部屋を出た）
    if (drawPopEl) { dropPop(drawPopEl); drawPopEl = null; }
    return;
  }
  if (!drawPopEl || drawPopEl.dataset.n !== String(d.n) || !drawPopEl.isConnected) {
    if (drawPopEl) dropPop(drawPopEl);
    drawPopEl = document.createElement('div');
    drawPopEl.className = 'invite-pop draw-pop';
    drawPopEl.dataset.n = String(d.n);
    drawPopEl.setAttribute('role', 'dialog');
    drawPopEl.setAttribute('aria-label', '遊びの抽選');
    drawPopEl.onclick = (e) => { if (e.target === drawPopEl) { S.drawHide = d.n; render(); } };
    document.body.insertBefore(drawPopEl, document.querySelector('body > .award-pop:not(.closing)')); // 表彰・お開きの小窓が出ていれば、その下に出す（無ければいちばん上）
  } else drawPopEl.classList.add('steady'); // 2回目からは中身だけ替え、出てくる動きをしない
  drawPopEl.replaceChildren(box);
}

/* ---------- 画面をまたいでゲームの絵がつながる（2026-12-10 本人の選択。room.md「UI・UX の30回目」の7） ---------- */
// ホームの札を押すと札の絵が小窓の絵の場所へ飛び（gameTile）、「部屋を作る」（名前の小窓のあと）で、つながるまでの画面の跳ねる絵か待合室の「いま選んでいるゲーム」の絵へ飛ぶ（openRoom）。
// つながるまでの跳ねる絵が待合室の絵に替わるときも飛ぶ（render）。「← ホーム」で部屋を出たときは、待合室の絵がホームの札へ戻る（leave）。
// Claude の判断: 飛ぶのは絵の写し（画面の上に重ねた .ic-fly）で、元の絵と行き先の絵は飛ぶ間だけ隠す（.ic-hide）。行き先は毎コマ探し直して測る
//   （小窓が下から出てくる・画面がふわっと出る・待合室が描き直される間も、いまの場所へ着くように）。写しの字の大きさは行き先に合わせ、元の大きさから縮め・広げて飛ぶ。
//   部屋を作るときは名前の小窓が間に入るので、小窓の絵の場所を覚えておき（iconTrail。ICON_TRAIL_MS より古いもの・ほかのゲームのものは使わない）、そこから飛ぶ。
//   元か行き先が画面の外（ホームの札が下に隠れている など）のときは飛ばさない。動きを減らす設定（lessMotion。「👓 動き: ひかえめ」も）では飛ばさない（今までどおり切り替わるだけ）
const FLY_MS = 520;
const ICON_TRAIL_MS = 60000;
let iconTrail = null; // { id: ゲームの id, from: iconFrom の答え, t: 覚えた時刻 }
let icFly = null; // いま飛んでいる写し { el, raf, timer }
function iconFrom(node) { // 元の絵の場所（画面の上の中心）と字の大きさ。見えない絵は null
  const r = node?.getBoundingClientRect();
  if (!r || !r.width || !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: parseFloat(getComputedStyle(node).fontSize) || 32, node };
}
const onScreen = (x, y) => x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight;
function endIconFly() {
  if (!icFly) return;
  cancelAnimationFrame(icFly.raf);
  clearTimeout(icFly.timer);
  icFly.el.remove();
  for (const x of document.querySelectorAll('.ic-hide')) x.classList.remove('ic-hide');
  icFly = null;
}
// from: iconFrom の答え。find: 行き先の絵を返す関数（描き直しで作り直されても探し直す）
function flyIcon(from, find) {
  const first = find();
  const to = iconFrom(first);
  if (!from || !to || lessMotion() || typeof requestAnimationFrame !== 'function' || !onScreen(from.x, from.y) || !onScreen(to.x, to.y)) return;
  endIconFly();
  const cs = getComputedStyle(first);
  const ghost = document.createElement('span');
  ghost.className = 'ic-fly';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.textContent = first.textContent;
  Object.assign(ghost.style, { fontSize: cs.fontSize, fontFamily: cs.fontFamily });
  const s0 = from.size / to.size;
  ghost.style.transform = `translate(${from.x}px, ${from.y}px) translate(-50%, -50%) scale(${s0})`; // 最初のコマが来る前も元の場所に
  document.body.append(ghost);
  if (from.node?.isConnected) from.node.classList.add('ic-hide');
  const t0 = performance.now();
  let last = to;
  const step = (now) => {
    const p = Math.min(1, (now - t0) / FLY_MS);
    const e = 1 - (1 - p) ** 3; // 速く出て、ゆっくり着く
    const node = find();
    node?.classList.add('ic-hide');
    last = iconFrom(node) ?? last;
    const x = from.x + (last.x - from.x) * e;
    const y = from.y + (last.y - from.y) * e - Math.sin(Math.PI * e) * 28; // 少し弧を描く
    ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s0 + (1 - s0) * e})`;
    if (p < 1) icFly.raf = requestAnimationFrame(step);
    else endIconFly();
  };
  icFly = { el: ghost, raf: requestAnimationFrame(step), timer: setTimeout(endIconFly, FLY_MS + 800) }; // 画面が隠れて描き替えが止まったときも、写しを残さない
}
// 部屋を作る（openRoom）で、覚えておいた小窓の絵から、つながるまでの跳ねる絵か待合室の絵へ
function flyFromTrail() {
  const tr = iconTrail;
  iconTrail = null;
  if (!tr || tr.id !== S?.gameId || Date.now() - tr.t > ICON_TRAIL_MS) return;
  flyIcon({ ...tr.from, node: null }, () => el('status').querySelector('.wait-hop .wh-ic') ?? el('board').querySelector('.lobby-game-icon'));
}

/* ---------- 先に部屋を開いて、遊びは集まってから（2026-12-29 本人の選択。room.md「UI・UX の42回目」の5） ---------- */
// ホームの「＋ 部屋を開いて招待」1回で部屋ができ、招待の小窓まで開く。遊びは集まってから選ぶ・抽選で決める（前は、友だちを呼ぶ前に148本から1つ選ばないと部屋を作れなかった）。
// 決まるまでの待合室（renderUndLobby）は、いまのゲームの札の場所に点線の札「🎲 なにで遊ぶ？」（undCard）、その下に部屋の人の名前の札だけ。「始める」は押せず、準備OK・席の丸・詳細設定・「🌱 はじめて」は出さない。
// 遊びを選ぶ・抽選で決まる・友だちが変える（だれでも変える）と決まり（newRound）、上から下りてくる帯は「に決まりました」と言う。
// Claude の判断:
//  - 部屋の仕組みはどこも「いまのゲーム」がある前提なので、S.gameId には仮の遊び（undGame。開いている遊びのうち、いちばん大勢で遊べるもの）を入れ、S.und（決まっていない印。state で送る）の間はその名前をどこにも出さない。
//    決まっている遊びを見るのは gameNow()。遊びの名前を出す所・「いまのゲームか」を見分ける所を足すときは、S.gameId でなくこれを見る（仮と同じ遊びに決まったときも、替わったことになる）
//  - 前の版の画面の友だちには、仮の遊びの待合室に見える（始まらないだけ。「↻ 新しくなりました」で直る）
const gameNow = () => (S?.und ? null : S?.gameId ?? null);
function undGame() {
  const seats = (id) => { const g = GAMES[id]; return g.multi && !g.live && !g.evenTeams ? g.maxPlayers : 0; };
  return GAME_ORDER.filter((id) => GAMES[id].ready && isOpen(id)).sort((a, b) => seats(b) - seats(a))[0] ?? GAME_ORDER[0];
}
function undCard() {
  S.lobbyGame = '*und'; // 決まったときに、いまのゲームの札が光る（lobbyGameCard）
  const box = document.createElement('div');
  box.className = 'lobby-game und';
  box.innerHTML = '<div class="lobby-game-head"><span class="lobby-game-icon" aria-hidden="true">🎲</span><div><small>次の遊び</small><div class="lg-name"><b class="lobby-game-name">なにで遊ぶ？</b></div></div></div>';
  const acts = lobbyPickRow();
  if (acts) box.append(acts);
  return box;
}
function renderUndLobby() {
  const game = GAMES[S.gameId];
  const board = el('board');
  el('status').innerHTML = '';
  board.className = 'board lobby';
  const list = document.createElement('ul');
  list.className = 'lobby-list';
  for (const id of S.members) {
    const li = document.createElement('li');
    li.dataset.m = id;
    li.textContent = nameOf(id);
    list.append(li);
  }
  board.replaceChildren(list);
  memberFx(list);
  decorateFaces(list, game);
  appendKnocks(list);
  profileTargets(board);
  board.prepend(...lobbyTop(game));
  slideFaces(board);
  board.append(...[rightCol(tallyLine(), 4), rightCol(historyLine(), 5)].filter(Boolean));
  appendLobbyExtras(board, game);
  lobbyCols(board);
  if (!S.isHost) return; // 準備OK は、遊びが決まってから
  const start = makeButton('始める', () => {});
  start.disabled = true;
  lobbyDock(start);
}

/* ---------- 待合室の「いま選んでいるゲーム」（2026-11-03 本人の依頼「選択中のゲームをもっとわかりやすく」） ---------- */
// Claude の判断: 待合室の一番上に、ゲームの絵・名前・ひとこと・遊び方の図（2枚まで）を大きく出す。
// ホストがゲームを替えたら、札を2秒ほど光らせて知らせる（描き直しで作り直しても光り方が途中から続くよう、替わった時刻からの経過を animation-delay に入れる）。
function lobbyGameCard(game) {
  if (S.und) return undCard();
  if (S.lobbyGame !== game.id) {
    if (S.lobbyGame) S.lobbyGameAt = Date.now();
    S.lobbyGame = game.id;
    S.lobbyFigAt = Date.now(); // 遊び方の図をめくる（lobbyFigs）を1枚目から
    S.lobbyDescOpen = null; // ゲームが替わったら説明を畳む（前は開いたゲームの id が残り、そのゲームへ戻すと勝手に開いた。2026-12-15 の Codex の点検）
  }
  const box = document.createElement('div');
  box.className = 'lobby-game';
  const ago = Date.now() - (S.lobbyGameAt ?? 0);
  if (ago < 2000) { box.classList.add('changed'); box.style.animationDelay = `-${ago}ms`; }
  const descHtml = phraseHtml(game.desc ?? ''); // 言葉のまとまりの切れ目でだけ折り返す（util.js の phraseHtml。言葉に区切れない端末では null で今までどおり）
  const desc = descHtml === null ? `<p>${esc(game.desc ?? '')}</p>` : `<p class="phrase">${descHtml}</p>`;
  // 説明の文を畳む（2026-12-10 本人の選択。room.md「UI・UX の30回目」の10）: 名前の横の「？」を押したときだけ開く。遊び方の図は今までどおり。
  // Claude の判断: 開いているかは部屋にいる間だけ覚え（S.lobbyDescOpen にゲームの id）、ゲームが替わると閉じる。図の無いゲームは畳まない。
  // 押したときは描き直さず、その場で開け閉めする（待合室の描き直しで図のめくりが頭に戻らないように）
  const fold = !!(game.desc && game.howtoFigs?.length);
  const open = !fold || S.lobbyDescOpen === game.id;
  box.innerHTML = `<div class="lobby-game-head"><span class="lobby-game-icon" aria-hidden="true">${game.icon ?? ''}</span>`
    + `<div><small>いま選んでいるゲーム</small><div class="lg-name"><b class="lobby-game-name">${esc(game.name)}</b>`
    + (fold ? `<button type="button" class="lg-q" aria-expanded="${open}" aria-label="${esc(game.name)}の説明">?</button>` : '') + '</div>'
    + (fold ? `<div class="lg-desc${open ? ' open' : ''}"${open ? '' : ' aria-hidden="true"'}><div>${desc}</div></div>` : desc) + '</div></div>'; // 畳んでいる間は読み上げない（2026-12-17 の Codex の点検）
  const q = box.querySelector('.lg-q');
  if (q) q.onclick = () => {
    S.lobbyDescOpen = S.lobbyDescOpen === game.id ? null : game.id;
    const on = S.lobbyDescOpen === game.id;
    q.setAttribute('aria-expanded', String(on));
    const d = box.querySelector('.lg-desc');
    d.classList.toggle('open', on);
    if (on) d.removeAttribute('aria-hidden'); else d.setAttribute('aria-hidden', 'true'); // 空の値（toggleAttribute）では隠れず、読み上げに読まれた（2026-12-22 の点検）
  };
  if (game.howtoFigs?.length) box.append(lobbyFigs(game.howtoFigs));
  const acts = lobbyPickRow();
  if (acts) box.append(acts);
  return box;
}
// ゲームを決めるボタンを「いま選んでいるゲーム」の札の中へ（2026-12-10 本人の選択。room.md「UI・UX の32回目」の5）: 札の下に「🔄 ゲームを変える」「🎰 抽選」を並べる。
// 前は待合室の下の段に「🔄 ゲームを変える」「🎲 ゲームを抽選」、真ん中に「🎰 遊びの抽選」の段があった。「🎰 抽選」は、部屋を作った人には「👥 みんなで選ぶ」（遊びの抽選）と
// 「🎲 すぐ決める」（前のゲームを抽選）の小さな札を出し、ゲストは押すとすぐみんなで選ぶ。「🔄 ゲームを変える」は部屋を作った人と「だれでも変える」の部屋のゲストだけ。
// Claude の判断: 抽選の間に押すと、閉じた選ぶ欄を小窓に戻す（抽選の小窓を「✕ 閉じる」で閉じた人が戻れるように）。小さな札は名前の札と同じ .profile-pop（外を押す・Esc・戻るで閉じる）。
//   抽選の説明（前の「？」）は小さな札の下に小さく出す → 2026-12-18 本人の選択（room.md「UI・UX の36回目」の8）で、説明の文をやめ、ボタンの中の小さな絵にした（openDrawMenu）
function lobbyPickRow() {
  if (S.mode !== 'online' || S.order) return null;
  const row = document.createElement('div');
  row.className = 'lg-acts';
  if (S.isHost || S.freePick) row.append(gameSelect());
  if (!S.isHost) row.append(voteButton()); // だれでもゲームを変えられる部屋でも、投票は残す（2026-11-22 の決まり）
  if (row.children.length > 1) row.firstChild.textContent = S.und ? '🔍 選ぶ' : '🔄 変える'; // 3つ並ぶときだけ短く（390px の画面で1行に入るように）
  const b = makeButton('🎰 抽選', () => {
    if (profileFor === DRAW_MENU) return; // 開いている札は、この押した動きで document の受け口が閉じる
    if (S.draw) { S.drawHide = null; render(); return; }
    if (!S.isHost) { askDraw(); return; }
    setTimeout(() => { if (S && !S.order) openDrawMenu(b); }, 0); // この押した動きが document まで届いて札を閉じたあとに開く
  }, 'secondary');
  b.classList.add('lg-draw');
  b.disabled = !S.draw && !drawOpts().length && !(S.isHost && rouletteIds().length);
  row.append(b);
  return row;
}
const DRAW_MENU = '*draw'; // 抽選の小さな札が開いているときの profileFor
function askDraw() {
  if (S.isHost) startDraw(S.myId);
  else { send({ type: 'drawStart', round: S.round }); toast('🎰 抽選しています…'); }
}
function openDrawMenu(anchor) {
  closeProfile();
  const box = document.createElement('div');
  box.className = 'profile-pop draw-menu';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', '抽選');
  const acts = document.createElement('div');
  acts.className = 'pf-acts';
  // ボタンの中の小さな絵（2026-12-18 本人の選択。room.md「UI・UX の36回目」の8。前はボタンの下に3行の説明の文）: みんなで選ぶ＝引いた札（DRAW_PICK 枚）と点線の「ほか」の札、
  // うち2枚に票の印／すぐ決める＝1枚の札とさいころ。「直近◯回に遊んだゲームは出ない」は絵では伝わらない（本人に伝えたうえで選ばれた）。読み上げには説明を残す（aria-label）
  const add = (pic, label, say, ok, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<span class="dm-pic" aria-hidden="true">${pic}</span>`;
    b.append(label);
    b.setAttribute('aria-label', `${label}（${say}）`);
    b.disabled = !ok;
    b.onclick = () => { closeProfile(); if (S?.draw || S?.order) return; fn(); }; // 開いている間にほかの人が抽選を始めた・対局が始まったら何もしない（古いメニューで抽選を引き直さないように。2026-12-15 の Codex の点検）
    acts.append(b);
  };
  const cards = Array.from({ length: DRAW_PICK }, (_, i) => `<i${i === 1 || i === 3 ? ' class="v"' : ''}></i>`).join('') + '<i class="o">ほか</i>';
  add(`<span class="dm-cards">${cards}</span>`, 'みんなで選ぶ', `直近${DRAW_RECENT}回に遊んだゲームを除いて${DRAW_PICK}つ引き、「ほかの遊び」と合わせた${DRAW_PICK + 1}つからみんなで選びます`, drawOpts().length > 0, askDraw);
  add('<span class="dm-cards"><i class="v"></i></span><span class="dm-die">🎲</span>', 'すぐ決める', '部屋を作った人がくじで1つに決めます', rouletteIds().length > 0, roulette);
  box.append(acts);
  document.body.append(box);
  const r = anchor.getBoundingClientRect(); // 押したあとに測る（描き直しの途中ではない）
  const w = box.offsetWidth, h = box.offsetHeight;
  const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  const top = r.bottom + 8 + h < viewBottom() ? r.bottom + 8 : Math.max(8, r.top - 8 - h);
  Object.assign(box.style, { left: `${left}px`, top: `${top}px` });
  profileFor = DRAW_MENU;
}
// 待合室の見本（2026-11-10 本人の選択「遊び方の図をめくる」。room.md「演出・アニメーションの3回目」）: 遊び方の図を1枚ずつ、マスが順に出て
// 光る所が光り一言が出る形で、紙芝居のように繰り返す。待合室は人の出入り・準備OK などで何度も描き直すので、ゲームを選んだ時刻（S.lobbyFigAt）からの
// 経過でいまの1枚と進み具合を決めて animation-delay に入れ、描き直しても続きから動かす。1枚が終わったら下の setInterval が次の1枚に替える（待合室は描き直さない）。
// 図は全部同じ場所に重ね、高さは一番高い図に合わせる（替わるたびに下の欄が動かないように）。Claude の判断: 1枚 3.6秒。
// 動きを減らす設定の端末と図が1枚のゲームでは、今までどおり2枚まで並べて止めて出す
const FLIP_MS = 3600; // style.css の .hf-flip の hf-cycle と同じ長さ
function lobbyFigs(figs) {
  if (lessMotion() || figs.length < 2) return howtoFigs(figs.slice(0, 2));
  const wrap = howtoFigs(figs);
  wrap.classList.add('hf-flip');
  for (const fig of wrap.children) {
    const cells = fig.querySelectorAll('.hf-cell, .hf-card, .hf-text');
    cells.forEach((c, k) => c.style.setProperty('--k', String(k)));
    fig.style.setProperty('--nc', String(cells.length));
  }
  flipSync(wrap, true);
  return wrap;
}
function flipSync(wrap, fresh) {
  const t = Math.max(0, Date.now() - (wrap.dataset.t0 ? Number(wrap.dataset.t0) : S?.lobbyFigAt ?? 0)); // t0 = ホームのゲームの小窓の図（小窓を開いた時刻から）
  const i = Math.floor(t / FLIP_MS) % wrap.children.length;
  if (!fresh && wrap.dataset.i === String(i)) return;
  wrap.dataset.i = String(i);
  [...wrap.children].forEach((fig, j) => {
    fig.classList.toggle('on', j === i);
    fig.style.setProperty('--ph', `${fresh ? -(t % FLIP_MS) : 0}ms`); // 描き直しで作った図は途中から、替わった図は始めから
  });
}
setInterval(() => {
  for (const w of document.querySelectorAll('.hf-flip')) flipSync(w, false); // 待合室とホームのゲームの小窓（UI・UX の23回目）の両方
}, 200);
// 待合室の下に出す、準備OK と投票の欄（ゲストはボタンと投票の一覧、ホストは数だけ）
/* ---------- 部屋の名前（2026-10-07 本人の決定）: ホストが部屋に名前を付け、部屋の欄・招待の小窓に出す ---------- */
// Claude の判断: 16文字まで。外から来た文字なので、出すときは textContent か esc() を通す。state の roomName で送る。空なら出さない。
// 付けるのはホストの待合室だけ（ゲストには部屋の欄に出る）。付ける欄は部屋の帯の中（renderRoomBar が置く。2026-11-22 本人の依頼で部屋コードの近くへ）。
const cleanRoomName = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 16);
let nameOpen = false; // 部屋の名前の欄を開いているか（renderRoomBar の 🏷 の札）
function roomNamePanel() {
  if (S.mode !== 'online' || !S.isHost) return null;
  const label = document.createElement('label');
  label.className = 'lobby-roomname';
  const text = document.createElement('span');
  text.textContent = '🏷 部屋の名前';
  const input = document.createElement('input');
  input.maxLength = 16;
  input.placeholder = '例: 〇〇家の対戦部屋';
  input.value = S.roomName ?? '';
  input.onchange = () => {
    if (isBad(cleanRoomName(input.value))) { fieldError(input, BAD_TEXT_NOTE, label); input.value = S.roomName ?? ''; return; }
    S.roomName = cleanRoomName(input.value);
    nameOpen = false; // 名前を決めたら欄を閉じる（2026-12-06。renderRoomBar の 🏷 の札）
    saveRoom();
    sendState();
    render();
  };
  // Enter で決める（変わっていなくても閉じる）・Esc で閉じる
  input.onkeydown = (e) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    if (e.key === 'Enter' && input.value !== (S.roomName ?? '')) { input.blur(); return; } // blur で change が出て、そこで閉じる
    nameOpen = false;
    renderRoomBar();
  };
  label.append(text, input);
  return label;
}

/* ---------- いまのルール（2026-10-07 本人の決定）: 「？遊び方」の下に、詳細設定で最初と変えたルールの一覧を出す ---------- */
// Claude の判断: 対局中も見られるように「？遊び方」の欄の下に足す（上の段にボタンを増やすとスマホ幅で入りきらないため）。
// 最初の設定と同じものは出さない。人数・CPU の強さ・盤の大きさなども、最初と違えば出す（何で遊んでいるか分かるように）。
/* ---------- 詳細設定を覚える（2026-10-07 本人の決定）: ホストが変えた詳細設定を端末に覚え、次に部屋を作ったときにそのまま使う ---------- */
// Claude の判断: ゲームごとに覚える（localStorage の bg-rules）。部屋を作るときだけ読む（同じ画面の対局は詳細設定を選ぶ所が無いので使わない）。
// おかしな値は rulesOf が最初の値に直すので、読むときは形だけ確かめる。「↺ 最初の設定に戻す」で、そのゲームの分を消せる。
const RULES_KEY = 'bg-rules';
function savedRules() {
  try {
    const r = JSON.parse(localStorage.getItem(RULES_KEY) ?? '{}');
    if (!r || typeof r !== 'object' || Array.isArray(r)) return {};
    return Object.fromEntries(Object.entries(r).filter(([id, v]) => GAMES[id] && v && typeof v === 'object' && !Array.isArray(v)));
  } catch { return {}; }
}
function rememberRules(rules = S?.rules) {
  if (S?.mode !== 'online' || !S.isHost) return;
  try { localStorage.setItem(RULES_KEY, JSON.stringify(rules ?? {})); } catch { /* 覚えられなくても、この部屋では使える */ }
}

function changedRules(game) {
  const cur = rulesOf(game.id, S?.rules);
  return (game.settings ?? []).filter((x) => cur[x.key] !== x.def).map((x) => {
    const v = cur[x.key];
    const name = x.choices ? (x.choices.find(([c]) => c === v)?.[1] ?? String(v)) : v ? 'あり' : 'なし';
    return `${x.label}: ${name}`;
  });
}

// 待合室のいちばん上: 「↻ 新しくなりました」（verBand）・見ていない間に起きたこと（2026-12-02。catchUpBand）・いまのゲームの札
const lobbyTop = (game) => [verBand(), catchUpBand(), lobbyGameCard(game)].filter(Boolean);
function appendLobbyExtras(board, game) {
  // 「✏️ 名前を変える」「🏆 自分の成績」の段（meTools）は 2026-12-10 にやめ、自分の名前の札を押すと出る小さな札に入れた（openProfile。UI・UX の32回目の9）
  // 部屋の名前の欄は部屋の帯（部屋コードの横）へ移し、その下にあった「✋ 準備OK …人」の行はやめた（2026-11-22 本人の依頼。人数は下に留めた「始める」の横に出ている）
  const dp = rightCol(drawPanel(), 0);
  const top = board.querySelector('.lobby-game');
  if (dp && S.draw && top) top.after(dp); // 抽選の間は、いまのゲームのすぐ下に大きく出す
  else if (dp) board.append(dp);
  const v = rightCol(votedTiles(), 1);
  if (v) board.append(v);
  const toggles = rightCol(roomTogglesPanel(game), 2); // 部屋のしかけ（2026-12-01 から1行の札の列）
  if (toggles) board.append(toggles);
}
// PC の広い画面では待合室を2列に（2026-12-10 本人の選択。room.md「UI・UX の30回目」の9）: 幅が LOBBY_WIDE 以上の画面だけ、左に「いま選んでいるゲーム」・席・名前、
// 右に遊びの抽選・部屋のしかけ・詳細設定・成績・この部屋の対局。スマホ（狭い画面）と対局の画面は今のまま。
// Claude の判断: 待合室を描き終えたあと（renderLobby・renderBoardLobby の最後）に、盤の子を左右の入れ物（.lobby-cols の .lobby-l・.lobby-r）へ移す。描く順は狭い画面と同じまま。
//   右へ行く物は描くときに rightCol(物, 順) で印を付け、右の列の中は本人が挙げた順（抽選・投票 → 部屋のしかけ → 詳細設定 → 成績 → この部屋の対局）に並べる。
//   抽選の間は右の列のいちばん上に出る（狭い画面では今までどおり、いまのゲームのすぐ下）。印の無い物（名前を変える・自分の成績・観戦に回す・先手のくじ・人数の行）は席と名前の仲間で左。
//   札の滑る動き（slideFaces・slideSeats）は次の描画の時に位置を測るので、移したあとの位置で動く。画面の幅が境をまたいだら描き直す。広げる幅は style.css の .lobby-cols の上
const LOBBY_WIDE = '(min-width: 980px)';
function rightCol(node, rank) { if (node) node.dataset.col = String(rank); return node; }
function lobbyCols(board) {
  if (typeof matchMedia !== 'function' || !matchMedia(LOBBY_WIDE).matches) return;
  const l = document.createElement('div');
  l.className = 'lobby-l';
  const r = document.createElement('div');
  r.className = 'lobby-r';
  for (const k of [...board.children]) (k.dataset.col ? r : l).append(k);
  r.append(...[...r.children].sort((a, b) => Number(a.dataset.col) - Number(b.dataset.col)));
  const cols = document.createElement('div');
  cols.className = 'lobby-cols';
  cols.append(l, r);
  board.append(cols);
}
if (typeof matchMedia === 'function') matchMedia(LOBBY_WIDE).addEventListener?.('change', () => { if (S && inLobby()) render(); });

/* ---------- 待合室でじゃんけん（2026-10-08。24回目の案）は 2026-11-16 本人の依頼「待機室のじゃんけんを廃止」でやめた（room.md）。古い版の端末が送る rps は受け取っても何もしない ---------- */

/* ---------- 対局の時間（2026-10-07 本人の決定）: 結果の画面に「この対局は ◯分◯秒」と出す ---------- */
// Claude の判断: ホストの端末（同じ画面の対局ではその端末）が、対局の画面を最初に描いたときから決着を見たときまでを測り、
// state の timer で全員へ送る（端末ごとの時計のずれが出ないように、始めと終わりを同じ端末で測る）。
// 途中から測り始めた（再読み込みで覚えていなかったなど）ときは出さない。エアホッケーは結果が main.js を通らないので出ない。
const timerKey = () => `${S.gameId}:${S.round}:${S.seed}`;
function trackTime(res) {
  if (S.mode === 'online' && !S.isHost) return;
  if (S.timer?.key !== timerKey()) S.timer = { key: timerKey(), start: S.moves.length ? null : Date.now(), end: null };
  if (res && S.timer.start && !S.timer.end) {
    S.timer.end = Date.now();
    saveRoom();
  }
}
// いま出している対局の長さ（秒）。測れていなければ null
function timeSec() {
  const t = S.timer;
  if (t?.key !== timerKey() || !t.start || !t.end || t.end < t.start) return null;
  return Math.round((t.end - t.start) / 1000);
}
const secText = (sec) => `${sec >= 60 ? `${Math.floor(sec / 60)}分` : ''}${sec % 60}秒`;

/* ---------- ゲームの札に「⏱ 1局 約◯分」（2026-12-10 本人の選択。room.md「UI・UX の32回目」の8） ---------- */
// 結果の画面の対局の長さ（timeSec）を、この端末に覚えておき（localStorage の bg-len。ゲームごとに新しい LEN_MAX 局の秒数）、
// ホームのゲームの小窓・ゲームを変える小窓の札・遊びの抽選の札に「⏱ 約◯分」を出す。まだ最後まで遊んでいないゲームには出さない。
// Claude の判断: 覚えるのは、この端末で対局した対局（オンラインで席にいた・同じ画面の対局）だけ（観戦は遊んでいないので数えない）。同じ対局は1回だけ（last に部屋と対局の鍵）。
//   出す長さは覚えた数のまん中の値（とても長い・短い1局に引っぱられないように）を分に丸める（1分より短ければ「1分未満」）。端末に残すので privacy.html にも書いた
const LEN_KEY = 'bg-len';
const LEN_MAX = 10;
function readLens() {
  try {
    const r = JSON.parse(localStorage.getItem(LEN_KEY) ?? '{}');
    return r && typeof r === 'object' && !Array.isArray(r) ? r : {};
  } catch { return {}; }
}
function noteLength(game) {
  const sec = timeSec();
  if (sec === null || game.live || (S.mode === 'online' && !(myPlayer() >= 0))) return;
  const key = resultKey(); // 部屋コードは入れない（部屋を出たあとも端末に残るため。種で対局は見分けられる。2026-12-15 の Codex の点検）
  const r = readLens();
  if (r.last === key) return;
  const list = Array.isArray(r.g?.[S.gameId]) ? r.g[S.gameId].filter((x) => Number.isInteger(x) && x >= 0) : [];
  list.push(sec);
  const g = { ...(r.g && typeof r.g === 'object' ? r.g : {}), [S.gameId]: list.slice(-LEN_MAX) };
  try { localStorage.setItem(LEN_KEY, JSON.stringify({ last: key, g })); } catch { /* 覚えられなくても遊べる */ }
}
// 「約◯分」の字（覚えていなければ ''）
function lenText(id) {
  const list = readLens().g?.[id];
  if (!Array.isArray(list)) return '';
  const xs = list.filter((x) => Number.isInteger(x) && x >= 0).sort((a, b) => a - b);
  if (!xs.length) return '';
  const mid = xs.length % 2 ? xs[(xs.length - 1) / 2] : (xs[xs.length / 2 - 1] + xs[xs.length / 2]) / 2;
  return mid < 60 ? '1分未満' : `約${Math.round(mid / 60)}分`;
}

/* ---------- 結果の画面の文の行を一言と札の列に（2026-12-10 本人の選択。room.md「UI・UX の32回目」の2） ---------- */
// 勝ち負けの一言（status-main）は今のまま大きく、参りました・対局の時間・この部屋の成績を小さな札（.res-chip）の列にする。
// 成績の札は名前と勝ち数（順位で点の部屋は点）だけ（戦数と勝率は待合室の「🏆 この部屋の成績」で見る）。部屋の最高記録（🎯）の行は今までどおり札の下に文で出す。
// Claude の判断: 1列目は参りました・時間、2列目は「🏆 ◯回」の見出しと人の札（自分の札は朱）。同じ画面の対局は「🏆 この画面 ◯回」と席ごとの札・引き分けの札
function resultChips(game, gave) {
  const chip = (html, cls = '') => `<span class="res-chip${cls ? ' ' + cls : ''}">${html}</span>`;
  let html = '';
  const sec = timeSec();
  const top = [gave ? chip(gave) : '', sec !== null ? chip(`⏱ ${secText(sec)}`) : ''].filter(Boolean);
  if (top.length) html += `<div class="res-chips">${top.join('')}</div>`;
  const p = tallyParts();
  if (p) {
    const usePts = ptsOn(S.tally);
    const head = chip(`🏆 ${S.tally.games}回${usePts ? '・順位で点' : ''}`, 'head');
    const people = p.rows.map((r) => chip(`<b>${esc(r.name)}</b> ${usePts ? `${r.v}点` : `${r.v}勝`}`, r.id === S.myId ? 'me' : ''));
    html += `<div class="res-chips tally">${head}${people.join('')}</div>`;
    if (p.best) html += `<div class="status-sub tally">${p.best.replace(/^<br>/, '')}</div>`;
  } else {
    const t = S.localTally;
    if (S.mode === 'local' && !game.multi && t?.games) {
      const n = Math.max(2, t.wins.length);
      const seats = Array.from({ length: n }, (_, i) => chip(`<b class="pl p${i}">${esc(game.players?.[i] ?? `${i + 1}番目`)}</b> ${t.wins[i] ?? 0}勝`));
      html += `<div class="res-chips tally">${chip(`🏆 この画面 ${t.games}回`, 'head')}${seats.join('')}${t.draws ? chip(`引き分け ${t.draws}回`) : ''}</div>`;
    }
  }
  return html;
}

/* ---------- 勝ち残り（2026-10-06 本人の決定）: 盤のゲームのもう一回で、負けた人が観戦の人と交代する ---------- */
// Claude の判断: ホストが待合室で付け外しする（部屋の設定。ゲームを変えても残る）。エアホッケーは結果が main.js を通らないので使えない。
// 勝った人は残り、負けた人の席に、待っている人（前から待っている順 → 負けた人の順）が入る。待っている人がいなければ、負けた人がそのまま続ける。
// 負けた CPU は待っている人がいれば抜け、いなければ残る。部屋を出た人の席も、待っている人がいれば埋める。
// 新しく入った人から先に打つ。引き分け・待っている人がいないときは、いつものもう一回（打つ順番を1つ回す）。
const stayOn = () => S.mode === 'online' && !!S.stay && !GAMES[S.gameId]?.multi && !GAMES[S.gameId]?.live;

// 決着した対局のあとの席（pick の形）と、まだ待っている人の順番。いつものもう一回にするときは null
function stayNext(res) {
  if (!stayOn() || !res || !S.order) return null;
  const ids = S.order.map((id) => (isCpu(id) ? 'cpu' : id));
  const won = new Set(winnersOf(res));
  if (!won.size) return null;
  const gone = (id) => id !== 'cpu' && !S.members.includes(id);
  const seated = new Set(ids);
  // 観戦に回した人（S.bench）は順番待ちにも入れない（2026-11-04 Codex の点検の指摘。入れると勝ち残りの交代で席に入っていた）
  const waiting = S.members.filter((id) => !seated.has(id) && alive(id) && !S.bench?.includes(id));
  if (!waiting.length) return null;
  const line = S.line ?? [];
  const queue = [...line.filter((id) => waiting.includes(id)), ...waiting.filter((id) => !line.includes(id))];
  // 「👀 次は見るだけ」を付けた人（S.bench）は、勝っても席を空け、順番待ちにも並ばない（2026-11-13 自分から観戦に回る）
  const rest = (id) => !!S.bench?.includes(id);
  const stayers = ids.filter((id, p) => won.has(p) && !gone(id) && !rest(id));
  const out = ids.filter((id, p) => !won.has(p) || gone(id) || rest(id));
  queue.push(...out.filter((id) => id !== 'cpu' && !gone(id) && !rest(id)));
  const enter = out.map(() => queue.shift() ?? 'cpu');
  return { pick: [...enter, ...stayers], line: queue };
}

// 結果の画面に出す「次に入る人」
function stayHtml(res) {
  const next = stayNext(res);
  if (!next) return '';
  const enter = next.pick.filter((id) => id !== 'cpu' && !S.order.includes(id));
  if (!enter.length) return '';
  return '👑 勝ち残り: 次は ' + enter.map((id) => `<b>${esc(id === S.myId ? 'あなた' : nameOf(id))}</b>`).join('・') + ' が入ります';
}

/* ---------- 連勝（2026-10-06 本人の決定）: 同じゲームを同じ顔ぶれで続けている間、だれが何連勝中かを出す ---------- */
// Claude の判断: ゲームを変えたり顔ぶれ（CPU を含む）が変わったら数え直す。引き分けは全員の連勝が止まる。勝った人が2人以上（同点の1位）なら全員を数える。
// オンラインだけ。ホストの端末が数えて全員へ送る（あとから入った人にも同じ数が見えるように）。

// 勝ち残りでは顔ぶれが毎回変わるので、顔ぶれでなくゲームだけで見る（勝ち続けている人の連勝が続くように）
const streakKey = () => (stayOn() ? `${S.gameId}:stay` : `${S.gameId}:${[...roundOrder()].sort().join(',')}`);

// 対局の結果を見たときに1回だけ、連勝と部屋の成績表を数える（ホストだけ）
function countResult(res, st, game) {
  if (!S.isHost || S.mode !== 'online' || !S.order) return;
  const counted = `${S.gameId}:${S.round}`;
  if (S.streak?.counted === counted) return;
  const key = streakKey();
  const before = S.streak?.key === key ? S.streak.wins : {};
  const won = new Set(winnersOf(res).map((p) => S.order[p]));
  const now = (id) => S.swaps?.[id] ?? id; // 途中で出て入り直した人は、いまの id で数える（席は前の id のまま。joinBack）
  S.streak = { key, counted, wins: Object.fromEntries(S.order.map((id) => [id, won.has(id) ? (before[id] ?? 0) + 1 : 0])) };
  // 部屋の成績表: 人だけを数える（CPU の番号は対局ごとに付け直すので数えない）
  const t = S.tally ?? { games: 0, wins: {} };
  const wins = { ...t.wins };
  for (const id of new Set([...won].map(now))) if (!isCpu(id)) wins[id] = (wins[id] ?? 0) + 1;
  // 勝率のため、対局した人（人だけ）の対局の数も数える。前の形の成績表（played が無いまま対局がある）は、勝ちの数と合わなくなるので
  // 「成績を0に戻す」まで数えない
  const old = t.games > 0 && !t.played;
  const played = { ...(t.played ?? {}) };
  if (!old) for (const id of new Set(S.order.map(now))) if (id && !isCpu(id)) played[id] = (played[id] ?? 0) + 1;
  // 順位で点（28回目の案）: 表に出すのが勝った回数のときも数えておく（途中で切り替えても点がそろっているように）。
  // 前の形の成績表（pts が無いまま対局がある）は、点が足りなくなるので「成績を0に戻す」まで数えない（勝率と同じ）
  const oldPts = t.games > 0 && !t.pts;
  const pts = { ...(t.pts ?? {}) };
  if (!oldPts) {
    const got = {}; // 出て入り直した人が、ほかの空いた席にも入っていれば、席が2つある。勝ちや対局の数と同じく1人分だけ（多い方）
    seatPoints(res, S.order.length).forEach((v, p) => { const id = now(S.order[p]); if (id && !isCpu(id) && v > 0) got[id] = Math.max(got[id] ?? 0, v); });
    for (const [id, v] of Object.entries(got)) pts[id] = (pts[id] ?? 0) + v;
  }
  // 部屋の最高記録: 自己ベストを取るゲームなら、対局した人（人だけ。部屋を出て CPU が代わりに打った人は入れない）の数字で上位3人を入れ替える
  let best = t.best;
  if (game?.record && st) {
    const key = recordKey(game, rulesOf(S.gameId, S.rules));
    let list = [...(best?.[key] ?? [])];
    S.order.forEach((id, p) => {
      if (!id || isCpu(id) || cpuControlled(id) || S.lookTook?.[id] === S.round) return; // lookTook: よそ見の間に CPU が代わった対局の番号（読み込み直しても残るように部屋の覚えに入れる）
      const v = game.record.of(st, p, S.moves);
      if (!Number.isInteger(v)) return;
      const i = list.findIndex((x) => x.id === id);
      if (i >= 0 && list[i].v >= v) return;
      if (i >= 0) list.splice(i, 1);
      list.push({ id, n: realName(id).slice(0, 30), v });
    });
    list = list.sort((a, b) => b.v - a.v).slice(0, 3);
    if (list.length) best = { ...(best ?? {}), [key]: list };
  }
  S.tally = { games: t.games + 1, wins, ...(t.from ? { from: t.from } : {}), ...(old ? {} : { played }), ...(oldPts ? {} : { pts }), ...(best ? { best } : {}) };
  // 対局の履歴: 新しいものから HISTORY_MAX 個。勝った人はそのときの表示名で覚える（CPU の名前は対局ごとに変わるため）。
  // i は勝った人の id（名前の札で数える。表示名は 🔰・マーク・名前の変更・「この人を隠す」で変わるため。2026-11-17 Codex の点検）
  // p は対局した人（人だけ）の id（名前の札の「あなたと: ◯勝・◯敗」で数える。2026-12-03 の UI・UX の21回目。それより前の履歴には無い）
  // w は人を先に並べ、i と同じ番号にする（historyNames が、見る人の隠した人の名前を伏せるため）
  const wonIds = [...won].filter((id) => !isCpu(id));
  const names = [...wonIds, ...[...won].filter(isCpu)].map(realName);
  S.history = [{ g: S.gameId, w: names, i: wonIds.map(now), p: [...new Set(S.order.map(now))].filter((id) => id && !isCpu(id)) }, ...(S.history ?? [])].slice(0, HISTORY_MAX);
  keepTally();
  saveRoom();
  sendState();
}

// 状態の欄に出す「🔥 ◯◯ 3連勝中」（2連勝から）
function streakHtml() {
  if (S.mode !== 'online' || !S.order || S.streak?.key !== streakKey()) return '';
  const list = S.order
    .map((id) => [id, S.streak.wins?.[id]])
    .filter(([, n]) => Number.isInteger(n) && n >= 2)
    .sort((a, b) => b[1] - a[1]);
  if (!list.length) return '';
  return '🔥 ' + list.map(([id, n]) => `<b>${esc(id === S.myId ? 'あなた' : nameOf(id))}</b> ${n}連勝中`).join('・');
}

// この対局のプレイヤー番号 → 人の id。盤のゲームで相手がまだいない席は undefined
function roundOrder() {
  return S.mode === 'online' ? S.order ?? [] : [];
}
// 盤のゲームにも席ごとの名前を渡す（2026-11-22。海戦ゲームの「○○の海」）。同じ画面の対局は名前が無いので渡さない（ゲームは席の呼び名を使う）。
// 名前は外から来た文字なので、ゲームは textContent か esc() で出す
const boardNames = () => (S.mode === 'online' && S.order ? S.order.map(nameOf) : undefined);

// ゲームの詳細設定。決めていない項目・おかしな値は既定値。choices があれば選択肢、無ければ はい/いいえ
function rulesOf(gameId, rules) {
  return Object.fromEntries((GAMES[gameId]?.settings ?? []).map((x) => {
    const v = rules?.[gameId]?.[x.key];
    const ok = x.choices ? x.choices.some(([c]) => c === v) : typeof v === 'boolean';
    return [x.key, ok ? v : x.def];
  }));
}

// 「おまかせ」（待合室でホストが押すと詳細設定を抽選する。2026-10-06 本人の決定）で抽選しない項目。本人が決めたのは
// 人数・CPU の強さと速さ・盤の大きさ。時間・回数・長さ・難しさ・読み上げ・駒落ち・ヒント（神経衰弱・難読漢字・お絵描き当て）・
// エアホッケーのゴールの広さ（goal。盤の大きさと同じ）・難読漢字の答え方（choice。難しさと同じ）・マンカラの穴の数（pits。盤の大きさと同じ）・
// いろあわせの最初の手札（deal。長さと同じ）・麻雀の待ち牌の表示（waits。ヒントと同じ）・
// 将棋のいつも成る（autopromo。初めての人向けの手助けなのでヒントと同じ）・麻雀のツモ切りの表示（tsumogiri。待ち牌の表示と同じ）・
// ヒット＆ブローの桁数（digits。難しさと同じ。5桁を足したときに入れた）も好みなので抽選しない（Claude の判断）。
// エアホッケーのマレットの大きさ（mallet。23回目の案。ゴールの広さと同じハンデなので）も抽選しない。
// 将棋の王手の知らせ（check。19回目の案。初めての人向けの手助けなので、いつも成ると同じ）も抽選しない。
// 将棋のトライ（try）・神経衰弱の色もそろえる（color）・お絵描き当てのインクの量（ink）は遊び方なので抽選する。
// マンカラの最初の石の数（stones。長さ）・間違い探しの違いの数（diffs。難しさ）も抽選しない（2026-10-10 の Codex の点検で見つかった。本人承認）。
// タイピング早打ちのお題の種類（kind。長さ）も抽選しない（2026-10-10 の Codex の点検。本人承認）。
// 例外: ぴったりストップの時計の見える時間（peek）・神経衰弱の札が見える時間（show）は、時間でもむずかしさのルールとして抽選する（各 rules で決めた）。
// 弾幕回避の残機・ウミガメの質問の数・2色爆弾と記憶リレーのライフも抽選する（2026-10-10 本人承認）。
// マルバツ・将棋の size は盤の大きさでなく遊び方（スーパー・消える・5五将棋）なので抽選する。
// ビンゴの終わり方（until。長さ）・ことわざかるたの場の札の数（field。難しさ）も抽選しない（2026-10-29 の Codex の点検。本人承認）。
// 綱引き連打の綱の重さ（weight。長さ）・ボウリングのガードレール（bumper。ハンデ）と向きの線（guide。手助け）も抽選しない。立体四目並べの重力なし（free）は遊び方なので抽選する（31回目の案。Claude の判断）。ミニゴルフのホールの数（holes。長さ）も抽選しない（2026-11-02。Claude の判断）。
const KEEP_KEYS = new Set(['players', 'peek', 'danger', 'wide', 'cpu', 'speed', 'season', 'level', 'time', 'rounds', 'hands', 'length', 'points', 'voice', 'handicap', 'window', 'hint', 'goal', 'choice', 'pits', 'deal', 'waits', 'safe', 'autopromo', 'tsumogiri', 'digits', 'shanten', 'match', 'check', 'mallet', 'stones', 'diffs', 'kind', 'tries', 'until', 'field', 'frames', 'weight', 'bumper', 'guide', 'ask', 'holes', 'gap', 'teams', 'team', 'judge', 'drops', 'lives', 'flash', 'boxes', 'every', 'onis', 'games', 'face', 'type', 'clue', 'back', 'black', 'bar', 'hut', 'chord', 'laps', 'author', 'maker', 'balls']); // balls = ビリヤードの玉の数（15個のエイトボールは2人だけになり、3〜4人の部屋で抽選すると遊べない人が出るため。2026-12-29 の Claude の判断）・author = 一筆書きの問題を描く・maker = 間違い探しの仕込む人（どちらも問題の数が人数で決まるので、judge と同じく抽選しない。2026-12-22 の Claude の判断）・laps = スロットカーの周回（長さ。2026-12-10 の Claude の判断）・chord = 音当ての和音（難しさ。2026-11-25 の Claude の判断）・back =イライラ棒の戻る場所・black = 音当ての黒い鍵盤も（どちらも難しさ。2026-11-24 の Claude の判断）・bar = イライラ棒の動くじゃま・hut = ひよこかぞえの小屋（どちらも難しさ。2026-11-24 の2回目の Codex の点検のあと本人が推奨を承認）・clue = ナンプレ早解きの時間でヒント（手伝いの好み。hint と同じ。2026-11-22 の Claude の判断）・type = 数のきまり当ての答え方（難読漢字の答え方と同じく、難しさと好みなので抽選しない。2026-11-18 の Claude の判断）・face = 時計あわせの文字盤の数字（難しさ。2026-11-16 の Claude の判断）・danger = あぶない所の知らせ（好み。2026-11-12 の Claude の判断）・games = シーソーにのせるの何回戦（長さ。2026-11-12 の Claude の判断）・peek = 相手の迷いを見せる（好み。2026-11-11 の Claude の判断）・every = 見えない鬼ごっこの見える間隔（難しさ）・onis = 鬼の数（人数）（2026-11-11 の Claude の判断）・drops = 羽根つきの落とせる回数（長さ）・lives = 価値観ならべのライフの数（難しさ）（2026-11-05 の Claude の判断）・gap = ビンゴの数字の間・teams = 綱引きのチームの数（2026-11-03。時間の長さと人数なので抽選しない。Claude の判断）・team = ためてビームのチーム戦（人数を偶数にそろえて CPU が増えるので、綱引きのチームの数と同じく抽選しない。2026-12-04 の Claude の判断）・judge = 大喜利の審査員が選ぶ（回数が人数で決まるので抽選しない。2026-11-03 の Claude の判断）・flash = 多いのはどっちの絵の見える時間（難しさ）・boxes = 多いのはどっちの箱の数（答えの数。シルエットクイズの choice と同じ）（2026-11-09 の Claude の判断）・season = 流しそうめんの季節（見た目の好み。2026-11-10 の Claude の判断）
const luckSettings = (game) => (game.settings ?? []).filter((x) => !KEEP_KEYS.has(x.key) && (x.key !== 'size' || ['tictactoe', 'shogi'].includes(game.id)));

// 盤のゲームの席の数（詳細設定で人数が決まるゲーム（seatCount を持つもの）は 2〜4。ほかは2）
const boardSeats = (gameId, rules) => GAMES[gameId]?.seatCount?.(rulesOf(gameId, rules)) ?? 2;

// 盤のゲームの席の呼び名。将棋の仲間（呼び名に「先手」が入るゲーム）だけ先手・後手、ほかは「1番手」「2番手」…（2026-11-22 本人の依頼。将棋は除くのを本人が選んだ。board-games.md）
const isShogiLike = (game) => !!game?.players?.[0]?.includes('先手');
const seatWord = (game, p) => (isShogiLike(game) && p < 2 ? (p === 0 ? '先手' : '後手') : `${p + 1}番手`);
// 盤のゲームの席の書き添え。呼び名に「先手」「後手」「番手」が入っているゲーム（将棋・はさみ将棋・マンカラ・海戦ゲーム）では重ねて書かない
const seatNote = (game, p) => (/先手|後手|番手/.test(game.players[p]) ? '' : `（${seatWord(game, p)}）`);

// R = { gameId, seed, order, moves, rules, prev }（S でも、届いた state でもよい）
// each(前の局面, 次の局面, 手, 何番目の手)（任意）: 手を1つ当てるたびに呼ぶ（あなたの番までに起きたこと・さっきの手をもう一度）
function replay(R, each) {
  const game = GAMES[R.gameId];
  if (!game?.ready) return null;
  if (game.live) return Array.isArray(R.order) && R.order.length === boardSeats(R.gameId, R.rules) ? {} : null; // 手の一覧を使わないゲーム（局面はゲームが持つ）
  let st;
  if (game.multi) {
    if (!Array.isArray(R.order) || R.order.length < game.minPlayers || R.order.length > game.maxPlayers) return null;
    // cpus = CPU の席の番号（ウミガメのスープで CPU を出題者にするとき使う。2026-10-26）
    st = game.init(R.order.length, R.seed, { rules: rulesOf(R.gameId, R.rules), prev: R.prev ?? null, cpus: R.order.map((id, i) => (isCpu(id) ? i : -1)).filter((i) => i >= 0) });
  } else {
    if (Array.isArray(R.order) && R.order.length !== boardSeats(R.gameId, R.rules)) return null;
    st = game.init({ rules: rulesOf(R.gameId, R.rules), seed: R.seed ?? 0 }); // seed は始めの盤を種で決めるゲーム（コネクトフォーのじゃま石）が使う
  }
  for (let i = 0; i < R.moves.length; i++) {
    const before = st;
    st = game.apply(st, R.moves[i]);
    if (!st) return null;
    each?.(before, st, R.moves[i], i);
  }
  return st;
}

// オンラインで自分がこの対局の何番目のプレイヤーか。観戦なら SPECTATOR、ローカル対戦では null
function myPlayer() {
  if (S.mode !== 'online') return null;
  const i = roundOrder().indexOf(S.myId);
  return i < 0 ? SPECTATOR : i;
}

const alive = (id) => id === S.myId || Date.now() - (S.seen[id] ?? 0) < LOST_MS;
const cpuControlled = (id) => isCpu(id) || !S.members.includes(id) || !!S.away?.includes(id); // away = 対局の途中で待合室へ行った人（2026-10-26）
// 合図が途切れた人の番を CPU が代わりに打つ（2026-11-19 本人の決定。前はその人の番で対局が止まっていた）。戻ってきたら（合図が1つでも届いたら）本人に戻す。
// 見るのはホストの端末だけ（CPU の手を考えるのはホストだけなので）。alive（最後に届いた時刻）でなく、ホストが中継サーバーとつながっていた間に
// 合図が来なかった回数（S.quiet。生存確認のたびに1つ足し、何か届いたら0）で見る。ホストの側が裏に回っていた・切れていた間を「相手が抜けた」と数えると、
// 戻った直後（相手の合図が届く前）に全員の番を CPU が打ってしまうため。ホストの合図が戻っていない間は数え直す（生存確認の所）。
// 席は人のまま（cpuControlled には入れない。記録・待った・毎フレーム動くゲームの席は今までどおり）。
// ゲームの lookCpu（弾幕回避・2色爆弾。2026-12-25 本人の決定）: 当たりや爆発を自分の端末の描き替えで決めるので、裏に回った人は負けなかった。よそ見が LOOK_CPU_MS 続いた人の席も
// CPU が動かし、戻ったら本人に返す。ホスト自身の席も同じ（cpu() は描き替えが止まっていても動く）。裏にいる知らせが届かなかった人は、合図の来ない回数で見る（alive で見ないわけは上と同じ）
const QUIET_TICKS = Math.ceil(LOST_MS / HEARTBEAT_MS);
const SELF_FRESH_MS = HEARTBEAT_MS * 2 + 2000; // ホストの合図がこれより新しく戻っていれば「ホストはつながっている」と見る
const gone = (id) => !!S.isHost && !isCpu(id) && id !== S.myId && S.members.includes(id) && (S.quiet?.[id] ?? 0) >= QUIET_TICKS;
const LOOK_CPU_MS = 5000; // 変えたら bombs.js の AWAY_SEC もそろえる
const lookGone = (id) => {
  if (!S.isHost || isCpu(id) || !S.members.includes(id) || !GAMES[S.gameId]?.lookCpu) return false;
  if (id === S.myId) return isHidden() && hiddenAt !== null && Date.now() - hiddenAt >= LOOK_CPU_MS;
  return (lookOff[id] === true && Date.now() - lookAt[id] >= LOOK_CPU_MS) || (S.quiet?.[id] ?? 0) * HEARTBEAT_MS >= LOOK_QUIET_MS + LOOK_CPU_MS;
};
const cpuPlays = (id) => cpuControlled(id) || gone(id) || lookGone(id);
// 待合室で CPU を選べるか。毎フレーム動くゲーム（エアホッケー）は、liveCpu が認めたとき（3人）だけ
const cpuPickable = (game) => !game?.live || !!game.liveCpu?.(rulesOf(S.gameId, S.rules));

function seatsFilled() {
  const o = roundOrder();
  return o.length === boardSeats(S.gameId, S.rules) && o.every(Boolean);
}

// 自分の席をまだ CPU が代わりに打っている（待合室から戻った直後、ホストが代打をやめた返事が届くまで）。この間は打たせない（本人と CPU が同じ番に打たないように。2026-11-19 の Codex の点検）
const awayMe = () => S.mode === 'online' && !!S.away?.includes(S.myId);
// 裏から戻った・読み込み直したゲストは、ホストのいまの手の一覧が届くまで打たせない（2026-12-29）。離れていた間に合図が途切れて CPU が代わりに打っていると、
// もう終わった番の札を出せて、その札が黙って消えていた。同時に動くゲーム（realtime）は、ホストが手を足し直すので止めない。返事が無いままなら BEHIND_MS で打てるように戻す
const BEHIND_MS = 12000;
function fallBehind() {
  if (S.mode !== 'online' || S.isHost || !S.order) return;
  const at = S.behindAt = Date.now();
  setTimeout(() => { if (S?.behindAt === at) { S.behindAt = 0; render(); } }, BEHIND_MS);
}
function canMove(game, st, res, late = false) { // late: 裏から戻った直後（behindAt）を除いて見る
  if (res || S.full) return false;
  if (S.mode === 'local') return true;
  const me = myPlayer();
  if (me === SPECTATOR) return false;
  if (awayMe()) return false;
  if (S.behindAt && !game.realtime && !late) return false; // 裏から戻った・読み込み直した直後（fallBehind）
  if (game.multi) return game.canAct(st, me);
  if (limitOut && limitOut === limitKeyOf(me)) return false; // 持ち時間が切れた（watchTurnLimit）
  return seatsFilled() && game.turn(st) === me;
}

// 盤のゲームの先手・後手（3人以上は打つ順番）。ホストが選んだもの（pick）が使えなければ、先に来た人から（足りなければ CPU）。
// 人数を変えたときは、選んであった席を残して、足りない席に まだ選ばれていない人 → CPU の順で入れる
function boardPick() {
  const n = boardSeats(S.gameId, S.rules);
  // 観戦に回した人（S.bench）は、ホストがその席に選び直さない限り席に入れない（2026-11-03 本人の依頼「ホストが外すまで観戦のまま」）
  const benched = (v) => !!S.bench?.includes(v);
  const ok = (v) => (v === 'cpu' && cpuPickable(GAMES[S.gameId])) || S.members.includes(v);
  const p = S.pick;
  const people = Array.isArray(p) ? p.filter((v) => v !== 'cpu') : [];
  // 前に選んだ席に観戦に回した人がいれば外す（盤のゲームで席を選ぶ → カードのゲームで観戦に回す → 盤のゲームに戻す、で席に戻っていた。2026-11-04 Codex の点検の指摘）
  const q = Array.isArray(p) && p.every(ok) && new Set(people).size === people.length ? p.slice(0, n).filter((v) => !benched(v)) : [];
  for (const id of S.members) if (q.length < n && !q.includes(id) && !benched(id)) q.push(id);
  if (cpuPickable(GAMES[S.gameId])) while (q.length < n) q.push('cpu');
  for (const id of S.members) if (q.length < n && !q.includes(id)) q.push(id); // CPU を選べないゲームで人が足りないときだけ
  while (q.length < n) q.push('cpu');
  return q;
}

// 続けて遊ぶ間は、その人の色と形を変えない（2026-11-13 本人の決定。room.md「UI・UX の6回目」。描くときの直し方は util.js の col）。
// ids = 席ごとの人（pick の 'cpu' でも order の 'cpu1' でもよい）→ 席ごとの色の番号。keepColor のゲームのオンラインだけ。ほかは null（席の番号のまま）。
// 前の対局（S.colorKeep。ホストが startRound で覚える）と同じゲーム・同じ席の数なら、前にいた人は前の色、CPU は前の CPU の色を席の順に、残りの席は空いた色を小さい順に。
// ゲームを替えたら覚えた色は使わない（席の順の色に戻る）。待合室を通って同じゲームを始めたときも続けて遊んでいると見て、色を引き継ぐ（Claude の判断）
function seatColorsFor(gameId, ids) {
  if (S.mode !== 'online' || !GAMES[gameId]?.keepColor || !Array.isArray(ids) || ids.length < 2) return null;
  const n = ids.length;
  const k = S.colorKeep?.game === gameId && S.colorKeep.n === n ? S.colorKeep : null;
  const ok = (c) => Number.isInteger(c) && c >= 0 && c < n;
  const out = Array(n).fill(null);
  const used = new Set();
  const cpuCols = (k?.cpu ?? []).filter(ok);
  ids.forEach((id, i) => {
    const c = isCpu(id) ? cpuCols.shift() : k?.of?.[id];
    if (ok(c) && !used.has(c)) { out[i] = c; used.add(c); }
  });
  const free = [...Array(n).keys()].filter((c) => !used.has(c));
  return out.map((c) => c ?? free.shift());
}
function keepColors(order, colors) {
  if (!colors) { S.colorKeep = null; return; }
  S.colorKeep = {
    game: S.gameId, n: order.length,
    of: Object.fromEntries(order.map((id, i) => [id, colors[i]]).filter(([id]) => !isCpu(id))),
    cpu: order.map((id, i) => (isCpu(id) ? colors[i] : null)).filter((c) => c !== null),
  };
}
// 席の色の名前（○・黒・赤 など）を色付きで。盤のゲームの状態の欄・順番の帯・ふりかえりなどで使う
const seatMark = (game, p, tag = 'b') => `<${tag} class="pl p${col(p)}">${game.players[col(p)]}</${tag}>`;

// 待合室で決まる顔ぶれ。人がゲームの上限より多ければ、あとから来た人は観戦。
// seats(rules) を持つゲーム（麻雀）は詳細設定で人数が決まり、足りない分はすべて CPU
function lineup(game) {
  const seats = game.seats?.(rulesOf(S.gameId, S.rules)) ?? null;
  // チームで分かれるゲーム（玉入れ・綱引き）はチームの数（teamCount。綱引きの三つ巴は3。2026-11-03）の倍数にそろえる。上限もその倍数に切り下げる
  const teams = game.evenTeams ? (game.teamCount?.(rulesOf(S.gameId, S.rules)) ?? 2) : 0;
  const max = seats ?? (teams ? Math.floor(game.maxPlayers / teams) * teams : game.maxPlayers);
  const pool = S.members.filter((id) => !S.bench?.includes(id)); // bench = ホストが観戦に回した人（2026-10-26）
  const humans = pool.slice(0, max);
  const watchers = [...pool.slice(max), ...S.members.filter((id) => S.bench?.includes(id))];
  if (game.noCpu) {
    // CPU を入れないゲームでも、詳細設定で決まった数だけ入ることがある（fixedCpus。ウミガメのスープの CPU の出題者。2026-10-26）
    const c = game.fixedCpus?.(rulesOf(S.gameId, S.rules)) ?? 0;
    if (!c) return { humans, watchers, cpus: 0, seats, max };
    return { humans: pool.slice(0, max - c), watchers: [...pool.slice(max - c), ...S.members.filter((id) => S.bench?.includes(id))], cpus: c, seats, max };
  }
  let cpus = seats ? seats - humans.length
    : Math.max(0, Math.min(Math.max(S.cpus, game.minPlayers - humans.length), max - humans.length));
  // チームで分かれるゲームは全員の数をチームの数の倍数にする（足りなければ CPU を足す。上限を超えるなら減らす）
  const r = teams ? (humans.length + cpus) % teams : 0;
  if (r) cpus = humans.length + cpus + (teams - r) <= max ? cpus + teams - r : Math.max(0, cpus - r);
  return { humans, watchers, cpus, seats, max, teams };
}

/* ---------- 画面 ---------- */

// ホームへ戻ったら、出る前に見ていた位置へ（2026-12-17 本人の選択。room.md「UI・UX の34回目」の9。前はいつもいちばん上へ戻った）。
// Claude の判断: 位置はホームを出る瞬間（描き直しの前）に読んで覚える。読み込み直したときは覚えていないので上から。戻した直後にホームの一覧が描き直されて縮んでも、次の描画でもう一度合わせる
let homeY = 0;
let homeCats = 0; // ホームを出たときの、仲間の段の先頭の高さ。上の段（今日の遊び・さっき遊んだ・部屋のまとめの札）の高さが変わって戻ったら、その分も合わせる（2027-01-01。前は、見ていた札の所からずれた）
// さがしている間は、仲間の段が画面に無いので、さがした結果の段で測る（段で測ると、戻ったときにいちばん上へ飛んだ）
const catsTop = () => { const h = el('game-hits'), s = h.hidden ? el('game-list').querySelector('.foldable:not([hidden])') : h; return s?.offsetParent ? s.getBoundingClientRect().top - el('screen-home').getBoundingClientRect().top : 0; };
const backY = () => (homeY > homeCats ? homeY + catsTop() - homeCats : homeY);
// 部屋にいる間にホームの一覧の中身（今日の遊び・🔒・さっき遊んだ）が変わった印。隠れている間は描き直さず、ホームへ戻ったときに1回だけ描き直す
// （2027-01-01。前は、部屋にいる間に0時をまたぐ・広告で開ける と「今日の遊び」と 🔒 が、2本目からの対局では「さっき遊んだ」が、読み込み直すまで前のままだった）
let homeOld = false;
// 部屋を出るとき、うっかり閉じない確認の目印の履歴を戻す（history.back）。ブラウザがその履歴の位置（上）へ送り直して、戻した位置が消えていたので、送り直しは止める
// （2026-12-17。画面の位置はこのファイルが決めている）
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
function showScreen(name) {
  const wasHome = !el('screen-home').hidden;
  if (wasHome && name !== 'home') { homeY = window.scrollY; homeCats = catsTop(); }
  for (const s of document.querySelectorAll('.screen')) {
    const on = s.id === 'screen-' + name;
    const enter = on && s.hidden;
    s.hidden = !on;
    if (enter) enterFx(s, ENTER_KF); // 画面の切り替え（2026-11-06）: 隠れていた画面を出すときだけ、ふわっと
  }
  // もうホームにいるときは動かさない（部屋コードで入るときの名前の小窓の前の showScreen('home') で、覚えた古い位置へ飛んでいた。2026-12-17 の Codex の点検）
  if (name === 'home' && homeOld) renderHome();
  const toY = name === 'home' ? (wasHome ? window.scrollY : backY()) : 0;
  window.scrollTo(0, toY);
  if (toY) requestAnimationFrame(() => { const y = wasHome ? toY : backY(); if (!el('screen-home').hidden && Math.abs(window.scrollY - y) > 2) window.scrollTo(0, y); });
  keepAwake(name === 'play');
  if (name !== 'play') renderNetBanner();
  resultUp = false;
  if (name === 'home') { setBanner(true); resetGameFx(); } // 対局の画面（待合室を含む）は render が決める
  // ホームへ戻ったら盤を空にする（隠れた対局の画面に盤が残ると、ゲームのスペース・Enter の処理が残った盤を見て手を送ろうとし、
  // 部屋が無いので例外になる・ホームのボタンの Enter を横取りする。2026-11-19 Codex の点検）
  if (name === 'home') { el('board').replaceChildren(); el('board').className = 'board'; }
  if (name === 'home') { setTimeout(playFresh, FRESH_WAIT_MS); spyCats(); } // はじめて遊んだゲームの点がはじける・いまいる仲間（2026-12-06。ホームの一覧の節）
  checkLastRoom(); // さっきの部屋へ戻る（ホームのときだけ問い合わせる。ほかの画面では閉じる）
  updateSeason();
}

// ホームと待合室にだけ出す飾り（時刻で変わる空気）を出し入れする。季節の飾り（2026-11-09）は 2026-11-14 本人の依頼でやめた
function updateSeason() {
  const home = !el('screen-home').hidden;
  const lobby = !el('screen-play').hidden && S?.viewKey === 'lobby';
  updateSky(home || lobby);
}

// 時刻で変わる空気（2026-11-10 本人の選択。room.md「演出・アニメーションの3回目」）: ホームと待合室の上のほうを、端末の時計でうっすら色づける
// （朝 5〜10時・昼 10〜16時・夕方 16〜19時・夜 19〜5時。色は style.css の .sky-tint）。本人の指示で見本の最初の形より控えめ。
// 暗い色の組（color-scheme が dark のスキン。夜・墨と朱・星空）では出さない（本人が推奨を承認）。地の後ろに敷くので、札や欄の上には重ならない。
// 時刻の変わり目は1分ごとに見直す。Claude の判断: 動きを減らす設定の端末でも出す（色が変わるだけで動かないため。替わるときのふわっとした変化だけ止める）
let skyEl = null;
let skyOn = false;
const skyOf = (h) => (h >= 5 && h < 10 ? 'morning' : h >= 10 && h < 16 ? 'noon' : h >= 16 && h < 19 ? 'evening' : 'night');
function updateSky(on = skyOn) {
  skyOn = on;
  if (!skyEl) {
    skyEl = document.createElement('div');
    skyEl.className = 'sky-tint';
    skyEl.setAttribute('aria-hidden', 'true');
    document.body.prepend(skyEl);
  }
  const dark = getComputedStyle(document.documentElement).colorScheme === 'dark';
  skyEl.dataset.t = skyOf(new Date().getHours());
  skyEl.classList.toggle('on', on && !dark);
}
setInterval(() => { if (skyEl) updateSky(); }, 60000);

// 開いたときのタイトル（2026-11-09 本人の選択。出すのはその日に初めて開いたときだけ）: 「みんなの遊び場」の字を1文字ずつめくるように出し、
// 続いてホームの中身をふわっと並べる。1.5秒で終わり、どこかを押せばすぐ終わる。日付は端末に覚える（覚えられない端末では出さない）。
// 動きを減らす設定の端末と、招待リンクで部屋へ直接入ったときは出さない（ホームを通らないため）
function openingTitle() {
  if (lessMotion()) return;
  const day = new Date().toDateString();
  try {
    if (localStorage.getItem('bg-open-day') === day) return;
    localStorage.setItem('bg-open-day', day);
  } catch { return; }
  const home = el('screen-home');
  const h = home.querySelector('.home-header h1');
  const text = h.textContent;
  h.innerHTML = [...text].map((c, i) => `<span class="op-ch" style="--i:${i}">${esc(c)}</span>`).join('');
  const rest = [...home.querySelectorAll('#home-lead, .join-form, #btn-open-room, .home-tools, #game-list-title, #game-find, #game-list .tile, #game-list .cat-h')];
  rest.forEach((e, i) => { e.classList.add('op-up'); e.style.setProperty('--op', Math.min(i, 12)); });
  home.classList.add('opening');
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    home.classList.remove('opening');
    h.textContent = text;
    rest.forEach((e) => { e.classList.remove('op-up'); e.style.removeProperty('--op'); });
    document.removeEventListener('pointerdown', end, true);
  };
  document.addEventListener('pointerdown', end, true);
  // 1.5秒は、最初の1文字が動き始めてから数える（ゲームの札が多く、開いた直後の描き始めが遅れる端末では、中身が並ぶ途中で打ち切られていきなり出た。2027-01-01）
  home.addEventListener('animationstart', () => setTimeout(end, 1500), { once: true });
  setTimeout(end, 5000); // 動き始めの知らせが来なくても終える
}

/* ---------- 画面を暗くしない（2026-10-07 の18回目の案）: 対局の画面（待合室も）にいる間は、スマホの画面が勝手に消えないようにする ---------- */
// ブラウザの Screen Wake Lock を使う（iPhone は iOS 16.4 から。使えない端末では何もしない）。
// ほかのタブ・アプリへ移ると自動で外れるので、戻ってきたらかけ直す。
let wakeLock = null;
let wantWake = false;
let wakeAsking = false;
async function keepAwake(on) {
  wantWake = on;
  if (!on) {
    const w = wakeLock;
    wakeLock = null;
    try { await w?.release(); } catch { /* 無視 */ }
    return;
  }
  if (wakeLock || wakeAsking || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
  wakeAsking = true;
  try {
    const w = await navigator.wakeLock.request('screen');
    if (!wantWake) { w.release().catch(() => {}); return; }
    wakeLock = w;
    w.addEventListener('release', () => { if (wakeLock === w) wakeLock = null; });
  } catch { /* 電池の節約中などで断られたら、何もしない */ } finally {
    wakeAsking = false;
  }
}
document.addEventListener('visibilitychange', () => { if (wantWake && document.visibilityState === 'visible') keepAwake(true); });

function makeButton(text, onClick, variant = 'primary') {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn ' + variant;
  b.textContent = text;
  b.onclick = onClick;
  return b;
}

/* ---------- ゲームが変わったら名前の帯（2026-11-16 本人の依頼「遊びが変わったら上からゲーム名の表示を出して、一定時間経過で上に消えるように」） ---------- */
// 本人の選択: 約2.5秒出す・中身は名前と一言（絵は出さない）・部屋の全員の画面に出す（変えたホストにも。抽選で変わったときも）。
// Claude の判断: 見分けは描き直しのたびに「前に描いた部屋とゲーム」と比べる（ホストは newRound、ゲストは state で gameId が替わるので、どちらもここで拾える）。
//   部屋に入った直後・再読み込みの直後・別の部屋へ移ったときは出さない（変わったのではないので）。同じゲームのもう一回でも出さない。
//   押すとすぐ上へ消える。続けて変わったら前の帯を消して出し直す。動きを減らす設定の端末では、滑らせずに出して消す（知らせなので出すこと自体はやめない）。
const GAME_BANNER_MS = 2500;
let seenGame = null; // { code: 部屋コード, id: 前に描いたゲーム }
let lastBanner = null; // 最後に出した帯 { g: ゲームの id, at, said: 「に変わりました」の字の部品 }（drawnToast が見る）
// 部屋に入るとき（enterRoom）とホームを出すとき（部屋を出た・退出させられた・別のタブに譲った）に、覚えと出ている帯を捨てる
// （2026-11-16 の Codex の点検。前は部屋を出ても覚えが残り、出ている間にゲームが変わった同じ部屋へ入り直すと、入った直後に帯が出た。出ている帯もホームに残った）
function resetGameFx() {
  seenGame = null;
  document.querySelector('.game-banner')?.remove();
}
function gameChangeFx() {
  if (S.mode !== 'online' || !S.gameId) return;
  const prev = seenGame;
  seenGame = { code: S.code, id: gameNow() };
  if (!prev || prev.code !== S.code || prev.id === gameNow() || !GAMES[gameNow()]) return;
  document.querySelector('.game-banner')?.remove();
  const b = document.createElement('div');
  b.className = 'game-banner';
  b.setAttribute('role', 'status');
  const name = document.createElement('b');
  name.textContent = GAMES[S.gameId].name;
  const said = document.createElement('span');
  const drawn = lastDrawn?.g === S.gameId && Date.now() - lastDrawn.at < DRAWN_MS; // 抽選で決まった（drawnToast の上）
  said.textContent = drawn ? drawnText(lastDrawn) : prev.id ? 'に変わりました' : 'に決まりました'; // prev.id が無い = 決めずに開いた部屋（gameNow）
  lastBanner = { g: S.gameId, at: Date.now(), said };
  b.append(name, said);
  let timer = 0;
  const hide = () => {
    clearTimeout(timer);
    b.classList.remove('show');
    setTimeout(() => b.remove(), lessMotion() ? 0 : 350);
  };
  b.onclick = hide;
  document.body.append(b);
  requestAnimationFrame(() => requestAnimationFrame(() => b.classList.add('show'))); // 一度上に置いてから下ろす（同じ描き替えで足すと滑らない）
  timer = setTimeout(hide, GAME_BANNER_MS);
}

// お知らせが下のボタンを隠さない（2026-12-06。UI・UX の24回目の6）: 下に留めた段（待合室の「始める」「準備OK」の #dock）がある間は、お知らせをその段のすぐ上に出す。
// Claude の判断: 段の高さは ResizeObserver で見張って --dock-h に入れる（お知らせを出すときに測らない。描き直しの途中で高さを読まない決まりのため）。
// 段が隠れている（ホーム・対局の画面）ときは 0 で、今までどおり下から 24px。結果の画面の「もう一回」の段は下に留めていない（#controls の中）ので変わらない
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(([e]) => {
    const h = Math.round(e.borderBoxSize?.[0]?.blockSize ?? e.contentRect.height);
    document.documentElement.style.setProperty('--dock-h', `${h}px`);
  }).observe(el('dock'), { box: 'border-box' }); // 余白も見張る（広告の帯が出ると段は余白だけ高くなり、お知らせが段に 9px 重なった。2026-12-26）
  new ResizeObserver(() => liftGets()).observe(el('toast'));
}
// 結果のあとの札（showGets の .get-pop）は、お知らせが出ている間だけ、その上まで上がる（2027-01-02。くじの結果などがメダルの名前に重なった）
function liftGets() {
  const h = Math.ceil(el('toast').getBoundingClientRect().height);
  document.querySelector('.get-pop')?.style.setProperty('--toast-h', `${h ? h + 8 : 0}px`);
}
// 続けて出たお知らせを積む（2026-12-08 本人の選択。room.md「UI・UX の28回目」の3）: #toast は入れ物で、お知らせ1枚ずつ（.toast-it）を下へ足す。
// TOAST_MAX 枚まで積み、あふれたら古いものから消す。who（部屋の人の id）を渡すと、その人の丸（voterMark。マークか名前の1文字目）を頭に付ける。
// Claude の判断: 同じ文が出ている間にまた来たら、積まずに出し直す（連打で同じ文が3枚並ばない）。積んでいる間に出た分は、読む間を足して長めに出す
const TOAST_MAX = 3;
const TOAST_MS = 2200;
const TOAST_MORE_MS = 1000;
function toast(text, who = null) {
  const box = el('toast');
  for (const x of [...box.children]) if (x.dataset.t === text) x.remove();
  while (box.childElementCount >= TOAST_MAX) box.firstElementChild.remove();
  const t = document.createElement('div');
  t.className = 'toast-it';
  t.dataset.t = text;
  if (who && S?.members?.includes(who)) t.append(voterMark(who));
  const m = document.createElement('span'); // 直に入れると、横に並べる入れ物の中で文が CPU の顔の所で分かれる
  m.textContent = text;
  t.append(m);
  const more = box.childElementCount ? TOAST_MORE_MS : 0;
  box.append(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 200); }, TOAST_MS + more);
}

/* ---------- リアクション（2026-10-06 本人の決定）: 対局中にだれでも短い言葉を送り、みんなの画面に少しだけ出す ---------- */

/* CPU のひとこと（2026-10-07 の21回目の案）は 2026-10-30 本人の依頼でやめた。古い版のホストが送る type: 'cpusay' は受け取っても何もしない。 */

const REACTIONS = ['ナイス！', 'おしい！', 'えー！', 'やった！', 'まって！', 'ｗ']; // 言葉は本人が選んだ
const REACT_GAP_MS = 1200; // 1人がこれより短い間に送った分は出さない（連打で画面が埋まらないように）
const reactAt = {}; // 人の id → 最後に出した時刻

function showReaction(id, w) {
  if (!Number.isInteger(w) || !REACTIONS[w] || S?.hidden?.includes(id)) return;
  const now = Date.now();
  if (now - (reactAt[id] ?? 0) < REACT_GAP_MS) return;
  reactAt[id] = now;
  const who = id === S?.myId ? 'あなた' : nameOf(id);
  // 同じリアクションをまとめる（2026-11-18 本人の選択。room.md「UI・UX の9回目」）: 同じ言葉の吹き出しがまだ出ていれば、新しく出さずに
  // その吹き出しを「ナイス！ ×4」にして、送った人の名前を足し、出しておく時間をそこから数え直す。
  // Claude の判断: 数えるのは届いた回数（同じ人がまた送っても1つ増える。名前は1回だけ）。名前は3人まで出し、それより多ければ「ほか○人」
  const same = [...(el('reactions')?.children ?? [])].reverse().find((b) => b.dataset.word === REACTIONS[w]);
  if (same) { mergeBubble(same, who); return; }
  const b = showBubble(who, REACTIONS[w]);
  b.dataset.word = REACTIONS[w];
  b.names = [who];
  b.count = 1;
}

function mergeBubble(b, who) {
  b.count += 1;
  if (!b.names.includes(who)) b.names.push(who);
  const more = b.names.length - 3;
  b.querySelector('small').textContent = b.names.slice(0, 3).join('・') + (more > 0 ? ` ほか${more}人` : '');
  let x = b.querySelector('.react-x');
  if (!x) {
    x = document.createElement('span');
    x.className = 'react-x';
    b.append(x);
  }
  x.textContent = `×${b.count}`;
  if (!lessMotion()) {
    x.classList.remove('bump'); void x.offsetWidth; x.classList.add('bump');
  }
  // 消える動き（CSS の react-out）は動きを減らす設定でも動くので、いつも数え直す（2026-11-18 の Codex の点検）
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = `react-out .4s ease-in ${BUBBLE_MS - 400}ms forwards`;
  clearTimeout(b.timer);
  b.timer = setTimeout(() => b.remove(), BUBBLE_MS);
}

// 画面の上に名前と言葉の吹き出しを2.6秒出す（リアクション）
function showBubble(name, text, cls = '') {
  let box = el('reactions');
  if (!box) {
    box = document.createElement('div');
    box.id = 'reactions';
    box.className = 'reactions';
    box.setAttribute('aria-live', 'polite');
    document.body.append(box);
  }
  const b = document.createElement('div');
  b.className = 'react-bubble' + (cls ? ' ' + cls : '');
  const who = document.createElement('small');
  who.textContent = name; // 名前は外から来た文字なので textContent
  const word = document.createElement('b');
  word.textContent = text;
  b.append(who, word);
  box.append(b);
  while (box.children.length > 5) box.firstChild.remove();
  b.timer = setTimeout(() => b.remove(), BUBBLE_MS);
  return b;
}
const BUBBLE_MS = 2600;

// 対局の画面の下の段に出すリアクションのボタン（オンラインだけ。観戦の人も送れる）
function appendReactions() {
  if (S.mode !== 'online' || !S.order) return;
  const bar = document.createElement('div');
  bar.className = 'react-bar';
  REACTIONS.forEach((t, w) => {
    const b = makeButton(t, () => {
      if (Date.now() - (reactAt[S.myId] ?? 0) < REACT_GAP_MS) return;
      send({ type: 'react', w }, 0);
      showReaction(S.myId, w);
    }, 'ghost small');
    bar.append(b);
  });
  menuCtl().append(bar);
}

const playersText = (g) => (g.minPlayers === g.maxPlayers ? `${g.minPlayers}人` : `${g.minPlayers}〜${g.maxPlayers}人`);

/* ---------- お気に入り（2026-10-07 本人の決定）: ホーム画面のゲームに ★ を付けると、一覧の先頭に並ぶ ---------- */
// Claude の判断: 端末ごとに覚える（localStorage の bg-favs）。「ゲームを変える」の小窓でも一番上の段に並べる。付けた順でなく、いつもの並びのまま先頭へ寄せる。
const FAV_KEY = 'bg-favs';
function favorites() {
  try {
    const a = JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]');
    return Array.isArray(a) ? a.filter((id) => GAMES[id]?.ready) : [];
  } catch { return []; }
}
function toggleFavorite(id) {
  const now = favorites();
  const next = now.includes(id) ? now.filter((x) => x !== id) : [...now, id];
  try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* 覚えられなくても、この画面では使える */ }
}
// お気に入りを先頭に寄せたゲームの並び
function gameOrder() {
  const favs = favorites();
  return [...GAME_ORDER.filter((id) => favs.includes(id)), ...GAME_ORDER.filter((id) => !favs.includes(id))];
}

// お気に入りの ★ がはじけて、札が先頭の段へ滑る（2026-12-08 本人の選択。room.md「UI・UX の28回目」の10）: ★ を付けたとき、星が大きくなって粒が散り、
// 小窓の絵の所からその遊びの札が、ホームの「お気に入り」の段の自分の場所へ滑っていく（段が画面の上に隠れているときは、画面の上へ出ていく）。
// Claude の判断: 外すときは動かさない（★ が ☆ に戻るだけ。段から消える札を追わせない）。札は小窓の幕より上に重ねる写しで、着いたら消す。動きを減らす端末では出さない
const FAV_FLY_MS = 480;
function favFx(star, from, id) {
  if (lessMotion()) return;
  star.classList.remove('pop');
  void star.offsetWidth;
  star.classList.add('pop');
  for (let k = 0; k < 8; k++) {
    const p = document.createElement('span');
    p.className = 'fav-spark';
    p.style.setProperty('--dx', `${Math.cos((k * Math.PI) / 4) * 26}px`);
    p.style.setProperty('--dy', `${Math.sin((k * Math.PI) / 4) * 26}px`);
    star.append(p);
    setTimeout(() => p.remove(), 520);
  }
  const dest = el('game-list').querySelector(`.game-cat[data-cat="fav"] .tile[data-id="${id}"]`);
  if (!dest?.offsetParent || !from) return; // 字でさがしている間は、行き先の段が出ていない（2026-12-28）
  const a = from.getBoundingClientRect();
  const b = dest.getBoundingClientRect();
  const fly = dest.cloneNode(true);
  fly.classList.add('fav-fly');
  fly.setAttribute('aria-hidden', 'true');
  fly.tabIndex = -1;
  // 着く所: 段が画面の中ならその札の場所、上に隠れていれば画面の上の外
  const toY = b.bottom > 0 ? b.top : -b.height - 20;
  Object.assign(fly.style, { left: `${b.left}px`, top: `${toY}px`, width: `${b.width}px`, height: `${b.height}px` });
  document.body.append(fly);
  const dx = a.left + a.width / 2 - (b.left + b.width / 2);
  const dy = a.top + a.height / 2 - (toY + b.height / 2);
  dest.style.visibility = 'hidden';
  const done = () => { fly.remove(); dest.style.visibility = ''; };
  const an = fly.animate([{ transform: `translate(${dx}px, ${dy}px) scale(.6)`, opacity: 0.4 }, { opacity: 1, offset: 0.2 }, { transform: 'none', opacity: 1 }],
    { duration: FAV_FLY_MS, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  an.onfinish = done;
  an.oncancel = done;
}

// 部屋を作る・同じ画面で遊ぶことができる端末か。App Store 版は合言葉なしでだれでも（2026-10-17 本人の決定。外さないと審査の人が試せない）
const canHost = () => IS_APP || isOwner();

/* ---------- ゲームの文字検索（2026-10-26 本人の依頼）: ホーム画面の一覧を、名前・読み・説明で絞り込む ---------- */
// Claude の判断: カタカナはひらがなにそろえ、漢字の名前は READING の読みでも当たるようにした。種類の言葉（かーど・ばん など）も足した。
const CARD_WORDS = 'かーど とらんぷ ふだ';
const READING = {
  tictactoe: 'まるばつ ばん', connect4: 'よんもくならべ ばん', reversi: 'りばーし ばん', gomoku: 'ごもくならべ ばん', dots: 'てんとせん ばん', mancala: 'まんから ばん',
  kaisen: 'かいせんげーむ ばん', colors: 'いろあわせ ' + CARD_WORDS, daifugo: 'だいふごう だいひんみん ' + CARD_WORDS, poker: 'ぽーかー ' + CARD_WORDS, speed: 'すぴーど ' + CARD_WORDS,
  babanuki: 'ばばぬき ' + CARD_WORDS, doubt: 'だうと ' + CARD_WORDS, sevens: 'しちならべ ' + CARD_WORDS, blackjack: 'ぶらっくじゃっく ' + CARD_WORDS, hitai: 'ひたいかーど ' + CARD_WORDS,
  hitblow: 'ひっとあんどぶろー すうじ', sensou: 'せんそう わりばし ゆび てあそび', yubisuma: 'ゆびすま てあそび', tamebeam: 'ためてびーむ てあそび', memory: 'しんけいすいじゃく ' + CARD_WORDS,
  yacht: 'よっと さいころ', seri: 'せりあい ' + CARD_WORDS, nim: 'いしとりげーむ', flags: 'はたあげ', kanji: 'なんどくかんじ くいず', make10: 'てんぱずる めいくてん すうじ けいさん さんすう', targets: 'まとのはやおし まとあて', mikiri: 'みきり はやおし せつなのみきり いあい', iroji: 'いろちがいはやおし いろ はやおし', bingo: 'びんご', sugoroku: 'すごろく さいころ', taru: 'かいぞくのたる たる けん', meiro: 'めいろはやぬけ めいろ',
  heitai: 'へいのふりわけ へいたい せんじょう よみあい', oni: 'みえないおにごっこ おにごっこ おに ばん', race: 'ほうがんしれーす れーす くるま ばん',
  cup: 'こっぷのどれ こっぷ かっぷ たま しゃっふる', seesaw: 'しーそーにのせる しーそー おもり ばらんす', wanage: 'わなげ わ なげる よこどり えんにち まつり', cloth: 'てーぶるくろすひき くろす てーぶる さら えんかい かくしげい', ousama: 'おうさまげーむ おうさま めいれい らくがき えんかい', tsoccer: 'てーぶるさっかー さっかー ふーずぼーる にんぎょう ぼう ごーる げーむせんたー', keshigomu: 'けしごむおとし けしごむ つくえ はじく がっこう やすみじかん', slotcar: 'すろっとかー くるま れーす はちのじ あくせる かーぶ', beach: 'びーちふらっぐす はた すなはま うみ はしる かけっこ はやおし', mizukiri: 'みずきり いし かわ なげる はねる たいみんぐ', strike: 'すとらっくあうと やきゅう たま なげる まと いた ばってぃんぐせんたー', suika: 'すいかわり すいか めかくし うみ すなはま こえ なつ', sunayama: 'すなやまくずし すなやま すな やま ぼうたおし ぼう はた すなば',
  katachi: 'かたちかき かたち えかき まる さんかく しかく ほし はーと ひとふで', rhythm: 'りずむまね りずむ たいこ おと たいみんぐ',
  kaijo: 'ばくだんかいじょ ばくだん かいじょ せつめいしょ ぱずる はやとき',
  tokei: 'とけいあわせ とけい じこく はり じかん', tenbin: 'てんびんあて てんびん にせもの おもさ すいり',
  matchbo: 'まっちぼうぱずるはやとき まっち ぼう しき けいさん ひらめき', okane: 'おかねぴったりばらい おかね こぜに さつ かいもの けいさん',
  tenkai: 'てんかいずあて てんかいず りったい ずけい さんすう はやおし',
  nazo: 'なぞなぞはやおし なぞなぞ くいず ことば ひらめき はやおし', goji: 'まちがいじさがし ごじ かんじ もじ はやおし',
  suretsu: 'かずのきまりあて すうれつ すうじ きまり さんすう はやおし', mizu: 'みずはかり みず いれもの ぱずる さんすう',
  tataite: 'たたいてかぶってじゃんけん じゃんけん はやおし てあそび',
  sakkaku: 'めのさっかくくいず さっかく め くいず はやおし', michi: 'みちあんないはやおし みち ちず ほうがく はやおし',
  kakudo: 'かくどあわせ かくど めぶんりょう さんすう ずけい', nukekazu: 'ぬけたかずさがし すうじ さがす はやおし',
  chicken: 'ちきんれーす くるま ぶれーき がけ あくしょん',
  yaminabe: 'やみなべ なべ ぐ ながぐつ おにく たべもの', keiba: 'けいばのよそう けいば うま よそう れーす かけ', kabu: 'かぶとれーだー かぶ とれーど ちゃーと かいもの おかね うりかい',
  hitogomi: 'ひとごみさがし ひと さがす とくちょう はやおし', hiyoko: 'ひよこかぞえ ひよこ かぞえる すうじ はやおし',
  iraira: 'いらいらぼう いらいら みち かべ あくしょん',
  todofuken: 'とどうふけんたっち とどうふけん ちず にほん ちり くいず', meoshi: 'めおしそろえ めおし すろっと そろえる たいみんぐ',
  isutori: 'いすとりげーむ はやおし', cube4: 'りったいよんもくならべ ばん', kaidan: 'じゃんけんかいだん ぐりこ じゃんけん てあそび', atodashi: 'あとだしじゃんけん はやおし じゃんけん', bowling: 'ぼうりんぐ あくしょん', tsuna: 'つなひきれんだ つなひき あくしょん', eitango: 'えいたんごくいず えいご たんご すぺる いみ', kaburi: 'かぶったらぜろてん かぶり すうじ よみあい', anzan: 'ふらっしゅあんざん あんざん けいさん たしざん さんすう すうじ', golf: 'みにごるふ ごるふ ぱたーごるふ あくしょん', billiards: 'びりやーど ないんぼーる たまつき あくしょん', darts: 'だーつ まと なげる あくしょん', nawa: 'おおなわとび なわとび なわ じゃんぷ あくしょん', fukuwarai: 'ふくわらい かお おしょうがつ', oogiri: 'おおぎり おもしろ とうひょう ことば', kotoba: 'ことばさがし わーどさーち もじさがし ことば ひらがな はやおし', oxquiz: 'まるばつくいず まるばつ おーえっくす くいず ざつがく はやおし', mannaka: 'まんなかのかんじ わどうかいちん かんじ くいず じゅくご', numtouch: 'すうじたっち たっちざなんばー すうじ はやおし',
  pittari: 'ぴったりすとっぷ', kioku: 'きおくりれー', typing: 'たいぴんぐはやうち', danmaku: 'だんまくかいひ あくしょん', tamaire: 'たまいれ あくしょん', machigai: 'まちがいさがし',
  bombs: 'にしょくばくだんさばいばる あくしょん', umigame: 'うみがめのすーぷ くいず', wordwolf: 'わーどうるふ', ishin: 'いしんでんしん くいず', karuta: 'ことわざかるた はやとり', acchi: 'あっちむいてほい じゃんけん てあそび', daruma: 'だるまさんがころんだ あくしょん', slide: 'じゅうごぱずる すらいどぱずる すうじ', nanpure: 'なんぷれ なんばーぷれーす すうじ ぱずる', jinro: 'じんろう', oekaki: 'おえかきあて え', hockey: 'えあほっけー あくしょん',
  amida: 'あみだくじじんとり あみだ', narabe: 'ならべかえことば あなぐらむ もじ', kingyo: 'きんぎょすくい まつり あくしょん', tower: 'つみあげたわー ぶろっく あくしょん',
  fusen: 'ふうせんふくらまし ふうせん ばるーん どきょう',
  kage: 'しるえっとくいず かげ しるえっと えもじ はやおし くいず',
  hane: 'はねつき はごいた おしょうがつ たいみんぐ あくしょん',
  kachikan: 'かちかんならべ かちかん きょうりょく すうじ ことば いと',
  tsunagi: 'すうじつなぎはやとき なんばーりんく せん つなぐ ぱずる はやとき',
  sumo: 'かみずもう とんとんずもう すもう あくしょん',
  nearpin: 'にあぴんくいず にあぴん ちかい すうじ くいず',
  kanjiplus: 'かんじたしざん かんじ たしざん ぶしゅ くいず はやおし',
  jigsaw: 'じぐそーはやとき じぐそー ぱずる え はやとき',
  hitofude: 'ひとふでがきはやとき ひとふでがき ひとふで せん ぱずる はやとき',
  kabe: 'かべおきれーす かべ れーす ばん', akari: 'あかりのじんとり あかり じんとり ばん', omosa: 'おもさのてばん おもさ てばん とけい ばん', tasuu: 'たすうけつのじんち たすうけつ じんち いし ばん', utsuri: 'いろうつりよんもく いろうつり よんもく こま ばん', yajirushi: 'やじるしのばん やじるし ばん', shio: 'みちしおのしま みちしお しお しま いし ばん', sukumi: 'さんすくみのこま さんすくみ じゃんけん ぐー ちょき ぱー こま ばん', hasami: 'はさみしょうぎ ばん', shogi: 'しょうぎ ばん', mahjong: 'まーじゃん',
};
const toHira = (t) => String(t ?? '').toLowerCase().replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/\s+/g, '');
const gameHay = (id) => toHira(`${GAMES[id].name}${READING[id] ?? ''}${GAMES[id].desc ?? ''}`);
// 文字検索（2026-10-26）: 名前・読み・説明で札を絞る。当たる札の無い仲間は、見出しも仲間へ飛ぶボタンも隠す
// ホームに人数で絞る札（2026-12-03 本人の選択。room.md「UI・UX の21回目」）: 検索の欄の下の「2人・3〜4人・5人以上」。押すとその人数で遊べるゲームだけ残し、
// 残った札が前の場所から詰まって並び直す（FLIP）。もう一度押すと外れる。文字検索と一緒に効く。覚えない（ホームを開き直すと外れている）。
// 遊べる人数（Claude の判断）: 人が全員席に着ける（CPU は足りない分を埋めるので、CPU なしのゲームだけ最低人数も見る）。
//   カードなど（multi）は maxPlayers、盤と毎フレーム動くゲームは seatCount を詳細設定の選び方ごとに試した一番大きい席の数（無ければ2）。
//   「3〜4人」は3人か4人のどちらかで遊べるゲーム（3人までの立体四目並べも残す）。部屋は観戦を入れて10人まで入れるが、観戦は数えない
const PEOPLE = [{ k: '2', label: '👥 2人', ns: [2] }, { k: '34', label: '3〜4人', ns: [3, 4] }, { k: '5', label: '5人以上', ns: [5] }];
let peopleOn = '';
const seatMax = {};
function maxSeats(g) {
  if (seatMax[g.id] !== undefined) return seatMax[g.id];
  let n = g.multi ? g.maxPlayers ?? 2 : 2;
  if (!g.multi && g.seatCount) {
    const defs = Object.fromEntries((g.settings ?? []).map((x) => [x.key, x.def]));
    for (const x of g.settings ?? []) for (const [c] of x.choices ?? []) n = Math.max(n, g.seatCount({ ...defs, [x.key]: c }) ?? 2);
  }
  return (seatMax[g.id] = n);
}
const fitsPeople = (id) => {
  const g = GAMES[id];
  const p = PEOPLE.find((x) => x.k === peopleOn);
  return !p || p.ns.some((n) => n <= maxSeats(g) && (!g.noCpu || n >= (g.minPlayers ?? 2)));
};
function renderPeople() {
  const box = el('game-people');
  if (!box || box.childElementCount) return;
  for (const p of PEOPLE) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cat-btn people-btn';
    b.dataset.k = p.k;
    b.textContent = p.label;
    b.setAttribute('aria-pressed', 'false');
    b.onclick = () => {
      peopleOn = peopleOn === p.k ? '' : p.k;
      sift();
    };
    box.append(b);
  }
  // 「まだ」で絞る（2026-12-22 本人の選択。room.md「UI・UX の38回目」の3）: この端末でまだ遊んでいないゲーム（札の角に点が付くもの）だけを残す札。人数・検索と一緒に効き、人数の札と同じく覚えない。
  // Claude の判断: 札にいまの本数を出す。1本も遊んでいない端末と全部遊んだ端末では出さない（押しても何も変わらないため）
  const nb = document.createElement('button');
  nb.type = 'button';
  nb.className = 'cat-btn people-btn new-btn';
  nb.innerHTML = '<i class="nb-dot" aria-hidden="true"></i>まだ <b></b>';
  nb.onclick = () => { newOnly = !newOnly; sift(); };
  box.append(nb);
}
let newOnly = false;
const isFresh = (id) => freshPlayed.has(id) || !(playedGames()[id]?.p > 0); // freshPlayed: 遊んだばかりで、点がはじけるのをまだ見せていない（2026-12-06。playFresh）
// この端末で1本でも遊んだか。1本も遊んでいない端末では「まだ遊んでいない」点を付けない（2026-12-28。全部の札に付いて、何の印か分からなかった。room.md「UI・UX の40回目」）。
// dotsOn = いま出ているホームの一覧を、点を付ける形で描いたか（はじめての1本のあと、ホームへ戻ったときに playFresh が描き直す）
const anyPlayed = () => Object.values(playedGames()).some((g) => g?.p > 0);
let dotsOn = false;
// 仲間の札を5つとも見せる（2026-12-28 本人の選択。room.md「UI・UX の40回目」の1）: ホームとゲームを変える小窓の、仲間へ飛ぶ札。絵と短い字（CATEGORIES の icon・short）で、
// 画面の幅を等分する（前は横に送る列で、5つ目が 76px のうち 3px しか見えていなかった）。一覧の見出しは今までどおり name。
// Claude の判断: 字の大きさは札の幅に合わせる（style.css の .game-cats。iPhone の字は1文字が同じ幅で、パソコンで見るより広いため）
function catFace(b, key) {
  const c = CATEGORIES.find((x) => x.key === key);
  b.innerHTML = `<i aria-hidden="true">${c.icon}</i><span>${c.short}</span>`;
  b.setAttribute('aria-label', c.name);
}
const fitsSift = (id) => fitsPeople(id) && (!newOnly || isFresh(id));
// 絞る札の色と「まだ」の本数
function syncSift() {
  const box = el('game-people');
  const nb = box.querySelector('.new-btn');
  if (!nb) return;
  const all = GAME_ORDER.filter((id) => GAMES[id].ready);
  const n = all.filter(isFresh).length;
  if (!n || n === all.length) newOnly = false;
  nb.hidden = !n || n === all.length;
  nb.querySelector('b').textContent = String(n);
  nb.setAttribute('aria-label', `まだ遊んでいないゲームだけ（${n}本）`);
  for (const x of box.children) x.setAttribute('aria-pressed', String(x === nb ? newOnly : x.dataset.k === peopleOn));
}
// ホームに出ている札（一覧と、さがした結果）
const homeTiles = () => document.querySelectorAll('#game-list .tile, #game-hits .tile');
// 絞る札を押したとき: 絞り直して、残った札を前の場所から滑らせる
function sift() {
  const seen = (t) => t.offsetParent && !t.closest('.foldable:not(.open)'); // 畳んだ仲間の札（2026-12-06）は見えていないので、前の場所から動かさない
  const tiles = [...homeTiles()].filter(seen);
  const before = new Map(tiles.map((t) => [t, t.getBoundingClientRect()])); // 押したとき（描き直しの途中ではない）に測る
  filterGames();
  if (lessMotion()) return;
  for (const t of homeTiles()) {
    if (!seen(t)) continue;
    const a = before.get(t), r = t.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) continue; // 見えている札だけ動かす
    t.animate(a ? [{ transform: `translate(${a.left - r.left}px, ${a.top - r.top}px)` }, { transform: 'none' }] : [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.4,0,.2,1)' });
  }
}
// さがした結果を1つの段に（2026-12-28 本人の選択。room.md「UI・UX の40回目」の2）: 字でさがしている間は、仲間の見出しと重なり（お気に入り・仲間の両方に出る札）をやめ、
// 当たったゲームを1つの段（ホームは #game-hits、ゲームを変える小窓は .game-hits）に1回ずつ並べる。仲間へ飛ぶ札の所には本数を出す。人数・「まだ」だけで絞るときは今までどおり見出しで分ける。
// Claude の判断: 並びは 名前か名前の読みがちょうど同じ → その頭が合う → 途中で合う → そのほかの読みの言葉（かーど など）→ 説明の文だけで当たる の順（同じ組の中は一覧の並び）。
//   札は前に出ていた物を使い回す（1文字打つたびに作り直さない。人数の札を押したときに前の場所から滑る）
function searchHits(q, ok = () => true) {
  const rank = (id) => {
    const name = toHira(GAMES[id].name), words = (READING[id] ?? '').split(' ').map(toHira);
    const own = [name, words[0] ?? ''];
    return own.includes(q) ? 0 : own.some((w) => w.startsWith(q)) ? 1 : own.some((w) => w.includes(q)) ? 2 : words.some((w) => w.includes(q)) ? 3 : 4;
  };
  return GAME_ORDER.filter((id) => GAMES[id].ready && ok(id) && gameHay(id).includes(q)).map((id) => [rank(id), id]).sort((a, b) => a[0] - b[0]).map(([, id]) => id);
}
// 結果の段 box に札を並べ、本数を num に出す。q が空なら段も本数も隠す。「絵」（打った字）は、さがす欄が隠れている間だけ見える（style.css の .hit-n）
function showHits(box, num, q, raw, ids, makeTile) {
  const old = new Map([...box.children].map((t) => [t.dataset.id, t]));
  box.hidden = !ids.length;
  box.replaceChildren(...ids.map((id) => old.get(id) ?? makeTile(id)));
  num.hidden = !ids.length; // 1本も無いときは「見つかりませんでした」が出る
  if (!ids.length) return;
  const said = document.createElement('span');
  said.textContent = `「${raw.trim()}」`;
  num.replaceChildren(said, `${ids.length}本`);
}
function filterGames() {
  const raw = el('game-search')?.value ?? '';
  const q = toHira(raw);
  const hits = q ? searchHits(q, fitsSift) : [];
  el('screen-home').classList.toggle('hitting', !!q); // 一覧と仲間へ飛ぶ札を隠す
  showHits(el('game-hits'), el('game-hit-n'), q, raw, hits, (id) => gameTile(id, favorites().includes(id)));
  syncSift();
  const narrow = !!q || !!peopleOn || newOnly;
  el('game-find').classList.toggle('sifting', narrow); // 1段に畳んだ帯の 🔍 に色（隠れた段で絞っていることが分かるように）
  const folded = foldedCats();
  el('game-list').classList.toggle('narrow', narrow);
  let shown = 0;
  for (const sec of el('game-list').children) {
    if (sec.dataset.cat === 'recent') { sec.hidden = narrow; continue; } // さっき遊んだ（2026-11-17）は検索・人数で絞っている間は出さず、見つかった数にも入れない
    let n = 0;
    for (const t of sec.querySelectorAll('.tile')) {
      const hit = (!q || gameHay(t.dataset.id).includes(q)) && fitsSift(t.dataset.id);
      t.hidden = !hit;
      if (hit) n++;
    }
    sec.hidden = !n;
    // 絞っている間の見出しは、いま出ている本数にする（2026-12-22。前は「5人以上」で1枚だけ残っても「盤のゲーム 14/22」のままだった）。仲間の見出しの「◯本」は style.css の .narrow .cat-tog
    const hd = sec.querySelector('.cat-h');
    if (hd?.dataset.nm) hd.textContent = `${hd.dataset.nm}（${n}）`;
    else if (sec.classList.contains('foldable')) hd.firstChild.dataset.hit = String(n);
    if (sec.classList.contains('foldable')) setCatOpen(sec, narrow || !folded.includes(sec.dataset.cat), false); // 絞っている間は畳んだ仲間も開いて見せる（2026-12-06）
    const chip = el('game-cats').querySelector(`[data-cat="${sec.dataset.cat}"]`);
    if (chip) chip.hidden = !n;
    shown += n;
  }
  const none = shown === 0 && el('game-list').children.length > 0;
  el('game-search-none').hidden = !none;
  showMaybe(el('game-maybe'), none ? nearGames(q, fitsSift) : [], (id) => gameTile(id, favorites().includes(id)));
  spyCats();
}

/* ---------- ホームの一覧: 仲間を畳む・遊んだ数の帯・いまいる仲間・もしかして（2026-12-06 本人の選択。room.md「UI・UX の24回目」の 2・13・12・14） ---------- */
// 2 仲間を畳む: 仲間（CATEGORIES）の見出しを押すと、その仲間の札が畳まれる（もう一度押すと開く）。畳んだ見出しには中の絵を PEEK_N 個まで小さく並べる。
//   どれを畳んだかは端末が覚える（FOLD_KEY）。検索・人数で絞っている間は畳んだ仲間も開いて見せ、見出しは押しても動かない。
//   Claude の判断: 畳めるのは仲間だけ（今日の遊び・開けた遊び・さっき遊んだ・お気に入りは畳まない）。仲間へ飛ぶ札で飛んだ先が畳まれていたら開く（開いたと覚える）。
//   ゆっくり開け閉めするのは見出しか仲間へ飛ぶ札を押したときだけ（.folding。絞り込みで開け閉めするときにも動かすと、人数の札の「詰まって並び直す」が途中の高さを測ってしまう）。
// 13 遊んだ数の帯: 仲間の見出しに「4/22」（この端末で遊んだゲームの数 / その仲間のゲームの数）と細い帯。遊んでホームへ戻ると、その札の点がはじけて消え、帯が1つ伸びる。
//   遊んだと記録されたゲームを freshPlayed にためておき、ホームが出ていて札・見出しが画面に入ったときに動かす（playFresh。それまでは、描き直しても点と数は前のまま）。
// 12 いまいる仲間: 一覧を送るのに合わせて、上に残る帯のすぐ下に来ている仲間の札（仲間へ飛ぶボタン）に色を付ける（spyCats）。
//   Claude の判断: 上の帯が画面の上に貼り付く前（ホームの頭を見ている間）と、仲間でない段（お気に入り など）にいる間は、どの札にも色を付けない。
// 14 もしかして: 検索で1つも見つからないとき、読みが近いゲームを「もしかして」の札で出す（nearGames。ゲームを変える小窓も同じ）。
const FOLD_KEY = 'bg-cat-fold';
const PEEK_N = 5;
const foldedCats = () => { const v = readJson(FOLD_KEY); return Array.isArray(v) ? v.filter((k) => typeof k === 'string') : []; };
function setCatOpen(sec, open, slow) {
  clearTimeout(sec.foldTimer);
  sec.classList.toggle('folding', slow && !lessMotion());
  if (slow) sec.foldTimer = setTimeout(() => sec.classList.remove('folding'), 400);
  sec.classList.toggle('open', open);
  sec.querySelector('.cat-tog').setAttribute('aria-expanded', String(open));
}
function toggleCat(sec, open) {
  if (el('game-list').classList.contains('narrow')) return;
  setCatOpen(sec, open, true);
  const now = foldedCats().filter((k) => k !== sec.dataset.cat);
  if (!open) now.push(sec.dataset.cat);
  try { localStorage.setItem(FOLD_KEY, JSON.stringify(now)); } catch { /* 覚えられなくても畳める */ }
}
// 仲間の見出し（畳むボタン・遊んだ数・帯・畳んだときに出す中の絵）。絵と名前はコードに書いたものなので HTML のまま入れてよい
function catHead(sec, name, ids) {
  const hd = document.createElement('h3');
  hd.className = 'cat-h';
  const played = ids.filter((id) => playedGames()[id]?.p > 0 && !freshPlayed.has(id)).length;
  hd.innerHTML = `<button type="button" class="cat-tog" aria-expanded="true"><span class="tw" aria-hidden="true">▼</span><span class="cat-nm">${name}</span><span class="pg"><b>${played}</b>/${ids.length}</span><span class="bar" aria-hidden="true"><i></i></span><span class="peek" aria-hidden="true">${ids.slice(0, PEEK_N).map((id) => GAMES[id].icon).join('')}${ids.length > PEEK_N ? '…' : ''}</span></button>`;
  hd.querySelector('.pg').setAttribute('aria-label', `${ids.length}のうち${played}を遊びました`);
  hd.querySelector('.bar i').style.setProperty('--p', String(played / ids.length));
  sec.dataset.played = String(played);
  sec.dataset.total = String(ids.length);
  hd.firstChild.onclick = () => toggleCat(sec, !sec.classList.contains('open'));
  return hd;
}
let freshPlayed = new Set(); // 遊んだと記録されたが、ホームの札の点をまだはじけさせていないゲーム
const FRESH_WAIT_MS = 600; // ホームが出てから点がはじけ始めるまで（画面の切り替えの動きが終わってから）
function playFresh() {
  if (!freshPlayed.size || el('screen-home').hidden) return;
  if (!dotsOn) renderHome(); // はじめての1本を遊んだ: ほかの札に「まだ遊んでいない」点を付ける（anyPlayed）
  const ids = [...freshPlayed];
  freshPlayed = new Set();
  const still = lessMotion() || !('IntersectionObserver' in window);
  const fx = new Map();
  const io = still ? null : new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); fx.get(e.target)?.(); }
  }, { threshold: 0.6 });
  const when = (node, fn) => { if (io) { fx.set(node, fn); io.observe(node); } else fn(); };
  const grown = new Map(); // 仲間の段 → 増えた数
  for (const id of ids) {
    // 「もしかして」の札（#game-maybe）も同じ（検索の字は戻っても残るので、そこから遊んだ札に点が残っていた。2026-12-08 の Codex の点検）
    for (const t of document.querySelectorAll(`:is(#game-list, #game-maybe, #game-hits) .tile[data-id="${CSS.escape(id)}"]`)) {
      const d = t.querySelector('.tile-new');
      if (!d) continue;
      const rest = [t.classList.contains('fav') ? 'お気に入り' : '', t.classList.contains('locked') ? '今日はお休み' : ''].filter(Boolean);
      if (rest.length) t.setAttribute('aria-label', `${GAMES[id].name}（${rest.join('・')}）`); else t.removeAttribute('aria-label');
      when(t, () => {
        if (still) { d.remove(); return; }
        t.classList.add('flash');
        d.classList.add('gone');
        setTimeout(() => { d.remove(); t.classList.remove('flash'); }, 900);
      });
    }
    const sec = el('game-list').querySelector(`.foldable[data-cat="${categoryOf(id)}"]`);
    if (sec) grown.set(sec, (grown.get(sec) ?? 0) + 1);
  }
  for (const [sec, add] of grown) {
    when(sec.querySelector('.cat-h'), () => setTimeout(() => {
      const n = Math.min(Number(sec.dataset.total), Number(sec.dataset.played) + add);
      sec.dataset.played = String(n);
      const num = sec.querySelector('.pg b');
      num.textContent = String(n);
      sec.querySelector('.pg').setAttribute('aria-label', `${sec.dataset.total}のうち${n}を遊びました`);
      if (!still) { num.classList.remove('roll'); void num.offsetWidth; num.classList.add('roll'); }
      sec.querySelector('.bar i').style.setProperty('--p', String(n / Number(sec.dataset.total)));
    }, still ? 0 : 500));
  }
  setTimeout(filterGames, still ? 0 : 1200); // 「まだ」の本数と、まだで絞った一覧も数え直す（点がはじけるのを見せてから）
}
const SPY_GAP = 24; // 上に残る帯の下の端から、この px 下の線が入っている段を「いまいる仲間」と見る
let spyRaf = 0;
function spyCats() {
  const cats = el('game-cats');
  const find = el('game-find');
  if (el('screen-home').hidden || find.hidden || !cats.childElementCount) return;
  const box = find.getBoundingClientRect();
  let cur = null;
  if (foldFind(find, box)) { // 上の帯が画面の上に貼り付いている間だけ
    for (const sec of el('game-list').children) {
      if (sec.hidden) continue;
      if (sec.getBoundingClientRect().top > box.bottom + SPY_GAP) break;
      cur = sec.dataset.cat;
    }
  }
  for (const b of cats.children) {
    const hit = b.dataset.cat === cur;
    b.classList.toggle('here', hit);
    if (hit) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
  }
}
addEventListener('scroll', () => { if (!spyRaf) spyRaf = requestAnimationFrame(() => { spyRaf = 0; spyCats(); }); }, { passive: true });

// 上に残る帯を1段に（2026-12-22 本人の選択。room.md「UI・UX の38回目」の1）: 下へ送ると検索と人数の段は画面の上へ隠れ、仲間の札の段だけが残る（帯の地も、残っている間だけ画面の端から端まで出す）。
// 左の端に出る 🔍 を押すと全部が下りてきて、検索の欄に入る。
// 作り: 帯の高さは変えず、貼り付く位置を上の2段の高さ（--find-fold）だけ上へずらす（貼り付くときに一覧がずれない。style.css の .home-find）。
// Claude の判断: 検索の欄に入っている間は隠さない。欄を出て FIND_FOLD_PX より送ったら、また1段になる
const FIND_FOLD_PX = 60;
let findAt = 0; // 帯を下ろした（欄を出た）ときの、ページを送った位置
// 字の大きさ「大きい」（zoom）の中の長さにそろえる: getBoundingClientRect は、新しいブラウザ（currentCSSZoom がある）では zoom を掛けたあとの長さ、古い Safari では掛ける前の長さを返す
const cssZoom = (node) => node.currentCSSZoom || 1;
function foldFind(find, box) {
  const cs = getComputedStyle(find);
  const sink = new DOMMatrix(getComputedStyle(el('screen-home')).transform).m42; // ホームの画面が出る動き（enterFx）で下がっている分。引かないと、戻った直後は貼り付いていないと見て、送るまで 🔍 と地が出なかった（2027-01-02）
  const stuck = cs.position === 'sticky' && box.top - sink <= (parseFloat(cs.top) || 0) * cssZoom(find) + 1; // PC の2列では左の列に留まっているので、畳まない
  find.classList.toggle('stuck', stuck);
  if (find.classList.contains('open') && document.activeElement !== el('game-search') && (!stuck || Math.abs(scrollY - findAt) > FIND_FOLD_PX)) find.classList.remove('open');
  sumSpot();
  return stuck;
}
// 画面の上に重ねたまとめの札（showRoomSummary の .over）は、上に残る帯のすぐ下に置く。🔍 で帯が下りてきたら、その分も下げる（2027-01-02）
function sumSpot(box = document.querySelector('.room-sum.over')) {
  if (!box) return;
  const find = el('game-find'), c = find.classList;
  const fold = c.contains('open') ? 0 : (parseFloat(find.style.getPropertyValue('--find-fold')) || 0) * cssZoom(find);
  box.style.setProperty('--band', `${c.contains('stuck') ? Math.round(find.getBoundingClientRect().height - fold) : 0}px`);
}
el('btn-find-open').onclick = () => {
  const find = el('game-find');
  find.classList.add('open'); // 位置はすぐ下ろし、下りてくる動きは写しの transform で見せる（下りる途中の欄に入ると、スマホが画面を送ることがあるため）
  if (!lessMotion()) find.animate([{ transform: `translateY(calc(-1 * ${find.style.getPropertyValue('--find-fold') || '0px'}))` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.3,.8,.3,1)' });
  el('game-search').focus({ preventScroll: true });
};
el('game-search').addEventListener('focus', () => { document.querySelector('.room-sum.over')?.remove(); findAt = scrollY; el('game-find').classList.add('open'); }); // 次の遊びを探し始めたら、重ねたまとめの札は片付ける（さがした結果と検索の欄を覆うため。2027-01-02）
el('game-search').addEventListener('blur', () => { findAt = scrollY; });
// 隠す高さは、帯の大きさが変わるたびに測る（画面の幅と字の大きさで、人数の札の段の数が変わるため）
if (typeof ResizeObserver === 'function') {
  new ResizeObserver(() => {
    const find = el('game-find');
    const box = find.getBoundingClientRect();
    if (!box.height) return;
    const above = (el('game-cats').parentElement.getBoundingClientRect().top - box.top) / cssZoom(find) - (parseFloat(getComputedStyle(find).paddingTop) || 0);
    find.style.setProperty('--find-fold', `${Math.max(0, Math.round(above))}px`);
    spyCats();
  }).observe(el('game-find'));
}
// 仲間の見出しへ飛んだとき、1段に畳んだ帯のすぐ下で止まるための余白（見出しの scroll-margin-top）
function catStop() {
  const find = el('game-find');
  const cs = getComputedStyle(find);
  if (cs.position !== 'sticky') return ''; // PC の2列では帯は左の列にあるので、style.css の決まりのまま
  const fold = parseFloat(find.style.getPropertyValue('--find-fold')) || 0;
  const safe = (parseFloat(cs.top) || 0) + (find.classList.contains('open') ? 0 : fold); // iPhone の時計の高さ
  return `${Math.round(find.getBoundingClientRect().height / cssZoom(find) - fold + safe + 8)}px`;
}

// もしかして: 打った字と、ゲームの名前・読みの言葉（READING）を比べ、近いゲームを近い順に返す（ok は人数の絞り込みなど、出してよいゲームか）。近さの決め方は near.js
let nearWords = null;
function nearGames(q, ok = () => true) {
  nearWords ??= nearTable(Object.fromEntries(GAME_ORDER.map((id) => [id, [toHira(GAMES[id].name), ...(READING[id] ?? '').split(' ')]])));
  return nearPick(q, nearWords, GAME_ORDER.filter((id) => GAMES[id].ready && ok(id))); // q はひらがなにそろえてある（toHira）
}
// 「もしかして」の札を box に出す（ids が空なら隠す）。同じ顔ぶれのままなら作り直さない（1文字打つたびに札が飛び込み直さないように）
function showMaybe(box, ids, makeTile) {
  const key = ids.join(',');
  if (box.dataset.ids === key) return;
  box.dataset.ids = key;
  box.hidden = !ids.length;
  box.replaceChildren();
  if (!ids.length) return;
  const h = document.createElement('p');
  h.className = 'maybe-h';
  h.textContent = 'もしかして';
  const grid = document.createElement('div');
  grid.className = 'tiles';
  ids.forEach((id, i) => {
    const t = makeTile(id);
    if (!lessMotion()) { t.classList.add('pop-in'); t.style.animationDelay = `${i * 60}ms`; }
    grid.append(t);
  });
  box.append(h, grid);
}

/* ---------- ホームの一覧（2026-11-06 の UI・演出・アニメーションの案。本人が決めたことは room.md の「演出・アニメーション」） ---------- */
// 絵と名前だけの小さな札を、仲間（games/index.js の CATEGORIES）ごとの見出しで分けて並べる。お気に入りは一番上にまとめ、仲間の中にも残す。
// 上の帯（.home-find。検索の欄と仲間へ飛ぶボタン）は、下へ送っても画面の上に残る。札を押すと、説明と「部屋を作る」などのボタンが下から出る（openGameSheet）
function renderHome() {
  closeProfile(); // 名前を押すと小さな札（2026-11-17）: ホームへ戻ったら閉じる
  homeOld = false;
  const owner = canHost();
  el('game-find').hidden = !owner;
  el('game-search').oninput = () => {
    filterGames();
    const find = el('game-find'), hits = el('game-hits');
    if (!hits.hidden && find.classList.contains('stuck')) window.scrollBy(0, hits.getBoundingClientRect().top - find.getBoundingClientRect().bottom - 6); // 下へ送ったまま打ったとき: いちばん合う札（先頭）から見せる
  };
  renderPeople();
  // ホームの頭を短く（2026-12-10 本人の選択。room.md「UI・UX の30回目」の1）: 部屋を作れる端末では説明の2行を出さず、部屋コードの欄は「🔑 コードで入る」に畳む。
  // Claude の判断: 部屋を作れない端末（ウェブ版で持ち主の印が無い）は部屋コードで入るしかないので、今までどおり一言を出し、欄も開いたままにして「🔑」は出さない
  // 2026-12-10（room.md「UI・UX の32回目」の7）から、部屋を作れない端末の一言は1行（前は「招待された部屋コードを入れて参加してください。部屋を作れるのは、このサイトの持ち主だけです。」）
  el('home-lead').textContent = owner ? '' : '部屋は持ち主が作ります。';
  el('home-lead').hidden = owner;
  el('btn-join-open').hidden = !owner;
  el('btn-open-room').hidden = !owner;
  setJoinFold(!owner || el('join-fold').classList.contains('open'));
  el('game-list-title').hidden = !owner; // 見出しは画面に出さない（2026-12-17。room.md「UI・UX の34回目」の6。読み上げのために sr-only で残す）
  renderOwnerBox(owner);
  showNoAdsBtn();
  const list = el('game-list');
  const cats = el('game-cats');
  list.innerHTML = '';
  cats.innerHTML = '';
  dotsOn = anyPlayed();
  if (!owner) { playedShelf(list); return; }
  const favs = favorites();
  // ホームに「さっき遊んだ」の列（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 一番上に、その端末で最近遊んだ5つを横一列に（records.js の recent）。
  // Claude の判断: 検索の欄に字を打っている間は出さない（同じ札が二重に出るため）。仲間へ飛ぶボタンは付けない（一番上なので）。札が左から順にすべり込む（style.css の .tiles.recent）
  const recent = playedLately().filter((id) => GAMES[id]);
  // 日替わりの遊び（2026-12-04 本人の決定。unlock.js）: 閉じる仕組みが効いている間（アプリ版で全部の遊びを買っていない）は、一番上に今日の組と、広告・券で開けた遊びを出す。
  // Claude の判断: 今日の組の見出しの下に、広告で開ける・買うのボタンを置く。ほかの段の閉じた札は 🔒 で薄くする（gameTile）
  const lockOn = gated();
  const today = lockOn ? GAME_ORDER.filter((id) => todayGames().includes(id)) : [];
  const opened = lockOn ? GAME_ORDER.filter((id) => !today.includes(id) && (adOpened().includes(id) || picks().includes(id))) : [];
  const groups = [['today', `📅 ${WEEKDAYS[weekday(new Date())]}曜日の遊び`, today], ['opened', '🔓 開けた遊び', opened], ['recent', '🕘 さっき遊んだ', recent], ['fav', '★ お気に入り', GAME_ORDER.filter((id) => favs.includes(id))], ...CATEGORIES.map((c) => [c.key, c.name, GAME_ORDER.filter((id) => c.ids.includes(id))])];
  for (const [key, name, ids] of groups) {
    if (!ids.length) continue;
    const sec = document.createElement('section');
    sec.className = 'game-cat';
    sec.dataset.cat = key;
    const top = key === 'fav' || key === 'recent' || key === 'today' || key === 'opened'; // 一番上の段（仲間ではない）
    const grid = document.createElement('div');
    grid.className = 'tiles' + (key === 'recent' ? ' recent' : '');
    for (const id of ids) grid.append(gameTile(id, favs.includes(id)));
    if (!top && lockOn) foldRest(grid, key);
    let hd;
    if (top) {
      hd = document.createElement('h3');
      hd.className = 'cat-h';
      hd.textContent = key === 'recent' ? name : `${name}（${ids.length}）`;
      if (key === 'fav' || key === 'opened') hd.dataset.nm = name; // 絞ったときに本数を書き直す（filterGames）
      // 「今日の遊び」の見出しを1行に（2026-12-18 本人の選択。appstore.md の「日替わりの遊びと解放」・UI・UX の36回目の3）: 広告で開ける・遊びを開けるは見出しの右の丸（unlockBar）
      if (key === 'today') {
        hd.textContent = '';
        hd.classList.add('today-h');
        hd.append(Object.assign(document.createElement('span'), { textContent: name }), unlockBar());
      }
      sec.append(hd);
      sec.append(grid);
    } else { // 仲間は畳める（2026-12-06。下の「仲間を畳む」）。開いているかは filterGames が決める
      sec.classList.add('foldable', 'open');
      hd = catHead(sec, name, ids);
      const body = document.createElement('div');
      body.className = 'fold-body';
      const inner = document.createElement('div');
      inner.append(grid);
      body.append(inner);
      sec.append(hd, body);
    }
    list.append(sec);
    if (top) continue; // 一番上の段なので、飛ぶボタンは要らない
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cat-btn';
    b.dataset.cat = key;
    catFace(b, key);
    b.onclick = () => {
      if (!sec.classList.contains('open')) toggleCat(sec, true);
      el('game-search').blur();
      hd.style.scrollMarginTop = catStop(); // 帯の高さはその場で測る（決め打ちだと、見出しが帯の下に隠れることがあった。2026-12-06）
      el('game-find').classList.remove('open');
      hd.scrollIntoView({ behavior: lessMotion() ? 'auto' : 'smooth', block: 'start' });
    };
    cats.append(b);
  }
  delete el('game-maybe').dataset.ids; // 「もしかして」とさがした結果の札も作り直す（お気に入りの ★ などが変わっているため）
  el('game-hits').replaceChildren();
  filterGames();
}

// お休みの札を仲間ごとに1枚に畳む（2026-12-18 本人の選択。appstore.md の「日替わりの遊びと解放」・UI・UX の36回目の2）: 仲間の段の閉じた札（.locked）に .rest を付けて隠し、
// 段の最後に「🔒 お休み ◯本 ▸」の札（.rest-tog）を置く。押すと閉じた札が今までの並びの場所に出て、札は「▴ 畳む」に替わる。
// Claude の判断: 開いたかはホームを描き直しても覚えておく（restOpen。端末には残さない）。検索・人数で絞っている間（#game-list.narrow）は閉じた札も出し、畳む札は隠す（style.css）。
// 畳む札は .tile の見た目を借りるが、絞り込み（filterGames）が数えないよう .tile は付けない
const restOpen = new Set();
function foldRest(grid, key) {
  const rest = [...grid.querySelectorAll('.tile.locked')];
  if (!rest.length) return;
  for (const t of rest) t.classList.add('rest');
  const tog = document.createElement('button');
  tog.type = 'button';
  tog.className = 'rest-tog';
  const show = () => {
    const open = restOpen.has(key);
    grid.classList.toggle('rest-open', open);
    tog.innerHTML = open ? '<span class="tile-ic" aria-hidden="true">▴</span><span class="tile-nm">畳む</span>' : `<span class="tile-ic" aria-hidden="true">🔒</span><span class="tile-nm">お休み ${rest.length}本 ▸</span>`;
    tog.setAttribute('aria-expanded', String(open));
    tog.setAttribute('aria-label', open ? 'お休みの遊びを畳む' : `今日お休みの遊び ${rest.length}本を出す`);
  };
  grid.append(tog); // 閉じている間は閉じた札が隠れているので、開いている札のあとに来る
  tog.onclick = () => {
    if (restOpen.has(key)) restOpen.delete(key); else restOpen.add(key);
    show();
  };
  show();
}
// 持ち主でない端末のホームに、その端末で遊んだことのあるゲームの札（2026-12-10 本人の選択。room.md「UI・UX の32回目」の7）:
// 部屋コードの欄の下に「🕘 遊んだゲーム（◯）」と札を並べ、札を押すと遊び方の図と自分の記録の小窓（openGameSheet の guest）。全部のゲームの一覧は今までどおり出さない。
// Claude の判断: 並べるのは「さっき遊んだ」（新しい順）と、自分の記録（records.js の games）に遊んだ対局のあるゲーム。遊んだことが無い端末では何も出さない（今と同じ画面）
function playedShelf(list) {
  const games = playedGames();
  const ids = [...new Set([...playedLately(), ...GAME_ORDER.filter((id) => games[id]?.p > 0)])].filter((id) => GAMES[id]?.ready);
  if (!ids.length) return;
  const sec = document.createElement('section');
  sec.className = 'game-cat played-shelf';
  sec.dataset.cat = 'played';
  const hd = document.createElement('h3');
  hd.className = 'cat-h';
  hd.textContent = `🕘 遊んだゲーム（${ids.length}）`;
  const grid = document.createElement('div');
  grid.className = 'tiles';
  for (const id of ids) { const t = gameTile(id, false); t.querySelector('.tile-new')?.remove(); grid.append(t); } // 遊んだゲームなので「まだ遊んでいない」点は付けない
  sec.append(hd, grid);
  list.append(sec);
}
// ホームの札（絵と名前だけ）。名前と絵はコードに書いたものなので HTML のまま入れてよい。onPick を渡すと押したときにそれを呼ぶ（「ゲームを変える」の小窓）
// ホームを描くたびに131枚の札が記録を読むので、続けて読むときは前に読んだものを使う（記録は端末の保存から毎回読み直す作りのため）
let playedMemo = null;
function playedGames() {
  if (!playedMemo || Date.now() - playedMemo.at > 500) playedMemo = { at: Date.now(), games: readRecords().games ?? {} };
  return playedMemo.games;
}
function gameTile(id, fav, onPick) {
  const g = GAMES[id];
  const t = document.createElement('button');
  t.type = 'button';
  t.className = 'tile' + (g.ready ? '' : ' not-ready') + (fav ? ' fav' : '');
  t.dataset.id = id;
  t.innerHTML = `<span class="tile-ic" aria-hidden="true">${g.icon}</span><span class="tile-nm">${g.name}</span>`;
  // ゲームを変える小窓の札に「⏱ 約◯分」（2026-12-10。lenText）。ホームの一覧の札には出さない（小窓の中に出す）
  const len = onPick ? lenText(id) : '';
  if (len) t.insertAdjacentHTML('beforeend', `<span class="tile-len">⏱ ${len}</span>`);
  // ホームの札に「まだ遊んでいない」点（2026-12-02 本人の選択。room.md「UI・UX の19回目」）: この端末の記録（records.js の games）に遊んだ対局が無いゲームの札の角に小さな点。
  // Claude の判断: ホームの一覧だけ（ゲームを変える小窓には出さない）。記録は 2026-10-22 から数えているので、それより前に遊んだだけのゲームにも点が付く
  const fresh = !onPick && anyPlayed() && (isFresh(id) || freshPlayed.has(id)); // freshPlayed: 遊んだばかりで、点がはじけるのをまだ見せていない（2026-12-06。playFresh）
  if (fresh) t.append(Object.assign(document.createElement('span'), { className: 'tile-new' }));
  // 日替わりの遊び（2026-12-04 本人の決定。unlock.js）: 開いていない遊びの札に 🔒 を付けて薄くする（押せるまま。押すと開け方の小窓）。
  // ホームの札は自分が開けている遊び、ゲームを変える小窓の札は部屋で遊べる遊び（roomOpen）で見る
  const locked = onPick ? !roomOpen(id) : !isOpen(id);
  if (locked) {
    t.classList.add('locked');
    t.append(Object.assign(document.createElement('span'), { className: 'tile-lock', textContent: '🔒' }));
  }
  if (fav || fresh || locked) t.setAttribute('aria-label', `${g.name}（${[fav ? 'お気に入り' : '', fresh ? 'まだ遊んでいません' : '', locked ? '今日はお休み' : ''].filter(Boolean).join('・')}）`);
  t.onclick = onPick ?? (() => {
    const from = iconFrom(t.querySelector('.tile-ic')); // 札の絵が小窓の絵へ飛ぶ（flyIcon）
    openGameSheet(id);
    flyIcon(from, () => document.querySelector('.sheet-pop:not(.closing) .sheet-ic'));
  });
  // ホームの札が動く（2026-11-10 本人の選択。room.md「演出・アニメーションの3回目」）: 触る（PC は上にのせる）と、中の絵が仲間ごとに違う動きをする（動きは style.css の .tile[data-cat]）
  t.dataset.cat = categoryOf(id) ?? '';
  const wiggle = () => { const ic = t.firstElementChild; ic.classList.remove('ic-move'); void ic.offsetWidth; ic.classList.add('ic-move'); };
  t.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') wiggle(); });
  t.addEventListener('pointerdown', wiggle);
  return t;
}

// 札を押すと下から出る小窓: 絵・名前・お気に入りの ☆・説明・人数と、前の札にあったボタン（部屋を作る など）。閉じ方は名前を聞く小窓と同じ（closeInvite）
// room = 部屋の中から開いた（閉じた遊びを開けたあと「この遊びにする」で pickRoomGame へ。日替わりの遊び）
// ホームのゲームの小窓に自分の記録（2026-12-10 本人の選択。room.md「UI・UX の30回目」の8）: 名前の下に遊んだ数・勝った数・自己ベストを札で1行。
// 数はランキングの「ゲームごとの成績」と同じ records.js の games（p＝遊んだ・w＝勝った）、自己ベストは best のうちそのゲームのいちばん良い数（詳細設定をまたぐ）。
// Claude の判断: 遊んだことの無いゲームでは何も出さない。勝ちが0でも「🏆 0勝」は出す（まだ勝てていないと分かるように）。部屋の中から開く小窓には出さない
// 2026-12-10 から、覚えた1局の長さ（lenText。UI・UX の32回目の8）も同じ行に出す（遊んだ数が無くても長さがあれば行を出す）
function sheetRecord(id) {
  const rec = readRecords();
  const g = rec.games?.[id];
  const len = lenText(id);
  if (!g?.p && !len) return '';
  const fmt = GAMES[id].record?.fmt;
  const bests = fmt && g?.p ? Object.keys(rec.best).filter((k) => k.split('|')[0] === id).map((k) => rec.best[k].v) : [];
  const best = bests.length ? `<span class="sr-best">ベスト ${esc(fmt(Math.max(...bests)))}</span>` : '';
  return `<div class="sheet-rec">${g?.p ? `<span>${g.p}局</span><span>🏆 ${g.w}勝</span>` : ''}${best}${len ? `<span class="sr-len">⏱ 1局 ${len}</span>` : ''}</div>`;
}
function openGameSheet(id, { room = false, unlocked = false } = {}) {
  const g = GAMES[id];
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop sheet-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', g.name);
  const box = document.createElement('div');
  box.className = 'invite-box game-sheet';
  // 説明の文を畳む（2026-12-17 本人の選択。room.md「UI・UX の34回目」の5）: 遊び方の図があるゲームは、名前の横の「？」を押したときだけ文を出す（待合室の30回目の10と同じ形）。図の無いゲームは今までどおり
  const fold = !!(g.desc && g.howtoFigs?.length);
  box.innerHTML = `<div class="sheet-head"><span class="sheet-ic" aria-hidden="true">${g.icon}</span><h3>${g.name}${fold ? `<button type="button" class="lg-q sheet-q" aria-expanded="false" aria-label="${esc(g.name)}の説明">?</button>` : ''}</h3></div>${room ? '' : sheetRecord(id)}`
    + (fold ? `<div class="lg-desc sheet-fold" aria-hidden="true"><div><p class="sheet-desc">${g.desc}</p></div></div>` : `<p class="sheet-desc">${g.desc}</p>`); // 畳んでいる間は読み上げない（2026-12-17 の Codex の点検）
  const sq = box.querySelector('.sheet-q');
  if (sq) sq.onclick = () => {
    const on = sq.getAttribute('aria-expanded') !== 'true';
    sq.setAttribute('aria-expanded', String(on));
    const d = box.querySelector('.sheet-fold');
    d.classList.toggle('open', on);
    if (on) d.removeAttribute('aria-hidden'); else d.setAttribute('aria-hidden', 'true'); // 空の値（toggleAttribute）では隠れず、読み上げに読まれた（2026-12-22 の点検）
  };
  // ホームのゲームの小窓で遊び方の図がめくれる（2026-12-04 本人の選択。room.md「UI・UX の23回目」）: 待合室と同じ図を、小窓を開いた時刻から1枚目でめくる
  if (g.howtoFigs?.length) {
    const figs = lobbyFigs(g.howtoFigs);
    figs.classList.add('sheet-figs');
    if (figs.classList.contains('hf-flip')) { figs.dataset.t0 = String(Date.now()); flipSync(figs, true); }
    box.append(figs);
  }
  const tag = (text) => {
    const x = document.createElement('span');
    x.className = 'tag';
    x.textContent = text;
    box.append(x);
  };
  // 押したら小窓を閉じてから始める（部屋を作るは名前を聞く小窓に替わる）
  const go = (fn) => () => { closeInvite(); fn(); };
  // 部屋を作るときは、小窓の絵の場所を覚えてから閉じる（名前の小窓のあと、待合室の絵へ飛ぶ。flyFromTrail）
  const goRoom = () => { const from = iconFrom(box.querySelector('.sheet-ic')); iconTrail = from && { id, from: { ...from, node: null }, t: Date.now() }; closeInvite(); createRoom(id); };
  // 持ち主でない端末のホームの「遊んだゲーム」から開いた小窓（2026-12-10。renderHome の playedShelf）: 遊び方の図と自分の記録だけ。部屋を作る・同じ画面で遊ぶの代わりに一言
  const guest = !room && !canHost();
  if (g.ready && guest) {
    const note = document.createElement('div');
    note.className = 'sheet-host-only';
    note.textContent = '部屋は持ち主が作ります';
    box.append(note);
  } else if (g.ready) {
    const star = document.createElement('button');
    star.type = 'button';
    star.className = 'fav-btn';
    const showStar = () => {
      const on = favorites().includes(id);
      star.textContent = on ? '★' : '☆';
      star.setAttribute('aria-pressed', String(on));
      star.setAttribute('aria-label', `${g.name}を お気に入り${on ? 'から外す' : 'にする'}`);
    };
    star.onclick = () => {
      // 一番上のお気に入りの段が増え減りしても、後ろの一覧で見ていた所がずれないよう、仲間の中のこの札の位置を合わせ直す
      const anchor = () => el('game-list').querySelector(`.game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`);
      const before = anchor()?.getBoundingClientRect().top;
      toggleFavorite(id);
      renderHome();
      const after = anchor()?.getBoundingClientRect().top;
      if (before !== undefined && after !== undefined) window.scrollBy(0, after - before);
      showStar();
      if (favorites().includes(id)) favFx(star, box.querySelector('.sheet-ic'), id);
    };
    showStar();
    box.querySelector('.sheet-head').append(star);
    if (g.multi) tag(`${playersText(g)}・オンライン（${g.noCpu ? 'CPU なし' : '足りない分は CPU'}）`);
    const actions = document.createElement('div');
    actions.className = 'card-actions';
    if (!(room ? roomOpen(id) : isOpen(id))) {
      lockedActions(id, box, actions, room);
    } else if (room) {
      actions.append(makeButton('この遊びにする', () => pickRoomGame(id)));
    } else if (g.live) {
      // 毎フレーム動くゲーム（エアホッケー）: CPU 戦・同じ画面の2人（指で触れる端末だけ）・オンライン（試作）
      // onlineOnly = オンラインだけのゲーム（紙相撲。2026-11-05 本人の決定）。CPU 戦・同じ画面のボタンを出さない
      if (!g.onlineOnly) actions.append(makeButton('CPU と対戦', go(() => startLive(id, 'cpu'))));
      if (!g.onlineOnly && navigator.maxTouchPoints > 0) actions.append(makeButton('この画面で2人で', go(() => startLive(id, 'two')), 'secondary'));
      actions.append(makeButton('部屋を作る（試作）', goRoom, g.onlineOnly ? undefined : 'secondary'));
    } else {
      actions.append(makeButton('部屋を作る', goRoom));
      if (!g.multi && !g.noLocal) actions.append(makeButton('この画面で2人で', go(() => startLocal(id)), 'secondary')); // noLocal = 隠す情報があるゲーム（海戦ゲーム）
    }
    // 部屋を作るとき、名前が決まっていれば名前の小窓を出さない（2026-12-10 本人の選択。room.md「UI・UX の32回目」の6）: 「部屋を作る」の上に名前とマークの札を出し、
    // 押すと今の名前の小窓で変えられる（決めても・やめても、この小窓を開き直す）。名前を一度も入れていない端末は今までどおり、部屋を作るときに小窓で聞く（createRoom）
    if (!room && myName() && isOpen(id)) {
      const me = document.createElement('button');
      me.type = 'button';
      me.className = 'sheet-me';
      me.setAttribute('aria-label', `名前（${myName()}）を変える`);
      me.innerHTML = `<span class="sm-mark" aria-hidden="true">${myMark() ? esc(myMark()) : '🙂'}</span><span class="sm-name"></span><span class="sm-edit" aria-hidden="true">✏️</span>`;
      me.querySelector('.sm-name').textContent = myName();
      me.onclick = () => askName('決める', () => openGameSheet(id), () => openGameSheet(id));
      box.append(me);
    }
    // 券で開けた直後（2026-12-18 本人の選択。appstore.md の「日替わりの遊びと解放」・UI・UX の36回目の4）: 曜日の丸と開け方のボタンの代わりに、🔒 がはじけて 🔓 になる一行を
    // 「部屋を作る」（部屋の中なら「この遊びにする」）の上に出す。Claude の判断: はじけるのは小窓が出て 0.25秒後。動きを減らす設定でははじめから 🔓
    if (unlocked && (room ? roomOpen(id) : isOpen(id))) {
      const u = document.createElement('p');
      u.className = 'sheet-lock sheet-unlocked';
      u.innerHTML = `<span class="ul-ic" aria-hidden="true">${lessMotion() ? '🔓' : '🔒'}</span>いつでも遊べる`;
      box.append(u);
      if (!lessMotion()) setTimeout(() => { const ic = u.querySelector('.ul-ic'); if (ic) { ic.textContent = '🔓'; ic.classList.add('pop'); } }, UNLOCK_POP_MS);
    }
    box.append(actions);
  } else {
    tag('じゅんび中');
  }
  box.append(closeBar());
  pop.append(box);
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  box.querySelector('.card-actions .btn')?.focus({ preventScroll: true });
}

/* ---------- 日替わりの遊びを開ける（App Store 版だけ。2026-12-04 本人の決定。.claude/rules/appstore.md の「日替わりの遊びと解放」。開け閉めは unlock.js、広告と買うのは ads.js） ---------- */
// Claude の判断: 閉じた遊びの小窓に「今週は◯曜日に遊べます」と開け方（券・広告・買う）を出す。広告を見終わったら、開いた5つを札で並べた小窓を出す
//   （部屋の中なら札を押すとその遊びに替わる）。ホームの今日の遊びの見出しの下にも、広告で開ける・買うのボタンを置く。
//   買う小窓は、もう買ってあるものと、買ってあるものと重なるもの（全部の遊びかセットがあれば3つとも、「広告を消す」があればセット）を出さない。
function lockedActions(id, box, actions, room) {
  const g = GAMES[id];
  const day = nextDayOf(id);
  const note = document.createElement('p');
  note.className = 'sheet-lock';
  // お休みの遊びの曜日を7つの丸で（2026-12-07 本人の選択。appstore.md の「日替わりの遊びと解放」）: 今週の7日を丸で並べ、今日は濃い枠、過ぎた日は斜線、遊べる曜日に色。
  // 前は「今週は◯曜日に遊べます」の文だった（読み上げには残す）。今週の番がもう過ぎた遊びは、その曜日を薄く塗り、「来週の組み合わせは月曜に決まります」の一言を残す
  note.textContent = day ? '🔒 今日はお休み' : '🔒 今日はお休み（来週の組み合わせは月曜に決まります）';
  const now = new Date();
  const today = weekday(now);
  const mine = dayIndexOf(id, now);
  const week = document.createElement('div');
  week.className = 'lock-week';
  week.setAttribute('role', 'img');
  week.setAttribute('aria-label', day ? `今週は${day}曜日に遊べます` : '今週の番はもう過ぎました');
  week.innerHTML = WEEKDAYS.map((w, i) => `<i class="${i < today ? 'past' : i === today ? 'today' : ''}${i === mine ? (i > today ? ' open' : ' was') : ''}"><b></b>${w}</i>`).join('');
  box.append(note, week);
  const left = pickLeft();
  if (left > 0) actions.append(makeButton(`🎟 券で開ける（あと${left}本）`, async () => {
    // 確認の小窓はこの遊びの小窓を閉じて出るので、やめたときは遊びの小窓を開け直す
    if (!(await askYesNo({ title: `「${g.name}」を券で開けますか？`, say: 'いつでも遊べるようになります（選び直しはできません）', yes: '開ける' }))) { openGameSheet(id, { room }); return; }
    if (!addPick(id)) return;
    openGameSheet(id, { room, unlocked: true }); // お知らせは出さず、開き直した小窓の中で錠が外れる（2026-12-18。UI・UX の36回目の4。前はお知らせが次に開いた小窓のボタンに重なった）
  }));
  const ad = rewardButton(room);
  if (ad) {
    actions.append(ad);
    if (adLeft() > 0) actions.append(Object.assign(document.createElement('p'), { className: 'lock-ad-note', textContent: `開く${AD_OPEN}つはランダムです（この遊びとは限りません）` }));
  }
  if (canBuyNoAds()) actions.append(makeButton('🛒 買って開ける', openUnlockShop, 'secondary'));
}
// リワード広告のボタン（広告の部品が無い端末では null）。見終わったら5つ開けて、開いた遊びの小窓を出す
// round = ホームの今日の遊びの見出しの丸（字は aria-label に持ち、見た目は 📺 と残りの回数の点）
function rewardButton(room = false, variant = 'secondary', round = false) {
  if (!canReward()) return null;
  const label = () => (adLeft() > 0 ? `📺 広告を見て${AD_OPEN}つ開ける（今日あと${adLeft()}回）` : '📺 今日の広告はおしまい');
  const put = (text) => {
    if (!round) { b.textContent = text; return; }
    b.setAttribute('aria-label', text);
    b.title = text.replace(/^📺 /, '');
    b.innerHTML = `📺<span class="ad-dots" aria-hidden="true">${Array.from({ length: AD_MAX }, (_, i) => `<i${i < adLeft() ? '' : ' class="off"'}></i>`).join('')}</span>`;
    b.classList.toggle('loading', text.includes('読み込んで'));
  };
  const b = makeButton(label(), async () => {
    if (b.disabled) return;
    // 絵だけの丸は、くじで開くことを広告の前に知らせる（2026-12-25 本人の決定。AdMob の決まり。字のボタンがある小窓では、ボタンの下の1行で知らせる）
    if (round && !(await askYesNo({ title: '広告を見ますか？', say: `最後まで見ると、お休みの遊びがランダムで${AD_OPEN}つ開きます（今日あと${adLeft()}回）`, yes: '見る' }))) return;
    b.disabled = true;
    put('📺 広告を読み込んでいます…');
    const r = await showReward();
    if (r === 'rewarded') { openOpened(addAdOpen(), room); return; }
    put(label());
    b.disabled = adLeft() <= 0;
    toast(r === 'closed' ? '広告を最後まで見ると開きます' : '広告を出せませんでした。時間をおいてもう一度お試しください');
  }, variant + (round ? ' round-ic' : ''));
  put(label());
  b.disabled = adLeft() <= 0;
  return b;
}
const UNLOCK_POP_MS = 250; // 券で開けた小窓が出てから、錠がはじけるまで
const OPENED_WAIT_MS = 500; // 開いた遊びの小窓が出てから、最初の錠が外れるまで
const OPENED_STEP_MS = 260; // 錠が外れる間隔
function openOpened(ids, room) {
  closeInvite();
  if (!ids.length) { toast('開けられる遊びがもうありません'); return; }
  const favs = favorites();
  const pop = document.createElement('div');
  pop.className = 'invite-pop opened-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', '開いた遊び');
  const box = document.createElement('div');
  box.className = 'invite-box';
  box.innerHTML = `<div class="invite-title">📺 今日遊べる遊びが${ids.length}つ増えました</div><p class="invite-note">今日いっぱい遊べます。</p>`;
  const grid = document.createElement('div');
  grid.className = 'tiles';
  for (const x of ids) grid.append(gameTile(x, favs.includes(x), room ? () => pickRoomGame(x) : undefined));
  // 開いた遊びの錠が外れる（2026-12-07 本人の選択。appstore.md の「日替わりの遊びと解放」）: 札を閉じた姿（薄い・🔒）で並べ、1つずつ錠が外れて色がつく。
  // Claude の判断: 0.5秒待ってから 0.26秒おき（5つで1.5秒ほど）。動いている間も札は押せる。動きを減らす設定の端末では、はじめから開いた姿
  if (!lessMotion()) {
    const tiles = [...grid.children];
    for (const t of tiles) { t.classList.add('lk'); t.append(Object.assign(document.createElement('span'), { className: 'tile-lock un-lock', textContent: '🔒' })); }
    tiles.forEach((t, i) => setTimeout(() => { if (t.isConnected) { t.classList.remove('lk'); t.classList.add('un'); } }, OPENED_WAIT_MS + i * OPENED_STEP_MS));
  }
  const row = closeBar();
  box.append(grid, row);
  pop.append(box);
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  row.querySelector('button')?.focus({ preventScroll: true });
}
// ホームの今日の遊びの見出しの右の丸いボタン（2026-12-18。UI・UX の36回目の3。前は見出しの下に字のボタンが2段）:
// 📺 は広告で開ける（丸の下に今日の残りの回数を点で。押したあとは前と同じ）、🛒 は遊びを開ける店。字は読み上げ（aria-label）と長押しの title に残す
function unlockBar() {
  const bar = document.createElement('span');
  bar.className = 'unlock-bar';
  const ad = rewardButton(false, 'secondary small', true);
  if (ad) bar.append(ad);
  if (canBuyNoAds()) {
    const shop = makeButton('🛒', openUnlockShop, 'secondary small round-ic');
    shop.setAttribute('aria-label', '🛒 遊びを開ける');
    shop.title = '遊びを開ける';
    bar.append(shop);
  }
  return bar;
}
const UNLOCK_GOODS = [
  { id: ALL_GAMES_ID, name: '全部の遊び', about: 'いつでも全部の遊びで遊べます（広告はそのままです）', show: () => !owns(ALL_GAMES_ID) && !owns(SET_ID) },
  { id: SET_ID, name: '全部の遊び＋広告を消す', about: '「全部の遊び」と「広告を消す」のセットです', show: () => !owns(ALL_GAMES_ID) && !owns(SET_ID) && !hasNoAds() },
  { id: PICK5_ID, name: `好きな${PICK_MAX}本を選べる券`, about: `お休みの遊びを${PICK_MAX}本まで選んで、いつでも遊べるようにできます（選び直しはできません。アプリを入れ直したときは選び直しです）`, show: () => !owns(PICK5_ID) && !owns(ALL_GAMES_ID) && !owns(SET_ID) },
];
function openUnlockShop() {
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop noads-pop unlock-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', '遊びを開ける');
  const box = document.createElement('div');
  box.className = 'invite-box';
  pop.append(box);
  let busy = false;
  const prices = {};
  const draw = () => {
    const goods = UNLOCK_GOODS.filter((x) => x.show());
    box.innerHTML = `<div class="invite-title">遊びを開ける</div><p class="invite-note">${goods.length ? '買い切りです。開けた遊びは、あなたが部屋を作ると部屋のみんなも遊べます。' : '全部の遊びが開いています。ありがとうございます。'}</p>`;
    for (const x of goods) {
      const item = document.createElement('div');
      item.className = 'unlock-item';
      item.innerHTML = `<b>${x.name}</b><span>${x.about}</span>`;
      const p = prices[x.id];
      const b = makeButton(p === undefined ? '値段を確かめています…' : p ? `買う（${p}）` : 'いまは買えません', async () => {
        if (busy) return;
        busy = true;
        b.disabled = true;
        const r = await buy(x.id);
        busy = false;
        if (r === 'bought') { toast(x.id === PICK5_ID ? `🎟 お休みの遊びを押すと、券で開けられます（${PICK_MAX}本まで）` : '全部の遊びが開きました。ありがとうございます'); draw(); return; }
        b.disabled = false;
        if (r === 'pending') toast('承認を待っています。承認されると開きます');
        else if (r === 'error') toast('買えませんでした。時間をおいてもう一度お試しください');
      }, 'primary noads-buy');
      b.disabled = !p;
      item.append(b);
      box.append(item);
    }
    // 「広告を消す」も店の品に（2026-12-18 本人の選択。appstore.md・UI・UX の36回目の5。前はホームの一番下のボタン）: 押すと今までの「広告を消す」の小窓（買う・復元）を開く。
    // Claude の判断: 買ってあれば出さない。全部の遊びが開いて今日の遊びの段（🛒）が無いあいだは、今までどおりホームの一番下にも出す（showNoAdsBtn）
    if (canBuyNoAds() && !hasNoAds()) {
      const item = document.createElement('div');
      item.className = 'unlock-item';
      item.innerHTML = '<b>広告を消す</b><span>帯の広告と、対局のあとの全画面の広告が出なくなります</span>';
      item.append(makeButton('広告を消す ›', openNoAds, 'secondary noads-buy'));
      box.append(item);
    }
    const back = goods.length ? [makeButton('購入を復元', async () => {
      if (busy) return;
      busy = true;
      await restore(ALL_GAMES_ID);
      busy = false;
      const found = UNLOCK_GOODS.filter((x) => owns(x.id));
      toast(found.length ? `購入を復元しました（${found.map((x) => x.name).join('・')}）` : 'この Apple ID で遊びを開ける買い物の記録が見つかりませんでした');
      draw();
    }, 'secondary')] : [];
    box.insertAdjacentHTML('beforeend', legalNote());
    box.append(closeBar(closeInvite, ...back));
  };
  draw();
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  box.querySelector('.pop-foot button')?.focus({ preventScroll: true });
  Promise.all(UNLOCK_GOODS.map(async (x) => { prices[x.id] = await priceOf(x.id); })).then(() => { if (pop.isConnected) draw(); });
}
// 開いている遊びが変わった（広告・券・買った・返金・0時をまたいだ）: ホームを描き直し、ホストなら部屋の人へ開いている一覧を送り直す
onOwnedChange(() => openChanged());
onOpenChange(() => {
  if (el('screen-home').hidden) homeOld = true; else renderHome();
  if (S?.mode === 'online' && S.isHost) sendState();
});

// 持ち主の合言葉を入れる所。持ち主の端末では「登録を外す」だけ出す（友だちの端末で入れたときに外せるように）
function ownerOffRow() {
  const p = document.createElement('p');
  p.className = 'owner-note';
  p.id = 'owner-off';
  p.textContent = 'この端末は持ち主として登録されています。';
  const off = makeButton('この端末の登録を外す', async () => {
    if (!(await askYesNo({ title: 'この端末の登録を外しますか？', say: 'この端末では部屋を作れなくなります（合言葉を入れれば戻せます）', yes: '外す', warn: true }))) return;
    forgetOwner();
    renderHome();
  }, 'ghost small');
  p.append(' ', off);
  return p;
}
function renderOwnerBox(owner) {
  const box = el('owner-box');
  box.innerHTML = '';
  if (IS_APP) return; // アプリ版には合言葉が無い
  if (owner) return; // 持ち主の端末の一言と「登録を外す」は 👓 見やすさの小窓の一番下（2026-12-18。ownerOffRow）
  const det = document.createElement('details');
  det.className = 'owner-unlock';
  const sum = document.createElement('summary');
  sum.textContent = '持ち主の方はこちら';
  const form = document.createElement('form');
  form.className = 'join-row';
  const input = document.createElement('input');
  // パスワード欄は日本語入力が切られ、ひらがなの合言葉が入れられないので、ふつうの欄にする
  input.type = 'text';
  input.autocomplete = 'off';
  input.autocapitalize = 'off';
  input.spellcheck = false;
  input.placeholder = '合言葉';
  input.setAttribute('aria-label', '合言葉');
  const ok = document.createElement('button');
  ok.className = 'btn primary';
  ok.type = 'submit';
  ok.textContent = '確かめる';
  form.append(input, ok);
  form.onsubmit = async (e) => {
    e.preventDefault();
    ok.disabled = true;
    let good = false;
    try { good = await unlockOwner(input.value); } catch { /* 古いブラウザなど */ }
    ok.disabled = false;
    if (!good) { fieldError(input, '合言葉が違います', form); input.select(); return; }
    toast('この端末を持ち主として登録しました');
    renderHome();
  };
  det.append(sum, form);
  box.append(det);
}

// 部屋の帯を畳む（2026-11-16 本人の依頼「部屋コード、遊びを遊んでいるときは表示しない、タップすると出てくるようにする」。room.md）:
// 対局の画面（待合室と、ゲストが対局から見に行った待合室を除く）では、帯を小さな「🔑 部屋」（通信の具合の丸つき）に畳み、押すと開く。
// 開けたかは S.roomOpen にその対局の round を入れて覚える（端末ごと。送らない）。次の対局ではまた畳む（Claude の判断）。
const roomFolded = () => !!S?.order && !(S.lobbyView && !S.isHost) && S.roomOpen !== S.round;
// 待合室の部屋の帯を1行に（2026-12-22 本人の選択。room.md「UI・UX の38回目」の6）: 「部屋コード」の字は 🔑、「あなたを入れて◯人が接続中」は緑の丸と3本の棒、「🏷 名前を付ける」は 🏷 だけにする
// （人数は、すぐ下の席の丸と名前の札で分かる）。応答が無い・遅い・切れたなど、困ったことがあるとき（.warn）だけ、2段目に今までどおりの文を出す。文は読み上げにはいつも残す（sr-only）。
// Claude の判断: 部屋に入ってはじめてつなぐ間は CONN_QUIET_MS まで文を出さない（部屋を作るたびに、帯が2段になってすぐ1段へ縮むため）。対局の画面で開いた帯は今までどおり。
//   まだ部屋に入れてもらっていない間（つなぐ画面）は帯を出さない（つなぐ2つの丸と同じことを2か所で言わない。UI・UX の38回目の4）
const CONN_QUIET_MS = 4000;
let quietTimer = 0;
function renderRoomBar() {
  const bar = el('room-bar');
  if (!S || S.mode !== 'online' || notInYet()) { bar.hidden = true; if (S) renderNetBanner(); return; }
  bar.hidden = false;
  const playing = !!S.order && !(S.lobbyView && !S.isHost);
  bar.classList.toggle('one', !playing);
  bar.classList.toggle('folded', roomFolded());
  el('btn-room-fold').hidden = !playing;
  el('btn-room-fold').setAttribute('aria-expanded', String(!roomFolded()));
  el('room-code').textContent = S.code + (S.lockPw || S.locked ? ' 🔒' : '');
  el('room-name').textContent = S.roomName ? '🏷 ' + S.roomName : '';
  el('room-name').hidden = !S.roomName || (S.isHost && !playing); // 部屋を作った人の待合室では、🏷 の札に名前が出る
  // 部屋の名前を付ける欄（ホストの待合室だけ）: 2026-11-22 本人の依頼で待合室の中から部屋コードの上へ移した。帯は通信の具合が変わるたびに描き直すので、
  // 欄は1回だけ作って残し、打っている間（フォーカスがある間）は中身を書き換えない
  // 部屋を作った人の待合室を短く（2026-12-06。UI・UX の24回目の11）: 欄はいつも出さず、🏷 の小さな札（付けたあとは「🏷 名前」。2026-12-22）を押したときだけ開く。
  // Claude の判断: 名前を決めた（Enter か欄の外へ出た）ら閉じる。開け閉めは部屋の人に送らない（この端末だけ）
  let edit = bar.querySelector('.lobby-roomname');
  let chip = bar.querySelector('.nm-chip');
  if (S.isHost && !playing) {
    if (!chip) {
      chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'nm-chip';
      chip.onclick = () => { nameOpen = !nameOpen; renderRoomBar(); if (nameOpen) bar.querySelector('.lobby-roomname input')?.focus(); };
      el('btn-invite').after(chip);
    }
    chip.textContent = S.roomName ? '🏷 ' + S.roomName : '🏷';
    chip.title = S.roomName ? '部屋の名前を変える' : '部屋に名前を付ける';
    chip.setAttribute('aria-label', S.roomName ? `部屋の名前「${S.roomName}」を変える` : chip.title);
    chip.setAttribute('aria-expanded', String(nameOpen));
    if (nameOpen) {
      if (!edit) { edit = roomNamePanel(); chip.after(edit); }
      else if (document.activeElement !== edit.querySelector('input')) edit.querySelector('input').value = S.roomName ?? '';
    } else { edit?.remove(); bar.querySelector('.field-note')?.remove(); }
  } else { edit?.remove(); chip?.remove(); bar.querySelector('.field-note')?.remove(); nameOpen = false; } // 欄の下の一言も一緒に消す（2026-12-08 の Codex の点検）
  el('btn-invite').hidden = aloneHost(); // ひとりの間は下の段に出す（lobbyDock）

  const others = S.members.filter((id) => id !== S.myId);
  const lost = others.filter(noReply).length;
  let cls = 'off';
  let text;
  if (S.conn !== 'ready') {
    text = S.conn === 'error' ? '通信できません' : '通信サーバーに接続中…';
  } else if (!S.isHost && S.hostLeft) {
    text = '部屋を作った人が出ました';
  } else if (!others.length) {
    cls = 'wait'; text = S.isHost ? '友だちを待っています' : '部屋の情報を待っています';
  } else if (lost) {
    cls = 'wait'; text = others.length === 1 ? '相手の応答がありません' : `${lost}人の応答がありません`;
  } else {
    cls = 'on'; text = others.length === 1 ? '相手と接続中' : `あなたを入れて${others.length + 1}人が接続中`;
  }
  // 通信の具合（2026-10-07 の18回目の案）: 自分の合図が中継サーバーから戻るまでの時間（遅れ）を添える。遅いときは黄色
  // 2026-12-17 から遅れは字でなく、点の横の3本の棒（名前の札の sigBars と同じ形）。押すと遅れの秒をお知らせで出す（room.md「UI・UX の34回目」の7。
  // 前は「（遅れ 0.3秒）」の字が出たり消えたりして2行に折れ、部屋の帯から下が上下していた）
  let note = '';
  let lv = 0;
  // 最初の合図から戻らないとき（S.rtt がまだ無い）も、12秒たったら棒1本を出す（2026-12-17 の Codex の点検）
  const stuck = S.conn === 'ready' && netStuck();
  if (S.conn === 'ready' && (S.rtt != null || stuck)) {
    if ((stuck || S.rtt > SLOW_MS) && cls === 'on') { cls = 'wait'; text = '通信が遅れています'; }
    note = stuck ? '合図が戻ってきません' : `遅れ ${(S.rtt / 1000).toFixed(1)}秒`;
    lv = stuck ? 1 : S.rtt > SLOW_MS ? 2 : 3;
  }
  el('presence-dot').className = 'dot ' + cls;
  const first = S.conn !== 'ready' && S.conn !== 'error' && !S.everReady && Date.now() - S.enterAt < CONN_QUIET_MS; // はじめてつなぐ間
  clearTimeout(quietTimer);
  if (first) quietTimer = setTimeout(() => { if (S?.mode === 'online') renderRoomBar(); }, CONN_QUIET_MS - (Date.now() - S.enterAt) + 50);
  const calm = !playing && (cls === 'on' || first || (S.conn === 'ready' && S.isHost && !others.length));
  bar.classList.toggle('warn', !playing && !calm);
  const say = document.createElement('span');
  if (calm) say.className = 'sr-only';
  say.textContent = text;
  el('presence-text').replaceChildren(say);
  if (note) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `sig sig${lv} pres-sig`;
    b.innerHTML = '<i></i><i></i><i></i>';
    b.title = note;
    b.setAttribute('aria-label', `通信の${note}`);
    b.onclick = () => toast(`📶 通信の${note}`);
    el('presence-text').prepend(b);
    text += `（${note}）`;
  }
  el('btn-room-fold').innerHTML = roomFolded() ? `🔑 部屋 <span class="dot ${cls}" aria-hidden="true"></span>` : '▲ たたむ'; // cls は上の決まった言葉だけ
  el('btn-room-fold').title = roomFolded() ? `部屋コード・${text}` : '';
  renderNetBanner();
}

/* ---------- 通信の具合（2026-10-07 の18回目の案） ---------- */
// 生存確認の合図（ping）に送った時刻を入れ、自分に戻ってきたときの差を遅れ（S.rtt）にする。
// S.pingAt = まだ戻っていない合図のうち一番古いものを送った時刻（戻ったら null）。
// 一度つながったあとで切れたら、画面の一番上に帯を出す（下へスクロールしていても見えるように）。
const SLOW_MS = 1500; // 遅れがこれより長いと「遅れています」
const STUCK_MS = 12000; // 合図がこれより長く戻らないと「遅れています」（切れたと分かる前）
const netStuck = () => S.pingAt != null && Date.now() - S.pingAt > STUCK_MS;

function onSelf(msg) {
  if (msg.type === 'move' || msg.type === 'state') { sendBack(msg); return; }
  if (msg.type !== 'ping' || !Number.isFinite(msg.t)) return;
  if (!selfFresh()) S.freshAt = Date.now(); // 自分の通信が戻った時刻（noReply）
  S.selfAt = Date.now(); // ホストがつながっている印（gone）
  S.rtt = Math.max(0, Date.now() - msg.t);
  S.pingAt = null;
  renderRoomBar();
}

/* ---------- 手が届いたかの印（2026-11-11 本人の選択。room.md「UI・UX の4回目」） ---------- */
// オンラインで自分が打った手（onBoardMove）を送ってから、中継サーバーから自分に戻ってくる（onSelf）までは、盤の最後の手の印（.last・[data-last]）を点線にする（board の .sending）。
// 2026-11-14 本人の依頼で「✓ 届きました」「送っています…」の字はやめた。字を出すのは、つながっていない間の「まだ届いていません。つなぎ直しています…」だけ。
// Claude の判断: 戻ってきた手の一覧が、送ったときの長さ以上で同じ対局なら届いたとみる（ホストが CPU の手を足して送り直したものでもよい）。
// つなぎ直したときはゲストが手の一覧を送り直す（onConn）ので、それが戻れば届いたになる。
function markSending() {
  if (S.mode !== 'online') return;
  S.sendWait = { key: timerKey(), len: S.moves.length + 1 };
}
function sendBack(msg) {
  const w = S.sendWait;
  if (!w || msg.gameId !== S.gameId || msg.round !== S.round || w.key !== timerKey() || !Array.isArray(msg.moves) || msg.moves.length < w.len) return;
  S.sendWait = null;
  showSendMark();
}
function showSendMark() {
  const status = el('status');
  let chip = status.querySelector('.send-chip');
  const waiting = S?.sendWait && S.sendWait.key === timerKey();
  el('board').classList.toggle('sending', !!waiting);
  if (!waiting || S.conn === 'ready') { chip?.remove(); return; }
  if (!chip) {
    chip = document.createElement('div');
    chip.className = 'send-chip lost';
    chip.setAttribute('aria-hidden', 'true'); // 目で見る印（読み上げると打つたびにうるさい）
    status.append(chip);
  }
  chip.textContent = 'まだ届いていません。つなぎ直しています…';
}

function renderNetBanner() {
  let bar = document.getElementById('net-banner');
  const show = S?.mode === 'online' && S.everReady && S.conn !== 'ready' && !el('screen-play').hidden;
  if (!show) { if (bar) bar.hidden = true; return; }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'net-banner';
    bar.className = 'net-banner';
    bar.setAttribute('role', 'status');
    el('screen-play').prepend(bar); // 対局の画面の一番上（上の段を隠さず、下へスクロールしても上に貼り付く）
  }
  bar.hidden = false;
  bar.textContent = navigator.onLine === false
    ? '⚠ ネットにつながっていません。つながったら自動でつなぎ直します'
    : '⚠ 通信が切れました。つなぎ直しています…';
}
window.addEventListener('online', () => { if (S) renderRoomBar(); });
window.addEventListener('offline', () => { if (S) renderRoomBar(); });

// ホストを待っています（2026-12-04 本人の選択。room.md「UI・UX の23回目」の10）: ゲスト・観戦の人の対局の画面で、自分の通信は戻っている（S.selfAt が新しい）のに
// ホストの合図が LOOK_QUIET_MS（💤 よそ見中の印と同じ）より長く途切れたら、上に「ホスト（名前）の通信を待っています ◯秒」の帯を出し、1秒ごとに数える。
// 合図が戻ったら帯を消して「ホストの通信が戻りました」と一言。Claude の判断: 自分の通信が切れているときは上の帯（net-banner）に任せて出さない。ホストが出たとき（hostLeft）も出さない
const hostQuiet = () => {
  if (S?.mode !== 'online' || S.isHost || !S.order || S.hostLeft || S.conn !== 'ready' || el('screen-play').hidden || !S.members.includes(S.myId)) return 0;
  if (Date.now() - (S.selfAt ?? 0) >= SELF_FRESH_MS) return 0;
  const quiet = Date.now() - (S.seen[S.members[0]] ?? Date.now());
  return quiet > LOOK_QUIET_MS ? quiet : 0;
};
function renderHostWait() {
  let bar = document.getElementById('host-wait');
  const quiet = hostQuiet();
  if (!quiet) {
    if (bar && !bar.hidden) {
      bar.hidden = true;
      if (S?.mode === 'online' && !el('screen-play').hidden && Date.now() - (S.seen[S.members[0]] ?? 0) < LOOK_QUIET_MS) toast('ホストの通信が戻りました');
    }
    return;
  }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'host-wait';
    bar.className = 'net-banner host-wait';
    bar.setAttribute('role', 'status');
    bar.innerHTML = '<span class="host-wait-sand" aria-hidden="true">⏳</span><span class="host-wait-text"></span><b class="host-wait-sec"></b>';
  }
  if (bar.parentNode !== el('screen-play')) el('screen-play').prepend(bar);
  bar.hidden = false;
  bar.querySelector('.host-wait-text').textContent = `ホスト（${nameOf(S.members[0])}）の通信を待っています`;
  bar.querySelector('.host-wait-sec').textContent = `${Math.floor(quiet / 1000)}秒`;
}
setInterval(renderHostWait, 1000);

/* ---------- 観戦の人数（2026-10-07 の19回目の案）: オンラインの対局の画面に「👀 2人が観戦中（名前）」を出す ---------- */
// 観戦の人 = 部屋にいて、この対局の顔ぶれ（order）に入っていない人（自分も含む）。いなければ出さない。
// エアホッケーは状態の欄を描かないので出ない。名前は外から来た値なので esc() を通す。
function watchHtml() {
  if (S.mode !== 'online' || !S.order) return '';
  const ids = S.members.filter((id) => !S.order.includes(id));
  if (!ids.length) return '';
  return `👀 ${ids.length}人が観戦中（${ids.map((id) => esc(id === S.myId ? 'あなた' : nameOf(id))).join('、')}）`;
}

// 最後の問題・最後の回を色で知らせる（2026-11-18 本人の選択。room.md「UI・UX の9回目」）: ゲームの見出し（phaseText）の頭が「第10問 / 10」「5回目 / 5」のように
// 何番目と全部の数が同じなら、その部分を「最終問題」「最終回」などに言い換えて色を変える。帯や新しい字は足さない。
// Claude の判断: 見出しの書き方は各ゲームの phaseText のままにし、ここで頭の形だけ見て言い換える（ゲームごとに直さない）。全部が1つだけのときは言い換えない。
// 言い換えた見出しが初めて出たときだけ少しふくらませる（描き直しのたびに動かないよう、出した見出しを覚える）
const FINAL_WORDS = [
  [/^第(\d+)問 \/ (\d+)/, '最終問題'], [/^(\d+)問目 \/ (\d+)/, '最終問題'], [/^(\d+)回目 \/ (\d+)/, '最終回'], [/^第(\d+)回 \/ (\d+)/, '最終回'],
  [/^(\d+)回戦 \/ (\d+)/, '最終戦'], [/^ラウンド (\d+) \/ (\d+)/, '最終ラウンド'], [/^(\d+)枚目 \/ (\d+)/, '最後の1枚'],
];
let finalSeen = '';
function finalMark(text) {
  if (typeof text !== 'string') return text;
  for (const [re, word] of FINAL_WORDS) {
    const m = text.match(re);
    if (!m || m[1] !== m[2] || Number(m[2]) < 2) continue;
    const key = `${S.gameId}:${S.round}:${S.seed}:${word}`;
    const first = finalSeen !== key && !lessMotion();
    finalSeen = key;
    return `<span class="final-q${first ? ' new' : ''}">${word}</span>${text.slice(m[0].length)}`;
  }
  return text;
}

// 結果の文も判子と同じだけ待たせる（2026-12-03 の Codex の点検のあと本人が推奨を承認。前は data-end-hold の数え上げ・輪が下りる間に、状態の欄に「○○の勝ち」と成績が先に出ていた）。
// 待つ間に描き直されても隠したままにするため、いつまで隠すかを対局ごとに覚える。隠すのは見えなくするだけで、欄の高さは変えない
// 連勝の行（.streak）も隠す（今の対局の勝ちを数えた「2連勝中」が判子より先に読めた。2026-12-04 の Codex の点検）。点の移り変わりの線（.trail）も、右端に最後の点が出るので隠す（2026-12-25）。
// 観戦の人の形勢の帯（.judge-bar。「◯◯ 勝ちそう」と読めた）と、下に留めた段（「もう一回」）も隠し、もう一回の20秒は判子から数える（againFrom。2026-12-31）
let endText = null;
let endCallMs = 0; // いまの決着で、判子の前に出す一声の長さ（ゲームの endCallMs）
const endLeft = () => (S && endText?.key === resultKey() ? Math.max(0, endText.until - Date.now()) : 0); // 判子まであと何 ms（待っていなければ 0）
function holdEndText(status, res, endHold) {
  if (!res) return;
  const key = resultKey();
  if (endHold) endText = { key, until: Date.now() + endHold };
  const left = endText?.key === key ? endText.until - Date.now() : 0;
  if (left <= 0) return;
  const parts = () => el('status').querySelectorAll(':scope > .status-main, :scope > .tally, :scope > .streak, :scope > .turn-band, :scope > .trail, :scope > .judge-bar');
  status.querySelectorAll(':scope > .status-main, :scope > .tally, :scope > .streak, :scope > .turn-band, :scope > .trail, :scope > .judge-bar').forEach((x) => { x.style.visibility = 'hidden'; });
  // 下に留めた段（「もう一回」）も隠す（決着の演出が段の裏に隠れ、段が出ただけで終わりだと分かったため）。段は場所を取ったままなので、出すときに盤は動かない
  const dock = el('dock');
  if (dock) dock.style.visibility = 'hidden';
  const e = endText;
  clearTimeout(holdEndText.timer);
  holdEndText.timer = setTimeout(() => { if (endText === e) [...parts(), dock].forEach((x) => x?.style.removeProperty('visibility')); }, left);
}

// 決め手のスローを押して飛ばしたとき（slowSkip）: 隠していた文をすぐ出す
function showEndText() {
  clearTimeout(holdEndText.timer);
  if (endCallMs && endText) { endText.until = Date.now() + endCallMs; holdEndText.timer = setTimeout(() => { endCallMs = 0; showEndText(); }, endCallMs); return; } // 飛ばしても、一声の間は隠しておく
  endText = null;
  for (const x of [...el('status').children, el('dock')]) x?.style.removeProperty('visibility');
}

// 見出しの長さの見積もり（全角1字を1とする。絵文字は少し広い）
const wideLen = (html) => [...html.replace(/<[^>]*>/g, '').replace(/&#?\w+;/g, 'x')].reduce((n, c) => n + (c < '\u0100' ? 0.62 : c > '\uffff' ? 1.4 : 1), 0);

function statusHtml(game, st, res) {
  const me = myPlayer();
  let main;
  let sub = '';
  let gave = '';
  if (game.multi) {
    const pn = (p) => `<b>${esc(p === me ? 'あなた' : nameOf(S.order[p]))}</b>`;
    if (res) {
      if (game.resultText) main = game.resultText(res, me, pn);
      else main = res.winner === me ? 'あなたの勝ち！🎉' : `${pn(res.winner)}の勝ち！`;
    } else {
      const t = game.turn(st);
      if (t === null) main = finalMark(game.phaseText?.(st, me, pn) ?? '');
      else if (t === me) main = 'あなたのターン';
      else main = `${pn(t)}のターン…`;
      // 手番があるあいだも「2回戦 / 3」などを頭に添える（ゲームの turnHead。シーソー・てんびん当ての1台。2026-11-18 の Codex の点検で、回数がどこにも出ていなかった）
      const head = t !== null ? game.turnHead?.(st) : '';
      if (head) main = `${finalMark(head)}・${main}`;
    }
    if (me === SPECTATOR) sub = vacantSeats().length && !res ? '観戦中です（部屋を出た人の席に、下のボタンで途中から入れます）' : '観戦中です（次の対局から参加できます）';
  } else {
    const n = roundOrder().length || 2;
    const name = (p) => seatMark(game, p);
    // 部屋を出た人の席は CPU が打っているので、そう書き添える
    const who = (p) => {
      const id = roundOrder()[p];
      return esc(nameOf(id)) + (!isCpu(id) && !S.members.includes(id) ? '・CPU が代わりに' : '');
    };
    if (res) {
      if (res.winner === null) main = '引き分け！';
      else if (S.mode === 'local') main = `${name(res.winner)}の勝ち！🎉`;
      else if (me === SPECTATOR) main = `${name(res.winner)}（${who(res.winner)}）の勝ち！`;
      else if (res.winner === me) main = 'あなたの勝ち！🎉';
      else main = n > 2 ? `${name(res.winner)}（${who(res.winner)}）の勝ち…` : 'あなたの負け…';
    } else if (S.mode === 'local') {
      main = `${name(game.turn(st))}のターン`;
    } else if (!seatsFilled()) {
      main = '友だちの参加を待っています。<br>上の「招待する」で部屋のリンクを送ってください。';
    } else if (me === SPECTATOR) {
      main = `${name(game.turn(st))}（${who(game.turn(st))}）のターン`;
    } else {
      const t = game.turn(st);
      main = t === me ? 'あなたのターン' : n > 2 ? `${name(t)}（${who(t)}）のターン…` : '相手のターン…';
    }
    if (res && Number.isInteger(res.gave)) gave = `🏳 ${res.gave === me ? 'あなた' : `${name(res.gave)}（${who(res.gave)}）`}が参りました`; // 参りました（2026-11-12。32回目の2から下の札の列に出す）
    // 対局している人の「あなたは ○・相手は △△」の行は 2026-11-14 本人の依頼でやめた（だれが何色かは順番の帯でわかる）。観戦の人の行は残す
    if (S.mode === 'online' && me === SPECTATOR) sub = '観戦中: ' + roundOrder().map((_, p) => `${name(p)} ${who(p)}`).join(' ／ ');
  }
  // 名前が長くて1行に入らない見出しは、「◯◯が」「◯◯の」のうしろでも折れるようにする（2027-01-01。言葉の途中で折れていた）
  main = String(main).replace(/<\/b>[がのはをにとも]/g, '$&<wbr>');
  // 番のあるゲームの長い見出しは、字を小さくして「あなたのターン」と同じ高さに収める（2027-01-02。その場面だけ2行になって、盤が下へ動いていた）
  const w = game.multi && (!game.realtime || BEG_GAMES.has(S.gameId)) && !res ? wideLen(main) : 0;
  let html = w > 13 ? `<div class="status-main fit" style="--w:${w.toFixed(1)}"><span>${main}</span></div>` : `<div class="status-main">${main}</div>`;
  if (sub) html += `<div class="status-sub">${sub}</div>`;
  // 考えた時間の行は 2026-11-22 本人の依頼でやめ、順番の帯の各席の四角の下に出す（turnBand の turnTime）
  const extra = game.info?.(st);
  if (extra) html += `<div class="status-sub">${extra}</div>`;
  const streak = streakHtml();
  if (streak) html += `<div class="status-sub streak">${streak}</div>`;
  const watch = watchHtml();
  if (watch) html += `<div class="status-sub watch">${watch}</div>`;
  if (res) html += resultChips(game, gave);
  const stay = res ? stayHtml(res) : '';
  if (stay) html += `<div class="status-sub stay">${stay}</div>`;
  return html;
}

/* ---------- 盤のゲームの考えた時間（制限はしない。見せるだけ） ---------- */
// この端末で手を受け取った時刻から数える（手の一覧に時刻は入れない。apply は時刻を使わない決まりのため）。
// 端末ごとに通信の遅れの分だけずれるが、見せるだけなので合わせない。
// S.clock = { key: どの対局か, at: 最後に番が替わった時刻, len: 数え終えた手の数, turn: いまの番, res: 決着したか, log: [[打った人, かかった ms], …] }
function tickClock(game, st, res) {
  const key = S.gameId + ':' + S.round;
  const now = Date.now();
  let c = S.clock;
  if (!c || c.key !== key) c = { key, at: now, len: 0, turn: game.turn(st), res: false, log: [] };
  if (S.moves.length < c.len) { // 「1手戻す」・待った
    upAgain(); // 打ち直した手でも「ゴールまで」の数え上がりを最初から見せる
    c = { ...c, len: S.moves.length, log: c.log.slice(0, S.moves.length), at: now };
  }
  if (S.moves.length > c.len) {
    const log = c.log.slice();
    log.push([c.turn, now - c.at]);
    while (log.length < S.moves.length) log.push([null, 0]); // まとめて届いた手は最初の1手に時間を付ける
    c = { ...c, len: S.moves.length, log, at: now };
  }
  c.turn = res ? null : game.turn(st);
  c.res = !!res;
  if (c !== S.clock) { S.clock = c; saveRoom(); }
}

const clockText = (ms) => {
  const sec = Math.floor(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
};

// 席ごとの考えた時間の合計（ms）と、いまの番の人が考えている時間（ms）
function thinkTimes(n) {
  const c = S.clock;
  const used = Array(Math.max(2, n)).fill(0);
  const seat = (p) => Number.isInteger(p) && p >= 0 && p < used.length;
  for (const [p, ms] of c.log) if (seat(p)) used[p] += ms;
  const live = !c.res && seat(c.turn) ? Date.now() - c.at : 0;
  if (live) used[c.turn] += live;
  // 1手ごとの持ち時間（マルバツの詳細設定「持ち時間」）の残り秒数。1手目の足した分（TURN_LIMIT_FIRST）は見せない（「5秒」の設定で「残り7秒」と出ないように）
  const game = GAMES[S.gameId];
  const lim = c.res || !game ? 0 : turnLimitMs(game);
  const sec = lim ? game.turnLimit(rulesOf(S.gameId, S.rules)) : 0;
  const left = lim && seat(c.turn) ? Math.max(0, Math.min(sec, Math.ceil((lim - live) / 1000))) : null;
  return { used, live, turn: c.res ? null : c.turn, left };
}
// 順番の帯の四角の下に出す考えた時間（2026-11-22 本人の依頼「思考時間の行を消して、番手表記の四角の下に表示する」）。
// Claude の判断: 出すのはその席の合計で、いまの番の席だけ太字で数え続け、「この手で考えている時間」を小さく添える（前の行の「考え中 0:05」の代わり）。
// 持ち時間があるときは、いまの番の席の「この手で考えている時間」の代わりに「残り ◯秒」を出す（前の行の「（残り ◯秒）」を移した。残り3秒から朱色）。
// 決着のあとは合計だけ（帯は勝った人がいるときだけ出るので、引き分けでは出ない）。数え直しは下の setInterval が字だけ書き換える
function turnTimeText(i, t) {
  const now = t.turn === i;
  const extra = now && t.left !== null ? ` <span class="turn-left${t.left <= 3 ? ' low' : ''}">残り<b>${t.left}秒</b></span>`
    : now && t.live >= 1000 ? `<small>（${clockText(t.live)}）</small>` : '';
  return `⏱ ${now ? `<b>${clockText(t.used[i])}</b>` : clockText(t.used[i])}${extra}`;
}

/* ---------- 1手ごとの持ち時間（2026-11-22 本人の依頼「マルバツ、持ち時間制限のルールを作って」。形は Claude の推奨を本人が承認） ---------- */
// ゲームが turnLimit(詳細設定) で秒数（0 は無し）を返すと、番の人が1手にその秒数より長くかかったら、ホストの端末がおまかせの手（ゲームの timeoutMove。
// 打てる所からくじ）をその人の代わりに打って次の人の番にする。いまはマルバツだけ（詳細設定「持ち時間」。同じ画面の対局は詳細設定が無いのでオンラインだけ）。
// 測り始めは、考えた時間と同じくこの端末が手を受け取った時刻（S.clock.at）。ホストはゲストの手が通信で遅れて届く分 TURN_LIMIT_GRACE だけ多く待つ
// （そのあいだに届いたゲストの手はそのまま通る。時間切れの手のあとに届いた手は、いつもどおりホストの一覧に合わせて捨てられる）。
// CPU の席（部屋を出た人の席を CPU が打っている間も）は数えない（CPU はすぐ打つ）。待ったで戻したときは、その時から測り直す（tickClock が at を進める）。
// 時間切れは手の一覧に印を入れない（手はふつうの手と同じ形）。各端末が自分の残りが0になったときに一言（toast）を出す。
const TURN_LIMIT_GRACE = 700;
const TURN_LIMIT_FIRST = 2500; // 1手目だけ足す（始まりの顔合わせ（introFx。1.5〜2.5秒）が出ている間も時計は進むため）
const turnLimitMs = (game) => {
  const sec = S?.mode === 'online' && S.order ? game.turnLimit?.(rulesOf(S.gameId, S.rules)) ?? 0 : 0;
  return sec ? sec * 1000 + (S.moves.length ? 0 : TURN_LIMIT_FIRST) : 0;
};
let limitKey = null;
const limitKeyOf = (p) => `${S.code}:${S.gameId}:${S.round}:${S.undo ?? 0}:${S.moves.length}:${S.order?.[p]}:${S.clock?.at}`;
// 自分の時間切れの一言を出した番。この番のうちは自分では打たせない（ホストのおまかせの手と本人の手が同じ番に通らないように。2026-11-24 の Codex の点検）
let limitOut = null;
function watchTurnLimit(game, st, res) {
  const lim = turnLimitMs(game);
  if (!lim || res || !seatsFilled() || !S.clock) return;
  const p = game.turn(st);
  if (!Number.isInteger(p) || cpuPlays(S.order[p])) return;
  const keyNow = () => limitKeyOf(p);
  const key = keyNow();
  if (limitKey === key) return;
  limitKey = key;
  const session = S;
  const due = S.clock.at + lim - Date.now();
  setTimeout(() => { // 各端末の一言（自分の画面の残りが0になったとき）
    if (S !== session || keyNow() !== key) return;
    if (p === myPlayer()) { limitOut = key; render(); }
    toast(p === myPlayer() ? '⏰ 時間切れ！ おまかせで置きます' : `⏰ ${game.players[col(p)]}の時間切れ`);
  }, Math.max(0, due));
  if (!S.isHost) return;
  // 戻ってすぐ打つと、離れている間に送られた手が消えるので、読み込み直したときと裏から戻ったときは、時間切れになっていても少し待つ（backLeft。待ち方は againLate と同じ。2027-01-01 から、時間切れの前後に戻ったときも）
  const at = Math.max(Date.now(), S.clock.at + lim + TURN_LIMIT_GRACE);
  let first = 0; // 時刻が来て、初めて動いたとき
  const auto = () => {
    if (S !== session || keyNow() !== key) return;
    if (!first) { first = Date.now(); if (first - at > LATE_TIMER_MS) S.backAt = first; }
    const wait = Math.max(backLeft(), longHidden() ? first + HIDE_LOOK_MS - Date.now() : 0);
    if (wait > 0) { setTimeout(auto, Math.min(wait, 250)); return; }
    const now = replay(S);
    if (!now || game.result(now) || game.turn(now) !== p) return;
    const move = game.timeoutMove?.(now, p, rulesOf(S.gameId, S.rules)) ?? null;
    if (move !== null && game.apply(now, move)) pushMove(move);
  };
  setTimeout(auto, at - Date.now());
}

setInterval(() => {
  if (!S?.clock || S.clock.res) return;
  const boxes = document.querySelectorAll('#screen-play .turn-time[data-seat]');
  if (!boxes.length) return;
  const t = thinkTimes(boxes.length);
  boxes.forEach((b) => { b.innerHTML = turnTimeText(Number(b.dataset.seat), t); });
}, 500);

// 遊び方の図を作る（書き方は howto-fig.js の先頭）
function howtoFigs(figs) {
  const wrap = document.createElement('div');
  wrap.className = 'hf';
  figs.forEach((f, i) => {
    const fig = document.createElement('figure');
    fig.className = 'hf-fig';
    const grid = document.createElement('div');
    grid.className = 'hf-grid';
    for (const line of f.g.split(' / ')) {
      const row = document.createElement('div');
      row.className = 'hf-row';
      for (const tok of line.split(' ').filter(Boolean)) {
        const cell = document.createElement('span');
        let t = tok;
        if (t.startsWith('~')) { cell.className = 'hf-text'; t = t.slice(1); }
        else if (t.startsWith('[') && t.endsWith(']')) { t = t.slice(1, -1); cell.className = 'hf-card' + (/[♥♦]/.test(t) ? ' red' : '') + (t === '🃏' ? ' joker' : ''); }
        else {
          cell.className = 'hf-cell';
          if (t.startsWith('!')) { cell.classList.add('hi'); t = t.slice(1); }
          if (/^[♠♣♥♦]/.test(t)) cell.classList.add('hf-card', ...(/[♥♦]/.test(t) ? ['red'] : []));
          if (t === '.') t = '';
        }
        cell.textContent = t;
        row.append(cell);
      }
      grid.append(row);
    }
    const cap = document.createElement('figcaption');
    cap.textContent = `${figs.length > 1 ? `${i + 1}. ` : ''}${f.c}`;
    fig.append(grid, cap);
    wrap.append(fig);
  });
  return wrap;
}

// 「？遊び方」。ゲームが変わったら中身を差し替えて閉じる。開け閉めは描き直しても保つ
let howtoFor = null;
function renderHowto(game) {
  const btn = el('btn-howto');
  const box = el('howto');
  btn.hidden = !game?.howto;
  if (!game?.howto) { box.hidden = true; howtoFor = null; return; }
  const changed = changedRules(game);
  const key = game.id + '\n' + changed.join('\n');
  if (howtoFor !== key) {
    if (howtoFor?.split('\n')[0] !== game.id) box.hidden = true; // ゲームが変わったら閉じる（ルールが変わっただけなら開いたまま）
    howtoFor = key;
    const lines = game.howto.map((t) => { const p = document.createElement('p'); p.textContent = t; return p; });
    // 図があれば図を上に出し、文は「くわしく」に畳む（2026-10-26 本人の依頼「図解を中心に・文は短く」）
    const figs = game.howtoFigs?.length ? [howtoFigs(game.howtoFigs)] : [];
    let detail = lines;
    if (figs.length) {
      const d = document.createElement('details');
      d.className = 'howto-more';
      const sum = document.createElement('summary');
      sum.textContent = 'くわしく（細かいルール・詳細設定）';
      d.append(sum, ...lines);
      detail = [d];
    }
    const rules = document.createElement('div');
    rules.className = 'howto-rules';
    const head = document.createElement('b');
    head.textContent = '📋 いまのルール';
    const body = document.createElement('span');
    body.textContent = changed.length ? `（最初と変えたもの）${changed.join('・')}` : '（詳細設定は最初のまま）';
    rules.append(head, ' ', body);
    box.replaceChildren(...figs, ...detail, ...(game.settings?.length ? [rules] : [])); // 詳細設定の無いゲームには出さない
  }
  btn.setAttribute('aria-expanded', String(!box.hidden));
}

// 下の段（ボタンと「👀 見る画面」）を作る場所。下の段の選択欄を開いている間は、作り直さず
// 画面に出ない入れ物へ作って捨てる（作り直すと開いた一覧が閉じる。手が次々に届く難読漢字などで選べなかった。「ゲームを変える」は 2026-11-16 から小窓なので当たらない）
let controlsEl = null;
const ctl = () => controlsEl;

// 描き直しの間はページの長さを今のまま保つ。作り直しの途中でページが一瞬短くなると、下へスクロールしていた
// 画面が上へ引き戻される（麻雀で牌を押すたびに起きた）
// fn で描き直したあと、data-keep="key" の物が画面の同じ高さに来るようにスクロールを足し引きする（押したボタンが逃げないように）。
// 描き直しが終わってから測るので、render の中で長さを測らない決まり（CLAUDE.md の「壊しやすい所」）には当たらない。
function keepPlace(key, fn) {
  const at = () => document.querySelector(`[data-keep="${key}"]`)?.getBoundingClientRect().top;
  const before = at();
  fn();
  const after = at();
  if (before !== undefined && after !== undefined && Math.abs(after - before) > 1) window.scrollBy(0, after - before);
}

// 決着のあとに描いた盤の見比べ（render の「決着のあとの描き直しでは…盤を作り直さない」）: { sig: boardSig の値, node: そのとき描いた盤の最初の子 }
let boardKeep = null;
let boardStale = false; // 「この人を隠す」を押した（render が盤を作り直させる）
let readingWas = false; // 描き直す前に、遊び方かメニューを見ていた
// 盤の描き方を変えうるもの。opts の関数（onMove・peek・stream）は JSON に入らない。fresh・gaveNow は新しい手のときだけ立つので外す。
// 色の組（data-skin）と html の class（字の大きさ・色に形・ひかえめ）・画面の大きさも入れる（canvas に色を写すゲーム・大きさを測って描くゲームがあるため）
function boardSig(key, opts) {
  const html = document.documentElement;
  // 最後の手の中身も入れる（同じ手の数のまま、ホストの一覧に合わせて決着の手が差し替わったとき、盤を描き直すように。2026-12-15 の Codex の点検）
  return JSON.stringify([key, S.moves.length, S.undo ?? 0, S.moves[S.moves.length - 1] ?? null, { ...opts, fresh: undefined, gaveNow: undefined }, html.dataset.skin ?? '', html.className, innerWidth, innerHeight]);
}

// 打ったばかりの自分の手が一覧から消えている間（withMine）は、描いている間だけ一覧の後ろに足す。局面にだけ足すと「新しい手」に数えないので、自分の手で開いた答え（指スマの親指の数 など）が
// 先に出てから、足し直した一覧が届いて、数え上げが始めから流れた（2027-01-01）
function render() {
  if (!S) return;
  const s = S, real = s.moves, add = [];
  if (s.order && mineJust.list.length) withMine(GAMES[s.gameId], replay(s), add);
  if (!add.length) { renderAll(); return; }
  const list = s.moves = [...real, ...add], n = list.length;
  try { renderAll(); } finally { if (s.moves === list && list.length === n) s.moves = real; } // 描いている間に打った手（onBoardMove）があれば、足した手も入った一覧で送ってあるので戻さない
}
function renderAll() {
  // 続けて遊ぶ間は、その人の色と形を変えない（2026-11-13）: ゲームの描く所（util.js の col）へ、この対局の席の色を渡す
  setSeatColors(S.mode === 'online' && GAMES[S.gameId]?.keepColor && S.colors?.length === S.order?.length ? S.colors : null);
  const flyBefore = flySnap(); // 札や駒がすっと動く（2026-11-06）: 描き直す前の場所（描き直しの途中では測らない）
  const cleanFrom = cleanSnap(); // 片付けの動き（2026-11-10）: 決着した盤から次の対局へ進むなら、いまの石や駒の写しと場所
  const hopFrom = iconFrom(el('status').querySelector('.wait-hop .wh-ic')); // つながるまでの跳ねる絵（画面をまたいでゲームの絵がつながる。flyIcon）
  readingWas = !resultUp && reading(); // 決着したときに、ページを見出しへ戻すか（fitBack）
  const body = document.body;
  body.style.minHeight = document.documentElement.scrollHeight + 'px';
  // 横に送れる名前の札（party.js の scoreChips の steady）は作り直されるので、送った位置を描き直しの前に覚えて後で戻す（並んでいる順で対応させる）
  const chipsX = [...document.querySelectorAll('.cc-steady')].map((x) => x.scrollLeft);
  const turnWas = S.myTurnNow && S.turnAt === timerKey(); // 盤へ戻る（下の「自分の番が来たら盤へ戻る」）
  S.myTurnNow = false;
  drawPopBox = null;
  try { renderPage(); } finally {
    syncDrawPop(); // 遊びの抽選の小窓（2026-11-22）
    syncLook(); // 待合室でいま見ている物（2026-12-01）
    syncInviteFaces(); // 招待の小窓の部屋の人（2026-12-06）
    body.style.minHeight = '';
    setTurnTitle(S?.myTurnNow);
    if (S) S.turnAt = timerKey();
    if (S?.myTurnNow && !turnWas) setTimeout(backToBoard, 60); // 描き直しが済んでから測る（requestAnimationFrame だと画面が隠れている間は動かない）
    if (chipsX.some((x) => x > 0)) document.querySelectorAll('.cc-steady').forEach((x, i) => { if (chipsX[i]) x.scrollLeft = chipsX[i]; });
  }
  // 画面の切り替え（2026-11-06）: 待合室と対局が入れ替わったとき・次の対局が始まったときに、状態の欄・盤・下の段をふわっと出す
  if (!S) return;
  if (hopFrom && !el('status').querySelector('.wait-hop')) flyIcon(hopFrom, () => el('board').querySelector('.lobby-game-icon')); // 跳ねる絵が待合室の絵に収まる
  const view = S.mode === 'online' && (!S.order || (S.lobbyView && !S.isHost)) ? 'lobby' : 'game:' + timerKey();
  const moved = S.viewKey && S.viewKey !== view;
  if (moved) enterFx([el('status'), el('board'), el('controls')], FADE_KF);
  if (cleanFrom && cleanFrom.next === view) cleanPlay(cleanFrom);
  S.viewKey = view;
  updateSeason();
  // 札や駒がすっと動く（2026-11-06）: 新しく届いた手で描き直したら前の場所から動かし、対局の始めは札を配る。
  // それ以外の描き直しでは、動いている途中の物を続きから動かす
  const deal = flyDealNow;
  flyDealNow = false;
  if (flyBefore || deal) flyPlay(flyBefore ?? new Map(), deal);
  else if (flights.size) flyResume();
  if (view === 'lobby' && moved) fitBack(true); // 対局の画面から待合室へ移ったら、待合室の頭から見せる（party.js）
}

/* ---------- 番が来たらタブの名前で知らせる（2026-10-07。10回目の案。Claude の案から本人が推奨どおり選んだ） ---------- */
// オンラインで自分の番のあいだ、タブの名前の頭に「● あなたのターン」を付ける（ほかのタブを見ていても気づけるように）。
// Claude の判断: 番が決まるゲームだけ（全員が同時に動く realtime のゲームと、番の決まらない場面（turn が null）では付けない。「番が来た」音と同じ考え方）。
const BASE_TITLE = typeof document !== 'undefined' ? document.title : '';
const TURN_TITLE = '● あなたのターン - ';
let turnTitleOn = false;
function setTurnTitle(on) {
  turnTitleOn = !!on;
  showTabTitle();
}
// 人が入った・対局が始まったを、タブの名前と赤い点で（2026-12-08 本人の選択。room.md「UI・UX の28回目」の9）: ほかのタブを見ている間（このタブが隠れている間）に
// 起きたことを、タブの名前の頭に「● ○○が入りました」「● 始まりました」と出し、タブの絵にも赤い点を付ける。タブに戻ったら消す。
// Claude の判断: 知らせるのは、待合室に新しい人が入った（ホストの端末だけ。acceptMember）と、自分が席にいる対局が始まった（ホストでない人。adoptState）の2つ。
// 「あなたのターン」が出ている間はそちらを出す（番の方が急ぐため）。見えているタブでは何もしない。アプリ版はタブが無いので何もしない
let tabNote = '';
function tabNotice(text) {
  if (IS_APP || typeof document === 'undefined' || document.visibilityState === 'visible') return;
  tabNote = text;
  showTabTitle();
}
function showTabTitle() {
  const want = (turnTitleOn ? TURN_TITLE : tabNote ? `● ${tabNote} - ` : '') + BASE_TITLE;
  if (document.title !== want) document.title = want;
  setTurnIcon(turnTitleOn || !!tabNote);
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && tabNote) { tabNote = ''; showTabTitle(); }
});

// タブの絵に赤い点（2026-11-18 本人の選択。room.md「UI・UX の9回目」）: タブの名前の「● あなたのターン」と同じとき、タブの小さな絵（favicon）の右上に赤い点を付ける。
// タブをたくさん開くと名前が切れて見えないため（PC のブラウザ向け）。Claude の判断: 絵はいつもの icon-192.png に点を描き足して data: の URL にし、一度作ったら使い回す。
// 作れなかった（読み込めない・canvas が使えない）ときは点を付けないだけ。アプリ版はタブが無いので何もしない
const iconLink = typeof document !== 'undefined' ? document.querySelector('link[rel="icon"]') : null;
const BASE_ICON = iconLink?.getAttribute('href') ?? '';
let dotIcon = null; // 点を足した絵。null = まだ作っていない、'' = 作れなかった・作っている途中
let iconOn = false;
function setTurnIcon(on) {
  if (!iconLink || IS_APP) return;
  iconOn = on;
  if (on && dotIcon === null) {
    dotIcon = '';
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0, 64, 64);
        g.beginPath();
        g.arc(47, 17, 15, 0, Math.PI * 2);
        g.fillStyle = '#e0261b';
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = '#fff';
        g.stroke();
        dotIcon = c.toDataURL('image/png');
        if (iconOn) iconLink.setAttribute('href', dotIcon);
      } catch { dotIcon = ''; }
    };
    img.src = BASE_ICON;
  }
  const want = on && dotIcon ? dotIcon : BASE_ICON;
  if (iconLink.getAttribute('href') !== want) iconLink.setAttribute('href', want);
}
const myTurnNow = (game, st, res) => S.mode === 'online' && !game.realtime && canMove(game, st, res) && (!game.multi || game.turn(st) === myPlayer());

/* ---------- 人数の詳細設定を部屋の人数に合わせる（2026-10-26 本人の依頼） ---------- */
// 詳細設定「人数」（key players）を持つゲームで、待合室にいる間、部屋の人数（観戦を含む）に合う一番多い人数を選んでおく。
// 合う人数が無い（麻雀で2人など）ときは最初の値。ホストがこの部屋でそのゲームの人数を自分で選んだら、もう合わせない（S.playersSet。送らない）。
// Claude の判断: 合わせた値は「詳細設定を覚える」に入れない（次の部屋は、そのときの人数でまた合わせるため）。
function autoPlayers() {
  const x = GAMES[S.gameId]?.settings?.find((s) => s.key === 'players' && s.choices);
  if (!x || S.playersSet?.[S.gameId]) return;
  const n = S.members.length;
  const fit = x.choices.map(([c]) => c).filter((c) => c <= n);
  const want = n >= 2 && fit.length ? Math.max(...fit) : x.def;
  const cur = rulesOf(S.gameId, S.rules);
  if (cur.players === want) return;
  S.rules = { ...S.rules, [S.gameId]: { ...cur, players: want } };
  saveRoom();
  sendState();
}

/* ---------- 対局の画面のメニュー（2026-11-16 本人の依頼「遊びの操作とそれ以外の操作画面とをわかりやすいように分ける」。room.md） ---------- */
// 対局の画面（待合室を除く）の下の段には遊びの操作だけをそのまま出し、それ以外（リアクション・見やすさ・盤の向き・待合室へ・ゲームを変える・次は見るだけ・
// 画像で共有・部屋の人）は畳んだ「⚙ 部屋のメニュー」（同じ画面の対局は「⚙ メニュー」）の中に出す（本人の選択）。開けたかは S.menuOpen（端末ごと。送らない）。
// 作り: 描き直しの間だけ menuBox に入れ物を置き（openMenu）、メニューに入る部品は menuCtl() へ足し、closeMenu で下の段の最後に畳んで足す。
// 待合室では menuBox が null なので、同じ部品（部屋の人など）が今までどおり下の段へ出る。中身が無ければメニューを出さない。
let menuBox = null;
const menuCtl = () => menuBox ?? ctl();
function openMenu() {
  menuBox = document.createElement('div');
  menuBox.className = 'play-menu-body';
}
function closeMenu() {
  const body = menuBox;
  menuBox = null;
  if (!body?.childElementCount) return;
  const det = document.createElement('details');
  det.className = 'play-menu';
  det.open = !!S.menuOpen;
  det.ontoggle = () => { S.menuOpen = det.open; if (!det.open) fitLate(); };
  const sum = document.createElement('summary');
  sum.textContent = S.mode === 'online' ? '⚙ 部屋のメニュー' : '⚙ メニュー';
  det.append(sum, body);
  ctl().append(det);
}

function renderPage() {
  if (profileFor && profileFor !== DRAW_MENU && !S?.members?.includes(profileFor)) closeProfile(); // 名前を押すと小さな札: 部屋を出た人の札は閉じる（抽選の小さな札は人の札ではないので閉じない）
  if (profileFor === DRAW_MENU && (S?.mode !== 'online' || S.order || !S.isHost)) closeProfile(); // 抽選の小さな札は、部屋を作った人の待合室の間だけ
  menuBox = null; // 前の描き直しが途中で止まっていても、待合室の部品がメニューの入れ物に入らないように
  if (S.mode === 'online') noteMembers(); // 人が入ったら札が飛び込む（memberFx）
  gameChangeFx();
  if (S.mode === 'online' && S.isHost && !S.order && !S.und) autoPlayers();
  const wasUp = resultUp;
  resultUp = false;
  setBanner(false); // 待合室だけ下で出し直す（出し入れは ads.js がまとめるので、続けて呼んでもちらつかない）
  const focused = document.activeElement;
  const keepControls = focused?.tagName === 'SELECT' && el('controls').contains(focused);
  controlsEl = keepControls ? document.createElement('div') : el('controls');
  renderRoomBar();
  const game = S.gameId ? GAMES[S.gameId] : null;
  el('play-title').textContent = S.und ? '待合室' : game ? game.name : '部屋に参加';
  renderHowto(S.und ? null : game);
  el('screen-play').dataset.game = gameNow() ?? '';
  // 待合室の頭を短く（2026-12-10 本人の選択。room.md「UI・UX の32回目」の4）: 待合室（対局の途中で見に来た待合室も）にいる間だけ、上の題名を隠す（style.css の .in-lobby）。
  // 対局の画面とつながるまでの画面は今のまま。タブの名前も今のまま
  // !! で必ず true/false にする（S.lobbyView が undefined のとき式が undefined になり、toggle が描き直しのたびに付け外しして、対局中に題名が出たり消えたりした。2026-12-15）
  el('screen-play').classList.toggle('in-lobby', !!(game && S.mode === 'online' && S.conn !== 'error' && !S.full && !S.lockWait && (!S.order || (S.lobbyView && !S.isHost && !game.live))));
  // スマホを横にしたときの並べ方（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 盤のゲームの対局中だけ、横向きの低い画面で盤を左・ほかを右に並べる（style.css の .land-board）。
  // Claude の判断: 手札やパーティーのゲーム（multi）・エアホッケー（live）・待合室は今のまま（盤が無いか、縦に読む画面のため）
  el('screen-play').classList.toggle('land-board', !!game && !game.multi && !game.live && (S.mode === 'local' || !!S.order));
  const status = el('status');
  const board = el('board');
  // 観戦の「みんなの手札を開く」の欄（appendPeek）は盤の外に置くので、ここで片付ける（待合室・待ち画面・ふりかえり・別のゲームへ移っても残らないように。対局の描画が出し直す）
  board.parentElement?.querySelectorAll(':scope > .peek-hands').forEach((x) => x.remove());
  const controls = ctl();
  controls.innerHTML = '';
  el('dock').hidden = true; // 「始める」を画面の下に固定（待合室の lobbyDock と、結果の画面の appendAgain）
  el('dock').replaceChildren();
  el('dock').classList.remove('again-dock');
  el('dock').style.removeProperty('visibility'); // 判子を待つ間は holdEndText が隠す

  let waiting = null;
  if (S.mode === 'online') {
    if (S.full) waiting = `この部屋は満員です（${MAX_MEMBERS}人まで）。`;
    else if (S.lockWait) waiting = '🔒 この部屋には鍵がかかっています。<br>部屋を作った人に聞いたパスワードを入れてください。';
    else if (S.conn === 'error') waiting = '通信サーバーにつながりませんでした。ネットにつながっているか確かめて、「もう一度つなぐ」を押してください。';
    else if (!game && S.conn !== 'ready') waiting = '通信サーバーにつないでいます…';
    else if (S.noGame) waiting = `新しい遊びの部屋です。${IS_APP ? '<br>App&nbsp;Store でアプリ' : '画面'}を新しくすると入れます。`;
    else if (!game) waiting = S.hereAt && lateReply() ? '部屋を作った人の返事を待っています…' : '部屋の情報を待っています…';
  }
  if (!waiting && game?.live && (S.mode === 'local' || S.order)) { renderLive(game); return; }
  stopLive();
  if (!waiting && S.mode === 'online' && !S.order) {
    if (S.und) renderUndLobby(); else if (game.multi) renderLobby(game); else renderBoardLobby(game);
    if (S.bench?.includes(S.myId)) ctl().append(restButton()); // 観戦に回っている間だけ、戻るボタン（restButton の上のコメント）
    appendMemberPanel();
    setBanner(true);
    return;
  }
  const st = waiting ? null : replay(S);
  if (!waiting && !st) waiting = '対局のデータを読み直しています…';
  if (waiting) {
    // つながるまでの待ち画面（2026-11-10 本人の選択。room.md「演出・アニメーションの3回目」）: つないでいる間と部屋の情報を待つ間は、
    // これから遊ぶゲームの絵（まだ分からなければ 🎲）を上で跳ねさせる。満員・つながらなかったときは出さない
    const hop = S.mode === 'online' && !S.full && S.conn !== 'error' && !game ? waitHop() : '';
    if (nobodyHere()) { if (S.viaLink && !S.fixCode) showWaitHost(status, board); else showNoRoom(status, board); return; }
    // つなぐ間は、絵と2つの丸だけにする（2026-12-22。UI・UX の38回目の4。前は同じことを帯・丸・文の3か所で言っていた）。文は読み上げに残す
    const plain = notInYet() && S.conn !== 'error' && !S.full && !S.lockWait && !S.noGame && !(S.hereAt && lateReply());
    status.innerHTML = `${hop}${connSteps(game)}<div class="${plain ? 'sr-only' : 'status-main small'}">${waiting}</div>`;
    board.replaceChildren(...[verBand()].filter(Boolean)); // 知らない遊びの部屋で、ここから進めないとき（adoptState）
    board.className = 'board';
    waitReply();
    connRetry(game);
    return;
  }
  S.connWaitAt = null;
  if (S.lobbyView && S.mode === 'online' && !S.isHost) {
    // 待合室を見ている間に届いた手は「見た」ことにする（戻ったときに、見ていなかった手の演出・音が動いていた。
    // 2026-11-26 の Codex の点検のあと本人が推奨を承認。戻ったら最後の形で出す）
    if (S.shownKey === S.gameId + ':' + S.round) S.shownLen = S.moves.length;
    if (S.noteWait === resultKey()) noteAchievements(game, game.result(st), st); // 決着を見てすぐ待合室へ来た
    S.openAt = null;
    renderAwayLobby(game, st);
    return;
  }
  if (ffwdNow(game)) return; // 途中から来た人に、ここまでを早送りで見せている（2026-11-16）

  const res = game.result(st);
  const resNow = res ? JSON.stringify([res, S.moves.at(-1)]) : null;
  if (!res || (S.endFx && S.endFx.key !== timerKey())) dropEnd();
  if (res && S.endRes && S.endRes !== resNow) sceneMemo.key = trailMemo.key = null; // 手の数が同じまま、決着が替わった
  S.endRes = resNow;
  S.myTurnNow = myTurnNow(game, st, res);
  if (!game.multi) tickClock(game, st, res);
  trackTime(res);
  greetStart(res, game);
  if (res) countResult(res, st, game);
  if (res) countLocal(game, res);
  if (res) countFinished(`${S.code ?? 'local'}:${resultKey()}`);
  noteAchievements(game, res, st);
  resultUp = !!res;
  if (!res) document.querySelector('.get-pop')?.remove(); // 出ている間に次の対局が始まった
  status.innerHTML = statusHtml(game, st, res);
  if (res) noteLength(game); // 「⏱ 1局 約◯分」のために対局の長さを覚える（2026-12-10）
  const band = turnBand(game, st, res);
  if (band) { status.prepend(band); profileTargets(band); }
  if (res && !game.multi && renderReview(game, st)) return; // ふりかえりで途中の局面を見ている
  if (!game.multi && !(res && S.review?.key === reviewKey())) { const jb = judgeBar(game, st); if (jb) status.append(jb); } // 形勢の帯（2026-11-12）
  if (res && !game.multi && S.review?.key === reviewKey()) { const ch = judgeChart(game, S.moves.length); if (ch) status.append(ch); } // ふりかえりを最後まで見たとき
  if (res) appendScenes(game, st, res, status); // 結果に名場面（2026-11-12）
  if (res) appendTrail(game, status); // 点の移り変わりの線（2026-11-17）

  // 新しく打たれた手だけ動きを付ける（接続表示の更新などで描き直したときは動かさない）
  const key = S.gameId + ':' + S.round;
  const prevLen = S.shownKey === key ? S.shownLen : null;
  const fresh = prevLen !== null && S.moves.length > prevLen;
  if (S.shownKey !== key && !S.moves.length && game.startSound) play(game.startSound);
  if (S.shownKey !== key && !S.moves.length && !lessMotion()) flyDealNow = true; // 対局の始めに札を配る（2026-11-06。flyPlay）
  S.shownKey = key;
  S.shownLen = S.moves.length;
  // 参りましたの手（util.js の withGiveUp）は盤が動かないので、ゲームには新しい手として渡さない（渡すと、局面に残っている直前の手の動き（返る石・ぶつかる駒・潮の「+1」など）が
  // もう一度流れた。2026-12-01 の Codex の点検のあと本人が推奨を承認）。参りましたで決着した瞬間の動きを出したいゲームは gaveNow を見る（灯りの陣取りの数え上げ・隠し灯りが開く）
  const gaveNow = fresh && S.moves.at(-1)?.give === true;
  const opts = { canMove: canMove(game, st, res), onMove: onBoardMove, fresh: fresh && !gaveNow, gaveNow, ...watchView(game), view: boardView(game), names: boardNames() };
  if (!game.multi) Object.assign(opts, { peek: opts.canMove ? sendPeek : null, peekIn: peekInNow() }); // 相手の迷いが見える（2026-11-11）
  opts.behind = !opts.canMove && canMove(game, st, res, true); // 自分の番だが、ホストの一覧が届くまで打てないだけ（fallBehind）。選びかけ・挑戦の途中を捨てない
  if (!game.multi) opts.rules = rulesOf(S.gameId, S.rules); // あぶない所の知らせ（2026-11-12）など、描くときに詳細設定を見るゲームのため
  opts.gk = reviewKey(); // 対局を見分ける鍵（選びかけの駒・札を次の対局へ残さないため。はさみ将棋・将棋・マンカラ・せりあい・指スマ など）
  if (!game.multi) opts.feet = feetNow(game); // 盤の上の足あと（2026-11-17）
  const slow = fresh && res && slowWanted(game, prevLen, res); // 決め手のスロー（2026-11-10）: 線を引くのを盤を描く前に遅らせておく
  if (slow) lineHold.until = Date.now() + SLOW_LINE - 160; // winLine はこの時刻からいつもの 160ms 待って引く
  if (game.multi) {
    Object.assign(opts, {
      names: S.order.map(nameOf),
      cpu: S.order.map(cpuControlled),
      sub: S.order.map((id) => !isCpu(id) && cpuPlays(id)), // 部屋を出た人・合図が途切れた人（ホストの端末だけが知る）の席を CPU が代わりに打っている
      away: S.order.map((id) => !isCpu(id) && S.members.includes(id) && noReply(id)),
      hidden: S.order.map((id) => !!S.hidden?.includes(id)), // 「この人を隠す」を押した人の席（その人の言葉と絵を出さない）
      // 見た目だけの中身（ほかの人の位置など）を送りっぱなしにする。届いた側ではゲームの onStream が受け取る
      // important（2026-11-20）: 届くまで送り直す（qos 1。net.js の見張りにも捨てられない）。雪合戦の雪玉が乗った知らせ。続けて送る間隔の中でだけ使う（CLAUDE.md の中継サーバーの項）
      stream: (d, important) => { if (S?.mode === 'online') send({ type: 'stream', gameId: S.gameId, round: S.round, d }, important ? 1 : 0); },
    });
  }
  // 決着のあとの描き直しでは、盤に渡す中身が変わっていなければ盤を作り直さない（2026-12-09 本人の選択「全部のゲームで直す」。room.md の「壊しやすい所」）:
  //   ゲストが決着の手を打つと、部屋を作った人が成績を数えて送る知らせ（countResult の sendState）が 0.3〜0.7秒あとに届き、その描き直しで
  //   盤の決着の動き（灯りの陣取りの数え上げ・決め手の石が落ちる動き など）が途中で最後の形へ飛んでいた。状態の欄・下の段は今までどおり書き直す。
  //   見比べるのは boardSig（手の数・待ったの回数・盤に渡す中身・色の組・画面の大きさ）と、盤の中身が前に描いたときのままか（ふりかえり・早送り・
  //   ゲームの中の描き直しで替わっていないか。盤の最初の子で見る）
  const sig = res && !game.live ? boardSig(key, opts) + resNow : null;
  const keep = sig !== null && !fresh && !gaveNow && boardKeep?.sig === sig && !!board.firstElementChild && boardKeep.node === board.firstElementChild;
  // 「この人を隠す」のあとの1回は、盤を空にして作り直させる（同じ場面なら盤を作り直さないゲームで、前の名前が残っていた）。
  // 自分が答えている間（裏から戻って打てない間も）は、打ちかけが消えるので空にしない。toggleHidden の中で空にすると、render が長さを測る前にページが縮む
  const wipe = boardStale && game.multi && !opts.canMove && !opts.behind;
  boardStale = false;
  if (wipe) board.replaceChildren();
  if (!keep || wipe) game.render(board, st, opts);
  boardKeep = sig === null ? null : { sig, node: board.firstElementChild };
  appendPeek(game, st, board, opts);
  if (game.multi) delete board.dataset.seats; else board.dataset.seats = boardSeats(S.gameId, S.rules); // 色に形を添える（2026-11-11。3〜4人の盤だけ）
  if (!keep) drawGhosts(game, st, board); // 2回押して置く・相手の迷い（2026-11-11）
  // 2回押して置くの一言は、対局している間いつも同じ高さの行を置く（2026-12-09 本人の決定。前は1回目のあとだけ行が増えて盤が 24px 下へずれ、
  // 小さいマスの盤では同じ所の下が1つ上のマスに変わって、同じ所を2回押しても置かれなかった）。自分の番は「2回押して置きます」、1回目のあとは「同じ所をもう一度押すと置きます」（.on）。
  // ほかの人の番は同じ字の見えない行（.idle）を置く（番が来たときにも盤が動かないように。Claude の判断）
  const me2 = myPlayer();
  if (twoTapOn(game) && !res && (opts.canMove || (Number.isInteger(me2) && me2 >= 0))) {
    const on = !!(opts.canMove && tapGhost && tapGhost.k === ghostKey());
    status.insertAdjacentHTML('beforeend', `<div class="status-sub tap-hint${on ? ' on' : ''}${opts.canMove ? '' : ' idle'}"${opts.canMove ? '' : ' aria-hidden="true"'}>👆 ${on ? '同じ所をもう一度押すと置きます' : '2回押して置きます'}</div>`);
  }
  lineHold.until = 0;
  const hold = slow ? slowFinish(board) : 0;
  // 決着の演出を盤が見せている間（灯りの陣取りの数え上げ。2026-11-27 の UI・UX の14回目）: ゲームが盤の中の要素に data-end-hold（ms）を付けたら、勝ち負けの音・判子をその分待たせる
  const endHold = fresh && res && !hold && !lessMotion() ? Number(board.querySelector('[data-end-hold]')?.dataset.endHold) || 0 : 0;
  const callMs = fresh && res ? game.endCallMs?.(st) ?? 0 : 0; // 判子の前の一声（将棋の王手将棋の「王手！」）。結果の文もその分待たせる
  const wait = (hold || endHold) + callMs; // 判子まで
  if (fresh && res) tellHold(wait);
  if (res && !wasUp) { const busy = readingWas; setTimeout(() => { if (resultUp) fitBack(false, busy); }, wait); } // ゲームが送ったページを、判子と一緒に見出しの所へ戻す（party.js）
  if (wait) { sceneMemo.hold = wait; status.querySelector('.scenes:not(.still)')?.style.setProperty('--hold', wait + 'ms'); } // 名場面は判子のあと（決め手のスローでは判子が遅れるので、その分待つ。2026-11-12 の Codex の点検）
  if (fresh || !res) endCallMs = callMs; // 決着のあとの描き直し（部屋を作った人の知らせなど）では消さない（スローを飛ばしたときに使う）
  holdEndText(status, res, (hold || endHold) + callMs);
  if (endHold || callMs) { crownLater(wait); trailLater(wait); } // 帯と点の線も、見えるようになってから動かす（決め手のスローの王冠は slowFinish が遅らせる）
  rollNums(status); // 点の数字が回る（2026-11-10）
  rollNums(board);
  // 初心者マークの一言も、光っている所が無い間（ほかの人の番・回の合間）は見えない行で場所だけ取る（2027-01-02。番が来た瞬間に行が増えて、盤が 24px 下がっていた）
  if (beginner && BEG_GAMES.has(S.gameId) && !res && (opts.canMove || (Number.isInteger(me2) && me2 >= 0))) {
    const on = opts.canMove && [...board.querySelectorAll('.playable, .usable, button')].some((e) => getComputedStyle(e).getPropertyValue('--beg').trim() === '1');
    status.insertAdjacentHTML('beforeend', `<div class="status-sub beg-hint${on ? '' : ' idle'}"${on ? '' : ' aria-hidden="true"'}>🔰 光っている所が、いま選べる所です</div>`);
  }
  if (fresh) moveSound(game, st, res, prevLen, opts.canMove, hold);
  // 新しい手としては届かなかった決着（手の数が同じまま、一覧がホストに合わせ直された）と、出したあとで替わった決着
  if (res && (S.endFx ? S.endFx.out && !endTold(game, res) : S.openAt === timerKey())) tellEnd(game);
  S.openAt = res ? null : timerKey(); // まだ決着していない盤を、この画面で描いた
  if (!opts.canMove && S.couldMove !== false) S.waitFrom = Date.now();
  S.couldMove = opts.canMove;

  // 遊びの操作（盤の下にそのまま出す）
  if (res) {
    const vb = verBand(); // 「もう一回」を続ける人も気づけるように、盤のすぐ下
    if (vb) controls.append(vb);
    if (!game.multi) appendReview(game);
    if (S.mode === 'online' && againNeed().length) appendAgain();
    else controls.append(makeButton('もう一回', () => afterAd(rematch)));
  } else if (S.mode === 'local' && S.moves.length) {
    controls.append(
      makeButton('1手戻す', () => { S.moves.pop(); render(); }, 'secondary'),
      makeButton('最初から', () => { const mark = roomMark(); askYesNo({ title: '最初からやり直しますか？', yes: '最初から', no: '続ける' }).then((ok) => { if (ok && sameRoom(mark)) rematch(); }); }, 'secondary'),
    );
  } else if (S.mode === 'online' && !game.multi) {
    appendUndo(game);
    appendGiveUp(game, opts.canMove); // 参りました（2026-11-12）
  }
  appendSit(game, res);
  appendReplayLast(game, res);
  appendWatchSelect(game);
  // それ以外は「⚙ 部屋のメニュー」に畳む（2026-11-16 本人の依頼。下の「対局の画面のメニュー」の節）
  openMenu();
  appendReactions();
  menuCtl().append(makeButton('👓 見やすさ', openView, 'ghost small')); // 見やすさ（2026-11-11）
  appendFlip(game);
  if (res || (S.gameId === 'oekaki' && st.phase === 'show')) appendShare(); // お絵描き当ては答えの場面（描き終わった絵が出ている）でも出す
  if (res && (restable() || (S.mode === 'online' && S.bench?.includes(S.myId)))) menuCtl().append(restButton());
  if (S.mode === 'online' && !S.isHost) menuCtl().append(makeButton('🏠 待合室へ', () => goAwayLobby(game, st, res), 'ghost small'));
  if (S.mode === 'online' && S.isHost) menuCtl().append(res ? makeButton('🏠 みんなで待合室へ', () => afterAd(() => newRound(S.gameId, { lobby: true })), 'secondary') : lobbyAllButton());
  if (S.mode === 'online' && S.isHost) menuCtl().append(gameSelect());
  appendMemberPanel();
  closeMenu();
  showSendMark(); // 手が届いたかの印（2026-11-11）
  scheduleCpu(game, st, res);
  scheduleReferee(game, st, res);
  if (!game.multi) watchTurnLimit(game, st, res);
  if (res) checkAgain();
}

/* ---------- 順番の帯（2026-10-26 本人の依頼。本人が絵で示した形）: 番のあるゲームで、対局の画面の上に席を順に並べ、いまの番の人を目立たせる ---------- */
// Claude の判断: 全員が同時に動くゲーム（realtime）では出さない。席の印はゲームの players（○・× など）。
// 色の名前（黒・白・赤…）は色の丸にする。カードゲームは印が無いので席の番号。CPU は名前に 🤖 が付く（nameOf）。逆回り（いろあわせの dir）なら矢印も逆。
const COLOR_DOT = { 黒: '⚫', 白: '⚪', 赤: '🔴', 黄: '🟡', 緑: '🟢', 紫: '🟣', 青: '🔵' };
// 2026-11-10 から、決着のあとも勝った人がいれば帯を出し、勝った人の札に王冠を落とす（下の「前の対局の勝者に王冠」。いまの番の印と「…」は出さない）
function turnBand(game, st, res) {
  if (game.realtime || !game.turn) return null;
  // 番の無い場面（turn が null。回の合間・カード交換・光がたどる間 など）でも、だれも光らない形で残す（2027-01-02。消すと下の盤が跳び、隣の札やマスを押してしまうため）
  const t = res ? -1 : game.turn(st) ?? -1;
  const n = S.mode === 'online' ? S.order?.length ?? 0 : game.multi ? 0 : boardSeats(S.gameId, S.rules);
  if (n < 2 || t >= n) return null;
  const crowned = res ? new Set(winnersOf(res).filter((p) => p < n)) : null;
  if (crowned && !crowned.size) return null; // 引き分けは今までどおり出さない
  const me = myPlayer();
  const said = res ? null : saidBySeat(game, n);
  // あと一歩の人に印（2026-11-13 本人の選択。room.md「UI・UX の6回目」）: ゲームの reach(局面) → 席ごとの短い言葉（「あと1枚」）| null。
  // いまは大富豪・ダウト・七並べ（Claude の判断。いろあわせは「最後の1枚の宣言」の駆け引きを壊すので付けない）。印が付いたばかりの札は印を落として揺らす（動きを減らす設定の端末では揺らさない）
  const reach = res ? null : game.reach?.(st) ?? null;
  // 考えた時間（盤のゲーム。2026-11-22 から状態の欄の行の代わりに、四角の下に出す。上の turnTimeText）
  const times = !game.multi && S.clock?.key === S.gameId + ':' + S.round ? thinkTimes(n) : null;
  const band = document.createElement('div');
  band.className = 'turn-band' + (said ? ' has-said' : '') + (!game.multi && n >= 3 ? ' seats34' : '') + (times ? ' has-time' : ''); // seats34: 色に形を添える（2026-11-11）
  const back = st?.dir === -1;
  const seats = [...Array(n).keys()];
  if (back) seats.reverse();
  seats.forEach((i, k) => {
    if (k) {
      const arrow = document.createElement('span');
      arrow.className = 'turn-arrow';
      arrow.textContent = '＞';
      band.append(arrow);
    }
    const card = document.createElement('div');
    card.className = 'turn-card' + (i === t ? ' now' : '') + (i === me ? ' mine' : '');
    // 続けて遊ぶ間は、その人の色と形を変えない（2026-11-13）。カードゲームは席の番号を出すが、ゲームが bandMark(局面, 席) → 1文字の印 を持てばそれにする
    // （王様ゲーム。席の番号が王様の付ける「何番」と紛らわしいため、王様に 👑・ほかの人に 🙂。2026-12-04 Claude の判断）
    const label = !game.multi ? game.players?.[col(i)] : game.bandMark?.(st, i) ?? null;
    const mark = document.createElement('span');
    mark.className = 'turn-mark';
    // 印は色の丸か短い記号（○・× など）。「先手」のような言葉は席の番号にし、同じ画面の対局では名前の所に言葉を出す
    const sym = label ? COLOR_DOT[label] ?? ([...label].length <= 1 ? label : null) : null;
    mark.textContent = sym ?? String(i + 1);
    if (sym && COLOR_DOT[label]) mark.dataset.p = col(i); // 色に形を添える（2026-11-11）: 色の丸に ● ▲ ■ ◆ を添える（style.css の .shapes）
    else if (sym) mark.classList.add('pl', 'p' + col(i)); // ○・× などの印は、状態の行と同じ席の色で出す（2026-11-17 見た目の点検。帯だけ黒と灰色だった）
    const who = document.createElement('span');
    who.className = 'turn-name';
    who.textContent = S.mode === 'online' ? (i === me ? 'あなた' : nameOf(S.order[i])) : label && label !== sym ? label : `${i + 1}番`;
    card.append(mark, who);
    // 考え中の「…」（2026-11-06 の UI・演出・アニメーションの案）: オンラインで、いまの番が自分のほかの人（CPU も）なら、その札の下で「…」を動かす。
    // 札の大きさを変えないよう、札の下の縁に重ねる（.turn-dots は position: absolute）。動きを減らす設定の端末では出さない
    if (i === t && i !== me && S.mode === 'online' && !lessMotion()) {
      const dots = document.createElement('span');
      dots.className = 'turn-dots';
      dots.setAttribute('aria-hidden', 'true'); // 状態の欄に「○○のターン…」と出ている
      dots.innerHTML = '<i></i><i></i><i></i>';
      card.append(dots);
    }
    if (said?.[i]) {
      const b = document.createElement('span');
      b.className = 'turn-said';
      b.textContent = said[i];
      b.style.setProperty('--w', wideLen(said[i]).toFixed(1));
      card.append(b);
    }
    if (times) {
      const tm = document.createElement('span');
      tm.className = 'turn-time';
      if (!res) tm.dataset.seat = String(i); // 決着のあとは数え直さない
      tm.innerHTML = turnTimeText(i, times);
      card.append(tm);
    }
    if (typeof reach?.[i] === 'string') addReach(card, i, reach[i]);
    if (S.mode === 'online') addFlame(card, S.order[i]);
    if (S.mode === 'online' && S.order[i] && !isCpu(S.order[i])) card.dataset.m = S.order[i]; // 名前を押すと小さな札（2026-11-17）
    if (crowned?.has(i)) addCrown(card);
    if (S.mode === 'online' && offscreen(S.order[i])) { // よそ見中の印（2026-11-17。上の「よそ見中の印」の節）
      const z = document.createElement('span');
      z.className = 'turn-off';
      z.textContent = '💤';
      card.classList.add('off');
      card.title = 'ほかの画面を見ています';
      card.append(z);
    }
    band.append(card);
  });
  if (S.mode === 'online') flameSeen = { key: S.streak?.key ?? null, n: { ...(S.streak?.wins ?? {}) } };
  return band;
}

const reachSeen = { key: '', on: new Set() }; // 前に描いたとき印が付いていた席（付いたばかりの札だけ揺らすため）
function addReach(card, i, text) {
  const key = `${S.gameId}:${S.round}:${S.seed}`;
  if (reachSeen.key !== key) Object.assign(reachSeen, { key, on: new Set() });
  const b = document.createElement('span');
  b.className = 'turn-reach' + (reachSeen.on.has(i) || lessMotion() ? '' : ' new');
  b.textContent = text;
  card.classList.add('reach');
  card.append(b);
  reachSeen.on.add(i);
}

// あなたの番までに起きたこと（2026-11-11 本人の選択。room.md「UI・UX の4回目」）: 自分が最後に打った手より後に、ほかの人がした手を、
// その人の順番の帯の札の下に短い吹き出しで残す（1人1つ。同じ人が何回か打ったら最後の手）。言葉はゲームの said(前の局面, 次の局面, 手)。
// Claude の判断: オンラインのカードゲームで、自分の席があるとき（観戦の人は、見ている人の席から数える）。まだ1回も打っていなければ対局の始めから。
// 進行役の手（p = -1）と自分の手には出さない。長い言葉は CSS で切る。
function saidBySeat(game, n) {
  if (!game.said || S.mode !== 'online' || !game.multi) return null;
  const me = watchSeat(game);
  if (!Number.isInteger(me) || me < 0) return null;
  let from = -1;
  for (let i = S.moves.length - 1; i >= 0; i--) if (S.moves[i]?.p === me && !game.minor?.(S.moves[i])) { from = i; break; } // 手札の並べ替え（minor）は打ったに数えない
  let out = {};
  replay(S, (a, b, m, i) => {
    if (i <= from || !Number.isInteger(m?.p) || m.p < 0 || m.p >= n || m.p === me) return;
    const t = game.said(a, b, m);
    if (t === false) out = {}; // 配り直した（前の回の言葉を、次の回のカード交換などに残さない）
    else if (t) out[m.p] = t;
  });
  return out; // まだ何も無くても、吹き出しの分の高さを取っておく（2027-01-02。自分が打つたびに札が縮んで、盤が上下に動いていた）
}

// 連勝の炎（2026-11-09 本人の選択。room.md「演出・アニメーションの2回目」）: 2連勝以上の人の順番の帯の札に 🔥 と連勝の数を出し、増えるほど炎を大きくする。
// 連勝は決着のとき（順番の帯が消えているとき）に変わるので、前に帯を描いたときの数（flameSeen）と比べて、次に帯を出したときに
// 増えていれば炎をふくらませ、止まっていれば（2以上 → 2未満）煙を1回出す。顔ぶれやゲームが変わった（連勝の鍵が変わった）ときは比べない（Claude の判断）。
// 順番の帯の無いゲーム（全員が同時に動く早押しなど）には出ない（状態の欄の「🔥 ○○ 3連勝中」は今までどおり）
let flameSeen = { key: null, n: {} };
// ふくらむ炎と煙の始まる時刻。結果の文・判子を待たせる間は帯ごと隠れているので、王冠と一緒に判子のころまで遅らせ（crownLater）、途中の描き直しでも続きから出す（2026-12-25）
let flameFx = { key: null, t: 0, grow: new Set(), smoke: new Set() };
const FLARE_MS = 450, SMOKE_MS = 800; // style.css の tf-flare・tf-smoke の長さ
// 前の対局の勝者に王冠（2026-11-10 本人の選択。room.md「演出・アニメーションの3回目」）: 決着したら、勝った人の順番の帯の札の角に 👑 を落とし、
// 次の対局が始まるまで（結果の画面の間）残す。連勝の炎と両方出す（本人が推奨を承認）。落ちる動きは決着ごとに1回で、描き直しても続きから（落ち始めた時刻を覚える）。
// Claude の判断: 決め手のスロー（slowFinish）の間は落とさず、判子と同じころに落とす
let crownAt = { key: null, t: 0 };
function addCrown(card) {
  const key = `${timerKey()}:${S.moves.length}`;
  if (crownAt.key !== key) crownAt = { key, t: Date.now() + endLeft() };
  const c = document.createElement('span');
  c.className = 'turn-crown';
  c.setAttribute('aria-hidden', 'true'); // 勝った人は状態の欄に出ている
  c.textContent = '👑';
  c.style.animationDelay = `${crownAt.t - Date.now()}ms`;
  card.classList.add('won');
  card.append(c);
}
function addFlame(card, id) {
  const st = S.streak;
  if (!st || st.key !== streakKey() || !id) return;
  const n = st.wins?.[id];
  const was = flameSeen.key === st.key ? flameSeen.n[id] ?? 0 : n;
  const key = `${timerKey()}:${S.moves.length}`;
  const on = Number.isInteger(n) && n >= 2;
  if (on ? n > was : was >= 2) {
    if (flameFx.key !== key) flameFx = { key, t: Date.now() + endLeft(), grow: new Set(), smoke: new Set() }; // ゲストには連勝の数が、判子を待つ間に遅れて届く
    flameFx[on ? 'grow' : 'smoke'].add(id);
  }
  const ago = flameFx.key === key ? Date.now() - flameFx.t : Infinity;
  if (on) {
    const f = document.createElement('span');
    const grow = ago < FLARE_MS && flameFx.grow.has(id);
    f.className = 'turn-flame' + (grow ? ' grow' : '');
    if (grow) f.style.setProperty('--fd', `${-ago}ms`);
    f.setAttribute('aria-hidden', 'true'); // 状態の欄に「🔥 ○○ 3連勝中」と出ている
    f.style.setProperty('--fs', Math.min(2, 1 + (n - 2) * 0.2) + 'rem');
    f.innerHTML = `<span class="tf-f">🔥</span><span class="tf-n">${n}</span>`;
    card.append(f);
  } else if (ago < SMOKE_MS && flameFx.smoke.has(id)) {
    const s = document.createElement('span');
    s.className = 'turn-smoke';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = '💨';
    s.style.animationDelay = `${-ago}ms`;
    card.append(s);
  }
}

/* ---------- 名前を押すと小さな札（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 順番の帯と待合室で名前を押すと、その人のことが小さく出る ---------- */
// 中身は、名前（マーク・🔰 込み）・この部屋での勝ち数（○戦）・連勝・この部屋で勝った遊び（多い順に2つ）。どれも部屋の中で今まで持っていた数から作る（新しく送るものは無い）。
// Claude の判断: 押せるのは人の札だけ（CPU と空席は出さない）。順番の帯の札（data-m）と待合室の人の一覧（.lobby-list・.lobby-faces の data-m）を、document で1か所で受ける。
// 札は body に置く（描き直しで消えないように）。札の外を押す・Esc・もう一度押す・画面が切り替わると閉じる。勝った遊びは履歴の勝った人の id（i）で数える（i の無い古い履歴だけ表示名で）
let profileFor = null;
function closeProfile() { document.querySelector('.profile-pop')?.remove(); profileFor = null; }
function profileLines(id) {
  const out = [];
  const t = S.tally;
  if (t?.games) {
    const w = Number.isInteger(t.wins?.[id]) ? t.wins[id] : 0;
    const n = Number.isInteger(t.played?.[id]) ? t.played[id] : null;
    out.push(`この部屋: ${w}勝${n !== null && n >= w ? `（${n}戦）` : ''}`);
  }
  const sw = S.streak?.wins?.[id];
  if (Number.isInteger(sw) && sw >= 2) out.push(`🔥 ${sw}連勝中`);
  const me = realName(id);
  const count = {};
  for (const h of S.history ?? []) if (GAMES[h?.g] && (Array.isArray(h.i) ? h.i.includes(id) : Array.isArray(h.w) && h.w.includes(me))) count[h.g] = (count[h.g] ?? 0) + 1; // i の無い古い履歴だけ名前で数える
  const top = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([g]) => GAMES[g].name);
  if (top.length) out.push(`勝った遊び: ${top.join('・')}`);
  if (!out.length) out.push('この部屋ではまだ勝負していません');
  return out;
}
// 名前の札に「あなたとの対戦成績」（2026-12-03 本人の選択。room.md「UI・UX の21回目」）: この部屋の対局の履歴（S.history。新しい HISTORY_MAX 回）のうち、
// 自分とその人がどちらも対局した回（p。2026-12-03 からの履歴にだけある）で、2人のうち片方だけが勝った回を数える。
// Claude の判断: 2人とも勝った（同点の1位・同じ組）・どちらも勝たなかった（ほかの人の勝ち・引き分け）回は数えない。1回も無ければ行を出さない
function versusMe(id) {
  let w = 0, l = 0;
  for (const h of S.history ?? []) {
    if (!Array.isArray(h?.p) || !h.p.includes(id) || !h.p.includes(S.myId)) continue;
    const mine = !!h.i?.includes(S.myId), theirs = !!h.i?.includes(id);
    if (mine && !theirs) w++;
    else if (theirs && !mine) l++;
  }
  return w + l ? { w, l } : null;
}
function openProfile(anchor, id) {
  if (profileFor === id) { closeProfile(); return; }
  closeProfile();
  const box = document.createElement('div');
  box.className = 'profile-pop';
  box.setAttribute('role', 'dialog');
  const head = document.createElement('b');
  // 部屋を作った人の印は 🔑（2026-12-10 本人の選択。room.md「UI・UX の32回目」の10。前は 👑 で、名前の札の「前の対局の勝者」の 👑 と同じ印だった）
  head.textContent = (id === S.myId ? 'あなた（' + nameOf(id) + '）' : nameOf(id)) + (id === S.members[0] ? ' 🔑' : '');
  box.append(head);
  // 隠した人は見出しがみんな「🙈 隠した人」になるので、元の名前を小さく添える（何人か隠したとき、だれの札か分かるように。前の「部屋の人」の一覧と同じ。2026-12-08 の Codex の点検）
  if (id !== S.myId && S.hidden?.includes(id)) {
    const real = document.createElement('small');
    real.className = 'pf-real';
    real.textContent = `${S.names?.[id] ? mask(S.names[id]) : 'ゲスト'}（隠しています）`;
    box.append(real);
  }
  for (const line of profileLines(id)) {
    const p = document.createElement('span');
    p.textContent = line;
    box.append(p);
  }
  const vs = id === S.myId ? null : versusMe(id);
  if (vs) {
    // 帯は勝ち（緑）と負け（赤）の割合。開いた直後に左から伸びる（style.css の .pf-vs）
    const row = document.createElement('div');
    row.className = 'pf-vs';
    row.innerHTML = `<span class="pf-vs-row"><span>あなたと</span><span><b class="pf-w">${vs.w}勝</b>・<b class="pf-l">${vs.l}敗</b></span></span><span class="pf-vs-bar" aria-hidden="true"><i class="pf-w" style="--w:${(vs.w / (vs.w + vs.l)) * 100}%"></i><i class="pf-l" style="--w:${(vs.l / (vs.w + vs.l)) * 100}%"></i></span>`;
    box.append(row);
  }
  // 隠す・通報・退出（2026-12-08。appendMemberPanel の上）: 自分の札には出さない。押したら札を閉じてから動かす
  if (id !== S.myId) {
    const acts = document.createElement('div');
    acts.className = 'pf-acts';
    const add = (icon, label, fn) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `<i aria-hidden="true">${icon}</i>`;
      b.append(label);
      b.onclick = () => { closeProfile(); fn(); };
      acts.append(b);
    };
    add('🙈', S.hidden?.includes(id) ? '隠すのをやめる' : '隠す', () => toggleHidden(id));
    add('🚩', '通報', () => openAbout(id));
    if (S.isHost && inLobby() && GAMES[gameNow()]?.multi) { // 観戦に回す・戻す（2026-12-22。restButton の上のコメント）
      const out = !!S.bench?.includes(id);
      add(out ? '🙋' : '👀', out ? '対局へ' : '観戦へ', () => { setRest(id, !out); render(); });
    }
    if (S.isHost) add('🚪', '退出', () => kick(id));
    box.append(acts);
  } else if (inLobby()) {
    // 「✏️ 名前を変える」「🏆 自分の成績」を自分の名前の札の中へ（2026-12-10 本人の選択。room.md「UI・UX の32回目」の9）: 待合室のその2つのボタンの段をやめ、自分の札に出す。
    // Claude の判断: 待合室（対局の始まる前）だけ。対局の途中に見に来た待合室（renderAwayLobby）は名前の札が無いので、今までの段のまま
    const acts = document.createElement('div');
    acts.className = 'pf-acts';
    const resting = !!S.bench?.includes(S.myId);
    const mine = [['✏️', '名前', renameMe, '名前を変える'], ['🏆', '成績', openRanking, '自分の成績']]; // 3つ並ぶと折れるので、字は短く（2026-12-22）
    if (restable() || resting) mine.push(resting ? ['🙋', '次は遊ぶ', () => restSelf(false), '次の対局から遊ぶ側に戻ります'] : ['👀', '次は見る', () => restSelf(true), '次の対局から観戦します（いまの対局はそのまま）']);
    for (const [icon, label, fn, say] of mine) {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `<i aria-hidden="true">${icon}</i>`;
      b.append(label);
      b.setAttribute('aria-label', say);
      b.onclick = () => { closeProfile(); fn(); };
      acts.append(b);
    }
    box.append(acts);
  }
  document.body.append(box);
  // 押した札のすぐ下（はみ出すなら上）に出す。描き直しが終わったあと（押したとき）に測るので、描き直しの途中で測らない決まりには当たらない
  const r = anchor.getBoundingClientRect();
  const w = box.offsetWidth, h = box.offsetHeight;
  const left = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
  const top = r.bottom + 8 + h < viewBottom() ? r.bottom + 8 : Math.max(8, r.top - 8 - h);
  Object.assign(box.style, { left: `${left}px`, top: `${top}px` });
  profileFor = id;
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.(PROFILE_SEL);
  if (a && S?.mode === 'online' && !isCpu(a.dataset.m) && S.members?.includes(a.dataset.m)) { openProfile(a, a.dataset.m); return; }
  if (!e.target.closest?.('.profile-pop')) closeProfile();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeProfile(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.(PROFILE_SEL)) { e.preventDefault(); e.target.click(); }
});
// 押せる札にしるし（指の形・キーボードで選べる）を付ける。turnBand と待合室を描いたあとに呼ぶ
function profileTargets(root) {
  for (const e of root.querySelectorAll(PROFILE_SEL)) {
    if (isCpu(e.dataset.m)) continue;
    e.classList.add('can-profile');
    e.tabIndex = 0;
    e.setAttribute('role', 'button');
  }
}

/* ---------- 観戦の人が、だれの手元を見るか選ぶ（2026-10-26 本人の依頼） ---------- */
// 手札や自分だけの盤があるゲーム（WATCH_GAMES と、隠す情報のある盤のゲーム（noLocal。海戦ゲーム））で、観戦の人だけに出す。
// 人を選んでも見え方が変わらないゲームには出さない（2026-12-25 本人の決定）。一覧に入れるかは、描いて比べる tools/probes/watch-seat.mjs が見る。
// 選んだ人の席の番号をゲームの me に渡す（canMove は myPlayer で見るので、見るだけで打てない）。選びは人の id で覚え、この端末だけ（送らない・保存しない）。
const WATCH_GAMES = new Set(['acchi', 'babanuki', 'bingo', 'colors', 'daifugo', 'doubt', 'flags', 'hitai', 'hitblow', 'ishin', 'jinro', 'kaidan', 'keiba', 'mahjong', 'nanpure', 'oekaki', 'poker', 'sensou', 'seri', 'sevens', 'slide', 'speed', 'strike', 'tamebeam', 'umigame', 'wordwolf', 'yacht', 'yaminabe', 'yubisuma']);
const watchable = (game) => S.mode === 'online' && (WATCH_GAMES.has(game.id) || game.noLocal) && !game.live;
// 観戦の人は全員の手札を開いて見られる（2026-11-19 の UI・UX の10回目。room.md）: 「みんなの手札を開く」を選ぶと S.watchId を PEEK_ALL にし、
// ゲームにはみんなの画面（me は観戦）を描かせたうえで、ゲームの peekHands が作る全員の手札の欄を盤の下に足す。持っているゲームにだけ選びを出す（Claude の判断:
// 手札が伏せてあるトランプ6つ。ブラックジャック・ひたいカード・スピードは観戦の画面でもともと見える分で足りるので付けない）
const PEEK_ALL = '*all';
// 欄は盤の中でなく盤のすぐ後ろに置く（ゲームが自分で盤を描き直しても消えないように。ババ抜きのつまんだ札の知らせ など）
function appendPeek(game, st, board, opts) {
  board.parentElement?.querySelectorAll(':scope > .peek-hands').forEach((x) => x.remove());
  if (S.watchId !== PEEK_ALL || myPlayer() !== SPECTATOR || !watchable(game) || !game.peekHands) return;
  const box = game.peekHands(st, opts);
  if (box) board.after(box);
}
function watchSeat(game) {
  const me = myPlayer();
  if (me !== SPECTATOR || !watchable(game) || !S.watchId) return me;
  const i = S.order?.indexOf(S.watchId) ?? -1;
  return i >= 0 ? i : me;
}
// ゲームに渡す me と watching（観戦の人がほかの人の画面を見ている。me はその人の番号）。盤を描く所は全部これで渡す
function watchView(game) {
  const me = watchSeat(game);
  return { me, watching: myPlayer() === SPECTATOR && me !== SPECTATOR };
}
function appendWatchSelect(game) {
  if (!watchable(game) || myPlayer() !== SPECTATOR || !S.order) return;
  const label = document.createElement('label');
  label.className = 'game-select';
  label.textContent = '👀 見る画面 ';
  const sel = document.createElement('select');
  sel.append(new Option('みんなの画面（手札は見えない）', ''));
  if (game.peekHands) sel.append(new Option('みんなの手札を開く', PEEK_ALL)); // 観戦の人は全員の手札を開いて見られる（2026-11-19）
  S.order.forEach((id) => { if (!isCpu(id) || game.multi) sel.append(new Option(`${nameOf(id)} の画面`, id)); });
  sel.value = S.order.includes(S.watchId) || (S.watchId === PEEK_ALL && game.peekHands) ? S.watchId : '';
  sel.onblur = () => render();
  sel.onchange = () => { S.watchId = sel.value || null; sel.onblur = null; sel.blur(); render(); };
  label.append(sel);
  ctl().append(label);
}

/* ---------- 対局から待合室へ（2026-10-26 本人の依頼） ---------- */
// ゲスト（ホスト以外）が対局の画面の「🏠 待合室へ」を押すと、その人の画面だけ待合室の形（成績・対局の履歴・名前の変更・ランキング・次のゲームの投票）になる。
// 対局している人なら、そのあいだ席は CPU が代わりに打つ（type: 'away' をホストが S.away に集めて state で送る。cpuControlled が見る）。「対局の画面に戻る」で戻る。
// Claude の判断: ホストは CPU の手を考える端末なので、自分だけ待合室へ行く形は出さない（代わりに下の「🏠 みんなで待合室へ」で全員を戻す）。
// 2026-10-30 本人の依頼: ホストは対局の途中でも「🏠 みんなで待合室へ」で全員を待合室へ戻せる（自分だけ見に行く形との選択で、推奨を本人が承認）。
// 確かめてから、ゲームを変えるときと同じ newRound(lobby) で戻す。途中の対局は決着していないので成績表・履歴に数えない（countResult は決着のときだけ）。
// エアホッケーは決着が main.js から見えないので、いつも出す（確かめの文はどちらでも通じる形にした）。決着のあとは、広告を挟む前からのボタン（render の res の段）を使う。
function lobbyAllButton() {
  return makeButton('🏠 みんなで待合室へ', async () => {
    const mark = roomMark();
    const pic = `<div class="leave-pic ask-home" aria-hidden="true"><span class="ah-game">${GAMES[S.gameId]?.icon ?? ''}</span><span class="ah-arrow">→</span><span class="ah-home">🏠</span></div>`;
    if (!(await askYesNo({ title: 'みんなで待合室へ戻りますか？', say: '途中の対局は成績に数えません', pic, yes: '待合室へ', no: '続ける' })) || !sameRoom(mark) || !S.isHost) return;
    newRound(S.gameId, { lobby: true });
  }, 'ghost small');
}
async function goAwayLobby(game, st, res) {
  const seated = S.order?.includes(S.myId);
  if (seated && !res) {
    const mark = roomMark();
    const pic = game && !game.live && !(game.multi && game.noCpu) ? `<div class="leave-pic" aria-hidden="true"><div class="lv-seat"><span class="a">${esc(nameOf(S.myId))}</span><span class="b">🤖 CPU</span></div></div>` : '';
    if (!(await askYesNo({ title: '待合室へ行きますか？', say: 'そのあいだ、あなたの席は CPU が代わりに打ちます', pic, yes: '待合室へ', no: '残る' })) || !sameRoom(mark)) return;
    const now = !game?.live && S.order ? replay(S) : null; // 聞いている間に決着していたら、代打の知らせは送らない
    if (now) res = game.result(now);
  }
  S.lobbyView = true;
  if (seated && !res) send({ type: 'away', on: true, round: S.round });
  window.scrollTo(0, 0);
  render();
}
function backFromLobby() {
  if (S.clkAsk === 'back') return;
  // 「行った」の知らせがまだホストから返っていなくても送る（すぐ戻ったときに代打が残らないように。届く順は送った順）
  if (S.order?.includes(S.myId)) send({ type: 'away', on: false, round: S.round });
  // was = まだホストの返事が無い画面（読み込み直した・裏から戻ったすぐあと）の印。時計をもらえずに戻るときは残す（つながったときに頼めるように）
  const session = S, was = S.clkAsk, on = S.conn === 'ready';
  if (!GAMES[S.gameId]?.multi) { showBoard(was); return; }
  // 待合室にいる間に始まった問題の時計を、ホストからもらってから盤を描く（先に描くと0から数え始め、もう動かさない。party.js の lendClocks）。
  // まだつながっていなければ、つながったときの hello（onConn）で頼む。届かなければ BACK_WAIT_MS（つながるのも待つなら BACK_CONN_MS）で戻る
  S.clkAsk = 'back';
  if (on) askState();
  clearTimeout(backTimer);
  backTimer = setTimeout(() => { if (S === session && S.clkAsk === 'back') showBoard(was); }, on && !was ? BACK_WAIT_MS : BACK_CONN_MS);
}
const BACK_WAIT_MS = 1500;
const BACK_CONN_MS = 4500;
let backTimer = null;
function showBoard(ask = false) {
  S.clkAsk = ask;
  S.lobbyView = false;
  render();
}
function renderAwayLobby(game, st) {
  const status = el('status');
  const board = el('board');
  const res = game.result(st);
  // 「待合室」の行は 2026-12-10 にやめた（renderLobby の同じコメント）。対局が続いているかの知らせだけ出す（いまのゲームの札が無い画面なので、名前を入れる）
  status.innerHTML = `<div class="status-sub">${res ? `${esc(game.name)} の対局は終わりました。` : `いまは ${esc(game.name)} の対局が続いています。`}</div>`;
  board.className = 'board lobby';
  board.innerHTML = '';
  const tally = tallyLine();
  if (tally) board.append(tally);
  const hist = historyLine();
  if (hist) board.append(hist);
  board.append(meTools());
  const v = votedTiles();
  if (v) board.append(v);
  const controls = ctl();
  controls.append(makeButton('▶ 対局の画面に戻る', backFromLobby));
  appendMemberPanel();
}

// 対局の途中で見に来た待合室の「自分のこと」の段: 名前を変える・自分の記録（ランキング）・投票（ゲストだけの画面なのでいつも出す）
function meTools() {
  const row = document.createElement('div');
  row.className = 'lobby-me';
  const vote = voteButton();
  vote.classList.add('small');
  row.append(renameButton(), makeButton('🏆 自分の成績', openRanking, 'secondary small'), vote);
  return row;
}

// 観戦に回す（2026-10-26 本人の依頼）: カードなど人数の決まらないゲームの待合室で、ホストが部屋の人を対局から外して観戦にする（S.bench。state で送る）。
// 盤のゲームは前から席ごとに人を選べるので出さない。外した人は lineup が観戦に入れる。部屋を出た人の分は残っていても数えない。
// 2026-12-22 から、押す所は友だちの名前の札の中（openProfile。前は待合室の「👀 観戦に回す人を選ぶ」の欄）

// 名前を変える（待合室）。名前を聞く小窓で入れ直し、ゲストは hello で、ホストは自分で直して全員へ送る
function renameButton() {
  return makeButton('✏️ 名前を変える', renameMe, 'secondary small');
}
function renameMe() {
  const tell = () => { // 小窓で変えたマークも一緒に（2026-12-06）
    if (S.isHost) { S.names = { ...S.names, [S.myId]: myName() || S.names[S.myId] }; setMark(S.myId, myMark()); saveRoom(); sendState(); } else askState();
    render();
  };
  askName('変える', () => {
    if (!S) return;
    tell(); // 「名前を変えました」のお知らせは 2026-12-22 にやめた（自分で押したことで、名前の札を見れば分かる。UI・UX の38回目の11）
  }, () => { if (S && myMark() !== (S.marks?.[S.myId] ?? '')) tell(); }); // 「やめる」でも、小窓で選んだマークは端末に覚えてあるので部屋へ知らせる（知らせないと自分の画面と部屋で食い違う）
}

/* ---------- もう一回は全員の OK で（2026-10-26 本人の依頼） ---------- */
// 決着のあと、対局していた人（部屋にいる人。CPU はいつも OK）が「✅ もう一回」を押す。全員そろえばすぐ次の対局、だれかが「🏠 待合室へ」を選ぶか
// AGAIN_MS（20秒。推奨を本人が承認）たってもそろわなければ、全員で待合室へ。数えるのはホストの端末（S.again = { round, ids }。state で送る）。
// 残りの秒数は各端末が結果を見たときから数える（端末ごとに少しずれる）。決めるのはホストの時計。
// Claude の判断: 対局していた人が1人もいない（CPU どうしを観戦していた）ときは、今までどおりの「もう一回」ボタン。
const AGAIN_MS = 20000;
const AGAIN_URGENT_S = 5; // 「✅ もう一回」が脈打ち始める残りの秒数（2026-12-01）
const againNeed = () => (S.order ?? []).filter((id) => !isCpu(id) && S.members.includes(id));
const againIds = () => (S.again?.round === S.round ? S.again.ids : []);
// 結果の画面でルールを変えた回数（v）。ホストが変えるたびに OK を空にして1つ進め、20秒も数え直す（下の「結果の画面でルールを変えてもう一回」）
const againVer = () => (S.again?.round === S.round && Number.isInteger(S.again.v) ? S.again.v : 0);
// 結果の画面で変えた次の対局のルール（変えた鍵だけ。CPU の強さの自動合わせなど、ほかで変わった鍵を古い値で上書きしないように）。変えていなければ null。
// S.rules に直に入れないこと: replay は S.rules でいま終わった対局を当て直すので、盤の大きさや回数を変えると終わった対局が作り直せなくなる（2026-11-13 Codex の点検）。
// newRound が、前の対局の当て直しを終えてから S.rules へ移す
const againRules = () => (S.again?.round === S.round && S.again.rules && typeof S.again.rules === 'object' ? S.again.rules : null);
const nextRulesOf = () => ({ ...rulesOf(S.gameId, S.rules), ...againRules() });
// 部屋を作った人がふりかえりを見ている間は20秒を止め、見終わってから数え直す（2026-12-23 本人の決定。感想戦が20秒で打ち切られていた）。
// 作った人が「もう一回」を押したら、見終わったと見て数え始める（2026-12-25 本人の決定）
const againHeld = () => againNeed().some((id) => adIds().includes(id)) || (!againIds().includes(S.members[0]) && (S.isHost ? reviewing() : S.hostReview?.key === reviewKey() && S.hostReview.k < S.moves.length));
// アプリ版で「✅ もう一回」を押したあと、全画面の広告を見ている人（2027-01-01）: OK を送るのは広告を閉じてからなので、見ている間に20秒が切れ、全員が押していても待合室へ戻されていた。
// 広告が出たら部屋を作った人へ知らせ（type: 'ad'）、見ている間も20秒を止めて、見終わってから数え直す。閉じた知らせの来ない広告は SHOW_WAIT_MS で先へ進む（ads.js）ので、待つのもそこまで。
// 途中でアプリを閉じた人は、合図が途切れたと分かったら（gone）待つのをやめる（生存確認の所の adsGone）
const adIds = () => (S.again?.round === S.round && Array.isArray(S.again.ads) ? S.again.ads : []);
const againWith = (ids, v = againVer(), rules = againRules(), ads = adIds()) => {
  const on = ads.filter((id) => !ids.includes(id)); // OK が届いた人は見終わっている
  return { round: S.round, ids, v, ...(rules ? { rules } : {}), ...(on.length ? { ads: on } : {}) };
};
// 見始めた知らせは1回しか送らないので、部屋を作った人が裏にいて逃した分は、押した印と同じくあいさつに載せる（pressed・takePressed）。
// 広告の途中で画面を読み込み直した人は、あいさつに載っていないので見終わったと分かる（前は SHOW_WAIT_MS の2分間、20秒が止まったままだった）
let adNow = null; // いま自分が全画面の広告を見ている対局（resultKey）
function sayAd() {
  adNow = resultKey();
  if (S.isHost) onAd(S.myId, S.round); else send({ type: 'ad', round: S.round });
}
function onAd(id, round) { // ホストだけ
  if (round === S.round && adOn(id)) tellAgain();
}
function adOn(id) {
  if (!againNeed().includes(id) || againIds().includes(id) || adIds().includes(id)) return false;
  const session = S, rk = resultKey();
  S.again = againWith(againIds(), againVer(), againRules(), [...adIds(), id]);
  setTimeout(() => { if (S === session && resultKey() === rk && adOver(id)) tellAgain(); }, SHOW_WAIT_MS);
  return true;
}
function adOver(id) {
  if (!adIds().includes(id)) return false;
  S.again = againWith(againIds(), againVer(), againRules(), adIds().filter((x) => x !== id));
  return true;
}
function adsGone() {
  const out = adIds().filter((id) => gone(id) && adOver(id));
  if (out.length) tellAgain();
}
function tellAgain() {
  saveRoom();
  sendState();
  checkAgain();
  render();
}
// 結果からそのまま「ほかの遊び」（2026-12-28 本人の選択。room.md「UI・UX の40回目」の9）: 結果の画面の「🎰 ほかの遊び」（ok: false に draw: true）を押すと、
// 全員で待合室へ移って、そのまま遊びの抽選（startDraw）が始まる。前は 待合室へ → 🎰 抽選 → みんなで選ぶ の3回だった。自分でゲームを選ぶときは「🏠」で今までどおり待合室へ
// Claude の判断: 抽選の小窓がすぐ出るので「待合室を選んだので…」のお知らせは出さない。引けるゲームが無いとき（人数が足りない など）は、待合室へ戻って startDraw の一言が出る
function sayAgain(ok, draw = false, v = againVer()) { // v = 押したときのルールの版（アプリ版では、押してから広告を見終わるまでの間に変わることがある）
  if (S.isHost) { onAgain(S.myId, ok, S.round, v, draw); return; }
  send({ type: 'again', ok, round: S.round, v, draw: draw || undefined });
  if (!ok) return;
  if (v !== againVer()) { toast('広告の間にルールが変わりました。もう一度 OK を押してください'); return; }
  S.again = againWith([...againIds(), S.myId]);
  render();
}
// v = OK を押した画面で見えていたルールの版。ホストがルールを変えたあとに届いた、変える前の OK は数えない（押し直してもらう）
function onAgain(id, ok, round, v, draw = false) {
  if (!S.isHost || round !== S.round || !againNeed().includes(id)) return;
  const saw = adOver(id);
  if (ok && Number.isInteger(v) && v !== againVer()) { if (saw) tellAgain(); return; }
  if (!ok) {
    if (id !== S.myId && !draw) toast(`${nameOf(id)}が待合室を選んだので、みんなで待合室へ戻ります`, id); // 自分で押したときは出さない（2026-12-22。UI・UX の38回目の11）
    newRound(S.gameId, { lobby: true });
    if (draw) startDraw(id);
    return;
  }
  if (!againIds().includes(id)) S.again = againWith([...againIds(), id]);
  tellAgain();
}
// 部屋を作った人が別のアプリから戻ったばかりなら、あと何ミリ秒待つか（2026-12-31）: 20秒が過ぎていても、いない間に友だちが押した OK（あいさつの ag。takePressed）が届くまでは時間切れと見ない。
// 待ち方は締め切り（scheduleReferee）と同じ: 戻って3秒（backLeft）・戻った知らせより先に予約が動いたら 0.3秒だけ見直す・予約が2秒より遅れて動いたら止まっていたと見る
function againLate(key) {
  if (S.againDue?.key !== key) {
    S.againDue = { key, at: Date.now() };
    if (Date.now() - S.againStart - AGAIN_MS > LATE_TIMER_MS) S.backAt = Date.now();
  }
  return Math.max(backLeft(), longHidden() ? S.againDue.at + HIDE_LOOK_MS - Date.now() : 0);
}
// 判子を待つ長さは端末ごとに違う（2027-01-01）: 「動きを減らす」（👓 の「動き: ひかえめ」も）の端末は待たず、ビリヤードや輪投げでは最後に打った人だけ短い。作った人の方が短いと、
// 友だちの残り時間の帯が何秒か残っているうちに、待合室へ戻っていた。そこで決着を描いたときに待つ長さを部屋へ知らせ（type: 'hold'）、どの画面も、いちばん遅い人の判子から20秒を数える。
// だれも待たない決着では何も送らず、今までどおり決着からすぐ数える。前の版の端末からは来ない（自分の長さだけで数える）
const HOLD_MAX = 12000; // 外から来る数なので上限。いちばん長いのは砂山崩しの8秒ほど
const holdEnd = () => (S.endWait?.key === resultKey() ? S.endWait.at + S.endWait.ms : 0);
const againFrom = () => Math.max(Date.now(), holdEnd()); // 判子のときから数える
function tellHold(ms) {
  S.endWait = { key: resultKey(), at: Date.now(), ms };
  if (ms) send({ type: 'hold', gameId: S.gameId, round: S.round, ms: Math.round(ms) });
}
function onHold(msg) {
  const w = S.endWait;
  if (w?.key !== resultKey() || msg.gameId !== S.gameId || msg.round !== S.round || !S.members.includes(msg.from) || !Number.isInteger(msg.ms) || msg.ms <= w.ms) return;
  w.ms = Math.min(msg.ms, HOLD_MAX);
  const key = resultKey() + '#' + againVer(), from = holdEnd();
  if (S.againSeen?.[key] < from) {
    S.againSeen[key] = from;
    for (const d of document.querySelectorAll('.again-drain')) { // --again-at は帯を作ったときから数えるので、作り直して入れ替える
      const n = d.cloneNode();
      n.style.setProperty('--again-at', `${Date.now() - from}ms`);
      d.replaceWith(n);
    }
  }
  if (S.againKey === key && S.againStart < from) { S.againStart = from; againTimeout(); }
}
function againTimeout() { // 20秒たったころに見る（ホストだけ）
  const session = S;
  clearTimeout(S.againTimer);
  S.againTimer = setTimeout(() => { if (S === session) checkAgain(); }, S.againStart + AGAIN_MS + 50 - Date.now());
}
// ホストだけ。全員そろったらすぐ次、時間切れなら待合室（render のたびと、時間切れのときに見る）
function checkAgain() {
  if (!S?.isHost || S.mode !== 'online' || !S.order) return;
  const game = GAMES[S.gameId];
  const st = replay(S);
  if (!st || !game.result(st) || game.live) return;
  const need = againNeed();
  if (!need.length) return;
  const rk = resultKey();
  const held = againHeld();
  const key = rk + '#' + againVer() + (held ? '#held' : ''); // ルールを変えたら・ふりかえりを見終わったら20秒を数え直す
  if (S.againKey !== key) {
    S.againKey = key;
    S.againStart = againFrom();
    if (held) clearTimeout(S.againTimer); else againTimeout();
  }
  const ids = againIds();
  if (need.every((id) => ids.includes(id))) { setTimeout(() => { if (S?.againKey === key && resultKey() === rk) newRound(S.gameId); }, 0); return; }
  if (!held && Date.now() - S.againStart >= AGAIN_MS) {
    const wait = againLate(key), session = S;
    if (wait > 0) {
      clearTimeout(S.againTimer);
      S.againTimer = setTimeout(() => { if (S === session) checkAgain(); }, Math.min(wait, 250));
      return;
    }
    setTimeout(() => {
      if (S?.againKey !== key || resultKey() !== rk) return;
      toast('全員の OK がそろわなかったので、待合室へ戻りました');
      newRound(S.gameId, { lobby: true });
    }, 0);
  }
}
let againTick = null;
// 結果の画面でルールを変えてもう一回（2026-11-13 本人の選択。room.md「UI・UX の6回目」）: OK の欄の下に、そのゲームのよく変える詳細設定を3つまで出し、ホストだけが変えられる。
// 変えたら全員の OK を空にして（知らないうちにルールが変わらないように）20秒を数え直し、ゲストの画面には何をどう変えたかを一言出す（onState の againRuleNote）。
// Claude の判断: 出す設定は QUICK_KEYS の順でそのゲームにある選ぶ形のものから3つまで（CPU の強さは CPU が入っている対局だけ）。人数（players）は顔ぶれが変わるので出さない。
// 変えた設定は待合室で変えたときと同じく端末に覚える（rememberRules）
const QUICK_KEYS = ['cpu', 'level', 'size', 'rounds', 'time', 'goal'];
function quickRules(game) {
  const hasCpu = (S.order ?? []).some(isCpu);
  return QUICK_KEYS.map((k) => game.settings?.find((x) => x.key === k && Array.isArray(x.choices)))
    .filter((x) => x && (x.key !== 'cpu' || hasCpu)).slice(0, 3);
}
function againRule(key, value) {
  if (!S.isHost) return;
  const rules = { ...againRules(), [key]: value };
  rememberRules({ ...S.rules, [S.gameId]: { ...rulesOf(S.gameId, S.rules), ...rules } });
  S.again = againWith([], againVer() + 1, rules);
  tellAgain();
  toast('ルールを変えました。みんなの OK は押し直しになります');
}
function againRulesBox(game) {
  const list = quickRules(game);
  if (!list.length) return null;
  const cur = nextRulesOf();
  const box = document.createElement('div');
  box.className = 'again-rules';
  const head = document.createElement('span');
  head.className = 'again-rules-head';
  head.textContent = S.isHost ? '次のルール（変えられます）' : '次のルール（部屋を作った人が変えられます）';
  box.append(head);
  for (const x of list) {
    const label = document.createElement(x.choices.length <= RULE_SEG_MAX ? 'div' : 'label'); // 札の列の行は label にしない（名前を押すと1つ目の札が押されるため）
    label.className = 'again-rule';
    label.dataset.rule = x.key;
    if (S.againFlash?.key === x.key && Date.now() < S.againFlash.until) label.classList.add('flash');
    const t = document.createElement('span');
    t.textContent = x.label;
    // 2〜4択は待合室の詳細設定と同じ札の列（2026-12-10 本人の選択。room.md「UI・UX の32回目」の3）。5択からは今までどおり選ぶ欄
    if (x.choices.length <= RULE_SEG_MAX) {
      label.classList.add('seg');
      const seg = document.createElement('span');
      seg.className = 'rule-seg';
      seg.setAttribute('role', 'radiogroup');
      seg.setAttribute('aria-label', x.label);
      x.choices.forEach(([value, name], i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rule-opt' + (value === cur[x.key] ? ' on' : '');
        b.dataset.i = String(i);
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(value === cur[x.key]));
        b.textContent = name;
        b.disabled = !S.isHost;
        b.onclick = () => { if (value !== cur[x.key]) againRule(x.key, value); }; // 同じ値を押しても OK を空にしない
        seg.append(b);
      });
      label.append(t, seg);
      box.append(label);
      continue;
    }
    const sel = document.createElement('select');
    x.choices.forEach(([value, name], i) => {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = name;
      opt.selected = value === cur[x.key];
      sel.append(opt);
    });
    sel.disabled = !S.isHost;
    sel.onchange = () => againRule(x.key, x.choices[Number(sel.value)][0]);
    label.append(t, sel);
    box.append(label);
  }
  return box;
}
// ゲストの画面: 結果の画面でホストがルールを変えたら、何をどう変えたかを一言出し、その設定の行を光らせる
function againRuleNote(oldRules, oldVer) {
  const game = GAMES[S.gameId];
  if (!game || S.isHost || againVer() <= oldVer) return;
  const now = nextRulesOf();
  const changed = quickRules(game).filter((x) => now[x.key] !== oldRules[x.key]);
  if (!changed.length) return;
  const name = (x) => x.choices.find(([v]) => v === now[x.key])?.[1] ?? '';
  toast(`ホストが${changed.map((x) => `${x.label}を「${name(x)}」`).join('、')}に変えました${againNeed().includes(S.myId) ? '。もう一度 OK を押してください' : ''}`); // 観戦の人は OK を押さない
  S.againFlash = { key: changed[0].key, until: Date.now() + 1400 };
}
function appendAgain() {
  const need = againNeed();
  const ids = againIds();
  const rk = resultKey();
  const key = rk + '#' + againVer(); // ルールを変えたら残りの秒数を数え直す
  const held = againHeld(); // 止めている間は残り時間を出さず、見終わったときから数え始める
  if (held || !S.againSeen) S.againSeen = {};
  if (!held) S.againSeen[key] ??= againFrom();
  const box = document.createElement('div');
  box.className = 'again-box';
  const waitFor = need.filter((id) => !ids.includes(id));
  // 「もう一回」の残り時間をボタンの帯で（2026-12-01 本人の選択。room.md「UI・UX の17回目」）: 「✅ もう一回」の地が残り時間で右から減り（.again-drain）、
  // 残り AGAIN_URGENT_S 秒で小さく脈打つ（.urgent）。OK を押したあとの人には、「みんなを待っています」の下に同じ帯を細く出す。OK した人の名前の札は緑になる。
  // Claude の判断: 減り方は見たときからの経過を animation-delay に入れて続きから動かす（描き直しても戻らない）。動きを減らす設定の端末では帯を止め、前の「残り ◯秒」の字を出す
  const line = document.createElement('div');
  line.className = 'again-line';
  line.innerHTML = `<span class="again-head">🔁 もう一回</span>${need.map((id) => `<span class="again-who${ids.includes(id) ? ' ok' : ''}">${esc(id === S.myId ? 'あなた' : nameOf(id))}</span>`).join('')}${lessMotion() || !need.includes(S.myId) ? '　<b class="again-left"></b>' : ''}`; // 観戦の人には帯が無いので前の「残り ◯秒」の字（2026-12-01 の Codex の点検）
  box.append(line);
  const goal = goalBand(rk);
  if (goal) box.append(goal);
  const rules = againRulesBox(GAMES[S.gameId]);
  if (rules) box.append(rules);
  const acts = document.createElement('div');
  acts.className = 'again-acts';
  const elapsed = Date.now() - S.againSeen[key];
  const drain = (cls) => { const d = document.createElement('span'); d.className = cls; d.style.setProperty('--again-ms', `${AGAIN_MS}ms`); d.style.setProperty('--again-at', `${elapsed}ms`); d.setAttribute('aria-hidden', 'true'); return d; };
  // 「✅ もう一回」と「🎰 ほかの遊び」「🏠」（2026-12-28 までは「🏠 待合室へ（ほかの遊び）」の1つ。sayAgain）を画面の下に留める（2026-12-10 本人の選択。room.md「UI・UX の32回目」の1）: 待合室の「始める」と同じ #dock に出す
  // （3×3 のマルバツでも「✅ もう一回」は上から 940px で、高さ844のスマホでは画面の外だった）。「やめる（部屋を出る）」・次のルール・⚙ 部屋のメニューは今の場所のまま。
  // Claude の判断: OK を押したあとの「みんなを待っています」と細い帯も同じ段に出す（押した所で待てるように）
  const dock = el('dock');
  if (need.includes(S.myId) && !ids.includes(S.myId)) {
    const ok = makeButton('✅ もう一回', () => { const v = againVer(); afterAd(() => sayAgain(true, false, v), sayAd); });
    ok.classList.add('again-ok');
    if (!lessMotion() && !held) { const label = document.createElement('span'); label.className = 'again-label'; label.append(...ok.childNodes); ok.append(drain('again-drain'), label); }
    const home = makeButton('🏠', () => afterAd(() => sayAgain(false)), 'secondary');
    home.classList.add('dock-home');
    home.title = '待合室へ';
    home.setAttribute('aria-label', '待合室へ');
    dock.replaceChildren(ok, makeButton('🎰 ほかの遊び', () => afterAd(() => sayAgain(false, true), sayAd), 'secondary'), home);
    dock.classList.add('again-dock');
    dock.hidden = false;
    acts.append(makeButton('やめる（部屋を出る）', () => leave(), 'ghost small'));
  } else if (need.includes(S.myId)) {
    const wait = document.createElement('div');
    wait.className = 'again-acts';
    wait.innerHTML = '<span class="again-wait">OK しました。みんなを待っています…</span>';
    if (!lessMotion() && !held) { const bar = document.createElement('span'); bar.className = 'again-bar'; bar.append(drain('again-drain')); wait.append(bar); }
    dock.replaceChildren(wait);
    dock.classList.add('again-dock');
    dock.hidden = false;
  }
  if (acts.childNodes.length) box.append(acts);
  ctl().append(box);
  if (held) { clearInterval(againTick); againTick = null; return; }
  const tick = () => {
    const left = Math.max(0, Math.ceil((AGAIN_MS - Math.max(0, Date.now() - (S?.againSeen?.[key] ?? Date.now()))) / 1000)); // 判子を待つ間（againSeen がまだ先の時刻）は 20 のまま
    if (resultKey() !== rk || !document.querySelector('.again-box')) { clearInterval(againTick); againTick = null; return; }
    const b = document.querySelector('.again-left');
    if (b) b.textContent = `残り ${left}秒`;
    document.querySelector('.again-ok')?.classList.toggle('urgent', left <= AGAIN_URGENT_S && !lessMotion());
  };
  clearInterval(againTick);
  againTick = setInterval(tick, 500);
  tick();
}

/* ---------- 全画面広告（App Store 版だけ。2026-10-22 本人の決定）: 結果の画面のボタンを押したとき、押した動きの前に出す ---------- */
// 出すかどうか（3局ごと・3分あける）と、帯広告の出し入れは ads.js が決める。ウェブ版ではすぐ押した動きに進む。
// 広告を見ている間にほかの人が次の対局を始めていたら、押した動きはしない（もう一回を2回進めないように）。
// エアホッケーは結果が main.js を通らないので数えない・出さない。
let resultUp = false; // いま結果の画面を出している
const resultKey = () => (S ? `${S.gameId}:${S.round}:${S.seed}` : null);
async function afterAd(action, onShow) {
  const key = resultKey();
  if (!(await beforeLeaveResult(onShow))) return;
  adNow = null;
  if (S && resultKey() === key) action();
}

/* ---------- アプリならではの良さ（App Store 版だけ。2026-10-22 本人の決定。中身は native.js） ---------- */
// 実績の数え方（Claude の判断）: 遊んだゲームの種類は、対局者として対局の画面を開いたとき（同じ画面の対局も）。勝ちの数・連勝・「つよい」に勝った・
// 人と対局したは、オンラインで対局者として決着を見たときだけ（同じ画面の対局は、だれが自分か分からないので数えない）。勝ったかは勝ちの音と同じ見方（sound.js の endSound）。
// エアホッケーは結果が main.js を通らないので、遊んだ種類にだけ入る。
function noteAchievements(game, res, st, now = false) {
  const me = myPlayer();
  if (S.mode === 'online') gotMedals(noteRoomSize(S.members.length));
  if (S.mode === 'local' || me >= 0) gotMedals(notePlayed(S.gameId));
  if (res && S.mode === 'local') gotMedals([], true);
  if (res && S.mode === 'local') noteGame(`local:${resultKey()}`, { won: false, withHuman: false, best: null, gameId: S.gameId });
  S.noteWait = null;
  if (!res || S.mode !== 'online' || !(me >= 0)) return;
  // 同時に動く遊びと持ち時間のある遊びでは、ゲストの画面の決着が、手の一覧をホストに合わせ直されて消える・替わることがある。ホストが数えた知らせ（countResult の S.streak）が届いてから残す。ホストがいなければ待たない。
  // 待っている間は S.noteWait に対局の鍵を置く。待合室へ移っても待ち続け（renderPage）、部屋を離れる・次の対局へ移るなら、見えている決着で残す（noteSeen）
  if (!now && !S.isHost && (game.realtime || game.anytime || game.concurrent || turnLimitMs(game)) && !S.hostLeft && alive(S.members[0]) && S.streak?.counted !== `${S.gameId}:${S.round}`) { S.noteWait = resultKey(); return; }
  const won = endSound(res, me) === 'win';
  const levels = cpuLevels(game);
  const hard = !!levels && rulesOf(S.gameId, S.rules).cpu === levels[levels.length - 1] && S.order.some(isCpu);
  const withHuman = S.order.some((id) => id && id !== S.myId && !isCpu(id));
  gotMedals(noteResult(`${S.code}:${resultKey()}`, { won, beatHardCpu: won && hard, withHuman }), true);
  // 自分の記録（ランキング・色の解放。records.js）。自己ベストは自分の席の数字だけ
  const value = game.record && st ? game.record.of(st, me, S.moves) : null;
  const best = Number.isInteger(value) ? { game, rules: rulesOf(S.gameId, S.rules), value } : null;
  // CPU 図鑑: 勝った対局にいた CPU（いっしょに勝った CPU は除く）
  const wonSeats = new Set(winnersOf(res));
  const beat = won ? S.order.flatMap((id, p) => (isCpu(id) && !wonSeats.has(p) ? [cpuBaseName(id)] : [])).filter(Boolean) : [];
  const was = best ? readRecords().best?.[recordKey(game, best.rules)]?.v : null; // 前の自己ベスト（数字が回る元）
  const { isNew, fresh } = noteGame(`${S.code}:${resultKey()}`, { won, withHuman, best, beat, hard, gameId: S.gameId });
  if (isNew) { markNew('rank'); lateGet({ kind: 'best', from: was, to: value, fmt: game.record.fmt, name: game.name, text: `🎉 自己ベスト更新！ ${game.name} ${game.record.fmt(value)}` }); }
  if (fresh.length) {
    markNew('zukan');
    const n = Object.keys(readRecords().cpus).length;
    lateGet({ kind: 'zukan', names: fresh, n, text: `📖 CPU 図鑑に ${fresh.join('・')} が載った！（${n}/${CPU_NAMES.length}）` });
  }
}
// メダル（実績）を取った（2026-12-29。native.js の medals）: ホームの 🏆 に新しい印を付け、結果のあとの札（lateGet）に絵で出す。
// Claude の判断: 種類の数と5人部屋は対局が始まったときに取れるので、対局のじゃまをしないよう、その対局の結果まで待って一緒に出す（over）。途中で部屋を出たら、ホームの 🏆 の印だけ
let medalWait = [];
function gotMedals(ids, over = false) {
  if (ids.length) { markNew('rank'); medalWait.push(...ids); }
  if (!over || !medalWait.length) return;
  const got = medals().filter((m) => medalWait.includes(m.id));
  medalWait = [];
  lateGet({ kind: 'medal', got, text: `🏅 メダル「${got.map((m) => m.name).join('・')}」を取りました` });
}
// ランキングの小窓のメダルの棚: 取ったものは色つき、まだのものは影と、あといくつか
function medalShelf() {
  const list = medals();
  const cell = (m) => `<li${m.ok ? ' class="ok"' : ''}><img src="img/medal/${m.id}.webp" alt="" width="54" height="54"><b>${m.name}</b><small>${m.ok ? '<span class="sr-only">取りました</span>' : m.left}</small></li>`;
  return `<div class="rank-head">メダル（${list.filter((m) => m.ok).length}/${list.length}）</div><ul class="medal-shelf">${list.map(cell).join('')}</ul>`;
}

// 盤で見たのにまだ残していない決着（S.noteWait）を、いま残す
function noteSeen() {
  if (!S?.noteWait || S.noteWait !== resultKey()) return;
  const game = GAMES[S.gameId], st = replay(S);
  noteAchievements(game, st && game.result(st), st, true);
}

// 毎フレーム動くゲーム（エアホッケー・紙相撲）の決着を、自分の記録の「遊んだ対局」と「人がいた対局の勝ち」に数える（2026-11-19 本人の決定。色の解放のため）。
// 結果が main.js を通らないので、ゲームが決着のたびに mount の onOver(席ごとの順位, 何試合目か) で知らせる。同じ試合は noteGame が鍵で1回だけ数え、あとで決着が直ったら勝ちの数だけ直す（revise）。
// CPU 図鑑・実績・ゲームの自己ベストは今までどおり数えない（Claude の判断）。
function noteLiveOver(rank, no, mountAt) {
  if (!S || !Array.isArray(rank)) return;
  if (S.mode !== 'online') { noteGame(`local:${S.gameId}:${mountAt}:${no}`, { won: false, withHuman: false, best: null, gameId: S.gameId }); return; }
  const me = myPlayer();
  if (!(me >= 0)) return;
  const won = rank[me] === 1 && rank.some((v) => v !== 1);
  const withHuman = S.order.some((id) => id && id !== S.myId && !isCpu(id));
  noteGame(`${S.code}:${S.gameId}:${S.round}:live${no}`, { won, withHuman, best: null, gameId: S.gameId, revise: true }); // 行き違った失点で決着が直ったら勝ちの数も直す
}

// 次に手に入るもの（2026-12-04 本人の選択。room.md「UI・UX の23回目」の3。👓 見やすさの goal を「使う」にした端末だけ）:
// オンラインの決着で記録が増えたら、遊んで解放する色のうちまだ届いていないものから、いちばん近いもの（届いた割合が大きい順・同じなら残りが少ない順）を選び、
// 結果の画面の「もう一回」の下に、記録が増える前から後まで伸びる帯で出す。Claude の判断: 帯が伸びるのはその結果で最初に描いたときだけ。全部の色に届いたら出さない
const goalNow = (need, rec) => (need.played ? rec.played ?? 0 : need.hwins ? rec.hwins ?? 0 : Object.keys(rec.cpus ?? {}).length);
function noteGoal(before, after) {
  if (!S || S.mode !== 'online' || !viewPref.goal || !before || !after) return;
  const left = SKINS.filter((s) => s.kind === 'unlock' && !needText(s, after).ok);
  if (!left.length) { S.goal = null; return; }
  const total = (s) => Object.values(s.need)[0];
  const rate = (s) => goalNow(s.need, after) / total(s);
  const s = left.sort((a, b) => rate(b) - rate(a) || (total(a) - goalNow(a.need, after)) - (total(b) - goalNow(b.need, after)))[0];
  S.goal = { key: resultKey(), name: s.name, sw: s.sw, need: total(s), kind: Object.keys(s.need)[0], from: Math.min(goalNow(s.need, before), total(s)), to: Math.min(goalNow(s.need, after), total(s)) };
}
function goalBand(rk) {
  const g = S.goal;
  if (!viewPref.goal || !g || g.key !== rk) return null;
  const rest = g.need - g.to;
  const what = g.kind === 'hwins' ? `人がいた対局で あと <b>${rest}</b>勝` : g.kind === 'cpus' ? `CPU 図鑑 あと <b>${rest}</b>体` : `あと <b>${rest}</b>局`;
  const box = document.createElement('div');
  box.className = 'goal-band';
  box.innerHTML = `<span class="goal-sw" aria-hidden="true"></span><span class="goal-text">次の色「${esc(g.name)}」まで ${what}</span><span class="goal-track" aria-hidden="true"><i></i></span>`;
  const sw = box.querySelector('.goal-sw');
  sw.style.background = g.sw[0];
  sw.style.borderColor = g.sw[1];
  const bar = box.querySelector('.goal-track i');
  bar.style.setProperty('--from', String(g.from / g.need));
  bar.style.setProperty('--to', String(g.to / g.need));
  bar.style.background = g.sw[1];
  if (S.goalFx !== rk && g.to > g.from && !lessMotion()) box.classList.add('grow');
  S.goalFx = rk;
  return box;
}

// 決着したときの記録の知らせ（自己ベスト・CPU 図鑑・色の解放）は、決着のあいさつ（greet。最大1.9秒後に出て2.2秒見える）に上書きされないよう、
// そのあとに1つの一言にまとめて出す（前はすぐ出していたので、あいさつで消えていた）
let lateNotes = [];
function lateToast(text) {
  if (!lateNotes.length) setTimeout(() => { toast(lateNotes.join('　')); lateNotes = []; }, 4200);
  lateNotes.push(text);
}

/* ---------- 自己ベスト・CPU 図鑑・新しい色を物で見せる（2026-12-01 本人の選択。room.md「UI・UX の17回目」） ---------- */
// 前は一言の知らせ（lateToast）だけだった。決着のあいさつのあと（lateToast と同じ 4.2秒後）に、手に入れた物を並べた札を画面の下に出す:
//   自己ベスト＝前の記録から数字が回って「新記録」の判子 / 図鑑＝CPU の札が「？？？」から表にめくれて「7/16」 / 新しい色＝色見本が開き、画面がその色でふわっと染まる。
// Claude の判断: 札は GET_MS 出して消え、押すとすぐ消える。同じ決着で起きた物は1枚の札に並べる。動きを減らす設定の端末では前の一言の知らせのまま。
//   数字は record.fmt で書く（大きいほど良い整数。タイムは負の数で持つゲームもあるので、間の数も fmt を通す）。
const GET_WAIT_MS = 4200;
const GET_MS = 5200;
const GREET_OFF_MS = TOAST_MS + 200; // あいさつの一言が出てから消えるまで
let lateGets = [];
let getsAt = 0; // 札を出す時刻
function lateGet(item) {
  if (lessMotion()) { lateToast(item.text); return; }
  if (!lateGets.length) { getsAt = Date.now() + GET_WAIT_MS; setTimeout(popGets, GET_WAIT_MS); }
  lateGets.push(item);
}
// 判子を待たせる遊び（holdEndText）では、判子の 1.2秒あとに出るあいさつも遅れて、札の名前に重なった。あいさつが消えるまで延ばす（技の名前の帯などで遅れた分は greet が延ばす）
// 次の対局が始まっていたら（すぐ「もう一回」を押したとき）、その対局の結果か待合室・ホームまで待つ。札は画面の下に出て、答えのボタンや手札を隠すため
// 小窓（表彰・お開き など）が開いている間も、閉じるまで待つ。札は小窓の下に出るので、暗い幕の後ろで消えてしまうため
const midGame = () => !!S && !el('screen-play').hidden && !inLobby() && !S.lobbyView && !resultUp;
// 背の低い画面（横にしたスマホ など）で、部屋のまとめの札が画面の上に重なっていて、下に札の分の高さが無い間も待つ（2027-01-02）
const sumLow = () => { const b = document.querySelector('.room-sum.over'); return !!b && innerHeight - b.getBoundingClientRect().bottom < (lateGets.length > 3 ? 390 : 240); };
function popGets() {
  if (midGame()) { getsAt = Date.now() + GET_WAIT_MS; setTimeout(popGets, 500); return; }
  const left = Math.max(getsAt, endText && endText.key === resultKey() ? endText.until + 1200 + GREET_OFF_MS : 0) - Date.now();
  if (left > 0) { setTimeout(popGets, left); return; }
  if (topPop() || sumLow()) { setTimeout(popGets, 500); return; }
  const list = lateGets;
  lateGets = [];
  showGets(list);
}
function showGets(items) {
  document.querySelector('.get-pop')?.remove();
  const pop = document.createElement('div');
  pop.className = 'get-pop';
  pop.setAttribute('role', 'status');
  pop.setAttribute('aria-label', items.map((x) => x.text).join('　'));
  const close = () => { pop.classList.add('closing'); setTimeout(() => pop.remove(), 200); };
  pop.onclick = close;
  for (const x of items) {
    const card = document.createElement('div');
    card.className = 'get-card';
    card.setAttribute('aria-hidden', 'true');
    if (x.kind === 'best') {
      card.innerHTML = '<small>自己ベスト</small><b class="get-num"></b><span class="get-stamp">新記録</span><small class="get-sub"></small>';
      card.querySelector('.get-sub').textContent = x.name;
      const num = card.querySelector('.get-num');
      const from = Number.isInteger(x.from) ? x.from : x.to;
      const steps = 14;
      num.textContent = x.fmt(from);
      for (let i = 1; i <= steps; i++) setTimeout(() => { num.textContent = x.fmt(Math.round(from + ((x.to - from) * i) / steps)); }, 150 + i * 55);
      setTimeout(() => card.classList.add('stamped'), 150 + steps * 55 + 80);
    } else if (x.kind === 'zukan') {
      card.innerHTML = '<small>CPU 図鑑</small><span class="get-flip"><span class="get-back">？？？</span><span class="get-front">🤖</span></span><small class="get-sub"></small>';
      card.querySelector('.get-sub').textContent = `${x.names.join('・')} ${x.n}/${CPU_NAMES.length}`;
      setTimeout(() => card.classList.add('flipped'), 500);
    } else if (x.kind === 'medal') {
      card.innerHTML = `<small>メダル</small><span class="get-medals">${x.got.map((m) => `<img src="img/medal/${m.id}.webp" alt="" width="54" height="54">`).join('')}</span><small class="get-sub"></small>`;
      card.querySelector('.get-sub').textContent = x.got.map((m) => m.name).join('・');
    } else if (x.kind === 'skin') {
      card.innerHTML = '<small>新しい色</small><span class="get-swatch"></span><small class="get-sub"></small>';
      card.querySelector('.get-sub').textContent = `「${x.sk.name}」`;
      const [bg, ac] = x.sk.sw ?? ['#fff', '#999'];
      card.style.setProperty('--sw-bg', bg);
      card.style.setProperty('--sw-ac', ac);
      setTimeout(() => {
        card.classList.add('opened');
        const wash = document.createElement('div');
        wash.className = 'get-wash';
        wash.style.setProperty('--sw-ac', ac);
        document.body.append(wash);
        setTimeout(() => wash.remove(), 1400);
      }, 400);
    }
    pop.append(card);
  }
  document.body.append(pop);
  liftGets();
  setTimeout(() => { if (pop.isConnected) close(); }, GET_MS);
}

// 「📷 画像で保存・共有」: いまの画面を画像にして iPhone の共有の画面を開く（画像を保存・LINE など）
function appendShare() {
  if (!canShare()) return;
  menuCtl().append(makeButton('📷 画像で保存・共有', async () => { if (!(await shareScreen())) toast('画像にできませんでした'); }, 'secondary'));
}

/* ---------- 途中から空いた席に入る（2026-10-22。27回目の案。Claude の案から本人が選んだ） ---------- */
// 部屋を出た人の席を CPU が代わりに打っている間、観戦の人が「🪑 ○○ の代わりに入る」を押すと、その席を引き継いで続きを打てる。
// Claude の判断: 入れるのは部屋を出た人の席だけ（もとから CPU の席・人のいる席には入れない）。決着の前だけ。エアホッケー（live）には出さない
// （対局の途中で席の人を替える作りが無いため）。ゲストは type: 'sit'（ゲーム・回・席の番号）を送り、ホストが確かめて S.order のその席の id を入れ替え、
// state で全員へ送る。**round は進めない**（手の一覧も局面もそのままで、席の人が替わるだけ。プレイヤー番号は変わらないので当て直しも同じ）。
// 2人が同時に押したら、ホストに先に届いた方が入る。部屋を出た人が戻ってきても、席がもう埋まっていれば観戦になる。
const vacantSeats = () => (S.mode === 'online' && S.order && !GAMES[S.gameId]?.live
  ? S.order.flatMap((id, p) => (id && !isCpu(id) && !S.members.includes(id) ? [p] : [])) : []);
function appendSit(game, res) {
  if (res || myPlayer() !== SPECTATOR || S.full) return;
  for (const p of vacantSeats()) {
    const seat = game.multi ? '' : `（${game.players[col(p)]}）`;
    ctl().append(makeButton(`🪑 ${nameOf(S.order[p])}${seat}の代わりに入る`, () => askSit(p), 'secondary')); // 名前は textContent で入る
  }
}
function askSit(p) {
  if (S.isHost) { takeSeat(S.myId, p, S.gameId, S.round); return; }
  send({ type: 'sit', gameId: S.gameId, round: S.round, p });
  toast(SIT_ASK);
}
const SIT_ASK = '席に入れるか聞いています…';
// ホストだけ: 席 p を id の人に替える（入れなければ何もしない）
function takeSeat(id, p, gameId, round) {
  if (!S.isHost || gameId !== S.gameId || round !== S.round || !Number.isInteger(p) || !S.members.includes(id)) return false;
  if (S.order?.includes(id)) { sendState(); return false; } // もう席にいるのに頼んできた = 席が替わった知らせを受け損ねている。送り直す
  if (!vacantSeats().includes(p)) return false;
  const st = replay(S);
  if (!st || GAMES[S.gameId].result(st)) return false;
  const was = S.order[p];
  S.order = S.order.slice();
  S.order[p] = id;
  S.cpuKeys[p] = null; // CPU の予約は使わない（予約してあった分は、打つときに席が人に替わったのを見て止まる）
  saveRoom();
  sendState();
  toast(`${id === S.myId ? 'あなた' : nameOf(id)}が ${nameOf(was)} の代わりに入りました`, id);
  render();
  return true;
}

/* ---------- 盤の向きを変える（2026-10-07。20回目の案。Claude の案から本人が推奨どおり選んだ） ---------- */
// 対局の画面の下の段の「⇅ 盤の向き」で、自分の画面だけ盤を回し、下に来る人を次の人へ替える（観戦の人が応援している人の側から見られる）。
// Claude の判断: 向きに意味のある、陣地の決まったゲーム（game.flip。将棋（5五・3×4・3人も）・はさみ将棋・マンカラ）だけに出す。
// マルバツ・リバーシ・五目並べなどはどちらから見ても同じ盤なので出さない。ほかの人には送らない・保存しない（この端末のこの部屋の間だけ）。
// オンラインでは「下に来る人」を人の id で覚える（もう一回で先手と後手が入れ替わっても、同じ人の側から見続けられるように）。
// 同じ画面の対局では席の番号で覚える。ゲームには、下に来る席の番号を o.view で渡す（替えていなければ渡さず、ゲームのいつもの向き）。
function boardView(game) {
  if (!game?.flip || game.multi) return undefined;
  const n = boardSeats(S.gameId, S.rules);
  if (S.mode === 'online') {
    const i = S.viewId ? roundOrder().indexOf(S.viewId) : -1;
    return i >= 0 && i < n ? i : undefined;
  }
  return Number.isInteger(S.viewLocal) && S.viewLocal < n ? S.viewLocal : undefined;
}

function appendFlip(game) {
  if (!game?.flip || game.multi || (S.mode === 'online' && !S.order)) return;
  const n = boardSeats(S.gameId, S.rules);
  const me = myPlayer();
  const cur = boardView(game) ?? (Number.isInteger(me) && me >= 0 && me < n ? me : 0); // ゲームのいつもの向きと同じ（自分、観戦・同じ画面では先手）
  const who = (p) => {
    if (S.mode !== 'online') return game.players?.[p] ?? `${p + 1}番目`;
    const id = roundOrder()[p];
    return id === S.myId ? 'あなた' : id ? nameOf(id) : `${p + 1}番目`;
  };
  const b = makeButton(`⇅ 盤の向き（下: ${who(cur)}）`, () => {
    const next = (cur + 1) % n;
    if (S.mode === 'online') S.viewId = roundOrder()[next] ?? null; else S.viewLocal = next;
    render();
  }, 'ghost small');
  b.setAttribute('aria-label', `盤の向きを変える。いま下にいるのは ${who(cur)}`);
  menuCtl().append(b); // 名前は textContent で入る（makeButton）ので、外から来た文字でもそのまま使える
}

/* ---------- さっきの手をもう一度（2026-11-11 本人の選択。room.md「UI・UX の4回目」） ---------- */
// 盤のゲームの対局中に「↺ さっきの手」を押すと、1手前の局面を描いてから、最後の手が新しく届いたときと同じように描き直す
// （石や駒の動き・リバーシの返る石・音がもう一度出る）。そのあと、1手前と変わったマスを金色に縁取る（.was。数秒で消える）。
// Claude の判断: 決着のあとは出さない（ふりかえりがある。判子や紙吹雪をもう一度出さないため）。もう一度の間は「番が来た」の知らせを出さない（replayNow）。
// 変わったマスは、盤の中でいちばん子の多い入れ物の子どうしを、中の字と中の物の種類（動きの印・押せる印などは除く）で比べて見つける。
const REPLAY_WAIT_MS = 550; // 1手前の局面を見せておく長さ
const WAS_SKIP = new Set(['c4-rest', 'last', 'pop', 'flip', 'playable', 'usable', 'sel', 'picked', 'hint', 'was', 'drop', 'land', 'slide', 'new', 'fresh']);
let replayNow = false;
let replayToken = 0;
function appendReplayLast(game, res) {
  if (game.multi || game.live || res || !S.moves.length || (S.mode === 'online' && !S.order)) return;
  const b = makeButton('↺ さっきの手', () => replayLast(game), 'ghost small');
  b.setAttribute('aria-label', '最後の手をもう一度見る');
  ctl().append(b);
}
function cellsOf(board) {
  const pits = board.querySelectorAll('[data-pit], .sg3-cell'); // マンカラ: 石の多い穴の中を盤と取り違えないように、穴を比べる。3〜4人の将棋: 1枚の SVG にマス・駒・押す所が並ぶので、マスを比べる
  if (pits.length) return [...pits];
  let best = board;
  for (const e of board.querySelectorAll('*')) if (e.children.length > best.children.length) best = e;
  return [...best.children].filter((c) => !c.hasAttribute('data-noghost')); // 線・光の絵（傾ける盤・光線の鏡）は手で増え減りする
}
function cellSig(e) {
  if (e.classList.contains('sg3-cell')) { const pc = e.nextElementSibling; return pc?.classList.contains('sg3-piece') ? `${pc.getAttribute('class')} ${pc.textContent}` : ''; } // 駒はマスのすぐ後ろに描いてある
  const parts = [e.textContent, e.dataset.fill !== undefined ? 'fill' : '']; // 印だけで埋まる物（data-fill。点と線の線）も見る（2026-11-11 Codex の点検）
  for (const d of e.querySelectorAll('*')) parts.push(d.tagName + ':' + [...d.classList].filter((c) => !WAS_SKIP.has(c) && !c.startsWith('fly')).sort().join('.'));
  return parts.join('|');
}
function markWas(c) {
  if (!c.classList.contains('sg3-cell')) { c.classList.add('was'); return; }
  const rim = c.cloneNode(false); // 3〜4人の将棋: 隣のマスや駒に隠れないよう、枠だけを一番上に重ねる
  rim.setAttribute('class', 'sg3-was');
  c.parentNode.append(rim);
}
function replayLast(game) {
  const n = S.moves.length;
  const key = timerKey();
  const prev = replay({ ...S, moves: S.moves.slice(0, -1) });
  if (!prev || !n) return;
  const board = el('board');
  const token = ++replayToken;
  upAgain();
  game.render(board, prev, { canMove: false, onMove: () => {}, fresh: false, ...watchView(game), view: boardView(game), names: boardNames() });
  const before = cellsOf(board).map(cellSig);
  setTimeout(() => {
    if (token !== replayToken || !S || timerKey() !== key) return;
    if (S.moves.length !== n) { render(); return; } // 待つ間に新しい手が来た
    S.shownKey = S.gameId + ':' + S.round;
    S.shownLen = n - 1; // 新しく届いた手として描く（render の fresh）
    replayNow = true;
    try { render(); } finally { replayNow = false; }
    const now = cellsOf(el('board'));
    if (now.length !== before.length) return;
    now.forEach((c, i) => { if (cellSig(c) !== before[i]) markWas(c); });
  }, REPLAY_WAIT_MS);
}

/* ---------- 途中から来た人に、ここまでを早送りで見せる（2026-11-16 本人の選択。room.md「UI・UX の7回目」） ---------- */
// 盤のゲームのオンラインで、観戦の人がこの対局を初めて描くとき（途中から部屋に入った・観戦で読み込み直した）、ここまでの手を早送りで見せてから今の盤にする。
// 盤を押すか「⏭ 今の盤へ」で飛ばせる。空いた席に入る人は、その前に観戦でこれを見ている（席に入るときには出さない）。
// Claude の判断: 1手 FFW_STEP_MS、ただし全部で FFW_TOTAL_MS ほどに収める（長い将棋でも数秒）。手が FFW_MIN 手より少ない・決着している（ふりかえりがある）・
// カードゲーム（伏せた札が見えてしまう）・ホストの端末（CPU の手を考えるのを止めないため）・動きを減らす設定の端末では出さない。早送りの間に届いた手も続けて見せる。
// 早送りの間は render がここで止まるので、音・判子などは出ない（終わってからの描き直しは「新しく届いた手」に数えない）
const FFW_STEP_MS = 150;
const FFW_TOTAL_MS = 4000;
const FFW_MIN = 3;
let ffw = null; // { key, k: いま見せている手の数, timer }
const ffwSeen = new Set(); // 早送りを始めた対局（同じ対局で2回出さない）
function ffwdNow(game) {
  const key = reviewKey();
  if (ffw && (ffw.key !== key || S.mode !== 'online')) ffwStop(false);
  if (!ffw) {
    const first = S.shownKey !== S.gameId + ':' + S.round;
    if (!first || ffwSeen.has(key) || game.multi || game.live || S.mode !== 'online' || S.isHost || myPlayer() !== SPECTATOR
      || S.moves.length < FFW_MIN || lessMotion()) return false;
    const now = replay(S);
    if (!now || game.result(now)) return false;
    ffwSeen.add(key);
    if (ffwSeen.size > 50) ffwSeen.delete(ffwSeen.values().next().value);
    const step = Math.max(30, Math.min(FFW_STEP_MS, FFW_TOTAL_MS / S.moves.length));
    ffw = { key, k: 0, timer: null };
    const f = ffw;
    f.timer = setInterval(() => {
      // 部屋を出た（S が無い）ときは早送りも捨てる。残すと、同じ対局へ入り直したときに止まったままの早送りが出ていた（2026-11-16 の Codex の点検）
      if (ffw !== f || !S) { clearInterval(f.timer); if (ffw === f) ffw = null; return; }
      f.k += 1;
      if (f.k >= S.moves.length) ffwStop(true); else render();
    }, step);
    el('board').addEventListener('pointerdown', ffwSkip, { once: true });
  }
  const k = Math.min(ffw.k, S.moves.length);
  const view = replay({ ...S, moves: S.moves.slice(0, k) });
  if (!view) { ffwStop(false); return false; }
  el('status').innerHTML = `<div class="status-main">ここまでの流れ</div><div class="status-sub">${k}手目 / ${S.moves.length}手</div><div class="ffw-bar"><i style="width:${(k / S.moves.length * 100).toFixed(1)}%"></i></div>`;
  game.render(el('board'), view, { canMove: false, onMove: () => {}, fresh: false, ...watchView(game), view: boardView(game), names: boardNames() });
  const skip = makeButton('⏭ 今の盤へ', ffwSkip, 'secondary');
  // 1手ごとに作り直すので、マウスは押した瞬間に受ける（離すのを待つと消える）。指は離したとき（押した瞬間に消すと、同じ所に出たボタンを離したときに押してしまう）
  skip.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) ffwSkip(e); });
  ctl().append(skip);
  return true;
}
function ffwStop(draw, skipped = false) {
  if (!ffw) return;
  clearInterval(ffw.timer);
  ffw = null;
  el('board').removeEventListener('pointerdown', ffwSkip);
  if (!draw) return;
  // 「ここまでの流れ」の小さい欄が名前の札と状態の欄に戻ると、下の盤が 200〜300px 下へ跳ぶので、伸びた分だけページを送って、見ていた盤を同じ高さに残す（2027-01-02）。
  // 自分で画面を動かしている間（飛ばすのに触れたのは別）と、遊び方・メニュー・小窓を見ている間は送らない。早送りの間に決着していたら、見出しが画面の上へ隠れるので送らない
  const busy = (!skipped && (touching || Date.now() - scrolledAt < BOARD_IDLE_MS)) || reading() || topPop();
  const at = () => el('board').getBoundingClientRect().top;
  const was = at();
  render();
  queueMicrotask(() => { // CPU の顔の絵は描き直しのすぐあとに入り（faceText）、順番の帯の段が増えることがあるので、入ってから測る
    const d = at() - was;
    if (!busy && !resultUp && Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' });
  });
}
function ffwSkip(e) {
  e?.preventDefault?.();
  ffwStop(true, true);
}

/* ---------- 対局のふりかえり（2026-10-06 本人の決定）: 盤のゲームが終わったあと、最初から1手ずつ見返せる ---------- */
// Claude の判断: 見ている所は各自の端末だけ（ほかの人とは合わせない。S.review = { key: どの対局か, k: 何手目まで }。保存しない）。
// → 2026-11-16 から感想戦（下の goReview）: オンラインではホストが動かした所に全員の画面が合わせて動く。
// 途中の局面は手の一覧の先頭 k 手を当て直して作る（replay）。見ている間は盤を押せない。最後の手まで進めると、いつもの終わりの画面に戻る。
// カードゲームは出さない（伏せた札が見えてしまうため）。
const reviewKey = () => `${S.gameId}:${S.round}:${S.seed}`;
const reviewing = () => S.review?.key === reviewKey() && S.review.k < S.moves.length;

// 途中の局面を描く。描いたら true
function renderReview(game) {
  if (!reviewing()) return false;
  const k = S.review.k;
  const view = replay({ ...S, moves: S.moves.slice(0, k) });
  if (!view) { S.review = null; return false; }
  const extra = game.info?.(view);
  el('status').innerHTML = `<div class="status-main">ふりかえり</div><div class="status-sub">${k}手目 / ${S.moves.length}手${k ? '' : '（始めの局面）'}</div>`
    + (extra ? `<div class="status-sub">${extra}</div>` : '') + judgeTurnNote(game, k);
  const chart = judgeChart(game, k); // ふりかえりの分かれ目（2026-11-12）
  if (chart) el('status').append(chart);
  game.render(el('board'), view, { canMove: false, onMove: () => {}, fresh: false, me: myPlayer(), view: boardView(game), names: boardNames() });
  for (const e of el('board').querySelectorAll('.keep-room')) e.remove(); // 自分の番だけのボタンの場所は、見返すときは要らない
  appendReview(game);
  if (S.mode === 'online' && againNeed().length) { appendAgain(); checkAgain(); } // 結果の画面と同じく全員の OK で（2026-12-23 の点検）
  else ctl().append(makeButton('もう一回', () => afterAd(rematch)));
  openMenu();
  appendReactions();
  appendFlip(game);
  if (S.mode === 'online' && S.isHost) menuCtl().append(makeButton('メンバーを変える', () => newRound(S.gameId, { lobby: true }), 'secondary'));
  if (S.mode === 'online' && S.isHost) menuCtl().append(gameSelect());
  appendMemberPanel();
  closeMenu();
  return true;
}

// ふりかえりのボタン（見ていないときは「ふりかえり」1つだけ）
function appendReview() {
  const n = S.moves.length;
  if (!n) return;
  const go = (k) => goReview(k);
  if (!reviewing()) {
    ctl().append(makeButton('ふりかえり（最初から見る）', () => go(0), 'secondary'));
    const turn = judgeTurn(GAMES[S.gameId]); // ふりかえりの分かれ目（2026-11-12）
    if (turn !== null) ctl().append(makeButton('★ 分かれ目へ', () => go(turn), 'secondary')); // 最後の手が分かれ目のときも出す（2026-11-12 の Codex の点検）
    if (followable()) ctl().append(makeButton('👥 ホストに合わせる', followHost, 'ghost small'));
    return;
  }
  const k = S.review.k;
  const bar = document.createElement('div');
  bar.className = 'review-bar';
  const b = (text, label, to, off) => { const x = makeButton(text, () => go(to), 'secondary small'); x.disabled = off; x.setAttribute('aria-label', label); return x; };
  bar.append(
    b('⏮', '最初の局面へ', 0, k === 0),
    b('◀', '1手戻る', k - 1, k === 0),
    b('▶', '1手進む', k + 1, false),
    b('⏭ 終わり', '終わりの局面へ', n, false),
  );
  ctl().append(bar);
  const turn = judgeTurn(GAMES[S.gameId]);
  if (turn !== null && k !== turn) ctl().append(makeButton('★ 分かれ目へ', () => go(turn), 'ghost small'));
  if (followable()) ctl().append(makeButton('👥 ホストに合わせる', followHost, 'ghost small'));
}

/* ---------- 感想戦（2026-11-16 本人の選択。room.md「UI・UX の7回目」） ---------- */
// オンラインの盤のゲームのふりかえりで、ホストが手を進める・戻すと、全員の画面も同じ手に動く（送りっぱなしの合図 review。ホストからだけ受け付ける）。
// ゲストが自分でふりかえりのボタンを押したら、その対局の間は自分で見る形になり（S.reviewOwn。送らない）、「👥 ホストに合わせる」で戻れる。
// Claude の判断: 見本の「自分で見る」ボタンは置かず、ゲストが自分で動かしたら自分で見る形に切り替える（ボタンを増やさないため）。
// ホストが「ふりかえり」を押していない間は、ゲストは今までどおり自分で見られる。あとから入った人には、ホストが次に動かしたときから合う
function goReview(k) {
  const n = S.moves.length;
  S.review = { key: reviewKey(), k: Math.max(0, Math.min(n, k)) };
  if (S.mode === 'online' && S.isHost) send({ type: 'review', key: S.review.key, k: S.review.k });
  else if (S.mode === 'online') S.reviewOwn = S.review.key;
  render();
}
const followable = () => S.mode === 'online' && !S.isHost && S.reviewOwn === reviewKey() && S.hostReview?.key === reviewKey()
  && S.hostReview.k !== (S.review?.key === reviewKey() ? S.review.k : S.moves.length);
function followHost() {
  S.reviewOwn = null;
  if (S.hostReview?.key === reviewKey()) S.review = { ...S.hostReview };
  render();
}
function setHostReview(r) {
  S.hostReview = r ? { key: r.key, k: r.k } : null;
  if (againHeld()) S.againSeen = {}; // 待合室を見ている間に止まったときも、見終わったときから数え直す
}
function onReviewMsg(msg) {
  if (S.isHost || msg.from !== S.members[0] || typeof msg.key !== 'string' || msg.key !== reviewKey()) return;
  if (!Number.isInteger(msg.k) || msg.k < 0 || msg.k > S.moves.length || GAMES[S.gameId]?.multi) return;
  setHostReview(msg);
  if (S.reviewOwn !== msg.key) S.review = { key: msg.key, k: msg.k };
  render();
}

/* ---------- 形勢（2026-11-12 本人の選択。room.md「UI・UX の5回目」の「形勢の帯」「ふりかえりの分かれ目」） ---------- */
// ゲームの judge(局面) → 席 0 から見た優勢の度合い −100〜100（util.js の boardJudge）。2人の盤のゲームで、judge を持つものだけ。
// Claude の判断: 数は各端末で数える（送らない。読みに Math.random を使わないので、同じ局面ならどの端末でも同じ数）。
// 同じ対局の k 手目の数は覚えておき、描き直しのたびに読み直さない（待った・1手戻すで手が減ったら覚えた数を捨てる）。
const judgeMemo = { key: null, len: 0, at: new Map() };
function judgeSeries(game) {
  if (!game?.judge || game.multi || game.live || boardSeats(S.gameId, S.rules) !== 2) return null;
  const key = `${reviewKey()}:${S.undo ?? 0}`;
  if (judgeMemo.key !== key || S.moves.length < judgeMemo.len) { judgeMemo.key = key; judgeMemo.at = new Map(); }
  judgeMemo.len = S.moves.length;
  const n = S.moves.length;
  if (judgeMemo.at.size < n + 1) {
    const val = (st) => { let v = null; try { v = game.judge(st); } catch { v = null; } return Number.isFinite(v) ? Math.max(-100, Math.min(100, Math.round(v))) : null; };
    const first = replay({ ...S, moves: [] });
    if (!first) return null;
    if (!judgeMemo.at.has(0)) judgeMemo.at.set(0, val(first));
    replay(S, (before, after, m, i) => { if (!judgeMemo.at.has(i + 1)) judgeMemo.at.set(i + 1, val(after)); });
  }
  return Array.from({ length: n + 1 }, (_, k) => judgeMemo.at.get(k) ?? null);
}
// 分かれ目 = 1つ前からの形勢の動きがいちばん大きい手（何手目か）。動きが小さい（20 未満）ときは無し
function judgeTurn(game) {
  const s = judgeSeries(game);
  if (!s) return null;
  let best = null;
  let size = 19;
  for (let k = 1; k < s.length; k++) {
    if (s[k] === null || s[k - 1] === null || S.moves[k - 1]?.give === true) continue; // 参りましたの手は分かれ目にしない（形勢が一気に動くだけなので）
    const d = Math.abs(s[k] - s[k - 1]);
    if (d > size) { size = d; best = k; }
  }
  return best;
}
const judgeWord = (game, v) => {
  const a = Math.abs(v);
  if (a < 10) return '互角';
  const who = seatMark(game, v > 0 ? 0 : 1);
  return `${who} ${a < 40 ? 'やや有利' : a < 90 ? '有利' : '勝ちそう'}`;
};
// 形勢の帯を出すか: 観戦の人だけ（対局している人にはヒントになるため）。
// ただし形勢を見ても手が変わらない対戦（本人の言葉は「形勢がヒントにならない対戦」）では対局している人にも出す。ゲームの judgeOpen(局面) が true のとき（いまのゲームには無い）
function judgeBarShown(game, st) {
  if (S.mode !== 'online' || !S.order || !game.judge || game.multi) return false;
  return myPlayer() === SPECTATOR || game.judgeOpen?.(st) === true;
}
let judgeShown = { key: null, v: 0 }; // 帯の前の長さ（新しい長さへ動かして見せる）
function judgeBar(game, st) {
  if (!judgeBarShown(game, st)) return null;
  const s = judgeSeries(game);
  let v = s?.[S.moves.length];
  // まだ数えられないが、決着までに数えられるようになる局面（ゲームの judgeLate）では、見えない帯で場所だけ取る（2027-01-02。途中で帯が出た瞬間に、盤が 39〜45px 下がった）
  const idle = (v === null || v === undefined) && game.judgeLate?.(st) === true;
  if (idle) v = 0;
  if (v === null || v === undefined) return null;
  const key = reviewKey();
  const from = judgeShown.key === key ? judgeShown.v : 0;
  judgeShown = { key, v };
  const d = document.createElement('div');
  d.className = 'judge-bar';
  judgeColors(d);
  d.setAttribute('role', 'img');
  d.setAttribute('aria-label', `形勢: ${judgeWord(game, v).replace(/<[^>]+>/g, '')}`);
  const name = (p) => `<span class="pl p${col(p)}">${game.players[col(p)]} ${esc(nameOf(roundOrder()[p]))}</span>`;
  d.innerHTML = `<div class="jb-lab">${name(0)}<span class="jb-mid">形勢: ${judgeWord(game, v)}</span>${name(1)}</div><div class="jb-track"><div class="jb-fill" style="width:${50 + from / 2}%"></div></div>`;
  if (from !== v) requestAnimationFrame(() => requestAnimationFrame(() => { const f = d.querySelector('.jb-fill'); if (f) f.style.width = `${50 + v / 2}%`; }));
  else d.querySelector('.jb-fill').style.width = `${50 + v / 2}%`;
  if (idle) { d.classList.add('idle'); d.removeAttribute('role'); d.removeAttribute('aria-label'); d.setAttribute('aria-hidden', 'true'); }
  return d;
}
// 形勢の帯と線の色を、名前と同じく席の色の直し（col）に合わせる（続けて遊ぶ間に先手と後手が入れ替わった対局で、色と名前が逆にならないように。2026-11-13 Codex の点検）
function judgeColors(e) {
  e.style.setProperty('--jb0', `var(--p${col(0)})`);
  e.style.setProperty('--jb1', `var(--p${col(1)})`);
}
// ふりかえりの上の形勢の線。k = いま見ている手。押すとその手へ飛ぶ
function judgeChart(game, k) {
  const s = judgeSeries(game);
  if (!s || s.filter((v) => v !== null).length < 2) return null;
  const turn = judgeTurn(game);
  const W = 320;
  const H = 84;
  const pad = 8;
  const n = Math.max(1, s.length - 1);
  const x = (i) => pad + ((W - pad * 2) * i) / n;
  const y = (v) => H / 2 - (v / 100) * (H / 2 - 8);
  const pts = s.map((v, i) => (v === null ? null : [x(i), y(v)]));
  const line = pts.filter(Boolean).map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ');
  const area = (sign) => {
    const p = pts.map((q, i) => (q ? [q[0], y(sign > 0 ? Math.max(s[i], 0) : Math.min(s[i], 0))] : null)).filter(Boolean);
    return `M${p[0][0].toFixed(1)},${y(0)} ` + p.map(([a, b]) => `L${a.toFixed(1)},${b.toFixed(1)}`).join(' ') + ` L${p.at(-1)[0].toFixed(1)},${y(0)} Z`;
  };
  const box = document.createElement('div');
  box.className = 'judge-chart';
  judgeColors(box);
  const star = turn !== null && s[turn] !== null
    ? `<circle class="jc-turn" cx="${x(turn).toFixed(1)}" cy="${y(s[turn]).toFixed(1)}" r="5"></circle><text class="jc-star" x="${x(turn).toFixed(1)}" y="${(y(s[turn]) + (s[turn] > 0 ? 16 : -9)).toFixed(1)}" text-anchor="middle">★</text>` : '';
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="形勢の移り変わり${turn !== null ? `。${turn}手目が分かれ目` : ''}">
    <path class="jc-p0" d="${area(1)}"></path><path class="jc-p1" d="${area(-1)}"></path>
    <line class="jc-zero" x1="${pad}" x2="${W - pad}" y1="${y(0)}" y2="${y(0)}"></line>
    <polyline class="jc-line" points="${line}"></polyline>
    <line class="jc-now" x1="${x(k).toFixed(1)}" x2="${x(k).toFixed(1)}" y1="2" y2="${H - 2}"></line>${star}
  </svg><div class="jc-lab"><span>${seatMark(game, 0)} 優勢 ↑</span><span>↓ ${seatMark(game, 1)} 優勢</span></div>`;
  box.querySelector('svg').addEventListener('click', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width * W - pad) / ((W - pad * 2) / n));
    goReview(Math.max(0, Math.min(s.length - 1, i)));
  });
  return box;
}
// 分かれ目の手を見ているときの一言（その手を打った人）
function judgeTurnNote(game, k) {
  if (k === 0 || judgeTurn(game) !== k) return '';
  const before = replay({ ...S, moves: S.moves.slice(0, k - 1) });
  const p = before ? game.turn(before) : null;
  return `<div class="status-sub jc-note">★ 分かれ目: ${Number.isInteger(p) && game.players[p] ? `${seatMark(game, p)}の` : ''}この手で形勢が大きく動きました</div>`;
}

/* ---------- 結果に名場面（2026-11-12 本人の選択。room.md「UI・UX の5回目」）: 決着のあと、対局した人1人につき1行ずつ、その人の名場面を出す ---------- */
// ゲームの scenes(steps, 席の数) → 席ごとの一言（文字。名前は付けない）| null。steps = [{ before, after, move }]（手の一覧を最初から当て直したもの）。
// Claude の判断: scenes の無い盤のゲームは、考えた時間（tickClock の S.clock）から「いちばん長く考えた手」（3秒以上のときだけ。CPU の席は出さない）。
// 出せる人が1人もいなければ出さない。同じ対局の結果では作り直さない。判子のあとに1行ずつ出す（style.css の .scenes。2回目からの描き直しでは動かさない。動きを減らす設定ではすぐ）
let sceneMemo = { key: null, lines: null, shown: false, at: 0, hold: 0 }; // hold = 判子を待たせた ms（render の --hold。描き直した箱にも写す）
function thinkScenes(n) {
  const c = S.clock;
  if (!c || c.key !== S.gameId + ':' + S.round) return null;
  const best = Array.from({ length: n }, () => ({ ms: 0, k: 0 }));
  c.log.forEach(([who, ms], i) => { if (best[who] && ms > best[who].ms) best[who] = { ms, k: i + 1 }; });
  return best.map((b, p) => (b.ms >= 3000 && !isCpu(roundOrder()[p]) ? `いちばん長く考えた手 ${Math.round(b.ms / 1000)}秒（${b.k}手目）` : null));
}
function appendScenes(game, st, res, status) {
  if (game.live) return;
  const key = `${resultKey()}:${S.moves.length}`;
  if (sceneMemo.key !== key) {
    const n = game.multi ? S.order?.length ?? 0 : boardSeats(S.gameId, S.rules);
    let lines = null;
    if (game.scenes) {
      const steps = [];
      replay(S, (before, after, move) => steps.push({ before, after, move }));
      try { lines = game.scenes(steps, n); } catch { lines = null; }
    }
    if (!Array.isArray(lines) && !game.multi) lines = thinkScenes(n);
    sceneMemo = { key, lines: Array.isArray(lines) ? lines.slice(0, n) : null, shown: false, at: 0, hold: endLeft() };
  }
  const lines = sceneMemo.lines;
  if (!lines?.some((t) => typeof t === 'string' && t)) return;
  const me = myPlayer();
  const who = (p) => {
    if (game.multi) return esc(p === me ? 'あなた' : nameOf(S.order[p]));
    const mark = game.players?.[p] ? `${seatMark(game, p)} ` : '';
    if (S.mode !== 'online') return mark.trim();
    return mark + esc(p === me ? 'あなた' : nameOf(roundOrder()[p]));
  };
  const box = document.createElement('div');
  // 描き直しでは、最初に出した時刻からの続きで動かす（--past。前は描き直すと動きを止めてすぐ出し、決着の盤を残したときに判子より先に出た。2026-12-15 の Codex の点検）
  if (!sceneMemo.shown) sceneMemo.at = Date.now();
  box.className = 'scenes' + (lessMotion() ? ' still' : '');
  box.style.setProperty('--past', `${Date.now() - sceneMemo.at}ms`);
  // 判子を待たせた分（決め手のスロー・数え上げ）も写す（前は最初の箱にだけ付き、ゲストが決着の手を打ったあとホストの知らせで描き直すと、判子より 0.3秒ほど先に出た。2026-12-21 に画面に出さないブラウザで見つけた）
  if (sceneMemo.hold) box.style.setProperty('--hold', `${sceneMemo.hold}ms`);
  let i = 0;
  lines.forEach((t, p) => {
    if (typeof t !== 'string' || !t) return;
    const row = document.createElement('div');
    row.className = 'scene';
    row.style.setProperty('--i', i++);
    row.innerHTML = `<span class="sc-who">${who(p)}</span><span class="sc-txt"></span>`;
    row.querySelector('.sc-txt').textContent = t;
    box.append(row);
  });
  sceneMemo.shown = true;
  status.append(box);
}

/* ---------- 盤の上の足あと（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 3〜4人の盤で、1周ぶんの手のマスに小さな番号を付け、古い手ほど薄くする ---------- */
// 手の一覧を当て直して、局面の last（置いたマスの番号）が変わった手を集め、最後の「席の数」ぶんを渡す（o.feet[マス] = { n, age }。描くのはゲームの util.js の footMark）。
// Claude の判断: 置いたマスを局面の last で持つ盤のゲーム（マルバツ・四目並べ・リバーシ・五目並べ）だけ。番号は古い順に1から（いちばん新しい手が席の数）。
// 決着したあとも出したまま（最後の1周を見返せるように）。手の一覧の長さが同じ間は数え直さない
let feetMemo = { key: null, feet: null };
function feetNow(game) {
  const n = boardSeats(S.gameId, S.rules);
  if (game.multi || n < 3) return null;
  const key = `${resultKey()}:${S.undo ?? 0}:${S.moves.length}`;
  if (feetMemo.key === key) return feetMemo.feet;
  const list = [];
  replay(S, (a, b) => { if (Number.isInteger(b?.last) && (b.last !== a?.last || b.n !== a?.n)) list.push(b.last); });
  const tail = list.slice(-n);
  const feet = {};
  tail.forEach((i, k) => { feet[i] = { n: k + 1, age: tail.length - 1 - k }; });
  feetMemo = { key, feet: tail.length ? feet : null };
  return feetMemo.feet;
}

/* ---------- 点の移り変わりの線（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 点を回ごとに持つゲームの結果の画面に、点の動きを小さな折れ線で出す ---------- */
// 点はゲームの trail(局面)（席ごとの数の一覧）か、無ければ局面の scores・points・chips のどれか（TRAIL_KEYS。数の一覧のときだけ）。
// Claude の判断: 手の一覧を最初から当て直し、点が変わった手ごとに1つの区切りにする（回の切れ目をゲームごとに知らなくても、点の入る回ごとに1つずつ並ぶ）。
// 区切りが3つ以上（はじめ＋2回以上点が動いた）のときだけ出す。手札やパーティーのゲーム（multi）だけ（盤のゲームには形勢の線がある）。対局の途中には出さない。
// 同じ対局の結果では作り直さない。線を引く動きは最初に出してから1回だけ（動きを減らす設定の端末では引き終わった形）。席の色は party.js の SEAT_COLORS（点数の札と同じ）
const TRAIL_KEYS = ['scores', 'points', 'chips'];
const TRAIL_MS = 2200; // 線を引き終わるまで（style.css の tr-draw。1秒待って1.2秒で引く）
let trailMemo = { key: null, rows: null, at: null }; // at = 最初に出した時刻（引いている間に描き直されたら続きから引く。2026-12-23。前は描き直しで、引き終わった形へ飛んでいた）
function trailLater(ms) {
  if (trailMemo.at === null) return;
  trailMemo.at = Date.now() + ms;
  document.querySelector('#status > .trail > .trail-svg')?.style.setProperty('--tt', `${ms}ms`);
}
function trailOf(game, st) {
  const v = game.trail ? game.trail(st) : TRAIL_KEYS.map((k) => st?.[k]).find((a) => Array.isArray(a) && a.length >= 2 && a.every((x) => typeof x === 'number' && Number.isFinite(x)));
  return Array.isArray(v) ? v.slice() : null;
}
function appendTrail(game, status) {
  if (!game.multi || game.live) return;
  const key = `${resultKey()}:${S.moves.length}`;
  if (trailMemo.key !== key) {
    const rows = [];
    try {
      replay(S, (before, after) => {
        if (!rows.length) { const a = trailOf(game, before); if (a) rows.push(a); }
        const b = trailOf(game, after);
        if (b && rows.length && b.length === rows[0].length && b.some((v, i) => v !== rows.at(-1)[i])) rows.push(b);
      });
    } catch { rows.length = 0; }
    trailMemo = { key, rows, at: null };
  }
  const rows = trailMemo.rows;
  if (!rows || rows.length < 3) return;
  const n = rows[0].length;
  const W = 320, H = 120, L = 34, R = 86, T = 10, B = 10;
  const all = rows.flat();
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi === lo) hi = lo + 1;
  const X = (k) => L + ((W - L - R) * k) / (rows.length - 1);
  const Y = (v) => T + ((H - T - B) * (hi - v)) / (hi - lo);
  const me = myPlayer();
  const name = (p) => (p === me ? 'あなた' : nameOf(S.order?.[p]) || `${p + 1}番`);
  // 名前は線の右端に。近い名前は 12px ずつ離す
  const ends = rows.at(-1).map((v, p) => ({ p, y: Y(v) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 12);
  trailMemo.at ??= Date.now() + endLeft();
  const gone = Date.now() - trailMemo.at;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${Math.max(H, (ends.at(-1)?.y ?? 0) + 8)}`);
  svg.setAttribute('class', 'trail-svg' + (gone >= TRAIL_MS || lessMotion() ? ' still' : ''));
  svg.style.setProperty('--tt', `${-gone}ms`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', '点の移り変わり');
  const add = (tag, attrs, text) => {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, typeof v === 'number' ? v.toFixed(1) : v);
    if (text !== undefined) e.textContent = text;
    svg.append(e);
    return e;
  };
  for (const v of lo < 0 && hi > 0 ? [hi, 0, lo] : [hi, lo]) {
    add('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'tr-grid' });
    add('text', { x: L - 6, y: Y(v) + 4, 'text-anchor': 'end', class: 'tr-num' }, String(Math.round(v)));
  }
  for (let p = 0; p < n; p++) {
    const d = rows.map((r, k) => `${k ? 'L' : 'M'}${X(k).toFixed(1)},${Y(r[p]).toFixed(1)}`).join(' ');
    const c = SEAT_COLORS[p % SEAT_COLORS.length];
    add('path', { d, class: 'tr-line' + (p === me ? ' me' : ''), stroke: c, pathLength: 100 });
  }
  // 名前の横の丸は名前と同じ高さに置き、線の終わりとずれたら縦につなぐ（線の終わりに置くと、点が近い・同じ人がいて名前だけ下へずれたとき、横の丸がほかの人の色になった。2027-01-01）
  const endX = X(rows.length - 1), colorOf = (p) => SEAT_COLORS[p % SEAT_COLORS.length];
  for (const { p, y } of ends) add('path', { d: `M${endX.toFixed(1)},${Y(rows.at(-1)[p]).toFixed(1)}V${y.toFixed(1)}`, stroke: colorOf(p), 'stroke-width': 2.2 });
  for (const { p, y } of ends) add('circle', { cx: endX, cy: y, r: 3.5, fill: colorOf(p), class: 'tr-end' });
  for (const { p, y } of ends) add('text', { x: W - R + 7, y: y + 4, class: 'tr-name', fill: SEAT_COLORS[p % SEAT_COLORS.length] }, `${[...name(p)].slice(0, 6).join('')} ${rows.at(-1)[p]}`); // 長い名前は6文字で切る
  const box = document.createElement('div');
  box.className = 'trail';
  box.append(svg);
  status.append(box);
}

/* ---------- 参りました（2026-11-12 本人の選択。room.md「UI・UX の5回目」）: 2人で打つ盤のゲームのオンラインで、自分の番に負けを認めて終われる ---------- */
// 手は { give: true }（util.js の withGiveUp。index.js の GIVE_UP のゲーム）。押せるのは自分の番だけ（将棋の投了と同じ。Claude の判断）。確かめの窓を1回出す
function appendGiveUp(game, canMoveNow) {
  if (!game.giveUp || S.mode !== 'online' || !canMoveNow || boardSeats(S.gameId, S.rules) !== 2) return;
  ctl().append(makeButton('🏳 参りました', async () => {
    const mark = roomMark();
    if (!(await askYesNo({ title: '参りましたにしますか？', say: '相手の勝ちになります', yes: '参りました', no: '続ける', warn: true })) || !sameRoom(mark)) return;
    onBoardMove({ give: true });
  }, 'ghost small'));
}

/* ---------- 勝敗予想（2026-10-06 本人の決定）は 2026-11-16 本人の依頼「勝者の予想を廃止」でやめた（room.md）。古い版の端末が送る pred は受け取っても何もしない ---------- */

/* ---------- 勝った人に紙吹雪（2026-10-06 本人の決定） ---------- */
// 対局が決着した手が届いたとき、勝ちの音を鳴らす画面（勝った人・観戦・同じ画面の対局。sound.js の endSound）に3秒ほど降らせる。
// 動きを減らす設定の端末では出さない。画面を押すじゃまをしないよう pointer-events は切る。
const CONFETTI_COLORS = ['#e04b3c', '#f4c430', '#3a9d55', '#2f6fb3', '#8a4fc0', '#ff8fb1'];
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 70; i++) {
    const p = document.createElement('i');
    p.style.left = `${Math.random() * 100}%`;
    p.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    p.style.animationDelay = `${Math.random() * 0.6}s`;
    p.style.animationDuration = `${1.8 + Math.random() * 1.2}s`;
    p.style.setProperty('--dx', `${(Math.random() - 0.5) * 160}px`);
    p.style.setProperty('--rot', `${(Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540)}deg`);
    box.append(p);
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 3600);
}

/* ---------- 演出（2026-11-06 の UI・演出・アニメーションの案。本人が決めたことは room.md の「演出・アニメーション」） ---------- */
// どれも1秒前後で消え、画面のどこかを押せばすぐ消える。演出そのものは押せない（pointer-events: none）ので、押した所の操作もそのまま効く。
// 動きを減らす設定の端末では出さない（同じ中身は状態の欄に字で出ている）。画面の端からはみ出す帯も横スクロールを生まないよう、.fx-clip で切る。
function lessMotion() { return matchMedia('(prefers-reduced-motion: reduce)').matches; } // 関数の宣言にしてある（ファイルの上のほうの描き直しからも呼ぶため）
function showFx(node, ms) {
  const clip = document.createElement('div');
  clip.className = 'fx-clip';
  clip.setAttribute('aria-hidden', 'true'); // 中身は状態の欄・読み上げにもあるので、画面の読み上げには重ねない
  clip.append(node);
  document.body.append(clip);
  let gone = false;
  const off = () => {
    if (gone) return;
    gone = true;
    document.removeEventListener('pointerdown', off, true);
    clip.classList.add('out');
    setTimeout(() => clip.remove(), 300);
  };
  document.addEventListener('pointerdown', off, true);
  setTimeout(off, ms);
  return off;
}
const SHAKE_KF = [{ transform: 'none' }, { transform: 'translate(-4px, 2px)' }, { transform: 'translate(4px, -2px)' }, { transform: 'translate(-2px, 1px)' }, { transform: 'none' }];

// 決着の判子: 自分が対局した人は「勝ち！」「負け」「引き分け」（3人以上で順位のあるゲームの間の順位は「2位」など）。
// 勝ち負けは勝ちの音と同じ見方（sound.js の endSound）。観戦の人と同じ画面の対局は「○○の勝ち！」。判子は傾けない（2026-11-06 本人の指示）。
// エアホッケー・紙相撲（live）はここを通らない。
function stampOf(game, res, me, end) {
  if (me !== null && me >= 0) {
    if (end === 'win') return ['勝ち！', 'win'];
    if (end === 'lose') return ['負け', 'lose'];
    // 席ごとの順位（place）を持つゲームは、それで出す（並んだ1位は「引き分け」。並びの順で「2位」と出さない。2026-12-04 の Codex の点検。ためてビーム・スピード）
    // 勝った人がいる対局でも同じ（同じ回にやられた2人を「3位」「4位」と分けない。2026-12-08 の Codex の点検）
    if (Array.isArray(res.place) && Number.isInteger(res.place[me])) return res.place[me] > 1 ? [`${res.place[me]}位`, 'rank'] : ['引き分け', 'draw'];
    const i = Array.isArray(res.ranking) ? res.ranking.indexOf(me) : -1;
    return i > 0 ? [`${i + 1}位`, 'rank'] : ['引き分け', 'draw'];
  }
  // 名前は { n } で返し、判子の筆の字体にしない（人が打った字は今の字のまま。endStamp）
  const nm = (p) => ({ n: game.multi ? nameOf(S.order[p]) : S.mode === 'local' ? game.players[p] : nameOf(roundOrder()[p]) });
  if (Array.isArray(res.winners)) {
    const w = res.winners;
    if (!w.length) return ['引き分け', 'draw'];
    return [[...(w.length === 2 ? [nm(w[0]), '・', nm(w[1])] : [nm(w[0]), w.length > 2 ? 'たち' : '']), 'の勝ち！'], 'watch'];
  }
  if (res.loser !== null && res.loser !== undefined) return [[nm(res.loser), 'の負け'], 'watch'];
  if (res.draw || res.winner === null || res.winner === undefined) return ['引き分け', 'draw'];
  return [[nm(res.winner), 'の勝ち！'], 'watch'];
}
function endStamp(game, res, me, end, delay, e) {
  if (lessMotion()) return;
  const [text, kind] = stampOf(game, res, me, end);
  const key = timerKey();
  setTimeout(() => {
    if (S?.endFx !== e || timerKey() !== key || reviewing()) return; // 待つ間に決着が消えた・替わった・次の対局へ進んでいた・ふりかえりを見ていたら出さない
    const s = document.createElement('div');
    s.className = 'end-stamp ' + kind;
    for (const x of [text].flat()) { // 名前は外から来た文字なので textContent
      if (typeof x === 'string') s.append(x);
      else { const b = document.createElement('span'); b.className = 'nm'; b.textContent = x.n; s.append(b); }
    }
    e.off = showFx(s, 1700);
    if (kind === 'win') setTimeout(() => el('board')?.animate(SHAKE_KF, { duration: 320 }), 200);
  }, delay);
}

// 決め手のスロー（2026-11-10 本人の選択。room.md「演出・アニメーションの3回目」）: 盤のゲームで勝負が決まった手が新しく届いたとき、
// まわりを暗くして盤をその手へ少し寄せ、石がゆっくり落ちて盤が小さく揺れ、一拍おいてから線（util.js の lineHold）と判子・勝ち負けの音を出す。
// どこかを押すとすぐ最後まで飛ばす。寄せる先はゲームが最後の手の物に付ける data-last（"still" は寄せるだけで落とさない。駒が滑ってくる将棋・はさみ将棋、
// 列を落ちてくる四目並べ・立体四目並べ）。Claude の判断: 付けたのはマルバツ・四目並べ・立体四目並べ・リバーシ・五目並べ・はさみ将棋・将棋
// （点と線・マンカラ・海戦ゲームは決め手が1つの石でないので付けない）。
// 2026-11-22 本人の依頼（「決まった手が中央になるようにズームする、画面もその手が中央になるように移動させる」）: 前は手を中心に 1.04 倍しただけだったのを、
//   画面をその手が縦のまんなかに来るまでスクロールし（ページの端で足りない分と横は盤を動かして）、その手を盤のまんなかへ寄せて SLOW_ZOOM 倍にする。
//   はみ出した所は main の外へ出さない（main.slow-zoom の overflow: clip。横にスクロールできるようにならないように）。戻すときに盤は元の位置へ戻すが、スクロールはそのまま（その手が見える所）。
//   横は画面のまんなかでなく盤のまんなか（スマホを横にしたときは盤が左の列にあるため。縦の画面では同じ所）。
// 盤は描き直しで作り直されるので、途中で描き直されたら石の動きはそこで終わる（寄せと暗さは盤の入れ物と body に付けてあるので残る）
const SLOW_GAMES = new Set(['tictactoe', 'connect4', 'cube4', 'reversi', 'gomoku', 'hasami', 'omosa', 'utsuri', 'yajirushi', 'sukumi', 'katamuki', 'shogi']);
const SLOW_ZOOM = 1.3; // 決め手へ寄せる倍率（2026-11-22。本人に見本の絵で選んでもらう）
const SLOW_LAND = 560; // 石が着くまで
const SLOW_LINE = 900; // 線を引き始めるまで（winLine のいつもの 160ms を含む）
const SLOW_HOLD = 1250; // 勝ち負けの音・判子まで
let slowNow = null; // 決め手のスローの途中 { key, jobs, clean }
function slowWanted(game, prevLen, res) {
  if (game.multi || game.live || !SLOW_GAMES.has(game.id) || lessMotion() || S.moves.at(-1)?.give === true) return false; // 参りましたは盤が動かない
  if (!winnersOf(res).length) return false; // 引き分けでは出さない（2026-11-16 本人の依頼。room.md）
  const before = replay({ ...S, moves: S.moves.slice(0, prevLen) });
  return !!before && !game.result(before);
}
function slowFinish(board) {
  slowSkip();
  const target = board.querySelector('[data-last]');
  const r = target?.getBoundingClientRect();
  // 大きさは動きの変形を除いた幅（offsetWidth。SVG の物には無いので見た目の幅）で測る。色うつり四目の色が変わる駒は rotateY(90deg) から回り始めるので、
  // 描いた直後の見た目の幅が 0 になり、色が変わる駒で決めたときスローが出なかった（2026-12-09 に画面に出さないブラウザで見つけた）。真ん中の位置は回しても変わらない
  const w = target?.offsetWidth || r?.width || 0;
  if (!r || !w) return 0;
  const dim = document.createElement('div');
  dim.className = 'slow-dim';
  dim.setAttribute('aria-hidden', 'true');
  dim.style.setProperty('--r', Math.max(34, w * 1.2 * SLOW_ZOOM).toFixed(0) + 'px');
  const shell = board.closest('main');
  // 決め手の場所は、石が落ちる動きを付ける前に盤の中の位置として測っておく（動きの途中で測ると、浮いている分だけ真ん中がずれた）
  const br0 = board.getBoundingClientRect();
  const ox = r.left + r.width / 2 - br0.left;
  const oy = r.top + r.height / 2 - br0.top;
  // 寄せるのは描き直しが済んでから（render の途中はページの長さを固定しているので、スクロールできる幅をそこで測らない。CLAUDE.md の「描き直しの途中で測らない」）
  const zoom = () => {
    if (s.cleaned || !board.isConnected) return;
    const br = board.getBoundingClientRect();
    const cx = br.left + ox;
    const cy = br.top + oy;
    const midY = window.innerHeight / 2;
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const toY = Math.min(maxY, Math.max(0, window.scrollY + cy - midY));
    const scrolled = toY - window.scrollY; // 画面を動かせる分。足りない分は盤を動かす
    const dx = br.left + br.width / 2 - cx;
    const dy = midY - (cy - scrolled);
    dim.style.setProperty('--x', (br.left + br.width / 2).toFixed(0) + 'px');
    dim.style.setProperty('--y', midY.toFixed(0) + 'px');
    document.body.append(dim);
    shell?.classList.add('slow-zoom');
    board.style.transformOrigin = `${(cx - br.left).toFixed(0)}px ${(cy - br.top).toFixed(0)}px`;
    board.style.transition = 'transform .45s cubic-bezier(.3, .7, .3, 1)';
    board.style.transform = `translate(${dx.toFixed(0)}px, ${dy.toFixed(0)}px) scale(${SLOW_ZOOM})`;
    if (Math.abs(scrolled) > 1) window.scrollTo({ top: toY, behavior: 'smooth' });
  };
  const drop = target.dataset.last !== 'still';
  let fall = null;
  if (drop) {
    fall = target.animate([
      { transform: 'translateY(-22px) scale(1.6)', opacity: 0 },
      { opacity: 1, offset: 0.6 },
      { transform: 'none', opacity: 1 },
    ], { duration: SLOW_LAND, easing: 'cubic-bezier(.5, 0, .75, 0)', fill: 'backwards' });
  }
  const s = { key: timerKey(), jobs: [] };
  s.clean = () => {
    if (s.cleaned) return;
    s.cleaned = true;
    document.removeEventListener('pointerdown', slowSkip, true);
    dim.classList.add('out');
    setTimeout(() => dim.remove(), 320);
    board.style.transition = 'transform .3s ease';
    board.style.transform = '';
    setTimeout(() => { if (!board.style.transform) { board.style.transition = ''; board.style.transformOrigin = ''; shell?.classList.remove('slow-zoom'); } }, 340);
    if (slowNow === s) slowNow = null;
    try { fall?.finish(); } catch { /* 盤が描き直されて、もう無い */ } // 押して飛ばしたとき、石が落ち続けないように
  };
  slowNow = s;
  setTimeout(zoom, 0);
  document.addEventListener('pointerdown', slowSkip, true);
  if (drop) slowAt(SLOW_LAND, () => board.animate([{ translate: '0 0' }, { translate: '0 2px' }, { translate: '0 -1px' }, { translate: '0 0' }], { duration: 220, easing: 'ease-out' }), false);
  slowAt(SLOW_HOLD, s.clean, true, true);
  crownLater(SLOW_HOLD); // 王冠（addCrown。帯は盤より先に描いてある）も判子と同じころに落とす
  return SLOW_HOLD;
}
// skip = スローを押して飛ばした: もう動き出している（CSS の遅らせる時間は動きの始まりから数える）ので、過ぎた分を足す
function crownLater(ms, skip = false) {
  const wait = (e) => `${ms + (skip ? Number(e.getAnimations({ subtree: true })[0]?.currentTime) || 0 : 0)}ms`;
  crownAt.t = flameFx.t = Date.now() + ms;
  for (const c of document.querySelectorAll('.turn-crown, .turn-smoke')) c.style.animationDelay = wait(c);
  for (const f of document.querySelectorAll('.turn-flame.grow')) f.style.setProperty('--fd', wait(f));
}
// スローを押して飛ばした: 名場面も、ms 後の判子に合わせる（前は飛ばさないときの時刻まで出なかった。2027-01-01）
function sceneLater(ms) {
  if (!sceneMemo.shown) return;
  sceneMemo.hold = Date.now() - sceneMemo.at + ms;
  document.querySelector('#status > .scenes')?.style.setProperty('--hold', `${sceneMemo.hold}ms`);
}
// ms 後に fn。決め手のスローの途中でなければすぐ。skip = 押して飛ばしたときも（すぐ）呼ぶか、always = 次の対局へ進んでいても呼ぶか
function slowAt(ms, fn, skip = true, always = false) {
  const s = slowNow;
  if (!ms || !s) { if (skip) fn(); return; }
  const job = { fn, skip, always, done: false };
  job.t = setTimeout(() => {
    job.done = true;
    if (always || (S && timerKey() === s.key)) fn();
  }, ms);
  s.jobs.push(job);
}
function slowSkip() {
  const s = slowNow;
  if (!s) return;
  slowNow = null;
  finishLine();
  sceneLater(endCallMs);
  crownLater(endCallMs, true); // 一声があれば、そのあとの判子のころ
  showEndText();
  for (const job of s.jobs) {
    if (job.done) continue;
    job.done = true;
    clearTimeout(job.t);
    if (job.skip && (job.always || (S && timerKey() === s.key))) setTimeout(job.fn, 0); // 押した手の pointerdown が、出したばかりの判子をすぐ消さないように
  }
  s.clean();
}

// 点の数字が回る（2026-11-10 本人の選択。room.md「演出・アニメーションの3回目」）: ゲームが data-roll（鍵）と data-v（数）を付けた数字は、
// 前に出した数から変わったら、パッと変えずに数え上がる・数え下がる形で変え、増えた分・減った分（+6・−5）を小さく浮かべる。
// 本人の指示で、数え終わりに数字をふくらませる強調はしない。盤や状態の欄は描き直しのたびに作り直されるので、鍵ごとに数え始めた時刻を覚え、
// 描き直した数字も同じ時刻の値から続ける。鍵は対局ごとに分ける（次の対局の始めの数からは数えない）。data-comma があれば 25,000 のように区切る。
// Claude の判断: 付けたのはリバーシの石の数と麻雀の持ち点（パーティーゲームなどの点数の札は前から「+3」で数え上がる）。数える時間は 0.5秒、区切りのある数は 0.9秒
const rolls = new Map(); // 鍵 → { from, to, t, ms }
let rollRaf = 0;
function rollNums(root) {
  const quiet = lessMotion();
  const now = performance.now();
  for (const e of root.querySelectorAll('[data-roll]')) {
    const v = Number(e.dataset.v);
    if (!Number.isFinite(v)) continue;
    const key = `${timerKey()}:${e.dataset.roll}`;
    const r = rolls.get(key);
    if (!r) { rolls.set(key, { from: v, to: v, t: 0, ms: 0 }); continue; }
    if (r.to !== v) {
      const cur = rollAt(r, now);
      // data-roll-wait（ミリ秒）: 盤の演出（満ち潮の島の「+1」が点へ飛ぶ）が着くまで、前の数のまま待ってから回す（2026-11-30 の UI・UX の15回目）
      const wait = quiet ? 0 : Number(e.dataset.rollWait) || 0;
      Object.assign(r, { from: cur, to: v, t: now + wait, ms: quiet ? 0 : 'comma' in e.dataset ? 900 : 500, d: v - cur, done: quiet });
    }
    if (rollAt(r, now) !== v) {
      e.textContent = rollText(rollAt(r, now), e);
      const age = now - r.t;
      if (age < 1000 && r.d) {
        const d = document.createElement('span');
        d.className = 'roll-d ' + (r.d > 0 ? 'up' : 'dn');
        d.setAttribute('aria-hidden', 'true');
        d.textContent = (r.d > 0 ? '+' : '−') + rollText(Math.abs(r.d), e);
        d.style.animationDelay = `${-age}ms`;
        e.append(d);
      }
    }
  }
  if (rolls.size > 200) rolls.delete(rolls.keys().next().value);
  if (!rollRaf) rollRaf = requestAnimationFrame(rollStep);
}
function rollAt(r, now) {
  if (!r.ms || now - r.t >= r.ms) return r.to;
  if (now < r.t) return r.from; // data-roll-wait で待っている間
  const k = (now - r.t) / r.ms;
  return Math.round(r.from + (r.to - r.from) * (1 - (1 - k) ** 3));
}
const rollText = (x, e) => ('comma' in e.dataset ? (Math.round(x / 100) * 100).toLocaleString() : String(x));
function rollStep() {
  rollRaf = 0;
  const now = performance.now();
  let more = false;
  for (const e of document.querySelectorAll('[data-roll]')) {
    const r = S && rolls.get(`${timerKey()}:${e.dataset.roll}`);
    if (!r || r.done) continue;
    if (Number(e.dataset.v) !== r.to) continue; // ふりかえりで前の局面の数を出している数字は書き換えない
    if (now - r.t >= r.ms) r.done = true; else more = true; // 終わりの数を必ず1回書く（画面が隠れていて間が飛んでも）
    const n = e.firstChild;
    const txt = rollText(rollAt(r, now), e);
    if (n?.nodeType === 3) n.nodeValue = txt; else e.prepend(txt);
  }
  if (more) rollRaf = requestAnimationFrame(rollStep);
}

// 結果の表彰台（2026-11-09）は 2026-11-14 本人の依頼でやめた（判子のあとに台がせり上がる小窓）。

// 自分の番が来たら盤へ戻る（2026-11-18 本人の選択。room.md「UI・UX の9回目」）: オンラインで自分の番になったとき（S.myTurnNow が付いたとき。render が呼ぶ）、
// 下の成績・記録などを見ていて盤が半分も見えていなければ、状態の欄（順番の帯）が画面の上に来る所まですっと戻す。
// 指で画面に触っている・少し前に自分で画面を動かした間は動かさず、指を離してから戻す（そのあいだに番が終わっていたら戻さない）。
// Claude の判断: 文字を打っている・選択欄や小窓を開いている間は戻さない。盤がもう半分以上見えていれば動かさない。秒数は下の数
const BOARD_IDLE_MS = 900; // 自分で画面を動かしてから、これだけたつまで戻さない
let touching = false;
let scrolledAt = 0;
let boardWait = null;
if (typeof window !== 'undefined') {
  const seen = () => { scrolledAt = Date.now(); };
  window.addEventListener('touchstart', (e) => {
    touching = true;
    seen();
    for (const k of ['touchend', 'touchcancel']) e.target.addEventListener(k, up, { passive: true, once: true }); // 触れた要素が描き直しで外れると、離した合図が window に届かない
  }, { passive: true, capture: true });
  window.addEventListener('touchmove', seen, { passive: true, capture: true });
  const up = () => { touching = false; seen(); if (boardWait) { clearTimeout(boardWait); boardWait = setTimeout(backToBoard, BOARD_IDLE_MS); } };
  window.addEventListener('touchend', up, { passive: true, capture: true });
  window.addEventListener('touchcancel', up, { passive: true, capture: true });
  window.addEventListener('wheel', seen, { passive: true, capture: true });
  window.addEventListener('keydown', (e) => { if (['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'End', 'Home', ' '].includes(e.key)) seen(); }, { capture: true });
}
function backToBoard() {
  clearTimeout(boardWait);
  boardWait = null;
  if (!S?.myTurnNow || el('screen-play').hidden) return;
  const idle = Date.now() - scrolledAt;
  if (touching || idle < BOARD_IDLE_MS) { boardWait = setTimeout(backToBoard, touching ? 4000 : BOARD_IDLE_MS - idle + 50); return; }
  if (document.activeElement?.closest?.('input, textarea, select') || document.querySelector('.invite-pop, .profile-pop')) return;
  const status = el('status');
  const board = el('board');
  const b = board.getBoundingClientRect();
  const h = window.innerHeight;
  const seen = Math.min(b.bottom, h) - Math.max(b.top, 0);
  if (!b.height || seen >= Math.min(b.height, h) * 0.5) return;
  const top = window.scrollY + status.getBoundingClientRect().top - 8;
  window.scrollTo({ top: Math.max(0, top), behavior: lessMotion() ? 'auto' : 'smooth' });
}

// あなたのターンの帯: オンラインで TURN_PING_MS より長く待ったあとで自分の番が来たとき（moveSound の「番が来た」の枝。音・読み上げと同じとき）
function turnFx() {
  if (lessMotion()) return;
  const band = document.createElement('div');
  band.className = 'turn-fx';
  const t = document.createElement('span');
  t.textContent = `${myMark() ? myMark() + ' ' : ''}あなたのターン`;
  band.append(t);
  showFx(band, 1400);
}

// 技の名前: 色の帯に大きな字が右から入って左へ抜ける（ゲームの cutin が返す { text, color, flash }）。color は帯の色（CSS の色か linear-gradient）。
// flash = 'invert' なら盤を一瞬白黒反転する（大富豪の革命）。帯が出ている間（cutUntil まで）は、あなたのターンの帯を待たせる（重なると読めない）
let cutUntil = 0;
const END_AFTER_CUT = 1000; // 決着の手で技の名前を出したとき、勝ち負けの音・判子を遅らせる長さ（帯は 1.25秒で抜ける。Claude の判断）
function cutInFx({ text, color, flash }) {
  if (lessMotion()) return;
  const box = document.createElement('div');
  box.className = 'cut-fx';
  box.style.setProperty('--c', color ?? 'var(--accent)');
  const t = document.createElement('span');
  t.textContent = text;
  box.append(t);
  // 前の帯が残っている間に次の技が来たら、前の帯はすぐ消す（麻雀のリーチの直後のロン・ポンなど。同じ場所に字が重なって読めなかった。2026-12-24）
  document.querySelectorAll('.cut-fx').forEach((x) => x.parentElement.remove());
  showFx(box, 1250);
  cutUntil = Date.now() + 1250;
  if (flash === 'invert') el('board')?.animate([{ filter: 'none' }, { filter: 'invert(1) hue-rotate(180deg)', offset: 0.3 }, { filter: 'none' }], { duration: 750 });
}

// 画面の切り替え: 透明から少し持ち上げて出す（画面）・透明から出す（状態の欄・盤・下の段。盤には動きを付けるゲームがあるので位置は動かさない）。
// 長さは測らない（描き直しの途中で長さを読まない決まり）。動きを減らす設定の端末では出さない
const ENTER_KF = [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }];
const FADE_KF = [{ opacity: 0 }, { opacity: 1 }];
function enterFx(nodes, kf) {
  if (lessMotion()) return;
  for (const n of [nodes].flat()) n?.animate(kf, { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
}

// 片付けの動き（2026-11-10 本人の選択。room.md「演出・アニメーションの3回目」）: 決着した盤から同じゲームの次の対局へ進んだとき（もう一回・勝ち残りなど）、
// 前の盤の石や駒の写しを同じ場所に重ね、ばらばらの順で盤の右下に出る箱へ吸いこませる（新しい盤はその下でいつもどおり出る）。1秒ほどで、どこかを押せばすぐ消える。
// 写しは画面に固定した入れ物（盤と同じ class を付け、盤の地・枠は style.css の .clean-fx で消す）に入れるので、途中で描き直しても動きは続く。
// Claude の判断: 盤のゲームだけ（カードゲームは次の対局の始めに札を配る動きがあり、重ねるとごちゃつくため付けない）。3人将棋（盤を SVG で描く）と
// 点と線の線・海戦ゲームの船は CLEAN_SEL に入れていないので片付けない。動かすのは個別の translate・scale（駒の向きの transform を崩さないように）。写すのは120個まで
const CLEAN_SEL = '.rv-disc, .gm-stone, .c4-disc, .cb-disc, .ttt-cell > svg, .gob-pc, .sg-piece, .mc-stones > *';
function cleanSnap() {
  if (!resultUp || !S?.viewKey?.startsWith(`game:${S.gameId}:`) || lessMotion()) return null;
  const game = GAMES[S.gameId];
  if (!game || game.multi || game.live) return null;
  const next = S.mode === 'online' && (!S.order || (S.lobbyView && !S.isHost)) ? 'lobby' : 'game:' + timerKey();
  if (next === S.viewKey || !next.startsWith(`game:${S.gameId}:`)) return null;
  const board = el('board');
  const items = [...board.querySelectorAll(CLEAN_SEL)].slice(0, 120)
    .map((e) => ({ e, r: e.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && r.bottom > 0 && r.top < innerHeight)
    .map(({ e, r }) => ({ e: e.cloneNode(true), r }));
  return items.length ? { next, cls: board.className, br: board.getBoundingClientRect(), items } : null;
}
function cleanPlay(c) {
  const fx = document.createElement('div');
  fx.className = c.cls + ' clean-fx';
  fx.setAttribute('aria-hidden', 'true');
  const bx = Math.min(innerWidth - 40, c.br.right - 30);
  const by = Math.min(innerHeight - 30, c.br.bottom - 18);
  const box = document.createElement('div');
  box.className = 'clean-box';
  box.style.left = `${(bx - 29).toFixed(0)}px`;
  box.style.top = `${(by - 23).toFixed(0)}px`;
  const n = c.items.length;
  const gap = Math.min(22, 480 / n);
  const order = c.items.map((x) => [x, Math.random()]).sort((a, b) => a[1] - b[1]).map(([x]) => x);
  order.forEach(({ e, r }, k) => {
    for (const a of ['data-fly', 'data-fly-from', 'data-last', 'id']) e.removeAttribute(a);
    Object.assign(e.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, margin: '0', animation: 'none', transition: 'none' });
    fx.append(e);
    const dx = (bx - (r.left + r.width / 2)).toFixed(1);
    const dy = (by - (r.top + r.height / 2)).toFixed(1);
    e.animate([
      { translate: '0 0', scale: '1', opacity: 1 },
      { translate: `${dx}px ${dy}px`, scale: '.4', opacity: 1, offset: 0.85 },
      { translate: `${dx}px ${dy}px`, scale: '.3', opacity: 0 },
    ], { duration: 460, delay: 120 + k * gap, easing: 'cubic-bezier(.5, 0, .7, .4)', fill: 'both' });
  });
  fx.append(box); // 箱は写しより前に出す（吸いこまれて見えるように）
  document.body.append(fx);
  const total = 120 + n * gap + 460 + 260;
  box.style.setProperty('--clean-ms', `${total.toFixed(0)}ms`);
  let gone = false;
  const off = () => {
    if (gone) return;
    gone = true;
    document.removeEventListener('pointerdown', off, true);
    fx.remove();
  };
  document.addEventListener('pointerdown', off, true);
  setTimeout(off, total);
}

// 始まりの顔合わせ: オンラインの対局の始め（手がまだ無いところを初めて描いたとき）に、顔ぶれを1秒ほど出してから「スタート！」。
// 2人は「あき VS ピコ」、3人以上は名前の札を2列に並べる。早押し・早解きとアクションの仲間（games/index.js の CATEGORIES）と、
// 始まってすぐ速さを競うスピード（NO_INTRO）には出さない（始めを隠すと損をするため）。同じ画面の対局は名前が無いので出さない。
// 札の色は席の色（盤のゲームは [data-game] ごとの --p0 など、5人目からは SEAT_COLORS）。名前は外から来た文字なので textContent
const NO_INTRO = new Set(['speed']);
// 今度はあなたが先手（2026-11-13 本人の選択。room.md「UI・UX の6回目」）: 色と形を人に付けるゲーム（keepColor）で、前の対局と同じ顔ぶれのまま席の順が変わったら、
// 顔合わせで札が前の席から今の席へ入れ替わって入り、自分の席が変わった人には「今度はあなたが先手（○のまま）」を出す。動きを減らす設定の端末では一言だけ出す。
// 前の対局の席は、この端末で前に顔合わせを考えたとき（lastSeats）のもの（読み込み直したあとの最初の対局では出さない）
let lastSeats = null;
function seatSwap(game, ids) {
  const prev = lastSeats;
  lastSeats = { key: S.code + ':' + S.gameId, ids: ids.slice() };
  if (S.mode !== 'online' || !game?.keepColor || prev?.key !== lastSeats.key || prev.ids.length !== ids.length) return null;
  const from = ids.map((id) => (isCpu(id) ? -1 : prev.ids.indexOf(id)));
  if (from.some((j, i) => j < 0 && !isCpu(ids[i])) || from.every((j, i) => j === i || j < 0)) return null; // 顔ぶれが替わった・席が動いていない
  const me = ids.indexOf(S.myId);
  let note = '';
  if (me >= 0 && from[me] !== me) {
    const seat = seatWord(game, me);
    note = `今度はあなたが${seat}（${game.players[col(me)]}のまま）`;
  }
  return { from, note };
}
function introFx(game) {
  const ids = S.order ?? [];
  const swap = seatSwap(game, ids);
  if (swap?.note && lessMotion()) toast('🔁 ' + swap.note);
  if (lessMotion() || S.mode !== 'online' || !game || game.live || ids.length < 2 || NO_INTRO.has(S.gameId) || ['quick', 'action'].includes(categoryOf(S.gameId))) return;
  const box = document.createElement('div');
  box.className = 'vs-fx';
  box.dataset.game = S.gameId;
  const plate = (id, i) => {
    const p = document.createElement('div');
    p.className = 'vs-plate';
    p.textContent = nameOf(id);
    const c = game.multi ? i : col(i); // 続けて遊ぶ間は、その人の色と形を変えない（2026-11-13）
    p.style.setProperty('--pc', `var(--p${c}, ${SEAT_COLORS[c % SEAT_COLORS.length]})`);
    return p;
  };
  const row = document.createElement('div');
  if (ids.length === 2) {
    row.className = 'vs-row';
    const vs = document.createElement('div');
    vs.className = 'vs-mark';
    vs.textContent = 'VS';
    row.append(plate(ids[0], 0), vs, plate(ids[1], 1));
    row.firstChild.classList.add(swap ? 'sw-l' : 'l'); // 席が入れ替わったら、前の席（反対側）から入れ替わって入る
    row.lastChild.classList.add(swap ? 'sw-r' : 'r');
  } else {
    row.className = 'vs-grid';
    ids.forEach((id, i) => {
      const p = plate(id, i);
      p.style.animationDelay = `${i * 80}ms`;
      row.append(p);
    });
  }
  box.append(row);
  if (swap?.note) {
    const note = document.createElement('div');
    note.className = 'vs-note';
    note.textContent = swap.note;
    box.append(note);
  }
  const t1 = (ids.length === 2 ? 1000 : 1000 + ids.length * 40) + (swap?.note ? 900 : swap ? 300 : 0); // 一言を読む間だけ長く
  showFx(box, t1 + 550);
  introUntil = introClock.until = Date.now() + t1 + 550; // 札を配るのは顔合わせが消えるころから（flyPlay）
  // 顔合わせ・配っている間にどこかを押したら、配る動きもすぐ終える（待っている間の手札の札は山札の所に重なっていて、山札を押すつもりで札を押してしまうため）。
  // 押した指の pointerdown の当たり先はもう決まっていて、指を離す所（本来の山札）と違うので、その1回の押しで札が出ることはない
  const skipDeal = () => {
    document.removeEventListener('pointerdown', skipDeal, true);
    introUntil = introClock.until = 0;
    flights.clear(); // 描き直された札が、配る動きの続きを始めないように
    for (const g of document.querySelectorAll('.fly-ghost')) g.remove(); // ほかの人の席へ飛ぶ札の写し（dealToOthers）も消す
    for (const e of el('board')?.querySelectorAll('[data-fly-deal]') ?? []) {
      for (const a of e.getAnimations()) try { a.finish(); } catch { /* 終わりの無い動き */ }
    }
  };
  document.addEventListener('pointerdown', skipDeal, true);
  setTimeout(() => document.removeEventListener('pointerdown', skipDeal, true), t1 + 550 + 2500); // 配り終わるまで（顔合わせのあとも1〜2秒配っている）
  setTimeout(() => {
    if (!box.isConnected) return; // 押して飛ばした
    const go = document.createElement('div');
    go.className = 'vs-go';
    go.textContent = 'スタート！';
    box.replaceChildren(go);
  }, t1);
}

/* ---------- 札や駒がすっと動く（2026-11-06 の UI・演出・アニメーションの案。本人が決めたことは card-games.md・shogi.md） ---------- */
// ゲームは、動かしたい物に data-fly="鍵" を付けて描く（動く前と後で同じ物に同じ鍵。手札の札なら札の名前、将棋の駒ならマスなど）。
// 新しく届いた手で描き直したとき、前の画面で同じ鍵の物があった所から、今の所へすっと動かす（FLIP: 今の所に描いてから、前の所までずらして戻す）。
// 前の画面に同じ鍵の物が無いときは、data-fly-from="鍵" の所から飛んでくる。出どころの鍵は data-fly（動かす物）か data-fly-src（出どころになるだけの物。
// 山札・ほかの人の席の札の印など）で付け、前の画面に無ければ今の画面の物を使う。"@center" は盤のまん中あたり。
//   data-fly-turn … 飛んでくるとき、裏から表に返りながら来る（裏の模様は style.css の .fly-turn::after）
//   data-fly-spin="180" … 飛んでくるとき、この角度だけ回った向きから始める（取った駒が持ち駒になるとき、向きが変わるため）
//   data-fly-slide … 弧を描かずにまっすぐ滑る（盤の上で指した駒）
//   data-fly-base … その物にふだんから付いている transform（将棋の相手の駒の rotate(180deg)。動きの間も消さないように）
//   data-fly-deal … 対局の始め（まだ手が無い最初の描画）に、data-fly-from の所から配る（手札と最初の場の札）
// 同じ所から何枚も飛ぶときは少しずつずらす。始まりの顔合わせ（introFx）が出ている間は、配るのを待つ（その間は札が山に重なって見える）。
// 前の場所は render の最初（描き直す前）に、今の場所は描き終えてから測る（描き直しの途中で長さを測らない決まり）。動きを減らす設定の端末では動かさない。
// 動いている途中で手の届かない描き直し（つながりの表示など）があったら、作り直された物を続きから動かす（flights に始めた時刻を覚えておく）
let flyDealNow = false; // この描画で配る（renderPage が対局の始めに立てる）
let introUntil = 0; // 始まりの顔合わせが消える時刻（introFx が入れる）
const flights = new Map(); // 鍵 → { from, t0, delay, dur, via, turn, spin, slide }
const flown = new WeakSet(); // 動かしている物（描き直されていない物に続きを重ねないように）
const flyKey = (e) => e.dataset.fly ?? e.dataset.flySrc;
// 盤の左上からの位置。中心は見えている所（動いている途中の物は、途中の所から続けるため）、大きさは transform を含めない大きさ
// （始まったばかりの pop などで縮んだ大きさを測らないように。pop は中心を変えずに大きさだけ変えるので、中心は見えている所のままでよい）
function flyBox(e, B) {
  const r = e.getBoundingClientRect();
  const w = e.offsetWidth ?? r.width;
  const h = e.offsetHeight ?? r.height;
  return { x: r.left + r.width / 2 - w / 2 - B.left, y: r.top + r.height / 2 - h / 2 - B.top, w, h };
}
function flySnap() {
  if (!S || lessMotion() || S.shownKey !== S.gameId + ':' + S.round || !(S.moves.length > S.shownLen)) return null;
  const board = el('board');
  const list = board?.querySelectorAll('[data-fly], [data-fly-src]');
  if (!list?.length) return null;
  const B = board.getBoundingClientRect();
  const m = new Map();
  for (const e of list) {
    const b = flyBox(e, B);
    if (!m.has(flyKey(e)) && (b.w || b.h)) m.set(flyKey(e), b);
  }
  return m;
}
function flyPlay(before, deal) {
  const board = el('board');
  const list = board?.querySelectorAll(deal ? '[data-fly-deal]' : '[data-fly]');
  if (!list?.length) return;
  const B = board.getBoundingClientRect();
  const here = new Map();
  const at = (key) => {
    if (key === '@center') return { x: B.width / 2 - 22, y: Math.min(B.height * 0.4, 260), w: 44, h: 62 };
    if (!here.has(key)) {
      const x = [...board.querySelectorAll('[data-fly], [data-fly-src]')].find((y) => flyKey(y) === key);
      here.set(key, x ? flyBox(x, B) : null);
    }
    return here.get(key);
  };
  const wait = deal ? Math.max(0, introUntil - Date.now() - 250) : 0;
  const count = new Map();
  const t0 = Date.now();
  // 同じ所から飛ぶ札が多いとき（ポーカーを10人で配る など）は間を詰めて、全部で1.1秒ほどに収める（2026-11-09。Claude の判断）
  const total = new Map();
  for (const e of list) {
    const via = !deal && before.get(e.dataset.fly) ? null : e.dataset.flyFrom;
    if (via) total.set(via, (total.get(via) ?? 0) + 1);
  }
  const gap = (via) => Math.min(deal ? 70 : 90, 1100 / Math.max(1, total.get(via) ?? 1));
  for (const e of list) {
    let from = deal ? null : before.get(e.dataset.fly);
    const via = from ? null : e.dataset.flyFrom;
    if (via) from = before.get(via) ?? at(via);
    if (!from) continue;
    const k = via ? (count.get(via) ?? 0) : 0;
    if (via) count.set(via, k + 1);
    const turn = !!via && e.hasAttribute('data-fly-turn');
    const slide = e.hasAttribute('data-fly-slide');
    const f = {
      // data-fly-ms: 物ごとの長さ（傾ける盤の石は滑ったマスの数だけ長く。2026-12-01 の UI・UX の16回目）
      from, t0, delay: wait + k * gap(via), dur: Number(e.dataset.flyMs) || (slide ? 300 : via ? (turn ? 470 : 400) : 280),
      via: !!via, turn, spin: via ? Number(e.dataset.flySpin) || 0 : 0, slide,
    };
    if (flyAnim(e, f, flyBox(e, B))) flights.set(e.dataset.fly, f);
  }
  if (deal) dealToOthers(board, B, list, wait, at, t0);
}

// 札を配る動き（2026-11-09 本人の選択。card-games.md「札を配る動き」。シャッフルの動きは付けない）: 対局の始めに、ほかの人の席
// （data-fly-src="opp:席"。札の枚数を出している所）へも、自分の手札と同じ出どころから裏向きの札を飛ばす。
// ゲームの画面は変えず、裏向きの札の形をした物を画面に重ねて飛ばし、着いたら消す（手の一覧にも局面にも関わらない）。
// Claude の判断: 1人に飛ばすのは自分の手札の枚数（7枚まで）。自分の札と交互に飛ぶよう、自分の札の間（gap）を席の数で割ってずらす。
// 札の見た目は自分の手札がトランプ（pcard）ならトランプの裏、ほかはいろあわせの裏（ccard）
function dealToOthers(board, B, list, wait, at, t0) {
  const hand = [...list].filter((e) => e.hasAttribute('data-fly-turn') && e.dataset.flyFrom);
  if (!hand.length) return;
  const via = hand[0].dataset.flyFrom;
  const from = at(via);
  const seats = [...board.querySelectorAll('[data-fly-src^="opp:"]')].filter((s) => s.getBoundingClientRect().width);
  if (!from || !seats.length) return;
  const per = Math.min(hand.length, 7);
  const step = Math.min(70, 1100 / Math.max(1, hand.length)) / (seats.length + 1);
  const trump = hand[0].classList.contains('pcard');
  seats.forEach((s, j) => {
    const r = s.getBoundingClientRect();
    const w = 24, h = 34;
    const to = { x: r.left - B.left + r.width / 2 - w / 2, y: r.top - B.top + r.height / 2 - h / 2, w, h };
    for (let k = 0; k < per; k++) {
      const g = document.createElement('div');
      g.className = (trump ? 'pcard back' : 'ccard back') + ' fly-ghost';
      g.setAttribute('aria-hidden', 'true');
      Object.assign(g.style, { position: 'fixed', left: B.left + to.x + 'px', top: B.top + to.y + 'px', width: w + 'px', height: h + 'px', margin: '0', pointerEvents: 'none' });
      document.body.append(g);
      const delay = wait + k * Math.min(70, 1100 / Math.max(1, hand.length)) + (j + 1) * step;
      const f = { from, t0, delay, dur: 400, via: true, turn: false, spin: 0, slide: false };
      flyAnim(g, f, to);
      g.style.opacity = '0';
      setTimeout(() => { g.style.opacity = ''; }, delay); // 飛び立つまでは見せない（fill: backwards は始まる前も最初の形を見せるが、念のため）
      setTimeout(() => g.remove(), delay + f.dur + 40);
    }
  });
}
// 札や駒が全部着くまでの残り（ms）。CPU は着いてから打つ（scheduleCpu）
function flyLeft() {
  const now = Date.now();
  let left = 0;
  for (const f of flights.values()) left = Math.max(left, f.t0 + f.delay + f.dur - now);
  return left;
}
function flyResume() {
  const board = el('board');
  if (!board || lessMotion()) { flights.clear(); return; }
  const B = board.getBoundingClientRect();
  const now = Date.now();
  for (const [key, f] of flights) {
    const ago = now - f.t0;
    if (ago >= f.delay + f.dur) { flights.delete(key); continue; }
    const e = [...board.querySelectorAll('[data-fly]')].find((x) => x.dataset.fly === key);
    if (e && !flown.has(e)) flyAnim(e, { ...f, delay: f.delay - ago }, flyBox(e, B));
  }
}
function flyAnim(e, f, to) {
  let dx = f.from.x + f.from.w / 2 - (to.x + to.w / 2);
  let dy = f.from.y + f.from.h / 2 - (to.y + to.h / 2);
  const near = f.via ? 2 : 3; // 同じ物が2〜3px ずれただけ（上の段の高さが少し変わったなど）では動かさない
  if (Math.abs(dx) < near && Math.abs(dy) < near && !f.spin) return false;
  // 回した入れ物の中の物（麻雀の卓で、ほかの人の席は席ごと回して置いてある）は、ずらす向きもその入れ物の向きに直す。
  // 入れ物に data-fly-rot="回した角度" を付ける（2026-11-09。付けていない物は今までどおり）
  const rot = Number(e.closest?.('[data-fly-rot]')?.dataset.flyRot) || 0;
  if (rot) {
    const a = (-rot * Math.PI) / 180;
    [dx, dy] = [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)];
  }
  // 前の大きさから始める（手札より大きく出る場の札・小さな印から飛ぶ札）。出どころが入れ物（場・山）のときは大きくなりすぎないよう 1.2 倍まで
  const s0 = Math.min(1.2, Math.max(0.4, f.from.w / (to.w || 1)));
  const lift = f.via && !f.slide ? Math.min(28, Math.hypot(dx, dy) * 0.15) : 0;
  const tail = e.dataset.flyBase ? ' ' + e.dataset.flyBase : '';
  const k = (x, y, s, r, sx) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s.toFixed(3)}) rotate(${r}deg) scaleX(${sx})${tail}`;
  if (getComputedStyle(e).position === 'static') e.style.position = 'relative'; // 前に重ねる（z-index を効かせる）ため
  e.style.zIndex = '30';
  if (f.turn) {
    e.classList.add('fly-turn');
    e.style.setProperty('--fly-ms', f.dur + 'ms');
    e.style.setProperty('--fly-at', f.delay + 'ms');
  }
  flown.add(e);
  // 選んだ駒が浮く（2026-11-09。data-fly-lift。将棋・はさみ将棋の盤の駒）: 浮いたまま（少し上で少し大きく）滑ってきて、着いたら沈んで置かれる
  const up = f.slide && e.hasAttribute('data-fly-lift') ? 6 : 0;
  e.animate(up ? [
    { transform: k(dx, dy - up, s0 * 1.12, 0, 1) },
    { transform: k(0, -up, 1.12, 0, 1), offset: 0.7 },
    { transform: k(0, 1, 0.97, 0, 1), offset: 0.88 },
    { transform: k(0, 0, 1, 0, 1) },
  ] : [
    { transform: k(dx, dy, s0, f.spin, 1) },
    { transform: k(dx / 2, dy / 2 - lift, ((s0 + 1) / 2) * (f.via && !f.slide ? 1.06 : 1), f.spin / 2, f.turn ? 0 : 1), offset: 0.5 },
    { transform: k(0, 0, 1, 0, 1) },
  ], { duration: up ? f.dur + 80 : f.dur, delay: f.delay, easing: e.dataset.flyEase || 'cubic-bezier(.3, .7, .3, 1)', fill: 'backwards' }); // data-fly-ease: 物ごとの速さの付き方（傾ける盤の石はだんだん速く）
  // 終わりは時間で決める（画面が隠れていて動きの終わりの知らせが遅れても、前に重ねたままにならないように）
  setTimeout(() => { e.style.zIndex = ''; e.classList.remove('fly-turn'); }, Math.max(0, f.delay + f.dur) + 60);
  return true;
}

// 決着の知らせ（勝ち負けの音・判子・紙吹雪・あいさつ）。盤の演出や技の名前の帯のぶん待ってから出し、出すときに今の局面の決着を見直す（2026-12-26 の見直し）:
// ゲストの画面で見えた決着は、手の一覧がホストに合わせ直されて消える・勝った人が替わることがある（前は予約したときの「負け」の判子が、勝った人の画面に先に出た）。
// S.endFx = いまの決着の知らせ（out = もう出した決着、me = そのときの自分の席、off = 判子を消す）。決着が消えたら dropEnd が捨てるので、次の決着では初めから出る
const endSig = (game, res, me) => { const end = endSound(res, me); return JSON.stringify([end, me !== null && me >= 0 ? stampOf(game, res, me, end)[0] : [winnersOf(res), res.loser ?? null]]); }; // 観戦は名前でなく席で見る（名前が替わっても出し直さない）
const endTold = (game, res) => !!S.endFx?.out && S.endFx.out === endSig(game, res, S.endFx.me); // 出したときの席で比べる（観戦の人があとで席に入っても出し直さない）
function tellEnd(game, gap = endLeft(), hold = 0, said = null) {
  const key = timerKey(), last = JSON.stringify(S.moves.at(-1));
  clearEnd(S.endFx);
  const e = S.endFx = { key, me: null, out: null, off: null };
  // 待つ間に次の対局へ進んだ・待合室へ移った・ふりかえりを開いたときも出さない（対局の鍵は変わらないので画面も見る。2026-11-26・27 の Codex の点検）
  const still = () => S?.endFx === e && timerKey() === key && !(S.lobbyView && !S.isHost) && !reviewing();
  const later = (ms, fn) => { if (ms) setTimeout(() => { if (still()) fn(); }, ms); else if (still()) fn(); };
  later(gap, () => {
    // 決め手のスロー（slowFinish）のときは、石が着いたときに置いた音、一拍おいてから勝ち負けの音・判子（押して飛ばせばすぐ）
    if (hold) slowAt(SLOW_LAND, () => play(said && !isVoice(said) ? said : 'place'), false);
    slowAt(hold, () => {
      const st = still() ? withMine(game, replay(S)) : null, res = st && game.result(st);
      if (!res) return;
      const me = myPlayer(), end = endSound(res, me);
      const call = game.endCallMs?.(st) ?? 0;
      const voice = isVoice(said) && JSON.stringify(S.moves.at(-1)) === last ? call || 700 : 0;
      e.me = me;
      e.out = endSig(game, res, me);
      if (voice) play(said);
      if (voice && call) { const b = el('board'); if (b) game.endCall(b); }
      later(voice, () => play(end));
      later(voice && call, () => { // 判子の前の一声（将棋の「王手！」）の間は、勝ち負けが分かるものを出さない
        if (end === 'win' || end === 'lose') haptic(end);
        if (end === 'win') confetti(); // 勝ちの音を鳴らす画面には紙吹雪
      });
      endStamp(game, res, me, end, voice, e); // 決着の判子（勝ち負けの音と一緒に）
      setTimeout(() => { if (S?.endFx === e) greet('end'); }, voice + 1200);
    });
  });
}
// 出ている判子と紙吹雪を片付ける（消えた・替わった決着の分）
function clearEnd(e) {
  if (!e?.out || e.key !== timerKey()) return;
  e.off?.();
  document.querySelector('.confetti')?.remove();
}
// 決着が消えた（手の一覧が合わせ直された・待った）: 待っている知らせと、出ている判子、待たせた時刻の覚えを捨てる
function dropEnd() {
  const e = S.endFx;
  if (!e) return;
  S.endFx = null;
  if (e.key !== timerKey()) return; // 次の対局へ進んだだけ
  S.againSeen = null; // もう一回の残り時間も、次の決着から数える
  endText = null;
  sceneMemo.key = trailMemo.key = crownAt.key = flameFx.key = null;
  slowSkip();
  clearEnd(e);
}

// 新しく打たれた手の音。何手かまとめて届いたときは最後の手の音だけ。対局が終わったら勝ち負けの音。
// 音はゲームの sound(前の局面, 今の局面, 手, 自分の番号) が名前で返す（無ければ盤のゲームは place、カードゲームは card）
function moveSound(game, st, res, prevLen, mine, hold = 0) {
  const before = replay({ ...S, moves: S.moves.slice(0, prevLen) });
  if (!before) return;
  const me = myPlayer();
  const m = S.moves[S.moves.length - 1];
  if (res) {
    if (game.result(before) || endTold(game, res)) return; // 後ろのは、もう出した決着の一覧に手が足されただけのとき
    let said = null; // 麻雀の最後の局の「ロン！」など
    try { said = game.sound?.(before, st, m, me); } catch { /* 終局の手に音の決めごとが合わなくても、勝ち負けの音は鳴らす */ }
    // 決着の手の技の名前（ヨットの最後の手のヨット・大富豪の上がりの革命 など）: 前は決着の手では出さなかった。帯を先に出し、勝ち負けの音・判子は帯が抜けるころに出す
    // （2026-11-25 の Codex の点検のあと本人が推奨を承認。下の決着でない手と同じく、新しい手を後ろから見て最初に技の名前のある手）
    let cut = null;
    if (game.cutin) {
      const steps = [];
      let cur = before;
      for (let i = prevLen; i < S.moves.length; i++) { const nx = game.apply(cur, S.moves[i]); if (!nx) break; steps.push([cur, nx, S.moves[i]]); cur = nx; }
      for (let k = steps.length - 1; k >= 0 && !cut; k--) { try { cut = game.cutin(...steps[k], me); } catch { cut = null; } }
    }
    if (cut) cutInFx(cut);
    // 盤の決着の演出（data-end-hold）が終わって、隠した結果の文が出るころまで待つ。決め手のスローの分は slowAt が待つ
    tellEnd(game, Math.max(cut && !lessMotion() ? END_AFTER_CUT : 0, hold ? 0 : Math.max(0, endLeft() - endCallMs)), hold, said); // 一声の長さは tellEnd の中で待つ
    return;
  }
  // 手が2つ以上まとめて届いたとき、前は最後の1手の音だけ鳴らしていたので、最後がほかの人の「鳴らさない」手だと無音になった（2026-10-26 本人の声「効果音がならないゲームがある」）。
  // 新しい手を後ろから見て、最初に音のある手の音を1つ鳴らす（重ねると、うるさいので1つ）
  let name = null;
  const steps = [];
  let cur = before;
  for (let i = prevLen; i < S.moves.length; i++) {
    const nx = game.apply(cur, S.moves[i]);
    if (!nx) break;
    steps.push([cur, nx, S.moves[i]]);
    cur = nx;
  }
  for (let k = steps.length - 1; k >= 0 && !name; k--) {
    const [a, b, mm] = steps[k];
    try { name = game.sound ? game.sound(a, b, mm, me) : game.multi ? 'card' : 'place'; } catch { name = null; }
  }
  if (name) play(name);
  // 技の名前（2026-11-06）: 音と同じく新しい手を後ろから見て、最初に技の名前のある手の名前を1つ出す（ゲームの cutin(前, 後, 手, 自分の番号)）
  for (let k = steps.length - 1; k >= 0 && game.cutin; k--) {
    const [a, b, mm] = steps[k];
    let c = null;
    try { c = game.cutin(a, b, mm, me); } catch { c = null; }
    if (c) { cutInFx(c); break; }
  }
  if (mine && !replayNow && S.mode === 'online' && !game.realtime && !canMove(game, before, null)) {
    const waited = Date.now() - S.waitFrom;
    if (waited > TURN_PING_MS) {
      // 待つ間に自分が打った・部屋を出た・次の対局へ進んだ・待ったで戻ったら出さない。ほかの人の手は数えない（ポーカーの「見た」のように何人も同時に押す場面で、
      // ほかの人が先に押しても自分の番の知らせは出す）。盤のゲームの手には p が無いが、自分の番の間にほかの人は打てないので、増えた手は自分の手と見る
      const at = [S, timerKey(), S.moves.length, myPlayer()];
      const still = () => S === at[0] && timerKey() === at[1] && S.moves.length >= at[2] && !S.moves.slice(at[2]).some((m) => !game.multi || m.p === at[3]);
      const lag = 300 + (game.turnLag?.() ?? 0); // 前の人の動きを見せ終わるまで（ビリヤード）
      setTimeout(() => { if (still()) { play('turn'); haptic('turn'); sayTurn(); } }, lag);
      setTimeout(() => { if (still()) turnFx(); }, Math.max(lag, cutUntil - Date.now())); // あなたのターンの帯（2026-11-06）。技の名前が出ていれば、そのあとに
    }
  }
}

/* ---------- 番が来たら名前を読み上げ・あいさつ（2026-10-08 の23回目の案。Claude の案から本人が推奨どおり選んだ） ---------- */
// 番が来たら読み上げ: オンラインで TURN_PING_MS（3秒。2026-11-06 に5秒から）より長く待ったあとに自分の番が来たとき（「番が来た」音と同じとき）、音のあとに「あなたのターン」と言う。
//   前は自分の名前を「○○さんのターン」と読んでいた（2026-11-22 本人の依頼で、VOICEVOX の声にするため名前を読むのをやめた。下の sayTurn）。
// あいさつ: 対局の始め（手がまだ無い局面を初めて描いたとき）に「よろしくお願いします」、決着した手が届いたときに勝ち負けの音のあとで「ありがとうございました」。
//   画面の下に一言（toast）を出して読み上げる。オンラインも同じ画面の対局も。各自の端末が自分で出す（送らない）。
//   途中から入った・再読み込みで手がある局面を開いたときは、始めのあいさつは出さない。エアホッケーは main.js で描かないので出ない。
// 声は 🔇 なら出さない（一言は出す）。Claude の判断: 「番が来た」音は残し、そのあとに声を足した（声が出ない端末でも気づけるように）。
// 2026-11-22 本人の依頼で、名前を読む「○○さんのターン」（ブラウザの読み上げ）をやめ、いつも VOICEVOX の声で「あなたのターン」と言う（言葉は sound.js の GREET.turn）
function sayTurn() {
  speak(GREET.turn, 'turn-voice');
}

function greet(kind, delay = 0) {
  setTimeout(() => {
    toast(`🙇 ${GREET[kind]}`);
    if (kind === 'end') getsAt = Math.max(getsAt, Date.now() + GREET_OFF_MS); // 図鑑・自己ベストの札（popGets）は、このあとに
    speak(GREET[kind], 'greet');
  }, delay);
}

// render から毎回呼ぶ。対局（ゲーム・回・種）ごとに、手がまだ無いところを初めて描いたときだけ始めのあいさつ
function greetStart(res, game) {
  const key = timerKey();
  if (S.greetKey === key) return;
  S.greetKey = key;
  if (!S.moves.length && !res) {
    greet('start', 300);
    introFx(game);
  }
}

// あと何人入れるかを席の点で（2026-12-06。UI・UX の24回目の3）: 「3〜8人で遊べます。足りない分は CPU が入ります。」の文のかわりに、席の数だけ点を並べる。
// 人は塗った丸（マーク。無い人は名前の1文字目。自分は朱）、CPU は点線の丸に 🤖、空きは薄い丸。右に「あと◯人」（人があと何人、遊ぶ側に入れるか）、下に小さく遊べる人数。
// 席の丸をいつも1列に（2026-12-22 本人の選択。room.md「UI・UX の38回目」の7）: 「あと◯人」を下の段の右へ移し、10席でも1列に並べる（前は10人まで入れる92本で2段に折れた）。狭い画面では丸が縮む。
// Claude の判断: 席の数は lineup の上限（決まった人数のゲームはその数）。CPU の入らないゲームは下の小さな字に「CPU は入れません」（決まった数だけ入るなら「CPU は◯人だけ」）を添える。
// 人が入って CPU の点が人に替わった・空きが埋まった点は跳ね、「あと◯人」の数は回る。待合室は何度も描き直すので、変わった時刻を覚えて、描き直しても続きから動かす（抽選の印と同じ）。
const SEAT_FX_MS = 450;
let seatFx = { key: '', kinds: [], at: [], left: null, leftAt: 0 };
// 席の丸を押して CPU を足す・外す（2026-12-07 本人の選択。room.md「UI・UX の26回目」の1）: tap があるとき（部屋を作った人で、CPU を増減できるゲーム）、空いた丸と 🤖 を押せる。
// 次に座る丸に「＋」。「CPU を増やす」「CPU を減らす」のボタンはやめた。Claude の判断: どの空いた丸・どの 🤖 を押しても1回分（チームのゲームはチームの数）だけ増減する。
// 道具（tools/play-shot.mjs・play-two.mjs の --cpus）が押せるよう、次に座る丸に data-keep="cpu-plus"、最後の 🤖 に data-keep="cpu-minus" を付ける
function seatDots(game, humans, cpus, total, fixed, tap = null) {
  const key = `${S.code}:${S.gameId}`;
  const now = Date.now();
  const kinds = Array.from({ length: total }, (_, i) => (i < humans.length ? 'h:' + humans[i] : i < humans.length + cpus ? 'cpu' : ''));
  if (seatFx.key !== key) seatFx = { key, kinds, at: kinds.map(() => 0), left: null, leftAt: 0 }; // 部屋に入った・ゲームを変えたときは跳ねない
  const left = Math.max(0, total - humans.length - (game.noCpu ? cpus : 0)); // CPU の入るゲームは、人が入ると CPU が席をゆずる
  if (seatFx.left !== null && seatFx.left !== left) seatFx.leftAt = now;
  seatFx.left = left;
  const fx = (age) => (age < SEAT_FX_MS && !lessMotion() ? ` fx" style="animation-delay:-${age}ms` : '');
  const dots = kinds.map((k, i) => {
    if (seatFx.kinds[i] !== k) seatFx.at[i] = now;
    const age = now - (seatFx.at[i] ?? 0);
    const btn = (sign, label, keep) => ` role="button" tabindex="0" data-cpu-tap="${sign}" aria-label="${label}"${keep ? ` data-keep="${keep}"` : ''}`;
    if (k === 'cpu') return `<i class="seat cpu${tap?.del ? ' can' : ''}${fx(age)}" title="CPU"${tap?.del ? btn('-', 'CPU を外す', i === humans.length + cpus - 1 ? 'cpu-minus' : '') : ''}>🤖</i>`;
    if (!k) {
      if (!tap?.add) return '<i class="seat"></i>';
      const next = i === humans.length + cpus;
      return `<i class="seat can${next ? ' next' : ''}"${btn('+', 'CPU を足す', next ? 'cpu-plus' : '')}>${next ? '＋' : ''}</i>`;
    }
    const id = k.slice(2);
    const m = voterMark(id);
    return `<i class="seat man${id === S.myId ? ' me' : ''}${m.classList.contains('initial') ? ' initial' : ''}${fx(age)}" title="${esc(id === S.myId ? 'あなた' : nameOf(id))}">${esc(m.textContent)}</i>`;
  }).join('');
  seatFx.kinds = kinds;
  const leftAge = now - seatFx.leftAt;
  const range = (fixed ? `${total}人` : playersText(game)) + (game.noCpu ? (cpus ? `・CPU は${cpus}人だけ` : '・CPU は入れません') : '');
  return `<div class="seat-dots${tap ? ' tap' : ''}" role="${tap ? 'group' : 'img'}" aria-label="${total}席のうち 人${humans.length}・CPU ${cpus}。あと${left}人入れます"><span class="seat-row">${dots}</span></div><p class="seat-foot"><span class="seat-range">${range}</span><span class="seat-left">あと <b class="${leftAge < SEAT_FX_MS && !lessMotion() ? 'fx' : ''}" style="animation-delay:-${leftAge}ms">${left}</b>人</span></p>`;
}

function renderLobby(game) {
  const status = el('status');
  const board = el('board');
  const controls = ctl();
  // 待合室の説明の文をやめる（2026-12-07 本人の選択。room.md「UI・UX の26回目」の4）: 状態の欄は「待合室」だけ。だれを待っているかは名前の札の点線と下の段の「✋ ◯/◯人」、
  // 全員そろったことは「始める」の光り方と一言のお知らせ、ゲストが押す物は「✋ 準備OK」のまわりの輪（readyButton）で分かる。
  // 前は「遊ぶ人が全員「準備OK」を押すと始められます。」「部屋を作った人が始めるのを待っています…」などを出していた（ひとりの間の2行は 2026-12-06 にやめてある）
  // 2026-12-10 本人の選択（room.md「UI・UX の32回目」の4）で「待合室」の行もやめ、状態の欄は知らせがあるときだけ出す（上の題名も render が隠す。.in-lobby）
  status.innerHTML = '';

  const { humans, watchers, cpus, seats, max } = lineup(game);
  const row = (text, cls = '', m = '') => `<li class="${cls}"${m ? ` data-m="${esc(m)}"` : ''}>${text}</li>`;
  const short = game.noCpu && humans.length + cpus < game.minPlayers;
  // 席の丸を押して CPU を足す・外す（2026-12-07。seatDots の上のコメント）。増減できる条件は、前の「CPU を増やす」「CPU を減らす」のボタンと同じ
  const cpuTap = S.isHost && !game.noCpu && !seats;
  const cpuStep = lineup(game).teams || 1; // チームの人数をそろえるゲームはチームの数ずつ（2人ずつ・三つ巴は3人ずつ）
  const tap = cpuTap ? { add: humans.length + cpus + cpuStep <= max, del: cpus >= cpuStep && humans.length + cpus - cpuStep >= game.minPlayers } : null;
  let html = `${seatDots(game, humans, cpus, seats ?? max, !!seats, tap)}<ul class="lobby-list">`;
  // 「（あなた・部屋を作った人）」の添え書きは 2026-12-10 にやめた（部屋を作った人の札に 🔑・自分の札は朱の枠。decorateFaces）
  for (const id of humans) html += row(esc(nameOf(id)), '', id);
  for (let i = 1; i <= cpus; i++) html += `<li class="cpu" data-cpu="cpu${i}">CPU${i}</li>`; // data-cpu = チーム戦の組（teamColumns）で使う
  html += '</ul>';
  const over = watchers.filter((id) => !S.bench?.includes(id));
  const benched = watchers.filter((id) => S.bench?.includes(id));
  // 観戦の人も名前の札で並べる（2026-12-02 UI・UX の19回目「観戦に回る人の札が観戦の列へ滑る」。前は「観戦: …」の1行だった）
  const watchRows = (ids, why) => `<p class="lobby-note lobby-watch-head">観戦（${why}）</p><ul class="lobby-list lobby-watch">${ids.map((id) => row(esc(nameOf(id)), '', id)).join('')}</ul>`;
  if (over.length) html += watchRows(over, `${max}人までのため`);
  if (benched.length) html += watchRows(benched, '観戦に回った人');
  html += short
    ? `<p class="lobby-total">あと${game.minPlayers - humans.length - cpus}人そろうと始められます</p>`
    : `<p class="lobby-total">${humans.length + cpus}人で遊びます</p>`;
  board.className = 'board lobby';
  board.innerHTML = html;
  for (const d of board.querySelectorAll('.seat-dots [data-cpu-tap]')) {
    const go = () => { S.cpus = cpus + (d.dataset.cpuTap === '+' ? cpuStep : -cpuStep); saveRoom(); sendState(); render(); };
    d.onclick = go;
    d.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
  }
  const mainList = board.querySelector('.lobby-list');
  const groups = teamGroups(game);
  if (groups) teamColumns(mainList, game, groups); // チーム戦の組を待合室のうちに見せる（2026-12-04）
  memberFx(mainList);
  cpuYields(mainList, humans, cpus); // 人が入ると CPU の札が席をゆずる（2026-12-02）
  for (const list of board.querySelectorAll('.lobby-list')) decorateFaces(list, game); // 準備OK・👑・🔥・いま見ている物（2026-12-01）・通信の棒（2026-12-02）
  appendKnocks(mainList); // 入ろうとしている人の空の札（2026-12-02）
  profileTargets(board); // 名前を押すと小さな札（2026-11-17）
  board.prepend(...lobbyTop(game));
  slideFaces(board); // 観戦に回る人の札が滑る（2026-12-02）
  const tally = rightCol(tallyLine(), 4);
  if (tally) board.append(tally);
  const hist = rightCol(historyLine(), 5);
  if (hist) board.append(hist);
  appendLobbyExtras(board, game);
  if (game.settings) board.append(rightCol(rulesPanel(game), 3));
  lobbyCols(board); // PC の広い画面では2列に（appendLobbyExtras の下）

  if (!S.isHost) { lobbyDock(readyButton()); return; } // だれでもゲームを変えられる部屋の「🔄 ゲームを変える」は、いまのゲームの札の中（lobbyPickRow。2026-12-10）
  const start = makeButton('始める', () => (readyDone(game) ? startRound() : render()));
  start.disabled = short || !readyDone(game);
  if (allReady(game) && !short) start.classList.add('ready-go');
  lobbyDock(start); // CPU の増減は席の丸で（2026-12-07）。ゲームを変える・抽選は、いまのゲームの札の中（lobbyPickRow。2026-12-10）
}

function renderBoardLobby(game) {
  const status = el('status');
  const board = el('board');
  const controls = ctl();
  // 待合室の説明の文をやめる（2026-12-07。renderLobby の同じコメント）。Claude の判断: 毎フレーム動くゲームの「オンラインは試作です。」は説明でなく知らせなので、部屋を作った人の画面に残す
  status.innerHTML = S.isHost && game.live ? '<div class="status-sub">オンラインは試作です。</div>' : ''; // 「待合室」の行は 2026-12-10 にやめた（renderLobby の同じコメント）
  board.className = 'board lobby';
  board.innerHTML = '';
  // 盤のゲームの席決めを、選ぶ欄から名前の札に（2026-12-07 本人の選択。room.md「UI・UX の26回目」の2）: 席の枠（.seat-slot）に名前の札が座り、その下に観戦の列（.seat-watch）。
  // 部屋を作った人が席の枠を押して選び（S.seatPick。この端末だけ・送らない）、人の札（か観戦の列の CPU の札）を押すと、その人がその席に座る。ほかの席の札（CPU も）を押すと、2つの席を入れ替える。
  // 前は、部屋の人の札の列（.lobby-faces）・席ごとの選ぶ欄（.lobby-pick の select）・「観戦: …」の行の3つに分かれていた。名前の札の飾り（準備OK・👑・🔥・💤・通信の棒）と
  // 名前を押すと出る小さな札は、今までの関数をこの入れ物（.seat-board）にそのまま当てる。Claude の判断: 席を選んでいないときに名前を押すと小さな札（今までどおり）、
  // CPU の札か枠の名前の外を押すと席を選ぶ。CPU を座らせる札（予備の 🤖 CPU）は部屋を作った人の観戦の列にだけ出す。席が変わったら、どの画面でも札が前の場所から滑る（slideSeats）
  const pick = boardPick();
  const colsNext = seatColorsFor(S.gameId, pick);
  if (!(S.seatPick < pick.length) || !S.isHost) S.seatPick = null;
  const wrap = document.createElement('div');
  wrap.className = 'seat-board' + (S.seatPick != null ? ' picking' : '');
  const tagOf = (v, key) => {
    const li = document.createElement('li');
    li.dataset.tag = key;
    // CPU の札は名前の札（profileTargets）でないので、部屋を作った人だけ Tab で選べるようにする（前の選ぶ欄ではキーで CPU を選べた。2026-12-08 の Codex の点検）
    if (v === 'cpu') { li.className = 'cpu'; li.textContent = '🤖 CPU'; if (S.isHost) li.tabIndex = 0; } else { li.dataset.m = v; li.textContent = nameOf(v); } // 「（あなた）」は 2026-12-10 にやめた（自分の札は朱の枠。decorateFaces）
    return li;
  };
  const slots = document.createElement('div');
  slots.className = 'seat-slots';
  let cpuNo = 0;
  pick.forEach((v, i) => {
    const slot = document.createElement('div');
    slot.className = 'seat-slot' + (S.isHost ? ' can' : '') + (S.seatPick === i ? ' pick' : '');
    slot.dataset.slot = String(i);
    const c = colsNext?.[i] ?? i; // 続けて遊ぶ間は、その人の色と形を変えない（2026-11-13）: 次の対局でこの席の人が使う色
    const head = document.createElement('span');
    head.className = 'seat-slot-h';
    head.innerHTML = `<b class="pl p${c}">${esc(game.players[c])}</b>${game.live ? '' : seatNote(game, i)}`;
    const one = document.createElement('ul');
    one.className = 'lobby-faces';
    one.append(tagOf(v, v === 'cpu' ? `cpu${cpuNo++}` : v));
    slot.append(head, one);
    if (S.isHost) { slot.tabIndex = 0; slot.setAttribute('role', 'button'); slot.setAttribute('aria-pressed', String(S.seatPick === i)); slot.setAttribute('aria-label', `${head.textContent}の席を選ぶ`); }
    slots.append(slot);
  });
  const watchers = S.members.filter((id) => !pick.includes(id));
  const watch = document.createElement('ul');
  watch.className = 'lobby-faces seat-watch';
  watch.setAttribute('aria-label', '観戦');
  for (const id of watchers) watch.append(tagOf(id, id));
  if (S.isHost && cpuPickable(game)) watch.append(tagOf('cpu', 'cpu-spare'));
  wrap.append(slots);
  if (watch.children.length) wrap.insertAdjacentHTML('beforeend', '<p class="seat-watch-h">観戦</p>');
  wrap.append(watch);
  board.append(wrap);
  memberFx(wrap, watch); // 人が入ったら札が飛び込む（2026-11-10）。出た人の札は観戦の列へ足す
  decorateFaces(wrap, game); // 準備OK・👑・🔥・いま見ている物（2026-12-01）・通信の棒（2026-12-02）・💤（2026-12-07）
  appendKnocks(watch); // 入ろうとしている人の空の札（2026-12-02）
  profileTargets(wrap); // 名前を押すと小さな札（2026-11-17）
  if (S.isHost) {
    // j = 押した札が座っている席（観戦の列の札なら null）
    const seat = (i, v, j) => {
      S.seatPick = null;
      if (v === pick[i]) { render(); return; }
      const next = pick.slice();
      next[i] = v;
      if (j !== null) next[j] = pick[i]; // ほかの席の札を選んだら入れ替える。CPU も（2026-12-23 の点検。前は両方 CPU になった）
      // 席から外した人は観戦に回した人として覚え、ほかのゲームに替えても観戦のまま。席に選び直したら外す（2026-11-03 本人の依頼）
      const out = pick.filter((x) => x !== 'cpu' && !next.includes(x));
      S.bench = [...new Set([...(S.bench ?? []).filter((x) => !next.includes(x)), ...out])];
      S.pick = next;
      saveRoom();
      sendState();
      render();
    };
    // 名前を押すと出る小さな札（profileTargets。document で受ける）より先に受け取る
    const onTap = (e) => {
      const li = e.target.closest('li[data-tag]');
      const slot = e.target.closest('.seat-slot');
      if (S.seatPick != null && li) { e.stopPropagation(); e.preventDefault(); seat(S.seatPick, li.dataset.m ?? 'cpu', slot ? Number(slot.dataset.slot) : null); return true; }
      if (slot && !(li?.dataset.m && S.seatPick == null)) { e.stopPropagation(); e.preventDefault(); const i = Number(slot.dataset.slot); S.seatPick = S.seatPick === i ? null : i; render(); return true; }
      return false;
    };
    wrap.addEventListener('click', onTap, true);
    wrap.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && (S.seatPick != null || e.target.classList?.contains('seat-slot'))) onTap(e); }, true);
  }
  slideSeats(wrap, pick); // 席が変わったら札が滑る（くじ・席の入れ替え）
  board.prepend(...lobbyTop(game));
  if (S.isHost && !game.live) board.append(lotButton(game, pick));
  const tally = rightCol(tallyLine(), 4);
  if (tally) board.append(tally);
  const hist = rightCol(historyLine(), 5);
  if (hist) board.append(hist);
  appendLobbyExtras(board, game);
  if (game.settings) board.append(rightCol(rulesPanel(game), 3));
  lobbyCols(board); // PC の広い画面では2列に（appendLobbyExtras の下）
  if (!S.isHost) { lobbyDock(readyButton()); return; } // だれでもゲームを変えられる部屋の「🔄 ゲームを変える」は、いまのゲームの札の中（lobbyPickRow。2026-12-10）
  const start = makeButton('始める', () => (readyDone(game) ? startRound() : render()));
  start.disabled = !readyDone(game);
  if (allReady(game)) start.classList.add('ready-go');
  const people = pick.filter((v) => v !== 'cpu');
  if (game.live && ((pick.includes('cpu') && !cpuPickable(game)) || new Set(people).size !== people.length)) { // CPU を選べないときは人がそろうまで始められない
    start.disabled = true;
    (board.querySelector('.lobby-l') ?? board).insertAdjacentHTML('beforeend', '<p class="lobby-total">友だちが部屋に入ると始められます</p>'); // 2列のときは左の列（lobbyCols）
  }
  lobbyDock(start);
}

/* ---------- 先手をくじで決める（2026-10-08。22回目の案。Claude が出した15の案から本人が推奨どおり選んだ） ---------- */
// Claude の判断: 盤のゲームの待合室で、ホストが「🎲 先手をくじで決める」（3人以上は「順番を…」）を押すと、いま選んである顔ぶれ（CPU も）はそのままで、
// 席の順番だけをまぜる。何度でも引き直せる。結果はいつもの席の選び方と同じく pick に入れて state で送り、くじの合図（type: 'lot'。まぜた pick 付き）も
// 送りっぱなしにして、全員の画面に結果を一言（toast）で出す。エアホッケーは席が打つ順番でないので出さない。席の顔ぶれが1つ（CPU だけ）なら押せない。
function lotButton(game, pick) {
  const b = makeButton(pick.length > 2 ? '🎲 順番をくじで決める' : `🎲 ${game.keepColor ? seatWord(game, 0) : game.players[0]}をくじで決める`, () => {
    const next = pick.slice();
    for (let i = next.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    S.pick = next;
    saveRoom();
    sendState();
    send({ type: 'lot', gameId: S.gameId, pick: next });
    render();
    lotToast(game, next);
  }, 'secondary small');
  b.classList.add('lobby-lot');
  b.disabled = new Set(pick).size < 2;
  return b;
}

/* ---------- 席が変わったら名前の札が滑って移る（2026-12-01 本人の選択。room.md「UI・UX の17回目」。本人の指示で揺れはなし。2026-12-07 に席の枠と名前の札の形（UI・UX の26回目の2）へ書き直した） ---------- */
// 盤のゲームの待合室で席の顔ぶれ（pick）が変わったら、名前の札（li[data-tag]）を、前に描いたときの場所から今の場所へ滑らせる。くじでも、部屋を作った人が札を押して替えたときでも、
// どの画面でも動く（前は、くじのときだけ・席の高さだけを動かしていた）。場所は席の入れ物（.seat-board）の左上から測って覚える（seatShown）。
// 席の場所は描き直しが済んでから測る（render の途中で測らない決まり。CLAUDE.md の「描き直しの途中で offsetHeight や scrollY を読まない」）。次の描画の前に動かすので、滑る前の位置に一瞬出ることはない。
// 待合室は何度も描き直すので、滑っている間（seatSlide）の描き直しでは、経過を delay に入れて続きから動かす。CPU の札は席の順に cpu0・cpu1、予備は cpu-spare で対応させる
const SLIDE_MS = 450;
let seatShown = null; // { key: 部屋とゲーム, pick: 前に描いた席の並び, pos: 札の鍵 → { x, y } }
let seatSlide = null; // { to: 今の並び, from: 前の場所, t: 動かし始めた時刻 }
const sameList = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]);
function slideSeats(wrap, pick) {
  const key = `${S.code}:${S.gameId}`;
  requestAnimationFrame(() => {
    if (!wrap.isConnected) return;
    const prev = seatShown?.key === key ? seatShown : null;
    if (prev && !sameList(prev.pick, pick)) seatSlide = { to: pick.slice(), from: prev.pos, t: Date.now() };
    const base = wrap.getBoundingClientRect();
    const tags = [...wrap.querySelectorAll('li[data-tag]')];
    const pos = new Map(tags.map((li) => { const r = li.getBoundingClientRect(); return [li.dataset.tag, { x: r.left - base.left, y: r.top - base.top }]; }));
    seatShown = { key, pick: pick.slice(), pos };
    const sl = seatSlide && sameList(seatSlide.to, pick) ? seatSlide : null;
    const age = sl ? Date.now() - sl.t : Infinity;
    if (age >= SLIDE_MS || lessMotion()) return;
    for (const li of tags) {
      const from = sl.from.get(li.dataset.tag), to = pos.get(li.dataset.tag);
      if (!from || !li.animate) continue;
      const dx = from.x - to.x, dy = from.y - to.y;
      if (Math.abs(dx) + Math.abs(dy) < 1) continue;
      li.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: SLIDE_MS, delay: -age, easing: 'cubic-bezier(.5, 0, .3, 1.2)', fill: 'backwards' });
    }
  });
}

function lotToast(game, pick) {
  const who = (v) => (v === 'cpu' ? 'CPU' : v === S.myId ? 'あなた' : nameOf(v));
  toast(pick.length > 2 ? '🎲 くじの結果: ' + pick.map(who).join(' → ') : `🎲 くじの結果: ${game.keepColor ? seatWord(game, 0) : game.players[0]}は ${who(pick[0])}`);
}

// くじの合図を受け取った（ホストからだけ・待合室の間だけ。中身は部屋の人か cpu のときだけ使う）
function onLot(msg) {
  const game = GAMES[S.gameId];
  if (S.isHost || !S.members.length || msg.from !== S.members[0] || S.order || msg.gameId !== S.gameId || !game || game.multi || game.live) return;
  if (!Array.isArray(msg.pick) || msg.pick.length !== boardSeats(S.gameId, S.rules) || !msg.pick.every((v) => v === 'cpu' || S.members.includes(v))) return;
  lotToast(game, msg.pick);
}

// 勝ち残りの付け外し（ホストだけ。ほかの人には付いているときだけ出す）
/* ---------- CPU の強さを自動で合わせる（2026-10-07 本人の決定）: 盤のゲームのもう一回で、人が CPU に勝ったら1段強く、負けたら1段弱く ---------- */
// Claude の判断: ホストが待合室で付け外しする（部屋の設定。S.cpuAuto）。詳細設定「CPU の強さ」（key cpu）を持つ盤のゲームだけ。
// 決着の勝った人に人がいて CPU がいなければ1段上げ、CPU がいて人がいなければ1段下げる。引き分け・人どうし・CPU どうしは変えない。
// 変えた強さは詳細設定に入れる（全員の画面と「いまのルール」に出る）。エアホッケーは結果が main.js を通らないので変わらない。
function cpuLevels(game) {
  if (!game || game.multi || game.live) return null;
  const x = (game.settings ?? []).find((t) => t.key === 'cpu');
  return x?.choices ? x.choices.map(([v]) => v) : null;
}
function adjustCpu(game) {
  const levels = cpuLevels(game);
  if (!S.cpuAuto || !levels || S.mode !== 'online' || !S.order) return;
  const st = replay(S);
  const res = st && game.result(st);
  if (!res) return;
  const won = winnersOf(res).map((p) => S.order[p]);
  const humanWon = won.some((id) => !isCpu(id));
  const cpuWon = won.some((id) => isCpu(id));
  if (humanWon === cpuWon || !S.order.some(isCpu) || S.order.every(isCpu)) return;
  const cur = rulesOf(game.id, S.rules).cpu;
  const i = levels.indexOf(cur);
  const j = Math.max(0, Math.min(levels.length - 1, i + (humanWon ? 1 : -1)));
  if (i < 0 || j === i) return;
  S.rules = { ...S.rules, [game.id]: { ...rulesOf(game.id, S.rules), cpu: levels[j] } };
  rememberRules();
  const name = game.settings.find((t) => t.key === 'cpu').choices[j][1];
  toast(`🤖 CPU の強さを「${name}」にしました`);
}
/* ---------- 成績表を順位で点（2026-10-24 本人の決定。28回目の案）: ホストが待合室で選ぶと、成績表を点の多い順に並べ、お開きの表彰も点で決める ---------- */
// 点はその対局で自分より下の順位になった人の数（games/index.js の seatPoints）。部屋の設定（S.ptsMode。state の ptsMode で送る）で、最初は勝った回数（今まで）。
// Claude の判断: 点は選んでいなくてもいつも数える（途中で切り替えても点がそろっているように）。ゲームを変えても残る（勝ち残りと同じ）。
/* ---------- だれでもゲームを変えられる部屋（2026-11-22 本人の依頼「ゲストが選んだ遊びに切り替わるモード」。形は Claude の推奨を本人が承認） ---------- */
// ホストが待合室で付けると、ゲストの待合室にも「🔄 ゲームを変える」が出て、選んだらすぐその遊びに切り替わる（type: 'pickGame' をホストが受けて newRound。投票はそのまま）。
// Claude の判断: 変えられるのは待合室にいる間だけ（対局の途中の「⚙ 部屋のメニュー」はホストだけのまま）。部屋の設定（S.freePick。state の freePick で送る）で、
// ゲームを変えても残る（勝ち残り・順位で点と同じ）。最初は切ってある（今までどおりホストだけ）。だれが変えたかは出さない（「◯◯に変わりました」の帯は全員に出る）

/* ---------- 部屋のしかけを小さな札の列に（2026-12-01 本人の選択。room.md「UI・UX の17回目」） ---------- */
// 前は「だれでもゲームを変えられる・勝ち残り・CPU の強さを自動で合わせる・成績表を順位で点にする」を、説明の文つきのチェックの行で縦に並べていた
// （スマホの待合室で1画面ぶん）。1行の札の列にし、付いているものだけ色を付ける。ホストは札を押すと付け外しでき、説明は押したときに札の列の下へ出す。
// ゲストには付いている札だけ出し、押すと説明が出る。どの札を出すかは前と同じ（だれでも変える＝オンライン・勝ち残り＝盤のゲーム（毎フレーム動くものは除く）・
// 強さを自動で＝CPU の強さの詳細設定があるゲーム・順位で点＝全部の遊び。遊びをまだ決めていない部屋（S.und）でも、だれでも変える と 順位で点 は出す。2027-01-02）。
// Claude の判断: 説明は TOGGLE_TIP_MS 出して消す（待合室は何度も描き直すので、出した時刻を覚えて残りだけ出す）。札の名前は短くし、PC では上にのせると説明が出る（title）。
const TOGGLE_TIP_MS = 4000;
let toggleTip = null; // { k: 札の鍵, t: 出した時刻 }
function roomToggles(game) {
  const list = [];
  const pts = { k: 'ptsMode', icon: '🏅', name: '順位で点', on: !!S.ptsMode, about: '成績表を順位で点にします。その対局で自分より下になった人の数が点です（4人で1位なら3点・2位なら2点、2人で勝てば1点、全員が並んだら0点）' };
  if (S.mode === 'online') list.push({ k: 'freePick', icon: '🔄', name: 'だれでも変える', on: !!S.freePick, about: '待合室で、ゲストも「ゲームを変える」で遊びを選べ、選んだらすぐ切り替わります' });
  if (S.und) return [...list, pts]; // ほかは遊びによって決まる
  if (!game.multi && !game.live) list.push({ k: 'stay', icon: '👑', name: '勝ち残り', on: !!S.stay, about: 'もう一回では、負けた人が観戦の人と交代します（勝った人は続けて打てます）' });
  if (cpuLevels(game)) list.push({ k: 'cpuAuto', icon: '🤖', name: '強さを自動で', on: !!S.cpuAuto, about: 'CPU の強さを自動で合わせます。もう一回のとき、人が CPU に勝ったら1段強く、負けたら1段弱くします' });
  return [...list, pts];
}
function roomTogglesPanel(game) {
  const items = roomToggles(game).filter((x) => S.isHost || x.on);
  if (!items.length) return null;
  const box = document.createElement('div');
  box.className = 'room-toggles';
  const row = document.createElement('div');
  row.className = 'toggle-chips';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', '部屋のしかけ');
  for (const x of items) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toggle-chip' + (x.on ? ' on' : '');
    b.textContent = `${x.icon} ${x.name}`;
    b.title = x.about;
    if (S.isHost) b.setAttribute('aria-pressed', String(x.on));
    b.onclick = () => {
      toggleTip = { k: x.k, t: Date.now() };
      if (S.isHost) { S[x.k] = !x.on; saveRoom(); sendState(); }
      render();
    };
    row.append(b);
  }
  box.append(row);
  const tip = toggleTip && items.find((x) => x.k === toggleTip.k);
  const left = tip ? TOGGLE_TIP_MS - (Date.now() - toggleTip.t) : 0;
  if (tip && left > 0) {
    const p = document.createElement('p');
    p.className = 'toggle-tip';
    p.setAttribute('role', 'status');
    p.textContent = `${tip.icon} ${tip.name}${S.isHost ? (tip.on ? '（付けました）' : '（外しました）') : ''}: ${tip.about}`;
    box.append(p);
    setTimeout(() => p.remove(), left);
  }
  return box;
}

// ホストが変えた設定が光る（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 待合室でホストが詳細設定を変えると、ゲストの画面でその行が一瞬金色に光ってから戻る。字は足さない。
// Claude の判断: 前に描いたときの値（rulesSeen）と比べて変わった項目の行を RULE_LIT_MS の間光らせる。待合室は何度も描き直すので、光り始めた時刻を覚えて続きから動かす。
// 同じゲームのまま変わったときだけ（ゲームが替わったときは名前の帯が出る）。詳細設定を畳んでいるときは見出しの行を光らせる。ホスト自身の画面は光らせない
const RULE_LIT_MS = 1600;
let rulesSeen = { gameId: null, vals: null };
const ruleLitAt = {};
function ruleLights(game, cur) {
  if (S.isHost || rulesSeen.gameId !== S.gameId) { rulesSeen = { gameId: S.gameId, vals: { ...cur } }; return {}; }
  const now = Date.now();
  for (const x of game.settings) if (rulesSeen.vals[x.key] !== cur[x.key]) ruleLitAt[`${S.gameId}:${x.key}`] = now;
  rulesSeen.vals = { ...cur };
  const out = {};
  for (const x of game.settings) {
    const at = ruleLitAt[`${S.gameId}:${x.key}`];
    if (at && now - at < RULE_LIT_MS) out[x.key] = at - now; // animation-delay（負の数で続きから）
  }
  return out;
}
const litRule = (node, delay) => { node.classList.add('rule-lit'); node.style.animationDelay = `${delay}ms`; };

// ゲストの「この設定にしたい」（2026-11-18 本人の選択。room.md「UI・UX の9回目」）: 待合室で、ゲストが詳細設定の行の「✋」を押すと、ホストの画面のその行に
// 「✋2」と希望した人の名前が出る。決めるのは今までどおりホスト。ホストがその行を変えたら（どの値にでも）その行の ✋ は消える。
// Claude の判断: 送りっぱなしの知らせ（type: 'want'。手の一覧にも部屋の状態にも入れない）。全員の端末が受け取って覚えるが、数を出すのはホストの画面だけで、
// ゲストの画面は自分の ✋ が付いているかだけ出す。部屋を出た人の ✋ は数えない。ホストが入り直した・あとから入ったときの分は覚えていない（もう一度押してもらう）。
// 値が変わったかは各端末が前に描いた値（wantVals）と比べて決めるので、全員で同じ所が消える
const wants = { room: null, map: new Map(), vals: new Map() }; // map: 'ゲーム:項目' → 希望した人の id の Set
function wantSet(g, k) {
  if (wants.room !== S.code) Object.assign(wants, { room: S.code, map: new Map(), vals: new Map() });
  const key = `${g}:${k}`;
  if (!wants.map.has(key)) wants.map.set(key, new Set());
  return wants.map.get(key);
}
// 届いた希望を覚える（外から来た値なので、今あるゲームと項目だけ）。覚えた中身が変わったら true
function noteWant(id, g, k, on) {
  if (typeof g !== 'string' || typeof k !== 'string' || !GAMES[g]?.settings?.some((x) => x.key === k)) return false;
  const set = wantSet(g, k);
  if (set.has(id) === on) return false;
  if (on) set.add(id); else set.delete(id);
  return true;
}
// 値が変わった行の希望を消し、いまの希望した人（部屋にいる人だけ）を返す
function wantersOf(k, value) {
  const set = wantSet(S.gameId, k);
  const key = `${S.gameId}:${k}`;
  if (wants.vals.has(key) && wants.vals.get(key) !== value) set.clear();
  wants.vals.set(key, value);
  return [...set].filter((id) => S.members.includes(id) && id !== S.members[0]);
}
// ゲストが自分の ✋ を付け外しして知らせる
function tellWant(k, on) {
  noteWant(S.myId, S.gameId, k, on);
  send({ type: 'want', g: S.gameId, k, on }, 0);
  render();
}
function wantPart(label, text, x, value) {
  const who = wantersOf(x.key, value);
  if (S.isHost) {
    if (!who.length) return;
    const badge = document.createElement('span');
    badge.className = 'want-badge';
    badge.textContent = `✋${who.length}`;
    badge.title = `${who.map((id) => nameOf(id)).join('・')} がこの設定にしたい`;
    const names = document.createElement('small');
    names.className = 'want-who';
    names.textContent = `✋ ${who.map((id) => nameOf(id)).join('・')} がこの設定にしたい`; // 名前は外から来た文字なので textContent
    text.append(names);
    label.append(badge);
    return;
  }
  if (S.mode !== 'online' || !S.members.includes(S.myId)) return;
  const mine = who.includes(S.myId);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'want-btn' + (mine ? ' on' : '');
  btn.textContent = mine ? '✋ 希望中' : '✋';
  btn.setAttribute('aria-pressed', String(mine));
  btn.setAttribute('aria-label', mine ? `${x.label}: 希望を取り消す` : `${x.label}: この設定にしたいとホストに伝える`);
  btn.onclick = (e) => { e.preventDefault(); tellWant(x.key, !mine); };
  if (mine) label.classList.add('want-on');
  label.append(btn);
}

const RULE_SEG_MAX = 4; // 詳細設定で、札の列にする選び方の数の上限（これより多ければ選ぶ欄）
// 「あり／なし」を押す札に（2026-12-28 本人の選択。room.md「UI・UX の40回目」の5）: あり／なしだけの設定（スイッチの行と、「あり・なし」の2択の行）が FLAG_MIN 個以上あるゲームでは、
// それを1つの札（.flag。data-rule に鍵）ずつの列にまとめ、おまかせのすぐ下に置く（大富豪は16行が 886→319px）。2個までのゲームと、ほかの選び方の行は今までどおり。
// 部屋を作った人は押すと付け外し、ゲストは押すと説明と「✋ 入れたい／無しにしたい」（前は17個の行の全部に ✋ が並んでいた）。説明の文は、最後に押した札の分だけ列の下に1つ出す（S.flagOpen。この端末だけ）。
// Claude の判断: 希望した人の名前（前は行ごとに出していた）は、押さなくても見えるように列の下に「✋ 7渡し … たろう」と並べる（押すと付け外しになり、希望も消えるため）。はじめと変えた札の角に点（色の付いた札でも見える色）
const FLAG_MIN = 3;
// あり／なしだけの設定なら [ありの値, なしの値]、そうでなければ null
function yesNoOf(x) {
  if (!x.choices) return [true, false];
  const of = (name) => x.choices.find((c) => c[1] === name);
  return x.choices.length === 2 && of('あり') && of('なし') ? [of('あり')[0], of('なし')[0]] : null;
}
function ruleFlags(flags, cur, set, lit) {
  const box = document.createElement('div');
  box.className = 'rule-flags';
  const row = document.createElement('div');
  row.className = 'flag-row';
  const online = S.mode === 'online';
  const wanted = []; // [設定, 希望した人の id]
  const openKey = (x) => `${S.gameId}:${x.key}`;
  for (const x of flags) {
    const [yes, no] = yesNoOf(x);
    const on = cur[x.key] === yes;
    const who = online ? wantersOf(x.key, cur[x.key]) : [];
    const mine = who.includes(S.myId);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'flag' + (on ? ' on' : '') + (cur[x.key] !== x.def ? ' chg' : '') + (S.flagOpen === openKey(x) ? ' pick' : '');
    b.dataset.rule = x.key;
    b.textContent = x.label;
    b.title = x.desc ?? '';
    if (S.isHost) { b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(on)); } else {
      b.setAttribute('aria-label', `${x.label}: ${on ? 'あり' : 'なし'}`);
      b.setAttribute('aria-expanded', String(S.flagOpen === openKey(x)));
    }
    if (S.isHost && who.length) wanted.push([x, who]);
    if (S.isHost ? who.length : mine) b.append(Object.assign(document.createElement('i'), { className: 'flag-want', textContent: S.isHost ? `✋${who.length}` : '✋' }));
    if (lit[x.key] !== undefined) litRule(b, lit[x.key]);
    b.onclick = () => {
      if (S.isHost) { S.flagOpen = openKey(x); set(x.key, on ? no : yes); return; }
      S.flagOpen = S.flagOpen === openKey(x) ? null : openKey(x);
      render();
    };
    row.append(b);
  }
  box.append(row);
  const x = flags.find((y) => S.flagOpen === openKey(y));
  if (x) {
    const tip = document.createElement('div');
    tip.className = 'flag-tip';
    const t = document.createElement('span');
    t.innerHTML = `<b>${esc(x.label)}</b> ${esc(x.desc ?? '')}`;
    tip.append(t);
    if (!S.isHost && online && S.members.includes(S.myId)) {
      const mine = wantersOf(x.key, cur[x.key]).includes(S.myId);
      const w = makeButton(mine ? '✋ 希望中' : `✋ ${cur[x.key] === yesNoOf(x)[0] ? '無しにしたい' : '入れたい'}`, () => tellWant(x.key, !mine), mine ? 'primary small' : 'secondary small');
      w.setAttribute('aria-pressed', String(mine));
      if (mine) w.setAttribute('aria-label', `${x.label}: 希望を取り消す`);
      tip.append(w);
    }
    box.append(tip);
  }
  for (const [y, who] of wanted) {
    const line = document.createElement('small');
    line.className = 'want-who flag-who';
    line.textContent = `✋ ${y.label} … ${who.map((id) => nameOf(id)).join('・')}`; // 名前は外から来た文字なので textContent
    box.append(line);
  }
  return box;
}
function rulesPanel(game) {
  const det = document.createElement('details');
  det.className = 'lobby-rules';
  det.open = !!S.rulesOpen;
  det.ontoggle = () => { S.rulesOpen = det.open; syncLook(); };
  const sum = document.createElement('summary');
  sum.textContent = S.isHost ? '詳細設定（ルールを選ぶ）' : '詳細設定（部屋を作った人が選びます）';
  det.append(sum);
  const cur = rulesOf(S.gameId, S.rules);
  const seen = ruleLights(game, cur); // 動きを減らす設定の端末でも、前の値は覚えておく（光らせないだけ）
  const lit = lessMotion() ? {} : seen;
  const set = (key, value) => {
    if (key === 'players') S.playersSet = { ...S.playersSet, [S.gameId]: true }; // もう部屋の人数に合わせない（autoPlayers）
    S.rules = { ...S.rules, [S.gameId]: { ...cur, [key]: value } };
    rememberRules();
    saveRoom();
    sendState();
    render();
  };
  const luck = luckSettings(game);
  if (S.isHost && luck.length) {
    const btn = makeButton('🎲 おまかせ（ルールを抽選）', () => {
      const next = { ...cur };
      for (const x of luck) {
        const opts = x.choices ? x.choices.map(([c]) => c) : [true, false];
        next[x.key] = opts[Math.floor(Math.random() * opts.length)];
      }
      S.rules = { ...S.rules, [S.gameId]: next };
      S.rulesOpen = true;
      rememberRules();
      saveRoom();
      sendState();
      render();
      toast('ルールを抽選しました。もう一度押すと引き直せます');
    }, 'secondary small');
    btn.classList.add('luck-btn');
    det.append(btn);
  }
  if (S.isHost && changedRules(game).length) {
    const back = makeButton('↺ 最初の設定に戻す', () => {
      const { [S.gameId]: _, ...rest } = S.rules;
      S.playersSet = { ...S.playersSet, [S.gameId]: false };
      S.rules = rest;
      rememberRules();
      saveRoom();
      sendState();
      render();
      toast('このゲームの詳細設定を最初に戻しました');
    }, 'secondary small');
    back.classList.add('luck-btn');
    det.append(back);
  }
  // 詳細設定を短く（2026-12-07 本人の選択。room.md「UI・UX の26回目」の3）: 行（.rule-row。data-rule に鍵）は名前と選ぶ部品だけ。あり／なしはスイッチ（role="switch"）、
  // 2〜RULE_SEG_MAX 択は札の列（.rule-seg の .rule-opt。data-i に何番目か）、それより多ければ今までどおり選ぶ欄（select）。説明の文は、名前を押したときだけ行の下に開く（S.ruleOpen。この端末だけ）。
  // 最初と変えた行には点（.chg）。前は、どの行にも説明の文がいつも出ていた（チェックの箱と選ぶ欄）。道具（tools/play-common.mjs の --rule）は data-rule とこの部品（あり／なしの札 .flag も）を押す
  const yesNo = game.settings.filter(yesNoOf);
  const flags = yesNo.length >= FLAG_MIN ? yesNo : [];
  if (flags.length) det.append(ruleFlags(flags, cur, set, lit));
  for (const x of game.settings) {
    if (flags.includes(x)) continue;
    const row = document.createElement('div');
    row.className = 'rule-row' + (cur[x.key] !== x.def ? ' chg' : '');
    row.dataset.rule = x.key;
    const name = document.createElement('button');
    name.type = 'button';
    name.className = 'rule-name';
    name.innerHTML = `<b>${esc(x.label)}</b><span class="rule-q" aria-hidden="true">?</span>`;
    const desc = document.createElement('div');
    desc.className = 'rule-desc' + (S.ruleOpen === x.key ? ' open' : '');
    desc.innerHTML = `<div><p>${esc(x.desc)}</p></div>`;
    name.setAttribute('aria-expanded', String(S.ruleOpen === x.key));
    name.onclick = () => { // 描き直さずに開け閉めする（開く動きが見えるように）
      S.ruleOpen = S.ruleOpen === x.key ? null : x.key;
      for (const d of det.querySelectorAll('.rule-desc')) d.classList.toggle('open', d === desc && S.ruleOpen === x.key);
      for (const b of det.querySelectorAll('.rule-name')) b.setAttribute('aria-expanded', String(b === name && S.ruleOpen === x.key));
    };
    row.append(name);
    if (x.choices && x.choices.length <= RULE_SEG_MAX) {
      const seg = document.createElement('span');
      seg.className = 'rule-seg';
      seg.setAttribute('role', 'radiogroup');
      seg.setAttribute('aria-label', x.label);
      x.choices.forEach(([value, text], i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'rule-opt' + (value === cur[x.key] ? ' on' : '');
        b.dataset.i = String(i);
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(value === cur[x.key]));
        b.textContent = text;
        b.disabled = !S.isHost;
        b.onclick = () => set(x.key, value); // いまの値を押しても決めたことにする（人数は、押すと部屋の人数に合わせなくなる。set の playersSet）
        seg.append(b);
      });
      row.append(seg);
    } else if (x.choices) {
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', x.label);
      x.choices.forEach(([value, text], i) => {
        const opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = text;
        opt.selected = value === cur[x.key];
        sel.append(opt);
      });
      sel.disabled = !S.isHost;
      sel.onchange = () => set(x.key, x.choices[Number(sel.value)][0]);
      row.append(sel);
    } else {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'rule-sw' + (cur[x.key] ? ' on' : '');
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', String(!!cur[x.key]));
      sw.setAttribute('aria-label', x.label);
      sw.disabled = !S.isHost;
      sw.onclick = () => set(x.key, !cur[x.key]);
      row.append(sw);
    }
    if (lit[x.key] !== undefined) litRule(row, lit[x.key]);
    const extra = document.createElement('div'); // 部屋を作った人の画面: この設定にしたい人の名前（wantPart）
    extra.className = 'rule-extra';
    if (S.mode === 'online') wantPart(row, extra, x, cur[x.key]);
    det.append(row);
    if (extra.childNodes.length) det.append(extra);
    det.append(desc);
  }
  const first = Object.values(lit);
  if (first.length && !det.open) litRule(sum, Math.max(...first));
  // 畳んだ詳細設定にも変えたルールを札で（2026-12-02 本人の選択。room.md「UI・UX の19回目」）: 最初と変えたルールを見出しの下に小さな札で並べ、ホストが変えた札は光る。
  // Claude の判断: 開いている間は行そのものが見えるので出さない（style.css の .lobby-rules[open]）。札の字は「？遊び方」の下の一覧（changedRules）と同じ
  const diff = game.settings.filter((x) => cur[x.key] !== x.def);
  if (diff.length) {
    const chips = document.createElement('span');
    chips.className = 'rule-chips';
    for (const x of diff) {
      const c = document.createElement('span');
      c.className = 'rule-chip';
      const v = cur[x.key];
      c.textContent = `${x.label}: ${x.choices ? (x.choices.find(([a]) => a === v)?.[1] ?? String(v)) : v ? 'あり' : 'なし'}`;
      if (lit[x.key] !== undefined) litRule(c, lit[x.key]);
      chips.append(c);
    }
    sum.append(chips);
  }
  if (S.isHost && S.mode === 'online') { // 畳んでいても希望が来ているのが分かるように、見出しにも ✋ の数を出す
    const n = game.settings.reduce((a, x) => a + wantersOf(x.key, cur[x.key]).length, 0);
    if (n) {
      const b = document.createElement('span');
      b.className = 'want-badge';
      b.textContent = `✋${n}`;
      sum.append(' ', b);
    }
  }
  return det;
}

// 人が入ったら札が飛び込む（2026-11-10 本人の選択。room.md「演出・アニメーションの3回目」）: 待合室の人の札（data-m に人の id）のうち、
// 入ったばかりの人の札は上から落ちて収まり、出た人は 👋 と手を振ってから消える（本人の指示で短く。0.55秒）。
// 待合室は何度も描き直すので、入った・出た時刻を覚え（noteMembers。描き直しのたびに部屋の人を見比べる）、経過を animation-delay に入れて続きから動かす。
// 出た人の札は覚えた名前で写しを足し、時間がたったら消す（部屋の人には入っていないので、次の描き直しでは作られない）。
// Claude の判断: 部屋に入った最初の描き直しでは動かさない（もともといた人まで落ちてこないように）。入り直し（replaceMember）も出て入った形で動く
const MEMBER_FX_MS = 550;
const memberSeen = { room: null, ids: [], at: {}, left: [] };
function noteMembers() {
  const now = Date.now();
  if (memberSeen.room !== S.code) Object.assign(memberSeen, { room: S.code, ids: S.members.slice(), at: {}, left: [] });
  for (const id of S.members) if (!memberSeen.ids.includes(id)) memberSeen.at[id] = now;
  for (const id of memberSeen.ids) if (!S.members.includes(id)) memberSeen.left.push({ id, name: nameOf(id), t: now });
  memberSeen.ids = S.members.slice();
  memberSeen.left = memberSeen.left.filter((x) => now - x.t < MEMBER_FX_MS);
}
function memberFx(list, into = list) { // into = 出た人の札を足す列（盤のゲームの待合室は、席の入れ物を見て、観戦の列へ足す）
  if (!list || lessMotion()) return;
  const now = Date.now();
  for (const li of list.querySelectorAll('[data-m]')) {
    const age = now - (memberSeen.at[li.dataset.m] ?? -Infinity);
    if (age < MEMBER_FX_MS) { li.classList.add('m-enter'); li.style.setProperty('--age', `${age}ms`); }
  }
  for (const x of memberSeen.left) {
    const age = now - x.t;
    const li = document.createElement('li');
    li.className = 'm-leave';
    li.style.setProperty('--age', `${age}ms`);
    li.setAttribute('aria-hidden', 'true');
    const wave = document.createElement('span');
    wave.className = 'm-wave';
    wave.textContent = '👋';
    li.append(wave, ' ', x.name); // 名前は外から来た文字なので textContent
    into.append(li);
    setTimeout(() => li.remove(), Math.max(0, MEMBER_FX_MS - age));
  }
}

/* ---------- 待合室の名前の札に、準備OK・👑・🔥・いま見ている物を出す（2026-12-01 本人の選択。room.md「UI・UX の17回目」） ---------- */
// 準備OK: 待つ人（readyNeed）の札は、まだなら点線（.rd-wait）、押したら緑に ✋（.rd-ok）。押したのを見た描き直しで札が跳ねる（.rd-hop。経過を animation-delay に入れて続きから）。
// 👑: この部屋の対局の履歴のいちばん新しい回（= 前の対局）で勝った人。🔥: 連勝（S.streak）がいま選んでいるゲームのものなら2連勝から。
//   Claude の判断: 待合室では顔ぶれ（S.order）がまだ決まらないので、連勝の鍵はゲームだけ見る（顔ぶれが変わって始めれば、連勝はいつもどおり数え直される）。
// いま見ている物: 遊び方を開いている人に 📖、ゲームを変える小窓・詳細設定を開いている人に 🔍（lookWhat。type: 'look' の w で知らせ合う。下の「いま見ている物」の節）。
const READY_HOP_MS = 450;
const readyShown = { round: null, ok: new Set(), hop: {} };
function decorateFaces(list, game) {
  if (!list || S.mode !== 'online') return;
  const need = readyNeed(game);
  const ok = new Set(readyIds());
  const now = Date.now();
  if (readyShown.round !== `${S.code}:${S.round}`) Object.assign(readyShown, { round: `${S.code}:${S.round}`, ok: new Set(ok), hop: {} });
  for (const id of ok) if (!readyShown.ok.has(id)) readyShown.hop[id] = now;
  readyShown.ok = new Set(ok);
  const champs = new Set(S.history?.[0]?.i ?? []);
  const st = typeof S.streak?.key === 'string' && S.streak.key.startsWith(`${S.gameId}:`) ? S.streak.wins ?? {} : {}; // 鍵が文字でない部屋の状態が届いても止まらないように（2026-12-01 の Codex の点検）
  for (const li of list.querySelectorAll('li[data-m]')) {
    const id = li.dataset.m;
    // 部屋を作った人の札に 🔑、自分の札は朱の枠（2026-12-10 本人の選択。room.md「UI・UX の32回目」の10。前は「（あなた・部屋を作った人）」の添え書き）
    if (id === S.myId) { li.classList.add('face-self'); li.insertAdjacentHTML('beforeend', '<span class="sr-only">（あなた）</span>'); } // 読み上げには「あなた」を残す
    if (id === S.members[0]) {
      const k = document.createElement('span');
      k.className = 'face-key';
      k.setAttribute('aria-label', '部屋を作った人');
      k.textContent = '🔑';
      li.append(k);
    }
    if (need.includes(id)) {
      li.classList.add(ok.has(id) ? 'rd-ok' : 'rd-wait');
      if (ok.has(id)) {
        const hand = document.createElement('span');
        hand.className = 'rd-hand';
        hand.setAttribute('aria-label', '準備OK');
        hand.textContent = '✋';
        li.append(hand);
      }
      const age = now - (readyShown.hop[id] ?? -Infinity);
      if (ok.has(id) && age < READY_HOP_MS && !lessMotion() && !li.classList.contains('m-enter')) { li.classList.add('rd-hop'); li.style.setProperty('--hop', `${age}ms`); }
    }
    if (champs.has(id)) {
      const c = document.createElement('span');
      c.className = 'face-crown';
      c.setAttribute('aria-label', '前の対局の勝者');
      c.textContent = '👑';
      li.prepend(c);
    }
    const n = st[id];
    if (Number.isInteger(n) && n >= 2) {
      const f = document.createElement('span');
      f.className = 'face-flame';
      f.textContent = `🔥${n}`;
      f.setAttribute('aria-label', `${n}連勝中`);
      li.append(f);
    }
    const w = id !== S.myId && alive(id) ? lookWhat[id] : null;
    if (LOOK_ICONS[w]) {
      const b = document.createElement('span');
      b.className = 'face-look';
      b.textContent = LOOK_ICONS[w].icon;
      b.title = LOOK_ICONS[w].text;
      b.setAttribute('aria-label', LOOK_ICONS[w].text);
      li.append(b);
    }
    if (S.isHost && oldScreen(id)) { // 読み込んだままの古い画面の人（2026-12-29。verBand の上）
      const o = document.createElement('span');
      o.className = 'face-old';
      o.textContent = '↻ 古い画面';
      li.append(o);
    }
    if (isNewTo(id)) { // このゲームがはじめて（2026-12-03。UI・UX の21回目の節）
      const f = document.createElement('span');
      f.className = 'face-new';
      f.textContent = '🌱 はじめて';
      li.append(f);
    }
    if (offscreen(id)) { // 待合室の名前の札にも 💤（2026-12-07 本人の選択。room.md「UI・UX の26回目」の7）: 順番の帯と同じ決め方（offscreen）で、札を薄くして 💤 を付ける
      const z = document.createElement('span');
      z.className = 'face-away';
      z.textContent = '💤';
      z.setAttribute('aria-label', 'ほかの画面を見ています');
      li.classList.add('away');
      li.title = 'ほかの画面を見ています';
      li.append(z);
    }
    const sig = sigBars(id); // 名前の札に通信の具合の棒（2026-12-02。UI・UX の19回目の節）
    if (sig) li.append(sig);
  }
}

/* ---------- 待合室でいま見ている物（2026-12-01 本人の選択。room.md「UI・UX の17回目」） ---------- */
// 自分が待合室で遊び方を開いている（howto）・ゲームを変える小窓か詳細設定を開いている（pick）を、よそ見の知らせ（type: 'look'）の w に載せて送る。
// 変わったときだけ送り、生存確認の ping とあいさつ（hello）にも載せる（届かなかった分を次の ping で直す・あとから入った人にも分かる）。
// Claude の判断: 対局の画面にいる間は送らない（w: ''）。古い版の端末は w を送らないので、印は出ない。
const LOOK_ICONS = { howto: { icon: '📖', text: '遊び方を読んでいます' }, pick: { icon: '🔍', text: 'ゲームや設定を見ています' } };
const lookWhat = {}; // 人の id → 'howto' | 'pick' | ''（保存しない）
let lookSent = '';
function myLook() {
  if (!S || S.mode !== 'online' || (S.order && !S.lobbyView) || el('screen-play').hidden) return '';
  if (!el('howto').hidden) return 'howto';
  if (document.querySelector('.picker-pop:not(.closing)') || document.querySelector('#board details.lobby-rules[open]')) return 'pick';
  return '';
}
function syncLook() {
  const w = myLook();
  const nw = myNew();
  if (w === lookSent && nw === nwSent) return;
  lookSent = w;
  nwSent = nw;
  if (S?.conn === 'ready') send({ type: 'look', hid: isHidden(), w: w || undefined, nw: nw || undefined });
}

/* ---------- 待合室で「このゲームがはじめて」の人に印（2026-12-03 本人の選択。room.md「UI・UX の21回目」） ---------- */
// 待合室にいる間、いまのゲームをこの端末で一度も遊んでいなければ（records.js の games。ホームの「まだ遊んでいない」点と同じ見方）、そのゲームの id を
// いま見ている物と同じ知らせ（look・ping・hello）の nw に載せる。受け取った側は newTo に覚え、nw がいまのゲームと同じ人の名前の札に「🌱 はじめて」を付ける（decorateFaces）。
// Claude の判断: 自分の札にも付ける。CPU には付けない。対局の画面では送らない（nw: ''）。古い版の端末は nw を送らないので、印は出ない
const newTo = {}; // 人の id → はじめてのゲームの id（保存しない）
let nwSent = '';
function myNew() {
  if (!S || S.mode !== 'online' || (S.order && !S.lobbyView) || el('screen-play').hidden || !GAMES[gameNow()]) return '';
  return playedGames()[S.gameId]?.p > 0 ? '' : S.gameId;
}
const isNewTo = (id) => !isCpu(id) && (id === S.myId ? !!myNew() : alive(id) && newTo[id] === gameNow());

// 「部屋の人」を名前の札にまとめる（2026-12-08 本人の選択。room.md「UI・UX の28回目」の2）: 隠す・通報・退出（退出はホストだけ）は、
// 名前を押すと出る小さな札（openProfile）の下に置く。前の、畳んだ「部屋の人」の一覧（1人1行に字のボタン3つ）はやめた。
// Claude の判断: 名前の札を開ける名前（順番の帯・待合室の名前の札）が盤に出ていない人がいるとき（観戦の人・番の帯の無い遊びなど）だけ、
// その画面に「部屋の人」の名前の札の列（.member-chips）を出す。全員の名前がもう出ていれば何も足さない（通報と隠すに必ず届くように。App Store の審査 1.2）。
// 盤に出ているかは el('board') の中の data-m で見る（描き直しの途中なので、位置や大きさは測らない）
const PROFILE_SEL = '.turn-card[data-m], .lobby-list li[data-m], .lobby-faces li[data-m]';
function appendMemberPanel() {
  if (S.mode !== 'online') return;
  const others = S.members.filter((id) => id !== S.myId);
  if (!others.length) return;
  // 順番の帯は盤の外（#status）にあるので、そちらも見る（2026-12-08 の Codex の点検。前は帯に全員出ていても列を出していた）
  const shown = new Set([el('board'), el('status')].flatMap((r) => [...r.querySelectorAll(PROFILE_SEL)]).map((e) => e.dataset.m));
  if (others.every((id) => shown.has(id))) return;
  const box = document.createElement('div');
  box.className = 'member-panel';
  const cap = document.createElement('span');
  cap.textContent = '部屋の人';
  const list = document.createElement('ul');
  list.className = 'lobby-faces member-chips';
  for (const id of others) {
    const li = document.createElement('li');
    li.dataset.m = id;
    li.textContent = nameOf(id);
    li.className = 'can-profile';
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    list.append(li);
  }
  box.append(cap, list);
  menuCtl().append(box);
}

// 「この人を隠す」（2026-10-21 本人の決定。App Store の審査 1.2 の締め出し）: 自分の画面だけ、その人の名前を伏せ、言葉・絵・リアクションを出さない。
// Claude の判断: 部屋ごとに覚える（S.hidden。人の id は部屋に入るたびに変わるので、部屋をまたいでは覚えられない。同じ部屋への入り直しは replaceMember と swaps で続ける）。ほかの人には送らない。
const HIDDEN_NAME = '🙈 隠した人';
function toggleHidden(id) {
  const was = !!S.hidden?.includes(id);
  const ids = [id, ...Object.keys(S.swaps ?? {}).filter((x) => S.swaps[x] === id)]; // 出て入り直した人は、前の id の席の名前も一緒に
  S.hidden = was ? S.hidden.filter((x) => !ids.includes(x)) : [...new Set([...(S.hidden ?? []), ...ids])];
  saveRoom();
  boardStale = true;
  toast(was ? '隠すのをやめました' : 'この人の名前・言葉・絵を、あなたの画面だけで隠しました');
  render();
}

// 入り直してきた人（新しい id）に、前の id の席・成績・名前を引き継がせる。前の id の画面がまだ開いていれば、部屋を出てもらう
function replaceMember(old, neu, name) {
  const swap = (id) => (id === old ? neu : id);
  const rekey = (o) => (o && typeof o === 'object' && old in o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [swap(k), v])) : o);
  S.members = S.members.map(swap);
  S.names = rekey(S.names);
  if (name) S.names[neu] = name;
  if (S.order) S.order = S.order.map(swap);
  if (S.pick) S.pick = S.pick.map(swap);
  if (S.line) S.line = S.line.map(swap);
  if (S.bench) S.bench = S.bench.map(swap); // 観戦に回した人が入り直しても観戦のまま（2026-11-03 本人の依頼）
  if (S.away) S.away = S.away.map(swap);
  if (S.history) S.history = swapHistory(S.history, swap); // 名前の札の「勝った遊び」が入り直しで消えないように（2026-11-18 の Codex の点検）
  if (S.tally) S.tally = swapTally(S.tally, swap);
  S.marks = rekey(S.marks);
  S.votes = rekey(S.votes);
  if (S.draw) S.draw = { ...S.draw, by: swap(S.draw.by), votes: rekey(S.draw.votes) };
  S.devs = rekey(S.devs);
  S.beg = (S.beg ?? []).map(swap);
  if (S.ready) S.ready = { ...S.ready, ids: S.ready.ids.map(swap) };
  if (S.streak) S.streak = { ...S.streak, key: String(S.streak.key).split(':').map((s) => s.split(',').map(swap).sort().join(',')).join(':'), wins: rekey(S.streak.wins) }; // 連勝（streakKey は顔ぶれの id を並べ替えた形）
  if (S.again) S.again = { ...S.again, ids: S.again.ids.map(swap), ...(S.again.ads ? { ads: S.again.ads.map(swap) } : {}) }; // 「✅ もう一回」の OK
  S.carry = rekey(S.carry); // 前の順位（大富豪のカード交換など）
  if (S.hidden) S.hidden = S.hidden.map(swap);
  S.viewId = swap(S.viewId); // 「⇅ 盤の向き」で下に来る人
  S.watchId = swap(S.watchId); // 観戦の「👀 見る画面」
  S.swaps = Object.fromEntries([...Object.entries(S.swaps ?? {}).map(([k, v]) => [k, swap(v)]), [old, neu]]); // 前の id → 今の id。ゲストの画面の「隠す」も続くように state で送る。部屋を出た人の分も捨てない（joinBack）
  if (S.colorKeep?.of) S.colorKeep = { ...S.colorKeep, of: rekey(S.colorKeep.of) }; // 入り直しても次の対局で前の色のまま（seatColorsFor）
  S.teams = rekey(S.teams); // 入り直してもホストが決めたチームの組のまま（2026-12-04 の Codex の点検）
  S.lookTook = rekey(S.lookTook);
  S.seen[neu] = Date.now();
  delete S.seen[old];
  send({ type: 'replaced', to: old });
}

// 退出させる（2026-10-26 本人の依頼で、また入れる形と、この部屋に二度と入れない形を選べるようにした）
function kick(id) {
  askChoice(`${nameOf(id)} を部屋から退出させますか？`, '「締め出す」と、その端末からはこの部屋に二度と入れません。', [
    ['退出させる（また入れる）', () => doKick(id, false)],
    ['締め出す（もう入れない）', () => doKick(id, true), 'danger'],
  ]);
}
function doKick(id, ban) {
  if (!S?.members.includes(id)) return;
  if (ban) {
    S.banned = [...(S.banned ?? []), id];
    if (S.devs?.[id]) S.bannedDevs = [...(S.bannedDevs ?? []), S.devs[id]];
  }
  const before = S.members.slice();
  S.members = S.members.filter((m) => m !== id);
  lobbyChime(before);
  send({ type: 'kick', to: id, ban });
  saveRoom();
  sendState();
  render();
}

// いくつかのボタンから1つ選ぶ小窓（名前を聞く小窓と同じ見た目）。buttons = [[文字, 押したとき, 見た目], …]。「やめる」はいつも足す
function askChoice(title, note, buttons, cancelText = 'やめる') {
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.innerHTML = '<div class="invite-box choice-box"><p class="invite-title"></p><p class="invite-note"></p><div class="invite-actions choice-actions"></div></div>';
  pop.querySelector('.invite-title').textContent = title;
  pop.querySelector('.invite-note').textContent = note;
  const acts = pop.querySelector('.invite-actions');
  for (const [text, fn, cls] of buttons) acts.append(makeButton(text, () => { closeInvite(); fn(); }, cls ?? 'primary'));
  if (cancelText) acts.append(makeButton(cancelText, closeInvite, 'secondary'));
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  document.body.append(pop);
}

// 自分が退出させられたとき。ban = 締め出された（この部屋に二度と入れない）
function onKicked(ban = true) {
  noteSeen();
  if (ban) try { localStorage.setItem(kickedKey(S.code), '1'); } catch { /* 無視 */ }
  forgetRoom(S.code);
  const net = S.net;
  setTimeout(() => net?.close(), 300);
  dropBack();
  stopLive(); // エアホッケー・紙相撲の時計と resize の登録を片付ける（2026-11-19 の Codex の点検）
  S = null;
  nameOpen = false; // 部屋の名前の欄は、次の部屋では閉じたまま始める（2026-12-08 の Codex の点検）
  closeProfile(); // 名前を押すと出る小さな札も閉じる（退出させられたときは renderHome を通らず、札が残って「隠す」で止まった。同じ点検）
  tabNote = ''; // 前の部屋の「● 始まりました」などをタブの名前に残さない（すぐあとの setTurnTitle(false) が書き直す。同じ点検）
  syncDrawPop(); // 遊びの抽選の小窓が出ていれば消す
  setTurnTitle(false);
  setUrlRoom(null);
  showScreen('home');
  askYesNo({ // 前はブラウザの知らせの窓（2026-12-07。UI・UX の26回目の6）
    title: ban ? '部屋から締め出されました' : '部屋から退出させられました',
    say: ban ? '部屋を作った人が締め出しました（この部屋にはもう入れません）' : '部屋を作った人が退出させました',
    pic: '<div class="leave-pic ask-door" aria-hidden="true"><span class="ad-door">🚪</span><span class="lv-mini me">あなた</span></div>', yes: 'OK', no: null,
  });
}

/* ---------- ゲームを変える小窓（2026-11-16 本人の依頼「ホスト、待機室から遊びを探すのが大変」。分かれ目は Claude の問いに本人が推奨どおり答えた） ---------- */
// 105個が1列に並ぶ選択欄をやめ、ボタンで小窓を開いて、ホームと同じ検索の欄・仲間へ飛ぶボタン・絵の札で選ぶ（filterGames・gameTile と同じ部品）。
// 札を押したらすぐ切り替える。投票のあるゲームは一番上の段にまとめて札に 🗳 の数を出し、いまの人数で始められない札は薄くして「あと◯人」を出す（押せるまま）。
// Claude の判断: 段の順は 投票 → ★お気に入り → 仲間（お気に入り・投票の段の札は仲間の中にも残す。ホームと同じ）。いまのゲームの札には枠を付ける。
//   開いている間に届いた投票は出し直さない（開き直せば出る）。検索の欄に自分で focus を移すのは PC だけ（iPhone で勝手にキーボードを出さない）。
function gameSelect() {
  const b = makeButton(S.und ? '🔍 ゲームを選ぶ' : '🔄 ゲームを変える', () => openGamePicker(), 'secondary');
  b.setAttribute('aria-label', S.und ? 'ゲームを選ぶ' : 'ゲームを変える');
  return b;
}
// 部屋の中で遊びを選んだ（ゲームを変える小窓・開けた遊びの小窓・閉じた遊びの小窓の「この遊びにする」）
function pickRoomGame(id) {
  closeInvite();
  if (!S || id === gameNow()) return;
  // 日替わりの遊び（unlock.js）: ホストが開けていない遊び。ホストには開け方の小窓を出し、開けたらそこから選べる。ゲストには一言だけ
  if (!roomOpen(id)) {
    if (S.isHost || S.mode !== 'online') openGameSheet(id, { room: true });
    else toast('🔒 ホストが開けていない遊びです');
    return;
  }
  if (!S.isHost && S.mode === 'online') { // ゲストはホストに頼む（だれでもゲームを変えられる部屋の待合室だけ。roomTogglesPanel）
    if (S.freePick && !S.order) send({ type: 'pickGame', g: id, round: S.round });
    return;
  }
  const st = replay(S);
  const playing = st && S.moves.length && !GAMES[S.gameId].result(st);
  if (playing) {
    const mark = roomMark();
    askYesNo({ title: 'ゲームを変えますか？', say: '対局の途中です', yes: '変える', no: '続ける' }).then((ok) => { if (ok && sameRoom(mark) && (S.isHost || S.mode !== 'online') && roomOpen(id)) newRound(id, { lobby: true }); });
    return;
  }
  newRound(id, { lobby: true });
}
// voting = ゲストの投票（votedTiles の上）。見出しと、札を押したときだけが違う
function openGamePicker(voting = false) {
  closeInvite();
  const title = voting ? '遊びたいゲームに投票' : S?.und ? 'ゲームを選ぶ' : 'ゲームを変える';
  const favs = favorites();
  const votes = S.mode === 'online' ? voteCounts() : {};
  const pop = document.createElement('div');
  pop.className = 'invite-pop picker-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', title);
  const box = document.createElement('div');
  box.className = 'invite-box game-picker';
  const find = document.createElement('div');
  find.className = 'picker-find';
  const head = document.createElement('div');
  head.className = 'picker-head';
  const h = document.createElement('h3');
  h.textContent = title;
  head.append(h);
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'game-search';
  search.placeholder = '🔍 ゲームを探す（例: しょうぎ・カード）';
  search.autocomplete = 'off';
  search.spellcheck = false;
  search.enterKeyHint = 'search';
  search.setAttribute('aria-label', 'ゲームを探す');
  const cats = document.createElement('div');
  cats.className = 'game-cats';
  const num = document.createElement('p'); // さがした本数（showHits）
  num.className = 'hit-n';
  num.setAttribute('role', 'status');
  num.hidden = true;
  find.append(head, search, cats, num);
  const list = document.createElement('div');
  list.className = 'pick-list';
  const hits = document.createElement('div');
  hits.className = 'tiles game-hits';
  hits.hidden = true;
  const none = document.createElement('p');
  none.className = 'game-search-none';
  none.textContent = '見つかりませんでした';
  none.hidden = true;
  // 投票の一覧には、部屋を作った人が開けていない遊び（アプリ版の日替わりの遊び。投票できない 🔒 の札が100本を超える）を並べない。字でさがしたときは 🔒 を付けて出す
  const ready = (ids) => ids.filter((id) => GAMES[id].ready && (!voting || roomOpen(id)));
  const voted = ready(GAME_ORDER.filter((id) => votes[id])).sort((a, b) => votes[b] - votes[a]);
  const groups = [
    ['vote', '🗳 みんなの投票', voted],
    ['fav', '★ お気に入り', ready(GAME_ORDER.filter((id) => favs.includes(id)))],
    ...CATEGORIES.map((c) => [c.key, c.name, ready(GAME_ORDER.filter((id) => c.ids.includes(id)))]),
  ];
  const pick = voting ? voteFor : pickRoomGame;
  // 小窓の札（いまのゲームの枠・投票の数・「あと◯人」の印つき）。下の「もしかして」の札も同じ形
  const pickerTile = (id) => {
    const t = gameTile(id, favs.includes(id), () => pick(id));
    t.dataset.peek = id; // 長押しで遊び方の図（2026-12-10。UI・UX の30回目の2）
    const g = GAMES[id];
    const notes = [];
    if (id === gameNow()) {
      if (voting) { t.disabled = true; t.classList.add('cant'); } else { t.classList.add('current'); t.setAttribute('aria-current', 'true'); } // いまのゲームには投票できない（枠を付けると、自分の票の枠と見分けられない）
      notes.push('いまのゲーム');
    }
    if (votes[id]) {
      const v = document.createElement('span');
      v.className = 'tile-vote';
      v.textContent = `🗳${votes[id]}`;
      t.append(v);
      notes.push(`投票${votes[id]}`);
      if (voting && S.votes?.[S.myId] === id) { t.classList.add('mine'); notes.push('あなたの票。押すと取り消し'); }
    }
    if (S.mode === 'online' && !playableNow(g) && roomOpen(id)) {
      const need = Math.max(g.live ? 2 : g.minPlayers, 2) - S.members.length;
      t.classList.add('cant');
      const n = document.createElement('span');
      n.className = 'tile-need';
      n.textContent = need > 0 ? `あと${need}人` : '人数が足りない';
      t.append(n);
      notes.push(n.textContent);
    }
    if (notes.length) t.setAttribute('aria-label', `${g.name}（${notes.join('・')}）`);
    return t;
  };
  const maybe = document.createElement('div');
  maybe.className = 'game-maybe';
  maybe.hidden = true;
  for (const [key, name, ids] of groups) {
    if (!ids.length) continue;
    const sec = document.createElement('section');
    sec.className = 'game-cat';
    sec.dataset.cat = key;
    const hd = document.createElement('h3');
    hd.className = 'cat-h';
    hd.textContent = `${name}（${ids.length}）`;
    const grid = document.createElement('div');
    grid.className = 'tiles';
    for (const id of ids) grid.append(pickerTile(id));
    sec.append(hd, grid);
    list.append(sec);
    if (key === 'fav' || key === 'vote') continue; // 上の段なので、飛ぶボタンは要らない
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'cat-btn';
    b.dataset.cat = key;
    catFace(b, key);
    // 検索の帯の下に見出しが来るように、小窓の中を送る（小窓の中が動く。ホームのように画面は動かない）
    b.onclick = () => box.scrollBy({ top: hd.getBoundingClientRect().top - find.getBoundingClientRect().bottom - 6, behavior: lessMotion() ? 'auto' : 'smooth' });
    cats.append(b);
  }
  // ホームの filterGames と同じ探し方（名前・読み・説明。結果は1つの段）
  search.oninput = () => {
    const q = toHira(search.value);
    const found = q ? searchHits(q) : [];
    box.classList.toggle('hitting', !!q);
    showHits(hits, num, q, search.value, found, pickerTile);
    none.hidden = !q || found.length > 0;
    showMaybe(maybe, q && !found.length ? nearGames(q) : [], pickerTile); // もしかして（2026-12-06。ホームの一覧の節）
    box.scrollTop = 0;
  };
  box.append(find, none, maybe, hits, list, closeBar());
  pop.append(box);
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  syncLook();
  if (!matchMedia('(pointer: coarse)').matches) search.focus({ preventScroll: true });
}

// ゲームのルーレット（2026-10-06 本人の決定）: 待合室でホストが押すと、いまの部屋の人数で遊べるゲームから1つを抽選して切り替える。
// Claude の判断: いまのゲームは外す。CPU を入れられないゲームは人がそろっているときだけ、エアホッケー（CPU を選べるのは3人のときだけ）は2人以上いるときだけ。
// いまの部屋の人数で遊べるか（遊びの抽選も使う）
const playableNow = (g) => g.ready && (!g.noCpu || S.members.length >= g.minPlayers) && (!g.live || S.members.length >= 2);
// 部屋で遊べる遊びか（日替わりの遊び。2026-12-04 本人の決定「解放者がホストならゲストは遊べる」。unlock.js）: ホストが開けている遊びだけ。
// ホストと同じ画面の対局は自分の端末で見て、ゲストはホストが state の open で送った一覧で見る（null は全部。選ぶのはホストの端末で、pickGame もホストが確かめる）
const roomOpen = (id) => (!S || S.mode !== 'online' || S.isHost ? isOpen(id) : !S.hostOpen || S.hostOpen.includes(id));
// 2026-12-10 から、ボタンは待合室の「いま選んでいるゲーム」の札の「🎰 抽選」の中の「🎲 すぐ決める」（lobbyPickRow。UI・UX の32回目の5）
const rouletteIds = () => (S?.isHost ? GAME_ORDER.filter((id) => playableNow(GAMES[id]) && roomOpen(id) && id !== gameNow()) : []);
function roulette() {
  const ids = rouletteIds();
  if (!ids.length || S.order) return;
  const id = ids[Math.floor(Math.random() * ids.length)];
  send({ type: 'drawn', g: id, tie: false }); // ゲストの帯も「に決まりました」と言うように（2026-12-22 の点検。前はゲストだけ「に変わりました」だった）
  drawnToast(id, false); // 上の帯が「に決まりました」と言う（下のお知らせは 2026-12-22 にやめた。drawnToast の上）
  newRound(id, { lobby: true });
}

/* ---------- 2回押して置く・相手の迷いが見える（2026-11-11 本人の選択。room.md「UI・UX の4回目」） ---------- */
// 2回押して置く（見やすさの twoTap。TWO_TAP_GAMES だけ）: onBoardMove に来た手を1回目は置かずに覚え（tapGhost）、同じ手がもう一度来たら置く。
//   覚えた手は、その手を当てた局面を画面に出ない入れ物に描いて、いまの盤で空いていたのに埋まる所の中身を写して薄く出す（.tap-ghost）。
//   埋まる所は、2つの盤を根元から同じ並びで降りて探す（子の数が違えばそこで止める。四目並べの列のような入れ物の中まで見るため）。
//   埋まるマスが見つからないときは、押した物に輪を付ける（.tap-ghost-ring）。新しい手が来たら（ghostKey が変わったら）忘れる。
// 相手の迷いが見える（詳細設定 peek。util.js の PEEK_SETTING）: 番の人の端末が、つまんでいる駒（ゲームが o.peek({ f, d, a }) で知らせる）か
//   2回押しの1回目の手（{ m }）を送りっぱなしで送り、受け取った端末は描き直して、ゲームに o.peekIn で渡す（{ m } は main.js が .peek-ghost で出す）。
//   Claude の判断: 同じ中身は続けて送らない。局面が進んだら（ghostKey が変わったら）出さない。自分が送ったものは出さない。
const TWO_TAP_GAMES = new Set(['tictactoe', 'connect4', 'reversi', 'gomoku', 'cube4', 'dots', 'akari', 'tasuu', 'yajirushi', 'shio', 'katamuki', 'kousen']);
let tapGhost = null; // { k: どの局面か, sig: 手の JSON, move, at: 押した物の場所 }
let lastTap = null; // 盤の中で最後に押した物（押した手の印を付けるため。onclick より先に捕まえる）
el('board').addEventListener('click', (e) => { lastTap = e.target; }, true);
const ghostKey = () => `${timerKey()}:${S.moves.length}:${S.undo ?? 0}`;
const twoTapOn = (game) => !!viewPref.twoTap && TWO_TAP_GAMES.has(S.gameId) && !game.multi && !game.live;
// noPeek(詳細設定) が true のゲームは使わない（2026-11-27。隠し灯り・一斉に置くのように、1回目に押した所を見せると隠した手が分かってしまう遊び方）
const peekOn = () => S?.mode === 'online' && !!GAMES[S.gameId]?.settings?.some((x) => x.key === 'peek') && rulesOf(S.gameId, S.rules).peek !== 'off'
  && !GAMES[S.gameId].noPeek?.(rulesOf(S.gameId, S.rules));
function tapFirst(game, move) {
  if (!twoTapOn(game)) return false;
  const sig = JSON.stringify(move);
  if (tapGhost?.k === ghostKey() && tapGhost.sig === sig) { tapGhost = null; return false; }
  const all = [...el('board').querySelectorAll('*')];
  tapGhost = { k: ghostKey(), sig, move, at: lastTap ? all.indexOf(lastTap) : -1 };
  sendPeek({ m: move });
  render();
  return true;
}
let peekSent = '';
function sendPeek(d) {
  if (!peekOn()) return;
  const me = myPlayer();
  if (!Number.isInteger(me) || me < 0) return;
  const sig = ghostKey() + JSON.stringify(d);
  if (sig === peekSent) return;
  peekSent = sig;
  send({ type: 'stream', gameId: S.gameId, round: S.round, d: { peek: d, k: S.moves.length, u: S.undo ?? 0 } }, 0);
}
function onPeek(msg) {
  if (msg.gameId !== S.gameId || msg.round !== S.round || !msg.d || typeof msg.d.peek !== 'object' || !msg.d.peek) return;
  const was = peekInNow();
  S.peekIn = { k: `${timerKey()}:${msg.d.k}:${msg.d.u}`, d: msg.d.peek, from: msg.from };
  // 何も見せていない所へ「何もつまんでいない」が届いたときは描き直さない（2026-12-08。重さの手番で相手が取ったあとも続けて番を持つと、相手の端末が手のすぐあとにこれを送り、
  // 届いたばかりの手の動き（駒が滑る・重りが飛ぶ・時計の印が進む）を描き直しで消していた。画面に出す中身は変わらない）
  if (blankPeek(was) && blankPeek(S.peekIn.d)) return;
  if (S.peekIn.k === ghostKey() && peekOn()) render();
}
const blankPeek = (d) => !d || Object.values(d).every((v) => v === null || v === undefined);
const peekInNow = () => (S.peekIn && S.peekIn.k === ghostKey() && S.peekIn.from !== S.myId && peekOn() ? S.peekIn.d : null);
function drawGhosts(game, st, board) {
  if (game.multi || game.live) return;
  if (tapGhost && tapGhost.k === ghostKey() && twoTapOn(game)) ghostOne(game, st, board, tapGhost.move, 'tap-ghost', tapGhost.at);
  const pk = peekInNow();
  if (pk && pk.m !== undefined && TWO_TAP_GAMES.has(S.gameId)) ghostOne(game, st, board, pk.m, 'peek-ghost', -1);
}
function ghostOne(game, st, board, move, cls, at) {
  // noGhost(局面, 手) が true の手は、当てた局面を描かず押した物に輪だけ付ける（2026-11-27。当てると隠した物が開く手: 隠し灯りの最後の1つ・一斉に置くの回がそろう手）
  if (game.noGhost?.(st, move)) { if (at >= 0) board.querySelectorAll('*')[at]?.classList.add(cls + '-ring'); return; }
  let next = null;
  // ghostBase(局面): 番の人から見えない物を除いた局面に当てる（灯りの陣取りの隠し灯り。2026-11-30）
  try { next = game.apply(game.ghostBase ? game.ghostBase(st) : st, move); } catch { next = null; }
  if (!next) return;
  const tmp = document.createElement('div');
  try { game.render(tmp, next, { canMove: false, onMove() {}, fresh: false, ...watchView(game), view: boardView(game), names: boardNames() }); } catch { return; }
  const empty = (c) => !c.textContent.trim() && !c.children.length;
  // 中身を持たず印（class）だけで埋まったと描く物（点と線の線）は、ゲームが data-fill を付けて知らせる（2026-11-11 Codex の点検。前は相手の迷いが何も出なかった）
  const filled = (c) => c.dataset?.fill !== undefined;
  const pairs = [];
  // data-noghost を付けた物（光線の鏡の光の絵）は並びの比べから外す（1手目のあとは光が無く、2手目を当てた盤にだけ光が増えて子の数がずれ、薄い鏡が出なかった。2026-12-04 の Codex の点検）
  const kids = (e) => [...e.children].filter((c) => !c.hasAttribute('data-noghost'));
  const walk = (x, y) => {
    if (filled(y) && !filled(x)) { pairs.push([x, y]); return; }
    if (empty(x)) { if (!empty(y)) pairs.push([x, y]); return; }
    const xs = kids(x), ys = kids(y);
    if (xs.length !== ys.length) return;
    for (let i = 0; i < xs.length; i++) walk(xs[i], ys[i]);
  };
  walk(board, tmp);
  for (const [c, y] of pairs) {
    const copy = [...y.childNodes].map((x) => x.cloneNode(true));
    // 写した物から、動きの鍵と「最後の手」「動き」の印を外す（薄い石に最後の手の点が付かないように）
    for (const x of copy) if (x.nodeType === 1) for (const e of [x, ...x.querySelectorAll('*')]) {
      for (const k of ['data-fly', 'data-fly-from', 'data-last', 'id']) e.removeAttribute(k);
      e.classList.remove('last', 'pop', 'flip', 'drop', 'win');
    }
    c.replaceChildren(...copy);
    c.classList.add(cls);
    // 印だけで描く物は、埋まった印を写して薄く出す（.ghost-fill）
    if (filled(y) && !y.childNodes.length) {
      for (const k of y.classList) if (!['last', 'pop', 'flip', 'drop', 'win'].includes(k)) c.classList.add(k);
      c.classList.add('ghost-fill');
    }
  }
  if (!pairs.length && at >= 0) board.querySelectorAll('*')[at]?.classList.add(cls + '-ring');
}

/* ---------- 操作 ---------- */

// 打ったばかりの自分の手（2027-01-01）: 同時に動くゲームのゲストの手は、ほかの人の手とすれ違うと、ホストが足し直した一覧が届くまで約0.5秒、手の一覧から消える（onMoves の「ホストに合わせる」）。
// その間も、画面に出す分にだけ足しておく（render。一覧は変えず、送りもしない）。前は、ブレーキを押した自分の車が走り直す・止めた数字が「?.??」とボタンに戻る、が一瞬見えていた
// 届かずに消えた手は、これで元に戻る（押し直せる）。ホストが足し直した一覧は、自分とホストの通信の遅れの合計だけ後に届くので、遅い通信ではその分のばす（2027-01-01。のばさないと、遅れの合計が1.5秒を超える部屋で、
// 自分の手で全員そろって出た答えと点が、途中で消えてまた出た）。6秒まで（切れかけの長い遅れで、届かなかった手がいつまでも残らないように）
const mineMs = () => Math.min(6000, Math.max(1500, (S.rtt ?? 0) + (rttOf[S.members[0]] ?? 0) + 500));
// 自分の画面で手を数え、局面に入るまで送り直すゲーム。足すと、届かなかった手に気づくのが遅れる（画面も自分の数で描いていて、消えても戻らない）
const OWN_RETRY = new Set(['beach', 'bombs', 'darts', 'fusen', 'hane', 'iromizu', 'kabu', 'keshigomu', 'kingyo', 'mizukiri', 'oekaki', 'slotcar', 'somen', 'strike', 'suika', 'tamaire', 'tower', 'tsoccer', 'yuki']);
let mineJust = { key: '', list: [] }; // list = { m: 手, at: 打った時刻, i: 一覧の何番目に足したか }
let mineTimer = 0;
const mineKey = () => `${timerKey()}:${S.undo ?? 0}`;
function keepMine(m) {
  if (S.mode !== 'online' || S.isHost || OWN_RETRY.has(S.gameId)) return;
  if (mineJust.key !== mineKey()) mineJust = { key: mineKey(), list: [] };
  mineJust.list.push({ m, at: Date.now(), i: S.moves.length - 1 });
}
function withMine(game, st, add) { // add: 足した手をここへ入れて返す（onBoardMove）
  if (!st || S.mode !== 'online' || S.isHost || !mineJust.list.length || mineJust.key !== mineKey() || !(game.realtime || game.anytime || game.concurrent?.(st))) return st;
  const old = Date.now() - mineMs();
  let out = st, last = 0;
  mineJust.list = mineJust.list.filter((x) => {
    if (x.at <= old) return false;
    if (S.moves.slice(x.i).some((m) => sameMove(m, x.m))) return true;
    const next = game.apply(out, x.m);
    if (!next) return false; // 断られた手は忘れる（スピードで先を越された札が、山が進んだあとに出て見えないように）
    out = next;
    last = x.at;
    add?.push(x.m);
    return true;
  });
  if (last) mineTimer ||= setTimeout(() => { mineTimer = 0; if (S) render(); }, last - old);
  return out;
}

function pushMove(move) {
  S.moves.push(move);
  keepMine(move);
  saveRoom();
  if (S.mode === 'online') sendMoves();
  render();
}

// 汚い言葉のふるい（2026-10-21 本人の決定）: 人が自由に打った言葉は送る前に確かめる。ゲームの id → [手の中の欄, 一覧の種類]。
// 受け取った側では、各ゲームが filter.js の shown で当たった所を隠す（ゲームを足したら両方に足す）。
const FREE_TEXT = { umigame: [['text', 'sentence'], ['q', 'sentence'], ['a', 'sentence']], oekaki: [['text', 'short']], wordwolf: [['text', 'short']], ishin: [['text', 'short']], jinro: [['text', 'sentence']], oogiri: [['text', 'sentence']], kachikan: [['text', 'short']] };
const badText = (move) => (FREE_TEXT[S.gameId] ?? []).some(([k, kind]) => typeof move?.[k] === 'string' && isBad(move[k], kind));

function onBoardMove(move) {
  if (!S) return; // 部屋を出たあとに、ゲームの時計やキーの処理から届いた手（2026-11-19 Codex の点検）
  if (badText(move)) { toast(BAD_TEXT_NOTE); return; }
  const game = GAMES[S.gameId];
  const add = []; // 画面にだけ足してある自分の手。自分が最後の1人だと画面だけ先に次の回へ進むので、その手も入った局面で調べ、一覧にも入れてから打つ（2027-01-01。入れないと、次の回が見えてすぐ押した手が黙って捨てられた）
  const st = withMine(game, replay(S), add);
  // 番でなくても送れる手（ゲームの anytime。ババ抜きの手札の並べ替え。2026-11-16）
  const any = !!st && game.multi && !S.full && !game.result(st) && myPlayer() !== SPECTATOR && !awayMe() && !!game.anytime?.(st, myPlayer(), move);
  if (!st || (!any && !canMove(game, st, game.result(st)))) return;
  if (game.multi) move = { ...move, p: myPlayer() };
  if (!game.apply(st, move)) return;
  // 2回押して置くの1回目（2026-11-11）。参りましたは確かめの窓を出しているので2回押しにしない（2026-11-12 の Codex の点検）
  if (move.give !== true && tapFirst(game, move)) { haptic('tap'); return; }
  haptic('tap');
  S.moves.push(...add);
  markSending(); // 手が届いたかの印（2026-11-11）。一覧の長さで見るので、手を足したあとに
  pushMove(move);
}

// ホストの端末だけが CPU（と部屋を出た人の席）の手を考える
let cpuSeq = 0;
// CPU の入らないゲーム（お絵描き当て・ウミガメのスープなど）で待合室を見に行った人の席は、10秒たつまで代わりに打たない（2026-12-25。1〜1.5秒で「降りる」「答えを明かす」が
// 送られ、待合室を2秒見て戻るだけで回や対局が終わっていた）。部屋を出た人の席は今までどおりすぐ打つ
const LOOK_MS = 10000;
const lookLeft = (game, id) => (game.noCpu && S.members.includes(id) && S.away?.includes(id) ? Math.max(0, (S.cpuTook?.[id] ?? 0) + LOOK_MS - performance.now()) : 0);
function scheduleCpu(game, st, res) {
  if (!S.isHost || S.mode !== 'online' || !S.order || res) return;
  // 席ごとの、CPU が打ち始めた時刻。cpu() と cpuDelay() に渡し、途中から代わった CPU が過ぎた時刻に答えないようにする（party.js の cpuAt）
  const took = (S.cpuTook ??= {});
  for (const id of S.order) if (cpuPlays(id)) took[id] ??= performance.now(); else delete took[id];
  const canAct = (s, i) => (game.multi ? game.canAct(s, i) : game.turn(s) === i);
  // 同時に動くゲーム（realtime）は CPU ごとに別々に予約し、相手が動いても取り消さない
  // （取り消すと相手が速いと CPU が永久に動けない。1人ずつだと、待っている CPU の後ろの CPU が動けない）
  const ps = S.order.map((id, i) => i).filter((i) => cpuPlays(S.order[i]) && canAct(st, i));
  for (const p of ps) if (lookGone(S.order[p]) && !game.outOf?.(st, p)) (S.lookTook ??= {})[S.order[p]] = S.round;
  // みんなが同時に押す場面（concurrent）も CPU ごとに予約する。1人ずつだと、何もしない CPU（null を返す）が前にいると後ろの CPU が動けない
  // （ウミガメの「答えを見る？」で、言い出した人と返事をしていない人が部屋を出ると返事待ちが終わらなかった。2026-11-04 Codex の点検の指摘）
  for (const p of game.realtime || game.concurrent?.(st) ? ps : ps.slice(0, 1)) {
    // 待ったで手が減ると同じ長さに戻るので、待ったの回数も鍵に入れる（入れないと「もう予約してある」と見て CPU が止まる）
    const look = lookLeft(game, S.order[p]);
    const key = (game.realtime ? `${S.gameId}:${S.round}:rt:${p}` : `${S.gameId}:${S.round}:${S.undo ?? 0}:${S.moves.length}:${p}`) + (look ? ':look' : ''); // 待っている間に部屋を出たら、すぐ打つ予約に替える
    if (S.cpuKeys[p] === key) continue; // もう予約してある
    S.cpuKeys[p] = key;
    // 予約ごとの番号: 取り消された予約（席に人が入って cpuKeys が消えた）のタイマーが、同じ鍵で予約し直したあと（その人がまた出て席が空き直した）に効かないように、
    // 鍵のほかに「いちばん新しい予約か」も見る（鍵だけだと古いタイマーと新しいタイマーの両方が打った。2026-11-19 の Codex の点検）
    const tok = ++cpuSeq;
    (S.cpuToks ??= [])[p] = tok;
    const session = S;
    const len = S.moves.length;
    const gid = S.gameId, round = S.round;
    const ff = !look && cpuOnlyLeft(game, st);
    const fire = () => {
      // 予約のあとでゲームか対局が替わったら何もしない（前のゲームの CPU が新しいゲームの局面で考えて例外になっていた。2026-10-30 に見つけた）
      if (S !== session || S.gameId !== gid || S.round !== round) { if (S === session && S.cpuKeys[p] === key) S.cpuKeys[p] = null; return; }
      if (S.cpuKeys[p] !== key || S.cpuToks?.[p] !== tok || (!game.realtime && S.moves.length !== len)) return;
      // 札を配り終わる・駒が着くまで待つ（途中で打つと、描き直しで残りの札が一度に滑った。2026-12-25）。番のある遊びの1手目は、始まりの顔合わせが消えるのも待つ。
      // 早送りの間と、同時に動く遊びの2手目からは待たない。押して配りを飛ばしたらすぐ打てるよう、短く区切って見直す
      const left = ff || (game.realtime && S.moves.length) ? 0 : Math.max(flyLeft(), !game.realtime && !S.moves.length ? introUntil - Date.now() : 0);
      if (left > 60) { setTimeout(fire, Math.min(left, 250)); return; }
      S.cpuKeys[p] = null;
      if (!cpuPlays(S.order?.[p])) { render(); return; } // 予約のあとで、観戦の人がこの席に入った（途中から空いた席に入る）・合図が途切れていた人が戻った
      if (lookLeft(game, S.order[p]) > 0) { render(); return; } // 一度戻って、また待合室へ行った
      const now = replay(S);
      const m = now && !game.result(now) && canAct(now, p) ? game.cpu(now, p, rulesOf(S.gameId, S.rules), S.cpuTook?.[S.order[p]], isCpu(S.order[p])) : null; // null = いまは何もしない
      const move = game.multi && m ? { ...m, p } : m; // 盤のゲームの手には p を付けない（手が 0 のこともある）
      const after = move !== null ? game.apply(now, move) : null;
      if (after) pushMove(move);
      // CPU が「まだ」（null）なら画面は描き直さず、予約だけし直す（0.1〜0.2秒おきの描き直しで、押しているボタンが作り替わり、マウスの click が消えていた。room.md の「壊しやすい所」）
      else if (now && !game.result(now) && S.conn !== 'error') { scheduleCpu(game, now, null); scheduleReferee(game, now, null); }
      else render();
    };
    setTimeout(fire, look || (ff ? game.ffDelay?.(st, p) ?? Math.min(FF_DELAY_MS, game.cpuDelay?.(st, p) ?? CPU_DELAY_MS) : game.cpuDelay?.(st, p, took[S.order[p]]) ?? CPU_DELAY_MS));
  }
}

/* ---------- CPU だけになったら早送り（2026-11-13 便利機能の1回目。本人の選択。room.md） ---------- */
// 人がみんな上がって CPU だけが残ったら、自動で1手 FF_DELAY_MS の速さで最後まで見せる（本人が推奨を承認）。
// 見分け方（Claude の判断）: ゲームごとに「抜けた人」を知る約束が無いので、ホストの端末でいまの局面から CPU の手を決着まで試しに打ってみて、
// 途中で人の席が一度も動けなければ「CPU だけ」と見る。試しの手は捨て、本物の手はいつもどおり CPU が考える。
// 部屋を出た人・待合室へ行った人の席も「人」と数えるので、その人の席を CPU が代わりに打っている間は早送りしない（本人に伝えた決まり）。
// 試すのはカードなどの番のあるゲーム（multi）だけ。盤のゲームは人が上がって抜けることがない。同時に動くゲーム・時間で進むゲームも試さない。
// 試しの手は乱数で選ぶので、たまたま早く決着して人の番が来ないこともある（いろあわせ・海賊のたる・シーソーで、人がまだ残っているのに「CPU だけ」と見た）。
// そのため FF_TRIES 回試して全部で人の番が来なかったときだけ「CPU だけ」と見、一度そう見ても対局の間ずっととはせず、手が進むたびに見直す（S.ffMemo。試す手数と時間に上限）。
// 見誤っても、その1手が少し速くなるだけ（人の手は速めない）。
// 前の手の動きが長いゲーム（テーブルクロス引き・輪投げ・砂山崩し・すごろく・ビリヤード・ペンギンの氷割り。神経衰弱ははずれの2枚を見せる間だけ）と、脱落した人が出た回の結果を見せるひたいカードは、ゲームの ffDelay で前の手の動きを見せ終わるまで待つ（0.2秒で次を打つと、最後の人の引く動きと数え上げが途中で切れていた。2026-12-04 の Codex の点検。直す推奨を本人が承認）。
const FF_DELAY_MS = 200;
const FF_MAX_STEPS = 400;
const FF_MAX_MS = 60;
const FF_TRIES = 5;
function cpuOnlyLeft(game, st) {
  if (!game.multi || game.realtime || game.referee || game.live || !S.order) return false;
  const key = `${S.gameId}:${S.round}:${S.undo ?? 0}:${S.moves.length}`;
  if (S.ffMemo?.key === key) return S.ffMemo.v;
  const human = S.order.map((id) => !isCpu(id));
  // 人が1人も座っていない対局（観戦だけ）は早送りしない
  const v = human.some(Boolean) && cpuRollouts(game, st, human, rulesOf(S.gameId, S.rules), performance.now());
  S.ffMemo = { key, v };
  return v;
}
// CPU の手だけで決着まで試しに打つのを FF_TRIES 回。全部で人の席が一度も動けなかったら true
function cpuRollouts(game, st, human, rules, t0) {
  try {
    for (let t = 0; t < FF_TRIES; t++) {
      let s = st;
      let ended = false;
      for (let i = 0; i < FF_MAX_STEPS; i++) {
        if (game.result(s)) { ended = true; break; }
        if (game.concurrent?.(s)) return false;
        if (human.some((h, p) => h && game.canAct(s, p))) return false;
        const p = human.findIndex((h, q) => !h && game.canAct(s, q));
        if (p < 0) return false;
        const m = game.cpu(s, p, rules);
        if (m === null || m === undefined) return false;
        const next = game.apply(s, { ...m, p });
        if (!next) return false;
        s = next;
        if (performance.now() - t0 > FF_MAX_MS) return false;
      }
      if (!ended) return false;
    }
  } catch { return false; }
  return true;
}

// 時間で進むゲームの進行役。ホストの端末だけが時間を計り、referee(局面) が返す手を ms 後に足す。
// 同じ key のうちは計り直さない（ほかの人が動くたびに締め切りが延びないように）
// S.refAt = 締め切りの時刻（部屋の覚えに入れる）。読み込み直しても、画面の残り時間と同じく続きから待つ（2026-12-25。前は最初から待ち直し、全員が残り0秒のまま長く待った）。
// 戻ってすぐ締め切ると、離れている間に送られた答えが、つながる前に消える。そのため、読み込み直したとき（S.enterAt）と、裏で止まっていた予約が遅れて動いたとき（S.backAt）は、RELOAD_WAIT_MS だけ待つ。
// 戻った時刻から数え、だれかが解いて鍵が替わっても縮めない（解いたあとの締め切りは残り0ミリ秒になり、すぐあとに届くほかの人の答えが消えていた。2026-12-26 の見直し）。
// 待ち直すのは同じ締め切りで1回だけ（again。裏のタブは予約が1分おきになることがあり、待ち直しが続くため）
const RELOAD_WAIT_MS = 3000;
const LATE_TIMER_MS = 2000; // 予約がこれより遅れて動いたら、裏で止まっていたと見る
const HIDE_LOOK_MS = 300; // 裏の印が付いたまま動いた予約が、戻った知らせを待つ長さ（止まっていた画面は、戻った知らせより先に予約が動くことがある。PC の裏のタブは動き続けるので、これだけ待って締め切る）
const longHidden = () => hiddenAt !== null && Date.now() - hiddenAt > HIDDEN_RECONNECT_MS;
// 戻ったばかりのとき、締め切るまであと何ミリ秒待つか。ふだんは RELOAD_WAIT_MS。片方の中継サーバーが割れていて、戻ってからのあいさつの返事（S.answered）がまだの人がいるときだけ、
// もう1つの中継サーバーがつながって（S.moreAt）答えが届くまで延ばす（長くても BACK_MAX_MS）
const BACK_MAX_MS = 6000;
const MORE_WAIT_MS = 1000;
const ANSWER_WAIT_MS = 500; // あいさつの返事のすぐあとに、手の一覧が届く
function backLeft() {
  const at = Math.max(S.enterAt, S.backAt ?? 0);
  let until = at + RELOAD_WAIT_MS;
  if (Date.now() - at < BACK_MAX_MS) for (const id of S.order ?? []) {
    if (isCpu(id) || id === S.myId || !S.members.includes(id) || gone(id) || lookOff[id]) continue;
    const ans = S.answered?.[id] ?? 0;
    until = Math.max(until, ans >= at ? ans + ANSWER_WAIT_MS : S.moreAt >= at ? S.moreAt + MORE_WAIT_MS : Infinity); // 待つ側は 0.25秒ごとに見直す
  }
  return until - Date.now();
}
function scheduleReferee(game, st, res) {
  if (!S.isHost || S.mode !== 'online' || !game.referee || res) return;
  const r = game.referee(st);
  if (!r) return;
  const key = `${S.gameId}:${S.round}:${r.key}`;
  if (S.refKey === key) return;
  S.refKey = key;
  const again = S.refAt?.key === key; // 同じ画面のうちは上の refKey で返るので、重なるのは読み込み直しか待ち直しのときだけ
  const back = Math.max(S.enterAt, S.backAt ?? 0) + RELOAD_WAIT_MS - Date.now();
  const ms = Math.max(back, Math.min(r.ms, again ? S.refAt.at - Date.now() : Infinity));
  S.refAt = { key, at: Date.now() + ms, again };
  const session = S;
  let looked = false;
  const hold = (t) => { S.refKey = key; S.refAt.at = Date.now() + t; setTimeout(fire, t); };
  const fire = () => {
    if (S !== session || S.refKey !== key) return;
    S.refKey = null;
    if (!S.refAt.again && Date.now() - S.refAt.at > LATE_TIMER_MS) { S.refAt.at = 0; S.backAt = Date.now(); render(); return; }
    if (!looked && !S.refAt.again && longHidden()) { looked = true; hold(HIDE_LOOK_MS); return; }
    if (backLeft() > 0) { hold(Math.min(backLeft(), 250)); return; } // 予約したあとで裏から戻った
    S.refAt = null;
    const now = replay(S);
    const r2 = now && !game.result(now) ? game.referee(now) : null;
    const move = r2 && `${S.gameId}:${S.round}:${r2.key}` === key ? { ...r2.move, p: -1 } : null;
    if (move && game.apply(now, move)) pushMove(move);
    else render();
  };
  setTimeout(fire, ms);
}

// 新しい対局へ。カードゲームは lobby なら待合室へ、そうでなければ今の顔ぶれですぐ始める
function newRound(gameId, { lobby = false } = {}) {
  const prevGame = GAMES[S.gameId];
  // 盤のゲームのもう一回は、同じ顔ぶれで先手と後手を入れ替える（3人以上は打つ順番を1つずつ回す）
  if (gameId === S.gameId && !prevGame?.multi && S.order?.length >= 2) {
    const st = stayOn() ? replay(S) : null;
    const next = st && stayNext(prevGame.result(st));
    const ids = S.order.map((id) => (isCpu(id) ? 'cpu' : id));
    S.pick = next ? next.pick : [...ids.slice(1), ids[0]];
    if (next) S.line = next.line; // 勝ち残りで負けた人と観戦の人が交代する
    adjustCpu(prevGame); // CPU の強さを自動で合わせる
  }
  if (gameId !== gameNow()) {
    S.carry = null;
    S.streak = null; // 連勝は同じゲームを続けている間だけ（替えてから戻したとき、前の連勝が復活しないように。2026-11-19 Codex の点検）
    if (S.votes) S.votes = Object.fromEntries(Object.entries(S.votes).filter(([, g]) => g !== gameId)); // 投票がかなった
  }
  else if (prevGame?.carry && S.order) {
    const st = replay(S);
    if (st && prevGame.result(st)) S.carry = Object.fromEntries(S.order.map((id, i) => [id, prevGame.carry(st, i)]));
  }
  // 結果の画面で変えたルールは、前の対局の当て直し（上）が済んでから入れる（againRules）。待合室へ戻るときも次の対局のルールとして残す
  const pend = againRules();
  if (pend && gameId === S.gameId) {
    S.rules = { ...S.rules, [gameId]: { ...rulesOf(gameId, S.rules), ...pend } };
    rememberRules(); // 上の adjustCpu が、結果の画面で変えたルールを入れる前の S.rules で端末の覚えを上書きしているので覚え直す（2026-11-13 Codex の点検の指摘）
  }
  S.gameId = gameId;
  S.und = false;
  S.round += 1;
  S.away = [];
  S.draw = null; // 遊びの抽選は、ゲームが替わる・待合室に戻ると消える
  S.lobbyView = false;
  S.first = 1 - S.first;
  S.moves = [];
  S.undo = 0;
  S.undoAsk = null;
  S.order = null;
  S.seed = 0;
  S.prev = null;
  // もう一回でも、人が抜けて最低人数を割っていたら（CPU を入れられないゲーム）始めずに待合室へ（始めると対局が作れず止まる。2026-11-19 Codex の点検）
  if (!lobby && S.mode === 'online' && enoughPlayers(GAMES[gameId])) { startRound(); return; }
  saveRoom();
  if (S.mode === 'online') sendState();
  render();
}

function shuffleIds(list) {
  const a = list.slice();
  const r = crypto.getRandomValues(new Uint32Array(a.length));
  for (let i = a.length - 1; i > 0; i--) {
    const j = r[i] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- チーム戦の組を待合室のうちに見せる（2026-12-04 本人の選択。room.md「UI・UX の23回目」） ---------- */
// チームで分かれるゲーム（evenTeams でチームの数が2以上。玉入れ・綱引き・雪合戦・ためてビームのチーム戦）の待合室で、名前の札をチームの列に分けて見せる。
// 組は S.teams（人と CPU の id → チームの番号。ホストが決めて state で送る）。決まっていない人・あふれた人は、人の少ないチームへ順に入れる（teamGroups。
// 全員の端末が同じ S.teams と顔ぶれから同じ組を作る）。ホストは「🎲 くじで分ける」と「⇄ 入れ替える」（札を2つ押す）で変えられる。
// Claude の判断: 組は待合室で変えるまで次の対局（もう一回）でもそのまま。チームの中の席順は毎回まぜる。あふれたときは CPU から先に外す。
// ゲームの中は今までどおり「席の番号 % チームの数」で組を見る（startRound が組どおりに交互に座らせる）。チームの名前は各ゲームの TEAM と同じ
const TEAM_NAMES = ['赤', '白', '青'];
function teamCountOf(game) {
  // pairsOnly: 人数を偶数にそろえるだけで、チームに分かれないゲーム（たたいてかぶってじゃんけん。2人ずつの組は対局ごとにくじ。2026-12-04 の Codex の点検）
  const k = game?.multi && game.evenTeams && !game.pairsOnly ? (game.teamCount?.(rulesOf(S.gameId, S.rules)) ?? 2) : 0;
  return k >= 2 ? k : 0;
}
function teamGroups(game) {
  const k = teamCountOf(game);
  if (!k) return null;
  const { humans, cpus } = lineup(game);
  const ids = [...humans, ...Array.from({ length: cpus }, (_, i) => 'cpu' + (i + 1))];
  if (!ids.length || ids.length % k) return null;
  const per = ids.length / k;
  const groups = Array.from({ length: k }, () => []);
  const rest = [];
  const t = S.teams ?? {};
  for (const id of ids) {
    const v = t[id];
    if (Number.isInteger(v) && v >= 0 && v < k) groups[v].push(id);
    else rest.push(id);
  }
  for (const g of groups) {
    while (g.length > per) {
      const j = g.findLastIndex(isCpu);
      rest.push(...g.splice(j >= 0 ? j : g.length - 1, 1));
    }
  }
  for (const id of rest) {
    let m = 0;
    groups.forEach((g, i) => { if (g.length < groups[m].length) m = i; });
    groups[m].push(id);
  }
  return groups;
}
function cleanTeams(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const out = {};
  for (const [id, t] of Object.entries(v)) if (typeof id === 'string' && Number.isInteger(t) && t >= 0 && t < TEAM_NAMES.length) out[id] = t;
  return out;
}
function setTeams(groups) {
  S.teams = {};
  groups.forEach((g, t) => g.forEach((id) => { S.teams[id] = t; }));
  saveRoom();
  sendState();
  render();
}
// 待合室の一覧をチームの列にする（renderLobby が作った ul に、チームの見出しと札の data-team を付ける。並べ方は style.css の .team-cols）
function teamColumns(list, game, groups) {
  const k = groups.length;
  list.classList.add('team-cols');
  list.style.setProperty('--teams', String(k));
  const of = new Map();
  groups.forEach((g, t) => g.forEach((id) => of.set(id, t)));
  for (const li of list.querySelectorAll(':scope > li[data-m], :scope > li[data-cpu]')) {
    const t = of.get(li.dataset.m ?? li.dataset.cpu);
    if (t !== undefined) li.dataset.team = String(t);
    if (S.teamPick && S.teamPick === (li.dataset.m ?? li.dataset.cpu)) li.classList.add('team-pick');
  }
  for (let t = k - 1; t >= 0; t--) {
    const h = document.createElement('li');
    h.className = 'team-head';
    h.dataset.team = String(t);
    h.textContent = `${TEAM_NAMES[t]}チーム`;
    list.prepend(h);
  }
  if (!S.isHost) return;
  const acts = document.createElement('div');
  acts.className = 'team-acts';
  acts.append(makeButton('🎲 くじで分ける', () => {
    const ids = shuffleIds(groups.flat());
    S.teamPick = null;
    setTeams(groups.map((_, t) => ids.filter((_, i) => i % k === t)));
  }, 'secondary small'));
  const swap = makeButton(S.teamSwap ? '⇄ 入れ替えをやめる' : '⇄ 入れ替える', () => { S.teamSwap = !S.teamSwap; S.teamPick = null; render(); }, S.teamSwap ? 'primary small' : 'secondary small');
  acts.append(swap);
  if (S.teamSwap) {
    const note = document.createElement('span');
    note.className = 'team-note';
    note.textContent = '入れ替える2人の札を押してください';
    acts.append(note);
    list.classList.add('team-swapping');
    // 札を押すと選び、別のチームの札を押すと入れ替える。名前を押すと出る小さな札（profileTargets）より先に受け取る
    list.addEventListener('click', (e) => {
      const li = e.target.closest('li[data-team]:not(.team-head)');
      if (!li) return;
      e.stopPropagation();
      e.preventDefault();
      const id = li.dataset.m ?? li.dataset.cpu;
      const a = S.teamPick;
      if (!a || a === id) { S.teamPick = a === id ? null : id; render(); return; }
      const ta = of.get(a), tb = of.get(id);
      if (ta === undefined || tb === undefined || ta === tb) { S.teamPick = id; render(); return; }
      const next = groups.map((g) => g.map((x) => (x === a ? id : x === id ? a : x)));
      S.teamPick = null;
      setTeams(next);
    }, true);
  }
  list.after(acts);
}

// 今の顔ぶれでこのゲームを始められるか（カードの仲間だけ見る。盤のゲームは足りない席を CPU が埋める）
function enoughPlayers(game) {
  if (!game?.multi) return true;
  const { humans, cpus } = lineup(game);
  return humans.length + cpus >= game.minPlayers;
}

function startRound() {
  if (S.und) return;
  dropForRound();
  const game = GAMES[S.gameId];
  let order;
  if (game.multi) {
    const { humans, cpus } = lineup(game);
    order = [...humans, ...Array.from({ length: cpus }, (_, i) => 'cpu' + (i + 1))];
    const groups = teamGroups(game);
    if (groups) {
      // チーム戦は待合室で見せた組のまま始める（UI・UX の23回目）。ゲームは「席の番号 % チームの数」で組を見るので、組の中だけまぜて交互に座らせる
      const mixed = groups.map(shuffleIds);
      order = order.map((_, i) => mixed[i % groups.length][Math.floor(i / groups.length)]);
    } else order = shuffleIds(order); // 席順は毎回まぜる
  } else {
    S.pick = boardPick();
    let n = 0;
    order = S.pick.map((v) => (v === 'cpu' ? 'cpu' + ++n : v));
  }
  S.colors = game.multi ? null : seatColorsFor(S.gameId, order); // 続けて遊ぶ間は、その人の色と形を変えない（2026-11-13）
  keepColors(order, S.colors);
  S.round += 1;
  S.order = order;
  S.away = [];
  S.draw = null;
  S.seed = randomSeed();
  // 前の対局と同じ顔ぶれのときだけ、前の順位を引き継ぐ
  // 大富豪は順位なので、人数も同じときだけ（最下位の人が抜けたときも、残りの人の番号はそろって見えるため。鬼ごっこ・ウミガメは回数なので人数を見ない）
  const carry = S.carry && (S.gameId !== 'daifugo' || Object.keys(S.carry).length === order.length) ? S.carry : null;
  const prev = carry ? order.map((id) => carry[id]) : null;
  S.prev = prev?.every(Number.isInteger) ? prev : null;
  S.moves = [];
  S.undo = 0;
  S.undoAsk = null;
  saveRoom();
  sendState();
  render();
}

function rematch() {
  if (S.mode === 'local') { S.moves = []; S.seed = randomSeed(); render(); return; }
  if (S.isHost) newRound(S.gameId);
  else send({ type: 'rematch' }); // ホストが受け取って新しい対局を始める
}

function startLocal(gameId) {
  if (!canHost()) return;
  S = { mode: 'local', gameId, round: 1, first: 0, seed: randomSeed(), order: null, cpus: 0, moves: [], members: [], names: {}, rules: {}, prev: null, carry: null, pick: null };
  enterPlay();
}

// 毎フレーム動くゲームを同じ画面で（mode = 'cpu' | 'two'）
function startLive(gameId, mode) {
  if (!canHost()) return;
  S = { mode: 'local', live: mode, gameId, round: 1, first: 0, seed: 0, order: null, cpus: 0, moves: [], members: [], names: {}, rules: {}, prev: null, carry: null, pick: null };
  enterPlay();
}

// 毎フレーム動くゲームの画面。対局ごと（round）に1回だけ作り、描き直しでは作り直さない
function renderLive(game) {
  const key = `${S.gameId}:${S.round}:${S.mode}:${S.live ?? ''}`;
  noteAchievements(game, null);
  document.querySelector('.get-pop')?.remove();
  if (S.liveKey !== key) {
    stopLive();
    const online = S.mode === 'online';
    const board = el('board');
    el('status').innerHTML = '';
    S.liveKey = key;
    const mountAt = Date.now(); // 同じ画面の対局の記録の鍵（同じ試合を2回数えないため。開き直したら別の試合）
    S.liveHandle = game.mount(board, {
      mode: online ? 'online' : S.live, status: el('status'), me: online ? myPlayer() : null,
      names: online ? S.order.map(nameOf) : null, rules: rulesOf(S.gameId, S.rules), isHost: online && S.isHost,
      // CPU が動かす席（部屋を出た人の席も）。ホストの端末が動かし、ほかの端末はその席を待たない
      cpuSeats: () => (S.order ?? []).flatMap((id, i) => (cpuControlled(id) ? [i] : [])),
      onOver: (rank, no) => noteLiveOver(rank, no, mountAt), // 決着を自分の記録に数える（2026-11-19 本人の決定。エアホッケー・紙相撲）
      send: (d, important) => send({ type: 'live', gameId: S.gameId, round: S.round, d }, important ? 1 : 0),
    });
  } else if (S.mode === 'online') S.liveHandle?.rename?.(S.order.map(nameOf)); // 「この人を隠す」・席の交代
  openMenu(); // エアホッケー・紙相撲の下の段は、全部「⚙ 部屋のメニュー」に入る
  appendReactions();
  if (S.mode === 'online' && S.isHost) menuCtl().append(lobbyAllButton(), gameSelect());
  if (S.mode === 'online') appendMemberPanel();
  closeMenu();
}

function stopLive() {
  if (!S?.liveHandle) return;
  S.liveHandle.destroy();
  S.liveHandle = null;
  S.liveKey = null;
}

/* ---------- 名前は部屋に入るときに聞く（2026-10-24 本人の決定。前はホーム画面の欄だった） ---------- */
// 招待リンクから来た人はホームを通らずに部屋へ入るので、名前を入れないまま「プレイヤー2」になっていた。
// 部屋を作るとき・部屋コードや招待リンクで入るときに小窓で聞く。前に入れた名前が最初から入っていて「OK」だけで進める。
// 再読み込みで部屋に戻るとき（タブに部屋を覚えているとき）と、名前を使わない同じ画面の対局では聞かない（Claude の判断）。
// 空のままでは進めない（Claude の判断。聞く目的が名前を付けてもらうことなので）。マークはホームで選ぶ（本人の選択）。
// extra: 名前の欄の上に入れる物（部屋に入るときの部屋の様子。2026-12-02）
// 招待のリンクで来た人には、読み込んでいる間に先に出した小窓（takeEarly）があるので、作り直さずそれを使う
function askName(okText, onOk, onCancel = () => {}, extra = null) {
  const took = takeEarly();
  if (!took) closeInvite();
  const pop = took?.pop ?? document.createElement('div');
  if (!took) {
    pop.className = 'invite-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-modal', 'true');
    pop.setAttribute('aria-label', 'あなたの名前');
    pop.append(el('name-ask').content.cloneNode(true)); // 中身は index.html の template
  }
  const form = pop.querySelector('form');
  const input = pop.querySelector('#ask-name');
  if (took && extra) took.bar.replaceWith(extra); // 進み具合の帯の場所に、部屋の様子
  else if (took) took.bar.remove();
  else if (extra) form.querySelector('.invite-title').after(extra);
  // マークの列（2026-12-06。上の「マークの欄を畳む」）: 選んだ札が見える所まで列を送る。ホームの欄も同じマークに直す
  const row = form.querySelector('.mark-row');
  const drawMarks = () => fillMarks(row, () => { const left = row.scrollLeft; drawMarks(); row.scrollLeft = left; renderMarkPick(); });
  drawMarks();
  if (!took) input.value = myName();
  const cancel = () => { closeInvite(); onCancel(); };
  const ok = took?.ok ?? makeButton(okText, null);
  if (took) took.no.onclick = cancel; // 押しかけの指を取りこぼさないよう、ボタンも同じ物を使う
  else {
    ok.type = 'submit';
    form.querySelector('.invite-actions').append(ok, makeButton('やめる', cancel, 'secondary'));
  }
  const check = () => {
    const n = cleanName(input.value);
    input.classList.toggle('bad', isBad(n));
    ok.disabled = !n;
  };
  input.addEventListener('input', check);
  check();
  const submit = () => {
    const n = cleanName(input.value);
    if (!n) return;
    if (isBad(n)) { fieldError(input, BAD_TEXT_NOTE); input.focus(); return; }
    try { localStorage.setItem(NAME_KEY, n); } catch { /* 無視 */ }
    closeInvite();
    onOk();
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
  pop.addEventListener('click', (e) => { if (e.target === pop) cancel(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') cancel(); });
  if (took) { // もう画面にあって、打っている途中かもしれない。body に足されたときの仕掛けだけ付け、欄には触らない
    dragToClose(pop);
    syncGuard();
    if (took.go) submit(); // 用意ができる前に「入る」を押してあった
    return;
  }
  document.body.append(pop);
  const on = row.querySelector('.on');
  if (on) row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
  input.focus();
  input.select();
}

/* ---------- 招待を開いたら、すぐ名前を入れられる（2026-12-29 本人の選択。room.md「UI・UX の42回目」の1） ---------- */
// 招待のリンクで来た人には、index.html の台本が、残りのファイルを読み込んでいる間に名前の小窓だけを先に出している（window.earlyAsk）。
// このファイルが動き出したら、style.css も読めてから（startUp）、joinRoom → askName がその小窓を引き継ぐ。打ちかけの欄・押しかけのボタンは作り直さない（変換中の字とキーボードが消えないように）。
let early = typeof window !== 'undefined' ? window.earlyAsk ?? null : null;
// 招待でない開き方では、動き出せなかったときだけ index.html が「読み込めませんでした」を出す（2027-01-01）。taken が false のまま window の load が来たら出るので、startUp の終わりで true にする。
// アプリ版は、部品がいつも端末の中にあり、読み込み直しても変わらないので、途中で止まっても出さない（今までどおり）
const earlyHome = typeof window !== 'undefined' ? window.earlyHome ?? null : null;
if (earlyHome) earlyHome.taken = IS_APP;
// 引き継ぐ小窓（無ければ null）。隠してあった後ろの画面も出す
function takeEarly() {
  const e = early;
  early = null;
  if (!e) return null;
  e.taken = true;
  clearInterval(e.timer);
  document.documentElement.classList.remove('early');
  return e;
}

function createRoom(gameId) {
  if (!canHost()) return;
  if (myName()) { openRoom(gameId); return; } // 名前が決まっていれば小窓を出さない（2026-12-10。openGameSheet の名前の札で変えられる）
  askName('部屋を作る', () => openRoom(gameId));
}

// 遊びを決めずに部屋を開いて、招待の小窓まで出す（ホームの「＋ 部屋を開いて招待」。gameNow の上）
function createOpenRoom() {
  if (!canHost()) return;
  const go = () => { openRoom(undGame(), true); invite(); };
  if (myName()) go(); else askName('部屋を開く', go);
}

function openRoom(gameId, und = false) {
  const myId = newId();
  S = {
    mode: 'online', code: randomString(CODE_LEN, CODE_CHARS), myId, isHost: true,
    gameId, round: 1, first: crypto.getRandomValues(new Uint8Array(1))[0] & 1, seed: 0, order: null, cpus: 0, moves: [],
    members: [myId], names: { [myId]: myName() || 'プレイヤー1' }, marks: myMark() ? { [myId]: myMark() } : {}, rules: savedRules(), prev: null, carry: null, pick: null, banned: [], und,
  };
  saveRoom();
  setUrlRoom(S.code);
  enterPlay();
  flyFromTrail(); // ゲームの小窓の絵から待合室の絵へ（画面をまたいでゲームの絵がつながる）
  openNet();
}

// link = 招待のリンクから（開いた・貼った）。部屋からだれの返事も無いとき、手で打ったコードとは違って「まちがいかも」と言わない（showWaitHost）
function joinRoom(raw, link = false) {
  const code = String(raw).normalize('NFKC').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== CODE_LEN) { toast(`部屋コードは${CODE_LEN}文字です`); return false; }
  if (wasKicked(code)) { toast('この部屋には入れません'); return false; }
  const saved = savedRoom(code);
  if (saved) enterRoom(code, saved);
  else {
    showScreen('home'); // 小窓の後ろはホーム（招待リンクから来たときも）
    const peek = early?.go ? null : peekRoom(code, link); // 入る前に部屋の様子・入ろうとしている人の空の札（2026-12-02。UI・UX の19回目の節）。もう「入る」を押してあれば要らない
    askName('入る', () => { peek?.close(false); enterRoom(code, null, peek?.id, link); }, () => { peek?.close(true); setUrlRoom(null); }, peek?.el);
  }
  return true;
}

/* ---------- まちがえた部屋コードを、その場で直す（2026-12-22 本人の選択。room.md「UI・UX の38回目」の4） ---------- */
// つながって NOBODY_MS たっても部屋からだれの返事も無いとき、「この部屋には、だれもいません」と5つの箱を出し、その場でコードを直して入り直せる（前は「部屋の情報を待っています…」のまま待ち続けた）。
// まだ部屋に入れてもらっていない間（notInYet）は、戻るときに「部屋を出ますか？」を聞かない（leave・popstate・beforeunload）。
// Claude の判断:
//  - だれかいるかは、あいさつ（hello。答えるのは部屋を作った人だけ）と一緒に送る probe（部屋の人ならだれでも here を返す）で見る。here が返ったのに入れないときは「部屋を作った人の返事を待っています…」。
//  - どちらも HEARTBEAT_MS ごとに送り直すので、だれか来たら今までどおりそのまま入る。返事の無い間は、つなぎ方も間をあけて作り直す（renewCheck）。
//  - コードを直したら、名前はもう聞かずに入る（さっき答えたばかりのため）。同じコードのまま「入る」を押したら、つなぎ方を作り直してもう一度待つ。
//  - 箱は1つを使い回し、出ている間は作り直さない（描き直しで、打っている途中の欄からカーソルが外れるため）
const NOBODY_MS = 6000;
let nobodyTimer = 0;
const notInYet = () => S?.mode === 'online' && !S.isHost && !S.gameId;
const lateReply = () => !!S.readyAt && Date.now() - S.readyAt >= NOBODY_MS;
// 一度箱を出したら（S.noRoom）、つなぎ直しの間も出したままにする（2026-12-22 の点検。裏から戻ると、打っている途中で箱が約6秒消えた）
const nobodyHere = () => notInYet() && S.conn !== 'error' && !S.full && !S.lockWait && !S.hereAt && !S.noGame && (S.noRoom || (S.conn === 'ready' && lateReply()));
function askRoom() { askState(); send({ type: 'probe' }); }
// 返事を待つ間、NOBODY_MS たったら描き直す
function waitReply() {
  clearTimeout(nobodyTimer);
  if (!notInYet() || S.conn !== 'ready' || !S.readyAt || lateReply()) return;
  nobodyTimer = setTimeout(() => { if (notInYet()) render(); }, NOBODY_MS - (Date.now() - S.readyAt) + 50);
}
const waitHop = () => (lessMotion() ? '' : '<div class="wait-hop" aria-hidden="true"><span class="wh-ic">🎲</span><span class="wh-sh"></span></div>');
// 招待のリンクから来た人の待つ画面（2026-12-29 本人の選択。room.md「UI・UX の42回目」の3）: リンクのコードはまちがいようがないので、「だれもいません」と箱でなく「部屋を作った人を待っています」と出す。
// 部屋を作った人が LINE などへ行っている間は、通信が止まって返事が無いため。戻ってきたら、今までどおりそのまま入る。コードを手で打った人（S.viaLink でない人）は、今までの画面（showNoRoom）のまま。
// Claude の判断: 「部屋コードを直す」を押すと今までの画面に替わる（S.fixCode。古いリンクを開いた人のため）。跳ねる絵が頭に戻らないよう、点の段だけを書き直す
function showWaitHost(status, board) {
  S.noRoom = true;
  if (!status.querySelector('.wait-host')) status.innerHTML = `${waitHop()}<div class="wait-steps"></div><div class="wait-host"><b>部屋を作った人を待っています</b><p>戻ってきたら、このまま入ります</p></div>`;
  const steps = connSteps(null), box = status.querySelector('.wait-steps');
  if (box.dataset.s !== steps) { box.dataset.s = steps; box.innerHTML = steps; }
  waitRetry(status);
  board.className = 'board';
  if (board.querySelector('.wait-fix')) return;
  const fix = document.createElement('div');
  fix.className = 'wait-fix';
  fix.append(makeButton('部屋コードを直す', () => { S.fixCode = true; render(); el('board').querySelector('.no-room input')?.focus(); }, 'ghost small'));
  board.replaceChildren(fix);
}
// 箱か待つ画面を残したままつなぎ直しているとき: 10秒たったら「↻ もう一度つなぐ」も出す。つながっている間は待ち時間を数えない
function waitRetry(status) {
  status.querySelector('.conn-late')?.remove();
  if (S.conn === 'ready') { clearTimeout(connRetryTimer); S.connWaitAt = null; } else connRetry(null);
}
let noRoomBox = null;
function showNoRoom(status, board) {
  S.noRoom = true;
  const head = S.conn === 'ready' ? 'この部屋には、だれもいません' : 'つなぎ直しています…';
  if (status.querySelector('.nr-h')?.textContent !== head) status.innerHTML = `<div class="nr-ic" aria-hidden="true">🚪</div><div class="status-main small nr-h">${head}</div>`;
  waitRetry(status);
  if (noRoomBox?.dataset.code !== S.code) noRoomBox = makeNoRoom(S.code);
  board.className = 'board';
  if (noRoomBox.parentNode !== board) board.replaceChildren(noRoomBox);
}
function makeNoRoom(code) {
  const form = document.createElement('form');
  form.className = 'no-room';
  form.dataset.code = code;
  form.innerHTML = `<div class="join-row"><div class="code-boxes"><input autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text" aria-label="部屋コード（${CODE_LEN}文字）">${'<span></span>'.repeat(CODE_LEN)}</div><button class="btn primary" type="submit">入る</button></div><p class="nr-wait"><i aria-hidden="true"></i>だれか来たら、このまま入ります</p>`;
  const input = form.querySelector('input');
  const cells = [...form.querySelectorAll('.code-boxes span')];
  let was = code; // いま箱に入っている字
  let link = false; // 招待のリンクを貼った（showWaitHost）
  let timer = 0;
  const draw = (v = was) => {
    const on = document.activeElement === input;
    cells.forEach((c, i) => { c.textContent = v[i] ?? ''; c.classList.toggle('cur', on && i === Math.min(v.length, CODE_LEN - 1)); });
  };
  // 5文字そろった箱に続けて打ったら、はじめから打ち直す（消してから打たなくてよいように）
  const typed = () => {
    const s = input.value.normalize('NFKC');
    return was.length === CODE_LEN && s.length > CODE_LEN && s.toUpperCase().startsWith(was) ? s.slice(CODE_LEN) : s;
  };
  const go = () => {
    clearTimeout(timer);
    if (needCode(input, cells, form.querySelector('.join-row'))) return;
    if (was !== code) { otherRoom(was, link); return; }
    S.readyAt = Date.now(); // 同じコード: もう一度待つ
    S.noRoom = false;
    askRoom();
    renewNet();
    render();
  };
  input.value = code;
  const take = () => { // そろったら、ホームの箱（join-code）と同じく自動で入る
    const raw = typed();
    const v = codeFrom(raw);
    clearTimeout(timer);
    link = /[?&]room=/.test(raw);
    const other = v && otherLink(raw); // もう一方の版の部屋のリンク（ホームの箱と同じ扱い）
    if (!other) was = v;
    input.value = was;
    draw();
    if (other) { appRoomNotice(v); return; }
    if (v.length === CODE_LEN && v !== code) timer = setTimeout(() => { if (form.isConnected && was === v) go(); }, JOIN_WAIT_MS);
  };
  // 変換の途中は箱に出すだけ（ホームの箱と同じ）
  input.addEventListener('input', (e) => { if (e.isComposing) { clearTimeout(timer); draw(codeFrom(typed())); } else take(); });
  input.addEventListener('compositionend', take);
  input.addEventListener('focus', () => { input.setSelectionRange(input.value.length, input.value.length); draw(); });
  input.addEventListener('blur', () => draw());
  form.addEventListener('submit', (e) => { e.preventDefault(); go(); });
  draw();
  return form;
}
// まだ入れていない部屋を片付けて、別の部屋へ入り直す
function otherRoom(code, link = false) {
  if (wasKicked(code)) { toast('この部屋には入れません'); return; }
  const net = S.net;
  send({ type: 'bye' });
  forgetRoom(S.code);
  setTimeout(() => net?.close(), 500);
  enterRoom(code, savedRoom(code), null, link);
}

// id: 名前の小窓で部屋を覗いたときの id（入ろうとしている人の空の札がそのまま自分の札に替わるように、同じ id で入る）
function enterRoom(code, saved, id = null, link = false) {
  noRoomBox = null; // 前に直したコードや打ちかけの字を持ち越さない（2026-12-22 の点検）
  ownLast = null; // 部屋に入ったら（同じ部屋に入り直しても）最初の保存で持ち主になる（saveLastRoom）
  resetGameFx(); // 入った直後は名前の帯を出さない
  lendSaved(saved);
  S = saved
    ? { ...saved, mode: 'online', code }
    : {
      mode: 'online', code, myId: id ?? newId(), isHost: false,
      gameId: null, round: 0, first: 0, seed: 0, order: null, cpus: 0, moves: [], members: [], names: {}, rules: {}, prev: null, carry: null, pick: null,
      hidden: hiddenBefore(code), viaLink: link,
    };
  saveRoom();
  setUrlRoom(code);
  enterPlay();
  openNet();
}

function enterPlay() {
  lookSent = ''; // 待合室でいま見ている物（2026-12-01）: 部屋に入ったら送り直す
  nwSent = ''; // このゲームがはじめて（2026-12-03）も同じ
  document.querySelector('.room-sum')?.remove(); // 部屋を出たときのまとめの札（2026-12-02）
  S.banned ??= [];
  S.undo ??= 0;
  Object.assign(S, {
    conn: S.mode === 'online' ? 'connecting' : 'local', seen: {}, full: false, hostLeft: false,
    shownKey: null, shownLen: 0, lostKey: null, lostSig: '', cpuKeys: {}, refKey: null, couldMove: null, waitFrom: Date.now(), undoAsk: null,
    enterAt: Date.now(), readyAt: null, hereAt: null, noRoom: false, fixCode: false, vers: {}, noGame: false, renewing: false, renewN: 0, renewAt: 0, unheard: false, deaf: {}, clkAsk: S.mode === 'online' && !S.isHost,
    selfAt: 0, freshAt: 0, behindAt: 0,
  });
  fallBehind(); // 対局の途中で読み込み直したときも、ホストの一覧が届くまで打たせない
  showScreen('play');
  fitBack(true); // 前の部屋の遊びがページを下へ送った印（party.js）を持ち越さない
  armBack();
  render();
}

// ask = false は、もう聞いたあと（ブラウザの「戻る」で聞いた）。card = false は、ホームにまとめの札を出さない（お開きの小窓で見たあと）
function leave(ask = true, card = true) {
  if (S?.mode === 'online' && ask && !notInYet()) {
    const s0 = S;
    askLeave().then((ok) => { if (ok && S === s0) leave(false); });
    return;
  }
  noteSeen();
  ffwStop(false);
  stopLive();
  closeInvite();
  dropBack();
  // 待合室の絵がホームの札へ戻る（画面をまたいでゲームの絵がつながる。flyIcon）。札は お気に入りの段とゲームの仲間の段の、画面に見えている方へ
  const back = S?.mode === 'online' && inLobby() && !S.und ? { id: S.gameId, from: iconFrom(el('board').querySelector('.lobby-game-icon')) } : null;
  const sum = roomSummary(); // 部屋を出たらその部屋のまとめの札（2026-12-02。UI・UX の19回目の節）
  if (S?.mode === 'online') {
    send({ type: 'bye' });
    forgetRoom(S.code);
    const net = S.net;
    setTimeout(() => net?.close(), 500);
  }
  S = null;
  nameOpen = false; // 部屋の名前の欄は、次の部屋では閉じたまま始める（2026-12-08 の Codex の点検）
  closeProfile(); // 名前を押すと出る小さな札も閉じる（退出させられたときは renderHome を通らず、札が残って「隠す」で止まった。同じ点検）
  tabNote = ''; // 前の部屋の「● 始まりました」などをタブの名前に残さない（すぐあとの setTurnTitle(false) が書き直す。同じ点検）
  syncDrawPop(); // 遊びの抽選の小窓が出ていれば消す
  setTurnTitle(false);
  setUrlRoom(null);
  showScreen('home');
  if (sum && card) showRoomSummary(sum);
  if (back?.from) {
    const tileIc = () => [...homeTiles()].filter((t) => t.dataset.id === back.id).map((t) => t.querySelector('.tile-ic')).find((x) => { const r = x.getBoundingClientRect(); return r.height && r.top >= 0 && r.bottom <= innerHeight; });
    flyIcon({ ...back.from, node: null }, tileIc);
  }
}

/* ---------- うっかり閉じない確認（2026-10-08。22回目の案。Claude が出した15の案から本人が推奨どおり選んだ） ---------- */
// Claude の判断: 部屋（同じ画面の対局も）にいる間に、
//  - ブラウザの「戻る」（iPhone の左の端からなぞる操作も）で「部屋を出ますか？」と聞く。出るなら「部屋を出る」ボタンと同じ（ホームへ）。出ないならそのまま。
//    仕組み: 部屋に入ったとき履歴に受け皿を1つ足しておき（history.pushState）、「戻る」でそれが消えたとき（popstate）に聞く。出ないときは足し直す。
//    「部屋を出る」で出たときは受け皿を自分で消す（dropBack）。再読み込みしたときは、もう受け皿の上にいるので足さない（history.state の bgGuard）。
//  - タブを閉じる・再読み込み・ほかのページへ移るときは、ブラウザの確認（beforeunload）を出す。文はブラウザが決める（iPhone の Safari では出ないことがある）。
//    再読み込みでも出るが、そのまま進めば今までどおり部屋に戻れる。
// スマホの「戻る」で小窓だけ閉じる（2026-12-06。UI・UX の24回目の5）: 小窓（.invite-pop・名前の札の .profile-pop・QR の全画面 .qr-full）が出ている間の「戻る」は、
// いちばん上の小窓を閉じるだけにする（部屋では「部屋を出ますか？」を聞かない・ホームではサイトの前のページへ戻らない）。小窓が無いときは今までどおり。
// Claude の判断: 受け皿は部屋と小窓で1つを分け合う（部屋にいる間か小窓が出ている間だけ置く）。2つ積むと、部屋を出るときと小窓を閉じるときに「戻る」を続けて2回
// 使うことになり、ブラウザによっては1回にまとまって、前のページまで戻ってしまうため。小窓が出た・消えたは body の直下の出入りで見る（小窓を作る所は直さない）。
// 閉じ方は、その小窓の Esc と同じ（Esc の受け口が無い小窓は外側を押したのと同じ）。どちらでも閉じない小窓なら、今までどおり部屋を出るかを聞く。
let backArmed = false; // 受け皿がいまの位置にあるか
let backDropping = false; // 自分で受け皿を消している途中（その popstate は聞かない）
let roomGuard = false; // 部屋（同じ画面の対局も）にいる間（armBack〜dropBack）
const POP_TOP = 'body > .invite-pop:not(.closing), body > .profile-pop, body > .qr-full';
// いちばん上は重なり（style.css の z-index: .qr-full 90 ＞ .profile-pop 70 ＞ .invite-pop 50）の順で選び、同じ種類なら後から出たもの（2026-12-08 の Codex の点検。
// 前は body の中の並びの最後を選び、招待の QR を大きく出している間にあとから出た抽選の小窓を、QR の裏なのに先に閉じていた）
const topPop = () => document.querySelector('body > .qr-full') ?? document.querySelector('body > .profile-pop')
  ?? [...document.querySelectorAll('body > .invite-pop:not(.closing)')].pop() ?? null;
function syncGuard() {
  if (backDropping) return; // 消している途中に足すと、消す「戻る」が足した方を消すことがある（popstate のあとで見直す）
  const want = roomGuard || !!topPop();
  if (want && !backArmed) {
    backArmed = true;
    if (!history.state?.bgGuard) history.pushState({ bgGuard: true }, '', location.href); // 再読み込みしたときは、もう受け皿の上にいる
  } else if (!want && backArmed) {
    backArmed = false;
    backDropping = true;
    history.back();
  }
}
function armBack() { roomGuard = true; syncGuard(); }
function dropBack() { roomGuard = false; syncGuard(); }
// 小窓を「戻る」で閉じる。閉じたら true
function closeByBack(pop) {
  if (pop.matches('.qr-full')) { pop.click(); return true; }
  if (pop.matches('.profile-pop')) { closeProfile(); return true; }
  const shut = () => !pop.isConnected || pop.classList.contains('closing');
  pop.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  if (shut()) return true;
  pop.click(); // 外側を押したのと同じ（e.target が小窓の地）
  return shut();
}
new MutationObserver((recs) => {
  for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1 && n.classList.contains('invite-pop')) dragToClose(n); // 下へ引いて閉じる（dropPop の下）
  syncGuard();
}).observe(document.body, { childList: true });
window.addEventListener('popstate', () => {
  const dropping = backDropping;
  const asking = backArmed && !dropping;
  backDropping = false;
  backArmed = false;
  if (!S) setUrlRoom(null); // 前の部屋のリンクのままの履歴に戻ったときも、部屋には入らない
  if (!asking) { syncGuard(); return; }
  const pop = topPop();
  if (pop && closeByBack(pop)) { syncGuard(); return; }
  if (!S || !roomGuard) { syncGuard(); return; }
  if (notInYet()) { leave(false); return; } // まだ部屋に入れていない（2026-12-22）
  syncGuard(); // 聞いている間も受け皿を置く（聞く小窓が出ている間の「戻る」は「残る」と同じ）
  const s0 = S;
  askLeave().then((ok) => { if (ok && S === s0) leave(false); });
});

// 部屋を出る確認を小窓に（2026-12-06。UI・UX の24回目の9）: ブラウザの確認の窓のかわりに、アプリの小窓で聞き、出ると何が起きるかを絵で見せる。
// 押し間違えにくいよう、目立つボタンは「残る」。答えは Promise（出るなら true）。外側・Esc・「戻る」は「残る」と同じ。
// Claude の判断（出す絵と一言。どれも今の動きのとおりで、変わることは言わない）:
//  - 対局の途中のゲストで、自分が席にいる → 自分の札が「🤖 CPU」にめくれ「あなたの席は CPU が代わりに打ちます」（cpuControlled。部屋を出た人の席は CPU が打つ）。
//    毎フレーム動くゲーム（live）と CPU の入らないゲーム（noCpu）は、出たあとの席の扱いが違うので絵を出さない。
//  - ホストで、部屋にほかの人がいる → 部屋の人の札が止まって薄くなり、対局の途中は「みんなの対局が止まります」、待合室は「みんなは次の対局を始められません」
//    （CPU の手はホストの端末だけが考え、ゲストは始められないため。ゲストの画面は「部屋を作った人が出ました」になる）。
//  - それ以外（待合室のゲスト・観戦の人・ひとりのホスト）は「部屋を出ますか？」だけ。同じ画面の対局は「対局をやめてホームに戻りますか？」。
//  - 2026-12-28 から: ホストで、ほかの人がいて、1回でも決着した部屋の待合室・結果の画面 → みんなで「お開き」（closeAward の下）。いちばん大きいボタンは「🏆 表彰して、みんなでお開き」、
//    その下に「残る」と「先に出る」（今までの「出る」）。対局の途中と、まだ1回も決着していない部屋は今までどおり
function askLeave() {
  return new Promise((resolve) => {
    closeInvite();
    const online = S?.mode === 'online';
    const game = GAMES[S?.gameId];
    const mid = online && !!S.order && !resultUp;
    const others = online ? S.members.filter((id) => id !== S.myId) : [];
    let pic = '';
    let say = '';
    if (online && S.isHost && others.length) {
      const faces = [S.myId, ...others].slice(0, 4).map((id) => `<span class="lv-mini${id === S.myId ? ' me' : ''}">${esc(id === S.myId ? 'あなた' : nameOf(id))}</span>`).join('');
      pic = `<div class="leave-pic lv-host" aria-hidden="true">${faces}${others.length > 3 ? '<span class="lv-more">…</span>' : ''}<span class="lv-pause">⏸️</span></div>`;
      say = mid ? 'あなたが出ると、みんなの対局が止まります' : 'あなたが出ると、みんなは次の対局を始められません';
    } else if (mid && !S.isHost && myPlayer() >= 0 && game && !game.live && !(game.multi && game.noCpu)) {
      pic = `<div class="leave-pic" aria-hidden="true"><div class="lv-seat"><span class="a">${esc(nameOf(S.myId))}</span><span class="b">🤖 CPU</span></div></div>`;
      say = 'あなたの席は CPU が代わりに打ちます';
    }
    const title = online ? '部屋を出ますか？' : '対局をやめてホームに戻りますか？';
    const party = online && S.isHost && others.length > 0 && !mid && hereCount('games') > 0;
    if (party) {
      pic = `<div class="end-pic" aria-hidden="true"><span>🥉</span><span>🥇</span><span>🥈</span></div>${iconRow(roomIcons())}`;
      say = '';
    }
    const pop = document.createElement('div');
    pop.className = 'invite-pop leave-pop' + (party ? ' party' : '');
    pop.setAttribute('role', 'alertdialog');
    pop.setAttribute('aria-modal', 'true');
    pop.setAttribute('aria-label', title);
    pop.innerHTML = `<div class="invite-box"><div class="invite-title">${title}</div>${pic}${say ? `<p class="leave-say">${say}</p>` : ''}</div>`;
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; dropPop(pop); syncLook(); resolve(v); };
    const row = document.createElement('div');
    row.className = 'invite-actions';
    if (party) {
      const go = makeButton('🏆 表彰して、みんなでお開き', () => { done(false); send({ type: 'award', end: true }); showAward(true); });
      go.classList.add('end-go');
      pop.querySelector('.invite-box').append(go);
      row.append(makeButton('残る', () => done(false), 'secondary'), makeButton('先に出る', () => done(true), 'ghost'));
    } else row.append(makeButton(online ? '残る' : '続ける', () => done(false), 'primary'), makeButton(online ? '出る' : 'ホームへ', () => done(true), 'secondary'));
    pop.querySelector('.invite-box').append(row);
    pop.addEventListener('click', (e) => { if (e.target === pop) done(false); });
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(false); });
    document.body.append(pop);
    row.querySelector('button').focus();
    // 小窓が出てから少しして札がめくれる・止まる（動きを減らす設定では、はじめから後の形で出す）
    const p = pop.querySelector('.leave-pic');
    if (p) {
      const turn = () => p.classList.add('on');
      if (lessMotion()) turn(); else setTimeout(turn, 650);
    }
    // 小窓が外から消されたら（部屋を出された・ほかの小窓が開いた）残ったことにする
    const watch = new MutationObserver(() => { if (!pop.isConnected || pop.classList.contains('closing')) { watch.disconnect(); done(false); } });
    watch.observe(document.body, { childList: true });
    watch.observe(pop, { attributes: true, attributeFilter: ['class'] });
  });
}
// 確認の小窓（2026-12-07 本人の選択。room.md「UI・UX の26回目」の6）: 残っていたブラウザの確認の窓（confirm・alert・prompt）のかわりに、部屋を出る確認（askLeave）と同じ見た目の小窓で聞く。
// 答えは Promise（する＝true）。外側・Esc・「戻る」・ほかの小窓が開いた は「しない」。目立つボタンは安全な側（no。no が無い知らせだけの小窓は yes が1つ）。
// pic = 何が起きるかの絵（.leave-pic の入れ物。小窓が出て少ししてから .on が付く）。warn = する側のボタンの字を赤に。
// Claude の判断: 聞いている間に部屋・対局が替わったら「しない」にする（呼ぶ側で S と round を見比べる。sameRoom）。ゲームの中の確認は util.js の askSure から来る（下の setAsker）
function askYesNo({ title, say = '', pic = '', yes, no = 'やめる', warn = false, yesFirst = false, cls = '' }) { // yesFirst = する側を目立つボタンにする（部屋を作った人が出たときの「ホームへ」）
  return new Promise((resolve) => {
    closeInvite();
    const pop = document.createElement('div');
    pop.className = 'invite-pop leave-pop' + (cls ? ' ' + cls : '');
    pop.setAttribute('role', 'alertdialog');
    pop.setAttribute('aria-modal', 'true');
    pop.setAttribute('aria-label', title);
    pop.innerHTML = `<div class="invite-box"><div class="invite-title"></div>${pic}<p class="leave-say"></p></div>`;
    pop.querySelector('.invite-title').textContent = title; // ゲームの名前などが入るので textContent
    const sayEl = pop.querySelector('.leave-say');
    if (say) sayEl.textContent = say; else sayEl.remove();
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; dropPop(pop); syncLook(); resolve(v); };
    const row = document.createElement('div');
    row.className = 'invite-actions';
    if (no && yesFirst) row.append(makeButton(yes, () => done(true), 'primary'), makeButton(no, () => done(false), 'secondary'));
    else if (no) row.append(makeButton(no, () => done(false), 'primary'), makeButton(yes, () => done(true), warn ? 'secondary warn' : 'secondary'));
    else row.append(makeButton(yes, () => done(true), 'primary'));
    pop.querySelector('.invite-box').append(row);
    pop.addEventListener('click', (e) => { if (e.target === pop) done(false); });
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') done(false); });
    document.body.append(pop);
    row.querySelector('button').focus();
    const p = pop.querySelector('.leave-pic');
    if (p) {
      const turn = () => p.classList.add('on');
      if (lessMotion()) turn(); else setTimeout(turn, 650);
    }
    // 小窓が外から消されたら（部屋を出された・ほかの小窓が開いた）しないことにする
    const watch = new MutationObserver(() => { if (!pop.isConnected || pop.classList.contains('closing')) { watch.disconnect(); done(false); } });
    watch.observe(document.body, { childList: true });
    watch.observe(pop, { attributes: true, attributeFilter: ['class'] });
  });
}
// 部屋を作った人が出たら、残った人に小窓で知らせる（2026-12-07 本人の選択。room.md「UI・UX の26回目」の5）: 部屋を作った人が自分で部屋を出た合図（bye）を受けたとき、
// 「部屋を作った人が出ました」の小窓に、この部屋のまとめ（roomSummary。自分が1局も遊んでいなければ出さない）と「ホームへ」を出す。前は部屋の帯の小さな字が変わるだけで、
// 対局中は帯が畳まれていて盤が止まった理由が分からなかった。部屋を作った人が入り直したら小窓は閉じる（onMessage の hello。部屋の保存が残っている別のタブ
// （出る前に複製したタブ など）から戻ったときだけ起きる。2026-12-09 に tools/probes/unverified-1209b.mjs の host-left で、保存を戻して入り直す形で確かめた）。
// Claude の判断: 目立つボタンは「ホームへ」（残っても次の対局を始められないため）。外側・Esc は残る。通信が切れただけのとき（「ホストを待っています」の帯）は出さない
function showHostLeft() {
  if (!S || S.isHost || S.mode !== 'online' || el('screen-play').hidden) return;
  const sum = roomSummary();
  const pic = sum
    ? `<div class="host-left-sum"><b>${esc(`${sum.where}で ${sum.mine}局・${sum.wins}勝`)}</b>${sum.icons.length ? `<span class="room-sum-row">${sum.icons.map((g) => `<span class="room-sum-ic" title="${esc(g.name)}">${g.icon}</span>`).join('')}</span>` : ''}${sum.best ? `<span class="room-sum-row">いちばん勝った人: ${esc(sum.best)}</span>` : ''}</div>`
    : '';
  const mark = roomMark();
  // 一言と待合室のボタン（2026-12-09 本人の決定。前は「戻ってくるまで、次の対局は始められません」「このまま待つ」）: 自分で出た人は同じ部屋を開き直しても
  // 部屋を作った人としては戻れない（leave が部屋の保存を消すので、ふつうの人として入ろうとして待つ）ため、待たせる書き方をやめた
  askYesNo({ title: '部屋を作った人が出ました', say: 'この部屋では、次の対局はもう始められません', pic, yes: 'ホームへ', no: S.order && !S.lobbyView ? '盤を見る' : '閉じる', yesFirst: true, cls: 'host-left-pop' })
    .then((ok) => { if (ok && S === mark.s) leave(false); });
}
// 聞いている間に部屋や対局が替わっていないか（替わっていたら、答えが「する」でも何もしない）
const roomMark = () => ({ s: S, round: S?.round });
const sameRoom = (m) => S === m.s && S?.round === m.round;
// ゲームの中の確認（util.js の askSure）をこの小窓につなぐ。文の終わりの（…）は、小窓では下の一言に回す
setAsker((text, yes, no) => {
  const m = String(text).match(/^(.*?)（(.*)）$/s);
  const mark = roomMark();
  return askYesNo({ title: m ? m[1] : text, say: m ? m[2] : '', yes, no }).then((ok) => ok && sameRoom(mark));
});
// 成績を0に戻す確認の絵: いま出ている成績の棒を写し、小窓の中で0へ縮める
function tallyPic() {
  const bars = document.querySelector('.tally-bars');
  if (!bars) return '';
  const c = bars.cloneNode(true);
  c.classList.remove('still');
  return `<div class="leave-pic ask-tally" aria-hidden="true">${c.outerHTML}</div>`;
}
// 招待のリンクを写せなかったとき（前はブラウザの入力の窓）: リンクを欄に出し、押すと全部選ぶ
function showLink(href) {
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', '招待リンク');
  pop.innerHTML = '<div class="invite-box"><div class="invite-title">このリンクを友だちに送ってください</div><input class="link-out" readonly aria-label="招待リンク"></div>';
  const input = pop.querySelector('input');
  input.value = href;
  input.onfocus = input.onclick = () => input.select();
  pop.querySelector('.invite-box').append(closeBar());
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  input.focus();
}
window.addEventListener('beforeunload', (e) => {
  if (!S || notInYet() || verLoad || earlyHome?.taken === false) return; // verLoad・earlyHome: 「↻ 新しくなりました」を押した・動き出せずに「↻ もう一度」を押した読み込み直し（同じ部屋へ戻る）
  e.preventDefault();
  e.returnValue = ''; // 古いブラウザ向け
});

// 招待（2026-10-07 の13回目で QR コードを足した）: 「招待する」で小窓を開き、部屋に入るための QR コードと部屋コードを出す。
// 「リンクを送る」で前と同じく共有の画面（無ければリンクのコピー）を出す。
// QR コードを作る道具（qrcode-generator。MIT ライセンス）は mqtt.js と同じく unpkg から版を固定して、初めて開いたときだけ読む。
// 読めないとき（電波が悪いなど）は QR コードを出さず、部屋コードとリンクを送るボタンだけにする（Claude の判断）。
const QR_LIB = 'https://unpkg.com/qrcode-generator@1.4.4/qrcode.js';
let qrLoading = null;
function loadQr() {
  if (typeof window.qrcode === 'function') return Promise.resolve(window.qrcode);
  qrLoading ??= new Promise((resolve, reject) => {
    const sc = document.createElement('script');
    sc.src = QR_LIB;
    sc.onload = () => (typeof window.qrcode === 'function' ? resolve(window.qrcode) : reject(new Error('qrcode')));
    sc.onerror = () => { qrLoading = null; reject(new Error('qrcode')); };
    document.head.append(sc);
  });
  return qrLoading;
}
// 文字から QR コードの SVG を作る（黒いマスを1本の path にまとめる）
function qrSvg(qrcode, text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const m = 4; // まわりの白い余白（4マス）
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + m * 2} ${n + m * 2}" shape-rendering="crispEdges" role="img" aria-label="部屋に入るための QR コード"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

// アプリ版の招待リンク（2026-12-04 本人の選択「推奨①で作る」）: アプリとウェブは別の部屋（net.js の TOPIC_PREFIX）なので、
// アプリ版のリンクには &app=1 を付ける。ウェブ版でそれを開いたら入らずに知らせる（下の appRoomNotice）。アプリでリンクを貼ったときは room= だけ読むので入れる
// LINE で押したリンクは、LINE の中の画面でなくいつものブラウザで開く（2026-12-29 本人の選択。room.md「UI・UX の42回目」の2）: ウェブ版のリンクには、LINE が見る目印 openExternalBrowser=1 を付ける
// （LINE の公式の仕様。ほかのアプリでは何も起きない）。LINE の中の画面は、覚えた名前・記録がいつものブラウザと別になり、裏に回すと切れやすい。
// Claude の判断: QR も同じ住所にする（LINE の QR 読み取りでも効くように）。開いたら住所からは外す（setUrlRoom）。アプリ版のリンクは、開いてもお知らせだけなので付けない
function inviteUrl() {
  const url = new URL(IS_APP ? WEB_URL : location.href);
  url.search = '?room=' + S.code + (IS_APP ? '&app=1' : '&openExternalBrowser=1');
  url.hash = '';
  return url.href;
}

// もう一方の版の部屋のリンクか（ウェブ版で &app=1 のあるもの・アプリ版で無いもの）
const otherLink = (text) => /[?&]room=/.test(text) && /[?&]app=1(?![^&#])/.test(text) !== IS_APP;
// もう一方の版の部屋の招待リンクを開いた・貼ったときの知らせ。同じコードの別の部屋に入らないように（来ない返事を待ち続けないように）、入らずに出す
function appRoomNotice(code) {
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop app-room-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  const title = IS_APP ? 'ブラウザ版の部屋です' : 'アプリの部屋です';
  const note = IS_APP ? 'この部屋には、アプリからは入れません。もらったリンクを、ブラウザで開いてください。' : 'この部屋には、App Store 版のアプリ「みんなの遊び場」から入れます。アプリで部屋コードを入れてください。';
  pop.setAttribute('aria-label', title);
  pop.innerHTML = `<div class="invite-box">
    <div class="invite-title">${title}</div>
    <p class="invite-note phrase">${phraseHtml(note) ?? note}</p>
    <div class="invite-code">部屋コード <strong>${esc(code)}</strong></div>
  </div>`;
  const row = closeBar();
  pop.querySelector('.invite-box').append(row);
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  row.querySelector('button')?.focus();
}

// 招待の文に部屋のいま（2026-12-04 本人の選択。room.md「UI・UX の23回目」）: 「いま3人・あと1人入れます（2〜4人）」。
// Claude の判断: 遊べる席は、カードの仲間は lineup の上限（チームのゲームはチームの数の倍数に切り下げた数）、盤のゲームは席の数（boardSeats）。
// 席が埋まっていれば「観戦で入れます」。入れる人数は部屋の上限（MAX_MEMBERS）でも切る。対局の途中でも同じ文（入った人は待合室か観戦から）
function inviteNow() {
  const game = GAMES[S.gameId];
  if (!game) return '';
  const n = S.members.length;
  if (S.und) return n >= MAX_MEMBERS ? `いま${n}人で満員です。` : n > 1 ? `いま${n}人います。` : '';
  // 決まった CPU の席（ウミガメのスープの CPU の出題者。fixedCpus）は人が座れないので数えない（2026-12-04 の Codex の点検）
  const fixed = game.multi && game.noCpu ? (game.fixedCpus?.(rulesOf(S.gameId, S.rules)) ?? 0) : 0;
  const seats = game.multi ? lineup(game).max - fixed : boardSeats(S.gameId, S.rules);
  const playing = S.members.filter((id) => !S.bench?.includes(id)).length;
  const free = Math.min(seats - playing, MAX_MEMBERS - n);
  const range = game.multi ? `（${playersText(game)}）` : '';
  if (n >= MAX_MEMBERS) return `いま${n}人で満員です。`;
  return free > 0 ? `いま${n}人・あと${free}人入れます${range}。` : `いま${n}人・観戦で入れます。`;
}

async function shareInvite() {
  const href = inviteUrl();
  const text = `${S.und ? 'いっしょに遊ぼう！' : `${GAMES[S.gameId]?.name ?? 'ボードゲーム'}で対戦しよう！`} ${inviteNow()}部屋コード: ${S.code}`;
  if (navigator.share) {
    try { await navigator.share({ title: '対戦しよう', text, url: href }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${href}`);
    toast('招待リンクをコピーしました');
  } catch {
    showLink(href);
  }
}

// 小窓の「閉じる」をそろえる（2026-12-22 本人の選択。room.md「UI・UX の38回目」の12）: どの小窓も、白い枠の「閉じる」を小窓の下の端に留める（.pop-foot。中身が長い小窓は箱の中だけが送れ、「閉じる」はいつも見える）。
// 前は、色も場所も小窓ごとに違い、ランキングは成績を開くと 3,770px 下まで送らないと出てこなかった。before = 「閉じる」の左に並べるボタン。
// 抽選の小窓の「✕ 閉じる」（待合室の中の欄に戻すだけ。20秒で選ぶ間のもの）は、見本のとおり右上のまま
function closeBar(fn = closeInvite, ...before) {
  const row = document.createElement('div');
  row.className = 'invite-actions pop-foot';
  row.append(...before, makeButton('閉じる', fn, 'secondary'));
  return row;
}
// 日本語の変換を決める Enter・取り消す Esc は、画面の側（小窓を閉じる・部屋の名前を決める など）へ渡さない（Mac。Safari は isComposing が付かないので 229 も見る）
document.addEventListener('keydown', (e) => { if ((e.isComposing || e.keyCode === 229) && (e.key === 'Enter' || e.key === 'Escape')) e.stopPropagation(); }, true);
function closeInvite() { document.querySelector('.qr-full')?.remove(); dropPop(document.querySelector('.invite-pop:not(.closing)')); syncLook(); }
// 小窓を閉じる（2026-11-06 の画面の切り替え）: ふわっと消してから外す。消える間は押せず（.closing）、読み上げにも出さず、id も外す
// （すぐ次の小窓を開くことがあり、同じ id が2つになると「あなたの名前」の字を押したとき消える方の欄へ行くため）
// 次の対局が始まったら、投票・ゲームを変える・表彰・お開き付きの「部屋を出ますか？」の小窓を閉じる（始まった盤を隠さないように。2026-12-28）
function dropForRound() { for (const p of document.querySelectorAll('body > :is(.picker-pop, .award-pop, .leave-pop.party):not(.closing)')) dropPop(p); }
function dropPop(pop) {
  if (!pop) return;
  if (lessMotion()) { pop.remove(); return; }
  if (pop.contains(document.activeElement)) document.activeElement.blur();
  pop.classList.add('closing');
  pop.setAttribute('aria-hidden', 'true');
  for (const x of pop.querySelectorAll('[id]')) x.removeAttribute('id');
  setTimeout(() => pop.remove(), 160);
}

// 小窓を下へ引いて閉じる（2026-12-06。UI・UX の24回目の7）: 小窓の箱の上の端に短いつまみを出し、下へ引くと指に付いて動き、ある程度引いて離すと閉じる。少しだけなら元に戻る。
// Claude の判断:
//  - 付けるのは .invite-pop の全部（body に足されたときに付ける。小窓を作る所は直さない）。閉じ方は「戻る」と同じ closeByBack（その小窓の Esc か外側を押したのと同じ）。
//  - 引けるのはつまみと見出し（.invite-title・ゲームの小窓の .sheet-head・抽選の .draw-head）から（箱の中の欄・ボタン・横に送る列・音量の棒と取り合わないように）。
//  - GRAB_CLOSE px より下で離すか、速く払う（GRAB_FLICK px/ms より速く、24px より下）と閉じる。上へは動かさない。
//  - 箱を作り直す小窓（見やすさ・抽選 など）でもつまみが消えないよう、小窓の中が変わったら付け直す。つまみは箱の最後の子に置く（:first-child を使う見た目と取り合わないように）。
const GRAB_CLOSE = 90;
const GRAB_FLICK = 0.6;
const GRAB_FROM = '.pop-grip, .invite-title, .sheet-head, .draw-head';
function dragToClose(pop) {
  if (pop.dataset.grab) return;
  pop.dataset.grab = '1';
  const grip = document.createElement('i');
  grip.className = 'pop-grip';
  grip.setAttribute('aria-hidden', 'true');
  const put = () => {
    const box = pop.firstElementChild;
    if (box && box !== grip && grip.parentNode !== box) { box.append(grip); box.classList.add('has-grip'); }
  };
  put();
  new MutationObserver(put).observe(pop, { childList: true, subtree: true });
  let d = null;
  pop.addEventListener('pointerdown', (e) => {
    const box = pop.firstElementChild;
    if (d || e.button > 0 || pop.classList.contains('closing') || !box?.contains(e.target)) return;
    if (!e.target.closest(GRAB_FROM) || e.target.closest('button, a, input, select, textarea, label')) return;
    const t = performance.now();
    d = { id: e.pointerId, box, y0: e.clientY, dy: 0, at: [[t, e.clientY], [t, e.clientY]] };
    box.setPointerCapture?.(e.pointerId);
    box.classList.add('pop-moved', 'pop-drag'); // pop-moved: 出てくる動き（animation の fill）を外して transform を効かせる。外すと出てくる動きがもう一度始まるので付けたまま
    box.style.transition = 'none';
  });
  pop.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return;
    d.dy = Math.max(0, e.clientY - d.y0);
    d.at = [d.at[1], [performance.now(), e.clientY]];
    d.box.style.transform = d.dy ? `translateY(${d.dy}px)` : '';
    pop.style.backgroundColor = d.dy ? `rgba(0, 0, 0, ${Math.max(0.08, 0.45 - d.dy / 700)})` : '';
  });
  const end = (e) => {
    if (!d || e.pointerId !== d.id) return;
    const { box, dy, at } = d;
    d = null;
    box.classList.remove('pop-drag');
    const v = (at[1][1] - at[0][1]) / Math.max(1, at[1][0] - at[0][0]);
    const quick = lessMotion();
    if ((dy > GRAB_CLOSE || (dy > 24 && v > GRAB_FLICK)) && closeByBack(pop)) {
      if (!quick) { box.style.transition = 'transform .16s ease-in'; box.style.transform = `translateY(${dy + 160}px)`; }
      return;
    }
    box.style.transition = quick ? 'none' : 'transform .28s cubic-bezier(.3, 1.4, .5, 1)';
    box.style.transform = '';
    pop.style.backgroundColor = '';
  };
  pop.addEventListener('pointerup', end);
  pop.addEventListener('pointercancel', end);
}

/* ---------- お問い合わせ・通報・ライセンス（2026-10-21 本人の決定。App Store の審査 1.2 の連絡先と通報） ---------- */
// 窓口はこのアプリ用の Google フォーム（本人が作る。作ったら CONTACT_URL に入れる）。メールアドレスは出さない。
// 通報（名前を押すと出る名前の札の「通報」。2026-12-08 までは部屋の人の一覧の中）は、部屋コードと相手の名前を写せる形で出してからフォームを開く（相手の名前をフォームの住所に入れて送らない）。
// フォームに Google へのログインが要る項目（ファイルを付けるなど）を作ったら、app/privacy.html の第2条も直す（いまは「ご記入いただいた内容だけ」と書いている）。
const CONTACT_URL = '';
// 特定商取引法に基づく表記（2026-12-10 本人の決定。app/tokushoho.html）。アプリ版のお問い合わせの小窓と、購入の小窓（遊びを開ける・色・広告を消す）の下に出す。
// 公開サイトの住所で開く（殻は外の住所を Safari で開き、アプリの画面は部屋の中でもそのまま残る。中の住所だと部屋から離れてしまう）
const TOKUSHOHO_URL = `${WEB_URL}tokushoho.html`;
const legalNote = () => `<p class="invite-note"><a href="${TOKUSHOHO_URL}" target="_blank" rel="noopener">特定商取引法に基づく表記</a></p>`;
const OFL_NOTE = 'SIL Open Font License 1.1（https://openfontlicense.org）。使う字だけを切り出して使っています。全文: fonts/OFL.txt';
const LICENSES = [
  ['mqtt.js（通信）', 'Copyright (c) 2015-2016 MQTT.js contributors'],
  ['qrcode-generator（招待の QR コード）', 'Copyright (c) 2009 Kazuhiko Arase'],
  ['inappropriate-words-ja（言葉のふるいの一覧のもと）', 'Copyright (c) 2020 K Hashimoto'],
  // CC BY 4.0 は作者の表示と、手を入れたことの表示が条件（どの音が OtoLogic かは sound.js の先頭）
  ['効果音の一部', 'OtoLogic（https://otologic.jp/）', 'CC BY 4.0（https://creativecommons.org/licenses/by/4.0/deed.ja）。長さと大きさを整えて使っています'],
  // VOICEVOX の規約で、使った声の表記が要る（2026-11-08。声の作りは sound.js の先頭）
  ['声', 'VOICEVOX:雨晴はう ／ VOICEVOX:猫使ビィ', 'VOICEVOX（https://voicevox.hiroshiba.jp/）で作った声を使っています'],
  // 見出しの字体（2026-11-09。app/fonts/。OFL は著作権の表示とライセンスを添えることが条件。全文は app/fonts/OFL.txt）
  ['字体 Zen Maru Gothic（見出し）', 'Copyright 2021 The Zen Maru Gothic Project Authors', OFL_NOTE],
  ['字体 Yuji Syuku（判子）', 'Copyright 2021 The Yuji Project Authors', OFL_NOTE],
  ['字体 Dela Gothic One（帯・技の名前）', 'Copyright 2020 The Dela Gothic Project Authors', OFL_NOTE],
  // アプリ版の殻と広告の部品（native/package.json）。ウェブ版には入っていないので出さない
  ...(IS_APP ? [
    ['Capacitor（アプリの殻）', 'Copyright (c) 2017-present Drifty Co.'],
    ['@capacitor-community/admob（広告）', 'Copyright (c) 2021 Capacitor Community'],
    ['@capacitor/haptics（振動）', 'Copyright 2020-present Ionic'],
    // MPL-2.0 は、使った部品のソースの置き場所を知らせることが条件（ファイル単位のライセンス。部品には手を入れていない）
    ['@capgo/native-purchases（広告を消す）', 'Martin Donadieu（Capgo）', 'Mozilla Public License 2.0（https://mozilla.org/MPL/2.0/）。ソース: https://github.com/Cap-go/capacitor-native-purchases'],
  ] : []),
];
const MIT_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

function openAbout(reportId = null) {
  closeInvite();
  const report = reportId !== null && S?.mode === 'online';
  const who = report ? (S.names?.[reportId] ? mask(S.names[reportId]) : 'ゲスト') : '';
  const pop = document.createElement('div');
  pop.className = 'invite-pop about-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', report ? '通報する' : 'お問い合わせ・通報');
  const form = CONTACT_URL
    ? `<a class="btn primary about-form" href="${esc(CONTACT_URL)}" target="_blank" rel="noopener">フォームを開く</a>`
    : '<p class="invite-note">（窓口のフォームを準備しています）</p>';
  pop.innerHTML = `<div class="invite-box about-box">
    <div class="invite-title">${report ? '通報する' : 'お問い合わせ・通報'}</div>
    ${report
    ? `<p class="invite-note">いやな名前・言葉・絵があったら、フォームで知らせてください。フォームには、下の部屋コードと名前を書いてください。</p>
      <div class="invite-code">部屋コード <strong>${esc(S.code)}</strong></div>
      <div class="invite-code about-who">名前 <strong>${esc(who)}</strong></div>
      <p class="invite-note">すぐに見えなくしたいときは、その人の名前を押して「隠す」を押してください（あなたの画面だけで隠れます）。</p>`
    : `<p class="invite-note">不具合・ご意見と、いやな名前・言葉・絵の通報は、下のフォームで受け付けています。部屋の中からは、その人の名前を押すと出る「通報」でも送れます。</p>${IS_APP ? '<p class="invite-note">不適切な広告・年齢に合わない広告が出たときも、このフォームで知らせてください。</p>' : ''}`}
    ${form}
    ${report ? '' : '<p class="invite-note"><a href="privacy.html">プライバシーポリシー</a></p>'}
    ${report || !IS_APP ? '' : legalNote()}
    ${report ? '' : `<details class="about-license"><summary>ライセンス</summary>${LICENSES.map(([n, c, lic]) => `<p><b>${esc(n)}</b><br>${esc(lic ?? 'MIT License')}<br>${esc(c)}</p>`).join('')}<pre>${esc(MIT_TEXT)}</pre></details>`}
  </div>`;
  const row = closeBar(closeInvite, ...(report ? [makeButton('部屋コードと名前を写す', async () => {
    try { await navigator.clipboard.writeText(`部屋コード: ${S.code} / 名前: ${who}`); toast('写しました。フォームに貼り付けてください'); } catch { toast('写せませんでした。手で書き写してください'); }
  }, 'secondary')] : []));
  pop.querySelector('.about-box').append(row);
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  row.querySelector('button')?.focus();
}

/* ---------- ランキング（2026-10-22 本人の決定。記録は records.js、Game Center は native.js） ---------- */
// 遊んだ日の暦（2026-12-04 本人の選択。room.md「UI・UX の23回目」の9）: 今週までの5週（月曜はじまり）を、その日に遊んだ対局の数（records.js の days）で濃く塗る。今日は枠で囲む。
// Claude の判断: 濃さは 1〜2局・3〜5局・6局から の3段。先の日は薄い点線。数は records.js が整えた正の整数だけ
function dayGrid(days) {
  const now = new Date();
  const dow = (now.getDay() + 6) % 7;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow - 28);
  const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let total = 0;
  let count = 0;
  const cells = [];
  for (let i = 0; i < 35; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const n = days[key(d)] ?? 0;
    const lv = n >= 6 ? 3 : n >= 3 ? 2 : n >= 1 ? 1 : 0;
    if (n) { total += n; count++; }
    const cls = i > 28 + dow ? ' later' : i === 28 + dow ? ' today' : '';
    cells.push(`<i class="day-cell lv${lv}${cls}" title="${d.getMonth() + 1}/${d.getDate()}${n ? ` ${n}局` : ''}">${d.getDate() === 1 ? `<span>${d.getMonth() + 1}月</span>` : ''}</i>`);
  }
  return `<div class="rank-days"><div class="rank-head">遊んだ日（5週・${count}日・${total}局）</div>
    <div class="day-grid" aria-hidden="true">${['月', '火', '水', '木', '金', '土', '日'].map((w) => `<b>${w}</b>`).join('')}${cells.join('')}</div></div>`;
}
// ホームの「🏆 ランキング」で開く小窓。上に自分の記録（遊んだ対局・人がいた対局の勝ち・自己ベスト）、アプリ版は下に Game Center の順位
// （ランキングを選ぶと上位10人と自分の順位。全国と Game Center の友だちを切り替えられる）。名前は外から来た文字なので esc を通す。
function openRanking() {
  closeInvite();
  markNew('rank', false);
  const rec = readRecords();
  const pop = document.createElement('div');
  pop.className = 'invite-pop rank-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', 'ランキング');
  // ランキングの自己ベストに前の記録からの伸び（2026-12-03 本人の選択。room.md「UI・UX の21回目」）: 更新した記録（records.js の pv・pd がある）の横に伸びた分、
  // 下に前の記録と日付を出す。前にランキングを開いたときに見た数字（RANK_SEEN_KEY。端末ごと）と違えば、見た数字（無ければ前の記録）から回って上がる。
  // Claude の判断: 記録はどれも大きいほど良い数字なので、伸びは「今 − 前」。動きを減らす設定の端末では回さない
  const seenBest = readJson(RANK_SEEN_KEY) ?? {};
  const rolls = [];
  const rows = [];
  const home = !el('screen-home').hidden;
  const none = []; // 記録の無いゲーム（2026-12-10 本人の選択。room.md「UI・UX の30回目」の6）: 「まだ記録がありません」を並べず、札の列にまとめる
  for (const id of GAME_ORDER) {
    const game = GAMES[id];
    if (!game?.record) continue;
    const keys = Object.keys(rec.best).filter((k) => k.split('|')[0] === id).sort((a, b) => rec.best[b].v - rec.best[a].v);
    if (!keys.length) { none.push(id); continue; }
    const items = keys.map((k) => {
        const b = rec.best[k];
        const up = Number.isInteger(b.pv) && b.v > b.pv;
        const from = up && seenBest[k] !== b.v ? (Number.isInteger(seenBest[k]) && seenBest[k] < b.v ? seenBest[k] : b.pv) : null; // 前に開いたあとで更新した数字だけ回す
        const gain = up ? `<span class="rank-gain">+${esc(game.record.fmt(b.v - b.pv))}</span>` : '';
        const prev = up ? `<span class="rank-prev">前 ${esc(game.record.fmt(b.pv))}${b.pd ? `（${Number(b.pd.slice(5, 7))}/${Number(b.pd.slice(8, 10))}）` : ''}</span>` : '';
        if (from !== null) rolls.push({ k, from, to: b.v, fmt: game.record.fmt });
        return `<li><span class="rank-rule">${esc(rulesText(game, k))}</span><span class="rank-val"><b data-rank-k="${esc(k)}">${esc(game.record.fmt(from ?? b.v))}</b>${gain}${prev}</span></li>`;
      }).join('');
    rows.push(`<div class="rank-game"><div class="rank-game-name">${game.icon ?? ''} ${esc(game.name)}（${esc(game.record.label)}）</div><ul>${items}</ul></div>`);
  }
  // ゲームごとの成績（27回目の案）: 遊んだ数の多い順。数は records.js が整えた整数だけ
  const per = Object.entries(rec.games).filter(([id]) => GAMES[id]).sort((a, b) => b[1].p - a[1].p || b[1].w - a[1].w);
  const perHtml = per.length
    ? `<details class="rank-per"><summary>ゲームごとの成績（${per.length}種類）</summary><ul class="rank-ol">${per.map(([id, g]) => `<li><span>${GAMES[id].icon ?? ''} ${esc(GAMES[id].name)}</span><b>${g.p}局・${g.w}勝</b></li>`).join('')}</ul>
      <p class="invite-note">勝ちはオンラインの対局だけ数えます（CPU だけが相手の対局も入ります）。</p></details>`
    : '';
  pop.innerHTML = `<div class="invite-box rank-box">
    <div class="invite-title">🏆 ランキング</div>
    ${canAchieve() ? '<button type="button" class="btn secondary rank-achv">🏅 実績（Game Center）</button>' : ''}
    <div class="rank-sum"><div><span>遊んだ対局</span><b>${rec.played}局</b></div><div><span>人がいた対局の勝ち</span><b>${rec.hwins}勝</b></div></div>
    ${medalShelf()}
    ${dayGrid(rec.days ?? {})}
    ${perHtml}
    ${titleNote('自己ベスト', 'この端末の記録で、詳細設定ごとに分けて残します。オンラインの対局で、自分が打った分だけ記録します。同じ画面の対局は「遊んだ対局」にだけ数えます。', 'rank-head')}
    ${rows.join('')}
    ${none.length ? `<div class="rank-none-box"><small>まだ記録のないゲーム</small><div class="rank-none-chips">${none.map((id) => `<${home ? 'button type="button"' : 'span'} class="rank-none-chip" data-id="${id}">${GAMES[id].icon ?? ''} ${esc(GAMES[id].name)}</${home ? 'button' : 'span'}>`).join('')}</div></div>` : ''}
    <div class="rank-gc"></div>
  </div>`;
  const box = pop.querySelector('.rank-box');
  bindTitleNote(box);
  // 記録の無いゲームの札を押すと、そのゲームのホームの小窓を開く（openGameSheet がランキングを閉じる）。
  // Claude の判断: 押せるのはホームから開いたときだけ。待合室の「🏆 自分の成績」から開いたときは札を見せるだけ（部屋の中から別の部屋を作らないように）
  for (const b of box.querySelectorAll('button.rank-none-chip')) b.onclick = () => openGameSheet(b.dataset.id);
  // 🏅 実績（App Store 版だけ。2026-12-18 本人の選択。UI・UX の36回目の5。前はホームの一番下）: Game Center の実績の画面を開く
  const achv = box.querySelector('.rank-achv');
  if (achv) achv.onclick = openAchv;
  box.append(closeBar());
  if (canRank()) drawBoards(box.querySelector('.rank-gc'));
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  box.querySelector('.pop-foot button')?.focus({ preventScroll: true });
  try { localStorage.setItem(RANK_SEEN_KEY, JSON.stringify(Object.fromEntries(Object.entries(rec.best).map(([k, b]) => [k, b.v])))); } catch { /* 覚えられなくても見られる */ }
  for (const r of rolls) {
    const b = [...box.querySelectorAll('[data-rank-k]')].find((x) => x.dataset.rankK === r.k);
    if (!b) continue;
    if (lessMotion()) { b.textContent = r.fmt(r.to); continue; }
    const t0 = performance.now() + RANK_ROLL_WAIT_MS;
    const step = (t) => {
      if (!b.isConnected) return;
      const k = Math.max(0, Math.min(1, (t - t0) / RANK_ROLL_MS));
      b.textContent = r.fmt(Math.round(r.from + (r.to - r.from) * (1 - (1 - k) ** 3)));
      if (k < 1) requestAnimationFrame(step);
      else b.classList.add('rank-new');
    };
    requestAnimationFrame(step);
  }
}
const RANK_SEEN_KEY = 'bg-rank-seen';
const RANK_ROLL_WAIT_MS = 350; // 小窓が開いてから数字が回り始めるまで
const RANK_ROLL_MS = 900;

/* ---------- 小窓の見出しの「？」（2026-12-10 本人の選択。room.md「UI・UX の30回目」の5・6） ---------- */
// 小窓のいちばん下にあった説明の文を、見出しの横の「？」に畳む。押すと見出しのすぐ下に開き、もう一度で閉じる（開け閉めは詳細設定の説明と同じ形）。
// titleNote は見出しと畳んだ文の HTML（文は esc 済みか決まった字だけを渡す。cls は見出しの見た目）、bindTitleNote は小窓を作ったあとに押したときの動きを付ける
const titleNote = (titleHtml, noteHtml, cls = 'invite-title') => `<div class="${cls} tq-title">${titleHtml}<button type="button" class="tq" aria-expanded="false" aria-label="説明を開く">?</button></div>`
  + `<div class="tq-note"><div><p class="invite-note">${noteHtml}</p></div></div>`;
function bindTitleNote(box) {
  const q = box.querySelector('.tq');
  const note = box.querySelector('.tq-note');
  if (!q || !note) return;
  q.onclick = () => {
    const on = q.getAttribute('aria-expanded') !== 'true';
    q.setAttribute('aria-expanded', String(on));
    q.setAttribute('aria-label', on ? '説明を閉じる' : '説明を開く');
    note.classList.toggle('open', on);
  };
}

/* ---------- CPU 図鑑（2026-10-22 本人の決定。記録は records.js の cpus） ---------- */
// ホームの「📖 図鑑」で開く小窓（ボタンの名前はスマホ幅で2行に割れないよう短くした）。16体を CPU_NAMES の順に並べ、倒した CPU は名前と倒した回数（強さ「つよい」で倒したら ⭐）、まだの CPU は番号と影の絵（2026-12-10 から。前は「？？？」）。
function openZukan() {
  closeInvite();
  markNew('zukan', false);
  const { cpus } = readRecords();
  const got = CPU_NAMES.filter((n) => cpus[n]).length;
  const pop = document.createElement('div');
  pop.className = 'invite-pop zukan-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', 'CPU 図鑑');
  const cards = CPU_NAMES.map((n, i) => {
    const c = cpus[n];
    const no = String(i + 1).padStart(2, '0');
    // まだの札は番号と薄い影だけ（2026-12-10 本人の選択。room.md「UI・UX の30回目」の5。前は「❔ ？？？ まだ」）。2026-12-17 から影はその CPU の顔の輪郭（34回目の1。robo.js）
    if (!c) return `<li class="zukan-card" aria-label="No.${no} まだ"><span class="zukan-no">No.${no}</span><span class="zukan-face zk-sil" aria-hidden="true">${roboSvg(i, true)}</span></li>`;
    // CPU 図鑑の札を押すと裏返る（2026-12-03 本人の選択。room.md「UI・UX の21回目」）: 裏に倒したゲームの絵（新しい順）とはじめて倒した日（records.js の g・d）。
    // それより前に倒した分は記録が無いので「—」。Claude の判断: もう一度押すと表に戻る。動きを減らす設定の端末では回さずに入れ替える
    const icons = (c.g ?? []).filter((g) => GAMES[g]).map((g) => `<span title="${esc(GAMES[g].name)}">${GAMES[g].icon}</span>`).join('');
    const day = c.d ? `${Number(c.d.slice(5, 7))}/${Number(c.d.slice(8, 10))}` : '—';
    return `<li class="zukan-card got zk-flip"><button type="button" class="zk-in" aria-pressed="false" aria-label="${esc(n)}の札を裏返す">
      <span class="zk-face"><span class="zukan-no">No.${no}</span><span class="zukan-face">${roboSvg(i)}</span><b>${esc(n)}${c.hard ? ' ⭐' : ''}</b><span class="zukan-n">${c.n}回 倒した</span></span>
      <span class="zk-back"><b>${esc(n)}</b><span class="zk-games">${icons || '—'}</span><span class="zukan-n">はじめて ${day}</span></span></button></li>`;
  }).join('');
  // 見出しの下に集めた数の帯と、そろうと使える色「ロボ」の小さな見本（2026-12-10。30回目の5）。説明の文は見出しの「？」へ畳む（titleNote）。
  // Claude の判断: ロボの見本は色の小窓と同じ skinMini。そろったら帯の横に 🎉
  const all = CPU_NAMES.length;
  const robo = SKINS.find((s) => s.id === 'robo');
  const done = got >= all;
  pop.innerHTML = `<div class="invite-box zukan-box">
    ${titleNote('📖 CPU 図鑑', `オンラインの対局で、あなたが勝った対局にいた CPU が載ります。⭐ は強さ「つよい」で倒した CPU。${done ? '🎉 ぜんぶそろいました！ 色「ロボ」が使えます（ホームの「🎨 色」）' : `${all}体そろえると、色「ロボ」が使えるようになります。`}`)}
    <div class="zk-prog"><span class="zk-bar" role="img" aria-label="${got}/${all}体"><i style="width:${Math.round((got / all) * 100)}%"></i></span><b>${done ? '🎉 ' : ''}${got}/${all}</b>${robo ? `<span class="zk-robo">${skinMini(robo)}<small>ロボ</small></span>` : ''}</div>
    <ul class="zukan-list">${cards}</ul>
  </div>`;
  const box = pop.querySelector('.zukan-box');
  bindTitleNote(box);
  box.append(closeBar());
  for (const b of box.querySelectorAll('.zk-in')) b.onclick = () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  box.querySelector('.pop-foot button')?.focus({ preventScroll: true });
}

// Game Center の順位（アプリ版だけ）。押すまでは読まない（ログインの画面を勝手に出さないため）
function drawBoards(wrap) {
  const boards = allBoards(GAMES);
  wrap.innerHTML = `<div class="rank-head">全国のランキング（Game Center）</div>
    <div class="rank-pick"><select aria-label="ランキングを選ぶ">${boards.map((b) => `<option value="${esc(b.id)}">${esc(b.label)}</option>`).join('')}</select></div>
    <div class="rank-scope"></div><div class="rank-list"></div>`;
  const sel = wrap.querySelector('select');
  const list = wrap.querySelector('.rank-list');
  let scope = 'global';
  const scopeBox = wrap.querySelector('.rank-scope');
  const fmtOf = (id) => {
    const b = boards.find((x) => x.id === id);
    const g = b?.gameId ? GAMES[b.gameId] : null;
    return g ? (v) => g.record.fmt(v) : (v) => `${v}勝`;
  };
  const load = async () => {
    list.innerHTML = '<p class="invite-note">読み込んでいます…</p>';
    const id = sel.value;
    const r = await loadBoard(id, scope);
    if (!list.isConnected || sel.value !== id) return;
    if (!r) { list.innerHTML = '<p class="invite-note">Game Center にログインできないか、読み込めませんでした（iPhone の「設定」→「Game Center」でログインできます）</p>'; return; }
    const fmt = fmtOf(id);
    const items = r.entries.map((e) => `<li class="${e.me ? 'me' : ''}"><span class="rank-no">${e.rank}位</span><span class="rank-who">${esc(mask(e.name))}</span><b>${esc(fmt(e.value))}</b></li>`).join('');
    const mine = r.mine ? `<p class="rank-mine">あなたは ${r.mine.rank}位（${esc(fmt(r.mine.value))}）${r.total ? ` / ${r.total}人` : ''}</p>` : '<p class="rank-mine">あなたの記録はまだありません</p>';
    list.innerHTML = (items ? `<ol class="rank-ol">${items}</ol>` : '<p class="invite-note">まだだれも記録していません</p>') + mine;
  };
  const drawScope = () => {
    scopeBox.innerHTML = '';
    for (const [v, label] of [['global', '全国'], ['friends', '友だち']]) {
      scopeBox.append(makeButton(label, () => { scope = v; drawScope(); load(); }, v === scope ? 'primary small' : 'secondary small'));
    }
  };
  drawScope();
  list.append(makeButton('順位を見る', load, 'primary'));
  sel.onchange = load;
}

/* ---------- スキン（アプリ全体の色。2026-10-22 本人の決定。色の一覧と使えるかは skin.js） ---------- */
// ホームの「🎨 色」で開く小窓。はじめから・遊んで解放（条件といまの数）・アプリ版で買う（値段・買う・購入を復元）に分けて並べ、押すとすぐその色になる。
// 色見本を「小さな画面」に（2026-12-07 本人の選択。room.md「UI・UX の26回目」の8）: 色見本を、その色の組で描いた小さな画面（地・見出しの字・札2枚・ボタン）にする。前は地の色の帯と差し色の丸。
// Claude の判断: 色の値を二重に持たないよう、skin.js の色見本の2色（sw の地と差し色）だけで描く。札の地と字の色は、明るい組・暗い組（dark）の2通りを style.css の .skin-mini に置く
const skinMini = (sk) => `<span class="skin-mini${sk.dark ? ' dark' : ''}" style="background:${sk.sw[0]};--sa:${sk.sw[1]}" aria-hidden="true"><i class="sm-t"></i><i class="sm-c">⚫</i><i class="sm-c">🎴</i><i class="sm-b"></i></span>`;
function openSkins() {
  closeInvite();
  markNew('skin', false);
  const pop = document.createElement('div');
  pop.className = 'invite-pop skin-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', '色を選ぶ');
  const box = document.createElement('div');
  box.className = 'invite-box skin-box';
  pop.append(box);
  const prices = {};
  let busy = false;
  const draw = () => {
    const rec = readRecords();
    const cur = currentSkin().id;
    const list = shownSkins();
    box.innerHTML = '<div class="invite-title">🎨 色を選ぶ</div>'; // 説明の一文（アプリ全体の色が変わります…）は 2026-12-17 にやめた（room.md「UI・UX の34回目」の8。押すとすぐ変わるため）
    // ダークモード（2026-12-02。skin.js の「ダークモード」）: オフ・オン・端末に合わせる と、暗いときの色（暗い色の組から）。下の一覧はいつもの色のまま
    const mode = darkMode();
    box.insertAdjacentHTML('beforeend', '<div class="rank-head">🌙 ダークモード</div>');
    const seg = document.createElement('div');
    seg.className = 'view-seg skin-dark-seg';
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', 'ダークモード');
    for (const [v, t] of DARK_MODES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'view-opt' + (mode === v ? ' on' : '');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(mode === v));
      b.textContent = t;
      b.onclick = () => { setDarkMode(v); updateSky(); draw(); };
      seg.append(b);
    }
    box.append(seg);
    if (mode !== 'off') {
      box.insertAdjacentHTML('beforeend', '<div class="rank-head">暗いときの色</div>');
      const dgrid = document.createElement('div');
      dgrid.className = 'skin-grid';
      const dcur = currentDarkSkin().id;
      for (const sk of darkSkins().filter((s) => usable(s, rec))) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'skin-btn' + (sk.id === dcur ? ' on' : '');
        b.setAttribute('aria-pressed', String(sk.id === dcur));
        b.innerHTML = `${skinMini(sk)}<span class="skin-name">${sk.name}</span>`;
        b.onclick = () => { setDarkSkin(sk.id); updateSky(); draw(); };
        dgrid.append(b);
      }
      box.append(dgrid);
      box.insertAdjacentHTML('beforeend', `<p class="invite-note skin-light-note">ここから下は${mode === 'on' ? 'ダークモードをオフにしたとき' : '端末が明るい設定のとき'}の色です。</p>`);
    }
    for (const [kind, head] of [['free', 'はじめから選べる色'], ['unlock', '遊んで解放する色'], ['buy', '買う色']]) {
      const group = list.filter((s) => s.kind === kind);
      if (!group.length) continue;
      box.insertAdjacentHTML('beforeend', `<div class="rank-head">${head}</div>`);
      const grid = document.createElement('div');
      grid.className = 'skin-grid';
      for (const sk of group) {
        const ok = usable(sk, rec);
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'skin-btn' + (sk.id === cur ? ' on' : '') + (ok ? '' : ' locked');
        b.setAttribute('aria-pressed', String(sk.id === cur));
        b.innerHTML = `${skinMini(sk)}<span class="skin-name">${sk.name}</span>`;
        const nd = !ok && kind === 'unlock' ? needText(sk, rec) : null; // 解放までを帯と数で（2026-12-07）。条件の文は、押したときのお知らせと読み上げに残す
        if (nd) {
          b.insertAdjacentHTML('beforeend', `<span class="skin-need-bar"><span class="snb-track"><i style="width:${Math.round(nd.now / nd.max * 100)}%"></i></span><span class="skin-need">🔒 ${nd.now}/${nd.max}${nd.unit}</span></span>`);
          b.setAttribute('aria-label', `${sk.name}（まだ使えません。${nd.text}）`);
        }
        if (!ok && kind === 'buy') b.insertAdjacentHTML('beforeend', `<span class="skin-need">${prices[sk.id] === undefined ? '値段を確かめています…' : prices[sk.id] ? `🛒 ${esc(prices[sk.id])}` : 'いまは買えません'}</span>`);
        b.onclick = async () => {
          if (ok) { setSkin(sk.id); updateSky(); draw(); return; }
          if (nd) { toast(`🔒 ${nd.text}`); return; }
          if (kind !== 'buy' || busy || !prices[sk.id]) return;
          busy = true;
          const r = await buy(productOf(sk));
          busy = false;
          if (r === 'bought') { setSkin(sk.id); updateSky(); toast(`「${sk.name}」を買いました。ありがとうございます`); }
          else if (r === 'pending') toast('承認を待っています。承認されると使えるようになります');
          else if (r === 'error') toast('買えませんでした。時間をおいてもう一度お試しください');
          if (pop.isConnected) draw();
        };
        grid.append(b);
      }
      box.append(grid);
    }
    const back = [];
    if (list.some((s) => s.kind === 'buy')) {
      back.push(makeButton('購入を復元', async () => {
        if (busy) return;
        busy = true;
        const buys = SKINS.filter((s) => s.kind === 'buy');
        await restore(productOf(buys[0]));
        busy = false;
        const n = buys.filter((s) => owns(productOf(s))).length;
        toast(n ? `買った色を復元しました（${n}色）` : 'この Apple ID で色を買った記録が見つかりませんでした');
        if (pop.isConnected) draw();
      }, 'secondary'));
    }
    if (list.some((s) => s.kind === 'buy')) box.insertAdjacentHTML('beforeend', legalNote());
    box.append(closeBar(closeInvite, ...back));
  };
  draw();
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  box.querySelector('.skin-btn.on')?.focus();
  // 買う色の値段（Apple が決めた書き方）を読む
  const buys = shownSkins().filter((sk) => sk.kind === 'buy' && !owns(productOf(sk)));
  Promise.all(buys.map(async (sk) => { prices[sk.id] = await priceOf(productOf(sk)); })).then(() => { if (pop.isConnected && buys.length) draw(); });
}

/* ---------- 広告を消す（App Store 版だけ。2026-10-22 本人の決定。買う・復元は ads.js） ---------- */
// ホームの下の段のボタンから開く小窓。値段・「買う」・「購入を復元」（Apple の決まりで必須）を出す。対局の画面には出さない（本人の選択）。
const noAdsBtn = el('btn-noads');
function showNoAdsBtn() {
  const noAdsBtn = el('btn-noads'); // renderHome からも呼ぶので、下の const が決まる前でも読めるように
  noAdsBtn.hidden = !canBuyNoAds() || gated(); // 遊びが閉じているあいだは 🛒 の店の中（2026-12-18。UI・UX の36回目の5）
  noAdsBtn.textContent = hasNoAds() ? '広告なし（購入済み）' : '広告を消す';
}
onNoAdsChange(showNoAdsBtn);

function openNoAds() {
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop noads-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', '広告を消す');
  const box = document.createElement('div');
  box.className = 'invite-box';
  pop.append(box);
  let busy = false;
  const draw = (price) => {
    const owned = hasNoAds();
    box.innerHTML = `<div class="invite-title">広告を消す</div>
      <p class="invite-note">${owned
    ? '購入済みです。ホーム画面・待合室の帯の広告と、対局のあとの全画面の広告は出ません。'
    : '1回の買い切りで、ホーム画面・待合室の帯の広告と、対局のあとの全画面の広告が出なくなります。ゲームの勝ち負けには関わりません。'}</p>`;
    if (!owned) {
      const buy = makeButton(price === undefined ? '値段を確かめています…' : price ? `広告を消す（${price}）` : 'いまは買えません', async () => {
        if (busy) return;
        busy = true;
        buy.disabled = true;
        const r = await buyNoAds();
        busy = false;
        if (r === 'bought') { toast('広告を消しました。ありがとうございます'); draw(price); return; }
        buy.disabled = false;
        if (r === 'pending') toast('承認を待っています。承認されると広告が消えます');
        else if (r === 'error') toast('買えませんでした。時間をおいてもう一度お試しください');
      }, 'primary noads-buy');
      buy.disabled = !price;
      box.append(buy);
      if (price === null) box.insertAdjacentHTML('beforeend', '<p class="invite-note">App Store につながらないか、準備中です。時間をおいてもう一度開いてください。</p>');
    }
    const back = owned ? [] : [makeButton('購入を復元', async () => {
      if (busy) return;
      busy = true;
      const ok = await restoreNoAds();
      busy = false;
      toast(ok ? '購入を復元しました。広告は出ません' : 'この Apple ID で「広告を消す」を買った記録が見つかりませんでした');
      if (ok) draw(price);
    }, 'secondary')];
    box.insertAdjacentHTML('beforeend', legalNote());
    box.append(closeBar(closeInvite, ...back));
  };
  draw(undefined);
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  box.querySelector('.pop-foot button')?.focus({ preventScroll: true });
  if (!hasNoAds()) noAdsPrice().then((p) => { if (pop.isConnected) draw(p); });
}

/* ---------- 部屋に鍵をかける（2026-11-13 便利機能の1回目。本人の決定「パスワードで入れる」。room.md） ---------- */
// ホストが「招待する」の小窓で 🔒 を押すときにパスワードを決める（S.lockPw。ホストの端末にだけ持ち、state では「鍵がかかっているか」だけを送る）。
// 鍵がかかっている間、新しく入る人は hello に pw を入れないと入れない（ホストが type: 'locked' を返し、ゲストはパスワードの小窓を出す）。
// いま部屋にいる人と、一度入ったことのある端末（S.devs に印がある）はパスワードなしで入れる（本人の承認）。招待リンクと QR コードにはパスワードを入れない（本人の承認）。
// Claude の判断: パスワードは全角・半角と大文字・小文字をそろえて比べる（口で伝えたとき打ち方が違っても通るように）。20文字まで。
// 入れなかった人の名前をホストに一言で出す（同じ人は20秒に1回まで）。パスワードは公開の中継サーバーを通るので、ほかで使っているパスワードは使わないよう小窓に書いた。
const PW_MAX = 20;
const cleanPw = (t) => String(t ?? '').normalize('NFKC').replace(/\s+/g, '').toLowerCase().slice(0, PW_MAX);
function lockedOut(msg, dev) {
  if (!S.lockPw || S.members.includes(msg.from)) return false;
  if (dev && Object.values(S.devs ?? {}).includes(dev)) return false; // 一度入ったことのある端末
  return cleanPw(msg.pw) !== S.lockPw;
}
function refuseLocked(msg, name) {
  const bad = !!cleanPw(msg.pw);
  send({ type: 'locked', to: msg.from, bad });
  S.knockAt ??= {};
  if (Date.now() - (S.knockAt[msg.from] ?? 0) < 20000) return;
  S.knockAt[msg.from] = Date.now();
  const who = name ? `${mask(name)}さん` : 'だれか';
  toast(bad ? `🔒 ${who}がパスワードをまちがえました` : `🔒 ${who}が入ろうとしています（パスワードを伝えてください）`);
}
// ゲスト: 鍵がかかっていて入れなかった。bad = 入れたパスワードがちがった
function onLocked(bad) {
  if (S.lockWait && !bad) return; // もう聞いている
  S.lockWait = true;
  render();
  const open = document.querySelector('.invite-pop:not(.closing) .pw-ask #ask-pw');
  if (open && bad) fieldError(open, 'パスワードがちがいます'); // 欄の下に出す（2026-12-08。前は画面の下のお知らせ）
  if (!open) askPassword(bad); //閉じかけの小窓は数えない（間違いの返事が速いと、新しい小窓を開かずに消えたままになった。2026-11-13 Codex の点検の指摘）
}
function askPassword(bad = false) {
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', 'パスワード');
  pop.innerHTML = `<form class="invite-box name-ask pw-ask">
    <label class="invite-title" for="ask-pw">🔒 パスワード</label>
    <p class="invite-note">この部屋には鍵がかかっています。部屋を作った人に聞いたパスワードを入れてください。</p>
    <input id="ask-pw" maxlength="${PW_MAX}" autocomplete="off" autocapitalize="off" spellcheck="false">
    <div class="invite-actions"></div>
  </form>`;
  const form = pop.querySelector('form');
  const input = pop.querySelector('#ask-pw');
  const ok = makeButton('入る', null);
  ok.type = 'submit';
  const session = S;
  const cancel = () => { closeInvite(); if (S === session) leave(false); };
  form.querySelector('.invite-actions').append(ok, makeButton('やめる', cancel, 'secondary'));
  const check = () => { ok.disabled = !cleanPw(input.value); };
  input.addEventListener('input', check);
  check();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const pw = cleanPw(input.value);
    if (!pw || S !== session) return;
    closeInvite();
    S.pw = pw;
    S.lockWait = false;
    saveRoom();
    askState();
    render();
  });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') cancel(); });
  document.body.append(pop);
  if (bad) fieldError(input, 'パスワードがちがいます');
  input.focus();
}
// ホスト: パスワードを決めて鍵をかける
function askLock() {
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', '部屋に鍵をかける');
  pop.innerHTML = `<form class="invite-box name-ask">
    <label class="invite-title" for="ask-lock">🔒 部屋に鍵をかける</label>
    <p class="invite-note">新しく入る人は、このパスワードを入れないと入れません。いま部屋にいる人と、一度入ったことのある人はそのまま入れます。<br>
    招待リンクと QR コードにはパスワードを入れないので、友だちには別に伝えてください。ほかで使っているパスワードは使わないでください。</p>
    <input id="ask-lock" maxlength="${PW_MAX}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="例: 1234">
    <div class="invite-actions"></div>
  </form>`;
  const form = pop.querySelector('form');
  const input = pop.querySelector('#ask-lock');
  const ok = makeButton('鍵をかける', null);
  ok.type = 'submit';
  form.querySelector('.invite-actions').append(ok, makeButton('やめる', invite, 'secondary'));
  const check = () => { ok.disabled = !cleanPw(input.value); };
  input.addEventListener('input', check);
  check();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const pw = cleanPw(input.value);
    if (!pw || !S?.isHost) return;
    S.lockPw = pw;
    saveRoom();
    sendState();
    renderRoomBar();
    toast('🔒 鍵をかけました');
    invite();
  });
  pop.addEventListener('click', (e) => { if (e.target === pop) invite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') invite(); });
  document.body.append(pop);
  input.focus();
}
function unlockRoom() {
  if (!S?.isHost) return;
  S.lockPw = null;
  saveRoom();
  sendState();
  renderRoomBar();
  toast('🔓 鍵を外しました');
  invite();
}

// 招待の小窓を開いたまま、入ってきた人が見える（2026-12-06。UI・UX の24回目の4）: 招待の小窓と QR の全画面に「いま◯人」と部屋の人の札を出し、だれかが入ると札がぽんと増える。
// Claude の判断: 札はマーク（無い人は名前の1文字目の丸。抽選の印と同じ voterMark）と名前。並びは部屋の人の順（ホストが先頭）。出た人の札は消す。
// 数えるのは部屋の人全部（観戦の人も。招待の文の「いま◯人」と同じ）。描き直し（render）のたびに作り直さず、増えた人の札だけ足す（足した札だけが跳ねる）。
// ウェブ版の「そばにいる友だちは、スマホのカメラでこの QR コードを読み取ると入れます。」の一言は、札の場所を空けるためにやめた（見本のとおり。アプリ版の一言は残す）。
const inName = (id) => (S.hidden?.includes(id) ? HIDDEN_NAME : (S.names?.[id] ? mask(S.names[id]) : 'ゲスト'));
function fillInviteFaces(row) {
  if (!S || !row) return;
  let cnt = row.querySelector('.in-cnt');
  if (!cnt) {
    cnt = document.createElement('span');
    cnt.className = 'in-cnt';
    cnt.innerHTML = 'いま <b></b>人';
    row.append(cnt);
  }
  const num = cnt.querySelector('b');
  const n = String(S.members.length);
  if (num.textContent !== n) {
    if (num.textContent && !lessMotion()) { num.classList.remove('roll'); void num.offsetWidth; num.classList.add('roll'); }
    num.textContent = n;
  }
  const grown = row.dataset.ready === '1' && !lessMotion(); // 開いたときにいた人は跳ねない
  const have = new Map([...row.querySelectorAll('.in-who')].map((x) => [x.dataset.id, x]));
  let prev = cnt;
  for (const id of S.members) {
    let w = have.get(id);
    have.delete(id);
    if (!w) {
      w = document.createElement('span');
      w.className = 'in-who' + (id === S.myId ? ' me' : '') + (grown ? ' new' : '');
      w.dataset.id = id;
      w.addEventListener('animationend', () => w.classList.remove('new'), { once: true });
    }
    const label = inName(id);
    if (w.dataset.label !== label + (S.marks?.[id] ?? '')) {
      w.dataset.label = label + (S.marks?.[id] ?? '');
      w.replaceChildren(voterMark(id), document.createTextNode(label));
    }
    if (prev.nextSibling !== w) prev.after(w); // 置き直すと跳ねる動きがもう一度始まるので、場所が違うときだけ
    prev = w;
  }
  for (const w of have.values()) w.remove();
  row.dataset.ready = '1';
}
function syncInviteFaces() { for (const row of document.querySelectorAll('.invite-in')) fillInviteFaces(row); }

function invite() {
  closeInvite();
  const href = inviteUrl();
  const pop = document.createElement('div');
  pop.className = 'invite-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', '友だちを招待する');
  pop.innerHTML = `<div class="invite-box">
    <div class="invite-title">友だちを招待する</div>${S.roomName ? `<div class="invite-room">🏷 ${esc(S.roomName)}</div>` : ''}
    <div class="invite-qr" aria-live="polite"><span class="invite-wait">QR コードを作っています…</span></div>
    ${IS_APP ? '<p class="invite-note">友だちはアプリで部屋コードを入れると入れます（ブラウザ版の人とは同じ部屋で遊べません）。</p>' : ''}
    <div class="invite-code">部屋コード <strong>${esc(S.code)}</strong></div>
    ${S.lockPw ? `<div class="invite-code invite-lock">🔒 パスワード <strong>${esc(S.lockPw)}</strong><br><small>リンクと QR コードには入っていません。友だちに伝えてください。</small></div>` : ''}
    <div class="invite-in" aria-live="polite"></div>
  </div>`;
  fillInviteFaces(pop.querySelector('.invite-in'));
  const box = pop.querySelector('.invite-box');
  if (S.isHost) { // 部屋に鍵をかける（2026-11-13）
    const lock = document.createElement('div');
    lock.className = 'invite-actions';
    lock.append(S.lockPw ? makeButton('🔓 鍵を外す', unlockRoom, 'ghost small') : makeButton('🔒 鍵をかける', askLock, 'ghost small'));
    box.append(lock);
  }
  box.append(closeBar(closeInvite, makeButton('リンクを送る', shareInvite)));
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); }); // 外側を押したら閉じる
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  pop.querySelector('.pop-foot button')?.focus();
  const code = S.code;
  loadQr().then((qrcode) => {
    const slot = pop.querySelector('.invite-qr');
    if (!slot || S?.code !== code) return;
    slot.innerHTML = qrSvg(qrcode, href);
    // 招待の QR コードを押すと画面いっぱいに（2026-12-03 本人の選択。room.md「UI・UX の21回目」）: 白地に大きく出し、どこかを押すか Esc で戻る。
    // Claude の判断: 部屋コードも大きく添える（読み取れない端末の人へ口で伝えられるように）。招待の小窓はそのまま後ろに残す
    slot.classList.add('can-zoom');
    slot.setAttribute('role', 'button');
    slot.tabIndex = 0;
    slot.setAttribute('aria-label', 'QR コードを画面いっぱいに出す');
    const zoom = () => {
      const full = document.createElement('div');
      full.className = 'qr-full';
      full.setAttribute('role', 'dialog');
      full.setAttribute('aria-modal', 'true');
      full.setAttribute('aria-label', '部屋に入るための QR コード');
      full.tabIndex = -1;
      full.innerHTML = `${qrSvg(qrcode, href)}<b class="qr-full-code">${esc(code)}</b><div class="invite-in qr-in" aria-live="polite"></div><span class="qr-full-note">押すと戻ります</span>`;
      fillInviteFaces(full.querySelector('.invite-in'));
      const close = () => { full.remove(); slot.focus(); };
      full.addEventListener('click', close);
      // キーボードでも「押すと戻る」: 開いたのと同じ Enter・Space でも戻る（押しっぱなしの繰り返しでは戻さない。2026-12-04 の Codex の点検）
      full.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' || ((e.key === 'Enter' || e.key === ' ') && !e.repeat)) { e.preventDefault(); e.stopPropagation(); close(); }
      });
      document.body.append(full);
      full.focus();
    };
    slot.addEventListener('click', zoom);
    slot.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zoom(); } });
  }).catch(() => {
    const slot = pop.querySelector('.invite-qr');
    if (slot) slot.innerHTML = '<span class="invite-wait">QR コードを作れませんでした（電波を確かめてください）。リンクを送ってください。</span>';
    pop.querySelector('.invite-note')?.remove();
  });
}

/* ---------- 通信 ---------- */

/* ---------- つながらないとき、どこで止まっているかを見せる（2026-12-03 本人の選択。room.md「UI・UX の21回目」） ---------- */
// つながるまでの画面に「通信サーバー → 部屋の返事」の2つの段を点で出す（段の名前は下の文「通信サーバーにつないでいます…」にそろえた）（済んだ段は緑の ✓、いまの段は脈打つ）。待ち始めて CONN_RETRY_MS を過ぎたら
// （つながらなかったときはすぐ）「↻ もう一度つなぐ」を出す。押すと、中継サーバーにつながっていなければつなぎ方を作り直し、つながっていれば部屋へあいさつを送り直して、つなぎ方も作り直す（renewNet）。
// Claude の判断: 満員・鍵・対局のデータの読み直しの間は段も押すものも出さない。待ち始めの時刻（S.connWaitAt）は保存しない
const CONN_RETRY_MS = 10000;
let connRetryTimer = null;
function connStage(game) {
  if (S.mode !== 'online' || S.full || S.lockWait) return null;
  if (S.conn === 'error') return 'error';
  if (game) return null;
  return S.conn === 'ready' ? 1 : 0;
}
function connSteps(game) {
  const stage = connStage(game);
  if (stage === null) return '';
  const at = stage === 'error' ? 0 : stage;
  const step = (i, label) => `<span class="cs-step${i < at ? ' done' : i === at ? (stage === 'error' ? ' bad' : ' now') : ''}"><i>${i < at ? '✓' : stage === 'error' && i === at ? '✕' : ''}</i>${label}</span>`;
  return `<div class="conn-steps" aria-hidden="true">${step(0, '通信サーバー')}<span class="cs-bar${at > 0 ? ' done' : ''}"></span>${step(1, '部屋の返事')}</div>`;
}
function connRetry(game) {
  const stage = connStage(game);
  clearTimeout(connRetryTimer);
  if (stage === null) { S.connWaitAt = null; return; }
  S.connWaitAt ??= Date.now();
  const left = CONN_RETRY_MS - (Date.now() - S.connWaitAt);
  if (stage !== 'error' && left > 0) { connRetryTimer = setTimeout(() => { if (S?.connWaitAt) render(); }, left + 50); return; } // 描き直しは render が段を見直す
  if (stage === 0) el('status').insertAdjacentHTML('beforeend', '<p class="conn-late">10秒たってもつながりません。ネットにつながっているか確かめてください。</p>');
  ctl().append(makeButton('↻ もう一度つなぐ', retryConn));
}
function retryConn() {
  if (!S || S.mode !== 'online') return;
  S.connWaitAt = Date.now();
  if (S.conn === 'ready') { askState(); renewNet(); render(); return; } // 中継サーバーにはつながっている: 部屋へあいさつを送り直し、つなぎ方も作り直す（下の renewNet）
  const old = S.net;
  S.conn = 'connecting';
  openNet();
  try { old?.close(); } catch { /* 古いつなぎ方はもう切れている */ }
  render();
}
// 通信の部品が届かず、つなぎ方（S.net）が無いままの画面では、画面に戻ったとき・電波が戻ったときに、「↻ もう一度つなぐ」と同じことを1回する（2027-01-02。前は、設定の画面で電波を直して戻っても、押すまで止まったままだった）。
// つなぎ方があるときは、切れていても mqtt.js と下の「裏に回ったあと戻ったら」がつなぎ直すので、何もしない。取り直しの途中なら印だけ付け、だめだったときにもう1回だけ続ける（openNet）
function wakeConn() {
  if (S?.mode !== 'online' || S.net || S.full || S.lockWait || isHidden()) return;
  if (S.conn === 'error') retryConn(); else S.wake = true;
}
window.addEventListener('online', wakeConn);
window.addEventListener('pageshow', (e) => { if (e.persisted) wakeConn(); });
// 通信の部品（index.html が外の置き場所から読む mqtt）だけが届いていないときは、部品を取り直してからつなぐ（2027-01-02）。前は、届くようになってから押しても、部品が無いままなので直らなかった。
// 画面ごとは読み込み直さない（まだ届かないときも、部屋の画面と打った物が残るように）。住所と版は index.html の script の印から写す（ここには書かない。アプリ版では端末の中の住所になっている）
// 返事の無いまま CONN_RETRY_MS たったら、届かなかったと見て「↻ もう一度つなぐ」を出す。そのあとで届いても、そのままつなぐ
let partEl = null; // いちばん新しく頼んだ分。待っている間に押し直したら、前の分の失敗は見ない
let partN = 0; // 前の分が返事の無いまま（wait）のうちに押し直したときだけ、住所の後ろに付ける数。同じ住所のままだと、ブラウザが止まっている前の分に1つにまとめて、新しく取りに行かない
function fetchPart(done) {
  const s = document.createElement('script');
  for (const { name, value } of document.querySelector('script[src*="mqtt"]').attributes) s.setAttribute(name, name === 'src' && partEl?.wait ? `${value}?r=${++partN}` : value);
  partEl = s;
  s.wait = true;
  const end = () => { clearTimeout(late); const ok = typeof mqtt !== 'undefined'; if (ok || s === partEl) done(ok); }; // 届いても中身が違うこと（無線のログインの画面 など）がある
  const late = setTimeout(end, CONN_RETRY_MS);
  s.onload = s.onerror = () => { s.wait = false; end(); };
  document.head.append(s);
}
function openNet() {
  const session = S;
  if (typeof mqtt === 'undefined') {
    fetchPart((ok) => {
      if (S !== session || S.net) return; // 待つ間に部屋を出た・もうつないだ
      if (ok || S.wake) { S.wake = false; openNet(); } else { S.conn = 'error'; render(); }
    });
    return;
  }
  try {
    S.net = connectRoom(
      S.code, S.myId,
      (msg) => { if (S === session) onMessage(msg); },
      (status, more) => { if (S === session) onConn(status, more, more); },
      (msg) => { if (S === session) onSelf(msg); },
    );
  } catch {
    S.conn = 'error';
    render();
  }
}

/* ---------- 返事が無いとき、つなぎ方を作り直す（2026-12-28 本人の依頼「友だちが部屋に入れない件」の直し） ---------- */
// 中継サーバーは入口が2つ（アイルランドとアメリカ）あり、ときどき入口の間で片方の向きだけ知らせが配られない（2026-12-24 に測って 0/30通）。自分の知らせは自分に戻るので、
// つながっているように見えたまま、友だちの画面だけ「だれもいません」・準備OK が部屋を作った人に届かない、が続いた。つなぎ直すと別の入口に当たることがあるので、間をあけて何度か試す。
// Claude の判断:
//  - ゲスト: まだ入れていないのに NOBODY_MS 返事が無い・ホストの合図が LOOK_QUIET_MS 途切れた・ホストの ping の q（合図の届いていない人）に自分がいる、のどれかで作り直す。
//  - ホスト: 全員の合図が RENEW_TICKS 回来ない・こちらの知らせが届いていない人（deaf）が DEAF_MS 続く、のどちらか。同じ端末は同じ入口に当たり続けやすいので、ゲストが先、ホストはそのあと。
//    届いていない人は、ping の q にホストがいる人と、部屋に入れたのに ping でなくあいさつ（hello）を送り続ける人で見る。
//  - 裏にいると知らせてきた人の合図は LOST_MS まで待つ。自分の合図も戻っていない間（mqtt.js がつなぎ直す）・自分が裏にいる間（戻ったときに作り直す）は何もしない。
//  - 続けるときは RENEW_GAPS の間をあける（中継サーバーに負担をかけないため）。新しいつなぎ方が 'ready' になるまで古い方を使い続け、その間の知らせを落とさない。
const RENEW_GAPS = [10000, 20000, 30000, 60000];
const RENEW_WAIT_MS = 10000; // 新しいつなぎ方がこれだけたってもつながらなければ捨てる
const RENEW_TICKS = 4;
const UNHEARD_TICKS = 2;
const DEAF_MS = 20000;
const renewGap = (n) => RENEW_GAPS[Math.min(n, RENEW_GAPS.length - 1)];
const selfFresh = () => Date.now() - (S.selfAt ?? 0) < SELF_FRESH_MS;
// 「応答なし」の札と、部屋の帯の「応答がありません」を出す人。合図が途切れていても、自分の通信が戻ってから相手の合図が届くはずの間（LOOK_QUIET_MS）は出さない
// （読み込み直した・裏から戻った直後の数秒、つながっている相手に付いていた。2026-12-29）
const noReply = (id) => !alive(id) && selfFresh() && Date.now() - (S.freshAt ?? 0) > LOOK_QUIET_MS;
// 読み込み直してから一度も届いていなければ、つながった時刻から数える
const hostSilent = () => selfFresh() && !S.hostLeft && S.members.length > 0 && Date.now() - (S.seen[S.members[0]] ?? S.readyAt ?? Date.now()) > (lookOff[S.members[0]] ? LOST_MS : LOOK_QUIET_MS);
// いま合図が届いていない人（ping の q）。ゲストが見るのはホストだけ
const unheardIds = () => (S.isHost ? S.members.filter((id) => id !== S.myId && (S.quiet?.[id] ?? 0) >= UNHEARD_TICKS) : hostSilent() ? [S.members[0]] : []);
function noteDeaf(msg) { // 相手に自分の合図が届いているか（onMessage）
  const missing = Array.isArray(msg.q) && msg.q.includes(S.myId);
  if (!S.isHost) { if (msg.type === 'ping' && msg.from === S.members[0]) S.unheard = missing; return; }
  if (!S.members.includes(msg.from)) return;
  S.deaf ??= {};
  if (msg.type === 'hello' || (msg.type === 'ping' && missing)) S.deaf[msg.from] ??= Date.now();
  else if (msg.type === 'ping') delete S.deaf[msg.from];
}
function cutOff() {
  if (S.full || S.lockWait) return false;
  if (notInYet()) return lateReply();
  if (!selfFresh()) return false;
  if (!S.isHost) return !S.hostLeft && (S.unheard === true || hostSilent());
  const others = S.members.filter((id) => id !== S.myId);
  const quiet = (id) => S.quiet?.[id] ?? 0;
  return others.length > 0 && (others.every((id) => quiet(id) >= (lookOff[id] ? QUIET_TICKS : RENEW_TICKS))
    || others.some((id) => quiet(id) < UNHEARD_TICKS && S.deaf?.[id] && Date.now() - S.deaf[id] > DEAF_MS));
}
function renewCheck() { // 生存確認のたびに見る
  if (isHidden() || S.renewing) return;
  if (!cutOff()) { S.renewN = 0; return; }
  if (Date.now() < (S.renewAt ?? 0)) return;
  S.renewAt = Date.now() + renewGap(S.renewN ?? 0);
  S.renewN = (S.renewN ?? 0) + 1;
  renewNet();
}
function renewNet() {
  const session = S, old = S?.net;
  if (!old || S.renewing) return;
  let next = null, on = false;
  const drop = () => { session.renewing = false; try { next?.close(); } catch { /* 無視 */ } };
  const timer = setTimeout(drop, RENEW_WAIT_MS);
  S.renewing = true;
  try {
    next = connectRoom(
      S.code, S.myId,
      (msg) => { if (on && S === session) onMessage(msg); },
      (status, more) => {
        if (on) { if (S === session) onConn(status, more, more); return; }
        if (status !== 'ready') return;
        clearTimeout(timer);
        if (S !== session || S.net !== old) { drop(); return; } // 待つ間に部屋を出た・ほかの道でつなぎ直した
        on = true;
        S.renewing = false;
        S.unheard = false;
        S.net = next;
        old.close();
        onConn('ready', true);
      },
      (msg) => { if (on && S === session) onSelf(msg); },
    );
  } catch { clearTimeout(timer); S.renewing = false; }
}

// 裏に回ったあと戻ったら、すぐつなぎ直す（2026-10-30 本人の依頼「少し裏に回るとすぐ切れる」）。
// iPhone などは裏に回ると通信を黙って止めるが、mqtt.js は keepalive が切れるまで（最長45秒ほど）気づかないので、
// 3秒より長く裏にいたら、古いつなぎ方を捨てて作り直す。つながると onConn('ready') が hello と state を送り直し、抜けていた手も取り戻す。
const HIDDEN_RECONNECT_MS = 3000;
let hiddenAt = null;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    noteSeen();
    if (S?.mode === 'online' && !notInYet()) saveRoom(); // 裏で画面が捨てられると pagehide が来ないことがあるので、時計と締め切りをここでも覚える
    return;
  }
  const long = hiddenAt !== null && Date.now() - hiddenAt > HIDDEN_RECONNECT_MS;
  hiddenAt = null;
  if (S?.mode === 'online' && takenByOther(readJson(LAST_AT_KEY))) { yieldRoom(); return; } // 裏で止まっている間に、別のタブが「さっきの部屋へ」でこの部屋に戻った（つなぎ直して古い中身を送る前に出る）
  if (!S?.net) { wakeConn(); return; }
  if (!long || S.mode !== 'online') return;
  const old = S.net;
  if (S.isHost) S.backAt = Date.now(); // 離れている間に送られた答えが届くまで、締め切らない（scheduleReferee）
  if (!S.isHost) S.clkAsk ||= true; // いない間に始まった問題の残り時間をそろえる
  fallBehind();
  openNet(); // 赤い帯は出さない（新しいつなぎ方が 'ready' を知らせたら hello を送り直す）
  old.close();
  if (S.behindAt) render();
});

/* ---------- よそ見中の印（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: ほかのアプリやタブへ行っている人の、順番の帯の札を薄くして 💤 を付ける ---------- */
// Claude の判断: 裏に回ったとき・戻ったときに type: 'look' を送り、生存確認の ping とあいさつ（hello）にも hid（裏にいるか）を載せる（届かなかった 'look' を次の ping で直す）。
// iPhone などは裏に回ると通信を止めるので、'look' が出ていく前に止まることがある。そのため合図が LOOK_QUIET_MS より長く途切れた人も、よそ見中と見る
// （LOST_MS（40秒）を過ぎたら今までどおり抜けた人の扱いで、印は付けない）。送りっぱなしで、手の一覧に入れない。CPU と自分には付けない
// 対局に関わるのは、CPU が席を代わるゲーム（lookCpu。上の lookGone）だけ
const LOOK_QUIET_MS = HEARTBEAT_MS * 2 + 2000;
const lookOff = {}; // 人の id → 裏にいると知らせてきたか（保存しない。古い版の端末は hid を送らないので、いつも false）
const lookAt = {}; // 人の id → 裏にいると初めて知らせてきた時刻
// よそ見が LOOK_CPU_MS 続いたころに描き直して、CPU の予約を始める
const lookTick = () => { if (S?.isHost && S.mode === 'online' && S.order && GAMES[S.gameId]?.lookCpu) render(); };
const isHidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';
const offscreen = (id) => !!id && id !== S?.myId && !isCpu(id) && (S?.members ?? []).includes(id) && alive(id) && (lookOff[id] === true || Date.now() - (S.seen[id] ?? 0) > LOOK_QUIET_MS);
const offKey = () => (S?.members ?? []).filter(offscreen).join();
document.addEventListener('visibilitychange', () => {
  if (S?.mode === 'online' && S.conn === 'ready') send({ type: 'look', hid: isHidden(), w: lookSent || undefined, nw: nwSent || undefined });
  if (isHidden()) { setTimeout(lookTick, LOOK_CPU_MS + 50); return; }
  // ホストごと止まっていた間は、戻ってきた人の知らせも届いていない。数え直す
  if (S && Date.now() - (S.selfAt ?? 0) > SELF_FRESH_MS) for (const id of Object.keys(lookAt)) lookAt[id] = Date.now();
  lookTick(); // 自分の席をすぐ返してもらう
});

function send(msg, qos) { S?.net?.send(msg, qos); }
function sendState() {
  const { gameId, round, first, seed, order, cpus, moves, members, names, rules, prev, pick, undo, streak, beg } = S;
  send({ type: 'state', v: MY_VER, gameId, round, first, seed, order, cpus, moves, members, names, rules, prev, pick, u: undo ?? 0, streak: streak ?? null, beg: beg ?? [], tally: S.tally ?? null, stay: !!S.stay, line: S.line ?? [], marks: S.marks ?? {}, timer: S.timer ?? null, history: S.history ?? [], ready: S.ready ?? null, votes: S.votes ?? {}, roomName: S.roomName ?? '', cpuAuto: !!S.cpuAuto, ptsMode: !!S.ptsMode, freePick: !!S.freePick, again: S.again ?? null, away: S.away ?? [], bench: S.bench ?? [], draw: S.draw ?? null, colors: S.colors ?? null, colorKeep: S.colorKeep ?? null, locked: !!S.lockPw, teams: S.teams ?? null, swaps: S.swaps ?? null, review: S.review?.key === reviewKey() ? S.review : null, open: openList(), und: S.und ? true : undefined });
  stateAt = Date.now();
  clearTimeout(stateTimer);
  stateTimer = 0;
}
function sendMoves() { send({ type: 'move', gameId: S.gameId, round: S.round, moves: S.moves, u: S.undo ?? 0 }); movesAt = Date.now(); clearTimeout(soonTimer); soonTimer = 0; }
// 手の足し直し（rebase）と、遅れている人への返事は、MOVES_GAP_MS に1回へまとめる。みんなが続けて押すゲームでは、行き違った一覧への返事がまた返事を呼び、1秒10通を大きく超えていた。
// 一覧は毎回全部入っているので、まとめても中身は減らない。自分の手（pushMove）は待たせない
const MOVES_GAP_MS = 200;
let movesAt = 0, soonTimer = 0;
function sendMovesSoon() {
  const left = movesAt + MOVES_GAP_MS - Date.now(), session = S;
  if (left <= 0) sendMoves();
  else soonTimer ||= setTimeout(() => { soonTimer = 0; if (S === session) sendMoves(); }, left);
}
// あいさつ（hello）と準備OK への返事の state も、同じ形で1回へまとめる（2026-12-31）。つなぎ直したときは部屋の全員がいっせいに送ってくるので、10人の部屋では返事だけで1秒10通を超えた。
// state は全員へ届くので、1通でみんなの返事になる
let stateAt = 0, stateTimer = 0;
function sendStateSoon() {
  const left = stateAt + MOVES_GAP_MS - Date.now(), session = S;
  if (left <= 0) sendState();
  else stateTimer ||= setTimeout(() => { stateTimer = 0; if (S === session) sendState(); }, left);
}

// 届かなかった知らせの送り直し（2026-12-24）: 中継サーバーは1秒10通を超えた分を、送った側に知らせずに捨てる（net.js）。次の手が来れば一覧ごと届くが、
// 捨てられたのが最後の手で、打つ番が届かなかった側だと、両方が待ったまま止まった（見えない鬼ごっこの2台で、ホストの34手目だけ届かなかった。tools/probes/lost-last-move.mjs）。
// そこで5秒ごとの合図（ping）に、いまどこまで進んだか（at = ゲーム・対局の番号・始まっているか・待ったの回数・手の数）を載せ、受けた側が進んでいれば送り直す。
//   ホスト: 対局が違う・始まりが届いていない人には state、手が足りない人には手の一覧。 ゲスト: ホストに自分の手が足りないときだけ手の一覧（ゲストどうしでは送らない）。
// 自分の側が進んでから SPOT_MS たつまでは送らない（行き違っただけの知らせに答えると、ふつうの対局で送る数が増えて、かえって上限を超えるため）。
// 続けて手が進んでいる間は送り直さないことになるが、そのときは次の手の一覧で届く。at の無い古い版の合図には何もしない。
const SPOT_MS = 1500;
const HEAL_GAP_MS = 2000; // 遅れている人が何人いても、送り直しはこの間に1回（全員に届くため）
let spotKey = '', spotAt = 0, healedAt = 0;
const spotOf = () => [S.gameId, S.round, S.order ? 1 : 0, S.undo ?? 0, S.moves.length];
function noteSpot() { // いまの所まで進んだ時刻を覚える
  const k = S.code + JSON.stringify(spotOf());
  if (k !== spotKey) { spotKey = k; spotAt = Date.now(); }
}
function healPeer(msg) {
  const at = msg.at;
  if (!Array.isArray(at) || at.length !== 5 || !at.slice(1).every(Number.isInteger) || !S.members.includes(msg.from)) return;
  if (!S.isHost && msg.from !== S.members[0]) return;
  noteSpot();
  const now = Date.now();
  if (now - spotAt < SPOT_MS || now - healedAt < HEAL_GAP_MS) return;
  const me = spotOf();
  const same = at[0] === me[0] && at[1] === me[1] && at[2] === me[2];
  if (!same) { if (!S.isHost) return; sendState(); }
  else if (at[3] === me[3] ? at[4] < me[4] : S.isHost && at[3] < me[3]) sendMoves();
  else return;
  healedAt = now;
}
// S.clkAsk = ホストの時計がほしい（hello の ck。ホストが state より先に clocks を送る）: 開いたばかりの画面と、裏から戻った画面は true、待合室から盤へ戻る画面は 'back'（backFromLobby）。
// 画面を開いたまま通信だけ切れた人には渡さない（見えていなかった秒数まで、押した速さに足されるため）
// 自分が押してある物（rd = 準備OK をした待合室の番号・ag = もう一回の OK をした [対局の番号, ルールの版]・ad = いま全画面の広告を見ている対局の番号）。部屋を作った人が裏にいた間に押した分は届いていないので、あいさつに載せて数えてもらう（takePressed）
const pressed = () => (S.isHost ? {} : { rd: !S.order && readyIds().includes(S.myId) ? S.round : undefined, ag: S.order && againIds().includes(S.myId) ? [S.round, againVer()] : undefined, ad: S.order && adNow === resultKey() ? S.round : undefined });
function takePressed(msg) {
  if (S.order && msg.ad === S.round) adOn(msg.from); else adOver(msg.from);
  if (!S.order && msg.rd === S.round && !readyIds().includes(msg.from)) setReady(msg.from, true);
  if (S.order && Array.isArray(msg.ag) && msg.ag[0] === S.round && msg.ag[1] === againVer() && againNeed().includes(msg.from) && !againIds().includes(msg.from)) S.again = againWith([...againIds(), msg.from]); // そろったかは、このあとの描き直しで見る（checkAgain）
}
function askState() { send({ type: 'hello', v: MY_VER, ck: S.clkAsk ? true : undefined, isHost: false, name: myName(), beg: beginner, mark: myMark(), dev: myDev(), pw: S.pw || undefined, hid: isHidden(), w: lookSent || undefined, nw: nwSent || undefined, ...pressed() }); }

// renewed: 返事が無いので作り直したつなぎ方（renewNet）。画面の待ち時間は数え直さない。ホストは hello を送らない（部屋の全員が問い合わせ直し、答えの state が重なって1秒10通を超えるため。state だけで足りる）
// more: もう1つの中継サーバーがあとからつながった・戻った（net.js）。送るのは renewed と同じ。画面は変わらないので描き直さない
function onConn(status, renewed = false, more = false) {
  const back = status === 'ready' && S.everReady && S.conn !== 'ready';
  S.conn = status;
  if (more) S.moreAt = Date.now(); // backLeft
  if (status === 'ready') {
    if (back) toast('通信がもどりました');
    S.everReady = true;
    if (!renewed) S.readyAt = Date.now(); // まちがえた部屋コード（nobodyHere）は、つながってからの時間で見る
    S.pingAt = null;
    if (!renewed || !S.isHost) send({ type: 'hello', v: MY_VER, ck: S.clkAsk ? true : undefined, isHost: S.isHost, name: myName(), beg: beginner, mark: myMark(), dev: myDev(), pw: S.isHost ? undefined : S.pw || undefined, hid: isHidden(), w: lookSent || undefined, nw: nwSent || undefined, ...pressed() });
    if (S.isHost) { setBeg(S.myId, beginner); setMark(S.myId, myMark()); sendState(); }
    // ゲストは手の一覧も送り直す。裏から戻ってつなぎ方を作り直すと、まだ届いていなかった手は古いつなぎ方と一緒に捨てられるため
    // （ホストが食い違いを見て手を足し直す。ホストのほうが正しければ state が返ってきて合わせる）
    else if (S.order && S.moves.length) sendMoves();
    else if (!S.order && readyIds().includes(S.myId)) send({ type: 'ready', on: true, round: S.round }); // 待合室の準備OK も、届いていなかったかもしれないので送り直す（2026-12-28）
    if (notInYet()) send({ type: 'probe' });
  }
  if (!more) render();
}

function onMessage(msg) {
  if (msg.to && msg.to !== S.myId) return;
  if (msg.type === 'probe') { if (S.members.includes(S.myId)) send({ type: 'here', to: msg.from, ...roomPeek(msg.me) }); return; } // さっきの部屋へ戻る（2026-11-13）: 部屋にだれかいるかの問い合わせ。2026-12-02 から部屋の様子も載せる（入る前に部屋の様子）
  if (msg.type === 'here') { if (notInYet() && !S.hereAt) { S.hereAt = Date.now(); render(); } return; } // 部屋にだれかいる（nobodyHere）
  if (msg.type === 'knock') { onKnock(msg); return; } // 入ろうとしている人の空の札（2026-12-02）
  const wasAlive = alive(msg.from);
  const wasOff = offKey();
  S.seen[msg.from] = Date.now();
  if (S.quiet) S.quiet[msg.from] = 0; // 合図が途切れた人の番を CPU が打つ（gone）: 何か届いたら数え直す
  noteDeaf(msg);
  if (S.behindAt && msg.from === S.members[0] && (msg.type === 'state' || msg.type === 'move')) S.behindAt = 0; // ホストの手の一覧が届いた（fallBehind）。このあと必ず描き直す
  const wasLook = `${lookWhat[msg.from] ?? ''}|${newTo[msg.from] ?? ''}`;
  if (msg.type === 'look' || msg.type === 'ping' || msg.type === 'hello') {
    if (msg.hid === true && !lookOff[msg.from]) { lookAt[msg.from] = Date.now(); setTimeout(lookTick, LOOK_CPU_MS + 50); }
    lookOff[msg.from] = msg.hid === true; // よそ見中の印（2026-11-17）
    lookWhat[msg.from] = LOOK_ICONS[msg.w] ? msg.w : ''; // 待合室でいま見ている物（2026-12-01）
    newTo[msg.from] = typeof msg.nw === 'string' && GAMES[msg.nw] ? msg.nw : ''; // このゲームがはじめて（2026-12-03）
  }
  if (msg.type === 'ping') healPeer(msg);
  if (msg.type === 'ping') rttOf[msg.from] = Number.isInteger(msg.r) && msg.r >= 0 && msg.r < 600000 ? msg.r : undefined; // 名前の札に通信の具合の棒（2026-12-02）
  const lookMoved = wasLook !== `${lookWhat[msg.from] ?? ''}|${newTo[msg.from] ?? ''}`;
  if (msg.type === 'look') { if (wasOff !== offKey() || lookMoved) render(); return; }
  if (msg.type === 'stream') { // 見た目だけの中身。手の一覧には入れず、描き直しもしない（相手の迷い（peek）だけは描き直す）
    if (msg.d?.peek !== undefined && !GAMES[S.gameId]?.multi) onPeek(msg);
    else if (msg.gameId === S.gameId && msg.round === S.round) GAMES[S.gameId]?.onStream?.(msg.d, S.order?.indexOf(msg.from) ?? -1);
    if (!wasAlive) render();
    return;
  }
  if (msg.type === 'cpusay') return; // CPU のひとこと（やめた）
  if (msg.type === 'react') { // リアクション。描き直さない。対局の画面でだけ出す（待合室へ戻った直後に遅れて届いた分は出さない）
    if (S.order) showReaction(msg.from, msg.w);
    if (!wasAlive) render();
    return;
  }
  if (msg.type === 'want') { // ゲストの「この設定にしたい」（2026-11-18。rulesPanel の上の節）。ホストの画面だけ描き直す
    if (noteWant(msg.from, msg.g, msg.k, msg.on === true) && S.isHost) render();
    else if (!wasAlive) render();
    return;
  }
  if (msg.type === 'live') {
    if (msg.gameId === S.gameId && msg.round === S.round) S.liveHandle?.receive(msg.d, S.order?.indexOf(msg.from) ?? -1);
    if (!wasAlive) render();
    return;
  }
  switch (msg.type) {
    case 'hello':
      if (S.isHost && !msg.isHost) { (S.answered ??= {})[msg.from] = Date.now(); acceptMember(msg); } // answered は backLeft
      else if (!S.isHost && msg.isHost) { // ホストが入り直した
        if (S.hostLeft) { const pop = document.querySelector('.host-left-pop:not(.closing)'); if (pop) { dropPop(pop); toast('部屋を作った人が戻りました'); } }
        S.hostLeft = false;
        askState();
      }
      break;
    case 'state':
      if (!S.isHost) { adoptState(msg); if (catchWait && Array.isArray(msg.members) && msg.members.includes(S.myId)) flushCatchUp(); } // 見ていない間に起きたこと: 戻ってから最初の state で見比べる（UI・UX の19回目の節）。取り込まない state（まだ入れてもらう前）では見比べない（2026-12-04 の Codex の点検）
      break;
    case 'clocks': // 途中から開いた画面に、遊んでいる人の時計（ホストからだけ。すぐあとに state が届く）
      if (!S.isHost && (!S.members.length || msg.from === S.members[0])) {
        lendClocks(msg.t);
        if (S.clkAsk === 'back') showBoard();
      }
      return;
    case 'full':
      S.full = true;
      break;
    case 'locked': // 鍵がかかっていて入れない（ホストからだけ。まだ部屋に入れてもらう前）
      if (!S.isHost && !S.members.includes(S.myId)) onLocked(msg.bad === true);
      return;
    case 'rest': // 自分から観戦に回る・戻る（2026-11-13）
      if (S.isHost && msg.from !== S.myId && S.members.includes(msg.from)) setRest(msg.from, msg.on === true);
      break;
    case 'sit': // 観戦の人が、部屋を出た人の席に入りたい（途中から空いた席に入る）
      if (S.isHost && msg.from !== S.myId) takeSeat(msg.from, msg.p, msg.gameId, msg.round);
      return;
    case 'kick':
      // ホストから（まだ部屋に入れてもらう前なら、届いたもの）だけ受け付ける
      if (!S.isHost && (!S.members.length || msg.from === S.members[0])) { onKicked(msg.ban !== false); return; }
      break;
    case 'hold': // 判子を待つ長さ（2027-01-01）。描き直さない
      onHold(msg);
      if (!wasAlive) render();
      return;
    case 'again': // もう一回の OK（ok: false は待合室を選んだ）
      if (S.isHost && msg.from !== S.myId) onAgain(msg.from, msg.ok === true, msg.round, msg.v, msg.draw === true);
      return;
    case 'ad': // アプリ版で「もう一回」を押して、広告を見始めた
      if (S.isHost && msg.from !== S.myId) onAd(msg.from, msg.round);
      return;
    case 'away': // 対局の途中で待合室へ行った・戻った（その間、席は CPU）
      if (S.isHost && msg.from !== S.myId && msg.round === S.round && S.order?.includes(msg.from)) {
        S.away = msg.on === true ? [...new Set([...(S.away ?? []), msg.from])] : (S.away ?? []).filter((id) => id !== msg.from);
        saveRoom();
        sendState();
      }
      break;
    case 'replaced': // 同じ端末から入り直した別の画面が、この画面の席を引き継いだ
      if (!S.isHost && msg.from === S.members[0]) { leave(false); toast('別の画面でこの部屋に入り直したので、この画面は部屋を出ました'); return; }
      break;
    case 'move':
      onMoves(msg);
      break;
    case 'undo':
      onUndo(msg);
      break;
    case 'pred': // 勝敗予想は 2026-11-16 にやめた。古い版の端末から届いても何もしない
      return;
    case 'lot': // 先手をくじで決めた（ホストからだけ）。席は state で届くので、ここでは一言だけ出す
      onLot(msg);
      return;
    case 'review': // 感想戦（ホストからだけ。2026-11-16）
      onReviewMsg(msg);
      return;
    case 'award': // お開きの表彰（ホストからだけ）。描き直さない
      if (!S.isHost && S.members.length && msg.from === S.members[0]) showAward(msg.end === true);
      return;
    case 'ready': // 準備OK（待合室の間だけ。古い待合室の知らせは捨てる）
      if (S.isHost && msg.from !== S.myId && S.members.includes(msg.from) && msg.round === S.round && !S.order) {
        setReady(msg.from, msg.on === true);
        sendStateSoon();
      }
      break;
    case 'rps': // 待合室でじゃんけんは 2026-11-16 にやめた。古い版の端末から届いても何もしない
      return;
    case 'nudge': // 準備OK の催促（2026-11-22）。描き直さない
      onNudge(msg);
      return;
    case 'vote': // 次のゲームの投票
      if (S.isHost && msg.from !== S.myId && S.members.includes(msg.from) && (msg.g === null || typeof msg.g === 'string')) {
        setVote(msg.from, msg.g);
        sendState();
      }
      break;
    case 'pickGame': // ゲストが待合室でゲームを選んだ（だれでもゲームを変えられる部屋だけ。roomTogglesPanel）
      if (S.isHost && S.freePick && msg.from !== S.myId && S.members.includes(msg.from) && !S.order && msg.round === S.round
        && typeof msg.g === 'string' && Object.hasOwn(GAMES, msg.g) && GAMES[msg.g].ready && msg.g !== gameNow() && isOpen(msg.g)) {
        newRound(msg.g, { lobby: true });
      }
      return;
    case 'drawStart': // 遊びの抽選を始めたい（だれでも）
      if (S.isHost && msg.from !== S.myId && S.members.includes(msg.from) && !S.order && !S.draw) startDraw(msg.from);
      return;
    case 'drawVote': // 遊びの抽選で選んだ
      if (S.isHost && msg.from !== S.myId && Number.isInteger(msg.n) && typeof msg.c === 'string') { onDrawVote(msg.from, msg.n, msg.c); render(); }
      return;
    case 'drawn': // 遊びの抽選で決まった（ホストからだけ）。ゲームは state で届くので、ここでは一言だけ出す
      onDrawn(msg);
      return;
    case 'rematch':
      if (S.isHost) {
        const st = replay(S);
        if (st && GAMES[S.gameId].result(st) && !againNeed().length) newRound(S.gameId); // 対局していた人がいれば、全員の OK（again）で始める
      }
      break;
    case 'bye':
      if (S.isHost && S.members.includes(msg.from)) {
        const before = S.members.slice();
        S.members = S.members.filter((id) => id !== msg.from);
        lobbyChime(before);
        saveRoom();
        sendState();
      } else if (!S.isHost && msg.from === S.members[0]) {
        S.hostLeft = true;
        S.draw = null; // 決める人がいなくなったので、遊びの抽選もやめる
        if (S.mode === 'online' && !S.order) play('leave'); // 待合室の音: 部屋を作った人が出たときも「出た」を鳴らす（2026-12-15 の Codex の点検）
        if (!endOpen()) showHostLeft(); // みんなで「お開き」の小窓が出ている間は重ねない
      }
      break;
    case 'ping':
      if (wasAlive && wasOff === offKey() && !lookMoved) { renderRoomBar(); return; } // 何も変わらないので盤は描き直さない（よそ見中の印が付いた・外れたときは描き直す）
      break;
    default:
      break;
  }
  render();
}

// 部屋を出てから同じ端末で入り直した人は、席は継がないが「この人を隠す」は続ける（2026-12-25）。前の id は途中の対局の席に残るので、隠した人の一覧から外さない（ゲストの画面では、joinBack の S.swaps を見て adoptState が続ける）
function linkPast(dev, neu) {
  if (S.devs?.[neu] === dev || S.hidden?.includes(neu)) return; // もう部屋にいる人のあいさつの送り直しと、前の席を継いだ人（replaceMember が替えてある）
  if (S.hidden?.some((id) => S.devs?.[id] === dev && !S.members.includes(id))) S.hidden = [...S.hidden, neu];
}

function acceptMember(msg) {
  const dev = typeof msg.dev === 'string' && /^[a-z0-9]{12}$/.test(msg.dev) ? msg.dev : '';
  if (S.banned.includes(msg.from) || (dev && S.bannedDevs?.includes(dev))) { send({ type: 'kick', to: msg.from }); return; }
  const name = cleanName(msg.name);
  if (lockedOut(msg, dev)) { refuseLocked(msg, name); return; }
  // 同じ端末から入り直してきた人（名前も同じか、前の人の合図が途切れている）は、前の席を引き継ぐ
  const old = dev && !S.members.includes(msg.from) ? S.members.find((id) => id !== S.myId && S.devs?.[id] === dev && (cleanName(S.names[id]) === name || !alive(id))) : null;
  if (old) {
    replaceMember(old, msg.from, name);
  } else if (S.members.includes(msg.from)) {
    if (name && S.names[msg.from] !== name) S.names[msg.from] = name;
  } else if (S.members.length < MAX_MEMBERS) {
    const before = S.members.slice();
    S.members.push(msg.from);
    S.names[msg.from] = name || 'プレイヤー' + (Object.keys(S.names).length + 1);
    if (!joinBack(msg.from, dev)) joinPast(msg.from, dev);
    if (!S.order) tabNotice(`${mask(S.names[msg.from])}が入りました`); // 待合室で待つ間、ほかのタブを見ていても気づけるように（2026-12-08。setTurnTitle の下）
    lobbyChime(before);
  } else {
    send({ type: 'full', to: msg.from });
    return;
  }
  // 端末の印は部屋に入れてから覚える（鍵の「一度入ったことのある端末」に使うため。2026-11-13 Codex の点検の指摘: 満員で断った端末も、あとで鍵をパスワードなしで抜けられた）
  if (dev) { linkPast(dev, msg.from); S.devs = { ...(S.devs ?? {}), [msg.from]: dev }; }
  setBeg(msg.from, msg.beg === true);
  setMark(msg.from, msg.mark);
  S.vers[msg.from] = cleanVer(msg.v);
  takePressed(msg);
  saveRoom();
  if (msg.ck === true && S.order && GAMES[S.gameId]?.multi) send({ type: 'clocks', to: msg.from, t: clocksOut() }); // state より先に送る（描く前に控えておくため）
  sendStateSoon();
}

// 同じ対局のまま席の人が替わった（途中から空いた席に入る）ら一言。前の id の名前がもう無いのは同じ人の入り直し（replaceMember）なので、何も言わない
function sitNote(msg) {
  if (!Array.isArray(S.order) || !Array.isArray(msg.order) || msg.order.length !== S.order.length) return;
  const took = msg.order.findIndex((id, i) => id !== S.order[i] && typeof id === 'string' && !isCpu(id) && msg.names?.[S.order[i]]);
  if (took >= 0 && msg.order[took] === S.myId) for (const x of [...el('toast').children]) if (x.dataset.t === SIT_ASK) x.remove(); // 返事が来たので、聞いている間の一言は消す（2枚重なって、盤の下のボタンの名前を隠した。2027-01-02）
  if (took >= 0) toast(`${msg.order[took] === S.myId ? 'あなた' : nameOf(msg.order[took])}が ${nameOf(S.order[took])} の代わりに入りました`, msg.order[took]);
}

function adoptState(msg) {
  const game = GAMES[msg.gameId];
  S.vers[msg.from] = cleanVer(msg.v);
  S.noGame = !game?.ready && typeof msg.gameId === 'string'; // この画面の知らない遊び（あとから足した遊び。verBand）
  if (!game?.ready || !Array.isArray(msg.moves) || !Array.isArray(msg.members)) return;
  if (!msg.members.includes(S.myId)) {
    // まだ部屋に入れてもらっていない（hello を送り続ける）。パスワードを聞いている間にホストが鍵を外したら、小窓を閉じて入り直す（2026-11-13 Codex の点検の指摘。入力待ちのまま止まっていた）
    if (S.lockWait && msg.locked === false) {
      S.lockWait = false;
      dropPop(document.querySelector('.invite-pop:not(.closing) .pw-ask')?.closest('.invite-pop'));
      askState();
      render();
    }
    return;
  }
  if (S.round !== msg.round || S.gameId !== msg.gameId) noteSeen(); // 次の対局へ移る前に
  S.full = false;
  S.lockWait = false;
  S.locked = msg.locked === true;
  // ホストの state が届いた＝ホストが戻っている。hello を受け損ねたときもここで「部屋を作った人が出ました」の小窓を閉じる（2026-12-08 の Codex の点検。前は印だけ下ろして小窓が残った）
  if (S.hostLeft) { const pop = document.querySelector('.host-left-pop:not(.closing)'); if (pop) { dropPop(pop); toast('部屋を作った人が戻りました'); } }
  S.hostLeft = false;
  const membersBefore = S.members.slice(), wasLobby = !S.order; // 待合室の音（lobbyChime）
  S.members = msg.members.slice();
  S.names = { ...msg.names };
  const oldRules = nextRulesOf(); // 結果の画面でホストがルールを変えたかを見るため（againRuleNote）
  const oldVer = S.round === msg.round && S.gameId === msg.gameId ? againVer() : Infinity;
  S.rules = msg.rules && typeof msg.rules === 'object' ? msg.rules : {};
  // 隠した人・盤の下に来る人・見る画面の人が入り直して id が替わっても、そのまま続ける（replaceMember の swaps）
  if (msg.swaps && typeof msg.swaps === 'object') {
    const now = (id) => (typeof id === 'string' && Object.hasOwn(msg.swaps, id) && msg.members.includes(msg.swaps[id]) ? msg.swaps[id] : id);
    if (S.hidden) S.hidden = [...new Set(S.hidden.flatMap((id) => [id, now(id)]))]; // 前の id も残す（部屋を出た人の席は、途中の対局では前の id のまま）
    const seat = (id) => (msg.order?.includes?.(id) ? id : now(id)); // 同じく、席に残っている間は前の id で見る
    S.viewId = seat(S.viewId);
    S.watchId = seat(S.watchId);
    S.swaps = msg.swaps; // toggleHidden が見る
  }
  S.beg = Array.isArray(msg.beg) ? msg.beg.filter((id) => typeof id === 'string') : [];
  S.streak = msg.streak && typeof msg.streak === 'object' && msg.streak.wins && typeof msg.streak.wins === 'object' ? msg.streak : null;
  S.history = Array.isArray(msg.history)
    ? msg.history.filter((h) => GAMES[h?.g] && Array.isArray(h.w)).slice(0, HISTORY_MAX).map((h) => ({ g: h.g, w: h.w.filter((x) => typeof x === 'string').map((x) => x.slice(0, 30)), ...(Array.isArray(h.i) ? { i: h.i.filter((x) => typeof x === 'string').slice(0, 10) } : {}), ...(Array.isArray(h.p) ? { p: h.p.filter((x) => typeof x === 'string').slice(0, MAX_MEMBERS) } : {}) }))
    : null;
  S.tally = msg.tally && Number.isInteger(msg.tally.games) && msg.tally.wins && typeof msg.tally.wins === 'object' ? { ...msg.tally, best: cleanBest(msg.tally.best) } : null;
  S.stay = msg.stay === true;
  S.cpuAuto = msg.cpuAuto === true;
  S.ptsMode = msg.ptsMode === true;
  S.freePick = msg.freePick === true; // だれでもゲームを変えられる部屋（2026-11-22。roomTogglesPanel）
  S.hostOpen = Array.isArray(msg.open) ? msg.open.filter((id) => typeof id === 'string' && Object.hasOwn(GAMES, id)) : null; // ホストが開けている遊び（日替わりの遊び。roomOpen）
  S.roomName = mask(cleanRoomName(msg.roomName));
  S.marks = msg.marks && typeof msg.marks === 'object' ? Object.fromEntries(Object.entries(msg.marks).filter(([id, m]) => typeof id === 'string' && MARKS.includes(m) && m)) : {};
  const tm = msg.timer;
  S.timer = tm && typeof tm.key === 'string' && Number.isFinite(tm.start) && (tm.end === null || Number.isFinite(tm.end)) ? { key: tm.key, start: tm.start, end: tm.end } : null;
  S.line = Array.isArray(msg.line) ? msg.line.filter((id) => typeof id === 'string') : [];
  const rd = msg.ready;
  S.ready = rd && Number.isInteger(rd.round) && Array.isArray(rd.ids) ? { round: rd.round, ids: rd.ids.filter((id) => typeof id === 'string') } : null;
  S.votes = msg.votes && typeof msg.votes === 'object' ? Object.fromEntries(Object.entries(msg.votes).filter(([id, g]) => typeof id === 'string' && typeof g === 'string' && GAMES[g]?.ready)) : {};
  const ag = msg.again; // もう一回の OK
  S.again = ag && Number.isInteger(ag.round) && Array.isArray(ag.ids)
    ? { round: ag.round, ids: ag.ids.filter((id) => typeof id === 'string'), v: Number.isInteger(ag.v) ? ag.v : 0, ...(ag.rules && typeof ag.rules === 'object' && !Array.isArray(ag.rules) ? { rules: ag.rules } : {}), ...(Array.isArray(ag.ads) ? { ads: ag.ads.filter((id) => typeof id === 'string') } : {}) }
    : null;
  againRuleNote(oldRules, oldVer);
  S.away = Array.isArray(msg.away) ? msg.away.filter((id) => typeof id === 'string') : [];
  // 盤を見ているのに代打が続いている（「戻った」の知らせが届かなかった など）なら、代打をやめてもらう（2026-11-19 の Codex の点検）。待合室を見ている間に読み込み直した人は、待合室のまま（lobbyView も覚える）
  if (!S.isHost && !S.lobbyView && S.away.includes(S.myId)) send({ type: 'away', on: false, round: msg.round });
  S.bench = Array.isArray(msg.bench) ? msg.bench.filter((id) => typeof id === 'string') : [];
  S.teams = cleanTeams(msg.teams); // チーム戦の組（UI・UX の23回目）
  const dr = msg.draw; // 遊びの抽選
  S.draw = dr && Number.isInteger(dr.n) && Array.isArray(dr.opts) && dr.opts.length && dr.opts.length <= DRAW_PICK && dr.opts.every((g) => typeof g === 'string' && GAMES[g]?.ready) && dr.votes && typeof dr.votes === 'object'
    ? { n: dr.n, by: typeof dr.by === 'string' ? dr.by : '', re: dr.re === true, opts: dr.opts.slice(), votes: Object.fromEntries(Object.entries(dr.votes).filter(([id, c]) => typeof id === 'string' && (c === DRAW_OTHER || dr.opts.includes(c)))), seen: [] }
    : null;
  if (S.round !== msg.round || S.gameId !== msg.gameId) S.lobbyView = false; // 次の対局が始まったら、待合室を見ていた人も対局の画面へ
  for (const id of S.members) S.seen[id] ??= Date.now();
  const sameRound = S.gameId === msg.gameId && S.round === msg.round;
  const mu = Number.isInteger(msg.u) ? msg.u : 0;
  if (sameRound && mu < (S.undo ?? 0)) {
    // 待ったより前の古い知らせ。手の一覧は受け取らない
  } else if (sameRound && mu === (S.undo ?? 0) && S.moves.length > msg.moves.length && isPrefix(msg.moves, S.moves)) {
    // 席の人が替わったのと行き違いに手が進んだときも、席だけは取り込む（取り込まないと、代わりに入った人が打てず、CPU も打たずに止まった。2026-12-23 の点検）
    if (Array.isArray(msg.order) && msg.order.length === S.order?.length) { sitNote(msg); S.order = msg.order.slice(); }
    sendMoves(); // こちらの方が進んでいる（ホストが取りこぼした）ので教える
  } else if (msg.order === null || replay(msg)) {
    if (sameRound) sitNote(msg);
    S.gameId = msg.gameId;
    S.round = msg.round;
    S.first = msg.first;
    S.seed = msg.seed;
    const mine = Array.isArray(msg.order) && msg.order.includes(S.myId);
    const began = !S.order && mine; // 待合室から、自分が席にいる対局が始まった
    if (began || (mine && !sameRound)) dropForRound(); // 待合室を挟まない「もう一回」でも閉じる
    S.order = msg.order ? msg.order.slice() : null;
    S.und = msg.und === true && !S.order; // 遊びを決めずに開いた部屋（gameNow）
    if (began) tabNotice('始まりました'); // ほかのタブを見ていた人に（2026-12-08。setTurnTitle の下）
    S.cpus = msg.cpus;
    S.pick = Array.isArray(msg.pick) ? msg.pick.slice() : null;
    // 席の色（2026-11-13）。外から来た値なので、席の数と同じ長さで 0〜席の数−1 がちょうど1つずつのときだけ使う
    const cs = msg.colors, on = S.order?.length ?? 0;
    S.colors = Array.isArray(cs) && cs.length === on && [...cs].sort().every((c, i) => c === i) ? cs.slice() : null;
    const ck = msg.colorKeep; // 待合室で次の対局の色を出すため（seatColorsFor が中の値を1つずつ確かめる）
    S.colorKeep = ck && typeof ck === 'object' && typeof ck.game === 'string' && Number.isInteger(ck.n) && ck.of && typeof ck.of === 'object' && Array.isArray(ck.cpu) ? ck : null;
    S.prev = Array.isArray(msg.prev) ? msg.prev.slice() : null;
    if (sameRound && mu > (S.undo ?? 0)) toast('待ったで戻しました');
    const lost = sameRound && mu === (S.undo ?? 0) ? unheardMoves(msg.moves, S.unsaid) : null;
    S.unsaid = null;
    if (!sameRound || mu !== (S.undo ?? 0)) S.undoAsk = null;
    S.moves = msg.moves.slice();
    S.undo = mu;
    if (lost) send({ type: 'move', gameId: S.gameId, round: S.round, moves: lost, u: mu });
  }
  // ホストがふりかえりを見ているか（読み込み直した人の画面でも、もう一回の20秒を止めるため）
  const rv = msg.review;
  setHostReview(rv && rv.key === reviewKey() && Number.isInteger(rv.k) && rv.k >= 0 && rv.k <= S.moves.length ? rv : null);
  lobbyChime(membersBefore, wasLobby);
  if (S.clkAsk === true || !S.lobbyView) S.clkAsk = false; // 盤へ戻る途中（'back'）でも、次の対局が始まって盤が出たら待ち終わり
  saveRoom();
}

function onMoves(msg) {
  if (!Array.isArray(msg.moves)) return;
  if (msg.gameId !== S.gameId || msg.round !== S.round) {
    if (S.isHost) sendState(); else askState();
    return;
  }
  const mu = Number.isInteger(msg.u) ? msg.u : 0;
  if (mu < (S.undo ?? 0)) { // 待ったより前の古い一覧。こちらが正しいので教える
    if (S.isHost) sendMoves();
    return;
  }
  if (mu > (S.undo ?? 0)) { // 待ったで短くなった一覧。ホストが決めたものなので、短くてもそのまま受け入れる
    if (!S.isHost && msg.from === S.members[0] && replay({ ...S, moves: msg.moves })) {
      S.moves = msg.moves.slice();
      S.undo = mu;
      S.undoAsk = null;
      saveRoom();
      toast('待ったで戻しました');
    } else if (!S.isHost) askState();
    return;
  }
  if (msg.moves.length > S.moves.length && isPrefix(S.moves, msg.moves) && replay({ ...S, moves: msg.moves })) {
    S.moves = msg.moves.slice();
    saveRoom();
  } else if (msg.moves.length < S.moves.length && isPrefix(msg.moves, S.moves)) {
    if (S.isHost || msg.from === S.members[0] || !GAMES[S.gameId].realtime) sendMovesSoon(); // 相手が遅れている（同時に動くゲームで、ゲストどうしは教え合わない。ホストが教える）
  } else if (!isPrefix(msg.moves, S.moves)) {
    // 食い違い。ホストに合わせる
    if (!S.isHost && msg.from === S.members[0] && replay({ ...S, moves: msg.moves })) {
      const lost = unheardMoves(msg.moves);
      if (lost) S.unsaid = { round: S.round, u: mu, n: msg.moves.length, moves: lost };
      S.moves = msg.moves.slice();
      saveRoom();
    } else if (S.isHost && canRebase()) {
      // 同時に動くゲームと、みんなが同時に押す場面（concurrent。ポーカーの結果の OK など）は、ホストが手を足し直す。
      // 番でなくても送れる手（anytime。ババ抜きの並べ替え）を持つゲームも同じ（2026-11-16 の Codex の点検。前はホストの並べ替えと
      // ゲストの引く手がぶつかると、ホストの一覧に合わせてゲストの引く手が消えていた）。そのゲームの手は2回当たっても2回目が弾かれる形にすること
      rebase(msg);
    } else if (!S.isHost && GAMES[S.gameId].realtime) {
      // 同時に動くゲームで、ほかのゲストの一覧と食い違った: ホストがその手を足し直して送ってくる（rebase）ので、待つ。
      // ここで hello を送ると、ゲストが3人以上のとき手のたびにほかのゲスト全員が送り、ホストが state を返し続けて、中継サーバーの1秒10通を超えた
      // （2026-12-10 にスロットカーの4人で、ホストが直近1秒に12通。tools/send-rate.mjs slotcar --guests 3）
    } else if (S.isHost) sendState(); else askState();
  }
}

/* ---------- 待った（盤のゲームのオンライン） ---------- */
// 2026-10-06 本人の決定: 自分の最後の手の前まで戻す（そのあとのほかの人の手も消える）。対局しているほかの人（CPU の席は数えない）の
// 誰か1人が「いいよ」を押したら戻る。ほかの人が全員 CPU ならすぐ戻る。ほかの人が全員「だめ」なら取り下げ。
// 海戦ゲームと、三すくみの「伏せ駒」・多数決の陣地の「一斉に置く」・灯りの陣取りの「隠し灯り」・はさみ将棋の「かくれ大将」には付けない（ゲームの noUndo。隠れていた物を見てから打ち直せるため）。
// 戻すのはホストの端末だけ（手を削って undo を進め、一覧を送る）。頼みごとは S.undoAsk = { key, by, len, no: [だめと言った人] }（保存しない）。

// それぞれの手を打った人（手の前の番）。盤のゲームの手には打った人が入っていないので、局面を当て直して調べる
function moversOf(game) {
  let st = replay({ ...S, moves: [] });
  const who = [];
  for (const m of S.moves) {
    if (!st) break;
    who.push(game.turn(st));
    st = game.apply(st, m);
  }
  return who;
}

// 待ったに「いいよ」を言える人（頼んだ人のほかの、対局している人。CPU と部屋を出た人の席は数えない）
const undoApprovers = (by) => roundOrder().filter((id) => id && id !== by && !cpuControlled(id));
const undoOff = (game) => !game || !!game.live || (typeof game.noUndo === 'function' ? game.noUndo(rulesOf(S.gameId, S.rules)) === true : !!game.noUndo);
const undoKey = (by, len) => `${S.gameId}:${S.round}:${S.undo ?? 0}:${len}:${by}`;

// ホストが戻す
function doUndo(len) {
  if (!S.isHost || !Number.isInteger(len) || len < 0 || len >= S.moves.length) return;
  const now = replay(S);
  if (now && GAMES[S.gameId].result(now)) { S.undoAsk = null; return; } // 頼んだのと行き違いに決着した（もう連勝・成績に数えてある。決着のあとは待ったのボタンも出ない）
  S.moves = S.moves.slice(0, len);
  S.undo = (S.undo ?? 0) + 1;
  S.undoAsk = null;
  saveRoom();
  sendMoves();
  toast('待ったで戻しました');
}

function askUndo(len) {
  const by = S.myId;
  if (S.isHost && !undoApprovers(by).length) { doUndo(len); render(); return; }
  S.undoAsk = { key: undoKey(by, len), by, len, no: [] };
  send({ type: 'undo', act: 'ask', gameId: S.gameId, round: S.round, u: S.undo ?? 0, len });
  render();
}

function answerUndo(ok) {
  const a = S.undoAsk;
  if (!a) return;
  if (ok && S.isHost) { doUndo(a.len); render(); return; }
  send({ type: 'undo', act: ok ? 'ok' : 'no', key: a.key });
  if (!ok) noUndo(a, S.myId);
  render();
}

// だめと言った人を足す。言える人が全員だめなら取り下げ
function noUndo(a, id) {
  if (!a.no.includes(id)) a.no.push(id);
  if (undoApprovers(a.by).every((x) => a.no.includes(x))) {
    if (a.by === S.myId) toast('待ったは断られました');
    S.undoAsk = null;
  }
}

function onUndo(msg) {
  const a = S.undoAsk;
  if (msg.act === 'ask') {
    if (msg.gameId !== S.gameId || msg.round !== S.round || msg.u !== (S.undo ?? 0) || undoOff(GAMES[S.gameId])) return;
    if (!Number.isInteger(msg.len) || msg.len < 0 || msg.len >= S.moves.length || !roundOrder().includes(msg.from)) return;
    if (S.isHost && !undoApprovers(msg.from).length) { doUndo(msg.len); return; }
    S.undoAsk = { key: undoKey(msg.from, msg.len), by: msg.from, len: msg.len, no: [] };
  } else if (!a || msg.key !== a.key) {
    // 古い頼みごとへの返事
  } else if (msg.act === 'ok') {
    if (S.isHost && undoApprovers(a.by).includes(msg.from)) doUndo(a.len);
  } else if (msg.act === 'no') {
    if (undoApprovers(a.by).includes(msg.from)) noUndo(a, msg.from);
  } else if (msg.act === 'cancel' && msg.from === a.by) {
    S.undoAsk = null;
  }
}

// 対局の下の段に出す「待った」のボタンか、頼みごとの返事
function appendUndo(game) {
  if (undoOff(game)) return;
  const st = replay(S);
  if (!st || game.result(st)) return;
  const me = myPlayer();
  const a = S.undoAsk;
  if (a && (a.len >= S.moves.length || !roundOrder().includes(a.by))) S.undoAsk = null; // もう戻せない頼みごと
  if (S.undoAsk) {
    const box = document.createElement('div');
    box.className = 'undo-ask';
    const text = document.createElement('span');
    if (a.by === S.myId) {
      text.textContent = '待ったを頼んでいます…';
      box.append(text, makeButton('やめる', () => {
        send({ type: 'undo', act: 'cancel', key: a.key });
        S.undoAsk = null;
        render();
      }, 'ghost small'));
    } else if (undoApprovers(a.by).includes(S.myId) && !a.no.includes(S.myId)) {
      text.innerHTML = `${esc(nameOf(a.by))}が<wbr>待ったを<wbr>頼んでいます<wbr>（${S.moves.length - a.len}手戻す）`; // ボタンの左で折れる所（style.css の .undo-ask）
      const yn = document.createElement('span');
      yn.className = 'undo-yn';
      yn.append(makeButton('いいよ', () => answerUndo(true), 'primary small'), makeButton('だめ', () => answerUndo(false), 'secondary small'));
      box.append(text, yn);
    } else {
      text.innerHTML = `${esc(nameOf(a.by))}が<wbr>待ったを<wbr>頼んでいます`;
      box.append(text);
    }
    ctl().append(box);
    return;
  }
  if (me === null || me === SPECTATOR || !seatsFilled()) return;
  const mine = moversOf(game).lastIndexOf(me);
  if (mine < 0) return;
  const b = makeButton('待った', () => askUndo(mine), 'secondary');
  b.title = '自分の最後の手の前まで戻します（ほかの人が CPU でなければ、誰か1人の「いいよ」が要ります）';
  ctl().append(b);
}

// ホストが手を足し直す（rebase）ゲームか、いまがその場面か
const canRebase = () => { const g = GAMES[S.gameId]; return !!(g.realtime || g.anytime || g.concurrent?.(replay(S))); };
// ゲストだけ: 届いたホストの一覧に自分の手が入っていなければ、いまの一覧を返す（ホストの一覧に合わせる前に取っておき、1回だけ送る。ホストが rebase で足してくれる）。
// 部屋を作った人が裏にいる間に押した手は届いておらず、戻った端末で CPU が先に打つと一覧が食い違って、友だちの答えがどこにも残らなかった（2027-01-01）
// held（S.unsaid）: 裏から戻ってつなぎ直すまでの1秒ほどの間に、部屋を作った人も答えると（CPU の手も）、その手の一覧（move）が state より先に届き、自分の手の無い一覧に替わる。
// 替わる前の一覧を控えておき、すぐあとの state のときに見る。move のたびに送り返さないのは、同時に答えてすれ違うたびに全員が送り、1秒10通を超えるため。
// 控えを使うのは、控えたときから部屋を作った人の一覧が進んでいないときだけ（n）。局面が同じなら、断られた手は何度送っても断られ、届いていなかった手だけが足される。
// 時間で区切る形にしない（スピードで先を越されて断られた札が、山が進んだあとに勝手に出た）
function unheardMoves(moves, held) {
  const me = S.isHost ? -1 : S.order?.indexOf(S.myId) ?? -1;
  if (me < 0 || !canRebase()) return null;
  const kept = held?.round === S.round && held.u === (S.undo ?? 0) && held.n === moves.length ? held.moves : null;
  const lacks = (l) => { // 先頭から同じ所は比べない（手が1,000を超える麻雀で、全部を総当たりすると古いスマホが一瞬止まる）
    let k = 0;
    while (k < l.length && k < moves.length && sameMove(l[k], moves[k])) k++;
    const rest = moves.slice(k);
    return l.slice(k).some((m) => m?.p === me && !rest.some((x) => sameMove(x, m)));
  };
  return [S.moves, kept].find((l) => l && lacks(l)) ?? null;
}

// 同時に動くゲームで、ゲストの手とホスト側の手がぶつかったとき。ゲストの手がまだ打てるなら後ろに足す
// （手は「どの札を」で表すので、同じ手を2回足しても2回目は反則として弾かれる）
function rebase(msg) {
  const game = GAMES[S.gameId];
  let k = 0;
  while (k < msg.moves.length && k < S.moves.length && sameMove(msg.moves[k], S.moves[k])) k++;
  const sender = S.order?.indexOf(msg.from) ?? -1;
  let st = replay(S);
  for (const m of msg.moves.slice(k)) {
    if (!st || m?.p !== sender) continue;
    const next = game.apply(st, m);
    if (!next) continue;
    st = next;
    S.moves.push(m);
  }
  saveRoom();
  sendMovesSoon();
}

// 生存確認。まだ部屋に入れていないゲストは、ホストに届くまで参加のあいさつを送り続ける
setInterval(() => {
  if (S?.mode !== 'online' || S.conn !== 'ready') return;
  const lost = unheardIds();
  if (!S.isHost && !S.members.includes(S.myId) && !S.full) { if (!S.lockWait) { if (notInYet()) askRoom(); else askState(); } } // 鍵のパスワードを聞いている間は送らない
  else { send({ type: 'ping', t: Date.now(), hid: isHidden() || undefined, w: lookSent || undefined, nw: nwSent || undefined, r: Number.isFinite(S.rtt) ? Math.round(S.rtt) : undefined, at: spotOf(), q: lost.length ? lost : undefined }); S.pingAt ??= Date.now(); } // t: 戻ってきたら通信の遅れを測る。hid: よそ見中の印。r: 自分の遅れ（名前の札の通信の棒）。q: 合図の届いていない人（renewCheck）
  if (S.isHost) { // 合図が途切れた人の番を CPU が打つ（gone）: ホストの合図が戻っている間だけ数える
    if (Date.now() - (S.selfAt ?? 0) < SELF_FRESH_MS) { S.quiet ??= {}; for (const id of S.members) if (id !== S.myId) S.quiet[id] = (S.quiet[id] ?? 0) + 1; }
    else S.quiet = {};
    adsGone();
  }
  renewCheck();
  const lostKey = S.members.filter((id) => !alive(id)).join() + '|' + S.members.filter((id) => id !== S.myId && noReply(id)).join() + '|' + S.members.filter((id) => gone(id) || lookGone(id)).join() + '|' + offKey(); // よそ見中の印も、合図が途切れて付いた・外れたら描き直す
  // 通信の棒の段（sigKey）は待合室の名前の札にしか出さないので、段が変わっただけで描き直すのは待合室の間だけ（2026-12-08 本人の選択「直す」）。
  //   対局に入ると sigKey が空になり、前は始まって最初のこの見回りで盤を作り直して、そのとき動いていた演出（光線の鏡の光・「先」の印 など）が最後の形へ飛んでいた
  const sig = sigKey();
  // 部屋に入って最初の見回りは覚えるだけ（前は空の印と比べて、何も変わっていないのに盤を描き直した。2026-12-15 の Codex の点検）
  const redraw = (S.lostKey !== null && S.lostKey !== undefined && lostKey !== S.lostKey) || (sig !== S.lostSig && inLobby());
  S.lostKey = lostKey;
  S.lostSig = sig;
  if (redraw) render(); else renderRoomBar();
}, HEARTBEAT_MS);

/* ---------- 古い画面の人に「新しくなりました」（2026-12-29 本人の選択。room.md「UI・UX の42回目」の4） ---------- */
// 前に読み込んだままの画面でいると、あとから足した遊びや直した動きが部屋の人と合わず、理由の分からないまま止まることがあった。hello と state に画面の版（v。公開した時刻の秒）を載せ、
// 自分より新しい版の人が部屋にいたら、待合室と結果の画面に帯「↻ 新しくなりました」を出す（対局の途中は出さない）。押すと読み込み直して、同じ席に戻る。
// 部屋を作った人の画面では、古い画面の人の名前の札に「↻ 古い画面」を付ける（decorateFaces。声をかけられるように）。
// Claude の判断:
//  - 版は document.lastModified から読む（公開サイトは、公開した時刻をどのファイルにも付けて返す。ただし同じ公開でも、返すサーバーによって2〜3秒ずれるので、VER_GAP より離れているときだけ違う版と見る）。アプリ版と、時刻の返らない所（手元の確認用サーバーなど。「いま」が入る）は 0 で、見分けない。
//  - v の無い hello は、この仕組みより前の版（-1）なので古い画面。その人の画面には帯を出せないので、札だけで知らせる。
//  - 押したら、公開サイトの控え（10分）に当たって古いままにならないよう、読み込んである .js と .css を取り直してから読み込み直す。
//  - 読み込み直しても版が新しくならなかったら、同じ版についてはもう出さない（UPD_KEY）。
//  - 部屋を作った人の画面が古いときも同じ帯。この画面の知らない遊び（あとから足した遊び）に替わったときは、版が分からなくても出す（S.noGame）
//  - アプリ版では、読み込み直しても新しくならない（App Store で入れ直す）ので帯を出さない
const UPD_KEY = 'bg-upd';
const VER_GAP = 120; // 秒。公開の間隔（いちばん短くて8分）より短く、サーバーのずれ（2〜3秒）より長く
const MY_VER = (() => {
  if (IS_APP || typeof document === 'undefined') return 0;
  const at = Date.parse(document.lastModified);
  return Number.isFinite(at) && Date.now() - at > 60000 ? Math.floor(at / 1000) : 0;
})();
const cleanVer = (v) => (v === undefined ? -1 : Number.isInteger(v) && v > 1.7e9 && v < Date.now() / 1000 + 86400 ? v : 0); // 外から来た値なので、ありそうな時刻だけ使う
const oldScreen = (id) => { const v = S.vers?.[id] ?? 0; return MY_VER > 0 && v !== 0 && v < MY_VER - VER_GAP; };
let verLoad = null; // 押して読み込み直している間の進み { n: 済んだ数, all: 全部の数 }
function verBand() {
  if (S?.mode !== 'online' || IS_APP) return null;
  const to = Math.max(0, ...S.members.filter((id) => id !== S.myId).map((id) => S.vers[id] ?? 0));
  let tried = '';
  try { tried = sessionStorage.getItem(UPD_KEY) ?? ''; } catch { /* 覚えられなければ毎回出す */ }
  if (!verLoad && !S.noGame && !(MY_VER > 0 && to > MY_VER + VER_GAP && to > Number(tried) + VER_GAP)) return null;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ver-band';
  b.innerHTML = '<i aria-hidden="true">↻</i><span><b></b><small></small></span>';
  b.onclick = () => loadNew(to);
  drawVer(b);
  return b;
}
function drawVer(b = document.querySelector('.ver-band')) {
  if (!b) return;
  b.querySelector('b').textContent = verLoad ? '読み込んでいます…' : '新しくなりました';
  b.querySelector('small').textContent = verLoad ? '済んだら、この部屋に戻ります' : '押すと読み込み直して、この部屋に戻ります';
  b.classList.toggle('busy', !!verLoad);
  b.style.setProperty('--w', verLoad ? `${Math.round((verLoad.n / verLoad.all) * 100)}%` : '0%');
}
// 電波が無いときに読み込み直すと、部屋の画面が消えてブラウザのエラーの画面になるので、始める前と読み込み直す直前に、画面の本体が取れるかを見る
const pageThere = () => Promise.race([fetch(location.href, { cache: 'reload' }).then((r) => r.ok, () => false), new Promise((r) => setTimeout(r, 10000, false))]);
async function loadNew(to) {
  if (verLoad) return;
  const stay = () => { verLoad = null; drawVer(); toast('読み込めませんでした'); };
  const files = [...new Set(performance.getEntriesByType('resource').map((e) => e.name))].filter((u) => u.startsWith(location.origin + '/') && /\.(js|css)(\?|$)/.test(u));
  const at = verLoad = { n: 0, all: Math.max(1, files.length) };
  drawVer();
  if (!await pageThere()) { stay(); return; }
  const one = async (u) => { try { await (await fetch(u, { cache: 'reload' })).arrayBuffer(); } catch { /* 読み込み直しのときに読めればよい */ } at.n += 1; drawVer(); }; // at: やめたあと（stay）に済んだ分を、押し直した回に混ぜない
  await Promise.race([Promise.all(files.map(one)), new Promise((r) => setTimeout(r, 30000))]);
  if (!await pageThere()) { stay(); return; }
  try { sessionStorage.setItem(UPD_KEY, String(to)); } catch { /* 無視 */ }
  location.reload();
}

/* ---------- UI・UX の19回目（2026-12-02 本人が「全部作る」。room.md「UI・UX の19回目」）: 対局の外の10の案のうち、この節にまとめたもの ---------- */
// ほかは使う所に置いた: 4 ゲストもホストをせかす（nudgeButton・onNudge）・5 変えたルールの札（rulesPanel）・10 まだ遊んでいない点（gameTile）。

// 1 入る前に部屋の様子・2 入ろうとしている人の空の札:
//   部屋コードや招待リンクで名前の小窓を開いたら、その部屋へ別のつなぎ方でつなぎ、'probe'（さっきの部屋へと同じ問い合わせ）と 'knock' を送る。
//   部屋の人は 'here' に部屋の様子（g ゲーム・n 人数・h ホストの名前・p 対局中か）を載せて返す。古い版の端末は中身の無い 'here' を返すので、そのときは「だれかいます」とだけ出す。
//   'knock' は小窓を開いている間 KNOCK_EVERY_MS ごとに送り直し、待合室は KNOCK_MS 以内に届いた knock を点線の空の札で出す。「やめる」で閉じたら on: false を送る。
//   入るときは小窓の id をそのまま自分の id にする（部屋の人に入った id の空の札は出さないので、空の札がその人の札に替わる）。
// Claude の判断: 返事が PEEK_WAIT_MS 来なければ「いまだれもいません」（つながっていない間は決めない）。小窓を開いている間は問い合わせ直して、人数を新しくする。
//   鍵のかかった部屋は、ホストの名前を返さない（パスワードを知らない人に部屋の人の名前を見せないため）。空の札は3つまで。
//   返事はゲストの端末も返すので、ゲストが鍵を知る S.locked も部屋の保存（SAVED_FIELDS）に入れる（入れないと、再読み込みした直後、ホストの state が届くまで鍵なしとして名前を返した。2026-12-02 の Codex の点検）。
const PEEK_WAIT_MS = 6000;
const KNOCK_EVERY_MS = 4000;
const KNOCK_MS = 11000;
const knocks = new Map(); // knock を送ってきた id → { code, at }
const inLobby = () => S?.mode === 'online' && !S.order;
// me = 「↩ さっきの部屋へ」から聞いてきた人の、部屋での id（その人を除いて数える）
function roomPeek(me) {
  const locked = !!(S.lockPw || S.locked);
  return { g: gameNow() ?? undefined, u: S.und || undefined, n: S.members.filter((id) => id !== me).length, h: locked ? undefined : S.names?.[S.members[0]] ?? undefined, p: !!S.order || undefined, lk: locked || undefined };
}
// link = 招待のリンクから。返事が無くても「だれもいません」と言わない（showWaitHost と同じわけ）
function peekRoom(code, link = false) {
  const id = newId();
  const was = readJson(LAST_KEY), me = was?.code === code && !was.data?.isHost ? was.data?.myId : undefined; // さっきまでいた部屋なら、人数から自分を除いてもらう（checkLastRoom と同じ。タブを閉じただけだと、まだ数えられている）。部屋を作った人は、名前がいちばん前に出るので数えたまま
  const box = document.createElement('div');
  box.className = 'room-peek';
  box.setAttribute('aria-live', 'polite');
  box.innerHTML = '<span class="peek-wait">部屋を確かめています…</span>';
  let net = null;
  let ready = false;
  let got = false;
  let closed = false;
  let timer = null;
  let turn = 0; // 何回目のつなぎ方か（返事が無いので作り直したら、前のつなぎ方の知らせは見ない。renewCheck と同じわけ）
  let misses = 0;
  let renewAt = 0;
  const show = (msg) => {
    const g = GAMES[msg.g];
    const n = Number.isInteger(msg.n) && msg.n > 0 && msg.n <= MAX_MEMBERS ? msg.n : 0;
    const host = typeof msg.h === 'string' ? mask(cleanName(msg.h)) : '';
    box.classList.remove('gone');
    const und = msg.u === true; // 遊びを決めずに開いた部屋（gameNow）
    if ((!g && !und) || !n) { box.innerHTML = '<b>部屋にだれかいます</b>'; return; }
    const who = host ? `${esc(host)}${n > 1 ? ` ほか${n - 1}人` : ''}` : `${n}人`; // 名前に 👑 は付けない（大富豪の絵が 👑 で重なるため）
    box.innerHTML = `<b>${und ? '🎲 遊びを選んでいる部屋' : `${g.icon} ${esc(g.name)}の部屋`}${msg.lk === true ? ' 🔒' : ''}</b><span>${who}・${msg.p === true ? '対局中です' : '待合室にいます'}</span>`;
  };
  const gone = () => {
    const html = link ? '<b>部屋を作った人の返事を待っています</b><span>名前を入れて、先に待てます</span>'
      : '<b>この部屋にはいま、だれもいません</b><span>部屋コードが合っているか確かめてください</span>';
    box.classList.toggle('gone', !link);
    if (box.innerHTML !== html) box.innerHTML = html;
  };
  const probe = () => {
    if (closed || !ready) return;
    got = false;
    net.send({ type: 'probe', me });
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (closed) return;
      if (!got && ready) {
        gone();
        if (Date.now() >= renewAt) { renewAt = Date.now() + renewGap(misses++); open(); return; } // つながると、また問い合わせる
      }
      probe();
    }, PEEK_WAIT_MS);
  };
  const knock = (on) => { if (ready) net.send({ type: 'knock', on }, 0); };
  const handle = {
    id,
    el: box,
    close(cancel) {
      if (closed) return;
      if (cancel) knock(false);
      closed = true;
      clearTimeout(timer);
      clearInterval(again);
      setTimeout(() => { try { net?.close(); } catch { /* 無視 */ } }, cancel ? 400 : 0); // 「やめる」の知らせが出ていくのを待つ
    },
  };
  const again = setInterval(() => {
    if (!box.isConnected) { handle.close(true); return; } // ほかの小窓に替わって、名前の小窓が閉じた
    knock(true);
  }, KNOCK_EVERY_MS);
  function open() {
    const mine = ++turn, old = net;
    ready = false;
    net = connectRoom(code, id, (msg) => {
      if (closed || mine !== turn || msg.type !== 'here' || msg.to !== id) return;
      got = true;
      show(msg);
    }, (status, more) => {
      if (closed || mine !== turn) return;
      const first = status === 'ready' && !ready;
      ready = status === 'ready';
      if (more && !got) net.send({ type: 'probe', me }); // 返事がまだなら、あとからつながった方でも聞く
      if (first) { probe(); knock(true); }
    });
    old?.close();
  }
  try { open(); } catch { box.remove(); }
  return handle;
}
function onKnock(msg) {
  if (typeof msg.from !== 'string' || S.members.includes(msg.from)) return;
  const was = knockIds().includes(msg.from);
  if (msg.on === false) knocks.delete(msg.from);
  else knocks.set(msg.from, { code: S.code, at: Date.now() });
  if (knocks.size > 30) knocks.delete(knocks.keys().next().value); // 古いものから捨てる（外から来た id をためこまない）
  if (was !== knockIds().includes(msg.from) && inLobby()) render();
  if (msg.on !== false) setTimeout(() => { if (inLobby() && !knockIds().includes(msg.from)) render(); }, KNOCK_MS + 100);
}
function knockIds() {
  const now = Date.now();
  return [...knocks].filter(([id, k]) => k.code === S?.code && now - k.at < KNOCK_MS && !S.members.includes(id)).map(([id]) => id).slice(0, 3);
}
function appendKnocks(list) {
  if (!list) return;
  for (const id of knockIds()) {
    const li = document.createElement('li');
    li.className = 'knock';
    li.dataset.k = id;
    li.innerHTML = '🚪 <span class="knock-text">だれかが入ろうとしています</span>';
    list.append(li);
  }
}

// 3 見ていない間に起きたことを1行で: 待合室で裏に回ったときの様子（ゲーム・部屋の人・ルール）を覚え、AWAY_MIN_MS より長く裏にいて戻ったら、
//   見比べ、変わったことを1行の帯で CATCH_SHOW_MS 出す。
//   見比べる時: ゲストは、戻ってから最初に届いた state のあと（CATCH_LATE_MS 届かなければそこで）。AWAY_MIN_MS より長く裏にいるとつなぎ方を作り直し（HIDDEN_RECONNECT_MS）、
//   あいさつ（hello）にホストが必ず state を返すので、それを待つ（前は CATCH_WAIT_MS 決め打ちで、iPhone でつなぎ直しが遅いと古いまま見比べて帯が出なかった。2026-12-02 の Codex の点検のあと本人が推奨を承認）。
//   ホストは部屋の様子を自分で持っているので、CATCH_WAIT_MS 待って（戻ってから届く出入りの知らせを待つ）見比べる。
// Claude の判断: 帯は待合室のいちばん上（いまのゲームの札の上）。名前は2人まで出して「ほか◯人」。動きを減らす端末では動かさずに出して消す。
const AWAY_MIN_MS = 3000;
const CATCH_WAIT_MS = 1500;
const CATCH_LATE_MS = 10000;
const CATCH_SHOW_MS = 6000;
let awaySnap = null;
let catchWait = null; // ゲストが戻ってから state を待っている間 { snap, timer }
let catchUp = null; // { code, html, at }
// 待っていた見比べをいま行う（ゲストが戻ってから最初の state を受け取ったとき・待ちの上限）
function flushCatchUp() {
  const w = catchWait;
  catchWait = null;
  if (!w) return;
  clearTimeout(w.timer);
  showCatchUp(w.snap);
}
function lobbySnap() {
  const names = Object.fromEntries(S.members.map((id) => [id, nameOf(id)]));
  return { code: S.code, gameId: gameNow(), members: S.members.slice(), names, rules: JSON.stringify(rulesOf(S.gameId, S.rules)), at: Date.now() };
}
document.addEventListener('visibilitychange', () => {
  if (!inLobby() || !GAMES[S.gameId]) { awaySnap = null; if (catchWait) clearTimeout(catchWait.timer); catchWait = null; return; } // 待ちの時計も止める（残すと、次の部屋の待ちを早く打ち切った。2026-12-04 の Codex の点検）
  if (isHidden()) { // state を待っている間にまた裏に回ったら、前の（古いほうの）様子から見比べる
    const keep = catchWait?.snap?.code === S.code ? catchWait.snap : null;
    if (catchWait) clearTimeout(catchWait.timer);
    catchWait = null;
    awaySnap = keep ?? lobbySnap();
    return;
  }
  const snap = awaySnap;
  awaySnap = null;
  if (snap?.code !== S.code || Date.now() - snap.at <= AWAY_MIN_MS) return;
  if (S.isHost) { setTimeout(() => showCatchUp(snap), CATCH_WAIT_MS); return; }
  const w = { snap, timer: 0 };
  w.timer = setTimeout(() => { if (catchWait === w) flushCatchUp(); }, CATCH_LATE_MS); // 自分の待ちだけを打ち切る（前の部屋の時計が次の部屋の待ちを打ち切らないように）
  catchWait = w;
});
function showCatchUp(snap) {
  if (!inLobby() || snap.code !== S.code || !GAMES[S.gameId] || isHidden()) return;
  const who = (ids, name) => ids.slice(0, 2).map((id) => `<b>${esc(name(id))}</b>`).join('・') + (ids.length > 2 ? ` ほか${ids.length - 2}人` : '');
  const parts = [];
  if (snap.gameId !== gameNow()) parts.push(`<b>${esc(GAMES[S.gameId].name)}</b>に${snap.gameId ? '変わった' : '決まった'}`);
  const came = S.members.filter((id) => !snap.members.includes(id));
  const left = snap.members.filter((id) => !S.members.includes(id));
  if (came.length) parts.push(`${who(came, nameOf)}が入った`);
  if (left.length) parts.push(`${who(left, (id) => snap.names[id] ?? 'ゲスト')}が出た`);
  if (snap.gameId && snap.gameId === gameNow()) {
    const was = JSON.parse(snap.rules);
    const now = rulesOf(S.gameId, S.rules);
    const n = Object.keys(now).filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k])).length;
    if (n) parts.push(`ルールが${n}つ変わった`);
  }
  if (!parts.length) return;
  catchUp = { code: S.code, html: `<span aria-hidden="true">👀</span><span>見ていない間に: ${parts.join('・')}</span>`, at: Date.now() };
  render();
  setTimeout(() => { if (inLobby()) render(); }, CATCH_SHOW_MS + 50);
}
function catchUpBand() {
  const age = catchUp && catchUp.code === S.code ? Date.now() - catchUp.at : Infinity;
  if (age >= CATCH_SHOW_MS) return null;
  const b = document.createElement('div');
  b.className = 'lobby-catchup';
  b.setAttribute('role', 'status');
  b.innerHTML = catchUp.html;
  b.style.setProperty('--age', `${age}ms`);
  b.style.setProperty('--show', `${CATCH_SHOW_MS}ms`);
  return b;
}

// 6 名前の札に通信の具合の棒: 生存確認の ping に自分の遅れ（S.rtt）を r で載せ、受け取った側が rttOf に覚える。
//   3本＝ふつう・2本（黄）＝遅れが SLOW_MS より長い・1本（赤）＝ほかの人の合図が LOOK_QUIET_MS より長く途切れている（裏に回っていると知らせてきた人は赤にしない）。
//   まだ遅れを知らない人（古い版の端末・入ったばかり）には出さない。段が変わったら生存確認の見回り（lostSig）が待合室の間だけ描き直す。
const rttOf = {}; // 人の id → 遅れ（ms）
function sigLevel(id) {
  if (!S || isCpu(id)) return 0;
  if (id === S.myId) return S.conn !== 'ready' || S.rtt == null ? 0 : S.rtt > SLOW_MS ? 2 : 3; // 自分が切れているのは部屋の帯（通信の具合）と赤い帯で分かるので、棒は出さない
  if (!alive(id)) return 0;
  if (lookOff[id] !== true && Date.now() - (S.seen[id] ?? 0) > LOOK_QUIET_MS) return 1;
  const r = rttOf[id];
  return r == null ? 0 : r > SLOW_MS ? 2 : 3;
}
const sigKey = () => (inLobby() ? S.members.map(sigLevel).join('') : '');
function sigBars(id) {
  const lv = sigLevel(id);
  if (!lv) return null;
  const s = document.createElement('span');
  s.className = `sig sig${lv}`;
  const r = id === S.myId ? S.rtt : rttOf[id];
  const text = lv === 1 ? '通信が途切れかけています' : `通信の遅れ ${(r / 1000).toFixed(1)}秒`;
  s.title = text;
  s.setAttribute('role', 'img');
  s.setAttribute('aria-label', text);
  s.innerHTML = '<i></i><i></i><i></i>';
  return s;
}

// 7 観戦に回る人の札が観戦の列へ滑る: カードなど人数の決まらないゲームの待合室で、遊ぶ人の列と観戦の列を行き来した札を、前の位置から滑らせる（FLIP）。
//   位置を測るのは描き直しが終わったあと（requestAnimationFrame。描き直しの途中で大きさを測らない決まり）。盤のゲームの待合室は席を選ぶ欄で分けるので付けない。
// 8 人が入ると CPU の札が席をゆずる: 同じ待合室で、人が増えたのと同じ描き直しで CPU が減ったら、減った CPU の札を「（○○に席をゆずります）」と横へ滑らせて消す。
const FACE_SLIDE_MS = 600;
const faceMemo = { room: null, pos: {} }; // 人の id → { x, y, w（観戦の列か） }
function slideFaces(board) {
  requestAnimationFrame(() => {
    if (!board.isConnected || !inLobby()) return;
    const base = board.getBoundingClientRect();
    const pos = {};
    // w = どの列にいるか（観戦の列か。チーム戦ではチームの番号も。2026-12-04 から CPU の札（data-cpu）も、チームを移ったら滑る）
    for (const li of board.querySelectorAll('.lobby-list > li[data-m], .lobby-list > li[data-cpu]')) {
      const r = li.getBoundingClientRect();
      pos[li.dataset.m ?? li.dataset.cpu] = { x: r.left - base.left, y: r.top - base.top, w: li.closest('.lobby-watch') ? 'w' : `t${li.dataset.team ?? ''}`, li };
    }
    const prev = faceMemo.room === S.code ? faceMemo.pos : {};
    faceMemo.room = S.code;
    faceMemo.pos = Object.fromEntries(Object.entries(pos).map(([id, p]) => [id, { x: p.x, y: p.y, w: p.w }]));
    if (lessMotion()) return;
    for (const [id, p] of Object.entries(pos)) {
      const was = prev[id];
      if (!was || was.w === p.w) continue;
      p.li.animate([{ transform: `translate(${was.x - p.x}px, ${was.y - p.y}px)` }, { transform: 'none' }], { duration: FACE_SLIDE_MS, easing: 'cubic-bezier(.4, 0, .2, 1)' });
    }
  });
}
const cpuSeen = { room: null, cpus: 0, humans: [], yields: [] };
function cpuYields(list, humans, cpus) {
  const now = Date.now();
  if (cpuSeen.room !== S.code) Object.assign(cpuSeen, { room: S.code, cpus, humans: humans.slice(), yields: [] });
  const came = humans.filter((id) => !cpuSeen.humans.includes(id));
  if (cpus < cpuSeen.cpus && came.length) {
    for (let k = cpus + 1; k <= cpuSeen.cpus; k++) cpuSeen.yields.push({ n: k, to: nameOf(came[Math.min(k - cpus - 1, came.length - 1)]), t: now });
  }
  cpuSeen.cpus = cpus;
  cpuSeen.humans = humans.slice();
  cpuSeen.yields = cpuSeen.yields.filter((y) => now - y.t < FACE_SLIDE_MS);
  if (!list || lessMotion()) return;
  for (const y of cpuSeen.yields) {
    const age = now - y.t;
    const li = document.createElement('li');
    li.className = 'cpu cpu-yield';
    li.setAttribute('aria-hidden', 'true');
    li.style.setProperty('--age', `${age}ms`);
    li.append(`CPU${y.n} `);
    const s = document.createElement('small');
    s.textContent = `（${y.to}に席をゆずります）`; // 名前は外から来た文字なので textContent
    li.append(s);
    list.append(li);
    setTimeout(() => li.remove(), Math.max(0, FACE_SLIDE_MS - age));
  }
}

// 9 部屋を出たらその部屋のまとめの札: 自分で部屋を出て（leave）ホームへ戻ったとき、この部屋で自分が対局した数・勝った数・この部屋で遊んだゲームの絵・いちばん勝った人を1枚の札で出す。
//   数は部屋の成績表（S.tally）と対局の履歴（S.history）から作る。自分が1回も対局していなければ出さない。✕ か ROOM_SUM_MS で消え、部屋に入ったら消す。
// Claude の判断: 遊んだゲームは履歴の新しい順に6種類まで（履歴は部屋全体のもので、自分が入る前の対局も入る）。いちばん勝った人は、順位で点の部屋では点で数える（お開きの表彰と同じ awardRanks）。
// 置き場所（#last-room の下）が画面の上の外にあるときだけ、画面の上に重ねて出す（.over。2027-01-02 本人の決定。見ていた位置を動かさずに札も見せるため。出たあとで置き場所が見えてきても移さない）。
// ホームの画面の中に置くと、画面が出る動き（enterFx の transform）の間は画面でなくホームの上の端から測られるので、body に置く
const ROOM_SUM_MS = 12000;
const SUM_GO_PX = 120; // 画面の上に重ねた札は、出たときからこれより多く送ったら片付ける（下の showRoomSummary）
function roomSummary() {
  const t = S?.tally;
  if (S?.mode !== 'online' || !t) return null;
  const mine = hereCount('played', S.myId);
  if (mine < 1) return null;
  const wins = hereCount('wins', S.myId);
  const host = S.members[0];
  const where = S.roomName ? `🏷 ${S.roomName}` : host === S.myId ? 'あなたの部屋' : `${nameOf(host)}の部屋`;
  const icons = roomIcons();
  const top = awardRanks(true)[0];
  const best = top ? `${top.ids.slice(0, 2).map((id) => (id === S.myId ? 'あなた' : nameOf(id))).join('・')}（${top.n}${ptsOn(t) ? '点' : '勝'}）` : '';
  return { where, mine, wins, icons, best };
}
function showRoomSummary(sum) {
  document.querySelector('.room-sum')?.remove();
  const anchor = el('last-room');
  if (!sum || !anchor) return;
  const box = document.createElement('div');
  box.style.cssText = 'position: absolute; padding-top: env(safe-area-inset-top);'; // 空の箱を場所を取らずに置き、置き場所（top）と切り欠きの高さ（height）を測る
  anchor.after(box);
  const at = box.getBoundingClientRect(), over = at.top < at.height;
  box.style.cssText = '';
  box.className = over ? 'room-sum over' : 'room-sum';
  box.setAttribute('role', 'status');
  const head = document.createElement('div');
  head.className = 'room-sum-head';
  head.textContent = `${sum.where}で ${sum.mine}局・${sum.wins}勝`; // 部屋の名前・人の名前は外から来た文字なので textContent
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'room-sum-x';
  close.setAttribute('aria-label', '閉じる');
  close.textContent = '✕';
  close.onclick = () => box.remove();
  box.append(close, head);
  if (sum.icons.length) {
    const row = document.createElement('div');
    row.className = 'room-sum-row';
    row.innerHTML = `この部屋で遊んだゲーム ${sum.icons.map((g) => `<span class="room-sum-ic" title="${esc(g.name)}">${g.icon}</span>`).join('')}`;
    box.append(row);
  }
  if (sum.best) {
    const row = document.createElement('div');
    row.className = 'room-sum-row';
    row.textContent = `👑 いちばん勝った: ${sum.best}`;
    box.append(row);
  }
  // まとめの札を画像で保存・共有（2026-12-04 本人の選択。room.md「UI・UX の23回目」）: アプリ版はいまの画面を画像にする（shareScreen。札がホームの上にある）、
  // ウェブ版は札の中身を絵（canvas）に描き直して、共有の画面（navigator.share のファイル）か、それが無い端末では画像を保存する。押したら札は時間で消さない（Claude の判断）
  const timer = setTimeout(() => {
    const before = catsTop();
    box.remove();
    // 下へ送って見ている札の位置を動かさない。自分で合わせるブラウザ（overflow-anchor が auto。Safari は 27 から）で足すと2重に動くので、合わせないものだけ
    if (!over && window.scrollY > before && getComputedStyle(document.documentElement).overflowAnchor !== 'auto') window.scrollBy(0, catsTop() - before);
  }, ROOM_SUM_MS);
  const share = makeButton('📷 画像で保存・共有', () => { clearTimeout(timer); saveSum(sum); }, 'secondary small');
  share.classList.add('room-sum-share');
  box.append(share);
  if (!over) return;
  sumSpot(box); // 置いてから決めると、上の端から下りてくる
  document.body.append(box);
  // 次の遊びを見に動いたら片付ける: 仲間の札で飛ぶ・いちばん上へ戻ると、見出しや「＋ 部屋を開いて招待」を覆ったままだった（検索の欄に入ったときは、その focus が片付ける）
  const y = scrollY;
  const off = () => { if (box.isConnected && Math.abs(scrollY - y) <= SUM_GO_PX) return; box.remove(); removeEventListener('scroll', off); };
  addEventListener('scroll', off, { passive: true });
}
async function saveSum(sum) {
  const ok = canShare() ? await shareScreen() : await shareSumImage(sum);
  if (!ok) toast('画像にできませんでした');
}
async function shareSumImage(sum) {
  const W = 640, H = 360, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  if (!g) return false;
  const font = (px, w = 400) => `${w} ${px}px "Hiragino Sans", "Yu Gothic UI", "Meiryo", system-ui, sans-serif`;
  g.fillStyle = '#f7f2e9'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fffdf8'; g.strokeStyle = '#e4dccf'; g.lineWidth = 2;
  g.beginPath(); if (g.roundRect) g.roundRect(24, 24, W - 48, H - 48, 22); else g.rect(24, 24, W - 48, H - 48); g.fill(); g.stroke();
  g.fillStyle = '#d9643a'; g.fillRect(24, 24, 10, H - 48);
  const fit = (text, x, y, max) => { const cs = [...text]; let t = text; while (cs.length > 1 && g.measureText(t).width > max) { cs.pop(); t = cs.join('') + '…'; } g.fillText(t, x, y); };
  g.textBaseline = 'alphabetic';
  g.fillStyle = '#2d2a26'; g.font = font(34, 700); fit(`${sum.where}で`, 60, 92, W - 120);
  g.font = font(48, 700); g.fillText(`${sum.mine}局・${sum.wins}勝`, 60, 154);
  g.font = font(34); g.fillText(sum.icons.map((x) => x.icon).join(' '), 60, 214);
  if (sum.best) { g.fillStyle = '#7a7167'; g.font = font(24); fit(`👑 いちばん勝った: ${sum.best}`, 60, 262, W - 120); }
  const d = new Date();
  g.fillStyle = '#7a7167'; g.font = font(20); g.fillText(`みんなの遊び場・${d.getMonth() + 1}/${d.getDate()}`, 60, H - 52);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  if (!blob) return false;
  const file = new File([blob], 'asobiba-room.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { return e.name === 'AbortError'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}

/* ---------- 起動 ---------- */

renderHome();
el('btn-about').onclick = () => openAbout();
el('btn-rank').onclick = openRanking;
el('btn-zukan').onclick = openZukan;
el('btn-skin').onclick = openSkins;
el('btn-view').onclick = openView;
/* ---------- ホームの道具のボタンに、新しく手に入れたものの点（2026-12-06 本人の選択。room.md「UI・UX の24回目」の15） ---------- */
// 自己ベストを更新した → 🏆 ランキング、CPU をはじめて倒した → 📖 図鑑、遊んで解放する色に届いた → 🎨 色 のボタンの角に小さな点を付け、その小窓を開くと消す。
// 付いているかは端末が覚える（NEW_KEY。開くまで残る）。Claude の判断: 買った色・Game Center の順位では付けない（結果の画面の「手に入れた物」の札と同じ3つだけ）
const NEW_KEY = 'bg-new';
const TOOL_BTNS = { rank: 'btn-rank', zukan: 'btn-zukan', skin: 'btn-skin' };
function newMarks() { const v = readJson(NEW_KEY); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
function markNew(kind, on = true) {
  const now = newMarks();
  if (!!now[kind] === on) return;
  if (on) now[kind] = 1; else delete now[kind];
  try { localStorage.setItem(NEW_KEY, JSON.stringify(now)); } catch { /* 覚えられなくても遊べる */ }
  showToolDots();
}
function showToolDots() {
  const now = newMarks();
  for (const [kind, id] of Object.entries(TOOL_BTNS)) {
    const b = el(id);
    const dot = b.querySelector('.tool-dot:not(.off)');
    // 道具のボタンは 2026-12-10 から絵だけの丸（UI・UX の30回目の1）なので、読み上げの名前は data-label から作る
    if (now[kind] && !dot) {
      b.setAttribute('aria-label', `${b.dataset.label}（新しいものがあります）`);
      b.append(Object.assign(document.createElement('i'), { className: 'tool-dot' }));
    } else if (!now[kind] && dot) {
      b.setAttribute('aria-label', b.dataset.label);
      dot.classList.add('off');
      setTimeout(() => dot.remove(), 260);
    }
  }
}
showToolDots();
noAdsBtn.onclick = openNoAds;
// 「📳 振動」と「🏅 実績」（App Store 版だけ。2026-10-22 本人の決定。振動の付け外しは本人の希望で足した）: 2026-12-18（UI・UX の36回目の5）から、
// 振動は 👓 見やすさの小窓の1行（openView）、実績は 🏆 ランキングの小窓の頭（openRanking）。前はホームの一番下のボタン（index.html から消した）
async function openAchv() {
  if (!(await openAchievements())) toast('Game Center にログインできませんでした（iPhone の「設定」→「Game Center」でログインできます）');
}
// 自分のマークを選ぶボタン（ホーム画面と、名前を聞く小窓）
/* ---------- マークの欄を畳む（2026-12-06 本人の選択。room.md「UI・UX の24回目」の1） ---------- */
// ホームには選んだ1つだけを出し、押すと20個の列が開いて、選ぶと閉じる（説明の文は出さない）。名前を聞く小窓（askName）にも同じ列を横に送れる1行で出す
// （招待リンクから来た人も選べるように。前はホームでしか選べなかった）。
// Claude の判断: 選ぶとその場で端末に覚える（小窓を「やめる」で閉じても戻さない）。選んでから閉じるまで MARK_CLOSE_MS（選んだ印が見えてから閉じるように）
const MARK_CLOSE_MS = 260;
function fillMarks(box, onPick) {
  box.innerHTML = '';
  const cur = myMark();
  for (const m of MARKS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mark-btn' + (m === cur ? ' on' : '');
    b.textContent = m || 'なし';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(m === cur));
    b.onclick = () => {
      try { localStorage.setItem(MARK_KEY, m); } catch { /* 無視 */ }
      onPick(m);
    };
    box.append(b);
  }
}
// 2026-12-10 から、マークはタイトルの右の丸（#mark-now）で、押すとタイトルの下に一覧が開く（UI・UX の30回目の1。前は「あなたのマーク 変える ▾」の1行の欄）
function setMarkFold(open) {
  el('mark-box').classList.toggle('open', open);
  el('mark-now').setAttribute('aria-expanded', String(open));
}
// 部屋コードの欄を「🔑 コードで入る」に畳む（2026-12-10 本人の選択。UI・UX の30回目の1）。開くと5つの箱に入る（キーボードが出る）
function setJoinFold(open, focus = false) {
  el('join-fold').classList.toggle('open', open);
  el('btn-join-open').setAttribute('aria-expanded', String(open));
  if (open && focus) el('join-code').focus({ preventScroll: true });
}
el('btn-join-open').onclick = () => setJoinFold(!el('join-fold').classList.contains('open'), true);
let markCloseTimer = 0; // 選んでから閉じるまでの予約（見出しを押したら取り消す。前は選んですぐ開き直すと、前の予約で閉じた。2026-12-08 の Codex の点検）
function renderMarkPick(picked = false) {
  fillMarks(el('mark-pick'), () => {
    renderMarkPick(true);
    clearTimeout(markCloseTimer);
    markCloseTimer = setTimeout(() => {
      setMarkFold(false);
      if (document.activeElement === document.body) el('mark-now').focus({ preventScroll: true }); // 押した札は作り直して消えているので、畳んだ見出しへ
    }, lessMotion() ? 0 : MARK_CLOSE_MS);
  });
  const cur = el('mark-cur');
  const m = myMark();
  cur.textContent = m || '－';
  el('mark-now').setAttribute('aria-label', `あなたのマーク: ${m || 'なし'}（押すと変えられます）`);
  if (picked && !lessMotion()) { cur.classList.remove('hop'); void cur.offsetWidth; cur.classList.add('hop'); }
}
el('mark-now').onclick = () => { clearTimeout(markCloseTimer); setMarkFold(!el('mark-box').classList.contains('open')); };
renderMarkPick();
// 部屋コードが足りないときは、空いている箱を赤く光らせて欄の下に一言（2026-12-08。下の「入力のまちがいを、その欄で見せる」の節）。足りなければ true。まちがえたコードを直す箱（makeNoRoom）も使う
function needCode(input, cells, after) {
  const short = CODE_LEN - codeFrom(input.value).length;
  if (short <= 0) return false;
  const boxes = cells.slice(CODE_LEN - short);
  for (const b of boxes) { b.classList.remove('need'); void b.offsetWidth; b.classList.add('need'); }
  fieldError(input, short === CODE_LEN ? `部屋コード（${CODE_LEN}文字）を入れてください` : `あと${short}文字`, after, false);
  input.addEventListener('input', () => { for (const b of boxes) b.classList.remove('need'); }, { once: true });
  return true;
}
el('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  clearTimeout(joinTimer); // 5文字で自動で入る予約を消す（重なると名前の小窓が開き直し、打ちかけた名前が消えた。2026-12-01 の Codex の点検）
  if (needCode(el('join-code'), [...el('code-boxes').querySelectorAll('span')], el('join-form').querySelector('.join-row'))) return;
  joinRoom(el('join-code').value, joinLink);
});

/* ---------- 入力のまちがいを、その欄で見せる（2026-12-08 本人の選択。room.md「UI・UX の28回目」の1） ---------- */
// 画面の下のお知らせ（toast）でなく、まちがった欄を赤く光らせ（.field-bad）、欄のすぐ下に一言（.field-note）を出す。揺らさない。
// after = 一言を置く場所（その部品のすぐ後ろ。省くと欄のすぐ後ろ）。mark = 欄そのものを赤くするか（透明な部屋コードの欄は箱の側を光らせるので false）。
// 欄を打ち直したら消える。使っているのは 部屋コード・鍵のパスワード・名前・部屋の名前・持ち主の合言葉
function fieldError(input, text, after = input, mark = true) {
  let note = after.nextElementSibling?.classList.contains('field-note') ? after.nextElementSibling : null;
  if (!note) {
    note = document.createElement('p');
    note.className = 'field-note';
    note.setAttribute('role', 'alert');
    after.after(note);
  }
  note.textContent = text;
  if (mark) { input.classList.remove('field-bad'); void input.offsetWidth; input.classList.add('field-bad'); }
  input.addEventListener('input', () => { input.classList.remove('field-bad'); note.remove(); }, { once: true });
}
/* ---------- 部屋コードの欄を5つの箱に・招待リンクを貼っても入れる（2026-12-01 本人の選択。room.md「UI・UX の17回目」） ---------- */
// 欄（#join-code）は箱の上に透明に重ね、打った字を1つずつ箱に出す。5文字そろったら少し待ってそのまま入る。
// 招待リンク（…?room=K7QX2）や「部屋コード K7QX2」のような文を貼ったときは、中から部屋コードを取り出す（前は5文字までの欄で、リンクを貼ると頭の「https」が入った）。
// Claude の判断: 取り出すのは ?room= の後ろ → 「部屋コード」の字の後ろの5文字（招待の文には人数の数字もある）→ 無ければ英数字だけにした先頭の5文字。全角は半角にそろえる。入る前に 0.35秒待つ（5文字目が見えてから移るように）。
const JOIN_WAIT_MS = 350;
let joinTimer = 0;
let joinLink = false; // 招待のリンクを貼った（joinRoom の link）
function codeFrom(text) {
  const s = String(text).normalize('NFKC');
  const m = s.match(/[?&]room=([A-Za-z0-9]+)/) ?? s.match(/部屋コード[\s:は]*([A-Za-z0-9]{5})(?![A-Za-z0-9])/);
  return (m ? m[1] : s).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
}
function showCodeBoxes() {
  const v = codeFrom(el('join-code').value); // 変換の途中は欄が全角のまま
  const boxes = [...el('code-boxes').querySelectorAll('span')];
  const focused = document.activeElement === el('join-code');
  boxes.forEach((b, i) => {
    if (b.textContent !== (v[i] ?? '') && v[i] && !lessMotion()) { b.classList.remove('in'); void b.offsetWidth; b.classList.add('in'); }
    b.textContent = v[i] ?? '';
    b.classList.toggle('cur', focused && i === Math.min(v.length, CODE_LEN - 1));
  });
  el('code-boxes').classList.toggle('full', v.length === CODE_LEN);
}
function takeJoinCode() {
  const box = el('join-code');
  const raw = box.value;
  const v = codeFrom(raw);
  if (box.value !== v) box.value = v;
  clearTimeout(joinTimer);
  joinLink = /[?&]room=/.test(raw);
  // もう一方の版の部屋の招待リンクを貼ったら、入らずに知らせる（同じコードの別の部屋になる。2026-12-04 の Codex の点検。アプリ版にウェブ版のリンクを貼ったときも。2027-01-01）
  if (v && otherLink(raw)) { box.value = ''; showCodeBoxes(); appRoomNotice(v); return; }
  showCodeBoxes();
  if (v.length === CODE_LEN) joinTimer = setTimeout(() => { if (el('join-code').value === v && !el('screen-home').hidden && el('join-fold').classList.contains('open')) joinRoom(v, joinLink); }, JOIN_WAIT_MS); // 欄を閉じたら入らない（2026-12-15 の Codex の点検）
}
// 変換の途中に欄を書き換えると字が重なることがあるので、箱に出すだけにして、変換が済んでから整える
el('join-code').addEventListener('input', (e) => { if (e.isComposing) { clearTimeout(joinTimer); showCodeBoxes(); } else takeJoinCode(); });
el('join-code').addEventListener('compositionend', takeJoinCode);
el('join-code').addEventListener('focus', showCodeBoxes);
el('join-code').addEventListener('blur', showCodeBoxes);
el('code-boxes').addEventListener('click', () => el('join-code').focus());
el('btn-open-room').onclick = createOpenRoom;
el('btn-leave').onclick = async () => {
  if (!resultUp) { leave(); return; }
  const s0 = S;
  if (S?.mode === 'online' && !(await askLeave())) return; // 広告を見たあとで「やめる」にならないよう、先に聞く
  if (S !== s0) return; // 聞いている間に部屋を出された
  if (await beforeLeaveResult()) leave(false); // 出ると答えたので、広告の間に次の対局が始まっていても出る
};
el('btn-invite').onclick = invite;
// 部屋コードを押すと写せる（2026-12-08 本人の選択。room.md「UI・UX の28回目」の8）: 部屋の帯の部屋コードを押すと、コードだけをクリップボードへ写す。
// 本人の直し: コードの字は消さず、「コピーしました」をすぐ下に一瞬出す。写せなかった端末では何も出さない（招待の小窓からは今までどおり送れる）
let codeCopiedTimer = 0;
el('btn-code').onclick = async () => {
  if (!S?.code) return;
  try { await navigator.clipboard.writeText(S.code); } catch { return; }
  const tip = el('code-copied');
  tip.hidden = true;
  void tip.offsetWidth;
  tip.hidden = false;
  clearTimeout(codeCopiedTimer);
  codeCopiedTimer = setTimeout(() => { tip.hidden = true; }, 1600);
};
el('btn-room-fold').onclick = () => { if (!S) return; S.roomOpen = roomFolded() ? S.round : null; renderRoomBar(); };
el('btn-howto').onclick = () => {
  const box = el('howto');
  box.hidden = !box.hidden;
  el('btn-howto').setAttribute('aria-expanded', String(!box.hidden));
  if (box.hidden) fitLate(true);
  syncLook();
};
/* ---------- 音量（2026-11-13 便利機能の1回目。本人の決定「音量バーにする」） ---------- */
// 🔊 を押すと小窓が開き、効果音と声の大きさを別々の棒で変えられる（推奨を本人が承認）。小窓に「🔇 消す」も置く。
// Claude の判断: 棒は 0〜100 を10刻み。棒を動かしたら 🔇 は外れる。離したときに、効果音は「ポン」、声は短い言葉で大きさを聞かせる。
// 両方0か 🔇 のときはボタンを 🔇 にする。広告の音（アプリ版）は 🔇 か両方0のときだけ止める。
const soundBtn = el('btn-sound');
const silent = () => isMuted() || (!getVolume('se') && !getVolume('voice'));
// 音の大きさが、絵で分かる（2026-12-08 本人の選択。room.md「UI・UX の28回目」の7）: 大きさ（0〜1）を 0＝無音・1＝小・2＝中・3＝大 の段にする。
// 上のボタンは効果音と声の大きい方の段で 🔈・🔉・🔊（消しているか両方0なら 🔇）、小窓の棒の横のスピーカーの絵は波の本数（消している間は ×）
const volLevel = (v) => (v <= 0 ? 0 : v <= 0.3 ? 1 : v <= 0.6 ? 2 : 3);
const VOL_SPK = '<svg class="vol-spk" viewBox="0 0 48 30" aria-hidden="true"><path d="M3 11h7l9-7v22l-9-7H3z" fill="currentColor"/>'
  + '<path class="wv" d="M24 10q4 5 0 10"/><path class="wv" d="M30 6q8 9 0 18"/><path class="wv" d="M36 2q12 13 0 26"/><path class="x" d="M26 9l12 12M38 9L26 21"/></svg>';
function showSoundBtn() {
  soundBtn.textContent = silent() ? '🔇' : ['🔈', '🔈', '🔉', '🔊'][volLevel(Math.max(getVolume('se'), getVolume('voice')))];
  soundBtn.title = '音の大きさ（' + (isMuted() ? '消しています' : `効果音 ${Math.round(getVolume('se') * 100)}・声 ${Math.round(getVolume('voice') * 100)}`) + '）';
  soundBtn.setAttribute('aria-label', soundBtn.title);
}
function openVolume() {
  closeInvite();
  const pop = document.createElement('div');
  pop.className = 'invite-pop';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', '音の大きさ');
  pop.innerHTML = `<div class="invite-box vol-box">
    <div class="invite-title">音の大きさ</div>
    <label class="vol-row"><span>効果音</span>${VOL_SPK}<input type="range" min="0" max="100" step="10" data-k="se"><b></b></label>
    <label class="vol-row"><span>声</span>${VOL_SPK}<input type="range" min="0" max="100" step="10" data-k="voice"><b></b></label>
  </div>`;
  const mute = makeButton('', () => {
    setMuted(!isMuted());
    sync();
    if (!isMuted()) play('pop');
  }, 'secondary');
  const sync = () => {
    for (const r of pop.querySelectorAll('input[type=range]')) {
      r.value = String(Math.round(getVolume(r.dataset.k) * 100));
      r.nextElementSibling.textContent = r.value;
      r.classList.toggle('off', isMuted());
      const lv = isMuted() ? 0 : volLevel(Number(r.value) / 100);
      const spk = r.previousElementSibling;
      spk.classList.toggle('mute', lv === 0);
      spk.querySelectorAll('.wv').forEach((w, i) => w.classList.toggle('on', i < lv));
    }
    mute.textContent = isMuted() ? '🔊 鳴らす' : '🔇 消す';
    setAdsMuted(silent());
    showSoundBtn();
  };
  for (const r of pop.querySelectorAll('input[type=range]')) {
    r.addEventListener('input', () => {
      if (isMuted()) setMuted(false);
      setVolume(r.dataset.k, Number(r.value) / 100);
      sync();
    });
    r.addEventListener('change', () => {
      if (r.dataset.k === 'se') play('pop');
      else speak(GREET.start, 'vol-test', { cut: true });
    });
  }
  pop.querySelector('.vol-box').append(closeBar(closeInvite, mute));
  pop.addEventListener('click', (e) => { if (e.target === pop) closeInvite(); });
  pop.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeInvite(); });
  document.body.append(pop);
  sync();
  pop.querySelector('input')?.focus();
}
soundBtn.onclick = openVolume;
showSoundBtn();

const begBtn = el('btn-beginner');
function showBeginnerBtn() {
  begBtn.classList.toggle('on', beginner);
  begBtn.title = beginner ? '初心者マーク: オン（押すとオフ）' : '初心者マーク: オフ（押すとオン。いま選べる所を光らせ、名前に 🔰 を付けます）';
  begBtn.setAttribute('aria-label', begBtn.title);
  begBtn.setAttribute('aria-pressed', String(beginner));
}
begBtn.onclick = () => {
  setBeginner(!beginner);
  toast(beginner ? '🔰 初心者マークを付けました（いま選べる所が光ります）' : '初心者マークを外しました');
};
document.body.classList.toggle('beginner', beginner);
showBeginnerBtn();

checkSkin();
onOwnedChange(checkSkin); // 買う色を選んでいたのに買った記録が無い（返金など）と分かったら、いつもの色に戻す
// ダークモードを「端末に合わせる」にしていて端末の明るい・暗いが変わったら、時刻の空気と盤（迷路のように色を読んで描くもの）も描き直す
onSkinChange(() => { updateSky(); if (S && !el('screen-play').hidden) render(); });
initRecords(GAMES);
// 遊んで解放する色に届いたら知らせる
onRecords((before, after) => {
  noteGoal(before, after); // 結果のあとに次に手に入るものまでの帯（2026-12-04）
  for (const sk of newlyUnlocked(before, after)) { markNew('skin'); lateGet({ kind: 'skin', sk, text: `🎨 新しい色「${sk.name}」が使えるようになりました（ホームの「🎨 色」）` }); }
  if (String(before.recent) !== String(after.recent)) homeOld = true; // 「さっき遊んだ」の並びが変わった
  // ホームの札の「まだ遊んでいない」点（2026-12-02）: 遊んだと記録されたゲームの札から点を外す。
  // 2026-12-06 から、はじめて遊んだゲームの点は、ホームへ戻って札が画面に入ったときにはじけて消える（playFresh。遊んだ数の帯も一緒に伸びる）
  playedMemo = null;
  for (const [id, g] of Object.entries(after.games ?? {})) {
    if (!(g?.p > 0)) continue;
    if (!(before.games?.[id]?.p > 0) && GAMES[id]) { freshPlayed.add(id); continue; }
    if (!freshPlayed.has(id)) for (const d of document.querySelectorAll(`:is(#game-list, #game-maybe) .tile[data-id="${CSS.escape(id)}"] .tile-new`)) d.remove();
  }
  // 持ち主でない端末のホームは遊んだゲームの札だけなので、はじめて遊んだゲームが出たら、その列を作り直す（前は読み込み直すまで出なかった。2026-12-15 の Codex の点検）
  if (!canHost() && Object.keys(after.games ?? {}).some((id) => GAMES[id] && after.games[id]?.p > 0 && !(before.games?.[id]?.p > 0))) { const list = el('game-list'); list.innerHTML = ''; playedShelf(list); }
  playFresh(); // ホームが出ているときだけ動く（対局の画面にいる間は、ホームへ戻ったときに showScreen が呼ぶ）
});
initAds({ muted: silent() });
initNative({ games: Object.keys(GAMES).length });
{
  const { games, hwins, cpus } = readRecords();
  const own = Object.entries(games).filter(([id, g]) => GAMES[id] && g.p > 0);
  if (seedMedals({ wins: own.reduce((n, [, g]) => n + g.w, 0), played: own.map(([id]) => id), human: hwins > 0, cpuhard: Object.values(cpus).some((c) => c.hard) })) markNew('rank');
}

showNoAdsBtn(); // 課金の部品があるかは initAds の始めで分かる（買ってあるかは分かりしだい onNoAdsChange で直す）

function startUp() {
  if (early?.bad === 'net') return; // 読み込めないファイルがあった。先に出した小窓の「↻ もう一度」を待つ（'mix' は「全部届いたのに動き出さない」の印。ここまで来たなら動けているので、出してしまった知らせごと引き継ぐ）
  if (earlyHome?.bad === 'net') return; // 招待でない開き方で、style.css が届かなかった（上と同じ）
  if (early) setCalm(isCalm()); // 招待のリンクで来た画面では、calm.js が動いたときに style.css がまだ無いことがあるので、「ひかえめ」の決まりを写し直す
  // 判子・帯・技の名前の字体（style.css の「見出しの字体」）は、出すときに読み始めると1秒の動きに間に合わないので先に読んでおく（style.css が読めてから。無いと空振りする）
  try { for (const [f, t] of [['asobi-fude', '勝ち'], ['asobi-goku', 'ターン']]) document.fonts?.load(`1em ${f}`, t).catch(() => {}); } catch {}
  const startParams = new URL(location.href).searchParams;
  const roomParam = startParams.get('room');
  const appRoom = !IS_APP && roomParam && startParams.get('app') === '1' && /^[A-Za-z0-9]{1,12}$/.test(roomParam) ? roomParam.toUpperCase() : null; // inviteUrl の上
  if (appRoom || !(roomParam && joinRoom(roomParam, true))) {
    setUrlRoom(null);
    showScreen('home');
    openingTitle();
    if (appRoom) appRoomNotice(appRoom);
  }
  early ??= earlyHome; // 招待でない開き方も、ここまで来たら動き出せた（出してしまった知らせがあれば消す）
  takeEarly()?.pop?.remove(); // 引き継がなかったとき（「やめる」を押した・名前を聞かずに入れた）
}
if (early) early.css.then(startUp); else startUp();
