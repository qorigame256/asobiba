// 画面なしの確かめで使う仮の DOM（入れ物の親子・class・属性・style・HTML の読み取り・選び先の判定・仮の時計）。見た目は描かない。
//   使い方: installDom(); installClock(); のあとで app/js のファイルを import する（tenken1224-n-logic.mjs が見本。単独では動かさない）
const VOID = new Set(['br', 'hr', 'img', 'input', 'wbr', 'meta', 'link', 'source', 'col', 'area', 'base', 'embed', 'track', 'param']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', times: '×', rarr: '→', larr: '←' };
const unent = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, k) => (k[0] === '#' ? String.fromCodePoint(k[1].toLowerCase() === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)) : ENT[k.toLowerCase()] ?? m));
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = (s) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

/* ---------- 時計 ---------- */
export const clock = { t: 1_800_000_000_000, p: 1000, q: [], id: 1, raf: [], rafOn: false };
const realSetTimeout = globalThis.setTimeout;
export function installClock() {
  Date.now = () => clock.t;
  performance.now = () => clock.p;
  globalThis.setTimeout = (f, ms = 0, ...a) => { const id = clock.id++; clock.q.push({ id, at: clock.p + Math.max(0, Number(ms) || 0), f, a }); return id; };
  globalThis.clearTimeout = (id) => { clock.q = clock.q.filter((x) => x.id !== id); };
  globalThis.setInterval = (f, ms = 0, ...a) => { const id = clock.id++; clock.q.push({ id, at: clock.p + Math.max(1, Number(ms) || 0), f, a, every: Math.max(1, Number(ms) || 0) }); return id; };
  globalThis.clearInterval = globalThis.clearTimeout;
  globalThis.requestAnimationFrame = (f) => { const id = clock.id++; clock.raf.push({ id, f }); return id; };
  globalThis.cancelAnimationFrame = (id) => { clock.raf = clock.raf.filter((x) => x.id !== id); };
}
export const errors = [];
export function advance(ms) {
  const end = clock.p + ms;
  let guard = 0;
  for (;;) {
    const nextQ = clock.q.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
    if (!nextQ || guard++ > 5000) break;
    const dt = Math.max(0, nextQ.at - clock.p);
    clock.p += dt; clock.t += dt;
    if (nextQ.every) nextQ.at += nextQ.every; else clock.q = clock.q.filter((x) => x !== nextQ);
    try { nextQ.f(...nextQ.a); } catch (e) { errors.push(e); }
    if (clock.rafOn) frame();
  }
  const dt = Math.max(0, end - clock.p);
  clock.p += dt; clock.t += dt;
  if (clock.rafOn) frame();
}
export function frame() { const list = clock.raf; clock.raf = []; for (const x of list) { try { x.f(clock.p); } catch (e) { errors.push(e); } } }
export const real = { setTimeout: realSetTimeout };

/* ---------- style ---------- */
function makeStyle(el) {
  const map = new Map();
  const api = {
    setProperty(k, v) { if (v === null || v === undefined || v === '') map.delete(k); else map.set(k, String(v)); },
    getPropertyValue(k) { return map.get(k) ?? ''; },
    removeProperty(k) { const v = map.get(k) ?? ''; map.delete(k); return v; },
    _map: map,
  };
  return new Proxy(api, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      if (k === 'cssText') return [...map].map(([a, b]) => `${a}: ${b}`).join('; ');
      return map.get(kebab(k)) ?? '';
    },
    set(t, k, v) {
      if (k === 'cssText') { map.clear(); parseDecls(String(v), map); return true; }
      if (v === '' || v === null || v === undefined) map.delete(kebab(k)); else map.set(kebab(k), String(v));
      return true;
    },
  });
}
function parseDecls(text, map) {
  let depth = 0; let buf = '';
  const put = () => { const i = buf.indexOf(':'); if (i > 0) map.set(buf.slice(0, i).trim(), buf.slice(i + 1).trim()); buf = ''; };
  for (const c of text) { if (c === '(') depth++; if (c === ')') depth--; if (c === ';' && !depth) put(); else buf += c; }
  put();
}

/* ---------- 節 ---------- */
let born = 1;
export class Node {
  constructor() { this.parentNode = null; this.childNodes = []; this.uid = born++; }
  get parentElement() { return this.parentNode instanceof Element ? this.parentNode : null; }
  get isConnected() { for (let e = this; e; e = e.parentNode) if (e === document.body || e === document.documentElement) return true; return false; }
  get nextSibling() { const s = this.parentNode?.childNodes; return s ? s[s.indexOf(this) + 1] ?? null : null; }
  get previousSibling() { const s = this.parentNode?.childNodes; return s ? s[s.indexOf(this) - 1] ?? null : null; }
  remove() { const p = this.parentNode; if (p) { p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; } }
  replaceWith(...n) { const p = this.parentNode; if (!p) return; const i = p.childNodes.indexOf(this); this.remove(); p._insert(i, n); }
  before(...n) { const p = this.parentNode; if (p) p._insert(p.childNodes.indexOf(this), n); }
  after(...n) { const p = this.parentNode; if (p) p._insert(p.childNodes.indexOf(this) + 1, n); }
  contains(x) { for (let e = x; e; e = e.parentNode) if (e === this) return true; return false; }
}
export class Text extends Node {
  constructor(t) { super(); this.data = String(t); this.nodeType = 3; }
  get textContent() { return this.data; } set textContent(v) { this.data = String(v); }
  get nodeValue() { return this.data; } set nodeValue(v) { this.data = String(v); }
  cloneNode() { return new Text(this.data); }
}
const ctxProxy = () => {
  const store = {};
  const grad = { addColorStop() {} };
  return new Proxy(store, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return (s) => ({ width: String(s).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (k === 'getImageData' || k === 'createImageData') return (a, b, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, Math.min(4e6, (w ?? a) * (h ?? b) * 4))), width: w ?? a, height: h ?? b });
      if (typeof k === 'string' && k.startsWith('create')) return () => grad;
      if (k === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
      if (k === 'isPointInPath') return () => false;
      return () => undefined;
    },
    set(t, k, v) { t[k] = v; return true; },
  });
};
export const animated = []; // .animate() の記録 { el, frames, opts, at }
export class Element extends Node {
  constructor(tag) {
    super();
    this.nodeType = 1;
    this.localName = String(tag);
    this.tagName = String(tag).toUpperCase();
    this.attrs = new Map();
    this.listeners = {};
    this.style = makeStyle(this);
    const self = this;
    this.dataset = new Proxy({}, {
      get(_, k) { return typeof k === 'string' ? self.attrs.get('data-' + kebab(k)) : undefined; },
      set(_, k, v) { self.attrs.set('data-' + kebab(k), String(v)); return true; },
      deleteProperty(_, k) { self.attrs.delete('data-' + kebab(k)); return true; },
      has(_, k) { return self.attrs.has('data-' + kebab(k)); },
      ownKeys() { return [...self.attrs.keys()].filter((x) => x.startsWith('data-')).map((x) => camel(x.slice(5))); },
      getOwnPropertyDescriptor(_, k) { return self.attrs.has('data-' + kebab(k)) ? { enumerable: true, configurable: true, value: self.attrs.get('data-' + kebab(k)) } : undefined; },
    });
    const names = () => (self.attrs.get('class') ?? '').split(/\s+/).filter(Boolean);
    const put = (a) => self.attrs.set('class', a.join(' '));
    this.classList = {
      contains: (c) => names().includes(c),
      add: (...c) => { for (const x of c) if (/\s/.test(x) || !x) throw new Error('classList.add: ' + JSON.stringify(x)); put([...new Set([...names(), ...c])]); },
      remove: (...c) => put(names().filter((x) => !c.includes(x))),
      toggle: (c, on) => { const v = on === undefined ? !names().includes(c) : !!on; if (v) self.classList.add(c); else self.classList.remove(c); return v; },
      replace: (a, b) => { if (names().includes(a)) put(names().map((x) => (x === a ? b : x))); },
      [Symbol.iterator]: () => names()[Symbol.iterator](),
      get length() { return names().length; },
      get value() { return names().join(' '); },
    };
    this.hidden = false; this.disabled = false; this.value = ''; this.scrollTop = 0; this.scrollLeft = 0; this.checked = false; this.tabIndex = 0;
    this.width = 300; this.height = 300;
  }
  get className() { return this.attrs.get('class') ?? ''; } set className(v) { this.attrs.set('class', String(v)); }
  get id() { return this.attrs.get('id') ?? ''; } set id(v) { this.attrs.set('id', String(v)); }
  get children() { return this.childNodes.filter((n) => n instanceof Element); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] ?? null; } get lastChild() { return this.childNodes.at(-1) ?? null; }
  get firstElementChild() { return this.children[0] ?? null; } get lastElementChild() { return this.children.at(-1) ?? null; }
  get nextElementSibling() { const s = this.parentElement?.children; return s ? s[s.indexOf(this) + 1] ?? null : null; }
  get previousElementSibling() { const s = this.parentElement?.children; return s ? s[s.indexOf(this) - 1] ?? null : null; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; if (v !== null && v !== undefined && v !== '') this.append(String(v)); }
  get innerText() { return this.textContent; } set innerText(v) { this.textContent = v; }
  get innerHTML() { return this.childNodes.map((c) => (c instanceof Text ? c.data : c.outerHTML)).join(''); }
  set innerHTML(h) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; for (const n of parseHTML(String(h))) this._insert(this.childNodes.length, [n]); }
  get outerHTML() { return `<${this.localName}${[...this.attrs].map(([k, v]) => ` ${k}="${v}"`).join('')}>${this.innerHTML}</${this.localName}>`; }
  _insert(i, list) { for (let n of list) { if (n === null || n === undefined) n = String(n); if (!(n instanceof Node)) n = new Text(n); if (n instanceof Fragment) { const kids = [...n.childNodes]; n.childNodes = []; this._insert(i, kids); i += kids.length; continue; } if (n.parentNode) { const p = n.parentNode; const at = p.childNodes.indexOf(n); n.remove(); if (p === this && at < i) i--; } this.childNodes.splice(i++, 0, n); n.parentNode = this; } }
  append(...n) { this._insert(this.childNodes.length, n); }
  appendChild(n) { this._insert(this.childNodes.length, [n]); return n; }
  prepend(...n) { this._insert(0, n); }
  insertBefore(n, ref) { this._insert(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, [n]); return n; }
  removeChild(n) { n.remove(); return n; }
  replaceChild(a, b) { b.replaceWith(a); return b; }
  replaceChildren(...n) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...n); }
  insertAdjacentHTML(pos, h) { const ns = parseHTML(String(h)); this._adj(pos, ns); }
  insertAdjacentElement(pos, e) { this._adj(pos, [e]); return e; }
  insertAdjacentText(pos, t) { this._adj(pos, [new Text(t)]); }
  _adj(pos, ns) { if (pos === 'beforeend') this.append(...ns); else if (pos === 'afterbegin') this.prepend(...ns); else if (pos === 'beforebegin') this.before(...ns); else this.after(...ns); }
  setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'style') this.style.cssText = v; if (k === 'hidden') this.hidden = true; if (k === 'disabled') this.disabled = true; }
  setAttributeNS(_, k, v) { this.setAttribute(k, v); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  hasAttribute(k) { return this.attrs.has(k) || (k === 'hidden' && this.hidden) || (k === 'disabled' && this.disabled); }
  removeAttribute(k) { this.attrs.delete(k); if (k === 'hidden') this.hidden = false; if (k === 'disabled') this.disabled = false; if (k === 'style') this.style.cssText = ''; }
  toggleAttribute(k, on) { const v = on === undefined ? !this.hasAttribute(k) : on; if (v) this.setAttribute(k, ''); else this.removeAttribute(k); return v; }
  addEventListener(k, f) { (this.listeners[k] ??= []).push(f); }
  removeEventListener(k, f) { this.listeners[k] = (this.listeners[k] ?? []).filter((x) => x !== f); }
  dispatchEvent(ev) { for (let e = this; e; e = e.parentNode) { for (const f of [...(e.listeners?.[ev.type] ?? [])]) (typeof f === 'function' ? f : f.handleEvent.bind(f)).call(e, ev); if (typeof e['on' + ev.type] === 'function') e['on' + ev.type](ev); if (ev.stopped) break; } return true; }
  click() { if (this.disabled) return; this.dispatchEvent({ type: 'click', target: this, currentTarget: this, preventDefault() {}, stopPropagation() { this.stopped = true; }, clientX: 0, clientY: 0, pointerType: 'mouse' }); }
  focus() { document.activeElement = this; } blur() { if (document.activeElement === this) document.activeElement = document.body; }
  scrollIntoView() {} scrollTo() {} scrollBy() {} setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  select() {} setSelectionRange() {} reset() {} submit() {} showModal() {} close() {} play() { return Promise.resolve(); } pause() {} load() {}
  getContext() { return (this._ctx ??= Object.assign(ctxProxy(), { canvas: this })); }
  toDataURL() { return 'data:,'; } toBlob(f) { f(null); }
  getBoundingClientRect() { const u = this.uid % 7; const w = this.localName === 'canvas' ? 300 : 40; const h = w; const x = 20 + u * 45; const y = 100 + u * 30; return { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h, x, y }; }
  getClientRects() { return [this.getBoundingClientRect()]; }
  get offsetWidth() { return this.getBoundingClientRect().width; } get offsetHeight() { return this.getBoundingClientRect().height; } get offsetLeft() { return 20; } get offsetTop() { return 100; } get offsetParent() { return this.parentElement; }
  get clientWidth() { return this.offsetWidth; } get clientHeight() { return this.offsetHeight; } get clientLeft() { return 0; } get clientTop() { return 0; }
  get scrollHeight() { return this.offsetHeight; } get scrollWidth() { return this.offsetWidth; }
  getTotalLength() { return 100; } getPointAtLength(l) { return { x: l, y: 0 }; } getBBox() { return { x: 0, y: 0, width: 40, height: 40 }; } getScreenCTM() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse() { return this; } }; } createSVGPoint() { return { x: 0, y: 0, matrixTransform() { return { x: 0, y: 0 }; } }; }
  animate(frames, opts) { const a = { el: this, frames, opts: typeof opts === 'number' ? { duration: opts } : { ...opts }, at: clock.p, cancelled: false, onfinish: null, playState: 'running', currentTime: 0, finished: new Promise(() => {}), cancel() { a.cancelled = true; }, finish() { a.onfinish?.(); }, play() {}, pause() {}, reverse() {}, addEventListener() {}, effect: { getTiming: () => a.opts, updateTiming() {} } }; animated.push(a); return a; }
  getAnimations() { return []; }
  cloneNode(deep) { const e = new this.constructor(this.localName); for (const [k, v] of this.attrs) e.setAttribute(k, v); e.style.cssText = this.style.cssText; if (deep) for (const c of this.childNodes) e.append(c.cloneNode(true)); return e; }
  querySelectorAll(sel) { const list = parseSelectorList(sel); const out = []; const walk = (e) => { for (const c of e.childNodes) if (c instanceof Element) { if (list.some((s) => matchComplex(c, s, this))) out.push(c); walk(c); } }; walk(this); return out; }
  querySelector(sel) { const list = parseSelectorList(sel); const walk = (e) => { for (const c of e.childNodes) if (c instanceof Element) { if (list.some((s) => matchComplex(c, s, this))) return c; const r = walk(c); if (r) return r; } return null; }; return walk(this); }
  getElementsByClassName(c) { return this.querySelectorAll('.' + c); } getElementsByTagName(t) { return this.querySelectorAll(t); }
  matches(sel) { return parseSelectorList(sel).some((s) => matchComplex(this, s, this)); }
  closest(sel) { const list = parseSelectorList(sel); for (let e = this; e instanceof Element; e = e.parentNode) if (list.some((s) => matchComplex(e, s, this))) return e; return null; }
  get classNames() { return this.className; }
  *walk() { yield this; for (const c of this.childNodes) if (c instanceof Element) yield* c.walk(); }
  get options() { return this.querySelectorAll('option'); }
  get selectedIndex() { return 0; } set selectedIndex(v) {}
  get files() { return []; }
  get content() { return this; }
}
export class Fragment extends Element { constructor() { super('#fragment'); } }

export function parseHTML(h) {
  const top = { childNodes: [], push(n) { this.childNodes.push(n); } };
  const stack = [];
  const add = (n) => { const p = stack.at(-1); if (p) p.append(n); else top.childNodes.push(n); };
  const re = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?|\s*\/(?!>))*)\s*(\/?)>/g;
  let last = 0; let m;
  while ((m = re.exec(h))) {
    if (m.index > last) add(new Text(unent(h.slice(last, m.index))));
    last = re.lastIndex;
    if (m[1]) { const k = m[1].toLowerCase(); for (let i = stack.length - 1; i >= 0; i--) if (stack[i].localName.toLowerCase() === k) { stack.length = i; break; } continue; }
    if (!m[2]) continue;
    const e = new Element(m[2]);
    for (const a of (m[3] ?? '').matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) e.setAttribute(a[1], unent(a[2] ?? a[3] ?? a[4] ?? ''));
    add(e);
    if (!m[4] && !VOID.has(m[2].toLowerCase())) stack.push(e);
  }
  if (last < h.length) add(new Text(unent(h.slice(last))));
  for (const n of top.childNodes) n.parentNode = null;
  return top.childNodes;
}

/* ---------- 選び先の判定 ---------- */
const selCache = new Map();
export function splitTop(s, ch) { const out = []; let d = 0; let q = null; let buf = ''; for (const c of s) { if (q) { if (c === q) q = null; buf += c; continue; } if (c === '"' || c === "'") { q = c; buf += c; continue; } if (c === '(' || c === '[') d++; if (c === ')' || c === ']') d--; if (c === ch && !d) { out.push(buf); buf = ''; } else buf += c; } out.push(buf); return out; }
export function parseSelectorList(text) {
  if (selCache.has(text)) return selCache.get(text);
  const v = splitTop(text, ',').map((x) => parseComplex(x.trim()));
  selCache.set(text, v);
  return v;
}
function parseComplex(s) {
  // [{ comb, cmp }] 右端が当てる物
  const parts = []; let comb = ' '; let i = 0;
  while (i < s.length) {
    const ws = /^\s*([>+~])\s*|^\s+/.exec(s.slice(i));
    if (ws) { comb = ws[1] ?? (parts.length ? ' ' : comb); i += ws[0].length; if (i >= s.length) break; if (ws[1]) comb = ws[1]; }
    let d = 0; let q = null; let j = i;
    for (; j < s.length; j++) { const c = s[j]; if (q) { if (c === q) q = null; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--; else if (!d && /[\s>+~]/.test(c)) break; }
    parts.push({ comb: parts.length ? comb : (comb === ' ' ? null : comb), cmp: parseCompound(s.slice(i, j)) });
    comb = ' '; i = j;
  }
  parts.pseudo = parts.at(-1)?.cmp.pseudoEl ?? null;
  parts.spec = parts.reduce((a, p) => [a[0] + p.cmp.spec[0], a[1] + p.cmp.spec[1], a[2] + p.cmp.spec[2]], [0, 0, 0]);
  return parts;
}
const compCache = new Map();
function parseCompound(s) {
  if (compCache.has(s)) return compCache.get(s);
  const c = { tag: null, ids: [], cls: [], attr: [], ps: [], pseudoEl: null, spec: [0, 0, 0] };
  let i = 0;
  const ident = () => { const m = /^(?:[\w\u0080-\uffff-]|\\.)+/.exec(s.slice(i)); if (!m) throw new Error(`selector: ${s} @${i}`); i += m[0].length; return m[0].replace(/\\(.)/g, '$1'); };
  while (i < s.length) {
    const ch = s[i];
    if (ch === '*') { i++; continue; }
    if (ch === '.') { i++; c.cls.push(ident()); c.spec[1]++; continue; }
    if (ch === '#') { i++; c.ids.push(ident()); c.spec[0]++; continue; }
    if (ch === '[') { const j = s.indexOf(']', i); const m = /^\[\s*([\w:-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+))\s*(i)?)?\s*\]$/.exec(s.slice(i, j + 1)); if (!m) throw new Error('attr ' + s); c.attr.push({ k: m[1], op: m[2] ?? null, v: m[3] ?? m[4] ?? m[5] ?? null }); c.spec[1]++; i = j + 1; continue; }
    if (ch === ':') {
      const el = s[i + 1] === ':'; i += el ? 2 : 1;
      const name = ident(); let arg = null;
      if (s[i] === '(') { let d = 0; let j = i; for (; j < s.length; j++) { if (s[j] === '(') d++; if (s[j] === ')') { d--; if (!d) break; } } arg = s.slice(i + 1, j); i = j + 1; }
      if (el || ['before', 'after', 'first-line', 'first-letter'].includes(name)) { c.pseudoEl = name; c.spec[2]++; continue; }
      if (name === 'not' || name === 'is' || name === 'has' || name === 'where') {
        const list = parseSelectorList(arg);
        c.ps.push({ name, list });
        if (name !== 'where') { const best = list.map((x) => x.spec).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0]; c.spec = c.spec.map((v, k) => v + best[k]); }
        continue;
      }
      c.ps.push({ name, arg }); c.spec[1]++; continue;
    }
    c.tag = ident().toLowerCase(); c.spec[2]++;
  }
  compCache.set(s, c);
  return c;
}
function nth(arg, idx) { const a = arg.trim(); if (a === 'odd') return idx % 2 === 1; if (a === 'even') return idx % 2 === 0; const m = /^([+-]?\d*)n\s*(?:([+-])\s*(\d+))?$/.exec(a); if (!m) return idx === Number(a); const k = m[1] === '' || m[1] === '+' ? 1 : m[1] === '-' ? -1 : Number(m[1]); const b = m[3] ? (m[2] === '-' ? -1 : 1) * Number(m[3]) : 0; if (!k) return idx === b; const n = (idx - b) / k; return n >= 0 && Number.isInteger(n); }
function matchCompound(e, c, scope) {
  if (c.tag && e.localName.toLowerCase() !== c.tag) return false;
  for (const x of c.ids) if (e.id !== x) return false;
  if (c.cls.length) { const names = e.className.split(/\s+/); for (const x of c.cls) if (!names.includes(x)) return false; }
  for (const a of c.attr) {
    if (!e.hasAttribute(a.k)) return false;
    if (!a.op) continue;
    const v = e.getAttribute(a.k) ?? '';
    if (a.op === '=' && v !== a.v) return false;
    if (a.op === '^=' && !v.startsWith(a.v)) return false;
    if (a.op === '$=' && !v.endsWith(a.v)) return false;
    if (a.op === '*=' && !v.includes(a.v)) return false;
    if (a.op === '~=' && !v.split(/\s+/).includes(a.v)) return false;
  }
  for (const p of c.ps) {
    const sib = () => e.parentNode?.childNodes.filter((n) => n instanceof Element) ?? [e];
    switch (p.name) {
      case 'not': if (p.list.some((s) => matchComplex(e, s, scope))) return false; break;
      case 'is': case 'where': if (!p.list.some((s) => matchComplex(e, s, scope))) return false; break;
      case 'has': if (!p.list.some((s) => hasRel(e, s))) return false; break;
      case 'first-child': if (sib()[0] !== e) return false; break;
      case 'last-child': if (sib().at(-1) !== e) return false; break;
      case 'only-child': if (sib().length !== 1) return false; break;
      case 'nth-child': if (!nth(p.arg, sib().indexOf(e) + 1)) return false; break;
      case 'nth-last-child': if (!nth(p.arg, sib().length - sib().indexOf(e))) return false; break;
      case 'first-of-type': if (sib().filter((x) => x.localName === e.localName)[0] !== e) return false; break;
      case 'last-of-type': if (sib().filter((x) => x.localName === e.localName).at(-1) !== e) return false; break;
      case 'nth-of-type': if (!nth(p.arg, sib().filter((x) => x.localName === e.localName).indexOf(e) + 1)) return false; break;
      case 'empty': if (e.childNodes.length) return false; break;
      case 'root': if (e !== document.documentElement) return false; break;
      case 'scope': if (e !== scope) return false; break;
      case 'disabled': if (!e.disabled) return false; break;
      case 'enabled': if (e.disabled) return false; break;
      case 'checked': if (!e.checked) return false; break;
      case 'focus': case 'focus-visible': case 'focus-within': case 'hover': case 'active': case 'target': case 'placeholder-shown': return false;
      default: return false;
    }
  }
  return true;
}
function hasRel(e, s) {
  const first = s[0].comb ?? ' ';
  const pool = first === '>' ? e.children : first === '+' ? [e.nextElementSibling].filter(Boolean) : first === '~' ? (e.parentElement?.children ?? []).slice((e.parentElement?.children ?? []).indexOf(e) + 1) : [...e.walk()].slice(1);
  if (s.length === 1) return pool.some((x) => matchCompound(x, s[0].cmp, e));
  // 複数段: 最後の部品が e の中にあり、先頭が pool にあるか（ざっくり）
  return [...e.walk()].slice(1).some((x) => matchComplex(x, Object.assign(s.map((p, i) => (i ? p : { ...p, comb: null })), { pseudo: s.pseudo, spec: s.spec }), e));
}
export function matchComplex(e, s, scope) {
  const at = (el, i) => {
    if (!matchCompound(el, s[i].cmp, scope)) return false;
    if (i === 0) return true;
    const comb = s[i].comb;
    if (comb === '>') return el.parentNode instanceof Element && at(el.parentNode, i - 1);
    if (comb === '+') return !!el.previousElementSibling && at(el.previousElementSibling, i - 1);
    if (comb === '~') { for (let p = el.previousElementSibling; p; p = p.previousElementSibling) if (at(p, i - 1)) return true; return false; }
    for (let p = el.parentNode; p instanceof Element; p = p.parentNode) if (at(p, i - 1)) return true;
    return false;
  };
  return at(e, s.length - 1);
}

/* ---------- 部屋（document・window） ---------- */
export function installDom({ media = () => false } = {}) {
  const doc = new Element('#document');
  doc.documentElement = new Element('html');
  doc.body = new Element('body');
  doc.head = new Element('head');
  doc.documentElement.append(doc.head, doc.body);
  Object.assign(doc, {
    createElement: (t) => new Element(t), createElementNS: (_, t) => new Element(t), createTextNode: (t) => new Text(t), createDocumentFragment: () => new Fragment(),
    getElementById: (id) => doc.documentElement.querySelector('#' + id), elementFromPoint: () => null, elementsFromPoint: () => [],
    hidden: false, visibilityState: 'visible', activeElement: null, title: '', fonts: { load: () => Promise.resolve([]), ready: Promise.resolve(), check: () => true, addEventListener() {} }, readyState: 'complete', cookie: '',
  });
  doc.querySelector = (s) => doc.documentElement.querySelector(s);
  doc.querySelectorAll = (s) => doc.documentElement.querySelectorAll(s);
  globalThis.document = doc;
  const win = new Element('#window');
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
  const g = {
    window: globalThis, Node, Text, Element, HTMLElement: Element, SVGElement: Element, HTMLCanvasElement: Element, HTMLInputElement: Element, HTMLButtonElement: Element, DocumentFragment: Fragment,
    matchMedia: (q) => ({ matches: !!media(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
    getComputedStyle: (e) => new Proxy({}, { get: (_, k) => (k === 'getPropertyValue' ? (n) => e.style.getPropertyValue(n) : typeof k === 'string' ? (e.style?.[k] || '0px') : undefined) }),
    localStorage: store(), sessionStorage: store(), innerWidth: 390, innerHeight: 844, devicePixelRatio: 2, scrollX: 0, scrollY: 0, pageYOffset: 0,
    scrollTo() {}, scrollBy() {}, addEventListener: (k, f) => win.addEventListener(k, f), removeEventListener: (k, f) => win.removeEventListener(k, f), dispatchEvent: (e) => win.dispatchEvent(e),
    ResizeObserver: class { observe() {} disconnect() {} unobserve() {} }, IntersectionObserver: class { observe() {} disconnect() {} unobserve() {} }, MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } },
    Image: class extends Element { constructor() { super('img'); this.complete = true; this.naturalWidth = 100; this.naturalHeight = 100; } decode() { return Promise.resolve(); } }, Path2D: class { addPath() {} moveTo() {} lineTo() {} closePath() {} arc() {} rect() {} ellipse() {} quadraticCurveTo() {} bezierCurveTo() {} roundRect() {} },
    DOMMatrix: class {}, OffscreenCanvas: class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return ctxProxy(); } },
    screen: { orientation: { type: 'portrait-primary', addEventListener() {} }, width: 390, height: 844 }, history: { state: null, pushState() {}, replaceState() {}, back() {} },
    location: { href: 'http://localhost/', search: '', hash: '', origin: 'http://localhost', pathname: '/', reload() {} }, CSS: { escape: (s) => s, supports: () => true },
    confirm: () => true, alert() {}, queueMicrotask: (f) => { micro.push(f); },
  };
  for (const [k, v] of Object.entries(g)) { try { Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); } catch { /* 書けないものは飛ばす */ } }
  try { Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'x', maxTouchPoints: 0, vibrate() {}, language: 'ja', onLine: true, platform: 'Win32' }, configurable: true, writable: true }); } catch { /* そのまま */ }
  return { doc, win };
}
export const micro = [];
export function flushMicro() { let k = 0; while (micro.length && k++ < 1000) { const f = micro.shift(); try { f(); } catch (e) { errors.push(e); } } }
