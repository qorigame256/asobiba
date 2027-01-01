// 2026-12-23 の網羅点検で見つけた「似た形の不具合」の直しの確認（2026-12-24）。
//   node tools/run-checks.mjs tools/probes/sibling-1224.mjs [名前]
//   watch … 観戦で選んだ人が「あなた」と出ない・押せる物が出ない（指スマ・ヨット・ヒット＆ブロー・間違い探し）
//   again … 駒や札を選んだだけの描き直しで、前の手の動きをくり返さない / keys-1〜3 … 小窓が開いている間、裏のゲームがキーを受けない
//   tama … 玉入れの最後の数の手が消えても送り直す / green … 暗い色の組で緑の字が読める / danmaku-late … 途中から見に来た人の時計が遊んでいる人とそろう（本当の部屋）
// danmaku-late のほかは、待合室のページに置いた試しの盤へゲームの render を直に呼んで描く（局面を選べるように）。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

const lobby = (game = 'mannaka') => ({ game, args: ['--guests', '0'], max: 120 });
export const checks = { watch: lobby(), again: lobby(), 'keys-1': lobby(), 'keys-2': lobby(), 'keys-3': lobby(), tama: lobby(), green: lobby(), 'danmaku-late': { game: 'danmaku', args: ['--guests', '0', '--rule', 'lives=3', '--rule', 'level=easy'], max: 120 } };

const table = (host) => q(host, async () => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const d = document.createElement('div');
  d.id = 'try';
  d.style.cssText = 'position:fixed;inset:0;z-index:40;background:var(--bg,#fff);overflow:auto;padding:12px';
  document.body.append(d);
  const names = ['ホスト', 'ゲスト', '三人目', '四人目'];
  const T = window.T = {
    GAMES, sent: [], el: null, n: 0,
    fresh() { d.innerHTML = '<div></div>'; T.el = d.firstChild; T.sent = []; return T.el; },
    o: (x = {}) => ({ me: 0, names, full: names, icons: ['', '', '', ''], cpu: [], away: [], sub: [], hidden: [], fresh: false, watching: false, canMove: true, rules: {}, onMove: (m) => T.sent.push(m), stream() {}, ...x }),
    draw: (id, s, o) => GAMES[id].render(T.el, s, o),
    init: (id, n, rules = {}) => (GAMES[id].multi ? GAMES[id].init(n, 1000 + (T.n += 1), { rules }) : GAMES[id].init({ rules, seed: 1000 + (T.n += 1) })),
    turn: (id, s) => (GAMES[id].multi ? [0, 1, 2, 3].slice(0, s.n).find((p) => GAMES[id].canAct?.(s, p) ?? GAMES[id].turn(s) === p) ?? null : s.turn),
    // CPU の考え方で1手進める
    step(id, s) {
      const G = GAMES[id], p = T.turn(id, s);
      if (p === null || p === undefined) { const r = G.referee?.(s); return r ? G.apply(s, { ...r.move, p: -1 }) : null; }
      const m = G.cpu(s, G.multi ? p : { cpu: 'easy' });
      return m === null || m === undefined ? null : G.apply(s, G.multi ? { ...m, p } : m);
    },
  };
});

async function watch(ctx) {
  const { host, ok, shot } = ctx;
  await table(host);
  const see = (id, make, o = {}) => q(host, ({ id, make, o }) => {
    const T = window.T;
    T.fresh();
    const s = new Function('T', make)(T);
    T.draw(id, s, T.o({ me: 1, watching: true, canMove: false, ...o }));
    return { text: T.el.innerText.replace(/\s+/g, ' '), on: [...T.el.querySelectorAll('button')].filter((b) => !b.disabled).map((b) => b.textContent), html: T.el.innerHTML };
  }, { id, make, o });
  const show = (v) => ({ text: v.text.slice(0, 300), on: v.on });

  let v = await see('yubisuma', 'let s = T.init("yubisuma", 3); return T.GAMES.yubisuma.apply(s, { p: 1, t: "pick", r: s.round, up: 1 });');
  ok('指スマ: 観戦で選んだ人は名前で出る', !v.text.includes('あなた') && v.text.includes('ゲストは 親指 1本') && !v.on.length, show(v));
  await shot(host, 'yubisuma');
  v = await see('yacht', 'let s = T.init("yacht", 3); return T.GAMES.yacht.apply(s, { p: 1, t: "roll", r: 0, k: 1, keep: [false, false, false, false, false] });');
  ok('ヨット: 観戦で選んだ人は名前で出て、振る・役のボタンが無い', !v.text.includes('あなた') && v.text.includes('ゲストのサイコロ') && !v.on.length, show(v));
  const cols = await q(host, () => [...window.T.el.querySelectorAll('.yt-name')].map((e) => e.textContent));
  ok('ヨット: 選んだ人の列が左に来る', cols[0] === 'ゲスト', cols);
  await shot(host, 'yacht');
  v = await see('hitblow', 'let s = T.init("hitblow", 3, { mode: "race" }); return T.GAMES.hitblow.apply(s, { ...T.GAMES.hitblow.cpu(s, 1), p: 1 });');
  ok('ヒット＆ブロー: 観戦の画面に推理のメモの押せるボタンが無い', !v.text.includes('あなた') && !v.on.length, show(v));
  v = await see('hitblow', 'return T.init("hitblow", 3, { mode: "race" });', { watching: false, canMove: true });
  ok('ヒット＆ブロー: 遊んでいる人にはメモが出る', v.on.length > 13, show(v));
  await shot(host, 'hitblow');
  const play = 'const G = T.GAMES.machigai; let s = G.apply(T.init("machigai", 3, { maker: MAKER }), { p: -1, t: "go" }); if (s.phase === "make") s = G.apply(s, { p: -1, t: "next" });';
  v = await see('machigai', play.replace('MAKER', '"off"') + 'return G.apply(s, { p: 1, t: "find", r: 0, i: 0, ms: 5000 });');
  ok('間違い探し: 選んだ人が見つけた丸に、自分の印の白い輪が付かない', (v.html.match(/stroke-width="9"/g) ?? []).length > 0 && !v.html.includes('stroke="#fff" stroke-width="3"'), v.html.length);
  const maker = await q(host, () => { const T = window.T, G = T.GAMES.machigai; let s = G.apply(T.init('machigai', 3, { maker: 'on' }), { p: -1, t: 'go' }); return [0, 1, 2].find((p) => G.canAct(s, p)); });
  v = await see('machigai', play.replace('MAKER', '"on"') + 'return s;', { me: maker });
  ok('間違い探し: 仕込んだ人を選んでも答えの丸が見えない', !v.html.includes('stroke-dasharray="18 12"'), maker);
  v = await see('machigai', play.replace('MAKER', '"on"') + 'return s;', { me: maker, watching: false });
  ok('間違い探し: 仕込んだ本人には今までどおり見える', v.html.includes('stroke-dasharray="18 12"'), maker);
}

const MOVES = '.pop, .caught, .draw, .pop-x, .move, .drop, .sown';
async function again(ctx) {
  const { host, ok, sleep } = ctx;
  await table(host);
  const LIST = [['hasami'], ['shogi'], ['shogi', { size: 'zoo' }], ['nim'], ['nim', { piles: '3' }], ['taru', { pick: 'choose' }], ['seesaw'], ['mancala'], ['seri'], ['tamebeam']];
  for (const [id, rules = {}] of LIST) {
    const name = `${id}${Object.keys(rules).length ? ' ' + JSON.stringify(rules) : ''}`;
    // 前の手の動きが付き、いま選べる局面まで進める
    const a = await q(host, ({ id, rules, MOVES }) => {
      const T = window.T;
      for (let k = 0; k < 12; k++) {
        let s = T.init(id, 3, rules);
        for (let i = 0; i < 40 && s && !T.GAMES[id].result(s); i++) {
          const b = T.step(id, s);
          if (!b) break;
          s = b;
          const me = T.turn(id, s);
          if (me === null || me === undefined || T.GAMES[id].result(s)) continue;
          T.fresh();
          T.draw(id, s, T.o({ me, fresh: true }));
          const n = T.el.querySelectorAll(MOVES).length;
          if (n) { T.s = s; return { n, i }; }
        }
      }
      return { n: 0 };
    }, { id, rules, MOVES });
    ok(`前提: ${name} 届いた手に動きが付く`, a.n > 0, a);
    await sleep(id === 'seri' ? 400 : 2600); // せりあいは結果を順に見せる途中で自分で描き直すので、その前に選ぶ
    const b = await q(host, async (MOVES) => {
      const T = window.T;
      const hits = [...T.el.querySelectorAll('button, .playable, [role=button], svg *')].filter((e) => !e.disabled && (e.onclick || e.onpointerdown || e.classList.contains('ss-hit')));
      for (const e of hits) {
        const mark = document.createElement('i');
        T.el.append(mark);
        e.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: e.onpointerdown || e.classList.contains('tr-hole') ? 0 : 1 })); // 離したときに決まる札（util.js の tapUp）は、キーの押し（detail 0）の形で
        await new Promise((r) => setTimeout(r, 30));
        const redrawn = !mark.isConnected;
        mark.remove();
        if (redrawn) return { redrawn, left: [...T.el.querySelectorAll(MOVES)].map((x) => x.className.baseVal ?? x.className), hits: hits.length };
      }
      return { redrawn: false, hits: hits.length };
    }, MOVES);
    ok(`${name}: 選んだだけの描き直しで動きをくり返さない`, b.redrawn && !b.left.length, b);
  }
}

// 18本を3つに分けて同時に流す
const keys = (part) => async (ctx) => {
  const { host, ok } = ctx;
  await table(host);
  const LIST = [['slide', 'ArrowUp ArrowDown ArrowLeft ArrowRight'], ['meiro', 'ArrowUp ArrowDown ArrowLeft ArrowRight'], ['daruma', ' '], ['nawa', ' '], ['mikiri', ' '], ['tsuna', ' '], ['tower', ' '], ['chicken', ' '],
    ['cup', '1'], ['isutori', ' '], ['meoshi', ' '], ['mizukiri', ' '], ['ooi', 'ArrowLeft'], ['rhythm', ' '], ['sakkaku', 'ArrowLeft'], ['slotcar', ' '], ['suika', 'ArrowLeft'], ['danmaku', 'ArrowLeft']];
  for (const [id, ks] of LIST.filter((_, i) => i % 3 === part)) {
    const v = await q(host, async ({ id, ks }) => {
      const T = window.T, G = T.GAMES[id];
      const press = () => ks.split(' ').map((x) => x || ' ').slice(0, ks === ' ' ? 1 : 9).map((key) => {
        const e = new KeyboardEvent('keydown', { key, code: key === ' ' ? 'Space' : key, bubbles: true, cancelable: true });
        document.body.dispatchEvent(e);
        document.body.dispatchEvent(new KeyboardEvent('keyup', { key, code: key === ' ' ? 'Space' : key, bubbles: true }));
        return e.defaultPrevented;
      }).some(Boolean);
      document.activeElement?.blur?.();
      T.fresh();
      let s = T.init(id, 2);
      const t0 = Date.now();
      let at = 0;
      // 時間で進むゲームは、審判の手を本当の間をおいて足しながら、キーが効く場面まで待つ
      while (Date.now() - t0 < 30000) {
        const me = [0, 1].find((p) => G.canAct?.(s, p)) ?? 0;
        T.draw(id, s, T.o({ me, onMove: (m) => { T.sent.push(m); } }));
        const cv = id === 'mizukiri' && s.phase === 'open' ? T.el.querySelector('canvas') : null;
        if (cv) { // 石を投げてからでないとキーが効かない
          const b = cv.getBoundingClientRect();
          const fire = (k, x, y) => cv.dispatchEvent(new PointerEvent(k, { pointerId: 5, isPrimary: true, bubbles: true, cancelable: true, clientX: b.left + x, clientY: b.top + y }));
          cv.setPointerCapture = () => {}; // 作った指の合図では投げるので
          fire('pointerdown', 200, 60); fire('pointermove', 110, 90); fire('pointerup', 110, 90);
        }
        const r = G.referee?.(s);
        at = Date.now();
        while (Date.now() - at < Math.min(r?.ms ?? 3000, 12000)) {
          const pop = document.createElement('div');
          pop.className = 'invite-pop';
          document.body.append(pop);
          const sent = T.sent.length;
          const held = press();
          const sentIn = T.sent.length - sent;
          pop.remove();
          if (held || sentIn) return { held, sentIn };
          if (press()) return { held, sentIn, works: true };
          await new Promise((f) => setTimeout(f, 120));
        }
        if (!r) break;
        s = G.apply(s, { ...r.move, p: -1 }) ?? s;
        if (s.phase === 'end') break;
      }
      return { held: false, sentIn: 0, works: false, phase: s.phase };
    }, { id, ks });
    ok(`${id}: 小窓が開いている間はキーを受けず、閉じれば効く`, v.works && !v.held && !v.sentIn, v);
  }
};

async function tama(ctx) {
  const { host, ok, sleep } = ctx;
  await table(host);
  const v = await q(host, async () => {
    const T = window.T, G = T.GAMES.tamaire;
    const { HAND_Y, launch, stepBall, H } = await import(new URL('js/games/tamaire.js', location.href).href);
    let aim = null;
    for (let x = 0.1; x < 0.4 && !aim; x += 0.02) for (let py = 0.1; py < 0.19 && !aim; py += 0.005) for (let px = 0.01; px < 0.06 && !aim; px += 0.005) {
      const b = { x, y: HAND_Y, ...launch((px / 0.2) * 2.3 / 0.9, (-py / 0.2) * 2.3 / 0.9) };
      let r = null;
      for (let i = 0; i < 1000 && !r; i++) r = stepBall(b, 1 / 250);
      if (r === 'in') aim = { x, px, py };
    }
    T.fresh();
    let s = G.apply(T.init('tamaire', 2), { p: -1, t: 'go' });
    const at = [];
    // 1通目は届かなかったことにする（局面に当てない）
    const o = T.o({ onMove: (m) => { at.push([Math.round(performance.now()), m.n]); if (at.length > 1) { s = G.apply(s, { ...m, p: 0 }) ?? s; G.render(T.el, s, o); } } });
    T.draw('tamaire', s, o);
    const c = T.el.querySelector('canvas'), r = c.getBoundingClientRect();
    const fire = (k, x, y) => c.dispatchEvent(new PointerEvent(k, { pointerId: 5, isPrimary: true, bubbles: true, cancelable: true, clientX: r.left + x * r.width, clientY: r.top + (y / H) * r.height }));
    await new Promise((f) => setTimeout(f, 800));
    fire('pointerdown', aim.x, 0.9); fire('pointermove', aim.x - aim.px, 0.9 + aim.py); fire('pointerup', aim.x - aim.px, 0.9 + aim.py);
    await new Promise((f) => setTimeout(f, 6000));
    return { aim, at, cnt: s.cnt[0] };
  });
  ok('前提: 投げた玉が入って1通目が送られる', v.at.length >= 1, v);
  ok('玉入れ: 1通目が消えたら送り直し、点になる', v.cnt === 1 && v.at.length === 2, v);
  void sleep;
}

async function green(ctx) {
  const { host, ok, shot } = ctx;
  await table(host);
  for (const skin of ['yoru', 'sumi', 'hoshi', '']) {
    const v = await q(host, (skin) => {
      const T = window.T;
      if (skin) document.documentElement.dataset.skin = skin; else delete document.documentElement.dataset.skin;
      T.fresh();
      // 地が色の組で変わる所の緑の字を、実際の入れ物の中に並べる
      const LIST = ['<div class="pt-scores"><span class="pt-chip"><span class="pt-ok">+3</span></span></div>', '<div class="kj-answer">x</div>', '<div class="sl-mini-grid"><span class="ok">x</span></div>', '<div class="pz-clock done">x</div>',
        '<div class="oe-chat"><span class="ok">x</span></div>', '<div class="kb-row ok"><span class="kb-tag">x</span></div>', '<div class="bw-table"><table><tr><td class="gf-good">x</td></tr></table></div>', '<div class="mn-c mid ans">x</div>',
        '<div class="ox-ans">x</div>', '<div class="kp-c ans"><span class="kp-ch">x</span></div>', '<div class="ok-sum">x</div>', '<div class="sq-n q ans">x</div>', '<span class="dock-ready all">x</span>', '<button class="np-cell clue">4</button>', '<button class="nb-tile ans">x</button>'];
      T.el.className = 'board';
      T.el.innerHTML = LIST.join('');
      const rgb = (c) => { const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
      const lum = ([r, g, b]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      return [...T.el.children].map((box) => {
        const e = [...box.querySelectorAll('*'), box].find((x) => !x.children.length);
        let g = e, bg = [0, 0, 0, 0];
        while (g && bg[3] < 255) { bg = rgb(getComputedStyle(g).backgroundColor); g = g.parentElement; }
        const [a, b] = [lum(rgb(getComputedStyle(e).color)), lum(bg)].sort((x, y) => y - x);
        return [e.className || box.className, +((a + 0.05) / (b + 0.05)).toFixed(2)];
      });
    }, skin);
    const low = Math.min(...v.map((x) => x[1]));
    console.log(`  ${skin || '既定'}: いちばん低い比 ${low}  ${v.map((x) => x.join(' ')).join(' / ')}`);
    if (skin) ok(`緑の字: ${skin} で比が 4.5 以上`, low >= 4.5, v);
    await shot(host, `green-${skin || 'def'}`);
  }
}

async function danmakuLate(ctx) {
  const { host, join, ok, shot, sleep } = ctx;
  await grabState(host, 'danmaku');
  await startGame(ctx);
  ok('前提: 遊びが始まる', await waitFor(host, () => window.__s?.phase === 'play', null, 20000));
  await sleep(4000);
  const w = await join('みる人');
  await grabState(w, 'danmaku');
  await w.waitForSelector('#board canvas', { timeout: 15000 });
  const clock = (p) => q(p, async () => { const { since } = await import(new URL('js/games/party.js', location.href).href); const a = performance.timeOrigin + performance.now(); return { v: since(`danmaku:${window.__s.seed}:go`), a, phase: window.__s.phase }; });
  await waitFor(w, () => !!window.__s, null, 8000);
  await sleep(1500);
  const [a, b] = await Promise.all([clock(host), clock(w)]);
  const gap = (a.v - (a.a - b.a)) - b.v;
  ok('前提: まだ遊んでいる間に比べた', a.phase === 'play' && b.phase === 'play' && a.v > 5000, { a, b });
  ok('弾幕回避: 途中から見に来た人の時計が、遊んでいる人とそろう', Math.abs(gap) < 700, { gap, a, b });
  await Promise.all([shot(host, 'late-host'), shot(w, 'late-watch')]);
  return { gap: Math.round(gap) };
}

export default kit({ watch, again, 'keys-1': keys(0), 'keys-2': keys(1), 'keys-3': keys(2), tama, green, 'danmaku-late': danmakuLate });
