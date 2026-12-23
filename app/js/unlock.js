// 日替わりの遊びと、それを開ける仕組み（App Store 版だけ。2026-12-04 本人の決定。.claude/rules/appstore.md の「日替わりの遊びと解放」）。ウェブ版はいつも全部開いている。
// - 今日の組: アプリ版の遊びを7組に分け、1日1組（月曜が1つ目）。組は仲間（CATEGORIES）がまんべんなく入るように、仲間ごとに混ぜた並びを7組へ順に配る。
//   組み分けは週（その週の月曜の日付）を種にして毎週まぜ直す。日付は端末の時計（サーバーが無いので、iPhone の日付を変えれば別の日の組が出せてしまう）。
// - 広告で開けた遊び: リワード広告を1回見ると、まだ開いていない遊びからランダムに AD_OPEN（5）つ。その日の0時まで。1日 AD_MAX（3）回まで。
// - 券で選んだ遊び: 「好きな5本を選べる券」（ads.js の PICK5_ID）を買った人が、閉じた遊びの小窓で1本ずつ選ぶ（PICK_MAX 本まで。選び直しはできない）。
//   Apple の記録には「どれを選んだか」が残らないので端末にだけ覚える（入れ直すと選び直し。本人に伝えたうえで決まった）。
// - 全部の遊び（ALL_GAMES_ID）か、セット（SET_ID）を買ってあれば全部開いている。
// 部屋で遊べるのはホストが開けている遊びだけ（ホストが state の open で自分の開いている一覧を送る。main.js の roomOpen）。
// Claude の判断: 広告で開ける5つは、今日の組・券で選んだ遊び・前に広告で開けた遊びを除いたものから選ぶ（残りが5つに満たなければ残り全部）。
//   覚えるのは端末の保存（bg-open-ad: { d: 日付, ids, n: 見た回数 } と bg-picks: 選んだ遊びの id）。日付が替わったら bg-open-ad は読まない。

import { IS_APP } from './platform.js';
import { CATEGORIES } from './games/index.js';
import { mulberry32, shuffle } from './games/util.js';
import { owns, ownedChecked, ALL_GAMES_ID, SET_ID, PICK5_ID } from './ads.js';

export const GROUPS = 7;
export const AD_OPEN = 5;
export const AD_MAX = 3;
export const PICK_MAX = 5;
const AD_KEY = 'bg-open-ad';
const PICK_KEY = 'bg-picks';
export const WEEKDAYS = ['月', '火', '水', '木', '金', '土', '日'];

let gate = IS_APP; // 閉じる仕組みを使うか（自動確認だけが _test.setGate で替える）
let store = typeof localStorage !== 'undefined' ? localStorage : null;
const watchers = new Set();

const pad = (n) => String(n).padStart(2, '0');
// 端末の時計の日付（'2026-12-04'）
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// 月曜を0とした曜日
export const weekday = (d) => (d.getDay() + 6) % 7;
// その週の月曜の日付（組み分けの種）
export const weekKey = (d) => dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - weekday(d)));
function hash(s) {
  let h = 2166136261;
  for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// その週の7組。cats = 仲間ごとの遊びの id の配列の配列。どの組の数も、どの仲間の数も、組どうしで1つまでしか違わない
export function weekGroups(week, cats) {
  const rng = mulberry32(hash(`asobiba-week:${week}`));
  const groups = Array.from({ length: GROUPS }, () => []);
  let k = Math.floor(rng() * GROUPS);
  for (const ids of cats) {
    for (const id of shuffle(ids, rng)) {
      groups[k].push(id);
      k = (k + 1) % GROUPS;
    }
  }
  return groups;
}
const appCats = () => CATEGORIES.map((c) => c.ids);
export const appIds = () => appCats().flat();
let memo = null;
function groupsOf(now) {
  const w = weekKey(now);
  if (memo?.w !== w) memo = { w, groups: weekGroups(w, appCats()) };
  return memo.groups;
}
// 今日の組
export const todayGames = (now = new Date()) => groupsOf(now)[weekday(now)];
// その遊びが今週の何曜日の組か（月曜を0。どの組にも無ければ -1）。お休みの遊びの小窓の曜日の丸（main.js の lockedActions）
export const dayIndexOf = (id, now = new Date()) => groupsOf(now).findIndex((ids) => ids.includes(id));
// その遊びが今週あと何曜日に来るか（来ない＝今週はもう来ないか今日なら null）
export function nextDayOf(id, now = new Date()) {
  const g = groupsOf(now).findIndex((ids) => ids.includes(id));
  return g > weekday(now) ? WEEKDAYS[g] : null;
}

const read = (k) => { try { return JSON.parse(store?.getItem(k)); } catch { return null; } };
const write = (k, v) => { try { store?.setItem(k, JSON.stringify(v)); } catch { /* 覚えられなくても今は開いている */ } };
const known = (ids) => (Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && appIds().includes(id)) : []);

function adState(now) {
  const v = read(AD_KEY);
  return v && v.d === dayKey(now) ? { d: v.d, ids: known(v.ids), n: Number.isInteger(v.n) ? v.n : 0 } : { d: dayKey(now), ids: [], n: 0 };
}
// 今日、広告で開けた遊び
export const adOpened = (now = new Date()) => adState(now).ids;
// 今日あと何回、広告で開けられるか
export const adLeft = (now = new Date()) => Math.max(0, AD_MAX - adState(now).n);
// 広告を見終わったときに呼ぶ。開けた遊びの id を返す（もう開けられないときは空）
export function addAdOpen(now = new Date(), rand = Math.random) {
  const st = adState(now);
  if (st.n >= AD_MAX) return [];
  const got = shuffle(appIds().filter((id) => !isOpen(id, now)), rand).slice(0, AD_OPEN);
  write(AD_KEY, { d: st.d, ids: [...st.ids, ...got], n: st.n + 1 });
  changed();
  return got;
}

// 券で選んだ遊び。券が返金されたら閉じる（選んだ記録は消さないので、買い直すと同じ遊びが戻る）。iPhone に聞けるまでは開けておく（買う色と同じ。skin.js）
export const picks = () => (owns(PICK5_ID) || !ownedChecked() ? known(read(PICK_KEY)).slice(0, PICK_MAX) : []);
// 券であと何本選べるか（券を買っていなければ0）
export const pickLeft = () => (owns(PICK5_ID) ? Math.max(0, PICK_MAX - picks().length) : 0);
export function addPick(id) {
  if (pickLeft() <= 0 || !appIds().includes(id) || picks().includes(id)) return false;
  write(PICK_KEY, [...picks(), id]);
  changed();
  return true;
}

// 全部開いているか（ウェブ版・全部の遊びかセットを買ってある）
export const allOpen = () => !gate || owns(ALL_GAMES_ID) || owns(SET_ID);
// 閉じる仕組みが効いているか（ホームに「今日の遊び」を出すか）
export const gated = () => !allOpen();
export function isOpen(id, now = new Date()) {
  if (allOpen()) return true;
  return todayGames(now).includes(id) || adOpened(now).includes(id) || picks().includes(id);
}
// 部屋の state で送る、自分の開いている遊びの一覧（全部開いていれば null）
export const openList = (now = new Date()) => (allOpen() ? null : appIds().filter((id) => isOpen(id, now)));

// 開いている遊びが変わったとき（広告・券・買った・日付が替わった）に呼ぶ
export function onOpenChange(fn) { watchers.add(fn); }
export function changed() { watchers.forEach((fn) => fn()); }
// 日付が替わったら知らせる（0時を少し過ぎたところで1回ずつ）
// 裏から戻ったときも日付を見直す（端末の時計を進めて戻ると、予約した待ち時間のままでは知らせが遅れ、ホームの「今日の遊び」が前の曜日のままになる。2026-12-08 の Codex の点検）
if (gate && typeof setTimeout !== 'undefined') {
  let lastDay = dayKey(new Date());
  let timer = 0;
  const tick = () => {
    clearTimeout(timer);
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
    timer = setTimeout(() => { lastDay = dayKey(new Date()); changed(); tick(); }, Math.min(next - now, 2 ** 31 - 1));
  };
  tick();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      tick(); // 次の0時の予約も、戻った時刻から数え直す（端末の時計が変わっていると、前の予約の待ち時間のままだった。2026-12-15 の Codex の点検）
      if (dayKey(new Date()) === lastDay) return;
      lastDay = dayKey(new Date());
      changed();
    });
  }
}

// 自動確認（tools/test-logic.mjs）だけが使う: 閉じる仕組みを付け外しし、端末の保存の代わりを置く
export const _test = {
  setGate(on) { gate = !!on; },
  setStore(s) { store = s; },
};
