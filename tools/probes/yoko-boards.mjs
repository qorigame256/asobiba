// スマホを横にした画面（812x375）で、盤のゲームの盤が画面の高さに収まり、状態の欄と下の段が右の列に並ぶかを、ゲームごとに測って撮る（2026-12-22）。
// 並べ方は style.css の #screen-play.land-board（room.md「UI・UX の8回目」）。新しい盤のゲームを足したら、下の LIST に足してその名前で流す。
// 使い方: JOBS=3 node tools/run-checks.mjs tools/probes/yoko-boards.mjs [yoko-<id> …]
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
export const checks = Object.fromEntries(Object.entries(LIST).map(([k, [game, args]]) => [`yoko-${k}`, { game, args: ['--guests', '0', '--size', '812x375', ...args], max: 120 }]));
export default kit(Object.fromEntries(Object.keys(LIST).map((k) => [`yoko-${k}`, (ctx) => yoko(ctx, k)])));

const measure = (p) => q(p, async () => {
  const y = scrollY;
  scrollTo(0, 0); // 盤はページの上端から始まる。送られた分を戻してから測る（結果の画面は下の段まで送られる）
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const box = (e) => { const b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }; };
  const B = document.querySelector('#board'), b = box(B);
  // 盤の中で、枠から 2px を超えて外に出ている物（見えていて大きさのある物だけ。点と線の押せる広さ .dt-line と、海戦の一瞬の絵 .ks-fx は除く）
  const out = [...B.querySelectorAll('*')].filter((e) => { const x = e.getBoundingClientRect(), st = getComputedStyle(e); return x.width > 1 && x.height > 1 && st.visibility !== 'hidden' && st.opacity !== '0' && !e.closest('defs') && !e.matches('.dt-line, .ks-fx') && (x.right > b.r + 2 || x.left < b.l - 2 || x.bottom > b.b + 2 || x.top < b.t - 2); })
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
  const see = async (when) => {
    await waitFor(host, () => !document.querySelector('main.slow-zoom'), null, 8000); // 決め手のスロー（盤が大きく寄る）の間は測らない
    const m = await measure(host);
    await shot(host, `yoko-${k}-${when}`);
    ok(`1 ${when}: 横の並べ方になり、盤が画面の高さに収まる`, m.land && m.board.t >= 0 && (m.board.b <= 375 || id === 'kaisen') && m.board.l >= 0, m); // 海戦ゲームは海が2〜3枚あるので縦に送る（本人に聞いていない。Claude の判断で今のまま）
    ok(`2 ${when}: 横にはみ出さない`, m.docW <= 812, m.docW);
    ok(`3 ${when}: 盤の中の物が盤の枠に収まる`, !m.out.length, m.out);
    ok(`4 ${when}: 右の列が盤と重ならない`, m.right.every(([, b]) => b.l >= m.board.r), { right: m.right, board: m.board });
    return m;
  };
  const a = await see('始め');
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
