const pix = require('pixcore');

module.exports = {
    name: 'alive',
    description: 'Check if the bot is alive',
    aliases: [],
    tags: ['main'],
    command: /^(alive)$/i,

    async execute(sock, m) {
        try {
            await m.react('⚡');
            const width = 300;
            const height = 300;

            const imageResponse = await fetch('https://i.ibb.co/BVmdwyv8/IMG-20260417-WA0030.jpg');
            const imageBuffer = await imageResponse.arrayBuffer();

            const img = await pix.read(Buffer.from(imageBuffer));
            const resized = await img.resize(width, height, { fit: 'cover' });
            const thumb = await resized.toBuffer({ format: 'jpeg', quality: 40 });

            const audioUrl = 'https://sam-cdn.zone.id/files/ATXER2HdwD.mp4';
            const audioResponse = await fetch(audioUrl);
            const audioBuffer = await audioResponse.arrayBuffer();

            const fakeQuoted = {
                key: {
                    remoteJid: m.from,
                    fromMe: false,
                    participant: m.sender,
                    id: 'fakeid123'
                },
                message: {
                    imageMessage: {
                        mimetype: 'image/jpeg',
                        jpegThumbnail: thumb,
                        caption: 'i am alive'
                    }
                }
            };

            await sock.sendMessage(m.from, {
                audio: Buffer.from(audioBuffer),
                mimetype: 'audio/mp4',
                ptt: false
            }, { quoted: fakeQuoted });

        } catch (err) {
            console.error('❌ Alive plugin error:', err);
        }
    },
};
