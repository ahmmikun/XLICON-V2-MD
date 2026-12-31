const ANIMATED_LIMIT = 500 * 1024;

let pixcorePromise;

function loadPixcore() {
    pixcorePromise ??= import("pixcore");
    return pixcorePromise;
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

        const x0 = ox;
        const y0 = oy;
        const x1 = ox + cw;
        const y1 = oy + ch;

        for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
                let cx = -1;
                let cy = -1;

                if (x < x0 + radius && y < y0 + radius) {
                    cx = x0 + radius;
                    cy = y0 + radius;
                } else if (x >= x1 - radius && y < y0 + radius) {
                    cx = x1 - radius;
                    cy = y0 + radius;
                } else if (x < x0 + radius && y >= y1 - radius) {
                    cx = x0 + radius;
                    cy = y1 - radius;
                } else if (x >= x1 - radius && y >= y1 - radius) {
                    cx = x1 - radius;
                    cy = y1 - radius;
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

    let sticker;

    const settings = [
        { fps: 15, quality: 60 },
        { fps: 10, quality: 40 },
        { fps: 8, quality: 20 }
    ];

    for (const { fps, quality } of settings) {
        const clip = await pix.read(media, {
            start: 0,
            duration: 5,
            fps,
            maxSize: 512
        });

        clip.resize(512, 512, {
            fit: "contain",
            background: [0, 0, 0, 0]
        });

        sticker = await clip.webp({ quality }).toBuffer();

        if (sticker.length <= ANIMATED_LIMIT) {
            break;
        }
    }

    if (sticker.length > ANIMATED_LIMIT) {
        throw new Error(
            "Animated sticker exceeds WhatsApp's 500 KB limit."
        );
    }

    return sticker;
}

async function writeExif(media, metadata = {}) {
    const pix = await loadPixcore();

    let wMedia;

    if (/webp/i.test(media.mimetype)) {
        wMedia = media.data;
    } else if (/image/i.test(media.mimetype)) {
        wMedia = await imageToWebp(media.data);
    } else if (/video/i.test(media.mimetype)) {
        wMedia = await videoToWebp(media.data);
    } else {
        throw new Error(
            `writeExif: unsupported mimetype "${media.mimetype}"`
        );
    }

    if (!metadata.packname && !metadata.author) {
        return wMedia;
    }

    const img = await pix.read(wMedia);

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

        try {
            await react("⏳");

            if (!m.quoted) {
                return await fail(
                    "Reply to an image, GIF or video with .sticker\n\n" +
                    "Example: .sticker"
                );
            }

            const mimeType = (
                m.quoted.msg?.mimetype ||
                m.quoted.mimetype ||
                ""
            ).toLowerCase();

            const supported =
                mimeType.includes("image") ||
                mimeType.includes("video") ||
                mimeType.includes("sticker");

            if (!supported) {
                return await fail(
                    "Please reply to an image, video or sticker."
                );
            }

            const media = await m.quoted.download();

            if (!media?.length) {
                return await fail("Failed to download media!");
            }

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
            console.error("Sticker Creation Error:", err);

            await react("❌").catch(() => {});

            await m.reply(
                "Failed to create sticker: " + err.message
            );
        }
    }
};
