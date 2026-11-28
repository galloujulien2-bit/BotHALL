const { PermissionFlagsBits } = require('discord.js');
const store = require('./store');
const ui = require('./ui');
const perms = require('./perms');

const { COLORS } = ui;
const P = PermissionFlagsBits;
const WINDOW = 60 * 60 * 1000; // les limites comptent sur 1 heure

const DANGEROUS =
  P.Administrator | P.ManageGuild | P.ManageRoles | P.ManageChannels | P.ManageWebhooks | P.BanMembers | P.KickMembers | P.MentionEveryone;

const isDangerous = (role) => (role.permissions.bitfield & DANGEROUS) !== 0n;

const given = new Map();
const key = (guildId, userId) => `${guildId}:${userId}`;

function history(guildId, userId) {
  const list = (given.get(key(guildId, userId)) || []).filter((e) => Date.now() - e.t < WINDOW);
  given.set(key(guildId, userId), list);
  return list;
}

// Limite d'un staff = la plus grande limite parmi ses rôles, sinon la limite par défaut
function limitOf(member) {
  const r = store.guild(member.guild.id).rank;
  const values = member.roles.cache.map((role) => r.limits[role.id]).filter((v) => typeof v === 'number');
  return values.length ? Math.max(...values) : r.default;
}

const hasLimitRole = (member) => {
  const r = store.guild(member.guild.id).rank;
  return member.roles.cache.some((role) => typeof r.limits[role.id] === 'number');
};

// Limite dépassée : on annule les rangs donnés et on retire les rôles staff
async function sanction(guild, staffId, list) {
  const g = store.guild(guild.id);
  for (const e of list) {
    const m = await guild.members.fetch(e.target).catch(() => null);
    await m?.roles.remove(e.role, 'Rank : limite dépassée').catch(() => {});
  }
  given.delete(key(guild.id, staffId));

  const staff = await guild.members.fetch(staffId).catch(() => null);
  if (staff) {
    const staffRoles = new Set([...Object.keys(g.rank.limits), ...Object.values(g.perms).flat()]);
    const remove = staff.roles.cache.filter(
      (r) => !r.managed && r.id !== guild.id && (staffRoles.has(r.id) || isDangerous(r))
    );
    await staff.roles.remove(remove, 'Rank : limite dépassée').catch(() => {});
  }
  ui.log(
    guild,
    'Limite de rank dépassée',
    `<@${staffId}> a donné **${list.length}** rôles en moins d'une heure.\nLes rôles donnés ont été retirés et ses rôles staff aussi.`,
    COLORS.error
  );
}

// Enregistre un rang donné. Renvoie true si la limite est dépassée (sanction appliquée).
async function track(guild, staff, targetId, roleId) {
  if (perms.isBoss(staff)) return false;
  const list = history(guild.id, staff.id);
  list.push({ t: Date.now(), target: targetId, role: roleId });
  if (list.length > limitOf(staff)) {
    await sanction(guild, staff.id, list);
    return true;
  }
  return false;
}

/* ---------- commandes ---------- */

const fail = (message, body) => ui.temp(message.channel, ui.msg(message.guild.id, 'Erreur', body, COLORS.error), 6000);

async function parse(message, args) {
  const guild = message.guild;
  let role = message.mentions.roles.first() ?? null;
  let member = message.mentions.members.first() ?? null;
  for (const a of args) {
    const id = a.replace(/\D/g, '');
    if (!id) continue;
    if (!role && guild.roles.cache.has(id)) role = guild.roles.cache.get(id);
    else if (!member && !guild.roles.cache.has(id)) member = await guild.members.fetch(id).catch(() => null);
  }
  return { role, member };
}

function roleError(author, role) {
  const boss = perms.isBoss(author);
  if (role.id === role.guild.id || role.managed) return 'Ce rôle ne peut pas être donné.';
  if (!role.editable) return 'Ce rôle est au-dessus du rôle du bot.';
  if (!boss && role.position >= author.roles.highest.position) return 'Ce rôle est égal ou au-dessus de ton rôle.';
  if (!boss && isDangerous(role)) return 'Ce rôle a des permissions de staff, seuls les owners peuvent le donner.';
  return null;
}

async function rank(message, args) {
  if (!perms.can(message.member, 'rank')) return fail(message, 'Tu n\'as pas la permission de rank.');
  const { role, member } = await parse(message, args);
  if (!role || !member) return fail(message, 'Utilisation : `!rank @rôle @membre` (ou leurs ID)');
  const err = roleError(message.member, role);
  if (err) return fail(message, err);
  if (member.roles.cache.has(role.id)) return fail(message, `${member} a déjà ce rôle.`);

  try {
    await member.roles.add(role, `Rank par ${message.author.username}`);
  } catch {
    return fail(message, 'Impossible de donner ce rôle.');
  }

  if (await track(message.guild, message.member, member.id, role.id)) {
    return message.channel.send(
      ui.msg(message.guild.id, 'Limite dépassée', `${message.author}, tu as dépassé ta limite de **${limitOf(message.member)}** rôles par heure.\nLes rôles donnés ont été annulés et tes rôles staff retirés.`, COLORS.error)
    );
  }

  const used = perms.isBoss(message.member) ? null : history(message.guild.id, message.author.id).length;
  const info = used === null ? '' : `\n-# ${used} / ${limitOf(message.member)} rôles donnés cette heure`;
  message.channel.send(ui.msg(message.guild.id, 'Rank', `${member} a reçu ${role}.${info}`, COLORS.success));
  ui.log(message.guild, 'Rank', `${member} a reçu ${role}\n-# Par ${message.author}`, COLORS.main);
}

async function unrank(message, args) {
  if (!perms.can(message.member, 'rank')) return fail(message, 'Tu n\'as pas la permission de unrank.');
  const { role, member } = await parse(message, args);
  if (!role || !member) return fail(message, 'Utilisation : `!unrank @rôle @membre` (ou leurs ID)');
  const err = roleError(message.member, role);
  if (err) return fail(message, err);
  if (!member.roles.cache.has(role.id)) return fail(message, `${member} n'a pas ce rôle.`);
  await member.roles.remove(role, `Unrank par ${message.author.username}`).catch(() => {});
  message.channel.send(ui.msg(message.guild.id, 'Unrank', `${role} a été retiré à ${member}.`, COLORS.success));
  ui.log(message.guild, 'Unrank', `${role} retiré à ${member}\n-# Par ${message.author}`, COLORS.main);
}

module.exports = { rank, unrank, track, hasLimitRole, limitOf };
