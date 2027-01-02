// 遊べるゲームの一覧。新しいゲームはここに足す。
//
// 盤のゲーム（2人用。詳細設定で3〜4人にできるものもある。どれかは app/js/games/ を seatCount で検索する）が持つもの: id / name / icon / desc / ready / players（[先手の呼び名, 後手の呼び名]）
//   init({ rules, seed }) → 最初の局面（rules = 詳細設定の値。使わないゲームは無視してよい。seed = 対局ごとの種。始めの盤をばらばらにするときだけ使う（コネクトフォーのじゃま石））, turn(局面) → 0|1, apply(局面, 手) → 次の局面（反則なら null）,
//   result(局面) → null（続行中）| { winner: 0|1|null(引き分け), cells: [光らせるマス] },
//   render(要素, 局面, { canMove, onMove, fresh, me: 自分のプレイヤー番号（観戦は -1、同じ画面の対局は null）, names: 席ごとの名前（オンラインだけ。外から来た文字なので textContent か esc() で出す） }),
//     盤のゲームの fresh は、参りましたの手（{ give: true }）では false（盤が動かないため）。参りましたで決着した瞬間を動かしたいときは gaveNow を見る（main.js の render）。
//     behind（カードゲームの render にも同じものを渡す。realtime のゲームではいつも false）: 裏から戻った・読み込み直した直後で、自分の番だが、ホストの手の一覧が届くまで打てないだけの間 true
//     （canMove は false。main.js の fallBehind）。選びかけ・書きかけ・挑戦の途中はこの間は捨てず（`!canMove && !behind` のときに捨てる）、送るボタンは出さないか押せない形にする（押しても捨てられるため）。
//     裏にいる間に手が進んでいたら、選びかけは局面の鍵（種と手の数 など）が変わったことで捨てる,
//   info(局面)（任意。状態表示に足す HTML）,
//   turnLimit(詳細設定) → 秒（任意。1手ごとの持ち時間。0 は無し）と timeoutMove(局面, 席, 詳細設定) → 時間切れのときに代わりに打つ手（オンラインだけ。main.js の watchTurnLimit。マルバツ）,
//   noLocal: true（任意。相手に見せない情報があるので「この画面で2人で」を出さない。海戦ゲーム）,
//   noUndo: true か noUndo(詳細設定) → true（任意。オンラインの「待った」を出さない。隠れた情報を見たあとで打ち直せてしまうとき。海戦ゲームはいつも、
//     三すくみの駒の伏せ駒・多数決の陣地の一斉に置く・灯りの陣取りの隠し灯り・はさみ将棋のかくれ大将は、ありのときだけ）,
//   seatCount(rules)（任意。詳細設定で人数が決まる盤のゲーム）。待合室の席の数・turn と winner の番号が 0〜人数-1 になる。
//     players はその人数ぶんの呼び名を持つ。無ければ2人）
//
// カードゲーム（multi: true。オンラインのみ・足りない席は CPU）が持つもの: id / name / icon / desc / ready /
//   minPlayers / maxPlayers,
//   init(人数, seed, { rules, prev }) → 最初の局面（シャッフルは seed から作る。Math.random を使わない）。
//     rules = 詳細設定の値、prev = 前の対局の carry をこの対局のプレイヤー番号順に並べたもの（無ければ null）,
//   turn(局面) → 手番のプレイヤー番号（同時に動けるゲームなどで決まらないときは null。realtime でないゲームは、null の間も順番の帯（main.js の turnBand）を残す。番が一度も無いゲームは realtime にする）,
//   canAct(局面, p) → p がいま手を打てるか,
//   apply(局面, 手) → 次の局面 | null。手には打った人の番号 p が入っている（本体が足す）,
//   result(局面) → null | { winner: p, …ゲームが使う情報 }（3人以上で順位が付くゲームは、成績表の順位で点のため順位が分かる欄も持つ。下の seatPoints）,
//   cpu(局面, p, 詳細設定, took, own) → p の手（p は付けなくてよい。いまは何もしないなら null）。ホストの端末だけで動く。own = 始めから CPU の席か（false = 人の席を途中から代わっている）,
//     **途中から席を代わることがある**（部屋を抜けた人・待合室を見に行った人・合図が途切れた人の席。ホストが読み込み直したときは全部の CPU の席）。took = その席を CPU が打ち始めた時刻（performance.now）。
//     問題や場面の始めから数えた予定の時刻で打つゲームは、予定をそのまま使わず party.js の cpuAt（手に時刻を入れて送るなら、その時刻も同じ値）か cpuFrom を通す。
//     通さないと、過ぎた時刻に答えたことになって先に答えた人を抜く・代わった瞬間に答える・たまった分をまとめて打つ。同時に動くゲームは tools/probes/tenken1224-t-logic.mjs がまとめて見ている,
//   render(要素, 局面, { me: 自分の番号（観戦は -1）, names: 各プレイヤーの名前, cpu: CPU が操作中か, sub: 部屋を出た人・合図が途切れた人の席を CPU が代わりに打っているか,
//     away: 応答が無いか, canMove, onMove, fresh, behind（上の盤のゲームの render と同じ）, watching: 観戦の人が「見る画面」でほかの人を選んでいるか（me はその人の番号になる。自分の席として扱わないこと） })。
//     names は外から来た文字なので textContent で出すか esc() を通す。
//     PC のキーを document や window で受けるゲームは、util.js の keyForGame(e, 盤) を通す（通さないと、小窓が開いている間も裏の盤が動く）。
//   任意: settings（詳細設定 [{ key, label, desc, def, choices?: [[値, 表示名]…] }]。choices が無ければ はい/いいえ）, carry(局面, p)（次の対局へ持ち越す値。終局後に呼ばれる）,
//     resultText(result, 自分の番号, 名前→HTML) / phaseText(局面, 自分の番号, 名前→HTML)（手番が null のときの状態表示）,
//     turnLag()（任意。「あなたのターン」の音と帯を遅らせる ms。前の人の動きを盤が見せている間は待たせる。ビリヤード・輪投げ など）,
//     turnHead(局面)（手番があるときも状態表示の頭に添える短い字。「2回戦 / 3」など。無ければ「○○のターン」だけ）,
//     bandMark(局面, 席)（順番の帯の札に席の番号の代わりに出す1文字の印。席の番号がゲームの中の番号と紛らわしいとき。王様ゲーム）,
//     cpuDelay(局面, p, took)（CPU が打つまでの待ち時間 ms。結果を見せたいときに長くする。took は cpu と同じ）,
//     ffDelay(局面, p)（CPU だけになったら早送り（main.js）のときの待ち時間 ms。無ければ 0.2秒。前の手の動きが長く、0.2秒で次の手を打つと動きが途中で切れるゲームだけ持つ。テーブルクロス引き・輪投げ・すごろく・ひたいカード（脱落した人が出た回の結果）など）,
//     seats(rules) → 人数（詳細設定で人数が決まるゲーム。待合室の足りない席はすべて CPU）,
//     quietCpu: true（対局の途中の CPU のひとことを出さない。CPU が動いたことを結果の前に知られたくないゲーム。見切り）,
//     noCpu: true（CPU を入れないゲーム。人が minPlayers そろうまで始められない。部屋を出た人の席と、待合室へ行って10秒たった人の席だけ cpu() が動く（main.js の lookLeft））,
//     referee(局面) → null | { key, ms, move }（時間で進むゲーム。ホストが key ごとに ms 計って move を p = -1 として足す。
//     締め切りや次の問題へ進むのに使う。apply は p = -1 の手をこの進行役の手として受け付ける）,
//     realtime: true（全員が同時に動くゲーム。手がぶつかったらホストが後ろに足し直すので、手は「どの札を」で表し、
//     同じ手が2回来ても2回目は反則になるように作る）,
//     concurrent(局面)（realtime でないゲームで、みんなが同時に押す場面なら true。その間だけホストが手を足し直す。ポーカーの結果の OK）,
//     anytime(局面, p, 手)（任意。2026-11-16。番でなくても送れる手なら true。ババ抜きの手札の並べ替え。ほかの手と行き違ったら、ホストの一覧に合わせて捨てられることがある）,
//     minor(手)（任意。「打った」に数えない手なら true。あなたの番までに起きたことの数え始めに使う。ババ抜きの手札の並べ替え）,
//     onStream(中身, 送った人の番号)（見た目だけの中身を受け取る。render の opts.stream(中身) で送ったものが、手の一覧に入らずに届く。
//     届いたか確かめずに送る。弾幕回避のほかの人の位置・玉入れの仲間の玉。opts.stream(中身, true) は届くまで送り直す（雪合戦の雪玉。続けて送る間隔の中でだけ使う））,
//     lookCpu: true（ほかのタブやアプリを5秒ほど見ている人の席を、CPU が代わりに動かす。当たりを自分の端末の描き替えで決めるので、裏に回ると負けなくなるゲーム。弾幕回避・2色爆弾）,
//     evenTeams: true（チームで分かれるゲーム。待合室で全員の数をチームの数の倍数にそろえ、CPU をその数ずつ増減する。玉入れ・綱引き）,
//     teamCount?: (rules) => チームの数（evenTeams のゲームだけ。無ければ2。綱引きの三つ巴は3。2026-11-03）,
//     pairsOnly: true（evenTeams で人数を偶数にそろえるだけで、チームには分かれないゲーム。待合室にチームの列を出さない。たたいてかぶってじゃんけん）,
//     record（自己ベストのランキングに入れるゲーム。2026-10-22 本人の決定。main.js と records.js が使う）:
//       { label: 何の数字か, of(終局の局面, p) → その席の数字（整数・大きいほど良い）| null, fmt(数字) → 表示の文字,
//         keys: 記録を分ける詳細設定の key の一覧, gc: そのうち Game Center のランキングも分ける key（ほかの key が最初の値のときだけ送る）,
//         norm(rules)（任意。使われない設定を最初の値にそろえる） }
//
// 効果音（盤のゲーム・カードゲームとも任意。名前は sound.js の先頭の一覧）:
//   sound(前の局面, 今の局面, 手, 自分の番号) → 新しい手が届いたときに鳴らす音の名前 | null（鳴らさない）。
//     無ければ盤のゲームは place、カードゲームは card。対局が終わった手では呼ばれず、勝ち負けの音が鳴る（main.js の moveSound）,
//   startSound（対局の始めに鳴らす音の名前。カードゲームの shuffle）
// あなたの番までに起きたこと（任意。2026-11-11。いまはいろあわせ・大富豪・ダウト・七並べ・ババ抜き）:
//   said(前の局面, 今の局面, 手) → 順番の帯のその人の札の下に出す短い言葉（名前は付けない。「パス」「♠10」など）| null（出さない）| false（次の回を配り直した手。それまでの言葉を消す）。
//   自分が前に打ってからほかの人がした手について、main.js の saidBySeat が呼ぶ（カードゲームだけ）
// 相手の迷いが見える（任意。2026-11-11。盤のゲーム）: render の o.peek({ f: 選んだマス, d: 選んだ持ち駒, a: PC でねらっているマス }) で自分の選びを知らせ
//   （自分の番のときだけ o.peek がある）、o.peekIn（{ f, d, a } | null）で番の人の選びを受け取ってマスに .peek・.peek-aim を付ける。util.js の peekMark と PEEK_SETTING。
//   noPeek(詳細設定) → true なら、その遊び方では送らない（隠した手が分かってしまうとき。灯りの陣取りの隠し灯り・多数決の陣地の一斉に置く）。
//   noGhost(局面, 手) → true なら、2回押して置くの1回目に、その手を当てた局面を薄く描かない（当てるとまだ見えない物が開く手）
// 形勢（任意。2026-11-12。2人の盤のゲーム。どれかは app/js/games/ を judge(s) で検索する）:
//   judge(局面) → 席 0 から見た優勢の度合い −100〜100 | null（数えない局面）。Math.random を使わないこと（各端末で数えて同じ数を出すため）。util.js の boardJudge。
//   main.js が観戦の人の形勢の帯と、ふりかえりの形勢の線・分かれ目に使う。judgeOpen(局面) → true なら対局している人にも帯を出す（形勢を見ても手が変わらない対戦。いまは無い）
//   judgeLate(局面) → true なら、いまは null でも決着までに数えられるようになる（帯が途中で出て盤が下がらないよう、main.js が場所だけ取る。多数決の陣地の石を動かす）
// 結果に名場面（任意。2026-11-12）: scenes(steps, 席の数) → 席ごとの一言（文字。名前は付けない）| null。steps = [{ before, after, move }]。
//   無い盤のゲームは main.js がいちばん長く考えた手を出す（appendScenes）
// 色と形を人に付ける（任意。2026-11-13。盤のゲームで、席ごとの色・印（.p0〜.p3 と players）を持つもの。どれかは app/js/games/ を keepColor で検索する）:
//   keepColor: true を持つと、オンラインのもう一回で先手と後手が入れ替わってもその人の色と形を変えない。render・info で席の番号から色を出す所は util.js の col(席) を通す
//   （apply・CPU・result では使わない）。players に「先手」「後手」と書いてあるゲーム（将棋・マンカラ・海戦ゲーム・はさみ将棋）には付けない
// 参りました（2026-11-12）: 下の GIVE_UP に入れた盤のゲームは、手 { give: true } で手番の人が負けを認めて終わる（util.js の withGiveUp が apply と result を包む）
// 点の移り変わりの線（任意。2026-11-17）: 結果の画面の折れ線は、main.js の trailOf が手を1つずつ当て直して局面の scores・points・chips の変わり目を拾う。
//   それでは回の区切りが拾えないゲームは trail(局面) → 席ごとの点の配列 | null を持つ（null の局面は線に入れない。どれかは app/js/games/ を trail(s) で検索する）
// 決着の一声（任意。2026-12-29）: endCallMs(局面) → 勝ち負けの判子の前に一声を出す長さ ms（0 = 出さない）、endCall(盤) → そのときに盤へ大きな字を出す。
//   声は sound が返す読み上げの名前（sound.js の SAY）。いまは将棋の王手将棋だけ。
// 技の名前（任意。2026-11-06。どれかは app/js/games/ を cutin(a で検索する）:
//   cutin(前の局面, 今の局面, 手, 自分の番号) → { text: 大きく出す字, color: 帯の色, flash?: 'invert'（盤の色を一瞬反転） } | null。
//     新しい手が届いたときに、届いた手の新しい順に呼び、最初に返ってきた1つを出す（main.js の cutInFx。出ている間は「あなたのターン」の帯を待たせる）
//
// 毎フレーム動くゲーム（live: true。エアホッケー・紙相撲）が持つもの: id / name / icon / desc / ready / players（席の呼び名）/ settings / seatCount（任意。上と同じ）,
//   mount(要素, { mode: 'cpu' | 'two' | 'online', status: 状態表示の要素, me（オンライン: 席の番号、観戦は -1）, names, rules,
//     send(中身, 大事か), isHost, cpuSeats()（CPU が動かす席の番号。部屋を出た人の席も入る） }) → { receive(中身, 送った人の番号), rename(名前の並び)（「この人を隠す」・席の交代で名前が変わった）, destroy() }。
//   手の一覧は使わず、ゲームが自分で描いて自分で進める。オンラインでは send で送った中身が相手の receive に届く
//   （大事でないものは届いたか確かめずに送る）。待合室は盤のゲームと同じで、CPU は liveCpu(rules) が true のとき（エアホッケーの3人・紙相撲）だけ選べる。
//   onlineOnly: true（紙相撲）なら、ホームに「CPU と対戦」「この画面で2人で」を出さず、mount の mode はいつも 'online'。

import tictactoe from './tictactoe.js';
import connect4 from './connect4.js';
import reversi from './reversi.js';
import colors from './colors.js';
import daifugo from './daifugo.js';
import poker from './poker.js';
import speed from './speed.js';
import hitblow from './hitblow.js';
import sensou from './sensou.js';
import yubisuma from './yubisuma.js';
import tamebeam from './tamebeam.js';
import memory from './memory.js';
import nim from './nim.js';
import flags from './flags.js';
import kanji from './kanji.js';
import targets from './targets.js';
import umigame from './umigame.js';
import shogi from './shogi.js';
import mahjong from './mahjong.js';
import hockey from './hockey.js';
import gomoku from './gomoku.js';
import dots from './dots.js';
import babanuki from './babanuki.js';
import doubt from './doubt.js';
import yacht from './yacht.js';
import wordwolf from './wordwolf.js';
import jinro from './jinro.js';
import sevens from './sevens.js';
import mancala from './mancala.js';
import oekaki from './oekaki.js';
import seri from './seri.js';
import blackjack from './blackjack.js';
import kaisen from './kaisen.js';
import pittari from './pittari.js';
import typing from './typing.js';
import hasami from './hasami.js';
import kabe from './kabe.js';
import akari from './akari.js';
import omosa from './omosa.js';
import tasuu from './tasuu.js';
import utsuri from './utsuri.js';
import yajirushi from './yajirushi.js';
import sukumi from './sukumi.js';
import shio from './shio.js';
import katamuki from './katamuki.js';
import kousen from './kousen.js';
import hitai from './hitai.js';
import kioku from './kioku.js';
import danmaku from './danmaku.js';
import tamaire from './tamaire.js';
import machigai from './machigai.js';
import bombs from './bombs.js';
import make10 from './make10.js';
import ishin from './ishin.js';
import karuta from './karuta.js';
import acchi from './acchi.js';
import daruma from './daruma.js';
import slide from './slide.js';
import nanpure from './nanpure.js';
import mikiri from './mikiri.js';
import bingo from './bingo.js';
import meiro from './meiro.js';
import iroji from './iroji.js';
import sugoroku from './sugoroku.js';
import taru from './taru.js';
import isutori from './isutori.js';
import cube4 from './cube4.js';
import kaidan from './kaidan.js';
import atodashi from './atodashi.js';
import bowling from './bowling.js';
import tsuna from './tsuna.js';
import eitango from './eitango.js';
import kaburi from './kaburi.js';
import anzan from './anzan.js';
import golf from './golf.js';
import billiards from './billiards.js';
import numtouch from './numtouch.js';
import mannaka from './mannaka.js';
import oxquiz from './oxquiz.js';
import kotoba from './kotoba.js';
import oogiri from './oogiri.js';
import fukuwarai from './fukuwarai.js';
import nawa from './nawa.js';
import darts from './darts.js';
import amida from './amida.js';
import narabe from './narabe.js';
import kingyo from './kingyo.js';
import tower from './tower.js';
import fusen from './fusen.js';
import kage from './kage.js';
import hane from './hane.js';
import kachikan from './kachikan.js';
import tsunagi from './tsunagi.js';
import sumo from './sumo.js';
import nearpin from './nearpin.js';
import kanjiplus from './kanjiplus.js';
import jigsaw from './jigsaw.js';
import hitofude from './hitofude.js';
import ooi from './ooi.js';
import yuki from './yuki.js';
import hanabi from './hanabi.js';
import somen from './somen.js';
import kirigami from './kirigami.js';
import iromizu from './iromizu.js';
import heitai from './heitai.js';
import oni from './oni.js';
import race from './race.js';
import cup from './cup.js';
import seesaw from './seesaw.js';
import katachi from './katachi.js';
import rhythm from './rhythm.js';
import todofuken from './todofuken.js';
import meoshi from './meoshi.js';
import tokei from './tokei.js';
import tenbin from './tenbin.js';
import kaijo from './kaijo.js';
import matchbo from './matchbo.js';
import okane from './okane.js';
import tenkai from './tenkai.js';
import nazo from './nazo.js';
import goji from './goji.js';
import suretsu from './suretsu.js';
import mizu from './mizu.js';
import tataite from './tataite.js';
import sakkaku from './sakkaku.js';
import michi from './michi.js';
import kakudo from './kakudo.js';
import nukekazu from './nukekazu.js';
import chicken from './chicken.js';
import hitogomi from './hitogomi.js';
import hiyoko from './hiyoko.js';
import iraira from './iraira.js';
import oto from './oto.js';
import koori from './koori.js';
import sunayama from './sunayama.js';
import wanage from './wanage.js';
import cloth from './cloth.js';
import ousama from './ousama.js';
import tsoccer from './tsoccer.js';
import keshigomu from './keshigomu.js';
import slotcar from './slotcar.js';
import kabu from './kabu.js';
import keiba from './keiba.js';
import yaminabe from './yaminabe.js';
import beach from './beach.js';
import mizukiri from './mizukiri.js';
import strike from './strike.js';
import suika from './suika.js';
import { HOWTO } from './howto.js';
import { DRAW_FIG, FIGS } from './howto-fig.js';
import { withGiveUp } from './util.js';
import { IS_APP } from '../platform.js';

// 準備中のゲームを一覧に出すとき: soon('id', '名前', '絵文字')
export const soon = (id, name, icon) => ({ id, name, icon, desc: 'じゅんび中', ready: false });

export const GAME_ORDER = ['tictactoe', 'connect4', 'cube4', 'reversi', 'gomoku', 'dots', 'mancala', 'kaisen', 'oni', 'race', 'kabe', 'akari', 'omosa', 'tasuu', 'utsuri', 'yajirushi', 'sukumi', 'shio', 'katamuki', 'kousen', 'colors', 'daifugo', 'poker', 'speed', 'babanuki', 'doubt', 'sevens', 'blackjack', 'hitai', 'hitblow', 'sensou', 'yubisuma', 'tamebeam', 'heitai', 'acchi', 'kaidan', 'memory', 'yacht', 'sugoroku', 'bingo', 'seri', 'kabu', 'keiba', 'yaminabe', 'nim', 'taru', 'seesaw', 'koori', 'sunayama', 'wanage', 'cloth', 'ousama', 'hanabi', 'fusen', 'amida', 'kaburi', 'fukuwarai', 'flags', 'kanji', 'mannaka', 'kanjiplus', 'goji', 'oxquiz', 'nazo', 'nearpin', 'kakudo', 'kage', 'todofuken', 'michi', 'kirigami', 'tenkai', 'eitango', 'karuta', 'make10', 'anzan', 'suretsu', 'numtouch', 'nukekazu', 'kotoba', 'narabe', 'slide', 'jigsaw', 'nanpure', 'tsunagi', 'hitofude', 'iromizu', 'tokei', 'tenbin', 'mizu', 'matchbo', 'okane', 'kaijo', 'meiro', 'targets', 'mikiri', 'isutori', 'iroji', 'ooi', 'sakkaku', 'hitogomi', 'hiyoko', 'cup', 'atodashi', 'tataite', 'pittari', 'meoshi', 'rhythm', 'oto', 'kioku', 'typing', 'danmaku', 'tamaire', 'yuki', 'tsuna', 'nawa', 'hane', 'sumo', 'keshigomu', 'bowling', 'golf', 'darts', 'katachi', 'kingyo', 'somen', 'tower', 'chicken', 'slotcar', 'beach', 'mizukiri', 'strike', 'suika', 'iraira', 'billiards', 'machigai', 'bombs', 'daruma', 'umigame', 'wordwolf', 'ishin', 'kachikan', 'oogiri', 'jinro', 'oekaki', 'tsoccer', 'hockey', 'hasami', 'shogi', 'mahjong'];
export const GAMES = {
  tictactoe, connect4, reversi, colors, daifugo, poker, speed, hitblow, sensou, yubisuma, memory, nim, flags, kanji, targets, umigame, shogi, mahjong, hockey,
  gomoku, dots, babanuki, doubt, yacht, wordwolf, jinro, sevens, mancala, oekaki, seri, blackjack, kaisen, pittari, typing, danmaku, tamaire, machigai, bombs, hasami, hitai, kioku, tamebeam, make10, ishin, karuta, acchi, daruma, slide, nanpure, mikiri, bingo, meiro, iroji, sugoroku, taru,
  keiba, yaminabe, isutori, cube4, kaidan, atodashi, bowling, tsuna, eitango, kaburi, anzan, golf, billiards, numtouch, mannaka, oxquiz, kotoba, oogiri, fukuwarai, nawa, darts, amida, narabe, kingyo, tower, fusen, kage, hane, kachikan, tsunagi, sumo, nearpin, kanjiplus, jigsaw, hitofude, ooi, yuki, hanabi, somen, kirigami, iromizu, heitai, oni, race, kabe, akari, omosa, tasuu, utsuri, yajirushi, sukumi, shio, katamuki, kousen, cup, seesaw, katachi, rhythm, todofuken, meoshi, tokei, tenbin, matchbo, okane, kaijo, tenkai, nazo, goji, suretsu, mizu, tataite, sakkaku, michi, kakudo, nukekazu, chicken, oto, koori, hitogomi, hiyoko, iraira, wanage, cloth, ousama, tsoccer, keshigomu, sunayama, slotcar, kabu, beach, mizukiri, strike, suika,
};
// アプリ版に入れないゲーム（2026-12-04 本人の決定。人狼は弁護士に見てもらうまで。appstore.md の「アプリ版だけ変える名前」）。
// アプリとウェブは別の部屋で遊ぶ（net.js の TOPIC_PREFIX）ので、アプリの部屋にこのゲームが来ることは無い。下の CATEGORIES からも外す。
export const NOT_IN_APP = ['jinro'];
if (IS_APP) for (const id of NOT_IN_APP) { delete GAMES[id]; GAME_ORDER.splice(GAME_ORDER.indexOf(id), 1); }
// 参りました（2026-11-12 本人の選択。room.md「UI・UX の5回目」）を付ける2人で打つ盤のゲーム（util.js の withGiveUp で apply と result を包む）。
// 将棋はもとから投了があるので入れない。見えない鬼ごっこ・方眼紙レースは全員が遊ぶ形（multi）なので入れない（Claude の判断）。
// 3〜4人にできるゲームも入れてあるが、ボタンを出すのは2人のときだけ（main.js の canGiveUp）
export const GIVE_UP = ['tictactoe', 'connect4', 'cube4', 'reversi', 'gomoku', 'dots', 'mancala', 'kaisen', 'hasami', 'kabe', 'akari', 'omosa', 'tasuu', 'utsuri', 'yajirushi', 'sukumi', 'shio', 'katamuki', 'kousen'];
for (const id of GIVE_UP) withGiveUp(GAMES[id]);
// 遊び方（howto.js）。対局画面の「？遊び方」で出す（main.js の renderHowto）
for (const [id, lines] of Object.entries(HOWTO)) if (GAMES[id]) GAMES[id].howto = lines;
// 遊び方の図（howto-fig.js）。「？遊び方」の上に出し、howto の文は「くわしく」に畳む
for (const [id, figs] of Object.entries(FIGS)) if (GAMES[id]) { GAMES[id].howtoFigs = figs; GAMES[id].drawFig = figs[DRAW_FIG[id] ?? 0]; } // drawFig = 遊びの抽選の札に出す1枚

// ホームの一覧の仲間（2026-11-06 の UI・演出・アニメーションの案。本人が決めたことは room.md の「演出・アニメーション」）。
// ゲームを足したら、どれか1つの ids に入れる（tools/test-logic.mjs が、どのゲームもちょうど1つに入っているかを見ている）。仲間の中の並びは GAME_ORDER の順。
// 分け方は rules のファイルにほぼ合わせた（Claude の判断。extra-games の手遊び・ヒット＆ブローはパーティー、戦争・神経衰弱はトランプなのでカード・牌）。
// main.js の始まりの顔合わせ（introFx）は、quick と action のゲームには出さない
// icon・short = 仲間へ飛ぶ札の絵と字（2026-12-28。UI・UX の40回目の1）。札は画面の幅を仲間の数で等分するので、short は全角5文字まで（自動確認が見る）
export const CATEGORIES = [
  { key: 'board', name: '盤のゲーム', icon: '♟️', short: '盤', ids: ['tictactoe', 'connect4', 'cube4', 'reversi', 'gomoku', 'dots', 'mancala', 'kaisen', 'oni', 'race', 'kabe', 'akari', 'omosa', 'tasuu', 'utsuri', 'yajirushi', 'sukumi', 'shio', 'katamuki', 'kousen', 'hasami', 'shogi'] },
  { key: 'card', name: 'カード・牌', icon: '♣️', short: 'カード', ids: ['colors', 'daifugo', 'poker', 'speed', 'babanuki', 'doubt', 'sevens', 'blackjack', 'hitai', 'sensou', 'memory', 'mahjong'] },
  {
    key: 'party', name: 'パーティー', icon: '🥳', short: 'パーティー',
    ids: ['hitblow', 'yubisuma', 'tamebeam', 'heitai', 'acchi', 'kaidan', 'yacht', 'sugoroku', 'bingo', 'seri', 'kabu', 'keiba', 'yaminabe', 'nim', 'taru', 'seesaw', 'koori', 'sunayama', 'wanage', 'cloth', 'ousama', 'hanabi', 'fusen', 'amida', 'kaburi', 'fukuwarai', 'kioku', 'umigame', 'wordwolf', 'ishin', 'kachikan', 'oogiri', 'jinro', 'oekaki'],
  },
  {
    key: 'quick', name: '早押し・早解き', icon: '🛎️', short: '早押し',
    ids: ['flags', 'kanji', 'mannaka', 'kanjiplus', 'goji', 'oxquiz', 'nazo', 'nearpin', 'kakudo', 'kage', 'todofuken', 'michi', 'kirigami', 'tenkai', 'eitango', 'karuta', 'make10', 'anzan', 'suretsu', 'numtouch', 'nukekazu', 'kotoba', 'narabe', 'slide', 'jigsaw', 'nanpure', 'tsunagi', 'hitofude', 'iromizu', 'tokei', 'tenbin', 'mizu', 'matchbo', 'okane', 'kaijo', 'meiro', 'targets', 'mikiri', 'isutori', 'iroji', 'ooi', 'sakkaku', 'hitogomi', 'hiyoko', 'cup', 'atodashi', 'tataite', 'pittari', 'meoshi', 'rhythm', 'oto', 'typing'],
  },
  { key: 'action', name: 'アクション', icon: '🤸', short: 'アクション', ids: ['danmaku', 'tamaire', 'yuki', 'tsuna', 'nawa', 'hane', 'sumo', 'keshigomu', 'bowling', 'golf', 'darts', 'katachi', 'kingyo', 'somen', 'tower', 'chicken', 'slotcar', 'beach', 'mizukiri', 'strike', 'suika', 'iraira', 'billiards', 'machigai', 'bombs', 'daruma', 'tsoccer', 'hockey'] },
];
if (IS_APP) for (const c of CATEGORIES) c.ids = c.ids.filter((id) => !NOT_IN_APP.includes(id));
export const categoryOf = (id) => CATEGORIES.find((c) => c.ids.includes(id))?.key ?? null;

// 結果から勝った人のプレイヤー番号の一覧（引き分けは空）
export function winnersOf(res) {
  if (Array.isArray(res.winners)) return res.winners.filter(Number.isInteger);
  return Number.isInteger(res.winner) ? [res.winner] : [];
}

// 部屋の成績表の「順位で点」（2026-10-24 本人の決定。28回目の案）: 席ごとの点 ＝ その対局で自分より下の順位になった人の数
// （4人で1位なら3点・2位なら2点、2人で勝てば1点。同じ順位の人は数えない。引き分けはだれも0点。ただし3人以上で1位だけが並んだときは下の人と差を付ける）。n は席の数（CPU も入る）。
// 結果の形はゲームごとに違うので、次の順で「強さ」（大きいほど上）を決める。ゲームの結果に足す欄の約束でもある:
//   place（席ごとの順位。1 が一番上。同じ順位がありうるゲームはこれを持つ）→ ranking と places（ranking の並びごとの順位。ひたいカード）→
//   ranking と pts（席ごとの合計点。点数で勝負する回数制）→ ranking（上から並べた席。同じ順位なし）→ scores（席ごとの点。teams があるチーム戦は使わない）→
//   勝った人だけ（勝った人が上・ほかは同じ）。勝った人がいないときは、負けた人（loser）だけが下（ほかは同じ）、それも無ければ place か scores の順位、それも無ければ引き分け。draw: true も、place が無ければ引き分け。
export function seatPoints(res, n) {
  const w = winnersOf(res);
  const none = Array(n).fill(0);
  const okArr = (a) => Array.isArray(a) && a.length === n && a.every(Number.isFinite);
  if (res.draw === true && !okArr(res.place)) return none; // 先に抜けた人がいる引き分け（戦争・ためてビーム）は、下の place で差を付ける
  if (!w.length) {
    if (Number.isInteger(res.loser)) return none.map((_, p) => (p === res.loser ? 0 : 1));
    // 1位が並んで勝った人がいない（scores か place を返す3〜4人の盤）ときも、席ごとの順位（place）か点（scores）があれば
    // 下の人とは順位で差を付ける（2026-11-27 本人の決定。並んだ1位どうしは同じ点。全員が並んだら全員0点）
    const st0 = okArr(res.place) ? res.place.map((v) => -v) : okArr(res.scores) && res.teams === undefined ? res.scores : null;
    return st0 ? st0.map((v) => st0.filter((x) => x < v).length) : none;
  }
  const rk = Array.isArray(res.ranking) ? res.ranking.filter((p) => Number.isInteger(p) && p >= 0 && p < n) : null;
  let st;
  if (okArr(res.place)) st = res.place.map((v) => -v);
  else if (rk && Array.isArray(res.places) && res.places.length === res.ranking.length) {
    st = Array(n).fill(-Infinity);
    res.ranking.forEach((p, i) => { if (rk.includes(p) && Number.isFinite(res.places[i])) st[p] = -res.places[i]; });
  } else if (rk && okArr(res.pts)) st = res.pts.slice();
  else if (rk) {
    st = Array(n).fill(-Infinity); // 並びに入っていない席は一番下
    rk.forEach((p, i) => { st[p] = n - i; });
  } else if (okArr(res.scores) && res.teams === undefined) st = res.scores.slice();
  else st = none.map((_, p) => (w.includes(p) ? 1 : 0));
  // 勝った人（同点の1位を含む）は同じ一番上にそろえる（並びの都合で勝った人どうしに差が付かないように）。
  // 負けた1人以外が全員勝ちで抜けた順もあるゲーム（ババ抜き・指スマ。loser と ranking）は、点は抜けた順のままにする
  const top = Math.max(...st.filter(Number.isFinite), 0) + 1;
  if (!(rk && Number.isInteger(res.loser))) for (const p of w) if (p >= 0 && p < n) st[p] = top;
  return st.map((v) => st.filter((x) => x < v).length);
}
