const { Events, ActivityType } = require('discord.js');
const store = require('./store');
const ui = require('./ui');

// Texte du statut perso d'un membre (nécessite l'intent Presence)
function customStatus(member) {
  const act = member.presence?.activities?.find((a) => a.type === ActivityType.Custom);
  return act?.state ?? '';
}

const hasStatus = (member, text) =>
  Boolean(text) && customStatus(member).toLowerCase().includes(text.toLowerCase());

async function check(member) {
  if (!member || member.user.bot) return;
  const s = store.guild(member.guild.id).statusRole;
  if (!s.enabled || !s.role || !s.text) return;
  const role = member.guild.roles.cache.get(s.role);
  if (!role?.editable) return;

  const ok = hasStatus(member, s.text);
  const has = member.roles.cache.has(role.id);
  if (ok && !has) {
    await member.roles.add(role, `Statut « ${s.text} »`).catch(() => {});
    ui.log(member.guild, 'Rôle statut', `${member} a « ${s.text} » dans son statut et reçoit ${role}.`, ui.COLORS.success);
  } else if (!ok && has) {
    await member.roles.remove(role, `Statut « ${s.text} » retiré`).catch(() => {});
    ui.log(member.guild, 'Rôle statut', `${member} n'a plus « ${s.text} » dans son statut, ${role} retiré.`, ui.COLORS.warn);
  }
}

async function checkAll(guild) {
  for (const m of guild.members.cache.values()) await check(m);
}

function register(client) {
  client.on(Events.PresenceUpdate, (oldP, newP) => {
    if (newP?.member) check(newP.member);
  });
  setInterval(() => {
    for (const g of client.guilds.cache.values()) checkAll(g);
  }, 15 * 60 * 1000);
}

module.exports = { register, check, checkAll, hasStatus, customStatus };
