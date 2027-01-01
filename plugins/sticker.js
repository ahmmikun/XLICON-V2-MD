const pixcorePromise = import("pixcore");

function loadPixcore() {
    return pixcorePromise;
}

function detectMime(buffer) {
    if (
        buffer[0] === 0xFF &&
        buffer[1] === 0xD8 &&
        buffer[2] === 0xFF
    ) return "image/jpeg";

    if (
        buffer.toString("ascii", 0, 8) ===
        "\x89PNG\r\n\x1A\n"
    ) return "image/png";

    if (
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) return "image/webp";

    if (
        buffer.toString("ascii", 0, 4) === "GIF8"
    ) return "image/gif";

    if (
        buffer.toString("ascii", 4, 8) === "ftyp"
    ) return "video/mp4";

    return "application/octet-stream";
}

function roundCorners(img, origW, origH) {
    return img._apply(image => {
        const w = image.width;
        const h = image.height;
        const src = image.data;

        if (w < 2 || h < 2) {
            return { data: src, width: w, height: h };
        }

        const bpp = Math.round(src.length / (w * h));
        let out;

        if (bpp === 4) {
            out = new Uint8Array(src);
        } else if (bpp === 3) {
            out = new Uint8Array(w * h * 4);

            for (let i = 0, j = 0; i < src.length; i += 3, j += 4) {
                out[j] = src[i];
                out[j + 1] = src[i + 1];
                out[j + 2] = src[i + 2];
                out[j + 3] = 255;
            }
        } else {
            return { data: src, width: w, height: h };
        }

        let ox = 0;
        let oy = 0;
        let cw = w;
        let ch = h;

        if (origW > 0 && origH > 0) {
            const scale = Math.min(w / origW, h / origH);

            cw = Math.max(1, Math.round(origW * scale));
            ch = Math.max(1, Math.round(origH * scale));

            ox = Math.floor((w - cw) / 2);
            oy = Math.floor((h - ch) / 2);
        }

        const radius = Math.max(
            1,
            Math.min(
                Math.round(Math.min(cw, ch) * 0.08),
                Math.floor(Math.min(cw, ch) / 2)
            )
        );

        const r2 = radius * radius;

        for (let y = oy; y < oy + ch; y++) {
            for (let x = ox; x < ox + cw; x++) {
                let cx = -1;
                let cy = -1;

                if (x < ox + radius && y < oy + radius) {
                    cx = ox + radius;
                    cy = oy + radius;
                } else if (x >= ox + cw - radius && y < oy + radius) {
                    cx = ox + cw - radius;
                    cy = oy + radius;
                } else if (x < ox + radius && y >= oy + ch - radius) {
                    cx = ox + radius;
                    cy = oy + ch - radius;
                } else if (x >= ox + cw - radius && y >= oy + ch - radius) {
                    cx = ox + cw - radius;
                    cy = oy + ch - radius;
                }

                if (cx >= 0) {
                    const dx = x - cx;
                    const dy = y - cy;

                    if (dx * dx + dy * dy > r2) {
                        out[(y * w + x) * 4 + 3] = 0;
                    }
                }
            }
        }

        return { data: out, width: w, height: h };
    });
}

async function imageToWebp(media) {
    const pix = await loadPixcore();
    const img = await pix.read(media);

    const {
        width: origW,
        height: origH
    } = img.metadata();

    const resized = await img.resize(320, 320, {
        fit: "contain",
        background: [0, 0, 0, 0]
    });

    const rounded = roundCorners(resized, origW, origH);

    return await rounded.webp({
        quality: 80
    }).toBuffer();
}

async function videoToWebp(media) {
    const pix = await loadPixcore();
    const clip = await pix.read(media);

    const resized = clip.resize(512, 512, {
        fit: "contain",
        background: [0, 0, 0, 0]
    });

    return await resized.webp({
        quality: 80
    }).toBuffer();
}

async function writeExif(media, metadata = {}) {
    const pix = await loadPixcore();

    const buffer = Buffer.from(media.data);
    const detectedMime = detectMime(buffer);

    let webp;

    if (detectedMime === "image/webp") {
        webp = buffer;
    } else if (
        detectedMime === "image/png" ||
        detectedMime === "image/jpeg"
    ) {
        webp = await imageToWebp(buffer);
    } else if (
        detectedMime === "video/mp4" ||
        detectedMime === "image/gif"
    ) {
        webp = await videoToWebp(buffer);
    } else {
        throw new Error(
            `Unsupported input format: ${detectedMime}`
        );
    }

    if (!metadata.packname && !metadata.author) {
        return webp;
    }

    const img = await pix.read(webp);

    return await img.toBuffer({
        format: "webp",
        quality: 80,
        exif: {
            packname: metadata.packname,
            author: metadata.author,
            categories: metadata.categories
        }
    });
}

function parseMetadata(args) {
    const [packname, author, categories] = args
        .join(" ")
        .split("|")
        .map(part => part.trim());

    const emojis = (categories || "")
        .split(",")
        .map(e => e.trim())
        .filter(Boolean);

    return {
        packname: packname || "XLICON V2",
        author: author || "abztech",
        categories: emojis.length ? emojis : ["😀", "🎉"]
    };
}

module.exports = {
    name: "sticker",
    description: "Convert images and videos into WhatsApp stickers",
    aliases: ["s", "stiker"],
    tags: ["convert", "sticker", "tools"],
    command: /^\.?(sticker|stiker|s)(?=\s|$)/i,

    async execute(sock, m, args) {
        const react = text =>
            sock.sendMessage(m.from, {
                react: {
                    text,
                    key: m.key
                }
            });

        const fail = async message => {
            await react("❌");
            return m.reply(message);
        };

        let debug = {};

        try {
            await react("⏳");

            if (!m.quoted) {
                return await fail(
                    "Reply to an image, GIF or video with .sticker"
                );
            }

            const mimeType = (
                m.quoted.msg?.mimetype ||
                m.quoted.mimetype ||
                ""
            ).toLowerCase();

            const media = await m.quoted.download();

            if (!media?.length) {
                return await fail("Failed to download media!");
            }

            const buffer = Buffer.from(media);
            const detectedMime = detectMime(buffer);

            debug = {
                originalMime: mimeType,
                detectedMime,
                bufferSize: buffer.length,
                isBuffer: Buffer.isBuffer(media)
            };

            const {
                packname,
                author,
                categories
            } = parseMetadata(args);

            const webpBuff = await writeExif(
                {
                    data: media,
                    mimetype: mimeType
                },
                {
                    packname,
                    author,
                    categories
                }
            );

            await sock.sendMessage(m.from, {
                sticker: webpBuff
            });

            await react("✅");

        } catch (err) {
            await react("❌").catch(() => {});

            const errorDetails = [
                "❌ STICKER CREATION FAILED",
                "",
                "Message:",
                String(err?.message || err),
                "",
                "Name:",
                String(err?.name || "Unknown"),
                "",
                "Original Error:",
                String(err?.cause?.message || err?.cause || "None"),
                "",
                "Stack Trace:",
                String(err?.stack || "Unavailable"),
                "",
                "Media Debug:",
                JSON.stringify(debug, null, 2)
            ].join("\n");

            await m.reply(errorDetails);
        }
    }
};
