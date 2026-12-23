module.exports = {
    name: 'rps',
    aliases: ['rockpaperscissors'],
    category: 'fun',
    description: 'Play rock, paper, scissors against the bot',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';
        const choices = ['rock', 'paper', 'scissors'];
        const mine = String(args?.[0] || '').toLowerCase().trim();

        if (!choices.includes(mine)) {
            return m.reply(`Usage: ${prefix}rps rock\nChoices: rock, paper, scissors`);
        }

        await m.react('✂️');
        const bot = choices[Math.floor(Math.random() * choices.length)];
        const emoji = { rock: '🪨', paper: '📄', scissors: '✂️' };

        let result;
        if (mine === bot) result = '🤝 It\'s a draw!';
        else if ((mine === 'rock' && bot === 'scissors') || (mine === 'paper' && bot === 'rock') || (mine === 'scissors' && bot === 'paper')) result = '🎉 You win!';
        else result = '😢 I win!';

        return m.reply(`You ${emoji[mine]} vs ${emoji[bot]} Me\n\n${result}`);
    }
};
