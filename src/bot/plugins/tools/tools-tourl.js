import { downloadToolMediaSafely, resolveToolMediaMeta } from './_helper.js';

export default {
    name: 'tourl',
    category: 'tools',
    commands: ['tourl', 'alattourl', 'trl'],

    async execute(ctx) {
        const {
            sock, m, text, quoted, mime, qmsg, isCreator, Reply, example,
            uploadUniversalTourl, getMimeExt
        } = ctx;

        const { hasMedia, mimeType, fileName } = resolveToolMediaMeta(m, qmsg, quoted, mime);
        if (!hasMedia) return Reply(example("gambar / video / audio / stiker / dokumen"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        try {
            const buffer = await downloadToolMediaSafely(sock, m, qmsg, quoted);
            if (!buffer) throw new Error("Gagal mengunduh media dari WhatsApp.");
            const res = await uploadUniversalTourl(buffer, mimeType, fileName);

            const sizeMb = (buffer.length / (1024 * 1024)).toFixed(2);
            const sizeStr = sizeMb >= 1 ? `${sizeMb} MB` : `${(buffer.length / 1024).toFixed(1)} KB`;

            await Reply(`\`⌜ Media To URL ⌟\`\n> ◦ *Host :* ${res.provider}\n> ◦ *Format :* ${String(res.ext || getMimeExt(mimeType, fileName, buffer)).toUpperCase()}\n> ◦ *File Size :* ${sizeStr}\n> ◦ *Direct URL :* ${res.url}`);
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal mengunggah media: ${e.message}`);
        }
        return true;
    }
};
