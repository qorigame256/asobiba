// 盤のゲームの状態の欄（info）が、対局の途中で行を増やしたり減らしたりしないこと（増減すると盤が上下に動く。2027-01-02）と、光線の鏡の CPU が「もう1手！」を読める長さだけ待つことを、画面なしで確かめる（数秒）。
// 使い方: node tools/probes/waku0102-c-logic.mjs（だめなら終了コード 1）。実際の px は tools/probes/waku0102-c.mjs（画面あり）で測る
const { GAMES } = await import('../../app/js/games/index.js');
let bad = 0, r = 20270102;
Math.random = () => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return r / 4294967296; };
const ok = (name, v, more) => { console.log(`${v ? 'OK' : 'NG'}  ${name}${v ? '' : '  ' + JSON.stringify(more)}`); if (!v) bad++; };
const TASUU = await import('../../app/js/games/tasuu.js');
// 詳細設定の手（引き潮・待つ・石を動かす・引っ越し）は CPU があまり使わないので、ときどきこちらで選ぶ
const RARE = {
  shio: (s) => (s.ebb?.[s.turn] && s.tide >= 1 ? [3 * 49] : []), omosa: (s) => (s.wait?.[s.turn] ? [36 * 36] : []),
  tasuu: (s) => [...(s.shift ? TASUU.shiftMoves(s) : []), ...(s.big ? [0, 1, 2, 3, 4].map((z) => z + 10) : [])],
  akari: (s) => (s.mv && !s.mv[s.turn] ? s.order.filter((c) => s.lamps[c] === s.turn).flatMap((c) => [10000 + c * 100 + ((c * 7 + 3) % 81)]) : []),
};
const play = (id, over, games, see) => {
  const G = GAMES[id], rules = { ...Object.fromEntries((G.settings ?? []).map((x) => [x.key, x.def])), cpu: 'weak', ...over };
  for (let g = 0; g < games; g++) {
    let s = G.init({ rules, seed: 300 + g, n: rules.players ?? 2 });
    for (let k = 0; k < 400 && !G.result(s); k++) {
      see(s, G, g, k);
      const L = RARE[id] && Math.random() < 0.3 ? RARE[id](s).filter((x) => G.apply(s, x)) : [];
      const n = G.apply(s, L.length ? L[Math.floor(Math.random() * L.length)] : G.cpu(s, s.turn, rules));
      if (!n) throw new Error(`${id} の CPU が打てない手`);
      s = n;
    }
  }
};
// 引き潮の「あと1回／使った」の行は、4人では始めから2段で、字が替わっても幅が同じ（style.css の .sio-eb）なので長さを見ない
// 字の幅の目安（em）: かな・漢字・絵文字は1、英数字と半角の記号は0.62、半角の空きは0.3。<small> の1行に入るのは、幅320・字「大きい」で 20.4em
const em = (t) => [...t].reduce((a, c) => a + (c === '\u200b' || c === '\ufe0f' ? 0 : c.codePointAt(0) < 0x2e80 && !'→・（）！…🌊'.includes(c) ? (c === ' ' ? 0.3 : 0.62) : 1), 0);
for (const [id, over, games, name] of [
  ['shio', {}, 3, '満ち潮の島'], ['shio', { players: 4, ebb: true }, 6, '満ち潮の島（4人・引き潮）'], ['omosa', { burden: true }, 4, '重さの手番（取られた重さ）'], ['omosa', { wait: true }, 4, '重さの手番（待つ）'],
  ['reversi', { players: 4 }, 3, 'リバーシ（4人）'], ['reversi', {}, 4, 'リバーシ'], ['reversi', { corner: true, size: 6 }, 8, 'リバーシ（角でもう1手）'], ['tasuu', { shift: true }, 4, '多数決の陣地（石を動かす）'],
  ['tasuu', { players: 4, together: true }, 4, '多数決の陣地（4人・一斉に置く）'], ['sukumi', { fuse: true }, 4, '三すくみの駒（伏せ駒）'], ['mancala', {}, 3, 'マンカラ'], ['connect4', { lastcol: 'on' }, 4, '四目並べ（続けて同じ列に置けない）'],
  ['akari', { players: 4, move: true }, 3, '灯りの陣取り（4人・引っ越し）'], ['yajirushi', {}, 2, '矢印の盤'],
]) {
  const rows = new Map(), long = new Set();
  play(id, over, games, (s, G, g, k) => {
    const info = G.info(s), n = info === '' ? 0 : 1 + (info.match(/<br>/g) ?? []).length;
    if (!rows.has(n)) rows.set(n, `${g + 1}局${k}手 ${info.replace(/<[^>]+>/g, '|').slice(0, 90)}`);
    for (const line of info.split('<br>')) if (/^<small>(?!引き潮:).*<\/small>$/.test(line) && em(line.replace(/<[^>]+>/g, '')) > 20.4) long.add(line.replace(/<[^>]+>/g, ''));
  });
  ok(`${name}: 始めから決着の前まで、状態の欄の行の数が同じ`, rows.size === 1, [...rows]);
  ok(`${name}: 小さい字の一言が、幅320・字「大きい」の1行に入る長さ`, !long.size, [...long].slice(0, 3));
}
let seen = 0, short = [];
play('kousen', {}, 3, (s, G) => {
  if (!(s.ply % 2 === 0 && s.lit > 0)) return;
  seen++;
  const shown = 300 + (Math.max(...s.beams.map((b) => b.length)) + 1) * 55 + 400 + 650; // 光が着いて、「先」の印が滑り終わり、「もう1手！」が出る時刻
  if (G.cpuDelay(s) < shown + 800) short.push([shown, G.cpuDelay(s)]);
});
ok('光線の鏡: 光ったあと続けて打つ CPU は、「もう1手！」が出てから0.8秒より長く待つ', seen > 10 && !short.length, { seen, short: short.slice(0, 3) });
console.log(bad ? `waku0102-c-logic NG ${bad}件` : 'waku0102-c-logic OK');
process.exit(bad ? 1 : 0);
