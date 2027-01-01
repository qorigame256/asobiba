// tools/play-shot.mjs（1人と CPU）と tools/play-two.mjs（人が2人）が共に使う部品。単独では動かさない。
// ゲームの一覧と詳細設定・持ち主の印・確認用サーバーの起こし方を1か所に置く（2026-11-19。play-two.mjs を足したときに play-shot.mjs から分けた）。

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function fail(msg) { console.error(msg); process.exit(1); }

// ---------- 隣のフォルダの共通の道具（Claudeの使い道/tools/）の場所 ----------
// 本体のフォルダの1つ上にあるが、作業用コピー（.claude/worktrees/<名前>/）からは1つ上に無いので、上へ順にさかのぼって探す
// （2027-01-01。台本ごとに1つ上と決め打ちしていて、作業用コピーで直すたびに場所だけ書き換えた写しを作っていた）。
// 環境変数 HEADLESS_SHOT_MODULES（playwright-core の入った node_modules）・HEADLESS_SHOT（headless-shot.js）があれば先に見る。
// 壊す確認の計画（tools/break-plans/）は一時フォルダの写しで流すので、この2つで {root}/../ を指している。作業用コピーから流すとそこにも無いので、指した場所からもさかのぼる。
const upTo = (from) => {
  for (let d = path.resolve(from); ; d = path.dirname(d)) {
    const t = path.join(d, 'Claudeの使い道', 'tools');
    if (fs.existsSync(t)) return t;
    if (path.dirname(d) === d) return null;
  }
};
const SHARED_TOOLS = [ROOT, process.env.HEADLESS_SHOT_MODULES, process.env.HEADLESS_SHOT].filter(Boolean).map(upTo).find(Boolean) ?? path.resolve(ROOT, '..', 'Claudeの使い道', 'tools');
export const sharedTool = (...names) => path.join(SHARED_TOOLS, ...names);
export const modDirs = [process.env.HEADLESS_SHOT_MODULES, sharedTool('screen-check', 'node_modules')].filter(Boolean);
export const HS = [process.env.HEADLESS_SHOT, sharedTool('headless-shot.js')].filter(Boolean).find((f) => fs.existsSync(f)) ?? sharedTool('headless-shot.js');

// ---------- ゲームと詳細設定 ----------
export const { GAMES } = await import(pathToFileURL(path.join(ROOT, 'app', 'js', 'games', 'index.js')).href);
export const findGame = (word) => {
  if (GAMES[word]) return word;
  const byName = Object.keys(GAMES).filter((id) => GAMES[id].name === word);
  if (byName.length === 1) return byName[0];
  const near = Object.keys(GAMES).filter((id) => id.includes(word) || String(GAMES[id].name).includes(word));
  fail(`ゲームが見つかりません: ${word}${near.length ? `\n近いもの: ${near.map((id) => `${id}（${GAMES[id].name}）`).join('・')}` : '\n一覧は node tools/play-shot.mjs --list'}`);
};
export const showSettings = (id) => {
  const g = GAMES[id];
  console.log(`${id}（${g.name}）`);
  for (const x of g.settings ?? []) {
    const vals = x.choices ? x.choices.map(([v, n]) => `${JSON.stringify(v)}＝${n}`).join(' / ') : 'true / false';
    console.log(`  --rule ${x.key}=…  ${x.label}（最初は ${JSON.stringify(x.def)}）: ${vals}`);
  }
  if (!g.settings?.length) console.log('  詳細設定はありません');
};

// --rule 鍵=値 の一覧を、待合室の詳細設定を変える操作（{ eval: ページの中で動かす式, as: 'rule_鍵' }）の一覧に直す。
// 鍵か値が違えば、そのゲームの詳細設定の一覧を出して止まる
const parseValue = (s) => (s === 'true' ? true : s === 'false' ? false : /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s);
export const ruleEvals = (gameId, pairs) => pairs.map((pair) => {
  const game = GAMES[gameId];
  const eq = pair.indexOf('=');
  if (eq < 1) fail(`--rule は 鍵=値 で書きます: ${pair}`);
  const key = pair.slice(0, eq); const raw = pair.slice(eq + 1);
  const x = (game.settings ?? []).find((s) => s.key === key);
  if (!x) { showSettings(gameId); fail(`${game.name} に詳細設定「${key}」はありません`); }
  let want;
  if (x.choices) {
    const idx = x.choices.findIndex(([v]) => v === parseValue(raw) || String(v) === raw);
    if (idx < 0) { showSettings(gameId); fail(`${x.label}（${key}）に「${raw}」はありません`); }
    want = { idx, flag: x.choices[idx][1] === 'あり' };
  } else {
    const v = parseValue(raw);
    if (typeof v !== 'boolean') fail(`${x.label}（${key}）は true か false です: ${raw}`);
    want = { on: v, flag: v };
  }
  // 待合室は設定を1つ変えるたびに描き直すので、毎回 欄を探し直す。見つからなければ例外にして、そこで止める
  const js = `(() => {
    const det = [...document.querySelectorAll('#board details.lobby-rules')].find((d) => (d.querySelector('summary')?.textContent ?? '').startsWith('詳細設定'));
    if (!det) throw new Error('待合室に詳細設定が無い');
    // 行は data-rule に鍵。選ぶ部品は、あり／なしのスイッチ（role="switch"）・札の列（.rule-opt の data-i）・選ぶ欄（select）のどれか（2026-12-07。main.js の rulesPanel）。
    // あり／なしが3つ以上あるゲームでは、行でなく押す札（.flag の data-rule。2026-12-28。main.js の ruleFlags）
    const flag = det.querySelector('.flag[data-rule=' + ${JSON.stringify(JSON.stringify(key))} + ']');
    if (flag) { const on = flag.getAttribute('aria-checked') === 'true'; if (on !== ${JSON.stringify(want.flag)}) flag.click(); return ${JSON.stringify(x.choices ? x.choices[want.idx][1] : want.on)}; }
    const lab = det.querySelector('.rule-row[data-rule=' + ${JSON.stringify(JSON.stringify(key))} + ']');
    if (!lab) throw new Error('詳細設定の欄が無い: ' + ${JSON.stringify(x.label)});
    const sel = lab.querySelector('select'); const sw = lab.querySelector('[role=switch]'); const opt = lab.querySelector('.rule-opt[data-i="' + ${JSON.stringify(String(want.idx ?? 0))} + '"]');
    if (sel) { sel.value = ${JSON.stringify(String(want.idx ?? 0))}; sel.dispatchEvent(new Event('change')); return sel.options[sel.selectedIndex].textContent; }
    if (opt) { const t = opt.textContent; opt.click(); return t; }
    if (sw) { const on = sw.getAttribute('aria-checked') === 'true'; if (on !== ${JSON.stringify(want.on ?? false)}) sw.click(); return ${JSON.stringify(want.on ?? false)}; }
    throw new Error('欄に選ぶ部品が無い: ' + ${JSON.stringify(x.label)});
  })()`;
  return { eval: js, as: `rule_${key}` };
});

// ---------- 持ち主の印（owner.js から読む。ここには写さない） ----------
export function ownerMark() {
  const ownerSrc = fs.readFileSync(path.join(ROOT, 'app', 'js', 'owner.js'), 'utf8');
  const ownerKey = ownerSrc.match(/const OWNER_KEY = '([0-9a-f]+)'/)?.[1];
  const storeKey = ownerSrc.match(/const STORE_KEY = '([^']+)'/)?.[1];
  if (!ownerKey || !storeKey) fail('app/js/owner.js から OWNER_KEY・STORE_KEY を読めません（書き方が変わったら、tools/play-common.mjs の読み方を直す）');
  return { ownerKey, storeKey };
}

// ---------- 確認用サーバー（tools/serve.js）を空いている番号で起こす ----------
// appDir = 見せるフォルダ（無ければ app/。絶対パスも書ける。app/ と native/www のほかは serve.js が無音にしないが、画面に出さないブラウザは音を消して起こす）。
// 返すのは { base: 'http://localhost:番号/', stop() }。この台本が終わるときにも止める
// 番号は serve.js に 0 を渡して OS に選ばせ、serve.js が最初の行に書いた URL から読む（2026-12-08）。前は空いた番号をここで 127.0.0.1 で一度待ち受けて
// 確かめてから渡していたが、serve.js は [::]（IPv6 と IPv4 の両方）で待つので、ほかの写しの serve.js が使っている番号も 127.0.0.1 では空きに見える。
// その番号を渡された serve.js は起きられずに終わり、下の「起きたか」の問い合わせにはほかの写しのサーバーが答えて、別の写しの画面を撮ってしまう
// （同じ日の壊す確認で、別の写しで外していた直しが無い画面が撮れた。原因がこれだったかは確かめていない）。
export async function startServer(appDir = null) {
  const server = spawn(process.execPath, [path.join(ROOT, 'tools', 'serve.js'), '0', ...(appDir ? [appDir] : [])], { stdio: ['ignore', 'pipe', 'pipe'] });
  const stop = () => { try { server.kill(); } catch { /* もう止まっている */ } };
  process.on('exit', stop);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stop(); process.exit(130); });
  let said = '';
  const base = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 5000);
    const done = (v) => { clearTimeout(timer); resolve(v); };
    server.stdout.on('data', (b) => { said += b; const m = said.match(/http:\/\/localhost:\d+\//); if (m) done(m[0]); });
    server.stderr.on('data', (b) => { said += b; });
    server.once('exit', () => done(null));
  });
  if (!base) { stop(); fail(`確認用サーバーが起きません${said.trim() ? `:\n${said.trim()}` : ''}`); }
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    try { up = (await fetch(base)).status > 0; } catch { await new Promise((r) => setTimeout(r, 100)); } // 返事があれば起きている（index.html の無いフォルダを出すときは 404）
  }
  if (!up) { stop(); fail(`確認用サーバーが起きません（${base}）`); }
  return { base, stop };
}
