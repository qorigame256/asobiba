// 2026-12-23 の網羅点検の直し（早押しの組）のうち、画面と通信の確認（#37・#38・#39・#41・#43）。
//   node tools/run-checks.mjs tools/probes/tenken1223-quick-two.mjs [名前]
// 前半は、待合室のページに置いた試しの盤へゲームの render を直に呼んで描く（局面を選べるように）。後半は本当の部屋で、ゲストが短い帯の終わる直前に答える。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

export const checks = {
  'tenken1223-quick': { game: 'mannaka', args: [], max: 120 },
  'watch-kanji': { game: 'kanji', args: ['--guests', '0'], max: 90 },
  'watch-typing': { game: 'typing', args: ['--guests', '0'], max: 90 },
};
export default kit({ 'tenken1223-quick': run, 'watch-kanji': watch('kanji'), 'watch-typing': watch('typing') });

// #38 本当の部屋に途中から観戦で入り、「👀 見る画面」でホストを選ぶ
function watch(id) {
  return async (ctx) => {
    const { host, join, ok, shot, sleep } = ctx;
    await grabState(host, id);
    await startGame(ctx);
    const w = await join('みる人');
    await grabState(w, id);
    await w.waitForSelector('#controls select', { timeout: 10000 });
    await w.selectOption('#controls select', await q(w, () => [...document.querySelectorAll('#controls select option')].find((x) => x.textContent.startsWith('ホスト')).value));
    await q(w, () => document.activeElement?.blur());
    ok('前提: ホストの画面を観戦している', await waitFor(w, () => window.__o?.watching && window.__o.names[window.__o.me] === 'ホスト', null, 12000));
    const n = await q(w, () => window.__s.q + 1);
    ok('前提: 次の問題が出る', await waitFor(w, (n) => window.__s.phase === 'open' && window.__s.q >= n, n, 45000));
    await sleep(300);
    const look = () => q(w, () => ({ on: [...document.querySelectorAll('#board button, #board input')].filter((b) => !b.disabled && !b.closest('.pt-chip, .pt-scores')).length, input: !!document.querySelector('#board input'), focus: document.activeElement?.tagName, text: document.querySelector('#board .cc-log')?.textContent }));
    const a = await look();
    ok('答え始めは「観戦中」で、入力欄が無い', a.on === 0 && !a.input && a.focus !== 'INPUT' && a.text === '観戦中', a);
    await q(host, (id) => {
      const s = window.__s;
      window.__o.onMove(id === 'kanji' ? { t: 'try', q: s.q, text: s.qs[s.q][1][0], ms: 900, n: 1 } : { t: 'type', q: s.q, text: s.qs[s.q][1][0], ms: 2500 });
    }, id);
    ok('前提: ホストの正解が届く', await waitFor(w, () => window.__s.phase === 'open' && window.__s.solved[window.__o.me] !== null, null, 4000));
    await sleep(200);
    const b = await look();
    ok('ホストが正解したあとも「観戦中」', b.on === 0 && b.text === '観戦中', b);
    await shot(w, `watch-${id}`);
  };
}

async function run(ctx) {
  const { host, guests, ok, shot, sleep } = ctx;
  await q(host, async () => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    const d = document.createElement('div');
    d.id = 'try';
    d.style.cssText = 'position:fixed;inset:0;z-index:9999;background:var(--bg,#fff);overflow:auto;padding:12px';
    d.innerHTML = '<div></div>';
    document.body.append(d);
    window.T = {
      GAMES, el: d.firstChild, sent: [],
      o: (x = {}) => ({ me: 0, names: ['あ', 'い', 'う'], full: ['あ', 'い', 'う'], icons: ['', '', ''], away: [], sub: [], colors: ['#c33', '#36c', '#393'], canMove: true, onMove: (m) => window.T.sent.push(m), ...x }),
      open: (id, seed, rules = {}) => { const G = GAMES[id]; return G.apply(G.init(3, seed, { rules }), { p: -1, t: 'next' }); },
      draw: (id, s, o) => GAMES[id].render(window.T.el, s, o),
      top: (sel) => window.T.el.querySelector(sel).getBoundingClientRect().top,
    };
  });

  // #43・#41 だれかが先に正解しても、答えの札が動かない・短い帯に替わる
  const SEL = { kage: '.kj-choice', kanjiplus: '.kj-choice', mannaka: '.kj-choice', narabe: '.nb-pool .nb-tile', kanji: '.kj-form' };
  for (const id of Object.keys(SEL)) {
    const v = await q(host, ({ id, sel }) => {
      const T = window.T;
      const s = T.open(id, 77);
      T.draw(id, s, T.o());
      const input = T.el.querySelector('input');
      const a = T.top(sel), secsA = T.el.querySelector('.pt-secs').textContent;
      const s1 = { ...s, solved: [null, 900, null], tries: s.tries ? [0, 1, 0] : undefined };
      T.draw(id, s1, T.o());
      return { a, b: T.top(sel), secsA, secsB: T.el.querySelector('.pt-secs').textContent, bars: T.el.querySelectorAll('.pt-timebar').length, sameInput: input === T.el.querySelector('input'), text: T.el.innerText };
    }, { id, sel: SEL[id] });
    ok(`#43 ${id}: 正解の前後で札の高さが変わらない`, Math.abs(v.a - v.b) < 0.5, v);
    const sec = (t) => Number(/(\d+)/.exec(t)?.[1]);
    ok(`#41 ${id}: 残りの帯が短い帯に替わる`, sec(v.secsA) >= 14 && sec(v.secsB) <= 6 && v.bars === 1, v);
    if (id === 'kanji') ok('#41 kanji: 打ちかけの入力欄は作り直さない', v.sameInput, v);
    await shot(host, `solved-${id}`);
  }

  // #39 パスしたあとの4つの札は押せない形
  {
    const v = await q(host, () => {
      const T = window.T;
      const s = T.open('kanji', 5, { choice: true });
      T.draw('kanji', T.GAMES.kanji.apply(s, { p: 0, t: 'pass', q: 0 }), T.o());
      return [...T.el.querySelectorAll('.kj-choice')].map((b) => [b.disabled, getComputedStyle(b).opacity]);
    });
    ok('#39 パスのあとは4つとも押せない', v.length === 4 && v.every(([d, op]) => d && Number(op) < 0.6), v);
    await shot(host, 'pass');
  }

  // #38 観戦の人が「見る画面」で選んだ席は、押せる物を出さない
  for (const [id, rules] of [['pittari', {}], ['kanji', {}], ['kanji', { choice: true }], ['eitango', {}], ['eitango', { ask: 'spell' }], ['typing', {}]]) {
    const v = await q(host, ({ id, rules }) => {
      const T = window.T;
      T.draw(id, T.open(id, 9, rules), T.o({ watching: true, canMove: false }));
      const on = [...T.el.querySelectorAll('button, input')].filter((b) => !b.disabled).length;
      const text = T.el.innerText;
      let end = '';
      if (T.GAMES[id].review) {
        let s = T.open(id, 9, rules);
        s = T.GAMES[id].apply(s, { p: -1, t: 'close' });
        T.draw(id, { ...s, phase: 'end' }, T.o({ watching: true, canMove: false }));
        end = T.el.innerText;
      }
      return { on, text, end };
    }, { id, rules });
    ok(`#38 ${id} ${JSON.stringify(rules)}: 押せる物が無く「観戦中」`, v.on === 0 && v.text.includes('観戦中') && !v.end.includes('あなたの正解'), v);
  }

  // #37 タイピング: 前の対局の時間切れが、始め直した対局に出ない
  {
    const lim = await q(host, async () => {
      const { limitOf } = await import(new URL('js/games/typing.js', location.href).href);
      const T = window.T;
      const s = T.open('typing', 21, { kind: 'short', time: 'short' });
      T.draw('typing', s, T.o());
      return limitOf(s);
    });
    await sleep(4000);
    await q(host, () => { const T = window.T; T.draw('typing', T.open('typing', 22, { kind: 'long', time: 'long' }), T.o()); });
    await sleep(lim - 4000 + 800);
    const v = await q(host, () => ({ text: window.T.el.innerText, off: window.T.el.querySelector('.kj-form button').disabled }));
    ok('#37 始め直した対局は「送る」が押せるまま', !v.off && !v.text.includes('時間切れ'), { lim, ...v });
    // 同じ対局の時間切れは、今までどおり出る
    await q(host, () => { const T = window.T; T.draw('typing', T.open('typing', 23, { kind: 'short', time: 'short' }), T.o()); });
    const cut = await waitFor(host, () => window.T.el.innerText.includes('時間切れ') && window.T.el.querySelector('.kj-form button').disabled, null, 14000);
    ok('#37 その対局の時間切れは出る', cut);
  }
  await q(host, () => { document.getElementById('try').remove(); });

  // #41 本当の部屋: ホストが正解し、ゲストの画面に短い帯が出てから4.9秒後の答えが点になる
  const g = guests[0];
  await Promise.all([host, g].map((p) => grabState(p, 'mannaka')));
  await startGame(ctx);
  const press = (p) => q(p, async () => {
    const { MANNAKA } = await import(new URL('js/games/mannaka-data.js', location.href).href);
    const s = window.__s, c = MANNAKA[s.qs[s.q].i][0];
    [...document.querySelectorAll('#board .kj-choice')].find((b) => b.textContent === c).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  });
  ok('始まる', await waitFor(g, () => window.__s?.phase === 'open' && !!document.querySelector('#board .kj-choice:not([disabled])'), null, 20000));
  await press(host);
  ok('ゲストに短い帯が出る', await waitFor(g, () => window.__s.solved[window.__s.solved.findIndex((v) => v !== null)] != null, null, 5000));
  await sleep(200);
  await shot(g, 'room-solved');
  await sleep(4600);
  await press(g);
  const both = await waitFor(host, () => window.__s.q === 0 && window.__s.solved.every((v) => v !== null), null, 4000);
  ok('#41 帯の終わりぎわに押した答えが、ホストにも正解で届く', both, await q(host, () => ({ ph: window.__s.phase, solved: window.__s.solved })));
}
