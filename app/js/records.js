// 自分の記録とランキング（2026-10-22 本人の決定。.claude/rules/room.md の「本人が決めたこと」の「ランキング・スキン」）。
// 端末ごとに localStorage の bg-records に覚える（部屋の人には送らない。アプリ版は Game Center へだけ送る）。
// - 遊んだ対局（played）: 対局者として決着を見た対局の数（同じ画面の対局も・CPU 相手も）。色の解放に使う
// - 人がいた対局の勝ち（hwins）: オンラインで、自分のほかに人が1人以上いた対局で勝った数。ランキングと色の解放に使う
// - 自己ベスト（best）: ゲームの record があるもの（ヨット・玉入れ・弾幕回避・記憶リレー・ブラックジャック）。詳細設定の組み合わせ（record.keys）ごとに、いちばん大きい数字。
//   オンラインで自分の席の分だけ（同じ画面の対局は、どの席が自分か分からないので入れない）
// Game Center のランキングは「勝った回数」と、record.gc の設定ごとの自己ベスト（ほかの設定が最初の値の対局だけ。本人の決定）。
// 番号は LB_PREFIX ＋ ゲーム ＋ gc の設定（App Store Connect に同じ番号で、「いちばん大きい数字を残す」形で登録する。本人の作業。登録したら変えられない）。
//   2026-12-03（UI・UX の21回目）から、更新したときの前の数字と日付（pv・pd）も残す（ランキングに伸びた分を出す）
// - CPU 図鑑（cpus。2026-10-22 本人の決定）: オンラインで対局者として勝った対局にいた CPU（いっしょに勝った CPU は除く）の名前 → { n: 倒した回数, hard: 強さ「つよい」で倒したことがあるか }。
//   2026-12-03（UI・UX の21回目）から、倒したゲームの id（g。新しい順に CPU_GAMES_MAX 個）と、はじめて倒した日（d）も残す（図鑑の札の裏に出す）
//   部屋を出た人の代わりに打った CPU は入らない（席は人のまま）。名前は main.js の CPU_NAMES
// - ゲームごとの成績（games。2026-10-22 の27回目の案）: ゲームの id → { p: 遊んだ対局（played と同じ数え方）, w: 勝った対局（オンラインで自分が勝ったもの。CPU だけが相手でも数える） }。
//   ランキングの画面に出すだけ（Game Center には送らない）。同じ画面の対局は、どの席が自分か分からないので p にだけ数える
// - 最近遊んだゲーム（recent。2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 対局者として決着を見たゲームの id を新しい順に RECENT_MAX 個。ホームの「さっき遊んだ」の列に出す
// - 遊んだ日（days。2026-12-04 の UI・UX の23回目）: 端末の日付 → その日に played に数えた対局の数。ランキングの「遊んだ日」の暦に出す
// エアホッケー・紙相撲は結果が main.js を通らないので、決着のたびに main.js の noteLiveOver へ知らせて played・hwins・games・recent・days にだけ数える（2026-11-19 本人の決定）。

import { reportScores, onGcSignedIn } from './native.js';

const KEY = 'bg-records';
const RECENT_MAX = 5;
const CPU_GAMES_MAX = 8; // CPU 図鑑の裏に出す倒したゲームの数（新しく倒したものを先に）
const DAYS_MAX = 120; // 遊んだ日の暦（ランキング）に残す日数（暦に出すのは5週）
const dayOf = (d) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : '');
// 端末の時刻の日付（2026-12-03 まで自己ベストの d は世界標準時の日付で、日本の朝9時前は前の日になっていた。日付を画面に出すようにしたので直した）
const today = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
export const LB_PREFIX = 'io.github.qorigame256.asobiba.lb.';
export const WINS_LB = LB_PREFIX + 'wins';

function load() {
  let a = null;
  try { a = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* 壊れていたら0から */ }
  const best = {};
  if (a?.best && typeof a.best === 'object') {
    for (const [k, v] of Object.entries(a.best)) {
      if (typeof k !== 'string' || !Number.isInteger(v?.v)) continue;
      best[k] = { v: v.v, d: dayOf(v.d) };
      if (Number.isInteger(v.pv)) Object.assign(best[k], { pv: v.pv, pd: dayOf(v.pd) }); // 前の記録（2026-12-03 から取る）
    }
  }
  const cpus = {};
  if (a?.cpus && typeof a.cpus === 'object') {
    for (const [k, v] of Object.entries(a.cpus)) {
      if (typeof k !== 'string' || !Number.isInteger(v?.n) || v.n <= 0) continue;
      cpus[k] = { n: v.n, hard: v.hard === true };
      // 倒したゲームとはじめて倒した日（2026-12-03 から取る。それより前に倒した CPU には無い）
      if (Array.isArray(v.g)) cpus[k].g = [...new Set(v.g.filter((x) => typeof x === 'string'))].slice(0, CPU_GAMES_MAX);
      if (dayOf(v.d)) cpus[k].d = dayOf(v.d);
    }
  }
  const seen = Array.isArray(a?.seen) ? a.seen.filter((x) => typeof x === 'string').slice(-20) : []; // 数えた対局（描き直しで2回数えない）
  const games = {};
  if (a?.games && typeof a.games === 'object') {
    for (const [k, v] of Object.entries(a.games)) {
      if (typeof k === 'string' && Number.isInteger(v?.p) && v.p > 0) games[k] = { p: v.p, w: Number.isInteger(v.w) && v.w >= 0 ? Math.min(v.w, v.p) : 0 };
    }
  }
  const days = {};
  if (a?.days && typeof a.days === 'object') {
    for (const [k, v] of Object.entries(a.days)) if (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(k) && Number.isInteger(v) && v > 0) days[k] = v;
  }
  return {
    cpus,
    games,
    days,
    played: Number.isInteger(a?.played) ? a.played : 0,
    hwins: Number.isInteger(a?.hwins) ? a.hwins : 0,
    best,
    recent: Array.isArray(a?.recent) ? [...new Set(a.recent.filter((x) => typeof x === 'string'))].slice(0, RECENT_MAX) : [],
    seen,
    // 数えた対局ごとに、勝ちに数えたか（w: ゲームごとの勝ち・h: 人がいた対局の勝ち）。決着があとで直る毎フレーム動くゲーム（revise）だけが見る
    won: Object.fromEntries(Object.entries(a?.won && typeof a.won === 'object' ? a.won : {}).filter(([k, v]) => seen.includes(k) && v && typeof v === 'object').map(([k, v]) => [k, { w: v.w === 1 ? 1 : 0, h: v.h === 1 ? 1 : 0 }])),
  };
}
function save(a) {
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* 覚えられなくても遊べる */ }
}
export const readRecords = load;
export const recentGames = () => load().recent; // ホームの「さっき遊んだ」（新しい順）

const val = (v) => (v === true ? 'on' : v === false ? 'off' : String(v));
const normOf = (rec, rules) => (rec.norm ? rec.norm(rules) : rules);
const defsOf = (game) => Object.fromEntries((game.settings ?? []).map((x) => [x.key, x.def]));

// 記録を分ける鍵（ゲーム＋詳細設定の組み合わせ）。rules は main.js の rulesOf で整えた値
// record.late: あとから keys に足した設定。最初の値のときは鍵に入れない（足す前に取った自己ベストと同じ鍵のままにする。2026-12-03 の Codex の点検。弾幕回避の turret）
export function recordKey(game, rules) {
  const rec = game.record;
  const r = normOf(rec, rules);
  const def = defsOf(game);
  const keys = rec.keys.filter((k) => !(rec.late?.includes(k) && val(r[k]) === val(def[k])));
  return [game.id, ...keys.map((k) => `${k}=${val(r[k])}`)].join('|');
}

// Game Center のランキングの番号。gc に入っていない設定が最初の値でなければ null（送らない）
export function boardId(game, rules) {
  const rec = game.record;
  const r = normOf(rec, rules);
  const def = defsOf(game);
  if (rec.keys.some((k) => !rec.gc.includes(k) && r[k] !== def[k])) return null;
  return LB_PREFIX + [game.id, ...rec.gc.map((k) => k + val(r[k]))].join('.');
}

// 鍵（recordKey）から、最初の設定と違う所を「短い版: あり・60秒」のような文字にする。全部最初なら「最初の設定」
export function rulesText(game, key) {
  const parts = [];
  for (const kv of key.split('|').slice(1)) {
    const [k, v] = kv.split('=');
    const x = game.settings?.find((s) => s.key === k);
    if (!x || val(x.def) === v) continue;
    const choice = x.choices?.find(([c]) => val(c) === v);
    parts.push(choice ? `${x.label}: ${choice[1]}` : `${x.label}: ${v === 'on' ? 'あり' : 'なし'}`);
  }
  return parts.length ? parts.join('・') : '最初の設定';
}

// Game Center のランキングの一覧（ランキングの画面で選ぶ）。[{ id, label }]
export function allBoards(games) {
  const list = [{ id: WINS_LB, label: '🏆 人がいた対局で勝った回数' }];
  for (const game of Object.values(games)) {
    const rec = game.record;
    if (!rec) continue;
    let combos = [{}];
    for (const k of rec.gc) {
      const x = game.settings.find((s) => s.key === k);
      const vs = x.choices ? x.choices.map(([c]) => c) : [false, true];
      combos = combos.flatMap((c) => vs.map((v) => ({ ...c, [k]: v })));
    }
    for (const c of combos) {
      const rules = { ...defsOf(game), ...c };
      const id = boardId(game, rules);
      if (!id || list.some((b) => b.id === id)) continue;
      const t = rulesText(game, recordKey(game, rules));
      list.push({ id, gameId: game.id, label: `${game.icon ?? ''} ${game.name}（${rec.label}）${t === '最初の設定' ? '' : '・' + t}`.trim() });
    }
  }
  return list;
}

const watchers = new Set();
// 記録が変わったときに呼ぶ（色の解放の知らせのため）。fn(前の記録, 今の記録)
export function onRecords(fn) { watchers.add(fn); }

// 対局者として決着を見た。key は対局ごとに1つ（同じ対局を2回数えない）。
// won: 自分が勝った・withHuman: 自分のほかに人がいた（オンライン）・best: { game, rules, value }（自己ベストを取るゲームの、自分の席の数字）
// beat: 倒した CPU の名前の一覧・hard: 強さ「つよい」の対局か（CPU 図鑑）・gameId: ゲームの id（ゲームごとの成績）
// revise: 同じ対局がもう数えてあれば、遊んだ数はそのままで勝ちの数だけ今の結果に直す（エアホッケーの延長で決着が取り消され、あとで勝ちが変わったとき。
//   2026-11-20 の Codex の点検。本人の承認。前は最初の決着の負けのまま直らなかった）。毎フレーム動くゲーム（main.js の noteLiveOver）だけが付ける
// 新しい自己ベストなら isNew、初めて倒した CPU の名前を fresh で返す
export function noteGame(key, { won, withHuman, best, beat = [], hard = false, gameId = null, revise = false }) {
  const before = load();
  const res = { w: won ? 1 : 0, h: won && withHuman ? 1 : 0 };
  if (before.seen.includes(key)) {
    const prev = before.won[key];
    if (!revise || !prev || (prev.w === res.w && prev.h === res.h)) return { isNew: false, fresh: [] };
    const a = { ...before, games: { ...before.games }, won: { ...before.won, [key]: res } };
    const g = typeof gameId === 'string' ? a.games[gameId] : null;
    if (g) a.games[gameId] = { p: g.p, w: Math.max(0, Math.min(g.p, g.w + res.w - prev.w)) };
    a.hwins = Math.max(0, a.hwins + res.h - prev.h);
    save(a);
    if (a.hwins > before.hwins) reportScores([{ id: WINS_LB, value: a.hwins }]);
    watchers.forEach((fn) => fn(before, a));
    return { isNew: false, fresh: [] };
  }
  const seen = [...before.seen, key].slice(-20);
  const a = { ...before, best: { ...before.best }, cpus: { ...before.cpus }, games: { ...before.games }, seen, won: Object.fromEntries([...Object.entries(before.won), [key, res]].filter(([k]) => seen.includes(k))) };
  if (typeof gameId === 'string') {
    a.recent = [gameId, ...a.recent.filter((x) => x !== gameId)].slice(0, RECENT_MAX);
    const g = a.games[gameId];
    a.games[gameId] = { p: (g?.p ?? 0) + 1, w: (g?.w ?? 0) + (won ? 1 : 0) };
  }
  const fresh = [];
  for (const name of new Set(beat)) {
    const c = a.cpus[name];
    if (!c) fresh.push(name);
    a.cpus[name] = { n: (c?.n ?? 0) + 1, hard: !!c?.hard || hard };
    const g = typeof gameId === 'string' ? [gameId, ...(c?.g ?? []).filter((x) => x !== gameId)].slice(0, CPU_GAMES_MAX) : c?.g;
    if (g) a.cpus[name].g = g;
    const d = c ? c.d : today(); // はじめて倒した日は、2026-12-03 より前から図鑑にいた CPU には付けない（その日ではないため）
    if (d) a.cpus[name].d = d;
  }
  a.played++;
  // 遊んだ日（2026-12-04 から取る）: 日付 → その日に数えた対局の数。新しい DAYS_MAX 日分だけ残す
  const day = today();
  a.days = Object.fromEntries(Object.entries({ ...before.days, [day]: (before.days[day] ?? 0) + 1 }).sort(([x], [y]) => (x < y ? 1 : -1)).slice(0, DAYS_MAX));
  if (won && withHuman) a.hwins++;
  let isNew = false;
  const out = [];
  if (best && Number.isInteger(best.value)) {
    const k = recordKey(best.game, best.rules);
    if (!a.best[k] || best.value > a.best[k].v) {
      const old = a.best[k];
      isNew = !!old; // 初めての記録は「自己ベスト更新」と言わない
      a.best[k] = { v: best.value, d: today(), ...(old ? { pv: old.v, pd: old.d } : {}) }; // 前の記録（ランキングに伸びた分を出す。2026-12-03）
    }
    const id = boardId(best.game, best.rules);
    if (id) out.push({ id, value: a.best[k].v });
  }
  if (a.hwins !== before.hwins) out.push({ id: WINS_LB, value: a.hwins });
  save(a);
  if (out.length) reportScores(out);
  watchers.forEach((fn) => fn(before, a));
  return { isNew, fresh };
}

// Game Center にログインできたら、いままでの記録をまとめて送る（Game Center はいちばん大きい数字を残すので、何度送ってもよい）
export function initRecords(games) {
  onGcSignedIn(() => {
    const a = load();
    const out = [{ id: WINS_LB, value: a.hwins }];
    for (const [k, b] of Object.entries(a.best)) {
      const [gameId, ...kvs] = k.split('|');
      const game = games[gameId];
      if (!game?.record) continue;
      const rules = { ...defsOf(game) };
      for (const kv of kvs) {
        const [kk, v] = kv.split('=');
        const x = game.settings.find((s) => s.key === kk);
        if (!x) continue;
        const c = x.choices ? x.choices.find(([cv]) => val(cv) === v)?.[0] : v === 'on';
        if (c !== undefined) rules[kk] = c;
      }
      const id = boardId(game, rules);
      if (id) out.push({ id, value: b.v });
    }
    reportScores(out);
  });
}
