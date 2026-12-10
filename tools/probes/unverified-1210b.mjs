// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-10 の2回目に確かめるもの（11-11 と 11-16 の Codex の点検の直し・11-11 の39回目の案）の play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1210.mjs。名前は下の見出し）。
//   race-crash … node tools/play-two.mjs race --rule course=u --no-start --script <この台本>（UNV_CHECK=race-crash）
//     方眼紙レースのはみ出して戻る所に車がいたとき（11-11 の直し。race.js の pathBack）: 人2人の部屋で、部屋を作った人の画面が、始まった局面から
//     両方の手を何通りも試して「片方の車がはみ出し、はみ出す手前のマス（trace の位置）にもう片方の車が止まっている」局面に着く手の並びを探す
//     （もう片方は休みの車を先に探し、無ければこの手で動いて止まった車）。両方の画面が自分の席の手を画面と同じ o.onMove で送る。
//     両方の画面で、はみ出した車がもう片方と別のマスに置かれ（前は同じマスに重なった）、2台の局面が同じになる。
//   oni-two … node tools/play-two.mjs oni --rule onis=2 --guests 4 --no-start --script <この台本>（UNV_CHECK=oni-two）
//     見えない鬼ごっこの鬼2人（11-11 の39回目の案）: 人5人の部屋で始め、始まったあとに6人目を観戦で入れる。逃げる人はその場にとどまり、2人の鬼は木をよけて逃げる人へ近づく。
//     1回目の鬼の番は、1人目の鬼が選んだあと: その画面に「もう1人の鬼が選ぶのを待っています…」が出る・どの画面でも鬼はまだ動かない・2人目の鬼の画面はまだ選べる。
//     2人目が選ぶと、どの画面でも2人の鬼が同じ一手で一斉に動く。決着の文に、逃げる側の画面と観戦の画面で鬼2人の名前が出る。
//   hk-tie … node tools/play-two.mjs hockey --rule points=3 --rule pucks=2 --script <この台本>（hook の写しで。UNV_CHECK=hk-tie）
//     エアホッケーの決着の1点と同時の失点（11-16 の直し。hockey.js の mergeLost の決着したあとの所。2人は 11-19 から同点なら延長）:
//     2対2 にしてから、両方の画面でほかの端末の知らせを止め、2台とも自分のゴールにパックを入れる（それぞれの画面では相手の勝ちで決着）。
//     止めていた知らせを渡すと、2台とも 3対3 にそろい、決着を取り消して続ける（「もう一回」が消える）。そのあと片方だけが1点取られると、2台で同じ勝ち負けで決着する。
//   hk-late … 同じ形（UNV_CHECK=hk-late）: 2対1（ゲストの得点が2）から、部屋を作った人が決着の1点を取られるのと同時にゲストも1点取られる。
//     部屋を作った人の画面は 1対3 のまま決着していたのが、知らせを渡すと 2台とも 2対3 で同じ勝ち負けになる（順位は変わらず点数だけ直る）。
//   hk-overtime … node tools/play-two.mjs hockey --rule time=60 --rule pucks=2 --script <この台本>（hook の写しで。UNV_CHECK=hk-overtime）
//     制限時間の延長で同点に戻ったとき（11-16 の直し）: 写しの __hk で2台の打ち合った時間を残り 0.5秒にして、0対0 の時間切れで延長に入る。
//     両方の画面でほかの端末の知らせを止め、2台とも自分のゴールにパックを入れる（それぞれ相手の勝ちで決着）。知らせを渡すと、2台とも 1対1 で決着を取り消して延長を続け、
//     「もう一回」が消え、入れられたパックが2台で同じ位置に置き直される。そのあと片方だけが1点取られると、2台で同じ勝ち負けで決着する。
//   yuki-back … node tools/play-two.mjs yuki --script <この台本>（hook の写しで。UNV_CHECK=yuki-back）
//     雪合戦の部屋を出た人が戻ったとき（11-09 の直し。yuki.js の releaseSims）: ゲストが部屋を出て、部屋を作った人の画面でその席を CPU が代わる（CPU の動きができる）。
//     ゲストが同じ画面のまま部屋コードで入り直し（まず観戦になる）、「◯◯の代わりに入る」で自分の席に戻ると（観戦の人が空いた席に入るのと同じ道）、部屋を作った人の画面でその席の CPU の動きが捨てられる。ゲストが自分の陣地の左・右を順に押して歩くと（白の人の画面は左右も回して描くので、盤の上では逆の向き）、
//     部屋を作った人の画面のゲストの位置（描く位置と同じ選び方: CPU の動き → 届いた位置）もついてくる（前は CPU の動きが残り、止まって見えた）。
//   somen-clash … node tools/play-two.mjs somen --rule gold=off --no-start --script <この台本>（hook の写しで。UNV_CHECK=somen-clash）
//     流しそうめんでほかの人と同じ品を取り合ったとき（11-10）: 人2人の部屋で、1つ目の品を、部屋を作った人は自分の画面で流れ始めて 0.7秒、ゲストは 0.9秒の所で押す（品を押す合図を送る。
//     ゲストの画面は部屋を作った人の手が届くとその品を消すので、hook の写しで、ゲストが押すまでゲストの画面に届く知らせをためておき、押してから渡す）。
//     押した2台ともその品がその場で消え、2台とも部屋を作った人（自分の画面で早く押した方）が取ったことになり、点数が2台で同じになる。
// hook の写しは unverified-1210.mjs が作る（hk: net.js の __drop(msg, 渡す関数) と、hockey.js の globalThis.__hk（通信の覚え・局面・盤の形・動かしている席）。
//   yuki: yuki.js の画面の覚え ui を globalThis.__yui() で読めるようにする1行）。
// 自分のゴールにパックを入れるのは、その端末が持っているパックを、自分のマレットの横のゴールの口に置いて外へ向けて動かすだけ（ゴールの数え方は本物のまま）。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。ページの例外も数え、あれば NG にする。

const CHECK = process.env.UNV_CHECK;

export default async function (ctx) {
  const { host, guests } = ctx;
  const checks = {};
  const ok = (name, v, info) => {
    checks[name] = info === undefined ? !!v : [!!v, info];
    console.log(`${v ? 'OK' : 'NG'}  ${name}`);
    if (!v && info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1500));
  };
  const errs = [];
  const watchErr = (who, p) => p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  watchErr('ホスト', host);
  guests.forEach((g, i) => watchErr(`ゲスト${i + 1}`, g));
  const T = { 'race-crash': raceCrash, 'oni-two': oniTwo, 'hk-tie': (c) => hkTie(c, 'tie'), 'hk-late': (c) => hkTie(c, 'late'), 'hk-overtime': hkOvertime, 'yuki-back': yukiBack, 'somen-clash': somenClash }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs, watchErr });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);
// ゲームの render を包んで、最後に描いた局面と描き方を window.__s・window.__o に置く（ゲームのファイルは変えない）
const grabState = (p, id) => q(p, async (id) => {
  const { GAMES } = await import('./js/games/index.js');
  const g = GAMES[id];
  if (g.__grab) return;
  const orig = g.render;
  g.render = function (root, s, o) { window.__s = s; window.__o = o; return orig.apply(this, arguments); };
  g.__grab = true;
}, id);
const start = async (host, readyAll) => {
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
};

/* ---------- 方眼紙レースのはみ出して戻る所に車がいたとき ---------- */
async function raceCrash({ host, guests, sleep, shot, ok, readyAll }) {
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) await grabState(p, 'race');
  await start(host, readyAll);
  const opened = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'open' && window.__s.k === 0, null, 15000)));
  ok('前提: 2台とも1手目が始まった', opened.every(Boolean), opened);
  // 部屋を作った人の画面で、着く手の並びを探す（ゲームの apply と resolve をそのまま使う。局面は同じ手から必ず同じになる）
  const found = await q(host, async () => {
    const mod = await import('./js/games/race.js');
    const G = mod.default;
    const { choices, trace, courseOf } = mod;
    const s0 = window.__s;
    const c = courseOf(s0.course);
    let seed = 12345;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let any = null;
    for (let t = 0; t < 20000; t++) {
      let s = s0;
      const plan = [];
      for (let turn = 0; turn < 12 && s.phase === 'open'; turn++) {
        const picks = s.cars.map((_, p) => { if (!G.canAct(s, p)) return null; const ch = choices(s, p); return ch[(rnd() * ch.length) | 0]; });
        let x = s;
        picks.forEach((a, p) => { if (a) x = G.apply(x, { p, t: 'go', k: s.k, a }) ?? x; });
        const nx = G.apply(x, { p: -1, t: 'close' });
        plan.push(picks);
        for (const p of [0, 1]) {
          const o = 1 - p;
          if (!picks[p] || !nx.cars[p].crash || nx.cars[o].crash || nx.cars[o].fin) continue;
          const car = s.cars[p];
          const d = [car.x + car.vx + picks[p][0], car.y + car.vy + picks[p][1]];
          const tr = trace(c, car.x, car.y, d[0], d[1]);
          if (nx.cars[o].x !== tr.x || nx.cars[o].y !== tr.y) continue;
          const hit = { plan: plan.map((r) => r.slice()), crasher: p, other: o, resting: s.cars[o].rest > 0, back: [tr.x, tr.y], tries: t };
          if (hit.resting) return hit;
          any ??= hit;
        }
        s = nx;
      }
    }
    return any;
  });
  ok('前提: はみ出す手前のマスにもう片方の車が止まる手の並びが見つかった', !!found, found);
  if (!found) return null;
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  // 1手ずつ、両方の画面が自分の席の手を送る（休みの車は送らない）。手が締め切られて次の手になるのを待つ
  for (let k = 0; k < found.plan.length; k++) {
    const atK = await Promise.all(pages.map((p) => waitFor(p, (k) => window.__s?.phase === 'open' && window.__s.k === k, k, 15000)));
    if (!atK.every(Boolean)) { ok(`前提: ${k + 1}手目が始まった`, false, atK); return found; }
    await Promise.all(pages.map((p, i) => {
      const a = found.plan[k][seats[i]];
      return a ? q(p, ({ k, a }) => window.__o.onMove({ t: 'go', k, a }), { k, a }) : null;
    }));
  }
  const last = found.plan.length;
  const done = await Promise.all(pages.map((p) => waitFor(p, (k) => window.__s && (window.__s.k >= k || window.__s.phase === 'end') && window.__s.cars.some((c) => c.crash), last, 15000)));
  ok('前提: はみ出した手まで進んだ', done.every(Boolean), done);
  await sleep(600);
  const view = await Promise.all(pages.map((p) => q(p, () => ({
    cars: window.__s.cars.map((c) => ({ x: c.x, y: c.y, crash: c.crash, rest: c.rest })),
    drawn: [...document.querySelectorAll('#board .rc-car')].map((e) => [e.getAttribute('cx'), e.getAttribute('cy')].join(',')),
  }))));
  await shot(host, 'race-crash-host');
  await shot(g, 'race-crash-guest');
  const { crasher: p, other: o } = found;
  const sep = view.map((v) => !(v.cars[p].x === v.cars[o].x && v.cars[p].y === v.cars[o].y) && v.cars[p].crash);
  ok(`1 はみ出した車が、もう片方（${found.resting ? '休みの車' : 'この手で止まった車'}）と同じマスに重ならない（両方の画面）`, sep.every(Boolean), { found: { ...found, plan: found.plan.length }, view });
  ok('2 盤に描いた2台の車も別の位置（両方の画面）', view.every((v) => v.drawn.length === 2 && v.drawn[0] !== v.drawn[1]), view.map((v) => v.drawn));
  ok('3 2台の局面の車の位置が同じ', JSON.stringify(view[0].cars) === JSON.stringify(view[1].cars), view.map((v) => v.cars));
  return { ...found, plan: found.plan.length, view };
}

/* ---------- 見えない鬼ごっこの鬼2人 ---------- */
async function oniTwo({ host, guests, join, sleep, shot, ok, readyAll }) {
  const players = [host, ...guests];
  const names = ['ホスト', ...guests.map((_, i) => `ゲスト${i + 1}`)];
  for (const p of players) await grabState(p, 'oni');
  await start(host, readyAll);
  const began = await Promise.all(players.map((p) => waitFor(p, () => window.__s?.phase === 'run' && window.__s.k === 1, null, 15000)));
  ok('前提: 5台とも始まった', began.every(Boolean), began);
  const watcher = await join('ミルダケ');
  await grabState(watcher, 'oni');
  const watching = await waitFor(watcher, () => !!window.__s && (window.__o?.me ?? -1) < 0, null, 15000);
  ok('前提: 6人目は観戦で入った', watching);
  const seatOf = await Promise.all(players.map((p) => q(p, () => window.__o.me)));
  const s0 = await q(host, () => ({ oni: window.__s.oni, oni2: window.__s.oni2 }));
  ok('前提: 鬼が2人いる', Number.isInteger(s0.oni2) && s0.oni !== s0.oni2, s0);
  const pageOf = (seat) => players[seatOf.indexOf(seat)];
  const nameOf = (seat) => names[seatOf.indexOf(seat)];
  const oniA = pageOf(s0.oni), oniB = pageOf(s0.oni2);
  const runnerPages = players.filter((_, i) => seatOf[i] !== s0.oni && seatOf[i] !== s0.oni2);
  // 鬼の一手: 選べるマスのうち、まだつかまっていない逃げる人（first なら並びの前から、そうでなければ後ろから）に木をよけていちばん近づくマス
  const chasePick = (p, first) => q(p, async (first) => {
    const { chaseMoves, nbrs } = await import('./js/games/oni.js');
    const s = window.__s, me = window.__o.me;
    const dist = (from) => { const d = Array(81).fill(Infinity); d[from] = 0; const qu = [from]; for (let i = 0; i < qu.length; i++) for (const n of nbrs(qu[i], s.trees)) if (d[n] === Infinity) { d[n] = d[qu[i]] + 1; qu.push(n); } return d; };
    let alive = [...Array(s.n).keys()].filter((r) => r !== s.oni && r !== s.oni2 && s.alive[r]);
    if (!first) alive = alive.reverse();
    const goal = s.pos[alive[0]];
    const d = dist(goal);
    const opts = chaseMoves(s, me);
    return opts.reduce((b, c) => (d[c] < d[b] ? c : b), opts[0]);
  }, first);
  const send = (p, t, to) => q(p, ({ t, to }) => window.__o.onMove({ t, k: window.__s.k, to }), { t, to });
  let firstChase = null;
  for (let turn = 0; turn < 16; turn++) {
    const k = await q(host, () => window.__s.k);
    if (await q(host, () => window.__s.phase === 'end')) break;
    // 逃げる人は全員その場にとどまる
    for (const p of runnerPages) {
      const can = await q(p, () => window.__s.phase === 'run' && window.__s.alive[window.__o.me] && !window.__s.moved[window.__o.me]);
      if (can) await send(p, 'run', await q(p, () => window.__s.pos[window.__o.me]));
    }
    const chase = await Promise.all([...players, watcher].map((p) => waitFor(p, (k) => window.__s.k === k && window.__s.phase === 'chase', k, 10000)));
    if (!chase.every(Boolean)) { ok(`前提: ${k}手目の鬼の番になった`, false, chase); return null; }
    const a = await chasePick(oniA, true);
    await send(oniA, 'chase', a);
    if (!firstChase) {
      // 1人目の鬼だけが選んだところ
      await waitFor(oniA, (a) => window.__s.ogo?.includes(a), a, 8000);
      await sleep(1200);
      const mid = await Promise.all([...players, watcher].map((p) => q(p, () => ({ O: window.__s.O, O2: window.__s.O2, ogo: window.__s.ogo, phase: window.__s.phase, note: document.querySelector('#board .cc-log')?.textContent ?? '', go: !!document.querySelector('#board .on-go') }))));
      const iA = players.indexOf(oniA), iB = players.indexOf(oniB);
      await shot(oniA, 'oni-two-wait-oniA');
      await shot(oniB, 'oni-two-wait-oniB');
      firstChase = { a, mid };
      ok('1 先に選んだ鬼の画面に「もう1人の鬼が選ぶのを待っています…」が出る', mid[iA].note === 'もう1人の鬼が選ぶのを待っています…' && !mid[iA].go, mid[iA]);
      ok('2 もう1人の鬼の画面はまだ選べる（決めるボタンがある）', mid[iB].go, mid[iB]);
      ok('3 どの画面でも、鬼はまだ動いていない（真ん中のまま・まだ鬼の番）', mid.every((m) => m.phase === 'chase' && m.O === mid[0].O && m.O2 === mid[0].O2 && m.O === 40 && m.O2 === 40), mid.map((m) => [m.O, m.O2, m.phase]));
      const b = await chasePick(oniB, false);
      await send(oniB, 'chase', b);
      const moved = await Promise.all([...players, watcher].map((p) => waitFor(p, ({ a, b }) => window.__s.O === a && window.__s.O2 === b, { a, b }, 8000)));
      const steps = await Promise.all([...players, watcher].map((p) => q(p, () => [window.__s.step, window.__s.k, window.__s.phase])));
      ok('4 2人目が選ぶと、どの画面でも2人の鬼が同じ一手で一斉に動く', moved.every(Boolean) && steps.every((x) => x.join() === steps[0].join()), { a, b, moved, steps });
      await shot(runnerPages[0], 'oni-two-moved-runner');
      continue;
    }
    const b = await chasePick(oniB, false);
    await send(oniB, 'chase', b);
    await Promise.all([...players, watcher].map((p) => waitFor(p, (k) => window.__s.k > k || window.__s.phase === 'end', k, 8000)));
  }
  const ended = await Promise.all([...players, watcher].map((p) => waitFor(p, () => window.__s.phase === 'end', null, 10000)));
  ok('前提: どの画面でも決着した', ended.every(Boolean), ended);
  await sleep(1500);
  const res = await q(host, () => ({ caught: window.__s.caught.length }));
  ok('前提: 鬼の勝ち（3人つかまえた）', res.caught >= 3, res);
  const want = [nameOf(s0.oni), nameOf(s0.oni2)];
  const texts = await Promise.all([runnerPages[0], watcher].map((p) => q(p, () => document.body.innerText)));
  await shot(runnerPages[0], 'oni-two-end-runner');
  await shot(watcher, 'oni-two-end-watch');
  const has = (t) => /鬼（.+・.+）の勝ち/.test(t) && want.every((n) => t.includes(`鬼（`) && new RegExp(`鬼（[^）]*${n}[^）]*）`).test(t));
  ok('5 逃げる側の画面の決着の文に鬼2人の名前が出る', has(texts[0]), { want, text: texts[0].match(/.*の勝ち.*/g) });
  ok('6 観戦の画面の決着の文に鬼2人の名前が出る', has(texts[1]), { want, text: texts[1].match(/.*の勝ち.*/g) });
  return { oni: want, firstChase: firstChase && { a: firstChase.a } };
}

/* ---------- エアホッケーの同時の失点 ---------- */
// この画面が動かしている席のゴールに、その席が持っているパックを入れる（自分のマレットの横のゴールの口に置き、外へ動かす）
const concede = (p) => q(p, () => {
  const hk = globalThis.__hk;
  const c = hk.dv()[0];
  const i = hk.net.owners.findIndex((o) => o === c);
  if (i < 0) return { c, i, err: 'この席のパックが無い' };
  const H = hk.T.h, W = hk.T.w;
  Object.assign(hk.st.pucks[i], { x: W / 2 + 0.12, y: c === 0 ? H - 0.05 : 0.05, vx: 0, vy: c === 0 ? 3 : -3 });
  return { c, i };
});
// ほかの端末からの毎フレームの知らせを止めてためる（hold）・ためた分を順に渡す（release）
const hold = (p) => q(p, () => { window.__held = []; globalThis.__drop = (msg, pass) => { if (msg.type !== 'live') return false; window.__held.push(() => pass(msg)); return true; }; });
const release = (p) => q(p, () => { globalThis.__drop = null; const h = window.__held ?? []; window.__held = []; for (const f of h) f(); return h.length; });
const hkView = (p) => q(p, () => {
  const hk = globalThis.__hk, st = hk.st;
  return { lost: st.lost.slice(), score: st.score.slice(), over: st.over ? st.over.rank.slice() : null, timeUp: st.timeUp, again: !!document.querySelector('#board .hk button, #board button'), pucks: st.pucks.map((u) => [+u.x.toFixed(2), +u.y.toFixed(2)]), playing: hk.net.started && !st.over };
});
const hkReady = async (pages, ok) => {
  const started = await Promise.all(pages.map((p) => waitFor(p, () => globalThis.__hk?.net?.started === true, null, 25000)));
  ok('前提: 2台とも試合が始まった（写しの __hk が出ている）', started.every(Boolean), started);
  return started.every(Boolean);
};
// 1台だけ1点取られて、2台の失点がそろうのを待つ
const oneGoal = async (pages, p, sleep) => {
  const before = await q(p, () => globalThis.__hk.st.lost.reduce((a, b) => a + b, 0));
  const r = await concede(p);
  await sleep(1500);
  const all = await Promise.all(pages.map((x) => waitFor(x, (n) => globalThis.__hk.st.lost.reduce((a, b) => a + b, 0) >= n, before + 1, 6000)));
  return { r, all };
};
// 2台とも知らせを止めてから同時に自分のゴールへ入れ、決着を見てから知らせを渡す
const bothGoal = async (pages, sleep) => {
  for (const p of pages) await hold(p);
  const r = await Promise.all(pages.map((p) => concede(p)));
  await Promise.all(pages.map((p) => waitFor(p, () => !!globalThis.__hk.st.over, null, 5000)));
  await sleep(500);
  const before = await Promise.all(pages.map(hkView));
  return { r, before };
};
async function hkTie({ host, guests, sleep, shot, ok }, mode) {
  const [g] = guests;
  const pages = [host, g];
  if (!(await hkReady(pages, ok))) return null;
  await sleep(1500);
  const seat = await Promise.all(pages.map((p) => q(p, () => globalThis.__hk.dv()[0])));
  ok('前提: 部屋を作った人とゲストが別の席', seat[0] !== seat[1], seat);
  // tie: 2対2 にする（両方2点ずつ取られる）。late: 部屋を作った人が2点・ゲストが1点取られる
  const plan = mode === 'tie' ? [host, g, host, g] : [host, g, host];
  const steps = [];
  for (const p of plan) steps.push(await oneGoal(pages, p, sleep));
  const pre = await Promise.all(pages.map(hkView));
  ok(`前提: 2台とも失点が ${mode === 'tie' ? '2・2' : '2・1'} でそろい、まだ決着していない`, pre.every((v) => v.lost.join() === pre[0].lost.join() && !v.over) && pre[0].lost[seat[0]] === 2 && pre[0].lost[seat[1]] === (mode === 'tie' ? 2 : 1), { steps, pre });
  const { r, before } = await bothGoal(pages, sleep);
  await shot(host, `hk-${mode}-split-host`);
  await shot(g, `hk-${mode}-split-guest`);
  if (mode === 'tie') ok('前提: 知らせを止めている間、2台とも自分の1点で決着している', before.every((v) => !!v.over), { r, before });
  else ok('前提: 知らせを止めている間、ゲストの画面は 2対2 でまだ決着していない', !before[1].over && before[1].lost.every((x) => x === 2), { r, before });
  if (mode === 'tie') ok('前提: 止めている間は、2台とも相手の勝ちになっている（勝ち負けが食い違う）', before[0].over[seat[1]] === 1 && before[1].over[seat[0]] === 1, before);
  else ok('前提: 止めている間、部屋を作った人の画面はゲストの勝ちで、ゲストの得点が1つ少ない', before[0].over[seat[1]] === 1 && before[0].lost[seat[1]] === 1, before);
  const n = await Promise.all(pages.map(release));
  await sleep(2000);
  const after = await Promise.all(pages.map(hkView));
  await shot(host, `hk-${mode}-merged-host`);
  await shot(g, `hk-${mode}-merged-guest`);
  const same = after.every((v) => v.lost.join() === after[0].lost.join() && v.score.join() === after[0].score.join() && String(v.over) === String(after[0].over));
  if (mode === 'tie') {
    ok('1 知らせを渡すと、2台とも 3対3 にそろう', same && after[0].lost[seat[0]] === 3 && after[0].lost[seat[1]] === 3, { n, after });
    ok('2 2台とも決着を取り消して続ける（決着なし・試合中）', after.every((v) => v.over === null && v.playing), after);
  } else {
    ok('1 知らせを渡すと、2台とも 2対3 にそろう（部屋を作った人の画面の点数が直る）', same && after[0].lost[seat[0]] === 3 && after[0].lost[seat[1]] === 2, { n, after });
    ok('2 2台とも同じ勝ち負け（ゲストの勝ち）', after.every((v) => v.over && v.over[seat[1]] === 1 && v.over[seat[0]] === 2), after);
    return { before, after };
  }
  // tie のつづき: 部屋を作った人だけが1点取られる → 2台ともゲストの勝ち
  const last = await oneGoal(pages, host, sleep);
  await sleep(1000);
  const fin = await Promise.all(pages.map(hkView));
  await shot(host, 'hk-tie-final-host');
  await shot(g, 'hk-tie-final-guest');
  ok('3 そのあとの1点で、2台とも同じ勝ち負けで決着する', fin.every((v) => v.over && v.over[seat[1]] === 1 && v.over[seat[0]] === 2 && v.lost.join() === fin[0].lost.join()), { last, fin });
  return { before, after, fin };
}
async function hkOvertime({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  const pages = [host, g];
  if (!(await hkReady(pages, ok))) return null;
  await sleep(1000);
  const seat = await Promise.all(pages.map((p) => q(p, () => globalThis.__hk.dv()[0])));
  // 2台の打ち合った時間を残り 0.5秒にする（0対0 のまま時間切れ → 延長）
  for (const p of pages) await q(p, () => { const hk = globalThis.__hk; hk.st.played = hk.limit - 0.5; });
  const tu = await Promise.all(pages.map((p) => waitFor(p, () => globalThis.__hk.st.timeUp === true, null, 8000)));
  await sleep(800);
  const pre = await Promise.all(pages.map(hkView));
  ok('前提: 2台とも 0対0 で時間切れになり、延長に入った（決着なし）', tu.every(Boolean) && pre.every((v) => v.timeUp && !v.over && v.lost.every((x) => x === 0)), { tu, pre });
  const { r, before } = await bothGoal(pages, sleep);
  await shot(host, 'hk-overtime-split-host');
  await shot(g, 'hk-overtime-split-guest');
  ok('前提: 知らせを止めている間は、2台とも相手の勝ちで決着している', before[0].over?.[seat[1]] === 1 && before[1].over?.[seat[0]] === 1, { r, before });
  const n = await Promise.all(pages.map(release));
  await sleep(2000);
  const after = await Promise.all(pages.map(hkView));
  await shot(host, 'hk-overtime-merged-host');
  await shot(g, 'hk-overtime-merged-guest');
  ok('1 知らせを渡すと、2台とも 1対1 にそろい、決着を取り消して延長を続ける', after.every((v) => v.over === null && v.playing && v.timeUp && v.lost.every((x) => x === 1)), { n, after });
  const panels = await Promise.all(pages.map((p) => q(p, () => [...document.querySelectorAll('#board button')].map((b) => b.textContent.trim()).filter((t) => /もう一回/.test(t)))));
  ok('2 2台とも「もう一回」が消える', panels.every((x) => x.length === 0), panels);
  const near = (a, b) => a.every((u, i) => Math.abs(u[0] - b[i][0]) < 0.06 && Math.abs(u[1] - b[i][1]) < 0.06);
  ok('3 入れられたパックが2台で同じ位置に置き直される', near(after[0].pucks, after[1].pucks), after.map((v) => v.pucks));
  const last = await oneGoal(pages, g, sleep);
  await sleep(1000);
  const fin = await Promise.all(pages.map(hkView));
  await shot(host, 'hk-overtime-final-host');
  await shot(g, 'hk-overtime-final-guest');
  ok('4 そのあとの1点で、2台とも同じ勝ち負けで決着する', fin.every((v) => v.over && v.over[seat[0]] === 1 && v.over[seat[1]] === 2 && v.lost.join() === fin[0].lost.join()), { last, fin });
  return { before, after, fin };
}

/* ---------- 雪合戦の部屋を出た人が戻ったとき ---------- */
const leaveRoom = async (p) => { await p.click('#btn-leave'); await p.click('.leave-pop button:has-text("出る")', { timeout: 5000 }); await p.waitForSelector('#screen-home:not([hidden])', { timeout: 8000 }); };
async function rejoinByCode(p, code) {
  await p.evaluate(() => { const b = document.getElementById('btn-join-open'); if (b && !b.hidden && !document.getElementById('join-fold').classList.contains('open')) b.click(); });
  await p.waitForTimeout(400);
  await p.click('#join-code');
  await p.keyboard.type(code);
  await p.waitForSelector('#ask-name', { timeout: 8000 });
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#screen-play:not([hidden])', { timeout: 10000 });
}
// 部屋を作った人の画面での、席 p の位置（yuki.js の posOf と同じ選び方: CPU の動き → 届いた位置）と、CPU の動きがあるか
const hostSees = (p, seat) => q(p, async (seat) => {
  const { sims } = await import('./js/games/yuki.js');
  const ui = globalThis.__yui();
  const key = `${ui.cur.s.seed}:${seat}`;
  const c = sims.get(key) ?? ui.ghosts.get(seat) ?? null;
  return { sim: sims.has(key), x: c ? +c.x.toFixed(3) : null, y: c ? +c.y.toFixed(3) : null };
}, seat);
const selfAt = (p) => q(p, () => { const ui = globalThis.__yui(); return ui?.self ? { x: +ui.self.x.toFixed(3), y: +ui.self.y.toFixed(3), me: ui.me } : null; });
// 自分の陣地（画面の下の方）の、左から fx の所を押す
const walkTo = async (p, fx) => {
  const box = await p.locator('#board canvas').first().boundingBox();
  await p.mouse.click(box.x + box.width * fx, box.y + box.height * 0.88);
};
async function yukiBack({ host, guests, sleep, shot, ok, code }) {
  const [g] = guests;
  const live = await Promise.all([host, g].map((p) => waitFor(p, () => globalThis.__yui?.()?.cur?.s?.phase === 'play', null, 20000)));
  ok('前提: 2台とも雪合戦が始まった', live.every(Boolean), live);
  await sleep(1500);
  const seat = (await selfAt(g))?.me;
  ok('前提: ゲストの席が分かる', Number.isInteger(seat), seat);
  await leaveRoom(g);
  const sub = await waitFor(host, async (seat) => { const { sims } = await import('./js/games/yuki.js'); const ui = globalThis.__yui(); return sims.has(`${ui.cur.s.seed}:${seat}`); }, seat, 10000);
  ok('前提: 部屋を作った人の画面で、出た人の席を CPU が代わった（CPU の動きができた）', sub);
  await sleep(1500);
  await rejoinByCode(g, code);
  // 入り直すとまず観戦になり、「◯◯の代わりに入る」で出た人の席に入る（観戦の人が空いた席に入るのと同じ道）
  const watching = await waitFor(g, () => globalThis.__yui?.()?.me === null, null, 10000);
  ok('前提: 入り直したゲストはまず観戦', watching);
  await g.click('button:has-text("代わりに入る")', { timeout: 8000 });
  const back = await waitFor(g, (seat) => globalThis.__yui?.()?.me === seat && !!globalThis.__yui().self && globalThis.__yui().cur.s.phase === 'play', seat, 15000);
  ok('前提: ゲストが「代わりに入る」で同じ席に戻った', back, await selfAt(g));
  const freed = await waitFor(host, async (seat) => { const { sims } = await import('./js/games/yuki.js'); const ui = globalThis.__yui(); return !sims.has(`${ui.cur.s.seed}:${seat}`); }, seat, 8000);
  ok('1 戻ると、部屋を作った人の画面でその席の CPU の動きが捨てられる', freed);
  const marks = [];
  for (const fx of [0.15, 0.85]) {
    await walkTo(g, fx);
    await sleep(2500);
    marks.push({ fx, self: await selfAt(g), host: await hostSees(host, seat) });
  }
  await shot(host, 'yuki-back-host');
  await shot(g, 'yuki-back-guest');
  const near = (m) => m.self && m.host.x !== null && Math.abs(m.self.x - m.host.x) < 0.08 && Math.abs(m.self.y - m.host.y) < 0.08;
  ok('2 ゲストが左・右へ歩くと、部屋を作った人の画面のゲストの位置もついてくる', marks.every(near) && Math.abs(marks[1].host.x - marks[0].host.x) > 0.3 && !marks.some((m) => m.host.sim), marks);
  return { seat, marks };
}

/* ---------- 流しそうめんでほかの人と同じ品を取り合ったとき ---------- */
// 1つ目の品が、その画面で流れ始めてから age ミリ秒の所まで来たら押す（品の左の位置 = age / 流れ切る時間 × 112 − 6 %。somen.js の描き方）。
// 1つ目の品は最初に出る品なので、最初に出た品の要素を覚えて、それだけを押す（先に消えたら押さずに返す）
const grabAt = (p, age) => q(p, (age) => new Promise((done) => {
  const s = window.__s;
  const it = s.items[0];
  const want = (age / it.d) * 112 - 6;
  let el = null;
  const tick = () => {
    el ??= document.querySelector('#board .sm-item');
    if (el && !el.isConnected) { done({ vanished: true }); return; }
    const left = el ? parseFloat(el.style.left) : NaN;
    if (el && left >= want) {
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      setTimeout(() => done({ left, gone: el.classList.contains('took') || !el.isConnected }), 80);
    } else requestAnimationFrame(tick);
  };
  tick();
}), age);
async function somenClash({ host, guests, sleep, shot, ok, readyAll }) {
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) await grabState(p, 'somen');
  await start(host, readyAll);
  const play = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play', null, 15000)));
  ok('前提: 2台とも流れ始めた', play.every(Boolean), play);
  const seat = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  const kind = await q(host, () => window.__s.items[0].k);
  // 部屋を作った人は 0.7秒、ゲストは 0.9秒の所で同じ品を押す（各自の画面の時間で比べるので、部屋を作った人が取る）。
  // ゲストの画面は、部屋を作った人の手が届くと（自分の画面の時間より早く押された品なので）その品を消す。ゲストの画面が押すまでは、届く知らせをためておき、押してから渡す
  await q(g, () => { window.__held = []; globalThis.__drop = (msg, pass) => { window.__held.push(() => pass(msg)); return true; }; });
  const [hg, gg] = await Promise.all([grabAt(host, 700), grabAt(g, 900)]);
  const held = await q(g, () => { globalThis.__drop = null; const h = window.__held; window.__held = []; for (const f of h) f(); return h.length; });
  await shot(g, 'somen-clash-guest-pressed');
  ok('1 押した品は、押した2台ともその場で消える（取ったときの動き）', hg.gone && gg.gone, { hg, gg, held });
  const both = await Promise.all(pages.map((p) => waitFor(p, () => window.__s.claims[0].length === 2, null, 6000)));
  await sleep(500);
  const view = await Promise.all(pages.map((p) => q(p, async () => {
    const { ownerOf } = await import('./js/games/somen.js');
    const s = window.__s;
    return { claims: s.claims[0], owner: ownerOf(s.claims[0])?.[0], scores: s.scores.slice(), chips: document.querySelector('#board')?.innerText.match(/\d+\s*点/g) ?? [] };
  })));
  await shot(host, 'somen-clash-host');
  await shot(g, 'somen-clash-guest');
  ok('2 2台とも、2人が押した品を部屋を作った人（早く押した方）が取ったことにする', both.every(Boolean) && view.every((v) => v.owner === seat[0]), view);
  ok('3 2台とも点数が同じで、取った人だけに品の点が入る', view.every((v) => v.scores.join() === view[0].scores.join()) && view[0].scores[seat[1]] === 0 && view[0].scores[seat[0]] !== 0, { kind, view });
  return { kind, hg, gg, view };
}
