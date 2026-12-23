module.exports = {
    name: 'blur',
    category: 'tools',
    description: 'Blur a quoted image',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';

        const isImage = m.isMedia && m.mediaType === 'image';
        const quotedImage = m.quoted?.isMedia && m.quoted.mediaType === 'image';
        if (!isImage && !quotedImage) {
            return m.reply(`Reply to an image with ${prefix}blur, or send an image with caption ${prefix}blur`);
        }

        const level = Math.min(Math.max(parseInt(args?.[0]) || 5, 1), 50);

        try {
            await m.react('🌫️');
            const sharp = require('sharp');
            const buffer = isImage ? await m.download() : await m.quoted.download();
            const blurred = await sharp(buffer).blur(level).jpeg({ quality: 85 }).toBuffer();
            return m.reply(blurred);
        } catch (err) {
            console.error('Blur error:', err.message);
            return m.reply("❌ Couldn't blur the image. Try again later.");
        }
    }
};
