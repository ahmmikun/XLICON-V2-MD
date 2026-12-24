const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { pipeline } = require('stream/promises');

// APKPure's own app API (the same backend its Android app uses). The
// m.apkpure.com website sits behind a Cloudflare challenge that rejects
// bot clients, but this endpoint answers plain requests with the app's
// version/package metadata. Verified live 2026-12-24 (see tests/apkdl.test.js
// for the response-shape fixtures):
//   GET https://api.pureapk.com/m/v3/cms/app_version?hl=en-US&package_name=<pkg>
//   headers: x-cv / x-sv / x-abis / x-gp (client-version markers)
// The response is a protobuf-ish blob whose text contains, per release
// variant, an "APK"/"XAPK" kind token, a 2-byte varint URL length, and a
// download.pureapk.com URL. That URL 302s to a signed CDN link and serves
// the file itself. URL params carry the metadata:
//   _fn  base64 filename, e.g. "Termux_v0.118.0_apkpure.com.apk"
//   c    "<n>|<cat>|<base64("dev=..&t=apk&s=<bytes>&vn=<ver>&vc=<code>")>"
const API_URL = 'https://api.pureapk.com/m/v3/cms/app_version';
// WhatsApp documents cap at 2 GB; the bot also needs disk room for the
// download plus Baileys' encrypted copy (~2x the file), checked below.
const MAX_BYTES = 1024 * 1024 * 1024;
const PKG_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// APKPure's base64 params are unpadded, and a stray byte from the next
// protobuf field can trail the value — trim to a decodable length first.
function decodeB64Loose(value) {
    let s = String(value || '').replace(/[^A-Za-z0-9+/=_-].*$/, '');
    while (s.length % 4 === 1) s = s.slice(0, -1);
    s += '='.repeat((4 - (s.length % 4)) % 4);
    return Buffer.from(s, 'base64').toString('utf8');
}

function parseAssetMeta(url) {
    let filename = null;
    let size = null;
    let versionName = null;
    let versionCode = null;
    try {
        const params = new URL(url).searchParams;
        if (params.get('_fn')) {
            filename = decodeB64Loose(params.get('_fn')).replace(/[<>:"/\\|?*]/g, '').trim();
        }
        const c = params.get('c');
        if (c) {
            const decoded = decodeB64Loose(c.split('|').pop());
            size = parseInt(decoded.match(/(?:^|&)s=(\d+)/)?.[1], 10) || null;
            versionName = decoded.match(/(?:^|&)vn=([^&]+)/)?.[1] || null;
            versionCode = decoded.match(/(?:^|&)vc=(\d+)/)?.[1] || null;
        }
    } catch { /* meta is best-effort; the URL still downloads */ }
    return { filename, size, versionName, versionCode };
}

function extractAssets(text) {
    const assets = [];
    const seen = new Set();
    const re = /(XAPKJ|APKJ)([\s\S]{2})(https:\/\/download\.pureapk\.com\/b\/(APK|XAPK)\/[!-~]+)/g;
    let match;
    while ((match = re.exec(text)) !== null) {
        // The 2 bytes before the URL are its varint length — slicing by it
        // drops any junk byte the printable run ([\x21-\x7e]) swallowed.
        const b0 = match[2].charCodeAt(0) & 0xff;
        const b1 = match[2].charCodeAt(1) & 0xff;
        const urlLen = (b0 & 0x7f) | (b1 << 7);
        let url = text.slice(match.index + match[1].length + 2, match.index + match[1].length + 2 + urlLen);
        if (!url.startsWith('https://download.pureapk.com/')) {
            url = match[3];
            const hot = url.match(/&hot=\d+/);
            if (hot) url = url.slice(0, hot.index + hot[0].length);
        }
        if (seen.has(url)) continue;
        seen.add(url);
        const ext = match[4].toLowerCase(); // 'apk' | 'xapk'
        assets.push({ index: match.index, ext, url, ...parseAssetMeta(url) });
    }
    return assets;
}

function parseAppVersionBody(buffer, requestedVersion) {
    const text = Buffer.from(buffer).toString('latin1');
    const assets = extractAssets(text);
    const latestVersion = text.match(/([\d]+\.[\d.]*):\([0-9a-f]{16,}/)?.[1] || null;

    let selected = null;
    if (requestedVersion) {
        // A version row starts with "<version_name>:(<sha1>…"; the first
        // asset URL after that marker is that version's primary variant.
        const marker = new RegExp(`${escapeRegExp(requestedVersion)}:\\([0-9a-f]{16,}`);
        const markerIndex = text.search(marker);
        if (markerIndex >= 0) {
            selected = assets.find(a => a.index > markerIndex) || null;
        }
    } else {
        selected = assets[0] || null;
    }
    return { assets, latestVersion, selected };
}

// Accepts a bare package name, a Play Store URL (?id=…), or an APKPure app
// page URL (…/<slug>/<package>/… or …/<package>/download/…).
function extractPackage(input) {
    const raw = String(input || '').trim();
    if (PKG_RE.test(raw)) return raw;
    try {
        const url = new URL(raw);
        const id = url.searchParams.get('id');
        if (id && PKG_RE.test(id)) return id;
        const segment = url.pathname.split('/').find(s => PKG_RE.test(decodeURIComponent(s)));
        if (segment) return decodeURIComponent(segment);
    } catch { /* not a URL */ }
    return null;
}

function formatMB(bytes) {
    return bytes ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : 'unknown size';
}

module.exports = {
    name: 'apk',
    aliases: ['apkdl', 'apkpure', 'apkdownload'],
    description: 'Download an APK/XAPK from APKPure by package name, e.g. .apk com.whatsapp',
    cooldown: 30,

    async execute(sock, m, args) {
        const prefix = global.BOT_PREFIX || '.';
        const usage =
            `ᴜsᴀɢᴇ: ${prefix}apk <package_name> [version]\n` +
            `ᴇxᴀᴍᴘʟᴇ: ${prefix}apk com.whatsapp\n` +
            `${prefix}apk com.termux 0.101\n` +
            `You can also paste a Play Store / APKPure app link.`;

        if (!args.length) return m.reply(usage);

        const pkg = extractPackage(args[0]);
        if (!pkg) {
            return m.reply(`❌ '${args[0]}' is not a package name or app link.\n\n${usage}`);
        }
        const requestedVersion = args[1] || null;

        let filePath;
        try {
            await m.reply(`⏳ Fetching ${pkg} from APKPure...`);

            const response = await axios.get(API_URL, {
                params: { hl: 'en-US', package_name: pkg },
                headers: {
                    'x-cv': '3172501',
                    'x-sv': '29',
                    'x-abis': 'arm64-v8a,armeabi-v7a,armeabi,x86,x86_64',
                    'x-gp': '1',
                },
                responseType: 'arraybuffer',
                timeout: 30000,
            });

            const { assets, latestVersion, selected } = parseAppVersionBody(response.data, requestedVersion);

            if (!assets.length) {
                return m.reply(`❌ App not found on APKPure: ${pkg}\nCheck the package name (it is the last part of the Play Store / APKPure app URL).`);
            }
            if (!selected) {
                return m.reply(`❌ Version '${requestedVersion}' not found for ${pkg}. Latest version: ${latestVersion || 'unknown'}`);
            }

            const ext = selected.ext;
            const filename = selected.filename && selected.filename.toLowerCase().endsWith(`.${ext}`)
                ? selected.filename
                : `${pkg}.${ext}`;
            const title = filename
                .replace(/(_v[\d.]+)?_apkpure\.com\.(apk|xapk)$/i, '')
                .replace(/_/g, ' ')
                .trim() || pkg;
            const version = selected.versionName || latestVersion;

            let caption =
                `*${title}*\n` +
                `📦 ${ext.toUpperCase()}${version ? ` • v${version}` : ''}${selected.versionCode ? ` (${selected.versionCode})` : ''}\n` +
                `💾 ${formatMB(selected.size)}\n` +
                `📛 ${pkg}\n` +
                `Source: APKPure`;

            if (!fs.existsSync('./temp')) fs.mkdirSync('./temp', { recursive: true });

            if (selected.size && selected.size > MAX_BYTES) {
                caption += `\n\n⚠️ File is ${formatMB(selected.size)} — too large to send here. Direct link (expires soon):\n${selected.url}`;
                return m.reply(caption);
            }
            if (selected.size) {
                // Baileys encrypts to a second temp file while uploading, so
                // the download needs ~2.2x the file size free on disk.
                const stats = fs.statfsSync('./temp');
                const freeBytes = stats.bavail * stats.bsize;
                if (freeBytes < selected.size * 2.2) {
                    caption += `\n\n⚠️ Not enough free space on the bot device (${formatMB(freeBytes)} free) for a ${formatMB(selected.size)} file. Direct link:\n${selected.url}`;
                    return m.reply(caption);
                }
            }

            caption += ext === 'xapk' ? `\n\n⚠️ XAPK bundle — install it with the APKPure app.` : '';
            await m.reply(`⬇️ Downloading ${filename} (${formatMB(selected.size)})...`);

            filePath = path.join('./temp', `apk_${Date.now()}.${ext}`);

            const fileResponse = await axios.get(selected.url, {
                responseType: 'stream',
                timeout: 180000,
                maxRedirects: 5,
            });
            let downloaded = 0;
            fileResponse.data.on('data', chunk => {
                downloaded += chunk.length;
                if (downloaded > MAX_BYTES) {
                    fileResponse.data.destroy(new Error(`file exceeds ${formatMB(MAX_BYTES)} limit`));
                }
            });
            await pipeline(fileResponse.data, fs.createWriteStream(filePath));

            if (selected.size && downloaded !== selected.size) {
                return m.reply(`❌ Download size mismatch (${formatMB(downloaded)} vs expected ${formatMB(selected.size)}). Try again.`);
            }

            // Stream the file from disk: loading a large APK into a Buffer
            // (readFileSync) OOM-kills the bot on this phone mid-upload.
            // Baileys encrypts ({stream} media) and uploads chunk-wise.
            await sock.sendMessage(m.from, {
                document: { stream: fs.createReadStream(filePath) },
                fileName: filename,
                mimetype: ext === 'xapk' ? 'application/xapk-package-archive' : 'application/vnd.android.package-archive',
                caption,
            }, { quoted: m.key ? m : undefined });
        } catch (err) {
            console.error('APKPure APK download error:', err.message);
            const status = err.response?.status;
            await m.reply(status === 404
                ? `❌ App not found on APKPure: ${pkg}`
                : `❌ Failed to download APK: ${err.message}`);
        } finally {
            if (filePath && fs.existsSync(filePath)) {
                try { fs.unlinkSync(filePath); } catch (_) {}
            }
        }
    },
};

// Exported for tests/apkdl.test.js; the plugin loader only needs name/execute.
module.exports._internal = { extractAssets, parseAppVersionBody, extractPackage, parseAssetMeta, decodeB64Loose, MAX_BYTES };
