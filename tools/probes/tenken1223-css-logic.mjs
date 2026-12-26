// 2026-12-23 の網羅点検で直した見た目のうち、画面に頼らず確かめられる部分（node tools/probes/tenken1223-css-logic.mjs。数秒）。
//   style.css を読み、部品（親子の並び）に当たる決まりのうち勝つものを引いて、負けていた指定と、暗い色の組で沈む字を見る。将棋の3人・4人は、仮の DOM に描いて相手の迷いの枠を見る。
//   画面で測るのは tools/probes/tenken1223-css.mjs。
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL(`../../app/css/${f}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
// ---------- CSS の決まりの一覧（@media は条件の字を残す・@keyframes などは飛ばす） ----------
const parse = (css) => {
  const rules = [];
  const walk = (s, media) => {
    for (let i = 0; i < s.length;) {
      const o = s.indexOf('{', i);
      if (o < 0) break;
      const head = s.slice(i, o).split(';').pop().trim();
      let d = 1, j = o + 1;
      while (d && j < s.length) { if (s[j] === '{') d++; else if (s[j] === '}') d--; j++; }
      const body = s.slice(o + 1, j - 1);
      if (head.startsWith('@media')) walk(body, head);
      else if (!head.startsWith('@')) rules.push({ sels: split(head, ','), decl: split(body, ';').map((x) => { const k = x.indexOf(':'); return [x.slice(0, k).trim(), x.slice(k + 1).trim()]; }).filter(([k]) => k), media });
      i = j;
    }
  };
  walk(css, '');
  return rules;
};
const split = (s, ch) => { const out = []; let d = 0, c = ''; for (const x of s) { if ('(['.includes(x)) d++; if (')]'.includes(x)) d--; if (x === ch && !d) { out.push(c.trim()); c = ''; } else c += x; } out.push(c.trim()); return out.filter(Boolean); };
const RULES = parse(read('style.css'));

// ---------- 部品に当たるか・強さ ----------
// 部品は 'button.btn.secondary#id[data-game=jinro]' の形で書く。:not・:is・:first-child だけ読み、ほかの擬似の付いた決まりは当たらないことにする
const el = (t) => ({ tag: /^[a-z]*/.exec(t)[0], cls: [...t.matchAll(/\.([\w-]+)/g)].map((m) => m[1]), id: /#([\w-]+)/.exec(t)?.[1], attr: Object.fromEntries([...t.matchAll(/\[([\w-]+)=([\w-]+)\]/g)].map((m) => [m[1], m[2]])), first: t.includes(':first') });
const compound = (c, e) => {
  const sp = [0, 0, 0];
  let rest = c;
  while (rest) {
    let m;
    if ((m = /^:(not|is)\(/.exec(rest))) {
      let d = 1, j = m[0].length;
      while (d) { if (rest[j] === '(') d++; else if (rest[j] === ')') d--; j++; }
      const hits = split(rest.slice(m[0].length, j - 1), ',').map((x) => compound(x, e));
      if (m[1] === 'not' ? hits.some(Boolean) : !hits.some(Boolean)) return null;
      const h = hits.find(Boolean) ?? [0, 1, 0];
      sp.forEach((_, i) => { sp[i] += h[i]; });
      rest = rest.slice(j);
      continue;
    }
    if ((m = /^\.([\w-]+)/.exec(rest))) { if (!e.cls.includes(m[1])) return null; sp[1]++; }
    else if ((m = /^#([\w-]+)/.exec(rest))) { if (e.id !== m[1]) return null; sp[0]++; }
    else if ((m = /^\[([\w-]+)="([^"]*)"\]/.exec(rest))) { if (e.attr[m[1]] !== m[2]) return null; sp[1]++; }
    else if ((m = /^:first-child/.exec(rest))) { if (!e.first) return null; sp[1]++; }
    else if ((m = /^\*/.exec(rest))) { /* どれにも当たる */ }
    else if ((m = /^[a-z][\w-]*/.exec(rest))) { if (e.tag !== m[0]) return null; sp[2]++; }
    else return null;
    rest = rest.slice(m[0].length);
  }
  return sp;
};
const match = (sel, chain) => {
  const parts = sel.replace(/,\s+/g, ',').replace(/\s*>\s*/g, ' > ').split(/\s+/);
  const go = (pi, ei) => { // parts[pi] を chain[ei] に当てる
    const sp = compound(parts[pi], chain[ei]);
    if (!sp) return null;
    if (pi === 0) return sp;
    const child = parts[pi - 1] === '>';
    for (let k = ei - 1; k >= 0; k--) { const up = go(pi - (child ? 2 : 1), k); if (up) return up.map((v, i) => v + sp[i]); if (child) break; }
    return null;
  };
  return go(parts.length - 1, chain.length - 1);
};
const KEY = { 'background-color': ['background-color', 'background'] };
const stronger = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return true; }; // 同じ強さなら後のものが勝つ
const winner = (chain, prop, media) => {
  let best = null;
  for (const r of RULES) {
    if (r.media && r.media !== media) continue;
    for (const [k, v] of r.decl) {
      if (!(KEY[prop] ?? [prop]).includes(k)) continue;
      for (const s of r.sels) { const sp = match(s, chain); if (sp && (!best || stronger(sp, best.sp))) best = { v, sp }; }
    }
  }
  return best?.v ?? null;
};
const chainOf = (text) => text.split(' ').map(el);
const get = (text, prop, media) => winner(chainOf(text), prop, media);

// 変数を、下の部品から上へ探して入れる
const resolve = (chain, v) => {
  for (let n = 0; v?.includes('var(') && n < 9; n++) {
    v = v.replace(/var\((--[\w-]+)(?:,\s*((?:[^()]|\([^()]*\))*))?\)/, (_, name, alt) => {
      for (let i = chain.length; i > 0; i--) { const x = winner(chain.slice(0, i), name); if (x) return x; }
      return alt ?? '無い';
    });
  }
  return v;
};
const lum = (hex) => {
  const h = hex.slice(1); const full = h.length === 3 ? [...h].map((x) => x + x).join('') : h;
  assert.match(full, /^[0-9a-f]{6}$/i, `色が読めない: ${hex}`);
  const [r, g, b] = [0, 2, 4].map((i) => { const u = parseInt(full.slice(i, i + 2), 16) / 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// 字の色と地の色を決める（色は部品から上へ、地は bg の部品から）
const inkOf = (chain, prop = 'color') => { for (let i = chain.length; i > 0; i--) { const v = winner(chain.slice(0, i), prop); if (v && v !== 'inherit') return resolve(chain.slice(0, i), v); } return resolve(chain, 'var(--ink)'); };

const DARK = ['yoru', 'sumi', 'hoshi'];
const root = (skin) => ({ ...el('html'), root: true, attr: { 'data-skin': skin } });
// :root は html に当てる（compound の前に、決まりの :root を html に読み替える）
for (const r of RULES) r.sels = r.sels.map((s) => s.replace(/:root/g, 'html'));
const readable = (name, text, bgText, min, prop, skins = DARK) => {
  for (const skin of skins) {
    const chain = [root(skin), ...chainOf(text)];
    const bg = bgText.startsWith('--') ? resolve(chain, `var(${bgText})`) : resolve([root(skin), ...chainOf(bgText)], winner([root(skin), ...chainOf(bgText)], 'background-color'));
    const ink = inkOf(chain, prop);
    const c = ratio(prop === 'border-top' ? ink.split(' ').pop() : ink, bg);
    assert.ok(c >= min, `${name}: ${skin} で読める（字 ${ink}・地 ${bg}・比 ${c.toFixed(2)}）`);
  }
};

// ---------- 負けていた指定 ----------
assert.equal(get('div.board button.btn.secondary.mk-key.mk-op', 'padding'), '6px 4px', '10を作れ: 記号のボタンの余白が効く');
assert.equal(get('div.board button.btn.secondary.mk-key.mk-op', 'border-radius'), '12px', '10を作れ: 記号のボタンが四角');
assert.equal(get('div.board button.btn.secondary.mk-key.mk-op', 'min-width'), '0', '10を作れ: 記号のボタンが縮む');
assert.equal(get('div.board button.btn.secondary.mk-key.mk-n', 'min-height'), '58px', '10を作れ: 数字のボタンの高さ');
assert.equal(get('div.board button.btn.ghost.mk-key', 'white-space'), 'nowrap', '10を作れ: 消すが2行に割れない');
assert.match(get('div.board button.hist-card', 'border'), /1px solid/, 'この部屋の対局: 札に枠がある');
assert.equal(get('div.board button.hist-card', 'cursor'), 'pointer', 'この部屋の対局: 札が押せる形');
assert.match(get('div.board button.hist-card', 'background-color'), /--field/, 'この部屋の対局: 札に地がある');
assert.match(get('body[data-game=jinro] div.board.jr', 'width'), /616px/, '人狼: 盤が夜の地の分だけ広い');
assert.match(get('body[data-game=jinro] div.board.jr', 'margin'), /616px/, '人狼: 盤をまんなかに置く');
assert.equal(get('div.dock.again-dock', 'flex-wrap', '@media (max-width: 389px)'), 'wrap', 'もう一回: 狭い画面で段を分けられる');
assert.equal(get('div.fw-next', 'flex-wrap'), 'wrap', '福笑い: 狭い画面で折り返せる');
assert.equal(get('div.fw-next b', 'white-space'), 'nowrap', '福笑い: 部品の名前が途中で割れない');
// スピード: 持ち主の名前だけが白い。札の中の字には当たらない
assert.equal(get('div.sp-slot span', 'color'), '#fff', 'スピード: 持ち主の名前は白');
assert.notEqual(inkOf(chainOf('div.board.sp div.sp-center.sp4 div.sp-slot div.pcard span.pc-idx')), '#fff', 'スピード: 台札の数字が白くない');
// プライバシーポリシーの表
assert.match(read('doc.css'), /td:first-child\s*\{[^}]*min-width:\s*[6-9]/, 'プライバシーポリシー: 表の1列目が細くならない');

// ---------- 暗い色の組で読める ----------
readable('表彰の1位の名前', 'ul.award-list li.award-row:first span.award-who', 'li.award-row:first', 7);
readable('表彰の1位の勝ち数', 'ul.award-list li.award-row:first span.award-n', 'li.award-row:first', 4.5);
readable('表彰の2位の勝ち数', 'ul.award-list li.award-row span.award-n', '--hi', 4.5);
readable('ビンゴの押し忘れ', 'div.board button.bg-cell.called', 'div.board button.bg-cell.called', 7);
readable('ヨットの残した目', 'div.board button.yt-die.kept', 'div.board button.yt-die.kept', 1); // 地の色が読めること
for (const skin of DARK) assert.ok(ratio('#2d2a26', resolve([root(skin), ...chainOf('div.board button.yt-die.kept')], get('div.board button.yt-die.kept', 'background-color'))) > 7, `ヨット: ${skin} で残した目が読める`);
for (const skin of DARK) assert.ok(ratio('#2b2420', resolve([root(skin)], get('span.fw-prev svg', 'background-color'))) > 7, `福笑い: ${skin} で見本の線が見える`);
readable('羽根つきの墨の数', 'span.hn-ink', '--panel', 4.5);
readable('シーソーの今の傾き', 'div.ss-mark', '--bg', 4.5, 'border-top');
readable('あまのじゃくの指示', 'p.ir-ask.rev', '--panel', 4.5);
for (const c of ['span.db-delta', 'span.pt-ng', 'div.kb-row.hit span.kb-v', 'div.kb-row.hit span.kb-tag', 'span.bg-reach', 'div.nq-big.dup', 'div.nq-dup', 'small.ht-carry', 'span.on-eye', 'div.ot-mute', 'div.ou-note.ou-warn', 'div.kc-card.late b', 'div.kd-ban.now']) readable(c, c, '--panel', 4.5);
for (const [c, bg] of [['b.sg-check-text', '--bg'], ['ul.mj-deltas span.plus', '--panel'], ['ul.mj-deltas span.minus', '--panel'], ['div.mj-limit', '--panel'], ['p.um-a', '--panel'], ['details.um-answer summary', '--cool'], ['b.ou-ng', '--panel'], ['div.ou-big.go', '--panel'], ['span.ht-was-arrow', '--panel'], ['span.cs-step.bad', '--panel']]) readable(c, c, bg, 4.5);
for (const skin of DARK) assert.ok(ratio(inkOf([root(skin), ...chainOf('div.kc-card.late.blame b')]), '#fde8e4') > 4, `価値観ならべ: ${skin} で、明るい地の札の赤は濃いまま`);

// ダウトの「本当！」「うそ！」は緑の羅紗の上に出る（羅紗のいちばん明るい所で測る）。いつもの色でも見る
const ALL = ['', ...DARK];
for (const c of ['lie', 'true']) for (const skin of ALL) assert.ok(ratio(inkOf([root(skin), ...chainOf(`div.db-field div.db-stamp.${c}`)]), '#417858') >= 3, `ダウト: 大きな字 ${c} が羅紗の上で読める（${skin}）`);
// 目立つ色の地には --accent-ink（星空の地は明るい金色なので、白を直に書くと読めない）
const whiteOnAccent = RULES.filter((r) => { const of = (...ks) => r.decl.filter(([k]) => ks.includes(k)).at(-1)?.[1]; return of('background', 'background-color') === 'var(--accent)' && /^(#fff|#ffffff|white)$/i.test(of('color') ?? ''); }).map((r) => r.sels.join(','));
assert.equal(whiteOnAccent.join(' / '), '', '目立つ色の地に白を直に書いていない');
readable('じゃんけん階段の選んだ「出さない」', 'div.board button.ys-choice.ac-choice.kd-choice.kd-x.on small', 'div.board button.ys-choice.on', 4.5, undefined, ['hoshi']);
readable('せりあいの出した札', 'div.board button.sr-card.on.used.sent', 'div.board button.sr-card.on.used.sent', 7, undefined, ALL);
readable('「あと1人」の印', 'span.tile-need', 'span.tile-need', 4.5, undefined, ALL);
for (const skin of ALL) assert.ok(ratio(inkOf([root(skin), ...chainOf('div.kc-card.late.blame span.kc-n')]), '#fde8e4') > 4.5, `価値観ならべ: 原因の札の名前が読める（${skin}）`);
for (const c of ['p.status-sub.streak', 'p.status-sub.jc-note', 'p.status-sub.beg-hint', 'button.send-chip.lost', 'span.face-flame', 'p.df-bomb-wait', 'span.pt-secs.low', 'span.km-life', 'div.kj-hint', 'p.um-left', 'span.rank-gain', 'div.pf-vs b.pf-w', 'div.pf-vs b.pf-l', 'span.roll-d.up', 'div.sy-gauge.ok span.sy-gtext', 'span.kw-plus.kw-minus', 'span.ou-ok', 'span.pv-stamp', 'span.kbu-price.up', 'span.kbu-price.down', 'span.kbu-up', 'span.kbu-down', 'div.kbu-gain.up b', 'div.kbu-gain.down b', 'b.kbu-left-n.none', 'table.ms-table b.ms-7']) readable(c, c, '--panel', 4.5);
readable('ナンプレのまちがい', 'div.board button.np-cell.bad', '--panel', 4.5);
assert.equal(get('b.ms-7', 'color'), '#d0201a', '目押し: 帯の7（明るい地）は濃い赤のまま');
// 名前の中の CPU の顔に、名前の札や絵の決まりが当たらない
assert.equal(get('div.tf-who span b span.robo', 'padding'), null, '都道府県タッチ: 顔に名前の札の余白が付かない');
assert.equal(get('div.tf-who span span.robo', 'padding'), null, '都道府県タッチ: 顔に名前の札の余白が付かない');
assert.notEqual(get('div.kt-mini b span.robo svg.robo-svg', 'background-color'), '#fff', 'かたち描き: 顔の後ろに白い四角が出ない');
assert.equal(get('p.cc-gap-total span span.robo', 'margin'), null, 'いろあわせ: 合計の行の顔の左右が空かない');
// 麻雀の左下の名札に、ビリヤードの盤の決まり（.bl）が勝たない
assert.equal(get('div.mj-tag.bl', 'display'), 'block', '麻雀: 左下の名札が縦に伸びない');

// ---------- 将棋の3人・4人: 相手の迷いの枠 ----------
// 描くのに要る分だけの仮の DOM
class Node0 {
  constructor(tag) { this.tag = tag; this.kids = []; this.attrs = {}; this.dataset = {}; this.style = { setProperty() {} }; this.textContent = ''; const self = this; this.classList = { add(...c) { self.className = [self.className, ...c].join(' ').trim(); }, remove() {}, toggle() {}, contains: (c) => (self.className ?? '').split(' ').includes(c) }; this.className = ''; }
  append(...n) { this.kids.push(...n); } prepend(...n) { this.kids.unshift(...n); } replaceChildren(...n) { this.kids = n; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'class') this.className = String(v); } getAttribute(k) { return this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; }
  addEventListener() {} removeEventListener() {} querySelector() { return null; } querySelectorAll() { return []; } closest() { return null; } remove() {}
  get all() { return [this, ...this.kids.flatMap((k) => (k instanceof Node0 ? k.all : []))]; }
}
globalThis.document ??= { createElement: (t) => new Node0(t), createElementNS: (_, t) => new Node0(t), createTextNode: (t) => new Node0('#' + t), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: new Node0('body'), documentElement: new Node0('html') };
globalThis.window ??= { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {} };
globalThis.matchMedia ??= window.matchMedia;
const shogi = (await import('../../app/js/games/shogi.js')).default;
for (const n of [3, 4]) {
  const s = shogi.init({ seed: 5, rules: { ...Object.fromEntries(shogi.settings.map((x) => [x.key, x.def])), players: n } });
  const mod = await import(`../../app/js/games/shogi${n}.js`);
  const f = s.board.findIndex((v) => v);
  const draw = (peekIn) => { const r = new Node0('div'); mod.render(r, s, { me: 1, names: ['あ', 'い', 'う', 'え'], canMove: false, onMove() {}, rules: {}, peekIn }); return r.all; };
  const parts = draw({ f, d: null, a: null });
  const peeks = parts.filter((x) => x.className.split(' ').includes('sg3-peek'));
  assert.equal(peeks.length, 1, `将棋${n}人: 相手が選んだ駒に枠が1つ`);
  const last = parts.findLastIndex((x) => /sg3-(cell|piece)/.test(x.className));
  assert.ok(parts.indexOf(peeks[0]) > last, `将棋${n}人: 枠は全部のマスと駒のあとに描く`);
  // 枠の場所は、選ばれたマスの形と同じ
  const cell = parts.filter((x) => x.className.split(' ').includes('sg3-cell'))[f];
  for (const k of n === 3 ? ['points'] : ['x', 'y', 'width', 'height']) assert.equal(peeks[0].attrs[k], cell.attrs[k], `将棋${n}人: 枠が選ばれたマスに重なる`);
  for (const bad of [null, { f: null }, { f: 999 }, { f: 'length' }]) assert.equal(draw(bad).filter((x) => x.className.includes('sg3-peek')).length, 0, `将棋${n}人: マスの番号でなければ枠を描かない`);
}
assert.ok(parseFloat(get('rect.sg3-peek', 'stroke-width')) <= 0.15, '将棋3〜4人: 枠の太さはマスの単位で細い');
assert.equal(get('rect.sg3-peek', 'fill'), 'none', '将棋3〜4人: 枠の中を塗らない');
assert.equal(get('rect.sg3-peek', 'pointer-events'), 'none', '将棋3〜4人: 枠が押すのを邪魔しない');
console.log('tenken1223-css-logic: OK');
