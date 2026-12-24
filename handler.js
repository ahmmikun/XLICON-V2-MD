/**
 * Serialize Message
 * Created By ABZTECH
 * Follow https://github.com/abrahamdw882
 * Whatsapp : https://whatsapp.com/channel/0029VaMGgVL3WHTNkhzHik3c
 */

const { downloadMediaMessage } = require('@whiskeysockets/baileys')

const groupMetadataCache = new Map()
const GROUP_CACHE_TTL = 10 * 60 * 1000

async function getGroupMetadata(sock, jid) {
    const cached = groupMetadataCache.get(jid)

    if (cached && Date.now() - cached.timestamp < GROUP_CACHE_TTL) {
        return cached.data
    }

    try {
        const metadata = await sock.groupMetadata(jid)

        groupMetadataCache.set(jid, {
            data: metadata,
            timestamp: Date.now()
        })

        return metadata
    } catch {
        return cached?.data || null
    }
}

function normalizeJid(jid = '') {
    // Bare localpart, so '123:4@lid', '123@lid' and '123' all become '123'.
    // (Splitting on ':' first would truncate '123:4@lid' to just '123'
    // and lose the domain, breaking device-suffixed comparisons.)
    return String(jid || '').split('@')[0].split(':')[0]
}

function jidCandidates(...values) {
    const out = new Set()
    for (const value of values) {
        const normalized = normalizeJid(value)
        if (normalized) out.add(normalized)
    }
    return out
}

function participantCandidates(participant) {
    // Baileys v7 participants may carry any of id/jid (LID) and
    // lid/phoneNumber (phone) forms — match on all of them.
    return jidCandidates(
        participant?.id,
        participant?.jid,
        participant?.lid,
        participant?.phoneNumber
    )
}

function getNumberFromJid(jid = '') {
    return normalizeJid(jid).split('@')[0]
}

function checkOwner(sender = '', sockUser = {}, extraIds = []) {
    // The same person arrives as <lid>@lid in group participant fields but
    // may be listed in global.owners by their phone JID (or vice versa).
    // Baileys carries the other form in key.participantAlt / remoteJidAlt,
    // so recognition must test every known candidate, not just `sender`.
    const candidates = jidCandidates(
        sender,
        ...(Array.isArray(extraIds) ? extraIds : [extraIds])
    )

    const owners = Array.isArray(global.owners)
        ? global.owners.map(normalizeJid)
        : []

    const botIds = [
        normalizeJid(sockUser?.id),
        normalizeJid(sockUser?.lid)
    ].filter(Boolean)

    return [...candidates].some(id => owners.includes(id) || botIds.includes(id))
}

function checkDev(sender = '', extraIds = []) {
    if (!global.dev || !Array.isArray(global.dev)) return false
    const candidates = jidCandidates(
        sender,
        ...(Array.isArray(extraIds) ? extraIds : [extraIds])
    )
    const devIds = global.dev.map(normalizeJid)
    return [...candidates].some(id => devIds.includes(id))
}

async function serializeMessage(sock, msg) {
    const from = msg.key?.remoteJid || ''
    const isGroup = from.endsWith('@g.us')
    const sender = msg.key?.fromMe
        ? (sock.user?.id || sock.user?.lid || '')
        : (isGroup ? msg.key?.participant : from)

    const pushName = msg.pushName || (sender ? getNumberFromJid(sender) : 'Unknown')

    let body = ''
    const type = Object.keys(msg.message || {})[0] || ''

    if (msg.message?.interactiveResponseMessage) {
        body =
            msg.message.interactiveResponseMessage.buttonId ||
            msg.message.interactiveResponseMessage?.body?.text ||
            ''
    }
    else if (msg.message?.conversation) {
        body = msg.message.conversation
    }
    else if (msg.message?.extendedTextMessage?.text) {
        body = msg.message.extendedTextMessage.text
    }
    else if (msg.message?.imageMessage?.caption) {
        body = msg.message.imageMessage.caption
    }
    else if (msg.message?.videoMessage?.caption) {
        body = msg.message.videoMessage.caption
    }
    else if (msg.message?.documentMessage?.caption) {
        body = msg.message.documentMessage.caption
    }
    else if (msg.message?.buttonsResponseMessage?.selectedButtonId) {
        body = msg.message.buttonsResponseMessage.selectedButtonId
    }
    else if (msg.message?.listResponseMessage?.singleSelectReply?.selectedRowId) {
        body = msg.message.listResponseMessage.singleSelectReply.selectedRowId
    }
    else if (msg.message?.templateButtonReplyMessage?.selectedId) {
        body = msg.message.templateButtonReplyMessage.selectedId
    }

    const isMedia = [
        'imageMessage',
        'videoMessage',
        'documentMessage',
        'audioMessage',
        'stickerMessage'
    ].includes(type)

    const mediaType = type
        ? type.replace('Message', '').toLowerCase()
        : ''

    const mimetype = msg.message?.[type]?.mimetype || null

    const groupMetadata = isGroup
        ? await getGroupMetadata(sock, from)
        : null

    const groupParticipants = Array.isArray(groupMetadata?.participants)
        ? groupMetadata.participants
        : []

    const senderNormalized = normalizeJid(sender)
    const senderNumber = getNumberFromJid(sender)

    // A user can show up in LID form in one place and phone form in another.
    // Collect every known identity form (including Baileys' *Alt key fields)
    // and match participants against the whole set instead of a single JID.
    const senderCandidates = jidCandidates(
        sender,
        msg.key?.participantAlt,
        msg.key?.remoteJidAlt
    )
    const botCandidates = jidCandidates(sock.user?.id, sock.user?.lid)

    const participantData = groupParticipants.find(p => {
        const candidates = participantCandidates(p)
        return [...senderCandidates].some(id => candidates.has(id))
    })

    const botData = groupParticipants.find(p => {
        const candidates = participantCandidates(p)
        return [...botCandidates].some(id => candidates.has(id))
    })

    const groupOwnerId = normalizeJid(
        groupMetadata?.owner ||
        groupMetadata?.subjectOwner ||
        ''
    )

    const identityExtras = [msg.key?.participantAlt, msg.key?.remoteJidAlt]
    const isOwner = checkOwner(sender, sock.user, identityExtras)
    const isDev = checkDev(sender, identityExtras)
    const isAdmin = isGroup ? !!participantData?.admin : false
    const isBotAdmin = isGroup ? !!botData?.admin : false

    const isGroupOwner = isGroup
        ? (senderCandidates.has(groupOwnerId) ||
            participantCandidates(participantData).has(groupOwnerId))
        : false

    let quoted

    const ctxInfo =
        msg.message?.extendedTextMessage?.contextInfo ||
        msg.message?.imageMessage?.contextInfo ||
        msg.message?.videoMessage?.contextInfo ||
        msg.message?.audioMessage?.contextInfo ||
        msg.message?.documentMessage?.contextInfo

    if (ctxInfo?.stanzaId) {
        let qMsg = ctxInfo.quotedMessage
        const storedMsg = typeof global.getMessage === 'function'
            ? global.getMessage({
                id: ctxInfo.stanzaId,
                remoteJid: from
            })
            : null

        if (!qMsg || Object.keys(qMsg).length === 0) {
            qMsg = storedMsg
        }

        if (qMsg || storedMsg) {
            const activeMsg = qMsg || storedMsg
            let inner = activeMsg
            let isViewOnce = false

            for (let i = 0; i < 6 && inner; i++) {
                const vo =
                    inner.viewOnceMessage ||
                    inner.viewOnceMessageV2 ||
                    inner.viewOnceMessageV2Extension

                if (vo?.message) {
                    isViewOnce = true
                    inner = vo.message
                    continue
                }

                const wrap =
                    inner.ephemeralMessage ||
                    inner.documentWithCaptionMessage

                if (wrap?.message) {
                    inner = wrap.message
                    continue
                }

                break
            }

            const innerType = Object.keys(inner || {})[0] || ''
            const isMedia = [
                'imageMessage',
                'videoMessage',
                'documentMessage',
                'audioMessage',
                'stickerMessage'
            ].includes(innerType)

            const mediaType = isMedia
                ? innerType.replace('Message', '').toLowerCase()
                : ''
            const mediaObj = isMedia ? inner[innerType] : null

            quoted = {
                key: {
                    remoteJid: from,
                    id: ctxInfo.stanzaId,
                    participant: ctxInfo.participant || from
                },
                stanzaId: ctxInfo.stanzaId,
                participant: ctxInfo.participant || from,
                sender: ctxInfo.participant || from,
                message: activeMsg,
                innerMessage: inner,
                storedMessage: storedMsg,
                rawQuotedMessage: ctxInfo.quotedMessage,
                isViewOnce,
                type: innerType || Object.keys(activeMsg || {})[0] || '',
                body:
                    inner?.conversation ||
                    inner?.extendedTextMessage?.text ||
                    mediaObj?.caption ||
                    '',
                isMedia,
                mediaType,
                mimetype: mediaObj?.mimetype || null,
                download: async () => {
                    const candidates = [storedMsg, inner, activeMsg].filter(Boolean)
                    let lastErr = null
                    for (const cand of candidates) {
                        try {
                            return await downloadMediaMessage(
                                {
                                    key: {
                                        remoteJid: from,
                                        id: ctxInfo.stanzaId,
                                        participant: ctxInfo.participant || from
                                    },
                                    message: cand
                                },
                                'buffer',
                                {},
                                sock
                            )
                        } catch (e) {
                            lastErr = e
                        }
                    }
                    throw lastErr || new Error('Could not download media')
                }
            }
        }
    }

    return {
        key: msg.key,
        id: msg.key?.id,
        // Raw Baileys message content. Interactive-menu plugins (e.g.
        // menu2) need this to build quoted/contextInfo payloads.
        message: msg.message || {},
        from,
        sender,
        senderNumber,
        pushName,
        isGroup,
        groupMetadata,
        body,
        text: body,
        type,
        mtype: type,
        isMedia,
        mediaType,
        mimetype,
        quoted,
        isOwner,
        isDev,
        isAdmin,
        isBotAdmin,
        isGroupOwner,
        isButtonResponse: !!msg.message?.interactiveResponseMessage,
        buttonId: msg.message?.interactiveResponseMessage?.buttonId || null,

        reply: async (content, options = {}) => {
            if (typeof content === 'string') {
                return await sock.sendMessage(
                    from,
                    { text: content, ...options },
                    { quoted: msg }
                )
            }
            else if (Buffer.isBuffer(content)) {
                return await sock.sendMessage(
                    from,
                    { image: content, ...options },
                    { quoted: msg }
                )
            }
            else if (typeof content === 'object') {
                return await sock.sendMessage(
                    from,
                    content,
                    { quoted: msg }
                )
            }
            else {
                return await sock.sendMessage(
                    from,
                    { text: String(content), ...options },
                    { quoted: msg }
                )
            }
        },

        send: async (content, options = {}) =>
            await sock.sendMessage(
                from,
                typeof content === 'string'
                    ? { text: content, ...options }
                    : content,
                { quoted: msg }
            ),

        react: async emoji =>
            await sock.sendMessage(
                from,
                {
                    react: {
                        text: emoji,
                        key: msg.key
                    }
                }
            ),

        forward: async (jid, force = false) =>
            await sock.sendMessage(
                jid,
                {
                    forward: msg,
                    force
                }
            ),

        download: async () =>
            isMedia
                ? await downloadMediaMessage(
                    msg,
                    'buffer',
                    {},
                    sock
                )
                : (quoted?.isMedia
                    ? await quoted.download()
                    : null)
    }
}

module.exports = serializeMessage
