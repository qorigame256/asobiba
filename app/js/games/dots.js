// 点と線（ドット＆ボックス）。2〜4人（詳細設定「人数」）。順番に、となりあう2つの点を線でつなぐ。
// 四角の4辺目を引いた人がその四角をもらい、続けてもう1本引く。線を全部引いたら、四角がいちばん多い人の勝ち（同数なら引き分け）。
// 詳細設定「四角を取っても交代」（2026-10-06 本人の決定）: 四角を取っても続けて引けず、次の人の番になる。
// 詳細設定「金の四角」（2026-10-07。10回目の案）: ありにすると、取ると2点になる金の四角が（一辺の数 - 2）個ある（3×3 で1つ〜6×6 で4つ）。
//   置き場所は対局の種から（局面の gold = 四角の番号の一覧）。勝ち負けは四角の数でなく点（金は2点・ふつうは1点）で決める。
// 詳細設定「どくろの四角」（2026-12-03 の53回目の案。本人が選んだ。鍵は skull、最初は なし）: 閉じると −2点になるどくろの四角（💀）がある。場所は全員に見える。
//   閉じた人は、ふつうの四角と同じく続けてもう1本引く（「四角を取っても交代」なら次の人）。最後は全部の線を引くので、どくろもだれかが必ず閉じる。
// Claude の判断（2026-12-03）: 数は金の四角と同じく（一辺の数 - 2）個（3×3 で1つ〜6×6 で4つ）。置き場所は対局の種から、金の四角とは別の乱数で、
//   金の四角と重ならないマスに置く（局面の skull = 四角の番号の一覧。なしなら局面に持たない）。勝ち負けは点で決める（点がマイナスになってもよい）。
//   CPU は、四角を閉じる手のうち、閉じる四角の点の合計が0より大きい手だけを「取る手」にする。どくろを閉じると損になる手は、
//   最後に「次の人に渡す点 − 自分が閉じる点」がいちばん小さい線を選ぶ所で比べる（どくろがあるときだけ。なしのときの CPU は前と全く同じ）。
//   つよいの「最後の2つを譲る」は、どくろがあるときは使わない（数え方が四角の数を前提にしているため）。
// 詳細設定「パス」（2026-12-15 の60回目の案。本人が選んだ。鍵は pass、最初は なし）: 1人1回、線を引かずに次の人へ番を回せる。
// Claude の判断: 四角を取って続けて引く番でもパスできる（線がまだ残っているときだけ）。手 = PASS（-1）。ありのときだけ局面に passes（席ごとの残り）と
//   passed（直前の手がパスなら、その席。線を引いたら null）を持つ（なしでは今までと同じ局面）。パスの手は last を null にする（盤が動かないので、動きを出さない）。
//   盤の下に1行足し、自分の番でパスが残っていれば「パス」のボタン、それ以外は全員の残りを出す（盤の格子の最後の行。ありのときだけ。CSS の .dt.pass）。
//   CPU（ふつう・つよい）は、取れる四角も安全な線も無く、どの線を引いても次の人に2点以上渡るときにパスする。よわいはそのときに半分だけパスする。
//   つよいの「最後の2つを譲る」は、ほかの人にパスが残っている間は使わない（譲ったあと相手がパスで返せるため）。
// 盤の大きさ（四角の数）は詳細設定で選ぶ。「おまかせ」は 2人 4×4・3人 5×5・4人 6×6（Claude の判断。人が多いほど1人あたりの四角が減るため）。
//
// 線の番号: 横線が先で (段 0〜h) × (列 0〜w-1) → 段*w+列。そのあとに縦線 (段 0〜h-1) × (列 0〜w) → 横線の数 + 段*(w+1)+列。
// 四角の番号: 段*w+列。手 = 線の番号。

// 演出（2026-12-03 の UI・UX の20回目。本人が選んだ。分かれ目は Claude の判断。下の「演出」の節）: どくろ・金の四角を閉じた瞬間と、決着の数え上げ。
import { CPU_SETTING, TAP_PEEK_SETTING, mulberry32, col, flyText } from './util.js';

const AUTO = { 2: 4, 3: 5, 4: 6 };
const NAMES = ['赤', '青', '緑', '紫']; // 席の色の呼び名（info の「赤 3」と演出の点の書き換えで同じものを使う）
const SIZE_CHOICES = [['auto', 'おまかせ（2人 4×4・3人 5×5・4人 6×6）'], [3, '3×3'], [4, '4×4'], [5, '5×5'], [6, '6×6']];

const hCount = (s) => (s.h + 1) * s.w;

// 四角 b の4辺の線の番号
function sides(s, b) {
  const r = Math.floor(b / s.w);
  const c = b % s.w;
  const H = hCount(s);
  return [r * s.w + c, (r + 1) * s.w + c, H + r * (s.w + 1) + c, H + r * (s.w + 1) + c + 1];
}

// 線 i に接する四角（1つか2つ）
function boxesOf(s, i) {
  const H = hCount(s);
  const out = [];
  if (i < H) {
    const r = Math.floor(i / s.w);
    const c = i % s.w;
    if (r > 0) out.push((r - 1) * s.w + c);
    if (r < s.h) out.push(r * s.w + c);
  } else {
    const k = i - H;
    const r = Math.floor(k / (s.w + 1));
    const c = k % (s.w + 1);
    if (c > 0) out.push(r * s.w + c - 1);
    if (c < s.w) out.push(r * s.w + c);
  }
  return out;
}

const drawn = (s, b) => sides(s, b).filter((x) => s.lines[x] !== null).length;
export const PASS = -1; // パスの手（詳細設定 pass）
const canPass = (s) => !!s.passes && s.passes[s.turn] > 0 && s.count < s.lines.length;
export const SKULL = -2; // どくろの四角の点
const valueOf = (s, b) => (s.gold?.includes(b) ? 2 : s.skull?.includes(b) ? SKULL : 1); // 金の四角は2点・どくろの四角は −2点

export function scoresOf(s) {
  const sc = Array(s.n).fill(0);
  s.boxes.forEach((o, b) => { if (o !== null) sc[o] += valueOf(s, b); });
  return sc;
}

// 金の四角の置き場所（一辺 k の盤に k - 2 個。種から決める）
function makeGold(k, seed) {
  const rnd = mulberry32(seed ^ 0x601d);
  const cand = Array.from({ length: k * k }, (_, b) => b);
  const out = [];
  while (out.length < k - 2 && cand.length) out.push(cand.splice(Math.floor(rnd() * cand.length), 1)[0]);
  return out.sort((a, b) => a - b);
}

// どくろの四角の置き場所（一辺 k の盤に k - 2 個。金の四角とは別の乱数で、金の四角と重ならないマスに）
function makeSkull(k, seed, gold = []) {
  const rnd = mulberry32(seed ^ 0x5c011);
  const cand = Array.from({ length: k * k }, (_, b) => b).filter((b) => !gold.includes(b));
  const out = [];
  while (out.length < k - 2 && cand.length) out.push(cand.splice(Math.floor(rnd() * cand.length), 1)[0]);
  return out.sort((a, b) => a - b);
}

/* ---------- CPU ---------- */

// 線 i を引いたあと、次の人が続けて取れる四角の数（取れる四角を順に取っていく）
// 「四角を取っても交代」では続けて取れないので、3辺目になる四角の数だけを数える
function giveaway(s, i) {
  const lines = s.lines.slice();
  lines[i] = -1;
  const t = { ...s, lines };
  if (s.swap) return boxesOf(t, i).filter((b) => drawn(t, b) === 3).reduce((a, b) => a + valueOf(s, b), 0);
  let got = 0;
  for (;;) {
    let took = false;
    for (let b = 0; b < s.w * s.h; b++) {
      const sd = sides(t, b);
      const open = sd.filter((x) => lines[x] === null);
      if (open.length === 1) { lines[open[0]] = -1; got += valueOf(s, b); took = true; }
    }
    if (!took) return got;
  }
}

// つよいだけが使う「最後の2つを譲る」手。終盤（取り終えたら安全な線が残らない）で、つながった四角の列を取っていき
// 残りが2つになったとき、2つ目の四角の奥の辺を引いて2つを次の人に渡す。次の人は2つ取ったあと、別の列を開けて渡すしかなくなる。
// 2人のときだけ使う（3人以上では、次の人が開けた列は自分ではなくその次の人のものになるため）。譲る線 i を返す（使わないときは null）
function handout(s, takeLine) {
  const a = boxesOf(s, takeLine).find((b) => drawn(s, b) === 3);
  const b = boxesOf(s, takeLine).find((x) => x !== a);
  if (b === undefined || drawn(s, b) !== 2) return null;
  const m = sides(s, b).find((x) => s.lines[x] === null && x !== takeLine);
  if (m === undefined || boxesOf(s, m).some((x) => x !== b && drawn(s, x) >= 2)) return null;
  // 取れる四角を全部取ったあとに安全な線が残るなら、まだ終盤ではない
  const lines = s.lines.slice();
  for (let more = true; more;) {
    more = false;
    for (let x = 0; x < s.w * s.h; x++) {
      const open = sides(s, x).filter((y) => lines[y] === null);
      if (open.length === 1) { lines[open[0]] = -1; more = true; }
    }
  }
  const t = { ...s, lines };
  const safeLeft = lines.some((v, i) => v === null && boxesOf(t, i).every((x) => drawn(t, x) < 2));
  const rest = s.boxes.filter((o) => o === null).length - 2;
  return !safeLeft && rest >= 3 ? m : null; // 残りが少なければ、譲らずに全部取る
}

// CPU（よわい・ふつう・つよい）。
//   1. 4辺目を引いて四角を取れるなら取る  2. 3辺目を引かない（次の人に四角を渡さない）線を選ぶ
//   3. どれも3辺目になるなら、次の人に取られる四角がいちばん少ない線
// よわい: 取れる四角を2割見落とし、4割は適当に引く。ふつう: 1割は適当に引く。つよい: 適当に引かず、終盤に最後の2つを譲る（上）
const LEVEL = { weak: { miss: 0.2, slip: 0.4 }, normal: { miss: 0, slip: 0.1 }, strong: { miss: 0, slip: 0, deal: true } };
function dotsCpu(s, rules) {
  const lv = LEVEL[rules?.cpu] ?? LEVEL.weak;
  const free = s.lines.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  // 線 i を引いて閉じる四角の点の合計（どくろがあるときだけ使う）
  const gain = (i) => boxesOf(s, i).filter((b) => drawn(s, b) === 3).reduce((a, b) => a + valueOf(s, b), 0);
  const take = free.filter((i) => boxesOf(s, i).some((b) => drawn(s, b) === 3) && (!s.skull || gain(i) > 0));
  const othersPass = !!s.passes?.some((v, p) => v > 0 && p !== s.turn);
  if (lv.deal && s.n === 2 && !s.swap && !s.skull && !othersPass && take.length === 1) {
    const m = handout(s, take[0]);
    if (m !== null) return m;
  }
  if (take.length && Math.random() >= lv.miss) {
    // 金の四角を取れるなら先に取る（よわいは気にしない）
    const gold = lv.miss ? [] : take.filter((i) => boxesOf(s, i).some((b) => drawn(s, b) === 3 && valueOf(s, b) === 2));
    return pick(gold.length ? gold : take);
  }
  if (Math.random() < lv.slip) return pick(free);
  const safe = free.filter((i) => boxesOf(s, i).every((b) => drawn(s, b) < 2));
  if (safe.length) return pick(safe);
  let best = Infinity;
  let top = [];
  for (const i of free) {
    const g = giveaway(s, i) - (s.skull ? gain(i) : 0);
    if (g < best) { best = g; top = [i]; } else if (g === best) top.push(i);
  }
  // パス（詳細設定 pass）: どの線でも2点以上渡すなら、残っていればパスする（よわいは半分）
  if (best >= 2 && s.passes?.[s.turn] > 0 && (!lv.miss || Math.random() < 0.5)) return PASS;
  return pick(top);
}

export default {
  id: 'dots',
  name: '点と線',
  icon: '🔲',
  desc: '点と点を線でつなぎ、四角を閉じたら自分のもの。四角が多い人の勝ち。2〜4人',
  ready: true,
  keepColor: true, // 続けて遊ぶ間は、その人の色と形を変えない（util.js の col。2026-11-13）
  players: NAMES,
  seatCount(rules) { return rules?.players ?? 2; },
  settings: [
    { key: 'players', label: '人数', desc: '順番に線を引く人数', def: 2, choices: [[2, '2人'], [3, '3人'], [4, '4人']] },
    { key: 'size', label: '盤', desc: '四角の数（よこ×たて）', def: 'auto', choices: SIZE_CHOICES },
    { key: 'swap', label: '四角を取っても交代', desc: '四角を取っても続けて引けず、次の人の番になる', def: false },
    { key: 'gold', label: '金の四角', desc: '取ると2点になる金の四角が、盤のどこかに数個ある（場所は毎回変わる）。点の多い人の勝ち', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    { key: 'skull', label: 'どくろの四角', desc: '閉じると −2点になるどくろの四角が、盤のどこかに数個ある（場所は毎回変わる）。閉じたあとの番はふつうの四角と同じ。点の多い人の勝ち', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    { key: 'pass', label: 'パス', desc: '1人1回、線を引かずに次の人へ番を回せる（四角を渡したくないときに）', def: false, choices: [[false, 'なし'], [true, 'あり']] },
    TAP_PEEK_SETTING,
    CPU_SETTING,
  ],

  cpu(s, p, rules) { return dotsCpu(s, rules); },

  init({ rules = {}, seed = 0 } = {}) {
    const n = [2, 3, 4].includes(rules.players) ? rules.players : 2;
    const k = SIZE_CHOICES.some(([c]) => c === rules.size) && rules.size !== 'auto' ? rules.size : AUTO[n];
    const s = { n, w: k, h: k, swap: !!rules.swap, turn: 0, last: null, count: 0 };
    if (rules.gold) s.gold = makeGold(k, seed);
    if (rules.skull) s.skull = makeSkull(k, seed, s.gold);
    s.lines = Array(hCount(s) + s.h * (s.w + 1)).fill(null);
    s.boxes = Array(k * k).fill(null);
    if (rules.pass) { s.passes = Array(n).fill(1); s.passed = null; }
    return s;
  },

  turn(s) { return s.turn; },

  sound(a, b, m) { return m === PASS ? 'pop' : 'line'; }, // 線を引く（四角を取った手も同じ音）。パスは軽い音

  apply(s0, i) {
    if (i === PASS) {
      if (!canPass(s0)) return null;
      return { ...s0, passes: s0.passes.map((v, p) => (p === s0.turn ? v - 1 : v)), passed: s0.turn, last: null, turn: (s0.turn + 1) % s0.n };
    }
    if (!Number.isInteger(i) || i < 0 || i >= s0.lines.length || s0.lines[i] !== null) return null;
    const s = { ...s0, lines: s0.lines.slice(), boxes: s0.boxes.slice(), last: i, count: s0.count + 1 };
    if (s0.passes) s.passed = null;
    s.lines[i] = s0.turn;
    let got = false;
    for (const b of boxesOf(s, i)) {
      if (drawn(s, b) === 4) { s.boxes[b] = s0.turn; got = true; }
    }
    if (!got || s0.swap) s.turn = (s0.turn + 1) % s0.n; // 四角を取ったら続けてもう1本（「四角を取っても交代」では次の人）
    return s;
  },

  result(s) {
    if (s.count < s.lines.length) return null;
    const sc = scoresOf(s);
    const top = Math.max(...sc);
    const winners = sc.map((v, p) => (v === top ? p : -1)).filter((p) => p >= 0);
    return { winner: winners.length === 1 ? winners[0] : null, cells: [], scores: sc }; // scores: 成績表の順位で点・表彰台（3〜4人）
  },

  info(s) {
    const sc = scoresOf(s);
    return sc.map((v, p) => `<b class="pl p${col(p)}">${this.players[col(p)]} ${v}</b>`).join('　');
  },

  render(root, s, o) {
    root.innerHTML = '';
    root.className = 'board dt';
    root.style.setProperty('--w', s.w);
    root.style.setProperty('--h', s.h);
    const H = hCount(s);
    const fresh = o.fresh ? s.last : null;
    const res = this.result(s);
    const top = res ? Math.max(...scoresOf(s)) : null;
    const sc = res ? scoresOf(s) : null;
    // 続けて引けるときの「もう1本！」（2026-11-27 の UI・UX の14回目）: 四角を取って同じ人の番が続くとき、取った四角の上に跳ねて出す
    // （あなたのターンの帯は長く待ったあとの番でしか出ず、続けて引けることに気づきにくいため）。決着の手と「四角を取っても交代」では出さない
    const againBox = fresh !== null && !res && s.lines[fresh] === s.turn ? boxesOf(s, fresh).find((b) => s.boxes[b] === s.turn) ?? null : null;
    for (let gr = 0; gr <= s.h * 2; gr++) {
      for (let gc = 0; gc <= s.w * 2; gc++) {
        const r = gr >> 1;
        const c = gc >> 1;
        let e;
        if (gr % 2 === 0 && gc % 2 === 0) {
          e = document.createElement('span');
          e.className = 'dt-dot';
        } else if (gr % 2 === 1 && gc % 2 === 1) {
          const b = r * s.w + c;
          e = document.createElement('span');
          const owner = s.boxes[b];
          const gold = valueOf(s, b) === 2;
          const skull = valueOf(s, b) === SKULL;
          e.className = 'dt-box' + (owner !== null ? ' p' + col(owner) : '') + (gold ? ' gold' : '') + (skull ? ' skull' : '') + (owner !== null && fresh !== null && boxesOf(s, fresh).includes(b) ? ' pop' : '')
            + (owner !== null && res && sc[owner] === top ? ' win' : '');
          if (owner !== null) e.textContent = this.players[col(owner)][0] + (gold ? '★' : skull ? '💀' : '');
          else if (gold) { e.textContent = '★'; e.title = '金の四角（2点）'; } else if (skull) { e.textContent = '💀'; e.title = 'どくろの四角（−2点）'; }
          if (b === againBox) {
            const a = document.createElement('span');
            a.className = 'dt-again p' + col(s.turn);
            a.textContent = 'もう1本！';
            e.classList.add('has-again');
            e.append(a);
          }
        } else {
          const i = gr % 2 === 0 ? r * s.w + c : H + r * (s.w + 1) + c;
          e = document.createElement('button');
          e.type = 'button';
          e.className = 'dt-line ' + (gr % 2 === 0 ? 'h' : 'v');
          const v = s.lines[i];
          if (v !== null) {
            e.classList.add('on', 'p' + col(v));
            e.dataset.fill = ''; // 中身が無く印だけで引いたと描くので、main.js の 2回押して置く・相手の迷い・さっきの手 に知らせる（2026-11-11）
            if (i === s.last) e.classList.add('last');
            e.tabIndex = -1;
          } else if (o.canMove) {
            e.classList.add('playable', 'p' + col(s.turn));
            e.setAttribute('aria-label', '線を引く');
            e.onclick = () => o.onMove(i);
          } else {
            e.tabIndex = -1;
          }
        }
        root.append(e);
      }
    }
    // パス（詳細設定 pass）: 盤の格子の最後の行。自分の番で残っていればボタン、それ以外は全員の残りと直前のパス
    if (s.passes) {
      root.classList.add('pass');
      const row = document.createElement('div');
      row.className = 'dt-pass';
      const who = (p) => `<b class="pl p${col(p)}">${this.players[col(p)]}</b>`;
      const note = s.passed !== null && s.passed !== undefined && !res ? `${who(s.passed)}がパスした　` : '';
      if (o.canMove && canPass(s)) {
        row.innerHTML = note;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn secondary dt-pass-btn';
        b.textContent = `🙅 パス（あと${s.passes[s.turn]}回）`;
        b.onclick = () => o.onMove(PASS);
        row.append(b);
      } else {
        row.innerHTML = note + 'パスの残り: ' + s.passes.map((v, p) => `${who(p)} ${v}`).join('・');
      }
      root.append(row);
    }
    const els = [...root.querySelectorAll('.dt-box')]; // 四角の番号の順
    if (!s.boxes.some((q) => q !== null)) { held.fill(0); heldGen++; }
    if (root.isConnected) cur = s; // 2回押しの薄い線を作る仮の盤（main.js の ghostOne）では替えない
    if (fresh !== null && !res) hitSpecial(s, fresh, els);
    countUp(s, res, o, root, els);
    queueMicrotask(showHeld); // 状態の欄は盤のあとに同じ流れで作られるので、作り終えた直後（画面に出る前）に数字を書き換える
  },
};

/* ---------- 演出（2026-12-03 の UI・UX の20回目。本人が選んだ。分かれ目は Claude の判断） ----------
   点は状態の欄の「赤 3」（info の b.pl）に出ているので、演出の間はその数字を書き換えて見せる（局面は変えない）。
   - どくろ・金の四角を閉じた瞬間: 💀 が揺れる（★ はふくらむ）。0.35秒後に赤い「−2」が四角から閉じた人の点へ落ち、着いたら点が減って数字が揺れる（金は金色の「+2」が上がる）。
     それまで点の数字は、その分を引いた（足した）前の値を見せる。決着の手では出さない（下の数え上げが同じことを見せる）。
   - 決着の数え上げ: 新しく届いた手で盤が埋まったら、状態の欄の点を全員0にして、席の順に自分の四角を1つずつ光らせて点を足し、どくろの四角は最後にまとめて光らせて「−2」を落とす。
     1つの間は四角の数で決め（全部で2.4秒ほど。70〜220ms）、数え終わるまで勝った人の四角の縁取りと判子・勝ち負けの音を待たせる（盤の data-end-hold。main.js の render）。
     描き直しで盤が作り直されても、始めた時刻（cnt.at）から続きを出す。参りましたで決まったときは数えない。
   - 動きを減らす設定の端末では、どちらも出さない。 */
const quiet = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const scoreEl = (p) => [...document.querySelectorAll('#status .status-sub b.pl.p' + col(p))].find((e) => /\s-?\d+$/.test(e.textContent)) ?? null;
const setScore = (p, v) => { // 点と線の盤が出ていないとき（ほかのゲームへ移った）は書かない。同じ字なら書かない（下の見張りが自分の書き換えで回り続けないように）
  if (!document.querySelector('.board.dt')) return null;
  const e = scoreEl(p), t = `${NAMES[col(p)]} ${v}`;
  if (e && e.textContent !== t) e.textContent = t;
  return e;
};
// 状態の欄は盤を描き直さずに作り直されることもある（考えた時間の時計 など）。飛んでいる途中の点・数え上げがある間は欄の書き換えを見張り、そのたびに出す点を戻す
// （MutationObserver の知らせは画面に描く前に来るので、本当の点が一瞬見えることはない）。何も無くなったら見張りをやめる
let watcher = null;
function watchStatus() {
  const st = document.getElementById('status');
  if (watcher || !st || typeof MutationObserver !== 'function') return;
  watcher = new MutationObserver(() => {
    if (held.some((h) => h) || counting()) showHeld();
    else { watcher.disconnect(); watcher = null; }
  });
  watcher.observe(st, { childList: true, subtree: true, characterData: true });
}
const liveBox = (b) => document.querySelectorAll('.board.dt .dt-box')[b] ?? null; // 描き直しで作り直された盤の、いまの四角
const midOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const shake = (e) => { if (!e) return; e.classList.remove('fly-hit'); requestAnimationFrame(() => e.classList.add('fly-hit')); };

function hitSpecial(s, i, els) {
  const sp = boxesOf(s, i).filter((b) => s.boxes[b] !== null && valueOf(s, b) !== 1);
  if (!sp.length || quiet()) return;
  const p = s.boxes[sp[0]];
  for (const b of sp) els[b].classList.add(valueOf(s, b) < 0 ? 'skull-hit' : 'gold-hit');
  const gen = heldGen;
  for (const b of sp) held[p] += valueOf(s, b);
  watchStatus();
  requestAnimationFrame(() => { // 飛ぶ字の行き先（状態の欄の数字）は描き終えてから測る
    sp.forEach((b, k) => {
      const v = valueOf(s, b);
      const land = () => { if (gen !== heldGen) return; held[p] -= v; if (!counting()) shake(setScore(p, scoresOf(cur)[p] - held[p])); }; // 数え上げが始まっていたら、数えた点のほうを出したままにする
      const from = liveBox(b);
      if (!from) { land(); return; }
      flyText(v < 0 ? '−2' : '+2', midOf(from), scoreEl(p), {
        drop: v < 0, color: v < 0 ? '#d63a2a' : '#c99400', delay: 350 + k * 150, ms: 700, onLand: land,
      });
    });
  });
}
// 飛んでいる途中の点（held。席ごと）は、状態の欄に出す点から引いておく。着く前にほかの四角が閉じて描き直されても、本当の点 − 飛んでいる分 を出す
// （前は着いたときに「閉じた瞬間の点 + 2」を書いていて、その間に閉じた四角の分が消えた）。新しい対局（四角が1つも取られていない）で 0 に戻し、heldGen で前の対局の字を無視する
const held = [0, 0, 0, 0];
let heldGen = 0, cur = null;
function showHeld() {
  if (!cur) return;
  if (counting()) { cnt.sums.forEach((v, p) => setScore(p, v)); return; } // 数え上げの間は数えた点
  const sc = scoresOf(cur);
  held.forEach((h, p) => { if (h && p < cur.n) setScore(p, sc[p] - h); });
}
const keyOf = (s) => `${s.boxes.join(',')}|${s.gold}|${s.skull}`;
const counting = () => !!(cur && cnt && Date.now() - cnt.at < cnt.total && cnt.key === keyOf(cur));

let cnt = null; // いまの数え上げ { key, at, order: [{ b, p, v }], step, t0, total, timer, sums, fired }
function countUp(s, res, o, root, els) {
  if (!res || s.gave !== undefined) return;
  const key = keyOf(s);
  if (o.fresh && !quiet() && cnt?.key !== key) {
    const order = [];
    for (let p = 0; p < s.n; p++) s.boxes.forEach((q, b) => { if (q === p && valueOf(s, b) !== SKULL) order.push({ b, p, v: valueOf(s, b) }); });
    s.boxes.forEach((q, b) => { if (q !== null && valueOf(s, b) === SKULL) order.push({ b, p: q, v: SKULL }); });
    const step = Math.max(70, Math.min(220, Math.round(2400 / order.length)));
    if (cnt?.timer) clearInterval(cnt.timer);
    cnt = { key, at: Date.now(), order, step, t0: 300, total: 300 + order.length * step + 800, sums: Array(s.n).fill(0), fired: 0, timer: null, winners: res.scores.map((v, p) => (v === Math.max(...res.scores) ? p : -1)).filter((p) => p >= 0) };
    cnt.timer = setInterval(() => tickCount(cnt), 40);
    watchStatus();
  }
  if (cnt?.key !== key) return;
  const t = Date.now() - cnt.at;
  if (t >= cnt.total) return;
  for (const e of els) e.classList.remove('win', 'pop');
  cnt.order.forEach(({ b, v }, k) => {
    els[b].classList.add('cnt');
    if (v === SKULL) els[b].classList.add('cnt-skull');
    els[b].style.animationDelay = `${cnt.t0 + k * cnt.step - t}ms`;
  });
  const dot = root.querySelector('.dt-dot');
  if (dot) dot.dataset.endHold = String(cnt.total - t);
}
function tickCount(c) {
  if (cnt !== c) { clearInterval(c.timer); return; }
  const t = Date.now() - c.at;
  // いま出ている盤が数えている局面でない（ふりかえりで前の盤を見ている など）間は、点と光を書かない（2026-12-03 の Codex の点検）。数えた点は進めておき、決着の盤へ戻ったら続きから出す
  const shown = !!cur && keyOf(cur) === c.key;
  while (c.fired < c.order.length && t >= c.t0 + c.fired * c.step + 120) {
    const { b, p, v } = c.order[c.fired++];
    if (v !== SKULL) { c.sums[p] += v; continue; }
    const from = shown ? liveBox(b) : null;
    if (from) flyText('−2', midOf(from), scoreEl(p), { drop: true, color: '#d63a2a', ms: 600, onLand: () => { if (c.done) return; c.sums[p] += v; if (cnt === c && cur && keyOf(cur) === c.key) shake(setScore(p, c.sums[p])); } });
    else c.sums[p] += v;
  }
  if (t >= c.total) {
    clearInterval(c.timer);
    c.done = true; // このあと着いた「−2」は足さない（下で最後の点にしたあとに引くと二重になる。2026-12-04 の Codex の点検）
    c.sums = c.sums.map((_, p) => c.order.filter((x) => x.p === p).reduce((a, x) => a + x.v, 0)); // 飛ぶ字が止まっていても、最後は正しい点にする
    if (shown) c.winners.forEach((p) => c.order.forEach(({ b, p: q }) => { if (q === p) liveBox(b)?.classList.add('win'); }));
  }
  if (shown) c.sums.forEach((v, p) => setScore(p, v));
}
