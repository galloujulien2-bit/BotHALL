const { ButtonStyle } = require('discord.js');
const store = require('./store');
const ui = require('./ui');
const { render, emojify } = require('./format');
const { choose } = require('./mod');
const { can } = require('./perms');
const media = require('./media');

const { COLORS } = ui;
const running = new Map();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// m = { files, links } : images et fichiers à joindre
function dmPayload(member, raw, ping, m = {}) {
  const body = render(raw || '', member);
  // Titre : celui écrit dans le panel, sinon le nom du serveur si activé, sinon rien
  const title = m.title ? render(m.title, member) : store.guild(member.guild.id).send.showName ? member.guild.name : null;
  return media.build({
    title,
    body: ping ? `<@${member.id}>${body ? `\n${body}` : ''}` : body,
    embed: store.guild(member.guild.id).send.embed,
    files: m.files,
    links: m.links ?? media.imageLinks(body),
    allowedMentions: { users: [member.id] }
  });
}

// Message (embed ou texte) envoyé par les owners dans un salon
function announce(guild, title, body, m = {}) {
  const b = emojify(guild, body || '');
  return media.build({
    title: emojify(guild, title) || null,
    body: b,
    embed: store.guild(guild.id).send.embed,
    files: m.files,
    links: m.links ?? media.imageLinks(b),
    allowedMentions: { parse: ['users', 'roles', 'everyone'] }
  });
}

const isRunning = (guildId) => running.has(guildId);

function stop(guildId) {
  if (!running.has(guildId)) return false;
  running.delete(guildId);
  return true;
}

// Vitesse choisie dans le panel (page Annonces et DM all)
const SPEEDS = {
  normal: { label: 'Normal', workers: 8, delay: 400 },
  rapide: { label: 'Rapide', workers: 20, delay: 150 },
  max: { label: 'Max', workers: 40, delay: 0 }
};

async function runDmall(guild, channel, author, raw, ping, m = {}) {
  if (running.has(guild.id)) return 'Un DM all est déjà en cours.';
  await guild.members.fetch().catch(() => {});

  // Les owners (et celui qui lance) reçoivent en premier, puis tous les autres membres
  const humans = guild.members.cache.filter((m) => !m.user.bot);
  const first = humans.filter((m) => store.isOwner(m.id) || m.id === guild.ownerId || m.id === author.id);
  const queue = [...first.values(), ...humans.filter((m) => !first.has(m.id)).values()];
  const total = queue.length;

  const speed = SPEEDS[store.guild(guild.id).send.speed] ?? SPEEDS.normal;
  const WORKERS = speed.workers;
  const DELAY = speed.delay;

  const token = Symbol('dmall');
  running.set(guild.id, token);
  let sent = 0;
  let failed = 0;
  const start = Date.now();

  const status = await channel.send(ui.msg(guild.id, 'DM all', `Démarrage... 0 / ${total}`)).catch(() => null);
  const update = (title, color) => {
    const done = sent + failed;
    const left = total - done;
    const eta = done ? Math.ceil((((Date.now() - start) / done) * left) / 60000) : null;
    const body = [
      `Envoyés : **${sent}**`,
      `MP fermés : **${failed}**`,
      `Progression : **${done} / ${total}**`,
      left && eta !== null && running.get(guild.id) === token ? `-# Fin estimée dans ${eta} min` : null
    ]
      .filter(Boolean)
      .join('\n');
    return status?.edit(ui.msg(guild.id, title, body, color)).catch(() => {});
  };
  const ticker = setInterval(() => update('DM all · en cours', COLORS.main), 3000);

  // Si Discord dit "trop vite", tout le monde fait une pause puis repart
  let pauseUntil = 0;
  const worker = async () => {
    while (queue.length && running.get(guild.id) === token) {
      const wait0 = pauseUntil - Date.now();
      if (wait0 > 0) await wait(wait0);
      const member = queue.shift();
      if (!member) break;
      try {
        await member.send(dmPayload(member, raw, ping, m));
        sent++;
      } catch (e) {
        if (e?.code === 40003 || e?.status === 429) {
          queue.push(member); // on le renverra plus tard
          pauseUntil = Date.now() + 8000;
        } else {
          failed++;
        }
      }
      if (DELAY) await wait(DELAY);
    }
  };

  (async () => {
    await Promise.all(Array.from({ length: WORKERS }, worker));
    clearInterval(ticker);
    const stopped = running.get(guild.id) !== token;
    if (!stopped) running.delete(guild.id);
    const time = Math.max(1, Math.round((Date.now() - start) / 1000));
    await update(stopped ? 'DM all · arrêté' : `DM all · terminé en ${time >= 60 ? `${Math.round(time / 60)} min` : `${time} s`}`, stopped ? COLORS.warn : COLORS.success);
    ui.log(guild, 'DM all', `Par ${author}\nEnvoyés : ${sent} · MP fermés : ${failed}`);
  })();

  return null;
}

const fail = (message, body) => ui.temp(message.channel, ui.msg(message.guild.id, 'Erreur', body, COLORS.error), 6000);

async function dmall(message, args, raw) {
  if (!can(message.member, 'dmall')) return;
  const guild = message.guild;
  if (args[0] === 'stop') {
    return message.channel.send(ui.msg(guild.id, 'DM all', stop(guild.id) ? 'Envoi arrêté.' : 'Aucun DM all en cours.', COLORS.warn));
  }
  if (!raw && !message.attachments.size) {
    return fail(message, 'Utilisation : `!dmall message` (tu peux joindre des images) ou passe par le `!panel`, page Annonces');
  }
  if (running.has(guild.id)) return fail(message, 'Un DM all est déjà en cours.');

  const files = await media.load(message.attachments);
  const preview = render(raw, message.member) || '(images seulement)';
  const choice = await choose(message, 'DM all', `Envoyer ce message en MP à tous les membres (owners compris) ?${files.length ? `\n-# ${files.length} fichier(s) joint(s)` : ''}\n>>> ${preview.slice(0, 1500)}`, [
    { id: 'ping', label: 'Avec mention', style: ButtonStyle.Primary },
    { id: 'noping', label: 'Sans mention', style: ButtonStyle.Primary },
    { id: 'cancel', label: 'Annuler' }
  ]);
  if (!choice || choice === 'cancel') return;
  const err = await runDmall(guild, message.channel, message.author, raw, choice === 'ping', { files });
  if (err) fail(message, err);
}

async function dm(message, args, raw) {
  if (!can(message.member, 'dm')) return;
  const m = message.mentions.members.first();
  const id = m?.id ?? (args[0] || '').replace(/\D/g, '');
  const member = m ?? (id ? await message.guild.members.fetch(id).catch(() => null) : null);
  const content = raw.replace(/^\S+\s*/, '');
  if (!member || (!content && !message.attachments.size)) return fail(message, 'Utilisation : `!dm @membre/ID message` (images acceptées)');
  try {
    await member.send(dmPayload(member, content, false, { files: await media.load(message.attachments) }));
    message.channel.send(ui.msg(message.guild.id, 'MP envoyé', `Message envoyé à ${member}.`, COLORS.success));
  } catch {
    fail(message, 'Ce membre a ses MP fermés.');
  }
}

async function msg(message, args, raw) {
  if (!can(message.member, 'msg')) return;
  if (!raw && !message.attachments.size) return fail(message, 'Utilisation : `!msg message` (images acceptées)');
  const files = await media.load(message.attachments);
  await message.delete().catch(() => {});
  message.channel.send({
    content: render(raw, message.member) || undefined,
    files: files.map((f) => ({ attachment: f.buffer, name: f.name })),
    allowedMentions: { parse: [] }
  });
}

// Efface tous les MP envoyés par le bot aux membres du serveur
const clearing = new Map();
async function clearDms(guild, channel, author) {
  if (clearing.has(guild.id)) return 'Un effacement est déjà en cours.';
  clearing.set(guild.id, true);
  await guild.members.fetch().catch(() => {});
  const members = [...guild.members.cache.filter((m) => !m.user.bot).values()];
  let deleted = 0;
  let done = 0;
  const status = await channel.send(ui.msg(guild.id, 'Effacement des MP', `Démarrage... 0 / ${members.length} membres`)).catch(() => null);
  const update = (title, color) =>
    status?.edit(ui.msg(guild.id, title, `Membres vérifiés : **${done} / ${members.length}**\nMessages effacés : **${deleted}**`, color)).catch(() => {});
  const ticker = setInterval(() => update('Effacement des MP · en cours', COLORS.main), 4000);

  (async () => {
    for (const member of members) {
      try {
        const ch = member.user.dmChannel ?? (await member.user.createDM());
        let before;
        for (let pages = 0; pages < 10; pages++) {
          const batch = await ch.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
          if (!batch.size) break;
          before = batch.last().id;
          for (const m of batch.values()) {
            if (m.author.id !== guild.client.user.id) continue;
            if (await m.delete().then(() => true).catch(() => false)) deleted++;
          }
          if (batch.size < 100) break;
        }
      } catch {
        // MP impossible à ouvrir
      }
      done++;
    }
    clearInterval(ticker);
    clearing.delete(guild.id);
    await update('Effacement des MP · terminé', COLORS.success);
    ui.log(guild, 'MP effacés', `${deleted} message(s) privé(s) du bot effacé(s)\n-# Par ${author}`, COLORS.warn);
  })();
  return null;
}

const isClearing = (guildId) => clearing.has(guildId);

// !clearmp : efface tous les MP envoyés par le bot
async function clearMpCommand(message) {
  if (!can(message.member, 'dmall')) return fail(message, 'Tu n\'as pas la permission.');
  const choice = await choose(message, 'Effacer les MP du bot', 'Supprimer **tous** les messages privés que le bot a envoyés aux membres ?\nÇa ne peut pas être annulé.', [
    { id: 'yes', label: 'Tout effacer', style: ButtonStyle.Danger },
    { id: 'no', label: 'Annuler' }
  ]);
  if (choice !== 'yes') return;
  const err = await clearDms(message.guild, message.channel, message.author);
  if (err) fail(message, err);
}

module.exports = { clearDms, clearMpCommand, isClearing, dmall, dm, msg, runDmall, stop, isRunning, announce, SPEEDS };
