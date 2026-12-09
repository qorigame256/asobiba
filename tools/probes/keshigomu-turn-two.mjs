// 消しゴム落としの「順番にはじく」（2026-12-09 の57回目の案）を人が2人の部屋で動かす、play-two.mjs の --script 用の台本。
//   node tools/play-two.mjs keshigomu --rule turn=on --script tools/probes/keshigomu-turn-two.mjs --out <フォルダ>
// 番の人が相手へ向けて弱くはじく → 両方の画面で止まって次の番になるのを待つ、を4回。そのたびに両方の画面の位置の差（机の目盛り）と、
// 各画面のずれの最大（届いた手で消しゴムが跳んだ長さ。ui.off）を測る。最後に、番の人が15秒はじかずにいて、両方の画面で次の人の番へ回るかを見る。
// 返す値（result.json の result）: turns（各回のだれの番・位置の差・ずれ）、skip（放っておく前と後の両方の画面の上の知らせ）。
export default async function ({ host, guests, shot, sleep }) {
  const guest = guests[0];
  const load = (page) => page.evaluate(async () => {
    const m = await import(new URL('js/games/keshigomu.js', location.href).href);
    window.__ksg = m;
    window.__offMax = 0;
    const f = () => { const p = m.peekUi(); if (p) window.__offMax = Math.max(window.__offMax, p.offMax); requestAnimationFrame(f); };
    f();
    return m.peekUi();
  });
  const status = (page) => page.evaluate(() => document.querySelector('#status').textContent);
  const statuses = () => Promise.all([status(host), status(guest)]);
  // 「あなたのターン」が出ている方を返す（20秒まで待つ）
  const whoseTurn = async () => {
    for (let i = 0; i < 200; i++) {
      const [a, b] = await statuses();
      if (a.includes('あなたのターン') && b.includes('のターン')) return { page: host, other: guest, who: 'host' };
      if (b.includes('あなたのターン') && a.includes('のターン')) return { page: guest, other: host, who: 'guest' };
      await sleep(100);
    }
    return null;
  };
  // 自分の消しゴムから相手の消しゴムへ向けて（反対へ引っぱって）はじく
  const flickAt = (page, len) => page.evaluate((len) => {
    const p = window.__ksg.peekUi();
    const c = document.querySelector('#board canvas');
    const r = c.getBoundingClientRect();
    const me = p.e[p.me];
    const to = p.e[1 - p.me];
    const d = Math.hypot(to.x - me.x, to.y - me.y) || 1;
    const ux = (to.x - me.x) / d;
    const uy = (to.y - me.y) / d;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const ev = (t, k) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x - ux * len * k, clientY: y - uy * len * k }));
    ev('pointerdown', 0); ev('pointermove', 0.5); ev('pointermove', 1); ev('pointerup', 1);
    return p.me;
  }, len);
  const both = async () => {
    const [a, b] = await Promise.all([host.evaluate(() => ({ ...window.__ksg.peekUi(), jump: window.__offMax })), guest.evaluate(() => ({ ...window.__ksg.peekUi(), jump: window.__offMax }))]);
    const diff = Math.max(...a.e.map((e, p) => (e.alive === b.e[p].alive ? Math.hypot(e.x - b.e[p].x, e.y - b.e[p].y) : 9999)));
    return { diff: Math.round(diff), jumpHost: Math.round(a.jump), jumpGuest: Math.round(b.jump), t: [a.t, b.t] };
  };
  await sleep(3200);
  await load(host);
  await load(guest);
  const out = { turns: [] };
  for (let i = 0; i < 4; i++) {
    const w = await whoseTurn();
    if (!w) { out.turns.push({ error: '番が来ない', st: await statuses() }); break; }
    await Promise.all([host.evaluate(() => { window.__offMax = 0; }), guest.evaluate(() => { window.__offMax = 0; })]);
    await flickAt(w.page, 45);
    // 転がり始め（どちらの画面も「ターン」が消える）→ 止まって次の番（両方に「ターン」が出る）を待つ
    let rolled = false;
    for (let k = 0; k < 120; k++) {
      const [a, b] = await statuses();
      if (!a.includes('ターン') || !b.includes('ターン')) rolled = true;
      else if (rolled) break;
      await sleep(100);
    }
    await sleep(400);
    if (i === 0) { await shot(host, 'turn1-host'); await shot(guest, 'turn1-guest'); }
    out.turns.push({ who: w.who, rolled, ...(await both()), st: await statuses() });
  }
  const w = await whoseTurn();
  out.skip = { who: w?.who, before: await statuses() };
  await sleep(16500);
  out.skip.after = await statuses();
  await shot(host, 'skip-host');
  await shot(guest, 'skip-guest');
  return out;
}
