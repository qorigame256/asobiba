// UI・UX の37回目（2026-12-22）の場面を、手で作った局面で描く（uiux37-view.html から読む。公開しない）。人数の多い場面を撮るため。
// 使い方: node ../Claudeの使い道/tools/quiet-serve.js . <port> → http://127.0.0.1:<port>/tools/probes/uiux37-view.html?case=<名前>&n=<人数>&skin=yoru
//   名前: bet（内緒の調子の賭け）・open・run・shown（競馬）／ eat（あーんの3つのボタン）・to（相手を選ぶ）・pot（回の終わり）（闇鍋）
import keiba from '../../app/js/games/keiba.js';
import yaminabe from '../../app/js/games/yaminabe.js';
import { roboSvg } from '../../app/js/robo.js';

const q = new URLSearchParams(location.search), kind = q.get('case') ?? 'bet', n = Number(q.get('n') ?? 10);
if (q.get('skin')) document.documentElement.dataset.skin = q.get('skin');
const names = ['🤖ロボたろう', '🤖ピコ', '🤖ガジェ丸', '🤖ネジ子', '🤖ポンコツ号', '🤖カラクリ', '🤖デンデン', '🤖プログラ', 'たろう', 'はなこ'].slice(0, n);
const h = (t) => ({ p: -1, t });
let G, s;
const go = (m) => { const t = G.apply(s, m); if (!t) throw new Error('手が通らない ' + JSON.stringify(m)); s = t; };
if (['bet', 'open', 'run', 'shown'].includes(kind)) {
  G = keiba; s = G.init(n, 11, { rules: { hidden: 'on' } });
  const race = () => {
    names.forEach((_, p) => go({ p, t: 'tip', r: s.round, h: p < 4 ? 2 : p % 6 })); go(h('tips'));
    if (kind === 'bet' && s.round) return;
    names.forEach((_, p) => go({ p, t: 'bet', r: s.round, b: [p === 1 ? 20 : 0, p, 10, p % 3 ? 7 : 0, p === 1 ? 5 : 0, 0] })); go(h('close'));
    if (kind === 'open') return;
    go(h('run')); if (kind === 'run') return;
    go(h('done'));
    if (kind === 'bet') { go(h('next')); race(); }
  };
  race();
} else {
  G = yaminabe; s = G.init(n, 5, { rules: { aan: 'on' } });
  names.forEach((_, p) => go({ p, t: 'put', r: 0, i: s.hands[p].findIndex((k) => ['nagagutsu', 'taiya', 'akikan', 'kutsushita', 'tawashi', 'tokei'].includes(k) === (p % 2 === 0)) })); go(h('lid')); go(h('took'));
  if (kind === 'pot') while (s.phase !== 'shown') { if (s.phase === 'eat') { names.forEach((_, p) => { if (G.canAct(s, p)) go({ p, t: 'eat', r: 0, k: s.bite, go: s.bite < 4 }); }); go(h('close')); } else go(h('took')); }
}
let me = 1;
if (kind === 'eat' || kind === 'to') me = s.out.findIndex((v) => v === null);
const faces = () => { // main.js の faceCpus の代わり
  const CPU = ['ロボたろう', 'ピコ', 'ガジェ丸', 'ネジ子', 'ポンコツ号', 'ビット', 'メカ吉', 'ボルト', 'ちびロボ', 'カラクリ', 'デンデン', 'ギア助', 'プログラ'];
  const w = document.createTreeWalker(document.getElementById('board'), NodeFilter.SHOW_TEXT), l = [];
  while (w.nextNode()) if (w.currentNode.data.includes('🤖')) l.push(w.currentNode);
  for (const t of l) { const m = t.data.match(/^(.*?)🤖(\S+?)((?:が|に|へ).*)?$/u); if (!m || !CPU.includes(m[2])) continue; const f = document.createElement('span'); f.className = 'robo'; f.innerHTML = roboSvg(CPU.indexOf(m[2])); t.replaceWith(m[1], f, m[2] + (m[3] ?? '')); }
};
G.render(document.getElementById('board'), s, { me, names, watching: false, canMove: true, onMove() {}, fresh: false, away: [], sub: null, hidden: null });
if (kind === 'to') document.querySelector('.ynb-feed').click();
faces();
window.ready = true;
