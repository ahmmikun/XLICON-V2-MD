const axios = require('axios');

module.exports = {
    name: 'define',
    aliases: ['dictionary'],
    category: 'tools',
    description: 'Look up the definition of a word',

    async execute(sock, m, args) {
        await m.react('📚');
        const prefix = global.BOT_PREFIX || '.';

        const word = (args || []).join(' ').trim();
        if (!word) {
            return m.reply(`Usage: ${prefix}${(m.body.match(/^\S+/) || ['define'])[0].replace(prefix, '')} hello`);
        }

        try {
            const { data } = await axios.get(
                `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`,
                { timeout: 8000 }
            );
            const entry = Array.isArray(data) ? data[0] : null;
            if (!entry) throw new Error('empty response');

            const meanings = (entry.meanings || []).slice(0, 3).map((meaning) => {
                const defs = (meaning.definitions || []).slice(0, 2)
                    .map((d, i) => `${i + 1}. ${d.definition}${d.example ? `\n   💬 ${d.example}` : ''}`)
                    .join('\n');
                return `*${meaning.partOfSpeech}*\n${defs}`;
            }).join('\n\n');

            return m.reply(`📚 *${entry.word}*${entry.phonetic ? ` ${entry.phonetic}` : ''}\n\n${meanings}`);
        } catch (err) {
            if (err.response?.status === 404) {
                return m.reply(`❌ No definition found for "${word}".`);
            }
            console.error('Define error:', err.message);
            return m.reply('❌ Dictionary is unavailable right now. Try again later.');
        }
    }
};
