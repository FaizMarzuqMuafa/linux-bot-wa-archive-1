import { sendRichHtml } from '../../../services/rich-message.js';
import { buildConverterHtml } from '../../../services/rich-tools.js';

export default {
    name: 'richconv',
    category: 'richgame',
    commands: ['richconv', 'konversirich', 'rconv'],

    async execute(ctx) {
        const { sock, m, Reply } = ctx;
        try {
            await sendRichHtml(sock, m, {
                title: 'Konverter Satuan',
                htmlPayload: buildConverterHtml(),
                bypassDownload: true
            });
        } catch (err) {
            return Reply(`❌ Gagal mengirim Konverter Rich: ${err?.message || err}`);
        }
        return true;
    }
};
