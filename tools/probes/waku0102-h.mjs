// 前の点検で見きれなかった組み合わせを、画面に出さないブラウザの部屋で確かめる台本（2027-01-02。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/waku0102-h.mjs [名前 …]（環境変数 APP=<フォルダ> で見せる app/ を、H_OUT=<フォルダ> で絵の置き場所を替える）
//   yami-ten・yami-yoko … 闇鍋（人3人と CPU 7人・においをかぐ・あーん）: かいだあとの画面と、あーんの相手を選ぶ画面で、名前の札・鍋・ボタン・結果の字がはみ出さない・重ならない
//                 （縦は2つの大きさ、yoko は始めから横向き。どちらも字の大きさ2つ。横向きでは、鍋の下の端とボタンが一緒に見える）
//   kabe-ffw2・kabe-ffw4 … かべ置きレースの「自分だけの門」ありで、途中から観戦に入った人の早送り（2人・4人）: 1手ずつの盤が部屋の局面と同じ・門と壁の数・終わったあとの局面と残りの数
//   shogi-ffw   … 王手将棋で同じ早送りと、形勢の帯（向き・言葉・はみ出し）。もう一回で先手と後手が入れ替わった対局でも
//   billi-sit9・billi-sit8 … ビリヤード（ナインボールの3人・エイトボールの2人）: 玉が転がっている最中に空いた席へ入った人の画面で、転がりが続く・玉の位置がほかの人の画面とそろう・
//                 止まるまで結果と番を出さない・止まったら打てて、二重に転がらない
//   kaijo-sit・kaijo-late … 爆弾解除の「時間をうばう」で、ねらう相手を決めている最中に席へ入った人: 押せる・相手が決まって、うばった分が2つの画面に出る（late は、押さずに時間が過ぎたとき）
//   qr-many     … 招待の QR の全画面を、人が6人・10人（名前は10文字）の部屋で: 人の札・部屋コード・QR が画面に収まる・出入りで札と人数が変わる・暗い色の組・横向き・閉じ方5つ
//   press-yami・press-kaijo・press-billi … 押している間に、ほかの人の手が届いて描き直されても、離したときに効く（闇鍋のボタン・爆弾解除の相手と線・ビリヤードの引いて打つ）
import fs from 'node:fs';
import path from 'node:path';
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { ownerMark, ruleEvals } from '../play-common.mjs';

const app = process.env.APP ? ['--app', process.env.APP] : [];
const g = (n, ...r) => [...app, '--guests', String(n), ...r.flatMap((v) => ['--rule', v])], cpus = (n) => ['--cpus', String(n)];
export const checks = {
  'yami-ten': { game: 'yaminabe', args: [...g(0, 'nioi=on', 'aan=on', 'rounds=3'), ...cpus(6)], max: 110 },
  'yami-yoko': { game: 'yaminabe', args: [...g(0, 'nioi=on', 'aan=on', 'rounds=3'), ...cpus(6), '--size', '734x342'], max: 110 },
};
const low = (game, max = 110) => ({ game, args: [...app, '--guests', '0', '--no-start'], max }); // 部屋は下の lab が自分で作る
Object.assign(checks, { 'billi-sit9': low('billiards'), 'billi-sit8': low('billiards'), 'qr-many': low('daifugo'), 'press-yami': low('yaminabe'), 'press-kaijo': low('kaijo'), 'press-billi': low('billiards'), 'kaijo-sit': low('kaijo'), 'kaijo-late': low('kaijo') });
Object.assign(checks, { 'kabe-ffw2': low('kabe'), 'kabe-ffw4': low('kabe'), 'shogi-ffw': low('shogi') });
export default kit({ 'yami-ten': yamiTen, 'yami-yoko': yamiTen, 'kabe-ffw2': kabeFfw, 'kabe-ffw4': kabeFfw, 'shogi-ffw': shogiFfw, 'billi-sit9': billiSit, 'billi-sit8': billiSit, 'qr-many': qrMany, 'press-yami': pressYami, 'press-kaijo': pressKaijo, 'press-billi': pressBilli, 'kaijo-sit': kaijoSit, 'kaijo-late': kaijoSit });

/* ---------- 部品 ---------- */
const OUT = path.resolve(process.env.H_OUT ?? 'tools/out/waku0102/H');
fs.mkdirSync(OUT, { recursive: true });
const snap = (p, name, sel) => (sel ? p.locator(sel).first().screenshot({ path: path.join(OUT, `${name}.png`) }) : p.screenshot({ path: path.join(OUT, `${name}.png`) }));
const say = (x) => console.log('      （書き留め）' + (typeof x === 'string' ? x : JSON.stringify(x)));
const LONG = ['あいうえおかきくけこ', 'さくらもちだいすき子', 'ＷＷＷＷＷＷＷＷＷＷ', 'まっくらなべのおうさま', 'きのこたけのこ合戦場', 'しんやのラーメン部長', 'ねむたいペンギン隊長', 'とおくのまちのうさぎ', 'ふたごのシロクマ兄弟', 'ぽかぽかおふとん同盟'].map((x) => [...x].slice(0, 10).join(''));
// 見えている字の、画面の外・切れ・ボタンからのはみ出し・重なりを書き出す（root の中だけ）
const layout = (p, root = '#screen-play') => q(p, (rootSel) => {
  const root = document.querySelector(rootSel), W = innerWidth, out = [], L = [];
  const cls = (e) => { const c = String(e?.className?.baseVal ?? e?.className ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.'); return c || `${String(e.parentElement?.className ?? '').split(' ')[0]}>${e.tagName.toLowerCase()}`; };
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = n.nodeValue.replace(/\s+/g, ' ').trim(), e = n.parentElement;
    if (!t || !/[\p{L}\p{N}]/u.test(t) || e.closest('script,style,title,desc,option,details:not([open]) > :not(summary)') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r0 = document.createRange(); r0.selectNodeContents(n);
    const rs = [...r0.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    if (!rs.length) continue;
    const x = { e, t, l: Math.min(...rs.map((r) => r.left)), r: Math.max(...rs.map((r) => r.right)), a: Math.min(...rs.map((r) => r.top)), b: Math.max(...rs.map((r) => r.bottom)), rs, fixed: false, gone: false };
    for (let a = e; a && a !== document.body; a = a.parentElement) {
      const c = getComputedStyle(a), b = a.getBoundingClientRect();
      if (/fixed|sticky/.test(c.position)) x.fixed = true;
      if (/hidden|clip|auto|scroll/.test(c.overflowX + c.overflowY) && !x.cut) {
        if (/auto|scroll/.test(c.overflowX)) { x.cut = true; if (x.r <= b.left + 1 || x.l >= b.right - 1) { x.gone = true; break; } continue; } // 横に送って見る段は、端で切れてよい
        if (x.r <= b.left + 1 || x.l >= b.right - 1 || x.b <= b.top + 1 || x.a >= b.bottom - 1) { x.gone = true; break; }
        if (x.r > b.right + 1.5 || x.l < b.left - 1.5 || x.b > b.bottom + 3 || x.a < b.top - 3) { x.cut = true; out.push(`${c.textOverflow === 'ellipsis' ? '…で切れる' : '切れる'}｜${cls(e)}｜${t.slice(0, 20)}｜右${Math.round(x.r - b.right)} 下${Math.round(x.b - b.bottom)}`); }
      }
    }
    if (x.gone) continue;
    for (let a = e; a && a !== document.body; a = a.parentElement) if (/hidden|clip|auto|scroll/.test(getComputedStyle(a).overflowX)) { const b = a.getBoundingClientRect(); x.rs = x.rs.map((r) => ({ left: Math.max(r.left, b.left), right: Math.min(r.right, b.right), top: r.top, bottom: r.bottom, width: Math.min(r.right, b.right) - Math.max(r.left, b.left), height: r.height })).filter((r) => r.width > 1); } // 重なりは、見えている所だけで
    if (!x.cut && (x.r > W + 1 || x.l < -1)) out.push(`画面の外｜${cls(e)}｜${t.slice(0, 20)}｜右${Math.round(x.r - W)} 左${Math.round(-x.l)}`);
    const btn = e.closest('button,.btn');
    if (btn && !x.cut) { const b = btn.getBoundingClientRect(); if (x.r > b.right + 1.5 || x.l < b.left - 1.5 || x.b > b.bottom + 3 || x.a < b.top - 3) out.push(`ボタンからはみ出る｜${cls(btn)}｜${t.slice(0, 20)}｜右${Math.round(x.r - b.right)} 下${Math.round(x.b - b.bottom)}`); }
    L.push(x);
  }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j];
    if (a.fixed !== b.fixed || a.e === b.e) continue;
    for (const r of a.rs) for (const s of b.rs) { const x = Math.min(r.right, s.right) - Math.max(r.left, s.left), y = Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top); if (x > 2 && y > 3 && x * y > Math.min(r.width * r.height, s.width * s.height) * 0.3) out.push(`字が重なる｜${cls(a.e)}「${a.t.slice(0, 14)}」と${cls(b.e)}「${b.t.slice(0, 14)}」｜${Math.round(x)}x${Math.round(y)}`); }
  }
  if (document.documentElement.scrollWidth > W + 1) out.push(`横に動く｜${document.documentElement.scrollWidth - W}px`);
  return [...new Set(out)];
}, root);
const bad = (list) => list.filter((x) => !x.startsWith('…で切れる'));
const big = (p, on) => q(p, (on) => document.documentElement.classList.toggle('big-text', on), on);
// ゲームの進行（ホストが時間を計る referee）を、止めたい場面で止める。HOLD が局面を見て真なら進めない
const holdReferee = (host, hold) => q(host, (f) => { const G = window.__G, r = G.referee; window.__holdOn = true; const test = new Function('s', `return (${f})(s)`); G.referee = function (s) { return window.__holdOn && test(s) ? null : r.call(this, s); }; }, hold.toString());

// 人を好きなだけ、好きな画面の大きさと時に入れられる部屋。中継サーバーの代わり（同じブラウザの入れ物の画面どうしに BroadcastChannel で配る）を使い、公開の中継サーバーには部屋を作らない
const FAKE_MQTT = `window.mqtt = { connect() {
  const ls = {}, bc = new BroadcastChannel('h-mqtt'); let topic = null, open = true;
  const emit = (e, ...a) => (ls[e] || []).forEach((f) => f(...a));
  const c = { on(e, f) { (ls[e] = ls[e] || []).push(f); return c; }, subscribe(t, o, cb) { topic = t; setTimeout(() => cb && cb(null), 5); },
    publish(t, p) { if (!open) return; bc.postMessage([t, p]); setTimeout(() => { if (open && t === topic) emit('message', t, p); }, 15); }, end() { open = false; bc.close(); }, stream: { destroy() {} } };
  bc.onmessage = (e) => { if (open && e.data[0] === topic) emit('message', e.data[0], e.data[1]); };
  setTimeout(() => emit('connect'), 10); return c; } };`;
async function lab(ctx, id, { rules = [], cpus: nCpu = 0, name = LONG[0], size = [390, 844], ls = {}, peek = null } = {}) {
  const { ownerKey, storeKey } = ownerMark();
  const box = await ctx.host.context().browser().newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, locale: 'ja-JP', reducedMotion: 'no-preference' });
  await box.route(/mqtt(\.min)?\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_MQTT }));
  if (peek) await box.route(`**/js/games/${id}.js`, async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, body: `${await a.text()}\n${peek}` }); }); // 中の様子を出す1行を足す
  const open = async (who) => { const p = await box.newPage(); p.setDefaultTimeout(12000); ctx.watchErr(who, p); return p; };
  const host = await open(name);
  await host.goto(ctx.base);
  await q(host, ([k, v, ls]) => { localStorage.setItem(k, v); for (const [a, b] of Object.entries(ls)) localStorage.setItem(a, b); }, [storeKey, ownerKey, ls]);
  await host.goto(ctx.base);
  await host.click(`.game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`);
  await host.click('button:has-text("部屋を作る")');
  await host.fill('#ask-name', name);
  await host.press('#ask-name', 'Enter');
  await host.waitForSelector('#dock button:has-text("始める")');
  for (const r of ruleEvals(id, rules)) await q(host, r.eval);
  for (let i = 0; i < nCpu; i++) await host.click('[data-keep="cpu-plus"]');
  await grabState(host, id);
  const code = new URL(host.url()).searchParams.get('room');
  // もう1人（覚えはそのタブだけの物に替えるので、別の端末と同じ）。before = 名前を入れてから部屋に入るまでの間に、その画面へ入れる仕掛け
  const enter = async (who, { size: s2 = size, before = null, arg = null } = {}) => {
    const p = await open(who);
    await p.setViewportSize({ width: s2[0], height: s2[1] });
    await p.addInitScript((ls) => { const m = new Map(Object.entries(ls)); const st = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; Object.defineProperty(window, 'localStorage', { value: st }); }, ls);
    await p.goto(`${ctx.base}?room=${code}`);
    await p.fill('#ask-name', who);
    await grabState(p, id);
    if (before) await q(p, before, arg);
    await p.press('#ask-name', 'Enter');
    await p.waitForSelector('#screen-play:not([hidden])');
    return p;
  };
  const ready = async (p) => { await p.locator('#dock button:has-text("準備OK")').click({ timeout: 8000 }); };
  const start = async (pages) => {
    await host.click('#dock button:has-text("始める"):not([disabled])');
    ctx.ok('前提: 始まる', (await Promise.all([host, ...pages].map((p) => waitFor(p, () => !!window.__s && !!window.__o, null, 15000)))).every(Boolean));
  };
  return { box, host, code, enter, ready, start };
}
// 部屋を出る（左上の戻る → 小窓の「出る」）
async function leaveRoom(p) {
  await q(p, () => document.getElementById('btn-leave').click());
  await p.waitForSelector('.leave-pop button');
  await p.waitForTimeout(250);
  await q(p, () => [...document.querySelectorAll('.leave-pop button')].find((x) => /出る/.test(x.textContent))?.click());
}
// 部屋を作った人の画面の CPU の予約（main.js の scheduleCpu の fire）を、__cpuHold の間は走らせない（unverified-1226-u2 の armCpu と同じ）
const holdCpu = (host) => q(host, () => {
  const st = window.setTimeout;
  window.__cpuHold = true; window.__cpuHeld = [];
  window.setTimeout = function (fn, ms, ...a) {
    if (typeof fn !== 'function' || !/cpuKeys\[p\]/.test(Function.prototype.toString.call(fn))) return st.call(window, fn, ms, ...a);
    return st.call(window, () => { if (window.__cpuHold) window.__cpuHeld.push(fn); else fn(); }, ms);
  };
  window.__cpuGo = () => { const fs = window.__cpuHeld.splice(0); window.__cpuHold = false; for (const f of fs) f(); return fs.length; };
});
const boardTop = (p) => q(p, () => [Math.round(document.getElementById('board').getBoundingClientRect().top), Math.round(document.getElementById('board').getBoundingClientRect().bottom), innerHeight]); // 盤の上の端・下の端・画面の高さ
const sitBtn = (p) => p.locator('#controls button', { hasText: 'の代わりに入る' });
const stateOf = (p) => q(p, () => JSON.stringify(window.__s));
const same = async (a, b, ms = 6000) => { const t = Date.now(); for (;;) { const [x, y] = [await stateOf(a), await stateOf(b)]; if (x === y && x) return true; if (Date.now() - t > ms) return false; await a.waitForTimeout(120); } };
const movesOf = (p, code) => q(p, (code) => JSON.parse(sessionStorage.getItem('bg2-room-' + code)).moves, code);
// 番の人の画面から1手打つ。pick(s, G, rules) が手を返す関数（文字にして渡す）
const play1 = async (pages, pick, arg = null) => {
  for (const p of pages) {
    const r = await q(p, ([f, arg]) => {
      const s = window.__s, o = window.__o, G = window.__G;
      if (!s || !o?.canMove || o.watching || G.result(s)) return null;
      const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
      const m = new Function('s', 'G', 'rules', 'arg', `return (${f})(s, G, rules, arg)`)(s, G, rules, arg);
      if (m === null || m === undefined) return null;
      o.onMove(m);
      return JSON.stringify(m);
    }, [pick.toString(), arg]);
    if (r) return r;
  }
  return null;
};

/* ---------- 1 闇鍋 ---------- */
async function yamiTen(ctx) {
  const { host, ok, sleep } = ctx;
  const a = await ctx.join(LONG[0]), b = await ctx.join(LONG[1]);
  await waitFor(host, (L) => L.every((x) => document.querySelector('#board').textContent.includes(x)), LONG.slice(0, 2), 8000);
  const pages = [host, a, b];
  for (const p of pages) {
    await grabState(p, 'yaminabe');
    // ほかの席の名前も全部10文字にする（人が10人のときと同じ長さ）
    await q(p, (L) => { const G = window.__G, r = G.render; G.render = function (root, s, o) { return r.call(this, root, s, { ...o, names: o.names.map((n, i) => (i === o.me ? n : L[i])) }); }; }, LONG);
  }
  await holdReferee(host, (s) => s.phase === 'eat');
  await startGame(ctx);
  ok('前提: 10人で始まる', await waitFor(host, () => window.__s?.n === 10, null, 15000), await q(host, () => window.__s?.n));
  ok('前提: もう1口かの場面になる', (await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'eat', null, 45000)))).every(Boolean));
  const live = [];
  for (const p of pages) if (await q(p, () => window.__s.out[window.__o.me] === null)) live.push(p);
  ok('前提: かげる人がいる', live.length > 0);
  const nose = live[0], see = pages.find((p) => p !== nose);
  await sleep(4500); // CPU が決めるまで
  await nose.locator('.ynb-nose').click();
  ok('1 かぐと、もう1口のボタンに結果が出る', await waitFor(nose, () => !!document.querySelector('.ynb-more.smelt small')?.textContent.includes('👃'), null, 6000));
  ok('2 かいだ印がほかの人の画面の札に出る', await waitFor(see, () => document.querySelectorAll('.cc-opps [title="においをかいだ"]').length > 0, null, 6000));
  const yoko = process.env.PROBE_CHECK === 'yami-yoko', all = {};
  const see1 = async (who, tag, p, bigger) => {
    await big(p, bigger);
    await sleep(450);
    const { width: w, height: h } = p.viewportSize(), key = `${who} ${w}x${h}${bigger ? ' 大きい字' : ''}`;
    const v = await layout(p);
    const box = await q(p, () => { const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; }; return { 札: r('.cc-opps'), 鍋: r('.ynb-stage'), ボタン: r('.ynb-btns, .ynb-to-l'), かぐ: r('.ynb-nose'), 画面: [innerWidth, innerHeight], 送り: Math.round(scrollY) }; });
    all[key] = { v, box };
    await snap(p, `yami-${tag}-${w}${bigger ? '-big' : ''}`);
    ok(`3 はみ出し・重なりが無い（${key}）`, bad(v).length === 0, bad(v));
    const [l, t, r, b] = box.ボタン;
    if (yoko) ok(`4 横向きで、鍋の中ほどから下とボタンが一緒に見える（${key}）`, box.鍋[3] <= h + 1 && box.鍋[1] >= -60 && t >= 0 && b <= h && r <= w && l >= 0, box);
  };
  const round = async (names) => { for (const [who, tag, p] of names) for (const size of yoko ? [[734, 342]] : [[390, 844], [320, 568]]) { await p.setViewportSize({ width: size[0], height: size[1] }); for (const bigger of [false, true]) await see1(who, tag, p, bigger); } };
  await round([['かいだ人', 'nose', nose], ['見る人', 'see', see]]);
  if (await nose.locator('.ynb-feed').count()) {
    await nose.locator('.ynb-feed').click();
    ok('5 あーんの相手の一覧が開く', await waitFor(nose, () => document.querySelectorAll('.ynb-to').length > 0, null, 3000));
    await round([['相手を選ぶ', 'to', nose]]);
    await nose.locator('.ynb-back').click();
    ok('6 やめると、かいだ結果のボタンに戻る', await waitFor(nose, () => !!document.querySelector('.ynb-more.smelt'), null, 3000));
  }
  for (const [k, x] of Object.entries(all)) say({ [k]: x.box, 切れ: x.v.filter((y) => y.startsWith('…')).slice(0, 14) });
  return {};
}

/* ---------- 2 早送りと形勢の帯 ---------- */
// 観戦の人の画面に、部屋に入る前から入れておく記録: 盤を描くたびに、早送りの何手目か・描いた局面・盤の上の物の数・盤の上の端の高さ
const watchFfw = () => {
  const G = window.__G, r = G.render;
  window.__f = [];
  G.render = function (root, s, o) {
    const v = r.apply(this, arguments);
    if (root.isConnected) {
      const main = document.querySelector('#status .status-main')?.textContent, sub = document.querySelector('#status .status-sub')?.textContent;
      window.__f.push({ ffw: main === 'ここまでの流れ' ? sub : null, s: JSON.stringify(s), ply: s.ply, walls: root.querySelectorAll('.kw-wall:not(.gate)').length, gates: root.querySelectorAll('.kw-wall.gate').length,
        want: s.walls ? [s.walls.filter((x) => x && x < 11).length, s.walls.filter((x) => x >= 11).length] : null, y: Math.round(root.getBoundingClientRect().top + scrollY), h: Math.round(root.getBoundingClientRect().height), at: Math.round(performance.now()) });
    }
    return v;
  };
};
const nextKabe = (s, G, rules, plan) => { // plan[手の番号] が 'gate'・'wall' なら、置ける所の1つに置く
  const want = plan?.[s.ply], M = s.n - 1, W = 2 * M * M, C = s.n * s.n;
  if (want) for (let i = 0; i < W; i++) { const w = (s.ply * 37 + i * 5) % W, m = C + (want === 'gate' ? W : 0) + w; const n = G.apply(s, m); if (n) return m; }
  for (let i = 0; i < 20; i++) { const m = G.cpu(s, s.turn, rules), n = G.apply(s, m); if (n && !G.result(n)) return m; }
  return null;
};
// 部屋の手の一覧から、k 手目までの局面を作る（始めの局面は部屋を作った人の画面の init で）
const replayAll = (host, code) => q(host, (code) => {
  const d = JSON.parse(sessionStorage.getItem('bg2-room-' + code)), G = window.__G;
  let s = G.init({ rules: { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(d.rules?.[G.id] ?? d.rules ?? {}) }, seed: d.seed ?? 0 });
  const out = [JSON.stringify(s)];
  for (const m of d.moves) { s = G.apply(s, m); out.push(JSON.stringify(s)); }
  return out;
}, code);
async function readFfw(ctx, w, host, code, label) {
  const { ok } = ctx;
  ok(`1 早送りが出て、終わる（${label}）`, await waitFor(w, () => window.__f.some((x) => x.ffw) && !document.querySelector('.ffw-bar') && !window.__f.at(-1).ffw, null, 12000), await q(w, () => window.__f.map((x) => x.ffw ?? '今')));
  const f = await q(w, () => window.__f), line = await replayAll(host, code);
  const run = f.filter((x) => x.ffw);
  ok(`2 早送りの1手ずつの局面が、部屋の手を当て直した局面と同じ（${label}）`, run.length > 3 && run.every((x) => line.includes(x.s) && x.s === line[Number(x.ffw.match(/^(\d+)/)[1])]), run.map((x) => [x.ffw, x.ply]));
  ok(`3 途中を飛ばさない（${label}）`, run.every((x, i) => !i || Number(x.ffw.match(/^(\d+)/)[1]) - Number(run[i - 1].ffw.match(/^(\d+)/)[1]) <= 1), run.map((x) => x.ffw));
  ok(`4 早送りのあとの局面が部屋の局面と同じ（${label}）`, await same(host, w));
  return { f, run };
}

async function kabeFfw(ctx) {
  const { ok, sleep } = ctx;
  const four = process.env.PROBE_CHECK === 'kabe-ffw4';
  const r = await lab(ctx, 'kabe', { rules: ['gate=true', ...(four ? ['players=4'] : [])] });
  const b = await r.enter(LONG[1]);
  await r.ready(b);
  await r.start([b]);
  await sleep(2400);
  const pages = [r.host, b], plan = four ? { 0: 'gate', 1: 'gate', 2: 'gate', 3: 'gate', 4: 'wall', 5: 'wall', 6: 'wall', 7: 'wall' } : { 2: 'gate', 3: 'wall', 5: 'gate', 6: 'wall' };
  const t0 = Date.now();
  const ply = () => q(r.host, () => window.__s.ply);
  while ((await ply()) < 12 && Date.now() - t0 < 45000) { const n = await ply(); await play1(pages, nextKabe, plan); await waitFor(r.host, (n) => window.__s.ply > n, n, 3000); }
  const made = await q(r.host, () => ({ ply: window.__s.ply, gates: window.__s.gates, left: window.__s.left }));
  ok('前提: 門と壁が置かれて12手進んだ', made.ply >= 12 && made.gates.filter((x) => !x).length >= 2, made);
  const out = {};
  const ws = await Promise.all([[390, 844], [320, 568], [734, 342]].map((size, i) => r.enter(LONG[i + 3], { size, before: watchFfw })));
  await sleep(700);
  if (!four) await play1(pages, nextKabe); // 早送りの間に届いた手
  await snap(ws[0], `kabe${four ? 4 : 2}-ffw`);
  for (const [i, w] of ws.entries()) {
    const label = ['390x844', '320x568', '734x342'][i];
    const { f, run } = await readFfw(ctx, w, r.host, r.code, label);
    ok(`5 早送りの間、盤の上の壁と門の数が局面と同じ（${label}）`, run.every((x) => x.walls === x.want[0] && x.gates === x.want[1]), run.map((x) => [x.ffw, x.walls, x.gates, x.want]));
    const st = await q(w, () => ({ text: document.querySelector('#status').innerText.replace(/\s+/g, ' '), 門: [...document.querySelectorAll('#status span')].filter((x) => x.textContent === '＋🚪').map((x) => (getComputedStyle(x).visibility === 'visible' ? 1 : 0)), 局面: window.__s.gates, 帯: !!document.querySelector('.judge-bar') }));
    ok(`6 終わったあと、残りの門の印が局面と同じ（${label}）`, JSON.stringify(st.門) === JSON.stringify(st.局面), st);
    const v = await layout(w);
    ok(`7 はみ出し・重なりが無い（${label}）`, bad(v).length === 0, bad(v));
    out[label] = { 早送り: `${run.length}こま・${run.at(-1).at - run[0].at}ミリ秒`, 盤の上の端: [...new Set(run.map((x) => x.y))], 終わったあと: f.at(-1).y, 落ち着いたあと: await boardTop(w), 盤の高さ: [...new Set(f.map((x) => x.h))], 帯: st.帯 };
    await snap(w, `kabe${four ? 4 : 2}-after-${label.split('x')[0]}`);
  }
  const n = await ply();
  await play1(pages, nextKabe);
  ok('8 そのあとの手も届いて、局面がそろう', (await Promise.all(ws.map(async (w) => (await waitFor(w, (n) => window.__s.ply > n, n, 8000)) && same(r.host, w)))).every(Boolean));
  say(out);
  return out;
}

const nextShogi = (s, G, rules, end) => { // 王手をかけずに指す（end なら王手をかけて終わらせる手を探す）。駒を取れるなら取る
  let best = null;
  for (let i = 0; i < 12; i++) { const m = G.cpu(s, s.turn, { ...rules, cpu: 'weak' }), n = G.apply(s, m); if (!n) continue; if (end ? n.result : !n.result) { const cap = m.t !== undefined && s.board[m.t] ? 1 : 0; if (!best || cap > best.cap) best = { m, cap }; if (cap || end) break; } }
  return best?.m ?? null;
};
const bar = (w) => q(w, () => {
  const d = document.querySelector('.judge-bar'), o = window.__o;
  if (!d) return null;
  const r = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; }, tr = d.querySelector('.jb-track').getBoundingClientRect(), fi = d.querySelector('.jb-fill').getBoundingClientRect();
  return { v: window.__G.judge(window.__s), 字: d.querySelector('.jb-mid').textContent, 左: d.querySelector('.jb-lab > .pl:first-child').textContent, 右: d.querySelector('.jb-lab > .pl:last-child').textContent, names: o.names, 幅: Math.round((fi.width / tr.width) * 100), 帯: r(d), 段: Math.round(d.querySelector('.jb-lab').getBoundingClientRect().height), 画面: innerWidth, ラベル: [...d.querySelectorAll('.jb-lab > *')].map(r) };
});
async function shogiFfw(ctx) {
  const { ok, sleep } = ctx;
  const r = await lab(ctx, 'shogi', { rules: ['oute=on'] });
  const b = await r.enter(LONG[1]);
  await r.ready(b);
  await r.start([b]);
  await sleep(2400);
  const pages = [r.host, b], out = {};
  const ply = () => q(r.host, () => window.__s.ply);
  const go = async (to) => { const t0 = Date.now(); while ((await ply()) < to && Date.now() - t0 < 30000) { const n = await ply(); await play1(pages, nextShogi); await waitFor(r.host, (n) => window.__s.ply > n, n, 3000); } return (await ply()) >= to; };
  for (const game of [1, 2]) {
    ok(`前提: ${game}局目が16手進んだ（まだ王手なし）`, await go(16), await ply());
    const ws = await Promise.all([[390, 844], [320, 568], [734, 342]].map((size, i) => r.enter(LONG[i + 3 + (game - 1) * 3], { size, before: watchFfw })));
    await sleep(900);
    if (game === 1) await snap(ws[0], 'shogi-ffw');
    for (const [i, w] of ws.entries()) {
      const label = `${game}局目 ${['390x844', '320x568', '734x342'][i]}`;
      const { f, run } = await readFfw(ctx, w, r.host, r.code, label);
      await waitFor(w, () => { const t = document.querySelector('.jb-track'), f = t?.firstElementChild; return !!f && Math.abs(f.getBoundingClientRect().width / t.getBoundingClientRect().width * 100 - 50 - window.__G.judge(window.__s) / 2) <= 1; }, null, 4000); // 帯の長さが動き終わるまで
      const j = await bar(w);
      const word = (x) => (Math.abs(x) < 10 ? /互角/ : x > 0 ? new RegExp(j.左.slice(0, 1)) : new RegExp(j.右.slice(0, 1)));
      ok(`5 形勢の帯の左が先手・右が後手の名前（${label}）`, !!j && j.左.includes(j.names[0]) && j.右.includes(j.names[1]), j);
      ok(`6 形勢の言葉と長さが、局面の形勢と同じ向き（${label}）`, !!j && word(j.v).test(j.字) && Math.abs(j.幅 - (50 + j.v / 2)) <= 1, j);
      const v = await layout(w);
      ok(`7 はみ出し・重なりが無い（${label}）`, bad(v).length === 0 && j?.帯[1] <= j?.画面, bad(v));
      out[label] = { 早送り: `${run.length}こま・${run.at(-1).at - run[0].at}ミリ秒`, 盤の上の端: [...new Set(run.map((x) => x.y))], 終わったあと: f.at(-1).y, 落ち着いたあと: await boardTop(w), 形勢: [j?.v, j?.字, j?.段], 切れ: v.filter((x) => x.startsWith('…')) };
      await snap(w, `shogi${game}-after-${['390', '320', '734'][i]}`);
    }
    if (game === 2) break;
    for (const w of ws) { await q(w, () => document.getElementById('btn-leave').click()); await w.waitForSelector('.leave-pop button'); await sleep(200); await q(w, () => [...document.querySelectorAll('.leave-pop button')].find((x) => /出る/.test(x.textContent))?.click()); await w.close(); }
    // 参りましたで終えて、もう一回（先手と後手が入れ替わる）
    await play1(pages, () => ({ resign: true }));
    ok('前提: 1局目が終わる', await waitFor(r.host, () => !!window.__G.result(window.__s), null, 6000));
    for (const p of pages) await p.locator('#dock button:has-text("もう一回"), #controls button:has-text("もう一回")').first().click({ timeout: 20000 });
    ok('前提: 2局目が始まる', await waitFor(r.host, () => window.__s.ply === 0, null, 30000));
    await sleep(2400);
  }
  say(out);
  return out;
}

/* ---------- 3 ビリヤード ---------- */
// いまの画面の玉（転がっている間は、その瞬間のコマ）と、番の表示
const billi = (p) => q(p, () => {
  const u = globalThis.__bl(), a = u.anim, t = performance.now(), k = a ? Math.min(a.frames.length - 1, Math.floor((t - a.at) / (1000 / 30))) : null;
  const turn = [...document.querySelectorAll('#board .cc-opp')].findIndex((x) => x.classList.contains('turn'));
  return { roll: !!a, k, left: a ? Math.round(a.at + (a.frames.length * 1000) / 30 - t) : 0, balls: a ? a.frames[k] : window.__s.balls.map(([id, x, y]) => [id, x / 1e4, y / 1e4]), shots: window.__s.shots, me: u.me, mine: !!u.mine, turn, info: document.querySelector('.bl-info')?.textContent ?? '', st: document.querySelector('#status .status-main')?.textContent ?? '', wall: Date.now() };
});
async function billiSit(ctx) {
  const { ok, sleep } = ctx;
  const eight = process.env.PROBE_CHECK === 'billi-sit8', tag = eight ? 'billi8' : 'billi9';
  const r = await lab(ctx, 'billiards', { rules: eight ? ['balls=15'] : [], peek: 'globalThis.__bl = () => ui;' });
  const a = await r.enter(LONG[1]), c = eight ? null : await r.enter(LONG[2]);
  for (const p of [a, c]) if (p) await r.ready(p);
  await r.start([a, ...(c ? [c] : [])]);
  const w = await r.enter(LONG[3]);
  ok('前提: 途中から入った人は観戦', await waitFor(w, () => window.__s && (window.__o.watching || window.__o.me < 0), null, 8000));
  const see = c ?? await r.enter(LONG[4]); // 見比べる画面（3人目か、もう1人の観戦）
  await waitFor(see, () => !!window.__s, null, 8000);
  await sleep(2600);
  await holdCpu(r.host);
  // 打つのは部屋を作った人。その番になるまで、番の人が CPU の考え方で打つ。出るのは a（その席に w が入る）
  const turnOf = (p, me) => q(p, (me) => window.__s.turn === (me ?? window.__o.me), me);
  for (let i = 0; i < 6 && !(await turnOf(r.host)); i++) {
    const n = (await billi(r.host)).shots;
    await play1([a, ...(c ? [c] : [])], (s, G) => G.cpu(s, s.turn));
    await waitFor(see, (n) => window.__s.shots > n, n, 6000);
    await Promise.all([r.host, see].map((p) => waitFor(p, () => !globalThis.__bl().anim, null, 20000)));
  }
  ok('前提: 部屋を作った人の番', await turnOf(r.host) && await q(r.host, () => window.__s.winner === null));
  const seat = await q(a, () => window.__o.me), from = await q(r.host, () => window.__o.me), n1 = (await billi(r.host)).shots + 1;
  await leaveRoom(a);
  ok('前提: 席があいて、代わりに入るボタンが出る', await sitBtn(w).waitFor({ timeout: 8000 }).then(() => true, () => false));
  // 指で引いて打つ（台のまん中あたりから下へ。まっすぐ上へ強く）
  const shoot = async (p, dx = 0.02) => { const b = await p.locator('.ac-canvas').boundingBox(); await p.mouse.move(b.x + b.width * 0.3, b.y + b.width * 1.1); await p.mouse.down(); await p.mouse.move(b.x + b.width * (0.3 + dx), b.y + b.width * 1.3, { steps: 4 }); await p.mouse.move(b.x + b.width * (0.3 + dx), b.y + b.width * 1.41, { steps: 3 }); await p.mouse.up(); };
  // 2つの画面で、0.05秒ごとの玉と番の表示を書き留める。w は転がり始めて0.4秒で「代わりに入る」を押す（PC が混んでいても転がっている間に押せるよう、画面の中で押す）
  for (const p of [w, see]) await q(p, ([n, sit]) => {
    const S = window.__samp = []; window.__sitAt = null;
    const tm = setInterval(() => {
      const u = globalThis.__bl(), a = u.anim, s = window.__s, t = performance.now(), k = a ? Math.min(a.frames.length - 1, Math.floor((t - a.at) / (1000 / 30))) : null;
      if (s.shots >= n) S.push({ w: Date.now(), k, len: a?.frames.length ?? 0, b: a ? a.frames[k] : s.balls.map(([id, x, y]) => [id, x / 1e4, y / 1e4]), turn: [...document.querySelectorAll('#board .cc-opp')].findIndex((x) => x.classList.contains('turn')), info: document.querySelector('.bl-info')?.textContent ?? '', me: u.me, st: document.querySelector('.turn-flash, .turn-sweep')?.textContent ?? '' });
      if (sit && !window.__sitAt && a && s.shots === n && t - a.at > 400) { const b = [...document.querySelectorAll('#controls button')].find((x) => x.textContent.includes('の代わりに入る')); if (b) { window.__sitAt = Date.now(); b.click(); } }
      if (S.length && !a && Date.now() - S[0].w > 1500 && S.at(-10) && S.at(-10).k === null) { clearInterval(tm); window.__sampEnd = true; }
    }, 50);
  }, [n1, p === w]);
  // CPU の考え方で60とおり作り、いちばん長く転がる打ち方で打つ（すぐ止まる1打だと、転がっている間に入れない）
  const roll0 = await q(r.host, () => { const G = window.__G, s = window.__s, me = window.__o.me; let best = null; for (let i = 0; i < 60; i++) { const m = G.cpu(s, me); if (m && (!best || m.d > best.d)) best = m; } window.__o.onMove(best); return best.d; });
  ok('前提: 1.5秒より長く転がる打ち方', roll0 > 45, roll0);
  ok('1 転がっている間に席へ入れる', await waitFor(w, (p) => window.__sitAt && window.__o.me === p && !window.__o.watching, seat, 30000));
  await snap(w, `${tag}-sit`);
  await Promise.all([w, see].map((p) => waitFor(p, () => window.__sampEnd, null, 25000)));
  const [A, B, sitAt] = [await q(w, () => window.__samp), await q(see, () => window.__samp), await q(w, () => window.__sitAt)];
  const from2 = A.findIndex((x) => x.me === seat), mid = A.slice(from2); // 席に入ったあとの画面
  const other = (t) => B.reduce((m, x) => (Math.abs(x.w - t) < Math.abs(m.w - t) ? x : m), B[0]);
  const roll = mid.filter((x) => { const y = other(x.w); return y.k !== null && y.k < y.len - 12; }); // ほかの人の画面でまだ転がっている間
  ok('前提: 席に入ったとき、ほかの人の画面ではまだ転がっている', from2 > 0 && roll.length >= 5, { from2, n: roll.length, 入るまで: mid[0]?.w - sitAt, B: B.length, 長さ: B[0]?.len });
  const gap = roll.map((x) => (x.k === null ? 999 : Math.abs(x.k - other(x.w).k)));
  ok('2 入った人の画面でも転がりが続き、玉がほかの人の画面とそろう（ずれは0.3秒まで）', gap.length > 0 && Math.max(...gap) <= 9, { ずれのコマ: gap.slice(0, 12) });
  ok('3 転がっている間は、番の印が打った人のままで、一言を出さない', roll.every((x) => x.turn === from && !/落ちた|ファウル|置ける/.test(x.info)), roll.map((x) => [x.turn, x.info]).slice(0, 3));
  await sleep(300);
  const [v2, o2] = await Promise.all([billi(w), billi(see)]);
  ok('4 止まったあとの玉と番がそろう', JSON.stringify(v2.balls) === JSON.stringify(o2.balls) && v2.turn === o2.turn && !v2.roll, { v2: [v2.turn, v2.info, v2.st], o2: [o2.turn, o2.info, o2.st] });
  const mine = await q(w, () => window.__s.turn === window.__o.me);
  ok('5 打てるかどうかが、番と同じ', v2.mine === mine, [v2.mine, mine]);
  await snap(w, `${tag}-stop`);
  // 入った人の番になるまで（番でなければ、番の人が CPU の考え方で打つ）
  for (let i = 0; i < 6 && !(await q(w, () => window.__s.turn === window.__o.me || window.__s.winner !== null)); i++) {
    const n = (await billi(r.host)).shots;
    await play1([r.host, see].filter((p) => p !== w), (s, G) => G.cpu(s, s.turn));
    await waitFor(w, (n) => window.__s.shots > n, n, 6000);
    await waitFor(w, () => !globalThis.__bl().anim, null, 20000);
  }
  const over = await q(w, () => window.__s.winner !== null);
  if (over) { ok('前提: 入った人の番が来る', false, '先に決着した（流し直す）'); return {}; }
  await sleep(300);
  // 打つ: 自分の画面で1回だけ転がり、ほかの人の画面でも1回だけ転がる
  for (const p of [w, see]) await q(p, () => { const c = window.__rolls = { n: 0, was: null }; const t = () => { const a = globalThis.__bl()?.anim; if (a && a !== c.was) c.n++; c.was = a; if (!c.off) requestAnimationFrame(t); }; t(); });
  await w.locator('.ac-canvas').scrollIntoViewIfNeeded();
  const n0 = (await billi(w)).shots;
  await shoot(w, -0.03);
  ok('6 入った人が打てる', await waitFor(w, () => !!globalThis.__bl().anim, null, 2000), await billi(w));
  ok('7 打った手がほかの人の画面に届く', await waitFor(see, (n) => window.__s.shots === n + 1, n0, 25000));
  await waitFor(see, () => !globalThis.__bl().anim, null, 25000);
  await sleep(500);
  const rolls = await Promise.all([w, see].map((p) => q(p, () => { window.__rolls.off = true; return window.__rolls.n; })));
  ok('8 二重に転がらない（どちらの画面も1回）', rolls[0] === 1 && rolls[1] === 1, rolls);
  ok('9 局面がそろう', await same(w, see));
  const lay = await layout(w);
  ok('10 はみ出し・重なりが無い', bad(lay).length === 0, bad(lay));
  const inf = { 席: seat, 転がりのコマ: B[0].len, 押してから入るまで: mid[0].w - sitAt, 入ったときのコマ: [mid[0].k, other(mid[0].w).k], ずれ: Math.max(...gap), rolls };
  say(inf);
  return inf;
}

/* ---------- 4 爆弾解除 ---------- */
async function kaijoSit(ctx) {
  const { ok, sleep } = ctx;
  const late = process.env.PROBE_CHECK === 'kaijo-late', tag = late ? 'kaijo-late' : 'kaijo';
  const r = await lab(ctx, 'kaijo', { rules: ['steal=true', 'level=easy'], cpus: late ? 2 : 0 });
  const a = await r.enter(LONG[1]), b = await r.enter(LONG[2]);
  for (const p of [a, b]) await r.ready(p);
  await r.start([a, b]);
  const w = await r.enter(LONG[3], { size: late ? [734, 342] : [320, 568] }); // 低い画面から入る
  await waitFor(w, () => !!window.__s, null, 8000);
  await q(r.host, () => { const G = window.__G, c = G.cpu; G.cpu = function (s, p, ...x) { return s.phase === 'aim' && window.__noAim ? null : c.call(this, s, p, ...x); }; window.__noAim = true; }); // 出た人の席の CPU が先に決めないように
  const seat = await q(a, () => window.__o.me), n = await q(a, () => window.__s.n);
  ok('前提: ねらう相手を決める場面になる', (await Promise.all([r.host, w].map((p) => waitFor(p, () => window.__s.phase === 'aim', null, 15000)))).every(Boolean));
  // b は先に a の席をねらっておく（席の人が替わったあとの、b の画面の名前を見る）
  const at0 = await q(b, (to) => window.__s.scores.map((_, p) => p).filter((p) => p !== window.__o.me).indexOf(to), seat);
  await b.locator('.kjo-aims button').nth(at0).click();
  await leaveRoom(a);
  await sitBtn(w).click({ timeout: 6000 });
  ok('1 決めている最中に席へ入れる', await waitFor(w, (p) => window.__o.me === p && !window.__o.watching && window.__s.phase === 'aim', seat, 5000));
  await sleep(250);
  const v = await q(w, () => ({ 押せる: [...document.querySelectorAll('.kjo-aims button')].filter((x) => !x.disabled).length, 全部: document.querySelectorAll('.kjo-aims button').length, 一言: document.querySelector('#board .cc-log')?.textContent, 帯: document.querySelector('.pt-timebar > div')?.style.cssText, 下: Math.round(Math.max(...[...document.querySelectorAll('.kjo-aims button')].map((x) => x.getBoundingClientRect().bottom))), 画面: innerHeight }));
  ok('2 相手の札が、自分のほかの人数だけ出て押せる', v.押せる === n - 1 && v.全部 === n - 1, { v, n });
  await sleep(900); // ボタンまで自動で送る動きが終わるまで
  const seen = await q(w, () => { const r = [...document.querySelectorAll('.kjo-aims button')].map((x) => x.getBoundingClientRect()); return { 上: Math.round(Math.min(...r.map((x) => x.top))), 下: Math.round(Math.max(...r.map((x) => x.bottom))), 高さ: innerHeight, 札: Math.round(document.querySelector('.kj-card').getBoundingClientRect().top), お知らせは押せない: [...document.querySelectorAll('.toast, .toasts, [class*=toast]')].map((e) => getComputedStyle(e).pointerEvents) }; });
  ok('3 低い画面でも、ねらう相手のボタンが全部、送らずに見える', seen.上 >= 0 && seen.下 <= seen.高さ, seen);
  await snap(w, `${tag}-low`);
  await w.setViewportSize({ width: 390, height: 844 });
  await sleep(250);
  const lay = await layout(w);
  ok('3 はみ出し・重なりが無い', bad(lay).length === 0, bad(lay));
  await snap(w, `${tag}-aim`);
  const nameOn = (p) => q(p, (to) => { const i = window.__s.scores.map((_, p) => p).filter((p) => p !== window.__o.me).indexOf(to); return [document.querySelectorAll('.kjo-aims button b')[i]?.textContent, document.querySelector('#board .kj-wrap > .cc-log')?.textContent, window.__s.phase]; }, seat);
  const [hn, bn] = [await nameOn(r.host), await nameOn(b)];
  if (hn[2] === 'aim' && bn[2] === 'aim') ok('3 ほかの人の画面の、ねらう相手の名前と一言が、入った人の名前に替わる', hn[0] === LONG[3] && bn[0] === LONG[3] && bn[1].startsWith(LONG[3]), { hn, bn });
  await snap(r.host, `${tag}-rename`);
  if (late) for (const [x, y] of [[320, 568]]) { // 低い画面（押さずに過ぎるのを待つ間に見る）
    await w.setViewportSize({ width: x, height: y });
    await sleep(250);
    const l = await layout(w);
    ok(`3 はみ出し・重なりが無い（${x}x${y}）`, bad(l).length === 0, bad(l));
    await snap(w, `${tag}-aim-${x}`);
    await w.setViewportSize({ width: 390, height: 844 });
  }
  const hostSeat = await q(r.host, () => window.__o.me);
  let to = hostSeat;
  if (!late) {
    const at = await q(w, (to) => window.__s.scores.map((_, p) => p).filter((p) => p !== window.__o.me).indexOf(to), to);
    await w.locator('.kjo-aims button').nth(at).click();
    ok('4 押した相手に決まって、部屋を作った人の画面にも届く', await waitFor(r.host, ([p, to]) => window.__s.aim[p] === to, [seat, to], 5000), await q(r.host, () => window.__s.aim));
    await snap(w, `${tag}-aimed`);
    await r.host.locator('.kjo-aims button:not([disabled])').first().click({ timeout: 4000 });
  } else to = (seat + 1) % n;
  await waitFor(w, () => window.__s.phase === 'open', null, 14000);
  ok(late ? '4 押さずに過ぎると、次の席の人をねらう' : '5 決めた相手のまま爆弾の場面になる', await q(w, ([p, to]) => window.__s.phase === 'open' && window.__s.aim[p] === to, [seat, to]), await q(w, () => [window.__s.phase, window.__s.aim]));
  await q(r.host, () => { window.__noAim = false; });
  // 1つ解く（答えは局面にある）。ねらわれた人の画面で3秒減る
  const clock = (p) => q(p, () => Number(document.querySelector('.kjo-clock')?.textContent));
  await waitFor(w, () => !!document.querySelector('.kjo-mod button, .kjo-wire, .kjo-push'), null, 8000);
  await sleep(700);
  const m = await q(w, () => window.__s.qs[window.__s.q][0]);
  if (m.t === 'wire') await w.click(`.kjo-wire >> nth=${m.ans}`);
  if (m.t === 'button') { for (let i = 0; i < m.ans; i++) await w.click('.kjo-push'); await w.click('.kjo-row button:has-text("決定")'); }
  if (m.t === 'keys') for (const x of m.ans) await w.click(`.kjo-key >> nth=${m.keys.indexOf(x)}`);
  if (m.t === 'sw') { for (const [i, x] of m.ans.entries()) if (x !== m.start[i]) await w.click(`.kjo-sw >> nth=${i}`); await w.click('.kjo-row button:has-text("決定")'); }
  ok('6 入った人が1つ解くと、ねらった相手から3秒うばう', await waitFor(r.host, ([p, to]) => window.__s.at[p] === 1 && window.__s.adj[p] >= 3000 - 1 && window.__s.adj[to] <= -3000 + 1, [seat, to], 8000), await q(r.host, () => [window.__s.at, window.__s.adj]));
  await sleep(300);
  if (to === hostSeat) {
    await snap(r.host, `${tag}-stolen`);
    const t = await q(r.host, () => ({ 盤: document.querySelector('#board').innerText.replace(/\s+/g, ' ').slice(0, 300) }));
    ok('7 ねらわれた人の画面に、うばった人の名前が出る', t.盤.includes(LONG[3].slice(0, 4)), t);
  }
  const [x, y] = [await clock(w), await clock(r.host)];
  say({ 札: v, 低い画面: seen, 時計: { 入った人: x, 部屋を作った人: y }, 仕掛け: m.t });
  await snap(w, `${tag}-open`);
  const lay2 = await layout(w);
  ok('8 爆弾の場面でも、はみ出し・重なりが無い', bad(lay2).length === 0, bad(lay2));
  return { 札: v };
}

/* ---------- 5 招待の QR の全画面 ---------- */
async function qrMany(ctx) {
  const { ok, sleep } = ctx;
  const r = await lab(ctx, 'daifugo', {}), h = r.host, guests = [];
  const come = async (from, to) => { for (let i = from; i < to; i += 3) guests.push(...await Promise.all(LONG.slice(i, Math.min(i + 3, to)).map((n) => r.enter(n)))); };
  const count = (n) => waitFor(h, (n) => document.querySelector('.qr-full .in-cnt b, .invite-pop .in-cnt b')?.textContent === String(n) && [...document.querySelectorAll('.qr-full .in-who')].length === (document.querySelector('.qr-full') ? n : 0), n, 8000);
  const openQr = async () => { await h.locator('.invite-qr.can-zoom').click(); return waitFor(h, () => !!document.querySelector('.qr-full svg'), null, 3000); };
  await h.locator('#btn-invite:visible, .dock-inv:visible').first().click();
  ok('前提: 招待の小窓に QR が出る', await waitFor(h, () => !!document.querySelector('.invite-qr.can-zoom svg'), null, 15000));
  // 2人だけのとき（札の入れ物が狭い）: 名前が切れない
  guests.push(await r.enter(LONG[3]));
  await openQr();
  ok('前提: 2人の札', await count(2));
  for (const [w, hh] of [[390, 844], [320, 568], [734, 342]]) {
    await h.setViewportSize({ width: w, height: hh });
    await sleep(500);
    const cut = await q(h, () => [...document.querySelectorAll('.qr-full .in-who')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => [e.textContent, e.clientWidth, e.scrollWidth]));
    ok(`1 2人だけの部屋で、名前が切れない（${w}x${hh}）`, cut.length === 0, cut);
    await snap(h, `qr-2-${w}`);
    // 1人だけ（札が1枚）でも同じ。札を1枚にして見る
    const one = await q(h, () => { const e = document.querySelectorAll('.qr-full .in-who'); e[1].style.display = 'none'; const v = [e[0].clientWidth, e[0].scrollWidth]; e[1].style.display = ''; return v; });
    ok(`1 札が1枚だけでも、名前が切れない（${w}x${hh}）`, one[1] <= one[0] + 1, one);
  }
  await h.setViewportSize({ width: 390, height: 844 });
  await h.keyboard.press('Escape');
  await waitFor(h, () => !document.querySelector('.qr-full'), null, 3000);
  guests.push(...await Promise.all([1, 2, 4, 5].map((i) => r.enter(LONG[i]))));
  ok('1 QR を押すと画面いっぱいに出て、6人の札が並ぶ', await openQr() && await count(6));
  const shape = () => q(h, () => {
    const f = document.querySelector('.qr-full'), R = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }; };
    const parts = [...f.children].map((e) => ({ n: e.tagName === 'svg' ? 'QR' : e.className.split(' ')[0], ...R(e) })), who = [...f.querySelectorAll('.in-who')].map(R), s = f.querySelector('svg').getBoundingClientRect();
    const box = R(f.querySelector('.qr-in'));
    return { W: innerWidth, H: innerHeight, parts, 隠れた札: who.filter((x) => x.b > box.b + 1 || x.r > box.r + 1 || x.l < box.l - 1).length, 札の段: new Set(who.map((x) => x.t)).size, 札の端: [Math.min(...who.map((x) => x.l)), Math.max(...who.map((x) => x.r))], QR: Math.round(Math.min(s.width, s.height)), 地: getComputedStyle(f).backgroundColor, 送れる: f.scrollHeight > f.clientHeight + 1, 名前: [...f.querySelectorAll('.in-who')].filter((e) => e.scrollWidth > e.clientWidth + 1).length };
  });
  const out = {};
  const see = async (n) => {
    await sleep(500); // 開くときの大きくなる動きが終わるまで
    for (const [w, hh] of [[390, 844], [320, 568], [734, 342], [568, 320]]) for (const mode of ['', '大きい字', '夜']) {
      if (mode && w !== 320 && w !== 734) continue;
      await h.setViewportSize({ width: w, height: hh });
      await big(h, mode === '大きい字');
      await q(h, (on) => { if (on) document.documentElement.dataset.skin = 'yoru'; else delete document.documentElement.dataset.skin; }, mode === '夜');
      await sleep(350);
      const v = await shape(), key = `${n}人 ${w}x${hh}${mode ? ' ' + mode : ''}`;
      const inside = v.parts.every((x) => x.l >= -1 && x.t >= -1 && x.r <= v.W + 1 && x.b <= v.H + 1), over = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1, apart = !v.parts.some((x, i) => v.parts.slice(0, i).some((y) => over(x, y)));
      ok(`2 QR・コード・札・一言が画面に収まり、重ならない（${key}）`, inside && apart && v.札の端[0] >= 0 && v.札の端[1] <= v.W && !v.送れる && v.隠れた札 === 0, v);
      ok(`3 QR が小窓の QR（220px）より大きく、地が白い（${key}）`, v.QR > 220 && v.地 === 'rgb(255, 255, 255)', [v.QR, v.地]);
      out[key] = { QR: v.QR, 段: v.札の段, 切れた名前: v.名前 };
      await snap(h, `qr-${n}-${w}${mode === '大きい字' ? '-big' : mode === '夜' ? '-dark' : ''}`);
    }
    await big(h, false);
    await q(h, () => { delete document.documentElement.dataset.skin; });
    await h.setViewportSize({ width: 390, height: 844 });
  };
  await see(6);
  await come(6, 10);
  ok('4 開いたまま人が増えると、札と人数が10になる', await count(10), await q(h, () => document.querySelector('.qr-full')?.innerText));
  await see(10);
  await leaveRoom(guests[1]);
  ok('5 開いたまま人が出ると、札と人数が9になる', await count(9), await q(h, () => document.querySelector('.qr-full')?.innerText));
  // 閉じ方: 押す・Esc・Enter・Space・スマホの「戻る」。どれも QR だけが閉じて、招待の小窓は残る
  for (const [name, close] of [['押す', () => h.mouse.click(195, 700)], ['Esc', () => h.keyboard.press('Escape')], ['Enter', () => h.keyboard.press('Enter')], ['Space', () => h.keyboard.press('Space')], ['戻る', () => q(h, () => history.back())]]) {
    if (!(await q(h, () => !!document.querySelector('.qr-full')))) await openQr();
    await sleep(350);
    await close();
    const gone = await waitFor(h, () => !document.querySelector('.qr-full'), null, 3000);
    await sleep(250);
    const st = await q(h, () => ({ qr: !!document.querySelector('.qr-full'), 小窓: !!document.querySelector('.invite-pop:not(.closing)'), 部屋: !document.getElementById('screen-play').hidden, 札: document.querySelectorAll('.invite-pop .in-who').length }));
    ok(`6 閉じ方「${name}」で QR だけが閉じ、小窓が残る`, gone && !st.qr && st.小窓 && st.部屋 && st.札 === 9, st);
  }
  await q(h, () => history.back());
  ok('7 もう一度「戻る」で小窓が閉じ、部屋に残る', await waitFor(h, () => !document.querySelector('.invite-pop:not(.closing)') && !document.getElementById('screen-play').hidden, null, 3000));
  say(out);
  return out;
}

/* ---------- 6 押している間に描き直される ---------- */
// p の画面で el を押したまま、act（ほかの人の手）が届くのを待ってから離す。押した物が作り直されたかも返す
async function holdPress(p, loc, act, arrived, arg) {
  await loc.scrollIntoViewIfNeeded(); // 画面の下の外だと、押したことにならない
  await p.waitForTimeout(200);
  const b = await loc.boundingBox();
  await loc.evaluate((e) => { window.__pressed = e; });
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  await act();
  const came = await waitFor(p, arrived, arg, 5000);
  await p.waitForTimeout(150);
  const gone = await q(p, () => !window.__pressed.isConnected);
  await p.mouse.up();
  return { 届いた: came, 作り直された: gone, 押した所: [Math.round(b.y), Math.round(b.y + b.height), p.viewportSize().height] };
}
async function pressYami(ctx) {
  const { ok } = ctx;
  const r = await lab(ctx, 'yaminabe', { rules: ['nioi=on', 'aan=on', 'rounds=3'] });
  const a = await r.enter(LONG[1]), b = await r.enter(LONG[2]);
  for (const p of [a, b]) await r.ready(p);
  await holdReferee(r.host, (s) => s.phase === 'eat');
  await r.start([a, b]);
  ok('前提: もう1口かの場面になる', (await Promise.all([r.host, a, b].map((p) => waitFor(p, () => window.__s?.phase === 'eat', null, 40000)))).every(Boolean));
  const live = [];
  for (const p of [r.host, a, b]) if (await q(p, () => window.__s.out[window.__o.me] === null)) live.push(p);
  if (!ok('前提: 2人以上が残っている', live.length >= 2, live.length)) return {}; // 1口目で脱落する人が出る回がある（2人なら、下の x と y が同じ人になる）
  const [me, x, y = x] = live;
  const seatOf = (p) => q(p, () => window.__o.me);
  const out = {};
  // 1 においをかぐ: 押している間に、ほかの人がかぐ
  const sx = await seatOf(x), sm = await seatOf(me), sy = await seatOf(y);
  out.かぐ = await holdPress(me, me.locator('.ynb-nose'), () => q(x, () => window.__o.onMove({ t: 'smell', r: window.__s.round, k: window.__s.bite })), (p) => window.__s.nosed[p] !== null && window.__s.nosed[p] !== false && window.__s.nosed[p] !== undefined, sx);
  ok('1 「においをかぐ」を押している間に描き直されても、かげる', await waitFor(me, () => !!document.querySelector('.ynb-more.smelt'), null, 4000), out.かぐ);
  // 2 もう1口: 押している間に、ほかの人が決める
  const eat = (p) => q(p, () => window.__o.onMove({ t: 'eat', r: window.__s.round, k: window.__s.bite, go: true }));
  out.もう1口 = await holdPress(me, me.locator('.ynb-more'), () => eat(x), (p) => window.__s.picks[p] !== null, sx);
  ok('2 「もう1口」を押している間に描き直されても、決まる', await waitFor(y, (p) => window.__s.picks[p] === true, sm, 4000) || y === x, [out.もう1口, sy]);
  ok('前提: 押している間に、ボタンが作り直されていた', out.かぐ.作り直された && out.もう1口.作り直された, out);
  say(out);
  return out;
}
async function pressKaijo(ctx) {
  const { ok } = ctx;
  const r = await lab(ctx, 'kaijo', { rules: ['steal=true', 'level=easy'] });
  const a = await r.enter(LONG[1]), b = await r.enter(LONG[2]);
  for (const p of [a, b]) await r.ready(p);
  await r.start([a, b]);
  await waitFor(a, () => window.__s?.phase === 'aim', null, 15000);
  const sa = await q(a, () => window.__o.me), sb = await q(b, () => window.__o.me), out = {};
  out.相手 = await holdPress(a, a.locator('.kjo-aims button').first(), () => q(b, () => window.__o.onMove({ t: 'aim', q: window.__s.q, to: (window.__o.me + 1) % window.__s.n })), (p) => window.__s.aim[p] !== null, sb);
  ok('1 相手を押している間にほかの人が決めても、決まる', await waitFor(r.host, (p) => window.__s.aim[p] !== null, sa, 4000), out.相手);
  await r.host.locator('.kjo-aims button').first().click();
  await waitFor(a, () => window.__s.phase === 'open', null, 8000);
  await a.waitForTimeout(800);
  const m = await q(a, () => window.__s.qs[window.__s.q][0]);
  // 1つ目の仕掛けで、押す物を1つ押したままにする（答えの物。スイッチと回数のボタンは、押すと形が変わるのを見る）
  const sel = { wire: `.kjo-wire >> nth=${m.ans}`, button: '.kjo-push', keys: `.kjo-key >> nth=${m.keys?.indexOf(m.ans[0])}`, sw: '.kjo-sw >> nth=0' }[m.t];
  const look = () => q(a, () => document.querySelector('.kjo-mod').innerHTML.replace(/\s+/g, ' '));
  const was = await look();
  out.仕掛け = [m.t, await holdPress(a, a.locator(sel), () => q(b, () => window.__o.onMove({ t: 'at', q: window.__s.q, k: 1, x: 0 })), (p) => window.__s.at[p] === 1, sb)];
  await a.waitForTimeout(300);
  ok('2 仕掛けを押している間にほかの人が進んでも、押しが効く', (await look()) !== was || (await q(a, (p) => window.__s.at[p], sa)) === 1, out.仕掛け);
  say(out);
  return out;
}
async function pressBilli(ctx) {
  const { ok } = ctx;
  const r = await lab(ctx, 'billiards', {});
  const a = await r.enter(LONG[1]);
  await r.ready(a);
  await r.start([a]);
  await a.waitForTimeout(2600);
  const p = (await q(a, () => window.__s.turn === window.__o.me)) ? a : r.host;
  await p.locator('.ac-canvas').scrollIntoViewIfNeeded();
  const b = await p.locator('.ac-canvas').boundingBox();
  await p.evaluate(() => { window.__pressed = document.querySelector('.ac-canvas'); });
  await p.mouse.move(b.x + b.width * 0.3, b.y + b.width * 1.1);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width * 0.3, b.y + b.width * 1.35, { steps: 4 });
  const w = await r.enter(LONG[3]); // 引いている間に、観戦の人が入って描き直される
  await waitFor(w, () => !!window.__s, null, 8000);
  await p.waitForTimeout(400);
  const same0 = await q(p, () => window.__pressed.isConnected);
  await p.mouse.move(b.x + b.width * 0.3, b.y + b.width * 1.4, { steps: 2 });
  await p.mouse.up();
  ok('1 引いている間に人が入って描き直されても、離すと打てる', await waitFor(w, () => window.__s.shots === 1, null, 25000), { 台が残った: same0 });
  say({ 台が残った: same0 });
  return {};
}
