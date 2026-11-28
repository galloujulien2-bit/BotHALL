const {
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  FileBuilder,
  MessageFlags
} = require('discord.js');
const { COLORS, text, sep, footer } = require('./ui');

const IMAGE_EXT = /\.(png|jpe?g|gif|webp)$/i;
const IMAGE_LINK = /https?:\/\/[^\s<>]+?\.(?:png|jpe?g|gif|webp)(?:\?[^\s<>]*)?(?=\s|$)/gi;

// Télécharge une seule fois les pièces jointes pour pouvoir les renvoyer à chaque MP
async function load(attachments) {
  const out = [];
  for (const a of attachments?.values?.() ?? []) {
    try {
      const res = await fetch(a.url);
      const buffer = Buffer.from(await res.arrayBuffer());
      const name = a.name.replace(/[^\w.-]/g, '_');
      out.push({ buffer, name, image: IMAGE_EXT.test(name) });
    } catch {
      // pièce jointe ignorée si le téléchargement échoue
    }
  }
  return out;
}

const imageLinks = (body) => [...new Set((body || '').match(IMAGE_LINK) || [])];

// Construit un message propre : texte tel quel (gras, liens, retours à la ligne) + images + fichiers
function build({ title, body, embed, files = [], links = [], color = COLORS.main, allowedMentions }) {
  const attach = files.map((f) => ({ attachment: f.buffer, name: f.name }));
  const images = [...files.filter((f) => f.image).map((f) => `attachment://${f.name}`), ...links].slice(0, 10);
  const others = files.filter((f) => !f.image);

  if (!embed) {
    const content = [title ? `**${title}**` : null, body || null, ...links.filter((l) => !(body || '').includes(l))].filter(Boolean).join('\n');
    return { content: content || undefined, files: attach, allowedMentions };
  }

  const c = new ContainerBuilder().setAccentColor(color);
  if (title) c.addTextDisplayComponents(text(`### ${title}`));
  if (title && body) c.addSeparatorComponents(sep());
  if (body) c.addTextDisplayComponents(text(body.slice(0, 3900)));
  if (images.length) {
    c.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(...images.map((url) => new MediaGalleryItemBuilder().setURL(url)))
    );
  }
  for (const f of others) c.addFileComponents(new FileBuilder().setURL(`attachment://${f.name}`));
  footer(c);
  return { components: [c], files: attach, flags: MessageFlags.IsComponentsV2, allowedMentions };
}

module.exports = { load, imageLinks, build };
