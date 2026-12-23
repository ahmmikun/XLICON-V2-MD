// Template for config.js — copy to `config.js` and fill in YOUR OWN values.
// NEVER commit real owner numbers, LIDs, or session IDs.
//
// Note: config.js is tracked in this repo despite being listed in .gitignore,
// so it is easy to accidentally commit secrets. Prefer environment variables
// (see .env.example) for anything sensitive, e.g. SESSION_ID.
require('dotenv').config();

global.sessionid = process.env.SESSION_ID || '';
global.BOT_PREFIX = '.';

// Your own WhatsApp IDs. Acceptable formats: '<number>@s.whatsapp.net'
// or '<lid>@lid'. The bot's own linked number is added automatically.
global.owners = [
    // 'YOUR_NUMBER@s.whatsapp.net',
];
global.dev = [
    // 'YOUR_NUMBER@s.whatsapp.net',
];

global.menuImage = 'https://i.ibb.co/5xRGprW0/IMG-20260907-WA0020-2.jpg';
global.ownerName = 'YOUR_NAME';
