/**
 * Squid Game — group survival game.
 *
 * Flow: .squidgame start (lobby) -> players type .squidjoin ->
 * host starts with .squidgame play ->
 *   Round 1: Red Light / Green Light (send a message on RED LIGHT = out)
 *   Round 2: Quiz (first correct answers survive)
 *   Round 3: Glass Bridge (random falls)
 * Last player standing wins. .squidgame stop cancels.
 */

const CONFIG = {
    lobbyMs: 30000,
    rlglMs: 12000,
    flipMinMs: 1500,
    flipMaxMs: 2800,
    quizMs: 15000,
    revealDelayMs: 2500,
};

const QUIZ = [
    { q: 'What colour do you get by mixing blue and yellow paint?', a: 'green' },
    { q: 'How many sides does a hexagon have?', a: '6' },
    { q: 'What is the chemical symbol for gold?', a: 'au' },
    { q: 'Which planet is known as the Red Planet?', a: 'mars' },
    { q: 'What is 15 + 27?', a: '42' },
    { q: 'How many minutes are in 2.5 hours?', a: '150' },
    { q: 'What is the opposite of "ancient"?', a: 'modern' },
    { q: 'Which ocean is the largest on Earth?', a: 'pacific' },
];

const games = new Map();

const bare = (jid) => String(jid || '').split('@')[0].split(':')[0];
const normalizeAnswer = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();

function invokedWord(m) {
    const prefix = global.BOT_PREFIX || '.';
    const body = String(m.body || m.text || '');
    const stripped = body.startsWith(prefix) ? body.slice(prefix.length) : body;
    return stripped.trim().split(/\s+/)[0].toLowerCase();
}

function say(game, text, mentions) {
    const content = mentions?.length ? { text, mentions } : { text };
    game.sock.sendMessage(game.jid, content).catch(() => {});
}

function later(game, ms, fn) {
    const timer = setTimeout(() => {
        game.timers.delete(timer);
        fn();
    }, ms);
    game.timers.add(timer);
    return timer;
}

function clearTimers(game) {
    for (const timer of game.timers) clearTimeout(timer);
    game.timers.clear();
}

function cleanup(game) {
    clearTimers(game);
    games.delete(game.jid);
}

function usage(prefix) {
    return (
        '🦑 *SQUID GAME*\n\n' +
        `${prefix}squidgame start — open a lobby\n` +
        `${prefix}squidjoin — join the lobby\n` +
        `${prefix}squidgame play — host starts the game\n` +
        `${prefix}squidgame players — show players\n` +
        `${prefix}squidgame stop — cancel the game\n\n` +
        'Rounds: 🔴 Red Light/Green Light → 🧠 Quiz → 🌉 Glass Bridge.\n' +
        'Last one standing wins!'
    );
}

function startLobby(sock, m) {
    const existing = games.get(m.from);
    if (existing) {
        return m.reply('❌ A Squid Game is already running in this group. Use .squidgame players to see who joined.');
    }

    const game = {
        jid: m.from,
        sock,
        host: m.sender,
        phase: 'lobby',
        players: new Set([m.sender]),
        alive: new Set(),
        timers: new Set(),
        light: 'green',
        pendingEliminated: new Set(),
        correct: new Set(),
        answer: '',
        lobbyTimer: null,
        flipTimer: null,
    };
    games.set(game.jid, game);

    game.lobbyTimer = later(game, CONFIG.lobbyMs, () => {
        if (game.phase !== 'lobby') return;
        if (game.players.size >= 2) {
            beginGame(game);
        } else {
            say(game, '💀 Not enough players. Squid Game cancelled.');
            cleanup(game);
        }
    });

    return m.reply(
        '🦑 *SQUID GAME LOBBY OPEN* 🦑\n\n' +
        'Players, type *.squidjoin* to enter!\n' +
        `Game starts automatically in ${Math.round(CONFIG.lobbyMs / 1000)}s, or the host can start now with *.squidgame play*.\n` +
        `Players joined: 1`,
        { mentions: [m.sender] }
    );
}

function joinGame(m) {
    const game = games.get(m.from);
    if (!game || game.phase !== 'lobby') {
        return m.reply('❌ No Squid Game lobby is open. Start one with .squidgame start');
    }
    if (game.players.has(m.sender)) {
        return m.reply('✅ You already joined. Wait for the host to start the game!');
    }
    game.players.add(m.sender);
    return m.reply(
        `✅ @${bare(m.sender)} joined the Squid Game!\nPlayers joined: ${game.players.size}`,
        { mentions: [m.sender] }
    );
}

function beginGame(game) {
    if (game.lobbyTimer) {
        clearTimeout(game.lobbyTimer);
        game.timers.delete(game.lobbyTimer);
        game.lobbyTimer = null;
    }
    if (game.players.size < 2) {
        say(game, '💀 Squid Game needs at least 2 players. Cancelled.');
        cleanup(game);
        return;
    }

    game.alive = new Set(game.players);
    game.phase = 'rlgl';
    game.light = 'green';
    game.pendingEliminated = new Set();

    const names = [...game.alive].map((jid) => `@${bare(jid)}`).join('\n');
    say(
        game,
        `🦑 *SQUID GAME BEGIN* 🦑\n\nPlayers (${game.alive.size}):\n${names}\n\n` +
        '🔴🟢 *Round 1: Red Light / Green Light*\n' +
        'Move (send any message) on GREEN LIGHT. Send anything on RED LIGHT and you are eliminated!',
        [...game.alive]
    );

    game.rlglEndsAt = Date.now() + CONFIG.rlglMs;
    later(game, 2500, () => say(game, '🟢 *GREEN LIGHT*'));
    scheduleFlip(game);
}

function scheduleFlip(game) {
    if (game.phase !== 'rlgl') return;
    const remaining = game.rlglEndsAt - Date.now();
    if (remaining <= 0) {
        endRLGL(game);
        return;
    }
    const delay = CONFIG.flipMinMs + Math.random() * (CONFIG.flipMaxMs - CONFIG.flipMinMs);
    game.flipTimer = later(game, Math.min(delay, remaining), () => {
        if (game.phase !== 'rlgl') return;
        game.light = game.light === 'green' ? 'red' : 'green';

        if (game.light === 'red') {
            say(game, '🔴 *RED LIGHT* — do not move!');
        } else {
            say(game, '🟢 *GREEN LIGHT*');
            announceEliminated(game);
        }

        if (game.alive.size <= 1) {
            endRLGL(game);
        } else {
            scheduleFlip(game);
        }
    });
}

function announceEliminated(game) {
    if (!game.pendingEliminated.size) return;
    const out = [...game.pendingEliminated];
    game.pendingEliminated.clear();
    say(
        game,
        `💀 Eliminated: ${out.map((jid) => `@${bare(jid)}`).join(', ')}`,
        out
    );
}

function endRLGL(game) {
    if (game.phase !== 'rlgl') return;
    if (game.flipTimer) {
        clearTimeout(game.flipTimer);
        game.timers.delete(game.flipTimer);
        game.flipTimer = null;
    }
    announceEliminated(game);
    game.phase = 'quiz-pending';

    const alive = [...game.alive];
    say(
        game,
        `🏁 Round 1 over. ${alive.length} player(s) survived:\n${alive.map((jid) => `@${bare(jid)}`).join('\n')}`,
        alive
    );

    if (alive.length <= 1) {
        later(game, CONFIG.revealDelayMs, () => finish(game));
    } else {
        later(game, CONFIG.revealDelayMs, () => startQuiz(game));
    }
}

function startQuiz(game) {
    if (!games.has(game.jid)) return;
    const question = QUIZ[Math.floor(Math.random() * QUIZ.length)];
    game.phase = 'quiz';
    game.answer = normalizeAnswer(question.a);
    game.correct = new Set();

    say(
        game,
        `🧠 *Round 2: Quiz*\n\n${question.q}\n\n` +
        `_${Math.round(CONFIG.quizMs / 1000)} seconds — type the answer to survive!_`
    );

    later(game, CONFIG.quizMs, () => endQuiz(game));
}

function endQuiz(game) {
    if (game.phase !== 'quiz') return;
    const correct = [...game.alive].filter((jid) => game.correct.has(jid));

    if (!correct.length) {
        say(game, '🧠 Nobody got it right — no eliminations this round.');
        game.phase = 'glass-pending';
        later(game, CONFIG.revealDelayMs, () => glassBridge(game));
        return;
    }

    game.alive = new Set(correct);
    say(
        game,
        `🧠 Correct answer given by: ${correct.map((jid) => `@${bare(jid)}`).join(', ')}\n` +
        `${correct.length} player(s) survive.`,
        correct
    );

    if (correct.length <= 1) {
        later(game, CONFIG.revealDelayMs, () => finish(game));
    } else {
        game.phase = 'glass-pending';
        later(game, CONFIG.revealDelayMs, () => glassBridge(game));
    }
}

function glassBridge(game) {
    if (!games.has(game.jid) || game.alive.size <= 1) {
        finish(game);
        return;
    }
    game.phase = 'glass';

    const order = [...game.alive].sort(() => Math.random() - 0.5);
    let survivors = new Set(order.filter(() => Math.random() < 0.6));
    if (!survivors.size) survivors.add(order[0]);
    const eliminated = order.filter((jid) => !survivors.has(jid));

    say(game, '🌉 *Round 3: Glass Bridge*\nSome panels are fake... watch your step!');

    if (!eliminated.length) {
        later(game, 2500, () => finish(game));
        return;
    }

    eliminated.forEach((jid, i) => {
        later(game, 2000 * (i + 1), () => {
            game.alive.delete(jid);
            say(game, `💥 @${bare(jid)} fell through the glass!`, [jid]);
            if (i === eliminated.length - 1) {
                later(game, 1500, () => finish(game));
            }
        });
    });
}

function finish(game) {
    const alive = [...game.alive];
    const jid = game.jid;
    cleanup(game);

    const plainSock = game.sock;
    const announce = (text, mentions) =>
        plainSock.sendMessage(jid, mentions?.length ? { text, mentions } : { text }).catch(() => {});

    if (alive.length === 1) {
        announce(`🏆 *SQUID GAME WINNER* 🏆\n\n@${bare(alive[0])} survived all rounds and takes the prize! 🎉`, alive);
    } else if (alive.length > 1) {
        announce(`🏆 Squid Game over! Winners: ${alive.map((x) => `@${bare(x)}`).join(', ')}`, alive);
    } else {
        announce('💀 Squid Game over — everybody was eliminated. No winner.');
    }
}

function statusText(game) {
    if (game.phase === 'lobby') {
        return `🦑 Squid Game lobby (${game.players.size} joined):\n${[...game.players].map((jid) => `@${bare(jid)}`).join('\n') || '—'}`;
    }
    return `🦑 Squid Game running — phase: ${game.phase}\nAlive (${game.alive.size}):\n${[...game.alive].map((jid) => `@${bare(jid)}`).join('\n') || '—'}`;
}

module.exports = {
    name: 'squidgame',
    aliases: ['squid', 'sg', 'squidjoin', 'sjoin'],
    category: 'fun',
    description: 'Squid Game group survival game (lobby, red light/green light, quiz, glass bridge)',
    cooldown: 10,

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';
        const invoked = invokedWord(m);
        const action = String(args?.[0] || '').toLowerCase();

        if (invoked === 'squidjoin' || invoked === 'sjoin' || action === 'join') {
            if (!m.isGroup) return m.reply('❌ Squid Game is played in groups.');
            return joinGame(m);
        }

        if (!args?.length || action === 'help') {
            return m.reply(usage(prefix));
        }

        if (!m.isGroup) {
            return m.reply('❌ Squid Game is played in groups.');
        }

        const game = games.get(m.from);

        if (action === 'start' || action === 'new' || action === 'create') {
            return startLobby(sock, m);
        }

        if (action === 'players' || action === 'list') {
            if (!game) return m.reply(`❌ No Squid Game running here. Open one with ${prefix}squidgame start`);
            return m.reply(statusText(game), {
                mentions: game.phase === 'lobby' ? [...game.players] : [...game.alive],
            });
        }

        if (action === 'play' || action === 'startgame' || action === 'begin') {
            if (!game || game.phase !== 'lobby') {
                return m.reply(`❌ No Squid Game lobby to start. Open one with ${prefix}squidgame start`);
            }
            if (!(m.sender === game.host || m.isAdmin || m.isOwner || m.isDev)) {
                return m.reply('❌ Only the host (or a group admin) can start the game.');
            }
            await m.react('🦑');
            beginGame(game);
            return;
        }

        if (action === 'stop' || action === 'end' || action === 'cancel') {
            if (!game) return m.reply('❌ No Squid Game running here.');
            if (!(m.sender === game.host || m.isAdmin || m.isOwner || m.isDev)) {
                return m.reply('❌ Only the host (or a group admin) can stop the game.');
            }
            await m.reply('🛑 Squid Game cancelled.');
            cleanup(game);
            return;
        }

        return m.reply(usage(prefix));
    },

    async onMessage(sock, m) {
        const game = m.from ? games.get(m.from) : null;
        if (!game || !m.isGroup) return false;

        const body = String(m.body || m.text || '');
        if (!body || body.startsWith(global.BOT_PREFIX || '.')) return false;

        if (game.phase === 'rlgl' && game.light === 'red' && game.alive.has(m.sender)) {
            game.alive.delete(m.sender);
            game.pendingEliminated.add(m.sender);
        } else if (game.phase === 'quiz' && game.alive.has(m.sender)) {
            if (normalizeAnswer(body) === game.answer) {
                game.correct.add(m.sender);
            }
        }

        return false;
    },

    // Exposed for tests.
    _games: games,
    _config: CONFIG,
};
