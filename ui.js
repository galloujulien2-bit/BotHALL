const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  MessageFlags
} = require('discord.js');
const config = require('../config.json');
const store = require('./store');

const hex = (v, d) => (v ? parseInt(String(v).replace('#', ''), 16) : d);

const COLORS = {
  main: hex(config.colors?.main, 0x5865f2),
  success: hex(config.colors?.success, 0x57f287),
  error: hex(config.colors?.error, 0xed4245),
  warn: hex(config.colors?.warn, 0xfee75c)
};

const text = (content) => new TextDisplayBuilder().setContent(content);
const sep = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

// Pied de page présent en bas de chaque embed
function footer(c) {
  if (!config.footer) return c;
  c.addSeparatorComponents(new SeparatorBuilder().setDivider(false).setSpacing(SeparatorSpacingSize.Small));
  c.addTextDisplayComponents(text(`-# ${config.footer}`));
  return c;
}

function container(title, body, color = COLORS.main, rows = []) {
  const c = new ContainerBuilder().setAccentColor(color);
  c.addTextDisplayComponents(text(`### ${title}`));
  if (body) {
    c.addSeparatorComponents(sep());
    c.addTextDisplayComponents(text(body));
  }
  for (const r of rows) c.addActionRowComponents(r);
  return footer(c);
}

// Message qui respecte le mode choisi dans le panel (embed V2 ou texte simple)
function msg(guildId, title, body, color = COLORS.main, rows = []) {
  if (store.guild(guildId).embed) {
    const c = container(title, body, color, rows);
    return { components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
  }
  return {
    content: body ? `**${title}**\n${body}` : `**${title}**`,
    components: rows,
    allowedMentions: { parse: [] }
  };
}

async function temp(channel, payload, ms = 5000) {
  const m = await channel.send(payload).catch(() => null);
  if (m) setTimeout(() => m.delete().catch(() => {}), ms);
}

async function log(guild, title, body, color = COLORS.main) {
  const id = store.guild(guild.id).logs;
  if (!id) return;
  const ch = guild.channels.cache.get(id);
  if (!ch?.isTextBased()) return;
  ch.send(msg(guild.id, title, body, color)).catch(() => {});
}

module.exports = { COLORS, text, sep, footer, container, msg, temp, log };
