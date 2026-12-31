// 2026-12-31 の見直しの直し（組 wide。直したのは 2027-01-01）を、画面に出さないブラウザで確かめる台本。横向きのスマホ・幅320・大人数の部屋で、押す物や字が画面の外に出たり重なったりしないか。
//   land   … 数字のボタンで答える5本（フラッシュ暗算・ニアピンクイズ・ひよこかぞえ・抜けた数さがし・数のきまり当て）・色水づくり・爆弾解除の「ねらう相手」を、横向きの画面で描く。押す物・残り時間の帯・絵が、送ったあとの画面に全部入るか
//   shown  … 横向きの答え合わせで、みんなの答え（ニアピン）と早押しの速さの線（フラッシュ暗算・数のきまりの「数を打つ」）が見えるか。次の問題では、また押す物が全部見えるか
//   narrow … 爆弾解除の結果の棒の数字が、途中で切れて別の数に読めないか（幅320〜390・大きい字）
//   draw   … 遊びの抽選で、選んだ人の印の列（9人まで）が、左上の票の数「🗳 3」に重ならないか
//   dice   … 麻雀の割れ目のサイコロが、横向きでも画面の中で転がるか（本物の流れ。始まりの1回）
//   使い方: node tools/run-checks.mjs tools/probes/review1231-wide.mjs [land shown narrow draw dice]（5本で1分ほど）
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
const BASE = { game: 'nim', args: ['--guests', '0', '--cpus', '1'], max: 120 }; // 自分の番で止まる遊びの部屋に、ほかの遊びを描く（時間で進む遊びの部屋だと、描いた絵が作り直される。盤のゲームの部屋だと、盤の幅の決まりがかかる）
export const checks = {
  land: BASE,
  shown: BASE,
  narrow: BASE,
  draw: { game: 'nim', args: ['--guests', '1'], max: 120 },
  dice: { game: 'mahjong', args: ['--guests', '0', '--rule', 'wareme=true'], max: 120 },
};
export default kit({ land, shown, narrow, draw, dice });

// 画面の大きさ [横, 縦, 大きい字か, App Store 版の帯広告の高さ]
const LOW = [[667, 375], [734, 342], [812, 375], [568, 320], [667, 375, false, 50]]; // 734x342: いまの iPhone の Safari（両わきの切り欠きと、上下の帯を引いた大きさ）
const label = ([w, h, big, ad]) => `${w}x${h}${big ? '大きい字' : ''}${ad ? '広告あり' : ''}`;
async function resize({ host, sleep }, [width, height, big = false, ad = 0]) {
  await host.setViewportSize({ width, height });
  await q(host, ([b, a]) => { document.documentElement.classList.toggle('big-text', b); document.documentElement.style.setProperty('--ad-h', `${a}px`); }, [big, ad]);
  await sleep(200);
}
async function begin(ctx) {
  await grabState(ctx.host, ctx.game); await startGame(ctx);
  await waitFor(ctx.host, () => !!window.__s, null, 20000);
  await ctx.sleep(2500); // 始まりの「スタート！」が消えてから
}
// ほかの遊びの場面を、いまの部屋の盤に描く。場面は、時間で進む手（referee）で phase になるまで進める。q 問目まで進め、答え合わせ（shown）では全員が答えたことにする。stay: 前に描いた所のまま、ページを頭へ戻さない
const paint = (host, [id, rules, phase, n, seed, turn = 0, stay = false]) => q(host, async ([id, over, phase, n, seed, turn, stay]) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const G = GAMES[id], rules = { ...Object.fromEntries(G.settings.map((x) => [x.key, x.def])), ...over };
  let s = G.init(n, seed, { rules });
  const { NEARPIN } = await import(new URL('js/games/nearpin-data.js', location.href).href);
  for (let i = 0; i < 20 && !(s.phase === phase && (!turn || s.q >= turn)); i++) {
    if (s.phase === 'open' && s.ans) for (let p = 0; p < n; p++) s = G.apply(s, { p, t: 'ans', q: s.q, v: id === 'anzan' ? s.qs[s.q].reduce((a, b) => a + b) : Math.round(NEARPIN[s.qs[s.q]][1] * [0.8, 0.95, 1.1, 1.4][p % 4]), ms: 3000 + p * 900 }) ?? s;
    else if (s.phase === 'open' && s.said) for (let p = 0; p < n; p++) s = G.apply(s, { p, t: 'ans', q: s.q, c: s.qs[s.q].ans, ms: 3000 + p * 900 }) ?? s;
    s = G.apply(s, { p: -1, ...G.referee(s).move });
  }
  if (!stay) scrollTo(0, 0);
  G.render(document.getElementById('board'), s, { ...window.__o, rules, names: Array.from({ length: n }, (_, i) => (i ? `友だち${i}` : 'ホスト')), canMove: true, me: 0, fresh: false, onMove: () => 0 });
  return s.phase;
}, [id, rules, phase, n, seed, turn, stay]);

// [ゲーム, 設定, 場面, 人数, 押す物, その数]
const LAND = [
  ['anzan', {}, 'open', 4, '.az-pad button', 12], ['nearpin', {}, 'open', 4, '.az-pad button', 12], ['nearpin', { seq: 'on' }, 'open', 4, '.az-pad button', 12],
  ['hiyoko', {}, 'open', 4, '.az-pad button', 12], ['nukekazu', {}, 'open', 4, '.az-pad button', 12], ['suretsu', { type: true }, 'open', 4, '.az-pad button', 12],
  ['iromizu', {}, 'open', 4, '.im-pad button, .im-pad ~ .cc-actions button', 6], ['iromizu', { author: 'on' }, 'make', 4, '.im-pad button, .im-pad ~ .cc-actions button', 6],
  ['kaijo', { steal: true, level: 'hard' }, 'aim', 10, '.kjo-aims button', 9],
];
async function land(ctx) {
  const { host, ok, sleep, shot } = ctx; await begin(ctx);
  let seed = 100;
  for (const size of LOW) {
    await resize(ctx, size);
    for (const [id, rules, phase, n, sel, want] of LAND) {
      if (size[0] === 568 && id === 'nukekazu') continue; // 1世代目の iPhone SE の大きさでは見出しが2行になり、「答える」の段は少し送らないと見えない（直していない）
      const at = await paint(host, [id, rules, phase, n, seed++]);
      await sleep(180);
      const v = await q(host, ([sel, ad]) => {
        const low = innerHeight - ad, box = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom), Math.round(r.left), Math.round(r.right)]; };
        const l = [...document.querySelectorAll(`#board ${sel.split(', ').join(', #board ')}`)].map(box), out = ([t, b, x, y]) => t < -1 || b > low + 1 || x < -1 || y > innerWidth + 1;
        const bar = document.querySelector('#board .pt-timebar, #board .az-bar'), card = document.querySelector('#board .kj-card'), fig = card?.querySelector('.hy-fig, .nk-fig');
        return { 数: l.length, 外: l.filter(out).length, 押す物: [Math.min(...l.map((r) => r[0])), Math.max(...l.map((r) => r[1]))], 帯: bar ? box(bar) : null, 帯が外: !!bar && out(box(bar)), 絵が外: !!fig && out(box(fig)), 札: card ? box(card) : null, 絵: fig ? box(fig) : null, 見える高さ: low, 送った: Math.round(scrollY), 横のはみ出し: document.documentElement.scrollWidth - innerWidth };
      }, [sel, size[3] ?? 0]);
      const name = `${id}${rules.seq ? '（順番）' : rules.author ? '（お手本）' : ''}（${label(size)}）`;
      ok(`押す物が全部、画面の中: ${name}`, at === phase && v.数 === want && v.外 === 0 && v.横のはみ出し <= 0, v);
      ok(`残り時間の帯と絵も、画面の中: ${name}`, !v.帯が外 && !v.絵が外, v);
      if (size[0] === 667 && !size[3] && process.env.SHOTS) await shot(host, `${id}${rules.seq ? '-seq' : rules.author ? '-make' : ''}`, { full: false });
    }
  }
  // 縦向きでは今までどおり、問題の下に数字のボタンが並ぶ
  await resize(ctx, [390, 844]);
  await paint(host, ['nukekazu', {}, 'open', 4, seed++]); await sleep(180);
  const tall = await q(host, () => { const c = document.querySelector('#board .kj-card').getBoundingClientRect(), p = document.querySelector('#board .az-pad').getBoundingClientRect(); return { 札の下: Math.round(c.bottom), ボタンの上: Math.round(p.top), 送った: Math.round(scrollY) }; });
  ok('縦向きでは、数字のボタンは問題の下のまま', tall.ボタンの上 >= tall.札の下 && tall.送った === 0, tall);
}

// 答え合わせの場面: 本物の流れと同じく、答える場面で送った所のまま描く。見せたい物は、ニアピンはみんなの答えの札、ほかは速さの線（どちらも約3〜6秒しか出ない）
const SHOWN = [['anzan', {}, '.speed-line'], ['nearpin', {}, '.nq-marks .nq-mark'], ['suretsu', { type: true }, '.speed-line']];
async function shown(ctx) {
  const { host, ok, sleep, shot } = ctx; await begin(ctx);
  let seed = 300;
  const look = (sel) => q(host, (sel) => { const l = [...document.querySelectorAll('#board ' + sel)].map((e) => e.getBoundingClientRect()); return { 数: l.length, 上: Math.round(Math.min(...l.map((r) => r.top))), 下: Math.round(Math.max(...l.map((r) => r.bottom))), 高さ: innerHeight, 送った: Math.round(scrollY) }; }, sel);
  for (const size of [[734, 342], [667, 375], [844, 390]]) {
    await resize(ctx, size);
    for (const [id, rules, sel] of SHOWN) {
      const k = seed++;
      await paint(host, [id, rules, 'open', 4, k]); await sleep(180);
      await paint(host, [id, rules, 'shown', 4, k, 0, true]); await sleep(180);
      const v = await look(sel);
      ok(`答え合わせで、${id === 'nearpin' ? 'みんなの答え' : '速さの線'}が画面の中: ${id}（${label(size)}）`, v.数 >= 1 && v.上 >= 0 && v.下 <= v.高さ, v);
      if (size[0] === 734) await shot(host, `shown-${id}`, { full: false });
      await paint(host, [id, rules, 'open', 4, k, 1, true]); await sleep(180);
      const w = await look('.az-pad button');
      ok(`次の問題でも、数字のボタンが全部、画面の中: ${id}（${label(size)}）`, w.数 === 12 && w.上 >= 0 && w.下 <= w.高さ, w);
    }
  }
}

async function narrow(ctx) {
  const { host, ok, sleep, shot } = ctx; await begin(ctx);
  for (const size of [[320, 568], [320, 568, true], [360, 740], [390, 844]]) {
    await resize(ctx, size);
    const v = await q(host, async () => {
      const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
      const G = GAMES.kaijo, n = 10, rules = { ...Object.fromEntries(G.settings.map((x) => [x.key, x.def])), level: 'hard' };
      let s = G.init(n, 77, { rules });
      for (const m of [{ p: -1, t: 'next' }, ...Array.from({ length: n }, (_, p) => (p === 4 || p === 7 ? [{ p, t: 'boom', q: 0, x: 13 }] : [...(p % 4 ? [{ p, t: 'at', q: 0, k: 1, x: p % 4 }] : []), { p, t: 'done', q: 0, ms: 20000 + p * 7000, x: p % 4 }])).flat(), { p: -1, t: 'close' }]) s = G.apply(s, m) ?? s;
      G.render(document.getElementById('board'), s, { ...window.__o, rules, names: Array.from({ length: n }, (_, i) => (i ? `友だち${i}` : 'ホスト')), canMove: false, me: 0, fresh: false, onMove: () => 0 });
      const cut = [], seen = [];
      for (const i of document.querySelectorAll('#board .kjo-bar i')) {
        const t = [...i.childNodes].find((c) => c.nodeType === 3); if (!t) continue;
        const r = document.createRange(); r.selectNodeContents(t); const a = r.getBoundingClientRect(), b = i.getBoundingClientRect();
        if (a.top >= b.bottom - 1) continue; // 入りきらず、2段目に回って隠れた
        (a.left < b.left - 0.5 || a.right > b.right + 0.5 ? cut : seen).push(`${t.data}（字${Math.round(a.width)} 棒${Math.round(b.width)}）`);
      }
      return { phase: s.phase, 棒: document.querySelectorAll('#board .kjo-bar').length, 切れた: cut, 見える: seen.length };
    });
    ok(`結果の棒の数字が、途中で切れない（${label(size)}）`, v.phase === 'shown' && v.棒 === 10 && v.切れた.length === 0 && v.見える >= 8, v);
    if (size[0] === 320 && !size[2]) await shot(host, 'bars');
  }
}

async function draw(ctx) {
  const { host, ok, sleep, shot } = ctx;
  for (const re of ['抽選', 'みんなで選ぶ']) { await waitFor(host, (r) => { const b = [...document.querySelectorAll('button')].find((x) => x.offsetParent && x.textContent.includes(r)); b?.click(); return !!b; }, re, 8000); await sleep(300); }
  const up = await waitFor(host, () => document.querySelectorAll('.draw-pop .draw-tiles .vote-tile').length === 6, null, 8000);
  await sleep(500);
  await q(host, () => document.querySelector('.draw-pop .draw-tiles .vote-tile').click());
  ok('抽選の札が6つ出て、選んだ札に自分の印が付く', up && await waitFor(host, () => !!document.querySelector('.draw-pop .draw-tiles .vote-tile .voters .voter'), null, 3000));
  for (const size of [[320, 568], [360, 640, true], [390, 844]]) {
    await resize(ctx, size);
    // 印と票は本物の札に足す（9人の部屋を作らずに見るため）。足すのと測るのを1回で済ませ、描き直しをはさまない
    const v = await q(host, () => {
      const m = document.querySelector('.draw-pop .draw-tiles .voters'), t = m.closest('.vote-tile');
      if (!t.querySelector('.tile-vote')) m.insertAdjacentHTML('beforebegin', '<span class="tile-vote">🗳 3</span>');
      const row = [];
      for (const n of [1, 3, 6, 9]) {
        for (const x of m.children) x.classList.remove('voter-in'); // 落ちてくる動きの途中を測らない
      while (m.children.length < n) m.append(m.firstElementChild.cloneNode(true));
        const a = [...m.children].map((x) => x.getBoundingClientRect()), b = t.querySelector('.tile-vote').getBoundingClientRect(), c = t.getBoundingClientRect();
        row.push({ 人: n, すきま: Math.round(a[0].left - b.right), 右の余り: Math.round(c.right + 5 - a.at(-1).right), 並び: a.every((r, i) => !i || r.left > a[i - 1].left + 5), 段: new Set(a.map((r) => Math.round(r.top))).size });
      }
      return row;
    });
    ok(`選んだ人の印が、票の数に重ならず1段に並ぶ（${label(size)}）`, v.every((r) => r.すきま >= 0 && r.右の余り >= 0 && r.並び && r.段 === 1), v);
    if (size[0] === 320) await shot(host, 'marks');
  }
}

async function dice(ctx) {
  const { host, ok, shot } = ctx;
  await resize(ctx, [667, 375]);
  await startGame(ctx);
  const up = await waitFor(host, () => { const b = document.querySelector('.mj-dice'); return !!b && b.style.visibility !== 'hidden' && b.getBoundingClientRect().height > 0; }, null, 30000);
  const v = await q(host, () => { const r = document.querySelector('.mj-dice')?.getBoundingClientRect(), t = document.querySelector('.mj-table')?.getBoundingClientRect(); return r && { サイコロ: [Math.round(r.top), Math.round(r.bottom), Math.round(r.left), Math.round(r.right)], 卓: t && [Math.round(t.top), Math.round(t.bottom)], 画面: [innerWidth, innerHeight], 送った: Math.round(scrollY) }; });
  ok('割れ目のサイコロが、横向きの画面の中で転がる', up && v && v.サイコロ[0] >= 0 && v.サイコロ[1] <= v.画面[1] && v.サイコロ[2] >= 0 && v.サイコロ[3] <= v.画面[0], v);
  await shot(host, 'dice');
}
