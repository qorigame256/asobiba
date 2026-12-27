// 2026-12-26 に未確認の一覧をブラウザで確かめている途中に見つけた、小さな直しの確認（node tools/probes/review1226-x-logic.mjs。数秒）。
//   お絵描き当ての状態の欄・「のこり◯人」の字の色・動きを減らす設定の弾み・お知らせと下の段の重なり。
//   本物の画面では unverified-1226-u2.mjs（お絵描き当て）・-u4.mjs（のこり◯人）・-u5.mjs（弾み・お知らせ）で見た。
// どれが落ちたかを全部出すため、途中で止めずに NG を並べる（SHOW=1 で、通った項目の名前も出す）。
import { advance } from './node-dom.mjs';
import fs from 'node:fs';

const { GAMES } = await import('../../app/js/games/index.js');
const { leftFlash } = await import('../../app/js/games/party.js');
const read = (f) => fs.readFileSync(new URL('../../app/' + f, import.meta.url), 'utf8');
let bad = 0, runs = 0;
const check = (ok, name, more = '') => { runs++; if (!ok) bad++; if (!ok || process.env.SHOW) console.log(`${ok ? 'OK' : 'NG'}  ${name}${ok || more === '' ? '' : ' … ' + JSON.stringify(more)}`); };

// ---- お絵描き当て: もう当てた人・この回を降りた席の人には「当ててください」と言わない
{
  const G = GAMES.oekaki;
  const pn = (p) => 'アイウエ'[p];
  let s = G.init(4, 7, { rules: Object.fromEntries(G.settings.map((x) => [x.key, x.def])), prev: null, cpus: [] });
  if (s.phase === 'choose') s = G.apply(s, { p: -1, t: 'choose', turn: s.turn }); // お題を選ぶ設定が最初の値になっても通るように
  check(s?.phase === 'draw', 'お絵描き当て: 描く番の局面を作れる', s?.phase);
  const [a, b, c] = [0, 1, 2, 3].filter((p) => p !== s.turn);
  const t = { ...s, correct: [a], out: [b] };
  const say = (me) => G.phaseText(t, me, pn);
  const asks = (me) => /当ててください/.test(say(me));
  check(asks(c), 'お絵描き当て: まだ当てていない人には「何の絵か当ててください」', say(c));
  check(!asks(a) && say(a).includes(pn(s.turn) + '</b>が描いています'), 'お絵描き当て: もう当てた人には言わない', say(a));
  check(!asks(b) && say(b).includes(pn(s.turn) + '</b>が描いています'), 'お絵描き当て: この回を降りた席の人には言わない', say(b));
  check(!asks(-1) && !asks(s.turn), 'お絵描き当て: 観戦の人と描く人には言わない');
  const none = { ...s, correct: [] }; delete none.out;
  check(/当ててください/.test(G.phaseText(none, a, pn)), 'お絵描き当て: 降りた席が無い局面でも読める');
}

// ---- 「のこり◯人」: 地の暗い盤（2色爆弾・弾幕回避）は白い字
{
  const host = document.createElement('div');
  document.body.append(host);
  const cls = (key, dark) => {
    leftFlash(host, key, 3, dark);
    leftFlash(host, key, 2, dark);
    const e = document.querySelector('.left-flash');
    const r = e ? `${e.className}|${e.textContent}` : null;
    advance(1500);
    return r;
  };
  check(cls('明るい', undefined) === 'left-flash|のこり 2人', 'のこり◯人: 明るい盤は今までの字', cls('明るい2', undefined));
  check(cls('暗い', true) === 'left-flash on-dark|のこり 2人', 'のこり◯人: 暗い盤は白い字の印が付く', cls('暗い2', true));
  for (const id of ['bombs', 'danmaku']) check(/leftFlash\(root, '\w+:' \+ s\.seed, \w+\(s\)\.length, true\)/.test(read(`js/games/${id}.js`)), `のこり◯人: ${id} は暗い盤として呼ぶ`);
  const css = read('css/style.css');
  check(/\.left-flash\.on-dark \{ color: #fff;/.test(css), 'のこり◯人: 暗い盤の字は白');
}

// ---- 動きを減らす設定では、札・石・駒の弾み（pop）を大きさの変わらない形にする
{
  const css = read('css/style.css');
  const base = css.search(/^@keyframes pop \{/m);
  const m = /@media \(prefers-reduced-motion: reduce\) \{ @keyframes pop \{([^\n]*)\} \}/.exec(css);
  check(base >= 0 && m && m.index > base && !/transform|scale/.test(m[1]), '動きを減らす設定: pop は大きさを変えない（元の決まりより後ろに置く）', m?.[1]);
}

// ---- お知らせ（.toast）を置く高さは、広告の帯で段の余白だけが高くなったときも直る
check(/\.observe\(el\('dock'\), \{ box: 'border-box' \}\)/.test(read('js/main.js')), 'お知らせ: 下の段の高さは余白ごと見張る');

console.log(bad ? `NG ${bad}件` : `review1226-x-logic OK（${runs}項目）`);
process.exit(bad ? 1 : 0);
