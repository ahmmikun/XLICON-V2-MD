const fs = require('fs/promises');
const path = require('path');

const configPath = path.join(__dirname, '../config.json');

let selfMode = false;
let loadPromise = null;

// Cache the in-flight load, not just a boolean flag: every caller that
// arrives while the saved config is still being read must wait for that
// same read to finish. Setting `loaded = true` up front let simultaneous
// startup messages slip through with the default (self mode off).
function ensureLoaded() {
    if (!loadPromise) {
        loadPromise = (async () => {
            try {
                const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
                if (typeof config.selfMode === 'boolean') {
                    selfMode = config.selfMode;
                }
            } catch (err) {
                if (err.code !== 'ENOENT') {
                    console.error('[self] failed to load saved config:', err.message);
                }
                // No config.json yet: default self mode stays off.
            }
        })();
    }
    return loadPromise;
}

async function saveSelfMode(value) {
    const previous = selfMode;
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
        return true;
    } catch (err) {
        // Roll back so the in-memory state never claims a mode that was
        // not actually saved, and let the caller report it to the owner.
        selfMode = previous;
        console.error('[self] failed to persist self mode:', err.message);
        return false;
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

        if (args[0] === 'on' || args[0] === 'off') {
            const target = args[0] === 'on';
            const saved = await saveSelfMode(target);
            if (!saved) {
                // Only owners/devs can toggle, so this reply reports the
                // persistence failure directly to the owner.
                return m.reply(
                    `❌ Failed to save the self mode setting (see bot console/logs). ` +
                    `Self mode is still ${selfMode ? 'ᴏɴ' : 'ᴏғғ'}.`
                );
            }
            await m.reply(target
                ? 'sᴇʟғ ᴍᴏᴅᴇ ᴏɴ - ᴏɴʟʏ ʙᴏᴛ & ᴏᴡɴᴇʀs ᴄᴀɴ ᴜsᴇ ʙᴏᴛ'
                : 'sᴇʟғ ᴍᴏᴅᴇ ᴏғғ - ᴇᴠᴇʀʏᴏɴᴇ ᴄᴀɴ ᴜsᴇ ʙᴏᴛ');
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
