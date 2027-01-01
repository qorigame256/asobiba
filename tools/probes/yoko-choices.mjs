// 横向きのスマホで、選択肢の早押し18本（まちがい字さがし・○×クイズ・まんなかの漢字・シルエットクイズ・漢字たし算・多いのはどっち・英単語クイズ・色ちがい早押し・ことわざかるた・切り紙あて・なぞなぞ早押し・音当て・目の錯覚クイズ・展開図あて・後出しじゃんけん早押し・旗揚げ・数のきまり当て・難読漢字の4択）の、問題・押す物と、答え合わせに出る物が、どちらも画面の中に収まるか（2027-01-01。style.css の「選択肢の早押し」・party.js の landPick）。
//   four  … 667x375・734x342・844x390 と、アプリ版の帯広告があるときの4人。答える → 答え合わせ → 次の問題で、全部が画面の中か・押す物が 38px 以上か・字が切れたり重なったりしないか
//   ten   … 10文字の名前の10人・字の大きさ「大きい」・夜の色。問題の札・押す物・選んだ人の名前・速さの線が画面の中か（いちばん下の「正解しなかった人」の段だけは、下に切れてよい）
//   sweep … 問題の文や絵の大きさがちがっても入るか。問題の一覧を持つ遊びは全部、ほかは12問ずつ（数を変えるなら N=300）描いて、札の上からいちばん下までの高さと、字の横のはみ出しを測る（絵を画面の高さに合わせる遊びは、帯広告があるときも）
//   send  … ページを送るのは、問題が出たときと答え合わせの1回ずつか（人が送った所を引き戻さない・待合室を見て戻ったらもう一度送る・縦向きと観戦では送らない・遊び方とメニューを見ている間は動かさず、畳んだら送る・決着で頭へ戻すのは横向きだけ）
//   real  … ○×クイズを本当に始めて、画面の部品が全部ある流れでも、答える場面と答え合わせが画面に収まるか。決着したときと、途中で待合室へ戻ったときに、ページが頭へ戻るか
//   same  … 縦向き（390x844・320x568）と PC（1280x800）で、直す前の版と、盤の中の全部の部品の四角が同じか
//           比べる相手は、コミットしてある版（HEAD）の app/（一時フォルダに取り出す。別の版なら環境変数 BEFORE=<コミット>、別のフォルダなら BEFORE_APP=<app のフォルダ>。git の無い写しで流すときは BEFORE_GIT=<git のあるフォルダ>）。
//           並べ方を変えたら、コミットの前に流す（コミットしたあとは、同じもの同士を比べるだけになる）
//   使い方: node tools/run-checks.mjs tools/probes/yoko-choices.mjs [four ten sweep send real same]
//     遊びを絞る: IDS="goji kage?choice=6"（? の後ろは詳細設定） ／ 大きさを絞る: SIZES="734x342" ／ ten の場面を増やす: SEEDS=8 ／ 高さの px を出す: PX=1 ／ 絵を残す: SHOTS=1 ／ ほかの版を測る: APP=<app のフォルダ>
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { ROOT, startServer } from '../play-common.mjs';

const BEFORE = process.env.BEFORE ?? 'HEAD';
const APP = process.env.APP ? ['--app', process.env.APP] : [];
const BASE = { game: 'nim', args: ['--guests', '0', '--cpus', '1', ...APP], max: 120 }; // 自分の番で止まる石取りの部屋に、ほかの遊びを描く（時間で進む遊びの部屋だと、描いた絵が作り直される）
export const checks = { four: BASE, ten: BASE, sweep: BASE, send: BASE, real: { game: 'oxquiz', args: ['--guests', '0', '--cpus', '3', '--size', '734x342', '--rule', 'rounds=5', ...APP], max: 150 }, same: BASE };
export default kit({ four, ten, sweep, send, real, same });

const IDS = (process.env.IDS ?? 'goji oxquiz mannaka kage kage?choice=6 kanjiplus kanjiplus?level=three ooi ooi?boxes=3 eitango eitango?ask=reverse eitango?ask=spell iroji karuta karuta?field=12 kirigami nazo oto oto?black=on sakkaku tenkai tenkai?odd=true atodashi flags flags?yellow=on&contrary=all suretsu suretsu?level=hard kanji?choice=true kanji').split(' ');
const TYPED = ['kanji', 'eitango?ask=spell']; // 打ち込む出し方は縦に積んだまま。見るのは答え合わせだけ（答える間はキーボードが出る）
const LAST = { goji: 8, flags: 13 }; // 後ろの問題ほど文が長い遊び（次の問題も描くので、最後の1つ前）
const sizesOf = (def) => (process.env.SIZES ?? def).split(' ').map((v) => v.split('x').map(Number)); // 横x縦x帯広告の高さ
const LONG = Array.from({ length: 10 }, (_, i) => `なまえのながいひと${'一二三四五六七八九十'[i]}`);
// iPhone の字（ヒラギノ）は、かなも全角の幅。Windows の Yu Gothic UI はかなが約2割狭く、段の数が少なく出るので、幅の同じ字体で測る
const KANA = [['100 500', 'Regular'], ['600 900', 'Bold']].map(([w, f]) => `@font-face{font-family:"Hiragino Sans";src:local("Yu Gothic ${f}");font-weight:${w}}`).join('');
const STILL = '*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;transition:none!important}';

async function begin(ctx) {
  await grabState(ctx.host, 'nim'); await startGame(ctx);
  await waitFor(ctx.host, () => !!window.__s, null, 20000);
  await ctx.sleep(2500); // 始まりの「スタート！」が消えてから
  await lend(ctx.host); await gauges(ctx.host);
  await ctx.host.addStyleTag({ content: KANA + STILL });
  await q(ctx.host, () => Promise.all(['400', '700'].map((w) => document.fonts.load(`${w} 16px "Hiragino Sans"`, 'あ'))).then(() => 1));
}
// 石取りの盤を借りる。時計は、進めた分だけ進む
const lend = (p) => q(p, async () => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  window.__t = 1e6;
  for (const c of [performance, Date]) c.now = () => window.__t;
  const orig = GAMES.nim.render; // 石取りは、もう盤に描かない
  GAMES.nim.render = function (...a) { if (!window.__lent) return orig.apply(this, a); };
  window.__lent = true;
});
// まちがい字さがし: 字の黒い所（1em 分）と、まちがいの字の上に出る正しい字の札（::before）の四角
const gauges = (p) => q(p, () => {
  window.__ink = (e) => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), h = parseFloat(getComputedStyle(e).fontSize) / 2, m = (r.top + r.bottom) / 2; return { left: r.left, right: r.right, top: m - h, bottom: m + h }; };
  window.__chip = (e) => {
    const c = getComputedStyle(e, '::before'), b = e.getBoundingClientRect(), n = (k) => parseFloat(c[k]) || 0, t = new DOMMatrixReadOnly(c.transform === 'none' ? '' : c.transform), line = parseFloat(getComputedStyle(e).borderTopWidth), more = c.boxSizing === 'border-box' ? 0 : 1;
    const left = b.left + line + n('left') + t.m41, bottom = b.top + line + t.m42;
    return { left, right: left + n('width') + more * (n('paddingLeft') + n('paddingRight') + 2 * n('borderTopWidth')), top: bottom - n('height') - more * (n('paddingTop') + n('paddingBottom') + 2 * n('borderTopWidth')), bottom };
  };
  window.__chipOn = (root) => [...root.querySelectorAll('.gj-ch[data-fix]')].flatMap((f) => { const a = window.__chip(f); return [...root.querySelectorAll('.gj-ch')].filter((e) => { const b = window.__ink(e); return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5; }).map((e) => `正しい字「${f.dataset.fix}」×「${e.textContent}」`); });
});
async function resize({ host, sleep }, [width, height, ad = 0], { big = false, skin = '' } = {}) {
  await host.setViewportSize({ width, height });
  await q(host, ([b, a, k]) => { const d = document.documentElement; d.classList.toggle('big-text', b); d.style.setProperty('--ad-h', `${a}px`); if (k) d.dataset.skin = k; }, [big, ad, skin]);
  await sleep(200);
}

// 場面を作って描く（ページの中で動く）。CPU どうしで答えさせる。時計と乱数を種で決めるので、どの版でも同じ場面になる。
// turn: 何問目か ／ stay: 前に描いた所のまま、ページを頭へ戻さない（答える場面に続けて描くときは、同じ種で） ／ twice: 描いてすぐ（ページを送る前に）もう一度描く ／ every: 札の上からいちばん下までの高さだけを、seeds 個の種で測る
async function sceneIn({ spec, phase = 'open', n = 4, seed = 1, turn = 0, names = null, stay = false, watching = false, every = 0, twice = false }) {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const [id, over = ''] = spec.split('?'), G = GAMES[id], box = document.getElementById('board'), rules = Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def]));
  for (const kv of over.split('&').filter(Boolean)) { const [k, v] = kv.split('='); rules[k] = v === 'true' ? true : Number(v) || v; }
  if (every) rules.rounds = 20;
  let r = seed;
  Math.random = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  const o = { cpu: [], sub: [], away: [], ...window.__o, rules, hidden: [], canMove: !watching, me: watching ? -1 : 0, watching, fresh: false, stream: () => 0, onMove: () => 0, names: names ?? ['ホスト', '友だち1', '友だち2', '友だち3'] };
  document.getElementById('screen-play').dataset.game = id; // 盤の幅に、遊びごとの決まりがある
  const play = (s, draw) => {
    for (let k = 0; k < 90 && s.phase === 'open'; k++) for (let p = 0; p < n; p++) { window.__t += 97; const m = G.cpu?.(s, p, rules, 0); s = (m && G.apply(s, { p, ...m })) || s; }
    if (s.phase === 'open') s = G.apply(s, { p: -1, ...G.referee(s).move });
    draw(s);
    return s;
  };
  const open = (s, at, draw) => { const v = G.apply({ ...s, q: at - 1 }, { p: -1, ...G.referee(s).move }); draw(v); return v; };
  if (!every) {
    if (!stay) scrollTo(0, 0);
    const draw = (s) => { G.render(box, s, o); window.__redraw = () => G.render(box, s, o); };
    const s = open(G.init(n, seed, { rules }), turn, draw);
    const end = (phase === 'shown' ? play(s, draw) : s).phase;
    if (twice) window.__redraw();
    return end;
  }
  // 問題の一覧を持つ遊びは全部の問題を、その場で作る遊びは12問を描く。答え合わせは、CPU が答えた形（速さの線は、名前が4段になったいちばん高い形にする）と、だれも答えなかった形の両方
  const seen = new Set(), worst = { 問題: 0, 答える: 0, 答え合わせ: 0, 崩れ: [] };
  const draw = (v) => G.render(box, v, o), measure = () => { // 高さと、崩れ（札の字が横にはみ出す・漢字たし算の式が2段に折れる・まちがい字さがしの正しい字が、上の行の字にかかる）
    const w = box.querySelector(':scope > .kj-wrap') ?? box, card = w.querySelector('.kj-card, .fl-card'), r = (e) => e.getBoundingClientRect(), eq = [...w.querySelectorAll('.kp-eq > *')].map(r);
    w.querySelector('.sl-axis:has(.sl-nm)')?.classList.add('deep');
    return [Math.round(r(w).bottom - r(card).top), card.scrollWidth > card.clientWidth + 1 || eq.some((b) => b.top > eq[0].bottom) || window.__chipOn(w).length > 0];
  };
  for (let k = 0; k < 400 && seen.size < every; k++) {
    const s0 = G.init(n, seed + k * 7, { rules }), list = s0.qs ?? s0.reads ?? [];
    for (let at = 0; at < (list.length || 12) && seen.size < every; at++) {
      const x = list[at], key = typeof x === 'number' ? x : Array.isArray(x) ? String(x[0]) : x?.i ?? `${k}:${at}`;
      if (seen.has(key)) continue;
      seen.add(key); worst.問題 += 1;
      const s = open(s0, at, draw);
      for (const [ph, go] of [['答える', () => {}], ['答え合わせ', () => play(s, draw)], ['答え合わせ', () => draw(G.apply(s, { p: -1, ...G.referee(s).move }))]]) {
        go();
        const [h, torn] = measure();
        if (h > worst[ph]) { worst[ph] = h; worst[`${ph}の問題`] = key; }
        if (torn && worst.崩れ.length < 5) worst.崩れ.push(`${key} ${ph}`);
      }
    }
  }
  return worst;
}
const paint = (p, a) => q(p, sceneIn, a);
// 描いて、ページを送り終わるまで待つ（fitInView は、描き替え2回あと）
const show = async (p, a) => { await paint(p, a); await q(p, async () => { for (let i = 0; i < 3; i++) await new Promise((r) => { requestAnimationFrame(r); }); }); };

// いまの画面を測る。low = 帯広告を除いた、見える高さ
const look = (p, ad = 0) => q(p, (ad) => {
  const B = document.getElementById('board'), root = B.querySelector(':scope > .kj-wrap') ?? B, low = innerHeight - ad, r = (e) => e.getBoundingClientRect();
  const seen = (e) => { const b = r(e), c = getComputedStyle(e); return b.height > 1 && b.width > 1 && c.visibility !== 'hidden' && c.opacity !== '0'; };
  const cls = (e) => `${(e.getAttribute('class') ?? e.tagName).split(' ').filter((c) => !['btn', 'secondary'].includes(c)).slice(0, 2).join('.')}「${(e.textContent ?? '').replace(/\s+/g, '').slice(0, 10)}」`;
  const px = (b) => `${Math.round(b.top)}-${Math.round(b.bottom)}`, outside = (b) => b.top < -1 || b.bottom > low + 1 || b.left < -1 || b.right > innerWidth + 1;
  const hit = (a, b, x, y) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > x && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > y;
  const parts = [...root.children].filter((e) => !e.matches('.cc-opps') && seen(e)), btn = [...root.querySelectorAll('button, .fl-btn')].filter((e) => seen(e) && !e.closest('.cc-opps')); // 点数の札は、上へ隠れていてよい
  // 字: 名前の札と絵（svg）を除いた、字を持つ部品ごとの四角。「…」で切る作りの字と、影の絵文字は、見えている箱の中だけを数える
  const short = '.sl-nm, .sl-out, .fl-on, .sk-pic', words = [...root.querySelectorAll('*')].filter((e) => !e.closest('svg, .cc-opps') && seen(e) && [...e.childNodes].some((c) => c.nodeType === 3 && c.data.trim())).map((e) => {
    const g = document.createRange(), t = [...e.childNodes].filter((c) => c.nodeType === 3 && c.data.trim()), k = e.matches(short) ? r(e) : null;
    g.setStartBefore(t[0]); g.setEndAfter(t.at(-1));
    return { e, l: k ? [k] : [...g.getClientRects()].filter((b) => b.width > 1) };
  });
  const chips = [...root.querySelectorAll('.gj-ch[data-fix]')].map((e) => ({ e, l: [window.__chip(e)] })); // 字の上に出る正しい字
  const over = window.__chipOn(root), cut = [];
  parts.forEach((a, i) => { for (const b of parts.slice(i + 1)) if (hit(r(a), r(b), 1, 1)) over.push(`${cls(a)}×${cls(b)}`); });
  words.forEach((w, i) => {
    for (const v of words.slice(i + 1)) if (!(w.e.matches('.sl-nm') && v.e.matches('.sl-nm')) && (w.e === v.e || (!w.e.contains(v.e) && !v.e.contains(w.e))) && w.l.some((a) => v.l.some((b) => a !== b && hit(a, b, 2, 4)))) over.push(`${cls(w.e)}×${cls(v.e)}`);
    if (w.e.matches(short)) return;
    const b = r(w.e.closest('button, .fl-btn, .kj-card, .fl-card') ?? w.e);
    if (w.l.some((a) => a.left < b.left - 1 || a.right > b.right + 1 || a.bottom > b.bottom + 3) || (w.e.scrollWidth > w.e.clientWidth + 1 && getComputedStyle(w.e).overflow === 'hidden')) cut.push(cls(w.e));
  });
  const axis = root.querySelector('.sl-axis'), card = root.querySelector('.kj-card, .fl-card');
  return {
    全体: Math.round(r(root).bottom - r(card).top), 入る高さ: low - 12, 札: px(r(card)), 押す物: btn.length ? px({ top: Math.min(...btn.map((e) => r(e).top)), bottom: Math.max(...btn.map((e) => r(e).bottom)) }) : null, 押す物の高さ: btn.length ? Math.round(Math.min(...btn.map((e) => r(e).height)) * 10) / 10 : null, 線: axis && px(r(axis)), 送り: Math.round(scrollY),
    外: [...parts.filter((e) => outside(r(e))).map((e) => `${cls(e)}${px(r(e))}`), ...[...words, ...chips].filter((w) => w.l.some(outside)).map((w) => `字 ${cls(w.e)}${px(w.l.find(outside))}`)], 重なり: over.slice(0, 5), 切れ: cut.slice(0, 5), 横のはみ出し: document.documentElement.scrollWidth - innerWidth,
  };
}, ad);
const torn = (v) => v.重なり.length > 0 || v.切れ.length > 0 || v.横のはみ出し > 0 || (v.押す物の高さ !== null && v.押す物の高さ < 38);
const say = (what, v) => { if (process.env.PX) console.log(`      ${what} ${JSON.stringify(v)}`); };
const label = ([w, h, ad]) => `${w}x${h}${ad ? '・帯広告あり' : ''}`;

async function four(ctx) {
  const { host, ok, shot } = ctx; await begin(ctx);
  for (const [j, size] of sizesOf('667x375 734x342 844x390 667x375x50 844x390x50').entries()) {
    await resize(ctx, size);
    for (const [i, spec] of IDS.entries()) {
      const bad = [], seed = 1000 + j * 200 + i * 7, turn = LAST[spec.split('?')[0]] ?? i % 5;
      for (const [k, [phase, at]] of [['open', turn], ['shown', turn], ['open', turn + 1]].entries()) {
        await show(host, { spec, phase, seed, turn: at, stay: k > 0 });
        if (phase === 'open' && TYPED.includes(spec)) continue;
        const v = await look(host, size[2]), what = ['答える', '答え合わせ', '次の問題'][k];
        say(`${spec}（${label(size)}） ${what}`, v);
        if (v.外.length || torn(v) || (phase === 'shown' && !v.線)) bad.push({ 場面: what, ...v });
        if (process.env.SHOTS && k < 2) await shot(host, `${spec.replace(/\W/g, '_')}-${size.join('x')}-${phase}`, { full: false });
      }
      ok(`問題・押す物・答え合わせに出る物が全部、画面の中: ${spec}（${label(size)}）`, !bad.length, bad);
    }
  }
}

async function ten(ctx) {
  const { host, ok, shot } = ctx; await begin(ctx);
  for (const [j, size] of sizesOf('667x375 734x342').entries()) {
    await resize(ctx, size, { big: true, skin: 'yoru' });
    for (const [i, spec] of IDS.entries()) {
      const bad = [];
      for (let more = 0; more < Number(process.env.SEEDS ?? 2); more++) {
        for (const phase of ['open', 'shown']) {
          await show(host, { spec, phase, n: 10, names: LONG, seed: 5000 + j * 400 + more * 200 + i * 7, turn: LAST[spec.split('?')[0]] ?? (i + more) % 5, stay: phase === 'shown' });
          if (phase === 'open' && TYPED.includes(spec)) continue;
          const v = await look(host), away = v.外.filter((x) => !/^(字 )?(sl-out|speed-line)/.test(x));
          say(`${spec}（${label(size)}） ${phase}`, v);
          if (away.length || torn(v) || (phase === 'shown' && !(Number(v.線?.split('-')[1]) <= size[1]))) bad.push({ 場面: phase, ...v });
          if (process.env.SHOTS && !more) await shot(host, `ten-${spec.replace(/\W/g, '_')}-${size.join('x')}-${phase}`, { full: false });
        }
      }
      ok(`10文字の名前の10人・大きい字・夜の色でも崩れない: ${spec}（${label(size)}）`, !bad.length, bad);
    }
  }
}

async function sweep(ctx) {
  const { host, ok } = ctx; await begin(ctx);
  const LONGEST = ['kanji?choice=true&level=expert', 'kanji?choice=true&level=misread', 'eitango?ask=reverse&level=hard']; // 字が2行になる問題のある難しさ
  const ALL = ['goji', 'oxquiz', 'mannaka', 'kage', 'kanjiplus?level=three', 'karuta', 'nazo', ...LONGEST];
  const FITTED = ['kirigami', 'tenkai', 'tenkai?odd=true', 'goji']; // 絵を画面の高さに合わせる遊びと、文が3行になるまちがい字さがし。帯広告があるときも測る
  for (const [k, size] of sizesOf('734x342 667x375x50').entries()) {
    await resize(ctx, size);
    for (const spec of process.env.IDS ? IDS : size[2] ? FITTED : [...IDS, ...LONGEST]) {
      if (TYPED.includes(spec)) continue;
      const v = await paint(host, { spec, seed: 31 + k * 5000 /* 大きさごとに別の対局にする（同じ対局を描き直すと、時間切れで、だれも答えない形しか測れない） */, every: ALL.includes(spec) ? 999 : Number(process.env.N ?? 12) }), low = size[1] - 12 - (size[2] ?? 0);
      say(`${spec}（${label(size)}。入る高さ ${low}）`, v);
      ok(`どの問題でも、札の上からいちばん下までが画面に入り、字が横にはみ出さない: ${spec}（${label(size)}。${v.問題}問）`, v.問題 >= 12 && v.答える <= low && v.答え合わせ <= low && !v.崩れ.length, v);
    }
  }
}

async function send(ctx) {
  const { host, ok, sleep } = ctx; await begin(ctx);
  const at = async (a) => { await paint(host, a); await sleep(400); return q(host, () => Math.round(scrollY)); }; // 送るのは、描いてから 0.3秒までに1回
  await resize(ctx, [734, 342]);
  for (const [i, spec] of ['goji', 'eitango', 'karuta', 'flags'].entries()) {
    const a = { spec, seed: 8000 + i }, first = await at(a);
    const back = await q(host, async () => { scrollBy(0, -90); const y = scrollY; window.__redraw(); await new Promise((r) => { setTimeout(r, 400); }); return [y, scrollY].map(Math.round); });
    ok(`問題が出たら送り、人が送ったあとは引き戻さない: ${spec}`, first > 90 && back[0] === first - 90 && back[1] === back[0], [first, back]);
    const re = await q(host, async () => { const { fitBack } = await import(new URL('js/games/party.js', location.href).href); const b = document.getElementById('board'); b.replaceChildren(); b.className = 'board lobby'; fitBack(true); const y = scrollY; window.__redraw(); await new Promise((r) => { setTimeout(r, 400); }); return [y, scrollY].map(Math.round); });
    ok(`待合室を見て戻ったら、もう一度送る: ${spec}`, re[0] === 0 && re[1] === first, [first, re]);
    const shown = await at({ ...a, phase: 'shown', stay: true });
    ok(`答え合わせで、もう1回送る: ${spec}`, shown >= first, [first, back, shown]);
    const again = await at({ ...a, seed: 8050 + i, twice: true });
    ok(`描いてすぐ盤が作り直されても、新しい盤で送る: ${spec}`, again > 90, again);
    const look0 = await at({ ...a, seed: 8100 + i, watching: true }), look1 = await at({ ...a, seed: 8100 + i, watching: true, phase: 'shown', stay: true });
    ok(`観戦の人の画面は、答え合わせだけ送る: ${spec}`, look0 === 0 && look1 > 90, [look0, look1]);
  }
  // 「？遊び方」を読んでいる・下の「⚙ 部屋のメニュー」を開いて見ている間は送らず、閉じたときに送る。決着の「頭へ戻す」も同じ
  const aside = (on) => q(host, (on) => { const h = document.getElementById('howto'), m = document.querySelector('.play-menu'); const shut = !h.hidden && on !== 'howto'; if (shut) { scrollTo(0, 0); document.getElementById('btn-howto').click(); } else h.hidden = on !== 'howto'; if (on === 'howto') h.innerHTML = '<p style="height:180px">読んでいる所</p>'; m.open = on === 'menu'; if (on === 'menu') { scrollTo(0, 9999); return Math.round(scrollY); } if (!shut) scrollTo(0, 0); return Math.round(scrollY); }, on); // 遊び方は、本物のボタンで閉じる（読んでいる間に送れなかった分を、その場で送る）
  const back = (lobby = false) => q(host, async (lobby) => { const { fitBack } = await import(new URL('js/games/party.js', location.href).href); fitBack(lobby); return Math.round(scrollY); }, lobby);
  for (const [i, spec] of ['goji', 'karuta'].entries()) {
    const a = { spec, seed: 8300 + i };
    await at({ ...a, seed: 8350 + i }); await aside('howto');
    const read = [await at(a), await at({ ...a, phase: 'shown', stay: true })];
    const after = await aside(''), still = await at({ ...a, phase: 'shown', stay: true });
    ok(`遊び方を読んでいる間は送らず、閉じたときに送る（次の描き直しでは動かない）: ${spec}`, read.every((y) => y === 0) && after > 60 && still === after, [read, after, still]);
    await at({ ...a, seed: 8400 + i }); const y = await aside('menu');
    const use = [await at({ ...a, seed: 8450 + i, stay: true }), await at({ ...a, seed: 8450 + i, phase: 'shown', stay: true })];
    ok(`メニューを見ている間は、押す所が動かない: ${spec}`, y > 60 && use.every((v) => Math.abs(v - y) <= 2), [y, use]);
    ok(`メニューを見ている間は、決着でも頭へ戻さない: ${spec}`, Math.abs((await back()) - use[1]) <= 1, use);
    await at({ ...a, seed: 8470 + i, stay: true }); await aside(''); await sleep(400);
    const fold = await q(host, () => Math.round(scrollY));
    ok(`メニューを畳んだら、見ている間に送れなかった分を送る: ${spec}`, fold > 60, fold);
    const sent = await at({ ...a, seed: 8500 + i });
    ok(`横向きでは、決着で頭へ戻す: ${spec}`, sent > 60 && (await back()) === 0, sent);
  }
  await resize(ctx, [390, 844]);
  const tall = [];
  for (const spec of ['goji', 'eitango', 'karuta', 'flags']) for (const phase of ['open', 'shown']) tall.push(await at({ spec, seed: 8200, phase }));
  ok('縦向きでは送らない', tall.every((y) => y === 0), tall);
  const own = await q(host, async () => { const { fitBack } = await import(new URL('js/games/party.js', location.href).href); fitBack(true); const b = document.getElementById('board'); b.style.paddingBottom = '900px'; scrollTo(0, 500); const y = scrollY, h = document.querySelector('#status .status-main').getBoundingClientRect().top; fitBack(); const v = [y, scrollY, h].map(Math.round); b.style.paddingBottom = ''; return v; });
  ok('人が自分で送っただけのページは、見出しが隠れていても、決着で動かさない', own[2] < 0 && own[1] === own[0], own);
  // 縦向きの低い画面で、ゲームが送ったページ（ストラックアウトなど）は、決着では見出しが隠れているときだけ見出しの所へ（いつも頭まで戻すと盤の下が隠れる）、待合室では頭へ戻す
  await resize(ctx, [375, 560]);
  await paint(host, { spec: 'goji', seed: 8600 });
  const low = await q(host, async () => { const { fitInView } = await import(new URL('js/games/party.js', location.href).href), e = document.querySelector('#board .kj-wrap'); scrollTo(0, 0); fitInView(e, e); await new Promise((r) => { setTimeout(r, 400); }); return Math.round(scrollY); });
  const head = () => q(host, () => Math.round(document.querySelector('#status .status-main').getBoundingClientRect().top)), h0 = await head();
  ok('縦向きでは、ゲームが送ったページでも、見出しが見えていれば決着で動かさない', low > 20 && h0 >= 0 && (await back()) === low, [low, h0]);
  await q(host, () => { document.getElementById('board').style.paddingBottom = '600px'; scrollBy(0, 200); });
  const h1 = await head(), y1 = await back(), h2 = await head();
  ok('縦向きでは、見出しが画面の上に隠れていたら、決着で見出しの所まで戻す', h1 < 0 && h2 === 8 && y1 > 0, [h1, y1, h2]);
  ok('縦向きでも、待合室では頭へ戻す', (await back(true)) === 0, y1);
  await q(host, () => { document.getElementById('board').style.paddingBottom = ''; });
}

// 本物の流れ: 自分も押して、2問目の答え合わせまで
async function real(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'oxquiz'); await startGame(ctx); await gauges(host);
  for (const turn of [0, 1]) {
    const open = await waitFor(host, (t) => window.__s?.phase === 'open' && window.__s.q === t, turn, 30000);
    await sleep(400);
    const v = await look(host);
    say(`${turn + 1}問目 答える`, v);
    ok(`本物の流れ: ${turn + 1}問目の問題と ⭕ ❌ が画面の中`, open && !v.外.length && !torn(v), v);
    await host.click('#board .ox-btn:not(:disabled)');
    const shown = await waitFor(host, (t) => window.__s?.phase === 'shown' && window.__s.q === t, turn, 30000);
    await sleep(1200); // 選んだ人の名前が、1人ずつ落ちてくる
    const w = await look(host);
    say(`${turn + 1}問目 答え合わせ`, w);
    ok(`本物の流れ: ${turn + 1}問目の正解・みんなの答え・速さの線が画面の中`, shown && !w.外.length && !torn(w) && !!w.線, w);
    if (!turn) await shot(host, 'real-shown', { full: false });
  }
  const opened = (turn) => waitFor(host, (t) => window.__s?.phase === 'open' && window.__s.q === t, turn, 30000);
  for (const turn of [2, 3, 4]) { ok(`前提: ${turn + 1}問目が出る`, await opened(turn)); await host.click('#board .ox-btn:not(:disabled)'); }
  ok('前提: 最後の答え合わせになる', await waitFor(host, () => window.__s?.phase === 'shown' && window.__s.q === 4, null, 30000));
  await sleep(700);
  const y = () => q(host, () => Math.round(scrollY)), sent = await y();
  const over = await waitFor(host, () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('もう一回')), null, 30000);
  await sleep(900);
  const end = await q(host, () => { const b = document.querySelector('#status .status-main').getBoundingClientRect(); return { 送り: Math.round(scrollY), 見出し: [b.top, b.bottom].map(Math.round), 字: document.querySelector('#status .status-main').textContent }; });
  await shot(host, 'real-end', { full: false });
  ok('本物の流れ: 決着したらページが頭へ戻り、「◯◯の勝ち！」が見える', sent > 90 && over && end.送り === 0 && end.見出し[0] >= 0 && end.見出し[1] <= 342, { sent, end });
  await host.click('#dock button:has-text("もう一回")');
  ok('前提: 次の対局が始まる', await opened(0));
  await sleep(700);
  const sent2 = await y();
  await ctx.menu(host, 'みんなで待合室へ');
  await host.click('.invite-pop button:has-text("待合室へ")');
  const lobby = await waitFor(host, () => !!document.querySelector('#screen-play.in-lobby'), null, 8000);
  await sleep(500);
  ok('本物の流れ: 途中で待合室へ戻ったら、待合室の頭から見える', sent2 > 50 && lobby && (await y()) === 0, { sent2, y: await y() });
}

// 直す前の版の app/（見た目に関わるものだけ）を一時フォルダに取り出す
function beforeApp() {
  if (process.env.BEFORE_APP) return [process.env.BEFORE_APP, () => {}];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yoko-before-'));
  execFileSync('git', ['-C', process.env.BEFORE_GIT ?? ROOT, 'archive', '--format=tar', '-o', path.join(dir, 'app.tar'), BEFORE, 'app/index.html', 'app/js', 'app/css', 'app/img', 'app/fonts']);
  execFileSync('tar', ['-xf', 'app.tar'], { cwd: dir });
  return [path.join(dir, 'app'), () => fs.rmSync(dir, { recursive: true, force: true })];
}
async function same(ctx) {
  const { host, ok, base, sleep } = ctx;
  const [dir, clean] = beforeApp(), old = await startServer(dir), pages = [];
  try {
    for (const url of [base, old.base]) {
      const c = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'ja-JP' }), p = await c.newPage();
      await p.goto(url); await p.waitForSelector('#board', { state: 'attached' }); await sleep(800);
      await q(p, () => { document.getElementById('screen-home').hidden = true; document.getElementById('screen-play').hidden = false; document.getElementById('toast')?.remove(); });
      await lend(p); pages.push(p);
      await p.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
    }
    // 盤の中の全部の部品の種類・四角・字の大きさ・色と、送った所
    const parts = (p) => q(p, () => [`送り ${Math.round(scrollY)}`, ...[...document.querySelectorAll('main, #board, #board *')].map((e) => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return [`${e.tagName}.${[...e.classList].filter((x) => x !== 'land-pick').join('.')}`, b.x + scrollX, b.y + scrollY, b.width, b.height, c.fontSize, c.color].join(' '); })]);
    const scenes = [{ phase: 'open' }, { phase: 'shown' }, { phase: 'open', n: 10, names: LONG }, { phase: 'shown', n: 10, names: LONG }];
    for (const size of sizesOf('390x844 320x568 1280x800')) {
      for (const p of pages) await p.setViewportSize({ width: size[0], height: size[1] });
      for (const [i, spec] of IDS.entries()) {
        const bad = []; let count = 0;
        for (const [k, x] of scenes.entries()) {
          await Promise.all(pages.map((p) => paint(p, { ...x, spec, seed: 7000 + i * 31 + k, turn: LAST[spec.split('?')[0]] ?? k }))); await sleep(50);
          const [now, was] = await Promise.all(pages.map(parts)), d = now.findIndex((v, j) => v !== was[j]);
          count += now.length;
          if (d >= 0 || now.length !== was.length) bad.push({ 場面: `${x.phase} ${x.n ?? 4}人`, 部品の数: [now.length, was.length], いま: now[d], 前: was[d] });
        }
        ok(`直す前と、全部の部品の四角が同じ: ${spec}（${label(size)}。部品 ${count}個）`, !bad.length && count > 100, bad.slice(0, 3));
      }
    }
  } finally { old.stop(); clean(); }
}
