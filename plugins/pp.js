const kids = n => Array.isArray(n?.content) ? n.content : [];
const find = (n, tag) => kids(n).find(x => x.tag === tag);
const val = n => n?.content && !Array.isArray(n.content) ? Buffer.from(n.content).toString() : '-';

async function getInfo(sock, m, id) {
  const meta = m.from.endsWith('@g.us') ? await sock.groupMetadata(m.from) : null;
  const p = meta?.participants.find(x => [x.id, x.lid, x.phoneNumber].includes(id));
  const pn = p?.phoneNumber || (id.endsWith('@s.whatsapp.net') ? id : null);
  const number = pn?.split('@')[0].split(':')[0];
  const bio = (await sock.fetchStatus(id).catch(() => []))?.[0]?.status;

  const res = await sock.query({
    tag: 'iq',
    attrs: { to: 's.whatsapp.net', xmlns: 'w:biz', type: 'get' },
    content: [{ tag: 'business_profile', attrs: { v: '244' },
      content: [{ tag: 'profile', attrs: { jid: id } }] }]
  }).catch(() => null);
  const biz = kids(find(res, 'business_profile'))[0];

  let text = `*User Info*\nNumber: ${number ? '+' + number : 'hidden'}\nID: ${id}\nBio: ${bio?.status || 'unavailable'}`;
  if (biz) {
    const opt = find(biz, 'profile_options');
    const hours = find(biz, 'business_hours');
    text += `\n\n_Business Details_
Description: ${val(find(biz, 'description'))}
Category: ${kids(find(biz, 'categories')).map(val).join(', ') || '-'}
Email: ${val(find(biz, 'email'))}
Website: ${val(find(biz, 'website'))}
Member: ${val(find(biz, 'member_since_text'))}
Cart Enabled: ${val(find(opt, 'cart_enabled'))}
Timezone: ${hours?.attrs?.timezone || '-'}`;
    for (const h of kids(hours)) text += `\n${h.attrs.day_of_week}: ${h.attrs.mode}`;
  }
  if (number) text += `\n\nhttps://wa.me/${number}`;

  const coverNode = find(biz, 'cover_photo');
  const cover = coverNode ? val(coverNode) : null;
  return { text, pn, cover: cover?.startsWith('http') ? cover : null };
}

module.exports = {
  name: 'profilepic',
  description: 'Profile picture and user info',
  aliases: ['pp', 'dp', 'whois'],
  tags: ['tools'],
  command: /^\.?(profilepic|pp|dp|whois)\b/i,

  async execute(sock, m) {
    try {
      await m.react('🖼️');

      const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
      const jid = mentioned || m.quoted?.key?.participant || m.sender;
      const { text, pn, cover } = await getInfo(sock, m, jid);

      const pp = await sock.profilePictureUrl(pn || jid, 'image')
        .catch(() => sock.profilePictureUrl(pn || jid, 'preview'))
        .catch(() => null);
      const urls = [pp, cover].filter(Boolean);

      const quoted = m.quoted || {
        key: { remoteJid: m.from, fromMe: false, id: m.id, participant: m.sender },
        message: { extendedTextMessage: { text: m.body } }
      };
      const contextInfo = {
        forwardedNewsletterMessageInfo: {
          newsletterJid: '120363230794474148@newsletter',
          newsletterName: '𝘈𝘉-𝘡𝘛𝘌𝘊𝘏🇬🇭「 𝙏𝙞𝙢𝙚 - 𝙏𝙞𝙢𝙚𝙡𝙚𝙨𝙨 」'
        },
        isForwarded: true
      };

      if (urls.length < 2) {
        return await sock.sendMessage(m.from, urls[0]
          ? { image: { url: urls[0] }, caption: text, contextInfo }
          : { text, contextInfo }, { quoted });
      }

      const B = require('@whiskeysockets/baileys');
      const album = B.generateWAMessageFromContent(m.from,
        { albumMessage: { expectedImageCount: urls.length, expectedVideoCount: 0 } },
        { userJid: sock.user.id, quoted });
      await sock.relayMessage(m.from, album.message, { messageId: album.key.id });

      for (const [i, url] of urls.entries()) {
        const { imageMessage } = await B.prepareWAMessageMedia(
          { image: { url } }, { upload: sock.waUploadToServer });
        imageMessage.caption = i === 0 ? text : 'Cover photo';
        imageMessage.contextInfo = contextInfo;

        const msg = B.generateWAMessageFromContent(m.from, {
          imageMessage,
          messageContextInfo: { messageAssociation: {
            associationType: B.proto.MessageAssociation.AssociationType.MEDIA_ALBUM,
            parentMessageKey: album.key
          } }
        }, { userJid: sock.user.id });
        await sock.relayMessage(m.from, msg.message, { messageId: msg.key.id });
      }
    } catch (err) {
      console.error('Profile pic error:', err);
      await m.reply('Failed to fetch profile.');
    }
  }
};
