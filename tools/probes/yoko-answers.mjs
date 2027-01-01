// 横向きのスマホで、答え合わせの場面に出る物（早押しの速さの線・みんなの答え など）が、画面の外に出たままにならないかを、早押し・クイズの遊びごとに測る（2027-01-01）。
//   node tools/play-two.mjs nim --guests 0 --cpus 1 --no-start --script tools/probes/yoko-answers.mjs --timeout 300
//     遊びを絞る: IDS="goji oxquiz suretsu?type=true"（? の後ろは詳細設定） ／ 大きさを絞る: SIZES="734x342" ／ 絵を残す: PIC=<フォルダ>
// 石取りの部屋の盤に、CPU どうしで進めた局面を「答える場面 → 答え合わせ」の順で描く。答える場面では、問題と選択肢がいちばん多く見える所まで、人が手で送ったことにする。
// 1行に、画面の大きさ・遊び・答え合わせのときの送り・速さの線の [上, 下]・画面の外に出た物（名前「字」上-下）を出す。px は画面の上から。
const SIZES = (process.env.SIZES ?? '667x375 734x342 844x390').split(' ').map((v) => v.split('x').map(Number)); // 667x375: iPhone SE。幅がいちばん狭い
const IDS = (process.env.IDS ?? 'goji oxquiz mannaka kage kanjiplus ooi eitango iroji karuta kirigami nazo hitogomi michi oto sakkaku tenkai atodashi flags suretsu suretsu?type=true kanji hiyoko nukekazu anzan nearpin tokei tenbin kakudo cup mizu todofuken katachi').split(' ');

export default async function ({ host, sleep, readyAll }) {
  await host.evaluate(async () => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    window.__games = GAMES;
    const nim = GAMES.nim, orig = nim.render;
    nim.render = function (root, s, o) { if (window.__stop) return; if (root?.isConnected) window.__o = o; return orig.apply(this, arguments); };
    // CPU が考える時間を待たずに進めるため、時計を進められるようにする
    window.__ahead = 0;
    for (const c of [performance, Date]) { const now = c.now.bind(c); c.now = () => now() + window.__ahead; }
  });
  await readyAll();
  await host.click('#dock button:has-text("始める"):not([disabled])');
  await sleep(4500);
  await host.addStyleTag({ content: '*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;transition:none!important}' });
  let out = 0;
  for (const [width, height] of SIZES) {
    await host.setViewportSize({ width, height });
    await sleep(300);
    for (const [i, spec] of IDS.entries()) {
      const [id, over = ''] = spec.split('?');
      const v = await host.evaluate(shownOf, [id, over, 5000 + width + i * 17]).catch((e) => ({ 描けない: String(e.message).slice(0, 160) }));
      if (v.外?.length || v.描けない) out += 1;
      console.log(`${v.描けない ? '描けない' : v.外.length ? '外に出る' : '見える　'} ${width}x${height} ${spec} ${JSON.stringify(v)}`);
      if (process.env.PIC) await host.screenshot({ path: `${process.env.PIC}/${id}-${width}.png` });
    }
  }
  return { 調べた数: IDS.length * SIZES.length, 外に出るか描けない: out };
}

// ページの中で動く: 1つの遊びを答え合わせまで進めて描き、外に出た物を測る
async function shownOf([id, over, seed]) {
  window.__stop = true;
  const G = window.__games[id], rules = Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), box = document.getElementById('board');
  for (const kv of over.split('&').filter(Boolean)) { const [k, v] = kv.split('='); rules[k] = v === 'true' ? true : v === 'false' ? false : Number.isNaN(Number(v)) ? v : Number(v); }
  const n = Math.max(G.min ?? 2, Math.min(4, G.max ?? 4)), no = () => Array(n).fill(false), wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  const draw = (s) => G.render(box, s, { ...window.__o, rules, names: ['ホスト', '友だち1', '友だち2', '友だち3'].slice(0, n), cpu: no(), away: no(), sub: no(), hidden: [], canMove: true, me: 0, fresh: false, onMove: () => 0 });
  const span = (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; };
  const parts = () => [...box.querySelectorAll('.kj-wrap > *, .board > *')].filter((e) => !e.matches('.kj-wrap'));
  let s = G.init(n, seed, { rules });
  scrollTo(0, 0);
  for (let step = 0; step < 30 && s.phase !== 'shown'; step++) {
    draw(s);
    await wait(110);
    if (s.phase === 'open' && scrollY === 0) { // 人が、問題と選択肢の見える所まで送る（問題の上の端より先へは送らない）
      const kids = parts().filter((e) => !e.matches('.cc-opps, .cc-log') && e.getBoundingClientRect().height > 3).map(span);
      if (kids.length) scrollBy(0, Math.max(0, Math.min(Math.max(...kids.map((r) => r[1])) + 8 - innerHeight, Math.min(...kids.map((r) => r[0])) - 4)));
    }
    const was = s.phase;
    for (let k = 0; k < 90 && s.phase === was && (was === 'open' || k <= 10); k++) { // CPU どうしで答えさせる
      window.__ahead += 400;
      for (let p = 0; p < n; p++) { let m = null; try { m = G.cpu?.(s, p, rules, 0); } catch { /* その場面では答えない */ } s = (m && G.apply(s, { p, ...m })) || s; }
    }
    if (s.phase === was) { const r = G.referee?.(s), next = r?.move && G.apply(s, { p: -1, ...r.move }); if (!next) break; s = next; }
  }
  if (s.phase !== 'shown') return { 描けない: `答え合わせにならない（${s.phase}）` };
  const from = Math.round(scrollY);
  draw(s);
  await wait(450);
  const line = box.querySelector('.speed-line');
  return { 送り: from === Math.round(scrollY) ? from : `${from}→${Math.round(scrollY)}`, 線: line && span(line), 外: parts().filter((e) => { const [t, b] = span(e); return b - t > 3 && b > innerHeight + 2; }).map((e) => `${e.className?.baseVal ?? e.className}「${(e.textContent ?? '').trim().slice(0, 12)}」${span(e).join('-')}`) };
}
