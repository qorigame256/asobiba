// rules-1229-view.html から読む（公開しない）。2026-12-29 の65回目の案（エイトボール・割れ目・王手将棋）の、部屋では出しにくい局面を描かせて確かめる。
// 使い方: node tools/probes/unverified-1203-view.mjs --page rules-1229-view.html --run <名前> --out <フォルダ>
//   bl-group … エイトボール: 組が決まったあと、名前の札に組の印・台の上に「ねらうのは」
//   bl-end … エイトボール: 8番を早く落として負けた1打を、ほかの人の画面で見る（転がっている間は点と一言を出さない）
//   mj-end … 割れ目: 割れ目がかかわる和了の結果に「点が2倍」の行が出て、払った点と合う
//   mj-five … 5人麻雀の割れ目: 真ん中の「割」が点数に重ならない
//   sg-end … 王手将棋: 決着の盤に王手の線が出る
import mahjong from '../../app/js/games/mahjong.js';
import billiards, { POCKETS } from '../../app/js/games/billiards.js';
import shogi from '../../app/js/games/shogi.js';

const NAMES = ['あなた', 'ピコ', 'ハナ', 'ゴロ', 'ミミ'];
const root = document.getElementById('board');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const baseO = (more) => ({ me: 0, fresh: true, canMove: false, names: NAMES, away: [], sub: null, cpu: [false, true, true, true, true], hidden: null, onMove() {}, stream() {}, ...more });
const ng = (msg, r) => { throw new Error('NG ' + msg + ' ' + JSON.stringify(r)); };

function eightTo(stop) {
  for (let seed = 1; seed < 200; seed++) {
    let s = billiards.init(2, seed, { rules: { balls: 15, guide: 'long' } });
    for (let k = 0; k < 300 && s.winner === null; k++) {
      const n = billiards.apply(s, { ...billiards.cpu(s, s.turn), p: s.turn });
      if (stop(n)) return { before: s, s: n, seed };
      s = n;
    }
  }
  throw new Error('局面が見つからない');
}

async function diceCase(n, ms) {
  const s = mahjong.init(n, 3, { rules: { players: n, wareme: true } });
  mahjong.render(root, s, baseO({ canMove: true, cpu: Array(n).fill(false) }));
  await sleep(ms);
  const on = [...root.querySelectorAll('.mj-lit.on')].map((e) => Number(e.dataset.p));
  const r = { dice: s.h.dice, ware: s.h.ware, on, hidden: getComputedStyle(root.querySelector('.mj-wname')).visibility };
  if (r.hidden !== 'hidden' || on.length !== (ms > 700 ? 1 : 0)) ng('サイコロの途中の形が違う', r);
  return r;
}

const CASES = {
  async 'bl-group'() {
    const { s } = eightTo((n) => n.group && n.winner === null && n.turn === 0 && n.got[0] >= 2 && n.got[1] >= 2);
    billiards.render(root, s, baseO({ canMove: true }));
    await sleep(800);
    const tags = [...root.querySelectorAll('.bl-tray')].map((e) => e.getAttribute('aria-label'));
    const r = { group: s.group, got: s.got, tags };
    if (tags.length !== 2 || tags.some((t, p) => t !== `${['1〜7番', '9〜15番'][s.group[p]]}・のこり${7 - s.got[p]}個`)) ng('残りの玉が違う', r);
    return r;
  },
  async 'bl-end'() {
    const { before, s } = eightTo((n) => n.last?.bust && n.last.p === 1);
    billiards.render(root, before, baseO());
    await sleep(100);
    const was = root.querySelector('.cc-opps').textContent;
    billiards.render(root, s, baseO());
    await sleep(60);
    const during = root.querySelector('.cc-opps').textContent;
    const hold = Number(root.querySelector('.ac-field').dataset.endHold);
    await sleep(Math.min(6500, hold + 300));
    const r = { during, after: root.querySelector('.cc-opps').textContent, before: before.got, got: s.got, hold, text: billiards.resultText(billiards.result(s), 0, (p) => NAMES[p]) };
    if (!(hold > 0)) ng('決着の1打を見せ終わるまで判子を待たせていない', r);
    if (during !== was) ng('転がっている間・流し直しの間の残りの玉が打つ前と違う', r);
    return r;
  },
  async 'mj-end'() {
    for (let seed = 1; seed < 60; seed++) {
      let s = mahjong.init(4, seed, { rules: { length: 'one', wareme: true } });
      while (s.h.phase !== 'end') {
        const p = [0, 1, 2, 3].find((q) => mahjong.canAct(s, q));
        s = mahjong.apply(s, { ...mahjong.cpu(s, p), p });
      }
      if (s.h.end.ware === undefined) continue;
      mahjong.render(root, s, baseO({ canMove: true }));
      await sleep(8000);
      const dbl = root.querySelectorAll('.mj-x2').length;
      const top = root.querySelector('.mj-flow').getBoundingClientRect().top;
      const rim = Math.min(...[...root.querySelectorAll('.mj-fdelta')].map((e) => Math.round(e.getBoundingClientRect().top - top)));
      const r = { seed, dbl, rim, deltas: s.h.end.deltas, plain: s.h.end.plain, ware: s.h.end.ware };
      if (dbl !== Object.keys(s.h.end.plain).length || !dbl) ng('2倍の矢印に「×2」が無い', r);
      if (rim < 4) ng('増減の点が卓のふちに重なっている', r);
      return r;
    }
    throw new Error('局面が見つからない');
  },
  // 割れ目のサイコロ（n 人。ms の時点の絵）
  async 'mj-dice'() { return diceCase(4, 150); },
  async 'mj-dice-end'() { return diceCase(4, 1600); },
  async 'mj-dice5'() { return diceCase(5, 1600); },
  async 'mj-dice3'() { return diceCase(3, 1600); },
  async 'bl-rep'() { // 決着の1打の流し直しの途中（勝ちの玉が落ちたころ）
    const { before, s } = eightTo((n) => n.last?.bust && n.last.p === 1 && n.got[1] >= 2 && n.got[1] <= 5 && ((b) => Math.min(...POCKETS.map(([x, y]) => Math.hypot(b[1] / 1e4 - x, b[2] / 1e4 - y))) > 0.3)(n.last.from.find(([id]) => id === 8)));
    billiards.render(root, before, baseO());
    await sleep(100);
    billiards.render(root, s, baseO());
    const hold = Number(root.querySelector('.ac-field').dataset.endHold);
    await sleep(Math.min(8000, hold - 1300));
    return { hold, d: s.last.d };
  },
  async 'bl-seen'() { // 相手のねらい
    const { s } = eightTo((n) => n.group && n.winner === null && n.turn === 1 && !n.hand && n.got[0] >= 1);
    billiards.render(root, s, baseO({ cpu: [false, false] }));
    setInterval(() => billiards.onStream({ a: [-600, -800, 700], c: null, n: s.shots, sd: s.seed }, 1), 300);
    await sleep(600);
    return { ok: true };
  },
  async 'mj-five'() {
    const s = mahjong.init(5, 3, { rules: { players: 5, wareme: true } });
    mahjong.render(root, s, baseO({ canMove: true }));
    await sleep(500);
    const box = (e) => e.getBoundingClientRect();
    const w = root.querySelector('.mj-ware'), a = box(w), b = box(w.parentNode.querySelector('.mj-score'));
    const r = { ware: s.h.ware, gap: Math.round(Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom)) };
    if (r.gap < 0) ng('「割」が点数に重なっている', r);
    return r;
  },
  async 'sg-end'() {
    for (let k = 0; k < 40; k++) {
      let s = shogi.init({ rules: { oute: 'on' } });
      while (!s.result) s = shogi.apply(s, shogi.cpu(s, s.turn, { cpu: 'weak' }));
      if (!/王手/.test(s.result.reason)) continue;
      shogi.render(root, s, baseO({ gk: 'x' }));
      await sleep(1200);
      const r = { ply: s.ply, reason: s.result.reason, info: shogi.info(s), svg: root.querySelectorAll('svg line, svg path').length };
      if (!r.svg) ng('王手の線が出ていない', r);
      return r;
    }
    throw new Error('局面が見つからない');
  },
};
const name = new URLSearchParams(location.search).get('case');
document.getElementById('title').textContent = name;
(async () => {
  try {
    if (!CASES[name]) throw new Error('知らない名前: ' + name);
    window.__result = await CASES[name]();
  } catch (e) {
    window.__error = String(e?.message ?? e) + (String(e?.message).startsWith("NG") ? "" : " " + String(e?.stack).split("\n").slice(1, 4).join(" | "));
  }
  window.__done = true;
})();
