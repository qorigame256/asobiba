// play-shot.mjs 用の操作の JSON を書き出す（2026-12-08 の56回目の案「ダウトの相乗り」の画面の確認）。
// 使い方: node tools/probes/doubt-join.steps.mjs <書き出すフォルダ> → そのフォルダに doubt-join.json ができる。
//   node tools/play-shot.mjs doubt --rule join=true --cpus 3 --steps <フォルダ>/doubt-join.json --out <絵のフォルダ> --timeout 300
// 撮るもの: ask（CPU が先にダウトし、自分の画面に「ダウトに相乗りする？」）→ joined（自分も押した）→ toss（当たって捨てる札を選ぶ）
//   → tossed（捨てたあとの「−1枚」）→ split（本当の札を2人以上でダウトし、分けて引き取った）。
// 自分の番が来たら手札の先頭の札を出す（うそでも本当でもよい）。目当ての場面が来るまで、ダウトの受付は待ち方を決めて通す・押す。
import fs from 'node:fs';
import path from 'node:path';
const dir = process.argv[2];

// goal: 'ask' = CPU が先に押した受付で止まる / 'toss' = 自分が捨てる札を選ぶ番で止まる / 'split' = 分けて引き取った記録が出たら止まる
const drive = (goal, ms) => `new Promise((res) => {
  const t0 = Date.now();
  let seen = null, seenAt = 0;
  const tick = () => {
    const b = document.querySelector('#board');
    const head = b.querySelector('.cc-hand-head')?.innerText || '';
    const log = b.querySelector('.cc-log')?.innerText || '';
    const st = document.querySelector('#status')?.innerText || '';
    const others = [...b.querySelectorAll('.cc-opp:not(.me) .cc-tag.last')].filter((t) => t.textContent === 'ダウト！').length;
    if (${JSON.stringify(goal)} === 'toss' && head.includes('捨てる札を1枚えらぶ')) return res('toss | ' + st + ' | ' + log);
    if (${JSON.stringify(goal)} === 'split' && log.includes('分けて引き取り')) return res('split | ' + log);
    const call = b.querySelector('.db-call');
    if (call) {
      const key = b.querySelector('.db-info')?.innerText;
      if (seen !== key) { seen = key; seenAt = Date.now(); }
      if (${JSON.stringify(goal)} === 'ask') {
        if (others) return res('ask | ' + st + ' | ' + key);
        if (Date.now() - seenAt > 3000) [...b.querySelectorAll('.db-actions .btn')].find((x) => x.textContent === '通す')?.click();
      } else call.click();
    }
    const go = [...b.querySelectorAll('.cc-actions .btn.primary')].find((x) => /として|札をえらんで/.test(x.textContent));
    if (go) { if (go.disabled) b.querySelector('.db-hand .pcard')?.click(); else go.click(); }
    if (Date.now() - t0 > ${ms}) return res('timeout | ' + st + ' | ' + log);
    setTimeout(tick, 150);
  };
  tick();
})`;
const chips = "[...document.querySelectorAll('#board .cc-opp')].map((c) => c.innerText.replace(/\\s+/g, ' ')).join(' / ')";
// headless-shot.js は1つの操作の待ちが10秒まで（--step-timeout）なので、9秒ずつ何回も呼ぶ（目当ての場面に着いたら、あとの回はすぐ返る）
const until = (goal, times) => Array.from({ length: times }, (_, k) => ({ eval: drive(goal, 9000), as: `${goal}${k}` }));
const steps = [
  { wait: 2500 },
  ...until('ask', 10), { shot: 'ask' },
  { click: '.db-call' }, { wait: 300 }, { eval: chips, as: 'joinedChips' }, { shot: 'joined' },
  ...until('toss', 20), { wait: 600 }, { eval: chips, as: 'tossChips' }, { shot: 'toss' },
  // 扇形の手札は左の札のまん中に右の札が重なるので、押すのはいちばん右の札（Playwright は札のまん中を押す）
  { eval: "document.querySelector('.db-hand .pcard:last-child')?.getAttribute('aria-label')", as: 'tossCard' },
  { click: '.db-hand .pcard >> nth=-1' }, { wait: 2500 }, { eval: chips, as: 'tossedChips' }, { eval: "document.querySelector('#board .cc-log')?.innerText", as: 'tossedLog' }, { shot: 'tossed' },
  ...until('split', 10), { eval: chips, as: 'splitChips' }, { shot: 'split' },
];
fs.writeFileSync(path.join(dir, 'doubt-join.json'), JSON.stringify(steps));
