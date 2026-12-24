const fs = require('fs/promises');
const path = require('path');

const configPath = path.join(__dirname, '../config.json');

// Default ON preserves the previous always-on behaviour; the saved
// setting in config.json (written by `.autoreact on|off`) overrides it.
let autoreactEnabled = true;
let loadPromise = null;

// Cache the in-flight load, not just a boolean flag: every caller that
// arrives while the saved config is still being read must wait for that
// same read to finish (same pattern as self.js).
function ensureLoaded() {
    if (!loadPromise) {
        loadPromise = (async () => {
            try {
                const config = JSON.parse(await fs.readFile(configPath, 'utf8'));
                if (typeof config.autoreact === 'boolean') {
                    autoreactEnabled = config.autoreact;
                }
            } catch (err) {
                if (err.code !== 'ENOENT') {
                    console.error('[autoreact] failed to load saved config:', err.message);
                }
                // No config.json yet: default (on) stays.
            }
        })();
    }
    return loadPromise;
}

async function saveAutoreact(value) {
    const previous = autoreactEnabled;
    autoreactEnabled = value;
    try {
        let config = {};
        try {
            config = JSON.parse(await fs.readFile(configPath, 'utf8'));
        } catch (err) {
            if (err.code !== 'ENOENT' && !(err instanceof SyntaxError)) throw err;
        }
        config.autoreact = value;
        await fs.writeFile(configPath, JSON.stringify(config, null, 2), 'utf8');
        return true;
    } catch (err) {
        // Roll back so the in-memory state never claims a mode that was
        // not actually saved.
        autoreactEnabled = previous;
        console.error('[autoreact] failed to persist setting:', err.message);
        return false;
    }
}

module.exports = {
    name: 'autoreact',
    description: 'Auto-react 👑 to messages from owners (toggle with .autoreact on|off)',
    ownerOnly: true,

    async execute(sock, m, args) {
        if (!(m.isOwner || m.isDev)) {
            return m.reply('❌ Only the bot owner/dev can turn auto-react on or off.');
        }

        await ensureLoaded();

        const option = args[0]?.toLowerCase();
        const prefix = global.BOT_PREFIX || '.';

        if (option === 'on' || option === 'off') {
            const target = option === 'on';
            const saved = await saveAutoreact(target);
            if (!saved) {
                return m.reply(
                    `❌ Failed to save the auto-react setting (see bot console/logs). ` +
                    `Auto-react is still ${autoreactEnabled ? 'ON' : 'OFF'}.`
                );
            }
            return m.reply(target
                ? '✅ Auto-react ENABLED — owner messages will get a 👑 reaction.'
                : '❌ Auto-react DISABLED — owner messages will no longer get a 👑 reaction.');
        }

        return m.reply(
            `Auto-react: ${autoreactEnabled ? 'ON' : 'OFF'}\nUsage: ${prefix}autoreact on|off`
        );
    },

    async onMessage(sock, m) {
        await ensureLoaded();

        if (!autoreactEnabled) return;

        try {
            if (!m.body) return;

            if (m.isOwner) {
                await m.react('👑');
            }
        } catch (err) {
            console.error('❌ Auto-react error:', err);
        }
    }
};
