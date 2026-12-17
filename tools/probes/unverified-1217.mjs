// docs/未確認のもの.md の「2026-12-15 の Codex の点検の直しのうち、画面の中の動き」を、画面に出さないブラウザで場面を作って確かめる（2026-12-17。tools/probe-kit.mjs の形）。
// まとめて流す: node tools/run-checks.mjs tools/probes/unverified-1217.mjs [名前 …]
//   chime-leave   … 待合室の音: 準備OK を押していない人が出て残りがそろうと、ホストに「出た」と「そろった」（と一言）。部屋を作った人が出ると、ゲストに「出た」（main.js の lobbyChime・onMessage の leave）
//   join-fold     … ホームの「🔑 コードで入る」の欄にコードを打ってすぐ閉じたら、入らない（閉じなければ入る。main.js の join-code の input）
//   draw-stale    … ホストが「🎰 抽選」のメニューを開いている間にゲストが抽選を始めたら、古いメニューの「みんなで選ぶ」で引き直さない（main.js の openDrawMenu）
//   team-frame    … チーム戦の待合室（玉入れ）で、自分の札にチームの線と朱の枠の両方が付く（style.css の .lobby-list.team-cols > li[data-team].face-self）
//   kabu-press-sit … 株トレーダー: 「買う」の連打は直近1秒に6回まで。部屋を出た人の席に観戦の人が入ると、ほかの画面の札の名前も替わる（kabu.js の press・nameEls）
//   numtouch-end  … 数字タッチの取り合い: 決着のあとに描き直しても止まらない（numtouch.js の renderShare の ui.paint）。持ち主でない端末のホームに、はじめて遊んだゲームの札が
//                   読み込み直さずに出る（main.js の onRecords の playedShelf）
// 壊す確認の計画は tools/break-plans/unverified-1217.json。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kit, q, waitFor, startGame, grabState, armStamp, waitStamp } from '../probe-kit.mjs';
import { ownerMark } from '../play-common.mjs';

export const checks = {
  'chime-leave': { game: 'daifugo', args: ['--guests', '0'], max: 240 },
  'join-fold': { game: 'tictactoe', args: ['--guests', '0'], max: 180 },
  'draw-stale': { game: 'daifugo', args: ['--guests', '1'], max: 180 },
  'team-frame': { game: 'tamaire', args: ['--guests', '1'], max: 180 },
  'kabu-press-sit': { game: 'kabu', args: ['--guests', '1'], max: 300 },
  'numtouch-end': { game: 'numtouch', args: ['--guests', '1', '--rule', 'share=on', '--rule', 'size=4'], max: 400 },
};
export default kit({
  'chime-leave': chimeLeave, 'join-fold': joinFold, 'draw-stale': drawStale, 'team-frame': teamFrame, 'kabu-press-sit': kabuPressSit, 'numtouch-end': numtouchEnd,
});

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const leaveRoom = async (p) => {
  await q(p, () => document.getElementById('btn-leave').click()); // 小窓などが上にあっても押す
  await p.click('.leave-pop:not(.closing) .btn:has-text("出る")', { timeout: 5000 });
};
const freshPage = async (host) => {
  const c = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'ja-JP' });
  return c;
};

/* ---------- 待合室の音（uiux30-lobby-sound.mjs と同じ聞き分け方: 鳴らした音の長さを app/sounds/<名前>.wav と突き合わせる） ---------- */
const SOUNDS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'sounds');
const secOf = (file) => {
  const b = fs.readFileSync(path.join(SOUNDS, file));
  const at = b.indexOf('data');
  return (b.readUInt32LE(at + 4) / b.readUInt16LE(32) / b.readUInt32LE(24)).toFixed(2);
};
const MINE = ['join', 'leave', 'allready', 'drawn'];
const NAME = Object.fromEntries(MINE.map((n) => [secOf(`${n}.wav`), n]));
function record(names) {
  window.__snd = [];
  window.__toasts = [];
  const o = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { const d = this.buffer.duration.toFixed(2); window.__snd.push(names[d] ?? `other${d}`); return o.apply(this, a); };
  const watch = () => {
    const box = document.getElementById('toast');
    if (!box) { setTimeout(watch, 100); return; }
    new MutationObserver(() => { for (const x of box.children) if (!window.__toasts.includes(x.textContent)) window.__toasts.push(x.textContent); }).observe(box, { childList: true, subtree: true });
  };
  watch();
}
const take = (p) => p.evaluate(() => { const s = window.__snd.filter((x) => !x.startsWith('other')); const t = window.__toasts; window.__snd = []; window.__toasts = []; return { s, t }; });

async function chimeLeave({ host, join, sleep, base, code, ok }) {
  const clash = fs.readdirSync(SOUNDS).filter((f) => f.endsWith('.wav') && !MINE.includes(f.slice(0, -4)) && secOf(f) in NAME);
  ok('前提: 待合室の音の長さがほかの音と重ならない', clash.length === 0, clash);
  await host.click('#board'); // 音の準備（最初の操作で AudioContext を作る）
  await host.evaluate(record, NAME);
  const c = await freshPage(host);
  await c.addInitScript(record, NAME);
  const g1 = await c.newPage();
  await g1.goto(`${base}?room=${code}`);
  await g1.fill('#ask-name', 'ゆうき');
  await g1.press('#ask-name', 'Enter');
  await g1.waitForSelector('#screen-play:not([hidden])');
  const g2 = await join('みお');
  await sleep(5000); // 入ってから部屋の人に数えられるまで数秒かかることがある
  await take(host); await take(g1);
  await g1.click('#dock button:has-text("準備OK")');
  await sleep(1500);
  const ready1 = { host: await take(host), g1: await take(g1) };
  ok('前提: 1人だけ準備OK（みおはまだ）では、ホストにそろった音が鳴らない', !ready1.host.s.includes('allready'), ready1);
  await leaveRoom(g2);
  await sleep(2500);
  const left = { host: await take(host), g1: await take(g1) };
  ok('1 準備OK を押していない人が出て残りがそろうと、ホストに「出た」「そろった」の音', same(left.host.s, ['leave', 'allready']), left);
  ok('2 そのときホストに「全員の準備ができました」の一言', left.host.t.some((t) => t.includes('全員の準備ができました')), left.host.t);
  ok('3 ゲストには「出た」だけ', same(left.g1.s, ['leave']), left.g1);
  await leaveRoom(host);
  await sleep(2500);
  const hostGone = await take(g1);
  ok('4 部屋を作った人が出ると、ゲストに「出た」の音', same(hostGone.s, ['leave']), hostGone);
  return { ready1, left, hostGone };
}

/* ---------- コードの欄を閉じたら入らない ---------- */
async function joinFold({ host, sleep, base, code, ok, shot }) {
  // 欄を畳む「🔑 コードで入る」は持ち主の端末にだけ出る（持ち主でない端末は欄が開いたままで閉じられない）ので、持ち主の印を入れた別の端末で見る
  const c = await freshPage(host);
  const { ownerKey, storeKey } = ownerMark();
  await c.addInitScript(([k, v]) => localStorage.setItem(k, v), [storeKey, ownerKey]);
  const p = await c.newPage();
  await p.goto(base);
  await p.waitForSelector('#screen-home:not([hidden])');
  await p.click('#btn-join-open');
  await p.waitForSelector('#join-fold.open');
  await p.keyboard.type(code);
  await q(p, () => document.getElementById('btn-join-open').click()); // 打ってすぐ（入るまでの 0.35秒より前に）閉じる
  const closedAt = await q(p, () => document.getElementById('join-fold').classList.contains('open'));
  await sleep(2000);
  const stay = await q(p, () => ({ home: !document.getElementById('screen-home').hidden, ask: !!document.querySelector('#ask-name'), play: !document.getElementById('screen-play').hidden }));
  ok('前提: 欄が閉じた', closedAt === false, closedAt);
  ok('1 打ってすぐ欄を閉じたら、部屋に入らない（ホームのまま）', stay.home && !stay.ask && !stay.play, stay);
  await shot(p, 'join-fold-closed');
  // 比べ: 閉じなければ入る（同じ道で入れることを見て、1 が「そもそも入れない」で通っていないことを確かめる）
  await p.click('#btn-join-open');
  await p.fill('#join-code', '');
  await p.keyboard.type(code);
  const asked = await waitFor(p, () => !!document.querySelector('#ask-name'), null, 6000);
  ok('2 比べ: 閉じずに待てば、同じコードで部屋に入る（名前を聞かれる）', asked);
  return { stay };
}

/* ---------- 古い抽選のメニュー ---------- */
async function drawStale({ host, guests, sleep, code, ok, shot }) {
  const [g] = guests;
  const drawOf = () => q(host, (code) => JSON.parse(sessionStorage.getItem('bg2-room-' + code) ?? 'null')?.draw ?? null, code);
  await sleep(2500);
  await host.click('.lg-draw');
  const menu = await waitFor(host, () => !!document.querySelector('.draw-menu'), null, 3000);
  ok('前提: ホストの抽選のメニューが開いた', menu);
  await g.click('.lg-draw');
  const started = await waitFor(host, (code) => !!JSON.parse(sessionStorage.getItem('bg2-room-' + code) ?? 'null')?.draw, code, 8000);
  const d0 = await drawOf();
  ok('前提: ゲストが抽選を始めた（ホストの部屋に抽選が入った）', started && !!d0, d0);
  const still = await q(host, () => !!document.querySelector('.draw-menu .pf-acts button'));
  await shot(host, 'draw-stale-host');
  if (!still) {
    ok('1 古いメニューが残っていない（抽選が始まった描き直しで閉じた。古いメニューを押す場面は起きない）', true);
    return { d0, still };
  }
  await q(host, () => [...document.querySelectorAll('.draw-menu .pf-acts button')].find((b) => b.textContent.includes('みんなで選ぶ')).click());
  await sleep(1500);
  const d1 = await drawOf();
  ok('1 開いたままの古いメニューで「みんなで選ぶ」を押しても、ゲストが始めた抽選のまま（引き直さない）', d1 && d1.n === d0.n && d1.by === d0.by, { d0: { n: d0.n, by: d0.by }, d1: d1 && { n: d1.n, by: d1.by } });
  return { still, n: [d0.n, d1?.n] };
}

/* ---------- チーム戦の待合室の自分の札 ---------- */
async function teamFrame({ host, guests, sleep, ok, shot }) {
  await sleep(3000);
  const looks = [];
  for (const p of [host, guests[0]]) {
    looks.push(await q(p, () => {
      const li = document.querySelector('.lobby-list.team-cols > li[data-team].face-self:not(.team-head)');
      if (!li) return null;
      const bs = getComputedStyle(li).boxShadow;
      return { text: li.textContent.trim().slice(0, 20), bs, others: [...document.querySelectorAll('.lobby-list.team-cols > li[data-team]:not(.team-head):not(.face-self)')].map((x) => getComputedStyle(x).boxShadow) };
    }));
  }
  await shot(host, 'team-frame-host');
  // 2つの影: チームの線（inset 4px 0 0）と朱の枠（0 0 0 2px）
  const both = (x) => !!x && /inset/.test(x.bs) && /0px 0px 0px 2px/.test(x.bs) && x.bs.split(/,(?![^(]*\))/).length === 2;
  ok('1 ホストの画面: 自分の札にチームの線と朱の枠の両方', both(looks[0]), looks[0]);
  ok('2 ゲストの画面: 自分の札にチームの線と朱の枠の両方', both(looks[1]), looks[1]);
  ok('3 ほかの人の札にはチームの線だけ（朱の枠は無い）', looks.every((x) => x?.others.length && x.others.every((b) => /inset/.test(b) && !/0px 0px 0px 2px/.test(b))), looks.map((x) => x?.others));
  return looks;
}

/* ---------- 株トレーダー: 連打と空いた席の名前 ---------- */
const kabuPress = (p, times) => q(p, (times) => {
  const s = window.__s, me = window.__o.me;
  const k = s.cnt[me];
  let c = 0;
  for (let i = 1; i < s.px.length; i++) if (s.px[i][0] < s.px[c][0]) c = i;
  const b = document.querySelectorAll('#board .kbu-buy')[c];
  for (let i = 0; i < times; i++) b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  return { before: k, c };
}, times);
const cntOf = (p, seat) => q(p, (seat) => window.__s.cnt[seat ?? window.__o.me], seat);

async function kabuPressSit(ctx) {
  const { host, guests, join, sleep, ok, shot } = ctx;
  const [g] = guests;
  for (const p of [host, g]) await grabState(p, 'kabu');
  await startGame(ctx);
  const open = await waitFor(g, () => window.__s?.phase === 'open', null, 15000);
  ok('前提: 取引が始まった', open);
  const seat = await q(g, () => window.__o.me);
  const a = await kabuPress(g, 10);
  await sleep(700);
  const n1 = await cntOf(g) - a.before;
  ok('1 「買う」を一度に10回押すと、6回まで通る（直近1秒に6回）', n1 === 6, { n1, a });
  await sleep(1100);
  const b = await kabuPress(g, 10);
  await sleep(700);
  const n2 = await cntOf(g) - b.before;
  ok('2 1秒たてば、また6回まで押せる', n2 === 6, { n2, b });
  const reach = await waitFor(host, ({ seat, want }) => window.__s?.cnt?.[seat] === want, { seat, want: a.before + 12 }, 6000);
  ok('3 ホストの画面にも12回の売り買いが届く', reach, await cntOf(host, seat));
  // 空いた席: ゲストが部屋を出て、あとから入った人（観戦）がその席に入る
  await leaveRoom(g);
  await sleep(2500);
  const g2 = await join('みお');
  await g2.click('button:has-text("代わりに入る")', { timeout: 10000 });
  const named = await waitFor(host, () => [...document.querySelectorAll('#board .kbu-name')].some((e) => e.textContent.includes('みお')), null, 10000);
  const names = await q(host, () => [...document.querySelectorAll('#board .kbu-name')].map((e) => e.textContent));
  await shot(host, 'kabu-sit-host');
  ok('4 ホストの画面の札の名前が、席に入った人（みお）に替わる', named && !names.some((t) => t.includes('ゲスト1')), names);
  const mine = await waitFor(g2, () => [...document.querySelectorAll('#board .kbu-name')].some((e) => e.textContent === 'あなた'), null, 8000);
  ok('5 席に入った人の画面では、その札が「あなた」', mine, await q(g2, () => [...document.querySelectorAll('#board .kbu-name')].map((e) => e.textContent)));
  return { n1, n2, names };
}

/* ---------- 数字タッチの取り合い: 決着のあとの描き直し・持ち主でない端末のホーム ---------- */
async function numtouchEnd(ctx) {
  const { pages, guests, sleep, ok, shot, timeLeft, overTime } = ctx;
  const [g] = guests;
  const homeBefore = await q(g, () => !!document.querySelector('#game-list .tile[data-id="numtouch"]'));
  for (const p of pages) {
    await grabState(p, 'numtouch');
    await armStamp(p);
    await q(p, () => { window.__rules = Object.fromEntries((window.__G.settings ?? []).map((x) => [x.key, x.def])); });
  }
  await startGame(ctx);
  let over = false;
  while (!over && timeLeft() > 30000) {
    for (const p of pages) {
      await q(p, () => {
        const s = window.__s, o = window.__o, G = window.__G;
        if (!s || !o?.canMove || G.result(s)) return;
        const m = G.cpu(s, o.me, { ...window.__rules, ...(s.rules ?? {}) });
        if (m) o.onMove(m);
      }).catch(() => {});
    }
    over = (await Promise.all(pages.map((p) => q(p, () => !!(window.__s && window.__G.result(window.__s))).catch(() => false)))).every(Boolean);
    await sleep(300);
  }
  if (!over) { overTime('決着まで'); return null; }
  const stamped = await waitStamp(pages);
  ok('前提: 両方の画面で決着した', stamped.every(Boolean), stamped);
  await sleep(1500);
  // 決着のあとに描き直す: 「👓 見やすさ」で字の大きさを「大きい」にする（html の class が変わり、盤の印 boardSig が変わってゲームの render が呼ばれる。
  //   「✅ もう一回」の票や画面の幅の変化では盤の印が変わらず、ゲームの render は呼ばれなかった）
  for (const p of pages) {
    await q(p, () => { window.__after = 0; const G = window.__G; const r = G.render; G.render = function () { window.__after++; return r.apply(this, arguments); }; });
  }
  for (const p of pages) {
    await ctx.menu(p, '👓 見やすさ');
    await p.click('.view-row:has(.pv-big) .view-opt[data-v="1"]', { timeout: 5000 });
    await q(p, () => [...document.querySelectorAll('.invite-pop .btn')].find((b) => b.textContent === '閉じる')?.click());
  }
  await sleep(1500);
  const after = await Promise.all(pages.map((p) => q(p, () => ({ n: window.__after, review: !!document.querySelector('#board .kj-wrap'), end: !!(window.__s && window.__G.result(window.__s)) }))));
  ok('1 決着のあと、描き直しが起きた（ゲームの render が呼ばれた）', after.every((x) => x.n > 0), after);
  ok('2 描き直しても決着の画面が出たまま', after.every((x) => x.review && x.end), after);
  await shot(g, 'numtouch-end-guest');
  // 持ち主でない端末（ゲスト）のホームに、はじめて遊んだゲームの札が出る（読み込み直さずに）
  await leaveRoom(g);
  await g.waitForSelector('#screen-home:not([hidden])');
  await sleep(800);
  const homeAfter = await q(g, () => [...document.querySelectorAll('#game-list .tile')].map((t) => t.dataset.id));
  await shot(g, 'numtouch-home-guest');
  ok('前提: 遊ぶ前のゲストのホームに数字タッチの札は無い', !homeBefore, homeBefore);
  ok('3 部屋を出たゲスト（持ち主でない端末）のホームに、数字タッチの札が出る', homeAfter.includes('numtouch'), homeAfter);
  return { after, homeAfter };
}
