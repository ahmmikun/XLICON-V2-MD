const fs = require('fs');
const path = require('path');

const storePath = path.join(__dirname, '..', 'groupdata.json');

function loadStore() {
    try {
        return JSON.parse(fs.readFileSync(storePath, 'utf8')) || {};
    } catch {
        return {};
    }
}

function saveStore(store) {
    fs.writeFileSync(storePath, JSON.stringify(store, null, 2));
}

module.exports = {
    name: 'rules',
    aliases: ['setrules'],
    category: 'group',
    description: 'View or set the group rules',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';

        if (!m.isGroup) {
            return m.reply('❌ This command only works in groups.');
        }

        const invoked = String(m.body || '')
            .replace(prefix, '')
            .trim()
            .split(/\s+/)[0]
            .toLowerCase();
        const store = loadStore();

        if (invoked === 'setrules') {
            if (!(m.isAdmin || m.isOwner || m.isDev)) {
                return m.reply('❌ This command is only for group admins.');
            }
            const value = (args || []).join(' ').trim();
            if (!value) {
                return m.reply(`Usage: ${prefix}setrules <text> (or ${prefix}setrules clear to remove)`);
            }
            if (/^(clear|off|reset)$/i.test(value)) {
                delete store[m.from];
                saveStore(store);
                return m.reply('✅ Group rules cleared.');
            }
            store[m.from] = value;
            saveStore(store);
            return m.reply(`✅ Group rules saved. Type ${prefix}rules to view them.`);
        }

        const rules = String(store[m.from] || '').trim();
        if (!rules) {
            return m.reply(`No rules set for this group yet. (Admins: ${prefix}setrules <text>)`);
        }
        return m.reply(`📜 *Group Rules*\n\n${rules}`);
    }
};
