import { synthesizeSpeechLocal } from '../../../services/ai-bridge.js';
import { convertToOpusVnViaGo } from '../../../services/media-bridge.js';

const VOICE_MAP = {
    id: 'id-ID-GadisNeural',
    en: 'en-US-AriaNeural',
    ja: 'ja-JP-NanamiNeural',
    ko: 'ko-KR-SunHiNeural',
    ar: 'ar-SA-ZariyahNeural',
    jv: 'jv-ID-SitiNeural',
    su: 'su-ID-TutiNeural',
    es: 'es-ES-ElviraNeural',
    fr: 'fr-FR-DeniseNeural',
    de: 'de-DE-KatjaNeural',
    ru: 'ru-RU-SvetlanaNeural',
    zh: 'zh-CN-XiaoxiaoNeural',
    pt: 'pt-BR-FranciscaNeural',
    it: 'it-IT-ElsaNeural'
};

export default {
    name: 'tts',
    category: 'tools',
    commands: ['tts', 'alattts', 'ttsal'],

    async execute(ctx) {
        const {
            sock, m, command, text, Reply, fs, path, axios
        } = ctx;

        const rawText = text || m.quoted?.text || m.quoted?.conversation || '';
        if (!rawText || rawText.trim().length === 0) {
            return Reply(`\`⌜ Text To Speech (Tanpa API Key) ⌟\`\n> ◦ *Format :* ${command} [id|en|ja|jv|su] teks`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});

        let targetText = rawText.trim();
        let volPercent = 100;
        let lang = 'id';

        if (targetText.includes('|')) {
            const parts = targetText.split('|');
            targetText = parts[0].trim();
            const rawVol = parts[1].replace(/[^0-9]/g, '');
            if (rawVol) {
                volPercent = Math.min(500, Math.max(100, parseInt(rawVol, 10)));
            }
        }

        const firstWord = targetText.split(/\s+/)[0].toLowerCase();
        if (VOICE_MAP[firstWord] && targetText.split(/\s+/).length > 1) {
            lang = firstWord;
            targetText = targetText.substring(firstWord.length).trim();
        }

        if (!targetText || targetText.length === 0) {
            return Reply("❌ Teks untuk TTS tidak boleh kosong.");
        }

        try {
            let audioBuffer = null;
            try {
                audioBuffer = await synthesizeSpeechLocal(targetText, VOICE_MAP[lang] || VOICE_MAP.id);
            } catch (_) {
                const baseUrl = global.apiBaseUrl;
                const apiKey = global.apiKey;
                if (!baseUrl) throw _;
                const res = await axios.get(`${baseUrl}/tools/text-to-speech?apikey=${apiKey}&text=${encodeURIComponent(targetText)}&lang=${lang}`, {
                    responseType: 'arraybuffer',
                    timeout: 30000
                });
                audioBuffer = Buffer.from(res.data);
            }

            if (!audioBuffer || audioBuffer.length === 0) {
                throw new Error("Gagal mengambil audio TTS");
            }

            if (volPercent > 100) {
                const volFactor = (volPercent / 100).toFixed(2);
                const tmpIn = path.join(process.cwd(), 'tmp', `tts_in_${Date.now()}.mp3`);
                const tmpOut = path.join(process.cwd(), 'tmp', `tts_out_${Date.now()}.mp3`);
                if (!fs.existsSync(path.join(process.cwd(), 'tmp'))) fs.mkdirSync(path.join(process.cwd(), 'tmp'), { recursive: true });
                fs.writeFileSync(tmpIn, audioBuffer);
                const { execSync } = await import('node:child_process');
                execSync(`ffmpeg -y -i "${tmpIn}" -filter:a "volume=${volFactor}" -c:a libmp3lame "${tmpOut}"`);
                if (fs.existsSync(tmpOut)) {
                    audioBuffer = fs.readFileSync(tmpOut);
                    try { fs.unlinkSync(tmpOut); } catch (_) {}
                }
                try { fs.unlinkSync(tmpIn); } catch (_) {}
            }

            let sentViaGo = false;
            try {
                const vnRes = await convertToOpusVnViaGo(audioBuffer, 'mp3');
                if (vnRes?.buffer) {
                    await sock.sendMessage(m.chat, {
                        audio: vnRes.buffer,
                        mimetype: vnRes.mimetype || 'audio/ogg; codecs=opus',
                        ptt: true,
                        ...(vnRes.seconds ? { seconds: vnRes.seconds } : {}),
                        ...(vnRes.waveform ? { waveform: vnRes.waveform } : {})
                    }, { quoted: m });
                    sentViaGo = true;
                }
            } catch (_) {}

            if (!sentViaGo) {
                await sock.sendMessage(m.chat, {
                    audio: audioBuffer,
                    mimetype: 'audio/mp4',
                    ptt: true
                }, { quoted: m });
            }

            await sock.sendMessage(m.chat, { react: { text: "✅", key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('TTS error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: "❌", key: m.key } }).catch(() => {});
            Reply(`❌ Gagal TTS: ${err.message}`);
        }
        return true;
    }
};
