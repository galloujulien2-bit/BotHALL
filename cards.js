// Images du pass de saison (fond du serveur + cartes propres)
const path = require('path');

let Canvas = null;
try {
  Canvas = require('@napi-rs/canvas');
} catch {
  console.warn('[pass] @napi-rs/canvas manquant : lance « npm install » pour avoir les images.');
}

let gifenc = null;
let gifuct = null;
try {
  gifenc = require('gifenc');
  gifuct = require('gifuct-js');
} catch {
  console.warn('[pass] gifenc / gifuct-js manquants : lance « npm install » pour les GIF animés.');
}
const fs = require('fs');

const BG_DIR = path.join(__dirname, '..', 'assets', 'backgrounds');
const BG_COUNT = 5;
// Polices avec secours pour les caractères spéciaux (sinon ils s'affichent en carrés)
// Polices fournies dans assets/fonts (marche aussi sur Render / Linux)
if (Canvas) {
  const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
  for (const [file, family] of [
    ['Poppins-Regular.ttf', 'Poppins'],
    ['Poppins-Bold.ttf', 'Poppins'],
    ['DejaVuSans.ttf', 'DejaVu Sans'],
    ['DejaVuSans-Bold.ttf', 'DejaVu Sans']
  ]) {
    try {
      Canvas.GlobalFonts.registerFromPath(path.join(FONT_DIR, file), family);
    } catch {
      // police absente
    }
  }
}
const FONT = 'Poppins, "DejaVu Sans", Arial, "Segoe UI", "Segoe UI Symbol", "Segoe UI Emoji", "Malgun Gothic", "Yu Gothic", "Microsoft YaHei", "Noto Sans", sans-serif';
const MAX_LEVEL = 1000;

const C = {
  accent: '#FFB547',
  accent2: '#FF6A2B',
  text: '#FFFFFF',
  muted: 'rgba(255,255,255,0.72)',
  glass: 'rgba(12,8,6,0.45)',
  line: 'rgba(255,255,255,0.14)',
  easy: '#4ADE80',
  medium: '#FBBF24',
  hard: '#F87171'
};

// Enlève les emojis et symboles du nom du serveur (sinon carré vide dans l'image)
const clean = (str) => String(str || '').replace(/[^\p{L}\p{N}\p{P}\s]/gu, '').replace(/\s+/g, ' ').trim();

const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/* ---------- outils ---------- */

const bgCache = new Map();
async function background(index) {
  const n = index === 'random' || !index ? 1 + Math.floor(Math.random() * BG_COUNT) : Number(index);
  if (!bgCache.has(n)) bgCache.set(n, await Canvas.loadImage(path.join(BG_DIR, `${n}.png`)));
  return bgCache.get(n);
}

async function avatar(url) {
  try {
    const res = await fetch(url);
    return await Canvas.loadImage(Buffer.from(await res.arrayBuffer()));
  } catch {
    return null;
  }
}

function cover(ctx, img, w, h) {
  const r = Math.max(w / img.width, h / img.height);
  const dw = img.width * r;
  const dh = img.height * r;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

function shade(ctx, w, h, strength = 0.82) {
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, `rgba(8,5,3,${strength})`);
  g.addColorStop(0.65, `rgba(8,5,3,${strength * 0.55})`);
  g.addColorStop(1, 'rgba(8,5,3,0.2)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const b = ctx.createLinearGradient(0, h * 0.55, 0, h);
  b.addColorStop(0, 'rgba(0,0,0,0)');
  b.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = b;
  ctx.fillRect(0, 0, w, h);
}

function round(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function glass(ctx, x, y, w, h, r = 18) {
  round(ctx, x, y, w, h, r);
  ctx.fillStyle = C.glass;
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, { size = 24, weight = 'bold', color = C.text, align = 'left', shadow = true } = {}) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (shadow) {
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

function fit(ctx, str, max, size, weight = 'bold') {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (s > 14 && ctx.measureText(str).width > max) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
  return s;
}

function bar(ctx, x, y, w, h, ratio, colors = [C.accent, C.accent2]) {
  round(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fill();
  const fw = Math.max(h, w * Math.min(1, Math.max(0, ratio)));
  if (ratio <= 0) return;
  const g = ctx.createLinearGradient(x, 0, x + fw, 0);
  g.addColorStop(0, colors[0]);
  g.addColorStop(1, colors[1]);
  round(ctx, x, y, fw, h, h / 2);
  ctx.fillStyle = g;
  ctx.fill();
}

function circleImage(ctx, img, cx, cy, r, ring = true) {
  if (ring) {
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, C.accent);
    g.addColorStop(1, C.accent2);
    ctx.beginPath();
    ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  else {
    ctx.fillStyle = '#2a1a10';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  ctx.restore();
}

function pill(ctx, label, x, y, color) {
  ctx.font = `bold 16px ${FONT}`;
  const w = ctx.measureText(label).width + 26;
  round(ctx, x, y, w, 28, 14);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = '#1b120b';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 13, y + 19);
  return w;
}

function clock(ctx, cx, cy, r, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - r * 0.6);
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + r * 0.45, cy);
  ctx.stroke();
}

function left(ms) {
  if (ms <= 0) return 'terminé';
  const d = Math.floor(ms / 86_400_000);
  const h = Math.floor((ms % 86_400_000) / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  if (d) return `${d} j ${String(h).padStart(2, '0')} h`;
  if (h) return `${h} h ${String(m).padStart(2, '0')} min`;
  return `${m} min`;
}

const out = (canvas) => canvas.toBuffer('image/png');

/* ---------- cartes ---------- */

// Carte du pass d'un membre
async function passCard({ bg, avatarUrl, name, level, current, next, rank, milestones, server }) {
  const W = 1000;
  const H = 420;
  const canvas = Canvas.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  cover(ctx, await background(bg), W, H);
  shade(ctx, W, H);

  circleImage(ctx, await avatar(avatarUrl), 125, 120, 70);
  const size = fit(ctx, name, 470, 40);
  text(ctx, name, 225, 105, { size });
  text(ctx, `PASS DE SAISON${rank ? `  ·  #${rank}` : ''}`, 225, 140, { size: 18, color: C.muted });

  const max = level >= MAX_LEVEL;
  text(ctx, max ? 'LVL MAX' : `LVL ${level}`, W - 50, 125, { size: 64, color: C.accent, align: 'right' });

  // progression
  text(ctx, max ? 'Niveau maximum atteint' : `${fmt(current)} / ${fmt(next)} XP`, 50, 228, { size: 20, color: C.muted, weight: 'normal' });
  const nextReward = milestones.find((m) => m > level);
  if (nextReward) text(ctx, `Prochaine récompense : ${nextReward === MAX_LEVEL ? 'LVL MAX' : `LVL ${nextReward}`}`, W - 50, 228, { size: 20, color: C.muted, weight: 'normal', align: 'right' });
  bar(ctx, 50, 242, W - 100, 22, max ? 1 : current / next);

  // piste des récompenses
  const y = 335;
  const x0 = 70;
  const x1 = W - 70;
  const step = (x1 - x0) / (milestones.length - 1);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();
  const reachedIdx = milestones.filter((m) => m <= level).length - 1;
  if (reachedIdx > 0) {
    const g = ctx.createLinearGradient(x0, 0, x0 + step * reachedIdx, 0);
    g.addColorStop(0, C.accent);
    g.addColorStop(1, C.accent2);
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + step * reachedIdx, y);
    ctx.stroke();
  }
  milestones.forEach((m, k) => {
    const cx = x0 + step * k;
    const done = m <= level;
    const isNext = m === nextReward;
    ctx.beginPath();
    ctx.arc(cx, y, isNext ? 15 : 13, 0, Math.PI * 2);
    ctx.fillStyle = done ? C.accent : 'rgba(20,12,8,0.85)';
    ctx.fill();
    ctx.lineWidth = isNext ? 3 : 2;
    ctx.strokeStyle = done ? '#fff3dc' : isNext ? C.accent : 'rgba(255,255,255,0.35)';
    ctx.stroke();
    text(ctx, m === MAX_LEVEL ? 'MAX' : String(m), cx, y + 42, { size: 17, color: done ? C.text : C.muted, align: 'center' });
  });

  text(ctx, clean(server), W - 30, H - 14, { size: 14, color: 'rgba(255,255,255,0.55)', weight: 'normal', align: 'right' });
  return out(canvas);
}

// Carte d'une quête : calque transparent avec le texte (posé sur un fond fixe ou un GIF)
const QW = 1000;
const QH = 330;

function questLayer({ quest, name, server }) {
  const canvas = Canvas.createCanvas(QW, QH);
  const ctx = canvas.getContext('2d');
  const colors = { facile: C.easy, moyen: C.medium, dur: C.hard };
  const labels = { facile: 'FACILE', moyen: 'MOYEN', dur: 'DUR' };
  text(ctx, quest.done ? 'QUÊTE RÉUSSIE' : 'QUÊTE', 50, 78, { size: 42, color: quest.done ? C.easy : C.text });
  ctx.font = `bold 42px ${FONT}`;
  pill(ctx, labels[quest.diff] ?? 'QUÊTE', 70 + ctx.measureText(quest.done ? 'QUÊTE RÉUSSIE' : 'QUÊTE').width, 52, colors[quest.diff] ?? C.accent);
  text(ctx, `+${fmt(quest.xp)} XP`, QW - 50, 78, { size: 40, color: C.accent, align: 'right' });

  const sz = fit(ctx, quest.label, QW - 100, 44);
  text(ctx, quest.label, 50, 175, { size: sz });

  if (quest.progress === undefined) {
    text(ctx, `Objectif : ${fmt(quest.goal)} ${quest.unit}`, 50, 235, { size: 24, color: C.muted, weight: 'normal' });
  } else {
    const ratio = quest.done ? 1 : quest.progress / quest.goal;
    bar(ctx, 50, 220, QW - 100, 20, ratio, quest.done ? [C.easy, '#22c55e'] : [C.accent, C.accent2]);
    const pct = `${Math.floor(Math.min(1, ratio) * 100)} %`;
    text(ctx, quest.done ? 'TERMINÉE' : `${fmt(Math.min(quest.progress, quest.goal))} / ${fmt(quest.goal)} ${quest.unit}  ·  ${pct}`, 50, 280, {
      size: 22,
      color: quest.done ? C.easy : C.muted
    });
    if (name) text(ctx, name, QW - 50, 280, { size: 22, align: 'right' });
  }
  text(ctx, clean(server), QW - 30, QH - 14, { size: 14, color: 'rgba(255,255,255,0.6)', weight: 'normal', align: 'right' });
  return canvas;
}

async function questCard({ bg, quest, name, server }) {
  const canvas = Canvas.createCanvas(QW, QH);
  const ctx = canvas.getContext('2d');
  cover(ctx, await background(bg), QW, QH);
  shade(ctx, QW, QH, 0.86);
  ctx.drawImage(questLayer({ quest, name, server }), 0, 0);
  return out(canvas);
}

// Carte de quête animée : le GIF de la quête en fond, le texte net par-dessus
async function questGif({ file, quest, name, server }) {
  if (!gifenc) return null;
  const frames = gifFrames(file);
  if (!frames?.length) return null;
  const layer = questLayer({ quest, name, server });
  const S = 0.75;
  const OW = Math.round(QW * S);
  const OH = Math.round(QH * S);
  const canvas = Canvas.createCanvas(QW, QH);
  const ctx = canvas.getContext('2d');
  const small = Canvas.createCanvas(OW, OH);
  const sctx = small.getContext('2d');
  const enc = gifenc.GIFEncoder();
  for (const f of frames) {
    ctx.clearRect(0, 0, QW, QH);
    cover(ctx, f.img, QW, QH);
    shade(ctx, QW, QH, 0.78);
    ctx.drawImage(layer, 0, 0);
    sctx.clearRect(0, 0, OW, OH);
    sctx.drawImage(canvas, 0, 0, OW, OH);
    const { data } = sctx.getImageData(0, 0, OW, OH);
    const palette = gifenc.quantize(data, 256);
    enc.writeFrame(gifenc.applyPalette(data, palette), OW, OH, { palette, delay: f.delay });
  }
  enc.finish();
  return Buffer.from(enc.bytes());
}

// Classement : podium pour le top 3, puis la liste
const topSize = (rows, me) => ({ W: 1000, H: 420 + Math.max(0, rows.length - 3) * 62 + (me ? 70 : 20) });

// Calque transparent avec tout le texte du classement (posé sur le fond, fixe ou animé)
async function topLayer({ rows, server, me }) {
  const { W, H } = topSize(rows, me);
  const listRows = rows.slice(3);
  const canvas = Canvas.createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  text(ctx, 'CLASSEMENT', 50, 72, { size: 46 });
  text(ctx, clean(server), 50, 102, { size: 20, color: C.muted, weight: 'normal' });

  const avatars = await Promise.all(rows.map((r) => avatar(r.avatarUrl)));
  const medal = ['#FFD36B', '#E5E7EB', '#E0A06B'];
  const lvl = (r) => (r.level >= MAX_LEVEL ? 'LVL MAX' : `LVL ${r.level}`);

  // podium : 2e à gauche, 1er au centre (plus haut), 3e à droite
  const slots = [
    { k: 1, x: 50, y: 160, w: 280, h: 230 },
    { k: 0, x: 360, y: 125, w: 280, h: 265 },
    { k: 2, x: 670, y: 175, w: 280, h: 215 }
  ];
  for (const { k, x, y, w, h } of slots) {
    const r = rows[k];
    glass(ctx, x, y, w, h, 22);
    if (!r) {
      text(ctx, '-', x + w / 2, y + h / 2, { size: 30, color: C.muted, align: 'center' });
      continue;
    }
    const cx = x + w / 2;
    const ar = k === 0 ? 52 : 44;
    // halo de couleur
    ctx.beginPath();
    ctx.arc(cx, y + 20 + ar, ar + 7, 0, Math.PI * 2);
    ctx.fillStyle = medal[k];
    ctx.fill();
    circleImage(ctx, avatars[k], cx, y + 20 + ar, ar, false);
    // badge du rang
    ctx.beginPath();
    ctx.arc(cx + ar * 0.75, y + 20 + ar * 1.75, 17, 0, Math.PI * 2);
    ctx.fillStyle = medal[k];
    ctx.fill();
    ctx.font = `bold 18px ${FONT}`;
    ctx.fillStyle = '#1b120b';
    ctx.textAlign = 'center';
    ctx.fillText(String(k + 1), cx + ar * 0.75, y + 26 + ar * 1.75);
    const ny = y + 2 * ar + 62;
    const sz = fit(ctx, r.name, w - 40, 24);
    text(ctx, r.name, cx, ny, { size: sz, align: 'center' });
    text(ctx, lvl(r), cx, ny + 38, { size: k === 0 ? 34 : 28, color: k === 0 ? C.accent : medal[k], align: 'center' });
    text(ctx, `${fmt(r.xp)} XP`, cx, ny + 64, { size: 17, color: C.muted, weight: 'normal', align: 'center' });
  }

  // 4e à 10e
  listRows.forEach((r, n) => {
    const k = n + 3;
    const y = 410 + n * 62;
    glass(ctx, 40, y, W - 80, 52, 14);
    text(ctx, `#${k + 1}`, 85, y + 34, { size: 22, color: C.muted, align: 'center' });
    circleImage(ctx, avatars[k], 148, y + 26, 19, false);
    const sz = fit(ctx, r.name, 470, 21);
    text(ctx, r.name, 182, y + 33, { size: sz });
    text(ctx, lvl(r), W - 220, y + 34, { size: 22, color: C.accent, align: 'right' });
    text(ctx, `${fmt(r.xp)} XP`, W - 65, y + 33, { size: 17, color: C.muted, weight: 'normal', align: 'right' });
  });

  if (me) {
    const y = H - 62;
    round(ctx, 40, y, W - 80, 46, 14);
    ctx.fillStyle = 'rgba(255,181,71,0.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,181,71,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, `Ta place : ${me.rank ? `#${me.rank}` : 'pas encore classé'}`, 65, y + 30, { size: 20 });
    text(ctx, `${lvl(me)}  ·  ${fmt(me.xp)} XP`, W - 65, y + 30, { size: 20, color: C.accent, align: 'right' });
  }
  return canvas;
}

async function topCard({ bg, rows, server, me }) {
  const { W, H } = topSize(rows, me);
  const canvas = Canvas.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  cover(ctx, await topStill(bg), W, H);
  shade(ctx, W, H, 0.86);
  ctx.drawImage(await topLayer({ rows, server, me }), 0, 0);
  return out(canvas);
}

/* ---------- GIF animé ---------- */

// Images d'un vrai GIF de fond (assets/backgrounds/*.gif), sinon null
const gifCache = new Map();
function gifFrames(file) {
  if (!gifuct) return null;
  if (gifCache.has(file)) return gifCache.get(file);
  let frames = null;
  try {
    const buf = fs.readFileSync(file);
    const gif = gifuct.parseGIF(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    const raw = gifuct.decompressFrames(gif, true).slice(0, 30);
    const w = gif.lsd.width;
    const h = gif.lsd.height;
    const full = Canvas.createCanvas(w, h);
    const fctx = full.getContext('2d');
    frames = [];
    for (const f of raw) {
      const patch = Canvas.createCanvas(f.dims.width, f.dims.height);
      patch.getContext('2d').putImageData(new Canvas.ImageData(f.patch, f.dims.width, f.dims.height), 0, 0);
      fctx.drawImage(patch, f.dims.left, f.dims.top);
      const snap = Canvas.createCanvas(w, h);
      snap.getContext('2d').drawImage(full, 0, 0);
      frames.push({ img: snap, delay: Math.max(60, f.delay || 100) });
      if (f.disposalType === 2) fctx.clearRect(f.dims.left, f.dims.top, f.dims.width, f.dims.height);
    }
  } catch {
    frames = null;
  }
  gifCache.set(file, frames);
  return frames;
}

// Fond du classement : classement.gif (animé) > classement.png > autres GIF > fond choisi
function gifBackgrounds() {
  const special = path.join(BG_DIR, 'classement.gif');
  if (fs.existsSync(special)) return [special];
  try {
    return fs.readdirSync(BG_DIR).filter((f) => /\.gif$/i.test(f)).map((f) => path.join(BG_DIR, f));
  } catch {
    return [];
  }
}

const topStillCache = { img: null, tried: false };
async function topStill(bg) {
  const file = path.join(BG_DIR, 'classement.png');
  if (!topStillCache.tried) {
    topStillCache.tried = true;
    if (fs.existsSync(file)) topStillCache.img = await Canvas.loadImage(file).catch(() => null);
  }
  return topStillCache.img ?? (await background(bg));
}

// Petites braises qui montent (boucle parfaite)
const EMBERS = Array.from({ length: 70 }, (_, k) => ({
  x: (k * 137.5) % 1000,
  y: (k * 89.3) % 900,
  r: 1.2 + ((k * 7) % 5) * 0.55,
  amp: 6 + ((k * 13) % 14),
  phase: ((k * 0.37) % 1) * Math.PI * 2,
  loops: 1 + (k % 2)
}));

function drawEmbers(ctx, W, H, t) {
  for (const e of EMBERS) {
    const y = (((e.y - t * H * e.loops) % H) + H) % H;
    const x = e.x + Math.sin(t * Math.PI * 2 + e.phase) * e.amp;
    const a = 0.35 + 0.45 * Math.abs(Math.sin(t * Math.PI * 2 * e.loops + e.phase));
    const g = ctx.createRadialGradient(x, y, 0, x, y, e.r * 4);
    g.addColorStop(0, `rgba(255,210,140,${a})`);
    g.addColorStop(0.4, `rgba(255,140,50,${a * 0.6})`);
    g.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, e.r * 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

// Classement en GIF animé : fond animé (vrai GIF si dispo) + braises + texte net
async function topGif({ bg, rows, server, me }) {
  if (!gifenc) return null;
  const { W, H } = topSize(rows, me);
  const layer = await topLayer({ rows, server, me });
  const gifs = gifBackgrounds();
  const source = gifs.length ? gifFrames(gifs[Math.floor(Math.random() * gifs.length)]) : null;
  const still = source ? null : await topStill(bg);
  const count = source ? source.length : 14;

  const canvas = Canvas.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  // le GIF est réduit à 75 % pour rester sous la limite d'envoi de Discord
  const S = 0.75;
  const OW = Math.round(W * S);
  const OH = Math.round(H * S);
  const outCanvas = Canvas.createCanvas(OW, OH);
  const octx = outCanvas.getContext('2d');
  const enc = gifenc.GIFEncoder();
  for (let f = 0; f < count; f++) {
    const t = f / count;
    ctx.clearRect(0, 0, W, H);
    if (source) cover(ctx, source[f].img, W, H);
    else {
      // léger zoom qui respire sur l'image fixe
      const z = 1.04 + 0.02 * Math.sin(t * Math.PI * 2);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(z, z);
      ctx.translate(-W / 2, -H / 2);
      cover(ctx, still, W, H);
      ctx.restore();
    }
    shade(ctx, W, H, 0.8);
    if (!source) drawEmbers(ctx, W, H, t); // braises seulement sur un fond fixe
    ctx.drawImage(layer, 0, 0);
    octx.clearRect(0, 0, OW, OH);
    octx.drawImage(canvas, 0, 0, OW, OH);
    const { data } = octx.getImageData(0, 0, OW, OH);
    const palette = gifenc.quantize(data, 256);
    const index = gifenc.applyPalette(data, palette);
    enc.writeFrame(index, OW, OH, { palette, delay: source ? source[f].delay : 90 });
  }
  enc.finish();
  return Buffer.from(enc.bytes());
}

// Montée de niveau
async function levelUpCard({ bg, avatarUrl, name, level, reward }) {
  const W = 1000;
  const H = 280;
  const canvas = Canvas.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  cover(ctx, await background(bg), W, H);
  shade(ctx, W, H);
  circleImage(ctx, await avatar(avatarUrl), 140, 140, 80);
  text(ctx, 'NIVEAU SUPÉRIEUR', 260, 95, { size: 22, color: C.muted });
  text(ctx, level >= MAX_LEVEL ? 'LVL MAX' : `LVL ${level}`, 260, 170, { size: 72, color: C.accent });
  const sz = fit(ctx, name, 420, 26);
  text(ctx, name, 260, 215, { size: sz });
  if (reward) text(ctx, `Rôle débloqué : ${reward}`, W - 50, 215, { size: 22, align: 'right' });
  return out(canvas);
}

// Bannière du panel du pass
async function bannerCard({ bg, server, title = 'PASS DE SAISON', subtitle = 'Du LVL 1 au LVL MAX  ·  Quêtes en MP  ·  Rôles à débloquer' }) {
  const W = 1000;
  const H = 300;
  const canvas = Canvas.createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  cover(ctx, await background(bg), W, H);
  shade(ctx, W, H);
  text(ctx, clean(server).toUpperCase(), 55, 95, { size: 22, color: C.muted });
  text(ctx, title, 55, 165, { size: 64, color: C.accent });
  text(ctx, subtitle, 55, 215, { size: 22, weight: 'normal' });
  return out(canvas);
}

module.exports = { available: () => Boolean(Canvas), gifAvailable: () => Boolean(Canvas && gifenc), passCard, questCard, questGif, topCard, topGif, levelUpCard, bannerCard, left, BG_COUNT };
