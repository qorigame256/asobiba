// マンカラ（カラハ）。2人（3人は下の段落）。自分の側に穴が6つと、右はしにゴールが1つ。最初は穴1つに石4個（詳細設定で3〜6個）。
// 自分の番に、自分の側の穴を1つ選び、その石を全部取って、反時計回りに1個ずつ配る（相手のゴールは飛ばす）。
// 最後の1個が自分のゴールに入ったら、もう1回。最後の1個が自分の側の空いた穴に入り、向かいの相手の穴に石があれば、
// その両方をとって自分のゴールへ入れる（2026-10-05 本人承認）。
// どちらかの側の穴が全部空になったら終わり。残った石はその側の持ち主のゴールへ入れ、ゴールの石が多いほうの勝ち。
// 穴の番号: 0〜5 = 先手の穴（左から右）、6 = 先手のゴール、7〜12 = 後手の穴（先手から見て右から左）、13 = 後手のゴール。
// 手 = 自分の側の穴の何番目か（0〜5。左から。先手は 0〜5、後手は 7〜12 にあたる）。
// 3人（詳細設定「人数」。2026-10-05 本人の決定）: 三角形の盤。14〜19 = 三番手の穴、20 = 三番手のゴール（p * 7 + k の形はそのまま）。
// 石はほかの2人のゴールを飛ばして配る。自分の空いた k 番目の穴で止まったら、ほかの2人の k 番目の穴の石を両方とる（どちらかに石があれば）。
// 誰か1人の側が空になったら全員終わり。一番多い人が2人以上なら引き分け。
// 4人（詳細設定「人数」。2026-11-13 本人の依頼。Claude の推奨を本人が承認）: 正方形の盤。21〜26 = 四番手の穴、27 = 四番手のゴール。
//   石はほかの3人のゴールを飛ばして配る。自分の空いた k 番目の穴で止まったら、向かいの人（2つ先の席）の向かいの穴（その人の 5 - k 番目）の石だけをとる
//   （正方形には向かいがあるので2人のルールに合わせた。両どなりの人の石はとれない）。誰か1人の側が空になったら全員終わり。
// 詳細設定「捕獲なし」（2026-10-06 本人の決定）: 空いた穴で止まっても石をとらない（2人・3人とも）。
// 詳細設定「穴の数」（鍵は pits。2026-10-07。10回目の案）: 2人のときだけ、片側の穴を 6（最初）・5・4 にできる（局面の holes。3人はいつも 6）。
//   番号の形は同じで、1人ぶんが「穴 holes 個＋ゴール」になる（穴4つなら 0〜3 = 先手の穴、4 = 先手のゴール、5〜8 = 後手の穴、9 = 後手のゴール）。
//   向かいの穴は 2*holes - i（穴6つなら 12 - i で前と同じ）。手は 0〜holes-1。
// 詳細設定「石の数を隠す」（鍵は hide。2026-10-08 の23回目の案）: 対局の間は穴とゴールの数（白い丸の数字・とった石の数・読み上げ用の aria-label）を出さない。
//   Claude の判断: 局面には、ありのときだけ hide: true を足す（なしの局面・画面は前と全く同じ）。数の代わりに石を全部描く
//   （いつもは穴に12個まで・ゴールは数だけなので、ありのときはゴールにも石を描き、13個以上の穴とゴールは列を増やして小さく詰める。列の数は --cols）。
//   終わったら（over）いつもどおり数を出す。ふりかえりの途中の局面は終わっていないので隠れたまま。CPU は変えない。

import { CPU_SETTING, boardCpu, boardJudge } from './util.js';

const nOf = (s) => s.n ?? 2;
const holesOf = (s) => s.holes ?? 6;
const pitOf = (s, p, k) => p * (holesOf(s) + 1) + k;
const storeOf = (s, p) => pitOf(s, p, holesOf(s));
const isStore = (s, i) => i % (holesOf(s) + 1) === holesOf(s);
const stores = (s) => Array.from({ length: nOf(s) }, (_, p) => s.pits[storeOf(s, p)]);
const side = (s, p) => s.pits.slice(pitOf(s, p, 0), storeOf(s, p));
const legal = (s) => Array.from({ length: holesOf(s) }, (_, k) => k).filter((k) => s.pits[pitOf(s, s.turn, k)] > 0);
const HOLES = [6, 5, 4];

let pick = { key: null, k: null }; // 2回押して決める: 1回目に選んだ穴（局面の鍵と、その人の何番目の穴か）

// 選んだ穴の行き先の説明（石の数を隠す遊び方では出さない）
function pickNote(s, pv) {
  if (!pv) return '';
  if (s.hide) return '　もう一度押すと決まります';
  const l = pv.last;
  const tail = l.extra ? '最後の石はゴールに入り、もう1回打てます' : l.capture ? `最後の石で${l.capture.got - 1}個とれます（赤い穴）` : '最後の石は太い枠の穴に入ります';
  return `　👉 ${tail}。もう一度押すと決まります`;
}

const game = {
  id: 'mancala',
  name: 'マンカラ',
  icon: '🫘',
  desc: '穴の石を1個ずつ配っていき、自分のゴールに多く集めた方の勝ち',
  ready: true,
  players: ['1番手', '2番手', '3番手', '4番手'],
  flip: true, // 盤の向きを変える（⇅）ボタンを出す（main.js）
  // 詳細設定の人数（2〜4人）。待合室の席の数になる
  seatCount(rules) { return rules?.players === 3 || rules?.players === 4 ? rules.players : 2; },
  settings: [
    { key: 'players', label: '人数', desc: '3人は三角形・4人は正方形の盤で、ほかの人のゴールを飛ばして配る。4人でとれるのは向かいの人の石だけ', def: 2, choices: [[2, '2人'], [3, '3人'], [4, '4人']] },
    { key: 'stones', label: '最初の石の数', desc: '穴1つあたり。多いほど長くなる', def: 4, choices: [[3, '3個'], [4, '4個'], [5, '5個'], [6, '6個']] },
    { key: 'pits', label: '穴の数', desc: '片側の穴の数（2人のときだけ。3人・4人はいつも6つ）。少ないほど早く終わる', def: 6, choices: [[6, '6つ'], [5, '5つ'], [4, '4つ']] },
    { key: 'nocap', label: '捕獲なし', desc: '自分の空いた穴で止まっても、向かいの石をとらない。ゴールに入れた石だけで勝負', def: false },
    { key: 'hide', label: '石の数を隠す', desc: '終わるまで、穴とゴールの石の数が出ない。石を見て数えよう', def: false },
    CPU_SETTING,
  ],

  init({ rules = {} } = {}) {
    const n = [3, 4, 5, 6].includes(rules.stones) ? rules.stones : 4;
    const np = rules.players === 3 || rules.players === 4 ? rules.players : 2;
    const holes = np === 2 && HOLES.includes(rules.pits) ? rules.pits : 6;
    const pits = Array(np * (holes + 1)).fill(n);
    const s = { n: np, holes, nocap: !!rules.nocap, pits, turn: 0, last: null, over: false, count: 0, ...(rules.hide ? { hide: true } : {}) };
    for (let p = 0; p < np; p++) pits[storeOf(s, p)] = 0;
    return s;
  },

  turn(s) { return s.turn; },

  sound() { return 'stone'; }, // 石をまく

  apply(s, k) {
    const H = holesOf(s);
    if (s.over || !Number.isInteger(k) || k < 0 || k >= H) return null;
    const p = s.turn;
    const np = nOf(s);
    const from = pitOf(s, p, k);
    const mine = storeOf(s, p);
    if (!s.pits[from]) return null;
    const pits = s.pits.slice();
    let hand = pits[from];
    pits[from] = 0;
    let i = from;
    const sown = [];
    while (hand > 0) {
      i = (i + 1) % pits.length;
      if (isStore(s, i) && i !== mine) continue; // ほかの人のゴールは飛ばす
      pits[i] += 1;
      hand -= 1;
      sown.push(i);
    }
    const last = { p, from, sown, extra: false, capture: null };
    let turn = (p + 1) % np;
    // とる相手の穴: 2人は向かい・3人はほかの2人の同じ番目・4人は向かいの人（2つ先の席）の向かいの穴
    const opp = np === 2 ? [2 * H - i]
      : np === 4 ? [pitOf(s, (p + 2) % 4, H - 1 - (i % (H + 1)))]
      : [0, 1, 2].filter((q) => q !== p).map((q) => pitOf(s, q, i % (H + 1)));
    if (i === mine) {
      last.extra = true;
      turn = p;
    } else if (!s.nocap && i >= pitOf(s, p, 0) && i < mine && pits[i] === 1 && opp.some((j) => pits[j] > 0)) {
      const got = opp.reduce((a, j) => a + pits[j], 1);
      last.capture = { at: i, opp, got, each: opp.map((j) => pits[j]) }; // each = とる前の相手の穴の石（石を1つずつまく動きで、とる前の数を出すため）
      pits[mine] += got;
      pits[i] = 0;
      for (const j of opp) pits[j] = 0;
    }
    const t = { n: np, holes: H, nocap: s.nocap, pits, turn, last, over: false, count: s.count + 1, ...(s.hide ? { hide: true } : {}) };
    // 誰かの側が空になったら、残りをそれぞれのゴールへ
    if (Array.from({ length: np }, (_, q) => side(t, q).every((x) => !x)).some(Boolean)) {
      for (let q = 0; q < np; q++) {
        for (let j = 0; j < H; j++) {
          pits[storeOf(t, q)] += pits[pitOf(t, q, j)];
          pits[pitOf(t, q, j)] = 0;
        }
      }
      t.over = true;
    }
    return t;
  },

  result(s) {
    if (!s.over) return null;
    const sc = stores(s);
    const top = Math.max(...sc);
    const winners = sc.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0);
    return { winner: winners.length === 1 ? winners[0] : null, cells: [], scores: sc }; // scores: 成績表の順位で点・表彰台（3人）
  },

  // 結果に名場面（2026-11-12。main.js の appendScenes）: 1人1行で、1手でいちばん多くゴールに入れた石
  scenes(steps, n) {
    const best = Array.from({ length: n }, () => ({ v: 0, k: 0 }));
    steps.forEach(({ before, after }, i) => {
      const p = before.turn;
      if (!best[p]) return;
      const v = after.pits[storeOf(after, p)] - before.pits[storeOf(before, p)];
      if (v > best[p].v) best[p] = { v, k: i + 1 };
    });
    return best.map((b) => (b.v ? `1手でいちばん多くゴールに入れた ${b.v}個（${b.k}手目）` : null));
  },

  // 形勢（2026-11-12。util.js の boardJudge）: 2人だけ。ゴールの石の差を4手先まで読む（奇数だと先に打つ側に片寄って毎手ゆれるので偶数）
  judge(s) {
    if (nOf(s) !== 2) return null;
    return boardJudge(game, s, legal, (t, who) => t.pits[storeOf(t, who)] - t.pits[storeOf(t, 1 - who)], 4, 6);
  },

  // 石をまき終わるまで待つ（sowFx と同じ式）。300 は、最後の穴の金色の縁と、とった所を見せる分（2026-12-25）
  cpuDelay(s) {
    const n = s.last?.sown?.length ?? 0;
    return n ? Math.max(600, n * Math.min(SOW_MS, SOW_MAX / n) + 300) : undefined;
  },

  // CPU: 何手か先まで読む（ゴールの石の差で点を付ける）。よわいは浅く、ときどき適当に打つ
  cpu(s, p, rules) {
    const depth = { weak: 1, normal: 3, strong: 6 };
    const mistake = { weak: 0.3, normal: 0.12, strong: 0 };
    if (nOf(s) === 2) {
      const score = (t, who) => t.pits[storeOf(t, who)] - t.pits[storeOf(t, 1 - who)];
      return boardCpu(game, s, rules, legal, score, { depth, mistake });
    }
    // 3人・4人: boardCpu は2人用（相手の得 = 自分の損）なので使えない。ほかの2人が自分の点を下げにくると考えて読む
    const level = depth[rules?.cpu] !== undefined ? rules.cpu : 'weak';
    const moves = legal(s);
    if (moves.length === 1) return moves[0];
    if (Math.random() < mistake[level]) return moves[Math.floor(Math.random() * moves.length)];
    const me = s.turn;
    const score = (t) => t.pits[storeOf(t, me)] - Math.max(...stores(t).filter((_, q) => q !== me)); // 一番多い相手との差
    const search = (t, d, alpha, beta) => {
      if (t.over) return score(t) * 1000;
      if (d === 0) return score(t);
      const mine = t.turn === me;
      let best = mine ? -Infinity : Infinity;
      for (const m of legal(t)) {
        const v = search(game.apply(t, m), d - 1, alpha, beta);
        if (mine) { best = Math.max(best, v); alpha = Math.max(alpha, v); } else { best = Math.min(best, v); beta = Math.min(beta, v); }
        if (alpha >= beta) break;
      }
      return best;
    };
    let best = -Infinity;
    let top = [];
    for (const m of moves) {
      const v = search(game.apply(s, m), depth[level] - 1, -Infinity, Infinity);
      if (v > best) { best = v; top = [m]; } else if (v === best) top.push(m);
    }
    return top[Math.floor(Math.random() * top.length)];
  },

  info(s) {
    const l = s.last;
    if (s.over || s.gave !== undefined) return ''; // gave: 参りましたで終わった（util.js の withGiveUp）
    const who = l && `<b class="pl p${l.p}">${game.players[l.p]}</b>`;
    // 言うことが無くても1行空けておく（前は27手で10回、盤が約24px上下に動いた。util.js の noteLine と同じ。2027-01-02）
    return `<small>${l?.extra ? `${who}はゴールで止まったので、もう1回！` : l?.capture ? `${who}が向かいの石をとった` + (s.hide ? '' : `（${l.capture.got}個）`) : '　'}</small>`;
  },

  render(root, s, o) {
    const res = this.result(s);
    const np = nOf(s);
    // 2回押して決める（2026-10-26 本人の依頼）: 1回目で選び、石の行き先（最後の石が入る穴）ととれる相手の穴を見せる。同じ穴をもう一度押すと打つ。
    // 選びはこの端末だけ（局面が変わったら消す）。石の数を隠す遊び方では、行き先を見せると数が分かるので、選んだ穴だけ光らせる（Claude の判断）
    const sKey = `${o.gk}:${s.count}:${s.turn}:${s.pits.join()}`;
    if (pick.key !== sKey) pick = { key: sKey, k: null };
    const pv = pick.k !== null && o.canMove && !res ? this.apply(s, pick.k) : null;
    const pvSown = new Set(pv && !s.hide ? pv.last.sown : []);
    const pvEnd = pv && !s.hide ? pv.last.sown.at(-1) : null;
    const pvCap = new Set(pv && !s.hide && pv.last.capture ? [pv.last.capture.at, ...pv.last.capture.opp] : []);
    const pvFrom = pv ? pitOf(s, s.turn, pick.k) : null;
    const redraw = () => this.render(root, s, { ...o, fresh: false }); // 選んだだけの描き直しで、前の手の動きをくり返さない
    queueMicrotask(() => sowFx(root, s, o.fresh)); // 石を1つずつまく（2026-11-19）。盤を描き終えてから、画面に出る前に数を戻して動かし始める
    const bottom = Number.isInteger(o.view) && o.view >= 0 && o.view < np ? o.view : Number.isInteger(o.me) && o.me > 0 && o.me < np ? o.me : 0; // 自分の側を下に。盤の向きを変えた（⇅）ときは o.view の人が下
    const top = 1 - bottom;
    root.innerHTML = '';
    root.className = 'board mc';
    const sown = new Set(o.fresh && s.last ? s.last.sown : []);

    const H = holesOf(s);
    const hide = s.hide && !res; // 石の数を隠す（終わるまで）
    const pitEl = (i, owner) => {
      const store = i === storeOf(s, owner);
      const k = i - pitOf(s, owner, 0);
      const can = !store && !res && o.canMove && owner === s.turn && s.pits[i] > 0;
      const e = document.createElement(can ? 'button' : 'div');
      if (can) {
        e.type = 'button';
        e.onclick = () => {
          // 石をまく動きの途中で、まだ石が着いていない（見た目が空の）穴は押せない（本当の数では石があるので押せてしまっていた。2026-11-19 の Codex の点検）
          if (e.querySelector('.mc-num')?.textContent === '0' || (hide && !e.querySelector('.mc-stones')?.childElementCount)) return;
          if (pick.k === k) { pick = { key: null, k: null }; o.onMove(k); return; }
          pick = { key: sKey, k };
          redraw();
        };
        e.setAttribute('aria-label', hide ? `${k + 1}番目の穴` : `${k + 1}番目の穴（石${s.pits[i]}個）`);
      }
      e.dataset.pit = i; // 石を1つずつまく動き（sowFx）が穴を探す印
      e.className = 'mc-pit p' + owner + (store ? ' store' : '') + (can ? ' playable' : '') + (sown.has(i) ? ' sown' : '') + (sown.has(i) && i === s.last.sown.at(-1) ? ' lastin' : '')
        + (s.last?.from === i ? ' from' : '') + (s.last?.capture && (s.last.capture.at === i || [s.last.capture.opp].flat().includes(i)) ? ' cap' : '')
        + (i === pvFrom ? ' pv-from' : '') + (pvSown.has(i) ? ' pv-sown' : '') + (i === pvEnd ? ' pv-end' : '') + (pvCap.has(i) && i !== pv?.last.capture?.at ? ' pv-cap' : '');
      const stones = document.createElement('div');
      stones.className = 'mc-stones';
      const shown = hide ? s.pits[i] : Math.min(s.pits[i], store ? 0 : 12);
      if (hide && (store || shown > 12)) {
        // 数を出さないので全部描く。2人のゴールは縦長なので列を少なめに
        const cols = store && np === 2 ? Math.max(2, Math.ceil(Math.sqrt(shown * 0.6))) : Math.max(store ? 3 : 4, Math.ceil(Math.sqrt(shown)) + (store ? 1 : 0));
        stones.classList.add('mc-many');
        stones.style.setProperty('--cols', cols);
      }
      for (let j = 0; j < shown; j++) {
        const d = document.createElement('i');
        d.style.setProperty('--h', ((i * 7 + j * 53) % 360) + 'deg');
        stones.append(d);
      }
      const num = document.createElement('div');
      num.className = 'mc-num';
      num.textContent = s.pits[i];
      e.append(stones);
      if (!hide) e.append(num);
      if (store) {
        const who = document.createElement('div');
        who.className = 'mc-who';
        who.textContent = game.players[owner];
        e.append(who);
      }
      return e;
    };

    const note = document.createElement('p');
    note.className = 'cc-log';
    const meName = o.me === bottom ? 'あなた' : game.players[bottom];
    if (res) note.textContent = 'ゴールの石: ' + stores(s).map((v, p) => `${game.players[p]} ${v}個`).join(' ／ ');
    const secret = hide ? '。石の数はひみつ（終わったら出ます）' : '';

    if (np === 4) {
      // 正方形: 下の辺 = 自分（左→右、右下の角にゴール）、右の辺 = 次の人（下→上、右上にゴール）、上の辺 = 向かいの人（右→左、左上にゴール）、左の辺 = その次（上→下、左下にゴール）
      const P = [[9, 91], [91, 91], [91, 9], [9, 9]];
      const sq = document.createElement('div');
      sq.className = 'mc-tri mc-sq';
      sq.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="' + P.map((q) => q.join(',')).join(' ') + '"/></svg>';
      const put = (e, [x, y], size) => {
        e.style.left = `${x - size / 2}%`;
        e.style.top = `${y - size / 2}%`;
        e.style.width = `${size}%`;
        sq.append(e);
      };
      P.forEach((from, side) => {
        const to = P[(side + 1) % 4];
        const owner = (bottom + side) % 4;
        for (let k = 0; k < 6; k++) {
          const t = (k + 1) / 7;
          put(pitEl(pitOf(s, owner, k), owner), [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], 10.5);
        }
        put(pitEl(storeOf(s, owner), owner), to, 13.5);
      });
      root.append(sq);
      if (!res) note.textContent = pv ? pickNote(s, pv).trim() : `下の辺が${meName}の穴、右下の角がゴール。石は反時計回りに配ります（ほかの人のゴールは飛ばす）。とれるのは向かいの辺の石だけ${secret}`;
      root.append(note);
      return;
    }

    if (np === 3) {
      // 三角形: 下の辺 = 自分（左→右、右下の角にゴール）、右の辺 = 次の人（下→上、てっぺんにゴール）、左の辺 = その次（上→下、左下にゴール）
      const W = 100;
      const H = 90;
      const A = [7, 83];
      const B = [93, 83];
      const C = [50, 83 - 86 * Math.sqrt(3) / 2];
      const tri = document.createElement('div');
      tri.className = 'mc-tri';
      tri.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><polygon points="${[A, B, C].map((q) => q.join(',')).join(' ')}"/></svg>`;
      const put = (e, [x, y], size) => {
        e.style.left = `${x - size / 2}%`;
        e.style.top = `${((y - size / 2) / H) * 100}%`;
        e.style.width = `${size}%`;
        tri.append(e);
      };
      [[A, B], [B, C], [C, A]].forEach(([from, to], side) => {
        const owner = (bottom + side) % 3;
        for (let k = 0; k < 6; k++) {
          const t = (k + 1) / 7;
          put(pitEl(pitOf(s, owner, k), owner), [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], 10.5);
        }
        put(pitEl(storeOf(s, owner), owner), to, 13.5);
      });
      root.append(tri);
      if (!res) note.textContent = pv ? pickNote(s, pv).trim() : `下の辺が${meName}の穴、右下の角がゴール。石は反時計回りに配ります（ほかの人のゴールは飛ばす）${secret}`;
      root.append(note);
      return;
    }

    const wrap = document.createElement('div');
    wrap.className = 'mc-wrap';
    wrap.append(pitEl(storeOf(s, top), top)); // 左はし = 上の人のゴール
    const mid = document.createElement('div');
    mid.className = 'mc-mid';
    const rowTop = document.createElement('div');
    rowTop.className = 'mc-row';
    for (let k = H - 1; k >= 0; k--) rowTop.append(pitEl(pitOf(s, top, k), top)); // 上の人の穴は右から左へ進む
    const rowBottom = document.createElement('div');
    rowBottom.className = 'mc-row';
    for (let k = 0; k < H; k++) rowBottom.append(pitEl(pitOf(s, bottom, k), bottom));
    if (H !== 6) for (const r of [rowTop, rowBottom]) r.style.gridTemplateColumns = `repeat(${H}, 1fr)`;
    mid.append(rowTop, rowBottom);
    wrap.append(mid, pitEl(storeOf(s, bottom), bottom)); // 右はし = 下の人のゴール
    root.append(wrap);
    if (!res) note.textContent = pv ? pickNote(s, pv).trim() : `下の列が${meName}の穴、右はしがゴール。石は反時計回りに配ります${secret}`;
    root.append(note);
  },
};

// 石を1つずつまく（2026-11-19 の UI・UX の10回目。本人が決めたことは board-games.md）: 新しく届いた手のあと、打った穴から石が1つずつ隣の穴へ跳んで入る。
// 盤は打ったあとの数で描かれているので、まく前の数（打ったあとの数から、まいた分ととった分を戻す）に書き換えてから、1つ入るごとに1つ増やし、
// 最後にとった分（cap の穴）を打ったあとの数にする。最後の1つが入った穴は金色に縁取る（.lastin）。
// Claude の判断: 1つ 0.15秒（たくさんまくときは全部で2.4秒に収める）。終わった手（残りをゴールへ入れる）と動きを減らす設定の端末では動かさない。
// 描き直しても続きから動かすため、始めた時刻を局面ごとに覚える（読み込み直し・あとから見た人には動かさない）
const SOW_MS = 150, SOW_MAX = 2400;
let sowing = { key: null, t0: 0 };
let sowGen = 0; // 描き直すたびに進め、前の描き方で予約した動きを止める（描き直した盤で続きを予約し直す）
function sowFx(root, s, fresh) {
  const gen = ++sowGen;
  if (typeof document !== 'undefined') document.querySelectorAll('.mc-fly').forEach((x) => x.remove()); // 前の描き方で飛ばした石（描き直した盤では行き先がずれるので残さない）
  const L = s.last;
  const key = `${s.count}:${L?.p}:${L?.from}:${s.pits.join()}`;
  if (!fresh && sowing.key !== key) sowing = { key: null, t0: 0 }; // 1手前に戻った盤（「↺ さっきの手」・待った）を描いたら忘れる（同じ手をもう一度まけるように）
  if (!L?.sown?.length || s.over || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  if (fresh && sowing.key !== key) sowing = { key, t0: Date.now() };
  if (sowing.key !== key) return;
  const step = Math.min(SOW_MS, SOW_MAX / L.sown.length);
  const elapsed = Date.now() - sowing.t0;
  if (elapsed >= L.sown.length * step) return;
  const pitAt = (i) => root.querySelector(`[data-pit="${i}"]`);
  if (!pitAt(L.from)) return;
  // まいたあと・とる前の数
  const after = s.pits.slice();
  const c = L.capture;
  if (c) {
    after[c.at] = 1;
    after[storeOf(s, L.p)] -= c.got;
    c.opp.forEach((j, n) => { after[j] = c.each?.[n] ?? (c.opp.length === 1 ? c.got - 1 : 0); });
  }
  const shown = after.slice();
  for (const i of L.sown) shown[i] -= 1;
  const landed = Math.min(L.sown.length, Math.floor(elapsed / step));
  for (let k = 0; k < landed; k++) shown[L.sown[k]] += 1;
  const set = (i) => setPit(pitAt(i), shown[i], s, i);
  for (let i = 0; i < s.pits.length; i++) if (shown[i] !== s.pits[i]) set(i);
  for (const i of L.sown) pitAt(i)?.classList.remove('sown', 'lastin');
  if (c) for (const i of [c.at, ...c.opp]) pitAt(i)?.classList.remove('cap');
  for (let k = 0; k < landed; k++) pitAt(L.sown[k])?.classList.add('sown');
  for (let k = landed; k < L.sown.length; k++) {
    const due = (k + 1) * step - elapsed;
    setTimeout(() => {
      if (gen !== sowGen || !root.isConnected) return;
      const to = pitAt(L.sown[k]);
      if (!to) return;
      flyStone(pitAt(k ? L.sown[k - 1] : L.from), to, step);
    }, Math.max(0, due - step));
    setTimeout(() => {
      if (gen !== sowGen || !root.isConnected) return;
      const to = pitAt(L.sown[k]);
      if (!to) return;
      shown[L.sown[k]] += 1;
      set(L.sown[k]);
      to.classList.add('sown');
      to.classList.remove('mc-bump'); void to.offsetWidth; to.classList.add('mc-bump');
      if (k === L.sown.length - 1) {
        to.classList.add('lastin');
        if (c) { // とる
          for (let i = 0; i < s.pits.length; i++) if (shown[i] !== s.pits[i]) { shown[i] = s.pits[i]; set(i); }
          for (const i of [c.at, ...c.opp]) pitAt(i)?.classList.add('cap');
        }
      }
    }, Math.max(0, due));
  }
}
// 穴 e の石の数を n にする（数の丸と、描く石。描く数の上限は render と同じ）
function setPit(e, n, s, i) {
  if (!e) return;
  const num = e.querySelector('.mc-num');
  if (num) num.textContent = n;
  const stones = e.querySelector('.mc-stones');
  if (!stones) return;
  const store = e.classList.contains('store');
  const want = s.hide ? n : Math.min(n, store ? 0 : 12);
  while (stones.childElementCount > want) stones.lastChild.remove();
  for (let j = stones.childElementCount; j < want; j++) {
    const d = document.createElement('i');
    d.style.setProperty('--h', ((i * 7 + j * 53) % 360) + 'deg');
    stones.append(d);
  }
}
// 石が1つ from の穴から to の穴へ弧を描いて跳ぶ（画面に固定した小さな石。ms で着く）
function flyStone(from, to, ms) {
  if (!from || !to) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const st = document.createElement('i');
  st.className = 'mc-fly';
  const size = Math.max(8, Math.min(16, a.width * 0.22));
  st.style.width = st.style.height = size + 'px';
  st.style.setProperty('--h', ((to.dataset.pit * 7) % 360) + 'deg');
  document.body.append(st);
  const x0 = a.left + a.width / 2 - size / 2, y0 = a.top + a.height / 2 - size / 2;
  const x1 = b.left + b.width / 2 - size / 2, y1 = b.top + b.height / 2 - size / 2;
  const lift = Math.max(14, Math.hypot(x1 - x0, y1 - y0) * 0.35);
  st.animate([
    { transform: `translate(${x0}px, ${y0}px)` },
    { transform: `translate(${(x0 + x1) / 2}px, ${Math.min(y0, y1) - lift}px)`, offset: 0.5 },
    { transform: `translate(${x1}px, ${y1}px)` },
  ], { duration: ms, easing: 'ease-in-out' }).finished.then(() => st.remove(), () => st.remove());
  setTimeout(() => st.remove(), ms + 200);
}

export default game;
