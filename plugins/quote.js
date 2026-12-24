const {
    BrainyQuoteError,
    FEEDS,
    FEED_KEYS,
    TOPIC_KEYS,
    resolveFeed,
    resolveTopic,
    getQuoteOfTheDay,
    getRandomQuote,
    formatQuoteMessage,
} = require('../lib/brainyquote.js');

const DAILY_WORDS = new Set(['today', 'qotd', 'daily', 'dailyquote']);
const RANDOM_WORDS = new Set(['random', 'any']);

function usage(prefix) {
    return [
        `Usage: *${prefix}quote* [${TOPIC_KEYS.join('|')}]`,
        `         *${prefix}qotd* [${FEED_KEYS.join('|')}]`,
        `Example: ${prefix}quote motivational`,
        `Example: ${prefix}qotd funny`,
    ].join('\n');
}

function friendlyError(err) {
    if (err instanceof BrainyQuoteError) {
        if (err.code === 'BQ_BLOCKED') {
            return `🚫 BrainyQuote is blocking this bot's network (Cloudflare 403).\nTry again later, or run the bot on a different network/VPS — the feeds themselves are fine, this IP is flagged.`;
        }
        if (err.code === 'BQ_TIMEOUT') {
            return '⌛ BrainyQuote took too long to respond. Try again in a bit.';
        }
        return `⚠️ BrainyQuote unavailable right now (${err.message}). Try again in a bit.`;
    }
    console.error('Quote error:', err);
    return '⚠️ BrainyQuote unavailable right now. Try again in a bit.';
}

module.exports = {
    name: 'quote',
    aliases: ['qotd', 'dailyquote'],
    category: 'fun',
    description: 'Random quote (.quote [topic]) or quote of the day (.qotd [feed])',

    async execute(sock, m, args) {
        await m.react('💬');
        const prefix = global.BOT_PREFIX || '.';

        const invoked = String(m.body || '')
            .replace(prefix, '')
            .trim()
            .split(/\s+/)[0]
            .toLowerCase();

        const tokens = (args || []).map((t) => String(t).toLowerCase()).filter(Boolean);
        let sawDailyWord = false;
        let sawRandomWord = false;
        let categoryToken = null;

        for (const token of tokens) {
            if (DAILY_WORDS.has(token)) sawDailyWord = true;
            else if (RANDOM_WORDS.has(token)) sawRandomWord = true;
            else if (!categoryToken) categoryToken = token;
            else return m.reply(usage(prefix));
        }

        if (categoryToken && !resolveFeed(categoryToken) && !resolveTopic(categoryToken)) {
            return m.reply(usage(prefix));
        }

        try {
            // .qotd/.dailyquote (or an explicit today/qotd word) = deterministic
            // daily quote, unless "random" was said explicitly. Bare .quote
            // is random, so consecutive calls actually vary.
            const dailyMode = !sawRandomWord && (invoked !== 'quote' || sawDailyWord);

            if (dailyMode) {
                const feed = categoryToken ? resolveFeed(categoryToken) : FEEDS.today;
                if (!feed) return m.reply(usage(prefix));
                const quote = await getQuoteOfTheDay(feed);
                if (!quote?.quote) return m.reply('❌ No quote found for ' + feed.label + ' right now. Try again later.');
                return m.reply(formatQuoteMessage(quote, { random: false }));
            }

            const quote = await getRandomQuote(categoryToken || 'today');
            if (!quote?.quote) return m.reply('❌ No quote found right now. Try again later.');
            return m.reply(formatQuoteMessage(quote, { random: true }));
        } catch (err) {
            return m.reply(friendlyError(err));
        }
    }
};
