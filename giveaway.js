const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MessageFlags } = require('discord.js');
const config = require('../config.json');
const store = require('./store');
const ui = require('./ui');
const { can } = require('./perms');
const { hasStatus } = require('./statusrole');
const invites = require('./invites');

const { COLORS } = ui;

function emojiObj(str) {
  const m = (str || '').match(/<(a?):(\w+):(\d+)>/);
  return m ? { id: m[3], name: m[2], animated: m[1] === 'a' } : undefined;
}

// "10m", "2h", "1j", "1h30m" -> millisecondes
function parseDuration(text) {
  const units = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, j: 86_400_000 };
  let total = 0;
  for (const [, n, u] of (text || '').toLowerCase().matchAll(/(\d+)\s*(s|m|h|d|j)/g)) total += Number(n) * units[u];
  if (!total && /^\d+$/.test((text || '').trim())) total = Number(text) * 60_000; // nombre seul = minutes
  return total > 0 && total <= 30 * 86_400_000 ? total : null;
}

/* ---------- conditions ---------- */

function conditions(gw) {
  const list = [];
  if (gw.role) list.push({ key: 'role', label: `Avoir le rôle <@&${gw.role}>` });
  if (gw.status) list.push({ key: 'status', label: `Avoir « ${gw.status} » dans son statut` });
  if (gw.invites > 0) list.push({ key: 'invites', label: `Avoir invité ${gw.invites} personne${gw.invites > 1 ? 's' : ''}` });
  return list;
}

async function checkMember(member, gw) {
  const out = [];
  for (const c of conditions(gw)) {
    if (c.key === 'role') out.push({ ...c, ok: member.roles.cache.has(gw.role) });
    else if (c.key === 'status') out.push({ ...c, ok: hasStatus(member, gw.status) });
    else {
      const n = await invites.count(member.guild, member.id);
      out.push({ ...c, label: `${c.label} (tu en as ${n})`, ok: n >= gw.invites });
    }
  }
  return out;
}

const meets = async (member, gw) => !gw.check || (await checkMember(member, gw)).every((c) => c.ok);

/* ---------- affichage ---------- */

function payload(gw) {
  const c = new ContainerBuilder().setAccentColor(gw.ended ? COLORS.warn : COLORS.main);
  c.addTextDisplayComponents(ui.text(`### ${gw.prize}`));
  if (gw.desc) c.addTextDisplayComponents(ui.text(gw.desc));
  c.addSeparatorComponents(ui.sep());

  const lines = [];
  if (gw.ended) {
    lines.push(`**Gagnant${gw.winnerIds.length > 1 ? 's' : ''}** · ${gw.winnerIds.length ? gw.winnerIds.map((id) => `<@${id}>`).join(', ') : 'Personne'}`);
    lines.push(`**Terminé** · <t:${Math.floor(gw.end / 1000)}:R>`);
  } else {
    lines.push(`**Fin** · <t:${Math.floor(gw.end / 1000)}:R>`);
  }
  lines.push(`**Nombre de gagnants** · ${gw.winners}`);
  lines.push(`**Participants** · ${gw.entries.length}`);
  lines.push(`**Organisé par** · <@${gw.host}>`);
  const conds = conditions(gw);
  if (conds.length) {
    lines.push('', '**Conditions**', ...conds.map((x) => `- ${x.label}`));
    if (!gw.check) lines.push('-# Les conditions ne sont pas vérifiées pour ce giveaway');
  }
  c.addTextDisplayComponents(ui.text(lines.join('\n')));

  const join = new ButtonBuilder()
    .setCustomId('g:join')
    .setLabel(gw.ended ? 'Terminé' : 'Participer')
    .setStyle(ButtonStyle.Primary)
    .setDisabled(gw.ended);
  const e = emojiObj(config.emojis?.giveaway);
  if (e) join.setEmoji(e);
  const buttons = [join];
  if (gw.showCond) buttons.push(new ButtonBuilder().setCustomId('g:cond').setLabel('Voir les conditions').setStyle(ButtonStyle.Secondary));
  c.addActionRowComponents(new ActionRowBuilder().addComponents(...buttons));
  ui.footer(c);
  return { components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

const editTimers = new Map();
function refresh(client, id) {
  if (editTimers.has(id)) return;
  editTimers.set(
    id,
    setTimeout(async () => {
      editTimers.delete(id);
      const gw = store.data.giveaways[id];
      const ch = gw && client.channels.cache.get(gw.channel);
      const msg = ch && (await ch.messages.fetch(id).catch(() => null));
      if (msg) await msg.edit(payload(gw)).catch(() => {});
    }, 2000)
  );
}

/* ---------- création / fin / reroll ---------- */

async function create(guild, channel, hostId, { prize, duration, winners, desc }) {
  const cfg = store.guild(guild.id).giveaway;
  const gw = {
    guild: guild.id,
    channel: channel.id,
    host: hostId,
    prize,
    desc: desc || '',
    winners: Math.max(1, Math.min(20, winners || 1)),
    end: Date.now() + duration,
    entries: [],
    winnerIds: [],
    ended: false,
    check: cfg.check,
    role: cfg.role,
    status: cfg.status,
    invites: cfg.invites || 0,
    showCond: cfg.showCond
  };
  const msg = await channel.send(payload(gw));
  store.data.giveaways[msg.id] = gw;
  store.save();
  ui.log(guild, 'Giveaway lancé', `**${prize}** dans ${channel}\n-# Par <@${hostId}>`, COLORS.main);
  return msg;
}

async function draw(guild, gw, exclude = []) {
  const pool = [];
  for (const id of gw.entries) {
    if (exclude.includes(id)) continue;
    const m = await guild.members.fetch(id).catch(() => null);
    if (m && (await meets(m, gw))) pool.push(id);
  }
  for (let k = pool.length - 1; k > 0; k--) {
    const r = Math.floor(Math.random() * (k + 1));
    [pool[k], pool[r]] = [pool[r], pool[k]];
  }
  return pool.slice(0, gw.winners);
}

async function announce(client, gw, id, title) {
  const ch = client.channels.cache.get(gw.channel);
  if (!ch) return;
  const text = gw.winnerIds.length
    ? `Bravo ${gw.winnerIds.map((w) => `<@${w}>`).join(', ')}, tu remportes **${gw.prize}** !`
    : `Personne ne remplit les conditions pour **${gw.prize}**.`;
  const p = ui.msg(gw.guild, title, `${text}\n-# https://discord.com/channels/${gw.guild}/${gw.channel}/${id}`, COLORS.success);
  p.allowedMentions = { users: gw.winnerIds };
  await ch.send(p).catch(() => {});
}

async function end(client, id) {
  const gw = store.data.giveaways[id];
  if (!gw || gw.ended) return false;
  const guild = client.guilds.cache.get(gw.guild);
  if (!guild) return false;
  gw.ended = true;
  gw.end = Math.min(gw.end, Date.now());
  gw.winnerIds = await draw(guild, gw);
  store.save();
  refresh(client, id);
  await announce(client, gw, id, 'Giveaway terminé');
  ui.log(guild, 'Giveaway terminé', `**${gw.prize}** · gagnants : ${gw.winnerIds.map((w) => `<@${w}>`).join(', ') || 'personne'}`, COLORS.success);
  return true;
}

async function reroll(client, id) {
  const gw = store.data.giveaways[id];
  if (!gw || !gw.ended) return false;
  const guild = client.guilds.cache.get(gw.guild);
  if (!guild) return false;
  let fresh = await draw(guild, gw, gw.winnerIds);
  if (!fresh.length) fresh = await draw(guild, gw);
  gw.winnerIds = fresh;
  store.save();
  refresh(client, id);
  await announce(client, gw, id, 'Reroll du giveaway');
  ui.log(guild, 'Giveaway reroll', `**${gw.prize}** · nouveaux gagnants : ${fresh.map((w) => `<@${w}>`).join(', ') || 'personne'}`, COLORS.main);
  return true;
}

const list = (guildId) =>
  Object.entries(store.data.giveaways)
    .filter(([, gw]) => gw.guild === guildId)
    .sort((a, b) => b[1].end - a[1].end);

function latest(guildId, ended) {
  return list(guildId).find(([, gw]) => gw.ended === ended)?.[0] ?? null;
}

function start(client) {
  setInterval(() => {
    const now = Date.now();
    for (const [id, gw] of Object.entries(store.data.giveaways)) {
      if (!gw.ended && gw.end <= now) end(client, id);
      // on oublie les giveaways finis depuis plus de 30 jours
      if (gw.ended && now - gw.end > 30 * 86_400_000) delete store.data.giveaways[id];
    }
  }, 10_000);
}

/* ---------- boutons ---------- */

async function handle(i) {
  const gw = store.data.giveaways[i.message.id];
  const reply = (content) => i.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
  if (!gw) return reply('Ce giveaway n\'existe plus.');
  const action = i.customId.split(':')[1];
  const inside = gw.entries.includes(i.user.id);

  if (action === 'cond') {
    const res = await checkMember(i.member, gw);
    const lines = res.length ? res.map((c) => `${c.ok ? '`OK`' : '`Manquant`'} ${c.label}`) : ['Aucune condition, tout le monde peut participer.'];
    if (res.length && !gw.check) lines.push('-# Les conditions ne sont pas vérifiées pour ce giveaway');
    lines.push('', inside ? 'Tu participes à ce giveaway.' : 'Tu ne participes pas encore.');
    return reply(lines.join('\n'));
  }

  if (gw.ended) return reply('Ce giveaway est terminé.');
  if (inside) {
    gw.entries = gw.entries.filter((u) => u !== i.user.id);
    store.save();
    refresh(i.client, i.message.id);
    return reply('Tu ne participes plus à ce giveaway.');
  }
  if (!(await meets(i.member, gw))) {
    const missing = (await checkMember(i.member, gw)).filter((c) => !c.ok).map((c) => `- ${c.label}`);
    return reply(`Il te manque des conditions pour participer :\n${missing.join('\n')}`);
  }
  gw.entries.push(i.user.id);
  store.save();
  refresh(i.client, i.message.id);
  return reply(`Tu participes au giveaway **${gw.prize}**. Garde les conditions jusqu'à la fin pour pouvoir gagner.`);
}

/* ---------- commandes ---------- */

const fail = (message, body) => ui.temp(message.channel, ui.msg(message.guild.id, 'Erreur', body, COLORS.error), 7000);

// !gstart 1h 1 Nitro
async function gstart(message, args) {
  if (!can(message.member, 'giveaway')) return fail(message, 'Tu n\'as pas la permission de lancer un giveaway.');
  const duration = parseDuration(args[0]);
  const winners = parseInt(args[1], 10);
  const prize = args.slice(2).join(' ');
  if (!duration || !winners || !prize) return fail(message, 'Utilisation : `!gstart durée gagnants prix`\nExemple : `!gstart 1h 1 Nitro` (durées : 30m, 2h, 1j...)');
  await message.delete().catch(() => {});
  await create(message.guild, message.channel, message.author.id, { prize, duration, winners });
}

async function gend(message, args) {
  if (!can(message.member, 'giveaway')) return fail(message, 'Tu n\'as pas la permission.');
  const id = (args[0] || '').replace(/\D/g, '') || latest(message.guild.id, false);
  if (!id || !(await end(message.client, id))) return fail(message, 'Aucun giveaway en cours trouvé. Utilisation : `!gend [ID du message]`');
}

async function greroll(message, args) {
  if (!can(message.member, 'giveaway')) return fail(message, 'Tu n\'as pas la permission.');
  const id = (args[0] || '').replace(/\D/g, '') || latest(message.guild.id, true);
  if (!id || !(await reroll(message.client, id))) return fail(message, 'Aucun giveaway terminé trouvé. Utilisation : `!greroll [ID du message]`');
}

module.exports = { create, end, reroll, list, start, handle, parseDuration, emojiObj, gstart, gend, greroll };
