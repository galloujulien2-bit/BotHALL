// Pass de saison : XP, LVL 1 à 1000 (LVL MAX), rôles LVL, quêtes en MP avec chrono
const {
  Events,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags
} = require('discord.js');
const store = require('./store');
const ui = require('./ui');
const cards = require('./cards');
const invites = require('./invites');
const { can } = require('./perms');

const { COLORS } = ui;
const MILESTONES = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
const MAX = 1000;
const OLD_MILESTONES = [1, 5, 10, 20, 30, 40, 50, 60, 70, 80, 90];
const MSG_COOLDOWN = 60_000;
const VOICE_XP = 5;

const roleName = (m) => (m === MAX ? 'LVL MAX' : `LVL ${m}`);

/* ---------- réglages et données ---------- */

function cfg(guildId) {
  const l = store.guild(guildId).levels;
  l.bg ??= 'random';
  l.roles ??= {};
  l.quests ??= {};
  l.ignored ??= [];
  const q = { enabled: true, channel: null };
  for (const [k, v] of Object.entries(q)) if (l.quests[k] === undefined) l.quests[k] = v;
  return l;
}

function user(guildId, userId) {
  store.data.levels ??= {};
  store.data.levels[guildId] ??= {};
  const u = (store.data.levels[guildId][userId] ??= {});
  u.xp ??= 0;
  u.msgs ??= 0;
  u.voice ??= 0;
  u.stream ??= 0;
  for (const k of ['cam', 'images', 'replies', 'reactions', 'longmsg', 'days', 'questsDone']) u[k] ??= 0;
  u.quests ??= [];
  u.reminded ??= false;
  return u;
}

let dirty = false;
setInterval(() => {
  if (dirty) {
    dirty = false;
    store.save();
  }
}, 30_000);

/* ---------- niveaux ---------- */

const need = (level) => 120 + 3 * (level - 1); // XP pour passer au niveau suivant (LVL 100 ≈ 26 000 XP, LVL MAX ≈ 1,6 million)

function levelOf(xp) {
  let level = 1;
  let rest = xp;
  while (level < MAX && rest >= need(level)) {
    rest -= need(level);
    level++;
  }
  return { level, current: level >= MAX ? need(MAX - 1) : rest, next: level >= MAX ? need(MAX - 1) : need(level) };
}

function ranking(guildId) {
  return Object.entries(store.data.levels?.[guildId] ?? {})
    .filter(([, u]) => u.xp > 0)
    .sort((a, b) => b[1].xp - a[1].xp);
}

/* ---------- rôles LVL ---------- */

function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16));
  const [x, y] = [p(a), p(b)];
  return x.map((v, k) => Math.round(v + (y[k] - v) * t)).reduce((acc, v) => acc * 256 + v, 0);
}

async function createRoles(guild) {
  const l = cfg(guild.id);
  let created = 0;
  // anciens rôles LVL 1 à 90 (ancienne version) : supprimés
  for (const m of OLD_MILESTONES) {
    const id = l.roles[m];
    if (id && !MILESTONES.includes(m)) {
      await guild.roles.cache.get(id)?.delete('Ancien rôle du pass').catch(() => {});
      delete l.roles[m];
    }
  }
  for (const [k, m] of MILESTONES.entries()) {
    if (l.roles[m] && guild.roles.cache.has(l.roles[m])) continue;
    const existing = guild.roles.cache.find((r) => r.name === roleName(m));
    const role =
      existing ??
      (await guild.roles
        .create({ name: roleName(m), color: mix('#F5D3A0', '#FF4D1A', k / (MILESTONES.length - 1)), permissions: [], reason: 'Rôles du pass' })
        .catch(() => null));
    if (role) {
      l.roles[m] = role.id;
      if (!existing) created++;
    }
  }
  store.save();
  syncAll(guild);
  return created;
}

const rolesCount = (guild) => MILESTONES.filter((m) => guild.roles.cache.has(cfg(guild.id).roles[m])).length;

// Garde seulement le rôle LVL le plus haut atteint
async function syncRoles(member) {
  if (member.user.bot) return;
  const l = cfg(member.guild.id);
  const { level } = levelOf(user(member.guild.id, member.id).xp);
  const target = [...MILESTONES].reverse().find((m) => m <= level);
  const targetId = l.roles[target];
  const all = MILESTONES.map((m) => l.roles[m]).filter((id) => id && member.guild.roles.cache.get(id)?.editable);
  const remove = all.filter((id) => id !== targetId && member.roles.cache.has(id));
  if (remove.length) await member.roles.remove(remove, 'Pass').catch(() => {});
  if (targetId && all.includes(targetId) && !member.roles.cache.has(targetId)) await member.roles.add(targetId, 'Pass').catch(() => {});
}

async function syncAll(guild) {
  await guild.members.fetch().catch(() => {});
  for (const m of guild.members.cache.values()) {
    if (m.user.bot) continue;
    await syncRoles(m);
    await new Promise((r) => setTimeout(r, 250));
  }
}

/* ---------- XP ---------- */

async function addXp(member, amount, channel) {
  const l = cfg(member.guild.id);
  if (!l.enabled || !amount) return;
  const u = user(member.guild.id, member.id);
  const before = levelOf(u.xp).level;
  u.xp = Math.max(0, u.xp + amount);
  dirty = true;
  const after = levelOf(u.xp).level;
  // Pas d'annonce : le niveau se voit avec le bouton « Mon pass »
  if (after !== before) await syncRoles(member);
}

const lastMsg = new Map();
function onMessage(message) {
  if (!message.guild || message.author.bot || !message.member) return;
  const l = cfg(message.guild.id);
  if (!l.enabled || l.ignored?.includes(message.channel.id)) return;
  const u = user(message.guild.id, message.author.id);
  u.msgs++;
  if (message.attachments.some((a) => a.contentType?.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(a.name ?? ''))) u.images++;
  if (message.reference?.messageId) u.replies++;
  if ((message.content ?? '').trim().length >= 50) u.longmsg++;
  const today = new Date().toISOString().slice(0, 10);
  if (u.lastDay !== today) {
    u.lastDay = today;
    u.days = (u.days ?? 0) + 1;
  }
  dirty = true;
  const key = `${message.guild.id}:${message.author.id}`;
  if (Date.now() - (lastMsg.get(key) || 0) < MSG_COOLDOWN) return;
  lastMsg.set(key, Date.now());
  addXp(message.member, 8 + Math.floor(Math.random() * 7), message.channel);
}

// Chaque minute : XP en vocal (à 2 ou plus, sans sourdine casque) + minutes de stream
function voiceTick(client) {
  for (const guild of client.guilds.cache.values()) {
    if (!cfg(guild.id).enabled) continue;
    for (const ch of guild.channels.cache.values()) {
      if (ch.type !== ChannelType.GuildVoice && ch.type !== ChannelType.GuildStageVoice) continue;
      if (ch.id === guild.afkChannelId) continue;
      const humans = ch.members.filter((m) => !m.user.bot);
      for (const m of humans.values()) {
        if (m.voice.selfDeaf || m.voice.serverDeaf) continue;
        const u = user(guild.id, m.id);
        // stream et caméra comptent même seul dans le vocal
        if (m.voice.streaming) u.stream++;
        if (m.voice.selfVideo) u.cam++;
        dirty = true;
        // le temps de vocal et l'XP : seulement si on n'est pas seul
        if (humans.size >= 2) {
          u.voice++;
          addXp(m, VOICE_XP, null);
        }
      }
    }
  }
}

/* ---------- quêtes automatiques (une par membre, tirée au hasard) ---------- */

const config = require('./config.json');

const UNITS = {
  msgs: 'messages',
  voice: 'min',
  invites: 'invitations',
  stream: 'min',
  days: 'jours',
  cam: 'min',
  images: 'images',
  replies: 'réponses',
  reactions: 'réactions',
  longmsg: 'messages'
};
const DIFFS = { facile: 'Facile', moyen: 'Moyen', dur: 'Dur' };
const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60}` : ''}` : `${min} min`);

const PHRASES = {
  msgs: ['Envoyer {n} messages', 'Écrire {n} messages sur le serveur', 'Discuter : {n} messages', 'Participer au chat : {n} messages'],
  voice: ['Passer {t} en vocal', 'Rester {t} en vocal avec du monde', 'Discuter {t} en vocal'],
  invites: ['Inviter {n} personne{s} sur le serveur', 'Faire venir {n} personne{s}', 'Ramener {n} ami{s} sur le serveur'],
  stream: ['Faire {t} de stream sur le serveur', 'Partager ton écran {t} en vocal', 'Streamer {t} sur le serveur'],
  days: ['Parler {n} jours différents', 'Être actif {n} jours différents'],
  cam: ['Activer ta caméra {t} en vocal', 'Faire {t} de vocal caméra allumée'],
  images: ['Envoyer {n} image{s} sur le serveur', 'Partager {n} photo{s} dans le chat'],
  replies: ['Répondre à {n} message{s}', 'Faire {n} réponse{s} dans le chat'],
  reactions: ['Mettre {n} réaction{s} sur des messages', 'Réagir à {n} message{s}'],
  longmsg: ['Envoyer {n} message{s} de 50 caractères ou plus', 'Écrire {n} long{s} message{s} (50 caractères ou plus)']
};

// Effort estimé en heures -> difficulté, XP et durée (5 jours max)
const EFFORT = {
  msgs: (n) => n / 60,
  voice: (n) => n / 60,
  invites: (n) => n * 1.5,
  stream: (n) => (n / 60) * 1.3,
  days: (n) => n * 1.2,
  cam: (n) => (n / 60) * 1.3,
  images: (n) => n / 10,
  replies: (n) => n / 40,
  reactions: (n) => n / 60,
  longmsg: (n) => n / 40
};

function buildPool() {
  const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, k) => from + k * step);
  const goals = {
    msgs: [...range(10, 95, 5), ...range(100, 400, 5), ...range(420, 1000, 20)],
    voice: [...range(10, 95, 5), ...range(100, 360, 5), ...range(380, 720, 20)], // en minutes (12 h max)
    invites: range(1, 15, 1),
    stream: [...range(5, 70, 5), ...range(75, 240, 5), ...range(250, 480, 10)],
    days: [2, 3, 4],
    cam: [...range(5, 60, 5), ...range(70, 240, 10), ...range(260, 420, 20)],
    images: [...range(1, 10, 1), ...range(12, 40, 2), ...range(45, 100, 5)],
    replies: [...range(5, 40, 5), ...range(45, 150, 5), ...range(160, 300, 10)],
    reactions: [...range(5, 50, 5), ...range(60, 200, 10), ...range(220, 400, 20)],
    longmsg: [...range(5, 50, 5), ...range(55, 200, 5), ...range(210, 400, 10)]
  };
  const pool = [];
  for (const [type, list] of Object.entries(goals)) {
    for (const goal of list) {
      const effort = EFFORT[type](goal);
      const diff = effort <= 1.5 ? 'facile' : effort <= 5 ? 'moyen' : 'dur';
      const xp = Math.min(500, Math.max(10, Math.round((10 + effort * 40) / 5) * 5)); // 10 à 500 XP
      const days = type === 'days' ? goal + 1 : Math.min(5, Math.max(1, Math.ceil(effort / 2) + 1));
      const phrases = PHRASES[type];
      const text = phrases[pool.length % phrases.length]
        .replace('{n}', goal)
        .replace('{t}', hm(goal))
        .replaceAll('{s}', goal > 1 ? 's' : '');
      pool.push({ id: pool.length + 1, type, goal, diff, xp, days, text });
    }
  }
  return pool;
}
const POOL = buildPool();

const label = (q) => q.text;
const MAX_REROLLS = 3; // changements de quête possibles avant de devoir la finir
const footerLine = () => (config.footer ? ` · ${config.footer}` : '');
const ts = (ms) => Math.floor(ms / 1000);
const qButton = (id, text, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(id).setLabel(text).setStyle(style).setDisabled(disabled);

async function stat(guild, userId, type) {
  if (type === 'invites') return invites.count(guild, userId);
  return user(guild.id, userId)[type] ?? 0;
}

async function progressOf(guild, userId) {
  const q = user(guild.id, userId).quest;
  if (!q) return 0;
  return Math.max(0, (await stat(guild, userId, q.type)) - q.base);
}

function activeQuest(guildId, userId) {
  const u = user(guildId, userId);
  if (u.quest && Date.now() >= u.quest.end) {
    u.quest = null; // temps écoulé : quête annulée
    u.rerolls = 0;
    dirty = true;
  }
  return u.quest;
}

async function newQuest(member) {
  const u = user(member.guild.id, member.id);
  const lastIds = u.lastQuests ?? [];
  // on tire d'abord la difficulté (facile 40 %, moyen 35 %, dur 25 %), puis une quête au hasard
  const r = Math.random();
  const diff = r < 0.4 ? 'facile' : r < 0.75 ? 'moyen' : 'dur';
  const choices = POOL.filter((q) => q.diff === diff && !lastIds.includes(q.id));
  const pick = choices[Math.floor(Math.random() * choices.length)] ?? POOL[Math.floor(Math.random() * POOL.length)];
  u.quest = {
    ...pick,
    base: await stat(member.guild, member.id, pick.type),
    start: Date.now(),
    end: Date.now() + pick.days * 86_400_000,
    media: pickMedia()
  };
  u.lastQuests = [pick.id, ...lastIds].slice(0, 20);
  u.lastQuestAt = Date.now();
  dirty = true;
  return u.quest;
}

/* ---------- images animées des quêtes ---------- */

const fs = require('fs');
const path = require('path');
const QUEST_DIR = __dirname;
const MEDIA_EXT = /\.(gif|png|jpe?g|webp)$/i;

// GIF du dossier assets/quests + liens dans config.json > questGifs
function questMedia() {
  let files = [];
  try {
    const QUEST_FILES = ['canards.gif', 'train.gif', 'nuages.gif', 'oranges.png', 'flan.png'];
    files = fs.readdirSync(QUEST_DIR).filter((f) => QUEST_FILES.includes(f)).map((f) => ({ file: f }));
  } catch {
    // dossier absent
  }
  const urls = (config.questGifs ?? []).filter((u) => /^https?:\/\//.test(u)).map((u) => ({ url: u }));
  return [...files, ...urls];
}

function pickMedia() {
  const all = questMedia();
  // les GIF animés passent en priorité s'il y en a
  const gifs = all.filter((m) => /\.gif(\?|$)/i.test(m.file ?? m.url));
  const list = gifs.length ? gifs : all;
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

function mediaOf(q) {
  const m = q.media;
  if (m?.url) return { url: m.url, files: [] };
  if (m?.file && fs.existsSync(path.join(QUEST_DIR, m.file))) {
    const name = m.file.replace(/[^\w.-]/g, '_');
    return { url: `attachment://${name}`, files: [{ attachment: path.join(QUEST_DIR, m.file), name }] };
  }
  return null;
}

const COLORS_DIFF = { facile: 0x4ade80, moyen: 0xfbbf24, dur: 0xf87171 };
const progressBar = (p, goal, size = 14) => {
  const full = Math.round(Math.min(1, p / goal) * size);
  return `${'▰'.repeat(full)}${'▱'.repeat(size - full)}`;
};

// MP de quête : GIF animé en haut, la quête, la barre, l'XP ; le chrono est sous l'embed
// Image de la quête : le GIF en fond avec le texte par-dessus (ou image fixe si pas de GIF)
async function questVisual(guild, member, q, done) {
  const progress = done ? q.goal : Math.min(await progressOf(guild, member.id), q.goal);
  const quest = { diff: q.diff, goal: q.goal, xp: q.xp, label: q.text, unit: UNITS[q.type], progress, done };
  const opts = { quest, name: member.displayName, server: guild.name };
  const file = q.media?.file && path.join(QUEST_DIR, q.media.file);
  if (file && /\.gif$/i.test(file) && fs.existsSync(file) && cards.gifAvailable()) {
    const buf = await cards.questGif({ file, ...opts }).catch(() => null);
    if (buf && buf.length < 9.5 * 1024 * 1024) return { url: 'attachment://quete.gif', files: [{ attachment: buf, name: 'quete.gif' }] };
  }
  if (cards.available()) {
    const buf = await cards.questCard({ bg: cfg(guild.id).bg, ...opts }).catch(() => null);
    if (buf) return { url: 'attachment://quete.png', files: [{ attachment: buf, name: 'quete.png' }] };
  }
  return null;
}

// Message de quête : l'image animée (tout est dessus) + les boutons ; le chrono est en dessous
async function questMessage(guild, member, title) {
  const q = user(guild.id, member.id).quest;
  if (q.media === undefined) {
    q.media = pickMedia();
    dirty = true;
  }
  const c = new ContainerBuilder().setAccentColor(COLORS_DIFF[q.diff] ?? COLORS.main);
  const visual = await questVisual(guild, member, q, false);
  let files = [];
  if (visual) {
    files = visual.files;
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(visual.url)));
  } else {
    const progress = Math.min(await progressOf(guild, member.id), q.goal);
    const media = mediaOf(q);
    if (media) {
      files = media.files;
      c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(media.url)));
    }
    c.addTextDisplayComponents(
      ui.text(`-# QUÊTE ${DIFFS[q.diff].toUpperCase()} · ${guild.name}\n## ${q.text}`),
      ui.text(`\`${progressBar(progress, q.goal)}\`  **${Math.floor((progress / q.goal) * 100)} %**\n${progress} / ${q.goal} ${UNITS[q.type]}\n\n**Récompense** · +${q.xp} XP`)
    );
  }
  const left = MAX_REROLLS - (user(guild.id, member.id).rerolls ?? 0);
  c.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      qButton(`q:check:${guild.id}`, 'Vérifier ma quête', ButtonStyle.Primary),
      qButton(`q:reroll:${guild.id}`, left > 0 ? `Changer de quête (${left})` : 'Plus de changement', ButtonStyle.Secondary, left <= 0),
      qButton(`q:open:${guild.id}`, 'Mon pass')
    )
  );
  return {
    components: [c, ui.text(`**${title}** · fin <t:${ts(q.end)}:R>\n-# Le bot vérifie tout seul ta progression${footerLine()}`)],
    files,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] }
  };
}

// Quête réussie (même message que la quête, modifié)
async function successMessage(guild, member, q) {
  const c = new ContainerBuilder().setAccentColor(0x4ade80);
  const visual = await questVisual(guild, member, q, true);
  let files = [];
  if (visual) {
    files = visual.files;
    c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(visual.url)));
  } else {
    c.addTextDisplayComponents(ui.text(`-# QUÊTE RÉUSSIE · ${guild.name}\n## ${q.text}\n\n**+${q.xp} XP** ajoutés à ton pass`));
  }
  c.addActionRowComponents(new ActionRowBuilder().addComponents(qButton(`q:open:${guild.id}`, 'Mon pass', ButtonStyle.Primary)));
  return {
    components: [c, ui.text(`**Quête réussie · +${q.xp} XP**\n-# Lance ta prochaine quête avec « Lancer ma quête » sur le serveur${footerLine()}`)],
    files,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] }
  };
}

// Un seul MP par quête : on modifie le message déjà envoyé au lieu d'en refaire un
async function upsertDm(member, q, payload) {
  try {
    const ch = member.user.dmChannel ?? (await member.user.createDM());
    if (q.dmId) {
      const old = await ch.messages.fetch(q.dmId).catch(() => null);
      if (old) {
        await old.edit({ ...payload, attachments: [] });
        return true;
      }
    }
    const sent = await ch.send(payload);
    q.dmId = sent.id;
    dirty = true;
    return true;
  } catch {
    return false;
  }
}

// Donne l'XP si l'objectif est atteint
async function checkUser(guild, member, notify) {
  const q = activeQuest(guild.id, member.id);
  if (!q) return null;
  if ((await progressOf(guild, member.id)) < q.goal) return null;
  const u = user(guild.id, member.id);
  u.quest = null;
  u.rerolls = 0;
  u.questsDone = (u.questsDone ?? 0) + 1;
  dirty = true;
  await addXp(member, q.xp, null);
  if (notify) await upsertDm(member, q, await successMessage(guild, member, q));
  return q;
}

async function questTick(client) {
  for (const guild of client.guilds.cache.values()) {
    const l = cfg(guild.id);
    if (!l.enabled || !l.quests.enabled) continue;
    for (const [id, u] of Object.entries(store.data.levels?.[guild.id] ?? {})) {
      const member = guild.members.cache.get(id);
      if (!member) continue;
      if (u.quest && activeQuest(guild.id, id)) await checkUser(guild, member, true); // annulée si le temps est écoulé
    }
  }
}

// Pour le panel : quêtes réussies par membre et détail d'un membre
function questTop(guildId) {
  return Object.entries(store.data.levels?.[guildId] ?? {})
    .filter(([, u]) => (u.questsDone ?? 0) > 0)
    .sort((a, b) => b[1].questsDone - a[1].questsDone)
    .slice(0, 10);
}

function memberSummary(guildId, userId) {
  const u = user(guildId, userId);
  const { level } = levelOf(u.xp);
  const q = u.quest && u.quest.end > Date.now() ? u.quest : null;
  let current = 'Aucune';
  if (q) {
    const p = q.type === 'invites' ? null : Math.max(0, (u[q.type] ?? 0) - q.base);
    current = `${q.text} · ${p === null ? 'invitations vérifiées par le bot' : `${Math.min(p, q.goal)} / ${q.goal} ${UNITS[q.type]}`} · fin <t:${ts(q.end)}:R>`;
  }
  return [
    `**Niveau** · ${level >= MAX ? 'LVL MAX' : `LVL ${level}`} · ${u.xp} XP`,
    `**Quêtes réussies** · ${u.questsDone ?? 0}`,
    `**Quête en cours** · ${current}`,
    `**Stats** · ${u.msgs} messages · ${u.voice} min vocal · ${u.stream} min stream · ${u.cam} min caméra · ${u.reactions} réactions`
  ].join('\n');
}

function questStats(guildId) {
  const all = Object.values(store.data.levels?.[guildId] ?? {});
  return {
    active: all.filter((u) => u.quest && u.quest.end > Date.now()).length,
    done: all.reduce((s, u) => s + (u.questsDone ?? 0), 0),
    pool: POOL.length
  };
}

/* ---------- images à la demande ---------- */

async function passImage(guild, member) {
  const l = cfg(guild.id);
  const u = user(guild.id, member.id);
  const { level, current, next } = levelOf(u.xp);
  const pos = ranking(guild.id).findIndex(([id]) => id === member.id) + 1;
  return cards.passCard({
    bg: l.bg,
    avatarUrl: member.user.displayAvatarURL({ extension: 'png', size: 256 }),
    name: member.displayName,
    level,
    current,
    next,
    rank: pos || null,
    milestones: MILESTONES,
    server: guild.name
  });
}

async function topImage(guild, viewer = null, gif = false) {
  const rows = [];
  for (const [id, u] of ranking(guild.id).slice(0, 10)) {
    const m = guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
    rows.push({
      name: m?.displayName ?? 'Membre parti',
      level: levelOf(u.xp).level,
      xp: u.xp,
      avatarUrl: m?.user.displayAvatarURL({ extension: 'png', size: 128 }) ?? ''
    });
  }
  let me = null;
  if (viewer) {
    const list = ranking(guild.id);
    const pos = list.findIndex(([id]) => id === viewer.id) + 1;
    const xp = user(guild.id, viewer.id).xp;
    me = { rank: pos || null, level: levelOf(xp).level, xp };
  }
  const opts = { bg: cfg(guild.id).bg, rows, server: guild.name, me: null }; // pas de « Ta place » en bas
  if (gif && cards.gifAvailable()) {
    const buf = await cards.topGif(opts).catch((e) => {
      console.error('[classement gif]', e.message);
      return null;
    });
    if (buf && buf.length < 9.5 * 1024 * 1024) return { buf, name: 'classement.gif' }; // limite d'envoi Discord
  }
  return { buf: await cards.topCard(opts), name: 'classement.png' };
}

function textPass(guild, member) {
  const u = user(guild.id, member.id);
  const { level, current, next } = levelOf(u.xp);
  return `**${member.displayName}** · ${level >= MAX ? 'LVL MAX' : `LVL ${level}`} · ${current} / ${next} XP`;
}

// Message du panel du pass (posé dans un salon)
async function panelPayload(guild) {
  const l = cfg(guild.id);
  const c = new ContainerBuilder().setAccentColor(COLORS.main);
  const files = [];
  if (cards.available()) {
    const img = await cards.bannerCard({ bg: l.bg, server: guild.name }).catch(() => null);
    if (img) {
      files.push({ attachment: img, name: 'pass.png' });
      c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://pass.png')));
    }
  }
  c.addTextDisplayComponents(
    ui.text(
      [
        '### Pass de saison',
        'Gagne de l\'XP en parlant, en vocal et avec les quêtes.',
        `Du LVL 1 au LVL 1000. Rôles à débloquer : ${MILESTONES.filter((m) => m < MAX).map((m) => `LVL ${m}`).join(', ')} et **LVL MAX**.`
      ].join('\n')
    )
  );
  c.addActionRowComponents(
    new ActionRowBuilder().addComponents(
      qButton(`q:open:${guild.id}`, 'Ouvrir mon pass', ButtonStyle.Primary),
      qButton(`q:prog:${guild.id}`, 'Ma quête'),
      qButton(`q:top:${guild.id}`, 'Classement')
    )
  );
  ui.footer(c);
  return { components: [c], files, flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

/* ---------- boutons (serveur ou MP) ---------- */

async function handle(i) {
  const [, action, gid] = i.customId.split(':');
  const guild = i.client.guilds.cache.get(gid ?? i.guildId);
  const eph = i.inGuild() ? MessageFlags.Ephemeral : undefined;
  if (!guild) return i.reply({ content: 'Serveur introuvable.', flags: eph });
  const member = await guild.members.fetch(i.user.id).catch(() => null);
  if (!member) return i.reply({ content: 'Tu n\'es plus sur ce serveur.', flags: eph });
  // En MP, les boutons de quête modifient le message au lieu d'en envoyer un nouveau
  const editHere = !i.inGuild() && ['join', 'check', 'prog', 'reroll'].includes(action);
  if (editHere) await i.deferUpdate();
  else await i.deferReply({ flags: eph });
  const here = async (payload) => {
    const q = user(guild.id, member.id).quest;
    if (q && i.message?.id && q.dmId !== i.message.id) {
      q.dmId = i.message.id;
      dirty = true;
    }
    return i.editReply({ ...payload, attachments: [] }).catch(() => {});
  };

  if (action === 'open') {
    const buf = cards.available() ? await passImage(guild, member).catch(() => null) : null;
    return i.editReply({ content: buf ? '' : textPass(guild, member), files: buf ? [{ attachment: buf, name: 'pass.png' }] : [] }).catch(() => {});
  }
  if (action === 'top') {
    const img = cards.available() ? await topImage(guild, member).catch(() => null) : null;
    return i.editReply({ content: img ? '' : 'Classement indisponible.', files: img ? [{ attachment: img.buf, name: img.name }] : [] }).catch(() => {});
  }

  const l = cfg(guild.id);
  if (!l.enabled || !l.quests.enabled) return i.editReply({ content: 'Les quêtes sont désactivées pour le moment.' });

  // Lancer ma quête : en tire une au hasard si la personne n'en a pas
  const toDm = async (title) => upsertDm(member, user(guild.id, member.id).quest, await questMessage(guild, member, title));
  const closed = 'Je ne peux pas t\'envoyer de MP : ouvre tes messages privés (Paramètres du serveur > Confidentialité) puis réessaie.';

  // Lancer ma quête : une seule à la fois, envoyée en MP
  if (action === 'join') {
    if (activeQuest(guild.id, member.id)) {
      if (editHere) return here(await questMessage(guild, member, 'Ta quête en cours'));
      const ok = await toDm('Ta quête en cours');
      return i.editReply({ content: ok ? 'Tu as déjà une quête en cours : je te l\'ai renvoyée en MP. Finis-la avant d\'en lancer une autre.' : closed });
    }
    await newQuest(member);
    const ok = await toDm('Nouvelle quête');
    if (!ok) {
      user(guild.id, member.id).quest = null; // pas de MP = pas de quête
      dirty = true;
      return i.editReply({ content: closed });
    }
    return i.editReply({ content: 'Ta quête t\'a été envoyée en MP.' });
  }

  // Changer de quête : 3 fois maximum, ensuite il faut la finir
  if (action === 'reroll') {
    const u = user(guild.id, member.id);
    const old = activeQuest(guild.id, member.id);
    const say = async (t) => (editHere ? i.followUp({ content: t }).catch(() => {}) : i.editReply({ content: t }));
    if (!old) return say('Tu n\'as pas de quête en cours. Clique sur « Lancer ma quête » sur le serveur.');
    if ((u.rerolls ?? 0) >= MAX_REROLLS) return say(`Tu as déjà changé ${MAX_REROLLS} fois de quête : il faut finir celle-ci.`);
    u.rerolls = (u.rerolls ?? 0) + 1;
    const q = await newQuest(member);
    q.dmId = old.dmId; // on garde le même message en MP
    dirty = true;
    const left = MAX_REROLLS - u.rerolls;
    const title = left > 0 ? `Quête changée · encore ${left} changement${left > 1 ? 's' : ''} possible${left > 1 ? 's' : ''}` : 'Quête changée · plus de changement possible';
    if (editHere) return here(await questMessage(guild, member, title));
    const ok = await toDm(title);
    return i.editReply({ content: ok ? 'Ta nouvelle quête t\'a été envoyée en MP.' : closed });
  }

  // Vérifier / progression
  const won = await checkUser(guild, member, false);
  if (won) {
    if (editHere) return i.editReply({ ...(await successMessage(guild, member, won)), attachments: [] }).catch(() => {});
    await upsertDm(member, won, await successMessage(guild, member, won));
    return i.editReply({ content: `Quête réussie : **${won.text}** · +${won.xp} XP\nTu peux lancer ta prochaine quête.` });
  }
  const q = activeQuest(guild.id, member.id);
  if (!q) {
    const t = 'Tu n\'as pas de quête en cours (ou le temps est écoulé). Clique sur « Lancer ma quête » sur le serveur.';
    if (editHere) return i.followUp({ content: t }).catch(() => {});
    return i.editReply({ content: t });
  }
  const p = await progressOf(guild, member.id);
  const title = `Encore ${Math.max(0, q.goal - p)} ${UNITS[q.type]} pour finir`;
  if (editHere) return here(await questMessage(guild, member, title));
  const ok = await toDm(title);
  return i.editReply({ content: ok ? 'Ta progression t\'a été envoyée en MP.' : closed });
}

/* ---------- commandes ---------- */

async function levelCommand(message) {
  const member = message.mentions.members.first() ?? message.member;
  if (!cards.available()) return message.channel.send(ui.msg(message.guild.id, 'Pass', textPass(message.guild, member)));
  const buf = await passImage(message.guild, member).catch(() => null);
  if (!buf) return message.channel.send(ui.msg(message.guild.id, 'Pass', textPass(message.guild, member)));
  message.channel.send({ files: [{ attachment: buf, name: 'pass.png' }] });
}

const fail = (message, t) => ui.temp(message.channel, ui.msg(message.guild.id, 'Erreur', t, COLORS.error), 6000);

async function topCommand(message) {
  if (!can(message.member, 'pass')) return fail(message, 'Le classement se gère dans le panel.');
  const img = cards.available() ? await topImage(message.guild, null, true).catch(() => null) : null;
  if (!img) return fail(message, 'Images indisponibles : lance « npm install ».');
  message.channel.send({ files: [{ attachment: img.buf, name: img.name }] });
}

// !classement : pour tout le monde
async function rankingCommand(message) {
  if (cards.available()) {
    const img = await topImage(message.guild, message.member, true).catch(() => null);
    if (img) return message.channel.send({ files: [{ attachment: img.buf, name: img.name }] });
  }
  const lines = ranking(message.guild.id)
    .slice(0, 10)
    .map(([id, u], k) => `**${k + 1}.** <@${id}> · ${levelOf(u.xp).level >= MAX ? 'LVL MAX' : `LVL ${levelOf(u.xp).level}`} · ${u.xp} XP`);
  message.channel.send(ui.msg(message.guild.id, 'Classement', lines.join('\n') || 'Personne n\'a encore d\'XP.'));
}

// !xp @membre 500  (ou -500)
async function xpCommand(message, args) {
  if (!can(message.member, 'pass')) return fail(message, 'Tu n\'as pas la permission.');
  const member = message.mentions.members.first();
  const n = parseInt(args.find((a) => /^-?\d+$/.test(a)), 10);
  if (!member || !n) return fail(message, 'Utilisation : `!xp @membre 500` (ou -500 pour retirer)');
  const was = cfg(message.guild.id).enabled;
  cfg(message.guild.id).enabled = true;
  await addXp(member, n, message.channel);
  cfg(message.guild.id).enabled = was;
  message.channel.send(ui.msg(message.guild.id, 'XP', `${n > 0 ? '+' : ''}${n} XP pour ${member}.\n${textPass(message.guild, member)}`, COLORS.success));
}

/* ---------- gestion de l'XP d'un membre (owners) ---------- */

// XP total qu'il faut pour être au niveau "level"
function xpForLevel(level) {
  let xp = 0;
  for (let l = 1; l < Math.min(level, MAX); l++) xp += need(l);
  return xp;
}

async function giveXp(member, amount) {
  const l = cfg(member.guild.id);
  const was = l.enabled;
  l.enabled = true;
  await addXp(member, amount, null);
  l.enabled = was;
  store.save();
}

async function setLevel(member, level) {
  const u = user(member.guild.id, member.id);
  u.xp = xpForLevel(Math.max(1, Math.min(MAX, level)));
  store.save();
  await syncRoles(member);
}

async function resetMember(member) {
  const u = user(member.guild.id, member.id);
  u.xp = 0;
  u.quest = null;
  u.rerolls = 0;
  u.questsDone = 0;
  store.save();
  await syncRoles(member);
}

const targetOf = async (message, args) =>
  message.mentions.members.first() ?? (args[0] ? await message.guild.members.fetch(args[0].replace(/\D/g, '')).catch(() => null) : null);

// !setlvl @membre 50
async function setLevelCommand(message, args) {
  if (!can(message.member, 'pass')) return fail(message, 'Tu n\'as pas la permission.');
  const member = await targetOf(message, args);
  const n = parseInt(args[1], 10);
  if (!member || !n || n < 1 || n > MAX) return fail(message, `Utilisation : \`!setlvl @membre niveau\` (1 à ${MAX})`);
  await setLevel(member, n);
  message.channel.send(ui.msg(message.guild.id, 'Niveau', `${member} est maintenant **LVL ${n >= MAX ? 'MAX' : n}**.\n${textPass(message.guild, member)}`, COLORS.success));
}

// !resetlvl @membre
async function resetLevelCommand(message, args) {
  if (!can(message.member, 'pass')) return fail(message, 'Tu n\'as pas la permission.');
  const member = await targetOf(message, args);
  if (!member) return fail(message, 'Utilisation : `!resetlvl @membre`');
  await resetMember(member);
  message.channel.send(ui.msg(message.guild.id, 'Niveau', `Le niveau, l'XP et les quêtes de ${member} sont remis à 0.`, COLORS.success));
}

// !quete : panel pour les membres (la quête arrive en MP, le pass n'est visible que par soi)
async function questPanel(guild) {
  const l = cfg(guild.id);
  const c = new ContainerBuilder().setAccentColor(COLORS.main);
  const files = [];
  if (cards.available()) {
    const img = await cards
      .bannerCard({ bg: l.bg, server: guild.name, title: 'QUÊTES', subtitle: 'Lance ta quête, elle arrive en MP  ·  Gagne de l\'XP pour ton pass' })
      .catch(() => null);
    if (img) {
      files.push({ attachment: img, name: 'quetes.png' });
      c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://quetes.png')));
    }
  }
  if (!files.length) c.addTextDisplayComponents(ui.text('### Quêtes\nLance ta quête, elle arrive en MP.'));
  const row = new ActionRowBuilder().addComponents(
    qButton(`q:join:${guild.id}`, 'Lancer ma quête', ButtonStyle.Primary),
    qButton(`q:open:${guild.id}`, 'Mon pass')
  );
  return {
    components: [c, ui.text(`-# La quête t'est envoyée en MP · ton pass n'est visible que par toi${footerLine()}`), row],
    files,
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] }
  };
}

async function questCommand(message) {
  if (!can(message.member, 'pass')) return;
  await message.delete().catch(() => {});
  message.channel.send(await questPanel(message.guild));
}

async function passCommand(message) {
  if (!can(message.member, 'pass')) return;
  await message.delete().catch(() => {});
  message.channel.send(await panelPayload(message.guild));
}

/* ---------- remises à zéro (owners) ---------- */

// Annule les quêtes de tout le monde (le message en MP passe en « annulée »)
async function resetQuests(guild) {
  const all = store.data.levels?.[guild.id] ?? {};
  let n = 0;
  for (const [id, u] of Object.entries(all)) {
    if (!u.quest) continue;
    const q = u.quest;
    u.quest = null;
    u.rerolls = 0;
    n++;
    if (q.dmId) {
      const m = guild.members.cache.get(id);
      const ch = m && (m.user.dmChannel ?? (await m.user.createDM().catch(() => null)));
      const msg = ch && (await ch.messages.fetch(q.dmId).catch(() => null));
      if (msg) {
        await msg
          .edit({
            components: [ui.container('Quête annulée', `**${q.text}**\nLes quêtes ont été remises à zéro par le staff.\nTu peux en lancer une nouvelle sur le serveur.`, COLORS.warn)],
            files: [],
            attachments: [],
            flags: MessageFlags.IsComponentsV2
          })
          .catch(() => {});
      }
    }
  }
  store.save();
  ui.log(guild, 'Quêtes remises à zéro', `${n} quête(s) en cours annulée(s).`, COLORS.warn);
  return n;
}

// Remet l'XP et les niveaux de tout le monde à zéro (garde les rôles LVL à jour)
async function resetXp(guild) {
  const all = store.data.levels?.[guild.id] ?? {};
  const n = Object.keys(all).length;
  for (const u of Object.values(all)) {
    u.xp = 0;
    u.msgs = 0;
    u.voice = 0;
    u.stream = 0;
    u.days = 0;
    for (const k of ['cam', 'images', 'replies', 'reactions', 'longmsg']) u[k] = 0;
    u.quest = null;
    u.questsDone = 0;
  }
  store.save();
  syncAll(guild);
  ui.log(guild, 'Pass remis à zéro', `XP et niveaux de ${n} membre(s) remis à zéro.`, COLORS.warn);
  return n;
}

/* ---------- classement automatique (mis à jour toutes les heures) ---------- */

const ON_RENDER = Boolean(process.env.RENDER);
// Render gratuit = petit processeur : classement auto toutes les 10 min et en image fixe (le GIF est trop lourd)
const LIVE_EVERY = (ON_RENDER ? 10 : 1) * 60 * 1000;
const LIVE_GIF = !ON_RENDER || process.env.LIVE_GIF === '1';

function liveCfg(guildId) {
  const l = cfg(guildId);
  l.live ??= { enabled: false, channel: null, message: null, last: null };
  return l.live;
}

// Signature du top 10 (rang, niveau, XP) : si rien n'a bougé, pas besoin de refaire l'image
const topSignature = (guildId) =>
  ranking(guildId)
    .slice(0, 10)
    .map(([id, u]) => `${id}:${u.xp}`)
    .join('|');

async function updateLive(guild, force = false) {
  const live = liveCfg(guild.id);
  if (!live.enabled || !live.channel || !cards.available()) return false;
  const ch = guild.channels.cache.get(live.channel);
  if (!ch?.isTextBased()) return false;
  const sig = topSignature(guild.id);
  if (!force && live.message && live.sig === sig) return true; // rien n'a changé
  live.sig = sig;
  const img = await topImage(guild, null, LIVE_GIF).catch(() => null);
  if (!img) return false;

  const now = Date.now();
  const c = new ContainerBuilder().setAccentColor(COLORS.main);
  c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${img.name}`)));
  const payload = {
    components: [c, ui.text(`-# Mis à jour <t:${Math.floor(now / 1000)}:R> · se met à jour ${ON_RENDER ? 'toutes les 10 minutes' : 'toutes les minutes'}${footerLine()}`)],
    files: [{ attachment: img.buf, name: img.name }],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: [] }
  };
  const old = live.message && (await ch.messages.fetch(live.message).catch(() => null));
  if (old) await old.edit({ ...payload, attachments: [] }).catch(() => {});
  else {
    const sent = await ch.send(payload).catch(() => null);
    if (sent) live.message = sent.id;
  }
  live.last = now;
  store.save();
  return true;
}

/* ---------- démarrage ---------- */

function register(client) {
  client.on(Events.MessageCreate, onMessage);
  client.on(Events.MessageReactionAdd, (reaction, reactor) => {
    const guildId = reaction.message.guildId;
    if (!guildId || reactor.bot || !cfg(guildId).enabled) return;
    user(guildId, reactor.id).reactions++;
    dirty = true;
  });
  client.once(Events.ClientReady, () => {
    setInterval(() => voiceTick(client), 60_000);
    setInterval(() => questTick(client), 2 * 60_000);
    // classement auto : au démarrage puis toutes les heures
    setTimeout(() => {
      for (const g of client.guilds.cache.values()) updateLive(g);
    }, 30_000);
    let busy = false;
    setInterval(async () => {
      if (busy) return; // on attend que la mise à jour précédente soit finie
      busy = true;
      for (const g of client.guilds.cache.values()) await updateLive(g).catch(() => {});
      busy = false;
    }, LIVE_EVERY);
  });
}

module.exports = {
  register,
  handle,
  cfg,
  MILESTONES,
  createRoles,
  rolesCount,
  questStats,
  questPanel,
  panelPayload,
  topImage,
  ranking,
  levelOf,
  levelCommand,
  topCommand,
  xpCommand,
  passCommand,
  questCommand,
  rankingCommand,
  liveCfg,
  updateLive,
  resetQuests,
  resetXp,
  questTop,
  memberSummary,
  giveXp,
  setLevel,
  resetMember,
  setLevelCommand,
  resetLevelCommand,
  MAX
};
