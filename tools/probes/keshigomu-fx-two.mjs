// 消しゴム落としの UI・UX の29回目の演出（だれに落とされたか・尾・決着のスロー・順番にはじくのほかの人の矢印）を、人が2人の部屋で動かして撮る play-two.mjs 用の台本。
//   同時: node tools/play-two.mjs keshigomu --cpus 2 --script tools/probes/keshigomu-fx-two.mjs --out <フォルダ>
//   順番: KSG_FX=turn node tools/play-two.mjs keshigomu --rule turn=on --cpus 1 --script tools/probes/keshigomu-fx-two.mjs --out <フォルダ>
// 撮る絵: tails（尾）・who（落とした！）・rep-1〜3（決着のスローの途中と終わり）・順番では aim-human（ホストが引っぱっている間のゲストの画面）・aim-cpu（CPU の番のゲストの画面）。
// 返す値: 見えたもの（両方の画面で、尾を引いた席・「落とした！」・スローの目盛りと流し終えたか・ほかの人の矢印）と、撮った絵の名前。
//   cpu: 順番で CPU がはじいた本当のはじき（real。ホストの画面で main.js が呼んだ cpu の答え）と、その番に各画面が出していた狙い（guestPlan・hostPlan）。
//        そろっていれば、CPU の矢印は本当にはじく向きへ寄っている（null は、その画面がその番を見ていない。台本が読み込む前など）。
export default async function ({ host, guests, shot, sleep }) {
  const guest = guests[0];
  const mode = process.env.KSG_FX === 'turn' ? 'turn' : 'same';
  const load = (page) => page.evaluate(async () => {
    const m = await import(new URL('js/games/keshigomu.js', location.href).href);
    window.__ksg = m;
    window.__fx = { tails: [], who: [], rep: null, aim: [], plans: {} };
    // ホストの画面では、CPU の本当のはじき（main.js が呼ぶ cpu の答え）を覚える
    if (!m.default.__wrapped) {
      const cpu = m.default.cpu;
      window.__cpuMoves = [];
      m.default.cpu = function (s, p) { const mv = cpu.call(this, s, p); if (mv && s.turn) window.__cpuMoves.push({ key: `${s.rd}:${s.shot}:${s.cur}:${s.lap}`, p, v: [mv.x, mv.y] }); return mv; };
      m.default.__wrapped = true;
    }
    const f = () => {
      const p = m.peekUi();
      if (p) {
        const L = window.__fx;
        for (const q of p.tails) if (!L.tails.includes(q)) L.tails.push(q);
        for (const w of p.who) if (!L.who.some((x) => x.p === w.p && x.by === w.by)) L.who.push(w);
        if (p.rep) L.rep = p.rep;
        if (p.aim && L.aim.length < 40) L.aim.push(p.aim);
        if (p.cpuPlan) L.plans[p.cpuPlan.key] = { p: p.cpuPlan.p, fin: p.cpuPlan.fin }; // この画面が出した CPU の狙い
      }
      requestAnimationFrame(f);
    };
    f();
    return m.peekUi();
  });
  const peek = (page) => page.evaluate(() => window.__ksg.peekUi());
  // 自分の消しゴムから、いちばん近い消しゴムへ向けて（反対へ引っぱって）はじく
  const flickNear = (page, k = 1) => page.evaluate((k) => {
    const p = window.__ksg.peekUi();
    if (p.me === null || !p.e[p.me].alive) return false;
    const me = p.e[p.me];
    let best = null;
    p.e.forEach((e, q) => { if (q !== p.me && e.alive && (!best || Math.hypot(e.x - me.x, e.y - me.y) < Math.hypot(best.x - me.x, best.y - me.y))) best = e; });
    if (!best) return false;
    const c = document.querySelector('#board canvas');
    const r = c.getBoundingClientRect();
    const d = Math.hypot(best.x - me.x, best.y - me.y) || 1;
    const ux = (best.x - me.x) / d;
    const uy = (best.y - me.y) / d;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const len = r.width * 0.45 * k;
    const ev = (t, f) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x - ux * len * f, clientY: y - uy * len * f }));
    ev('pointerdown', 0); ev('pointermove', 0.5); ev('pointermove', 1); ev('pointerup', 1);
    return true;
  }, k);
  const shots = [];
  const take = async (page, name) => { await shot(page, name); shots.push(name); };
  await sleep(3200);
  await load(host);
  await load(guest);
  const t0 = Date.now();
  let lastFlick = 0;
  let repAt = 0;
  const repShots = [900, 2300, 4000];
  while (Date.now() - t0 < 90000) {
    const [a, b] = await Promise.all([peek(host), peek(guest)]);
    if (!shots.includes('tails') && a.tails.length) await take(host, 'tails');
    if (!shots.includes('who') && a.who.length) await take(host, 'who');
    if (a.phase === 'show' && a.rep && !repAt) repAt = Date.now();
    if (repAt) {
      const el = Date.now() - repAt;
      const i = repShots.findIndex((ms, j) => el >= ms && !shots.includes(`rep-${j + 1}`));
      if (i >= 0) await take(host, `rep-${i + 1}`);
      if (repShots.every((_, j) => shots.includes(`rep-${j + 1}`)) && (mode === 'same' || shots.includes('aim-human'))) break;
    }
    if (mode === 'same') {
      if (a.phase === 'play' && Date.now() - lastFlick > 1700) { lastFlick = Date.now(); await flickNear(host); await flickNear(guest, 0.8); }
    } else if (a.phase === 'play') {
      if (a.aimP !== null && a.aimP === a.me && !shots.includes('aim-human')) {
        // ホストがゆっくり引っぱる（離す前に、ゲストの画面に矢印が出るか）
        const box = await host.locator('#board canvas').first().boundingBox();
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        await host.mouse.move(cx, cy);
        await host.mouse.down();
        for (let i = 1; i <= 8; i++) { await host.mouse.move(cx - i * 14, cy + i * 9); await sleep(120); }
        await sleep(400);
        await take(guest, 'aim-human');
        await take(host, 'aim-human-host');
        await host.mouse.up();
      } else if (a.aimP !== null && a.aimP === b.me) {
        await sleep(300);
        await flickNear(guest);
      } else if (a.aimP !== null && a.aimP !== a.me && a.aimP !== b.me && !shots.includes('aim-cpu')) {
        await sleep(1100);
        await take(guest, 'aim-cpu');
      } else if (a.aimP === a.me && shots.includes('aim-human')) {
        await sleep(200);
        await flickNear(host);
      }
    }
    await sleep(120);
  }
  const [la, lb] = await Promise.all([host.evaluate(() => window.__fx), guest.evaluate(() => window.__fx)]);
  const moves = await host.evaluate(() => window.__cpuMoves);
  const cpu = moves.map((mv) => ({ key: mv.key, p: mv.p, real: mv.v, guestPlan: lb.plans[mv.key]?.fin ?? null, hostPlan: la.plans[mv.key]?.fin ?? null }));
  return { mode, shots, host: { tails: la.tails, who: la.who, rep: la.rep, aim: la.aim.slice(0, 5) }, guest: { tails: lb.tails, who: lb.who, rep: lb.rep, aim: lb.aim.slice(0, 5), aimN: lb.aim.length }, cpu };
}
