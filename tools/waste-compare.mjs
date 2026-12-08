// 無駄探しの対策（2026-11-19）の効き目を、同じ数え方で期間ごとに並べる台本（読むだけ）。
// 元の数字は共通の道具 Claudeの使い道/tools/time-hunt/collect.js の書き出し（会話記録から道具の呼び出しと往復を集めたもの）。
//
// 使い方:
//   node <Claudeの使い道>/tools/time-hunt/collect.js --since 2026-11-12 --until 2026-12-05 --out <書き出し.json>   （2分ほど）
//   node tools/waste-compare.mjs <書き出し.json> 2026-11-12..2026-11-19 2026-11-27..2026-12-04
//     期間は「始めの日..終わりの日」（終わりの日を含む。日本時間）。いくつ並べてもよい。
//
// 数えるもの（このプロジェクト＝作業フォルダが Desktop/ブラウザゲーム の会話だけ。作業用コピー（worktree）も含む）:
//   会話・往復（Claude の返事1回）・道具・道具が1つだけの往復・入力（毎往復読み直した分の合計）
//   ブラウザ欄の道具（mcp__Claude_Browser__/Claude_Preview__）・その javascript_tool
//   持ち主の印を調べた命令（owner.js・STORE_KEY・OWNER_KEY を読む・探す命令）と、それがあった会話
//   play-shot.mjs・play-two.mjs・headless-shot.js を動かした回数
//   test-logic.mjs（全部／QUICK）の回数と道具の時間・壊す確認（break-check.js／説明に「壊」）の回数と時間
import fs from 'node:fs';

const [file, ...ranges] = process.argv.slice(2);
if (!file || !ranges.length) { console.error('使い方: node tools/waste-compare.mjs <collect.js の書き出し.json> <始め..終わり> …'); process.exit(1); }
const D = JSON.parse(fs.readFileSync(file, 'utf8'));
const PROJ = 'ブラウザゲーム';
const day = (s, add = 0) => new Date(s + 'T00:00:00+09:00').getTime() + add * 86400000;

const isShell = (c) => c.name === 'Bash' || c.name === 'PowerShell';
const text = (c) => `${c.cmd || ''} ${c.desc || ''} ${c.file || ''}`;
const browser = (c) => /^mcp__Claude_(Browser|Preview)__/.test(c.name);
const ownerLook = (c) => /owner\.js|STORE_KEY|OWNER_KEY/.test(text(c)) && !['Edit', 'Write'].includes(c.name);
// 台本を node で走らせた命令だけ（名前を grep・sed で探しただけの命令は数えない）
const run = (name) => (c) => isShell(c) && new RegExp(`\\bnode\\b[^;&|]*${name.replace(/\./g, '\\.')}`).test(c.cmd || '');
// 書き方を確かめるだけの node --check は数えない。軽い流し方は Bash の QUICK=1 と PowerShell の $env:QUICK = '1' の両方（2026-12-08 の Codex の点検）
const testLogic = (c) => run('test-logic.mjs')(c) && !/break-check/.test(c.cmd) && !/\bnode\s+--check\b/.test(c.cmd);
const isQuick = (c) => /QUICK\s*=\s*['"]?1/.test(c.cmd);
const breakCheck = (c) => isShell(c) && (/break-check/.test(c.cmd) || /壊/.test(c.desc || ''));
// 回数と、表で待った時間（裏で流した回は待ちの時間が分からないので回数だけ）
const min = (a) => {
  const bg = a.filter((c) => c.bg).length;
  const ms = a.filter((c) => !c.bg).reduce((s, c) => s + (c.dur || 0), 0);
  return `${a.length}回 ${(ms / 60000).toFixed(0)}分${bg ? `（裏 ${bg}回）` : ''}`;
};

const rows = [];
for (const r of ranges) {
  const [a, b] = r.split('..');
  const t0 = day(a), t1 = day(b, 1);
  const reqs = D.reqs.filter((q) => q.proj === PROJ && (q.start || q.firstTs) >= t0 && (q.start || q.firstTs) < t1);
  const calls = D.calls.filter((c) => c.proj === PROJ && c.ts >= t0 && c.ts < t1);
  const sess = new Set(reqs.map((q) => q.sess));
  const ownerCalls = calls.filter(ownerLook);
  const tl = calls.filter(testLogic);
  const tlQuick = tl.filter(isQuick);
  const br = calls.filter(breakCheck);
  const n = reqs.length;
  rows.push({
    期間: r,
    会話: sess.size,
    往復: n,
    '1会話あたりの往復': (n / sess.size).toFixed(0),
    道具: calls.length,
    '道具1つだけの往復': `${reqs.filter((q) => q.nTools === 1).length}（${(reqs.filter((q) => q.nTools === 1).length / n * 100).toFixed(0)}%）`,
    '入力の合計（億トークン）': (reqs.reduce((s, q) => s + (q.ctx || 0), 0) / 1e8).toFixed(2),
    '1往復の入力（万トークン）': (reqs.reduce((s, q) => s + (q.ctx || 0), 0) / n / 1e4).toFixed(1),
    'ブラウザ欄の道具': calls.filter(browser).length,
    'javascript_tool': calls.filter((c) => browser(c) && /javascript_tool$/.test(c.name)).length,
    '持ち主の印を調べた命令': ownerCalls.length,
    '持ち主の印を調べた会話': new Set(ownerCalls.map((c) => c.sess)).size,
    'play-shot.mjs': calls.filter(run('play-shot.mjs')).length,
    'play-two.mjs': calls.filter(run('play-two.mjs')).length,
    'headless-shot.js': calls.filter(run('headless-shot.js')).length,
    'test-logic.mjs': min(tl),
    '  うち QUICK=1': min(tlQuick),
    '  うち全部': min(tl.filter((c) => !tlQuick.includes(c))),
    '壊す確認': min(br),
    '  うち break-check.js': `${br.filter((c) => /break-check/.test(c.cmd)).length}回`,
  });
}
const keys = Object.keys(rows[0]);
for (const k of keys) console.log(k.padEnd(22, '　'), rows.map((r) => String(r[k]).padStart(16)).join(' '));
