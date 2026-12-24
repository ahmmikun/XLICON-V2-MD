module.exports = {
    name: 'remind',
    aliases: ['reminder'],
    category: 'tools',
    description: 'Set a reminder for yourself',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';

        const match = (args || []).join(' ').match(/^(\d+)\s*(s|m|h|d)?\s+(.+)/i);
        if (!match) {
            return m.reply(`Usage: ${prefix}remind 10m drink water\nUnits: s (seconds), m (minutes), h (hours), d (days). Default unit is minutes.`);
        }

        const [, n, unitRaw, what] = match;
        const unit = (unitRaw || 'm').toLowerCase();
        const mult = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[unit] || 60000;
        const ms = Number(n) * mult;

        if (!ms || ms > 7 * 86400000) {
            return m.reply('❌ Time must be between 1 second and 7 days.');
        }

        await m.react('⏰');
        await m.reply(`⏰ Reminder set in *${n}${unit}*: ${what}\n_(Reminders are lost if the bot restarts.)_`);

        setTimeout(() => {
            sock.sendMessage(m.from, {
                text: `⏰ *Reminder:* ${what}`,
                mentions: [m.sender],
            }).catch(() => {});
        }, ms);
    }
};
