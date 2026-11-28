// Fichier .env (en local) : TOKEN=... — sur Render, les variables se mettent dans le dashboard
try {
  for (const line of require('fs').readFileSync(require('path').join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch {
  // pas de .env
}
const { Client, GatewayIntentBits, Partials, Events, Options } = require('discord.js');
const config = require('./config.json');
const store = require('./src/store');
const ui = require('./src/ui');
const panel = require('./src/panel');
const protect = require('./src/protect');
const mod = require('./src/mod');
const tickets = require('./src/tickets');
const autorole = require('./src/autorole');
const welcome = require('./src/welcome');
const dm = require('./src/dm');
const presence = require('./src/presence');
const perms = require('./src/perms');
const rank = require('./src/rank');
const stats = require('./src/stats');
const giveaway = require('./src/giveaway');
const statusRole = require('./src/statusrole');
const invites = require('./src/invites');
const voice = require('./src/voice');
const backup = require('./src/backup');
const pass = require('./src/pass');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildWebhooks,
    GatewayIntentBits.GuildPresences,
    GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [Partials.GuildMember, Partials.Message, Partials.Reaction, Partials.Channel],
  // Limite ce que discord.js garde en mémoire (Render gratuit = 512 Mo)
  makeCache: Options.cacheWithLimits({
    ...Options.DefaultMakeCacheSettings,
    MessageManager: 50,
    ReactionManager: 0,
    GuildEmojiManager: 200,
    PresenceManager: 2000
  }),
  sweepers: {
    ...Options.DefaultSweeperSettings,
    messages: { interval: 600, lifetime: 1800 }
  }
});

const prefix = config.prefix || '!';

const PUBLIC = ['niveau', 'level'];
function isStaff(member) {
  if (!member) return false;
  if (perms.isBoss(member)) return true;
  const g = store.guild(member.guild.id);
  const staffRoles = new Set(Object.values(g.perms ?? {}).flat());
  return member.roles.cache.some((r) => staffRoles.has(r.id));
}

// !help : n'affiche que les commandes auxquelles la personne a accès
function help(message) {
  const p = prefix;
  const groups = {};
  if (perms.isBoss(message.member)) {
    groups.Owners = [`\`${p}panel\` · panel de configuration (protections, bienvenue, tickets, rôles...)`];
  }
  for (const [key, c] of Object.entries(perms.COMMANDS)) {
    if (!perms.can(message.member, key)) continue;
    groups[c.group] ??= [];
    for (const [usage, desc] of c.help) groups[c.group].push(`\`${p}${usage}\` · ${desc}`);
  }
  if (!isStaff(message.member)) {
    return message.channel.send(ui.msg(message.guild.id, 'Commandes', `\`${p}niveau\` · ton pass (niveau, XP, récompenses)`));
  }
  groups['Général'] = [`\`${p}niveau [@membre]\` · ton pass (niveau, XP, récompenses)`, `\`${p}classement\` · classement des niveaux`, `\`${p}stat\` · infos du serveur`, `\`${p}invites [@membre]\` · nombre d'invitations`, `\`${p}help\` · cette page`];
  const sections = Object.entries(groups).map(([name, lines]) => `**${name}**\n${lines.join('\n')}`);
  const body = sections.length
    ? sections.join('\n\n') + '\n-# Tu ne vois que les commandes auxquelles tu as accès'
    : `\`${p}help\` · cette page\n-# Tu n'as accès à aucune commande de staff`;
  message.channel.send(ui.msg(message.guild.id, 'Commandes', body));
}

const commands = {
  help,
  panel: (message) => {
    if (!store.isOwner(message.author.id)) return;
    message.channel.send(panel.build(message.guild, 0));
  },
  ticket: (message) => {
    if (!perms.can(message.member, 'ticket')) return;
    const payload = tickets.panelPayload(message.guild);
    if (!payload) return message.channel.send(ui.msg(message.guild.id, 'Tickets', 'Ajoute un type de ticket dans le !panel.', ui.COLORS.error));
    message.delete().catch(() => {});
    message.channel.send(payload);
  },
  dmall: dm.dmall,
  dm: dm.dm,
  clearmp: dm.clearMpCommand,
  cleardm: dm.clearMpCommand,
  msg: dm.msg,
  gstart: giveaway.gstart,
  gend: giveaway.gend,
  greroll: giveaway.greroll,
  stat: stats.statCommand,
  invites: invites.command,
  niveau: pass.levelCommand,
  level: pass.levelCommand,
  top: pass.topCommand,
  classement: pass.rankingCommand,
  xp: pass.xpCommand,
  setlvl: pass.setLevelCommand,
  resetlvl: pass.resetLevelCommand,
  pass: pass.passCommand,
  quete: pass.questCommand,
  quetes: pass.questCommand,
  stats: stats.statCommand,
  ...stats.statCommands,
  bienvenue: welcome.command,
  mute: mod.mute,
  unmute: mod.unmute,
  ban: mod.ban,
  unban: mod.unban,
  kick: mod.kick,
  clear: mod.clear,
  join: voice.joinCommand,
  leave: voice.leaveCommand,
  lock: mod.lock,
  unlock: mod.unlock,
  re: mod.renew,
  rank: rank.rank,
  unrank: rank.unrank
};

client.once(Events.ClientReady, async () => {
  console.log(`Connecté en tant que ${client.user.tag}`);
  await backup.restore(client); // Render : on récupère les données sauvegardées sur Discord
  backup.start();
  presence.apply(client);
  for (const guild of client.guilds.cache.values()) {
    await guild.members.fetch().catch(() => {});
  }
  stats.start(client);
  giveaway.start(client);
  for (const guild of client.guilds.cache.values()) autorole.backfill(guild);
  for (const guild of client.guilds.cache.values()) statusRole.checkAll(guild);
  mod.startTempbans(client);
});

client.on(Events.MessageCreate, async (message) => {
  if (!message.guild || message.author.bot) return;

  try {
    if (await protect.onMessage(message)) return;
  } catch (e) {
    console.error(e);
  }

  if (!message.content.startsWith(prefix)) return;
  const body = message.content.slice(prefix.length).trim();
  const args = body.split(/\s+/);
  const name = args.shift()?.toLowerCase();
  const raw = body.replace(/^\S+\s*/, '');
  const cmd = commands[name];
  if (!cmd) return;
  // Les membres sans rôle staff n'ont accès qu'à !niveau
  if (!PUBLIC.includes(name) && !isStaff(message.member)) return;

  try {
    await cmd(message, args, raw);
  } catch (e) {
    console.error(e);
  }
});

client.on(Events.InteractionCreate, async (i) => {
  if (!(i.isButton() || i.isAnySelectMenu() || i.isModalSubmit())) return;
  try {
    // boutons du pass : marchent aussi en MP
    if (i.customId.startsWith('q:')) return await pass.handle(i);
    if (!i.inGuild()) return;
    if (i.customId.startsWith('p:')) await panel.handle(i);
    else if (i.customId.startsWith('t:')) await tickets.handle(i);
    else if (i.customId.startsWith('g:')) await giveaway.handle(i);
  } catch (e) {
    console.error(e);
  }
});

protect.register(client);
tickets.register(client);
autorole.register(client);
welcome.register(client);
stats.register(client);
statusRole.register(client);
voice.register(client);
pass.register(client);

process.on('unhandledRejection', (e) => console.error('[erreur]', e));
process.on('uncaughtException', (e) => console.error('[erreur grave]', e));

// Mémoire : petit rapport toutes les 30 min dans les logs Render
setInterval(() => {
  const mb = Math.round(process.memoryUsage().rss / 1024 / 1024);
  console.log(`[mémoire] ${mb} Mo utilisés`);
}, 30 * 60 * 1000);

// Render (web service gratuit) : petit serveur web pour que l'hébergeur voie le bot en ligne
if (process.env.PORT) {
  require('http')
    .createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(client.isReady() ? `Bot en ligne : ${client.user.tag}` : 'Démarrage...');
    })
    .listen(process.env.PORT, () => console.log(`Serveur web sur le port ${process.env.PORT}`));

  // Render gratuit s'endort sans visite : le bot visite sa propre adresse toutes les 10 minutes
  const url = process.env.RENDER_EXTERNAL_URL;
  if (url) setInterval(() => fetch(url).catch(() => {}), 10 * 60 * 1000);
}

const TOKEN = process.env.TOKEN || config.token;
if (!TOKEN) {
  console.error('Aucun token : mets la variable TOKEN sur Render (ou le token dans config.json en local).');
  process.exit(1);
}
client.login(TOKEN);
