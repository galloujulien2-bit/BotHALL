// Remplace :nom: par l'emoji du serveur (animé ou non) et les variables {user}, {server}...
function findEmoji(guild, name) {
  return guild.emojis.cache.find((x) => x.name === name) || guild.client.emojis.cache.find((x) => x.name === name);
}

function emojify(guild, text) {
  if (!text) return text;
  return text.replace(/(?<!<a?):([\w~]{2,32}):(?!\d)/g, (full, name) => {
    const e = findEmoji(guild, name);
    return e ? e.toString() : full;
  });
}

function fill(text, member) {
  if (!text) return text;
  return text
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{username}', member.user.username)
    .replaceAll('{server}', member.guild.name)
    .replaceAll('{count}', String(member.guild.memberCount))
    .replaceAll('{boosts}', String(member.guild.premiumSubscriptionCount ?? 0));
}

const render = (text, member) => emojify(member.guild, fill(text, member));

// Sépare un emoji d'un libellé de bouton : "Support :ticket:" -> { label: "Support", emoji }
function splitEmoji(guild, raw) {
  let label = raw;
  let emoji;
  const custom = label.match(/<(a?):(\w+):(\d+)>/);
  const short = label.match(/:([\w~]{2,32}):/);
  const uni = label.match(/\p{Extended_Pictographic}️?/u);
  if (custom) {
    emoji = { id: custom[3], name: custom[2], animated: custom[1] === 'a' };
    label = label.replace(custom[0], '');
  } else if (short && findEmoji(guild, short[1])) {
    const e = findEmoji(guild, short[1]);
    emoji = { id: e.id, name: e.name, animated: e.animated };
    label = label.replace(short[0], '');
  } else if (uni) {
    emoji = { name: uni[0] };
    label = label.replace(uni[0], '');
  }
  label = label.trim() || 'Ticket';
  return { label, emoji };
}

module.exports = { emojify, fill, render, splitEmoji };
