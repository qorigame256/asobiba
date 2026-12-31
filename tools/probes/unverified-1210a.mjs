// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-10 に確かめるもの（11-12〜11-14 の Codex の点検の直し）の play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1210.mjs。名前は下の見出し）。
//   cup-late … node tools/play-two.mjs cup --script <この台本>（hook の写しで。UNV_CHECK=cup-late）
//     コップのどれ？の締め切りの余裕（11-12 の直し。LATE_MS 0.8秒→1.5秒）: ゲストは自分の画面で選べる6秒の終わりの 0.3秒前に選ぶ。部屋を作った人の画面では、
//     その答えの手の知らせを止め、その画面の6秒の終わりから 1.15秒の時刻に渡す（通信の遅い2台目。はじめは一律1秒遅らせたが、本物の通信の遅れが乗って運で落ちたので、
//     渡す時刻を部屋を作った人の画面の時計で決める形にした）。部屋を作った人の画面の結果に、ゲストの選んだコップが出る（時間切れにならない）。
//   katachi-hold … node tools/play-two.mjs katachi --rule time=5 --script <この台本>（UNV_CHECK=katachi-hold）
//     かたち描きの指を置いたままの時間切れ（11-13 の直し）: ゲストがマウスで丸を描き、押したまま時間切れまで離さない。描きかけの線が送られ、
//     部屋を作った人の画面でゲストに点が付く（描いたのはゲストだけなので 3点）。
//   again-ver … node tools/play-two.mjs tictactoe --script <この台本>（hook の写しで。UNV_CHECK=again-ver）
//     結果の画面でルールを変える直前の OK（11-13 の直し）: 部屋を作った人とゲストでマルバツを決着まで打つ。ゲストの画面に部屋を作った人の知らせが届かないようにしてから、
//     部屋を作った人が結果の画面で「盤」を変える。ゲストは変わる前の画面で「✅ もう一回」を押す。部屋を作った人の画面でゲストの OK が数えられない（札が緑にならない）。
//     止めていた知らせを渡したあと、ゲストの画面でも OK が外れ、押し直すと数えられる。
//   lock-full … node tools/play-two.mjs tictactoe --no-start --script <この台本>（部屋の上限を2人に下げた写しで。UNV_CHECK=lock-full）
//     鍵と満員（11-13 の直し）: 部屋を作った人が鍵をかける。上限（写しでは2人。本物は10人）までゲストが入ったあと、3人目の端末が正しいパスワードで入ろうとして「満員」で断られる。
//     ゲストが部屋を出て空いたあと、3人目の端末が同じ端末のまま、パスワードを入れずに入ろうとすると、パスワードを聞かれる（満員で断ったときに端末の印を覚えていない）。
//   rejoin-drop … node tools/play-two.mjs tictactoe --script <この台本>（hook の写しで。UNV_CHECK=rejoin-drop）
//     さっきの部屋へ戻るの問い合わせ（11-14 の直し）: ゲストの画面が部屋を譲ってホームへ戻る（tools/sweep-rejoin.mjs と同じ形）。ホームが部屋へ送った問い合わせの返事を
//     捨て、同時にその問い合わせのつなぎ方を切る（WebSocket を閉じる。2秒でつなぎ直す）。それでも「↩ さっきの部屋へ」が出る（前は返事が無いと見て覚えを消した）。
//   gain-reset … node tools/play-two.mjs bowling --rule frames=5 --no-start --script <この台本>（UNV_CHECK=gain-reset）
//     点数の札の「+-5」（11-11 の直し。party.js の noteGains）: 人2人のボウリングで、1投1本ずつ投げ、部屋を作った人の最後の1投で決着させ、両方の画面で「もう一回」をすぐ押す。
//     最後の1点の「+1」から 0.9秒以内に同じ顔ぶれの次の対局を描いても、「+-」の字が出ない。もう一回のたびに席順をまぜるので、名前の並びが前と同じになった回で見る（6回までくり返す）。
// hook の写しは unverified-1210.mjs が作る（net.js の __drop(msg, 渡す関数) と、つないだ MQTT の client を globalThis.__clients に足す1行。lock-full は main.js の MAX_MEMBERS を 2 に）。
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
  const T = { 'cup-late': cupLate, 'katachi-hold': katachiHold, 'again-ver': againVer, 'lock-full': lockFull, 'rejoin-drop': rejoinDrop, 'gain-reset': gainReset }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs, watchErr });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);

/* ---------- コップのどれ？の締め切りの余裕 ---------- */
// 1回目（q = 0）が始まった時刻（その画面で初めて phase = 'open' を描いた時刻）を書き留め、まざり終わる長さ（cup.js の animMs）と合わせて window.__cup に置く
const cupClock = (p) => q(p, async () => {
  const { GAMES } = await import('./js/games/index.js');
  const { animMs } = await import('./js/games/cup.js');
  const g = GAMES.cup;
  const orig = g.render;
  window.__cup = null;
  g.render = function (root, s) {
    if (!window.__cup && s.phase === 'open' && s.q === 0) window.__cup = { openAt: performance.now(), anim: animMs(s.rs[0]) };
    return orig.apply(this, arguments);
  };
});
async function cupLate({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  const LIMIT = 6000; // cup.js の LIMIT（まざり終わってから選べる時間）
  const LATE = 1150; // 部屋を作った人の画面で、ゲストの答えを渡す時刻（その画面の 6秒の終わりからの遅れ）。直したあとの余裕 1.5秒より短く、前の 0.8秒より長い
  await cupClock(host);
  await cupClock(g);
  // 部屋を作った人の画面: ゲストの答えの入った手の知らせを止め、その画面の 6秒の終わりから LATE ミリ秒の時刻に渡す（通信の遅い2台目。通信の速さに左右されない）
  await q(host, ({ LIMIT, LATE }) => {
    window.__late = [];
    globalThis.__drop = (msg, pass) => {
      if (msg.type !== 'move' || !msg.moves?.some((m) => m?.t === 'ans') || !window.__cup) return false;
      const at = window.__cup.openAt + window.__cup.anim + LIMIT + LATE;
      window.__late.push(Math.round(at - performance.now()));
      setTimeout(() => pass(msg), Math.max(0, at - performance.now()));
      return true;
    };
  }, { LIMIT, LATE });
  // ゲストの画面: 自分の画面の 6秒の終わりの 0.3秒前に選ぶ（ページの中の時計で）
  ok('前提: ゲストの画面で1回目が始まった', await waitFor(g, () => !!window.__cup, null, 25000));
  const picked = await q(g, (LIMIT) => new Promise((done) => {
    const at = window.__cup.openAt + window.__cup.anim + LIMIT - 300;
    setTimeout(() => {
      const b = [...document.querySelectorAll('#board button')].find((x) => x.getAttribute('aria-label')?.includes('番目のコップ') && !x.disabled);
      if (!b) { done(null); return; }
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      done(b.getAttribute('aria-label'));
    }, Math.max(0, at - performance.now()));
  }), LIMIT);
  ok('前提: ゲストが終わりの 0.3秒前に選べた（コップがまだ押せた）', !!picked, picked);
  // 部屋を作った人の画面: 結果（だれがどれを選んだか）にゲストが出る
  const shown = await waitFor(host, () => document.querySelector('.cp-picks') !== null, null, 8000);
  ok('前提: 部屋を作った人の画面に結果が出た', shown);
  const who = await q(host, () => [...document.querySelectorAll('.cp-picks .cp-who')].map((x) => x.textContent));
  await shot(host, 'cup-late-host');
  const late = await q(host, () => window.__late);
  ok('前提: ゲストの答えを止めて、締め切りの前に遅らせて渡した', late.length > 0 && late[0] > 0, late);
  ok('1 部屋を作った人の画面の 6秒の終わりから 1.15秒遅れて届いた、ゲストの答えが結果に入る', who.some((t) => t.includes('ゲスト1')), who);
  return { picked, who, late };
}

/* ---------- かたち描きの指を置いたままの時間切れ ---------- */
async function katachiHold({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  const padSel = '#board svg.live';
  ok('前提: ゲストの画面で描けるようになった', await waitFor(g, (sel) => !!document.querySelector(sel), padSel, 25000));
  const box = await q(g, (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, padSel);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const R = Math.min(box.w, box.h) * 0.35;
  await g.mouse.move(cx + R, cy);
  await g.mouse.down();
  for (let i = 1; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    await g.mouse.move(cx + R * Math.cos(a), cy + R * Math.sin(a));
    await sleep(15);
  }
  // 押したまま時間切れを待つ（5秒の設定。描くのに1秒ほど）
  const timedOut = await waitFor(g, () => /時間切れ/.test(document.querySelector('#board')?.textContent ?? '') || !document.querySelector('#board svg.live'), null, 9000);
  await shot(g, 'katachi-hold-guest');
  await g.mouse.up();
  ok('前提: 押したまま時間切れになった', timedOut);
  // 部屋を作った人の画面: 結果でゲストに点が付く
  const got = await waitFor(host, () => [...document.querySelectorAll('.cc-opp')].some((c) => c.querySelector('.cc-opp-name')?.textContent.includes('ゲスト1') && parseInt(c.querySelector('.pt-score')?.textContent ?? '0', 10) > 0), null, 10000);
  const chips = await q(host, () => [...document.querySelectorAll('.cc-opp')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()));
  await shot(host, 'katachi-hold-host');
  ok('1 押したまま時間切れになったゲストの描きかけの線が送られ、点が付く', got, chips);
  return { chips };
}

/* ---------- 結果の画面でルールを変える直前の OK ---------- */
// マルバツを決着まで打つ（先手が 0・1・2 を、後手が 3・4 を取る）
async function playTtt(pages, sleep) {
  const seq = [0, 3, 1, 4, 2];
  for (const i of seq) {
    let done = false;
    for (let k = 0; k < 60 && !done; k++) {
      for (const p of pages) {
        const hit = await q(p, (i) => {
          const c = document.querySelectorAll('#board .ttt-cell')[i];
          if (!c?.classList.contains('playable')) return false;
          c.click();
          return true;
        }, i);
        if (hit) { done = true; break; }
      }
      if (!done) await sleep(200);
    }
    if (!done) return false;
    await sleep(400);
  }
  return true;
}
const againOk = (p, name) => q(p, (name) => [...document.querySelectorAll('.again-who')].find((x) => x.textContent.includes(name))?.classList.contains('ok') ?? null, name);
async function againVer({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  await sleep(2500); // 席の紹介の演出
  ok('前提: マルバツを決着まで打てた', await playTtt([host, g], sleep));
  ok('前提: 両方の画面に「✅ もう一回」と次のルールが出た', await waitFor(host, () => !!document.querySelector('.again-rules select'), null, 10000) && await waitFor(g, () => !!document.querySelector('.again-box'), null, 10000));
  await sleep(1500);
  // ゲストの画面: 部屋を作った人の知らせを止めておく（あとで渡す）
  await q(g, () => {
    window.__held = [];
    globalThis.__drop = (msg, pass) => { window.__held.push(() => pass(msg)); return true; };
  });
  // 部屋を作った人が「盤」を変える
  await q(host, () => {
    const sel = [...document.querySelectorAll('.again-rules label')].find((l) => l.textContent.includes('盤'))?.querySelector('select');
    sel.value = String((Number(sel.value) + 2) % sel.options.length);
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(500);
  // ゲストは変わる前の画面のまま「✅ もう一回」を押す
  const pressed = await q(g, () => {
    const b = [...document.querySelectorAll('.again-box button, #dock button')].find((x) => x.textContent.includes('もう一回') && !x.disabled && x.checkVisibility({ visibilityProperty: true }));
    if (!b) return false;
    b.click();
    return true;
  });
  ok('前提: ゲストが変わる前の画面で「もう一回」を押せた', pressed);
  await sleep(2500);
  const hostSees = await againOk(host, 'ゲスト1');
  await shot(host, 'again-ver-host');
  ok('1 ルールを変えたあとに届いた、変える前の OK を部屋を作った人が数えない', hostSees === false, hostSees);
  // 止めていた知らせを渡す
  const held = await q(g, () => { globalThis.__drop = null; const n = window.__held.length; window.__held.forEach((f) => f()); return n; });
  ok('前提: ゲストの画面で止めていた知らせがあった', held > 0, held);
  await sleep(1500);
  const guestSelf = await againOk(g, 'あなた');
  await shot(g, 'again-ver-guest');
  ok('2 知らせが届いたあと、ゲストの画面でも OK が外れている', guestSelf === false, guestSelf);
  // 押し直すと数えられる（全員そろうと次の対局が始まるので、部屋を作った人は押さない）
  await q(g, () => [...document.querySelectorAll('.again-box button, #dock button')].find((x) => x.textContent.includes('もう一回') && !x.disabled && x.checkVisibility({ visibilityProperty: true }))?.click());
  ok('3 押し直した OK は数えられる', await waitFor(host, () => [...document.querySelectorAll('.again-who')].find((x) => x.textContent.includes('ゲスト1'))?.classList.contains('ok'), null, 6000));
  return { hostSees, guestSelf, held };
}

/* ---------- 鍵と満員 ---------- */
async function lockFull({ host, guests, join, sleep, shot, ok, base, code, watchErr }) {
  const [g] = guests;
  // 部屋を作った人が鍵をかける
  await host.click('#btn-invite');
  await host.locator('button', { hasText: '鍵をかける' }).first().click();
  await host.fill('#ask-lock', 'abc123');
  await host.press('#ask-lock', 'Enter');
  ok('前提: 鍵をかけた', await waitFor(host, () => [...document.querySelectorAll('button')].some((b) => b.textContent.includes('鍵を外す')), null, 5000));
  await host.keyboard.press('Escape');
  await sleep(500);
  ok('前提: 部屋が上限（写しでは2人）', await waitFor(host, () => document.querySelector('#board')?.textContent.includes('ゲスト1'), null, 5000));
  // 3人目の端末: 部屋コードの URL を開き、名前 → パスワードを聞かれる → 正しいパスワード → 満員
  const browser = host.context().browser();
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP' });
  const p3 = await ctx3.newPage();
  watchErr('3人目', p3);
  await p3.goto(`${base}?room=${code}`);
  await p3.fill('#ask-name', 'サンニンメ');
  await p3.press('#ask-name', 'Enter');
  ok('前提: 3人目はパスワードを聞かれる', await waitFor(p3, () => !!document.querySelector('#ask-pw'), null, 10000));
  await p3.fill('#ask-pw', 'abc123');
  await p3.press('#ask-pw', 'Enter');
  const full = await waitFor(p3, () => /満員/.test(document.body.textContent), null, 10000);
  await shot(p3, 'lock-full-3-full');
  ok('1 正しいパスワードでも、上限なら「満員」で断られる', full);
  const dev = await q(p3, () => Object.entries(localStorage).filter(([k]) => /dev/i.test(k)).map(([k, v]) => `${k}=${v}`));
  // 3人目はそのタブを閉じる（入れたパスワードはタブごとの保存 sessionStorage に残るので、同じタブで入り直すとパスワードを送ってしまう）
  await p3.close();
  // ゲストが部屋を出て空く
  await g.click('#btn-leave');
  await g.click('.leave-pop button:has-text("出る")', { timeout: 5000 });
  ok('前提: ゲストが出て、部屋を作った人の画面から消えた', await waitFor(host, () => !document.querySelector('#board')?.textContent.includes('ゲスト1'), null, 10000));
  // 3人目が同じ端末のまま、パスワードを入れずに入ろうとする → パスワードを聞かれる（部屋に入れない）
  //（同じ入れ物の新しいタブ。端末の保存 localStorage と端末の印は同じ）
  const p4 = await ctx3.newPage();
  watchErr('3人目（新しいタブ）', p4);
  await p4.goto(`${base}?room=${code}`);
  // 2回目は名前を端末が覚えていて、名前の小窓が出ないことがある
  await p4.waitForSelector('#ask-name, #ask-pw', { timeout: 10000 }).catch(() => {});
  if (await p4.$('#ask-name')) { await p4.fill('#ask-name', 'サンニンメ'); await p4.press('#ask-name', 'Enter'); }
  const asked = await waitFor(p4, () => !!document.querySelector('#ask-pw'), null, 10000);
  await sleep(1500);
  const inRoom = await q(host, () => document.querySelector('#board')?.textContent.includes('サンニンメ'));
  const dev2 = await q(p4, () => localStorage.getItem('bg-dev'));
  await shot(p4, 'lock-full-3-again');
  ok('前提: 2回目も同じ端末の印', dev.join().includes(dev2), { dev, dev2 });
  ok('2 満員で断った端末は、空いたあともパスワードなしでは入れない（パスワードを聞かれる）', asked && !inRoom, { asked, inRoom });
  await ctx3.close();
  return { dev };
}

/* ---------- 点が入った直後のもう一回で「+-5」 ---------- */
// ゲームの render を包んで、最後に描いた局面と描き方を window.__s・window.__o に置く（ゲームのファイルは変えない）
const grabState = (p, id) => q(p, async (id) => {
  const { GAMES } = await import('./js/games/index.js');
  const g = GAMES[id];
  if (g.__grab) return;
  const orig = g.render;
  g.render = function (root, s, o) { window.__s = s; window.__o = o; return orig.apply(this, arguments); };
  g.__grab = true;
}, id);
// ボウリングで、自分の今のフレームの1投を、立っているピンのうち一番番号の小さい1本だけ倒して投げる（画面と同じ o.onMove で送る）
const rollOne = (p) => q(p, () => {
  const s = window.__s; const o = window.__o;
  const P = s?.pl?.[o?.me];
  if (!P || P.done) return false;
  const pin = [...Array(10).keys()].find((i) => P.standing & (1 << i));
  o.onMove({ t: 'roll', f: P.f, b: P.frames[P.f]?.length ?? 0, k: [pin] });
  return true;
});
async function gainReset({ host, guests, sleep, shot, ok, readyAll }) {
  const [g] = guests;
  // 始める前に包む（始まったときの描き直しで局面が取れる）
  for (const p of [host, g]) await grabState(p, 'bowling');
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(3000);
  // ゲストは全部投げ切る。部屋を作った人は最後の1投を残す（5フレーム・1本ずつなので 2投×5）
  const throwN = async (p, n) => { for (let i = 0; i < n; i++) { for (let k = 0; k < 30 && !(await q(p, () => !!window.__s)); k++) await sleep(200); if (!(await rollOne(p))) return false; await sleep(250); } return true; };
  // 両方の画面: 出た「+」の字を時刻つきですべて書き留める
  for (const p of [host, g]) {
    await q(p, () => {
      window.__plus = [];
      new MutationObserver(() => {
        for (const e of document.querySelectorAll('.pt-plus')) if (!window.__plus.some((x) => x.el === e)) window.__plus.push({ el: e, t: e.textContent, at: performance.now() });
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
  }
  // 「もう一回」のたびに席順をまぜるので、2人だと半分の回は名前の並びが入れ替わり、点数の札は別の顔ぶれと見て覚えを捨てる（そのときは「+-」の起きる条件にならない）。
  // 並びが前と同じで、最後の1点が入ってから 0.9秒以内に次の対局を描いた画面が出るまで、6回までくり返す
  const fresh = (p) => waitFor(p, () => window.__s && window.__s.pl?.every((P) => P.frames.length === 0 && P.f === 0), null, 8000);
  const tries = [];
  let hit = null;
  for (let n = 0; n < 6 && !hit; n++) {
    await sleep(2500);
    if (!(await throwN(g, 10)) || !(await throwN(host, 9))) { tries.push({ n, err: '投げられない' }); break; }
    await sleep(1500);
    // 両方の画面: 「もう一回」が出たらすぐ押し、次の対局を描いた時刻を書き留める
    for (const p of [host, g]) {
      await q(p, () => {
        window.__plus.length = 0;
        window.__freshAt = null;
        const t = setInterval(() => {
          const b = [...document.querySelectorAll('.again-box button, #dock button')].find((x) => x.textContent.includes('もう一回') && !x.disabled && x.checkVisibility({ visibilityProperty: true }));
          if (b) b.click();
          const s = window.__s;
          if (s && s.pl?.every((P) => P.frames.length === 0 && P.f === 0)) { window.__freshAt = performance.now(); clearInterval(t); }
        }, 20);
      });
    }
    const before = await q(host, () => window.__o.names.join('|'));
    if (!(await rollOne(host))) { tries.push({ n, err: '最後の1投が投げられない' }); break; }
    if (!(await fresh(host)) || !(await fresh(g))) { tries.push({ n, err: '次の対局が始まらない' }); break; }
    await sleep(1200);
    const after = await q(host, () => window.__o.names.join('|'));
    const look = (p) => q(p, () => {
      const up = window.__plus.find((x) => x.t === '+1');
      return { plus: window.__plus.map((x) => x.t), gap: up && window.__freshAt ? Math.round(window.__freshAt - up.at) : null };
    });
    const t = { n, same: before === after, host: await look(host), guest: await look(g) };
    tries.push(t);
    if (t.same && [t.host, t.guest].some((x) => x.gap !== null && x.gap < 900)) hit = t;
  }
  await shot(g, 'gain-reset-guest');
  ok('前提: 名前の並びが同じまま、最後の1点から 0.9秒以内に次の対局になった回がある', !!hit, tries);
  if (hit) ok('1 点が入って 0.9秒以内に同じ顔ぶれでもう一回になっても「+-」が出ない', ![...hit.host.plus, ...hit.guest.plus].some((x) => x.includes('-')), hit);
  return { tries };
}

/* ---------- さっきの部屋へ戻るの問い合わせ中に切れる ---------- */
const LAST_AT_KEY = 'bg-last-room-at'; // app/js/main.js の LAST_AT_KEY と同じ
async function rejoinDrop({ guests, sleep, shot, ok }) {
  const [a] = guests;
  await sleep(3500); // 席の紹介の演出
  // 「別のタブがこの部屋を持っていった」印を書いて、ホームへ譲らせる。ホームの確かめ直しの待ち（最初の1回だけ）を 0.8秒に縮める（sweep-rejoin.mjs と同じ）
  await a.evaluate((key) => {
    const st = window.setTimeout.bind(window);
    let used = false;
    window.setTimeout = (cb, ms, ...rest) => {
      const hit = !used && ms > 10100 && ms <= 15600 && !document.querySelector('#screen-home')?.hidden;
      if (hit) used = true;
      return st(cb, hit ? 800 : ms, ...rest);
    };
    const cur = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...cur, at: Date.now(), tab: 'unverified-1210' }));
  }, LAST_AT_KEY);
  await a.waitForSelector('#screen-home:not([hidden])', { timeout: 9000 });
  // 問い合わせの返事（here）を1回捨て、同時に問い合わせのつなぎ方を切る
  await a.evaluate(() => {
    window.__dropped = 0;
    window.__cut = 0;
    const n0 = (globalThis.__clients ?? []).length;
    globalThis.__drop = (msg) => {
      if (msg.type !== 'here' || window.__dropped) return false;
      window.__dropped++;
      const c = globalThis.__clients[globalThis.__clients.length - 1];
      if (globalThis.__clients.length > n0) {
        c.once('close', () => { window.__cut++; });
        setTimeout(() => globalThis.__clients.slice(n0).forEach((x) => x.stream.destroy()), 20);
      }
      return true;
    };
  });
  await a.evaluate((key) => {
    const cur = JSON.parse(localStorage.getItem(key));
    localStorage.setItem(key, JSON.stringify({ ...cur, at: Date.now() - 60000 }));
  }, LAST_AT_KEY);
  // 返事が1回捨てられ、つなぎ方が切れたのを見てから、ボタンが出るのを待つ（問い合わせ直しは6秒の待ちのあと）
  ok('前提: 問い合わせの返事を1回捨てた', await waitFor(a, () => window.__dropped === 1, null, 15000));
  ok('前提: 問い合わせのつなぎ方が切れた', await waitFor(a, () => window.__cut >= 1, null, 5000));
  const shown = await waitFor(a, () => !!document.querySelector('#last-room button') && !document.querySelector('#last-room').hidden, null, 16000);
  const kept = await a.evaluate(() => !!localStorage.getItem('bg-last-room'));
  await shot(a, 'rejoin-drop-home');
  ok('1 返事を待つ間に切れても、問い合わせ直して「↩ さっきの部屋へ」が出る（部屋の覚えも残る）', shown && kept, { shown, kept });
  if (shown) {
    await a.click('#last-room button');
    ok('2 押すと部屋に戻れる', await waitFor(a, () => !document.querySelector('#screen-play')?.hidden && document.querySelectorAll('#board .ttt-cell').length === 9, null, 10000));
  }
  return { shown, kept };
}
