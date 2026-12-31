// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-11 の3回目に確かめるものの play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（名前は下の見出し）。まとめて流すのは tools/probes/unverified-1211c-run.mjs。
//   jinro-same … 人狼の人2人（別の入れ物＝別の端末）が、同じ瞬間に投票と夜の行動を押す（10-26 の「別の端末どうしで同時に投票・夜の行動をしても両方数えられるか」）。
//     配る種は、両方の画面で同じに包んだ init で、人2人とも夜に行動する役（人狼・占い師・騎士）になる種まで進める（ゲームのファイルは変えない）。
//     1 投票: 同じ瞬間に押した2人の票が、両方の画面の局面に入る（決まったら開票の lastVote に、まだなら votes に）。2 夜: 同じ瞬間に押した2人の行動が、両方の画面の局面に入り、
//     その2つで夜が明ける（時間切れの45秒を待たない）。3 両方の画面の局面（手の数 step・生きている人・記録）がそろう。
//   umi-hand … ウミガメのスープの人の出題者の「出題者を代わる」「答えを直す」を、人2人（別の端末）で（10-26）。
//     1 出題者が「出題者を代わる」で相手を選ぶと、両方の画面で出題者が相手に替わり、相手の画面に問題を選ぶ欄、元の出題者の画面に「…が問題を選んでいます」が出る。
//     2 代わった出題者が問題を選び、元の出題者が質問し、「はい」と答える。3 出題者がやりとりの欄の「直す」で「いいえ」に直すと、両方の画面のやりとりがいいえ・（直した）になる。
//     4 直したあとも、続けて質問と答えが通る（直した手で番がずれない）。
//   poker-ok … ポーカー（チップなし）の勝負の結果の「OK（次の勝負へ）」を、人2人（別の端末）が同じ瞬間に押す（10-26）。2回の勝負で見る。
//     1 2台とも同じ瞬間に押せる。2 2人の OK が両方数えられ、時間切れ（10秒）を待たずに次の勝負へ進む（最後の手が人の OK。時間切れなら p: -1）。3 両方の画面の局面がそろう。
//   rejoin-dev … 入り直しの引き継ぎを、部屋を作った人と別の端末（別の入れ物）のゲストで（10-26）。ババ抜きの人2人と CPU で始め、ゲストがタブを閉じて、同じ端末（同じ入れ物の新しいタブ）から部屋コードで入り直す。
//     1 すぐに同じ名前で入り直すと、前の席に戻り、観戦の人や新しい席にならない（1人のまま）。部屋を作った人の画面の席の名前も同じ。
//     2 もう一度閉じて、合図が途切れた（40秒より長い）あと別の名前で入り直しても、前の席に戻り、席の名前が新しい名前になる。3 戻った人がそのまま打てる（番が来たら引ける）。
//   pos-danmaku … 弾幕回避のほかの人の自機の位置（送りっぱなし）が、別の端末（別の入れ物）に届くか（10-05 の「アクションの4つ: 別の端末どうしでの位置の届き方」）。人2人がマウスで自機を左右へ動かす。
//     1 相手の画面の onStream に、動かしている間の位置が1秒に3通以上・間が1秒以内で届く。2 届いた位置が動かした向きについてくる（横の幅が 0.4 以上）。両方向（部屋を作った人→ゲスト・ゲスト→部屋を作った人）で見る。
//   pos-tamaire … 玉入れの投げた玉（送りっぱなし）が、別の端末に届くか（同じ）。人2人がパチンコを引いて3球ずつ投げる。
//     1 相手の画面の onStream に、投げた数だけ玉が届く。両方向で見る（画面に足すのは同じチームのときだけ。その見分けは見ていない）。
//   間違い探し・2色爆弾サバイバルは送りっぱなしを使わない（見つけた・送ったは手の一覧）ので、ここでは見ない。
//   doubt-limit … ダウトの手が400回を超えたときの終わり方（10-05）。両方の画面で同じに包んだ init で、出した回数（plays）を 399 から始める（ほかは同じ配り方）。
//     人2人と CPU 2人。人の番は、ゲームの CPU と同じ考え方の手を自分の画面から送る（cpu() の答えを onMove へ。札を選ぶ画面は見ていない）。
//     1 400回目の出し札のダウトの受付が締まると、両方の画面で決着する。2 勝ちは手札がいちばん少ない人（並んだら席の番号の小さい人）。3 両方の画面に結果の判子が出て、局面がそろう。
//   ww-seven … ワードウルフのウルフ2人を、人7人（別の入れ物7つ）で始める流れ（10-05）。
//     1 7台とも始まり、ウルフが2人配られ、各自の画面に自分のお題だけが出る（ウルフはウルフのお題・ほかはみんなのお題）。2 投票へ進み、7人がウルフの1人に入れると、その人が答える場面になる。
//     3 外れの答えを、ウルフでない人が「ちがう」と決めると、7台ともウルフ以外の勝ち（ウルフ2人の画面は負け・ほかは勝ち）になり、局面がそろう。
//   tsuna-two … 綱引き連打を、人2人（別の入れ物）が同時に連打する（10-30 の「ボウリング・綱引き・椅子取りは2つのタブを本物の中継サーバーでつないで試していない」の綱引き）。
//     綱の重さ「重い」で、2人が PC のスペースキーを約1秒に6回ずつ8秒押す。
//     1 相手の画面の局面に、押した数がほぼ全部（押し終えて2秒のうちに、押した数の9割以上）入る。両方向。2 両方の画面の局面（連打の合計・綱の位置）がそろう。
//   isu-two … 椅子取りゲームを、人2人（別の入れ物）と CPU で（10-30 の同じ行の椅子取り）。1回目に、光が止まったのを各自の画面で見てから、ゲストは0.3秒・部屋を作った人は1.5秒でスペースキーを押す。
//     1 その回の結果（s.last）に2人の速さが両方入り、それぞれ自分の画面で測った速さ（ゲスト約0.3秒・部屋を作った人約1.5秒）になる。2 抜けたのはいちばん遅い人。3 両方の画面の結果がそろう。
//   make10-keys … 10を作れを PC のキーボード（Playwright のキーの知らせ。ブラウザには本物のキーとして届く）で打つ（10-27 の「PC のキーボードで式を打つ」）。部屋を作った人と CPU。
//     2問、ゲームの solveAll の式を、× は x のキーで打ち、途中で余計な ) を打って Backspace で消してから Enter。1 2問とも正解として局面に入る。2 打っている間の式の欄に打った字が出る。
//   yacht-gold … ヨットの役「ヨット！ 50点」の金色の帯（11-25 の UI・UX の12回目）。人2人（別の入れ物）と CPU。両方の画面で同じに包んだ init で、
//     人の1人の1回目の1振り目が5つそろう種まで進める（さいころの目は yacht.js の rollDice と同じ式をここで写して探す）。その人が振って「ヨット」に書く（手は o.onMove で送る）。
//     1 2台とも、帯（.cut-fx）に「ヨット！ 50点」が出る。2 帯の色が金（#c9930a）。
// 1つ見るたびに「OK  名前」「NG  名前」の行を出し、最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。ページの例外も数え、あれば NG にする。

const CHECK = process.env.UNV_CHECK;

export default async function (ctx) {
  const { host, guests } = ctx;
  const checks = {};
  const ok = (name, v, info) => {
    checks[name] = info === undefined ? !!v : [!!v, info];
    console.log(`${v ? 'OK' : 'NG'}  ${name}`);
    if (!v && info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1500));
  };
  const errs = [];
  const watchErr = (who, p) => p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  watchErr('ホスト', host);
  guests.forEach((g, i) => watchErr(`ゲスト${i + 1}`, g));
  const T = { 'jinro-same': jinroSame, 'umi-hand': umiHand, 'poker-ok': pokerOk, 'rejoin-dev': rejoinDev, 'pos-danmaku': posDanmaku, 'pos-tamaire': posTamaire, 'doubt-limit': doubtLimit, 'ww-seven': wwSeven, 'tsuna-two': tsunaTwo, 'isu-two': isuTwo, 'make10-keys': make10Keys, 'yacht-gold': yachtGold }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);
// --no-start で開いた待合室で仕掛けを入れてから始める
const startGame = async ({ host, readyAll, sleep }) => {
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(600);
};
// ゲームの render を包んで、最後に描いた局面と描き方を window.__s・window.__o に置く（手が届いたときの「何もしない onMove」の描き方は拾わない）
const grabState = (p, id) => q(p, async (id) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const g = GAMES[id];
  if (g.__grab) return;
  const orig = g.render;
  g.render = function (root, s, o) { if (!/^\(\) => \{\s*\}$/.test(String(o?.onMove))) { window.__s = s; window.__o = o; } return orig.apply(this, arguments); };
  g.__grab = true;
}, id);
/* ---------- 人狼 ---------- */
async function jinroSame(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) {
    await grabState(p, 'jinro');
    // 人（CPU でない席）が全員、夜に行動する役になる種まで進める。両方の画面で同じに包むので局面はそろう
    await q(p, async () => {
      const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
      const G = GAMES.jinro;
      const i0 = G.init;
      G.init = function (n, seed, opt) {
        const humans = Array.from({ length: n }, (_, i) => i).filter((i) => !(opt?.cpus ?? []).includes(i));
        for (let k = 0; k < 2000; k++) {
          const s = i0.call(this, n, (seed + k) >>> 0, opt);
          if (humans.every((i) => ['wolf', 'seer', 'knight'].includes(s.roles[i]))) { window.__seedK = k; return s; }
        }
        return i0.call(this, n, seed, opt);
      };
    });
  }
  await startGame(ctx);
  const started = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'day' && !!document.querySelector('#board .jr-act'), null, 20000)));
  ok('前提: 2台とも人狼が始まった', started.every(Boolean), started);
  await sleep(2800);
  const me = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, role: window.__s.roles[window.__o.me], roles: window.__s.roles, k: window.__seedK }))));
  console.log('      （書き留め）役: ' + JSON.stringify(me));
  ok('前提: 人2人とも夜に行動する役になった', me.every((m) => ['wolf', 'seer', 'knight'].includes(m.role)), me);
  const humans = me.map((m) => m.me);

  // 投票へ（部屋を作った人が押して「はい」）
  await host.locator('#board .jr-act button', { hasText: '投票へ' }).first().click();
  await host.locator('.invite-pop:not(.closing) button', { hasText: 'はい' }).first().click({ timeout: 4000 });
  const voting = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'vote' && [...document.querySelectorAll('#board .jr-act button')].length > 0, null, 10000)));
  ok('前提: 2台とも投票の画面になった', voting.every(Boolean), voting);
  // 人2人が同じ CPU に入れる（人が追放されないように）。人狼の人がいれば、その人狼以外の CPU
  const target = await q(host, (humans) => {
    const s = window.__s;
    return s.cands.find((p) => !humans.includes(p) && s.roles[p] !== 'wolf');
  }, humans);
  const name = await q(host, (t) => window.__o.names[t], target);
  const voteRound = [];
  for (let round = 0; round < 2; round++) {
    const st = await q(host, () => ({ phase: window.__s.phase, vote: window.__s.vote, cands: window.__s.cands }));
    if (st.phase !== 'vote') break;
    const to = st.cands.includes(target) ? target : st.cands.find((p) => !humans.includes(p)) ?? st.cands[0];
    const nm = await q(host, (t) => window.__o.names[t].replace('🤖', '').trim(), to); // CPU のボタンは 🤖 の字の代わりに顔の絵（2026-12-17 から）
    const at = Date.now() + 700;
    const res = await Promise.all(pages.map((p) => q(p, ({ at, nm }) => new Promise((res) => {
      setTimeout(() => {
        const b = [...document.querySelectorAll('#board .jr-act button')].find((x) => x.textContent === nm);
        if (!b) return res({ pressed: false, btns: [...document.querySelectorAll('#board .jr-act button')].map((x) => x.textContent) });
        const t = Date.now();
        b.click();
        res({ pressed: true, t });
      }, Math.max(0, at - Date.now()));
    }), { at, nm })));
    voteRound.push({ vote: st.vote, to, res });
    ok(`前提: 投票${st.vote}回目 2台とも同じ瞬間に押せた（差 ${Math.abs((res[0].t ?? 0) - (res[1].t ?? 0))}ms）`, res.every((r) => r.pressed) && Math.abs(res[0].t - res[1].t) < 50, res);
    // 両方の画面で、2人の票が入った（または開票された）のを待つ
    const got = await Promise.all(pages.map((p) => waitFor(p, ({ humans, v }) => {
      const s = window.__s;
      const votes = s.phase === 'vote' && s.vote === v ? s.votes : s.lastVote?.v === v ? s.lastVote.votes : null;
      return !!votes && humans.every((h) => h in votes);
    }, { humans, v: st.vote }, 15000)));
    ok(`1 投票${st.vote}回目: 同じ瞬間に押した2人の票が、両方の画面の局面に入る`, got.every(Boolean), await Promise.all(pages.map((p) => q(p, () => ({ phase: window.__s.phase, vote: window.__s.vote, votes: window.__s.votes, last: window.__s.lastVote })))));
    // 開票（CPU も入れ終わる）まで待つ
    await Promise.all(pages.map((p) => waitFor(p, (v) => window.__s.phase !== 'vote' || window.__s.vote !== v, st.vote, 15000)));
    await sleep(500);
  }
  await shot(host, 'jinro-voted-host');
  const after = await Promise.all(pages.map((p) => q(p, () => ({ phase: window.__s.phase, day: window.__s.day, alive: window.__s.alive, step: window.__s.step, last: window.__s.lastVote }))));
  console.log('      （書き留め）開票のあと: ' + JSON.stringify(after));
  ok('前提: 開票のあと夜になった（人2人とも生きている）', after.every((a) => a.phase === 'night' && humans.every((h) => a.alive[h])), after);
  if (!after.every((a) => a.phase === 'night')) return { me, voteRound, after };

  // 夜: 2人が同じ瞬間に行動する。相手は人でも人狼でもない、生きているだれか（人狼の人の分は仲間を襲えないので人狼以外）
  await Promise.all(pages.map((p) => waitFor(p, () => [...document.querySelectorAll('#board .jr-act button')].length > 0, null, 8000)));
  await sleep(300);
  const day = after[0].day;
  const tgt = await q(host, (humans) => {
    const s = window.__s;
    return s.alive.map((a, p) => p).filter((p) => s.alive[p] && !humans.includes(p) && s.roles[p] !== 'wolf');
  }, humans);
  const nm2 = await q(host, (t) => window.__o.names[t].replace('🤖', '').trim(), tgt[0]);
  const at = Date.now() + 700;
  const res = await Promise.all(pages.map((p) => q(p, ({ at, nm }) => new Promise((res) => {
    setTimeout(() => {
      const b = [...document.querySelectorAll('#board .jr-act button')].find((x) => x.textContent === nm);
      if (!b) return res({ pressed: false, btns: [...document.querySelectorAll('#board .jr-act button')].map((x) => x.textContent) });
      const t = Date.now();
      b.click();
      res({ pressed: true, t, at: performance.now() });
    }, Math.max(0, at - Date.now()));
  }), { at, nm: nm2 })));
  ok(`前提: 夜 2台とも同じ瞬間に押せた（差 ${Math.abs((res[0].t ?? 0) - (res[1].t ?? 0))}ms）`, res.every((r) => r.pressed) && Math.abs(res[0].t - res[1].t) < 50, res);
  const dawned = await Promise.all(pages.map((p) => waitFor(p, (d) => window.__s.day > d || window.__s.phase === 'end', day, 12000)));
  ok('2a 夜が明けた（時間切れの45秒を待たずに、12秒のうちに）', dawned.every(Boolean), dawned);
  await sleep(800);
  await shot(host, 'jinro-dawn-host');
  await shot(g, 'jinro-dawn-guest');
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ step: window.__s.step, day: window.__s.day, phase: window.__s.phase, alive: window.__s.alive, night: window.__s.night, seen: window.__s.seen, log: window.__s.log }))));
  const roleOf = (h) => me.find((m) => m.me === h).role;
  const actedOn = (f, h) => {
    const r = roleOf(h);
    if (r === 'wolf') return f.night.bite[h] === tgt[0];
    if (r === 'seer') return f.seen.some((x) => x.d === day && x.to === tgt[0]);
    return f.night.guard === tgt[0];
  };
  ok('2b 同じ瞬間に押した2人の夜の行動が、両方の画面の局面に入る', fin.every((f) => humans.every((h) => actedOn(f, h))), { roles: humans.map(roleOf), tgt: tgt[0], fin: fin.map((f) => ({ night: f.night, seen: f.seen })) });
  ok('3 両方の画面の局面（手の数・日・生きている人・記録）がそろう', JSON.stringify(fin[0]) === JSON.stringify(fin[1]), fin);
  return { me, voteRound, after, tgt, fin: fin[0] };
}

/* ---------- ウミガメのスープ ---------- */
async function umiHand(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) await grabState(p, 'umigame');
  await startGame(ctx);
  const started = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'pick', null, 20000)));
  ok('前提: 2台とも問題を選ぶ場面になった', started.every(Boolean), started);
  await sleep(2600);
  const mine = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, setter: window.__s.setter }))));
  const [setP, othP] = mine[0].me === mine[0].setter ? [host, g] : [g, host];
  const othMe = (mine[0].me === mine[0].setter ? mine[1] : mine[0]).me;
  const setMe = mine[0].setter;
  // 1 出題者を代わる（本物の選択欄）
  await setP.selectOption('#board select.um-select:has(option[value=""])', String(othMe)); // 問題を選ぶ欄も um-select なので、空の「出題者を代わる…」がある方
  const handed = await Promise.all(pages.map((p) => waitFor(p, (to) => window.__s?.setter === to, othMe, 10000)));
  await sleep(600);
  const view = await Promise.all([othP, setP].map((p) => q(p, () => ({ text: document.querySelector('#board .jr-act, #board')?.innerText ?? '', pickBtn: [...document.querySelectorAll('#board button')].some((b) => b.textContent === 'この問題で始める'), sel: !!document.querySelector('#board select.um-select') }))));
  await shot(othP, 'umi-handed-new');
  ok('1 「出題者を代わる」で両方の画面の出題者が相手に替わる', handed.every(Boolean), handed);
  ok('1b 代わった人の画面に問題を選ぶ欄、元の出題者の画面に「…が問題を選んでいます」が出る', view[0].pickBtn && !view[1].pickBtn && /問題を選んでいます/.test(view[1].text), view.map((v) => ({ ...v, text: v.text.slice(0, 200) })));
  // 2 代わった出題者が問題を選ぶ → 元の出題者が質問 → はい
  await othP.locator('#board button', { hasText: 'この問題で始める' }).first().click();
  const asking = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'ask', null, 10000)));
  ok('前提: 問題が出た', asking.every(Boolean), asking);
  await sleep(500);
  const ask = async (text) => {
    await setP.fill('#board textarea.um-input', text);
    await setP.locator('#board button', { hasText: '質問する' }).first().click();
    await waitFor(othP, () => window.__s?.phase === 'reply', null, 10000);
    await sleep(300);
  };
  await ask('男は泣いていましたか？');
  await othP.locator('#board button', { hasText: 'はい' }).first().click();
  const replied = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.log?.[0]?.r === 'yes' && window.__s.phase === 'ask', null, 10000)));
  ok('2 代わった出題者が選んだ問題で、質問と「はい」の答えが両方の画面に入る', replied.every(Boolean), replied);
  await sleep(500);
  // 3 直す（本物の選択欄）
  const fixOpts = await q(othP, () => [...document.querySelectorAll('#board select.um-fix option')].map((o) => o.value));
  await othP.selectOption('#board select.um-fix', 'no');
  const fixed = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.log?.[0]?.r === 'no' && window.__s.log[0].fixed === true, null, 10000)));
  await sleep(600);
  const logs = await Promise.all(pages.map((p) => q(p, () => { const li = document.querySelector('#board .um-log li')?.cloneNode(true); li?.querySelector('select')?.remove(); return li?.textContent ?? ''; })));
  await shot(setP, 'umi-fixed-asker');
  await shot(othP, 'umi-fixed-setter');
  ok('3 出題者が「直す」で「いいえ」にすると、両方の画面の局面が いいえ・直した印になる', fixed.every(Boolean), { fixed, fixOpts });
  ok('3b 両方の画面のやりとりの欄に「いいえ」と「（直した）」が出る', logs.every((t) => /いいえ/.test(t) && /直した/.test(t) && !/はい[^え]/.test(t.replace(/いいえ/g, ''))), logs);
  ok('3c 回答者の画面には「直す」の欄が出ない', (await q(setP, () => document.querySelectorAll('#board select.um-fix').length)) === 0);
  // 4 続けて質問と答えが通る
  const turn = await q(host, () => window.__s.turn);
  ok('前提: 直したあとも番は元の出題者（回答者）のまま', turn === setMe, { turn, setMe });
  await ask('それは昼の出来事ですか？');
  await othP.locator('#board button', { hasText: '関係ありません' }).first().click();
  const more = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.log?.length === 2 && window.__s.log[1].r === 'na' && window.__s.log[0].r === 'no', null, 10000)));
  ok('4 直したあとも、続けて質問と答えが両方の画面に入る（直した答えはそのまま）', more.every(Boolean), more);
  const fin = await Promise.all(pages.map((p) => q(p, () => JSON.stringify({ setter: window.__s.setter, log: window.__s.log, step: window.__s.step, turn: window.__s.turn }))));
  ok('5 両方の画面の局面がそろう', fin[0] === fin[1], fin);
  return { setMe, othMe, fin: JSON.parse(fin[0]) };
}

/* ---------- ポーカー ---------- */
async function pokerOk(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) await grabState(p, 'poker');
  await startGame(ctx);
  const started = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.h?.phase === 'draw', null, 20000)));
  ok('前提: 2台とも交換の場面になった', started.every(Boolean), started);
  await sleep(2600);
  const rows = [];
  for (let hand = 0; hand < 2; hand++) {
    // 交換: 番の人が何も替えずに進める（ここは見る所ではないので手を直接送る）
    for (let k = 0; k < 12; k++) {
      const st = await q(host, () => window.__s.h.phase);
      if (st === 'end') break;
      for (const p of pages) await q(p, () => { const s = window.__s, o = window.__o; if (s.h.phase === 'draw' && s.h.toAct === o.me && o.canMove) o.onMove({ t: 'draw', idx: [] }); });
      await sleep(900);
    }
    const ended = await Promise.all(pages.map((p) => waitFor(p, () => window.__s.h.phase === 'end' && [...document.querySelectorAll('#board button')].some((b) => b.textContent === 'OK（次の勝負へ）'), null, 15000)));
    ok(`前提: ${hand + 1}回目の勝負の結果の画面になり、2台とも OK のボタンが出た`, ended.every(Boolean), ended);
    await sleep(1200);
    if (hand === 0) await shot(g, 'poker-result-guest');
    const handNo = await q(host, () => window.__s.handNo);
    const at = Date.now() + 700;
    const res = await Promise.all(pages.map((p) => q(p, (at) => new Promise((res) => {
      setTimeout(() => {
        const b = [...document.querySelectorAll('#board button')].find((x) => x.textContent === 'OK（次の勝負へ）');
        if (!b) return res({ pressed: false });
        const t = Date.now();
        b.click();
        res({ pressed: true, t });
      }, Math.max(0, at - Date.now()));
    }), at)));
    ok(`${hand + 1}回目 1 2台とも同じ瞬間に押せた（差 ${Math.abs((res[0].t ?? 0) - (res[1].t ?? 0))}ms）`, res.every((r) => r.pressed) && Math.abs(res[0].t - res[1].t) < 50, res);
    const t0 = Date.now();
    const next = await Promise.all(pages.map((p) => waitFor(p, (n) => window.__s.handNo > n, handNo, 15000)));
    const ms = Date.now() - t0;
    const last = await Promise.all(pages.map((p) => q(p, () => window.__s.last)));
    rows.push({ hand: handNo, ms, last });
    ok(`${hand + 1}回目 2 2人の OK が両方数えられ、10秒を待たずに次の勝負へ（${ms}ms・最後の手 ${JSON.stringify(last[0])}）`, next.every(Boolean) && ms < 6000 && last.every((l) => l?.t === 'next' && l.p >= 0), rows);
    await sleep(800);
    const fin = await Promise.all(pages.map((p) => q(p, () => JSON.stringify({ step: window.__s.step, handNo: window.__s.handNo, wins: window.__s.wins, h: window.__s.h }))));
    ok(`${hand + 1}回目 3 両方の画面の局面がそろう`, fin[0] === fin[1], fin.map((x) => x.slice(0, 300)));
  }
  return { rows };
}

/* ---------- 入り直しの引き継ぎ ---------- */
async function rejoinDev(ctx) {
  const { host, guests, sleep, shot, ok, base, code } = ctx;
  let g = guests[0];
  for (const p of [host, g]) await grabState(p, 'babanuki');
  await startGame(ctx);
  const started = await Promise.all([host, g].map((p) => waitFor(p, () => !!window.__s?.hands, null, 20000)));
  ok('前提: 2台とも始まった', started.every(Boolean), started);
  await sleep(2600);
  const seat = await q(g, () => window.__o.me);
  const n0 = await q(host, () => window.__o.names.length);
  const reopen = async (name) => {
    const c = g.context();
    await g.close(); // タブを閉じる（sessionStorage は消え、localStorage の端末の印 bg-dev と名前は残る）
    if (name === null) return null;
    const p = await c.newPage();
    p.on('pageerror', (e) => ctx.errs.push('入り直したゲスト: ' + String(e.message).slice(0, 200)));
    await p.goto(`${base}?room=${code}`);
    await p.waitForSelector('#ask-name');
    const pre = await p.inputValue('#ask-name');
    if (name) await p.fill('#ask-name', name);
    await grabState(p, 'babanuki');
    await p.press('#ask-name', 'Enter');
    await p.waitForSelector('#screen-play:not([hidden])');
    g = p;
    return pre;
  };
  const view = async (p) => q(p, () => ({ me: window.__o?.me, watching: !!window.__o?.watching, names: window.__o?.names }));
  // 1 すぐ同じ名前で
  const pre1 = await reopen('');
  const back1 = await waitFor(g, (seat) => window.__o?.me === seat && !!window.__s?.hands, seat, 20000);
  await sleep(1500);
  const v1 = await view(g), h1 = await view(host);
  await shot(g, 'rejoin-same-guest');
  ok('前提: 名前の小窓に前の名前が入っている', pre1 === 'ゲスト1', pre1);
  ok(`1 すぐ同じ名前で入り直すと、前の席（${seat}）に戻る（観戦の人にならない）`, back1 && v1.me === seat && !v1.watching, { seat, v1 });
  ok('1b 部屋を作った人の画面の席の数と名前は変わらない（1人のまま）', h1.names.length === n0 && h1.names[seat].includes('ゲスト1'), { n0, h1 });
  // 2 合図が途切れたあと別の名前で
  await reopen(null);
  await sleep(43000);
  const sub = await q(host, (seat) => !!window.__o?.sub?.[seat] || /CPU が代わり/.test(document.body.innerText), seat);
  console.log('      （書き留め）40秒たったときの部屋を作った人の画面の「CPU が代わりに」: ' + sub);
  // 閉じたゲストの入れ物（前のページの入れ物）を探す: ホストのものでない入れ物
  const gc = host.context().browser().contexts().filter((x) => x !== host.context());
  const p2 = await gc[gc.length - 1].newPage();
  p2.on('pageerror', (e) => ctx.errs.push('入り直したゲスト2: ' + String(e.message).slice(0, 200)));
  await p2.goto(`${base}?room=${code}`);
  await p2.waitForSelector('#ask-name');
  await p2.fill('#ask-name', 'あたらしい');
  await grabState(p2, 'babanuki');
  await p2.press('#ask-name', 'Enter');
  await p2.waitForSelector('#screen-play:not([hidden])');
  g = p2;
  const back2 = await waitFor(g, (seat) => window.__o?.me === seat && !!window.__s?.hands, seat, 20000);
  await sleep(1500);
  const v2 = await view(g), h2 = await view(host);
  await shot(g, 'rejoin-other-name-guest');
  await shot(host, 'rejoin-other-name-host');
  ok('2 合図が途切れたあと別の名前で入り直しても、前の席に戻る', back2 && v2.me === seat && !v2.watching, { seat, v2 });
  ok('2b 部屋を作った人の画面の席の数は変わらず、その席の名前が新しい名前になる', h2.names.length === n0 && h2.names[seat].includes('あたらしい'), { n0, h2 });
  // 3 戻った人が打てる: 番が来るまで待って、引く
  let moved = false;
  let st = null;
  for (let k = 0; k < 40 && !moved; k++) {
    st = await q(g, (seat) => ({ can: window.__o.canMove, turn: window.__s.turn, seat, left: window.__s.hands.map((h) => h.length), done: !!window.__o.result }), seat);
    if (st.done || st.left[seat] === 0) break;
    await q(host, () => { if (window.__o.canMove) document.querySelector('#board .bb-backs button.pcard')?.click(); }); // 部屋を作った人も自分の番には引く（引かないとその番で止まる）
    if (st.can) {
      const before = await q(host, () => window.__s.step ?? JSON.stringify(window.__s).length);
      const tgt = await g.locator('#board .bb-backs button.pcard').count();
      await q(g, () => document.querySelector('#board .bb-backs button.pcard')?.click());
      moved = await waitFor(host, (b) => (window.__s.step ?? JSON.stringify(window.__s).length) !== b, before, 6000);
      console.log('      （書き留め）引く札の候補: ' + tgt);
    }
    await sleep(800);
  }
  ok('3 戻った人がそのまま打てる（自分の番に札を引くと、部屋を作った人の局面が進む）', moved, st);
  return { seat, n0, v1, h1, v2, h2 };
}

/* ---------- アクションの位置の届き方 ---------- */
// 受け取った送りっぱなしを書き留める（ゲームの onStream を包む。受け取りの中身は変えない）
const armStream = (p, id) => q(p, async (id) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const G = GAMES[id];
  const orig = G.onStream;
  window.__st = [];
  G.onStream = function (d, from) { window.__st.push({ t: performance.now(), d, from }); return orig.apply(this, arguments); };
}, id);
const canvasBox = (p) => p.evaluate(() => { const c = document.querySelector('#board canvas'); const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });

async function posDanmaku(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) { await grabState(p, 'danmaku'); await armStream(p, 'danmaku'); }
  await startGame(ctx);
  const play = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play' && !!document.querySelector('#board canvas'), null, 20000)));
  ok('前提: 2台とも始まった', play.every(Boolean), play);
  await sleep(1500);
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  for (const p of pages) await q(p, () => { window.__st = []; window.__t0 = performance.now(); });
  // 2台とも、マウスで自機を左右に3往復（6秒）
  const wave = async (p, phase) => {
    const b = await canvasBox(p);
    for (let i = 0; i <= 60; i++) {
      const u = 0.5 + 0.4 * Math.sin((i / 20) * Math.PI + phase);
      await p.mouse.move(b.x + b.w * u, b.y + b.h * 0.8);
      await sleep(100);
    }
  };
  await Promise.all([wave(host, 0), wave(g, Math.PI / 2)]);
  await shot(host, 'pos-danmaku-host');
  const rows = [];
  for (const [rx, sx, nm] of [[host, 1, 'ゲスト→部屋を作った人'], [g, 0, '部屋を作った人→ゲスト']]) {
    const log = await q(rx, () => window.__st.map((e) => ({ t: e.t - window.__t0, a: e.d?.a })));
    const from = seats[sx];
    const pts = log.map((e) => ({ t: e.t, p: (e.a ?? []).find((x) => x[0] === from) })).filter((e) => e.p);
    const dur = Math.max(1, (pts.at(-1)?.t ?? 0) - (pts[0]?.t ?? 0)) / 1000;
    const rate = pts.length / Math.max(dur, 1);
    let gap = 0;
    for (let i = 1; i < pts.length; i++) gap = Math.max(gap, pts[i].t - pts[i - 1].t);
    const xs = pts.map((e) => e.p[1]);
    const span = xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
    rows.push({ nm, n: pts.length, dur: +dur.toFixed(1), rate: +rate.toFixed(1), gap: Math.round(gap), span: +span.toFixed(2) });
    ok(`1 ${nm}: 位置が1秒に3通以上・間が1秒以内で届く（${pts.length}通・${rate.toFixed(1)}通/秒・最大の間 ${Math.round(gap)}ms）`, pts.length >= 15 && rate >= 3 && gap <= 1000, rows.at(-1));
    ok(`2 ${nm}: 届いた位置が動かした向きについてくる（横の幅 ${span.toFixed(2)}）`, span >= 0.4, rows.at(-1));
  }
  return { seats, rows };
}

async function posTamaire(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) { await grabState(p, 'tamaire'); await armStream(p, 'tamaire'); }
  await startGame(ctx);
  const play = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play' && !!document.querySelector('#board canvas'), null, 20000)));
  ok('前提: 2台とも始まった', play.every(Boolean), play);
  await sleep(1200);
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  for (const p of pages) await q(p, () => { window.__st = []; });
  // パチンコ: 手の高さ（HAND_Y）の所を押して、真下へ引いて離す（3球ずつ、少しずつ横へずらす）
  const hy = await q(host, async () => { const m = await import(new URL('js/games/tamaire.js', location.href).href); return m.HAND_Y; });
  const throwAt2 = async (p, k) => {
    const b = await canvasBox(p);
    const sc = b.w;
    const x = b.x + sc * (0.35 + 0.15 * k), y = b.y + sc * hy;
    await p.mouse.move(x, y);
    await p.mouse.down();
    for (let i = 1; i <= 8; i++) { await p.mouse.move(x + i, y + i * sc * 0.02); await sleep(16); }
    await p.mouse.up();
    await sleep(450);
  };
  for (let k = 0; k < 3; k++) await Promise.all([throwAt2(host, k), throwAt2(g, k)]);
  await sleep(1500);
  await shot(host, 'pos-tamaire-host');
  const rows = [];
  for (const [rx, sx, nm] of [[host, 1, 'ゲスト→部屋を作った人'], [g, 0, '部屋を作った人→ゲスト']]) {
    const log = await q(rx, () => window.__st.map((e) => ({ from: e.from, b: e.d?.b })));
    const got = log.filter((e) => e.from === seats[sx] && Array.isArray(e.b));
    rows.push({ nm, got: got.length });
    ok(`1 ${nm}: 投げた3球が相手の画面に届く（${got.length}通）`, got.length === 3, { rows, seats, log: log.slice(0, 6) });
  }
  return { seats, rows, hy };
}

/* ---------- ダウトの400回 ---------- */
async function doubtLimit(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) {
    await grabState(p, 'doubt');
    await q(p, async () => {
      const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
      const G = GAMES.doubt;
      const i0 = G.init;
      G.init = function () { const s = i0.apply(this, arguments); s.plays = 399; return s; };
    });
    await q(p, () => { window.__stamp = null; new MutationObserver(() => { const e = document.querySelector('.end-stamp'); if (e && !window.__stamp) window.__stamp = e.textContent; }).observe(document.body, { subtree: true, childList: true }); });
  }
  await startGame(ctx);
  const started = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.plays === 399, null, 20000)));
  ok('前提: 2台とも出した回数 399 から始まった', started.every(Boolean), started);
  await sleep(2600);
  // 人の番・ダウトの受付で、ゲームの cpu() の答えを送る（決着するまで）
  let ended = false;
  for (let k = 0; k < 60 && !ended; k++) {
    for (const p of pages) {
      await q(p, async () => {
        const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
        const s = window.__s, o = window.__o;
        if (!o.canMove || s.phase === 'end') return;
        const m = GAMES.doubt.cpu(s, o.me);
        if (m) o.onMove(m);
      });
    }
    ended = (await q(host, () => window.__s.phase)) === 'end';
    await sleep(500);
  }
  const ends = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'end' && !!window.__stamp, null, 15000)));
  await sleep(1200);
  await shot(host, 'doubt-limit-host');
  await shot(g, 'doubt-limit-guest');
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ plays: window.__s.plays, winner: window.__s.winner, hands: window.__s.hands.map((h) => h.length), step: window.__s.step, status: document.getElementById('status')?.innerText ?? '', stamp: window.__stamp ?? '' }))));
  console.log('      （書き留め）決着: ' + JSON.stringify(fin.map((x) => ({ ...x, status: x.status.slice(0, 80) }))));
  ok('1 400回目の受付が締まると、両方の画面で決着する', ended && ends.every(Boolean) && fin.every((x) => x.plays === 400), fin);
  const fewest = Math.min(...fin[0].hands);
  ok('2 勝ちは手札がいちばん少ない人（並んだら席の番号の小さい人）', fin.every((x) => x.winner === x.hands.findIndex((h) => h === fewest)), fin);
  ok('3 両方の画面に判子が出て、局面がそろう', fin.every((x) => x.stamp) && JSON.stringify({ ...fin[0], status: 0, stamp: 0 }) === JSON.stringify({ ...fin[1], status: 0, stamp: 0 }), fin);
  return { fin };
}

/* ---------- ワードウルフの7人 ---------- */
async function wwSeven(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const pages = [host, ...guests];
  for (const p of pages) await grabState(p, 'wordwolf');
  await startGame(ctx);
  const started = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'talk', null, 25000)));
  ok(`前提: 7台とも始まった（${started.filter(Boolean).length}台）`, pages.length === 7 && started.every(Boolean), started);
  await sleep(2800);
  const st = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, n: window.__s.n, wolves: window.__s.wolves, words: window.__s.words, text: document.getElementById('board').innerText }))));
  const wolves = st[0].wolves;
  const words = st[0].words;
  console.log('      （書き留め）ウルフ ' + JSON.stringify(wolves) + '・お題 ' + JSON.stringify(words));
  ok('1 ウルフが2人配られる（7人）', st.every((x) => x.n === 7 && JSON.stringify(x.wolves) === JSON.stringify(wolves)) && wolves.length === 2, st.map((x) => ({ me: x.me, wolves: x.wolves })));
  const own = st.map((x) => { const mine = words[wolves.includes(x.me) ? 1 : 0], other = words[wolves.includes(x.me) ? 0 : 1]; return { me: x.me, mine: x.text.includes(mine), other: x.text.includes(other) }; });
  ok('1b 各自の画面に自分のお題だけが出る', own.every((x) => x.mine && !x.other), own);
  await shot(pages[st.findIndex((x) => x.me === wolves[0])], 'ww7-wolf');
  await shot(pages[st.findIndex((x) => !wolves.includes(x.me))], 'ww7-village');
  // 投票へ
  await host.locator('#board button', { hasText: '投票へ' }).first().click();
  await host.locator('.invite-pop:not(.closing) button', { hasText: 'はい' }).first().click({ timeout: 4000 });
  const voting = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'vote', null, 10000)));
  ok('前提: 7台とも投票の場面になった', voting.every(Boolean), voting);
  await sleep(1200);
  const [A, B] = wolves;
  const at = Date.now() + 800;
  const res = await Promise.all(pages.map((p, i) => q(p, ({ at, to }) => new Promise((res) => {
    setTimeout(() => {
      const nm = window.__o.names[to];
      const b = [...document.querySelectorAll('#board button')].find((x) => x.textContent === nm);
      if (!b) return res({ pressed: false, nm, btns: [...document.querySelectorAll('#board button')].map((x) => x.textContent) });
      b.click();
      res({ pressed: true });
    }, Math.max(0, at - Date.now()));
  }), { at, to: st[i].me === A ? B : A })));
  ok('前提: 7台とも同じころに投票を押せた', res.every((r) => r.pressed), res);
  const guess = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'guess', null, 15000)));
  const votes = await q(host, () => window.__s.history?.at?.(-1) ?? window.__s.votes);
  ok(`2 7人の票が全部数えられ、ウルフ（${A}）が答える場面になる`, guess.every(Boolean), { guess, votes });
  await sleep(1200);
  const wa = pages[st.findIndex((x) => x.me === A)];
  await wa.fill('#board input', 'まちがい');
  await wa.locator('#board button', { hasText: '答える' }).first().click();
  const judge = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'judge', null, 10000)));
  ok('前提: 外れの答えで、答え合わせの場面になった', judge.every(Boolean), judge);
  await sleep(800);
  const vi = st.findIndex((x) => !wolves.includes(x.me));
  await pages[vi].locator('#board button', { hasText: 'ちがう' }).first().click();
  const end = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'end', null, 10000)));
  await sleep(1500);
  await shot(wa, 'ww7-end-wolf');
  await shot(pages[vi], 'ww7-end-village');
  const fin = await Promise.all(pages.map((p) => q(p, () => ({ me: window.__o.me, side: window.__s.winSide, step: window.__s.step, status: document.getElementById('status')?.innerText.split('\n')[0] ?? '' }))));
  console.log('      （書き留め）結果: ' + JSON.stringify(fin));
  ok('3 7台ともウルフ以外の勝ちになり、ウルフ2人の画面は負け・ほかは勝ち', end.every(Boolean) && fin.every((x) => x.side === 'village' && (wolves.includes(x.me) ? /負け/.test(x.status) : /勝ち/.test(x.status))), fin);
  ok('3b 7台の局面がそろう', new Set(fin.map((x) => x.step + ':' + x.side)).size === 1, fin);
  return { wolves, words, fin };
}

/* ---------- 綱引き連打 ---------- */
async function tsunaTwo(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) await grabState(p, 'tsuna');
  await startGame(ctx);
  const play = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'play', null, 20000)));
  ok('前提: 2台とも綱引きが始まった', play.every(Boolean), play);
  await sleep(300);
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  const N = 48;
  const press = async (p) => { for (let i = 0; i < N; i++) { await p.keyboard.press(' '); await sleep(160); } };
  await Promise.all(pages.map(press));
  await sleep(2000);
  await shot(host, 'tsuna-two-host');
  const st = await Promise.all(pages.map((p) => q(p, () => ({ taps: window.__s.taps.slice(), pos: window.__s.pos ?? null, phase: window.__s.phase }))));
  console.log('      （書き留め）連打の合計: ' + JSON.stringify(st) + '・席 ' + JSON.stringify(seats));
  for (const [rx, sx, nm] of [[0, 1, 'ゲスト→部屋を作った人'], [1, 0, '部屋を作った人→ゲスト']]) {
    const got = st[rx].taps[seats[sx]];
    ok(`1 ${nm}: 押した ${N}回のうち ${got}回が相手の画面の局面に入る`, got >= N * 0.9, st);
  }
  ok('2 両方の画面の局面（連打の合計・綱の位置）がそろう', JSON.stringify(st[0]) === JSON.stringify(st[1]), st);
  return { seats, st };
}

/* ---------- 椅子取りゲーム ---------- */
async function isuTwo(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) await grabState(p, 'isutori');
  await startGame(ctx);
  const ready = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.phase === 'wait' && window.__s.r === 1, null, 20000)));
  ok('前提: 2台とも1回目が始まった', ready.every(Boolean), ready);
  // 各自の画面で止まったのを見てから、決めた遅れでスペースキー（ページの keydown へ）
  const arm = (p, delay) => q(p, (delay) => {
    window.__pressAt = null;
    const tick = () => {
      if (document.querySelector('#board .it-field.stopped')) {
        setTimeout(() => { window.__pressAt = performance.now(); window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); }, delay);
        return;
      }
      requestAnimationFrame(tick);
    };
    tick();
  }, delay);
  await arm(g, 300);
  await arm(host, 1500);
  const seats = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  const done = await Promise.all(pages.map((p) => waitFor(p, () => window.__s?.last?.r === 1, null, 25000)));
  ok('前提: 2台とも1回目の結果が出た', done.every(Boolean), done);
  await sleep(800);
  await shot(g, 'isu-two-guest');
  const last = await Promise.all(pages.map((p) => q(p, () => window.__s.last)));
  console.log('      （書き留め）1回目: ' + JSON.stringify(last[0]) + '・席 ' + JSON.stringify(seats));
  const L = last[0];
  const [hm, gm] = [L.acts[seats[0]], L.acts[seats[1]]];
  ok(`1 2人の速さが両方入り、自分の画面で測った速さになる（ゲスト ${gm}ms・部屋を作った人 ${hm}ms）`, Number.isInteger(gm) && Number.isInteger(hm) && Math.abs(gm - 300) <= 150 && Math.abs(hm - 1500) <= 200, L);
  const vals = L.players.map((p) => L.acts[p]).filter((v) => v !== null);
  const slow = Math.max(...vals);
  ok('2 抜けたのはいちばん遅い人', L.out.length === 1 && L.acts[L.out[0]] === slow, L);
  ok('3 両方の画面の結果がそろう', JSON.stringify(last[0]) === JSON.stringify(last[1]), last);
  return { seats, L };
}

/* ---------- 10を作れのキーボード ---------- */
async function make10Keys(ctx) {
  const { host, sleep, shot, ok } = ctx;
  await grabState(host, 'make10');
  await startGame(ctx);
  const rows = [];
  for (let k = 0; k < 2; k++) {
    const open = await waitFor(host, (k) => window.__s?.phase === 'open' && window.__s.q === k, k, 30000);
    if (!open) { rows.push({ k, err: '問題が出ない' }); break; }
    await sleep(800);
    const ex = await q(host, async () => {
      const m = await import(new URL('js/games/make10.js', location.href).href);
      const Q = window.__s.qs[window.__s.q];
      return m.solveAll(Q.nums, Q.goal ?? 10)[0];
    });
    const typed = ex.replace(/\*/g, 'x');
    const half = Math.floor(typed.length / 2);
    await host.keyboard.type(typed.slice(0, half), { delay: 40 });
    await host.keyboard.type(')', { delay: 40 }); // 余計な字
    await host.keyboard.press('Backspace');
    await host.keyboard.type(typed.slice(half), { delay: 40 });
    await sleep(200);
    const shown = await q(host, () => document.querySelector('#board .mk-line')?.textContent ?? '');
    if (k === 0) await shot(host, 'make10-keys-typed');
    await host.keyboard.press('Enter');
    const got = await waitFor(host, (k) => window.__s.q === k && window.__s.solved[window.__o.me] !== null, k, 5000);
    rows.push({ k, ex, typed, shown, got });
    // 次の問題へ（締め切りを待つ）
  }
  console.log('      （書き留め）' + JSON.stringify(rows));
  ok('1 キーボードで打った式が2問とも正解として局面に入る（x は ×・Backspace で1字消える）', rows.length === 2 && rows.every((r) => r.got), rows);
  ok('2 打っている間の式の欄に打った字が出る', rows.every((r) => r.shown.replace(/[\s]/g, '').length >= r.ex.length - 2), rows);
  return { rows };
}

/* ---------- ヨットの金の帯 ---------- */
async function yachtGold(ctx) {
  const { host, guests, sleep, shot, ok } = ctx;
  const [g] = guests;
  const pages = [host, g];
  for (const p of pages) {
    await grabState(p, 'yacht');
    await q(p, async () => {
      const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
      const { mulberry32 } = await import(new URL('js/games/util.js', location.href).href);
      const G = GAMES.yacht;
      const roll = (seed, p, r, k) => { const rng = mulberry32((seed ^ Math.imul(p + 1, 0x9e3779b1) ^ Math.imul(r * 4 + k + 1, 0x85ebca6b)) >>> 0); return Array.from({ length: 5 }, () => 1 + Math.floor(rng() * 6)); };
      const i0 = G.init;
      G.init = function (n, seed, opt) {
        const h = Array.from({ length: n }, (_, i) => i).find((i) => !(opt?.cpus ?? []).includes(i));
        for (let k = 0; k < 50000; k++) { const d = roll((seed + k) >>> 0, h, 0, 1); if (d.every((x) => x === d[0])) { window.__lucky = h; return i0.call(this, n, (seed + k) >>> 0, opt); } }
        return i0.call(this, n, seed, opt);
      };
      window.__cut = [];
      new MutationObserver(() => { const e = document.querySelector('.cut-fx'); if (e && !e.dataset.seen) { e.dataset.seen = '1'; window.__cut.push({ text: e.textContent, c: e.style.getPropertyValue('--c'), bg: getComputedStyle(e.firstElementChild ?? e).backgroundColor + '|' + getComputedStyle(e).backgroundImage.slice(0, 80) }); } }).observe(document.body, { subtree: true, childList: true });
    });
  }
  await startGame(ctx);
  const started = await Promise.all(pages.map((p) => waitFor(p, () => !!window.__s?.pl && window.__lucky !== undefined, null, 20000)));
  ok('前提: 2台とも始まった', started.every(Boolean), started);
  await sleep(2800);
  const lucky = await q(host, () => window.__lucky);
  const mine = await Promise.all(pages.map((p) => q(p, () => window.__o.me)));
  const lp = pages[mine.indexOf(lucky)];
  ok('前提: 5つそろう人が人の席', !!lp, { lucky, mine });
  await q(lp, () => window.__o.onMove({ t: 'roll', r: 0, k: 1, keep: [false, false, false, false, false] }));
  const rolled = await waitFor(lp, (h) => { const d = window.__s.pl[h].dice; return d && d.every((x) => x === d[0]); }, lucky, 8000);
  ok('前提: 振った目が5つそろった', rolled, await q(lp, (h) => window.__s.pl[h], lucky));
  await sleep(1500);
  await q(lp, () => window.__o.onMove({ t: 'score', r: 0, cat: 11 }));
  await Promise.all(pages.map((p) => waitFor(p, () => window.__cut.length > 0, null, 6000)));
  await sleep(350);
  await shot(pages[mine.indexOf(lucky) ^ 1], 'yacht-gold-other');
  const cuts = await Promise.all(pages.map((p) => q(p, () => window.__cut)));
  console.log('      （書き留め）帯: ' + JSON.stringify(cuts));
  ok('1 2台とも帯に「ヨット！ 50点」が出る', cuts.every((c) => c.some((x) => x.text === 'ヨット！ 50点')), cuts);
  ok('2 帯の色が金（#c9930a）', cuts.every((c) => c.some((x) => x.text === 'ヨット！ 50点' && x.c.trim() === '#c9930a')), cuts);
  return { lucky, cuts };
}
