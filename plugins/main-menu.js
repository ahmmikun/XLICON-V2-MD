const axios = require('axios');
const menuLib = require('../lib/menu');

const IMAGE_CACHE_TTL = 10 * 60 * 1000;
let cachedImage = null;
let cachedAt = 0;

async function loadMenuImage() {
    if (!global.menuImage) return null;
    if (cachedImage && Date.now() - cachedAt < IMAGE_CACHE_TTL) return cachedImage;
    const { data } = await axios.get(global.menuImage, {
        responseType: 'arraybuffer',
        timeout: 5000,
    });
    cachedImage = Buffer.from(data);
    cachedAt = Date.now();
    return cachedImage;
}

module.exports = {
    name: 'menu',
    description: 'Show available bot commands',
    aliases: ['help', 'cmdlist', 'commands'],

    async execute(sock, m) {
        await m.react('✔️');

        const prefix = global.BOT_PREFIX || '.';
        const now = new Date();

        const date = now.toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Africa/Accra'
        });

        const time = now.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
            timeZone: 'Africa/Accra'
        });

        const opts = {
            prefix,
            user: m.pushName || m.sender?.split('@')[0] || 'User',
            ownerName: global.ownerName || 'ABZTECH',
            founder: 'ahmmikun',
            date,
            time: `${time} (GMT)`,
            uptime: menuLib.formatUptime(process.uptime()),
            isOwner: !!(m.isOwner || m.isDev),
        };

        const plugins = menuLib.registryPlugins();
        const menuText = menuLib.buildMenuText(plugins, opts);

        try {
            const imageBuffer = await loadMenuImage();
            if (!imageBuffer) throw new Error('no menu image configured');

            // Image captions are capped at ~1024 chars, so the banner only
            // carries the header; the full menu follows as its own message.
            await m.reply(imageBuffer, {
                caption: menuLib.buildMenuCaption(plugins, opts)
            });
            await m.reply(menuText);
        } catch (err) {
            console.error('Menu image failed, sending text only:', err.message);
            await m.reply(menuText);
        }
    }
};
