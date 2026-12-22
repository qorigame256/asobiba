// docs/未確認のもの.md の「Claude がブラウザの画面でまだ見ていないもの」のうち、2026-12-09 の3回目に確かめるものの play-two.mjs 用の台本。
// 環境変数 UNV_CHECK で、どれを見るかを選ぶ（まとめて流すのは tools/probes/unverified-1209.mjs）。
//   end-keep … node tools/play-two.mjs <カード・パーティーのゲーム> --cpus <数> --no-start --script <この台本>（UNV_CHECK=end-keep）
//     12-09 の「決着のあとの描き直しで盤を作り直さない」（main.js の render の boardKeep）を、手札・パーティーのゲームの結果の画面で。
//     部屋を作った人もゲストも「👀 次は見るだけ」を押して、CPU だけで最後まで打たせる。ゲームの render を包んで、決着のあとに部屋の描き直し（#status の書き直し）が
//     何回来て、そのうち何回 game.render を呼んだか（作り直した回）を数える。決着から 8秒待ったあと、盤の字（textContent）が、同じ局面と中身でその場で描き直した字と同じか
//     （作り直しを飛ばしたせいで盤の中が古いまま残っていないか）を、両方の画面で見る。
//     ついでに: 技の名前の帯（.cut-fx）が出たら字を書き留めて最初の1回を撮る（ヨットの「大きな役を書いたら役の名前を大きく出す」）。
//     大富豪で革命が起きたら（.df-field.rev）、その色と、革命でないときの卓の色を書き留めて撮る（UI・UX の12回目の「革命のあいだ、卓の色が変わったまま」）。
//     UNV_REV=1 で大富豪を流すと、ページの中で配り方（GAMES.daifugo.init）を包んで最初に出す人に 3 を4枚持たせ、CPU の手（cpu）も包んで場が空いたらその4枚を出させ、
//     本当に革命を起こして色・帯を確かめる（R1〜R3）。
//   jinro-dawn … node tools/play-two.mjs jinro --cpus 4 --no-start --script <この台本>（UNV_CHECK=jinro-dawn）
//     UI・UX の12回目の「夜は画面が暗くなり、朝に明ける」。ゲストは「👀 次は見るだけ」、部屋を作った人は CPU 4人と遊ぶ。部屋を作った人が「話し合いを終えて投票へ」→ 投票 → 夜の行動を押し、
//     朝になったとき、両方の画面で盤（#board.jr）の夜の印（jr-night）が外れ、地の色の動き（transition）が走って夜の色から昼の色（透明）へ戻ること・盤の入れ物（.jr-wrap）が作り直されないことを見る。
//   review-flip … node tools/play-two.mjs mancala --script <この台本>（UNV_CHECK=review-flip）
//     12-09 の boardKeep のうち、決着のあとに「⇅ 盤の向き」と「ふりかえり」を使ったときの描き直し。人2人のマンカラで4手打ち、番の人が参りましたで終わらせる。
//     ゲストの画面で、盤の向きを変えると盤が描き直されて穴の持ち主の並びが入れ替わる・ふりかえりで始めの局面が出る・「⏭ 終わり」で決着の局面（向きを変えたまま）に戻り、5秒たっても変わらない。
//     （盤のゲームは描くたびに盤の最初の子を作り直すので、ふりかえりのあとも boardKeep が古い局面を残さない。tools/probes/board-reuse.mjs で全部の盤のゲームを調べた）
//   slide-late … node tools/play-two.mjs slide --rule size=3 --script <この台本>（UNV_CHECK=slide-late）
//     2026-11-24 の Codex の点検の直し「15パズルで時間切れのあと札が動かない」。ゲストの端末でだけ performance.now を制限時間より先へ進め（部屋を作った人はまだ締め切らない）、
//     空きのとなりの札をなでても動かないことを見る（その前に、制限時間の内は動くことを見る。札は押すのでなく、なでて動かす作り）。
//   yubisuma-watch … node tools/play-two.mjs yubisuma --cpus 2 --no-start --script <この台本>（UNV_CHECK=yubisuma-watch）
//     12-09 にこの台本で見つけて直したもの。ゲストは「👀 次は見るだけ」、部屋を作った人は CPU 2人と遊び、まだ親指の本数を選ばない。ゲストが「👀 見る画面」で
//     部屋を作った人の画面を選んでも、ページの例外が出ない（前は yubisuma.js の render が選んだ内容の無い mine を読んで例外になり、下の段ごと消えていた）。
//   ousama-maru … node tools/play-two.mjs ousama --guests 0 --cpus 2 --no-start --script <この台本>（UNV_CHECK=ousama-maru）
//     2026-12-08 の Codex の点検の直し。「一筆で丸」を描いている途中（指を置いたまま）で部屋を出ると、0.2秒おきに線を送る時計（ousama.js の maru の flush）が止まる。
//     自分が「一筆で丸」を描く番を作るため、ページの中で CPU の王様の手（GAMES.ousama.cpu）を包み、候補に「一筆で丸」があれば部屋を作った人の番号・一筆で丸・やさしいを命令させる
//     （無ければ部屋を作った人以外を指名させる。ゲームのファイルは変えない）。時計は setInterval・clearInterval を包んで、ousama.js が作った 200ms の時計の番号と止めた番号を書き留める。
//     部屋を出るのは「← ホーム」→「出る」を命令で押す（マウスで押すと、描いている指を離したことになって描き終わるため）。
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
  const T = { 'end-keep': endKeep, 'jinro-dawn': jinroDawn, 'ousama-maru': ousamaMaru, 'review-flip': reviewFlip, 'slide-late': slideLate, 'yubisuma-watch': yubisumaWatch }[CHECK];
  if (!T) throw new Error(`UNV_CHECK が分からない: ${CHECK}`);
  const info = await T({ ...ctx, ok, errs });
  ok('ページの例外が出ない', errs.length === 0, errs);
  const bad = Object.entries(checks).filter(([, v]) => (Array.isArray(v) ? !v[0] : !v)).map(([k]) => k);
  if (bad.length) throw new Error('NG: ' + bad.join(' / '));
  return { checks, info };
}

const q = (p, fn, arg) => p.evaluate(fn, arg);
const waitFor = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms, polling: 250 }).then(() => true, () => false);

// 観戦に回る: 自分の名前の札の「👀 次は見る」を押す（2026-12-22 まで待合室の下の段の「👀 次は見るだけ」）
async function bench(p) {
  await p.click('.face-self');
  await p.click('.profile-pop button:has-text("次は見る")');
}

// ゲームの render を包む: 決着した局面を初めて描いた時刻（end）と、そのあと部屋の描き直し（#status の書き直し）の回数・game.render を部屋の描き直しから呼んだ回数・
// ゲームが自分で描き直した回数、最後に #board へ描いた局面と中身を覚える。技の名前の帯（.cut-fx）と大富豪の卓の色も書き留める
const arm = (p, id, rev) => q(p, async ({ id, rev }) => {
  const { GAMES } = await import('./js/games/index.js');
  const g = GAMES[id];
  const orig = g.render;
  if (rev) {
    // 大富豪で本当に革命を起こす（UNV_REV=1）: 配る種を、最初に出す人（♦3 を持つ人）が 3 を4枚とも持つ種まで進める。CPU は場が空のとき「弱さ×10 − 枚数×6」の小さい組を
    // 出すので、3 の4枚が選ばれやすい（4分の1は適当に選ぶ）。両方の画面で同じに包むので、局面はそろう（ゲームのファイルは変えない）
    const i0 = g.init;
    g.init = function (n, seed, opt) {
      for (let k = 0; k < 5000; k++) {
        const s = i0.call(this, n, (seed + k) >>> 0, opt);
        const lead = s.hands.find((h) => h.includes('d3'));
        if (lead && ['s3', 'h3', 'c3'].every((c) => lead.includes(c))) { window.__revK = k; return s; }
      }
      window.__revK = -1;
      return i0.call(this, n, seed, opt);
    };
    // CPU の手は部屋を作った人の端末だけが考える。場が空いていて 3 を4枚持っていれば、それを出させる（4分の1の「適当に選ぶ」で外れないように）
    const c0 = g.cpu;
    g.cpu = function (s, p) {
      const four = ['s3', 'h3', 'd3', 'c3'];
      if (s.phase === 'play' && !s.field && !s.pend && four.every((c) => s.hands[p]?.includes(c))) return { t: 'play', cards: four };
      return c0.call(this, s, p);
    };
  }
  const W = (window.__ek = { end: null, mainAfter: 0, gameAfter: 0, selfAfter: 0, last: null, cuts: [], rev: null, plain: null, revN: 0 });
  window.__ekOrig = orig;
  g.render = function (root, st, o) {
    const r = orig.call(this, root, st, o);
    if (root?.id === 'board') {
      const fromMain = /renderPage/.test(new Error().stack ?? '');
      let res = null;
      try { res = g.result(st); } catch { res = null; }
      if (res && W.end === null) W.end = performance.now();
      else if (W.end !== null) { if (fromMain) W.gameAfter++; else W.selfAfter++; }
      W.last = { st, o };
      const f = root.querySelector('.df-field');
      if (f) {
        const rev = f.classList.contains('rev');
        if (rev) W.revN++;
        if (rev && !W.rev) { W.rev = 'pending'; setTimeout(() => { const x = document.querySelector('#board .df-field.rev'); W.rev = x ? getComputedStyle(x).backgroundColor : 'gone'; }, 1500); }
        if (!rev && !W.plain) W.plain = getComputedStyle(f).backgroundColor;
      }
    }
    return r;
  };
  new MutationObserver(() => { if (W.end !== null) W.mainAfter++; }).observe(document.getElementById('status'), { childList: true });
  new MutationObserver((rs) => {
    for (const r of rs) for (const n of r.addedNodes) { const c = n.nodeType === 1 ? (n.classList.contains('cut-fx') ? n : n.querySelector('.cut-fx')) : null; if (c) W.cuts.push(c.textContent.trim()); }
  }).observe(document.body, { childList: true, subtree: true });
}, { id, rev });

// 同じ局面と中身で、画面の外の入れ物にその場で描き直して、盤の字と比べる。盤の字は見えている字だけ（動きが終わって透明になった部品の字は数えない。
// ためてビームの当たりの 💥（.tbm-fx。動きの終わりで opacity 0）は決着の手を描いたときだけ置かれ、作り直した盤には無いため）
const compare = (p, id) => q(p, async (id) => {
  const { GAMES } = await import('./js/games/index.js');
  const W = window.__ek;
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  // 見えている字: 表示しない・隠した部品と、動きが終わって（または動きが無くて）透明な部品の字は除く。動きの途中で一時的に透明なだけの部品の字は数える
  const visible = (root) => {
    const hidden = (e) => {
      for (let x = e; x && x !== root; x = x.parentElement) {
        const cs = getComputedStyle(x);
        if (cs.display === 'none' || cs.visibility === 'hidden') return true;
        if (Number(cs.opacity) === 0 && x.getAnimations().every((a) => a.playState === 'finished')) return true;
      }
      return false;
    };
    let s = '';
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let t = walk.nextNode(); t; t = walk.nextNode()) if (!hidden(t.parentElement)) s += t.data;
    return norm(s);
  };
  const now = visible(document.getElementById('board'));
  const tmp = document.createElement('div');
  tmp.className = 'board';
  tmp.style.cssText = 'position:absolute;left:-9999px;top:0;width:390px';
  document.body.append(tmp);
  window.__ekOrig.call(GAMES[id], tmp, W.last.st, { ...W.last.o, fresh: false, gaveNow: false });
  const again = visible(tmp);
  tmp.remove();
  let at = -1;
  for (let i = 0; i < Math.max(now.length, again.length); i++) if (now[i] !== again[i]) { at = i; break; }
  return { same: now === again, len: [now.length, again.length], at, here: at >= 0 ? [now.slice(Math.max(0, at - 40), at + 60), again.slice(Math.max(0, at - 40), at + 60)] : null };
}, id);

/* ---------- 決着のあとの描き直しで盤を作り直さない（手札・パーティーのゲームの結果の画面） ---------- */
async function endKeep(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  const id = await q(host, () => JSON.parse(sessionStorage.getItem('bg2-room-' + new URL(location.href).searchParams.get('room')) || '{}').gameId);
  ok('前提: ゲームの id を読めた', !!id, id);
  await bench(g);
  await sleep(800);
  await bench(host);
  await sleep(1500);
  const benched = await q(host, () => [...document.querySelectorAll('button')].filter((b) => b.textContent.includes('次は遊ぶ')).length);
  ok('前提: 部屋を作った人が「👀 次は見るだけ」になった', benched >= 1, benched);
  const REV = id === 'daifugo' && process.env.UNV_REV === '1';
  for (const p of [host, g]) await arm(p, id, REV);
  await host.click('#dock button:has-text("始める"):not([disabled])');
  // 技の名前の帯・革命は、出た所を撮る（出なければ何もしない）
  const watchShot = (p, sel, name, ms) => waitFor(p, (s) => !!document.querySelector(s), sel, ms).then(async (hit) => { if (hit) { await sleep(id === 'daifugo' ? 1600 : 250); await shot(p, name); } return hit; });
  const extra = [watchShot(g, '.cut-fx', `${id}-cutin`, 600000)];
  if (id === 'daifugo') extra.push(watchShot(g, '#board .df-field.rev', 'daifugo-rev', 600000));
  const ended = await waitFor(g, () => window.__ek?.end !== null, null, 600000);
  ok('前提: CPU だけで決着まで打った', ended);
  await sleep(8000);
  const out = {};
  for (const [p, nm] of [[host, 'host'], [g, 'guest']]) {
    const W = await q(p, () => { const w = window.__ek; return { mainAfter: w.mainAfter, gameAfter: w.gameAfter, selfAfter: w.selfAfter, cuts: w.cuts, rev: w.rev, plain: w.plain, revN: w.revN }; });
    const c = await compare(p, id);
    out[nm] = { ...W, cmp: c };
    console.log(`      （書き留め）${id}・${nm}: 決着のあとの部屋の描き直し ${W.mainAfter} 回・そのうち盤を作り直した ${W.gameAfter} 回・ゲームが自分で描き直した ${W.selfAfter} 回`);
    ok(`1 ${id}・${nm}: 決着から 8秒あとの盤の字が、その場で描き直した字と同じ（盤の中が古いまま残っていない）`, c.same, c);
    await shot(p, `${id}-end-${nm}`);
  }
  // 作り直しを飛ばす道を通ったか（ゲストには部屋を作った人の成績の知らせが届くので、少なくとも1回は部屋の描き直しが来る）。#status の書き換えはほかの書き換えも数えるので、
  // 「部屋の描き直しから game.render を1回も呼ばない」で見る（12-09 に流した20本は両方の画面とも 0 回。前は「書き換えの数 > 呼んだ数」で見ていて、boardKeep を外しても通っていた）
  ok(`2 ${id}: 決着のあとに部屋の描き直しが来ても、盤を作り直さない（両方の画面で game.render を呼ばない）`, out.guest.mainAfter >= 1 && out.host.gameAfter === 0 && out.guest.gameAfter === 0, { host: [out.host.mainAfter, out.host.gameAfter], guest: [out.guest.mainAfter, out.guest.gameAfter] });
  if (REV) {
    const gw = out.guest;
    ok('R1 大富豪で本当に革命が起きた（卓に .rev が付いた）', gw.revN > 0, { revN: gw.revN, cuts: gw.cuts, revK: await q(g, () => window.__revK) });
    ok('R2 革命のあいだの卓の色が、革命でないときの色と違う（1.5秒たって色が替わったまま）', gw.revN > 0 && /^rgb/.test(gw.rev ?? '') && gw.rev !== gw.plain, { rev: gw.rev, plain: gw.plain });
    ok('R3 革命の技の名前の帯が出た', gw.cuts.some((t) => t.includes('革命')), gw.cuts);
  }
  const cut = await Promise.race([Promise.all(extra), sleep(100).then(() => null)]);
  out.shots = cut;
  return out;
}

/* ---------- 決着のあとの「⇅ 盤の向き」と「ふりかえり」（マンカラ・人2人） ---------- */
async function reviewFlip(ctx) {
  const { host, guests, shot, sleep, ok, menu } = ctx;
  const [g] = guests;
  await sleep(2800);
  // 盤の見比べ: 穴を DOM の並び順に「持ち主:石の数」で並べたもの
  const sig = (p) => q(p, () => [...document.querySelectorAll('#board .mc-pit')].map((e) => `${/\bp1\b/.test(e.className) ? 1 : 0}${e.classList.contains('store') ? 's' : ''}:${e.querySelector('.mc-num')?.textContent ?? ''}`).join(' '));
  const first = await sig(g);
  ok('前提: マンカラの盤が出た', first.split(' ').length >= 14, first);
  // 4手打つ（番の人が押せる穴の最初を押す）
  let moves = 0;
  for (let k = 0; k < 40 && moves < 4; k++) {
    for (const p of [host, g]) {
      if (await p.locator('#board .mc-pit.playable').count()) { await p.locator('#board .mc-pit.playable').first().click(); moves++; await sleep(1500); break; }
    }
    await sleep(300);
  }
  // 番の人が「🏳 参りました」で終わらせる
  let gave = false;
  for (let k = 0; k < 20 && !gave; k++) {
    for (const p of [host, g]) {
      const b = p.locator('#controls button', { hasText: '参りました' });
      if (await b.count()) {
        await b.first().click();
        await p.locator('.invite-pop:not(.closing) button', { hasText: '参りました' }).first().click({ timeout: 4000 });
        gave = true;
        break;
      }
    }
    if (!gave) await sleep(800);
  }
  ok('前提: 4手打って、番の人が参りましたで終わらせた', moves >= 4 && gave, { moves, gave });
  const ended = await waitFor(g, () => [...document.querySelectorAll('#controls button')].some((b) => b.textContent.includes('ふりかえり')), null, 10000);
  ok('前提: ゲストの画面に決着の画面（ふりかえりのボタン）が出た', ended);
  await sleep(3500);
  const fin = await sig(g);
  const node0 = await g.evaluateHandle(() => document.querySelector('#board').firstElementChild);
  // 盤の向きを変える
  await menu(g, '盤の向き');
  await sleep(800);
  const flipped = await sig(g);
  const swapped = await q(g, (n) => document.querySelector('#board').firstElementChild !== n, node0);
  const rev = (s) => s.split(' ').map((x) => (x[0] === '0' ? '1' : '0') + x.slice(1));
  // 向きが変わると、穴の並びの持ち主が入れ替わる（石の数の並びは持ち主ごとに同じ）
  const owners = (s) => s.split(' ').map((x) => x[0]).join('');
  ok('1 決着のあとに「⇅ 盤の向き」を押すと、盤が描き直されて向きが変わる', swapped && owners(flipped) !== owners(fin) && owners(flipped) === rev(fin).map((x) => x[0]).join(''), { fin, flipped, swapped });
  await shot(g, 'review-flip-flipped');
  // ふりかえり（最初から）→ 終わりへ
  await g.locator('#controls button', { hasText: 'ふりかえり' }).first().click();
  await sleep(800);
  const inReview = await q(g, () => document.querySelector('#status .status-main')?.textContent);
  const atStart = await sig(g);
  ok('2 ふりかえりを押すと、始めの局面（どの穴も同じ数）が出る', inReview === 'ふりかえり' && atStart !== flipped && new Set(atStart.split(' ').filter((x) => !x.includes('s')).map((x) => x.split(':')[1])).size === 1, { inReview, atStart });
  await shot(g, 'review-flip-review');
  await g.locator('#controls button', { hasText: '終わり' }).first().click();
  await sleep(1000);
  const back = await sig(g);
  const st2 = await q(g, () => document.querySelector('#status .status-main')?.textContent);
  ok('3 ふりかえりの「⏭ 終わり」で、決着の局面（向きを変えたまま）に戻る（ふりかえりの盤が残らない）', st2 !== 'ふりかえり' && back === flipped, { st2, back, flipped });
  // 戻ったあと、部屋の描き直し（成績の知らせ・生存確認）が来ても決着の局面のまま
  await sleep(5000);
  ok('4 戻って5秒たっても、決着の局面のまま', (await sig(g)) === flipped, await sig(g));
  await shot(g, 'review-flip-back');
  return { first, fin, flipped, atStart, back };
}

/* ---------- 15パズル: 自分の端末で制限時間を過ぎたら、締め切り前でも札が動かない ---------- */
async function slideLate(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  const sig = () => q(g, () => [...document.querySelectorAll('#board .sl-grid .sl-tile')].map((e) => e.textContent.trim() || '_').join(','));
  // 空きのとなりの札を、空きの方へマウスでなでる（札は押すのでなく、なでて動かす作り）。動いたら true
  const tryMove = async () => {
    const before = await sig();
    const geo = await q(g, () => {
      const ts = [...document.querySelectorAll('#board .sl-grid .sl-tile')];
      const b = ts.findIndex((t) => t.classList.contains('blank'));
      const ctr = (t) => { const r = t.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
      const n = 3;
      const nb = [b - n, b + n, b % n ? b - 1 : -1, b % n < n - 1 ? b + 1 : -1].filter((i) => i >= 0 && i < ts.length);
      return { from: ctr(ts[nb[0]]), to: ctr(ts[b]) };
    });
    await g.mouse.move(...geo.from);
    await g.mouse.down();
    for (let k = 1; k <= 6; k++) await g.mouse.move(geo.from[0] + ((geo.to[0] - geo.from[0]) * k) / 6, geo.from[1] + ((geo.to[1] - geo.from[1]) * k) / 6);
    await g.mouse.up();
    await sleep(400);
    return (await sig()) !== before;
  };
  const open = await waitFor(g, () => document.querySelectorAll('#board .sl-grid .sl-tile').length === 9, null, 20000);
  ok('前提: 3×3 の問題が出た', open);
  // 「よーい」の間は押せない。問題が開くと盤の下に「動かした回数」が出る
  ok('前提: 問題が開いた', await waitFor(g, () => /動かした回数/.test(document.querySelector('#board')?.textContent ?? ''), null, 20000));
  await sleep(300);
  const moved = await tryMove();
  ok('前提: 制限時間の内は、空きのとなりの札をなでると動く', moved);
  // ゲストの端末の時計だけを制限時間（3×3 は 90秒）より先へ進める（部屋を作った人の締め切りはまだ来ない）
  await q(g, () => { const p0 = performance.now.bind(performance); performance.now = () => p0() + 200000; });
  await sleep(600);
  const before = await sig();
  const moved2 = await tryMove();
  ok('1 自分の端末で制限時間を過ぎたら、部屋が締め切る前でも札をなでて動かない', !moved2 && (await sig()) === before, { before, after: await sig() });
  const phase = await q(host, () => document.querySelectorAll('#board .sl-grid .sl-tile').length);
  ok('前提: 部屋を作った人の画面はまだ問題の途中（締め切っていない）', phase === 9, phase);
  await shot(g, 'slide-late-guest');
  return { moved, moved2 };
}

/* ---------- 指スマ: 観戦の人が、まだ選んでいない人の画面を「👀 見る画面」で選ぶ ---------- */
async function yubisumaWatch(ctx) {
  const { host, guests, shot, sleep, ok, errs } = ctx;
  const [g] = guests;
  await bench(g);
  await sleep(1200);
  await host.click('#dock button:has-text("始める"):not([disabled])');
  ok('前提: 指スマが始まった', await waitFor(host, () => /親指/.test(document.querySelector('#board')?.textContent ?? ''), null, 15000));
  await sleep(2800);
  // 部屋を作った人はまだ選ばない。観戦のゲストが「ホスト の画面」を選ぶ
  const before = errs.length;
  const opt = await q(g, () => [...document.querySelectorAll('#controls select option')].find((o) => o.textContent.startsWith('ホスト'))?.value ?? null);
  ok('前提: ゲストの「👀 見る画面」に部屋を作った人の画面がある', !!opt, opt);
  if (opt) await g.selectOption('#controls select', opt);
  await sleep(1500);
  const board = await q(g, () => (document.querySelector('#board')?.textContent ?? '').replace(/\s+/g, ' ').slice(0, 160));
  console.log(`      （書き留め）ゲストの盤: ${board}`);
  ok('1 まだ選んでいない人の画面を選んでも、ページの例外が出ない', errs.length === before, errs.slice(before));
  ok('2 下の段の「👀 見る画面」と「⚙ 部屋のメニュー」が出たまま', await q(g, () => !!document.querySelector('#controls select') && !!document.querySelector('details.play-menu')));
  await shot(g, 'yubisuma-watch-guest');
  return { board };
}

/* ---------- 王様ゲーム: 一筆で丸を描いている途中で部屋を出る ---------- */
async function ousamaMaru(ctx) {
  const { host, shot, sleep, ok } = ctx;
  await q(host, async () => {
    const { GAMES } = await import('./js/games/index.js');
    const g = GAMES.ousama;
    const W = (window.__ou = { me: null, made: [], cleared: [], forced: 0 });
    const r0 = g.render;
    g.render = function (root, s, o) { if (root?.id === 'board') W.me = o.me >= 0 ? o.me : null; return r0.call(this, root, s, o); };
    const c0 = g.cpu;
    g.cpu = function (s, p) {
      if (s.phase === 'pick' && this.canAct(s, p) && W.me !== null && s.kings[s.i] !== W.me) {
        const ci = s.cands[s.i].indexOf('maru');
        if (ci >= 0) { W.forced++; return { t: 'order', i: s.i, num: s.nums[s.i][W.me], ch: ci, lv: 0 }; }
        const other = s.nums[s.i].findIndex((v, q) => v > 0 && q !== W.me);
        return { t: 'order', i: s.i, num: s.nums[s.i][other], ch: 0, lv: 0 };
      }
      return c0.call(this, s, p);
    };
    const si = window.setInterval, ci = window.clearInterval;
    window.setInterval = function (fn, ms, ...a) { const id = si.call(window, fn, ms, ...a); if (ms === 200 && /ousama\.js/.test(new Error().stack ?? '')) W.made.push(id); return id; };
    window.clearInterval = function (id) { if (W.made.includes(id)) W.cleared.push(id); return ci.call(window, id); };
  });
  await host.click('#dock button:has-text("始める"):not([disabled])');
  let found = false;
  for (let k = 0; k < 150 && !found; k++) {
    // 部屋を作った人が王様: 番号・お題・難しさの最初を選んで命令する（CPU が挑戦する）
    if (await host.locator('#board button', { hasText: '命令する！' }).count()) {
      for (let r = 0; r < 3; r++) await host.locator('#board .ou-row').nth(r).locator('.ou-opt').first().click().catch(() => {});
      await host.locator('#board button', { hasText: '命令する！' }).first().click().catch(() => {});
    }
    found = await q(host, () => [...document.querySelectorAll('#board .ou-area .ou-note')].some((n) => n.textContent === 'ここに描く') && !!document.querySelector('#board .ou-area canvas'));
    if (!found) await sleep(700);
  }
  ok('前提: 部屋を作った人が「一筆で丸」を描く番が来た', found, await q(host, () => window.__ou.forced));
  if (!found) return null;
  await sleep(400);
  await host.locator('#board .ou-area canvas').first().scrollIntoViewIfNeeded(); // 紙が画面の下にはみ出していると、マウスが紙に届かない
  await sleep(300);
  const box = await host.locator('#board .ou-area canvas').first().boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2, r = box.width * 0.3;
  await host.mouse.move(cx + r, cy);
  await host.mouse.down();
  for (let a = 1; a <= 12; a++) { await host.mouse.move(cx + r * Math.cos(a * 0.4), cy + r * Math.sin(a * 0.4)); await sleep(60); }
  await sleep(500);
  const mid = await q(host, () => ({ made: window.__ou.made.slice(), cleared: window.__ou.cleared.slice() }));
  ok('前提: 描いている間、0.2秒おきに送る時計が動いている（作られ、まだ止められていない）', mid.made.length >= 1 && mid.made.some((id) => !mid.cleared.includes(id)), mid);
  await shot(host, 'ousama-maru-drawing');
  // 部屋を出る（命令で押す。マウスはまだ押したまま）
  await q(host, () => document.getElementById('btn-leave').click());
  await host.waitForSelector('.leave-pop:not(.closing)', { timeout: 5000 });
  await q(host, () => [...document.querySelectorAll('.leave-pop:not(.closing) button')].find((b) => b.textContent.includes('出る'))?.click());
  const home = await waitFor(host, () => !document.getElementById('screen-home').hidden, null, 5000);
  ok('前提: 描いている途中で部屋を出て、ホームに戻った', home);
  await sleep(700);
  const after = await q(host, () => ({ made: window.__ou.made.slice(), cleared: window.__ou.cleared.slice(), canvas: !!document.querySelector('#board canvas') }));
  const live = mid.made.filter((id) => !mid.cleared.includes(id));
  ok('1 部屋を出て盤が外れると、描いている途中の送る時計が止まる', !after.canvas && live.every((id) => after.cleared.includes(id)), { mid, after });
  await host.mouse.up();
  return { mid, after };
}

/* ---------- 人狼: 夜から朝に明ける ---------- */
async function jinroDawn(ctx) {
  const { host, guests, shot, sleep, ok } = ctx;
  const [g] = guests;
  await bench(g);
  await sleep(1500);
  // 夜の印の付け外しと、地の色の移り変わりを見張る。昼の地は透明（rgba(0, 0, 0, 0)）、夜は #171e36。夜の長さは部屋を作った人の役と CPU の速さで変わり、
  // 1.2秒より短いと夜の色になりきらないので、色の濃さ（透けぐあい a）で比べる。朝になった瞬間に盤の地の色の動き（CSSTransition）が走っているかも見る
  const armDawn = (p) => q(p, () => {
    const b = document.getElementById('board');
    const parse = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return null; const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { rgb: v.slice(0, 3).join(','), a: v.length > 3 ? v[3] : 1 }; };
    const rec = (window.__dawn = { nights: 0, dawn: null, nightMs: null, nightMax: 0, nightRgb: null, trans: null, colors: [], wrapSame: null, wrapAfter: null });
    let was = b.classList.contains('jr-night');
    let wrap = null;
    let t0 = 0;
    const tick = () => {
      const n = b.classList.contains('jr-night');
      if (n && !was) { rec.nights++; wrap = b.querySelector('.jr-wrap'); t0 = performance.now(); }
      if (n) { const c = parse(getComputedStyle(b).backgroundColor); if (c && c.a > rec.nightMax) { rec.nightMax = c.a; rec.nightRgb = c.rgb; } }
      if (!n && was && rec.dawn === null && rec.nights) {
        rec.dawn = performance.now();
        rec.nightMs = Math.round(rec.dawn - t0);
        rec.trans = document.getAnimations().filter((a) => a.effect?.target === b && a.transitionProperty).map((a) => [a.transitionProperty, Math.round(Number(a.effect.getTiming().duration) || 0)]);
        const w0 = b.querySelector('.jr-wrap');
        rec.wrapSame = !!w0 && w0 === wrap;
        for (const ms of [0, 300, 600, 1500]) setTimeout(() => { const c = getComputedStyle(b).backgroundColor; rec.colors.push([ms, c, parse(c)?.a ?? null]); if (ms === 1500) rec.wrapAfter = b.querySelector('.jr-wrap') === wrap; }, ms);
      }
      was = n;
      if (rec.colors.length < 4) requestAnimationFrame(tick);
    };
    tick();
  });
  await host.click('#dock button:has-text("始める"):not([disabled])');
  const started = await waitFor(host, () => !!document.querySelector('#board.jr .jr-wrap'), null, 15000);
  ok('前提: 人狼が始まった', started);
  await waitFor(g, () => !!document.querySelector('#board.jr .jr-wrap'), null, 15000);
  await sleep(2800);
  const day = await q(host, () => getComputedStyle(document.getElementById('board')).backgroundColor);
  for (const p of [host, g]) await armDawn(p);
  // 部屋を作った人が進める: 投票へ → 投票 → 夜の行動（役が無ければ待つ）
  let nightShot = false;
  for (let k = 0; k < 120; k++) {
    if (await q(g, () => window.__dawn?.dawn !== null)) break;
    const night = await q(g, () => document.getElementById('board').classList.contains('jr-night'));
    if (night && !nightShot) { await sleep(1600); await shot(g, 'jinro-night-guest'); nightShot = true; }
    const acts = await q(host, () => [...document.querySelectorAll('#board .jr-act button')].map((b) => b.textContent));
    if (acts.some((t) => t.includes('投票へ'))) {
      await host.locator('#board .jr-act button', { hasText: '投票へ' }).first().click();
      await host.locator('.invite-pop:not(.closing) button', { hasText: 'はい' }).first().click({ timeout: 4000 }).catch(() => {});
    } else if (await host.locator('#board .jr-act .btn.primary').count()) {
      await host.locator('#board .jr-act .btn.primary').first().click().catch(() => {});
    }
    await sleep(700);
  }
  await sleep(2000);
  const out = { day };
  for (const [p, nm] of [[host, 'host'], [g, 'guest']]) {
    const d = await q(p, () => window.__dawn);
    out[nm] = d;
    const a = (ms) => d.colors.find(([m]) => m === ms)?.[2];
    console.log(`      （書き留め）${nm}: 夜の長さ ${d.nightMs}ms・夜のいちばん濃い地 a=${d.nightMax}・朝の動き ${JSON.stringify(d.trans)}・朝からの地 ${JSON.stringify(d.colors)}`);
    ok(`1 ${nm}: 夜になって、盤の地が夜の色（#171e36）へ変わっていった`, d.nights >= 1 && d.nightMax > 0 && d.nightRgb === '23,30,54', { nightMax: d.nightMax, rgb: d.nightRgb, day });
    // 夜が短いと（1.2秒より前に朝になると）戻る動きも短くなるので、0.3秒で色が残ることまでは求めない
    ok(`2 ${nm}: 朝に夜の印が外れると、地の色の動き（transition）が走って夜の色から少しずつ明るくなり、1.5秒で昼の色（透明）に戻る`,
      d.dawn !== null && (d.trans ?? []).some(([prop]) => prop === 'background-color') && a(0) > 0 && a(300) <= a(0) && a(600) <= a(300) && a(1500) === 0, { colors: d.colors, trans: d.trans, nightMs: d.nightMs });
    ok(`3 ${nm}: 朝になっても盤の入れ物（.jr-wrap）は作り直されない（色がゆっくり替わるため）`, d.wrapSame === true && d.wrapAfter === true, d);
  }
  await shot(g, 'jinro-dawn-guest');
  await shot(host, 'jinro-dawn-host');
  return out;
}
