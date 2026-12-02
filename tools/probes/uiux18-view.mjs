// 2026-12-02 の UI・UX の18回目の動き（重さの手番の取られた重さの重り・満ち潮の島の引き潮）を、手で作った局面で描かせて撮るための台本（uiux18-view.html から読む。公開しない）。
// 使い方: プロジェクトのフォルダを確認用サーバーで出し（node ../Claudeの使い道/tools/quiet-serve.js . <port>）、
//   http://127.0.0.1:<port>/tools/probes/uiux18-view.html?case=<名前> を開く。開いた瞬間に「新しく届いた手」（o.fresh）として描くので、動きが始まる。
//   名前は下の CASES の鍵。&again=<ms> を付けると、その時間のあとに同じ局面を描き直す（途中で描き直したときの形を見る）。
//   main.js は動かないので、駒が滑ってくる動き（flyPlay）と状態の欄の数字が回る動き（rollNums）は出ない。
//   光線の鏡（ため・火花・数え上げ）と石取りの山を分ける動きは、play-shot.mjs で実際に打って確かめられる（光線の鏡は --local、石取りは --rule heaps=3 --rule split=true）。
import omosa from '../../app/js/games/omosa.js';
import shio, { UP, EBB } from '../../app/js/games/shio.js';

const NAMES = ['あなた', 'ピコ', 'ハナ', 'ゴロ'];
const seq = (G, s, moves) => moves.reduce((a, m) => { const b = G.apply(a, m); if (!b) throw new Error('手が通らない: ' + JSON.stringify(m)); return b; }, s);
const CELLS = 36;
const sq = (r, c) => r * 6 + c;
const mv = (f, d) => f * CELLS + d;

const CASES = {
  // 取られた重さ: 1番手の兵が、2番手の槍（重さ3）を斜め前で取る。2番手の時計が +3 され、1番手は続けて動ける
  'om-burden': () => [omosa, seq(omosa, omosa.init({ rules: { burden: true } }), [
    mv(sq(4, 2), sq(3, 2)), // 1番手 兵
    mv(sq(1, 2), sq(2, 3)), // 2番手 兵（斜め前）
    mv(sq(4, 3), sq(3, 3)), // 1番手 兵
    mv(sq(0, 2), sq(2, 2)), // 2番手 槍
    mv(sq(3, 3), sq(2, 2)), // 1番手 兵が槍を取る
  ])],
  // 取られた重さで時計の差が7に開いた局面（9 と 16。2026-12-02 の Codex の点検の手順）。物差しが8目盛りに伸びる
  'om-far': () => [omosa, seq(omosa, omosa.init({ rules: { burden: true } }), [956, 340, 1137, 153, 1067, 301, 845, 112, 622, 86, 734, 513])],
  // 引き潮: 2人で3周（6手）盛って潮を3段上げ、次の番の人が引き潮を使う
  'sio-ebb': () => {
    const s = seq(shio, shio.init({ rules: { ebb: true }, seed: 3 }), Array.from({ length: 6 }, (_, k) => UP * 49 + 24 + (k % 2)));
    return [shio, seq(shio, s, [EBB * 49])];
  },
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
