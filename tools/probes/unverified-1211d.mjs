// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、10-31〜11-06 に足したゲームの行に残る「別の端末どうし（では遊んでいない）」を、
// 2026-12-11 の4回目に確かめる play-two.mjs 用の台本。まとめて流すのは tools/probes/unverified-1211d-run.mjs（名前は auto-<ゲームの id>）。
// 環境変数 UNV_CHECK が auto-<id> のとき: 人2人（別の入れ物＝別の端末）と、ゲームが入れる CPU で始め、人の2人は、自分が打てる間（o.canMove）、
//   ゲームの CPU と同じ考え方の手（GAMES[id].cpu(局面, 自分の席, 詳細設定の最初の値)）を、自分の画面から o.onMove で送る（押す・なぞる画面は1台で見たものと同じなので、ここでは見ない）。
//   0.3秒ごとに両方の画面で繰り返し、決着するまで（上限は UNV_MAXS 秒。既定 150）。
//   大喜利（CPU を入れないゲーム）は人3人で、書く場面だけ決まった文を送る。
//   1 両方の画面で決着する（ゲームの result が出て、判子が出る）。2 両方の画面の局面がそろう（JSON で同じ）。3 人の2人とも、自分の画面から手を1つ以上送った（送った数を書き留める）。
//   4 どの画面の局面にも、ほかの人の画面から送った手が入った（ゲームの apply を包んで、局面に入った手の席を覚える）。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。ページの例外も数え、あれば NG にする。

const CHECK = process.env.UNV_CHECK ?? '';
const MAXS = Number(process.env.UNV_MAXS) || 150;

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
  if (!CHECK.startsWith('auto-')) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await autoTwo({ ...ctx, ok, errs, id: CHECK.slice(5) });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);

async function autoTwo({ host, guests, readyAll, sleep, shot, ok, id }) {
  const [g] = guests;
  const pages = [host, ...guests]; // 大喜利は人3人（--guests 2）
  for (const p of pages) {
    await q(p, async (id) => {
      const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
      const G = GAMES[id];
      const orig = G.render;
      // 手が届いたときの「何もしない onMove」の描き方は拾わない（unverified-1211b.mjs の grabState と同じ）
      G.render = function (root, s, o) { if (!/^\(\) => \{\s*\}$/.test(String(o?.onMove))) { window.__s = s; window.__o = o; } return orig.apply(this, arguments); };
      window.__G = G;
      window.__rules = Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def]));
      window.__sent = 0;
      // 局面に入った手の席を覚える（相手の画面から送った手が、こちらの局面に本当に入ったかを見るため。届かない手は、相手の一覧に合わせ直されて局面はそろってしまう）
      window.__applied = new Set();
      const ap = G.apply;
      G.apply = function (s, m) { const r = ap.apply(this, arguments); if (r && Number.isInteger(m?.p) && m.p >= 0) window.__applied.add(m.p); return r; };
      window.__nulls = 0;
      window.__stamp = null;
      new MutationObserver(() => { const e = document.querySelector('.end-stamp'); if (e && !window.__stamp) window.__stamp = e.textContent; }).observe(document.body, { subtree: true, childList: true });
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
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  const started = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__s && !!window.__o, null, 20000)));
  ok('前提: 2台とも始まった', started.every(Boolean), started);
  await sleep(2600);
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  const t0 = Date.now();
  let over = false;
  while (!over && Date.now() - t0 < MAXS * 1000) {
    for (const p of pages) {
      await q(p, () => {
        const s = window.__s, o = window.__o, G = window.__G;
        if (!s || !o?.canMove || G.result(s) || G.id === 'nawa') return; // 大縄とびは上で押す
        let m = null;
        // 大喜利は CPU が答えを書かない（入れないゲーム）ので、書く場面だけ決まった文を送る（ほかの場面はゲームの cpu()）
        if (G.id === 'oogiri' && s.phase === 'write' && !s.said?.[o.me]) { window.__sent++; o.onMove({ t: 'ans', q: s.q, text: `答え${o.me}の${s.q}` }); return; }
        try { m = G.cpu(s, o.me, { ...window.__rules, ...(s.rules ?? {}) }); } catch (e) { window.__cpuErr = String(e); }
        if (m) { window.__sent++; o.onMove(m); } else window.__nulls++;
      }).catch(() => {});
    }
    over = (await Promise.all(pages.map((p) => q(p, () => !!(window.__s && window.__G.result(window.__s))).catch(() => false)))).every(Boolean);
    await sleep(300);
  }
  const stamped = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__stamp, null, 15000)));
  await sleep(1200);
  await shot(g, `auto-${id}-guest`);
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ res: window.__G.result(window.__s), st: JSON.stringify(window.__s), sent: window.__sent, nulls: window.__nulls, applied: [...window.__applied], stamp: window.__stamp, cpuErr: window.__cpuErr ?? null }))));
  const secs = Math.round((Date.now() - t0) / 1000);
  console.log(`      （書き留め）${secs}秒・席 ${JSON.stringify(seats)}・送った手 ${fin.map((f) => f.sent).join('/')}・結果 ${JSON.stringify(fin[0].res).slice(0, 200)}・判子 ${fin.map((f) => f.stamp).join('/')}`);
  ok(`1 両方の画面で決着し、判子が出る（${secs}秒）`, fin.every((f) => f.res) && stamped.every(Boolean), fin.map((f) => ({ res: f.res, stamp: f.stamp, cpuErr: f.cpuErr })));
  ok('2 両方の画面の局面がそろう', fin.every((f) => f.st === fin[0].st), fin.map((f) => f.st.slice(0, 400)));
  ok('3 人の2人とも、自分の画面から手を送った', fin.every((f) => f.sent > 0), fin.map((f) => ({ sent: f.sent, nulls: f.nulls, cpuErr: f.cpuErr })));
  ok('4 どの画面の局面にも、ほかの人の画面から送った手が入った', fin.every((f, i) => seats.every((st, j) => j === i || f.applied.includes(st))), fin.map((f) => f.applied));
  return { seats, secs, sent: fin.map((f) => f.sent), res: fin[0].res };
}
