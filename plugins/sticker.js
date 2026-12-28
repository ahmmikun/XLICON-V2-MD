const SIZE = 512;
const STATIC_LIMIT = 100 * 1024;
const ANIMATED_LIMIT = 500 * 1024;
let pixcorePromise;
function loadPixcore() {
    pixcorePromise ??= import("pixcore");
    return pixcorePromise;
}

async function toSticker(buffer, exif) {
    const { read } = await loadPixcore();
    const image = await read(buffer);
    const isAnimated = image.isAnimated();
    const limit = isAnimated ? ANIMATED_LIMIT : STATIC_LIMIT;
    image.resize(SIZE, SIZE, { fit: "contain" });

    let sticker;
    for (const quality of [90, 75, 55, 35]) {
        sticker = await image.toBuffer({ format: "webp", quality, exif });
        if (sticker.length <= limit) break;
    }
    return { sticker, isAnimated };
}

function parseMetadata(args) {
    const [packname, author, categories, type] = args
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
        categories: emojis.length ? emojis : ["😀", "🎉"],
        isAvatarSticker: type?.toLowerCase() === "avatar"
    };
}

module.exports = {
    name: "sticker",
    description: "Convert image to sticker with metadata",
    aliases: ["s", "stiker", "sticker"],
    tags: ["convert", "sticker", "tools"],
    command: /^\.?(sticker|stiker|s)(?=\s|$)/i,

    async execute(sock, m, args) {
        const react = text =>
            sock.sendMessage(m.from, { react: { text, key: m.key } });

        const fail = async message => {
            await react("❌");
            return m.reply(message);
        };

        try {
            await react("⏳");

            if (!m.quoted) {
                return await fail(
                    "Usage: Reply to an image with .sticker\n\nExample: Reply to a photo and type .sticker"
                );
            }

            const mimeType = (
                m.quoted.msg?.mimetype ||
                m.quoted.mimetype ||
                m.quoted.mtype ||
                ""
            ).toLowerCase();

            if (!mimeType.includes("image") && !mimeType.includes("sticker")) {
                return await fail("Please reply to an image to convert it to a sticker! Videos aren't supported.");
            }

            const buffer = await m.quoted.download();
            if (!buffer?.length) return await fail("Failed to download media!");

            const result = await toSticker(buffer, parseMetadata(args));

            await sock.sendMessage(m.from, result);
            await react("✅");
        } catch (err) {
            console.error("Sticker Creation Error:", err);
            await react("❌").catch(() => {});
            await m.reply("Failed to create sticker. Error: " + err.message);
        }
    }
};
