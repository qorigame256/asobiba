import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
// 2026-12-24 の点検の直し（組 I）の確認（tenken1224-i-logic.mjs）が使う、自分用の小さな DOM と、本物の main.js を動かす部品。単独では動かさない。
// 自分用の小さな DOM。入れ子の HTML を読める・泡立ちと捕まえ（capture）・つながっているか・CSS の選び（よく使う分）・仮の時計・タイマー・描き替え。
export const clock = { t: 1_000_000 };
const VOID = new Set(['br', 'img', 'input', 'hr', 'meta', 'link', 'source', 'area', 'col', 'wbr']);
const dec = (s) => s.replace(/&(amp|lt|gt|quot|nbsp|#39|#x27);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: '\u00a0', '#39': "'", '#x27': "'" }[k]));
const camel = (k) => k.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const kebab = (k) => k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

export class Nd { // 文字も要素も
  constructor() { this.parentNode = null; }
  get parentElement() { return this.parentNode instanceof El ? this.parentNode : null; }
  get isConnected() { let e = this; while (e.parentNode) e = e.parentNode; return e === rootDoc; }
  remove() { const p = this.parentNode; if (p) { p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; } }
  replaceWith(...a) { const p = this.parentNode; if (!p) return; const i = p.childNodes.indexOf(this); this.remove(); p._ins(i, a); }
  before(...a) { const p = this.parentNode; if (p) p._ins(p.childNodes.indexOf(this), a); }
  after(...a) { const p = this.parentNode; if (p) p._ins(p.childNodes.indexOf(this) + 1, a); }
  get nextSibling() { const a = this.parentNode?.childNodes ?? []; return a[a.indexOf(this) + 1] ?? null; }
  get previousSibling() { const a = this.parentNode?.childNodes ?? []; return a[a.indexOf(this) - 1] ?? null; }
}
export class Tx extends Nd {
  constructor(t) { super(); this.data = String(t); }
  get nodeType() { return 3; }
  get textContent() { return this.data; } set textContent(v) { this.data = String(v); }
  get nodeValue() { return this.data; } set nodeValue(v) { this.data = String(v); }
  cloneNode() { return new Tx(this.data); }
}
const ctx2d = () => {
  const grad = { addColorStop() {} };
  return new Proxy({ measureText: (t) => ({ width: String(t).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }), createLinearGradient: () => grad, createRadialGradient: () => grad, createConicGradient: () => grad, createPattern: () => ({ setTransform() {} }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(4, (w | 0) * (h | 0) * 4)), width: w, height: h }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }), getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }), isPointInPath: () => false },
  { get: (t, k) => (k in t ? t[k] : k === Symbol.toPrimitive ? () => 0 : () => undefined), set: (t, k, v) => { t[k] = v; return true; } });
};
export class El extends Nd {
  constructor(tag, ns = '') {
    super();
    this.localName = String(tag).toLowerCase(); this.tagName = ns ? String(tag) : String(tag).toUpperCase(); this.namespaceURI = ns;
    this.childNodes = []; this.attrs = {}; this.L = {}; this._st = {}; this.scrollLeft = 0; this.scrollTop = 0;
    const self = this;
    this.style = new Proxy(this._st, { get: (t, k) => (k === 'setProperty' ? (a, b) => { t[a] = String(b); } : k === 'removeProperty' ? (a) => { delete t[a]; delete t[camel(a)]; } : k === 'getPropertyValue' ? (a) => t[a] ?? t[camel(a)] ?? '' : k === 'cssText' ? Object.entries(t).map(([x, y]) => `${kebab(x)}:${y}`).join(';') : t[k] ?? ''), set: (t, k, v) => { if (k === 'cssText') { for (const x of Object.keys(t)) delete t[x]; for (const p of String(v).split(';')) { const i = p.indexOf(':'); if (i > 0) t[camel(p.slice(0, i).trim())] = p.slice(i + 1).trim(); } } else t[k] = v; return true; } });
    this.dataset = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? self.attrs['data-' + kebab(k)] : undefined), set: (_, k, v) => { self.attrs['data-' + kebab(k)] = String(v); return true; }, deleteProperty: (_, k) => { delete self.attrs['data-' + kebab(k)]; return true; }, has: (_, k) => 'data-' + kebab(String(k)) in self.attrs, ownKeys: () => Object.keys(self.attrs).filter((x) => x.startsWith('data-')).map((x) => camel(x.slice(5))), getOwnPropertyDescriptor: (_, k) => ({ value: self.attrs['data-' + kebab(String(k))], enumerable: true, configurable: true }) });
    const list = () => (self.attrs.class ?? '').split(/\s+/).filter(Boolean);
    const put = (a) => { self.attrs.class = a.join(' '); };
    this.classList = { contains: (c) => list().includes(c), add: (...c) => put([...new Set([...list(), ...c])]), remove: (...c) => put(list().filter((x) => !c.includes(x))), toggle: (c, on) => { const w = on === undefined ? !list().includes(c) : !!on; if (w) put([...new Set([...list(), c])]); else put(list().filter((x) => x !== c)); return w; }, replace: (a, b) => put(list().map((x) => (x === a ? b : x))), [Symbol.iterator]: () => list()[Symbol.iterator](), get length() { return list().length; }, item: (i) => list()[i] ?? null, forEach: (f) => list().forEach(f), toString: () => list().join(' ') };
  }
  get nodeType() { return this.localName === '#fragment' ? 11 : 1; } get nodeName() { return this.tagName; } get ownerDocument() { return globalThis.document; }
  get className() { return this.namespaceURI ? { baseVal: this.attrs.class ?? '', toString: () => this.attrs.class ?? '' } : this.attrs.class ?? ''; } set className(v) { this.attrs.class = String(v); }
  get id() { return this.attrs.id ?? ''; } set id(v) { this.attrs.id = String(v); }
  get children() { return this.childNodes.filter((c) => c instanceof El); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] ?? null; } get lastChild() { return this.childNodes.at(-1) ?? null; }
  get firstElementChild() { return this.children[0] ?? null; } get lastElementChild() { return this.children.at(-1) ?? null; }
  get nextElementSibling() { const a = this.parentNode?.children ?? []; return a[a.indexOf(this) + 1] ?? null; }
  get previousElementSibling() { const a = this.parentNode?.children ?? []; return a[a.indexOf(this) - 1] ?? null; }
  hasChildNodes() { return this.childNodes.length > 0; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(t) { this._clear(); if (String(t ?? '') !== '') this._ins(0, [String(t)]); }
  get innerText() { return this.textContent; } set innerText(t) { this.textContent = t; }
  get innerHTML() { return this.childNodes.map(ser).join(''); }
  set innerHTML(h) { this._clear(); this._ins(0, parse(String(h), this.namespaceURI)); }
  get outerHTML() { return ser(this); }
  _clear() { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; }
  _ins(i, a) {
    const flat = [];
    for (const x of a) { if (x === null || x === undefined) { flat.push(new Tx(String(x))); continue; } if (x instanceof El && x.nodeType === 11) flat.push(...x.childNodes.slice()); else flat.push(x instanceof Nd ? x : new Tx(x)); }
    for (const x of flat) { if (x.parentNode) { if (x.parentNode === this && this.childNodes.indexOf(x) < i) i -= 1; x.remove(); } }
    this.childNodes.splice(i, 0, ...flat); for (const x of flat) x.parentNode = this;
  }
  append(...a) { this._ins(this.childNodes.length, a); } prepend(...a) { this._ins(0, a); }
  appendChild(c) { this._ins(this.childNodes.length, [c]); return c; }
  insertBefore(c, r) { this._ins(r ? this.childNodes.indexOf(r) : this.childNodes.length, [c]); return c; }
  removeChild(c) { c.remove(); return c; } replaceChild(n, o) { o.replaceWith(n); return o; }
  replaceChildren(...a) { this._clear(); this._ins(0, a); }
  insertAdjacentHTML(w, h) { this._adj(w, parse(String(h), this.namespaceURI)); }
  insertAdjacentElement(w, e) { this._adj(w, [e]); return e; }
  insertAdjacentText(w, t) { this._adj(w, [new Tx(t)]); }
  _adj(w, a) { if (w === 'beforeend') this.append(...a); else if (w === 'afterbegin') this.prepend(...a); else if (w === 'beforebegin') this.before(...a); else this.after(...a); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'style') this.style.cssText = v; } setAttributeNS(_, k, v) { this.setAttribute(k, v); }
  getAttribute(k) { return k === 'style' ? this.style.cssText : this.attrs[k] ?? null; } removeAttribute(k) { delete this.attrs[k]; } hasAttribute(k) { return k in this.attrs; }
  toggleAttribute(k, on = !(k in this.attrs)) { if (on) this.attrs[k] = ''; else delete this.attrs[k]; return on; }
  getAttributeNames() { return Object.keys(this.attrs); }
  addEventListener(t, f, o) { (this.L[t] ??= []).push({ f, cap: o === true || !!o?.capture, once: !!o?.once, sig: o?.signal }); }
  removeEventListener(t, f) { if (this.L[t]) this.L[t] = this.L[t].filter((x) => x.f !== f); }
  dispatchEvent(e) { return !fire(this, e.type, e).defaultPrevented; }
  contains(x) { for (let e = x; e; e = e.parentNode) if (e === this) return true; return false; }
  *walk() { for (const c of this.childNodes) if (c instanceof El) { yield c; yield* c.walk(); } }
  querySelectorAll(sel) { const m = compile(sel); const out = []; for (const e of this.walk()) if (m(e, this)) out.push(e); return out; }
  querySelector(sel) { const m = compile(sel); for (const e of this.walk()) if (m(e, this)) return e; return null; }
  getElementsByClassName(c) { return this.querySelectorAll('.' + c); } getElementsByTagName(t) { return this.querySelectorAll(t); }
  matches(sel) { return compile(sel)(this, this); } closest(sel) { const m = compile(sel); for (let e = this; e instanceof El; e = e.parentNode) if (m(e, this)) return e; return null; }
  cloneNode(deep) { const e = new El(this.localName, this.namespaceURI); e.tagName = this.tagName; e.attrs = { ...this.attrs }; Object.assign(e._st, this._st); if (deep) for (const c of this.childNodes) e.append(c.cloneNode(true)); return e; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 300, bottom: 300, width: 300, height: 300, x: 0, y: 0 }; }
  getClientRects() { return [this.getBoundingClientRect()]; } getBBox() { return { x: 0, y: 0, width: 10, height: 10 }; } getTotalLength() { return 100; } getPointAtLength() { return { x: 0, y: 0 }; }
  getScreenCTM() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse() { return this; } }; } createSVGPoint() { return { x: 0, y: 0, matrixTransform() { return this; } }; }
  get offsetWidth() { return 300; } get offsetHeight() { return 300; } get clientWidth() { return 300; } get clientHeight() { return 300; } get scrollWidth() { return 300; } get scrollHeight() { return 300; } get offsetLeft() { return 0; } get offsetTop() { return 0; } get offsetParent() { return this.parentElement; }
  getContext() { return (this._ctx ??= Object.assign(ctx2d(), { canvas: this })); } toDataURL() { return 'data:,'; } toBlob(f) { f(null); }
  setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  focus() { document.activeElement = this; } blur() { if (document.activeElement === this) document.activeElement = document.body; } select() {} setSelectionRange() {} click() { fire(this, 'click', { detail: 0 }); }
  animate() { return { cancel() {}, finish() {}, pause() {}, play() {}, finished: new Promise(() => {}), onfinish: null, currentTime: 0, playState: 'running', effect: {}, addEventListener() {} }; }
  getAnimations() { return []; } scrollIntoView() {} scrollTo() {} scrollBy() {} scroll() {} showPopover() {} hidePopover() {}
}
for (const k of ['type', 'title', 'href', 'src', 'alt', 'name', 'htmlFor', 'max', 'min', 'step', 'placeholder', 'autocomplete', 'inputMode', 'enterKeyHint', 'lang', 'role']) Object.defineProperty(El.prototype, k, { get() { return this.attrs[k.toLowerCase()] ?? ''; }, set(v) { this.attrs[k.toLowerCase()] = String(v); }, configurable: true });
for (const k of ['disabled', 'hidden', 'checked', 'open', 'selected', 'readOnly', 'draggable', 'autofocus', 'inert', 'required']) Object.defineProperty(El.prototype, k, { get() { return k.toLowerCase() in this.attrs; }, set(v) { if (v) this.attrs[k.toLowerCase()] = ''; else delete this.attrs[k.toLowerCase()]; }, configurable: true });
Object.defineProperty(El.prototype, 'value', { get() { if (this._val !== undefined) return this._val; if (this.localName === 'select') { const os = this.querySelectorAll('option'); const o = os.find((x) => x.selected) ?? os[0]; return o ? o.attrs.value ?? o.textContent : ''; } return this.attrs.value ?? (this.localName === 'option' ? this.textContent : ''); }, set(v) { this._val = String(v); }, configurable: true });
Object.defineProperty(El.prototype, 'tabIndex', { get() { return Number(this.attrs.tabindex ?? -1); }, set(v) { this.attrs.tabindex = String(v); }, configurable: true });
for (const k of ['width', 'height']) Object.defineProperty(El.prototype, k, { get() { return Number(this.attrs[k] ?? 300); }, set(v) { this.attrs[k] = String(v); }, configurable: true });
Object.defineProperty(El.prototype, 'options', { get() { return this.querySelectorAll('option'); }, configurable: true });

const ser = (n) => (n instanceof Tx ? n.data.replace(/&/g, '&amp;').replace(/</g, '&lt;') : `<${n.localName}${Object.entries(n.attrs).map(([k, v]) => ` ${k}="${v}"`).join('')}${Object.keys(n._st).length && !('style' in n.attrs) ? ` style="${n.style.cssText}"` : ''}>${n.childNodes.map(ser).join('')}</${n.localName}>`);
function parse(h, ns0) {
  const out = []; const stack = [];
  const put = (n) => { const top = stack.at(-1); if (top) top._ins(top.childNodes.length, [n]); else out.push(n); };
  const re = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w-]*)\s*>|<([a-zA-Z][\w-]*)((?:\s+[^\s=/>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?|\s+)*)\s*(\/?)>|([^<]+|<)/g;
  for (const m of h.matchAll(re)) {
    if (m[1]) { const k = m[1].toLowerCase(); const i = stack.findLastIndex((e) => e.localName === k); if (i >= 0) stack.length = i; } else if (m[2]) {
      const top = stack.at(-1); const ns = m[2].toLowerCase() === 'svg' || top?.namespaceURI || (!top && ns0) ? 'http://www.w3.org/2000/svg' : '';
      const e = new El(m[2], ns);
      for (const a of (m[3] ?? '').matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) e.setAttribute(a[1], dec(a[2] ?? a[3] ?? a[4] ?? ''));
      put(e); if (!m[4] && !VOID.has(e.localName)) stack.push(e);
    } else if (m[5]) put(new Tx(dec(m[5])));
  }
  return out;
}
/* ---------- CSS の選び ---------- */
const cache = new Map();
const split = (s, ch) => { const out = []; let d = 0, q = '', cur = ''; for (const c of s) { if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--; if (c === ch && !d && !q) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; };
export function compile(sel) { let f = cache.get(sel); if (!f) { const parts = split(sel, ',').map((x) => one(x.trim())); f = (e, scope) => parts.some((p) => p(e, scope)); cache.set(sel, f); } return f; }
function one(sel) {
  const toks = []; let i = 0; let comb = '';
  while (i < sel.length) {
    const ws = /^\s*([>+~])\s*|^\s+/.exec(sel.slice(i));
    if (ws) { comb = ws[1] ?? ' '; i += ws[0].length; continue; }
    let j = i, d = 0, q = '';
    for (; j < sel.length; j++) { const c = sel[j]; if (q) { if (c === q) q = ''; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === '(' || c === '[') d++; if (c === ')' || c === ']') d--; if (!d && /[\s>+~]/.test(c)) break; }
    toks.push({ comb, m: compound(sel.slice(i, j)) }); comb = ''; i = j;
  }
  const at = (k, e, scope) => {
    if (!toks[k].m(e, scope)) return false; if (k === 0) { const c = toks[0].comb; return !c || c === ' ' || (c === '>' && e.parentNode === scope); }
    const c = toks[k].comb;
    if (c === '>') return e.parentNode instanceof El && at(k - 1, e.parentNode, scope);
    if (c === '+') return !!e.previousElementSibling && at(k - 1, e.previousElementSibling, scope);
    if (c === '~') { for (let x = e.previousElementSibling; x; x = x.previousElementSibling) if (at(k - 1, x, scope)) return true; return false; }
    for (let x = e.parentNode; x instanceof El; x = x.parentNode) if (at(k - 1, x, scope)) return true; return false;
  };
  return (e, scope) => at(toks.length - 1, e, scope);
}
function compound(s) {
  const tests = []; let r = s;
  while (r) {
    let m;
    if ((m = /^\*/.exec(r))) { /* どれでも */ } else if ((m = /^[a-zA-Z][\w-]*/.exec(r))) { const t = m[0].toLowerCase(); tests.push((e) => e.localName === t.toLowerCase()); } else if ((m = /^\.([\w\u0080-\uffff-]+)/.exec(r))) { const c = m[1]; tests.push((e) => e.classList.contains(c)); } else if ((m = /^#([\w-]+)/.exec(r))) { const c = m[1]; tests.push((e) => e.id === c); } else if ((m = /^\[\s*([\w-]+)\s*(?:([~^$*|]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\s*\]/.exec(r))) { const [, k, op, a, b, c] = m; const v = a ?? b ?? c; tests.push((e) => { const x = e.getAttribute(k); if (x === null) return false; return !op || (op === '=' ? x === v : op === '^=' ? x.startsWith(v) : op === '$=' ? x.endsWith(v) : op === '*=' ? x.includes(v) : x.split(/\s+/).includes(v)); }); } else if ((m = /^::?([\w-]+)(\()?/.exec(r))) {
      let arg = ''; let len = m[0].length;
      if (m[2]) { let d = 1, j = len; for (; j < r.length && d; j++) { if (r[j] === '(') d++; if (r[j] === ')') d--; } arg = r.slice(len, j - 1); len = j; }
      const k = m[1];
      if (k === 'not') { const f = compile(arg); tests.push((e, sc) => !f(e, sc)); } else if (k === 'is' || k === 'where') { const f = compile(arg); tests.push((e, sc) => f(e, sc)); } else if (k === 'has') { tests.push((e) => !!e.querySelector(arg)); } else if (k === 'scope') tests.push((e, sc) => e === sc); else if (k === 'first-child') tests.push((e) => !e.previousElementSibling); else if (k === 'last-child') tests.push((e) => !e.nextElementSibling); else if (k === 'nth-child') tests.push((e) => { const i = e.parentNode.children.indexOf(e) + 1; const mm = /^\s*(\d+)\s*$/.exec(arg); if (mm) return i === Number(mm[1]); const q = /^\s*(\d*)n\s*(?:\+\s*(\d+))?\s*$/.exec(arg); if (q) return (i - Number(q[2] ?? 0)) % Number(q[1] || 1) === 0; return arg.trim() === 'odd' ? i % 2 === 1 : i % 2 === 0; }); else if (k === 'checked') tests.push((e) => e.checked); else if (k === 'disabled') tests.push((e) => e.disabled); else if (k === 'enabled') tests.push((e) => !e.disabled); else if (k === 'empty') tests.push((e) => !e.childNodes.length); else tests.push(() => false);
      r = r.slice(len); continue;
    } else throw new Error('読めない選び: ' + s);
    r = r.slice(m[0].length);
  }
  return (e, sc) => tests.every((t) => t(e, sc));
}
/* ---------- document と window ---------- */
export const rootDoc = new El('#document');
const html = new El('html'), head = new El('head'), body = new El('body');
rootDoc.append(html); html.append(head, body);
const win = new El('#window');
const timers = []; let tid = 0; const rafs = [];
Object.assign(rootDoc, { createElement: (t) => new El(t), createElementNS: (ns, t) => new El(t, ns), createTextNode: (t) => new Tx(t), createDocumentFragment: () => new El('#fragment'), documentElement: html, head, body, activeElement: body, visibilityState: 'visible', getElementById: (id) => rootDoc.querySelector('#' + id), elementFromPoint: () => null, elementsFromPoint: () => [], fonts: { ready: new Promise(() => {}), load: () => new Promise(() => {}), check: () => true, addEventListener() {} }, execCommand: () => false, getSelection: () => ({ removeAllRanges() {} }), hasFocus: () => true, createRange: () => ({ setStart() {}, setEnd() {}, getBoundingClientRect: () => ({ width: 0 }) }) });
Object.defineProperty(rootDoc, 'hidden', { value: false, writable: true }); rootDoc.title = '';
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
class Ev { constructor(type, init = {}) { Object.assign(this, { type, bubbles: true }, init); } preventDefault() { this.defaultPrevented = true; } stopPropagation() { this._stop = true; } stopImmediatePropagation() { this._stop = this._now = true; } }
export const mq = { reduce: false };
const G = {
  document: rootDoc, HTMLElement: El, Element: El, Node: Nd, SVGElement: El, HTMLInputElement: El, HTMLCanvasElement: El, Event: Ev, PointerEvent: Ev, MouseEvent: Ev, KeyboardEvent: Ev, CustomEvent: Ev,
  innerWidth: 390, innerHeight: 800, devicePixelRatio: 2, scrollX: 0, scrollY: 0, pageYOffset: 0, localStorage: store(), sessionStorage: store(), scrollTo() {}, scrollBy() {},
  matchMedia: (q) => ({ matches: /reduced-motion/.test(q) ? mq.reduce : false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {} }),
  getComputedStyle: (e) => new Proxy(e?._st ?? {}, { get: (t, k) => (k === 'getPropertyValue' ? (a) => t[a] ?? '' : t[k] ?? '') }),
  requestAnimationFrame: (f) => { rafs.push({ id: ++tid, f }); return tid; }, cancelAnimationFrame: (id) => { const i = rafs.findIndex((r) => r.id === id); if (i >= 0) rafs.splice(i, 1); },
  ResizeObserver: class { observe() {} disconnect() {} unobserve() {} }, MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } }, IntersectionObserver: class { observe() {} disconnect() {} unobserve() {} },
  Image: class extends El { constructor() { super('img'); } decode() { return new Promise(() => {}); } }, Path2D: class { constructor() { return new Proxy({}, { get: () => () => undefined }); } }, DOMMatrix: class { constructor() { return new Proxy({}, { get: () => () => this }); } }, OffscreenCanvas: class extends El { constructor() { super('canvas'); } },
  addEventListener: (...a) => win.addEventListener(...a), removeEventListener: (...a) => win.removeEventListener(...a), dispatchEvent: () => true, visualViewport: undefined, CSS: { escape: (s) => s, supports: () => true }, alert() {}, confirm: () => true,
};
for (const [k, v] of Object.entries(G)) Object.defineProperty(globalThis, k, { value: v, writable: true, configurable: true });
globalThis.window = globalThis;
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock.t, mark() {}, measure() {}, timeOrigin: 0 }, writable: true, configurable: true });
const D0 = 1.8e12; const RealDate = Date; RealDate.now = () => D0 + clock.t;
export const realSet = globalThis.setTimeout;
globalThis.setTimeout = (f, ms = 0, ...a) => { timers.push({ id: ++tid, f: typeof f === 'function' ? () => f(...a) : () => {}, at: clock.t + Math.max(0, Number(ms) || 0), k: tid }); return tid; };
globalThis.clearTimeout = (id) => { const i = timers.findIndex((x) => x.id === id); if (i >= 0) timers.splice(i, 1); };
globalThis.setInterval = (f, ms) => { const id = ++tid; const step = Math.max(4, ms); const go = () => { const i = timers.findIndex((x) => x.id === id); if (i < 0) timers.push({ id, f: run, at: clock.t + step, k: ++tid, iv: true }); }; const run = () => { timers.push({ id, f: run, at: clock.t + step, k: ++tid, iv: true }); f(); }; go(); return id; };
globalThis.clearInterval = globalThis.clearTimeout;
export const clearTimers = () => { timers.length = 0; rafs.length = 0; };
export const pending = () => timers;
let lastFrame = 0;
export const stat = { errs: [] };
// 仮の時計を ms 進める。タイマーと、16ms ごとの描き替え（frames が true のとき）を回す
export function advance(ms, { frames = false } = {}) {
  const end = clock.t + ms;
  for (;;) {
    let best = null;
    for (const x of timers) if (x.at <= end && (!best || x.at < best.at || (x.at === best.at && x.k < best.k))) best = x;
    const nf = frames && rafs.length ? Math.max(clock.t, lastFrame + 16) : Infinity;
    if (nf <= end && (!best || nf < best.at)) { clock.t = nf; lastFrame = nf; const list = rafs.splice(0); for (const r of list) { try { r.f(clock.t); } catch (e) { stat.errs.push(e); } } continue; }
    if (!best) break;
    timers.splice(timers.indexOf(best), 1); clock.t = Math.max(clock.t, best.at);
    try { best.f(); } catch (e) { stat.errs.push(e); }
  }
  clock.t = end;
}
// 押す・離す などの合図。外れた要素に当てたときは、document と window には届かない
export function fire(target, type, init = {}) {
  const e = { type, target, bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1, isPrimary: true, pointerType: 'mouse', detail: 1, clientX: 5, clientY: 5, pageX: 5, pageY: 5, offsetX: 5, offsetY: 5, key: '', code: '', repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, timeStamp: clock.t, pressure: 0.5, touches: [], changedTouches: [], ...init };
  e.defaultPrevented = false; e.preventDefault = () => { e.defaultPrevented = true; }; e.stopPropagation = () => { e._stop = true; }; e.stopImmediatePropagation = () => { e._stop = e._now = true; }; e.getCoalescedEvents = () => [e]; e.composedPath = () => path; e.getModifierState = () => false;
  const path = []; for (let x = target; x; x = x.parentNode) path.push(x);
  if (path.at(-1) === rootDoc) path.push(win);
  for (const cap of [true, false]) for (const x of cap ? [...path].reverse() : path) {
    if (e._stop) return e;
    if (!cap && !e.bubbles && x !== target) break;
    e.currentTarget = x;
    if (x.disabled && /^(click|mouse|pointer)/.test(type) && x instanceof El && ['button', 'input', 'select', 'textarea'].includes(x.localName)) continue;
    if (!cap && typeof x['on' + type] === 'function') { try { x['on' + type](e); } catch (er) { stat.errs.push(er); } }
    for (const l of [...(x.L[type] ?? [])]) { if (e._now) break; if (l.cap === cap || x === target) { if (x === target && l.cap !== cap) continue; if (l.once) x.removeEventListener(type, l.f); try { typeof l.f === 'function' ? l.f.call(x, e) : l.f.handleEvent(e); } catch (er) { stat.errs.push(er); } } }
  }
  return e;
}
export const has = (e, ...types) => types.some((t) => typeof e['on' + t] === 'function' || e.L[t]?.length);
const APP = new URL('../../app/', import.meta.url);
export const load = (id) => import(new URL('js/games/' + id + '.js', APP).href);
export const mkBoard = () => { body._clear(); const page = new El('div'); page.id = 'screen-play'; const st = new El('div'); st.id = 'status'; const wr = new El('div'); wr.className = 'board-wrap'; const b = new El('div'); b.id = 'board'; b.className = 'board'; wr.append(b); const c = new El('div'); c.id = 'controls'; page.append(st, wr, c); body.append(page); return b; };
/* ---------- 本物の main.js（部屋を作った人の画面1つ。中継サーバーは、送ったものがそのまま戻る偽物） ---------- */
export const $ = (s) => rootDoc.querySelector(s); export const $$ = (s) => rootDoc.querySelectorAll(s);
export const net = { sent: [], clients: [] };
export const flush = () => new Promise((r) => realSet(r, 0)); // マイクロタスクと import を進める
export async function tick(ms, step = 50, frames = false) { for (let t = 0; t < ms; t += step) { advance(Math.min(step, ms - t), { frames }); await null; } await flush(); }
export async function boot() {
  const html = fs.readFileSync(new URL('index.html', APP), 'utf8'); const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'));
  document.body.innerHTML = body; document.head.innerHTML = '<link rel="icon" href="img/icon-192.png"><meta name="theme-color" content="#f7f2e9">';
  const loc = new URL('http://localhost:8080/'); globalThis.location = { href: loc.href, origin: loc.origin, pathname: '/', search: '', hash: '', hostname: 'localhost', host: 'localhost:8080', protocol: 'http:', reload() {}, assign() {}, replace() {} };
  globalThis.history = { state: null, length: 1, pushState(s) { this.state = s; }, replaceState(s) { this.state = s; }, back() {}, go() {}, forward() {}, scrollRestoration: 'auto' };
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'Mozilla/5.0 test', language: 'ja', languages: ['ja'], maxTouchPoints: 0, onLine: true, vibrate: () => true, clipboard: { writeText: async () => {} }, platform: 'Win32', wakeLock: undefined, serviceWorker: undefined, mediaDevices: undefined, share: undefined }, configurable: true, writable: true });
  globalThis.screen = { width: 390, height: 800, orientation: { type: 'portrait-primary', addEventListener() {} } };
  globalThis.fetch = async () => { throw new Error('fetch なし'); };
  class Au { constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; } createGain() { return { gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} }, connect() { return this; }, disconnect() {} }; } createBufferSource() { return { connect() { return this; }, start() {}, stop() {}, playbackRate: { value: 1 }, addEventListener() {} }; } createDynamicsCompressor() { return { connect() { return this; }, threshold: {}, ratio: {}, knee: {}, attack: {}, release: {} }; } decodeAudioData() { return new Promise(() => {}); } resume() { return Promise.resolve(); } suspend() { return Promise.resolve(); } addEventListener() {} createBuffer() { return {}; } }
  globalThis.AudioContext = Au; globalThis.webkitAudioContext = Au; globalThis.Audio = class { play() { return Promise.resolve(); } pause() {} addEventListener() {} };
  globalThis.Notification = undefined; globalThis.speechSynthesis = { speak() {}, cancel() {}, getVoices: () => [], addEventListener() {} }; globalThis.SpeechSynthesisUtterance = class {};
  // 偽の中継サーバー: 送ったものが 40ms 後に自分へ戻る
  globalThis.mqtt = { connect(url) { if (!url.includes('emqx')) return { on() {}, subscribe() {}, publish() {}, end() {} }; /* 2つ目はつながらないまま（2026-12-29。1つ分だけ数える） */ const on = {}; const c = { on(t, f) { (on[t] ??= []).push(f); return c; }, emit(t, ...a) { for (const f of on[t] ?? []) f(...a); }, subscribe(t, o, cb) { c.topic = t; setTimeout(() => cb?.(null), 10); }, publish(t, m, o) { net.sent.push(JSON.parse(m)); setTimeout(() => { if (!c.dead) c.emit('message', t, m); }, 40); }, end() { c.dead = true; }, reconnect() {}, connected: true, removeListener() {} }; net.clients.push(c); setTimeout(() => c.emit('connect'), 20); return c; } };
  const own = fs.readFileSync(new URL('js/owner.js', APP), 'utf8'); localStorage.setItem(own.match(/const STORE_KEY = '([^']+)'/)[1], own.match(/const OWNER_KEY = '([0-9a-f]+)'/)[1]); localStorage.setItem('bg-name', 'ぼく');
  // main.js の中の物を触れるよう、読み込むときだけ終わりに1行足す（ファイルは変えない）
  registerHooks({ load(url, ctx, next) { return url.startsWith('file:') && url.split('?')[0].endsWith('/app/js/main.js') ? { format: 'module', source: fs.readFileSync(fileURLToPath(url), 'utf8') + '\n' + 'export const __dbg = { get S() { return S; }, GAMES, render, replay, pushMove, onBoardMove, newRound, startRound, canMove };\n', shortCircuit: true } : next(url, ctx); } });
  const m = await import(new URL('js/main.js', APP).href); await tick(300);
  return m.__dbg;
}
// 部屋を作って CPU と始めるところまで
export async function openRoom(D, name, { cpus = 3, rules = {} } = {}) {
  const t = $$('#game-list .tile').find((x) => x.querySelector('.tile-nm')?.textContent === name) ?? $$('#game-list .tile').find((x) => x.dataset.id === name);
  fire(t, 'click'); await tick(300);
  const b = $$('.invite-pop button').find((x) => /部屋を作る/.test(x.textContent)); fire(b, 'click'); await tick(1200);
  if (!D.S) throw new Error('部屋ができていない');
  D.S.cpus = cpus; if (Object.keys(rules).length) D.S.rules = { ...D.S.rules, [D.S.gameId]: { ...Object.fromEntries((D.GAMES[D.S.gameId].settings ?? []).map((x) => [x.key, x.def])), ...rules } };
  D.render(); await tick(200);
  const go = $$('#dock button, #controls button, #board button').find((x) => /^始める/.test(x.textContent.trim()));
  if (!go) throw new Error('「始める」が無い: ' + $$('#dock button, #controls button').map((x) => x.textContent).join('｜'));
  fire(go, 'click'); await tick(600);
  return D.S;
}
