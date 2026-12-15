import { downloadToolMediaSafely, resolveToolMediaMeta } from './_helper.js';

export default {
    name: 'catbox',
    category: 'tools',
    commands: ['catbox', 'alatcatbox', 'ctbx'],

    async execute(ctx) {
        const {
            sock, m, text, quoted, mime, qmsg, isCreator, Reply, example,
            uploadCatbox, getMimeExt
        } = ctx;

        const { hasMedia, mimeType, fileName } = resolveToolMediaMeta(m, qmsg, quoted, mime);
        if (!hasMedia) return Reply(example("gambar / video / audio / stiker"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        try {
            const buffer = await downloadToolMediaSafely(sock, m, qmsg, quoted);
            if (!buffer) throw new Error("Gagal mengunduh media.");
            const ext = getMimeExt(mimeType, fileName, buffer);
            const url = await uploadCatbox(buffer, ext);

            const sizeMb = (buffer.length / (1024 * 1024)).toFixed(2);
            const sizeStr = sizeMb >= 1 ? `${sizeMb} MB` : `${(buffer.length / 1024).toFixed(1)} KB`;

            await Reply(`\`⌜ Catbox Uploader ⌟\`\n> ◦ *File Size :* ${sizeStr}\n> ◦ *Format :* ${ext.toUpperCase()}\n> ◦ *Direct URL :* ${url}`);
            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal upload ke Catbox: ${e.message}`);
        }
        return true;
    }
};
