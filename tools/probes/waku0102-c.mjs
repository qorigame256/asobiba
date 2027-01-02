// 盤のゲームで遊んでいる間に盤が上下に動かないか（2027-01-02。tools/probe-kit.mjs の形。まとめて流す: node tools/run-checks.mjs tools/probes/waku0102-c.mjs [名前 …]）
//   rows-<組> … 始めの1手から決着の直前まで、描き替えごとに盤の上の端の高さを書き留め、差が1px以内か。打つ人と観戦の人の画面を、幅390・320・字の大きさ「大きい」に割り当てて2局ずつ
//   ksn-room  … 光線の鏡の「もう1手！」（人2人と観戦の部屋で）: 光ったあとの同じ人の番で、光・「先」の印・鏡の動きが全部終わってからその人の出口の横に出て、打つと消える。光っていない番では出ない。
//               出ても盤・出口・置く鏡の段・下の段が動かない。描き直しで出直さない・動きを減らす設定では跳ねない・開き直した画面でも出る・待ったで消えて、打ち直すとまた出る
//   ksn-fit   … 同じ字が、幅320〜1280・横向き・盤を逆向きにした画面のどれでも、「先」の印・出口の印・盤・盤の右端と重ならない
//   ksn-local … 同じ画面の対局で1局を最後まで（光るたびに出て、決着した手では出ない。1手戻すと消え、もう一回で残らない）
//   sim-<組>  … 部屋を通さず、1つの画面に局面を次々に描いて同じことを測る（詳細設定・人数の多い組み合わせを短い時間で。かなの幅が広い iPhone の字の幅でも）
//   rows・sim … 測るだけ（NG にしない）。ROWS='shio;reversi:players=4,hide=true;…' で遊びと詳細設定を並べる（-long を付けると長い名前で）。直す前の版は APP=<フォルダ> で見せる
// 部屋は下の room（この台本が中継サーバーの代わりをする）なので、公開の中継サーバーには run-checks.mjs が開く1人の部屋しか増えない。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { GAMES, ownerMark, ruleEvals } from '../play-common.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [], g0 = ['--guests', '0', ...APP], max = 110;
// 組: [ゲーム, 詳細設定, 長い名前で]
const GROUPS = {
  shio: [['shio', []], ['shio', ['players=4', 'ebb=true']]],
  reversi: [['reversi', ['players=4']], ['reversi', ['size=6', 'corner=true']]],
  tasuu: [['tasuu', ['shift=true']], ['tasuu', ['players=4', 'together=true']]],
  omosa: [['omosa', ['burden=true']], ['omosa', ['wait=true']]],
  sukumi: [['sukumi', ['fuse=true']], ['mancala', []]],
  kabe: [['kabe', ['size=7']], ['kaisen', ['size=8']]],
  oni: [['oni', []], ['race', []]],
};
// 早回しの組（simAll）: 詳細設定ごとに、全部の局面を4つの大きさ・2つの字の幅・番の人と相手と観戦の見え方で描く
const SIMS = {
  a: 'shio;shio:players=3;shio:players=4;shio:players=4,ebb=true;shio:ebb=true;omosa;omosa:burden=true;omosa:wait=true;sukumi;sukumi:fuse=true;mancala;mancala:players=4;kabe:size=7;kabe:players=4,gate=true,size=7',
  b: 'reversi;reversi:players=4;reversi:players=3,hide=true;reversi:corner=true,size=6;tasuu:shift=true;tasuu:players=4,big=true,shift=true;tasuu:players=4,together=true;tasuu:players=3;yajirushi;yajirushi:slide=true',
  c: 'connect4:lastcol="on";connect4:pop="on",lastcol="on";gomoku:capture=true;gomoku:players=4;akari:players=3;akari:players=4,hide=true;akari:players=4,move=true;katamuki:players=4,pin=true;hasami:players=3,size=7;utsuri;cube4;tictactoe:size="gobble";tictactoe:size="vanish";tictactoe:players=4;kousen',
};
export const checks = { // 測るだけの rows・sim と撮るだけの shots は、run-checks.mjs では流さない（PROBE_CHECK で名指しする）
  'ksn-room': { game: 'tictactoe', args: g0, max }, 'ksn-fit': { game: 'tictactoe', args: g0, max }, 'ksn-local': { game: 'tictactoe', args: g0, max },
  ...Object.fromEntries([...Object.keys(GROUPS).map((k) => `rows-${k}`), ...Object.keys(SIMS).map((k) => `sim-${k}`)].map((k) => [k, { game: 'tictactoe', args: g0, max: 150 }])),
};
const parse = (t) => t.split(';').map((x) => { const [a, r] = x.split(':'), long = a.endsWith('-long'); return [a.replace('-long', ''), r ? r.split(',') : [], long]; });
export default kit({
  shots,
  sim: (c) => simAll(c, parse(process.env.ROWS ?? 'shio'), false),
  'ksn-room': ksnRoom, 'ksn-fit': ksnFit, 'ksn-local': ksnLocal,
  rows: (c) => rowsAll(c, parse(process.env.ROWS ?? 'shio'), false),
  ...Object.fromEntries(Object.entries(GROUPS).map(([k, L]) => [`rows-${k}`, (c) => rowsAll(c, L, true)])),
  ...Object.fromEntries(Object.entries(SIMS).map(([k, t]) => [`sim-${k}`, (c) => simAll(c, parse(t), true)])),
});

/* ---------- 部屋（中継サーバーの代わりをこの台本がする） ---------- */
// unverified-0101-g4.mjs の localRoom と違い、人ごとに別の入れ物（＝別の窓）で開く。同じ入れ物の2枚目からは裏のタブになり、描き替えが1秒に1回ほどに落ちて、描き替えごとの記録も自動で打つ間も止まった
const FAKE_MQTT = `window.mqtt = { connect() {
  const ls = {}; let topic = null, open = true;
  const emit = (e, ...a) => (ls[e] || []).forEach((f) => f(...a));
  (window.__bus ??= []).push((t, p) => { if (open && t === topic) emit('message', t, p); });
  const c = { on(e, f) { (ls[e] = ls[e] || []).push(f); return c; }, subscribe(t, o, cb) { topic = t; setTimeout(() => cb && cb(null), 5); },
    publish(t, p) { if (open) window.__pub(t, p); }, end() { open = false; }, stream: { destroy() {} } };
  setTimeout(() => emit('connect'), 10); return c; } };`;
const { ownerKey, storeKey } = ownerMark();
// 部屋を作り、names の人を入れて待合室で止める。sizes[i] = [幅, 高さ, 字の大きさ「大きい」]。返す物は ctx と同じ形
async function room(ctx, id, { rules = [], names = [], me = 'ホスト', sizes, cpus = 0, ls = {}, dsf = 1 }) {
  const browser = ctx.host.context().browser(), boxes = [], all = [];
  const open = async (i, mine) => {
    const [w, h, big] = sizes[i % sizes.length], box = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, locale: 'ja-JP' });
    boxes.push(box);
    await box.route(/mqtt(\.min)?\.js/, (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE_MQTT }));
    await box.exposeFunction('__pub', (t, m) => { for (const p of all) p.evaluate(([t, m]) => { for (const f of window.__bus ?? []) f(t, m); }, [t, m]).catch(() => {}); });
    await box.addInitScript((o) => { if (!sessionStorage.__set) { sessionStorage.__set = 1; for (const [k, v] of Object.entries(o)) localStorage.setItem(k, v); } }, { ...ls, ...(big ? { 'bg-view': JSON.stringify({ big: true }) } : {}), ...mine });
    const p = await box.newPage();
    p.setDefaultTimeout(15000);
    ctx.watchErr(`${id}の${i ? names[i - 1] : 'ホスト'}`, p);
    all.push(p);
    return p;
  };
  const enter = async (p, name) => { await p.fill('#ask-name', name); await p.press('#ask-name', 'Enter'); };
  const host = await open(0, { [storeKey]: ownerKey });
  await host.goto(ctx.base);
  await host.click(`.game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`);
  await host.click('button:has-text("部屋を作る")');
  await enter(host, me);
  await host.waitForSelector('#dock button:has-text("始める")');
  for (const x of ruleEvals(id, rules)) await host.evaluate(x.eval);
  const code = new URL(host.url()).searchParams.get('room'), guests = [];
  for (const [i, name] of names.entries()) {
    const p = await open(i + 1, {});
    await p.goto(`${ctx.base}?room=${code}`);
    await enter(p, name);
    await p.waitForSelector('#screen-play:not([hidden])');
    guests.push(p);
  }
  for (let i = 0; i < cpus; i++) { await host.click('[data-keep="cpu-plus"]'); await ctx.sleep(120); }
  for (const x of ruleEvals(id, rules)) await host.evaluate(x.eval); // 人が入ると人数の設定が増えるので、決め直す
  const readyAll = async () => { for (const p of guests) await p.click('#dock button:has-text("準備OK")', { timeout: 1500 }).catch(() => {}); };
  return { ...ctx, game: id, host, guests, pages: [host, ...guests], readyAll, close: () => Promise.all(boxes.map((b) => b.close().catch(() => {}))) };
}

/* ---------- 盤の上の端の高さ ---------- */
const SEL = { shio: '.sio-grid', omosa: '.sg-grid', akari: '.ak-grid', kousen: '.ksn-grid', kabe: '.kw-frame', yajirushi: '.yj-frame', katamuki: '.ktm-frame', cube4: '.cb-top', kaisen: '.ks-grid', billiards: 'canvas', hasami: '.sg-grid', shogi: '.sg-grid', race: '.rc-board', oni: '.on-grid', sukumi: '.sk-grid', tasuu: '.tsu-row', utsuri: '.ut-grid' };
// 打つ人・観戦の人の画面の大きさ（[幅, 高さ, 字の大きさ「大きい」]）。2局で入れ替えて、どちらの画面でも4つの大きさを見る
const SIZES = [[390, 844, false], [320, 568, true], [320, 568, false], [390, 844, true]];
const LONG = ['ながいなまえのひとです', 'わたなべけんじろうさま', 'さいとうゆうたろうくん', 'かんせんするひとのなま'];

// 描き替えごとに、盤の上の端（ページの頭から）・見出し・順番の帯の高さを見て、変わったら window.__rows に書き留める。決着したら止める
const armRows = (p, sel) => q(p, (sel) => {
  window.__rows = [];
  window.__n = 0;
  window.__endTop = null;
  let last = null, seen = null;
  const f = () => {
    const s = window.__s, G = window.__G;
    if (s && s !== seen) { seen = s; const j = JSON.stringify(s); if (j !== window.__sj) { window.__sj = j; window.__n++; } }
    if (s?.phase === 'place') { requestAnimationFrame(f); return; } // 海戦ゲームの船を並べる間は、盤でなく並べる場所が出ている（撃ち合いが始まってから測る）
    const e = [...document.querySelectorAll('#board')].map((b) => b.querySelector(sel) ?? b)[0];
    if (s && (G.result?.(s) || s.phase === 'end')) { window.__endTop ??= e ? Math.round((e.getBoundingClientRect().top + scrollY) * 10) / 10 : null; return; } // 決着の手を描いた最初のコマの高さ（見るだけ）
    if (s && e) {
      const b = e.getBoundingClientRect(), st = document.querySelector('#status'), h = (x) => (x ? x.getBoundingClientRect().height : 0);
      const v = { n: window.__n, top: Math.round((b.top + scrollY) * 10) / 10, head: Math.round(h(st.querySelector('.status-main')) * 10) / 10, band: Math.round(h(st.querySelector('.turn-band')) * 10) / 10, judge: h(st.querySelector('.judge-bar')) ? Math.round((h(st.querySelector('.judge-bar')) + 6) * 10) / 10 : 0, up: [...(e.parentElement?.closest('#board') ? e.closest('#board > *').parentElement === e.parentElement ? e.parentElement.children : e.closest('#board > *').children : [])].filter((x) => x.getBoundingClientRect().top < b.top && !x.contains(e)).map((x) => `${x.className || x.tagName}:${Math.round(x.getBoundingClientRect().height)}「${x.textContent.slice(0, 60)}」`).join(' '), txt: [...st.children].filter((x) => !x.matches('.turn-band, .judge-bar')).map((x) => x.innerText.replace(/\n/g, '⏎')).join(' ｜ ').slice(0, 170) };
      if (!last || Math.abs(last.top - v.top) > 0.4) { window.__rows.push(v); last = v; } else if (last.txt !== v.txt) window.__txt = v.txt;
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}, sel);

// 自分の番なら、ゲームの cpu() と同じ考え方の手を 0.14秒おきに打つ。詳細設定の手（引き潮・待つ・動かす・パス など）は CPU があまり使わないので、3手に1回はそちらを選ぶ
const autoPlay = (p, rules, gap) => q(p, ([rules, gap]) => {
  const G = window.__G, R = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...rules, cpu: 'weak' };
  const rare = {
    shio: (s) => (s.ebb?.[s.turn] && s.tide >= 1 ? [3 * 49] : []), omosa: (s) => (s.wait?.[s.turn] ? [36 * 36] : []), dots: (s) => (s.passes?.[s.turn] ? [-1] : []),
    tasuu: (s) => [...(s.shift ? window.__T.shiftMoves(s) : []), ...(s.big ? [0, 1, 2, 3, 4].map((z) => z + 10) : [])],
    akari: (s) => (s.mv && !s.mv[s.turn] ? s.order.filter((c) => s.lamps[c] === s.turn).flatMap((c) => [10000 + c * 100 + ((c * 7 + 3) % 81)]) : []),
  }[G.id];
  let was = null, tries = 0;
  window.__auto = setInterval(() => {
    const s = window.__s, o = window.__o;
    if (!s || !o?.canMove || (s === was && ++tries % 6) || G.result?.(s)) return;
    was = s;
    let m = null;
    const L = rare && Math.random() < 0.34 ? rare(s).filter((x) => G.apply(s, x)) : [];
    if (L.length) m = L[Math.floor(Math.random() * L.length)];
    else m = G.cpu?.(s, o.me, { ...R, ...(s.rules ?? {}) });
    if (m !== null && m !== undefined) o.onMove(m);
  }, gap);
}, [rules, gap]);

// 人4人の部屋を1つ作り、「ゲームを変える」で次の遊びへ替えながら測る（遊ぶ人が2人なら、残りの2人は観戦）
async function oneGame(ctx, c, id, rules, turn, gap) {
  const n = Number(rules.find((r) => r.startsWith('players='))?.slice(8)) || (GAMES[id].multi ? 4 : 2);
  await q(c.host, (id) => {
    if (document.getElementById('screen-play').classList.contains('in-lobby') && document.querySelector('#board')?.dataset.g === id) return;
    const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click();
    [...document.querySelectorAll('button')].find((b) => b.textContent.includes('ゲームを変える') && !b.closest('.invite-pop'))?.click();
  }, id);
  await c.host.waitForSelector('.picker-pop:not(.closing) [data-id]');
  await q(c.host, (id) => document.querySelector(`.picker-pop:not(.closing) [data-id="${id}"]`).click(), id);
  await c.host.click('.ask-pop button.primary, .confirm-pop button.primary', { timeout: 300 }).catch(() => {});
  for (const p of c.pages) await waitFor(p, () => document.getElementById('screen-play').classList.contains('in-lobby'), null, 8000);
  await ctx.sleep(250);
  for (const x of ruleEvals(id, rules)) await c.host.evaluate(x.eval); // 人が入ると人数の設定が増えるので、いつも決め直す
  const sizes = c.pages.map((_, i) => SIZES[(i + turn * 2 + (i >= n ? 2 - (n % 2) : 0)) % 4]);
  for (const [i, p] of c.pages.entries()) {
    await p.setViewportSize({ width: sizes[i][0], height: sizes[i][1] });
    await q(p, (b) => { document.documentElement.classList.toggle('big-text', b); window.__s = null; window.__o = null; clearInterval(window.__auto); }, sizes[i][2]);
    await grabState(p, id);
    await q(p, async (id) => { window.__G = (await import(new URL('js/games/index.js', location.href).href)).GAMES[id]; window.__T = await import(new URL('js/games/tasuu.js', location.href).href); }, id);
  }
  await startGame({ ...c, readyAll: () => Promise.all(c.guests.map((p) => p.click('#dock button:has-text("準備OK")', { timeout: 1200 }).catch(() => {}))) });
  for (const p of c.pages) await waitFor(p, () => !!window.__o, null, 12000);
  await ctx.sleep(1500); // 席の紹介が済むころまで
  const obj = Object.fromEntries(rules.map((r) => { const [k, v] = r.split('='); let x; try { x = JSON.parse(v); } catch { x = v; } return [k, x]; }));
  await Promise.all(c.pages.map((p) => armRows(p, SEL[id] ?? '#nothing')));
  await ctx.sleep(100);
  await Promise.all(c.pages.map((p) => autoPlay(p, obj, gap)));
  const limit = Math.min(Number(process.env.ROWS_MS) || 22000, ctx.timeLeft() - 4000);
  const ended = await waitFor(c.host, () => !!window.__G.result?.(window.__s) || window.__s.phase === 'end', null, Math.max(1000, limit));
  const out = [];
  for (const [i, p] of c.pages.entries()) {
    const v = await q(p, () => { clearInterval(window.__auto); return { rows: window.__rows, n: window.__n, me: window.__o.me, end: window.__endTop }; });
    const tops = v.rows.map((x) => x.top), rest = v.rows.map((x) => x.top - x.head - x.band), own = v.rows.map((x) => x.top - x.judge);
    out.push({ who: v.me >= 0 && v.me !== null ? `${v.me + 1}番手` : '観戦', size: `${sizes[i][0]}${sizes[i][2] ? '大' : ''}`, n: v.n, diff: Math.round((Math.max(...tops) - Math.min(...tops)) * 10) / 10, own: Math.round((Math.max(...own) - Math.min(...own)) * 10) / 10, rest: Math.round((Math.max(...rest) - Math.min(...rest)) * 10) / 10, times: v.rows.length - 1, rows: v.rows, end: v.end === null || !tops.length ? null : Math.round((v.end - tops.at(-1)) * 10) / 10 });
  }
  if (process.env.ROWS_SHOT) for (const [i, p] of c.pages.entries()) await c.shot(p, `rows-${id}-${rules.join('_').replace(/[=,]/g, '')}-${turn}-${i}`);
  return { ended, out };
}

async function rowsAll(ctx, list, strict) {
  const all = {}, gap = Number(process.env.ROWS_GAP) || 140, turns = Number(process.env.ROWS_TURNS) || 2;
  let c = null, was = null;
  for (const [id, more, long] of list) for (let t = 0; t < turns; t++) {
    const rules = GAMES[id].settings?.some((s) => s.key === 'players') && !more.some((r) => r.startsWith('players=')) ? ['players=2', ...more] : more;
    if (!c || was !== !!long) { await c?.close(); c = await room(ctx, id, { names: long ? LONG.slice(1) : ['ゲスト1', 'ゲスト2', 'ゲスト3'], me: long ? LONG[0] : 'ホスト', sizes: [[390, 844, false]] }); was = !!long; }
    const tag = `${id}${more.length ? ':' + more.join(',') : ''}${long ? '（長い名前）' : ''}#${t + 1}`;
    if (ctx.timeLeft() < 9000) { ctx.overTime(`${tag} から先`); break; }
    const { ended, out } = await oneGame(ctx, c, id, rules, t, gap);
    all[tag] = out;
    console.log(`== ${tag}  ${ended ? '決着まで' : '途中まで'}・${Math.max(...out.map((o) => o.n))}手  ` + out.map((o) => `${o.who}${o.size} 差${o.diff}（見出しと帯を除く${o.rest}）${o.times}回 決着の手で${o.end}`).join(' ／ '));
    if (!strict || out.some((o) => o.own > 1)) {
      const shown = new Set();
      for (const o of out) for (let i = 1; i < o.rows.length; i++) {
        const a = o.rows[i - 1], b = o.rows[i], k = `${b.txt}${b.up}`.replace(/\d+/g, 'N');
        if (shown.has(k) || shown.size >= (Number(process.env.ROWS_SHOW) || 5)) continue;
        shown.add(k);
        console.log(`   ${o.who}${o.size} ${b.n}手目 ${a.top}→${b.top}（見出し${a.head}→${b.head} 帯${a.band}→${b.band}）\n      前: ${a.txt}\n      後: ${b.txt}${a.up !== b.up ? `\n      盤の上: ${a.up}\n          → ${b.up}` : ''}`);
      }
    }
    // own: 観戦の人の形勢の帯（main.js の judgeBar。数えられる局面になってから出る）の分は除く
    if (strict) for (const o of out) ctx.ok(`${tag} ${o.who}・幅${o.size}: 盤の上の端が始めから決着の前まで同じ高さ`, o.own <= 1 && o.n > 3, { 差: o.diff, 形勢の帯を除く: o.own, 回: o.times, 手: o.n });
  }
  return Object.fromEntries(Object.entries(all).map(([k, L]) => [k, L.map((o) => `${o.who}${o.size}:${o.diff}/${o.rest}×${o.times}`).join(' ')]));
}

/* ---------- 早回し: 部屋を通さず、1つの画面に局面を次々に描いて盤の高さを測る ---------- */
// 対局の画面（マルバツの部屋）の状態の欄の2段目と盤だけを、その遊びの info と render で描き替える。大きさごとに、全部の局面を番の人・相手・観戦の見え方で描き、#status の上から盤の上の端までの長さが
// 始めから決着の前まで同じかを見る（見出しの行は「あなたのターン」の1行のまま）。wide を付けると、かなが1文字分の幅を取る字（iPhone の字と同じ幅）で測る
const simOne = (p, id, rules, games, wide) => q(p, async ([id, rules, games, wide, sel]) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href), T = await import(new URL('js/games/tasuu.js', location.href).href);
  const G = GAMES[id], R = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...rules, cpu: 'weak' };
  const rare = {
    shio: (s) => (s.ebb?.[s.turn] && s.tide >= 1 ? [3 * 49] : []), omosa: (s) => (s.wait?.[s.turn] ? [36 * 36] : []), dots: (s) => (s.passes?.[s.turn] ? [-1] : []),
    tasuu: (s) => [...(s.shift ? T.shiftMoves(s) : []), ...(s.big ? [0, 1, 2, 3, 4].map((z) => z + 10) : [])],
    akari: (s) => (s.mv && !s.mv[s.turn] ? s.order.filter((c) => s.lamps[c] === s.turn).flatMap((c) => [10000 + c * 100 + ((c * 7 + 3) % 81)]) : []),
  }[id];
  if (!window.__sim || window.__sim.key !== id + JSON.stringify(R)) {
    const list = [];
    for (let g = 0; g < games; g++) {
      let s = G.init({ rules: R, seed: 1234 + g * 7919, n: R.players ?? 2 });
      for (let k = 0; k < 400 && !G.result(s); k++) {
        list.push([s, g, k]);
        const L = rare && Math.random() < 0.3 ? rare(s).filter((x) => G.apply(s, x)) : [];
        const m = L.length ? L[Math.floor(Math.random() * L.length)] : G.cpu(s, s.turn, R), t = G.apply(s, m);
        if (!t) break;
        s = t;
      }
    }
    window.__sim = { key: id + JSON.stringify(R), list };
  }
  const st = document.getElementById('status'), b = document.getElementById('board'), scr = document.getElementById('screen-play'), keep = [st.innerHTML, b.className, scr.dataset.game];
  const css = document.createElement('style');
  if (wide) { css.textContent = '* { font-family: "MS Gothic", monospace !important; }'; document.head.append(css); }
  scr.dataset.game = id;
  const out = [];
  const n = R.players ?? 2;
  for (const me of [0, 1, -1]) {
    const seen = new Map();
    for (const [s, g, k] of window.__sim.list) {
      const t = G.turn(s), info = G.info?.(s);
      st.innerHTML = '<div class="status-main">あなたのターン</div>' + (info ? `<div class="status-sub">${info}</div>` : '');
      b.dataset.seats = n;
      G.render(b, s, { canMove: t === me, onMove() {}, fresh: false, me: me < 0 ? -1 : me, rules: R, gk: 'sim' + g, names: ['ホスト', 'ゲスト1', 'ゲスト2', 'ゲスト3'].slice(0, n), peek: null, peekIn: null });
      const e = b.querySelector(sel) ?? b, y = Math.round((e.getBoundingClientRect().top - st.getBoundingClientRect().top) * 10) / 10;
      if (!seen.has(y)) seen.set(y, { c: 0, at: `${g + 1}局${k}手`, txt: st.innerText.replace(/^[^\n]*\n?/, '').replace(/\n/g, '⏎').slice(0, 130), bar: [...b.children].slice(0, 3).map((x) => x.className + ':' + Math.round(x.getBoundingClientRect().height)).join(' ') });
      seen.get(y).c++;
    }
    out.push({ me, ys: [...seen].sort((x, y) => x[0] - y[0]) });
  }
  const w = (() => { const d = document.createElement('div'); d.className = 'status-sub'; st.append(d); const z = getComputedStyle(d).fontSize, r = [Math.round(d.getBoundingClientRect().width), z]; return r; })();
  st.innerHTML = keep[0]; scr.dataset.game = keep[2]; b.innerHTML = ''; b.className = keep[1];
  css.remove();
  return { out, states: window.__sim.list.length, w };
}, [id, rules, games, wide, SEL[id] ?? '#nothing']);

async function simAll(ctx, list, strict) {
  const p = ctx.host, res = {}, games = Number(process.env.SIM_GAMES) || 3;
  await startGame(ctx);
  await ctx.sleep(2600);
  for (const [id, more] of list) {
    const obj = Object.fromEntries(more.map((r) => { const [k, v] = r.split('='); let x; try { x = JSON.parse(v); } catch { x = v; } return [k, x]; })), tag = `${id}${more.length ? ':' + more.join(',') : ''}`;
    if (GAMES[id].settings?.some((s) => s.key === 'players')) obj.players ??= 2;
    const line = [];
    for (const [w, h, big] of SIZES) {
      if (ctx.timeLeft() < 3000) { ctx.overTime(tag); return res; }
      await p.setViewportSize({ width: w, height: h });
      await q(p, (b) => document.documentElement.classList.toggle('big-text', b), big);
      for (const wide of [false, true]) {
        const v = await simOne(p, id, obj, Math.max(games, id === 'omosa' ? 6 : 1), wide), size = `${w}${big ? '大' : ''}${wide ? '全' : ''}`;
        for (const { me, ys } of v.out) {
          const d = ys.length ? Math.round((ys.at(-1)[0] - ys[0][0]) * 10) / 10 : 0, who = me < 0 ? '観戦' : `${me + 1}番手`;
          line.push(`${size}${who}:${d}`);
          if (strict) ctx.ok(`${tag} 幅${size}・${who}: どの局面でも盤の上の端が同じ高さ（${v.states}局面）`, d <= 1 && v.states > 5, ys);
          else if (d > 1 && process.env.SIM_SHOW !== '0') console.log(`   ${tag} 幅${size}（字の幅 ${v.w}）${who}: ` + ys.map(([y, x]) => `\n      ${y} ×${x.c} ${x.at}「${x.txt}」 ${x.bar}`).join(''));
        }
      }
    }
    res[tag] = line.filter((x) => !x.endsWith(':0')).join(' ') || '0';
    console.log(`== ${tag}  ${res[tag]}`);
  }
  return res;
}

/* ---------- 絵: 同じ局面を「自分の番」「相手の番」「一言が出た手」で描いて撮る（直す前の版と並べて見るため。--app を付けて2回流す） ---------- */
// SHOTS='id:鍵=値;…'（書き方は ROWS と同じ）。乱数をそろえて打たせるので、CPU と決まりが同じなら前の版でも同じ局面になる
async function shots(ctx) {
  const p = ctx.host, n0 = Number(process.env.SHOTS_W) || 390;
  await startGame(ctx);
  await ctx.sleep(2600);
  await p.setViewportSize({ width: n0, height: 900 });
  await q(p, (b) => document.documentElement.classList.toggle('big-text', b), !!process.env.SHOTS_BIG);
  if (process.env.SHOTS_CSS) await p.addStyleTag({ content: process.env.SHOTS_CSS });
  if (process.env.SHOTS_SKIN) await q(p, (v) => { document.documentElement.dataset.skin = v; }, process.env.SHOTS_SKIN);
  for (const [id, more] of parse(process.env.SHOTS ?? 'shio')) {
    const obj = Object.fromEntries(more.map((r) => { const [k, v] = r.split('='); let x; try { x = JSON.parse(v); } catch { x = v; } return [k, x]; }));
    if (GAMES[id].settings?.some((s) => s.key === 'players')) obj.players ??= 2;
    for (const view of ['mine', 'other', 'note']) {
      const box = await q(p, async ([id, rules, view]) => {
        const { GAMES } = await import(new URL('js/games/index.js', location.href).href), G = GAMES[id], R = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...rules, cpu: 'weak' };
        const was = Math.random; let r = 20270102;
        Math.random = () => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return r / 4294967296; };
        const rare = { shio: (s) => (s.ebb?.[s.turn] && s.tide >= 1 ? 3 * 49 : null), omosa: (s) => (s.wait?.[s.turn] ? 36 * 36 : null) }[id];
        let s = G.init({ rules: R, seed: 777, n: R.players ?? 2 }), pick = null;
        const sub = (x) => (G.info?.(x) ?? '').replace(/^[\s\S]*?<\/span>(?=<br>)/, '');
        for (let k = 0; k < 300 && !G.result(s); k++) {
          const m = k > 3 && rare && Math.random() < 0.3 && rare(s) !== null ? rare(s) : G.cpu(s, s.turn, R), t = G.apply(s, m);
          if (!t || G.result(t)) break;
          s = t;
          const said = id === 'kousen' ? s.ply % 2 === 0 && s.lit > 0 : /(流され|潮を1段|潮が上がった|はさめ|角を取|もう1回|待った|取られて|取られた|あいこ|動かした|置けません|とった)/.test(G.info?.(s) ?? '');
          if (k > 5 && (view === 'note' ? said : !said)) { pick = s; break; }
        }
        Math.random = was;
        s = pick ?? s;
        const t = G.turn(s), me = view === 'other' ? (t + 1) % (R.players ?? 2) : t, st = document.getElementById('status'), b = document.getElementById('board'), info = G.info?.(s);
        document.getElementById('screen-play').dataset.game = id;
        st.innerHTML = `<div class="status-main">${me === t ? 'あなたのターン' : 'ゲスト1のターン…'}</div>` + (info ? `<div class="status-sub">${info}</div>` : '');
        b.dataset.seats = R.players ?? 2;
        G.render(b, s, { canMove: me === t, onMove() {}, fresh: false, me, rules: R, gk: 'shot', names: ['ホスト', 'ゲスト1', 'ゲスト2', 'ゲスト3'].slice(0, R.players ?? 2), peek: null, peekIn: null });
        scrollTo(0, 0);
        const a = st.getBoundingClientRect();
        return { x: 0, y: Math.max(0, a.top - 6), width: innerWidth, height: id === 'kousen' ? 640 : 400 }; // 光線の鏡は、番の人の出口が盤の下
      }, [id, obj, view]);
      await ctx.sleep(300);
      await p.screenshot({ path: `${process.env.SHOTS_OUT ?? '.'}/${id}-${more.join('_').replace(/[=,"]/g, '')}-${view}.png`, clip: box });
    }
  }
}

/* ---------- 光線の鏡の「もう1手！」 ---------- */
// 描き替えごとに、字（.ksn-again）の濃さ・だれの出口か・ほかに動いている物・盤と出口と下の段の場所を書き留める
const ksnArm = (p) => q(p, () => {
  window.__k = [];
  const id = (window.__kid = (window.__kid ?? 0) + 1), at = (e) => { const b = e?.getBoundingClientRect(); return b ? [b.left, b.top + scrollY, b.width, b.height].map((v) => Math.round(v * 10) / 10).join() : '-'; };
  const f = () => {
    if (window.__kid !== id) return;
    const s = window.__s, a = document.querySelector('#board .ksn-again');
    if (s) {
      const run = document.getElementById('board').getAnimations({ subtree: true }).filter((x) => x.playState === 'running' && !x.effect.target.closest('.ksn-again') && x.effect.getComputedTiming().iterations !== Infinity && x.effect.getComputedTiming().progress !== null).map((x) => x.effect.target.className.baseVal ?? x.effect.target.className);
      const beam = [...document.querySelectorAll('.ksn-ov polyline.go')].some((e) => e.getAnimations().some((x) => x.playState === 'running'));
      window.__k.push({ t: performance.now(), ply: s.ply, lit: s.lit, turn: s.turn, over: !!s.won, n: document.querySelectorAll('.ksn-again').length, op: a ? Number(getComputedStyle(a).opacity) : null, sc: a ? new DOMMatrixReadOnly(getComputedStyle(a).transform).a : null, cls: a?.className, txt: a?.textContent,
        who: a ? (a.parentElement.matches('.ksn-lamp.p1') ? 1 : 0) : null, sen: a ? !!a.parentElement.querySelector('.ksn-sen') : null, run: run.length, runs: run.slice(0, 2).join('/'), beam,
        box: [at(document.querySelector('.ksn-grid')), ...[...document.querySelectorAll('.ksn-lamp')].map(at), at(document.querySelector('.ksn-pick')), at(document.getElementById('controls'))].join(' | ') });
    }
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
const ksnTake = (p) => q(p, () => window.__k.splice(0));
const ksnSeen = (L) => L.filter((x) => x.op !== null && x.op > 0.02);
const seatOf = async (pages, seat) => { for (const p of pages) if ((await q(p, () => window.__o.me)) === seat) return p; return null; };
// 番の人の画面から m を打ち、全部の画面に届くまで待つ
async function ksnPlay(c, m) {
  const n = await q(c.host, () => window.__s.ply), p = await seatOf(c.pages, await q(c.host, () => window.__s.turn));
  await q(p, (m) => window.__o.onMove(m), m);
  const got = await Promise.all(c.pages.map((x) => waitFor(x, (n) => window.__s.ply > n, n, 6000)));
  if (!got.every(Boolean)) c.ok(`前提: 手が全部の画面に届く（${m}）`, false, got);
}
async function ksnBegin(ctx, sizes, more = {}) {
  const c = await room(ctx, 'kousen', { names: ['ゲスト1', '観戦1'], sizes, ...more });
  for (const p of c.pages) await grabState(p, 'kousen');
  await startGame(c);
  for (const p of c.pages) await waitFor(p, () => !!window.__o, null, 12000);
  await ctx.sleep(2400);
  return c;
}

async function ksnRoom(ctx) {
  const { ok, sleep } = ctx, out = {};
  const c = await ksnBegin(ctx, [[390, 844, false], [320, 568, false], [390, 844, true]]), P = c.pages, name = async (p) => { const m = await q(p, () => window.__o.me); return m === 0 ? '1番手' : m === 1 ? '2番手' : '観戦'; }, N = await Promise.all(P.map(name));
  for (const p of P) await ksnArm(p);
  // 赤46 → 青23 で光り、青が続けて60（光らない番は赤へ）→ 赤10 で光り、赤が続けて打つ
  for (const [n, m, lit, seat] of [[1, 46, false], [2, 23, true, 1], [3, 60, false], [4, 10, true, 0], [5, 2, false]]) {
    await ksnPlay(c, m);
    await sleep(lit ? 4300 : 500);
    if (lit) for (const [i, p] of P.entries()) await c.shot(p, `ksn-${n}-${N[i]}`);
    for (const [i, p] of P.entries()) {
      const L = (await ksnTake(p)).filter((x) => x.ply === n), V = ksnSeen(L), tag = `${n}手目・${N[i]}`, last = L.at(-1);
      if (!lit) { ok(`1 ${tag}: 光っていない番では出ない（前の字も、打ったその描き替えで消える）`, L.length > 3 && !V.length && L.every((x) => x.n === 0), [L.length, V[0]]); continue; }
      const t0 = L[0].t, busy = L.filter((x) => x.run || x.beam), first = V[0];
      out[tag] = { 光の終わり: Math.round((L.filter((x) => x.beam).at(-1)?.t ?? t0) - t0), ほかの動きの終わり: Math.round((busy.at(-1)?.t ?? t0) - t0), 字の出始め: first ? Math.round(first.t - t0) : null, 大きさ: [Math.min(...V.map((x) => x.sc)), Math.max(...V.map((x) => x.sc))].map((x) => Math.round(x * 100) / 100) };
      ok(`2 ${tag}: 「もう1手！」が、続けて打つ人の出口の横に1つ、「先」の印と並んで出たままになる`, last.n === 1 && last.op === 1 && last.txt === 'もう1手！' && last.who === seat && last.turn === seat && last.sen, last);
      ok(`3 ${tag}: 光・鏡・「先」の印の動きが全部終わってから出る`, busy.length > 5 && !!first && first.t > busy.at(-1).t, [out[tag], busy.at(-1)?.runs]);
      ok(`4 ${tag}: 出る前と出たあとで、盤・出口・置く鏡の段・下の段の場所が変わらない`, new Set(L.filter((x) => !x.run && !x.beam).map((x) => x.box)).size === 1 && L.filter((x) => !x.run && !x.beam).length > 20, [...new Set(L.map((x) => x.box))].slice(0, 3));
      ok(`5 ${tag}: 跳ねて出る（小さい所から少し大きくなって収まる）`, V[0].cls === 'ksn-again in' && V[0].sc < 0.95 && Math.max(...V.map((x) => x.sc)) > 1.005, out[tag]);
    }
  }
  // 6手目で光ったあと: 描き直し・開き直し・待った
  await ksnPlay(c, 90);
  await sleep(4300);
  const A = await seatOf(P, await q(c.host, () => window.__s.turn)), B = await seatOf(P, 1 - (await q(c.host, () => window.__s.turn)));
  for (const p of P) await ksnTake(p);
  await A.click('.ksn-ori:not(.on)'); // 置く鏡の向きを替える（ゲームの中からの描き直し）
  for (const p of [A, B]) { await q(p, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); }); } // 下の段だけの開け閉め
  await sleep(700);
  const R = await ksnTake(A);
  ok('6 置く鏡の向きを替えて描き直しても、字は消えず、出直さない（濃さ・大きさがずっと1）', R.length > 10 && R.every((x) => x.n === 1 && x.op === 1 && x.sc === 1), R.find((x) => x.n !== 1 || x.op !== 1 || x.sc !== 1));
  const V3 = P.find((p) => p !== A && p !== B);
  for (const [who, p] of [['観戦', V3], ['相手', B]]) {
    await p.reload();
    await p.waitForSelector('.ksn-grid', { timeout: 12000 }).catch(() => {});
    await sleep(1200);
    const v = await q(p, () => { const a = document.querySelectorAll('.ksn-again'); return { n: a.length, op: a[0] && getComputedStyle(a[0]).opacity, cls: a[0]?.className, who: a[0]?.parentElement.className }; });
    ok(`7 ${who}が途中から開き直した画面でも、字がすぐ出ている（跳ねない）`, v.n === 1 && v.op === '1' && v.cls === 'ksn-again', v);
    await grabState(p, 'kousen');
    await q(p, () => { const b = document.documentElement; b.dispatchEvent(new Event('x')); });
  }
  // 待った: 6手目を打った人（＝続けて打つ人）が頼み、相手が「いいよ」
  await A.click('button:text-is("待った")');
  await B.click('.undo-ask button:has-text("いいよ")');
  const gone = await Promise.all(P.map((p) => waitFor(p, () => document.querySelector('.ksn-grid') && !document.querySelector('.ksn-again'), null, 6000)));
  await sleep(1600);
  const still = await Promise.all(P.map((p) => q(p, () => document.querySelectorAll('.ksn-again').length)));
  ok('8 待ったで光る前に戻すと、どの画面でも字が消えて、あとからも出ない', gone.every(Boolean) && still.every((x) => x === 0), [gone, still]);
  // 動きを減らす設定の画面では跳ねずに出る
  await B.emulateMedia({ reducedMotion: 'reduce' });
  await ksnArm(B);
  await sleep(200);
  await A.evaluate(() => [...document.querySelectorAll('.ksn-cell.playable')].find((e) => e.dataset.pick).click());
  await sleep(300);
  if (await q(A, () => !document.querySelector('.ksn-ov.old, .ksn-ov')?.isConnected || document.querySelector('.tap-ghost, .tap-ghost-ring'))) await A.evaluate(() => [...document.querySelectorAll('.ksn-cell.playable')].find((e) => e.dataset.pick).click());
  await waitFor(B, () => !!document.querySelector('.ksn-again'), null, 5000);
  await sleep(500);
  const Q = ksnSeen(await ksnTake(B));
  ok('9 動きを減らす設定の画面では、跳ねずにすぐ出る', Q.length > 5 && Q.every((x) => x.sc === 1 && x.op === 1), Q.find((x) => x.sc !== 1 || x.op !== 1) ?? Q.length);
  await c.close();
  return out;
}

// 字と、「先」の印・出口の印・盤・盤の右端・画面の右端との間（マイナスなら重なっている）
const ksnGap = (p) => q(p, () => {
  const b = (e) => e.getBoundingClientRect(), a = document.querySelector('.ksn-again'), A = b(a), R = [...a.childNodes].map((t) => { const r = document.createRange(); r.selectNodeContents(t); return r.getBoundingClientRect(); })[0];
  const lamp = a.parentElement, L = b(lamp), S = b(lamp.querySelector('.ksn-sen')), g = b(document.querySelector('.ksn-grid')), f = b(document.querySelector('.ksn-frame')), low = A.top > g.top, st = b(document.querySelector('#status'));
  const r1 = (x) => Math.round(x * 10) / 10, over = (x, y) => x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top;
  return { 出口: r1(A.left - L.right), 先: r1(L.left - S.right), 盤: r1(low ? A.top - g.bottom : g.top - A.bottom), 右端: r1(f.right - A.right), 画面: r1(innerWidth - A.right), 中の字: [r1(R.left - A.left), r1(A.right - R.right)], 上の欄: over(A, st), 名前: [...document.querySelectorAll('.turn-card, #board .ksn-pick, #controls button')].some((e) => over(A, b(e))), 高さ: r1(A.height), 字: getComputedStyle(a).fontSize, 下: low };
});
async function ksnFit(ctx) {
  const { ok, sleep } = ctx, out = {};
  const c = await ksnBegin(ctx, [[390, 844, false]]), P = c.pages;
  for (const m of [46, 23]) { await ksnPlay(c, m); await sleep(300); }
  await sleep(3200);
  const bad = (v) => v.出口 < 2 || v.先 < 2 || v.盤 < 1 || v.右端 < 0 || v.画面 < 0 || Math.min(...v.中の字) < 2 || v.上の欄 || v.名前;
  const all = [[320, 568], [320, 568, true], [360, 780], [390, 844], [390, 844, true], [768, 1024], [1280, 800], [734, 342], [812, 375], [667, 375], [568, 320]];
  for (const turn of [0, 1]) {
    for (const [w, h, big] of all) for (const [i, p] of P.entries()) {
      await p.setViewportSize({ width: w, height: h });
      await q(p, (b) => document.documentElement.classList.toggle('big-text', !!b), big);
      for (const view of [null, 0, 1]) {
        await q(p, (view) => { const o = { ...window.__o, fresh: false }; if (view === null) delete o.view; else o.view = view; window.__G.render(document.getElementById('board'), window.__s, o); }, view);
        for (const wide of [false, true]) {
          const v = await q(p, (wide) => { document.getElementById('kf')?.remove(); if (wide) { const e = document.createElement('style'); e.id = 'kf'; e.textContent = '.ksn-again { font-family: "MS Gothic", monospace !important; }'; document.head.append(e); } }, wide).then(() => ksnGap(p));
          const tag = `${turn ? '赤' : '青'}が続けて打つ・${w}x${h}${big ? '大' : ''}・${['ホスト', 'ゲスト', '観戦'][i]}${view === null ? '' : `・下が${view + 1}番手`}${wide ? '・幅の広い字' : ''}`;
          if (bad(v)) ok(`1 ${tag}: 字が「先」の印・出口・盤・名前・盤の端と重ならない`, false, v); else out[tag] = v;
        }
      }
    }
    const V = Object.entries(out).filter(([k]) => k.startsWith(turn ? '赤' : '青')), low = (k) => Math.min(...V.map(([, v]) => v[k]));
    ok(`1 ${turn ? '赤' : '青'}が続けて打つとき、${all.length}の大きさ・3人の画面・盤の向き3通り・字の幅2通りのどれでも重ならない`, V.length === all.length * 18, { 通り: V.length, 出口: low('出口'), 先: low('先'), 盤: low('盤'), 右端: low('右端') });
    out[`いちばん狭い所（${turn}）`] = { 通り: V.length, 出口: low('出口'), 先: low('先'), 盤: low('盤'), 右端: low('右端') };
    for (const p of P) { await p.setViewportSize({ width: 390, height: 844 }); await q(p, () => { document.getElementById('kf')?.remove(); document.documentElement.classList.remove('big-text'); }); }
    if (!turn) { for (const m of [60, 10]) { await ksnPlay(c, m); await sleep(300); } await sleep(3200); }
  }
  await c.close();
  return Object.fromEntries(Object.entries(out).filter(([k]) => k.startsWith('いちばん')));
}

// 同じ画面の対局: 1局を最後まで
async function ksnLocal(ctx) {
  const { ok, sleep } = ctx, out = {};
  const c = await room(ctx, 'kousen', { sizes: [[390, 844, false]] }), p = c.host; // 部屋を作った端末（持ち主の印がある）のホームから始める
  await p.goto(ctx.base);
  await p.click('.game-cat:not([data-cat="fav"]) .tile[data-id="kousen"]');
  await grabState(p, 'kousen');
  await p.click('button:has-text("この画面で2人で")');
  ok('前提: 同じ画面の対局が始まる', await waitFor(p, () => !!window.__s && !!document.querySelector('.ksn-grid'), null, 8000));
  await sleep(600);
  await ksnArm(p);
  const one = async (m) => { await q(p, (m) => window.__o.onMove(m), m); }, free = () => q(p, () => { const L = []; for (let i = 0; i < 49; i++) if (window.__s.mir[i] === 0) L.push(i * 2 + (i % 2)); return L[Math.floor(Math.random() * L.length)]; });
  await one(46); await sleep(300); await one(23);
  ok('1 光ったあと、字が出る', await waitFor(p, () => { const a = document.querySelector('.ksn-again'); return a && getComputedStyle(a).opacity === '1'; }, null, 6000));
  await sleep(300);
  await p.click('button:text-is("1手戻す")');
  await sleep(1500);
  ok('2 「1手戻す」で光る前に戻ると消えて、あとからも出ない', (await q(p, () => [window.__s.ply, document.querySelectorAll('.ksn-again').length])).join() === '1,0');
  await ksnTake(p);
  for (let n = 1; n < 20; n++) {
    await one(await free());
    await sleep(n % 2 ? 2900 : 120);
    if (n % 2 && n < 19) await waitFor(p, () => { const a = document.querySelector('.ksn-again'); return a && getComputedStyle(a).opacity === '1'; }, null, 2500);
  }
  await sleep(1500);
  const L = await ksnTake(p), by = {};
  for (const x of L) (by[x.ply] ??= []).push(x);
  const miss = [], extra = [];
  for (const [k, X] of Object.entries(by)) { const n = Number(k), v = ksnSeen(X); if (n % 2 === 0 && n > 0 && n < 20 ? !(v.length && v.at(-1).who === v.at(-1).turn) : X.some((x) => x.n)) (n % 2 ? extra : miss).push(n); }
  ok('3 光るたびに（2・4・…・18手目）必ず出て、光らない手と決着した手（20手目）では1コマも出ない', !miss.length && !extra.length && !!by[20] && by[20].every((x) => x.over && x.n === 0), { 出なかった: miss, 余計: extra, 手: Object.keys(by).length });
  await p.click('button:has-text("もう一回")', { timeout: 15000 });
  await waitFor(p, () => window.__s.ply === 0, null, 6000);
  await sleep(1500);
  const Z = (await ksnTake(p)).filter((x) => x.ply === 0);
  ok('4 もう一回で始めた対局の頭に残らない', Z.length > 10 && Z.every((x) => x.n === 0), Z.length);
  await c.close();
  return out;
}
