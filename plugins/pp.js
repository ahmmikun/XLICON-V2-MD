async function getCover(sock, jid) {
  const kids = n => Array.isArray(n?.content) ? n.content : [];
  const find = (n, tag) => kids(n).find(x => x.tag === tag);
  const res = await sock.query({
    tag: 'iq',
    attrs: { to: 's.whatsapp.net', xmlns: 'w:biz', type: 'get' },
    content: [{ tag: 'business_profile', attrs: { v: '244' },
      content: [{ tag: 'profile', attrs: { jid } }] }]
  }).catch(() => null);
  const node = find(kids(find(res, 'business_profile'))[0], 'cover_photo');
  const url = node?.content && !Array.isArray(node.content) ? Buffer.from(node.content).toString() : null;
  return url?.startsWith('http') ? url : null;
}

module.exports = {
  name: 'profilepic',
  description: 'Get profile picture',
  aliases: ['pp', 'dp'],
  tags: ['tools'],
  command: /^\.?(profilepic|pp|dp)\b/i,

  async execute(sock, m) {
    try {
      await m.react('🖼️');

      const mentioned = m.message?.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
      const jid = mentioned || m.quoted?.key?.participant || m.sender;

      const pp = await sock.profilePictureUrl(jid, 'image')
        .catch(() => sock.profilePictureUrl(jid, 'preview'))
        .catch(() => null);
      const cover = await getCover(sock, jid);
      const urls = [pp, cover].filter(Boolean);
      if (!urls.length) return await m.reply('No picture available.');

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

      if (urls.length === 1) {
        return await sock.sendMessage(m.from,
          { image: { url: urls[0] }, caption: pp ? 'Profile picture' : 'Cover photo', contextInfo },
          { quoted });
      }

      const B = require('@whiskeysockets/baileys');
      const album = B.generateWAMessageFromContent(m.from,
        { albumMessage: { expectedImageCount: urls.length, expectedVideoCount: 0 } },
        { userJid: sock.user.id, quoted });
      await sock.relayMessage(m.from, album.message, { messageId: album.key.id });

      for (const [i, url] of urls.entries()) {
        const { imageMessage } = await B.prepareWAMessageMedia(
          { image: { url } }, { upload: sock.waUploadToServer });
        imageMessage.caption = i === 0 ? 'Profile picture' : 'Cover photo';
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
      await m.reply('Failed to fetch profile picture.');
    }
  }
};
