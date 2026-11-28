const store = require('./store');

// Chaque commande peut être donnée à des rôles depuis le !panel (page Permissions)
const COMMANDS = {
  ban: { label: 'Ban / Unban', group: 'Modération', help: [['ban @membre/ID [raison]', '10 min, 30 min ou définitif'], ['unban ID', 'débannir']] },
  mute: { label: 'Mute / Unmute', group: 'Modération', help: [['mute @membre/ID [raison]', '10 ou 30 minutes'], ['unmute @membre/ID', 'rendre la parole']] },
  kick: { label: 'Kick', group: 'Modération', help: [['kick @membre/ID [raison]', 'expulser']] },
  vocal: { label: 'Vocal du bot', group: 'Salons', help: [['join [ID vocal]', 'faire venir le bot en vocal'], ['leave', 'faire partir le bot du vocal']] },
  lock: { label: 'Lock / Unlock', group: 'Salons', help: [['lock', 'bloquer le salon'], ['unlock', 'débloquer le salon']] },
  re: { label: 'Re (recréer un salon)', group: 'Salons', help: [['re', 'recréer le salon à neuf (tous les messages partent)']] },
  statsalon: {
    label: 'Salons stats',
    group: 'Salons',
    help: [
      ['statmembres [ID catégorie] nom', 'salon vocal « nom : membres » en direct'],
      ['statbots [ID catégorie] nom', 'nombre de bots'],
      ['statboosts [ID catégorie] nom', 'nombre de boosts']
    ]
  },
  giveaway: {
    label: 'Giveaways',
    group: 'Giveaways',
    help: [
      ['gstart durée gagnants prix', 'lancer un giveaway (ex : !gstart 1h 1 Nitro)'],
      ['gend [ID]', 'finir un giveaway maintenant'],
      ['greroll [ID]', 'retirer de nouveaux gagnants']
    ]
  },
  pass: {
    label: 'Pass (gestion)',
    group: 'Pass',
    help: [
      ['pass', 'poser le panel du pass dans le salon'],
      ['quete', 'poser le panel des quêtes (Lancer ma quête / Mon pass)'],
      ['top', 'image du classement'],
      ['xp @membre 500', 'donner ou retirer de l\'XP (-500)'],
      ['setlvl @membre 50', 'mettre un membre à un niveau'],
      ['resetlvl @membre', 'remettre le niveau d\'un membre à 0']
    ]
  },
  rank: { label: 'Rank / Unrank', group: 'Modération', help: [['rank @rôle @membre', 'donner un rôle'], ['unrank @rôle @membre', 'retirer un rôle']] },
  clear: { label: 'Clear', group: 'Modération', help: [['clear', 'supprimer les 100 derniers messages'], ['clear nombre', 'supprimer des messages (1 à 500)'], ['clear nombre @membre/ID', 'seulement ceux d\'un membre'], ['clear all', 'vider tout le salon']] },
  msg: { label: 'Msg', group: 'Messages', help: [['msg message', 'faire parler le bot (images acceptées)']] },
  dm: { label: 'DM', group: 'Messages', help: [['dm @membre/ID message', 'MP à un membre']] },
  dmall: { label: 'DM all', group: 'Messages', help: [['dmall message', 'MP à tous les membres'], ['dmall stop', 'arrêter l\'envoi'], ['clearmp', 'effacer tous les MP envoyés par le bot']] },
  bienvenue: { label: 'Bienvenue', group: 'Serveur', help: [['bienvenue message', 'changer le message'], ['bienvenue titre texte', 'changer le titre'], ['bienvenue test', 'tester']] },
  ticket: { label: 'Ticket', group: 'Serveur', help: [['ticket', 'poser le panel ticket ici']] }
};

const OLD_NAMES = { msg: 'say' };

function rolesFor(g, cmd) {
  if (Array.isArray(g.perms?.[cmd])) return g.perms[cmd];
  if (Array.isArray(g.perms?.[OLD_NAMES[cmd]])) return g.perms[OLD_NAMES[cmd]];
  const old = g.roles?.[cmd];
  return old ? [old] : [];
}

const isBoss = (member) => store.isOwner(member.id) || member.id === member.guild.ownerId;

function can(member, cmd) {
  if (!member) return false;
  if (isBoss(member)) return true;
  return rolesFor(store.guild(member.guild.id), cmd).some((r) => member.roles.cache.has(r));
}

module.exports = { COMMANDS, rolesFor, can, isBoss };
