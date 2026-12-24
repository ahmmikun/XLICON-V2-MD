const axios = require('axios');

// Livescore fixtures/results via the public Livescore web API
// (ported from Pluto/zoromd plugins/sports-scores.js).
// Response: { Ts, Sctns: [{ Ts: { Snm (league), Cnm (country),
//   Evs: [{ T1/T2: [{Nm}], Et, Est (kickoff epoch), Eps (NS/FT/live),
//           Tr1/Tr2 (score), Trh1/Trh2 (half-time) }] } }] }
const API_BASE = 'https://prod-cdn-mev-api.lsmedia1.com/api/v2/date/soccer';
const UA_HEADERS = { 'User-Agent': 'Pluto-MD/1.0 (WhatsApp bot)' };

function dateInZA(offsetDays = 0) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Johannesburg',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date());
    const get = (t) => Number(parts.find((p) => p.type === t).value);
    const base = new Date(Date.UTC(get('year'), get('month') - 1, get('day') + offsetDays));
    const yyyy = base.getUTCFullYear();
    const mm = String(base.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(base.getUTCDate()).padStart(2, '0');
    return { yyyymmdd: `${yyyy}${mm}${dd}`, label: `${dd}/${mm}/${yyyy}` };
}

const teamName = (t) => {
    if (Array.isArray(t)) return t[0]?.Nm || 'TBD';
    return t?.Nm || String(t || 'TBD');
};

const kickoffTime = (epochSec) => {
    const n = Number(epochSec);
    if (!n) return '';
    try {
        return new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Africa/Johannesburg',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).format(new Date(n * 1000));
    } catch {
        return '';
    }
};

function matchLine(e) {
    const t1 = teamName(e.T1);
    const t2 = teamName(e.T2);
    const eps = String(e.Eps || '');
    const hasScore = e.Tr1 !== undefined && e.Tr1 !== null && e.Tr1 !== '' && e.Tr2 !== undefined && e.Tr2 !== null && e.Tr2 !== '';
    if (eps === 'NS' || !hasScore) {
        const time = kickoffTime(e.Est);
        return `• ${time ? `${time} ` : ''}${t1} vs ${t2}`;
    }
    const ht = e.Trh1 !== undefined && e.Trh2 !== undefined ? ` (HT ${e.Trh1}-${e.Trh2})` : '';
    return `• ${eps} ${t1} ${e.Tr1} - ${e.Tr2} ${t2}${ht}`;
}

module.exports = {
    name: 'scores',
    aliases: ['score', 'livescore', 'fixtures'],
    category: 'sports',
    cooldown: 10,
    description: 'Livescore fixtures/results (today/tomorrow/yesterday/YYYYMMDD)',

    async execute(sock, m, args) {
        await m.react('⚽');
        const prefix = global.BOT_PREFIX || '.';
        const invoked = String(m.body || '').replace(prefix, '').trim().split(/\s+/)[0].toLowerCase() || 'scores';

        const arg = (args || []).join(' ').trim().toLowerCase();
        let yyyymmdd, label;
        if (!arg || arg === 'today') {
            ({ yyyymmdd, label } = dateInZA(0));
        } else if (arg === 'tomorrow') {
            ({ yyyymmdd, label } = dateInZA(1));
        } else if (arg === 'yesterday') {
            ({ yyyymmdd, label } = dateInZA(-1));
        } else if (/^\d{8}$/.test(arg)) {
            const mm = Number(arg.slice(4, 6));
            const dd = Number(arg.slice(6, 8));
            if (mm < 1 || mm > 12 || dd < 1 || dd > 31) {
                return m.reply(`❌ Invalid date. Example: ${prefix}${invoked} 20261207`);
            }
            yyyymmdd = arg;
            label = `${arg.slice(6, 8)}/${arg.slice(4, 6)}/${arg.slice(0, 4)}`;
        } else {
            return m.reply(`Usage: *${prefix}${invoked}* [today|tomorrow|yesterday|YYYYMMDD]\nExample: ${prefix}${invoked} tomorrow`);
        }

        let data;
        try {
            const res = await axios.get(
                `${API_BASE}/${yyyymmdd}/0?countryCode=ZA&paging=true&direction=down&locale=en`,
                { headers: UA_HEADERS, timeout: 30000, validateStatus: () => true }
            );
            if (res.status < 200 || res.status >= 300) {
                return m.reply(`❌ Livescore is unavailable right now (HTTP ${res.status}). Try again later.`);
            }
            data = res.data;
        } catch (err) {
            console.error('Scores error:', err.message);
            return m.reply('❌ Livescore is unavailable right now. Try again later.');
        }

        const sections = data?.Sctns || [];
        if (!sections.length) {
            return m.reply(`❌ No soccer matches found for ${label}.`);
        }

        const lines = [`⚽ *Livescore — Soccer ${label}*`, '_Top competitions • Source: Livescore_'];
        let shown = 0;
        for (const s of sections) {
            const ts = s.Ts || {};
            const events = ts.Evs || [];
            if (!events.length) continue;
            const league = ts.Snm || ts.CompN || 'Soccer';
            const country = ts.Cnm && ts.Cnm !== league ? ` (${ts.Cnm})` : '';
            lines.push('', `🏆 *${league}*${country}`);
            for (const e of events) {
                if (shown >= 60) break;
                lines.push(matchLine(e));
                shown++;
            }
            if (shown >= 60) break;
        }
        if (!shown) {
            return m.reply(`❌ No soccer matches found for ${label}.`);
        }
        if (data.Ts) {
            try {
                const updated = new Intl.DateTimeFormat('en-GB', {
                    timeZone: 'Africa/Johannesburg',
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                }).format(new Date(Number(data.Ts) * 1000));
                lines.push('', `⌛ Updated ${updated} SAST`);
            } catch { /* ignore */ }
        }
        return m.reply(lines.join('\n'));
    }
};
