import { formatCard, toMono, requireMainSetupAccess, updateIdentityChannel } from './_helper.js';
import { parseChannelRef, getChannelMetadata } from '../../../services/channel-manager.js';

export default {
    name: 'setchannel',
    category: 'setup',
    commands: ['setchannel', 'aturchannel', 'stchnl'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, text, Reply, usedPrefix } = ctx;

        const raw = (text || '').trim();
        if (!raw) {
            return Reply(formatCard({
                icon: '📢',
                title: 'ATUR SALURAN RESMI BOT',
                body:
                    `Gunakan format:\n` +
                    `◦ \`${usedPrefix}setchannel <nama> | <url_channel> | <id_newsletter>\`\n` +
                    `◦ Atau masukkan link saluran langsung: \`${usedPrefix}setchannel https://whatsapp.com/channel/0029Vb...\`\n` +
                    `◦ Atau ID newsletter langsung: \`${usedPrefix}setchannel 1203634...@newsletter\``,
                footer: 'Nama, URL, atau ID saluran akan tersimpan ke database & settings.js.'
            }));
        }

        const parts = raw.split('|').map((s) => s.trim());
        const patch = {};

        if (parts.length === 1) {
            const single = parts[0];
            if (/whatsapp\.com\/channel\//i.test(single)) {
                patch.url = single;
                if (typeof sock?.newsletterMetadata === 'function') {
                    const ref = parseChannelRef(single);
                    if (ref) {
                        const meta = await getChannelMetadata(sock, ref).catch(() => null);
                        if (meta?.id) patch.id = meta.id;
                        if (meta?.name && meta.name !== '-') patch.name = meta.name;
                    }
                }
            } else if (/@newsletter$/i.test(single)) {
                patch.id = single;
                if (typeof sock?.newsletterMetadata === 'function') {
                    const meta = await getChannelMetadata(sock, { type: 'jid', jid: single }).catch(() => null);
                    if (meta?.name && meta.name !== '-') patch.name = meta.name;
                    if (meta?.invite) patch.url = `https://whatsapp.com/channel/${meta.invite}`;
                }
            } else {
                if (single.length > 80) return Reply('❌ Nama saluran maksimal 80 karakter.');
                patch.name = single;
            }
        } else {
            if (parts[0]) {
                if (parts[0].length > 80) return Reply('❌ Nama saluran maksimal 80 karakter.');
                patch.name = parts[0];
            }
            if (parts[1]) {
                if (!/^https?:\/\/(www\.)?whatsapp\.com\/channel\//i.test(parts[1])) {
                    return Reply('❌ URL saluran harus berupa tautan `https://whatsapp.com/channel/...`');
                }
                patch.url = parts[1];
            }
            if (parts[2]) {
                if (!/^\d{8,30}@newsletter$/i.test(parts[2])) {
                    return Reply('❌ ID saluran harus berformat `<angka>@newsletter`.');
                }
                patch.id = parts[2];
            }
        }

        const nextCh = updateIdentityChannel(patch);
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});

        return Reply(formatCard({
            icon: '📢',
            title: 'SALURAN RESMI BOT DIUBAH',
            rows: [
                { label: 'Nama Saluran', value: nextCh.name || '-' },
                { label: 'URL Saluran', value: nextCh.url || '-' },
                { label: 'ID Newsletter', value: toMono(nextCh.id || '-') },
                { label: 'Penyimpanan', value: 'Permanen di database & settings.js' }
            ]
        }));
    }
};
