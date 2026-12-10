// unverified-1211-view.html から読む（公開しない）。docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、
// 部屋では出しにくい局面（CPU どうしの対局を種を変えて進めて探すか、手札を手で作る）を描かせ、見立てどおりかをページの中で確かめる。
// 終わったら window.__done = true、結果は window.__result、見立てと違えば window.__error（NG で始まる文）。
// 使い方: node tools/probes/unverified-1203-view.mjs --page unverified-1211-view.html --run <名前> --out <フォルダ>（まとめて流すのは tools/probes/unverified-1211.mjs）
//   mj-kuitan … 麻雀: 鳴いた手の断幺九で和了った局の結果の画面に「断幺九」が出る（2026-10-06 の3回目）
//   mj-waits … 麻雀（待ち牌の表示）: 自分が聴牌した13枚の形で、手牌の上に「待ち:」と待ちの牌が出る（枚数は waitView と同じ）（2026-10-07 の12回目）
//   mj-waits-sel … 麻雀（待ち牌の表示）: 自分の番の14枚で、切ると聴牌する牌を1回押すと「切ると待ち:」が出る
//   mj-five-river … 5人麻雀: 河が3段（13枚以上）になった五角形の卓で、ほかの人の河・まん中の場の情報と重ならない
//   df-bomb8 … 大富豪（8切り・12ボンバー）: 8 と Q の入った階段を出すと、数字のボタンが出て、選ぶと場が流れて出した人の番（2026-10-07 の19回目）
import mahjong, { _test as MJ } from '../../app/js/games/mahjong.js';
import daifugo from '../../app/js/games/daifugo.js';

const NAMES = ['あなた', 'ピコ', 'ハナ', 'ゴロ', 'ミミ'];
const root = document.getElementById('board');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const baseO = (more) => ({ me: 0, fresh: true, canMove: false, names: NAMES, away: [], sub: null, cpu: [false, true, true, true, true], hidden: null, onMove() {}, stream() {}, ...more });
const ng = (msg, r) => { throw new Error('NG ' + msg + ' ' + JSON.stringify(r)); };

// 麻雀を CPU どうしで1手ずつ進め、stop(s) が真になった局面を返す（種を変えて探す）
// pick(s, p, cpuの手) を渡すと、その手に差し替えられる（通らなければ CPU の手のまま）
function mjFind(rules, stop, { from = 1, seeds = 400, maxSteps = 600, pick = null } = {}) {
  for (let seed = from; seed < from + seeds; seed++) {
    let s = mahjong.init(rules.players ?? 4, seed, { rules: { length: 'one', ...rules } });
    for (let k = 0; k < maxSteps && !s.over; k++) {
      if (stop(s)) return { s, seed, step: k };
      if (s.h.phase === 'end') break;
      const p = [...Array(s.n).keys()].find((q) => mahjong.canAct(s, q));
      if (p === undefined) break;
      const c = mahjong.cpu(s, p);
      const n = (pick && mahjong.apply(s, { ...pick(s, p, c), p })) || mahjong.apply(s, { ...c, p });
      if (!n) throw new Error(`CPU の手が通らない 種${seed} ${k}手目`);
      s = n;
    }
  }
  throw new Error('局面が見つからない');
}
const opened = (h, p) => h.melds[p].some((m) => m.type !== 'ankan');
const kuitanEnd = (s) => s.h.phase === 'end' && s.h.end.type !== 'draw' && opened(s.h, s.h.end.winner) && s.h.end.yaku.some((y) => y.name === '断幺九');

const CASES = {
  async 'mj-kuitan'() {
    // CPU は役牌しかポンしないので、席0 だけ 2〜8 の牌をポンし、鳴いたあとは幺九牌から切る（種16 で鳴いた断幺九のロンになる。Node で探した）
    const simple = (id) => { const k = id >> 2; return k < 27 && k % 9 >= 1 && k % 9 <= 7; };
    const pick = (t, p, c) => {
      if (p !== 0) return c;
      if (t.h.phase === 'claim' && c.a === 'pass' && t.h.claim.options[0]?.includes('pon') && simple(t.h.claim.id)) return { a: 'pon', n: t.seq };
      if (t.h.phase === 'turn' && c.a === 'd' && t.h.melds[0].length) {
        const bad = [...t.h.hands[0], t.h.drawn].find((x) => x !== null && x !== undefined && !simple(x));
        if (bad !== undefined) return { ...c, t: bad };
      }
      return c;
    };
    const { s, seed } = mjFind({}, kuitanEnd, { from: 16, seeds: 30, pick });
    const w = s.h.end.winner;
    mahjong.render(root, s, baseO({ me: w }));
    await sleep(4500); // 結果の欄が一つずつ出るのを待つ（endPanel の REVEAL_LEAD）
    const text = root.textContent;
    const r = { seed, winner: w, type: s.h.end.type, yaku: s.h.end.yaku.map((y) => y.name), melds: s.h.melds[w].map((m) => m.type), shown: text.includes('断幺九') };
    if (!r.shown) ng('結果の画面に断幺九が出ていない', r);
    return r;
  },
  async 'mj-waits'() {
    const { s, seed } = mjFind({ waits: true }, (t) => t.h.phase === 'turn' && t.h.turn !== 0 && t.h.hands[0].length % 3 === 1 && t.h.waits[0].length > 0 && !t.h.riichi[0]);
    mahjong.render(root, s, baseO({ me: 0 }));
    await sleep(600);
    const box = root.querySelector('.mj-waits');
    const r = { seed, waits: s.h.waits[0], label: box?.firstChild?.textContent ?? null, tiles: box ? box.querySelectorAll('.mj-tile').length : 0 };
    if (!box) ng('待ちの段が出ていない', r);
    if (r.label !== '待ち:' || r.tiles !== s.h.waits[0].length) ng('待ちの段の中身が違う', r);
    const rb = box.getBoundingClientRect();
    r.rect = [Math.round(rb.left), Math.round(rb.top), Math.round(rb.width), Math.round(rb.height)];
    if (rb.width < 20 || rb.height < 10) ng('待ちの段が小さすぎて見えない', r);
    return r;
  },
  async 'mj-waits-sel'() {
    let sel = null;
    const { s, seed } = mjFind({ waits: true }, (t) => {
      if (t.h.phase !== 'turn' || t.h.turn !== 0 || t.h.drawn === null || t.h.riichi[0]) return false;
      sel = t.h.hands[0].find((id) => MJ.waitView(t, 0, id).kinds.length > 0) ?? null;
      return sel !== null;
    });
    const o = baseO({ me: 0, canMove: true });
    mahjong.render(root, s, o);
    await sleep(300);
    const before = !!root.querySelector('.mj-waits');
    const b = root.querySelector(`button.mj-hand-tile[data-fly="mj:${sel}"]`);
    if (!b) ng('切る牌のボタンが無い', { seed, sel });
    b.click();
    await sleep(400);
    const box = root.querySelector('.mj-waits');
    const r = { seed, sel, before, label: box?.firstChild?.textContent ?? null, tiles: box ? box.querySelectorAll('.mj-tile').length : 0, want: MJ.waitView(s, 0, sel).kinds.length };
    if (before) ng('選ぶ前から待ちの段が出ている', r);
    if (r.label !== '切ると待ち:' || r.tiles !== r.want) ng('選んだあとの待ちの段が違う', r);
    return r;
  },
  async 'mj-five-river'() {
    const { s, seed } = mjFind({ players: 5 }, (t) => t.h.phase === 'turn' && t.h.rivers.some((x) => x.length >= 13));
    mahjong.render(root, s, baseO({ me: 0 }));
    await sleep(800);
    const rivers = [...root.querySelectorAll('.mj-river')];
    const rows = rivers.map((x) => x.querySelectorAll('.mj-river-row').length);
    const rect = (e) => e.getBoundingClientRect();
    // 回して置いた河は、牌の1枚ずつの四角で重なりを見る（河の箱は回すと外の四角が大きくなるため）
    const tilesOf = (x) => [...x.querySelectorAll('.mj-tile')].map(rect);
    const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2;
    const overlaps = [];
    for (let i = 0; i < rivers.length; i++) for (let j = i + 1; j < rivers.length; j++) {
      const A = tilesOf(rivers[i]), B = tilesOf(rivers[j]);
      if (A.some((a) => B.some((b) => hit(a, b)))) overlaps.push([i, j]);
    }
    const mid = root.querySelector('.mj-center-mid');
    const midHit = mid ? rivers.map((x, i) => (tilesOf(x).some((a) => hit(a, rect(mid))) ? i : -1)).filter((i) => i >= 0) : [];
    const r = { seed, lens: s.h.rivers.map((x) => x.length), rows, overlaps, midHit };
    if (!rows.some((n) => n >= 3)) ng('3段の河が描かれていない', r);
    if (overlaps.length || midHit.length) ng('河がほかの河かまん中と重なっている', r);
    return r;
  },
  async 'df-bomb8'() {
    let s = daifugo.init(4, 5, { rules: { stairs: true, eight: true, bomber: true } });
    const p = s.turn;
    const run = ['s8', 's9', 's10', 's11', 's12'];
    // 階段の札を出す人の手札へ集め、代わりに出す人の弱い札を持ち主へ返す（枚数は変えない）
    for (const c of run) {
      const q = s.hands.findIndex((h) => h.includes(c));
      if (q === p) continue;
      const give = s.hands[p].find((x) => !run.includes(x) && x !== 'd3');
      s.hands[q] = s.hands[q].filter((x) => x !== c).concat(give);
      s.hands[p] = s.hands[p].filter((x) => x !== give).concat(c);
    }
    const played = daifugo.apply(s, { p, t: 'play', cards: run });
    if (!played) ng('階段が出せない（作った局面の誤り）', { p, hand: s.hands[p] });
    const sent = [];
    daifugo.render(root, played, baseO({ me: p, canMove: true, onMove: (m) => sent.push(m) }));
    await sleep(500);
    const nums = [...root.querySelectorAll('.df-bomb button')].map((b) => b.firstChild.textContent);
    const effects = played.last?.effects ?? [];
    const r = { p, effects, pend: played.pend?.map((x) => x.t), nums: nums.length, fieldBefore: !!played.field };
    if (!effects.includes('8切り') || !effects.includes('12ボンバー')) ng('8切りと12ボンバーが一緒に起きていない', r);
    if (nums.length !== 13) ng('数字のボタンが13個出ていない', r);
    root.querySelector('.df-bomb button')?.click(); // 3 を選ぶ
    const after = daifugo.apply(played, { p, ...sent[0] });
    if (!after) ng('数字を選ぶ手が通らない', { ...r, sent });
    r.afterField = after.field; r.afterTurn = after.turn; r.chosen = sent[0];
    if (after.field !== null || after.turn !== p) ng('選んだあと場が流れて出した人の番になっていない', r);
    // 2枚目の絵: 選んだあとの画面
    const second = document.createElement('div');
    second.className = 'board';
    root.after(second);
    daifugo.render(second, after, baseO({ me: p, canMove: true }));
    await sleep(500);
    return r;
  },
};

const name = new URLSearchParams(location.search).get('case');
document.getElementById('title').textContent = name;
(async () => {
  try {
    if (!CASES[name]) throw new Error('知らない名前: ' + name);
    window.__result = await CASES[name]();
  } catch (e) {
    window.__error = String(e?.message ?? e) + (String(e?.message).startsWith("NG") ? "" : " " + String(e?.stack).split("\n").slice(1, 4).join(" | "));
  }
  window.__done = true;
})();
