// 2026-12-24 の網羅点検（見せ場より先に判子や結果が出る・同じ動きがくり返す）の直しの確認（node tools/probes/tenken1224-n-logic.mjs。10秒ほど・画面なし）。
//   本物のゲームを CPU どうしで進め、手が届くたびに仮の DOM（fake-dom.mjs）へ描いて、動きの印（class）・字・判子を待たせる長さ（data-end-hold）を見る。
//   引数にゲームの id か main を付けると、それだけを流す。
import fs from 'node:fs';
import { installDom, installClock, clock, advance, flushMicro, errors, Element } from './fake-dom.mjs';

const only = process.argv[2]?.match(/^\w+$/) && !process.argv[1].endsWith('test-logic.mjs') ? process.argv[2] : null;
const saved = Object.getOwnPropertyDescriptors(globalThis);
const realNow = Date.now, realPerf = performance.now, realRandom = Math.random;
installDom();
installClock();
const { GAMES } = await import('../../app/js/games/index.js');
const { teamIntro } = await import('../../app/js/games/party.js');

const bad = [];
const seen = new Set();
const ok = (name, v, why = '') => { if (!v && !bad.some((b) => b.name === name)) bad.push({ name, why }); seen.add(name); };
const need = (name, n, want = 1) => ok(name + '（場面が出た）', n >= want, `${n}回`);
const seed = (k) => { let a = k >>> 0; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

function mount() {
  document.body.replaceChildren();
  const status = document.createElement('div'), board = document.createElement('div');
  status.id = 'status'; board.id = 'board';
  document.body.append(status, board);
  return { status, board };
}
const names = (n) => Array.from({ length: n }, (_, i) => `人${i + 1}`);
// main.js の render が盤へ渡す中身
function draw(g, st, host, { n, rules, me = 0, fresh = false, root = host.board, onMove = () => {} }) {
  const no = Array(n).fill(false);
  const can = !g.result(st) && me >= 0 && (g.multi ? g.canAct(st, me) : g.turn(st) === me);
  const o = { canMove: can, onMove, fresh, me, names: names(n), rules, sub: no, away: no, cpu: no, hidden: no, watching: false, stream() {}, peek: null, peekIn: null, feet: null };
  if (root === host.board) host.status.innerHTML = `<div class="status-sub">${g.info?.(st) ?? ''}</div>`;
  g.render(root, st, o);
  flushMicro();
  return o;
}
// CPU どうしで1局。手が届いて描いた直後に look(前の局面, 今の局面, 手) を呼ぶ。待ちは main.js の scheduleCpu・scheduleReferee と同じ
function play(id, { n = 4, rules: over = {}, k = 0, max = 900, me = 0 }, look) {
  const g = GAMES[id];
  const rules = { ...Object.fromEntries((g.settings ?? []).map((s) => [s.key, s.def])), ...over };
  if (!g.multi) n = g.seatCount?.(rules) ?? 2;
  else n = g.seats?.(rules) ?? n;
  seed(500 + k);
  let st = g.multi ? g.init(n, 70 + k, { rules, prev: null }) : g.init({ rules, seed: 70 + k });
  const host = mount();
  const op = { n, rules, me };
  draw(g, st, host, op);
  const at = new Map();
  let ref = null;
  for (let i = 0; i < max && !g.result(st); i++) {
    const ev = [];
    const r = g.referee?.(st);
    if (r) { if (ref?.key !== r.key) ref = { key: r.key, at: clock.p + r.ms }; ev.push({ at: ref.at, m: () => ({ ...r.move, p: -1 }) }); }
    const who = g.multi ? names(n).map((_, p) => p).filter((p) => g.canAct(st, p)) : [g.turn(st)];
    for (const p of g.multi && (g.realtime || g.concurrent?.(st)) ? who : who.slice(0, 1)) {
      if (!g.realtime || !at.has(p)) at.set(p, clock.p + (g.cpuDelay?.(st, p) ?? 600));
      ev.push({ at: at.get(p), m: () => { at.delete(p); const m = g.cpu(st, p, rules); return m === null || m === undefined ? null : g.multi ? { ...m, p } : m; } });
    }
    for (const p of [...at.keys()]) if (!who.includes(p)) at.delete(p);
    const e = ev.sort((a, b) => a.at - b.at)[0];
    if (!e) break;
    advance(Math.max(0, e.at - clock.p));
    const m = e.m();
    const nx = m === null ? null : g.apply(st, m);
    if (!nx) { advance(30); continue; }
    const was = st;
    st = nx;
    draw(g, st, host, { ...op, fresh: true });
    look?.(was, st, m, host, op, g);
  }
  return { st, host, op, g, res: g.result(st) };
}
const $$ = (host, sel) => host.board.querySelectorAll(sel);
const has = (host, sel) => !!host.board.querySelector(sel);
const texts = (host, sel) => $$(host, sel).map((e) => e.textContent);
const hold = (host) => Number(host.board.querySelector('[data-end-hold]')?.dataset.endHold ?? 0);
const shownText = (host, sel) => $$(host, sel).filter((e) => e.style.visibility !== 'hidden').map((e) => e.textContent).join();
const again = (x) => draw(x.g, x.st, x.host, x.op);

/* 決着の手で判子を待たせる長さ（ms） */
function holdOf(name, id, opt, lo, hi, want = () => true) {
  let hit = 0;
  for (let k = 0; k < 8 && !hit; k++) {
    const x = play(id, { ...opt, k });
    if (!x.res || !want(x)) continue;
    hit++;
    const h = hold(x.host);
    ok(name, h >= lo && h <= hi, `${h}ms`);
    advance(6000);
    again(x);
    ok(name + '（描き直しでは待たせない）', hold(x.host) === 0);
  }
  need(name, hit);
}

const T = {
  // 相手の駒が成った直後に自分の駒を選んでも、裏返りをくり返さない
  shogi() {
    for (const players of [3, 4]) {
      const g = GAMES.shogi;
      const rules = { ...Object.fromEntries(g.settings.map((s) => [s.key, s.def])), players, cpu: 'weak' };
      let hit = 0;
      for (let k = 0; k < 12 && !hit; k++) {
        seed(100 + k);
        let st = g.init({ rules, seed: 7 + k });
        for (let i = 0; i < 160 && !g.result(st) && !hit; i++) {
          st = g.apply(st, g.cpu(st, g.turn(st), rules));
          if (!/成$/.test(st.last?.note ?? '') || g.result(st)) continue;
          const host = mount();
          draw(g, st, host, { n: players, rules, me: g.turn(st), fresh: true });
          if (!has(host, '.promo-flip')) continue;
          advance(3000);
          const own = $$(host, '.sg3-hit').filter((e) => !e.dataset.drop)[0];
          if (!own) continue;
          own.click();
          hit++;
          ok(`${players}人将棋: 駒を選んでも裏返りをくり返さない`, !has(host, '.promo-flip'));
        }
      }
      need(`${players}人将棋: 成った直後`, hit);
    }
  },
  seri() {
    let pop = 0, old = 0;
    const x = play('seri', { n: 3 }, (a, b, m, host) => { if (has(host, '.sr-last.pop')) { if (b.last === a.last) old++; else pop++; } });
    ok('せりあい: 前の回の結果の箱は、出た手だけふくらむ', pop > 5 && !old, `${pop}・${old}`);
    ok('せりあい: 最後の回は開き終わるまで判子を待たせる', hold(x.host) >= 1900 && hold(x.host) <= 2400, hold(x.host));
    ok('せりあい: 開き終わるまで勝った人の色を付けない', !has(x.host, '.cc-opp.won'));
    advance(3000);
    ok('せりあい: 開き終わったら勝った人の色が付く', has(x.host, '.cc-opp.won'));
  },
  doubt() {
    let pop = 0, old = 0;
    play('doubt', { max: 200 }, (a, b, m, host) => { if (has(host, '.db-cards.pop')) { if (a.phase === 'doubt') old++; else pop++; } });
    ok('ダウト: 伏せた札は、出た手だけふくらむ', pop > 5 && !old, `${pop}・${old}`);
  },
  blackjack() {
    let pop = 0, old = 0;
    const was = new Set();
    play('blackjack', { max: 160 }, (a, b, m, host) => {
      for (const e of $$(host, '.bj-player .pop')) { const k = e.dataset.fly; if (was.has(k)) old++; else pop++; was.add(k); }
    });
    ok('ブラックジャック: 引いた札は1度だけふくらむ', pop > 5 && !old, `${pop}・${old}`);
  },
  amida() {
    let pop = 0, old = 0;
    play('amida', { max: 200 }, (a, b, m, host) => { if (has(host, '.am-h.pop')) { if (a.lines.length === b.lines.length && a.round === b.round) old++; else pop++; } });
    ok('あみだくじ陣取り: 横線は、引いた手だけふくらむ', pop > 3 && !old, `${pop}・${old}`);
  },
  bingo() {
    let ball = 0, old = 0, cell = 0, cellOld = 0;
    const was = new Set();
    play('bingo', { max: 400 }, (a, b, m, host) => {
      if (has(host, '.bg-ball.pop')) { if (a.k === b.k) old++; else ball++; }
      for (const e of $$(host, '.bg-cell.pop')) { if (was.has(e.textContent)) cellOld++; else cell++; was.add(e.textContent); }
    });
    ok('ビンゴ: 玉は出た手だけふくらむ', ball > 5 && !old, `${ball}・${old}`);
    ok('ビンゴ: 開けたマスは1度だけふくらむ', cell > 1 && !cellOld, `${cell}・${cellOld}`);
  },
  acchi() {
    let tag = 0, tagOld = 0, hoi = 0, first = 0, swing = 0;
    for (let k = 0; k < 4; k++) {
      let near = new Set();
      const x = play('acchi', { n: 4, k }, (a, b, m, host, op, g) => {
        const now = new Set(b.scores.flatMap((v, p) => (v === 2 ? [p] : [])));
        if ($$(host, '.reach-tag.new').length) { if (now.size > near.size) tag++; else tagOld++; }
        if (b.last !== a.last && b.last?.kind === 'hoi' && !g.result(b)) {
          hoi++;
          const pts = () => texts(host, '.ys-left').map((t) => parseInt(t, 10));
          const want = b.scores.slice(op.me).concat(b.scores.slice(0, op.me));
          if (b.last.hits.length) {
            first++;
            ok('ホイ: 「ホイ！」の前に点を増やさない', pts().join() === a.scores.join(), pts().join());
          }
          advance(800);
          draw(g, b, host, op); // 途中の描き直し
          const f = host.board.querySelector('.acm-finger.swing');
          if (f) { swing++; ok('ホイ: 指の振りは描き直しても続きから', parseInt(f.style.animationDelay, 10) <= -80, f.style.animationDelay); }
          ok('ホイ: 帯も描き直しても続きから', parseInt(host.board.querySelector('.ys-last').style.animationDelay, 10) <= -80);
          advance(1500);
          ok('ホイ: 見せ終わったら今の点', pts().join() === want.join(), pts().join());
          if (!near.size && now.size) { const n = $$(host, '.reach-tag.new').length; if (n) tag++; }
        }
        near = now;
      });
      ok('ホイ: 最後の手は当たりの輪が出るまで判子を待たせる', hold(x.host) === 1600, hold(x.host));
      ok('ホイ: 最後の手で「勝ち」の札を先に出さない', shownText(x.host, '.cc-tag') === '', shownText(x.host, '.cc-tag'));
      advance(3000);
      ok('ホイ: 最後の手も見せ終わったら「勝ち」の札が出る', shownText(x.host, '.cc-tag').includes('勝ち'));
      ok('ホイ: 決着したら「あと1点」を消す', !has(x.host, '.reach-tag'));
    }
    ok('ホイ: 「あと1点」は付いたときだけ落ちる', tag > 0 && !tagOld, `${tag}・${tagOld}`);
    need('ホイ', Math.min(hoi, first, swing), 3);
  },
  yubisuma() {
    let hit = 0, out = 0;
    for (let k = 0; k < 4; k++) {
      const x = play('yubisuma', { n: 3, k }, (a, b, m, host, op, g) => {
        if (b.last === a.last || !b.last.hit || !b.last.total || g.result(b)) return; // 0本のときは数える指が無く、すぐ決まる
        hit++;
        const p = b.last.parent;
        const left = () => texts(host, '.ys-left')[p];
        ok('指スマ: 数え終わる前に「残り◯手」を変えない', left() === `残り ${b.last.hands[p]}手`, left());
        ok('指スマ: 数え終わる前に抜けた形にしない', !b.last.out || (out++, !$$(host, '.ys-player')[p].classList.contains('out')));
        advance(4500);
        ok('指スマ: 数え終わったら今の数', left() === (b.last.out ? '抜けた' : `残り ${b.hands[p]}手`), left());
      });
      const n = $$(x.host, '.ysm-t').filter((e) => e.textContent === '👍').length;
      ok('指スマ: 最後の手は手が下りるまで判子を待たせる', hold(x.host) === (n ? 450 + Math.min(3200, Math.max(700, n * 340)) : 0) + 600, hold(x.host));
      ok('指スマ: 最後の手で順位を先に出さない', !n || !shownText(x.host, '.cc-tag').includes('位'));
      advance(300 + (n ? 450 + Math.min(3200, Math.max(700, n * 340)) : 0));
      again(x);
      const d = x.host.board.querySelector('.ysm-t.ysm-down');
      ok('指スマ: 下りる手は描き直しても続きから', !d || parseInt(d.style.animationDelay, 10) <= -150, d?.style.animationDelay);
      ok('指スマ: 数え終わったら順位が出る', shownText(x.host, '.cc-tag').includes('1位'));
    }
    need('指スマ', Math.min(hit, out), 2);
  },
  kaidan() {
    let up = 0, tag = 0, tagOld = 0;
    for (let k = 0; k < 4; k++) {
      let had = new Set();
      const tagsOf = (host) => $$(host, '.kd-name').flatMap((e, p) => (e.querySelector('.reach-tag') ? [p] : []));
      const x = play('kaidan', { n: 4, k }, (a, b, m, host, op, g) => {
        for (const [p, e] of $$(host, '.kd-name').entries()) if (e.querySelector('.reach-tag.new')) { if (had.has(p)) tagOld++; else tag++; }
        if (b.last !== a.last && b.last.win !== null && !g.result(b)) {
          up++;
          ok('階段: 上る前に段の数を進めない', texts(host, '.kd-num').join() === b.last.from.map((v) => `${v}/${texts(host, '.kd-num')[0].split('/')[1]}`).join(), texts(host, '.kd-num').join());
          advance(2300);
          for (const [p, e] of $$(host, '.kd-name').entries()) if (e.querySelector('.reach-tag.new') && !had.has(p)) tag++;
          ok('階段: 上り終わったら今の段', texts(host, '.kd-num').map((t) => parseInt(t, 10)).join() === b.pos.join());
        }
        had = new Set(tagsOf(host));
      });
      const len = x.st.last.win === 'g' ? 3 : 6;
      ok('階段: 最後の手はコマが着くまで判子を待たせる', hold(x.host) === 500 + len * 260, hold(x.host));
      ok('階段: 最後の手で順位を先に出さない', !shownText(x.host, '.cc-tag').includes('位'));
      advance(2300);
      ok('階段: コマが着いたら順位が出る', shownText(x.host, '.cc-tag').includes('1位'));
    }
    ok('階段: 「あと1勝」は付いたときだけ落ちる', tag > 0 && !tagOld, `${tag}・${tagOld}`);
    need('階段', up, 5);
  },
  sensou() {
    let x;
    for (let k = 0; k < 10 && (!x?.res || x.res.draw); k++) x = play('sensou', { n: 3, k });
    ok('戦争: 最後の手は手がはじけるまで判子を待たせる', x.res && !x.res.draw && hold(x.host) >= 700 && hold(x.host) <= 1050, hold(x.host));
    ok('戦争: 触れる前に順位を出さない', !shownText(x.host, '.cc-tag').includes('位'));
    advance(1200);
    ok('戦争: 指が立ったら順位が出る', shownText(x.host, '.cc-tag').includes('1位'));
  },
  poker() {
    let mid = 0;
    const x = play('poker', { n: 4, rules: { end: 'hands' }, max: 1500 }, (a, b, m, host, op, g) => {
      if (b.h.phase !== 'end' || a.h.phase === 'end' || b.h.result.kind !== 'show' || g.result(b)) return;
      mid++;
      const t = $$(host, '.cc-tag.rank, .cc-tag.prev');
      ok('ポーカー: 札が返り終わるまで勝ちと役の字を待たせる', t.length > 1 && t.every((e) => e.classList.contains('pk-wait') && parseInt(e.style.getPropertyValue('--d'), 10) >= 800), t.map((e) => e.outerHTML).join());
      const n0 = texts(host, '.cc-opp-count');
      const w = b.h.result.got;
      advance(1500);
      const n1 = texts(host, '.cc-opp-count');
      for (let p = 1; p < op.n; p++) ok('ポーカー: 勝った人の数も札が返ってから', (n0[p - 1] !== n1[p - 1]) === !!w[p], `${n0} → ${n1}`);
    });
    need('ポーカー: 途中の見せ合い', mid, 1);
    if (x.res && x.st.h.result.kind === 'show') {
      ok('ポーカー: 最後の見せ合いは札が返るまで判子を待たせる', hold(x.host) >= 1000 && hold(x.host) <= 1500, hold(x.host));
      ok('ポーカー: 札が返るまで優勝の色を付けない', !has(x.host, '.cc-opp.won'));
    }
  },
  holds() {
    holdOf('シーソー: 落ちた最後の手', 'seesaw', { n: 3 }, 1100, 1100, (x) => has(x.host, '.ss-svg.fall'));
    holdOf('多数決の陣地: 最後の数比べ', 'tasuu', { rules: { cpu: 'weak' } }, 1660, 1660);
    holdOf('海賊のたる: 最後の当たり', 'taru', { n: 3 }, 700, 700);
    holdOf('ペンギンの氷割り: 落ちた手', 'koori', { n: 3 }, 900, 900);
    holdOf('ためてビーム: 最後のビーム', 'tamebeam', { n: 3 }, 1000, 2200, (x) => x.st.last.ev.length > 0);
  },
  kaisen() {
    // サルボの最後の回は、最後の弾が着くまで
    let hit = 0;
    for (let k = 0; k < 12 && !hit; k++) {
      const x = play('kaisen', { k, rules: { salvo: 'on', cpu: 'strong' } });
      const n = $$(x.host, '.ks-cell.impact').length;
      if (!x.res || n < 2) continue;
      hit++;
      ok('海戦: 最後の弾が着くまで判子を待たせる', n > 0 && hold(x.host) === (n - 1) * 140 + 870, `${n}発 ${hold(x.host)}`);
    }
    need('海戦', hit);
  },
  // 決着の数え上げの間、状態の欄の数を待たせる長さが、盤の数え上げの終わり（判子の 0.2秒前）と同じ
  count() {
    for (const id of ['akari', 'kousen']) {
      const x = play(id, { rules: { cpu: 'weak' } });
      const w = x.host.status.querySelectorAll('[data-roll]').map((e) => Number(e.dataset.rollWait));
      ok(`${GAMES[id].name}: 数え終わるまで状態の欄の数を待たせる`, x.res && w.length > 1 && w.every((v) => v > 500 && Math.abs(v + 200 - hold(x.host)) <= 1), `${w} ${hold(x.host)}`);
    }
  },
  // 「さっきの手」（1手前の盤を描いてから、同じ手をもう一度）で、まく動き・傾く動きがまた出る
  replay() {
    let sow = 0, tip = 0;
    play('mancala', { max: 6, rules: { cpu: 'weak' } }, (a, b, m, host, op, g) => {
      if (g.result(b) || !b.last?.sown?.length) return;
      advance(4000);
      draw(g, a, host, op);
      draw(g, b, host, { ...op, fresh: true });
      sow++;
      const from = host.board.querySelector(`[data-pit="${b.last.sown[0]}"]`);
      ok('マンカラ: 「さっきの手」でもう一度まく', !from.classList.contains('sown'));
    });
    play('katamuki', { max: 30, rules: { cpu: 'weak' } }, (a, b, m, host, op, g) => {
      if (g.result(b) || b.last?.d === undefined) return;
      if (!tip) ok('傾ける盤: 届いた手で傾く', has(host, '.ktm-grid.tip'));
      draw(g, a, host, op);
      draw(g, b, host, { ...op, fresh: true });
      tip++;
      ok('傾ける盤: 「さっきの手」でもう一度傾く', has(host, '.ktm-grid.tip'));
    });
    need('マンカラ', sow); need('傾ける盤', tip);
  },
  // 砂山崩し: ほかの人が倒した手は、流し直しが終わるまで文と札を出さない
  sunayama() {
    let hit = 0;
    for (let k = 0; k < 8 && !hit; k++) {
      const x = play('sunayama', { n: 3, k, me: -1, rules: { score: true } });
      if (!x.res) continue;
      hit++;
      const all = () => x.host.board.textContent;
      ok('砂山崩し: 流し直しの間は「倒した」を出さない', !all().includes('倒した') && !has(x.host, '.cc-opp.won'), all().slice(0, 120));
      advance(2500);
      ok('砂山崩し: 流し直しが終わったら「倒した」と勝った人の色が出る', all().includes('棒を倒した！') && has(x.host, '.cc-opp.won'), all().slice(0, 120));
    }
    // 流し直しの途中で、作り直した局面で描き直されても（人の出入り・色の組）、文と札が消えたままにならない（2026-12-26 の読み返し）
    let again = 0;
    for (let k = 0; k < 8 && !again; k++) {
      const x = play('sunayama', { n: 3, k, me: -1, rules: { score: true } });
      if (!x.res) continue;
      again++;
      advance(150);
      draw(x.g, structuredClone(x.st), x.host, x.op);
      advance(6000);
      ok('砂山崩し: 流し直しの途中で描き直されても「倒した」が出る', x.host.board.textContent.includes('棒を倒した！') && has(x.host, '.cc-opp.won'), x.host.board.textContent.slice(0, 120));
    }
    need('砂山崩し', hit); need('砂山崩し（描き直し）', again);
  },
  // 点と線: 点が飛んでいる間に薄い線の仮の盤（画面に付いていない）を描いても、点の数が変わらない
  dots() {
    let hit = 0;
    const g = GAMES.dots;
    clock.rafOn = true;
    for (let k = 0; k < 20 && !hit; k++) play('dots', { k, rules: { gold: true, cpu: 'weak' } }, (a, b, m, host, op) => {
      if (hit || g.result(b) || g.turn(a) !== g.turn(b)) return;
      const num = () => host.status.querySelectorAll('b.pl').map((e) => e.textContent).join();
      const before = num();
      const sc = (s) => { const d = document.createElement('div'); d.innerHTML = g.info(s); return d.querySelectorAll('b.pl').map((e) => e.textContent).join(); };
      if (before === sc(b)) return; // 飛んでいる間（着くまで前の数）だけ見る
      const list = [];
      for (let i = 0; i < 200; i++) { let nx = null; try { nx = g.apply(b, i); } catch { nx = null; } if (nx && sc(nx) !== sc(b)) list.push(nx); }
      if (!list.length) return;
      hit++;
      draw(g, list[0], host, { ...op, root: document.createElement('div') });
      ok('点と線: 薄い線を出しても、飛んでいる間の点が変わらない', num() === before, `${before} → ${num()}`);
      for (let t = 0; t < 3000; t += 50) advance(50); // 描き替え（rAF）は advance の区切りで進む
      ok('点と線: 着いたあとの点が正しい', num() === sc(b), `${num()} ${sc(b)}`);
    });
    clock.rafOn = false;
    need('点と線', hit);
  },
  // 名前の札が赤と白へ分かれるのは、顔合わせの幕が消えてから
  team() {
    const host = mount();
    const fx = document.createElement('div');
    fx.className = 'vs-fx';
    document.body.append(fx);
    clock.rafOn = true;
    teamIntro(host.board, 'n-test', { me: 0, names: names(4) }, 4, (p) => p % 2, 2);
    advance(1500);
    ok('チーム分け: 顔合わせの幕の裏で始めない', !document.querySelector('.team-intro'));
    fx.remove();
    advance(200);
    ok('チーム分け: 幕が消えたら始まる', !!document.querySelector('.team-intro'));
    advance(500);
    ok('チーム分け: チームの側へ分かれる', document.querySelectorAll('.team-chip').every((e) => e.dataset.team));
    const x = play('tamebeam', { n: 4, rules: { team: true }, max: 8 });
    ok('ためてビーム: 1回目の結果が届いたら名前の札を消す', !!x.st.last && !document.querySelector('.team-intro'));
    clock.rafOn = false;
  },
  // main.js: 「さっきの手」の縁取りで比べる物・決め手のスローの間の結果の文
  main() {
    const src = fs.readFileSync(new URL('../../app/js/main.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const fn = (name) => { const a = src.indexOf(`function ${name}(`); return src.slice(a, src.indexOf('\n}\n', a) + 2); };
    const cellsOf = Function(`${fn('cellsOf')}; return cellsOf;`)();
    const marks = (id, max) => { // 手が届くたびに比べる物の数を見る（線の絵は、ある手と無い手がある）
      let n = 0, wrong = 0;
      play(id, { rules: { cpu: 'weak' }, max }, (was, now, m, host) => { n++; if (cellsOf(host.board).length !== now.k ** 2) wrong++; });
      return n > 5 && !wrong;
    };
    ok('さっきの手: 傾ける盤はマスだけを比べる', marks('katamuki', 40));
    ok('さっきの手: 光線の鏡はマスだけを比べる', marks('kousen', 12));
    const k3 = play('mancala', { rules: { cpu: 'weak' }, max: 14 });
    ok('さっきの手: マンカラは穴を比べる', cellsOf(k3.host.board).length === k3.st.pits.length);

    const host = mount();
    host.status.innerHTML = '<div class="turn-band"></div><div class="status-main">赤の勝ち！</div><div class="tally">2勝</div><div class="streak">2連勝中</div><div class="judge-bar">赤 勝ちそう</div><div class="trail"></div>';
    host.dock = document.createElement('div'); // 下に留めた段（もう一回）
    const run = Function('el', 'resultKey', `let endText = null, endCallMs = 0; ${fn('holdEndText')} ${fn('showEndText')} return { holdEndText, showEndText };`)((id) => host[id], () => 'k');
    const hid = () => [...host.status.children, host.dock].filter((e) => e.style.visibility === 'hidden').length;
    run.holdEndText(host.status, {}, 1250);
    ok('決め手のスロー: 結果の文・形勢の帯・下の段も隠す', hid() === 7 && /holdEndText\(status, res, \(hold \|\| endHold\) \+ callMs\)/.test(src), hid());
    advance(400);
    run.showEndText();
    ok('決め手のスロー: 飛ばしたら文をすぐ出す', hid() === 0 && /showEndText\(\);/.test(fn('slowSkip')), hid());
    run.holdEndText(host.status, {}, 0);
    ok('決め手のスロー: 飛ばしたあとの描き直しで隠し直さない', hid() === 0, hid());
    run.holdEndText(host.status, {}, 1250);
    advance(1200);
    const before = hid();
    advance(100);
    ok('決め手のスロー: 飛ばさなければ、判子のころに全部出る', before === 7 && hid() === 0, [before, hid()]);
  },
};
for (const [k, f] of Object.entries(T)) {
  if (only && only !== k) continue;
  const t0 = process.hrtime.bigint();
  try { f(); } catch (e) { ok(`${k}: 途中で落ちない`, false, String(e.stack).split('\n').slice(0, 3).join(' ')); }
  if (process.env.TIME) console.log(k, Number(process.hrtime.bigint() - t0) / 1e6 | 0, 'ms');
}
ok('描いたあとの予約でエラーが出ない', !errors.length, String(errors[0]?.stack ?? '').split('\n').slice(0, 3).join(' '));

// 続けて読まれる確かめのために、偽物を元へ戻す
for (const k of Object.getOwnPropertyNames(globalThis)) if (!(k in saved)) delete globalThis[k];
for (const [k, d] of Object.entries(saved)) if (d.configurable) Object.defineProperty(globalThis, k, d);
Date.now = realNow; performance.now = realPerf; Math.random = realRandom;

if (process.env.SHOW) for (const n of seen) if (!bad.some((b) => b.name === n)) console.log('OK  ' + n);
for (const b of bad) console.log(`NG  ${b.name} — ${b.why}`);
if (bad.length) throw new Error(`見せ場と判子の順の確かめが ${bad.length} 件落ちた`);
console.log(`OK 見せ場より先に結果を出さない・動きをくり返さない（${seen.size}件）`);
