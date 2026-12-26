// 効果音。音は app/sounds/<名前>.wav。CC0（著作権を放棄した素材）・OtoLogic（CC BY 4.0）・効果音ラボの素材を片耳・22050Hz の WAV にしたもの
// （iPhone の Safari が ogg を鳴らせないことがあるため）。元の素材（素材集 / ファイル名）:
//   Kenney（https://kenney.nl/）の casino-audio・impact-sounds・interface-sounds・music-jingles・digital-audio・rpg-audio、
//   Juhani Junkala「512 Sound Effects (8-bit style)」（https://opengameart.org/content/512-sound-effects-8-bit-style）、
//   rubberduck の「75 CC0 breaking / falling / hit sfx」「80 CC0 RPG SFX」（https://opengameart.org/users/rubberduck）、
//   OtoLogic（https://otologic.jp/。CC BY 4.0 なので作者の表示が要る。main.js の LICENSES に出している）、
//   効果音ラボ（https://soundeffect-lab.info/。作者の表示は要らない。音のファイルが見える形で GitHub に置くのも同サイトの FAQ で許されている。
//   音を自由に鳴らすだけの作り（効果音集のようなもの）にするのは再配布として禁止）。
// どの音も前後の無音を切り、役割ごとの目標の大きさにそろえてある（tools/level-sound.mjs。何度も鳴る手の音は小さめ・勝ち負けや正解は大きめ）。
// 2026-10-31 の見直しで、全部の音を本人が試聴ページで聞いて選び直した（4回に分けた。★）:
//   ★place impact-sounds / impactGeneric_light_002   ★card casino-audio / card-place-2   ★draw casino-audio / card-slide-8
//   ★shuffle casino-audio / card-fan-1               ★flip（下の行）                                ★drop casino-audio / chips-collide-1（四目並べ）
//   ★dice casino-audio / dice-throw-3                ★smack impact-sounds / impactPlate_medium_000   ★wall impact-sounds / impactWood_heavy_002
//   ★boom 512 / Explosions / sfx_exp_short_hard2     ★stab rpg-audio / drawKnife1（海賊のたる）
//   ★tile rubberduck 75 breaking / bfh1_rock_hit_01（麻雀）   ★stone rubberduck 80 RPG / stones_04
//   ★line Claude がプログラムで作った「シュッ」（帯域を絞ったノイズ。点と線）
//   ★pop OtoLogic / 弾ける Onoma-Pop04-2(Mid-Dry)   ★punch OtoLogic / 叩く Motion-Slam05-1(Strong)
//   ★pins 効果音ラボ / bowling-pin1（ボウリングのピンを倒す・ストライク。ボウリング）   ★wrong 効果音ラボ / beep4（ビープ音「ブブー」）
//   ★flip は 2026-11-23 に本人が選び直した: 効果音ラボ / go-piece1（碁石を打つ「パチッ」。リバーシ）。前の chip-lay-2 は風切りに聞こえ、石を置いた感じがしなかったため
//   次の10個は前と同じ音を選んだ（大きさだけそろえた）:
//   ★correct interface-sounds / confirmation_002   ★goal 512 / Coins / sfx_coin_cluster3   ★chip casino-audio / chips-stack-1
//   ★hit interface-sounds / glass_001              ★turn 512 / Pause Sounds / sfx_sounds_pause1_in   ★question interface-sounds / question_002
//   ★call interface-sounds / maximize_006          ★win interface-sounds / confirmation_004   ★lose digital-audio / phaserDown1
//   ★draw_game music-jingles / jingles_PIZZI08
// 勝ち・負け・正解・番が来た・ゴールは、2026-10-03 にも本人が試聴ページで聞いて選んでいた。
// 待合室の音（2026-12-10。main.js の lobbyChime。本人が試聴ページで選ぶまでは、Claude のおすすめを仮に置いている）:
//   仮 join music-jingles / jingles_SAX04（上がる2音）   仮 leave music-jingles / jingles_SAX05（下がる2音。join より 4dB 小さく）
//   仮 allready 効果音ラボ / オーブントースター・チーン（0.9秒に切った）   仮 drawn 効果音ラボ / 宝箱を開ける
// 音当ての o_do〜o_si（2026-11-20）は Claude がプログラムで作った音（tools/make-notes.mjs）。NAMES に入れず、wantSounds で音当てを開いたときだけ取る。
// 和了は効果音でなく声で「ロン！」「ツモ！」と言う（SAY）。リーチも声で「リーチ！」（2026-10-04 本人の決定。前は鐘の音 impact-sounds / impactBell_heavy_000）。
// 将棋の王手も声で「王手！」と言う（2026-10-07 詳細設定「王手の知らせ」。ありのときだけ）。
//
// 声（2026-11-08 から）: 決まった言葉は VOICEVOX（雨晴はう・猫使ビィ。どちらも「ノーマル」）で前もって作った app/voice/<hau|bee>/<voiceId>.mp3 を鳴らし、
// 読むたびに2人のどちらかをくじで選ぶ（本人の決定）。作るのは tools/make-voice.mjs（言葉の一覧は tools/voice-texts.mjs、作った言葉の一覧は voice-list.js）。
// 一覧に無い言葉と、ファイルが読めなかったときは、今までどおりブラウザの読み上げ（say）で言う。
// mp3 にしたのは数が多い（2人 × 約170）ため。WAV だと1つ 30〜60KB になる。mp3 は iPhone の Safari でも鳴らせる（ogg は鳴らないことがある）。
//
// 鳴らすのは Web Audio（ブラウザの音の仕組み）。スマホは画面に触れるまで音を出せないので、最初に触れたときに準備する。
// iPhone はマナーモード（消音スイッチ）のときは鳴らない。オン・オフはこの端末に覚える（localStorage）。

import { VOICE_IDS } from './voice-list.js';

const NAMES = ['place', 'card', 'draw', 'shuffle', 'chip', 'pop', 'punch', 'stone', 'turn', 'correct', 'wrong', 'question', 'hit',
  'win', 'lose', 'draw_game', 'call', 'smack', 'wall', 'goal', 'flip', 'drop', 'dice', 'boom', 'stab', 'line', 'tile', 'pins',
  'join', 'leave', 'allready', 'drawn'];
// 声で出す音（名前 → 言う言葉）
export const SAY = { ron: 'ロン！', tsumo: 'ツモ！', riichi: 'リーチ！', oute: '王手！' }; // oute は将棋の「王手の知らせ」
export const isVoice = (name) => name in SAY;
// 対局の始めと終わりのあいさつ（main.js の greet が出す）。turn は番が来たときの声（main.js の sayTurn）。
// turn は 2026-11-22 本人の依頼で、名前を読まず VOICEVOX の「あなたのターン」にした（自由な名前は前もって声のファイルにできないため。推奨を本人が承認）。
// 「たーん」とひらがなで書くのは、声のファイルが読めずブラウザの読み上げに戻ったとき、カタカナの「ターン」を「トーン」と読む声があったため（2026-10-30 本人の報告）
export const GREET = { start: 'よろしくお願いします', end: 'ありがとうございました', turn: 'あなたの たーん' };
const VOICES = ['hau', 'bee']; // app/voice/ の下のフォルダの名前（雨晴はう・猫使ビィ）
const PART_GAP = 0.06; // 言葉を部品でつないで読むときの間（秒。旗揚げのお題）
const MASTER = 0.6; // 音ごとの大きさはファイルの中でそろえてあるので、ここでは全部に同じ倍率を掛けるだけ（前は音ごとの GAIN で下げていた）
// 読み上げの大きさ（0〜1）。2026-10-26 本人の声「あなたの番ですの声が大きすぎる」で 0.9 から下げた。
// iPhone の Safari は読み上げの大きさの指定を聞かないことがあり、その端末では本体の音量で決まる（未確認）
const VOICE_VOL = 0.45;
const MUTE_KEY = 'bg-mute';
const GAP_MS = 40; // 同じ音がこれより短い間に重なったら1回だけ鳴らす

let ctx = null;
const buffers = {};
const lastAt = {};
let muted = false;
try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* 覚えられなくても鳴らせる */ }

// 音量（2026-11-13 本人の決定「音量バーにする」）: 効果音と声（VOICEVOX の声・ブラウザの読み上げ）の大きさを別々に 0〜1 で持つ。🔇（muted）は両方を止める。
// どちらもこの端末に覚える。声を0にしたら言いかけの声も止め、声のファイルも取らない
const VOL_KEYS = { se: 'bg-vol-se', voice: 'bg-vol-voice' };
const vols = { se: 1, voice: 1 };
for (const k of Object.keys(vols)) {
  try {
    const raw = localStorage.getItem(VOL_KEYS[k]);
    const v = Number(raw);
    if (raw !== null && raw !== '' && v >= 0 && v <= 1) vols[k] = v;
  } catch { /* 覚えられなくても鳴らせる */ }
}
export const getVolume = (kind) => vols[kind];
export function setVolume(kind, v) {
  if (!(kind in vols)) return;
  vols[kind] = Math.max(0, Math.min(1, Number(v) || 0));
  if (kind === 'voice' && !vols.voice) { stopVoice(); muteGen++; }
  try { localStorage.setItem(VOL_KEYS[kind], String(vols[kind])); } catch { /* 無視 */ }
}
const voiceOff = () => muted || !vols.voice;

export const isMuted = () => muted;
export function setMuted(v) {
  muted = !!v;
  if (muted) { stopVoice(); muteGen++; } // 言いかけの声と、続けて鳴らす予定の部品も止める。読み込み中の声も、あとで鳴らさない（muteGen。2026-11-11）
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* 無視 */ }
}

function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    for (const name of NAMES) {
      fetch(`sounds/${name}.wav`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((b) => ctx.decodeAudioData(b))
        .then((buf) => { buffers[name] = buf; })
        .catch(() => { /* 読めない音は鳴らさないだけ */ });
    }
    preloadVoice([...Object.values(SAY), ...Object.values(GREET)]);
    loadWanted();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  // iPhone は、画面に触れた流れの中で一度読み上げておかないと、あとから読み上げられない。
  // 空の文だと読み上げが始まらず準備にならない端末があるので、音を0にした短い文にし、本当に始まった（onstart）と分かるまで触れるたびにやり直す（2026-10-26）
  if (!spoke && typeof speechSynthesis !== 'undefined') {
    try {
      const u = new SpeechSynthesisUtterance('あ');
      u.volume = 0;
      u.onstart = () => { spoke = true; };
      keep(u);
      speechSynthesis.speak(u);
    } catch { spoke = true; /* 読み上げが使えない端末 */ }
  }
}
let spoke = false;
// Chrome は読み上げ中の文を手放すと、終わりの知らせが来ないまま後の読み上げが詰まって止まることがあるので、終わるまで持っておく
const held = new Set();
function keep(u) {
  held.add(u);
  const drop = () => held.delete(u);
  u.addEventListener('end', drop);
  u.addEventListener('error', drop);
  setTimeout(drop, 15000);
}

// ブラウザの読み上げ。rate は速さ（旗揚げは 1.15）、cut なら言いかけの読み上げを止めてから言う
// key: cut のとき、同じ key で鳴っている VOICEVOX の声も止める（前のお題が声のファイル・次がブラウザの読み上げのとき、二重にならないように）
function say(text, { rate, cut } = {}, key) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    const v = speechSynthesis.getVoices().find((x) => x.lang?.startsWith('ja'));
    if (v) u.voice = v;
    u.volume = VOICE_VOL * vols.voice;
    if (rate) u.rate = rate;
    keep(u);
    if (cut) { stopVoice(key); speechSynthesis.cancel(); }
    if (speechSynthesis.paused) speechSynthesis.resume(); // 他のアプリへ移って戻ったあと、止まったままになる端末がある
    speechSynthesis.speak(u);
  } catch { /* 読み上げが使えない端末 */ }
}

// 言葉 → 声のファイルの名前（FNV-1a の32ビットを16進8けた）。tools/make-voice.mjs も同じものでファイルを作る
export function voiceId(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}
const hasVoice = (text) => VOICE_IDS.has(voiceId(text));

// 声のファイルは、届いたままの形（mp3 のバイト列）で覚えておき、鳴らすたびに音の形に直す（直したものを全部持つと、ビンゴ・かるたで数十 MB になるため）
const voiceBytes = new Map(); // 'hau/xxxxxxxx' → Promise<ArrayBuffer>
function voiceFile(voice, text) {
  const k = `${voice}/${voiceId(text)}`;
  if (!voiceBytes.has(k)) {
    const p = fetch(`voice/${k}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)));
    p.catch(() => voiceBytes.delete(k)); // 読めなかったら次はもう一度取りに行く
    voiceBytes.set(k, p);
  }
  return voiceBytes.get(k);
}
// これから言う言葉の声のファイルを前もって取っておく（ビンゴ・かるた・旗揚げは対局の始めに呼ぶ）。🔇 のときは取らない
export function preloadVoice(texts) {
  if (voiceOff() || typeof fetch === 'undefined') return;
  for (const t of texts) if (hasVoice(t)) for (const v of VOICES) voiceFile(v, t).catch(() => {});
}
const voicing = {}; // key → いま鳴らしている声の音源（cut で止めるため）
let muteGen = 0; // 🔇 にした回数（読み込みを待つ間に 🔇→🔊 と切り替えても、🔇 の前に頼んだ声を鳴らさないため）
const liveSrc = new Set(); // 鳴っている・鳴らす予定の声の音源すべて（🔇 で止めるため。鳴り終わったら消す）
// 声を止める。key を渡せばその key の VOICEVOX の声だけ、渡さなければ VOICEVOX の声もブラウザの読み上げも全部
function stopVoice(key) {
  const list = key === undefined ? [...liveSrc] : voicing[key] ?? [];
  for (const src of list) { try { src.stop(); } catch { /* もう止まっている */ } liveSrc.delete(src); }
  if (key === undefined) {
    for (const k of Object.keys(voicing)) delete voicing[k];
    try { speechSynthesis.cancel(); } catch { /* 読み上げが使えない端末・Node */ }
  } else delete voicing[key];
}
// parts を声のファイルでつないで言う。全部の部品にファイルがあれば true（鳴らすのは読み込んでから）。読めなかったらブラウザの読み上げで言い直す
function playVoice(parts, key, opts) {
  if (!parts.every(hasVoice)) return false;
  const voice = VOICES[Math.floor(Math.random() * VOICES.length)];
  const asked = performance.now();
  const gen = muteGen;
  Promise.all(parts.map((t) => voiceFile(voice, t).then((b) => ctx.decodeAudioData(b.slice(0)))))
    .then((bufs) => {
      if (voiceOff() || gen !== muteGen) return;
      if (performance.now() - asked > 3000) return; // 遅れすぎた声は言わない（次の問題が出ていることがある）
      if (opts.cut) { // 前のお題がブラウザの読み上げで言いかけでも止める
        stopVoice(key);
        try { speechSynthesis.cancel(); } catch { /* 読み上げが使えない端末 */ }
      }
      const g = ctx.createGain();
      g.gain.value = MASTER * vols.voice;
      g.connect(ctx.destination);
      let t = ctx.currentTime + 0.02;
      voicing[key] = bufs.map((buf) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(g);
        src.start(t);
        liveSrc.add(src);
        src.onended = () => liveSrc.delete(src);
        t += buf.duration + PART_GAP;
        return src;
      });
    })
    .catch(() => { // 読めなかったらブラウザの読み上げで言い直す。待つ間に 🔇 にした・遅れすぎた（次の問題が出ている）なら言わない
      if (!voiceOff() && gen === muteGen && performance.now() - asked <= 3000) say(parts.join('、'), opts, key);
    });
  return true;
}
if (typeof window !== 'undefined') { // tools/ の自動確認（Node）から読まれたときは何もしない
  for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, unlock, { capture: true, passive: true });
}

// name の音を鳴らす。vol は 0〜1 の倍率（エアホッケーの当たりの強さなど）
export function play(name, vol = 1) {
  if (muted || !ctx) return;
  const now = performance.now();
  if (now - (lastAt[name] ?? -1e9) < GAP_MS) return;
  if (isVoice(name)) { if (vols.voice) { lastAt[name] = now; talk([SAY[name]], name, {}); } return; }
  if (!vols.se) return;
  if (ctx.state !== 'running' || !buffers[name]) return;
  lastAt[name] = now;
  const src = ctx.createBufferSource();
  src.buffer = buffers[name];
  const g = ctx.createGain();
  g.gain.value = MASTER * vols.se * Math.max(0, Math.min(1, vol));
  src.connect(g).connect(ctx.destination);
  src.start();
}

// あとから取る音（2026-11-20。音当ての ド〜シ の7つ。NAMES に入れると、遊ばない人も最初に全部取ることになるため、そのゲームが呼んだときだけ取る）
const wanted = new Set();
const loading = new Set();
export function wantSounds(names) {
  for (const n of names) wanted.add(n);
  if (ctx) loadWanted();
}
function loadWanted() {
  for (const name of wanted) {
    if (buffers[name] || loading.has(name)) continue;
    loading.add(name);
    fetch(`sounds/${name}.wav`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => { buffers[name] = buf; })
      .catch(() => { loading.delete(name); /* 次に呼ばれたときもう一度取りに行く */ });
  }
}
// その音がもう鳴らせるか（読み込み済みか）
export const soundReady = (name) => !!buffers[name];

// 文を声で言う（番が来たときの「あなたのターン」・あいさつ・ビンゴ・かるた・旗揚げ）。text は文か、つないで読む部品の配列（旗揚げのお題）。
// opts.cut なら同じ key で言いかけの声を止めてから言う。opts.rate はブラウザの読み上げで言うときの速さ。
// 音と同じく 🔇 のときと、まだ画面に触れていないときは言わない。key ごとに GAP_MS より短い間の重なりは1回だけ
export function speak(text, key = 'speak', opts = {}) {
  const parts = (Array.isArray(text) ? text : [text]).filter(Boolean);
  if (voiceOff() || !ctx || !parts.length) return;
  const now = performance.now();
  if (now - (lastAt[key] ?? -1e9) < GAP_MS) return;
  lastAt[key] = now;
  talk(parts, key, opts);
}
function talk(parts, key, opts) {
  if (!playVoice(parts, key, opts)) say(parts.join('、'), opts, key);
}

// 対局が終わったときの音。自分の勝ち → win、負け → lose、引き分け → draw_game。
// 観戦と同じ画面の対局（me が -1 か null）は、決着が付けば win
export function endSound(res, me) {
  const mine = me !== null && me >= 0;
  // 勝った人がいない: 引き分けなら全員、みんなの負け（ワードウルフ）なら観戦の人だけ、引き分けの音
  if (Array.isArray(res.winners) && !res.winners.length && (res.draw || !mine)) return 'draw_game';
  if (Array.isArray(res.winners)) return !mine || res.winners.includes(me) ? 'win' : 'lose';
  if (res.loser !== null && res.loser !== undefined) return mine && res.loser === me ? 'lose' : 'win';
  if (res.draw || res.winner === null || res.winner === undefined) return 'draw_game';
  if (!mine) return 'win';
  if (Array.isArray(res.ranking) && res.ranking.length > 2) { // 順位のあるゲーム: 1位 win・最下位 lose・ほかは draw_game
    // 席ごとの順位（place）があればそれで見る（ためてビームで同じ回にやられた2人の音が、並びの順で分かれないように。2026-12-08 の Codex の点検）
    if (Array.isArray(res.place) && res.place.length === res.ranking.length && res.place.every(Number.isInteger)) {
      const pl = res.place[me];
      return pl === 1 ? 'win' : pl === Math.max(...res.place) ? 'lose' : 'draw_game';
    }
    const i = res.ranking.indexOf(me);
    return i === 0 ? 'win' : i === res.ranking.length - 1 ? 'lose' : 'draw_game';
  }
  return res.winner === me ? 'win' : 'lose';
}
