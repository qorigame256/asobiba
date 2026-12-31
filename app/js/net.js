// オンライン対戦の通信。
// 公開 MQTT ブローカー（誰でも無料で使える中継サーバー）を経由して、同じ部屋コードの相手とメッセージをやり取りする。
// アカウント登録が要らない代わりに、部屋コードを知っている人なら誰でもやり取りを見られる（ゲームの手しか流さない）。
// mqtt.js は index.html で CDN から読み込み、グローバル変数 mqtt として使う。

import { IS_APP } from './platform.js';

// 2つの中継サーバーへ同時につなぎ、同じ知らせを両方へ送って、先に届いた方を使う（2026-12-29 本人の決定）。emqx は入口が2つに割れて、別の入口に当たった端末どうしに1通も届かないことがあり、
// 友だちが部屋に入れなかった（tools/probes/net-pairs.mjs で測る）。片方が割れても落ちても、もう片方で届く。替える・増やすときは app/privacy.html の第5条も直す。
export const BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
export const BROKER_URL = BROKERS[0]; // tools/net-rate.mjs もここから読む（中継サーバーを替えたら、測る先も一緒に替わるように）
// アプリはアプリ同士・ウェブはウェブ同士で遊ぶ（2026-12-04 本人の決定。appstore.md の「本人が決めたこと」の 5）。部屋の中継の宛先を分け、同じ部屋コードでも別の部屋にする。
// ウェブ版の宛先は前のまま（変えると、開いたままの古い版の端末と部屋が分かれる）。
const TOPIC_PREFIX = IS_APP ? 'asobiba-q7m/app1/room/' : 'asobiba-q7m/v1/room/';

// 送る数の見張り（2026-11-19。本人の選択「送る数を上限より下げる」）。
// 中継サーバーは、1つの接続から受け取る数を「区切られた1秒ごとに10通まで」にしていて、超えた分は qos 1 でも配らずに捨てる
// （MQTT 3.1.1 では PUBACK は返るので、送った側は気づけない。実測は tools/net-rate.mjs。まとめて送ると、平均が10通より少なくても同じ1秒に入った分が捨てられる）。
// エアホッケー・紙相撲が位置を1秒に20通以上送っていて、その間は here・state・ping・ゴールの知らせまで消えていた。
// そこで、この端末が直近1秒（WINDOW_MS）に送った数が QOS0_PER_WINDOW 以上のあいだ、qos 0（届かなくてもよい見た目だけの中身）は送らずに捨てる。
// qos 1（大事な知らせ）はいつも送り、数には入れる（qos 1 の分だけ qos 0 が減る）。残りの2通は qos 1 と、届く間が通信のゆれで詰まる分の余裕。
// 続けて送るゲームは、自分の間隔でこの数より下に収めておく（ここで捨てると、届く間がふぞろいになる）。
const WINDOW_MS = 1000;
const QOS0_PER_WINDOW = 8;
// now = 今の時刻（ミリ秒）を返す関数。返る関数は、送ってよければ true（送った数に数える）
export function sendBudget(now = () => Date.now()) {
  const sent = [];
  return (qos) => {
    const t = now();
    while (sent.length && t - sent[0] >= WINDOW_MS) sent.shift();
    if (qos === 0 && sent.length >= QOS0_PER_WINDOW) return false;
    sent.push(t);
    return true;
  };
}

// 知らせに付ける札（_n = [つなぎの印, 何通目か, qos 0 なら 1]）を見て、受け取ってよいかを返す。札の無い知らせ（古い版の端末）はそのまま通す。
//   - 2つの中継サーバーから届いた同じ知らせは、2つ目を捨てる。
//   - 片方だけが取りこぼすと、古い知らせが新しい知らせのあとに届く。いまの様子をまるごと送る種類（LATEST）と qos 0 は、同じ種類のもっと新しい知らせが届いていれば捨てる（捨てないと、部屋の様子が前へ戻る）。
const LATEST = new Set(['state', 'move', 'ping', 'look', 'clocks', 'ready', 'away', 'rest', 'vote', 'again', 'review', 'drawVote']);
const SEEN_MAX = 300; // 1つのつなぎについて覚えておく数
export function makeSieve() {
  const conns = new Map(); // つなぎの印 → { got: 届いた番号, top: 種類 → いちばん新しい番号 }
  return (msg) => {
    const n = msg._n;
    if (!Array.isArray(n) || typeof n[0] !== 'string' || n[0].length > 40 || !Number.isInteger(n[1])) return true;
    const id = `${msg.from}|${n[0]}`;
    let c = conns.get(id);
    if (!c) {
      conns.set(id, c = { got: new Set(), top: new Map() });
      if (conns.size > 60) conns.delete(conns.keys().next().value);
    }
    if (c.got.has(n[1])) return false;
    c.got.add(n[1]);
    if (c.got.size > SEEN_MAX) c.got.delete(c.got.values().next().value);
    if (n[2] !== 1 && !LATEST.has(msg.type)) return true;
    const kind = `${msg.type}|${msg.to ?? ''}|${n[2]}`;
    if (n[1] < (c.top.get(kind) ?? -1)) return false;
    c.top.set(kind, n[1]);
    return true;
  };
}

const KEEP_MS = 8000; // あとからつながった中継サーバーへ送り直す、送ったばかりの知らせ（qos 1）の長さ
const KEEP_MAX = 6; // 送り直す数の上限（つながった瞬間に固めて送り、1秒10通の上限を超えないように）

// onSelf（任意）: 自分が送ったものが中継サーバーから戻ってきたとき（通信の遅れを測るのに使う）
export function connectRoom(code, myId, onMessage, onStatus, onSelf) {
  if (typeof mqtt === 'undefined') throw new Error('mqtt.js が読み込めていません');
  const topic = TOPIC_PREFIX + code;
  // 渡された関数の中でエラーが出ても、ここで受け止める（2026-12-28）。受け止めないと、エラー1回で mqtt.js の受け取りだけが止まり、送りは続く
  // （部屋の人には自分が並んで見えるのに、自分には何も届かない）。エラーはあとで投げ直し、画面の記録と自動確認には今までどおり出す
  const guard = (f) => f && ((...a) => { try { f(...a); } catch (e) { setTimeout(() => { throw e; }); } });
  onMessage = guard(onMessage);
  onStatus = guard(onStatus);
  onSelf = guard(onSelf);
  const tag = Math.random().toString(36).slice(2, 10);
  const allow = sendBudget();
  const fresh = makeSieve();
  let seq = 0, closed = false, told = null;
  let kept = []; // 送った qos 1 の知らせ { body, at, kind・list（publish）, on: 送った中継サーバー }。どこにもつながっていない間の分は、つながるまで残す

  // どれか1つでもつながっていれば 'ready'。初めの 'connecting' は、全部がつながらないと分かってから。つながったあとは、使えるものが無くなったらすぐ（片方だけの不調では知らせない）
  const tell = () => {
    const at = links.map((l) => l.state);
    const st = at.includes('ready') ? 'ready' : told === null && at.includes(null) ? null : at.every((x) => x === 'error') ? 'error' : 'connecting';
    if (closed || !st || st === told) return;
    told = st;
    onStatus(st);
  };
  const put = (l, k) => { k.on.add(l); l.client.publish(topic, k.body, { qos: 1 }); };
  const flush = (l) => {
    kept = kept.filter((k) => !k.on.size || Date.now() - k.at < KEEP_MS);
    const late = kept.filter((k) => k.on.size && !k.on.has(l)).slice(-KEEP_MAX);
    for (const k of kept) if (!k.on.size || late.includes(k)) put(l, k);
  };
  const links = BROKERS.map(() => ({ state: null, client: null }));
  links.forEach((l, i) => {
    const client = l.client = mqtt.connect(BROKERS[i], {
      clientId: 'bg_' + myId + '_' + Math.random().toString(36).slice(2, 8),
      clean: true,
      keepalive: 30,
      reconnectPeriod: 2000,
      connectTimeout: 10000,
      // 切れている間の qos 0 はためない（既定はためて、つながった瞬間にまとめて送る。その束が上の上限を超え、つなぎ直しの hello・state まで捨てられる）
      queueQoSZero: false,
    });
    const down = () => { l.state = 'down'; tell(); };
    client.on('connect', () => {
      client.subscribe(topic, { qos: 1 }, (err) => {
        const more = !err && told === 'ready'; // もう1つでつながっていたところへ、あとからつながった・切れていたのが戻った
        l.state = err ? 'error' : 'ready';
        if (!err) flush(l);
        tell();
        // 前のつなぎでは割れていて返事が届いていないことがあるので、合わせ直してもらう（flush の送り直しは同じ番号なので、相手が先に受け取っていると捨てられ、返事が来ない）
        if (more && !closed) onStatus('ready', true);
      });
    });
    client.on('reconnect', down);
    client.on('offline', down);
    client.on('error', () => {}); // 再接続は mqtt.js が自動で行う
    client.on('message', (t, payload) => {
      if (t !== topic) return;
      let msg;
      try { msg = JSON.parse(payload.toString()); } catch { return; }
      if (!msg || typeof msg !== 'object' || closed || !fresh(msg)) return;
      delete msg._n;
      if (msg.from === myId) { onSelf?.(msg); return; } // 自分が送ったものも届くので、ふつうの受け取りには回さない
      onMessage(msg);
    });
  });

  const publish = (msg, qos) => {
    const up = links.filter((l) => l.state === 'ready');
    const body = JSON.stringify({ ...msg, from: myId, _n: [tag, seq++, qos === 0 ? 1 : 0] });
    if (qos === 0) { for (const l of up) l.client.publish(topic, body, { qos }); return; }
    // いまの様子をまるごと送る種類（LATEST）は、種類と宛先ごとに、いちばん新しい1通だけを残す（2027-01-01）。古い分も送り直すと、つなぎ直したばかりで makeSieve の覚えが空の人が、
    // 始まる前の部屋の様子を受け取って一瞬待合室に戻り、選びかけが消えた。手の一覧だけは、新しい一覧が古い一覧の続きのときに限る（入っていない手は、ホストが足し直す。main.js の rebase）
    const now = Date.now(), kind = LATEST.has(msg.type) ? `${msg.type}|${msg.to ?? ''}` : null;
    const list = msg.type === 'move' ? `${JSON.stringify(msg.moves ?? []).slice(0, -1)},` : '', k = { body, at: now, kind, list, on: new Set() };
    kept = kept.filter((x) => (!x.on.size || now - x.at < KEEP_MS) && !(kind && x.kind === kind && list.startsWith(x.list)));
    kept.push(k);
    for (const l of up) put(l, k);
  };

  return {
    // qos 0 = 届いたか確かめない（エアホッケーの位置のように何度も送るもの）。ふだんは 1（届くまで送り直す）
    send(msg, qos = 1) { if (allow(qos)) publish(msg, qos); }, // この行の形は tools/ の台本が差し替えに使う（send-rate.mjs など）
    close() { closed = true; for (const l of links) l.client.end(true); },
  };
}
