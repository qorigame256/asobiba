// 紙相撲を roundRect の無い古いブラウザ（iOS 15 以前の Safari など）で動かせるか（2026-11-18 の Codex の点検の直し。sumo.js の名札の下地）を、roundRect を消して真似る play-two.mjs 用の台本。
//   node tools/play-two.mjs sumo --script tools/probes/sumo-noround.mjs --out <フォルダ>
// 2人の画面で roundRect を消し、5秒たっても例外が出ず、土俵の絵が描き変わり続けることを見る。iOS 15 の Safari そのものでは見ていない。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
export default async function ({ host, guests, shot, sleep }) {
  const [g] = guests;
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); };
  const strip = () => { window.__errs = []; addEventListener('error', (e) => window.__errs.push(String(e.message))); delete CanvasRenderingContext2D.prototype.roundRect; return typeof CanvasRenderingContext2D.prototype.roundRect; };
  ok('roundRect を消した', (await host.evaluate(strip)) === 'undefined' && (await g.evaluate(strip)) === 'undefined');
  await sleep(3000);
  // 2人とも 0.2秒おきに「トン！」を押しながら（押さないと駒が動かず、絵が変わらない）、1.5秒の間に絵が変わったか
  const frames = (p) => p.evaluate(() => new Promise((done) => {
    const tap = setInterval(() => document.querySelector('#board .sm-tap')?.click(), 200);
    const a = document.querySelector('#board canvas')?.toDataURL();
    setTimeout(() => { clearInterval(tap); done({ changed: !!a && document.querySelector('#board canvas')?.toDataURL() !== a, errs: window.__errs }); }, 1500);
  }));
  for (const [who, p] of [['部屋を作った人', host], ['ゲスト', g]]) {
    const r = await frames(p);
    ok(`${who}の画面が描き変わり続け、例外が無い`, r.changed && !r.errs.length, JSON.stringify(r));
  }
  await shot(host, 'sumo-noround');
  if (Object.values(checks).some((v) => (Array.isArray(v) ? !v[0] : !v))) throw new Error('NG: ' + JSON.stringify(checks));
  return checks;
}
