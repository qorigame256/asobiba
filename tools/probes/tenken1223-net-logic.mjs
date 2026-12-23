// 2026-12-23 の点検の直し（組 net）の確認（node tools/probes/tenken1223-net-logic.mjs。数秒）。
//   #58 エアホッケー: 打ち返したあとに届いた古い「渡した」の知らせで、持ち主に戻らない。新しい渡し・先取りの譲り・失点のあとの位置は今までどおり受け取る。
//   #117 綱引き連打: 席の数で送る間隔が延び、送る時刻が席ごとにずれ、どの1秒もホストの送る数が収まる。締め切りの待ちと1回に増やせる数も間隔に合う。
import assert from 'node:assert/strict';

/* ---------- エアホッケー: 画面の代わりの部品と、手で進める時計で1台だけ動かし、知らせを手で渡す ---------- */
let now = 1000;
const raf = [];
performance.now = () => now;
globalThis.requestAnimationFrame = (f) => raf.push(f);
globalThis.cancelAnimationFrame = () => {};
const realInterval = globalThis.setInterval;
globalThis.setInterval = () => 0;
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
const makeEl = () => ({
  style: {}, classList: { toggle() {}, add() {}, remove() {} }, append() {}, addEventListener() {}, getContext: () => ctx,
  getBoundingClientRect: () => ({ top: 0, left: 0 }), clientWidth: 400,
});
globalThis.document = { createElement: makeEl, addEventListener() {} };
globalThis.window = { innerHeight: 900, devicePixelRatio: 1, addEventListener() {}, removeEventListener() {} };
const { default: hockey, table } = await import('../../app/js/games/hockey.js');

const run = (ms) => { for (let t = 0; t < ms; t += 16) { now += 16; for (const f of raf.splice(0)) f(now); } };
const BEAT = [0.9, 0.9]; // 相手のマレット（当たりには使わない）
// 席 me の端末を1台始める。from(席, …) でほかの端末からの位置の知らせを渡し、say() でこの端末がいちばん新しく送った位置の知らせを見る
function start(me, n) {
  raf.length = 0;
  const sent = [];
  const h = hockey.mount(makeEl(), {
    mode: 'online', me, names: ['A', 'B', 'C'].slice(0, n), rules: { players: n, points: 7 }, isHost: me === 0, cpuSeats: () => [], status: makeEl(), onOver() {},
    send: (d) => { sent.push(structuredClone(d)); },
  });
  const zero = Array(n).fill(0);
  const from = (seat, o, v, p, more = {}) => h.receive({ k: 's', ep: 0, o: [o], v: [v], c: [seat], m: [[seat, ...BEAT]], l: zero, gi: zero, ...(p ? { p: [p] } : {}), ...more });
  for (let p = 0; p < n; p++) if (p !== me) h.receive({ k: 'hi', c: [p], ack: true });
  return { h, sent, from, goals: () => sent.filter((d) => d.k === 'goal').length, say: () => sent.filter((d) => d.k === 's').at(-1) };
}

for (const n of [2, 3]) {
  const T = table(n);
  // 自分は席1。パックを、席1の陣地の境目の近くから席0の陣地へ向けて受け取る（すぐ越えて席0へ渡る）
  const home = T.serve(1), foe = T.serve(0);
  const len = Math.hypot(foe.x - home.x, foe.y - home.y);
  const dir = [(foe.x - home.x) / len, (foe.y - home.y) / len];
  let k = 0;
  while (T.zone({ x: home.x + dir[0] * k, y: home.y + dir[1] * k }) === 1) k += 0.005;
  const at = (d, v) => [home.x + dir[0] * (k + d), home.y + dir[1] * (k + d), dir[0] * v, dir[1] * v];
  const rally = () => {
    const s = start(1, n);
    s.from(0, 1, 1, at(-0.15, 1)); // 席0が渡した（1番）
    run(16);
    run(300);
    const d = s.say();
    assert.equal(d.o[0], 0, `ホッケー${n}人: 線を越えたら席0へ渡す`);
    return { ...s, v: d.v?.[0] ?? 2 };
  };
  {
    const s = rally();
    assert.ok(s.v > 1, `ホッケー${n}人: 渡すと番号が進む`);
    // 打ち返す前に席0が送っていた渡し直し（1番のまま）が、あとから届く
    s.from(0, 1, 1, at(-0.12, -1));
    run(220);
    assert.equal(s.say().o[0], 0, `ホッケー${n}人: 古い渡し直しで持ち主に戻らない`);
    // 相手が受け取ったと言うまで渡し直す（古い知らせの「席0が持ち主」では受け取ったと思わない）
    s.from(0, 0, s.v - 1, null);
    run(400);
    assert.ok(Array.isArray(s.say().p?.[0]), `ホッケー${n}人: 番号の古い返事では渡し直しをやめない`);
    // 席0が受け取って打ち返した新しい渡しは受け取る
    s.from(0, 1, s.v + 1, at(-0.15, -0.5));
    run(220);
    assert.equal(s.say().o[0], 1, `ホッケー${n}人: 新しい渡しは受け取る`);
    s.h.destroy();
  }
  {
    // 相手の位置が自分の陣地に入ってくる見込みで先取り → 相手がまだ持っていた（1番のまま）なら譲り、続く位置も受け取る
    const s = start(1, n);
    s.from(0, 0, 1, at(0.03, -1));
    run(300);
    assert.equal(s.say().o[0], 1, `ホッケー${n}人: 先取りする`);
    s.from(0, 0, 1, at(0.4, 0.2));
    run(250);
    assert.equal(s.say().o[0], 0, `ホッケー${n}人: 前の持ち主がまだ持っていたら譲る`);
    s.from(0, 0, 1, at(0.03, -1)); // 番号を戻しているので、同じ番号の続きの位置も使える
    run(300);
    assert.equal(s.say().o[0], 1, `ホッケー${n}人: 譲ったあとも相手の位置を受け取る`);
    assert.ok(s.say().v[0] > 2, `ホッケー${n}人: 譲って先取りし直したら、前と違う番号になる`);
    s.h.destroy();
  }
  {
    // 自分が本当の持ち主のとき、相手の外れた先取りで番号が進んだら、持ったまま追いつく
    const s = start(1, n);
    s.from(0, 1, 1, at(-0.3, 0));
    run(16);
    s.from(0, 1, 5, null);
    run(220);
    assert.equal(s.say().o[0], 1, `ホッケー${n}人: 番号だけ進んでも持ったまま`);
    assert.ok(s.say().v[0] >= 5, `ホッケー${n}人: 進んだ番号に追いつく`);
    // 番号の付いていない前の版の端末の知らせも、今までどおり受け取れる
    s.h.destroy();
    const old = start(1, n);
    old.h.receive({ k: 's', ep: 0, o: [1], c: [0], m: [], l: Array(n).fill(0), gi: Array(n).fill(0), p: [at(-0.3, 0)] });
    run(220);
    assert.equal(old.say().o[0], 1, `ホッケー${n}人: 番号の無い知らせの渡しも受け取る`);
    old.h.destroy();
  }
  {
    // 席0の失点（番号が進む）で席0の陣地に置き直されたあと、その前の渡し直しが届いても持ち主に戻らない
    const s = rally();
    const lost = Array(n).fill(0); lost[0] = 1;
    s.h.receive({ k: 'goal', ep: 0, v: [s.v + 1], l: lost, gi: Array(n).fill(0), c: [0] });
    s.from(0, 1, s.v, at(-0.12, -1), { l: lost });
    run(250);
    assert.equal(s.say().o[0], 0, `ホッケー${n}人: 失点の前の渡しで持ち主に戻らない`);
    assert.equal(s.goals(), 0);
    s.h.destroy();
  }
}
globalThis.setInterval = realInterval;

/* ---------- 綱引き連打 ---------- */
const { default: tsuna, sendMsOf, graceOf, slotAt, maxStepOf } = await import('../../app/js/games/tsuna.js');
{
  const S = (n) => ({ ...tsuna.init(n, 7), phase: 'play' });
  assert.equal(sendMsOf(S(2)), 400, '綱引き: 2人は前と同じ間隔');
  assert.equal(graceOf(S(2)), 1500, '綱引き: 2人は前と同じ待ち');
  for (let n = 2; n <= 10; n++) {
    const s = S(n), ms = sendMsOf(s);
    // 全員が押し続けたときの、ホストの送る数（自分の分＋CPU の分＋ゲストの手の送り直し＝全員分）
    const at = [];
    for (let p = 0; p < n; p++) for (let t = 0, k = slotAt(s, p, 0); t < 32000; t += 10) { const q = slotAt(s, p, t); if (q > k) at.push(t); k = q; }
    at.sort((a, b) => a - b);
    const most = Math.max(...at.map((t) => at.filter((x) => x >= t && x < t + 1000).length));
    assert.ok(most <= 6, `綱引き: ${n}人でどの1秒も6通まで（${most}通）`);
    assert.ok(maxStepOf(s) >= (ms / 1000) * 25, `綱引き: ${n}人の間隔でも、1秒25回の連打が1回で送れる`);
    // 30秒の終わりまで押した分は、待ちのうち（通信の遅れに1秒残して）に送られる
    for (let p = 0; p < n; p++) {
      const last = slotAt(s, p, 30000);
      assert.ok(slotAt(s, p, tsuna.referee(s).ms - 1000) > last, `綱引き: ${n}人の席${p}の最後の送りが締め切りに間に合う`);
    }
    assert.ok(tsuna.apply(s, { p: 0, t: 'tap', n: maxStepOf(s) }), `綱引き: ${n}人で1回に増やせる数まで受け付ける`);
    assert.equal(tsuna.apply(s, { p: 0, t: 'tap', n: maxStepOf(s) + 1 }), null);
  }
  // CPU: 10人でも1秒に4〜6回ぶん押し、30秒ぶんを最後の番で送りきる。送る数は人と同じ間隔
  let s = tsuna.apply(tsuna.init(10, 99, { rules: { weight: 'heavy' } }), { p: -1, t: 'go' });
  let moves = 0;
  const t0 = now;
  for (; now - t0 < tsuna.referee(s).ms; now += 50) {
    const m = tsuna.cpu(s, 3);
    if (m) { moves++; s = { ...tsuna.apply(s, { ...m, p: 3 }), phase: 'play', taps: s.taps.map((v, p) => (p === 3 ? m.n : v)) }; }
  }
  assert.ok(moves >= 14 && moves <= 16, `綱引き: CPU の送る数（${moves}回）`);
  assert.ok(s.taps[3] >= 115 && s.taps[3] <= 180, `綱引き: CPU の連打の合計（${s.taps[3]}回）`);
  // 代打の CPU: 人が席に戻っていた10秒の分を、入り直したときにまとめて足さない
  let w = tsuna.apply(tsuna.init(2, 98, { rules: { weight: 'heavy' } }), { p: -1, t: 'go' });
  const run1 = () => { for (const end = now + 1000; now < end; now += 50) { const m = tsuna.cpu(w, 1); if (m) return m.n - w.taps[1]; } return 0; };
  tsuna.cpu(w, 1);
  now += 500;
  run1();
  now += 10000;
  const back = run1();
  assert.ok(back >= 1 && back <= 7, `綱引き: 代打に入り直した CPU がまとめて足さない（${back}回）`);
}
console.log('tenken1223-net-logic OK');
process.exit(0);
