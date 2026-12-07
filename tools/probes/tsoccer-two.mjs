// テーブルサッカーを人2人（ホストとゲスト）で動かし、両方の画面で玉が止まって見える長さ・飛んで見える回数・点のそろい方を測る（play-two.mjs の --script）。
// 使い方: node tools/play-two.mjs tsoccer --script tools/probes/tsoccer-two.mjs --rule points=3 --out tools/out/tsoccer-two --timeout 200
// 2人とも、玉の横の位置へマウスを寄せ続ける（人形が玉を追う）。測るのは tsoccer.js の peekUi（いま画面に出している玉の位置）。
// 止まり = 玉が飛んでいる間（phase fly）に、位置が 0.08秒より長く変わらなかった回数といちばん長い長さ。飛び = 1回の描き替えで 150 より大きく動いた回数。
// 送る間隔・玉の時計（elapsedOf）・仮の続き（ballNow）を変えたら流す。

const watch = (secs) => (async (secs) => {
  const m = await import('/js/games/tsoccer.js');
  const c = document.querySelector('#board canvas');
  const out = { frames: 0, stalls: 0, maxStall: 0, stallSum: 0, jumps: 0, maxJump: 0, kSeen: 0, score: null, flip: null, rodMoves: 0 };
  let last = null;
  let lastMove = performance.now();
  let stallOpen = false;
  let open = null;
  out.list = [];
  out.seenAt = {}; // 脚 k の局面をこの画面が初めて持った時刻と、その脚の棒を持つ席
  let lastK = -1;
  let lastRods = '';
  const t0 = performance.now();
  await new Promise((done) => {
    const step = () => {
      const now = performance.now();
      const p = m.peekUi();
      if (p && p.ball) {
        out.frames++;
        out.flip = p.flip;
        out.guess = p.guess;
        out.score = p.score;
        if (p.k !== lastK) { lastK = p.k; out.kSeen++; out.seenAt[p.k] = [Date.now(), p.leg?.holder ?? -1]; }
        const rods = JSON.stringify(p.rods);
        if (rods !== lastRods) { lastRods = rods; out.rodMoves++; }
        // 人形が玉を追う: 玉の画面の横の位置へマウスを寄せる
        const r = c.getBoundingClientRect();
        const sx = (p.flip ? 1000 - p.ball[0] : p.ball[0]) / 1000;
        c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + r.width * (0.5 + (sx - 0.5) * 0.55), clientY: r.top + r.height * 0.8, pointerId: 1, pointerType: 'mouse', bubbles: true, isPrimary: true }));
        if (p.phase === 'fly' && last) {
          const d = Math.hypot(p.ball[0] - last[0], p.ball[1] - last[1]);
          if (d > 0.5) {
            if (stallOpen) {
              const len = now - lastMove;
              out.stalls++; out.stallSum += len; out.maxStall = Math.max(out.maxStall, Math.round(len)); stallOpen = false;
              if (out.list.length < 12) out.list.push({ ms: Math.round(len), at: open });
            }
            lastMove = now;
            if (d > 150) { out.jumps++; out.maxJump = Math.max(out.maxJump, Math.round(d)); }
          } else if (now - lastMove > 80 && !stallOpen) { stallOpen = true; open = { k: p.k, kind: p.leg?.kind, mine: p.leg?.holder === p.me, can: p.can, y: Math.round(p.ball[1]) }; }
        } else { lastMove = now; stallOpen = false; }
        last = p.ball;
      }
      if (now - t0 < secs * 1000) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });
  out.stallSum = Math.round(out.stallSum);
  out.status = document.querySelector('#status')?.textContent;
  return out;
})(secs);

export default async function ({ host, guests, shot, sleep }) {
  const g = guests[0];
  await sleep(3200);
  await Promise.all([shot(host, 'host-start'), shot(g, 'guest-start')]);
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const [h, q] = await Promise.all([host.evaluate(watch, 8), g.evaluate(watch, 8)]);
    runs.push({ host: h, guest: q });
    if (i === 0) await Promise.all([shot(host, 'host-mid'), shot(g, 'guest-mid')]);
  }
  await sleep(300);
  await Promise.all([shot(host, 'host-end'), shot(g, 'guest-end')]);
  const sum = (who, key) => runs.reduce((a, r) => a + r[who][key], 0);
  const max = (who, key) => Math.max(...runs.map((r) => r[who][key]));
  const line = (who) => `${who}: 描き替え ${sum(who, 'frames')}・脚 ${sum(who, 'kSeen')}・止まり ${sum(who, 'stalls')}回（合計 ${sum(who, 'stallSum')}ms・最長 ${max(who, 'maxStall')}ms）・飛び ${sum(who, 'jumps')}回（最大 ${max(who, 'maxJump')}）・相手の人形が動いた ${sum(who, 'rodMoves')}・点 ${JSON.stringify(runs.at(-1)[who].score)}・向き flip=${runs.at(-1)[who].flip}・仮の続きが当たった/外れた ${JSON.stringify(runs.at(-1)[who].guess)}`;
  // 同じ脚の局面を、ゲストがホストより何ミリ秒あとに持ったか（＋はゲストがあと）。前の脚の棒を持つ人が先に持つので、符号で向きが分かる
  const lag = [];
  for (const r of runs) for (const k of Object.keys(r.host.seenAt)) if (r.guest.seenAt[k]) lag.push(r.guest.seenAt[k][0] - r.host.seenAt[k][0]);
  const pos = lag.filter((v) => v > 0).sort((a, b) => a - b);
  const neg = lag.filter((v) => v < 0).map((v) => -v).sort((a, b) => a - b);
  const mid = (a) => (a.length ? a[Math.floor(a.length / 2)] : null);
  const delay = `ホスト→ゲスト 中央 ${mid(pos)}ms・最大 ${pos.at(-1) ?? null}ms（${pos.length}回）／ゲスト→ホスト 中央 ${mid(neg)}ms・最大 ${neg.at(-1) ?? null}ms（${neg.length}回）`;
  return { delay, host: line('host'), guest: line('guest'), stallsHost: runs.flatMap((r) => r.host.list), stallsGuest: runs.flatMap((r) => r.guest.list), sameScore: JSON.stringify(runs.at(-1).host.score) === JSON.stringify(runs.at(-1).guest.score), statusHost: runs.at(-1).host.status, statusGuest: runs.at(-1).guest.status };
}
