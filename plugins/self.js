const fs = require('fs/promises');
const path = require('path');

const configPath = path.join(__dirname, '../config.json');

let selfMode = false;
let loaded = false;

async function ensureLoaded() {
    if (loaded) return;
    loaded = true;
    try {
        const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
        if (typeof config.selfMode === 'boolean') {
            selfMode = config.selfMode;
        }
    } catch {
        // No config.json yet (or unreadable): default self mode stays off.
    }
}

async function saveSelfMode(value) {
    selfMode = value;
    try {
        let config = {};
        try {
            config = JSON.parse(await fs.readFile(configPath, 'utf8'));
        } catch (err) {
            if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) throw err;
        }
        config.selfMode = value;
        await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf8');
    } catch (err) {
        console.error('Failed to persist self mode:', err.message);
    }
}

function isBotSender(sock, m) {
    // Compare bare localparts so '999:1@s.whatsapp.net', '999@s.whatsapp.net'
    // and bare '999' all match, regardless of device suffix or domain form.
    const bare = (value) => String(value || '').split('@')[0].split(':')[0];
    const botIds = [sock?.user?.id, sock?.user?.lid].filter(Boolean).map(bare);
    const sender = bare(m?.sender);
    return !!sender && botIds.includes(sender);
}

module.exports = {
    name: 'self',
    aliases: ['selfmode'],

    async execute(sock, m, args) {
        await m.react('⚙️');

        if (!(m.isOwner || m.isDev)) {
            return;
        }

        await ensureLoaded();

        if (args[0] === 'on') {
            await saveSelfMode(true);
            await m.reply('sᴇʟғ ᴍᴏᴅᴇ ᴏɴ - ᴏɴʟʏ ʙᴏᴛ & ᴏᴡɴᴇʀs ᴄᴀɴ ᴜsᴇ ʙᴏᴛ');
        }
        else if (args[0] === 'off') {
            await saveSelfMode(false);
            await m.reply('sᴇʟғ ᴍᴏᴅᴇ ᴏғғ - ᴇᴠᴇʀʏᴏɴᴇ ᴄᴀɴ ᴜsᴇ ʙᴏᴛ');
        }
        else {
            await m.reply(`sᴇʟғ ᴍᴏᴅᴇ: ${selfMode ? 'ᴏɴ (ʙᴏᴛ & ᴏᴡɴᴇʀs ᴏɴʟʏ)' : 'ᴏғғ (ᴇᴠᴇʀʏᴏɴᴇ)'}\n\nᴜsᴇ: ${global.BOT_PREFIX || '.'}sᴇʟғ ᴏɴ/ᴏғғ`);
        }
    },

    async onMessage(sock, m) {
        await ensureLoaded();

        if (!selfMode) return false;

        if (m.isOwner || m.isDev || isBotSender(sock, m)) return false;

        if (m.body && m.body.startsWith(global.BOT_PREFIX)) {
            return true;
        }

        return false;
    }
};
