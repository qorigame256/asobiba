// docs/未確認のもの.md の「早押し・早解き・パズルと、指の合図」の動きを、画面に出さないブラウザの部屋で確かめる台本（2027-01-01。tools/probe-kit.mjs の形）。
// まとめて流すのは: node tools/run-checks.mjs tools/probes/unverified-0101-g7.mjs [名前 …]
//   tenkai-size   … 展開図あて: 円柱と円すいの4つの選択肢で、長方形・円・おうぎ形が同じ大きさで、札から切れない（幅390・320）
//   goji-fix      … まちがい字さがし: 答えの場面の正しい字の札が、上の行の字にかぶらない（部屋の1問と、120問の全部。幅390・320）
//   okane-narrow  … お金ぴったり払い（むずかしい・お会計・さいふ）: 品物の行が切れず、残りの枚数がお金の字にかぶらない（幅390・320）
//   matchbo-bonus … マッチ棒パズル（人2人）: あとから別の直し方で解いた人だけに +1点が、2台で同じに付く
//   kaburi-top    … かぶったら0点「いちばん大きい人だけ」: 届かなかった人に「届かず 0点」と「届かず」が出る
//   flags-out     … 旗揚げ「まちがえたら脱落」: 次の問題から「脱落（第◯問）」が出て、1人だけ残った問題で終わる
//   steady-1〜4    … 名前の札の下の行の高さを固定した全部のゲーム（scoreChips の steady）: 札の下の字が出ても・変わっても、押す所が縦にずれない（人1人と CPU 3人・字の大きさ「大きい」。
//                   早送りの部屋。STEADY_IDS=<id,…> で、見るゲームを絞る）
//   steady-oogiri … 同じことを、人が3人要る大喜利で（ほかの人が答えた・投票したとき）
//   bar-ox        … 残り時間の帯の終わり（○×クイズ。本当の時間）: 残り5秒で中身が脈打ち、右上に 5→1 の数字が1秒ずつ出て、0 で消える。動きを減らす設定では脈打たない
//   bar-tour      … 帯を出すほかのゲーム（早送りの部屋）: 秒の字が無い8秒以上の帯は 5→1 が出てほかの字にかぶらず、8秒より短い帯では出ない。秒の字のある帯は数字を重ねない
//   bar-part      … 帯の数字が出るもののうち、1人では始められないもの（お絵描き当て・ワードウルフ）と、めったに出ないもの（ダウトの相乗りで札を捨てる間）: 描き方だけを呼んで、
//                   数字がほかの字にかぶらない・ワードウルフの「残り 0:03」の字と数字が同じ
//   np-late       … ナンプレ 3問（人2人）: 解いた手が遅れて届き、一度前の問題へ戻ってまた進んでも、次の問題に埋めかけた数字と仮置きが残り、3問で決着する
//   mikiri-a・-a2・-b・-b2 … 見切り（人2人・5回ずつ）: ゲストの通信が 0.3〜0.6秒遅くても、自分の画面で先に押した人が勝つ（a はゲストが速い・b はホストが速い）
//   mikiri-late   … 見切り: 片道 2.2秒の遅れまでは締め切りに間に合う（3.2秒で間に合わない様子も控える）
//   slide-two     … 15パズルの空き2つ: 指でなでた向きの空きへすべり、1回なでて1回だけ動き、ページは動かない
//   hito-walk     … 人ごみさがし「歩く」: 歩いている人を指で押すと、その人が選ばれる（10問）
//   machi-nazo    … 間違い探し: 絵を縦・横になぞってもお手つきにならず、縦ならページが動く。動かさずに離せば1回だけ押したことになる
//   mato-mid      … 的の早押し: 高さ 640・844・932 の画面で、場が画面のまん中に来て、名前の札も見える
//   ira-start     … イライラ棒「戻る場所: スタート」: 旗が無く、壁に触れるとスタートへ戻る
//   ira-bar       … イライラ棒「動くじゃま」: 棒が寄ったすきに指で通り抜けてゴールでき、当たると旗へ戻る（3問）
//   ira-lens      … イライラ棒（人2人）: 玉をつかんだまま待合室へ戻されても、指を離すと丸い窓が消える
// 環境変数 APP=<フォルダ> で、見せる app/ を差し替える（直した写しを見るとき）。壊す確認の計画は tools/break-plans/unverified-0101-g7.json
// （計画の中の SHORT=1 は、回・問題・ゲームの数を減らして早く終える印。ふつうに流すときは付けない）。
import { kit, q, waitFor, grabState, waitStamp } from '../probe-kit.mjs';
import fs from 'node:fs';
import { GAMES, ROOT, ownerMark, ruleEvals } from '../play-common.mjs';
import { who, from } from './unverified-1229b.mjs';
import { fingers } from './unverified-1222c.mjs';
import { timing } from '../../app/js/games/mikiri.js';

const SHORT = !!process.env.SHORT;
const solo = ['--guests', '0'], r = (...x) => x.flatMap((v) => ['--rule', v]);
export const checks = {
  'tenkai-size': { game: 'tenkai', args: [...solo, ...r('level=hard')], max: 90 },
  'goji-fix': { game: 'goji', args: solo, max: 90 },
  'okane-narrow': { game: 'okane', args: [...solo, ...r('level=hard', 'shop=true', 'wallet=true')], max: 90 },
  'matchbo-bonus': { game: 'matchbo', args: r('bonus=true'), max: 90 },
  'kaburi-top': { game: 'kaburi', args: r('top=true'), max: 90 },
  'flags-out': { game: 'flags', args: r('out=on'), max: 90 },
};
const STEADY = fs.readdirSync(`${ROOT}/app/js/games`).filter((x) => fs.readFileSync(`${ROOT}/app/js/games/${x}`, 'utf8').includes('steady: true')).map((x) => x.replace(/\.js$/, '')).filter((id) => GAMES[id]?.ready && !GAMES[id].noCpu); // 人が2人以上でないと始まらない大喜利は steady-oogiri で見る
const PARTS = 4, IDS = process.env.STEADY_IDS?.split(','), steadyOf = (i) => STEADY.filter((id, k) => k % PARTS === i && (!IDS || IDS.includes(id))).slice(0, SHORT ? 6 : undefined);
for (let i = 0; i < PARTS; i++) checks[`steady-${i + 1}`] = { game: 'tictactoe', args: solo, max: 100 };
checks['steady-oogiri'] = { game: 'oogiri', args: ['--guests', '2'], max: 90 };
checks['bar-ox'] = { game: 'oxquiz', args: solo, max: 90 };
checks['bar-tour'] = { game: 'tictactoe', args: solo, max: 100 };
checks['bar-part'] = { game: 'tictactoe', args: solo, max: 90 };
Object.assign(checks, {
  'np-late': { game: 'nanpure', args: r('size=6', 'rounds=3', 'clue=false'), max: 90 },
  ...Object.fromEntries(['a', 'a2', 'b', 'b2', 'late'].map((k) => [`mikiri-${k}`, { game: 'mikiri', args: r(`rounds=${k === 'late' || SHORT ? 3 : 5}`), max: 100 }])),
  'slide-two': { game: 'slide', args: [...solo, ...r('blanks=2'), '--size', '390x640'], max: 90 },
  'hito-walk': { game: 'hitogomi', args: [...solo, ...r('walk=on', 'rounds=10'), '--size', '390x640'], max: 100 },
  'machi-nazo': { game: 'machigai', args: [...solo, '--size', '390x640'], max: 90 },
  'mato-mid': { game: 'tictactoe', args: solo, max: 90 },
  'ira-start': { game: 'iraira', args: [...solo, ...r('back=start')], max: 90 },
  'ira-bar': { game: 'iraira', args: [...solo, ...r('bar=on')], max: 100 },
  'ira-lens': { game: 'iraira', args: [], max: 90 },
});
if (process.env.APP) for (const c of Object.values(checks)) c.args = [...c.args, '--app', process.env.APP];
export default kit({ 'tenkai-size': tenkaiSize, 'goji-fix': gojiFix, 'okane-narrow': okaneNarrow, 'matchbo-bonus': matchboBonus, 'kaburi-top': kaburiTop, 'flags-out': flagsOut,
  ...Object.fromEntries([...Array(PARTS).keys()].map((i) => [`steady-${i + 1}`, (c) => steady(c, steadyOf(i))])), 'steady-oogiri': steadyOogiri, 'bar-ox': barOx, 'bar-tour': barTour, 'bar-part': barPart,
  'np-late': npLate, 'mikiri-a': (c) => mikiri(c, [350, 250]), 'mikiri-a2': (c) => mikiri(c, [350, 250], 1), 'mikiri-b': (c) => mikiri(c, [250, 350]), 'mikiri-b2': (c) => mikiri(c, [250, 350], 1), 'mikiri-late': mikiriLate,
  'slide-two': slideTwo, 'hito-walk': hitoWalk, 'machi-nazo': machiNazo, 'mato-mid': matoMid, 'ira-start': iraStart, 'ira-bar': iraBar, 'ira-lens': iraLens,
});

/* ---------- 部品 ---------- */
const WIDTHS = [[390, 844], [320, 640]];
const size = async (p, w, h) => { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250); };
const phase = (p, ph, n, ms = 15000) => waitFor(p, ([ph, n]) => window.__s?.phase === ph && (window.__s.q ?? window.__s.r) === n, [ph, n], ms);
const all = async (ctx, f) => (await Promise.all(ctx.pages.map(f))).every(Boolean);
// ホストの画面で、CPU の考え方を替える（f はページの中で動く (局面, 席) => 手か null）
const cpuIs = (p, f) => q(p, (src) => { window.__G.cpuDelay = () => 60; window.__G.cpu = eval(`(${src})`); }, String(f));
// 待合室で CPU を1人足す（play-two.mjs の --cpus は、ゲストが入る前に足すので数がずれる）
const addCpu = async ({ host }) => { await host.click('[data-keep="cpu-plus"]'); await host.waitForTimeout(300); };
const seatsAre = async ({ host, ok }, n, cpus) => ok(`前提: ${n}人（うち CPU ${cpus}人）`, await q(host, ([n, c]) => window.__o.cpu.length === n && window.__o.cpu.filter(Boolean).length === c, [n, cpus]));
const sameState = async (ctx) => { const L = await Promise.all(ctx.pages.map((p) => q(p, () => JSON.stringify(window.__s)))); return L.every((x) => x === L[0]); };

/* ---------- 展開図あて ---------- */
// 選択肢ごとの、長方形（横・縦）・円（半径）・おうぎ形（ふちの長さ）の画面での大きさと、札からのはみ出し
const netsOf = (p) => q(p, () => [...document.querySelectorAll('.tn-choice')].map((b) => {
  const svg = b.querySelector('.tn-net'), B = b.getBoundingClientRect(), k = (e) => { const m = e.getScreenCTM(); return Math.hypot(m.a, m.b); };
  const r1 = (v) => Math.round(v * 10) / 10, E = [...svg.querySelectorAll('rect,circle,path')];
  return {
    rect: E.filter((e) => e.tagName === 'rect').map((e) => [r1(e.width.baseVal.value * k(e)), r1(e.height.baseVal.value * k(e))]),
    circle: E.filter((e) => e.tagName === 'circle').map((e) => r1(e.r.baseVal.value * k(e))),
    fan: E.filter((e) => e.tagName === 'path').map((e) => r1(e.getTotalLength() * k(e))),
    out: r1(Math.max(...E.flatMap((e) => { const R = e.getBoundingClientRect(); return [B.left - R.left, R.right - B.right, B.top - R.top, R.bottom - B.bottom]; }))),
  };
}));
async function tenkaiSize(ctx) {
  const { host, ok, shot } = ctx, kinds = ['cylinder', 'cone', 'cylinder', 'cone'], out = [];
  await grabState(host, 'tenkai');
  const qs = await q(host, async (kinds) => {
    const at = (f) => import(new URL(`js/games/${f}.js`, location.href).href), rnd = (await at('util')).mulberry32(7), T = await at('tenkai');
    return kinds.map((k) => ({ ...T.makeQuestion(k, rnd), color: '#f3c98b' }));
  }, kinds);
  await from(ctx, { qs });
  await cpuIs(host, (s, p) => (s.phase === 'open' && s.solved[p] === null && !s.miss[p] ? { t: 'ans', q: s.q, c: 0, ms: 900 } : null));
  for (const [i, kind] of kinds.entries()) {
    if (!await phase(host, 'open', i)) { ok(`前提: ${i + 1}問目が出る`, false); break; }
    for (const [w, h] of WIDTHS) {
      await size(host, w, h);
      const L = await netsOf(host), flat = (k) => L.flatMap((x) => x[k]), even = (a) => !a.length || Math.max(...a) - Math.min(...a) <= 0.3;
      const main = kind === 'cylinder' ? flat('rect') : flat('fan');
      ok(`前提: ${i + 1}問目（${kind}）幅${w}: 選択肢が4つで、どれにも${kind === 'cylinder' ? '長方形' : 'おうぎ形'}がある・円は3つ以上`, L.length === 4 && main.length === 4 && flat('circle').length >= 3, L);
      ok(`1 ${i + 1}問目（${kind}）幅${w}: 同じ部品は4つの選択肢で同じ大きさ`, even(flat('rect').map((x) => x[0])) && even(flat('rect').map((x) => x[1])) && even(flat('circle')) && even(flat('fan')), L);
      ok(`2 ${i + 1}問目（${kind}）幅${w}: 展開図が札から切れない`, L.every((x) => x.out <= 0), L.map((x) => x.out));
      out.push([kind, w, flat('rect')[0] ?? null, flat('circle')[0], flat('fan')[0] ?? null, flat('circle').length]);
      if (i < 2) await shot(host, `tenkai-${kind}-${w}`);
    }
    await size(host, 390, 844);
    await host.click('.tn-choice >> nth=0');
  }
  return out;
}

/* ---------- まちがい字さがし ---------- */
// 正しい字の札（::before）の四角を割り出し、字（黒い所。行の高さを除いた 1em 分）と重なる縦の長さの、いちばん大きいものを返す。own は、札のすぐ下の、まちがいの字そのものとの重なり
const FIX = () => {
  const b = document.querySelector('#board .gj-ch[data-fix]');
  if (!b) return null;
  const c = getComputedStyle(b, '::before'), R = b.getBoundingClientRect(), n = (k) => parseFloat(c[k]) || 0, more = c.boxSizing === 'border-box' ? 0 : 1;
  const w = n('width') + more * (n('paddingLeft') + n('paddingRight') + 2 * n('borderTopWidth')), h = n('height') + more * (n('paddingTop') + n('paddingBottom') + 2 * n('borderTopWidth'));
  const M = c.transform === 'none' ? { m41: 0, m42: 0 } : new DOMMatrixReadOnly(c.transform), bt = parseFloat(getComputedStyle(b).borderTopWidth);
  const left = R.left + bt + n('left') + M.m41, bottom = R.top + bt + M.m42, top = bottom - h; // bottom: 100% は、ボタンの枠の内側の上のふち
  let worst = { px: 0, on: null }, own = 0;
  for (const e of document.querySelectorAll('#board .gj-ch')) {
    const g = document.createRange(); g.selectNodeContents(e);
    const r = g.getBoundingClientRect(), fs = parseFloat(getComputedStyle(e).fontSize), mid = (r.top + r.bottom) / 2, ink = { top: mid - fs / 2, bottom: mid + fs / 2 };
    if (Math.min(r.right, left + w) - Math.max(r.left, left) <= 1) continue;
    const px = Math.min(ink.bottom, bottom) - Math.max(ink.top, top);
    if (e === b) own = Math.max(0, Math.round(px * 10) / 10);
    else if (px > worst.px) worst = { px: Math.round(px * 10) / 10, on: e.textContent, ink: Math.round(fs) };
  }
  const rows = new Set([...document.querySelectorAll('#board .gj-ch')].map((e) => Math.round(e.getBoundingClientRect().top)));
  const up = document.querySelector('#board .kj-card').getBoundingClientRect().top;
  return { ...worst, own, fix: b.dataset.fix, row: [...rows].sort((x, y) => x - y).indexOf(Math.round(R.top)) + 1, rows: rows.size, h: Math.round(h * 10) / 10, over: Math.round((up - top) * 10) / 10 };
};
async function gojiFix(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await grabState(host, 'goji');
  // まちがいの字が2行目以降に来る問題を1つ選ぶ（長い文の、後ろの方にまちがいがあるもの）
  const pick = await q(host, async () => {
    const D = await import(new URL('js/games/goji-data.js', location.href).href), L = Object.values(D).find(Array.isArray);
    return L.map((t, i) => [i, t.replace(/\{(.):.\}/, '$1').length, t.indexOf('{')]).filter((x) => x[2] >= 10).sort((a, b) => b[1] - a[1])[0];
  });
  ok('前提: まちがいの字が11文字目より後ろの問題がある', !!pick, pick);
  await from(ctx, { qs: [pick[0], 0, 1, 2, 3] });
  await cpuIs(host, (s, p) => (s.phase === 'open' && s.solved[p] === null && !s.miss[p] ? { t: 'ans', q: s.q, i: 0, ms: 900 } : null));
  ok('前提: 1問目が出る', await phase(host, 'open', 0));
  await host.click('#board .gj-ch >> nth=1');
  ok('前提: 答えの場面になる', await phase(host, 'shown', 0, 12000));
  await sleep(300);
  const live = await q(host, FIX);
  await shot(host, 'goji-live');
  ok('1 部屋の答えの場面で、正しい字の札が上の行の字にかぶらない', live?.row > 1 && live.px === 0 && live.own === 0, live);
  // 120問の全部を、同じ画面の答えの場面で描いて測る
  const out = { live };
  for (const [w, h] of WIDTHS) {
    await size(host, w, h);
    const L = await q(host, async (src) => {
      const FIX = eval(`(${src})`), G = window.__G, root = document.getElementById('board'), o = { ...window.__o, fresh: false, onMove: () => {} };
      const D = await import(new URL('js/games/goji-data.js', location.href).href), n = Object.values(D).find(Array.isArray).length, s0 = window.__s, res = [];
      for (let i = 0; i < n; i++) { G.render(root, { ...s0, phase: 'shown', q: 0, qs: [i, 1, 2, 3, 4] }, o); res.push({ i, ...FIX() }); }
      const bad = res.filter((x) => x.px > 0 || x.own > 0).sort((a, b) => b.px + b.own - a.px - a.own), top = bad[0] ?? res.filter((x) => x.row > 1).sort((a, b) => b.rows - a.rows)[0];
      window.__G.__still = true;
      G.render(root, { ...s0, phase: 'shown', q: 0, qs: [top.i, 1, 2, 3, 4] }, o);
      return { n, low: res.filter((x) => x.row > 1).length, bad: bad.length, worst: bad.slice(0, 3), over: Math.max(...res.map((x) => x.over)), h: top.h };
    }, String(FIX));
    await shot(host, `goji-all-${w}`);
    ok(`前提: 幅${w}: 120問を描けて、まちがいの字が2行目以降の問題がある`, L.n === 120 && L.low > 10, L);
    ok(`2 幅${w}: 120問のどれでも、正しい字の札が上の行の字にかぶらない`, L.bad === 0, L);
    ok(`3 幅${w}: 1行目の札が、問題の枠の外へ出ない`, L.over <= 0, L.over);
    out[w] = L;
  }
  return out;
}

/* ---------- お金ぴったり払い ---------- */
// 品物の行と、残りの枚数の札の、切れ・かさなり（字は Range の四角の、上下の行間を除いた 1em 分）
const PURSE = () => {
  const ink = (e) => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), fs = parseFloat(getComputedStyle(e).fontSize), m = (r.top + r.bottom) / 2; return { l: r.left, r: r.right, t: m - fs * 0.45, b: m + fs * 0.45, lines: new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size }; };
  const hit = (a, b) => Math.min(a.r, b.r) - Math.max(a.l, b.l) > 0.5 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 0.5;
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; };
  const bad = [], items = [...document.querySelectorAll('.ok-items li')].map((li) => ({ li: box(li), name: ink(li.querySelector('span')), yen: ink(li.querySelector('b')), t: li.innerText.replace(/\s+/g, ' ') }));
  for (const x of items) {
    if (x.name.lines > 1 || x.yen.lines > 1) bad.push(`折り返す ${x.t}`);
    if (x.name.l < x.li.l - 0.5 || x.yen.r > x.li.r + 0.5 || x.li.r > innerWidth || x.li.l < 0) bad.push(`切れる ${x.t}`);
    if (hit(x.name, x.yen)) bad.push(`品名と値段が重なる ${x.t}`);
  }
  const M = [...document.querySelectorAll('.ok-tray .ok-m')], F = M.map((m) => ({ c: m.className.match(/ok-v\d+/)[0], face: ink(m.querySelector('.ok-face')), left: box(m.querySelector('.ok-left')), num: ink(m.querySelector('.ok-left')) }));
  for (const a of F) {
    if (a.left.r > innerWidth || a.num.l < a.left.l || a.num.r > a.left.r) bad.push(`残りの枚数が切れる ${a.c}`);
    for (const b of F) { if (hit(a.left, b.face)) bad.push(`${a.c} の残りの枚数が ${b.c} の字にかぶる`); if (a !== b && hit(a.left, b.left)) bad.push(`${a.c} と ${b.c} の残りの枚数が重なる`); }
  }
  return { bad, items: items.length, coins: F.length, fs: parseFloat(getComputedStyle(document.querySelector('.ok-tray .ok-left')).fontSize) };
};
async function okaneNarrow(ctx) {
  const { host, ok, shot } = ctx, out = {};
  await from(ctx);
  ok('前提: 1問目が出る', await phase(host, 'open', 0));
  for (const [w, h] of WIDTHS) {
    await size(host, w, h);
    const v = await q(host, PURSE);
    await shot(host, `okane-live-${w}`, { full: true });
    ok(`1 幅${w}: 品物の行と残りの枚数が、切れも重なりもしない（部屋の1問目）`, v.items >= 2 && v.coins >= 9 && !v.bad.length, v);
    // 種を替えた40局の全部の問題を、同じ画面で描いて測る
    const L = await q(host, (src) => {
      const PURSE = eval(`(${src})`), G = window.__G, root = document.getElementById('board'), o = { ...window.__o, fresh: false, onMove: () => {} }, s0 = window.__s, bad = {};
      let n = 0, three = 0, wide = { w: 0 };
      for (let sd = 1; sd <= 40; sd++) {
        const s = G.init(s0.n, sd, { rules: s0.rules });
        for (let k = 0; k < s.qs.length; k++) {
          G.render(root, { ...s, phase: 'open', q: k }, o);
          const v = PURSE(); n++; if (v.items === 3) three++;
          for (const x of v.bad) bad[x.replace(/ [^ぁ-ん]*$/, '')] = x;
          const max = Math.max(...[...document.querySelectorAll('.ok-items span')].map((e) => e.getBoundingClientRect().width)); if (max > wide.w) wide = { w: Math.round(max), sd, k };
        }
      }
      G.render(root, { ...G.init(s0.n, wide.sd, { rules: s0.rules }), phase: 'open', q: wide.k }, o);
      return { n, three, bad: Object.values(bad), wide };
    }, String(PURSE));
    await shot(host, `okane-all-${w}`, { full: true });
    ok(`2 幅${w}: 400問のどれでも、切れも重なりもしない`, L.n === 400 && L.three > 50 && !L.bad.length, L);
    out[w] = { v, L };
  }
  return out;
}

/* ---------- マッチ棒パズル早解き ---------- */
async function matchboBonus(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx, out = [];
  await grabState(host, 'matchbo');
  const qs = await q(host, async () => (await import(new URL('js/games/matchbo.js', location.href).href)).makeQuestions(11, 20, { bonus: true }).filter((x) => x.altMv).slice(0, 3));
  ok('前提: 直し方が2通りの問題が3つある', qs.length === 3, qs.length);
  await addCpu(ctx);
  await from(ctx, { qs });
  await seatsAre(ctx, 3, 1);
  // CPU は、人の2人が解いたあとに、1つ目の直し方で解く
  await cpuIs(host, (s, p) => { const t = s.solved.filter((v) => v !== null); return s.phase === 'open' && s.solved[p] === null && t.length === s.n - 1 ? { t: 'done', q: s.q, ms: Math.max(...t) + 300, mv: s.qs[s.q].sol } : null; });
  const tap = async (p, i) => { const b = await p.locator('.mb-eq .mb-hit').nth(i).evaluate((e) => { const R = e.ownerSVGElement.getScreenCTM(), x = (e.x1.baseVal.value + e.x2.baseVal.value) / 2, y = (e.y1.baseVal.value + e.y2.baseVal.value) / 2; return [R.a * x + R.e, R.d * y + R.f]; }); await p.mouse.click(...b); };
  const solve = async (p, mv) => { await tap(p, mv[0]); await sleep(80); await tap(p, mv[1]); };
  // 先に解く人・あとの人の直し方（true なら先の人と別）
  const plan = [[host, g, true], [g, host, false], [g, host, true]];
  for (const [i, [a, b, other]] of plan.entries()) {
    if (!await all(ctx, (p) => phase(p, 'open', i))) { ok(`前提: ${i + 1}問目が出る`, false); break; }
    await sleep(900);
    await solve(a, qs[i].sol);
    await sleep(500);
    await solve(b, other ? qs[i].altMv : qs[i].sol);
    ok(`前提: ${i + 1}問目の結果が2台に出る`, await all(ctx, (p) => phase(p, 'shown', i)));
    await sleep(200);
    const V = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, last: window.__s.last, solved: window.__s.solved, chips: [...document.querySelectorAll('.cc-steady .pt-extra')].map((e) => e.textContent), two: !!document.querySelector('.mb-two') }))));
    const sa = V[pages.indexOf(a)].me, sb = V[pages.indexOf(b)].me, sc = 3 - sa - sb, L = V[0].last;
    const want = []; want[sa] = 3; want[sb] = other ? 3 : 2; want[sc] = 1;
    ok(`1 ${i + 1}問目: ${other ? '別の直し方のあとの人だけに +1点が付く' : '同じ直し方なら、だれにも付かない'}`, L.bonus[sb] === (other ? 1 : 0) && !L.bonus[sa] && !L.bonus[sc] && L.pts.join() === want.join() && V[0].solved[sa] < V[0].solved[sb], V);
    ok(`2 ${i + 1}問目: 2台で点も印も同じ（🎁 は +1点の人の札だけ）`, JSON.stringify(V[0].last) === JSON.stringify(V[1].last) && V.every((v) => v.chips.every((t, p) => t.includes('🎁') === (other && p === sb)) && v.two), V.map((v) => v.chips));
    if (i === 0) for (const p of pages) await shot(p, `matchbo-${who(pages.indexOf(p))}`);
    out.push({ pts: L.pts, bonus: L.bonus, chips: V[1].chips });
  }
  ok('3 2台とも決着し、局面が同じ', (await waitStamp(pages, 12000)).every(Boolean) && await sameState(ctx), await q(host, () => window.__s.scores));
  return out;
}

/* ---------- かぶったら0点 ---------- */
async function kaburiTop(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx, out = [];
  await addCpu(ctx);
  await from(ctx, { total: 3 });
  await seatsAre(ctx, 4, 2);
  // [ホスト, ゲスト, CPU, CPU] の数字。1回目: 全部ちがう・2回目: 人の2人がかぶる・3回目: ゲストがいちばん大きい
  const plan = [[4, 1, 2, 3], [2, 2, 1, 3], [1, 5, 3, 4]];
  await cpuIs(host, (s, p) => (s.phase === 'open' && s.picks[p] === null ? { t: 'pick', r: s.r, v: [[2, 3], [1, 3], [3, 4]][s.r][window.__o.cpu.slice(0, p).filter(Boolean).length] } : null));
  for (const [i, v] of plan.entries()) {
    if (!await all(ctx, (p) => phase(p, 'open', i))) { ok(`前提: ${i + 1}回目が始まる`, false); break; }
    for (const [k, p] of [host, g].entries()) { await p.click(`.kb-num[data-v="${v[k]}"]`); await p.click('.kb-go'); }
    ok(`前提: ${i + 1}回目の結果が2台に出る`, await all(ctx, (p) => phase(p, 'shown', i, 6000)));
    const hid = await q(g, () => Math.max(...[...document.querySelectorAll('.pt-extra .flip-after, .kb-reveal')].map((e) => Number(getComputedStyle(e).opacity))));
    await sleep(1700); // 札が返り切るまで
    const V = await Promise.all(pages.map((p) => q(p, () => ({
      me: window.__o.me, pts: window.__s.last.pts, picks: window.__s.picks,
      chips: [...document.querySelectorAll('.cc-steady .pt-extra')].map((e) => ({ t: e.textContent, op: Number(getComputedStyle(e.firstElementChild).opacity), cut: e.scrollWidth > e.clientWidth + 1 })),
      rows: [...document.querySelectorAll('.kb-row')].map((e) => ({ v: Number(e.querySelector('.kb-v').textContent), t: e.querySelector('.kb-tag').textContent, low: e.classList.contains('low'), w: e.scrollWidth > e.clientWidth + 1 })),
    }))));
    for (const p of pages) await shot(p, `kaburi-${i + 1}-${who(pages.indexOf(p))}`);
    const P = V[0].picks, dup = (x) => P.filter((y) => y === x).length > 1, top = Math.max(...P.filter((x) => !dup(x)));
    const tag = (x) => (dup(x) ? 'かぶり 0点' : x === top ? `+${x}点` : '届かず 0点'), chip = (x) => (dup(x) ? `${x} かぶり` : x === top ? `${x} → +${x}` : `${x} 届かず`);
    ok(`1 ${i + 1}回目: 数字の行に「${[...new Set(P.map(tag))].join('」「')}」が正しく出る`, V.every((v) => v.rows.length === new Set(P).size && v.rows.every((x) => x.t === tag(x.v) && x.low === (tag(x.v) === '届かず 0点') && !x.w)), V.map((v) => v.rows));
    ok(`2 ${i + 1}回目: 名前の札にも「${[...new Set(P.map(chip))].join('」「')}」が出て、切れない`, V.every((v) => v.chips.every((x, p) => x.t === chip(P[p]) && x.op > 0.95 && !x.cut)), V.map((v) => v.chips));
    ok(`3 ${i + 1}回目: 点をもらうのは、かぶらなかった中でいちばん大きい人だけ`, V.every((v) => v.pts.every((x, p) => x === (!dup(P[p]) && P[p] === top ? top : 0))), V.map((v) => v.pts));
    if (i === 0) ok('前提: 札が返る前は、結果がまだ見えない', hid < 0.2, hid);
    out.push({ P, chips: V[0].chips.map((x) => x.t), rows: V[0].rows.map((x) => x.t) });
  }
  ok('4 2台とも決着し、局面が同じ', (await waitStamp(pages, 12000)).every(Boolean) && await sameState(ctx));
  return out;
}

/* ---------- 旗揚げ（まちがえたら脱落） ---------- */
async function flagsOut(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  await addCpu(ctx);
  await from(ctx);
  await seatsAre(ctx, 3, 1);
  // CPU は、1問目だけ赤を逆にする（まちがえる）
  await cpuIs(host, (s, p) => { if (s.phase !== 'open' || s.ans[p] || s.out[p] !== null) return null; const w = s.cmds[s.q].pose; return { t: 'pose', q: s.q, r: s.q ? w.r : 1 - w.r, w: w.w, ms: 700, n: 1 }; });
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me))), cpu = 3 - seats[0] - seats[1];
  // 正しい形（wrong なら赤だけ逆）になるまで、自分の旗を押す
  const raise = async (p, i, wrong) => { const t = await q(p, (i) => ({ want: window.__s.cmds[i].pose, now: i ? window.__s.cmds[i - 1].pose : { r: 0, w: 0 } }), i); for (const c of ['r', 'w']) if ((c === 'r' && wrong ? 1 - t.want.r : t.want[c]) !== t.now[c]) await p.locator(`.fl-btn.${c}.playable`).click({ timeout: 2500 }); };
  const chips = () => Promise.all(pages.map((p) => q(p, () => [...document.querySelectorAll('.cc-steady .pt-extra')].map((e) => e.textContent.trim()))));
  ok('前提: 1問目が2台に出る', await all(ctx, (p) => phase(p, 'open', 0)));
  await Promise.all(pages.map((p) => raise(p, 0, false)));
  ok('前提: 1問目の答え合わせになる', await all(ctx, (p) => phase(p, 'shown', 0, 8000)));
  const c1 = await chips();
  ok('1 まちがえた CPU の札に「× 脱落」が出て、人の2人は残る', c1.every((v) => v[cpu] === '× 脱落' && seats.every((p) => v[p].startsWith('○'))), c1);
  ok('前提: 2問目が2台に出る', await all(ctx, (p) => phase(p, 'open', 1)));
  const c2 = await chips(), st = await q(host, () => document.querySelector('#status').innerText.replace(/\s+/g, ' '));
  await shot(g, 'flags-2');
  ok('2 次の問題では、その札が「脱落（第1問）」になり、上の知らせが「残り2人」', c2.every((v) => v[cpu] === '脱落（第1問）' && seats.every((p) => v[p] === '')) && st.includes('残り2人'), { c2, st });
  await Promise.all([raise(host, 1, false), raise(g, 1, true)]);
  ok('3 1人だけ残った2問目で終わり、判子が2台に出る', (await waitStamp(pages, 15000)).every(Boolean) && await all(ctx, (p) => q(p, () => window.__s.phase === 'end' && window.__s.q === 1)));
  await sleep(600);
  const E = await Promise.all(pages.map((p) => q(p, () => ({ win: window.__G.result(window.__s).winners, stamp: window.__stamp, text: document.querySelector('#status').innerText.replace(/\s+/g, ' '), out: window.__s.out, chips: [...document.querySelectorAll('.cc-steady .pt-extra')].map((e) => e.textContent.trim()) }))));
  for (const p of pages) await shot(p, `flags-end-${who(pages.indexOf(p))}`);
  ok('4 2台とも、勝ちはホスト1人（ホストには「あなたの勝ち」・ゲストには名前で）', await sameState(ctx) && E.every((v) => v.win.join() === String(seats[0])) && E[0].text.includes('あなたの勝ち') && E[1].text.includes('ホストの勝ち'), E);
  ok('5 終わりの札: 先に落ちた CPU は「脱落（第1問）」・最後にまちがえたゲストは「× 脱落」', E.every((v) => v.chips[cpu] === '脱落（第1問）' && v.chips[seats[1]] === '× 脱落'), E.map((v) => v.chips));
  return { c1: c1[0], c2: c2[0], end: E.map((v) => [v.stamp, v.text.slice(0, 40)]) };
}

/* ---------- 早送りの部屋（全部のゲームを順に回る） ---------- */
// 中継サーバーの代わりに同じブラウザの中だけで配り（公開の中継サーバーに部屋が増えない）、Playwright の page.clock で早送りする（unverified-1226-u6.mjs と同じ作り）
const FAKE_MQTT = `window.mqtt = { connect() {
  const ls = {}, bc = new BroadcastChannel('g7-mqtt'); let topic = null, open = true;
  const emit = (e, ...a) => (ls[e] || []).forEach((f) => f(...a));
  const c = { on(e, f) { (ls[e] = ls[e] || []).push(f); return c; }, subscribe(t, o, cb) { topic = t; setTimeout(() => cb && cb(null), 5); },
    publish(t, p) { if (!open) return; bc.postMessage([t, p]); setTimeout(() => { if (open && t === topic) emit('message', t, p); }, 15); }, end() { open = false; bc.close(); }, stream: { destroy() {} } };
  bc.onmessage = (e) => { if (open && e.data[0] === topic) emit('message', e.data[0], e.data[1]); };
  setTimeout(() => emit('connect'), 10); return c; } };`;
const { ownerKey, storeKey } = ownerMark();
// 部屋を作り、CPU を足して始める。返すのは画面（使い終わったら close()）
export async function quickRoom(ctx, id, { rules = [], cpus = 0, big = false, name = 'ホスト', w = 390, h = 844, clock = true, dsf = 1, before = null } = {}) {
  const c = await ctx.host.context().browser().newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, locale: 'ja-JP', reducedMotion: clock ? 'reduce' : 'no-preference' });
  await c.route(/mqtt(\.min)?\.js/, (x) => x.fulfill({ contentType: 'text/javascript', body: FAKE_MQTT }));
  await c.addInitScript((ls) => { try { for (const [k, v] of Object.entries(ls)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* about:blank */ } }, { [storeKey]: ownerKey, 'bg-view': JSON.stringify({ big, twoTap: false, shapes: false }) });
  const p = await c.newPage();
  p.setDefaultTimeout(12000);
  ctx.watchErr(id, p);
  if (clock) await p.clock.install();
  await p.goto(ctx.base);
  await p.waitForSelector('#game-list .tile');
  await p.click(`.game-cat:not([data-cat="fav"]) .tile[data-id="${id}"]`);
  await p.click('button:has-text("部屋を作る")');
  await p.fill('#ask-name', name);
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#dock button:has-text("始める")');
  for (const x of ruleEvals(id, rules)) await p.evaluate(x.eval);
  for (let i = 0; i < cpus; i++) { const b = p.locator('[data-keep="cpu-plus"]:not([disabled])'); if (!await b.count()) break; await b.click(); } // 2人ずつ増えるゲームは、早く上限に着く
  await grabState(p, id);
  if (before) await before(p);
  await p.click('#dock button:has-text("始める"):not([disabled])');
  p.done = () => c.close().catch(() => {});
  return p;
}
// list を jobs 本ずつ同時に回す。1本が投げても続ける（res[id].err に残す）
async function tour(ctx, list, jobs, one) {
  const res = {}, queue = [...list];
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (queue.length) {
      const id = queue.shift();
      if (ctx.timeLeft() < 12000) { res[id] = { late: true }; continue; }
      try { res[id] = await one(id); } catch (e) { res[id] = { err: String(e.message).split('\n')[0].slice(0, 160) }; }
    }
  }));
  const late = Object.keys(res).filter((id) => res[id].late);
  if (late.length) ctx.overTime(`${late.join('・')} を見るまで`);
  return res;
}

/* ---------- 名前の札の下の行 ---------- */
// 札の下の字・押す所の位置（ページの中での座標）・札の段の高さ
const SPOTS = () => {
  const s = window.__s, at = {}, live = {};
  for (const e of document.querySelectorAll('#board :is(button, input, textarea, select, canvas, svg, [role=button], .live, .playable)')) {
    if (e.closest('.cc-opps') || e.parentElement.closest('svg, button') || e.closest('[hidden]')) continue;
    if (e.matches('svg:not(.live, .playable)') && getComputedStyle(e).touchAction === 'auto') continue; // 触って遊ばない絵（走る車・顔など）
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const k = `${e.tagName.toLowerCase()}.${e.classList[0] ?? ''}`, y = Math.round((r.top + scrollY) * 10) / 10;
    (at[k] ??= []).push(y);
    if (e.matches('canvas, .live, .playable, :is(button, input, textarea, select):enabled')) (live[k] ??= []).push(y);
  }
  for (const a of [...Object.values(at), ...Object.values(live)]) a.sort((x, y) => x - y); // 札を入れ替えて遊ぶもの（ジグソーなど）は並び順が変わるので、種類ごとに高さの並びで比べる
  const row = document.querySelector('#board .cc-opps');
  return { scene: s ? `${s.phase}|${s.q ?? ''}|${s.r ?? ''}|${s.k ?? ''}` : null, over: !!(s && window.__G.result?.(s)), chips: [...(row?.querySelectorAll('.pt-extra') ?? [])].map((e) => e.textContent.trim()), n: window.__o?.names?.length ?? 0, me: window.__o?.me ?? -1, live, h: row?.getBoundingClientRect().height ?? null, at };
};
// 札の下の字が変わった前（a）と後（b）で、押す所が縦に何 px ずれたか（数の変わらなかった種類だけを、高さの並びで比べる）。
// 自分の札の字が変わったとき（決め終わった・脱落した など）は、そのあとも押せる物だけを比べる
const shift = (a, b) => {
  const own = a.chips[b.me] !== b.chips[b.me], A = own ? a.live : a.at, B = own ? b.live : b.at, out = { n: 0, dy: 0, where: null };
  for (const k of Object.keys(B)) if (A[k]?.length === B[k].length) { out.n++; B[k].forEach((y, i) => { const d = Math.round(Math.abs(y - A[k][i]) * 10) / 10; if (d > out.dy) Object.assign(out, { dy: d, where: k }); }); }
  return out;
};
// 遊んでいる間に札の下の字が変わらないゲーム
const SAME = { somen: '下の行が無い', tsoccer: '組と役だけ', sunayama: '終わってから「倒した」が出るだけ' };
// 自分の番なら、ゲームの CPU と同じ考え方の手を自分の画面から送る
const act = (p) => q(p, () => { const s = window.__s, o = window.__o, G = window.__G; if (!s || !o?.canMove || !G.cpu || G.result?.(s)) return; let m = null; try { m = G.cpu(s, o.me, { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) }); } catch { /* 人の席では考えられない場面 */ } if (m) o.onMove(m); });
const STEADY_RULES = { sunayama: ['score=true'], nanpure: ['size=6', 'clue=false'], slide: ['size=3'], jigsaw: ['size=3'], tsunagi: ['size=5'], hitofude: ['level=easy'], daruma: ['length=short'] };
async function steady(ctx, ids) {
  const { ok } = ctx;
  ok('前提: 見るゲームがある（STEADY_IDS で絞ったときは、そのゲームの入っている回を流す）', ids.length > 0, IDS);
  const res = await tour(ctx, ids, 3, async (id) => {
    const g = GAMES[id], p = await quickRoom(ctx, id, { rules: STEADY_RULES[id] ?? [], big: true, cpus: Math.max(0, Math.min(4, g.maxPlayers ?? 4) - (g.minPlayers ?? 2)), name: 'あいうえおかきくけこ' });
    const out = { n: 0, m: 0, dy: 0, dh: 0, seats: 0, row: false, words: [] }, t0 = Date.now();
    try {
      let was = null;
      for (let k = 0; k < 400 && out.n < 6 && out.m < 12 && Date.now() - t0 < 9000; k++) {
        await p.clock.fastForward(k > 120 ? 2000 : k > 60 ? 800 : 300);
        const v = await q(p, SPOTS);
        out.seats = Math.max(out.seats, v.n); out.row ||= v.chips.length > 0;
        if (v.over) break;
        if (was?.h && v.h) out.dh = Math.max(out.dh, Math.round(Math.abs(v.h - was.h) * 10) / 10);
        // 札の下の字が変わったところで比べる。場面（問題・段階）が変わると、押す所は札と関係なく動いてよいので、札の段の高さだけを見る
        if (was && was.chips.length === v.chips.length && v.chips.length && was.chips.join() !== v.chips.join()) {
          for (const x of v.chips) if (x && !out.words.includes(x) && out.words.length < 4) out.words.push(x);
          const d = shift(was, v);
          if (was.scene !== v.scene || !d.n) out.m++;
          else { out.n++; if (d.dy > out.dy) Object.assign(out, { dy: d.dy, where: d.where, from: was.chips.join('/'), to: v.chips.join('/') }); }
        }
        was = v;
        if (out.n >= 1 || k > 30) await act(p);
      }
      out.k = Math.round((Date.now() - t0) / 100) / 10;
    } finally { await p.done(); }
    return out;
  });
  const L = Object.entries(res).filter(([, x]) => !x.late);
  for (const [id, x] of L) console.log(`      ${id}（${GAMES[id].name}） ${x.err ? '止まった: ' + x.err : `同じ場面で ${x.n}回・縦 ${x.dy}／場面をまたいで ${x.m}回／札の段の高さ ${x.dh}・${x.seats}人・${x.row ? `「${x.words.join('」「')}」` : '下の行は無い'}`}`);
  ok('前提: どのゲームも始まる', L.every(([, x]) => !x.err), L.filter(([, x]) => x.err));
  ok('前提: どのゲームでも、札の下の字が変わった所を1回は比べた', L.every(([id, x]) => x.err || (x.n + x.m > 0) !== (id in SAME)), L.filter(([id, x]) => !x.err && (x.n + x.m > 0) === (id in SAME)).map(([id]) => id));
  ok('1 札の下の字が出ても変わっても、押す所が縦にずれない（1px まで）', L.every(([, x]) => x.err || x.dy <= 1), L.filter(([, x]) => x.dy > 1));
  ok('2 札の段の高さも変わらない', L.every(([, x]) => x.err || x.dh <= 0.5), L.filter(([, x]) => x.dh > 0.5));
  return Object.fromEntries(L.map(([id, x]) => [id, x.err ?? [x.n, x.m, x.dy, x.dh, x.seats]]));
}

async function steadyOogiri(ctx) {
  const { host, guests: [a, b], pages, ok, shot, sleep } = ctx, L = [], snap = () => Promise.all([host, b].map((p) => q(p, SPOTS)));
  await from(ctx);
  const seat = await q(a, () => window.__o.me), says = (w) => Promise.all([host, b].map((p) => waitFor(p, ([i, w]) => document.querySelectorAll('#board .pt-extra')[i]?.textContent === w, [seat, w], 6000)));
  const say = async (p, t) => { await p.fill('.kj-form input', t); await p.press('.kj-form input', 'Enter'); };
  ok('前提: 答えを書く場面が3台に出る', await all(ctx, (p) => phase(p, 'write', 0)));
  await sleep(300);
  let was = await snap();
  await say(a, 'ねこが寝ていた');
  ok('前提: 答えた人の札に「書いた」が出る', (await says('書いた')).every(Boolean));
  let now = await snap();
  L.push(...now.map((v, i) => ({ at: '書いた', ...shift(was[i], v), h: [was[i].h, v.h] })));
  await shot(b, 'oogiri-write');
  await say(host, 'いぬが寝ていた'); await say(b, '宿題をしていた');
  ok('前提: 投票の場面になる', await all(ctx, (p) => phase(p, 'vote', 0)));
  await sleep(300);
  was = await snap();
  await a.click('button.og-ans >> nth=0');
  ok('前提: 投票した人の札に「投票した」が出る', (await says('投票した')).every(Boolean));
  now = await snap();
  L.push(...now.map((v, i) => ({ at: '投票した', ...shift(was[i], v), h: [was[i].h, v.h] })));
  ok('1 ほかの人が答えても投票しても、自分の入力欄・選ぶボタンが縦にずれず、札の段の高さも変わらない', L.every((x) => x.n > 0 && x.dy <= 1 && Math.abs(x.h[0] - x.h[1]) <= 0.5), L);
  return L;
}

/* ---------- 残り時間の帯の終わり ---------- */
// いまの帯の様子。数字（::after）の四角と、ほかの字の四角のかさなりも返す
const BAR = (at) => {
  const bar = [...document.querySelectorAll(`${at ?? '#board'} .pt-timebar`)].find((e) => e.firstElementChild); // 中身の無いものは、方眼紙レースが始まる前に場所だけ取っている帯
  if (!bar) return null;
  const fill = bar.firstElementChild, c = getComputedStyle(bar, '::after'), m = getComputedStyle(fill).transform, v = { at: Date.now(), w: parseFloat(fill.style.width), hurry: bar.classList.contains('hurry'), sec: bar.dataset.sec, num: c.content, sy: m === 'none' ? 1 : new DOMMatrixReadOnly(m).m22, secs: bar.nextElementSibling?.classList.contains('pt-secs') ? bar.nextElementSibling.textContent : null, on: null };
  if (v.sec) {
    const B = bar.getBoundingClientRect(), fs = parseFloat(c.fontSize), N = { l: B.right - fs * 0.62, r: B.right, t: B.top - 2 - fs, b: B.top - 2 };
    const w = document.createTreeWalker(document.getElementById('screen-play'), NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.nodeValue.trim() || getComputedStyle(n.parentElement).visibility === 'hidden') continue;
      const g = document.createRange(); g.selectNodeContents(n);
      for (const r of g.getClientRects()) { const f = parseFloat(getComputedStyle(n.parentElement).fontSize), mid = (r.top + r.bottom) / 2, y = Math.min(N.b, mid + f * 0.45) - Math.max(N.t, mid - f * 0.45), x = Math.min(N.r, r.right) - Math.max(N.l, r.left); if (x > 0.5 && y > 0.5) v.on = `「${n.nodeValue.trim().slice(0, 12)}」に ${Math.round(x)}x${Math.round(y)}`; }
    }
    v.cut = [...(function* () { for (let a = bar.parentElement; a && a.id !== 'screen-play'; a = a.parentElement) yield a; })()].some((a) => /hidden|clip|auto|scroll/.test(getComputedStyle(a).overflowY) && a.getBoundingClientRect().top > N.t);
  }
  return v;
};
async function barOx(ctx) {
  const { host, ok, shot, sleep } = ctx;
  await grabState(host, 'oxquiz');
  // 長い問題の文が2つ、続けて出るように選ぶ（帯の右上の数字が文にかぶらないかを見る）
  const qs = await q(host, async () => { const { OXQUIZ } = await import(new URL('js/games/oxquiz-data.js', location.href).href); return OXQUIZ.map((x, i) => [x[0].length, i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map((x) => x[1]); });
  await from(ctx, { qs });
  await cpuIs(host, () => null); // だれも答えない
  const watch = async (i) => {
    ok(`前提: ${i + 1}問目が出る`, await phase(host, 'open', i, 20000));
    return q(host, ([src, i]) => new Promise((done) => { const f = eval(`(${src})`), L = [], t0 = performance.now(); const go = () => { const v = f(); L.push({ t: performance.now() - t0, ...v }); if (window.__s.phase === 'open' && window.__s.q === i && performance.now() - t0 < 14000) requestAnimationFrame(go); else done(L); }; go(); }), [String(BAR), i]);
  };
  const shots = async (i) => { await waitFor(host, () => document.querySelector('#board .pt-timebar')?.dataset.sec === '3', null, 14000); await shot(host, `bar-ox-${i + 1}`); };
  const read = (L) => {
    const B = L.filter((x) => x.w !== undefined), left = (x) => x.w / 10, H = B.filter((x) => x.hurry), run = []; // left: 残りの秒（1問10秒）
    for (const x of B) if (x.sec && run.at(-1)?.sec !== x.sec) run.push({ sec: x.sec, at: left(x) });
    const turns = H.map((x) => x.sy).filter((v, i, a) => i > 0 && i < a.length - 1 && (v - a[i - 1]) * (a[i + 1] - v) < 0).length;
    return { n: B.length, first: H[0] && left(H[0]), early: B.filter((x) => left(x) > 5.05 && (x.hurry || x.sec)).length, run, sy: [Math.min(...H.map((x) => x.sy)), Math.max(...H.map((x) => x.sy))].map((v) => Math.round(v * 100) / 100), turns, on: [...new Set(H.map((x) => x.on).filter(Boolean))], cut: H.some((x) => x.cut), num: [...new Set(H.map((x) => x.num))], end: { hurry: B.at(-1).hurry, sec: B.at(-1).sec, w: B.at(-1).w } };
  };
  const [L1] = await Promise.all([watch(0), shots(0)]), a = read(L1);
  ok('1 残り5秒より前は、脈打たず数字も出ない', a.n > 200 && a.early === 0, a);
  ok('2 残り5秒から、右上に 5・4・3・2・1 が1秒ずつ出る', a.run.map((x) => x.sec).join('') === '54321' && a.run.every((x) => Math.abs(x.at - Number(x.sec)) < 0.12) && a.num.join() === '"5","4","3","2","1"', a);
  ok('3 帯の中身が、ゆっくり（片道0.9秒）太くなったり戻ったりする', a.sy[0] < 1.05 && a.sy[1] > 1.28 && a.sy[1] <= 1.36 && a.turns >= 4 && a.turns <= 6, a);
  ok('4 数字が、問題の文にもほかの字にもかぶらず、切れない', !a.on.length && !a.cut, a.on);
  ok('5 0秒になると、脈打つのも数字も消える', !a.end.hurry && a.end.sec === '' && a.end.w === 0, a.end);
  await sleep(300);
  ok('6 答えの場面に進むと、帯ごと消える', await q(host, () => window.__s.phase === 'shown' && !document.querySelector('#board .pt-timebar')));
  await host.emulateMedia({ reducedMotion: 'reduce' });
  const [L2] = await Promise.all([watch(1), shots(1)]), b = read(L2);
  ok('7 動きを減らす設定では、数字は同じように出て、脈打たない', b.run.map((x) => x.sec).join('') === '54321' && b.sy[0] === 1 && b.sy[1] === 1 && !b.on.length, b);
  return { a, b };
}
// 帯を出すゲーム（人1人と CPU で始められるもの）。だれも何もしないまま、早送りで残り0まで進める
const BARS = {
  kanji: [], slide: ['size=3'], tenkai: ['level=hard'], kirigami: [], sakkaku: [], ooi: [], karuta: [], typing: [], race: [], kingyo: [], somen: [], darts: [], strike: [], suika: [], mizukiri: [], iromizu: [], keiba: [], yaminabe: [], kioku: [], hanabi: [], tataite: [], iroji: [], atodashi: [], flags: [], anzan: [], kaijo: ['steal=true'],
};
async function barTour(ctx) {
  const { ok } = ctx;
  const res = await tour(ctx, SHORT ? ['tenkai', 'kirigami', 'karuta', 'typing', 'race', 'flags', 'iroji', 'atodashi', 'anzan'] : Object.keys(BARS), 3, async (id) => {
    const g = GAMES[id], p = await quickRoom(ctx, id, { rules: BARS[id], cpus: Math.max(0, 3 - Math.max(2, g.minPlayers ?? 2)), before: (p) => q(p, () => { window.__G.cpu = () => null; }) });
    const out = { life: 0, secs: null, nums: '', on: null, cut: false, hurry: false, dbl: false, end: null }, t0 = Date.now();
    try {
      let was = null, from = null;
      for (let k = 0; k < 700 && Date.now() - t0 < 16000; k++) {
        // 帯の減り方から残りの時間を見積もり、残り 7.5秒までは大きく送る（本数が多いので、PC が混んでいても上限の時間に収めるため）
        const left = was && from && from.w - was.w > 0.5 ? (was.w * (was.at - from.at)) / (from.w - was.w) : 0;
        await p.clock.fastForward(left > 9000 ? Math.min(6000, Math.round(left - 7500)) : 250);
        const v = await q(p, BAR);
        if (v && (!from || v.w > (was?.w ?? 0) + 5)) { if (out.end) break; from = v; }
        if (v) {
          if (v.w > 0 && from.w - v.w > 5) out.life = Math.round(((v.at - from.at) * 100) / (from.w - v.w)); // 帯の長さ（減り方から出す）
          out.secs = v.secs !== null; out.hurry ||= v.hurry;
          if (v.sec && !out.nums.endsWith(v.sec)) out.nums += v.sec;
          if (v.sec && v.secs !== null) out.dbl = true;
          out.on ??= v.on; out.cut ||= !!v.cut;
          if (v.sec === '3' && !out.shot) { out.shot = true; await ctx.shot(p, `bar-${id}`); }
          if (v.w === 0) out.end = { hurry: v.hurry, sec: v.sec ?? '' };
        } else if (out.end) break;
        was = v;
      }
    } finally { await p.done(); }
    return out;
  });
  const L = Object.entries(res).filter(([, x]) => !x.late), cut = L.length < Object.keys(res).length; // cut: 時間の上限で、見ていないゲームがある
  for (const [id, x] of L) console.log(`      ${id}（${GAMES[id].name}） ${x.err ? '止まった: ' + x.err : `帯 ${(x.life / 1000).toFixed(1)}秒・秒の字 ${x.secs ? 'あり' : 'なし'}・脈 ${x.hurry ? 'あり' : 'なし'}・数字「${x.nums}」${x.on ? '・' + x.on : ''}${x.cut ? '・切れる' : ''}`}`);
  const seen = L.filter(([, x]) => !x.err && x.end), plain = seen.filter(([, x]) => !x.secs), long = plain.filter(([, x]) => x.life >= 7950), low = plain.filter(([, x]) => x.life < 7950);
  ok('前提: どのゲームも始まり、帯が0になるまで見た', L.length === seen.length, L.filter(([, x]) => x.err || !x.end));
  ok('1 8秒以上の帯は、残り5秒から 5・4・3・2・1 が出る', (cut || long.length >= 5) && long.every(([, x]) => x.hurry && x.nums === '54321'), long.map(([id, x]) => [id, x.life, x.nums]));
  ok('2 その数字が、ほかの字にかぶらず、切れない', long.every(([, x]) => !x.on && !x.cut), long.filter(([, x]) => x.on || x.cut).map(([id, x]) => [id, x.on, x.cut]));
  ok('3 8秒より短い帯では、脈打たず数字も出ない', (cut || low.length >= 3) && low.every(([, x]) => !x.hurry && !x.nums), low.map(([id, x]) => [id, x.life, x.hurry, x.nums]));
  ok('4 秒の字のある帯（漢字・15パズルなど）は、脈打つが数字は重ねない', (cut || seen.some(([, x]) => x.secs)) && seen.filter(([, x]) => x.secs).every(([, x]) => x.hurry && !x.nums && !x.dbl), seen.filter(([, x]) => x.secs).map(([id, x]) => [id, x.life, x.hurry, x.nums]));
  ok('5 0秒になると、脈打つのも数字も消える', seen.every(([, x]) => !x.end.hurry && !x.end.sec), seen.map(([id, x]) => [id, x.end]));
  return Object.fromEntries(L.map(([id, x]) => [id, x.err ?? [x.life, x.secs, x.nums]]));
}

async function barPart(ctx) {
  const { ok, shot } = ctx, L = [];
  for (const [id, ph, rules] of [['oekaki', 'draw', {}], ['oekaki', 'choose', { pick: 'on' }], ['wordwolf', 'talk', {}], ['doubt', 'toss', { join: true }]]) for (const [w, h] of WIDTHS) {
    const p = await quickRoom(ctx, 'ooi', { w, h, cpus: 1 }), x = { id, ph, w, nums: '', diff: [], on: null };
    try {
      await waitFor(p, () => !!window.__o && !!window.__s, null, 8000);
      // 始まっている部屋の盤を隠し、その下に、3人の局面をそのゲームの描き方で描く
      const ms = await q(p, async ([id, ph, rules]) => {
        const G = (await import(new URL(`js/games/${id}.js`, location.href).href)).default ?? Object.values(await import(new URL(`js/games/${id}.js`, location.href).href)).find((x) => x?.render && x?.init);
        let s = G.init(3, 7, { rules: { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...rules } });
        if (id === 'doubt') { // 1人目がうそを出し、ほかの2人がダウトする
          const a = s.turn;
          s = G.apply(s, { p: a, t: 'play', cards: [s.hands[a].find((c) => Number(c.slice(1)) !== 1)] });
          for (const p of [0, 1, 2].filter((p) => p !== a)) s = G.apply(s, { p, t: 'doubt', w: s.plays, ms: 500 + p });
          s = G.apply(s, { p: -1, t: 'close', w: s.plays });
        } else s = { ...s, phase: ph };
        const old = document.getElementById('board'), root = document.createElement('div'), me = id === 'doubt' ? s.tossers[0] : ph === 'choose' ? s.turn : 1;
        root.id = 'board2'; old.after(root); old.style.display = 'none';
        document.getElementById('screen-play').dataset.game = id;
        G.render(root, s, { ...window.__o, me, names: ['あいうえおかきくけこ', 'さしすせそたちつてと', 'なにぬねのはひふへほ'], cpu: [false, false, false], fresh: false, watching: false, canMove: true, onMove() {}, stream() {} });
        return id === 'wordwolf' ? s.minutes * 60000 : ph === 'draw' ? s.limit * 1000 : 10000;
      }, [id, ph, rules]);
      await p.clock.fastForward(ms - 7000);
      for (let k = 0; k < 40; k++) {
        const v = await q(p, BAR, '#board2');
        if (!v || v.w === 0) break;
        if (v.sec && !x.nums.endsWith(v.sec)) x.nums += v.sec;
        x.on ??= v.on;
        const t = await q(p, () => document.querySelector('#board2 .ww-left')?.textContent ?? null);
        if (v.sec && t && t !== `残り 0:0${v.sec}`) x.diff.push(`${t} と ${v.sec}`);
        if (v.sec === '3' && !x.shot) { x.shot = true; await q(p, () => document.querySelector('#board2 .pt-timebar').scrollIntoView({ block: 'center' })); await shot(p, `bar-part-${id}-${ph}-${w}`); }
        await p.clock.fastForward(250);
      }
    } catch (e) { x.err = String(e.message).split('\n')[0].slice(0, 160); } finally { await p.done(); }
    L.push(x);
  }
  ok('前提: どれも残り5秒で 5・4・3・2・1 が出た', L.length === 8 && L.every((x) => x.nums === '54321'), L);
  ok('1 数字が、ほかの字にかぶらない', L.every((x) => !x.on), L.filter((x) => x.on));
  ok('2 ワードウルフの「残り 0:03」の字と、帯の数字が同じ', L.every((x) => !x.diff.length), L.filter((x) => x.diff.length).map((x) => [x.w, x.diff.slice(0, 5)]));
  return L;
}

/* ---------- 通信の遅れ ---------- */
// 受け取りを順番のまま遅らせられるようにする（net.js の受け取りの1行の前に差し込む。読み直しが要るので、始める前の待合室で入れる）
async function lateArm({ pages, host, sleep }) {
  for (const p of pages) {
    await p.route('**/js/net.js*', async (x) => {
      const res = await x.fetch(), t = await res.text(), a = 'if (msg.from === myId) { onSelf?.(msg); return; }';
      if (t.split(a).length !== 2) throw new Error('net.js の差し替える行が1つでない');
      await x.fulfill({ response: res, body: t.replace(a, () => 'if ((msg.from !== myId || globalThis.__lagSelf) && globalThis.__late?.(msg, msg.from === myId ? (m) => onSelf?.(m) : onMessage)) return; ' + a) }); // __lagSelf: 自分に戻ってくる合図も遅らせる（画面が「通信の遅れ」を本当の長さに測る）
    });
    await p.reload();
    await p.waitForSelector('#screen-play:not([hidden])', { timeout: 20000 });
    await q(p, () => { window.__lag = null; window.__lagTo = 0; globalThis.__late = (m, pass) => { const now = performance.now(), L = window.__lag; if (!L && now >= window.__lagTo) return false; window.__lagTo = Math.max(window.__lagTo + 0.1, now + (L ? L[0] + Math.random() * (L[1] - L[0]) : 0)); setTimeout(() => pass(m), window.__lagTo - now); return true; }; });
    await sleep(1200);
  }
  await host.waitForSelector('#dock button:has-text("始める")', { timeout: 20000 });
}
const lag = (p, L) => q(p, (L) => { window.__lag = L; }, L); // この画面が受け取るのを [短くて, 長くて] ミリ秒遅らせる（null で元どおり）

/* ---------- ナンプレ（行き違い） ---------- */
async function npLate(ctx) {
  const { host, guests: [g], pages, ok, sleep, shot } = ctx;
  await lateArm(ctx);
  await grabState(host, 'nanpure');
  // 本物の問題の答えのまま、空きを6マスだけにする（早く解けるように）
  const qs = await q(host, () => window.__G.init(2, 5, { rules: { size: 6, rounds: 3, clue: false } }).qs.map((x, k) => ({ ...x, puzzle: x.answer.map((v, i) => ([1, 8, 15, 22, 24, 35].map((z) => (z + k) % 36).includes(i) ? 0 : v)) })));
  await from(ctx, { qs });
  const put = async (p, i, v) => { await p.locator('.np-cell').nth(i).click(); await p.locator('.np-key').nth(v - 1).click(); };
  const open = (k) => qs[k].puzzle.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  const solve = async (p, k, cells = open(k)) => { for (const i of cells) await put(p, i, qs[k].answer[i]); };
  const board = (p) => q(p, () => ({ num: document.querySelector('#board .kj-num')?.textContent ?? '', cells: [...document.querySelectorAll('.np-cell')].map((e) => (e.querySelector('.np-memo') ? 'm' + e.textContent.trim() : e.textContent.trim())), prog: window.__s.prog, me: window.__o.me }));
  for (const p of pages) ok('前提: 1問目が出る', await waitFor(p, () => window.__s?.phase === 'open' && document.querySelector('#board .kj-num')?.textContent.startsWith('第1問'), null, 15000));
  await q(g, () => { window.__nums = []; const go = () => { const t = document.querySelector('#board .kj-num')?.textContent; if (t && window.__nums.at(-1) !== t) window.__nums.push(t); requestAnimationFrame(go); }; go(); });
  await solve(host, 0, open(0).slice(0, 5)); // ホストは1マス残しておく
  await lag(host, [2500, 2500]); // ゲストの手がホストへ 2.5秒遅れて届く
  await solve(g, 0);
  ok('前提: 解いたゲストは2問目へ進む', await waitFor(g, () => document.querySelector('#board .kj-num')?.textContent.startsWith('第2問'), null, 3000));
  const [a, b, c, ...rest] = open(1), wrong = rest.map((i) => qs[1].answer[i]).find((v) => v !== qs[1].answer[c]); // 仮置きの2つ目は、まだ置き終わっていない数字から（置き終わった数字のボタンは押せない）
  await put(g, a, qs[1].answer[a]);
  await put(g, b, qs[1].answer[b]);
  await g.click('.np-memo-btn');
  await put(g, c, qs[1].answer[c]);
  await put(g, c, wrong);
  await g.click('.np-memo-btn');
  const v1 = await board(g);
  await solve(host, 0, open(0).slice(5)); // ゲストの手が届く前に、ホストも1問目を解く → 一覧が食い違う
  ok('前提: 食い違って、ゲストの画面が1問目へ戻る', await waitFor(g, () => window.__nums.length >= 3 && window.__nums[2].startsWith('第1問'), null, 4000), await q(g, () => window.__nums));
  await shot(g, 'np-back');
  ok('1 遅れた手が足し直されて、ゲストはまた2問目へ進む', await waitFor(g, () => window.__nums.length >= 4 && window.__nums[3].startsWith('第2問'), null, 8000), await q(g, () => window.__nums));
  await sleep(800);
  const v2 = await board(g);
  await shot(g, 'np-again');
  ok('前提: 戻る前に、数字2つと仮置き2つが入っていた', v1.cells[a] === String(qs[1].answer[a]) && v1.cells[b] === String(qs[1].answer[b]) && v1.cells[c].startsWith('m') && v1.cells[c].length === 3, v1.cells);
  ok('2 2問目に埋めかけた数字と仮置きが、そのまま残っている', v1.cells.join() === v2.cells.join(), { v1: v1.cells, v2: v2.cells });
  await lag(host, null);
  const P = await Promise.all(pages.map(board));
  ok('3 解いた問題の数が、2台で同じ（どちらも1問）', P.every((v) => v.prog.join() === '1,1'), P.map((v) => v.prog));
  await solve(g, 1, open(1).slice(2));
  await solve(host, 1);
  for (const p of pages) await waitFor(p, () => document.querySelector('#board .kj-num')?.textContent.startsWith('第3問'), null, 6000);
  await Promise.all([solve(g, 2), solve(host, 2)]);
  ok('4 3問目まで解いて決着し、2台の局面が同じ', (await waitStamp(pages, 20000)).every(Boolean) && await sameState(ctx), await Promise.all(pages.map((p) => q(p, () => [window.__s.phase, window.__s.prog, window.__s.solved]))));
  return { nums: await q(g, () => window.__nums), cells: v2.cells.filter((x) => x.startsWith('m')), solved: await q(host, () => window.__s.solved) };
}

/* ---------- 見切り（遅いゲスト） ---------- */
const at3 = (ms) => (ms / 1000).toFixed(3) + '秒';
const onTime = (x) => x.acts.every((v, i) => Math.abs(v - x.real[i]) <= 30 && x.text[i].startsWith(at3(v))); // 記録と画面の秒数が、実際に押すまでの時間と 30ms 以内
// 「！」が出た瞬間から ms たったら場を押す（ページの中で測る）。「！」の時刻と、実際に押すまでの時間を window.__log に残す
const pressAfter = (p, ms) => q(p, (ms) => {
  window.__log = [];
  const done = new Set();
  const look = () => {
    const r = window.__s?.r, sg = document.querySelector('.mq-sign.go');
    if (!sg || done.has(r)) return;
    done.add(r);
    const t0 = performance.now(), row = { r, go: Date.now() };
    setTimeout(() => {
      row.real = Math.round(performance.now() - t0);
      document.querySelector('.mq-field')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      window.__log.push(row);
    }, ms);
  };
  new MutationObserver(look).observe(document.getElementById('board'), { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}, ms);
// 「！」までの待ちの合計が短い種（nth 番目。1本を1分ほどで終えるため）
const quickSeed = (rounds, nth) => Array.from({ length: 20000 }, (_, sd) => { let w = 0; for (let k = 1; k <= rounds; k++) w += timing({ seed: sd, rules: {} }, k).wait; return [w, sd]; }).sort((a, b) => a[0] - b[0])[nth][1];
async function mikiriRounds(ctx, rounds, msOf, { nth = 0, onRound = null, upto = rounds } = {}) {
  const { pages, ok } = ctx;
  for (const [i, p] of pages.entries()) await pressAfter(p, msOf[i]); // 始める前に入れる（通信を遅くすると、始め終わるのを待つ間に「！」が出る）
  await from(ctx, { seed: quickSeed(rounds, nth) });
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me))), L = [];
  for (let k = 1; k <= upto; k++) {
    if (onRound) await onRound(k);
    if (!(await Promise.all(pages.map((p) => waitFor(p, (k) => window.__s.last?.r === k, k, 20000)))).every(Boolean)) { ok(`前提: ${k}回目の結果が2台に出る`, false); break; }
    await Promise.all(pages.map((p) => waitFor(p, () => !!document.querySelector('.mq-result .mq-line.me .mq-time'), null, 1500)));
    const text = await Promise.all(pages.map((p) => q(p, () => document.querySelector('.mq-result .mq-line.me .mq-time')?.textContent ?? '')));
    const last = await Promise.all(pages.map((p) => q(p, () => window.__s.last))), logs = await Promise.all(pages.map((p) => q(p, (k) => window.__log.find((x) => x.r === k) ?? null, k)));
    L.push({ k, acts: seats.map((s) => last[0].acts[s]), gain: seats.map((s) => last[0].gain[s]), same: JSON.stringify(last[0]) === JSON.stringify(last[1]), real: logs.map((x) => x?.real), text, late: logs[1] && logs[0] ? logs[1].go - logs[0].go : null });
  }
  return L;
}
async function mikiri(ctx, msOf, nth = 0) {
  const N = SHORT ? 3 : 5;
  const { host, guests: [g], pages, ok, shot } = ctx, fast = msOf[0] < msOf[1] ? 0 : 1;
  await lateArm(ctx);
  await lag(host, [300, 600]); // ゲストの送りの遅れ＝ホストの受け取りの遅れ
  await lag(g, [300, 600]);
  const L = await mikiriRounds(ctx, N, msOf, { nth });
  const end = (await waitStamp(pages, 12000)).every(Boolean);
  for (const p of pages) await shot(p, `mikiri-${who(pages.indexOf(p))}`);
  const lates = L.map((x) => x.late);
  ok('前提: どの回も、2台の「！」が通信の遅れの分だけずれて出た（0.2秒より長く。届いた順では速さを比べられない）', L.length === N && lates.every((v) => Math.abs(v) > 200), lates);
  ok(`1 ${N}回とも、自分の画面で先に押した${who(fast)}が勝つ（3点と2点）`, L.length === N && L.every((x) => x.same && x.acts[fast] < x.acts[1 - fast] && x.gain[fast] === 3 && x.gain[1 - fast] === 2), L);
  ok('2 どの回も、ゲストの手が締め切りに間に合う（押さなかった・フライングにならない）', L.every((x) => x.acts.every((v) => v > 0)), L.map((x) => x.acts));
  ok('3 出る秒数が、「！」から実際に押すまでの時間と 30ms 以内で同じ', L.every(onTime), L.map((x) => [x.acts, x.real, x.text]));
  ok('4 2台とも同じ勝ちで終わる', end && await sameState(ctx) && await q(host, () => window.__G.result(window.__s).winners.length) === 1, await q(host, () => window.__s.pts));
  const gap = L.flatMap((x) => x.acts.map((v, i) => Math.abs(v - x.real[i])));
  return { acts: L.map((x) => x.acts.join('/')), late: [Math.min(...lates), Math.max(...lates)], gap: Math.max(...gap), pts: await q(host, () => window.__s.pts) };
}
async function mikiriLate(ctx) {
  const { host, guests: [g], ok } = ctx;
  await lateArm(ctx);
  await lag(host, [2200, 2200]);
  await lag(g, [2200, 2200]);
  for (const p of [host, g]) await q(p, () => { globalThis.__lagSelf = true; });
  await ctx.sleep(6000); // 遅れを測り終え、互いに知らせ合うまで
  await q(g, () => { const R = (window.__rs = []), f = () => { const r = window.__s?.last?.r ?? 0; if (R.at(-1) !== r) R.push(r); requestAnimationFrame(f); }; f(); }); // ゲストの画面に出ている結果が、何回目の分か
  const N = SHORT ? 1 : 3, L = await mikiriRounds(ctx, 3, [350, 250], { upto: N, onRound: async (k) => { if (k === 3) for (const p of [host, g]) await lag(p, [3200, 3200]); } });
  ok('1 片道 2.2秒の遅れでも、ゲストの手は締め切りに間に合い、速さで勝つ', L.length === N && L.slice(0, 2).every((x) => x.acts[1] > 0 && x.gain[1] === 3 && onTime(x)), L);
  const all = await q(g, () => window.__rs), rs = all.slice(0, all.includes(3) ? all.indexOf(3) + 1 : all.length);
  ok('2 自分の手で全員そろって出た結果が、途中で消えてまた出ることが無い', rs.length > 1 && rs.every((r, i) => !i || r > rs[i - 1]), all);
  return L.map((x) => ({ k: x.k, acts: x.acts, gain: x.gain, late: x.late })); // 3回目は片道 3.2秒（ゲストが「押さなかった」になる長さ。作りの限り）
}

/* ---------- 指の合図（CDP のタッチ） ---------- */
// (x, y) から (dx, dy) だけ、k 回に分けてなぞって離す。back なら元の所へ戻してから離す
async function swipe(f, x, y, dx, dy, { k = 6, back = false, wait = null } = {}) {
  await f.down(1, x, y);
  for (let i = 1; i <= k; i++) { await f.move(1, x + (dx * i) / k, y + (dy * i) / k); if (wait) await wait(16); }
  if (back) for (let i = k - 1; i >= 0; i--) { await f.move(1, x + (dx * i) / k, y + (dy * i) / k); if (wait) await wait(16); }
  await f.up(1);
}
const scrollOf = (p) => q(p, () => Math.round(scrollY));

/* ---------- 15パズル（空き2つ） ---------- */
async function slideTwo(ctx) {
  const { host: p, ok, shot, sleep } = ctx, out = { far: [], none: [] };
  // 1問目: 5 の左右が空き・2問目: 5 の上下が空き・3問目: 空きが2つとも一番下の段（上へなでても、下から入る札が無い）
  const B = [[1, 2, 3, 4, 0, 5, 0, 6, 7, 8, 9, 10, 11, 12, 13, 14], [1, 0, 2, 3, 4, 5, 6, 7, 8, 0, 9, 10, 11, 12, 13, 14], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0, 13, 0, 14]];
  await from(ctx, { qs: B.map((board) => ({ board, path: '' })) });
  await cpuIs(p, (s, c) => (s.phase === 'open' && s.solved[c] === null && !s.passed[c] ? { t: 'pass', q: s.q, c: 0 } : null));
  const f = await fingers(p), D = { 右: [60, 0], 左: [-60, 0], 上: [0, -60], 下: [0, 60] };
  const read = () => q(p, () => [...document.querySelectorAll('.sl-grid .sl-tile')].map((e) => (e.classList.contains('blank') ? 0 : Number(e.textContent))));
  const centre = (v) => q(p, (v) => { const e = [...document.querySelectorAll('.sl-grid .sl-tile')].find((x) => !x.classList.contains('blank') && Number(x.textContent) === v), r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, v);
  // v の札を dir へなでて、動いた札と行き先を返す
  const go = async (v, dir) => { const a = await read(), y0 = await scrollOf(p); await swipe(f, ...await centre(v), ...D[dir], { wait: sleep }); await sleep(120); const b = await read(); return { moved: a.map((x, i) => (x && b[i] !== x ? [x, i, b.indexOf(x)] : null)).filter(Boolean), scroll: await scrollOf(p) - y0 }; };
  ok('前提: 1問目が出る', await phase(p, 'open', 0));
  const room = await q(p, () => document.documentElement.scrollHeight - innerHeight);
  // 盤の外を縦になでると、ページは動く（動かないページでは「ページが動かない」を見たことにならない）
  const y0 = await scrollOf(p);
  await swipe(f, 195, 150, 0, room - y0 > 30 ? -90 : 90, { wait: sleep });
  await sleep(500);
  ok('前提: 盤の外を縦になでると、ページが動く', room > 30 && Math.abs(await scrollOf(p) - y0) > 20, { room, y0, y: await scrollOf(p) });
  const cycle = async (k, a, b) => { // a へなでる → 戻す（b）→ b へなでる → 戻す（a）
    const R = [];
    for (let i = 0; i < (SHORT ? 1 : 3); i++) for (const d of [a, b]) { R.push([d, await go(5, d)]); await go(5, d === a ? b : a); }
    const from0 = B[k].indexOf(5), want = { 右: from0 + 1, 左: from0 - 1, 上: from0 - 4, 下: from0 + 4 };
    ok(`${k + 1} 両どなりが空いている札を、${a}・${b}へ${SHORT ? 1 : 3}回ずつなでると、毎回なでた向きの空きへ1マスだけすべる`, R.every(([d, x]) => x.moved.length === 1 && x.moved[0].join() === [5, from0, want[d]].join()), R);
    ok(`${k + 1}' そのあいだページは動かない`, R.every(([, x]) => x.scroll === 0), R.map(([, x]) => x.scroll));
  };
  await cycle(0, '右', '左');
  await shot(p, 'slide-two');
  await p.click('.kj-pass');
  ok('前提: 2問目が出る', await phase(p, 'open', 1, 12000));
  await cycle(1, '上', '下');
  // なでた札の先に空きが無いとき: 空きのとなりの札が1枚、なでた向きへ動く（slide.js の先頭の「どこをなでても動く」）
  out.far.push(await go(14, '左'));
  ok('3 なでた札の先に空きが無ければ、空きのとなりの札が1枚だけ、なでた向きへ動く', out.far[0].moved.length === 1 && out.far[0].moved[0][2] === out.far[0].moved[0][1] - 1, out.far);
  await p.click('.kj-pass');
  ok('前提: 3問目が出る', await phase(p, 'open', 2, 12000));
  for (let i = 0; i < 3; i++) out.none.push(await go([1, 6, 13][i], '上'));
  ok('4 どの空きにも入る札が無い向き（空きが2つとも一番下で、上へなでる）では、何も動かない', out.none.every((x) => !x.moved.length && x.scroll === 0), out.none);
  return { room, far: out.far[0].moved };
}

/* ---------- 人ごみさがし（歩く） ---------- */
async function hitoWalk(ctx) {
  const { host: p, ok, shot } = ctx, L = [], N = SHORT ? 3 : 10;
  await from(ctx);
  // CPU はすぐまちがえる（早く次の問題へ）
  await cpuIs(p, (s, c) => (s.phase === 'open' && s.solved[c] === null && !s.miss[c] ? { t: 'ans', q: s.q, c: s.qs[s.q].target ? 0 : 1, ms: 900 } : null));
  const f = await fingers(p);
  for (let k = 0; k < N; k++) {
    if (!await phase(p, 'open', k)) { ok(`前提: ${k + 1}問目が出る`, false); break; }
    await p.waitForTimeout(700);
    // 画面に入っている正解の人の、いまの位置を押す（端まで来て切れている間は待つ）
    const at = () => q(p, () => { const s = window.__s, i = s.qs[s.q].target, r = document.querySelector(`.hg-p[data-i="${i}"]`).getBoundingClientRect(); return { i, x: r.left + r.width / 2, y: r.top + r.height / 2, h: innerHeight }; });
    let a = await at();
    if (a.y > a.h - 20 || a.y < 20) { await q(p, () => document.querySelector('.hg-fig').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); a = await at(); }
    const y0 = await scrollOf(p), before = a;
    await p.waitForTimeout(300);
    a = await at();
    await f.down(1, a.x, a.y);
    await f.up(1);
    await p.waitForTimeout(150);
    const v = await q(p, () => { const s = window.__s, me = window.__o.me; return { said: s.said[me], solved: s.solved[me], ok: !!document.querySelector('.hg-p.ok'), n: s.qs[s.q].people.length }; });
    L.push({ k: k + 1, want: a.i, ...v, scroll: await scrollOf(p) - y0, walk: Math.round(Math.abs(a.x - before.x) * 10) / 10 });
    if (k === 0) await shot(p, 'hito-walk');
  }
  ok('前提: どの問題でも、押す前の 0.3秒に、正解の人が横へ歩いていた', L.every((x) => x.walk > 0.5), L.map((x) => x.walk));
  ok(`1 ${N}問とも、歩いている人を指で押すと、その人が選ばれて正解になる`, L.length === N && L.every((x) => x.said === x.want && x.solved !== null && x.ok), L);
  ok('2 押してもページは動かない', L.every((x) => x.scroll === 0), L.map((x) => x.scroll));
  return L.map((x) => [x.k, x.n, x.walk, x.said === x.want]);
}

/* ---------- 間違い探し（なぞる） ---------- */
async function machiNazo(ctx) {
  const { host: p, ok, shot, sleep } = ctx;
  await from(ctx);
  await cpuIs(p, () => null);
  ok('前提: 絵が出る', await waitFor(p, () => window.__s?.phase === 'play' && document.querySelectorAll('.mg-pic').length === 2, null, 15000));
  await sleep(600);
  const f = await fingers(p), got = () => q(p, () => window.__s.got[window.__o.me].length);
  await q(p, () => { window.__miss = 0; for (const e of document.querySelectorAll('.mg-miss')) new MutationObserver(() => { if (e.childNodes.length) window.__miss++; }).observe(e, { childList: true }); });
  // 何も無い所（どの違いからも、見つかった印の丸2つ分より遠い所）を、いまの画面の中で選ぶ
  const spot = (n) => q(p, async (n) => {
    const M = await import(new URL('js/games/machigai.js', location.href).href), s = window.__s, sc = M.makeScene(s.seed, s.r, Number(s.rules.diffs)), e = document.querySelectorAll('.mg-pic')[n], r = e.getBoundingClientRect(), k = r.width / M.VW;
    let best = null;
    for (let x = 200; x <= 800; x += 50) for (let y = 200; y <= 550; y += 50) { const d = Math.min(...sc.diffs.flatMap((z) => z.hit).map(([hx, hy, hr]) => Math.hypot(x - hx, y - hy) - hr)), cy = r.top + y * k; if (cy > 130 && cy < innerHeight - 110 && d > 30 && (!best || d > best.d)) best = { x: r.left + x * k, y: cy, d }; }
    return best;
  }, n);
  const top = () => q(p, () => document.querySelector('.mg-clock').scrollIntoView({ block: 'start' }));
  const L = [];
  for (const [name, n, dx, dy, back] of [['横', 0, 90, 0], ['横', 0, -90, 0], ['横（元へ戻して離す）', 0, 60, 0, true], ['縦・上へ', 0, 0, -110], ['縦・下へ', 1, 0, 90], ['縦（元へ戻して離す）', 0, 0, -60, true], ['ななめ', 0, 60, 50], ['横 14px', 0, 14, 0], ['縦 14px（元へ戻して離す）', 1, 0, 14, true]]) {
    await (name === '縦・上へ' ? q(p, () => scrollTo(0, 0)) : top()); // 上へなぞるときは、ページの下に余りがある所から
    await sleep(300);
    const a = await spot(n);
    if (!a) { L.push({ name, none: true }); continue; }
    const y0 = await scrollOf(p), m0 = await q(p, () => window.__miss);
    await swipe(f, a.x, a.y, dx, dy, { k: 8, back, wait: sleep });
    await sleep(450);
    L.push({ name, miss: await q(p, () => window.__miss) - m0, scroll: await scrollOf(p) - y0, got: await got() });
  }
  ok('前提: どの向きも、絵の何も無い所から始められた', L.every((x) => !x.none), L);
  ok('1 絵を縦・横・ななめになぞっても（元の所へ戻して離しても・14px だけでも）、お手つきにならない', L.every((x) => x.miss === 0 && x.got === 0), L);
  ok('2 縦のなぞりではページが動き、横では縦に動かない', L.filter((x) => /^縦・/.test(x.name)).every((x) => Math.abs(x.scroll) > 30) && L.filter((x) => x.name.startsWith('横')).every((x) => x.scroll === 0), L);
  // 動かさずに離す: 何も無い所は ✕ が1回（2枚の絵に1つずつ）、違いの所は見つけたことになる
  await top(); await sleep(300);
  const a = await spot(0);
  await f.down(1, a.x, a.y); await f.up(1); await sleep(200);
  const tap = { miss: await q(p, () => window.__miss), got: await got(), mark: await q(p, () => [...document.querySelectorAll('.mg-miss')].map((e) => e.textContent)) };
  await shot(p, 'machi-tap');
  ok('3 何も無い所を動かさずに離すと、✕ が1回だけ出る', tap.miss === 2 && tap.got === 0 && tap.mark.join() === '✕,✕', tap);
  await sleep(1700);
  const d = await q(p, async () => { const M = await import(new URL('js/games/machigai.js', location.href).href), s = window.__s, sc = M.makeScene(s.seed, s.r, Number(s.rules.diffs)), r = document.querySelector('.mg-pic').getBoundingClientRect(), k = r.width / M.VW; return sc.diffs.flatMap((z) => z.hit).map(([hx, hy]) => ({ x: r.left + hx * k, y: r.top + hy * k })).find((z) => z.y > 20 && z.y < innerHeight - 20); });
  await f.down(1, d.x, d.y); await f.up(1); await sleep(400);
  ok('4 違いの所を動かさずに離すと、1つ見つけたことになる（✕ は出ない）', await got() === 1 && await q(p, () => window.__miss) === 2, { got: await got(), miss: await q(p, () => window.__miss) });
  return { L, tap };
}

/* ---------- 的の早押し（場のまん中） ---------- */
async function matoMid(ctx) {
  const { ok } = ctx, out = {};
  for (const h of [640, 844, 932]) {
    const p = await quickRoom(ctx, 'targets', { h, cpus: 2, clock: false, before: (p) => q(p, () => { window.__G.cpu = () => null; }) });
    try {
      const one = () => q(p, () => { const r = document.querySelector('.tg-field').getBoundingClientRect(), C = [...document.querySelectorAll('.cc-opp')].map((e) => e.getBoundingClientRect()); return { off: Math.round(r.top + r.height / 2 - innerHeight / 2), top: Math.round(r.top), bottom: Math.round(innerHeight - r.bottom), size: Math.round(r.width), chips: C.length, seen: C.filter((c) => c.top >= 0 && c.bottom <= innerHeight).length, y: Math.round(scrollY) }; });
      ok(`前提: 高さ${h}: 始まりの場が出る`, await waitFor(p, () => window.__s?.phase === 'ready' && !!document.querySelector('.tg-field'), null, 8000));
      await p.waitForTimeout(700);
      const a = await one();
      ok(`前提: 高さ${h}: 遊ぶ場面になる`, await waitFor(p, () => window.__s?.phase === 'play' && !!document.querySelector('.tg-field.live'), null, 8000));
      await p.waitForTimeout(500);
      const b = await one();
      await ctx.shot(p, `mato-${h}`);
      ok(`1 高さ${h}: 始まる前も遊んでいる間も、場のまん中と画面のまん中の差が 20px 以内`, Math.abs(a.off) <= 20 && Math.abs(b.off) <= 20 && b.top >= 0 && b.bottom >= 0, { a, b });
      ok(`2 高さ${h}: 名前の札が全部は隠れない`, b.chips === 4 && b.seen >= 1, b);
      out[h] = { a, b };
    } finally { await p.done(); }
  }
  return out;
}

/* ---------- イライラ棒 ---------- */
// いまの問題の道（中心の折れ線・旗の番号・道の太さ）と、玉の位置・旗の数・×の数
const iraOf = (p) => q(p, () => { const s = window.__s, c = s.qs[s.q], b = document.querySelector('.irb-ball'); return { q: s.q, pts: c.pts, cps: c.cps, u: c.u, w: c.w, r: c.r, x: Number(b.getAttribute('cx')), y: Number(b.getAttribute('cy')), grab: b.classList.contains('grab'), flags: document.querySelectorAll('.irb-cp').length, marks: document.querySelectorAll('.irb-marks text').length, note: [...document.querySelectorAll('.cc-log')].map((e) => e.textContent).join(' ') }; });
// 道の座標で指を動かす。1回ごとに描き替えを待つ（待たないと、続けて動かした分が1つにまとめられ、角を斜めに切って壁に当たる）
const iraHand = async (p) => {
  const f = await fingers(p); let R = null;
  const px = (x, y) => [R[0] + (x / 100) * R[2], R[1] + (y / 100) * R[2]];
  return {
    down: async (x, y) => { R = await q(p, () => { const r = document.querySelector('.irb-fig').getBoundingClientRect(); return [r.left, r.top, r.width]; }); await f.down(1, ...px(x, y)); },
    to: async (x, y) => { await f.move(1, ...px(x, y)); await q(p, () => new Promise((r) => requestAnimationFrame(() => r()))); },
    dash: async (x, y) => f.move(1, ...px(x, y)), // まっすぐな所だけ（待たずに送る）
    up: () => f.up(1),
  };
};
const isAt = (v, pt) => Math.hypot(v.x - pt[0], v.y - pt[1]) < 0.05;
async function iraStart(ctx) {
  const { host: p, ok, shot, sleep } = ctx, L = [];
  await from(ctx);
  await cpuIs(p, () => null);
  ok('前提: 1問目が出る', await phase(p, 'open', 0));
  const v0 = await iraOf(p), h = await iraHand(p);
  ok('1 途中の旗が1つも出ない（ゴールの旗はある）', v0.flags === 0 && await q(p, () => document.querySelectorAll('.irb-goal').length === 1 && document.querySelectorAll('.irb-start').length === 1), v0.flags);
  await shot(p, 'ira-start');
  // 1つ目の旗があるはずの所の手前・その先・2つ目の先まで運んでから、道の外（壁）へ引っぱる
  for (const end of [Math.max(1, v0.cps[0] - 1), v0.cps[0] + 1, Math.min(v0.cps[1] + 1, v0.pts.length - 2)]) {
    const n0 = (await iraOf(p)).marks;
    await h.down(...v0.pts[0]);
    for (let i = 1; i <= end; i++) await h.to(...v0.pts[i]);
    const a = await iraOf(p), [x, y] = v0.pts[end], [bx, by] = v0.pts[end - 1], [cx, cy] = v0.pts[end + 1];
    // 道の続いていない向きを選ぶ
    const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => [[bx - x, by - y], [cx - x, cy - y]].every(([ex, ey]) => dx * ex + dy * ey <= 0));
    await h.to(x + dir[0] * v0.w, y + dir[1] * v0.w);
    await sleep(80);
    const b = await iraOf(p);
    await h.up();
    L.push({ end, carried: a.grab && isAt(a, v0.pts[end]), back: isAt(b, v0.pts[0]) && !b.grab, marks: b.marks - n0, at: [b.x, b.y] });
  }
  await shot(p, 'ira-start-hit');
  ok('前提: 3回とも、ねらった所まで玉を運べた', L.every((x) => x.carried), L);
  ok('2 壁に触れると、どこまで進んでいても玉がスタートへ戻る（× が1つずつ付く）', L.every((x) => x.back && x.marks === 1), { L, start: v0.pts[0] });
  return { L, start: v0.pts[0], cps: v0.cps };
}
async function iraBar(ctx) {
  const { host: p, ok, shot, sleep } = ctx, L = [];
  await grabState(p, 'iraira');
  // 棒が、1つ目の旗より先にある道の種を選ぶ（当てたときに旗へ戻るのを見るため）
  const seed = await q(p, async () => { const M = await import(new URL('js/games/iraira.js', location.href).href); for (let sd = 1; sd < 4000; sd++) { const C = M.makeCourses(sd, 'normal'); if (C.every((c, k) => M.barsOf(sd, k, c).every((b) => b.seg > c.cps[0])) && C[2].pts.length <= 20) return sd; } return null; });
  ok('前提: 棒が旗より先にある道の種がある', seed !== null);
  const qs = await q(p, async (sd) => (await import(new URL('js/games/iraira.js', location.href).href)).makeCourses(sd, 'normal'), seed);
  await from(ctx, { seed, qs });
  await cpuIs(p, (s, c) => (s.phase === 'open' && s.solved[c] === null && !s.passed[c] && s.solved.some((v) => v !== null) ? { t: 'pass', q: s.q } : null));
  const h = await iraHand(p);
  // いまから見て次に、棒 b が side（+1 か -1）の側へ寄っていて通れる時間の、始まり（この問題が出てからの秒）と長さ
  const gap = (k, need) => q(p, async ([k, need]) => {
    const [M, P] = await Promise.all(['iraira', 'party'].map((f) => import(new URL(`js/games/${f}.js`, location.href).href))), s = window.__s, c = s.qs[s.q], b = M.barsOf(s.seed, s.q, c)[k], t0 = P.since(`iraira:${s.seed}:normal:${s.q}`) / 1000;
    const off = (t) => { const a = M.barAt(c, b, t), [ax, ay] = c.pts[b.seg], [bx, by] = c.pts[b.seg + 1]; return (a.cx - (ax + bx) / 2) * -a.dy + (a.cy - (ay + by) / 2) * a.dx; };
    for (let t = t0 + 0.4; t < t0 + 8; t += 0.005) { const v = off(t); if (Math.abs(v) >= need && Math.abs(off(t - 0.005)) < need) { let e = t; while (Math.abs(off(e)) >= need) e += 0.005; const a = M.barAt(c, b, t); return { at: t, len: Math.round((e - t) * 1000), side: Math.sign(v), nx: -a.dy, ny: a.dx, seg: b.seg }; } }
    return null;
  }, [k, need]);
  // その時刻までページの中で待ち、過ぎていた ms を返す（こちらで待つと、PC が混んでいるときに行き来の分だけ遅れる）
  const until = (at) => q(p, async (at) => { const P = await import(new URL('js/games/party.js', location.href).href), s = window.__s, now = () => P.since(`iraira:${s.seed}:normal:${s.q}`) / 1000; while (now() < at) await new Promise((r) => requestAnimationFrame(r)); return (now() - at) * 1000; }, at);
  for (let k = 0; k < 3; k++) {
    if (!await phase(p, 'open', k, 15000)) { ok(`前提: ${k + 1}問目が出る`, false); break; }
    const c = await iraOf(p), segs = await q(p, async () => { const M = await import(new URL('js/games/iraira.js', location.href).href), s = window.__s; return M.barsOf(s.seed, s.q, s.qs[s.q]).map((b) => b.seg); });
    await h.down(...c.pts[0]);
    let at = 0;
    const carry = async (to) => { for (; at < to; at++) await h.to(...c.pts[at + 1]); };
    if (k === 0) { // わざと当てる: 道のまん中で棒の所に止まって待つ
      await carry(segs[0]);
      const [ax, ay] = c.pts[segs[0]], [bx, by] = c.pts[segs[0] + 1];
      for (let i = 1; i <= 5; i++) await h.to(ax + ((bx - ax) * i) / 10, ay + ((by - ay) * i) / 10);
      ok('前提: 棒に当たる', await waitFor(p, () => document.querySelectorAll('.irb-marks text').length === 1, null, 4000));
      await sleep(60);
      const v = await iraOf(p), last = c.cps.filter((i) => i <= segs[0]).at(-1);
      await shot(p, 'ira-bar-hit');
      ok('1 棒に当たると、通った中でいちばん新しい旗へ戻る', isAt(v, c.pts[last]) && !v.grab && v.flags === 2, { v: [v.x, v.y], flag: c.pts[last], last });
      await h.up();
      await h.down(...c.pts[last]);
      at = last;
    }
    for (const [i, seg] of segs.entries()) for (let tries = 1; tries <= 8; tries++) {
      await carry(seg);
      const side = 3.5 / 25 * c.u, [ax, ay] = c.pts[seg], [bx, by] = c.pts[seg + 1];
      let g = null, o = null;
      do { // 玉を棒と反対の側へ寄せて（道の端から少し内側）待つと、棒が need より寄っている間だけ通れる
        g = await gap(i, 4.875 / 25 * c.u);
        o = [-g.side * g.nx * side, -g.side * g.ny * side];
        await h.to(ax + o[0], ay + o[1]);
      } while (await until(g.at + 0.03) > 120);
      const t1 = Date.now();
      for (let j = 1; j <= 5; j++) await h.dash(ax + ((bx - ax) * j) / 5 + o[0], ay + ((by - ay) * j) / 5 + o[1]);
      const ms = Date.now() - t1;
      await h.to(bx + o[0], by + o[1]);
      await h.to(bx, by);
      const v = await iraOf(p), through = v.grab && isAt(v, c.pts[seg + 1]);
      if (through || tries === 8) L.push({ q: k + 1, seg, through, ms, room: g.len, tries });
      if (through) { at = seg + 1; break; }
      // PC が混んで指の送りが遅れると棒に当たる。戻された旗からつかみ直して運ぶ
      await h.up();
      at = c.pts.findIndex((pt) => isAt(v, pt));
      await h.down(...c.pts[at]);
    }
    if (!L.every((x) => x.through)) { await h.up(); break; }
    if (k === 0) await shot(p, 'ira-bar-through');
    await carry(c.pts.length - 1);
    await h.up();
    ok(`2 ${k + 1}問目: 棒${segs.length}本を指で通り抜けて、ゴールまで行ける`, await waitFor(p, (k) => window.__s.q === k && window.__s.solved[window.__o.me] !== null, k, 4000), L);
  }
  ok('3 3問の棒6本とも、寄っているすきに指で通り抜けられた', L.length === 6 && L.every((x) => x.through), L);
  return L;
}
async function iraLens(ctx) {
  const { host, guests: [g], ok, shot, sleep } = ctx;
  await q(g, () => localStorage.setItem('bg-view', JSON.stringify({ ...JSON.parse(localStorage.getItem('bg-view') || '{}'), loupe: true })));
  await from(ctx);
  ok('前提: 1問目が2台に出る', await all(ctx, (p) => phase(p, 'open', 0)));
  const v = await iraOf(g), h = await iraHand(g), lens = () => q(g, () => document.querySelectorAll('.irb-lens').length);
  await h.down(...v.pts[0]);
  const [ax, ay] = v.pts[0], [bx, by] = v.pts[1];
  for (let i = 1; i <= 4; i++) await h.to(ax + ((bx - ax) * i) / 8, ay + ((by - ay) * i) / 8);
  const on = await lens();
  await shot(g, 'ira-lens-on');
  ok('前提: ゲストが指で玉をつかむと、丸い窓が出る', on === 1 && (await iraOf(g)).grab, on);
  await ctx.menu(host, 'みんなで待合室へ');
  await sleep(500);
  await q(host, () => [...document.querySelectorAll(':is(.invite-pop, .leave-pop, .ask-pop):not(.closing) button')].find((b) => /待合室へ|戻る/.test(b.textContent) && !b.textContent.includes('やめ'))?.click());
  ok('前提: ゲストの画面も待合室になる', await waitFor(g, () => !!document.querySelector('.lobby-list li[data-m]'), null, 8000));
  await sleep(400);
  const held = await lens();
  await shot(g, 'ira-lens-lobby');
  await h.up();
  await sleep(300);
  const off = await lens();
  await shot(g, 'ira-lens-off');
  ok('1 待合室で指を離すと、丸い窓が消えて残らない', off === 0, { held, off });
  return { on, held, off };
}
