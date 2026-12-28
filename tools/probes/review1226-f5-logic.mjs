// 2026-12-26 の見直しの直し（盤と札の組）の確かめ（node tools/probes/review1226-f5-logic.mjs。画面なし）。
//   仮の画面と仮の時計（tenken1224-i-dom.mjs）で、本物の main.js と本物のゲームを動かす。1行ずつ OK / NG を出し、NG があれば終了コード 1。
//   自分はゲスト（人だけの部屋）で、手の一覧を差し替えて描かせる。引数に下の T の名前を付けると、それだけを流す。
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { El, clock, advance, fire, stat, $, $$, tick, boot, openRoom } from './tenken1224-i-dom.mjs';
globalThis.Option ??= class extends El { constructor(t, v) { super('option'); this.textContent = t; this.value = v; } }; // 「👀 見る画面」の選択肢

const only = process.argv.slice(2);
let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${more}`}`); };
let x0 = 11;
Math.random = () => { x0 = (x0 + 0x6d2b79f5) >>> 0; let t = Math.imul(x0 ^ (x0 >>> 15), 1 | x0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// 鳴らした効果音の名前と時刻を覚える（読み込むときに1行足すだけで、ファイルは変えない）
const played = globalThis.__f5played = [];
registerHooks({ load(url, ctx, next) {
  if (!url.startsWith('file:') || !url.split('?')[0].endsWith('/app/js/sound.js')) return next(url, ctx);
  const src = fs.readFileSync(fileURLToPath(url), 'utf8');
  const out = src.replace('export function play(name, vol = 1) {', (m) => m + ' globalThis.__f5played.push([name, performance.now()]);');
  if (out === src) throw new Error('sound.js の play が見つからない');
  return { format: 'module', source: out, shortCircuit: true };
} });

const D = await boot();
const S = await openRoom(D, 'yubisuma', { cpus: 2 });
const ME = S.myId;
const rulesOf = (id, over = {}) => ({ ...Object.fromEntries((D.GAMES[id].settings ?? []).map((x) => [x.key, x.def])), ...over });
const NAMES = { h1: 'あおい', h2: 'いつき', h3: 'うみ', h9: 'えま' };
let round = 7000;
// 対局を1つ置いて描く。order: 席の並び（自分は ME）
function put(id, { order = [ME, 'h1', 'h2'], rules = {}, seed = 5, moves = [], watch = null, host = false } = {}) { // host = 自分が部屋を作った人（ほかは CPU。本物の予約で打たせる）
  Object.assign(S, { gameId: id, isHost: host, cpuKeys: {}, cpuToks: [], members: host ? [ME] : ['h9', 'h1', 'h2', 'h3', ME], names: { ...S.names, ...NAMES, [ME]: 'ぼく' }, order, pick: order.slice(), moves: moves.slice(), seed,
    round: round += 1, shownKey: null, lobbyView: false, review: null, watchId: watch, away: [], undo: 0 });
  S.rules = { ...S.rules, [id]: rulesOf(id, rules) };
  D.render();
}
const go = async (ms, by = 50) => { for (let t = 0; t < ms; t += by) { advance(Math.min(by, ms - t), { frames: true }); await null; } }; // 時計を進める（描き替えも回す）
const show = (moves) => { S.moves = moves.slice(); D.render(); };
const cur = () => D.replay(S);
const vis = (e) => { for (let x = e; x?.style; x = x.parentElement) if (x.style.visibility === 'hidden' || x.hidden) return false; return true; };
const txt = (sel) => $$(sel).filter(vis).map((e) => e.textContent.trim()).join('｜');
const btn = (re, sel = '#board button') => $$(sel).find((b) => re.test(b.textContent.trim()));
const press = (b) => { fire(b, 'pointerdown', { pointerType: 'touch' }); fire(b, 'pointerup', { pointerType: 'touch' }); fire(b, 'click'); };
const sounds = (from) => played.filter(([, at]) => at >= from).map(([n, at]) => [n, Math.round(at - from)]);

const T = {
  // 指スマ: 当てて抜けた人の文・状態の欄・当たりの音は、親指を数え終わってから
  async yubisuma() {
    const g = D.GAMES.yubisuma;
    // 親の席0が最後の1手で当てて抜ける（ほかの人は残る）所まで。back = 後ろの席から選び、席0が開く
    const upto = (ups, call, back = false) => {
      let s = g.init(ups.length, 5, { rules: rulesOf('yubisuma') });
      const mv = [], seats = ups.map((_, p) => p);
      if (back) seats.reverse();
      const add = (m) => { const x = g.apply(s, m); if (!x) throw new Error(JSON.stringify(m)); s = x; mv.push(m); };
      const all = (f) => { const r = s.round, par = s.parent; for (const p of seats) if (g.canAct(s, p)) add({ t: 'pick', p, r, ...f(p, par) }); };
      while (s.hands[0] > 1 || s.parent !== 0) all((p, par) => ({ up: p === 0 && par === 0 ? 1 : 0, ...(p === par ? { call: p === 0 ? 1 : 3 } : {}) }));
      all((p) => ({ up: ups[p], ...(p === 0 ? { call } : {}) }));
      return mv;
    };
    const mine = /^抜けました！/, other = /^あおいは抜けました$/;
    const main = () => $('#status .status-main').textContent;
    const rings = (from) => sounds(from).filter(([n]) => n === 'correct' || n === 'question');
    const cases = [['抜けた本人', [ME, 'h1', 'h2'], null, mine], ['その席を見ている観戦の人', ['h1', 'h2', 'h3'], 'h1', other], ['みんなの画面を見ている観戦の人', ['h1', 'h2', 'h3'], null, null]];
    for (const [who, order, watch, note] of cases) {
      const mv = upto([1, 1, 1], 3);
      const noted = () => !!note && txt('#board p.cc-log').split('｜').some((x) => note.test(x));
      put('yubisuma', { order, watch, moves: mv.slice(0, -1) });
      await go(6000, 100);
      const t0 = clock.t;
      show(mv);
      const first = `${noted()}|${main()}`;
      const at = { band: null, note: null, stat: null };
      for (let t = 0; t <= 4000; t += 20) {
        if (at.band === null && /当たり！/.test(txt('#board .ys-last'))) at.band = clock.t - t0;
        if (at.note === null && noted()) at.note = clock.t - t0;
        if (at.stat === null && /0\/2人/.test(main())) at.stat = clock.t - t0;
        if (t === 500 || t === 900) D.render(); // ほかの知らせでの描き直し
        await go(20, 20);
      }
      const near = (x) => at.band > 900 && x !== null && Math.abs(x - at.band) <= 20;
      if (note) ok(`指スマ: 「抜けました」は数え終わってから（${who}）`, near(at.note), JSON.stringify(at));
      ok(`指スマ: 状態の欄の人数も数え終わるまで抜ける前のまま（${who}）`, near(at.stat) && /\/3人/.test(first), JSON.stringify(at) + first);
      const snd = rings(t0);
      ok(`指スマ: 当たりの音は数え終わってから1回（${who}）`, snd.length === 1 && snd[0][0] === 'correct' && near(snd[0][1]), JSON.stringify([snd, at]));
      D.render(); await go(100, 20);
      ok(`指スマ: あとの描き直しでも文が残る（${who}）`, (!note || noted()) && /みんなが親指の本数を選んでいます（0\/2人/.test(main()), `${txt('#board p.cc-log')} ${main()}`);
    }
    { // だれも上げなかった回は、数える指が無いのでその場で出す
      const mv = upto([0, 0, 0], 0);
      put('yubisuma', { moves: mv.slice(0, -1) }); await go(6000, 100);
      const t0 = clock.t;
      show(mv); await go(20, 20);
      ok('指スマ: 0本で当てた回は、文も音もその場で出る', mine.test(txt('#board p.cc-log')) && /0\/2人/.test($('#status .status-main').textContent) && sounds(t0).some(([n, x]) => n === 'correct' && x <= 20), `${txt('#board p.cc-log')} ${JSON.stringify(sounds(t0))}`);
      await go(3000, 50);
      ok('指スマ: 0本で当てた回の音は1回だけ', sounds(t0).filter(([n]) => n === 'correct').length === 1, JSON.stringify(sounds(t0)));
    }
    { // 数え終わる前に次の回が開いたら（みんなが速く選んだとき）、開いたときに鳴らす
      const mv = upto([1, 1, 1], 3);
      put('yubisuma', { moves: mv.slice(0, -1) }); await go(6000, 100);
      show(mv); await go(300, 50);
      let s = cur(); const next = [];
      for (const p of [1, 2]) { const m = { t: 'pick', p, r: s.round, up: 1, ...(p === s.parent ? { call: 3 } : {}) }; next.push(m); s = g.apply(s, m); }
      const t0 = clock.t;
      show([...mv, ...next]); await go(4000, 50);
      const snd = rings(t0);
      ok('指スマ: 数え終わる前に次の回が開いたら、開いたときに1回鳴らす', snd.length === 1 && snd[0][0] === 'question' && snd[0][1] <= 20, JSON.stringify(snd));
    }
    for (const ups of [[1, 0, 0], [1, 2, 2, 2]]) { // 自分と CPU だけの部屋で自分が抜ける。親が抜けた回のあとだけ CPU が待ち、そのほかの CPU だけの回は今までどおり1秒で進む
      x0 = 1; // 乱数をここで決め直す（起動のときに使う数はゲームの本数で変わり、CPU だけの回が見たい数に届かないことがあった。2026-12-28）
      const n = ups.length, who = `CPU ${n - 1}体`, mv = upto(ups, ups.reduce((a, b) => a + b, 0), true);
      put('yubisuma', { host: true, order: [ME, 'cpu1', 'cpu2', 'cpu3'].slice(0, n), moves: mv.slice(0, -1) }); await go(6000, 100);
      const t0 = clock.t;
      show(mv);
      const open = [{ at: 0, L: cur().last }]; // 開いた回の時刻と中身
      let band = null, len = S.moves.length, over = false;
      for (let t = 0; t < 7000 && !over; t += 20) {
        if (band === null && /あなたは両手とも下ろして抜けた！$/.test($('#board .ys-last').textContent)) band = clock.t - t0;
        if (S.moves.length !== len) {
          len = S.moves.length;
          const s = cur(); over = !!g.result(s);
          if (!over && s.round !== open.at(-1).L.round + 1) open.push({ at: clock.t - t0, L: s.last }); // 決着の回は勝ち負けの音が鳴るので見ない
        }
        await go(20, 20);
      }
      const end = clock.t - t0;
      const heard = open.map((x, k) => rings(t0).filter(([, at]) => at > x.at - 20 && at <= (open[k + 1]?.at ?? end) - 20));
      ok(`指スマ: 自分が抜けた回は、数え終わって「当たり！」と音が出てから次の回（${who}）`, band > 1100 && heard[0].length === 1 && heard[0][0][0] === 'correct' && Math.abs(heard[0][0][1] - band) <= 20 && open[1]?.at >= band + 500 && open[1].at <= band + 700, JSON.stringify({ band, heard: heard[0], next: open[1]?.at }));
      const rest = open.slice(1, -1).map((x, k) => ({ hit: x.L.hit, out: x.L.out, wait: open[k + 2].at - x.at, heard: heard[k + 1].map(([s, at]) => [s, at - x.at]) }));
      ok(`指スマ: CPU だけの回は1秒で進み、音は開いたときに1回ずつ（${who}）`, rest.filter((x) => !x.out).length >= 2 && rest.every((x) => x.heard.length === 1 && x.heard[0][0] === (x.hit ? 'correct' : 'question') && (x.out || (x.heard[0][1] <= 0 && Math.abs(x.wait - 1000) <= 40))), JSON.stringify(rest));
    }
    for (const at of [300, 1480]) { // 本数を選んだだけの描き直し（main.js は描かない）。1480 は、数え終わり（1470）と次に数を進める時（1520）の間
      const mv = upto([1, 1, 1], 3);
      put('yubisuma', { order: ['h1', ME, 'h2'], moves: mv.slice(0, -1) }); await go(6000, 100);
      show(mv); await go(at, 20);
      const was = main();
      press($$('#board .ys-choice')[1]); await go(3000, 50);
      ok(`指スマ: 数え上げの間に本数を選んでも、数え終わったら今の人数に戻る（${at}ms）`, /（0\/3人/.test(was) && !!$('#board .ys-choice.on') && /（0\/2人/.test(main()), `${was} → ${main()}`);
    }
    { // 裏のタブ（タイマーが1秒ごとにそろう）でも、当たりの音は1回鳴る
      const real = globalThis.setTimeout, got = [];
      for (const off of [0, 600, 900]) {
        const mv = upto([1, 1, 1], 3);
        put('yubisuma', { order: ['h1', ME, 'h2'], moves: mv.slice(0, -1) }); await go(6000, 100);
        await go(1000 - (clock.t % 1000) + off, 50);
        globalThis.setTimeout = (f, ms = 0, ...a) => real(f, Math.ceil((clock.t + ms) / 1000) * 1000 - clock.t, ...a);
        const t0 = clock.t;
        show(mv); await go(3500, 50);
        globalThis.setTimeout = real;
        got.push(rings(t0));
      }
      ok('指スマ: 裏のタブ（タイマーが1秒ごと）でも、当たりの音が1回鳴る', got.every((x) => x.length === 1 && x[0][0] === 'correct'), JSON.stringify(got));
    }
    { // 数え上げの途中で待合室へ行き、数え終わってから長くたって戻ったときは、過ぎた音を鳴らさない
      const mv = upto([1, 1, 1], 3);
      put('yubisuma', { order: ['h1', ME, 'h2'], moves: mv.slice(0, -1) }); await go(6000, 100);
      const t0 = clock.t;
      show(mv); await go(400, 20);
      press(btn(/待合室へ$/, '#controls button'));
      const yes = $$('button').find((b) => b.textContent.trim() === '待合室へ'); if (yes) press(yes);
      await go(5000, 100);
      const away = !$('#board .ys-last');
      press(btn(/対局の画面に戻る/, 'button')); await go(2000, 50); // 時計をもらうまで1.5秒待ってから盤が出る
      ok('指スマ: 待合室から遅れて戻った人に、過ぎた当たりの音を鳴らさない', away && !!$('#board .ys-last') && !rings(t0).length && /（0\/2人/.test(main()), JSON.stringify([away, rings(t0), main()]));
    }
  },

  // 抜けた人（と観戦の人・もう選んだ人）の状態の欄に「選んでください」と出さない。まだの人の文は変わらない
  async told() {
    const pn = (p) => `<b>人${p + 1}</b>`;
    const say = (id, n, edit, me) => { const g = D.GAMES[id]; const s = g.init(n, 5, { rules: rulesOf(id), prev: null, cpus: [] }); return g.phaseText(edit(s, g), me, pn); };
    const lose = (k) => (s) => ({ ...s, [k]: s[k].map((v, p) => (p ? v : typeof v === 'boolean' ? false : 0)) });
    const rows = [
      ['指スマ', 'yubisuma', 3, lose('hands'), /みんなが親指の本数を選んでいます/, /。親指の本数を選んでください/],
      ['ためてビーム', 'tamebeam', 3, lose('life'), /みんなが技を選んでいます/, /。技を選んでください/],
      ['スピード', 'speed', 3, (s) => ({ ...s, decks: s.decks.map(() => []), fields: s.fields.map(() => []), place: [1, null, null] }), /「スピード！」を待っています/, /「スピード！」を押してください/],
      ['記憶リレー（光る間）', 'kioku', 3, (s) => lose('lives')({ ...s, phase: 'show' }), /みんなが光る順番を覚えています/, /光る順番を覚えて！/],
      ['記憶リレー（押す間）', 'kioku', 3, (s) => lose('lives')({ ...s, phase: 'input' }), /みんなが同じ順番で押しています/, /同じ順番で押して！/],
      ['打ち上げ花火（もう選んだ人）', 'hanabi', 3, (s, g) => g.apply(s, { t: 'pick', p: 0, r: s.round, k: 0 }), /みんなが花火の形を選んでいます/, /花火の形を選んでください/],
      ['人狼の昼', 'jinro', 5, (s) => lose('alive')({ ...s, phase: 'day' }), /みんなが文字で話し合っています/, /文字で話し合って、人狼を探しましょう/],
    ];
    for (const [name, id, n, edit, out, yet] of rows) {
      const got = [0, 1, -1].map((me) => say(id, n, edit, me));
      ok(`状態の欄: 抜けた人に「選んでください」と出さない（${name}）`, out.test(got[0]) && !yet.test(got[0]), got[0]);
      ok(`状態の欄: まだの人と観戦の人の文は今までどおり（${name}）`, yet.test(got[1]) && out.test(got[2]), got.slice(1).join(' ／ '));
    }
  },

  // 見出しの文は1つの部品にまとめる（見出しは横並びなので、直の字だと CPU の顔の絵と文が分かれて並ぶ）
  async heads() {
    const look = (name, want) => {
      const hs = $$('#board .cc-hand-head').filter((h) => want.test(h.textContent));
      const loose = hs.flatMap((h) => h.childNodes.filter((c) => c.nodeType === 3 && c.data.trim()).map((c) => c.data));
      ok(`見出し: 文が1つの部品に入っている（${name}）`, hs.length === 1 && !loose.length && want.test(hs[0].children[0]?.textContent), `${hs.length} ${loose} ${$$('#board .cc-hand-head').map((h) => h.textContent)}`);
    };
    put('seri');
    look('せりあい・選ぶ人', /^出す数字の札を選ぶ/);
    put('seri', { order: ['h1', 'h2', 'h3'], watch: 'h2' });
    look('せりあい・観戦で選んだ、まだの人', /^いつきは 札を選んでいます…$/);
    put('seri', { order: ['h1', 'h2', 'h3'], watch: 'h2', moves: [{ t: 'bid', p: 1, r: cur().round, v: cur().hands[1][0] }] });
    look('せりあい・観戦で選んだ、出した人', /^いつきは \S+ を出しました。ほかの人を待っています…$/);
    const own = { secret: 'own', mode: 'race' }, set = [{ t: 'secret', p: 0, g: '1234' }, { t: 'secret', p: 1, g: '5678' }];
    put('hitblow', { order: [ME, 'h1'], rules: own, moves: set });
    look('ヒット＆ブロー・自分の答え', /^あなたの答え（あおいが当てます）/);
    look('ヒット＆ブロー・自分の予想', /^あなたの予想/);
    put('hitblow', { order: ['h1', 'h2'], watch: 'h1', rules: own, moves: set });
    look('ヒット＆ブロー・観戦で選んだ人の予想', /^あおいの予想/);
    put('colors');
    look('いろあわせ・自分の手札', /^あなたの手札（\d+枚）/);
    put('colors', { rules: { match: D.GAMES.colors.settings.find((x) => x.key === 'match').choices.at(-1)[0] } });
    look('いろあわせ・点数で勝負', /^あなたの手札（\d+枚）.*／あなたの点 0点/);
  },

  // 状態の欄の数を前の数のまま待たせるのは、盤で数え上げ（「+1」）を見せるときだけ。待合室にいる間に決着して戻った人には、待たせずに今の数を出す
  async roll() {
    // 傾ける盤は、4つ並びができずに盤が埋まる対局（最後の手で3つ並びの数が変わる）
    const full = [24, 0, 4, 15, 3, 21, 18, 19, 1, 22, 16, 20, 7, 2, 10, 12, 14, 6, 23, 8, 11, 13, 17, 5, 9];
    for (const [id, pre, fixed] of [['akari', 'ak'], ['kousen', 'ksn'], ['katamuki', 'ktm', full], ['shio', 'sio']]) {
      const g = D.GAMES[id], rules = rulesOf(id), sel = `#status [data-roll^="${pre}"]`;
      const nums = () => $$(sel).map((e) => e.firstChild?.data ?? '').join('/'), want = () => $$(sel).map((e) => e.dataset.v).join('/');
      const inOf = (s) => (g.info(s).match(new RegExp(`data-roll="${pre}\\d" data-v="\\d+"`, 'g')) ?? []).join();
      let mv = null, seed = 5;
      for (; !mv; seed++) {
        let s = g.init({ rules, seed }), was = s; const list = [];
        while (!g.result(s)) { const m = fixed ? fixed[list.length] : g.cpu(s, g.turn(s), rules); was = s; list.push(m); s = g.apply(s, m); }
        if (inOf(was) !== inOf(s)) mv = list;
      }
      const op = { order: [ME, 'h1'], seed: seed - 1, moves: mv.slice(0, -1) };
      put(id, op); await go(4000, 100);
      const before = nums();
      show(mv);
      const t0 = clock.t, after = want(), wait = Number($(sel).dataset.rollWait ?? 0), end = Number($('#board [data-end-hold]')?.dataset.endHold ?? 0);
      let up = null;
      for (let t = 0; t < 9000 && up === null; t += 20) { if (nums() === after) up = clock.t - t0; else if (t === 200) D.render(); await go(20, 20); }
      ok(`${g.name}: 決着の手では、盤で数え終わるまで状態の欄の数を待たせる`, before !== after && wait > 500 && wait <= end && up > wait && up <= wait + 600, JSON.stringify({ before, after, wait, end, up }));
      put(id, op); await go(4000, 100);
      press(btn(/待合室へ$/, '#controls button'));
      const yes = $$('button').find((b) => b.textContent.trim() === '待合室へ'); if (yes) press(yes);
      await go(200, 50);
      const away = !$(sel);
      show(mv); await go(4000, 100);
      press(btn(/対局の画面に戻る/, 'button'));
      const t1 = clock.t; let back = null;
      for (let t = 0; t < 9000 && back === null; t += 20) { if ($(sel) && nums() === after) back = clock.t - t1; else await go(20, 20); }
      ok(`${g.name}: 待合室にいる間に決着したら、戻った人には今の数をすぐ出す`, away && back !== null && back <= 600, JSON.stringify({ away, back }));
    }
  },

  // 海戦ゲーム: 選びかけ（ソナー・サルボ・船を動かす）は、始め直した対局の同じ手番に残らない
  async kaisen() {
    const g = D.GAMES.kaisen;
    const title = () => `${$$('#board .ks-title').map((e) => e.textContent.trim()).join('｜')}｜${$$('#board .cc-actions button, #board .btn').map((b) => b.textContent.trim()).join('｜')}`;
    for (const [name, key, pick] of [
      ['ソナー', 'sonar', () => press(btn(/ソナーを使う/))],
      ['サルボ', 'salvo', () => { for (const i of [3, 17]) press($$('#board button.ks-cell')[i]); }],
      ['船を動かす', 'move', () => press(btn(/船を動かす/))],
    ]) {
      const rules = { [key]: 'on' }, full = rulesOf('kaisen', rules);
      let s = g.init({ rules: full, seed: 5 }); const mv = [];
      while (s.phase === 'place') { const m = g.cpu(s, g.turn(s), full); mv.push(m); s = g.apply(s, m); }
      const op = { order: s.turn === 0 ? [ME, 'h1'] : ['h1', ME], rules, moves: mv };
      put('kaisen', op); await go(1500, 100);
      const plain = title();
      pick(); await go(60, 20);
      const picked = title();
      D.render(); await go(60, 20);
      const same = title();
      put('kaisen', { ...op, seed: 6 }); await go(1500, 100);
      ok(`海戦ゲーム: 選びかけは同じ対局の描き直しで残り、次の対局には残らない（${name}）`, picked !== plain && same === picked && title() === plain, `${plain} → ${picked} → ${same} → ${title()}`);
    }
  },

  // 札と石のゲームの選びかけも、始め直した対局の同じ手番に残らない
  async picks() {
    const rows = [ // [id, 席の数, 押す物, 選ばれた印, 番の人の手札（あるゲームは、次の対局も同じ札を持つ種を選ぶ）]
      ['nim', 2, '#board button.nim-stone', '#board .nim-pile.picking'],
      ['sensou', 2, '#board .ss-hands button.usable', '#board .ss-hands .selected'],
      ['poker', 3, '#board .pk-hand button', '#board .pk-hand .selected'],
      ['daifugo', 3, '#board .df-hand button', '#board .df-hand .selected', (s, p) => s.hands[p]],
      ['mahjong', 4, '#board button.mj-hand-tile', '#board .mj-hand-tile.selected', (s, p) => s.h.hands[p]],
      ['colors', 2, '#board .cc-hand button', '#board .cc-picker', (s, p) => s.hands[p].filter((c) => c === 'W')], // 押すと色を選ぶ途中になる札
    ];
    for (const [id, n, sel, on, hand] of rows) {
      const g = D.GAMES[id];
      const cardOf = (e) => e.dataset.fly?.replace(/^\w+:/, '').replace(/#\d+$/, '');
      let seat = null;
      const start = (from, want) => { // 自分の番から始まる対局を置く。席は2つの対局で同じにする
        for (let seed = from; seed < from + 3000; seed++) {
          const s = g.init(n, seed, { rules: rulesOf(id), prev: null, cpus: [] });
          const p = Array.from({ length: n }, (_, q) => q).find((q) => g.canAct(s, q));
          if (p === undefined || (seat !== null && p !== seat) || !want(s, p)) continue;
          seat = p;
          const order = ['h1', 'h2', 'h3'].slice(0, n - 1);
          order.splice(p, 0, ME);
          put(id, { order, seed });
          return seed;
        }
        return null;
      };
      const a = start(20, (s, p) => !hand || hand(s, p).length > 0); await go(3000, 100);
      const e = $$(sel).find((x) => !x.disabled && (!hand || hand(cur(), seat).some((c) => String(c) === cardOf(x))));
      const card = e && hand ? cardOf(e) : null;
      if (e) press(e); await go(60, 20);
      const picked = $$(on).length; D.render(); await go(60, 20);
      const same = $$(on).length;
      const b = start(a + 1, (s, p) => !hand || hand(s, p).some((c) => String(c) === card)); await go(3000, 100);
      ok(`${g.name}: 選びかけは同じ対局の描き直しで残り、次の対局には残らない`, !!e && b !== null && picked === 1 && same === 1 && !$$(on).length, JSON.stringify({ a, b, card, picked, same, next: $$(on).length }));
    }
  },
};

for (const [k, f] of Object.entries(T)) if (!only.length || only.includes(k)) { try { await f(); } catch (e) { ok(`${k}: 途中で止まらない`, false, e.stack?.split('\n').slice(0, 3).join(' ')); } }
const errs = stat.errs.map((e) => e.message + ' @ ' + (e.stack?.split('\n')[1] ?? '').slice(-90));
ok('途中で例外が出ない', !errs.length, [...new Set(errs)].slice(0, 4).join(' ／ '));
console.log(bad ? `review1226-f5-logic NG ${bad}` : 'review1226-f5-logic OK');
process.exit(bad ? 1 : 0);
