#!/usr/bin/env node
// 何体もの分身（ワークフローや Agent で起こした Claude）が、画面に出さないブラウザの短い確かめを同時に流しすぎないように、空きを待ってから動かす（2027-01-01）。
// なぜ: 確かめを6本同時に流すと、確認用サーバーが起きずに落ちたことがある。1分より長い命令は、PC 全体で順番を守る共通の heavy-queue.js に任せる。こちらは1分ほどで終わるものだけ。
//
// 使い方（プロジェクトのフォルダで）: node tools/slot.mjs <命令> [引数…]     例: node tools/slot.mjs node tools/run-checks.mjs tools/probes/x.mjs 名前
//   && や | を使うときは bash -c '…' で包む。環境変数はそのまま命令へ渡る。
//   環境変数 SLOTS=<数> 同時に動かす数（既定 4） ／ SLOT_MAX=<秒> 命令の上限（既定 110）
// 空きを60秒まで待ち、それでも空かなければ何も動かさずに終了コード 76（同じ命令をもう一度流す）。上限を超えた命令は子・孫まで止めて 124。ほかは命令の終了コードのまま。
// 1回の呼び出しは、待ちと命令を足して3分より短く終わる（分身の Bash は3分で裏へ移るため）。
// 空きの印は一時フォルダの asobiba-slots/<番号>（中身はこの台本の pid）。持ち主が消えている印は使い回す。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const cmd = process.argv.slice(2);
if (!cmd.length) { console.error('使い方: node tools/slot.mjs <命令> [引数…]'); process.exit(1); }
const SLOTS = Math.max(1, Number(process.env.SLOTS) || 4), MAX_MS = (Number(process.env.SLOT_MAX) || 110) * 1000, WAIT_MS = 60000, FREE_GB = 3;
const dir = path.join(os.tmpdir(), 'asobiba-slots');
fs.mkdirSync(dir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// 印は「まだ無いときだけ作る」（wx）で取る。持ち主が消えた印は、消してから次の見回りで取り直す
function take() {
  for (let i = 0; i < SLOTS; i++) {
    const f = path.join(dir, String(i));
    try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); return f; } catch { /* だれかが使っている */ }
    try { const pid = Number(fs.readFileSync(f, 'utf8')); if (pid && !alive(pid)) fs.rmSync(f, { force: true }); } catch { /* ちょうど返された */ }
  }
  return null;
}

const t0 = Date.now();
let mine = null;
while (!mine && Date.now() - t0 < WAIT_MS) {
  if (os.freemem() / 1024 ** 3 >= FREE_GB) mine = take();
  if (!mine) await sleep(500 + Math.random() * 500);
}
if (!mine) { console.error(`[空き待ち] ${WAIT_MS / 1000}秒待っても空かなかったので、まだ動かしていません。同じ命令をもう一度流してください`); process.exit(76); }
const free = () => { try { fs.rmSync(mine, { force: true }); } catch { /* もう無い */ } };
process.on('exit', free);
const ch = spawn(cmd[0], cmd.slice(1), { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true });
const killAll = () => { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(ch.pid), '/T', '/F'], { stdio: 'ignore' }); else ch.kill('SIGKILL'); };
let over = false;
const timer = setTimeout(() => { over = true; killAll(); }, MAX_MS);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { killAll(); process.exit(130); });
ch.on('error', (e) => { console.error(`[空き待ち] 動かせません: ${e.message}`); process.exit(1); });
ch.on('close', (code) => {
  clearTimeout(timer);
  if (over) console.error(`[空き待ち] ${MAX_MS / 1000}秒で終わらなかったので止めました（1分より長い命令は共通の heavy-queue.js を通す）`);
  process.exit(over ? 124 : code ?? 1);
});
