const fs = require('fs');
const path = require('path');
const config = require('../config.json');

// Sur Render : DATA_PATH peut pointer vers un disque persistant (ex : /var/data/data.json)
const FILE = process.env.DATA_PATH || path.join(__dirname, '..', 'data.json');

const DEFAULT_GUILD = {
  embed: true,
  punish: 'derank',
  logs: null,
  roles: { ban: null, mute: null, kick: null },
  perms: {},
  permEdit: 'ban',
  whitelist: [],
  autorole: { enabled: true, humans: [], bots: [] },
  welcome: {
    enabled: false,
    channel: null,
    title: 'Bienvenue',
    message: 'Bienvenue {user} sur **{server}** !\nNous sommes maintenant **{count}** membres.',
    mention: true,
    dm: false,
    embed: true
  },
  send: { channel: null, embed: true, ping: true, speed: 'normal', showName: false },
  rank: { limits: {}, edit: null, default: 3 },
  stats: { enabled: true, channels: {}, edit: null },
  boost: {
    enabled: false,
    channel: null,
    title: 'Merci pour le boost',
    message: 'Merci {user} pour le boost ! Le serveur a maintenant **{boosts}** boosts.',
    embed: true
  },
  statusRole: { enabled: false, text: '/seoul', role: null },
  voice: { channel: null },
  levels: { enabled: true, announce: true, channel: null, rewards: [], ignored: [], editRole: null },
  giveaway: { channel: null, check: true, role: null, status: '', invites: 0, showCond: false, edit: null },
  ticket: {
    mode: 'select',
    category: null,
    channel: null,
    staff: null,
    types: [
      '<a:209331warning:1576276596313165837> Signalement',
      '<:596832ownerroleicon:1576266134641049791> Owner',
      '<:183595whitetie:1576266040856547349> Rankup'
    ],
    title: 'Tickets',
    description: 'Ouvrir un ticket avec la catégorie dont vous avez besoin.'
  },
  protect: {
    antiSpam: true,
    antiInvite: true,
    antiLink: false,
    antiMention: true,
    antiEveryone: true,
    antiRole: true,
    antiRoleCreate: false,
    antiRoleDelete: true,
    antiChannelCreate: false,
    antiChannelDelete: true,
    antiBan: true,
    antiBot: true,
    antiWebhook: true,
    antiUpdate: true
  }
};

let data = { owners: [], guilds: {}, tempbans: [], tickets: {}, giveaways: {} };

const hadFile = fs.existsSync(FILE);
if (hadFile) {
  try {
    data = { ...data, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) };
  } catch {
    console.error('data.json illisible, nouvelle config créée.');
  }
}

let version = 0; // augmente à chaque sauvegarde (pour la sauvegarde sur Discord)
function save() {
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
  version++;
}

// Remplace toutes les données (restauration depuis la sauvegarde Discord) sans changer l'objet
function replace(obj) {
  for (const k of Object.keys(data)) delete data[k];
  Object.assign(data, { owners: [], guilds: {}, tempbans: [], tickets: {}, giveaways: {} }, obj);
  save();
}

// Complète les réglages manquants sans remplacer l'objet (les références restent valides)
function guild(id) {
  const base = structuredClone(DEFAULT_GUILD);
  const cur = data.guilds[id];
  if (!cur) {
    data.guilds[id] = base;
    save();
    return base;
  }
  if (cur.ticket?.description === 'Choisis le type de ticket pour contacter le staff.') cur.ticket.description = base.ticket.description;
  // anciens tickets par défaut -> Signalement / Owner / Rankup en menu déroulant
  if (cur.ticket && JSON.stringify(cur.ticket.types) === JSON.stringify(['Support', 'Achat', 'Partenariat'])) {
    cur.ticket.types = [...base.ticket.types];
    cur.ticket.mode = 'select';
  }
  for (const [k, v] of Object.entries(base)) {
    if (cur[k] === undefined) {
      cur[k] = v;
      continue;
    }
    const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
    if (isObj(v) && isObj(cur[k])) {
      for (const [k2, v2] of Object.entries(v)) if (cur[k][k2] === undefined) cur[k][k2] = v2;
    }
  }
  return cur;
}

// Tous les owners (config.json ou ajoutés) ont exactement les mêmes droits
const isOwner = (id) => config.owners.includes(id) || data.owners.includes(id);
const isMainOwner = isOwner;

function isTrusted(g, userId) {
  if (!userId) return false;
  if (userId === g.ownerId || userId === g.client.user.id) return true;
  if (isOwner(userId)) return true;
  return guild(g.id).whitelist.includes(userId);
}

module.exports = {
  get data() { return data; },
  get version() { return version; },
  hadFile,
  FILE,
  replace,
  save,
  guild,
  isOwner,
  isMainOwner,
  isTrusted
};
