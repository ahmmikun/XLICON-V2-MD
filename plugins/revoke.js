module.exports = {
    name: 'revoke',
    aliases: ['voke', 'newlink'],
    category: 'admin',
    description: 'Reset the group invite link',

    async execute(sock, m) {
        if (!m.isGroup) {
            return m.reply('❌ This command only works in groups.');
        }
        if (!(m.isAdmin || m.isOwner || m.isDev)) {
            return m.reply('❌ This command is only for group admins.');
        }
        if (!m.isBotAdmin) {
            return m.reply('❌ I need to be a group admin to reset the invite link.');
        }

        try {
            await m.react('🔗');
            const code = await sock.groupRevokeInvite(m.from);
            return m.reply(`🔗 New group invite link:\nhttps://chat.whatsapp.com/${code}`);
        } catch (err) {
            console.error('Revoke error:', err.message);
            return m.reply('❌ Failed to reset the invite link. Try again later.');
        }
    }
};
