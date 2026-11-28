// Sauvegarde des données dans un salon Discord privé : sur Render (fichiers effacés à chaque
// redémarrage), le bot récupère tout seul ses réglages, l'XP, les quêtes... au démarrage.
const { ChannelType, PermissionFlagsBits, AttachmentBuilder } = require('discord.js');
const config = require('../config.json');
const store = require('./store');

const NAME = 'bot-backup';
const EVERY = 5 * 60 * 1000; // toutes les 5 minutes (seulement si quelque chose a changé)
let channel = null;
let lastSaved = -1;

async function findChannel(client) {
  if (config.backupChannel) {
    const ch = await client.channels.fetch(config.backupChannel).catch(() => null);
    if (ch?.isTextBased()) return ch;
  }
  for (const guild of client.guilds.cache.values()) {
    await guild.channels.fetch().catch(() => {});
    const found = guild.channels.cache.find((c) => c.name === NAME && c.type === ChannelType.GuildText);
    if (found) return found;
  }
  // pas encore de salon : on le crée, caché à tout le monde sauf au bot
  for (const guild of client.guilds.cache.values()) {
    const ch = await guild.channels
      .create({
        name: NAME,
        type: ChannelType.GuildText,
        topic: 'Sauvegarde automatique du bot (ne pas supprimer)',
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.AttachFiles, PermissionFlagsBits.ReadMessageHistory] }
        ],
        reason: 'Sauvegarde du bot'
      })
      .catch(() => null);
    if (ch) return ch;
  }
  return null;
}

// Au démarrage : si les données locales sont vides (Render), on reprend la dernière sauvegarde
async function restore(client) {
  channel = await findChannel(client);
  if (!channel) return console.warn('[backup] aucun salon de sauvegarde (permission « Gérer les salons » ?)');
  if (store.hadFile) return console.log('[backup] données locales trouvées, pas de restauration');
  const msgs = await channel.messages.fetch({ limit: 20 }).catch(() => null);
  const last = msgs?.find((m) => m.author.id === client.user.id && m.attachments.some((a) => a.name === 'data.json'));
  if (!last) return console.log('[backup] aucune sauvegarde, on part de zéro');
  try {
    const url = last.attachments.find((a) => a.name === 'data.json').url;
    const json = await (await fetch(url)).json();
    store.replace(json);
    lastSaved = store.version;
    console.log('[backup] données restaurées depuis Discord');
  } catch (e) {
    console.error('[backup] restauration impossible :', e.message);
  }
}

async function backup() {
  if (!channel || store.version === lastSaved) return;
  try {
    store.save();
    const file = new AttachmentBuilder(Buffer.from(JSON.stringify(store.data)), { name: 'data.json' });
    await channel.send({ content: `Sauvegarde <t:${Math.floor(Date.now() / 1000)}:f>`, files: [file] });
    lastSaved = store.version;
    // on garde seulement les 5 dernières sauvegardes
    const msgs = await channel.messages.fetch({ limit: 20 }).catch(() => null);
    const mine = [...(msgs?.filter((m) => m.author.id === channel.client.user.id).values() ?? [])];
    for (const m of mine.slice(5)) await m.delete().catch(() => {});
  } catch (e) {
    console.error('[backup] sauvegarde impossible :', e.message);
  }
}

function start() {
  setInterval(backup, EVERY);
  // sauvegarde juste avant que Render arrête le bot (redéploiement)
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, async () => {
      await backup().catch(() => {});
      process.exit(0);
    });
  }
}

module.exports = { restore, backup, start };
