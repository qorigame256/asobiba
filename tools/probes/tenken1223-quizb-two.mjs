// 2026-12-23 の網羅点検の直しのうち、画面で見る部分の確認（node tools/run-checks.mjs tools/probes/tenken1223-quizb-two.mjs [名前]）。
//   観戦で「👀 見る画面」を選んだときの 旗揚げ、観戦の ことわざかるた・記憶リレー（この2本には欄が出ない）・リズムまねの点、かたち描きの「隠す」、輪投げの自分の「はずれ」、間違い探しの同時押し。
import { kit, q, waitFor, startGame, grabState } from '../probe-kit.mjs';

export const checks = {
  'flags-watch': { game: 'flags', args: ['--guests', '0'], max: 120 },
  'karuta-watch': { game: 'karuta', args: ['--guests', '0'], max: 120 },
  'rhythm-watch': { game: 'rhythm', args: ['--guests', '0'], max: 120 },
  'kioku-step': { game: 'kioku', args: ['--guests', '0', '--rule', 'step=2', '--rule', 'lives=3'], max: 120 },
  'katachi-hide': { game: 'katachi', args: ['--guests', '1'], max: 120 },
  'wanage-miss': { game: 'wanage', args: ['--guests', '0'], max: 120 },
  'machigai-same': { game: 'machigai', args: ['--guests', '1'], max: 120 },
};
export default kit({ 'flags-watch': flagsWatch, 'karuta-watch': karutaWatch, 'rhythm-watch': rhythmWatch, 'kioku-step': kiokuStep, 'katachi-hide': katachiHide, 'wanage-miss': wanageMiss, 'machigai-same': machigaiSame });

const boardText = (p) => q(p, () => document.querySelector('#board').textContent.replace(/\s+/g, ' '));
const phase = (p, ph, min = -1, ms = 25000) => waitFor(p, ([ph, min]) => window.__s?.phase === ph && (window.__s.q ?? window.__s.r ?? 0) >= min, [ph, min], ms);

// 対局に途中から観戦で入り、「👀 見る画面」でホストを選ぶ
async function watchHost(ctx, id, pick = true) {
  const { host, join, sleep, ok } = ctx;
  await grabState(host, id);
  await startGame(ctx);
  const w = await join('みる人');
  await grabState(w, id);
  if (!pick) return w;
  await w.waitForSelector('#controls select', { timeout: 10000 });
  const v = await q(w, () => [...document.querySelectorAll('#controls select option')].find((x) => x.textContent.startsWith('ホスト'))?.value ?? null);
  await w.selectOption('#controls select', v);
  await q(w, () => document.activeElement?.blur());
  ok('前提: ホストの画面を観戦している', await waitFor(w, () => window.__o?.watching && window.__o.names[window.__o.me] === 'ホスト', null, 12000));
  await sleep(100);
  return w;
}

async function flagsWatch(ctx) {
  const { host, ok, sleep, shot } = ctx;
  const w = await watchHost(ctx, 'flags');
  const n = await q(host, () => window.__s.q + 1);
  await phase(host, 'open', n); await phase(w, 'open', n); await sleep(300);
  const label = (p) => q(p, () => [...document.querySelectorAll('.fl-btn .fl-label')].map((x) => x.textContent).join('|'));
  const before = await label(w);
  await host.locator('.fl-btn').first().dispatchEvent('pointerdown'); // 赤を動かす
  await sleep(500);
  const h = await label(host), a = await label(w), t = await boardText(w);
  ok('観戦の大きな旗が、選んだ人の旗と同じに動く', a === h && a !== before, { before, h, a });
  ok('答えの間は「観戦中」で、「そこまで！」と出ない', t.includes('観戦中') && !t.includes('そこまで'), t);
  await shot(w, 'flags-open');
  await phase(w, 'shown', n); await sleep(200);
  const t2 = await q(w, () => document.querySelector('#board .cc-log').textContent);
  ok('答え合わせは、選んだ人の名前で出る', t2.startsWith('ホスト: '), t2);
  await shot(w, 'flags-shown');
  // 脱落の文は、その場の局面を脱落した形に替えて描いて見る
  const gone = await q(w, () => {
    const s = window.__s, me = window.__o.me, at = (out) => { const d = document.createElement('div'); window.__G.render(d, { ...s, rules: { ...s.rules, out: 'on' }, out: s.scores.map((_, p) => (p === me ? out : null)), last: s.last.map((r, p) => (p === me ? { ...r, ok: false } : r)) }, window.__o); return d.querySelector('.cc-log').textContent; };
    return [at(s.q), at(0), s.q];
  });
  ok('脱落の文も、選んだ人の名前で出る', gone[0] === 'ホスト: まちがい。ここで脱落です' && gone[1] === 'ホストは第1問で脱落しました', gone);
}

async function karutaWatch(ctx) {
  const { host, ok, sleep, shot } = ctx;
  const w = await watchHost(ctx, 'karuta', false);
  const n = await q(host, () => window.__s.q + 1);
  await phase(host, 'open', n); await phase(w, 'open', n); await sleep(150);
  const t = await boardText(w);
  ok('答えの間は「観戦中」', t.includes('観戦中') && !t.includes('札を押そう'), t);
  await q(host, () => { const s = window.__s; const i = s.fields[s.q].indexOf(s.reads[s.q]); document.querySelectorAll('.kr-card')[i].onpointerdown(new PointerEvent('pointerdown', { cancelable: true })); });
  await phase(w, 'shown', n); await sleep(200);
  const t2 = await boardText(w);
  ok('取った人は名前で出る', t2.includes('ホストが取った！') && !t2.includes('あなた'), t2);
  await shot(w, 'karuta-shown');
  const t3 = await q(w, () => { const d = document.createElement('div'); window.__G.render(d, { ...window.__s, phase: 'end' }, window.__o); return d.textContent; });
  ok('ふりかえりにも「あなた」と出ない', t3.includes('🎴ホスト') && !t3.includes('あなた'), t3);
}

async function rhythmWatch(ctx) {
  const { host, ok, sleep, shot } = ctx;
  const w = await watchHost(ctx, 'rhythm', false);
  const n = await q(host, () => window.__s.q + 1);
  await phase(w, 'open', n);
  const seen = []; let mid = false;
  for (let i = 0; i < 60; i++) {
    const v = await q(w, () => (window.__s.phase === 'open' ? [document.querySelectorAll('.rz-dots i.lit').length, document.querySelectorAll('.rz-dots i').length] : null));
    if (!v) break;
    if (seen.at(-1) !== v[0]) seen.push(v[0]);
    if (!mid && v[0] === 2) { mid = true; await shot(w, 'rhythm-mid'); }
    if (v[0] === v[1]) break;
    await sleep(100);
  }
  const all = await q(w, () => document.querySelectorAll('.rz-dots i').length);
  ok('観戦でも、お手本の点が1つずつ増えて全部付く', seen.length >= 3 && seen.at(-1) === all, { seen, all });
}

async function kiokuStep(ctx) {
  const { host, ok, sleep, shot } = ctx;
  const w = await watchHost(ctx, 'kioku', false);
  const press = async () => {
    await waitFor(host, () => window.__s?.phase === 'input' && document.querySelector('.km-btn:not([disabled])'), null, 30000);
    await q(host, () => { const s = window.__s; const len = 3 + s.round * 2; for (const k of s.seq.slice(0, len)) document.querySelectorAll('.km-btn')[k].onpointerdown(new PointerEvent('pointerdown', { cancelable: true })); });
  };
  await waitFor(w, () => window.__s?.phase === 'input', null, 30000); await sleep(400);
  const wd = await q(w, () => [...document.querySelectorAll('.km-btn')].every((b) => b.disabled));
  const wt = await boardText(w);
  await press();
  ok('観戦の人のボタンは押せず「観戦中」と出る', wd && wt.includes('観戦中'), [wd, wt]);
  await phase(host, 'shown'); await phase(w, 'shown'); await sleep(200); // 観戦の画面にも届いてから見る
  const t = await q(host, () => document.querySelector('.km-msg').textContent), tw = await q(w, () => document.querySelector('.km-msg').textContent);
  ok('正解のあと「次は2つ長くなります」と出る', t === 'せいかい！次は2つ長くなります', t);
  ok('観戦の人には「せいかい！」と出ない', tw === '次は2つ長くなります', tw);
  await shot(host, 'kioku-shown');
}

async function katachiHide(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  for (const p of [host, g]) await grabState(p, 'katachi');
  await startGame(ctx);
  const draw = async (p) => {
    await p.waitForSelector('.kt-pad.live', { timeout: 20000 });
    await p.locator('.kt-pad').scrollIntoViewIfNeeded();
    const b = await p.locator('.kt-pad').boundingBox();
    const at = (i) => [b.x + b.width * (0.5 + 0.3 * Math.cos(i / 4)), b.y + b.height * (0.5 + 0.3 * Math.sin(i / 4))];
    await p.mouse.move(...at(0)); await p.mouse.down();
    for (let i = 1; i <= 25; i++) await p.mouse.move(...at(i));
    await p.mouse.up();
  };
  await draw(g); await draw(host);
  await phase(host, 'shown'); await sleep(150);
  const mini = () => q(host, () => { const o = window.__o, i = o.names.findIndex((_, p) => p !== o.me); return [...document.querySelectorAll('.kt-mini')].map((c, p) => ({ other: p === i, name: c.querySelector('b').textContent, line: !!c.querySelector('path'), pt: c.querySelector('span').textContent })); });
  const a = await mini();
  ok('前提: 隠す前は2人とも線が出ている', a.length === 2 && a.every((x) => x.line), a);
  await q(host, () => { const o = window.__o, i = o.names.findIndex((_, p) => p !== o.me); const el = [...document.querySelectorAll('.turn-card[data-m], .lobby-faces li[data-m]')].find((e) => e.textContent.includes(o.names[i])); if (!el) throw new Error('名前の札が無い'); const d = el.closest('details'); if (d) d.open = true; el.click(); });
  await host.waitForSelector('.profile-pop .pf-acts button', { timeout: 2000 });
  await q(host, () => [...document.querySelectorAll('.profile-pop .pf-acts button')].find((b) => b.textContent.includes('隠す')).click());
  await sleep(200);
  const st = await q(host, () => window.__s.phase), b = await mini();
  const o1 = b.find((x) => x.other), m1 = b.find((x) => !x.other);
  ok('いま出ている結果の画面で、隠した人の線と名前が消える（%は残る）', st === 'shown' && o1 && !o1.line && o1.name.includes('隠した人') && /%/.test(o1.pt) && m1.line, { st, b });
  await shot(host, 'katachi-hidden');
  await phase(host, 'open', 1); await draw(g); await draw(host); await phase(host, 'shown', 1); await sleep(150);
  const c = await mini();
  ok('次の回の結果でも線が出ない', !c.find((x) => x.other).line && c.find((x) => !x.other).line, c);
}

async function wanageMiss(ctx) {
  const { host, ok, sleep, shot } = ctx;
  await grabState(host, 'wanage');
  await q(host, () => {
    window.__txt = [];
    const f = CanvasRenderingContext2D.prototype.strokeText;
    CanvasRenderingContext2D.prototype.strokeText = function (t, ...a) { window.__txt.push([String(t), performance.now()]); return f.call(this, t, ...a); };
  });
  await startGame(ctx);
  ok('前提: 自分の番が来る', await waitFor(host, () => window.__o?.canMove, null, 40000));
  await sleep(2600); // 前の人の一言（2.2秒）が消えてから投げる
  await host.locator('.ac-canvas').scrollIntoViewIfNeeded();
  const b = await host.locator('.ac-canvas').boundingBox();
  const k = await q(host, () => window.__s.k);
  // 短くなでて、いちばん手前の棒より手前に落とす
  await host.mouse.move(b.x + b.width * 0.12, b.y + b.height * 0.9); await host.mouse.down();
  for (let i = 1; i <= 8; i++) { await host.mouse.move(b.x + b.width * 0.12, b.y + b.height * (0.9 - i * 0.014)); await sleep(12); }
  await host.mouse.up();
  ok('前提: 投げた手が届く', await waitFor(host, (k) => window.__s.k > k, k, 5000));
  await sleep(400); await shot(host, 'wanage-miss'); await sleep(2200);
  const v = await q(host, (k) => ({ last: window.__s.last, txt: window.__txt.filter(([t]) => t.startsWith('あなた')) }), k);
  const span = v.txt.length ? v.txt.at(-1)[1] - v.txt[0][1] : 0;
  ok('前提: 外れた', v.last.peg < 0 || v.txt.some(([t]) => /はずれ|おしい/.test(t)), v.last);
  ok('自分の外れも「はずれ」か「おしい！」が大きく出る', v.txt.some(([t]) => /はずれ|おしい/.test(t)) && span > 800, { span, first: v.txt[0], last: v.last });
  return { span };
}

async function machigaiSame(ctx) {
  const { host, guests: [g], ok, sleep, shot } = ctx;
  for (const p of [host, g]) await grabState(p, 'machigai');
  await startGame(ctx);
  await phase(host, 'play'); await phase(g, 'play'); await sleep(900);
  // まだだれも見つけていない違い i の、左の絵の上の位置
  const spot = (p, i) => q(p, async (i) => {
    const m = await import(new URL('js/games/machigai.js', location.href).href);
    const s = window.__s, sc = m.makeScene(s.seed, s.r, Number(s.rules.diffs));
    const [x, y] = sc.diffs[i].hit[0], r = document.querySelector('.mg-pic').getBoundingClientRect();
    return [r.left + (x / m.VW) * r.width, r.top + (y / m.VH) * r.height];
  }, i);
  const tapG = async (i) => { const [x, y] = await spot(g, i); await g.mouse.move(x, y); await g.mouse.down(); await g.mouse.up(); };
  const [x, y] = await spot(host, 0);
  await host.mouse.move(x, y); await host.mouse.down(); await sleep(400);
  await tapG(0);
  const arrived = await waitFor(host, () => !!window.__s.best['0:0'], null, 5000);
  const by = await q(host, () => window.__s.best['0:0']?.p === window.__o.me);
  ok('前提: 指を離す前に相手の手が届く', arrived && !by, { arrived, by });
  await host.mouse.up(); await sleep(500);
  const r = await q(host, () => ({ mine: window.__s.best['0:0'].p === window.__o.me, miss: [...document.querySelectorAll('.mg-miss')].some((e) => e.innerHTML) }));
  ok('先に触れた人の点になり、✕ が出ない', r.mine && !r.miss, r);
  await shot(host, 'machigai-same');
  await tapG(1); await waitFor(host, () => !!window.__s.best['0:1'], null, 5000);
  const [x1, y1] = await spot(host, 1);
  await host.mouse.move(x1, y1); await host.mouse.down(); await host.mouse.up(); await sleep(150);
  const m2 = await q(host, () => [...document.querySelectorAll('.mg-miss')].some((e) => e.innerHTML));
  const [x2, y2] = await spot(host, 2);
  await host.mouse.move(x2, y2); await host.mouse.down(); await host.mouse.up();
  ok('もう見つかった所を押してもお手つきにならず、すぐ次の違いを押せる', !m2 && (await waitFor(host, () => window.__s.best['0:2']?.p === window.__o.me, null, 1300)), m2);
}
