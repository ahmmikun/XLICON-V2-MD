const axios = require('axios');

function decodeEntities(text) {
    return String(text || '')
        .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
        .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&');
}

module.exports = {
    name: 'trivia',
    category: 'fun',
    description: 'Trivia question — answer is revealed after 20 seconds',
    cooldown: 20,

    async execute(sock, m) {
        await m.react('🧠');

        let question;
        try {
            const { data } = await axios.get('https://opentdb.com/api.php', {
                params: { amount: 1, type: 'multiple' },
                timeout: 8000,
            });
            question = data?.results?.[0];
        } catch (err) {
            console.error('Trivia error:', err.message);
        }
        if (!question) {
            return m.reply('❌ No trivia question available right now. Try again later.');
        }

        const correct = decodeEntities(question.correct_answer);
        const answers = [...(question.incorrect_answers || []), question.correct_answer]
            .map(decodeEntities)
            .sort(() => Math.random() - 0.5);

        await m.reply(
            `🧠 *TRIVIA* - ${decodeEntities(question.category)} (${decodeEntities(question.difficulty)})\n\n` +
            `${decodeEntities(question.question)}\n\n` +
            answers.map((a, i) => `${i + 1}. ${a}`).join('\n') +
            '\n\n_Answer in 20 seconds..._'
        );

        setTimeout(() => {
            sock.sendMessage(m.from, { text: `✅ Correct answer: *${correct}*` }).catch(() => {});
        }, 20000);
    }
};
