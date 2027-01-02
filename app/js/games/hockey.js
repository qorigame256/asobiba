// エアホッケー。手の一覧で進むほかのゲームと違い、毎フレーム動くので main.js の「live」の形で動かす
// （mount(要素, 設定) で始まり、自分で描いて自分で進める。main.js は部屋・待合室・通信の取り次ぎだけ）。
//
// 決めごと（本人の判断・2026-10-03）: 何点先取かは始める前に選ぶ（最初は7点）。CPU の強さは始める前に3段階から選ぶ。
//   パソコンでは「この画面で2人で」を出さない（main.js が指で触れる端末のときだけボタンを出す）。オンラインは試作で、
//   通信の遅れ（往復の時間）を画面に出し、本人が実際に試して続けるか決める。
// 3人（本人の判断・2026-10-05）: 盤は六角形で、1辺おきの3辺がそれぞれのゴール。誰かが決めた数だけ入れられたら終わりで、
//   失点の少ない順に順位。CPU 戦とオンラインの両方（オンラインで人が足りなければ CPU。CPU はホストの端末が動かす）。
// パック2つ（本人の判断・2026-10-06）: 詳細設定（同じ画面は始める前の設定）で選ぶ。2人・3人、CPU 戦・同じ画面・オンラインの全部。
//   ゴールしても止めず、入ったパックだけ入れられた側の陣地に置き直す（もう1つは動き続ける）。
//   Claude の判断: パックどうしもぶつかる（オンラインでは、両方を同じ端末が動かしているときだけ。片方がほかの端末ならすり抜ける）。
//   最初は席0と席1の陣地に1つずつ。CPU は自分の陣地にあるパック（その中ではゴールに近い方）を追う。
// ゴールの広さ（2026-10-06 の9回目。Claude が出した案から本人が推奨どおり選んだ）: 詳細設定（同じ画面は始める前の設定）で
//   せまい・ふつう（最初。前と同じ）・ひろい。ゴールの幅（GOAL・GOAL3）に倍率（GOAL_SIZES）を掛ける。全員のゴールが同じ幅。
//   CPU の狙いのずれと守る範囲もゴールの幅に合わせる（台を作る table に幅を渡す）。
// じゃまブロック（2026-10-07 の16回目。Claude が出した案のおすすめをそのまま作った）: 詳細設定（同じ画面は始める前の設定）で なし（最初）・あり。
//   Claude の判断: 2人は真ん中の線の上に角の丸い横長のブロック、3人は真ん中に丸いブロック（大きさは BLOCK2・BLOCK3）。
//   パックは壁と同じように跳ね返り、マレットはブロックに入れない（押し出されて回り込む）。CPU はまっすぐ打つとブロックに当たるときだけ横へずらす（aimPast）。
//   ブロックは台（table）が持つので、オンラインのパックの持ち主の作りは変わらない（どの端末も同じ台で計算する）。
// マレットの大きさ（2026-10-08 の23回目。Claude が出した案から本人が推奨どおり選んだ）: 詳細設定（同じ画面は始める前の設定）で
//   小さい・ふつう（最初。前と同じ）・大きい。全員（CPU も）同じ大きさ。半径（R_M）に倍率（MALLET_SIZES）を掛け、台（table）が rm として持つ
//   （当たり・動ける範囲・ブロックからの押し出し・CPU の下がる位置・描く大きさが全部 rm を使う）。オンラインも詳細設定から作るので全員同じ。
// Claude の判断: 2人の盤は縦長（幅1・高さ1.6）。マレット（打つ道具）は自分の陣地から出られない（2人は半分、3人は中心から見た扇形）。
//   ゴールされた側から打ち始める。最初は赤（席0）から。
//
// 盤の形は「台」（table で作る。2人の長方形と3人の六角形。ゴールの幅も台が持つ）にまとめ、動かし方・同期は台の関数だけを使う。
//   台の step はゴールに入れられた席（失点した席）を返す。点数の数え方は2人（取った点）と3人（失点）で違う（addGoal）。
//
// オンラインの同期（試作）: 「パックが今ある陣地の席を動かしている端末」がパックの動きを計算してほかへ送る（持ち主）。
//   パックがほかの陣地に入ったら持ち主をその席に渡す。自分の陣地では自分の端末で当たりを計算するので、打った感触に遅れが出ない。
//   ほかの陣地にあるパックは、届いた位置から通信の遅れの分だけ先へ進めて描く。ゴールは持ち主（＝決められた側）が判定して知らせる。
//   CPU の席（と、部屋を出た人の席）はホストの端末が動かす。送る中身には、その端末が動かしている席（c）を付ける。
//   持ち主はパックごと（owners）。点数は席ごとの失点（st.lost）で合わせる: 席 c の失点を増やすのは席 c を動かす端末だけで、
//   ゴールの知らせと毎回の位置の知らせの両方に失点を付け、受け手は大きい方を取る（パック2つで別々の端末がほぼ同時に決めても片方が消えない）。
//   ep は「もう一回」の回数だけを数える（前はゴールのたびに進めていた）。

import { play } from '../sound.js';

const W = 1;
const H = 1.6;
const R_P = 0.042; // パックの半径
const R_M = 0.07; // マレットの半径（マレットの大きさが「ふつう」のとき）
// マレットの大きさ（詳細設定 mallet。2026-10-08 の23回目）。半径に掛ける倍率。全員（CPU も）同じ大きさ。
//   Claude の判断: 小さい 0.75（半径 0.0525。パックの半径 0.042 より大きい）・大きい 1.4（半径 0.098）。
//   大きいでも、まっすぐ止まって守るマレットがふつうのゴールの口をふさぎきらない（パックの中心が通れる幅 0.36 に対し、ふさぐ幅は 2×(0.098+0.042)=0.28）。
//   せまいゴールとの組み合わせでは真正面はほぼふさがるが、ななめ・壁で跳ねた球は入る（CPU どうしで決着が付くことを自動確認で見ている）
export const MALLET_SIZES = {
  small: { name: '小さい', mul: 0.75 },
  normal: { name: 'ふつう', mul: 1 },
  large: { name: '大きい', mul: 1.4 },
};
const malletKeyOf = (k) => (Object.hasOwn(MALLET_SIZES, k) ? k : 'normal');
export const GOAL = 0.36; // ゴールの幅（ゴールの広さが「ふつう」のとき）
const MAX_V = 3.4; // パックの最高速度（盤の幅 / 秒）
const MALLET_V = 7; // マレットが指を追いかける最高速度
const FRICTION = 0.3;
const E_WALL = 0.9;
const E_HIT = 0.9;
const STEP = 1 / 240;
// オンラインで位置を送る間隔。2026-11-19 に 40ms から広げた（本人の選択「送る数を上限より下げる」）: 中継サーバーは1つの接続から区切られた1秒に10通までしか配らず、
//   超えた分は大事な知らせ（ゴール・持ち主を渡す知らせ・部屋の here や state）ごと捨てる（net.js の「送る数の見張り」。実測は tools/net-rate.mjs）。
//   40ms（1秒に25通）のころも、相手に届いていたのは1秒に約10通だけだった。位置（1秒に5通）＋遅れを測る合図（ping と、その返事の pong で合わせて1秒に約1通）＋部屋の ping で、
//   どの1秒をとっても8通（net.js の QOS0_PER_WINDOW）を超えないようにする。**縮めるときは、合図と合わせた数を tools/send-rate.mjs で数え直す**。
//   2026-11-20 に 160ms から 200ms に広げた（本人の承認「推奨どおり直す」）: 1秒に60回描き替える端末では、160ms は次の描き替えの 167ms おき（1秒に6通）になり、
//   合図・ゴール・部屋の ping と重なった1秒に10通まで送って、見張りが12秒に9通捨てていた（11-19 に測った 6.8通は、描き替えが1秒に約4.5回しかないブラウザで、予備の時計の 200ms おきだった）。
//   比べるのは「>=」（「>」だと 200ms が次の描き替えの 217ms おきになる）。
const SEND_MS = 200;
// 遅れを測る合図（ping）を送る間隔。ping はほかの端末の数だけ pong が返るので、ほかの端末の数を掛けて広げる（2026-11-20。上と同じわけ。
// 4人とも人のとき、前の形では pong だけで1秒に1.5通になった）。どの端末も ping と pong を合わせて1秒に約1通で、遅れの測り直しは何人でも1秒に約0.5回。
// 2026-11-19 に 1000ms から 2000ms に広げた
const PING_MS = 2000;
// 2026-10-26 本人の声「3人だととても重い」への対策（Claude の判断。本物の中継サーバーでは測れていない）:
//   パックを1つも持っていない端末は、マレットの位置を SEND_IDLE_MS おきにしか送らない（ほかの陣地のマレットは見た目だけで、当たりには使わないため）。
//   3人では送る端末が3台になり、中継サーバーを通る数が2人の1.5倍以上になるので、まずそれを減らす。
//   ほかの端末が持っているパックの位置は、届くたびに飛び移らず、なめらかに寄せる（2026-11-03 に「差の半分ずつ寄せる」から下の OFFSET_T の形に替えた）。
const SEND_IDLE_MS = 250; // 2026-11-19 に 90ms から 200ms、11-20 に 250ms へ広げた（SEND_MS と同じわけ）
// 2026-11-23 本人の声「物凄くラグい」（4人のオンライン・往復 約300ms の録画）への対策（Claude の判断）:
//   - ほかの端末のマレットは、届いた位置へ速く動いてから次が届くまで止まっていたので、0.2〜0.25秒ごとに飛んで見えた。
//     届いた位置どうしの間を、届く間隔（の見込み。MLERP_MIN〜MLERP_MAX）をかけてまっすぐ動かす（net.mt）。そのぶん見た目は1回分遅れるが、
//     ほかの端末のマレットは当たりに使わない（見た目だけ）ので、勝ち負けには関わらない。ただしホストの CPU が狙うゴールを選ぶとき（T.cpu の mallets）は、
//     この途中の位置を見る（届いた位置より少し遅れた位置。影響はごく小さいので今のまま。2026-11-24 の Codex の点検のあと本人が推奨を承認）。
//   - 自分のマレットがパックを打ったら（この端末が2つのパックを持っているときは、パックどうしが強く当たったときも）、次の送る時刻を待たずにすぐ送る（打った向きが相手に最大 SEND_MS 早く届く）。送る数が増えすぎないよう、
//     前に送ってから HIT_GAP_MS たっていないときは待つ（打ったあとの次の送りは、いつもどおり SEND_MS あと）。
const MLERP_MIN = 120;
const MLERP_MAX = 400;
const HIT_SEND = 0.3; // これより強い当たり（打った音が鳴る強さ）のときだけすぐ送る
const HIT_GAP_MS = 150;
// 2026-11-03 本人の声「まだラグい、パックがワープする」への対策（Claude の判断。本物の中継サーバーでは測れていない）:
//   - ほかの端末から位置が届いて直すとき、計算に使う位置はすぐ直し、画面に描く位置だけを前の見た目から OFFSET_T 秒ほどでなめらかに寄せる（q.ox・q.oy）。
//     前は差の半分ずつ寄せ、0.15 より離れていたら飛び移っていた（相手が打ったパックは遅れの分だけ大きくずれるので、飛び移って見えた）。
//     0.6 より離れていたら飛び移る決まりも、2027-01-01 にやめた（本物の中継サーバーの4人（往復 約0.55秒）で測ると、1つの画面で30秒に20回ほど、台の幅の3割以上を1コマで飛んでいた）。
//   - 先取り: ほかの端末が持っているパックが、こちらの見込みの動きで自分の陣地に入ってきたら、渡す知らせを待たずに持ち主になる（net.pred）。
//     前は知らせが届くまで自分のマレットがパックをすり抜け、届いた瞬間に位置が飛んでいた。前の持ち主がまだ自分の陣地で持っていると知らせてきたら（向こうで打ち返していた）譲る。
const OFFSET_T = 0.09;
//     そのままゴールへ入るパックだけは、入るまでに追いつくように速める（onlineTick の toGoal。1秒に HURRY まで）。速める前は、相手の速い一打が入ると、決められた側の画面でパックが台の途中で消えて失点になった
//     （往復 約0.55秒で、失点16のうち11。2027-01-01）。それでも追いつかなかった分は、流し直しの通り道にだけ足す（serveAt）
//     届いたときにはもうゴールへ入っているパック（相手の前に置き直した所から、すぐ強く打たれたとき）は、追いつかせる時間が無いので、描いたパックが口から GOAL_OFF より近くへ来るまで失点にするのを待つ
//     （onlineTick の q.goal。長くて GOAL_WAIT 秒。自分の陣地の失点を決めるのは自分の端末だけなので、点は食い違わない。時間切れの間ぎわは待たない）
const GOAL_NEAR = 0.3;
const HURRY = 11;
const GOAL_OFF = 0.1;
const GOAL_WAIT = 0.2;
const PRED_MS = 1000; // 先取りのあと、前の持ち主から受け取ったと分かる知らせを待つ長さ（過ぎたら先取りは確かなものとして扱う）
// 2026-11-16 本人の報告「プレイヤーごとに球の位置が違う」「ゴールのあと、Aの画面ではBのエリアに、Bの画面ではAのエリアに球が静止して試合が進まなくなった」への対策（Claude の判断）:
//   - 原因: 先取りが確かなものになったあとも前の持ち主が持ち続けていると、2台が別々にパックを動かす（画面ごとに位置が違う）。そのまま2台が
//     ほぼ同時に自分の陣地で決められると、どちらもまず自分の陣地に置き、あとから届いた相手のゴールで相手の陣地へ置き直していた（届いた順で決めていたため）。
//     お互いに相手が持ち主だと思うので、だれもパックを動かさない。
//   - 同時のゴール（送ってきた端末が、同じパックでのほかの席の失点をまだ知らなかった）は、どの端末でも番号の小さい席の陣地に置く（mergeLost）。
//   - それでも持ち主が食い違ったまま CLASH_MS（通信の遅れが大きいときはその分のばす）続いたら、席の番号の小さい端末に合わせる（settleOwners）。
const CLASH_MS = 800;
// 2026-12-23 の点検（#58。Claude の判断。本物の中継サーバーでは測れていない）: 打ち返した直後に、相手がその前に送っていた「渡した」の知らせ（受け取ったと分かるまで送り直す）が届くと、
//   新しい受け渡しと取り違えて持ち主に戻り、パックが自分のゴールの近くへ飛んで戻っていた。パックごとに受け渡しの番号（net.ver。知らせの v）を持つ:
//   - 渡す・先取り・失点の置き直し・だれも動かしていないときの引き取りで1つ進める。自分の番号より古い知らせの持ち主と位置は使わない（said は食い違いを見るために番号ごと覚える）。
//   - 本当の持ち主は、自分より進んだ番号が届いたら、持ったままその番号に追いつく（相手の先取りが外れて番号だけ進んだとき、相手がこちらの位置を捨て続けないように）。
//   - 先取り・食い違いで譲る端末は、番号を譲る相手の番号に戻す（戻さないと、相手が追いつくまで位置を受け取れない）。
//     ただし次に進めるときは、これまでに見た・付けたいちばん大きい番号（net.top）の次にする（同じ番号を2回付けると、相手の渡し直しと同じ番号になって見分けられない）。
//   「渡した相手が受け取ったと分かる」のも番号まで見る（前の打ち合いのときの返事で、受け取ったと思わないように）。
const GOAL_PAUSE = 1.2;
const FLASH = 1.4; // ゴールのとき盤を光らせる秒数（2026-11-03 本人の依頼「点数が入ったかをわかりやすく」）

// 3人の六角形の盤（中心が原点。角は 0°・60°…の向きで、上下の辺が平ら）。
// 席 p のゴールは、外向きの向きが 90°＋120°×p の辺（席0 が下）。席 p の陣地は、中心から見てその向きの ±60° の扇形
// （両隣の壁の半分ずつを含む）。広さは2人の盤より少し広い（3人分）
export const HEX_R = 0.83; // 中心から角まで
export const HEX_A = (HEX_R * Math.sqrt(3)) / 2; // 中心から辺まで
export const GOAL3 = 0.38; // ゴールの幅（ふつうのとき。4人も同じ）
// 4人の八角形の盤（2026-11-13 本人の依頼。Claude の推奨を本人が承認）。上下左右の4辺がそれぞれのゴール、斜めの4辺が壁。席0 が下で、1 → 2 → 3 と 90°ずつ回る。
//   Claude の判断: 中心から辺まで 0.85（1人あたりの広さが3人の六角形とほぼ同じ。辺の長さ 0.70 で、ひろいゴール 0.513 でも角から 0.09 離れる）。
//   動かし方・CPU・同期・点数（失点の少ない人の勝ち）は3人と同じ関数を使う（下の shape）。じゃまブロックも3人と同じ真ん中の丸
export const OCT_A = 0.85; // 中心から辺まで
export const OCT_R = OCT_A / Math.cos(Math.PI / 8); // 中心から角まで
// ゴールの広さ（詳細設定 goal）。幅に掛ける倍率。Claude の判断: せまい 0.75・ひろい 1.35
//   （2人: 0.27・0.486。3人: 0.285・0.513 で、六角形の辺 0.83 の角から 0.16 離れる。せまいでもパック2つ分より広く、パックは通れる）
export const GOAL_SIZES = {
  narrow: { name: 'せまい', mul: 0.75 },
  normal: { name: 'ふつう', mul: 1 },
  wide: { name: 'ひろい', mul: 1.35 },
};
const goalKeyOf = (k) => (Object.hasOwn(GOAL_SIZES, k) ? k : 'normal');
const PAD = 0.03; // 縁の線を描く余白
// じゃまブロック（詳細設定 block）。線分 a〜b のまわり r の所までがブロック（角の丸い横長の形。a と b が同じなら丸）。
// Claude の判断: 2人は真ん中の線の上に、横 0.18（ふつうのゴールの幅 0.36 の半分）・縦 0.07。両側の道は 0.41 ずつで、パック（直径 0.084）が楽に通れる。
//   3人は真ん中に半径 0.07（マレットと同じ大きさ）の丸。パックの置き場所（中心から 0.3）とは重ならない。
//   どちらもゴールの広さによらず同じ大きさ（せまいゴールでも、柱やゴールの前には届かない）。
export const BLOCK2 = { ax: W / 2 - 0.055, ay: H / 2, bx: W / 2 + 0.055, by: H / 2, r: 0.035 };
export const BLOCK3 = { ax: 0, ay: 0, bx: 0, by: 0, r: 0.07 };
// ブロックの線分の上で、点 (x, y) にいちばん近い所
function nearOnBlock(b, x, y) {
  const dx = b.bx - b.ax;
  const dy = b.by - b.ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.min(1, Math.max(0, ((x - b.ax) * dx + (y - b.ay) * dy) / l2)) : 0;
  return { x: b.ax + dx * t, y: b.ay + dy * t };
}
// ブロックの線分から点までの距離（自動確認でも使う）
export const blockDist = (b, x, y) => { const c = nearOnBlock(b, x, y); return Math.hypot(x - c.x, y - c.y); };

export const CPU_LEVELS = {
  weak: { name: 'よわい', speed: 1.4, react: 0.32, err: 0.14 },
  normal: { name: 'ふつう', speed: 2.4, react: 0.16, err: 0.07 },
  strong: { name: 'つよい', speed: 3.6, react: 0.06, err: 0.025 },
};
const POINTS = [3, 5, 7, 10];
const COLORS = ['#d9643a', '#2f6fb3', '#2e9a52', '#8a4fc0']; // style.css の --p0〜--p3 と同じ
const PLAYERS = ['赤', '青', '緑', '紫'];

/* ---------- 動き（2人・長方形） ---------- */

const servePuck = (side) => ({ x: W / 2, y: side === 0 ? H * 0.72 : H * 0.28, vx: 0, vy: 0 });
const homeMallet = (p) => ({ x: W / 2, y: p === 0 ? H - 0.16 : 0.16, vx: 0, vy: 0 });

// rm = マレットの半径（マレットの大きさで変わる）
export function clampMallet(p, x, y, rm = R_M) {
  return {
    x: Math.min(W - rm, Math.max(rm, x)),
    y: p === 0 ? Math.min(H - rm, Math.max(H / 2 + rm, y)) : Math.min(H / 2 - rm, Math.max(rm, y)),
  };
}

// keep（じゃまブロックがあるときだけ）: 動いた先がブロックに入っていたら押し出す（ブロックを回り込んで動く）
export function moveMallet(m, p, target, maxV, dt, clamp = clampMallet, keep = null) {
  const t = clamp(p, target.x, target.y);
  const dx = t.x - m.x;
  const dy = t.y - m.y;
  const d = Math.hypot(dx, dy);
  const step = Math.min(d, maxV * dt);
  let nx = d > 0 ? m.x + (dx / d) * step : m.x;
  let ny = d > 0 ? m.y + (dy / d) * step : m.y;
  if (keep) ({ x: nx, y: ny } = keep(p, nx, ny));
  m.vx = (nx - m.x) / dt;
  m.vy = (ny - m.y) / dt;
  m.x = nx;
  m.y = ny;
}

// 当たったときの近づく速さを返す（重なっていない・離れていくときは 0）。効果音の大きさに使う
function bounceCircle(puck, cx, cy, rad, vx = 0, vy = 0, e = E_HIT) {
  const dx = puck.x - cx;
  const dy = puck.y - cy;
  const d = Math.hypot(dx, dy);
  if (d >= rad || d === 0) return 0;
  const nx = dx / d;
  const ny = dy / d;
  puck.x = cx + nx * rad;
  puck.y = cy + ny * rad;
  const vn = (puck.vx - vx) * nx + (puck.vy - vy) * ny;
  if (vn < 0) { puck.vx -= (1 + e) * vn * nx; puck.vy -= (1 + e) * vn * ny; }
  return vn < 0 ? -vn : 0;
}

// じゃまブロックでパックを跳ね返す（壁と同じ跳ね返り方）。当たった強さを返す（効果音用）。
// パックが1歩で進むのは最高速度でも 3.4 / 240 ≒ 0.014 で、ブロックの厚み（パックの中心が入れない幅）より十分小さいので抜けない
function bounceBlock(puck, b) {
  const c = nearOnBlock(b, puck.x, puck.y);
  return bounceCircle(puck, c.x, c.y, R_P + b.r, 0, 0, E_WALL);
}
// 点 (x, y) を、ブロックから rad 以上離れた所へ押し出す（マレットをブロックに入れない）
function pushOut(b, x, y, rad) {
  const c = nearOnBlock(b, x, y);
  const dx = x - c.x;
  const dy = y - c.y;
  const d = Math.hypot(dx, dy);
  if (d >= rad) return { x, y };
  if (d === 0) return { x, y: y + rad }; // ちょうど線の上（陣地の外なので起きない）
  return { x: c.x + (dx / d) * rad, y: c.y + (dy / d) * rad };
}

function friction(puck, dt) {
  puck.x += puck.vx * dt;
  puck.y += puck.vy * dt;
  const f = Math.max(0, 1 - FRICTION * dt);
  puck.vx *= f;
  puck.vy *= f;
}
function capSpeed(puck) {
  const v = Math.hypot(puck.vx, puck.vy);
  if (v > MAX_V) { puck.vx *= MAX_V / v; puck.vy *= MAX_V / v; }
}

// パックどうしの当たり（パック2つのとき。同じ重さ）。重なっていたら半分ずつ押し離し、ぶつかる向きの速さをやり取りする。
// 近づく速さを返す（効果音用。当たっていなければ 0）
export function bouncePucks(a, b, e = E_HIT) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d >= 2 * R_P || d === 0) return 0;
  const nx = dx / d;
  const ny = dy / d;
  const push = (2 * R_P - d) / 2;
  a.x -= nx * push; a.y -= ny * push;
  b.x += nx * push; b.y += ny * push;
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vn >= 0) return 0;
  const j = (-(1 + e) * vn) / 2;
  a.vx -= j * nx; a.vy -= j * ny;
  b.vx += j * nx; b.vy += j * ny;
  return -vn;
}

// パックを dt 秒進める。ゴールに入ったら点を取った側（0 / 1）を返す。mallets は当たりを見るマレット。
// ev（任意）を渡すと、マレットに当たった強さ（ev.hit）と壁に当たった強さ（ev.wall）のいちばん大きいものを書き込む（効果音用）。
// goal = ゴールの幅（ゴールの広さの設定で変わる）。block = じゃまブロック（なしなら null）。rm = マレットの半径
export function stepPuck(puck, mallets, dt, ev = null, goal = GOAL, block = null, rm = R_M) {
  friction(puck, dt);
  // マレットに押されて壁へめり込むことがあるので、マレットの当たりを先に、壁（とじゃまブロック）を後に見る
  let hit = 0;
  let wall = 0;
  for (const m of mallets) hit = Math.max(hit, bounceCircle(puck, m.x, m.y, R_P + rm, m.vx, m.vy));
  if (block) wall = Math.max(wall, bounceBlock(puck, block));
  if (puck.x < R_P) { wall = Math.max(wall, -puck.vx); puck.x = R_P; puck.vx = Math.abs(puck.vx) * E_WALL; }
  if (puck.x > W - R_P) { wall = Math.max(wall, puck.vx); puck.x = W - R_P; puck.vx = -Math.abs(puck.vx) * E_WALL; }
  const mouth = Math.abs(puck.x - W / 2) < goal / 2;
  if (puck.y < R_P && !mouth) { wall = Math.max(wall, -puck.vy); puck.y = R_P; puck.vy = Math.abs(puck.vy) * E_WALL; }
  if (puck.y > H - R_P && !mouth) { wall = Math.max(wall, puck.vy); puck.y = H - R_P; puck.vy = -Math.abs(puck.vy) * E_WALL; }
  if (puck.y < -R_P) return 0; // 上のゴール（青の陣地）に入った → 赤の点
  if (puck.y > H + R_P) return 1;
  for (const px of [W / 2 - goal / 2, W / 2 + goal / 2]) for (const py of [0, H]) wall = Math.max(wall, bounceCircle(puck, px, py, R_P, 0, 0, E_WALL));
  if (ev) { ev.hit = Math.max(ev.hit, hit); ev.wall = Math.max(ev.wall, wall); }
  capSpeed(puck);
  return null;
}

// 1回の描き替えの間にパックが当たった音。マレットの音を優先し、ゆっくり触れただけ・壁をこすっているだけでは鳴らさない
function bumpSound(ev) {
  if (ev.hit > 0.3) play('smack', ev.hit / 2.5);
  else if (ev.wall > 0.4) play('wall', ev.wall / 3);
}

/* ---------- CPU（2人の上側・プレイヤー1） ---------- */

// パックから狙う所 (gx, gy) への向き（長さはそのまま）。じゃまブロックがその線の上にあれば、
// ブロックの横（パックとすれ違うだけの余裕を足した所）を通る向きに変える（「少し横にずらして狙う」くらい。壁で跳ねて入ることもある）
function aimPast(puck, gx, gy, block) {
  const dx = gx - puck.x;
  const dy = gy - puck.y;
  if (!block) return [dx, dy];
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l;
  const uy = dy / l;
  const cx = (block.ax + block.bx) / 2;
  const cy = (block.ay + block.by) / 2;
  const along = (cx - puck.x) * ux + (cy - puck.y) * uy; // ブロックの中心まで、打つ向きにどれだけ先か
  if (along < 0.12 || along > l) return [dx, dy]; // ブロックが後ろ・すぐ前（くっついている）・ゴールより先
  const side = (cx - puck.x) * -uy + (cy - puck.y) * ux; // ブロックの中心が打つ線のどちら側にどれだけ離れているか
  const half = Math.abs(((block.bx - block.ax) / 2) * -uy + ((block.by - block.ay) / 2) * ux);
  const room = half + block.r + R_P + 0.02;
  if (Math.abs(side) >= room) return [dx, dy];
  const k = side > 0 ? -1 : 1; // ブロックの中心と反対の側を通る
  return [cx + k * -uy * room - puck.x, cy + k * ux * room - puck.y];
}

// マレットが大きいときだけ: 遅いパックにマレットがくっついている（押しつけたまま止まっている）か。
// 大きいマレットは、真ん中の線の近くで横の壁ぎわのパックを両側から押さえつけて動かなくしやすい（CPU どうしで何分も止まった）ので、
// そのときは一度下がって打ち直す。ふつう・小さいでは使わない（前と全く同じ動きにするため）
const pinned = (puck, m, rm) => rm > R_M && Math.hypot(puck.vx, puck.vy) < 0.4 && Math.hypot(puck.x - m.x, puck.y - m.y) < rm + R_P + 0.01;

// 打ち返せそうなら相手のゴールへ向けて打ち込み、相手の陣地にあるときはゴールの前で構える。
// 強さは、動く速さ・判断の間隔（反応の遅さ）・狙いのずれで変える。goal = ゴールの幅（狙う広さと、守る範囲に使う）。
// block = じゃまブロック（あれば、まっすぐ打つとブロックに当たるときだけ、ブロックの横を通るようにずらして打つ）。rm = マレットの半径
export function cpuTarget(puck, m, lv, rnd, goal = GOAL, block = null, rm = R_M) {
  const defY = 0.2;
  if (puck.y < H / 2 + R_P) {
    if (puck.y < m.y - 0.01) return { x: W / 2 + (puck.x - W / 2) * 0.5, y: rm + 0.01 }; // パックが後ろにある → 下がって回り込む
    if (pinned(puck, m, rm)) return { x: m.x + (m.x - puck.x), y: m.y - 0.15 }; // 押しつけたまま止まった → 一度下がって打ち直す
    const gx = W / 2 + (rnd() - 0.5) * goal * (1 + lv.err * 6);
    const [ax, ay] = aimPast(puck, gx, H, block);
    const al = Math.hypot(ax, ay);
    return { x: puck.x + (ax / al) * 0.15 + (rnd() - 0.5) * lv.err, y: puck.y + (ay / al) * 0.15 };
  }
  let x = puck.x;
  if (puck.vy < -0.05) { // こちらへ向かってくる → 構える線に来る位置を読む（横の壁の跳ね返りも）
    const t = (puck.y - defY) / -puck.vy;
    x = puck.x + puck.vx * t;
    const span = W - 2 * R_P;
    x = ((x - R_P) % (2 * span) + 2 * span) % (2 * span);
    x = R_P + (x > span ? 2 * span - x : x);
  }
  x = Math.min(W / 2 + goal / 2 + 0.05, Math.max(W / 2 - goal / 2 - 0.05, x));
  return { x: x + (rnd() - 0.5) * lv.err * 2, y: defY };
}

const flipO = (o) => ({ x: W - o.x, y: H - o.y, vx: -(o.vx ?? 0), vy: -(o.vy ?? 0) });

/* ---------- 動き（3人の六角形・4人の八角形） ---------- */

const dir = (deg) => ({ x: Math.cos((deg * Math.PI) / 180), y: Math.sin((deg * Math.PI) / 180) });
// 盤の形（n 人なら辺が 2n 本で、1辺おきにゴール）。step = となりの席との角度、A = 中心から辺まで、R = 中心から角まで。
// 席 p のゴールは外向きの向きが 90°＋step×p の辺（席0 が下）。陣地は中心から見てその向きの ±step/2 の扇形。
// edges = 辺（u = 外向きの向き。goal = その辺をゴールにしている席。壁は -1）。posts・limits はゴールの幅・マレットの半径ごとに1回だけ作って覚える。
// 3人（G3）の数字と計算は、4人を足す前と全く同じ（自動確認で同じ動きになることを見ている）
function shape(n, A, R) {
  const step = 360 / n;
  const edges = Array.from({ length: 2 * n }, (_, k) => 90 - step / 2 + (step / 2) * k)
    .map((deg) => ({ u: dir(deg), goal: (deg - 90) % step === 0 ? (((deg - 90) / step) % n + n) % n : -1 }));
  return { n, step, A, R, edges, posts: new Map(), limits: new Map() };
}
const G3 = shape(3, HEX_A, HEX_R);
const G4 = shape(4, OCT_A, OCT_R);
const seatDir = (p, g = G3) => dir(90 + g.step * p);
// ゴールの両端の柱
const postsOf = (goal, g = G3) => {
  if (!g.posts.has(goal)) {
    g.posts.set(goal, Array.from({ length: g.n }, (_, p) => p).flatMap((p) => {
      const u = seatDir(p, g);
      return [1, -1].map((k) => ({ x: u.x * g.A - u.y * k * (goal / 2), y: u.y * g.A + u.x * k * (goal / 2) }));
    }));
  }
  return g.posts.get(goal);
};
// 席ごとのマレットの動ける範囲（「向き・点 ≦ 上限」の組の並び）: 盤の内側と、自分の扇形（境目から rm 離れる）
const limitsOf = (rm, g = G3) => {
  if (!g.limits.has(rm)) {
    g.limits.set(rm, Array.from({ length: g.n }, (_, p) => p).map((p) => {
      const c = 90 + g.step * p;
      const a = dir(c + (90 - g.step / 2));
      const b = dir(c - (90 - g.step / 2));
      return [...g.edges.map((e) => [e.u.x, e.u.y, g.A - rm]), [-a.x, -a.y, -rm], [-b.x, -b.y, -rm]];
    }));
  }
  return g.limits.get(rm);
};

export const zoneHex = (q, g = G3) => {
  const deg = (Math.atan2(q.y, q.x) * 180) / Math.PI;
  return (((Math.round((deg - 90) / g.step)) % g.n) + g.n) % g.n;
};
const serveHex = (p, g = G3) => { const u = seatDir(p, g); return { x: u.x * 0.3, y: u.y * 0.3, vx: 0, vy: 0 }; };
const homeHex = (p, g = G3) => { const u = seatDir(p, g); return { x: u.x * (g.A - 0.16), y: u.y * (g.A - 0.16), vx: 0, vy: 0 }; };

// 範囲の外なら、はみ出した線へ順に寄せる（どの角も90°以上に開いているので数回でおさまる）
export function clampHex(p, x, y, rm = R_M, g = G3) {
  const q = { x, y };
  const limits = limitsOf(rm, g)[p];
  for (let it = 0; it < 8; it++) {
    let moved = false;
    for (const [ux, uy, lim] of limits) {
      const d = q.x * ux + q.y * uy - lim;
      if (d > 1e-12) { q.x -= d * ux; q.y -= d * uy; moved = true; }
    }
    if (!moved) break;
  }
  return q;
}

// パックを dt 秒進める。ゴールに入ったら、入れられた席を返す。goal = ゴールの幅。block = じゃまブロック（なしなら null）。rm = マレットの半径。g = 盤の形
export function stepHex(puck, mallets, dt, ev = null, goal = GOAL3, block = null, rm = R_M, g = G3) {
  friction(puck, dt);
  let hit = 0;
  let wall = 0;
  for (const m of mallets) hit = Math.max(hit, bounceCircle(puck, m.x, m.y, R_P + rm, m.vx, m.vy));
  if (block) wall = Math.max(wall, bounceBlock(puck, block));
  for (const e of g.edges) {
    const d = puck.x * e.u.x + puck.y * e.u.y; // 中心から外向きの距離
    if (e.goal >= 0 && Math.abs(-puck.x * e.u.y + puck.y * e.u.x) < goal / 2) { // ゴールの口の前
      if (d > g.A + R_P) return e.goal;
      continue;
    }
    if (d > g.A - R_P) {
      puck.x -= (d - (g.A - R_P)) * e.u.x;
      puck.y -= (d - (g.A - R_P)) * e.u.y;
      const vn = puck.vx * e.u.x + puck.vy * e.u.y;
      if (vn > 0) { wall = Math.max(wall, vn); puck.vx -= (1 + E_WALL) * vn * e.u.x; puck.vy -= (1 + E_WALL) * vn * e.u.y; }
    }
  }
  for (const q of postsOf(goal, g)) wall = Math.max(wall, bounceCircle(puck, q.x, q.y, R_P, 0, 0, E_WALL));
  if (ev) { ev.hit = Math.max(ev.hit, hit); ev.wall = Math.max(ev.wall, wall); }
  capSpeed(puck);
  return null;
}

// 3人・4人の CPU。考え方は2人と同じで、自分のゴールが下に来る向きに回して考える。
// 打ち込む先は、相手のうちゴールの前からいちばん離れている人（ときどきほかの人）
const rot = (o, deg) => {
  const c = Math.cos((deg * Math.PI) / 180);
  const s = Math.sin((deg * Math.PI) / 180);
  return { x: o.x * c - o.y * s, y: o.x * s + o.y * c };
};
export function cpuHex(p, puck, m, lv, rnd, mallets, goal = GOAL3, block = null, rm = R_M, g = G3) {
  const back = (o) => rot(o, g.step * p);
  const q = rot(puck, -g.step * p);
  const v = rot({ x: puck.vx, y: puck.vy }, -g.step * p);
  const mm = rot(m, -g.step * p);
  const defY = g.A - 0.2;
  if (zoneHex(puck, g) === p) {
    if (q.y > mm.y + 0.01) return back({ x: q.x * 0.5, y: g.A - rm - 0.01 }); // パックが後ろにある → 下がって回り込む
    if (pinned(puck, m, rm)) return back({ x: mm.x + (mm.x - q.x), y: mm.y + 0.15 }); // 押しつけたまま止まった → 一度下がって打ち直す（2人と同じ）
    const opp = Array.from({ length: g.n - 1 }, (_, k) => (p + 1 + k) % g.n).map((o) => {
      const h = homeHex(o, g);
      const om = mallets?.[o] ?? h;
      return { o, open: Math.hypot(om.x - h.x, om.y - h.y) };
    }).sort((a, b) => b.open - a.open);
    // 3人は乱数を1回だけ使う（前と同じ動き）。4人は「ほかの人」をもう1回の乱数で選ぶ
    const o = (rnd() < 0.75 ? opp[0] : opp.length === 2 ? opp[1] : opp[1 + Math.floor(rnd() * (opp.length - 1))]).o;
    const u = seatDir(o, g);
    const off = (rnd() - 0.5) * goal * (1 + lv.err * 6);
    const gx = u.x * g.A - u.y * off;
    const gy = u.y * g.A + u.x * off;
    const [ax, ay] = aimPast(puck, gx, gy, block);
    const al = Math.hypot(ax, ay) || 1;
    const e = (rnd() - 0.5) * lv.err;
    return { x: puck.x + (ax / al) * 0.15 + e, y: puck.y + (ay / al) * 0.15 + e };
  }
  let x = q.x;
  if (v.y > 0.05) x = q.x + v.x * ((defY - q.y) / v.y); // こちらへ向かってくる → 構える線に来る位置を読む（壁の跳ね返りは読まない）
  x = Math.min(goal / 2 + 0.05, Math.max(-goal / 2 - 0.05, x));
  return back({ x: x + (rnd() - 0.5) * lv.err * 2, y: defY });
}

/* ---------- 台（盤の形ごとの関数の組） ---------- */

// 台を作る。n = 人数（2: 長方形、3: 六角形、4: 八角形）、goalKey = ゴールの広さ（GOAL_SIZES の鍵）、block = じゃまブロックを置くか。
// goal = この台のゴールの幅。block = じゃまブロック（なしなら null）。keep = マレットが動いた先をブロックの外へ押し出す（なしなら null）。
// malletKey = マレットの大きさ（MALLET_SIZES の鍵）。rm = この台のマレットの半径。
// じゃまブロックなし・マレットふつうの台は、前と全く同じ関数の組になる（自動確認で同じ動きになることを見ている）
export function table(n, goalKey = 'normal', block = false, malletKey = 'normal') {
  const mul = GOAL_SIZES[goalKeyOf(goalKey)].mul;
  const blk = block ? (n >= 3 ? BLOCK3 : BLOCK2) : null;
  const rm = R_M * MALLET_SIZES[malletKeyOf(malletKey)].mul;
  // マレットの半径に合わせた動ける範囲（ふつうなら前と同じ関数そのもの）
  const sized = (base) => (rm === R_M ? base : (p, x, y) => base(p, x, y, rm));
  // マレットの動ける範囲（ブロックがあれば、ブロックから rm 離れた所までに押し出す）
  const fence = (base) => (blk ? (p, x, y) => { const q = base(p, x, y); return pushOut(blk, q.x, q.y, rm + blk.r); } : base);
  if (n === 3) {
    const goal = GOAL3 * mul;
    const clamp = fence(sized(clampHex));
    return {
      n: 3, w: 2 * (HEX_R + PAD), h: 2 * (HEX_A + PAD), goal, block: blk, keep: blk ? clamp : null, rm, geo: G3,
      step: (puck, ms, dt, ev) => stepHex(puck, ms, dt, ev, goal, blk, rm),
      clamp, zone: (q) => zoneHex(q), serve: (p) => serveHex(p), home: (p) => homeHex(p), // map に渡されても、2つ目の引数（盤の形）に番号が入らないように包む
      cpu: (p, puck, m, lv, rnd, ms) => cpuHex(p, puck, m, lv, rnd, ms, goal, blk, rm),
    };
  }
  if (n === 4) {
    const goal = GOAL3 * mul;
    const clamp = fence((p, x, y) => clampHex(p, x, y, rm, G4));
    return {
      n: 4, w: 2 * (OCT_A + PAD), h: 2 * (OCT_A + PAD), goal, block: blk, keep: blk ? clamp : null, rm, geo: G4,
      step: (puck, ms, dt, ev) => stepHex(puck, ms, dt, ev, goal, blk, rm, G4),
      clamp, zone: (q) => zoneHex(q, G4), serve: (p) => serveHex(p, G4), home: (p) => homeHex(p, G4),
      cpu: (p, puck, m, lv, rnd, ms) => cpuHex(p, puck, m, lv, rnd, ms, goal, blk, rm, G4),
    };
  }
  const goal = GOAL * mul;
  const clamp = fence(sized(clampMallet));
  return {
    n: 2, w: W, h: H, goal, block: blk, keep: blk ? clamp : null, rm,
    step(puck, ms, dt, ev) { const g = stepPuck(puck, ms, dt, ev, goal, blk, rm); return g === null ? null : 1 - g; },
    clamp,
    zone: (q) => (q.y > H / 2 ? 0 : 1),
    serve: servePuck,
    home: homeMallet,
    cpu(p, puck, m, lv, rnd) {
      if (p === 1) return cpuTarget(puck, m, lv, rnd, goal, blk, rm);
      const t = cpuTarget(flipO(puck), flipO(m), lv, rnd, goal, blk, rm); // ブロックは盤の真ん中にあるので、上下を入れ替えても同じ
      return { x: W - t.x, y: H - t.y };
    },
  };
}

// 点数: 2人は取った点、3人は失点（c = 入れられた席）
export function addGoal(n, score, c) {
  const sc = score.slice();
  if (n === 2) sc[1 - c]++;
  else sc[c]++;
  return sc;
}
// 決着したあとに届いた失点 l を合わせた失点（増えた席が無ければ null）。mergeLost の決着したあとの所
export function lateLost(lost, l) {
  if (!Array.isArray(l) || l.length !== lost.length) return null;
  const out = lost.map((v, c) => (Number.isInteger(l[c]) && l[c] > v ? l[c] : v));
  return out.some((v, c) => v !== lost[c]) ? out : null;
}
// 決着したあとに失点 l が届いたとき: 増えていなければ null。増えていれば { lost: 合わせた失点, over: 合わせた点での決着 }。
// over が null なら決着を取り消して続ける（制限時間の延長で、2台がほぼ同時に自分の陣地で決められて同点に戻ったとき。2026-11-16 の Codex の点検）。
// 点数で終わる遊び方の2人も、合わせて両方が先取点に届いた同点（7対7）なら null（延長。overOf。2026-11-19 本人の決定）
export function lateOver(n, lost, l, limit, target) {
  const more = lateLost(lost, l);
  if (!more) return null;
  const score = scoreOf(n, more);
  return { lost: more, over: limit ? overTime(n, score) : overOf(n, score, target) };
}
// 席ごとの失点（lost）から点数を作る。2人は相手の失点が自分の点、3人は失点そのもの
export const scoreOf = (n, lost) => (n === 2 ? [lost[1], lost[0]] : lost.slice());
// 決着していれば { rank: 席ごとの順位（1から。同点は同じ順位） }
// 2人で両方が同時に target に届いて同点（オンラインで別々の端末がほぼ同時に失点した 7対7）なら、決着にせず次の1点まで続ける（延長。2026-11-19 本人の決定。
// 前は席0の勝ちにしていた）。そのあとは点の多い方の勝ち
export function overOf(n, score, target) {
  if (n === 2) {
    if (Math.max(score[0], score[1]) < target || score[0] === score[1]) return null;
    const w = score[0] > score[1] ? 0 : 1;
    return { rank: [w === 0 ? 1 : 2, w === 1 ? 1 : 2] };
  }
  if (!score.some((x) => x >= target)) return null;
  return { rank: score.map((x) => 1 + score.filter((y) => y < x).length) };
}
// 制限時間が来たあとの決着: 2人は点の多い方、3人は失点のいちばん少ない人が1人に決まっていれば終わり（同点なら次の1点まで続ける）
export function overTime(n, score) {
  if (n === 2) return score[0] === score[1] ? null : { rank: [score[0] > score[1] ? 1 : 2, score[1] > score[0] ? 1 : 2] };
  const low = Math.min(...score);
  if (score.filter((x) => x === low).length > 1) return null;
  return { rank: score.map((x) => 1 + score.filter((y) => y < x).length) };
}
export const TIMES = [0, 60, 120, 180]; // 制限時間（秒。0 は決めない＝点数で終わる）
const timeOf = (v) => (TIMES.includes(Number(v)) ? Number(v) : 0);
const clockText = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
// 1位は勝ち・最下位は負け・あいだは引き分けの音（観戦・同じ画面の2人は勝ちの音）
function overSound(rank, me) {
  if (me === null || me === undefined || me < 0) return 'win';
  const r = rank[me];
  return r === 1 ? 'win' : r === Math.max(...rank) ? 'lose' : 'draw_game';
}

/* ---------- 画面 ---------- */

// rm = マレットの半径
function drawPieces(ctx, P, s, st, rm) {
  st.mallets.forEach((m, p) => {
    const [x, y] = P(m.x, m.y);
    ctx.fillStyle = COLORS[p];
    ctx.beginPath();
    ctx.arc(x, y, rm * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath();
    ctx.arc(x, y, rm * s * 0.45, 0, Math.PI * 2);
    ctx.fill();
  });
  for (const q of st.pucks) {
    const [x, y] = P(q.x + (q.ox ?? 0), q.y + (q.oy ?? 0)); // ox・oy = 位置を直したあと、なめらかに寄せている間の見た目のずれ（オンラインだけ）
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(x, y, R_P * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

// じゃまブロック（角の丸い横長の形か丸）。縁と同じ色で塗る
function drawBlock(ctx, P, s, b) {
  if (!b) return;
  const [ax, ay] = P(b.ax, b.ay);
  const [bx, by] = P(b.bx, b.by);
  const a = Math.atan2(by - ay, bx - ax);
  ctx.fillStyle = '#5b7f99';
  ctx.beginPath();
  ctx.arc(bx, by, b.r * s, a - Math.PI / 2, a + Math.PI / 2);
  ctx.arc(ax, ay, b.r * s, a + Math.PI / 2, a + (Math.PI * 3) / 2);
  ctx.closePath();
  ctx.fill();
}

function drawBanner(ctx, text, s, cx, cy, rotate) {
  ctx.save();
  ctx.translate(cx, cy);
  if (rotate) ctx.rotate(Math.PI);
  ctx.font = `800 ${Math.round(s * 0.11)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,.85)';
  let tw = ctx.measureText(text).width;
  if (tw > s * 0.9) { // 長い文は盤の幅に収まるよう字を小さく
    ctx.font = `800 ${Math.round(s * 0.11 * (s * 0.9) / tw)}px system-ui, sans-serif`;
    tw = ctx.measureText(text).width;
  }
  ctx.fillRect(-tw / 2 - 12, -s * 0.08, tw + 24, s * 0.16);
  ctx.fillStyle = '#2d2a26';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawRect(ctx, view, st, P, opts) {
  const { s, w, h } = view;
  const flip = opts.flip;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#eef6fb';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#b9d3e3';
  ctx.lineWidth = Math.max(2, s * 0.008);
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, s * 0.14, 0, Math.PI * 2);
  ctx.stroke();
  // ゴール
  for (const [y, p] of [[0, 1], [H, 0]]) {
    ctx.fillStyle = COLORS[p];
    ctx.globalAlpha = 0.85;
    const [gx, gy] = P(W / 2, y);
    ctx.fillRect(gx - (opts.goal / 2) * s, gy - s * 0.012, opts.goal * s, s * 0.024);
    ctx.globalAlpha = 1;
  }
  // ゴールのとき: 決めた人の色で盤を光らせ、入れられたゴールを太く光らせる
  const fl = st.flash ? Math.max(0, st.flash.t / FLASH) : 0;
  if (fl) {
    const scorer = 1 - st.flash.c;
    ctx.fillStyle = COLORS[scorer];
    ctx.globalAlpha = 0.28 * fl;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    const [gx, gy] = P(W / 2, st.flash.c === 0 ? H : 0);
    ctx.fillStyle = '#f2b705';
    ctx.globalAlpha = fl;
    ctx.fillRect(gx - (opts.goal / 2) * s - 6, gy - s * 0.035, opts.goal * s + 12, s * 0.07);
    ctx.globalAlpha = 1;
  }
  // 点数（盤の中央の線の近く。2人で同じ画面のときは上の人の分を逆さに）。ゴールのときは入った側の点を大きく濃く
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const p of [0, 1]) {
    const bottom = (p === 0) !== flip;
    const big = fl && p === 1 - st.flash.c ? fl : 0;
    ctx.save();
    ctx.font = `700 ${Math.round(s * 0.16 * (1 + big * 0.8))}px system-ui, sans-serif`;
    ctx.translate(w * 0.85, bottom ? h / 2 + s * 0.13 : h / 2 - s * 0.13);
    if (!bottom && opts.rotateTop) ctx.rotate(Math.PI);
    ctx.fillStyle = COLORS[p];
    ctx.globalAlpha = 0.35 + big * 0.65;
    ctx.fillText(String(st.score[p]), 0, 0);
    ctx.restore();
  }
  drawBlock(ctx, P, s, opts.block);
  drawPieces(ctx, P, s, st, opts.rm);
  if (st.banner) {
    for (const [cy, rot] of opts.rotateTop ? [[h * 0.3, true], [h * 0.7, false]] : [[h / 2, false]]) drawBanner(ctx, st.banner, s, w / 2, cy, rot);
  }
}

function drawHex(ctx, view, st, P, goal, block, rm, g = G3) {
  const HEX_A = g.A; // この関数の中では、その盤の「中心から辺まで」
  const { s, w, h } = view;
  ctx.clearRect(0, 0, w, h);
  const corners = Array.from({ length: 2 * g.n }, (_, k) => { const v = dir(90 - (g.step * 3) / 4 + (g.step / 2) * k); return P(v.x * g.R, v.y * g.R); });
  const outline = () => {
    ctx.beginPath();
    corners.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  };
  outline();
  ctx.fillStyle = '#eef6fb';
  ctx.fill();
  // 陣地の境目（中心から壁のまん中へ）と中央の円
  ctx.strokeStyle = '#b9d3e3';
  ctx.lineWidth = Math.max(2, s * 0.008);
  const [cx, cy] = P(0, 0);
  for (const deg of Array.from({ length: g.n }, (_, k) => 90 - g.step / 2 + g.step * k)) {
    const v = dir(deg);
    const [x, y] = P(v.x * HEX_A, v.y * HEX_A);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.14, 0, Math.PI * 2);
  ctx.stroke();
  // 縁
  outline();
  ctx.strokeStyle = '#5b7f99';
  ctx.lineWidth = Math.max(4, s * 0.022);
  ctx.lineJoin = 'round';
  ctx.stroke();
  // ゴール（縁の上に席の色で）
  ctx.lineWidth = Math.max(5, s * 0.03);
  for (let p = 0; p < g.n; p++) {
    const u = seatDir(p, g);
    const [ax, ay] = P(u.x * HEX_A - u.y * (goal / 2), u.y * HEX_A + u.x * (goal / 2));
    const [bx, by] = P(u.x * HEX_A + u.y * (goal / 2), u.y * HEX_A - u.x * (goal / 2));
    ctx.strokeStyle = COLORS[p];
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
  }
  // ゴールのとき: 入れられたゴールを太く光らせ、盤を薄く光らせる
  const fl = st.flash ? Math.max(0, st.flash.t / FLASH) : 0;
  if (fl) {
    outline();
    ctx.fillStyle = '#f2b705';
    ctx.globalAlpha = 0.18 * fl;
    ctx.fill();
    const u = seatDir(st.flash.c, g);
    const [ax, ay] = P(u.x * HEX_A - u.y * (goal / 2), u.y * HEX_A + u.x * (goal / 2));
    const [bx, by] = P(u.x * HEX_A + u.y * (goal / 2), u.y * HEX_A - u.x * (goal / 2));
    ctx.globalAlpha = fl;
    ctx.strokeStyle = '#f2b705';
    ctx.lineWidth = Math.max(10, s * 0.07);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // 失点（それぞれの陣地の中に薄く。ゴールのときは入れられた人の失点を大きく濃く）
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let p = 0; p < g.n; p++) {
    const u = seatDir(p, g);
    const [x, y] = P(u.x * 0.42, u.y * 0.42);
    const big = fl && p === st.flash.c ? fl : 0;
    ctx.font = `700 ${Math.round(s * 0.13 * (1 + big * 0.8))}px system-ui, sans-serif`;
    ctx.globalAlpha = 0.35 + big * 0.65;
    ctx.fillStyle = COLORS[p];
    ctx.fillText(String(st.score[p]), x, y);
  }
  ctx.globalAlpha = 1;
  drawBlock(ctx, P, s, block);
  drawPieces(ctx, P, s, st, rm);
  if (st.banner) drawBanner(ctx, st.banner, s, w / 2, h / 2, false);
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function btn(text, cls, fn) {
  const b = el('button', 'btn ' + cls, text);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
function selectEl(choices, value) {
  const s = el('select');
  for (const [v, label] of choices) {
    const o = el('option', '', label);
    o.value = String(v);
    o.selected = v === value;
    s.append(o);
  }
  return s;
}

// 遊ぶ前の設定（同じ画面で遊ぶとき）。最後に選んだものは端末に覚える
function loadPrefs() {
  try { return JSON.parse(localStorage.getItem('hockey-prefs')) ?? {}; } catch { return {}; }
}
function savePrefs(p) {
  try { localStorage.setItem('hockey-prefs', JSON.stringify(p)); } catch { /* 覚えられなくても遊べる */ }
}

// opts = { mode: 'cpu' | 'two' | 'online', status: 状態表示の要素, me（オンライン: 席の番号、観戦は -1）, names, rules, send,
//   isHost（オンライン: ホストの端末か）, cpuSeats()（オンライン: CPU が動かす席の番号の並び。部屋を出た人の席も入る） }
function mount(root, opts) {
  root.className = 'board hk';
  root.innerHTML = '';
  const status = opts.status;
  const online = opts.mode === 'online';
  let alive = true;
  let raf = 0;
  const canvas = el('canvas', 'hk-canvas');
  const ctx = canvas.getContext('2d');
  const panel = el('div', 'hk-panel');
  root.append(panel, canvas); // 設定・もう一回は盤の上（盤の下だとスマホで見落とすため）
  let n = online && [3, 4].includes(Number(opts.rules?.players)) ? Number(opts.rules.players) : 2;
  let goalKey = online ? goalKeyOf(opts.rules?.goal) : 'normal'; // ゴールの広さ
  let blockOn = online && opts.rules?.block === 'on'; // じゃまブロック
  let malletKey = online ? malletKeyOf(opts.rules?.mallet) : 'normal'; // マレットの大きさ（全員同じ）
  let T = table(n, goalKey, blockOn, malletKey);
  let pucks = online && Number(opts.rules?.pucks) === 2 ? 2 : 1; // パックの数
  const view = { s: 1, w: 1, h: 1 };
  // 盤の座標 ↔ 画面の座標。自分は常に画面の下側（2人: オンラインの青は上下逆さ。3人: 自分のゴールが下に来るように回す）
  const flip = online && opts.me === 1;
  const ang = (-(n === 4 ? 90 : 120) * (online && opts.me > 0 ? opts.me : 0) * Math.PI) / 180; // n が変わるのは CPU 戦の設定だけで、そのとき自分は席0（回さない）
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const toScreen = (x, y) => {
    if (n === 2) return [(flip ? W - x : x) * view.s, (flip ? H - y : y) * view.s];
    return [(x * ca - y * sa + T.w / 2) * view.s, (x * sa + y * ca + T.h / 2) * view.s];
  };
  const toWorld = (e) => {
    const r = canvas.getBoundingClientRect();
    const sx = (e.clientX - r.left) / view.s;
    const sy = (e.clientY - r.top) / view.s;
    if (n === 2) return flip ? { x: W - sx, y: H - sy } : { x: sx, y: sy };
    const rx = sx - T.w / 2;
    const ry = sy - T.h / 2;
    return { x: rx * ca + ry * sa, y: -rx * sa + ry * ca };
  };

  function resize() {
    const avail = Math.max(260, window.innerHeight - canvas.getBoundingClientRect().top - 90);
    const width = Math.min(root.clientWidth || 340, n >= 3 ? 480 : 440, (avail / T.h) * T.w);
    const height = (width * T.h) / T.w;
    const dpr = window.devicePixelRatio || 1;
    canvas.classList.toggle('hex', n >= 3);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view.s = width / T.w;
    view.w = width;
    view.h = height;
  }
  window.addEventListener('resize', resize);

  const seats = () => Array.from({ length: n }, (_, i) => i);
  let st;
  let targets;
  let cpuTimer;
  let cpuGoal;
  // パック2つは、席0と席1の陣地に1つずつ置いて始める
  const startPucks = () => (pucks === 2 ? [T.serve(0), T.serve(1)] : [T.serve(0)]);
  // st.lost = 席ごとの失点（点数はここから作る）。goalPuck = 席ごとの、最後に入れられたパックの番号（オンラインで置き直すパックを知らせる）
  function resetState() {
    st = {
      score: Array(n).fill(0), lost: Array(n).fill(0), goalPuck: Array(n).fill(0), mallets: seats().map(T.home), pucks: startPucks(),
      banner: '', bannerT: 0, pause: 0, over: null, played: 0, timeUp: false,
    };
    targets = seats().map((p) => ({ ...T.home(p) }));
    cpuTimer = Array(n).fill(0);
    cpuGoal = seats().map((p) => ({ ...T.home(p) }));
  }
  resetState();
  // 入れられたパック i を、入れられた席 c の陣地に置き直す（もう1つのパックと重なるなら横へずらす）
  function serveAt(c, i) {
    const q = T.serve(c);
    const other = st.pucks[1 - i];
    if (other && Math.hypot(other.x - q.x, other.y - q.y) < 2 * R_P + 0.03) q.x += other.x > q.x ? -0.15 : 0.15;
    const was = st.pucks[i], far = Math.hypot(was?.ox ?? 0, was?.oy ?? 0) > 0.02;
    for (let j = 1; j <= (far ? 10 : 1); j++) { // 描いた所からゴールの口までの続き（OFFSET_T の説明）
      const e = Math.exp(-0.35 * j);
      trail.push({ t: performance.now(), p: st.pucks.map((x, m) => x && [x.x + (x.ox ?? 0) * (m === i ? e : 1), x.y + (x.oy ?? 0) * (m === i ? e : 1)]) });
    }
    st.pucks[i] = q;
  }
  // 失点が増えたあと: 点数・決着・ゴールの表示（パック1つは少し止める。2つは止めずに続ける＝2026-10-06 本人の決定）
  // c = 入れられた席（ゴールのときに盤を光らせ、だれの点かを盤の上の文で出す。2026-11-03 本人の依頼「点数が入ったかをわかりやすく」）
  function afterGoal(c = null) {
    st.score = scoreOf(n, st.lost);
    st.over = limit ? (st.timeUp ? overTime(n, st.score) : null) : overOf(n, st.score, target);
    if (c !== null) st.flash = { c, t: FLASH };
    if (c !== null && !st.over) startReplay();
    if (st.over) {
      playing = false;
      finish();
    } else {
      play('goal');
      st.banner = goalBanner(c);
      if (pucks === 1) st.pause = GOAL_PAUSE;
      else st.bannerT = GOAL_PAUSE;
    }
    showStatus();
  }
  // CPU が追いかけるパック: 自分の陣地にあるもの、その中では自分のゴールに近いもの
  function puckFor(p) {
    if (st.pucks.length === 1) return st.pucks[0];
    const h = T.home(p);
    const v = (q) => (T.zone(q) === p ? 0 : 1) + Math.hypot(q.x - h.x, q.y - h.y);
    return v(st.pucks[1]) < v(st.pucks[0]) ? st.pucks[1] : st.pucks[0];
  }
  // パックどうしの当たり（2つのとき）。list はこの端末が動かしているパックの番号
  function bumpPucks(ev, list = [0, 1]) {
    if (st.pucks.length < 2 || list.length < 2) return;
    ev.hit = Math.max(ev.hit, bouncePucks(st.pucks[0], st.pucks[1]));
  }
  const pointers = new Map(); // 指（ポインター）→ どのマレットか
  let target = online ? Number(opts.rules?.points) || 7 : 7;
  let limit = online ? timeOf(opts.rules?.time) : 0; // 制限時間（秒。0 なら点数で終わる）
  let level = online ? CPU_LEVELS[opts.rules?.level] ?? CPU_LEVELS.weak : CPU_LEVELS.weak;
  let playing = false;

  // 指で動かす席・CPU が動かす席（オンラインの CPU はホストの端末だけが動かす）・この端末が動かす席
  const controlled = () => {
    if (online) return opts.me >= 0 ? [opts.me] : [];
    return opts.mode === 'two' ? [0, 1] : [0];
  };
  const botSeats = () => (online ? (opts.cpuSeats?.() ?? []).filter((p) => p >= 0 && p < n) : opts.mode === 'cpu' ? seats().slice(1) : []);
  const cpuSeats = () => (online && !opts.isHost ? [] : botSeats().filter((p) => !controlled().includes(p)));
  const driven = () => [...controlled(), ...cpuSeats()];

  canvas.addEventListener('pointerdown', (e) => {
    const w = toWorld(e);
    const mine = controlled();
    if (!mine.length) return;
    const p = mine.length === 2 ? (w.y > H / 2 ? 0 : 1) : mine[0];
    // その席をもう動かしている指があれば、あとの指は使わない（マレットが2本の指の間を飛び移った）。ほかに触れている指が無い（isPrimary）なら、離した知らせが届かなかった古い指なので替える
    const held = [...pointers].find(([, q]) => q === p);
    if (held && !e.isPrimary) return;
    if (held) pointers.delete(held[0]);
    pointers.set(e.pointerId, p);
    targets[p] = w;
    canvas.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    const mine = controlled();
    let p = pointers.get(e.pointerId);
    if (p === undefined && e.pointerType === 'mouse' && mine.length === 1) p = mine[0]; // マウスは押さなくても動かせる
    if (p === undefined) return;
    targets[p] = toWorld(e);
    e.preventDefault();
  });
  const up = (e) => pointers.delete(e.pointerId);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  const rnd = Math.random;
  function runCpus(dt, list) {
    for (const p of list) {
      cpuTimer[p] -= dt;
      if (cpuTimer[p] <= 0) { cpuTimer[p] = level.react; cpuGoal[p] = T.cpu(p, puckFor(p), st.mallets[p], level, rnd, st.mallets); }
      targets[p] = cpuGoal[p];
    }
  }

  // 自分から見た席（勝ち負けの文や音を決める）: オンラインは自分の席、CPU 戦は 0、同じ画面の2人は null
  const perspective = () => (online ? opts.me : opts.mode === 'cpu' ? 0 : null);
  const seatName = (p) => {
    if (online) return p === opts.me ? 'あなた' : esc(opts.names?.[p] ?? '');
    if (opts.mode === 'cpu') return p === 0 ? 'あなた' : n === 2 ? 'CPU' : `CPU${p}`;
    return PLAYERS[p];
  };
  const goalText = () => (limit ? `${clockText(limit)}で${n === 2 ? '点の多い方' : '失点の少ない人'}の勝ち` : n === 2 ? `${target}点先取` : `${target}点取られたら終わり`) + (pucks === 2 ? '・パック2つ' : '')
    + (goalKey !== 'normal' ? `・ゴール${GOAL_SIZES[goalKey].name}` : '') + (blockOn ? '・じゃまブロック' : '')
    + (malletKey !== 'normal' ? `・マレット${MALLET_SIZES[malletKey].name}` : '');
  // 決着したときの盤の上の文（画面に描くので色の名前を使う）
  function overBanner() {
    const me = perspective();
    const r = st.over.rank;
    if (me !== null && me >= 0) {
      if (r[me] === 1) return 'あなたの勝ち！';
      if (n === 2) return online ? 'あなたの負け' : 'CPU の勝ち';
      return `あなたは${r[me]}位`;
    }
    return `${seats().filter((p) => r[p] === 1).map((p) => PLAYERS[p]).join('と')}の勝ち${online ? '' : '！'}`;
  }
  // ゴールのときの盤の上の文: 2人は「あなたの得点！ 3対2」「失点… 2対3」（同じ画面の2人は「赤の得点！ 3対2」）、3人は「あなたが失点…」「青が失点」
  function goalBanner(c) {
    if (c === null) return 'ゴール！';
    const me = perspective();
    if (n === 2) {
      const sc = 1 - c;
      const pov = me !== null && me >= 0 ? me : sc;
      const tally = `${st.score[pov]}対${st.score[1 - pov]}`;
      if (me === null || me < 0) return `${PLAYERS[sc]}の得点！ ${tally}`;
      return me === sc ? `あなたの得点！ ${tally}` : `失点… ${tally}`;
    }
    return me === c ? 'あなたが失点…' : `${PLAYERS[c]}が失点`;
  }
  // 決着を main.js へ知らせる（自分の記録に数える。2026-11-19 本人の決定）。何試合目か = オンラインは「もう一回」の回数（全員同じ）、同じ画面は開いてからの数。
  // 行き違った失点で順位が直ったときも呼ばれるが、同じ試合は main.js が1回だけ数え、勝ちの数だけ今の順位に直す
  let localNo = 0;
  function finish() {
    opts.onOver?.(st.over.rank.slice(), online ? net.ep : ++localNo);
    st.banner = overBanner();
    play(overSound(st.over.rank, perspective()));
    showOver();
  }

  // 制限時間（2026-10-22。27回目の案）: 打ち合っている時間（ゴールのあとの止まっている間は数えない）を st.played に足し、
  // limit 秒になったら時間切れ。同点なら止めずに続け、次の1点で決まる（3人は失点のいちばん少ない人が1人に決まるまで）。
  // オンラインは各端末が自分で数え、最初に時間切れになった端末が知らせる（毎回の位置の知らせにも tu を付け、落ちても追いつく）。
  // パックを1刻み（STEP）動かすたびに呼ぶ。1コマの分をパックより先にまとめて足すと、時間切れのコマの中で、切れる前に入ったパックが点にならなかった（コマが長いほど落としやすい。2027-01-02）
  function tickClock(dt) {
    if (!limit || st.over || st.timeUp || st.pause > 0) return;
    const before = Math.ceil(limit - st.played);
    st.played += dt;
    if (st.played >= limit) {
      if (online) opts.send({ k: 'timeup', ep: net.ep, c: driven() }, true);
      setTimeUp();
    } else if (Math.ceil(limit - st.played) !== before) showStatus(); // 残り時間の表示を1秒ごとに
  }
  function setTimeUp() {
    if (!limit || st.timeUp || st.over) return;
    const was = replay;
    // もう入っていて、描いたパックが口へ着くのを待っている分（q.goal）は、先に点にする（時計が先に切れたほかの端末の知らせが、待っている間に届いたとき。2027-01-02）
    if (online) { const dv = driven(); st.pucks.forEach((q, i) => { if (q.goal !== undefined && dv.includes(q.goal)) conceded(q.goal, i, dv); }); }
    st.timeUp = true;
    st.played = limit;
    st.score = scoreOf(n, st.lost);
    st.over = overTime(n, st.score);
    if (st.over) {
      replay = was; // すぐ上の失点の流し直しは、決着では流さない（いつもの決着と同じ）
      playing = false;
      finish();
    } else {
      st.banner = '同点！次の1点で決着';
      st.bannerT = 2.5;
    }
    showStatus();
  }
  const timeHtml = () => (!limit ? '' : st.timeUp ? '<small>（延長: 次の1点で決着）</small>' : ` <small>⏱ 残り ${clockText(Math.max(0, Math.ceil(limit - st.played)))}</small>`);

  /* ---------- 同じ画面（CPU・2人） ---------- */

  function startLocal() {
    resetState();
    st.pause = 0.6;
    playing = true;
    panel.innerHTML = '';
    resize();
    showStatus();
  }

  function localGoal(c, i) {
    st.lost[c]++;
    serveAt(c, i); // 決められた側から
    afterGoal(c);
  }

  function tickBanner(dt) {
    if (st.flash) { st.flash.t -= dt; if (st.flash.t <= 0) st.flash = null; }
    if (st.pause > 0) {
      st.pause -= dt;
      if (st.pause <= 0 && !st.over) st.banner = '';
    }
    if (st.bannerT > 0) {
      st.bannerT -= dt;
      if (st.bannerT <= 0 && !st.over) st.banner = '';
    }
  }

  function localTick(dt) {
    tickBanner(dt);
    const bots = cpuSeats();
    runCpus(dt, bots);
    const steps = Math.ceil(dt / STEP);
    const ev = { hit: 0, wall: 0 };
    for (let i = 0; i < steps; i++) {
      const h = dt / steps;
      if (!st.over) for (let p = 0; p < n; p++) moveMallet(st.mallets[p], p, targets[p], bots.includes(p) ? level.speed : MALLET_V, h, T.clamp, T.keep); // 決着したあとは動かさない（2026-11-19 の Codex の点検）
      if (!playing || st.pause > 0) continue;
      bumpPucks(ev); // パックどうしを先に、壁を後に見る（押し離したパックが壁へめり込まないように）
      for (let k = 0; k < st.pucks.length && playing; k++) {
        const c = T.step(st.pucks[k], st.mallets, h, ev);
        if (c !== null) localGoal(c, k);
      }
      if (playing) tickClock(h);
    }
    bumpSound(ev);
  }

  function showSetup() {
    playing = false;
    panel.innerHTML = '';
    const prefs = loadPrefs();
    const box = el('div', 'hk-setup');
    let pl;
    if (opts.mode === 'cpu') {
      pl = selectEl([[2, '2人（あなたと CPU）'], [3, '3人（あなたと CPU 2人）'], [4, '4人（あなたと CPU 3人）']], [3, 4].includes(prefs.players) ? prefs.players : 2);
      const row0 = el('label', 'hk-row');
      row0.append(el('span', '', '人数'), pl);
      box.append(row0);
    }
    const pts = selectEl(POINTS.map((p) => [p, `${p}点`]), POINTS.includes(prefs.points) ? prefs.points : 7);
    const row1 = el('label', 'hk-row');
    const ptsLabel = el('span');
    row1.append(ptsLabel, pts);
    const tm = selectEl(TIMES.map((t) => [t, t ? clockText(t) : '決めない（点数で終わる）']), timeOf(prefs.time));
    const rowT = el('label', 'hk-row');
    rowT.append(el('span', '', '制限時間'), tm);
    box.append(rowT, row1);
    const pk = selectEl([[1, '1つ'], [2, '2つ']], prefs.pucks === 2 ? 2 : 1);
    const rowP = el('label', 'hk-row');
    rowP.append(el('span', '', 'パック'), pk);
    box.append(rowP);
    const gk = selectEl(Object.entries(GOAL_SIZES).map(([k, v]) => [k, v.name]), goalKeyOf(prefs.goal));
    const rowG = el('label', 'hk-row');
    rowG.append(el('span', '', 'ゴールの広さ'), gk);
    box.append(rowG);
    const bk = selectEl([['off', 'なし'], ['on', 'あり']], prefs.block === 'on' ? 'on' : 'off');
    const rowB = el('label', 'hk-row');
    rowB.append(el('span', '', 'じゃまブロック'), bk);
    box.append(rowB);
    const mk = selectEl(Object.entries(MALLET_SIZES).map(([k, v]) => [k, v.name]), malletKeyOf(prefs.mallet));
    const rowM = el('label', 'hk-row');
    rowM.append(el('span', '', 'マレットの大きさ'), mk);
    box.append(rowM);
    let lv;
    if (opts.mode === 'cpu') {
      lv = selectEl(Object.entries(CPU_LEVELS).map(([k, v]) => [k, v.name]), CPU_LEVELS[prefs.level] ? prefs.level : 'weak');
      const row2 = el('label', 'hk-row');
      row2.append(el('span', '', 'CPU の強さ'), lv);
      box.append(row2);
    }
    const note = el('p', 'hk-note');
    box.append(note);
    // 人数を変えたら、盤の形と説明をその場で切り替えて見せる
    const showPlayers = () => {
      n = pl && [3, 4].includes(Number(pl.value)) ? Number(pl.value) : 2;
      goalKey = goalKeyOf(gk.value);
      blockOn = bk.value === 'on';
      malletKey = malletKeyOf(mk.value);
      T = table(n, goalKey, blockOn, malletKey);
      pucks = Number(pk.value) === 2 ? 2 : 1;
      row1.style.display = timeOf(tm.value) > 0 ? 'none' : ''; // 時間で終わるときは「何点で」を使わない
      resetState();
      ptsLabel.textContent = n >= 3 ? '何点取られたら終わり' : '何点先取';
      note.textContent = opts.mode !== 'cpu'
        ? '下の人が赤、上の人が青です。それぞれ自分の側の画面を指で動かします。'
        : n >= 3
          ? 'あなたは下の赤です。自分のゴール（下）を守りながら、ほかの人のゴールへパックを入れてください。失点のいちばん少ない人の勝ちです。'
          : 'あなたは下の赤です。指（パソコンはマウス）でマレットを動かして、パックを上のゴールへ入れてください。';
      resize();
    };
    if (pl) pl.onchange = showPlayers;
    pk.onchange = showPlayers;
    gk.onchange = showPlayers; // ゴールの幅もその場で盤に描いて見せる
    bk.onchange = showPlayers; // じゃまブロックも
    mk.onchange = showPlayers; // マレットの大きさも
    tm.onchange = showPlayers;
    box.append(btn('始める', 'primary', () => {
      target = Number(pts.value);
      limit = timeOf(tm.value);
      if (lv) level = CPU_LEVELS[lv.value];
      savePrefs({ points: target, level: lv?.value ?? prefs.level, players: pl ? n : prefs.players, pucks, goal: goalKey, block: blockOn ? 'on' : 'off', mallet: malletKey, time: limit });
      startLocal();
    }));
    panel.append(box);
    showPlayers();
    status.innerHTML = `<div class="status-main">${opts.mode === 'cpu' ? 'CPU と対戦' : 'この画面で2人で'}</div>`;
  }

  function showOver() {
    panel.innerHTML = '';
    const row = el('div', 'hk-actions');
    if (online) {
      if (opts.me >= 0) row.append(btn('もう一回', 'primary', () => onlineRestart()));
    } else {
      row.append(btn('もう一回', 'primary', () => startLocal()), btn('設定を変える', 'secondary', () => showSetup()));
    }
    panel.append(row);
    resize(); // 上にボタンが増えた分、盤を縮めて画面に収める
  }

  function scoreHtml() {
    if (n === 2) return `<b style="color:${COLORS[0]}">${st.score[0]}</b> − <b style="color:${COLORS[1]}">${st.score[1]}</b>`;
    return '失点 ' + seats().map((p) => `<b style="color:${COLORS[p]}">${st.score[p]}</b>`).join(' ・ ');
  }

  function showStatus() {
    if (online) {
      let main = scoreHtml();
      if (st.over) {
        const me = opts.me;
        const r = st.over.rank;
        if (me < 0) main = `${seats().filter((p) => r[p] === 1).map(seatName).join('と')}の勝ち！`;
        else if (r[me] === 1) main = 'あなたの勝ち！🎉';
        else main = n === 2 ? 'あなたの負け…' : `あなたは${r[me]}位`;
      } else if (!net.started) main = n === 2 ? '相手を待っています…' : 'ほかの人を待っています…';
      const lag = net.rtt === null ? '測っています…' : `往復 ${Math.round(net.rtt)}ms（直近10回の最大 ${Math.round(net.rttMax)}ms）`;
      const quiet = net.quietShown ? `・<b>${n === 2 ? '相手' : 'ほかの人'}の応答がありません</b>` : '';
      const who = seats().map((p) => `<span class="nowrap"><span style="color:${COLORS[p]}">${PLAYERS[p]}</span> ${seatName(p)}</span>`).join(' ／ ');
      if (!st.over && net.started) main += timeHtml();
      status.innerHTML = `<div class="status-main">${main}</div><div class="status-sub">${who}・${goalText()}<br>通信の遅れ: ${lag}${quiet}</div>`;
      return;
    }
    const sub = opts.mode === 'cpu' ? `CPU${n >= 3 ? ` ${n - 1}人` : ''}（${level.name}）と対戦・${goalText()}` : `この画面で2人で・${goalText()}`;
    status.innerHTML = `<div class="status-main">${st.over ? st.banner : scoreHtml() + (playing ? timeHtml() : '')}</div><div class="status-sub">${sub}</div>`;
  }

  /* ---------- オンライン（試作） ---------- */

  // owners = パックごとの持ち主の席。handed = パックごとの、自分が持ち主を渡した席（受け取ったと分かるまでパックの位置を送り続ける）。
  // said = 席 → その席を動かしている端末が思っているパックごとの持ち主。heard = 席 → 最後にその席の端末から届いた時刻。
  // ep = 「もう一回」の回数（点数は ep ではなく st.lost で合わせる）。ver = パックごとの受け渡しの番号・saidV = said のときの番号（先頭の CLASH_MS の下）
  const startOwners = () => (pucks === 2 ? [0, 1] : [0]);
  const net = {
    started: false, owners: startOwners(), ep: 0, lastSend: 0, lastPing: 0, rtt: null, rttMax: 0, rtts: [], handed: startOwners().map(() => -1), pred: startOwners().map(() => null), said: {}, heard: {},
    lastHi: 0, quietShown: false, id: Math.random().toString(36).slice(2),
    ver: startOwners().map(() => 0), top: startOwners().map(() => 0), saidV: {},
    drv: {}, // 席 → その席を動かしている端末が動かしている席の一覧（settleOwners）
    clash: [], // パックごとの、持ち主の食い違い { key: 食い違いの形, at: 見つけた時刻 }（settleOwners）
    mt: {}, // 席 → ほかの端末のマレットを動かす途中 { fx, fy: 動き始めの位置, t0: 動き始め, dur: かける時間, at: 最後に届いた時刻 }（towardMallet）
  };
  // 待つ相手: 自分以外の人の席（CPU の席は待たない）
  const needed = () => seats().filter((p) => p !== opts.me && !botSeats().includes(p));
  function checkStart() {
    if (net.started) return;
    const ok = driven().length ? needed().every((p) => net.heard[p]) : Object.keys(net.heard).length > 0;
    if (ok) { net.started = true; showStatus(); }
  }

  function onlineReset(ep) {
    net.ep = ep;
    net.owners = startOwners();
    net.handed = net.owners.map(() => -1);
    net.pred = net.owners.map(() => null);
    net.ver = net.owners.map(() => 0);
    net.top = net.owners.map(() => 0);
    net.said = {};
    net.saidV = {};
    net.drv = {};
    net.clash = [];
    net.mt = {};
    st.flash = null;
    st.lost = Array(n).fill(0);
    st.goalPuck = Array(n).fill(0);
    st.score = Array(n).fill(0);
    st.over = null;
    st.played = 0;
    st.timeUp = false;
    st.pucks = startPucks();
    // マレットも始めの位置から（前の試合の終わりの位置のままにしない。2026-11-19 の Codex の点検）
    st.mallets = seats().map(T.home);
    targets = seats().map((p) => ({ ...T.home(p) }));
    cpuGoal = seats().map((p) => ({ ...T.home(p) }));
    st.banner = '';
    st.bannerT = 0;
    st.pause = 0.8;
    panel.innerHTML = '';
    resize();
    showStatus();
  }
  function onlineRestart() {
    const ep = net.ep + 1;
    opts.send({ k: 'restart', ep }, true);
    onlineReset(ep);
  }
  // 届いたパックの位置を、通信の遅れの半分だけ先へ進める（壁の跳ね返りだけ見る）
  function advance(p, sec) {
    const q = { ...p };
    const steps = Math.min(120, Math.ceil(sec / STEP));
    for (let i = 0; i < steps; i++) if (T.step(q, [], sec / steps) !== null) break;
    return q;
  }
  const lead = () => (net.rtt ?? 100) / 2000;
  // パック p が、このまま進むと何秒後にゴールへ入るか（GOAL_NEAR 秒のうちに入らなければ null）
  function toGoal(p) {
    const q = { ...p };
    for (let t = STEP; t < GOAL_NEAR; t += STEP) if (T.step(q, [], STEP) !== null) return t;
    return null;
  }

  // 失点の知らせ（ゴールの知らせと、毎回の位置の知らせの両方に付いている）を合わせる。
  // 席 c の失点を増やすのは席 c を動かしている端末だけなので、大きい方を取れば全員そろう
  // （パック2つで別々の端末がほぼ同時に決めても、片方が消えない。再読み込みした端末もここで追いつく）
  // 決着したあとも合わせる（2026-11-16 の Codex の点検）: 決着の1点と同時にほかの端末で決まった失点（6対6から2台がほぼ同時に自分の陣地で決められた）が
  // あとから届いたら、点数と順位だけ全員と同じに直す（パックは置き直さない）。前は読み捨てていて、Aの画面は「Bの勝ち」・Bの画面は「Aの勝ち」のままだった。
  // 決着したあとは新しいゴールが起きないので、ここで増えるのは行き違った失点だけ。
  // 制限時間の延長（同点で次の1点まで）で同じことが起きると、合わせた点はまた同点になる。そのときは決着を取り消して延長を続ける
  // （2026-11-16 の Codex の点検。前は決着のままで、2台とも「あなたの負け」が残り、試合も再開しなかった）。入れられたパックは下のふつうの合わせ方で置き直す
  const bumpVer = (i) => { net.ver[i] = net.top[i] = Math.max(net.top[i], net.ver[i]) + 1; };
  // vs = 送ってきた端末の受け渡しの番号。置き直したパックの番号を合わせる（同時のゴールは両方の端末が大きい方にそろう）
  function mergeLost(l, gi, vs) {
    if (!Array.isArray(l) || l.length !== n) return;
    if (st.over) {
      const late = lateOver(n, st.lost, l, limit, target);
      if (!late) return;
      if (late.over) {
        st.lost = late.lost;
        st.score = scoreOf(n, st.lost);
        if (late.over.rank.join() !== st.over.rank.join()) { st.over = late.over; finish(); }
        showStatus();
        return;
      }
      st.over = null;
      panel.innerHTML = ''; // 「もう一回」を消す
      resize();
    }
    let changed = null;
    for (let c = 0; c < n; c++) {
      const v = l[c];
      if (!Number.isInteger(v) || v <= st.lost[c]) continue;
      st.lost[c] = v;
      changed = c;
      const i = Array.isArray(gi) && Number.isInteger(gi[c]) && gi[c] >= 0 && gi[c] < st.pucks.length ? gi[c] : 0;
      st.goalPuck[c] = i;
      if (Number.isInteger(vs?.[i])) net.ver[i] = Math.max(net.ver[i], vs[i]);
      // 同時のゴール（2026-11-16）: 送ってきた端末がまだ知らない、同じパックでのほかの席 d の失点がある（2台がほぼ同時に自分の陣地で決められた）なら、
      // 届いた順によらず番号の小さい席の陣地に置く（d が小さければ、d の失点で置いたままにする）
      const rival = seats().find((d) => d !== c && st.goalPuck[d] === i && Number.isInteger(l[d]) && l[d] < st.lost[d]);
      if (rival !== undefined && rival < c) continue;
      serveAt(c, i);
      net.owners[i] = c;
      net.handed[i] = -1;
      net.pred[i] = null;
    }
    if (changed !== null) afterGoal(changed);
  }

  function receive(d) {
    if (!d || typeof d !== 'object') return;
    const by = Array.isArray(d.c) ? d.c.filter((p) => Number.isInteger(p) && p >= 0 && p < n) : [];
    const now = performance.now();
    for (const p of by) net.heard[p] = now;
    checkStart();
    const dv = driven();
    if (d.k === 'hi' && dv.length && by.length && !d.ack) opts.send({ k: 'hi', ack: true, c: dv });
    if (d.k === 'ping' && dv.length && d.id !== net.id) opts.send({ k: 'pong', t: d.t, to: d.id });
    if (d.k === 'pong' && d.to === net.id) {
      const r = performance.now() - d.t;
      // 直近10回の中央値と最大（つながった直後の大きな値を引きずらないように）
      net.rtts = [...net.rtts.slice(-9), r];
      const sorted = net.rtts.slice().sort((a, b) => a - b);
      net.rtt = sorted[Math.floor(sorted.length / 2)];
      net.rttMax = sorted.at(-1);
      showStatus();
    }
    if (d.k === 'restart' && d.ep > net.ep) onlineReset(d.ep);
    if (d.k === 'goal' && d.ep === net.ep) mergeLost(d.l, d.gi, d.v);
    if (d.k === 'timeup' && d.ep === net.ep) setTimeUp();
    if (d.k === 's' && by.length) {
      // ほかの端末が「もう一回」を始めていた（知らせが落ちた・こちらが途中で再読み込みした）
      if (d.ep > net.ep) onlineReset(d.ep);
      if (d.ep !== net.ep) return;
      // マレットの位置は試合の番号を合わせてから受け取る（前の試合の位置で動かさない・始め直しで受け取った位置を消さない。2026-11-24 の Codex の点検）
      if (Array.isArray(d.m)) for (const e of d.m) if (Array.isArray(e) && by.includes(e[0]) && !dv.includes(e[0])) towardMallet(e[0], e[1], e[2], now);
      mergeLost(d.l, d.gi, d.v);
      if (d.tu) setTimeUp(); // 時間切れの知らせが落ちていた（失点を合わせてから決着を見る）
      const os = Array.isArray(d.o) ? d.o : [];
      const vs = net.ver.map((v, i) => (Number.isInteger(d.v?.[i]) ? d.v[i] : v)); // 番号の無い前の版の端末からの知らせは、古いと見ない
      for (const p of by) { net.said[p] = os; net.saidV[p] = vs; net.drv[p] = by; } // その端末がいま誰を持ち主だと思っているか・どの席を動かしているか
      vs.forEach((v, i) => { net.top[i] = Math.max(net.top[i], v); });
      receivePucks(d, os, vs, by, dv);
      // 自分が持ち主のままなら、進んだ番号に追いつく（位置の付いていない知らせでも）
      net.owners.forEach((o, i) => { if (dv.includes(o) && !net.pred[i]) net.ver[i] = Math.max(net.ver[i], vs[i]); });
    }
  }

  // 位置の知らせのうちパックの分。os = 送ってきた端末の思う持ち主・vs = その受け渡しの番号・by = その端末が動かしている席
  function receivePucks(d, os, vs, by, dv) {
    if (!Array.isArray(d.p)) return;
    d.p.forEach((e, i) => {
      if (!Array.isArray(e) || i >= st.pucks.length) return;
      const o = os[i];
      const pr = net.pred[i];
      if (vs[i] < (pr ? pr.ver : net.ver[i])) return; // 受け渡しの前に送られた古い知らせ（先取りの間は、先取りする前の番号と比べる）
      // 同じ番号で互いに渡し合った（まん中でほぼ同時に打ち返した）: 席の小さい側の渡しを勝ちにする（どちらも受け取ると、約1秒2台とも持ち主になる）
      if (!pr && vs[i] === net.ver[i] && dv.includes(o) && by.includes(net.owners[i]) && unheard(i) && Math.min(...dv) < Math.min(...by)) return;
      if (pr && dv.includes(net.owners[i]) && by.includes(pr.from)) {
        if (dv.includes(o)) { net.pred[i] = null; net.ver[i] = Math.max(net.ver[i], vs[i]); } // 前の持ち主が、こちらへ渡したと分かった
        else { // 前の持ち主がまだ自分の陣地で持っている（向こうで打ち返していた）か、ほかの席へ渡した: 譲る（届く途中の古い位置なら何もしない）
          const next = advance({ x: e[0], y: e[1], vx: e[2], vy: e[3] }, lead() * 1.5);
          if (Number.isInteger(o) && o >= 0 && o < n && (o !== pr.from || T.zone(next) === o)) {
            net.owners[i] = o;
            net.ver[i] = vs[i];
            net.pred[i] = null;
            setPuck(i, advance({ x: e[0], y: e[1], vx: e[2], vy: e[3] }, lead()));
          }
          return;
        }
      }
      // 持ち主を渡された・持ち主から位置が届いた（自分が持ち主の間は、ほかから届いた位置を使わない）
      if (!dv.includes(net.owners[i]) && (dv.includes(o) || by.includes(o))) {
        net.owners[i] = o;
        net.ver[i] = vs[i];
        setPuck(i, advance({ x: e[0], y: e[1], vx: e[2], vy: e[3] }, lead()));
      }
    });
  }

  // 持ち主の食い違いを直す（2026-11-16。先頭の CLASH_MS の説明）。ほかの端末の知らせ（said・drv）と自分の思う持ち主が、次のどちらかのまま待ち時間を過ぎたら直す:
  //   - 2台とも自分（の席）が持っていると思っている: 席の番号の小さいほうが持ち、もう1台は譲る（譲った端末は、持ち主から届く位置を使う）。
  //   - 自分は席 o が持っていると思っているのに、o の端末は自分の席のどれも持っていないと思っている（だれも動かしていない）:
  //     端末の席の番号の小さいほうが引き取る（パックが相手の陣地にあれば、いつもの渡し方ですぐ相手へ渡る）。
  // どちらも番号で決めるので、2台が同時に直しても片方だけが動く。いつもの渡し方・先取りの途中（通信の遅れの間）は待ち時間のうちに片付くので触らない
  function settleOwners(dv) {
    const now = performance.now();
    const wait = Math.max(CLASH_MS, (net.rttMax || 0) * 1.5 + 200);
    const fresh = (p) => now - (net.heard[p] ?? -Infinity) < 1000 && Array.isArray(net.said[p]);
    const mine = Math.min(...dv);
    for (let i = 0; i < st.pucks.length; i++) {
      const o = net.owners[i];
      let key = null;
      let to = null; // 直すときの持ち主（null は相手が直すのを待つ）
      if (dv.includes(o)) {
        for (let p = 0; p < n && key === null; p++) {
          if (dv.includes(p) || !fresh(p)) continue;
          const t = net.said[p][i];
          if (Number.isInteger(t) && t !== o && (net.drv[p] ?? [p]).includes(t)) { key = `both:${o}:${t}`; if (t < o) to = t; }
        }
      } else if (Number.isInteger(o) && o >= 0 && o < n && fresh(o)) {
        const theirs = net.drv[o] ?? [o];
        const t = net.said[o][i];
        if (!theirs.includes(t)) {
          key = `none:${o}:${t}`;
          if (mine < Math.min(...theirs)) { const z = T.zone(st.pucks[i]); to = dv.includes(z) ? z : mine; }
        }
      }
      const c = net.clash[i];
      if (key === null) { net.clash[i] = null; continue; }
      if (c?.key !== key) { net.clash[i] = { key, at: now }; continue; }
      if (to === null || now - c.at < wait) continue;
      net.owners[i] = to;
      // 引き取るときは番号を進める。譲るときは、譲る相手の番号に合わせる
      if (dv.includes(to)) bumpVer(i);
      else net.ver[i] = net.saidV[to][i];
      net.handed[i] = -1;
      net.pred[i] = null;
      net.clash[i] = null;
    }
  }

  // ほかの端末のマレットの位置が届いた: いまの見た目の位置から届いた位置まで、届く間隔の見込み（dur）をかけて動かす（先頭の MLERP_MIN の説明。動かすのは glideMallets）
  function towardMallet(p, x, y, now) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !st.mallets[p]) return;
    const k = net.mt[p];
    const gap = k ? Math.min(MLERP_MAX, Math.max(MLERP_MIN, now - k.at)) : SEND_IDLE_MS;
    net.mt[p] = { fx: st.mallets[p].x, fy: st.mallets[p].y, t0: now, dur: k ? k.dur * 0.7 + gap * 0.3 : gap, at: now };
    targets[p] = { x, y };
  }
  // ほかの端末のマレットを、動き始めの位置から届いた位置までの途中に置く（当たりには使わない。CPU の狙い選びはこの位置を見る＝先頭の説明）。動かした席の一覧を返す
  function glideMallets(dv, dt) {
    const t = performance.now();
    const done = [];
    for (let p = 0; p < n; p++) {
      const k = net.mt[p];
      if (dv.includes(p) || !k) continue;
      const m = st.mallets[p];
      const a = Math.min(1, (t - k.t0) / k.dur);
      let { x, y } = T.clamp(p, k.fx + (targets[p].x - k.fx) * a, k.fy + (targets[p].y - k.fy) * a);
      if (T.keep) ({ x, y } = T.keep(p, x, y));
      m.vx = dt > 0 ? (x - m.x) / dt : 0;
      m.vy = dt > 0 ? (y - m.y) / dt : 0;
      m.x = x;
      m.y = y;
      done.push(p);
    }
    return done;
  }

  // 届いた位置に直す。計算に使う位置はすぐ直し、描く位置は前の見た目から OFFSET_T 秒ほどでなめらかに寄せる（遠くても飛び移らない）
  function setPuck(i, next) {
    const q = st.pucks[i];
    if (q) { next.ox = q.x + (q.ox ?? 0) - next.x; next.oy = q.y + (q.oy ?? 0) - next.y; }
    st.pucks[i] = next;
  }

  // この端末が動かしている席 c が、パック i を入れられた（オンライン）
  function conceded(c, i, dv) {
    st.lost[c]++;
    st.goalPuck[c] = i;
    serveAt(c, i);
    net.owners[i] = c;
    bumpVer(i);
    net.handed[i] = -1;
    net.pred[i] = null;
    opts.send({ k: 'goal', ep: net.ep, v: net.ver.slice(), l: st.lost.slice(), gi: st.goalPuck.slice(), c: dv }, true);
    afterGoal(c);
  }

  function onlineTick(dt, now) {
    const dv = driven();
    const fade = Math.exp(-dt / OFFSET_T);
    for (const q of st.pucks) if (q.ox || q.oy) {
      const off = Math.hypot(q.ox ?? 0, q.oy ?? 0), g = q.goal !== undefined ? 0.01 : off > 0.05 ? toGoal(q) : null;
      const k = g === null ? fade : Math.min(fade, Math.max(Math.exp((-3 * dt) / g), 1 - (HURRY * dt) / off));
      q.ox = (q.ox ?? 0) * k; q.oy = (q.oy ?? 0) * k;
      if (off * k < 0.002) { q.ox = 0; q.oy = 0; }
    }
    for (let i = 0; i < st.pucks.length; i++) if (net.pred[i] && performance.now() - net.pred[i].at > PRED_MS) net.pred[i] = null;
    if (dv.length) {
      if (!net.started && now - net.lastHi > 500) { net.lastHi = now; opts.send({ k: 'hi', c: dv }); }
      // 遅れを測る合図の時刻は performance.now()（描き替えの時刻 now は古いことがあり、遅れが大きく出る）
      if (now - net.lastPing > PING_MS * Math.max(1, needed().length)) { net.lastPing = now; opts.send({ k: 'ping', t: performance.now(), id: net.id }); }
      const t = performance.now();
      const quiet = net.started && needed().some((p) => t - (net.heard[p] ?? 0) > 3000);
      if (quiet !== net.quietShown) { net.quietShown = quiet; showStatus(); }
    }
    checkStart();
    if (net.started && dv.length && !st.over) settleOwners(dv);
    tickBanner(dt);
    const bots = cpuSeats();
    runCpus(dt, bots);
    const steps = Math.ceil(dt / STEP);
    const ev = { hit: 0, wall: 0 }; // ほかの陣地ではマレットの当たりを計算しないので、ほかの人が打った音は鳴らない（壁の音だけ）
    const glided = st.over ? [] : glideMallets(dv, dt); // ほかの端末のマレット（位置が1回でも届いた席）は届いた位置どうしの間を動かす
    for (let s = 0; s < steps; s++) {
      const h = dt / steps;
      // ほかの端末のマレットで、まだ位置が届いていない席は始めの位置へなめらかに
      if (!st.over) for (let p = 0; p < n; p++) if (!glided.includes(p)) moveMallet(st.mallets[p], p, targets[p], !dv.includes(p) ? MALLET_V * 2 : bots.includes(p) ? level.speed : MALLET_V, h, T.clamp, T.keep); // 決着したあとは動かさない
      if (!net.started || st.over || st.pause > 0) continue;
      // パックどうしは、両方ともこの端末が動かしているときだけぶつける（片方がほかの端末のときは、すり抜ける）。壁より先に見る
      bumpPucks(ev, st.pucks.map((_, i) => i).filter((i) => dv.includes(net.owners[i]) && st.pucks[i].goal === undefined)); // ゴールに入って待っているパック（下の q.goal）は、後ろから来たパックを弾かない
      for (let i = 0; i < st.pucks.length && !st.over; i++) {
        const q = st.pucks[i];
        if (!dv.includes(net.owners[i])) {
          if (T.step(q, [], h, ev) !== null) { q.vx = 0; q.vy = 0; } // ほかの陣地のゴールの判定はその陣地の端末に任せる
          // 先取り: 見込みの動きで自分の陣地に入ってきたら、渡す知らせを待たずに持ち主になる（自分のマレットで打てるように）
          const z = T.zone(q);
          if (dv.includes(z) && net.owners[i] >= 0) { net.pred[i] = { from: net.owners[i], at: performance.now(), ver: net.ver[i] }; net.owners[i] = z; bumpVer(i); net.handed[i] = -1; }
          continue;
        }
        const c = q.goal ?? T.step(q, dv.map((p) => st.mallets[p]), h, ev);
        if (c !== null && Math.hypot(q.ox ?? 0, q.oy ?? 0) > GOAL_OFF && (!limit || st.timeUp || st.played + GOAL_WAIT < limit)) { // 描いたパックが、まだゴールの口に着いていない
          q.wait = (q.wait ?? 0) + h;
          if (q.wait < GOAL_WAIT) { q.goal = c; q.vx = 0; q.vy = 0; continue; }
        }
        if (c !== null) { conceded(c, i, dv); continue; } // この端末が動かしている陣地のゴールに入った（＝決められた）
        const z = T.zone(q);
        if (z !== net.owners[i]) {
          net.owners[i] = z;
          bumpVer(i);
          if (!dv.includes(z)) { net.handed[i] = z; net.pred[i] = null; sendState(now, true, dv); } // 先取りのまま打ち返したときも、もう自分は持っていない
        }
      }
      tickClock(h);
    }
    bumpSound(ev);
    const holding = net.owners.some((o, i) => dv.includes(o) || unheard(i));
    // ev.hit は、この端末が動かしているマレットが、この端末が持っているパックを打った強さ（パックどうしの当たり（bumpPucks）も入る。すぐ送る。先頭の HIT_GAP_MS の説明。
    // HIT_GAP_MS があるので、すぐ送る分を足しても1秒8通の内に収まる）
    const hitNow = ev.hit > HIT_SEND && now - net.lastSend >= HIT_GAP_MS;
    if (dv.length && (hitNow || now - net.lastSend >= (holding ? SEND_MS : SEND_IDLE_MS))) sendState(now, false, dv);
  }

  // パック i を渡した相手が、まだ受け取ったと言っていない
  const unheard = (i) => { const o = net.owners[i]; return net.handed[i] === o && !(net.said[o]?.[i] === o && net.saidV[o][i] >= net.ver[i]); };
  function sendState(now, handoff, dv) {
    net.lastSend = now;
    const d = { k: 's', ep: net.ep, o: net.owners.slice(), v: net.ver.slice(), c: dv, m: dv.map((p) => [p, r4(st.mallets[p].x), r4(st.mallets[p].y)]), l: st.lost.slice(), gi: st.goalPuck.slice() };
    // パックの位置を付けるのは、自分が持ち主のとき・持ち主を渡したのに相手がまだ受け取っていないとき
    // （渡す知らせが1通落ちても、次の送信で渡し直せるように）
    const ps = st.pucks.map((q, i) => {
      const o = net.owners[i];
      const send = dv.includes(o) || unheard(i);
      return send ? [r4(q.x), r4(q.y), r4(q.vx), r4(q.vy)] : null;
    });
    if (ps.some(Boolean)) d.p = ps;
    if (st.timeUp) d.tu = 1;
    opts.send(d, handoff);
  }

  /* ---------- まわす ---------- */

  let last = performance.now();
  function tick(now) {
    const dt = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    if (online) onlineTick(dt, now);
    else localTick(dt);
  }
  function frame(now) {
    if (!alive) return;
    tick(now);
    if (n === 2) drawRect(ctx, view, st, toScreen, { rotateTop: opts.mode === 'two', flip, goal: T.goal, block: T.block, rm: T.rm });
    else drawHex(ctx, view, st, toScreen, T.goal, T.block, T.rm, T.geo);
    keepTrail(now);
    drawReplay(now);
    raf = requestAnimationFrame(frame);
  }

  /* ---------- 決まった瞬間をもう一度（2026-11-19 の UI・UX の10回目。本人が決めたことは hockey.md） ---------- */
  // 描いたパックの位置を直前の1秒ぶん覚えておき、ゴールが決まったら、ゴールのあとの止まっている間（GOAL_PAUSE）に、直前 REPLAY_SPAN 秒の通り道を
  // その長さに引き伸ばして（半分ほどの速さで）金色の跡と半透明のパックで流す。どの端末も自分が描いた位置で流す（送らない。対局には関わらない）。
  // Claude の判断: パック1つのときは盤を少し暗くする。パック2つ（止めずに続ける）のときは、もう1つが動いているので暗くしない。
  // 決着のゴールでは流さない（結果の表示がすぐ出るため）。盤を押すと飛ばす。動きを減らす設定の端末では流さない
  const REPLAY_SPAN = 0.7;
  const trail = []; // { t, p: [[x, y] | null …] }
  let replay = null; // { frames, t0, dur, dim }
  function keepTrail(now) {
    // パック2つは止めずに続けるので、流している間も覚える（流している間に次のゴールが決まったら、そのゴールの分を流し直す。2026-11-19 の Codex の点検）
    if ((replay && replay.dim) || st.over || st.pause > 0) return;
    trail.push({ t: now, p: st.pucks.map((q) => (q ? [q.x + (q.ox ?? 0), q.y + (q.oy ?? 0)] : null)) }); // 描いた位置（計算の位置だと、ほかの人が打った所で流し直しのパックが飛んだ。2027-01-01）
    while (trail.length && now - trail[0].t > 1000) trail.shift();
  }
  function startReplay() {
    const now = performance.now();
    const frames = trail.filter((f) => now - f.t <= REPLAY_SPAN * 1000);
    trail.length = 0;
    replay = null; // 前のゴールの分が流れている途中なら、やめる（下で作れなければ何も流さない）
    if (frames.length < 4 || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    replay = { frames, t0: now, dur: GOAL_PAUSE * 1000, dim: pucks === 1 };
  }
  canvas.addEventListener('pointerdown', () => { replay = null; });
  // 盤を暗くする。3人・4人の盤は canvas の四隅が透けているので、盤の形（縁の外側まで）と、縁の外へはみ出して光っているゴールにだけ重ねる（全部を塗ると灰色の四角に見えた。2027-01-02）。
  // 塗り方を source-atop にすれば1行で済むが、描く時間が2倍以上になった
  function shade() {
    const g = T.geo;
    ctx.fillStyle = 'rgba(0, 0, 0, .3)';
    if (!g) { ctx.fillRect(0, 0, view.w, view.h); return; }
    const path = (pts) => pts.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](...toScreen(x, y)));
    const R = g.R * (1 + 0.015 / g.A);
    ctx.beginPath();
    path(Array.from({ length: 2 * g.n }, (_, k) => dir(90 - (g.step * 3) / 4 + (g.step / 2) * k)).map((v) => [v.x * R, v.y * R]));
    if (st.flash) { // 盤の形と同じ向きに回す（逆に回すと、重なった所が抜ける）
      const u = seatDir(st.flash.c, g);
      path([[0, -1], [0.035, -1], [0.035, 1], [0, 1]].map(([r, k]) => [u.x * (g.A + r) - u.y * k * (T.goal / 2), u.y * (g.A + r) + u.x * k * (T.goal / 2)]));
    }
    ctx.fill();
  }
  function drawReplay(now) {
    if (!replay) return;
    const k = Math.max(0, (now - replay.t0) / replay.dur); // now はその描き替えの始めの時刻で、ゴール（t0）より少し前のことがある
    if (k >= 1 || st.over) { replay = null; return; }
    const F = replay.frames;
    const at = k * (F.length - 1);
    const i0 = Math.floor(at);
    const f = at - i0;
    ctx.save();
    if (replay.dim) shade();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let j = 0; j < F[0].p.length; j++) {
      const pts = [];
      for (let i = 0; i <= Math.min(i0 + 1, F.length - 1); i++) {
        const q = F[i].p[j];
        if (!q) continue;
        if (i === i0 + 1) { const a = F[i0].p[j]; if (a) pts.push(toScreen(a[0] + (q[0] - a[0]) * f, a[1] + (q[1] - a[1]) * f)); } else pts.push(toScreen(q[0], q[1]));
      }
      if (pts.length < 2) continue;
      ctx.strokeStyle = 'rgba(242, 194, 48, .85)';
      ctx.lineWidth = Math.max(3, view.s * 0.022);
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      const [x, y] = pts.at(-1);
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#222';
      ctx.beginPath();
      ctx.arc(x, y, R_P * view.s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f2c230';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(Math.max(12, view.s * 0.05))}px sans-serif`;
    ctx.shadowColor = 'rgba(0, 0, 0, .6)';
    ctx.shadowBlur = 3;
    ctx.textAlign = 'left'; // 盤を描いたときの中央ぞろえのままだと、印の左半分が盤の外へ切れた（2027-01-01）
    const g = T.geo; // 3人・4人の盤は、上の辺の左の角を四角い盤の左上と見る（canvas の左上は盤の外。盤は席の数だけ回しても同じ形。2027-01-02）
    const mx = 10 + (g ? view.w / 2 - g.A * Math.tan((g.step * Math.PI) / 720) * view.s : 0);
    const my = Math.max(20, view.s * 0.07) + (g ? view.h / 2 - (g.A - 0.02) * view.s : 0);
    if (!replay.dim) { ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0, 0, 0, .6)'; ctx.strokeText('◀◀', mx, my); } // 暗くしないとき（パック2つ）は、明るい地に白い印が見えないので縁を付ける（2027-01-01）
    ctx.fillText('◀◀', mx, my);
    ctx.restore();
  }
  // 画面が隠れて描き替えが止まっても（ほかのアプリへ切り替えたときなど）、オンラインでは位置のやり取りを続ける
  const backup = setInterval(() => {
    const now = performance.now();
    if (alive && online && now - last > 120) tick(now);
  }, 50);

  resize();
  if (online) {
    if (opts.me < 0) panel.append(el('p', 'hk-note', '観戦中です。'));
    else panel.append(el('p', 'hk-note', 'オンラインは試作です。上の通信の遅れの数字と、打ったときの感触を教えてください。'));
    showStatus();
  } else showSetup();
  raf = requestAnimationFrame(frame);

  return {
    receive,
    rename(list) { // 名前が変わった（main.js の renderLive）
      if (opts.names?.join('\n') === list.join('\n')) return;
      opts.names = list;
      showStatus();
    },
    destroy() {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(backup);
      window.removeEventListener('resize', resize);
    },
  };
}

const r4 = (v) => Math.round(v * 10000) / 10000;
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export default {
  id: 'hockey',
  name: 'エアホッケー',
  icon: '🏒',
  desc: 'マレットでパックを打ち合う。CPU と、または同じ画面で2人で。3人（六角形の盤）・4人（八角形の盤）も。オンラインは試作',
  ready: true,
  live: true,
  players: PLAYERS,
  // 詳細設定の人数（2・3人）。待合室の席の数になる。3人のときだけ CPU を選べる
  seatCount(rules) { return rules?.players === 3 || rules?.players === 4 ? rules.players : 2; },
  liveCpu(rules) { return rules?.players === 3 || rules?.players === 4; },
  settings: [
    { key: 'players', label: '人数', desc: '3人は六角形・4人は八角形の盤で、人が足りなければ CPU が入る', def: 2, choices: [[2, '2人'], [3, '3人'], [4, '4人']] },
    { key: 'points', label: '何点で終わり', desc: '2人は先にこの点を取った方の勝ち。3人は誰かがこの数だけ入れられたら終わりで、失点の少ない人の勝ち（制限時間を決めたときは使わない）', def: 7, choices: POINTS.map((p) => [p, `${p}点`]) },
    { key: 'time', label: '制限時間', desc: '決めると、点数でなく時間で終わる。時間が来たとき点の多い方（3人は失点の少ない人）の勝ち。同点なら次の1点で決まる', def: 0, choices: TIMES.map((t) => [t, t ? clockText(t) : '決めない']) },
    { key: 'goal', label: 'ゴールの広さ', desc: 'ひろいほど点が入りやすく、1試合が短くなる（全員のゴールが同じ広さ）', def: 'normal', choices: Object.entries(GOAL_SIZES).map(([k, v]) => [k, v.name]) },
    { key: 'block', label: 'じゃまブロック', desc: '盤の真ん中に、パックが跳ね返る動かないブロックを置く', def: 'off', choices: [['off', 'なし'], ['on', 'あり']] },
    { key: 'mallet', label: 'マレットの大きさ', desc: '全員（CPU も）のマレットの大きさ。大きいほど守りやすく打ちやすい', def: 'normal', choices: Object.entries(MALLET_SIZES).map(([k, v]) => [k, v.name]) },
    { key: 'pucks', label: 'パック', desc: '2つにすると、2つのパックで同時に打ち合う（パックどうしもぶつかる。ゴールしても止まらずに続く）', def: 1, choices: [[1, '1つ'], [2, '2つ']] },
    { key: 'level', label: 'CPU の強さ', desc: '3人・4人で CPU が入るとき', def: 'weak', choices: Object.entries(CPU_LEVELS).map(([k, v]) => [k, v.name]) },
  ],
  mount,
};
