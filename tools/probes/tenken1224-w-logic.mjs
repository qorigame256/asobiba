// 2026-12-24 の点検で直した、クイズのデータと正誤・キーの受け口の、画面に頼らない確認（node tools/probes/tenken1224-w-logic.mjs。数秒）。
//   ウミガメのスープ・以心伝心・お絵描き当ての分は tenken1223-talk-logic.mjs に足してある。
import { readFileSync, readdirSync } from 'node:fs';
import { isRight } from '../../app/js/games/kanji.js';
import { KANJI } from '../../app/js/games/kanji-data.js';
import { choicesOf } from '../../app/js/games/kage.js';
import { KAGE } from '../../app/js/games/kage-data.js';
import { NARABE } from '../../app/js/games/narabe-data.js';
import todofuken from '../../app/js/games/todofuken.js';

let bad = 0;
const ok = (name, cond, more = '') => { if (!cond) bad += 1; console.log(`${cond ? 'OK' : 'NG'}  ${name}${cond || !more ? '' : ` … ${more}`}`); };

/* ---------- 難読漢字 ---------- */
const all = Object.values(KANJI).flat();
const yomi = new Map(all.map(([w, ys]) => [w, ys]));
const miss = (list) => list.filter((x) => { const [w, y] = x.split(':'); return !isRight(yomi.get(w), y); }).join('・');
{
  const m = miss(['跪く:ひざまづく', '頷く:うなづく', '鬼灯:ほおづき', '酸漿:ほおづき', '就中:なかんづく', '跪く:ひざまずく']);
  ok('難読漢字の「づ」と「ず」はどちらで打っても正解', !m, m);
}
{
  const m = all.filter(([, ys, ng = []]) => ng.some((y) => isRight(ys, y))).map(([w]) => w).join('・');
  ok('難読漢字の「よくある読みまちがい」は正解にならない', !m, m);
}
{
  // 最初の読み（4つから選ぶの札）は前のまま、辞書にある別の読みも正解
  const LIST = ['項:うなじ/こう', '二十歳:はたち/にじゅっさい/にじっさい', '雑魚:ざこ/じゃこ', '晦日:みそか/つごもり', '旋毛:つむじ/せんもう', '山椒:さんしょう/さんしょ', '十六夜:いざよい/じゅうろくや',
    '鶏冠:とさか/けいかん', '黄昏:たそがれ/こうこん', '師走:しわす/しはす', '薔薇:ばら/そうび/しょうび', '小豆:あずき/しょうず', '案山子:かかし/かがし', '土産:みやげ/どさん/とさん', '杜撰:ずさん/ずざん',
    '嚔:くしゃみ/くさめ', '五月雨:さみだれ/さつきあめ', '竜胆:りんどう/りゅうたん', '漫ろ:そぞろ/すずろ', '陽炎:かげろう/ようえん', '微温湯:ぬるまゆ/びおんとう', '欠伸:あくび/けんしん'];
  const m = LIST.filter((x) => { const [w, ys] = x.split(':'); const l = ys.split('/'); return yomi.get(w)[0] !== l[0] || !l.every((y) => isRight(yomi.get(w), y)); }).join('・');
  ok('難読漢字の辞書にある別の読みも正解', !m, m);
}

/* ---------- シルエット・ならべかえ・都道府県タッチ ---------- */
{
  const i = KAGE.findIndex((x) => x[1] === 'キックボード');
  let n = 0;
  for (let seed = 1; seed <= 3000; seed++) if (choicesOf(seed, 0, i, 6).includes('スクーター')) n += 1;
  ok('シルエットのキックボードの影に「スクーター」が並ばない', i >= 0 && n === 0, `${n}回`);
}
{
  const sorted = (w) => [...w].sort().join('');
  const m = NARABE.map(([w]) => w).filter((w) => ['ごむけし', 'さしもの'].some((x) => sorted(x) === sorted(w))).join('・');
  ok('ならべかえの「いえのもの」に、別の家の物にも並べられる言葉が無い', !m, m);
}
ok('都道府県タッチの速さのおまけの説明が「◎ の人」', /^◎ の人/.test(todofuken.settings.find((x) => x.key === 'fast').desc));

/* ---------- キーの受け口 ---------- */
{
  const dir = new URL('../../app/js/games/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => [f, readFileSync(new URL(f, dir), 'utf8')])
    .filter(([, t]) => /(document|window)\.addEventListener\('keydown'/.test(t));
  const m = files.filter(([, t]) => !/keyForGame\(e/.test(t)).map(([f]) => f).join('・');
  ok('画面全体でキーを受けるゲームは、どれも keyForGame を通す', files.length > 20 && !m, `${files.length}本 ${m}`);
}

console.log(bad ? `NG ${bad}件` : 'tenken1224-w OK');
process.exitCode = bad ? 1 : 0;
