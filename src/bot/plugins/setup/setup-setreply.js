import replyStyler from '../../../services/reply-styler.js';
import { formatCard, requireMainSetupAccess } from './_helper.js';

export default {
    name: 'setreply',
    category: 'setup',
    permissions: { owner: true },
    commands: ['setreply', 'aturreply', 'strply'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, text, Reply, botCtx, database, usedPrefix } = ctx;

        const styles = replyStyler.REPLY_STYLES || [];
        const currentId = replyStyler.getReplyStyle(global.db?.settings);
        const raw = String(text || '').trim();

        if (!raw) {
            const list = styles
                .map((s) => `${s.id === currentId ? '✅' : '▫️'} *${s.id}. ${s.name}* (\`${s.key}\`)\n   _${s.desc}_`)
                .join('\n');
            return Reply(
                `\`⌜ PENGATURAN TAMPILAN REPLY ⌟\`\n\n` +
                `${list}\n\n` +
                `> Gunakan: \`${usedPrefix}setreply <nomor/key>\`\n` +
                `> Contoh: \`${usedPrefix}setreply 2\` (Document Greeting) atau \`${usedPrefix}setreply 1\` (Meta AI Verified)`
            );
        }

        const resolved = replyStyler.resolveReplyStyleInput(raw);
        if (!resolved) {
            return Reply(`❌ Style "${raw}" tidak ditemukan. Ketik \`${usedPrefix}setreply\` untuk melihat daftar style (1–${styles.length}).`);
        }

        if (!global.db) global.db = {};
        if (!global.db.settings) global.db.settings = {};
        global.db.settings.replyStyle = resolved;
        try {
            if (typeof botCtx?.saveSettingsNow === 'function') {
                await botCtx.saveSettingsNow();
            } else if (typeof database?.write === 'function') {
                await database.write(global.db);
            }
        } catch (_) {}

        const info = replyStyler.getReplyStyleInfo(resolved);
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        return Reply(formatCard({
            icon: '💬',
            title: 'TAMPILAN REPLY DIPERBARUI',
            rows: [
                { label: 'Style Aktif', value: `${info.id}. ${info.name}` },
                { label: 'Key', value: info.key },
                { label: 'Deskripsi', value: info.desc }
            ]
        }));
    }
};
