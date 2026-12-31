// 2026-12-31 の見直しの直しのうち、通信の分を本物の画面で確かめる台本（tools/probe-kit.mjs の形）。
// 中継サーバーは手元の仮のもの（fake-broker.mjs）を2つ使う。A = broker.emqx.io の役（先につながる）・H = broker.hivemq.com の役（あとからつながる）。つながるまでの時間と遅れは、本物を測った長さ（2026-12-31）。
//   流し方: node tools/run-checks.mjs tools/probes/review1231-net.mjs [名前]（1本 30〜75秒。crowd は画面を10枚開くので、メモリを 2.3GB ほど使う）。壊す計画は break-plans/review1231-net-two.json（crowd を流すときは --parallel 1）
//   split    A が「部屋を作った人 → 友だち」の向きだけ届かない日でも、H がつながったところ（3秒ほど）で合う: 名前の小窓・待合室のルール・裏から戻った番・読み込み直し・さっきの部屋
//   relink   A では作った人とだれも届かない日に、作った人の H が切れて戻っても、準備OK が食い違ったままにならない
//   deadline 部屋を作った人のスマホが裏で止まっている間に友だちが答え、締め切りの前後に戻っても、答えが消えない。A が割れた日も
//   cpufirst CPU もいる部屋で、時間の残っているうちに戻り、作った人の端末で CPU が先に答えても、友だちの答えが消えない
//   hostfirst 作った人が、戻ってつなぎ直すまでの1秒ほどの間に自分も答えても、いない間に友だちが送った答えが消えない
//   pressed  作った人が裏にいた間に友だちが押した「準備OK」「もう一回」（20秒を過ぎて戻っても）が、戻ったあと数えられる
//   burst    4人がいっせいに押し続けても、1つの接続から1つの中継サーバーへ送る数が1秒10通を超えない
//   crowd    10人の部屋で、片方の中継サーバーが切れて戻る・作った人が裏から戻る ときも、作った人の返事が1秒10通を超えない
import { kit, q, waitFor, grabState } from '../probe-kit.mjs';
import { startBroker, wire, sleepPhone } from './fake-broker.mjs';

export const checks = {
  split: { game: 'tictactoe', args: ['--guests', '0'], max: 170 },
  relink: { game: 'tictactoe', args: ['--guests', '0'], max: 120 },
  deadline: { game: 'oxquiz', args: ['--guests', '0'], max: 170 },
  cpufirst: { game: 'oxquiz', args: ['--guests', '0', '--cpus', '1'], max: 120 },
  hostfirst: { game: 'oxquiz', args: ['--guests', '0'], max: 120 },
  pressed: { game: 'tictactoe', args: ['--guests', '0'], max: 170 },
  burst: { game: 'iromizu', args: ['--guests', '0'], max: 150 },
  crowd: { game: 'kaburi', args: ['--guests', '0'], max: 170 },
};
export default kit({ split, relink, deadline, cpufirst, hostfirst, pressed, burst, crowd });

const LOBBY = '#board .lobby-game-icon';
const SOON = 8000; // 合うまで待つ上限。直す前は12秒より長くかかるか、合わないまま
// 条件が成り立つまでの長さ（ミリ秒）。成り立たなければ null
const within = async (p, fn, arg, ms = SOON) => { const t = Date.now(); return (await waitFor(p, fn, arg, ms)) ? Date.now() - t : null; };
const dock = (p) => q(p, () => document.querySelector('#dock')?.innerText.replace(/\s+/g, ' ').trim() ?? '');
const room = (p, code) => q(p, (code) => JSON.parse(sessionStorage.getItem('bg2-room-' + code)), code);
const canPlay = () => [...document.querySelectorAll('#board .ttt-cell')].some((c) => typeof c.onclick === 'function'); // マルバツで、打てる
const place = (p) => q(p, () => [...document.querySelectorAll('#board .ttt-cell')].find((c) => typeof c.onclick === 'function')?.click());

// 部屋を作った人の画面を仮の中継サーバーへ移す。friend(だれ) で友だちが招待のリンクを開く（名前の小窓まで）、enter で入る
async function stage({ host, base, code, sleep, watchErr }) {
  const far = (who) => (Number(/\d*$/.exec(who)[0]) * 67) % 300; // 人ごとに少しずつずらす
  const A = await startBroker({ connDelay: (who) => 1100 + far(who), lag: 145 });
  const H = await startBroker({ connDelay: (who) => 2400 + far(who), lag: 285 });
  const both = [A, H];
  await wire(host, 'host', both);
  await host.reload();
  await host.waitForSelector(LOBBY, { timeout: 20000 });
  await sleep(3000); // 2つともつながるまで
  const friend = async (who) => {
    const c = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
    const p = await c.newPage();
    p.setDefaultTimeout(20000);
    watchErr(who, p);
    await wire(p, who, both);
    await p.goto(`${base}?room=${code}`);
    await p.waitForSelector('#ask-name');
    return p;
  };
  const enter = async (p, name) => {
    await p.fill('#ask-name', name);
    await p.press('#ask-name', 'Enter');
    return within(p, (s) => !!document.querySelector(s), LOBBY, 20000);
  };
  return { A, H, both, friend, enter, end: () => both.forEach((b) => b.stop()) };
}
const start = async (host, pages) => {
  await host.click('#dock button:has-text("始める"):not([disabled])');
  for (const p of pages) await p.waitForSelector(LOBBY, { state: 'detached', timeout: 15000 });
};

async function split(ctx) {
  const { host, base, code, sleep, ok } = ctx, st = await stage(ctx), { A, both } = st, ms = {};
  const near = (name, v) => { ms[name] = v; ok(`割れた日: ${name}`, v !== null && v < SOON, v); };
  A.pass = (from, to) => !(from === 'host' && to === 'g');
  const g = await st.friend('g');
  near('名前の小窓に部屋の様子が出る', await within(g, () => /待合室にいます/.test(document.querySelector('.room-peek')?.innerText ?? '')));
  near('待合室へ入れる', await st.enter(g, 'ともだち'));
  await sleep(3000);
  // 友だちが別のアプリを見ている間に、作った人がルールを変える
  let back = await sleepPhone(g, 'g', both);
  await q(host, () => { for (const d of document.querySelectorAll('#board details')) d.open = true; [...document.querySelectorAll('#board .rule-row[data-rule="cpu"] .rule-opt')].at(-1).click(); });
  await sleep(3400);
  const rules = JSON.stringify((await room(host, code)).rules);
  await back();
  near('裏から戻ると、待合室のルールが合う', await within(g, ({ code, rules }) => JSON.stringify(JSON.parse(sessionStorage.getItem('bg2-room-' + code)).rules) === rules, { code, rules }));
  // 対局へ
  await g.click('#dock button:has-text("準備OK")');
  await sleep(900);
  await start(host, [host, g]);
  await sleep(3000);
  if (await q(host, canPlay)) await place(host);
  ok('友だちの番になる', await waitFor(g, canPlay, null, 8000));
  back = await sleepPhone(g, 'g', both);
  await sleep(3400);
  await back();
  near('裏から戻ると、自分の番を打てる', await within(g, canPlay));
  await g.reload();
  near('読み込み直すと、自分の番を打てる', await within(g, canPlay));
  // ホームの「↩ さっきの部屋へ」。閉じたタブの印が古くなるまで（15秒）待たないよう、印の時刻を戻す
  const c = g.context();
  await g.close();
  const p = await c.newPage();
  await wire(p, 'g', both);
  await p.addInitScript(() => { const k = 'bg-last-room-at', a = JSON.parse(localStorage.getItem(k) ?? 'null'); if (a) localStorage.setItem(k, JSON.stringify({ ...a, at: Date.now() - 60000 })); });
  await p.goto(base);
  near('ホームに「さっきの部屋へ」が出る', await within(p, () => !document.getElementById('last-room').hidden));
  st.end();
  return ms;
}

async function relink(ctx) {
  const { host, sleep, ok } = ctx, st = await stage(ctx), { A, H } = st;
  const g = await st.friend('g');
  await st.enter(g, 'ともだち');
  await sleep(3000);
  A.pass = (from, to) => from !== 'host' && to !== 'host';
  H.cut('host'); // 切れて戻る（4秒ほど）間に、友だちが準備OK を押す
  await sleep(900);
  await g.click('#dock button:has-text("準備OK")');
  await sleep(300);
  const apart = [await dock(host), await dock(g)], t = Date.now();
  let same = null;
  while (same === null && Date.now() - t < SOON) {
    if ((await dock(host)).includes('1/1人') === (await dock(g)).includes('準備をやめる')) same = Date.now() - t;
    else await sleep(200);
  }
  ok('作った人のつなぎが切れて戻ったら、準備OK が2つの画面でそろう', apart[0].includes('0/1人') && apart[1].includes('準備をやめる') && same !== null, [apart, same]);
  if (!/準備をやめる/.test(await dock(g))) await g.click('#dock button:has-text("準備OK")');
  ok('押し直せば始められる', await waitFor(host, () => /1\/1人/.test(document.querySelector('#dock').innerText), null, 4000), [await dock(host), await dock(g)]);
  st.end();
  return { apart, same };
}

async function deadline(ctx) {
  const { host, sleep, ok, game } = ctx, st = await stage(ctx), { A, H, both } = st, out = [];
  const g = await st.friend('g');
  await st.enter(g, 'ともだち');
  await sleep(3000);
  for (const p of [host, g]) await grabState(p, game);
  await g.click('#dock button:has-text("準備OK")');
  await sleep(600);
  await start(host, [host, g]);
  // 問題が出て11.5秒で締め切り。at = 戻る時刻
  const PLAN = [
    { name: '締め切りの0.5秒前に戻る', at: 11000 },
    { name: '締め切りを1秒過ぎて戻る', at: 12500 },
    { name: '片方の中継サーバーが割れた日に、締め切りを過ぎて戻る', at: 16000, split: true },
  ];
  for (const [k, { name, at, split }] of PLAN.entries()) {
    const open = (k) => window.__s?.phase === 'open' && window.__s.q === k;
    if (!(await waitFor(host, open, k, 25000) && await waitFor(g, open, k, 8000))) { ok(`${name}: 問題が出る`, false); break; }
    const t0 = Date.now();
    A.pass = (from, to) => !(split && from === 'g' && to === 'host');
    if (split) Object.assign(H, { connDelay: 2650, lag: 300 }); // 本物を測った遅いほう。友だちの答えは、戻って3秒を少し過ぎて届く
    const back = await sleepPhone(host, 'host', both);
    await sleep(Math.max(0, t0 + 2500 - Date.now()));
    await g.click('.ox-btn.yes');
    await sleep(Math.max(0, t0 + at - Date.now()));
    const t = await back();
    const shut = await waitFor(host, (k) => window.__s.log.length > k, k, 15000) ? Date.now() - t : null;
    await waitFor(g, (k) => window.__s.log.length > k, k, 5000);
    const said = await Promise.all([host, g].map((p) => q(p, (k) => { const l = window.__s.log[k], me = window.__s.n - 1 - window.__o.me; return l ? l.said.filter((v) => v !== null).length : me; }, k)));
    out.push([name, shut, said]);
    ok(`${name}: 友だちの答えが残る`, said[0] === 1 && said[1] === 1, [said, shut]);
    ok(`${name}: 待ちすぎない`, shut !== null && shut < (split ? 5000 : 3600), shut);
  }
  st.end();
  return out;
}

async function cpufirst(ctx) {
  const { host, sleep, ok, game } = ctx, st = await stage(ctx), { both } = st;
  const g = await st.friend('g');
  await st.enter(g, 'ともだち');
  await sleep(3000);
  for (const p of [host, g]) await grabState(p, game);
  await g.click('#dock button:has-text("準備OK")');
  await sleep(600);
  await start(host, [host, g]);
  const open = () => window.__s?.phase === 'open' && window.__s.q === 0;
  if (!(await waitFor(host, open, null, 25000) && await waitFor(g, open, null, 8000))) { ok('問題が出る', false); st.end(); return null; }
  const t0 = Date.now(), back = await sleepPhone(host, 'host', both);
  await sleep(Math.max(0, t0 + 2500 - Date.now()));
  await g.click('.ox-btn.yes');
  await sleep(Math.max(0, t0 + 6000 - Date.now())); // 止まっていた CPU の予約が、つなぎ直す前（1.1秒の間）に動く
  await back();
  const shut = (p) => waitFor(p, () => window.__s.log.length > 0, null, 15000);
  await shut(host); await shut(g);
  const seen = await Promise.all([host, g].map((p) => q(p, () => ({ me: window.__o.me, said: window.__s.log[0]?.said }))));
  const mine = seen[1].me, cpu = [0, 1, 2].find((k) => k !== mine && k !== seen[0].me);
  ok('（前提）CPU も答えている', seen.every((x) => typeof x.said?.[cpu] === 'boolean'), seen);
  ok('時間の残っているうちに戻って CPU が先に答えても、友だちの答えが残る', seen.every((x) => x.said?.[mine] === true), seen);
  st.end();
  return seen;
}

async function hostfirst(ctx) {
  const { host, sleep, ok, game } = ctx, st = await stage(ctx), { both } = st;
  const g = await st.friend('g');
  await st.enter(g, 'ともだち');
  await sleep(3000);
  for (const p of [host, g]) await grabState(p, game);
  await g.click('#dock button:has-text("準備OK")');
  await sleep(600);
  await start(host, [host, g]);
  const open = () => window.__s?.phase === 'open' && window.__s.q === 0;
  if (!(await waitFor(host, open, null, 25000) && await waitFor(g, open, null, 8000))) { ok('問題が出る', false); st.end(); return null; }
  const t0 = Date.now(), back = await sleepPhone(host, 'host', both);
  await sleep(Math.max(0, t0 + 1500 - Date.now()));
  await g.click('.ox-btn.yes');
  await sleep(Math.max(0, t0 + 5500 - Date.now()));
  await back();
  await sleep(300); // つながるのは1.1秒あと
  const can = await q(host, () => { const b = document.querySelector('.ox-btn.no'), can = !b.disabled; b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); return can; });
  const shut = (p) => waitFor(p, () => window.__s.log.length > 0, null, 15000);
  await shut(host); await shut(g);
  const seen = await Promise.all([host, g].map((p) => q(p, () => ({ me: window.__o.me, said: window.__s.log[0]?.said }))));
  ok('（前提）作った人の答えが入っている', can && seen.every((x) => x.said?.[seen[0].me] === false), seen);
  ok('戻ってすぐ作った人が答えても、友だちの答えが残る', seen.every((x) => x.said?.[seen[1].me] === true), seen);
  st.end();
  return seen;
}

async function pressed(ctx) {
  const { host, code, sleep, ok } = ctx, st = await stage(ctx), out = {};
  const g = await st.friend('g');
  await st.enter(g, 'ともだち');
  await sleep(3000);
  let back = await sleepPhone(host, 'host', st.both);
  await sleep(2600);
  await g.click('#dock button:has-text("準備OK")');
  await sleep(900);
  await back();
  out.準備OK = await within(host, () => /1\/1人/.test(document.querySelector('#dock').innerText) && [...document.querySelectorAll('#dock button')].some((b) => b.textContent === '始める' && !b.disabled));
  ok('作った人が裏にいた間の「準備OK」が、戻ると数えられる', out.準備OK !== null, [await dock(host), await dock(g)]);
  await sleep(600);
  ok('友だちの画面でも、押したまま', /準備をやめる/.test(await dock(g)), await dock(g));
  if (out.準備OK === null) await g.click('#dock button:has-text("準備OK")').catch(() => {});
  await start(host, [host, g]);
  await sleep(3000);
  const over = () => /もう一回/.test(document.querySelector('#dock')?.innerText ?? '');
  for (let i = 0; i < 60 && !(await q(host, over)); i++) { for (const p of [host, g]) await place(p); await sleep(250); }
  ok('決着する', await waitFor(host, over, null, 8000) && await waitFor(g, over, null, 8000));
  await sleep(1500);
  const before = (await room(host, code)).round;
  await host.click('#dock button:has-text("もう一回")');
  await sleep(600);
  back = await sleepPhone(host, 'host', st.both);
  await g.click('#dock button:has-text("もう一回")');
  await sleep(21000); // 20秒を過ぎてから戻る
  await back();
  out.もう一回 = await within(host, ({ code, before }) => { const s = JSON.parse(sessionStorage.getItem('bg2-room-' + code)); return s.round > before && !!s.order; }, { code, before });
  await sleep(800);
  const now = await Promise.all([host, g].map((p) => room(p, code)));
  ok('作った人が20秒より長く裏にいた間の「もう一回」が、戻ると数えられて次の対局が始まる', out.もう一回 !== null && now.every((s) => s.round > before && !!s.order), [out.もう一回, before, now.map((s) => [s.round, !!s.order])]);
  st.end();
  return out;
}

async function burst(ctx) {
  const { host, sleep, ok, game } = ctx, st = await stage(ctx), who = ['host', 'g1', 'g2', 'g3'], pages = [host];
  for (const w of who.slice(1)) { const p = await st.friend(w); await st.enter(p, 'ともだち' + w.at(-1)); pages.push(p); }
  await sleep(3000);
  for (const p of pages) await grabState(p, game);
  for (const p of pages.slice(1)) await p.click('#dock button:has-text("準備OK")');
  await sleep(800);
  await start(host, pages);
  for (const p of pages) await waitFor(p, () => window.__s?.phase === 'open' && window.__s.q === 0, null, 15000);
  await sleep(500);
  const t0 = Date.now(), TAPS = 16;
  await Promise.all(pages.map(async (p, i) => {
    await sleep(i * 37);
    for (let k = 0; k < TAPS; k++) {
      const at = Date.now();
      const [x, y] = await q(p, (c) => { const r = document.querySelectorAll('.im-paint')[c].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, (k + i) % 4); // 手が届くたびに盤が作り直されるので、その場で測る
      await p.mouse.move(x, y);
      await p.mouse.down(); await sleep(40); await p.mouse.up();
      await sleep(Math.max(0, 330 - (Date.now() - at)));
    }
  }));
  const rate = Object.fromEntries(who.map((w) => [w, st.both.map((b) => { const r = b.rate(w, t0); return [r.most, r.dropped, r.types]; })])); // types = いちばん多い1秒の内訳
  const lost = st.both.map((b) => b.log.filter((m) => m.at >= t0 && m.dropped).length);
  ok('4人で押し続けても、作った人が送るのは1秒10通まで', rate.host.every(([most]) => most <= 10), rate);
  ok('4人で押し続けても、中継サーバーに捨てられるのは数通まで', lost.every((n) => n <= 5), [lost, rate]); // 直す前は1つの中継サーバーで100通ほど
  for (const p of pages) await p.click('.btn:has-text("これで決定")');
  for (const p of pages) await waitFor(p, () => !!window.__s.last, null, 8000);
  const mix = await Promise.all(pages.map((p) => q(p, () => JSON.stringify(window.__s.last?.mix ?? null))));
  const drops = JSON.parse(mix[0] ?? 'null')?.map((m) => m.reduce((a, b) => a + b, 0));
  ok('押した滴は1つも消えず、4つの画面で同じ', new Set(mix).size === 1 && !!drops && drops.every((n) => n === TAPS), [mix, drops]);
  st.end();
  return { rate, lost };
}

async function crowd(ctx) {
  const { host, sleep, ok } = ctx, st = await stage(ctx), { A, H } = st, out = {};
  const names = Array.from({ length: 9 }, (_, i) => 'g' + (i + 1)), pages = [];
  for (let i = 0; i < 9; i += 3) pages.push(...await Promise.all(names.slice(i, i + 3).map(async (w) => { const p = await st.friend(w); await st.enter(p, 'ともだち' + w.slice(1)); return p; })));
  await sleep(2500);
  for (const p of pages) await p.click('#dock button:has-text("準備OK")');
  ok('10人の部屋で、全員が準備OK', await waitFor(host, () => /9\/9人/.test(document.querySelector('#dock').innerText), null, 8000), await dock(host));
  await sleep(1500);
  const calm = (name, t) => { const r = st.both.map((b) => b.rate('host', t)); out[name] = r; ok(`${name}とき、作った人が送るのは1秒10通まで（捨てられない）`, r.every((x) => x.most <= 10 && !x.dropped), r); };
  for (const [name, b] of [['A だけが全員切れて戻った', A], ['H だけが全員切れて戻った', H]]) {
    const t = Date.now();
    b.cut();
    await sleep(6000);
    calm(name, t);
  }
  const back = await sleepPhone(host, 'host', st.both);
  await sleep(3400);
  calm('作った人が裏から戻った', await back().then(async (t) => { await sleep(4500); return t; }));
  ok('そのあとも、全員が準備OK のまま', /9\/9人/.test(await dock(host)), await dock(host));
  st.end();
  return out;
}
