// CPU の顔（2026-12-17 本人の選択。.claude/rules/room.md「UI・UX の34回目」の1）。
// main.js の CPU_NAMES の16体に、1体ずつ色と頭の飾りの違うロボの顔を付ける。並びは CPU_NAMES と同じ順（名前を足すときはここにも足す）。
// 待合室ではどの CPU が入るかまだ決まっていないので、「CPU1」と今までの 🤖 のまま（同日、本人の選択）。
// Claude の判断:
// - 顔は絵文字でなく SVG の文字列で作る（絵文字のロボは 🤖 しか無いため）。画面に頼らないので Node からも読める。
// - 名前は文字のまま各ゲームへ渡している（nameOf の「🤖ネジ子」）。そこで main.js の faceCpus が、画面に出た文字の「🤖」＋CPU の名前を見つけて、
//   🤖 をこの顔に置き換える（ゲームのファイルは触らない）。canvas に描くゲーム（エアホッケーなど）の名前は 🤖 のまま。
// - 図鑑のまだの札の影は sil（輪郭だけ。色は currentColor なので、明るい組・暗い組のどちらでも style.css の薄さで見える）。

const COLS = ['#e0663c', '#4a8fe0', '#3a9c5c', '#e86aa0', '#9a8a6a', '#38b6c4', '#7b62d0', '#e0b23a', '#f08a5a', '#8a5a3a', '#5fb0e8', '#6a7a8a', '#2fa38a', '#c76ad8', '#ef5a5a', '#5a6ab8'];
const ACC = ['ant', 'ant2', 'hat', 'ribbon', 'patch', 'bit', 'prop', 'bolt', 'tiny', 'kara', 'den', 'gear', 'screen', 'crown', 'dot', 'iron']; // 影（図鑑のまだの札）でも見分けられるよう、頭の形は16体とも変える

export const ROBO_COUNT = COLS.length;

// i: CPU_NAMES の番号。sil: 影（図鑑のまだの札）
export function roboSvg(i, sil = false) {
  const k = ((i % COLS.length) + COLS.length) % COLS.length;
  const s = sil ? 'currentColor' : null;
  const c = s ?? COLS[k], d = s ?? '#8a8078', w = '#fff', a = ACC[k]; // 線（アンテナ）は明るい組・暗い組のどちらの地でも見える中くらいの灰色
  const p = (col) => s ?? col;
  let top = '';
  if (a === 'ant') top = `<line x1="20" y1="9" x2="20" y2="3" stroke="${d}" stroke-width="2"/><circle cx="20" cy="3" r="2.5" fill="${p('#ef5a5a')}"/>`;
  else if (a === 'ant2') top = `<line x1="14" y1="9" x2="11" y2="3" stroke="${d}" stroke-width="2"/><line x1="26" y1="9" x2="29" y2="3" stroke="${d}" stroke-width="2"/>`;
  else if (a === 'hat') top = `<rect x="12" y="2" width="16" height="7" rx="2" fill="${p('#6a625a')}"/><rect x="9" y="8" width="22" height="2.5" rx="1" fill="${p('#6a625a')}"/>`;
  else if (a === 'ribbon') top = `<path d="M20 8 L12 3 L12 12 Z M20 8 L28 3 L28 12 Z" fill="${p('#ef5a8a')}"/>`;
  else if (a === 'crown') top = `<path d="M11 9 L13 2 L17 6 L20 1 L23 6 L27 2 L29 9 Z" fill="${p('#f2c230')}"/>`;
  else if (a === 'bolt') top = `<path d="M21 0 L15 8 L20 8 L18 12 L25 5 L20 5 Z" fill="${p('#f2c230')}"/>`;
  else if (a === 'gear') top = `<circle cx="20" cy="6" r="5" fill="none" stroke="${p('#6a7a8a')}" stroke-width="3" stroke-dasharray="2.5 1.5"/>`;
  else if (a === 'den') top = `<path d="M8 9 Q4 2 10 3" stroke="${d}" stroke-width="2" fill="none"/><path d="M32 9 Q36 2 30 3" stroke="${d}" stroke-width="2" fill="none"/>`;
  else if (a === 'kara') top = `<rect x="17" y="2" width="6" height="7" fill="${p('#8a5a3a')}"/><circle cx="20" cy="2" r="3" fill="${p('#c8a06a')}"/>`;
  else if (a === 'iron') top = `<path d="M10 10 L20 3 L30 10 Z" fill="${p('#5a6ab8')}"/>`;
  else if (a === 'bit') top = `<rect x="12" y="3" width="4" height="6" fill="${p('#38b6c4')}"/><rect x="24" y="3" width="4" height="6" fill="${p('#38b6c4')}"/>`;
  else if (a === 'screen') top = `<rect x="11" y="3" width="18" height="6" rx="1.5" fill="${p('#2fa38a')}"/>`;
  else if (a === 'dot') top = `<line x1="20" y1="9" x2="20" y2="5" stroke="${d}" stroke-width="2"/><rect x="16" y="1" width="8" height="5" fill="${p('#ef5a5a')}"/>`;
  else if (a === 'prop') top = `<line x1="20" y1="9" x2="20" y2="4" stroke="${d}" stroke-width="2"/><ellipse cx="13" cy="3.5" rx="7" ry="2.2" fill="${p('#7b62d0')}"/><ellipse cx="27" cy="3.5" rx="7" ry="2.2" fill="${p('#a08ae6')}"/>`;
  else if (a === 'tiny') top = `<circle cx="20" cy="8" r="2.5" fill="${p('#f2c230')}"/>`;
  const tiny = a === 'tiny';
  const body = tiny ? `<rect x="10" y="11" width="20" height="18" rx="7" fill="${c}"/>` : `<rect x="7" y="9" width="26" height="22" rx="8" fill="${c}"/>`;
  let eyes = '';
  if (!sil) {
    if (a === 'patch') eyes = `<circle cx="15" cy="19" r="3" fill="${w}"/><rect x="22" y="16" width="7" height="6" rx="1" fill="${d}"/>`;
    else if (a === 'dot') eyes = `<rect x="13" y="16" width="4" height="4" fill="${w}"/><rect x="23" y="16" width="4" height="4" fill="${w}"/>`;
    else eyes = `<circle cx="${tiny ? 16 : 15}" cy="19" r="${tiny ? 2.5 : 3}" fill="${w}"/><circle cx="${tiny ? 24 : 25}" cy="19" r="${tiny ? 2 : 3}" fill="${w}"/>`;
  }
  const mouth = sil || tiny ? '' : `<rect x="15" y="24" width="10" height="2.5" rx="1" fill="${w}" opacity=".8"/>`;
  const ears = tiny ? `<rect x="7" y="17" width="3" height="6" rx="1.5" fill="${c}"/><rect x="30" y="17" width="3" height="6" rx="1.5" fill="${c}"/>` : `<rect x="3" y="15" width="4" height="9" rx="2" fill="${c}"/><rect x="33" y="15" width="4" height="9" rx="2" fill="${c}"/>`;
  return `<svg class="robo-svg" viewBox="0 0 40 34" aria-hidden="true" focusable="false">${top}${ears}${body}${eyes}${mouth}</svg>`;
}
