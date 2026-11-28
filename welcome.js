const { ContainerBuilder, SectionBuilder, ThumbnailBuilder, MessageFlags, Events } = require('discord.js');
const store = require('./store');
const ui = require('./ui');
const { COLORS, text } = ui;
const { can } = require('./perms');
const { render } = require('./format');

function payload(member, inDm = false, cfg = null) {
  const g = store.guild(member.guild.id);
  const w = cfg ?? g.welcome;
  const title = render(w.title, member);
  const body = render(w.message, member);
  const allowedMentions = w.mention && !inDm ? { users: [member.id] } : { parse: [] };

  if (w.embed) {
    const section = new SectionBuilder()
      .addTextDisplayComponents(text(`### ${title}`), text(body))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(member.user.displayAvatarURL({ size: 256 })));
    const c = ui.footer(new ContainerBuilder().setAccentColor(COLORS.main).addSectionComponents(section));
    return { components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions };
  }
  return { content: `**${title}**\n${body}`, allowedMentions };
}

async function send(member) {
  const w = store.guild(member.guild.id).welcome;
  const ch = member.guild.channels.cache.get(w.channel);
  if (ch?.isTextBased()) await ch.send(payload(member)).catch(() => {});
  if (w.dm) await member.send(payload(member, true)).catch(() => {});
}

// Message quand quelqu'un boost le serveur
async function sendBoost(member) {
  const b = store.guild(member.guild.id).boost;
  const ch = member.guild.channels.cache.get(b.channel);
  if (ch?.isTextBased()) await ch.send(payload(member, false, { ...b, mention: true })).catch(() => {});
}

function register(client) {
  client.on(Events.GuildMemberAdd, (member) => {
    if (member.user.bot) return;
    if (store.guild(member.guild.id).welcome.enabled) send(member);
  });
  client.on(Events.GuildMemberUpdate, (oldM, newM) => {
    if (oldM.partial || oldM.premiumSince || !newM.premiumSince) return;
    if (store.guild(newM.guild.id).boost.enabled) sendBoost(newM);
  });
}

// !bienvenue message | !bienvenue titre texte | !bienvenue test
async function command(message, args, raw) {
  if (!can(message.member, 'bienvenue')) return;
  const g = store.guild(message.guild.id);
  const w = g.welcome;
  const sub = (args[0] || '').toLowerCase();

  if (!raw) {
    const body = [
      `**Statut** · ${w.enabled ? 'Activé' : 'Désactivé'} · **Salon** · ${w.channel ? `<#${w.channel}>` : 'Aucun'}`,
      `**Titre** · ${w.title}`,
      `>>> ${w.message}`,
      '',
      '`!bienvenue ton message` · changer le message',
      '`!bienvenue titre ton titre` · changer le titre',
      '`!bienvenue test` · tester',
      '-# Variables : {user} {username} {server} {count} · Emojis : :nom:',
      '-# Activation, salon, style et mention : !panel, page Bienvenue'
    ].join('\n');
    return message.channel.send(ui.msg(message.guild.id, 'Bienvenue', body));
  }

  if (sub === 'test') {
    if (!w.channel) return message.channel.send(ui.msg(message.guild.id, 'Bienvenue', 'Choisis d\'abord un salon dans le !panel.', COLORS.error));
    await send(message.member);
    return message.channel.send(ui.msg(message.guild.id, 'Bienvenue', `Test envoyé dans <#${w.channel}>.`, COLORS.success));
  }

  if (sub === 'titre') {
    w.title = raw.replace(/^\S+\s*/, '') || 'Bienvenue';
  } else {
    w.message = raw;
  }
  store.save();
  message.channel.send(
    ui.msg(message.guild.id, 'Bienvenue mise à jour', `**${render(w.title, message.member)}**\n${render(w.message, message.member)}${w.enabled ? '' : '\n-# La bienvenue est désactivée, active-la dans le !panel'}`, COLORS.success)
  );
}

module.exports = { payload, send, sendBoost, register, command };
