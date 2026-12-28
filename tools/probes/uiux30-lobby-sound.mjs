// 待合室の音（2026-12-10。main.js の lobbyChime・setReady・drawnToast。room.md「UI・UX の30回目」の3）を、人2〜4人の部屋で確かめる。play-two.mjs の --script 用。
//   node tools/play-two.mjs daifugo --guests 0 --no-start --script tools/probes/uiux30-lobby-sound.mjs
// 見ること（返した値。各場面でホストと1人目のゲストが鳴らした待合室の音）:
//   join1 = 1人目が入った（ホストだけ join。入った本人は鳴らない） / ready = 準備OK がそろった（ホストだけ allready）/ drawn = 抽選で決まった（2人とも drawn）
//   join2 = 2人目が入った（2人とも join） / leave2 = 2人目が「← ホーム」で出た（2人とも leave。残りの全員が準備OK なので、ホストは allready も） / inGame = 対局中に3人目が入った（どちらも鳴らない）
// 音は AudioBufferSourceNode の start を包み、鳴らした音の長さで見分ける（ブラウザは音を自分の速さに直して読むのでサンプル数は使えない）。
// 長さは app/sounds/<名前>.wav から読むので、音を替えてもこのまま流せる。ほかの音と長さ（小数2桁）が重なったら、その旨を返す。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SOUNDS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'app', 'sounds');
const secOf = (file) => {
  const b = fs.readFileSync(path.join(SOUNDS, file));
  const at = b.indexOf('data');
  return (b.readUInt32LE(at + 4) / b.readUInt16LE(32) / b.readUInt32LE(24)).toFixed(2);
};
const MINE = ['join', 'leave', 'allready', 'drawn'];
const NAME = Object.fromEntries(MINE.map((n) => [secOf(`${n}.wav`), n]));
const clash = fs.readdirSync(SOUNDS).filter((f) => f.endsWith('.wav') && !MINE.includes(f.slice(0, -4)) && secOf(f) in NAME);

function record(names) {
  window.__snd = [];
  const o = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...a) { const d = this.buffer.duration.toFixed(2); window.__snd.push(names[d] ?? `other${d}`); return o.apply(this, a); };
}
const take = (p) => p.evaluate(() => { const s = window.__snd.filter((x) => !x.startsWith('other')); window.__snd = []; return s; });

export default async function ({ host, join, sleep, base, code }) {
  const out = { clash };
  await host.click('#board'); // 音の準備（最初の操作で AudioContext を作る）
  await host.evaluate(record, NAME);
  // 1人目のゲストは、読み込む前から記録する入れ物で入る（入って最初に届く部屋の知らせで、入った本人に join が鳴らないことも見るため。play-two の join では記録が間に合わない）
  const ctx = await host.context().browser().newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP' });
  await ctx.addInitScript(record, NAME);
  const g1 = await ctx.newPage();
  await g1.goto(`${base}?room=${code}`);
  await g1.fill('#ask-name', 'ゆうき');
  await g1.press('#ask-name', 'Enter'); // この操作で音の準備もできる
  await g1.waitForSelector('#screen-play:not([hidden])');
  await sleep(2500);
  out.join1 = { host: await take(host), g1: await take(g1) };
  await g1.click('#dock button:has-text("準備OK")');
  await sleep(1500);
  out.ready = { host: await take(host), g1: await take(g1) };
  await host.click('.lg-acts .lg-draw'); // 2026-12-10 から「🎰 抽選」の「👥 みんなで選ぶ」（UI・UX の32回目の5）
  await host.click('.draw-menu button:has-text("みんなで選ぶ")');
  await sleep(1500);
  await host.click('.draw-box .vote-tile >> nth=0');
  await g1.click('.draw-box .vote-tile >> nth=0');
  await sleep(2000);
  out.drawn = { host: await take(host), g1: await take(g1) };
  const g2 = await join('みお');
  await sleep(5000); // 入ってから部屋の人に数えられるまで数秒かかることがある
  out.join2 = { host: await take(host), g1: await take(g1) };
  await g2.click('#btn-leave');
  await sleep(400);
  await g2.click('.invite-pop:not(.closing) button:has-text("出る")');
  await sleep(2000);
  out.leave2 = { host: await take(host), g1: await take(g1) };
  for (const b of await g1.$$('#dock button:has-text("準備OK")')) await b.click();
  await sleep(1200);
  await take(host); await take(g1);
  await host.click('#dock button:has-text("始める")');
  await sleep(3000);
  await join('たける');
  await sleep(6000);
  out.inGame = { host: await take(host), g1: await take(g1), joined: await host.evaluate(() => document.body.textContent.includes('たける')) };
  // 決めたとおりかを1つずつ見る（OK / NG の行。NG があれば落ちる。壊す確認 tools/break-plans/uiux30-lobby-sound.json がこの行を拾う）
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const want = {
    clash: same(out.clash, []),
    join1: same(out.join1, { host: ['join'], g1: [] }),
    ready: same(out.ready, { host: ['allready'], g1: [] }),
    drawn: same(out.drawn, { host: ['drawn'], g1: ['drawn'] }),
    join2: same(out.join2, { host: ['join'], g1: ['join'] }),
    leave2: same(out.leave2, { host: ['leave', 'allready'], g1: ['leave'] }), // 1人目は抽選で札を選んだので準備OK のまま（2026-12-28。UI・UX の40回目の9）。まだの2人目が出て、全員そろう
    inGame: out.inGame.joined && same([out.inGame.host, out.inGame.g1], [[], []]),
  };
  for (const [k, ok] of Object.entries(want)) console.log(`${ok ? 'OK' : 'NG'}  ${k}`);
  if (Object.values(want).some((ok) => !ok)) throw new Error(`待合室の音が決めたとおりでない: ${JSON.stringify(out)}`);
  return out;
}
