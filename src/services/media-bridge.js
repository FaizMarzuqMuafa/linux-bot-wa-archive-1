import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { globalSupervisor, requestJsonOverTransport } from '../core/sidecar-supervisor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const binaryName = process.platform === 'win32' ? 'asta-media.exe' : 'asta-media';
const binaryPath = path.join(rootDir, 'engines/go-media/bin', binaryName);
const socketPath = process.platform === 'win32'
    ? null
    : path.join(rootDir, 'engines/go-media', 'media.sock');
const httpUrl = process.env.GO_MEDIA_URL || 'http://127.0.0.1:18741';

let _registered = false;

function ensureRegistered() {
    if (_registered) return globalSupervisor.get('go-media');
    _registered = true;
    return globalSupervisor.register('go-media', {
        command: binaryPath,
        args: socketPath ? ['--socket', socketPath] : ['--addr', '127.0.0.1:18741'],
        cwd: path.join(rootDir, 'engines/go-media'),
        env: {
            GOMEMLIMIT: process.env.GO_MEDIA_MEMLIMIT || '256MiB'
        },
        socketPath,
        httpUrl: socketPath ? null : httpUrl,
        healthPath: '/health',
        autoRestart: true,
        maxRestarts: 4
    });
}

async function isGoMediaAvailable() {
    if (!fs.existsSync(binaryPath)) return false;
    const svc = ensureRegistered();
    if (svc.isReady()) return true;
    return svc.start();
}

async function callGoMedia(endpoint, payload, timeoutMs = 45000) {
    const ok = await isGoMediaAvailable();
    if (!ok) return null;
    const svc = ensureRegistered();
    svc.touch();
    return requestJsonOverTransport({
        socketPath,
        httpUrl: socketPath ? null : httpUrl,
        path: endpoint,
        method: 'POST',
        body: payload,
        timeoutMs
    });
}

async function convertToStickerWebp(buffer, { packname = 'ASTA', author = 'Alfredo Philia', animated = false } = {}) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new Error('Buffer media tidak boleh kosong.');
    }
    const res = await callGoMedia('/sticker/webp', {
        dataBase64: buffer.toString('base64'),
        packname,
        author,
        animated: Boolean(animated)
    });
    if (res && res.webpBase64) {
        let outBuf = Buffer.from(res.webpBase64, 'base64');
        const hasVp8x = outBuf.length >= 20
            && outBuf.subarray(0, 4).toString('ascii') === 'RIFF'
            && outBuf.subarray(8, 12).toString('ascii') === 'WEBP'
            && outBuf.subarray(12, 16).toString('ascii') === 'VP8X';
        if (!hasVp8x) {
            try {
                const exifMod = await import('../utils/exif.js');
                const normalized = exifMod.injectWebpExifBuffer(outBuf, exifMod.createStickerExifBuffer({ packname, author }));
                if (Buffer.isBuffer(normalized) && normalized.length > 20) {
                    outBuf = normalized;
                }
            } catch (_) {}
        }
        return {
            buffer: outBuf,
            engine: 'go-media'
        };
    }
    return { buffer: null, engine: 'fallback-needed' };
}

async function convertVideoToMp3(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new Error('Buffer video tidak boleh kosong.');
    }
    const res = await callGoMedia('/audio/mp3', {
        dataBase64: buffer.toString('base64')
    }, 60000);
    if (res && res.mp3Base64) {
        return {
            buffer: Buffer.from(res.mp3Base64, 'base64'),
            engine: 'go-media'
        };
    }
    return { buffer: null, engine: 'fallback-needed' };
}

async function convertToOpusVnViaGo(buffer, ext = 'mp3') {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw new Error('Buffer audio tidak boleh kosong.');
    }
    const res = await callGoMedia('/audio/vn', {
        dataBase64: buffer.toString('base64'),
        ext: String(ext || 'mp3')
    }, 60000);
    if (res && res.oggBase64) {
        return {
            buffer: Buffer.from(res.oggBase64, 'base64'),
            seconds: Number(res.seconds || 0),
            waveform: res.waveformBase64 ? Buffer.from(res.waveformBase64, 'base64') : undefined,
            ptt: true,
            mimetype: 'audio/ogg; codecs=opus',
            engine: 'go-media'
        };
    }
    return null;
}

function getMediaBridgeStatus() {
    const svc = globalSupervisor.get('go-media');
    return {
        binaryPresent: fs.existsSync(binaryPath),
        binaryPath,
        transport: socketPath ? `unix:${socketPath}` : httpUrl,
        service: svc ? svc.getInfo() : { name: 'go-media', status: fs.existsSync(binaryPath) ? 'standby' : 'not-built' }
    };
}

export {
    ensureRegistered,
    isGoMediaAvailable,
    convertToStickerWebp,
    convertVideoToMp3,
    convertToOpusVnViaGo,
    getMediaBridgeStatus
};

export default {
    isGoMediaAvailable,
    convertToStickerWebp,
    convertVideoToMp3,
    convertToOpusVnViaGo,
    getMediaBridgeStatus
};
