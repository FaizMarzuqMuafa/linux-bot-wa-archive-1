import menuRenderer from '../../../services/menu-renderer.js';
import { formatCard, requireMainSetupAccess } from './_helper.js';

export default {
    name: 'setmenu',
    category: 'setup',
    permissions: { owner: true },
    commands: ['setmenu', 'aturmenu', 'stmn'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, text, Reply, botCtx, database, usedPrefix } = ctx;

        const styles = menuRenderer.MENU_STYLES || [];
        const currentId = menuRenderer.getMenuStyle(global.db?.settings);
        const raw = String(text || '').trim();

        if (!raw) {
            const list = styles
                .map((s) => `${s.id === currentId ? '✅' : '▫️'} *${s.id}. ${s.name}* (\`${s.key}\`)\n   _${s.desc}_`)
                .join('\n');
            return Reply(
                `\`⌜ PENGATURAN TAMPILAN MENU ⌟\`\n\n` +
                `${list}\n\n` +
                `> Gunakan: \`${usedPrefix}setmenu <nomor/key>\`\n` +
                `> Contoh: \`${usedPrefix}setmenu 1\` (Interactive Deck) atau \`${usedPrefix}setmenu 2\` (Rich 9:16)`
            );
        }

        const resolved = menuRenderer.resolveStyleInput(raw);
        if (!resolved) {
            return Reply(`❌ Style "${raw}" tidak ditemukan. Ketik \`${usedPrefix}setmenu\` untuk melihat daftar style (1–${styles.length}).`);
        }

        if (!global.db) global.db = {};
        if (!global.db.settings) global.db.settings = {};
        global.db.settings.menuStyle = resolved;
        try {
            if (typeof botCtx?.saveSettingsNow === 'function') {
                await botCtx.saveSettingsNow();
            } else if (typeof database?.write === 'function') {
                await database.write(global.db);
            }
        } catch (_) {}

        const info = menuRenderer.getStyleInfo(resolved);
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        return Reply(formatCard({
            icon: '🎨',
            title: 'TAMPILAN MENU DIPERBARUI',
            rows: [
                { label: 'Style Aktif', value: `${info.id}. ${info.name}` },
                { label: 'Key', value: info.key },
                { label: 'Deskripsi', value: info.desc }
            ]
        }));
    }
};
