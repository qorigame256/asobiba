#!/usr/bin/env node
// 生存確認の見回り（main.js の HEARTBEAT_MS＝5秒おきの時計）が、対局が始まったあと何も変わっていないのに盤を描き直さないかを確かめる（2026-12-08）。
// 前は、待合室でだけ使う「通信の棒」の印（sigKey）が対局に入ると空になり、始まって最初の見回りで盤を1回作り直して、動いている演出を最後の形へ飛ばしていた。
//
// 使い方（プロジェクトのフォルダで。1分ほど）: node tools/probes/heartbeat-redraw.mjs [ゲームの id（既定 tictactoe）]
//   tools/play-shot.mjs で部屋を作って待合室で止め、render() が毎回書く document.body.style.minHeight に仕掛けを付けて、
//   だれが render() を呼んだか（呼び出し元の行の字）を記録する。呼び出し元の行に lostKey か redraw があれば見回りの描き直しと数える。
//   待合室で12秒 → 「始める」→ 対局で7秒（見回りが少なくとも1回はさむ長さ）。
// 出す行: 「OK  名前」「NG  名前」。NG があれば終了コード 1（壊す確認は tools/break-plans/heartbeat-redraw.json）。
//   game-no-redraw … 対局が始まってからの7秒に、見回りの描き直しが0回
//   lobby-sig      … 待合室の名前の札に通信の棒が出ている（待合室では、棒の段が変わったら今までどおり描き直す）

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const gameId = process.argv[2] || 'tictactoe';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-redraw-'));

// render() は描き直しの前に body.style.minHeight を書く（main.js の render の頭）。そこで呼び出し元を覚える
const HOOK = `(() => {
  const st = document.body.style;
  window.__rl = [];
  Object.defineProperty(st, 'minHeight', {
    configurable: true,
    get() { return st.getPropertyValue('min-height'); },
    set(v) { if (v) window.__rl.push({ t: Date.now(), stack: String(new Error().stack) }); st.setProperty('min-height', v); },
  });
  return true;
})()`;

// 呼び出し元の行の字を、読み込んだ main.js から取り出して、見回りの描き直しかを決める
const SUMMARY = `(async () => {
  const src = {};
  const lineOf = async (url, n) => {
    if (!(url in src)) src[url] = (await (await fetch(url)).text()).split('\\n');
    return src[url][n - 1] ?? '';
  };
  const out = [];
  for (const r of window.__rl) {
    const fr = r.stack.split('\\n').map((s) => s.trim());
    const i = fr.findIndex((s) => /^at render \\(/.test(s));
    const caller = i >= 0 ? fr[i + 1] ?? '' : '';
    const m = /(https?:[^\\s()]+):(\\d+):\\d+\\)?$/.exec(caller);
    const text = m ? (await lineOf(m[1], +m[2])).trim() : '';
    out.push({ t: r.t, line: m ? +m[2] : null, hb: /lostKey|redraw/.test(text), text: text.slice(0, 90) });
  }
  return { t0: window.__t0 ?? null, now: Date.now(), renders: out, sig: document.querySelectorAll('#board .sig').length }; // 盤のゲームの待合室は名前の札が席の枠の中（.lobby-list でない）
})()`;

const steps = [
  { eval: HOOK, as: 'hook' },
  { wait: 12000 },
  { eval: SUMMARY, as: 'lobby' },
  { eval: 'window.__rl = []; true', as: 'reset' },
  { click: '#dock button:has-text("始める")' },
  { eval: 'window.__t0 = Date.now(); true', as: 'started' },
  { wait: 7000 },
  { eval: SUMMARY, as: 'game' },
];
const stepsFile = path.join(dir, 'steps.json');
fs.writeFileSync(stepsFile, JSON.stringify(steps));
const outDir = path.join(dir, 'out');

const r = spawnSync(process.execPath, ['tools/play-shot.mjs', gameId, '--no-start', '--steps', stepsFile, '--out', outDir, '--timeout', '90'], { encoding: 'utf8' });
if (r.status !== 0) {
  console.log(r.stdout.slice(-2000));
  console.log(r.stderr.slice(-2000));
  console.log('NG  play-shot');
  process.exit(1);
}
const res = JSON.parse(fs.readFileSync(path.join(outDir, 'result.json'), 'utf8'));
const { lobby, game } = res.evals ?? {};
let bad = 0;
const ok = (name, v, info) => {
  console.log(`${v ? 'OK' : 'NG'}  ${name}`);
  if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1500));
  if (!v) bad++;
};
const hbOf = (x) => (x?.renders ?? []).filter((e) => e.hb);
const gameHb = hbOf(game).filter((e) => e.t >= game.t0);
ok('game-no-redraw', !!game && gameHb.length === 0, {
  見回りの描き直し: gameHb.map((e) => ({ 始まってから: e.t - game.t0, 行: e.line, 字: e.text })),
  描き直しの数: game?.renders.length,
  見た長さ: game ? game.now - game.t0 : null,
});
ok('lobby-sig', !!lobby && lobby.sig > 0, { 通信の棒の数: lobby?.sig, 待合室での見回りの描き直し: hbOf(lobby).length, 描き直しの数: lobby?.renders.length });
console.log(`絵と結果: ${outDir}`);
process.exit(bad ? 1 : 0);
