/**
 * Menu builder shared by .menu, .menu2 and .cmdinfo.
 *
 * Menus are generated from the live plugin registry (global.pluginRegistry,
 * set by the loader in index.js) instead of hardcoded command lists, so the
 * menu can never drift out of sync with the commands that actually exist.
 *
 * A plugin may declare its own `category` field; otherwise the
 * CATEGORY_BY_COMMAND map below is used, falling back to 'general'.
 * Plugins flagged `ownerOnly: true` (or in the 'owner' category) are only
 * shown to owners/devs.
 */

const SMALL_CAPS = {
    a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ',
    i: 'ɪ', j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ',
    q: 'ǫ', r: 'ʀ', s: 's', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x',
    y: 'ʏ', z: 'ᴢ',
};

function toSmallCaps(text) {
    return String(text || '').replace(/[a-zA-Z]/g, (ch) => SMALL_CAPS[ch.toLowerCase()] || ch);
}

const CATEGORIES = [
    { key: 'general', icon: '⚙️', label: 'General' },
    { key: 'downloaders', icon: '📥', label: 'Downloaders' },
    { key: 'tools', icon: '🛠️', label: 'Tools' },
    { key: 'ai', icon: '🤖', label: 'AI' },
    { key: 'fun', icon: '🎭', label: 'Fun' },
    { key: 'anime', icon: '🎌', label: 'Anime' },
    { key: 'sports', icon: '⚽', label: 'Sports' },
    { key: 'group', icon: '👥', label: 'Group' },
    { key: 'admin', icon: '🛡️', label: 'Admin' },
    { key: 'owner', icon: '👑', label: 'Owner' },
];

const CATEGORY_KEYS = new Set(CATEGORIES.map((c) => c.key));

// Category assignment for the built-in plugins. New plugins should prefer
// declaring `category: '<key>'` on their exports; this map is the fallback.
const CATEGORY_BY_COMMAND = {
    addowner: 'owner',
    aivoice: 'ai',
    ai: 'ai',
    'ai-search': 'ai',
    alive: 'general',
    apk: 'downloaders',
    all: 'group',
    agecalculator: 'tools',
    antilink: 'admin',
    antigst: 'group',
    autorise: 'fun',
    autoreact: 'fun',
    bible: 'fun',
    bluearchive: 'fun',
    channelid: 'tools',
    clip: 'downloaders',
    cmdinfo: 'general',
    ppcouple: 'group',
    creator: 'general',
    del: 'tools',
    deltmp: 'tools',
    exec: 'owner',
    facebook: 'downloaders',
    flag: 'fun',
    forward: 'tools',
    genimg: 'ai',
    ginfo: 'group',
    group: 'group',
    groupstatus: 'group',
    guessgender: 'fun',
    guide: 'general',
    husbando: 'anime',
    img: 'downloaders',
    instadl: 'downloaders',
    join: 'group',
    kick: 'admin',
    kitsune: 'anime',
    link: 'group',
    logger: 'owner',
    menu: 'general',
    menu2: 'general',
    'mention-owner': 'group',
    neko: 'anime',
    niggareply: 'fun',
    ocr: 'tools',
    ping: 'general',
    play: 'downloaders',
    poll: 'tools',
    profilepic: 'tools',
    promote: 'admin',
    readmore: 'tools',
    resize: 'tools',
    retag: 'group',
    rsticker: 'tools',
    save: 'tools',
    self: 'owner',
    setpp: 'owner',
    setprefix: 'owner',
    shazam: 'tools',
    sticker: 'tools',
    style: 'tools',
    tagall: 'group',
    tagme: 'group',
    textpro: 'tools',
    tiktok: 'downloaders',
    tourl: 'tools',
    tts: 'tools',
    tts2: 'tools',
    tweet: 'downloaders',
    uptime: 'general',
    viewonce: 'tools',
    waifu: 'anime',
    weather: 'tools',
    welcome: 'group',
    write: 'tools',
    xlicon: 'fun',
    ymp4: 'downloaders',
    ytmp3: 'downloaders',
    ytsearch: 'downloaders',

    // Commands ported from Pluto (zoromd) that XLICON did not have.
    blur: 'tools',
    broadcast: 'owner',
    calc: 'tools',
    coinflip: 'fun',
    define: 'tools',
    dice: 'fun',
    quote: 'fun',
    remind: 'tools',
    revoke: 'admin',
    rps: 'fun',
    rules: 'group',
    setdesc: 'admin',
    stats: 'general',
    tagadmin: 'group',
    toimg: 'tools',
    tr: 'tools',
    trivia: 'fun',
    truthdare: 'fun',
    warn: 'group',
    squidgame: 'fun',
    scores: 'sports',
    player: 'sports',
};

function resolveCategory(plugin) {
    if (plugin && typeof plugin.category === 'string' && CATEGORY_KEYS.has(plugin.category)) {
        return plugin.category;
    }
    const mapped = CATEGORY_BY_COMMAND[String(plugin?.name || '').toLowerCase()];
    return mapped && CATEGORY_KEYS.has(mapped) ? mapped : 'general';
}

function isOwnerOnly(plugin) {
    return plugin?.ownerOnly === true || resolveCategory(plugin) === 'owner';
}

/**
 * Accepts the loader Map (name/alias -> plugin), an array of plugins, or
 * nothing. Returns deduped, loadable plugins sorted by name.
 */
function collectPlugins(input) {
    const source = input instanceof Map
        ? [...new Set(input.values())]
        : Array.isArray(input)
            ? input
            : [];
    const byName = new Map();
    for (const plugin of source) {
        if (!plugin || typeof plugin.execute !== 'function' || !plugin.name) continue;
        if (plugin.hidden === true) continue;
        const key = String(plugin.name).toLowerCase();
        if (!byName.has(key)) byName.set(key, plugin);
    }
    return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function registryPlugins() {
    return collectPlugins(global.pluginRegistry);
}

function visiblePlugins(plugins, { isOwner = false } = {}) {
    return collectPlugins(plugins).filter((p) => isOwner || !isOwnerOnly(p));
}

function groupPlugins(plugins) {
    const grouped = new Map();
    for (const category of CATEGORIES) grouped.set(category.key, []);
    for (const plugin of collectPlugins(plugins)) {
        grouped.get(resolveCategory(plugin)).push(plugin);
    }
    return CATEGORIES
        .map((category) => ({ ...category, plugins: grouped.get(category.key) }))
        .filter((group) => group.plugins.length > 0);
}

function formatUptime(totalSeconds) {
    let s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const d = Math.floor(s / 86400); s -= d * 86400;
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    const parts = [];
    if (d) parts.push(`${d}d`);
    if (h) parts.push(`${h}h`);
    if (m) parts.push(`${m}m`);
    parts.push(`${s}s`);
    return parts.join(' ');
}

function headerLines(plugins, opts) {
    const user = String(opts.user || 'User').slice(0, 30);
    return [
        '┌─ム xʟɪᴄᴏɴ ᴍᴜʟᴛɪᴅᴇᴠɪᴄᴇ',
        `│ *ғᴏᴜɴᴅᴇʀ:* ${opts.founder || 'ahmmikun'}`,
        `│ *ᴏᴡɴᴇʀ:* ${opts.ownerName || 'ABZTECH'}`,
        `│ *ᴜsᴇʀ:* ${user}`,
        `│ *ᴅᴀᴛᴇ:* ${opts.date || '-'}`,
        `│ *ᴛɪᴍᴇ:* ${opts.time || '-'}`,
        `│ *ᴘʀᴇғɪx:* ${opts.prefix || '.'}`,
        `│ *ᴜᴘᴛɪᴍᴇ:* ${opts.uptime || formatUptime(process.uptime())}`,
        `│ *ᴄᴏᴍᴍᴀɴᴅs:* ${collectPlugins(plugins).length}`,
        '╰──────────────╯',
    ];
}

function buildMenuText(plugins, opts = {}) {
    const prefix = opts.prefix || '.';
    const visible = visiblePlugins(plugins, { isOwner: !!opts.isOwner });
    const lines = [...headerLines(visible, opts), ''];

    for (const group of groupPlugins(visible)) {
        lines.push(`┌─ム ${group.icon} *${toSmallCaps(group.label)}*`);
        for (const plugin of group.plugins) {
            lines.push(`│ ᪣ ${prefix}${toSmallCaps(plugin.name)}`);
        }
        lines.push('│', '');
    }

    lines.push('╰─────────◆────────╯');
    lines.push('> 「 𝙏𝙞𝙢𝙚 - 𝙏𝙞𝙢𝙚𝙡𝙚𝙨𝙨 」');
    return lines.join('\n').trim();
}

/** Short banner used as the image caption (WhatsApp caps captions ~1024 chars). */
function buildMenuCaption(plugins, opts = {}) {
    return [
        ...headerLines(visiblePlugins(plugins, { isOwner: !!opts.isOwner }), opts),
        `> ${toSmallCaps('Full menu below')}`,
        '> 「 𝙏𝙞𝙢𝙚 - 𝙏𝙞𝙢𝙚𝙡𝙚𝙨𝙨 」',
    ].join('\n');
}

/** Baileys interactive-list sections for .menu2; tapping a row runs the command. */
function buildInteractiveSections(plugins, { prefix = '.', isOwner = false } = {}) {
    return groupPlugins(visiblePlugins(plugins, { isOwner })).map((group) => ({
        title: `${group.icon} ${group.label.toUpperCase()}`,
        rows: group.plugins.map((plugin) => ({
            header: plugin.name,
            title: String(plugin.description || plugin.name).slice(0, 60),
            id: `${prefix}${plugin.name}`,
        })),
    }));
}

module.exports = {
    CATEGORIES,
    CATEGORY_BY_COMMAND,
    toSmallCaps,
    resolveCategory,
    isOwnerOnly,
    collectPlugins,
    registryPlugins,
    visiblePlugins,
    groupPlugins,
    formatUptime,
    buildMenuText,
    buildMenuCaption,
    buildInteractiveSections,
};
