import { sendRichHtml } from '../../../services/rich-message.js';
import { buildPomodoroHtml } from '../../../services/rich-tools.js';

export default {
    name: 'richpomo',
    category: 'richgame',
    commands: ['richpomo', 'pomodororich', 'rpomo'],

    async execute(ctx) {
        const { sock, m, Reply } = ctx;
        try {
            await sendRichHtml(sock, m, {
                title: 'Pomodoro Timer',
                htmlPayload: buildPomodoroHtml(),
                bypassDownload: true
            });
        } catch (err) {
            return Reply(`❌ Gagal mengirim Pomodoro Rich: ${err?.message || err}`);
        }
        return true;
    }
};
