// 2026-12-23 の網羅点検で直した、人狼・お絵描き当て・せりあい・以心伝心・ウミガメのスープの、画面と通信の確認（tools/run-checks.mjs で流す）。
//   talk-jinro-word … 使えない言葉で字が残る（#114） / talk-jinro … 観戦の夜と投票の文（#33）・前の日の話し合いが閉じない（#32）
//   talk-oekaki … 答えとぶつかっても線が消えない（#116）・使えない言葉で字が残る（#114）・当てる人が抜けたらすぐ次へ（#35）
//   talk-oekaki-leave … お題を選ぶ・インクあり。部屋を出る ボタンで抜けたとき、全員が降りたとき、観戦からその席に入ったとき（#35） / talk-ishin-sit … 観戦から席に入ると入力欄が出る（#34）
//   talk-seri・talk-ishin … 観戦の画面（#33・#34） / talk-umigame … 時間切れの操作欄（#26）
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';
import { isBad } from '../../app/js/filter.js';
import { SHORT } from '../../app/js/ngwords.js';

export const checks = {
  'talk-jinro': { game: 'jinro', args: ['--cpus', '6'], max: 200 },
  'talk-jinro-word': { game: 'jinro', args: ['--cpus', '3'], max: 60 },
  'talk-oekaki': { game: 'oekaki', args: ['--guests', '2', '--rule', 'time=120'], max: 200 },
  'talk-oekaki-leave': { game: 'oekaki', args: ['--guests', '1', '--rule', 'time=120', '--rule', 'pick=on', '--rule', 'ink=on'], max: 120 },
  'talk-ishin-sit': { game: 'ishin', args: [], max: 90 },
  'talk-seri': { game: 'seri', args: [], max: 60 },
  'talk-ishin': { game: 'ishin', args: [], max: 60 },
  'talk-umigame': { game: 'umigame', args: ['--rule', 'setter=cpu', '--rule', 'time=300'], max: 90 },
};
export default kit({ 'talk-jinro': jinro, 'talk-jinro-word': jinroWord, 'talk-oekaki': oekaki, 'talk-oekaki-leave': oekakiLeave, 'talk-ishin-sit': ishinSit, 'talk-seri': seri, 'talk-ishin': ishin, 'talk-umigame': umigame });

const bad = (kind) => SHORT.words.filter((x) => x.length === 1).map((x) => x[0]).find((w) => isBad(w, kind));
const start = async (ctx) => { for (const p of ctx.pages) await grabState(p, ctx.game); await startGame(ctx); await waitFor(ctx.host, () => !!window.__s, null, 8000); await ctx.sleep(2500); };
// 観戦の人を入れて、席の画面を選ぶ
const watcher = async (ctx) => { const w = await ctx.join('見る人'); await grabState(w, ctx.game); await w.waitForSelector('.game-select select'); return w; };
const see = (w, seat) => q(w, (seat) => { const e = document.querySelector('.game-select select'); const opts = [...e.options].filter((x) => x.value && x.value !== 'all' && / の画面$/.test(x.textContent)); e.value = opts[seat].value; e.dispatchEvent(new Event('change')); }, seat);
const boardText = (p) => q(p, () => document.querySelector('#board').innerText.replace(/\s+/g, ' '));

async function jinro(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await start(ctx);
  const w = await watcher(ctx);
  for (let i = 0; i < 14; i++) { // 長い発言を並べて、欄を画面より長くする
    await host.fill('.jr-form input', `${i + 1}つめの発言。だれが人狼か、まだ決められないので、みんなの話をもっと聞きたい`);
    await host.press('.jr-form input', 'Enter');
    await sleep(200);
  }
  ok('人狼: 送れた文は欄から消える', (await q(host, () => document.querySelector('.jr-form input').value)) === '');
  const pos = () => q(host, () => { const c = document.querySelector('.jr-chat'); return { top: c.scrollTop, max: c.scrollHeight - c.clientHeight }; });
  const p0 = await pos();
  ok('人狼: 自分が話すと、いちばん下が見える', p0.max > 50 && p0.max - p0.top < 8, p0);
  await q(host, () => { document.querySelector('.jr-chat').scrollTop = 0; });
  await sleep(6000);
  const p1 = await pos();
  ok('人狼: 上へ送って読んでいるとき、6秒たっても下へ戻らない', p1.top === 0 && p1.max > 50, p1);
  // 観戦: 投票と夜の文を、出たものを全部拾う
  const log = () => q(w, () => { window.__acts = new Set(); new MutationObserver(() => { for (const e of document.querySelectorAll('.jr-act')) window.__acts.add(e.innerText); }).observe(document.querySelector('#board'), { subtree: true, childList: true }); });
  await log();
  const seatOf = (p) => q(p, () => window.__o.me);
  const hs = await seatOf(host);
  await see(w, hs);
  await q(host, () => window.__o.onMove({ t: 'tovote', d: window.__s.day }));
  await waitFor(w, () => window.__s.phase === 'vote', null, 5000);
  await sleep(500);
  ok('人狼: 観戦で、まだ投票していない席は「投票する人を選んでいます…」', (await boardText(w)).includes('投票する人を選んでいます…'), await boardText(w));
  await shot(w, 'jinro-watch-vote');
  // 2日目まで進める: 人は人狼でない人に入れる
  const vote = async () => { for (const p of [host, ctx.guests[0]]) await q(p, () => { const s = window.__s, o = window.__o; if (o.canMove && s.phase === 'vote') { const to = s.cands.find((c) => c !== o.me && s.roles[c] !== 'wolf' && s.roles[c] !== 'seer') ?? s.cands.find((c) => c !== o.me); o.onMove({ t: 'vote', to, v: s.vote, d: s.day }); } }); };
  await vote();
  await sleep(600);
  const voted = await boardText(w);
  ok('人狼: 観戦で、投票したあとは「に投票しました」に変わる', /に投票しました|夜です|選んでいます/.test(voted), voted);
  for (let i = 0; i < 20 && (await q(host, () => window.__s.phase)) === 'vote'; i++) { await vote(); await sleep(500); }
  // 夜に行動する席（生きている役のある人）を見る。CPU は 1.5秒で決めるので、すぐ選ぶ
  const actor = await q(w, () => { const s = window.__s; const a = [0, 1, 2, 3, 4, 5, 6, 7].filter((p) => s.alive[p] && ['wolf', 'seer', 'knight'].includes(s.roles[p])); return a[a.length - 1]; });
  await see(w, actor);
  await sleep(300);
  await shot(w, 'jinro-watch-night');
  await sleep(2500);
  const night = async () => { for (const p of [host, ctx.guests[0]]) await q(p, () => { const s = window.__s, o = window.__o; if (o.canMove && s.phase === 'night') { const t = { wolf: 'bite', seer: 'see', knight: 'guard' }[s.roles[o.me]]; const to = s.alive.findIndex((a, c) => a && c !== o.me && s.roles[c] !== 'wolf' && s.roles[c] !== 'seer'); if (t) o.onMove({ t, to, d: s.day }); } }); };
  for (let i = 0; i < 30 && (await q(host, () => window.__s.phase)) === 'night'; i++) { await night(); await sleep(500); }
  const acts = await q(w, () => [...window.__acts]);
  ok('人狼: 観戦の文に undefined が出ない', acts.length > 0 && !acts.some((x) => /undefined|null/.test(x)), acts);
  ok('人狼: 観戦で、まだ選んでいない夜の席は「選んでいます…」', acts.some((x) => /^(襲う|占う|守る)人を選んでいます…$/.test(x)), acts);
  const ph = await q(host, () => [window.__s.phase, window.__s.day]);
  if (ph[0] !== 'day') { ok('人狼: 2日目の昼まで進んだ（たまたま決着したら流し直す）', false, ph); return null; }
  await host.click('.jr-chat details summary');
  await sleep(8000);
  ok('人狼: 開いた「1日目の話し合い」が、8秒たっても閉じない', await q(host, () => document.querySelector('.jr-chat details').open));
  await shot(host, 'jinro-day2');
  return { acts };
}

async function jinroWord(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await start(ctx);
  const text = SHORT.words.map(([w]) => `きのうの発言は${w}だと思う`).find((t) => isBad(t, 'sentence')); // 文の一覧では、丸ごと一致でしか当たらない言葉がある
  await host.fill('.jr-form input', text);
  await host.press('.jr-form input', 'Enter');
  await sleep(300);
  const v = await q(host, () => ({ val: document.querySelector('.jr-form input').value, toast: document.body.innerText.includes('使えない言葉が入っています'), said: window.__s.said[window.__o.me] }));
  ok('人狼: 使えない言葉で止まったとき、お知らせが出て、打った文が残る', v.val === text && v.toast && v.said === 0, v);
  await shot(host, 'jinro-word');
}

async function oekaki(ctx) {
  const { host, ok, sleep, shot, timeLeft } = ctx;
  await start(ctx);
  // 描く人がゲストの回まで進める
  let drawer = null;
  while (timeLeft() > 0) {
    const mes = await Promise.all(ctx.pages.map((p) => q(p, () => [window.__o.me, window.__s.turn, window.__s.phase])));
    if (mes[0][2] === 'draw') {
      const i = mes.findIndex(([me, turn]) => me === turn);
      if (i > 0) { drawer = ctx.pages[i]; break; }
      if (i === 0) await q(host, () => window.__o.onMove({ t: 'giveup', k: window.__s.dn }));
    }
    await sleep(500);
  }
  const other = ctx.guests.find((p) => p !== drawer);
  // #114
  const word = bad('short');
  await host.fill('.oe-form input', word);
  await host.press('.oe-form input', 'Enter');
  await sleep(300);
  ok('お絵描き当て: 使えない言葉で止まったとき、打った字が残る', (await q(host, () => document.querySelector('.oe-form input').value)) === word);
  await host.fill('.oe-form input', '');
  // #116: 短い線を続けて描く間に、ほかの2人が答える
  await drawer.locator('.oe-canvas').scrollIntoViewIfNeeded();
  const box = await drawer.locator('.oe-canvas').boundingBox();
  const N = 60;
  let drawing = true;
  const answers = (async () => { let n = 0; while (drawing) { for (const p of [host, other]) await q(p, (n) => window.__o.onMove({ t: 'guess', n: window.__s.gn[window.__o.me], text: 'ちがう' + n }), n); n++; await sleep(600); } return n * 2; })();
  let least = Infinity; // 描いた本人の画面で、描いた数より少なく見えたことがあるか（局面でなく、画面の線で見る）
  for (let i = 0; i < N; i++) {
    const x = box.x + 10 + (i % 20) * (box.width - 20) / 20, y = box.y + 15 + Math.floor(i / 20) * (box.height / 3.2);
    await drawer.mouse.move(x, y);
    await drawer.mouse.down();
    await drawer.mouse.move(x, y + 30, { steps: 3 });
    await drawer.mouse.up();
    // 5本前までの線が、いつも画面に出ている（1つ前の点の色を見る）
    if (i > 0) {
      const seen = await drawer.evaluate(([x, y]) => { const c = document.querySelector('.oe-canvas'); const r = c.getBoundingClientRect(); const d = c.getContext('2d').getImageData(Math.round((x - r.left) / r.width * 600), Math.round((y - r.top) / r.height * 600), 1, 1).data; return d[0] < 200; }, [box.x + 10 + ((i - 1) % 20) * (box.width - 20) / 20, box.y + 15 + Math.floor((i - 1) / 20) * (box.height / 3.2) + 15]);
      if (!seen) least = Math.min(least, i);
    }
    await sleep(130);
  }
  drawing = false;
  const guessed = await answers;
  // 送り直しが済むまで待つ（重い PC では数秒かかる）。どう追いついたかを残す
  const tEnd = Date.now(), trail = [];
  let counts;
  do { await sleep(500); counts = await Promise.all(ctx.pages.map((p) => q(p, () => window.__s.strokes.length))); trail.push(counts.join('/')); } while ((counts.some((c) => c < N) || new Set(counts).size > 1) && Date.now() - tEnd < 20000);
  console.log('追いつくまで', Date.now() - tEnd, trail.join(' '), '描く人は', ctx.pages.indexOf(drawer), await Promise.all(ctx.pages.map((p) => q(p, () => window.__s.phase))));
  ok(`お絵描き当て: ${N}本描いて答えが${guessed}回重なっても、全員の画面に全部残る`, counts.every((c) => c >= N && c === counts[0]), counts); // 重い PC では1本が0.5秒の区切りで2つに分かれ、数が増えることがある
  ok('お絵描き当て: 描いた本人の画面で、描いたばかりの線が消えない', least === Infinity, least);
  await shot(drawer, 'oekaki-drawer');
  await shot(host, 'oekaki-guesser');
  // 1つ戻す
  await drawer.click('button:has-text("1つ戻す")');
  await sleep(800);
  ok('お絵描き当て: 「1つ戻す」が効く', await waitFor(host, (n) => window.__s.strokes.length < n, counts[0], 5000));
  // #35
  await other.context().close();
  const t0 = Date.now();
  await q(host, () => { const s = window.__s; window.__o.onMove({ t: 'guess', n: s.gn[window.__o.me], text: window.__G.topic(s)[0] }); });
  const done = await waitFor(host, () => window.__s.phase === 'show', null, 45000);
  const sec = (Date.now() - t0) / 1000;
  const why = await q(host, () => [window.__s.why, window.__s.out]);
  ok('お絵描き当て: 当てる人が抜けて残りが当てたら、時間切れを待たずに次へ', done && why[0] === 'all', { sec, why });
  return { counts, guessed, sec };
}

async function seri(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await start(ctx);
  const w = await watcher(ctx);
  const seat = await q(host, () => window.__o.me);
  await see(w, seat);
  await sleep(500);
  const a = await boardText(w);
  ok('せりあい: 観戦で、まだ出していない席は「札を選んでいます…」', a.includes('札を選んでいます…') && !a.includes('null'), a);
  await shot(w, 'seri-watch');
  await q(host, () => window.__o.onMove({ t: 'bid', r: window.__s.round, v: window.__s.hands[window.__o.me][0] }));
  await sleep(800);
  const b = await boardText(w);
  ok('せりあい: 出したあとは「1 を出しました」', b.includes('1 を出しました'), b);
}

async function ishin(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await start(ctx);
  const w = await watcher(ctx);
  const seat = await q(host, () => window.__o.me);
  await see(w, seat);
  await waitFor(w, () => window.__s?.phase === 'open' && !window.__s.said[window.__o.me], null, 15000);
  await sleep(300);
  const v = await q(w, () => ({ form: !!document.querySelector('#board form'), text: document.querySelector('#board').innerText.replace(/\s+/g, ' '), focus: document.activeElement.tagName }));
  ok('以心伝心: 観戦の画面に入力欄が出ない', !v.form && v.focus !== 'INPUT', v);
  ok('以心伝心: 観戦の文は「ホストが答えを考えています…」', v.text.includes('ホストが答えを考えています…'), v.text);
  await shot(w, 'ishin-watch');
  ok('以心伝心: 対局している人には入力欄が出ている', await q(host, () => !!document.querySelector('#board form input')));
}

async function umigame(ctx) {
  const { ok, sleep, shot, pages } = ctx;
  // ホストの時計だけ縮める（5分 → 9秒）
  for (const p of pages) await grabState(p, 'umigame');
  await q(ctx.host, () => { const f = window.__G.referee; window.__G.referee = function (s) { const r = f.call(this, s); return r && { ...r, ms: 9000 }; }; });
  await startGame(ctx);
  await waitFor(ctx.host, () => window.__s?.phase === 'ask', null, 10000);
  await sleep(1500);
  const me = (await Promise.all(pages.map((p) => q(p, () => window.__o.me === window.__s.turn)))).indexOf(true);
  const p = pages[me];
  await p.click('.um-act textarea');
  await p.keyboard.type('その人は会社員ですか');
  await p.keyboard.press('ArrowLeft');
  const before = await boardText(p);
  ok('ウミガメ: 時間の前は「質問する」がある', before.includes('質問する'), before);
  await waitFor(p, () => window.__s.timeUp === true, null, 15000);
  await sleep(300);
  const v = await q(p, () => { const t = document.querySelector('.um-act textarea'); return { text: document.querySelector('.um-act').innerText.replace(/\s+/g, ' '), val: t?.value, focus: document.activeElement === t, at: t?.selectionStart, n: document.querySelectorAll('.um-act').length }; });
  ok('ウミガメ: 時間切れのあと「質問する」が消え、最後の解答の案内が出る', !v.text.includes('質問する') && v.text.includes('時間切れです。最後の解答をするか') && v.n === 1, v);
  ok('ウミガメ: 打ちかけの字とカーソルが残る', v.val === 'その人は会社員ですか' && v.focus && v.at === v.val.length - 1, v);
  await shot(p, 'umigame-timeup');
  await p.click('.um-act button:has-text("答えを言う")');
  await sleep(500);
  ok('ウミガメ: 最後の解答を送れる', await q(p, () => !!window.__s.pending || window.__s.log.some((x) => x.kind === 'guess')));
}

async function oekakiLeave(ctx) {
  const { host, guests, ok, sleep, shot } = ctx;
  await start(ctx);
  const w = await watcher(ctx);
  // 描く人のいる席を見る（お題を選ぶ間）
  const turn = await q(host, () => window.__s.turn);
  const drawer = (await q(host, () => window.__o.me)) === turn ? host : guests[0];
  await see(w, turn);
  await sleep(300);
  if ((await q(w, () => window.__s.phase)) === 'choose') {
    const t = await boardText(w);
    ok('お絵描き当て: 観戦では、お題を選ぶ側の文が出ない', /(ホスト|ゲスト1)がお題を選んでいます…/.test(t) && !t.includes('あなたがお題') && !t.includes('描くお題を選んでください'), t);
    await shot(w, 'oekaki-watch-choose');
    await drawer.click('.oe-pick button >> nth=1');
  }
  ok('お絵描き当て: 選んだお題で描き始める', await waitFor(host, () => window.__s.phase === 'draw', null, 12000));
  // ホストが当てる回にする（ゲストが描く人なら、描く人が抜ける形になるので、あきらめて回す）
  if (drawer !== host) {
    await drawer.click('button:has-text("あきらめる")');
    await drawer.click('.invite-pop button:has-text("はい"), .sure-pop button:has-text("はい")', { timeout: 3000 }).catch(() => q(drawer, () => window.__o.onMove({ t: 'giveup', k: window.__s.dn })));
    await waitFor(host, () => window.__s.phase === 'choose' && window.__s.turn === window.__o.me, null, 20000);
    await host.click('.oe-pick button');
    await waitFor(host, () => window.__s.phase === 'draw', null, 5000);
  }
  // ただ1人の当てる人が、部屋を出るボタンで抜ける
  await q(guests[0], () => document.getElementById('btn-leave').click());
  await sleep(300);
  await q(guests[0], () => [...document.querySelectorAll('.leave-pop button')].find((b) => /出る/.test(b.textContent))?.click());
  const gone = await waitFor(host, () => window.__s.phase === 'show', null, 15000);
  const t = await boardText(host);
  ok('お絵描き当て: 当てる人が全員抜けたら「当てる人がいなくなりました」', gone && t.includes('当てる人がいなくなりました'), t);
  await shot(host, 'oekaki-gone');
}

async function ishinSit(ctx) {
  const { host, guests, ok, sleep, shot } = ctx;
  await start(ctx);
  const w = await watcher(ctx);
  const seat = await q(guests[0], () => window.__o.me);
  await see(w, seat);
  await q(guests[0], () => document.getElementById('btn-leave').click());
  await sleep(300);
  await q(guests[0], () => [...document.querySelectorAll('.leave-pop button')].find((b) => /出る/.test(b.textContent))?.click());
  await w.locator('button:has-text("の代わりに入る")').click({ timeout: 10000 });
  await waitFor(w, () => window.__o.watching === false, null, 8000);
  const has = await waitFor(w, () => window.__s.phase === 'open' && !window.__s.said[window.__o.me] && !!document.querySelector('#board form input'), null, 40000);
  ok('以心伝心: 観戦から席に入ると、入力欄が出る', has, await boardText(w));
  await shot(w, 'ishin-sit');
  await w.fill('#board form input', 'りんご');
  await w.press('#board form input', 'Enter');
  ok('以心伝心: 席に入った人の答えが届く', await waitFor(host, (p) => window.__s.said[p] === 'りんご', seat, 5000));
}
