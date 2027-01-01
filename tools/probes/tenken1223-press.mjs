// 2026-12-23 の網羅点検の直し（押したのが効かない・滴が消える・針が切れる など）を、本物の部屋で確かめる（node tools/run-checks.mjs tools/probes/tenken1223-press.mjs [名前 …]）。
//   *-press: 部屋を作った人と CPU 3人で始め、マウス（90ms 押す）・タッチ・Enter の3通りで1回ずつ押し、1回押すごとにちょうど1回だけ効くかを数える。
//            じゃんけんの手は、押して離す間に必ず1回は描き直されるよう 230ms 押す（描き直しは 200ms おき）。
//            手を送るボタンは、手をゲームへ渡さずに数だけ数える（渡すと1問に1回しか押せないため。window.__block）。
//   iromizu-reload: ゲストが滴を落として読み込み直し、続きから押しても（水を捨てて も）滴が合うかを見る。
//   iromizu-two: 2人が同時に10秒続けて絵の具を押し、押した数とホストの局面に入った数を比べる。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const cpu3 = ['--guests', '0', '--cpus', '3'];
export const checks = {
  'okane-press': { game: 'okane', args: cpu3, max: 150 },
  'iromizu-press': { game: 'iromizu', args: cpu3, max: 150 },
  'jigsaw-press': { game: 'jigsaw', args: cpu3, max: 150 },
  'matchbo-press': { game: 'matchbo', args: cpu3, max: 150 },
  'tataite-press': { game: 'tataite', args: cpu3, max: 150 },
  'keiba-press': { game: 'keiba', args: [...cpu3, '--rule', 'hidden=on'], max: 150 },
  'yacht-press': { game: 'yacht', args: ['--guests', '0', '--cpus', '7'], max: 150 },
  'iromizu-two': { game: 'iromizu', args: [], max: 150 },
  'iromizu-reload': { game: 'iromizu', args: [], max: 150 },
  'tokei-hold': { game: 'tokei', args: cpu3, max: 150 },
  'slide-hold': { game: 'slide', args: [], max: 150 }, // 人が2人（CPU は人がそろえるまでそろえない）
  'np-shape': { game: 'nanpure', args: ['--guests', '0', '--cpus', '1', '--rule', 'size=6'], max: 100 },
  'numtouch-lock': { game: 'numtouch', args: cpu3, max: 150 },
  'nanpure-watch': { game: 'nanpure', args: ['--rule', 'size=6'], max: 150 },
};

// render に渡る onMove を包み、window.__block が真の間は渡さずに数える
async function begin(ctx) {
  for (const p of [ctx.host, ...ctx.guests]) {
    await q(p, async (id) => {
      const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
      const g = GAMES[id], orig = g.render;
      window.__sent = [];
      g.render = function (root, s, o) {
        const real = o.onMove;
        return orig.call(this, root, s, { ...o, onMove: (m) => { window.__sent.push(m); if (!window.__block?.includes(m.t)) real(m); } });
      };
    }, ctx.game);
    await grabState(p, ctx.game);
  }
  await startGame(ctx);
}

const boxOf = (p, sel) => q(p, (sel) => {
  const e = [...document.querySelectorAll(sel)].find((x) => !x.disabled && x.offsetParent);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, low: r.bottom > innerHeight || r.top < 0 };
}, sel);
// 1回押す。how: 'mouse' | 'touch' | 'key'
async function pressOnce(ctx, sel, how, hold = 90) {
  const p = ctx.host;
  let b = await boxOf(p, sel);
  if (!b) return false;
  if (b.low) {
    await q(p, (sel) => [...document.querySelectorAll(sel)].find((x) => !x.disabled && x.offsetParent)?.scrollIntoView({ block: 'center', behavior: 'instant' }), sel);
    await ctx.sleep(60);
    b = await boxOf(p, sel);
    if (!b) return false;
  }
  if (how === 'mouse') { await p.mouse.move(b.x, b.y); await p.mouse.down(); await ctx.sleep(hold); await p.mouse.up(); }
  else if (how === 'touch') {
    ctx.cdp ??= await p.context().newCDPSession(p);
    await ctx.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y }] });
    await ctx.sleep(hold);
    await ctx.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    // 選んだ直後に作り直されると選びが外れる（前からの作り）ので、選ばれたまま Enter が届いたかも見る
    await q(p, (sel) => {
      window.__keyOn = false;
      const e = [...document.querySelectorAll(sel)].find((x) => !x.disabled && x.offsetParent);
      e?.focus({ preventScroll: true });
      document.addEventListener('keydown', () => { window.__keyOn = document.activeElement === e; }, { capture: true, once: true });
    }, sel);
    await p.keyboard.press('Enter');
    await ctx.sleep(50);
    return q(p, () => window.__keyOn);
  }
  await ctx.sleep(70);
  return true;
}
// n 回ずつ3通りで押し、read() が1回につき step 増えたかを数える。live() が偽なら待つ
async function pressAll(ctx, name, sel, read, { n = 10, step = 1, live = null, hold = 90 } = {}) {
  const out = {};
  for (const how of ['mouse', 'touch', 'key']) {
    const r = { 押した: 0, 効いた: 0, 二重: 0 };
    for (let i = 0; i < n * 4 && r.押した < n && ctx.timeLeft() > 0; i++) {
      if (live && !(await waitFor(ctx.host, live, null, 60000))) break;
      const a = await q(ctx.host, read);
      const did = await pressOnce(ctx, sel, how, hold);
      const b = await q(ctx.host, read);
      if (!did || a.at !== b.at) { if (!did) await ctx.sleep(50); continue; } // 押せなかった・途中で場面が変わった回は数えない
      r.押した++;
      const d = Math.abs(b.v - a.v);
      if (d === step) r.効いた++; else if (d > step) r.二重++;
    }
    out[how] = r;
  }
  const all = Object.values(out);
  if (all.every((r) => r.押した > 0 && r.効いた === r.押した) && all.some((r) => r.押した < n)) ctx.overTime(`${name}を${n}回ずつ押すまで`); // 混んでいて対局が先に終わった（押した分は全部効いている）
  else ctx.ok(`${name}: マウス・タッチ・Enter のどれでも、1回押すと1回だけ効く`, all.every((r) => r.押した >= n && r.効いた === r.押した), out);
  console.log('      ' + JSON.stringify(out));
  return out;
}
const sentOf = () => ({ at: `${window.__s?.phase}:${window.__s?.q ?? window.__s?.r ?? window.__s?.round}`, v: window.__sent.length });
const block = (p, ts) => q(p, (ts) => { window.__block = ts; }, ts);

async function okanePress(ctx) {
  await begin(ctx);
  await block(ctx.host, ['pay']);
  const live = () => window.__s?.phase === 'open' && !!document.querySelector('.ok-tray button:not(:disabled)');
  const read = () => ({ at: `${window.__s.phase}:${window.__s.q}`, v: [...document.querySelectorAll('.ok-paid .ok-n')].reduce((a, e) => a + Number(e.textContent.slice(1)), 0) });
  await pressAll(ctx, 'お金を出す', '.ok-tray button', read, { live });
  await waitFor(ctx.host, live, null, 60000);
  await ctx.shot(ctx.host, 'okane');
  await pressAll(ctx, '出したお金を戻す', '.ok-paid button:not(.ok-ghost)', read, { n: 4, live: () => window.__s?.phase === 'open' && (() => { const b = document.querySelector('.ok-tray button:not(:disabled)'); if (!b) return false; if (!document.querySelector('.ok-paid button:not(.ok-ghost)')) for (let i = 0; i < 6; i++) b.dispatchEvent(new MouseEvent('click', { detail: 0 })); return true; })() });
  // 「払う」: 足りない分だけ出して押し、払えない知らせ（か送り）が1回で出るか
  for (const how of ['mouse', 'touch', 'key']) {
    let r = null;
    for (let i = 0; i < 6 && !r; i++) {
      await waitFor(ctx.host, live, null, 60000);
      await q(ctx.host, () => { if (!document.querySelector('.ok-paid button:not(.ok-ghost)')) document.querySelector('.ok-tray button:not(:disabled)').dispatchEvent(new MouseEvent('click', { detail: 0 })); });
      const at = await q(ctx.host, () => [window.__s.q, window.__sent.length]);
      if (!await pressOnce(ctx, '.ok-pay', how)) continue;
      const b = await q(ctx.host, () => [window.__s.q, window.__sent.length, document.querySelector('.ok-pay').disabled, document.querySelector('.cc-log').textContent]);
      if (at[0] === b[0]) r = { 効いた: b[1] === at[1] + 1 || (b[1] === at[1] && b[2]), b };
    }
    ctx.ok(`払う（${how}）: 1回で効く`, r?.効いた, r);
    await ctx.sleep(1500);
  }
}

async function iromizuPress(ctx) {
  await begin(ctx);
  const live = () => window.__s?.phase === 'open' && !!document.querySelector('.im-pad button:not(:disabled)');
  const read = () => ({ at: `${window.__s.phase}:${window.__s.q}`, v: window.__s.acts[window.__o.me] });
  await pressAll(ctx, '絵の具', '.im-pad button', read, { n: 8, live });
  await ctx.shot(ctx.host, 'iromizu');
  await block(ctx.host, ['ok']);
}

async function jigsawPress(ctx) {
  await begin(ctx);
  await block(ctx.host, ['pass']);
  await pressAll(ctx, 'あきらめる', '.kj-pass', sentOf, { n: 5, live: () => { const b = document.querySelector('.kj-pass'); if (window.__s?.phase !== 'open' || !b) return false; b.disabled = false; return true; } }); // 手を渡さない間は描き直しが来ず、押したあとの押せない形のまま残るので戻す
}

async function matchboPress(ctx) {
  await begin(ctx);
  // 棒を1本選んでから「もとに戻す」を押し、選びが外れるかを見る
  const live = () => {
    if (window.__s?.phase !== 'open') return false;
    if (!document.querySelector('.mb-on.sel')) document.querySelector('.mb-on .mb-hit')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    return !!document.querySelector('.mb-on.sel');
  };
  const read = () => ({ at: `${window.__s.phase}:${window.__s.q}`, v: document.querySelectorAll('.mb-on.sel').length });
  await pressAll(ctx, 'もとに戻す', '.mb-undo', read, { live });
}

async function tataitePress(ctx) {
  await begin(ctx);
  await block(ctx.host, ['hand']);
  await pressAll(ctx, 'じゃんけんの手', '.tt-hand', sentOf, { n: 6, hold: 230, live: () => window.__s?.phase === 'pick' && !!document.querySelector('.tt-hand:not(:disabled)') });
}

async function keibaPress(ctx) {
  const { host, ok } = ctx;
  await begin(ctx);
  await waitFor(host, () => window.__s?.phase === 'tip' && !!document.querySelector('.kba-say:not(:disabled)'), null, 20000);
  await pressOnce(ctx, '.kba-say', 'mouse');
  ok('おすすめ: 1回押すと1回だけ送る', await q(host, () => window.__s.tips[window.__o.me] !== null && window.__sent.filter((m) => m.t === 'tip').length === 1));
  await waitFor(host, () => window.__s?.phase === 'bet', null, 20000);
  // CPU が決めるまでの間に、＋と−を押す
  let n = 0, hit = 0, cpuLeft = 0;
  const read = () => Number(document.querySelector('.kba-amt').textContent);
  for (let i = 0; i < 40 && await q(host, () => window.__s.phase === 'bet' && window.__s.bets.some((b, p) => b === null && p !== window.__o.me)); i++) {
    cpuLeft++;
    const a = await q(host, read);
    const plus = i % 4 < 2;
    if (!await pressOnce(ctx, plus ? '.kba-pm[aria-label="1番に賭ける"]' : '.kba-pm[aria-label="1番を減らす"]', i % 3 === 0 ? 'touch' : 'mouse')) continue;
    n++;
    if (Math.abs(await q(host, read) - a) === 10) hit++;
  }
  ok('＋と−: CPU が考えている間も、1回押すと1回だけ効く', n >= 8 && hit === n, { 押した: n, 効いた: hit });
  console.log(`      押した ${n}・効いた ${hit}`);
  await pressOnce(ctx, '.kba-step', 'mouse');
  await ctx.shot(host, 'keiba');
  await pressOnce(ctx, '.kba-pm[aria-label="2番に賭ける"]', 'key');
  await pressOnce(ctx, '.kba-go', 'mouse');
  ok('これで決まり: 1回で送る', await q(host, () => window.__sent.filter((m) => m.t === 'bet').length === 1 && (window.__s.phase !== 'bet' || window.__s.bets[window.__o.me] !== null)));
}

async function yachtPress(ctx) {
  const { host, ok } = ctx;
  await begin(ctx);
  await block(host, ['roll', 'score']);
  await waitFor(host, () => !!document.querySelector('.yt-box .btn:not(:disabled)'), null, 10000);
  const busy = () => q(host, () => window.__s.pl.filter((x, p) => p !== window.__o.me && window.__G.canAct(window.__s, p)).length);
  const round = () => q(host, () => window.__s.round);
  const count = { 振る: [0, 0], 残す: [0, 0], 点: [0, 0] };
  const one = async (name, sel, read, how) => {
    const a = await q(host, read);
    if (!await pressOnce(ctx, sel, how)) return;
    const b = await q(host, read);
    count[name][0]++;
    if (Math.abs(b - a) === 1) count[name][1]++;
  };
  const sent = () => window.__sent.length;
  let busyN = 0;
  // ほかの7人が振っている間に押す。回ごとに、振る → 残す → 点 の順
  for (let r = 0; r < 3 && ctx.timeLeft() > 20000; r++) {
    const r0 = await round();
    for (let i = 0; i < 5; i++) { busyN += (await busy()) > 0; await one('振る', '.yt-box .btn', sent, ['mouse', 'mouse', 'touch', 'mouse', 'key'][i]); }
    await block(host, ['score']);
    await pressOnce(ctx, '.yt-box .btn', 'mouse');
    await block(host, ['roll', 'score']);
    for (let i = 0; i < 6; i++) { busyN += (await busy()) > 0; await one('残す', '.yt-die', () => document.querySelectorAll('.yt-die.kept').length, ['mouse', 'mouse', 'touch', 'touch', 'mouse', 'key'][i]); }
    for (let i = 0; i < 5; i++) { busyN += (await busy()) > 0; await one('点', '.yt-pick:not(.zero)', sent, 'mouse'); }
    if (r === 0) {
      await ctx.shot(host, 'yacht');
      // 残した箱・列と入れ替えた列が、いまの局面と同じ字か（はじめから描いた物と比べる）
      const [now, fresh] = await q(host, () => {
        const text = (e) => /* 🤖 は main.js が描いたあとで顔の絵に替える */ [...e.querySelectorAll('.yt-head, .yt-box .btn, th, td')].map((x) => x.innerText?.replace(/🤖/g, '').replace(/\s+/g, ' ').trim() ?? '');
        const now = text(document.querySelector('#board'));
        const tmp = document.createElement('div');
        document.body.append(tmp);
        window.__G.render(tmp, window.__s, window.__o);
        const fresh = text(tmp);
        tmp.remove();
        return [now, fresh];
      });
      ok('残した箱のまま描いた画面が、はじめから描いたものと同じ字', now.length > 50 && now.join('|') === fresh.join('|'), now.map((x, i) => [i, x, fresh[i]]).filter(([, a, b]) => a !== b));
    }
    await block(host, []);
    await pressOnce(ctx, '.yt-pick:not(.zero)', 'mouse');
    await block(host, ['roll', 'score']);
    if (!await waitFor(host, (r0) => window.__s.round > r0, r0, 30000)) break;
    await ctx.sleep(200);
  }
  ok('振る・残すサイコロ・点: ほかの人が動いている間も、1回押すと1回だけ効く', Object.values(count).every(([n, h]) => n >= 10 && n === h) && busyN >= 10, { count, busyN });
  console.log('      ' + JSON.stringify({ count, busyN }));
}

async function iromizuTwo(ctx) {
  const { host, guests: [g], ok } = ctx;
  await begin(ctx);
  const out = [];
  for (let r = 0; r < 2; r++) {
    for (const p of [host, g]) await waitFor(p, (r) => window.__s?.phase === 'open' && window.__s.q === r && !!document.querySelector('.im-pad button:not(:disabled)'), r, 60000);
    // どちらも 0.3〜0.65秒おきに10秒。押した瞬間（pointerdown）と、直す前の形でも効くよう click（押した回として数えるのは手が送られたときだけ）
    const run = (p) => q(p, async () => {
      let n = 0, back = 0, was = 0;
      const drops = () => { const l = document.querySelector('.im-glass.mine')?.parentElement.querySelector('.im-label')?.textContent ?? ''; return (l.match(/\d+/g) ?? []).reduce((a, v) => a + Number(v), 0); };
      const t0 = performance.now();
      const eye = setInterval(() => { const d = drops(); if (d < was) back++; was = d; }, 15);
      while (performance.now() - t0 < 10000) {
        await new Promise((r) => setTimeout(r, 300 + Math.random() * 350));
        const bs = document.querySelectorAll('.im-pad button');
        const b = bs[n % 3];
        if (!b || b.disabled) continue;
        const sent = window.__sent.length;
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
        if (window.__sent.length === sent) b.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
        if (window.__sent.length > sent) n++;
      }
      clearInterval(eye);
      return { n, back };
    });
    const [h, u] = await Promise.all([run(host), run(g)]);
    await ctx.sleep(2500);
    const got = await q(host, () => window.__s.acts.slice());
    const [hp, gp] = [await q(host, () => window.__o.me), await q(g, () => window.__o.me)];
    out.push({ ホスト: [h.n, got[hp]], ゲスト: [u.n, got[gp]], ゲストの滴が減って見えた回数: u.back });
    if (r === 0) await ctx.shot(g, 'iromizu-two');
    for (const p of [host, g]) await q(p, () => { const b = [...document.querySelectorAll('.cc-actions .btn')].find((x) => x.textContent === 'これで決定'); b.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })); });
    ok(`${r + 1}問目: 「これで決定」が2人とも届く`, await waitFor(host, () => window.__s.phase === 'shown' || window.__s.done.every(Boolean), null, 20000));
  }
  console.log('      ' + JSON.stringify(out));
  ok('2人が同時に押しても、押した滴が全部ホストの局面に入る', out.every((x) => x.ホスト[0] === x.ホスト[1] && x.ゲスト[0] === x.ゲスト[1] && x.ゲスト[0] >= 12), out);
  ok('ゲストの滴が減って見えない', out.every((x) => x.ゲストの滴が減って見えた回数 === 0), out);
}

async function iromizuReload(ctx) {
  const { host, guests: [g], ok } = ctx;
  await begin(ctx);
  const ready = () => window.__s?.phase === 'open' && !!document.querySelector('.im-pad button:not(:disabled)');
  await waitFor(g, ready, null, 60000);
  const me = await q(g, () => window.__o.me);
  const tap = (sel, i = 0) => q(g, ([sel, i]) => document.querySelectorAll(sel)[i].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })), [sel, i]);
  const label = () => q(g, () => document.querySelector('.im-glass.mine')?.parentElement.querySelector('.im-label')?.textContent ?? [...document.querySelectorAll('.im-label')].map((e) => e.textContent).join('|'));
  for (const c of [0, 1, 1]) { await tap('.im-pad button', c); await ctx.sleep(250); }
  await ctx.sleep(1200);
  await g.reload();
  await waitFor(g, () => !!document.querySelector('.im-pad button:not(:disabled)'), null, 15000);
  const back = await label();
  for (const c of [2, 1]) { await tap('.im-pad button', c); await ctx.sleep(300); }
  await ctx.sleep(1500);
  const host1 = await q(host, (me) => [window.__s.ops[me], window.__s.mix[me]], me);
  ok('読み込み直しても、前の滴が残り、続きの滴も入る', back.includes('赤1') && back.includes('黄2') && JSON.stringify(host1) === '[[0,1,1,2,1],[1,3,1,0]]', { back, host1 });
  await tap('.cc-actions .btn', 0);
  await tap('.im-pad button', 3);
  await ctx.sleep(1500);
  const host2 = await q(host, (me) => window.__s.mix[me], me);
  ok('「水を捨てて最初から」のすぐあとの滴も入る', JSON.stringify(host2) === '[0,0,0,1]', host2);
  await ctx.shot(g, 'iromizu-reload');
}

async function tokeiHold(ctx) {
  const { host, ok, sleep } = ctx;
  await begin(ctx);
  const at = (h, deg, r) => ({ x: h.x + Math.sin(deg * Math.PI / 180) * h.w / 200 * r, y: h.y - Math.cos(deg * Math.PI / 180) * h.w / 200 * r });
  const rect = () => q(host, () => { const r = document.querySelector('.tk-clock').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
  const turn = (g) => q(host, (g) => { const e = document.querySelector(g); return Number(/rotate\(([-\d.]+)\)/.exec(e.getAttribute('transform'))[1]); }, g);
  let done = null;
  for (let i = 0; i < 4 && !done && ctx.timeLeft() > 0; i++) {
    await waitFor(host, (i) => window.__s?.phase === 'open' && window.__s.q >= i && window.__s.solved.every((v) => v === null), i, 60000);
    const Q = await q(host, () => ({ q: window.__s.q, ...window.__s.qs[window.__s.q] }));
    await host.evaluate(() => document.querySelector('.tk-clock').scrollIntoView({ block: 'center', behavior: 'instant' }));
    let r = await rect();
    const drag = async (g, tip, to) => {
      const a = at(r, await turn(g), tip), b = at(r, to, 80);
      await host.mouse.move(a.x, a.y); await host.mouse.down();
      for (let k = 1; k <= 6; k++) await host.mouse.move(a.x + (b.x - a.x) * k / 6, a.y + (b.y - a.y) * k / 6);
    };
    await drag('.tk-hour', 46, (Q.h % 12) * 30);
    await host.mouse.up();
    // 長い針を、正しい所と違う所でつまんだまま、だれかが合わせるのを待つ
    const off = Q.m * 6 === 180 ? 0 : 180;
    await drag('.tk-min', 84, off);
    if (!await q(host, () => window.__s.solved.every((v) => v === null)) || !await waitFor(host, () => window.__s.solved.some((v) => v !== null), null, 12000)) { await host.mouse.up(); continue; }
    await sleep(150);
    await ctx.shot(host, 'tokei-hold');
    const r2 = await rect();
    const b = at(r2, Q.m * 6, 80);
    await host.mouse.move(b.x, b.y, { steps: 5 });
    const now = await turn('.tk-min');
    await host.mouse.up();
    await sleep(150);
    done = { 時計のずれ: r2.y - r.y, 針: now, 正しい向き: Q.m * 6, 合わせた: await q(host, () => window.__s.solved[window.__o.me] !== null), 知らせ: await q(host, () => document.querySelector('.kj-card').textContent.includes('だれかが合わせた')) };
  }
  ok('つまんでいる間にだれかが合わせても、針が付いてきて「あわせた！」になる', done && done.針 === done.正しい向き && done.合わせた, done);
  ok('だれかが合わせた知らせが出て、時計の場所は変わらない', done && done.知らせ && Math.abs(done.時計のずれ) < 0.5, done);
  console.log('      ' + JSON.stringify(done));
}

// 15パズル: 札に指を置いたまま、ほかの人がそろえるのを待ち、そのまま動かす
async function slideHold(ctx) {
  const { host, ok, sleep } = ctx;
  const g = ctx.guests[0];
  await begin(ctx);
  await waitFor(host, () => window.__s?.phase === 'open' && document.querySelector('.sl-grid.live'), null, 30000);
  await waitFor(g, () => window.__s?.phase === 'open' && window.__o?.canMove, null, 30000);
  await host.evaluate(() => document.querySelector('.sl-grid').scrollIntoView({ block: 'center', behavior: 'instant' }));
  // 空きマスのとなりの札と、なでる向き
  const spot = await q(host, () => {
    const T = [...document.querySelectorAll('.sl-tile')], n = Math.sqrt(T.length), z = T.findIndex((e) => e.classList.contains('blank'));
    const c = z % n, i = c > 0 ? z - 1 : z + 1, r = T[i].getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, dx: c > 0 ? 1 : -1, w: r.width, top: document.querySelector('.sl-grid').getBoundingClientRect().top };
  });
  const count = () => q(host, () => /動かした回数 (\d+)/.exec(document.querySelector('.cc-log').textContent)?.[1]);
  await host.mouse.move(spot.x, spot.y); await host.mouse.down();
  await q(g, async () => {
    const m = await import(new URL('js/games/slide.js', location.href).href);
    const s = window.__s, x = s.qs[s.q];
    window.__o.onMove({ t: 'done', q: s.q, seq: m.undoOf(s.size, x.path, x.board.filter((v) => v === 0).length), ms: 5000 });
  });
  const got = await waitFor(host, () => window.__s.solved.some((v) => v !== null), null, 15000);
  await sleep(200);
  const top = await q(host, () => document.querySelector('.sl-grid').getBoundingClientRect().top);
  const text = await q(host, () => document.querySelector('.kj-card').textContent);
  const before = await count();
  await host.mouse.move(spot.x + spot.dx * spot.w * 0.8, spot.y, { steps: 5 }); await host.mouse.up();
  await sleep(150);
  const v = { そろえた: !!got, 前: before, 後: await count(), 盤のずれ: top - spot.top, 帯: text.includes('だれかがそろえた') };
  await ctx.shot(host, 'slide-hold');
  ok('札に指を置いている間にほかの人がそろえても、そのまま動かせる', v.そろえた && v.前 === '0' && v.後 === '1', v);
  ok('だれかがそろえた知らせが出て、盤の場所は変わらない', v.帯 && Math.abs(v.盤のずれ) < 0.5, v);
  console.log('      ' + JSON.stringify(v));
}

// ナンプレ 6×6: 太い線の段の数字も、ほかの段と同じ高さ（マスのまんなか）に出る
async function npShape(ctx) {
  const { host, ok } = ctx;
  await begin(ctx);
  await waitFor(host, () => window.__s?.phase === 'open' && document.querySelectorAll('.np-cell').length === 36, null, 20000);
  const v = await q(host, () => [...document.querySelectorAll('.np-cell')].filter((c) => c.textContent.trim()).map((c) => {
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT), r = document.createRange();
    r.selectNodeContents(w.nextNode()); const a = r.getBoundingClientRect(), b = c.getBoundingClientRect();
    return { bb: c.classList.contains('bb'), off: Math.round(((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) * 10) / 10 };
  }));
  await ctx.shot(host, 'np-shape');
  const big = Math.max(...v.map((x) => Math.abs(x.off)));
  ok('太い線の段も、数字がマスのまんなかにある', v.some((x) => x.bb) && big <= 3, v);
  console.log('      いちばん大きいずれ ' + big + 'px');
}

async function numtouchLock(ctx) {
  const { host, ok, sleep } = ctx;
  await begin(ctx);
  await waitFor(host, () => window.__s?.phase === 'open', null, 20000);
  // まちがいの1秒が切れるたびにまたまちがえて、CPU が押し終える瞬間に重ねる
  const v = await q(host, async () => {
    const lit = () => document.querySelector('.nt-grid').classList.contains('lock');
    while (window.__s.phase === 'open' && window.__s.solved.every((x) => x === null)) {
      if (!lit()) document.querySelector('.nt-cell[data-v="9"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 10));
    }
    const at = lit();
    await new Promise((r) => setTimeout(r, 1300));
    return { 重なった: at, 後: lit(), 文: document.querySelector('.cc-log').textContent, 場面: window.__s.phase };
  });
  ok('まちがいの1秒の間にだれかが押し終えても、1秒たつと「まちがい！」が消える', v.重なった && !v.後 && !v.文.includes('まちがい') && v.場面 === 'open', v);
  await sleep(10);
}

async function nanpureWatch(ctx) {
  const { host, ok, sleep } = ctx;
  await begin(ctx);
  await waitFor(host, () => window.__s?.phase === 'open' && !!document.querySelector('.np-pad'), null, 20000);
  const w = await ctx.join('見る人');
  await grabState(w, ctx.game);
  await sleep(1500);
  const fill = () => q(host, () => {
    const s = window.__s, G = [...document.querySelectorAll('.np-cell')];
    let n = 0;
    s.answer.forEach((a, i) => { if (!s.puzzle[i] && !G[i].textContent.trim() && n < 3) { G[i].click(); [...document.querySelectorAll('.np-key')].find((b) => b.textContent === String(a) && !b.disabled)?.click(); n++; } });
  });
  await fill();
  await w.selectOption('.game-select select', { label: 'ホスト の画面' });
  await q(w, () => document.activeElement?.blur());
  await sleep(600);
  await fill();
  await sleep(1500);
  const v = await q(w, () => ({ 見ている: window.__o.watching, 文: document.querySelector('.np-grid').parentElement.querySelector('.cc-log').textContent, 札: [...document.querySelectorAll('.cc-opp')].map((e) => e.textContent) }));
  await ctx.shot(w, 'nanpure-watch', { full: true });
  ok('観戦でほかの人の画面を選んでいる間は「観戦中」', v.見ている === true && v.文 === '観戦中', v);
  ok('見ている人の札にも進み具合の％が出る', v.札.some((t) => t.includes('ホスト') && /[1-9]\d*%/.test(t)), v);
  console.log('      ' + JSON.stringify(v));
}

export default kit({
  'okane-press': okanePress, 'iromizu-press': iromizuPress, 'jigsaw-press': jigsawPress, 'matchbo-press': matchboPress, 'tataite-press': tataitePress,
  'keiba-press': keibaPress, 'yacht-press': yachtPress, 'iromizu-two': iromizuTwo, 'iromizu-reload': iromizuReload, 'tokei-hold': tokeiHold, 'slide-hold': slideHold, 'np-shape': npShape, 'numtouch-lock': numtouchLock, 'nanpure-watch': nanpureWatch,
});
