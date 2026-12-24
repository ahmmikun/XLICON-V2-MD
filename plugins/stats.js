const os = require('os');
const menuLib = require('../lib/menu');

function formatSize(bytes) {
    const mb = bytes / (1024 * 1024);
    return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(2)} MB`;
}

module.exports = {
    name: 'stats',
    aliases: ['botstats'],
    category: 'general',
    description: 'Show bot and server stats',

    async execute(sock, m) {
        await m.react('📊');

        let groupCount = 0;
        try {
            const groups = await sock.groupFetchAllParticipating();
            groupCount = Object.keys(groups || {}).length;
        } catch {
            groupCount = 0;
        }

        const commandCount = menuLib.collectPlugins(global.pluginRegistry).length;
        const used = os.totalmem() - os.freemem();

        const text =
            `*BOT:*\n` +
            `- ${groupCount} Group Chats\n` +
            `- ${commandCount} Commands loaded\n` +
            `- Runtime: ${menuLib.formatUptime(process.uptime())}\n\n` +
            `*SERVER:*\n` +
            `- Platform: ${process.platform}\n` +
            `- Nodejs: ${process.version}\n` +
            `- Memory: ${formatSize(used)} / ${formatSize(os.totalmem())}`;

        return m.reply(text);
    }
};
