const axios = require('axios');
const pix = require('pixcore');

module.exports = {
    name: 'play',
    description: 'Search YouTube and choose MP3 or MP4 to download',
    cooldown: 15,
    aliases: ['ytplay', 'song'],
    command: /^.?(play|ytplay|song)/i,

    async execute(sock, m, args) {
        await m.react('🎧');

        const prefix = global.BOT_PREFIX || '.';
        const chatId = m.key.remoteJid;
        const query = args.join(" ").trim();

        if (!query) {
            return m.reply(
                `Usage:\n${prefix}play <youtube link or search query>`
            );
        }

        try {
            await sock.sendMessage(chatId, {
                react: { text: '🎵', key: m.key }
            });

            let finalUrl = query;
            let title = "YouTube Video";
            let thumbUrl = null;

            if (!/^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\//i.test(query)) {
                const searchApi =
                    `https://api-abztech.apps.mistral.run/search/yts2?search=${encodeURIComponent(query)}`;

                const searchRes = await axios.get(searchApi);
                const searchData = searchRes.data;

                if (
                    !searchData?.status ||
                    !searchData?.data?.results?.length
                ) {
                    return m.reply("No results found on YouTube.");
                }

                const video = searchData.data.results[0];

                finalUrl = video.url;
                title = video.title || "YouTube Video";

                thumbUrl =
                    video.thumbnails?.find(t => t.width === 320)?.url ||
                    video.thumbnails?.[0]?.url ||
                    null;

            } else {
                const videoId = query.match(
                    /(?:youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
                )?.[1];

                if (videoId) {
                    const searchApi =
                        `https://api-abztech.apps.mistral.run/search/yts2?search=${encodeURIComponent(videoId)}`;

                    const searchRes = await axios.get(searchApi);
                    const searchData = searchRes.data;

                    const video = searchData?.data?.results?.find(
                        item => item.videoId === videoId
                    );

                    if (video) {
                        title = video.title || title;
                        thumbUrl =
                            video.thumbnails?.find(t => t.width === 320)?.url ||
                            video.thumbnails?.[0]?.url ||
                            null;
                    }
                }
            }

            let thumb = null;

            try {
                if (thumbUrl) {
                    const { data } = await axios.get(thumbUrl, {
                        responseType: 'arraybuffer'
                    });

                    const img = await pix.read(Buffer.from(data));

                    const resized = await img.resize(120, 120, {
                        fit: 'cover'
                    });

                    thumb = await resized.toBuffer({
                        format: 'jpeg',
                        quality: 85
                    });
                }
            } catch (err) {
                console.error('Thumbnail error:', err.message);
            }

            await sock.relayMessage(
                chatId,
                {
                    buttonsMessage: {
                        text: `🎬 *${title}*\n\nChoose a format to download:`,
                        contentText: `🎬 *${title}*\n\nChoose a format to download:`,
                        footerText: '「 𝙏𝙞𝙢𝙚 - 𝙏𝙞𝙢𝙚𝙡𝙚𝙨𝙨 」',
                        locationMessage: {
                            name: title,
                            address: "YouTube Download",
                            jpegThumbnail: thumb
                        },
                        buttons: [
                            {
                                buttonId: `${prefix}ytmp3 ${finalUrl}`,
                                buttonText: {
                                    displayText: 'MP3'
                                },
                                type: 1
                            },
                            {
                                buttonId: `${prefix}ymp4 ${finalUrl}`,
                                buttonText: {
                                    displayText: 'MP4'
                                },
                                type: 1
                            }
                        ],
                        headerType: 6
                    }
                },
                {
                    additionalNodes: [
                        {
                            tag: 'biz',
                            attrs: {},
                            content: [
                                {
                                    tag: 'interactive',
                                    attrs: {
                                        type: 'native_flow',
                                        v: '1'
                                    },
                                    content: [
                                        {
                                            tag: 'native_flow',
                                            attrs: {
                                                v: '9',
                                                name: 'mixed'
                                            }
                                        }
                                    ]
                                }
                            ]
                        }
                    ]
                }
            );

        } catch (err) {
            console.error(
                'Play error:',
                err.response?.data || err.message
            );

            await m.reply('Failed to process request.');
        }
    }
};
