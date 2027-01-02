// play-two.mjs の --script に書く確かめの台本の、共通の部品（2026-12-12。日付ごとの台本 tools/probes/unverified-1209a〜1211d.mjs が
// 毎回作り直していた部品を1つにした。作り直すたびに書き誤り・待ち方の誤りで流し直しになっていたため）。
//
// ■ 新しい台本を書く前に「見るだけ」で1回流す（CLAUDE.md の決まり）: このファイルをそのまま --script に渡すと、確かめずに中身を書き出すだけの台本になる。
//     node tools/play-two.mjs <ゲーム> --no-start --script tools/probe-kit.mjs [--rule …]
//   部屋の全員の画面で、局面（render に渡る s）と描き方（o）の中身・盤と下の段の押せる部品と字・入れ物の class の数・上の知らせを書き出す。
//   LOOK_AT=<ミリ秒,…>（既定 3000）で、始めてから書き出す時刻をいくつも選べる。--no-start を付けないと最初の描き方に間に合わず、局面が拾えないことがある。
//
// ■ 確かめの台本の形（tools/run-checks.mjs でまとめて流す。1つずつなら play-two.mjs に PROBE_CHECK=<名前> を付けて直に流してもよい）:
//     import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';
//     export const checks = { 'aaa-two': { game: 'aaa', args: ['--rule', 'x=1'], max: 300 }, … };   // run-checks.mjs が読む。args は play-two.mjs の引数（--no-start は付けなくても付く）
//     export default kit({ 'aaa-two': aaaTwo, … });                                                // PROBE_CHECK の名前の関数を呼ぶ
//     async function aaaTwo(ctx) { const { host, guests, ok, timeLeft, overTime } = ctx; … ok('1 …', 条件, 書き出す値); return 値; }
//   ok(名前, 条件, 値) は「OK  名前」「NG  名前」を出す（NG のときだけ値を書き出す）。最後に NG があれば投げる（play-two.mjs の終了コードが 2 になる）。
//   ページの例外は全員の画面で数え、あれば「ページの例外が出ない」を NG にする（ctx.join で入れた人も数える）。
//   決着まで続ける繰り返しは while (timeLeft() > 0) で回し、抜けたあと決着していなければ overTime('決着まで') を呼ぶ。
//   「上限  決着まで」と出て、NG とは分けて数えられる（台本の上限で打ち切っただけで、ゲームが悪いとは限らないため）。
//   timeLeft() は run-checks.mjs が決めた上限（CHECK_LIMIT_S 秒）から、play-two.mjs が後始末に使う 20秒を引いた残り（ミリ秒）。直に流したときは --timeout が分からないので 150秒から数える。
//
// ■ 場面の作り方の見本（前に書いた台本の、どの部品を写せばよいか。ファイルはどれも tools/probes/ の中。同じ確かめが前に無いかも、書く前に見る物の言葉で検索する）
//   いちばん新しい8本: unverified-0101-g1（アプリ版のふり・ホーム・画面の幅・切り欠き・時計を進める）-g2（待合室と知らせ・全部のゲームの見出しを早送りで見る）-g3（連勝・成績・交代・詳細設定を変えて最後まで）
//     -g4（盤）-g5（札・牌・玉・押している間に描き直す）-g6（話す遊び・人7人）-g7（早押し・パズル・指の合図）-g8（アクション・描く重さ）。先頭に、確かめの名前と見る物の一覧がある。
//   横向き: 選択肢の早押しは yoko-choices、絵と地図は yoko-figures、盤は yoko-boards（812x375）と unverified-0101-g1 の low-1〜3（高さ300・切り欠き）。
//   局面を作る: init を包んで作った局面から始める from・play（ply か count を持つ局面だけ。ほかは unverified-1229c の act・turnAct）は unverified-1229b ／ 作った局面を部屋の画面に描いて止める paint は unverified-1222b、
//     重ねて描く stage は unverified-1224b ／ apply を使って目当ての局面に着く手の並びを探す race-crash は unverified-1210b ／ 種を選ぶ・CPU の手を決める arm は unverified-1209c、席順の乱数を決めるのは unverified-1209e の baba-clash ／
//     部屋を使わず描かせるページは unverified-1211-page（麻雀を種を変えて進めて局面を探す mjFind。CPU は役牌しかポンしないので、喰いタンは pick で打ち方を差し替える）を unverified-1203-view.mjs --page <ページ> で開く
//     （ページに <base href="../../app/"> を置かないと、牌と札の絵が空になる）。
//   最後まで打つ: 2台で自動で打つのは auto-two（新しいゲームは id を足す）／ CPU の間を詰めて決着まで進めるのは unverified-1224 の begin の fast ／ 人2〜7人を同時に動かすのは unverified-1211c ／ 人5人と観戦は unverified-1210b の oni-two ／
//     人2人が見るだけで CPU に打たせるのは unverified-1209c の bench ／ もう一回で同じ手にする・開き直して続きから・2連勝して待合室へ戻る・鍵のかかった部屋は unverified-1230。
//   動きを見る: 描き替えごとに好きな値を書き留める watch・steps は unverified-1229c、位置・傾き・濃さの record と裏返りの turns・途中で描き直す redraw は unverified-1224（描き直しで物が作り直されても同じ場面の続きと数える record・take・split は
//     unverified-1223。重い検査と同時に流すと1こま飛ぶので、1回の進みは全体の6割まで許す）／ 動きの名前の一覧 armAnims・盤が作り直されたかの armFx・字と地の明るさの差 contrast は unverified-1209b ／ 決着の判子とスローの順 armEnd は unverified-1209a ／
//     ゲストと観戦の画面で駒を見るのは unverified-1222d ／ canvas の輪と字は描く命令を包む armCanvas（unverified-1222）、切り抜いた広さは armKg・areaOf（unverified-1210c）。
//     ゲームの render を描き直させるには「👓 見やすさ」の字の大きさを切り替える（盤の印 boardSig が変わる。「もう一回」の票や画面の幅では呼ばれない）。
//   押す・なぞる: 本物の指の合図（2本指・離さずなぞる）は CDP のタッチで送る fingers（unverified-1222b）、2本指を重ねる連打・押した指を滑らせるは unverified-1224b、マウスでつまむ dragTo は unverified-1209a、
//     番号つきの指の合図 fire と数字を入れる npTools は unverified-1209d、本物のキーは unverified-1211c の make10-keys。鳴った音の名前を書き留めるのは unverified-1209d の oto-leave。
//   通信: 届かない手は受け取る画面の JSON.parse を包んで捨てる armNet・dropMoves（unverified-1222。捨てるのは最初の1通だけ。送り直しまで捨てると運で落ち、捨て続けても次の手で一覧ごと届く）／ 遅らせる・ためて渡す __drop は unverified-1209、
//     つなぎを切る __clients は unverified-1210a、受け取りの登録を遅らせる __netDelay は unverified-1210c ／ 部屋を作った人の画面を止める・つなぎを切る・空いた席に入る・ほぼ同時に押す・観戦の名前は unverified-1226-u1〜u6 ／
//     画面の JavaScript を丸ごと止めるのは CDP の Debugger.pause（unverified-1223 の freeze-yield）／ 決まった時刻に答えを渡す cupClock は unverified-1210a（遅れを一律に足すと本物の遅れが乗って運で落ちる）／ ゲストの時計だけ進める slideLate は unverified-1209c。
//   中の状態を出す: 読み込むファイルに1行足すのは page.route で差し替える hkArm（unverified-1222c。写しは要らない）。hockey.js の __hk と hold・concede・release、yuki.js の __yui は unverified-1210b、sumo.js の __sm は unverified-1210c。
//   色と字: ゲストを暗い色の組で始める startWith は unverified-1209a ／ 全部のゲームの結果の画面を大きい字と暗い色で測るのは unverified-1226-u6 の tour-1〜6 を別々の命令で同時に
//     （U6_SCENES=end U6_JUMP=1 U6_SHORT=1 U6_LIMIT=20000 U6_JOBS=2。3分ほど・約9GB。ダウトは U6_LIMIT=80000 で別に。エアホッケーと紙相撲は hockey-dark・sumo-dark）。
//   持ち主でない端末のホームでは「🔑 コードで入る」が隠れ、コードの欄は開いたまま（閉じる操作は持ち主の端末だけ）。
//   まとめて流すとき: 名前ごとに別の run-checks.mjs を5つまで同時に（CPU が埋まっているときは3つまで。6つでは確認用サーバーが起きずに落ちた）。壊す確認で狙いが早く落ちると、同時に流していて途中だった確かめまで NG と数えられることがある（止め方のせいと見ているが未確認）。
import fs from 'node:fs';

export const q = (p, fn, arg) => p.evaluate(fn, arg);
// 条件が成り立つまで待つ（成り立てば true・時間切れなら false。投げない）
export const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);

// --no-start で開いた待合室で、仕掛け（grabState など）を入れてから始める。始めてから入れると最初の描き方に間に合わない
export const startGame = async ({ host, readyAll, sleep }) => {
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(600);
};

// ゲームの render を包んで、最後に描いた局面と描き方を window.__s・window.__o、ゲームを window.__G に置く。
// 手が届いたときの動き（main.js の replayLast）で前の局面を「何もしない onMove」で描くことがあるので、それは拾わない。
// 画面に出ない入れ物に描いたもの（2回押して置くの1回目の薄い絵。main.js の ghostOne）も拾わない（2026-12-22）
export const grabState = (p, id) => q(p, async (id) => {
  const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
  const g = GAMES[id];
  if (!g) throw new Error(`ゲームが無い: ${id}`);
  window.__G = g;
  if (g.__grab) return;
  const orig = g.render;
  g.render = function (root, s, o) { if (root?.isConnected && !/^\(\) => \{\s*\}$/.test(String(o?.onMove))) { window.__s = s; window.__o = o; } return orig.apply(this, arguments); };
  g.__grab = true;
}, id);

// 部屋を作った人の画面の CPU の予約（main.js の scheduleCpu の fire）を、止めたり流したりできるようにする。始める前に armCpu、場面を作る間だけ holdCpu、済んだら freeCpu（溜めた分をまとめて打つ。返すのはその数）。
// 手札の並べ替えのように、途中でほかの人の手が届くと元へ戻る決まりの動きを、PC の混み具合に左右されずに見たいとき
export const armCpu = (host) => q(host, () => {
  if (window.__cpuGo) return;
  const st = window.setTimeout;
  window.__cpuHold = false; window.__cpuHeld = [];
  window.setTimeout = function (fn, ms, ...a) {
    if (typeof fn !== 'function' || !/cpuKeys\[p\]/.test(Function.prototype.toString.call(fn))) return st.call(window, fn, ms, ...a);
    return st.call(window, () => { if (window.__cpuHold) window.__cpuHeld.push(fn); else fn(); }, ms);
  };
  window.__cpuGo = () => { const fs = window.__cpuHeld.splice(0); window.__cpuHold = false; for (const f of fs) f(); return fs.length; };
});
export const holdCpu = (host) => q(host, () => { window.__cpuHold = true; });
export const freeCpu = (host) => q(host, () => window.__cpuGo());

// 決着の判子（main.js の .end-stamp）が出たら、字を window.__stamp、時刻を window.__stampAt に書き留める。始める前に入れる
export const armStamp = (p) => q(p, () => {
  window.__stamp = null;
  window.__stampAt = null;
  new MutationObserver((_, mo) => {
    const e = document.querySelector('.end-stamp');
    if (e) { window.__stamp = e.textContent; window.__stampAt = performance.now(); mo.disconnect(); }
  }).observe(document.body, { subtree: true, childList: true });
});
// 全員の画面で判子が出るまで待つ（画面ごとの true/false の並び）
export const waitStamp = (pages, ms = 15000) => Promise.all(pages.map((p) => waitFor(p, () => !!window.__stamp, null, ms)));

// 同じ画面のまま、ホームの「部屋に入る」から部屋コードで入り直す
export async function rejoinByCode(p, code) {
  await p.evaluate(() => { const b = document.getElementById('btn-join-open'); if (b && !b.hidden && !document.getElementById('join-fold').classList.contains('open')) b.click(); });
  await p.waitForTimeout(400);
  await p.click('#join-code');
  await p.keyboard.type(code);
  await p.waitForSelector('#ask-name', { timeout: 8000 });
  await p.press('#ask-name', 'Enter');
  await p.waitForSelector('#screen-play:not([hidden])', { timeout: 10000 });
}

// 1つの画面の中身を書き出す（「見るだけ」の流しと、台本の途中で様子を見たいとき）
export async function look(p, label = '') {
  const v = await q(p, () => {
    const cut = (x, n) => { let t; try { t = JSON.stringify(x); } catch (e) { t = String(e); } return t && t.length > n ? t.slice(0, n) + '…' : t; };
    const s = window.__s, o = window.__o;
    const txt = (e) => (e.innerText || e.value || e.getAttribute('aria-label') || e.title || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    const parts = (sel) => [...document.querySelectorAll(`${sel} button, ${sel} input, ${sel} select, ${sel} textarea, ${sel} [data-i], ${sel} [role=button]`)]
      .filter((e) => e.offsetParent !== null).slice(0, 40)
      .map((e) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}${e.disabled ? '[disabled]' : ''}「${txt(e)}」`);
    const cls = {};
    for (const e of document.querySelectorAll('#board *')) for (const c of e.classList) cls[c] = (cls[c] ?? 0) + 1;
    return {
      状態: s ? { 鍵: Object.keys(s), 中身: cut(s, 1500) } : '（window.__s が無い。grabState を始める前に入れたか）',
      描き方: o ? Object.fromEntries(Object.entries(o).map(([k, x]) => [k, typeof x === 'function' ? 'ƒ' : cut(x, 120)])) : null,
      上の知らせ: document.querySelector('#status')?.innerText.replace(/\s+/g, ' ').slice(0, 120) ?? null,
      判子: document.querySelector('.end-stamp')?.textContent ?? null,
      盤の部品: parts('#board'), 下の段: parts('#controls'), 大きなボタン: parts('#dock'),
      盤の中のclass: Object.entries(cls).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([c, n]) => `${c}×${n}`).join(' '),
      canvas: document.querySelectorAll('#board canvas').length,
    };
  });
  console.log(`---- 見るだけ ${label}`);
  for (const [k, x] of Object.entries(v)) console.log(`  ${k}: ${typeof x === 'string' ? x : JSON.stringify(x)}`);
  return v;
}

// 確かめの台本の入口を作る。T は { 名前: async (ctx) => 値 }。ctx は play-two.mjs の ctx に ok・errs・timeLeft・overTime・pages を足したもの
export function kit(T) {
  return async function (ctx0) {
    const name = process.env.PROBE_CHECK ?? '';
    const fn = T[name];
    if (!fn) throw new Error(`PROBE_CHECK が分からない: 「${name}」（${Object.keys(T).join(' ')}）`);
    const checks = {};
    const ok = (label, v, info) => {
      checks[label] = info === undefined ? !!v : [!!v, info];
      console.log(`${v ? 'OK' : 'NG'}  ${label}`);
      if (!v && info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1500));
      return !!v;
    };
    const over = [];
    const overTime = (label) => { over.push(label); console.log(`上限  ${label}（台本の上限 ${limitS} 秒で打ち切り）`); };
    const errs = [];
    const watchErr = (who, p) => p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
    watchErr('ホスト', ctx0.host);
    ctx0.guests.forEach((g, i) => watchErr(`ゲスト${i + 1}`, g));
    const join = async (who) => { const g = await ctx0.join(who); watchErr(who ?? `ゲスト${ctx0.guests.length}`, g); return g; };
    // 上限: play-two.mjs の --timeout（run-checks.mjs が CHECK_LIMIT_S にも入れる）から、ここまでに使った時間と後始末の 20秒を引く
    const limitS = Number(process.env.CHECK_LIMIT_S) || 150;
    const endAt = Date.now() + (limitS - process.uptime() - 20) * 1000;
    const timeLeft = () => endAt - Date.now();
    const ctx = { ...ctx0, join, ok, errs, watchErr, timeLeft, overTime, pages: [ctx0.host, ...ctx0.guests] };
    const info = await fn(ctx);
    ok('ページの例外が出ない', errs.length === 0, errs);
    const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
    if (bad.length) throw new Error('NG: ' + bad.join(' / '));
    if (over.length) throw new Error('上限: ' + over.join(' / '));
    return { checks, info };
  };
}

// --script にこのファイルを渡したとき: 見るだけ（上の「■ 新しい台本を書く前に」）
export default async function lookOnly(ctx) {
  const { host, guests, sleep } = ctx;
  const pages = [host, ...guests];
  const gid = ctx.game;
  const inLobby = await q(host, () => !!document.querySelector('#dock button') && [...document.querySelectorAll('#dock button')].some((b) => b.textContent.includes('始める')));
  for (const p of pages) { await grabState(p, gid); await armStamp(p); }
  if (inLobby) await startGame(ctx);
  else console.log('（もう始まっていた。最初の局面は拾えていないことがある。--no-start を付けて流し直すと確実）');
  const at = (process.env.LOOK_AT ?? '3000').split(',').map(Number).filter((n) => n >= 0).sort((a, b) => a - b);
  const t0 = Date.now();
  const out = {};
  for (const ms of at) {
    await sleep(Math.max(0, ms - (Date.now() - t0)));
    for (const [i, p] of pages.entries()) out[`${ms}ms-${i ? 'ゲスト' + i : 'ホスト'}`] = await look(p, `${ms}ms・${i ? 'ゲスト' + i : 'ホスト'}`);
  }
  if (process.env.LOOK_JSON) fs.writeFileSync(process.env.LOOK_JSON, JSON.stringify(out, null, 1));
  return { game: gid, at };
}
