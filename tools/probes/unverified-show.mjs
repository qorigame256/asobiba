// tools/probes/unverified-1203.mjs（と unverified-1208.mjs）が書いた記録のフォルダから、確認ごとの result.json の evals の最後の値（result など）と、失敗した操作を短く出す。
// 使い方: node tools/probes/unverified-show.mjs <記録のフォルダ> [名前 …]
import fs from 'node:fs';
import path from 'node:path';
const [dir, ...only] = process.argv.slice(2);
if (!dir) { console.error('使い方: node tools/probes/unverified-show.mjs <記録のフォルダ> [名前 …]'); process.exit(1); }
for (const name of fs.readdirSync(dir).sort()) {
  const f = path.join(dir, name, 'result.json');
  if (!fs.existsSync(f) || (only.length && !only.some((o) => name.startsWith(o)))) continue;
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  const ev = r.evals ?? (r.value !== undefined ? { value: r.value } : {});
  const keys = Object.keys(ev);
  const pick = ['result', ...keys.slice(-2)].filter((k, i, a) => k in ev && a.indexOf(k) === i);
  const fail = (r.steps ?? []).filter((s) => !s.ok).map((s) => (s.error ?? '').slice(0, 600));
  console.log(`== ${name}`);
  for (const k of pick) console.log(`  ${k}: ${JSON.stringify(ev[k]).slice(0, 700)}`);
  if (r.error) console.log(`  error: ${String(r.error).slice(0, 600)}`);
  for (const x of fail) console.log(`  失敗: ${x}`);
}
