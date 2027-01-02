// play-shot.mjs 用の操作の JSON を書き出す（2026-12-08。docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、1人と CPU で見られる分）。
// 使い方: node tools/probes/unverified-1208.steps.mjs <書き出すフォルダ> → そのフォルダに次の JSON ができる（まとめて流すのは tools/probes/unverified-1208.mjs）。
//   shio-undo.json  … node tools/play-shot.mjs shio --steps <フォルダ>/shio-undo.json
//     満ち潮の島: 自分の手で潮が上がった瞬間に「待った」を押すと、取り消した点の「+1」が飛ばない（2026-12-01 の Codex の点検の直し。shio.js の data-sio-ply）
//   akari-end.json / akari-give.json … node tools/play-shot.mjs akari --rule hide=true --steps <フォルダ>/akari-end.json（give も同じ）
//     灯りの陣取り（隠し灯り）: 自分の隠し灯りを置き、CPU の隠し灯りを見つけてから、最後まで打つ（end）／参りましたで終える（give）。
//     決着で開く（.ak-lamp.open が足される）のはまだ見つかっていない自分の隠し灯りだけで、見つかった CPU の隠し灯りはもう一度開かない（2026-12-01 の Codex の点検の直し。akari.js）
//   seesaw3 / seesaw5（--rule games=3 / 5）・darts・kioku・suretsu・board-back（reversi）・danmaku-noround … 2026-11-18 の Codex の点検の直し（中身は下の節ごとのコメント）
//   tamebeam-tie（--cpus 3）… 2026-12-08 の Codex の点検の直し（ためてビームの判子。乱数に頼るので、壊す確認 tools/break-plans/unverified-1208.json には入れていない。
//     かわりに、直す前の作りで出るはずの字（ranking の順）が今の字と違う局を見つけるまで続け、その局で今の字が place の順になっていることを見る）
//   shio-ebb-tap.json（--rule ebb=true）… 同じ日の3回目（UI・UX の18回目）。満ち潮の島で「👓 見やすさ」の「2回押して置く」を入れ、自分の番に引き潮を使う。
//     引き潮の帯（.sio-grid.ebb の data-ebb）と水が引く動き（.sio-cell.ebbed）が出た盤のマスが 49 のまま（盤の入れ物に子を足さない）で、次の番に1回押すと薄い石（.tap-ghost）が出て置かれず、2回目で置ける
// 最後の eval が見立てと違えば投げる（headless-shot.js の終了コードが 2 になる）。
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];
if (!dir) { console.error('使い方: node tools/probes/unverified-1208.steps.mjs <書き出すフォルダ>'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const put = (name, steps) => fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(steps, null, 1));
// ページの中で動かす関数を、headless-shot.js の eval の式にする（関数の中から外の変数は見えない。値は arg で JSON にして渡す）
const call = (fn, arg) => `(${fn.toString()})(${arg === undefined ? '' : JSON.stringify(arg)})`;
// eval 1回の待ちの上限は10秒（headless-shot.js の --step-timeout の既定）なので、長い手順は1手ずつの eval に分ける
const turns = (fn, n) => Array.from({ length: n }, (_, i) => ({ eval: call(fn), as: 't' + (i + 1) }));

/* ---------- 満ち潮の島 ---------- */
function shioSetup() {
  window.__plus = [];
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList?.contains('sio-plus')) window.__plus.push(performance.now()); })
    .observe(document.body, { childList: true });
  return 'ok';
}
// 自分の番が来たら（CPU の潮の「+1」が飛び終わるまで待ってから）1手打つ。その手で潮が上がったら、すぐ「待った」を押す
async function shioTurn() {
  if (window.__undoAt) return 'done';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 24; i++) {
    if (document.querySelector('#board .sio-grid button')) {
      await sleep(1800);
      const b = document.querySelector('#board .sio-grid button');
      if (!b) continue;
      b.click();
      await sleep(0);
      if (!document.querySelector('#board .sio-grid.rise')) return 'moved';
      const u = [...document.querySelectorAll('#controls button')].find((x) => x.textContent.trim() === '待った');
      if (!u) return 'no-undo-button';
      const before = document.querySelector('#board').dataset.sioPly;
      u.click();
      window.__undoAt = performance.now();
      await sleep(0);
      return `undo ply ${before} -> ${document.querySelector('#board').dataset.sioPly}`;
    }
    await sleep(250);
  }
  return 'waiting';
}
function shioJudge() {
  const r = { undoAt: window.__undoAt ?? null, plusTotal: window.__plus.length, plusAfterUndo: window.__undoAt ? window.__plus.filter((t) => t > window.__undoAt).length : null };
  if (!r.undoAt || r.plusAfterUndo !== 0) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
put('shio-undo', [{ eval: call(shioSetup), as: 'setup' }, { wait: 2500 }, ...turns(shioTurn, 8), { wait: 2500 }, { shot: 'shio-after-undo' }, { eval: call(shioJudge), as: 'result' }]);

/* ---------- 灯りの陣取り（隠し灯り） ---------- */
function akariSetup(give) {
  window.__give = give;
  window.__opens = [];
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      for (const l of [n, ...n.querySelectorAll('.ak-lamp')]) {
        if (!l.matches('.ak-lamp.open')) continue;
        const cell = l.parentElement;
        window.__opens.push({ t: Date.now(), c: [...cell.parentElement.children].indexOf(cell) });
      }
    }
  }).observe(document.body, { subtree: true, childList: true });
  return 'ok';
}
// 自分の番に1手: 1手目は隠し灯り → CPU の隠し灯りが置かれたら、そのマスを押して見つける（give なら続けて参りました）→ ほかは空いたマスに置く
async function akariTurn() {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const cells = () => [...document.querySelectorAll('#board .ak-grid > *')];
  const btn = (sel, text) => [...document.querySelectorAll(sel)].find((b) => b.textContent.includes(text));
  for (let i = 0; i < 28; i++) {
    if (document.querySelector('.again-box')) { window.__ended = true; return 'end'; }
    if (cells().some((e) => e.getAttribute('aria-label') === '灯りを置く')) {
      await sleep(700);
      // CPU の隠し灯りの場所は画面に出ないので、保存してある手の一覧から読む（全員の端末が手を知っている簡易の隠し方）。隠し灯りの手 = マス + 100（akari.js の HIDE）
      const saved = Object.keys(sessionStorage).map((k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } }).find((d) => d && Array.isArray(d.moves) && d.gameId === 'akari');
      const mv = (saved?.moves ?? []).map((x) => (typeof x === 'number' ? x : x?.m));
      window.__moves = mv;
      if (window.__myHide === undefined) {
        btn('#board button', '隠して置く（1回だけ）').click();
        await sleep(150);
        const t = cells().find((e) => e.getAttribute('aria-label') === '隠し灯りを置く');
        window.__myHide = cells().indexOf(t);
        t.click();
        return 'hid ' + window.__myHide;
      }
      const cpuHide = mv.filter((x) => x >= 100 && x < 200).map((x) => x - 100).find((c) => c !== window.__myHide);
      if (cpuHide !== undefined && window.__found === undefined) {
        window.__found = cpuHide;
        cells()[cpuHide].click();
        if (!window.__give) { await sleep(400); return 'found ' + cpuHide; }
        await sleep(1500);
        btn('#controls button', '参りました').click();
        await sleep(200);
        btn('.leave-pop .invite-actions button', '参りました').click();
        return 'found ' + cpuHide + ' and gave up';
      }
      cells().filter((e) => e.getAttribute('aria-label') === '灯りを置く').at(-1).click();
      return 'put';
    }
    await sleep(250);
  }
  return 'waiting';
}
function akariJudge() {
  const n = (c) => window.__opens.filter((o) => o.c === c).length;
  const r = { myHide: window.__myHide, found: window.__found, moves: (window.__moves ?? []).join(','), opens: window.__opens.map((o) => o.c).join(','), ended: !!window.__ended };
  // 見つかった CPU の灯りが開くのは見つけたときの1回だけ・自分の隠し灯りは決着の1回だけ
  if (!(r.found !== undefined && n(r.found) === 1 && n(r.myHide) === 1 && r.ended)) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
for (const give of [false, true]) {
  put(give ? 'akari-give' : 'akari-end', [{ eval: call(akariSetup, give), as: 'setup' }, { wait: 2500 }, ...turns(akariTurn, 10), { wait: 1500 }, { shot: give ? 'akari-give' : 'akari-end' }, { eval: call(akariJudge), as: 'result' }]);
}

/* ---------- 2026-11-18 の Codex の点検の直し ---------- */
// シーソーにのせる（--rule games=3 / 5）: 番のあるあいだも状態の欄に「1回戦 / 3」（main.js の statusHtml とゲームの turnHead）
function seesawJudge(games) {
  const t = document.querySelector('#status')?.textContent.replace(/\s+/g, ' ').trim() ?? '';
  if (!t.includes(`1回戦 / ${games}`) || !/ターン/.test(t)) throw new Error('NG ' + t);
  return t.slice(0, 60);
}
for (const games of [3, 5]) put('seesaw' + games, [{ wait: 3500 }, { shot: 'seesaw' + games }, { eval: call(seesawJudge, games), as: 'result' }]);

// ダーツ: 残り時間の枠（.dt-head）は投げている間だけ出て、答え合わせ（このラウンド ◯点）では出ない（darts.js）
function dartsShown() {
  return new Promise((done) => {
    const t0 = Date.now();
    const look = () => {
      const text = document.querySelector('#board')?.textContent ?? '';
      if (/このラウンド/.test(text) && !/投げ終えました/.test(text)) done({ shown: true, head: document.querySelectorAll('#board .dt-head').length, cards: document.querySelectorAll('#board .kj-card').length });
      else if (Date.now() - t0 > 9000) done({ shown: false });
      else setTimeout(look, 100);
    };
    look();
  });
}
function dartsJudge() {
  const r = { openHead: window.__openHead, shown: window.__dartsShown };
  if (!(r.openHead === 1 && r.shown?.shown && r.shown.head === 0)) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
put('darts', [
  { waitFor: '#board .dt-head' },
  { eval: "window.__openHead = document.querySelectorAll('#board .dt-head').length", as: 'openHead' },
  { click: '#board canvas' }, { wait: 700 }, { click: '#board canvas' }, { wait: 700 }, { click: '#board canvas' },
  { eval: `${call(dartsShown)}.then((r) => (window.__dartsShown = r))`, as: 'shown' },
  { shot: 'darts-shown' },
  { eval: call(dartsJudge), as: 'result' },
]);

// 記憶リレー: 回数は状態の欄の見出しだけに出て、カードには出ない（kioku.js）
function kiokuJudge() {
  const status = document.querySelector('#status')?.textContent ?? '';
  const board = document.querySelector('#board')?.textContent ?? '';
  const r = { status: status.replace(/\s+/g, ' ').trim().slice(0, 60), boardHasCount: /回目（/.test(board) };
  if (!/1回目（/.test(status) || r.boardHasCount) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
put('kioku', [{ wait: 4500 }, { shot: 'kioku', selector: '#board' }, { eval: call(kiokuJudge), as: 'result' }]);

// 数のきまり当て: 「だれかが正解！」の行は出る前から場所を空けてあり、出ても下の選択肢がずれない（suretsu.js）
function suretsuSetup() {
  window.__sq = {};
  setInterval(() => {
    const c = document.querySelector('.sq-choice');
    if (!c) return;
    const sub = [...document.querySelectorAll('#board .kj-sub')].find((e) => e.textContent.includes('だれかが正解'));
    const top = Math.round(c.getBoundingClientRect().top + scrollY);
    const vis = !!sub && getComputedStyle(sub).visibility === 'visible';
    if (!vis) window.__sq.before = top;
    else if (window.__sq.before !== undefined && window.__sq.after === undefined) window.__sq.after = top;
  }, 30);
  return 'ok';
}
function suretsuWait() {
  return new Promise((done) => { const t0 = Date.now(); const look = () => (window.__sq.after !== undefined || Date.now() - t0 > 9000 ? done(JSON.stringify(window.__sq)) : setTimeout(look, 100)); look(); });
}
function suretsuJudge() {
  const r = window.__sq;
  if (r.before === undefined || r.after === undefined || r.before !== r.after) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
// CPU がまちがえて正解の出ない問題もあるので、9秒ずつ7回（約1分）まで待つ
put('suretsu', [{ eval: call(suretsuSetup), as: 'setup' }, ...Array.from({ length: 7 }, (_, i) => ({ eval: call(suretsuWait), as: 'w' + (i + 1) })), { shot: 'suretsu' }, { eval: call(suretsuJudge), as: 'result' }]);

// 自分の番が来たら盤へ戻る（main.js の backToBoard）: 名前の小窓（.profile-pop）を開いている間は戻らない。リバーシで CPU と打つ。
// 1手目は小窓なし（戻ることを見る）、2手目は自分の名前の札を開いておく。ページの下に高い余白を足して、下まで送ると盤が見えなくなるようにする
async function boardTurn(withPop) {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!document.getElementById('probe-spacer')) {
    const sp = document.createElement('div');
    sp.id = 'probe-spacer';
    sp.style.height = '2400px';
    document.body.append(sp);
  }
  for (let i = 0; i < 24 && !document.querySelector('#board .rv-cell.playable'); i++) await sleep(250);
  await sleep(800);
  const cell = document.querySelector('#board .rv-cell.playable');
  if (!cell) return { err: 'no turn' };
  cell.click();
  await sleep(0);
  window.scrollTo(0, document.documentElement.scrollHeight);
  const y0 = Math.round(scrollY);
  if (withPop) document.querySelector('.turn-card.mine')?.click();
  const pop = !!document.querySelector('.profile-pop');
  for (let i = 0; i < 24 && !document.querySelector('#board .rv-cell.playable'); i++) await sleep(250);
  const turned = !!document.querySelector('#board .rv-cell.playable');
  await sleep(1500);
  const r = { y0, y1: Math.round(scrollY), pop, turned };
  document.querySelector('.profile-pop') && document.body.click();
  window.scrollTo(0, 0);
  return r;
}
function boardJudge(a, b) {
  // a: 小窓なしで盤へ戻った / b: 小窓を開いていた間は戻らなかった（どちらも番が来たこと）
  if (!(a.turned && a.y1 < a.y0 && b.turned && b.pop && b.y1 === b.y0)) throw new Error('NG ' + JSON.stringify({ a, b }));
  return { a, b };
}
put('board-back', [
  { wait: 2500 },
  { eval: `${call(boardTurn, false)}.then((r) => (window.__a = r))`, as: 'a' },
  { eval: `${call(boardTurn, true)}.then((r) => (window.__b = r))`, as: 'b' },
  { eval: `(${boardJudge.toString()})(window.__a, window.__b)`, as: 'result' },
]);

// 弾幕回避: roundRect の無い古いブラウザ（iOS 15 以前の Safari など）を、roundRect を消して真似る。消したあとも止まらずに描き続ける（danmaku.js の字の下地）
function noRoundSetup() {
  window.__errs = [];
  addEventListener('error', (e) => window.__errs.push(String(e.message)));
  delete CanvasRenderingContext2D.prototype.roundRect;
  return typeof CanvasRenderingContext2D.prototype.roundRect;
}
function canvasFrames() {
  return new Promise((done) => {
    const c = document.querySelector('#board canvas');
    const a = c?.toDataURL();
    setTimeout(() => done({ changed: !!c && document.querySelector('#board canvas')?.toDataURL() !== a, errs: window.__errs }), 1500);
  });
}
function framesJudge(r) {
  if (!r.changed || r.errs.length) throw new Error('NG ' + JSON.stringify(r));
  return r;
}
/* ---------- 2026-12-08 の Codex の点検の直し ---------- */
// ためてビーム（--cpus 3。自分と CPU 4人の5人になる）:勝った人がいる対局で、自分と同じ回にやられた人がいるとき、自分の判子が並びの順（ranking）でなく
// 席ごとの順位（place）で「◯位」になる（main.js の stampOf）。CPU の手は乱数なので、そうなる局が出るまで「もう一回」で続ける（いつもビームを撃って、やられやすくする）。
// 局面は保存してある手の一覧から tamebeam.js で当て直して、place と ranking を読む。直す前の作り（ranking の順）だと違う字になる局を「見分けられた局」と数える
async function beamStep() {
  if (window.__tb?.hit || window.__tb?.bad) return 'done';
  window.__tb ??= { games: 0, ties: [], seen: '' };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const T = window.__tb;
  if (!T.stamps) {
    // 判子（.end-stamp）は決着のあと少し遅れて 1.7秒だけ出る（main.js の endStamp）ので、足されたときの字を覚えておく
    T.stamps = [];
    // 判子は包み（.fx-clip。main.js の showFx）ごと body に足されるので、足された物の中も探す
    new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) { const e = n.nodeType === 1 && (n.matches('.end-stamp') ? n : n.querySelector('.end-stamp')); if (e) T.stamps.push({ t: Date.now(), text: e.textContent.trim() }); } })
      .observe(document.body, { subtree: true, childList: true });
  }
  for (let i = 0; i < 30; i++) {
    const again = document.querySelector('.again-box');
    if (again) {
      await sleep(1800);
      const saved = Object.values(sessionStorage).map((v) => { try { return JSON.parse(v); } catch { return null; } }).find((d) => d && d.gameId === 'tamebeam' && Array.isArray(d.moves));
      const key = `${saved.round}:${saved.seed}`;
      if (T.seen !== key) {
        T.seen = key;
        T.games++;
        const g = (await import('/js/games/tamebeam.js')).default;
        const rules = Object.fromEntries(g.settings.map((x) => { const v = saved.rules?.tamebeam?.[x.key]; const ok = x.choices ? x.choices.some(([c]) => c === v) : typeof v === 'boolean'; return [x.key, ok ? v : x.def]; }));
        let s = g.init(saved.order.length, saved.seed, { rules, prev: saved.prev ?? null, cpus: saved.order.map((id, k) => (/^cpu/.test(id) ? k : -1)).filter((k) => k >= 0) });
        for (const m of saved.moves) { const t = g.apply(s, m); if (t) s = t; }
        const res = g.result(s);
        const me = saved.order.indexOf(saved.myId);
        let st = null;
        for (let k = 0; k < 25 && !(st = T.stamps.filter((x) => x.t > (T.from ?? 0)).at(-1)); k++) await sleep(200);
        T.from = Date.now();
        const stamp = st?.text ?? '';
        const tied = res && !res.draw && res.place.filter((v) => v === res.place[me]).length > 1 && res.place[me] > 1;
        if (tied) {
          const want = `${res.place[me]}位`;
          const old = `${res.ranking.indexOf(me) + 1}位`;
          T.ties.push({ stamp, want, old, place: res.place.join(','), ranking: res.ranking.join(','), me });
          if (stamp !== want) { T.bad = true; return 'NG'; }
          if (old !== want) { T.hit = true; return 'found'; }
        }
      }
      document.querySelector('.again-ok')?.click();
      await sleep(600);
      return 'again ' + T.games;
    }
    const choices = [...document.querySelectorAll('#board .tb-choice:not(:disabled)')];
    if (choices.length) {
      await sleep(200);
      const beam = choices.find((b) => /ビーム/.test(b.textContent) && !/大ビーム/.test(b.textContent));
      if (beam) {
        beam.click();
        await sleep(100);
        const foes = [...document.querySelectorAll('#board .tb-choice')].filter((b) => !/やめる/.test(b.textContent));
        foes[Math.floor(Math.random() * foes.length)]?.click();
      } else choices.find((b) => /ため/.test(b.textContent))?.click();
      return 'acted';
    }
    await sleep(250);
  }
  return 'waiting';
}
function beamJudge() {
  const T = window.__tb ?? {};
  if (T.bad || !T.hit) throw new Error('NG ' + JSON.stringify(T));
  return T;
}
put('tamebeam-tie', [{ wait: 2500 }, ...Array.from({ length: 420 }, (_, i) => ({ eval: call(beamStep), as: 's' + (i + 1) })), { shot: 'tamebeam-tie' }, { eval: call(beamJudge), as: 'result' }]);

put('danmaku-noround', [
  { eval: call(noRoundSetup), as: 'setup' },
  { wait: 5000 },
  { eval: `${call(canvasFrames)}.then((r) => (window.__f = r))`, as: 'frames' },
  { shot: 'danmaku-noround' },
  { eval: `(${framesJudge.toString()})(window.__f)`, as: 'result' },
]);

/* ---------- 同じ日の3回目: 満ち潮の島の引き潮のあとも「2回押して置く」の薄い石が出る ---------- */
// 自分の番が来るのを待つ関数をページに置く（CPU の潮の動きが終わるまで 1.8秒待つ）。盤の中の押せるマスがあれば自分の番。
// eval の関数は1つずつ字にして渡すので、ほかの関数からは window に置いた物を呼ぶ（読み込み直したあとに置く）
function shioWaitSetup() {
  window.__shioWait = async (sleep) => {
    for (let i = 0; i < 24; i++) {
      if (document.querySelector('#board .sio-grid button')) { await sleep(1800); if (document.querySelector('#board .sio-grid button')) return true; }
      await sleep(250);
    }
    return false;
  };
  return 'ok';
}
// 自分の番ごとに: 引き潮が使えれば使う（2回押して置くなので2回押す）。使えなければ石を置く（2回押す）。
// 引き潮は周の最初の手（2人なので手の数が偶数）で使う（周の最後の手だと潮も上がり、水が引く動き（.ebbed）を出さないため。shio.js の ebbAt）
async function shioToEbb() {
  const T = (window.__se ??= { ebb: null });
  if (T.ebb) return 'done';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ply = () => Number(document.querySelector('#board')?.dataset.sioPly);
  if (!(await window.__shioWait(sleep))) return 'waiting';
  const ebbBtn = () => [...document.querySelectorAll('#board .sio-bar button')].find((b) => b.textContent.includes('引き潮') && !b.disabled); // 使えない間も、押せない形で出ている（2027-01-02）
  const p0 = ply();
  if (ebbBtn() && p0 % 2 === 0) {
    ebbBtn().click();
    await sleep(80);
    if (ply() === p0) { ebbBtn()?.click(); await sleep(60); }
    const g = document.querySelector('#board .sio-grid');
    T.ebb = { p0, p1: ply(), cls: g?.className ?? '', band: g?.dataset.ebb ?? null, kids: g?.children.length, cells: g?.querySelectorAll('.sio-cell').length, ebbed: g?.querySelectorAll('.sio-cell.ebbed').length };
    return 'ebb';
  }
  const i0 = [...document.querySelector('#board .sio-grid').children].findIndex((c) => c.tagName === 'BUTTON');
  document.querySelector('#board .sio-grid').children[i0].click();
  await sleep(120);
  document.querySelector('#board .sio-grid').children[i0]?.click();
  await sleep(120);
  return `put ${p0} -> ${ply()}`;
}
// 引き潮のあとの自分の番に、石を置くマスを1回だけ押す（押したあとを撮る）
async function shioTapOnce() {
  const T = window.__se ?? {};
  if (!T.ebb || T.tap1) return 'done';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ply = () => Number(document.querySelector('#board')?.dataset.sioPly);
  // 次の自分の番（周ごとに先手が入れ替わるので、引き潮が周の最後の手ならすぐ自分の番が続く。潮の動きが終わるまで 1.8秒待つ）
  if (!(await window.__shioWait(sleep))) return 'waiting';
  const grid = () => document.querySelector('#board .sio-grid');
  // 押せるマスのうちいちばん高いマスを押す（その手で潮が上がって沈むマスは、置いた石がすぐ流されるので、薄い石でなく枠 .tap-ghost-ring だけを出す作り）
  const hOf = (c) => Number(c.querySelector('.sio-h')?.textContent ?? 0);
  const cells = [...grid().children];
  const i0 = cells.reduce((best, c, i) => (c.tagName === 'BUTTON' && (best < 0 || hOf(c) > hOf(cells[best])) ? i : best), -1);
  const p0 = ply();
  grid().children[i0].click();
  await sleep(150);
  const c1 = grid().children[i0];
  // 薄い石は、押したマスの空の石の入れ物（.sio-slot）に写される（main.js の ghostOne）
  T.tap1 = { i: i0, p0, placed: ply() !== p0, ghost: !!c1?.querySelector('.sio-slot.tap-ghost .sio-stone'), stone: !!c1?.querySelector('.sio-stone'), ghosts: document.querySelectorAll('#board .tap-ghost').length,
    hint: !!document.querySelector('#status .tap-hint.on'), kids: grid().children.length }; // .on = 1回目のあとの「同じ所をもう一度押すと置きます」（2026-12-09 から行は押す前からある）
  return 'tapped';
}
async function shioTapTwice() {
  const T = window.__se ?? {};
  if (!T.tap1 || T.tap2) return 'done';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ply = () => Number(document.querySelector('#board')?.dataset.sioPly);
  document.querySelector('#board .sio-grid').children[T.tap1.i]?.click();
  await sleep(150);
  T.tap2 = { placed: ply() === T.tap1.p0 + 1, ghosts: document.querySelectorAll('#board .tap-ghost').length, stone: !!document.querySelector('#board .sio-grid').children[T.tap1.i]?.querySelector('.sio-stone') };
  return 'placed';
}
function shioEbbJudge() {
  const T = window.__se ?? {};
  const e = T.ebb, a = T.tap1, b = T.tap2;
  const ok = !!e && e.p1 === e.p0 + 1 && /(^| )ebb( |$)/.test(e.cls) && !/(^| )rise( |$)/.test(e.cls) && e.ebbed > 0 && /引き潮/.test(e.band ?? '') && e.kids === 49 && e.cells === 49
    && !!a && !a.placed && a.ghost && a.stone && a.ghosts === 1 && a.hint && a.kids === 49 && !!b && b.placed && b.ghosts === 0 && b.stone;
  if (!ok) throw new Error('NG ' + JSON.stringify(T));
  return T;
}
put('shio-ebb-tap', [
  { eval: "localStorage.setItem('bg-view', JSON.stringify({ twoTap: true })); location.reload(); 1", as: 'reload' },
  { wait: 5000 },
  { eval: call(shioWaitSetup), as: 'wait-setup' },
  ...Array.from({ length: 10 }, (_, i) => ({ eval: call(shioToEbb), as: 'e' + (i + 1) })),
  { shot: 'shio-ebb-band' },
  ...Array.from({ length: 4 }, (_, i) => ({ eval: call(shioTapOnce), as: 'a' + (i + 1) })),
  { shot: 'shio-tap-ghost' },
  { eval: call(shioTapTwice), as: 'b' },
  { shot: 'shio-placed' },
  { eval: call(shioEbbJudge), as: 'result' },
]);
