module.exports = {
    name: 'toimg',
    aliases: ['toimage'],
    category: 'tools',
    description: 'Convert a quoted sticker to an image',

    async execute(sock, m) {
        const prefix = global.BOT_PREFIX || '.';

        if (!m.quoted?.isMedia || m.quoted.mimetype !== 'image/webp') {
            return m.reply(`Reply to a sticker with ${prefix}toimg`);
        }

        try {
            await m.react('🖼️');
            const sharp = require('sharp');
            const buffer = await m.quoted.download();
            const png = await sharp(buffer).png().toBuffer();
            return m.reply(png, { caption: '✅ Sticker converted to image' });
        } catch (err) {
            console.error('Toimg error:', err.message);
            return m.reply('❌ Failed to convert the sticker. Try again later.');
        }
    }
};
