// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-09 の2回目に確かめるものの play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1209.mjs。壊す確認は tools/break-plans/unverified-1209b.json）。
//   host-left  … node tools/play-two.mjs tictactoe --script <この台本>（UNV_CHECK=host-left）
//     UI・UX の26回目の5。部屋を作った人が「← ホーム」→「出る」で部屋を出ると、ゲストの画面に「部屋を作った人が出ました」の小窓（.host-left-pop）が出る
//     （一言は「この部屋では、次の対局はもう始められません」。ボタンは対局中が「ホームへ・盤を見る」、待合室が「ホームへ・閉じる」。2026-12-09 本人の決定）。
//     部屋を作った人が出たあと、同じ部屋のアドレスをそのまま開いても、部屋を作った人としては戻れない（出るときにタブごとの保存を消すため。ふつうの人として入ろうとして待つ）。これは測って書き留めるだけ。
//     出る前のタブごとの保存を戻して部屋のアドレスを開くと（同じ id・部屋を作った人のまま入り直す形）、ゲストの小窓が閉じて「部屋を作った人が戻りました」が出る（main.js の hello）。
//   calm-end   … node tools/play-two.mjs tictactoe --script <この台本>（UNV_CHECK=calm-end）
//     UI・UX の26回目の9。部屋を作った人だけ「⚙ 部屋のメニュー」→「👓 見やすさ」→「動き: ひかえめ」にする。
//     1局目は部屋を作った人が勝つ: その画面に決め手のスロー（.slow-dim）・判子（.end-stamp）・紙吹雪（.confetti）が出ない（状態の欄に勝ち負けの字は出る）。ゲスト（ふつう）の画面にはスローと判子が出る。
//     2局目（もう一回）はゲストが勝つ: ゲストの画面にスロー・判子・紙吹雪が出て（見張りが紙吹雪を見分けられることの確かめ）、部屋を作った人の画面には出ない。
//   dark-note  … node tools/play-two.mjs tictactoe --no-start --script <この台本>（UNV_CHECK=dark-note）
//     UI・UX の28回目の1。入力のまちがいの赤い一言（.field-note）の字と地の明るさの差（WCAG のコントラスト比）を、全部の色の組（app/js/skin.js の SKINS）で測る。
//     場所は3つ: 待合室の部屋の名前（使えない言葉）・ホームの部屋コード（「あと◯文字」）・部屋コードを入れたあとの名前の小窓（使えない言葉）。小さい字（.84rem）なので 4.5 以上を OK にする。
//   akari-two  … node tools/play-two.mjs akari --rule hide=true --no-start --script <この台本>（UNV_CHECK=akari-two）
//     49回目の案の隠し灯り・灯りの陣取りのマウスでのせた見せ方と夜の色。部屋を作った人は「🌙 暗い色」（暗いときの色は最初の「夜」）で開き直してから始める。
//     部屋を作った人がマス40に隠し灯りを置き、ゲストがそのマスを選ぶ: ゲストの画面で、ゲストの灯りが落ちて当たる（.ak-hit の ak-hit）・陣地が波のように塗り替わる（ak-wave）、
//       部屋を作った人の画面で、自分の隠し灯りが開いて輪が広がる（.ak-lamp.open.pop の ::after の ak-ring）。
//     ゲストはマス80に隠し灯りを置き、部屋を作った人はそこを選ばずに最後まで打つ: 決着で、両方の画面でマス80の隠し灯りが開いて輪が広がり、盤の下の数が 0 から数え上がり、
//       判子は数え終わってから出る（盤の data-end-hold）。部屋を作った人の画面（夜）で、マスにマウスをのせると置いたときの陣地が明るく出て（.ak-cell.pv）、盤の行の高さは変わらない。
//   tasuu-shake … node tools/play-two.mjs tasuu --rule together=true --script <この台本>（UNV_CHECK=tasuu-shake）
//     49回目の案の一斉に置く。2回続けて2人とも陣地0を選び（石4つ）、3回目も2人とも陣地0を選ぶと空き1つに2つ来て締め切り: 両方の画面で陣地0が揺れ（.tsu-zone.bounce の tsu-bounce。0.85秒待ってから）、
//     はじかれた石が2つ弾け飛ぶ（.tsu-burst の tsu-burst）。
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
  for (const [who, p] of [['ホスト', host], ...guests.map((g, i) => [`ゲスト${i + 1}`, g])]) p.on('pageerror', (e) => errs.push(`${who}: ${String(e.message).slice(0, 200)}`));
  const T = { 'host-left': hostLeft, 'calm-end': calmEnd, 'dark-note': darkNote, 'akari-two': akariTwo, 'tasuu-shake': tasuuShake }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
// 部品だけを撮る（play-two.mjs の shot で置き場所を決めてから、同じファイルに部品の絵を書き直す）
const elShot = async (shot, p, sel, name) => {
  const file = await shot(p, name);
  await p.locator(sel).first().screenshot({ path: file }).catch(() => {});
};

// 決着の演出を見張る: 決め手のスロー（.slow-dim）・判子（.end-stamp）・紙吹雪（.confetti）が最初に出た時刻（仕掛けてからのミリ秒。出なければ null）と判子の字
// endSel を渡すと、その印（決着した盤の印）が出てから盤が作り直された時刻（#board の最初の子が替わった時刻）も書き留める（swaps。2026-12-09 の「決着のあとの描き直しで盤を作り直さない」）
const armFx = (p, ms, endSel = null) => q(p, ({ ms, endSel }) => {
  const t0 = performance.now();
  const rec = (window.__fx = { slow: null, stamp: null, conf: null, stampText: null, end: null, swaps: [] });
  let first = null;
  const tick = () => {
    const t = Math.round(performance.now() - t0);
    if (endSel && rec.end === null && document.querySelector(endSel)) { rec.end = t; first = document.querySelector('#board')?.firstElementChild ?? null; }
    if (rec.end !== null) { const f = document.querySelector('#board')?.firstElementChild ?? null; if (f !== first) { rec.swaps.push(t); first = f; } }
    if (rec.slow === null && document.querySelector('.slow-dim')) rec.slow = t;
    if (rec.stamp === null && document.querySelector('.end-stamp')) { rec.stamp = t; rec.stampText = document.querySelector('.end-stamp').textContent; }
    if (rec.conf === null && document.querySelector('.confetti')) rec.conf = t;
    if (t < ms) requestAnimationFrame(tick);
  };
  tick();
}, { ms, endSel });
const readFx = (p) => q(p, () => window.__fx);

// 動きを見張る: ms のあいだ、ページの動き（CSS の animation と Element.animate）を名前と相手の部品ごとに、最初に見えた時刻・待ち（delay）・長さ・進んでいた回数で書き留める
const armAnims = (p, ms) => q(p, (ms) => {
  const t0 = performance.now();
  const seen = (window.__anims = {});
  const tick = () => {
    const t = Math.round(performance.now() - t0);
    for (const a of document.getAnimations()) {
      const tg = a.effect?.target;
      const name = a.animationName ?? 'waapi';
      const key = `${name}|${tg?.classList ? [...tg.classList].slice(0, 2).join('.') : ''}${a.effect?.pseudoElement ?? ''}`;
      const tm = a.effect?.getTiming?.() ?? {};
      const cell = tg?.closest ? [...document.querySelectorAll('#board .ak-cell')].indexOf(tg.closest('#board .ak-cell')) : -1; // 灯りの陣取りのマスの番号（盤の外なら -1）
      const s = (seen[key] ??= { first: t, n: 0, delay: Math.round(Number(tm.delay) || 0), dur: Math.round(Number(tm.duration) || 0), run: 0, cells: [] });
      if (cell >= 0 && !s.cells.includes(cell)) s.cells.push(cell);
      s.n++;
      if (a.playState === 'running' && (a.currentTime ?? 0) > (Number(tm.delay) || 0)) s.run++;
    }
    if (t < ms) requestAnimationFrame(tick);
  };
  tick();
}, ms);
const readAnims = (p) => q(p, () => window.__anims);
const animOf = (list, name, cls) => Object.entries(list ?? {}).filter(([k]) => k.startsWith(name + '|') && (!cls || k.includes(cls))).map(([k, v]) => ({ k, ...v }));

/* ---------- 部屋を作った人が出た・戻った ---------- */
async function hostLeft(ctx) {
  const { host, guests, shot, sleep, ok, base, menu } = ctx;
  const [g] = guests;
  await sleep(2800); // 始まりの顔合わせ
  const code = await q(host, () => new URL(location.href).searchParams.get('room'));
  const saved = await q(host, (code) => sessionStorage.getItem('bg2-room-' + code), code);
  ok('前提: 部屋を作った人の画面に、この部屋の保存がある', !!code && !!saved && JSON.parse(saved).isHost === true, { code });
  // ゲストの画面に出たお知らせを書き留める（お知らせは数秒で消えるため）
  await q(g, () => {
    window.__toasts = [];
    new MutationObserver((rs) => { for (const r of rs) for (const n of r.addedNodes) if (n.nodeType === 1) window.__toasts.push(n.textContent); }).observe(document.getElementById('toast'), { childList: true });
  });
  await host.click('#btn-leave');
  await host.click('.leave-pop button:has-text("出る")', { timeout: 5000 });
  ok('前提: 部屋を作った人がホームへ戻った', await waitFor(host, () => !document.getElementById('screen-home').hidden, null, 5000));
  const up = await waitFor(g, () => !!document.querySelector('.host-left-pop:not(.closing)'), null, 10000);
  const pop = await q(g, () => {
    const p = document.querySelector('.host-left-pop');
    return p ? { title: p.querySelector('.invite-title')?.textContent, say: p.querySelector('.leave-say')?.textContent, btns: [...p.querySelectorAll('button')].map((b) => b.textContent) } : null;
  });
  ok('1 ゲストの画面に「部屋を作った人が出ました」の小窓が出る', up && pop?.title === '部屋を作った人が出ました', pop);
  ok('1b 対局中の小窓: 一言は「この部屋では、次の対局はもう始められません」、ボタンは「ホームへ」と「盤を見る」', pop?.say === 'この部屋では、次の対局はもう始められません' && pop.btns.join('|') === 'ホームへ|盤を見る', pop);
  await shot(g, 'host-left-pop');
  // 書き留めるだけ: 保存を戻さずに同じ部屋のアドレスを開くと、部屋を作った人としては戻れない
  await host.goto(`${base}?room=${code}`);
  await sleep(4000);
  const plain = await q(host, (code) => ({
    inRoom: !document.getElementById('screen-play').hidden,
    savedBack: !!sessionStorage.getItem('bg2-room-' + code),
    nameAsk: !!document.querySelector('.invite-pop .name-ask, .invite-pop input'),
  }), code);
  await shot(host, 'host-left-plain-reopen');
  // そのまま「入る」を押すと、ふつうの人として入ろうとして待つ（部屋を作った人がいないので、だれも入れない）
  await host.locator('.invite-pop:not(.closing) button', { hasText: '入る' }).first().click().catch(() => {});
  await sleep(9000);
  plain.afterJoin = await q(host, () => ({
    inRoom: !document.getElementById('screen-play').hidden,
    status: (document.querySelector('#status')?.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60),
    bar: (document.querySelector('#room-bar, .room-bar')?.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 80),
    board: document.querySelectorAll('#board .ttt-cell').length,
  }));
  const stillUp = await q(g, () => !!document.querySelector('.host-left-pop:not(.closing)'));
  console.log('      （書き留め）保存を戻さずに部屋のアドレスを開いた部屋を作った人の画面: ' + JSON.stringify(plain) + ' / ゲストの小窓はまだ出ている: ' + stillUp);
  await shot(host, 'host-left-plain-join');
  // 部屋を出てホームへ（beforeunload の確認を出さないよう、「← ホーム」で出る）
  if (plain.afterJoin.inRoom) {
    await host.click('#btn-leave');
    await host.click('.leave-pop button:has-text("出る")', { timeout: 5000 }).catch(() => {});
    await sleep(800);
  }
  // 保存を戻して入り直す（同じ id・部屋を作った人のまま）
  await host.goto(`${base}`);
  await sleep(1500);
  await q(host, ({ code, saved }) => sessionStorage.setItem('bg2-room-' + code, saved), { code, saved });
  await host.goto(`${base}?room=${code}`);
  const back = await waitFor(host, () => !document.getElementById('screen-play').hidden && !!document.querySelector('#board .ttt-cell'), null, 15000);
  ok('前提: 部屋を作った人が同じ部屋に戻った（部屋を作った人のまま）', back && (await q(host, (code) => JSON.parse(sessionStorage.getItem('bg2-room-' + code) || '{}').isHost === true, code)));
  const closed = await waitFor(g, () => !document.querySelector('.host-left-pop:not(.closing)'), null, 15000);
  await sleep(300);
  const toasts = await q(g, () => window.__toasts);
  ok('2 部屋を作った人が戻ると、ゲストの小窓が閉じる', closed);
  ok('3 ゲストの画面に「部屋を作った人が戻りました」が出る', toasts.some((t) => t.includes('部屋を作った人が戻りました')), toasts);
  await shot(g, 'host-left-back');
  // 待合室で出たとき: みんなで待合室へ → 部屋を作った人がまた出る → ゲストの小窓のもう1つのボタンは「閉じる」
  await menu(host, 'みんなで待合室へ');
  await host.click('.invite-pop:not(.closing) button:has-text("待合室へ")', { timeout: 5000 });
  const lobby = await waitFor(g, () => /待合室/.test(document.querySelector('#status')?.textContent ?? '') && !document.querySelector('#board .ttt-cell'), null, 10000);
  ok('前提: みんなで待合室へ戻った', lobby);
  await sleep(800);
  await host.click('#btn-leave');
  await host.click('.leave-pop button:has-text("出る")', { timeout: 5000 });
  await waitFor(g, () => !!document.querySelector('.host-left-pop:not(.closing)'), null, 10000);
  const pop2 = await q(g, () => {
    const p = document.querySelector('.host-left-pop:not(.closing)');
    return p ? { say: p.querySelector('.leave-say')?.textContent, btns: [...p.querySelectorAll('button')].map((b) => b.textContent) } : null;
  });
  ok('4 待合室の小窓: 一言は同じ、ボタンは「ホームへ」と「閉じる」', pop2?.say === 'この部屋では、次の対局はもう始められません' && pop2.btns.join('|') === 'ホームへ|閉じる', pop2);
  await sleep(700);
  await shot(g, 'host-left-lobby');
  return { pop, pop2, plain, stillUp, toasts };
}

/* ---------- 動き: ひかえめで、実際の対局の判子・紙吹雪・スローが止まる ---------- */
async function calmEnd(ctx) {
  const { host, guests, shot, sleep, ok, menu } = ctx;
  const [g] = guests;
  await sleep(2800);
  // play-two.mjs の menu は、ホームの隠れた「👓 見やすさ」（#btn-view）に当たるので、部屋のメニューの中だけを探す
  await q(host, () => { const d = document.querySelector('details.play-menu'); if (d && !d.open) d.querySelector('summary').click(); });
  await host.locator('details.play-menu button', { hasText: '見やすさ' }).first().click();
  await host.click('.pv-calm ~ .view-seg .view-opt[data-v="1"]');
  await sleep(400);
  await host.keyboard.press('Escape');
  await sleep(400);
  const st = await q(host, () => ({ mm: matchMedia('(prefers-reduced-motion: reduce)').matches, css: !!document.getElementById('calm-css'), saved: JSON.parse(localStorage.getItem('bg-view') || '{}').calm }));
  ok('前提: 部屋を作った人の画面が「動き: ひかえめ」になった（見やすさの小窓で選んだ）', st.mm && st.css && st.saved === true, st);
  ok('前提: ゲストの画面は「ふつう」', !(await q(g, () => matchMedia('(prefers-reduced-motion: reduce)').matches)));
  // 番の来た人が自分の列のマスを押す（勝つ人は上の段 0・1・2、負ける人は 3・4・8）
  const playOne = async (win, lose) => {
    const plan = [[win, [0, 1, 2]], [lose, [3, 4, 8]]];
    for (let k = 0; k < 14; k++) {
      let moved = false;
      for (const [p, cells] of plan) {
        const free = await q(p, (cells) => cells.find((i) => document.querySelectorAll('#board .ttt-cell')[i]?.classList.contains('playable')), cells);
        if (free === undefined) continue;
        await p.locator('#board .ttt-cell').nth(free).click();
        moved = true;
        await sleep(800);
        break;
      }
      if (!moved) await sleep(600);
      if (await q(host, () => document.querySelectorAll('#board .ttt-cell.win').length === 3)) break;
    }
    await sleep(4500);
  };
  const status = (p) => q(p, () => document.querySelector('#status')?.textContent.trim().replace(/\s+/g, ' ').slice(0, 50));
  // 1局目: ひかえめの部屋を作った人が勝つ
  const END = '#board .ttt-cell.win';
  await armFx(host, 25000, END);
  await armFx(g, 25000, END);
  await playOne(host, g);
  const h1 = await readFx(host), g1 = await readFx(g);
  // 決着のあとの描き直しで盤を作り直さない（2026-12-09）: 部屋を作った人が決めた手は、ゲストに手と成績の知らせが続けて届く
  ok('6 1局目（部屋を作った人が決めた）: 決着のあと4.5秒、どちらの画面でも盤が作り直されない', h1.end !== null && g1.end !== null && !h1.swaps.length && !g1.swaps.length, { h: h1.swaps, g: g1.swaps });
  const s1 = await status(host);
  ok('前提: 1局目は部屋を作った人が勝った', /勝ち/.test(s1), s1);
  ok('1 ひかえめの画面（勝った人）: 決め手のスロー・判子・紙吹雪が出ない', h1.slow === null && h1.stamp === null && h1.conf === null, h1);
  ok('2 ふつうの画面（負けた人）: 決め手のスローと判子が出る', g1.slow !== null && g1.stamp !== null && /負け/.test(g1.stampText ?? ''), g1);
  await shot(host, 'calm-host-win');
  // 2局目（もう一回）: ふつうのゲストが勝つ
  for (const p of [host, g]) await p.click('button.again-ok').catch(() => {});
  const next = await waitFor(host, () => document.querySelectorAll('#board .ttt-cell').length === 9 && !document.querySelector('#board .ttt-cell.p0, #board .ttt-cell.p1'), null, 15000);
  ok('前提: もう一回で2局目が始まった', next);
  await sleep(2800);
  await armFx(host, 25000, END);
  await armFx(g, 25000, END);
  await playOne(g, host);
  const h2 = await readFx(host), g2 = await readFx(g);
  // ゲストが決めた手は、0.3〜0.7秒あとに部屋を作った人の成績の知らせがゲストに届く（前はこの描き直しで決め手の石が落ちる動きが切れていた）
  ok('7 2局目（ゲストが決めた）: 決着のあと4.5秒、どちらの画面でも盤が作り直されない', h2.end !== null && g2.end !== null && !h2.swaps.length && !g2.swaps.length, { h: h2.swaps, g: g2.swaps });
  ok('3 ふつうの画面（勝った人）: スロー・判子・紙吹雪が出る（見張りが紙吹雪を見分けられる）', g2.slow !== null && g2.stamp !== null && g2.conf !== null && /勝ち/.test(g2.stampText ?? ''), g2);
  ok('4 ひかえめの画面（負けた人）: スロー・判子・紙吹雪が出ない', h2.slow === null && h2.stamp === null && h2.conf === null, h2);
  ok('5 ひかえめの画面にも勝ち負けは字で出る', /負け|勝ち/.test(await status(host)), await status(host));
  await shot(host, 'calm-host-lose');
  return { st, h1, g1, h2, g2 };
}

/* ---------- 入力のまちがいの赤い一言の明るさの差 ---------- */
// sel の字の色と、その下の地の色（上の入れ物から順に重ねた色）のコントラスト比。地に絵（グラデーションなど）がかかっていれば img に書く
const contrast = (p, sel) => q(p, (sel) => {
  const parse = (c) => {
    let m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) { const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: v[0], g: v[1], b: v[2], a: v[3] ?? 1 }; }
    m = /color\(srgb ([^)]+)\)/.exec(c);
    if (m) { const v = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return { r: v[0] * 255, g: v[1] * 255, b: v[2] * 255, a: v[3] ?? 1 }; }
    return null;
  };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const n = document.querySelector(sel);
  if (!n) return null;
  const fg = parse(getComputedStyle(n).color);
  const layers = [];
  let img = null;
  for (let e = n; e; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.backgroundImage !== 'none' && !img) img = `${e.tagName}.${e.className}`;
    const c = parse(cs.backgroundColor);
    if (c && c.a > 0) { layers.push(c); if (c.a >= 0.999) break; }
  }
  let bg = { r: 255, g: 255, b: 255 };
  for (const c of layers.reverse()) bg = { r: c.r * c.a + bg.r * (1 - c.a), g: c.g * c.a + bg.g * (1 - c.a), b: c.b * c.a + bg.b * (1 - c.a) };
  const [a, b] = [lum(fg), lum(bg)];
  const hex = (c) => '#' + [c.r, c.g, c.b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
  return { ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100, fg: hex(fg), bg: hex(bg), img, text: n.textContent, size: getComputedStyle(n).fontSize };
}, sel);
const setSkin = (p, id) => q(p, (id) => { if (id === 'std') delete document.documentElement.dataset.skin; else document.documentElement.dataset.skin = id; }, id);
async function darkNote(ctx) {
  const { host, shot, sleep, ok } = ctx;
  const out = {};
  // 色の組の一覧（暗い組かどうかも）。絵を撮るのは、いつもの色と暗い色の組だけ
  const skins = await q(host, async () => (await import('./js/skin.js')).SKINS.map((s) => ({ id: s.id, dark: !!s.dark })));
  ok('前提: 色の組の一覧を読めた（暗い組を含む）', skins.length > 3 && skins.some((s) => s.dark), skins.length);
  const measureAll = async (where, sel, shotSel, shotName) => {
    out[where] = {};
    for (const { id, dark } of skins) {
      await setSkin(host, id);
      await sleep(150);
      const m = await contrast(host, sel);
      out[where][id] = m;
      console.log(`      ${where}・${id}: ${m ? `${m.ratio}（字 ${m.fg}・地 ${m.bg}${m.img ? '・地に絵 ' + m.img : ''}）` : '一言が見つからない'}`);
      ok(`${where}・${id}: 赤い一言の明るさの差が 4.5 以上`, m && m.ratio >= 4.5, m);
      if (dark || id === 'std') await elShot(shot, host, shotSel, `note-${shotName}-${id}`);
    }
    await setSkin(host, 'std');
  };
  await sleep(2500);
  // 1 待合室の部屋の名前（使えない言葉）
  const nameBtn = host.locator('button', { hasText: '名前を付ける' }).first();
  if (!(await host.locator('.lobby-roomname input').count())) await nameBtn.click();
  await host.waitForSelector('.lobby-roomname input', { timeout: 5000 });
  await q(host, () => { const i = document.querySelector('.lobby-roomname input'); i.value = 'ばか'; i.dispatchEvent(new Event('change')); });
  ok('前提: 部屋の名前の欄の下に一言が出る', await waitFor(host, () => !!document.querySelector('.lobby-roomname + .field-note, .lobby-roomname .field-note'), null, 3000));
  await measureAll('部屋の名前', '.field-note', '.lobby-roomname', 'roomname');
  // 2 ホームの部屋コード（あと◯文字）
  await host.click('#btn-leave');
  await host.click('.leave-pop button:has-text("出る")', { timeout: 5000 });
  await waitFor(host, () => !document.getElementById('screen-home').hidden, null, 5000);
  await sleep(800);
  await host.click('#btn-join-open'); // 2026-12-10 から部屋コードの欄は「🔑 コードで入る」に畳んである
  await sleep(400);
  await host.click('#join-code');
  await host.keyboard.type('AB');
  await host.keyboard.press('Enter');
  ok('前提: 部屋コードの下に「あと◯文字」が出る', await waitFor(host, () => /あと\d文字/.test(document.querySelector('#join-form .field-note')?.textContent ?? ''), null, 3000));
  await measureAll('部屋コード', '#join-form .field-note', '#join-form', 'code');
  // 3 部屋コードを入れたあとの名前の小窓（使えない言葉）
  await host.fill('#join-code', '');
  await host.keyboard.type('ZZZQX');
  const ask = await waitFor(host, () => !!document.querySelector('.invite-pop:not(.closing) input:not(#join-code)'), null, 5000);
  ok('前提: 名前の小窓が出た', ask);
  const inp = host.locator('.invite-pop:not(.closing) input').first();
  await inp.fill('ばか');
  await inp.press('Enter');
  ok('前提: 名前の小窓の欄の下に一言が出る', await waitFor(host, () => !!document.querySelector('.invite-pop:not(.closing) .field-note'), null, 3000));
  await measureAll('名前の小窓', '.invite-pop:not(.closing) .field-note', '.invite-pop:not(.closing) .invite-box', 'nameask');
  return out;
}

/* ---------- 灯りの陣取り: 隠し灯りが見つかる・決着で開く・マウスでのせる（夜） ---------- */
async function startTwo({ host, guests, readyAll, sleep }, cellSel, darkPages) {
  for (const p of [host, ...guests]) {
    if (darkPages.includes(p)) await q(p, () => localStorage.setItem('bg-dark', 'on'));
    await p.reload();
  }
  await waitFor(host, () => !!document.querySelector('#dock button'), null, 15000);
  for (const g of guests) await waitFor(g, () => !!document.querySelector('#dock button'), null, 15000);
  await sleep(3000);
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  const started = await waitFor(host, (s) => document.querySelectorAll(s).length > 0, cellSel, 15000);
  for (const g of guests) await waitFor(g, (s) => document.querySelectorAll(s).length > 0, cellSel, 15000);
  await sleep(2800); // 始まりの顔合わせ
  return started;
}
async function akariTwo(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  const CELL = '#board .ak-cell';
  const started = await startTwo(ctx, CELL, [host]);
  ok('前提: 対局が始まった（9×9 のマス）', started && (await q(host, () => document.querySelectorAll('#board .ak-cell').length)) === 81);
  const skin = await q(host, () => document.documentElement.dataset.skin ?? null);
  ok('前提: 部屋を作った人の画面は夜の色', skin === 'yoru', skin);
  const H = 40, G = 80; // 部屋を作った人・ゲストの隠し灯りのマス
  const lists = new Map([[host, [10, 20, 30, 50, 60, 70, 2, 12, 22, 32]], [g, [16, 26, 36, 46, 56, 66, 6, 14, 24, 34]]]);
  const playable = (p) => q(p, () => document.querySelectorAll('#board .ak-cell.playable').length);
  const freeOf = (p, cells) => q(p, (cells) => cells.find((i) => { const c = document.querySelectorAll('#board .ak-cell')[i]; return c?.classList.contains('playable') && !c.querySelector('.ak-lamp'); }), cells);
  const clickCell = (p, c) => p.locator(CELL).nth(c).click();
  const st = { hostHid: false, found: false, guestHid: false, lamps: 0, hover: null };
  const log = {};
  for (let k = 0; k < 40 && st.lamps < 12; k++) {
    const who = (await playable(host)) ? host : (await playable(g)) ? g : null;
    if (!who) { await sleep(500); continue; }
    if (who === host) {
      if (!st.hostHid) {
        await host.click('#board .ak-hide');
        await sleep(200);
        await clickCell(host, H);
        st.hostHid = true;
      } else {
        const c = await freeOf(host, lists.get(host));
        // 相手の灯りが見えるようになってから（盤が全部自分の陣地のときは、置いても増えるマスが無く何も明るくならない）
        if (!st.hover && (await q(host, () => new Set([...document.querySelectorAll('#board .ak-cell.own')].map((e) => [...e.classList].find((k) => /^p\d$/.test(k)))).size)) >= 2) {
          // マウスでのせる（夜）: のせたマスと置いたときに陣地になるマスが明るく出る・行の高さは変わらない
          const rows = () => q(host, () => { const cs = [...document.querySelectorAll('#board .ak-cell')]; return [0, 1, 2, 3, 4, 5, 6, 7, 8].map((r) => Math.round(cs[r * 9].getBoundingClientRect().height)); });
          const before = await rows();
          await host.locator(CELL).nth(c).hover();
          await sleep(300);
          const pv = await q(host, () => ({
            pv: document.querySelectorAll('#board .ak-cell.pv').length, lose: document.querySelectorAll('#board .ak-cell.pv-lose').length,
            bgPv: getComputedStyle(document.querySelector('#board .ak-cell.pv') ?? document.body).backgroundColor,
            bgEmpty: getComputedStyle(document.querySelector('#board .ak-cell:not(.own):not(.pv):not(.tie)') ?? document.body).backgroundColor,
            page: getComputedStyle(document.body).backgroundColor,
          }));
          const after = await rows();
          st.hover = { before, after, ...pv };
          ok('5 夜の色の画面で、マウスでのせると置いたときの陣地が明るく出る', pv.pv >= 1 && pv.bgPv !== pv.bgEmpty, st.hover);
          ok('6 のせても盤の行の高さが変わらない', after.every((h) => h === before[0]) && before.every((h) => h === before[0]), st.hover);
          await elShot(shot, host, '#board', 'akari-hover-yoru');
        }
        if (st.lamps === 11) { await armFx(host, 9000); await armFx(g, 9000); await armAnims(host, 4000); await armAnims(g, 4000); await armCount(host); await armCount(g); }
        await clickCell(host, c);
      }
      st.lamps++;
      st.last = 'host'; // 最後に置いた人（ゲストが決着の手を打つと、部屋を作った人の成績の知らせが少し遅れてゲストに届く）
    } else {
      if (st.hostHid && !st.found) {
        // ゲストが部屋を作った人の隠し灯りのマスを選ぶ → 見つかる
        await armAnims(g, 2500);
        await armAnims(host, 2500);
        await clickCell(g, H);
        await sleep(260);
        await shot(g, 'akari-found-guest');
        await sleep(2400);
        log.foundGuest = await readAnims(g);
        log.foundHost = await readAnims(host);
        const hit = animOf(log.foundGuest, 'ak-hit', 'ak-hit');
        const wave = animOf(log.foundGuest, 'ak-wave');
        const ring = animOf(log.foundHost, 'ak-ring');
        const fly = animOf(log.foundGuest, 'waapi', 'ak-lamp');
        ok('1 見つけたゲストの画面: ゲストの灯りが落ちて当たり（ak-hit）、残りの数へはね返る（灯りの写しが飛ぶ）', hit.some((a) => a.run > 0) && fly.some((a) => a.run > 0), { hit, fly });
        ok('2 見つけたゲストの画面: 見つかった灯りから陣地が波のように塗り替わる（ak-wave）', wave.some((a) => a.run > 0), wave.slice(0, 3));
        ok('3 隠した人の画面: 見つかった隠し灯りが開いて輪が広がる（ak-ring）', ring.some((a) => a.run > 0), ring);
        st.found = true;
        continue; // 見つけた人はもう一度選ぶ
      }
      if (st.found && !st.guestHid) {
        await g.click('#board .ak-hide');
        await sleep(200);
        await clickCell(g, G);
        st.guestHid = true;
      } else {
        const c = await freeOf(g, lists.get(g));
        if (st.lamps === 11) { await armFx(host, 9000); await armFx(g, 9000); await armAnims(host, 4000); await armAnims(g, 4000); await armCount(host); await armCount(g); }
        await clickCell(g, c);
      }
      st.lamps++;
      st.last = 'guest';
    }
    await sleep(1300);
  }
  ok('前提: 12個の灯りを置き終えた', st.lamps === 12 && st.found && st.guestHid, st);
  console.log(`      （書き留め）最後の灯りを置いたのは ${st.last === 'guest' ? 'ゲスト' : '部屋を作った人'}`);
  await sleep(600);
  await shot(host, 'akari-end-host-mid');
  await sleep(5500);
  for (const [p, nm] of [[host, 'host'], [g, 'guest']]) {
    const an = await readAnims(p);
    const fx = await readFx(p);
    const cnt = await readCount(p);
    const ring = animOf(an, 'ak-ring');
    const cntA = animOf(an, 'ak-cnt');
    const hold = await q(p, () => Number(document.querySelector('#board .ak-grid')?.dataset.endHold) || 0);
    log['end_' + nm] = { ring, cnt: cntA.length, fx, count: cnt, hold };
    // 開く印（.open.pop）は決着の手を描いたときだけ付く（そのあとの描き直しでは外れる）ので、輪の動きがマス80で進んだかと、終わったあと点線（.hid）でないかで見る
    const open80 = await q(p, () => document.querySelectorAll('#board .ak-cell')[80]?.querySelector('.ak-lamp')?.className ?? '');
    ok(`7 ${nm}: 決着で、まだ見つかっていない隠し灯り（マス80）が開いて輪が広がる（ak-ring）`, /ak-lamp/.test(open80) && !/\bhid\b/.test(open80) && ring.some((a) => a.run > 0 && a.cells.includes(80)), { open80, ring });
    // 盤の作り直しは、決着の手を描いた1回だけ（そのあとの成績の知らせなどで作り直すと、数え上げが途中で最後の数へ飛ぶ。2026-12-09 に直した）
    ok(`8 ${nm}: 決着で、陣地が1マスずつ灯り（ak-cnt）、盤の下の数が 0 から1つずつ最後まで数え上がる（盤は作り直されない）`, cntA.some((a) => a.run > 0) && cnt.first.every((v) => v === 0) && cnt.steps >= 20 && cnt.swaps.length <= 1, { cnt: cntA.length, count: cnt, last: st.last });
    ok(`9 ${nm}: 判子は数え終わってから出る`, fx.stamp !== null && cnt.lastChange !== null && fx.stamp >= cnt.lastChange, { fx, count: cnt, hold });
  }
  await shot(host, 'akari-end-host');
  await shot(g, 'akari-end-guest');
  return { st, log };
}
// 盤の下の数（.ak-count の数）の移り変わりを見張る: 最初に出た値・変わった回数・最後に変わった時刻
const armCount = (p) => q(p, () => {
  const t0 = performance.now();
  const rec = (window.__cnt = { first: null, steps: 0, last: null, lastChange: null, swaps: [], msgs: [] });
  // 盤が作り直された時刻（描き直し）と、届いた知らせ（--app に net.js の __drop を足した写しを使ったときだけ。種類と手の数）
  let grid = document.querySelector('#board .ak-grid');
  globalThis.__drop = (m) => { rec.msgs.push([Math.round(performance.now() - t0), m.type, Array.isArray(m.moves) ? m.moves.length : null]); return false; };
  const tick = () => {
    const t = Math.round(performance.now() - t0);
    const gNow = document.querySelector('#board .ak-grid');
    if (gNow !== grid) { grid = gNow; rec.swaps.push(t); }
    const v = [...document.querySelectorAll('#board .ak-count span')].map((s) => Number(s.textContent));
    if (v.length) {
      const key = v.join(',');
      if (rec.first === null) { rec.first = v; rec.last = key; } else if (key !== rec.last) { rec.steps++; rec.last = key; rec.lastChange = t; }
    }
    if (t < 9000) requestAnimationFrame(tick);
  };
  tick();
});
const readCount = (p) => q(p, () => window.__cnt);

/* ---------- 多数決の陣地: 一斉に置くで重なって締め切った陣地の揺れ ---------- */
async function tasuuShake(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  await sleep(2800);
  const ZONE = '#board .tsu-zone';
  ok('前提: 対局が始まった（陣地5つ）', (await q(host, () => document.querySelectorAll('#board .tsu-zone').length)) === 5);
  const mine = (p) => q(p, () => !!document.querySelector('#board .tsu-zone.playable'));
  let picks = 0;
  const log = {};
  for (let k = 0; k < 40 && picks < 6; k++) {
    const who = (await mine(host)) ? host : (await mine(g)) ? g : null;
    if (!who) { await sleep(400); continue; }
    if (picks === 5) { await armAnims(host, 3000); await armAnims(g, 3000); }
    await who.locator(ZONE).nth(0).click();
    picks++;
    if (picks === 6) {
      await sleep(1050);
      await shot(g, 'tasuu-shake-guest');
      await shot(host, 'tasuu-shake-host');
    }
    await sleep(1200);
  }
  ok('前提: 2人が3回ずつ陣地0を選んだ', picks === 6, picks);
  await sleep(2200);
  for (const [p, nm] of [[host, 'host'], [g, 'guest']]) {
    const an = await readAnims(p);
    const shake = animOf(an, 'tsu-bounce');
    const burst = animOf(an, 'tsu-burst');
    const z0 = await q(p, () => document.querySelector('#board .tsu-zone')?.className);
    log[nm] = { shake, burst, z0 };
    ok(`1 ${nm}: 陣地0が締め切りになる`, /\bshut\b/.test(z0 ?? ''), z0);
    ok(`2 ${nm}: 締め切った陣地0が、0.85秒待ってから揺れる（tsu-bounce）`, shake.some((a) => a.delay === 850 && a.run > 0 && /tsu-zone/.test(a.k)), shake);
    ok(`3 ${nm}: はじかれた石が2つ弾け飛ぶ（tsu-burst）`, burst.length >= 1 && burst.some((a) => a.run > 0) && (await q(p, () => document.querySelectorAll('#board .tsu-burst').length)) === 2, burst);
  }
  return log;
}
