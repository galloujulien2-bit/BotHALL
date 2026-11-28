const ui = require('./ui');

// Nombre d'invitations = total des utilisations des liens créés par la personne
// (le bot a besoin de la permission « Gérer le serveur » pour lire les invitations)
const cache = new Map();
const TTL = 60_000;

async function table(guild) {
  const c = cache.get(guild.id);
  if (c && Date.now() - c.t < TTL) return c.map;
  const map = new Map();
  const invites = await guild.invites.fetch().catch(() => null);
  for (const inv of invites?.values() ?? []) {
    if (!inv.inviterId) continue;
    map.set(inv.inviterId, (map.get(inv.inviterId) || 0) + (inv.uses || 0));
  }
  cache.set(guild.id, { t: Date.now(), map });
  return map;
}

async function count(guild, userId) {
  return (await table(guild)).get(userId) || 0;
}

// !invites [@membre]
async function command(message) {
  const target = message.mentions.members.first() ?? message.member;
  const n = await count(message.guild, target.id);
  message.channel.send(ui.msg(message.guild.id, 'Invitations', `${target} a invité **${n}** personne${n > 1 ? 's' : ''}.`));
}

module.exports = { count, command };
