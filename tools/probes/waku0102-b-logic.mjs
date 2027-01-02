// 通信の部品（mqtt）だけが届いていないときの取り直し（app/js/main.js の fetchPart・openNet・retryConn。2027-01-02）の、画面に頼らない確かめ（node tools/probes/waku0102-b-logic.mjs。1秒）。
//   電波と時計は代用品で、届く・届かない・返事が無い・中身が違う・待つ間に部屋を出る、を1つずつ起こす。画面の確かめは waku0102-b.mjs、壊す計画は tools/break-plans/waku0102-b-logic.json
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = new URL('../../app/', import.meta.url);
const main = fs.readFileSync(new URL('js/main.js', app), 'utf8'), html = fs.readFileSync(new URL('index.html', app), 'utf8');
const pick = (re) => { const m = re.exec(main); assert.ok(m, `main.js に ${re} が無い`); return m[0]; };
const tags = [...html.matchAll(/<script\b([^>]*\bmqtt\b[^>]*)><\/script>/g)];
assert.equal(tags.length, 1, '部品の script は index.html に1つだけ');
const attrs = [...tags[0][1].matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, name, value = '']) => ({ name, value }));
const at = attrs.find((a) => a.name === 'src').value;
assert.equal(main.includes(at) || /unpkg\.com\/mqtt/.test(main), false, '部品の住所と版は index.html にだけ書く（main.js に写さない）');

const world = () => {
  const w = { parts: [], timers: [], nets: 0, draws: [] };
  const made = new Function('w', 'attrs', [
    'let mqtt, S = null; const ctl = null, onMessage = null, onConn = null, onSelf = null, askState = null, renewNet = null;',
    'const document = { querySelector: (q) => (/mqtt/.test(q) ? { attributes: attrs } : null), createElement: () => ({ got: {}, setAttribute(k, v) { this.got[k] = v; } }), head: { append: (s) => w.parts.push(s) } };',
    'const setTimeout = (f, ms) => w.timers.push({ f, ms, on: true }), clearTimeout = (n) => { if (w.timers[n - 1]) w.timers[n - 1].on = false; };',
    'const connectRoom = (code) => { if (mqtt === undefined) throw new Error("部品が無い"); w.nets += 1; return { code, close() {} }; }, render = () => w.draws.push(S?.conn ?? "部屋の外");',
    pick(/^const CONN_RETRY_MS = .*$/m), pick(/^let partEl = .*$/m), pick(/^let partN = .*$/m), pick(/^function fetchPart\(done\) \{[\s\S]*?^\}$/m), pick(/^function retryConn\(\) \{[\s\S]*?^\}$/m), pick(/^function openNet\(\) \{[\s\S]*?^\}$/m),
    'return { enter: (code) => { S = code ? { mode: "online", code, conn: "connecting" } : null; if (S) openNet(); }, press: retryConn, come: () => { mqtt = {}; }, conn: () => S?.conn, net: () => S?.net?.code ?? null };',
  ].join('\n'))(w, attrs);
  return Object.assign(w, made, {
    fail: (i) => w.parts[i].onerror(), load: (i, real = true) => { if (real) w.come(); w.parts[i].onload(); },
    late: () => { for (const t of w.timers.filter((x) => x.on)) { t.on = false; t.f(); } },
    now: () => [w.parts.length, w.conn(), w.nets, w.net()],
  });
};

{ // 届かない → 押す → 届く
  const w = world();
  w.enter('AAAAA');
  assert.deepEqual(w.now(), [1, 'connecting', 0, null], '部品が無いまま部屋に入ったら、つなぐ前に取り直す');
  assert.deepEqual(w.parts[0].got, Object.fromEntries(attrs.map((a) => [a.name, a.value])), '取り直す script は、index.html の印（住所・版・integrity など）を全部写す');
  w.fail(0);
  assert.deepEqual([w.now(), w.draws.at(-1)], [[1, 'error', 0, null], 'error'], '届かなければ「つながりませんでした」');
  const n = w.draws.length;
  w.late();
  assert.equal(w.draws.length, n, '知らせたあとで時計が鳴っても、もう描き直さない');
  w.press();
  assert.deepEqual(w.now(), [2, 'connecting', 0, null], '押すたびに取り直す');
  assert.equal(w.parts[1].got.src, at, '前の分が終わっていれば、同じ住所で取り直す');
  w.fail(1);
  assert.deepEqual(w.now(), [2, 'error', 0, null], 'まだ届かなければ、同じ知らせに戻る');
  w.press();
  w.load(2);
  assert.deepEqual(w.now(), [3, 'connecting', 1, 'AAAAA'], '届いたらつなぐ');
  w.late();
  assert.deepEqual(w.now(), [3, 'connecting', 1, 'AAAAA'], 'つないだあとで時計が鳴っても、つながらなかったことにしない');
}
{ // 中身が違う（無線のログインの画面 など）
  const w = world();
  w.enter('AAAAA');
  w.load(0, false);
  assert.deepEqual(w.now(), [1, 'error', 0, null], '届いた物が部品でなければ、取り直し続けずに知らせる');
}
{ // 返事が無い → 10秒で知らせる → 押し直す → 前の分の失敗は見ない → 前の分が届いてもつなぐ（1回だけ）
  const w = world();
  w.enter('AAAAA');
  assert.equal(w.timers[0].ms, 10000, '返事を待つのは10秒');
  w.late();
  assert.deepEqual([w.now(), w.draws.at(-1)], [[1, 'error', 0, null], 'error'], '10秒返事が無ければ知らせる');
  w.press();
  assert.deepEqual([w.parts[1].got.src, w.parts[1].got.integrity], [`${at}?r=1`, w.parts[0].got.integrity], '前の分が返事の無いまま止まっていれば、住所の後ろに数を付けて別に頼む');
  w.fail(0);
  assert.deepEqual(w.now(), [2, 'connecting', 0, null], '押し直したあとで前の分が失敗しても、いまの分を待つ');
  w.load(0);
  assert.deepEqual(w.now(), [2, 'connecting', 1, 'AAAAA'], '前に頼んだ分が届いたら、それでつなぐ');
  w.load(1);
  assert.deepEqual(w.now(), [2, 'connecting', 1, 'AAAAA'], 'あとの分も届いたとき、二重につながない');
}
{ // 待つ間に部屋を出た・別の部屋に入った
  const w = world();
  w.enter('AAAAA');
  w.enter(null);
  w.fail(0);
  assert.deepEqual([w.now(), w.draws.length], [[1, undefined, 0, null], 0], '部屋を出たあとで失敗しても、何もしない');
  w.enter('BBBBB');
  w.load(0);
  assert.deepEqual(w.now(), [2, 'connecting', 0, null], '前の部屋の分が届いても、その部屋へはつながない');
  w.load(1);
  assert.deepEqual(w.now(), [2, 'connecting', 1, 'BBBBB'], '今の部屋の分でつなぐ');
}
{ // 部品が初めからあるとき
  const w = world();
  w.come();
  w.enter('AAAAA');
  assert.deepEqual(w.now(), [0, 'connecting', 1, 'AAAAA'], '部品があれば、取りに行かずにすぐつなぐ');
  w.press();
  assert.deepEqual([w.parts.length, w.nets], [0, 2], '部品があれば、「↻ もう一度つなぐ」は今までどおりつなぎ直すだけ');
}
console.log('waku0102-b-logic OK');
