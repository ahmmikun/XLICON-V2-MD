const axios = require('axios');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const menuLib = require('../lib/menu');

const IMAGE_CACHE_TTL = 10 * 60 * 1000;
let cachedImage = null;
let cachedAt = 0;
let cachedGif = null;
let gifPromise = null;

function tempPath(ext) {
    return path.join(os.tmpdir(), `xlicon-menu-${Date.now()}-${Math.floor(Math.random() * 1e9)}${ext}`);
}

// Animate the (static) menu picture into a slow zoom GIF via ffmpeg.
// The -t 4 input limit matters: palettegen needs a finite stream to
// finish before paletteuse can write anything.
async function generateAnimatedMenuGif(imageBuffer) {
    const ffmpeg = require('fluent-ffmpeg');
    const inputPath = tempPath('.jpg');
    const outputPath = tempPath('.gif');

    try {
        await fs.writeFile(inputPath, imageBuffer);

        await new Promise((resolve, reject) => {
            const command = ffmpeg(inputPath)
                .inputOptions(['-loop', '1', '-t', '4', '-framerate', '10'])
                .complexFilter([
                    "[0:v]scale=480:480:force_original_aspect_ratio=increase,crop=480:480,zoompan=z='1+0.15*on/40':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=480x480:fps=10[v1]",
                    '[v1]split[s0][s1]',
                    '[s0]palettegen[p]',
                    '[s1][p]paletteuse'
                ])
                .format('gif')
                .on('error', reject)
                .on('end', resolve)
                .save(outputPath);

            setTimeout(() => {
                try { command.kill('SIGKILL'); } catch {}
                reject(new Error('menu GIF generation timed out'));
            }, 20000).unref?.();
        });

        const gif = await fs.readFile(outputPath);
        if (!gif.length) throw new Error('empty GIF output');
        return gif;
    } finally {
        await fs.unlink(inputPath).catch(() => {});
        await fs.unlink(outputPath).catch(() => {});
    }
}

async function loadAnimatedMenuGif(imageBuffer) {
    if (cachedGif) return cachedGif;
    if (!gifPromise) {
        gifPromise = generateAnimatedMenuGif(imageBuffer)
            .then((gif) => { cachedGif = gif; return gif; })
            .catch((err) => { gifPromise = null; throw err; });
    }
    return gifPromise;
}

async function loadMenuImage() {
    if (!global.menuImage) return null;
    if (cachedImage && Date.now() - cachedAt < IMAGE_CACHE_TTL) return cachedImage;
    const { data } = await axios.get(global.menuImage, {
        responseType: 'arraybuffer',
        timeout: 5000,
    });
    cachedImage = Buffer.from(data);
    cachedAt = Date.now();
    return cachedImage;
}

module.exports = {
    name: 'menu',
    description: 'Show available bot commands',
    aliases: ['help', 'cmdlist', 'commands'],

    async execute(sock, m) {
        await m.react('✔️');

        const prefix = global.BOT_PREFIX || '.';
        const now = new Date();

        const date = now.toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'Africa/Accra'
        });

        const time = now.toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: true,
            timeZone: 'Africa/Accra'
        });

        const opts = {
            prefix,
            user: m.pushName || m.sender?.split('@')[0] || 'User',
            ownerName: global.ownerName || 'ABZTECH',
            founder: 'ahmmikun',
            date,
            time: `${time} (GMT)`,
            uptime: menuLib.formatUptime(process.uptime()),
            isOwner: !!(m.isOwner || m.isDev),
        };

        const plugins = menuLib.registryPlugins();
        const menuText = menuLib.buildMenuText(plugins, opts);

        try {
            const imageBuffer = await loadMenuImage();
            if (!imageBuffer) throw new Error('no menu image configured');

            let mediaBuffer = imageBuffer;
            try {
                mediaBuffer = await loadAnimatedMenuGif(imageBuffer);
            } catch (gifErr) {
                console.error('Menu GIF failed, sending static image:', gifErr.message);
            }

            // Image captions are capped at ~1024 chars, so the banner only
            // carries the header; the full menu follows as its own message.
            await m.reply(mediaBuffer, {
                caption: menuLib.buildMenuCaption(plugins, opts)
            });
            await m.reply(menuText);
        } catch (err) {
            console.error('Menu image failed, sending text only:', err.message);
            await m.reply(menuText);
        }
    }
};
