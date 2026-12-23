// 2026-12-23 の網羅点検で直した見た目を、画面に出さないブラウザで測って撮る（play-two.mjs の --script。1回1ゲーム）。
//   node tools/play-two.mjs tictactoe --script tools/probes/tenken1223-css.mjs                       もう一回の段・この部屋の対局・お開きの表彰
//   node tools/play-two.mjs shogi --rule players=3 --script tools/probes/tenken1223-css.mjs  相手の迷いの枠（players=4 も）
//   node tools/play-two.mjs <speed・make10・yacht・jinro・bingo・fukuwarai・hane・seesaw・iroji・ooi> --guests 0 --script tools/probes/tenken1223-css.mjs
// BEFORE_CSS=<直す前の style.css> を付けると、同じ画面で見た目だけを入れ替えて、直す前（mae）と後（ato）を並べて測る。
import fs from 'node:fs';

const BEFORE = process.env.BEFORE_CSS ? fs.readFileSync(process.env.BEFORE_CSS, 'utf8').replace(/url\((["']?)\.\.\//g, 'url($1/') : null;
const useCss = (p, before) => p.evaluate(async (css) => {
  const link = document.querySelector('link[href*="style.css"]');
  let st = document.getElementById('mae-css');
  if (css && !st) { st = document.createElement('style'); st.id = 'mae-css'; link.after(st); st.textContent = css; }
  link.disabled = !!css;
  if (!css) { for (let i = 0; i < 100 && !link.sheet; i++) await new Promise((r) => setTimeout(r, 50)); st?.remove(); } // 読み直しが終わる前に外すと、見た目の無い画面を撮ってしまう
  await new Promise((r) => setTimeout(r, 400));
}, before ? BEFORE : null);

// 字と地の色とコントラスト（ページの中で動かす）
const contrast = (sel) => {
  const lum = (c) => { const a = c.map((v) => { const u = v / 255; return u <= 0.03928 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
  const x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const px = (cs) => { for (const c of cs) { x.fillStyle = c; x.fillRect(0, 0, 1, 1); } return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  return [...document.querySelectorAll(sel)].slice(0, 6).map((e) => {
    const bs = [];
    for (let n = e; n; n = n.parentElement) bs.unshift(getComputedStyle(n).backgroundColor);
    const cs = getComputedStyle(e);
    const bg = px(bs), fg = px([...bs, e.classList.contains('ss-mark') ? cs.borderTopColor : cs.color]), a = lum(bg), b = lum(fg);
    return `${e.className} 字${fg} 地${bg} 比${((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2)}`;
  });
};
// 部品の左右・大きさと、ページが横に動くか
const boxes = (sels) => {
  const r = { 幅: innerWidth, ページ: document.documentElement.scrollWidth };
  for (const s of sels) r[s] = [...document.querySelectorAll(s)].slice(0, 6).map((e) => {
    const b = e.getBoundingClientRect(), g = document.createRange(), c = getComputedStyle(e); g.selectNodeContents(e); const t = g.getBoundingClientRect();
    return `${Math.round(b.left)}〜${Math.round(b.right)} 高${Math.round(b.height)} 字${Math.round(t.left)}〜${Math.round(t.right)} 角${c.borderTopLeftRadius} 枠${c.borderTopWidth}`;
  });
  return r;
};
const SIZES = [[320, 640], [360, 740], [375, 740], [390, 844], [812, 375], [1280, 800]];

export default async function ({ host, guests, shot, sleep, game }) {
  const out = {};
  const skin = (k) => host.evaluate((v) => { if (v) document.documentElement.dataset.skin = v; else delete document.documentElement.dataset.skin; }, k);
  // 直す前と後を同じ画面で: fn(名前の頭) を2回
  const both = async (name, fn) => {
    for (const [tag, b] of BEFORE ? [['mae', true], ['ato', false]] : [['ato', false]]) { await useCss(host, b); out[`${name} ${tag}`] = await fn(`${name}-${tag}`); }
    await useCss(host, false);
  };
  const sizes = async (name, sels, list = SIZES) => {
    for (const [w, h] of list) {
      await host.setViewportSize({ width: w, height: h });
      await sleep(300);
      await both(`${name}${w}`, async (n) => { await shot(host, n); return host.evaluate(boxes, sels); });
    }
    await host.setViewportSize({ width: 390, height: 844 });
  };
  const colors = async (name, sel, skins = ['', 'yoru', 'sumi', 'hoshi']) => {
    for (const k of skins) { await skin(k); await both(`${name}-${k || 'akarui'}`, async (n) => { if (k === '' || k === 'yoru') await shot(host, n); return host.evaluate(contrast, sel); }); }
    await skin('');
  };
  // その部品がゲームの中で出るまで待てないときに、同じ入れ物の中へ置いて測る
  const put = (html) => host.evaluate((h) => { document.querySelector('#put')?.remove(); const d = document.createElement('div'); d.id = 'put'; d.className = 'sheet-panel'; d.style.cssText = 'background:var(--panel);padding:8px'; d.innerHTML = h; document.querySelector('#board').prepend(d); }, html);

  if (game === 'tictactoe') {
    const all = [host, ...guests];
    for (let t = 0; t < 30 && !(await host.$('.dock.again-dock .again-ok')); t++) {
      for (const p of all) await p.evaluate(() => { const b = [...document.querySelectorAll('#board button.playable')].find((e) => !e.disabled); b?.click(); });
      await sleep(900);
    }
    await sleep(3000);
    await sizes('mouikkai', ['.dock.again-dock', '.dock.again-dock .btn'], SIZES.slice(0, 5));
    for (const p of all) await p.click('#dock button:has-text("待合室へ")').catch(() => {});
    await host.waitForSelector('details.lobby-history', { timeout: 15000 });
    await host.evaluate(() => { document.querySelectorAll('details.lobby-history').forEach((d) => { d.open = true; }); document.querySelector('.hist-card')?.scrollIntoView({ block: 'center' }); });
    await sleep(900);
    for (const k of ['', 'yoru']) { await skin(k); await both(`taikyoku-${k || 'akarui'}`, async (n) => { await shot(host, n); return host.evaluate(() => { const c = getComputedStyle(document.querySelector('.hist-card')); return [c.borderTopWidth, c.borderTopColor, c.backgroundColor, c.cursor, c.width, c.height]; }); }); }
    await skin('');
    await host.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent.includes('表彰')).click(); });
    await sleep(2500);
    // 2位の行は、1位の行を写して足す（勝ちが1人だけのため）
    await host.evaluate(() => { const l = document.querySelector('.award-list'); if (l.children.length < 2) l.append(l.children[0].cloneNode(true)); });
    await colors('hyoushou', '.award-row .award-who, .award-row .award-n');
    return out;
  }
  if (game === 'shogi') {
    const all = [host, ...guests];
    for (let t = 0; t < 60; t++) {
      await sleep(700);
      for (const p of all) {
        const n = await p.$$('.sg3-hit');
        if (t < 6 || !n.length) continue;
        await n[Math.floor(n.length / 2)].click();
        await sleep(1500);
        const oth = all.find((e) => e !== p);
        await shot(oth, 'aite');
        return oth.evaluate(() => { const e = document.querySelector('.sg3-peek'); if (!e) return null; const c = getComputedStyle(e), u = e.getScreenCTM().a; return { 太さpx: parseFloat(c.strokeWidth) * u, '1マス': u, 塗り: c.fill, 最後に描く: !e.nextElementSibling, 数: document.querySelectorAll('.sg3-peek').length }; });
      }
    }
    return 'だれの番も来ない';
  }
  if (game === 'speed') { await host.waitForSelector('.sp-slot .pc-idx', { timeout: 20000 }); await sleep(2500); await colors('daifuda', '.sp-slot .pc-idx, .sp-slot > span', ['', 'yoru']); return out; }
  if (game === 'make10') { await host.waitForSelector('.mk-op', { timeout: 20000 }); await sleep(2500); await sizes('mk', ['.mk-key.mk-n', '.mk-op', '.mk-key.ghost', '.mk-key.primary']); return out; }
  if (game === 'yacht') {
    await sleep(2500);
    for (let t = 0; t < 30 && !(await host.$('button.yt-die i.on')); t++) { await host.evaluate(() => [...document.querySelectorAll('#board button')].find((b) => /振る/.test(b.textContent) && !b.disabled)?.click()); await sleep(1000); }
    for (const i of [0, 1]) await host.evaluate((k) => document.querySelectorAll('button.yt-die')[k]?.click(), i);
    await sleep(500);
    for (const k of ['', 'yoru', 'sumi', 'hoshi']) { await skin(k); await both(`yt-${k || 'akarui'}`, async (n) => { await shot(host, n); return host.evaluate(() => { const d = document.querySelector('.yt-die.kept'); return d && [getComputedStyle(d).backgroundColor, getComputedStyle(d.querySelector('i.on')).backgroundColor]; }); }); }
    return out;
  }
  if (game === 'jinro') { await host.waitForSelector('.board.jr', { timeout: 20000 }); await sleep(2500); await sizes('jr', ['#board', '#status', '.jr-role']); return out; }
  if (game === 'bingo') { await host.waitForSelector('.bg-cell.called:not(.now):not(.open)', { timeout: 70000 }); await colors('bg', '.bg-cell.called:not(.now):not(.open)'); return out; }
  if (game === 'fukuwarai') { await host.waitForSelector('.fw-prev', { timeout: 30000 }); await skin('yoru'); await sizes('fw', ['.fw-next', '.fw-next b', '.fw-prev svg'], SIZES.slice(0, 5)); return out; }
  if (game === 'hane') { await host.waitForSelector('.hn-ink', { timeout: 30000 }); await sleep(2500); await colors('hn', '.hn-ink'); return out; }
  if (game === 'iroji' || game === 'ooi') { await host.waitForSelector('.ir-ask.rev', { timeout: 60000 }); await colors('rev', '.ir-ask.rev'); return out; }
  if (game === 'seesaw') {
    await host.waitForSelector('.ss-mark', { timeout: 30000 }); await sleep(2500);
    await colors('ss', '.ss-mark');
    // 出る場面を待てない赤い字は、同じクラスの部品を置いて色だけを見る
    await put('<b class="db-delta">＋3枚</b> <span class="pt-ng">×</span> <span class="nq-big dup">12</span><div class="kb-row hit"><b class="kb-v">7</b><span class="kb-who">あ</span><span class="kb-tag">かぶり</span></div><div class="kc-card late blame"><b>12</b></div><button class="btn secondary warn">けす</button>');
    await host.evaluate(() => document.querySelector('#put').scrollIntoView({ block: 'center' }));
    await colors('aka', '#put .db-delta, #put .pt-ng, #put .nq-big');
    await colors('aka2', '#put .kb-v, #put .kb-tag, #put .kc-card b');
    return out;
  }
  return '知らないゲーム';
}
