// 2026-12-23 の点検の直し（組 keys）の、画面に頼らない確認（node tools/probes/tenken1223-keys-logic.mjs。数秒）。
//   観戦で選んだ人がまだ決めていないときの字・フラッシュ暗算の速さの線・10を作れの締め切りの猶予と観戦・小窓や盤の外のボタンの上の Enter。
// ブラウザの代わりに、入れ物の親子と字・class だけを持つ小さな document を置いて render を動かす（見た目は見ない）。
import assert from 'node:assert/strict';

let now = 1000;
performance.now = () => now;
let pops = []; // 開いている小窓の class
class El {
  constructor(tag) {
    Object.assign(this, { tagName: String(tag).toUpperCase(), children: [], parent: null, dataset: {}, className: '', text: '', attrs: {}, listeners: {} });
    this.style = { setProperty() {} };
    const names = () => this.className.split(/\s+/).filter(Boolean);
    this.classList = {
      contains: (c) => names().includes(c),
      add: (...c) => { this.className = [...new Set([...names(), ...c])].join(' '); },
      remove: (...c) => { this.className = names().filter((x) => !c.includes(x)).join(' '); },
      toggle: (c, on = !names().includes(c)) => { if (on) this.classList.add(c); else this.classList.remove(c); return on; },
    };
  }
  get isConnected() { return true; }
  get firstChild() { return this.children[0] ?? null; }
  get textContent() { return this.text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  set textContent(t) { this.children = []; this.text = String(t ?? ''); }
  get innerHTML() { return this.text; }
  set innerHTML(t) { this.children = []; this.text = String(t).replace(/<[^>]*>/g, ''); }
  append(...a) { for (const c of a) { if (c instanceof El) c.parent = this; this.children.push(c); } }
  appendChild(c) { this.append(c); return c; }
  prepend(...a) { for (const c of a) if (c instanceof El) c.parent = this; this.children.unshift(...a); }
  replaceChildren(...a) { this.children = []; this.text = ''; this.append(...a); }
  replaceWith(x) { const p = this.parent; p.children[p.children.indexOf(this)] = x; x.parent = p; }
  insertAdjacentHTML(_, h) { this.text += h.replace(/<[^>]*>/g, ''); }
  remove() {}
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  addEventListener() {}
  contains(x) { for (let e = x; e; e = e.parent) if (e === this) return true; return false; }
  all() { return this.children.flatMap((c) => (c instanceof El ? [c, ...c.all()] : [])); }
  // class 1つか、要素の名前だけ（この確認で使う分）
  querySelectorAll(sel) { return this.all().filter((e) => sel.split(',').some((x) => (x.trim()[0] === '.' ? e.classList.contains(x.trim().slice(1)) : e.tagName === x.trim().toUpperCase()))); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  // 選んだ要素から外へたどる。[…] の条件は contenteditable も tabindex も持たないので当たらない
  matches(sel) { return sel.split(',').some((x) => x.trim().toUpperCase() === this.tagName); }
  closest(sel) { for (let e = this; e; e = e.parent) if (e.matches(sel)) return e; return null; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  blur() { this.blurred = true; }
}
const listeners = [];
const listen = (type, f) => { if (type === 'keydown') listeners.push(f); };
globalThis.HTMLElement = El;
globalThis.document = {
  createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), createTextNode: (t) => t, body: new El('body'), documentElement: new El('html'), activeElement: null,
  addEventListener: listen, querySelector: (sel) => { assert.equal(sel, '.invite-pop:not(.closing)'); return pops.some((c) => c === 'invite-pop') ? new El('div') : null; }, querySelectorAll: () => [],
};
globalThis.window = { addEventListener: listen, innerHeight: 800, innerWidth: 400 };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.requestAnimationFrame = () => 0;
globalThis.setTimeout = () => 0; // 時間切れの字などは見ない
globalThis.getComputedStyle = () => ({});

const load = async (id) => (await import(`../../app/js/games/${id}.js`)).default;
const names = ['ホスト', 'ゲスト', '3人目'];
const opt = (over) => ({ me: 0, names, away: [], sub: [], canMove: true, watching: false, fresh: false, rules: {}, onMove() {}, ...over });
const draw = (g, s, o) => { const root = new El('div'); g.render(root, s, opt(o)); return root; };
const watch = { me: 1, watching: true, canMove: false };
const next = (g, s) => g.apply(s, { p: -1, t: 'next' });

// 観戦（#3）: まだ選んでいない人を選んでも、選んだことにしない。選んだあとは今までどおり出し、見ている人を「あなた」と呼ばない
{
  for (const [id, rules] of [['acchi', {}], ['kaidan', {}], ['hitblow', { mode: 'race' }]]) {
    const g = await load(id);
    let s = g.init(2, 5, { rules });
    const before = draw(g, s, watch).textContent;
    assert.ok(!/undefined|null|決めました|予告しました|を出しました/.test(before), `${g.name}: まだ選んでいない人の画面に、選んだことにした字が出ない（${before.slice(-60)}）`);
    assert.ok(!before.includes('あなた'), `${g.name}: 観戦で見ている人を「あなた」と呼ばない`);
    s = g.apply(s, { ...g.cpu(s, 1), p: 1 }); // どの手でもよい（字の形だけを見る）
    const after = draw(g, s, watch).textContent;
    assert.match(after, /で決めました|」を出しました/, `${g.name}: 選んだあとは今までどおり出る（${after.slice(-60)}）`);
    assert.ok(!/undefined|null/.test(after), `${g.name}: 選んだあとの字`);
  }
  const g = await load('kaidan');
  const key = g.settings.map((x) => x.key).find((k) => g.init(2, 5, { rules: { [k]: true } }).bans || g.init(2, 5, { rules: { [k]: 'on' } }).bans);
  assert.ok(key, 'じゃんけん階段: 予告の設定がある');
  const s = [true, 'on'].map((v) => g.init(2, 5, { rules: { [key]: v } })).find((x) => x.bans);
  assert.ok(!/undefined|予告しました/.test(draw(g, s, watch).textContent), 'じゃんけん階段: 予告の前も、予告したことにしない');
}

// フラッシュ暗算（#40）: 答えを見せる間に「だれが何秒で押したか」の線が出る
{
  const g = await load('anzan');
  let s = next(g, g.init(2, 3, { rules: { level: 'easy' } }));
  const right = s.qs[0].reduce((a, b) => a + b, 0);
  s = g.apply(s, { p: 0, t: 'ans', q: 0, v: right, ms: 1500 });
  s = g.apply(s, { p: 1, t: 'ans', q: 0, v: right + 1, ms: 900 });
  assert.equal(draw(g, s).querySelectorAll('.speed-line').length, 0, 'フラッシュ暗算: 答えている間は速さの線を出さない');
  s = g.apply(s, { p: -1, t: 'close' });
  const line = draw(g, s).querySelectorAll('.speed-line');
  assert.equal(line.length, 1, 'フラッシュ暗算: 答えを見せる間に速さの線が出る');
  assert.deepEqual(line[0].querySelectorAll('.sl-pin').map((e) => e.textContent), ['あなた 1.50'], 'フラッシュ暗算: 線に並ぶのは正解した人だけ');
}

// 10を作れ（#41・#52）
{
  const g = await load('make10');
  let s = next(g, g.init(3, 7, { rules: {} }));
  draw(g, s);
  const ex = s.qs[0].ex;
  now += 5000;
  s = g.apply(s, { p: 1, t: 'try', q: 0, text: ex, ms: 5000 });
  assert.equal(g.referee(s).ms, 11500, '10を作れ: だれかが正解したら、10秒＋猶予1.5秒で締め切る');
  // 欄を作り直さずに、帯だけが短い帯に替わる
  const root = new El('div');
  const s0 = next(g, g.init(3, 8, { rules: {} }));
  const o = opt({ sent: [] });
  o.onMove = (m) => o.sent.push(m);
  g.render(root, s0, o);
  const pad = root.querySelector('.mk-pad');
  const bar = root.querySelector('.kj-card').children.at(-1).firstChild;
  assert.ok(pad && bar, '10を作れ: 式の欄と帯がある');
  now += 2000;
  const s1 = g.apply(s0, { p: 1, t: 'try', q: 0, text: s0.qs[0].ex, ms: 2000 });
  g.render(root, s1, o);
  assert.equal(root.querySelector('.mk-pad'), pad, '10を作れ: ほかの人が正解しても式の欄は作り直さない');
  assert.notEqual(root.querySelector('.kj-card').children.at(-1).firstChild, bar, '10を作れ: だれかが正解したら短い帯に替わる');
  const type = () => { for (const k of s1.qs[0].ex) for (const f of listeners) f({ key: k, target: document.body, preventDefault() {} }); };
  const enter = () => { for (const f of listeners) f({ key: 'Enter', target: document.body, preventDefault() {} }); };
  type();
  now += 10000;
  enter();
  assert.equal(o.sent.length, 0, '10を作れ: 短い帯が0になったら答えを送らない');
  now += 40000; // CPU が答える予定（遅くても42秒）は過ぎている
  assert.equal(g.cpu(s1, 2), null, '10を作れ: 短い帯が0になったら CPU も答えない');
  now += 20000; // もとの制限時間の残りより長く待たない
  assert.ok(g.referee(s1).ms <= 1500, '10を作れ: 1問の残りより長く待たない');
  // 観戦: 見ている人の席を自分の席として扱わない
  const w = draw(g, s1, { me: 0, watching: true, canMove: false });
  assert.equal(w.querySelectorAll('button').length, 0, '10を作れ: 観戦の画面に押せる欄を出さない');
  assert.ok(w.textContent.includes('観戦中'), '10を作れ: 観戦中と出る');
  const shown = g.apply(s1, { p: -1, t: 'close' });
  assert.ok(!draw(g, shown, { me: 1, watching: true, canMove: false }).textContent.includes('あなた'), '10を作れ: 観戦で見ている人を「あなた」と呼ばない');
  assert.ok(draw(g, shown, { me: 1 }).textContent.includes('あなた'), '10を作れ: 自分の式は「あなた」と出る');
}

// 数字を打って Enter で決めるゲーム（#4）: 小窓が開いている間・盤の外のボタンの上の Enter では送らない。盤の中のボタンの上なら送る
{
  const outside = new El('button');
  const input = new El('input');
  const list = [
    ['hitblow', {}, '0123'], ['anzan', { level: 'easy' }, '12'], ['hiyoko', {}, '3'], ['kakudo', {}, ''], ['nearpin', {}, '12'],
    ['nukekazu', {}, '3'], ['suretsu', { answer: 'type' }, '3'], ['make10', {}, null],
  ];
  for (const [id, rules, digits] of list) {
    const g = await load(id);
    if (id === 'suretsu') { const x = g.settings.find((c) => c.choices?.some(([, l]) => l === '数を打つ')); delete rules.answer; rules[x.key] = x.choices.find(([, l]) => l === '数を打つ')[0]; }
    // 1回ごとに新しい部屋（種）で始める
    let seed = 100;
    const run = (target, { pop = [], before = null, used = false } = {}) => {
      let s = g.init(2, seed += 1, { rules });
      if (id !== 'hitblow') s = next(g, s);
      const root = new El('div');
      const sent = [];
      const o = opt({ onMove: (m) => sent.push(m) });
      pops = [];
      g.render(root, s, o);
      now += 9000; // フラッシュ暗算・ひよこかぞえは、出終わってから答えられる
      g.render(root, s, o);
      let stopped = 0;
      const press = (key, t) => { stopped = 0; for (const f of listeners) f({ key, target: t, defaultPrevented: used && key === 'Enter', preventDefault() { stopped++; } }); };
      for (const k of digits ?? s.qs[s.q].ex) press(k, before ?? document.body);
      pops = pop;
      press('Enter', target === 'inside' ? root.querySelector('button') : target);
      pops = [];
      return { sent: sent.length, stopped };
    };
    assert.equal(run(document.body).sent, 1, `${g.name}: Enter で答えが送られる`);
    assert.equal(run('inside').sent, 1, `${g.name}: 盤の中のボタンを押した直後の Enter でも送られる`);
    assert.deepEqual(run(outside, { pop: ['invite-pop'] }), { sent: 0, stopped: 0 }, `${g.name}: 小窓が開いている間の Enter は小窓のもの`);
    assert.deepEqual(run(outside), { sent: 0, stopped: 0 }, `${g.name}: 盤の外のボタンの上の Enter はそのボタンのもの`);
    assert.deepEqual(run(input), { sent: 0, stopped: 0 }, `${g.name}: 入力欄の Enter は使わない`);
    assert.equal(run('inside', { used: true }).sent, 0, `${g.name}: ほかの受け口がもう使った Enter では送らない`);
    outside.blurred = false;
    if (digits !== '') { run(document.body, { before: outside }); assert.ok(outside.blurred, `${g.name}: 盤の外のボタンが選ばれたまま打ち始めたら、選びを外す`); }
  }
}

console.log('tenken1223-keys OK');
