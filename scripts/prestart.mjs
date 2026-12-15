#!/usr/bin/env node
import { applyBaileysAndroidPatch } from './patch-baileys.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const dependencies = Object.keys(packageJson.dependencies || {});
const missing = dependencies.filter((name) => {
    const parts = name.split('/');
    const packagePath = path.join(root, 'node_modules', ...parts, 'package.json');
    return !fs.existsSync(packagePath);
});

if (missing.length > 0) {
    console.log('[Prestart] Dependencies missing:', missing.join(', '));
    console.log('[Prestart] Running npm install before startup...');
    const result = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--fetch-retries=5'], {
        cwd: root,
        stdio: 'inherit',
        shell: process.platform === 'win32'
    });

    if (result.error) {
        console.error('[Prestart] npm install failed:', result.error.message);
        process.exit(1);
    }
    if ((result.status ?? 1) !== 0) {
        process.exit(result.status ?? 1);
    }
}

// Persiapan otomatis engine hibrida & model AI permanen pada start pertama
if (process.env.SKIP_PRESTART_HYBRIDS !== '1') {
    const goBin = path.join(root, 'engines/go-media/bin', process.platform === 'win32' ? 'asta-media.exe' : 'asta-media');
    const rustPrebuiltDir = path.join(root, 'engines/rust-core/prebuilt');
    const hasRustNode = (fs.existsSync(rustPrebuiltDir) && fs.readdirSync(rustPrebuiltDir).some((f) => f.endsWith('.node')))
        || fs.existsSync(path.join(root, 'engines/rust-core/index.node'));
    const pyPreloaded = path.join(root, 'engines/python-ai/models/.preloaded.json');
    const pyReqFile = path.join(root, 'engines/python-ai/requirements.txt');
    const pyVenvMarker = path.join(root, 'engines/python-ai/.venv/.deps-installed');
    const pyLibsMarker = path.join(root, 'engines/python-ai/.pylibs/.deps-installed');
    let pyDepsMatch = false;
    try {
        const reqHash = createHash('sha256').update(fs.readFileSync(pyReqFile)).digest('hex');
        const mFile = fs.existsSync(pyVenvMarker) ? pyVenvMarker : (fs.existsSync(pyLibsMarker) ? pyLibsMarker : null);
        pyDepsMatch = Boolean(mFile && fs.readFileSync(mFile, 'utf8').trim() === reqHash);
    } catch (_) {}

    const targetRembg = process.env.REMBG_MODEL || 'isnet-general-use';
    const targetWhisper = process.env.WHISPER_MODEL || 'deepdml/faster-whisper-large-v3-turbo-ct2';
    let allModelsReady = false;
    if (fs.existsSync(pyPreloaded)) {
        try {
            const pJson = JSON.parse(fs.readFileSync(pyPreloaded, 'utf8'));
            const m = pJson?.models || {};
            const rembgOk = m.rembg?.status === 'ready' && m.rembg?.model === targetRembg;
            const whisperOk = m.whisper?.status === 'ready' && m.whisper?.model === targetWhisper;
            const upscalerOk = m.upscaler?.status === 'ready' && m.upscaler?.path && fs.existsSync(m.upscaler.path);
            const ocrOk = m.ocr?.status === 'ready';
            allModelsReady = Boolean(rembgOk && whisperOk && upscalerOk && ocrOk);
        } catch (_) {}
    }

    const needsHybridPrep = !fs.existsSync(goBin) || !hasRustNode || !fs.existsSync(pyPreloaded) || !pyDepsMatch || !allModelsReady;
    const setupScript = path.join(root, 'scripts/setup-hybrids.mjs');

    if (needsHybridPrep && fs.existsSync(setupScript)) {
        console.log('[Prestart] Menyiapkan engine hibrida & model AI permanen untuk start pertama...');
        spawnSync(process.execPath, [setupScript], {
            cwd: root,
            stdio: 'inherit'
        });
    }
}

try { applyBaileysAndroidPatch(); } catch {}
process.exit(0);
