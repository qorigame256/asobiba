// 全部のゲームの詳細設定を一覧にして書き出す（新しい設定・ルールの案を出す前に、今ある設定と重ねないために読む）。
// 使い方: node tools/dump-settings.mjs            … ホームの並び順に「名前（id）: 設定の名前[選べる値] …」を1ゲーム1行で出す
//         node tools/dump-settings.mjs <語> …      … 名前・id・設定の名前・説明・選べる値のどれかにその語を含むゲームだけ出す（説明も出す）
//         node tools/dump-settings.mjs --desc      … 全部のゲームを説明つきで出す
const { GAMES, GAME_ORDER } = await import('../app/js/games/index.js');

const args = process.argv.slice(2);
const withDesc = args.includes('--desc');
const words = args.filter(a => a !== '--desc');

const choiceText = s => s.choices ? s.choices.map(([, label]) => label).join('/') : 'はい/いいえ';
let shown = 0;
for (const id of GAME_ORDER) {
  const g = GAMES[id];
  if (!g) continue;
  const list = g.settings || [];
  const hay = [g.name, id, ...list.flatMap(s => [s.key, s.label, s.desc || '', choiceText(s)])].join(' ');
  if (words.length && !words.some(w => hay.includes(w))) continue;
  shown++;
  if (!list.length) { console.log(`${g.name}（${id}）: 詳細設定なし`); continue; }
  if (words.length || withDesc) {
    console.log(`■ ${g.name}（${id}）`);
    for (const s of list) console.log(`  - ${s.label}[${choiceText(s)}] ${s.desc || ''}`);
  } else {
    console.log(`${g.name}（${id}）: ${list.map(s => `${s.label}[${choiceText(s)}]`).join(' ')}`);
  }
}
console.error(`${shown} ゲーム`);
