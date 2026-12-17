// スキン（アプリ全体の色。2026-10-22 本人の決定。.claude/rules/room.md の「本人が決めたこと」の「ランキング・スキン」）。色の値は css/style.css の :root[data-skin="…"]。
// - はじめから選べる色・遊んで解放する色（records.js の記録で決める）・アプリ版で買う色（1色ずつの買い切り。ウェブ版には出さない）
// - 選んだ色は localStorage の bg-skin（端末ごと。部屋の人には送らない）。js/skin-early.js（index.html などの頭で読む小さな台本）が、画面を描く前に同じ値を当てる（ちらつかないように）。
//   ダークモード（bg-dark・bg-skin-dark）は下の「ダークモード」の節
// - 買う色を選んでいても、買った記録が iPhone に無いと分かったら（返金など）いつもの色に戻す。聞けるまでは戻さない
// 人ごとの色（--p0〜--p3）は替えない（友だちと「オレンジの方」と話すとき画面ごとに違うと困るため）。

import { IS_APP } from './platform.js';
import { readRecords } from './records.js';
import { owns, ownedChecked, canBuy } from './ads.js';

const KEY = 'bg-skin';
// 買う色の商品の番号（App Store Connect に「非消耗型」で同じ番号を登録する。本人の作業。登録したら変えられない）
export const SKIN_PREFIX = 'io.github.qorigame256.asobiba.skin.';

// kind: free（はじめから）・unlock（遊んで解放。need の数に届いたら）・buy（アプリ版で買う）。sw: 色見本の [地, 差し色]（模様の色は css のまま）
export const SKINS = [
  { id: 'std', name: 'いつもの（橙）', kind: 'free', sw: ['#f7f2e9', '#d9643a'] },
  { id: 'sora', name: '空色', kind: 'free', sw: ['#eef4fb', '#2f7fd0'] },
  { id: 'wakaba', name: '若葉', kind: 'free', sw: ['#eef6ec', '#3c9a5a'] },
  { id: 'sakura', name: '桜', kind: 'free', sw: ['#fbf0f3', '#d9577f'] },
  { id: 'yoru', name: '夜', kind: 'free', dark: true, sw: ['#1d2230', '#5b9cf0'] },
  { id: 'sumi', name: '墨と朱', kind: 'free', dark: true, sw: ['#1f1c1a', '#e0663c'] },
  { id: 'budou', name: 'ぶどう', kind: 'unlock', need: { played: 10 }, sw: ['#f2eff9', '#7d58c8'] },
  { id: 'lemon', name: 'レモン', kind: 'unlock', need: { played: 30 }, sw: ['#fbf7e2', '#b7860f'] },
  { id: 'mono', name: 'モノクロ', kind: 'unlock', need: { hwins: 5 }, sw: ['#f1f1f1', '#333333'] },
  // CPU 図鑑を16体そろえたごほうび（2026-10-22 本人の決定。色の値は Claude の判断）
  { id: 'robo', name: 'ロボ', kind: 'unlock', need: { cpus: 16 }, sw: ['#e9edf2', '#4a6d8c'] },
  { id: 'kin', name: '金', kind: 'buy', sw: ['#fbf6e8', '#a87b1f'] },
  { id: 'yuyake', name: '夕焼け', kind: 'buy', sw: ['linear-gradient(170deg,#ffe3c9,#f6d3e4 55%,#ddd4f3)', '#e0603f'] },
  { id: 'hoshi', name: '星空', kind: 'buy', dark: true, sw: ['linear-gradient(#141a3a,#2a2457)', '#f2c14e'] },
  { id: 'matcha', name: '抹茶', kind: 'buy', sw: ['#e6eddc', '#5d7a32'] },
  { id: 'umi', name: '海', kind: 'buy', sw: ['linear-gradient(180deg,#e3f7fb,#bfe3f2)', '#1690a8'] },
  { id: 'mokume', name: '木目', kind: 'buy', sw: ['repeating-linear-gradient(92deg,#e7d2b0 0 14px,#e2cba6 14px 22px,#ead7b7 22px 37px)', '#8a5a2b'] },
];
const byId = (id) => SKINS.find((s) => s.id === id);
export const productOf = (s) => SKIN_PREFIX + s.id;

// 選べる色の一覧に出すか（買う色はアプリ版で課金の部品があるときだけ）
export const shownSkins = () => SKINS.filter((s) => s.kind !== 'buy' || (IS_APP && canBuy()));

// 解放の条件の文字と、届いたか。now・max・unit は、色の小窓の帯と「7/10局」の数（2026-12-07。main.js の openSkins）
export function needText(s, rec = readRecords()) {
  // （いま 0局）の中で折り返さないよう、すき間と数字のあとをつなぐ（2026-11-17 見た目の点検。「0」と「局）」が別の行に分かれていた）
  if (s.need?.played) return { ok: rec.played >= s.need.played, now: Math.min(rec.played, s.need.played), max: s.need.played, unit: '局', text: `遊んだ対局 ${s.need.played}局（いま\u00a0${Math.min(rec.played, s.need.played)}\u2060局）` };
  if (s.need?.hwins) return { ok: rec.hwins >= s.need.hwins, now: Math.min(rec.hwins, s.need.hwins), max: s.need.hwins, unit: '勝', text: `人がいた対局で ${s.need.hwins}勝（いま\u00a0${Math.min(rec.hwins, s.need.hwins)}\u2060勝）` };
  if (s.need?.cpus) {
    const got = Object.keys(rec.cpus ?? {}).length;
    return { ok: got >= s.need.cpus, now: Math.min(got, s.need.cpus), max: s.need.cpus, unit: '体', text: `CPU 図鑑を ${s.need.cpus}体そろえる（いま\u00a0${Math.min(got, s.need.cpus)}\u2060体）` };
  }
  return { ok: true, text: '' };
}

// いま使えるか
export function usable(s, rec) {
  if (!s) return false;
  if (s.kind === 'free') return true;
  if (s.kind === 'unlock') return needText(s, rec).ok;
  return IS_APP && owns(productOf(s));
}

// 書いた値はこの画面の間だけ手元にも持つ（端末に覚えられない環境でも、選んだ色がその場で当たるように。2026-12-02 の Codex の点検。
// 前は保存先から読み直して当てていたので、書けないと古い色のままだった）
const mem = new Map();
function read(k) { if (mem.has(k)) return mem.get(k); try { return localStorage.getItem(k); } catch { return null; } }
function write(k, v) { mem.set(k, v); try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* 覚えられなくても、いまの画面だけ替える */ } }
const stored = () => read(KEY);

// いつもの色（ダークモードで暗くしていないときの色）
export function currentSkin() {
  const s = byId(stored());
  return s ?? SKINS[0];
}

// ダークモード（2026-12-02 本人の決定。.claude/rules/room.md の「ダークモード」）: オフ・オン・端末に合わせる の3つで、最初はオフ。
// 暗くしている間は「暗いときの色」（暗い色の組 = dark: true の中から選ぶ。最初は夜）を当て、いつもの色（bg-skin）はそのまま覚えておく。
// - 形は localStorage の bg-dark（'on'・'auto'。無ければオフ）、暗いときの色は bg-skin-dark。js/skin-early.js（index.html などの頭で読む小さな台本）も同じ決め方で当てる（変えるなら両方）
// - 端末に合わせるときは、端末の明るい・暗いの設定が変わったらすぐ当て直し、onSkinChange に渡した関数を呼ぶ
const DARK_KEY = 'bg-dark';
const DARK_SKIN_KEY = 'bg-skin-dark';
const DARK_DEF = 'yoru';
export const DARK_MODES = [['off', 'オフ'], ['on', 'オン'], ['auto', '端末に合わせる']];
export const darkSkins = () => shownSkins().filter((s) => s.dark);
export function darkMode() {
  const m = read(DARK_KEY);
  return m === 'on' || m === 'auto' ? m : 'off';
}
const darkQuery = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null);
export const darkNow = () => darkMode() === 'on' || (darkMode() === 'auto' && !!darkQuery()?.matches);
export function currentDarkSkin() {
  const s = byId(read(DARK_SKIN_KEY));
  return s?.dark ? s : byId(DARK_DEF);
}
// いま画面に当たっている色
export const shownSkin = () => (darkNow() ? currentDarkSkin() : currentSkin());
const refresh = () => apply(shownSkin());

export function setDarkMode(m) {
  if (!DARK_MODES.some(([v]) => v === m)) return;
  write(DARK_KEY, m === 'off' ? null : m);
  refresh();
}
export function setDarkSkin(id) {
  const s = byId(id);
  if (!s?.dark || !usable(s)) return false;
  write(DARK_SKIN_KEY, s.id);
  refresh();
  return true;
}

const changeFns = [];
export const onSkinChange = (fn) => { changeFns.push(fn); };
// 端末の設定が変わった知らせ（change）に加え、画面に戻ったときにも見直す（裏に回っている間は知らせが来ないことがあるため。
// iPhone では設定を変えに行くとアプリが裏に回る）。当たっている色と違うときだけ当て直す
const darkMq = darkQuery(); // 覚えておく（知らせを受ける相手を手放さない）
function followDevice() {
  if (darkMode() !== 'auto') return;
  const want = shownSkin().id;
  if ((document.documentElement.dataset.skin ?? 'std') === want) return;
  refresh();
  for (const fn of changeFns) fn();
}
darkMq?.addEventListener?.('change', followDevice);
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') followDevice(); });

function apply(s) {
  if (s.id === 'std') delete document.documentElement.dataset.skin;
  else document.documentElement.dataset.skin = s.id;
  // ブラウザの上の帯の色（ホーム画面に追加したとき）も地の色にそろえる
  const meta = document.querySelector('meta[name="theme-color"]');
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (meta && bg) meta.setAttribute('content', bg);
}

export function setSkin(id) {
  const s = byId(id);
  if (!usable(s)) return false;
  write(KEY, s.id);
  refresh(); // ダークモードで暗くしている間は、いつもの色を覚えるだけで画面は暗いまま
  return true;
}

// 起動のときと、買ってあるものが分かったとき。使えない色（解放の条件に届いていない・買っていない）を選んでいたら、いつもの色（暗いときの色なら夜）に戻す。
// 買う色は、iPhone に聞けるまで（ownedChecked）は戻さない（起動のたびに一瞬いつもの色になるのを避ける）
export function checkSkin() {
  const lost = (s) => !(s.kind === 'buy' && IS_APP && !ownedChecked()) && !usable(s);
  if (lost(currentSkin())) write(KEY, null);
  if (lost(currentDarkSkin())) write(DARK_SKIN_KEY, null);
  refresh();
}

// 記録が増えて新しく使えるようになった色（遊んで解放の分）
export function newlyUnlocked(before, after) {
  return SKINS.filter((s) => s.kind === 'unlock' && !needText(s, before).ok && needText(s, after).ok);
}
