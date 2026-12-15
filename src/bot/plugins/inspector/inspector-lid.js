import { replyWithCopy } from '../../../utils/copy-reply.js';
import { formatCard, resolveFullIdentity } from './_helper.js';

export default {
    name: 'lid',
    category: 'inspector',
    commands: ['lid', 'periksalid', 'lidpe'],

    async execute(ctx) {
        const {
            sock, m, store, text, quoted, isCreator, Reply, loadOwners, botCtx, usedPrefix,
        } = ctx;

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        try {
            const info = await resolveFullIdentity({
                sock,
                m,
                store,
                rawInput: text,
                isCreator,
                loadOwners,
                botCtx
            });

            const waStatus = info.waExists === true
                ? 'Aktif di WhatsApp'
                : info.waExists === false
                    ? 'Tidak Terdaftar'
                    : 'Tidak Dicek';

            const rows = [
                { label: 'Nama', value: info.displayName },
                { label: 'Nomor HP', value: info.phoneNum ? `${info.intl} (${info.phoneNum})` : 'Belum Ter-resolve' },
                { label: 'Negara', value: info.country },
                { label: 'JID', value: info.jid ? `\`${info.jid}\`` : '_Belum ditemukan_' },
                { label: 'LID', value: info.lid ? `\`${info.lid}\`` : '_Belum terekam (butuh interaksi grup)_' },
                { label: 'ID LID', value: info.lidNum ? `\`${info.lidNum}\`` : '-' },
                { label: 'Status WA', value: waStatus },
                { label: 'Role Grup', value: info.groupRole },
                { label: 'Status Bot', value: info.botRole },
                { label: 'Metode', value: `${info.inputType} (${info.sources})` },
                { label: 'Cache LID', value: `${info.totalCached} akun tersimpan` }
            ];

            const card = formatCard({
                icon: '🪪',
                title: 'LID & JID INSPECTOR',
                rows,
                footer: `Tip: ${usedPrefix}lid @tag | reply | 628xxx | 12345@lid  |  ${usedPrefix}listlid (di grup)`
            });

            const mentions = info.jid ? [info.jid] : [];
            await replyWithCopy(ctx, card, [{ label: '📋 Salin JID', value: info.jid }, { label: '📋 Salin LID', value: info.lid }], mentions);
            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal memeriksa LID/JID: ${err.message}`);
        }
        return true;
    }
};
