// docs/出した案の一覧.md を回ごとに引く（案を出す前の「前に出した案と重ならないか」の調べものを、その場の命令で書き直さないため）。
// 使い方: node tools/idea-index.mjs                 … 回ごとの見出しを「行番号  見出し」で1回1行に出す
//         node tools/idea-index.mjs --head <語>…    … 見出しにその語を含む回だけ出す（例: --head 新しいゲーム ／ --head UI・UX）
//         node tools/idea-index.mjs --last <数>     … 新しい方から <数> 回だけ出す（--head と組み合わせられる）
//         node tools/idea-index.mjs <語>…           … 案の中身にその語を含む回と、その語のまわりの文を出す（どれか1つを含めば出す）
// 語を引いたときの [ ] の札は、その文が回の中のどこにあるかの目安（直前に出てくる区切りの言葉で決める。書き方が揃っていない回もあるので、
// 迷ったら行番号から Read で開いて読む）: [選んだ・経緯] は区切りの言葉の前、[選ばなかった] は「選ばなかった案」「退けられた案」の後、
// [選ばなかった選択肢] は分かれ目の問いで選ばれなかった選択肢、[前に外した] は「案を出す前に…外した」、[読み] は「Claude の読み」。
// 回の分け方: 行の頭が「- 」の行から、次の「- 」か「## 」の行の手前まで（字下げした続きの行を含む）。
import { readFileSync } from 'node:fs';

const FILE = new URL('../docs/出した案の一覧.md', import.meta.url);
const lines = readFileSync(FILE, 'utf8').split(/\r?\n/);

const args = process.argv.slice(2);
const heads = [], words = [];
let last = 0;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--head') { while (args[i + 1] && !args[i + 1].startsWith('--')) heads.push(args[++i]); }
  else if (args[i] === '--last') last = Number(args[++i]) || 0;
  else words.push(args[i]);
}

// 回を切り出す
const entries = [];
let section = '', cur = null;
lines.forEach((line, i) => {
  if (line.startsWith('## ')) { section = line.slice(3).replace(/（.*$/, ''); cur = null; return; }
  if (line.startsWith('- ') && section) {   // 先頭の「## 」より前は、この一覧の使い方の箇条書きなので回に数えない
    const bold = line.match(/^- \*\*(.+?)\*\*/);
    const title = bold ? bold[1] : line.slice(2).replace(/\*\*/g, '').slice(0, 50);
    cur = { line: i + 1, section, title, text: line.slice(2) };
    entries.push(cur);
    return;
  }
  if (cur && /^\s+\S/.test(line)) cur.text += '\n' + line.trim();
  else if (!line.trim()) cur = null;
});

// 文の位置の札: 直前の区切りの言葉で決める
const MARKS = [
  ['選ばなかった選択肢', '選ばなかった選択肢'],
  ['選ばなかった案', '選ばなかった'],
  ['退けられた案', '選ばなかった'],
  ['案を出す前に', '前に外した'],
  ['Claude の読み', '読み'],
];
const labelAt = (text, pos) => {
  let best = -1, label = '選んだ・経緯';
  for (const [w, l] of MARKS) {
    const at = text.lastIndexOf(w, pos);
    // 「選ばなかった選択肢」は分かれ目の問い1つ分の話なので、その文（次の「。」まで）の中だけに効かせる
    if (l === '選ばなかった選択肢' && at >= 0 && text.slice(at, pos).includes('。')) continue;
    if (at > best) { best = at; label = l; }
  }
  return label;
};
// 語のまわりの文: 前後の「。」「・」「、」「（」「）」と改行で区切った一かたまり（長すぎれば前後40字）
const STOP = /[。・、（）\n:：]/;
const around = (text, pos, len) => {
  let s = pos, e = pos + len;
  while (s > 0 && !STOP.test(text[s - 1]) && pos - s < 40) s--;
  while (e < text.length && !STOP.test(text[e]) && e - pos < 60) e++;
  return text.slice(s, e).replace(/\*\*/g, '');
};

let list = entries.filter(e => !heads.length || heads.some(h => e.title.includes(h)));
if (last) list = list.slice(-last);

if (!words.length) {
  for (const e of list) console.log(`${String(e.line).padStart(4)}  ${e.title}`);
  console.error(`${list.length} 回（全部で ${entries.length} 回）`);
} else {
  let hits = 0;
  for (const e of list) {
    const found = [];
    for (const w of words) {
      let at = e.text.indexOf(w);
      while (at >= 0) {
        const snip = `[${labelAt(e.text, at)}] ${around(e.text, at, w.length)}`;
        if (!found.includes(snip)) found.push(snip);
        at = e.text.indexOf(w, at + w.length);
      }
    }
    if (!found.length) continue;
    hits++;
    console.log(`■ ${e.line}行  ${e.title}`);
    for (const f of found) console.log(`    ${f}`);
  }
  console.error(`${hits} 回に当たった（語: ${words.join('・')}）`);
}
