// 番のある遊びで、番の無い場面（回の合間・光がたどる間・カード交換 など）にも順番の帯が残り、盤の上の端が動かないことの確かめ（2027-01-02。main.js の turnBand・statusHtml）。
// 流し方: node tools/run-checks.mjs tools/probes/waku0102-d.mjs [名前 …]（使い方は run-checks.mjs の先頭）
//   前の版で測るとき: PROBE_CHECK=<名前> node tools/play-two.mjs seesaw --guests 0 --no-start --app <前の版の app> --script tools/probes/waku0102-d.mjs
//   好きな遊びだけ測るとき（上の端の動きの表が出る）: HOP="poker:5:hands=5,taru:4:rounds=3" PROBE_CHECK=hop-env node tools/play-two.mjs …（<id>:<人数>:<鍵>=<値>+<鍵>=<値>。HOP_SIZE=375x667・HOP_OPT=beg,watch）
// 作り: 1つのブラウザの中に、遊びごとに別の部屋（作った人1人と CPU）を開き、CPU の間と進行役の待ちを詰めて、自分の手もゲームの cpu() に打たせる。
//   画面の描き替えごとに、盤（#board）の上の端・帯の高さ・見出しの字・局面の場面（phase）を見て、変わったときだけ書き留める。
import { q, waitFor, kit, grabState } from '../probe-kit.mjs';
import { ownerMark, ruleEvals } from '../play-common.mjs';

const { ownerKey, storeKey } = ownerMark();

// 遊びの部屋を、別の入れ物（保存が別々）のページで開く。seats = 人数（自分を入れて）
export async function openRoom(ctx, { id, seats = 0, rules = [], size = [390, 844], beginner = false, skin = null, calm = false }) {
  const bc = await ctx.host.context().browser().newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, locale: 'ja-JP', reducedMotion: calm ? 'reduce' : 'no-preference' });
  const p = await bc.newPage();
  p.setDefaultTimeout(15000);
  ctx.watchErr(id, p);
  await p.goto(ctx.base);
  await q(p, ([k, v, beg, skin]) => { localStorage.setItem(k, v); if (beg) localStorage.setItem('bg-beginner', '1'); if (skin) localStorage.setItem('bg-skin', skin); }, [storeKey, ownerKey, beginner, skin]);
  await p.goto(ctx.base);
  await p.waitForSelector('#game-list .tile');
  await p.click(`.game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`);
  await p.click('button:has-text("部屋を作る")');
  await p.fill('#ask-name', 'ホスト');
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#dock button:has-text("始める")');
  for (const r of ruleEvals(id, rules)) await p.evaluate(r.eval);
  const have = () => q(p, () => document.querySelectorAll('.seat-dots .seat:is(.man, .cpu)').length);
  for (let i = 0; seats && i < 10; i++) { // 席の丸で人数をそろえる
    const n = await have();
    if (!n || n >= seats) break;
    const plus = p.locator('[data-keep="cpu-plus"]');
    if (!(await plus.count())) break;
    await plus.first().click();
    await p.waitForTimeout(80);
  }
  return p;
}

// 始めて、描き替えごとの記録を始める。fast = CPU の間（ms。0 なら本物のまま）、gap = 番の無い場面の長さ（ms。自分でも CPU でも進めずに見せておくとき）
const arm = async (p, id, { fast = 60, gap = 0, auto = true } = {}) => {
  await grabState(p, id);
  await q(p, ([fast, gap, auto]) => {
    const G = window.__G;
    if (fast) {
      G.cpuDelay = (s) => (gap && G.turn(s) === null ? gap : fast);
      if (G.referee) { const r = G.referee; G.referee = function (s) { const x = r.call(this, s); return x && { ...x, ms: gap && G.turn(s) === null ? gap : Math.min(x.ms, 400) }; }; }
    }
    const rec = window.__rec = [];
    let last = '';
    const top = (e) => { let y = 0; for (; e; e = e.offsetParent) y += e.offsetTop; return y; };
    const tick = () => {
      requestAnimationFrame(tick);
      const s = window.__s, st = document.querySelector('#status'), b = document.querySelector('#board'), band = st?.querySelector(':scope > .turn-band');
      if (!s || !window.__o) return;
      const main = st.querySelector('.status-main');
      const e = {
        y: top(b), band: band ? band.offsetHeight : 0, cards: band?.querySelectorAll('.turn-card').length ?? 0, now: band?.querySelectorAll('.turn-card.now').length ?? 0, dots: band?.querySelectorAll('.turn-dots').length ?? 0,
        said: band?.querySelectorAll('.turn-said').length ?? 0, main: main?.textContent ?? '', mh: main?.offsetHeight ?? 0, sub: st.querySelectorAll('.status-sub').length,
        turn: G.turn(s), phase: s.phase ?? s.h?.phase ?? (s.match?.gap ? 'gap' : ''), res: !!G.result(s),
      };
      if (!e.res && window.__o.canMove) { // 自分の番に押す物（手札・ボタン）の、いちばん下の端（ページの上から）
        const L = [...document.querySelectorAll('#board button:not([disabled]), #board .playable, #board canvas, #board svg')].filter((x) => x.offsetParent !== null || x.ownerSVGElement === null).map((x) => x.getBoundingClientRect()).filter((x) => x.height);
        const w = (window.__low ??= {})[e.turn === null ? 'gap' : 'mine'] ??= { y: 0, low: 0 };
        w.y = Math.max(w.y, e.y); w.low = Math.max(w.low, ...L.map((x) => Math.round(x.bottom + scrollY)));
      }
      const k = JSON.stringify(e);
      if (k !== last) { last = k; rec.push({ t: Math.round(performance.now()), ...e }); }
    };
    requestAnimationFrame(tick);
    if (auto) {
      setInterval(() => { // 自分の手も打つ
        const s = window.__s, o = window.__o;
        if (window.__hold || !s || !o?.canMove || G.result(s) || (gap && G.turn(s) === null)) return;
        const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) };
        let m = null;
        try { m = G.cpu?.(s, o.me, rules, 0, false) ?? null; } catch { m = null; }
        if (m !== null && m !== undefined) o.onMove(m);
      }, 120);
    }
  }, [fast, gap, auto]);
};
export const begin = async (p, id, opt) => {
  await arm(p, id, opt);
  await p.click('#dock button:has-text("始める"):not([disabled])');
  return waitFor(p, () => !!window.__rec?.length, null, 15000);
};

// 記録を読む: 始まってから決着の直前までの、盤の上の端の動いた回数と幅
const readRec = async (p) => {
  const all = await q(p, () => window.__rec);
  const end = all.findIndex((e) => e.res);
  const L = end < 0 ? all : all.slice(0, end);
  const ys = L.map((e) => e.y);
  const moves = L.slice(1).map((e, i) => ({ d: e.y - L[i].y, a: L[i], b: e })).filter((x) => Math.abs(x.d) > 1);
  const kinds = {};
  const tag = (e) => `${e.turn === null ? '番なし' : e.now ? '番' : '帯なし'}/${e.phase}${e.said ? '/吹出' : ''}/帯${e.band}/字${e.mh}/行${e.sub}`;
  for (const m of moves) { const k = `${m.d > 0 ? '+' : ''}${m.d}px ${tag(m.a)} → ${tag(m.b)}`; kinds[k] = (kinds[k] ?? 0) + 1; }
  return {
    L, done: end >= 0, span: ys.length ? Math.max(...ys) - Math.min(...ys) : 0, n: moves.length, kinds,
    low: await q(p, () => window.__low ?? {}), idle: L.filter((e) => e.turn === null), noBand: L.filter((e) => !e.band).length,
    idleTexts: [...new Set(L.filter((e) => e.turn === null).map((e) => `${e.phase}:${e.mh}:${e.main}`))].slice(0, 8),
  };
};

const parse = (x) => { const [id, seats, r] = x.split(':'); return { id, seats: Number(seats) || 0, rules: r ? r.split('+') : [] }; };

// 1つの遊びを決着まで流して、動いた回数と幅を書き出す
async function hopOne(ctx, spec, opt = {}) {
  const name = `${spec.id}${spec.rules.length ? '（' + spec.rules.join('・') + '）' : ''}`;
  const p = await openRoom(ctx, { ...spec, ...opt });
  try {
    ctx.ok(`${name}: 始まる`, await begin(p, spec.id));
    const end = Date.now() + (opt.ms ?? 45000);
    while (Date.now() < end && ctx.timeLeft() > 4000 && !(await q(p, () => window.__rec.some((e) => e.res)))) await ctx.sleep(200);
    const r = await readRec(p);
    console.log(`表 | ${name} | ${r.L[0]?.cards || spec.seats}人 | 動いた ${r.n}回 | 幅 ${r.span}px | 番の無い場面 ${r.idle.length}（帯なし ${r.idle.filter((e) => !e.band).length}） | ${r.done ? '決着まで' : '途中まで'} | 描き替え ${r.L.length} ${['mine', 'gap'].filter((k) => r.low[k]).map((k) => ` | ${k === 'mine' ? '自分の番' : '番の無い間に押せるとき'}: 盤の上の端 最大${r.low[k].y}・押す物の下の端 最大${r.low[k].low}`).join('')}`);
    for (const [k, n] of Object.entries(r.kinds).sort((a, b) => b[1] - a[1]).slice(0, Number(process.env.HOP_KINDS) || 6)) console.log(`     ${n}回 ${k}`);
    if (r.idleTexts.length) console.log(`     番の無い場面の見出し: ${r.idleTexts.join(' ｜ ')}`);
    return { name, p, ...r };
  } finally { if (!opt.keep) await p.context().close(); }
}

// いくつかの遊びを、2つずつ同時に流す
async function hop(ctx, specs, opt = {}) {
  const out = [];
  const rest = specs.slice();
  await Promise.all([...Array(Math.min(2, specs.length))].map(async () => {
    while (rest.length) {
      const r = await hopOne(ctx, rest.shift(), opt);
      ctx.ok(`${r.name}: 始まりから決着の直前まで、盤の上の端が動かない（1px以内）`, r.L.length > 3 && r.span <= 1, { span: r.span, n: r.n, kinds: r.kinds });
      const bare = r.L.filter((e) => !e.band || e.cards !== r.L[0].cards || (e.turn === null ? e.now || e.dots : e.now !== 1));
      ctx.ok(`${r.name}: 帯はいつも出ていて、番の人だけが光る`, !bare.length, bare.slice(0, 3));
      if (opt.idle) ctx.ok(`${r.name}: 番の無い場面が出た`, r.idle.length > 0, r.L.length);
      out.push({ name: r.name, n: r.n, span: r.span, done: r.done });
    }
  }));
  return out;
}

const L = (...xs) => xs.map(parse);
const HOPS = {
  'gap-party': { specs: L('seesaw:4:games=3', 'taru:4:rounds=3', 'hitai:4:rounds=5'), opt: { idle: true } },
  'gap-cards': { specs: L('poker:4:hands=5', 'amida:3', 'colors:2:match=3+deal=5'), opt: { idle: true } },
  'gap-daifugo': { specs: L('daifugo:4:match=3'), opt: { idle: true } },
  'said': { specs: L('colors:4:deal=5', 'babanuki:4', 'sevens:5', 'daifugo:3') }, // だれかが打つたびに、吹き出しで帯の高さが変わらない
  'final': { specs: L('cloth:3', 'seesaw:2:games=3') }, // 最後の回（見出しの下線）で盤が動かない
  'beg': { specs: L('reversi:2', 'daifugo:3', 'colors:3:deal=5'), opt: { beginner: true } }, // 初心者マークの一言の行で盤が動かない
  'small': { specs: L('colors:4:match=3+deal=5', 'poker:4:hands=5'), opt: { idle: true, size: [320, 568] } },
};
if (process.env.HOP) HOPS['hop-env'] = { specs: process.env.HOP.split(',').map(parse), opt: { beginner: /beg/.test(process.env.HOP_OPT ?? ''), ...(process.env.HOP_SIZE ? { size: process.env.HOP_SIZE.split('x').map(Number) } : {}) } };

// 人2人と CPU のシーソー3回戦: 回の合間に途中から開いた画面（読み込み直し・観戦）でも同じ帯・番が無い間に「あなたのターン」が鳴らず、番が来たら1回だけ
async function view(ctx) {
  const { host, guests, ok, sleep } = ctx;
  const pages = [host, guests[0]];
  const band = (p) => q(p, () => { const b = document.querySelector('#status > .turn-band'); return b && { cards: b.querySelectorAll('.turn-card').length, now: b.querySelectorAll('.now').length, main: document.querySelector('#status .status-main')?.textContent }; });
  for (const p of pages) await q(p, () => {
    window.__fx = [];
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const e = n.nodeType === 1 && (n.matches('.turn-fx') ? n : n.querySelector('.turn-fx')); if (e) window.__fx.push({ turn: window.__G.turn(window.__s), me: window.__o.me, game: window.__s.game }); } }).observe(document.body, { childList: true, subtree: true });
  });
  await ctx.readyAll();
  await arm(guests[0], 'seesaw', { fast: 60, gap: 12000 });
  ok('始まる', await begin(host, 'seesaw', { fast: 60, gap: 12000 }));
  const gap = (p, ms = 30000) => waitFor(p, () => window.__s?.phase === 'gap', null, ms);
  ok('回の合間になる', (await gap(host)) && (await gap(guests[0])));
  await sleep(300);
  const a = [await band(host), await band(guests[0])], n = await q(host, () => window.__s.n);
  ok('回の合間: 2人の画面とも、だれも光らない帯が残る', n >= 3 && a.every((v) => v?.cards === n && !v.now), a);
  const before = await Promise.all(pages.map((p) => q(p, () => window.__fx.length)));
  const late = await ctx.join('見る人');
  await guests[0].reload();
  const shown = (p) => waitFor(p, (n) => document.querySelectorAll('#status > .turn-band .turn-card').length === n && !document.querySelector('#status > .turn-band .now'), n, 7000);
  const b = [await shown(late), await shown(guests[0])];
  const still = await q(host, () => window.__s.phase);
  ok('回の合間に来た観戦の人と、読み込み直した人の画面も同じ', b[0] && b[1] && still === 'gap', [b, still, await band(late), await band(guests[0])]);
  await arm(guests[0], 'seesaw', { fast: 60, gap: 12000 }); // 読み込み直すと、自分で打つ仕掛けも消えている
  const mid = await q(host, () => { window.__hold = true; return window.__fx.length; }); // ここからは自分では打たない（0.3秒より早く打つと、帯は出ないのが正しい）
  ok('回の合間に「あなたのターン」の帯が出ない', mid === before[0], [before, mid]);
  ok('次の回戦になる', await waitFor(host, () => window.__s?.phase === 'play' && window.__s.game === 1, null, 15000));
  const c = await waitFor(late, () => document.querySelectorAll('#status > .turn-band .now').length === 1, null, 5000);
  ok('番が戻ったら、1人だけ光る', c, await band(late));
  ok('自分の番が来る', await waitFor(host, () => window.__s?.game === 1 && window.__o.canMove, null, 20000));
  await sleep(2500);
  const fx = await q(host, () => window.__fx);
  ok('「あなたのターン」の帯は、自分の番が来たときに1回だけ', fx.every((x) => x.turn === x.me) && fx.filter((x) => x.game === 1).length === 1, fx);
  return { fx: fx.length };
}

export const checks = {
  ...Object.fromEntries(Object.entries(HOPS).map(([n, { specs }]) => [n, { game: specs[0].id, args: ['--guests', '0'], max: 300 }])),
  'view': { game: 'seesaw', args: ['--cpus', '1', '--rule', 'games=3'], max: 200 },
};
export default kit({ ...Object.fromEntries(Object.entries(HOPS).map(([n, { specs, opt }]) => [n, (ctx) => hop(ctx, specs, opt)])), view });
