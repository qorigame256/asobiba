// スキン（アプリ全体の色）を画面を描く前に当てる（ちらつかないように）。ふつうの <script> として head で読む（type="module" にしない。module だと描いたあとに動く）。
// 読むのは index.html・privacy.html・tokushoho.html（2026-12-17 から規約の2枚も同じ色。room.md「UI・UX の34回目」の2）。
// ダークモードの決め方は js/skin.js の「ダークモード」と同じにする。使えるかの確かめは js/skin.js の checkSkin（ここでは確かめない）。
try { var sk = localStorage.getItem('bg-skin'), dm = localStorage.getItem('bg-dark'); if (dm === 'on' || (dm === 'auto' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches)) sk = localStorage.getItem('bg-skin-dark') || 'yoru'; if (sk && /^[a-z]+$/.test(sk) && sk !== 'std') document.documentElement.dataset.skin = sk; } catch (e) {}
