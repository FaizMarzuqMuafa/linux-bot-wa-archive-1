import { downloadToolMediaSafely, resolveToolMediaMeta } from './_helper.js';

export default {
    name: 'pixhost',
    category: 'tools',
    commands: ['pixhost', 'alatpixhost', 'pxhst'],

    async execute(ctx) {
        const {
            sock, m, text, quoted, mime, qmsg, isCreator, Reply, example,
            uploadPixhost, getMimeExt
        } = ctx;

        const { hasMedia, mimeType, fileName } = resolveToolMediaMeta(m, qmsg, quoted, mime);
        if (!hasMedia) return Reply(example("gambar atau foto"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        try {
            const buffer = await downloadToolMediaSafely(sock, m, qmsg, quoted);
            if (!buffer) throw new Error("Gagal mengunduh media.");
            const ext = getMimeExt(mimeType, fileName, buffer);
            const url = await uploadPixhost(buffer, ext);

            const sizeMb = (buffer.length / (1024 * 1024)).toFixed(2);
            const sizeStr = sizeMb >= 1 ? `${sizeMb} MB` : `${(buffer.length / 1024).toFixed(1)} KB`;

            await Reply(`\`⌜ Pixhost Uploader ⌟\`\n> ◦ *File Size :* ${sizeStr}\n> ◦ *Format :* ${ext.toUpperCase()}\n> ◦ *Direct URL :* ${url}`);
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal upload ke Pixhost: ${e.message}`);
        }
        return true;
    }
};
