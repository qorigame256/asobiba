// 観戦の人が「👀 見る画面」でほかの人を選んだとき、その人が「あなた」と出ないかを、multi の全部のゲームで見る（2026-12-24）。
//   for i in 1 2 3 4 5 6 7 8; do echo names-$i; done | xargs -P4 -I{} node tools/run-checks.mjs tools/probes/watch-names.mjs {}   … 全部（4本同時）
//   WN_GAMES=<id,…> でゲームを絞る。新しい multi のゲームを足したら、その id で流す。
//   どのゲームも、詳細設定を最初のまま・1つずつ変えて、CPU どうしで進めながら（1つの設定で最大 STEPS 手・全部の席の画面で）描き、「あなた」と出た所と、押せる物が出た所を集める。
//   CPU が打たない場面（ウミガメのスープの出題 など）は、下の HUMAN の手で進める。
//   時間がたってから出る字（結果の見せ場など）と、人だけができる操作のあとの場面は見えない。
import { kit, q } from '../probe-kit.mjs';

const PARTS = 8;
export const checks = Object.fromEntries(Array.from({ length: PARTS }, (_, i) => [`names-${i + 1}`, { game: 'mannaka', args: ['--guests', '0'], max: 600 }]));

// 見るだけの人が押してよい物（自分の画面だけのこと: 並べ方・メモ・お題を隠す・盤の向き・役の一覧・鳴きなし・見る人の切り替え）と、押しても main.js が受けない盤のマス
const LOCAL = '.df-order, .jr-memo, .oe-pic, .hold-tgl, .ou-cell, .it-chair, .btn.ghost, .btn.secondary';
const LOCAL_IN = ['taru', 'mahjong', 'nanpure']; // .btn まで許すのはこのゲームだけ
const sweep = (part) => async ({ host, ok }) => {
  const ids = await q(host, async ({ part, PARTS, want }) => {
    const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
    const all = Object.keys(GAMES).filter((id) => GAMES[id].multi && !GAMES[id].live && (!want || want.includes(id)));
    return all.filter((_, i) => i % PARTS === part);
  }, { part, PARTS, want: process.env.WN_GAMES?.split(',') ?? null });
  for (const id of ids) {
    const v = await q(host, async ({ id, LOCAL }) => {
      const { GAMES } = await import(new URL('js/games/index.js', location.href).href);
      const G = GAMES[id], STEPS = 60, N = 4;
      document.getElementById('try')?.remove();
      const d = document.createElement('div');
      d.id = 'try';
      d.style.cssText = 'position:fixed;inset:0;z-index:40;background:#fff;overflow:auto';
      document.body.append(d);
      const names = ['ホスト', 'ゲスト', '三人目', '四人目'];
      const hit = new Map(), errs = new Map();
      let draws = 0, stuck = 0;
      // 人だけができる手: 場面 → [席, 手]
      const HUMAN = {
        umigame: (s) => (s.phase === 'pick' ? [s.setter, { t: 'pick', idx: 0 }] : s.phase === 'reply' ? [s.setter, s.pending.kind === 'ask' ? { t: 'reply', r: 'yes' } : { t: 'judge', ok: s.log.length > 9 }]
          : s.phase !== 'ask' ? null : s.giveup ? [[0, 1, 2, 3].find((p) => p !== s.setter && !s.giveup.yes.includes(p)), { t: 'see', ok: false }]
            : s.log.length === 4 && s.seeNo == null ? [s.turn, { t: 'reveal' }] : [s.turn, { t: s.log.length > 7 ? 'guess' : 'ask', text: '男は泣いていましたか' }]),
        wordwolf: (s) => (s.phase === 'guess' ? [s.accused, { t: 'guess', text: 'ねこ' }] : s.phase === 'judge' ? [[0, 1, 2, 3].find((p) => !s.wolves.includes(p)), { t: 'judge', ok: false }] : null),
      }[id];
      const runs = [{}];
      for (const o of G.settings ?? []) for (const x of o.choices ? o.choices.map((c) => c[0]) : [true, false]) if (x !== o.def) runs.push({ [o.key]: x });
      const base = Object.fromEntries((G.settings ?? []).map((o) => [o.key, o.def]));
      const end = Date.now() + 60000;
      const look = (el, rule, me) => {
        const add = (k) => { k = k.replace(/\s+/g, ' ').trim().replace(/\d+/g, '#').slice(0, 90); if (!hit.has(k)) hit.set(k, `${rule} 席${me}`); };
        for (const e of el.querySelectorAll('button:not([disabled]), input:not([disabled]), select, textarea')) {
          if (!e.closest('[hidden]') && !e.matches(LOCAL)) add(`押せる物: ${e.className || e.tagName} ${e.textContent || e.placeholder || ''}`);
        }
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (w.nextNode()) if (/あなた/.test(w.currentNode.data)) add('字: ' + w.currentNode.parentElement.textContent);
        for (const e of el.querySelectorAll('[title],[aria-label],[placeholder],[data-t]')) for (const a of ['title', 'aria-label', 'placeholder', 'data-t']) if (/あなた/.test(e.getAttribute(a) ?? '')) add(`${a}: ${e.getAttribute(a)}`);
      };
      for (const r of runs) {
        const n = Math.max(G.min ?? 2, Math.min(G.max ?? N, N));
        const rule = JSON.stringify(r);
        let s;
        try { s = G.init(n, 4242, { rules: { ...base, ...r } }); } catch (e) { errs.set('init ' + e.message, rule); continue; }
        const nm = Array.from({ length: n }, (_, i) => names[i] ?? `人${i + 1}`);
        for (let i = 0; i < STEPS && s && Date.now() < end; i++) {
          for (let me = 0; me < n; me++) {
            d.innerHTML = '<div></div>';
            const el = d.firstChild;
            try {
              G.render(el, s, { me, names: nm, full: nm, icons: nm.map(() => ''), cpu: nm.map(() => false), away: nm.map(() => false), sub: nm.map(() => false), hidden: nm.map(() => false), fresh: i > 0, watching: true, canMove: false, rules: { ...base, ...r }, onMove() {}, stream() {} });
              draws++;
              look(el, rule, me);
            } catch (e) { errs.set('render ' + e.message, rule); }
          }
          if (G.result(s)) break;
          const acts = nm.map((_, p) => p).filter((p) => (G.canAct ? G.canAct(s, p) : G.turn?.(s) === p));
          let b = null;
          const hm = HUMAN?.(s);
          if (hm) b = G.apply(s, { ...hm[1], p: hm[0] });
          if (!b) for (const p of acts) { let m = null; try { m = G.cpu(s, p); } catch (e) { errs.set('cpu ' + e.message, rule); } if (m) b = G.apply(s, { ...m, p }); if (b) break; }
          if (!b) { const f = G.referee?.(s); if (f) b = G.apply(s, { ...f.move, p: -1 }); }
          if (!b) { stuck++; break; }
          s = b;
          if (i % 10 === 9) await new Promise((f) => setTimeout(f, 0));
        }
      }
      d.remove();
      return { name: G.name, runs: runs.length, draws, stuck, late: Date.now() >= end, hit: [...hit], errs: [...errs] };
    }, { id, LOCAL: LOCAL_IN.includes(id) ? LOCAL : LOCAL.replace(/, \.btn.*/, '') });
    const tail = `${v.runs}通り・${v.draws}回描いた${v.stuck ? `・途中で止まった ${v.stuck}` : ''}${v.late ? '・時間切れ' : ''}`;
    if (v.errs.length) console.log(`  （${id} の例外: ${v.errs.slice(0, 3).map((x) => x.join(' ')).join(' / ')}）`);
    ok(`${id}: 観戦で選んだ人が「あなた」と出ず、押せる物が無い（${tail}）`, v.draws > 0 && !v.hit.length, '\n' + v.hit.map((x) => '      ' + x.join('   ← ')).join('\n'));
  }
};

export default kit(Object.fromEntries(Array.from({ length: PARTS }, (_, i) => [`names-${i + 1}`, sweep(i)])));
