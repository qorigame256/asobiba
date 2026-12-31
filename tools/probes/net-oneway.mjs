// 中継サーバーの2つの入口の間で、片方の向きだけ知らせが届かない不調をまねて、アプリが自分でつなぎ直して抜け出すかを確かめる（2026-12-28。main.js の renewCheck・renewNet）。
// 流し方: node tools/run-checks.mjs tools/probes/net-oneway.mjs [名前…]（tools/probe-kit.mjs の形）
//   ow-join   … 友だちに届かない向き: 名前を入れて入ったあと、何も押さずに待合室へ入れるか
//   ow-peek   … 名前の小窓を開いたまま: 「部屋を作った人の返事を待っています」が、部屋の様子に変わるか
//   ow-host   … 友だちが何度つなぎ直しても同じ入口に当たる: 部屋を作った人の側がつなぎ直して入れるか
//   ow-ready  … 部屋を作った人に届かない向き: 押した「準備OK」が、つなぎ直したあとに届くか
//   ow-reload … 部屋にいる友だちが読み込み直してから届かない: つなぎ直して、変わったゲームが届くか
//   ow-last   … ホームの「↩ さっきの部屋へ」が出るか
//   ow-quiet  … 何も起きていない部屋・1人がいきなり消えた部屋では、つなぎ直さない
//   ow-nobody … ほんとうにだれもいない部屋: つなぎ直しは間をあける・打っている途中の欄が消えない・「入る」でつなぎ直す
// まね方: 読み込む net.js に page.route で何行か足し、つなぎ方ごとに入口の名前（US・IE）を割り当てる（window.__entries の順。最後の名前を使い続ける）。知らせに送り手の入口を載せ、
//   US から IE への知らせだけを受け取った側で捨てる（window.__cutOn の間）。自分の知らせは自分に戻る。本物の不調（2026-12-24 の測り）と同じ形。
//   中継サーバーは2つになったので（2026-12-29）、まねるのは「両方とも同じ向きに届かない」とき。片方だけの不調は net-two-logic.mjs。
import { kit, q, waitFor } from '../probe-kit.mjs';

const G0 = { game: 'tictactoe', args: ['--guests', '0'], max: 150 };
export const checks = Object.fromEntries(['ow-join', 'ow-peek', 'ow-host', 'ow-ready', 'ow-reload', 'ow-last', 'ow-quiet', 'ow-nobody'].map((n) => [n, G0]));
export default kit({ 'ow-join': owJoin, 'ow-peek': owPeek, 'ow-host': owHost, 'ow-ready': owReady, 'ow-reload': owReload, 'ow-last': owLast, 'ow-quiet': owQuiet, 'ow-nobody': owNobody });

const LOBBY = '#board .lobby-game-icon';
async function wire(p, entries, cutOn) {
  p.errs = [];
  p.on('pageerror', (e) => p.errs.push(e.message));
  await p.addInitScript(([entries, cutOn]) => { window.__entries = entries; window.__cutOn = cutOn; window.__conns = []; }, [entries, cutOn]);
  await p.route('**/js/net.js*', async (r) => {
    const res = await r.fetch();
    let t = (await res.text()).replace(/\r\n/g, '\n');
    const put = (a, b) => { if (t.split(a).length !== 2) throw new Error('net.js の差し替える行が1つでない: ' + a); t = t.replace(a, () => b); };
    put('  const topic = TOPIC_PREFIX + code;\n', "  const topic = TOPIC_PREFIX + code;\n  const __e = window.__entries.length > 1 ? window.__entries.shift() : window.__entries[0]; window.__conns.push({ e: __e, at: Date.now() });\n");
    put('if (msg.from === myId) {', "if (msg.from !== myId && window.__cutOn && msg._e === 'US' && __e === 'IE') return; if (msg.from === myId) {");
    put('  onStatus = guard(onStatus);\n', "  onStatus = guard(onStatus);\n  const __c = window.__conns.at(-1), __s = onStatus; onStatus = (x, more) => { __c.up = x === 'ready'; __s(x, more); };\n");
    put('  return {\n    // qos 0', '  for (const { client: c } of links) { const pub = c.publish.bind(c); c.publish = (...a) => { if (!window.__mute) pub(...a); }; }\n  return {\n    // qos 0');
    put('{ ...msg, from: myId, ', '{ ...msg, from: myId, _e: __e, ');
    await r.fulfill({ response: res, body: t });
  });
}
// 部屋を作った人の画面を、入口の仕掛けを入れて読み込み直す
async function armHost({ host, sleep }, entries, cutOn = true) {
  await wire(host, entries, cutOn);
  await host.reload();
  await host.waitForSelector(LOBBY, { timeout: 20000 });
  await sleep(1500);
}
async function openFriend({ host, base }, code, entries, cutOn = true) {
  const c = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
  const p = await c.newPage();
  p.on('dialog', (d) => d.accept().catch(() => {}));
  await wire(p, entries, cutOn);
  await p.goto(`${base}?room=${code}`);
  await p.waitForSelector('#ask-name', { timeout: 20000 });
  return p;
}
async function enter(p, name = 'ともだち') { await p.fill('#ask-name', name); await p.press('#ask-name', 'Enter'); await p.waitForSelector('#screen-play:not([hidden])'); }
const conns = (p) => q(p, () => window.__conns.map((x) => x.e));
const inLobby = async (p, ms) => { const t = Date.now(); const ok = await waitFor(p, (s) => !!document.querySelector(s), LOBBY, ms); return [ok, Date.now() - t]; };
const status = (p) => q(p, () => document.querySelector('#status').innerText.replace(/\s+/g, ' ').trim());
const clean = (ctx, ...pages) => ctx.ok('仕掛けた画面で例外が出ない', pages.every((p) => !p.errs.length), pages.map((p) => p.errs));

async function owJoin(ctx) {
  await armHost(ctx, ['US']);
  const g = await openFriend(ctx, ctx.code, ['IE', 'IE', 'US']);
  await enter(g);
  const [ok, ms] = await inLobby(g, 25000);
  ctx.ok('友だちが何も押さずに待合室へ入れる（25秒まで）', ok, [ms, await status(g), await conns(g)]);
  ctx.ok('つなぎ直しは1回で足りる', (await conns(g)).length === 3, await conns(g));
  clean(ctx, ctx.host, g);
  return { ms, conns: await conns(g) };
}
async function owPeek(ctx) {
  await armHost(ctx, ['US']);
  const g = await openFriend(ctx, ctx.code, ['IE', 'US']);
  const t = Date.now();
  const none = await waitFor(g, () => /返事を待っています/.test(document.querySelector('.room-peek')?.innerText ?? ''), null, 12000);
  ctx.ok('はじめは「部屋を作った人の返事を待っています」（まねができている）', none, await conns(g));
  const ok = await waitFor(g, () => /待合室にいます/.test(document.querySelector('.room-peek')?.innerText ?? ''), null, 15000);
  ctx.ok('つなぎ直して、部屋の様子に変わる', ok, [await q(g, () => document.querySelector('.room-peek')?.innerText), await conns(g)]);
  clean(ctx, ctx.host, g);
  return { ms: Date.now() - t };
}
async function owHost(ctx) {
  await armHost(ctx, ['US', 'IE']);
  const g = await openFriend(ctx, ctx.code, ['IE']);
  await enter(g);
  const [ok, ms] = await inLobby(g, 70000);
  ctx.ok('友だちが同じ入口に当たり続けても、部屋を作った人の側がつなぎ直して入れる（70秒まで）', ok, [ms, await conns(ctx.host), await conns(g)]);
  ctx.ok('部屋を作った人の待合室はそのまま', !!(await ctx.host.$(LOBBY)) && /ともだち/.test(await q(ctx.host, () => document.querySelector('#board').innerText)), await status(ctx.host));
  clean(ctx, ctx.host, g);
  return { ms, host: await conns(ctx.host), guest: await conns(g) };
}
async function owReady(ctx) {
  await armHost(ctx, ['IE'], false);
  const g = await openFriend(ctx, ctx.code, ['US', 'US', 'IE'], false);
  await enter(g);
  ctx.ok('入れた', (await inLobby(g, 15000))[0], await status(g));
  await ctx.sleep(6000); // 友だちの合図（ping）が1回は届いてから切る
  for (const p of [ctx.host, g]) await q(p, () => { window.__cutOn = true; });
  await g.click('#dock button:has-text("準備OK")');
  const t = Date.now();
  await ctx.sleep(2500);
  ctx.ok('押した直後は届いていない（まねができている）', !(await ctx.host.locator('#dock button:has-text("始める")').isEnabled()), null);
  const ok = await waitFor(ctx.host, () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('始める') && !b.disabled), null, 45000);
  ctx.ok('つなぎ直して準備OK が届き、「始める」が押せる（45秒まで）', ok, [await q(ctx.host, () => document.querySelector('#dock').innerText), await conns(g)]);
  const ms = Date.now() - t;
  await ctx.sleep(1000);
  ctx.ok('友だちの画面も準備OK のまま', /準備をやめる/.test(await q(g, () => document.querySelector('#dock').innerText)), await q(g, () => document.querySelector('#dock').innerText));
  clean(ctx, ctx.host, g);
  return { ms, conns: await conns(g) };
}
async function owReload(ctx) {
  await armHost(ctx, ['US'], false);
  const g = await openFriend(ctx, ctx.code, ['US'], false);
  await enter(g);
  ctx.ok('入れた', (await inLobby(g, 15000))[0], await status(g));
  await g.addInitScript(() => { window.__entries = ['IE', 'US']; window.__cutOn = true; });
  await g.reload();
  await g.waitForSelector('#screen-play:not([hidden])', { timeout: 20000 });
  await ctx.sleep(1500);
  await ctx.host.click('button:has-text("ゲームを変える")');
  await ctx.host.locator('.invite-pop .tile[data-id="connect4"]').first().click();
  const t = Date.now();
  const four = () => /四目並べ/.test(document.querySelector('#board .lobby-game')?.innerText ?? '');
  ctx.ok('部屋を作った人の画面はゲームが替わった', await waitFor(ctx.host, four, null, 5000), null);
  await ctx.sleep(1500);
  ctx.ok('友だちにはまだ届いていない（まねができている）', !(await q(g, four)), null);
  const ok = await waitFor(g, four, null, 35000);
  ctx.ok('つなぎ直して、替わったゲームが届く（35秒まで）', ok, [await status(g), await conns(g)]);
  clean(ctx, ctx.host, g);
  return { ms: Date.now() - t, conns: await conns(g) };
}
async function owLast(ctx) {
  await armHost(ctx, ['US'], false);
  const g = await openFriend(ctx, ctx.code, ['US'], false);
  await enter(g);
  ctx.ok('入れた', (await inLobby(g, 15000))[0], await status(g));
  await g.addInitScript(() => { window.__entries = ['IE', 'US']; window.__cutOn = true; });
  await g.goto(ctx.base);
  const t = Date.now();
  const ok = await waitFor(g, () => [...document.querySelectorAll('button')].some((b) => b.offsetParent && b.textContent.includes('さっきの部屋へ')), null, 60000);
  ctx.ok('つなぎ直して「↩ さっきの部屋へ」が出る（60秒まで）', ok, await conns(g));
  ctx.ok('1回目の返事が無い問い合わせのあとに出た（まねができている）', (await conns(g)).length === 2, await conns(g));
  clean(ctx, ctx.host, g);
  return { ms: Date.now() - t };
}
async function owQuiet(ctx) {
  await armHost(ctx, ['IE'], false);
  const a = await openFriend(ctx, ctx.code, ['IE'], false);
  await enter(a, 'あ');
  const b = await openFriend(ctx, ctx.code, ['US'], false);
  await enter(b, 'い');
  ctx.ok('2人とも入れた', (await inLobby(a, 15000))[0] && (await inLobby(b, 15000))[0], null);
  await ctx.sleep(8000);
  await q(b, () => { window.__mute = true; }); // 何も知らせずに消える（画面を閉じると「裏にいる」の知らせが先に出て、ホストが待つ長さが変わる）
  await ctx.sleep(32000);
  ctx.ok('部屋を作った人はつなぎ直さない', (await conns(ctx.host)).length === 1, await conns(ctx.host));
  ctx.ok('残った友だちもつなぎ直さない（小窓と入室の2つだけ）', (await conns(a)).length === 2, await conns(a));
  clean(ctx, ctx.host, a);
}
// 2026-12-29 から、招待のリンクで来た人には待つ画面が出て、「部屋コードを直す」で5つの箱に替わる（UI・UX の42回目の3）
const toBox = async (p) => { await p.click('.wait-fix button', { timeout: 15000 }); return waitFor(p, () => !!document.querySelector('.no-room input'), null, 3000); };
async function owNobody(ctx) {
  const g = await openFriend(ctx, 'QZ' + Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, 'X'), ['IE'], false);
  await enter(g);
  ctx.ok('「部屋コードを直す」で5つの箱が出る', await toBox(g), await status(g));
  await g.click('.no-room input');
  await g.keyboard.type('AB');
  const before = await conns(g);
  await ctx.sleep(24000);
  const now = await q(g, () => ({ text: [...document.querySelectorAll('.no-room .code-boxes span')].map((x) => x.textContent).join(''), focus: document.activeElement === document.querySelector('.no-room input') }));
  ctx.ok('待っている間もつなぎ直している', (await conns(g)).length > before.length, [before, await conns(g)]);
  ctx.ok('打ちかけの字とカーソルが残る', now.text === 'AB' && now.focus, now);
  const at = await q(g, () => window.__conns.slice(1).map((x) => x.at)); // 0 は名前の小窓
  const gaps = at.slice(1).map((x, i) => x - at[i]).slice(1); // はじめの1つは、返事を待つ長さ
  ctx.ok('2回目からは9秒より長くあける', gaps.every((x) => x > 9000), gaps);
  const p = await openFriend(ctx, 'QY' + Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, 'X'), ['IE'], false);
  await enter(p);
  await toBox(p);
  ctx.ok('自動の1回目のつなぎ直しが済む', await waitFor(p, () => window.__conns.length >= 3 && window.__conns.at(-1).up, null, 15000), await conns(p)); // 済んでから押す（途中で押しても重ねてはつながない。次の自動は10秒あと）
  const n = (await conns(p)).length;
  await p.click('.no-room button[type=submit]');
  await ctx.sleep(1000);
  ctx.ok('「入る」を押すと、すぐつなぎ直す', (await conns(p)).length === n + 1, [n, await conns(p)]);
  clean(ctx, g, p);
  return { gaps };
}
