// 盤を同じ局面で2回描いたとき、盤の最初の子（#board.firstElementChild）を作り直すか使い回すかを、毎フレーム動くゲーム（live）以外の全部のゲームで調べる。
// 使い方（プロジェクトのフォルダで）: node tools/probes/board-reuse.mjs   使い回すゲームの id を出す。終了コード: 0＝使い回すゲームが無い / 2＝ある / 1＝描けないゲームがある。
// なぜ（2026-12-09）: main.js の render は、決着のあとの描き直しで盤に渡す中身が前と同じで、盤の最初の子も前に描いたときのままなら game.render を呼ばない（boardKeep）。
//   ふりかえり・早送りは main.js の外で game.render を呼んで途中の局面を描くので、最初の子を使い回すゲームだと、ふりかえりを終えても最初の子が同じに見えて、
//   途中の局面が盤に残る。作り直すゲームなら最初の子が替わるので、終えたあとに描き直される。
// ブラウザの部品と確認用サーバーは play-two.mjs と同じ（playwright-core・tools/serve.js）。
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, startServer } from '../play-common.mjs';

const require = createRequire(import.meta.url);
const modDirs = [process.env.HEADLESS_SHOT_MODULES, path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'screen-check', 'node_modules')].filter(Boolean);
let pw = null;
for (const d of modDirs) { try { pw = require(path.join(d, 'playwright-core')); break; } catch { /* 次を試す */ } }
if (!pw) { console.error('playwright-core が見つかりません'); process.exit(3); }

const { base, stop } = await startServer();
let browser = null;
for (const channel of ['chrome', 'msedge']) { try { browser = await pw.chromium.launch({ channel, headless: true, args: ['--mute-audio'] }); break; } catch { /* 次を試す */ } }
if (!browser) { stop(); console.error('Chrome も Edge も起こせません'); process.exit(3); }
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto(base + 'privacy.html'); // ゲームの部品だけを読むので、部屋の画面は開かない（同じ場所から import できるページ）
const out = await page.evaluate(async () => {
  const { GAMES } = await import('./js/games/index.js');
  const res = [];
  for (const [id, g] of Object.entries(GAMES)) {
    if (g.live) continue;
    const rules = Object.fromEntries((g.settings ?? []).map((s) => [s.key, s.def]));
    const n = g.multi ? Math.max(2, g.minPlayers ?? 2) : (g.seatCount?.(rules) ?? 2);
    const names = Array.from({ length: n }, (_, i) => `人${i + 1}`);
    const root = document.createElement('div');
    root.className = 'board';
    root.id = 'board';
    document.body.replaceChildren(root);
    try {
      const st = g.multi ? g.init(n, 12345, { rules, prev: null }) : g.init({ rules, seed: 12345 });
      const opts = { canMove: false, onMove() {}, fresh: false, me: 0, names, rules, view: undefined,
        cpu: names.map(() => false), sub: names.map(() => false), away: names.map(() => false), hidden: names.map(() => false), watching: false, stream() {} };
      g.render(root, st, opts);
      const a = root.firstElementChild;
      g.render(root, st, opts);
      const b = root.firstElementChild;
      res.push({ id, multi: !!g.multi, reuse: !!a && a === b, empty: !a });
    } catch (e) {
      res.push({ id, multi: !!g.multi, error: String(e?.message ?? e).slice(0, 160) });
    }
  }
  return res;
});
await browser.close();
stop();
const reuse = out.filter((r) => r.reuse);
const errs = out.filter((r) => r.error);
const empty = out.filter((r) => r.empty);
console.log(`調べたゲーム ${out.length}（盤 ${out.filter((r) => !r.multi).length}・カードとパーティー ${out.filter((r) => r.multi).length}）`);
console.log(`最初の子を使い回す 盤: ${reuse.filter((r) => !r.multi).map((r) => r.id).join(' ') || 'なし'}`);
console.log(`最初の子を使い回す カードとパーティー: ${reuse.filter((r) => r.multi).map((r) => r.id).join(' ') || 'なし'}`);
if (empty.length) console.log(`何も描かない: ${empty.map((r) => r.id).join(' ')}`);
for (const r of errs) console.log(`描けない: ${r.id}（${r.error}）`);
process.exit(errs.length ? 1 : reuse.length ? 2 : 0);
