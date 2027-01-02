// スマホを横にした画面（812x375）で、盤のゲームの盤が画面の高さに収まり、状態の欄と下の段が右の列に並ぶかを、ゲームごとに測って撮る（2026-12-22）。
// 並べ方は style.css の #screen-play.land-board（room.md「UI・UX の8回目」）。新しい盤のゲームを足したら、下の LIST に足してその名前で流す。
// 使い方: JOBS=3 node tools/run-checks.mjs tools/probes/yoko-boards.mjs [yoko-<id> …]
// 大きさは4つ（2027-01-01）: 812x375・812x300 と 667x300（Safari の帯が出て低いとき）・812x375 で左右47px と下21px の切り欠き（CDP で env(safe-area-inset-*) をまねる）。1局の中で大きさを替えながら測る。
//   667x300 は盤のほかの物を縦に積む（style.css の 740px の境）ので、盤が画面の高さに収まらなくてもよいとし、代わりに「送れば、押す物がどれも押せる所まで出る」を見る。1つだけ見るときは YOKO_ONLY=812x300 のように書く
// 見ること: 盤が画面の中（高さ 375px）に収まる・横にはみ出さない・盤の中の物が盤の枠からはみ出さない・右の列が盤と重ならない。始めと、CPU の手まねで数手進めたあとと、決着のあと（負けを認めて終われるゲームだけ）。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const r = (...a) => a.flatMap((x) => ['--rule', x]);
// 名前: [ゲーム, 詳細設定]。人数で盤の形が変わるものは多い方も見る
const LIST = {
  tictactoe: ['tictactoe', []], super: ['tictactoe', r('size=super')], connect4: ['connect4', []], cube4: ['cube4', []], reversi: ['reversi', []], reversi10: ['reversi', r('size=10', 'players=4')],
  gomoku: ['gomoku', []], dots: ['dots', []], dots4: ['dots', r('players=4')], mancala: ['mancala', []], mancala4: ['mancala', r('players=4')],
  kaisen: ['kaisen', []], kaisen3: ['kaisen', r('players=3')], kabe: ['kabe', []], akari: ['akari', []], omosa: ['omosa', []], tasuu: ['tasuu', []], utsuri: ['utsuri', []],
  yajirushi: ['yajirushi', []], sukumi: ['sukumi', []], shio: ['shio', []], katamuki: ['katamuki', []], kousen: ['kousen', []], hasami: ['hasami', []], shogi: ['shogi', []], shogi3: ['shogi', r('players=3')], shogi4: ['shogi', r('players=4')], shogimini: ['shogi', r('size=mini')], zoo: ['shogi', r('size=zoo')],
  mancala3: ['mancala', r('players=3')], hasami3: ['hasami', r('players=3')], cubefree: ['cube4', r('free=true')],
  // 設定を付けたときだけ、盤の下にボタンや数の行が増えるもの
  akari2: ['akari', r('hide=true', 'move=true')], akari4: ['akari', r('players=4', 'move=true')], pop: ['connect4', r('pop=on')], tasuubig: ['tasuu', r('big=true', 'shift=true')], tasuu4: ['tasuu', r('players=4')], tasuuall: ['tasuu', r('together=true')],
  katapin: ['katamuki', r('pin=true')], kata4: ['katamuki', r('players=4', 'pin=true')], gobble: ['tictactoe', r('size=gobble')],
};
// 盤のほかに置く物（3〜4人の将棋の持ち駒の欄と説明。取った駒が増えると長くなる・盤の下のボタン）が長くて、枠の全部は画面の高さに入らないもの: 盤そのもの（下の選び方）が収まればよく、残りは送れば押せることを見る
const LONG = { shogi3: '#board .sg3-board', shogi4: '#board .sg3-board', tasuubig: '#board > :first-child' };
// 名前: [幅, 高さ, 左右の切り欠き, 下の線, 盤が画面の高さに収まるはずか]
const SIZES = Object.fromEntries(Object.entries({ '812x375': [812, 375, 0, 0, true], '812x300': [812, 300, 0, 0, true], '667x300': [667, 300, 0, 0, false], '切り欠き': [812, 375, 47, 21, true] }).filter(([k]) => !process.env.YOKO_ONLY || k === process.env.YOKO_ONLY));
export const checks = Object.fromEntries(Object.entries(LIST).map(([k, [game, args]]) => [`yoko-${k}`, { game, args: ['--guests', '0', '--size', '812x375', ...args, ...(process.env.APP ? ['--app', process.env.APP] : [])], max: 120 }]));
export default kit(Object.fromEntries(Object.keys(LIST).map((k) => [`yoko-${k}`, (ctx) => yoko(ctx, k)])));

const measure = (p) => q(p, async () => {
  const y = scrollY;
  scrollTo(0, 0); // 盤はページの上端から始まる。送られた分を戻してから測る（結果の画面は下の段まで送られる）
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const box = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const B = document.querySelector('#board'), b = box(B);
  // 盤の中で、枠から 2px を超えて外に出ている物（見えていて大きさのある物だけ。点と線の押せる広さ .dt-line と、海戦の一瞬の絵 .ks-fx・多数決の陣地の飛び散る石 .tsu-burst・取れた瞬間に0.7秒だけふくらむ陣地は除く）
  const out = [...B.querySelectorAll('*')].filter((e) => { const x = e.getBoundingClientRect(), st = getComputedStyle(e); return x.width > 1 && x.height > 1 && st.visibility !== 'hidden' && st.opacity !== '0' && !e.closest('defs, .tsu-zone.just, .tsu-zone.bounce') && !e.matches('.dt-line, .ks-fx, .tsu-burst') && (x.right > b.r + 2 || x.left < b.l - 2 || x.bottom > b.b + 2 || x.top < b.t - 2); })
    .slice(0, 5).map((e) => ({ c: String(e.className.baseVal ?? e.className).slice(0, 40), t: e.textContent.trim().slice(0, 12), ...box(e) }));
  const right = ['.play-top', '#status', '#controls', '#dock'].map((s) => [s, document.querySelector(s)]).filter(([, e]) => e && e.offsetParent !== null && e.getBoundingClientRect().height > 1).map(([s, e]) => [s, box(e)]);
  const small = Math.min(...[...B.querySelectorAll('button')].map((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height)).filter((x) => x > 1));
  return { land: document.querySelector('#screen-play').classList.contains('land-board'), y, board: b, out, right, small: Math.round(small), docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight };
});

async function yoko(ctx, k) {
  const { host, ok, sleep, shot } = ctx, id = LIST[k][0];
  await grabState(host, id);
  await startGame(ctx);
  ok('前提: 始まる', await waitFor(host, () => !!window.__o, null, 20000));
  await sleep(3000);
  const cdp = await host.context().newCDPSession(host);
  const see = async (phase) => {
    await waitFor(host, () => !document.querySelector('main.slow-zoom'), null, 8000); // 決め手のスロー（盤が大きく寄る）の間は測らない
    let first = null;
    for (const [nm, c] of Object.entries(SIZES)) first ??= await seeAt(phase, nm, c); // 続きの測りには、いちばん先の大きさ（812x375）の値を使う
    for (const [nm, c] of Object.entries(SIZES).slice(1)) await seeAt(phase, nm, c);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: {} });
    await host.setViewportSize({ width: 812, height: 375 });
    return first;
  };
  // 送れば、押す物がどれも押せる所まで出るか（盤が画面の高さに収まらない大きさだけ）
  const reach = () => q(host, () => { const ng = [], list = [...document.querySelectorAll('#board button, #controls button, #dock button')].filter((e) => e.checkVisibility({ visibilityProperty: true }) && !e.disabled && e.getBoundingClientRect().height > 1) /* 畳んだ「⚙ 部屋のメニュー」の中は数えない */, step = Math.max(1, Math.floor(list.length / 24)); for (let i = 0; i < list.length; i += step) { const e = list[i]; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, h = document.elementFromPoint(x, y); if (!h || !(e === h || e.contains(h) || h.contains(e) || h.closest('.get-pop, .toast')) /* 少しの間だけ出る札 */) ng.push([e.textContent.trim().slice(0, 12) || e.className, Math.round(x), Math.round(y), String(h?.className?.baseVal ?? h?.className).slice(0, 30)]); } scrollTo(0, 0); return { n: list.length, ng }; });
  const seeAt = async (phase, nm, [W, H, side, low, fit]) => {
    const when = nm === '812x375' ? phase : `${phase}・${nm}`;
    await host.setViewportSize({ width: W, height: H });
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: side ? { left: side, right: side, bottom: low } : {} });
    await sleep(350);
    const m = await measure(host);
    if (LONG[k]) m.main = await q(host, (s) => Math.round(document.querySelector(s).getBoundingClientRect().bottom), LONG[k]);
    await shot(host, `yoko-${k}-${when}`);
    ok(`1 ${when}: 横の並べ方になり、${fit ? '盤が画面の高さに収まる' : '盤が画面の左端に掛からない'}`, m.land && m.board.t >= 0 && ((m.main ?? m.board.b) <= H - low + (H < 340 ? 8 : 0) || id === 'kaisen' || !fit) /* 812x300 では、下の余白の分（8px）までは見のがす（3人の将棋の持ち駒の欄が3px） */ && m.board.l >= side, m); // 海戦ゲームは海が2〜3枚あるので縦に送る（本人に聞いていない。Claude の判断で今のまま）
    ok(`2 ${when}: 横にはみ出さない`, m.docW <= W, m.docW);
    ok(`3 ${when}: 盤の中の物が盤の枠に収まる`, !m.out.length, m.out);
    ok(`4 ${when}: 右の列が盤と重ならず、画面（切り欠きの内側）に収まる`, m.right.every(([, b]) => b.l >= m.board.r && b.r <= W - side), { right: m.right, board: m.board });
    if (!fit || LONG[k] || id === 'kaisen') { const v = await reach(); ok(`7 ${when}: 送れば、押す物がどれも押せる所まで出る`, !v.ng.length, v); }
    return m;
  };
  const a = await see('始め');
  if (k === 'mancala3' || k === 'mancala4') { // ゴールの丸: 盤が小さいときに、中の数と「1番手」が丸より高くなって縦に伸びていた（2027-01-01）。縦向きの小さい幅と、大きい字も見る
    const round = async () => { await sleep(300); return q(host, () => [...document.querySelectorAll('#board .mc-pit.store')].map((e) => { const r = e.getBoundingClientRect(), w = e.querySelector('.mc-who').getBoundingClientRect(), n = e.querySelector('.mc-num').getBoundingClientRect(); return { w: +r.width.toFixed(1), h: +r.height.toFixed(1), over: +Math.max(r.top - n.top, w.bottom - r.bottom, r.left - w.left, w.right - r.right).toFixed(1), who: +parseFloat(getComputedStyle(e.querySelector('.mc-who')).fontSize).toFixed(1) }; })); };
    for (const [W, H] of [[812, 300], [320, 568], [390, 844]]) for (const big of [false, true]) { await host.setViewportSize({ width: W, height: H }); await q(host, (b) => document.documentElement.classList.toggle('big-text', b), big); const v = await round(), nm = `${W}${big ? '・大きい字' : ''}`; ok(`8 ${nm}: ゴールが丸いまま（縦に伸びない・字が外へ出ない）`, v.length > 2 && v.every((x) => Math.abs(x.w - x.h) <= 1 && x.over <= 1), v); await shot(host, `yoko-${k}-ゴール・${nm}`); }
    await q(host, () => document.documentElement.classList.remove('big-text'));
    await host.setViewportSize({ width: 812, height: 375 }); await sleep(300);
  }
  if (id === 'shogi') { // 「王手！」の大きな字は、持ち駒の列も入れたまんなかでなく、盤のまんなかに出る
    const d = await q(host, () => { const e = document.createElement('div'); e.className = 'sg-oute'; e.textContent = '王手！'; const B = document.querySelector('#board'); B.append(e); const m = (x) => { const r = x.getBoundingClientRect(); return r.left + r.width / 2; }; const v = [Math.round(m(e)), Math.round(m(B.querySelector('.sg-wrap, .sg3-board'))), getComputedStyle(e).gridColumn, getComputedStyle(B).position]; e.remove(); return v; });
    ok('5 「王手！」が盤のまんなかに出る', Math.abs(d[0] - d[1]) <= 12, d);
  }
  // 自分の番が来たら、ゲームの cpu() と同じ考え方の手を画面から打つ（4回まで）
  let sent = 0;
  for (let i = 0; i < 24 && sent < 4; i++) {
    if (await q(host, () => { const s = window.__s, o = window.__o, G = window.__G; if (!o?.canMove || G.result(s)) return false; const rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), ...(s.rules ?? {}) }; let m = null; try { m = G.cpu(s, o.me, rules); } catch { /* 打てない */ } if (m === null || m === undefined) return false; o.onMove(m); return true; })) sent++;
    await sleep(500);
  }
  await sleep(900);
  const b = await see('途中');
  // 決着のあと: 2人のゲームは自分の番で負けを認めて終わらせ（1手で終わらないゲームは見ない）、下のボタンの段が右の列に収まるかを見る
  await waitFor(host, () => window.__o?.canMove || window.__G.result(window.__s), null, 15000);
  const end = await q(host, () => { const s = window.__s, G = window.__G, o = window.__o; if (G.result(s)) return 'もう決着'; if (!o?.canMove) return null; for (const m of [{ give: true }, { resign: true }]) { try { const n = G.apply(s, m, o.me); if (n && G.result(n)) { o.onMove(m); return JSON.stringify(m); } } catch { /* この手は無い */ } } return null; });
  if (end) {
    ok('前提: 決着して下のボタンの段が出る', await waitFor(host, () => !!document.querySelector('#dock.again-dock:not([hidden])'), null, 15000));
    await see('決着');
    const d = await q(host, () => [...document.querySelectorAll('#dock button')].filter((e) => e.offsetParent).map((e) => ({ t: e.textContent.trim(), over: e.scrollWidth - e.clientWidth, r: Math.round(e.getBoundingClientRect().right) })));
    ok('6 決着のあとのボタンの字が切れない', d.length && d.every((x) => x.over <= 1 && x.r <= 812), d);
  }
  return { sent, end, a: a.board, b: b.board, small: b.small, docH: b.docH };
}
