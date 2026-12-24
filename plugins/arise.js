const COOLDOWN_MS = 8000;
const lastTrigger = new Map();

const FLAVORS = [
    '🖤 The shadow monarch has awakened.',
    '⚡ System: Player has risen.',
    '🌑 Darkness obeys your call.',
    '👑 Your shadow army awaits your command.',
    '🗡️ Arise, and let them know fear.',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// NOTE: no bot-self guard on purpose. Messages the owner sends from their
// own phone arrive as fromMe with the bot's own sender id, so blocking
// "bot messages" also blocks the owner testing in self-chat/groups.
// A loop is impossible anyway: the bot's reply texts never start with
// 'arise'/'rise' (they start with an emoji or '*').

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
        const trigger = tryTrigger(m.from);
        if (!trigger.ok) {
            return m.reply(`🖤 The monarch is already awake... try again in ${trigger.wait}s`);
        }
        return rise(sock, m);
    },

    async onMessage(sock, m) {
        if (!m.text) return;

        const text = m.text.trim().toLowerCase();
        if (!text.startsWith('arise') && !text.startsWith('rise')) return;

        if (!tryTrigger(m.from).ok) {
            console.log(`[arise] cooldown active in ${m.from}, ignoring trigger from ${m.sender}`);
            return;
        }
        console.log(`[arise] triggered by ${m.sender} in ${m.from}`);
        return rise(sock, m);
    },

    // Exposed for tests.
    _lastTrigger: lastTrigger,
};
