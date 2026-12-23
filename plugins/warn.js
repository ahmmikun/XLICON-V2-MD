const fs = require('fs');
const path = require('path');

const MAX_WARNS = 3;
const storePath = path.join(__dirname, '..', 'warns.json');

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

const bare = (jid) => String(jid || '').split('@')[0].split(':')[0];
const num = (jid) => '@' + bare(jid);

function participantOf(m, jid) {
    const target = bare(jid);
    return (m.groupMetadata?.participants || []).find((p) =>
        [p.id, p.jid, p.lid, p.phoneNumber].some((v) => bare(v) === target)
    );
}

function canonicalJid(m, jid) {
    const p = participantOf(m, jid);
    return p?.id || p?.jid || p?.lid || p?.phoneNumber || jid;
}

function targetOf(m, args) {
    if (m.quoted?.sender) return canonicalJid(m, m.quoted.sender);

    // Mentioned user written as @12345... in the command text.
    const mentionedNumber = (args || []).join(' ').match(/@?(\d{5,})/)?.[1];
    if (mentionedNumber) return canonicalJid(m, mentionedNumber);

    return '';
}

module.exports = {
    name: 'warn',
    aliases: ['unwarn', 'warnings'],
    category: 'group',
    description: 'Warn/unwarn group members (3 warnings = kick)',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';

        if (!m.isGroup) {
            return m.reply('❌ This command only works in groups.');
        }

        await m.react('⚠️');

        const invoked = String(m.body || '')
            .replace(prefix, '')
            .trim()
            .split(/\s+/)[0]
            .toLowerCase();
        const cmd = ['warn', 'unwarn', 'warnings'].includes(invoked) ? invoked : 'warn';
        const isAdminUser = !!(m.isAdmin || m.isOwner || m.isDev);

        const store = loadStore();
        const groupWarns = store[m.from] || (store[m.from] = {});

        if (cmd === 'warnings') {
            const who = targetOf(m, args) || m.sender;
            if (bare(who) !== bare(m.sender) && !isAdminUser) {
                return m.reply('❌ You can only check your own warnings.');
            }
            const w = groupWarns[who];
            if (!w?.count) {
                return m.reply(`✅ ${num(who)} has no warnings in this group.`, { mentions: [who] });
            }
            const lines = w.reasons.map((r, i) => `${i + 1}. ${r.reason}${r.by ? ` — by @${bare(r.by)}` : ''}`).join('\n');
            return m.reply(`⚠️ *Warnings for ${num(who)}: ${w.count}/${MAX_WARNS}*\n${lines}`, { mentions: [who] });
        }

        if (!isAdminUser) {
            return m.reply(`❌ ${prefix}${cmd} is only for group admins.`);
        }

        const who = targetOf(m, args);
        if (!who) {
            return m.reply(`❌ Reply to or @tag the user to ${prefix}${cmd}.`);
        }
        if (bare(who) === bare(m.sender)) {
            return m.reply(`❌ You can't ${cmd} yourself.`);
        }

        const participant = participantOf(m, who);
        if (participant?.admin && cmd === 'warn') {
            return m.reply(`❌ ${num(who)} is a group admin — warnings are for regular members.`);
        }

        if (cmd === 'unwarn') {
            const w = groupWarns[who];
            if (!w?.count) {
                return m.reply(`✅ ${num(who)} has no warnings to remove.`, { mentions: [who] });
            }
            w.count -= 1;
            w.reasons.pop();
            if (w.count <= 0) delete groupWarns[who];
            saveStore(store);
            return m.reply(`✅ Removed one warning from ${num(who)} (${groupWarns[who]?.count || 0}/${MAX_WARNS} left).`, { mentions: [who] });
        }

        // cmd === 'warn' — reason is the text after the command/mention.
        const reasonText = (args || [])
            .join(' ')
            .replace(/@?\d{5,}/g, '')
            .trim() || 'No reason given';

        const w = groupWarns[who] || (groupWarns[who] = { count: 0, reasons: [] });
        w.count += 1;
        w.reasons.push({ reason: reasonText, by: m.sender, at: Date.now() });
        if (w.reasons.length > 10) w.reasons = w.reasons.slice(-10);

        let msg = `⚠️ ${num(who)} warned (${w.count}/${MAX_WARNS})\n> Reason: ${reasonText}`;

        if (w.count >= MAX_WARNS) {
            if (m.isBotAdmin && !participant?.admin) {
                try {
                    await sock.groupParticipantsUpdate(m.from, [who], 'remove');
                    delete groupWarns[who];
                    msg += `\n🚪 Reached ${MAX_WARNS} warnings — removed from the group.`;
                } catch (err) {
                    console.error('Warn kick error:', err.message);
                    msg += `\nReached ${MAX_WARNS} warnings, but I could not remove them.`;
                }
            } else {
                msg += `\nReached ${MAX_WARNS} warnings, but ${m.isBotAdmin ? 'they are an admin' : "I'm not a group admin"} — not kicked.`;
            }
        }

        saveStore(store);
        return m.reply(msg, { mentions: [who] });
    }
};
