// 2026-12-04 の UI・UX の22回目の動きのうち、ためてビームのかばう帯・かばいガードの光の粒・チーム戦の決着を、手で作った局面で描かせて撮るための台本
// （uiux22-view.html から読む。公開しない）。テーブルクロス引きと王様ゲームの分は play-shot.mjs で実際に遊んで確かめられる（CPU が動くので）。
// 使い方: プロジェクトのフォルダを確認用サーバーで出し（node ../Claudeの使い道/tools/quiet-serve.js . <port>）、
//   http://127.0.0.1:<port>/tools/probes/uiux22-view.html?case=<名前> を開く。開いた瞬間に「新しく届いた手」（o.fresh）として描くので、動きが始まる。
//   名前は下の CASES の鍵。&again=<ms> を付けると、その時間のあとに同じ局面を描き直す（途中で描き直したときの形を見る）。
import tamebeam from '../../app/js/games/tamebeam.js';

const NAMES = ['あなた', 'ピコ', 'ハナ', 'ゴロ'];
const seq = (G, s, rounds) => rounds.reduce((a, picks, k) => picks.reduce((b, [p, act, to]) => {
  const c = G.apply(b, to === undefined ? { p, t: 'act', r: k + 1, a: act } : { p, t: 'act', r: k + 1, a: act, to });
  if (!c) throw new Error(`手が通らない: ${k + 1}回目 ${p} ${act} ${to ?? ''}`);
  return c;
}, a), s);
const ALL3 = [[0, 'charge'], [1, 'charge'], [2, 'charge']];
const ALL4 = [...ALL3, [3, 'charge']];

const CASES = {
  // かばいガード（3人）: ハナがあなたを撃ち、ピコがあなたをかばって防ぐ → ピコのため +1（帯 → ビーム → 🤝 → 光の粒）
  'tb-cover': () => [tamebeam, seq(tamebeam, tamebeam.init(3, 5, { rules: { cover: true } }), [ALL3, [[0, 'charge'], [1, 'cover', 0], [2, 'beam', 0]]])],
  // チーム戦＋かばいガード（4人。赤 = あなた・ハナ、白 = ピコ・ゴロ）: ピコがハナを撃ち、あなたが味方のハナをかばう
  'tb-teamcover': () => [tamebeam, seq(tamebeam, tamebeam.init(4, 5, { rules: { team: true, cover: true } }), [ALL4, [[0, 'cover', 2], [1, 'beam', 2], [2, 'charge'], [3, 'charge']]])],
  // チーム戦の決着（4人）: 2回目にピコとハナがやられ、4回目にあなたがゴロを倒して赤の勝ち（やられたハナの札も起き上がる）
  'tb-teamwin': () => [tamebeam, seq(tamebeam, tamebeam.init(4, 5, { rules: { team: true } }), [
    ALL4,
    [[0, 'beam', 1], [1, 'charge'], [2, 'charge'], [3, 'beam', 2]],
    [[0, 'charge'], [3, 'charge']],
    [[0, 'beam', 3], [3, 'charge']],
  ])],
};

const q = new URLSearchParams(location.search);
const name = q.get('case');
const root = document.getElementById('board');
document.getElementById('title').textContent = name;
const [G, s] = CASES[name]();
window.__state = s;
const o = (fresh) => ({ me: 0, fresh, canMove: false, names: NAMES, away: [], sub: null, hidden: null, onMove() {} });
G.render(root, s, o(true));
const again = Number(q.get('again'));
if (again > 0) setTimeout(() => G.render(root, s, o(false)), again);
