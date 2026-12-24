/**
 * BrainyQuote client (ported from Pluto/zoromd lib/brainyquote.js).
 *
 * Random quotes come from the topic pages (/topics/<slug>), so consecutive
 * calls vary. Quote-of-the-day comes from the official RSS feeds
 * (item[0], same quote all day). Topic pages are tried first; if they are
 * blocked/unreachable the RSS pool is used as fallback.
 *
 * NOTE: brainyquote.com sits behind Cloudflare bot challenges — some
 * networks get a hard 403. That surfaces as BQ_BLOCKED, never empty data.
 * Formatted messages deliberately do NOT include the source URL.
 */

const axios = require('axios');

const SITE_BASE = 'https://www.brainyquote.com';
const FEED_BASE = `${SITE_BASE}/link/`;
const QOTD_PAGE = `${SITE_BASE}/quote_of_the_day`;

const HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: QOTD_PAGE,
    'sec-ch-ua': '"Not:A-Brand";v="99", "Google Chrome";v="145", "Chromium";v="145"',
    'sec-ch-ua-mobile': '?0',
    'sec-ch-ua-platform': '"Windows"',
};

class BrainyQuoteError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}

const FEEDS = {
    today: { key: 'today', label: "Today's Quote", file: 'quotebr.rss', aliases: ['today', 'qotd', 'daily', 'quote', 'general'] },
    art: { key: 'art', label: 'Art Quote of the Day', file: 'quotear.rss', aliases: ['art', 'artist'] },
    funny: { key: 'funny', label: 'Funny Quote of the Day', file: 'quotefu.rss', aliases: ['funny', 'humor', 'humour', 'fun'] },
    love: { key: 'love', label: 'Love Quote of the Day', file: 'quotelo.rss', aliases: ['love', 'romance', 'romantic'] },
    nature: { key: 'nature', label: 'Nature Quote of the Day', file: 'quotena.rss', aliases: ['nature', 'natural'] },
};
const FEED_KEYS = Object.keys(FEEDS);

const feedByAlias = new Map();
for (const feed of Object.values(FEEDS)) {
    feedByAlias.set(feed.key, feed);
    for (const alias of feed.aliases) feedByAlias.set(alias, feed);
}

function resolveFeed(input) {
    const key = String(input ?? '').trim().toLowerCase().replace(/[^a-z]/g, '');
    if (!key) return FEEDS.today;
    return feedByAlias.get(key) || null;
}

const TOPICS = {
    inspirational: { key: 'inspirational', label: 'Inspirational Quotes', slug: 'inspirational-quotes', aliases: ['inspirational', 'inspire', 'inspiration'] },
    motivational: { key: 'motivational', label: 'Motivational Quotes', slug: 'motivational-quotes', aliases: ['motivational', 'motivate', 'motivation'] },
    positive: { key: 'positive', label: 'Positive Quotes', slug: 'positive-quotes', aliases: ['positive', 'positivity'] },
    friendship: { key: 'friendship', label: 'Friendship Quotes', slug: 'friendship-quotes', aliases: ['friendship', 'friends', 'friend'] },
    life: { key: 'life', label: 'Life Quotes', slug: 'life-quotes', aliases: ['life'] },
    love: { key: 'love', label: 'Love Quotes', slug: 'love-quotes', aliases: ['love', 'romance', 'romantic'] },
    change: { key: 'change', label: 'Change Quotes', slug: 'change-quotes', aliases: ['change'] },
    god: { key: 'god', label: 'God Quotes', slug: 'god-quotes', aliases: ['god'] },
    funny: { key: 'funny', label: 'Funny Quotes', slug: 'funny-quotes', aliases: ['funny', 'humor', 'humour', 'fun'] },
    art: { key: 'art', label: 'Art Quotes', slug: 'art-quotes', aliases: ['art', 'artist'] },
    nature: { key: 'nature', label: 'Nature Quotes', slug: 'nature-quotes', aliases: ['nature', 'natural'] },
};
const TOPIC_KEYS = Object.keys(TOPICS);
const RANDOM_TOPIC_KEYS = ['inspirational', 'motivational', 'life', 'positive', 'friendship', 'funny', 'love', 'change', 'god'];

const topicByAlias = new Map();
for (const topic of Object.values(TOPICS)) {
    topicByAlias.set(topic.key, topic);
    for (const alias of topic.aliases) topicByAlias.set(alias, topic);
}

function resolveTopic(input) {
    const key = String(input ?? '').trim().toLowerCase().replace(/[^a-z]/g, '');
    if (!key) return null;
    return topicByAlias.get(key) || null;
}

function topicUrl(topic, page = 1) {
    const t = typeof topic === 'string' ? resolveTopic(topic) : topic;
    if (!t) throw new BrainyQuoteError('BQ_BADFEED', `Unknown BrainyQuote topic: ${topic}`);
    return page > 1 ? `${SITE_BASE}/topics/${t.slug}_${page}` : `${SITE_BASE}/topics/${t.slug}`;
}

function feedUrl(feed) {
    const f = typeof feed === 'string' ? resolveFeed(feed) : feed;
    if (!f) throw new BrainyQuoteError('BQ_BADFEED', `Unknown BrainyQuote feed: ${feed}`);
    return `${FEED_BASE}${f.file}`;
}

// --- XML/HTML helpers -------------------------------------------------------
const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };

function safeCodePoint(n) {
    try { return Number.isFinite(n) ? String.fromCodePoint(n) : ''; } catch { return ''; }
}

function decodeEntities(s) {
    return String(s ?? '')
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => safeCodePoint(parseInt(hex, 16)))
        .replace(/&#(\d+);/g, (_, dec) => safeCodePoint(parseInt(dec, 10)))
        .replace(/&([a-zA-Z]+);/g, (m, name) => NAMED_ENTITIES[name] ?? m);
}

function stripTags(s) {
    return String(s ?? '').replace(/<[^>]*>/g, ' ');
}

function tagText(block, tag) {
    const m = String(block || '').match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
    if (!m) return '';
    const inner = m[1].trim();
    const cdata = inner.match(/^<!\[CDATA\[([\s\S]*)\]\]>$/);
    return (cdata ? cdata[1] : inner).trim();
}

function cleanQuoteText(raw) {
    const text = decodeEntities(stripTags(raw)).replace(/\s+/g, ' ').trim();
    const unquoted = text.replace(/^["“]/, '').replace(/["”]$/, '').trim();
    return unquoted || text;
}

function parseRss(xml) {
    const doc = String(xml || '');
    if (!/<item[\s>]/i.test(doc)) throw new BrainyQuoteError('BQ_PARSE', 'No <item> found in BrainyQuote feed');
    const channelTitle = decodeEntities(stripTags(tagText(doc.split(/<item[\s>]/i)[0], 'title')));
    const items = [...doc.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((m) => {
        const item = m[1];
        return {
            author: decodeEntities(stripTags(tagText(item, 'title'))).trim(),
            quote: cleanQuoteText(tagText(item, 'description')),
            pubDate: decodeEntities(stripTags(tagText(item, 'pubDate'))).trim(),
        };
    }).filter((i) => i.quote || i.author);
    if (!items.length) throw new BrainyQuoteError('BQ_PARSE', 'No quotes parsed from BrainyQuote feed');
    const ttl = Number(tagText(doc, 'ttl'));
    return {
        title: channelTitle,
        ttlMinutes: Number.isFinite(ttl) && ttl > 0 ? ttl : 1440,
        items,
    };
}

function parseTopicHtml(html) {
    const doc = String(html || '');
    const re = /<a\s+href="(\/quotes\/[^"]+)"[^>]*class="[^"]*\bb-qt\b[^"]*"[^>]*>([\s\S]*?)<\/a>\s*<a\s+href="(\/authors\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const seen = new Set();
    const items = [];
    for (const m of doc.matchAll(re)) {
        const key = m[1];
        if (seen.has(key)) continue;
        seen.add(key);
        const quote = decodeEntities(stripTags(m[2])).replace(/\s+/g, ' ').trim();
        if (!quote) continue;
        items.push({
            quote,
            author: decodeEntities(stripTags(m[4])).replace(/\s+/g, ' ').trim(),
            pubDate: '',
        });
    }
    return items;
}

function parseTopicMaxPage(html, slug) {
    const pages = [...String(html || '').matchAll(new RegExp(`/topics/${slug}_(\\d+)`, 'g'))].map((m) => Number(m[1]));
    return pages.length ? Math.max(...pages) : 1;
}

// --- Fetching ---------------------------------------------------------------
async function httpGetText(url, accept) {
    let res;
    try {
        res = await axios.get(url, {
            headers: { ...HEADERS, Accept: accept },
            timeout: 20000,
            responseType: 'text',
            validateStatus: () => true,
        });
    } catch (err) {
        if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
            throw new BrainyQuoteError('BQ_TIMEOUT', 'BrainyQuote took too long to respond');
        }
        throw new BrainyQuoteError('BQ_NETWORK', err.message || 'Network error');
    }
    if (res.status === 403 || res.status === 429) {
        throw new BrainyQuoteError('BQ_BLOCKED', `BrainyQuote blocked this network (HTTP ${res.status}, Cloudflare)`);
    }
    if (res.status < 200 || res.status >= 300) {
        throw new BrainyQuoteError('BQ_HTTP', `HTTP ${res.status}`);
    }
    const text = typeof res.data === 'string' ? res.data : String(res.data ?? '');
    if (!text) throw new BrainyQuoteError('BQ_PARSE', 'Empty BrainyQuote response');
    return text;
}

const feedCache = new Map();
const topicPageCounts = new Map();

async function getQuoteFeed(category = 'today') {
    const feed = typeof category === 'string' ? resolveFeed(category) : category;
    if (!feed) throw new BrainyQuoteError('BQ_BADFEED', `Unknown BrainyQuote feed: ${category}`);

    const hit = feedCache.get(feed.key);
    if (hit && Date.now() - hit.at < hit.ttlMs) return hit.result;

    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const parsed = parseRss(await httpGetText(feedUrl(feed), 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8'));
            const result = { feed, ...parsed };
            feedCache.set(feed.key, { at: Date.now(), ttlMs: Math.min(result.ttlMinutes, 1440) * 60 * 1000, result });
            return result;
        } catch (err) {
            if (err instanceof BrainyQuoteError && err.code !== 'BQ_HTTP') throw err;
            lastErr = err;
            if (attempt === 0) await new Promise((r) => setTimeout(r, 800));
        }
    }
    throw lastErr || new BrainyQuoteError('BQ_NETWORK', 'Network error');
}

async function getQuoteOfTheDay(category = 'today') {
    const result = await getQuoteFeed(category);
    return { ...result.items[0], feed: result.feed, feedTitle: result.title };
}

const pickIndex = (random, len) => Math.min(len - 1, Math.max(0, Math.floor(random() * len)));

async function fetchTopicPage(topic, page) {
    const url = topicUrl(topic, page);
    const html = await httpGetText(url, 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8');
    const items = parseTopicHtml(html);
    if (!items.length) throw new BrainyQuoteError('BQ_PARSE', `No quotes parsed from ${url}`);
    return { items, maxPage: parseTopicMaxPage(html, topic.slug) };
}

async function getRandomTopicQuote(category) {
    let topic = category ? resolveTopic(category) : null;
    if (category && !topic && !resolveFeed(category)) {
        throw new BrainyQuoteError('BQ_BADFEED', `Unknown BrainyQuote topic/feed: ${category}`);
    }
    if (!topic) topic = TOPICS[RANDOM_TOPIC_KEYS[pickIndex(Math.random, RANDOM_TOPIC_KEYS.length)]];

    let maxPages = topicPageCounts.get(topic.key);
    let firstPage = null;
    if (!maxPages) {
        firstPage = await fetchTopicPage(topic, 1);
        maxPages = firstPage.maxPage || 1;
        topicPageCounts.set(topic.key, maxPages);
    }
    const page = 1 + pickIndex(Math.random, maxPages);
    const fetched = page === 1 && firstPage ? firstPage : await fetchTopicPage(topic, page);
    return {
        ...fetched.items[pickIndex(Math.random, fetched.items.length)],
        feed: { key: topic.key, label: topic.label },
        feedTitle: topic.label,
    };
}

async function getRandomQuoteFromFeeds(category = 'today') {
    const feed = resolveFeed(category);
    if (feed && feed.key !== 'today') {
        const result = await getQuoteFeed(feed);
        return { ...result.items[pickIndex(Math.random, result.items.length)], feed: result.feed, feedTitle: result.title };
    }
    const settled = await Promise.allSettled(FEED_KEYS.map((k) => getQuoteFeed(k)));
    const seen = new Set();
    const pool = [];
    for (const s of settled) {
        if (s.status !== 'fulfilled') continue;
        for (const item of s.value.items) {
            const dedupeKey = item.quote.toLowerCase();
            if (seen.has(dedupeKey)) continue;
            seen.add(dedupeKey);
            pool.push({ ...item, feed: s.value.feed, feedTitle: s.value.title });
        }
    }
    if (!pool.length) {
        const failed = settled.find((s) => s.status === 'rejected');
        throw failed?.reason || new BrainyQuoteError('BQ_PARSE', 'No quotes available from BrainyQuote feeds');
    }
    return pool[pickIndex(Math.random, pool.length)];
}

// Random quote: topic-page pool first; RSS pool as fallback when blocked.
async function getRandomQuote(category = 'today') {
    if (category && !resolveTopic(category) && !resolveFeed(category)) {
        throw new BrainyQuoteError('BQ_BADFEED', `Unknown BrainyQuote topic/feed: ${category}`);
    }
    try {
        return await getRandomTopicQuote(category);
    } catch (err) {
        if (!(err instanceof BrainyQuoteError)) throw err;
        return await getRandomQuoteFromFeeds(category);
    }
}

// --- Formatting (pure) -------------------------------------------------------
function formatDate(pubDate) {
    const d = new Date(pubDate);
    if (Number.isNaN(d.getTime())) return '';
    try {
        return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
    } catch { return ''; }
}

// WhatsApp message for one quote. Deliberately includes NO source URL.
function formatQuoteMessage(quote, { random = false } = {}) {
    const feedLabel = quote.feed?.label || quote.feedTitle || "Today's Quote";
    const heading = random ? `${feedLabel} (random pick)` : feedLabel;
    const lines = [`💬 *${heading}*`];
    const date = formatDate(quote.pubDate);
    if (date) lines.push(`📅 ${date}`);
    lines.push('', `_${quote.quote}_`);
    if (quote.author) lines.push('', `— *${quote.author}*`);
    return lines.join('\n');
}

module.exports = {
    BrainyQuoteError,
    FEEDS,
    FEED_KEYS,
    TOPICS,
    TOPIC_KEYS,
    resolveFeed,
    resolveTopic,
    feedUrl,
    topicUrl,
    parseRss,
    parseTopicHtml,
    parseTopicMaxPage,
    decodeEntities,
    getQuoteFeed,
    getQuoteOfTheDay,
    getRandomQuote,
    formatQuoteMessage,
};
