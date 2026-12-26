// 観戦の「👀 見る画面」の欄を出すゲームの一覧（main.js の WATCH_GAMES）が、実際の見え方と合っているかの確認（2026-12-25 本人の決定: 人を選んでも見え方が変わらないゲームでは欄を出さない）。
//   node tools/probes/watch-seat.mjs           … 全部のゲームを、詳細設定は最初のままで
//   node tools/probes/watch-seat.mjs <id> …    … そのゲームを、詳細設定を1つずつ変えて全部（新しい multi のゲームを足したら流す）
// CPU どうしで進めながら、同じ局面を「みんなの画面」と「席1（変わらなければ席0も）を選んだ画面」で描き、字・形・canvas に描く命令を比べる（名前の札の枠だけは比べない）。
//   一覧にあるのに変わらない → NG。一覧に無いのに変わる → NG（手札や自分の盤のあるゲームなら WATCH_GAMES に足す。無いなら KNOWN に理由を書く）。
import { advance, T } from './node-dom.mjs';
import fs from 'node:fs';

// 変わるが、手札や自分だけの盤ではないので欄を出さないもの
const KNOWN = {
  blackjack: '結果の字の色だけ（札は観戦の画面でもともと全部見える）',
  tamaire: '自分の側の色だけ',
  tsoccer: '自分の側の色だけ',
  danmaku: 'スローの設定の印だけ',
  memory: '名前の札の並びだけ（選んだ人が先頭に来る）',
  rhythm: '見分けられない: まん中の丸を document から探すので、2つの盤を同時に描くこの台本では片方だけ光る',
};
// 本人の端末から続けて届く、見た目だけの中身（それが無いと、選んだ人の盤が出ない）
const STREAM = { nanpure: (s) => ({ f: 3, k: s.q ?? 0, g: s.puzzle.map((v) => v || 5).join('') }) };
const TICKS = 70, STEP = 500; // 1つの設定で進める回数と、1回の長さ（ms。偽の時計）
T.frame = 250; // 描き替えを間引く（全部で2万回を超えるため）
const want = process.argv.slice(2);
const src = fs.readFileSync(new URL('../../app/js/main.js', import.meta.url), 'utf8');
const LIST = new Set(/^const WATCH_GAMES = new Set\(\[(.*)\]\);/m.exec(src)[1].match(/\w+/g));
const load = async (run) => (await import(`../../app/js/games/index.js?run=${run}`)).GAMES;
const L = await load('logic'), ALL = await load('all'), ONE = await load('one'); // 局面を進める実体・みんなの画面・選んだ画面
const seeded = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// CPU が打たない場面を進める手: [席, 手]
const HUMAN = {
  umigame: (s) => (s.phase === 'pick' ? [s.setter, { t: 'pick', idx: 0 }] : s.phase === 'reply' ? [s.setter, s.pending.kind === 'ask' ? { t: 'reply', r: 'yes' } : { t: 'judge', ok: s.log.length > 9 }]
    : s.phase !== 'ask' || s.giveup ? null : [s.turn, { t: s.log.length > 7 ? 'guess' : 'ask', text: '男は泣いていましたか' }]),
  wordwolf: (s) => (s.phase === 'guess' ? [s.accused, { t: 'guess', text: 'ねこ' }] : s.phase === 'judge' ? [[0, 1, 2, 3].find((p) => !s.wolves.includes(p)), { t: 'judge', ok: false }] : null),
  oogiri: (s) => { const p = s.phase === 'write' ? s.said.findIndex((x) => x === null) : -1; return p >= 0 ? [p, { t: 'say', q: s.q, text: 'こたえ' + p }] : null; },
};
const lines = (root) => {
  const out = [];
  const walk = (n, d) => { for (const c of n.childNodes) {
    if (c.nodeType === 3) { if (c._d.trim()) out.push('字 ' + c._d.trim()); continue; }
    if (c.nodeType !== 1) continue;
    const at = [...c._attrs].map(([k, v]) => (k === 'class' ? 'class=' + String(v).split(/\s+/).filter((x) => x && x !== 'me' && x !== 'mine').join(' ') : `${k}=${v}`)).join(' ');
    out.push(`${d}${c.localName} ${at} {${c._style?.cssText ?? ''}}`);
    walk(c, d + '.');
  } };
  walk(root, '');
  return out.join('\n');
};
const bad = [], errs = [];
let shown = 0, games = 0;
for (const id of Object.keys(L)) {
  const G = L[id];
  if (!G.multi || G.live || (want.length && !want.includes(id))) continue;
  games++;
  const base = Object.fromEntries((G.settings ?? []).map((o) => [o.key, o.def]));
  const runs = [{}];
  if (want.length) for (const o of G.settings ?? []) for (const x of o.choices ? o.choices.map((c) => c[0]) : [true, false]) if (x !== o.def) runs.push({ [o.key]: x });
  let diff = null, draws = 0, ends = 0;
  for (const seat of [1, 0]) for (const [ri, rule] of runs.entries()) {
    if (diff && !want.length || !seat && (diff || !LIST.has(id) && !want.length)) break;
    const R = { ...base, ...rule };
    let n = G.seats ? G.seats(R) : Math.max(G.minPlayers ?? 2, Math.min(G.maxPlayers ?? 4, 4));
    if (G.evenTeams) { const k = G.teamCount?.(R) ?? 2; n = Math.ceil(n / k) * k; if (n > G.maxPlayers) n -= k; }
    const names = Array.from({ length: n }, (_, i) => '名' + 'アイウエオカキクケコ'[i]), no = names.map(() => false);
    T.q.length = 0; document.body.replaceChildren(); document.activeElement = document.body;
    const ra = document.createElement('div'), ro = document.createElement('div'); document.body.append(ra, ro);
    Math.random = seeded(5 + ri);
    let s = G.init(n, 4242 + ri, { rules: R, prev: null, cpus: [] });
    const O = (me, watching, fresh) => ({ me, names, cpu: names.map(() => true), sub: no, away: no, hidden: no, watching, canMove: false, fresh, onMove() {}, stream() {}, rules: R });
    let ca = [], co = [];
    globalThis.__cv = (cv, k, a) => { const x = `${k}(${a.map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : typeof v === 'string' ? v : typeof v)).join()})`; if (ra.contains(cv)) ca.push(x); else if (ro.contains(cv)) co.push(x); };
    const same = (f) => { const r = Math.random; Math.random = f; return () => { Math.random = r; }; };
    const draw = (fresh) => { for (const [g, el, o] of [[ALL[id], ra, O(-1, false, fresh)], [ONE[id], ro, O(seat, true, fresh)]]) { const back = same(seeded(99)); try { g.render(el, s, o); } catch (e) { errs.push(`${id}: ${e.message}`); } back(); } draws++; };
    const due = {};
    let key = null, at = 0, over = 0, dirty = true, idle = 0;
    for (let i = 0; i < TICKS && over < 8 && idle < 60 && !(diff && !want.length); i++) {
      if (dirty || i % 4 === 0) draw(dirty);
      dirty = false;
      if (STREAM[id]) for (const g of [ALL[id], ONE[id]]) for (const p of [0, 1]) g.onStream(STREAM[id](s), p);
      ca = []; co = [];
      const back = same(() => 0.5); advance(STEP); back();
      const a = lines(ra), o = lines(ro);
      if (a !== o || ca.join() !== co.join()) {
        const A = a.split('\n'), B = new Set(A), x = o.split('\n').find((v) => !B.has(v)) ?? A.find((v) => !o.includes(v)) ?? 'canvas の絵';
        diff ??= `${JSON.stringify(rule)} ${s.phase ?? ''}: ${x.trim().slice(0, 90)}`;
        if (!want.length) break;
      }
      if (G.result(s)) { over++; continue; }
      const go = (m, p) => { const b = m ? G.apply(s, { ...m, p }) : null; if (b) { s = b; dirty = true; } return !!b; };
      const hm = HUMAN[id]?.(s);
      if (!(hm && go(hm[1], hm[0]))) for (let p = 0; p < n; p++) {
        if (!G.canAct(s, p)) { due[p] = undefined; continue; }
        due[p] ??= T.now + (G.cpuDelay?.(s, p) ?? 900) * (1 + 0.1 * p);
        if (T.now < due[p]) continue;
        due[p] = undefined;
        let m = null; try { m = G.cpu(s, p, R); } catch (e) { errs.push(`${id} cpu: ${e.message}`); }
        if (go(m, p) && !G.realtime && !G.concurrent?.(s)) break;
      }
      const f = G.referee?.(s);
      if (!f) key = null;
      else if (f.key !== key) { key = f.key; at = T.now + f.ms; } else if (T.now >= at) { key = null; go(f.move, -1); }
      idle = dirty ? 0 : idle + 1;
    }
    if (over) ends++;
  }
  const has = LIST.has(id);
  if (has) shown++;
  if (!draws) bad.push(`${id}（${G.name}）: 1回も描けなかった`);
  else if (has && !diff) bad.push(`${id}（${G.name}）: 「見る画面」の一覧にあるのに、人を選んでも見え方が変わらない`);
  else if (!has && diff && !KNOWN[id]) bad.push(`${id}（${G.name}）: 人を選ぶと見え方が変わるのに、「見る画面」の一覧に無い ← ${diff}`);
  if (process.env.SHOW || want.length) console.log(`${id}（${G.name}）: ${runs.length}通り・${draws}回描いた・決着 ${ends}・${has ? '欄あり' : '欄なし'}・${diff ? '変わる ' + diff : '変わらない'}`);
}
for (const id of LIST) if (!L[id]?.multi || L[id].live) bad.push(`${id}: 一覧にあるが、カードゲームの形のゲームでない`);
if (!games) bad.push('調べたゲームが無い');
for (const e of new Set(errs)) bad.push('例外 ' + e);
for (const b of bad) console.log('NG  ' + b);
console.log(bad.length ? `NG ${bad.length}件` : `OK  観戦の「見る画面」は、人を選ぶと見え方が変わるゲームにだけ出す（${games}本・欄あり ${shown}本）`);
process.exit(bad.length ? 1 : 0);
