// 1回目の読み返しで見つけて直したものの確かめ（2027-01-02）。
//   press-kaijo … 爆弾解除の「時間をうばう」で、CPU の名前をマウスで押している間にほかの人の手が届いても、ねらう相手が決まるか
//   press-jinro … 人狼の投票で、CPU の名前をマウスで押している間にほかの人の票が届いても、自分の票が入るか
//   oni-390・oni-320・oni-gothic … 見えない鬼ごっこの1局の全部の局面（4人・6人、草むらのあるなし、鬼1人・2人。対局する2人と観戦の画面）で、盤の上の端が動かないか・盤と札の字が右へはみ出さないか・マスと上の札の幅がそろっているか（gothic は全角の幅の広い字で、390 と 320）
//   turn-okane・turn-kioku・turn-eitango … 対局の途中で縦から横に向けると、その場で1度だけ盤の所へ送るか。ほかの人の手の描き直しで動かないか・自分で動かした所を引き戻さないか・縦に戻してもう一度横にしても送るか
//   turn-fit … 数字タッチ・ことばさがし・数字つなぎ（盤の上で指のページ送りができない遊び）でも、問題の途中で横に向けると、その場で盤の下まで送るか
//   oni-tag … 鬼ごっこと方眼紙レースで、「CPU が代わりに」「応答なし」の印が1行のままか
//   land-hanabi … 横向きの打ち上げ花火で、形の名前（ハート など）が1行か
//   land-matchbo … 横向きのマッチ棒パズルの「取る・足す」で、「もとに戻す」と案内の字が画面に入るか
//   land-tataite … 横向きのたたいてかぶってじゃんけんで、8人・10人（名前10文字）の答え合わせが画面に入るか
//   land-hane … 背の低い画面の羽根つきで、絵の点の数が、出る大きさより少なくないか（ぼやけないか）
//   使い方: node tools/run-checks.mjs tools/probes/waku0102-l.mjs [名前 …]
//     ほかの版を測る: APP=<app のフォルダ> ／ 測った値を全部出す: PX=1
//   どれも部屋の中継サーバーの代わりをこの台本がする（公開の中継サーバーを使うのは、play-two.mjs が最初に開く石取りの待合室だけ）。iPhone は字の幅をまねて測る（実機ではない）。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { ruleEvals, ownerMark } from '../play-common.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
const BASE = { game: 'nim', args: ['--guests', '0', ...APP], max: 110 }; // 石取りの待合室は、ブラウザを起こすために開くだけ
const T = {
  'press-kaijo': pressKaijo, 'press-jinro': pressJinro,
  'oni-390': (ctx) => oni(ctx, [[390, 844, '']]), 'oni-320': (ctx) => oni(ctx, [[320, 568, '']]), 'oni-gothic': (ctx) => oni(ctx, [[390, 844, '"MS Gothic", monospace'], [320, 568, '"MS Gothic", monospace']]),
  'turn-okane': (ctx) => turn(ctx, 'okane', 'open', '.kj-wrap'), 'turn-kioku': (ctx) => turn(ctx, 'kioku', 'input', '.kj-card'), 'turn-eitango': (ctx) => turn(ctx, 'eitango', 'open', '.kj-wrap'),
  'turn-fit': turnFit, 'oni-tag': oniTag,
  'land-hanabi': landHanabi, 'land-matchbo': landMatchbo, 'land-tataite': landTataite, 'land-hane': landHane,
};
export const checks = Object.fromEntries(Object.keys(T).map((k) => [k, BASE]));
export default kit(T);
const px = (...a) => { if (process.env.PX) console.log('      ' + a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };

/* ---------- 部屋（中継サーバーの代わりをこの台本がする。waku0102-c.mjs の room と同じ作り） ---------- */
const FAKE_MQTT = `window.mqtt = { connect() {
  const ls = {}; let topic = null, open = true;
  const emit = (e, ...a) => (ls[e] || []).forEach((f) => f(...a));
  (window.__bus ??= []).push((t, p) => { if (open && t === topic) emit('message', t, p); });
  const c = { on(e, f) { (ls[e] = ls[e] || []).push(f); return c; }, subscribe(t, o, cb) { topic = t; setTimeout(() => cb && cb(null), 5); },
    publish(t, p) { if (open) window.__pub(t, p); }, end() { open = false; }, stream: { destroy() {} } };
  setTimeout(() => emit('connect'), 10); return c; } };`;
const { ownerKey, storeKey } = ownerMark();
async function room(ctx, id, { rules = [], names = [], cpus = 0, size = [390, 844] }) {
  const browser = ctx.host.context().browser(), boxes = [], all = [];
  const open = async (who, mine) => {
    const box = await browser.newContext({ viewport: { width: size[0], height: size[1] }, locale: 'ja-JP' });
    boxes.push(box);
    await box.route(/mqtt(\.min)?\.js/, (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE_MQTT }));
    await box.exposeFunction('__pub', (t, m) => { for (const p of all) p.evaluate(([t, m]) => { for (const f of window.__bus ?? []) f(t, m); }, [t, m]).catch(() => {}); });
    await box.addInitScript((o) => { if (!sessionStorage.__set) { sessionStorage.__set = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); } }, mine);
    const p = await box.newPage();
    p.setDefaultTimeout(20000);
    ctx.watchErr(`${id}の${who}`, p);
    all.push(p);
    return p;
  };
  const enter = async (p, name) => { await p.fill('#ask-name', name); await p.press('#ask-name', 'Enter'); };
  const host = await open('ホスト', { [storeKey]: ownerKey });
  await host.goto(ctx.base);
  await host.click(`.game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`);
  await host.click('button:has-text("部屋を作る")');
  await enter(host, 'ホスト');
  await host.waitForSelector('#dock button:has-text("始める")');
  const code = new URL(host.url()).searchParams.get('room'), guests = [];
  for (const name of names) {
    const p = await open(name, {});
    await p.goto(`${ctx.base}?room=${code}`);
    await enter(p, name);
    await p.waitForSelector('#dock button:has-text("準備OK")');
    guests.push(p);
  }
  for (let i = 0; i < cpus; i++) { await host.click('[data-keep="cpu-plus"]'); await ctx.sleep(120); }
  for (const x of ruleEvals(id, rules)) await host.evaluate(x.eval);
  const readyAll = async () => { for (const p of guests) await p.click('#dock button:has-text("準備OK")'); };
  return { ...ctx, game: id, host, guests, pages: [host, ...guests], readyAll, close: () => Promise.all(boxes.map((b) => b.close().catch(() => {}))) };
}
// 始めて、場面 hold で止めておく: 進行役（締め切り）は hold の間は何もせず、それまでは急ぐ。CPU は打たない（人の手だけで決まった順に進む）
async function beginHold(c, id, hold) {
  for (const p of c.pages) await grabState(p, id);
  await q(c.host, (hold) => {
    const G = window.__G, r = G.referee;
    G.referee = function (s) { const v = s.phase === hold ? null : r.apply(this, arguments); return v && { ...v, ms: Math.min(v.ms, 300) }; };
    G.cpu = () => null;
  }, hold);
  await startGame(c);
  return (await Promise.all(c.pages.map((p) => waitFor(p, (h) => window.__s?.phase === h && window.__o, hold, 25000)))).every(Boolean);
}

/* ---------- CPU の名前を押している間に、ほかの人の手が届く ---------- */
// g が btns の中の CPU のボタンを、名前の字の上で押し、押したまま other の手（send）が g に届くのを待って、離す
async function pressCpu(c, g, btns, other, send, count) {
  const at = await q(g, (sel) => {
    const b = [...document.querySelectorAll(sel)].find((x) => x.querySelector('.robo'));
    if (!b) return null;
    b.scrollIntoView({ block: 'center' });
    const box = b.querySelector('.robo').parentElement, w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), g = document.createRange();
    let t; while ((t = w.nextNode()) && !t.data.trim()); // CPU の名前の字
    g.selectNodeContents(t);
    const r = g.getBoundingClientRect(), x = r.left + r.width * 0.6, y = r.top + r.height / 2;
    window.__rw = 0;
    new MutationObserver(() => { window.__rw++; }).observe(box, { childList: true, subtree: true });
    return { x, y, 名前: b.innerText.replace(/\s+/g, ' '), 当たる: b.contains(document.elementFromPoint(x, y)) };
  }, btns);
  if (!at) return null;
  const n = await q(g, count);
  await g.mouse.move(at.x, at.y);
  await g.mouse.down();
  await q(other, send);
  const came = await waitFor(g, ([f, n]) => new Function(`return (${f})()`)() > n, [String(count), n], 6000);
  await c.sleep(120); // 描き直しが終わってから離す
  await g.mouse.up();
  return { ...at, 届いた: came };
}
async function pressKaijo(ctx) {
  const { ok } = ctx, c = await room(ctx, 'kaijo', { rules: ['steal=true', 'level=easy'], names: ['ゲスト1'], cpus: 3 }), [g] = c.guests;
  if (!ok('0 前提: ねらう相手を決める場面になる', await beginHold(c, 'kaijo', 'aim'))) return null;
  await g.waitForSelector('.kjo-aims button:not([disabled])');
  await c.sleep(2500); // 始まりの「スタート！」が消えてから
  const v = await pressCpu(c, g, '.kjo-aims button', c.host, () => { const s = window.__s, me = window.__o.me; window.__o.onMove({ t: 'aim', q: s.q, to: (me + 1) % s.n }); }, () => window.__s.aim.filter((x) => x !== null).length);
  ok('1 前提: CPU の名前を押している間に、ほかの人の手が届いた', v?.届いた && v.当たる, v);
  const done = await waitFor(g, () => window.__s.aim[window.__o.me] !== null, null, 4000);
  ok('2 爆弾解除: 押した CPU が、ねらう相手に決まる', done, await q(g, () => ({ 相手: window.__s.aim, 私: window.__o.me, 名前の書き直し: window.__rw })));
  px(v, await q(g, () => window.__rw));
  await c.close();
  return v;
}
async function pressJinro(ctx) {
  const { ok } = ctx, c = await room(ctx, 'jinro', { names: ['ゲスト1', 'ゲスト2'], cpus: 4 }), [g] = c.guests;
  if (!ok('0 前提: 投票の場面になる', await beginHold(c, 'jinro', 'vote'))) return null;
  await c.sleep(2500);
  ok('1 前提: 3人とも投票できる', (await Promise.all(c.pages.map((p) => q(p, () => window.__o.canMove)))).every(Boolean));
  const v = await pressCpu(c, g, '.jr-act button', c.host, () => { const s = window.__s, me = window.__o.me; window.__o.onMove({ t: 'vote', to: s.cands.find((x) => x !== me), v: s.vote, d: s.day }); }, () => Object.keys(window.__s.votes).length);
  ok('2 前提: CPU の名前を押している間に、ほかの人の票が届いた', v?.届いた && v.当たる, v);
  const done = await waitFor(g, () => window.__o.me in window.__s.votes, null, 4000);
  ok('3 人狼: 押した CPU に、自分の票が入る', done, await q(g, () => ({ 票: window.__s.votes, 私: window.__o.me, 名前の書き直し: window.__rw })));
  px(v, await q(g, () => window.__rw));
  await c.close();
  return v;
}

/* ---------- 部屋を使わずに、対局の画面に場面を描く ---------- */
// iPhone の字（ヒラギノ）は、かなも全角の幅。Windows の字はかなが約2割狭いので、幅の同じ字体で測る（yoko-choices.mjs と同じ）
const KANA = [['100 500', 'Regular'], ['600 900', 'Bold']].map(([w, f]) => `@font-face{font-family:"Hiragino Sans";src:local("Yu Gothic ${f}");font-weight:${w}}`).join('');
const LONG = Array.from({ length: 10 }, (_, i) => `なまえのながいひと${'一二三四五六七八九十'[i]}`); // 10文字
async function stage(ctx, { kana = false } = {}) {
  const box = await ctx.host.context().browser().newContext({ viewport: { width: 734, height: 342 }, deviceScaleFactor: 1, locale: 'ja-JP' }), p = await box.newPage();
  ctx.watchErr('描く画面', p);
  await box.addInitScript(([k, v]) => localStorage.setItem(k, v), [storeKey, ownerKey]); // 持ち主の端末のホームには遊びの札が並ぶので、画面の用意が済んだ目印にする
  await p.goto(ctx.base);
  await p.waitForFunction(() => document.querySelectorAll('.tile[data-id]').length > 50);
  await q(p, (css) => {
    document.getElementById('screen-home').hidden = true;
    document.getElementById('screen-play').hidden = false;
    document.getElementById('status').innerHTML = '<div style="height:150px">見出しの代わり</div>';
    document.head.insertAdjacentHTML('beforeend', `<style>${css}*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;transition:none!important}</style>`);
  }, kana ? KANA : '');
  const cdp = await box.newCDPSession(p);
  const resize = async ({ w, h, side = 0, b = 0, ad = 0 }) => { // side・b: 切り欠きの左右と下の余白 ／ ad: アプリ版の帯広告の高さ
    await p.setViewportSize({ width: w, height: h });
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: side || b ? { left: side, right: side, bottom: b } : {} });
    await q(p, (a) => document.documentElement.style.setProperty('--ad-h', `${a}px`), ad);
    await ctx.sleep(120);
  };
  return { p, resize, paint: (a) => q(p, paintIn, a), close: () => box.close() };
}
// 場面を作って描く（ページの中で動く）。手は席と種だけで決めるので、どの版でも同じ場面になる
async function paintIn({ id, n = 4, seed = 11, rules: over = {}, names = null }) {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const G = GAMES[id], box = document.getElementById('board'), rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...over };
  const put = (s, m) => G.apply(s, m) ?? s, referee = (s) => put(s, { p: -1, ...(G.referee(s)?.move ?? {}) });
  let s = G.init(n, seed, { rules });
  if (id === 'matchbo') s = referee(s); // 第1問
  if (id === 'hane') { s = referee(s); for (let i = 0; i < n * 2 && s.to !== 0; i++) s = put(s, { p: s.to, t: 'hit', n: s.k, ms: s.d }); } // 自分の番
  if (id === 'tataite') { // 答え合わせ
    s = referee(s);
    for (let p = 0; p < n; p++) s = put(s, { p, t: 'hand', r: s.r, h: ['g', 'c', 'p'][(p * 2 + seed + s.r) % 3] });
    s = referee(s);
    for (let p = 0; p < n; p++) s = put(s, { p, t: 'act', r: s.r, a: (p + seed) % 3 ? 'hit' : 'cover', ms: 400 + p * 37 });
    s = referee(s);
  }
  scrollTo(0, 0);
  document.getElementById('screen-play').dataset.game = id; // 盤の幅は遊びごとの決まり（style.css の [data-game]）
  box.replaceChildren();
  const no = Array(n).fill(false);
  G.render(box, s, { cpu: no, sub: no, away: no, watching: false, rules, hidden: [], canMove: G.canAct(s, 0), me: 0, fresh: false, stream: () => 0, onMove() {}, names: names ?? Array.from({ length: n }, (_, i) => (i ? `友だち${i}` : 'ホスト')) });
  await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 340))); }); // ページを送り終える（party.js の fitInView は長くて 0.3秒）
  return s.phase;
}

/* ---------- 見えない鬼ごっこ: 盤の上の端 ---------- */
async function oni(ctx, sizes) {
  const { ok } = ctx, S = await stage(ctx), out = {};
  let k = 0;
  for (const [w, h, font] of sizes) {
    await S.resize({ w, h });
    for (const n of [4, 6]) for (const grass of [false, true]) for (const onis of n > 4 ? [1, 2] : [1]) {
      const v = await q(S.p, async ([font, n, grass, onis]) => {
        const { GAMES } = await import(new URL('js/games/index.js', location.href).href), G = GAMES.oni, b = document.getElementById('board');
        document.getElementById('screen-play').dataset.game = 'oni';
        (window.__font ??= document.head.appendChild(document.createElement('style'))).textContent = font ? `* { font-family: ${font} !important; }` : '';
        const rules = { ...Object.fromEntries(G.settings.map((x) => [x.key, x.def])), grass, onis, cpu: 'normal' };
        const names = ['ホスト', 'ゲスト1', 'わたなべけんじろう', '🤖ポンコツ号', 'ゲスト4', '🤖カラクリ'].slice(0, n), tops = new Map(), cut = new Set(), wide = new Set();
        const rnd = Math.random; let r = 7919 * (n + onis * 10), count = 0, right = -Infinity, page = 0, same = 0, odd = 0;
        Math.random = () => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return r / 4294967296; }; // CPU の手も種で決める
        try {
          for (let g = 0; g < 2; g++) {
            let s = G.init(n, 100 + g, { rules });
            for (let k = 0; k < 200 && s.phase !== 'end'; k++) {
              if (s.oni2 !== undefined && s.O === s.O2) same++;
              for (const me of [0, 1, -1]) { // 2人の画面と観戦の画面
                G.render(b, s, { canMove: me >= 0 && G.canAct(s, me), onMove() {}, fresh: false, me, watching: me < 0, rules, gk: 'x', names, peek: null, peekIn: null });
                count++;
                const e = b.querySelector('.on-grid').getBoundingClientRect(), top = Math.round((e.top - b.getBoundingClientRect().top) * 10) / 10;
                tops.set(top, (tops.get(top) ?? 0) + 1);
                right = Math.max(right, e.right, b.querySelector('.on-grid').lastElementChild.getBoundingClientRect().right);
                const ws = [...b.querySelectorAll('.on-cell')].map((x) => x.getBoundingClientRect().width);
                odd = Math.max(odd, Math.max(...ws) - Math.min(...ws));
                for (const x of b.querySelectorAll('.cc-opp')) wide.add(Math.round(x.getBoundingClientRect().width));
                page = Math.max(page, document.documentElement.scrollWidth - innerWidth);
                for (const x of b.querySelectorAll('.cc-opp')) { const t = x.querySelector('.pt-extra'), g = document.createRange(); g.selectNodeContents(t); const a = g.getBoundingClientRect(), z = x.getBoundingClientRect(); if (a.right > z.right + 0.5 || a.left < z.left - 0.5) cut.add(t.textContent); }
              }
              let did = false;
              for (let i = 0; i < n; i++) if (G.canAct(s, i)) { const m = G.cpu(s, i, rules), t = m && G.apply(s, { ...m, p: i }); if (t) { s = t; did = true; } }
              if (!did) break;
            }
          }
        } finally { Math.random = rnd; }
        return { 描いた数: count, 上の端: [...tops], 右の端: Math.round(right), 画面: innerWidth, ページのはみ出し: page, 鬼2人が同じマス: same, マスの幅の差: Math.round(odd * 10) / 10, 札の幅: [...wide], 札の字のはみ出し: [...cut] };
      }, [font, n, grass, onis]);
      const name = `幅${w}${font ? '・幅の広い字' : ''}・${n}人${grass ? '・草むら' : ''}${onis > 1 ? '・鬼2人' : ''}`;
      px(name, v);
      if (v.描いた数 < 60 || (onis > 1 && !v.鬼2人が同じマス)) ok(`${++k} 前提: ${name}: 1局を最後まで描いた（鬼2人は同じマスから始まる）`, false, v);
      ok(`${++k} ${name}: だれが動いても、盤の上の端が動かない`, v.上の端.length === 1, v);
      ok(`${++k} ${name}: 盤が画面の右へはみ出さない・札の字が札からはみ出さない`, v.右の端 <= v.画面 && v.ページのはみ出し <= 0 && !v.札の字のはみ出し.length, v);
      ok(`${++k} ${name}: 盤のマスは、鬼が2人いるマスも同じ大きさ`, v.マスの幅の差 <= 1, v);
      ok(`${++k} ${name}: 上の札の幅が、「動いた」「草むら」などの言葉で変わらない`, v.札の幅.length === 1, v);
      out[name] = v.上の端[0][0];
    }
  }
  await S.close();
  return out;
}

/* ---------- 対局の途中で縦から横に向ける ---------- */
async function turn(ctx, id, phase, part) {
  const { ok } = ctx, c = await room(ctx, id, { names: ['ゲスト1', 'ゲスト2'], size: [390, 744] }), [g, other] = c.guests;
  const UP = { width: 390, height: 744 }, LAND = { width: 844, height: 340 };
  if (!ok('0 前提: 問題の場面になる', await beginHold(c, id, phase))) return null;
  await c.sleep(2500);
  const see = () => q(g, (part) => { const r = document.querySelector(`#board ${part}`).getBoundingClientRect(); return { 盤: [Math.round(r.top), Math.round(r.bottom)], 画面: innerHeight, 送り: Math.round(scrollY), 送った回数: window.__moves }; }, part);
  const inside = (ms) => waitFor(g, (part) => { const r = document.querySelector(`#board ${part}`).getBoundingClientRect(); return innerWidth > innerHeight && r.bottom <= innerHeight + 1 && r.top >= -6; }, part, ms);
  // 正しい答えを1つ送る（ページの中で動く）。g の画面に届いて描き直されるまで待ち、遅れて送る分（0.3秒）が済むまで見る
  const answer = async (p) => {
    const n = await q(g, () => window.__s.step);
    await q(p, async (id) => {
      const s = window.__s, o = window.__o;
      if (id === 'okane') { const { wanted } = await import(new URL('js/games/okane.js', location.href).href); o.onMove({ t: 'pay', q: s.q, ms: 5000, c: wanted(s, s.q) }); }
      if (id === 'kioku') o.onMove({ t: 'in', r: s.round, keys: s.seq.slice(0, 3) });
      if (id === 'eitango') o.onMove({ t: 'try', q: s.q, text: s.opts[s.q][0], ms: 5000, n: 1 });
    }, id);
    const came = await waitFor(g, (n) => window.__s.step > n, n, 8000);
    await c.sleep(700);
    return came;
  };
  await q(g, () => { window.__moves = 0; let y = scrollY; const f = () => { if (Math.abs(scrollY - y) > 1) { y = scrollY; window.__moves++; } requestAnimationFrame(f); }; f(); });
  px('縦', await see());
  await g.setViewportSize(LAND);
  ok('1 横に向けると、その場で盤の下まで画面に入る', await inside(4000), await see());
  await c.sleep(500);
  const a = await see();
  px('横', a);
  ok('2 送るのは1度だけ', a.送った回数 === 1, a);
  ok('3 前提: ほかの人の答えが届いた', await answer(c.host));
  const b = await see();
  ok('4 ほかの人が答えた描き直しでは、ページが動かない', b.送り === a.送り && b.送った回数 === a.送った回数, [a, b]);
  await q(g, () => scrollBy(0, -60));
  const mine = await see();
  ok('5 前提: 自分で60px 戻し、もう1人の答えも届いた', mine.送り === a.送り - 60 && await answer(other), [a, mine]);
  const d = await see();
  ok('6 自分で動かした所を、描き直しが引き戻さない', d.送り === mine.送り, [mine, d]);
  await g.setViewportSize(UP);
  await q(g, () => scrollTo(0, 0));
  await c.sleep(500);
  await g.setViewportSize(LAND);
  ok('7 縦に戻してから、もう一度横に向けても、盤の下まで画面に入る', await inside(4000), await see());
  px('もう一度横', await see());
  await c.close();
  return [a, b, d];
}

// 盤の上で指のページ送りができない遊び（party.js の fitOnce を直に呼ぶ3本）でも、問題の途中で横に向けると、その場で盤の下まで送る
async function turnFit(ctx) {
  const { ok } = ctx, out = {};
  let k = 0;
  for (const [id, name, part] of [['numtouch', '数字タッチ', '.nt-grid'], ['kotoba', 'ことばさがし', '.kt-grid'], ['tsunagi', '数字つなぎ', 'svg']]) {
    const c = await room(ctx, id, { names: ['ゲスト1'], size: [390, 744] }), [g] = c.guests;
    if (!ok(`${++k} 前提: ${name}が始まる`, await beginHold(c, id, 'open'))) { await c.close(); continue; }
    await c.sleep(1500);
    const at = () => q(g, (part) => { const r = document.querySelector(`#board ${part}`).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), innerHeight]; }, part);
    await g.setViewportSize({ width: 844, height: 340 });
    const fit = await waitFor(g, (part) => { const r = document.querySelector(`#board ${part}`).getBoundingClientRect(); return innerWidth > innerHeight && r.bottom <= innerHeight + 1 && r.top >= -6; }, part, 4000);
    ok(`${k} ${name}: 横に向けると、その場で盤の下まで画面に入る`, fit, out[name] = await at());
    await c.sleep(2500);
    const late = await at();
    ok(`${k} ${name}: そのあとは動かない`, late.join() === out[name].join(), [out[name], late]);
    await c.close();
  }
  return out;
}

// 札の幅をそろえた2つの遊びで、代わりに打っている CPU・応答なしの印が1行のまま（2行に割れると、盤が39px 下がった）
async function oniTag(ctx) {
  const { ok } = ctx, S = await stage(ctx), out = {};
  let k = 0;
  for (const [w, h] of [[390, 744], [320, 568], [844, 390]]) {
    await S.resize({ w, h });
    for (const [id, name, n] of [['oni', '見えない鬼ごっこ', 4], ['oni', '見えない鬼ごっこ', 6], ['race', '方眼紙レース', 4]]) {
      const v = await q(S.p, async ([id, n]) => {
        const { GAMES } = await import(new URL('js/games/index.js', location.href).href), G = GAMES[id], b = document.getElementById('board'), rules = Object.fromEntries(G.settings.map((x) => [x.key, x.def]));
        document.getElementById('screen-play').dataset.game = id;
        const names = ['ホスト', 'ゲスト1', 'わたなべけんじろう', '🤖ポンコツ号', 'ゲスト4', '🤖カラクリ'].slice(0, n), s = G.init(n, 101, { rules });
        const draw = (x) => { G.render(b, s, { canMove: false, onMove() {}, fresh: false, me: 0, rules, gk: 'x', names, peek: null, peekIn: null, sub: Array(n).fill(false), away: Array(n).fill(false), ...x }); return Math.round((b.querySelector('.on-grid, .rc-board').getBoundingClientRect().top - b.getBoundingClientRect().top) * 10) / 10; };
        const one = Array(n).fill(false).with(1, true), tag = () => { const t = b.querySelector('.cc-tag.away'), c = t.closest('.cc-opp'), g = document.createRange(); g.selectNodeContents(t); return { 段: new Set([...g.getClientRects()].map((r) => Math.round(r.top))).size, はみ出し: Math.round(Math.max(t.getBoundingClientRect().right - c.getBoundingClientRect().right, c.getBoundingClientRect().left - t.getBoundingClientRect().left)) }; };
        const a = draw(), c = [draw({ sub: one }), tag()], d = [draw({ away: one }), tag()];
        return { なし: a, 代わり: c, 応答なし: d };
      }, [id, n]);
      px(`${w} ${id}${n}`, v);
      ok(`${++k} ${name}${n}人・幅${w}: 「CPU が代わりに」「応答なし」が1行で、札からはみ出さない`, [v.代わり, v.応答なし].every((x) => x[1].段 === 1 && x[1].はみ出し <= 0), v);
      ok(`${k} ${name}${n}人・幅${w}: どちらの印でも、盤の下がり方は同じ`, Math.abs(v.代わり[0] - v.応答なし[0]) <= 1, v);
      out[`${id}${n}-${w}`] = [v.なし, v.代わり[0], v.応答なし[0]].join('/');
    }
  }
  return out;
}

/* ---------- 横向きの低い画面 ---------- */
async function landHanabi(ctx) {
  const { ok } = ctx;
  let k = 0;
  for (const kana of [true, false]) {
    const S = await stage(ctx, { kana });
    for (const s of [{ w: 568, h: 320 }, { w: 667, h: 331 }, { w: 844, h: 340, side: 47, b: 21 }, { w: 852, h: 343, side: 59, b: 21 }, { w: 874, h: 352, side: 62, b: 21 }, { w: 932, h: 380, side: 59, b: 21 }]) {
      await S.resize(s);
      await S.paint({ id: 'hanabi', seed: 70 + s.w });
      const v = await q(S.p, () => [...document.querySelectorAll('.hb-pick')].map((e) => {
        const t = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), b = e.getBoundingClientRect(); let w, name = null;
        while (!name && (w = t.nextNode())) if (/[ぁ-んァ-ヶ一-龠]/.test(w.data)) { const g = document.createRange(); g.selectNodeContents(w); name = [w.data.trim(), new Set([...g.getClientRects()].map((r) => Math.round(r.top))).size]; }
        return { 名前: name?.[0], 段: name?.[1], 札: [Math.round(b.width), Math.round(b.height)] };
      }));
      px(`${s.w}x${s.h}`, v);
      ok(`${++k} 打ち上げ花火 ${s.w}x${s.h}${kana ? '（iPhone の字の幅）' : ''}: 「ハート」も、ほかの形の名前も1行`, v.length >= 8 && v.some((x) => x.名前 === 'ハート') && v.every((x) => x.段 === 1), v);
    }
    await S.close();
  }
}
async function landMatchbo(ctx) {
  const { ok } = ctx, S = await stage(ctx, { kana: true });
  let k = 0;
  for (const s of [{ w: 568, h: 320 }, { w: 640, h: 360 }, { w: 667, h: 331 }, { w: 667, h: 375 }, { w: 844, h: 340, side: 47, b: 21 }, { w: 874, h: 352, side: 62, b: 21 }]) {
    await S.resize(s);
    const by = {};
    for (let i = 0; i < 9; i++) {
      await S.paint({ id: 'matchbo', seed: 5000 + i, rules: { take: true } });
      const v = await q(S.p, () => {
        const all = [...document.querySelectorAll('#board > .kj-wrap > *:not(.cc-opps), #board .mb-undo')].filter((e) => e.getBoundingClientRect().height > 1), low = Math.max(...all.map((e) => e.getBoundingClientRect().bottom)), u = document.querySelector('.mb-undo').getBoundingClientRect();
        return { 種類: document.querySelector('.mb-type').textContent, 下の端: Math.round(low), もとに戻す: [Math.round(u.top), Math.round(u.bottom)], 画面: innerHeight, お題の札: Math.round(document.querySelector('.kj-card').getBoundingClientRect().height) };
      });
      const kind = /動かす/.test(v.種類) ? '1本動かす' : 'ほか';
      if (!by[kind] || v.下の端 > by[kind].下の端) by[kind] = v;
    }
    px(`${s.w}x${s.h}`, by);
    ok(`${++k} マッチ棒 ${s.w}x${s.h}: 「1本動かす」の問題で、「もとに戻す」と案内の字が画面に入る`, by['1本動かす'] && by['1本動かす'].下の端 <= s.h + 1, by);
    ok(`${++k} マッチ棒 ${s.w}x${s.h}: 取る・足すの問題も、画面に入る`, by.ほか && by.ほか.下の端 <= s.h + 1, by);
  }
  await S.close();
}
async function landTataite(ctx) {
  const { ok } = ctx, S = await stage(ctx, { kana: true });
  let k = 0;
  for (const s of [{ w: 667, h: 331 }, { w: 667, h: 375 }, { w: 720, h: 360 }, { w: 844, h: 340, side: 47, b: 21 }, { w: 667, h: 375, ad: 50 }, { w: 844, h: 390, side: 47, b: 21, ad: 50 }]) {
    await S.resize(s);
    for (const n of [8, 10]) {
      await S.paint({ id: 'tataite', n, seed: 30 + n + s.w, names: LONG.slice(0, n) });
      const low = s.h - (s.ad ? s.ad + (s.b ?? 0) : 0);
      const v = await q(S.p, () => { const r = document.querySelector('.tt-results').getBoundingClientRect(), l = [...document.querySelectorAll('.tt-res')]; return { 結果の欄: [Math.round(r.top), Math.round(r.bottom)], いちばん下の組: Math.round(Math.max(...l.map((e) => e.getBoundingClientRect().bottom))), 組: l.length, 送り: Math.round(scrollY) }; });
      px(`${s.w}x${s.h}${s.ad ? '＋帯広告' : ''}・${n}人`, v, low);
      ok(`${++k} たたいて ${s.w}x${s.h}${s.ad ? '（帯広告 50px）' : ''}・${n}人・名前10文字: 答え合わせの全部の組が、秒の行まで画面に入る`, v.組 === n / 2 && v.結果の欄[0] >= -1 && Math.max(v.結果の欄[1], v.いちばん下の組) <= low + 1, [v, low]);
    }
  }
  await S.close();
}
async function landHane(ctx) {
  const { ok } = ctx, S = await stage(ctx);
  let k = 0;
  for (const s of [{ w: 1280, h: 540 }, { w: 1093, h: 510 }, { w: 844, h: 390 }]) {
    await S.resize(s);
    await S.paint({ id: 'hane', seed: 300 + s.w });
    const v = await q(S.p, () => { const c = document.querySelector('.hn-canvas'), b = c.getBoundingClientRect(); return { 絵の点: [c.width, c.height], 出る大きさ: [Math.round(b.width), Math.round(b.height)], 細かさ: devicePixelRatio }; });
    px(`${s.w}x${s.h}`, v);
    ok(`${++k} 羽根つき ${s.w}x${s.h}（細かさ1倍の画面）: 絵の点の数が、出る大きさより少なくない`, v.出る大きさ[0] > 100 && v.絵の点[0] >= v.出る大きさ[0] * v.細かさ - 1 && v.絵の点[1] >= v.出る大きさ[1] * v.細かさ - 1, v);
  }
  await S.close();
}
