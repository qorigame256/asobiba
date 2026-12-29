// 2つの中継サーバーへ同時につなぐ所（app/js/net.js。2026-12-29）の確かめ（node tools/probes/net-two-logic.mjs。画面なし・1秒）。
//   仮の中継サーバー2つ（A・B）と仮の時計で、割れる・落ちる・取りこぼす・遅れる をまねる。1行ずつ OK / NG を出し、NG があれば終了コード 1。
let bad = 0;
const ok = (name, v, more) => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${JSON.stringify(more)}`}`); };
let now = 0, queue = [];
const at = (ms, f) => queue.push({ t: now + ms, f });
const run = (ms) => { const end = now + ms; for (;;) { queue.sort((a, b) => a.t - b.t); if (!queue.length || queue[0].t > end) break; const x = queue.shift(); now = x.t; x.f(); } now = end; };
Date.now = () => 1e12 + now;
let W; // { A, B: { open: つながる時刻, lag, pass(送った側, 受けた側, 知らせ), clients } }
globalThis.mqtt = { connect(url) {
  const w = url.includes('emqx') ? W.A : W.B, on = {};
  const c = { pub: 0, on(k, f) { on[k] = f; }, emit: (k, ...a) => on[k]?.(...a), subscribe(t, o, f) { c.topic = t; at(5, () => f(null)); }, end() { c.dead = true; },
    publish(t, body) { c.pub += 1; for (const d of w.clients) at(w.lag, () => { if (!d.dead && !d.off && d.topic === t && (c === d || w.pass(w.clients.indexOf(c), w.clients.indexOf(d), JSON.parse(body)))) d.emit('message', t, body); }); } };
  w.clients.push(c);
  if (w.open !== null) at(w.open, () => { if (!c.dead) c.emit('connect'); });
  return c;
} };
const { connectRoom } = await import('../../app/js/net.js');
const world = (a = {}, b = {}) => { queue = []; W = { A: { open: 50, lag: 150, pass: () => true, clients: [], ...a }, B: { open: 80, lag: 300, pass: () => true, clients: [], ...b } }; };
const person = (id) => { const p = { got: [], self: [], st: [] }; p.net = connectRoom('ROOM1', id, (m) => p.got.push(m), (s) => p.st.push(s), (m) => p.self.push(m)); return p; };
const kinds = (p) => p.got.map((m) => m.v ?? m.type).join();

world(); { const a = person('a'), b = person('b'); run(1000); a.net.send({ type: 'x', v: 1 }); run(1000);
  ok('両方が動いていれば、同じ知らせは1回だけ届く（自分へ戻る分も）', kinds(b) === '1' && a.self.length === 1 && W.A.clients[0].pub === 1 && W.B.clients[0]?.pub === 1, [kinds(b), a.self.length]);
  ok('つながった知らせは1回だけ', a.st.join() === 'ready', a.st);
  ok('重なりを見分ける札は、ゲームの側へ渡さない', !('_n' in b.got[0]), b.got[0]); }
world({ pass: () => false }); { const a = person('a'), b = person('b'); run(1000); a.net.send({ type: 'x', v: 1 }); a.net.send({ type: 'live', v: 2 }, 0); run(1000);
  ok('片方が割れて届かなくても、もう片方で届く（位置の知らせも）', kinds(b) === '1,2', kinds(b)); }
world({ open: null }); { const a = person('a'), b = person('b'); run(1000); a.net.send({ type: 'x', v: 1 }); run(1000);
  ok('emqx につながらなくても遊べる', kinds(b) === '1' && a.st.join() === 'ready', [kinds(b), a.st]); }
world({}, { open: null }); { const a = person('a'), b = person('b'); run(1000); W.B.clients[0]?.emit('offline'); a.net.send({ type: 'x', v: 1 }); run(1000);
  ok('hivemq につながらなくても遊べて、切れた知らせは出ない', kinds(b) === '1' && a.st.join() === 'ready', [kinds(b), a.st]); }
world({ pass: () => false }, { open: 2000 }); { const a = person('a'), b = person('b'); run(1000); a.net.send({ type: 'hello', v: 1 }); run(500); const early = kinds(b); run(3000);
  ok('割れている間に送ったあいさつが、あとからつながった方で届く', early === '' && kinds(b) === '1', [early, kinds(b)]); }
world({}, { open: 9000 }); { const a = person('a'); run(500); a.net.send({ type: 'x', v: 0 }); run(4500); for (let i = 1; i <= 9; i++) a.net.send({ type: 'x', v: i }); run(6000);
  ok('あとからつながった方へ送り直すのは、8秒以内の新しい6通まで', W.B.clients[0]?.pub === 6, W.B.clients[0]?.pub); }
world({ open: 3000 }, { open: null }); { const a = person('a'), b = person('b'); run(1000); a.net.send({ type: 'x', v: 1 }); a.net.send({ type: 'live', v: 2 }, 0); run(4000);
  ok('どこにもつながっていない間の大事な知らせは、つながったら届く（位置は捨てる）', kinds(b) === '1', kinds(b)); }
{ let n = 0; world({ lag: 20, pass: () => (n += 1) > 3 }); const a = person('a'), b = person('b'); run(1000);
  for (const v of [1, 2]) { a.net.send({ type: 'state', v: 's' + v }); a.net.send({ type: 'react', v: 'r' + v }); a.net.send({ type: 'live', v: 'p' + v }, 0); }
  run(2000); const l = kinds(b).split(',');
  ok('片方だけ取りこぼしても、古い部屋の様子と位置があとから上書きしない', l.includes('s2') && !l.includes('s1') && l.includes('p2') && !l.includes('p1'), l);
  ok('古くても、一言のような知らせは捨てない', l.includes('r1') && l.includes('r2'), l); }
world(); { const a = person('a'); run(1000); const [x, y] = [W.A.clients[0], W.B.clients[0] ?? W.A.clients[0]]; x.emit('offline'); const one = a.st.join(); y.emit('offline'); const two = a.st.join(); x.emit('connect'); run(100);
  ok('両方とも切れたときだけ「切れた」と知らせ、どちらか戻れば「つながった」', one === 'ready' && two === 'ready,connecting' && a.st.join() === 'ready,connecting,ready', [one, two, a.st]); }
world({}, { open: 9000 }); { const a = person('a'); run(1000); W.A.clients[0].emit('offline');
  ok('2つ目がつながる前に1つ目が切れたら、待たずに「切れた」と知らせる', a.st.join() === 'ready,connecting', a.st); }
world(); { const a = person('a'), b = person('b'); run(1000); W.A.clients[0].emit('message', W.A.clients[0].topic, JSON.stringify({ from: 'old', type: 'x', v: 1 })); W.A.clients[0].emit('message', W.A.clients[0].topic, JSON.stringify({ from: 'old', type: 'x', v: 1 }));
  ok('札の無い知らせ（古い版の端末）も受け取る', a.got.length === 2, a.got); b.net.close(); a.net.send({ type: 'x', v: 1 }); run(1000);
  ok('閉じたら、どちらからも受け取らない', b.got.length === 0 && W.A.clients[1].dead && W.B.clients[1]?.dead, b.got); }
console.log(bad ? `NG ${bad}件` : 'net-two-logic OK');
process.exit(bad ? 1 : 0);
