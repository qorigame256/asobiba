// 途中から開いた画面（見に来た人・読み込み直したゲストとホスト）の時計が、遊んでいる人とそろうか（2026-12-24。party.js の clocksOut・lendClocks）。本当の部屋で見る。
//   echo "nanpure jinro tamaire yuki bombs" | tr ' ' '\n' | xargs -P3 -I{} node tools/run-checks.mjs tools/probes/late-clock.mjs {}
//   見る鍵は「いま進んでいる場面」のもの。場面が60秒より長く続くゲームだけを選んである。
//   iromizu・kotoba（2026-12-25）: ホストが問題の途中で読み込み直しても、締め切りが元の時刻に来る（色水づくり）・CPU がそろって答えない（ことばさがし）。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const G = {
  nanpure: { key: /^(?!.*ready)/, phase: 'open' },
  jinro: { key: /:day1$/, phase: 'day', bar: true },
  tamaire: { key: /:go$/, phase: 'play' },
  yuki: { key: /:go$/, phase: 'play' },
  bombs: { key: /:go$/, phase: 'play' },
};
export const checks = Object.fromEntries(Object.keys(G).map((id) => [id, { game: id, args: ['--guests', '1'], max: 150 }]));
checks.iromizu = { game: 'iromizu', args: ['--guests', '1'], max: 150 };
checks.kotoba = { game: 'kotoba', args: ['--guests', '1', '--cpus', '3'], max: 150 };

const clocks = (p) => q(p, async () => {
  const m = await import(new URL('js/games/party.js', location.href).href);
  const at = Date.now();
  return { phase: window.__s?.phase, bar: document.querySelector('#board .pt-secs')?.textContent ?? null, t: Object.fromEntries(m.clocksOut().map(([k, ms]) => [k, at - ms])) };
});
const run = (id) => async (ctx) => {
  const { host, guests: [guest], join, ok, sleep, shot } = ctx;
  const { key, phase, bar } = G[id];
  await Promise.all([host, guest].map((p) => grabState(p, id)));
  await startGame(ctx);
  ok('前提: 遊びが始まる', await waitFor(host, (ph) => window.__s?.phase === ph, phase, 25000), await clocks(host));
  await sleep(4000);
  const base = await clocks(host);
  const k = Object.keys(base.t).filter((x) => key.test(x) && x.includes(id === 'nanpure' ? '' : id)).at(-1);
  ok('前提: いまの場面の鍵がある', !!k, base);
  const same = async (label, p, other = host) => { // other = 比べる相手の画面（p と同じ画面にすると、ずれていても合格する）
    await grabState(p, id);
    await waitFor(p, async (k) => { const m = await import(new URL('js/games/party.js', location.href).href); return m.seen(k); }, k, 12000);
    await sleep(800);
    const [a, b] = await Promise.all([clocks(other), clocks(p)]);
    const gap = Math.round(b.t[k] - base.t[k]);
    ok(`${label}の時計がそろう`, Math.abs(gap) < 700, { k, gap });
    if (bar) ok(`${label}の「残り◯秒」がそろう`, a.bar && Math.abs(parseInt(a.bar.slice(3)) - parseInt(b.bar?.slice(3))) <= 1, [a.bar, b.bar]);
    return gap;
  };
  const gaps = {};
  const w = await join('みる人');
  await w.waitForSelector('#board *', { timeout: 15000 });
  gaps.見に来た人 = await same('途中から見に来た人', w);
  await guest.reload();
  await guest.waitForSelector('#board *', { timeout: 15000 });
  gaps.ゲスト = await same('読み込み直したゲスト', guest);
  await host.reload();
  await host.waitForSelector('#board *', { timeout: 15000 });
  gaps.ホスト = await same('読み込み直したホスト', host, w);
  await shot(w, 'watch');
  console.log(`  ずれ（ミリ秒）: ${JSON.stringify(gaps)}`);
  return gaps;
};
// 1問30秒（締め切りは30.8秒後）。15秒の所でホストが読み込み直す。だれも決定しない
async function deadline(ctx) {
  const { host, guests: [guest], ok, sleep } = ctx;
  await grabState(guest, 'iromizu');
  await startGame(ctx);
  ok('前提: 問題が出る', await waitFor(guest, () => window.__s?.phase === 'open', null, 25000));
  const t0 = Date.now();
  await sleep(15000);
  await host.reload();
  const shut = await waitFor(guest, () => window.__s?.phase !== 'open', null, 40000);
  const secs = (Date.now() - t0) / 1000;
  ok('読み込み直しても、締め切りは元の時刻に来る', shut && secs > 29 && secs < 34, secs);
  return { 締め切りまで: secs };
}
// CPU 3人は、答えた所から7〜20秒おきに1つ見つける。ホストが読み込み直した直後に、そろって答えないか
async function burst(ctx) {
  const { host, guests: [guest], ok, sleep } = ctx;
  await grabState(guest, 'kotoba');
  await startGame(ctx);
  ok('前提: 問題が出る', await waitFor(guest, () => window.__s?.phase === 'open', null, 25000));
  await sleep(18000);
  const found = () => q(guest, () => window.__s.found.filter(Boolean).length);
  const before = await found();
  await host.reload();
  await host.waitForSelector('#board *', { timeout: 15000 });
  await sleep(2500);
  const after = await found();
  ok('前提: まだ残っている', before < 6, [before, after]);
  ok('読み込み直した直後に、CPU がそろって答えない', after - before <= 1, [before, after]);
  return { 直前: before, 直後: after };
}
export default kit({ ...Object.fromEntries(Object.keys(G).map((id) => [id, run(id)])), iromizu: deadline, kotoba: burst });
