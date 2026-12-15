import {
    BOT_TOGGLE_ITEMS,
    GROUP_TOGGLE_ITEMS,
    applyToggleBatch
} from '../../../services/toggle-registry.js';

export default {
    name: 'on',
    category: 'group',
    commands: ['on', 'aktif', 'ongr', 'off', 'nonaktif', 'offgr'],

    async execute(ctx) {
        const { sock, m, command, text, isCreator, Reply, usedPrefix, database } = ctx;
        const pfx = usedPrefix || '.';

        if (!m.isGroup && !isCreator) {
            return Reply(global.mess.group);
        }
        if (m.isGroup && !m.isAdmin && !isCreator) {
            return Reply(global.mess.admin);
        }

        const isOn = String(command || '').toLowerCase() === 'on';

        if (!text) {
            const lines = [`\`⌜ TOGGLE CENTER (2 BLOK) ⌟\``];

            if (isCreator) {
                lines.push('\n*🤖 BLOK 1 — BOT GLOBAL (Owner)*');
                for (const item of BOT_TOGGLE_ITEMS) {
                    const active = item.isEnabled(sock, m.chat);
                    lines.push(`> ◦ *${item.num}.* ${item.label} (${active ? '🟢' : '🔴'})`);
                }
            }

            if (m.isGroup) {
                lines.push('\n*🛡️ BLOK 2 — JAGA GRUP (Admin/Owner)*');
                for (const item of GROUP_TOGGLE_ITEMS) {
                    const active = item.isEnabled(sock, m.chat);
                    lines.push(`> ◦ *${item.num}.* ${item.label} (${active ? '🟢' : '🔴'})`);
                }
            } else {
                lines.push('\n_ℹ️ Blok 2 (13–32 Jaga Grup) tersedia saat perintah dijalankan di dalam grup._');
            }

            lines.push(
                `\n📌 *Contoh Multi-Aktifkan/Matikan:*\n` +
                `> ◦ \`${pfx}${command} 1, 2, 3\`\n` +
                `> ◦ \`${pfx}${command} 1-4, 13, 15\`\n` +
                `> ◦ \`${pfx}${command} allgrup\` / \`${pfx}${command} allbot\``
            );
            return Reply(lines.join('\n'));
        }

        const { updated, denied, unknown } = applyToggleBatch({
            rawText: text,
            enabled: isOn,
            isCreator: Boolean(isCreator),
            isGroup: Boolean(m.isGroup),
            isAdmin: Boolean(m.isAdmin),
            sock,
            chatId: m.chat
        });

        if (updated.length > 0 && typeof database?.write === 'function') {
            await database.write(global.db);
        }

        const out = [`\`⌜ PENGATURAN ${isOn ? 'DIAKTIFKAN' : 'DIMATIKAN'} ⌟\``];
        if (updated.length > 0) {
            out.push(`✅ *Berhasil (${updated.length}):*`);
            for (const item of updated) {
                out.push(`> ◦ *${item.num}.* ${item.label} → ${isOn ? '🟢 ON' : '🔴 OFF'}`);
            }
        }
        if (denied.length > 0) {
            out.push(`\n⛔ *Ditolak (${denied.length}):*`);
            for (const d of denied) {
                out.push(`> ◦ *${d.item.num}.* ${d.item.label} (${d.reason})`);
            }
        }
        if (unknown.length > 0) {
            out.push(`\n⚠️ *Tidak dikenali:* ${unknown.join(', ')}`);
        }
        if (updated.length === 0 && denied.length === 0 && unknown.length === 0) {
            out.push('> ◦ Tidak ada target valid yang diproses.');
        }

        await Reply(out.join('\n'));
        return true;
    }
};
