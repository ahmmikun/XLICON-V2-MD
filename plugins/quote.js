const axios = require('axios');

module.exports = {
    name: 'quote',
    aliases: ['qotd', 'dailyquote'],
    category: 'fun',
    description: 'Get a random inspirational quote',

    async execute(sock, m) {
        await m.react('💬');

        try {
            const { data } = await axios.get('https://zenquotes.io/api/random', { timeout: 8000 });
            const item = Array.isArray(data) ? data[0] : null;
            if (!item?.q) throw new Error('empty response');

            return m.reply(`💬 "_${item.q}_"\n\n— ${item.a || 'Unknown'}`);
        } catch (err) {
            console.error('Quote error:', err.message);
            return m.reply('❌ Could not fetch a quote right now. Try again later.');
        }
    }
};
