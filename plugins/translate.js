const axios = require('axios');

module.exports = {
    name: 'tr',
    aliases: ['translate'],
    category: 'tools',
    description: 'Translate text to another language',

    async execute(sock, m, args) {
        await m.react('🌐');
        const prefix = global.BOT_PREFIX || '.';

        let lang = '';
        let text = '';

        if (args && args.length >= 2) {
            lang = args[0].toLowerCase();
            text = args.slice(1).join(' ').trim();
        } else if (m.quoted?.body) {
            // .tr <lang> with a quoted message translates the quoted text.
            lang = String(args?.[0] || '').toLowerCase();
            text = m.quoted.body;
        }

        if (!lang || !text) {
            return m.reply(
                `Usage: ${prefix}tr <lang> <text>\n` +
                `Example: ${prefix}tr es Hello world\n` +
                `Language codes: https://cloud.google.com/translate/docs/languages`
            );
        }

        try {
            const { data } = await axios.get('https://api.mymemory.translated.net/get', {
                params: { q: text.slice(0, 500), langpair: `auto|${lang}` },
                timeout: 8000,
            });
            const translated = data?.responseData?.translatedText;
            if (!translated || String(data?.responseStatus) !== '200') throw new Error('bad response');

            const from = data.responseData?.detectedLanguage || 'auto';
            return m.reply(`🌐 *${from} → ${lang}*\n\n${translated}`);
        } catch (err) {
            console.error('Translate error:', err.message);
            return m.reply('❌ Translation failed. Check the language code and try again.');
        }
    }
};
