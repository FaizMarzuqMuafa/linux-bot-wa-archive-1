import { replyWithCopy } from '../../../utils/copy-reply.js';
import { formatCard, cleanDigits } from './_helper.js';
import { parseChannelRef, getChannelMetadata, explainChannelError } from '../../../services/channel-manager.js';
import { withTimeout } from '../../../utils/with-timeout.js';

export default {
    name: 'inspect',
    category: 'inspector',
    commands: ['inspect', 'periksa', 'inspct'],

    async execute(ctx) {
        const { sock, m, text, body, quoted, Reply, moment, usedPrefix } = ctx;

        const input = (text || m.quoted?.body || '').trim();
        if (!input) {
            return Reply(formatCard({
                icon: '🔎',
                title: 'WHATSAPP INSPECT',
                body: `Cek detail grup atau saluran WhatsApp via link.\n\nContoh:\n◦ ${usedPrefix}inspect https://chat.whatsapp.com/xxxxx\n◦ ${usedPrefix}inspect https://whatsapp.com/channel/xxxxx`
            }));
        }

        const gcMatch = input.match(/chat\.whatsapp\.com\/([0-9A-Za-z]{10,})/);
        const chMatch = input.match(/whatsapp\.com\/channel\/([0-9A-Za-z]{10,})/);

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        try {
            if (gcMatch) {
                const info = await withTimeout(sock.groupGetInviteInfo(gcMatch[1]), 5000);
                const created = info.creation
                    ? moment(info.creation * 1000).tz('Asia/Jakarta').format('DD MMM YYYY HH:mm [WIB]')
                    : '-';
                const rows = [
                    { label: 'Nama Grup', value: info.subject || '-' },
                    { label: 'Group JID', value: `\`${info.id || '-'}\`` },
                    { label: 'Dibuat', value: created },
                    { label: 'Creator', value: info.owner ? `@${cleanDigits(info.owner)}` : '-' },
                    { label: 'Total Member', value: String(info.size || info.participants?.length || 0) },
                    { label: 'Edit Info Admin Only', value: info.restrict ? 'Ya' : 'Tidak' },
                    { label: 'Chat Admin Only', value: info.announce ? 'Ya' : 'Tidak' },
                    { label: 'Persetujuan Join', value: info.joinApprovalMode ? 'Aktif' : 'Nonaktif' },
                    { label: 'Komunitas', value: info.isCommunity ? 'Ya' : 'Tidak' }
                ];
                const body = info.desc ? `*Deskripsi:*\n${String(info.desc).slice(0, 600)}` : '';
                const card = formatCard({ icon: '👥', title: 'GROUP INSPECTOR', rows, body });
                const mentions = info.owner ? [info.owner] : [];
                await replyWithCopy(ctx, card, [{ value: info.id }], mentions);
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            } else if (chMatch || input.endsWith('@newsletter')) {
                const ref = parseChannelRef(input);
                let meta = null;
                if (typeof sock?.newsletterMetadata === 'function' && ref) {
                    try {
                        meta = await getChannelMetadata(sock, ref);
                    } catch (e) {
                        return Reply(`❌ ${explainChannelError(e)}`);
                    }
                } else if (typeof sock?.newsletterMsg === 'function') {
                    const code = chMatch ? chMatch[1] : input;
                    const ch = chMatch
                        ? await sock.newsletterMsg('invite', code).catch(() => sock.newsletterMsg(code))
                        : await sock.newsletterMsg('jid', code).catch(() => sock.newsletterMsg(code));
                    const tm = ch?.thread_metadata || ch || {};
                    meta = {
                        id: ch?.id || '-',
                        name: tm.name?.text || tm.name || '-',
                        state: ch?.state?.type || 'ACTIVE',
                        subs: Number(tm.subscribers_count || 0),
                        verified: /verified/i.test(String(tm.verification || '')),
                        created: Number(tm.creation_time || 0),
                        desc: tm.description?.text || tm.description || ''
                    };
                } else {
                    return Reply('❌ Versi Baileys saat ini tidak mendukung lookup metadata saluran.');
                }
                const created = meta.created
                    ? moment(Number(meta.created) * 1000).tz('Asia/Jakarta').format('DD MMM YYYY HH:mm [WIB]')
                    : '-';
                const rows = [
                    { label: 'Nama Saluran', value: meta.name || '-' },
                    { label: 'Channel JID', value: `\`${meta.id || '-'}\`` },
                    { label: 'Status', value: meta.state || 'ACTIVE' },
                    { label: 'Subscribers', value: meta.partial ? (meta.subsText || '-') : Number(meta.subs || 0).toLocaleString('id-ID') },
                    { label: 'Verifikasi', value: meta.verified ? 'Terverifikasi' : 'Tidak' },
                    { label: 'Dibuat', value: created }
                ];
                const desc = meta.desc || '';
                const card = formatCard({
                    icon: '📢',
                    title: 'CHANNEL INSPECTOR',
                    rows,
                    body: desc ? `*Deskripsi:*\n${String(desc).slice(0, 600)}` : ''
                });
                await replyWithCopy(ctx, card, [{ value: meta.id }]);
                await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
            } else {
                return Reply('❌ Masukkan tautan grup (`chat.whatsapp.com/...`) atau saluran (`whatsapp.com/channel/...`) yang valid.');
            }
        } catch (err) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal inspect link: ${err.message}`);
        }
        return true;
    }
};
