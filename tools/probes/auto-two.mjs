// 人2人（別の入れ物＝別の端末）が、それぞれの画面から最後まで打って、2台の局面がそろうかを見る確かめ（tools/probe-kit.mjs の形。2026-12-12 に
// unverified-1211d.mjs を移した）。まとめて流すのは: node tools/run-checks.mjs tools/probes/auto-two.mjs [auto-<id> …]
// 新しいゲームの「別の端末どうし」を確かめるときは、下の ids に id を足す（長いゲームは SHORT に短い設定を足す。上限は run-checks.mjs が測って決める）。
// すること: 人の2人は、自分が打てる間（o.canMove）、ゲームの CPU と同じ考え方の手（GAMES[id].cpu(局面, 自分の席, 詳細設定の最初の値)）を、自分の画面から o.onMove で送る
//   （押す・なぞる画面は1台で見たものと同じなので、ここでは見ない）。0.3秒ごとに両方の画面で繰り返し、決着するまで。
//   大喜利（CPU を入れないゲーム）は人3人で、書く場面だけ決まった文を送る。大縄とびは「ジャンプ！」を時刻表どおりに押す。
//   1 両方の画面で決着する（ゲームの result が出て、判子が出る）。2 両方の画面の局面がそろう（JSON で同じ）。3 人の2人とも、自分の画面から手を1つ以上送った。
//   4 どの画面の局面にも、ほかの人の画面から送った手が入った（ゲームの apply を包んで、局面に入った手の席を覚える。届かない手は、相手の一覧に合わせ直されて局面はそろってしまうため）。
//     盤のゲームは、手に席が付かず、CPU の読みも apply を呼ぶので、0.2秒ごとに局面を見て、変わる前の番の席を覚える。
//   5 WATCH のゲーム（番の回る盤と札。2026-12-26）は、どちらの画面でも、局面が15秒変わらないことが無い（相手の番のまま両方が止まらないか）。止まったら両方の画面を撮ってそこでやめる。
//     名前の終わりが -loss のものは、ほかの人から届いた手の知らせ（type: 'move'）を4回に1回捨てる（中継サーバーが捨てたのと同じ形。main.js の healPeer が送り直す）。
//   名前が chain- のものは、1つの部屋のまま「ゲームを変える」で CHAINS のゲームを続けて遊ぶ（部屋を作り直さないので、番の回るゲームを何本もまとめて見られる）。
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';
import { ruleEvals } from '../play-common.mjs';

// 対局が長いゲームは、問題の数・時間をいちばん短い設定にする（2台の届き方を見るのには足りるため）。都道府県タッチは「速さのおまけ」ありで、2台の速さを比べる
// ナンプレは「時間でヒント」を切る（ありだと各画面が10秒ごとに答えを埋め、ゲーム自身が完成の手を送るので「3 手を送った」が数えられない。2026-12-14）
const SHORT = {
  todofuken: ['--rule', 'fast=true'], keiba: ['--rule', 'rounds=3'], yaminabe: ['--rule', 'rounds=3', '--cpus', '2'], oogiri: ['--guests', '2'], kabu: ['--rule', 'time=60'], beach: ['--rule', 'mode=count', '--rule', 'rounds=3', '--cpus', '2'], mizukiri: ['--rule', 'rounds=1'], strike: ['--rule', 'rounds=9'],
  tsunagi: ['--rule', 'size=5', '--rule', 'rounds=1'], jigsaw: ['--rule', 'size=3', '--rule', 'rounds=1'], kachikan: ['--rule', 'lives=1'],
  hitofude: ['--rule', 'rounds=1'], make10: ['--rule', 'rounds=5', '--rule', 'time=30'], ishin: ['--rule', 'rounds=5', '--rule', 'time=20'],
  hitogomi: ['--rule', 'rounds=3'], hiyoko: ['--rule', 'rounds=3'], reversi: ['--rule', 'size=6'], shogi: ['--rule', 'size=zoo'], mancala: ['--rule', 'pits=4', '--rule', 'stones=3'], kaisen: ['--rule', 'size=8'],
  hasami: ['--rule', 'size=7'], dots: ['--rule', 'size=3'], gomoku: ['--rule', 'size=13'], kabe: ['--rule', 'size=7'], memory: ['--rule', 'size=24'], colors: ['--rule', 'deal=5'], poker: ['--rule', 'end=hands', '--rule', 'hands=5'],
  karuta: ['--rule', 'rounds=10'], daruma: ['--rule', 'length=short'], slide: ['--rule', 'size=3', '--rule', 'rounds=1'], nanpure: ['--rule', 'size=6', '--rule', 'rounds=1', '--rule', 'clue=false'],
};
const ids = [
  'kaburi', 'anzan', 'golf', 'numtouch', 'mannaka', 'oxquiz', 'kotoba', 'fukuwarai', 'nawa', 'darts', 'amida', 'narabe', 'kingyo', 'tower', 'fusen', 'kage', 'hane', 'tsunagi', 'kachikan', 'nearpin', 'kanjiplus', 'jigsaw', 'hitofude', 'make10', 'ishin',
  'oogiri', 'hanabi', 'somen', 'kirigami', 'iromizu', 'heitai', 'oni', 'race', 'katachi', 'rhythm', 'todofuken', 'meoshi', 'tokei', 'tenbin',
  'karuta', 'acchi', 'daruma', 'slide', 'nanpure', // 2026-10-28 の新しい5つ（12-12 に足した）
  'kabu', 'beach', 'mizukiri', 'strike', 'suika', 'keiba', 'yaminabe', 'kaijo',
  'hitogomi', 'hiyoko', 'iraira', // 2026-12-26
];
// 番の回る盤と札（2026-12-26）。局面が STALL_MS 変わらなければ「止まった」（ここに足すのは、だれかが打てばすぐ次へ進むゲームだけ。問題の締め切りを待つゲームは入れない）
const WATCH = ['koori', 'reversi', 'connect4', 'shogi', 'mancala', 'kaisen', 'tasuu', 'kousen', 'hasami', 'dots', 'daifugo', 'colors', 'babanuki', 'sevens', 'poker', 'doubt', 'gomoku', 'cube4', 'kabe', 'akari', 'memory'];
const STALL_MS = 15000;
// ダウトは自動の打ち方だと決着まで2分〜9分とばらつき、上限で切れることがある（2027-01-01 に4回流して2回）。「5 局面が15秒変わらないことが無い」が OK なら、止まったのではない
ids.push(...WATCH);
const CHAINS = { 'chain-board1': ['reversi', 'mancala', 'dots'], 'chain-board2': ['shogi', 'tasuu', 'kousen', 'kaisen'], 'chain-board3': ['hasami', 'cube4', 'gomoku', 'kabe', 'akari'], 'chain-card1': ['daifugo', 'colors', 'sevens'], 'chain-card2': ['babanuki', 'poker', 'memory', 'doubt'] };
// 進行の変わる詳細設定をありにした形（名前 → [ゲーム, 引数]）
const MORE = {
  'auto-keiba-hidden': ['keiba', ['--rule', 'rounds=3', '--rule', 'hidden=on']], 'auto-yaminabe-aan': ['yaminabe', ['--rule', 'rounds=3', '--rule', 'aan=on', '--cpus', '2']],
  'auto-connect4-loss': ['connect4', []], 'auto-reversi-loss': ['reversi', SHORT.reversi], 'auto-daifugo-loss': ['daifugo', []], 'auto-babanuki-loss': ['babanuki', []],
  'auto-hitofude-author': ['hitofude', ['--rule', 'level=easy', '--rule', 'author=on']], 'auto-machigai-maker': ['machigai', ['--rule', 'maker=on', '--rule', 'diffs=3', '--rule', 'time=45']],
};
export const checks = Object.fromEntries([...ids.map((id) => [`auto-${id}`, { game: id, args: SHORT[id] ?? [], max: WATCH.includes(id) ? 180 : 600 }]), ...Object.entries(MORE).map(([k, [game, args]]) => [k, { game, args, max: k.endsWith('-loss') ? 180 : 600 }]), ...Object.entries(CHAINS).map(([k, [id]]) => [k, { game: id, args: SHORT[id] ?? [], max: 180 }])]);
export default kit(Object.fromEntries([...ids.map((id) => [`auto-${id}`, (ctx) => autoTwo(ctx, id)]), ...Object.entries(MORE).map(([k, [id]]) => [k, (ctx) => autoTwo(ctx, id, k.endsWith('-loss') ? 0.25 : 0)]), ...Object.entries(CHAINS).map(([k, list]) => [k, (ctx) => chain(ctx, list)])]));

// 1つの部屋のまま、list のゲームを順に最後まで打つ。残りの時間が45秒を切ったら、次のゲームは始めずに終える（始めなかったゲームは書き出す）
async function chain(ctx, list) {
  const { host, pages, sleep, timeLeft, overTime } = ctx;
  const out = {};
  for (const [i, id] of list.entries()) {
    if (i) {
      if (timeLeft() < 45000) { overTime(`${list.slice(i).join('・')} を始めるまで`); return out; }
      await q(host, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); [...document.querySelectorAll('button')].find((b) => b.textContent.includes('ゲームを変える') && !b.closest('.invite-pop'))?.click(); });
      await host.waitForSelector('.picker-pop:not(.closing) [data-id]');
      await q(host, (id) => document.querySelector(`.picker-pop:not(.closing) [data-id="${id}"]`).click(), id);
      for (const p of pages) await waitFor(p, () => document.getElementById('screen-play').classList.contains('in-lobby'), null, 10000);
      await sleep(600);
      for (const r of ruleEvals(id, (SHORT[id] ?? []).filter((x) => x.includes('=')))) await host.evaluate(r.eval);
    }
    for (const p of pages) await q(p, () => { clearInterval(window.__gapT); window.__s = null; window.__o = null; window.__stamp = null; }); // 前のゲームの見張りを止める（次のゲームの局面を前のゲームの result に渡して例外になる）
    out[id] = await autoTwo({ ...ctx, ok: (label, v, info) => ctx.ok(`${id}: ${label}`, v, info) }, id);
    if (!out[id].sent) return out; // 止まった・時間が足りなかった。決着していないので、次のゲームへは替えない
  }
  return out;
}

// ほかの人から届いた手の知らせを、rate の割合で捨てる（net.js は JSON.parse の答えが空なら捨てる。自分の id は送るときの JSON.stringify で知る。lost-last-move.mjs と同じ）
const lossy = (p, rate) => q(p, (rate) => {
  const jp = JSON.parse, js = JSON.stringify, isMsg = (v) => v && typeof v === 'object' && typeof v.from === 'string' && typeof v.type === 'string';
  window.__lost = 0;
  JSON.stringify = function (...a) { if (isMsg(a[0])) window.__myId = a[0].from; return js.apply(this, a); };
  const fate = new Map();
  let last = false; // 続けて2通は捨てない（送り直しまで続けて捨てると、運で15秒を超えるため）
  JSON.parse = function (...a) {
    const v = jp.apply(this, a);
    if (!isMsg(v) || v.type !== 'move' || !window.__myId || v.from === window.__myId) return v;
    const id = String(v._n); // 2つの中継サーバーから同じ知らせが届くので、捨てるかどうかは1通に1回だけ決める（2026-12-29）
    if (fate.has(id)) return fate.get(id) ? null : v;
    last = !last && Math.random() < rate;
    fate.set(id, last);
    if (last) { window.__lost++; return null; }
    return v;
  };
}, rate);
// 0.2秒ごとに局面を見て、変わらなかった間のいちばん長いもの（window.__gap。止まっている途中の分も入る）と、変わる前の番の席（window.__turned）を書き留める
const watchGap = (p) => q(p, () => {
  const G = window.__G;
  let sig = null, at = performance.now(), turn = null;
  clearInterval(window.__gapT); // 続けて遊ぶときの、前のゲームの分
  window.__gap = { max: 0, now: 0, at: null };
  window.__turned = new Set();
  window.__steps = 0;
  window.__gapT = setInterval(() => {
    const s = window.__s;
    if (!s) return;
    const now = performance.now(), v = JSON.stringify(s), done = !!G.result(s);
    if (v !== sig) {
      if (sig !== null) { window.__steps++; if (Number.isInteger(turn)) window.__turned.add(turn); }
      sig = v; at = now; turn = done ? null : G.turn(s);
    }
    window.__gap.now = done ? 0 : now - at;
    if (window.__gap.now > window.__gap.max) { window.__gap.max = window.__gap.now; window.__gap.at = { turn, step: window.__steps }; }
  }, 200);
});

async function autoTwo(ctx, id, loss = 0) {
  const { pages, guests, sleep, shot, ok, timeLeft, overTime } = ctx;
  const watch = WATCH.includes(id);
  for (const p of pages) {
    await grabState(p, id);
    await armStamp(p);
    if (loss) await lossy(p, loss);
    await q(p, async (id) => {
      const G = window.__G;
      window.__rules = Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def]));
      window.__sent = 0;
      window.__nulls = 0;
      window.__applied = new Set();
      const ap = G.apply;
      G.apply = function (s, m) { const r = ap.apply(this, arguments); if (r && Number.isInteger(m?.p) && m.p >= 0) window.__applied.add(m.p); return r; };
      // だるまさんがころんだは、各自の画面が1回の終わりに自分で「進んだ長さ」を送る（ボタンを押していないので 0）。ゲームの cpu() の手はそのあとになって入らず、ほとんど進まずに
      // 決着まで4〜10分かかっていた。そこで、画面が送る手の「進んだ長さ」を CPU と同じ考え方の数に替えて送る（2026-12-29）
      if (id === 'daruma') {
        const { cycleOf } = await import(new URL('js/games/daruma.js', location.href).href);
        const r0 = G.render;
        G.render = function (root, s, o) {
          const send = o.onMove;
          return r0.call(this, root, s, { ...o, onMove: (m) => { if (m?.t === 'cyc') { window.__sent++; const out = Math.random() < 0.2; m = { ...m, out, d: Math.floor((cycleOf(s.seed, s.k).walk / 100) * (0.5 + Math.random() * 0.3)) }; } send(m); } });
        };
      }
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
  for (const p of pages) await watchGap(p);
  const t0 = Date.now();
  let over = false;
  // 判子を待つ 15秒と、書き留め・撮影の分を残して止める
  while (!over && timeLeft() > 20000) {
    if (watch && (await Promise.all(pages.map((p) => q(p, () => window.__gap.now)))).some((ms) => ms >= STALL_MS)) break; // 止まった。下で NG にする
    for (const p of pages) {
      await q(p, () => {
        const s = window.__s, o = window.__o, G = window.__G;
        if (!s || !o?.canMove || G.result(s) || G.id === 'nawa' || G.id === 'daruma') return; // 大縄とび・だるまさんは上で押す・送る
        let m = null;
        // 大喜利は CPU が答えを書かない（入れないゲーム）ので、書く場面だけ決まった文を送る（ほかの場面はゲームの cpu()）
        if (G.id === 'oogiri' && s.phase === 'write' && !s.said?.[o.me]) { window.__sent++; o.onMove({ t: 'ans', q: s.q, text: `答え${o.me}の${s.q}` }); return; }
        try { m = G.cpu(s, o.me, { ...window.__rules, ...(s.rules ?? {}) }); } catch (e) { window.__cpuErr = String(e); }
        if (m !== null && m !== undefined) { window.__sent++; o.onMove(m); return; } // 盤のゲームの手は、マスの番号の 0 のことがある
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
  const gaps = await Promise.all(pages.map((p) => q(p, () => ({ ...window.__gap, steps: window.__steps, turn: window.__s ? window.__G.turn(window.__s) : null, me: window.__o?.me, can: !!window.__o?.canMove, lost: window.__lost ?? 0 }))));
  if (watch) {
    console.log(`      （書き留め）局面が変わらなかった最長 ${gaps.map((g) => (g.max / 1000).toFixed(1) + '秒').join('/')}・変わった数 ${gaps.map((g) => g.steps).join('/')}${loss ? `・捨てた手の知らせ ${gaps.map((g) => g.lost).join('/')}` : ''}`);
    const still = gaps.some((g) => g.max >= STALL_MS);
    if (still) for (const [i, p] of pages.entries()) await shot(p, `auto-${id}-stall-${i}`);
    ok('5 どちらの画面でも、局面が15秒変わらないことが無い', !still, gaps);
    if (loss) ok('前提: 手の知らせを1通以上捨てた', gaps.some((g) => g.lost > 0), gaps.map((g) => g.lost));
    if (still && !over) return { seats, secs, gaps };
  }
  if (!over) { overTime(`決着まで（${secs}秒）`); return { seats, secs }; }
  const stamped = await waitStamp(pages);
  await sleep(1200);
  await shot(guests[0], `auto-${id}-guest`);
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ res: window.__G.result(window.__s), st: JSON.stringify(window.__s), sent: window.__sent, nulls: window.__nulls, applied: [...(window.__G.multi ? window.__applied : window.__turned)], stamp: window.__stamp, cpuErr: window.__cpuErr ?? null, passed: !!window.__passed }))));
  console.log(`      （書き留め）${secs}秒・席 ${JSON.stringify(seats)}・送った手 ${fin.map((f) => f.sent + (f.passed ? '(パス)' : '')).join('/')}・結果 ${JSON.stringify(fin[0].res).slice(0, 200)}・判子 ${fin.map((f) => f.stamp).join('/')}`);
  ok('1 両方の画面で決着し、判子が出る', fin.every((f) => f.res) && stamped.every(Boolean), fin.map((f) => ({ res: f.res, stamp: f.stamp, cpuErr: f.cpuErr })));
  ok('2 両方の画面の局面がそろう', fin.every((f) => f.st === fin[0].st), fin.map((f) => f.st.slice(0, 400)));
  ok('3 人の2人とも、自分の画面から手を送った', fin.every((f) => f.sent > 0), fin.map((f) => ({ sent: f.sent, nulls: f.nulls, passed: f.passed, cpuErr: f.cpuErr })));
  ok('4 どの画面の局面にも、ほかの人の画面から送った手が入った', fin.every((f, i) => seats.every((st, j) => j === i || f.applied.includes(st))), fin.map((f) => f.applied));
  return { seats, secs, sent: fin.map((f) => f.sent), res: fin[0].res };
}
