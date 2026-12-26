// 画面の無い node で、ゲームの render を動かすための小さな DOM のまね（偽の時計つき。2026-12-25）。使う台本は、ゲームより先にこれを読む。
//   globalThis.__log(種類, 字, 要素) に画面に付いた字を、globalThis.__cv(canvas, 命令, 引数) に描く命令を流す。時計は advance(ミリ秒) で進める。
//   app/js を ?run=<名前> を付けて読むと、別の実体（モジュールの覚え）で動く。sound.js は鳴らさない物に替わる（鳴らした名前は globalThis.__snd に流す）。
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
registerHooks({
  resolve(spec, ctx, next) {
    const r = next(spec, ctx);
    const m = /\?run=(\w+)/.exec(ctx.parentURL ?? '');
    if (m && r.url.startsWith('file:') && !/\?/.test(r.url)) return { ...r, url: r.url + `?run=${m[1]}` };
    return r;
  },
  load(url, ctx, next) {
    if (/\/app\/js\/sound\.js(\?|$)/.test(url)) {
      const src = readFileSync(fileURLToPath(url.replace(/\?.*$/, '')), 'utf8');
      const names = [...src.matchAll(/^export (?:async )?(?:const|let|function|class) (\w+)/gm)].map((x) => x[1]);
      const out = [];
      for (const n of names) {
        if (n === 'SAY' || n === 'GREET') out.push(`export const ${n} = ${/export const SAY = (\{.*?\});/s.exec(src)[1]};`);
        else if (n === 'isVoice') out.push('export const isVoice = (n) => n in SAY;');
        else if (n === 'play') out.push("export function play(n, v = 1) { globalThis.__snd?.('play', n, v); }");
        else if (n === 'speak') out.push("export function speak(t, k) { globalThis.__snd?.('speak', Array.isArray(t) ? t.join('|') : t, k); }");
        else if (n === 'soundReady') out.push('export const soundReady = () => true;');
        else if (n === 'isMuted') out.push('export const isMuted = () => false;');
        else if (n === 'endSound') out.push('export ' + /export (function endSound[\s\S]*?\n\})/.exec(src)[1]);
        else out.push(`export function ${n}(...a) { return undefined; }`);
      }
      return { format: 'module', source: out.join('\n'), shortCircuit: true };
    }
    return next(url, ctx);
  },
});

const SVGNS = 'http://www.w3.org/2000/svg';
export const T = { now: 1000, base: 1766570000000, q: [], id: 1, frame: 50 };
globalThis.__T = T;
let seq = 0;
function push(t, fn, kind, every) { const id = T.id++; T.q.push({ t, fn, id, n: seq++, kind, every }); return id; }
globalThis.setTimeout = (fn, ms = 0, ...a) => push(T.now + Math.max(0, Number(ms) || 0), () => fn(...a), 'to');
globalThis.clearTimeout = (id) => { const i = T.q.findIndex((x) => x.id === id); if (i >= 0) T.q.splice(i, 1); };
globalThis.setInterval = (fn, ms = 0, ...a) => push(T.now + Math.max(1, Number(ms) || 1), () => fn(...a), 'iv', Math.max(1, Number(ms) || 1));
globalThis.clearInterval = globalThis.clearTimeout;
globalThis.requestAnimationFrame = (fn) => push((Math.floor(T.now / T.frame) + 1) * T.frame, () => fn(T.now), 'raf');
globalThis.cancelAnimationFrame = globalThis.clearTimeout;
globalThis.queueMicrotask = (fn) => Promise.resolve().then(fn);
Object.defineProperty(globalThis, 'performance', { value: { now: () => T.now, mark() {}, measure() {}, timeOrigin: T.base }, configurable: true, writable: true });
const RealDate = Date;
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(T.base + T.now); } static now() { return T.base + T.now; } }
globalThis.Date = FakeDate;
export const errs = [];
export function advance(ms, onTick) {
  const end = T.now + ms;
  let guard = 0;
  while (true) {
    let bi = -1;
    for (let i = 0; i < T.q.length; i++) { const x = T.q[i]; if (x.t <= end && (bi < 0 || x.t < T.q[bi].t || (x.t === T.q[bi].t && x.n < T.q[bi].n))) bi = i; }
    if (bi < 0) break;
    const x = T.q[bi];
    T.q.splice(bi, 1);
    T.now = Math.max(T.now, x.t);
    if (x.every) T.q.push({ ...x, t: T.now + x.every, n: seq++ });
    try { x.fn(); } catch (e) { errs.push(`${x.kind}: ${e.message} @ ${String(e.stack).split('\n')[1]?.trim()}`); }
    onTick?.();
    if (++guard > 400000) { errs.push('advance: 回りすぎ'); break; }
  }
  T.now = end;
}

/* ---- イベント ---- */
class EventTarget_ {
  constructor() { this._ls = null; }
  addEventListener(type, fn, o) { if (!fn) return; (this._ls ??= []).push({ type, fn, cap: o === true || !!o?.capture, once: !!o?.once }); o?.signal?.addEventListener?.('abort', () => this.removeEventListener(type, fn, o)); }
  removeEventListener(type, fn, o) { if (!this._ls) return; const cap = o === true || !!o?.capture; const i = this._ls.findIndex((l) => l.type === type && l.fn === fn && l.cap === cap); if (i >= 0) this._ls.splice(i, 1); }
  _fire(e, phase) {
    e.currentTarget = this;
    for (const l of [...(this._ls ?? [])]) {
      if (l.type !== e.type) continue;
      if (phase === 'cap' && !l.cap) continue;
      if (phase === 'bub' && l.cap) continue;
      if (l.once) this.removeEventListener(l.type, l.fn, l.cap);
      (typeof l.fn === 'function' ? l.fn : l.fn.handleEvent).call(this, e);
      if (e._stopNow) return;
    }
    if (phase !== 'cap') { const h = this['on' + e.type]; if (typeof h === 'function') { if (h.call(this, e) === false) e.preventDefault(); } }
  }
  dispatchEvent(e) {
    e.target ??= this;
    const path = [];
    for (let n = this; n; n = n.parentNode ?? (n === document ? window : null)) path.push(n);
    for (let i = path.length - 1; i > 0 && !e._stop; i--) path[i]._fire(e, 'cap');
    if (!e._stop) { this._fire(e, 'cap'); if (!e._stopNow) this._fire(e, 'bub'); }
    if (e.bubbles) for (let i = 1; i < path.length && !e._stop; i++) path[i]._fire(e, 'bub');
    return !e.defaultPrevented;
  }
}
class Event_ {
  constructor(type, o = {}) { this.type = type; this.bubbles = o.bubbles ?? false; this.cancelable = o.cancelable ?? false; this.defaultPrevented = false; Object.assign(this, o); this.type = type; this.isTrusted = true; }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this._stop = true; }
  stopImmediatePropagation() { this._stop = true; this._stopNow = true; }
  composedPath() { return []; }
  getCoalescedEvents() { return [this]; }
}
globalThis.Event = Event_; globalThis.CustomEvent = Event_; globalThis.PointerEvent = Event_; globalThis.MouseEvent = Event_; globalThis.KeyboardEvent = Event_;

/* ---- ノード ---- */
let connectedDirty = [];
export const dirty = () => { const d = connectedDirty; connectedDirty = []; return d; };
class Node_ extends EventTarget_ {
  constructor(type) { super(); this.nodeType = type; this.parentNode = null; this.childNodes = []; }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get nextSibling() { const s = this.parentNode?.childNodes; return s ? s[s.indexOf(this) + 1] ?? null : null; }
  get previousSibling() { const s = this.parentNode?.childNodes; return s ? s[s.indexOf(this) - 1] ?? null : null; }
  get ownerDocument() { return document; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === document; }
  hasChildNodes() { return this.childNodes.length > 0; }
  contains(o) { for (let n = o; n; n = n.parentNode) if (n === this) return true; return false; }
  _put(nodes, i) {
    const list = [];
    for (const x of nodes.flat ? nodes : [nodes]) {
      if (x === null || x === undefined) { list.push(new Text_(String(x))); globalThis.__log?.('append-null', String(x), this); continue; }
      if (x instanceof Frag_) { list.push(...x.childNodes.slice()); for (const c of x.childNodes) c.parentNode = null; x.childNodes = []; } else if (x instanceof Node_) list.push(x); else list.push(new Text_(String(x)));
    }
    for (const n of list) {
      if (n.contains(this)) throw new Error('HierarchyRequestError');
      if (n.parentNode) { const s = n.parentNode.childNodes; const k = s.indexOf(n); s.splice(k, 1); if (n.parentNode === this && k < i) i--; n.parentNode = null; }
      this.childNodes.splice(i++, 0, n);
      n.parentNode = this;
      connectedDirty.push(n);
    }
  }
  append(...n) { this._put(n, this.childNodes.length); }
  prepend(...n) { this._put(n, 0); }
  appendChild(n) { this._put([n], this.childNodes.length); return n; }
  insertBefore(n, ref) { this._put([n], ref ? this.childNodes.indexOf(ref) : this.childNodes.length); return n; }
  removeChild(n) { const i = this.childNodes.indexOf(n); if (i < 0) throw new Error('NotFoundError'); this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  replaceChild(n, old) { const i = this.childNodes.indexOf(old); this.removeChild(old); this._put([n], i); return old; }
  replaceChildren(...n) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._put(n, 0); }
  remove() { this.parentNode?.removeChild(this); }
  before(...n) { if (this.parentNode) this.parentNode._put(n, this.parentNode.childNodes.indexOf(this)); }
  after(...n) { if (this.parentNode) this.parentNode._put(n, this.parentNode.childNodes.indexOf(this) + 1); }
  replaceWith(...n) { const p = this.parentNode; if (!p) return; const i = p.childNodes.indexOf(this); this.remove(); p._put(n, i); }
  normalize() {}
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; const s = v === null ? '' : String(v); if (s) this._put([new Text_(s)], 0); if (v === undefined) globalThis.__log?.('text-undefined', 'undefined', this); }
}
class Text_ extends Node_ {
  constructor(d) { super(3); this._d = d; }
  get data() { return this._d; } set data(v) { this._d = String(v); connectedDirty.push(this); }
  get nodeValue() { return this._d; } set nodeValue(v) { this.data = v; }
  get textContent() { return this._d; } set textContent(v) { this.data = v; }
  get nodeName() { return '#text'; }
  get length() { return this._d.length; }
  splitText(i) { const n = new Text_(this._d.slice(i)); this._d = this._d.slice(0, i); this.after(n); return n; }
  cloneNode() { return new Text_(this._d); }
}
class Frag_ extends Node_ { constructor() { super(11); } get children() { return this.childNodes.filter((c) => c.nodeType === 1); } querySelector(s) { return qsa(this, s)[0] ?? null; } querySelectorAll(s) { return qsa(this, s); } get firstElementChild() { return this.children[0] ?? null; } }
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = (s) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
function mkStyle(el) {
  const m = new Map();
  const o = {
    setProperty(k, v) { if (v === undefined || v === null || /undefined|NaN/.test(String(v))) globalThis.__log?.('style-bad', `${k}: ${v}`, el); m.set(kebab(k), String(v)); }, getPropertyValue(k) { return m.get(kebab(k)) ?? ''; }, removeProperty(k) { m.delete(kebab(k)); return ''; },
  };
  return new Proxy(o, {
    get(t, k) { if (k in t) return t[k]; if (k === 'cssText') return [...m].map(([a, b]) => `${a}: ${b}`).join('; '); if (typeof k !== 'string') return undefined; return m.get(kebab(k)) ?? ''; },
    set(t, k, v) { if (k === 'cssText') { m.clear(); for (const p of String(v).split(';')) { const i = p.indexOf(':'); if (i > 0) m.set(p.slice(0, i).trim(), p.slice(i + 1).trim()); } if (/undefined|NaN/.test(String(v))) globalThis.__log?.('style-bad', String(v), el); return true; } if (v === '' || v === null) m.delete(kebab(k)); else { m.set(kebab(k), String(v)); if (/undefined|NaN/.test(String(v))) globalThis.__log?.('style-bad', `${k}: ${v}`, el); } return true; },
  });
}
class Elem_ extends Node_ {
  constructor(tag, ns) { super(1); this.localName = ns === SVGNS ? tag : tag.toLowerCase(); this.namespaceURI = ns; this._attrs = new Map(); this._style = null; this._w = 360; this._h = 360; this.scrollTop = 0; this.scrollLeft = 0; }
  get tagName() { return this.namespaceURI === SVGNS ? this.localName : this.localName.toUpperCase(); }
  get nodeName() { return this.tagName; }
  get style() { return this._style ??= mkStyle(this); } set style(v) { this.style.cssText = v; }
  getAttribute(k) { return k === 'style' ? this._style?.cssText ?? null : this._attrs.has(k) ? this._attrs.get(k) : null; }
  setAttribute(k, v) { v = String(v); if (k === 'style') { this.style.cssText = v; return; } this._attrs.set(k, v); if (/^(title|aria-label|placeholder|alt|data-)/.test(k) || /undefined|NaN/.test(v)) globalThis.__attr?.(this, k, v); }
  setAttributeNS(_, k, v) { this.setAttribute(k, v); }
  removeAttribute(k) { if (k === 'style') this._style = null; this._attrs.delete(k); }
  hasAttribute(k) { return this._attrs.has(k); }
  toggleAttribute(k, f) { const on = f ?? !this._attrs.has(k); if (on) this._attrs.set(k, ''); else this._attrs.delete(k); return on; }
  get attributes() { return [...this._attrs].map(([name, value]) => ({ name, value })); }
  get id() { return this._attrs.get('id') ?? ''; } set id(v) { this._attrs.set('id', String(v)); }
  get className() { return this._attrs.get('class') ?? ''; } set className(v) { this._attrs.set('class', String(v)); }
  get classList() {
    const el = this; const get = () => (el._attrs.get('class') ?? '').split(/\s+/).filter(Boolean); const put = (l) => el._attrs.set('class', l.join(' '));
    return { add: (...c) => { const l = get(); for (const x of c) { if (!x || /\s/.test(x)) throw new Error(`classList.add の値が悪い: "${x}"`); if (!l.includes(x)) l.push(x); } put(l); }, remove: (...c) => put(get().filter((x) => !c.includes(x))), toggle: (c, f) => { const has = get().includes(c); const on = f === undefined ? !has : !!f; if (on && !has) put([...get(), c]); if (!on && has) put(get().filter((x) => x !== c)); return on; }, contains: (c) => get().includes(c), replace: (a, b) => { const l = get(); const i = l.indexOf(a); if (i < 0) return false; l[i] = b; put(l); return true; }, get length() { return get().length; }, [Symbol.iterator]: () => get()[Symbol.iterator](), forEach: (f) => get().forEach(f), item: (i) => get()[i] ?? null };
  }
  get dataset() {
    const el = this;
    return new Proxy({}, { get: (_, k) => (typeof k === 'string' ? el._attrs.get('data-' + kebab(k)) : undefined), set: (_, k, v) => { el.setAttribute('data-' + kebab(k), v); return true; }, has: (_, k) => el._attrs.has('data-' + kebab(k)), deleteProperty: (_, k) => { el._attrs.delete('data-' + kebab(k)); return true; }, ownKeys: () => [...el._attrs.keys()].filter((k) => k.startsWith('data-')).map((k) => camel(k.slice(5))), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
  }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { return this.children.at(-1) ?? null; }
  get nextElementSibling() { const s = this.parentNode?.children ?? []; return s[s.indexOf(this) + 1] ?? null; }
  get previousElementSibling() { const s = this.parentNode?.children ?? []; return s[s.indexOf(this) - 1] ?? null; }
  get innerHTML() { return this.childNodes.map(ser).join(''); }
  set innerHTML(v) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; if (/\bundefined\b|\bNaN\b|\[object /.test(String(v))) globalThis.__log?.('html-bad', String(v).slice(0, 300), this); this._put(parse(String(v), this.namespaceURI), 0); }
  get outerHTML() { return ser(this); }
  get innerText() { return this.textContent; } set innerText(v) { this.textContent = v; }
  insertAdjacentHTML(pos, html) { const l = parse(String(html), this.namespaceURI); if (/\bundefined\b|\bNaN\b|\[object /.test(String(html))) globalThis.__log?.('html-bad', String(html).slice(0, 300), this); if (pos === 'beforeend') this.append(...l); else if (pos === 'afterbegin') this.prepend(...l); else if (pos === 'beforebegin') this.before(...l); else this.after(...l); }
  insertAdjacentElement(pos, e) { if (pos === 'beforeend') this.append(e); else if (pos === 'afterbegin') this.prepend(e); else if (pos === 'beforebegin') this.before(e); else this.after(e); return e; }
  querySelector(s) { return qsa(this, s)[0] ?? null; }
  querySelectorAll(s) { return qsa(this, s); }
  getElementsByClassName(c) { return qsa(this, '.' + c); }
  getElementsByTagName(c) { return qsa(this, c); }
  matches(s) { return parseSel(s).some((c) => matchCx(this, c, null)); }
  closest(s) { const l = parseSel(s); for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (l.some((c) => matchCx(n, c, null))) return n; return null; }
  cloneNode(deep) { const c = new Elem_(this.localName, this.namespaceURI); c._attrs = new Map(this._attrs); if (this._style) c.style.cssText = this._style.cssText; if (deep) c._put(this.childNodes.map((x) => x.cloneNode(true)), 0); return c; }
  getBoundingClientRect() { const w = parseFloat(this._style?.width) || this._w, h = parseFloat(this._style?.height) || this._h; const ok = /%/.test(this._style?.width ?? '') ? 360 : w; return { left: 0, top: 0, x: 0, y: 0, width: ok, height: h, right: ok, bottom: h, toJSON() {} }; }
  getClientRects() { return [this.getBoundingClientRect()]; }
  get clientWidth() { return 360; } get clientHeight() { return 360; } get offsetWidth() { return 360; } get offsetHeight() { return 360; } get offsetLeft() { return 0; } get offsetTop() { return 0; } get offsetParent() { return this.parentElement; } get scrollWidth() { return 360; } get scrollHeight() { return 360; }
  scrollIntoView() {} scrollTo() {} scrollBy() {}
  setPointerCapture(i) { this._pc = i; } releasePointerCapture() { this._pc = null; } hasPointerCapture() { return this._pc != null; }
  animate(kf, o) { const d = typeof o === 'number' ? o : (Number(o?.duration) || 0) + (Number(o?.delay) || 0); const a = { onfinish: null, oncancel: null, playState: 'running', currentTime: 0, _dead: false, cancel() { this._dead = true; this.playState = 'idle'; }, finish() { if (this._dead) return; this._dead = true; this.playState = 'finished'; this.onfinish?.({}); this._l?.forEach((f) => f({})); }, play() {}, pause() {}, reverse() {}, addEventListener(t, f) { if (t === 'finish') (this._l ??= []).push(f); }, effect: { getComputedTiming: () => ({ progress: 0 }), target: this } }; let res; a.finished = new Promise((r) => { res = r; }); if (o?.iterations !== Infinity) setTimeout(() => { if (!a._dead) { a.finish(); res(a); } }, d); return a; }
  getAnimations() { return []; }
  focus() { document.activeElement = this; } blur() { if (document.activeElement === this) document.activeElement = document.body; }
  click() { if (this.disabled) return; this.dispatchEvent(new Event_('click', { bubbles: true, cancelable: true, clientX: 10, clientY: 10, detail: 1, button: 0 })); }
  select() {} setSelectionRange() {}
  getTotalLength() { return 100; } getPointAtLength(l) { return { x: l, y: 0 }; } getBBox() { return { x: 0, y: 0, width: 50, height: 20 }; } getComputedTextLength() { return 40; }
  getScreenCTM() { return new globalThis.DOMMatrix(); } getCTM() { return new globalThis.DOMMatrix(); } createSVGPoint() { return new globalThis.DOMPoint(); } isPointInFill() { return true; } isPointInStroke() { return true; }
  getContext() { return this._ctx ??= mkCtx(this); }
  toDataURL() { return 'data:,'; } toBlob(f) { f(null); }
  get hidden() { return this._attrs.has('hidden'); } set hidden(v) { if (v) this._attrs.set('hidden', ''); else { this._attrs.delete('hidden'); connectedDirty.push(this); } }
  get disabled() { return this._attrs.has('disabled'); } set disabled(v) { if (v) this._attrs.set('disabled', ''); else this._attrs.delete('disabled'); }
  get checked() { return this._ck ?? this._attrs.has('checked'); } set checked(v) { this._ck = !!v; }
  get value() { if (this.localName === 'select') { return this._v ?? this.querySelector('option')?.getAttribute('value') ?? ''; } if (this.localName === 'option') return this._attrs.get('value') ?? this.textContent; return this._v ?? this._attrs.get('value') ?? (this.localName === 'textarea' ? this.textContent : ''); }
  set value(v) { this._v = v === null || v === undefined ? '' : String(v); if (v === undefined) globalThis.__log?.('value-undefined', 'undefined', this); }
  get options() { return qsa(this, 'option'); }
  get selectedIndex() { return 0; }
  get title() { return this._attrs.get('title') ?? ''; } set title(v) { this.setAttribute('title', v); }
  get tabIndex() { return Number(this._attrs.get('tabindex') ?? -1); } set tabIndex(v) { this._attrs.set('tabindex', String(v)); }
  get placeholder() { return this._attrs.get('placeholder') ?? ''; } set placeholder(v) { this.setAttribute('placeholder', v); }
  get alt() { return this._attrs.get('alt') ?? ''; } set alt(v) { this.setAttribute('alt', v); }
  get type() { return this._attrs.get('type') ?? (this.localName === 'button' ? 'submit' : 'text'); } set type(v) { this._attrs.set('type', String(v)); }
  get width() { return Number(this._attrs.get('width') ?? (this.localName === 'canvas' ? 300 : 0)); } set width(v) { this._attrs.set('width', String(v)); }
  get height() { return Number(this._attrs.get('height') ?? (this.localName === 'canvas' ? 150 : 0)); } set height(v) { this._attrs.set('height', String(v)); }
  get open() { return this._attrs.has('open'); } set open(v) { this.toggleAttribute('open', !!v); }
  get src() { return this._attrs.get('src') ?? ''; } set src(v) { this._attrs.set('src', String(v)); setTimeout(() => this.onload?.({}), 1); }
  get href() { return this._attrs.get('href') ?? ''; } set href(v) { this._attrs.set('href', String(v)); }
  get viewBox() { return { baseVal: { x: 0, y: 0, width: 360, height: 360 } }; }
  get part() { return this.classList; }
}
for (const k of ['maxLength', 'readOnly', 'inputMode', 'autocomplete', 'htmlFor', 'name', 'draggable', 'lang', 'dir', 'rows', 'cols', 'enterKeyHint', 'autocapitalize', 'spellcheck', 'role', 'min', 'max', 'step', 'selected', 'colSpan', 'rowSpan', 'ariaLabel', 'ariaHidden', 'decoding', 'loading', 'nonce', 'inert']) Object.defineProperty(Elem_.prototype, k, { get() { return this['_p_' + k] ?? this._attrs.get(k.toLowerCase()) ?? ''; }, set(v) { this['_p_' + k] = v; if (k === 'ariaLabel') this.setAttribute('aria-label', v); }, configurable: true });
globalThis.Node = Node_; globalThis.Element = Elem_; globalThis.HTMLElement = Elem_; globalThis.SVGElement = Elem_; globalThis.HTMLCanvasElement = Elem_; globalThis.HTMLInputElement = Elem_; globalThis.Text = Text_; globalThis.DocumentFragment = Frag_; globalThis.EventTarget = EventTarget_;
globalThis.NodeFilter = { SHOW_TEXT: 4, SHOW_ELEMENT: 1, FILTER_ACCEPT: 1 };

/* ---- キャンバス ---- */
class Grad { addColorStop() {} }
class Mat { constructor() { this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0; } inverse() { return new Mat(); } multiply() { return new Mat(); } translate() { return this; } scale() { return this; } rotate() { return this; } translateSelf() { return this; } scaleSelf() { return this; } rotateSelf() { return this; } transformPoint(p) { return new Pt(p?.x ?? 0, p?.y ?? 0); } invertSelf() { return this; } multiplySelf() { return this; } }
class Pt { constructor(x = 0, y = 0) { this.x = x; this.y = y; } matrixTransform() { return new Pt(this.x, this.y); } }
globalThis.DOMMatrix = Mat; globalThis.DOMPoint = Pt; globalThis.Path2D = class { constructor() { return new Proxy({}, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } }); } };
function mkCtx(canvas) {
  const st = { canvas, globalAlpha: 1, font: '10px x', fillStyle: '#000', strokeStyle: '#000', lineWidth: 1 };
  const f = {
    fillText: (t, x, y) => { globalThis.__log?.(canvas.isConnected ? 'canvas' : 'canvas-off', String(t), canvas); if (!Number.isFinite(x) || !Number.isFinite(y)) globalThis.__log?.('canvas-nan', String(t), canvas); },
    strokeText: () => {}, measureText: (t) => ({ width: [...String(t)].length * (parseFloat(/([\d.]+)px/.exec(st.font)?.[1]) || 10), actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10 }),
    createLinearGradient: () => new Grad(), createRadialGradient: () => new Grad(), createConicGradient: () => new Grad(), createPattern: () => ({ setTransform() {} }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, Math.round(w) * Math.round(h) * 4)), width: Math.round(w), height: Math.round(h) }), createImageData: (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, Math.round(w) * Math.round(h) * 4)), width: w, height: h }),
    getTransform: () => new Mat(), isPointInPath: () => false, isPointInStroke: () => false, getLineDash: () => [], getContextAttributes: () => ({}),
  };
  return new Proxy(st, { get: (t, k) => { if (k in t) return t[k]; const fn = f[k] ?? (() => {}); if (!globalThis.__cv || typeof k !== 'string') return fn; return (...a) => { globalThis.__cv(canvas, k, a); return fn(...a); }; }, set: (t, k, v) => { t[k] = v; globalThis.__cv?.(canvas, '=' + String(k), [v]); return true; } });
}

/* ---- HTML の読み取り ---- */
const VOID = new Set(['br', 'img', 'input', 'hr', 'wbr', 'meta', 'link', 'source', 'area', 'col']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', times: '×', hellip: '…', mdash: '—', ndash: '–', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', rarr: '→', larr: '←' };
const dec = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m));
function parse(html, ns0) {
  const top = []; const st = []; let i = 0;
  const add = (n) => { const p = st.at(-1); if (p) { p.childNodes.push(n); n.parentNode = p; } else top.push(n); };
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) { add(new Text_(dec(html.slice(i)))); break; }
    if (lt > i) add(new Text_(dec(html.slice(i, lt))));
    if (html.startsWith('<!--', lt)) { const e = html.indexOf('-->', lt); i = e < 0 ? html.length : e + 3; continue; }
    const m = /^<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*))?|\s+|\/(?!>))*)\s*(\/?)>/.exec(html.slice(lt));
    if (!m) { add(new Text_('<')); i = lt + 1; continue; }
    i = lt + m[0].length;
    if (m[1]) { const nm = m[2].toLowerCase(); for (let k = st.length - 1; k >= 0; k--) if (st[k].localName.toLowerCase() === nm) { st.length = k; break; } continue; }
    const pns = st.at(-1)?.namespaceURI ?? ns0;
    const low = m[2].toLowerCase();
    const ns = low === 'svg' ? SVGNS : pns === SVGNS && st.at(-1)?.localName !== 'foreignObject' ? SVGNS : undefined;
    const el = new Elem_(ns === SVGNS ? m[2] : low, ns);
    for (const a of m[3].matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/g)) el.setAttribute(a[1], dec(a[2] ?? a[3] ?? a[4] ?? ''));
    add(el);
    if (!m[4] && !VOID.has(low)) st.push(el); else if (m[4] && ns !== SVGNS && !VOID.has(low)) st.push(el);
  }
  for (const n of top) n.parentNode = null;
  return top;
}
const escT = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function ser(n) { if (n.nodeType === 3) return escT(n._d); const at = [...n._attrs].map(([k, v]) => ` ${k}="${escT(v).replace(/"/g, '&quot;')}"`).join('') + (n._style?.cssText ? ` style="${n._style.cssText}"` : ''); return `<${n.localName}${at}>${VOID.has(n.localName) ? '' : n.childNodes.map(ser).join('') + `</${n.localName}>`}`; }

/* ---- セレクター ---- */
const selCache = new Map();
function splitTop(s, ch) { const out = []; let d = 0, q = null, cur = ''; for (const c of s) { if (q) { if (c === q) q = null; cur += c; continue; } if (c === '"' || c === "'") { q = c; cur += c; continue; } if (c === '(' || c === '[') d++; if (c === ')' || c === ']') d--; if (c === ch && !d) { out.push(cur); cur = ''; } else cur += c; } out.push(cur); return out; }
function parseSel(s) {
  if (selCache.has(s)) return selCache.get(s);
  const list = splitTop(s, ',').map((x) => parseCx(x.trim()));
  selCache.set(s, list); return list;
}
function parseCx(s) {
  const parts = []; let i = 0, comb = null;
  while (i < s.length) {
    const ws = /^\s*([>+~])?\s*/.exec(s.slice(i));
    if (ws[0]) { comb = ws[1] ?? (parts.length ? ' ' : null); i += ws[0].length; if (i >= s.length) break; }
    const c = { tag: null, tests: [] };
    let any = false;
    while (i < s.length) {
      const r = s.slice(i); let m;
      if ((m = /^\*/.exec(r))) { i += 1; any = true; continue; }
      if (!any && (m = /^[a-zA-Z][\w-]*/.exec(r))) { c.tag = m[0].toLowerCase(); i += m[0].length; any = true; continue; }
      if ((m = /^\.((?:[\w-]|[^\x00-\x7f]|\\.)+)/.exec(r))) { const k = m[1].replace(/\\/g, ''); c.tests.push((e) => e.classList.contains(k)); i += m[0].length; any = true; continue; }
      if ((m = /^#([\w-]+)/.exec(r))) { const k = m[1]; c.tests.push((e) => e.id === k); i += m[0].length; any = true; continue; }
      if ((m = /^\[\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+))\s*i?)?\s*\]/.exec(r))) { const [, k, op, a, b, d] = m; const v = a ?? b ?? d; c.tests.push((e) => { const x = e.getAttribute(k); if (x === null) return false; if (!op) return true; return op === '=' ? x === v : op === '^=' ? x.startsWith(v) : op === '$=' ? x.endsWith(v) : op === '*=' ? x.includes(v) : x.split(/\s+/).includes(v); }); i += m[0].length; any = true; continue; }
      if ((m = /^::?([\w-]+)/.exec(r))) {
        let k = m[1]; i += m[0].length; let arg = null;
        if (s[i] === '(') { let d = 0, j = i; for (; j < s.length; j++) { if (s[j] === '(') d++; if (s[j] === ')') { d--; if (!d) break; } } arg = s.slice(i + 1, j); i = j + 1; }
        if (k === 'not') { const l = parseSel(arg); c.tests.push((e, sc) => !l.some((x) => matchCx(e, x, sc))); } else if (k === 'is' || k === 'where') { const l = parseSel(arg); c.tests.push((e, sc) => l.some((x) => matchCx(e, x, sc))); } else if (k === 'scope') c.tests.push((e, sc) => e === sc); else if (k === 'first-child') c.tests.push((e) => !e.previousElementSibling); else if (k === 'last-child') c.tests.push((e) => !e.nextElementSibling); else if (k === 'disabled') c.tests.push((e) => e.disabled); else if (k === 'enabled') c.tests.push((e) => !e.disabled); else if (k === 'checked') c.tests.push((e) => e.checked); else if (k === 'empty') c.tests.push((e) => !e.childNodes.length); else if (k === 'nth-child') { const mm = /^(?:(odd)|(even)|(?:([+-]?\d*)n)?\s*([+-]?\s*\d+)?)$/.exec(arg.trim()); let A = 0, B = 0; if (mm?.[1]) { A = 2; B = 1; } else if (mm?.[2]) { A = 2; B = 0; } else if (mm) { A = mm[3] === undefined ? 0 : mm[3] === '' || mm[3] === '+' ? 1 : mm[3] === '-' ? -1 : Number(mm[3]); B = Number((mm[4] ?? '0').replace(/\s/g, '')); } c.tests.push((e) => { const n = (e.parentNode?.children ?? []).indexOf(e) + 1; return A ? (n - B) / A >= 0 && Number.isInteger((n - B) / A) : n === B; }); } else if (k === 'has') { c.tests.push((e) => qsa(e, arg).length > 0); } else c.tests.push(() => false);
        any = true; continue;
      }
      break;
    }
    if (!any) throw new Error('selector: ' + s);
    parts.push({ comb, c }); comb = null;
  }
  return parts;
}
const okC = (e, c, sc) => e?.nodeType === 1 && (!c.tag || e.localName.toLowerCase() === c.tag) && c.tests.every((t) => t(e, sc));
function matchCx(e, parts, sc, k = parts.length - 1) {
  if (!okC(e, parts[k].c, sc)) return false;
  if (k === 0) return true;
  const comb = parts[k].comb;
  if (comb === '>') return !!e.parentNode && e.parentNode.nodeType === 1 && matchCx(e.parentNode, parts, sc, k - 1);
  if (comb === '+') return !!e.previousElementSibling && matchCx(e.previousElementSibling, parts, sc, k - 1);
  if (comb === '~') { for (let p = e.previousElementSibling; p; p = p.previousElementSibling) if (matchCx(p, parts, sc, k - 1)) return true; return false; }
  for (let p = e.parentNode; p && p.nodeType === 1; p = p.parentNode) if (matchCx(p, parts, sc, k - 1)) return true;
  return false;
}
function qsa(root, s) { const l = parseSel(s); const out = []; const walk = (n) => { for (const c of n.childNodes) if (c.nodeType === 1) { if (l.some((x) => matchCx(c, x, root))) out.push(c); walk(c); } }; walk(root); out.item = (i) => out[i] ?? null; return out; }

/* ---- document / window ---- */
const doc = new Node_(9);
globalThis.document = doc;
Object.assign(doc, {
  createElement: (t) => new Elem_(t), createElementNS: (ns, t) => new Elem_(t, ns), createTextNode: (d) => new Text_(String(d)), createDocumentFragment: () => new Frag_(),
  getElementById: (id) => qsa(doc, '#' + id)[0] ?? null, querySelector: (s) => qsa(doc, s)[0] ?? null, querySelectorAll: (s) => qsa(doc, s), elementFromPoint: () => null, elementsFromPoint: () => [], getElementsByClassName: (c) => qsa(doc, '.' + c),
  visibilityState: 'visible', hidden: false, hasFocus: () => true, readyState: 'complete', fonts: { ready: Promise.resolve(), load: () => Promise.resolve([]), check: () => true }, title: '', execCommand() {}, startViewTransition: undefined, getAnimations: () => [],
  createTreeWalker: (root) => { const l = []; const w = (n) => { for (const c of n.childNodes) { if (c.nodeType === 3) l.push(c); w(c); } }; w(root); let i = -1; return { currentNode: root, nextNode() { i++; this.currentNode = l[i]; return i < l.length; } }; },
});
const html = new Elem_('html'); doc.childNodes.push(html); html.parentNode = doc; doc.documentElement = html;
doc.head = new Elem_('head'); doc.body = new Elem_('body'); html.append(doc.head, doc.body); doc.activeElement = doc.body;
const win = new EventTarget_();
globalThis.window = win;
Object.assign(win, { innerWidth: 390, innerHeight: 844, devicePixelRatio: 1, scrollX: 0, scrollY: 0, scrollTo() {}, scrollBy() {}, document: doc, visualViewport: { width: 390, height: 844, addEventListener() {}, scale: 1 }, matchMedia: null, getComputedStyle: null, setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame, cancelAnimationFrame, performance, isSecureContext: true, open() {}, confirm: () => true, alert() {} });
win._fire = EventTarget_.prototype._fire;
globalThis.matchMedia = win.matchMedia = (q) => ({ matches: !!globalThis.__reduced && /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
globalThis.getComputedStyle = win.getComputedStyle = (e) => new Proxy({}, { get: (_, k) => (k === 'getPropertyValue' ? (p) => e?._style?.getPropertyValue(p) ?? '' : k === 'display' ? 'block' : k === 'gap' || k === 'columnGap' ? '4px' : e?._style?.[k] ?? '') });
globalThis.innerWidth = 390; globalThis.innerHeight = 844; globalThis.devicePixelRatio = 1; globalThis.scrollX = 0; globalThis.scrollY = 0; globalThis.scrollTo = () => {}; globalThis.scrollBy = () => {};
const store = new Map(Object.entries(globalThis.__store ?? {}));
globalThis.localStorage = win.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear(), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
globalThis.sessionStorage = win.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'fake', maxTouchPoints: 5, vibrate: (v) => globalThis.__log?.('vibrate', JSON.stringify(v)), language: 'ja', platform: 'Win32', clipboard: {} }, configurable: true, writable: true });
globalThis.location = win.location = { href: 'http://localhost/', search: '', hash: '', origin: 'http://localhost', host: 'localhost', hostname: 'localhost', pathname: '/', protocol: 'http:' };
globalThis.screen = win.screen = { width: 390, height: 844, orientation: { type: 'portrait-primary', addEventListener() {} } };
globalThis.addEventListener = (...a) => win.addEventListener(...a); globalThis.removeEventListener = (...a) => win.removeEventListener(...a); globalThis.dispatchEvent = (e) => win.dispatchEvent(e);
globalThis.ResizeObserver = class { constructor(f) { this.f = f; } observe(t) { requestAnimationFrame(() => { if (!this.d) this.f([{ target: t, contentRect: { width: 360, height: 360 } }], this); }); } unobserve() {} disconnect() { this.d = 1; } };
globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
globalThis.MutationObserver = class { observe() {} disconnect() {} takeRecords() { return []; } };
globalThis.Image = class extends Elem_ { constructor() { super('img'); this.naturalWidth = 100; this.naturalHeight = 100; this.complete = true; } decode() { return Promise.resolve(); } };
globalThis.CSS = { escape: (s) => String(s), supports: () => true };
globalThis.OffscreenCanvas = class extends Elem_ { constructor(w, h) { super('canvas'); this.width = w; this.height = h; } };
globalThis.Option = class extends Elem_ { constructor(t, v) { super('option'); this.textContent = t; if (v !== undefined) this.setAttribute('value', v); } };
globalThis.fetch = () => Promise.reject(new Error('fetch はしない'));
export { Elem_, Text_, Event_, qsa };

/*tbl*/
{
  const _rows = Object.getOwnPropertyDescriptor(Elem_.prototype, 'rows');
  Object.defineProperty(Elem_.prototype, 'rows', { configurable: true, get() { if (this.localName !== 'table' && this.localName !== 'tbody' && this.localName !== 'thead') return _rows.get.call(this); const l = []; const w = (n) => { for (const c of n.childNodes) if (c.nodeType === 1) { if (c.localName === 'tr') l.push(c); else w(c); } }; w(this); return l; }, set(v) { _rows.set.call(this, v); } });
  Object.defineProperty(Elem_.prototype, 'cells', { configurable: true, get() { return this.localName === 'tr' ? this.childNodes.filter((c) => c.nodeType === 1 && (c.localName === 'td' || c.localName === 'th')) : undefined; } });
}
