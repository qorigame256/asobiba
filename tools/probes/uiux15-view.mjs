// 2026-11-30 の UI・UX の15回目の動き（三すくみの駒のぶつかり・以心伝心の親の札）を、手で作った局面で描かせて撮るための台本（uiux15-view.html から読む。公開しない）。
// 使い方: プロジェクトのフォルダを確認用サーバーで出し（node ../Claudeの使い道/tools/quiet-serve.js . <port>）、
//   http://127.0.0.1:<port>/tools/probes/uiux15-view.html?case=<名前> を開く。開いた瞬間に「新しく届いた手」（o.fresh）として描くので、動きが始まる。
//   名前は下の CASES の鍵。&again=<ms> を付けると、その時間のあとに同じ局面を描き直す（途中で描き直したときの形を見る）。
//   main.js は動かないので、駒が滑ってくる動き（flyPlay）は出ない（ぶつかりと割れる・化ける動きだけを見る）。
import sukumi from '../../app/js/games/sukumi.js';
import ishin from '../../app/js/games/ishin.js';

const NAMES = ['あなた', 'ピコ', 'ハナ', 'ゴロ'];
const seq = (G, s, moves) => moves.reduce((a, m) => { const b = G.apply(a, m); if (!b) throw new Error('手が通らない: ' + JSON.stringify(m)); return b; }, s);
// 三すくみの駒の盤（行ごとの文字。'.' 空き・'g' 'c' 'p' 席0のグー・チョキ・パー・'G' 'C' 'P' 席1の同じ）。手は 動かす駒のマス * 36 + 行き先のマス
const skBoard = (rows) => rows.join('').split('').map((ch) => { const i = 'gcpGCP'.indexOf(ch); return i < 0 ? null : (i >= 3 ? 3 + i - 3 : i); });
const sq = (r, c) => r * 6 + c;
const skMove = (f, d) => f * 36 + d;
const skCase = (rows, fuse, move, me = 0) => {
  const base = sukumi.init({ rules: fuse ? { fuse: true } : {}, seed: 7 });
  const s = { ...base, board: skBoard(rows), turn: 0 };
  if (fuse) s.shown = Array(36).fill(false);
  return [sukumi, seq(sukumi, s, [move]), { me }];
};
// 以心伝心（親に合わせる）: 4人。1問目は流し、2問目（親は席1）で 席0・席1・席3 がそろい、席2 だけちがう
const ishinOya = () => {
  let s = ishin.init(4, 5, { rules: { oya: true } });
  s = seq(ishin, s, [{ p: -1, t: 'next' }, ...[0, 1, 2, 3].map((p) => ({ p, t: 'ans', q: 0, text: 'あ' })), { p: -1, t: 'close' }, { p: -1, t: 'next' }]);
  s = seq(ishin, s, [['りんご', 0], ['りんご', 1], ['みかん', 2], ['りんご', 3]].map(([text, p]) => ({ p, t: 'ans', q: 1, text })));
  return [ishin, seq(ishin, s, [{ p: -1, t: 'close' }])];
};

const CASES = {
  // ふつうに取る: 席0のグー（3段目の左から3つ目）が、席1のチョキ（2段目）を取る
  'sk-take': () => skCase(['P.....', '..C...', '..g...', '......', '......', '.....p'], false, skMove(sq(2, 2), sq(1, 2))),
  // 伏せ駒: 席0のパーが伏せた席1のグーに仕掛けて取る（席0の画面では「？」が開いてから割れる）
  'sk-fuse-win': () => skCase(['P.....', '..G...', '..p...', '......', '......', '.....p'], true, skMove(sq(2, 2), sq(1, 2))),
  // 伏せ駒: 席0のグーが伏せた席1のパーに仕掛けて取られる（席0の写しが半分進んで割れ、守った駒がグーに化ける）
  'sk-fuse-lose': () => skCase(['C.....', '..P...', '..g...', '......', '......', '.....p'], true, skMove(sq(2, 2), sq(1, 2))),
  // 同じ手を席1の画面で
  'sk-fuse-lose-1': () => skCase(['C.....', '..P...', '..g...', '......', '......', '.....p'], true, skMove(sq(2, 2), sq(1, 2)), 1),
  // 伏せ駒: あいこ
  'sk-fuse-tie': () => skCase(['C.....', '..G...', '..g...', '......', '......', '.....p'], true, skMove(sq(2, 2), sq(1, 2))),
  // 以心伝心: 親の札だけ遅れて開き、同じ答えの札が寄る
  'ishin-oya': ishinOya,
};

const q = new URLSearchParams(location.search);
const name = q.get('case');
const root = document.getElementById('board');
document.getElementById('title').textContent = name;
const [G, s, extra = {}] = CASES[name]();
G.players = G.players ?? NAMES;
window.__state = s;
document.getElementById('status').innerHTML = G.info ? G.info(s) : '';
const o = (fresh) => ({
  me: 0, fresh, canMove: false, names: NAMES, away: [], sub: null, hidden: null, onMove() {}, ...extra,
});
G.render(root, s, o(true));
const again = Number(q.get('again'));
if (again > 0) setTimeout(() => G.render(root, s, o(false)), again);
