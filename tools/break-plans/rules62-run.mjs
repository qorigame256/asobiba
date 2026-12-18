// 62回目の案（ストラックアウトのみんなで1つの的・スイカ割りのうそつき）の壊す確認で流す検査（rules62.json の test）。
// 2つの確かめを続けて読む（どちらかで落ちれば、そこで AssertionError が出て止まる）。
await import('../probes/strike-logic.mjs');
await import('../probes/suika-logic.mjs');
