
module.exports = {
    name: 'channelid',
    aliases: ['chid'],
    description: 'Get channel ID from invite code',
    enabled: true,

    async execute(sock, m, args) {
        try {
            let input = args[0];

            if (!input) {
                return m.reply('ᴘʟᴇᴀsᴇ ᴘʀᴏᴠɪᴅᴇ ᴀ ᴄʜᴀɴɴᴇʟ ɪɴᴠɪᴛᴇ ᴄᴏᴅᴇ.');
            }

            if (input.includes('whatsapp.com/channel/')) {
                input = input.split('channel/')[1].split(/[?&#]/)[0];
            }

            const result = await sock.query({
                tag: 'iq',
                attrs: {
                    id: 'abz' + Date.now(),
                    type: 'get',
                    to: 's.whatsapp.net',
                    xmlns: 'w:mex'
                },
                content: [{
                    tag: 'query',
                    attrs: {
                        query_id: '6563316087068696'
                    },
                    content: Buffer.from(JSON.stringify({
                        variables: {
                            fetch_creation_time: true,
                            fetch_full_image: true,
                            fetch_viewer_metadata: true,
                            input: {
                                key: input,
                                type: 'INVITE'
                            }
                        }
                    }))
                }]
            });

            const child = result.content?.find(x => x.tag === 'result');

            if (!child?.content) {
                throw new Error('Empty response');
            }

            const match = child.content
                .toString()
                .match(/(\d{10,30}@newsletter)/);

            if (!match) {
                throw new Error('Channel ID not found');
            }

            return m.reply(match[1]);

        } catch (err) {
            return m.reply('❌ Failed to retrieve channel ID.');
        }
    }
};
