function sendCard(sock, B, jid, number, name) {
    const biz = `${number}@s.whatsapp.net`;
    const about = 'ABZTECH MAIN OWNER';
    const vcard = ['BEGIN:VCARD', 'VERSION:3.0', `N:;${name};;;`, `FN:${name}`,
        `TEL;waid=${number}:+${number}`, `X-WA-BIZ-DESCRIPTION:${about}`,
        `X-WA-BIZ-NAME:${name}`, 'END:VCARD'].join('\n');

    const types = [1,2,3,4,5,6,7,8,9,10,11,12];
    const native = !!B.proto.ContextInfo?.fields?.businessInteractionPills;
    const contextInfo = native ? { businessInteractionPills: {
        businessJid: biz, entryPoint: 2, pills: types.map(pillType => ({ pillType }))
    } } : {};
    const orig = B.proto.ContextInfo.encode;

    if (!native) {
        const v = n => { const a = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; a.push(b); } while (n); return Buffer.from(a); };
        const f = (n, b) => Buffer.concat([v(n * 8 + 2), v(b.length), b]);
        const e = (n, x) => Buffer.concat([v(n * 8), v(x)]);
        const pills = Buffer.concat([f(1, Buffer.from(biz)), ...types.map(x => f(2, e(1, x))), e(3, 2)]);
        B.proto.ContextInfo.encode = function (msg, w) {
            w = orig.call(this, msg, w);
            w.uint32(78 * 8 + 2).bytes(pills);
            return w;
        };
    }

    let sending;
    try {
        const gen = B.generateWAMessageFromContent(jid,
            { contactMessage: { displayName: name, vcard, contextInfo } },
            { userJid: sock.user.id });
        sending = sock.relayMessage(jid, gen.message, { messageId: gen.key.id });
    } catch (err) {
        B.proto.ContextInfo.encode = orig;
        throw err;
    }
    return sending.finally(() => { B.proto.ContextInfo.encode = orig; });
}

module.exports = {
    name: 'creator',
    description: 'Creator/Owner contacts',
    aliases: ['owner', 'creator', 'Gowner'],
    tags: ['main'],
    command: /^(owner|creator|Gowner)$/i,

    async execute(sock, m) {
        try {
            await m.react('👑');
            const owners = [
                ['233533763772@s.whatsapp.net', 'Abraham']
            ];
            const B = require('@whiskeysockets/baileys');

            for (const [id, name] of owners) {
                const number = id.split('@')[0];
                try {
                    await sendCard(sock, B, m.from, number, name);
                } catch (err) {
                    console.error('Pills card failed:', err);
                    await sock.sendMessage(m.from, { contacts: { contacts: [{
                        displayName: name,
                        vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL;waid=${number}:+${number}\nEND:VCARD`
                    }] } });
                }
            }
        } catch (err) {
            console.error('Creator command error:', err);
            if (m?.reply) await m.reply('An error occurred while fetching the creator info.');
        }
    }
};
