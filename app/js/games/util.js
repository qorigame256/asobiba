// カードゲームで共通に使う小道具。
// シャッフルは「種（seed）」から毎回同じ並びを作る。全員の端末が同じ種から同じ山札を作るので、山札そのものは送らなくてよい。
// ルール（init / apply）の中では Math.random を使わないこと。CPU の考え（cpu）はホストだけが動かすので使ってよい。

// 始まりの顔合わせが消える時刻（main.js の introFx が入れる）。局の始めの演出（麻雀の割れ目のサイコロ）は、これを過ぎてから始める
export const introClock = { until: 0 };

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 元の配列は変えず、混ぜた新しい配列を返す
export function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- 盤のゲームの CPU ---------- */

// 盤のゲームの詳細設定「CPU の強さ」
// 相手の迷いが見える（2026-11-11 本人の選択。room.md「UI・UX の4回目」）: オンラインで、番の人がつまんでいる駒・1回目に押した所を、ほかの人の画面に点線で出す。
// 送りっぱなし（stream）で、勝ち負けに関わらない。送る・出すのは main.js（o.peek と o.peekIn）。PEEK_SETTING は駒を選んで動かすゲーム、TAP_PEEK_SETTING は「2回押して置く」のゲーム
export const PEEK_SETTING = {
  key: 'peek', label: '相手の迷いを見せる', desc: 'オンラインで、番の人がいまつまんでいる駒（PC ではねらっているマスも）が、ほかの人の画面に点線で見える', def: 'on',
  choices: [['on', '見せる'], ['off', '見せない']],
};
export const TAP_PEEK_SETTING = {
  ...PEEK_SETTING, desc: 'オンラインで、「2回押して置く」（ホームの 👓 見やすさ）を使っている人が1回目に押した所が、ほかの人の画面に点線で見える',
};

// 駒のマスに相手の選び（点線）を付け、PC で行き先にのせたら自分のねらいを知らせる。sel = () => いまの自分の選び { f, d }
export function peekMark(e, i, o, isTarget, sel) {
  if (o.peekIn?.f === i) e.classList.add('peek');
  if (o.peekIn?.a === i) e.classList.add('peek-aim');
  if (isTarget && o.peek) {
    e.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse') o.peek({ ...sel(), a: i }); });
    e.addEventListener('pointerleave', (ev) => { if (ev.pointerType === 'mouse') o.peek({ ...sel(), a: null }); });
  }
}

// あぶない所の知らせ（2026-11-12 本人の選択。board-games.md）: 自分のターンのあいだ、ほかの人が次の一手で勝てる所に赤い「！」を出す。
// マルバツ（3×3・広い盤・消える）・四目並べ・五目並べ・立体四目並べ・色うつり四目（2026-11-27）。ゲームは render の o.rules（main.js が渡す詳細設定の値）で見る。
// 好みの設定なので、おまかせでは抽選しない（main.js の KEEP_KEYS に danger）
export const DANGER_SETTING = {
  key: 'danger', label: 'あぶない所の知らせ', desc: 'ありなら自分のターンのあいだ、ほかの人が次の一手で勝てる所に赤い「！」を出す', def: 'off',
  choices: [['off', 'なし'], ['on', 'あり']],
};
// s の番の人から見て、ほかの人（席 0〜seats−1）が次の一手で勝てる手の一覧（Set）。s.turn をその人に入れ替え、cands(局面) の手を当てて勝つかを見る
// （どのゲームも apply が s.turn の人の手として当てるので使える）
export function dangerMoves(game, s, seats, cands) {
  const out = new Set();
  for (let q = 0; q < seats; q++) {
    if (q === s.turn) continue;
    const t = { ...s, turn: q };
    for (const m of cands(t)) {
      let nx = null;
      try { nx = game.apply(t, m); } catch { nx = null; }
      const r = nx && game.result(nx);
      if (r && r.winner === q) out.add(m);
    }
  }
  return out;
}
export const dangerOn = (o) => o.canMove && o.rules?.danger === 'on';

export const CPU_SETTING = {
  key: 'cpu', label: 'CPU の強さ', desc: 'CPU と対局するときの強さ', def: 'weak',
  choices: [['weak', 'よわい'], ['normal', 'ふつう'], ['strong', 'つよい']],
};

// 何手先まで読んで手を選ぶ（ネガマックス法＋アルファベータ法）。
// legal(局面) → 打てる手の一覧、score(局面, p) → 決着前の局面の p から見た点数（勝ち負けより十分小さく）。
// opts = { depth: { weak, normal, strong }, mistake: { weak, normal, strong } }。mistake は適当に打つ割合。
// CPU はホストの端末だけで動くので Math.random を使ってよい。
const WIN = 1e6;
// s を who の番から depth 手先まで読んだ who から見た点数（boardCpu と boardJudge が使う）
export function negamax(game, legal, score, s, depth, alpha, beta, who) {
  const res = game.result(s);
  if (res) return res.winner === null ? 0 : res.winner === who ? WIN + depth : -WIN - depth;
  if (depth === 0) return score(s, who);
  let best = -Infinity;
  for (const m of legal(s)) {
    const child = game.apply(s, m);
    const next = game.result(child) ? who : game.turn(child);
    const v = next === who ? negamax(game, legal, score, child, depth - 1, alpha, beta, who) : -negamax(game, legal, score, child, depth - 1, -beta, -alpha, next);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

export function boardCpu(game, st, rules, legal, score, opts) {
  const level = opts.depth[rules?.cpu] !== undefined ? rules.cpu : 'weak';
  const moves = legal(st);
  if (moves.length === 1) return moves[0];
  if (Math.random() < opts.mistake[level]) return moves[Math.floor(Math.random() * moves.length)];
  const nega = (s, depth, alpha, beta, who) => negamax(game, legal, score, s, depth, alpha, beta, who);
  const me = game.turn(st);
  let best = -Infinity;
  let top = [];
  for (const m of moves) {
    const child = game.apply(st, m);
    const next = game.result(child) ? me : game.turn(child);
    const d = opts.depth[level] - 1;
    const v = next === me ? nega(child, d, -Infinity, Infinity, me) : -nega(child, d, -Infinity, Infinity, next);
    if (v > best) { best = v; top = [m]; } else if (v === best) top.push(m);
  }
  return top[Math.floor(Math.random() * top.length)]; // 同じ点数なら毎回違う手に
}

// 形勢（2026-11-12 本人の選択。room.md「UI・UX の5回目」の「形勢の帯」「ふりかえりの分かれ目」）: 2人の盤のゲームの judge(局面) が使う。
// 1番目の席（席 0）から見た優勢の度合いを −100〜100 の整数で返す（100 = 席 0 の勝ち・決まった勝ち、0 = 互角）。数えられない局面は null。
// CPU と同じ読み（negamax）を depth 手先まで読み、点数を scale で割って tanh で −1〜1 に縮める（scale はそのゲームの点数の「はっきり差がある」くらいの大きさ。Claude の判断）。
// Math.random を使わないので、どの端末でも同じ局面なら同じ数になる
export function boardJudge(game, st, legal, score, depth, scale) {
  const res = game.result(st);
  if (res) return res.winner === null ? 0 : res.winner === 0 ? 100 : -100;
  const me = game.turn(st);
  if ((me !== 0 && me !== 1) || !legal(st).length) return null;
  // 読みの切れ目で「次に打つ側」が得に見えて1手ごとに上下にゆれる（四目並べで3手に2回ほど）ので、depth と depth − 1 の読みを平均する
  const read = (d) => { const v = negamax(game, legal, score, st, d, -Infinity, Infinity, me); return me === 0 ? v : -v; };
  const a = read(depth);
  if (depth < 2 || !Number.isFinite(a) || Math.abs(a) >= WIN) return judgeOf(a, scale);
  const b = read(depth - 1);
  return judgeOf(!Number.isFinite(b) || Math.abs(b) >= WIN ? b : (a + b) / 2, scale);
}
// 席 0 から見た点数 → −100〜100（決まった勝ち負けは ±100）
export function judgeOf(v0, scale) {
  if (!Number.isFinite(v0) || Math.abs(v0) >= WIN) return v0 > 0 ? 100 : -100;
  return Math.round(100 * Math.tanh(v0 / scale));
}

// 参りました（2026-11-12 本人の選択。room.md「UI・UX の5回目」）: 2人で打つ盤のゲームで、手 { give: true } を打った手番の人の負けにする。
// ゲームのファイルは変えず、ここで apply と result を包む（index.js の GIVE_UP）。局面に gave（参った人の席の番号）を足すだけで、盤はそのまま。
// 打てるのは手番の人だけ（盤のゲームの手には打った人が入らないため。将棋の投了と同じ。Claude の判断）。
// 3人以上の盤では main.js がボタンを出さない（ここでは手番が 0・1 かだけ見る）
export function withGiveUp(def) {
  const { apply, result } = def;
  def.giveUp = true;
  def.apply = function (s, m) {
    if (s && s.gave !== undefined) return null;
    if (m && typeof m === 'object' && m.give === true) {
      if (!s || result.call(this, s)) return null;
      const t = this.turn(s);
      return t === 0 || t === 1 ? { ...s, gave: t } : null;
    }
    return apply.call(this, s, m);
  };
  def.result = function (s) {
    if (s && s.gave !== undefined) return { winner: 1 - s.gave, cells: [], gave: s.gave };
    return result.call(this, s);
  };
  return def;
}

// 続けて遊ぶ間は、その人の色と形を変えない（2026-11-13 本人の決定。room.md「UI・UX の6回目」）。
// 盤のゲームのもう一回で先手と後手が入れ替わっても、その人の ○× や石の色は前の対局のまま。そのため、席の番号（ゲームの中のプレイヤー番号。0 が先手）と
// 色の番号（.p0〜.p3 の見た目と game.players の名前）がずれることがある。main.js が描く前に setSeatColors で「席の番号 → 色の番号」を入れ、
// ゲームは描くとき（render・info）だけ col(席) で色の番号に直す。**apply・CPU・結果では使わない**（局面は席の番号のまま。全員の端末で同じ局面を作る決まり）。
// 入れるのは keepColor を持つゲームのオンラインの対局だけ。ほかは入れない（col は席の番号をそのまま返す）
let seatColors = null;
export function setSeatColors(a) { seatColors = Array.isArray(a) ? a : null; }
export const col = (p) => (seatColors && Number.isInteger(p) && Number.isInteger(seatColors[p]) ? seatColors[p] : p);

// あと一歩の人に印（2026-11-13 本人の選択。room.md「UI・UX の6回目」）: ゲームが自分で描く点の欄に付ける赤い小さな印（順番の帯の印は main.js の addReach）
// key（ゲーム:席）と on（付くか）も渡す。落ちる動きは付いたときだけ（だれかが選ぶたびの描き直しで落ち直していた）。付かない席も呼ぶ（覚えを消し、次の対局でまた落ちるように）
const reachOn = new Set();
export function reachTag(text, key, on) {
  if (!on) { reachOn.delete(key); return ''; }
  const t = document.createElement('span');
  t.className = 'reach-tag' + (reachOn.has(key) ? '' : ' new');
  reachOn.add(key);
  t.textContent = text;
  return t;
}

// ゲームの入力欄へ自分で focus を移してよいか（PC だけ）。選択欄（見る画面 など）や小窓（「ゲームを変える」の検索の欄・名前を聞く欄 など）を
// 触っている間は取り上げない（取り上げると選択欄が閉じ、小窓の欄に打った字がゲームの欄へ行く）。呼ぶのは描き直しのときだけ（Node の自動確認からは呼ばれない）
// 確認の小窓（2026-12-07 本人の選択。.claude/rules/room.md「UI・UX の26回目」の6）: ゲームが「本当に？」を聞くときは、ブラウザの confirm でなくこれを使う。
// main.js が読み込みのときにアプリの小窓（askYesNo）をつなぐ（setAsker）。答えは Promise（する＝true）。文の終わりの（…）は、小窓では下の一言になる。
// 聞いている間に部屋や対局が替わったら false が返る。つながっていないとき（自動確認の Node など）は、ブラウザの確認の窓（無ければ「する」）。
// 小窓が出ている間も盤は動くので、「する」のあとに出す手は、手のほう（ゲームの apply と main.js の canMove）で確かめられる形にしておく
let asker = null;
export function setAsker(fn) { asker = fn; }
export function askSure(text, yes = 'はい', no = 'やめる') {
  if (asker) return asker(text, yes, no);
  return Promise.resolve(typeof confirm === 'function' ? confirm(text) : true);
}
export const mayFocus =() => !matchMedia('(pointer: coarse)').matches && !document.activeElement?.closest?.('select, .invite-pop');

// 打ったキーをゲームが使ってよいか（2026-12-23 の点検。数字を打って Enter で決めるゲーム）。board = ゲームの盤の入れ物。
// 確認の小窓の「残る」で Enter を押すと、小窓は閉じずに裏で答えが送られていた。小窓が開いている間・入力欄を触っている間・盤の外のボタンの上の Enter は、ゲームで使わない。
// 盤の外のボタンが選ばれたまま数字を打ち始めたら、遊びに戻ったとみて選びを外す（そのあとの Enter がボタンでなく答えになるように）
export function keyForGame(e, board) {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return false; // ほかの受け口がもう使ったキーは使わない
  if (document.querySelector('.invite-pop:not(.closing)')) return false;
  const t = e.target?.closest?.('a, button, input, select, textarea, summary, [contenteditable], [tabindex]:not([tabindex="-1"])');
  if (!t) return true;
  if (t.matches('input, select, textarea, [contenteditable]')) return false;
  if (board.contains(t)) return true;
  if (e.key === 'Enter') return false;
  if (/^([0-9+\-*/()=x]|Backspace|Arrow(Left|Right))$/i.test(e.key)) t.blur?.();
  return true;
}

// 選んだボタンの上で Enter を押しっぱなしにすると、ブラウザが click をくり返す。連打の数に入らないように、くり返しを止める
export const noHold = (b) => b.addEventListener('keydown', (e) => { if (e.repeat) e.preventDefault(); });

// 離したときに1回だけ効かせる（取り消せないボタン・触れた瞬間に効くと困るボタン）。
//   click だけだと、押している間にほかの人の手で盤が作り直されたとき消える。押した瞬間に効かせると、ページを送ろうと指を置いただけで効く。
//   外れたボタンと window の両方で離した合図を待つ（作り直しで外れた物にだけ届く端末と、window に届く端末があるため）。指が送る動きになれば pointercancel が来て何もしない。
//   指は15pxまでのずれを押したと見る（ブラウザの click と同じくらい）。マウスは、押したときのボタンの中で離せばよい。
//   離すまでに別のゲーム・待合室へ替わっていたら効かせない（盤の class の2つ目で見る）。fn は、自分の描き直しをするなら最後に届いた局面で描くこと（外れたボタンの局面は古い）
//   fn に渡すのは、離した合図と押した合図（click で効くときはどちらも click）。離した合図の target は当てにならないので、中のどこを押したかは2つ目で見る
//   滑っているページを指で止めただけのときも効かせない。滑っているかは時刻では見分けられない（画面が詰まると scroll が途切れる）ので、指でページを送ったあとの最初の指だけは、
//   ブラウザの click に任せる（滑りを止めた指には click が来ない）。ページが1秒動いていなければ、いつもどおり離したときに効かせる（click は、押している間に作り直されると消える）
let panned = false; // 指でページを送った（次の指が触れるまで）
let movedAt = -Infinity; // ページが最後に動いた時刻
let touch = {}; // いま触れた指。byClick = ブラウザの click に任せる
if (typeof window !== 'undefined' && window.addEventListener) {
  const on = (k, f) => window.addEventListener(k, f, { capture: true, passive: true });
  on('pointerdown', (e) => { touch = { byClick: panned && e.pointerType === 'touch' && Date.now() - movedAt < 1000 }; panned = false; });
  on('touchstart', (e) => { if (e.touches.length > 1) touch.byClick = false; }); // 送った指を置いたままの別の指は、いつもどおり（滑っていない）
  on('pointercancel', (e) => { if (e.pointerType === 'touch') panned = true; });
  on('scroll', () => { movedAt = Date.now(); });
}
// 離した合図を自前で受けるゲーム（海賊のたる・都道府県タッチ・ダーツ・間違い探し）は、押したときに finger() を控え、離したときに byClick なら何もせず、あとから来る click で効かせる
export const finger = () => touch;
export function tapUp(b, fn) {
  let byClick = false;
  b.onpointerdown = (e) => {
    byClick = false;
    if (e.button !== 0 || b.disabled) return;
    const tap = touch;
    const id = e.pointerId, x = e.clientX, y = e.clientY;
    const r = b.getBoundingClientRect();
    const board = b.closest('.board');
    const name = board?.classList.item(1);
    const off = () => { for (const t of [b, window]) { t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', cancel); } };
    const cancel = (ev) => { if (ev.pointerId === id) off(); };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      off();
      if (tap.byClick) { byClick = true; return; }
      const cx = ev.clientX, cy = ev.clientY;
      const near = e.pointerType === 'mouse' ? cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom : Math.hypot(cx - x, cy - y) < 15;
      if (!near || b.disabled || (board && (!board.isConnected || board.classList.item(1) !== name))) return;
      swallowClick(b);
      fn(ev, e);
    };
    for (const t of [b, window]) { t.addEventListener('pointerup', up); t.addEventListener('pointercancel', cancel); }
  };
  b.onclick = (e) => { if (e.detail === 0 || byClick) { byClick = false; fn(e, e); } }; // キーボードで押したときと、click に任せた指
}
// 離した所で盤が作り直されると、このあと来る click が同じ所に出た別のボタンに当たるので、1回だけ捨てる
function swallowClick(b) {
  const eat = (e) => { if (e.type === 'click' && e.detail && !b.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } off(); };
  const off = () => { for (const k of ['click', 'pointerdown']) window.removeEventListener(k, eat, true); };
  for (const k of ['click', 'pointerdown']) window.addEventListener(k, eat, true);
  setTimeout(off, 400);
}

// 指でつまんで動かす（2026-11-17 本人の選択。room.md「UI・UX の8回目」。将棋の仲間・はさみ将棋）: 駒を押したまま 8px 以上動かすと「つまんだ」ことにし、
// ゲームの pick() でその駒を選んだ形に描き直させ（行ける所が光る）、駒の写しを指の下に浮かべて付いてこさせる。指を離した所の data-drop の物を drop(その値) に渡す
// （行けない所なら null）。いままでの「押して→行き先を押す」はそのまま（動かさずに離せば、今までどおりの click になる）。
// Claude の判断: 描き直しで元の駒の要素が消えても続くよう、動きは window で受ける。写しは body に置くので、大きさ・字の大きさを元の駒から写す。
// つまんだあとに来る click は justDragged() で無視させる（つまむ前の選びが外れないように）。つまめる駒は touch-action: none（ページが一緒に動かないように）
let dragging = false;
let draggedAt = 0;
export const justDragged = () => Date.now() - draggedAt < 400;
export function grabbable(el, { piece, pick, drop }) {
  el.classList.add('grab');
  el.addEventListener('pointerdown', (e) => {
    if (dragging || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const st = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false, ghost: null, over: null };
    const place = (ev) => {
      if (!st.ghost) return;
      st.ghost.style.left = `${ev.clientX - st.w / 2}px`;
      st.ghost.style.top = `${ev.clientY - st.h * 0.75}px`;
    };
    const target = (ev) => document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('[data-drop]') ?? null;
    const move = (ev) => {
      if (ev.pointerId !== st.id) return;
      if (!st.on) {
        if (Math.hypot(ev.clientX - st.x, ev.clientY - st.y) < 8) return;
        st.on = true;
        dragging = true;
        // piece() は、浮かべる駒の要素か、{ node: 浮かべる物, from: 大きさを測る物 }（SVG の盤の駒は HTML の駒を作って浮かべる）
        const got = piece?.();
        const src = got?.node ? got.from : got;
        if (src) {
          const r = src.getBoundingClientRect();
          st.w = r.width;
          st.h = r.height;
          st.ghost = got.node ?? src.cloneNode(true);
          st.ghost.classList.add('grab-ghost');
          const font = got.node ? `${Math.round(r.width * 0.55)}px` : getComputedStyle(src).fontSize;
          // 字の上の余白（.sg-piece の padding-top: 10%）は、body に置いた写しでは画面の幅の割合になり、字が駒の外へ出て見えなくなっていた（2026-12-22 に指でつまむ確かめで見つけた）。px で写す
          const padding = got.node ? `${Math.round(r.width * 0.1)}px 0 0` : getComputedStyle(src).padding;
          Object.assign(st.ghost.style, { width: `${r.width}px`, height: `${r.height}px`, fontSize: font, padding });
          document.body.append(st.ghost);
        }
        document.documentElement.classList.add('grabbing');
        pick();
      }
      ev.preventDefault();
      place(ev);
      const t = target(ev);
      if (t !== st.over) { st.over?.classList.remove('grab-over'); t?.classList.add('grab-over'); st.over = t; }
    };
    const end = (ev) => {
      if (ev.pointerId !== st.id) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!st.on) return;
      dragging = false;
      draggedAt = Date.now();
      st.ghost?.remove();
      st.over?.classList.remove('grab-over');
      document.documentElement.classList.remove('grabbing');
      const t = ev.type === 'pointerup' ? target(ev) : null;
      drop(t ? t.dataset.drop : null);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  });
}

// 盤の上の足あと（2026-11-17 本人の選択。room.md「UI・UX の8回目」）: 3〜4人の盤で、1周ぶんの手のマスに小さな番号を付ける（古い手ほど薄い）。
// f = main.js が渡す o.feet[マス]（{ n: 番号（古い順に1から）, age: いちばん新しい手から数えていくつ前か }）。マスの右上に重ねる（style.css の .foot）
export function footMark(cell, f) {
  if (!cell || !f) return;
  const b = document.createElement('i');
  b.className = 'foot';
  b.setAttribute('aria-hidden', 'true');
  b.textContent = f.n;
  b.style.opacity = String(Math.max(0.35, 1 - f.age * 0.22));
  cell.classList.add('has-foot');
  cell.append(b);
}

// 状態の欄（info）の、言うことがあるときだけの1行。無いときも1行空けておく（行が増えたり減ったりするたびに、盤が上下に動くため。2027-01-02）。
// 1行に収まる長さで書く（幅320・字「大きい」で、かな20文字ほど）
export const noteLine = (t) => `<br><small>${t || '　'}</small>`;

// 人の名前など、外から来た文字を HTML に埋め込むときに使う
export const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 日本語の文を、言葉のまとまりの切れ目でだけ折り返す HTML にする（2026-11-23 本人の選択「E」。待合室のゲームの説明が「早／く」と言葉の途中で折れていた）。
// 使う側は、出す要素に class="phrase"（style.css の word-break: keep-all）を付ける。keep-all で字の間では折れなくなり、ここで入れた <wbr> と句読点・空白でだけ折れる。
// 折る所: ひらがなで始まらない言葉の前と、句読点・閉じかっこ・空白の後ろ。くっつける所: かっこの後ろの助詞（⁠）・カタカナどうし（スーパー|マル|バツ）・数字と「人」「×」（4|人・6×|6）。
// 全120の説明を待合室の幅で数え、言葉の途中の切れが 64→0 になった。残るのは空白のあとで折れる2つ（○×クイズの「⭕ か」・エアホッケーの「CPU と」）。
// 見た目の1字ずつに分ける（🇯🇵 のように2つ以上の字でできた絵文字も1字。Intl.Segmenter が無い端末では字（コードポイント）ごと。2026-11-24 の Codex の点検）
let graphemeSeg;
export function glyphs(str) {
  if (graphemeSeg === undefined) graphemeSeg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;
  return graphemeSeg ? [...graphemeSeg.segment(String(str))].map((x) => x.segment) : [...String(str)];
}
// Intl.Segmenter（言葉に区切る仕組み）が無い端末では null を返す（呼ぶ側は今までどおり esc した文を出し、class も付けない）。
let phraseSeg;
// 上の知らせの数え上がり（かべ置きレース・矢印の盤の .kw-up）が、出てから何ミリ秒たったか（2026-12-24）。知らせは描き直しのたびに作り直され、
// 前はそのたびに前の数から数え直していた。key（対局の種・手数・直前の手）ごとに始めた時刻を覚え、style.css の --ago に負の遅れとして入れて続きから動かす。
// 「↺ さっきの手」（main.js の replayLast）と、待ったで手が戻ったとき（tickClock）は upAgain で忘れさせて、もう一度数え上げる。
// ふりかえりでは描き直すたびに終わりの局面と見ている局面の鍵が続けて来るので、新しく使った順に2つ覚える
let upSeen = []; // [鍵, 始めた時刻]
export function upAgo(key) {
  const hit = upSeen.find((x) => x[0] === key) ?? [key, Date.now()];
  upSeen = [hit, ...upSeen.filter((x) => x !== hit)].slice(0, 2);
  return Date.now() - hit[1];
}
export function upAgain() { upSeen = []; }

export function phraseHtml(text) {
  if (phraseSeg === undefined) phraseSeg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'word' }) : null;
  if (!phraseSeg) return null;
  const hira = (c) => /[ぁ-ゟ]/.test(c ?? '');
  const ws = [...phraseSeg.segment(String(text))].map((s) => s.segment);
  let out = '';
  ws.forEach((w, i) => {
    const prev = ws[i - 1] ?? '';
    const after = /[、。！？!?）」』\s]$/.test(prev);
    const before = !hira(w[0]) && !/^[、。・）」』！？!?,.:：…ーっゃゅょ〜\s]/.test(w[0]) && !/[（「『・\s]$/.test(prev);
    const glue = /[）」』]$/.test(prev) && hira(w[0]);
    const kata = /[゠-ヿ]$/.test(prev) && /^[゠-ヿ]/.test(w);
    const num = /[0-9０-９×〜～]$/.test(prev) || /^[×〜～]/.test(w);
    if (glue) out += '⁠';
    else if (out && !kata && !num && (after || before)) out += '<wbr>';
    out += esc(w);
  });
  return out;
}

// そろった列に筆の線を引く（2026-11-06 の UI・演出・アニメーションの案。マルバツ・四目並べ・五目並べ。本人が決めたことは board-games.md）。
// box（マスを並べた入れ物。style.css で position: relative にしてある）の上に SVG を重ね、
// cells（そろったマス・石の要素。並びの順でなくてよい。どれも一直線に並ぶ）のうち、いちばん離れた2つの真ん中を結ぶ（両端は少しはみ出す）。
// 盤は描き直しのたびに作り直されるので、引き始めた時刻を覚え、引いている間に描き直したら続きから引く。
// fresh = 新しく届いた手で決まった（読み込み直し・あとから見た人には引き終えた形で出す）。同じ key の fresh が3秒の間にまた来ても始め直さない
// （3秒より後なら、同じマスでそろった次の対局として始め直す）。delay = 何 ms 待ってから引くか（置いた印・コマの動きが終わるのを待つ）。
// 位置は描き終えてから測る（requestAnimationFrame。描き直しの途中で長さを読まない決まりに当たらないように）。動きを減らす設定の端末では伸ばさない
const LINE_MS = 410; // style.css の .win-line の2本（.34s と .05s 遅れの .36s）が引き終わるまで
let lineAt = { key: null, t: -Infinity };
// 決め手のスロー（2026-11-10。main.js の slowFinish）: 線を引き始めるのをこの時刻まで遅らせる（main.js が盤を描く前に決める）。
// finishLine はすぐ引き終えた形にする（押して飛ばしたとき）
export const lineHold = { until: 0 };
export function finishLine() {
  lineAt = { ...lineAt, t: Date.now() - 10000 };
  if (typeof document !== 'undefined') for (const p of document.querySelectorAll('svg.win-line path')) p.style.animation = 'none';
}
export function winLine(box, cells, fresh, key, delay = 160) {
  if (cells.length < 2 || typeof requestAnimationFrame !== 'function') return;
  const now = Date.now();
  if (fresh && !(lineAt.key === key && now - lineAt.t < 3000)) lineAt = { key, t: Math.max(now, lineHold.until) };
  requestAnimationFrame(() => {
    if (!box.isConnected || cells.some((c) => !c.isConnected)) return; // 描き直しで外れた
    const R = box.getBoundingClientRect();
    const Z = R.width / box.offsetWidth || 1; // 決め手のスローで盤が寄っている間（main.js の slowFinish の scale）に描き直されたら、寄せた倍率を割り戻す（2027-01-01。前は線がずれたまま残った）
    const ox = R.left + box.clientLeft * Z;
    const oy = R.top + box.clientTop * Z;
    const pts = cells.map((c) => {
      const r = c.getBoundingClientRect();
      return { x: (r.left + r.width / 2 - ox) / Z, y: (r.top + r.height / 2 - oy) / Z, w: Math.min(r.width, r.height) / Z };
    });
    let a = pts[0];
    let b = pts[1];
    let far = -1;
    for (const p of pts) for (const q of pts) {
      const d = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
      if (d > far) { far = d; a = p; b = q; }
    }
    const len = Math.sqrt(far) || 1;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    const ext = a.w * 0.28;
    const x1 = a.x - ux * ext;
    const y1 = a.y - uy * ext;
    const x2 = b.x + ux * ext;
    const y2 = b.y + uy * ext;
    const bend = Math.min(6, len * 0.02); // 筆らしく、まん中を少しふくらませる
    const cx = (x1 + x2) / 2 - uy * bend;
    const cy = (y1 + y2) / 2 + ux * bend;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'win-line');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('viewBox', `0 0 ${box.clientWidth} ${box.clientHeight}`);
    svg.style.setProperty('--lw', `${Math.max(3, a.w * 0.1).toFixed(1)}px`);
    const d = `M${x1.toFixed(1)} ${y1.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    const t = lineAt.key === key ? Date.now() - lineAt.t : Infinity;
    for (const [cls, late] of [['soft', 50], ['core', 0]]) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('pathLength', '1');
      p.setAttribute('class', cls);
      if (t >= delay + LINE_MS) p.style.animation = 'none';
      else p.style.animationDelay = `${delay + late - t}ms`;
      svg.append(p);
    }
    for (const x of box.querySelectorAll(':scope > svg.win-line')) x.remove();
    box.append(svg);
  });
}

// 成った駒が裏返る（2026-11-26 の UI・UX の13回目。本将棋・5五・駒落ち・3人・4人・3×4。shogi.md）: 駒が横につぶれ、細くなった所で成った字に替わって元の幅へ戻る。
// el は動かす物（CSS の scale で動かすので、駒がすべる動き（main.js の flyPlay。transform）とぶつからない）。show(成ったか) は字と色を替える関数。
// key はその手ごとに決まる文字（描き直しても続きから動かす）、fresh は新しく届いた手か、wait は駒がすべり終わるまで（ms）。
// 動かさないとき（前に届いた手・動きを控える設定・もう動き終わった）は何もしない（呼ぶ側が成った形で描いておく）
const promoAt = new Map();
const PROMO_MS = 340; // CSS の .promo-flip と合わせる
export function promoFlip(el, key, fresh, show, wait = 0) {
  // 新しく届いた手で、同じ鍵の動きがもう終わっていたら始め直す（待った・1手戻すのあとに同じ成りを指すと、手数も局面も同じ鍵になり、裏返らなかった。2026-11-26 の Codex の点検）
  if (fresh && (!promoAt.has(key) || Date.now() - promoAt.get(key) >= wait + PROMO_MS)) {
    promoAt.delete(key);
    promoAt.set(key, Date.now());
    if (promoAt.size > 40) promoAt.delete(promoAt.keys().next().value);
  }
  const t = promoAt.has(key) ? Date.now() - promoAt.get(key) : Infinity;
  if (t >= wait + PROMO_MS || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  show(false);
  el.classList.add('promo-flip');
  el.style.animationDelay = `${Math.round(wait - t)}ms`;
  setTimeout(() => { if (el.isConnected) show(true); }, Math.max(0, wait + PROMO_MS / 2 - t));
}

// 字を画面の1点から別の要素へ飛ばす（2026-12-03 の UI・UX の20回目。輪投げの横取り・決着の数え上げ、点と線のどくろ・金の四角）。
// from = 画面の座標 { x, y }（getBoundingClientRect と同じ座標）。to = 着く要素（無い・画面から外れたときは from の少し上で消える）。
// 着いたら onLand を呼ぶ（要素の数字を書き換える・揺らす など）。drop = 落ちる動き（どくろの −2）。上がる動きは山なり。
// 字は body に position: fixed で重ねる（盤は描き直しのたびに作り直されるので、盤の中に置くと途中で消える）。動きを減らす設定の端末では飛ばさず、すぐ onLand を呼ぶ
export function flyText(text, from, to, { color = '#e08a00', ms = 650, delay = 0, onLand = null, drop = false } = {}) {
  const quiet = typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (quiet || typeof document === 'undefined') { onLand?.(); return; }
  setTimeout(() => {
    const r = to?.isConnected ? to.getBoundingClientRect() : null;
    const dx = r ? r.left + r.width / 2 - from.x : 0, dy = r ? r.top + r.height / 2 - from.y : -40;
    const e = document.createElement('span');
    e.className = 'fly-text';
    e.textContent = text;
    e.style.color = color;
    e.style.left = from.x + 'px';
    e.style.top = from.y + 'px';
    document.body.append(e);
    const at = (x, y, sc = 1) => `translate(-50%, -50%) translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${sc})`;
    const mid = drop ? at(dx * 0.35, dy * 0.2) : at(dx * 0.5, Math.min(dy * 0.5, 0) - 36, 1.15);
    const a = e.animate([
      { transform: at(0, 0, 0.5), opacity: 0 },
      { transform: at(0, drop ? -6 : -10, 1.15), opacity: 1, offset: 0.18 },
      { transform: mid, opacity: 1, offset: 0.55 },
      { transform: at(dx, dy, 0.85), opacity: r ? 0.9 : 0 },
    ], { duration: ms, easing: drop ? 'ease-in' : 'ease-in-out', fill: 'forwards' });
    let done = false;
    const land = () => { if (done) return; done = true; e.remove(); onLand?.(); };
    a.onfinish = land;
    setTimeout(land, ms + 400); // 裏のタブで動きが止まっても、着いたことにする
  }, delay);
}
