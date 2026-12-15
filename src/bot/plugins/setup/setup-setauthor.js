import { formatCard, requireMainSetupAccess, updateSettingsScalar } from './_helper.js';

export default {
    name: 'setauthor',
    category: 'setup',
    commands: ['setauthor', 'aturauthor', 'stautr'],

    async execute(ctx) {
        if (!requireMainSetupAccess(ctx)) return true;
        const { sock, m, text, Reply, example } = ctx;

        const newAuthor = (text || '').trim();
        if (!newAuthor) {
            return Reply(example('Alfredo Philia'));
        }
        if (newAuthor.length > 60) {
            return Reply('❌ Nama author maksimal 60 karakter.');
        }

        const oldAuthor = global._mainConfig?.author || global.author || global.namaOwner || '-';
        updateSettingsScalar('author', newAuthor);
        await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});

        return Reply(formatCard({
            icon: '✍️',
            title: 'AUTHOR STIKER & METADATA DIUBAH',
            rows: [
                { label: 'Sebelumnya', value: oldAuthor },
                { label: 'Baru', value: newAuthor },
                { label: 'Info', value: 'Dipakai sebagai author EXIF stiker & metadata default' },
                { label: 'Penyimpanan', value: 'Permanen di database & settings.js' }
            ]
        }));
    }
};
