import { replyWithCopy } from '../../../utils/copy-reply.js';
import { formatCard, cleanNum, getGroupObj } from './_helper.js';

export default {
    name: 'groupinfo',
    category: 'group',
    commands: ['groupinfo', 'grupgroupinfo', 'grpnf'],
    permissions: { group: true },

    async execute(ctx) {
        const { sock, m, body, Reply, moment } = ctx;

        if (!m.isGroup) return Reply(global.mess.group);
        const meta = await sock.groupMetadata(m.chat).catch(() => m.metadata);
        const parts = meta?.participants || [];
        const admins = parts.filter((p) => p.admin);
        const g = getGroupObj(m.chat);
        const created = meta?.creation ? moment(meta.creation * 1000).tz('Asia/Jakarta').format('DD MMM YYYY HH:mm [WIB]') : '-';
        const activeFlags = ['welcome', 'left', 'antilink', 'antibadword', 'antispam', 'antisticker', 'antivirtex', 'antijudol', 'antiphising']
            .filter((k) => g[k])
            .join(', ') || 'Tidak ada';

        const card = formatCard({
            icon: '👥',
            title: 'INFORMASI GRUP',
            rows: [
                { label: 'Nama', value: meta?.subject || '-' },
                { label: 'ID Grup', value: `\`${m.chat}\`` },
                { label: 'Dibuat', value: created },
                { label: 'Creator', value: meta?.owner ? `@${cleanNum(meta.owner)}` : '-' },
                { label: 'Member', value: `${parts.length} orang (${admins.length} admin)` },
                { label: 'Slowmode', value: g.slowmode ? `${g.slowmode} detik` : 'Nonaktif' },
                { label: 'Proteksi Aktif', value: activeFlags }
            ],
            body: meta?.desc ? `*Deskripsi:*\n${String(meta.desc).slice(0, 500)}` : ''
        });
        return replyWithCopy(ctx, card, [{ value: m.chat }], meta?.owner ? [meta.owner] : []);
    }
};
