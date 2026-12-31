// 2026-12-31 の見直しの直し（組 score: 部屋を出て入り直した人の成績・前回の続きから・みんなでお開き・メダル・結果のあとの札）の確認（node tools/probes/review1231-score-logic.mjs。5秒ほど。tools/test-logic.mjs からも、別のプロセスで流す）。
//   A 成績の数え方: main.js から関数だけを切り出し、友だち4人（うち2人は1台の2つのタブ）の出入り・名前の変更・途中の空いた席・「0に戻す」・次の部屋で続きから を無作為に並べて、答えと比べる（RUNS=<回数>・SEED=<種>）
//   B メダル（native.js）   C 仮の画面（tenken1224-i-dom.mjs）で、本物の main.js の待合室・お開き・名前の札・結果のあとの札
//   1行ずつ OK / NG を出し、NG があれば終了コード 1。絵で見る確かめは tools/probes/review1231-score.mjs、壊す確認の計画は tools/break-plans/review1231-score.json。
import fs from 'node:fs';
import { $, $$, boot, fire, net, stat, tick } from './tenken1224-i-dom.mjs';

let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad += 1; console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : ` … ${typeof more === 'string' ? more : JSON.stringify(more)}`}`); };
const same = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `${JSON.stringify(got)}（正しくは ${JSON.stringify(want)}）`);
const app = new URL('../../app/js/', import.meta.url);
const DEV = { a: 'aaaaaaaaaaaa', b: 'bbbbbbbbbbbb', c: 'cccccccccccc' };

/* ---------- A 部屋を出て入り直した人の成績 ---------- */
const src = fs.readFileSync(new URL('main.js', app), 'utf8');
const cut = (re) => re.exec(src)?.[0] ?? '';
const parts = (names) => names.map((n) => cut(new RegExp(`^function ${n}\\([\\s\\S]*?^}$`, 'm')) || cut(new RegExp(`^const ${n} = .*$`, 'm'))).join('\n');
const { winnersOf, seatPoints } = await import(new URL('games/index.js', app));
const rec = { record: { of: (st, p) => st[p] } };
// 部屋を作った人の端末1つ。S はその部屋の覚え、disk は端末に残した前回までの分
function host() {
  const disk = new Map(), dead = new Set();
  const w = new Function('winnersOf', 'seatPoints', 'GAMES', 'localStorage', 'dead', `
    const MAX_MEMBERS = 10, HISTORY_MAX = 20, HIDDEN_NAME = '隠した人', MARKS = [''], none = () => {};
    const send = none, saveRoom = none, render = none, tabNotice = none, lobbyChime = none, setBeg = none, setMark = none, sendState = none, sendStateSoon = none, takePressed = none, cleanVer = () => 0, lockedOut = () => false, clocksOut = () => [];
    const mask = (t) => t, cleanName = (t) => String(t ?? '').trim(), cpuName = (id) => id, streakKey = () => 'k', rulesOf = () => ({}), recordKey = () => 'g|';
    const isCpu = (id) => String(id).startsWith('cpu'), alive = (id) => !dead.has(id), cpuControlled = (id) => isCpu(id) || !S.members.includes(id);
    const readJson = (k) => JSON.parse(localStorage.getItem(k));
    let S = null;
    ${parts(['TALLY_KEY', 'TALLY_ROOMS', 'lastTallies', 'oneEach', 'storeTallies', 'keepTally', 'sameName', 'samePeople', 'contTally', 'joinPast', 'pastIds', 'joinBack', 'swapKeys', 'swapHistory', 'hereCount', 'versusMe', 'countResult', 'realName', 'nameOf', 'replaceMember', 'linkPast', 'acceptMember'])}
    ${cut(/^const swapTally = .*\n.*$/m)}
    return { get S() { return S; }, set S(v) { S = v; }, lastTallies, contTally, hereCount: typeof hereCount === 'undefined' ? (k, id) => (id ? S.tally?.[k]?.[id] : S.tally?.[k]) ?? 0 : hereCount, versusMe, countResult, nameOf, acceptMember };`)(winnersOf, seatPoints, { g: rec }, { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v) }, dead);
  let no = 0;
  const o = {
    w, disk, dead,
    open() { no += 1; w.S = { mode: 'online', code: `R${no}`, isHost: true, myId: `h${no}`, gameId: 'g', round: 1, moves: [], members: [`h${no}`], names: { [`h${no}`]: 'ホスト' }, order: null, seen: {}, vers: {}, banned: [], cpuKeys: {}, marks: {}, votes: {}, beg: [] }; return o; },
    join(id, name, dev) { w.acceptMember({ from: id, name, dev }); return w.S.members.includes(id); },
    bye(...ids) { w.S.members = w.S.members.filter((x) => !ids.includes(x)); },
    start(...ids) { w.S.round += 1; w.S.order = [w.S.myId, ...ids]; },
    end(win, best = []) { const n = w.S.order.length, res = { winner: win, ranking: [win, ...w.S.order.keys()].filter((p, i) => !i || p !== win) }; w.countResult(res, w.S.order.map((_, p) => best[p] ?? 1), rec); w.S.order = null; return seatPoints(res, n); },
    cont(k = 0) { w.contTally(w.lastTallies()[k]); },
    // 成績表: 名前[id] → 「勝ち/対局/点」
    rows() { const t = w.S.tally ?? {}; return Object.fromEntries([...new Set([...Object.keys(t.played ?? {}), ...Object.keys(t.wins ?? {})])].filter((id) => id !== w.S.myId).map((id) => [`${w.nameOf(id)}[${id}]`, `${t.wins[id] ?? 0}/${t.played?.[id] ?? 0}/${t.pts?.[id] ?? 0}`])); },
  };
  return o.open();
}
{
  const h = host();
  h.join('m1', 'みか', DEV.a); h.start('m1'); h.bye('m1'); h.join('m2', 'みか', DEV.a); h.end(1);
  same('対局の途中で部屋を出て戻った人の、その対局の勝ちが今の人に付く', [h.rows(), h.w.versusMe('m2')], [{ 'みか[m2]': '1/1/1' }, { w: 0, l: 1 }]);
  h.start('m2'); h.end(0); h.bye('m2'); h.join('m3', 'みかん', DEV.a);
  same('2回出て、名前を変えて戻っても1人のまま', [h.rows(), h.w.versusMe('m3')], [{ 'みかん[m3]': '1/2/1' }, { w: 1, l: 1 }]);
}
for (const quit of [true, false]) { // ほかの人は、部屋を出て戻る（joinBack）か、画面が落ちて開き直す（replaceMember）
  const h = host();
  h.join('m1', 'みか', DEV.a); h.join('y1', 'ゆう', DEV.b); h.start('m1', 'y1'); h.end(1); h.start('m1', 'y1');
  h.bye('m1'); h.join('m2', 'みか', DEV.a); h.bye('m2'); if (quit) h.bye('y1'); h.join('y2', 'ゆう', DEV.b); h.end(1);
  const out = h.rows(); h.join('m3', 'みか', DEV.a);
  same(`出て戻った人がまた出ている間に、ほかの人が${quit ? '戻って' : '画面を開き直して'}決着しても1人のまま`, [out, h.rows()], [{ 'みか[m2]': '2/2/4', 'ゆう[y2]': '0/2/0' }, { 'みか[m3]': '2/2/4', 'ゆう[y2]': '0/2/0' }]);
}
{
  const h = host();
  h.join('m1', 'みか', DEV.a); h.join('y1', 'ゆう', DEV.b); h.start('m1', 'y1'); h.end(1, [5, 40, 30]);
  h.bye('m1'); h.join('m2', 'みか', DEV.a); h.start('m2', 'y1'); h.end(2, [5, 50, 60]);
  same('部屋の最高記録に、出て戻った人が2つ並ばない', Object.values(h.w.S.tally.best)[0].map((x) => `${x.id} ${x.v}`), ['y1 60', 'm2 50', 'h1 5']);
  h.w.S.tally = h.w.S.history = null; h.bye('m2'); h.join('m3', 'みか', DEV.a); h.start('m3', 'y1'); h.end(1);
  same('「成績を0に戻す」のあとに出て戻っても、0から数える', h.rows(), { 'みか[m3]': '1/1/2', 'ゆう[y1]': '0/1/0' });
}
{
  const h = host();
  h.join('m1', 'みか', DEV.a); h.join('y1', 'ゆう', DEV.b); h.start('m1', 'y1', 'cpu1'); h.bye('m1', 'y1'); h.join('m2', 'みか', DEV.a); h.w.S.order[2] = 'm2'; h.end(1); // 前の席が1位（3点）、いまの席が3位（1点）
  same('出て戻った人が、ほかの空いた席に入っても、点を2席ぶん足さない', h.rows(), { 'みか[m2]': '1/1/3' });
}
{
  const h = host();
  h.join('m1', 'みか', DEV.a); h.join('y1', 'ゆう', DEV.b); h.start('m1', 'y1'); h.bye('m1'); h.join('m2', 'みか', DEV.a); h.join('t1', 'はな', DEV.a); h.join('t1', 'はな', DEV.a); h.end(1);
  same('戻った人がいるとき、同じ端末の2つ目のタブの人が入っても、前の席の勝ちはその人に付かない', h.rows(), { 'みか[m2]': '1/1/2', 'ゆう[y1]': '0/1/0' });
  h.start('m2', 't1'); h.end(2); h.bye('m2', 't1'); h.join('m3', 'みか', DEV.a); h.join('t2', 'はな', DEV.a);
  const two = { 'みか[m3]': '1/2/2', 'ゆう[y1]': '0/1/0', 'はな[t2]': '1/1/2' };
  same('同じ端末の2つのタブの2人がどちらも出て戻っても、混ざらない', h.rows(), two);
  h.bye('m3', 't2'); h.join('m3', 'みか', DEV.a); // 退出の知らせを受け損ねた画面が、同じ id のまま戻る
  same('同じ id のまま戻った人に、同じ端末のもう1人の分が付かない', h.rows(), two);
  h.w.S.hidden = ['m3']; h.join('t3', 'はな', DEV.a); h.bye('m3'); h.join('t3', 'はな', DEV.a); const hid = [...h.w.S.hidden]; h.join('m4', 'みかん', DEV.a);
  same('隠した人が出ても、部屋にいる同じ端末のもう1人は隠れない（隠した人が戻れば続ける）', [hid, h.w.S.hidden], [['m3'], ['m3', 'm4']]);
}
{
  const h = host();
  h.join('m1', 'みか', DEV.a); h.start('m1'); h.end(1); h.start('m1');
  h.bye('m1'); h.w.S.banned = ['m1']; h.w.S.bannedDevs = [DEV.a]; const back = h.join('m2', 'みか', DEV.a); h.end(0); // 締め出した（doKick の形）
  same('締め出した人は入れず、成績は1行のまま', [back, h.rows()], [false, { 'みか[m1]': '1/2/1' }]);
}
{
  // 2026-12-31 より前の版は、出て戻った人を2人に分けて残していた
  const old = { code: 'OLD', at: 1, me: 'h0', names: { h0: 'ホスト', m1: 'みか', m2: 'みか', t1: 'はな' }, devs: { m1: DEV.a, m2: DEV.a, t1: DEV.a }, tally: { games: 5, wins: { m1: 1, m2: 2, t1: 1 }, played: { h0: 5, m1: 2, m2: 3, t1: 4 }, pts: { m1: 1, m2: 2, t1: 1 }, best: { 'g|': [{ id: 'm2', n: 'みか', v: 50 }, { id: 'm1', n: 'みか', v: 40 }, { id: 't1', n: 'はな', v: 10 }] } }, history: [{ g: 'g', w: [], i: ['m2'], p: ['h0', 'm2', 't1'] }, { g: 'g', w: [], i: ['m1'], p: ['h0', 'm1'] }], pts: false };
  const go = (first) => { const h = host(); h.disk.set('bg-last-tally', JSON.stringify([old])); if (first) h.join('n1', 'みか', DEV.a); h.cont(); if (!first) h.join('n1', 'みか', DEV.a); h.join('n2', 'はな', DEV.a); return [h.rows(), h.w.versusMe('n1'), h.w.S.tally.best['g|'].map((x) => `${x.id} ${x.v}`).join()]; };
  const want = [{ 'みか[n1]': '3/5/3', 'はな[n2]': '1/4/1' }, { w: 0, l: 2 }, 'n1 50,n2 10'], sorted = (o) => Object.entries(o).sort();
  same('前の版で2人に分かれて残っている人を、1人として続ける（その人がいる間に続きから）', go(true), want);
  same('前の版で2人に分かれて残っている人を、1人として続ける（続きからのあとに来た）', go(false), want);
  const turn = (when) => { const h = host(); h.disk.set('bg-last-tally', JSON.stringify([old])); if (when === '前') h.cont(); h.join('n2', 'はな', DEV.a); if (when === '途中') { h.cont(); h.start('n2'); h.bye('n2'); } h.join('n1', 'みか', DEV.a); if (when === 'あと') h.cont(); if (when === '途中') h.end(0); return sorted(h.rows()); };
  same('同じ端末の2つのタブの2人が、前の部屋と逆の順に入っても入れ替わらない（続きからの前・あと）', [turn('前'), turn('あと')], [sorted(want[0]), sorted(want[0])]);
  same('続きから数えた部屋で、同じ端末の1人が出ている間にもう1人がはじめて来ても、混ざらない', turn('途中'), sorted({ 'みか[n1]': '3/5/3', 'はな[n2]': '1/5/1' }));
}
{
  // 続きから数えた部屋の「この部屋の分」（お開きと部屋のまとめ）。前の版の部屋を作った人からは from が届かない
  const h = host();
  h.join('m1', 'みか', DEV.a); for (let i = 0; i < 3; i++) { h.start('m1'); h.end(1); }
  h.open().join('n1', 'みか', DEV.a); h.cont();
  const n = () => [h.w.S.tally.games, h.w.hereCount('games'), h.w.hereCount('played', 'n1'), h.w.hereCount('wins', 'n1'), h.w.hereCount('pts', 'n1')];
  const at = [n()];
  h.start('n1'); h.end(1); at.push(n());
  h.bye('n1'); h.join('n2', 'みか', DEV.a); at.push([h.w.S.tally.games, h.w.hereCount('games'), h.w.hereCount('played', 'n2'), h.w.hereCount('wins', 'n2'), h.w.hereCount('pts', 'n2')]);
  same('続きから数えた部屋で、この部屋の分だけを数える（出て戻っても）', at, [[3, 0, 0, 0, 0], [4, 1, 1, 1, 1], [4, 1, 1, 1, 1]]);
  const from = h.w.S.tally.from;
  h.open().join('q1', 'みか', DEV.a); h.cont();
  same('続きの続きでも、始まりの数はその部屋の始まりから', [from?.games, h.w.S.tally.from?.games, h.w.hereCount('games')], [3, 4, 0]);
  h.w.S.tally.from = undefined;
  const no = h.w.hereCount('games');
  h.w.S.tally.from = { games: 'x', wins: null, played: { q1: -2.5 } };
  same('始まりの数が無い・おかしい知らせでも、数が整数になる', [no, h.w.hereCount('games'), h.w.hereCount('wins', 'q1'), h.w.hereCount('played', 'q1')], [4, 4, 4, 4]);
}
{
  // 無作為の出入り。みか と はな は1台の2つのタブ。だれなのかが名前からも分からない入り方（2人とも出ているときに名前を変えて戻る など）は、答えが決まらないので入れない
  const RUNS = Number(process.env.RUNS ?? 800), SEED = Number(process.env.SEED ?? 1);
  let x = 0;
  const rnd = () => { x = (x + 0x6d2b79f5) >>> 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const any = (a) => a[Math.floor(rnd() * a.length)], chance = (p) => rnd() < p;
  let wrong = 0, joins = 0, ends = 0, first = null;
  for (let k = 0; k < RUNS; k++) {
    x = Math.imul(SEED, 1e6) + k >>> 0;
    const h = host(), owner = new Map(), log = [];
    const zero = () => ({ w: 0, n: 0, p: 0, hw: 0, hn: 0, hp: 0, vw: 0, vl: 0 });
    const all = [['みか', DEV.a], ['はな', DEV.a], ['ゆう', DEV.b], ['たろう', DEV.c]].map(([base, dev]) => ({ base, name: base, dev, id: null, been: false, past: false, t: zero() }));
    all[0].mate = all[1]; all[1].mate = all[0];
    let seats = null, games = 0, here = 0, ids = 0, fresh = false;
    const join = (p) => {
      const m = p.mate;
      if (m && !m.id && (m.been || m.past) && !p.been && !p.past) return; // 2つ目のタブの人がはじめて来たのか、出ている人が名前を変えて来たのか、見分けられない
      const was = p.name;
      if (chance(k % 2 ? 0.3 : 0) && (!m || (!fresh && (m.id || (!m.been && !m.past))))) p.name = any([p.base, p.base + 'ん']);
      const id = `${'mtyz'[all.indexOf(p)]}${ids += 1}`;
      owner.set(id, p); p.id = h.join(id, p.name, p.dev) ? id : null; p.been = true; p.past = false; joins += 1;
      log.push(`${was}${was === p.name ? '' : `（${p.name}）`}が入る ${id}`);
    };
    const check = () => {
      const S = h.w.S, t = S.tally, out = [];
      if (!t) return out;
      for (const p of all) {
        const mine = [...new Set([...Object.keys(t.played), ...Object.keys(t.wins)])].filter((id) => owner.get(id) === p), sum = (o) => mine.reduce((n, id) => n + (o[id] ?? 0), 0);
        if (mine.length > 1) out.push(`${p.name}が${mine.length}行`);
        if (p.id && mine.length && mine[0] !== p.id) out.push(`${p.name}の成績が前の id に付いたまま`);
        if (sum(t.wins) !== p.t.w || sum(t.played) !== p.t.n || sum(t.pts) !== p.t.p) out.push(`${p.name}の数 ${sum(t.wins)}/${sum(t.played)}/${sum(t.pts)}（正しくは ${p.t.w}/${p.t.n}/${p.t.p}）`);
        if (Object.values(t.best ?? {}).some((l) => l.filter((b) => owner.get(b.id) === p).length > 1)) out.push(`最高記録に${p.name}が2つ`);
        if (!p.id) continue;
        const v = h.w.versusMe(p.id) ?? { w: 0, l: 0 };
        if (games <= 20 && (v.w !== p.t.vw || v.l !== p.t.vl)) out.push(`${p.name}の「あなたと」${v.w}・${v.l}（正しくは ${p.t.vw}・${p.t.vl}）`);
        if (h.w.hereCount('wins', p.id) !== p.t.hw || h.w.hereCount('played', p.id) !== p.t.hn || h.w.hereCount('pts', p.id) !== p.t.hp) out.push(`${p.name}のこの部屋の分`);
        if (mine.length && h.w.nameOf(p.id) !== p.name) out.push(`${p.name}の名前`);
      }
      if (h.w.hereCount('games') !== here) out.push('この部屋の回数');
      return out;
    };
    let probs = [];
    for (let s = 0; s < 40 && !probs.length; s++) {
      const S = h.w.S, inside = all.filter((p) => p.id), outside = all.filter((p) => !p.id), r = rnd();
      if (r < 0.3) { if (outside.length) join(any(outside)); }
      else if (r < 0.46) { if (inside.length) { const p = any(inside); h.bye(p.id); log.push(`${p.name}が出る`); p.id = null; } }
      else if (r < 0.52) { if (inside.length) { const p = any(inside); h.join(p.id, p.name, p.dev); log.push(`${p.name}のあいさつの送り直し`); } }
      else if (r < 0.57) { const p = any(inside.filter((q) => !q.mate)); if (p) { if (chance(0.5)) h.dead.add(p.id); const id = `${'mtyz'[all.indexOf(p)]}${ids += 1}`; owner.set(id, p); h.join(id, p.name, p.dev); log.push(`${p.name}の画面が落ちて、開き直す ${id}`); p.id = id; joins += 1; } } // 前の id が部屋に残ったまま（replaceMember）
      else if (S.order && r < 0.64) { // 観戦の人が、出た人の席に入る
        const p = any(inside.filter((q) => !S.order.includes(q.id))), i = any([...S.order.keys()].filter((j) => S.order[j] !== 'cpu1' && !S.members.includes(S.order[j])));
        if (p && i !== undefined) { S.order[i] = p.id; seats[i] = p; log.push(`${p.name}が空いた席 ${i} に入る`); }
      } else if (S.order) {
        const win = Math.floor(rnd() * S.order.length), pts = h.end(win, S.order.map(() => Math.floor(rnd() * 50)));
        games += 1; here += 1; ends += 1; log.push(`決着（${seats[win]?.name ?? (win ? 'CPU' : 'ホスト')}の勝ち）`);
        for (const p of new Set(seats.filter((q) => q))) {
          const mine = [...seats.keys()].filter((i) => seats[i] === p), v = Math.max(...mine.map((i) => pts[i])), won = mine.includes(win);
          p.t.n += 1; p.t.hn += 1; p.t.p += v; p.t.hp += v; if (won) { p.t.w += 1; p.t.hw += 1; p.t.vl += 1; } else if (win === 0) p.t.vw += 1;
        }
        seats = null;
      } else if (r < 0.8) { if (inside.length) { seats = [null, ...inside, null]; h.start(...inside.map((p) => p.id), 'cpu1'); log.push('始める'); } }
      else if (S.tally && r < 0.83) { S.tally = S.history = S.past = S.pastCode = null; for (const p of all) { p.t = zero(); p.past = false; } games = here = 0; log.push('成績を0に戻す'); }
      else if (S.tally && r < 0.9) { // 次の部屋で続きから
        const kept = all.map((p) => ({ ...p.t, hw: 0, hn: 0, hp: 0 }));
        h.open(); log.push('次の部屋'); here = 0;
        const names = h.w.lastTallies()[0].names, seen = Object.keys(names).map((id) => owner.get(id)); // 前回の対局にいた人
        for (const id in names) if (owner.has(id)) owner.get(id).name = names[id]; // 次の部屋には、残っている名前で来る
        for (const p of all) { p.id = null; p.been = false; p.past = seen.includes(p); p.t = zero(); }
        fresh = true; for (const p of all) if (chance(0.5)) join(p); fresh = false;
        h.cont(); log.push('続きから');
        if (h.w.S.tally) all.forEach((p, i) => { p.t = kept[i]; p.past = !p.id && seen.includes(p); }); else games = 0;
      } else continue;
      probs = check();
    }
    if (probs.length) { wrong += 1; first ??= `${wrong}回目（SEED=${SEED} の ${k}）: ${probs.join('・')} ← ${log.join(' → ')}`; }
  }
  ok('出入り・名前の変更・途中の席・0に戻す・続きからを無作為に並べても、1人が2行に分かれず、ほかの人と混ざらない', wrong === 0 && joins > RUNS * 5 && ends > RUNS * 3, `${RUNS}回のうち ${wrong}回（入る ${joins}・決着 ${ends}） ${first}`);
}

/* ---------- B メダル「全種類」 ---------- */
{
  const N = await import(new URL('native.js', app));
  const ids = Array.from({ length: 148 }, (_, i) => `g${i}`), all = () => { const m = N.medals().find((v) => v.id === 'kindsall'); return m.ok ? '取った' : m.left; };
  const from = (played, games, more) => { localStorage.setItem('bg-achv', JSON.stringify({ wins: 3, streak: 0, best: 1, played, seen: [], ...more })); N.initNative({ games }); return all(); };
  from([], 148);
  const got = ids.flatMap((id) => N.notePlayed(id)).filter((id) => id === 'kindsall').length;
  N.initNative({ games: 149 }); const one = all(), again = N.notePlayed('new1');
  N.initNative({ games: 152 });
  same('メダル「全種類」は、あとから遊びが増えても取ったまま（もう一度取ったとも言わない）', [got, one, again, all()], [1, '取った', [], '取った']);
  from(ids, 148); N.initNative({ games: 149 });
  same('覚え始める前に全部遊んでいた人も、次に遊びが増えたとき取ったまま', all(), '取った');
  same('まだの遊びが残っている人には、取ったことにしない', [from(ids.slice(1), 148), from(ids.slice(0, 5), 148), N.notePlayed('g9').includes('kindsall'), all()], ['147/148', '5/148', false, '6/148']);
  localStorage.removeItem('bg-achv');
}

/* ---------- C 本物の main.js（部屋を作った人の画面） ---------- */
const D = await boot();
const say = (from, msg) => { const c = net.clients.filter((v) => !v.dead).at(-1); c.emit('message', c.topic, JSON.stringify({ from, ...msg })); };
const text = (sel) => $(sel)?.textContent.replace(/\s+/g, ' ').trim() ?? null;
const press = async (sel, re, ms = 300) => { const b = $$(sel).find((v) => re.test(v.textContent)); if (!b) throw new Error(`${sel} に ${re} が無い: ${$$(sel).map((v) => v.textContent.trim()).join('｜')}`); fire(b, 'click'); await tick(ms); };
const hello = async (id, name, dev) => { say(id, { type: 'hello', name, dev }); await tick(300); };
const ping = () => { for (const id of D.S?.members ?? []) if (id !== D.S.myId) say(id, { type: 'ping' }); };
const wait = async (ms) => { for (let t = 0; t < ms; t += 500) { if (t % 5000 === 0) ping(); await tick(500); } };
const leave = async () => { if (!D.S) return; await press('#btn-leave', /./); if ($('.leave-pop')) await press('.leave-pop button', /^(先に出る|出る)$/); await tick(900); };
const open = async (list) => { await leave(); localStorage.setItem('bg-last-tally', JSON.stringify(list ?? [])); await press('#btn-open-room', /./, 1200); while ($('.invite-pop:not(.closing)')) { await press('.invite-pop button', /閉じる/); } };
const chip = async (id) => { const li = $$('#board li[data-m]').find((v) => v.dataset.m === id) ?? $$('#board [data-m]').find((v) => v.dataset.m === id); fire(li, 'click'); await tick(100); const t = $$('.profile-pop button').map((b) => b.textContent.replace(/[^ぁ-んァ-ヶ一-龠]/g, '')); fire(document.body, 'click'); await tick(300); return t; };
const past = (code, day, names, games) => ({ code, at: new Date(2026, 11, day, 21).getTime(), me: 'hh', names: { hh: 'ぼく', ...names }, devs: {}, tally: { games, wins: { hh: games }, played: Object.fromEntries(['hh', ...Object.keys(names)].map((k) => [k, games])), pts: {} }, history: Array.from({ length: Math.min(20, games) }, () => ({ g: 'shogi', w: ['ぼく'], i: ['hh'], p: ['hh', ...Object.keys(names)] })), pts: false });

{ // 前回の続きからの札: いま部屋にいる人といちばん多く合う分
  const four = past('AAAAA', 27, { mm: 'みか', yy: 'ゆう', tt: 'たろう' }, 30), two = past('BBBBB', 29, { mm: 'みか' }, 1);
  const see = [];
  await open([two, four]);
  await hello('y1', 'ゆう', DEV.b); see.push(text('.cont-card'));
  await hello('m1', 'みか', DEV.a); see.push(text('.cont-card'));
  say('y1', { type: 'bye' }); await tick(300); see.push(text('.cont-card'));
  const get = (t) => t && [/12\/\d+/.exec(t)?.[0], /・(\d+回)/.exec(t)?.[1]].join(' ');
  same('続きから数える札は、いま部屋にいる人といちばん多く合う分（同じ数なら新しい分）', see.map(get), ['12/27 30回', '12/27 30回', '12/29 1回']);
}
{ // 遊びを決めない部屋の名前の札
  const und = await chip('m1');
  D.newRound('mannaka', { lobby: true }); await tick(300); const multi = await chip('m1');
  D.newRound('tictactoe', { lobby: true }); await tick(300); const board = await chip('m1');
  same('遊びを決めていない部屋では、友だちの札に「観戦へ」を出さない（決めたあとは人数の決まらない遊びだけ）', [und, multi, board].map((v) => [v.includes('観戦へ'), v.includes('退出')]), [[false, true], [true, true], [false, true]]);
}
{ // 続きから数えた部屋: 決着する前は「お開き」を出さず、決着したらこの部屋の分だけを言う
  await open([past('AAAAA', 27, { mm: 'みか' }, 30)]);
  await hello('m1', 'みか', DEV.a); await press('.cont-card', /./);
  await press('#btn-leave', /./); const zero = $$('.leave-pop button').map((b) => b.textContent); await press('.leave-pop button', /^残る$/);
  D.newRound('tictactoe'); await tick(300);
  say('m1', { type: 'bye' }); await hello('m2', 'みか', DEV.a);
  D.pushMove({ give: true }); await wait(6000);
  same('続きから数えた部屋でも、対局の途中で出て戻った人の成績が続く', [D.S.tally.games, D.S.tally.wins, D.S.tally.played], [31, { [D.S.myId]: 30, m2: 1 }, { [D.S.myId]: 31, m2: 31 }]);
  D.newRound('tictactoe', { lobby: true }); await tick(300);
  await press('#btn-leave', /./); const one = $$('.leave-pop button').map((b) => b.textContent);
  same('続きから数えた部屋で、まだ1局も終わっていなければ「お開き」を出さない（1局終われば出す）', [zero.some((t) => /お開き/.test(t)), one.some((t) => /お開き/.test(t))], [false, true]);
  await press('.leave-pop button', /お開き/); await tick(3000);
  const aw = text('.award-pop');
  ok('お開きの小窓は、この部屋の回数・遊んだゲーム・自分の局数がこの部屋の分だけ（順位は通算と添える）', /この部屋で 1回 遊びました/.test(aw) && /前回の続きからの 31回分/.test(aw) && /あなたは 1局・0勝/.test(aw) && $$('.award-pop .end-ics i').length === 1, aw);
  await press('.award-pop button', /ホームへ|閉じる/); await leave();
}
{ // 結果のあとの札（メダル）: 決着の 4.2秒あとに出る。その前に「もう一回」を押したら、次の対局の途中には出さない
  const seen = []; // 札が出ている間に見えていた画面
  const at = () => (!D.S ? 'ホーム' : !D.S.order ? '待合室' : D.GAMES[D.S.gameId].result(D.replay(D.S)) ? '結果' : '対局の途中');
  const watch = async (ms) => { for (let t = 0; t < ms; t += 500) { if (t % 5000 === 0) ping(); await tick(500, 500); if ($('.get-pop:not(.closing)') && seen.at(-1) !== at()) seen.push(at()); } };
  const lose = async (ms) => { D.pushMove({ give: true }); await watch(ms); }; // 参りました。この1局で「5種類」が取れる
  const start = async () => { localStorage.setItem('bg-achv', JSON.stringify({ wins: 0, streak: 0, best: 0, played: ['nim', 'shogi', 'gomoku', 'mancala'], seen: [] })); await open(); await hello('m1', 'みか', DEV.a); D.newRound('tictactoe'); await watch(500); await lose(1500); };
  await start(); D.newRound('tictactoe'); await watch(12000); await lose(9000);
  same('結果のあとの札は、次の対局の途中には出さず、次の結果の画面で出す', seen.splice(0), ['結果']);
  await start(); D.newRound('tictactoe'); await watch(6000); D.newRound('tictactoe', { lobby: true }); await watch(6000);
  same('次の対局の途中で待合室へ戻ったら、待合室で出す', seen.splice(0), ['待合室']);
  await start(); await watch(4000); D.newRound('tictactoe'); await watch(3000);
  same('結果の画面のままなら今までどおり出し、出ている間に次の対局が始まったら消す', seen.splice(0), ['結果']);
  // 小窓は札より上に重なるので、開いている間に出すと、幕の後ろで消える（お開きを押した人の画面で、友だちのメダルが見えなかった）
  await start(); await press('#btn-leave', /./); await press('.leave-pop button', /お開き/); await watch(14000);
  const behind = seen.splice(0); fire($('.award-pop'), 'click'); await watch(2000); // 外側を押して閉じる
  same('お開きの小窓が開いている間は出さず、閉じたら出す', [behind, seen.splice(0)], [[], ['結果']]);
}
{
  const css = fs.readFileSync(new URL('../css/style.css', app), 'utf8'), z = (sel) => Number(new RegExp(`^\\${sel} \\{[^}]*z-index: (\\d+)`, 'm').exec(css)?.[1]);
  ok('結果のあとの札は、小窓（部屋を出ますか？ など）の下・色の幕の上', z('.get-pop') < z('.invite-pop') && z('.get-wash') < z('.get-pop') && z('.get-pop') > z('.dock'), { 札: z('.get-pop'), 小窓: z('.invite-pop'), 幕: z('.get-wash'), 下の段: z('.dock') });
}
ok('画面の処理でエラーが出ない', !stat.errs.length, stat.errs.slice(0, 3).map((e) => String(e?.stack ?? e).slice(0, 300)).join(' / '));

console.log(bad ? `NG ${bad}件` : 'ALL OK');
process.exit(bad ? 1 : 0);
