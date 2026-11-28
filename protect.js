const { AuditLogEvent, Events, PermissionFlagsBits } = require('discord.js');
const config = require('../config.json');
const store = require('./store');
const ui = require('./ui');
const rank = require('./rank');
const limits = require('./limits');

const L = config.limits;
const { COLORS } = ui;

const DANGEROUS =
  PermissionFlagsBits.Administrator |
  PermissionFlagsBits.ManageGuild |
  PermissionFlagsBits.ManageRoles |
  PermissionFlagsBits.ManageChannels |
  PermissionFlagsBits.ManageWebhooks |
  PermissionFlagsBits.BanMembers |
  PermissionFlagsBits.KickMembers |
  PermissionFlagsBits.MentionEveryone;

const INVITE = /(discord\.(gg|io|me|li)|discord(app)?\.com\/invite)\/\S+/i;
const LINK = /https?:\/\/\S+/i;

/* ---------- utilitaires ---------- */

const hits = new Map();
function rate(key, max, seconds) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < seconds * 1000);
  list.push(now);
  hits.set(key, list);
  return list.length > max;
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function executor(guild, type, targetId) {
  for (let tries = 0; tries < 2; tries++) {
    const logs = await guild.fetchAuditLogs({ type, limit: 5 }).catch(() => null);
    const entry = logs?.entries.find(
      (e) => (!targetId || e.targetId === targetId) && Date.now() - e.createdTimestamp < 10_000
    );
    if (entry) return entry.executorId;
    await wait(1000);
  }
  return null;
}

async function punish(guild, userId, reason) {
  const g = store.guild(guild.id);
  const member = await guild.members.fetch(userId).catch(() => null);
  let result = 'aucune';
  try {
    if (g.punish === 'ban') {
      await guild.members.ban(userId, { reason });
      result = 'ban';
    } else if (member && (g.punish === 'kick' || member.user.bot)) {
      await member.kick(reason);
      result = 'kick';
    } else if (member) {
      await member.roles.set(member.roles.cache.filter((r) => r.managed).map((r) => r.id), reason);
      result = 'derank';
    }
  } catch {
    result = 'échec (rôle du bot trop bas ?)';
  }
  ui.log(guild, 'Protection déclenchée', `**Auteur** · <@${userId}> (${userId})\n**Raison** · ${reason}\n**Sanction** · ${result}`, COLORS.error);
}

const on = (guild, key) => store.guild(guild.id).protect[key];

/* ---------- messages ---------- */

const spamMsgs = new Map();
const lastWarn = new Map();

async function warn(message, text) {
  const key = `${message.guild.id}:${message.author.id}`;
  if (Date.now() - (lastWarn.get(key) || 0) < 4000) return;
  lastWarn.set(key, Date.now());
  ui.temp(message.channel, ui.msg(message.guild.id, 'Protection', `${message.author}, ${text}`, COLORS.warn));
}

async function onMessage(message) {
  const { guild, member } = message;
  if (!member || store.isTrusted(guild, member.id)) return false;
  if (member.permissions.has(PermissionFlagsBits.Administrator)) return false;

  const del = () => message.delete().catch(() => {});

  if (on(guild, 'antiSpam')) {
    const key = `${guild.id}:${member.id}`;
    const now = Date.now();
    const list = (spamMsgs.get(key) || []).filter((m) => now - m.t < L.spam.seconds * 1000);
    list.push({ t: now, id: message.id, ch: message.channel });
    spamMsgs.set(key, list);
    if (list.length > L.spam.messages) {
      spamMsgs.delete(key);
      for (const m of list) m.ch.messages.delete(m.id).catch(() => {});
      await member.timeout(L.spamMuteMinutes * 60_000, 'Anti-spam').catch(() => {});
      warn(message, `mute ${L.spamMuteMinutes} minutes pour spam.`);
      ui.log(guild, 'Anti-spam', `${member} mute ${L.spamMuteMinutes} min dans ${message.channel}`, COLORS.warn);
      return true;
    }
  }

  const content = message.content;

  if (on(guild, 'antiInvite') && INVITE.test(content)) {
    del();
    warn(message, 'les invitations sont interdites ici.');
    ui.log(guild, 'Anti-invite', `Message de ${member} supprimé dans ${message.channel}`, COLORS.warn);
    return true;
  }

  if (on(guild, 'antiLink') && LINK.test(content)) {
    del();
    warn(message, 'les liens sont interdits ici.');
    return true;
  }

  if (on(guild, 'antiEveryone') && /@(everyone|here)/.test(content)) {
    del();
    warn(message, 'pas de @everyone ni de @here.');
    return true;
  }

  if (on(guild, 'antiMention') && message.mentions.users.size + message.mentions.roles.size >= L.mentions) {
    del();
    await member.timeout(L.spamMuteMinutes * 60_000, 'Anti-mention').catch(() => {});
    warn(message, 'trop de mentions dans un message.');
    ui.log(guild, 'Anti-mention', `${member} mute ${L.spamMuteMinutes} min pour mass mention`, COLORS.warn);
    return true;
  }

  return false;
}

/* ---------- serveur ---------- */

function register(client) {
  client.on(Events.GuildMemberUpdate, async (oldM, newM) => {
    const guild = newM.guild;
    if (!on(guild, 'antiRole') || oldM.partial) return;
    const added = newM.roles.cache.filter((r) => !oldM.roles.cache.has(r.id));
    if (!added.size) return;

    const by = await executor(guild, AuditLogEvent.MemberRoleUpdate, newM.id);
    if (!by || store.isTrusted(guild, by)) return;

    const dangerous = added.filter((r) => (r.permissions.bitfield & DANGEROUS) !== 0n);
    if (dangerous.size) {
      await newM.roles.remove(added, 'Protect rôles').catch(() => {});
      return punish(guild, by, `Rôle avec permissions de staff donné à ${newM.user.username}`);
    }

    // Staff avec une limite de rank : les rôles donnés à la main comptent aussi
    const staff = await guild.members.fetch(by).catch(() => null);
    if (staff && rank.hasLimitRole(staff)) {
      for (const r of added.values()) if (await rank.track(guild, staff, newM.id, r.id)) break;
      return;
    }

    if (rate(`role:${guild.id}:${by}`, L.roleAdds.count, L.roleAdds.seconds)) {
      await newM.roles.remove(added, 'Protect rôles').catch(() => {});
      punish(guild, by, 'Trop de rôles ajoutés d\'un coup');
    }
  });

  client.on(Events.GuildRoleCreate, async (role) => {
    if (!on(role.guild, 'antiRoleCreate') || role.managed) return;
    const by = await executor(role.guild, AuditLogEvent.RoleCreate, role.id);
    if (!by || store.isTrusted(role.guild, by)) return;
    await role.delete('Anti création de rôle').catch(() => {});
    punish(role.guild, by, `Création du rôle ${role.name}`);
  });

  client.on(Events.GuildRoleDelete, async (role) => {
    if (role.managed) return;
    const by = await executor(role.guild, AuditLogEvent.RoleDelete, role.id);
    if (!by || store.isTrusted(role.guild, by)) return;
    const lim = await limits.check(role.guild, by, 'roleDel');
    if (lim === 'ok') return; // dans sa limite
    if (lim === 'none') {
      if (!on(role.guild, 'antiRoleDelete')) return;
      punish(role.guild, by, `Suppression du rôle ${role.name}`);
    }
    await role.guild.roles
      .create({
        name: role.name,
        color: role.color,
        hoist: role.hoist,
        mentionable: role.mentionable,
        permissions: role.permissions,
        position: role.position,
        reason: 'Anti suppression de rôle'
      })
      .catch(() => {});
  });

  client.on(Events.ChannelCreate, async (channel) => {
    if (!channel.guild) return;
    const by = await executor(channel.guild, AuditLogEvent.ChannelCreate, channel.id);
    if (!by || store.isTrusted(channel.guild, by)) return;
    const lim = await limits.check(channel.guild, by, 'chCreate');
    if (lim === 'ok') return;
    if (lim === 'none' && !on(channel.guild, 'antiChannelCreate')) return;
    await channel.delete('Anti création de salon').catch(() => {});
    if (lim === 'none') punish(channel.guild, by, `Création du salon ${channel.name}`);
  });

  client.on(Events.ChannelDelete, async (channel) => {
    if (!channel.guild) return;
    const by = await executor(channel.guild, AuditLogEvent.ChannelDelete, channel.id);
    if (!by || store.isTrusted(channel.guild, by)) return;
    const lim = await limits.check(channel.guild, by, 'chDel');
    if (lim === 'ok') return; // dans sa limite
    if (lim === 'none') {
      if (!on(channel.guild, 'antiChannelDelete')) return;
      punish(channel.guild, by, `Suppression du salon ${channel.name}`);
    }
    const copy = await channel.clone({ reason: 'Anti suppression de salon' }).catch(() => null);
    if (copy) await copy.setPosition(channel.rawPosition).catch(() => {});
  });

  client.on(Events.GuildBanAdd, async (ban) => {
    const guild = ban.guild;
    const by = await executor(guild, AuditLogEvent.MemberBanAdd, ban.user.id);
    if (!by || store.isTrusted(guild, by)) return;
    const lim = await limits.check(guild, by, 'ban');
    if (lim === 'ok') return;
    if (lim === 'derank') return guild.members.unban(ban.user.id, 'Limite de bans dépassée').catch(() => {});
    if (!on(guild, 'antiBan')) return;
    if (rate(`ban:${guild.id}:${by}`, L.bans.count, L.bans.seconds)) {
      await guild.members.unban(ban.user.id, 'Anti mass-ban').catch(() => {});
      punish(guild, by, 'Mass ban');
    }
  });

  // Kicks faits à la main (clic droit) : comptés dans les limites
  client.on(Events.GuildMemberRemove, async (member) => {
    const logs = await member.guild.fetchAuditLogs({ type: AuditLogEvent.MemberKick, limit: 3 }).catch(() => null);
    const entry = logs?.entries.find((e) => e.targetId === member.id && Date.now() - e.createdTimestamp < 10_000);
    if (!entry || store.isTrusted(member.guild, entry.executorId)) return;
    await limits.check(member.guild, entry.executorId, 'kick');
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    if (!member.user.bot || !on(member.guild, 'antiBot')) return;
    const by = await executor(member.guild, AuditLogEvent.BotAdd, member.id);
    if (!by || store.isTrusted(member.guild, by)) return;
    await member.kick('Anti-bot').catch(() => {});
    punish(member.guild, by, `Ajout du bot ${member.user.username}`);
  });

  client.on(Events.WebhooksUpdate, async (channel) => {
    if (!on(channel.guild, 'antiWebhook')) return;
    const by = await executor(channel.guild, AuditLogEvent.WebhookCreate);
    if (!by || store.isTrusted(channel.guild, by)) return;
    const hooks = await channel.fetchWebhooks().catch(() => null);
    if (hooks) for (const h of hooks.values()) if (h.owner?.id === by) await h.delete('Anti-webhook').catch(() => {});
    punish(channel.guild, by, `Webhook créé dans #${channel.name}`);
  });

  client.on(Events.GuildUpdate, async (oldG, newG) => {
    if (!on(newG, 'antiUpdate')) return;
    if (oldG.name === newG.name && oldG.icon === newG.icon) return;
    const by = await executor(newG, AuditLogEvent.GuildUpdate);
    if (!by || store.isTrusted(newG, by)) return;
    await newG
      .edit({ name: oldG.name, icon: oldG.iconURL({ extension: 'png', size: 1024 }), reason: 'Anti modif serveur' })
      .catch(() => {});
    punish(newG, by, 'Modification du serveur');
  });
}

module.exports = { onMessage, register };
