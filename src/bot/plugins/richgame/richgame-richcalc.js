import { sendRichHtml } from '../../../services/rich-message.js';
import { buildCalcHtml } from '../../../services/rich-tools.js';

export default {
    name: 'richcalc',
    category: 'richgame',
    commands: ['richcalc', 'kalkulatorrich', 'rcalc'],

    async execute(ctx) {
        const { sock, m, Reply } = ctx;
        try {
            await sendRichHtml(sock, m, {
                title: 'Kalkulator Interaktif',
                htmlPayload: buildCalcHtml(),
                bypassDownload: true
            });
        } catch (err) {
            return Reply(`❌ Gagal mengirim Kalkulator Rich: ${err?.message || err}`);
        }
        return true;
    }
};
