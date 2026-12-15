import { convertVideoToMp3 } from '../../../services/media-bridge.js';

export default {
    name: 'tomp3',
    category: 'tools',
    commands: ['tomp3', 'alattomp3', 'tmp3'],

    async execute(ctx) {
        const {
            sock, m, quoted, mime, qmsg, Reply, example,
            toAudio
        } = ctx;

        const targetType = (quoted && quoted.type) || (m.quoted && m.quoted.type) || m.type || '';
        const isVideo = /video/i.test(mime) || /video/i.test(targetType);
        const isAudio = /audio/i.test(mime) || /audio/i.test(targetType);

        if (!isVideo && !isAudio) return Reply(example("video atau audio"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        try {
            let buffer = null;
            if (typeof qmsg?.download === 'function') {
                buffer = await qmsg.download();
            } else if (m.quoted && typeof m.quoted.download === 'function') {
                buffer = await m.quoted.download();
            } else if (quoted && typeof quoted.download === 'function') {
                buffer = await quoted.download();
            } else if (typeof m.download === 'function') {
                buffer = await m.download();
            } else if (typeof sock.downloadMediaMessage === 'function') {
                buffer = await sock.downloadMediaMessage(m.quoted || quoted || m);
            }

            if (!buffer) throw new Error("Gagal mengunduh media.");

            let audioBuffer = null;
            let mimetype = 'audio/mp4';
            if (isVideo) {
                try {
                    const goRes = await convertVideoToMp3(buffer);
                    if (goRes?.buffer) {
                        audioBuffer = goRes.buffer;
                        mimetype = 'audio/mpeg';
                    }
                } catch (_) {}
            }

            if (!audioBuffer) {
                audioBuffer = await toAudio(buffer, isVideo ? 'mp4' : 'ogg');
            }

            await sock.sendMessage(m.chat, {
                audio: audioBuffer,
                mimetype,
                ptt: false
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal mengubah ke MP3: ${e.message}`);
        }
        return true;
    }
};
