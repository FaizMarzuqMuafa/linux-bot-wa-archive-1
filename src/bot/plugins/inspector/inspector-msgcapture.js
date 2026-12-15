import * as messageCapture from '../../../services/message-capture.js';

export default {
    name: 'msgcapture',
    category: 'inspector',
    commands: ['msgcapture', 'pantaupsn', 'capmsg'],

    async execute(ctx) {
        const { m, args, command, isCreator, Reply } = ctx;
        if (!isCreator) return Reply(global.mess?.owner || 'Khusus Owner / Developer.');

        const sub = String(args?.[0] || '').toLowerCase();

        if (sub === 'on' || sub === 'enable') {
            const stats = messageCapture.configureCapture({ enabled: true });
            return Reply(`✅ Penangkapan pesan *AKTIF*.\n> Tersimpan: ${stats.logEntries} log | ${stats.rawCached} raw`);
        }

        if (sub === 'off' || sub === 'disable') {
            const stats = messageCapture.configureCapture({ enabled: false });
            return Reply(`⏸️ Penangkapan pesan *NONAKTIF*.\n> Tersimpan: ${stats.logEntries} log | ${stats.rawCached} raw`);
        }

        if (sub === 'clear' || sub === 'reset') {
            messageCapture.clearCapturedMessages();
            return Reply('🗑️ Cache dan log penangkapan pesan berhasil dibersihkan.');
        }

        if (sub === 'stats') {
            const s = messageCapture.getCaptureStats();
            const lastStr = s.lastCapturedAt ? new Date(s.lastCapturedAt).toLocaleString('id-ID', { timeZone: global.timezone || 'Asia/Jakarta' }) : '-';
            return Reply(
                `\`⌜ Statistik Penangkapan Pesan ⌟\`\n` +
                `> ◦ *Status :* ${s.enabled ? 'Aktif' : 'Nonaktif'}\n` +
                `> ◦ *Raw Cache :* ${s.rawCached} pesan\n` +
                `> ◦ *Log Riwayat :* ${s.logEntries} entri\n` +
                `> ◦ *Total Upsert :* ${s.totalUpserts}\n` +
                `> ◦ *Total Update :* ${s.totalUpdates}\n` +
                `> ◦ *Total History :* ${s.totalHistory}\n` +
                `> ◦ *View-Once Tertangkap :* ${s.totalViewOnce}\n` +
                `> ◦ *Terakhir :* ${lastStr}`
            );
        }

        const viewOnceOnly = sub === 'vo' || sub === 'viewonce';
        const query = viewOnceOnly ? args.slice(1).join(' ') : (sub === 'list' ? args.slice(1).join(' ') : args.join(' '));
        const items = messageCapture.getRecentCapturedMessages({
            viewOnceOnly,
            query: query && !/^\d+$/.test(query) ? query : '',
            limit: /^\d+$/.test(query) ? Number(query) : 10
        });

        if (!items.length) {
            return Reply(
                `\`⌜ Penangkapan Pesan ⌟\`\n` +
                `> Belum ada pesan tertangkap yang cocok.\n` +
                `> ◦ *${command} stats* — statistik penangkapan\n` +
                `> ◦ *${command} vo* — daftar pesan View-Once tertangkap\n` +
                `> ◦ *${command} <kata kunci>* — cari pesan tertangkap\n` +
                `> ◦ *${command} on/off/clear* — atur penangkapan pesan`
            );
        }

        const lines = items.map((item, idx) => {
            const timeStr = new Date(item.timestamp || item.capturedAt).toLocaleTimeString('id-ID', {
                timeZone: global.timezone || 'Asia/Jakarta',
                hour12: false
            });
            const sender = item.pushName || String(item.senderJid || '').split('@')[0];
            const voTag = item.isViewOnce ? ' [VO]' : '';
            const preview = item.text ? `: ${item.text.slice(0, 80)}` : '';
            return `${idx + 1}. [${timeStr}] *${sender}* (${item.type}${voTag})${preview}\n   ↳ \`${item.chatJid}\` | \`${item.id}\``;
        });

        return Reply(`\`⌜ Pesan Tertangkap (${items.length}) ⌟\`\n\n${lines.join('\n')}`);
    }
};
