const begChats = new Map()
const lastReply = new Map()

const replies = [
    'ʏᴏᴜʀ ʟɪғᴇ ᴅᴏɴ sᴘᴏɪʟ {user} 😂',
    '{user} ᴀᴢᴀ ɴᴏ ɢᴏ sᴀᴠᴇ ʏᴏᴜ ᴛᴏᴅᴀʏ 🚫',
    '{user} ɢᴏ ғɪɴᴅ ᴡᴏʀᴋ, ɴᴀ ʙᴇɢ ɪ ʙᴇɢ 😭',
    '{user} ᴛʜɪs ɢʀᴏᴜᴘ ɴᴏ ʙᴇ ᴀᴛᴍ 🏧',
    '{user} ᴜʀɢᴇɴᴛ 2ᴋ ᴋᴏ, ᴜʀɢᴇɴᴛ sʜᴀᴍᴇ ɴɪ 😹',
    '{user} sᴀᴘᴀ ʜᴏʟᴅ ʏᴏᴜ, ʙᴜᴛ ɴᴏ ʙᴇ ʜᴇʀᴇ 💀',
    '{user} ᴇᴠᴇɴ ʏᴏᴜʀ ᴀᴢᴀ ᴅᴏɴ ᴛɪʀᴇ 😩',
    '{user} ʙɪʟʟɪᴏɴᴀɪʀᴇ ɪɴ ᴘʀᴏɢʀᴇss, ʙᴇɢɢɪɴɢ ɪɴ ᴘʀᴀᴄᴛɪᴄᴇ 🤡'
]

function pickReply(jid, tag) {
    let i
    do {
        i = Math.floor(Math.random() * replies.length)
    } while (i === lastReply.get(jid))
    lastReply.set(jid, i)
    return replies[i].replace('{user}', tag)
}

const item = '(money|momo|mo\\s?mo|cash|data|airtime|credit|bundle|aza|naira|\\d+k)'

const patterns = [
    /\b(bless|credit|fund|drop\b.{0,20}\b(for|to|into|inside)|send\b.{0,20}\b(to|into))\s+my\s+aza\b/i,
    /\burgent\s+\d+k\b/i,
    new RegExp(`\\b(send|dash|give|gift|borrow|lend|sub)\\s+me\\b.{0,30}\\b${item}\\b`, 'i'),
    new RegExp(`\\bi\\s+(need|want)\\s+(some\\s+|small\\s+)?${item}\\b`, 'i'),
    new RegExp(`\\b(help|support|assist)\\s+me\\b.{0,30}\\b${item}\\b`, 'i'),
    /\b(who\s+(can|go|fit)|anyone\s+to)\s+(send|dash|give|borrow|lend)\s+me\b/i,
    /\b(abeg|pls|plz|please)\b.{0,15}\bdash\s+me\b/i
]

module.exports = {
    name: 'antibeg',
    aliases: ['abeg'],
    description: 'Automatically delete begging messages',

    async execute(sock, m, args) {
        if (!m.isOwner && !m.isAdmin) return

        const jid = m.from
        const action = args[0]?.toLowerCase()

        if (action === 'on') {
            begChats.set(jid, true)
            return await m.reply('ᴀɴᴛɪʙᴇɢ ᴏɴ')
        }

        if (action === 'off') {
            begChats.delete(jid)
            return await m.reply('ᴀɴᴛɪʙᴇɢ ᴏғғ')
        }

        return await m.reply(`ᴀɴᴛɪʙᴇɢ: ${begChats.has(jid) ? 'ᴏɴ' : 'ᴏғғ'}\n\nᴜsᴇ: .antibeg on/off`)
    },

    async onMessage(sock, m) {
        const jid = m.from
        if (!jid || !begChats.has(jid)) return false
        if (m.isOwner || m.isAdmin || m.key?.fromMe) return false

        const text = m.body || m.text || ''
        if (!patterns.some(p => p.test(text))) return false

        try {
            await sock.sendMessage(jid, { delete: m.key })

            const sender = m.sender || m.key.participant
            await sock.sendMessage(jid, {
                text: pickReply(jid, `@${sender.split('@')[0]}`),
                mentions: [sender]
            })
        } catch (e) {
            console.log('ᴀɴᴛɪʙᴇɢ delete error:', e.message)
        }

        return false
    }
}
