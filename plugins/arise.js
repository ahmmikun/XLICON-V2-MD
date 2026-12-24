const COOLDOWN_MS = 15000;
const lastTrigger = new Map();

const FLAVORS = [
    '🖤 The shadow monarch has awakened.',
    '⚡ System: Player has risen.',
    '🌑 Darkness obeys your call.',
    '👑 Your shadow army awaits your command.',
    '🗡️ Arise, and let them know fear.',
];

const bare = (jid) => String(jid || '').split('@')[0].split(':')[0];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isBotMessage(sock, m) {
    if (m.key?.fromMe) return true;
    const sender = bare(m.sender);
    if (!sender) return false;
    return [sock?.user?.id, sock?.user?.lid].some((id) => bare(id) === sender);
}

function tryTrigger(chatJid) {
    const now = Date.now();
    const last = lastTrigger.get(chatJid) || 0;
    if (now - last < COOLDOWN_MS) {
        return { ok: false, wait: Math.ceil((COOLDOWN_MS - (now - last)) / 1000) };
    }
    lastTrigger.set(chatJid, now);

    // Reap expired entries so the map cannot grow without bound.
    if (lastTrigger.size > 500) {
        for (const [jid, at] of lastTrigger) {
            if (now - at >= COOLDOWN_MS) lastTrigger.delete(jid);
        }
    }
    return { ok: true };
}

async function rise(sock, m) {
    const sentMsg = await m.reply('🖤 Arise...');
    const flavor = FLAVORS[Math.floor(Math.random() * FLAVORS.length)];

    (async () => {
        try {
            await sleep(800);
            await sock.sendMessage(m.from, {
                text: '⚡ *I HAVE RISEN* ⚡',
                edit: sentMsg.key,
            });
            await sleep(800);
            await sock.sendMessage(m.from, {
                text: `*BOT ACTIVE AND RUNNING...*\n\n${flavor}`,
                edit: sentMsg.key,
            });
        } catch (err) {
            console.error('Autorise edit error:', err.message);
        }
    })();
}

module.exports = {
    name: 'autorise',
    aliases: ['arise'],
    category: 'fun',
    cooldown: 5,
    description: 'Shadow monarch arise reaction when a message starts with "arise"/"rise" (or use .arise)',

    async execute(sock, m) {
        if (isBotMessage(sock, m)) return;

        const trigger = tryTrigger(m.from);
        if (!trigger.ok) {
            return m.reply(`🖤 The monarch is already awake... try again in ${trigger.wait}s`);
        }
        return rise(sock, m);
    },

    async onMessage(sock, m) {
        if (isBotMessage(sock, m) || !m.text) return;

        const text = m.text.trim().toLowerCase();
        if (!text.startsWith('arise') && !text.startsWith('rise')) return;

        if (!tryTrigger(m.from).ok) return;
        return rise(sock, m);
    },

    // Exposed for tests.
    _lastTrigger: lastTrigger,
};
