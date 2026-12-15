import { sendRichHtml } from '../../../services/rich-message.js';
import { buildNoteHtml } from '../../../services/rich-tools.js';

export default {
    name: 'richnote',
    category: 'richgame',
    commands: ['richnote', 'catatanrich', 'rnote'],

    async execute(ctx) {
        const { sock, m, text, Reply } = ctx;
        const initialNotes = text
            ? text.split(/[|\n,;]+/).map((s) => s.trim()).filter(Boolean)
            : [];
        try {
            await sendRichHtml(sock, m, {
                title: 'Catatan Cepat',
                htmlPayload: buildNoteHtml(initialNotes),
                bypassDownload: true
            });
        } catch (err) {
            return Reply(`❌ Gagal mengirim Catatan Rich: ${err?.message || err}`);
        }
        return true;
    }
};
