#!/usr/bin/env node
// 画面を使わない確かめを全部、同時に何本かずつ流して、だめだった物だけを出す（コミットの前に1回。2027-01-02）。
// tools/probes/*-logic.mjs は test-logic.mjs につないでいないものが多く、1本ずつ名前を並べて流すと抜けるので、フォルダにある分を全部流す。
//
// 使い方（プロジェクトのフォルダで）: node tools/logic-all.mjs [--quick]
//   --quick  長い3本（test-logic.mjs の全部・test-cpu.mjs・test-mahjong-play.mjs）を外す（JOBS=3 で2分20秒。付けないと、いちばん長い test-cpu.mjs の時間になる）
//   環境変数 JOBS=<数> 同時に流す数（既定 4）。1分より長いので、共通の heavy-queue.js か mem-limit.js を通す。
// 合格の見分け方は終了コード。終わりの行（ALL OK など）も出すので、途中で止まったまま 0 で終わった物がないかも見る。出力は1本ずつ一時フォルダに残す。
// 終了コード: 0＝全部合格 / 2＝だめだった物がある
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const quick = process.argv.includes('--quick'), JOBS = Math.max(1, Number(process.env.JOBS) || 4);
const LONG = [['tools/test-cpu.mjs'], ['tools/test-mahjong-play.mjs'], ['tools/test-logic.mjs']]; // 長い順に先に始める
const SHORT = [['tools/test-hockey.mjs'], ['tools/test-shogi.mjs'], ['tools/test-mahjong.mjs'], ['tools/test-records.mjs'], ['tools/test-filter.mjs'], ['tools/check-private.mjs'], ['tools/make-early.mjs', '--check'],
  ...fs.readdirSync(path.join(ROOT, 'tools/probes')).filter((f) => f.endsWith('-logic.mjs')).sort().map((f) => [`tools/probes/${f}`])];
const list = [...(quick ? [] : LONG), ...SHORT];
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'logic-all-')), t0 = Date.now(), bad = [];
let k = 0;
const one = (args) => new Promise((done) => {
  const c = spawn(process.execPath, args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }), at = Date.now();
  let log = '';
  c.stdout.on('data', (d) => (log += d));
  c.stderr.on('data', (d) => (log += d));
  c.on('close', (code) => {
    const name = path.basename(args[0]), last = log.trim().split('\n').at(-1)?.slice(0, 160) ?? '', f = path.join(out, `${name}.txt`);
    fs.writeFileSync(f, log);
    if (code !== 0) bad.push(name);
    console.log(`${code === 0 ? 'OK' : `NG（終了コード ${code}）`}  ${name}  ${Math.round((Date.now() - at) / 1000)}秒  ${last}${code === 0 ? '' : `\n${log.split('\n').filter((l) => /^NG|rror|不合格|落ち/.test(l)).slice(0, 6).map((l) => '     ' + l.slice(0, 260)).join('\n')}\n     ${f}`}`);
    done();
  });
});
await Promise.all(Array.from({ length: JOBS }, async () => { while (k < list.length) await one(list[k++]); }));
console.log(`まとめ: ${list.length}本のうち合格 ${list.length - bad.length}本・${Math.round((Date.now() - t0) / 1000)}秒${bad.length ? `。だめだった物: ${bad.join('・')}` : ''}（出力は ${out}）`);
process.exitCode = bad.length ? 2 : 0;
