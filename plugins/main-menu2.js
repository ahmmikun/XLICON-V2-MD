const menuLib = require('../lib/menu');

module.exports = {
    name: 'menu2',
    description: 'Interactive menu with essential commands',
    aliases: ['test'],

    async execute(sock, m) {
        try {
            const prefix = global.BOT_PREFIX || '.';
            const plugins = menuLib.registryPlugins();
            const sections = menuLib.buildInteractiveSections(plugins, {
                prefix,
                isOwner: !!(m.isOwner || m.isDev),
            });

            const quickReply = (display_text, command) => ({
                name: 'quick_reply',
                buttonParamsJson: JSON.stringify({
                    display_text,
                    id: `${prefix}${command}`
                })
            });

            const msg = generateWAMessageFromContent(
                m.from,
                {
                    interactiveMessage: {
                        header: {
                            title: 'XLICON v2 ᴍᴜʟᴛɪᴅᴇᴠɪᴄᴇ'
                        },
                        body: {
                            text:
                                `Tap any button below to execute the command instantly:\n\n` +
                                `Current prefix: *${prefix}*\n` +
                                `Commands loaded: *${plugins.length}*\n\n` +
                                `> 「 𝙏𝙞𝙢𝙚 - 𝙏𝙞𝙢𝙚𝙡𝙚𝙨𝙨 」`
                        },
                        footer: {
                            text: 'ɪɴsᴛᴀɴᴛ ᴄᴍᴅs • abztech.xyz'
                        },
                        contextInfo: {
                            stanzaId: m.key.id,
                            participant: m.sender,
                            ...(m.message && Object.keys(m.message).length
                                ? { quotedMessage: m.message }
                                : {})
                        },
                        nativeFlowMessage: {
                            buttons: [
                                quickReply('Owner', 'owner'),
                                quickReply('Alive', 'alive'),
                                quickReply('Uptime', 'uptime'),
                                {
                                    name: 'single_select',
                                    buttonParamsJson: JSON.stringify({
                                        display_text: 'More',
                                        sections
                                    })
                                }
                            ],
                            messageParamsJson: JSON.stringify({
                                bottom_sheet: {
                                    in_thread_buttons_limit: 2,
                                    divider_indices: [1],
                                    list_title: 'More Options',
                                    button_title: 'Click Here'
                                }
                            })
                        }
                    }
                },
                {
                    userJid: m.sender,
                    messageId: generateMessageID()
                }
            );

            await sock.relayMessage(
                m.from,
                msg.message,
                {
                    messageId: msg.key.id,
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

            await sock.sendMessage(m.from, {
                react: {
                    text: '✅',
                    key: m.key
                }
            });

        } catch (error) {
            console.error('Menu2 plugin error:', error);
            await m.reply('❌ Failed to load the interactive menu. Try .menu instead.');
        }
    }
};
