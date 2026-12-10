// 砂山崩し（2026-12-10）を人が2人の部屋で動かし、なぞっている様子がもう1人の画面に届くか（送りっぱなし）・手が届いたあと流し直して
// 両方の画面の山がそろうか・決着まで行けるかを確かめる、play-two.mjs の --script 用の台本。
//   node tools/play-two.mjs sunayama --script tools/probes/sunayama-two.mjs --out <フォルダ>
// 返す値（result.json の result）: なぞるたびの、なぞった人と見ている人の局面の手の数・山の指紋・見ている人の画面に届いた様子の数・見せている山が局面の山と同じか、最後の結果。
export default async function ({ host, guests, shot, sleep }) {
  const guest = guests[0];
  const peek = (page) => page.evaluate(async () => {
    window.__sy ??= await import(new URL('js/games/sunayama.js', location.href).href);
    return window.__sy.peekUi();
  });
  // 絵の点（BW=360 の座標）の道を、0.016秒おきの指の動きでなぞる（送りっぱなしの様子が 0.2秒おきに出るよう、ゆっくり）
  const trace = (page, path) => page.evaluate(async (P) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const c = document.querySelector('.sy-canvas');
    const r = c.getBoundingClientRect();
    const f = r.width / 360;
    const at = (p) => ({ clientX: r.left + p[0] * f, clientY: r.top + p[1] * f, pointerId: 5, bubbles: true, pointerType: 'touch', isPrimary: true });
    c.dispatchEvent(new PointerEvent('pointerdown', at(P[0])));
    for (let i = 1; i < P.length; i++) {
      const [x0, y0] = P[i - 1], [x1, y1] = P[i];
      for (let k = 1; k <= 12; k++) { c.dispatchEvent(new PointerEvent('pointermove', at([x0 + ((x1 - x0) * k) / 12, y0 + ((y1 - y0) * k) / 12]))); await wait(16); }
    }
    c.dispatchEvent(new PointerEvent('pointerup', at(P[P.length - 1])));
  }, path);
  const paths = [
    [[46, 230], [80, 222], [118, 214], [80, 205], [50, 200], [90, 196]],
    [[310, 230], [280, 222], [250, 214], [285, 205], [312, 200], [270, 196]],
    [[150, 262], [180, 252], [215, 262], [180, 270], [140, 268], [175, 250]],
    [[180, 240], [180, 200], [180, 150], [180, 112], [150, 130], [215, 130], [180, 112], [180, 150], [150, 125]],
  ];
  await sleep(2800);
  const out = [];
  for (let i = 0; i < paths.length; i++) {
    const a = await peek(host), b = await peek(guest);
    if (a.phase !== 'play') break;
    const [digP, watchP] = a.turn === a.me ? [host, guest] : [guest, host];
    const w0 = await peek(watchP);
    const run = trace(digP, paths[i]);
    await sleep(700);
    const mid = await peek(watchP);
    if (i === 0) await shot(watchP, 'watch-mid');
    await run;
    await sleep(i === paths.length - 1 ? 3500 : 2600);
    const d = await peek(digP), w = await peek(watchP);
    out.push({
      who: digP === host ? 'host' : 'guest',
      ghostsDuring: mid.ghosts - w0.ghosts, gaugeOnWatcher: mid.gauge,
      k: [d.k, w.k], same: d.stateHash === w.stateHash, shownOk: [d.shownHash === d.stateHash, w.shownHash === w.stateHash], rep: w.rep,
      log: w.log, phase: w.phase, fall: [d.fall, w.fall],
    });
    if (i === 0) await shot(watchP, 'watch-after');
  }
  await shot(host, 'host-end');
  await shot(guest, 'guest-end');
  return out;
}
