const { ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const store = require('./store');
const ui = require('./ui');

const { COLORS } = ui;
const DUR = { '10m': 10 * 60_000, '30m': 30 * 60_000 };
const LABEL = { '10m': '10 minutes', '30m': '30 minutes', perm: 'définitif' };

const reply = (message, title, body, color) => message.channel.send(ui.msg(message.guild.id, title, body, color));
const fail = (message, body) => ui.temp(message.channel, ui.msg(message.guild.id, 'Erreur', body, COLORS.error), 6000);

const allowed = (member, cmd) => require('./perms').can(member, cmd);

async function findMember(message, arg) {
  const m = message.mentions.members.first();
  if (m) return m;
  const id = (arg || '').replace(/\D/g, '');
  return id ? message.guild.members.fetch(id).catch(() => null) : null;
}

function targetError(author, target) {
  if (target.id === author.id) return 'Tu ne peux pas faire ça sur toi-même.';
  if (target.id === author.guild.ownerId || store.isOwner(target.id)) return 'Impossible sur un owner.';
  const authorIsOwner = store.isOwner(author.id) || author.id === author.guild.ownerId;
  if (!authorIsOwner && target.roles.highest.position >= author.roles.highest.position) {
    return 'Ce membre a un rôle égal ou supérieur au tien.';
  }
  return null;
}

// Panel de choix : disparaît après 10s ou dès qu'un bouton est cliqué
async function choose(message, title, body, choices) {
  const row = new ActionRowBuilder().addComponents(
    choices.map((c) => new ButtonBuilder().setCustomId(`m:${c.id}`).setLabel(c.label).setStyle(c.style ?? ButtonStyle.Secondary))
  );
  const panel = await message.channel
    .send(ui.msg(message.guild.id, title, `${body}\n-# Ce panel disparaît dans 10 secondes`, COLORS.main, [row]))
    .catch(() => null);
  if (!panel) return null;

  const ids = choices.map((c) => c.id);
  return new Promise((resolve) => {
    const col = panel.createMessageComponentCollector({ time: 10_000 });
    col.on('collect', async (i) => {
      if (i.user.id !== message.author.id) {
        return i.reply({ content: 'Ce panel ne t\'appartient pas.', flags: MessageFlags.Ephemeral });
      }
      await i.deferUpdate().catch(() => {});
      col.stop(i.customId.slice(2));
    });
    col.on('end', async (_, reason) => {
      await panel.delete().catch(() => {});
      resolve(ids.includes(reason) ? reason : null);
    });
  });
}

async function mute(message, args) {
  if (!allowed(message.member, 'mute')) return fail(message, 'Tu n\'as pas la permission de mute.');
  const target = await findMember(message, args[0]);
  if (!target) return fail(message, 'Utilisation : `!mute @membre [raison]` ou `!mute ID [raison]`');
  const err = targetError(message.member, target);
  if (err) return fail(message, err);
  if (!target.moderatable) return fail(message, 'Je ne peux pas mute ce membre (rôle trop haut).');

  const reason = args.slice(1).join(' ').trim(); // la raison est facultative
  const choice = await choose(message, 'Mute', `Durée du mute pour ${target} ?`, [
    { id: '10m', label: '10 minutes', style: ButtonStyle.Primary },
    { id: '30m', label: '30 minutes', style: ButtonStyle.Primary },
    { id: 'cancel', label: 'Annuler' }
  ]);
  if (!choice || choice === 'cancel') return;

  try {
    await target.timeout(DUR[choice], `${message.author.username}${reason ? ` : ${reason}` : ''}`);
  } catch {
    return fail(message, 'Le mute a échoué.');
  }
  const body = `${target} est mute **${LABEL[choice]}**${reason ? `\n-# Raison : ${reason}` : ''}`;
  reply(message, 'Membre mute', body, COLORS.success);
  ui.log(message.guild, 'Mute', `${body}\n-# Par ${message.author}`, COLORS.warn);
}

async function unmute(message, args) {
  if (!allowed(message.member, 'mute')) return fail(message, 'Tu n\'as pas la permission de unmute.');
  const target = await findMember(message, args[0]);
  if (!target) return fail(message, 'Utilisation : `!unmute @membre` ou `!unmute ID`');
  if (!target.isCommunicationDisabled()) return fail(message, 'Ce membre n\'est pas mute.');
  await target.timeout(null).catch(() => {});
  reply(message, 'Membre unmute', `${target} peut de nouveau parler.`, COLORS.success);
  ui.log(message.guild, 'Unmute', `${target}\n-# Par ${message.author}`, COLORS.success);
}

async function ban(message, args) {
  if (!allowed(message.member, 'ban')) return fail(message, 'Tu n\'as pas la permission de ban.');
  const target = await findMember(message, args[0]);
  if (!target) return fail(message, 'Utilisation : `!ban @membre [raison]` ou `!ban ID [raison]`');
  const err = targetError(message.member, target);
  if (err) return fail(message, err);
  if (!target.bannable) return fail(message, 'Je ne peux pas ban ce membre (rôle trop haut).');

  const reason = args.slice(1).join(' ').trim(); // la raison est facultative
  const choice = await choose(message, 'Ban', `Durée du ban pour ${target} ?`, [
    { id: '10m', label: '10 minutes', style: ButtonStyle.Primary },
    { id: '30m', label: '30 minutes', style: ButtonStyle.Primary },
    { id: 'perm', label: 'Définitif', style: ButtonStyle.Danger },
    { id: 'cancel', label: 'Annuler' }
  ]);
  if (!choice || choice === 'cancel') return;

  try {
    await message.guild.members.ban(target.id, { reason: `${message.author.username}${reason ? ` : ${reason}` : ''}` });
  } catch {
    return fail(message, 'Le ban a échoué.');
  }
  if (DUR[choice]) {
    store.data.tempbans.push({ guild: message.guild.id, user: target.id, until: Date.now() + DUR[choice] });
    store.save();
  }
  const body = `**${target.user.username}** est ban **${LABEL[choice]}**${reason ? `\n-# Raison : ${reason}` : ''}`;
  reply(message, 'Membre banni', body, COLORS.success);
  ui.log(message.guild, 'Ban', `${body}\n-# Par ${message.author}`, COLORS.error);
}

async function unban(message, args) {
  if (!allowed(message.member, 'ban')) return fail(message, 'Tu n\'as pas la permission de unban.');
  const id = (args[0] || '').replace(/\D/g, '');
  if (!id) return fail(message, 'Utilisation : `!unban ID`');
  try {
    await message.guild.members.unban(id, `Unban par ${message.author.username}`);
  } catch {
    return fail(message, 'Cet utilisateur n\'est pas banni.');
  }
  store.data.tempbans = store.data.tempbans.filter((b) => !(b.guild === message.guild.id && b.user === id));
  store.save();
  reply(message, 'Membre débanni', `<@${id}> (${id}) est débanni.`, COLORS.success);
  ui.log(message.guild, 'Unban', `<@${id}>\n-# Par ${message.author}`, COLORS.success);
}

async function kick(message, args) {
  if (!allowed(message.member, 'kick')) return fail(message, 'Tu n\'as pas la permission de kick.');
  const target = await findMember(message, args[0]);
  if (!target) return fail(message, 'Utilisation : `!kick @membre [raison]` ou `!kick ID [raison]`');
  const err = targetError(message.member, target);
  if (err) return fail(message, err);
  if (!target.kickable) return fail(message, 'Je ne peux pas kick ce membre (rôle trop haut).');

  const reason = args.slice(1).join(' ').trim(); // la raison est facultative
  await target.kick(`${message.author.username}${reason ? ` : ${reason}` : ''}`).catch(() => {});
  const body = `**${target.user.username}** a été expulsé${reason ? `\n-# Raison : ${reason}` : ''}`;
  reply(message, 'Membre expulsé', body, COLORS.success);
  ui.log(message.guild, 'Kick', `${body}\n-# Par ${message.author}`, COLORS.warn);
}

// !clear 50  ou  !clear 50 @membre
async function clear(message, args) {
  if (!allowed(message.member, 'clear')) return fail(message, 'Tu n\'as pas la permission de clear.');
  if ((args[0] || '').toLowerCase() === 'all') return clearAll(message);

  // !clear tout seul = 100 messages
  const first = args[0] && !/^<@|^\d{17,}$/.test(args[0]) ? args[0] : null;
  const amount = first ? parseInt(first, 10) : 100;
  if (!amount || amount < 1 || amount > 500) return fail(message, 'Utilisation : `!clear` (100), `!clear nombre` (1 à 500) ou `!clear nombre @membre`');
  if (!first) args = ['100', ...args];

  const userId = message.mentions.users.first()?.id ?? ((args[1] || '').replace(/\D/g, '') || null);
  await message.delete().catch(() => {});

  let deleted = 0;
  let before;
  for (let loops = 0; deleted < amount && loops < 10; loops++) {
    const batch = await message.channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) }).catch(() => null);
    if (!batch?.size) break;
    before = batch.last().id;
    let list = [...batch.values()];
    if (userId) list = list.filter((m) => m.author.id === userId);
    list = list.slice(0, amount - deleted);
    if (!list.length) continue;
    const done = await message.channel.bulkDelete(list, true).catch(() => null);
    const count = done?.size ?? 0;
    deleted += count;
    if (!userId && count < list.length) break; // messages de plus de 14 jours : Discord bloque
  }

  const who = userId ? ` de <@${userId}>` : '';
  ui.temp(message.channel, ui.msg(message.guild.id, 'Clear', `**${deleted}** message(s)${who} supprimé(s).`, COLORS.success), 4000);
  ui.log(message.guild, 'Clear', `**${deleted}** message(s)${who} supprimé(s) dans ${message.channel}\n-# Par ${message.author}`, COLORS.warn);
}

// !clear all : vide tout le salon (sans changer de salon)
async function clearAll(message) {
  const ch = message.channel;
  const choice = await choose(message, 'Clear all', `Supprimer **tous** les messages de ${ch} ?`, [
    { id: 'yes', label: 'Tout supprimer', style: ButtonStyle.Danger },
    { id: 'no', label: 'Annuler' }
  ]);
  if (choice !== 'yes') return;
  await message.delete().catch(() => {});

  const limit = Date.now() - 14 * 86_400_000 + 60_000;
  let deleted = 0;

  // 1. Messages récents : 100 par 100, très rapide
  for (;;) {
    const batch = await ch.messages.fetch({ limit: 100 }).catch(() => null);
    const recent = batch?.filter((m) => m.createdTimestamp > limit);
    if (!recent?.size) break;
    const done = await ch.bulkDelete(recent, true).catch(() => null);
    if (!done?.size) break;
    deleted += done.size;
  }

  // 2. Messages de plus de 14 jours : Discord oblige à les supprimer un par un
  const old = await ch.messages.fetch({ limit: 100 }).catch(() => null);
  if (old?.size) {
    const status = await ch.send(ui.msg(message.guild.id, 'Clear all', 'Suppression des anciens messages, ça peut prendre un moment...', COLORS.warn)).catch(() => null);
    let before;
    for (;;) {
      const batch = await ch.messages.fetch({ limit: 100, ...(before ? { before } : {}) }).catch(() => null);
      const list = batch?.filter((m) => m.id !== status?.id);
      if (!list?.size) break;
      before = batch.last().id;
      for (const m of list.values()) {
        if (await m.delete().then(() => true).catch(() => false)) deleted++;
      }
    }
    await status?.delete().catch(() => {});
  }

  ui.temp(ch, ui.msg(message.guild.id, 'Clear all', `Salon vidé : **${deleted}** message(s) supprimé(s).`, COLORS.success), 5000);
  ui.log(message.guild, 'Clear all', `${ch} vidé (${deleted} messages)\n-# Par ${message.author}`, COLORS.warn);
}

// !lock / !unlock : bloque ou débloque l'écriture pour @everyone
async function lock(message, args, raw, unlock = false) {
  if (!allowed(message.member, 'lock')) return fail(message, 'Tu n\'as pas la permission de lock.');
  const ch = message.channel;
  const everyone = message.guild.roles.everyone;
  const locked = ch.permissionsFor(everyone)?.has('SendMessages') === false;
  if (!unlock && locked) return fail(message, 'Ce salon est déjà lock.');
  if (unlock && !locked) return fail(message, 'Ce salon n\'est pas lock.');
  try {
    await ch.permissionOverwrites.edit(
      everyone,
      { SendMessages: unlock ? null : false, SendMessagesInThreads: unlock ? null : false, CreatePublicThreads: unlock ? null : false },
      { reason: `${unlock ? 'Unlock' : 'Lock'} par ${message.author.username}` }
    );
  } catch {
    return fail(message, 'Je n\'ai pas la permission de modifier ce salon.');
  }
  ch.send(ui.msg(message.guild.id, unlock ? 'Salon débloqué' : 'Salon bloqué', unlock ? 'Tout le monde peut de nouveau écrire.' : 'Plus personne ne peut écrire ici pour le moment.', unlock ? COLORS.success : COLORS.error));
  ui.log(message.guild, unlock ? 'Unlock' : 'Lock', `${ch}\n-# Par ${message.author}`, COLORS.warn);
}

const unlock = (message, args, raw) => lock(message, args, raw, true);

// !re : recrée le salon à l'identique (même nom, place, permissions) mais vide
async function renew(message) {
  if (!allowed(message.member, 're')) return fail(message, 'Tu n\'as pas la permission de recréer un salon.');
  const old = message.channel;
  if (!old.deletable) return fail(message, 'Je ne peux pas supprimer ce salon.');

  const choice = await choose(message, 'Recréer le salon', `${old} va être supprimé et recréé à l'identique.\n**Tous les messages seront perdus.**`, [
    { id: 'yes', label: 'Recréer', style: ButtonStyle.Danger },
    { id: 'no', label: 'Annuler' }
  ]);
  if (choice !== 'yes') return;

  let fresh;
  try {
    fresh = await old.clone({ reason: `Recréé par ${message.author.username}` });
    await fresh.setPosition(old.position).catch(() => {});
    await old.delete(`Recréé par ${message.author.username}`);
  } catch {
    if (fresh) await fresh.delete().catch(() => {});
    return fail(message, 'Impossible de recréer ce salon.');
  }

  // Les réglages du panel qui pointaient vers l'ancien salon suivent le nouveau
  const g = store.guild(message.guild.id);
  if (g.logs === old.id) g.logs = fresh.id;
  if (g.welcome.channel === old.id) g.welcome.channel = fresh.id;
  if (g.ticket.channel === old.id) g.ticket.channel = fresh.id;
  if (g.send.channel === old.id) g.send.channel = fresh.id;
  store.save();

  fresh.send(ui.msg(message.guild.id, 'Salon recréé', `Salon remis à neuf par ${message.author}.`, COLORS.success));
  ui.log(message.guild, 'Salon recréé', `${fresh}\n-# Par ${message.author}`, COLORS.warn);
}

// Débannit automatiquement les bans temporaires (survit aux redémarrages)
function startTempbans(client) {
  setInterval(async () => {
    const now = Date.now();
    const due = store.data.tempbans.filter((b) => b.until <= now);
    if (!due.length) return;
    store.data.tempbans = store.data.tempbans.filter((b) => b.until > now);
    store.save();
    for (const b of due) {
      const guild = client.guilds.cache.get(b.guild);
      if (!guild) continue;
      await guild.members.unban(b.user, 'Fin du ban temporaire').catch(() => {});
      ui.log(guild, 'Fin de ban', `<@${b.user}> (${b.user}) a été débanni automatiquement.`, COLORS.success);
    }
  }, 15_000);
}

module.exports = { mute, unmute, ban, unban, kick, clear, lock, unlock, renew, startTempbans, choose };
