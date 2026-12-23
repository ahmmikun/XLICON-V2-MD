module.exports = {
    name: 'dice',
    aliases: ['roll'],
    category: 'fun',
    description: 'Roll dice in NdS notation (e.g. 2d6)',

    async execute(sock, m, args) {
        await m.react('🎲');

        const match = String(args?.[0] || '').trim().match(/^(\d{0,2})d(\d{1,3})$/i);
        const count = Math.min(Math.max(parseInt(match?.[1]) || 1, 1), 10);
        const sides = Math.min(Math.max(parseInt(match?.[2]) || 6, 2), 100);

        const rolls = Array.from({ length: count }, () => 1 + Math.floor(Math.random() * sides));
        const total = rolls.reduce((a, b) => a + b, 0);

        return m.reply(`🎲 *Dice ${count}d${sides}*\n\n${rolls.map((r) => `▸ ${r}`).join('\n')}\n\n*Total : ${total}*`);
    }
};
