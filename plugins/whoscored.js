const axios = require('axios');
const {
    WhoScoredError,
    LEAGUE_LIST,
    TOP5_TOKENS,
    resolveLeague,
    fetchPlayerStatsTable,
    searchPlayersByName,
    getPlayerRowsById,
    getPlayerDetail,
    formatPlayerCard,
    formatLeaderboard,
    playerPhotoUrl,
    fmtRating,
    fmtPerGame,
    STAT_LABELS,
} = require('../lib/whoscored.js');

// WhoScored player stats (ported from Pluto/zoromd plugins/sports-whoscored.js;
// photos come from our Pinterest worker API instead of Pluto's scraper).
//
//   .player <name>                player card + photo (Top-5 leagues search)
//   .player <name> in <league>    search one league / ucl
//   .player <n>                   pick #n from the last ambiguous search
//   .player <id>                  player card by WhoScored player id
//   .topplayers [league] [n]      highest rated this season
//   .topscorers [league] [n]      most goals this season
//   .wsstats [league] [category] [n]   summary|offensive|defensive|passing
//   .whoscored                    help + league list
// Leagues: epl bundesliga laliga seriea ligue1 ucl championship
//          eredivisie ligaportugal superlig (default: top5 / epl for lists)

const CATEGORIES = ['summary', 'offensive', 'defensive', 'passing'];

// Last ambiguous search per chat+user, so `.player 2` can pick a result.
const pending = new Map();
const PENDING_TTL_MS = 10 * 60 * 1000;
const pendingKey = (m) => `${m.from}|${m.sender}`;

function friendlyError(err) {
    if (typeof err === 'string') return err;
    if (err instanceof WhoScoredError) {
        if (err.code === 'WS_BLOCKED') {
            return `🚫 WhoScored is blocking this bot's network (Cloudflare 403).\nTry again later, run the bot on a different network/VPS (this IP is flagged), or set WHOSC_COOKIE in the environment with cookies from a browser session that loads whoscored.com.`;
        }
        if (err.code === 'WS_TIMEOUT') return '⌛ WhoScored took too long to respond. Try again in a bit.';
        return `⚠️ WhoScored unavailable right now (${err.message}). Try again in a bit.`;
    }
    console.error('WhoScored error:', err);
    return '⚠️ WhoScored unavailable right now. Try again in a bit.';
}

function usage(prefix) {
    return [
        `Usage: *${prefix}player* <name>`,
        `Example: ${prefix}player Haaland`,
        `One league: ${prefix}player Haaland in ucl`,
        `Leagues: ${LEAGUE_LIST.join(' ')} (default search: Top 5 leagues)`,
        `Also: ${prefix}topplayers [league] [n] • ${prefix}topscorers [league] [n] • ${prefix}wsstats [league] [summary|offensive|defensive|passing] [n]`,
    ].join('\n');
}

function splitLeague(raw) {
    const colon = raw.match(/^([a-z0-9-]+)\s*:\s*(.+)$/i);
    if (colon) {
        const league = resolveLeague(colon[1]);
        if (league) return { query: colon[2].trim(), league };
    }
    const trailing = raw.match(/^(.+?)\s+in\s+([a-z0-9-]+)\s*$/i);
    if (trailing) {
        const league = resolveLeague(trailing[2]);
        if (league) return { query: trailing[1].trim(), league };
    }
    return { query: raw, league: null };
}

// One Pinterest photo about the searched thing, via our Pinterest worker
// API, with a hard time cap so a slow Pinterest can never stall the stats.
async function searchImagesSafe(query) {
    const timeoutMs = 12000;
    let timer = null;
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve([]), timeoutMs); });
    const work = (async () => {
        try {
            const { data } = await axios.get(
                `https://ab-pinetrest.abrahamdw882.workers.dev/?query=${encodeURIComponent(query)}`,
                { timeout: 12000 }
            );
            const items = Array.isArray(data?.data) ? data.data : [];
            return items
                .map((item) => item.image || item.url || item.src || item.imageUrl)
                .filter((u) => typeof u === 'string' && u.startsWith('https://'))
                .slice(0, 5);
        } catch {
            return [];
        }
    })();
    try {
        return await Promise.race([work, timeout]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

// Send exactly one image (first URL WhatsApp accepts), else plain text.
async function sendWithImage(sock, m, caption, imageUrls = []) {
    for (const url of imageUrls) {
        try {
            await sock.sendMessage(
                m.from,
                { image: { url }, caption },
                { quoted: { key: m.key, message: m.message } }
            );
            return url;
        } catch { /* dead/blocked pin: try the next candidate */ }
    }
    await m.reply(caption);
    return null;
}

async function sendCard(sock, m, player) {
    const imageQuery = [player.name, player.teamName, 'football'].filter(Boolean).join(' ');
    const detailPromise = getPlayerDetail(player.playerId, { tournamentId: player.tournamentId, teamId: player.teamId })
        .catch((e) => {
            if (e instanceof WhoScoredError && e.code !== 'WS_BLOCKED') return null;
            throw e;
        });
    const [detail, pinImages] = await Promise.all([detailPromise, searchImagesSafe(imageQuery)]);
    const caption = formatPlayerCard(player, detail);
    return sendWithImage(sock, m, caption, [...pinImages, playerPhotoUrl(player.playerId)]);
}

async function handlePlayer(sock, m, text, prefix) {
    let raw = String(text || '').trim();
    if (!raw) throw usage(prefix);
    const { query, league } = splitLeague(raw);
    raw = query;

    if (/^\d+$/.test(raw)) {
        const entry = pending.get(pendingKey(m));
        if (entry && Date.now() - entry.at < PENDING_TTL_MS) {
            const pick = entry.candidates[Number(raw) - 1];
            if (pick) {
                pending.delete(pendingKey(m));
                return sendCard(sock, m, pick);
            }
        }
        const tokens = league ? league.tokens : `${TOP5_TOKENS},12`;
        const rows = await getPlayerRowsById(raw, { tournamentOptions: tokens });
        if (!rows.length) {
            throw `No player with id ${raw} found in ${league ? league.label : 'Top 5 leagues + Champions League'} this season.\n${usage(prefix)}`;
        }
        const best = rows.reduce((a, b) => ((b.apps || 0) > (a.apps || 0) ? b : a), rows[0]);
        return sendCard(sock, m, best);
    }

    const tokens = league ? league.tokens : TOP5_TOKENS;
    const results = await searchPlayersByName(raw, { tournamentOptions: tokens });
    if (!results.length) {
        const scope = league ? league.label : 'the Top 5 leagues';
        const hint = league ? LEAGUE_LIST.filter((k) => k !== league.key).join(' ') : 'ucl championship eredivisie ligaportugal superlig';
        throw `No player matching "${raw}" found in ${scope} this season.\nTry the full name, or another league: ${prefix}player ${raw} in <league>\nLeagues: ${hint}`;
    }
    const top = results[0];
    const rival = results[1];
    const clear = top.score >= 75 && (!rival || top.score - rival.score >= 15);
    if (!clear) {
        const candidates = results.slice(0, 6).map((r) => r.player);
        pending.set(pendingKey(m), { at: Date.now(), candidates });
        const lines = [`🔎 ${candidates.length} players match "${raw}" — reply with a number:`];
        candidates.forEach((p, i) => {
            lines.push(`${i + 1}. *${p.name}* (${p.teamName || '?'} • ${p.tournamentName || '?'}) — ⭐ ${fmtRating(p.rating)} • ${p.apps ?? '-'} apps`);
        });
        lines.push('', `Example: *${prefix}player 1*`);
        return m.reply(lines.join('\n'));
    }
    return sendCard(sock, m, top.player);
}

function parseListArgs(text) {
    const raw = String(text || '');
    const num = raw.match(/\d+/);
    const limit = num ? Math.min(20, Math.max(5, parseInt(num[0], 10))) : 10;
    const category = (raw.toLowerCase().match(new RegExp(`\\b(${CATEGORIES.join('|')})\\b`)) || [])[1] || null;
    const stripped = raw
        .replace(/\d+/g, ' ')
        .replace(new RegExp(`\\b(${CATEGORIES.join('|')})\\b`, 'gi'), ' ')
        .replace(/\b(in|top)\b/gi, ' ');
    const league = resolveLeague(stripped.replace(/\s+/g, ' ').trim()) || resolveLeague(stripped.replace(/[^a-z0-9]/gi, ''));
    return { limit, category, league };
}

async function handleList(sock, m, text, command) {
    const { limit, category, league } = parseListArgs(text);
    const lg = league || resolveLeague('epl');
    let subcategory = 'all';
    let sortBy = 'Rating';
    let title = `🏆 *Top rated — ${lg.label}*`;
    let detailFn = (p) => `⭐ ${fmtRating(p.rating)} • ${p.apps ?? '-'} apps • ⚽ ${p.goal ?? 0} 🅰️ ${p.assistTotal ?? 0}`;
    if (command === 'topscorers') {
        sortBy = 'goal';
        title = `⚽ *Top scorers — ${lg.label}*`;
        detailFn = (p) => `⚽ ${p.goal ?? 0} • 🅰️ ${p.assistTotal ?? 0} • ⭐ ${fmtRating(p.rating)} • ${p.minsPlayed ?? '-'}'`;
    } else if (command === 'wsstats') {
        subcategory = category === 'summary' || !category ? 'all' : category;
        const label = subcategory === 'all' ? 'Summary' : subcategory[0].toUpperCase() + subcategory.slice(1);
        title = `📊 *${label} — ${lg.label}* (by rating)`;
    }
    const { players, statColumns } = await fetchPlayerStatsTable({
        tournamentOptions: lg.tokens,
        subcategory,
        sortBy,
        sortAscending: 'false',
        pick: limit,
        page: 1,
        isMinApp: true,
    });
    if (!players.length) throw `No players found for ${lg.label} right now. Try again later.`;
    if (command === 'wsstats') {
        const metric = (statColumns || []).find((c) => !['apps', 'subOn', 'minsPlayed'].includes(c)) || 'goal';
        const label = STAT_LABELS[metric] || metric;
        detailFn = (p) => `⭐ ${fmtRating(p.rating)} • ${label}: ${metric.endsWith('PerGame') ? fmtPerGame(p[metric]) : (p[metric] ?? '-')}`;
    }
    const season = players[0]?.seasonName ? ` ${players[0].seasonName}` : '';
    const caption = formatLeaderboard(players.slice(0, limit), { title: `${title}${season}`, detailFn });
    const pinImages = await searchImagesSafe(`${lg.label} football`);
    return sendWithImage(sock, m, caption, pinImages);
}

function helpText(prefix) {
    return [
        '⚽ *WhoScored — player stats*',
        '',
        `*${prefix}player* <name> — full card + a Pinterest photo of the player`,
        `  e.g. ${prefix}player Haaland`,
        `  e.g. ${prefix}player Vinicius in laliga`,
        '  Search covers Premier League, Bundesliga, LaLiga, Serie A and Ligue 1 by default.',
        `  If several players match, reply ${prefix}player <number>.`,
        `  ${prefix}player <id> — card by WhoScored player id`,
        '',
        `*${prefix}topplayers* [league] [n] — highest rated (asks for a min. appearances)`,
        `*${prefix}topscorers* [league] [n] — most goals`,
        `*${prefix}wsstats* [league] [summary|offensive|defensive|passing] [n]`,
        '',
        `Leagues: ${LEAGUE_LIST.join(' ')}`,
        `Examples: ${prefix}topplayers epl 5 • ${prefix}topscorers ucl • ${prefix}wsstats bundesliga defensive`,
        '',
        '_Stats live from whoscored.com/statistics, photo from Pinterest (WhoScored photo if no pin found). If WhoScored blocks the bot\'s network you\'ll get a 403 message instead — run the bot on another network/VPS._',
    ].join('\n');
}

module.exports = {
    name: 'player',
    aliases: ['playerinfo', 'pinfo', 'wsplayer', 'topplayers', 'topscorers', 'wsstats', 'whoscored'],
    category: 'sports',
    cooldown: 10,
    description: 'WhoScored player stats (.player, .topplayers, .topscorers, .wsstats)',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';
        const invoked = String(m.body || '')
            .replace(prefix, '')
            .trim()
            .split(/\s+/)[0]
            .toLowerCase();

        try {
            if (invoked === 'whoscored') {
                await m.react('⚽');
                return m.reply(helpText(prefix));
            }
            if (invoked === 'player' || invoked === 'playerinfo' || invoked === 'pinfo' || invoked === 'wsplayer') {
                await m.react('⚽');
                return await handlePlayer(sock, m, (args || []).join(' '), prefix);
            }
            await m.react('🏆');
            return await handleList(sock, m, (args || []).join(' '), invoked);
        } catch (err) {
            return m.reply(friendlyError(err));
        }
    }
};
