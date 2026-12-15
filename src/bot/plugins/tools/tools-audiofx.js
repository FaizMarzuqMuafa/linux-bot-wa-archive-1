import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

function getFfmpegBin() {
    try {
        const bin = require('ffmpeg-static');
        if (bin && fs.existsSync(bin)) return bin;
    } catch (_) {}
    return 'ffmpeg';
}

const EFFECTS = {
    bass: {
        aliases: ['bass', 'efekbass', 'bsfx'],
        label: 'Bass Boost',
        filter: 'bass=g=12:f=110:w=0.6'
    },
    nightcore: {
        aliases: ['nightcore', 'efeknightcore', 'ncfx'],
        label: 'Nightcore',
        filter: 'asetrate=44100*1.25,aresample=44100,atempo=1.0'
    },
    slowed: {
        aliases: ['slowed', 'efekslowed', 'slfx'],
        label: 'Slowed + Reverb',
        filter: 'asetrate=44100*0.82,aresample=44100,aecho=0.8:0.88:60:0.4'
    },
    '8d': {
        aliases: ['8d', 'efek8d', '8dfx'],
        label: '8D Audio',
        filter: 'apulsator=hz=0.125'
    },
    robot: {
        aliases: ['robot', 'efekrobot', 'rbfx'],
        label: 'Robot Voice',
        filter: "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75"
    },
    chipmunk: {
        aliases: ['chipmunk', 'efekchipmunk', 'cmfx'],
        label: 'Chipmunk',
        filter: 'asetrate=44100*1.45,aresample=44100'
    }
};

function resolveEffect(cmd) {
    const clean = String(cmd || '').toLowerCase();
    for (const [key, cfg] of Object.entries(EFFECTS)) {
        if (cfg.aliases.includes(clean)) return { key, ...cfg };
    }
    return { key: 'bass', ...EFFECTS.bass };
}

export default {
    name: 'audiofx',
    category: 'tools',
    commands: [
        'bass', 'efekbass', 'bsfx',
        'nightcore', 'efeknightcore', 'ncfx',
        'slowed', 'efekslowed', 'slfx',
        '8d', 'efek8d', '8dfx',
        'robot', 'efekrobot', 'rbfx',
        'chipmunk', 'efekchipmunk', 'cmfx'
    ],

    async execute(ctx) {
        const { sock, m, quoted, qmsg, mime, command, Reply } = ctx;
        const targetType = (quoted && quoted.type) || (m.quoted && m.quoted.type) || m.type || '';
        const isAudio = /audio/i.test(mime) || /audio/i.test(targetType);
        const isVideo = /video/i.test(mime) || /video/i.test(targetType);

        if (!isAudio && !isVideo) {
            return Reply(`\`⌜ Audio FX Lokal (FFmpeg) ⌟\`\n> ◦ *Format :* reply audio/VN/video dengan *${command}*\n> ◦ *Efek :* bass, nightcore, slowed, 8d, robot, chipmunk`);
        }

        const effect = resolveEffect(command);
        await sock.sendMessage(m.chat, { react: { text: '🥶', key: m.key } }).catch(() => {});
        Reply(global.mess.wait);

        const tmpDir = path.join(process.cwd(), 'tmp');
        fs.mkdirSync(tmpDir, { recursive: true });
        const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const inPath = path.join(tmpDir, `afx_in_${stamp}.${isVideo ? 'mp4' : 'ogg'}`);
        const outPath = path.join(tmpDir, `afx_out_${stamp}.mp3`);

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

            fs.writeFileSync(inPath, buffer);
            const ffmpegBin = getFfmpegBin();
            await execFileAsync(ffmpegBin, [
                '-y',
                '-i', inPath,
                '-vn',
                '-af', effect.filter,
                '-c:a', 'libmp3lame',
                '-b:a', '192k',
                outPath
            ], { timeout: 120000, maxBuffer: 16 * 1024 * 1024 });

            if (!fs.existsSync(outPath)) throw new Error('FFmpeg gagal menghasilkan audio output.');
            const outBuffer = fs.readFileSync(outPath);

            await sock.sendMessage(m.chat, {
                audio: outBuffer,
                mimetype: 'audio/mpeg',
                ptt: false
            }, { quoted: m });

            await sock.sendMessage(m.chat, { react: { text: '✅', key: m.key } }).catch(() => {});
        } catch (err) {
            console.error('AudioFX Error:', err?.message || err);
            await sock.sendMessage(m.chat, { react: { text: '❌', key: m.key } }).catch(() => {});
            return Reply(`❌ Gagal memproses efek ${effect.label}: ${err?.message || err}`);
        } finally {
            try { if (fs.existsSync(inPath)) fs.unlinkSync(inPath); } catch (_) {}
            try { if (fs.existsSync(outPath)) fs.unlinkSync(outPath); } catch (_) {}
        }
        return true;
    }
};
