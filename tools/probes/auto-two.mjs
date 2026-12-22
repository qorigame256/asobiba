// 人2人（別の入れ物＝別の端末）が、それぞれの画面から最後まで打って、2台の局面がそろうかを見る確かめ（tools/probe-kit.mjs の形。2026-12-12 に
// unverified-1211d.mjs を移した）。まとめて流すのは: node tools/run-checks.mjs tools/probes/auto-two.mjs [auto-<id> …]
// 新しいゲームの「別の端末どうし」を確かめるときは、下の ids に id を足す（長いゲームは SHORT に短い設定を足す。上限は run-checks.mjs が測って決める）。
// すること: 人の2人は、自分が打てる間（o.canMove）、ゲームの CPU と同じ考え方の手（GAMES[id].cpu(局面, 自分の席, 詳細設定の最初の値)）を、自分の画面から o.onMove で送る
//   （押す・なぞる画面は1台で見たものと同じなので、ここでは見ない）。0.3秒ごとに両方の画面で繰り返し、決着するまで。
//   大喜利（CPU を入れないゲーム）は人3人で、書く場面だけ決まった文を送る。大縄とびは「ジャンプ！」を時刻表どおりに押す。
//   1 両方の画面で決着する（ゲームの result が出て、判子が出る）。2 両方の画面の局面がそろう（JSON で同じ）。3 人の2人とも、自分の画面から手を1つ以上送った。
//   4 どの画面の局面にも、ほかの人の画面から送った手が入った（ゲームの apply を包んで、局面に入った手の席を覚える。届かない手は、相手の一覧に合わせ直されて局面はそろってしまうため）。
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';

// 対局が長いゲームは、問題の数・時間をいちばん短い設定にする（2台の届き方を見るのには足りるため）。都道府県タッチは「速さのおまけ」ありで、2台の速さを比べる
// ナンプレは「時間でヒント」を切る（ありだと各画面が10秒ごとに答えを埋め、ゲーム自身が完成の手を送るので「3 手を送った」が数えられない。2026-12-14）
const SHORT = {
  todofuken: ['--rule', 'fast=true'], keiba: ['--rule', 'rounds=3'], yaminabe: ['--rule', 'rounds=3', '--cpus', '2'], oogiri: ['--guests', '2'], kabu: ['--rule', 'time=60'], beach: ['--rule', 'mode=count', '--rule', 'rounds=3', '--cpus', '2'], mizukiri: ['--rule', 'rounds=1'], strike: ['--rule', 'rounds=9'],
  tsunagi: ['--rule', 'size=5', '--rule', 'rounds=1'], jigsaw: ['--rule', 'size=3', '--rule', 'rounds=1'], kachikan: ['--rule', 'lives=1'],
  hitofude: ['--rule', 'rounds=1'], make10: ['--rule', 'rounds=5', '--rule', 'time=30'], ishin: ['--rule', 'rounds=5', '--rule', 'time=20'],
  karuta: ['--rule', 'rounds=10'], daruma: ['--rule', 'length=short'], slide: ['--rule', 'size=3', '--rule', 'rounds=1'], nanpure: ['--rule', 'size=6', '--rule', 'rounds=1', '--rule', 'clue=false'],
};
const ids = [
  'kaburi', 'anzan', 'golf', 'numtouch', 'mannaka', 'oxquiz', 'kotoba', 'fukuwarai', 'nawa', 'darts', 'amida', 'narabe', 'kingyo', 'tower', 'fusen', 'kage', 'hane', 'tsunagi', 'kachikan', 'nearpin', 'kanjiplus', 'jigsaw', 'hitofude', 'make10', 'ishin',
  'oogiri', 'hanabi', 'somen', 'kirigami', 'iromizu', 'heitai', 'oni', 'race', 'katachi', 'rhythm', 'todofuken', 'meoshi', 'tokei', 'tenbin',
  'karuta', 'acchi', 'daruma', 'slide', 'nanpure', // 2026-10-28 の新しい5つ（12-12 に足した）
  'kabu', 'beach', 'mizukiri', 'strike', 'suika', 'keiba', 'yaminabe',
];
// 進行の変わる詳細設定をありにした形（名前 → [ゲーム, 引数]）
const MORE = {
  'auto-keiba-hidden': ['keiba', ['--rule', 'rounds=3', '--rule', 'hidden=on']], 'auto-yaminabe-aan': ['yaminabe', ['--rule', 'rounds=3', '--rule', 'aan=on', '--cpus', '2']],
  'auto-hitofude-author': ['hitofude', ['--rule', 'level=easy', '--rule', 'author=on']], 'auto-machigai-maker': ['machigai', ['--rule', 'maker=on', '--rule', 'diffs=3', '--rule', 'time=45']],
};
export const checks = Object.fromEntries([...ids.map((id) => [`auto-${id}`, { game: id, args: SHORT[id] ?? [], max: 600 }]), ...Object.entries(MORE).map(([k, [game, args]]) => [k, { game, args, max: 600 }])]);
export default kit(Object.fromEntries([...ids.map((id) => [`auto-${id}`, (ctx) => autoTwo(ctx, id)]), ...Object.entries(MORE).map(([k, [id]]) => [k, (ctx) => autoTwo(ctx, id)])]));

async function autoTwo(ctx, id) {
  const { pages, guests, sleep, shot, ok, timeLeft, overTime } = ctx;
  for (const p of pages) {
    await grabState(p, id);
    await armStamp(p);
    await q(p, async (id) => {
      const G = window.__G;
      window.__rules = Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def]));
      window.__sent = 0;
      window.__nulls = 0;
      window.__applied = new Set();
      const ap = G.apply;
      G.apply = function (s, m) { const r = ap.apply(this, arguments); if (r && Number.isInteger(m?.p) && m.p >= 0) window.__applied.add(m.p); return r; };
      // 大縄とびは跳ぶ手を送らず、各自の端末が「跳べなかった」だけを送る（ゲームの cpu() は人の席では使われない）。そこで「ジャンプ！」を、
      // 縄が足元に来る 0.15秒前に押し（指で押したのと同じ pointerdown）、3回目と、ほかの 5% はわざと押さない（だれもが1回はひっかかって手を送るように）。押した数を「送った手」に数える
      if (id === 'nawa') {
        const { timesOf } = await import(new URL('js/games/nawa.js', location.href).href);
        const r0 = G.render;
        G.render = function (root, s) {
          const ret = r0.apply(this, arguments);
          if (s.phase === 'play' && !window.__nwStart) {
            window.__nwStart = performance.now();
            const T = timesOf(s.rules);
            let k = 0;
            const tick = setInterval(() => {
              if (window.__s?.phase !== 'play') { clearInterval(tick); return; }
              const t = performance.now() - window.__nwStart;
              while (k < T.length && t >= T[k] - 150) {
                k++;
                const b = document.querySelector('.nw-btn');
                if (b && k !== 3 && Math.random() >= 0.05) { b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); window.__sent++; }
              }
            }, 10);
          }
          return ret;
        };
      }
    }, id);
  }
  await startGame(ctx);
  const started = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__s && !!window.__o, null, 20000)));
  ok('前提: 2台とも始まった', started.every(Boolean), started);
  await sleep(2600);
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  const t0 = Date.now();
  let over = false;
  // 判子を待つ 15秒と、書き留め・撮影の分を残して止める
  while (!over && timeLeft() > 20000) {
    for (const p of pages) {
      await q(p, () => {
        const s = window.__s, o = window.__o, G = window.__G;
        if (!s || !o?.canMove || G.result(s) || G.id === 'nawa') return; // 大縄とびは上で押す
        let m = null;
        // 大喜利は CPU が答えを書かない（入れないゲーム）ので、書く場面だけ決まった文を送る（ほかの場面はゲームの cpu()）
        if (G.id === 'oogiri' && s.phase === 'write' && !s.said?.[o.me]) { window.__sent++; o.onMove({ t: 'ans', q: s.q, text: `答え${o.me}の${s.q}` }); return; }
        try { m = G.cpu(s, o.me, { ...window.__rules, ...(s.rules ?? {}) }); } catch (e) { window.__cpuErr = String(e); }
        if (m) { window.__sent++; o.onMove(m); return; }
        window.__nulls++;
        // 早解きの1問勝負では、ゲームの cpu() が答える時刻はくじで、だれかが解くと短い猶予のあとは答えない。遅い側の人が1つも手を送らずに終わり、3 が運で落ちていた（2026-12-12）。
        // そこで、まだ1つも送っていない人は、ほかの人（CPU でない）の手が局面に入ったら、人と同じく画面の「パス」「あきらめ」を押す（押せるボタンがあるゲームだけ）
        if (window.__sent === 0 && [...window.__applied].some((p) => p !== o.me && !o.cpu?.[p])) {
          const b = [...document.querySelectorAll('#board button')].find((x) => /パス|あきらめ/.test(x.textContent) && !x.disabled && x.offsetParent !== null);
          if (b) { b.click(); window.__sent++; window.__passed = true; }
        }
      }).catch(() => {});
    }
    over = (await Promise.all(pages.map((p) => q(p, () => !!(window.__s && window.__G.result(window.__s))).catch(() => false)))).every(Boolean);
    await sleep(300);
  }
  const secs = Math.round((Date.now() - t0) / 1000);
  if (!over) { overTime(`決着まで（${secs}秒）`); return { seats, secs }; }
  const stamped = await waitStamp(pages);
  await sleep(1200);
  await shot(guests[0], `auto-${id}-guest`);
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ res: window.__G.result(window.__s), st: JSON.stringify(window.__s), sent: window.__sent, nulls: window.__nulls, applied: [...window.__applied], stamp: window.__stamp, cpuErr: window.__cpuErr ?? null, passed: !!window.__passed }))));
  console.log(`      （書き留め）${secs}秒・席 ${JSON.stringify(seats)}・送った手 ${fin.map((f) => f.sent + (f.passed ? '(パス)' : '')).join('/')}・結果 ${JSON.stringify(fin[0].res).slice(0, 200)}・判子 ${fin.map((f) => f.stamp).join('/')}`);
  ok('1 両方の画面で決着し、判子が出る', fin.every((f) => f.res) && stamped.every(Boolean), fin.map((f) => ({ res: f.res, stamp: f.stamp, cpuErr: f.cpuErr })));
  ok('2 両方の画面の局面がそろう', fin.every((f) => f.st === fin[0].st), fin.map((f) => f.st.slice(0, 400)));
  ok('3 人の2人とも、自分の画面から手を送った', fin.every((f) => f.sent > 0), fin.map((f) => ({ sent: f.sent, nulls: f.nulls, passed: f.passed, cpuErr: f.cpuErr })));
  ok('4 どの画面の局面にも、ほかの人の画面から送った手が入った', fin.every((f, i) => seats.every((st, j) => j === i || f.applied.includes(st))), fin.map((f) => f.applied));
  return { seats, secs, sent: fin.map((f) => f.sent), res: fin[0].res };
}
