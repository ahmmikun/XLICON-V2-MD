module.exports = {
    name: 'calc',
    aliases: ['math'],
    category: 'tools',
    description: 'Calculate a math expression',

    async execute(sock, m, args) {
        await m.react('🧮');
        const prefix = global.BOT_PREFIX || '.';

        const expr = (args || []).join(' ').trim();
        if (!expr) {
            return m.reply(`Usage: ${prefix}calc 2+2*10`);
        }
        if (expr.length > 100) {
            return m.reply('❌ Expression too long.');
        }
        // Only numbers and basic operators may reach the evaluator.
        if (!/^[0-9+\-*/.()% ]+$/.test(expr)) {
            return m.reply('❌ Invalid math expression. Only numbers and + - * / % ( ) are allowed.');
        }

        try {
            const result = Function(`"use strict"; return (${expr})`)();
            if (typeof result !== 'number' || !Number.isFinite(result)) {
                return m.reply('❌ Invalid math expression.');
            }
            const formatted = Number.isInteger(result) ? String(result) : String(Number(result.toPrecision(12)));
            return m.reply(`${expr} = *${formatted}*`);
        } catch {
            return m.reply('❌ Invalid math expression.');
        }
    }
};
