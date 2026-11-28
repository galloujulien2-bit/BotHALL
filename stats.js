const { Events, ChannelType, PermissionFlagsBits } = require('discord.js');
const store = require('./store');
const { emojify } = require('./format');

// Discord limite le renommage d'un salon à 2 fois par 10 minutes
const MIN_GAP = 5 * 60 * 1000;
const lastEdit = new Map();
const timers = new Map();

function values(guild) {
  const members = guild.memberCount;
  const bots = guild.members.cache.filter((m) => m.user.bot).size;
  return {
    members,
    humans: Math.max(0, members - bots),
    bots,
    boosts: guild.premiumSubscriptionCount ?? 0
  };
}

function render(guild, template) {
  const v = values(guild);
  const name = template
    .replaceAll('{members}', v.members)
    .replaceAll('{count}', v.members)
    .replaceAll('{humans}', v.humans)
    .replaceAll('{bots}', v.bots)
    .replaceAll('{boosts}', v.boosts);
  // Les noms de salon n'acceptent que les emojis classiques : on enlève :nom: non convertis
  return emojify(guild, name).replace(/<a?:\w+:\d+>/g, '').slice(0, 100);
}

async function updateNow(guild) {
  const s = store.guild(guild.id).stats;
  if (!s.enabled) return;
  for (const [id, template] of Object.entries(s.channels)) {
    const ch = guild.channels.cache.get(id);
    if (!ch) continue;
    const name = render(guild, template);
    if (ch.name !== name) await ch.setName(name, 'Stats').catch(() => {});
  }
  lastEdit.set(guild.id, Date.now());
}

// Met à jour tout de suite si possible, sinon dès que Discord le permet
function schedule(guild) {
  if (timers.has(guild.id)) return;
  const wait = Math.max(0, (lastEdit.get(guild.id) || 0) + MIN_GAP - Date.now());
  if (!wait) return updateNow(guild);
  timers.set(
    guild.id,
    setTimeout(() => {
      timers.delete(guild.id);
      updateNow(guild);
    }, wait)
  );
}

async function create(guild, template, parent = null) {
  const ch = await guild.channels.create({
    name: render(guild, template),
    type: ChannelType.GuildVoice,
    ...(parent ? { parent } : { position: 0 }),
    permissionOverwrites: [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.Connect] }],
    reason: 'Salon stats'
  });
  return ch;
}

/* ---------- commandes ---------- */

const {
  ContainerBuilder,
  SectionBuilder,
  ThumbnailBuilder,
  MessageFlags
} = require('discord.js');
const ui = require('./ui');
const { can } = require('./perms');

// !stat : fiche du serveur avec sa photo
async function statCommand(message) {
  const guild = message.guild;
  const v = values(guild);
  const lines = [
    `**Membres** · ${v.members}`,
    `**Boosts** · ${v.boosts}`,
    `**Salons** · ${guild.channels.cache.filter((c) => c.type !== ChannelType.GuildCategory).size}`
  ].join('\n');

  const head = ui.text(`### ${guild.name}`);
  const body = ui.text(lines);
  const c = new ContainerBuilder().setAccentColor(ui.COLORS.main);
  const icon = guild.iconURL({ size: 256 });
  if (icon) {
    c.addSectionComponents(new SectionBuilder().addTextDisplayComponents(head, body).setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)));
  } else {
    c.addTextDisplayComponents(head);
    c.addSeparatorComponents(ui.sep());
    c.addTextDisplayComponents(body);
  }
  ui.footer(c);
  message.channel.send({ components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
}

// !statmembres [ID catégorie] nom du salon  ->  "nom du salon : 153" mis à jour en direct
const KINDS = { statmembres: 'members', statbots: 'bots', statboosts: 'boosts' };

function statChannelCommand(kind) {
  return async (message, args) => {
    const fail = (t) => ui.temp(message.channel, ui.msg(message.guild.id, 'Erreur', t, ui.COLORS.error), 7000);
    if (!can(message.member, 'statsalon')) return fail('Tu n\'as pas la permission de créer des salons stats.');
    const guild = message.guild;

    let parent = null;
    const id = (args[0] || '').replace(/\D/g, '');
    if (id && guild.channels.cache.get(id)?.type === ChannelType.GuildCategory) {
      parent = id;
      args = args.slice(1);
    }
    const name = args.join(' ').trim();
    if (!name) {
      return fail(`Utilisation : \`!${Object.keys(KINDS).find((k) => KINDS[k] === kind)} [ID catégorie] nom du salon\`\nExemple : \`!statmembres 123456789 Membres\` donne « Membres : ${values(guild)[kind]} »`);
    }

    const template = `${name} : {${kind}}`;
    let ch;
    try {
      ch = await create(guild, template, parent);
    } catch {
      return fail('Impossible de créer le salon (permissions du bot ou ID de catégorie).');
    }
    const s = store.guild(guild.id).stats;
    s.channels[ch.id] = template;
    s.enabled = true;
    store.save();
    message.channel.send(
      ui.msg(guild.id, 'Salon stats créé', `${ch} se met à jour tout seul.\n-# Modifiable dans le !panel, page Salons stats`, ui.COLORS.success)
    );
  };
}

// Repère tout seul les salons du style « Membres : 153 » déjà créés
function detect(guild) {
  const s = store.guild(guild.id).stats;
  let found = false;
  for (const ch of guild.channels.cache.values()) {
    if (s.channels[ch.id] !== undefined || ch.type !== ChannelType.GuildVoice) continue;
    const m = ch.name.match(/^(.*\bmembres?\b.*?)(\d[\d\s.,]*)$/i);
    if (m) {
      s.channels[ch.id] = `${m[1]}{members}`;
      found = true;
    }
  }
  if (found) store.save();
}

function start(client) {
  for (const g of client.guilds.cache.values()) {
    detect(g);
    updateNow(g);
  }
  setInterval(() => {
    for (const g of client.guilds.cache.values()) schedule(g);
  }, 10 * 60 * 1000);
}

function register(client) {
  client.on(Events.GuildMemberAdd, (m) => schedule(m.guild));
  client.on(Events.GuildMemberRemove, (m) => schedule(m.guild));
  client.on(Events.GuildUpdate, (o, n) => {
    if (o.premiumSubscriptionCount !== n.premiumSubscriptionCount) schedule(n);
  });
  client.on(Events.ChannelDelete, (ch) => {
    const s = ch.guild && store.guild(ch.guild.id).stats;
    if (s?.channels[ch.id] !== undefined) {
      delete s.channels[ch.id];
      if (s.edit === ch.id) s.edit = null;
      store.save();
    }
  });
}

const statCommands = Object.fromEntries(Object.entries(KINDS).map(([cmd, kind]) => [cmd, statChannelCommand(kind)]));

module.exports = { register, start, detect, render, updateNow, schedule, create, values, statCommand, statCommands };
