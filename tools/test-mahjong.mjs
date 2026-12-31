// 麻雀の自動確認（node tools/test-mahjong.mjs）。
// 1. 役・符・点数・向聴数の計算を、元にした麻雀アプリ（元のアプリ）の対照表（*.json）と全件突き合わせる。
//    対照表のフォルダの場所は Git に入れない tools/local-paths.json の mahjongTestdata に書く（公開リポジトリに場所を出さないため）。
//    対照表はこのリポジトリへ写さない（公開リポジトリのため、あちらの書類を持ち込まない）。あちらのフォルダが無ければ飛ばす。
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as E from '../app/js/games/mahjong-engine.js';

const TESTDATA = (() => {
  try { return JSON.parse(fs.readFileSync(fileURLToPath(new URL('./local-paths.json', import.meta.url)), 'utf8')).mahjongTestdata || ''; }
  catch { return ''; }
})();
let failed = 0;
let passed = 0;
const check = (name, ok, extra = '') => {
  if (ok) passed++;
  else { failed++; console.log(`NG  ${name}${extra ? ' ' + extra : ''}`); }
};
const section = (name) => console.log(`--- ${name}`);

function parseMelds(specs = []) {
  return specs.map((spec) => {
    const [type, k] = spec.split(':');
    const first = E.kindOf(k);
    if (type === 'pon') return { type: E.KOUTSU, first, open: true };
    if (type === 'chi') return { type: E.SHUNTSU, first, open: true };
    if (type === 'kan') return { type: E.KANTSU, first, open: true };
    if (type === 'ankan') return { type: E.KANTSU, first, open: false };
    throw new Error('副露を読めない: ' + spec);
  });
}
const wind = (s, fallback) => (s ? E.kindOf(s) : fallback);
function toCtx(c = {}) {
  return {
    tsumo: !!c.tsumo, riichi: !!c.riichi, doubleRiichi: !!c.double_riichi, ippatsu: !!c.ippatsu, rinshan: !!c.rinshan,
    chankan: !!c.chankan, haitei: !!c.haitei, houtei: !!c.houtei, tenho: !!c.tenho, chiho: !!c.chiho, renho: !!c.renho,
    northYakuhai: !!c.north_yakuhai, openRiichi: !!c.open_riichi, openRiichiDealIn: !!c.open_riichi_deal_in, roundWind: wind(c.round, E.EAST), seatWind: wind(c.seat, E.EAST + 1),
  };
}
const formatHits = (hits) => hits.map((h) => (h.yakuman === 1 ? `${E.YAKU_NAMES[h.id]}:役満`
  : h.yakuman > 1 ? `${E.YAKU_NAMES[h.id]}:${h.yakuman}倍役満` : `${E.YAKU_NAMES[h.id]}:${h.han}`)).join('・');
const load = (name) => JSON.parse(fs.readFileSync(`${TESTDATA}/${name}.json`, 'utf8'));

if (!TESTDATA || !fs.existsSync(TESTDATA)) {
  console.log('元のアプリの対照表が見つからないので、突き合わせを飛ばします（tools/local-paths.json の mahjongTestdata）');
} else {
  section('和了形（shape.json）');
  for (const tc of load('shape').cases) {
    const shapes = E.decompose(E.parseCounts(tc.hand));
    check(tc.id, (shapes.length > 0) === tc.win && (tc.shapes === undefined || shapes.length === tc.shapes), `${shapes.length}通り`);
  }
  section('待ち（wait.json）');
  for (const tc of load('wait').cases) {
    const found = new Set();
    for (const s of E.decompose(E.parseCounts(tc.hand), parseMelds(tc.open))) for (const p of E.placementsOf(s, E.kindOf(tc.win))) found.add(p.wait);
    const got = [...found].sort((a, b) => a - b).map((w) => E.WAIT_NAMES[w]).join(',');
    check(tc.id, got === tc.waits.join(','), `${got} / 正解 ${tc.waits.join(',')}`);
  }
  section('役（yaku.json）');
  for (const tc of load('yaku').cases) {
    const best = E.bestHand(E.parseCounts(tc.concealed), parseMelds(tc.open), E.kindOf(tc.win), toCtx(tc.ctx), 0);
    const got = best ? formatHits(best.yaku) : '役なし';
    check(tc.id, got === tc.yaku.join('・'), `\n    got:  ${got}\n    want: ${tc.yaku.join('・')}`);
  }
  section('符（fu.json）');
  for (const tc of load('fu').cases) {
    const ctx = toCtx(tc.ctx);
    const best = E.bestHand(E.parseCounts(tc.concealed), parseMelds(tc.open), E.kindOf(tc.win), ctx, 0);
    const fu = best ? E.evaluateFu(best.shape, best.placement, ctx, best.yaku) : -1;
    check(tc.id, fu === tc.fu, `${fu}符 / 正解 ${tc.fu}符`);
  }
  section('点数（score.json）');
  const score = load('score');
  for (const tc of score.payments) {
    const r = { base: E.basePoints(tc.han, tc.fu) };
    if (tc.kind === 'ron') {
      const got = E.ronPayment(r, tc.dealer, tc.honba, tc.players || 4);
      check(tc.id, got === tc.ron, `${got} / 正解 ${tc.ron}`);
    } else {
      const [fd, fo] = E.tsumoPayment(r, tc.dealer, tc.honba);
      check(tc.id, fd === tc.from_dealer && fo === tc.from_others, `${fd}/${fo} / 正解 ${tc.from_dealer}/${tc.from_others}`);
    }
  }
  for (const tc of score.hands) {
    const ctx = toCtx(tc.ctx);
    const r = E.bestHand(E.parseCounts(tc.concealed), parseMelds(tc.open), E.kindOf(tc.win), ctx, tc.dora);
    if (!!r !== tc.win_ok) { check(tc.id, false, '和了の可否が違う'); continue; }
    if (!r) { check(tc.id, true); continue; }
    let pay;
    let want;
    if (ctx.tsumo) { pay = E.tsumoPayment(r, tc.dealer, tc.honba).join('/'); want = `${tc.from_dealer}/${tc.from_others}`; } else { pay = String(E.ronPayment(r, tc.dealer, tc.honba)); want = String(tc.ron); }
    check(tc.id, r.han === tc.han && E.limitName(r) === tc.limit && pay === want, `${r.han}翻 ${E.limitName(r)} ${pay} / 正解 ${tc.han}翻 ${tc.limit} ${want}`);
  }
  section('向聴数（shanten.json）');
  for (const tc of load('shanten').cases) {
    const got = E.shanten(E.parseCounts(tc.hand), tc.fixed_melds || 0);
    check(tc.id, got === tc.shanten, `${got} / 正解 ${tc.shanten}`);
  }
  // 向聴数と分解の突き合わせ（あちらの shanten_test.go と同じ考え方）: 無作為の14枚で「-1 ⇔ 和了形」
  let seed = 12345;
  const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  let mismatch = 0;
  for (let t = 0; t < 3000; t++) {
    const pool = [];
    const kinds = t % 2 ? [0, 1, 2, 3, 4, 5, 6, 7, 8, 27, 28] : [...Array(34).keys()]; // 半分は牌の種類を絞って聴牌の近くを通す
    for (const k of kinds) for (let n = 0; n < 4; n++) pool.push(k);
    const c = Array(34).fill(0);
    for (let n = 0; n < 14; n++) c[pool.splice(Math.floor(rand() * pool.length), 1)[0]]++;
    if ((E.shanten(c) === -1) !== (E.decompose(c).length > 0)) mismatch++;
  }
  check('向聴数 -1 と和了形の一致（3000手）', mismatch === 0, `${mismatch}件の食い違い`);
}

// 2. 進行の決まり（mahjong.js）。局面を手で組んで確かめる
{
  const { default: mj, _test: T, diceMs } = await import('../app/js/games/mahjong.js');
  // "34m55s" → 牌の番号。赤ドラ（各種類の0枚目）は最後に使う
  const ids = (str, used = new Set()) => {
    const c = E.parseCounts(str);
    const out = [];
    c.forEach((n, k) => { for (let i = 0; i < n; i++) { const id = [1, 2, 3, 0].map((j) => k * 4 + j).find((x) => !used.has(x)); used.add(id); out.push(id); } });
    return out;
  };
  // 4人の局面で、席0の番（14枚目をツモったところ）。hands は席ごとの文字列
  function table(hands, n = 4) {
    const s = mj.init(n, 1, { rules: { players: n } });
    const used = new Set();
    s.h.hands = hands.map((x) => ids(x, used));
    s.h.melds = s.h.hands.map(() => []);
    s.h.rivers = s.h.hands.map(() => []);
    s.h.turn = 0;
    s.h.drawn = s.h.hands[0].at(-1);
    s.h.phase = 'turn';
    s.h.waits = s.h.hands.map((_, p) => (p === 0 ? [] : T.waitsOf(s, p)));
    return s;
  }
  const act = (s, m) => mj.apply(s, { n: s.seq, ...m });
  const tile = (s, p, k) => s.h.hands[p].find((id) => T.kindOf(id) === E.kindOf(k));
  section('進行の決まり');
  const tenpai25m = '34m234p567p678s55s'; // 二萬・五萬待ち（断幺九・平和）

  // 捨て牌フリテン
  {
    const s = table(['2m1112223334z', tenpai25m, '19m19p19s1234567z', '19m19p19s1234567z']);
    let o = T.claimOptions(s, 0, tile(s, 0, '2m'), 'discard');
    check('聴牌の人は待ちの牌でロンできる', o[1]?.includes('ron'));
    s.h.rivers[1] = [{ id: 4 * 4 + 3, riichi: false, taken: false }]; // 自分の河に五萬
    o = T.claimOptions(s, 0, tile(s, 0, '2m'), 'discard');
    check('待ちの牌が自分の河にあるとロンできない（捨て牌フリテン）', !o[1]?.includes('ron'));
  }
  // 同巡フリテン: 見送ったら、自分のツモ番まで別の待ちでもロンできない（聴牌は席2。席1が間に打つ）
  {
    const s = table(['2m1112223334z', '5m19p19s1234567z', tenpai25m, '19m19p19s1234567z']);
    let x = act(s, { a: 'd', t: tile(s, 0, '2m'), p: 0 });
    check('捨て牌で確認が開く', x?.h.phase === 'claim' && x.h.claim.options[2]?.includes('ron'));
    x = act(x, { a: 'pass', p: 2 });
    check('見送ると同巡フリテンが付く', x?.h.furitenTemp[2] === true && x.h.turn === 1, `phase=${x?.h.phase}`);
    const o = T.claimOptions(x, 1, tile(x, 1, '5m'), 'discard');
    check('同じ巡のうちは別の待ち（五萬）でもロンできない', !o[2]?.includes('ron'));
    x = act(x, { a: 'd', t: tile(x, 1, '5m'), p: 1 });
    if (x?.h.phase === 'claim') x = act(x, { a: 'timeout', p: -1 });
    check('自分のツモ番が来たら同巡フリテンが消える', x?.h.turn === 2 && x.h.furitenTemp[2] === false);
  }
  // 詳細設定「赤ドラ」「喰いタン」（2026-10-06）
  {
    const s = table(['2m1112223334z', '34m567p678s55s', '19m19p19s1234567z', '19m19p19s1234567z']);
    s.h.melds[1] = [{ type: 'pon', tiles: ids('222p'), called: null, from: 2 }];
    s.h.noCalls = false; // 1巡目の人和にしない
    const win = tile(s, 0, '2m');
    check('喰いタンありなら鳴いた断幺九で和了れる', !!T.winResult(s, 1, win));
    s.rules = { ...s.rules, kuitan: false };
    check('喰いタンなしなら鳴いた断幺九だけでは和了れない', T.winResult(s, 1, win) === null);
    const c = table(['2m1112223334z', tenpai25m, '19m19p19s1234567z', '19m19p19s1234567z']);
    c.rules = { ...c.rules, kuitan: false };
    c.h.noCalls = false;
    const cr = T.winResult(c, 1, tile(c, 0, '2m'));
    check('喰いタンなしでも門前の断幺九は付く', cr?.yaku.some((y) => E.YAKU_NAMES[y.id] === '断幺九'));
    const r = table(['2m1112223334z', tenpai25m, '19m19p19s1234567z', '19m19p19s1234567z']);
    const i = r.h.hands[1].findIndex((id) => T.kindOf(id) === E.kindOf('5s'));
    r.h.hands[1][i] = 88; // 赤い五索
    r.h.noCalls = false;
    check('赤ドラありなら赤い五は1翻', T.winResult(r, 1, tile(r, 0, '2m'))?.dora.red === 1);
    r.rules = { ...r.rules, red: false };
    check('赤ドラなしなら赤い五を数えない', T.winResult(r, 1, tile(r, 0, '2m'))?.dora.red === 0);
    check('最初は赤ドラ・喰いタンともあり', mj.init(4, 1, { rules: {} }).rules.red === true && mj.init(4, 1, { rules: {} }).rules.kuitan === true);
  }
  // 喰い替え: チーしたあと打てる牌が無くなるチーは出さない
  {
    const s = table(['6m1112223334z55z', '45m36m', '19m19p19s1234567z', '19m19p19s1234567z']);
    s.h.melds[1] = [{ type: 'pon', tiles: ids('111p'), called: null, from: 2 }, { type: 'pon', tiles: ids('222p', new Set(ids('111p'))), called: null, from: 2 }, { type: 'pon', tiles: ids('999p'), called: null, from: 2 }];
    check('現物と筋しか残らないチーは出さない', T.chiOptions(s, 1, tile(s, 0, '6m')).every((c) => c.map(T.kindOf).sort().join() !== '3,4'));
    s.h.hands[1] = ids('45m9p3m');
    check('ほかの牌が残るチーは出す', T.chiOptions(s, 1, tile(s, 0, '6m')).some((c) => c.map(T.kindOf).sort().join() === '3,4'));
    // 反対向き: 3萬を 45萬 でチーすると、3萬と6萬が打てない
    const t2 = table(['3m1112223334z55z', '45m36m', '19m19p19s1234567z', '19m19p19s1234567z']);
    t2.h.melds[1] = s.h.melds[1];
    check('下の端を鳴いたときも筋（6萬）は打てない', T.chiOptions(t2, 1, tile(t2, 0, '3m')).every((c) => c.map(T.kindOf).sort().join() !== '3,4'));
  }
  // リーチは聴牌のときだけ
  {
    const s = table(['234m234p567p678s59s', '', '', '']);
    s.h.hands[0] = ids('234m234p567p678s59s'); // 9索を切れば聴牌（五索単騎）、2萬を切っても聴牌でない
    s.h.drawn = s.h.hands[0].at(-1);
    check('聴牌にならない牌ではリーチできない', act(s, { a: 'd', t: tile(s, 0, '2m'), r: true, p: 0 }) === null);
    const x = act(s, { a: 'd', t: tile(s, 0, '9s'), r: true, p: 0 });
    check('聴牌になる牌でリーチできる', !!x);
  }
  // 頭ハネ: 2人がロンできるとき、打った人に近い人だけが和了る
  {
    const s = table(['2m1112223334z', tenpai25m, tenpai25m.replace('678s', '678p'), '19m19p19s1234567z']);
    let x = act(s, { a: 'd', t: tile(s, 0, '2m'), p: 0 });
    check('2人にロンの確認が出る', x?.h.claim.options[1]?.includes('ron') && x.h.claim.options[2]?.includes('ron'));
    const far = act(x, { a: 'ron', p: 2 });
    check('遠い人のロンだけでは決まらない（近い人を待つ）', far?.h.phase === 'claim');
    const end = act(far, { a: 'ron', p: 1 });
    check('近い人が和了る（ダブロンなし）', end?.h.phase === 'end' && end.h.end.winner === 1 && end.h.end.deltas[2] === 0);
    const near = act(x, { a: 'ron', p: 1 });
    check('近い人がロンしたら、遠い人を待たずに決まる', near?.h.phase === 'end' && near.h.end.winner === 1);
  }
  // 3人麻雀のツモ損: 子のツモは親と子の2人だけが払う
  {
    const s = table(['19m19p19s1234567z9m', '19m19p19s1234567z', '19m19p19s1234567z'], 3);
    s.h.turn = 1; // 席0が親。席1（子）が国士無双をツモ
    s.h.hands[1] = ids('19m19p19s12345677z', new Set(s.h.hands[0]));
    s.h.drawn = s.h.hands[1][0]; // 一萬をツモ（中の対子があるので十三面待ちではない）
    s.h.discards[1] = 1; // 1巡目ではない（地和にしない）
    const x = act(s, { a: 'tsumo', p: 1 });
    const d = x?.h.end.deltas;
    check('3人のツモ損（子の役満: 親16000・子8000の計24000）', d && d[1] === 24000 && d[0] === -16000 && d[2] === -8000, JSON.stringify(d));
  }
  // 詳細設定「割れ目」（2026-12-29 の65回目の案）: 割れ目の人は受け取る点も払う点も2倍。本場・供託はそのまま
  {
    check('割れ目は最初は「なし」で、局面に何も足さない', !('wareme' in mj.init(4, 1, { rules: {} }).rules) && !('ware' in mj.init(4, 1, { rules: {} }).h));
    check('割れ目の席は親を1と数えてサイコロの目だけ進む', T.wareOf(0, [2, 3], 4) === 0 && T.wareOf(0, [1, 1], 4) === 1 && T.wareOf(2, [3, 3], 4) === 3 && T.wareOf(1, [1, 2], 3) === 0);
    const seen = new Set();
    let same = true;
    for (let seed = 1; seed <= 40; seed++) {
      const a = mj.init(4, seed, { rules: { wareme: true } }), b = mj.init(4, seed, { rules: {} });
      seen.add(a.h.ware);
      if (JSON.stringify(a.h.wall) !== JSON.stringify(b.h.wall) || JSON.stringify(a.h.hands) !== JSON.stringify(b.h.hands)) same = false;
      if (!a.h.dice.every((v) => v >= 1 && v <= 6) || a.h.ware !== T.wareOf(0, a.h.dice, 4)) same = false;
    }
    check('割れ目ありでも山と配牌は同じ・割れ目は4人のだれにもなる', same && seen.size === 4, [...seen].join());
    {
      let s = mj.init(4, 3, { rules: { wareme: true } });
      const rolls = [];
      for (let k = 0; k < 12; k++) {
        rolls.push(s.h.dice.join());
        s = mj.apply({ ...s, h: { ...s.h, phase: 'end', acks: [], end: { over: false, next: { kyoku: k % 4, honba: 0 } } } }, { p: -1, a: 'next', n: s.seq });
      }
      check('割れ目のサイコロは毎局ふり直す', new Set(rolls).size >= 6, rolls.join(' '));
    }
    const ron = (ware) => {
      const s = table(['2m1112223334z', tenpai25m, '19m19p19s1234567z', '19m19p19s1234567z']);
      s.honba = 2; s.kyotaku = 1;
      if (ware !== null) s.h.ware = ware;
      const x = act(act(s, { a: 'd', t: tile(s, 0, '2m'), p: 0 }), { a: 'ron', p: 1 });
      return x.h.end;
    };
    const base = ron(null), plain = -base.deltas[0] - 600; // 本場 300×2 を除いた和了の点
    check('割れ目が関係ないロンは今までと同じ', JSON.stringify(ron(3).deltas) === JSON.stringify(base.deltas) && ron(3).ware === undefined);
    for (const [ware, who] of [[1, '和了った人'], [0, '放銃した人']]) {
      const e = ron(ware);
      check(`割れ目が${who}なら和了の点だけ2倍（本場・供託はそのまま）`, plain > 0 && e.deltas[0] === -(plain * 2 + 600) && e.deltas[1] === plain * 2 + 600 + 1000 && e.ware === ware, JSON.stringify(e.deltas));
      check(`割れ目が${who}: 結果の矢印に出す元の点`, JSON.stringify(e.plain) === JSON.stringify({ 0: plain + 600 }), JSON.stringify(e.plain));
    }
    check('割れ目が関係ない和了には元の点を持たない', !('plain' in ron(3)));
    {
      // サイコロを見せている間、CPU は待つ（UI・UX の41回目）
      const a = mj.init(4, 5, { rules: { wareme: true } }), b = mj.init(4, 5, { rules: {} });
      const later = mj.apply(a, { ...mj.cpu(a, 0), p: 0 });
      check('割れ目のサイコロ: 局の始めだけ CPU が待つ', mj.cpuDelay(a) - mj.cpuDelay(b) >= diceMs(a.h) && diceMs(a.h) > 1500 && diceMs(a.h) < 2700 && mj.cpuDelay(later) <= 450, [mj.cpuDelay(a), diceMs(a.h), mj.cpuDelay(later)].join());
    }
    const tsumo = (ware) => {
      const s = table(['19m19p19s1234567z9m', '19m19p19s1234567z', '19m19p19s1234567z'], 3);
      s.h.turn = 1; s.h.hands[1] = ids('19m19p19s12345677z', new Set(s.h.hands[0])); s.h.drawn = s.h.hands[1][0]; s.h.discards[1] = 1; s.honba = 1;
      s.h.ware = ware;
      return act(s, { a: 'tsumo', p: 1 }).h.end.deltas.join();
    };
    check('割れ目がツモった人なら全員から2倍', tsumo(1) === '-32100,48200,-16100', tsumo(1));
    check('割れ目が払う人ならその人だけ2倍', tsumo(0) === '-32100,40200,-8100' && tsumo(2) === '-16100,32200,-16100', tsumo(0) + ' / ' + tsumo(2));
  }
  // 荒牌流局のノーテン罰符
  {
    const s = table(['1m258m258p258s1357z', tenpai25m, '19m19p19s1234567z', '19m19p19s1234567z']);
    s.h.hands[2] = s.h.hands[2].slice(0, 12).concat(ids('5s', new Set(s.h.hands.flat()))); // 席2・3はノーテン
    s.h.hands[3] = s.h.hands[3].slice(0, 12).concat(ids('6s', new Set(s.h.hands.flat())));
    s.h.draw = s.h.L - 14; // 山の残り0枚
    const x = act(s, { a: 'd', t: tile(s, 0, '1m'), p: 0 });
    const d = x?.h.end?.deltas;
    check('聴牌1人なら3000点を受け取り、ノーテン3人が1000点ずつ払う', x?.h.end?.type === 'draw' && d[1] === 3000 && d[0] === -1000 && d[3] === -1000, JSON.stringify(d));
    s.h.hands[3] = ids('11m19p19s123456z', new Set(s.h.hands.flat())); // 席3が一萬の対子を持っていても
    check('山が0枚の捨て牌はポンできない（ロンだけ）', !T.claimOptions(s, 0, tile(s, 0, '1m'), 'discard')[3]);
    s.h.draw = s.h.L - 15;
    check('山が残っていればポンできる', T.claimOptions(s, 0, tile(s, 0, '1m'), 'discard')[3]?.includes('pon'));
  }
  // 詳細設定「テンパイまであと何枚」（2026-10-07 の18回目の案）。見せるだけの shantenView
  {
    check('テンパイまであと何枚は最初は「なし」', mj.init(4, 1, { rules: {} }).rules.shanten === false && mj.init(4, 1, { rules: { shanten: true } }).rules.shanten === true);
    const s = table(['234m234p567p678s59s', tenpai25m, '1m258m258p258s135z', '19m19p19s1234567z']);
    let v = T.shantenView(s, 1);
    check('13枚の聴牌は0', v.n === 0 && !v.after, JSON.stringify(v));
    check('国士無双の13面待ちも0', T.shantenView(s, 3).n === 0);
    check('ばらばらの手は大きい数', T.shantenView(s, 2).n >= 4, JSON.stringify(T.shantenView(s, 2)));
    v = T.shantenView(s, 0);
    check('14枚で選ぶ前は一番良く切ったとき（九索を切れば聴牌）', v.n === 0 && !v.after, JSON.stringify(v));
    v = T.shantenView(s, 0, tile(s, 0, '2m'));
    check('二萬を選ぶと切ったあとは1枚', v.n === 1 && v.after, JSON.stringify(v));
    check('手にない牌を選んでいても選ぶ前と同じ', T.shantenView(s, 0, tile(s, 1, '2m')).after === false);
    const t2 = table(['234m234p567p678s55s', '', '', '']);
    s.h.hands[0] = t2.h.hands[0];
    check('和了りの形は -1', T.shantenView(t2, 0).n === -1, JSON.stringify(T.shantenView(t2, 0)));
  }
  // 詳細設定「安全な牌に印」（2026-10-28）。リーチした人全員の現物だけ。リーチがいなければ null。自分のリーチは数えない
  {
    check('安全な牌に印は最初は「なし」', mj.init(4, 1, { rules: {} }).rules.safe === undefined && mj.init(4, 1, { rules: { safe: true } }).rules.safe === true);
    const s = table(['234m234p567p678s59s', '19m19p19s1234567z', '19m19p19s1234567z', '19m19p19s1234567z']);
    const k = (str) => E.kindOf(str);
    const riv = (p, str) => { s.h.rivers[p] = ids(str, new Set()).map((id) => ({ id, riichi: false, taken: false, tsumogiri: false })); };
    riv(1, '29m1z'); riv(2, '9m3p'); riv(3, '1z');
    check('リーチがいなければ印は無い', T.safeKinds(s, 0) === null);
    s.h.riichi[0] = 1;
    check('自分のリーチは数えない', T.safeKinds(s, 0) === null);
    s.h.riichi[1] = 1;
    check('リーチした人の河の牌が安全', [...T.safeKinds(s, 0)].sort().join() === [k('2m'), k('9m'), k('1z')].sort().join());
    s.h.riichi[2] = 1;
    check('2人リーチなら両方の現物だけ', [...T.safeKinds(s, 0)].join() === String(k('9m')));
  }
  // 詳細設定「待ち牌の表示」（2026-10-07）。見せるだけの waitView
  {
    check('ツモ切りの表示は最初は「なし」', mj.init(4, 1, { rules: {} }).rules.tsumogiri === false && mj.init(4, 1, { rules: { tsumogiri: true } }).rules.tsumogiri === true);
    check('待ち牌の表示は最初は「なし」', mj.init(4, 1, { rules: {} }).rules.waits === false && mj.init(4, 1, { rules: { waits: true } }).rules.waits === true);
    const nonTen = '1m258m258p258s1357z';
    const s = table(['234m234p567p678s59s', tenpai25m, nonTen, '19m19p19s1234567z']);
    const k = (str) => E.kindOf(str);
    let v = T.waitView(s, 1);
    check('13枚の聴牌なら待ちが出る（二萬・五萬）', v.kinds.join() === [k('2m'), k('5m')].join() && !v.furiten && !v.after, JSON.stringify(v));
    check('聴牌でなければ待ちは空', T.waitView(s, 2).kinds.length === 0 && !T.waitView(s, 2).furiten);
    check('国士無双の13面待ちも出る', T.waitView(s, 3).kinds.length === 13);
    s.h.rivers[1] = [{ id: 4 * 4 + 3, riichi: false, taken: false }]; // 自分の河に五萬
    check('待ちの牌が自分の河にあればフリテン', T.waitView(s, 1).furiten === true);
    s.h.rivers[1] = [];
    s.h.furitenTemp[1] = true;
    check('見送ったあと（同巡フリテン）もフリテン', T.waitView(s, 1).furiten === true);
    s.h.furitenTemp[1] = false;
    s.h.furitenRiichi[1] = true;
    check('リーチ後に見送ったあともフリテン', T.waitView(s, 1).furiten === true);
    // ロンするか選んでいる間（見送る前）は、openClaim が先に立てた furitenTemp があってもフリテンと出さない（2026-10-10 の Codex の点検）
    s.h.furitenRiichi[1] = false;
    s.h.furitenTemp[1] = true;
    s.h.phase = 'claim';
    s.h.claim = { from: 0, id: 4 * 4, src: 'discard', options: { 1: ['ron'] }, responses: {} };
    check('ロンを選べる間はフリテンと出さない', T.waitView(s, 1).furiten === false);
    // 見送ったあとは、ほかの人の返事待ちの間もフリテンと出す（2026-11-19 の Codex の点検）
    s.h.claim.responses = { 1: { a: 'pass' } };
    check('ロンを見送ったあとは返事待ちの間もフリテン', T.waitView(s, 1).furiten === true);
    s.h.claim.responses = { 1: { a: 'ron' } };
    check('ロンと答えたあとはフリテンと出さない', T.waitView(s, 1).furiten === false);
    s.h.claim.responses = {};
    s.h.claim.options = { 1: ['pon'] };
    check('ロンを選べない（役なしなど）ならフリテン', T.waitView(s, 1).furiten === true);
    s.h.phase = 'play';
    s.h.claim = null;
    s.h.furitenTemp[1] = false;
    s.h.furitenRiichi[1] = false;
    // 14枚（自分の番で切る前）: 選んでいなければ出さない。選んだ牌を切ったときの待ちを出す
    check('14枚で牌を選ぶ前は出さない', T.waitView(s, 0).kinds.length === 0);
    v = T.waitView(s, 0, tile(s, 0, '9s'));
    check('九索を選ぶと五索・八索待ち', v.kinds.join() === [k('5s'), k('8s')].join() && v.after && !v.furiten, JSON.stringify(v));
    check('二萬を選ぶと聴牌しないので空', T.waitView(s, 0, tile(s, 0, '2m')).kinds.length === 0);
    s.h.rivers[0] = [{ id: tile(s, 0, '5s') ^ 1, riichi: false, taken: false }];
    check('選んだ牌を切ったときの待ちが河にあればフリテン', T.waitView(s, 0, tile(s, 0, '9s')).furiten === true);
    s.h.rivers[0] = [];
    const t2 = table(['234m234p567p678s55s', '', '', '']); // 五索を切ると五索・八索待ち（切る牌が待ち）
    check('切る牌そのものが待ちならフリテン', T.waitView(t2, 0, tile(t2, 0, '5s')).furiten === true && T.waitView(t2, 0, tile(t2, 0, '5s')).kinds.join() === [k('5s'), k('8s')].join());
    // リーチ中は14枚でも今の待ち。局面は変えない
    s.h.riichi[0] = 1;
    s.h.waits[0] = [k('5s')];
    check('リーチ中は切る前でも今の待ち', T.waitView(s, 0).kinds.join() === String(k('5s')) && !T.waitView(s, 0).after);
    check('待ちを数えても手牌は変わらない', s.h.hands[0].length === 14);
  }
  // 自分の手牌で4枚とも使っている牌（5枚目）は待ちに数えない。リーチもできない（2026-11-19 の Codex 点検）
  {
    const s = table(['6666s345m678m123p7z', '1111m234p567p789s', '', '']);
    check('5枚目の一萬だけを待つ形は聴牌でない', T.waitsOf(s, 1).length === 0, JSON.stringify(T.waitsOf(s, 1)));
    check('5枚目だけを待つ形は「テンパイ」と出さない', T.shantenView(s, 1).n === 1, JSON.stringify(T.shantenView(s, 1)));
    check('5枚目の六索だけを待つ形（中を切る）ではリーチできない', !T.turnOptions(s).riichi.includes(E.kindOf('7z')), JSON.stringify(T.turnOptions(s).riichi));
    const t = table(['6665s345m678m123p7z', '', '', '']);
    check('4枚目までの待ちがあればリーチできる（比べる形）', T.turnOptions(t).riichi.includes(E.kindOf('7z')), JSON.stringify(T.turnOptions(t).riichi));
  }
  // 槍槓でも一発が付く。ロンされた牌は加槓から外す。だれもロンしなければ一発が消える（2026-11-19 の Codex 点検）
  {
    const mk = () => {
      const s = table(['2m111z222z333z4z', tenpai25m, '', '']);
      s.h.melds[0] = [{ type: 'pon', tiles: [4, 6, 7], called: 4, from: 2 }];
      s.h.noCalls = false;
      s.h.riichi[1] = 1;
      s.h.ippatsu[1] = true;
      return act(s, { a: 'kakan', k: E.kindOf('2m'), p: 0 });
    };
    const x = mk();
    check('加槓で確認が開き、一発が残っている', x?.h.phase === 'claim' && x.h.claim.options[1]?.includes('ron') && x.h.ippatsu[1] === true, `phase=${x?.h.phase}`);
    const end = act(x, { a: 'ron', p: 1 });
    const names = end?.h.end?.yaku.map((y) => y.name) ?? [];
    check('槍槓のロンに一発が付く', names.includes('一発') && names.includes('槍槓'), names.join());
    check('ロンされた牌は加槓から外れてポンに戻る', end?.h.melds[0][0].type === 'pon' && end.h.melds[0][0].tiles.length === 3 && !end.h.melds[0][0].tiles.includes(end.h.end.win));
    const pass = act(mk(), { a: 'pass', p: 1 });
    check('だれもロンしなければ一発が消える', pass?.h.ippatsu[1] === false && pass.h.melds[0][0].type === 'kakan');
  }
  // 3人麻雀で抜いた北へのロン: 取られた北は抜いた人の抜きドラから外れ、和了の牌（end.win）にだけ残る（2026-11-20 の Codex の点検。
  // test-mahjong-play.mjs の無作為の対局ではこの場面がまず起きず、外さなくしても落ちなかった）
  {
    const s = table(['19m19p19s1235677z4z', '123p456p789s111s4z', ''], 3);
    s.h.riichi[1] = 1; // 北の単騎待ちに役を付ける
    const x = act(s, { a: 'nuki', p: 0 });
    check('北を抜くと確認が開き、北待ちの人はロンできる', x?.h.phase === 'claim' && x.h.claim.options[1]?.includes('ron'), `phase=${x?.h.phase}`);
    const end = x && act(x, { a: 'ron', p: 1 });
    const win = end?.h.end?.win;
    check('抜いた北へのロンで、取られた北は抜いた人の抜きドラから外れる', end?.h.end?.type === 'ron' && T.kindOf(win) === E.NORTH && !end.h.nuki[0].includes(win), `type=${end?.h.end?.type} nuki=${end?.h.nuki[0]}`);
  }

  // 3. 役の早見表（2026-10-07）。表の役の名前と翻数が、エンジンで実際に数えた翻数と食い違わないか
  section('役の早見表');
  {
    const G = T.YAKU_GUIDE;
    const names = G.flatMap((r) => r.names);
    // 元のアプリのカードのある卓だけの役（このゲームでは付かないので表に載せない。mahjong-engine.js の YAKU_NAMES の末尾）
    const NOT_HERE = ['オープン立直', 'オープン立直放銃'];
    const here = E.YAKU_NAMES.filter((n) => !NOT_HERE.includes(n));
    check('表の役はエンジンの役と同じ（多すぎも足りなさもない）', names.length === here.length && here.every((n) => names.filter((x) => x === n).length === 1),
      `表だけ: ${names.filter((n) => !here.includes(n))} / 表に無い: ${here.filter((n) => !names.includes(n))}`);
    const order = G.map((r) => (r.yakuman ? 100 : r.han));
    check('翻数の少ない順で、役満は最後', order.every((x, i) => i === 0 || order[i - 1] <= x));
    check('ひとこと説明は短い（20字まで）', G.every((r) => r.desc.length <= 20), G.filter((r) => r.desc.length > 20).map((r) => r.label).join());
    // その役が付く例（鳴かない手と、鳴いた手）。[手牌（和了牌を含む）, 副露, 和了牌, 場の様子]。鳴いた例が無いのは、鳴きの関係しない役
    const ex = {
      立直: [['123m456p789s234m55p', [], '5p', { riichi: true }], ['456p789s234m55p', ['chi:1m'], '5p', { riichi: true }]],
      ダブル立直: [['123m456p789s234m55p', [], '5p', { double_riichi: true }], ['456p789s234m55p', ['chi:1m'], '5p', { double_riichi: true }]],
      一発: [['123m456p789s234m55p', [], '5p', { riichi: true, ippatsu: true }], ['456p789s234m55p', ['chi:1m'], '5p', { riichi: true, ippatsu: true }]],
      門前清自摸和: [['123m456p789s234m55p', [], '5p', { tsumo: true }], ['456p789s234m55p', ['chi:1m'], '5p', { tsumo: true }]],
      平和: [['123m456p789s234m55p', [], '4m'], ['456p789s234m55p', ['chi:1m'], '4m']],
      断幺九: [['234m456p678s345m22p', [], '2p'], ['456p678s345m22p', ['chi:2m'], '2p']],
      一盃口: [['112233m456p789s55p', [], '5p'], ['123m456p789s55p', ['chi:1m'], '5p']],
      '役牌 白': [['555z123m456p789s11p', [], '1p'], ['123m456p789s11p', ['pon:5z'], '1p']],
      '役牌 發': [['666z123m456p789s11p', [], '1p'], ['123m456p789s11p', ['pon:6z'], '1p']],
      '役牌 中': [['777z123m456p789s11p', [], '1p'], ['123m456p789s11p', ['pon:7z'], '1p']],
      '役牌 場風': [['111z123m456p789s11p', [], '1p'], ['123m456p789s11p', ['pon:1z'], '1p']],
      '役牌 自風': [['222z123m456p789s11p', [], '1p'], ['123m456p789s11p', ['pon:2z'], '1p']],
      '役牌 北': [['444z123m456p789s11p', [], '1p', { north_yakuhai: true }], ['123m456p789s11p', ['pon:4z'], '1p', { north_yakuhai: true }]],
      嶺上開花: [['123m456p789s234m55p', [], '5p', { rinshan: true, tsumo: true }], ['456p789s234m55p', ['chi:1m'], '5p', { rinshan: true, tsumo: true }]],
      槍槓: [['123m456p789s234m55p', [], '5p', { chankan: true }], ['456p789s234m55p', ['chi:1m'], '5p', { chankan: true }]],
      海底摸月: [['123m456p789s234m55p', [], '5p', { haitei: true, tsumo: true }], ['456p789s234m55p', ['chi:1m'], '5p', { haitei: true, tsumo: true }]],
      河底撈魚: [['123m456p789s234m55p', [], '5p', { houtei: true }], ['456p789s234m55p', ['chi:1m'], '5p', { houtei: true }]],
      七対子: [['1122m3344p5566s77z', [], '7z'], ['1122m3344p55s', ['pon:7z'], '5s']],
      対々和: [['111m444m222p333s55z', [], '1m'], ['333s444m55z', ['pon:1m', 'pon:2p'], '5z']],
      三暗刻: [['111m222p333s456m77z', [], '7z'], ['111m222p333s77z', ['pon:9s'], '7z']],
      三色同刻: [['111m111p111s456m77z', [], '7z'], ['111p111s456m77z', ['pon:1m'], '7z']],
      三色同順: [['123m123p123s456m77z', [], '7z'], ['123p123s456m77z', ['chi:1m'], '7z']],
      一気通貫: [['123456789m456p77z', [], '7z'], ['456789m456p77z', ['chi:1m'], '7z']],
      混全帯幺九: [['123m789p111s999m77z', [], '7z'], ['789p111s999m77z', ['chi:1m'], '7z']],
      三槓子: [['456m77z', ['ankan:1m', 'ankan:2p', 'ankan:3s'], '7z'], ['456m77z', ['kan:1m', 'kan:2p', 'kan:3s'], '7z']],
      小三元: [['555z666z77z123m456p', [], '7z'], ['666z77z123m456p', ['pon:5z'], '7z']],
      混老頭: [['111m999p111s999s11z', [], '1m'], ['999p111s999s11z', ['pon:1m'], '1z']],
      二盃口: [['112233m445566p77z', [], '7z'], ['123m445566p77z', ['chi:1m'], '7z']],
      純全帯幺九: [['123m789m123p789s11s', [], '1s'], ['789m123p789s11s', ['chi:1m'], '1s']],
      混一色: [['123m456m789m111z22m', [], '2m'], ['456m789m111z22m', ['chi:1m'], '2m']],
      清一色: [['123m345m456m789m22m', [], '2m'], ['345m456m789m22m', ['chi:1m'], '2m']],
      国士無双: [['19m19p19s1234567z9m', [], '1m'], ['19m19p19s123456z', ['pon:7z'], '1m']],
      四暗刻: [['111m222p333s444m55z', [], '1m', { tsumo: true }], ['222p333s444m55z', ['pon:1m'], '2p', { tsumo: true }]],
      大三元: [['555z666z777z123m11p', [], '1p'], ['666z777z123m11p', ['pon:5z'], '1p']],
      字一色: [['111z222z333z555z66z', [], '1z'], ['222z333z555z66z', ['pon:1z'], '6z']],
      小四喜: [['111z222z333z44z123m', [], '1m'], ['222z333z44z123m', ['pon:1z'], '1m']],
      大四喜: [['111z222z333z444z11m', [], '1z'], ['222z333z444z11m', ['pon:1z'], '1m']],
      緑一色: [['234s234s666s888s66z', [], '6z'], ['234s666s888s66z', ['chi:2s'], '6z']],
      清老頭: [['111m999m111p999p11s', [], '1m'], ['999m111p999p11s', ['pon:1m'], '1s']],
      九蓮宝燈: [['11123455678999m', [], '2m'], ['11456789999m', ['chi:1m'], '1m']],
      四槓子: [['77z', ['ankan:1m', 'ankan:2p', 'ankan:3s', 'ankan:4m'], '7z'], ['77z', ['kan:1m', 'kan:2p', 'kan:3s', 'kan:4m'], '7z']],
      天和: [['123m456p789s234m55p', [], '5p', { tenho: true, tsumo: true }]],
      地和: [['123m456p789s234m55p', [], '5p', { chiho: true, tsumo: true }]],
      人和: [['123m456p789s234m55p', [], '5p', { renho: true }]],
    };
    // 2倍役満の例
    const doubles = {
      国士無双: ['19m19p19s1234567z1m', [], '1m'],
      四暗刻: ['111m222p333s444m55z', [], '5z'],
      九蓮宝燈: ['11123455678999m', [], '5m'],
    };
    // その手で、エンジンがその役に付ける一番大きい翻（付かなければ 0）
    const hanOf = ([hand, open, win, ctx = {}], name) => {
      let best = 0;
      for (const c of E.candidates(E.parseCounts(hand), parseMelds(open), E.kindOf(win), toCtx(ctx))) {
        for (const y of c.yaku) if (E.YAKU_NAMES[y.id] === name) best = Math.max(best, y.han);
      }
      return best;
    };
    for (const r of G) {
      const want = r.yakuman ? E.YAKUMAN_HAN * r.yakuman : r.han;
      const wantOpen = r.open ?? want;
      for (const name of r.names) {
        const [closed, opened] = ex[name] || [];
        if (!closed) { check(`${name} の例がある`, false); continue; }
        const got = hanOf(closed, name);
        check(`${name}: 鳴かないとき ${guideText(r)}`, got === want, `エンジンは ${got}翻`);
        if (opened) {
          const g2 = hanOf(opened, name);
          check(`${name}: 鳴いたとき ${r.open === 0 ? '付かない' : `${wantOpen}翻`}`, g2 === wantOpen, `エンジンは ${g2}翻`);
        } else check(`${name}: 鳴くと変わると書くなら、鳴いた例で確かめる`, r.open === undefined);
      }
      if (r.double) {
        const g = hanOf(doubles[r.names[0]] || ['', [], '1m'], r.names[0]);
        check(`${r.names[0]}: ${r.double}`, g === E.YAKUMAN_HAN * 2, `エンジンは ${g}翻`);
      }
    }
    const g4 = T.yakuGuide({ n: 4 });
    const g3 = T.yakuGuide({ n: 3 });
    check('役牌 北は3人麻雀の表だけに出る', !g4.some((r) => r.names.includes('役牌 北')) && g3.some((r) => r.names.includes('役牌 北')));
    const tan = (g) => g.find((r) => r.names.includes('断幺九'));
    check('喰いタンありなら断幺九は鳴いても1翻、なしなら「鳴くと付かない」', tan(g4).open === undefined && tan(T.yakuGuide({ kuitan: false })).open === 0);
    check('表を作っても元の表は変わらない', tan(T.yakuGuide({ kuitan: true })).open === undefined);
    { // 流局のまま終わって残った供託は1位に渡す（2026-11-19 本人の決定）
      const s = mj.init(4, 5, { rules: { length: 'one' } });
      const start = s.scores[0];
      s.scores[1] -= 1000; s.scores[2] -= 1000; s.kyotaku = 2; // 2人がリーチして流局した形
      s.scores[3] += 3000; s.scores[0] -= 3000;
      s.h.phase = 'end';
      s.h.acks = [];
      s.h.end = { type: 'draw', over: true, next: { kyoku: 1, honba: 1 }, deltas: [0, 0, 0, 0], tenpai: [false, false, false, true], hands: [null, null, null, null], title: '' };
      const r = mj.apply(s, { p: -1, a: 'next', n: s.seq });
      const res = r && mj.result(r);
      check('流局で終わったとき、残った供託は1位に入り、点の合計が減らない', !!res && r.kyotaku === 0 && res.kyotaku === 2 && res.ranking[0] === 3
        && res.scores[3] === start + 3000 + 2000 && res.scores.reduce((a, b) => a + b, 0) === start * 4, JSON.stringify(res));
    }
  }
}

function guideText(r) {
  return r.yakuman ? (r.yakuman > 1 ? `${r.yakuman}倍役満` : '役満') : `${r.han}翻`;
}

console.log(failed ? `\n${failed} 件の失敗（${passed} 件は OK）` : `\nすべて OK（${passed} 件）`);
process.exit(failed ? 1 : 0);
