module.exports = {
    name: 'setdesc',
    aliases: ['sdesc'],
    category: 'admin',
    description: 'Set the group description',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';

        if (!m.isGroup) {
            return m.reply('❌ This command only works in groups.');
        }
        if (!(m.isAdmin || m.isOwner || m.isDev)) {
            return m.reply('❌ This command is only for group admins.');
        }
        if (!m.isBotAdmin) {
            return m.reply('❌ I need to be a group admin to change the group description.');
        }

        const text = (args || []).join(' ').trim();
        if (!text) {
            return m.reply(`Usage: ${prefix}setdesc <text>`);
        }

        try {
            await m.react('📝');
            await sock.groupUpdateDescription(m.from, text);
            return m.reply('✅ Group description updated.');
        } catch (err) {
            console.error('Setdesc error:', err.message);
            return m.reply('❌ Failed to update the group description. Try again later.');
        }
    }
};
