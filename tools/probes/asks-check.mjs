// 確認の小窓（main.js の askYesNo・util.js の askSure。UI・UX の26回目の6）のうち、画面でまだ開いていなかった所を開いて撮る play-two.mjs 用の台本（2026-12-08）。
// 環境変数 ASK で場面を選ぶ（下の表。ゲームの id と詳細設定は場面ごとに決まっているので、そのとおりに起こす）:
//   ASK=room      node tools/play-two.mjs gomoku --rule players=2 --no-start --script tools/probes/asks-check.mjs --out <フォルダ>
//                 投票の札で替える・招待リンクを写せなかったとき・対局の途中でゲームを変える・参りました・成績を0に戻す・退出させられた・締め出された
//   ASK=shogi     node tools/play-two.mjs shogi --rule players=3 --guests 0 …（players=4・size=zoo も同じ。3人・4人・3×4 の投了）
//   ASK=nanpure   node tools/play-two.mjs nanpure --rule size=6 --guests 0 …（あきらめる）
//   ASK=yacht     node tools/play-two.mjs yacht --guests 0 …（0点を書く）
//   ASK=sevens    node tools/play-two.mjs sevens --rule passes=3 --guests 0 …（パスを使い切ったあとのパス）
//   ASK=jinro     node tools/play-two.mjs jinro --guests 0 …（話し合いを終えて投票へ）
//   ASK=oekaki    node tools/play-two.mjs oekaki --guests 1 …（全部消す・あきらめる）
//   ASK=umigame   node tools/play-two.mjs umigame --rule setter=cpu --guests 0 …（回答者1人の「降参して答えを見る」）／ --guests 1 で回答者2人の文
//   ASK=umihost   node tools/play-two.mjs umigame --rule setter=human --guests 1 …（出題者の「答えを明かして終わる」を、質問を待つ間と返事をする間の2か所）
//   ASK=wordwolf  node tools/play-two.mjs wordwolf --guests 2 …（話し合いを終えて投票へ・ウルフの「あきらめる」）
//   ASK=field     node tools/play-two.mjs gomoku --rule players=2 --no-start --guests 0 …（部屋の名前・名前・持ち主の合言葉のまちがい＝fieldError と、この端末の登録を外す）
//   ASK=local     node tools/play-two.mjs gomoku --rule players=2 --no-start --guests 0 …（ホームへ出て、マルバツの「この画面で2人で」の「最初から」）
//   ASK=toasts    node tools/play-two.mjs gomoku --rule players=2 --guests 0 …（お知らせが3枚積まれたとき。対局の画面は測るだけ・待合室は下に留めた段に重ならないか。--size 375x667 でも）
// 見ること: 小窓の題と下の一言（askSure の文の終わりの（…）が下の一言に回る）・目立つボタンが安全な側・箱と字が画面と箱からはみ出さない・
//   目立つボタンで閉じると何も起きない・する側で進む・ブラウザの確認の窓が1回も出ない。1つ見るたびに「OK  名前」「NG  名前」を出し、NG があれば最後に投げる。
export default async function ({ host, guests, join, readyAll, menu, shot, sleep }) {
  const mode = process.env.ASK || 'room';
  const checks = {};
  const ok = (name, v, info) => { checks[name] = info === undefined ? !!v : [!!v, info]; console.log(`${v ? 'OK' : 'NG'}  ${name}`); if (!v && info !== undefined) console.log('      ' + JSON.stringify(info)); };
  const q = (p, fn, arg) => p.evaluate(fn, arg);
  const pages = () => [host, ...guests];
  const hook = (p) => q(p, () => { window.__native = 0; for (const k of ['confirm', 'alert', 'prompt']) window[k] = () => { window.__native++; return true; }; });
  // いま出ている確認の小窓の中身と、はみ出し
  const pop = (p) => q(p, () => {
    const x = document.querySelector('.leave-pop:not(.closing)');
    if (!x) return null;
    const box = x.querySelector('.invite-box').getBoundingClientRect();
    const parts = [...x.querySelectorAll('.invite-title, .leave-say, .invite-actions .btn')];
    const out = parts.filter((e) => { const b = e.getBoundingClientRect(); return b.left < box.left - 0.5 || b.right > box.right + 0.5 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.textContent);
    const inView = box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight;
    return {
      title: x.querySelector('.invite-title')?.textContent, say: x.querySelector('.leave-say')?.textContent ?? '',
      pic: !!x.querySelector('.leave-pic, .host-left-sum'),
      btns: [...x.querySelectorAll('.invite-actions .btn')].map((b) => `${b.textContent}:${b.classList.contains('primary') ? 'primary' : b.classList.contains('warn') ? 'warn' : 'secondary'}`),
      fine: !out.length && inView, out, box: [Math.round(box.left), Math.round(box.top), Math.round(box.right), Math.round(box.bottom)],
    };
  });
  const press = (p, text) => p.click(`.leave-pop:not(.closing) .invite-actions .btn:has-text("${text}")`);
  const waitPop = (p) => p.waitForSelector('.leave-pop:not(.closing)', { timeout: 8000 }).catch(() => {});
  const gone = async (p) => { await sleep(500); return !(await pop(p)); };
  // 確認を1つ見る: 開く → 中身を確かめて撮る → 目立つボタンで閉じる → stay() が真か（何も起きていない）
  const look = async (name, p, open, want, file, stay) => {
    await open();
    await waitPop(p);
    await sleep(900); // 絵（.leave-pic）が動き出すのを待つ
    const a = await pop(p);
    ok(`${name}: 小窓で出る`, a && a.title === want.title && a.say === (want.say ?? '') && a.btns.join('|') === want.btns.join('|') && (want.pic === undefined || a.pic === want.pic), a);
    ok(`${name}: 箱も字もはみ出さない`, a?.fine, a);
    await shot(p, file);
    const first = want.btns[0].split(':')[0];
    await press(p, first);
    ok(`${name}: 「${first}」で閉じる`, await gone(p));
    if (stay) ok(`${name}: 「${first}」では何も起きない`, await stay());
  };
  const status = (p) => q(p, () => document.getElementById('status').textContent);
  const inLobby = (p) => q(p, () => document.getElementById('screen-play').classList.contains('in-lobby')); // 2026-12-10 から状態の欄に「待合室」の行は無い（UI・UX の32回目の4）
  // どのページかにその部品が出るまで待ち、出たページを返す
  const whoHas = async (sel, ms = 20000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      for (const p of pages()) if (await p.locator(sel).first().isVisible().catch(() => false)) return p;
      await sleep(300);
    }
    return null;
  };
  for (const p of pages()) await hook(p);
  await sleep(mode === 'room' ? 1500 : mode === 'toasts' ? 0 : 3000); // お知らせ3枚は、始めのあいさつのお知らせが消える前に🔰を押すので待たない

  // ゲームの中の確認（askSure）の型: ボタンを押す → 小窓 → やめる → もう一度 → はい → after() が真
  const inGame = async (name, sel, want, file, after) => {
    const p = await whoHas(sel);
    ok(`${name}: ボタンが出る`, !!p, sel);
    if (!p) return null;
    await look(name, p, () => p.click(sel), { ...want, btns: want.btns ?? ['やめる:primary', 'はい:secondary'] }, file, async () => (await p.locator(sel).first().isVisible()));
    if (after) {
      await p.click(sel);
      await waitPop(p);
      await sleep(300);
      await press(p, (want.btns?.[1] ?? 'はい:').split(':')[0]);
      await sleep(1500);
      ok(`${name}: する側で進む`, await after(p));
    }
    return p;
  };

  if (mode === 'room') {
    const [g1] = guests;
    // 投票の札で替える（ホストが票の入った札を押す）
    await g1.click('.lg-vote'); // 2026-12-28 から投票は小窓（UI・UX の40回目の6）
    await sleep(300);
    await g1.click('.picker-pop .tile[data-id="connect4"]');
    await host.waitForSelector('.vote-top .vote-tile:has-text("四目並べ")', { timeout: 8000 });
    const title = () => q(host, () => document.getElementById('play-title').textContent);
    const t0 = await title();
    await look('投票の札で替える', host, () => host.click('.vote-top .vote-tile:has-text("四目並べ")'), { title: '四目並べ に替えますか？', btns: ['やめる:primary', '替える:secondary'] }, '1-vote-swap', async () => (await title()) === t0);
    await host.click('.vote-top .vote-tile:has-text("四目並べ")');
    await waitPop(host);
    await press(host, '替える');
    await sleep(1500);
    ok('投票の札で替える: 「替える」で四目並べになる', (await title()).includes('四目並べ'), await title());

    // 招待リンクを写せなかったとき（共有も写すのもできない端末をまねる）
    await q(host, () => { Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('まね')) } }); });
    await host.click('button:has-text("招待する")');
    await sleep(500);
    await host.click('.invite-pop button:has-text("リンクを送る")');
    await host.waitForSelector('.invite-pop .link-out', { timeout: 5000 }).catch(() => {});
    await sleep(400);
    const link = await q(host, () => { const x = document.querySelector('.invite-pop .link-out'); if (!x) return null; const box = x.closest('.invite-box').getBoundingClientRect(); const r = x.getBoundingClientRect(); return { v: x.value, sel: x.selectionEnd - x.selectionStart, fine: r.left >= box.left && r.right <= box.right && box.left >= 0 && box.right <= innerWidth, title: document.querySelector('.invite-pop .invite-title')?.textContent }; });
    ok('招待リンクを写せなかったとき: リンクの欄の小窓が出て、リンクが全部選ばれている', link && /[?&]room=/.test(link.v) && link.sel === link.v.length && link.fine, link);
    await shot(host, '2-invite-link');
    await host.click('.invite-pop button:has-text("閉じる")');
    await sleep(600);
    ok('招待リンクを写せなかったとき: 「閉じる」で閉じる', await q(host, () => !document.querySelector('.invite-pop:not(.closing)')));

    // 対局を始める（ゲームを替えたあとは準備OK が押し直しになるので、ゲストの「準備OK」が出るまで待って押す）
    await sleep(1000);
    const readyBtn = g1.locator('#dock button:has-text("準備OK")');
    await readyBtn.waitFor({ timeout: 8000 }).catch(() => {});
    console.log('      ゲストの下の段: ' + (await q(g1, () => document.getElementById('dock')?.textContent ?? '')));
    await readyBtn.click().catch(() => {});
    await sleep(1000);
    await host.click('#dock button:has-text("始める")');
    await host.waitForFunction(() => !document.getElementById('screen-play').classList.contains('in-lobby'), null, { timeout: 8000 }).catch(() => {});
    await sleep(3000);
    ok('対局が始まる', !(await inLobby(host)), await status(host));
    // 対局の途中でゲームを変える（手が1つも無いうちは聞かずに替わるので、番の人が1手打ってから）
    const giveSel = '#controls button:has-text("参りました")';
    const first = await whoHas(giveSel);
    await first.click('#board .c4-col >> nth=3');
    await sleep(1500);
    await look('対局の途中でゲームを変える', host, async () => {
      await menu(host, 'ゲームを変える');
      await host.waitForSelector('.picker-pop .game-search', { timeout: 5000 });
      await host.fill('.picker-pop .game-search', 'リバーシ');
      await sleep(400);
      await host.click('.picker-pop [data-id="reversi"]');
    }, { title: 'ゲームを変えますか？', say: '対局の途中です', btns: ['続ける:primary', '変える:secondary'] }, '3-change-midgame', async () => !(await inLobby(host)) && (await title()).includes('四目並べ'));

    // 参りました（番の来ている人の画面）
    const mover = await whoHas(giveSel);
    ok('参りました: ボタンが出る', !!mover);
    await look('参りました', mover, () => mover.click(giveSel), { title: '参りましたにしますか？', say: '相手の勝ちになります', btns: ['続ける:primary', '参りました:warn'] }, '4-give-up', async () => !(await status(mover)).includes('負け'));
    await mover.click(giveSel);
    await waitPop(mover);
    await press(mover, '参りました');
    await sleep(3000);
    ok('参りました: 「参りました」で負けになる', /負け|勝ち/.test(await status(mover)), await status(mover));

    // 成績を0に戻す（待合室の「この部屋の成績」）
    await menu(host, '待合室へ').catch(() => {});
    await sleep(800);
    if (await pop(host)) await press(host, '待合室へ'); // 結果のあとでも聞くときは進む
    await host.waitForFunction(() => document.getElementById('screen-play').classList.contains('in-lobby'), null, { timeout: 8000 }).catch(() => {});
    await host.click('.lobby-tally summary');
    await sleep(500);
    await look('成績を0に戻す', host, () => host.click('.lobby-tally button:has-text("成績を0に戻す")'), { title: '成績を0に戻しますか？', say: '成績表・連勝・対局の履歴が0に戻ります', pic: true, btns: ['やめる:primary', '0に戻す:warn'] }, '5-tally-reset', async () => !!(await q(host, () => document.querySelector('.lobby-tally'))));
    await host.click('.lobby-tally button:has-text("成績を0に戻す")');
    await waitPop(host);
    await press(host, '0に戻す');
    await sleep(1000);
    ok('成績を0に戻す: 「0に戻す」で成績表が消える', await q(host, () => !document.querySelector('.lobby-tally')));

    // 退出させられた・締め出された
    const g2 = await join('はな');
    await hook(g2);
    await sleep(1500);
    const kickOut = async (who, choice, p, want, file) => {
      await q(host, (n) => { const e = [...document.querySelectorAll('.turn-card[data-m], .lobby-list li[data-m], .lobby-faces li[data-m]')].find((x) => x.textContent.includes(n)); e?.click(); }, who);
      await sleep(400);
      await host.click('.profile-pop .pf-acts button:has-text("退出")');
      await sleep(400);
      await host.click(`.invite-pop button:has-text("${choice}")`);
      await waitPop(p);
      await sleep(900);
      const a = await pop(p);
      ok(`${want.title}: 小窓で出る`, a && a.title === want.title && a.say === want.say && a.btns.join('|') === 'OK:primary' && a.pic, a);
      ok(`${want.title}: 箱も字もはみ出さない`, a?.fine, a);
      await shot(p, file);
      await press(p, 'OK');
      ok(`${want.title}: 「OK」で閉じてホームにいる`, (await gone(p)) && (await q(p, () => !document.getElementById('screen-home').hidden)));
    };
    await kickOut('ゲスト1', '退出させる', g1, { title: '部屋から退出させられました', say: '部屋を作った人が退出させました' }, '6-kicked');
    await kickOut('はな', '締め出す', g2, { title: '部屋から締め出されました', say: '部屋を作った人が締め出しました（この部屋にはもう入れません）' }, '7-banned');
  }

  if (mode === 'shogi') {
    const say = await q(host, () => document.getElementById('play-title').textContent);
    const three = await q(host, () => document.querySelectorAll('.turn-card').length);
    const sayText = three > 2 ? '脱落して、駒は盤から消えます' : '負けになります';
    await inGame(`投了（${say}・${three}人）`, 'button:has-text("投了する")', { title: '投了しますか？', say: sayText }, `shogi-${three}-${process.env.TAG || 'x'}`,
      async (p) => !(await p.locator('button:has-text("投了する")').first().isVisible()));
  }
  if (mode === 'nanpure') {
    await inGame('ナンプレのあきらめる', '.kj-pass', { title: 'あきらめますか？', say: 'このあとは解けません' }, 'nanpure-pass', async (p) => q(p, () => document.querySelector('.kj-pass')?.disabled !== false));
  }
  if (mode === 'yacht') {
    await host.click('button:has-text("サイコロを振る")');
    await sleep(2000);
    const label = await q(host, () => { const b = document.querySelector('#board button.zero'); return b ? b.getAttribute('aria-label').replace(/に 0点を書く.*$/, '') : null; });
    ok('ヨットの0点: 0点の役がある', !!label, label);
    if (label) await inGame('ヨットの0点', '#board button.zero', { title: `${label}に 0点を書きますか？` }, 'yacht-zero', async (p) => q(p, (l) => ![...document.querySelectorAll('#board button[aria-label]')].some((b) => b.getAttribute('aria-label').startsWith(`${l}に `)), label));
  }
  if (mode === 'sevens') {
    for (const k of [3, 2, 1]) {
      const p = await whoHas(`button:has-text("パス（あと${k}回）")`, 30000);
      ok(`七並べ: パス（あと${k}回）が押せる`, !!p);
      if (!p) break;
      await p.click(`button:has-text("パス（あと${k}回）")`);
      await sleep(800);
    }
    await inGame('七並べのパスで失格', 'button:has-text("パス（失格になります）")', { title: 'パスしますか？', say: '失格になり、手札を全部場に並べます' }, 'sevens-out',
      async (p) => !(await p.locator('button:has-text("パス（失格になります）")').first().isVisible()));
  }
  if (mode === 'jinro') {
    await inGame('人狼の投票へ', 'button:has-text("話し合いを終えて投票へ")', { title: '投票に進みますか？', say: '全員の画面が投票に変わります' }, 'jinro-tovote',
      async (p) => !(await p.locator('button:has-text("話し合いを終えて投票へ")').first().isVisible()));
  }
  if (mode === 'oekaki') {
    await inGame('お絵描きの全部消す', '.oe-acts button:has-text("全部消す")', { title: '絵を全部消しますか？' }, 'oekaki-clear');
    await inGame('お絵描きのあきらめる', '.oe-acts button:has-text("あきらめる")', { title: 'この回を終えて答えを見せますか？' }, 'oekaki-giveup',
      async (p) => !(await p.locator('.oe-acts button:has-text("あきらめる")').first().isVisible()));
  }
  if (mode === 'umigame') {
    const many = guests.length > 0;
    await inGame(`ウミガメの降参（回答者${many ? 2 : 1}人）`, 'button:has-text("降参して答えを見る")',
      many ? { title: '答えを見ますか？', say: 'ほかの人にも聞き、全員が「はい」なら答えが出ます' } : { title: '降参して答えを見ますか？' }, `umigame-giveup-${many ? 2 : 1}`);
  }
  if (mode === 'umihost') {
    const setter = await whoHas('button:has-text("この問題で始める")');
    ok('ウミガメ: 出題者が問題を選べる', !!setter);
    if (setter) {
      await setter.click('button:has-text("この問題で始める")');
      await sleep(1500);
      await inGame('ウミガメの出題者が終える（質問を待つ間）', 'button:has-text("答えを明かして終わる")', { title: '答えを明かして終わりますか？' }, 'umihost-ask');
      const asker = pages().find((p) => p !== setter);
      await asker.fill('#board textarea', '男は泣いていましたか？');
      await asker.click('button:has-text("質問する")');
      await setter.waitForSelector('button:has-text("関係ありません")', { timeout: 8000 }).catch(() => {});
      await inGame('ウミガメの出題者が終える（返事をする間）', 'button:has-text("答えを明かして終わる")', { title: '答えを明かして終わりますか？' }, 'umihost-reply',
        async (p) => !(await p.locator('button:has-text("答えを明かして終わる")').first().isVisible()));
    }
  }
  if (mode === 'wordwolf') {
    await inGame('ワードウルフの投票へ', 'button:has-text("話し合いを終えて投票へ")', { title: '投票に進みますか？', say: '全員の画面が投票に変わります' }, 'wordwolf-tovote',
      async (p) => !(await p.locator('button:has-text("話し合いを終えて投票へ")').first().isVisible()));
    // ウルフ（ひとりだけお題が違う人）に、ほかの2人が投票する
    const all = pages();
    const words = [];
    for (const p of all) words.push(await q(p, () => document.querySelector('.ww-word')?.textContent ?? ''));
    const wi = words.findIndex((w, i) => words.filter((x) => x === w).length === 1);
    const names = ['ホスト', 'ゲスト1', 'ゲスト2'];
    ok('ワードウルフ: ウルフが見分けられる', wi >= 0, words);
    if (wi >= 0) {
      for (let i = 0; i < all.length; i++) {
        const to = i === wi ? names[(wi + 1) % 3] : names[wi];
        await all[i].click(`#board .um-buttons button:has-text("${to}")`).catch((e) => console.log('vote', i, e.message.split('\n')[0]));
        await sleep(400);
      }
      await inGame('ワードウルフのあきらめる', 'button:has-text("あきらめる")', { title: 'あきらめますか？' }, 'wordwolf-giveup');
    }
  }

  // 入力のまちがいを欄の下に出す（main.js の fieldError。UI・UX の28回目の1）: 部屋の名前・名前・持ち主の合言葉。この場面で「この端末の登録を外す」の確認も見る
  if (mode === 'field') {
    const note = (p) => q(p, () => { const n = [...document.querySelectorAll('.field-note')].find((x) => x.offsetParent); const i = document.querySelector('input.field-bad'); const b = n?.getBoundingClientRect(); const r = i?.getBoundingClientRect();
      return { note: n?.textContent ?? null, bad: !!i, below: !!(b && r && b.top >= r.bottom - 1), inView: !!(b && b.left >= 0 && b.right <= innerWidth), toasts: [...document.querySelectorAll('#toast .toast-it')].map((t) => t.textContent) }; });
    // 部屋の名前
    await host.click('.nm-chip'); // 2026-12-22 から 🏷 だけの札（UI・UX の38回目の6）
    await sleep(400);
    await host.fill('.lobby-roomname input', 'ばか');
    await host.press('.lobby-roomname input', 'Enter');
    await sleep(500);
    const a = await note(host);
    ok('部屋の名前のまちがい: 欄が赤くなり、欄の下に一言（お知らせは出ない）', a.note && a.bad && a.below && a.inView && !a.toasts.length, a);
    await shot(host, 'field-roomname');
    await host.fill('.lobby-roomname input', 'たのしい部屋');
    await sleep(200);
    ok('部屋の名前のまちがい: 打ち直すと一言が消える', (await note(host)).note === null);
    await host.press('.lobby-roomname input', 'Enter');
    await sleep(500);
    // 名前
    await host.click('.face-self'); // 2026-12-10 から「名前を変える」は自分の名前の札の中（UI・UX の32回目の9）
    await host.click('.profile-pop button[aria-label="名前を変える"]');
    await host.waitForSelector('#ask-name', { timeout: 5000 });
    await host.fill('#ask-name', 'ばか');
    await host.press('#ask-name', 'Enter');
    await sleep(500);
    const b = await note(host);
    ok('名前のまちがい: 欄が赤くなり、欄の下に一言（お知らせは出ない）', b.note && b.bad && b.below && b.inView && !b.toasts.length, b);
    await shot(host, 'field-name');
    await host.keyboard.press('Escape');
    await sleep(500);
    // ホームへ出て、この端末の登録を外す → 合言葉のまちがい
    await host.click('#btn-leave');
    await waitPop(host);
    await press(host, '出る');
    // 2026-12-18 から「この端末の登録を外す」は 👓 見やすさの小窓の一番下（UI・UX の36回目の5。前はホームの一番下の #owner-box）
    const offBtn = '.view-box #owner-off button:has-text("この端末の登録を外す")';
    const openOff = async () => { await host.click('#btn-view'); await host.waitForSelector(offBtn, { timeout: 8000 }); await host.click(offBtn); };
    await host.waitForSelector('#screen-home:not([hidden])', { timeout: 8000 });
    await look('この端末の登録を外す', host, openOff,
      { title: 'この端末の登録を外しますか？', say: 'この端末では部屋を作れなくなります（合言葉を入れれば戻せます）', btns: ['やめる:primary', '外す:warn'] }, 'owner-off',
      async () => !!(await q(host, () => localStorage.getItem('bg-owner')))); // 「やめる」なら持ち主のまま
    await openOff();
    await waitPop(host);
    await press(host, '外す');
    await sleep(600);
    await host.click('#owner-box summary');
    await host.fill('#owner-box input', 'まちがい');
    await host.press('#owner-box input', 'Enter');
    await host.waitForSelector('#owner-box .field-note', { timeout: 15000 }).catch(() => {});
    await sleep(300);
    const c = await note(host);
    ok('持ち主の合言葉のまちがい: 欄が赤くなり、欄の下に一言（お知らせは出ない）', c.note === '合言葉が違います' && c.bad && c.below && c.inView && !c.toasts.length, c);
    await host.locator('#owner-box').scrollIntoViewIfNeeded();
    await shot(host, 'field-owner');
  }

  // 同じ画面の対局の「最初から」（待合室からホームへ出て、マルバツを「この画面で2人で」）
  if (mode === 'local') {
    await host.click('#btn-leave');
    await waitPop(host);
    await press(host, '出る');
    await host.waitForSelector('#game-list [data-id="tictactoe"]', { timeout: 8000 });
    await host.click('#game-list [data-id="tictactoe"]');
    await host.click('.invite-pop button:has-text("この画面で2人で")');
    await host.waitForSelector('#screen-play:not([hidden]) .ttt-cell', { timeout: 8000 });
    await sleep(2500);
    await host.click('.ttt-cell >> nth=4');
    await sleep(600);
    const marks = () => q(host, () => document.querySelectorAll('.ttt-cell.p0, .ttt-cell.p1').length);
    ok('同じ画面: 1手置ける', (await marks()) === 1, await marks());
    await look('同じ画面の「最初から」', host, () => host.click('#controls button:has-text("最初から")'), { title: '最初からやり直しますか？', btns: ['続ける:primary', '最初から:secondary'] }, 'local-restart', async () => (await marks()) === 1);
    await host.click('#controls button:has-text("最初から")');
    await waitPop(host);
    await press(host, '最初から');
    await sleep(1500);
    ok('同じ画面の「最初から」: 「最初から」で盤が空になる', (await marks()) === 0, await marks());
  }

  // お知らせが3枚積まれたとき（UI・UX の28回目の3）: 対局の画面（始めのあいさつ＋🔰 の付け外し）と、待合室（🎲 ゲームを抽選 を3回）
  const stack = (p) => q(p, () => {
    const ts = [...document.querySelectorAll('#toast .toast-it:not(.out)')];
    const rs = ts.map((t) => t.getBoundingClientRect());
    const over = (e) => { const b = e.getBoundingClientRect(); return rs.some((r) => b.right > r.left && b.left < r.right && b.bottom > r.top && b.top < r.bottom); };
    const seen = (e) => { const b = e.getBoundingClientRect(); return e.offsetParent && b.bottom > 0 && b.top < innerHeight && b.width > 0; };
    const btns = [...document.querySelectorAll('#dock button, #controls button, #controls summary')].filter(seen);
    const board = document.getElementById('board');
    const dock = document.getElementById('dock');
    return {
      n: ts.length, texts: ts.map((t) => t.textContent), top: Math.round(Math.min(...rs.map((r) => r.top))), bottom: Math.round(Math.max(...rs.map((r) => r.bottom))), vh: innerHeight,
      hidBtns: btns.filter(over).map((b) => b.textContent.trim()), btns: btns.length,
      board: board && seen(board) ? (() => { const b = board.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), hit: over(board) }; })() : null,
      dockTop: dock && seen(dock) ? Math.round(dock.getBoundingClientRect().top) : null,
    };
  });
  if (mode === 'toasts') {
    await host.waitForFunction(() => [...document.querySelectorAll('#toast .toast-it')].some((t) => t.textContent.includes('よろしく')), null, { timeout: 8000, polling: 50 }).catch(() => {});
    await host.click('#btn-beginner');
    await sleep(150);
    await host.click('#btn-beginner');
    await sleep(400);
    const s = await stack(host);
    ok('対局の画面: お知らせが3枚積まれる', s.n === 3, s);
    // 対局の画面には下に留めた段が無く、お知らせは画面の下から 24px に重ねて出る（指は下へ通る）。何を隠したかは測るだけにする（2026-12-08 の時点の作り）
    console.log('      対局の画面の測り（隠した下のボタン・盤に重なったか）: ' + JSON.stringify(s));
    await shot(host, `toasts-game-${process.env.TAG || 'x'}`);
    await sleep(4500);
    await menu(host, 'みんなで待合室へ').catch(() => {});
    await sleep(600);
    if (await pop(host)) await press(host, '待合室へ');
    await host.waitForSelector('.lg-acts', { timeout: 8000 }).catch(() => {}); // 待合室（2026-12-10 から状態の欄に「待合室」の行は無い）
    await sleep(800);
    for (let i = 0; i < 3; i++) { await host.click('.lg-acts .lg-draw'); await host.click('.draw-menu button:has-text("すぐ決める")'); await sleep(250); } // 2026-12-10 から「🎰 抽選」の「🎲 すぐ決める」
    await sleep(300);
    const t = await stack(host);
    ok('待合室: お知らせが3枚積まれる', t.n === 3, t);
    // 決まり（UI・UX の24回目の6）は下に留めた段を隠さないこと。段より上の物（ゲームを変える・ゲームを抽選 など）に重なるのは対局の画面と同じで、測るだけにする
    ok('待合室: 3枚のお知らせが下に留めた段（始める）の上に出る', t.dockTop !== null && t.bottom <= t.dockTop, t);
    console.log('      待合室の測り（段より上で隠した物）: ' + JSON.stringify(t));
    await shot(host, `toasts-lobby-${process.env.TAG || 'x'}`);
  }

  for (const p of pages()) {
    const n = await q(p, () => window.__native ?? 0).catch(() => 0);
    ok('ブラウザの確認の窓は出ない', n === 0, n);
  }
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v));
  if (bad.length) throw new Error('NG: ' + bad.map(([k]) => k).join(' / '));
  return checks;
}
