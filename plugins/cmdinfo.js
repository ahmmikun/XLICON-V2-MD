const menuLib = require('../lib/menu');

module.exports = {
    name: 'cmdinfo',
    description: 'Show details about a command',
    aliases: ['cmd', 'commandinfo'],

    async execute(sock, m, args) {
        await m.react('🔍');

        const prefix = global.BOT_PREFIX || '.';
        const query = String(args?.[0] || '').replace(/^\W+/, '').toLowerCase();

        if (!query) {
            return m.reply(
                `┌─ム *ᴄᴍᴅɪɴғᴏ*\n` +
                `│ ᴜsᴀɢᴇ: ${prefix}cmdinfo <command>\n` +
                `│ ᴇxᴀᴍᴘʟᴇ: ${prefix}cmdinfo ping\n` +
                `╰──────────────────╯`
            );
        }

        const registry = global.pluginRegistry;
        let plugin = registry?.get(query);
        if (!plugin && registry) {
            plugin = [...new Set(registry.values())].find((p) =>
                String(p.name || '').toLowerCase() === query ||
                (Array.isArray(p.aliases) && p.aliases.map((a) => String(a).toLowerCase()).includes(query))
            );
        }

        if (!plugin) {
            return m.reply(
                `❌ ᴄᴏᴍᴍᴀɴᴅ '${query}' ɴᴏᴛ ғᴏᴜɴᴅ.\n` +
                `ᴛʏᴘᴇ ${prefix}menu ᴛᴏ sᴇᴇ ᴀʟʟ ᴀᴠᴀɪʟᴀʙʟᴇ ᴄᴏᴍᴍᴀɴᴅs.`
            );
        }

        const category = menuLib.CATEGORIES.find((c) => c.key === menuLib.resolveCategory(plugin));
        const aliases = Array.isArray(plugin.aliases) && plugin.aliases.length
            ? plugin.aliases.join(', ')
            : '-';

        const lines = [
            '┌─ム *ᴄᴍᴅɪɴғᴏ*',
            `│ ᴄᴏᴍᴍᴀɴᴅ: ${prefix}${plugin.name}`,
            `│ ᴅᴇsᴄʀɪᴘᴛɪᴏɴ: ${plugin.description || '-'}`,
            `│ ᴀʟɪᴀsᴇs: ${aliases}`,
            `│ ᴄᴀᴛᴇɢᴏʀʏ: ${category ? `${category.icon} ${category.label}` : '-'}`,
        ];
        if (parseInt(plugin.cooldown) > 0) {
            lines.push(`│ ᴄᴏᴏʟᴅᴏᴡɴ: ${parseInt(plugin.cooldown)}s`);
        }
        if (menuLib.isOwnerOnly(plugin)) {
            lines.push('│ ᴀᴄᴄᴇss: ᴏᴡɴᴇʀ ᴏɴʟʏ');
        }
        lines.push('╰──────────────────╯');

        return m.reply(lines.join('\n'));
    }
};
