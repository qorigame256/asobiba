// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-09 の5回目に確かめるもの（11-16・11-17 の Codex の点検の直しと、11-16 の42回目の案）の play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1209.mjs。名前は下の見出し）。
//   look-left … node tools/play-two.mjs reversi --no-start --script <この台本>（UNV_CHECK=look-left）
//     よそ見中の印（11-17 の Codex の点検の直し）: 部屋を作った人は「👀 次は見るだけ」、ゲストと CPU の対局。ゲストが部屋を出ると、その席は CPU が代わりに打つ。
//     出てから24秒（合図の途切れで 💤 を付ける12秒を越え、抜けたと見る40秒の前）のあいだ、部屋を作った人の画面の順番の帯に 💤 が付かない（main.js の offscreen の members）。
//   look-hid … node tools/play-two.mjs tictactoe --script <この台本>（hook の写しで。UNV_CHECK=look-hid）
//     よそ見中の印（同じ点検の直し）: ゲストの画面を裏に回したことにして（visibilityState を書き換える）、部屋を作った人の画面に 💤 が付いたあと、
//     A ゲストの通信を切って（WebSocket を閉じる）つなぎ直させる → つながったときのあいさつ（hello）が届いたあと4秒のあいだ 💤 が付いたまま。
//     B 裏にいるまま 🔰 を押す（初心者マークの切り替えもあいさつを送る）→ 届いたあと3秒のあいだ 💤 が付いたまま。
//     （どちらも、そのあいだに届くゲストの生存確認の ping は部屋を作った人の画面で捨てる。ping も「裏にいるか」を載せるので、ping で直る前の間を見るため）
//   ffw-leave・ffw-kick … node tools/play-two.mjs reversi --guests 0 --no-start --script <この台本>（UNV_CHECK=ffw-leave|ffw-kick）
//     観戦の早送り（11-16 の Codex の点検の直し）: 部屋を作った人は「👀 次は見るだけ」で CPU どうしに打たせ、十数手進んでから観戦の人が入る（ここまでを早送りで見せる）。
//     早送りの途中で、leave は観戦の人が自分で部屋を出る（main.js の leave の ffwStop）、kick は部屋を作った人が「退出させる（また入れる）」（onKicked は早送りを止めないので、
//     早送りの時計が部屋の無いことに気づいて捨てる）。そのあと同じ画面で部屋コードを打って入り直し、「ここまでの流れ」のまま止まらず、今の盤が出ることを見る。
//   baba-clash … node tools/play-two.mjs babanuki --cpus 1 --no-start --script <この台本>（hook の写しで。UNV_CHECK=baba-clash）
//     ババ抜き（11-16 の Codex の点検の直し）: ゲストの番に、ゲストが CPU の札を引く手と、部屋を作った人の手札の並べ替えをぶつける（部屋を作った人の画面で、ゲストの手を
//     並べ替えを送ったあとまで止めてから渡す）。部屋を作った人が引く手を後ろへ足し直し、両方の画面で引く手も並べ替えも残る（main.js の onMoves の anytime）。
//     席順は始めるときに部屋を作った人の端末でまぜるので、まぜる乱数を始める間だけ決めて「部屋を作った人・ゲスト・CPU」の順にする（ゲストが引く相手を CPU にするため）。
//   sugo-calm … node tools/play-two.mjs sugoroku --cpus 2 --no-start --script <この台本>（UNV_CHECK=sugo-calm）
//     すごろく（11-16 の Codex の点検の直し）: 部屋を作った人の画面だけ「動きを減らす」にする（emulateMedia）。ゲストの画面で、CPU の振った手が届いたのが、
//     その前の手の演出（sugoroku.js の planOf の total）が終わるより後であること（前はホストの設定で演出のぶんを待たず、ゲストの演出の途中で次を振っていた）。
//   tenbin-retry … node tools/play-two.mjs tenbin --rule retry=true --cpus 1 --script <この台本>（UNV_CHECK=tenbin-retry）
//     てんびん当ての答え直し（11-16 の Codex の点検の直し）: ゲストが1回目を外してから部屋を出る。代わりの CPU の予定では答えないか、外した玉と同じ玉を答える形にして
//     （CPU の予定は tenbin.js の cpuPlan で先に見て、外す玉を選ぶ）、締め切りまでにその席が外した玉と別の玉で答え直すこと。
//   tenbin-share … node tools/play-two.mjs tenbin --rule mode=share --script <この台本>（hook の写しで。UNV_CHECK=tenbin-share）
//     てんびん当ての「みんなで1台」（11-16 の42回目の案）を人2人で: 1 ゲストの番にゲストがはかり、両方の画面に同じ結果 / 2 部屋を作った人の番の時間切れで両方の画面がゲストの番へ /
//     3 ゲストの番の終わりぎわにゲストがはかり、その手を部屋を作った人の画面で時間切れ（pass）のあとまで止めてから渡す → 両方の画面で同じ局面になり、ゲストのはかった手は入らない /
//     4 そのあとも、部屋を作った人とゲストが自分の番にはかれる（ゲストの画面が押せないまま止まらない）。
//   44回目の案（2026-11-18）をゲストの端末で（どれも人2人の部屋。画面の操作はゲストの画面で行い、部屋を作った人の画面に届いたかを局面で見る）:
//   nazo-drip … node tools/play-two.mjs nazo --rule drip=true --script <この台本>（UNV_CHECK=nazo-drip）
//     なぞなぞ早押しの1文字ずつ: ゲストの画面で問題文が少しずつ増え、出きる前でも4つの答えが押せる。出きる前に押した答えが部屋を作った人の画面に届く。
//   tataite-wait … node tools/play-two.mjs tataite --rule rounds=5 --rule wait=true --script <この台本>（UNV_CHECK=tataite-wait）
//     たたいてかぶってじゃんけんの回数5回と「ばらばら」: ゲストの見出しが「/ 5」。手が出る合図のあと、ゲストの画面で手が ❔ で伏せてあり（その間の絵を撮る）ボタンが押せない。
//     伏せが開くと押せて、押した手が部屋を作った人の画面に届く。
//   suretsu-type … node tools/play-two.mjs suretsu --rule type=true --rule where=true --script <この台本>（UNV_CHECK=suretsu-type）
//     数のきまり当ての数を打つ・ときどき途中: ゲストが PC のキーボードで答える（まちがった数字を1つ打って Backspace で消し、正しい数を打って Enter）。
//     部屋を作った人の画面で正解になる。途中が？の問題がゲストの画面に出る（その絵を撮る）。
//   mizu-race … node tools/play-two.mjs mizu --rule rounds=3 --rule race=true --script <この台本>（UNV_CHECK=mizu-race）
//     水はかりの問題の数3と早さ: ゲストの画面に「早く作れた人ほど高い点・全3問」。ゲストは遠回りの手順（最短の手順の前に「入れて捨てる」を足す）で先に、
//     部屋を作った人は最短の手順であとから作る（手順は画面と同じ o.onMove で送る）。早さで決めるので、回の勝ちはゲスト（手数で決めると部屋を作った人）。
// hook の写しは unverified-1209.mjs が作る（net.js の __drop(msg, 渡す関数)）。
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
  const join = async (name) => { const g = await ctx.join(name); watchErr(name, g); return g; };
  const T = {
    'look-left': lookLeft, 'look-hid': lookHid, 'ffw-leave': (c) => ffwRejoin(c, 'leave'), 'ffw-kick': (c) => ffwRejoin(c, 'kick'),
    'baba-clash': babaClash, 'sugo-calm': sugoCalm, 'tenbin-retry': tenbinRetry, 'tenbin-share': tenbinShare,
    'nazo-drip': nazoDrip, 'tataite-wait': tataiteWait, 'suretsu-type': suretsuType, 'mizu-race': mizuRace,
  }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, join, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);
const hide = (p, on) => q(p, (h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, on);
const bench = async (p) => { await p.click('.face-self'); await p.click('.profile-pop button:has-text("次は見る")'); }; // 自分の名前の札（2026-12-22 まで待合室の下の段）
const leaveRoom = async (p) => { await p.click('#btn-leave'); await p.click('.leave-pop button:has-text("出る")', { timeout: 5000 }); };

// ゲームの render を包んで、最後に描いた局面と描き方を window.__s・window.__o に置き、描いた時刻を window.__drawn に足す（ゲームのファイルは変えない）
const grabState = (p, id) => q(p, async (id) => {
  const { GAMES } = await import('./js/games/index.js');
  const g = GAMES[id];
  window.__drawn = window.__drawn ?? [];
  if (g.__grab) return;
  const orig = g.render;
  g.render = function (root, s, o) { window.__s = s; window.__o = o; window.__drawn.push(Date.now()); return orig.apply(this, arguments); };
  g.__grab = true;
}, id);

// 待合室から始める（--no-start のとき）
async function startFromLobby({ host, readyAll, sleep }) {
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(600);
}

// ホームで部屋コードを打って入り直す（同じ画面のまま。ctx.join は別の入れ物を開くので使わない）
async function rejoinByCode(p, code) {
  await p.evaluate(() => { const b = document.getElementById('btn-join-open'); if (b && !b.hidden && !document.getElementById('join-fold').classList.contains('open')) b.click(); }); // 2026-12-10 から欄は畳んである
  await p.waitForTimeout(400);
  await p.click('#join-code');
  await p.keyboard.type(code);
  await p.waitForSelector('#ask-name', { timeout: 8000 });
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#screen-play:not([hidden])', { timeout: 10000 });
}

/* ---------- よそ見中の印: 部屋を出た人の札 ---------- */
async function lookLeft(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  await bench(host);
  await sleep(500);
  await startFromLobby(ctx);
  ok('前提: 始まった（ゲストと CPU の盤）', await waitFor(host, () => document.querySelectorAll('#board .turn-card').length >= 2 || document.querySelectorAll('.turn-card').length >= 2, null, 15000));
  await grabState(host, 'reversi');
  await sleep(3500); // 始まりの顔合わせ
  await leaveRoom(g);
  const t0 = await q(host, () => Date.now());
  const samples = [];
  for (let i = 0; i < 48; i++) {
    await sleep(500);
    samples.push(await q(host, (t0) => ({ t: Date.now() - t0, off: document.querySelectorAll('.turn-off').length, cards: document.querySelectorAll('.turn-card').length, card: [...document.querySelectorAll('.turn-card')].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ') }), t0));
    if (i === 30) await shot(host, 'look-left-15s');
  }
  const late = await q(host, (t0) => window.__drawn.filter((t) => t - t0 > 13000).length, t0);
  ok('前提: ゲストが出てから13秒より後にも盤が描き直された（CPU が代わりに打ち続けた）', late >= 3, late);
  ok('前提: 順番の帯に2人の札がある', samples.every((x) => x.cards >= 2), samples.at(-1));
  const bad = samples.filter((x) => x.off > 0);
  ok('1 部屋を出た人の札に 24秒のあいだ 💤 が付かない', bad.length === 0, bad.slice(0, 3));
  return { last: samples.at(-1) };
}

/* ---------- よそ見中の印: 裏にいる間につなぎ直す・🔰 を押す ---------- */
async function lookHid(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  await sleep(3000);
  const gid = await q(g, () => JSON.parse(sessionStorage.getItem('bg2-room-' + new URL(location.href).searchParams.get('room')) || '{}').myId ?? null);
  // 部屋を作った人の画面: ゲストから届いた合図を書き留め、合図で ping を捨てる
  await q(host, (gid) => {
    window.__log = [];
    window.__holdPing = false;
    globalThis.__drop = (msg) => {
      if (gid && msg.from !== gid) return false;
      window.__log.push({ t: Date.now(), type: msg.type, hid: msg.hid });
      return msg.type === 'ping' && window.__holdPing;
    };
  }, gid);
  // ゲストの画面: 使っている WebSocket をつかむ
  await q(g, () => {
    const send0 = WebSocket.prototype.send;
    WebSocket.prototype.send = function (...a) { window.__ws = this; (window.__wss ??= new Set()).add(this); return send0.apply(this, a); };
  });
  await hide(g, true);
  ok('前提: ゲストを裏に回すと、部屋を作った人の画面に 💤 が付く', await waitFor(host, () => document.querySelectorAll('.turn-off').length === 1, null, 5000));
  ok('前提: ゲストの WebSocket をつかんだ', await waitFor(g, () => !!window.__ws, null, 12000));
  await shot(host, 'look-hid-off');
  // A つなぎ直し
  await q(host, () => { window.__holdPing = true; window.__mark = Date.now(); });
  await q(g, () => window.__wss.forEach((w) => w.close()));
  const hello = await waitFor(host, () => window.__log.some((x) => x.type === 'hello' && x.t > window.__mark), null, 15000);
  ok('前提: つなぎ直したゲストのあいさつ（hello）が届いた', hello);
  const sampleOff = async (ms) => {
    const out = [];
    const end = Date.now() + ms;
    while (Date.now() < end) { out.push(await q(host, () => document.querySelectorAll('.turn-off').length)); await sleep(150); }
    return out;
  };
  const a = await sampleOff(4000);
  const helloA = await q(host, () => window.__log.filter((x) => x.type === 'hello' && x.t > window.__mark).map((x) => x.hid));
  ok('A 裏にいるままつなぎ直しても、あいさつのあと4秒 💤 が付いたまま', a.length > 10 && a.every((v) => v === 1), { a, helloA });
  // B 🔰 を押す
  await q(host, () => { window.__mark = Date.now(); });
  await g.click('#btn-beginner');
  const hello2 = await waitFor(host, () => window.__log.some((x) => x.type === 'hello' && x.t > window.__mark), null, 8000);
  ok('前提: 🔰 を押したゲストのあいさつが届いた', hello2);
  const b = await sampleOff(3000);
  ok('B 裏にいるまま 🔰 を押しても、あいさつのあと3秒 💤 が付いたまま', b.length > 8 && b.every((v) => v === 1), { b });
  await shot(host, 'look-hid-after');
  await q(host, () => { window.__holdPing = false; });
  await hide(g, false);
  ok('前提: 表に戻すと 💤 が外れる', await waitFor(host, () => document.querySelectorAll('.turn-off').length === 0, null, 6000));
  return { helloA };
}

/* ---------- 観戦の早送りの途中で出て、入り直す ---------- */
async function ffwRejoin(ctx, how) {
  const { host, sleep, shot, ok, code } = ctx;
  // 部屋に1人のときは「👀 次は見るだけ」が出ないので、1番手の席の枠を押してから観戦の列の CPU を押して、席を CPU にする
  await host.click('.seat-slot >> nth=0 >> .seat-slot-h');
  await host.waitForSelector('.seat-slot.pick', { timeout: 5000 });
  await host.click('.seat-watch li:has-text("CPU")');
  ok('前提: 両方の席が CPU', await waitFor(host, () => [...document.querySelectorAll('.seat-slot')].every((s) => s.textContent.includes('CPU')), null, 5000));
  await sleep(500);
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await grabState(host, 'reversi');
  ok('前提: CPU どうしの対局が始まった', await waitFor(host, () => !!window.__s, null, 15000));
  await sleep(11000); // 十数手進める（1手0.6秒）
  const g = await ctx.join('見る人');
  const during = await waitFor(g, () => (document.getElementById('status')?.textContent ?? '').includes('ここまでの流れ'), null, 4000);
  ok('前提: 途中から入った観戦の人に「ここまでの流れ」の早送りが出る', during);
  await grabState(g, 'reversi');
  if (how === 'leave') {
    await q(g, () => { window.__stAtLeave = document.getElementById('status')?.textContent ?? ''; });
    await leaveRoom(g);
  } else {
    await q(host, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); });
    await host.click('.member-panel .member-chips li:has-text("見る人")', { timeout: 5000 });
    await host.click('.profile-pop .pf-acts button:has-text("退出")', { timeout: 5000 });
    await q(g, () => { window.__stAtLeave = document.getElementById('status')?.textContent ?? ''; });
    await host.click('.invite-pop:not(.closing) .btn:has-text("また入れる")', { timeout: 5000 });
  }
  const st = await q(g, () => window.__stAtLeave);
  ok('前提: 早送りの途中で部屋を出た（出る直前の状態の欄が早送り）', /ここまでの流れ/.test(st), st);
  ok('前提: ホームへ戻った', await waitFor(g, () => !document.getElementById('screen-home').hidden, null, 8000));
  if (how === 'kick') {
    ok('前提: 「退出させられました」が出た', await waitFor(g, () => document.body.textContent.includes('退出させられました'), null, 5000));
    await g.click('.invite-pop:not(.closing) button:has-text("OK")', { timeout: 5000 });
    await sleep(500);
  }
  await sleep(800);
  await rejoinByCode(g, code);
  await sleep(2500);
  const samples = [];
  for (let i = 0; i < 4; i++) {
    samples.push(await q(g, () => document.getElementById('status')?.textContent.replace(/\s+/g, ' ').trim() ?? ''));
    await sleep(700);
  }
  await shot(g, `ffw-${how}-back`);
  ok(`1 入り直したあと「ここまでの流れ」のまま止まらない（${how === 'leave' ? '自分で出た' : '退出させられた'}）`, samples.every((t) => !t.includes('ここまでの流れ')), samples);
  // 最後に描いた局面の石の数（早送りが止まったままなら、途中の局面のまま）
  const cnt = (p) => q(p, () => window.__s.board.filter((v) => v !== null).length);
  const hostN = await cnt(host);
  const gN = await cnt(g);
  ok('2 入り直した観戦の人の盤の石の数が、部屋を作った人の盤と同じ（今の盤。CPU の手の行き違いで2個まで）', hostN > 8 && Math.abs(hostN - gN) <= 2, { hostN, gN });
  return { samples, hostN, gN };
}

/* ---------- ババ抜き: 並べ替えと引く手がぶつかる ---------- */
async function babaClash(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  // 席順を「部屋を作った人・ゲスト・CPU…」にする（shuffleIds の r[i] = i で入れ替えなし）。始めたら元に戻す
  await q(host, () => {
    const real = crypto.getRandomValues.bind(crypto);
    window.__realRand = real;
    crypto.getRandomValues = (a) => { if (a instanceof Uint32Array && a.length >= 2 && a.length <= 10) { for (let i = 0; i < a.length; i++) a[i] = i; return a; } return real(a); };
  });
  for (const p of [host, g]) await grabState(p, 'babanuki'); // 始める前に包む（最初の番が部屋を作った人なら、始めたあと描き直されないため）
  await startFromLobby(ctx);
  await q(host, () => { crypto.getRandomValues = window.__realRand; });
  ok('前提: 始まった', await waitFor(host, () => !!window.__s?.hands, null, 15000) && await waitFor(g, () => !!window.__s?.hands, null, 15000));
  await sleep(2800);
  const seats = { h: await q(host, () => window.__o.me), g: await q(g, () => window.__o.me) };
  // 部屋を作った人の番なら引く（つまむ設定なら2回押す）。ゲストの番まで進める
  const drawOne = async (p) => {
    const st0 = await q(p, () => window.__s.step);
    for (let k = 0; k < 2; k++) {
      const c = p.locator('#board .pcard.back.usable').first();
      if (!(await c.count())) break;
      await c.click();
      if (await waitFor(p, (st0) => window.__s.step > st0, st0, 1200)) return true;
    }
    return false;
  };
  let guestTurn = false;
  for (let i = 0; i < 40 && !guestTurn; i++) {
    const s = await q(g, () => ({ turn: window.__s.turn, done: window.__s.out.length }));
    if (s.turn === seats.g) { guestTurn = true; break; }
    const ht = await q(host, () => window.__s.turn);
    if (ht === seats.h) await drawOne(host);
    await sleep(400);
  }
  ok('前提: ゲストの番が来た', guestTurn);
  const victim = await q(g, async () => { const { GAMES } = await import('./js/games/index.js'); return GAMES.babanuki.victim(window.__s); });
  ok('前提: ゲストが引く相手は CPU（部屋を作った人ではない）', victim !== seats.h && victim >= 0, { victim, seats });
  // 部屋を作った人の画面: ゲストの手の一覧を止めておく。届いた知らせの種類も書き留める。当てた手（apply が局面を返した手）を書き留める
  await q(host, async () => {
    window.__held = [];
    window.__seenMsg = [];
    globalThis.__drop = (msg, pass) => {
      window.__seenMsg.push(msg.type);
      if (window.__hold && msg.type === 'move') { window.__held.push([msg, pass]); return true; }
      return false;
    };
    window.__hold = true;
    const { GAMES } = await import('./js/games/index.js');
    const gm = GAMES.babanuki;
    window.__applied = new Set();
    const a0 = gm.apply;
    gm.apply = function (s, m) { const r = a0.call(this, s, m); if (r && m) window.__applied.add(JSON.stringify({ t: m.t, p: m.p, k: m.k ?? null })); return r; };
  });
  const before = await q(host, () => ({ step: window.__s.step, hand: window.__s.hands[window.__o.me].slice() }));
  const drew = await drawOne(g);
  ok('前提: ゲストが CPU の札を引いた（ゲストの画面）', drew);
  await waitFor(host, () => window.__held.length >= 1, null, 5000); // 中継サーバーを通って届くまで（片道 0.2秒ほど）
  const pre = await q(host, (st) => ({ step: window.__s.step, held: window.__held.length, seen: window.__seenMsg.slice(-10), st }), before.step);
  ok('前提: 部屋を作った人の画面にはまだ届いていない（ゲストの手は止めてある）', pre.step === before.step && pre.held >= 1, pre);
  const want = before.hand.slice().reverse();
  await q(host, (h) => window.__o.onMove({ t: 'order', h }), want);
  await sleep(400);
  await q(host, () => { window.__hold = false; for (const [m, pass] of window.__held) pass(m); window.__held = []; });
  await sleep(2500);
  const view = (p) => q(p, () => ({ step: window.__s.step, hands: window.__s.hands.map((h) => h.join(',')), ov: window.__s.ov ?? null }));
  const applied = await q(host, () => [...window.__applied]);
  let hv, gv;
  for (let i = 0; i < 6; i++) { // CPU の手が2つの画面に届く間を外して読む
    hv = await view(host);
    gv = await view(g);
    if (JSON.stringify(hv) === JSON.stringify(gv)) break;
    await sleep(250);
  }
  await shot(g, 'baba-clash-guest');
  const drawKey = JSON.stringify({ t: 'draw', p: seats.g, k: before.step });
  ok('1 ゲストの引く手が残る（部屋を作った人の画面で、ゲストのその番の引く手が当たっている）', applied.includes(drawKey) && hv.step >= before.step + 1, { drawKey, applied: applied.slice(-8), hv });
  // 並べ替えたあとに CPU が部屋を作った人の札を引くことがあるので、残っている札の並びで比べる
  const now = hv.hands[seats.h].split(',');
  ok('2 部屋を作った人の並べ替えも残る（残っている札が逆の並び）', hv.ov?.[seats.h] >= 1 && now.join() === want.filter((c) => now.includes(c)).join(), { now, want });
  ok('3 両方の画面で局面が同じ', JSON.stringify(hv) === JSON.stringify(gv), { hv, gv });
  return { hv };
}

/* ---------- すごろく: 部屋を作った人だけ動きを減らす ---------- */
async function sugoCalm(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  await host.emulateMedia({ reducedMotion: 'reduce' });
  ok('前提: 部屋を作った人の画面だけ「動きを減らす」', (await q(host, () => matchMedia('(prefers-reduced-motion: reduce)').matches)) && !(await q(g, () => matchMedia('(prefers-reduced-motion: reduce)').matches)));
  await startFromLobby(ctx);
  // ゲストの画面: 新しい手が描かれた時刻と、その手の演出の長さ・CPU の手か
  await q(g, async () => {
    const { GAMES } = await import('./js/games/index.js');
    const { planOf } = await import('./js/games/sugoroku.js');
    const gm = GAMES.sugoroku;
    const orig = gm.render;
    window.__arr = [];
    let lastKey = null;
    gm.render = function (root, s, o) {
      const L = s.last;
      const key = L ? JSON.stringify(L) + ':' + (s.rolls ?? '') + ':' + (s.step ?? '') : null;
      if (L && key !== lastKey) { lastKey = key; window.__arr.push({ t: Date.now(), p: L.p, cpu: !!o.cpu?.[L.p], total: planOf(L)?.total ?? 0, swap: L.swapWith !== undefined }); }
      window.__s = s; window.__o = o;
      return orig.apply(this, arguments);
    };
  });
  await grabState(host, 'sugoroku');
  ok('前提: 始まった', await waitFor(g, () => !!window.__s, null, 15000));
  // 人の番は「さいころを振る」を押す（両方の画面）。CPU の手が8回たまるか、決着か、60秒まで
  const t0 = Date.now();
  while (Date.now() - t0 < 60000) {
    for (const p of [host, g]) {
      const b = p.locator('#board button:has-text("さいころを振る"):not([disabled])');
      if (await b.count()) await b.first().click().catch(() => {});
      const sw = p.locator('#board button.secondary:has-text("マス目）"):not([disabled])'); // 「入れ替え」のマスで相手を選ぶ（「名前（◯マス目）」のボタン）
      if (await sw.count()) await sw.first().click().catch(() => {});
    }
    const n = await q(g, () => window.__arr.filter((x) => x.cpu).length);
    const over = await q(g, () => !!document.querySelector('#controls button')?.textContent.includes('もう一回'));
    if (n >= 8 || over) break;
    await sleep(300);
  }
  const arr = await q(g, () => window.__arr);
  const gaps = [];
  for (let i = 1; i < arr.length; i++) if (arr[i].cpu && arr[i - 1].total > 0) gaps.push({ gap: arr[i].t - arr[i - 1].t, prevTotal: arr[i - 1].total });
  await shot(g, 'sugo-calm-guest');
  ok('前提: 演出のある手のあとの CPU の手が4回以上見られた', gaps.length >= 4, { n: gaps.length, arr: arr.length });
  const cut = gaps.filter((x) => x.gap < x.prevTotal + 300);
  ok('1 ゲストの画面で、CPU の次の手が前の手の演出が終わってから届く（0.3秒の余裕）', cut.length === 0, { cut, gaps });
  return { gaps };
}

/* ---------- てんびん当て: 答え直しのあと部屋を出た席の CPU ---------- */
async function tenbinRetry(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  for (const p of [host, g]) await grabState(p, 'tenbin');
  ok('前提: 第1回が始まった', await waitFor(host, () => window.__s?.phase === 'open', null, 20000) && await waitFor(g, () => window.__s?.phase === 'open' && !!document.querySelector('.tb-ball'), null, 20000));
  const gSeat = await q(g, () => window.__o.me);
  const plan = await q(host, async (gSeat) => {
    const { cpuPlan } = await import('./js/games/tenbin.js');
    const s = window.__s;
    const p = cpuPlan(s, s.q, gSeat);
    return { fake: s.qs[s.q], b: p.b, b2: p.b2 ?? null, at: p.at, at2: p.at2 ?? null, retry: s.retry, size: s.size };
  }, gSeat);
  // 外す玉: 代わりの CPU の予定の答え直しがあればその玉（前の作りでは同じ玉を答えて弾かれる）、無ければ偽物でない玉（前の作りでは答えない）
  const miss = plan.b2 !== null && plan.b2 !== plan.fake ? plan.b2 : (plan.fake + 1) % plan.size;
  const telling = plan.b2 === null || plan.b2 === miss;
  ok('前提: 答え直しの設定で、代わりの CPU の予定だけでは答え直さない形（外す玉で見分けられる）', plan.retry && telling, { plan, miss });
  // てんびんの絵が揺れていて Playwright の click が「止まっていない」と待つので、ボタンの click() を直に呼ぶ（画面の押すのと同じ onclick）
  await q(g, (miss) => {
    [...document.querySelectorAll('.tb-btns button')].find((b) => b.textContent.includes('これが偽物')).click();
    document.querySelectorAll('.tb-ball')[miss].click();
  }, miss);
  ok('前提: ゲストの1回目がはずれで、部屋を作った人の画面に届いた', await waitFor(host, ([p, b]) => window.__s.miss[p] === b, [gSeat, miss], 5000));
  await sleep(500);
  await leaveRoom(g);
  const t0 = Date.now();
  const answered = await waitFor(host, (p) => window.__s.phase !== 'open' || window.__s.ans[p] !== null, gSeat, 70000);
  const res = await q(host, (p) => ({ phase: window.__s.phase, ans: window.__s.ans?.[p] ?? null, log: window.__s.log?.at(-1) ?? null }), gSeat);
  const a = res.ans ?? res.log?.ans?.[gSeat] ?? null;
  await shot(host, 'tenbin-retry-host');
  ok('1 部屋を出た席の CPU が、締め切りまでに外した玉と別の玉で答え直す', answered && !!a && a.re === true && a.b !== miss, { res, miss, sec: Math.round((Date.now() - t0) / 1000) });
  return { plan, miss, a };
}

/* ---------- てんびん当て: みんなで1台を人2人で ---------- */
async function tenbinShare(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  for (const p of [host, g]) await grabState(p, 'tenbin');
  ok('前提: 第1回が始まった（みんなで1台）', await waitFor(host, () => window.__s?.phase === 'open' && window.__s.share, null, 20000) && await waitFor(g, () => window.__s?.phase === 'open', null, 20000));
  const seats = { h: await q(host, () => window.__o.me), g: await q(g, () => window.__o.me) };
  const st = (p) => q(p, () => ({ turnP: window.__s.turnP, tn: window.__s.tn, hist: JSON.stringify(window.__s.hist), pass: window.__s.pass, q: window.__s.q }));
  // 画面のとおりにはかる: 1番の玉を左、2番の玉を右にのせて「はかる」（番が来るたびに玉の置き場は空に戻る）
  const weighUI = async (p, a = 0, b = 1) => {
    await p.locator('.tb-ball').nth(a).click();
    await p.locator('.tb-ball').nth(b).click();
    await p.locator('.tb-ball').nth(b).click();
    await p.click('.tb-btns button:has-text("はかる")');
  };
  const turnOf = (p, seat, ms) => waitFor(p, (seat) => window.__s.phase === 'open' && window.__s.turnP === seat, seat, ms);
  if ((await st(host)).turnP === seats.h) {
    await sleep(800);
    await weighUI(host);
  }
  ok('前提: ゲストの番になった', await turnOf(g, seats.g, 8000) && await turnOf(host, seats.g, 8000));
  // 1 ゲストの番にゲストがはかる
  await sleep(800);
  const h0 = JSON.parse((await st(host)).hist).length;
  await weighUI(g, 2, 3);
  const both = await waitFor(host, (n) => window.__s.hist.length === n + 1, h0, 6000) && await waitFor(g, (n) => window.__s.hist.length === n + 1, h0, 6000);
  await sleep(1200);
  const [a1, b1] = [await st(host), await st(g)];
  await shot(g, 'tenbin-share-1');
  ok('1 ゲストの番にゲストがはかれて、両方の画面に同じ結果が出る', both && a1.hist === b1.hist && a1.turnP === seats.h && b1.turnP === seats.h, { a1, b1 });
  // 2 部屋を作った人の番の時間切れ
  const t2 = Date.now();
  const passed = await turnOf(host, seats.g, 26000) && await turnOf(g, seats.g, 4000);
  const [a2, b2] = [await st(host), await st(g)];
  ok('2 部屋を作った人の番が時間切れで、両方の画面でゲストの番に移る（約20秒）', passed && a2.pass === 1 && b2.pass === 1 && a2.tn === b2.tn, { a2, b2, sec: Math.round((Date.now() - t2) / 1000) });
  // ゲストがふつうにはかって、部屋を作った人もはかる（パスの数を0に戻す）→ ゲストの番
  await sleep(600);
  await weighUI(g, 4, 5);
  ok('前提: 部屋を作った人の番', await turnOf(host, seats.h, 6000));
  await sleep(800);
  await weighUI(host, 6, 7);
  ok('前提: またゲストの番', await turnOf(g, seats.g, 6000) && await turnOf(host, seats.g, 6000));
  // 3 ゲストの番の終わりぎわにゲストがはかる。部屋を作った人の画面では、その手を時間切れのあとまで止めてから渡す
  const tStart = Date.now();
  const tnG = (await st(g)).tn;
  await q(host, () => {
    window.__held = [];
    window.__hold = true;
    globalThis.__drop = (msg, pass) => { if (window.__hold && msg.type === 'move') { window.__held.push([msg, pass]); return true; } return false; };
  });
  await sleep(Math.max(0, 19800 - (Date.now() - tStart)));
  await weighUI(g, 0, 8);
  const timedOut = await waitFor(host, (tn) => window.__s.tn > tn, tnG, 6000);
  const heldN = await q(host, () => window.__held.length);
  ok('前提: 部屋を作った人の画面で時間切れ（pass）が先に入り、ゲストの手は止めてある', timedOut && heldN >= 1, { heldN, tnG });
  await sleep(300);
  await q(host, () => { window.__hold = false; for (const [m, pass] of window.__held) pass(m); window.__held = []; });
  await sleep(3500);
  const [a3, b3] = [await st(host), await st(g)];
  const ghost = JSON.parse(b3.hist).some((h) => h.L && h.L.includes(0) && h.R.includes(8));
  await shot(g, 'tenbin-share-3');
  ok('3 ゲストの手と時間切れが重なっても、両方の画面で同じ局面になり、ゲストのはかった手は入らない', a3.hist === b3.hist && a3.tn === b3.tn && a3.turnP === b3.turnP && !ghost, { a3, b3 });
  // 4 そのあとも両方が自分の番にはかれる
  ok('前提: 部屋を作った人の番', await turnOf(host, seats.h, 4000));
  await sleep(600);
  await weighUI(host, 1, 2);
  ok('前提: ゲストの番', await turnOf(g, seats.g, 6000));
  await sleep(600);
  const h4 = JSON.parse((await st(g)).hist).length;
  await weighUI(g, 3, 4);
  const moved = await waitFor(host, (n) => window.__s.hist.length === n + 1, h4, 6000);
  ok('4 そのあともゲストが自分の番にはかれる（押せないまま止まらない）', moved, { h4, now: await st(host) });
  return { a3 };
}

/* ---------- 44回目の案: なぞなぞ早押しの1文字ずつ ---------- */
async function nazoDrip({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  for (const p of [host, g]) await grabState(p, 'nazo');
  ok('前提: ゲストの画面に問題が出た', await waitFor(g, () => window.__s?.phase === 'open' && !!document.querySelector('#board .nz-q'), null, 20000));
  const look = () => q(g, () => ({
    head: document.querySelector('#board .nz-q span:first-child')?.textContent.length ?? -1,
    rest: document.querySelector('#board .nz-q .nz-rest')?.textContent.length ?? -1,
    can: document.querySelectorAll('#board .nz-choice:not(.off)').length,
  }));
  const a = await look();
  await sleep(700);
  const b = await look();
  await shot(g, 'nazo-drip-guest');
  ok('1 ゲストの画面で問題文が1文字ずつ増える（0.7秒で3字以上）', a.rest > 0 && b.head >= a.head + 3, { a, b });
  ok('2 出きる前でも4つの答えが押せる', b.rest > 0 && b.can === 4, b);
  const gSeat = await q(g, () => window.__o.me);
  await g.locator('#board .nz-choice').first().click();
  ok('3 出きる前に押した答えが部屋を作った人の画面に届く', await waitFor(host, (p) => window.__s.said[p] !== null && window.__s.said[p] !== undefined, gSeat, 5000), await look());
  return { a, b };
}

/* ---------- 44回目の案: たたいてかぶってじゃんけんの回数と「ばらばら」 ---------- */
async function tataiteWait({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  for (const p of [host, g]) await grabState(p, 'tataite');
  ok('前提: 始まった', await waitFor(g, () => !!window.__s && window.__s.phase !== 'ready', null, 20000));
  const gSeat = await q(g, () => window.__o.me);
  const head = await q(g, () => document.getElementById('status')?.textContent.replace(/\s+/g, ' ') ?? '');
  ok('1 ゲストの見出しに回数 5（「/ 5」）', /\/\s*5/.test(head), head);
  let seen = null, opened = null, sent = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 40000 && !sent) {
    for (const p of [host, g]) {
      const need = await q(p, () => window.__s?.phase === 'pick' && window.__s.hands[window.__o.me] === null && !!document.querySelector('#board .tt-hand'));
      if (need) await p.locator('#board .tt-hand').first().click().catch(() => {});
    }
    const v = await q(g, () => ({
      phase: window.__s?.phase,
      hidden: (document.querySelector('#board .tt-vs')?.textContent ?? '').includes('❔'),
      acts: [...document.querySelectorAll('#board .tt-act')].map((b) => b.disabled),
    }));
    if (v.phase === 'act' && v.hidden && !seen) { seen = v; await shot(g, 'tataite-hidden-guest'); }
    if (v.phase === 'act' && !v.hidden && seen && !opened) {
      opened = v;
      await shot(g, 'tataite-open-guest');
      if (v.acts.length && v.acts.every((d) => !d)) { await g.locator('#board .tt-act.hit').click(); sent = true; }
    }
    await sleep(seen && !opened ? 50 : 150);
  }
  ok('2 手が出る合図のあと、ゲストの画面で手が ❔ で伏せてあり、ボタンが押せない', !!seen && seen.acts.length === 2 && seen.acts.every((d) => d), seen);
  ok('3 伏せが開くとゲストがボタンを押せる', !!opened && opened.acts.length === 2 && opened.acts.every((d) => !d), opened);
  ok('4 押した手が部屋を作った人の画面に届く', sent && await waitFor(host, (p) => !!window.__s.acts?.[p] || window.__s.phase !== 'act', gSeat, 5000) && await q(host, (p) => !!(window.__s.acts?.[p] ?? window.__s.last?.acts?.[p] ?? true), gSeat));
  return { seen, opened };
}

/* ---------- 44回目の案: 数のきまり当ての数を打つ（PC のキーボード）・ときどき途中 ---------- */
async function suretsuType({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  for (const p of [host, g]) await grabState(p, 'suretsu');
  ok('前提: 始まった', await waitFor(g, () => !!window.__o, null, 20000));
  const gSeat = await q(g, () => window.__o.me);
  let typed = null, mid = null;
  const done = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 100000 && !(typed && mid)) {
    const v = await q(g, () => {
      const s = window.__s;
      if (!s || s.phase !== 'open' || !document.querySelector('#board .sq-pad')) return null;
      const x = s.qs[s.q];
      const cells = [...document.querySelectorAll('#board .sq-row .sq-n')];
      return { q: s.q, ans: x.ans, hole: x.hole ?? null, qAt: cells.findIndex((c) => c.classList.contains('q')), n: cells.length, said: s.said[window.__o.me] };
    });
    if (v && !done.has(v.q) && (v.said === null || v.said === undefined)) {
      done.add(v.q);
      if (v.hole !== null && !mid) { mid = v; await shot(g, 'suretsu-mid-guest'); }
      // まちがった数字を1つ打って消してから、正しい数を打って Enter（ゲストの画面にフォーカスがある形で）
      await g.mouse.click(5, 5);
      const wrong = String((Number(String(v.ans).at(-1)) + 1) % 10);
      await g.keyboard.press(wrong);
      await g.keyboard.press('Backspace');
      for (const ch of String(v.ans)) await g.keyboard.press(ch);
      if (!typed) await shot(g, 'suretsu-typed-guest');
      await g.keyboard.press('Enter');
      const got = await waitFor(host, ([p, a]) => window.__s.said[p] === a && window.__s.solved[p] !== null, [gSeat, v.ans], 5000);
      if (!typed) typed = { ...v, got };
    }
    await sleep(300);
  }
  ok('1 ゲストが PC のキーボードで打った数（打ちまちがいを Backspace で消した）が、部屋を作った人の画面で正解になる', !!typed?.got, typed);
  ok('2 ゲストの画面に途中が？の問題が出る（？が最後でない）', !!mid && mid.qAt >= 0 && mid.qAt < mid.n - 1, mid);
  return { typed, mid };
}

/* ---------- 44回目の案: 水はかりの問題の数と早さ ---------- */
async function mizuRace({ host, guests, sleep, shot, ok }) {
  const [g] = guests;
  for (const p of [host, g]) await grabState(p, 'mizu');
  ok('前提: ゲストの画面に「早く作れた人ほど高い点・全3問」', await waitFor(g, () => /早く作れた人ほど.*全3問/.test(document.getElementById('board')?.textContent ?? ''), null, 15000));
  await shot(g, 'mizu-ready-guest');
  ok('前提: 第1問が出た', await waitFor(g, () => window.__s?.phase === 'open', null, 15000) && await waitFor(host, () => window.__s?.phase === 'open', null, 5000));
  const head = await q(g, () => document.getElementById('status')?.textContent.replace(/\s+/g, ' ') ?? '');
  ok('1 ゲストの見出しが「第1問 / 3」', /第1問\s*\/\s*3/.test(head), head);
  const seats = { h: await q(host, () => window.__o.me), g: await q(g, () => window.__o.me) };
  const path = await q(g, () => window.__s.qs[window.__s.q].path.slice());
  await sleep(1500);
  await q(g, (ops) => { const s = window.__s; window.__o.onMove({ t: 'done', q: s.q, ops, ms: 1500 }); }, ['f0', 'e0', ...path]);
  ok('前提: ゲストの遠回りの手順が部屋を作った人の画面に届いた', await waitFor(host, (p) => window.__s.solved[p] !== null, seats.g, 5000));
  await sleep(2500);
  await q(host, (ops) => { const s = window.__s; window.__o.onMove({ t: 'done', q: s.q, ops, ms: 4000 }); }, path);
  const shown = await waitFor(g, () => window.__s.phase === 'shown' || window.__s.phase === 'end', null, 8000);
  const last = await q(g, () => ({ last: window.__s.last, moves: window.__s.log?.at(-1)?.moves ?? null }));
  await shot(g, 'mizu-shown-guest');
  ok('2 早さで決めるので、遠回りでも先に作ったゲストがその回の勝ち（ゲストの画面）', shown && last.last?.winners?.length === 1 && last.last.winners[0] === seats.g, { last, seats });
  return { last };
}
