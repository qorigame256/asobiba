// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、人が2人の部屋（か CPU との本物の部屋）で見るものを確かめる play-two.mjs 用の台本（2026-12-08 の3回目）。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1208.mjs。壊す確認は tools/break-plans/unverified-1208c.json）。
//   wanage-lobby … node tools/play-two.mjs wanage --script <この台本>（UNV_CHECK=wanage-lobby）
//     輪投げで、ゲストが「🏠 待合室へ」へ行っている間に投げられた輪の一言（「○○: 3点の棒にかかった！」「○○が△△から5点を横取り！」）を、
//     「▶ 対局の画面に戻る」で盤を作り直したときに出し直さない（wanage.js の lastMsgK。2026-12-03 午後の Codex の点検の直し）
//   cloth-two    … node tools/play-two.mjs cloth --script <この台本>（UNV_CHECK=cloth-two）
//     テーブルクロス引きを人が2人の部屋で、引いた人とほかの人の画面で、数え上げの点が同じ順に同じ数で札に着く（cloth.js の refreshChips の got。UI・UX の22回目）
//   ousama-sticks … node tools/play-two.mjs ousama --guests 0 --cpus 2 --script <この台本>（UNV_CHECK=ousama-sticks）
//     王様ゲームで、自分が王様の回と自分が指名された回に、自分の画面にも割り箸が立つ（自分の箸は王様なら「王」・指名なら番号で光り、暗くならない。ousama.js の faces。UI・UX の22回目）
//   tb-team      … node tools/play-two.mjs tamebeam --guests 0 --cpus 1 --rule team=true --script <この台本>（UNV_CHECK=tb-team。チーム戦の「＋」は CPU を2人ずつ足すので4人）
//     ためてビームのチーム戦を本物の部屋で決着まで打ち、勝ったチームの札が光る（.tbm-won.live）のを待ってから判子が出る（tamebeam.js の data-end-hold。UI・UX の22回目）
//   old-client   … node tools/play-two.mjs tictactoe --no-start --app <net.js に __out を足した写し> --script <この台本>（UNV_CHECK=old-client）
//     古い版の端末（「このゲームがはじめて」の nw を送らない）が混ざった部屋で、その人の札にだけ「🌱 はじめて」が付かず、ほかは今までどおりで、対局も始まる（main.js の isNewTo。UI・UX の21回目）
//     写しは unverified-1208.mjs が作る（net.js の send の頭に `if (globalThis.__out) msg = globalThis.__out(msg);` を足す。__out を置かなければ何もしない）
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。ページの例外も数え、あれば NG にする。
import { driver as ousamaDriver } from './ousama-play.mjs';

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
  for (const [who, p] of [['ホスト', host], ...guests.map((g, i) => [`ゲスト${i + 1}`, g])]) p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  const T = { 'wanage-lobby': wanageLobby, 'cloth-two': clothTwo, 'ousama-sticks': ousamaSticks, 'tb-team': tbTeam, 'old-client': oldClient }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
// 自分の番は、点数の札の「自分（.me）」に番の印（.turn）が付いているかで見る（状態の欄の「あなたのターン」は、輪が飛んでいる間も残る。unverified-1203.steps.mjs と同じ）
const mine = (p) => q(p, () => !!document.querySelector('#board .cc-opp.me.turn'));
// canvas を上へ（dy が負）・下へ（正）なでて離す。x・y0・dy は canvas の幅に対する割合（unverified-1203.steps.mjs の wanageThrowOnce・ffTurn と同じ動き）
const swipe = (p, a) => q(p, async (a) => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const c = document.querySelector('#board canvas');
  const r = c.getBoundingClientRect();
  const w = r.width;
  let x = r.left + a.x * w, y = r.top + a.y0 * w;
  const ev = (t) => c.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, pointerId: 1, bubbles: true, isPrimary: true }));
  ev('pointerdown');
  for (let i = 0; i < 6; i++) { await sleep(16); y += a.dy * w; ev('pointermove'); }
  await sleep(16); y += a.dy * w; ev('pointerup');
  return true;
}, a);

/* ---------- 輪投げ: 待合室から戻ったときに前の一言を出し直さない ---------- */
async function wanageLobby({ host, guests, menu, shot, sleep, ok }) {
  const [g] = guests;
  await sleep(2500);
  // ゲストの画面で canvas に描いた一言（最大の幅つきの fillText）を覚える（unverified-1203.steps.mjs の msgWatch と同じ）
  await q(g, () => {
    window.__msgs = [];
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (t, x, y, mw) {
      if (mw !== undefined && typeof t === 'string' && t.length > 2) window.__msgs.push([Math.round(performance.now()), t]);
      return orig.call(this, t, x, y, mw);
    };
  });
  const TOSS = /: |横取り/; // 投げた結果の一言（wanage.js の tossMsg）
  const tossMsgs = () => q(g, (re) => [...new Set(window.__msgs.map(([, t]) => t).filter((t) => new RegExp(re).test(t)))], TOSS.source);
  const THROW = { x: 0.5, y0: 1.42, dy: -0.04 };
  // 1. ホストの番になるまで、番の人が投げる（ゲストの画面に一言が描かれることを先に見る）
  let hostTurn = false;
  for (let i = 0; i < 60 && !hostTurn; i++) {
    const gm = await mine(g);
    hostTurn = await mine(host);
    if (hostTurn && (await tossMsgs()).length) break;
    hostTurn = false;
    if (gm) { await sleep(1200); await swipe(g, THROW); await sleep(3000); continue; }
    if (await mine(host)) { await sleep(1200); await swipe(host, THROW); await sleep(3000); continue; }
    await sleep(500);
  }
  const seen0 = await tossMsgs();
  ok('前提: ゲストの画面に、投げた結果の一言が canvas に描かれる', seen0.length > 0, seen0);
  ok('前提: ホストの番になった', hostTurn);
  // 2. ゲストが待合室へ
  await menu(g, '待合室へ');
  await g.click('[role=alertdialog] button:has-text("待合室へ")');
  const inLobby = await waitFor(g, () => (document.querySelector('#status')?.textContent ?? '').includes('待合室'), null, 5000);
  ok('前提: ゲストが対局の途中で待合室へ行った', inLobby);
  await sleep(1500);
  // 3. ホストが投げる（引く順は1周ごとにずれるので、次がゲストの席なら CPU が代わりに投げる）→ またホストの番（ホストは投げずに待つので、そこで止まる）。
  //    投げた結果の行（.wn-info。最後の投げの一言）が変わるのを待ってから、ホストの番を待つ
  const infoOf = () => q(host, () => document.querySelector('#board .wn-info')?.textContent ?? '');
  const info0 = await infoOf();
  await swipe(host, THROW);
  const moved = await waitFor(host, (s0) => (document.querySelector('#board .wn-info')?.textContent ?? '') !== s0, info0, 8000);
  await sleep(1500);
  const back = await waitFor(host, () => !!document.querySelector('#board .cc-opp.me.turn'), null, 25000);
  ok('前提: ゲストが待合室にいる間にホストが投げ（ゲストの席の番が来れば CPU が代わりに投げ）、またホストの番になった', moved && back, { info0 });
  await sleep(1500);
  const lastHost = await infoOf();
  // 4. ゲストが対局の画面に戻る。戻ってから 3秒の間に、待合室にいる間の一言が描かれないこと
  await q(g, () => { window.__msgs = []; });
  await g.click('button:has-text("対局の画面に戻る")');
  await waitFor(g, () => !!document.querySelector('#board canvas'), null, 5000);
  await sleep(500);
  await shot(g, 'wanage-lobby-back');
  await sleep(2500);
  const drawn = await tossMsgs();
  const all = await q(g, () => [...new Set(window.__msgs.map(([, t]) => t))]);
  ok('前提: 戻ったあとも、だれも投げていない（ホストの番のまま）', await mine(host), { lastHost });
  ok('1 待合室から戻ったとき、待合室にいる間に投げた輪の一言（横取り！など）を canvas に出し直さない', drawn.length === 0, { drawn, all, lastHost });
  return { seen0, lastHost, drawnAfterBack: all };
}

/* ---------- テーブルクロス引き: 引いた人とほかの人の画面で、数え上げの点が同じに着く ---------- */
async function clothTwo({ host, guests, shot, sleep, ok }) {
  const [g] = guests;
  await sleep(2500);
  const PULL = { x: 0.5, y0: 0.95, dy: 0.05 };
  // 札の字は数字が回る（party.js の showGain）ので、字だけを並べると一度に合計へ飛んでも 0,1,2,… と1ずつに見える。
  // そこで、札が作り直されたときに、増え始めたばかりの札（animation-delay がほぼ 0）に付いた「+点」（.pt-plus）を、着いた1回として覚える
  const sampler = (seat) => {
    window.__cs = [];
    window.__land = [];
    clearInterval(window.__ci);
    const t0 = performance.now();
    let lastEl = null;
    window.__ci = setInterval(() => {
      const chips = [...document.querySelectorAll('#board .cc-opps .cc-opp')];
      window.__cs.push([Math.round(performance.now() - t0), chips.map((c) => Number.parseInt(c.querySelector('.pt-score')?.textContent ?? '', 10))]);
      const chip = chips[seat];
      if (!chip || chip === lastEl) return;
      lastEl = chip;
      const plus = chip.querySelector('.pt-plus')?.textContent;
      const d = -Number.parseFloat(chip.style.animationDelay || 'NaN');
      if (plus && d < 80) window.__land.push([Math.round(performance.now() - t0), plus]);
    }, 10);
  };
  const stop = (p) => q(p, () => { clearInterval(window.__ci); return { cs: window.__cs, land: window.__land }; });
  // 札の点の移り変わり（同じ数が続く所はまとめる）
  const seq = (samples, seat) => samples.map(([, v]) => v[seat]).filter((v, i, a) => i === 0 || v !== a[i - 1]);
  const tries = [];
  for (let n = 0; n < 4; n++) {
    let puller = null;
    for (let i = 0; i < 80 && !puller; i++) {
      if (await mine(host)) puller = host;
      else if (await mine(g)) puller = g;
      else await sleep(250);
    }
    if (!puller) break;
    const watcher = puller === host ? g : host;
    const seat = await q(puller, () => { const c = document.querySelector('#board .cc-opp.me'); return [...c.parentElement.children].indexOf(c); });
    await q(host, sampler, seat);
    await q(g, sampler, seat);
    await sleep(800);
    await swipe(puller, PULL);
    await sleep(9000); // スローの引き・数え上げ・札に飛ぶまで
    const a = await stop(puller);
    const b = await stop(watcher);
    const sa = seq(a.cs, seat), sb = seq(b.cs, seat);
    const fa = a.cs.at(-1)?.[1], fb = b.cs.at(-1)?.[1];
    const t = { who: puller === host ? 'ホスト' : 'ゲスト', seat, landPuller: a.land.map(([, x]) => x), landWatcher: b.land.map(([, x]) => x), landAt: [a.land.map(([ms]) => ms), b.land.map(([ms]) => ms)],
      puller: sa, watcher: sb, finalPuller: fa, finalWatcher: fb, before: a.cs[0]?.[1]?.[seat] };
    tries.push(t);
    if (t.landPuller.length >= 2) { await shot(watcher, 'cloth-two-watcher'); break; } // 2つ以上の物の点が着いた回で見る（全部落ちた・1つだけの回は次の引きへ）
  }
  const t = tries.at(-1);
  ok('前提: 2つ以上の物の点が1つずつ札に着いた引きがあった', !!t && t.landPuller.length >= 2, tries);
  if (!t || t.landPuller.length < 2) return tries;
  ok('2 引いた人とほかの人の画面で、引いた人の札に着く「+点」が同じ順に同じ数（物ごとに分かれて着く）', JSON.stringify(t.landPuller) === JSON.stringify(t.landWatcher), t);
  ok('2 数え終えたあとの札の点が、両方の画面で同じ', JSON.stringify(t.finalPuller) === JSON.stringify(t.finalWatcher), t);
  const sum = t.landPuller.reduce((x, s) => x + Number(s.replace('+', '')), 0);
  ok('2 着いた「+点」を足すと、数え終えたあとの点の増えた分と同じ（一度に合計へ飛んでから足されることがない）', t.before + sum === t.finalPuller?.[t.seat], { sum, ...t });
  ok('2 札の字は減らない（両方の画面）', [t.puller, t.watcher].every((s) => s.every((v, i) => i === 0 || v > s[i - 1])), t);
  return tries;
}

/* ---------- 王様ゲーム: 自分が王様の回・指名された回の割り箸 ---------- */
async function ousamaSticks({ host, shot, sleep, ok }) {
  await sleep(2500);
  await q(host, ousamaDriver);
  // 割り箸が立ったら 1.6秒後（番号が見え、指名の箸が持ち上がったあと）の形を覚える
  await q(host, () => {
    window.__stk = [];
    let on = false;
    setInterval(() => {
      const any = !!document.querySelector('#board .ou-who.stk');
      if (any && !on) {
        const head = document.querySelector('#board .ou-stage .ou-head')?.textContent ?? '';
        const order = document.querySelector('#board .ou-stage')?.textContent ?? '';
        setTimeout(() => {
          const faces = [...document.querySelectorAll('#board .ou-who')].map((f) => ({
            me: f.classList.contains('me'), stk: f.classList.contains('stk'), dim: f.classList.contains('dim'),
            st: f.querySelector('.ou-st')?.className ?? '', label: f.querySelector('.ou-stf')?.textContent ?? '', name: f.querySelector('.ou-name')?.textContent ?? '',
          }));
          const num = (document.querySelector('#board')?.textContent.match(/「(\d+)番が/) ?? order.match(/(\d+)番/))?.[1] ?? null;
          window.__stk.push({ head: head.slice(0, 40), num, faces });
        }, 1600);
      }
      on = any;
    }, 50);
  });
  const until = Date.now() + 200000;
  let king = null, target = null;
  while (Date.now() < until && !(king && target)) {
    await sleep(1500);
    const list = await q(host, () => window.__stk);
    for (const r of list) {
      const me = r.faces.find((f) => f.me);
      if (!me) continue;
      if (!king && /king/.test(me.st)) { king = r; await shot(host, 'ousama-king', { full: false }); }
      if (!target && /hit/.test(me.st)) { target = r; await shot(host, 'ousama-target', { full: false }); }
    }
  }
  const all = await q(host, () => window.__stk);
  ok('前提: 自分が王様の回が来た', !!king, all.length);
  ok('前提: 自分が指名された回が来た', !!target, all.length);
  if (king) {
    const me = king.faces.find((f) => f.me);
    const others = king.faces.filter((f) => !f.me);
    ok('3 自分が王様の回: 自分の画面にも全員の割り箸が立つ', king.faces.every((f) => f.stk), king);
    ok('3 自分が王様の回: 自分の箸は先が赤い「王」で、暗くならない', /king/.test(me.st) && me.label === '王' && !me.dim, king);
    ok('3 自分が王様の回: 指名した番号の箸が1本だけ光り、ほかは暗くなる', others.filter((f) => /hit/.test(f.st)).length === 1 && others.every((f) => (/hit/.test(f.st) ? !f.dim : f.dim)), king);
  }
  if (target) {
    const me = target.faces.find((f) => f.me);
    ok('3 自分が指名された回: 自分の画面にも全員の割り箸が立つ', target.faces.every((f) => f.stk), target);
    ok('3 自分が指名された回: 自分の箸が光り（暗くならず）、番号が命令の番号と同じ', /hit/.test(me.st) && !me.dim && me.label === target.num, target);
    ok('3 自分が指名された回: 王様の箸は「王」', target.faces.some((f) => !f.me && /king/.test(f.st) && f.label === '王'), target);
  }
  return { king, target, rounds: all.length };
}

/* ---------- ためてビームのチーム戦: 光ってから判子 ---------- */
async function tbTeam({ host, shot, sleep, ok }) {
  await sleep(2500);
  await q(host, () => {
    window.__tb = { stamps: [], hold: null, won: null };
    const T = window.__tb;
    const t0 = performance.now();
    // 判子（.end-stamp）は包み（.fx-clip）ごと body に足される（unverified-1208.steps.mjs の beamStep と同じ見方）
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const e = n.nodeType === 1 && (n.matches('.end-stamp') ? n : n.querySelector('.end-stamp')); if (e) T.stamps.push({ t: Math.round(performance.now() - t0), text: e.textContent.trim() }); } })
      .observe(document.body, { subtree: true, childList: true });
    setInterval(() => {
      const h = document.querySelector('#board [data-end-hold]');
      if (h && !T.hold) T.hold = { t: Math.round(performance.now() - t0), v: Number(h.dataset.endHold) };
      const w = document.querySelectorAll('#board .tbm-won.live').length;
      if (w && !T.won) T.won = { t: Math.round(performance.now() - t0), n: w, gd: [...document.querySelectorAll('#board .tbm-won.live')].map((b) => b.style.getPropertyValue('--gd')) };
    }, 20);
  });
  const games = [];
  for (let gi = 0; gi < 3; gi++) {
    await q(host, () => { window.__tb.stamps = []; window.__tb.hold = null; window.__tb.won = null; });
    const until = Date.now() + 150000;
    while (Date.now() < until) {
      const st = await q(host, async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        if (document.querySelector('.again-box')) return 'end';
        const choices = [...document.querySelectorAll('#board .tb-choice:not(:disabled)')];
        if (!choices.length) return 'wait';
        await sleep(200);
        const beam = choices.find((b) => /ビーム/.test(b.textContent) && !/大ビーム/.test(b.textContent));
        if (beam) {
          beam.click();
          await sleep(120);
          const foes = [...document.querySelectorAll('#board .tb-choice:not(:disabled)')].filter((b) => !/やめる/.test(b.textContent));
          foes[Math.floor(Math.random() * foes.length)]?.click();
        } else choices.find((b) => /ため/.test(b.textContent))?.click();
        return 'acted';
      });
      if (st === 'end') break;
      await sleep(st === 'wait' ? 300 : 500);
    }
    await sleep(3500); // 判子が出るまで
    const r = await q(host, () => ({ ...window.__tb, status: document.querySelector('#status')?.textContent.slice(0, 60) ?? '' }));
    games.push(r);
    if (r.won) { await shot(host, 'tb-team-end'); break; }
    await host.click('.again-ok', { timeout: 8000 }).catch(() => {}); // 相打ちの引き分けなど、チームの勝ちでない局は次の局へ（段が見えるまで待って押す）
    await sleep(4000);
  }
  const r = games.at(-1);
  ok('前提: チームの勝ちで決着した局があった（勝ったチームの札が光る .tbm-won.live）', !!r?.won, games);
  if (!r?.won) return games;
  const stamp = r.stamps[0];
  ok('前提: 判子が出た', !!stamp, r);
  ok('前提: 決着の盤に判子を待たせる長さ（data-end-hold）が付いた', !!r.hold && r.hold.v >= 1500, r);
  // 光る（GLOW_AT＝1.12秒）の 0.6秒あとまで待つ作り。描き直しの時刻のずれを見込んで 1.6秒
  const lag = stamp ? stamp.t - r.won.t : null;
  ok('4 勝ったチームの札が光り終わるのを待ってから判子が出る（決着の盤が出てから 1.6秒より後）', lag !== null && lag >= 1600 && lag < 4000, { lag, ...r });
  return games;
}

/* ---------- 古い版の端末（nw を送らない）が混ざった部屋 ---------- */
async function oldClient({ host, guests, readyAll, shot, sleep, ok }) {
  const [g] = guests;
  await sleep(3000);
  const hooked = await q(g, () => fetch('js/net.js').then((r) => r.text()).then((t) => t.includes('globalThis.__out')));
  ok('前提: 送る知らせを書き換えられる写しで動いている', hooked);
  const faces = (p) => q(p, () => [...document.querySelectorAll('.lobby-list li, .lobby-faces li')].map((li) => li.textContent.trim().replace(/\s+/g, ' ').slice(0, 50)));
  const mark = (list, name) => list.find((t) => t.includes(name))?.includes('はじめて') ?? null;
  const f0 = await faces(host);
  ok('前提: 新しい版どうしでは、ホストの画面でゲストの札に「🌱 はじめて」が付く', mark(f0, 'ゲスト1') === true, f0);
  // ゲストを古い版にする: 開いた時から、送る知らせの nw を抜く（古い版は nw を知らない）
  await g.addInitScript(() => {
    window.__stripped = 0;
    window.__out = (m) => { if (m && 'nw' in m) { window.__stripped++; const { nw, ...r } = m; return r; } return m; };
  });
  await g.reload();
  await waitFor(g, () => !!document.querySelector('.lobby-list li, .lobby-faces li'), null, 15000);
  await sleep(6000); // つながり直して hello・look・ping が届くまで
  const f1 = await faces(host);
  const stripped = await q(g, () => window.__stripped);
  await shot(host, 'old-client-lobby', { full: true });
  ok('前提: ゲストの送る知らせから nw を抜いた（古い版の端末のまね）', stripped > 0, stripped);
  ok('5 古い版の端末の人の札には、ホストの画面で「🌱 はじめて」が付かない', mark(f1, 'ゲスト1') === false, f1);
  ok('5 新しい版の自分の札には、今までどおり「🌱 はじめて」が付く', f1.some((t) => !t.includes('ゲスト1') && t.includes('はじめて')), f1);
  // 対局も今までどおり始まる
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(3500);
  const boards = await Promise.all([host, g].map((p) => q(p, () => document.querySelectorAll('#board .ttt-cell').length)));
  ok('5 古い版の端末が混ざっても対局が始まり、両方の画面に盤が出る', boards.every((n) => n >= 9), boards);
  return { f0, f1, stripped, boards };
}
