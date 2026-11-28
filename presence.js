const { ActivityType } = require('discord.js');
const store = require('./store');

const STATUS = { online: 'En ligne', idle: 'Absent', dnd: 'Ne pas déranger', invisible: 'Invisible' };
const STREAM_URL = 'https://www.twitch.tv/discord';

function settings() {
  const d = store.data;
  d.bot ??= {};
  const defaults = { status: 'online', stream: false, text: '!help' };
  for (const [k, v] of Object.entries(defaults)) d.bot[k] ??= v;
  return d.bot;
}

// Fake stream = statut violet "en live". Sinon le texte s'affiche en statut perso.
function apply(client) {
  const b = settings();
  let activities = [];
  if (b.stream) {
    activities = [{ name: b.text || 'En live', type: ActivityType.Streaming, url: STREAM_URL }];
  } else if (b.text) {
    activities = [{ name: 'Statut', state: b.text, type: ActivityType.Custom }];
  }
  client.user.setPresence({ status: b.status, activities });
}

module.exports = { STATUS, settings, apply };
