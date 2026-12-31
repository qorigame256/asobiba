// play-shot.mjs 用の操作の JSON を書き出す（2026-12-08。docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、
// 2026-12-03 午後と 2026-12-04 の Codex の点検の直しで、1人と CPU（か同じ画面の2人）の部屋で見られる分）。
// 使い方: node tools/probes/unverified-1203.steps.mjs <書き出すフォルダ> → そのフォルダに次の JSON ができる（まとめて流すのは tools/probes/unverified-1203.mjs。どのゲーム・設定で流すかもそちら）。
//   hold-dots / hold-akari / hold-shio / hold-kousen / hold-katamuki … 同じ画面の2人で決着まで打つ。決着の演出（盤の data-end-hold）の間、状態の欄の結果の文（.status-main）が
//     隠れていて、判子（.end-stamp）が出るころに見えること（2026-12-03 の Codex の点検の直し。main.js の holdEndText。輪投げは 12-03 に見た）
//   dots-review … 点と線（同じ画面の2人・3×3）で決着の数え上げの途中に「ふりかえり（最初から見る）」を押すと、最初の盤の点（0点）が数え上げの点で書き換わらない（dots.js の tickCount の shown）
//   dots-skull … 点と線（どくろあり・CPU と）で決着の数え上げの「−2」が着くのを、裏のタブのように遅らせても（「−2」の動きと、着いたことにする時計を止める）、点が二重に引かれない（tickCount の c.done）
//   hist-strip … マルバツ（CPU と）を参りましたで9局続け、待合室の「📜 この部屋の対局」の帯を左端へ送って古い札を押しても、帯が右端へ戻らない（main.js の historyStrip の S.histX）
//   qr-enter … 招待の QR を押して画面いっぱいにしたあと、Enter で戻れる（main.js の invite の keydown）
//   wanage-release / bowling-release … 押したまま横へ動かして、最後に動かした所と違う所で離すと、離した所から投げる（wanage.js・bowling.js の pointerup）
//   cloth-grab … テーブルクロス引きで、クロスを押して離すのを続けても「つかんだ」の知らせ（stream の g）は1秒に1回まで（cloth.js の GRAB_GAP_MS）
//   ff-cloth / ff-wanage … 自分の最後の手のあと CPU だけになったら、早送りでも前の人の動きを見せ終わってから次の CPU が打つ（main.js の scheduleCpu の ffDelay）
//   wanage-reload … 輪投げで自分の番に読み込み直すと、前の投げの一言（canvas の字）を出し直さない（wanage.js の lastMsgK）
// 最後の eval が見立てと違えば投げる（headless-shot.js の終了コードが 2 になる）。
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
if (!dir) { console.error('使い方: node tools/probes/unverified-1203.steps.mjs <書き出すフォルダ>'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const put = (name, steps) => fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(steps, null, 1));
// ページの中で動かす関数を、headless-shot.js の eval の式にする（関数の中から外の変数は見えない。値は arg で JSON にして渡す）
const call = (fn, arg) => `(${fn.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})`;
// eval 1回の待ちの上限は10秒（headless-shot.js の --step-timeout の既定）なので、長い手順は何回かの eval に分ける
const turns = (fn, arg, n) => Array.from({ length: n }, (_, i) => ({ eval: call(fn, arg), as: 't' + (i + 1) }));

/* ---------- 中継サーバーへ送った知らせを覚える（MQTT の publish の中の JSON を字として読む） ---------- */
function sentWatch() {
  window.__sent = [];
  const t0 = performance.now();
  const dec = new TextDecoder('utf-8', { fatal: false });
  const orig = WebSocket.prototype.send;
  WebSocket.prototype.send = function (d) {
    try {
      const u = d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null;
      const txt = u ? dec.decode(u) : String(d);
      const i = txt.indexOf('{"');
      if (i >= 0) window.__sent.push([Math.round(performance.now() - t0), txt.slice(i)]);
    } catch { /* 読めない知らせは数えない */ }
    return orig.call(this, d);
  };
  return 'ok';
}

/* ---------- 結果の文を判子まで隠す（5つのゲーム） ---------- */
function holdWatch() {
  window.__h = [];
  const t0 = performance.now();
  setInterval(() => {
    const m = document.querySelector('#status > .status-main');
    const hold = document.querySelector('#board [data-end-hold]')?.dataset.endHold ?? null;
    window.__h.push([Math.round(performance.now() - t0), m ? getComputedStyle(m).visibility : '-', !!document.querySelector('.end-stamp'), hold, (m?.textContent ?? '').slice(0, 24)]);
  }, 50);
  return 'ok';
}
// 同じ画面の2人で、押せる所をくじで押し続ける（決着したら止める）。1回の eval は 8秒まで
async function localPlay(sel) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = performance.now();
  let n = 0;
  while (performance.now() - t0 < 8000) {
    if (document.querySelector('#board [data-end-hold]') || document.querySelector('.end-stamp')) return `end after ${n}`;
    const c = [...document.querySelectorAll(sel)];
    if (!c.length) { await sleep(200); continue; }
    c[Math.floor(Math.random() * c.length)].click();
    n++;
    await sleep(160);
  }
  return `moved ${n}`;
}
async function holdWait() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 36 && !document.querySelector('.end-stamp'); i++) await sleep(250);
  await sleep(1200);
  return document.querySelector('.end-stamp')?.textContent ?? 'no stamp';
}
function holdJudge() {
  const h = window.__h;
  const holdI = h.findIndex((x) => x[3] !== null);
  const stampI = h.findIndex((x) => x[2]);
  const r = { holdMs: holdI >= 0 ? Number(h[holdI][3]) : null, holdAt: h[holdI]?.[0] ?? null, stampAt: h[stampI]?.[0] ?? null };
  if (holdI < 0 || stampI < 0) throw new Error('NG 演出か判子が無い ' + JSON.stringify(r));
  // 演出が始まってから判子の 0.15秒前まで、結果の文は隠れている。判子のあと1.5秒のうちに見える
  const shownEarly = h.slice(holdI, Math.max(holdI, stampI - 3)).filter((x) => x[1] !== 'hidden');
  r.shownEarly = shownEarly.length;
  r.firstEarly = shownEarly[0] ?? null;
  r.visibleAfter = h.slice(stampI, stampI + 30).some((x) => x[1] === 'visible');
  r.text = h[h.length - 1][4];
  if (r.stampAt - r.holdAt < 300 || r.shownEarly || !r.visibleAfter) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
const holdSteps = (sel, rounds) => [{ eval: call(holdWatch), as: 'watch' }, { wait: 2500 }, ...turns(localPlay, sel, rounds), { eval: call(holdWait), as: 'stamp' }, { shot: 'end' }, { eval: call(holdJudge), as: 'result' }];
put('hold-dots', holdSteps('#board .dt-line.playable', 4));
put('hold-akari', holdSteps('#board .playable', 12));
put('hold-shio', holdSteps('#board .sio-grid > button[type=button]', 10));
// 光線の鏡と傾ける盤は、決着まで決まった手（tools/probes/kousen-end.mjs・katamuki-fx-full.mjs と同じ並び）
{
  const cells = [[3, 2], [0, 4], [5, 4], [2, 2], [1, 1], [6, 0], [4, 5], [2, 6], [0, 1], [5, 1], [1, 5], [3, 0], [6, 3], [4, 1], [2, 3], [0, 6], [5, 6], [1, 3], [3, 6], [6, 5]];
  const steps = [{ eval: call(holdWatch), as: 'watch' }, { wait: 2500 }];
  cells.forEach(([r, c], i) => steps.push({ click: `button[aria-label^='${r + 1}段目 ${c + 1}列目に']` }, { wait: i % 2 ? 1300 : 300 }));
  put('hold-kousen', [...steps, { eval: call(holdWait), as: 'stamp' }, { shot: 'end' }, { eval: call(holdJudge), as: 'result' }]);
}
{
  const rows = ['ooobb', 'bboob', 'obbbo', 'oobob', 'booob'];
  const red = [], blue = [];
  rows.forEach((row, r) => [...row].forEach((ch, c) => (ch === 'o' ? red : blue).push(`button[aria-label='${r + 1}段目 ${c + 1}列目に置く']`)));
  const steps = [{ eval: call(holdWatch), as: 'watch' }, { wait: 2500 }];
  for (let i = 0; i < red.length; i++) {
    steps.push({ click: red[i] }, { wait: 350 });
    if (blue[i]) steps.push({ click: blue[i] }, { wait: 350 });
  }
  put('hold-katamuki', [...steps, { eval: call(holdWait), as: 'stamp' }, { shot: 'end' }, { eval: call(holdJudge), as: 'result' }]);
}

/* ---------- 点と線: 数え上げの途中でふりかえり ---------- */
// 決着まで打ち、数え上げ（data-end-hold）が出たらすぐ「ふりかえり（最初から見る）」を押す。最初の盤の点（0）を3秒見張る
async function dotsReview() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = performance.now();
  while (performance.now() - t0 < 8500) {
    if (document.querySelector('#board [data-end-hold]')) {
      const b = [...document.querySelectorAll('#controls button')].find((x) => x.textContent.startsWith('ふりかえり'));
      if (!b) return 'no-review-button';
      b.click();
      window.__rv = [];
      const pts = () => [...document.querySelectorAll('#status .status-sub b.pl')].map((e) => e.textContent.trim()).join(' / ');
      for (let i = 0; i < 12; i++) { window.__rv.push(pts()); await sleep(250); }
      return 'reviewed';
    }
    const c = [...document.querySelectorAll('#board .dt-line.playable')];
    if (c.length) c[Math.floor(Math.random() * c.length)].click();
    await sleep(160);
  }
  return 'playing';
}
function dotsReviewJudge() {
  const rv = window.__rv;
  if (!rv?.length) throw new Error('NG ふりかえりを押せなかった');
  const nums = rv.map((t) => (t.match(/-?\d+/g) ?? []).map(Number));
  const r = { first: rv[0], last: rv[rv.length - 1], changed: rv.some((t) => t !== rv[0]), allZero: nums.every((a) => a.length > 0 && a.every((v) => v === 0)) };
  if (r.changed || !r.allZero) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
put('dots-review', [{ wait: 2500 }, ...turns(dotsReview, undefined, 4), { shot: 'review' }, { eval: call(dotsReviewJudge), as: 'result' }]);

/* ---------- 点と線: どくろの −2 が遅れて着いても二重に引かない ---------- */
// 数え上げの「−2」（.fly-text）の動きを止め、着いたことにする時計（setTimeout の 1000ms＝600ms＋400ms）を 4秒遅らせる。数え上げが終わった点と、遅れて着いたあとの点を比べる
function skullSetup() {
  const orig = window.setTimeout;
  window.__lateLand = 0;
  window.setTimeout = function (fn, ms, ...a) {
    if (window.__slowLand && ms === 1000 && typeof fn === 'function') { window.__lateLand++; return orig.call(this, fn, ms + 4000, ...a); }
    return orig.call(this, fn, ms, ...a);
  };
  new MutationObserver((ms) => {
    if (!window.__slowLand) return;
    for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('fly-text') && n.textContent.includes('−2')) requestAnimationFrame(() => n.getAnimations().forEach((x) => x.pause()));
  }).observe(document.body, { childList: true });
  return 'ok';
}
async function skullTurn() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = performance.now();
  while (performance.now() - t0 < 8500) {
    const st = document.querySelector('#status')?.textContent ?? '';
    if (/最後の線を引いた|勝ち|引き分け/.test(st) || document.querySelector('#board [data-end-hold]')) return 'end';
    // 自分の番の最後の1本の前で「遅らせる」を付ける（数え上げは最後の線のあとに始まる）
    const c = [...document.querySelectorAll('#board .dt-line.playable')];
    if (c.length) {
      if (document.querySelectorAll('#board .dt-line:not(.on)').length <= 2) window.__slowLand = true;
      c[Math.floor(Math.random() * c.length)].click();
    }
    await sleep(300);
  }
  return 'playing';
}
async function skullWatch() {
  window.__slowLand = true;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pts = () => [...document.querySelectorAll('#status .status-sub b.pl')].map((e) => e.textContent.trim()).join(' / ');
  for (let i = 0; i < 30 && !document.querySelector('.end-stamp'); i++) await sleep(250);
  await sleep(500);
  window.__afterCount = pts();
  return window.__afterCount;
}
async function skullJudge() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(5500); // 遅らせた「−2」が着くまで
  const pts = () => [...document.querySelectorAll('#status .status-sub b.pl')].map((e) => e.textContent.trim()).join(' / ');
  const skulls = document.querySelectorAll('#board .dt-box.skull, #board [class*="skull"]').length;
  const r = { afterCount: window.__afterCount, afterLate: pts(), lateLand: window.__lateLand, skulls };
  if (!r.lateLand) throw new Error('NG 遅らせた −2 が無かった（どくろが閉じられていない？）' + JSON.stringify(r));
  if (r.afterCount !== r.afterLate) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
put('dots-skull', [{ eval: call(skullSetup), as: 'setup' }, { wait: 2500 }, ...turns(skullTurn, undefined, 8), { eval: call(skullWatch), as: 'count' }, { eval: call(skullJudge), as: 'result' }, { shot: 'end' }]);

/* ---------- 対局の履歴の帯 ---------- */
// マルバツを参りましたで終え、もう一回で次へ。9局ためたら待合室へ
async function ttGive() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 30; i++) {
    const give = [...document.querySelectorAll('#controls button, #menu button, .room-menu button')].find((b) => b.textContent.includes('参りました'));
    const again = document.querySelector('button.again-ok');
    if (again?.checkVisibility({ visibilityProperty: true }) && !again.disabled) { again.click(); await sleep(2800); return 'again'; } // 判子を待つ間は段が見えない
    if (give) {
      give.click();
      await sleep(400);
      const yes = [...document.querySelectorAll('.ask-pop button, .invite-pop button, [role=dialog] button')].find((b) => /参りました|負けを認める|はい|する/.test(b.textContent) && !/やめ|続け/.test(b.textContent));
      if (yes) yes.click();
      await sleep(1500);
      return 'gave';
    }
    await sleep(300);
  }
  return 'stuck';
}
async function histOpen() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const d = document.querySelector('details.lobby-history');
  if (!d) return 'no-history';
  d.open = true;
  d.dispatchEvent(new Event('toggle'));
  await sleep(800);
  const strip = document.querySelector('.hist-strip');
  return { cards: strip?.children.length, scrollW: strip?.scrollWidth, clientW: strip?.clientWidth, left: strip?.scrollLeft };
}
async function histPick() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const strip = document.querySelector('.hist-strip');
  strip.scrollLeft = 0;
  strip.dispatchEvent(new Event('scroll'));
  await sleep(300);
  const before = strip.scrollLeft;
  strip.children[0].click(); // いちばん古い札
  await sleep(1200);
  const s2 = document.querySelector('.hist-strip');
  window.__hist = { before, after: s2.scrollLeft, max: s2.scrollWidth - s2.clientWidth, same: s2 === strip };
  return window.__hist;
}
function histJudge() {
  const r = window.__hist;
  if (!r || r.max < 20) throw new Error('NG 帯が横に送れるほど長くない ' + JSON.stringify(r));
  if (r.after > 20) throw new Error('NG 押したあと帯が右へ戻った ' + JSON.stringify(r));
  return r;
}
put('hist-strip', [{ wait: 2500 }, ...turns(ttGive, undefined, 18), { eval: "(() => { const b = [...document.querySelectorAll('button')].find((x) => /待合室へ/.test(x.textContent)); b?.click(); return !!b; })()", as: 'toLobby' }, { wait: 1500 },
  { eval: "(() => { const y = [...document.querySelectorAll('[role=alertdialog] button, [role=dialog] button')].find((b) => /戻る|待合室/.test(b.textContent) && !/やめ/.test(b.textContent)); y?.click(); return !!y; })()", as: 'confirm' }, { wait: 2500 },
  { eval: call(histOpen), as: 'open' }, { eval: call(histPick), as: 'pick' }, { shot: 'hist' }, { eval: call(histJudge), as: 'result' }]);

/* ---------- 招待の QR を Enter で戻す ---------- */
put('qr-enter', [{ wait: 2500 }, { click: '.dock-inv, #btn-invite:not([hidden])' }, { waitFor: '.invite-qr.can-zoom' }, { click: '.invite-qr.can-zoom' }, { waitFor: '.qr-full' }, { wait: 400 },
  { eval: "(() => ({ open: !!document.querySelector('.qr-full'), focus: document.activeElement?.className ?? null }))()", as: 'opened' },
  { press: 'Enter' }, { wait: 800 }, { shot: 'after-enter' },
  { eval: "(() => { const r = { full: !!document.querySelector('.qr-full'), invite: !!document.querySelector('.invite-qr') }; if (r.full) throw new Error('NG Enter で戻らない ' + JSON.stringify(r)); return r; })()", as: 'result' }]);

/* ---------- 輪投げ・ボウリング: 離した所から投げる ---------- */
// 自分の番に、canvas の (x0, y0) を押し、上へなでる（横は x0 のまま）→ 最後に x1 の所で離す（離す所へは動かさない）。送った手の横の位置を見る
async function waitTurn() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let t = 0; t < 34; t++) { if (/あなたのターン/.test(document.querySelector('#status')?.textContent ?? '')) return 'mine'; await sleep(250); }
  return 'not yet';
}
async function releaseThrow(a) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!/あなたのターン/.test(document.querySelector('#status')?.textContent ?? '')) throw new Error('NG 自分の番が来なかった');
  await sleep(1400);
  window.__upAt = window.__sent.length;
  const c = document.querySelector('#board canvas');
  const r = c.getBoundingClientRect();
  const w = r.width;
  let x = r.left + a.x0 * w, y = r.top + a.y0 * w;
  const ev = (t, xx = x) => c.dispatchEvent(new PointerEvent(t, { clientX: xx, clientY: y, pointerId: 1, bubbles: true, isPrimary: true, pointerType: 'touch' }));
  ev('pointerdown');
  for (let i = 0; i < 6; i++) { await sleep(16); y -= a.dy * w; ev('pointermove'); }
  await sleep(16);
  y -= a.dy * w;
  ev('pointerup', r.left + a.x1 * w);
  await sleep(2500);
  return 'thrown';
}
function releaseJudge(a) {
  // 自分の番の間に送った手（CPU はそのあいだ投げない）
  const mv = window.__sent.slice(window.__upAt ?? 0).map(([, t]) => t).filter((t) => t.includes(`"t":"${a.t}"`));
  const m = mv.map((t) => t.match(new RegExp(`"${a.key}":(-?\\d+)`))?.[1]).filter(Boolean).map(Number);
  const r = { sent: m, want: a.want, old: a.old };
  if (!m.length) throw new Error('NG 投げた手が送られていない ' + JSON.stringify(r));
  if (Math.abs(m[0] - a.want) > a.tol) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
// 輪投げ: sx は横幅を 10000 とした整数（0.1〜0.9 にそろえる）。押す 0.35 → 離す 0.7
put('wanage-release', [{ eval: call(sentWatch), as: 'watch' }, { wait: 2500 }, ...turns(waitTurn, undefined, 3), { eval: call(releaseThrow, { x0: 0.35, x1: 0.7, y0: 1.42, dy: 0.04 }), as: 'throw' },
  { eval: call(releaseJudge, { t: 'toss', key: 'sx', want: 7000, old: 3500, tol: 150 }), as: 'result' }]);

// ボウリング: 手に横の位置は入らない（倒れたピンだけ）。投げた直後に描く玉の丸（arc の半径が BALL_R＝0.07 の物）の中心から、玉が出た横の位置を読む
function ballWatch() {
  window.__balls = [];
  const orig = CanvasRenderingContext2D.prototype.arc;
  CanvasRenderingContext2D.prototype.arc = function (x, y, r, ...a) {
    if (window.__afterUp && r > 0) {
      const c = this.canvas;
      const k = [c.getBoundingClientRect().width, c.width].find((w) => Math.abs(r / w - 0.07) < 0.004);
      if (k) window.__balls.push(Math.round((x / k) * 1000) / 1000);
    }
    return orig.call(this, x, y, r, ...a);
  };
  return 'ok';
}
async function bowlThrow(a) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(1500);
  const c = document.querySelector('#board canvas');
  const r = c.getBoundingClientRect();
  const w = r.width;
  let y = r.top + 1.7 * w;
  const x = r.left + a.x0 * w;
  const ev = (t, xx = x) => c.dispatchEvent(new PointerEvent(t, { clientX: xx, clientY: y, pointerId: 1, bubbles: true, isPrimary: true, pointerType: 'touch' }));
  ev('pointerdown');
  for (let i = 0; i < 6; i++) { await sleep(16); y -= 0.04 * w; ev('pointermove'); }
  await sleep(16);
  y -= 0.04 * w;
  window.__afterUp = true;
  ev('pointerup', r.left + a.x1 * w);
  await sleep(400);
  window.__afterUp = false;
  const first = window.__balls[0] ?? null;
  window.__bowl = { first, want: a.x1, old: a.x0, n: window.__balls.length };
  if (first === null || Math.abs(first - a.x1) > 0.03) throw new Error('NG ' + JSON.stringify(window.__bowl));
  return window.__bowl;
}
put('bowling-release', [{ eval: call(ballWatch), as: 'watch' }, { wait: 2500 }, { eval: call(bowlThrow, { x0: 0.35, x1: 0.7 }), as: 'result' }, { shot: 'thrown' }]);

/* ---------- テーブルクロス引き: つかんだ知らせは1秒に1回まで ---------- */
async function clothGrabs() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let t = 0; t < 36 && !/あなたのターン/.test(document.querySelector('#status')?.textContent ?? ''); t++) await sleep(250);
  await sleep(1500);
  const c = document.querySelector('#board canvas');
  const r = c.getBoundingClientRect();
  const x = r.left + 0.5 * r.width, y = r.top + 0.95 * r.width; // 台の手前に垂れたクロス（tools/probes/cloth-pull.mjs と同じ所）
  const n0 = window.__sent.length;
  const t0 = performance.now();
  for (let i = 0; i < 10; i++) { // 2秒の間に押して離すを10回（なでないので引かない）
    c.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, pointerId: 2 + i, bubbles: true, isPrimary: true }));
    await sleep(60);
    c.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y, pointerId: 2 + i, bubbles: true, isPrimary: true }));
    await sleep(140);
  }
  window.__grab = { ms: Math.round(performance.now() - t0), grabs: window.__sent.slice(n0).filter(([, t]) => /"g":1\b/.test(t)).length };
  return window.__grab;
}
function clothGrabJudge() {
  const r = window.__grab;
  if (!r || r.grabs < 1 || r.grabs > Math.ceil(r.ms / 1000)) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
put('cloth-grab', [{ eval: call(sentWatch), as: 'watch' }, { wait: 2500 }, { eval: call(clothGrabs), as: 'grabs' }, { eval: call(clothGrabJudge), as: 'result' }]);

/* ---------- 早送り: CPU だけになっても前の人の動きを見せ終わってから ---------- */
// 自分の番が来るたびに投げる（引く）。自分の最後の手のあと、ホスト（自分の端末）が送った CPU の手の間を見る
async function ffTurn(a) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const t0 = performance.now();
  // 自分の番は、点数の札の「自分（.me）」に番の印（.turn）が付いているかで見る（状態の欄の「あなたのターン」は、引く動きの間も残っていて、番でないときに押していた）。
  // 1回の eval は 10秒まで: 探すのは 6秒、押す前と後に 1秒ずつ
  while (performance.now() - t0 < 6000) {
    const st = document.querySelector('#status')?.textContent ?? '';
    const chip = document.querySelector('#board .cc-opp.me');
    if (chip) window.__myP = [...chip.parentElement.children].indexOf(chip); // 札は席の順に並ぶ（party.js の scoreChips）
    if ((/勝ち|引き分け/.test(st) || document.querySelector('button.again-ok')) && !chip?.classList.contains('turn')) return 'end'; // 結果の画面（テーブルクロス引きの状態の欄には「勝ち」が出ない）
    if (chip?.classList.contains('turn') && !window.__busy) {
      window.__busy = true;
      await sleep(1000);
      const c = document.querySelector('#board canvas');
      const r = c.getBoundingClientRect();
      const w = r.width;
      let x = r.left + a.x * w, y = r.top + a.y0 * w;
      const ev = (t) => c.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, pointerId: 1, bubbles: true, isPrimary: true }));
      ev('pointerdown');
      for (let i = 0; i < 6; i++) { await sleep(16); y += a.dy * w; ev('pointermove'); }
      await sleep(16);
      y += a.dy * w;
      ev('pointerup');
      window.__mine = (window.__mine ?? 0) + 1;
      await sleep(1000);
      window.__busy = false;
      return 'moved ' + window.__mine;
    }
    await sleep(200);
  }
  return 'waiting';
}
function ffJudge(a) {
  // 手の知らせ（type move）の時刻と、それが自分（me）の手か。最後の自分の手より後の手の間を見る
  const me = window.__sent.find(([, t]) => /"type":"hello"|"from":"/.test(t))?.[1].match(/"from":"([^"]+)"/)?.[1] ?? null;
  // 手の知らせ（main.js の sendMoves）は、それまでの手の一覧ぜんぶを送る。一覧の長さごとに最初に送った時刻と、最後の手（新しく足した手）の席を取る。
  // 決着の手は、部屋の状態の知らせと1回の送りにまとまって出る（JSON が2つ続く）ので、先頭の1つだけ読む
  const firstJson = (t) => {
    let d = 0, q = false, esc = false;
    for (let i = 0; i < t.length; i++) {
      const c = t[i];
      if (q) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') q = false; continue; }
      if (c === '"') q = true;
      else if (c === '{') d++;
      else if (c === '}' && --d === 0) { try { return JSON.parse(t.slice(0, i + 1)); } catch { return null; } }
    }
    return null;
  };
  const seenN = new Set();
  const moves = [];
  for (const [ms, t] of window.__sent) {
    if (!/"type":"move"/.test(t)) continue;
    const j = firstJson(t);
    const last = j?.moves?.[j.moves.length - 1];
    if (!last || last.t !== a.t || seenN.has(j.moves.length)) continue;
    seenN.add(j.moves.length);
    moves.push({ ms, p: last.p });
  }
  const mineP = window.__myP;
  const lastMine = moves.map((m, i) => (m.p === mineP ? i : -1)).filter((i) => i >= 0).pop();
  const after = lastMine === undefined ? [] : moves.slice(lastMine);
  const gaps = after.slice(1).map((m, i) => m.ms - after[i].ms);
  const ended = !!document.querySelector('button.again-ok'); // 結果の画面（もう一回）まで進んだ
  const r = { me, myP: mineP, moves: moves.length, ps: moves.map((m) => m.p).join(''), cpuAfterMine: after.length - 1, gaps, min: a.min, ended };
  if (mineP === undefined || mineP === null) throw new Error('NG 自分の席が分からない ' + JSON.stringify(r));
  if (!ended) throw new Error('NG 対局が最後まで進まなかった（自分の最後の手のあとが CPU だけの間か分からない） ' + JSON.stringify(r));
  if (!gaps.length) throw new Error('SKIP 自分が最後に打つ並びだった（CPU だけの間が無い）' + JSON.stringify(r));
  if (gaps.some((g) => g < a.min)) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
// テーブルクロス引き: 手前のクロス (0.5, 0.95) を手前（下）へなでる。CPU の手の間は、早送りの 0.2秒でなく前の人の動きの長さ（ffDelay＝cpuDelay−0.7秒。1秒を超える）
put('ff-cloth', [{ eval: call(sentWatch), as: 'watch' }, { wait: 2500 }, ...turns(ffTurn, { x: 0.5, y0: 0.95, dy: 0.05 }, 24), { wait: 3000 },
  { eval: call(ffJudge, { t: 'pull', min: 1000 }), as: 'result' }]);
// 輪投げ: 上へなでて投げる。CPU の手の間は ffDelay（0.2＋0.9＋0.65＝1.75秒）
put('ff-wanage', [{ eval: call(sentWatch), as: 'watch' }, { wait: 2500 }, ...turns(ffTurn, { x: 0.5, y0: 1.42, dy: -0.04 }, 22), { wait: 3000 },
  { eval: call(ffJudge, { t: 'toss', min: 1500 }), as: 'result' }]);

/* ---------- 輪投げ: 読み込み直しても前の一言を出し直さない ---------- */
// canvas に字を描く（最大の幅つきの fillText）たびに覚える。投げたあとの一言を覚え、自分の番が来たら読み込み直して、その字がまた描かれないかを見る
function msgWatch() {
  window.__msgs = [];
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (t, x, y, mw) {
    if (mw !== undefined && typeof t === 'string' && t.length > 2) window.__msgs.push([Math.round(performance.now()), t]);
    return orig.call(this, t, x, y, mw);
  };
  return 'ok';
}
async function wanageThrowOnce() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let t = 0; t < 30 && !/あなたのターン/.test(document.querySelector('#status')?.textContent ?? ''); t++) await sleep(250);
  await sleep(1400);
  const c = document.querySelector('#board canvas');
  const r = c.getBoundingClientRect();
  const w = r.width;
  let x = r.left + 0.5 * w, y = r.top + 1.42 * w;
  const ev = (t) => c.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, pointerId: 1, bubbles: true, isPrimary: true }));
  ev('pointerdown');
  for (let i = 0; i < 6; i++) { await sleep(16); y -= 0.04 * w; ev('pointermove'); }
  await sleep(16); y -= 0.04 * w; ev('pointerup');
  return 'thrown';
}
// 自分の番は、点数の札の「自分（.me）」に番の印（.turn）が付いているかで見る（状態の欄の「あなたのターン」は、輪が飛んでいる間も残る）。
// 1回の eval は 10秒までなので、自分の番が外れるのを待つ・来るのを待つ（2回）・一言を覚える、に分ける
async function waitMine(a) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const mine = () => !!document.querySelector('#board .cc-opp.me.turn');
  for (let t = 0; t < 34 && mine() !== a.want; t++) await sleep(250);
  return mine();
}
function saveSeen() {
  sessionStorage.setItem('__seenMsgs', JSON.stringify([...new Set(window.__msgs.map(([, t]) => t))]));
  return JSON.parse(sessionStorage.getItem('__seenMsgs'));
}
async function afterReload() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let t = 0; t < 30 && !document.querySelector('#board canvas'); t++) await sleep(200);
  await sleep(3000);
  const seen = JSON.parse(sessionStorage.getItem('__seenMsgs') ?? '[]');
  const again = window.__msgs.map(([, t]) => t).filter((t) => seen.includes(t) && !/ターン|なでて投げる/.test(t)); // 操作の案内（自分の番にいつも出る）は数えない
  const r = { seen, drawnAfterReload: [...new Set(window.__msgs.map(([, t]) => t))], again: [...new Set(again)], myTurn: /あなたのターン/.test(document.querySelector('#status')?.textContent ?? '') };
  if (!seen.some((t) => /: /.test(t))) throw new Error('NG 投げたあとの一言（名前: 結果）を覚えられなかった ' + JSON.stringify(r));
  if (r.again.length) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
put('wanage-reload', [{ eval: call(msgWatch), as: 'watch' }, { wait: 2500 }, { eval: call(wanageThrowOnce), as: 'throw' }, { eval: call(waitMine, { want: false }), as: 'off' }, { eval: call(waitMine, { want: true }), as: 'on' }, { eval: call(waitMine, { want: true }), as: 'on2' },
  { wait: 3500 }, { eval: call(saveSeen), as: 'seen' }, // 3.5秒: 最後の投げの一言が消えるまで
  { eval: 'location.href', as: 'url' }, { eval: 'location.reload(), 1', as: 'reload' }, { wait: 1500 }, { eval: call(msgWatch), as: 'watch2' }, { eval: call(afterReload), as: 'result' }, { shot: 'after-reload' }]);
