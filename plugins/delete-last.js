const OWNERS = ['25770239992037@lid', '233533763772@s.whatsapp.net'];
const store = new Map();

module.exports = {
  name: 'delete',
  description: 'Delete last messages',
  aliases: ['del', 'purge'],
  tags: ['group'],
  command: /^\.?(del|purge)\b/i,

  async onMessage(sock, m) {
    if (!m.key?.id || m.message?.protocolMessage || m.message?.reactionMessage) return;
    const list = store.get(m.from) || [];
    list.push(m.key);
    if (list.length > 100) list.shift();
    store.set(m.from, list);
  },

  async execute(sock, m) {
    try {
      const args = m.body.trim().split(/\s+/).slice(1);
      let count = 1;
      let target = m.from;

      for (const arg of args) {
        const link = arg.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
        if (link) {
          const info = await sock.groupGetInviteInfo(link[1]).catch(() => null);
          if (!info?.id) return await m.reply('Invalid group link.');
          target = info.id;
        } else if (arg.endsWith('@g.us')) {
          target = arg;
        } else if (/^\d+$/.test(arg)) {
          count = Math.max(1, Math.min(Number(arg), 50));
        }
      }

      let allowed = OWNERS.includes(m.sender) || m.key.fromMe;
      if (!allowed && target.endsWith('@g.us')) {
        const meta = await sock.groupMetadata(target).catch(() => null);
        allowed = meta?.participants.some(p =>
          p.admin && [p.id, p.lid, p.phoneNumber].includes(m.sender));
      }
      if (!allowed) return;

      const ctx = m.message?.extendedTextMessage?.contextInfo;
      const who = ctx?.mentionedJid?.[0] || ctx?.participant;

      const list = (store.get(target) || []).filter(k => k.id !== m.key.id);
      const targets = list
        .filter(k => !who || [k.participant, k.participantAlt].includes(who))
        .slice(-count);

      if (!targets.length) return await m.reply('No matching saved messages for that chat.');

      let done = 0;
      for (const key of targets) {
        try {
          await sock.sendMessage(target, { delete: key });
          done++;
        } catch (e) {
          console.error('Delete failed:', e.message);
        }
        await new Promise(r => setTimeout(r, 800));
      }

      const remaining = (store.get(target) || []).filter(k => !targets.includes(k));
      store.set(target, remaining);
      await m.reply(`Delete sent for ${done}/${targets.length}`);
    } catch (err) {
      console.error('Delete command error:', err);
    }
  }
};
