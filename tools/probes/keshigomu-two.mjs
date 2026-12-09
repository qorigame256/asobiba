// 消しゴム落とし（2026-12-09）を人が2人の部屋で動かし、はじいた手が相手の画面に届くか・止まったあとの位置が両方の画面でそろうか・
// 届いた手で画面の消しゴムがどれだけ跳んだか（なめらかに寄せる前のずれ ui.off の最大）を測る、play-two.mjs の --script 用の台本。
//   node tools/play-two.mjs keshigomu --script tools/probes/keshigomu-two.mjs --out <フォルダ>
// 返す値（result.json の result）: 始め・ゲストがはじいたあと・ホストがはじいたあとの、両方の画面の位置と、その差の最大（机の目盛り）、各画面のずれの最大。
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
  // 自分の消しゴムから、席 toward の消しゴムへ向けて（反対へ引っぱって）はじく
  const flickAt = (page, toward, len) => page.evaluate(([toward, len]) => {
    const p = window.__ksg.peekUi();
    const c = document.querySelector('#board canvas');
    const r = c.getBoundingClientRect();
    const me = p.e[p.me];
    const to = p.e[toward];
    const d = Math.hypot(to.x - me.x, to.y - me.y);
    const ux = (to.x - me.x) / d;
    const uy = (to.y - me.y) / d;
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const ev = (t, k) => c.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x - ux * len * k, clientY: y - uy * len * k }));
    ev('pointerdown', 0); ev('pointermove', 0.5); ev('pointermove', 1); ev('pointerup', 1);
    window.__offMax = 0;
    return { t: p.t, me: p.me };
  }, [toward, len]);
  const both = async () => {
    const [a, b] = await Promise.all([host.evaluate(() => ({ ...window.__ksg.peekUi(), jump: window.__offMax })), guest.evaluate(() => ({ ...window.__ksg.peekUi(), jump: window.__offMax }))]);
    const diff = Math.max(...a.e.map((e, p) => (e.alive === b.e[p].alive ? Math.hypot(e.x - b.e[p].x, e.y - b.e[p].y) : 9999)));
    return { host: a, guest: b, diff: Math.round(diff) };
  };
  await sleep(3200);
  const a0 = await load(host);
  const b0 = await load(guest);
  const out = { start: await both() };
  out.guestFlick = await flickAt(guest, a0.me, 70);
  await sleep(500);
  await shot(host, 'host-after-guest');
  await sleep(2600);
  out.afterGuest = await both();
  out.hostFlick = await flickAt(host, b0.me, 60);
  await sleep(500);
  await shot(guest, 'guest-after-host');
  await sleep(2600);
  out.afterHost = await both();
  await shot(host, 'host-end');
  await shot(guest, 'guest-end');
  return out;
}
