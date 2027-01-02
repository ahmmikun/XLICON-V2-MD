const OWNERS = ['25770239992037@lid', '233533763772@s.whatsapp.net'];
const store = new Map();

module.exports = {
  name: 'delete',
  description: 'Delete recent messages',
  aliases: ['del', 'purge'],
  tags: ['group'],
  command: /^\.?(del|purge)\b/i,

  async onMessage(sock, m) {
    if (!m.key?.id || m.message?.protocolMessage || m.message?.reactionMessage) return;
    const list = store.get(m.from) || [];
    list.push({ key: m.key, ts: Date.now() });
    if (list.length > 300) list.shift();
    store.set(m.from, list);
  },

  async execute(sock, m) {
    try {
      const args = m.body.trim().split(/\s+/).slice(1);
      let windowMs = 5 * 60 * 1000; // default 5 minutes
      let count = Infinity;
      let target = m.from;

      for (const arg of args) {
        const link = arg.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
        const time = arg.match(/^(\d+)(m|h)$/i);
        if (link) {
          const info = await sock.groupGetInviteInfo(link[1]).catch(() => null);
          if (!info?.id) return await m.reply('Invalid group link.');
          target = info.id;
        } else if (arg.endsWith('@g.us')) {
          target = arg;
        } else if (time) {
          const n = Number(time[1]);
          windowMs = time[2].toLowerCase() === 'h' ? n * 60 * 60 * 1000 : n * 60 * 1000;
        } else if (/^\d+$/.test(arg)) {
          count = Math.max(1, Math.min(Number(arg), 200));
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
      const cutoff = Date.now() - windowMs;

      const list = (store.get(target) || []).filter(e => e.key.id !== m.key.id);
      let matches = list.filter(e =>
        e.ts >= cutoff && (!who || [e.key.participant, e.key.participantAlt].includes(who)));
      if (count !== Infinity) matches = matches.slice(-count);

      const seen = new Set();
      matches = matches.filter(e => {
        if (seen.has(e.key.id)) return false;
        seen.add(e.key.id);
        return true;
      });

      if (!matches.length) return await m.reply('No matching saved messages in that window.');

      let done = 0;
      const failures = [];
      for (const e of matches) {
        try {
          await sock.sendMessage(target, { delete: e.key });
          done++;
        } catch (err) {
          failures.push(`${e.key.id}: ${err.message}`);
          console.error('Delete failed:', e.key.id, err.message);
        }
        await new Promise(r => setTimeout(r, 800));
      }

      store.set(target, list.filter(e => !matches.includes(e)));
      await m.reply(
        `Delete sent for ${done}/${matches.length}` +
        (failures.length ? `\nFailed:\n${failures.join('\n')}` : '')
      );
      await sock.sendMessage(target, { delete: m.key }).catch(() => {});
    } catch (err) {
      console.error('Delete command error:', err);
    }
  }
};
