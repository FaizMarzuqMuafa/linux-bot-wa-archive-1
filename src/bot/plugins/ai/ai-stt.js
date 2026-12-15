import { transcribeVoiceNote } from '../../../services/ai-bridge.js';

export default {
    name: 'stt',
    category: 'ai',
    commands: ['stt', 'transkrip', 'sttai'],

    async execute(ctx) {
        const { sock, m, command, text, quoted, mime, qmsg, Reply } = ctx;

        const targetType = (quoted && quoted.type) || (m.quoted && m.quoted.type) || m.type || '';
        const isAudio = /audio/i.test(mime) || /audio/i.test(targetType);

        if (!isAudio) {
            return Reply(`\`⌜ Speech-to-Text (AI Lokal) ⌟\`\n> ◦ *Format :* reply Voice Note / audio dengan *${command}*`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        try {
            let audioBuffer = null;
            if (typeof qmsg?.download === 'function') {
                audioBuffer = await qmsg.download();
            } else if (m.quoted && typeof m.quoted.download === 'function') {
                audioBuffer = await m.quoted.download();
            } else if (quoted && typeof quoted.download === 'function') {
                audioBuffer = await quoted.download();
            } else if (typeof m.download === 'function') {
                audioBuffer = await m.download();
            } else if (typeof sock.downloadMediaMessage === 'function') {
                audioBuffer = await sock.downloadMediaMessage(m.quoted || quoted || m);
            }

            if (!audioBuffer || audioBuffer.length === 0) {
                throw new Error('Gagal mengunduh audio.');
            }

            const lang = (text || '').trim().toLowerCase().slice(0, 5) || 'id';
            const transcript = await transcribeVoiceNote(audioBuffer, lang);

            if (!transcript) {
                throw new Error('Tidak ada ucapan yang terdeteksi pada audio.');
            }

            await Reply(`\`⌜ Transkrip Audio (Lokal) ⌟\`\n\n${transcript}`);
            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('STT Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal transkrip audio: ${err?.message || err}`);
        }
        return true;
    }
};
