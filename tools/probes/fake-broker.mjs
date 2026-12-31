// 手元だけの仮の中継サーバー（2026-12-31 の見直しの直しの確かめ review1231-net.mjs が使う部品。単独では動かさない）。
// 本物の mqtt.js がそのままつながり（MQTT 3.1.1 を WebSocket で話す）、公開の中継サーバーでは狙って起こせないことを起こす:
//   片方の向きだけ届かない（pass）・つながるのに時間がかかる（connDelay）・切れて戻る（cut）・スマホが裏で止まる（sleepPhone）・1つの接続から1秒10通を超えた分を黙って捨てる（limit）。
//   だれが何通送ったかは log に残り、rate で数える。
// mqtt・ws・mqtt-packet は App Store 版の殻の部品（native/node_modules。Git に入れない。無ければ native/ で npm ci）を借りる。作業用コピーと壊す確認の写しには無いので、
// 上のフォルダへさかのぼって探す。写しからは届かないので、壊す計画の env で PROBE_ROOT に本体の場所を渡す。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MODULES = (() => {
  for (const from of [process.env.PROBE_ROOT, HERE].filter(Boolean)) {
    for (let d = path.resolve(from); ; d = path.dirname(d)) {
      const m = path.join(d, 'native', 'node_modules');
      if (['mqtt', 'ws'].every((x) => fs.existsSync(path.join(m, x, 'package.json')))) return m; // アプリ版を組み立てる分だけを置いた作業用コピーでは、上のフォルダを探す
      if (d === path.dirname(d)) break;
    }
  }
  throw new Error('mqtt・ws が見つかりません（native/ で npm ci。壊す確認の写しからは PROBE_ROOT で本体の場所を渡す）');
})();
const require = createRequire(path.join(MODULES, 'mqtt', 'package.json'));
const { WebSocketServer } = require('ws');
const packet = require('mqtt-packet');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// connDelay: つながるまで（ミリ秒。関数なら人ごと）・lag: 送ってから届くまで・limit: 1秒に受ける数・pass(送った人, 受ける人): 届けるか
export async function startBroker(opt = {}) {
  const B = { connDelay: 0, lag: 100, limit: 10, pass: () => true, conns: [], log: [], ...opt };
  const wss = new WebSocketServer({ port: 0, host: '127.0.0.1', handleProtocols: () => 'mqtt' });
  await new Promise((r) => { wss.on('listening', r); });
  B.url = `ws://127.0.0.1:${wss.address().port}/mqtt`;
  wss.on('connection', (ws) => {
    const c = { ws, who: '?', topics: new Set(), open: true, dead: false, sec: 0, n: 0, mid: 0 };
    B.conns.push(c);
    const out = (p) => { if (c.open && !c.dead && ws.readyState === 1) ws.send(packet.generate(p)); };
    const parser = packet.parser({ protocolVersion: 4 });
    parser.on('packet', (p) => {
      if (p.cmd === 'connect') {
        c.who = p.clientId.split('|')[0];
        setTimeout(() => out({ cmd: 'connack', returnCode: 0, sessionPresent: false }), typeof B.connDelay === 'function' ? B.connDelay(c.who) : B.connDelay);
      } else if (p.cmd === 'subscribe') {
        for (const s of p.subscriptions) c.topics.add(s.topic);
        out({ cmd: 'suback', messageId: p.messageId, granted: p.subscriptions.map((s) => s.qos) });
      } else if (p.cmd === 'pingreq') out({ cmd: 'pingresp' });
      else if (p.cmd === 'disconnect') ws.close();
      else if (p.cmd === 'publish') {
        const at = Date.now(), body = p.payload.toString(), sec = Math.floor(at / 1000);
        if (c.sec !== sec) { c.sec = sec; c.n = 0; }
        const dropped = ++c.n > B.limit; // 区切られた1秒ごとに数える（本物と同じ。送った側には PUBACK が返る）
        B.log.push({ at, who: c.who, type: JSON.parse(body).type, dropped });
        if (p.qos) setTimeout(() => out({ cmd: 'puback', messageId: p.messageId }), B.lag);
        if (dropped) return;
        const to = B.conns.filter((d) => d === c || B.pass(c.who, d.who));
        setTimeout(() => {
          for (const d of to) if (d.open && !d.dead && d.topics.has(p.topic) && d.ws.readyState === 1) d.ws.send(packet.generate({ cmd: 'publish', topic: p.topic, payload: body, qos: p.qos, messageId: p.qos ? (d.mid = (d.mid % 60000) + 1) : undefined, retain: false, dup: false }));
        }, B.lag);
      }
    });
    ws.on('message', (buf) => { if (!c.dead) parser.parse(buf); });
    ws.on('close', () => { c.open = false; });
    ws.on('error', () => {});
  });
  const of = (who) => B.conns.filter((c) => c.open && (!who || c.who === who));
  B.cut = (who) => { for (const c of of(who)) c.ws.terminate(); }; // つなぎを切る（mqtt.js が2秒後につなぎ直す）。who が無ければ全員
  B.freeze = (who) => { for (const c of of(who)) c.dead = true; }; // 黙って止める（iPhone は裏で通信を止めるが、切れたことにはどちらも気づかない）
  B.stop = () => { for (const c of B.conns) c.ws.terminate(); wss.close(); };
  // t0 から t1 までに who が送った数: いちばん多かった1秒・上限で捨てた数・種類ごと
  B.rate = (who, t0, t1 = Date.now()) => {
    const a = B.log.filter((m) => m.who === who && m.at >= t0 && m.at <= t1);
    let most = 0, i = 0;
    a.forEach((m, j) => { while (m.at - a[i].at >= 1000) i++; most = Math.max(most, j - i + 1); });
    const types = {};
    for (const m of a) types[m.type] = (types[m.type] ?? 0) + 1;
    return { most, dropped: a.filter((m) => m.dropped).length, types };
  };
  return B;
}

// page が読む net.js の中継サーバーを、手元の2つに替える（開く前に呼ぶ。もう開いているページは読み込み直す）。who = その人の名前（つなぎの見分けに使う）
export async function wire(page, who, brokers) {
  await page.route('**/js/net.js*', async (r) => {
    const res = await r.fetch();
    let t = await res.text();
    const put = (re, to) => { if (!re.test(t)) throw new Error(`net.js の差し替える行が無い: ${re}`); t = t.replace(re, () => to); };
    put(/export const BROKERS = \[[^\]]*\];/, `export const BROKERS = ${JSON.stringify(brokers.map((b) => b.url))};`);
    put(/clientId: 'bg_'/, `clientId: ${JSON.stringify(`${who}|bg_`)}`);
    await r.fulfill({ response: res, body: t });
  });
  await page.route('https://unpkg.com/mqtt@*/**', (r) => r.fulfill({ path: path.join(MODULES, 'mqtt', 'dist', 'mqtt.min.js'), contentType: 'text/javascript' }));
}

// 裏に回る・戻る（main.js が見る visibilitychange だけをまねる）
const hide = (page) => page.evaluate(() => {
  if (!('__off' in window)) Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__off ? 'hidden' : 'visible') });
  window.__off = true;
  document.dispatchEvent(new Event('visibilitychange'));
});
const show = (page) => page.evaluate(() => { window.__off = false; document.dispatchEvent(new Event('visibilitychange')); });

// スマホで別のアプリへ行く: 裏に回り、つなぎも画面の JavaScript も止まる。返る関数で戻す（戻った時刻を返す）。止まっていた予約は、戻った知らせ（visibilitychange）より先に動く
export async function sleepPhone(page, who, brokers) {
  await hide(page);
  await sleep(200);
  for (const b of brokers) b.freeze(who);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Debugger.enable');
  const paused = new Promise((r) => { cdp.once('Debugger.paused', r); });
  await cdp.send('Debugger.pause');
  cdp.send('Runtime.evaluate', { expression: 'void 0' }).catch(() => {});
  await paused;
  return async () => {
    const t = Date.now();
    await cdp.send('Debugger.resume');
    await cdp.send('Debugger.disable');
    await show(page);
    await cdp.detach();
    return t;
  };
}
