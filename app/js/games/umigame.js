// ウミガメのスープ。部屋の1人が出題者になり、ほかの人は順番に「はい・いいえ」で答えられる質問をして、話の真相を当てる。
// 自分の番には「質問」「解答」「パス」のどれか1つ。出題者は質問に「はい・部分的にはい・いいえ・関係ありません」で答え、解答の正誤を決める。
// 外しても続けられ、いちばん先に当てた人の勝ち。出題者は「答えを明かして終わる」こともできる。
// 出題者は対局ごとに交代（これまで出題者をした回数がいちばん少ない人。同じ顔ぶれで続けたときに引き継ぐ）。
// CPU は回答者には入れない（質問ができないため）。部屋を出た人の番は自動でパス、出題者が出たら答えを明かして終わる。
// 手: { p, t: 'pick', idx } / { p, t: 'custom', q, a } / { p, t: 'ask' | 'guess', text } / { p, t: 'pass' }
//     / { p, t: 'reply', r: 'yes' | 'no' | 'na' | 'part'（部分的にはい。詳細設定があるときだけ） } / { p, t: 'judge', ok } / { p, t: 'reveal' }
//     / { p, t: 'hand', to }（問題を選ぶ前に、出題者をほかの人に代わる） / { p, t: 'fix', i, r }（出題者が前の答えを直す）
//
// 2026-10-26 本人の依頼で足したもの（作りは Claude の判断）:
//   詳細設定「出題者」（setter）: 人（順番に交代。最初）／CPU。CPU にすると CPU が1人だけ入って出題者になる（fixedCpus。main.js の lineup）。
//     CPU の席は init の cpus（main.js が渡す）で知る。CPU の出題者は CPU_KEYS（umigame-data.js）のある問題からくじで選び、
//     質問には言葉の手がかりで答え、解答も手がかりの言葉の組で正誤を決める（cpuReply・cpuJudge）。CPU が出題者のときは、回答者も自分の番に「降参して答えを見る」ができる。
//   出題者を選ぶ: 問題を選ぶ前に、出題者が「出題者を代わる」でほかの人（CPU の席は除く）に渡せる（hand）。代わった人が問題を選ぶ。
//   答えを直す: 出題者は、やりとりの欄の質問の答え（はい・いいえ・関係ありません・部分的にはい）をあとから直せる（fix。直した印 fixed を付ける）。
//   考えた時間: 各人の札に、いまの番の人が考えている秒数と、これまでの合計を出す。手の一覧に時刻は入れられないので、
//     各端末が局面の変わった時刻で数える（再読み込みすると0から。端末ごとに少しずれる）。
//   部分的にはい: 最初を「あり」にした。
// 2026-11-03 本人の依頼: CPU が出題者のとき、回答者が「答えを見る」を押したら、ほかの回答者に「答えを見ますか？」と聞き、全員が「はい」なら答えを出す。
//   Claude の判断: 聞いている間は s.giveup = { by: 押した人, yes: [はいと言った人] }（使うまで局面に持たない。前と同じ形のまま）。だれかが「いいえ（まだ考える）」なら取り下げ、
//   s.seeNo にその人を入れて「○○がまだ考えたいので続けます」と出す（次の質問・解答・パスで消す）。押した人は取り下げられる。聞いている間は質問・解答・パスはできない。
//   ほかの回答者がいない（1人で遊んでいる）ときは今までどおりすぐ答えを出す。部屋を出た人の席は CPU が「はい」と答える。みんなが同時に押すので concurrent（main.js がホストで手を足し直す）。
//   手: { p, t: 'see', ok }（ok = はい／いいえ。押した人の ok: false は取り下げ）

import { esc, askSure, tapUp } from './util.js';
import { since, kana, renameEls } from './party.js';
import { shown, isBad } from '../filter.js';
import { PUZZLES, CPU_KEYS, SPELL } from './umigame-data.js';

// 詳細設定「質問の数」（2026-10-06 本人の決定。最初は「決めない」＝今までどおり）: 20回・30回にすると、全員で合わせてその回数まで質問できる
//   （数えるのは出題者が答えた質問だけ。解答・パスは数えない）。使い切ったら、回答者が1人1回ずつ順に最後の解答（パスも可）をして、
//   だれも当てられなければ出題者の勝ち（Claude の判断。案では「使い切ったら出題者の勝ち」だったが、最後の質問をした人以外が解答できないまま終わらないように）。
const LIMITS = [[0, '決めない'], [20, '20回'], [30, '30回']];
// 詳細設定「制限時間」（2026-10-22。27回目の案）: 5分・10分にすると、問題が決まってからその時間がたったら、質問を使い切ったときと同じく
//   回答者が1人1回ずつ最後の解答をして、だれも当てられなければ出題者の勝ち（Claude の判断。質問の数と同じ終わり方にそろえた）。
//   時間はホストの端末で計り、{ p: -1, t: 'timeup' } を足す（main.js の scheduleReferee）。返事待ちの質問・解答があれば、それを片付けてから最後の解答に入る。
//   ホストが再読み込みすると、その時から計り直しになる。画面の残り時間は各端末で問題が出た時から数える（少しずれる）。質問の数と一緒に使え、先に来た方で最後の解答に入る。
const TIMES = [[0, '決めない'], [300, '5分'], [600, '10分']];
const MAX_TEXT = 120;
const MAX_PUZZLE = 300;
export const REPLY = { yes: 'はい', no: 'いいえ', na: '関係ありません', part: '部分的にはい' };
// 詳細設定「部分的にはい」（2026-10-07 本人の決定。21回目の案。2026-10-26 から最初は あり）: 出題者の答えに「部分的にはい」（質問の一部は合っている）を足す。
//   Claude の判断: ボタンは「はい」と「いいえ」の間に置く。ありのときだけ局面に partial: true を持つ（なしでは part の答えは反則）。

// CPU の出題者が使える問題（手がかりのあるもの）の番号
const CPU_PICKS = PUZZLES.map((x, i) => (CPU_KEYS[x.title] ? i : -1)).filter((i) => i >= 0);
// ひらがなだけの書き方も手がかりの書き方（漢字）にそろえる。「危ない」「少ない」の「ない」は打ち消しと見ないように外す
const norm = (text) => SPELL.reduce((t, [re, to]) => t.replace(re, to), kana(text)).replace(/(危|少|すく|もったい)な(?=い|かっ|くて)/g, '$1');
const hit = (text, w) => (w instanceof RegExp ? w.test(text) : text.includes(kana(w)));
const has = (text, words) => (words ?? []).some((w) => hit(text, w));
// 打ち消しで終わる質問（「〜ない？」「〜ませんか？」「〜ないのですか？」）。kana() で記号と空白を消したあとの文に当てる
const NEG = /(ない|ません|ませんでした|なかった)(です)?(か|の|のか|のですか|んですか|のですね|ですね|ですよね|よね|ね|ん(だ|です)(よ|ね|よね)?|(ん|の)?でしょう?)?$/;
// 前の字を動詞・形容詞の終わりに限る（「もの」「おばあちゃん」に続く「ではない？」は本当の打ち消し）
const GUESS = /[るただいうくぐすつぬぶむな](の|ん)(では|じゃ)(ない|なかった|ありません)(です)?(か|かな|の)?$/; // 「〜のではないですか？」は打ち消しではなく「〜ですか？」と同じ
// 「〜しか…ない？」は「〜だけ？」と同じで、打ち消しではない（「しかも」「叱られ」「うれしかった」は別の言葉）
const ONLY = /しか(?![もしたらるけっくめ])[^。]{0,14}$/;
// 文のつなぎ（〜から・ので・のに・ため・けど・が・とき・て・で・ず）。手がかりの言葉と文末の打ち消しの間にあれば、打ち消しているのは後ろの文だけ
// （「電話を探していて出なかった？」「目の前にあるのに出なかった？」）。「〜ていない」「〜てくれない」の て はつなぎではない
const LINK = new RegExp('[ただなるいうくぐすつぬぶむ](から|ので|のに)|[たるの]ため|け(ど|れど)|[っいんしえけれべてめせきり][ただ]が(?![らりるっ])|(です|ます)が|[たるい](とき|時|あと|後)|ないで(?!$|[すはも])'
  + '|(て|[死読飲遊喜選休住運転並盗頼呼積踏産生包編進飛叫学望恨混済沈浮噛痛悩結しのよ]んで)(?!$|[いはきくみもあおなま]$|い(?!つも|え|わ)|は[いなだ]|な[いか]|き[たてま]|く[るれだ]|来(?!ら?れ)|しま|お[いかきくけらり]|あ[るっりげ]|み[るたなてよ]|も([いよかだら大問])|ま[すし]|ほし|欲し|[るたてんら]|関係|本当|必要|重要|大事)'
  + '|(病気|喪失|障害|忘れ|違い|仕事|電話|携帯|すまほ|料理|ばかり|いっぱい|嫌い?|いや|好き|せい|そう|ぎー)で(?!$|は|も(?!う)|す|き|あ|な)'
  + '|[かがさたなばまらわきぎじびみりえけげせてねべめれ来出見寝着得]ず(?![っいくそれらつか])', 'g');
// つなぎがあっても、前まで打ち消している文末（「〜わけではない？」「〜したことはない？」「〜からではない？」「〜したのではないですよね？」）
const WHOLE = /((わけ|こと|[るただいうくぐすつぬぶむな](の|ん))(では|じゃ|は|が|も)?|(から|ため|せい)(なの)?(では|じゃ))(あり)?$/;
// 違う言葉（nay・ng・no）のすぐあとの打ち消し（「〜ではない」「〜したのではなく」「前に会ったことのない人」）。「なくなった」「なくした」は打ち消しではない
const NOT_NAY = /^([^。]{0,3}(では|じゃ)(な|あり)|[^。]{0,12}((わけ|こと|もの)(では|じゃ)(な|あり)|(の|ん)(では|じゃ)なく)|(った|って)?い?(こと)?(が|は|も|の)?(な(い|か|く(?!な|し|さ))|ありませ))/;
// 文の途中の「〜がない」は、それが無いことを理由にした別の推理で、打ち消しではない（「席がなかったから起こした？」「お金がなくて食べられなかった？」）
// 「〜ないように」（そうならないように）・「〜ではないかと」（そうかもしれない）・「〜だと気づかなかった」（気づかなかっただけで、起きてはいる）も同じ
const LACK = /^((が|も)い?(な(い|かった|く(て|なっ|なる))|ありませ)(?!(の?(です|ん))?(か|よね|ね)?$)|[^。]{0,4}ないように|[^。]{0,2}(では|じゃ)(ない|ありません)か(?!ら|な?$)|[^。]{0,6}(気づ|気付|知ら|分から))/;
const LACKED = /たら|(が|も)い?(な(い|かった)(です)?(から|ので|のに|けれ?ど|が)|なくて)$/; // つなぎの前の「〜がないから」（「双子の妹がいないから2回祝った？」）と「〜たら ◯◯なくて」
const UNAWARE = /(気づ|気付|知ら|分から)(か|いて|いてい)?$/; // 文末の「〜に気づいていなかった？」「〜だと知らなかった？」は、起きたことの打ち消しではない（「損をしたことに気づいていなかった？」）
// 「〜て・で・ために ◯◯ていない？」は、理由や様子の方を打ち消している（「医者は怒って言っていない？」）。ただし、真相でも起きていない動きは別（「電話を探していて出ていない？」）
const TRUE_NEG = /(出(てい|られ)?|受け取(ら|れ|ってい)|もら(わ|え|ってい)|食べ(てい|られ)?|怒(ら|られ|ってい)|困(ら|ってい)|入れ(てい)?|入ら|始め(られ)?|行(か|け)|覚えて(い)?|分から|知ら|見つから|来|でき|開け?られ|開か|起き(られ)?|会え|会わ|会ってい|慣れてい|見つかってい|持ってい|開いてい|閉まってい|聞こえてい|見えてい)$/;
// つなぎで終わる文の中の打ち消し（「嘘をついていないから間違っていない？」の「嘘」は打ち消されている。「見られたくないから」は、見られることの打ち消しではない）
const OFF_LINK = /(^|[^く])((な(い|かった)|ません(でした)?)(です)?(から|ので|のに|けれ?ど|が)|なくて|ず)$/;
// text の中で、言葉 w が最後に当たった所の終わり（無ければ -1）
const lastEnd = (text, w) => {
  const re = new RegExp(w instanceof RegExp ? w.source : kana(w), 'g');
  let at = -1;
  for (let m = re.exec(text); m; m = re.exec(text)) { at = Math.max(at, m.index + m[0].length); re.lastIndex = m.index + 1; }
  return at;
};
// 質問への CPU の答え。真相と逆の言い切り（nay）があれば「いいえ」。無ければ、sure か yes の言葉があれば「はい」、ng（よくある別の推理）か no の言葉があれば「いいえ」、両方あれば「部分的にはい」。
// 打ち消しは、掛かっている言葉の答えだけを裏返す: 違う言葉（nay・ng・no）は、すぐあとか文末で打ち消していれば「はい」（「記憶を失っていない？」「本物の家ではないから怒られなかった？」）、
//   合っている言葉（sure・yes）は、文末の打ち消しが掛かっていれば「いいえ」。言葉のほうが打ち消しまで含む（「入れな（い）」「覚えていな（い）」など）ときは、そのまま
export function cpuReply(puzzle, text, partial) {
  const k = CPU_KEYS[puzzle.title];
  if (!k) return 'na';
  const t = norm(text).replace(/かもしれ(な(い|かった)|ません(でした)?)/g, 'かも'); // 「〜かもしれない？」も打ち消しではない
  let neg = GUESS.test(t) ? null : NEG.exec(t);
  if (neg && ONLY.test(t.slice(0, neg.index))) neg = null;
  const head = neg ? t.slice(0, neg.index) : t;
  const how = !!neg && /[てで]い?$/.test(head) && !TRUE_NEG.test(head); // て・で・ために の前（理由や様子）まで打ち消しているか
  const links = neg && WHOLE.test(head) ? [] : [...head.matchAll(LINK)].filter((m) => !how || !/(て|[^の]で|ため)$/.test(m[0])).map((m) => m.index + m[0].length);
  const denied = (end) => !!neg && end >= 0 && end <= neg.index && !links.some((at) => at >= end); // 文末の打ち消しが、end で終わる言葉に掛かっているか
  const part = (end) => { const x = head.slice(end, links.find((at) => at >= end) ?? end); return OFF_LINK.test(x) && !LACKED.test(x); }; // つなぎまでの間で打ち消しているか
  const unsaid = (end) => denied(end) && !UNAWARE.test(head.slice(end));
  const off = (end) => end >= 0 && (unsaid(end) || !(LACK.test(t.slice(end)) || (/[がも]/.test(t[end - 1]) && LACK.test(t.slice(end - 1))))) && (NOT_NAY.test(t.slice(end)) || unsaid(end) || part(end)); // 違う言葉を打ち消しているか
  const nay = (k.nay ?? []).map((w) => (w instanceof RegExp ? w.exec(t) : t.includes(w) && { 0: w, index: t.indexOf(w) })).filter(Boolean).map((m) => m.index + m[0].length);
  if (nay.length) return nay.every(off) ? 'yes' : 'no';
  const sure = has(t, k.sure);
  const bad = !sure && has(t, k.ng);
  const yes = sure || has(t, k.yes);
  const no = bad || (!sure && has(t, k.no));
  if (!yes && !no) return 'na';
  // その組だけを見て「はい」か。合っている言葉は1つでも打ち消されていれば「いいえ」、違う言葉は全部打ち消されていれば「はい」
  const found = (...sets) => sets.flatMap((x) => x ?? []).filter((w) => hit(t, w)), yw = found(k.sure, k.yes);
  const y = yes && (yw.some((w) => !hit(head, w)) || !yw.some((w) => denied(lastEnd(head, w))));
  const n = no && found(k.ng, k.no).every((w) => off(lastEnd(head, w)));
  if (yes && no && y !== n && partial) return 'part';
  return (yes && !bad ? y : n) ? 'yes' : 'no'; // 「部分的にはい」が無いとき、別の推理の言葉もあれば、そちらで決める
}
// 文末の「〜かな」「〜なんじゃない？」「〜だと思う」「〜とか」は落としてから正誤を見る（「本物じゃない」のような本当の打ち消しは残す）
const TAIL = /((なの|なん)?(じゃない|じゃね|じゃん|ではない|では)(か|の|かな)?|(なの|なん|の)?(かな[あぁー]?|かも(しれない|しれません|ね)?)|なんだ(と思(う|います)|よ|ね|よね)?|(だ)?と思(う|います)|(な)?気がする|だよ?ね?|とか|(なの|なん)?でしょう?か?|だろう?|(なの|なん)?です(か|ね|よね?)?|(という|って)(こと|意味)|なの|っぽい|の?はず|(に|で)(間)?違いない)$/;
// 「〜たんじゃない」の「ん・の」は、動詞・形容詞の終わりに続くときだけ落とす（「おばあちゃん」「レストラン」の「ん」は残す）
const TAIL_N = /([るたいうくぐすつぬぶむ])(の|ん)(じゃない|じゃね|じゃん|ではない|では|だ|です)(か|の|かな|よ|ね|よね|と思う|と思います)?$/;
const REAL = /((本物|本当|現実|実際).{0,8}|お金|同じ(人|男))(じゃない|じゃね)(か|の|かな)?$/;
const PLAY = /(げーむ|おもちゃ|遊び|すごろく|ものぽりー)の(中の)?お金(じゃない|じゃね)(か|の|かな)?$/; // 「ゲームのお金じゃない？」は打ち消しではなく推理
const trimTail = (t) => {
  for (let i = 0; i < 3 && (!REAL.test(t) || PLAY.test(t)); i++) { const u = TAIL_N.test(t) ? t.replace(TAIL_N, '$1') : t.replace(TAIL, ''); if (u === t || !u) break; t = u; }
  return t;
};
// 解答では、当たった言葉のすぐあとに打ち消しが続く所（「訓練ではなく」「祖母じゃなかった」）は数えない
const DENY = /^(用|向け)?(の[^がをにもとで]{1,3}|とか|など|(た|だった)?(な?わけ|の)|なん(か|て)?)?(では|じゃ)(な(い|か|く)|ありません)|^(なん(か|て)|は|も|が)?(な(い|かっ|くて)|ありません)/;
const told = (text, words) => (words ?? []).some((w) => {
  const re = new RegExp(w instanceof RegExp ? w.source : kana(w), 'g');
  for (let m = re.exec(text); m; m = re.exec(text)) { if (!DENY.test(text.slice(m.index + m[0].length))) return true; re.lastIndex = m.index + 1; }
  return false;
});
// 解答の正誤。核心を打ち消していれば（not）不正解。核心を言い切っていれば（sure）、別の推理の言葉（ng）が混ざっていても正解。
// そうでなければ、ng があれば不正解、核心の言葉（core）があるか手がかりの言葉の組（need）が全部入っていれば正解
export function cpuJudge(puzzle, text) {
  const k = CPU_KEYS[puzzle.title];
  if (!k) return false;
  const full = norm(text), t = trimTail(full);
  if (has(t, k.not)) return false;
  if (told(t, k.sure) || told(full, k.sure)) return true; // 「けがをしたかも」のように、落とす文末まで見て決まる形もある
  if (has(t, k.ng)) return false;
  return told(t, k.core) || k.need.every((x) => told(t, x));
}

const okText = (t, max) => typeof t === 'string' && t.trim().length > 0 && t.length <= max;

function nextAsker(s, from) {
  let p = from;
  do { p = (p + 1) % s.n; } while (p === s.setter);
  return p;
}

const clone = (s) => ({ ...s, log: s.log.slice() });
const answerers = (s) => Array.from({ length: s.n }, (_, p) => p).filter((p) => p !== s.setter); // 回答者（出題者のほかの全員）
const cpuSetter = (s) => !!s.cpus?.includes(s.setter);
const timeKey = (s) => `umigame:${s.seed}:time`;

// 質問を使い切ったか時間切れなら、最後の解答に入る（回答者が1人1回ずつ）
function startFinal(s) {
  if (s.final === null && ((s.limit && s.asked >= s.limit) || s.timeUp)) s.final = s.n - 1;
}

// 最後の解答の番を1つ使う。全員使い終わったら出題者の勝ちで終わり（終わったら true）
function finalStep(s) {
  if (s.final === null) return false;
  s.final -= 1;
  if (s.final > 0) return false;
  s.phase = 'end';
  s.winner = s.setter;
  return true;
}

/* ---------- 画面 ---------- */

// 文字を打っている途中に描き直しが来ても、入力欄は作り直さない（作り直すとスマホのキーボードが閉じる）
let ui = null; // { mount, wrap, top, act, actKey }
// 1秒ごとに書き換え、画面から外れたら自分だけを止める（ui.clockTick などを見て止めると、前の局の予約が次の局の予約を止めてしまう）
const everySec = (alive, draw) => { const t = setInterval(() => { if (alive()) draw(); else clearInterval(t); }, 1000); return t; };
let draft = { ask: '', q: '', a: '' }; // 打ちかけの文字
let pickIdx = 0;

function button(text, cls, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn ' + cls;
  b.textContent = text;
  tapUp(b, onClick); // 押している間にほかの人の質問・返事が届くと作り直される
  return b;
}

function textArea(key, placeholder, max, rows = 2) {
  const t = document.createElement('textarea');
  t.className = 'um-input';
  t.rows = rows;
  t.maxLength = max;
  t.placeholder = placeholder;
  t.dataset.k = key;
  t.value = draft[key];
  t.oninput = () => { draft[key] = t.value; };
  return t;
}

export default {
  id: 'umigame',
  name: 'ウミガメのスープ',
  icon: '🐢',
  desc: '出題者に「はい・いいえ」で答えられる質問を順番にして、ふしぎな話の真相を先に当てる',
  ready: true,
  multi: true,
  noCpu: true,
  fixedCpus: (rules) => (rules.setter === 'cpu' ? 1 : 0), // CPU の出題者だけ入る（main.js の lineup）
  minPlayers: 2,
  maxPlayers: 10,
  settings: [
    { key: 'setter', label: '出題者', desc: 'CPU にすると、CPU が問題を出して質問に答えます（言葉の手がかりで答える簡単な CPU。手がかりを用意した14問から出します）', def: 'human', choices: [['human', '人（順番に交代）'], ['cpu', 'CPU']] },
    { key: 'partial', label: '部分的にはい', desc: '出題者の答えに「部分的にはい」（質問の一部は合っている）を足す。話が進みやすくなる', def: true },
    { key: 'limit', label: '質問の数', desc: '全員で合わせて何回まで質問できるか。使い切ったら1人1回ずつ最後の解答をして、だれも当てられなければ出題者の勝ち', def: 0, choices: LIMITS },
    { key: 'time', label: '制限時間', desc: '問題が出てからこの時間がたったら、1人1回ずつ最後の解答をして、だれも当てられなければ出題者の勝ち', def: 0, choices: TIMES },
  ],

  init(n, seed, { prev = null, rules = {}, cpus = [] } = {}) {
    const limit = LIMITS.some(([v]) => v && v === rules.limit) ? rules.limit : 0;
    const counts = Array.isArray(prev) && prev.length === n ? prev.slice() : Array(n).fill(0);
    const cpuSeats = Array.isArray(cpus) ? cpus.filter((i) => Number.isInteger(i) && i >= 0 && i < n) : [];
    const humanSeats = counts.map((_, i) => i).filter((i) => !cpuSeats.includes(i));
    const low = Math.min(...humanSeats.map((i) => counts[i]));
    // CPU の出題者（詳細設定）なら CPU の席。ふつうは出題者をした回数がいちばん少ない人（CPU の席は除く）
    const setter = rules.setter === 'cpu' && cpuSeats.length ? cpuSeats[0] : humanSeats.find((i) => counts[i] === low) ?? 0;
    // limit = 質問できる回数（0 は決めない）・asked = 答えた質問の数・final = 最後の解答の残りの番の数（使い切るまでは null）
    const s = { n, seed, counts, setter, limit, asked: 0, final: null, phase: 'pick', puzzle: null, turn: nextAsker({ n, setter }, setter), pending: null, log: [], winner: null, step: 0 };
    if (rules.partial) s.partial = true; // なしのときは局面に何も足さない
    if (cpuSeats.length) s.cpus = cpuSeats; // CPU の席（いるときだけ）
    if (TIMES.some(([v]) => v && v === rules.time)) { s.time = rules.time; s.timeUp = false; } // 制限時間（決めないなら足さない）
    return s;
  },

  // 制限時間: 問題が決まってから time 秒で時間切れ（最後の解答に入ったあとは計らない）
  referee(s) {
    if (!s.time || s.timeUp || s.final !== null || s.phase === 'pick' || s.phase === 'end') return null;
    return { key: 'time', ms: s.time * 1000, move: { t: 'timeup' } };
  },

  turn(s) {
    if (s.phase === 'ask') return s.turn;
    if (s.phase === 'pick' || s.phase === 'reply') return s.setter;
    return null;
  },
  canAct(s, p) {
    if (s.phase === 'end') return false;
    // CPU の出題者は、質問を待っている間は何もしない（main.js が何度も CPU を呼ばないように）
    if (p === s.setter) return s.phase !== 'ask' || !cpuSetter(s);
    if (s.giveup && s.phase === 'ask') return p === s.giveup.by || !s.giveup.yes.includes(p); // 答えを見るか聞いている間は、まだ答えていない回答者も押せる
    return s.phase === 'ask' && p === s.turn;
  },
  concurrent(s) { return !!s.giveup; },
  result(s) { return s.phase === 'end' ? { winner: s.winner, setterWon: s.winner !== null && s.winner === s.setter, ...(s.seen ? { seen: true } : {}) } : null; },
  // 効果音（sound.js の名前）。a = 前の局面、b = 今の局面、m = 打たれた手、me = 自分の番号
  sound(a, b, m) { return m.t === 'pick' || m.t === 'custom' ? 'question' : m.t === 'judge' && !m.ok ? 'wrong' : 'pop'; },
  resultText(res, me, pn) {
    if (res.winner === null) return res.seen ? '答えを見ました（だれも当てられませんでした）' : '出題者が答えを明かしました';
    if (res.setterWon) return res.winner === me ? 'だれも当てられなかった。出題者のあなたの勝ち！🎉' : `だれも当てられなかった。出題者の${pn(res.winner)}の勝ち！`;
    return res.winner === me ? 'あなたが真相を当てた！🎉' : `${pn(res.winner)}が真相を当てた！`;
  },
  carry(s, p) { return s.counts[p] + (p === s.setter ? 1 : 0); },

  apply(s0, m) {
    if (m?.p === -1) {
      if (m.t !== 'timeup' || !s0.time || s0.timeUp || s0.final !== null || s0.phase === 'pick' || s0.phase === 'end') return null;
      const s = clone(s0);
      s.step += 1;
      s.timeUp = true;
      if (s.phase === 'ask') startFinal(s); // 返事待ちなら、返事のあとで最後の解答に入る
      return s;
    }
    if (!m || !this.canAct(s0, m.p)) return null;
    const isSetter = m.p === s0.setter;
    const s = clone(s0);
    s.step += 1;
    switch (m.t) {
      case 'hand': // 問題を選ぶ前に出題者を代わる（CPU の席には渡さない）
        if (!isSetter || s.phase !== 'pick' || !Number.isInteger(m.to) || m.to < 0 || m.to >= s.n || m.to === s.setter || s.cpus?.includes(m.to)) return null;
        s.setter = m.to;
        s.turn = nextAsker(s, s.setter);
        return s;
      case 'fix': { // 出題者が前の答えを直す
        const e = s.log[m.i];
        if (!isSetter || !Number.isInteger(m.i) || !e || e.kind !== 'ask' || !Object.hasOwn(REPLY, m.r) || (m.r === 'part' && !s.partial) || e.r === m.r) return null;
        s.log[m.i] = { ...e, r: m.r, fixed: true };
        return s;
      }
      case 'pick':
        if (!isSetter || s.phase !== 'pick' || !PUZZLES[m.idx] || !Number.isInteger(m.idx)) return null;
        s.puzzle = { ...PUZZLES[m.idx] };
        s.phase = 'ask';
        return s;
      case 'custom':
        if (!isSetter || s.phase !== 'pick' || !okText(m.q, MAX_PUZZLE) || !okText(m.a, MAX_PUZZLE)) return null;
        s.puzzle = { title: '出題者の問題', q: m.q.trim(), a: m.a.trim() };
        s.phase = 'ask';
        return s;
      case 'ask':
      case 'guess':
        if (s.phase !== 'ask' || m.p !== s.turn || s.giveup || !okText(m.text, MAX_TEXT)) return null;
        if (m.t === 'ask' && s.final !== null) return null; // 質問を使い切った
        if (s.seeNo != null) s.seeNo = null;
        s.pending = { p: m.p, kind: m.t, text: m.text.trim() };
        s.phase = 'reply';
        return s;
      case 'pass':
        if (s.phase !== 'ask' || m.p !== s.turn || s.giveup) return null;
        if (s.seeNo != null) s.seeNo = null;
        s.log.push({ p: m.p, kind: 'pass' });
        if (finalStep(s)) return s;
        s.turn = nextAsker(s, s.turn);
        return s;
      case 'reply':
        if (!isSetter || s.phase !== 'reply' || s.pending.kind !== 'ask' || !Object.hasOwn(REPLY, m.r) || (m.r === 'part' && !s.partial)) return null;
        s.log.push({ ...s.pending, r: m.r });
        s.pending = null;
        s.phase = 'ask';
        s.turn = nextAsker(s, s.turn);
        s.asked += 1;
        startFinal(s); // 使い切った・時間切れ: 回答者が1人1回ずつ最後の解答
        return s;
      case 'judge':
        if (!isSetter || s.phase !== 'reply' || s.pending.kind !== 'guess' || typeof m.ok !== 'boolean') return null;
        s.log.push({ ...s.pending, ok: m.ok });
        s.pending = null;
        if (m.ok) { s.phase = 'end'; s.winner = s.log[s.log.length - 1].p; return s; }
        s.phase = 'ask';
        if (finalStep(s)) return s;
        startFinal(s); // 解答を待っている間に時間切れになっていた
        s.turn = nextAsker(s, s.turn);
        return s;
      case 'reveal': // CPU が出題者のときは、回答者も自分の番に降参できる
        if (!isSetter && !(cpuSetter(s) && s.phase === 'ask' && m.p === s.turn && !s.giveup)) return null;
        if (!isSetter && answerers(s).length > 1) { s.giveup = { by: m.p, yes: [m.p] }; s.seeNo = null; return s; } // ほかの回答者にも聞く
        s.phase = 'end';
        s.winner = null;
        if (!isSetter) s.seen = true; // 回答者が答えを見た（結果の文を変える）
        return s;
      case 'see': { // 答えを見るか、ほかの回答者の返事（押した人の ok: false は取り下げ）
        const g = s.giveup;
        if (!g || s.phase !== 'ask' || isSetter || typeof m.ok !== 'boolean') return null;
        if (m.p === g.by ? m.ok : g.yes.includes(m.p)) return null;
        if (!m.ok) { s.giveup = null; s.seeNo = m.p === g.by ? null : m.p; return s; }
        const yes = [...g.yes, m.p];
        if (answerers(s).every((p) => yes.includes(p))) { s.giveup = null; s.phase = 'end'; s.winner = null; s.seen = true; return s; }
        s.giveup = { by: g.by, yes };
        return s;
      }
      default:
        return null;
    }
  },

  // CPU の出題者（詳細設定）は問題を選び、質問と解答に手がかりで答える。それ以外（部屋を出た人の席・CPU の回答者）は今までどおり
  cpuDelay(s) { return cpuSetter(s) && s.phase === 'reply' ? 1500 : 1000; },
  cpu(s, p) {
    if (p === s.setter && cpuSetter(s)) {
      if (s.phase === 'pick') return { t: 'pick', idx: CPU_PICKS[Math.floor(Math.random() * CPU_PICKS.length)] };
      if (s.phase === 'reply' && s.pending.kind === 'ask') return { t: 'reply', r: cpuReply(s.puzzle, s.pending.text, !!s.partial) };
      if (s.phase === 'reply') return { t: 'judge', ok: cpuJudge(s.puzzle, s.pending.text) };
      return null;
    }
    if (s.giveup) return s.giveup.yes.includes(p) ? null : { t: 'see', ok: true }; // 部屋を出た人の席は「はい」
    return p === s.setter ? { t: 'reveal' } : { t: 'pass' };
  },

  render(root, s, o) {
    const me = o.me >= 0 ? o.me : null;
    const nameP = (p) => (p === me && !o.watching ? 'あなた' : o.names[p]);
    const isSetter = me === s.setter;
    const setting = isSetter && !o.watching; // 自分が出題者（観戦で出題者の画面を見ている人には、答えだけ見せて押す物は出さない）

    if (!(ui?.mount === s.seed && root.contains(ui.wrap))) {
      root.innerHTML = '';
      root.className = 'board um';
      const wrap = document.createElement('div');
      wrap.className = 'um-wrap';
      const top = document.createElement('div');
      const act = document.createElement('div');
      act.className = 'um-act';
      wrap.append(top, act);
      root.append(wrap);
      ui = { mount: s.seed, wrap, top, act, actKey: null };
      draft = { ask: '', q: '', a: '' };
    }

    // 考えた時間: 局面が変わったら、それまで番だった人の合計に足す（各端末の時計で数える）
    const turnNow = this.turn(s);
    if (!ui.clock || ui.clock.seed !== s.seed) ui.clock = { seed: s.seed, step: s.step, p: turnNow, at: performance.now(), sum: Array(s.n).fill(0) };
    if (ui.clock.step !== s.step) {
      const now = performance.now();
      if (ui.clock.p !== null && ui.clock.p !== undefined) ui.clock.sum[ui.clock.p] += now - ui.clock.at;
      ui.clock = { ...ui.clock, step: s.step, p: turnNow, at: now };
    }
    const clockText = (p) => {
      const cur = s.phase !== 'end' && ui.clock.p === p ? performance.now() - ui.clock.at : 0;
      const fmt = (ms) => { const t = Math.floor(ms / 1000); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
      return cur ? `⏱ ${fmt(cur)}（計 ${fmt(ui.clock.sum[p] + cur)}）` : `⏱ 計 ${fmt(ui.clock.sum[p])}`;
    };

    /* 上の部分（参加者・問題・やりとり）は毎回描き直す */
    const top = document.createElement('div');
    const chips = document.createElement('div');
    chips.className = 'cc-opps';
    for (let p = 0; p < s.n; p++) {
      const chip = document.createElement('div');
      chip.className = 'cc-opp' + (this.turn(s) === p ? ' turn' : '') + (s.winner === p ? ' won' : '');
      const name = document.createElement('div');
      name.className = 'cc-opp-name';
      name.textContent = nameP(p);
      chip.append(name);
      const role = document.createElement('div');
      role.className = 'pt-extra';
      role.textContent = p === s.setter ? '出題者' : '回答者';
      chip.append(role);
      const clock = document.createElement('div');
      clock.className = 'pt-extra um-clock';
      clock.dataset.p = p;
      clock.textContent = clockText(p);
      chip.append(clock);
      if (o.away[p] || (o.sub?.[p])) {
        const t = document.createElement('span');
        t.className = 'cc-tag away';
        t.textContent = o.away[p] ? '応答なし' : '部屋を出ました';
        chip.append(t);
      }
      chips.append(chip);
    }
    top.append(chips);

    if (s.puzzle) {
      const card = document.createElement('div');
      card.className = 'um-card';
      card.innerHTML = `<div class="um-label">問題</div><p class="um-q">${esc(shown(s.puzzle.q, o.hidden?.[s.setter], 'sentence'))}</p>`;
      top.append(card);
      if (isSetter || s.phase === 'end') {
        const ans = document.createElement('details');
        ans.className = 'um-answer';
        ans.open = s.phase === 'end' || !!ui.answerOpen;
        ans.ontoggle = () => { ui.answerOpen = ans.open; };
        ans.innerHTML = `<summary>${s.phase === 'end' ? '真相' : o.watching ? '答え（出題者だけに見えます）' : '答え（あなただけに見えます）'}</summary><p>${esc(shown(s.puzzle.a, o.hidden?.[s.setter], 'sentence'))}</p>`;
        top.append(ans);
      }
    }

    if (s.log.length) {
      const list = document.createElement('ol');
      list.className = 'um-log';
      for (const e of s.log) {
        const li = document.createElement('li');
        const who = `<b>${esc(nameP(e.p))}</b>`;
        if (e.kind === 'pass') li.innerHTML = `${who}: <span class="um-muted">パス</span>`;
        else if (e.kind === 'ask') {
          li.innerHTML = `${who}: ${esc(shown(e.text, o.hidden?.[e.p], 'sentence'))} <span class="um-r ${e.r}">${REPLY[e.r]}</span>${e.fixed ? ' <small class="um-muted">（直した）</small>' : ''}`;
          // 出題者（人）は答えを直せる
          if (setting && !cpuSetter(s) && s.phase !== 'end') {
            const fix = document.createElement('select');
            fix.className = 'um-fix';
            fix.title = '答えを直す';
            fix.disabled = !!o.behind; // 裏から戻って打てない間（下の lock と同じ）
            fix.innerHTML = '<option value="">直す</option>' + Object.entries(REPLY).filter(([r]) => r !== e.r && (r !== 'part' || s.partial)).map(([r, t]) => `<option value="${r}">${t}</option>`).join('');
            const i = s.log.indexOf(e);
            fix.onchange = () => { if (fix.value) o.onMove({ t: 'fix', i, r: fix.value }); };
            li.append(' ', fix);
          }
        }
        else li.innerHTML = `${who}（解答）: ${esc(shown(e.text, o.hidden?.[e.p], 'sentence'))} <span class="um-r ${e.ok ? 'yes' : 'no'}">${e.ok ? '正解！' : 'ちがいます'}</span>`;
        list.append(li);
      }
      top.append(list);
    }
    clearInterval(ui.tick);
    clearInterval(ui.clockTick);
    ui.clockTick = everySec(() => root.contains(top), () => { for (const el of top.querySelectorAll('.um-clock')) el.textContent = clockText(Number(el.dataset.p)); });
    if ((s.limit || s.time) && s.phase !== 'pick') {
      const left = document.createElement('p');
      left.className = 'um-left';
      const why = s.timeUp ? '時間切れです' : '質問を使い切りました';
      const mmss = () => {
        const sec = Math.max(0, s.time - Math.floor(since(timeKey(s)) / 1000));
        return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      };
      const text = () => {
        if (s.final !== null) return s.phase === 'end' ? why : `${why}。最後の解答（あと${s.final}人）`;
        if (s.timeUp) return s.phase === 'end' ? why : '時間切れです。この返事のあと、最後の解答に入ります';
        return [s.limit ? `残りの質問 ${s.limit - s.asked}回（全員で）` : '', s.time && s.phase !== 'end' ? `残り時間 ${mmss()}` : ''].filter(Boolean).join('・');
      };
      left.textContent = text();
      // 残り時間は1秒ごとに書き換える（描き直しが来なくても）
      if (s.time && !s.timeUp && s.final === null && s.phase !== 'end') ui.tick = everySec(() => root.contains(left), () => { left.textContent = text(); });
      top.append(left);
    }
    if (s.pending) {
      const p = document.createElement('p');
      p.className = 'um-pending';
      p.innerHTML = `<b>${esc(nameP(s.pending.p))}</b>${s.pending.kind === 'guess' ? 'の解答' : 'の質問'}: ${esc(shown(s.pending.text, o.hidden?.[s.pending.p], 'sentence'))}`;
      top.append(p);
    }
    ui.top.replaceWith(top);
    ui.top = top;

    /* 下の操作の部分は、場面が変わったときだけ作り直す */
    const live = !!(o.canMove || o.behind); // o.behind: 裏から戻って打てない間は、書きかけの欄を閉じず、ボタンと選択欄だけ押せない形にする（lock）
    const lock = () => { for (const e of ui.act.querySelectorAll('button, select')) e.disabled = !!o.behind; };
    const actKey = `${s.phase}:${s.turn}:${me}:${!!o.watching}:${live}:${s.pending?.text ?? ''}:${s.giveup ? s.giveup.yes.join('.') : '-'}:${s.seeNo ?? ''}:${s.final !== null}`;
    const handText = (p) => `${nameP(p)}に代わってもらう`;
    if (ui.actKey === actKey) { renameEls(ui.names, handText); lock(); return; }
    ui.actKey = actKey;
    ui.phase = s.phase;
    ui.names = [];
    const act = document.createElement('div');
    act.className = 'um-act';
    const note = (text) => { const p = document.createElement('p'); p.className = 'cc-log'; p.textContent = text; act.append(p); };
    const row = (...els) => { const d = document.createElement('div'); d.className = 'cc-actions um-buttons'; d.append(...els); act.append(d); };
    const sure = (text) => { if (ui.phase !== 'end') askSure(text).then((ok) => { if (ok) o.onMove({ t: 'reveal' }); }); }; // 押している間に決着していたら聞かない

    if (s.phase === 'pick') {
      if (isSetter && live) {
        note('問題を選んでください。答えはあなたにだけ見えます。');
        const sel = document.createElement('select');
        sel.className = 'um-select';
        PUZZLES.forEach((x, i) => {
          const opt = document.createElement('option');
          opt.value = String(i);
          opt.textContent = `${i + 1}. ${x.title}`;
          opt.selected = i === pickIdx;
          sel.append(opt);
        });
        const preview = document.createElement('div');
        preview.className = 'um-card';
        const show = () => {
          const x = PUZZLES[pickIdx];
          preview.innerHTML = `<div class="um-label">問題</div><p class="um-q">${esc(x.q)}</p><div class="um-label">答え</div><p class="um-a">${esc(x.a)}</p>`;
        };
        sel.onchange = () => { pickIdx = Number(sel.value); show(); };
        show();
        act.append(sel, preview);
        row(button('ほかの問題をくじで', 'secondary', () => { pickIdx = Math.floor(Math.random() * PUZZLES.length); sel.value = String(pickIdx); show(); }),
          button('この問題で始める', 'primary', () => o.onMove({ t: 'pick', idx: pickIdx })));
        const own = document.createElement('details');
        own.className = 'um-own';
        own.innerHTML = '<summary>自分で問題を書く</summary>';
        const q = textArea('q', '問題（みんなに見せる文）', MAX_PUZZLE, 3);
        const a = textArea('a', '答え（真相。あなただけに見えます）', MAX_PUZZLE, 3);
        own.append(q, a, button('この問題で始める', 'primary', () => {
          if (!q.value.trim() || !a.value.trim()) return;
          o.onMove({ t: 'custom', q: q.value, a: a.value });
        }));
        act.append(own);
        // 出題者を代わる（CPU の席には渡さない）
        const others = Array.from({ length: s.n }, (_, p) => p).filter((p) => p !== s.setter && !s.cpus?.includes(p));
        if (others.length) {
          const hand = document.createElement('select');
          hand.className = 'um-select';
          hand.innerHTML = '<option value="">出題者を代わる…</option>' + others.map((p) => `<option value="${p}">${esc(nameP(p))}に代わってもらう</option>`).join('');
          hand.onchange = () => { if (hand.value !== '') o.onMove({ t: 'hand', to: Number(hand.value) }); };
          ui.names = others.map((p, i) => [p, hand.options[i + 1]]);
          act.append(hand);
        }
      } else {
        note(`${nameP(s.setter)}が問題を選んでいます…`);
      }
    } else if (s.phase === 'ask' && s.giveup) { // 答えを見るか、みんなに聞いている
      const g = s.giveup;
      const all = answerers(s);
      const count = `（はい ${g.yes.length}/${all.length}人）`;
      if (me === g.by && !o.watching) {
        note(`みんなに「答えを見ますか？」と聞いています${count}。全員が「はい」なら答えが出ます`);
        if (live) row(button('取り下げる', 'secondary', () => o.onMove({ t: 'see', ok: false })));
      } else if (me !== null && all.includes(me) && !g.yes.includes(me) && live) {
        note(`${nameP(g.by)}が答えを見たいと言っています。答えを見ますか？${count}`);
        row(button('まだ考える', 'secondary', () => o.onMove({ t: 'see', ok: false })), button('はい、答えを見る', 'primary', () => o.onMove({ t: 'see', ok: true })));
      } else note(`${nameP(g.by)}が答えを見たいと言っています。みんなの返事を待っています${count}`);
    } else if (s.phase === 'ask') {
      if (s.seeNo != null) note(`${nameP(s.seeNo)}がまだ考えたいので、続けます`);
      if (me === s.turn && live) {
        const last = s.final !== null; // 質問を使い切った: 最後の解答だけ
        note(last ? `${s.timeUp ? '時間切れです' : '質問は使い切りました'}。最後の解答をするか、パス（あなたの番はこれが最後）` : '「はい・いいえ」で答えられる質問をするか、真相が分かったら「答えを言う」');
        const t = textArea('ask', last ? '真相を書いてください' : '例: 男は泣いていましたか？', MAX_TEXT);
        act.append(t);
        // 押している間に時間切れになると「最後の解答」の欄に替わる。替わる前の欄のボタンでは、送りもパスもしない
        const send = (kind) => () => {
          if (ui.act !== act || !t.value.trim()) return;
          if (!isBad(t.value, 'sentence')) draft.ask = ''; // 使えない言葉なら、言いかえられるように残す（お知らせは main.js が出す）
          o.onMove({ t: kind, text: t.value });
        };
        const pass = button('パス', 'secondary', () => { if (ui.act === act) o.onMove({ t: 'pass' }); });
        if (last) row(pass, button('答えを言う', 'primary', send('guess')));
        else row(pass, button('答えを言う', 'secondary', send('guess')), button('質問する', 'primary', send('ask')));
        if (cpuSetter(s)) {
          note('CPU の出題者は、質問の言葉の手がかりで答えます（短くはっきり聞くと答えやすい）');
          const ask = answerers(s).length > 1;
          row(button('降参して答えを見る', 'ghost', () => sure(ask ? '答えを見ますか？（ほかの人にも聞き、全員が「はい」なら答えが出ます）' : '降参して答えを見ますか？')));
        }
      } else {
        note(`${nameP(s.turn)}が考えています…`);
      }
      if (setting) row(button('答えを明かして終わる', 'ghost', () => sure('答えを明かして終わりますか？')));
    } else if (s.phase === 'reply') {
      if (setting) {
        if (s.pending.kind === 'ask') {
          note('質問に答えてください');
          row(button('はい', 'primary', () => o.onMove({ t: 'reply', r: 'yes' })),
            ...(s.partial ? [button('部分的にはい', 'primary', () => o.onMove({ t: 'reply', r: 'part' }))] : []),
            button('いいえ', 'primary', () => o.onMove({ t: 'reply', r: 'no' })),
            button('関係ありません', 'secondary', () => o.onMove({ t: 'reply', r: 'na' })));
        } else {
          note('解答は合っていますか？ 大事なところが合っていれば「正解」にしてください');
          row(button('ちがいます', 'secondary', () => o.onMove({ t: 'judge', ok: false })), button('正解！', 'primary', () => o.onMove({ t: 'judge', ok: true })));
        }
        row(button('答えを明かして終わる', 'ghost', () => sure('答えを明かして終わりますか？')));
      } else {
        note(`${nameP(s.setter)}の返事を待っています…`);
      }
    }
    // 真相・質問を打っている途中に作り直したとき（時間切れで最後の解答に入った など）は、前の欄を消す前に新しい欄へ移る（消してからだとキーボードが閉じる）
    const from = ui.act.contains(document.activeElement) && document.activeElement.dataset.k === 'ask' ? document.activeElement : null;
    const to = from && act.querySelector('textarea[data-k="ask"]');
    if (to) {
      ui.act.before(act);
      to.focus({ preventScroll: true });
      to.setSelectionRange(from.selectionStart, from.selectionEnd);
    }
    ui.act.remove();
    if (!to) ui.wrap.append(act);
    ui.act = act;
    lock();
  },
};
