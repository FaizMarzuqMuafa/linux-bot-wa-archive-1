import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createHash, webcrypto } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const __esmFilename = fileURLToPath(import.meta.url);
const __esmDirname = path.dirname(__esmFilename);

(function attachPersistentStartupLog() {
    try {
        const dataDir = path.join(__esmDirname, 'data');
        const startupLogPath = path.join(dataDir, 'startup.log');
        fs.mkdirSync(dataDir, { recursive: true });
        fs.writeFileSync(startupLogPath, `=== Asta Boot Log (${new Date().toISOString()}) ===\n`, 'utf8');
        const ansiRe = /\x1B\[[0-9;]*[A-Za-z]/g;
        const maxBytes = 2 * 1024 * 1024;
        let writtenBytes = 0;

        for (const method of ['log', 'info', 'warn', 'error']) {
            const orig = console[method].bind(console);
            console[method] = (...args) => {
                orig(...args);
                if (writtenBytes >= maxBytes) return;
                try {
                    const text = args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ').replace(ansiRe, '');
                    const line = `[${new Date().toISOString()}] [${method.toUpperCase()}] ${text}\n`;
                    writtenBytes += Buffer.byteLength(line);
                    fs.appendFileSync(startupLogPath, line, 'utf8');
                } catch (_) {}
            };
        }
    } catch (_) {}
})();


(function loadDotEnv() {
    try {
        const envPath = path.join(__esmDirname, '.env');
        if (!fs.existsSync(envPath)) return;
        const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
        for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith('#')) continue;
            const eqIdx = line.indexOf('=');
            if (eqIdx <= 0) continue;
            const key = line.slice(0, eqIdx).trim();
            let val = line.slice(eqIdx + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.slice(1, -1);
            }
            if (key && process.env[key] === undefined) {
                process.env[key] = val;
            }
        }
    } catch (_) {}
})();

const OPTIONAL_NATIVE_MODULES = new Set([
    'sharp',
    'canvas',
    '@napi-rs/canvas',
    'ffmpeg-static',
    '@ffmpeg-installer/ffmpeg',
    'jimp',
    'link-preview-js',
    'qrcode-terminal'
]);

function isPackageInstalled(mod) {
    const parts = mod.split('/');
    const pkgPath = path.join(__esmDirname, 'node_modules', ...parts, 'package.json');
    const dirPath = path.join(__esmDirname, 'node_modules', ...parts);
    return fs.existsSync(pkgPath) || fs.existsSync(dirPath);
}

function getMissingRequiredModules() {
    let requiredModules = ['chalk', 'axios', 'pino', 'baileys'];
    try {
        const pkg = JSON.parse(fs.readFileSync(path.join(__esmDirname, 'package.json'), 'utf8'));
        if (pkg && pkg.dependencies && typeof pkg.dependencies === 'object') {
            requiredModules = [...new Set([...Object.keys(pkg.dependencies), ...requiredModules])];
        }
    } catch (_) {}

    const missing = [];
    for (const mod of requiredModules) {
        if (OPTIONAL_NATIVE_MODULES.has(mod)) continue;
        if (!isPackageInstalled(mod)) {
            missing.push(mod);
        }
    }
    return missing;
}

function runNpmInstallWithRetry(argsStr = '', maxAttempts = 3) {
    const baseFlags = '--no-audit --no-fund --fetch-retries=5 --fetch-retry-mintimeout=15000 --fetch-retry-maxtimeout=90000';
    const cmd = `npm install ${argsStr ? argsStr + ' ' : ''}${baseFlags}`.trim();
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            console.log(`[Auto-Install] Menjalankan (${attempt}/${maxAttempts}): ${cmd}`);
            execSync(cmd, { stdio: 'inherit', cwd: __esmDirname });
            return true;
        } catch (err) {
            console.error(`[Auto-Install] Percobaan ${attempt}/${maxAttempts} gagal:`, err?.message || err);
            if (attempt < maxAttempts) {
                console.log('[Auto-Install] Mencoba ulang dalam 4 detik...');
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 4000);
            }
        }
    }
    return false;
}

(function ensureDependencies() {
    try {
        const missing = getMissingRequiredModules();
        if (!missing.length) return;

        console.log(`[Startup] Ditemukan ${missing.length} modul belum terpasang: ${missing.join(', ')}`);
        console.log('[Startup] Menjalankan auto-install dependencies...');
        runNpmInstallWithRetry('', 3);

        const stillMissing = getMissingRequiredModules();
        if (stillMissing.length) {
            console.log(`[Startup] Masih kurang ${stillMissing.length} modul (${stillMissing.join(', ')}), mencoba install satuan...`);
            const targets = stillMissing.join(' ');
            runNpmInstallWithRetry(targets, 2);
        }

        const finalMissing = getMissingRequiredModules();
        if (!finalMissing.length) {
            console.log('[Startup] Semua dependencies lengkap dan siap dijalankan.');
        } else {
            console.warn('[Startup] Beberapa modul masih belum terpasang:', finalMissing.join(', '));
        }
    } catch (e) {
        console.error('[Startup] Gagal auto-install:', e.message);
    }
})();

(function ensureHybridEngines() {
    try {
        if (process.env.SKIP_PRESTART_HYBRIDS === '1') return;
        const goBin = path.join(__esmDirname, 'engines/go-media/bin', process.platform === 'win32' ? 'asta-media.exe' : 'asta-media');
        const rustPrebuiltDir = path.join(__esmDirname, 'engines/rust-core/prebuilt');
        const hasRustNode = (fs.existsSync(rustPrebuiltDir) && fs.readdirSync(rustPrebuiltDir).some((f) => f.endsWith('.node')))
            || fs.existsSync(path.join(__esmDirname, 'engines/rust-core/index.node'));
        const pyPreloaded = path.join(__esmDirname, 'engines/python-ai/models/.preloaded.json');
        const pyReqFile = path.join(__esmDirname, 'engines/python-ai/requirements.txt');
        const pyVenvMarker = path.join(__esmDirname, 'engines/python-ai/.venv/.deps-installed');
        const pyLibsMarker = path.join(__esmDirname, 'engines/python-ai/.pylibs/.deps-installed');
        let pyDepsMatch = false;
        try {
            const reqHash = createHash('sha256').update(fs.readFileSync(pyReqFile)).digest('hex');
            const mFile = fs.existsSync(pyVenvMarker) ? pyVenvMarker : (fs.existsSync(pyLibsMarker) ? pyLibsMarker : null);
            pyDepsMatch = Boolean(mFile && fs.readFileSync(mFile, 'utf8').trim() === reqHash);
        } catch (_) {}
        const setupScript = path.join(__esmDirname, 'scripts/setup-hybrids.mjs');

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

        const needsPrep = !fs.existsSync(goBin) || !hasRustNode || !fs.existsSync(pyPreloaded) || !pyDepsMatch || !allModelsReady;
        if (needsPrep && fs.existsSync(setupScript)) {
            console.log('[Startup] Menyiapkan engine hibrida & model AI permanen...');
            execSync(`"${process.execPath}" "${setupScript}"`, { stdio: 'inherit', cwd: __esmDirname });
        }
    } catch (e) {
        console.warn('[Startup] Peringatan setup hibrida:', e?.message || e);
    }
})();



process.env.FORCE_COLOR = '3';
process.setMaxListeners(0);
EventEmitter.defaultMaxListeners = 100;

(function silenceLibsignalNoise() {
    const noisyRe = /^(Closing (?:open |stale open )?session|Removing old closed session|Session already (?:closed|open)|Migrating session|Decrypted message with closed session|Opening session)/i;
    const isNoisy = (args) => {
        if (!args || args.length === 0) return false;
        const first = typeof args[0] === 'string' ? args[0].trim() : '';
        if (first && noisyRe.test(first)) return true;
        if (args.length >= 2 && args[1] && typeof args[1] === 'object' && args[1].constructor?.name === 'SessionEntry') {
            return true;
        }
        return false;
    };
    for (const method of ['log', 'info', 'warn']) {
        const orig = console[method].bind(console);
        console[method] = (...args) => {
            if (isNoisy(args)) return;
            return orig(...args);
        };
    }
})();

const _autoHealHistory = new Map();
function tryAutoInstallMissingModule(err) {
    try {
        if (!err || (err.code !== 'ERR_MODULE_NOT_FOUND' && err.code !== 'MODULE_NOT_FOUND')) return false;
        const msg = String(err.message || '');
        const match = msg.match(/Cannot find (?:package|module) ['"]([^'"]+)['"]/i);
        if (!match) return false;
        const rawMod = match[1];
        if (rawMod.startsWith('.') || rawMod.startsWith('/')) return false;
        const pkgName = rawMod.startsWith('@')
            ? rawMod.split('/').slice(0, 2).join('/')
            : rawMod.split('/')[0];
        if (!pkgName || OPTIONAL_NATIVE_MODULES.has(pkgName)) {
            console.warn(`[Auto-Heal] Modul opsional '${pkgName}' tidak tersedia di perangkat ini (dilewati otomatis).`);
            return false;
        }
        const now = Date.now();
        const prev = _autoHealHistory.get(pkgName) || { count: 0, ts: 0 };
        if (now - prev.ts < 120000 && prev.count >= 2) {
            console.error(`[Auto-Heal] Batas percobaan install '${pkgName}' tercapai, lewati agar tidak loop.`);
            return false;
        }
        _autoHealHistory.set(pkgName, { count: (now - prev.ts < 120000 ? prev.count : 0) + 1, ts: now });
        console.log(`[Auto-Heal] Modul '${pkgName}' belum terpasang — menginstal otomatis...`);
        const ok = runNpmInstallWithRetry(pkgName, 2);
        if (ok) {
            console.log(`[Auto-Heal] Modul '${pkgName}' berhasil diinstal! Merestart bot...`);
            setTimeout(() => process.exit(1), 1500);
            return true;
        }
    } catch (_) {}
    return false;
}

process.on('uncaughtException', (err) => {
    console.error('[Uncaught Exception]', err?.message || err);
    tryAutoInstallMissingModule(err);
});

process.on('unhandledRejection', (err) => {
    console.error('[Unhandled Rejection]', err?.message || err);
    tryAutoInstallMissingModule(err);
});

const { baileys, makeWASocket } = await import('./src/core/baileys.js');
if (typeof makeWASocket !== 'function') {
    throw new TypeError('The installed baileys adapter does not expose makeWASocket.');
}
globalThis.__ASTA_BAILEYS__ = baileys;

await import('./settings.js');
const { default: chalk } = await import('chalk');
const { startBot } = await import('./src/core/bot.js');
const { globalSupervisor } = await import('./src/core/sidecar-supervisor.js');
globalSupervisor.registerShutdownHooks();

if (process.env.PORT && !global._healthServerStarted) {
    try {
        const port = parseInt(process.env.PORT, 10) || 3000;
        const srv = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                status: 'ok',
                bot: global.botname || 'ASTA',
                version: global.versi || '1.0.0',
                connected: Boolean(global.socket?.user?.id),
                uptime: Math.floor(process.uptime())
            }));
        });
        srv.listen(port, '0.0.0.0', () => {
            console.log(chalk.cyan(`[Health] HTTP server aktif di port ${port} (Railway/Cloud ready)`));
        });
        srv.on('error', () => {});
        global._healthServerStarted = true;
    } catch (_) {}
}

function boot() {
    startBot().catch((err) => {
        console.error(chalk.red('[Boot] Gagal memulai bot:'), err);
        setTimeout(boot, 10000);
    });
}

boot();
