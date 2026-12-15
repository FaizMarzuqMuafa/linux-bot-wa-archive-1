import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { globalSupervisor, requestJsonOverTransport } from '../core/sidecar-supervisor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const require = createRequire(import.meta.url);
const aiDir = path.join(rootDir, 'engines/python-ai');
const modelsDir = path.join(aiDir, 'models');
const pylibsDir = path.join(aiDir, '.pylibs');
const appPath = path.join(aiDir, 'app.py');
const venvPython = process.platform === 'win32'
    ? path.join(aiDir, '.venv/Scripts/python.exe')
    : path.join(aiDir, '.venv/bin/python3');

const AI_HOST = process.env.PY_AI_HOST || '127.0.0.1';
const AI_PORT = Number(process.env.PY_AI_PORT || 18742);
const AI_URL = `http://${AI_HOST}:${AI_PORT}`;
const IDLE_SLEEP_MS = Number(process.env.PY_AI_IDLE_MS || 5 * 60 * 1000);

let _registered = false;

function resolvePythonExecutable() {
    if (fs.existsSync(venvPython)) return venvPython;
    return process.env.PYTHON_BIN || 'python3';
}

function resolveFfmpegBin() {
    if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
        return process.env.FFMPEG_PATH;
    }
    try {
        const staticBin = require('ffmpeg-static');
        if (staticBin && fs.existsSync(staticBin)) return staticBin;
    } catch (_) {}
    return 'ffmpeg';
}

function ensureRegistered() {
    if (_registered) return globalSupervisor.get('python-ai');
    _registered = true;
    const useVenv = fs.existsSync(venvPython);
    const pythonPathEnv = !useVenv && fs.existsSync(pylibsDir)
        ? (process.env.PYTHONPATH ? `${pylibsDir}${path.delimiter}${process.env.PYTHONPATH}` : pylibsDir)
        : process.env.PYTHONPATH;

    return globalSupervisor.register('python-ai', {
        command: resolvePythonExecutable(),
        args: ['-m', 'uvicorn', 'app:app', '--host', AI_HOST, '--port', String(AI_PORT), '--log-level', 'warning'],
        cwd: aiDir,
        env: {
            PYTHONDONTWRITEBYTECODE: '1',
            PYTHONUNBUFFERED: '1',
            OMP_NUM_THREADS: process.env.PY_AI_THREADS || '2',
            FFMPEG_BIN: resolveFfmpegBin(),
            U2NET_HOME: path.join(modelsDir, 'u2net'),
            HF_HOME: path.join(modelsDir, 'hf'),
            HF_HUB_CACHE: path.join(modelsDir, 'hf/hub'),
            WHISPER_MODEL_DIR: path.join(modelsDir, 'whisper'),
            XDG_CACHE_HOME: path.join(modelsDir, 'xdg'),
            ...(pythonPathEnv ? { PYTHONPATH: pythonPathEnv } : {})
        },
        httpUrl: AI_URL,
        healthPath: '/health',
        idleTimeoutMs: IDLE_SLEEP_MS,
        autoRestart: false,
        startupTimeoutMs: 25000
    });
}

async function ensurePythonAiReady() {
    if (!fs.existsSync(appPath)) return false;
    const svc = ensureRegistered();
    if (svc.isReady()) {
        svc.touch();
        return true;
    }
    return svc.start();
}

async function callPythonAi(endpoint, payload, timeoutMs = 60000) {
    const ready = await ensurePythonAiReady();
    if (!ready) {
        throw new Error('Python AI Worker belum siap atau dependensi Python AI (.venv/.pylibs) belum terpasang.');
    }
    const svc = ensureRegistered();
    svc.touch();
    return requestJsonOverTransport({
        httpUrl: AI_URL,
        path: endpoint,
        method: 'POST',
        body: payload,
        timeoutMs
    });
}

async function removeBackground(imageBuffer) {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
        throw new Error('Buffer gambar tidak boleh kosong.');
    }
    const res = await callPythonAi('/vision/rembg', {
        imageBase64: imageBuffer.toString('base64')
    }, 90000);
    if (!res?.imageBase64) throw new Error('Python AI gagal menghapus latar gambar.');
    return Buffer.from(res.imageBase64, 'base64');
}

async function portraitBlur(imageBuffer, blurRadius = 18) {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
        throw new Error('Buffer gambar tidak boleh kosong.');
    }
    const res = await callPythonAi('/vision/portrait', {
        imageBase64: imageBuffer.toString('base64'),
        blurRadius
    }, 90000);
    if (!res?.imageBase64) throw new Error('Python AI gagal membuat efek portrait.');
    return Buffer.from(res.imageBase64, 'base64');
}

async function applySketchEffect(imageBuffer, style = 'sketch') {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
        throw new Error('Buffer gambar tidak boleh kosong.');
    }
    const res = await callPythonAi('/vision/sketch', {
        imageBase64: imageBuffer.toString('base64'),
        style
    }, 60000);
    if (!res?.imageBase64) throw new Error('Python AI gagal menerapkan efek gambar.');
    return Buffer.from(res.imageBase64, 'base64');
}

async function upscaleImageLocalWithMeta(imageBuffer, scale = 2) {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
        throw new Error('Buffer gambar tidak boleh kosong.');
    }
    const res = await callPythonAi('/vision/upscale', {
        imageBase64: imageBuffer.toString('base64'),
        scale
    }, 120000);
    if (!res?.imageBase64) throw new Error('Python AI gagal meningkatkan resolusi gambar.');
    return {
        buffer: Buffer.from(res.imageBase64, 'base64'),
        engine: res.engine || 'Python AI Lokal',
        scale: Number(res.scale || scale)
    };
}

async function upscaleImageLocal(imageBuffer, scale = 2) {
    const out = await upscaleImageLocalWithMeta(imageBuffer, scale);
    return out.buffer;
}

async function compressImageLocal(imageBuffer, quality = 65) {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
        throw new Error('Buffer gambar tidak boleh kosong.');
    }
    const res = await callPythonAi('/vision/compress', {
        imageBase64: imageBuffer.toString('base64'),
        quality
    }, 60000);
    if (!res?.imageBase64) throw new Error('Python AI gagal mengompres gambar.');
    return Buffer.from(res.imageBase64, 'base64');
}

async function imageToPdfLocal(imageBuffer) {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
        throw new Error('Buffer gambar tidak boleh kosong.');
    }
    const res = await callPythonAi('/vision/img2pdf', {
        imageBase64: imageBuffer.toString('base64')
    }, 60000);
    if (!res?.pdfBase64) throw new Error('Python AI gagal mengonversi gambar ke PDF.');
    return Buffer.from(res.pdfBase64, 'base64');
}

async function generateQrLocal(text) {
    if (!text || !String(text).trim()) {
        throw new Error('Teks QR tidak boleh kosong.');
    }
    const res = await callPythonAi('/vision/qr', {
        text: String(text).trim()
    }, 30000);
    if (!res?.imageBase64) throw new Error('Python AI gagal membuat QR Code.');
    return Buffer.from(res.imageBase64, 'base64');
}

async function decodeImageRgba(imageBuffer) {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
        throw new Error('Buffer gambar tidak boleh kosong.');
    }
    const res = await callPythonAi('/vision/rgba', {
        imageBase64: imageBuffer.toString('base64')
    }, 30000);
    if (!res?.rgbaBase64 || !res?.width || !res?.height) {
        throw new Error('Python AI gagal membaca piksel gambar.');
    }
    return {
        width: Number(res.width),
        height: Number(res.height),
        rgba: Buffer.from(res.rgbaBase64, 'base64')
    };
}

async function extractTextOcr(imageBuffer, lang = 'ind+eng') {
    if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
        throw new Error('Buffer gambar tidak boleh kosong.');
    }
    const res = await callPythonAi('/vision/ocr', {
        imageBase64: imageBuffer.toString('base64'),
        lang
    }, 60000);
    return String(res?.text || '').trim();
}

async function transcribeVoiceNote(audioBuffer, language = 'id') {
    if (!Buffer.isBuffer(audioBuffer) || audioBuffer.length === 0) {
        throw new Error('Buffer audio tidak boleh kosong.');
    }
    const res = await callPythonAi('/audio/stt', {
        audioBase64: audioBuffer.toString('base64'),
        language
    }, 120000);
    return String(res?.text || '').trim();
}

async function synthesizeSpeechLocal(text, voice = 'id-ID-GadisNeural') {
    if (!text || !String(text).trim()) {
        throw new Error('Teks TTS tidak boleh kosong.');
    }
    const res = await callPythonAi('/audio/tts', {
        text: String(text).trim(),
        voice
    }, 60000);
    if (!res?.mp3Base64) throw new Error('Python AI gagal membuat audio TTS.');
    return Buffer.from(res.mp3Base64, 'base64');
}

function getAiBridgeStatus() {
    const svc = globalSupervisor.get('python-ai');
    return {
        appPresent: fs.existsSync(appPath),
        venvPresent: fs.existsSync(venvPython),
        pylibsPresent: fs.existsSync(path.join(pylibsDir, '.deps-installed')),
        modelsPreloaded: fs.existsSync(path.join(modelsDir, '.preloaded.json')),
        modelsDir,
        httpUrl: AI_URL,
        idleSleepMs: IDLE_SLEEP_MS,
        service: svc ? svc.getInfo() : { name: 'python-ai', status: fs.existsSync(appPath) ? 'sleeping' : 'missing' }
    };
}

export {
    ensurePythonAiReady,
    removeBackground,
    portraitBlur,
    applySketchEffect,
    upscaleImageLocal,
    upscaleImageLocalWithMeta,
    compressImageLocal,
    imageToPdfLocal,
    generateQrLocal,
    decodeImageRgba,
    extractTextOcr,
    transcribeVoiceNote,
    synthesizeSpeechLocal,
    getAiBridgeStatus
};

export default {
    ensurePythonAiReady,
    removeBackground,
    portraitBlur,
    applySketchEffect,
    upscaleImageLocal,
    upscaleImageLocalWithMeta,
    compressImageLocal,
    imageToPdfLocal,
    generateQrLocal,
    decodeImageRgba,
    extractTextOcr,
    transcribeVoiceNote,
    synthesizeSpeechLocal,
    getAiBridgeStatus
};
