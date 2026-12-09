#!/usr/bin/env node
// UI・UX の28回目（2026-12-08。room.md「UI・UX の28回目」）のうちホームの分を、画面に出さないブラウザで確かめる台本。
//   node tools/probes/uiux28-home.mjs [--out <フォルダ>]
// 見ること（結果は <out>/result.json の evals と絵）:
//  1 部屋コードが足りないまま「参加する」を押すと、空いた箱が赤くなって欄の下に「あと◯文字」（お知らせは出ない）。打ち足すと消える
//  10 ゲームの小窓の ☆ を押すと、星がはじけ（粒8つ）、札の写しが「お気に入り」の段へ滑る。着いたら写しは消え、段に札がある。外すときは粒も写しも出ない
// 確認用サーバーと持ち主の印は play-common.mjs の部品を使う。最後に OK / NG を出し、NG があれば終了コード 2。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, ownerMark, startServer } from '../play-common.mjs';

const HS = process.env.HEADLESS_SHOT || path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'headless-shot.js');
const i = process.argv.indexOf('--out');
const out = i > 0 ? path.resolve(process.argv[i + 1]) : fs.mkdtempSync(path.join(os.tmpdir(), 'uiux28-home-'));
fs.mkdirSync(out, { recursive: true });
const { ownerKey, storeKey } = ownerMark();
const { base, stop } = await startServer();
const tile = '.game-cat:not([data-cat="fav"]):not([data-cat="recent"]) .tile[data-id="gomoku"]';
const steps = [
  { eval: `localStorage.setItem(${JSON.stringify(storeKey)}, ${JSON.stringify(ownerKey)}); localStorage.removeItem('bg-favs'); 'ok'`, as: 'owner' },
  { goto: base },
  { waitFor: '#game-list .tile' },
  { wait: 1700 }, // その日はじめての開いたときのタイトルが終わるまで
  { click: '#btn-join-open' }, // 2026-12-10 から部屋コードの欄は「🔑 コードで入る」に畳んである
  { wait: 400 },
  { fill: '#join-code', value: 'K7M' },
  { click: '#join-form button[type=submit]' },
  { wait: 250 },
  { eval: "({ need: document.querySelectorAll('#code-boxes span.need').length, note: document.querySelector('#join-form .field-note')?.textContent, toast: document.querySelectorAll('#toast .toast-it').length, home: !document.getElementById('screen-home').hidden })", as: 'codeShort' },
  { shot: '1-code', selector: '#join-form' },
  { fill: '#join-code', value: 'K7M2' },
  { eval: "({ need: document.querySelectorAll('#code-boxes span.need').length, note: !!document.querySelector('#join-form .field-note') })", as: 'codeTyped' },
  { fill: '#join-code', value: '' },
  { click: tile },
  { waitFor: '.game-sheet .fav-btn' },
  { wait: 400 },
  { click: '.game-sheet .fav-btn' },
  { wait: 120 },
  { eval: "({ star: document.querySelector('.game-sheet .fav-btn').textContent.replace(/\\s/g, '')[0], pop: document.querySelector('.game-sheet .fav-btn').classList.contains('pop'), sparks: document.querySelectorAll('.fav-spark').length, fly: document.querySelectorAll('.tile.fav-fly').length })", as: 'favDuring' },
  { shot: '10-fav-during' },
  { wait: 800 },
  { eval: "({ fly: document.querySelectorAll('.tile.fav-fly').length, sparks: document.querySelectorAll('.fav-spark').length, inRow: !!document.querySelector('.game-cat[data-cat=\"fav\"] .tile[data-id=\"gomoku\"]'), vis: document.querySelector('.game-cat[data-cat=\"fav\"] .tile[data-id=\"gomoku\"]')?.style.visibility })", as: 'favAfter' },
  { click: '.game-sheet .fav-btn' },
  { wait: 300 },
  { eval: "({ star: document.querySelector('.game-sheet .fav-btn').textContent[0], fly: document.querySelectorAll('.tile.fav-fly').length, sparks: document.querySelectorAll('.fav-spark').length, inRow: !!document.querySelector('.game-cat[data-cat=\"fav\"] .tile[data-id=\"gomoku\"]') })", as: 'favOff' },
];
const stepsFile = path.join(out, 'steps.json');
fs.writeFileSync(stepsFile, JSON.stringify(steps));
const r = spawnSync(process.execPath, [HS, base, '--steps', stepsFile, '--out', out, '--timeout', '90'], { stdio: 'inherit' });
stop();
let bad = r.status !== 0;
try {
  const e = JSON.parse(fs.readFileSync(path.join(out, 'result.json'), 'utf8')).evals;
  const ok = (name, v, info) => { console.log(`${v ? 'OK' : 'NG'}  ${name}`); if (!v) { console.log('      ' + JSON.stringify(info)); bad = true; } };
  ok('1 足りない箱2つが赤く、欄の下に「あと2文字」、お知らせは出ない', e.codeShort?.need === 2 && e.codeShort.note === 'あと2文字' && e.codeShort.toast === 0 && e.codeShort.home, e.codeShort);
  ok('1 打ち足すと消える', e.codeTyped?.need === 0 && e.codeTyped.note === false, e.codeTyped);
  ok('10 ★ がはじけ、粒8つと札の写しが出る', e.favDuring?.star === '★' && e.favDuring.pop && e.favDuring.sparks === 8 && e.favDuring.fly === 1, e.favDuring);
  ok('10 着いたら写しと粒は消え、段に札が見えている', e.favAfter?.fly === 0 && e.favAfter.sparks === 0 && e.favAfter.inRow && !e.favAfter.vis, e.favAfter);
  ok('10 外すときは動かさない', e.favOff?.star === '☆' && e.favOff.fly === 0 && e.favOff.sparks === 0 && !e.favOff.inRow, e.favOff);
} catch (err) { console.error(String(err)); bad = true; }
console.log(`結果: ${out.replace(/\\/g, '/')}`);
process.exit(bad ? 2 : 0);
