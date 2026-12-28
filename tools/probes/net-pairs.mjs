// 中継サーバーの入口の間で、片方の向きだけ知らせが届かない不調が、いま起きているかを測る（2026-12-29。15秒ほど。アプリのコードは通さない）。
// 使い方: node tools/probes/net-pairs.mjs [つなぐ数（既定 12）]
// すること: アプリと同じ中継サーバーへ、同じトピックに12個つなぎ、1個ずつ順に1通送って、どの組に届いたかを数える（自分へ戻った数は別に数える）。
//   全部届けば正常。「自分には全部戻るのに、ほかへは届かない組がある」なら、友だちが部屋に入れないことがある不調（main.js の renewCheck が、つなぎ直して抜け出そうとする）。
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT, startServer } from '../play-common.mjs';
import { BROKER_URL as OURS } from '../../app/js/net.js';
const BROKER_URL = process.env.BROKER ?? OURS; // ほかの中継サーバーと比べるとき
const N = Number(process.argv[2]) || 12;
const pw = createRequire(import.meta.url)(path.join(process.env.HEADLESS_SHOT_MODULES ?? path.resolve(ROOT, '..', 'Claudeの使い道', 'tools', 'screen-check', 'node_modules'), 'playwright-core'));
const { base, stop } = await startServer(path.join(ROOT, 'app'));
let browser = null;
for (const channel of ['chrome', 'msedge']) { try { browser = await pw.chromium.launch({ channel, headless: true }); break; } catch { /* 次 */ } }
try {
  const page = await browser.newPage();
  await page.goto(base);
  await page.waitForFunction(() => typeof mqtt !== 'undefined');
  const v = await page.evaluate(async ({ URL, N }) => {
    const topic = 'np-' + Math.random().toString(36).slice(2, 12), got = Array.from({ length: N }, () => new Set());
    const cs = await Promise.all(Array.from({ length: N }, (_, i) => new Promise((done) => {
      const c = mqtt.connect(URL, { clientId: 'np_' + i + '_' + Math.random().toString(36).slice(2, 8), clean: true, reconnectPeriod: 0, connectTimeout: 10000 });
      c.on('message', (_, m) => got[i].add(Number(m.toString())));
      c.on('connect', () => c.subscribe(topic, { qos: 1 }, (e) => done(e ? null : c)));
      c.on('error', () => done(null)); setTimeout(() => done(null), 11000);
    })));
    for (const [i, c] of cs.entries()) { c?.publish(topic, String(i), { qos: 1 }); await new Promise((r) => setTimeout(r, 250)); }
    await new Promise((r) => setTimeout(r, 4000));
    const out = { つないだ数: cs.filter(Boolean).length, 自分へ: 0, ほかへ: 0, ほかの組: 0, 届き方: [] };
    cs.forEach((a, i) => { if (!a) return; let row = ''; cs.forEach((b, k) => { if (!b) { row += ' '; return; } const ok = got[k].has(i); row += ok ? '○' : '×'; if (i === k) out.自分へ += ok; else { out.ほかの組 += 1; out.ほかへ += ok; } }); out.届き方.push(row); });
    cs.forEach((c) => c?.end(true));
    return out;
  }, { URL: BROKER_URL, N });
  console.log(`つないだ数 ${v.つないだ数}・自分へ戻った ${v.自分へ}/${v.つないだ数}・ほかへ届いた ${v.ほかへ}/${v.ほかの組}\n縦 = 送った側、横 = 受けた側\n${v.届き方.join('\n')}`);
} finally { await browser?.close(); await stop?.(); }
