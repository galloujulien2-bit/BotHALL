const { Events } = require('discord.js');
const store = require('./store');
const ui = require('./ui');

const rolesFor = (member) => {
  const a = store.guild(member.guild.id).autorole;
  return (member.user.bot ? a.bots : a.humans).filter((id) => member.guild.roles.cache.get(id)?.editable);
};

// Donne les rôles à tous ceux qui ne les ont pas encore (membres déjà sur le serveur)
const running = new Set();
async function backfill(guild) {
  const a = store.guild(guild.id).autorole;
  if (!a.enabled || running.has(guild.id)) return 0;
  running.add(guild.id);
  let given = 0;
  try {
    await guild.members.fetch().catch(() => {});
    for (const member of guild.members.cache.values()) {
      const missing = rolesFor(member).filter((id) => !member.roles.cache.has(id));
      if (!missing.length) continue;
      if (await member.roles.add(missing, 'Autorole').then(() => true).catch(() => false)) given++;
      await new Promise((r) => setTimeout(r, 300));
    }
  } finally {
    running.delete(guild.id);
  }
  if (given) ui.log(guild, 'Autorole', `Rôles donnés à **${given}** membre(s) qui ne les avaient pas.`, ui.COLORS.success);
  return given;
}

function register(client) {
  client.on(Events.GuildMemberAdd, async (member) => {
    if (!store.guild(member.guild.id).autorole.enabled) return;
    const ids = rolesFor(member);
    if (ids.length) await member.roles.add(ids, 'Autorole').catch(() => {});
  });
}

const isRunning = (guildId) => running.has(guildId);

module.exports = { register, backfill, isRunning };
