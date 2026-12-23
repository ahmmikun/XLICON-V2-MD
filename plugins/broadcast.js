module.exports = {
    name: 'broadcast',
    aliases: ['bc'],
    category: 'owner',
    description: 'Send a message to all groups the bot is in (owner only)',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';

        if (!(m.isOwner || m.isDev)) {
            return m.reply('❌ Owner only command!');
        }

        const text = (args || []).join(' ').trim() || m.quoted?.body || '';
        if (!text) {
            return m.reply(`Usage: ${prefix}broadcast <message> (or reply to a message with ${prefix}broadcast)`);
        }

        try {
            await m.react('📢');

            const groups = await sock.groupFetchAllParticipating();
            const groupIds = Object.keys(groups || {});
            if (!groupIds.length) {
                return m.reply('❌ The bot is not in any groups.');
            }

            await m.reply(`📢 Broadcasting to ${groupIds.length} group(s)...`);

            let sent = 0;
            let failed = 0;
            for (const groupId of groupIds) {
                try {
                    await sock.sendMessage(groupId, { text });
                    sent += 1;
                } catch {
                    failed += 1;
                }
                // Pace sends a little so WhatsApp does not rate-limit the bot.
                await new Promise((resolve) => setTimeout(resolve, 300));
            }

            return m.reply(`✅ Broadcast done.\nSent: ${sent}\nFailed: ${failed}`);
        } catch (err) {
            console.error('Broadcast error:', err.message);
            return m.reply('❌ Broadcast failed. Try again later.');
        }
    }
};
