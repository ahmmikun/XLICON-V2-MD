const TRUTHS = [
    'What is the most embarrassing thing that has ever happened to you?',
    'What is your biggest fear?',
    'What secret have you never told anyone?',
    'Who was your first crush?',
    'What is the worst lie you have ever told?',
    'What is one thing you would change about your past?',
    'What song do you secretly love but never admit to?',
    'What is the most money you have ever spent on something silly?',
    'What is your most irrational fear?',
    'If you could swap lives with anyone here, who would it be?',
];

const DARES = [
    'Send a voice note saying your own name backwards.',
    'Change your WhatsApp status to "I love this bot" for 10 minutes.',
    'Type your next 3 messages in all caps.',
    'Send your most recent selfie to the group.',
    'Write the alphabet backwards without looking it up.',
    'Tag the last person you texted and tell them they are awesome.',
    'Speak in an accent for your next 3 messages.',
    'Post an emoji-only message and let the group guess what it means.',
    'Let the group choose a word you must use in your next 3 messages.',
    'Send a voice note singing the chorus of any song.',
];

module.exports = {
    name: 'truthdare',
    aliases: ['truth', 'dare'],
    category: 'fun',
    description: 'Get a random truth or dare prompt',

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';

        // The invoked alias (.truth / .dare / .truthdare) decides by default;
        // an explicit argument (.truthdare dare) overrides it.
        const invoked = String(m.body || '')
            .replace(prefix, '')
            .trim()
            .split(/\s+/)[0]
            .toLowerCase();
        const explicit = String(args?.[0] || '').toLowerCase();
        const mode = (explicit === 'truth' || explicit === 'dare')
            ? explicit
            : invoked === 'dare'
                ? 'dare'
                : 'truth';

        await m.react(mode === 'dare' ? '😈' : '🤫');
        const list = mode === 'dare' ? DARES : TRUTHS;
        const pick = list[Math.floor(Math.random() * list.length)];

        return m.reply(`*${mode === 'dare' ? '😈 DARE' : '🤫 TRUTH'}*\n\n${pick}`);
    }
};
