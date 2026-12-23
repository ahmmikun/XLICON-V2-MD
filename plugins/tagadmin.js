module.exports = {
    name: 'tagadmin',
    aliases: ['adminlist', 'mentionadmin'],
    category: 'group',
    description: 'Mention all group admins',

    async execute(sock, m) {
        if (!m.isGroup) {
            return m.reply('❌ This command only works in groups.');
        }

        try {
            await m.react('👑');

            let participants = m.groupMetadata?.participants || [];
            if (!participants.length) {
                const metadata = await sock.groupMetadata(m.from);
                participants = metadata?.participants || [];
            }

            const admins = participants
                .filter((p) => p.admin)
                .map((p) => p.id || p.jid || p.lid || p.phoneNumber)
                .filter(Boolean);

            if (!admins.length) {
                return m.reply('❌ No admins found in this group.');
            }

            const text = `👑 *Admins* (${admins.length}) :\n\n` +
                admins.map((a) => `@${String(a).split('@')[0].split(':')[0]}`).join('\n');

            return sock.sendMessage(m.from, { text, mentions: admins });
        } catch (err) {
            console.error('Tagadmin error:', err.message);
            return m.reply('❌ Failed to load the admin list. Try again later.');
        }
    }
};
