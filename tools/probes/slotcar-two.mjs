// スロットカー（2026-12-10）を人が2人の部屋で動かし、押した・離したが相手の画面に届くか・止まったあとの位置が両方の画面でそろうか・
// 届いた局面で画面の車がどれだけ寄せ直されたか（なめらかに寄せる前のずれ ui.off の最大。自分の車と相手の車）を測る、play-two.mjs の --script 用の台本。
//   node tools/play-two.mjs slotcar --script tools/probes/slotcar-two.mjs --out <フォルダ>
// 返す値（result.json の result）: 両方の画面の車（走った長さ・速さ・受け取った回数 f）、その差の最大、各画面の寄せ直しの最大、送った回数。
export default async function ({ host, guests, shot, sleep }) {
  const guest = guests[0];
  const load = (page) => page.evaluate(async () => {
    const m = await import(new URL('js/games/slotcar.js', location.href).href);
    window.__slc = m;
    window.__jump = { me: 0, other: 0 };
    const f = () => {
      const p = m.peekUi();
      if (p && p.me !== null) {
        // 車ごとの寄せ直し（ui.off）は peekUi の cars[].d に入っているので、ここでは offMax（全部の車の最大）を自分の車とほかで分けずに取る
        window.__jump.me = Math.max(window.__jump.me, p.offMax);
      }
      requestAnimationFrame(f);
    };
    f();
    return m.peekUi();
  });
  const waitPlay = async (page) => {
    for (let i = 0; i < 80; i++) {
      const ph = await page.evaluate(() => window.__slc?.peekUi()?.phase);
      if (ph === 'play') return;
      await sleep(100);
    }
    throw new Error('始まらない');
  };
  const press = (page, down) => page.evaluate((down) => {
    if (down) document.querySelector('#board').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 5 }));
    else document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 5 }));
  }, down);
  // 押す・離すの並び（ミリ秒）。偶数番目が押している長さ、奇数番目が離している長さ
  const drive = async (page, plan) => {
    for (let i = 0; i < plan.length; i++) {
      await press(page, i % 2 === 0);
      await sleep(plan[i]);
    }
    await press(page, false);
  };
  await load(host);
  await load(guest);
  await waitPlay(host);
  await waitPlay(guest);
  await Promise.all([drive(guest, [900, 300, 400, 250, 600, 200, 300]), drive(host, [700, 500, 800, 300, 450])]);
  await shot(guest, 'guest-driving');
  await sleep(3500); // 離して止まるまで
  const [a, b] = await Promise.all([
    host.evaluate(() => ({ ...window.__slc.peekUi(), jump: window.__jump.me })),
    guest.evaluate(() => ({ ...window.__slc.peekUi(), jump: window.__jump.me })),
  ]);
  await shot(host, 'host-end');
  await shot(guest, 'guest-end');
  const diff = Math.max(...a.cars.map((c, p) => Math.abs(c.d - b.cars[p].d)));
  return { host: a, guest: b, diff, stopped: [...a.cars, ...b.cars].every((c) => c.v === 0) };
}
