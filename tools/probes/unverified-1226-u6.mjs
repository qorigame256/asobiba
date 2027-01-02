// docs/未確認のもの.md の「見た目の総当たり」と「自分の記録」の行を、画面に出さないブラウザの本物の画面で確かめる台本（2026-12-26。tools/probe-kit.mjs の形）。
// まとめて流すのは: node tools/run-checks.mjs tools/probes/unverified-1226-u6.mjs [名前 …]
//   tour-1〜tour-6 … 全部のゲームを順に開き、始め・途中・結果の3つの場面で、①字の大きさ「大きい」で幅 390・320 の字のはみ出し・切れ・重なり、
//                    ②暗い色の組（夜・墨と朱・星空）の字と地の明るさの差 を数で洗い出す（U6_IDS=<id,…> でゲームを絞る。絞ったときは tour-1 だけが全部を見る）
//                    長いゲームの結果だけを見るとき: U6_SCENES=end U6_JUMP=1 U6_SHORT=1（短い設定で始める）U6_LIMIT=<1本のミリ秒> U6_MAX=<全体の秒>
//   hockey-dark   … エアホッケー（人2人と CPU 1人の3人・3点）を暗い色の組3つで、始め・点が入ったあと・決着まで撮り、盤のまわりの字と地の明るさの差を測る（盤の中は canvas なので絵で見る）
//   sumo-dark     … 紙相撲（人2人・3回戦）を hockey-dark と同じ形で（2つとも、字の大きさ「大きい」も測る）
//   calm-home     … 動きを減らす設定のホームで、小窓（ランキング・図鑑・色・見やすさ・お問い合わせ）と畳み（マーク・コード・さがす）を順に開き、動かずに開くか（ふつうの設定では動くことも見る）
//   dark-extra    … 暗い色の組3つで、かべ置きレースの「+n」・傾ける盤のくぎ石・ためてビームのチーム戦の赤と白の札・ランキングの「遊んだ日」の暦
//   yoko-hayatoki … 横向き（667x375・812x375）の数字タッチ・ことばさがし・数字つなぎ・一筆書き・福笑い・イライラ棒: 盤が全部画面の中にあり、どの押す所にも物がかぶらない
//   ousama-faces  … 王様ゲーム（人4人・5人。名前は10文字まで）: 幅 360・390・430 で顔が1段に並び、名前が切れない
//   gets          … 自己ベスト・CPU 図鑑・新しい色の札（main.js の showGets）が決着のあとに出る。ホームの道具のボタンに点が付き、開くと消える
//   matomete      … gets・ousama-faces・yoko-hayatoki・best-<id> を1つのブラウザの中で同時に流す（1分半ほど）
//   best-<id>     … 玉入れ・ヨット・記憶リレー・ブラックジャックの自己ベストが決着で bg-records に入り、結果の数字と合い、低い点の2局目で下がらない
// 部屋は、中継サーバーの代わり（FAKE_MQTT。同じブラウザの中だけで配る）で作る。app/ は変えず、index.html が読む mqtt.min.js だけを差し替えるので、公開の中継サーバーに部屋が増えない。
// 時間は Playwright の page.clock で早送りする（画面の時計・setTimeout・描き替えの合図がまとめて進む。CSS の動きは本物の時間のまま）。
// 絵と数字は CHECK の --out（run-checks.mjs の最後に出る場所）か、U6_OUT=<フォルダ> に置く。
// 壊す確認の計画は tools/break-plans/unverified-1226-u6.json。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { kit, q, waitFor, grabState, armStamp } from '../probe-kit.mjs';
import { GAMES, ownerMark, ruleEvals } from '../play-common.mjs';

const PARTS = 6;
// U6_SHORT=1 のときの設定: 回数・時間などはいちばん小さい値（0＝決めない は除く）、長さの名前が別のものは名指し
const NAMED = { mahjong: ['length=one'], daruma: ['length=short'], yacht: ['short=true'], nanpure: ['size=6', 'clue=false'], slide: ['size=3'], jigsaw: ['size=3'], tsunagi: ['size=5'], memory: ['size=24'], poker: ['end=hands', 'hands=5'], mancala: ['pits=4', 'stones=3'], kaisen: ['size=8'], colors: ['deal=5'], beach: ['mode=count'], kachikan: ['lives=1'] };
const shortRules = (id) => {
  const named = NAMED[id] ?? [], keys = named.map((x) => x.split('=')[0]);
  const least = (GAMES[id].settings ?? []).filter((x) => x.choices && !keys.includes(x.key) && ['rounds', 'time', 'points', 'laps', 'frames', 'holes', 'limit'].includes(x.key))
    .map((x) => [x.key, Math.min(...x.choices.map(([v]) => v).filter((v) => typeof v === 'number' && v > 0))]).filter(([, v]) => Number.isFinite(v)).map(([k, v]) => `${k}=${v}`);
  return [...named, ...least];
};
const all = Object.keys(GAMES).filter((id) => GAMES[id].ready !== false);
const only = process.env.U6_IDS ? process.env.U6_IDS.split(',') : null;
const partOf = (i) => (only ? (i ? [] : only) : all.filter((_, k) => k % PARTS === i));
const BEST = { tamaire: 'tamaire', yacht: 'yacht', kioku: 'kioku', blackjack: 'blackjack' };
const APP = process.env.U6_APP ? ['--app', process.env.U6_APP] : []; // 壊した写しの app を見せるとき
export const checks = {
  ...Object.fromEntries(Array.from({ length: PARTS }, (_, i) => [`tour-${i + 1}`, { game: 'tictactoe', args: ['--guests', '0', ...APP], max: Number(process.env.U6_MAX) || 420 }])),
  'hockey-dark': { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 170 },
  'calm-home': { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 60 },
  'sumo-dark': { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 170 },
  'dark-extra': { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 170 },
  'yoko-hayatoki': { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 170 },
  'ousama-faces': { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 170 },
  matomete: { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 300 },
  gets: { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 170 },
  ...Object.fromEntries(Object.keys(BEST).map((id) => [`best-${id}`, { game: 'tictactoe', args: ['--guests', '0', ...APP], max: 170 }])),
};
const T = {
  ...Object.fromEntries(Array.from({ length: PARTS }, (_, i) => [`tour-${i + 1}`, (ctx) => tour(ctx, partOf(i), i + 1)])),
  'hockey-dark': (ctx) => hockeyDark(ctx), 'calm-home': calmHome, 'sumo-dark': (ctx) => hockeyDark(ctx, 'sumo', ['players=2', 'rounds=3']), 'dark-extra': darkExtra, 'yoko-hayatoki': yoko, 'ousama-faces': ousama, gets, ...Object.fromEntries(Object.keys(BEST).map((id) => [`best-${id}`, (ctx) => best(ctx, id)])),
};
// 小さい確かめを1つのブラウザの中で同時に流す（U6_IN=<名前,…>。1本ずつ流すと、部屋を作る待ちが本数分かかるため）
async function matomete(ctx) {
  const names = (process.env.U6_IN ?? ['gets', 'ousama-faces', 'yoko-hayatoki', ...Object.keys(BEST).map((id) => `best-${id}`)].join(',')).split(',');
  const r = await Promise.allSettled(names.map((n) => T[n]({ ...ctx, ok: (label, v, info) => ctx.ok(`［${n}］${label}`, v, info) })));
  r.forEach((x, i) => { if (x.status === 'rejected') ctx.ok(`［${names[i]}］最後まで流れた`, false, String(x.reason?.message ?? x.reason).split('\n')[0].slice(0, 200)); });
  return names.length;
}
export default kit({ ...T, matomete });

/* ---------- 部品 ---------- */
const OUT = path.resolve(process.env.U6_OUT ?? path.join(os.tmpdir(), 'unverified-1226-u6'));
fs.mkdirSync(OUT, { recursive: true });
const { ownerKey, storeKey } = ownerMark();
// 中継サーバーの代わり: 同じブラウザの入れ物（context）の中の画面どうしに、BroadcastChannel で配る
const FAKE_MQTT = `window.mqtt = { connect() {
  const ls = {}, bc = new BroadcastChannel('u6-mqtt'); let topic = null, open = true;
  const emit = (e, ...a) => (ls[e] || []).forEach((f) => f(...a));
  const c = { on(e, f) { (ls[e] = ls[e] || []).push(f); return c; }, subscribe(t, o, cb) { topic = t; setTimeout(() => cb && cb(null), 5); },
    publish(t, p) { if (!open) return; bc.postMessage([t, p]); setTimeout(() => { if (open && t === topic) emit('message', t, p); }, 15); }, end() { open = false; bc.close(); }, stream: { destroy() {} } };
  bc.onmessage = (e) => { if (open && e.data[0] === topic) emit('message', e.data[0], e.data[1]); };
  setTimeout(() => emit('connect'), 10); return c; } };`;
async function newBox(ctx, { w = 390, h = 844, ls = {}, dsf = 1, calm = true, owner = true } = {}) {
  const c = await ctx.host.context().browser().newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, locale: 'ja-JP', reducedMotion: calm ? 'reduce' : 'no-preference' });
  await c.route(/mqtt(\.min)?\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_MQTT }));
  await c.addInitScript((ls) => { try { if (localStorage.getItem('u6-init')) return; for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('u6-init', '1'); } catch { /* about:blank */ } }, { ...(owner ? { [storeKey]: ownerKey } : {}), ...ls });
  return c;
}
async function newPage(ctx, box, who, { clock = true } = {}) {
  const p = await box.newPage();
  p.setDefaultTimeout(15000);
  p.on('pageerror', (e) => ctx.errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  if (clock) await p.clock.install();
  return p;
}
// ホームからゲームを選んで部屋を作り、待合室で止める
async function room(ctx, p, id, { rules = [], cpus = 0, name = 'ホスト' } = {}) {
  await p.goto(ctx.base);
  await p.waitForSelector('#game-list .tile');
  await p.click(`.game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`);
  await p.click('button:has-text("部屋を作る")');
  await p.waitForSelector('#ask-name, #dock button:has-text("始める")');
  if (await p.locator('#ask-name').count()) { await p.fill('#ask-name', name); await p.press('#ask-name', 'Enter'); }
  await p.waitForSelector('#dock button:has-text("始める")');
  for (const r of ruleEvals(id, rules)) await p.evaluate(r.eval);
  for (let i = 0; i < cpus; i++) await p.click('[data-keep="cpu-plus"]');
  return new URL(p.url()).searchParams.get('room');
}
// もう1人を同じ部屋に入れる（同じ入れ物の別のタブ。覚え（localStorage）はそのタブだけの物に替えるので、別の端末と同じに見える）
async function guest(ctx, box, code, name, opts) {
  const p = await newPage(ctx, box, name, opts);
  await p.addInitScript(() => { const m = new Map(); const st = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; Object.defineProperty(window, 'localStorage', { value: st }); });
  await p.goto(`${ctx.base}?room=${code}`);
  await p.fill('#ask-name', name);
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#screen-play:not([hidden])');
  await p.locator('#dock button:has-text("準備OK")').click({ timeout: 6000 }).catch(() => {});
  return p;
}
const start = async (p) => { await p.click('#dock button:has-text("始める"):not([disabled])'); return waitFor(p, () => !!window.__s && !!window.__o, null, 12000); };
// 自分の番（押せる間）なら、ゲームの cpu() と同じ考え方の手を自分の画面から送る。返すのは 'over'（決着）・'sent'・'wait'
const auto = (p) => q(p, () => {
  const s = window.__s, o = window.__o, G = window.__G;
  if (!s || !G) return 'wait';
  if (G.result?.(s)) return 'over';
  if (!o?.canMove || !G.cpu) return 'wait';
  const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
  let m = null;
  try { m = G.cpu(s, o.me, rules); } catch { /* 人の席では考えられない場面 */ }
  if (m === null || m === undefined) return 'wait';
  o.onMove(m);
  window.__sent = (window.__sent ?? 0) + 1;
  return 'sent';
});
// 決着まで早送り。mid は途中の場面で1回呼ぶ
async function playOut(p, { jump = false, step = 700, limit = 30000, midAt = 14, mid = null, move = auto } = {}) {
  const t0 = Date.now();
  let n = 0;
  while (Date.now() - t0 < limit) {
    if ((await move(p)) === 'over') return { over: true, n };
    if (jump) for (let i = 0; i < 3; i++) await p.clock.fastForward(Math.round(step / 3)); else await p.clock.runFor(step);
    if (++n === midAt && mid) await mid();
  }
  return { over: false, n };
}

/* ---------- 字の大きさ「大きい」と暗い色の組: 全部のゲーム ---------- */
// ページの中に置く測り方
const TOOLS = () => {
  if (window.__u6) return;
  const cls = (e) => { const c = (x) => String(x?.className?.baseVal ?? x?.className ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.'); return c(e) || `${c(e.parentElement)}>${e.tagName.toLowerCase()}`; };
  // 見えている字（文字か数字を含むもの）を、1つの文の切れ目ごとに
  const leaves = () => {
    const root = document.getElementById('screen-play'), out = [], seen = new Map();
    const look = (x) => { // 濃さと、消えているか・留めてあるか
      if (!x || x === root.parentElement) return { op: 1, fixed: false };
      if (seen.has(x)) return seen.get(x);
      const c = getComputedStyle(x), up = look(x.parentElement);
      const v = up === null || c.display === 'none' || c.visibility === 'hidden' ? (c.display === 'none' || up === null ? null : { hid: true, op: up.op * +c.opacity, fixed: up.fixed || /fixed|sticky/.test(c.position) }) : { op: up.op * +c.opacity, fixed: up.fixed || /fixed|sticky/.test(c.position) };
      seen.set(x, v);
      return v;
    };
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue.replace(/\s+/g, ' ').trim(), e = n.parentElement;
      if (!t || !/[\p{L}\p{N}]/u.test(t) || !e || e.closest('script,style,title,desc,option')) continue;
      if (e.closest('details:not([open])') && !e.closest('summary')) continue; // 閉じた欄の中（位置だけ残っていて、画面には出ない）
      const v = look(e);
      if (!v || v.hid || v.op < 0.12) continue;
      const g = document.createRange(); g.selectNodeContents(n);
      let rs = [...g.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
      // 畳んである欄・読み上げだけの字など、切り取られて1文字も見えない字は数えない
      for (let a = e; rs.length && a && a !== root.parentElement; a = a.parentElement) { const c = getComputedStyle(a); if (/hidden|clip|auto|scroll/.test(c.overflowX + c.overflowY) || c.clipPath !== 'none') { const b = a.getBoundingClientRect(); rs = rs.filter((r) => Math.min(r.right, b.right) - Math.max(r.left, b.left) > 2 && Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top) > 3); } }
      if (rs.length) out.push({ e, t, op: v.op, fixed: v.fixed, rs, l: Math.min(...rs.map((r) => r.left)), r: Math.max(...rs.map((r) => r.right)), t0: Math.min(...rs.map((r) => r.top)), b: Math.max(...rs.map((r) => r.bottom)) });
    }
    return out;
  };
  // はみ出し・切れ・重なり
  const layout = () => {
    const W = innerWidth, L = leaves(), out = [], root = document.getElementById('screen-play');
    const add = (k, x, more = '') => out.push(`${k}｜${cls(x.e)}｜${x.t.slice(0, 24)}${more ? `｜${more}` : ''}`);
    if (document.documentElement.scrollWidth > W + 1) out.push(`横に動く｜${document.documentElement.scrollWidth - W}px`);
    for (const x of L) {
      let cut = false, scroll = false;
      for (let a = x.e; a && a !== root.parentElement; a = a.parentElement) {
        const c = getComputedStyle(a), b = a.getBoundingClientRect();
        if (/auto|scroll/.test(c.overflowX)) scroll = true;
        const hx = /hidden|clip/.test(c.overflowX), hy = /hidden|clip/.test(c.overflowY);
        if (!cut && !scroll && ((hx && (x.r > b.right + 1.5 || x.l < b.left - 1.5)) || (hy && (x.b > b.bottom + 3 || x.t0 < b.top - 3)))) { cut = true; if (x.r > b.left + 1 && x.l < b.right - 1 && x.b > b.top + 1 && x.t0 < b.bottom - 1) add(c.textOverflow === 'ellipsis' ? '…で切れる' : '切れる', x, `${cls(a)} 右${Math.round(x.r - b.right)} 左${Math.round(b.left - x.l)} 下${Math.round(x.b - b.bottom)} 上${Math.round(b.top - x.t0)}`); }
      }
      if (!cut && !scroll && (x.r > W + 1 || x.l < -1)) add('画面の外', x, `右${Math.round(x.r - W)} 左${Math.round(-x.l)}`);
      const btn = x.e.closest('button,.btn');
      if (btn && !cut) { const b = btn.getBoundingClientRect(); if (x.r > b.right + 1.5 || x.l < b.left - 1.5 || x.b > b.bottom + 4 || x.t0 < b.top - 4) add('ボタンからはみ出る', x, `${cls(btn)} 右${Math.round(x.r - b.right)} 左${Math.round(b.left - x.l)} 下${Math.round(x.b - b.bottom)}`); }
    }
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j];
      if (a.e === b.e || a.fixed !== b.fixed || a.op < 0.4 || b.op < 0.4) continue;
      if (Math.min(a.r, b.r) - Math.max(a.l, b.l) <= 2 || Math.min(a.b, b.b) - Math.max(a.t0, b.t0) <= 3) continue;
      let w = 0, h = 0, hit = false;
      for (const p of a.rs) for (const r of b.rs) { const x = Math.min(p.right, r.right) - Math.max(p.left, r.left), y = Math.min(p.bottom, r.bottom) - Math.max(p.top, r.top); if (x > 2 && y > 3 && x * y > Math.min(p.width * p.height, r.width * r.height) * 0.3) { hit = true; w = x; h = y; } }
      if (hit) add('字が重なる', a, `「${b.t.slice(0, 16)}」${cls(b.e)} ${Math.round(w)}x${Math.round(h)}`);
    }
    return [...new Set(out)];
  };
  // 大きい字と、ふつうの字の両方で測る（ふつうでも起きているものは大きい字のせいでない）
  const both = () => {
    const h = document.documentElement, had = h.classList.contains('big-text');
    h.classList.add('big-text'); const big = layout();
    h.classList.remove('big-text'); const std = layout();
    h.classList.toggle('big-text', had);
    const key = (x) => x.split('｜').slice(0, 3).join('｜');
    const base = new Set(std.map(key));
    return { big: big.filter((x) => !base.has(key(x))), std, n: leaves().length, zoom: getComputedStyle(document.getElementById('status')).zoom };
  };
  const texts = () => {
    const st = document.createElement('style'); st.textContent = '*{pointer-events:auto!important}'; document.head.append(st);
    const L = leaves().map((x) => {
      const cs = getComputedStyle(x.e), svg = x.e instanceof SVGElement, r = x.rs[0], hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
      return { t: x.t.slice(0, 24), c: cls(x.e), col: svg ? cs.fill : cs.webkitTextFillColor || cs.color, op: x.op, rs: x.rs.map((r) => [r.left, r.top, r.right, r.bottom]), sh: cs.textShadow !== 'none' || (svg && cs.stroke !== 'none' && cs.paintOrder.includes('stroke')), fs: Math.round(parseFloat(cs.fontSize) * 10) / 10, dis: !!x.e.closest('[disabled],[aria-disabled="true"],.dis,.off,.gone'), hit: !!hit && (hit === x.e || x.e.contains(hit) || hit.contains(x.e)) };
    }).filter((x) => x.hit);
    st.remove();
    return L;
  };
  window.__u6 = { layout, both, texts };
};
// 字を消した絵の、字のあった所の地の色から明るさの差を出す（地が絵・グラデーション・canvas でも測れる）。calc は別の白いページで動かす
const CALC = async ({ b64, list }) => {
  const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
  const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0);
  const one = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
  const lum = (v) => { const a = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const hex = (v) => '#' + v.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
  return list.map((x) => {
    const px = [];
    for (const [l, t, r, b] of x.rs) {
      const X = Math.max(0, Math.round(l)), Y = Math.max(0, Math.round(t)), w = Math.min(im.width, Math.round(r)) - X, h = Math.min(im.height, Math.round(b)) - Y;
      if (w < 1 || h < 1) continue;
      const d = g.getImageData(X, Y, w, h).data;
      for (let i = 0; i < d.length; i += 4 * Math.max(1, Math.floor((w * h) / 400))) px.push([d[i], d[i + 1], d[i + 2]]);
    }
    if (!px.length) return null;
    px.sort((a, b) => lum(a) - lum(b));
    const bg = px[px.length >> 1];
    one.clearRect(0, 0, 1, 1); one.fillStyle = `rgb(${bg.join(',')})`; one.fillRect(0, 0, 1, 1); one.globalAlpha = x.op; one.fillStyle = x.col; one.fillRect(0, 0, 1, 1); one.globalAlpha = 1;
    const fg = [...one.getImageData(0, 0, 1, 1).data].slice(0, 3), a = lum(fg), b = lum(bg);
    return { t: x.t, c: x.c, sh: x.sh, dis: x.dis, fs: x.fs, fg: hex(fg), bg: hex(bg), ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100 };
  }).filter(Boolean);
};
const HIDE = '#screen-play *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important;transition:none!important}#screen-play svg text,#screen-play svg tspan{fill:transparent!important;stroke:transparent!important}';
const setSkin = (p, id) => q(p, (id) => { let st = document.getElementById('u6-still'); if (!st) { st = document.createElement('style'); st.id = 'u6-still'; st.textContent = '*{transition:none!important}'; document.head.append(st); } if (id === 'std') delete document.documentElement.dataset.skin; else document.documentElement.dataset.skin = id; }, id);
const DARK = ['yoru', 'sumi', 'hoshi'];
async function contrastOf(p, calc) {
  await p.clock.pauseAt((await q(p, () => Date.now())) + 900).catch(() => {}); // 混んでいて間に合わなければ、止めずに測る
  const list = await q(p, () => window.__u6.texts());
  await q(p, (css) => { const st = document.createElement('style'); st.id = 'u6-hide'; st.textContent = css; document.head.append(st); }, HIDE);
  const b64 = (await p.screenshot({ type: 'png', animations: 'allow', caret: 'initial', scale: 'css' })) /* 字の位置は CSS の px なので、dsf 2 の画面でも1倍で撮る */.toString('base64');
  await q(p, () => document.getElementById('u6-hide')?.remove());
  await p.clock.resume();
  return calc.evaluate(CALC, { b64, list });
}

async function tour(ctx, ids, part) {
  const { ok, timeLeft } = ctx;
  const jobs = Number(process.env.U6_JOBS) || 3, res = {}, queue = ids.map((id, i) => [id, i]);
  const calc = await (await ctx.host.context().browser().newContext()).newPage();
  const parts = (process.env.U6_SEE ?? 'big,dark').split(','), file = path.join(OUT, `tour-${only ? 'only' : part}.json`);
  const worker = async () => {
    while (queue.length) {
      const [id, i] = queue.shift();
      if (timeLeft() < 15000) { res[id] = { err: '時間切れで見ていない', skip: true }; continue; }
      const native = DARK[i % 3], r = (res[id] = { name: GAMES[id].name, native, scenes: {} }), t0 = Date.now();
      const box = await newBox(ctx, { ls: { 'bg-view': { big: true, twoTap: false, shapes: false }, 'bg-skin': native === 'hoshi' ? 'yoru' : native } });
      try {
        const p = await newPage(ctx, box, id);
        const code = await room(ctx, p, id, { cpus: 0, rules: process.env.U6_SHORT === '1' ? shortRules(id) : [] });
        await grabState(p, id);
        await p.clock.runFor(600);
        // 1人では始められないゲーム（人が2人・3人要るもの）は、友だちを足す
        const canStartNow = () => p.locator('#dock button:has-text("始める"):not([disabled])').count();
        const pals = [];
        while (!(await canStartNow()) && pals.length < 2) { const g = await guest(ctx, box, code, ['たろう', 'はなこ'][pals.length]); await grabState(g, id); pals.push(g); await waitFor(p, () => !!document.querySelector('#dock button:not([disabled])')?.textContent.includes('始める'), null, 5000); }
        const canStart = await canStartNow();
        const scene = async (name, dark = true) => {
          if (process.env.U6_SCENES && !process.env.U6_SCENES.split(',').includes(name)) return;
          await q(p, TOOLS);
          const v = (r.scenes[name] = {});
          if (native === 'hoshi') await setSkin(p, 'hoshi');
          await p.clock.runFor(120);
          await p.screenshot({ path: path.join(OUT, `${id}-${name}-390.png`) });
          if (parts.includes('big')) {
            v.b390 = await q(p, () => window.__u6.both());
            await p.setViewportSize({ width: 320, height: 640 });
            await p.clock.runFor(400);
            v.b320 = await q(p, () => window.__u6.both());
            await p.screenshot({ path: path.join(OUT, `${id}-${name}-320.png`), fullPage: v.b320.big.length > 0 });
          }
          if (dark && parts.includes('dark')) {
            await p.setViewportSize({ width: 390, height: 1500 });
            await p.clock.runFor(400);
            v.dark = {};
            for (const sk of process.env.U6_ONEDARK === '1' ? [native] : ['std', ...DARK]) { await setSkin(p, sk); v.dark[sk] = await contrastOf(p, calc); }
            await setSkin(p, native);
          }
          await p.setViewportSize({ width: 390, height: 844 });
          await p.clock.runFor(300);
        };
        if (!canStart) { await scene('lobby'); r.note = '待合室まで（1人では始められない）'; continue; }
        await p.click('#dock button:has-text("始める"):not([disabled])');
        await p.clock.runFor(3500);
        await scene('start', process.env.U6_STARTDARK === '1'); // 始めの画面の暗い組は前の点検で測ってある
        let plies = 0;
        const lim = Math.min(Number(process.env.U6_LIMIT) || 26000, timeLeft() - 12000);
        const out = await playOut(p, { jump: process.env.U6_JUMP === '1', limit: lim, mid: () => scene('mid'), move: async (x) => { for (const g of pals) { await auto(g); await g.clock.runFor(700); } 
          if (process.env.U6_SHORT === '1' && id === 'shogi' && ++plies > 24 && await q(x, () => { const o = window.__o; if (!o?.canMove) return false; o.onMove({ resign: true }); return true; })) return 'sent'; // 9×9 の盤のまま、途中で投了して結果を見る
          return auto(x); } });
        r.over = out.over; r.steps = out.n;
        if (out.over) { if (process.env.U6_JUMP === '1') for (let i = 0; i < 18; i++) await p.clock.fastForward(500); else await p.clock.runFor(9000); await p.waitForTimeout(400); await scene('end'); }
        else await scene('late');
        r.ms = Date.now() - t0;
      } catch (e) { r.err = String(e.message).split('\n')[0].slice(0, 200); }
      finally { await box.close().catch(() => {}); fs.writeFileSync(file, JSON.stringify(res, null, 1)); } // 1本ごとに書く（途中で切れても残るように）
      console.log(`      ${id}（${GAMES[id].name}）${r.err ? ' 止まった: ' + r.err : r.note ?? (r.over ? '決着まで' : `途中まで（${r.steps}回）`)} ${Math.round((r.ms ?? Date.now() - t0) / 1000)}秒`);
    }
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  // まとめ: 大きい字のときだけ起きる「横に動く・画面の外・切れる・ボタンからはみ出る・字が重なる」と、暗い組で差が 2 を切る（明るい組では 3 以上ある）字
  const big = [], dark = [];
  for (const [id, r] of Object.entries(res)) for (const [sc, v] of Object.entries(r.scenes ?? {})) {
    for (const w of ['b390', 'b320']) for (const x of v[w]?.big ?? []) if (!SAFE_BIG.some((s) => s.test(`${id}｜${x}`))) big.push(`${id}・${sc}・${w.slice(1)}｜${x}`);
    const std = new Map((v.dark?.std ?? []).map((x) => [x.c + x.t, x.ratio]));
    for (const sk of DARK) for (const x of v.dark?.[sk] ?? []) if (x.ratio < 2 && !x.dis && !x.sh && (std.get(x.c + x.t) ?? 9) >= 3 && !SAFE_DARK.some((s) => s.test(`${id}｜${x.c}`))) dark.push(`${id}・${sc}・${sk}｜${x.c}｜${x.t}｜字${x.fg} 地${x.bg} 差${x.ratio}（明るい組 ${std.get(x.c + x.t) ?? '—'}）`);
  }
  const bad = Object.entries(res).filter(([, r]) => r.err).map(([id, r]) => `${id}: ${r.err}`);
  ok('前提: 全部のゲームを開けた', !bad.length, bad);
  ok('前提: 字の大きさ「大きい」が効いている（状態の欄が 1.15 倍）', Object.values(res).every((r) => Object.values(r.scenes ?? {}).every((v) => !v.b390 || +v.b390.zoom > 1.1)), null);
  ok('1 字の大きさ「大きい」で、はみ出し・切れ・重なりが増えない', !big.length, big);
  ok('2 暗い色の組で、地に沈む字が無い', !dark.length, dark);
  for (const x of big) console.log(`      大きい: ${x}`);
  for (const x of dark) console.log(`      暗い: ${x}`);
  console.log(`      数字の全部: ${path.basename(file)}（${Object.keys(res).length}本・決着まで見た ${Object.values(res).filter((r) => r.over).length}本）`);
  return { n: Object.keys(res).length, big: big.length, dark: dark.length };
}
// 絵で見て問題の無かったもの（理由を1つずつ書く）
const SAFE_BIG = [];
const SAFE_DARK = [
  // わざと薄くした札の上の字。薄さが札と字の両方にかかり、測り方が二重に数えるので低く出る。絵では読める（2026-12-29）
  /^memory｜pc-idx$/, /^poker｜pc-idx$/, /^tamebeam｜cc-tag\.rank$/,
  /^seesaw｜ss-dist$/, // 落ちたシーソーの端の数字。板ごと絵の下へ切れた所を測っている（板の上の数字は読める）
];

/* ---------- エアホッケーの暗い色の組 ---------- */
async function hockeyDark(ctx, id = 'hockey', rules = ['players=3', 'points=3', 'level=strong', 'time=60']) {
  const { ok, timeLeft } = ctx, box = await newBox(ctx, { dsf: 2, calm: false, ls: { 'bg-skin': 'yoru' } }), out = {};
  const calc = await (await ctx.host.context().browser().newContext()).newPage();
  const p = await newPage(ctx, box, 'ホスト');
  const code = await room(ctx, p, id, { rules });
  const g = await guest(ctx, box, code, 'たろう');
  await waitFor(p, () => !!document.querySelector('#dock button:not([disabled])')?.textContent.includes('始める'), null, 6000);
  await p.click('#dock button:has-text("始める"):not([disabled])');
  const see = async (name) => {
    await q(p, TOOLS);
    for (const sk of DARK) {
      await setSkin(p, sk);
      await p.clock.runFor(120);
      await p.screenshot({ path: path.join(OUT, `${id}-${name}-${sk}.png`) });
      const L = await contrastOf(p, calc);
      out[`${name}-${sk}`] = L.sort((a, b) => a.ratio - b.ratio).slice(0, 4).map((x) => `${x.t} ${x.ratio}`);
      ok(`1 ${name}・${sk}: 盤のまわりの字が地に沈まない`, L.length > 3 && L.every((x) => x.ratio >= 2 || x.dis), L.slice(0, 4));
    }
    await setSkin(p, 'yoru');
    for (const w of [390, 320]) { // 字の大きさ「大きい」
      await p.setViewportSize({ width: w, height: w === 390 ? 844 : 640 });
      await p.clock.runFor(400);
      await q(p, () => document.documentElement.classList.add('big-text'));
      const v = await q(p, () => window.__u6.both());
      await p.clock.runFor(200);
      await p.screenshot({ path: path.join(OUT, `${id}-${name}-big-${w}.png`) });
      await q(p, () => document.documentElement.classList.remove('big-text'));
      ok(`2 ${name}・幅${w}: 大きい字で、はみ出し・切れ・重なりが増えない`, v.n > 3 && +v.zoom > 1.1 && !v.big.length, v);
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await p.clock.runFor(300);
  };
  await p.clock.runFor(5000);
  await see('start');
  const nums = () => q(p, () => document.querySelector('#status')?.innerText.replace(/\s+/g, ' ') ?? '');
  const s0 = await nums();
  let mid = false, end = false;
  // 人の2人は、盤の自分の側で指を左右に動かし続ける（止まっていると、手前で止まったパックがそのままになる）
  const sway = async (x, k) => {
    const b = await x.locator('#board canvas, #screen-play canvas').first().boundingBox().catch(() => null);
    if (b) await x.mouse.move(b.x + b.width * (0.5 + 0.3 * Math.sin(k * 1.3)), b.y + b.height * (0.8 + 0.12 * Math.cos(k * 2.1)));
  };
  for (const x of [p, g]) { await sway(x, 0); await x.mouse.down(); }
  let turnNo = 0;
  while (timeLeft() > 30000 && !end) {
    turnNo++;
    await Promise.all([sway(p, turnNo), sway(g, turnNo + 2)]);
    await Promise.all([p.clock.runFor(350), g.clock.runFor(350)]);
    if (!mid && (await nums()).replace(/\D/g, '').slice(0, 3) !== s0.replace(/\D/g, '').slice(0, 3)) { mid = true; await see('mid'); }
    end = await q(p, () => !!document.querySelector('.end-stamp') || [...document.querySelectorAll('#dock button, #controls button, #board button')].some((b) => /もう一回/.test(b.textContent) && b.offsetParent));
  }
  ok('前提: 点が入ったところと決着まで見られた', mid && end, { mid, end, s0, now: await nums() });
  await p.clock.runFor(2500); await p.waitForTimeout(400);
  await see('end');
  console.log(`      ${JSON.stringify(out)}`);
  await box.close();
  return out;
}

/* ---------- 動きを減らす設定のホーム ---------- */
async function calmHome(ctx) {
  const { ok } = ctx, out = {};
  const POPS = ['#btn-rank', '#btn-zukan', '#btn-skin', '#btn-view', '#btn-about'], FOLDS = { '#mark-now': '#mark-fold-body', '#btn-join-open': '#join-fold-body', '#btn-find-open': '#game-find' };
  await Promise.all([true, false].map(async (calm) => {
    const box = await newBox(ctx, { calm }), p = await newPage(ctx, box, calm ? '減らす' : 'ふつう', { clock: false }), res = (out[calm ? '減らす' : 'ふつう'] = {});
    await p.goto(ctx.base);
    await p.waitForSelector('#game-list .tile');
    await p.waitForTimeout(1200);
    // 押してから0.7秒、描き替えごとに狙いの部品の四角と濃さを書き留める
    const watch = (btn, sel) => q(p, async ({ btn, sel }) => {
      const b = document.querySelector(btn);
      if (!b || !b.getClientRects().length) return { 無い: true };
      b.click();
      const seen = new Set(), names = new Set(), t0 = performance.now();
      while (performance.now() - t0 < 700) {
        const e = document.querySelector(sel), r = e?.getBoundingClientRect();
        if (r?.height) seen.add(`${Math.round(r.top)},${Math.round(r.height)},${(+getComputedStyle(e).opacity).toFixed(1)}`);
        for (const a of document.getAnimations()) if (a.playState === 'running' && !/color|shadow/.test(a.transitionProperty ?? '') /* 色が移るだけのものは動きに数えない */ && a.effect?.getComputedTiming().duration > 20) names.add(`${a.animationName ?? a.transitionProperty}@${String(a.effect.target?.className || a.effect.target?.id || a.effect.target?.tagName).slice(0, 30)}`);
        await new Promise((f) => requestAnimationFrame(f));
      }
      const e = document.querySelector(sel), r = e?.getBoundingClientRect();
      return { こま: seen.size, 動き: [...names], 出た: !!r?.height, 収まる: !!r && r.top >= 0 && r.bottom <= innerHeight + 1 };
    }, { btn, sel });
    for (const b of POPS) {
      res[b] = await watch(b, '.invite-pop > *');
      await p.screenshot({ path: path.join(OUT, `calm-home-${b.slice(5)}-${calm ? 'calm' : 'std'}.png`) });
      await p.keyboard.press('Escape');
      if (await p.locator('.invite-pop').count()) await p.goBack().catch(() => {});
      await waitFor(p, () => !document.querySelector('.invite-pop'), null, 3000);
      res[b].閉じた = !(await p.locator('.invite-pop').count());
    }
    for (const [b, sel] of Object.entries(FOLDS)) res[b] = await watch(b, sel);
    await box.close();
  }));
  for (const b of POPS) {
    ok(`前提 ${b}: ふつうの設定では動いて開く`, out.ふつう[b].こま > 2, out.ふつう[b]);
    ok(`1 ${b}: 動きを減らす設定では、動かずに開いて画面に収まり、閉じる`, out.減らす[b].出た && out.減らす[b].こま === 1 && !out.減らす[b].動き.length && out.減らす[b].収まる && out.減らす[b].閉じた, out.減らす[b]);
  }
  for (const b of Object.keys(FOLDS)) ok(`2 ${b}: 動きを減らす設定では、畳みが動かずに替わる`, out.減らす[b].無い || (out.減らす[b].こま <= 2 && !out.減らす[b].動き.length), out.減らす[b]);
  console.log(`      ${JSON.stringify(out)}`);
  return out;
}

/* ---------- 暗い色の組の、名指しの4つ ---------- */
async function darkExtra(ctx) {
  const { ok } = ctx, calc = await (await ctx.host.context().browser().newContext()).newPage(), out = {};
  const day = (k) => { const t = new Date(Date.now() - k * 864e5); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
  const days = Object.fromEntries([0, 1, 2, 5, 6, 9, 14, 20].map((k, i) => [day(k), 1 + i * 2]));
  const see = async (p, name, pick) => {
    await q(p, TOOLS);
    for (const sk of DARK) {
      await setSkin(p, sk);
      await p.screenshot({ path: path.join(OUT, `extra-${name}-${sk}.png`) });
      const L = (await contrastOf(p, calc)).filter((x) => pick.test(`${x.c}｜${x.t}`));
      out[`${name}-${sk}`] = [...new Set(L.map((x) => `${x.c}「${x.t}」${x.ratio}`))].slice(0, 8);
      ok(`1 ${name}・${sk}: 字が地に沈まない`, L.length > 0 && L.every((x) => x.ratio >= 2 || x.dis), L.filter((x) => x.ratio < 2 && !x.dis).slice(0, 6)); // 押せないボタンの薄い字は数えない
    }
  };
  const open = async (id, rules, cpus = 0) => {
    const box = await newBox(ctx, { dsf: 2, ls: { 'bg-skin': 'yoru', 'bg-records': { played: 40, hwins: 0, best: {}, cpus: {}, games: {}, days, recent: [], seen: [] } } });
    const p = await newPage(ctx, box, id);
    await room(ctx, p, id, { rules, cpus });
    await grabState(p, id);
    ok(`前提 ${id}: 始まる`, await start(p));
    return [box, p];
  };
  await Promise.all([
    (async () => { // かべ置きレース: 自分の番に CPU の考えで打ち、相手の遠くなった分「+n」が出ているところ
      const [box, p] = await open('kabe', []);
      // 相手の丸のすぐ前によこの壁を置く（ゴールまでが必ず1つ遠くなる）。次の手で「+n」が消えないよう、先に CPU の間をのばす
      let put = false, hit = false;
      for (let i = 0; i < 40 && !put; i++) {
        put = await q(p, () => {
          const s = window.__s, o = window.__o, G = window.__G, N = s.n, M = N - 1;
          if (!o?.canMove) return false;
          const q1 = 1 - o.me, r = Math.floor(s.pos[q1] / N), c = s.pos[q1] % N, up = s.sides[q1] === 'B'; // B は下から上へ
          for (const cc of [c, c - 1]) { const m = N * N + (up ? r - 1 : r) * M + cc; if (cc >= 0 && cc < M && G.apply(s, m)) { G.cpuDelay = () => 1e7; o.onMove(m); return true; } }
          return false;
        });
        if (!put) await p.clock.runFor(500);
      }
      for (let k = 0; k < 20 && !hit; k++) { await p.clock.runFor(120); hit = await q(p, () => [...document.querySelectorAll('#screen-play .kw-plus')].some((e) => +getComputedStyle(e).opacity > 0.9)); }
      ok('前提 kabe: 「+n」が出た', hit);
      await see(p, 'kabe', /kw-plus/); await box.close();
    })(),
    (async () => { // 傾ける盤: くぎ石を置く
      const [box, p] = await open('katamuki', ['pin=true']);
      let mine = false;
      for (let i = 0; i < 40 && !mine; i++) { mine = await q(p, (PIN) => { const s = window.__s, o = window.__o, G = window.__G; if (s.pin?.some((x) => x !== null)) return true; if (o?.canMove) for (let c = 0; c < s.board.length; c++) if (G.apply(s, PIN + c)) { o.onMove(PIN + c); break; } return false; }, 2000); /* 手の番号に katamuki.js の PIN を足すと「くぎ石で置く」 */ await p.clock.runFor(700); }
      ok('前提 katamuki: くぎ石が置かれた', mine);
      await p.clock.runFor(2500);
      await see(p, 'katamuki', /./); await box.close();
    })(),
    (async () => { // ためてビーム: チーム戦の赤と白の札
      const [box, p] = await open('tamebeam', ['team=true', 'cover=true'], 2);
      await p.clock.runFor(5000);
      await see(p, 'tamebeam', /./); await box.close();
    })(),
    (async () => { // ランキングの「遊んだ日」の暦（ホーム）
      const box = await newBox(ctx, { dsf: 2, ls: { 'bg-skin': 'yoru', 'bg-records': { played: 40, hwins: 3, best: {}, cpus: {}, games: {}, days, recent: [], seen: [] } } }), p = await newPage(ctx, box, '暦');
      await p.goto(ctx.base); await p.waitForSelector('#game-list .tile'); await p.click('#btn-rank'); await p.waitForTimeout(700);
      for (const sk of DARK) { await setSkin(p, sk); await p.screenshot({ path: path.join(OUT, `extra-koyomi-${sk}.png`) }); }
      ok('前提 暦: ランキングが開いた', await q(p, () => !!document.querySelector('.invite-pop')));
      await box.close();
    })(),
  ]);
  for (const [k, v] of Object.entries(out)) console.log(`      ${k}: ${v.join(' / ')}`);
  return out;
}

/* ---------- 横向きの早解きの盤 ---------- */
const FAST = { // ゲーム: [盤, 押す所, いちばん細かい設定]
  numtouch: ['.nt-grid', '.nt-grid button', 'size=6'], kotoba: ['.kt-grid', '.kt-grid button, .kt-grid [data-i], .kt-grid > *', 'size=10'], tsunagi: ['.tg-board', '.tg-board [data-i], .tg-board > *', 'size=9'],
  hitofude: ['.ft-board', null, 'level=hard'], fukuwarai: ['.fw-board', null, null], iraira: ['.irb-fig', null, 'level=hard'],
};
const boxOf = (p, sel) => q(p, (sel) => { const r = document.querySelector(sel)?.getBoundingClientRect(); return r && { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; }, sel);
async function yoko(ctx) {
  const { ok, timeLeft } = ctx, out = {};
  const want = process.env.U6_YOKO ? process.env.U6_YOKO.split(',') : Object.keys(FAST);
  const queue = want.flatMap((id) => [[id, null], ...(FAST[id][2] && process.env.U6_QUICK !== '1' ? [[id, FAST[id][2]]] : [])]);
  const worker = async () => {
    while (queue.length && timeLeft() > 15000) {
      const [id, rule] = queue.shift(), [sel, cells] = FAST[id], name = `${GAMES[id].name}${rule ? `（${rule}）` : ''}`;
      const box = await newBox(ctx, { w: 667, h: 375, dsf: 2 });
      try {
        const p = await newPage(ctx, box, id);
        await room(ctx, p, id, { rules: rule ? [rule] : [] });
        await grabState(p, id);
        ok(`前提 ${name}: 始まる`, await start(p));
        for (let i = 0; i < 24 && !(await q(p, (sel) => !!document.querySelector(sel) && !!window.__o?.canMove, sel)); i++) await p.clock.runFor(500);
        await p.clock.runFor(600);
        for (const [w, h] of [[667, 375], [812, 375]]) {
          await p.setViewportSize({ width: w, height: h });
          await p.clock.runFor(600);
          await p.waitForTimeout(250);
          let g = await boxOf(p, sel);
          const auto = !!g && g.t >= 0 && g.b <= h;
          if (!auto && g) { await p.mouse.move(w - 90, Math.min(h - 20, Math.max(g.t + 20, 20))); await p.mouse.wheel(0, g.t - 4); await p.waitForTimeout(500); g = await boxOf(p, sel); }
          await p.screenshot({ path: path.join(OUT, `yoko-${id}${rule ? '-' + rule.split('=')[1] : ''}-${w}.png`) });
          const v = await q(p, ([sel, cells]) => {
            const B = document.querySelector(sel); if (!B) return null;
            const r = B.getBoundingClientRect(), miss = [];
            const L = cells ? [...B.parentElement.querySelectorAll(cells)].filter((e) => e.getBoundingClientRect().width > 6 && !(e instanceof SVGElement && e.tagName !== 'g')) : [];
            const pts = L.length > 8 ? L.map((e) => { const b = e.getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2, Math.min(b.width, b.height)]; })
              : Array.from({ length: 100 }, (_, i) => [r.left + (r.width * ((i % 10) + 0.5)) / 10, r.top + (r.height * (Math.floor(i / 10) + 0.5)) / 10, r.width / 10]);
            for (const [x, y] of pts) { const e = document.elementFromPoint(x, y); if (!e || !(B.contains(e) || e === B)) miss.push(`${Math.round(x)},${Math.round(y)} ${e ? String(e.className?.baseVal ?? e.className).slice(0, 30) || e.tagName : '画面の外'}`); }
            return { n: pts.length, cells: L.length, small: Math.round(Math.min(...pts.map((x) => x[2]))), miss, y: Math.round(scrollY), docW: document.documentElement.scrollWidth };
          }, [sel, cells]);
          out[`${id}${rule ? ':' + rule : ''}@${w}`] = { ...g, ...v, miss: v?.miss.length, 自動で送られたか: auto };
          ok(`1 ${name} ${w}x${h}: 盤が全部、画面の中に収まる`, g && g.t >= 0 && g.l >= 0 && g.b <= h && g.r <= w && v.docW <= w, { g, y: v?.y, docW: v?.docW });
          ok(`2 ${name} ${w}x${h}: 盤のどの押す所にも、ほかの物がかぶらない`, v && !v.miss.length, v?.miss.slice(0, 6));
        }
        // 本当に押す・なぞる: 盤の絵が変わる
        const pressed = await press(p, id, sel);
        ok(`3 ${name}: 押す・なぞると盤が変わる`, pressed.changed, pressed);
        out[`${id}${rule ? ':' + rule : ''}@押す`] = pressed;
        await p.screenshot({ path: path.join(OUT, `yoko-${id}${rule ? '-' + rule.split('=')[1] : ''}-press.png`) });
      } catch (e) { ok(`前提 ${name}: 最後まで見られた`, false, String(e.message).slice(0, 200)); }
      await box.close().catch(() => {});
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (queue.length) ctx.overTime('横向きの盤を全部見るまで');
  for (const [k, v] of Object.entries(out)) console.log(`      ${k}: ${JSON.stringify(v)}`);
  return out;
}
// 盤を1回、本物のマウスで押す・なぞる。変わったかは盤の中身（canvas なら絵）で見る
async function press(p, id, sel) {
  const look = () => q(p, (sel) => { const B = document.querySelector(sel); if (!B) return ''; const c = B.tagName === 'CANVAS' ? B : B.querySelector('canvas'); return (c ? c.toDataURL() : '') + B.outerHTML; }, sel);
  const path0 = await q(p, async ([id, sel]) => { // なぞる点の並び
    const s = window.__s, B = document.querySelector(sel), r = B.getBoundingClientRect(), mid = (e) => { const b = e.getBoundingClientRect(); return [(b.left + b.right) / 2, (b.top + b.bottom) / 2]; };
    if (id === 'numtouch') return [mid([...B.querySelectorAll('button')].find((e) => e.textContent.trim() === '1'))];
    if (id === 'iraira') { const W = B.viewBox.baseVal.width, c = s.qs[s.q]; return c.pts.slice(0, 2).map(([x, y]) => [r.left + (x / W) * r.width, r.top + (y / W) * r.height]); }
    if (id === 'kotoba') return [...B.children].filter((e) => e.getBoundingClientRect().width > 6).slice(0, 5).map(mid);
    return Array.from({ length: 5 }, (_, i) => [r.left + r.width * (0.12 + i * 0.16), r.top + r.height * 0.12]);
  }, [id, sel]);
  // 数字つなぎ・一筆書き・福笑いは、つかめる所から: 盤の中の 8x8 の点を順に押してみて、変わる所を探す
  const tries = ['tsunagi', 'hitofude', 'fukuwarai'].includes(id) ? await q(p, (sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return Array.from({ length: 64 }, (_, i) => [r.left + (r.width * ((i % 8) + 0.5)) / 8, r.top + (r.height * (Math.floor(i / 8) + 0.5)) / 8]); }, sel) : [path0[0]];
  const before = await look();
  for (const [x, y] of tries) {
    await p.mouse.move(x, y); await p.mouse.down();
    if (tries.length === 1) for (const [a, b] of path0.slice(1)) await p.mouse.move(a, b, { steps: 6 });
    else await p.mouse.move(x + 26, y, { steps: 5 });
    await p.clock.runFor(60);
    const now = await look();
    await p.mouse.up();
    if (now !== before) return { changed: true, at: [Math.round(x), Math.round(y)] };
  }
  return { changed: false, tried: tries.length };
}

/* ---------- 王様ゲームの顔の列 ---------- */
async function ousama(ctx) {
  const { ok } = ctx, out = {};
  const HUMAN = ['ホスト', 'たろう', 'はなこ', 'ゆうすけ', 'さくらこ']; // 名前は10文字まで入れられる。長い名前（10文字）は下で別に見る
  const see = async (p, label, wantCut = null) => {
    for (const w of [360, 390, 430]) {
      await p.setViewportSize({ width: w, height: 844 });
      await p.clock.runFor(400);
      const v = await q(p, () => {
        const L = [...document.querySelectorAll('.ou-faces .ou-who')], tops = [...new Set(L.map((e) => Math.round(e.getBoundingClientRect().top)))];
        return { n: L.length, rows: tops.length, w: L.map((e) => Math.round(e.getBoundingClientRect().width)), names: L.map((e) => { const x = e.querySelector('.ou-name'); return { t: x.textContent, over: x.scrollWidth - x.clientWidth, fs: getComputedStyle(x).fontSize }; }), row: document.querySelector('.ou-faces').getBoundingClientRect().width, docW: document.documentElement.scrollWidth };
      });
      out[`${label}@${w}`] = { rows: v.rows, w: v.w[0], cut: v.names.filter((x) => x.over > 0).map((x) => x.t) };
      await p.screenshot({ path: path.join(OUT, `ousama-${label}-${w}.png`) });
      const one = v.n < 5 || w >= 400; // 5人は 70px ずつ取れる幅から1段（style.css の「ちょうど5人: 大きいスマホで1段に」）。狭い幅では4人と1人の2段
      ok(`1 ${label} 幅${w}: 顔が${one ? '1段' : '4人と1人の2段'}に並ぶ`, v.rows === (one ? 1 : 2) && v.docW <= w, v);
      if (wantCut === null) ok(`2 ${label} 幅${w}: 名前が切れない`, v.names.every((x) => x.over <= 0), v.names);
    }
  };
  const run = async (label, n, names, cut = null) => { // names = 人の名前（1人だけなら残りは CPU）
    const box = await newBox(ctx, { dsf: 2 });
    const p = await newPage(ctx, box, label);
    const code = await room(ctx, p, 'ousama', { name: names[0], cpus: names.length === 1 ? Math.max(0, n - 3) : 0 });
    for (const x of names.slice(1)) await guest(ctx, box, code, x);
    await grabState(p, 'ousama');
    await waitFor(p, () => !!document.querySelector('#dock button:not([disabled])')?.textContent.includes('始める'), null, 6000);
    ok(`前提 ${label}: 始まる`, await start(p));
    await p.clock.runFor(4000);
    const m = await q(p, () => window.__s?.n);
    ok(`前提 ${label}: ${n}人の対局`, m === n, m);
    await see(p, label, cut);
    await box.close();
  };
  await run('人4人', 4, HUMAN.slice(0, 4));
  await run('人5人', 5, HUMAN);
  if (process.env.U6_QUICK === '1') return out;
  await run('CPU入り4人', 4, ['ホスト']);
  await run('CPU入り5人', 5, ['ホスト']);
  await run('長い名前4人', 4, ['ホスト', 'あいうえおか', 'かきくけこさし', 'たちつてとなにぬねの'], 'ok');
  for (const [k, v] of Object.entries(out)) console.log(`      ${k}: ${JSON.stringify(v)}`);
  return out;
}

/* ---------- 自分の記録 ---------- */
const recOf = (p) => q(p, () => JSON.parse(localStorage.getItem('bg-records') ?? 'null'));
const mine = (p) => q(p, () => ({ v: window.__G.record.of(window.__s, window.__o.me), res: window.__G.result(window.__s), me: window.__o.me }));
// 記憶リレー: いつも正しい順番を押す（CPU が先に間違えるので勝つ）
const kiokuRight = (p) => q(p, async () => {
  const s = window.__s, o = window.__o, G = window.__G;
  if (!s || !G) return 'wait';
  if (G.result(s)) return 'over';
  if (!o?.canMove || s.phase !== 'input') return 'wait';
  const len = (s.rules.step === 2 ? 3 + s.round * 2 : 3 + s.round), keys = s.seq.slice(0, len);
  for (let n = keys.length; n >= 1; n--) { const m = { t: 'in', r: s.round, keys: s.seq.slice(0, n) }; const x = G.apply(s, { ...m, p: o.me }); if (x && x.done[o.me] === true) { o.onMove(m); return 'sent'; } }
  return 'wait';
});
const again = async (p) => {
  await p.click('#dock button:has-text("もう一回")');
  for (let i = 0; i < 20; i++) { await p.clock.runFor(300); if (await q(p, () => !window.__G.result(window.__s))) return true; }
  return false;
};
async function gets(ctx) {
  const { ok, sleep } = ctx, key = 'kioku|lives=1|step=1|reverse=off';
  const box = await newBox(ctx, { dsf: 2, calm: false, ls: { 'bg-records': { played: 9, hwins: 0, best: { [key]: { v: 1, d: '2026-12-01' } }, cpus: {}, games: {}, days: {}, recent: [], seen: [] } } });
  const p = await newPage(ctx, box, 'gets');
  await room(ctx, p, 'kioku');
  await grabState(p, 'kioku');
  await armStamp(p);
  await q(p, () => { // 札が出た時刻と、出ている間の字の移り変わりを書き留める
    window.__pop = null;
    const f = () => {
      const e = document.querySelector('.get-pop'); 
      if (e) {
        const P = (window.__pop ??= { t: performance.now(), nums: [], over: new Set(), aria: e.getAttribute('aria-label') });
        const n = e.querySelector('.get-num')?.textContent; if (n && P.nums.at(-1) !== n) P.nums.push(n);
        const r = e.getBoundingClientRect();
        if (performance.now() - P.t > 500 && !e.classList.contains('closing')) for (const s of ['#dock', '#toast', '.toast', '.greet', '.end-stamp']) for (const x of document.querySelectorAll(s)) { const b = x.getBoundingClientRect(), c = getComputedStyle(x); if (b.width && b.height && c.visibility !== 'hidden' && +c.opacity > 0.1 && x.textContent.trim() && b.left < r.right && b.right > r.left && b.top < r.bottom - 1 && b.bottom > r.top + 1) P.over.add(`${s}「${x.textContent.trim().slice(0, 16)}」`); }
        P.end = performance.now();
      }
      requestAnimationFrame(f);
    };
    f();
  });
  ok('前提: 始まる', await start(p));
  const r = await playOut(p, { limit: 60000, step: 500, move: kiokuRight });
  ok('前提: 決着する', r.over, r);
  const m = await mine(p);
  ok('前提: CPU に勝った', m.res?.winners?.length === 1 && m.res.winners[0] === m.me, m);
  const t0 = Date.now();
  const came = await waitFor(p, () => !!document.querySelector('.get-pop'), null, 12000);
  const secs = (Date.now() - t0) / 1000;
  await sleep(300); await p.screenshot({ path: path.join(OUT, 'gets-0.png') });
  await sleep(1700); await p.screenshot({ path: path.join(OUT, 'gets-1.png') });
  const v = await q(p, () => { const e = document.querySelector('.get-pop'); return e && { cards: [...e.querySelectorAll('.get-card')].map((c) => ({ t: c.innerText.replace(/\s+/g, ' ').trim(), cls: c.className })), box: (() => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; })(), W: innerWidth, H: innerHeight }; });
  const rec = await recOf(p);
  ok('1 決着のあとに札が出る', came && !!v, { came, secs, v });
  const card = (re) => v?.cards.find((x) => re.test(x.t)) ?? { t: '', cls: '' };
  const rest = v?.cards.filter((x) => !/メダル/.test(x.t)); // 2026-12-29 のメダルの棚から、はじめて勝つとメダルの札も並ぶ
  ok('2 自己ベスト・CPU 図鑑・新しい色の3枚が並ぶ', rest?.length === 3 && /新記録.*記憶リレー/.test(card(/自己ベスト/).t) && /1\/16/.test(card(/CPU 図鑑/).t) && /ぶどう/.test(card(/新しい色/).t), v?.cards);
  ok('3 札がめくれ、開き、判子が付く', /stamped/.test(card(/自己ベスト/).cls) && /flipped/.test(card(/CPU 図鑑/).cls) && /opened/.test(card(/新しい色/).cls), v?.cards);
  ok('4 札が画面からはみ出さない', v && v.box[0] >= 0 && v.box[2] <= v.W && v.box[1] >= 0 && v.box[3] <= v.H, v?.box);
  await waitFor(p, () => !document.querySelector('.get-pop'), null, 9000);
  const P = await q(p, () => window.__pop && { ...window.__pop, over: [...window.__pop.over] });
  ok('5 自己ベストの数字が、前の記録から今の記録まで回る', P?.nums[0] === '1個' && P?.nums.at(-1) === `${m.v}個` && rec.best[key]?.v === m.v, { nums: P?.nums, v: m.v, rec: rec.best });
  ok('6 札が出ている間、下の段・お知らせ・判子に重ならない', P && !P.over.length, P?.over);
  ok('7 札はひとりでに消える', P && P.end - P.t > 4000 && P.end - P.t < 7500, P && P.end - P.t);
  // ホームへ戻ると、ランキング・CPU 図鑑・色の道具に点が付いていて、開くと消える
  const marks = await q(p, () => JSON.parse(localStorage.getItem('bg-new') ?? '{}'));
  await p.click('#btn-leave');
  await p.locator('.leave-pop button:has-text("出る")').click({ timeout: 4000 }).catch(() => {});
  await waitFor(p, () => !document.getElementById('screen-home').hidden, null, 6000);
  await sleep(600);
  const dots = () => q(p, () => Object.fromEntries(['btn-rank', 'btn-zukan', 'btn-skin'].map((id) => [id, !!document.getElementById(id)?.querySelector('.tool-dot:not(.off)')])));
  const d0 = await dots();
  await p.screenshot({ path: path.join(OUT, 'gets-home.png') });
  ok('8 ホームの3つの道具（ランキング・CPU 図鑑・色）に点が付いている', Object.values(d0).every(Boolean), { d0, marks });
  const d1 = {};
  for (const id of Object.keys(d0)) {
    await p.click(`#${id}`); await sleep(500);
    await p.keyboard.press('Escape'); await sleep(200);
    await q(p, () => { const b = [...document.querySelectorAll('.invite-pop:not(.closing) button')].find((x) => /閉じる|もどる|戻る/.test(x.textContent + (x.getAttribute('aria-label') ?? ''))); b?.click(); });
    await sleep(500);
    d1[id] = (await dots())[id];
  }
  ok('9 それぞれの画面を開くと、その点が消える', Object.values(d1).every((x) => !x), d1);
  await box.close();
  return { secs, m, v, P, d0, d1, best: rec.best, cpus: rec.cpus, played: rec.played };
}
// 2局目にわざと低い点を取る打ち方（玉入れ・記憶リレーは何もしない）
const BAD = {
  tamaire: (p) => q(p, () => (window.__G.result(window.__s) ? 'over' : 'wait')),
  kioku: (p) => q(p, () => (window.__G.result(window.__s) ? 'over' : 'wait')),
  yacht: (p) => q(p, async () => { const s = window.__s, o = window.__o, G = window.__G; if (G.result(s)) return 'over'; if (!o.canMove) return 'wait'; const { catScore } = await import(new URL('js/games/yacht.js', location.href).href); const x = s.pl[o.me]; if (!x.rolls) { o.onMove({ t: 'roll', r: s.round, k: 1, keep: [false, false, false, false, false] }); return 'sent'; } let c = null, v = 1e9; x.sheet.forEach((y, i) => { if (y !== null) return; const z = catScore(s, x, i); if (z < v) { v = z; c = i; } }); o.onMove({ t: 'score', r: s.round, cat: c }); return 'sent'; }),
  blackjack: (p) => q(p, () => { const s = window.__s, o = window.__o, G = window.__G; if (G.result(s)) return 'over'; if (!o.canMove) return 'wait'; const h = s.hands[o.me]; o.onMove({ t: 'hit', r: s.round, k: h.length, h: 0 }); return 'sent'; }),
};
async function best(ctx, id) {
  const { ok } = ctx, box = await newBox(ctx, { dsf: 2 }), p = await newPage(ctx, box, id), games = [];
  await room(ctx, p, id);
  await grabState(p, id);
  ok('前提: 始まる', await start(p));
  const key = await q(p, async (id) => { const { recordKey } = await import(new URL('js/records.js', location.href).href); const G = window.__G; return recordKey(G, Object.fromEntries(G.settings.map((x) => [x.key, x.def]))); }, id);
  // 画面に出ている自分の数字（点の札の「あなた」の行。ヨットは表の合計の行）
  const shown = () => q(p, (id) => {
    const t = (e) => e.innerText.replace(/\s+/g, ' ').trim();
    if (id === 'yacht') { const rows = [...document.querySelectorAll('#board table tr')]; const head = [...rows[0].children].findIndex((c) => /あなた/.test(c.textContent)); const row = rows.find((r) => /合計/.test(r.textContent)); return { row: row && t(row), head: t(rows[0]), v: row ? Number((row.children[head]?.innerText.match(/\d+/) ?? [NaN])[0]) : NaN }; }
    const c = [...document.querySelectorAll('#board .cc-opp')].find((e) => e.querySelector('.cc-opp-name')?.textContent === 'あなた'); return { row: c && t(c), v: c ? Number((c.querySelector('.pt-score')?.textContent.match(/\d+/) ?? [NaN])[0]) : NaN };
  }, id);
  const one = async (move, limit) => {
    const r = await playOut(p, { limit, step: 500, move });
    ok(`前提: ${games.length + 1}局目が決着する`, r.over, r);
    await p.clock.runFor(6000);
    await p.screenshot({ path: path.join(OUT, `best-${id}-${games.length + 1}.png`) });
    const g = { ...(await mine(p)), shown: await shown(), rec: await recOf(p) };
    games.push(g);
    return g;
  };
  ok('前提: 記録はまだ無い', !(await recOf(p))?.best?.[key], await recOf(p));
  const a = await one(auto, 60000);
  ok('1 決着すると、自己ベストに自分の数字が入る', a.v > 0 && a.rec?.best?.[key]?.v === a.v, { v: a.v, key, best: a.rec?.best });
  ok('2 画面に出ている自分の数字と同じ', a.shown.v === a.v, a.shown);
  ok('前提: もう一回が始まる', await again(p));
  const b = await one(BAD[id], 60000);
  ok('前提: 2局目は1局目より低い', b.v < a.v, { a: a.v, b: b.v });
  ok('3 低い点の2局目では、自己ベストが下がらない', b.rec?.best?.[key]?.v === a.v && b.rec.played === 2, { best: b.rec?.best, played: b.rec?.played });
  ok('4 2局目の画面の数字も、その局の自分の数字', b.shown.v === b.v, b.shown);
  await box.close();
  console.log(`      ${id}: 1局目 ${a.v}（画面 ${a.shown.row}）→ 2局目 ${b.v}（画面 ${b.shown.row}）・自己ベスト ${JSON.stringify(b.rec.best)}`);
  return games.map((g) => ({ v: g.v, shown: g.shown }));
}
