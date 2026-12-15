import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { compressImageLocal } from '../../../services/ai-bridge.js';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

function getFfmpegBin() {
    try {
        const bin = require('ffmpeg-static');
        if (bin && fs.existsSync(bin)) return bin;
    } catch (_) {}
    return 'ffmpeg';
}

function formatSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default {
    name: 'compress',
    category: 'tools',
    commands: ['compress', 'kompres', 'kmprs'],

    async execute(ctx) {
        const { sock, m, quoted, qmsg, mime, command, args, Reply } = ctx;
        const targetType = (quoted && quoted.type) || (m.quoted && m.quoted.type) || m.type || '';
        const isImage = /image/i.test(mime) || /image/i.test(targetType);
        const isVideo = /video/i.test(mime) || /video/i.test(targetType);

        if (!isImage && !isVideo) {
            return Reply(`\`⌜ Kompres Media Lokal (Tanpa API) ⌟\`\n> ◦ *Format :* reply/kirim foto atau video dengan *${command}* [kualitas/crf]`);
        }

        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const tmpDir = path.join(process.cwd(), 'tmp');
        const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const inPath = path.join(tmpDir, `cmp_in_${stamp}.mp4`);
        const outPath = path.join(tmpDir, `cmp_out_${stamp}.mp4`);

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
            if (!buffer || buffer.length === 0) throw new Error('Gagal mengunduh media.');

            const origSize = buffer.length;

            if (isImage) {
                const quality = Math.max(15, Math.min(95, Number(args?.[0]) || 65));
                const outBuf = await compressImageLocal(buffer, quality);
                const savedPct = origSize > 0 ? Math.max(0, Math.round(((origSize - outBuf.length) / origSize) * 100)) : 0;

                await sock.sendMessage(m.chat, {
                    image: outBuf,
                    caption: `\`⌜ Kompres Foto Lokal ⌟\`\n> ◦ *Asli :* ${formatSize(origSize)}\n> ◦ *Hasil :* ${formatSize(outBuf.length)} (-${savedPct}%)\n> ◦ *Quality :* ${quality}`
                }, { quoted: m });
            } else {
                fs.mkdirSync(tmpDir, { recursive: true });
                fs.writeFileSync(inPath, buffer);
                const crf = Math.max(20, Math.min(36, Number(args?.[0]) || 28));
                const ffmpegBin = getFfmpegBin();

                await execFileAsync(ffmpegBin, [
                    '-y',
                    '-i', inPath,
                    '-vcodec', 'libx264',
                    '-crf', String(crf),
                    '-preset', 'veryfast',
                    '-acodec', 'aac',
                    '-b:a', '96k',
                    '-movflags', '+faststart',
                    outPath
                ], { timeout: 180000, maxBuffer: 16 * 1024 * 1024 });

                if (!fs.existsSync(outPath)) throw new Error('FFmpeg gagal mengompres video.');
                const outBuf = fs.readFileSync(outPath);
                const savedPct = origSize > 0 ? Math.max(0, Math.round(((origSize - outBuf.length) / origSize) * 100)) : 0;

                await sock.sendMessage(m.chat, {
                    video: outBuf,
                    caption: `\`⌜ Kompres Video Lokal ⌟\`\n> ◦ *Asli :* ${formatSize(origSize)}\n> ◦ *Hasil :* ${formatSize(outBuf.length)} (-${savedPct}%)\n> ◦ *CRF :* ${crf}`
                }, { quoted: m });
            }

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('Compress Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal mengompres media: ${err?.message || err}`);
        } finally {
            try { if (fs.existsSync(inPath)) fs.unlinkSync(inPath); } catch (_) {}
            try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch (_) {}
        }
        return true;
    }
};
