// 光線の鏡の試し版（mirror-sim.mjs・mirror-paint-sim.mjs）を6本ずつ同時に流す。
// 使い方: node "<Claudeの使い道>/tools/mem-limit.js" --gb 4 node tools/probes/mirror-batch.mjs <jobs.json>
// jobs.json: [{ "file": "mirror-paint-sim.mjs", "env": { "OVR": "{...}", "SEED": "1" }, "args": ["30","2","2"], "tag": "名前" }, ...]（file はこのフォルダの中の名前）
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const dir = path.dirname(fileURLToPath(import.meta.url)); // 日本語のフォルダ名を %E3… のまま使わないように
const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const MAX = 6;
let i = 0, running = 0;
await new Promise(done => {
  const next = () => {
    if (i >= jobs.length && running === 0) return done();
    while (running < MAX && i < jobs.length) {
      const j = jobs[i++]; running++;
      const p = spawn('node', [path.join(dir, j.file), ...j.args], { env: { ...process.env, ...j.env } });
      let out = '';
      p.stdout.on('data', d => out += d); p.stderr.on('data', d => out += d);
      p.on('close', () => { console.log(`[${j.tag}] ${out.trim()}`); running--; next(); });
    }
  };
  next();
});
