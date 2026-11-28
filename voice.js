const { Events, ChannelType } = require('discord.js');
const store = require('./store');
const ui = require('./ui');
const { can } = require('./perms');

// Le bot rejoint un vocal (casque coupé) et y reste, même après un redémarrage
const voiceCfg = (guildId) => {
  const g = store.guild(guildId);
  g.voice ??= { channel: null };
  return g.voice;
};

function send(guild, channelId) {
  guild.shard.send({ op: 4, d: { guild_id: guild.id, channel_id: channelId, self_mute: true, self_deaf: true } });
}

function join(guild, channelId) {
  const ch = guild.channels.cache.get(channelId);
  if (!ch || (ch.type !== ChannelType.GuildVoice && ch.type !== ChannelType.GuildStageVoice)) return 'Ce n\'est pas un salon vocal.';
  if (!ch.permissionsFor(guild.members.me)?.has(['ViewChannel', 'Connect'])) return 'Je n\'ai pas la permission de rejoindre ce vocal.';
  voiceCfg(guild.id).channel = ch.id;
  store.save();
  send(guild, ch.id);
  return null;
}

function leave(guild) {
  voiceCfg(guild.id).channel = null;
  store.save();
  send(guild, null);
}

const fail = (message, t) => ui.temp(message.channel, ui.msg(message.guild.id, 'Erreur', t, ui.COLORS.error), 6000);

// !join [ID du vocal] : sans ID, le bot rejoint ton vocal
async function joinCommand(message, args) {
  if (!can(message.member, 'vocal')) return fail(message, 'Tu n\'as pas la permission.');
  const id = (args[0] || '').replace(/\D/g, '') || message.member.voice.channelId;
  if (!id) return fail(message, 'Utilisation : `!join ID_du_vocal`, ou va dans un vocal et fais `!join`.');
  const err = join(message.guild, id);
  if (err) return fail(message, err);
  message.channel.send(ui.msg(message.guild.id, 'Vocal', `Je suis dans <#${id}> et j'y reste.`, ui.COLORS.success));
}

async function leaveCommand(message) {
  if (!can(message.member, 'vocal')) return fail(message, 'Tu n\'as pas la permission.');
  leave(message.guild);
  message.channel.send(ui.msg(message.guild.id, 'Vocal', 'J\'ai quitté le vocal.', ui.COLORS.success));
}

function register(client) {
  // au démarrage : on remet le bot dans son vocal
  client.once(Events.ClientReady, () => {
    setTimeout(() => {
      for (const guild of client.guilds.cache.values()) {
        const id = voiceCfg(guild.id).channel;
        if (id && guild.channels.cache.has(id)) send(guild, id);
      }
    }, 5000);
  });
  // si on le déconnecte ou le déplace, il revient
  client.on(Events.VoiceStateUpdate, (oldS, newS) => {
    if (newS.id !== client.user.id) return;
    const want = voiceCfg(newS.guild.id).channel;
    if (want && newS.channelId !== want && newS.guild.channels.cache.has(want)) {
      setTimeout(() => send(newS.guild, want), 3000);
    }
  });
}

module.exports = { register, join, leave, voiceCfg, joinCommand, leaveCommand };
