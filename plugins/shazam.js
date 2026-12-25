const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

// Real Shazam recognition via the discovery API on amp.shazam.com
// (the same endpoint the Shazam app/web uses; no API key is required,
// requests are identified by platform headers + a generated signature).
// Audio is converted to 16kHz mono s16le PCM with ffmpeg, fingerprinted
// locally by the shazam-api client, and matched by Shazam's servers.
module.exports = {
    name: 'shazam',
    aliases: ['whatmusic', 'quemusica', 'find'],
    category: 'tools',
    cooldown: 15,
    description: 'Identify music from audio/video (real Shazam)',

    async execute(sock, m) {
        const source = m.quoted?.isMedia ? m.quoted : (m.isMedia ? m : null);
        const mime = source?.mimetype || '';

        if (!source || !/audio|video/.test(mime)) {
            return m.reply('🎵 Reply to an audio or video message with .shazam to identify the song.');
        }

        await m.react('🎧');
        await m.reply('Identifying music...');

        const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
        const ext = (mime.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '') || 'bin';
        const inputPath = path.join(os.tmpdir(), `xlicon-shazam-${stamp}.${ext}`);
        const pcmPath = path.join(os.tmpdir(), `xlicon-shazam-${stamp}.pcm`);

        try {
            const { Shazam, s16LEToSamplesArray } = require('shazam-api');

            const buffer = await source.download();
            await fs.writeFile(inputPath, buffer);

            // Shazam matches from roughly the first 12 seconds; convert only
            // that window to the 16kHz mono s16le PCM the fingerprinter needs.
            await execFileAsync('ffmpeg', [
                '-y', '-t', '12',
                '-i', inputPath,
                '-ar', '16000', '-ac', '1', '-f', 's16le',
                pcmPath,
            ], { timeout: 60000 });

            const samples = s16LEToSamplesArray(await fs.readFile(pcmPath));
            const response = await new Shazam().fullRecognizeSong(samples);

            const track = response?.track;
            if (!track) {
                return m.reply('❌ No match found for this audio. Try a clearer/louder part of the song.');
            }

            const songSection = (track.sections || []).find((s) => s.type === 'SONG');
            const metaValue = (title) => songSection?.metadata?.find((e) => e.title === title)?.text;

            const lines = [
                '*RESULT*',
                `• 📌 *TITLE*: ${track.title || 'NOT FOUND'}`,
                `• 👨‍🎤 *ARTIST*: ${track.subtitle || 'NOT FOUND'}`,
                `• 💾 *ALBUM*: ${metaValue('Album') || 'NOT FOUND'}`,
                `• 🌐 *GENRE*: ${track.genres?.primary || metaValue('Genre') || 'NOT FOUND'}`,
                `• 📆 *RELEASE DATE*: ${metaValue('Released') || 'NOT FOUND'}`,
            ];
            return m.reply(lines.join('\n'));
        } catch (err) {
            if (err.code === 'ENOENT') {
                console.error('Shazam Error: ffmpeg not found:', err.message);
                return m.reply('❌ ffmpeg is not available on this server, so I cannot process the audio.');
            }
            console.error('Shazam Error:', err);
            return m.reply('❌ Error identifying music: ' + (err.message || 'unknown error'));
        } finally {
            await fs.unlink(inputPath).catch(() => {});
            await fs.unlink(pcmPath).catch(() => {});
        }
    }
};
