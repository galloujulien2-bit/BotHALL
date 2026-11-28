const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags,
  Events
} = require('discord.js');
const store = require('./store');
const ui = require('./ui');
const { emojify, splitEmoji } = require('./format');
const fs = require('fs');
const path = require('path');
const { MediaGalleryBuilder, MediaGalleryItemBuilder, ContainerBuilder } = require('discord.js');

const BANNER = path.join(__dirname, '..', 'assets', 'ticket_support.gif');

const { COLORS } = ui;
const P = PermissionFlagsBits;

const row = (...c) => new ActionRowBuilder().addComponents(...c);
const btn = (id, label, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(id).setLabel(label).setStyle(style);

// Message d'ouverture des tickets (boutons ou menu déroulant selon le panel)
function panelPayload(guild) {
  const t = store.guild(guild.id).ticket;
  if (!t.types.length) return null;
  let rows;
  if (t.mode === 'select') {
    rows = [
      row(
        new StringSelectMenuBuilder()
          .setCustomId('t:select')
          .setPlaceholder('Choisis une catégorie')
          .addOptions(
            t.types.map((name, idx) => {
              const { label, emoji } = splitEmoji(guild, name);
              return emoji ? { label, value: String(idx), emoji } : { label, value: String(idx) };
            })
          )
      )
    ];
  } else {
    const buttons = t.types.map((name, idx) => {
      const { label, emoji } = splitEmoji(guild, name);
      const b = btn(`t:open:${idx}`, label, ButtonStyle.Primary);
      return emoji ? b.setEmoji(emoji) : b;
    });
    rows = [];
    for (let k = 0; k < buttons.length; k += 5) rows.push(row(...buttons.slice(k, k + 5)));
  }
  const payload = ui.msg(guild.id, emojify(guild, t.title), emojify(guild, t.description), COLORS.main, rows);
  // GIF animé en haut du panel (assets/ticket_support.gif)
  if (fs.existsSync(BANNER) && payload.components?.[0] instanceof ContainerBuilder) {
    const container = payload.components[0];
    container.components.unshift(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL('attachment://ticket_support.gif')));
    payload.files = [{ attachment: BANNER, name: 'ticket_support.gif' }];
  } else if (fs.existsSync(BANNER)) {
    payload.files = [{ attachment: BANNER, name: 'ticket_support.gif' }];
  }
  return payload;
}

function isStaff(member) {
  if (store.isOwner(member.id) || member.id === member.guild.ownerId) return true;
  const staff = store.guild(member.guild.id).ticket.staff;
  return Boolean(staff && member.roles.cache.has(staff));
}

async function open(i, idx, answer) {
  const guild = i.guild;
  const t = store.guild(guild.id).ticket;
  const type = t.types[idx];
  if (!type) return answer('Ce type de ticket n\'existe plus.');

  const already = Object.entries(store.data.tickets).find(
    ([cid, tk]) => tk.guild === guild.id && tk.owner === i.user.id && guild.channels.cache.has(cid)
  );
  if (already) return answer(`Tu as déjà un ticket ouvert : <#${already[0]}>`);

  const overwrites = [
    { id: guild.roles.everyone.id, deny: [P.ViewChannel] },
    { id: i.user.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles] },
    { id: i.client.user.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.ManageChannels] }
  ];
  if (t.staff && guild.roles.cache.has(t.staff)) {
    overwrites.push({ id: t.staff, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles] });
  }
  // même catégorie que le salon du panel ticket, sinon celle choisie dans le !panel
  const cat = guild.channels.cache.get(i.channel?.parentId) ?? guild.channels.cache.get(t.category);
  const name = `ticket-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 90);

  let channel;
  try {
    channel = await guild.channels.create({
      name,
      type: ChannelType.GuildText,
      parent: cat?.type === ChannelType.GuildCategory ? cat.id : null,
      permissionOverwrites: overwrites,
      topic: `Ticket de ${i.user.username} · ${type}`
    });
  } catch {
    return answer('Impossible de créer le ticket (permissions du bot).');
  }

  store.data.tickets[channel.id] = { guild: guild.id, owner: i.user.id, type, claimed: null, opened: Date.now() };
  store.save();

  const ping = await channel.send(`${i.user}${t.staff ? ` <@&${t.staff}>` : ''}`).catch(() => null);
  if (ping) setTimeout(() => ping.delete().catch(() => {}), 1500);

  await channel.send(
    ui.msg(
      guild.id,
      emojify(guild, `Ticket · ${type}`),
      `${i.user}, ton ticket est ouvert.\nExplique ta demande, le staff va te répondre.`,
      COLORS.main,
      [row(btn('t:claim', 'Prendre en charge', ButtonStyle.Primary), btn('t:close', 'Fermer', ButtonStyle.Danger))]
    )
  );

  answer(`Ton ticket est ouvert : ${channel}`);
  ui.log(guild, 'Ticket ouvert', `${i.user} · ${type}\n${channel}`, COLORS.success);
}

async function handle(i) {
  const action = i.customId.split(':')[1];

  // Ouverture
  if (action === 'open' || action === 'select') {
    let answer;
    if (action === 'select') {
      await i.update(panelPayload(i.guild) ?? {}).catch(() => {});
      answer = (content) => i.followUp({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
    } else {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      answer = (content) => i.editReply({ content }).catch(() => {});
    }
    const idx = Number(action === 'select' ? i.values[0] : i.customId.split(':')[2]);
    return open(i, idx, answer);
  }

  const tk = store.data.tickets[i.channelId];
  if (!tk) return i.reply({ content: 'Ce ticket n\'existe plus.', flags: MessageFlags.Ephemeral });

  if (action === 'claim') {
    if (!isStaff(i.member)) return i.reply({ content: 'Réservé au staff.', flags: MessageFlags.Ephemeral });
    if (tk.claimed) return i.reply({ content: `Déjà pris en charge par <@${tk.claimed}>.`, flags: MessageFlags.Ephemeral });
    tk.claimed = i.user.id;
    store.save();
    return i.reply(ui.msg(i.guildId, 'Ticket pris en charge', `${i.user} s'occupe de ce ticket.`, COLORS.success));
  }

  if (action === 'close') {
    if (i.user.id !== tk.owner && !isStaff(i.member)) {
      return i.reply({ content: 'Tu ne peux pas fermer ce ticket.', flags: MessageFlags.Ephemeral });
    }
    await i.reply(ui.msg(i.guildId, 'Fermeture', 'Le ticket se ferme dans 5 secondes.', COLORS.error));
    delete store.data.tickets[i.channelId];
    store.save();
    ui.log(i.guild, 'Ticket fermé', `Ticket de <@${tk.owner}> · ${tk.type}\n-# Fermé par ${i.user}`, COLORS.warn);
    setTimeout(() => i.channel.delete('Ticket fermé').catch(() => {}), 5000);
  }
}

function register(client) {
  client.on(Events.ChannelDelete, (channel) => {
    if (store.data.tickets[channel.id]) {
      delete store.data.tickets[channel.id];
      store.save();
    }
  });
}

module.exports = { panelPayload, handle, register };
