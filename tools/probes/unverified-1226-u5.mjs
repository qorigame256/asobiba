// docs/未確認のもの.md の、演出（UI・UX の25・27・29回目など）の「相手の画面でも出るか」「動きを減らす設定の端末で動かないか」を確かめる（2026-12-26。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1226-u5.mjs [名前 …]（1本 20〜80秒）
//   join-fly  … ダウトの相乗り（人2人と CPU 2人）: 場の札が引き取る人の席へ・捨てる札が捨て札へ飛ぶのが、ゲストの画面でも出る
//   ksg-slow  … 消しゴム落とし（人2人と CPU 1人）: 決着のスローをホストが途中で押すとすぐ終わって金の輪と判子が出る。動きを減らす設定のゲストには暗転も流し直しも出ず、結果は出る
//   ts-rep    … テーブルサッカー（人2人）: ゴールの流し直しがゲストの画面でも同じ順に出て、決着の点では流し終わってから判子が出る。動きを減らす設定の間は流し直さない
//   ht-force  … ひたいカード（人2人と CPU 1人・取り替えさせる）: 替えさせられたゲストの画面で、札が裏向きのまま出て行き、新しい札が裏向きで入る（自分の札の数字は出ない）
//   calm-view … 動きを減らす設定で、UI・UX の27回目の場面（uiux27-view.mjs の8つ）と25回目の場面（すべる矢印・飛ぶ石・⚔・札の入れ替え）と、ためてビームの帯が動かず、出る字はふつうの設定と同じ
//   calm-lobby … 動きを減らす設定で、待合室の「招待する」の輪・人が入ったときの丸の跳ね・小窓のせり上がりが出ず、小窓は開いて戻るで閉じる
//   calm-again … 動きを減らす設定で、もう一回の帯と脈打ちが出ず、「残り ◯秒」の字が1秒ずつ減る
//   ad-late   … 同じ待合室で、待合室を開いたあとに広告の帯が出たとき（2026-12-26 の時点では、お知らせが段の上の縁に 9px かかって NG）
//   ad-toast  … アプリ版の広告の帯（--ad-h）が 50px・90px のとき、お知らせ3枚が帯にも下に留めた段にも重ならない（待合室の上と一番下・対局の画面）
// 動きの測り方: 描き替えごとに、盤とそのまわりの物の位置・大きさ・濃さを書き留め、前の描き替えと違ったこまを数える（window.__mv）。CSS の動き・台本の動きの名前は document.getAnimations() から拾う。
// 壊す確認の計画は tools/break-plans/unverified-1226-u5.json。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, q, waitFor, startGame, grabState, armStamp } from '../probe-kit.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const g = (n) => ['--guests', String(n)], c = (n) => ['--cpus', String(n)], r = (...a) => a.flatMap((x) => ['--rule', x]);
export const checks = {
  'join-fly': { game: 'doubt', args: [...g(1), ...c(2), ...r('join=true')], max: 170 },
  'ksg-slow': { game: 'keshigomu', args: [...g(1), ...r('rounds=1')], max: 170 },
  'ts-rep': { game: 'tsoccer', args: [...g(1), ...r('points=3')], max: 170 },
  'ht-force': { game: 'hitai', args: [...g(1), ...c(1), ...r('force=true')], max: 120 },
  'calm-view': { game: 'doubt', args: g(0), max: 170 },
  'calm-lobby': { game: 'daifugo', args: g(0), max: 120 },
  'calm-again': { game: 'tictactoe', args: g(1), max: 120 },
  'ad-toast': { game: 'gomoku', args: g(1), max: 150 },
  'ad-late': { game: 'gomoku', args: g(1), max: 90 },
};
export default kit({ 'join-fly': joinFly, 'ksg-slow': ksgSlow, 'ts-rep': tsRep, 'ht-force': htForce, 'calm-view': calmView, 'calm-lobby': calmLobby, 'calm-again': calmAgain, 'ad-toast': adToast, 'ad-late': (ctx) => adToast(ctx, true) });
const QUICK = process.env.U5_QUICK === '1'; // 壊す確認で、狙いの所だけを短く流す

/* ---------- 部品 ---------- */
const calm = (p, on) => p.emulateMedia({ reducedMotion: on ? 'reduce' : 'no-preference' });
// 描き替えごとに、動いた物を書き留める。window.__mv = { moved: 前のこまと違ったこまの数, who: { class: 動いたこまの数 }, anims: { 動きの名前と付いた物: 見たこまの数 }, t0 }
const SPY = () => {
  if (window.__mv) return;
  const fresh = () => ({ t0: performance.now(), frames: 0, moved: 0, who: {}, anims: {}, first: null, last: null });
  window.__mv = fresh();
  window.__mvReset = () => { const v = window.__mv; window.__mv = fresh(); prev = null; return v; };
  let prev = null;
  const cn = (e) => (e?.className?.baseVal ?? e?.className ?? '').toString().trim().split(/\s+/).slice(0, 3).join('.');
  const name = (e) => cn(e) || `${cn(e.parentElement)}>${e.tagName.toLowerCase()}`;
  const small = document.createElement('canvas'); small.width = small.height = 16;
  const sg = small.getContext('2d', { willReadFrequently: true });
  const all = () => {
    const L = [];
    const roots = [document.getElementById('board'), ...[...(document.body?.children ?? [])].filter((x) => !['SCRIPT', 'STYLE', 'MAIN'].includes(x.tagName) && x.id !== 'board')].filter(Boolean);
    for (const x of roots) for (const e of [x, ...x.querySelectorAll('*')]) if (!e.closest('.pt-timebar')) L.push(e); // 残り時間の帯（party.js の timeBar）は時計なので数えない
    return L;
  };
  const f = () => {
    const M = window.__mv;
    M.frames++;
    for (const a of document.getAnimations()) {
      const e = a.effect?.target;
      if (!e || a.playState !== 'running' || !(a.effect.getComputedTiming().activeDuration > 30)) continue;
      const k = `${a.animationName ?? (a.transitionProperty ? `変化:${a.transitionProperty}` : '台本の動き')}｜${name(e)}${a.effect.pseudoElement ?? ''}`;
      M.anims[k] = (M.anims[k] ?? 0) + 1;
    }
    const es = all();
    const now = es.map((e) => {
      const b = e.getBoundingClientRect(), s = getComputedStyle(e);
      let v = `${Math.round(b.left * 2)},${Math.round(b.top * 2 + scrollY * 2)},${Math.round(b.width * 2)},${Math.round(b.height * 2)},${Math.round(s.opacity * 50)},${s.strokeDashoffset}`;
      if (e.tagName === 'CANVAS' && e.width) { try { sg.clearRect(0, 0, 16, 16); sg.drawImage(e, 0, 0, 16, 16); v += sg.getImageData(0, 0, 16, 16).data.join(); } catch { /* 読めない canvas は見ない */ } }
      return [e, v];
    });
    if (prev) {
      const old = new Map(prev);
      const ch = now.filter(([e, v]) => old.has(e) && old.get(e) !== v);
      if (ch.length) { M.moved++; M.first ??= Math.round(performance.now() - M.t0); M.last = Math.round(performance.now() - M.t0); for (const n of new Set(ch.map(([e]) => name(e)))) M.who[n] = (M.who[n] ?? 0) + 1; }
    }
    prev = now;
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
};
// 見えている字（薄い・消えている物を除く）
const VIS = () => {
  const root = document.getElementById('board'), w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), out = [];
  while (w.nextNode()) {
    const t = w.currentNode.textContent.replace(/\s+/g, ' ').trim();
    if (!t || w.currentNode.parentElement.closest('style, script')) continue;
    let op = 1;
    for (let x = w.currentNode.parentElement; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x); op *= Number(s.opacity); if (s.visibility === 'hidden' || s.display === 'none') op = 0; }
    const b = w.currentNode.parentElement.getBoundingClientRect();
    if (op > 0.5 && b.width > 0 && b.height > 0) out.push(t);
  }
  return out;
};
const top = (o, n = 8) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k}×${v}`);
// 動く名前だけ（色・影だけの変化は数えない）
const moving = (m) => Object.keys(m.anims).filter((k) => !/^変化:(color|background|border|box-shadow|outline|fill|stroke$)/.test(k));
// 引いた札が弾む動き（.bj-cards .pcard.pop。0.3秒）は、27回目の演出とは別の前からの動きで、動きを減らす設定でも止まっていない（2026-12-26 に見つけた。直したら、この除外を外す）
const KNOWN_POP = /^pop｜pcard/;

/* ---------- ダウトの相乗り ---------- */
// CPU はダウトしない（押す人を人2人だけにして、どの札をだれが引き取るかを決める）。人2人は自分の番に CPU と同じ考え方で出し、
// CPU が出した札が本当（うそ）で場の札が4枚以上のときに、2人ともダウトを押す
async function joinFly(ctx) {
  const { host, guests: [gst], pages, ok, shot, sleep, timeLeft, overTime } = ctx;
  for (const p of pages) { await grabState(p, 'doubt'); await armStamp(p); }
  await q(host, () => { const G = window.__G, cpu = G.cpu; G.cpu = function (s, p) { const m = cpu.apply(this, arguments); return m?.t === 'doubt' ? { t: 'pass', w: s.plays } : m; }; G.cpuDelay = (s) => (s.reveal && s.reveal.by !== null ? 2500 : 350); });
  await startGame(ctx);
  // 飛んでいる伏せた札の位置を描き替えごとに
  for (const p of pages) await q(p, () => {
    window.__fly = [];
    const f = () => {
      const es = [...document.querySelectorAll('.db-flyc')];
      if (es.length) {
        const s = window.__s, chip = (n) => document.querySelector(`#board .cc-opp[data-seat="${n}"]`)?.getBoundingClientRect(), mid = (b) => b && [b.left + b.width / 2, b.top + b.height / 2];
        window.__fly.push({ t: performance.now(), plays: s.plays, me: window.__o.me, phase: s.phase, takes: s.reveal?.takes ?? null, joined: s.reveal?.joined ?? null, tossed: s.reveal?.tossed ?? null,
          at: es.map((e) => mid(e.getBoundingClientRect())), chips: Object.fromEntries([...Array(s.n).keys()].map((n) => [n, mid(chip(n)) ?? null])),
          field: mid(document.querySelector('#board .db-field')?.getBoundingClientRect()), trash: mid(document.querySelector('#board .db-trash')?.getBoundingClientRect()) });
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  const got = { deal: null, toss: null };
  // 席の番号は始めるときに混ざるので、人の席を読んでおく（ダウトを押すのは CPU が出した札のときだけ）
  const human = [await q(host, () => window.__o.me), await q(gst, () => window.__o.me)];
  for (const p of pages) await q(p, (h) => { window.__human = h; }, human);
  const step = (p, want) => q(p, ([want]) => {
    const s = window.__s, o = window.__o, G = window.__G;
    if (!s || !o || !o.canMove || !G.canAct(s, o.me)) return null;
    const key = `${s.plays}:${s.phase}`;
    if (window.__did === key) return null;
    window.__did = key;
    const rank = (c) => (/^j/.test(String(c)) ? 0 : Number(String(c).slice(1)));
    if (s.phase === 'play') { o.onMove(G.cpu(s, o.me)); return 'play'; }
    if (s.phase === 'toss') { o.onMove({ t: 'toss', w: s.plays, c: s.hands[o.me][0] }); return 'toss'; }
    const lie = !s.played.cards.every((x) => rank(x) === s.played.num);
    if (want[lie ? 'toss' : 'deal'] && !window.__human.includes(s.played.p) && s.pile.length >= 4) { o.onMove({ t: 'doubt', w: s.plays, ms: 700 + o.me * 90 }); return lie ? 'うそにダウト' : '本当にダウト'; }
    o.onMove({ t: 'pass', w: s.plays });
    return 'pass';
  }, [want]);
  const read = (p) => q(p, () => window.__fly.splice(0));
  const kept = { host: [], gst: [] };
  let shots = 0, late = null;
  while (timeLeft() > 0 && !(got.deal && got.toss)) {
    const want = { deal: !got.deal, toss: !got.toss };
    await Promise.all([step(host, want), step(gst, want)]);
    if (shots < 2 && await q(gst, () => window.__fly.length > 0 && document.querySelector('.db-flyc') !== null)) { shots++; await shot(gst, `join-fly-${shots}`); }
    const a = await read(gst), b = await read(host);
    kept.gst.push(...a); kept.host.push(...b);
    for (const kind of ['deal', 'toss']) if (!got[kind]) {
      const L = kept.gst.filter((x) => (kind === 'deal' ? x.takes : x.tossed?.length));
      if (L.length && (await q(gst, () => document.querySelectorAll('.db-flyc').length)) === 0) got[kind] = { gst: L, host: kept.host.filter((x) => (kind === 'deal' ? x.takes : x.tossed?.length)) };
    }
    const rv = await q(gst, () => { const x = window.__s?.reveal; return x && x.joined?.length > 1 ? { plays: window.__s.plays, kind: x.takes ? 'deal' : x.tossed?.length && window.__s.phase !== 'toss' ? 'toss' : null } : null; });
    if (rv?.kind && !got[rv.kind]) { const k = `${rv.kind}:${rv.plays}`; if (late?.k !== k) late = { k, at: Date.now() }; else if (Date.now() - late.at > 1600 && !kept.gst.some((x) => x.plays === rv.plays)) got[rv.kind] = { gst: [], host: kept.host.filter((x) => x.plays === rv.plays) }; }
    if (await q(host, () => !!window.__stamp)) break;
    await sleep(120);
  }
  if (!(got.deal && got.toss)) overTime(`本当と、うその両方に2人が乗る（いま ${Object.keys(got).filter((k) => got[k]).join('・') || 'なし'}）`);
  const near = (a, b, d) => !!a && !!b && Math.hypot(a[0] - b[0], a[1] - b[1]) <= d;
  const info = {};
  for (const [kind, label] of [['deal', '本当（場の札 → 引き取る人）'], ['toss', 'うそ（捨てる人 → 捨て札）']]) {
    const G = got[kind];
    if (!G) continue;
    for (const [w, who] of [['gst', 'ゲスト'], ['host', 'ホスト']]) {
      const L = G[w].filter((x) => x.plays === G[w][0].plays);
      const F = L[0], E = L.at(-1), other = human.find((h) => h !== F?.me);
      if (!L.length) { ok(`${label}: ${who}の画面で飛ぶ`, false, 'こま0'); continue; }
      // 捨てる札は、捨てた人みんなの名前の札から（自分の名前の札からも）1枚ずつ飛ぶ。引き取る札は、もう1人の名前の札へ（自分の分は手札へ入る別の動き）
      const starts = kind === 'deal' ? F.at.map(() => F.field) : F.tossed.map((n) => F.chips[n]), goal = kind === 'deal' ? E.chips[other] : E.trash;
      const dist = L.map((x) => Math.min(...x.at.map((v) => Math.hypot(v[0] - goal[0], v[1] - goal[1]))));
      info[`${kind}-${w}`] = { こま: L.length, 枚: F.at.length, 長さms: Math.round(E.t - F.t), 始め: F.at[0].map(Math.round), 終わり: E.at[0].map(Math.round), 行き先: goal.map(Math.round), takes: F.takes, joined: F.joined, tossed: F.tossed };
      ok(`${label}: ${who}の画面で、もう1人の札が飛ぶ`, L.length >= 8 && E.t - F.t > 350, info[`${kind}-${w}`]);
      ok(`${label}: ${who}の画面の始まりと着く所`, F.at.length >= (kind === 'deal' ? 1 : 2) && F.at.every((v, k) => near(v, starts[k], 90)) && near(E.at.at(-1), goal, 14), [starts, info[`${kind}-${w}`]]);
      ok(`${label}: ${who}の画面で行き先へ近づき続ける`, dist.every((v, k) => !k || v <= dist[k - 1] + 2), dist.map(Math.round));
    }
  }
  return info;
}

/* ---------- 消しゴム落としの決着のスロー ---------- */
async function ksgSlow(ctx) {
  const { host, guests: [gst], pages, ok, shot, sleep, timeLeft, overTime } = ctx;
  for (const p of pages) { await grabState(p, 'keshigomu'); await armStamp(p); }
  await calm(gst, true);
  await startGame(ctx);
  for (const p of pages) await q(p, async () => {
    const m = await import(new URL('js/games/keshigomu.js', location.href).href);
    window.__ksg = m;
    // 描いた字・暗転（rgba(20,12,6,…) の塗り）・決めた人を囲む金の輪（#ffd34d の円。自分の消しゴムの印は同じ色の四角なので、円の線だけを見る）を、描く命令から読む
    const D = window.__draw = { txt: {}, dim: 0, ring: [], half: 0 };
    const P = CanvasRenderingContext2D.prototype, ft = P.fillText, fr = P.fillRect, st = P.stroke, arc = P.arc, bp = P.beginPath;
    let lastArc = null;
    P.fillText = function (t) { D.txt[t] ??= performance.now(); if (t === '0.5倍') D.half++; return ft.apply(this, arguments); };
    P.fillRect = function () { if (/^rgba\(20, 12, 6/.test(this.fillStyle)) D.dim++; return fr.apply(this, arguments); };
    P.beginPath = function () { lastArc = null; return bp.apply(this, arguments); };
    P.arc = function (x, y, rr) { lastArc = [x, y, rr]; return arc.apply(this, arguments); };
    P.stroke = function () { if (this.strokeStyle === '#ffd34d' && lastArc) D.ring.push([performance.now(), this.globalAlpha, ...lastArc]); return st.apply(this, arguments); };
    window.__rep = [];
    const f = () => { const v = m.peekUi(); if (v) { const L = window.__rep, x = `${v.phase}:${v.rep ? (v.rep.done ? '済' : '流') : '無'}`; if (L.at(-1)?.[1] !== x) L.push([performance.now(), x, v.rep]); } requestAnimationFrame(f); };
    f();
  });
  const peek = (p) => q(p, () => { const v = window.__ksg.peekUi(); return v && { phase: v.phase, rep: v.rep, me: v.me, alive: v.e[v.me]?.alive }; });
  const flick = (p) => q(p, () => { // 自分の消しゴムから、いちばん近い相手へ向けて、いっぱいに引いてはじく（keshigomu-fx-two.mjs の flickNear と同じ合図）
    const v = window.__ksg.peekUi();
    if (v.me === null || !v.e[v.me].alive) return;
    const me = v.e[v.me];
    const L = v.e.filter((e, k) => k !== v.me && e.alive).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
    if (!L.length) return;
    const cv = document.querySelector('#board canvas'), R = cv.getBoundingClientRect(), d = Math.hypot(L[0].x - me.x, L[0].y - me.y) || 1, ux = (L[0].x - me.x) / d, uy = (L[0].y - me.y) / d, x = R.left + R.width / 2, y = R.top + R.height / 2, len = R.width * 0.45;
    const ev = (t, k) => cv.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x - ux * len * k, clientY: y - uy * len * k }));
    ev('pointerdown', 0); ev('pointermove', 0.5); ev('pointermove', 1); ev('pointerup', 1);
  });
  let last = 0, pressed = null, v = null;
  const box = await host.locator('#board canvas').first().boundingBox();
  await q(host, () => { window.__press = null; document.addEventListener('pointerdown', (e) => { if (e.isTrusted && window.__draw.half) window.__press ??= { t: performance.now(), rep: window.__ksg.peekUi().rep }; }, { capture: true }); });
  while (timeLeft() > 0) {
    v = await peek(host);
    if (v?.phase === 'show' && v.rep && !v.rep.done) {
      // 暗くなって「0.5倍」が出た所（350ms のあと）で机を押す（押す場所と合図の受け取りは、はじく前に用意してある）
      await host.waitForFunction(() => window.__draw.half > 0, null, { timeout: 3000, polling: 'raf' }).catch(() => {});
      await host.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      const pr = await q(host, () => window.__press);
      pressed = { t: pr?.t ?? NaN, before: pr?.rep ?? null, len: (v.rep.to - v.rep.from) * 40 + 600 };
      break;
    }
    if (v?.phase === 'show' && !v.rep && (await peek(host))?.rep === null) break; // 動きの無い決着（机が狭くなって落ちた）。運なので流し直す
    if (v?.phase === 'end') break;
    if (v?.phase === 'play' && Date.now() - last > 1500) { last = Date.now(); await flick(host); } // はじくのはホストだけ（動いてぶつかって落ちる決着にする。机が狭くなって落ちた決着では流し直しが無い）
    await sleep(60);
  }
  if (!pressed) { if (timeLeft() <= 0) overTime('決着まで'); ok('前提: 決着のスローが流れる決着になる', false, v); return v; }
  await sleep(250);
  await shot(host, 'ksg-2-pressed');
  await shot(gst, 'ksg-2-guest');
  const doneAt = await q(host, () => window.__rep.find((x) => x[1].endsWith(':済'))?.[0] ?? null);
  const repAt = await q(host, () => window.__rep.find((x) => x[1] === 'show:流')?.[0] ?? null);
  const H = await q(host, () => window.__draw), G = await q(gst, () => window.__draw);
  const gRep = await q(gst, () => window.__rep.map((x) => x[1]));
  const endAll = [await waitFor(host, () => !!window.__stamp, null, 12000), await waitFor(gst, () => /勝ち|負け|\d位/.test(document.getElementById('status').innerText), null, 6000)]; // 動きを減らす設定では、判子は出さず（main.js の endStamp）上の知らせの字だけ
  const stampAt = await q(host, () => window.__stampAt);
  const gStatus = await q(gst, () => document.getElementById('status').innerText.replace(/\s+/g, ' '));
  const ringPre = H.ring.filter((x) => x[0] < pressed.t).length, ring = H.ring.find((x) => x[0] >= pressed.t);
  const natural = Math.round(pressed.len);
  const info = { 流し直しの長さms: natural, 押したのは始めてからms: Math.round(pressed.t - repAt), 押してから終わるまでms: doneAt && Math.round(doneAt - pressed.t), 押す前の輪: ringPre, 輪: ring && [Math.round(ring[0] - pressed.t), ...ring.slice(1).map((x) => Math.round(x * 100) / 100)], ホストの暗転: H.dim, ゲスト: { 暗転: G.dim, 半分の速さの字: G.half, 局面: gRep, 字: Object.keys(G.txt).slice(0, 12) }, 判子: await q(host, () => window.__stamp), ゲストの上の知らせ: gStatus };
  ok('前提: 押す前は、流し直しの途中（暗転あり・0.5倍）', pressed.before && !pressed.before.done && H.dim > 0 && H.half > 0 && pressed.t - repAt < natural - 300, info);
  ok('ホスト: 押すと、すぐ終わる（150ms 以内）', doneAt !== null && doneAt >= pressed.t && doneAt - pressed.t < 150, info);
  ok('ホスト: 押したあと、金の輪がすぐ付く', ringPre === 0 && !!ring && ring[0] - pressed.t < 200 && ring[1] > 0.95, info);
  ok('ホスト: 判子が出る', endAll[0] && stampAt > doneAt, info);
  ok('動きを減らす設定のゲスト: 暗転も流し直しも出ない', G.dim === 0 && G.half === 0 && !gRep.some((x) => x.endsWith(':流')), info);
  ok('動きを減らす設定のゲスト: 結果（だれが残ったか）は出る', Object.keys(G.txt).some((t) => /残った|勝ち/.test(t)) && endAll[1], info);
  await shot(host, 'ksg-3-end');
  return info;
}

/* ---------- テーブルサッカーのゴールの流し直し ---------- */
async function tsRep(ctx) {
  const { host, guests: [gst], pages, ok, shot, sleep, timeLeft, overTime } = ctx;
  for (const p of pages) { await grabState(p, 'tsoccer'); await armStamp(p); }
  await startGame(ctx);
  for (const p of pages) await q(p, async () => {
    const m = await import(new URL('js/games/tsoccer.js', location.href).href);
    window.__ts = m;
    window.__rep = []; // [時刻（端末をまたいで比べられる時計）, 点の合計, 場面]
    window.__glow = []; // けった人形の光（kickMarks の金色の影の四角）を描いた時刻
    const fr = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function () { if (this.shadowBlur && this.shadowColor === '#ffe066') window.__glow.push([performance.timeOrigin + performance.now(), matchMedia('(prefers-reduced-motion: reduce)').matches]); return fr.apply(this, arguments); };
    const f = () => { const v = m.peekUi(); if (v) { const x = v.rep, n = v.score.reduce((a, b) => a + b, 0), L = window.__rep; if (!L.length || L.at(-1)[2] !== x || L.at(-1)[1] !== n) L.push([performance.timeOrigin + performance.now(), n, x]); } requestAnimationFrame(f); };
    f();
  });
  const total = (p) => q(p, () => window.__s?.score.reduce((a, b) => a + b, 0) ?? 0);
  // 人形はどちらも動かさない（そのまま入るまで待つ）。2点目の間だけゲストを動きを減らす設定にする
  let from = 0, to = 0;
  const seen = [0, 0];
  while (timeLeft() > 0) {
    const n = await total(host);
    if (n === 1 && !seen[0]) { seen[0] = 1; const t0 = Date.now(); while (Date.now() - t0 < 4000 && (await q(gst, () => window.__ts.peekUi()?.rep)) !== 'play') await sleep(30); await sleep(500); await Promise.all([shot(host, 'ts-1-host'), shot(gst, 'ts-1-guest')]); await waitFor(gst, () => window.__ts.peekUi()?.rep === null, null, 6000); await calm(gst, true); from = await q(gst, () => performance.timeOrigin + performance.now()); }
    if (n === 2 && !seen[1]) { seen[1] = 1; await waitFor(host, () => window.__ts.peekUi()?.rep === 'play', null, 4000); await sleep(400); await Promise.all([shot(host, 'ts-2-host'), shot(gst, 'ts-2-guest-calm')]); await waitFor(host, () => window.__ts.peekUi()?.rep === null, null, 6000); to = await q(gst, () => performance.timeOrigin + performance.now()); await calm(gst, false); }
    if ((QUICK && seen[1]) || await q(gst, () => window.__s?.phase === 'end')) break;
    await sleep(100);
  }
  if (timeLeft() <= 0) overTime('決着まで');
  if (!QUICK) await Promise.all(pages.map((p) => waitFor(p, () => !!window.__stamp, null, Math.max(1000, Math.min(12000, timeLeft())))));
  await Promise.all([shot(host, 'ts-3-host'), shot(gst, 'ts-3-guest')]);
  const R = {};
  for (const [k, p] of [['host', host], ['gst', gst]]) R[k] = await q(p, () => ({ L: window.__rep, stamp: window.__stamp, at: window.__stampAt && performance.timeOrigin + window.__stampAt, score: window.__s.score, glow: window.__glow }));
  // 流し直し1回ぶん（pre → dim → play → fade）ずつにまとめ、始まった時刻の近いものを同じゴールとして突き合わせる
  const runs = (w) => { const out = []; let cur = null; for (const [t, , x] of R[w].L) { if (!x) { if (cur) cur.end = t; cur = null; continue; } if (!cur) out.push(cur = { at: t, seq: [], play: null, end: null }); if (cur.seq.at(-1) === x) continue; cur.seq.push(x); if (x === 'play') cur.play = t; else if (cur.play && !cur.len) cur.len = Math.round(t - cur.play); } return out; };
  const hr = runs('host'), gr = runs('gst'), pair = (k) => gr.find((x) => hr[k] && Math.abs(x.at - hr[k].at) < 1500) ?? null;
  const one = (x) => x && { 順: x.seq.join('>'), 流す長さ: x.len };
  // 動きを減らす設定の間に、けった人形の光を描いたこま（ホストは同じ間にふつうの設定で描いたこま。0なら、だれもけらずに入ったので分からない）
  const glow = { ホスト: R.host.glow.filter((x) => x[0] > from && x[0] < to).length, ゲスト: R.gst.glow.filter((x) => x[0] > from && x[0] < to).length, ゲストのほかの間: R.gst.glow.filter((x) => x[0] < from || x[0] > to).length };
  const last = hr.length - 1, full = 'pre>dim>play>fade';
  const info = { 光: glow, 点: [R.host.score, R.gst.score], ゴール: hr.map((x, k) => ({ ホスト: one(x), ゲスト: one(pair(k)), 始めのずれms: pair(k) && Math.round(pair(k).at - x.at) })), 判子: [R.host.stamp, R.gst.stamp], 流し終わりから判子ms: { h: Math.round(R.host.at - hr[last]?.end), g: Math.round(R.gst.at - pair(last)?.end) } };
  ok('1点目: ゲストの画面でも、暗くなって → 流し直し → 戻る の順に出る', pair(0)?.seq.join('>') === full && hr[0].seq.join('>') === full, info);
  // 流すのは各画面が覚えた玉の動きなので、けった知らせが遅れて届いた画面では、その分（0.6倍なので遅れの約1.7倍）だけ短い
  ok('1点目: 流す長さがホストの画面と近い（差 1000ms 以内）', Math.abs(pair(0)?.len - hr[0].len) <= 1000, info);
  ok('2点目: 動きを減らす設定にしたゲストだけ、流し直しが出ない', hr.length >= (QUICK ? 2 : 3) && hr[1].seq.join('>') === full && pair(1) === null, info);
  ok('2点目: 動きを減らす設定の間は、けった人形の光もゲストに出ない', glow.ゲスト === 0, info);
  console.log('      光を描いたこま: ' + JSON.stringify(glow));
  if (QUICK) return info;
  ok('決着の点: ゲストの画面で、流し終わってから判子が出る', pair(last)?.seq.join('>') === full && !!R.gst.stamp && R.gst.at > pair(last).end - 60, info);
  ok('決着の点: ホストの画面でも、流し終わってから判子が出る', hr[last]?.seq.join('>') === full && !!R.host.stamp && R.host.at > hr[last].end - 60, info);
  ok('点が両方の画面でそろう', JSON.stringify(R.host.score) === JSON.stringify(R.gst.score), info);
  return info;
}

/* ---------- ひたいカードの取り替えさせる ---------- */
async function htForce(ctx) {
  const { host, guests: [gst], pages, ok, shot, sleep, timeLeft, overTime } = ctx;
  for (const p of pages) await grabState(p, 'hitai');
  await q(host, () => { const G = window.__G; G.cpu = (s) => (s.phase === 'end' ? { t: 'next', r: s.round } : { t: 'bet', r: s.round }); G.cpuDelay = (s) => (s.phase === 'end' ? 2500 : 400); });
  await startGame(ctx);
  for (const p of pages) await q(p, () => {
    window.__fly = [];
    const f = () => {
      const es = [...document.querySelectorAll('.ht-flyc')];
      const mine = document.querySelector('#board .ht-mine > .pcard');
      if (es.length || document.querySelector('.ht-arrow')) window.__fly.push({ t: performance.now(), arrow: !!document.querySelector('.ht-arrow'), cards: es.map((e) => { const b = e.getBoundingClientRect(); return { back: e.classList.contains('back'), txt: e.textContent.trim(), img: !!e.querySelector('img') || /url/.test(getComputedStyle(e).backgroundImage), x: b.left + b.width / 2, y: b.top + b.height / 2, op: Number(getComputedStyle(e).opacity) }; }),
        mine: mine && { back: mine.classList.contains('back'), txt: mine.textContent.trim(), op: Number(getComputedStyle(mine).opacity), at: (() => { const b = mine.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })() }, table: (() => { const b = document.querySelector('#board .pk-table')?.getBoundingClientRect(); return b && [b.left, b.right, b.top + b.height / 2]; })() });
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  let pressed = false;
  while (timeLeft() > 0 && !pressed) {
    const can = await q(host, () => { const s = window.__s, o = window.__o; return !!o?.canMove && s.phase !== 'end' && [...document.querySelectorAll('#board button, #controls button')].some((b) => b.textContent.includes('取り替えさせる（1回だけ）') && b.offsetParent && !b.disabled); });
    if (can) {
      const seat = await q(gst, () => window.__o.me);
      await sleep(500);
      await host.click('button:has-text("取り替えさせる（1回だけ）")');
      const bx = await host.locator(`#board .cc-opp.ht-target[data-seat="${seat}"]`).boundingBox(); // 押せる札は脈打って動き続けるので、Playwright の「止まるまで待つ」クリックでは押せない
      await host.mouse.click(bx.x + bx.width / 2, bx.y + bx.height / 2);
      pressed = true;
      break;
    }
    await q(gst, () => { const s = window.__s, o = window.__o; if (o?.canMove && window.__did !== s.step) { window.__did = s.step; o.onMove(s.phase === 'end' ? { t: 'next', r: s.round } : { t: 'bet', r: s.round }); } });
    await sleep(120);
  }
  if (!pressed) { overTime('ホストの番が来て、取り替えさせるを押す'); return null; }
  await waitFor(gst, () => window.__fly.length > 0, null, 5000);
  await sleep(330);
  await shot(gst, 'ht-1-guest');
  await sleep(350);
  await shot(gst, 'ht-2-guest');
  const markTxt = await q(gst, () => document.getElementById('board').textContent.includes('札を取り替えさせられました'));
  await sleep(1300);
  const G = await q(gst, () => window.__fly), H = await q(host, () => window.__fly);
  const mark = await q(gst, () => ({ mine: document.querySelector('#board .ht-mine > .pcard')?.classList.contains('back') }));
  // もとの札（1枚目）と新しい札（2枚目）を分ける: 濃さと場所
  const old = G.map((x) => x.cards.find((k) => x.table && k.x > (x.mine?.at[0] ?? 0) + 6)).filter(Boolean);
  const all = G.flatMap((x) => x.cards);
  const at = G[0]?.mine?.at;
  const info = { こま: G.length, 長さms: G.length && Math.round(G.at(-1).t - G[0].t), 矢印のこま: G.filter((x) => x.arrow).length, 裏でない札のこま: all.filter((k) => !k.back).length, 出て行く札のこま: old.length, 手元: at?.map(Math.round), 札の動いた幅: all.length && [Math.round(Math.min(...all.map((k) => k.x))), Math.round(Math.max(...all.map((k) => k.x)))], mark, ホスト: { こま: H.length, 表の札のこま: H.flatMap((x) => x.cards).filter((k) => !k.back).length } };
  ok('ゲストの画面で、矢印と札が出る', G.length >= 20 && info.矢印のこま >= 10, info);
  ok('替えさせられた自分の札は、動いている間ずっと裏向き（数字が出ない）', all.length > 20 && all.every((k) => k.back && !k.txt), info);
  ok('もとの札が手元から場の右へ抜け、新しい札が場の左から入る', old.length >= 8 && Math.max(...all.map((k) => k.x)) > at[0] + 30 && Math.min(...all.map((k) => k.x)) < at[0] - 30, info);
  ok('手元の自分の札も裏のまま・「札を取り替えさせられました」が出る', G.every((x) => !x.mine || x.mine.back) && mark.mine === true && markTxt, info);
  ok('ホストの画面では、もとの札は表で出て行く（相手の札なので見える）', info.ホスト.表の札のこま >= 5, info);
  return info;
}

/* ---------- 動きを減らす設定で場面を描く ---------- */
// 27回目の場面は tools/probes/uiux27-view.mjs をそのまま使い（読む場所だけ /js/… に替える）、25回目の場面とためてビームは下の V25 で局面を作る
const V25 = `
import tasuu, { shiftMoves } from '/js/games/tasuu.js';
import yaji, { GO } from '/js/games/yajirushi.js';
import heitai from '/js/games/heitai.js';
import hitai from '/js/games/hitai.js';
import tamebeam from '/js/games/tamebeam.js';
const NAMES = ['あなた', 'ピコ', 'ハナ', 'ゴロ'];
const play = (G, s, ms) => { for (const m of ms) { const t = G.apply(s, m); if (!t) throw new Error('当たらない手: ' + JSON.stringify(m)); s = t; } return s; };
const CASES = {
  // すべる矢印: 自分の駒が3マス以上すべる局面を、種を変えて探す
  'yj-slide': () => { for (let seed = 1; seed < 400; seed++) { let s = yaji.init({ rules: { slide: true }, seed }); for (let k = 0; k < 12; k++) { const t = yaji.apply(s, GO); if (t && !t.won && Math.abs(t.last.f - t.last.d) >= 3 && (Math.abs(t.last.f - t.last.d) % 7 === 0 ? Math.abs(t.last.f - t.last.d) >= 21 : Math.abs(t.last.f - t.last.d) >= 3)) return [yaji, [s, t], 0]; const u = yaji.apply(s, (seed * 7 + k * 5) % 49) ?? t; if (!u) break; s = u; } } throw new Error('すべる局面が無い'); },
  // 石を動かす: 何手か置いてから、置いた石を別の陣地へ
  'tsu-shift': () => { let s = tasuu.init({ rules: { players: 2, shift: true }, seed: 3 }); s = play(tasuu, s, [0, 1, 0, 2, 3, 1]); const m = shiftMoves(s)[0]; return [tasuu, [s, play(tasuu, s, [m])], 0]; },
  // 決戦場
  'ht2-kessen': () => { let s = play(heitai, heitai.init(4, 5, { rules: { kessen: true } }), [{ p: -1, t: 'next' }]); [[30, 10, 20, 20, 20], [10, 30, 30, 20, 10], [20, 20, 20, 20, 20], [0, 40, 10, 30, 20]].forEach((a, p) => { s = play(heitai, s, [{ p, t: 'pick', r: s.r, a, d: p % 3 }]); }); return [heitai, [s, play(heitai, s, [{ p: -1, t: 'close' }])], 0]; },
  // 取り替えさせられる（自分の札が替わる）
  'ht-force': () => { for (let seed = 1; seed < 60; seed++) { let s = hitai.init(3, seed, { rules: { force: true } }); for (let k = 0; k < 2; k++) { const p = hitai.turn(s); if (p !== 0 && p !== null) { const t = hitai.apply(s, { p, t: 'force', r: s.round, q: 0 }); if (t) return [hitai, [s, t], 0]; } s = hitai.apply(s, { p, t: 'bet', r: s.round }) ?? s; } } throw new Error('替えさせる局面が無い'); },
  // ためてビーム: みんながためた次の回に撃ち合う
  'tb-band': () => { let s = tamebeam.init(3, 4, {}); const all = (a) => { for (let p = 0; p < 3; p++) s = play(tamebeam, s, [{ p, t: 'act', r: s.round, ...a(p) }]); }; all(() => ({ a: 'charge' })); const b = s; all((p) => (p === 2 ? { a: 'guard' } : { a: 'beam', to: p === 0 ? 1 : 2 })); return [tamebeam, [b, s], 0]; },
};
const name = new URLSearchParams(location.search).get('case'), root = document.getElementById('board');
document.getElementById('title').textContent = name;
const [G, states, me] = CASES[name]();
const o = { me, fresh: true, canMove: false, names: NAMES, away: [], sub: null, hidden: null, cpu: null, rules: {}, watching: false, onMove() {}, stream() {} };
window.__state = states.at(-1);
for (const s of states) G.render(root, s, o);
`;
const HTML = (src) => `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base href="/"><link rel="stylesheet" href="css/style.css"><style>body { padding: 8px; } #title { font: 700 14px sans-serif; margin: 0 0 6px; }</style></head><body><p id="title"></p><div id="status"></div><div id="board"></div><script type="module" src="${src}"></script></body></html>`;
const SCENES = { // 名前: [台本, 何を見る場面か, 出るはずの字]
  'db-deal': ['27', 'ダウトの相乗り・本当', /＋\d+枚/], 'db-toss': ['27', 'ダウトの相乗り・うそ', /捨て/], 'hb-end': ['27', 'ヒット＆ブローの答え合わせ', /./], 'fs-reveal': ['27', '風船', /パン|割れ/], 'ck-shown': ['27', 'チキンレース', /\d+m/],
  'pk-show': ['27', 'ポーカーの役', /＞/], 'bj-result': ['27', 'ブラックジャック', /\d/], 'bj-bust': ['27', 'ブラックジャックのバースト', /バースト/],
  'yj-slide': ['25', 'すべる矢印', null], 'tsu-shift': ['25', '多数決の陣地の飛ぶ石', null], 'ht2-kessen': ['25', '兵の振り分けの ⚔', /×2/], 'ht-force': ['25', 'ひたいカードの札の入れ替え', /取り替えさせられました/], 'tb-band': ['25', 'ためてビームの帯', /./],
};
async function calmView(ctx) {
  const { host, ok, shot, sleep, base, errs } = ctx;
  const src27 = fs.readFileSync(path.join(HERE, 'uiux27-view.mjs'), 'utf8').replaceAll('../../app/js/', '/js/');
  const browser = host.context().browser();
  const open = async (motion) => {
    const c2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP', reducedMotion: motion });
    await c2.addInitScript(() => { let a = 20261226; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }); // CPU の手が2つの設定で同じ局面になるように
    await c2.addInitScript(SPY);
    await c2.route(/\/__v\/(27|25)(\.mjs)?(\?.*)?$/, (rt) => { const u = new URL(rt.request().url()), k = /27/.test(u.pathname) ? '27' : '25'; return u.pathname.endsWith('.mjs') ? rt.fulfill({ contentType: 'text/javascript; charset=utf-8', body: k === '27' ? src27 : V25 }) : rt.fulfill({ contentType: 'text/html; charset=utf-8', body: HTML(`/__v/${k}.mjs`) }); });
    return c2;
  };
  const only = process.env.U5_SCENE?.split(',') ?? Object.keys(SCENES);
  const info = {}, res = { reduce: {}, 'no-preference': {} };
  for (const motion of ['no-preference', 'reduce']) {
    const c2 = await open(motion);
    const queue = [...only];
    await Promise.all(Array.from({ length: 5 }, async () => {
      while (queue.length) {
        const name = queue.shift();
        const p = await c2.newPage();
        p.on('pageerror', (e) => errs.push(`${name}（${motion}）: ${String(e.message).slice(0, 200)}`));
        await p.goto(new URL(`/__v/${SCENES[name][0]}?case=${name}`, base).href);
        await p.waitForFunction(() => !!window.__state, null, { timeout: 15000 }).catch(() => {});
        // 動きを減らす設定では、出てすぐ（0.5秒）の字を先に読む
        await sleep(500);
        const early = await q(p, VIS);
        await sleep(motion === 'reduce' ? 2500 : 5500);
        res[motion][name] = { ...(await q(p, () => window.__mvReset())), early, vis: await q(p, VIS) };
        if (motion === 'reduce') await shot(p, `calm-${name}`);
        await p.close();
      }
    }));
    await c2.close();
  }
  for (const name of only) {
    const N = res['no-preference'][name], R = res.reduce[name], [, label, re] = SCENES[name];
    const flat = (t) => t.replace(/あと\d+秒/g, 'あと◯秒'), rv = R.vis.map(flat), lost = N.vis.filter((t) => !rv.includes(flat(t))); // 数えている残りの秒は見ない
    info[name] = { ふつう: [N.moved, top(N.anims, 4)], 減らす: [R.moved, R.first, R.last, top(R.anims, 6), top(R.who, 6)], 足りない字: lost.slice(0, 8) };
    ok(`${name} ${label}: ふつうの設定では動く（測り方の確かめ）`, N.moved >= 5 || moving(N).length > 0, info[name]);
    ok(`${name} ${label}: 動きを減らす設定では動かない`, (R.moved <= 3 || moving(R).some((k) => KNOWN_POP.test(k))) && moving(R).every((k) => KNOWN_POP.test(k)), info[name]);
    ok(`${name} ${label}: 動きを減らす設定でも、結果の字が同じに出る`, lost.length === 0 && (!re || re.test(R.vis.join(' '))), [info[name], R.vis.slice(0, 40)]);
  }
  return info;
}

/* ---------- 動きを減らす設定の待合室 ---------- */
async function calmLobby(ctx) {
  const { host, join, ok, shot, sleep } = ctx;
  await q(host, SPY);
  await host.waitForSelector('.seat-dots');
  await sleep(1200);
  const has = (m, k) => Object.keys(m.anims).filter((x) => x.startsWith(k));
  const take = () => q(host, () => window.__mvReset());
  await take();
  await sleep(700);
  const ringN = await take();
  await calm(host, true);
  await sleep(200);
  await take();
  await sleep(1200);
  const ringR = await take();
  await shot(host, 'lobby-1-calm-alone');
  const inv = await q(host, () => { const b = document.querySelector('#dock .dock-inv'), r0 = b?.getBoundingClientRect(); return b && { txt: b.textContent.trim(), shadow: getComputedStyle(b).boxShadow, w: Math.round(r0.width) }; });
  // 動きを減らす設定のまま1人入る → ふつうに戻してもう1人入る。PC が混んでいると届くのが遅れるので、丸が増えるのを待ってから測る
  const seated = (n) => waitFor(host, (n) => document.querySelectorAll('.seat-dots .seat.man').length >= n, n, 12000);
  await join('はなこ'); await seated(2);
  await sleep(1200);
  const joinR = await take();
  const left1 = await q(host, () => ({ 人の丸: document.querySelectorAll('.seat-dots .seat.man').length, あと: document.querySelector('.seat-left b')?.textContent ?? null, 濃さ: [...document.querySelectorAll('.seat-dots .seat.man')].map((e) => getComputedStyle(e).opacity) }));
  await shot(host, 'lobby-2-calm-two');
  // 小窓（招待）
  await host.click('#btn-invite');
  await sleep(120);
  const popR0 = await q(host, () => { const b = document.querySelector('.invite-pop .invite-box'), r0 = b?.getBoundingClientRect(); return b && { top: Math.round(r0.top), bottom: Math.round(r0.bottom), op: getComputedStyle(b).opacity, vh: innerHeight }; });
  await sleep(700);
  const popR1 = await q(host, () => { const b = document.querySelector('.invite-pop .invite-box'), r0 = b?.getBoundingClientRect(); return b && { top: Math.round(r0.top), bottom: Math.round(r0.bottom), op: getComputedStyle(b).opacity, vh: innerHeight }; });
  await shot(host, 'lobby-3-calm-pop');
  const popMv = await take();
  await host.goBack().catch(() => {});
  await sleep(500);
  const closed = await q(host, () => !document.querySelector('.invite-pop') && !document.getElementById('screen-play').hidden);
  await take();
  await calm(host, false);
  await sleep(200);
  await take();
  await join('たろう'); await seated(3);
  await sleep(1200);
  const joinN = await take();
  await host.click('#btn-invite');
  await sleep(700);
  const popN = await take();
  const info = { 輪: { ふつう: has(ringN, 'u24-ring'), 減らす: has(ringR, 'u24-ring') }, 丸: { ふつう: has(joinN, 'u24-'), 減らす: has(joinR, 'u24-') }, inv, left1, 小窓: { popR0, popR1, 減らす: moving(popMv), ふつう: moving(popN), 動いたこま: [popMv.moved, popN.moved] }, 入った時の動き: { 減らす: moving(joinR), ふつう: moving(joinN) } };
  ok('輪: ふつうの設定では「招待する」に輪が広がる（測り方の確かめ）', info.輪.ふつう.length > 0, info);
  ok('輪: 動きを減らす設定では輪が出ず、ボタンは残る', info.輪.減らす.length === 0 && !!inv && inv.w > 60, info);
  ok('丸: ふつうの設定では、入った人の丸が跳ねる（測り方の確かめ）', info.丸.ふつう.some((k) => k.startsWith('u24-seat')), info);
  ok('丸: 動きを減らす設定では、丸も数も跳ねずに替わる', info.丸.減らす.length === 0 && left1.人の丸 === 2 && /^\d+$/.test(left1.あと) && left1.濃さ.every((x) => x === '1'), info);
  ok('小窓: ふつうの設定では動いて開く（測り方の確かめ）', moving(popN).length > 0, info);
  ok('小窓: 動きを減らす設定では、動かずに開いて画面に収まる', moving(popMv).length === 0 && !!popR0 && popR0.top === popR1.top && popR1.top >= 0 && popR1.bottom <= popR1.vh && Number(popR0.op) === 1, info);
  ok('小窓: 動きを減らす設定でも、戻るで小窓だけ閉じて部屋に残る', closed, info);
  return info;
}

/* ---------- 動きを減らす設定の「もう一回」 ---------- */
async function calmAgain(ctx) {
  const { host, guests: [gst], pages, ok, shot, sleep, timeLeft, overTime } = ctx;
  for (const p of pages) { await grabState(p, ctx.game); await armStamp(p); }
  await calm(gst, true);
  await startGame(ctx);
  await q(gst, SPY);
  await q(host, SPY);
  // 空いているマスへ、置ける手を順に試して決着まで打つ
  while (timeLeft() > 0 && !(await q(host, () => !!window.__stamp))) {
    for (const p of pages) await q(p, () => { const s = window.__s, o = window.__o; if (!o?.canMove || window.__G.result(s)) return; for (let m = 0; m < 81; m++) if (window.__G.apply(s, m)) { o.onMove(m); return; } });
    await sleep(250);
  }
  if (timeLeft() <= 0) { overTime('決着まで'); return null; }
  await waitFor(gst, () => !!document.querySelector('.again-box'), null, 10000);
  await q(host, () => window.__mvReset());
  await q(gst, () => window.__mvReset());
  const L = [];
  let was = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 14000 && timeLeft() > 0) {
    const v = await q(gst, () => ({ txt: document.querySelector('.again-left')?.textContent ?? null, drain: document.querySelectorAll('.again-drain').length, urgent: !!document.querySelector('.again-ok.urgent'), ok: document.querySelector('#dock .again-ok')?.textContent ?? null }));
    if (v.txt !== was) { L.push([Date.now() - t0, v.txt]); was = v.txt; if (L.length === 2) { await shot(gst, 'again-1-calm-guest'); await shot(host, 'again-1-host'); } }
    if (v.drain || v.urgent) L.push([Date.now() - t0, `帯${v.drain}・脈${v.urgent}`]);
    if (/残り [1-3]秒/.test(v.txt ?? '')) { await shot(gst, 'again-2-calm-guest'); break; }
    await sleep(100);
  }
  const hv = await q(host, () => ({ txt: document.querySelector('.again-left')?.textContent ?? null, drain: document.querySelectorAll('.again-drain').length, urgent: !!document.querySelector('.again-ok.urgent') }));
  const mg = await q(gst, () => window.__mvReset()), mh = await q(host, () => window.__mvReset());
  const secs = L.map((x) => Number(/残り (\d+)秒/.exec(x[1] ?? '')?.[1])).filter((n) => !Number.isNaN(n));
  const info = { 字: L, ホスト: hv, ゲストの動き: moving(mg).filter((k) => /again/.test(k)), ホストの動き: moving(mh).filter((k) => /again/.test(k)) };
  ok('ふつうの設定のホスト: 帯が減り、残り ◯秒 の字は無い（測り方の確かめ）', hv.drain > 0 && hv.txt === null && info.ホストの動き.length > 0, info);
  ok('動きを減らす設定のゲスト: 「残り ◯秒」の字が1ずつ減る', secs.length >= 4 && secs.every((n, k) => !k || n === secs[k - 1] - 1), info);
  ok('動きを減らす設定のゲスト: 帯も脈打ちも出ない', !L.some((x) => /帯/.test(x[1] ?? '')) && info.ゲストの動き.length === 0, info);
  return info;
}

/* ---------- アプリ版の広告の帯とお知らせ ---------- */
async function adToast(ctx, late = false) {
  const { host, ok, shot, sleep, menu } = ctx;
  await host.waitForSelector('.lg-acts');
  await sleep(1200);
  // 広告の帯（殻の部品なので本物は出ない）の代わりに、同じ高さの灰色の帯を画面のいちばん下に置く。ads.js の setInset と同じ --ad-h を入れる
  const ad = (px) => q(host, (px) => {
    document.documentElement.style.setProperty('--ad-h', px + 'px');
    let e = document.getElementById('u5-ad');
    if (!e) { e = document.createElement('div'); e.id = 'u5-ad'; e.style.cssText = 'position: fixed; left: 0; right: 0; bottom: 0; background: repeating-linear-gradient(45deg, #8a8a8a 0 10px, #a5a5a5 10px 20px); z-index: 9999; pointer-events: none;'; document.body.append(e); }
    e.style.height = px + 'px';
  }, px);
  const stack = () => q(host, () => {
    const vis = (e) => e && !e.hidden && e.offsetParent !== null && e.getBoundingClientRect().height > 0;
    const ts = [...document.querySelectorAll('#toast .toast-it:not(.out)')], rs = ts.map((t) => t.getBoundingClientRect()), dock = document.getElementById('dock');
    const ad = document.getElementById('u5-ad').getBoundingClientRect(), d = vis(dock) ? dock.getBoundingClientRect() : null;
    const btn = d && Math.max(...[...dock.querySelectorAll('button')].filter(vis).map((b) => b.getBoundingClientRect().bottom));
    return { n: ts.length, txt: ts.map((t) => t.textContent), top: rs.length ? Math.round(Math.min(...rs.map((x) => x.top))) : null, bottom: rs.length ? Math.round(Math.max(...rs.map((x) => x.bottom))) : null, left: rs.length ? Math.round(Math.min(...rs.map((x) => x.left))) : null, right: rs.length ? Math.round(Math.max(...rs.map((x) => x.right))) : null,
      dock: d && [Math.round(d.top), Math.round(d.bottom)], btn: btn && Math.round(btn), ad: Math.round(ad.top), y: Math.round(scrollY), max: Math.round(document.documentElement.scrollHeight - innerHeight) };
  });
  const info = {};
  await host.setViewportSize({ width: 390, height: 640 });
  await q(host, () => { for (const d of document.querySelectorAll('#board details, #controls details')) d.open = true; });
  await sleep(300);
  // 3枚: 「📣 せかす」（続けて押せない間は、押せるようになるまで待つので先に）・通信の棒・詳細設定の「おまかせ」
  const three = async () => {
    await waitFor(host, () => !!document.querySelector('#room-bar .pres-sig'), null, 20000); // 通信の棒は、最初の合図が戻ってから出る（出る前に押すと、お知らせが2枚しか出ない）
    await host.click('#dock button:has-text("せかす")', { timeout: 25000 });
    const hit = await q(host, () => { const L = [document.querySelector('#room-bar .sig, #room-bar [class*=sig]'), [...document.querySelectorAll('#board button')].find((b) => /ルールを抽選|おまかせ/.test(b.textContent + b.title + (b.getAttribute('aria-label') ?? '')))]; L.forEach((b) => b?.click()); return L.map((b) => b && (b.className + '「' + b.textContent.trim().slice(0, 12) + '」')); });
    await sleep(350);
    if ((await stack()).n < 3) console.log('      出たお知らせが3枚に足りない: ' + JSON.stringify([hit, (await stack()).txt]));
  };
  for (const px of late ? [50] : QUICK ? [90] : [0, 50, 90]) {
    await ad(px);
    // ad-toast: 帯が出ているところへ待合室が開いた形（下に留めた段が、帯の高さが決まったあとで出る）。ad-late: 待合室を開いたあとで帯が出た形
    if (!late) await q(host, async () => { const d = document.getElementById('dock'), two = () => new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f))); d.hidden = true; await two(); d.hidden = false; await two(); });
    await q(host, () => scrollTo(0, 0));
    await sleep(200);
    await three();
    const a = await stack();
    await shot(host, `ad-lobby-${px}`);
    // いちばん下まで動かす（お知らせが出ている間に）
    await q(host, () => scrollTo(0, document.documentElement.scrollHeight));
    await sleep(250);
    const b = await stack();
    await shot(host, `ad-lobby-${px}-end`);
    info[`待合室 ${px}px`] = { 上: a, 下: b };
    for (const [w, v] of [['始めの位置', a], ['いちばん下', b]]) {
      ok(`待合室・帯 ${px}px・${w}: お知らせ3枚が、下に留めた段の上に出る（すき間 0〜20px）`, v.n === 3 && v.dock && v.dock[0] - v.bottom >= 0 && v.dock[0] - v.bottom <= 20, v);
      if (w === 'いちばん下') ok(`待合室・帯 ${px}px: 低い画面で、いちばん下まで動かせている（測り方の確かめ）`, v.max > 100 && v.y >= v.max - 1, v);
      ok(`待合室・帯 ${px}px・${w}: 段が広告の帯のすぐ上に付き、ボタンに帯がかぶらない`, v.dock && Math.abs(v.dock[1] - v.ad) <= 1 && v.btn <= v.ad - (px ? 16 : 0), v);
      ok(`待合室・帯 ${px}px・${w}: お知らせが画面の横に収まる`, v.n === 3 && v.left >= 0 && v.right <= 390, v);
    }
    if (!late && !QUICK) await sleep(1500);
  }
  if (late || QUICK) return info;
  // 対局の画面: 始めのあいさつ＋🔰 の付け外しで3枚
  await ad(90);
  await host.setViewportSize({ width: 390, height: 844 });
  await ctx.readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await waitFor(host, () => [...document.querySelectorAll('#toast .toast-it')].some((t) => t.textContent.includes('よろしく')), null, 8000);
  for (const px of [90, 50]) {
    await ad(px);
    for (let k = 0; k < (px === 90 ? 2 : 3); k++) { await host.click('#btn-beginner'); await sleep(150); }
    await sleep(350);
    const v = await stack();
    await shot(host, `ad-play-${px}`);
    info[`対局 ${px}px`] = v;
    ok(`対局・帯 ${px}px: お知らせが広告の帯の上に出る（すき間 8px 以上）`, v.n >= 2 && v.ad - v.bottom >= 8, v);
    ok(`対局・帯 ${px}px: いちばん下まで送ると、下の段のボタンが帯の上に出る`, await q(host, async () => { scrollTo(0, document.documentElement.scrollHeight); await new Promise((r2) => setTimeout(r2, 200)); const bs = [...document.querySelectorAll('#controls button, #controls summary, #screen-play button')].filter((e) => e.offsetParent !== null && e.checkVisibility()).map((e) => e.getBoundingClientRect().bottom); const a2 = document.getElementById('u5-ad').getBoundingClientRect().top; scrollTo(0, 0); return bs.length > 0 && Math.max(...bs) <= a2; }), v);
    await sleep(3500);
  }
  void menu;
  return info;
}
