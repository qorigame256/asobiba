// 動き: ひかえめ（2026-12-07 本人の選択。.claude/rules/room.md「UI・UX の26回目」の9）: 「👓 見やすさ」の「動き」を「ひかえめ」にした端末を、端末の「動きを減らす」設定
// （prefers-reduced-motion: reduce）にした端末と同じ扱いにする。設定そのものは main.js の viewPref.calm（localStorage の bg-view。この端末だけ）。
// - 台本の側: 動きを出すかは、main.js の lessMotion も各ゲームも matchMedia('(prefers-reduced-motion: reduce)').matches で見ている（40か所ほど）。
//   それを1つずつ書き換えず、この問いにだけ「ひかえめ」を足した答えを返すよう、window.matchMedia を包む。
//   **main.js はこのファイルをいちばん先に読む**（ゲームのファイルが読み込みのときに問い合わせても効くように）。**動きを出すかを見るときは、今までどおりこの問いで見ること**（別の覚え方を作らない）。
// - 見た目の側: style.css（とゲームが足した <style>）の @media (prefers-reduced-motion: reduce) の中の決まりを写して、ひかえめの間だけ <style id="calm-css"> に入れる。
//   あとから <style> が足されたら写し直す。
// 自動確認（Node）ではゲームのファイルだけを読むので、このファイルは読まれない。

const KEY = 'bg-view';
let calm = false;
try { calm = !!JSON.parse(localStorage.getItem(KEY) || '{}').calm; } catch { /* 覚えていなければ、ふつう */ }

const RE = /prefers-reduced-motion:\s*reduce/;
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  const real = window.matchMedia.bind(window);
  window.matchMedia = (q) => {
    const m = real(q);
    if (!calm || !RE.test(String(q))) return m;
    return new Proxy(m, { get: (t, k) => (k === 'matches' ? true : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) });
  };
}

let sheet = null;
let watch = null;
function copyRules() {
  let text = '';
  for (const s of document.styleSheets) {
    if (s.ownerNode === sheet) continue;
    let rules;
    try { rules = s.cssRules; } catch { continue; } // よその場所のスタイルシートは読めない
    for (const r of rules) {
      if (r.media && RE.test(r.conditionText ?? r.media.mediaText)) for (const x of r.cssRules) text += x.cssText + '\n';
    }
  }
  if (sheet.textContent !== text) sheet.textContent = text;
}
function apply() {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('calm', calm);
  if (!calm) { watch?.disconnect(); watch = null; sheet?.remove(); sheet = null; return; }
  if (!sheet) {
    sheet = document.createElement('style');
    sheet.id = 'calm-css';
    document.head.append(sheet);
  }
  copyRules();
  if (!watch) {
    watch = new MutationObserver((list) => { if (list.some((m) => [...m.addedNodes].some((n) => n !== sheet && (n.nodeName === 'STYLE' || n.nodeName === 'LINK')))) copyRules(); });
    watch.observe(document.head, { childList: true });
  }
}
apply();

export const isCalm = () => calm;
// 設定を変えた（覚えるのは main.js の setView）
export function setCalm(on) { calm = !!on; apply(); }
