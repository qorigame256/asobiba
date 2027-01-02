// ゲームの入れ物の名前（root.className = 'board …' の短い名前）が、ほかのゲームと重なっていないかの確かめ（2027-01-02。画面は要らない。数秒）。
// 重なると、そのゲームの見た目の指定（style.css の .名前 …）がもう一方にもかかる（数字つなぎ早解きの名前の札が、的の早押しの1列の形になっていた）。
//   node tools/probes/waku0102-g-logic.mjs     だめなら終了コード 1
// わざと同じ見た目を使っている名前は SHARED、前から重なっている名前は KNOWN に書く（見た目に害があるかは1つずつ見ていない）。新しいゲームの名前をここに足して通さず、別の名前を付ける。
import fs from 'node:fs';

const DIR = new URL('../../app/js/games/', import.meta.url);
const SHARED = {
  kj: '問題の札と答えの並び（早押し・早解き・パーティーの共通）', ac: 'アクションの共通', ys: '指スマ・あっち向いてホイ・じゃんけん階段', ir: '色ちがい早押しと後出しじゃんけん早押し', pk: 'ポーカーとひたいカード',
  mq: '見切りと椅子取りゲーム', bw: 'ボウリングとミニゴルフ', sg: '将棋の盤と駒（はさみ将棋・重さの手番も）', sg3: '3人・4人の将棋',
};
const KNOWN = { // 名前: 使っているファイル（増えたら落ちる）
  hb: 'hanabi hitblow', ht: 'heitai hitai', kt: 'katachi kotoba', kg: 'kingyo kirigami', sm: 'somen sumo', tb: 'tamebeam tenbin',
};

const used = {};
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.js'))) {
  for (const m of fs.readFileSync(new URL(f, DIR), 'utf8').matchAll(/\.className = ['`]board([^'`]*)/g)) {
    for (const c of m[1].replace(/\$\{[^}]*\}?/g, ' ').split(/\s+/).filter((x) => /^[a-z][\w-]*$/.test(x))) (used[c] ??= new Set()).add(f.slice(0, -3));
  }
}
let bad = 0;
const ok = (label, v, info) => { if (!v) bad++; console.log(`${v ? 'OK' : 'NG'}  ${label}${v || info === undefined ? '' : `\n      ${JSON.stringify(info)}`}`); };
ok('前提: 入れ物の名前が読めた', Object.keys(used).length > 80 && used.tg?.has('targets') && used.tng?.has('tsunagi'), Object.keys(used).length);
const clash = Object.entries(used).filter(([c, s]) => s.size > 1 && !SHARED[c] && [...s].sort().join(' ') !== KNOWN[c]).map(([c, s]) => `${c}: ${[...s].join(' ')}`);
ok('入れ物の名前が、ほかのゲームと重ならない（わざと共通のものと、前からの6つを除く）', !clash.length, clash);
const gone = Object.keys(KNOWN).filter((c) => !(used[c]?.size > 1));
ok('前から重なっている名前の一覧が、いまも合っている（片方を替えたら、一覧からも消す）', !gone.length, gone);
console.log(bad ? `waku0102-g-logic NG ${bad}` : 'waku0102-g-logic OK');
process.exit(bad ? 1 : 0);
