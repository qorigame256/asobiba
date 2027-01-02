// docs/未確認のもの.md の、カード・牌・玉のゲーム（ダウト・麻雀・ビリヤード・ブラックジャック・ポーカー・戦争・スピード・ババ抜き・大富豪 ほか）で
// 画面で見ていなかった動きを、人が2人いる部屋の両方の画面で確かめる台本（2027-01-01。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-0101-g5.mjs [名前 …]（1本20〜80秒）
//   sensou-dead … 戦争の「5本を超えた手: 消える」を待合室で選ぶ → ゲストの待合室にも出る → 4本に3本で消える・ちょうど5本でも消える・両手が消えて決着
//   bj-deal     … ブラックジャックの配る動き（自分・ほかの人・親の札が卓のまん中から少しずつ動いて着く）と、ヒットで引いた札
//   pk-deal     … ポーカーの配る動き（1勝負目・替えた札・2勝負目）
//   join-batch  … ダウトの相乗り: ゲストが「締め切りと次の札」などをまとめて受け取ったとき、引き取る札・捨てる札が飛ぶか。飛ばないときも枚数が合い、写しが残らず、次へ進む
//   mj-nocall   … 麻雀の「鳴きなし」: ゲストだけ押す → 読み込み直しても付いたまま。鳴ける牌では聞かれずに進み、ホストには聞かれ、ロンは聞かれ、2人とも付けても止まらない
//   mj-ware     … 麻雀の割れ目（1局だけ）: 割れ目の人の放銃とツモで、払う点が2倍（本場はそのまま）。2台の点・「×2」・順位・判子がそろう。最終結果で、見終わった和了の欄が出直さず、点の線の名前の横の丸がその人の色
//   bl-eight    … ビリヤードの15個（エイトボール）: 自分の組の最後の1個 → 8番 と、本当に引いて続けて落として勝つ
//   bl-bust     … 同じく、8番を先に落として負ける（自分の組の玉ごしに落とす・8番に先に当てて落とす の2局）
//   bl-full     … 同じく、ブレイクから決着まで（人の席の手は CPU の考えた手）。1打ごとの局面・組・判子・文が2台で同じ
//   baba-peek   … ババ抜きの「引く札を見せる」: つまんでから、引かれる人の画面で持ち上がるまでを20回測る。つまみ直しと、引いたあとに残らないこと
//   speed-bounce … スピード: 2台で同じ台札へ 50ms 以内に出すのを10回。遅かった人の札が台札の所からはね返り、その札をまた出せて、2台の局面が同じ
//   lobby-daifugo・lobby-kaidan・lobby-memory … 待合室を見ている間に進んだ手の、飛ぶ札・技の帯・音が、盤へ戻ったときに出ない。そのあとの新しい手では出る
//   look-gomoku・look-mancala・look-doubt・look-mj … 木の盤と緑の卓: 幅390と1280・明るい色と暗い色（夜）で、盤だけを大きく撮る。木目の筋・羅紗のつなぎ目の段差と、盤の上の字の濃さも測る
//   look-fonts  … 見出し（丸ゴシック）・帯（極太）・判子（筆）が、その字体で全部の字とも描かれ、枠からはみ出さない。観戦の人の画面で、いちばん長い名前（10字）の入った判子も
//   fan-poker・fan-daifugo … 自分の番でない間（手札が下がっている間）も、扇形の手札の両端の角が、すぐ下の字（役の強さ・ルール）に乗らない
//   press-room・press-draw … 待合室の「準備OK」「始める」・結果の「もう一回」・抽選の札を、マウスで押している間にほかの人の押しで作り直されても、1回だけ効く（人3人）。長押しで図をのぞいただけなら選ばない
//   look-hane   … 羽根つきで5・6・7回落とした顔（黒い鼻・あごのぶつぶつ）
//   look-tsunagi … 数字つなぎの 9×9 で、13色の線を全部引いた盤と、色の差（CIEDE2000）
// 途中の局面から始めるときは、全員の画面で init を包んで同じ物に差し替える（from・fromFn）か、作った手 { t: '__set', s } を本物の中継に通す（jump。受け付けるのは包んだ apply だけ）。
// 写しの app/ で流すときは APP=<フォルダ> を付ける。壊す確認の計画は tools/break-plans/unverified-0101-g5.json。
import { kit, q, waitFor, startGame, grabState, armStamp } from '../probe-kit.mjs';
import { ruleEvals } from '../play-common.mjs';
import { who, from } from './unverified-1229b.mjs';

const APP = process.env.APP ? ['--app', process.env.APP] : [];
const g = (n) => ['--guests', String(n)], c = (n) => ['--cpus', String(n)], r = (...x) => x.flatMap((v) => ['--rule', v]), max = 130;
export const checks = {
  'sensou-dead': { game: 'sensou', args: g(1), max },
  'bj-deal': { game: 'blackjack', args: [...g(1), ...c(1)], max },
  'pk-deal': { game: 'poker', args: [...g(1), ...c(1)], max },
  'join-batch': { game: 'doubt', args: [...g(1), ...r('join=true')], max },
  'mj-nocall': { game: 'mahjong', args: [...g(1), ...r('length=one')], max },
  'mj-ware': { game: 'mahjong', args: [...g(1), ...r('length=one', 'wareme=true')], max },
  'bl-eight': { game: 'billiards', args: [...g(1), ...r('balls=15')], max },
  'bl-bust': { game: 'billiards', args: [...g(1), ...r('balls=15')], max },
  'bl-full': { game: 'billiards', args: [...g(1), ...r('balls=15')], max },
  'baba-peek': { game: 'babanuki', args: [...g(1), ...r('peek=on')], max },
  'speed-bounce': { game: 'speed', args: g(1), max },
  'lobby-daifugo': { game: 'daifugo', args: g(1), max },
  'lobby-kaidan': { game: 'kaidan', args: [...g(1), ...c(1)], max },
  'lobby-memory': { game: 'memory', args: [...g(1), ...c(1)], max },
  'look-gomoku': { game: 'gomoku', args: g(1), max },
  'look-mancala': { game: 'mancala', args: g(1), max },
  'look-doubt': { game: 'doubt', args: g(1), max },
  'look-mj': { game: 'mahjong', args: g(1), max },
  'look-fonts': { game: 'gomoku', args: g(0), max },
  'fan-poker': { game: 'poker', args: [...g(1), ...c(1)], max },
  'fan-daifugo': { game: 'daifugo', args: [...g(1), ...r('stairRev=true', 'numLock=true', 'five=true', 'seven=true', 'ten=true', 'bomber=true', 'nine=true', 'elevenBack=true', 'spe3=true', 'miyako=true', 'foul=true')], max },
  'press-room': { game: 'memory', args: g(2), max },
  'press-draw': { game: 'memory', args: g(2), max },
  'look-hane': { game: 'hane', args: [...g(1), ...c(1)], max },
  'look-tsunagi': { game: 'tsunagi', args: [...g(1), ...r('size=9')], max },
};
for (const x of Object.values(checks)) x.args.push(...APP);
export default kit({
  'sensou-dead': sensouDead, 'bj-deal': bjDeal, 'pk-deal': pkDeal, 'join-batch': joinBatch, 'baba-peek': babaPeek, 'speed-bounce': speedBounce,
  'mj-nocall': mjNoCall, 'mj-ware': mjWare, 'bl-eight': blEight, 'bl-bust': blBust, 'bl-full': blFull,
  'lobby-daifugo': lobbyDaifugo, 'lobby-kaidan': lobbyKaidan, 'lobby-memory': lobbyMemory,
  'look-gomoku': (ctx) => lookBoard(ctx, '.gm', gomokuMid), 'look-mancala': (ctx) => lookBoard(ctx, '.mc-wrap', (ctx) => from(ctx)),
  'look-doubt': (ctx) => lookBoard(ctx, '.db-field', doubtMid, 160), 'look-mj': (ctx) => lookBoard(ctx, '.mj-table', mjMid, 160),
  'look-fonts': lookFonts, 'fan-poker': fanGap, 'fan-daifugo': fanGap, 'press-room': pressRoom, 'press-draw': pressDraw, 'look-hane': lookHane, 'look-tsunagi': lookTsunagi,
});

/* ---------- 部品 ---------- */
// init の返す局面を fn(s, n, seed) で書き換えて始める（全員の画面で同じ物になるように、fn は乱数と時刻を使わない）
const fromFn = (ctx, fn, before = null) => from(ctx, null, async () => {
  for (const p of ctx.pages) {
    await armSet(p);
    await q(p, (src) => { const G = window.__G, init = G.init, fn = eval(`(${src})`); G.init = function (n, seed) { const s = init.apply(this, arguments); return fn(s, n, seed) ?? s; }; }, String(fn));
  }
  await before?.();
});
// 作った手 { t: '__set', s } を受け付けるようにする（読み込み直した画面にはもう一度入れる）
const armSet = (p) => q(p, () => {
  const G = window.__G, apply = G.apply, can = G.canAct;
  G.apply = function (s, m) { return m?.t === '__set' ? { ...s, ...structuredClone(m.s) } : apply.apply(this, arguments); };
  if (can) G.canAct = function () { return !!window.__free || can.apply(this, arguments); };
});
// 対局の途中で、全員の局面に s の欄を上書きする（作った手をページ p から本物の中継に通す）
async function jump(ctx, s, p = ctx.host) {
  const k = (ctx.__k = (ctx.__k ?? 0) + 1);
  await q(p, ([s, k]) => { window.__free = true; try { window.__o.onMove({ t: '__set', s: { ...s, __k: k } }); } finally { window.__free = false; } }, [s, k]);
  const got = await Promise.all(ctx.pages.map((x) => waitFor(x, (k) => window.__s?.__k === k, k, 15000))); // 中継の混み具合で、数秒遅れて届くことがある
  if (!got.every(Boolean)) ctx.ok('前提: 作った局面が全部の画面に届く', false, got);
}
// 待合室で CPU を1人足す（--cpus は、ゲストが入る前に、足りない分を補う CPU に足されるので、人2人 + CPU 1人にならないことがある）
const addCpu = async (ctx) => { await ctx.host.click('[data-keep="cpu-plus"]', { timeout: 8000 }); await ctx.sleep(900); };
const state = (p) => q(p, () => JSON.stringify(window.__s));
// ページ p の人が m を打ち、全員の画面の局面が変わるまで待つ
async function act(ctx, p, m, ms = 12000) {
  const was = await Promise.all(ctx.pages.map(state));
  await q(p, (m) => window.__o.onMove(m), m);
  const got = await Promise.all(ctx.pages.map((x, i) => waitFor(x, (w) => JSON.stringify(window.__s) !== w, was[i], ms)));
  if (!got.every(Boolean)) ctx.ok(`前提: 手が全部の画面に届く（${JSON.stringify(m).slice(0, 80)}）`, false, got);
}
const seatOf = (p) => q(p, () => window.__o.me);
const seatPage = async (ctx, seat) => { for (const p of ctx.pages) if ((await seatOf(p)) === seat) return p; return null; };
// 2台の局面が同じになるまで待つ
const same = async (ctx, ms = 6000) => { const t0 = Date.now(); for (;;) { const v = await Promise.all(ctx.pages.map(state)); if (v.every((x) => x === v[0])) return true; if (Date.now() - t0 > ms) return false; await ctx.sleep(100); } };
// 盤の中で台本の動き（main.js の flyAnim）が付いている物の場所を、描き替えごとに書き留める。src = 出どころの物（data-fly-src）のまん中（src0 は描き直す前の場所。手が届いた描き直しではそこから出る）。どれも盤の左上から
const armFly = (p) => q(p, () => {
  window.__fly = [];
  let was = {};
  const live = new Map(), mid = (e, B) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2 - B.left, r.top + r.height / 2 - B.top]; };
  const f = () => {
    const board = document.querySelector('#board'), B = board.getBoundingClientRect(), now = performance.now();
    for (const e of board.querySelectorAll('[data-fly]')) {
      const run = e.getAnimations().some((a) => !a.animationName && !a.transitionProperty && a.playState === 'running');
      let r = live.get(e.dataset.fly);
      if (run && !r) {
        const src = [...board.querySelectorAll('[data-fly-src]')].find((x) => x.dataset.flySrc === e.dataset.flyFrom);
        r = { key: e.dataset.fly, from: e.dataset.flyFrom, src: src ? mid(src, B) : null, src0: was[e.dataset.flyFrom] ?? null, turn: e.classList.contains('fly-turn'), pts: [], end: null };
        live.set(r.key, r); window.__fly.push(r);
      }
      if (run) r.pts.push([Math.round(now), ...mid(e, B).map((v) => Math.round(v * 10) / 10)]);
      else if (r) { r.end = mid(e, B); live.delete(r.key); }
    }
    was = Object.fromEntries([...board.querySelectorAll('[data-fly-src]')].map((x) => [x.dataset.flySrc, mid(x, B)]));
    requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
});
const flights = (p) => q(p, () => window.__fly.splice(0));
const firsts = (L) => L.filter((x, i) => L.findIndex((y) => y.key === x.key) === i); // 札ごとの初めの動き（あとの動きは、段の高さが変わって少しずれただけのもの）
// 1枚の動き: 出どころのまん中あたりから始まり、戻らずに行き先へ寄って着くか（扇形の手札は、傾けた分だけ始まりが横へずれる）
function flew(r) {
  if (!r.src || !r.end || r.pts.length < 5) return { good: false, key: r.key, n: r.pts.length, src: r.src, end: r.end };
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), P = r.pts.map((x) => x.slice(1)), from = r.src0 && d(P[0], r.src0) < d(P[0], r.src) ? r.src0 : r.src, D = d(from, r.end), L = P.map((x) => d(x, r.end));
  const first = d(P[0], from), last = L.at(-1), step = Math.max(...P.slice(1).map((x, i) => d(x, P[i]))), back = L.slice(1).filter((v, i) => v > L[i] + 8).length;
  const mid = L.filter((v) => v > D * 0.08 && v < D * 0.92).length, go = r.pts.findIndex((x, i) => i && d(x.slice(1), P[0]) > 1);
  return { good: first < (r.turn ? D * 0.25 : 0) + 8 && last < D * 0.2 + 6 && back === 0 && (D < 40 || (mid >= 4 && step < D * 0.5)), key: r.key, D: Math.round(D), first: Math.round(first), last: Math.round(last), step: Math.round(step), mid, back, ms: r.pts.at(-1)[0] - r.pts[Math.max(0, go)][0], turn: r.turn, P0: P[0], src: r.src, end: r.end };
}
// 並んだ札のまん中どうしのいちばん近い間（重なったままの札を見つける）
const gaps = (p, sel) => q(p, (sel) => [...document.querySelectorAll(sel)].map((row) => { const L = [...row.children].map((e) => { const b = e.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, b.width]; }); let m = Infinity; L.forEach((a, i) => L.slice(i + 1).forEach((b) => { m = Math.min(m, Math.hypot(a[0] - b[0], a[1] - b[1]) / a[2]); })); return { n: L.length, gap: Math.round(m * 100) / 100 }; }), sel);

/* ---------- 戦争: 5本を超えた手は消える ---------- */
async function sensouDead(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx, out = {};
  const sel = '#board details.lobby-rules';
  await host.waitForSelector(sel);
  const lobby = (p) => q(p, (sel) => { const d = document.querySelector(sel); if (!d) return null; d.open = true; return d.innerText.replace(/\s+/g, ' '); }, sel);
  out.before = await lobby(gst);
  // ホストの待合室で、画面の選択欄から選ぶ
  out.picked = await q(host, (sel) => {
    const d = document.querySelector(sel); d.open = true;
    const s = [...d.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'dead' || o.textContent.trim() === '消える'));
    if (s) { s.value = [...s.options].find((o) => o.value === 'dead' || o.textContent.trim() === '消える').value; s.dispatchEvent(new Event('change', { bubbles: true })); return 'select'; }
    const b = [...d.querySelectorAll('button, [role="radio"]')].find((x) => x.textContent.trim() === '消える');
    if (b) { b.click(); return 'button'; }
    return null;
  }, sel);
  ok('前提: 待合室の詳細設定で「消える」を選べた', !!out.picked, out);
  await sleep(1200);
  await lobby(gst); await sleep(200);
  out.guest = await q(gst, (sel) => { const d = document.querySelector(sel), row = [...d.querySelectorAll('*')].filter((e) => e.textContent.includes('5本を超えた手') && e.textContent.includes('消える')).at(-1); return row ? row.innerText.replace(/\s+/g, ' ').slice(0, 160) : d.innerText.replace(/\s+/g, ' ').slice(0, 300); }, sel);
  await shot(gst, 'sensou-lobby', { full: true });
  out.chip = await q(gst, () => [...document.querySelectorAll('.rule-chip')].map((e) => e.textContent.trim()));
  // 3本と1本 対 4本と4本から。0 の席が先
  await fromFn(ctx, (s) => { s.hands = [[3, 1], [4, 4]]; return s; });
  const v0 = await Promise.all(pages.map((p) => q(p, () => window.__s.rules.over)));
  ok('1 選んだ「消える」で、両方の画面の対局が始まる', v0.every((x) => x === 'dead'), v0);
  const look = (p, k) => q(p, (k) => { const e = document.querySelector(`[data-ph="${k}"]`); return { up: e.querySelectorAll('.ss-finger.up').length, gone: e.classList.contains('gone'), txt: e.querySelector('.ss-count')?.textContent, op: Number(getComputedStyle(e).opacity) }; }, k);
  const tap = async (a, mine, his, want, label) => {
    const p = await seatPage(ctx, a), b = 1 - a;
    await p.click(`[data-ph="${a}:${mine}"]`); await sleep(150);
    await p.click(`[data-ph="${b}:${his}"]`);
    const got = await Promise.all(pages.map((x) => waitFor(x, ([b, his, want]) => window.__s.hands[b][his] === want, [b, his, want], 5000)));
    ok(`2 ${label}: 両方の画面の局面で手が0本になる`, got.every(Boolean), await Promise.all(pages.map((x) => q(x, () => window.__s.hands))));
    await sleep(400); if (label.startsWith('4本')) await shot(pages[1], 'sensou-boom');
    await sleep(900);
    const v = await Promise.all(pages.map((x) => look(x, `${b}:${his}`)));
    ok(`3 ${label}: 両方の画面で指が1本も立たず、消えた形になる`, v.every((x) => x.up === 0 && x.gone && /×/.test(x.txt)), v);
    out[label] = v;
  };
  await tap(0, 0, 0, 0, '4本に3本（超えたら消える）');
  await tap(1, 1, 1, 0, '1本に4本（ちょうど5本）');
  const s1 = await q(host, () => window.__s.hands);
  await tap(0, 0, 1, 0, '残りの4本に3本（両手が消える）');
  const st = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__stamp, null, 8000)));
  const end = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, hands: window.__s.hands, winner: window.__s.winner, stamp: window.__stamp, txt: document.querySelector('#status .status-main')?.textContent ?? '' }))));
  ok('4 両手が消えて決着し、2台の本数・勝った人・判子・文がそろう', st.every(Boolean) && end.every((x) => x.winner === 0 && JSON.stringify(x.hands) === '[[3,0],[0,0]]' && (x.me === 0 ? /勝ち/.test(x.stamp) && /あなたの勝ち/.test(x.txt) : /負け/.test(x.stamp) && /の勝ち/.test(x.txt))), { s1, end });
  await sleep(300); await shot(gst, 'sensou-end');
  ok('5 ゲストの待合室の詳細設定に「5本を超えた手: 消える」が出ている', /5本を超えた手/.test(out.guest) && /消える/.test(out.guest) && !/超えた分が残る.*✓/.test(out.guest), { guest: out.guest, chip: out.chip });
  return { ...out, end };
}

/* ---------- ブラックジャックの配る動き ---------- */
async function bjDeal(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  // だれも最初の2枚で決まらず、引いても21を超えない札にする
  await fromFn(ctx, (s) => {
    const use = ['d2', 'c4', 'h3', 'd10', 's3', 'd5', 'h4', 'c7', 'h2', 'c3', 's4', 'h5', 's2', 'c5'];
    s.deck = [...use, ...s.deck.filter((x) => !use.includes(x))];
    s.hands = [[use[0], use[4]], [use[1], use[5]], [use[2], use[6]]]; s.dealer = [use[3], use[7]]; s.pos = 8;
    s.phase = 'play'; s.done = [false, false, false]; // もとの配りで、だれか（親も）がブラックジャックだったとき
    return s;
  }, async () => { for (const p of pages) await armFly(p); await q(ctx.host, () => { window.__G.cpuDelay = () => 600000; }); });
  await sleep(1500);
  for (const [i, p] of pages.entries()) {
    const L = firsts((await flights(p)).filter((x) => x.from === 'shoe')), F = L.map(flew), me = await seatOf(p);
    const want = [...[0, 1, 2].flatMap((s) => [`bj:0:${s}:`, `bj:0:${s}:`]), 'bj:0:d:0', 'bj:0:d:1'];
    const keys = new Set(L.map((x) => x.key));
    ok(`1 ${who(i)}: 自分・ほかの2人・親の札8枚が、どれも配られてくる`, keys.size === 8 && want.every((w) => [...keys].some((k) => k.startsWith(w))), [...keys]);
    ok(`2 ${who(i)}: どの札も卓のまん中から出て、戻らずに少しずつ動いて着く`, F.length >= 8 && F.every((x) => x.good), F.filter((x) => !x.good).slice(0, 3));
    ok(`3 ${who(i)}: 人の札は裏から表に返りながら来る`, L.filter((x) => !x.key.startsWith('bj:0:d:')).every((x) => x.turn) && L.length >= 8);
    const G = await gaps(p, '#board .bj-cards');
    ok(`4 ${who(i)}: 着いた札が重なったままにならない`, G.length === 4 && G.every((x) => x.n === 2 && x.gap > 0.9), G);
    out[who(i)] = { me, n: L.length, D: F.map((x) => x.D), ms: F.map((x) => x.ms), gap: G };
  }
  await shot(pages[1], 'bj-dealt');
  // 引いた札
  for (const [i, p] of pages.entries()) {
    const me = await seatOf(p), n = await q(p, (me) => window.__s.hands[me].length, me);
    await p.click('.bj-acts button:has-text("ヒット")');
    await sleep(230); if (i) await shot(p, 'bj-hit-mid');
    const got = await Promise.all(pages.map((x) => waitFor(x, ([me, n]) => window.__s.hands[me].length === n + 1, [me, n], 6000)));
    await sleep(1100);
    ok(`前提: ${who(i)}が引いた札が両方の画面に届く`, got.every(Boolean), got);
    for (const [j, x] of pages.entries()) {
      const L = (await flights(x)).filter((y) => y.key.startsWith(`bj:0:${me}:`) && y.from === 'shoe'), F = L.map(flew), G = await gaps(x, '#board .bj-cards'), N = F.filter((y) => y.turn); // 前の2枚は、3枚並べるために少しずれるだけ（返らない）
      ok(`5 ${who(i)}が引いた札は、${who(j)}の画面でも卓のまん中から飛んで着く`, N.length === 1 && N[0].good && N[0].D > 15, F);
      ok(`6 ${who(i)}が引いたあと、${who(j)}の画面で札が重なったままにならない`, G.every((y) => y.gap > 0.9), G);
      out[`hit-${who(i)}-${who(j)}`] = F.map((y) => ({ D: y.D, ms: y.ms, first: y.first, good: y.good }));
    }
  }
  await shot(pages[1], 'bj-hit-end');
  return out;
}

/* ---------- ポーカーの配る動き ---------- */
async function pkDeal(ctx) {
  const { ok, sleep, shot, pages } = ctx, out = {};
  await fromFn(ctx, (s) => s, async () => { for (const p of pages) await armFly(p); });
  const see = async (label, hand) => {
    for (const [i, p] of pages.entries()) {
      const L = firsts((await flights(p)).filter((x) => x.from === 'table' && x.key.startsWith(`pk:${hand}:`))), F = L.map(flew), me = await seatOf(p), n = await q(p, () => window.__s.n);
      const count = (x) => L.filter((y) => y.key.startsWith(`pk:${hand}:${x}:`)).length, mine = count('m'), others = Array.from({ length: n }, (_, s) => s).filter((s) => s !== me).map(count);
      ok(`1 ${label} ${who(i)}: 自分の5枚と、ほかの人の5枚ずつが配られてくる`, mine === 5 && others.length >= 2 && others.every((x) => x === 5), { mine, others });
      ok(`2 ${label} ${who(i)}: どの札も卓のまん中から出て、戻らずに少しずつ動いて着く`, F.every((x) => x.good), F.filter((x) => !x.good).slice(0, 3));
      const G = [...await gaps(p, '#board .pk-mini'), ...await gaps(p, '#board .pk-hand')];
      ok(`3 ${label} ${who(i)}: 着いた札が重なったままにならない`, G.length === n && G.every((x) => x.n === 5 && x.gap > 0.5), G);
      out[`${label}${who(i)}`] = { D: F.map((x) => x.D), ms: F.map((x) => x.ms), gap: G };
    }
  };
  await sleep(1200);
  await see('1勝負目', 1);
  await shot(pages[1], 'pk-dealt');
  // 交換: 人は1枚替え、全員の番が終わるまで
  let drew = 0;
  for (let k = 0; k < 40 && !(await q(pages[0], () => window.__s.h.phase === 'end')); k++) {
    for (const [i, p] of pages.entries()) {
      const me = await seatOf(p);
      if (!(await q(p, () => window.__o.canMove && window.__s.h.phase === 'draw' && window.__s.h.toAct === window.__o.me))) continue;
      await flights(p);
      const card = await q(p, (me) => { const e = document.querySelector('.pk-hand button.pcard'); e.click(); return window.__s.h.cards[me].slice(); }, me);
      await sleep(250);
      await p.locator('#board .cc-actions button:visible', { hasText: '交換' }).first().click();
      await sleep(1100);
      const now = await q(p, (me) => window.__s.h.cards[me].slice(), me), fresh = now.filter((x) => !card.includes(x));
      const F = firsts((await flights(p)).filter((x) => fresh.some((y) => x.key === `pk:1:m:${y}`) && x.from === 'table')).map(flew);
      ok(`4 ${who(i)}が替えた札も、卓のまん中から飛んで着く`, fresh.length === 1 && F.length === 1 && F[0].good && F[0].turn, { fresh, F });
      drew++;
    }
    await sleep(300);
  }
  ok('前提: 2人とも1枚ずつ替えて、見せ合いまで進んだ', drew === 2 && (await q(pages[0], () => window.__s.h.phase === 'end')), drew);
  await sleep(1500);
  for (const p of pages) { await flights(p); await p.locator('#board button:visible', { hasText: 'OK' }).first().click({ timeout: 4000 }).catch(() => {}); }
  const next = await Promise.all(pages.map((p) => waitFor(p, () => window.__s.handNo === 2, null, 15000)));
  ok('前提: 2勝負目が始まる', next.every(Boolean), next);
  await sleep(450); await shot(pages[1], 'pk-deal2-mid');
  await sleep(1800);
  await see('2勝負目', 2);
  await shot(pages[1], 'pk-dealt2');
  return out;
}

/* ---------- ダウトの相乗り: まとめて受け取った端末 ---------- */
async function joinBatch(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx, out = {};
  await addCpu(ctx);
  await fromFn(ctx, (s) => s, async () => {
    // CPU は、決めた札を出し、決めた人だけダウトを押す。結果を見せる間は短くする
    await q(host, () => { const G = window.__G; G.cpu = (s, p) => { const P = window.__plan; if (s.phase === 'play') return P?.card && P.c === p && P.at === s.plays ? { t: 'play', cards: [P.card], w: s.plays } : window.__hold ? null : { t: 'play', cards: [s.hands[p][0]], w: s.plays }; if (s.phase === 'toss') return { t: 'toss', w: s.plays, c: s.hands[p][0] }; return P?.at === s.plays && P.cd === p ? { t: 'doubt', w: s.plays, ms: 900 } : { t: 'pass', w: s.plays }; }; G.cpuDelay = (s) => (s.phase === 'play' && s.reveal ? 900 : 300); });
    for (const p of pages) await q(p, () => {
      // 飛んでいる伏せた札（.db-flyc）を描き替えごとに
      window.__fly = [];
      const f = () => { const L = document.querySelectorAll('.db-flyc'); if (L.length) { const a = L[0].getBoundingClientRect(); window.__fly.push([Math.round(performance.now()), L.length, Math.round(a.left), Math.round(a.top)]); } requestAnimationFrame(f); };
      requestAnimationFrame(f);
      // 受け取り: window.__drop が true を返す一覧は届かなかったことにする（手の一覧は毎回まるごとなので、次に届いた1通で何手もまとめて進む）
      const jp = JSON.parse; window.__drop = null; window.__jumps = []; window.__len = 0;
      JSON.parse = function (...a) { const v = jp.apply(this, a); if (v && typeof v === 'object' && typeof v.from === 'string' && (v.type === 'move' || v.type === 'state') && Array.isArray(v.moves) && window.__drop?.(v.moves)) return null; return v; };
      const G = window.__G, r0 = G.render;
      G.render = function (root, s, o) { if (root?.isConnected && o.fresh) window.__jumps.push({ step: s.step, phase: s.phase, plays: s.plays }); return r0.apply(this, arguments); };
    });
  });
  const H = await seatOf(host), G = await seatOf(gst), n = await q(host, () => window.__s.n);
  const cpus = [...Array(n).keys()].filter((p) => p !== H && p !== G);
  ok('前提: 人2人と CPU 2人', n === 4 && cpus.length === 2, { n, H, G });
  // 出す人は、次の番がゲストでない CPU
  const c = cpus.find((p) => (p + 1) % n !== G), other = cpus.find((p) => p !== c);
  // kind: truth（本当）・lie（うそ） ／ joined: 押す人 ／ hold: ゲストに届けない一覧（手の並びを見て true なら捨てる）
  const run = async (name, { lie, guestJoins, hold, flies }) => {
    // 全部の札を集め直して配る。場に5枚、出す人に、言う数字の札1枚と違う数字の札
    const plan = await q(host, ([c, lie]) => {
      const s = window.__s, all = [...s.hands.flat(), ...s.pile, ...s.trash].filter((x) => !/^j/i.test(x)), plays = s.plays, num = (plays % 13) + 1, rank = (x) => Number(x.slice(1));
      const real = all.find((x) => rank(x) === num), fake = all.find((x) => rank(x) !== num && rank(x) !== (num % 13) + 1), card = lie ? fake : real;
      const rest = all.filter((x) => x !== card), pile = rest.splice(0, 5), hands = s.hands.map(() => []);
      rest.forEach((x, i) => hands[i % s.n].push(x));
      hands[c].push(card);
      return { card, set: { hands, pile, trash: [], tossers: [], turn: c, phase: 'play', played: null, calls: {}, passed: [], reveal: null }, at: plays };
    }, [c, lie]);
    await q(host, (P) => { window.__plan = P; window.__hold = true; }, { card: plan.card, c, at: plan.at, cd: guestJoins ? -1 : other });
    for (const p of pages) await q(p, () => { window.__fly.length = 0; window.__jumps.length = 0; });
    await jump(ctx, plan.set);
    await q(gst, ([src, at]) => { const f = eval(`(${src})`); window.__drop = (moves) => f(moves, at); }, [String(hold ?? (() => false)), plan.at]);
    const inDoubt = (p) => waitFor(p, (at) => window.__s.phase === 'doubt' && window.__s.plays === at, plan.at, 6000);
    await inDoubt(host); await sleep(700);
    await q(host, (at) => window.__o.onMove({ t: 'doubt', w: at, ms: 700 }), plan.at);
    if (await q(gst, (at) => window.__s.phase === 'doubt' && window.__s.plays === at, plan.at)) await q(gst, ([at, j]) => window.__o.onMove(j ? { t: 'doubt', w: at, ms: 800 } : { t: 'pass', w: at }), [plan.at, guestJoins]);
    // 捨てる場面: ゲスト → ホストの順に捨てる（ゲストが「最後の1枚と次の札」をまとめて受け取れるように）
    await waitFor(host, (at) => window.__s.plays === at + 1, plan.at, 9000);
    if (lie) {
      if (guestJoins) { await waitFor(gst, () => window.__s.phase === 'toss', null, 5000); await sleep(300); await q(gst, () => window.__o.onMove({ t: 'toss', w: window.__s.plays, c: window.__s.hands[window.__o.me][0] })); await waitFor(host, () => window.__s.tossers.length === 1, null, 5000); }
      await sleep(300);
      await q(host, () => window.__o.onMove({ t: 'toss', w: window.__s.plays, c: window.__s.hands[window.__o.me][0] }));
      await waitFor(host, () => window.__s.phase !== 'toss', null, 6000);
    }
    await q(host, () => { window.__hold = false; });
    // 次の札（次の番がホストなら、ここで打つ）
    await sleep(900);
    if (await q(host, () => window.__s.phase === 'play' && window.__s.turn === window.__o.me)) await q(host, () => window.__o.onMove({ t: 'play', cards: [window.__s.hands[window.__o.me][0]], w: window.__s.plays }));
    const nextPlay = await Promise.all(pages.map((p) => waitFor(p, (at) => window.__s.plays > at && window.__s.phase === 'doubt', plan.at, 6000)));
    await sleep(120); if (flies) await shot(gst, `join-${name}`);
    await sleep(900);
    const same1 = await same(ctx, 3000), v = await Promise.all(pages.map((p) => q(p, () => ({ fly: window.__fly.slice(), left: document.querySelectorAll('.db-flyc').length, hid: [...document.querySelectorAll('.db-late')].filter((e) => { const c = getComputedStyle(e); return Number(c.opacity) < 1 || c.visibility !== 'visible'; }).length, jumps: window.__jumps.slice(), hands: window.__s.hands.map((h) => h.length), pile: window.__s.pile.length, trash: window.__s.trash.length, rv: window.__s.reveal && { lie: window.__s.reveal.lie, joined: window.__s.reveal.joined, takes: window.__s.reveal.takes, tossed: window.__s.reveal.tossed } }))));
    const batch = Math.max(0, ...v[1].jumps.map((x, i, a) => (i ? x.step - a[i - 1].step : 0)));
    await q(gst, () => { window.__drop = null; });
    // 次の番へ進む（全員が通す）
    for (const p of pages) await q(p, () => { if (window.__s.phase === 'doubt' && window.__o.canMove) window.__o.onMove({ t: 'pass', w: window.__s.plays }); });
    const go = await Promise.all(pages.map((p) => waitFor(p, (at) => window.__s.plays >= at + 2, plan.at, 7000)));
    const r = { batch, host: v[0].fly.length, guest: v[1].fly.length, hands: v[1].hands, pile: v[1].pile, trash: v[1].trash, rv: v[1].rv };
    out[name] = r;
    ok(`前提: ${name}: ゲストが${hold ? '何手もまとめて' : '1手ずつ'}受け取り、2人が相乗りした`, nextPlay.every(Boolean) && (hold ? batch >= 2 : batch === 1) && v[1].rv?.joined?.length === 2 && v[1].rv.lie === lie, r);
    ok(`1 ${name}: ホストの画面では今までどおり飛ぶ`, v[0].fly.length >= 8, r);
    ok(`2 ${name}: ゲストの画面では${flies ? '飛ぶ' : '飛ばない（最後の形で出る）'}`, flies ? v[1].fly.length >= 8 : v[1].fly.length === 0, r);
    ok(`3 ${name}: 手札・場・捨て札の枚数が2台で同じ`, same1 && JSON.stringify([v[0].hands, v[0].pile, v[0].trash]) === JSON.stringify([v[1].hands, v[1].pile, v[1].trash]) && (!lie || v[1].trash === 2), r);
    ok(`4 ${name}: 写しの札が画面に残らず、待たせていた「＋◯枚」と捨て札も出ている`, v.every((x) => x.left === 0 && x.hid === 0), v.map((x) => [x.left, x.hid]));
    ok(`5 ${name}: 次の番へ進む`, go.every(Boolean), go);
    await sleep(300);
  };
  // m.w は何回目の出し札か。at の回の締め切り（close）のあと、次の札（play）が乗るまで届けない
  await run('本当・1手ずつ', { lie: false, guestJoins: true, flies: true });
  await run('本当・締め切りと次の札', { lie: false, guestJoins: true, flies: true, hold: (m, at) => { const i = m.findIndex((x) => x.t === 'close' && x.w === at); return i >= 0 && !m.slice(i + 1).some((x) => x.t === 'play'); } });
  await run('うそ・最後の1枚と次の札', { lie: true, guestJoins: true, flies: true, hold: (m, at) => { const i = m.findIndex((x) => x.t === 'close' && x.w === at); return i >= 0 && m.slice(i + 1).filter((x) => x.t === 'toss').length >= 2 && !m.slice(i + 1).some((x) => x.t === 'play'); } });
  await run('うそ・締め切りから次の札まで', { lie: true, guestJoins: false, flies: false, hold: (m, at) => { const i = m.findIndex((x) => x.t === 'close' && x.w === at); return i >= 0 && !m.slice(i + 1).some((x) => x.t === 'play'); } });
  await run('本当・札が出てから次の札まで', { lie: false, guestJoins: false, flies: false, hold: (m, at) => { const i = m.findIndex((x) => x.t === 'play' && x.w === at); return i >= 0 && !m.slice(i + 1).some((x) => x.t === 'play'); } });
  return out;
}

/* ---------- ババ抜き: つまんだ札が届く速さ ---------- */
async function babaPeek(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx, out = {};
  await addCpu(ctx);
  await fromFn(ctx, (s) => s, async () => {
    await q(host, () => { window.__G.cpu = () => null; window.__G.cpuDelay = () => 400; });
    for (const p of pages) await q(p, () => { // 持ち上がった札の番号が変わった時刻
      window.__held = []; let was = null;
      const f = () => { const L = [...document.querySelectorAll('.bb-backs .pcard')], i = L.findIndex((e) => e.classList.contains('bb-held')), v = i < 0 ? null : i; if (v !== was) { was = v; window.__held.push([Date.now(), v]); } requestAnimationFrame(f); };
      requestAnimationFrame(f);
    });
  });
  const H = await seatOf(host), G = await seatOf(gst), n = await q(host, () => window.__s.n), C = [...Array(n).keys()].filter((p) => p !== H && p !== G);
  ok('前提: 人2人と CPU 1人', n === 3 && C.length === 1, n);
  const deck = ['h', 's'].flatMap((x) => [1, 2, 3, 4, 5, 6, 7, 8].map((k) => x + k)), all = [];
  // a が b から引く局面（CPU は上がったことにする）
  for (const [a, b, A, B, label] of [[H, G, host, gst, 'ホストが引く'], [G, H, gst, host, 'ゲストが引く']]) {
    const hands = Array.from({ length: n }, () => []);
    hands[a] = deck.slice(0, 7).concat('JK'); hands[b] = deck.slice(8, 16);
    await jump(ctx, { hands, out: [C[0]], turn: a, last: null });
    await sleep(500);
    for (const p of pages) await q(p, () => { window.__held.length = 0; });
    const ms = [], own = [];
    for (let k = 0; k < 10; k++) {
      const i = (k * 3) % 8;
      const t0 = await q(A, (i) => { const e = document.querySelectorAll('.bb-backs button.pcard.back')[i], t = Date.now(); e.click(); return t; }, i);
      const got = await waitFor(B, ([t0, i]) => window.__held.some(([t, v]) => t >= t0 && v === i), [t0, i], 5000);
      if (got) ms.push(await q(B, ([t0, i]) => window.__held.find(([t, v]) => t >= t0 && v === i)[0] - t0, [t0, i]));
      own.push(await q(A, ([t0, i]) => (window.__held.find(([t, v]) => t >= t0 && v === i)?.[0] ?? Infinity) - t0, [t0, i]));
      const v = await q(B, () => ({ back: [...document.querySelectorAll('.bb-backs .bb-held')].length, mine: [...document.querySelectorAll('.bb-hand .bb-held')].map((e) => e.dataset.fly), note: document.querySelector('.bb-held-note')?.textContent ?? '' }));
      ok(`1 ${label} ${k + 1}回目: つまんだ札だけが、引かれる人の画面で持ち上がる`, got && v.back === 1 && v.mine.length === 1 && v.mine[0] === `c:${hands[b][i]}` && /がつまんでいるのは あなたの/.test(v.note), { i, v });
      if (k === 4) await shot(B, `baba-held-${label.slice(0, 3)}`);
      await sleep(250);
    }
    all.push(...ms); out[label] = { ms, own };
    // つまんだ札をもう一度押して引く
    const last = (9 * 3) % 8;
    await q(A, (i) => document.querySelectorAll('.bb-backs button.pcard.back')[i].click(), last);
    const drew = await Promise.all(pages.map((p) => waitFor(p, () => window.__s.last?.t === 'draw' || window.__s.last?.from !== undefined, null, 5000)));
    await sleep(900);
    const left = await Promise.all(pages.map((p) => q(p, () => ({ held: document.querySelectorAll('.bb-held').length, note: document.querySelectorAll('.bb-held-note').length, turn: window.__s.turn }))));
    ok(`2 ${label}: 引いたあと、持ち上がった札と「つまんでいるのは」がどちらの画面にも残らない`, drew.every(Boolean) && left.every((x) => !x.held && !x.note && x.turn === b), { drew, left });
  }
  const s = all.slice().sort((x, y) => x - y), mid = s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : null;
  out.all = { n: s.length, mid, min: s[0], max: s.at(-1) };
  ok('3 20回とも届き、つまんでから持ち上がるまでの真ん中の値が1秒以下', s.length === 20 && mid <= 1000, out.all);
  return out;
}

/* ---------- スピード: 同時に出して先を越された札 ---------- */
async function speedBounce(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx, out = { rounds: [] };
  await fromFn(ctx, (s) => s, async () => {
    for (const p of pages) await q(p, () => {
      // 決めた時刻（Date.now）に、札をつまんで台札の上で離す（指の操作と同じ合図を画面の中で作る）
      window.__play = (card, pile, at) => new Promise((done) => {
        const e = document.querySelector(`.sp-side.mine [data-card="${card}"]`), d = document.querySelector(`.sp-pile[data-pile="${pile}"]`), a = e.getBoundingClientRect(), b = d.getBoundingClientRect();
        const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = b.left + b.width / 2, y1 = b.top + b.height / 2, ev = (t, to, x, y) => to.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, pointerId: 5, isPrimary: true, bubbles: true, button: t === 'pointermove' ? -1 : 0 }));
        ev('pointerdown', e, x0, y0);
        for (let k = 1; k <= 5; k++) setTimeout(() => ev('pointermove', window, x0 + (x1 - x0) * k / 5, y0 + (y1 - y0) * k / 5), 30 * k);
        const go = () => { const left = at - Date.now(); if (left > 2) { setTimeout(go, Math.min(left - 1, 20)); return; } const t = Date.now(); ev('pointerup', window, x1, y1); done(t); };
        go();
      });
      // 札1枚の場所を描き替えごとに書き留める（手元にある間だけ）。near = 台札のまん中からの離れ
      window.__trace = (card, pile) => { const L = (window.__tr = []), id = (window.__tid = (window.__tid ?? 0) + 1); const f = () => { if (window.__tid !== id) return; const e = document.querySelector(`.sp-side.mine [data-card="${card}"]`), d = document.querySelector(`.sp-pile[data-pile="${pile}"]`), m = (x) => { const b = x.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }; if (d) L.push({ t: Date.now(), at: e ? m(e) : null, pile: m(d), run: !!e?.getAnimations().some((a) => a.playState === 'running' && !a.animationName && !a.transitionProperty) }); requestAnimationFrame(f); }; requestAnimationFrame(f); };
    });
  });
  const H = await seatOf(host), G = await seatOf(gst);
  const SUITS = ['h', 's', 'd', 'c'];
  let bounced = 0;
  for (let k = 0; k < 10; k++) {
    // 台札 T に、ホストは T+1（か T−1）、ゲストは T−1・T+1・ホストと同じ数字のどれか。もう1つの台札は、はね返った札をあとで出せる数字にする
    const T = 5 + (k % 4), up = k % 2 === 0, pile = k % 2, hr = up ? T + 1 : T - 1, gr = k % 3 === 2 ? hr : up ? T - 1 : T + 1;
    const hc = SUITS[k % 4] + hr, gc = SUITS[(k + 1) % 4] + gr, top = SUITS[(k + 2) % 4] + T, side = SUITS[(k + 2) % 4] + (gr === hr ? (up ? hr + 1 : hr - 1) : up ? gr - 1 : gr + 1);
    const used = new Set([hc, gc, top, side]), rest = SUITS.flatMap((x) => Array.from({ length: 13 }, (_, i) => x + (i + 1))).filter((x) => !used.has(x));
    const fields = [], decks = [], piles = [];
    const far = (x) => { const d = (a) => Math.min((Number(x.slice(1)) - a + 13) % 13, (a - Number(x.slice(1)) + 13) % 13); return [T, hr, Number(side.slice(1))].every((a) => d(a) > 1); }; // ほかの札は、どの台札にも出せない数字（「スピード！」も出ない）
    const idle = rest.filter(far);
    fields[H] = [idle[0], hc, idle[1], idle[2]]; fields[G] = [idle[3], idle[4], gc, idle[5]];
    const others = rest.filter((x) => !fields.flat().includes(x));
    decks[H] = others.slice(0, 20); decks[G] = others.slice(20, 40);
    piles[pile] = [top]; piles[1 - pile] = [side];
    await jump(ctx, { fields, decks, piles, place: [null, null], last: null });
    await sleep(250);
    await q(gst, ([c, p]) => window.__trace(c, p), [gc, pile]);
    const gap = [0, 40, -40][k % 3], at = Date.now() + 500; // ゲストが遅い・早いも混ぜる（ホストの端末では自分の手がすぐ通るので、50ms 以内ならいつもホストの札が残る）
    const [th, tg] = await Promise.all([q(host, ([c, p, t]) => window.__play(c, p, t), [hc, pile, at]), q(gst, ([c, p, t]) => window.__play(c, p, t), [gc, pile, at + gap])]);
    if (k === 1) { await waitFor(gst, () => window.__tr.some((x) => x.run && x.at), null, 4000); await shot(gst, 'speed-bounce'); }
    await sleep(1500);
    const tr = await q(gst, () => { window.__tid++; return window.__tr; }), gone = tr.findIndex((x) => x.t >= tg && !x.at), back = tr.findIndex((x, i) => i > gone && gone >= 0 && x.at), L = back < 0 ? [] : tr.slice(back), run = L.filter((x) => x.run);
    const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), end = L.at(-1)?.at, D = end ? d(L[0].pile, end) : 0;
    const v = { k, diff: tg - th, onPile: gone >= 0, backMs: back < 0 ? null : tr[back].t - tg, first: run.length ? Math.round(d(run[0].at, run[0].pile)) : null, D: Math.round(D), n: run.length, ms: run.length ? run.at(-1).t - run[0].t : 0, again: run.slice(1).filter((x, i) => d(x.at, x.pile) < d(run[i].at, run[i].pile) - D * 0.15).length };
    v.good = v.onPile && run.length >= 8 && v.first < D * 0.3 && v.ms > 400 && v.ms < 900 && v.again === 0; // again: 途中で台札の所へ戻ってやり直した回数
    if (v.good) bounced++;
    const st = await Promise.all(pages.map((p) => q(p, ([pile, G, gc]) => ({ top: window.__s.piles[pile].at(-1), mine: window.__s.fields[G].includes(gc), all: JSON.stringify(window.__s) }), [pile, G, gc])));
    v.same = st[0].all === st[1].all;
    ok(`1 ${k + 1}回目（差 ${v.diff}ms）: 先に出した札が2台とも台札に残り、遅れた札は手元に戻る`, Math.abs(v.diff) <= 50 && st.every((x) => x.top === hc && x.mine) && v.same, { v, st: st.map((x) => [x.top, x.mine]) });
    ok(`2 ${k + 1}回目: 戻った札が、台札の所から手元へはね返る`, v.good, v);
    // はね返った札を、もう1つの台札へ出す
    await q(gst, ([c, p]) => window.__play(c, p, Date.now() + 200), [gc, 1 - pile]);
    const again = await Promise.all(pages.map((p) => waitFor(p, ([p1, c]) => window.__s.piles[p1].at(-1) === c, [1 - pile, gc], 4000)));
    ok(`3 ${k + 1}回目: 戻った札をまた出せて、そのあと2台の局面が同じ`, again.every(Boolean) && (await same(ctx, 3000)), again);
    out.rounds.push(v);
  }
  out.bounced = bounced;
  ok('4 10回とも、はね返りが出ないまま札だけ戻る回が無い', bounced === 10, out.rounds.filter((x) => !x.good));
  return out;
}

/* ---------- 待合室から戻ったときに、見ていなかった手の演出と音が出ない ---------- */
// 鳴らした音（AudioBufferSourceNode と音のタグ）・技の帯・画面に重ねた写し・盤の中の動きを書き留める（盤そのものがふわっと出る画面の切り替えは数えない）
const armShow = (p) => q(p, () => {
  window.__snd = []; window.__cut = []; window.__ani = [];
  const st = AudioBufferSourceNode.prototype.start, pl = HTMLMediaElement.prototype.play;
  AudioBufferSourceNode.prototype.start = function () { window.__snd.push([Date.now(), Math.round((this.buffer?.duration ?? 0) * 1000)]); return st.apply(this, arguments); };
  HTMLMediaElement.prototype.play = function () { window.__snd.push([Date.now(), 'tag']); return pl.apply(this, arguments); };
  new MutationObserver((L) => { for (const m of L) for (const e of m.addedNodes) if (e.nodeType === 1) { const c = e.matches?.('.cut-fx, .turn-fx') ? e : e.querySelector?.('.cut-fx, .turn-fx'); if (c) window.__cut.push([Date.now(), c.textContent]); } }).observe(document.body, { subtree: true, childList: true });
  const f = () => { for (const a of document.getAnimations()) { const e = a.effect?.target; if (!e || e.id === 'board' || a.playState !== 'running' || a.transitionProperty || a.__seen || !(e.closest('#board') || e.matches('.fly-ghost, .mm-fly, .db-flyc'))) continue; a.__seen = true; window.__ani.push([Date.now(), a.animationName || '台本の動き', String(e.className?.baseVal ?? e.className).slice(0, 40)]); } requestAnimationFrame(f); };
  requestAnimationFrame(f);
});
const shown = (p, t0) => q(p, (t0) => ({ snd: window.__snd.filter((x) => x[0] >= t0), cut: window.__cut.filter((x) => x[0] >= t0), ani: window.__ani.filter((x) => x[0] >= t0) }), t0);
const now = (p) => q(p, () => Date.now());
// ゲストが待合室へ → play() で手が進む → 盤へ戻る（そのあと3秒、新しい手は来ない）
async function awayAndBack(ctx, play) {
  const { ok, sleep, shot, menu, host, guests: [gst] } = ctx;
  await menu(gst, '待合室へ');
  await gst.click('[role=alertdialog] button:has-text("待合室へ")');
  ok('前提: ゲストが対局の途中で待合室へ行った', await waitFor(gst, () => document.querySelector('#board')?.classList.contains('lobby'), null, 5000));
  await sleep(700);
  const len = await q(host, () => window.__s.step), t1 = await now(host);
  await play();
  await sleep(1500);
  const seen = await shown(host, t1), moved = await q(host, (a) => window.__s.step - a, len), t2 = await now(gst);
  await gst.click('button:has-text("対局の画面に戻る")');
  const back = await waitFor(gst, () => !document.querySelector('#board')?.classList.contains('lobby') && !!document.querySelector('#board')?.firstElementChild, null, 7000);
  await sleep(250); await shot(gst, 'lobby-back');
  await sleep(2750);
  const v = await shown(gst, t2);
  ok('前提: 待合室にいる間に2手以上進み、ホストの画面ではその演出と音が出ていた', moved >= 2 && seen.snd.length >= 1 && seen.ani.length >= 1, { moved, seen });
  ok('1 盤へ戻ったとき、見ていなかった手の音が鳴らない', back && v.snd.length === 0, v.snd);
  ok('2 盤へ戻ったとき、技の帯も、飛ぶ札・動く物も出ない', v.cut.length === 0 && v.ani.length === 0, v);
  ok('3 盤は最後の形で出る（2台の局面が同じ）', await same(ctx, 3000));
  return { moved, host: { snd: seen.snd.length, cut: seen.cut.map((x) => x[1]), ani: seen.ani.length }, guest: { snd: v.snd.length, cut: v.cut.length, ani: v.ani.length } };
}

async function lobbyDaifugo(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx;
  await fromFn(ctx, (s) => s, async () => { for (const p of pages) await armShow(p); await q(host, () => { window.__G.cpu = (s) => (window.__stop || !s.field ? null : { t: 'pass' }); window.__G.cpuDelay = () => 400; }); });
  const H = await seatOf(host), G = await seatOf(gst), n = await q(host, () => window.__s.n), C = [...Array(n).keys()].find((p) => p !== H && p !== G);
  // ゲストには、革命の5に勝てる 4 を4枚持たせる（出せる組が無いと、戻ってすぐ自動でパスして、それが新しい手になる）
  const four = (k) => ['h', 's', 'd', 'c'].map((x) => x + k), hands = Array.from({ length: n }, () => []);
  hands[H] = [...four(5), ...four(6), ...four(7), 'h3', 's9'];
  hands[G] = [...four(4), 'd3', 'd9', 'd10', 'd11', 'd12']; hands[C] = ['c9', 'c10', 'c11', 'c12', 'c13', 'c1', 'h10', 'h11'];
  await jump(ctx, { hands, field: null, by: null, passed: Array(n).fill(false), turn: H, rev: false, back: false, lock: null, out: [], last: null, phase: 'play' });
  await sleep(600);
  // 1枚の手（普通の札）のあと、革命（4枚）を出す。革命を最後の手にするため、そのあと CPU は止める
  const out = await awayAndBack(ctx, async () => {
    await act({ ...ctx, pages: [host] }, host, { t: 'play', cards: ['h3'] });
    await waitFor(host, (H) => window.__s.turn === H && !window.__s.field, H, 9000); // CPU 2人分が通して、場が流れる
    await sleep(1200);
    await q(host, () => { window.__stop = true; });
    await act({ ...ctx, pages: [host] }, host, { t: 'play', cards: ['h5', 's5', 'd5', 'c5'] });
  });
  ok('前提: ホストの画面では「革命」の帯が出ていた', out.host.cut.some((x) => x.includes('革命')), out.host);
  ok('4 革命のあとの卓の色と、場の4枚が出ている', await q(gst, () => window.__s.rev && document.querySelectorAll('.df-field .pcard').length === 4), await q(gst, () => document.querySelector('.df-field')?.className));
  // そのあとの新しい手: 全員が通し、ホストが革命返しを出す
  await q(host, () => { window.__stop = false; });
  for (let k = 0; k < 20 && !(await q(host, (H) => window.__s.turn === H && !window.__s.field, H)); k++) { await q(gst, () => { if (window.__o.canMove && window.__s.turn === window.__o.me) window.__o.onMove({ t: 'pass' }); }); await sleep(300); }
  await sleep(1300);
  const t3 = await now(gst);
  await act(ctx, host, { t: 'play', cards: ['h6', 's6', 'd6', 'c6'] });
  await sleep(500); await shot(gst, 'lobby-next');
  await sleep(900);
  const v = await shown(gst, t3);
  ok('5 そのあとの新しい手では、札が飛び、帯が出て、音が鳴る', v.snd.length >= 1 && v.cut.some((x) => x[1].includes('革命')) && v.ani.filter((x) => x[1] === '台本の動き').length >= 4, v);
  return { ...out, next: { snd: v.snd.length, cut: v.cut.map((x) => x[1]), ani: v.ani.length } };
}

async function lobbyKaidan(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx;
  await fromFn(ctx, (s) => s, async () => { for (const p of pages) await armShow(p); await q(host, () => { window.__G.cpu = (s, p) => ({ t: 'pick', r: s.r, v: window.__v ?? 'g' }); window.__G.cpuDelay = () => 300; }); });
  const H = await seatOf(host);
  const pick = async (v, others, guestToo) => {
    const r = await q(host, (o) => { window.__v = o; return window.__s.r; }, others);
    await q(host, ([v, r]) => window.__o.onMove({ t: 'pick', r, v }), [v, r]);
    if (guestToo) await q(gst, ([v, r]) => window.__o.onMove({ t: 'pick', r, v }), [others, r]);
    await waitFor(host, (r) => window.__s.r > r, r, 6000);
  };
  const t0 = await now(gst);
  await pick('p', 'g', true); // 1回目はみんなが盤を見ている
  await sleep(2600);
  const first = await shown(gst, t0);
  ok('前提: 盤を見ている間の手では、ゲストの画面でも動いて音が鳴る', first.snd.length >= 1 && first.ani.length >= 1, first);
  const out = await awayAndBack(ctx, async () => { await pick('p', 'g', false); await sleep(2300); });
  const at = await q(gst, (H) => ({ pos: window.__s.pos[H], txt: [...document.querySelectorAll('.kd-num')].map((e) => e.textContent), chant: document.querySelector('.kd-chant')?.textContent }), H);
  ok('4 コマと段の数は、上ったあとの形（12段）', at.pos === 12 && at.txt.some((x) => x.startsWith('12/')), at);
  const t3 = await now(gst);
  await pick('p', 'g', true);
  await sleep(700); await shot(gst, 'lobby-next');
  await sleep(1900);
  const v = await shown(gst, t3);
  ok('5 そのあとの新しい手では、コマが跳ねて音が鳴る', v.snd.length >= 1 && v.ani.some((x) => /kd-piece/.test(x[2])), v);
  return { ...out, next: { snd: v.snd.length, ani: v.ani.length } };
}

async function lobbyMemory(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx;
  await fromFn(ctx, (s) => s, async () => { for (const p of pages) await armShow(p); await q(host, () => { window.__G.cpu = () => null; window.__G.cpuDelay = () => 300; }); });
  const H = await seatOf(host);
  await jump(ctx, { turn: H, open: [], streak: 0 });
  // 同じ数字の2枚をめくる（取れるので、番は続く）
  const pair = async (p2 = [host]) => {
    const L = await q(host, () => { const s = window.__s, left = s.cards.map((c, i) => [Number(c.slice(1)), i]).filter(([, i]) => s.taken[i] === null), a = left[0], b = left.find((x) => x !== a && x[0] === a[0]); return [a[1], b[1]]; });
    for (const i of L) { await act({ ...ctx, pages: p2 }, host, { t: 'flip', i }); await sleep(500); }
    return L;
  };
  const t0 = await now(gst);
  await pair(pages); await sleep(1400);
  const first = await shown(gst, t0);
  ok('前提: 盤を見ている間の手では、ゲストの画面でも札が返って飛び、音が鳴る', first.snd.length >= 2 && first.ani.some((x) => /mm-fly/.test(x[2])), first);
  const out = await awayAndBack(ctx, async () => { await pair(); await pair(); });
  const at = await q(gst, (H) => ({ n: window.__s.scores[H], txt: [...document.querySelectorAll('.mm-score')].map((e) => e.textContent), taken: document.querySelectorAll('.mm-grid .taken').length }), H);
  ok('4 取った組の数と、取った札の見た目は最後の形（3組・6枚）', at.n === 3 && at.taken === 6 && at.txt.includes('3組'), at);
  const t3 = await now(gst);
  await pair(pages);
  await shot(gst, 'lobby-next'); await sleep(1400);
  const v = await shown(gst, t3);
  ok('5 そのあとの新しい手では、札が返って飛び、音が鳴る', v.snd.length >= 2 && v.ani.some((x) => /mm-fly/.test(x[2])), v);
  return { ...out, next: { snd: v.snd.length, ani: v.ani.length } };
}

/* ---------- 麻雀 ---------- */
// 1局の局面を作る。牌は種類の番号（萬 0〜8・筒 9〜17・索 18〜26・東南西北白發中 27〜33）。hands = 席ごとの手牌、draws = start の席から順に引く牌（鳴きが無ければ i 番目は (start + i) % 4 の席）。
// ドラの表示牌は中（ドラは白。だれも持たない）。1巡目の特別な役（地和 など）が付かないよう、1回ずつ切ったあとの形にする
async function mjJump(ctx, { hands, start = 0, draws, more = {}, ...extra }) {
  const left = Array.from({ length: 34 }, (_, k) => [k * 4, k * 4 + 3, k * 4 + 2, k * 4 + 1]); // 赤い五（いちばん小さい番号）は最後に使う
  const take = (k) => { const id = left[k].pop(); if (id === undefined) throw new Error(`牌が足りない: ${k}`); return id; };
  const H = hands.map((L) => L.map(take)), D = draws.map(take), rest = left.flat(), zero = (v) => Array.from({ length: 4 }, () => structuredClone(v));
  if (H.some((x) => x.length !== 13) || rest.at(-1) >> 2 !== 33) throw new Error('手牌は13枚ずつ・中を1枚残す');
  const h = { wall: [...H.flat(), ...D, ...rest], L: 136, draw: 53, rinshan: 0, kans: 0, hands: H, melds: zero([]), nuki: zero([]), rivers: zero([]), riichi: zero(0), ippatsu: zero(false), furitenTemp: zero(false), furitenRiichi: zero(false), waits: zero([]), discards: zero(1), draws: zero(1), noCalls: true, turn: start, phase: 'turn', drawn: D[0], afterKan: false, kuikae: [], claim: null, riichiPending: null, end: null, acks: [], ...more };
  h.waits = await q(ctx.host, async (h) => { const { _test: T } = await import(new URL('js/games/mahjong.js', location.href).href); return h.hands.map((_, p) => T.waitsOf({ ...window.__s, h }, p)); }, h);
  H[start].push(D[0]);
  const seq = await q(ctx.host, () => window.__s.seq);
  await jump(ctx, { h, seq: seq + 1, over: false, ranking: null, ...extra });
}
// 1本ごとの用意: CPU は引いた牌をそのまま切り、鳴かない・ロンしない（window.__say があればそれに従う）。人の席も window.__auto の間は引いた牌を切る。下の段の問いと、その牌に自分ができることを書き留める
const mjArm = async (ctx, pages = ctx.pages) => {
  for (const p of pages) await q(p, () => {
    let cut = null, was = '';
    setInterval(() => { const s = window.__s, o = window.__o; if (!window.__auto || !s?.h || s.h.phase !== 'turn' || s.h.turn !== o.me || !o.canMove || cut === s.seq) return; cut = s.seq; o.onMove({ a: 'd', t: s.h.drawn, n: s.seq }); }, 100);
    window.__log = [];
    const f = () => { const s = window.__s, me = window.__o?.me; if (s?.h) { const c = s.h.claim, b = [...document.querySelectorAll('.mj-actions button')].map((e) => e.textContent), hint = document.querySelector('.mj-hint')?.textContent ?? '', k = JSON.stringify([s.seq, b, hint]); if (k !== was) { was = k; window.__log.push({ t: Date.now(), cut: s.h.rivers.reduce((a, r) => a + r.length, 0), phase: s.h.phase, b, hint, opt: c?.options[me] ?? null }); } } requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
};
const mjCpu = (ctx) => q(ctx.host, () => {
  const G = window.__G;
  window.__claims = {};
  G.cpu = (s, p) => { const h = s.h; if (h.phase === 'end') return { a: 'ok', n: s.seq }; if (!window.__go) return null; const say = window.__say?.(s, p); if (say) return { ...say, n: s.seq }; return h.phase === 'claim' ? { a: 'pass', n: s.seq } : { a: 'd', t: h.drawn, n: s.seq }; };
  G.cpuDelay = () => 250;
  const r0 = G.render;
  G.render = function (root, s) { if (root?.isConnected && s?.h?.claim) window.__claims[s.h.rivers.reduce((a, r) => a + r.length, 0)] = s.h.claim.options; return r0.apply(this, arguments); };
});
const cuts = (p) => q(p, () => window.__s.h.rivers.reduce((a, r) => a + r.length, 0));
const mjBtn = (p) => q(p, () => { const b = [...document.querySelectorAll('#board button')].find((e) => /鳴きなし/.test(e.textContent)); return b ? [b.textContent, b.getAttribute('aria-pressed')] : null; });

async function mjNoCall(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx, out = {};
  await fromFn(ctx, (s) => s, () => mjCpu(ctx));
  const H = await seatOf(host), G = await seatOf(gst), prev = (p) => (p + 3) % 4, C = [0, 1, 2, 3].filter((p) => p !== H && p !== G);
  const b0 = await Promise.all(pages.map(mjBtn));
  await gst.click('#board button:has-text("鳴きなし")');
  await sleep(300);
  const b1 = await Promise.all(pages.map(mjBtn));
  ok('1 ゲストが「鳴きなし」を押すと、ゲストの画面だけが「鳴きなし中」になる', JSON.stringify(b0) === '[["鳴きなし","false"],["鳴きなし","false"]]' && JSON.stringify(b1) === '[["鳴きなし","false"],["🙅 鳴きなし中","true"]]', { b0, b1 });
  await gst.reload();
  await gst.waitForSelector('#board .mj-table', { timeout: 20000 });
  await grabState(gst, 'mahjong'); await armStamp(gst); await armSet(gst);
  await sleep(1500);
  const b2 = await mjBtn(gst);
  ok('2 ゲストが読み込み直して同じ席に戻っても、付いたまま', b2?.[1] === 'true' && /鳴きなし中/.test(b2[0]), b2);
  if (b2?.[1] !== 'true') return out; // このあとは、付いていないと聞かれたまま止まる
  await mjArm(ctx);
  // ゲスト: 1〜9筒・二萬の対子・6索7索（5索・8索でロンできる一気通貫）。ホスト: 1〜7萬・2筒5筒8筒の対子。ゲストの前の席が筒子を切ればチー、ホストの前の席が萬子を切ればホストがチーできる
  const hands = [];
  hands[H] = [0, 1, 2, 3, 4, 5, 6, 10, 10, 13, 13, 16, 16]; hands[G] = [9, 10, 11, 12, 13, 14, 15, 16, 17, 1, 1, 23, 24];
  hands[C[0]] = [18, 18, 18, 19, 19, 19, 20, 20, 20, 21, 21, 21, 26]; hands[C[1]] = [7, 7, 7, 8, 8, 8, 26, 26, 26, 0, 0, 2, 2];
  const draws = [], at = {}, fill = [27, 28, 29, 30, 31, 32]; let nf = 0;
  const put = (tag, by, k) => { while (draws.length % 4 !== by) draws.push(fill[nf++ % 6]); at[tag] = draws.length + 1; draws.push(k); }; // at = その牌が切られたときの、場の捨て牌の数
  const both = prev(G) !== H; // ゲストの前がホストのときは、ホストの前の席の二萬（ホストがチー・ゲストがポン）で2人とも鳴ける形にする
  put('gOnly', prev(G), 12); put('hOnly', prev(H), 3); put('both', both ? prev(G) : prev(H), both ? 10 : 1); put('ronPass', prev(G), 22);
  put('on1', prev(H), 3); put('on2', prev(G), both ? 13 : 12); put('ron', C[0], 25);
  while (draws.length < 40) draws.push(fill[nf++ % 6] ?? 27);
  draws.length = Math.min(draws.length, at.ron + 1);
  await q(host, () => { window.__go = true; });
  for (const p of pages) await q(p, () => { window.__auto = true; });
  await mjJump(ctx, { hands, draws });
  const logs = (p, n) => q(p, (n) => window.__log.filter((x) => x.cut === n && x.phase === 'claim'), n);
  const opts = (n) => q(host, (n) => window.__claims[n] ?? null, n);
  const passed = (n, ms = 9000) => waitFor(host, (n) => window.__s.h.rivers.reduce((a, r) => a + r.length, 0) > n, n, ms);
  const asked = (p, n) => waitFor(p, (n) => window.__s.h.phase === 'claim' && window.__s.h.rivers.reduce((a, r) => a + r.length, 0) === n && [...document.querySelectorAll('.mj-actions button')].some((e) => e.textContent === '見送る'), n, 30000);
  const went = (L) => L.every((x) => x.b.length === 0);
  // ゲストだけが鳴ける牌
  const went1 = await passed(at.gOnly, 20000);
  ok('3 ゲストだけが鳴ける牌のあと、止まらずに進む', went1, await logs(gst, at.gOnly));
  if (!went1) return out;
  let o = await opts(at.gOnly), L = await logs(gst, at.gOnly);
  out.gOnly = { o, L };
  ok('3 ゲストだけが鳴ける牌では、ゲストに何も聞かずに次の番へ進む', JSON.stringify(Object.keys(o ?? {})) === JSON.stringify([String(G)]) && o[G].includes('chi') && went(L), out.gOnly);
  // ホストだけが鳴ける牌
  ok('4 ホストには今までどおり「チー・見送る」が出る', await asked(host, at.hOnly), await logs(host, at.hOnly));
  const hb = (await logs(host, at.hOnly)).at(-1)?.b ?? [];
  ok('4 ホストの問いにチーのボタンがある', hb.some((x) => x.startsWith('チー')) && hb.includes('見送る'), hb);
  await host.click('.mj-actions button:has-text("見送る")');
  // 2人とも鳴ける牌
  ok('前提: 2人とも鳴ける牌でホストが聞かれる', await asked(host, at.both));
  await sleep(900);
  o = await opts(at.both); L = await logs(gst, at.both);
  const wait = await q(gst, () => ({ hint: document.querySelector('.mj-hint')?.textContent, st: document.querySelector('#status .status-main')?.textContent, done: window.__s.h.claim?.responses[window.__o.me]?.a }));
  await shot(gst, 'nocall-wait'); await shot(host, 'nocall-asked');
  out.both = { o, L, wait };
  ok('5 2人とも鳴ける牌では、ゲストは聞かれずに見送り、ホストの返事を待つ', o[G] && o[H] && went(L) && wait.done === 'pass' && /待っています/.test(wait.hint), out.both);
  await host.click('.mj-actions button:has-text("見送る")');
  ok('5 ホストが見送ると進む', await passed(at.both));
  // ロンできる牌（チーもできる）
  ok('6 ロンできる牌では、ゲストにも聞かれる', await asked(gst, at.ronPass));
  L = (await logs(gst, at.ronPass)).at(-1)?.b; o = await opts(at.ronPass);
  await shot(gst, 'nocall-ron');
  ok('6 聞かれるのは「ロン・見送る」だけ（チーできても、チーのボタンは出ない）', JSON.stringify(L) === '["ロン","見送る"]' && o[G].includes('chi') && o[G].includes('ron'), { L, o });
  // ホストも付ける（ゲストが聞かれていて、場が止まっている間に）
  await host.click('#board button:has-text("鳴きなし")');
  ok('前提: ホストも「鳴きなし中」になる', /鳴きなし中/.test((await mjBtn(host))?.[0] ?? '') && (await cuts(host)) === at.ronPass, { b: await mjBtn(host), n: await cuts(host), at });
  await gst.click('.mj-actions button:has-text("見送る")');
  ok('6 見送ると進む', await passed(at.ronPass));
  const t0 = Date.now(), past = await passed(at.on2, 30000), took = Date.now() - t0;
  const o1 = await opts(at.on1), o2 = await opts(at.on2), LL = [...await logs(host, at.on1), ...await logs(gst, at.on1), ...await logs(host, at.on2), ...await logs(gst, at.on2)];
  out.on = { o1, o2, took, turns: at.on2 - at.ronPass };
  ok('7 2人とも付けると、どちらも聞かれずに見送り、止まらずに進む', past && o1?.[H] && o2?.[G] && (!both || o2[H]) && went(LL), { ...out.on, LL });
  // もう一度ロンできる牌
  ok('前提: もう一度ロンできる牌で聞かれる', await asked(gst, at.ron));
  await gst.click('.mj-actions button:has-text("ロン")');
  const end = await Promise.all(pages.map((p) => waitFor(p, () => window.__s.h.end?.type === 'ron', null, 6000)));
  ok('8 ゲストがロンで和了り、2台の局面が同じ', end.every(Boolean) && (await same(ctx)) && (await q(host, () => window.__s.h.end.winner)) === G, end);
  out.hint = await q(gst, () => window.__log.map((x, i, a) => [/鳴きなし: /.test(x.hint), (a[i + 1]?.t ?? x.t) - x.t]).filter((x) => x[0]).map((x) => x[1])); // 「鳴きなし: 見送りました」が出ていた長さ（ms）
  for (const p of pages) { await p.click('#board button:has-text("最終結果へ")', { timeout: 9000 }); }
  const st = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__stamp, null, 12000)));
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ stamp: window.__stamp, scores: window.__s.scores, rank: window.__s.ranking, txt: document.querySelector('#status .status-main')?.textContent ?? '' }))));
  ok('9 最後の結果まで進み、判子と順位が2台でそろう', st.every(Boolean) && JSON.stringify([fin[0].scores, fin[0].rank]) === JSON.stringify([fin[1].scores, fin[1].rank]) && fin[0].rank[0] === G && /勝ち/.test(fin[1].stamp) && !/勝ち/.test(fin[0].stamp), fin);
  return out;
}

async function mjWare(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx, out = {};
  await fromFn(ctx, (s) => s, () => mjCpu(ctx));
  const H = await seatOf(host), G = await seatOf(gst);
  await mjArm(ctx);
  const d = await Promise.all(pages.map((p) => q(p, () => ({ dice: window.__s.h.dice, ware: window.__s.h.ware }))));
  const W = d[0].ware, more = { dice: d[0].dice, ware: W };
  ok('前提: 2台で同じ人が割れ目', JSON.stringify(d[0]) === JSON.stringify(d[1]) && W >= 0 && W < 4, d);
  await q(host, () => { window.__go = true; });
  for (const p of pages) await q(p, () => { window.__auto = true; });
  // 和了る人: 1〜9筒・二萬の対子・6索7索（一気通貫・平和）。ほかの人は鳴けない・和了れない手
  const win = [9, 10, 11, 12, 13, 14, 15, 16, 17, 1, 1, 23, 24], no = [[0, 0, 0, 3, 3, 3, 6, 6, 6, 18, 18, 21, 21], [2, 2, 2, 5, 5, 5, 8, 8, 8, 19, 19, 26, 26], [4, 4, 4, 7, 7, 7, 20, 20, 20, 18, 18, 21, 21]];
  const handsFor = (w) => { const L = []; let i = 0; for (let p = 0; p < 4; p++) L[p] = p === w ? win : no[i++]; return L; };
  // 結果の欄が動き終わってから、点・矢印・「×2」を読む
  const panel = async (p) => {
    await waitFor(p, () => { const b = document.querySelector('.mj-flow'); return b && document.querySelector('#board').getAnimations({ subtree: true }).every((a) => a.playState !== 'running') && [...document.querySelectorAll('.mj-pts')].every((e) => e.textContent === e.dataset.v); }, null, 16000);
    return q(p, () => { const num = (t) => Number(t.replace(/[^\d−-]/g, '').replace('−', '-')), vis = (e) => { const c = getComputedStyle(e); return c.visibility !== 'hidden' && Number(c.opacity) > 0.9; }; return { x2: [...document.querySelectorAll('.mj-x2')].filter(vis).length, pay: [...document.querySelectorAll('.mj-alab:not(.pre)')].filter(vis).map((e) => num(e.textContent)).sort((a, b) => a - b), was: [...document.querySelectorAll('.mj-alab.pre')].filter(vis).length, d: [...document.querySelectorAll('.mj-fdelta')].map((e) => num(e.textContent)).sort((a, b) => a - b), pts: [...document.querySelectorAll('.mj-fseat .mj-pts')].map((e) => num(e.textContent)).sort((a, b) => a - b), seat: document.querySelectorAll('.mj-fseat.ware').length, title: document.querySelector('.mj-sum')?.textContent.replace(/\s+/g, ' ') }; });
  };
  const see = async (label, w, want) => {
    const got = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__s.h.end, null, 12000)));
    const e = await q(host, () => ({ ...window.__s.h.end, scores: window.__s.scores })), v = await Promise.all(pages.map(panel));
    out[label] = { e: { type: e.type, w: e.winner, from: e.from, han: e.han, fu: e.fu, d: e.deltas, plain: e.plain, ware: e.ware, scores: e.scores }, v };
    const pay = e.deltas.filter((x) => x < 0).map((x) => -x).sort((a, b) => a - b), plus = (L) => L.slice().sort((a, b) => a - b);
    ok(`1 ${label}: 割れ目がかかわる払いだけが2倍（本場はそのまま）になり、2台の局面が同じ`, got.every(Boolean) && e.winner === w && JSON.stringify(e.deltas) === JSON.stringify(want.d) && (await same(ctx)), { want, ...out[label].e });
    ok(`2 ${label}: 両方の画面に「×2」と2倍の点・増減・新しい点が同じに出る`, v.every((x) => x.x2 === want.x2 && JSON.stringify(x.pay) === JSON.stringify(pay) && JSON.stringify(x.d) === JSON.stringify(plus(e.deltas.filter(Boolean))) && JSON.stringify(x.pts) === JSON.stringify(plus(e.scores)) && x.seat === 1 && x.was === 0), v);
    for (const [i, p] of pages.entries()) await shot(p, `ware-${label}-${i ? 'g' : 'h'}`);
  };
  // 割れ目の人の放銃: 人（割れ目でないほう）が 5索 でロン。1本場・供託1本。3翻30符 = 3900点（親は 5800点）
  const w1 = H === W ? G : H, P1 = H === W ? gst : host, one = w1 === 0 ? 5800 : 3900;
  const draws = []; while (draws.length % 4 !== W) draws.push(27 + draws.length); draws.push(22, 31);
  await mjJump(ctx, { hands: handsFor(w1), draws, more, honba: 1, kyotaku: 1, scores: [25000, 25000, 25000, 24000] });
  ok('前提: 人がロンを聞かれる', await waitFor(P1, () => [...document.querySelectorAll('.mj-actions button')].some((e) => e.textContent === 'ロン'), null, 12000));
  await P1.click('.mj-actions button:has-text("ロン")');
  const d1 = [0, 0, 0, 0]; d1[W] = -(one * 2 + 300); d1[w1] = one * 2 + 300 + 1000;
  await see('割れ目の放銃', w1, { d: d1, x2: 1 });
  // 割れ目の人のツモ: 全員が2倍払う。4翻20符 = 子 1300点・親 2600点（親の和了は 2600点ずつ）
  await q(host, () => { window.__say = (s) => (s.h.phase === 'turn' && s.h.drawn >> 2 === 22 ? { a: 'tsumo' } : null); });
  const PW = W === H ? host : W === G ? gst : null, d2 = [0, 1, 2, 3].map((p) => (p === W ? 0 : -(W === 0 || p === 0 ? 2600 : 1300) * 2)); d2[W] = -d2.reduce((a, b) => a + b, 0);
  for (const p of pages) await q(p, () => { window.__auto = window.__s.h.ware !== window.__o.me; }); // 割れ目が人なら、自分でツモを押す
  const draws2 = Array.from({ length: W }, (_, i) => 27 + i); // 割れ目の席まで、字牌を1枚ずつ切る
  await mjJump(ctx, { hands: handsFor(W), draws: [...draws2, 22, 31], more, honba: 0, kyotaku: 0, scores: [25000, 25000, 25000, 25000] });
  if (PW) await PW.click('.mj-actions button:has-text("ツモ")', { timeout: 12000 });
  await see('割れ目のツモ', W, { d: d2, x2: 3 });
  // 最終結果まで。見終わった和了の欄（役・点・矢印）が、もう一度はじめから1つずつ出直さないことも、描き替えごとに見る
  for (const p of pages) await q(p, () => { window.__hid = []; const f = () => { const b = document.querySelector('.mj-end'); if (window.__s.over && b) window.__hid.push([...b.querySelectorAll('.mj-yaku li, .mj-sum, .mj-end-hand > *')].filter((e) => Number(getComputedStyle(e).opacity) < 0.9).length); requestAnimationFrame(f); }; requestAnimationFrame(f); });
  for (const p of pages) await p.click('#board button:has-text("最終結果へ")', { timeout: 9000 });
  const st = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__stamp, null, 12000)));
  await sleep(500);
  const hid = await Promise.all(pages.map((p) => q(p, () => ({ n: window.__hid.length, hid: window.__hid.filter(Boolean).length, max: Math.max(0, ...window.__hid) }))));
  ok('4 最終結果の画面で、見終わった和了の欄が消えて出直さない', hid.every((x) => x.n > 10 && x.hid === 0), hid);
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, stamp: window.__stamp, scores: window.__s.scores, rank: window.__s.ranking, txt: document.querySelector('#status .status-main')?.textContent.replace(/\s+/g, ' ') ?? '' }))));
  await shot(gst, 'ware-final');
  // 結果の下の点の線（main.js の appendTrail）: 割れ目のツモでは、いつもだれか2人以上が同じ点で並ぶ
  const dots = await Promise.all(pages.map((p) => q(p, () => { const C = [...document.querySelectorAll('.trail-svg circle')], n = (e, k) => Number(e.getAttribute(k)); return [...document.querySelectorAll('.tr-name')].map((t) => { const near = C.filter((c) => Math.abs(n(c, 'cy') - (n(t, 'y') - 4)) < 6); return [t.textContent, t.getAttribute('fill'), near.at(-1)?.getAttribute('fill') ?? null]; }); })));
  ok('5 点の線の名前の横の丸が、その人の色', dots.every((L) => L.length === 4 && L.every((x) => x[1] === x[2])), dots);
  out.fin = fin;
  ok('3 順位・点・結果の文が2台で同じになり、判子がその人の勝ち負けに合う', st.every(Boolean) && JSON.stringify([fin[0].scores, fin[0].rank]) === JSON.stringify([fin[1].scores, fin[1].rank]) && fin[0].rank[0] === W && fin.every((x) => /勝ち/.test(x.stamp) === (x.me === W) && x.scores.every((v) => x.txt.includes(v.toLocaleString()))), fin);
  return out;
}

/* ---------- ビリヤードの15個（エイトボール） ---------- */
// 番の人（画面 p）の台を、ねらう向きと逆へ本当に引いて離す（len = 台の幅の何倍引くか）。手は、打った人の画面で玉が止まってから送られる
async function pull(ctx, p, [dx, dy], len) {
  const c = await p.$('.ac-canvas');
  await c.scrollIntoViewIfNeeded();
  const b = await c.boundingBox(), x = b.x + b.width / 2, y = b.y + Math.min(b.height / 2, 300), n = await q(p, () => window.__s.shots);
  await p.mouse.move(x, y); await p.mouse.down();
  for (let i = 1; i <= 12; i++) { await p.mouse.move(x - (dx * len * b.width * i) / 12, y - (dy * len * b.width * i) / 12); await ctx.sleep(25); }
  await p.mouse.up();
  const got = await Promise.all(ctx.pages.map((x) => waitFor(x, (n) => window.__s.shots > n, n, 15000)));
  ctx.ok(`前提: ${n + 1}打目が両方の画面に届く`, got.every(Boolean), got);
}
// 玉の置き場所（台の横幅 = 10000）から始める。group = [席0の組, 席1の組]（0 = 1〜7番・1 = 9〜15番）
const blJump = (ctx, turn, balls, group) => jump(ctx, { balls, group, got: group.map((g) => 7 - balls.filter(([id]) => (g === 0 ? id >= 1 && id <= 7 : id >= 9)).length), turn, hand: false, shots: 12, last: null, winner: null });
const blEnd = async (ctx, label, win, want) => {
  const { ok, sleep, shot, pages } = ctx;
  const st = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__stamp, null, 15000)));
  await sleep(500);
  const v = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, w: window.__s.winner, stamp: window.__stamp, txt: document.querySelector('#status .status-main')?.textContent.replace(/\s+/g, ' ') ?? '', tray: [...document.querySelectorAll('.bl-tray')].map((e) => e.getAttribute('aria-label')), info: document.querySelector('.bl-info')?.textContent ?? '' }))));
  for (const [i, p] of pages.entries()) await shot(p, `${label}-${i ? 'g' : 'h'}`);
  ok(`3 ${label}: 2台の局面が同じで、勝った人・判子・結果の文がそれぞれの側から合っている`, st.every(Boolean) && (await same(ctx)) && v.every((x) => x.w === win && /勝ち/.test(x.stamp) === (x.me === win) && x.txt.includes(want[x.me === win ? 0 : 1])), v);
  return v;
};
const rearm = async (ctx) => { for (const p of ctx.pages) { await q(p, () => { window.__stamp = null; }); await armStamp(p); } };

async function blEight(ctx) {
  const { ok, sleep, shot, pages, host, guests: [gst] } = ctx, out = {};
  await fromFn(ctx, (s) => s);
  const H = await seatOf(host), G = await seatOf(gst), group = G === 0 ? [0, 1] : [1, 0]; // ゲストが 1〜7番
  // 手玉 → 3番 → 右のまん中のポケット。手玉は3番の所で止まるので、そのまま左の8番を左のまん中のポケットへ
  await blJump(ctx, G, [[0, 3000, 9500], [3, 5000, 9500], [8, 2100, 9500], [9, 2000, 3000], [10, 3500, 3000], [11, 6500, 3000], [12, 8000, 3000], [13, 5000, 15000]], group);
  await sleep(500); await shot(gst, 'eight-start');
  await pull(ctx, gst, [1, 0], 0.19);
  await sleep(2600); // 相手の画面の転がりが終わるまで
  const a = await Promise.all(pages.map((p) => q(p, (G) => ({ pot: window.__s.last.pot, turn: window.__s.turn, foul: window.__s.last.foul, got: window.__s.got[G], tray: [...document.querySelectorAll('.bl-tray')].map((e) => e.getAttribute('aria-label')), info: document.querySelector('.bl-info')?.textContent }), G)));
  out.first = a;
  ok('1 自分の組の最後の1個を落とすと、続けて打てて、残りが「8番だけ」になる（両方の画面）', (await same(ctx)) && a.every((x) => JSON.stringify(x.pot) === '[3]' && x.turn === G && !x.foul && x.got === 7 && x.tray.includes('のこりは8番だけ') && /3番が落ちた/.test(x.info)), a);
  await shot(host, 'eight-left');
  await pull(ctx, gst, [-1, 0], 0.19);
  const b = await q(host, () => window.__s.last);
  ok('2 つぎに8番を落とすと、その人の勝ち', JSON.stringify(b.pot) === '[8]' && !b.foul && b.win === G, b);
  out.end = await blEnd(ctx, '8番で勝ち', G, ['あなたの勝ち！🎉 8番を落とした', 'の勝ち！（8番を落とした）']);
  return out;
}

async function blBust(ctx) {
  const { ok, sleep, host, guests: [gst] } = ctx, out = {};
  await fromFn(ctx, (s) => s);
  // 1局目: ホストが、自分の3番に当て、その3番が8番を押して落とす（反則ではない）。自分の組は2個残っている
  let H = await seatOf(host), G = await seatOf(gst);
  await blJump(ctx, H, [[0, 2200, 9500], [3, 4000, 9500], [8, 5800, 9500], [5, 5000, 15000], [9, 2000, 3000], [10, 8000, 3000]], H === 0 ? [0, 1] : [1, 0]);
  await sleep(500);
  await pull(ctx, host, [1, 0], 0.26);
  const a = await q(host, () => window.__s.last);
  ok('1 自分の組が残っているのに8番を落とすと、反則でなくても負け', JSON.stringify(a.pot) === '[8]' && !a.foul && a.bust === true && a.win === G, a);
  out.early = await blEnd(ctx, '早い8番', G, ['あなたの勝ち！🎉 相手が8番を落としてしまった', 'の勝ち！（あなたが8番を先に落とした）']);
  await again(ctx);
  await rearm(ctx);
  // 2局目: ゲストが、8番に先に当てて落とす（反則）
  H = await seatOf(host); G = await seatOf(gst);
  await blJump(ctx, G, [[0, 3000, 9500], [8, 5000, 9500], [3, 5000, 15000], [9, 2000, 3000], [10, 8000, 3000]], G === 0 ? [0, 1] : [1, 0]);
  await sleep(500);
  await pull(ctx, gst, [1, 0], 0.19);
  const b = await q(host, () => window.__s.last);
  ok('2 8番に先に当てて落とすと、反則で負け', JSON.stringify(b.pot) === '[8]' && /先に当たった/.test(b.foul) && b.bust === true && b.win === H, b);
  out.foul = await blEnd(ctx, '反則の8番', H, ['あなたの勝ち！🎉 相手が8番を落としてしまった', 'の勝ち！（あなたが反則で8番を落とした）']);
  return out;
}

async function blFull(ctx) {
  const { ok, overTime, timeLeft, sleep, shot, pages, host } = ctx, out = {};
  await from(ctx);
  for (const p of pages) await q(p, () => { window.__hist = {}; let at = null; setInterval(() => { const s = window.__s, o = window.__o, G = window.__G; if (!s || !o) return; window.__hist[s.shots] ??= JSON.stringify(s); if (G.result(s) || !o.canMove || at === s.shots) return; at = s.shots; const m = G.cpu(s, o.me); if (m) o.onMove(m); }, 120); });
  let mid = false;
  while (timeLeft() > 4000) {
    const v = await q(host, () => [window.__s.winner, window.__s.shots, !!window.__s.group]);
    if (v[0] !== null) break;
    if (!mid && v[2]) { mid = true; await shot(pages[1], 'full-mid'); }
    await sleep(200);
  }
  if (await q(host, () => window.__s.winner === null)) { overTime('決着まで'); return out; }
  const w = await q(host, () => window.__s.winner), x = await q(host, () => ({ shots: window.__s.shots, group: window.__s.group, last: { pot: window.__s.last.pot, foul: window.__s.last.foul, bust: !!window.__s.last.bust }, left: window.__s.balls.map(([id]) => id) }));
  const end = x.last.bust ? (x.last.foul ? ['相手が8番を落としてしまった', '反則で8番を落とした'] : ['相手が8番を落としてしまった', '8番を先に落とした']) : ['8番を落とした', '8番を落とした'];
  const e = await blEnd(ctx, 'はじめから', w, end);
  const h = await Promise.all(pages.map((p) => q(p, () => window.__hist))), both = Object.keys(h[0]).filter((k) => h[1][k]), bad = both.filter((k) => h[0][k] !== h[1][k]);
  ok('1 ブレイクから決着まで、どの1打のあとの局面も2台で同じ', both.length > 5 && bad.length === 0 && both.includes(String(x.shots)), { n: both.length, bad, shots: x.shots });
  ok('2 組が決まり、8番が最後に落ちて終わる', Array.isArray(x.group) && x.last.pot.includes(8), x);
  return { ...out, ...x, w, compared: both.length, txt: e.map((v) => v.txt) };
}

// 両方の画面で「もう一回」を押し、次の対局が始まるまで待つ
async function again(ctx) {
  const gk = await q(ctx.host, () => window.__o.gk), can = (p) => waitFor(p, () => [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('もう一回') && !b.disabled && b.checkVisibility({ visibilityProperty: true })), null, 12000);
  await Promise.all(ctx.pages.map(can));
  for (const p of ctx.pages) await p.locator('#dock button:visible', { hasText: 'もう一回' }).first().click({ timeout: 3000 }).catch(() => {});
  const got = await Promise.all(ctx.pages.map((p) => waitFor(p, (x) => window.__o.gk !== x, gk, 25000)));
  ctx.ok('前提: もう一回で次の対局が始まる', got.every(Boolean), got);
  await ctx.sleep(2600);
}

/* ---------- 見た目: 木の盤と緑の卓 ---------- */
const setSkin = (p, id) => q(p, (id) => { if (id === 'std') delete document.documentElement.dataset.skin; else document.documentElement.dataset.skin = id; }, id);
// 絵（PNG の base64）を読み、画素の明るさを測る fn(L, W, H, arg) を画面の中で動かす。L(x, y) = [r, g, b]
const pixels = (p, buf, fn, arg) => q(p, async ([b64, src, arg]) => {
  const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width;
  return eval(`(${src})`)((x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; }, W, c.height, arg);
}, [buf.toString('base64'), String(fn), arg]);
// 地の絵の、となりの列（行）との明るさの差。模様のつなぎ目（tile 画素ごと）の差が、ほかの所の何倍か。av = [列, 行] の差の平均（木目は縦の筋なので、列だけ大きい）
const seam = (at, W, H, tile) => {
  const L = (x, y) => { const [r, g, b] = at(x, y); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, m = 30;
  const line = (n, k, f) => { const A = []; for (let i = m; i < n - m; i++) { let s = 0; for (let j = m; j < k - m; j++) s += Math.abs(f(i, j) - f(i - 1, j)); A[i] = s / (k - 2 * m); } return A; };
  const C = line(W, H, L), R = line(H, W, (y, x) => L(x, y)), med = (A) => A.filter((v) => v !== undefined).sort((a, b) => a - b)[Math.floor((A.length - m) / 2)];
  const near = (A, n) => { const v = []; for (let k = tile; k < n - m - 1; k += tile) v.push(Math.max(A[k - 1], A[k], A[k + 1]) / med(A)); return v; };
  return { W, H, col: near(C, W).map((v) => +v.toFixed(2)), row: near(R, H).map((v) => +v.toFixed(2)), step: +med(C).toFixed(2), most: +Math.max(...C.slice(m)).toFixed(2), av: [C, R].map((A) => +(A.slice(m).reduce((a, b) => a + b, 0) / A.slice(m).length).toFixed(2)) };
};
// 盤の上の字と、その下の地（字を透明にして撮った絵の平均）の濃さの比
async function inks(p, sel, clip) {
  const T = await q(p, ([sel, clip]) => {
    const root = document.querySelector(sel), out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.nodeValue.trim(), e = n.parentElement; if (!t || e.closest('svg, .pcard')) continue;
      const g = document.createRange(); g.selectNodeContents(n); const b = g.getBoundingClientRect(), c = getComputedStyle(e);
      if (b.width < 2 || c.visibility === 'hidden' || b.top < clip.y || b.bottom > clip.y + clip.height || b.left < clip.x || b.right > clip.x + clip.width) continue;
      let own = false; for (let a = e; a !== root; a = a.parentElement) { const s = getComputedStyle(a), m = s.backgroundColor.match(/[\d.]+/g).map(Number); if ((m[3] ?? 1) > 0.5 || s.backgroundImage !== 'none') own = true; } // 自分の色の丸や札の上の字（色の組の決まり）。盤の地には乗っていない
      out.push({ t, own, c: c.color.match(/[\d.]+/g).map(Number), px: parseFloat(c.fontSize), bold: +c.fontWeight >= 700, b: [b.left - clip.x, b.top - clip.y, b.width, b.height] });
    }
    return out;
  }, [sel, clip]);
  const tag = await p.addStyleTag({ content: '#board * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }' });
  await p.waitForTimeout(200);
  const buf = await p.screenshot({ clip });
  await tag.evaluate((e) => e.remove());
  return pixels(p, buf, (at, W, H, T) => {
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, Y = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return T.map(({ t, own, c, px, bold, b }) => {
      const s = [0, 0, 0]; let n = 0;
      for (let y = Math.round(b[1] * 2); y < (b[1] + b[3]) * 2 && y < H; y += 2) for (let x = Math.round(b[0] * 2); x < (b[0] + b[2]) * 2 && x < W; x += 2) { const v = at(x, y); for (let k = 0; k < 3; k++) s[k] += v[k]; n++; }
      const bg = s.map((v) => v / n), a = c[3] ?? 1, fg = c.slice(0, 3).map((v, k) => v * a + bg[k] * (1 - a)), [hi, lo] = [Y(fg), Y(bg)].sort((a, b) => b - a), v = (hi + 0.05) / (lo + 0.05);
      return { t, own, v: +v.toFixed(1), need: px >= 24 || (bold && px >= 18.6) ? 3 : 4.5, px };
    });
  }, T);
}
async function lookBoard(ctx, sel, prep, tile = null) {
  const { ok, sleep, shot, host } = ctx, out = {};
  await prep(ctx);
  await host.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });
  for (const [w, h] of [[390, 844], [1280, 900]]) {
    await host.setViewportSize({ width: w, height: h });
    await sleep(900);
    for (const skin of ['std', 'yoru']) {
      await setSkin(host, skin);
      await q(host, (sel) => document.querySelector(sel).scrollIntoView({ block: 'center' }), sel);
      await sleep(350);
      const f = await shot(host, `board-${w}-${skin}`), b = await (await host.$(sel)).boundingBox(), v = { x: Math.max(0, b.x), y: Math.max(0, b.y) }, clip = { ...v, width: Math.min(w, b.x + b.width) - v.x, height: Math.min(h, b.y + b.height) - v.y };
      await host.screenshot({ path: f.replace('.png', '-zoom.png'), clip });
      const ink = await inks(host, sel, clip), low = ink.filter((x) => !x.own && x.v < x.need), min = (L) => (L.length ? Math.min(...L.map((x) => x.v)) : null);
      ok(`1 幅${w}・${skin}: 盤の地に直に乗った字が沈まない`, low.length === 0, low);
      out[`${w}-${skin}`] = { size: [Math.round(b.width), Math.round(b.height)], on: ink.filter((x) => !x.own).length, min: min(ink.filter((x) => !x.own)), chip: min(ink.filter((x) => x.own)) };
    }
    // 地だけ（中の物を隠す）
    const tag = await host.addStyleTag({ content: `${sel} > * { visibility: hidden !important; }` });
    await sleep(250);
    const b = await (await host.$(sel)).boundingBox(), clip = { x: b.x, y: Math.max(0, b.y), width: b.width, height: Math.min(h, b.y + b.height) - Math.max(0, b.y) }, f = await shot(host, `bare-${w}`), buf = await host.screenshot({ path: f, clip });
    await tag.evaluate((e) => e.remove());
    ok(`前提: 幅${w}で、盤が画面に収まっている`, b.y >= 0, b);
    const s = (out[`seam-${w}`] = await pixels(host, buf, seam, (tile ?? 1e6) * 2));
    if (tile) ok(`2 幅${w}: 羅紗のつなぎ目（${tile}px ごと）の段差が、ほかの所と変わらない`, s.step > 0.5 && [...s.col, ...s.row].length > 0 && [...s.col, ...s.row].every((v) => v < 1.6), s);
    else ok(`2 幅${w}: 木目（縦の筋）が出ている`, s.av[0] > s.av[1] * 1.5 && s.most > s.av[1] * 5, s);
  }
  return out;
}
async function gomokuMid(ctx) {
  await from(ctx);
  const p = (await q(ctx.host, () => window.__o.canMove)) ? ctx.host : ctx.guests[0], grid = Array(225).fill(null);
  [112, 97, 98, 126, 113, 111, 127, 84, 99, 142, 128, 114, 83, 69, 129, 96, 141, 156, 130, 143].forEach((i, k) => { grid[i] = k % 2; });
  for (const x of ctx.pages) await armSet(x);
  await jump(ctx, { grid, last: 143, count: 20 }, p);
}
async function doubtMid(ctx) {
  await from(ctx, null, async () => { await q(ctx.host, () => { window.__G.referee = () => null; window.__G.cpu = (s, p) => (s.phase === 'play' ? { t: 'play', cards: s.hands[p].slice(0, 2), w: s.plays } : null); window.__G.cpuDelay = () => 300; }); });
  for (const p of ctx.pages) await q(p, () => { if (window.__s.phase === 'play' && window.__o.canMove) window.__o.onMove({ t: 'play', cards: window.__s.hands[window.__o.me].slice(0, 2), w: window.__s.plays }); });
  ctx.ok('前提: 札を出して、ダウトを待っている', await waitFor(ctx.host, () => window.__s.phase === 'doubt', null, 6000));
  await ctx.sleep(1500);
}
async function mjMid(ctx) {
  await fromFn(ctx, (s) => s, () => mjCpu(ctx));
  await mjArm(ctx);
  await q(ctx.host, () => { window.__go = true; });
  for (const p of ctx.pages) await q(p, () => { window.__auto = true; setInterval(() => { const s = window.__s, o = window.__o; if (s?.h?.phase === 'claim' && o.canMove) o.onMove({ a: 'pass', n: s.seq }); }, 150); });
  ctx.ok('前提: 捨て牌が20枚たまる', await waitFor(ctx.host, () => window.__s.h.rivers.reduce((a, r) => a + r.length, 0) >= 20, null, 40000));
  await q(ctx.host, () => { window.__go = false; });
  for (const p of ctx.pages) await q(p, () => { window.__auto = false; });
  await ctx.sleep(1200);
}

/* ---------- 見た目: 見出し・帯・判子の字体 ---------- */
// 実際に描いた字体と字の数（ブラウザに聞く）。切り出したファイルに無い字があると、後ろの字体も並ぶ
async function fontsOf(p, sel) {
  const c = await p.context().newCDPSession(p);
  try {
    await c.send('DOM.enable'); await c.send('CSS.enable');
    const { root } = await c.send('DOM.getDocument', { depth: 0 }), { nodeId } = await c.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
    return nodeId ? (await c.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map((f) => [f.familyName, f.isCustomFont, f.glyphCount]) : null;
  } finally { await c.detach().catch(() => {}); }
}
const custom = (L) => !!L?.length && L.every((x) => x[1]); // 全部の字が、切り出したファイルの字体
async function lookFonts(ctx0) {
  const { ok, sleep, shot, host } = ctx0, out = {};
  const a = await ctx0.join('むらさきいろのねこだ'), w = await ctx0.join('みるひと'), ctx = { ...ctx0, guests: [a, w], pages: [host, a, w] };
  await sleep(1200);
  await host.evaluate(ruleEvals('gomoku', ['players=2'])[0].eval); // 3人いると3人対局になるので、2人に直して3人目を観戦にする
  await sleep(900);
  out.lobby = await fontsOf(host, '.lobby-game-name');
  await shot(host, 'fonts-lobby');
  await from(ctx);
  for (const p of ctx.pages) await armSet(p);
  out.head = await fontsOf(host, '#play-title, #screen-play h2');
  ok('1 見出し（待合室と対局のゲームの名前）が丸ゴシックで描かれる', custom(out.lobby) && custom(out.head), { lobby: out.lobby, head: out.head });
  const me = await Promise.all(ctx.pages.map((p) => q(p, () => ({ can: window.__o.canMove, watch: window.__o.watching ?? null, me: window.__o.me ?? null }))));
  const first = me[0].can ? host : a, second = first === host ? a : host;
  ok('前提: ホストと名前の長い人が打ち、3人目は見ている', me.filter((x) => x.can).length === 1 && !me[2].can, me);
  // 帯: 3秒より長く待ったあとで番が来た人の画面に出る
  await sleep(1500);
  await first.locator('.gm .gm-pt').nth(112).click();
  ok('前提: 「あなたのターン」の帯が出る', await waitFor(second, () => !!document.querySelector('.turn-fx'), null, 5000));
  await sleep(380);
  await shot(second, 'fonts-turn');
  out.turn = { font: await fontsOf(second, '.turn-fx span'), ...(await q(second, () => { const s = document.querySelector('.turn-fx span'), b = document.querySelector('.turn-fx'); if (!s || !b) return null; const r = s.getBoundingClientRect(), g = b.getBoundingClientRect(); return { text: s.textContent, in: r.top >= g.top && r.bottom <= g.bottom && r.left >= 0 && r.right <= innerWidth }; })) };
  ok('2 帯の字が極太で描かれ、帯からはみ出さない', custom(out.turn.font) && out.turn.in === true, out.turn);
  // 判子: 名前の長い人が勝つ → 「もう一回」でホストが勝つ
  const win = async (label, p) => {
    await sleep(800);
    const mover = [host, a][(await Promise.all([host, a].map((x) => q(x, () => window.__o.canMove)))).indexOf(true)], grid = Array(225).fill(null);
    const seatTurn = await q(mover, () => window.__s.turn), mine = mover === p ? seatTurn : 1 - seatTurn;
    [110, 111, 112, 113].forEach((i) => { grid[i] = mine; }); [65, 67, 69, 155, 157, 159].forEach((i) => { grid[i] = 1 - mine; });
    await jump(ctx, { grid, last: 113, count: 10, turn: mine }, mover);
    await sleep(500);
    await p.locator('.gm .gm-pt').nth(114).click();
    const st = await Promise.all(ctx.pages.map((x) => waitFor(x, () => !!document.querySelector('.end-stamp'), null, 9000)));
    await sleep(450); // 判子は出てから 1.7秒で消えるので、3人の画面を同時に測って撮る
    const v = await Promise.all(ctx.pages.map(async (x) => ({ font: await fontsOf(x, '.end-stamp'), ...(await q(x, () => {
      const s = document.querySelector('.end-stamp'); if (!s) return null;
      const r = s.getBoundingClientRect(), nm = s.querySelector('.nm'), lines = (n) => { const g = document.createRange(); g.selectNodeContents(n); return [...new Set([...g.getClientRects()].map((b) => Math.round(b.top)))].length; };
      const mid = (n) => { const g = document.createRange(); g.selectNode(n); const b = [...g.getClientRects()].at(-1); return b ? b.top + b.height / 2 : null; };
      return { text: s.textContent, cls: s.className, line: nm ? [mid(nm.firstChild), mid(s.lastChild)].map(Math.round) : null, box: [r.left, r.top, r.width, r.height].map(Math.round), in: r.left >= 0 && r.right <= innerWidth && s.scrollWidth <= s.clientWidth + 1, px: parseFloat(getComputedStyle(s).fontSize), nm: nm ? parseFloat(getComputedStyle(nm).fontSize) : null, nmLines: nm ? lines(nm) : 0, tail: nm ? (() => { const g = document.createRange(); g.selectNode(s.lastChild); return new Set([...g.getClientRects()].map((b) => Math.round(b.top))).size; })() : 1 };
    })) })));
    await Promise.all(ctx.pages.map((x, i) => shot(x, `fonts-${label}-${['h', 'a', 'w'][i]}`)));
    out[label] = v;
    ok(`3 ${label}: 3人の画面に判子が出て、画面からはみ出さない`, st.every(Boolean) && v.every((x) => x.in), v);
    ok(`4 ${label}: 判子の「勝ち！」「負け」は筆の字体で描かれる（名前だけは今の字）`, v.every((x, i) => (i < 2 ? custom(x.font) : x.font?.some((f) => f[1]) && x.font.some((f) => !f[1]))), v.map((x) => x.font));
    const L = v[2].line, one = v[2].tail === 1 && v[2].nmLines === 1; // 長い名前では「勝ち！」が2行目に落ちるので、1行に収まったときだけ比べる
    ok(`5 ${label}: 1行に収まる判子では、名前と筆の字の高さがそろう`, !one || Math.abs(L[0] - L[1]) <= 6, { L, one });
    return v;
  };
  await win('長い名前', a);
  await again(ctx);
  await rearm(ctx);
  await win('ホスト', host);
  return out;
}

/* ---------- 見た目: 羽根つきの落書き・数字つなぎの線の色 ---------- */
async function lookHane(ctx) {
  const { ok, sleep, shot, host } = ctx;
  await fromFn(ctx, (s) => s, async () => { await q(host, () => { window.__G.referee = () => null; window.__G.cpu = () => null; }); });
  const me = await seatOf(host), n = await q(host, () => window.__s.n), out = { n, me };
  for (const k of [5, 6, 7]) {
    await jump(ctx, { ink: Array(n).fill(k), step: 100 + k }); // 手の数（step）が同じだと、絵を描き直さない
    await sleep(500);
    const f = await shot(host, `hane-${k}`), b = await (await host.$('.hn-canvas')).boundingBox();
    const buf = await host.screenshot({ path: f.replace('.png', '-zoom.png'), clip: b });
    // 自分の顔（半径38）とほかの人の顔（半径26）の、鼻とあごの黒い画素の数
    out[k] = await pixels(host, buf, (at, W, H, s) => s.map(([x, y, r]) => { const z = W / 360, n = (dx, dy, hw, hh) => { let v = 0; for (let j = Math.round((y + (dy - hh) * r) * z); j < (y + (dy + hh) * r) * z; j++) for (let i = Math.round((x + (dx - hw) * r) * z); i < (x + (dx + hw) * r) * z; i++) { const [a, b, c] = at(i, j); if (a + b + c < 180) v++; } return v; }; return { nose: n(0, 0.08, 0.1, 0.1), chin: n(0, 0.75, 0.4, 0.15) }; }), [[180, 268, 38]]);
  }
  ok('1 6回目で鼻が、7回目であごのぶつぶつが増えて見える', out[6][0].nose > out[5][0].nose * 2 && out[7][0].chin > out[6][0].chin + 40, out);
  return out;
}
// 色の差 CIEDE2000（10 くらいから、並べなくてもはっきり違って見える）
function de2000(h1, h2) {
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116), rad = Math.PI / 180;
  const lab = (h) => { const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255)), X = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047, Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b, Z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883; return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))]; };
  const [L1, a1, b1] = lab(h1), [L2, a2, b2] = lab(h2), Cm = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7))), p1 = a1 * (1 + G), p2 = a2 * (1 + G), c1 = Math.hypot(p1, b1), c2 = Math.hypot(p2, b2), hue = (a, b) => (a || b ? (Math.atan2(b, a) / rad + 360) % 360 : 0), g1 = hue(p1, b1), g2 = hue(p2, b2);
  let dh = g2 - g1, hm = g1 + g2; if (c1 * c2 === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  if (c1 * c2 !== 0) hm = Math.abs(g1 - g2) <= 180 ? hm / 2 : hm < 360 ? (hm + 360) / 2 : (hm - 360) / 2;
  const dL = L2 - L1, dC = c2 - c1, dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * rad), Lm = (L1 + L2) / 2, cm = (c1 + c2) / 2, T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
  const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), SC = 1 + 0.045 * cm, SH = 1 + 0.015 * cm * T, RT = -Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad) * 2 * Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7));
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}
async function lookTsunagi(ctx) {
  const { ok, sleep, shot, host } = ctx, out = {};
  // 数字が13まである問題の、答えを見せる場面（全部の線が引いてある）
  await fromFn(ctx, (s) => { s.qs[0] = { p: '620000000000007080c67c0509200000b8090000000ba00004a00003d0000415d0000030100000000', s: '622222222667777882c67c55892cccc5b89955555bbba53334aaaa53d3444415dd333331111111111' }; s.q = 0; s.phase = 'shown'; s.solved = Array(s.n).fill(null); s.passed = Array(s.n).fill(true); s.last = { winners: [], pts: Array(s.n).fill(0) }; return s; }, async () => { await q(host, () => { window.__G.referee = () => null; window.__G.cpu = () => null; }); });
  for (const skin of ['std', 'yoru']) {
    await setSkin(host, skin); await sleep(300);
    const f = await shot(host, `tsunagi-${skin}`), b = await (await host.$('.tg-board')).boundingBox();
    await host.screenshot({ path: f.replace('.png', '-zoom.png'), clip: b });
  }
  const C = await q(host, () => { const m = {}; for (const e of document.querySelectorAll('.tg-board circle')) m[e.nextElementSibling.textContent] = e.getAttribute('fill'); return m; }), P = [];
  for (let i = 1; i <= 13; i++) for (let j = i + 1; j <= 13; j++) P.push([Math.round(de2000(C[i], C[j]) * 10) / 10, `${i}と${j}`]);
  P.sort((a, b) => a[0] - b[0]);
  out.near = P.slice(0, 5); out.green = P.find((x) => x[1] === '3と11');
  ok('1 13色とも盤に出ていて、いちばん近い2色でも色の差が10より大きい', Object.keys(C).length === 13 && P[0][0] > 10, { C, near: out.near });
  return out;
}

/* ---------- 見た目: 扇形の手札と、すぐ下の字 ---------- */
async function fanGap(ctx) {
  const { ok, sleep, shot, pages, host } = ctx;
  await from(ctx, null, async () => { await q(host, () => { window.__G.cpu = () => null; }); });
  // 人の番になるまでは CPU も打てないので、2人のうち番でない人（手札が下がっている人）の画面を見る
  const down = () => Promise.all(pages.map((p) => q(p, () => !!document.querySelector('#board .fan-hand.fan-down'))));
  await sleep(1500);
  const D = await down(), i = D.indexOf(true), p = pages[i];
  ok('前提: 手札が下がっている人がいる', i >= 0, D);
  const v = await q(p, () => {
    const h = document.querySelector('#board .fan-hand'), cards = [...h.children].map((e) => e.getBoundingClientRect()), t = h.nextElementSibling, w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT), L = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (!n.nodeValue.trim() || !n.parentElement.checkVisibility()) continue; const g = document.createRange(); g.selectNodeContents(n); for (const r of g.getClientRects()) { const over = cards.filter((c) => c.left < r.right && c.right > r.left); if (over.length) L.push(Math.round((r.top - Math.max(...over.map((c) => c.bottom))) * 10) / 10); } }
    return { next: t.className, text: t.textContent.slice(0, 20), n: cards.length, gap: Math.min(...L) };
  });
  await shot(p, 'fan-gap');
  ok('1 手札の両端の角が、すぐ下の字に乗らない', v.gap >= 0, v);
  return v;
}

/* ---------- 部屋: 押している間に作り直されるボタン ---------- */
// 本当に押したボタンと、押した長さを覚える（押す直前に描き直されると、場所を測ったボタンと押したボタンが違う）
const armPress = (p) => q(p, () => {
  window.addEventListener('pointerdown', (e) => { window.__hit = e.target.closest('button'); window.__dn = performance.now(); }, true);
  window.addEventListener('pointerup', () => { window.__ms = Math.round(performance.now() - window.__dn); }, true);
});
const gone = (p, ms) => p.waitForFunction(() => window.__hit && !window.__hit.isConnected, null, { timeout: ms, polling: 10 }).then(() => true, () => false);
// ページ p で、sel のうち字 text を含むボタンをマウスで押し、other() で描き直させてから離す。描き直されたか（押したボタンが外れたか）を返す
async function pressWhile(ctx, p, sel, text, other, hold = 0) {
  await ctx.sleep(600); // 段の高さが落ち着くまで
  const at = () => q(p, ([sel, text]) => { const e = [...document.querySelectorAll(sel)].find((x) => x.textContent.includes(text) && !x.disabled && x.checkVisibility({ visibilityProperty: true })); if (!e) return null; if (!e.closest('#dock')) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }, [sel, text]);
  const b = await at();
  if (!b) { ctx.ok(`前提: 「${text}」が押せる`, false); return false; }
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  if (hold) await ctx.sleep(hold);
  await other();
  const re = await gone(p, 6000);
  await p.mouse.up();
  return re;
}
const dockText = (p) => q(p, () => (document.querySelector('#dock').hidden ? '' : [...document.querySelectorAll('#dock .dock-ready, #dock button, #dock .again-wait')].map((e) => e.textContent).join('|')));
async function pressRoom(ctx) {
  const { ok, sleep, shot, pages, host, guests: [a, b] } = ctx, out = {};
  for (const p of pages) { await grabState(p, ctx.game); await armSet(p); await armPress(p); }
  const btn = (p, t) => p.locator('#dock button:visible', { hasText: t }).first();
  for (const p of [a, b]) await btn(p, '準備OK').waitFor({ timeout: 15000 });
  for (const [i, t] of [[1, '準備OK'], [2, '準備をやめる']]) {
    const re = await pressWhile(ctx, a, '#dock button', t, () => btn(b, t).click());
    const n = t === '準備OK' ? '2/2人' : '0/2人';
    const got = await waitFor(host, (n) => document.querySelector('#dock .dock-ready')?.textContent.includes(n), n, 6000);
    await waitFor(a, (t) => [...document.querySelectorAll('#dock button')].some((x) => x.textContent.includes(t)), t === '準備OK' ? '準備をやめる' : '準備OK', 6000); // 部屋を作った人の画面より遅れて届くことがある
    await sleep(300);
    out[`ready${i}`] = { re, a: await dockText(a), host: await dockText(host) };
    ok(`1 待合室 ${i}回目: 2人が同時に「${t}」を押しても、両方とも効く`, re && got && out[`ready${i}`].a.includes(t === '準備OK' ? '準備をやめる' : '準備OK'), out[`ready${i}`]);
    if (!got) { await btn(a, t).click(); await sleep(900); } // 消えていたら、ふつうに押し直して次へ
  }
  // 待合室の中の「🗳 投票」を押している間に、もう1人が準備OK（押すと小窓が開く）
  out.vote = await pressWhile(ctx, a, '#board.lobby button', '投票', () => btn(b, '準備OK').click());
  const opened = await waitFor(a, () => !!document.querySelector('.invite-pop [data-peek]'), null, 2000);
  ok('2 待合室: 中の「投票」を押している間に描き直されても、小窓が開く', out.vote && opened, { re: out.vote, opened });
  if (opened) { await a.keyboard.press('Escape'); await sleep(500); }
  await btn(a, '準備OK').click();
  await waitFor(host, () => document.querySelector('#dock .dock-ready')?.textContent.includes('2/2人'), null, 5000);
  // 「始める」を押している間に、友だちの投票が届く
  await b.locator('#board button', { hasText: '投票' }).first().click();
  await b.waitForSelector('.invite-pop [data-peek]', { timeout: 5000 });
  out.start = await pressWhile(ctx, host, '#dock button', '始める', () => b.locator('.invite-pop [data-peek]:visible').nth(3).click());
  const started = () => Promise.all(pages.map((p) => waitFor(p, () => !!window.__o, null, 5000)));
  let on = await started();
  ok('3 待合室: 「始める」を押している間に描き直されても、始まる', out.start && on.every(Boolean), { re: out.start, on });
  if (!on.every(Boolean)) { await btn(host, '始める').click(); on = await started(); }
  await sleep(3000);
  await jump(ctx, { taken: await q(host, () => window.__s.cards.map((_, i) => i % window.__s.n)), scores: await q(host, () => Array.from({ length: window.__s.n }, (_, i) => 9 - i)), open: [], done: true });
  const up = await Promise.all(pages.map((p) => waitFor(p, () => [...document.querySelectorAll('#dock button')].some((x) => x.textContent.includes('もう一回') && x.checkVisibility({ visibilityProperty: true })), null, 15000)));
  ok('前提: 結果の画面に「もう一回」が出る', up.every(Boolean), up);
  const gk = await q(host, () => window.__o.gk);
  // ホストが次のルールを選んでいる間に、友だちが「もう一回」を押す（ルールが替わると、押した分は数え直し）
  const rule = (p) => q(p, () => [...document.querySelectorAll('#controls .rule-seg button')].find((x) => x.getAttribute('aria-checked') === 'true')?.textContent ?? null), rule0 = await rule(host);
  out.rule = { re: await pressWhile(ctx, host, '#controls .rule-seg button', '36枚', () => btn(b, 'もう一回').click()) };
  await Promise.all([a, b].map((p) => waitFor(p, (r) => [...document.querySelectorAll('#controls .rule-seg button')].find((x) => x.getAttribute('aria-checked') === 'true')?.textContent !== r, rule0, 5000)));
  Object.assign(out.rule, { was: rule0, now: await Promise.all(pages.map(rule)) });
  ok('4 結果: 次のルールを押している間に描き直されても、みんなの画面で替わる', out.rule.re && out.rule.now.every((t) => t?.includes('36枚')), out.rule);
  out.again = await pressWhile(ctx, a, '#dock button', 'もう一回', () => btn(b, 'もう一回').click());
  await sleep(700);
  out.afterAgain = await Promise.all(pages.map(dockText));
  ok('5 結果: 2人が同時に「もう一回」を押しても、両方とも効く', out.again && out.afterAgain.slice(1).every((t) => t.includes('待っています')), { re: out.again, dock: out.afterAgain });
  await shot(a, 'press-again');
  await btn(host, 'もう一回').click();
  const next = await Promise.all(pages.map((p) => waitFor(p, (gk) => window.__o.gk !== gk, gk, 6000)));
  ok('6 結果: そのまま全員で次の対局が始まる', next.every(Boolean), next);
  return out;
}
async function pressDraw(ctx) {
  const { ok, sleep, shot, pages, host, guests: [a, b] } = ctx, out = {};
  await a.locator('#board button', { hasText: '抽選' }).first().click();
  for (const p of pages) await p.waitForSelector('.draw-pop .vote-tile', { timeout: 8000 });
  await sleep(900);
  const names = await q(a, () => [...document.querySelectorAll('.draw-pop .vote-tile b')].map((e) => e.textContent));
  const picks = (p) => q(p, () => [...document.querySelectorAll('.draw-pop .vote-tile')].map((e) => [e.classList.contains('mine'), e.querySelectorAll('.voter').length]));
  const tile = (p, i) => p.locator('.draw-pop .vote-tile').nth(i);
  // 0.5秒より長い押しは「図をのぞいた」ことになるので、友だちの選びが届く少し前に押し、0.45秒より短く押せた回で見る（届く速さに合わせて、押すのを待つ長さを直しながら5回まで）
  await armPress(a);
  let ahead = 250;
  const both = async (i) => {
    const tries = [];
    for (let k = 0; k < 5; k++) {
      await tile(a, i ? 0 : 3).click(); await tile(b, i === 4 ? 2 : 4).click(); // 前の回の選びを外す
      await sleep(900);
      const r = await tile(a, i).boundingBox();
      await a.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await tile(b, i).click();
      await sleep(ahead);
      await a.mouse.down();
      const re = await gone(a, 1200), was = await q(a, () => window.__hit.querySelectorAll('.voter').length); // was = 押したときに付いていた印の数（友だちの印がもう付いていたら、届いたあとに押している）
      await a.mouse.up();
      const ms = await q(a, () => window.__ms);
      await sleep(800);
      const A = await picks(a), H = await picks(host);
      tries.push({ ahead, re, was, ms, mine: A[i][0], marks: H[i][1] });
      if (re && !was && ms < 450) return { good: A[i][0] && H[i][1] === 2, tries };
      ahead = re && !was ? ahead + ms - 250 : Math.max(0, ahead - 120);
    }
    return { good: false, tries };
  };
  out.same = await both(1);
  ok('1 抽選: 2人が同時に同じ札を選んでも、両方とも入る', out.same.good, { names, ...out.same });
  out.other = await both(5);
  ok('2 抽選: 「ほかの遊び」でも、両方とも入る', out.other.good, out.other);
  // 長押しで図をのぞいている間に描き直されても、選んだことにしない
  out.re3 = await pressWhile(ctx, a, '.draw-pop .vote-tile', names[0], () => tile(b, 2).click(), 700);
  await sleep(700);
  out.p3 = [await picks(a), await picks(host)];
  ok('3 抽選: 長押しで図をのぞいただけなら、選び直さない', out.re3 && out.p3[0][5][0] && !out.p3[0][0][0] && out.p3[1][2][1] === 1, { re: out.re3, p: out.p3 });
  await shot(a, 'press-draw');
  return out;
}
