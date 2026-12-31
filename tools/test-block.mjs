// 検査の台本のうち、1つのまとまりだけを流す（全部を流すと1〜3分かかるため。作業の途中と、壊す確認で使う。コミットの前は全部を流す）。
// 使い方: node tools/test-block.mjs <logic|shogi> <まとまりの上のコメントの頭>
//   例: node tools/test-block.mjs logic "ビリヤード:" ／ node tools/test-block.mjs shogi "王手将棋（" ／ 切り出す行だけ見る: 最後に --dry を付ける
//   logic はいつも軽い流し方（QUICK=0 を付けると全部の回数）。運で落ちたら、最初に出る種を SEED に付けて流し直す。
// 「// <頭>」で始まる行から、最初の {…} か heavy(…) の終わりまで（1行だけのまとまりはその行まで）を切り出し、その台本の初めの準備と、まとまりが使う共通の関数・定数（runCpus・apart など）だけを付けて流す。
// 前のまとまりが書き換える変数（let の s など。0 から数える数は別）を使うまとまりは流せない（エラーになる）。
// 確かめが1つも動かなければ BLOCK NG にする（2026-12-31 まで、heavy のまとまりは切り出しが空になり、何も流さずに BLOCK OK と出ることがあった）。
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [which, head, dry] = process.argv.slice(2);
const file = { logic: 'test-logic.mjs', shogi: 'test-shogi.mjs' }[which];
if (!file || !head) { console.log('使い方: node tools/test-block.mjs <logic|shogi> <まとまりの上のコメントの頭> [--dry]'); process.exit(1); }
const lines = readFileSync(new URL(file, import.meta.url), 'utf8').split(/\r?\n/);
const at = lines.map((l, i) => (l.startsWith(`// ${head}`) ? i : -1)).filter((i) => i >= 0);
if (at.length !== 1) { console.log(`「// ${head}」で始まる行が ${at.length} 件（1件のはず）`); process.exit(1); }

// 行の頭から始まる文の終わりの行（開いたまま終わる行なら、文としてつながる最初の }・}); など の行まで）
const whole = (text) => { try { new Function(`return async () => {\n${text.replaceAll('import.meta', 'meta')}\n}`); return true; } catch { return false; } };
const stmtEnd = (i) => { if (!/[{([]\s*(\/\/.*)?$/.test(lines[i])) return i; for (let j = i + 1; j < lines.length; j++) if (/^[}\])]/.test(lines[j]) && whole(lines.slice(i, j + 1).join('\n'))) return j; return i; };
let from = at[0];
while (lines[from]?.startsWith('//') || lines[from] === '') from++;
let end = from;
for (let i = from; ; i = end + 1) {
  end = stmtEnd(i);
  if (end > i || !lines[end + 1] || lines[end + 1].startsWith('//')) break; // 最初の {…} か、1行の文の並びの終わりまで
}
const block = lines.slice(at[0], end + 1).join('\n');

const ids = (t) => new Set(t.match(/[A-Za-z_$][\w$]*/g) ?? []);
let pre, post;
if (which === 'shogi') {
  pre = lines.slice(0, lines.findIndex((l) => l.startsWith('// 1. ')));
  post = ["console.log(failed ? `${failed} 件の失敗` : 'BLOCK OK');", 'process.exit(failed ? 1 : 0);'];
} else {
  // まとまりが使う共通の関数・定数（行の頭の const・function と、0 から数える数）を、使う分だけ並びのまま足す
  const decl = new Map(), lets = new Set(); // 名前 → { i, text, fn }（まとまりの中で作る名前は null）
  for (let i = 0; i < lines.length; i++) {
    const m = /^(?:(const|let|var)\s+(?:(\w+)|[{[]([^}\]]*)[}\]])\s*=|(?:async )?function (\w+))/.exec(lines[i]);
    if (!m) continue;
    const e = stmtEnd(i), text = lines.slice(i, e + 1).join('\n');
    const names = m[4] ? [m[4]] : m[2] ? [m[2]] : m[3].split(',').map((x) => x.split(':').pop().trim()).filter(Boolean);
    if (i >= at[0] && i <= end) { for (const n of names) decl.set(n, null); continue; } // まとまりの中で作る
    for (const n of names) if (/^(let|var)$/.test(m[1]) && !/=\s*\d+;/.test(text)) lets.add(n); else if (decl.get(n) !== null && !decl.has(n)) decl.set(n, { i, text, fn: !!m[4] || /=\s*(async\s*)?(\([^)]*\)|\w+)\s*=>/.test(text) });
    i = e;
  }
  const need = new Map();
  // 値の定数は、書き換える変数（let）に頼るものを足さない（足すと、使わないのに作る所でエラーになる）
  const can = (d) => (d.ok ??= (d.ok = true, d.fn || [...ids(d.text)].every((x) => !lets.has(x) && (!decl.get(x) || can(decl.get(x))))));
  const add = (t) => { for (const n of ids(t)) { const d = decl.get(n); if (!d || need.has(d.i) || !can(d)) continue; need.set(d.i, d.text); add(d.text); } };
  decl.set('heavy', null); // 下で作り直す（元の heavy は中で assert を使うので、空のまとまりでも「確かめが動いた」ことになる）
  add(`${block} SEED seedOf mulberry32`);
  pre = [
    "import realAssert from 'node:assert/strict';",
    "process.env.QUICK ??= '1';",
    'let checks = 0; // 動いた確かめの数',
    'const assert = new Proxy(realAssert, { apply: (f, _, a) => { checks++; return f(...a); }, get: (f, k) => (typeof f[k] === \'function\' ? (...a) => { checks++; return f[k](...a); } : f[k]) });',
    ...[...need].sort((a, b) => a[0] - b[0]).map(([, t]) => t),
    'Math.random = mulberry32(SEED); console.log(`seed ${SEED}`);',
    'const heavy = async (name, sec, fn) => { Math.random = mulberry32(seedOf(name)); await fn(); }; // 全部を流すときと同じ乱数',
  ];
  const reads = /import\('\.\/probes\//.test(block); // 別の台本を読むだけのまとまり（確かめはその台本の中）
  post = [`if (!checks && !${reads}) { console.log('BLOCK NG（確かめが1つも動いていない）'); process.exit(1); }`, 'console.log(checks ? `確かめ ${checks} 回` : \'別の台本を読んだ\'); console.log(\'BLOCK OK\');'];
}
console.log(`${file} の ${at[0] + 1}〜${end + 1} 行`);
if (dry) { console.log(block.split('\n').slice(0, 3).join('\n')); process.exit(0); }
const tmp = new URL(`block-${process.pid}.tmp.mjs`, import.meta.url);
writeFileSync(tmp, [...pre, block, ...post].join('\n'));
let code = 1;
try {
  const r = spawnSync(process.execPath, [fileURLToPath(tmp)], { encoding: 'utf8', maxBuffer: 1e9 });
  process.stdout.write(r.stdout); process.stderr.write(r.stderr);
  code = r.status ?? 1;
  if (which === 'shogi' && !/^(OK|NG) /m.test(r.stdout)) { console.log('BLOCK NG（確かめが1つも動いていない）'); code = 1; }
} finally { rmSync(tmp, { force: true }); }
process.exit(code);
