module.exports = {
    name: 'coinflip',
    aliases: ['cf'],
    category: 'fun',
    description: 'Flip a coin and guess heads or tails',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';
        const choice = String(args?.[0] || '').toLowerCase().trim();

        if (!['heads', 'tails'].includes(choice)) {
            return m.reply(`Usage: ${prefix}coinflip <heads|tails>`);
        }

        await m.react('🪙');
        const result = Math.random() < 0.5 ? 'heads' : 'tails';
        const win = result === choice;

        return m.reply(`🪙 *Coin flip...* it is *${result}*!\n\n${win ? '🎉 You win!' : '😢 You lose, try again.'}`);
    }
};
