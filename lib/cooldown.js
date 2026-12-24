/**
 * Command cooldowns (ported from Pluto/zoromd lib/cooldown.js + core/dispatch.js).
 *
 * Two layers, both in-memory:
 *  1. Global: 30s between any commands per user. Group admins, owners and
 *     devs are exempt (checked by the caller in index.js), and a small
 *     EXEMPT list of instant commands can always be used.
 *  2. Per-plugin: a plugin may set `cooldown: <seconds>` in its exports.
 *     Applies per user per command; owners/devs are exempt (admins are not).
 *
 * Blocked attempts do not extend the timer.
 */

const GLOBAL_COOLDOWN_MS = 30000;

// Commands that can be used anytime (Pluto's list, adapted to XLICON names).
const EXEMPT = /^(menu|help|cmdlist|commands|ping|uptime|alive|stats|botstats)$/i;

const lastGlobal = new Map(); // bare sender id -> last command timestamp
const pluginUntil = new Map(); // `${plugin}:${bareId}` -> expiry timestamp

function bareId(jid) {
    return String(jid || '').split('@')[0].split(':')[0];
}

function checkGlobalCooldown(jid, commandName) {
    const cmd = String(commandName || '').toLowerCase();
    if (!cmd || EXEMPT.test(cmd)) return { ok: true };

    const key = bareId(jid);
    if (!key) return { ok: true };

    const now = Date.now();
    const wait = GLOBAL_COOLDOWN_MS - (now - (lastGlobal.get(key) || 0));
    if (wait > 0) return { ok: false, wait: Math.ceil(wait / 1000) };

    lastGlobal.set(key, now);
    return { ok: true };
}

function checkPluginCooldown(jid, pluginName, cooldownSecs) {
    const secs = parseInt(cooldownSecs) || 0;
    if (secs <= 0) return { ok: true };

    const key = `${String(pluginName || '').toLowerCase()}:${bareId(jid)}`;
    const now = Date.now();
    const until = pluginUntil.get(key) || 0;
    if (until > now) return { ok: false, wait: Math.ceil((until - now) / 1000) };

    pluginUntil.set(key, now + secs * 1000);
    return { ok: true };
}

function resetCooldown(jid) {
    const bare = bareId(jid);
    lastGlobal.delete(bare);
    for (const key of [...pluginUntil.keys()]) {
        if (key.endsWith(`:${bare}`)) pluginUntil.delete(key);
    }
}

const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [jid, time] of lastGlobal) {
        if (now - time > 60000) lastGlobal.delete(jid);
    }
    for (const [key, until] of pluginUntil) {
        if (until <= now) pluginUntil.delete(key);
    }
}, 60000);
cleanupTimer.unref?.();

module.exports = {
    GLOBAL_COOLDOWN_MS,
    EXEMPT,
    checkGlobalCooldown,
    checkPluginCooldown,
    resetCooldown,
    // Exposed for tests.
    _lastGlobal: lastGlobal,
    _pluginUntil: pluginUntil,
};
