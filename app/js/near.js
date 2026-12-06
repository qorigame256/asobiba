// ゲームを探す欄の「もしかして」（2026-12-06 本人の選択。room.md「UI・UX の24回目」の14）: 検索で1つも見つからないとき、読みが近いゲームを選ぶ。
// 画面に頼らない部分だけをここに置く（確認は tools/probes/uiux24-logic.mjs）。ゲームの名前と読みの言葉を渡して使うのは main.js の nearGames。
//
// 比べる前に、濁点・半濁点を外し小さい字を大きい字にそろえる（nearSoft。「しょうき」「しようぎ」は将棋の読みと同じ字になる）。
// 近さ（Claude の判断。小さいほど近い）:
//   A 0＝言葉とそろえた字が同じ ／ 0.1＝言葉の中にそのままある（濁点・小さい字だけの違い。「たいぴんく」→ たいぴんぐはやうち）
//   B 0.2＝頭の字が合っていて、言葉ぜんたいと1文字ちがい（入れ替え・ぬけ・多い。「しょぎ」→ しょうぎ）／ 1＝言葉の一部と1文字ちがいで、頭と終わりの字が合っている（「しょぎ」→ はさみしょうぎ）
//   C 2＝4文字以上で、頭の字が合う同じ長さの一部と1文字だけ違う
//   出すのは A・B・C のうち、いちばん近い組にゲームがある1組だけ（遠い組を混ぜると、関係の薄いゲームが並ぶため）。その中は近い順、同じ近さなら渡された順で NEAR_MAX 個まで。
//   打った字・比べる言葉・言葉の一部は NEAR_MIN 文字以上（2文字の言葉は、3文字の打ちまちがいのほとんどに当たってしまう）。
//   NEAR_COMMON より多くのゲームに付く言葉（あくしょん・ばん など）は比べない（仲間ぜんぶが出てしまうため）
export const NEAR_MIN = 3;
export const NEAR_MAX = 6;
export const NEAR_COMMON = 4;
const NONE = 9; // 近くない

const SMALL_KANA = { ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', っ: 'つ', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ', ゎ: 'わ' };
const DAKUTEN = new RegExp('[' + String.fromCharCode(0x3099, 0x309a) + ']', 'g'); // 分けて書いた濁点・半濁点（NFD）
export const nearSoft = (s) => String(s).normalize('NFD').replace(DAKUTEN, '').replace(/[ぁぃぅぇぉっゃゅょゎ]/g, (c) => SMALL_KANA[c]);

// 1文字の入れ替え・ぬけ・多いまでで a が b になるか（同じ字も true）
export const within1 = (a, b) => {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let x = a.length, y = b.length;
  while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y--; }
  return x - i <= 1 && y - i <= 1;
};

// q・w は nearSoft でそろえた字
export function nearScore(q, w) {
  if (w.length < NEAR_MIN) return NONE;
  if (w === q) return 0;
  if (w.includes(q)) return 0.1;
  if (q[0] === w[0] && within1(q, w)) return 0.2;
  let best = NONE;
  for (const len of [q.length - 1, q.length, q.length + 1]) {
    if (len < NEAR_MIN) continue;
    for (let s = 0; s + len <= w.length; s++) {
      const part = w.slice(s, s + len);
      if (part[0] !== q[0] || !within1(q, part)) continue;
      if (part[len - 1] === q[q.length - 1]) return 1;
      if (len === q.length && q.length >= 4) best = 2;
    }
  }
  return best;
}

// words: { ゲームの id: [名前・読みの言葉（ひらがな）…] } から、比べる言葉の表（そろえた字。多くのゲームに付く言葉は外す）を作る
export function nearTable(words) {
  const soft = Object.fromEntries(Object.entries(words).map(([id, ws]) => [id, [...new Set(ws.filter(Boolean).map(nearSoft))]]));
  const count = {};
  for (const ws of Object.values(soft)) for (const w of ws) count[w] = (count[w] ?? 0) + 1;
  return Object.fromEntries(Object.entries(soft).map(([id, ws]) => [id, ws.filter((w) => count[w] <= NEAR_COMMON)]));
}

// 打った字 q（ひらがな）に近いゲームの id を、近い順に返す。ids: 出してよいゲーム（この順が、同じ近さのときの並び）
export function nearPick(q, table, ids) {
  q = nearSoft(q);
  if (q.length < NEAR_MIN) return [];
  const scored = ids
    .map((id) => [id, Math.min(NONE, ...(table[id] ?? []).map((w) => nearScore(q, w)))])
    .filter(([, s]) => s < NONE)
    .sort((a, b) => a[1] - b[1]);
  if (!scored.length) return [];
  const group = (s) => (s < 0.2 ? 0 : s < 2 ? 1 : 2);
  return scored.filter(([, s]) => group(s) === group(scored[0][1])).slice(0, NEAR_MAX).map(([id]) => id);
}
