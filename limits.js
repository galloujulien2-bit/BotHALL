// Limites par rôle : un staff peut faire X actions par heure, au-delà il est derank
const { PermissionFlagsBits } = require('discord.js');
const store = require('./store');
const ui = require('./ui');
const perms = require('./perms');

const P = PermissionFlagsBits;
const WINDOW = 60 * 60 * 1000;
const ACTIONS = {
  chDel: 'Salons supprimés',
  chCreate: 'Salons créés',
  roleDel: 'Rôles supprimés',
  ban: 'Bans',
  kick: 'Kicks'
};
const DANGEROUS = P.Administrator | P.ManageGuild | P.ManageRoles | P.ManageChannels | P.ManageWebhooks | P.BanMembers | P.KickMembers | P.MentionEveryone;

function cfg(guildId) {
  const g = store.guild(guildId);
  g.staffLimits ??= { roles: {}, edit: null };
  g.staffLimits.roles ??= {};
  return g.staffLimits;
}

const hits = new Map();

// Limite d'un membre pour une action : la plus haute parmi ses rôles limités (null = pas de rôle limité)
function limitOf(member, action) {
  const c = cfg(member.guild.id);
  const vals = member.roles.cache.map((r) => c.roles[r.id]).filter(Boolean).map((l) => l[action] ?? 0);
  return vals.length ? Math.max(...vals) : null;
}

async function derank(guild, member, reason) {
  const g = store.guild(guild.id);
  const c = cfg(guild.id);
  const staffRoles = new Set([...Object.keys(c.roles), ...Object.values(g.perms ?? {}).flat()]);
  const remove = member.roles.cache.filter(
    (r) => !r.managed && r.id !== guild.id && r.editable && (staffRoles.has(r.id) || (r.permissions.bitfield & DANGEROUS) !== 0n)
  );
  await member.roles.remove(remove, `Derank : ${reason}`).catch(() => {});
  ui.log(guild, 'Derank automatique', `${member} a dépassé sa limite : **${reason}**.\nRôles retirés : ${remove.map((r) => r.name).join(', ') || 'aucun'}`, ui.COLORS.error);
}

// 'none' = pas de rôle limité (les protections normales s'appliquent)
// 'ok'   = autorisé (sous la limite)
// 'derank' = limite dépassée, le membre vient d'être derank
async function check(guild, userId, action) {
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member || perms.isBoss(member)) return 'none';
  const max = limitOf(member, action);
  if (max === null) return 'none';
  const key = `${guild.id}:${userId}:${action}`;
  const list = (hits.get(key) || []).filter((t) => Date.now() - t < WINDOW);
  list.push(Date.now());
  hits.set(key, list);
  if (list.length <= max) return 'ok';
  hits.delete(key);
  await derank(guild, member, `${ACTIONS[action]} : ${list.length} en moins d'une heure (max ${max})`);
  return 'derank';
}

module.exports = { ACTIONS, cfg, check };
