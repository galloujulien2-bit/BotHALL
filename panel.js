const {
  ContainerBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  UserSelectMenuBuilder,
  RoleSelectMenuBuilder,
  ChannelSelectMenuBuilder,
  ChannelType,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle
} = require('discord.js');
const config = require('../config.json');
const store = require('./store');
const { COLORS, text, sep } = require('./ui');
const tickets = require('./tickets');
const welcome = require('./welcome');
const presence = require('./presence');
const dm = require('./dm');
const perms = require('./perms');
const stats = require('./stats');
const giveaway = require('./giveaway');
const statusRole = require('./statusrole');
const FOLDER = config.emojis?.folder || '';
const autorole = require('./autorole');
const voice = require('./voice');
const limits = require('./limits');
const pass = require('./pass');
const ui = require('./ui');

const L = config.limits;

const PROTECTS = {
  antiSpam: ['Anti-spam', `Si quelqu'un envoie trop de messages d'un coup, il est mute ${L.spamMuteMinutes} min`],
  antiInvite: ['Anti-pub', 'Supprime les liens d\'invitation vers d\'autres serveurs'],
  antiLink: ['Anti-lien', 'Supprime tous les liens'],
  antiMention: ['Anti-mention', `Supprime les messages avec ${L.mentions} mentions ou plus`],
  antiEveryone: ['Anti-everyone', 'Supprime les @everyone et @here'],
  antiRole: ['Protect rôles', 'Empêche de donner des rôles admin ou trop de rôles d\'un coup'],
  antiRoleCreate: ['Création rôle', 'Supprime les rôles créés par quelqu\'un de non autorisé'],
  antiRoleDelete: ['Suppression rôle', 'Recrée un rôle supprimé'],
  antiChannelCreate: ['Création salon', 'Supprime les salons créés par quelqu\'un de non autorisé'],
  antiChannelDelete: ['Suppression salon', 'Recrée un salon supprimé'],
  antiBan: ['Anti mass-ban', 'Bloque quelqu\'un qui ban plein de monde d\'un coup'],
  antiBot: ['Anti-bot', 'Expulse les bots ajoutés par quelqu\'un de non autorisé'],
  antiWebhook: ['Anti-webhook', 'Supprime les webhooks créés'],
  antiUpdate: ['Anti-modif serveur', 'Remet le nom et la photo du serveur si on les change']
};

const PUNISH = { derank: 'Retirer ses rôles', kick: 'Expulser', ban: 'Bannir' };

const PAGES = [
  { title: 'Accueil', type: 'home', info: 'Choisis une page avec le menu en bas ou les flèches.' },
  { title: 'Protection des messages', type: 'toggles', info: 'Clique pour activer ou désactiver. Vert = activé, gris = désactivé.', keys: ['antiSpam', 'antiInvite', 'antiLink', 'antiMention', 'antiEveryone'] },
  { title: 'Protection des rôles et salons', type: 'toggles', info: 'Clique pour activer ou désactiver. Vert = activé, gris = désactivé.', keys: ['antiRole', 'antiRoleCreate', 'antiRoleDelete', 'antiChannelCreate', 'antiChannelDelete'] },
  { title: 'Anti-raid', type: 'toggles', info: 'Clique pour activer ou désactiver. Vert = activé, gris = désactivé.', keys: ['antiBan', 'antiBot', 'antiWebhook', 'antiUpdate'] },
  { title: 'Réglages', type: 'settings', info: 'Ce qui arrive à un raideur, le style des messages du bot et le salon des logs.' },
  { title: 'Statut du bot', type: 'bot', info: 'Le statut, le fake stream, le nom et la photo du bot.' },
  { title: 'Rôles automatiques', type: 'autorole', info: 'Rôles donnés tout seuls quand quelqu\'un rejoint le serveur.' },
  { title: 'Pass de saison', type: 'levels', info: 'XP, LVL 1 à LVL MAX, rôles LVL, quêtes en MP et classement.' },
  { title: 'Quêtes', type: 'quests', info: 'Quêtes automatiques : chaque membre en lance une au hasard et la reçoit en MP.' },
  { title: 'Rôle statut', type: 'statusRole', info: 'Donne un rôle aux membres qui ont un texte dans leur statut (ex : /seoul).' },
  { title: 'Salons stats', type: 'stats', info: 'Des salons vocaux qui affichent le nombre de membres, mis à jour tout seuls.' },
  { title: 'Bienvenue', type: 'welcome', info: 'Le message envoyé quand quelqu\'un rejoint. Tu peux aussi faire !bienvenue ton message.' },
  { title: 'Message de boost', type: 'boost', info: 'Le message envoyé quand quelqu\'un boost le serveur.' },
  { title: 'Tickets', type: 'tickets', info: 'Choisis le salon, puis clique sur « Envoyer le panel ».' },
  { title: 'Giveaways', type: 'giveaway', info: 'Lance un giveaway, choisis les conditions, finis-le ou fais un reroll.' },
  { title: 'Annonces et DM all', type: 'send', info: 'Envoyer un message dans un salon ou en MP à tout le monde.' },
  { title: 'Owners', type: 'owners', info: 'Les owners ont accès à tout le bot.' },
  { title: 'Whitelist', type: 'whitelist', info: 'Les membres de la whitelist ne sont jamais bloqués par les protections.' },
  { title: 'Permissions', type: 'perms', info: 'Choisis une commande, puis les rôles qui ont le droit de l\'utiliser.' },
  { title: 'Limites staff', type: 'staffLimits', info: 'Ce qu\'un rôle staff peut faire par heure. S\'il dépasse, le bot le derank tout de suite.' },
  { title: 'Limites de rank', type: 'rank', info: 'Combien de rôles un staff peut donner par heure. S\'il dépasse, le bot annule tout et lui retire ses rôles staff.' }
];

const btn = (id, label, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);

const row = (...c) => new ActionRowBuilder().addComponents(...c);

const userName = (client, id) => client.users.cache.get(id)?.username ?? id;

function removeSelect(client, id, placeholder, ids) {
  const menu = new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder);
  if (!ids.length) {
    return menu.setDisabled(true).addOptions({ label: 'Personne', value: 'none' });
  }
  const list = ids.slice(0, 25);
  return menu
    .setMinValues(1)
    .setMaxValues(list.length)
    .addOptions(list.map((u) => ({ label: userName(client, u), value: u, description: u })));
}

const RENDER = {
  toggles(guild, g, page, p) {
    const lines = p.keys.map((k) => {
      const [name, desc] = PROTECTS[k];
      return `**${name}** · ${g.protect[k] ? 'Activé' : 'Désactivé'}\n-# ${desc}`;
    });
    const buttons = p.keys.map((k) =>
      btn(`p:t:${k}:${page}`, PROTECTS[k][0], g.protect[k] ? ButtonStyle.Success : ButtonStyle.Secondary)
    );
    return {
      body: lines.join('\n'),
      rows: [
        row(...buttons),
        row(btn(`p:all:on:${page}`, 'Tout activer'), btn(`p:all:off:${page}`, 'Tout désactiver'))
      ]
    };
  },

  settings(guild, g, page) {
    const body = [
      `**Si quelqu'un déclenche une protection** · ${PUNISH[g.punish]}`,
      `**Style des messages du bot** · ${g.embed ? 'Embed' : 'Texte simple'}`,
      `**Salon des logs** · ${g.logs ? `<#${g.logs}>` : 'Aucun'}`,
      '-# Les logs montrent tout ce que le bot fait (sanctions, tickets, mutes...)'
    ].join('\n');
    const logs = new ChannelSelectMenuBuilder()
      .setCustomId(`p:logs:${page}`)
      .setPlaceholder('Choisir le salon des logs')
      .setChannelTypes(ChannelType.GuildText)
      .setMinValues(0)
      .setMaxValues(1);
    if (g.logs) logs.setDefaultChannels(g.logs);
    return {
      body,
      rows: [
        row(
          btn(`p:punish:${page}`, `Sanction : ${PUNISH[g.punish]}`, ButtonStyle.Primary),
          btn(`p:embed:${page}`, `Style : ${g.embed ? 'Embed' : 'Texte'}`, ButtonStyle.Primary)
        ),
        row(logs)
      ]
    };
  },

  owners(guild, g, page) {
    const added = store.data.owners;
    const body = [
      '**Owners de base** (config.json)',
      config.owners.map((id) => `<@${id}>`).join(', ') || 'Aucun',
      '',
      '**Owners ajoutés**',
      added.map((id) => `<@${id}>`).join(', ') || 'Aucun',
      '-# Tous les owners ont les mêmes droits sur le bot'
    ].join('\n');
    return {
      body,
      rows: [
        row(new UserSelectMenuBuilder().setCustomId(`p:addowner:${page}`).setPlaceholder('Ajouter des owners').setMaxValues(10)),
        row(removeSelect(guild.client, `p:delowner:${page}`, 'Retirer des owners', added))
      ]
    };
  },

  whitelist(guild, g, page) {
    const body = [
      '**Membres whitelist**',
      g.whitelist.map((id) => `<@${id}>`).join(', ') || 'Aucun',
      '-# Ignorés par toutes les protections'
    ].join('\n');
    return {
      body,
      rows: [
        row(new UserSelectMenuBuilder().setCustomId(`p:addwl:${page}`).setPlaceholder('Ajouter à la whitelist').setMaxValues(10)),
        row(removeSelect(guild.client, `p:delwl:${page}`, 'Retirer de la whitelist', g.whitelist))
      ]
    };
  },

  home(guild, g) {
    const on = Object.values(g.protect).filter(Boolean).length;
    const lines = PAGES.slice(1).map((pg, idx) => `**${idx + 1}.** ${pg.title}`);
    return {
      body: [
        `Protections activées : **${on} / ${Object.keys(g.protect).length}**`,
        '',
        ...lines
      ].join('\n'),
      rows: []
    };
  },

  bot(guild, g, page) {
    const b = presence.settings();
    const body = [
      `**Nom** · ${guild.client.user.username}`,
      `**Statut** · ${presence.STATUS[b.status]}`,
      `**Fake stream** · ${b.stream ? 'Activé (statut violet « en live »)' : 'Désactivé'}`,
      `**Texte** · ${b.text || 'Aucun'}`,
      `**Vocal** · ${voice.voiceCfg(guild.id).channel ? `<#${voice.voiceCfg(guild.id).channel}> (il y reste)` : 'aucun'}`,
      '-# Discord limite le changement de nom à 2 fois par heure'
    ].join('\n');
    const vc = new ChannelSelectMenuBuilder()
      .setCustomId(`p:vjoin:${page}`)
      .setPlaceholder('Faire rejoindre un vocal au bot')
      .setChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
      .setMinValues(0)
      .setMaxValues(1);
    if (voice.voiceCfg(guild.id).channel) vc.setDefaultChannels(voice.voiceCfg(guild.id).channel);
    const status = new StringSelectMenuBuilder()
      .setCustomId(`p:bstat:${page}`)
      .addOptions(Object.entries(presence.STATUS).map(([v, label]) => ({ label, value: v, default: v === b.status })));
    return {
      body,
      rows: [
        row(status),
        row(
          btn(`p:bstream:${page}`, b.stream ? 'Fake stream : ON' : 'Fake stream : OFF', b.stream ? ButtonStyle.Success : ButtonStyle.Secondary),
          btn(`p:btext:${page}`, 'Changer le texte', ButtonStyle.Primary)
        ),
        row(btn(`p:bname:${page}`, 'Changer le nom'), btn(`p:bav:${page}`, 'Changer la photo'), btn(`p:vleave:${page}`, 'Quitter le vocal', ButtonStyle.Danger).setDisabled(!voice.voiceCfg(guild.id).channel)),
        row(vc)
      ]
    };
  },

  send(guild, g, page) {
    const s = g.send;
    const body = [
      `**Salon** · ${s.channel ? `<#${s.channel}>` : 'Aucun'}`,
      `**Style des messages et MP** · ${s.embed ? 'Embed' : 'Texte'}`,
      `**Mention dans les MP** · ${s.ping ? 'Oui' : 'Non'}`,
      `**Nom du serveur en haut des MP** · ${s.showName ? 'Oui' : 'Non'}`,
      `**Vitesse du DM all** · ${(dm.SPEEDS[s.speed] ?? dm.SPEEDS.normal).label} (${(dm.SPEEDS[s.speed] ?? dm.SPEEDS.normal).workers} MP en même temps)`,
      `**DM all** · ${dm.isRunning(guild.id) ? 'En cours' : 'Aucun en cours'}`,
      '-# Variables : {user} {username} {server} {count} · Emojis du serveur : :nom:'
    ].join('\n');
    const ch = new ChannelSelectMenuBuilder()
      .setCustomId(`p:sch:${page}`)
      .setPlaceholder('Salon où envoyer le message')
      .setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
      .setMinValues(0)
      .setMaxValues(1);
    if (s.channel) ch.setDefaultChannels(s.channel);
    return {
      body,
      rows: [
        row(ch),
        row(
          btn(`p:smsg:${page}`, 'Écrire un message', ButtonStyle.Primary),
          btn(`p:sstyle:${page}`, s.embed ? 'Style : Embed' : 'Style : Texte'),
          btn(`p:sspeed:${page}`, `Vitesse : ${(dm.SPEEDS[s.speed] ?? dm.SPEEDS.normal).label}`, s.speed === 'max' ? ButtonStyle.Danger : ButtonStyle.Secondary)
        ),
        row(
          btn(`p:dall:${page}`, 'Lancer un DM all', ButtonStyle.Primary),
          btn(`p:dping:${page}`, s.ping ? 'Mention MP : ON' : 'Mention MP : OFF', s.ping ? ButtonStyle.Success : ButtonStyle.Secondary),
          btn(`p:dname:${page}`, s.showName ? 'Nom serveur : ON' : 'Nom serveur : OFF', s.showName ? ButtonStyle.Success : ButtonStyle.Secondary),
          btn(`p:dstop:${page}`, 'Arrêter le DM all', ButtonStyle.Danger).setDisabled(!dm.isRunning(guild.id))
        ),
        row(btn(`p:dclear:${page}`, 'Effacer tous les MP du bot', ButtonStyle.Danger).setDisabled(dm.isClearing(guild.id)))
      ]
    };
  },

  autorole(guild, g, page) {
    const a = g.autorole;
    const list = (ids) => ids.map((id) => `<@&${id}>`).join(', ') || 'Aucun';
    const body = [
      `**Statut** · ${a.enabled ? 'Activé' : 'Désactivé'}`,
      `**Rôles membres** · ${list(a.humans)}`,
      `**Rôles bots** · ${list(a.bots)}`,
      autorole.isRunning(guild.id) ? '**En cours** · le bot donne les rôles aux membres actuels...' : '',
      '-# Donnés à l\'arrivée, et aussi à tous les membres actuels qui ne les ont pas.'
    ].join('\n');
    const select = (id, ph, max, ids) => {
      const m = new RoleSelectMenuBuilder().setCustomId(`${id}:${page}`).setPlaceholder(ph).setMinValues(0).setMaxValues(max);
      if (ids.length) m.setDefaultRoles(...ids);
      return row(m);
    };
    return {
      body,
      rows: [
        row(
          btn(`p:arole:${page}`, a.enabled ? 'Autorole : ON' : 'Autorole : OFF', a.enabled ? ButtonStyle.Success : ButtonStyle.Secondary),
          btn(`p:arall:${page}`, 'Donner à tout le monde maintenant', ButtonStyle.Primary).setDisabled(!a.enabled)
        ),
        select('p:arh', 'Rôles pour les membres', 5, a.humans),
        select('p:arb', 'Rôles pour les bots', 3, a.bots)
      ]
    };
  },

  welcome(guild, g, page) {
    const w = g.welcome;
    const onOff = (v) => (v ? ButtonStyle.Success : ButtonStyle.Secondary);
    const body = [
      `**Statut** · ${w.enabled ? 'Activé' : 'Désactivé'}`,
      `**Salon** · ${w.channel ? `<#${w.channel}>` : 'Aucun'}`,
      `**Mention** · ${w.mention ? 'Oui' : 'Non'}  ·  **Aussi en MP** · ${w.dm ? 'Oui' : 'Non'}  ·  **Style** · ${w.embed ? 'Embed' : 'Texte'}`,
      `**Titre** · ${w.title}`,
      '**Message**',
      `>>> ${w.message.slice(0, 800)}`,
      '-# Variables : {user} {username} {server} {count} · Emojis du serveur : :nom: (animés compris)'
    ].join('\n');
    const ch = new ChannelSelectMenuBuilder()
      .setCustomId(`p:wch:${page}`)
      .setPlaceholder('Salon de bienvenue')
      .setChannelTypes(ChannelType.GuildText)
      .setMinValues(0)
      .setMaxValues(1);
    if (w.channel) ch.setDefaultChannels(w.channel);
    return {
      body,
      rows: [
        row(
          btn(`p:wtog:${page}`, w.enabled ? 'Bienvenue : ON' : 'Bienvenue : OFF', onOff(w.enabled)),
          btn(`p:wment:${page}`, w.mention ? 'Mention : ON' : 'Mention : OFF', onOff(w.mention)),
          btn(`p:wdm:${page}`, w.dm ? 'MP : ON' : 'MP : OFF', onOff(w.dm)),
          btn(`p:wstyle:${page}`, w.embed ? 'Style : Embed' : 'Style : Texte', ButtonStyle.Primary)
        ),
        row(btn(`p:wedit:${page}`, 'Modifier le message', ButtonStyle.Primary), btn(`p:wtest:${page}`, 'Tester')),
        row(ch)
      ]
    };
  },

  tickets(guild, g, page) {
    const t = g.ticket;
    const body = [
      `**Style** · ${t.mode === 'select' ? 'Menu déroulant' : 'Boutons'}`,
      `**Salon du panel** · ${t.channel ? `<#${t.channel}>` : 'Salon actuel'}`,
      `**Catégorie** · celle du salon du panel${t.category ? ` (sinon <#${t.category}>)` : ''}`,
      `**Rôle staff** · ${t.staff ? `<@&${t.staff}>` : 'Aucun'}`,
      `**Types** · ${t.types.join(', ') || 'Aucun'}`,
      `**Titre** · ${t.title}`,
      '-# Emojis acceptés dans les types, ex : Support :ticket:'
    ].join('\n');
    const cat = new ChannelSelectMenuBuilder()
      .setCustomId(`p:tcat:${page}`)
      .setPlaceholder('Catégorie des tickets')
      .setChannelTypes(ChannelType.GuildCategory)
      .setMinValues(0)
      .setMaxValues(1);
    if (t.category) cat.setDefaultChannels(t.category);
    const where = new ChannelSelectMenuBuilder()
      .setCustomId(`p:tch:${page}`)
      .setPlaceholder('Salon où envoyer le panel ticket')
      .setChannelTypes(ChannelType.GuildText)
      .setMinValues(0)
      .setMaxValues(1);
    if (t.channel) where.setDefaultChannels(t.channel);
    const staff = new RoleSelectMenuBuilder().setCustomId(`p:tstaff:${page}`).setPlaceholder('Rôle staff').setMinValues(0).setMaxValues(1);
    if (t.staff) staff.setDefaultRoles(t.staff);
    const del = new StringSelectMenuBuilder().setCustomId(`p:tdel:${page}`).setPlaceholder('Retirer des types');
    if (t.types.length) {
      del.setMaxValues(t.types.length).addOptions(t.types.map((n, idx) => ({ label: n, value: String(idx) })));
    } else {
      del.setDisabled(true).addOptions({ label: 'Aucun', value: 'none' });
    }
    return {
      body,
      rows: [
        row(
          btn(`p:tmode:${page}`, t.mode === 'select' ? 'Style : Menu' : 'Style : Boutons', ButtonStyle.Primary),
          btn(`p:tadd:${page}`, 'Ajouter un type'),
          btn(`p:ttext:${page}`, 'Modifier le texte'),
          btn(`p:tsend:${page}`, 'Envoyer le panel', ButtonStyle.Success)
        ),
        row(where),
        row(cat),
        row(staff),
        row(del)
      ]
    };
  },

  levels(guild, g, page) {
    const l = pass.cfg(guild.id);
    const top = pass
      .ranking(guild.id)
      .slice(0, 5)
      .map(([id, u], k) => `**${k + 1}.** <@${id}> · ${pass.levelOf(u.xp).level >= pass.MAX ? 'LVL MAX' : `LVL ${pass.levelOf(u.xp).level}`}`);
    const body = [
      `**Pass** · ${l.enabled ? 'Activé' : 'Désactivé'}  ·  **Salon du pass** · ${l.channel ? `<#${l.channel}>` : 'salon actuel'}`,
      '-# Aucune annonce de niveau : chacun voit son niveau avec le bouton « Mon pass ».',
      `**Rôles LVL** · ${pass.rolesCount(guild)} / ${pass.MILESTONES.length} créés`,
      `**Fond des images** · ${l.bg === 'random' ? 'Aléatoire' : `Fond ${l.bg}`}`,
      '',
      '**Top 5**',
      top.join('\n') || 'Personne n\'a encore d\'XP.',
      `**Classement auto** · ${pass.liveCfg(guild.id).enabled ? `toutes les minutes dans ${pass.liveCfg(guild.id).channel ? `<#${pass.liveCfg(guild.id).channel}>` : '(choisis un salon)'}` : 'désactivé'}`,
      '-# Les quêtes se lancent dans la page « Quêtes ».'
    ].join('\n');
    const bg = new StringSelectMenuBuilder()
      .setCustomId(`p:pvbg:${page}`)
      .addOptions(
        [{ label: 'Fond aléatoire', value: 'random' }, ...Array.from({ length: 5 }, (_, k) => ({ label: `Fond ${k + 1}`, value: String(k + 1) }))].map((o) => ({
          ...o,
          default: String(l.bg) === o.value
        }))
      );
    const ch = new ChannelSelectMenuBuilder()
      .setCustomId(`p:lvch:${page}`)
      .setPlaceholder('Salon du pass (panel, top, quêtes)')
      .setChannelTypes(ChannelType.GuildText)
      .setMinValues(0)
      .setMaxValues(1);
    if (l.channel) ch.setDefaultChannels(l.channel);
    const onOff = (v) => (v ? ButtonStyle.Success : ButtonStyle.Secondary);
    const live = pass.liveCfg(guild.id);
    const liveCh = new ChannelSelectMenuBuilder()
      .setCustomId(`p:livech:${page}`)
      .setPlaceholder('Salon du classement automatique')
      .setChannelTypes(ChannelType.GuildText)
      .setMinValues(0)
      .setMaxValues(1);
    if (live.channel) liveCh.setDefaultChannels(live.channel);
    return {
      body,
      rows: [
        row(
          btn(`p:lvtog:${page}`, l.enabled ? 'Pass : ON' : 'Pass : OFF', onOff(l.enabled)),
          btn(`p:pvroles:${page}`, 'Créer les rôles LVL', ButtonStyle.Primary),
          btn(`p:ppanel:${page}`, 'Envoyer le panel du pass', ButtonStyle.Primary),
          btn(`p:ptop:${page}`, 'Envoyer le top')
        ),
        row(bg),
        row(ch),
        row(
          btn(`p:livetog:${page}`, live.enabled ? 'Classement auto : ON' : 'Classement auto : OFF', onOff(live.enabled)),
          btn(`p:liveup:${page}`, 'Mettre à jour maintenant').setDisabled(!live.enabled || !live.channel)
        ),
        row(liveCh)
      ]
    };
  },

  quests(guild, g, page) {
    const qs = pass.cfg(guild.id).quests;
    const st = pass.questStats(guild.id);
    const body = [
      `**Quêtes** · ${qs.enabled ? 'Activées' : 'Désactivées'}`,
      `**Quêtes possibles** · ${st.pool} (tirées au hasard)`,
      `**En cours** · ${st.active} membre(s)  ·  **Réussies** · ${st.done}`,
      `**Salon du panel des quêtes** · ${qs.channel ? `<#${qs.channel}>` : 'salon actuel'}`,
      '',
      '-# Tout est automatique : chaque membre clique sur « Lancer ma quête » et en reçoit une en MP.',
      '-# Facile, moyen ou dur selon l\'effort. Durée selon la quête, 5 jours max, puis elle s\'annule.',
      '-# Types : messages, longs messages, réponses, réactions, images, vocal, caméra, stream, invitations, jours actifs.',
      '',
      '**Top quêtes réussies**',
      pass
        .questTop(guild.id)
        .map(([id, u], k) => `**${k + 1}.** <@${id}> · ${u.questsDone} quête${u.questsDone > 1 ? 's' : ''}`)
        .join('\n') || 'Personne pour l\'instant.',
      qs.view ? `\n**Membre choisi** · <@${qs.view}>\n${pass.memberSummary(guild.id, qs.view)}` : ''
    ].join('\n');
    const who = new UserSelectMenuBuilder().setCustomId(`p:qview:${page}`).setPlaceholder('Voir les quêtes d\'un membre').setMinValues(0).setMaxValues(1);
    if (qs.view) who.setDefaultUsers(qs.view);
    const ch = new ChannelSelectMenuBuilder()
      .setCustomId(`p:qch:${page}`)
      .setPlaceholder('Salon du panel des quêtes')
      .setChannelTypes(ChannelType.GuildText)
      .setMinValues(0)
      .setMaxValues(1);
    if (qs.channel) ch.setDefaultChannels(qs.channel);
    return {
      body,
      rows: [
        row(
          btn(`p:qtog:${page}`, qs.enabled ? 'Quêtes : ON' : 'Quêtes : OFF', qs.enabled ? ButtonStyle.Success : ButtonStyle.Secondary),
          btn(`p:qpanel:${page}`, 'Poser le panel des quêtes', ButtonStyle.Primary)
        ),
        row(
          btn(`p:qreset:${page}`, 'Reset les quêtes de tout le monde', ButtonStyle.Danger),
          btn(`p:xpreset:${page}`, 'Reset l\'XP de tout le monde', ButtonStyle.Danger)
        ),
        row(ch),
        row(who),
        row(
          btn(`p:mxp:${page}`, 'Donner / retirer de l\'XP', ButtonStyle.Primary).setDisabled(!qs.view),
          btn(`p:mlvl:${page}`, 'Mettre un niveau', ButtonStyle.Primary).setDisabled(!qs.view),
          btn(`p:mreset:${page}`, 'Remettre à 0', ButtonStyle.Danger).setDisabled(!qs.view)
        )
      ]
    };
  },

  statusRole(guild, g, page) {
    const s = g.statusRole;
    const count = s.role ? guild.roles.cache.get(s.role)?.members.size ?? 0 : 0;
    const body = [
      `**Statut** · ${s.enabled ? 'Activé' : 'Désactivé'}`,
      `**Texte à avoir dans son statut** · ${s.text || 'Aucun'}`,
      `**Rôle donné** · ${s.role ? `<@&${s.role}>` : 'Aucun'}`,
      `**Membres qui l'ont** · ${count}`,
      '-# Le rôle est retiré tout seul si la personne enlève le texte de son statut.',
      '-# Il faut activer « Presence Intent » sur le portail développeur Discord.'
    ].join('\n');
    const role = new RoleSelectMenuBuilder().setCustomId(`p:srrole:${page}`).setPlaceholder('Rôle à donner').setMinValues(0).setMaxValues(1);
    if (s.role) role.setDefaultRoles(s.role);
    return {
      body,
      rows: [
        row(
          btn(`p:srtog:${page}`, s.enabled ? 'Rôle statut : ON' : 'Rôle statut : OFF', s.enabled ? ButtonStyle.Success : ButtonStyle.Secondary),
          btn(`p:srtxt:${page}`, 'Changer le texte', ButtonStyle.Primary),
          btn(`p:srchk:${page}`, 'Vérifier tout le monde')
        ),
        row(role)
      ]
    };
  },

  boost(guild, g, page) {
    const b = g.boost;
    const body = [
      `**Statut** · ${b.enabled ? 'Activé' : 'Désactivé'}`,
      `**Salon** · ${b.channel ? `<#${b.channel}>` : 'Aucun'}`,
      `**Style** · ${b.embed ? 'Embed' : 'Texte'}`,
      `**Titre** · ${b.title}`,
      '**Message**',
      `>>> ${b.message.slice(0, 800)}`,
      '-# Variables : {user} {username} {server} {boosts} · Emojis du serveur : :nom:'
    ].join('\n');
    const ch = new ChannelSelectMenuBuilder().setCustomId(`p:bsch:${page}`).setPlaceholder('Salon du message de boost').setChannelTypes(ChannelType.GuildText).setMinValues(0).setMaxValues(1);
    if (b.channel) ch.setDefaultChannels(b.channel);
    return {
      body,
      rows: [
        row(
          btn(`p:bstog:${page}`, b.enabled ? 'Boost : ON' : 'Boost : OFF', b.enabled ? ButtonStyle.Success : ButtonStyle.Secondary),
          btn(`p:bsstyle:${page}`, b.embed ? 'Style : Embed' : 'Style : Texte', ButtonStyle.Primary),
          btn(`p:bsedit:${page}`, 'Modifier le message', ButtonStyle.Primary),
          btn(`p:bstest:${page}`, 'Tester')
        ),
        row(ch)
      ]
    };
  },

  giveaway(guild, g, page) {
    const gv = g.giveaway;
    const all = giveaway.list(guild.id);
    const running = all.filter(([, x]) => !x.ended);
    const sel = gv.edit && store.data.giveaways[gv.edit];
    const body = [
      `**Salon** · ${gv.channel ? `<#${gv.channel}>` : 'Salon actuel'}`,
      `**Vérifier les conditions** · ${gv.check ? 'Oui' : 'Non'}`,
      `**Rôle requis** · ${gv.role ? `<@&${gv.role}>` : 'Aucun'}`,
      `**Statut requis** · ${gv.status || 'Aucun'}`,
      `**Invitations requises** · ${gv.invites > 0 ? gv.invites : 'Aucune'}`,
      `**Bouton « Voir les conditions »** · ${gv.showCond ? 'Affiché' : 'Caché'}`,
      '-# Les conditions sont vérifiées pour participer et au tirage.',
      '',
      `**En cours** · ${running.length}`,
      sel ? `**Choisi** · ${sel.prize} (${sel.ended ? 'terminé' : 'en cours'})` : ''
    ].join('\n');
    const ch = new ChannelSelectMenuBuilder().setCustomId(`p:gch:${page}`).setPlaceholder('Salon des giveaways').setChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setMinValues(0).setMaxValues(1);
    if (gv.channel) ch.setDefaultChannels(gv.channel);
    const role = new RoleSelectMenuBuilder().setCustomId(`p:grole:${page}`).setPlaceholder('Rôle requis pour participer').setMinValues(0).setMaxValues(1);
    if (gv.role) role.setDefaultRoles(gv.role);
    const pick = new StringSelectMenuBuilder().setCustomId(`p:gsel:${page}`).setPlaceholder('Choisir un giveaway');
    if (all.length) {
      pick.addOptions(
        all.slice(0, 25).map(([id, x]) => ({
          label: x.prize.slice(0, 90),
          description: `${x.ended ? 'Terminé' : 'En cours'} · ${x.entries.length} participants`,
          value: id,
          default: id === gv.edit
        }))
      );
    } else {
      pick.setDisabled(true).addOptions({ label: 'Aucun giveaway', value: 'none' });
    }
    const launch = btn(`p:gnew:${page}`, 'Lancer un giveaway', ButtonStyle.Success);
    const e = giveaway.emojiObj(config.emojis?.giveaway);
    if (e) launch.setEmoji(e);
    return {
      body,
      rows: [
        row(
          launch,
          btn(`p:gcheck:${page}`, gv.check ? 'Conditions : ON' : 'Conditions : OFF', gv.check ? ButtonStyle.Success : ButtonStyle.Secondary),
          btn(`p:gstat:${page}`, 'Statut requis', ButtonStyle.Primary),
          btn(`p:ginv:${page}`, 'Invitations requises', ButtonStyle.Primary),
          btn(`p:gcbtn:${page}`, gv.showCond ? 'Bouton conditions : ON' : 'Bouton conditions : OFF', gv.showCond ? ButtonStyle.Success : ButtonStyle.Secondary)
        ),
        row(ch),
        row(role),
        row(pick),
        row(
          btn(`p:gend:${page}`, 'Finir maintenant', ButtonStyle.Danger).setDisabled(!sel || sel.ended),
          btn(`p:greroll:${page}`, 'Reroll').setDisabled(!sel || !sel.ended)
        )
      ]
    };
  },

  stats(guild, g, page) {
    const s = g.stats;
    const list = Object.entries(s.channels)
      .filter(([id]) => guild.channels.cache.has(id))
      .map(([id, t]) => `<#${id}> · \`${t}\``);
    const v = stats.values(guild);
    const body = [
      `**Statut** · ${s.enabled ? 'Activé' : 'Désactivé'}`,
      `**Maintenant** · ${v.members} membres · ${v.bots} bots · ${v.boosts} boosts`,
      '',
      list.join('\n') || 'Aucun salon stats. Clique sur « Créer un salon stats ».',
      s.edit ? `\n**Salon choisi** · <#${s.edit}>` : '',
      '-# Variables : {members} {bots} {boosts}',
      '-# Discord autorise 2 renommages par 10 min : le chiffre peut avoir quelques minutes de retard.'
    ].join('\n');
    const pick = new ChannelSelectMenuBuilder()
      .setCustomId(`p:stch:${page}`)
      .setPlaceholder('Choisir un salon existant à transformer en stats')
      .setChannelTypes(ChannelType.GuildVoice, ChannelType.GuildText, ChannelType.GuildCategory)
      .setMinValues(0)
      .setMaxValues(1);
    if (s.edit) pick.setDefaultChannels(s.edit);
    return {
      body,
      rows: [
        row(
          btn(`p:sttog:${page}`, s.enabled ? 'Stats : ON' : 'Stats : OFF', s.enabled ? ButtonStyle.Success : ButtonStyle.Secondary),
          btn(`p:stnew:${page}`, 'Créer un salon stats', ButtonStyle.Primary),
          btn(`p:stup:${page}`, 'Mettre à jour')
        ),
        row(pick),
        row(
          btn(`p:sttxt:${page}`, 'Changer le texte', ButtonStyle.Primary).setDisabled(!s.edit),
          btn(`p:stdel:${page}`, 'Ne plus utiliser ce salon', ButtonStyle.Danger).setDisabled(!s.edit)
        )
      ]
    };
  },

  staffLimits(guild, g, page) {
    const c = limits.cfg(guild.id);
    const fmt = (l) => Object.entries(limits.ACTIONS).map(([k, label]) => `${label} ${l[k] ?? 0}`).join(' · ');
    const lines = Object.entries(c.roles)
      .filter(([id]) => guild.roles.cache.has(id))
      .map(([id, l]) => `<@&${id}>\n-# ${fmt(l)}`);
    const body = [
      lines.join('\n') || 'Aucun rôle limité pour l\'instant.',
      c.edit ? `\n**Rôle choisi** · <@&${c.edit}>` : '',
      '-# Les nombres sont par heure. 0 = interdit. Au-delà : le bot retire ses rôles staff et annule l\'action.',
      '-# Compte aussi ce qui est fait à la main (clic droit). Les owners ne sont jamais limités.'
    ].join('\n');
    const pick = new RoleSelectMenuBuilder().setCustomId(`p:slrole:${page}`).setPlaceholder('1. Choisir un rôle staff').setMinValues(0).setMaxValues(1);
    if (c.edit) pick.setDefaultRoles(c.edit);
    return {
      body,
      rows: [
        row(pick),
        row(
          btn(`p:slset:${page}`, '2. Régler les limites', ButtonStyle.Primary).setDisabled(!c.edit),
          btn(`p:sldel:${page}`, 'Enlever les limites', ButtonStyle.Danger).setDisabled(!c.edit || !c.roles[c.edit])
        )
      ]
    };
  },

  rank(guild, g, page) {
    const r = g.rank;
    const lines = Object.entries(r.limits)
      .filter(([id]) => guild.roles.cache.has(id))
      .map(([id, max]) => `<@&${id}> · **${max}** rôles max par heure`);
    const body = [
      lines.join('\n') || 'Aucune limite par rôle pour l\'instant.',
      `**Limite par défaut** · ${r.default} rôles par heure`,
      '-# La limite par défaut sert pour les staff qui ont le droit de !rank sans rôle limité.',
      '-# Les rôles donnés à la main (clic droit) comptent aussi.',
      r.edit ? `\n**Rôle choisi** · <@&${r.edit}>${typeof r.limits[r.edit] === 'number' ? ` (${r.limits[r.edit]} max)` : ' (pas de limite)'}` : ''
    ].join('\n');
    const pick = new RoleSelectMenuBuilder().setCustomId(`p:rkrole:${page}`).setPlaceholder('1. Choisir un rôle staff').setMinValues(0).setMaxValues(1);
    if (r.edit) pick.setDefaultRoles(r.edit);
    return {
      body,
      rows: [
        row(pick),
        row(
          btn(`p:rklim:${page}`, '2. Mettre la limite', ButtonStyle.Primary).setDisabled(!r.edit),
          btn(`p:rkdel:${page}`, 'Enlever la limite', ButtonStyle.Danger).setDisabled(!r.edit || typeof r.limits[r.edit] !== 'number'),
          btn(`p:rkdef:${page}`, 'Limite par défaut')
        )
      ]
    };
  },

  perms(guild, g, page) {
    const cmds = perms.COMMANDS;
    const edit = cmds[g.permEdit] ? g.permEdit : 'ban';
    const body = Object.entries(cmds)
      .map(([k, c]) => {
        const roles = perms.rolesFor(g, k);
        return `**${c.label}** · ${roles.length ? roles.map((r) => `<@&${r}>`).join(', ') : 'Owners seulement'}`;
      })
      .concat('-# Choisis une commande puis les rôles qui y ont droit. Les owners ont tout.')
      .join('\n');
    const pick = new StringSelectMenuBuilder()
      .setCustomId(`p:pcmd:${page}`)
      .addOptions(Object.entries(cmds).map(([k, c]) => ({ label: c.label, value: k, default: k === edit })));
    const roles = new RoleSelectMenuBuilder()
      .setCustomId(`p:prole:${page}`)
      .setPlaceholder(`Rôles autorisés : ${cmds[edit].label}`)
      .setMinValues(0)
      .setMaxValues(10);
    const current = perms.rolesFor(g, edit);
    if (current.length) roles.setDefaultRoles(...current);
    return { body, rows: [row(pick), row(roles)] };
  }
};

function build(guild, page = 0) {
  page = Math.max(0, Math.min(PAGES.length - 1, page));
  const p = PAGES[page];
  const g = store.guild(guild.id);
  const { body, rows } = RENDER[p.type](guild, g, page, p);

  const c = new ContainerBuilder().setAccentColor(COLORS.main);
  c.addTextDisplayComponents(text(`### ${FOLDER ? `${FOLDER} ` : ''}${p.title}\n-# ${p.info}`));
  c.addSeparatorComponents(sep());
  c.addTextDisplayComponents(text(body));
  for (const r of rows) c.addActionRowComponents(r);
  c.addSeparatorComponents(sep());
  c.addActionRowComponents(
    row(
      new StringSelectMenuBuilder()
        .setCustomId('p:goto')
        .setPlaceholder('Aller à une page')
        .addOptions(
          PAGES.map((pg, idx) => {
            const o = { label: `${idx === 0 ? 'Accueil' : `${idx}. ${pg.title}`}`, value: String(idx), default: idx === page };
            const e = giveaway.emojiObj(FOLDER);
            return e ? { ...o, emoji: e } : o;
          })
        )
    )
  );
  c.addActionRowComponents(
    row(
      btn(`p:nav:${page - 1}`, '◀').setDisabled(page === 0),
      btn('p:info', `${page + 1} / ${PAGES.length}`).setDisabled(true),
      btn(`p:nav:${page + 1}`, '▶').setDisabled(page === PAGES.length - 1),
      btn('p:close', 'Fermer', ButtonStyle.Danger)
    )
  );
  ui.footer(c);

  return { components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

function input(id, label, style, max, value, required = true) {
  const t = new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setMaxLength(max).setRequired(required);
  if (value) t.setValue(value);
  return new ActionRowBuilder().addComponents(t);
}
const modal = (id, title, rows) => new ModalBuilder().setCustomId(id).setTitle(title).addComponents(...rows);

const addUnique = (arr, ids) => {
  for (const id of ids) if (!arr.includes(id)) arr.push(id);
};
const removeIds = (arr, ids) => arr.filter((id) => !ids.includes(id));

async function handle(i) {
  if (!store.isOwner(i.user.id)) {
    return i.reply({ content: 'Ce panel est réservé aux owners.', flags: MessageFlags.Ephemeral });
  }

  const parts = i.customId.split(':');
  const action = parts[1];

  if (action === 'close') {
    await i.deferUpdate().catch(() => {});
    return i.message.delete().catch(() => {});
  }

  const page = action === 'goto' ? Number(i.values[0]) : Number(parts[parts.length - 1]) || 0;
  const g = store.guild(i.guildId);
  const data = store.data;

  // Actions qui ouvrent un formulaire
  if (action === 'tadd') {
    return i.showModal(modal(`p:mtype:${page}`, 'Ajouter un type de ticket', [input('name', 'Nom du type', TextInputStyle.Short, 40)]));
  }
  if (action === 'ttext') {
    return i.showModal(
      modal(`p:mtext:${page}`, 'Texte du panel ticket', [
        input('title', 'Titre', TextInputStyle.Short, 100, g.ticket.title),
        input('desc', 'Description', TextInputStyle.Paragraph, 1500, g.ticket.description)
      ])
    );
  }
  if (action === 'wedit') {
    return i.showModal(
      modal(`p:mwel:${page}`, 'Message de bienvenue', [
        input('title', 'Titre', TextInputStyle.Short, 100, g.welcome.title),
        input('msg', 'Message ({user} {server} {count} :emoji:)', TextInputStyle.Paragraph, 2000, g.welcome.message)
      ])
    );
  }
  if (action === 'wtest') {
    if (!g.welcome.channel) return i.reply({ content: 'Choisis d\'abord un salon de bienvenue.', flags: MessageFlags.Ephemeral });
    await welcome.send(i.member);
    return i.reply({ content: `Message de test envoyé dans <#${g.welcome.channel}>.`, flags: MessageFlags.Ephemeral });
  }
  // Pass de saison
  if (action === 'pvroles') {
    await i.deferUpdate();
    await pass.createRoles(i.guild);
    return i.editReply(build(i.guild, page));
  }
  if (action === 'liveup' || action === 'livetog' || action === 'livech') {
    await i.deferUpdate();
    const live = pass.liveCfg(i.guildId);
    if (action === 'livetog') live.enabled = !live.enabled;
    if (action === 'livech') {
      live.channel = i.values[0] ?? null;
      live.message = null;
    }
    store.save();
    if (live.enabled && live.channel && action !== 'livech') {
      const ok = await pass.updateLive(i.guild, true);
      if (!ok) await i.followUp({ content: 'Impossible de poster le classement (images : lance « npm install », ou permissions du salon).', flags: MessageFlags.Ephemeral });
    }
    return i.editReply(build(i.guild, page));
  }
  if (action === 'ppanel' || action === 'ptop') {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const target = i.guild.channels.cache.get(pass.cfg(i.guildId).channel) ?? i.channel;
    let payload;
    if (action === 'ppanel') payload = await pass.panelPayload(i.guild);
    else {
      const img = await pass.topImage(i.guild, null, true).catch(() => null);
      payload = img ? { files: [{ attachment: img.buf, name: img.name }] } : null;
    }
    const ok = payload && (await target.send(payload).catch(() => null));
    return i.editReply({ content: ok ? `Envoyé dans ${target}.` : 'Envoi impossible (images : lance « npm install », ou permissions du salon).' });
  }
  if (action === 'qreset' || action === 'xpreset') {
    const what =
      action === 'qreset'
        ? 'Annuler **toutes les quêtes en cours** de tout le monde ? Chacun pourra en relancer une nouvelle.'
        : 'Remettre **l\'XP et les niveaux de tout le monde à zéro** ? Les rôles LVL seront retirés. Ça ne peut pas être annulé.';
    return i.reply({
      content: what,
      components: [row(btn(`p:${action}ok:${page}`, 'Confirmer', ButtonStyle.Danger))],
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'qresetok' || action === 'xpresetok') {
    await i.update({ content: 'En cours...', components: [] });
    const n = action === 'qresetok' ? await pass.resetQuests(i.guild) : await pass.resetXp(i.guild);
    return i.editReply({ content: action === 'qresetok' ? `${n} quête(s) annulée(s).` : `XP remise à zéro pour ${n} membre(s).` });
  }
  // XP / niveau d'un membre (choisi avec « Voir les quêtes d'un membre »)
  if (action === 'mxp' || action === 'mlvl') {
    return i.showModal(
      modal(`p:m${action}ok:${page}`, action === 'mxp' ? 'Donner ou retirer de l\'XP' : 'Mettre un niveau', [
        input('n', action === 'mxp' ? 'XP (ex : 500, ou -500 pour retirer)' : `Niveau (1 à ${pass.MAX})`, TextInputStyle.Short, 7)
      ])
    );
  }
  if (action === 'mmxpok' || action === 'mmlvlok' || action === 'mreset') {
    const id = pass.cfg(i.guildId).quests.view;
    const member = id && (await i.guild.members.fetch(id).catch(() => null));
    if (!member) return i.reply({ content: 'Membre introuvable.', flags: MessageFlags.Ephemeral });
    if (action === 'mreset') await pass.resetMember(member);
    else {
      const n = parseInt(i.fields.getTextInputValue('n'), 10);
      if (Number.isNaN(n) || (action === 'mmlvlok' && (n < 1 || n > pass.MAX))) {
        return i.reply({ content: 'Nombre invalide.', flags: MessageFlags.Ephemeral });
      }
      if (action === 'mmxpok') await pass.giveXp(member, n);
      else await pass.setLevel(member, n);
    }
    return i.update(build(i.guild, page));
  }
  if (action === 'qpanel') {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const target = i.guild.channels.cache.get(pass.cfg(i.guildId).quests.channel) ?? i.channel;
    const ok = await target.send(await pass.questPanel(i.guild)).catch(() => null);
    return i.editReply({ content: ok ? `Panel des quêtes posé dans ${target}.` : 'Envoi impossible dans ce salon.' });
  }
  if (action === 'dclear') {
    return i.reply({
      content: 'Effacer **tous** les MP que le bot a envoyés aux membres (DM all, quêtes, bienvenue...) ? Ça ne peut pas être annulé.',
      components: [row(btn(`p:dclearok:${page}`, 'Oui, tout effacer', ButtonStyle.Danger))],
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'dclearok') {
    const err = await dm.clearDms(i.guild, i.channel, i.user);
    return i.update({ content: err ?? 'Effacement lancé, le suivi s\'affiche dans le salon.', components: [] });
  }

  // Rôle statut
  if (action === 'srtxt') {
    return i.showModal(modal(`p:msrtxt:${page}`, 'Texte du statut', [input('t', 'Texte à avoir dans son statut (ex : /seoul)', TextInputStyle.Short, 60, g.statusRole.text)]));
  }
  if (action === 'srchk') {
    await i.deferUpdate();
    await statusRole.checkAll(i.guild);
    return i.editReply(build(i.guild, page));
  }

  // Boost
  if (action === 'bsedit') {
    return i.showModal(
      modal(`p:mbs:${page}`, 'Message de boost', [
        input('title', 'Titre', TextInputStyle.Short, 100, g.boost.title),
        input('msg', 'Message ({user} {boosts} :emoji:)', TextInputStyle.Paragraph, 2000, g.boost.message)
      ])
    );
  }
  if (action === 'bstest') {
    if (!g.boost.channel) return i.reply({ content: 'Choisis d\'abord un salon.', flags: MessageFlags.Ephemeral });
    await welcome.sendBoost(i.member);
    return i.reply({ content: `Test envoyé dans <#${g.boost.channel}>.`, flags: MessageFlags.Ephemeral });
  }

  // Giveaways
  if (action === 'gnew') {
    return i.showModal(
      modal(`p:mgnew:${page}`, 'Lancer un giveaway', [
        input('prize', 'Récompense', TextInputStyle.Short, 100),
        input('time', 'Durée (ex : 30m, 2h, 1j)', TextInputStyle.Short, 20, '1h'),
        input('win', 'Nombre de gagnants', TextInputStyle.Short, 2, '1'),
        input('desc', 'Description (facultatif)', TextInputStyle.Paragraph, 1000, '', false)
      ])
    );
  }
  if (action === 'mgnew') {
    const duration = giveaway.parseDuration(i.fields.getTextInputValue('time'));
    const winners = parseInt(i.fields.getTextInputValue('win'), 10);
    if (!duration || !winners) return i.reply({ content: 'Durée ou nombre de gagnants invalide (ex : 2h et 1).', flags: MessageFlags.Ephemeral });
    const target = i.guild.channels.cache.get(g.giveaway.channel) ?? i.channel;
    try {
      const msg = await giveaway.create(i.guild, target, i.user.id, {
        prize: i.fields.getTextInputValue('prize').trim(),
        duration,
        winners,
        desc: i.fields.getTextInputValue('desc').trim()
      });
      g.giveaway.edit = msg.id;
      store.save();
    } catch {
      return i.reply({ content: 'Impossible d\'envoyer le giveaway dans ce salon.', flags: MessageFlags.Ephemeral });
    }
    return i.update(build(i.guild, page));
  }
  if (action === 'gstat') {
    return i.showModal(modal(`p:mgstat:${page}`, 'Statut requis', [input('t', 'Texte à avoir dans son statut (vide = aucun)', TextInputStyle.Short, 60, g.giveaway.status, false)]));
  }
  if (action === 'ginv') {
    return i.showModal(modal(`p:mginv:${page}`, 'Invitations requises', [input('n', 'Nombre d\'invitations (0 = aucune)', TextInputStyle.Short, 3, String(g.giveaway.invites || 0))]));
  }
  if (action === 'mginv') {
    const n = parseInt(i.fields.getTextInputValue('n'), 10);
    if (Number.isNaN(n) || n < 0 || n > 999) return i.reply({ content: 'Mets un nombre entre 0 et 999.', flags: MessageFlags.Ephemeral });
    g.giveaway.invites = n;
    store.save();
    return i.update(build(i.guild, page));
  }
  if (action === 'gend' || action === 'greroll') {
    await i.deferUpdate();
    if (g.giveaway.edit) await (action === 'gend' ? giveaway.end : giveaway.reroll)(i.client, g.giveaway.edit);
    return i.editReply(build(i.guild, page));
  }

  if (action === 'stnew') {
    try {
      const ch = await stats.create(i.guild, 'Membres : {members}');
      g.stats.channels[ch.id] = 'Membres : {members}';
      g.stats.edit = ch.id;
    } catch {
      return i.reply({ content: 'Impossible de créer le salon (permissions du bot).', flags: MessageFlags.Ephemeral });
    }
    store.save();
    return i.update(build(i.guild, page));
  }
  if (action === 'sttxt') {
    return i.showModal(
      modal(`p:mstt:${page}`, 'Texte du salon stats', [
        input('t', 'Texte ({members} {bots} {boosts})', TextInputStyle.Short, 90, g.stats.channels[g.stats.edit] ?? 'Membres : {members}')
      ])
    );
  }
  if (action === 'stup') {
    stats.updateNow(i.guild);
    return i.reply({ content: 'Mise à jour lancée (peut prendre quelques minutes si Discord limite).', flags: MessageFlags.Ephemeral });
  }
  if (action === 'slset') {
    const cur = limits.cfg(i.guildId).roles[limits.cfg(i.guildId).edit] ?? {};
    return i.showModal(
      modal(
        `p:mslset:${page}`,
        'Limites par heure (0 = interdit)',
        Object.entries(limits.ACTIONS).map(([k, label]) => input(k, label, TextInputStyle.Short, 3, String(cur[k] ?? 0)))
      )
    );
  }
  if (action === 'mslset') {
    const c = limits.cfg(i.guildId);
    const l = {};
    for (const k of Object.keys(limits.ACTIONS)) {
      const n = parseInt(i.fields.getTextInputValue(k), 10);
      l[k] = Number.isNaN(n) || n < 0 ? 0 : Math.min(n, 999);
    }
    c.roles[c.edit] = l;
    store.save();
    return i.update(build(i.guild, page));
  }
  if (action === 'rklim' || action === 'rkdef') {
    const cur = action === 'rklim' ? g.rank.limits[g.rank.edit] : g.rank.default;
    return i.showModal(
      modal(`p:m${action}:${page}`, action === 'rklim' ? 'Limite du rôle' : 'Limite par défaut', [
        input('n', 'Nombre de rôles max par heure (0 à 50)', TextInputStyle.Short, 2, cur != null ? String(cur) : '')
      ])
    );
  }
  if (action === 'mrklim' || action === 'mrkdef') {
    const n = parseInt(i.fields.getTextInputValue('n'), 10);
    if (Number.isNaN(n) || n < 0 || n > 50) return i.reply({ content: 'Mets un nombre entre 0 et 50.', flags: MessageFlags.Ephemeral });
    if (action === 'mrklim') g.rank.limits[g.rank.edit] = n;
    else g.rank.default = n;
    store.save();
    return i.update(build(i.guild, page));
  }
  if (action === 'tsend') {
    const payload = tickets.panelPayload(i.guild);
    if (!payload) return i.reply({ content: 'Ajoute au moins un type de ticket.', flags: MessageFlags.Ephemeral });
    const target = i.guild.channels.cache.get(g.ticket.channel) ?? i.channel;
    const ok = await target.send(payload).catch(() => null);
    return i.reply({ content: ok ? `Panel ticket envoyé dans ${target}.` : 'Envoi impossible (permissions du bot).', flags: MessageFlags.Ephemeral });
  }

  // Profil du bot
  const b = presence.settings();
  if (action === 'btext') {
    return i.showModal(
      modal(`p:mbtext:${page}`, 'Texte du statut', [input('text', 'Texte affiché sous le nom du bot', TextInputStyle.Short, 120, b.text, false)])
    );
  }
  if (action === 'bname') {
    return i.showModal(modal(`p:mbname:${page}`, 'Nom du bot', [input('name', 'Nouveau nom', TextInputStyle.Short, 32, i.client.user.username)]));
  }
  if (action === 'bav') {
    return i.showModal(modal(`p:mbav:${page}`, 'Photo du bot', [input('url', 'Lien de l\'image (png, jpg ou gif)', TextInputStyle.Short, 500)]));
  }
  if (action === 'mbname' || action === 'mbav') {
    const v = i.fields.getTextInputValue(action === 'mbname' ? 'name' : 'url').trim();
    try {
      if (action === 'mbname') await i.client.user.setUsername(v);
      else await i.client.user.setAvatar(v);
    } catch (e) {
      return i.reply({ content: `Échec : ${e.message}`, flags: MessageFlags.Ephemeral });
    }
    return i.update(build(i.guild, page));
  }

  // Annonces et DM all
  if (action === 'smsg') {
    if (!g.send.channel) return i.reply({ content: 'Choisis d\'abord un salon.', flags: MessageFlags.Ephemeral });
    return i.showModal(
      modal(`p:msend:${page}`, 'Envoyer un message', [
        input('title', 'Titre (facultatif)', TextInputStyle.Short, 100, '', false),
        input('msg', 'Message (gras, liens, emojis :nom:)', TextInputStyle.Paragraph, 2000, '', false),
        input('img', 'Lien d\'une image (facultatif)', TextInputStyle.Short, 500, '', false)
      ])
    );
  }
  if (action === 'msend') {
    const ch = i.guild.channels.cache.get(g.send.channel);
    const body = i.fields.getTextInputValue('msg');
    const img = i.fields.getTextInputValue('img').trim();
    if (!body.trim() && !img) return i.reply({ content: 'Écris un message ou mets une image.', flags: MessageFlags.Ephemeral });
    const links = [...new Set([...(img ? [img] : []), ...require('./media').imageLinks(body)])];
    const ok = ch && (await ch.send(dm.announce(i.guild, i.fields.getTextInputValue('title').trim(), body, { links })).catch(() => null));
    return i.reply({ content: ok ? `Message envoyé dans ${ch}.` : 'Envoi impossible.', flags: MessageFlags.Ephemeral });
  }
  if (action === 'dall') {
    if (dm.isRunning(i.guildId)) return i.reply({ content: 'Un DM all est déjà en cours.', flags: MessageFlags.Ephemeral });
    return i.showModal(
      modal(`p:mdall:${page}`, 'DM all', [
        input('title', 'Titre (facultatif)', TextInputStyle.Short, 100, '', false),
        input('msg', 'Message (gras, liens, {user}, :emoji:)', TextInputStyle.Paragraph, 1800, '', false),
        input('img', 'Lien d\'une image (facultatif)', TextInputStyle.Short, 500, '', false)
      ])
    );
  }
  if (action === 'mdall') {
    await i.deferUpdate();
    const body = i.fields.getTextInputValue('msg');
    const img = i.fields.getTextInputValue('img').trim();
    if (!body.trim() && !img) return i.followUp({ content: 'Écris un message ou mets une image.', flags: MessageFlags.Ephemeral });
    const links = [...new Set([...(img ? [img] : []), ...require('./media').imageLinks(body)])];
    const title = i.fields.getTextInputValue('title').trim() || null;
    const err = await dm.runDmall(i.guild, i.channel, i.user, body, g.send.ping, { links, title });
    if (err) return i.followUp({ content: err, flags: MessageFlags.Ephemeral });
    return i.editReply(build(i.guild, page));
  }
  if (action === 'dstop') {
    dm.stop(i.guildId);
    return i.update(build(i.guild, page));
  }

  switch (action) {
    case 't':
      g.protect[parts[2]] = !g.protect[parts[2]];
      break;
    case 'all':
      for (const k of PAGES[page].keys) g.protect[k] = parts[2] === 'on';
      break;
    case 'punish': {
      const order = Object.keys(PUNISH);
      g.punish = order[(order.indexOf(g.punish) + 1) % order.length];
      break;
    }
    case 'embed':
      g.embed = !g.embed;
      break;
    case 'logs':
      g.logs = i.values[0] ?? null;
      break;
    case 'addowner':
      addUnique(data.owners, i.values.filter((id) => !i.client.users.cache.get(id)?.bot));
      break;
    case 'delowner':
      data.owners = removeIds(data.owners, i.values);
      break;
    case 'addwl':
      addUnique(g.whitelist, i.values);
      break;
    case 'delwl':
      g.whitelist = removeIds(g.whitelist, i.values);
      break;
    case 'srtog':
      g.statusRole.enabled = !g.statusRole.enabled;
      if (g.statusRole.enabled) statusRole.checkAll(i.guild);
      break;
    case 'srrole':
      g.statusRole.role = i.values[0] ?? null;
      break;
    case 'msrtxt':
      g.statusRole.text = i.fields.getTextInputValue('t').trim();
      break;
    case 'bstog':
      g.boost.enabled = !g.boost.enabled;
      break;
    case 'bsstyle':
      g.boost.embed = !g.boost.embed;
      break;
    case 'bsch':
      g.boost.channel = i.values[0] ?? null;
      break;
    case 'mbs':
      g.boost.title = i.fields.getTextInputValue('title').trim() || 'Merci pour le boost';
      g.boost.message = i.fields.getTextInputValue('msg').trim() || 'Merci {user} pour le boost !';
      break;
    case 'gcbtn':
      g.giveaway.showCond = !g.giveaway.showCond;
      break;
    case 'gcheck':
      g.giveaway.check = !g.giveaway.check;
      break;
    case 'gch':
      g.giveaway.channel = i.values[0] ?? null;
      break;
    case 'grole':
      g.giveaway.role = i.values[0] ?? null;
      break;
    case 'gsel':
      g.giveaway.edit = i.values[0];
      break;
    case 'mgstat':
      g.giveaway.status = i.fields.getTextInputValue('t').trim();
      break;
    case 'sttog':
      g.stats.enabled = !g.stats.enabled;
      if (g.stats.enabled) stats.updateNow(i.guild);
      break;
    case 'stch':
      g.stats.edit = i.values[0] ?? null;
      if (g.stats.edit && g.stats.channels[g.stats.edit] === undefined) g.stats.channels[g.stats.edit] = 'Membres : {members}';
      if (g.stats.edit) stats.updateNow(i.guild);
      break;
    case 'stdel':
      delete g.stats.channels[g.stats.edit];
      g.stats.edit = null;
      break;
    case 'mstt':
      g.stats.channels[g.stats.edit] = i.fields.getTextInputValue('t').trim() || 'Membres : {members}';
      stats.updateNow(i.guild);
      break;
    case 'slrole':
      limits.cfg(i.guildId).edit = i.values[0] ?? null;
      break;
    case 'sldel':
      delete limits.cfg(i.guildId).roles[limits.cfg(i.guildId).edit];
      break;
    case 'rkrole':
      g.rank.edit = i.values[0] ?? null;
      break;
    case 'rkdel':
      delete g.rank.limits[g.rank.edit];
      break;
    case 'pcmd':
      g.permEdit = i.values[0];
      break;
    case 'prole':
      g.perms[g.permEdit] = [...i.values];
      break;
    case 'arole':
      g.autorole.enabled = !g.autorole.enabled;
      if (g.autorole.enabled) autorole.backfill(i.guild);
      break;
    case 'arall':
      autorole.backfill(i.guild);
      break;
    case 'arh':
      g.autorole.humans = [...i.values];
      autorole.backfill(i.guild);
      break;
    case 'arb':
      g.autorole.bots = [...i.values];
      autorole.backfill(i.guild);
      break;
    case 'lvtog':
      g.levels.enabled = !g.levels.enabled;
      break;
    case 'lvann':
      g.levels.announce = !g.levels.announce;
      break;
    case 'lvch':
      g.levels.channel = i.values[0] ?? null;
      break;
    case 'pvbg':
      pass.cfg(i.guildId).bg = i.values[0];
      break;
    case 'qview':
      pass.cfg(i.guildId).quests.view = i.values[0] ?? null;
      break;
    case 'qtog':
      pass.cfg(i.guildId).quests.enabled = !pass.cfg(i.guildId).quests.enabled;
      break;
    case 'qch':
      pass.cfg(i.guildId).quests.channel = i.values[0] ?? null;
      break;
    case 'bstat':
      b.status = i.values[0];
      presence.apply(i.client);
      break;
    case 'vjoin':
      if (i.values[0]) {
        const err = voice.join(i.guild, i.values[0]);
        if (err) return i.reply({ content: err, flags: MessageFlags.Ephemeral });
      } else voice.leave(i.guild);
      break;
    case 'vleave':
      voice.leave(i.guild);
      break;
    case 'bstream':
      b.stream = !b.stream;
      presence.apply(i.client);
      break;
    case 'mbtext':
      b.text = i.fields.getTextInputValue('text').trim();
      presence.apply(i.client);
      break;
    case 'sch':
      g.send.channel = i.values[0] ?? null;
      break;
    case 'sstyle':
      g.send.embed = !g.send.embed;
      break;
    case 'sspeed': {
      const order = Object.keys(dm.SPEEDS);
      g.send.speed = order[(order.indexOf(g.send.speed) + 1) % order.length];
      break;
    }
    case 'dname':
      g.send.showName = !g.send.showName;
      break;
    case 'dping':
      g.send.ping = !g.send.ping;
      break;
    case 'wstyle':
      g.welcome.embed = !g.welcome.embed;
      break;
    case 'tch':
      g.ticket.channel = i.values[0] ?? null;
      break;
    case 'wtog':
      g.welcome.enabled = !g.welcome.enabled;
      break;
    case 'wment':
      g.welcome.mention = !g.welcome.mention;
      break;
    case 'wdm':
      g.welcome.dm = !g.welcome.dm;
      break;
    case 'wch':
      g.welcome.channel = i.values[0] ?? null;
      break;
    case 'mwel':
      g.welcome.title = i.fields.getTextInputValue('title').trim() || 'Bienvenue';
      g.welcome.message = i.fields.getTextInputValue('msg').trim() || 'Bienvenue {user} !';
      break;
    case 'tmode':
      g.ticket.mode = g.ticket.mode === 'select' ? 'buttons' : 'select';
      break;
    case 'tcat':
      g.ticket.category = i.values[0] ?? null;
      break;
    case 'tstaff':
      g.ticket.staff = i.values[0] ?? null;
      break;
    case 'tdel':
      g.ticket.types = g.ticket.types.filter((_, idx) => !i.values.includes(String(idx)));
      break;
    case 'mtype': {
      const name = i.fields.getTextInputValue('name').trim();
      if (g.ticket.types.length >= 10) {
        return i.reply({ content: 'Maximum 10 types de ticket.', flags: MessageFlags.Ephemeral });
      }
      if (name && !g.ticket.types.includes(name)) g.ticket.types.push(name);
      break;
    }
    case 'mtext':
      g.ticket.title = i.fields.getTextInputValue('title').trim() || 'Tickets';
      g.ticket.description = i.fields.getTextInputValue('desc').trim() || 'Ouvre un ticket.';
      break;
  }

  store.save();
  return i.update(build(i.guild, page));
}

module.exports = { build, handle };
