import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { computeAudioWaveform, parseOggOpusDurationSec } from '../../../services/channel-sender.js';
import { convertToOpusVnViaGo } from '../../../services/media-bridge.js';

export default {
    name: 'tovn',
    category: 'tools',
    commands: ['tovn', 'alattovn', 'tovnal'],

    async execute(ctx) {
        const {
            sock, m, quoted, mime, qmsg, Reply, example,
            toPTT
        } = ctx;

        const targetType = (quoted && quoted.type) || (m.quoted && m.quoted.type) || m.type || '';
        const isVideo = /video/i.test(mime) || /video/i.test(targetType);
        const isAudio = /audio/i.test(mime) || /audio/i.test(targetType);

        if (!isVideo && !isAudio) return Reply(example("audio atau video untuk diubah ke VN"));

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        const tmpOgg = path.join(os.tmpdir(), `tovn_wf_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.ogg`);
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

            let sentViaGo = false;
            try {
                const goRes = await convertToOpusVnViaGo(buffer, isVideo ? 'mp4' : 'mp3');
                if (goRes?.buffer) {
                    await sock.sendMessage(m.chat, {
                        audio: goRes.buffer,
                        mimetype: goRes.mimetype || 'audio/ogg; codecs=opus',
                        ptt: true,
                        ...(goRes.seconds ? { seconds: goRes.seconds } : {}),
                        ...(goRes.waveform ? { waveform: goRes.waveform } : {})
                    }, { quoted: m });
                    sentViaGo = true;
                }
            } catch (_) {}

            if (!sentViaGo) {
                const pttBuffer = await toPTT(buffer, isVideo ? 'mp4' : 'mp3');
                await fs.promises.writeFile(tmpOgg, pttBuffer);
                const waveform = await computeAudioWaveform(tmpOgg);
                const oggSec = parseOggOpusDurationSec(pttBuffer);
                const seconds = oggSec > 0 ? Math.max(1, Math.round(oggSec)) : undefined;

                await sock.sendMessage(m.chat, {
                    audio: pttBuffer,
                    mimetype: 'audio/ogg; codecs=opus',
                    ptt: true,
                    ...(seconds ? { seconds } : {}),
                    ...(waveform ? { waveform } : {})
                }, { quoted: m });
            }

            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (e) {
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal mengubah ke VN: ${e.message}`);
        } finally {
            try { if (fs.existsSync(tmpOgg)) fs.unlinkSync(tmpOgg); } catch (_) {}
        }
        return true;
    }
};
