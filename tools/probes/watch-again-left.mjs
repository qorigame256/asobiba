// 観戦の人の結果の画面に「残り ◯秒」の字が出るか（2026-12-01 の Codex の点検の直し。main.js の appendAgain の .again-left）を見る play-two.mjs 用の台本。
//   node tools/play-two.mjs tictactoe --no-start --script tools/probes/watch-again-left.mjs --out <フォルダ>
// すること: 2番手の席（ゲスト）に予備の CPU を座らせてゲストを観戦にする → 始める → 部屋を作った人が「参りました」→ 観戦の人と対局した人の結果の画面を見る。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
export default async function ({ host, guests, shot, sleep }) {
  const [g] = guests;
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); };
  const q = (p, fn, arg) => p.evaluate(fn, arg);
  await host.waitForSelector('#board .seat-board');
  await sleep(1200);
  await host.click('.seat-slot[data-slot="1"] .seat-slot-h');
  await host.click('.seat-watch li[data-tag="cpu-spare"]');
  await sleep(800);
  await host.click('#dock button:has-text("始める")');
  await host.waitForSelector('#controls button:has-text("参りました")', { timeout: 15000 });
  await sleep(500);
  await host.click('#controls button:has-text("参りました")');
  await host.click('.leave-pop .invite-actions button:has-text("参りました")');
  await g.waitForSelector('.again-box', { timeout: 15000 });
  await sleep(1200);
  await shot(g, 'watcher');
  await shot(host, 'player');
  const left = (p) => q(p, () => document.querySelector('.again-box .again-left')?.textContent ?? null);
  const wl = await left(g);
  ok('観戦の人の結果の画面に「残り ◯秒」の字', /^残り \d+秒$/.test(wl ?? ''), wl);
  ok('観戦の人に「✅ もう一回」は無い', !(await q(g, () => !!document.querySelector('.again-ok'))));
  const hl = await left(host);
  const drain = await q(host, () => !!document.querySelector('.again-ok .again-drain'));
  ok('対局した人は帯で減る（字は出さない）', hl === null && drain, `字 ${hl}・帯 ${drain}`);
  await sleep(1500);
  const wl2 = await left(g);
  ok('観戦の人の「残り ◯秒」が減っていく', /^残り \d+秒$/.test(wl2 ?? '') && Number(wl2.match(/\d+/)[0]) < Number(wl.match(/\d+/)[0]), `${wl} → ${wl2}`);
  if (Object.values(checks).some((v) => (Array.isArray(v) ? !v[0] : !v))) throw new Error('NG: ' + JSON.stringify(checks));
  return checks;
}
