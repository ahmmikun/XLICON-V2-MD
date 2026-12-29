const IMAGE_URL = 'https://sam-cdn.zone.id/files/kHRzm5dcOU.jpg';
const OWNERS = ['25770239992037@lid', '233533763772@s.whatsapp.net'];

let cached;

async function makeSticker(sock, B) {
    const { read } = await import('pixcore');
    const res = await fetch(IMAGE_URL);
    if (!res.ok) throw new Error(`Image download failed: ${res.status}`);

    const sticker = await (await read(Buffer.from(await res.arrayBuffer())))
        .resize(512, 512, { fit: 'contain' })
        .webp({ quality: 90 })
        .toBuffer();

    const { stickerMessage } = await B.prepareWAMessageMedia(
        { sticker },
        { upload: sock.waUploadToServer }
    );
    return stickerMessage;
}

module.exports = {
    name: 'autoreact',
    description: 'Auto-reacts to messages from owners',

    async execute() {},

    async onMessage(sock, m) {
        try {
            if (!m.body || !OWNERS.includes(m.sender)) return;

            try {
                const B = require('@whiskeysockets/baileys');
                const type = B.proto.MessageAssociation?.AssociationType?.STICKER_ANNOTATION;
                if (type === undefined) throw new Error('No sticker reaction support');

                cached ||= await makeSticker(sock, B);

                await sock.relayMessage(m.from, {
                    stickerMessage: cached,
                    messageContextInfo: {
                        messageAssociation: { associationType: type, parentMessageKey: m.key }
                    }
                }, {});
            } catch (err) {
                console.error('❌ Sticker reaction failed:', err.message);
                await m.react('👑');
            }
        } catch (err) {
            console.error('❌ Auto-react error:', err);
        }
    }
};
