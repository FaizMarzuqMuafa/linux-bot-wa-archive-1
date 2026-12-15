#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const forceRebuild = process.env.FORCE_HYBRID_REBUILD === '1';

const dataDir = path.join(rootDir, 'data');
const logFile = path.join(dataDir, 'hybrid-setup.log');
const toolchainsDir = path.join(rootDir, 'engines/.toolchains');

try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(toolchainsDir, { recursive: true });
    fs.writeFileSync(logFile, `=== Asta Hybrid Setup (${new Date().toISOString()}) ===\n`, 'utf8');
} catch (_) {}

function logLine(msg, isErr = false) {
    const line = String(msg).endsWith('\n') ? String(msg) : `${msg}\n`;
    if (isErr) process.stderr.write(line);
    else process.stdout.write(line);
    try { fs.appendFileSync(logFile, line, 'utf8'); } catch (_) {}
}

function hasBinary(cmd, args = ['--version'], extraEnv = {}) {
    const res = spawnSync(cmd, args, {
        stdio: 'ignore',
        env: { ...process.env, ...extraEnv },
        shell: process.platform === 'win32'
    });
    return !res.error && res.status === 0;
}

function run(cmd, args, cwd, extraEnv = {}) {
    logLine(`[HybridSetup] Running: ${cmd} ${args.join(' ')} (cwd=${path.relative(rootDir, cwd) || '.'})`);
    const res = spawnSync(cmd, args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, ...extraEnv },
        shell: process.platform === 'win32'
    });
    if (res.stdout) {
        process.stdout.write(res.stdout);
        try { fs.appendFileSync(logFile, res.stdout, 'utf8'); } catch (_) {}
    }
    if (res.stderr) {
        process.stderr.write(res.stderr);
        try { fs.appendFileSync(logFile, res.stderr, 'utf8'); } catch (_) {}
    }
    if (res.error) {
        logLine(`[HybridSetup] Error spawning ${cmd}: ${res.error.message}`, true);
    }
    return !res.error && res.status === 0;
}

async function downloadFile(url, destPath) {
    logLine(`[HybridSetup] Mengunduh ${url} -> ${path.relative(rootDir, destPath)}`);
    const res = await fetch(url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status} saat mengunduh ${url}`);
    const buf = Buffer.from(await res.arrayBuffer());
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, buf);
    return destPath;
}

async function ensureGoToolchain() {
    if (hasBinary('go', ['version'])) return { goBinCmd: 'go', env: {} };

    const goRoot = path.join(toolchainsDir, 'go');
    const localGo = path.join(goRoot, 'bin', process.platform === 'win32' ? 'go.exe' : 'go');
    const goEnv = {
        GOROOT: goRoot,
        GOPATH: path.join(toolchainsDir, 'gopath'),
        GOCACHE: path.join(toolchainsDir, 'gocache'),
        GOTMPDIR: path.join(toolchainsDir, 'gotmp'),
        PATH: `${path.join(goRoot, 'bin')}${path.delimiter}${process.env.PATH || ''}`
    };
    fs.mkdirSync(goEnv.GOPATH, { recursive: true });
    fs.mkdirSync(goEnv.GOCACHE, { recursive: true });
    fs.mkdirSync(goEnv.GOTMPDIR, { recursive: true });

    if (fs.existsSync(localGo) && hasBinary(localGo, ['version'], goEnv)) {
        return { goBinCmd: localGo, env: goEnv };
    }

    if (process.platform !== 'linux') {
        logLine('[HybridSetup] Auto-download Go permanen hanya mendukung Linux container; pasang Go manual di OS non-Linux.');
        return null;
    }

    const goArch = process.arch === 'arm64' ? 'arm64' : (process.arch === 'x64' ? 'amd64' : null);
    if (!goArch) {
        logLine(`[HybridSetup] Arsitektur ${process.arch} tidak didukung auto-download Go.`);
        return null;
    }

    const goVersion = process.env.GO_TOOLCHAIN_VERSION || '1.23.4';
    const tarName = `go${goVersion}.linux-${goArch}.tar.gz`;
    const tarPath = path.join(toolchainsDir, tarName);
    try {
        await downloadFile(`https://go.dev/dl/${tarName}`, tarPath);
        if (fs.existsSync(goRoot)) fs.rmSync(goRoot, { recursive: true, force: true });
        const ok = run('tar', ['-C', toolchainsDir, '-xzf', tarPath], toolchainsDir);
        try { fs.unlinkSync(tarPath); } catch (_) {}
        if (ok && fs.existsSync(localGo)) {
            logLine(`[HybridSetup] Go toolchain terpasang permanen di ${path.relative(rootDir, goRoot)}`);
            return { goBinCmd: localGo, env: goEnv };
        }
    } catch (err) {
        logLine(`[HybridSetup] Gagal memasang Go toolchain permanen: ${err.message}`, true);
        try { if (fs.existsSync(tarPath)) fs.unlinkSync(tarPath); } catch (_) {}
    }
    return null;
}

async function ensureRustToolchain() {
    if (hasBinary('cargo', ['--version'])) return { cargoCmd: 'cargo', env: {} };

    const rustBase = path.join(toolchainsDir, 'rust');
    const rustupHome = path.join(rustBase, 'rustup');
    const cargoHome = path.join(rustBase, 'cargo');
    const localCargo = path.join(cargoHome, 'bin', process.platform === 'win32' ? 'cargo.exe' : 'cargo');
    const rustTmp = path.join(toolchainsDir, 'rusttmp');
    fs.mkdirSync(rustTmp, { recursive: true });
    const rustEnv = {
        RUSTUP_HOME: rustupHome,
        CARGO_HOME: cargoHome,
        TMPDIR: rustTmp,
        TEMP: rustTmp,
        TMP: rustTmp,
        PATH: `${path.join(cargoHome, 'bin')}${path.delimiter}${process.env.PATH || ''}`
    };

    if (fs.existsSync(localCargo) && hasBinary(localCargo, ['--version'], rustEnv)) {
        return { cargoCmd: localCargo, env: rustEnv };
    }

    if (process.platform === 'win32') {
        logLine('[HybridSetup] Auto-download Rust permanen ditujukan untuk Linux/macOS container.');
        return null;
    }

    const rustupInit = path.join(rustBase, 'rustup-init.sh');
    try {
        fs.mkdirSync(rustupHome, { recursive: true });
        fs.mkdirSync(cargoHome, { recursive: true });
        await downloadFile('https://sh.rustup.rs', rustupInit);
        fs.chmodSync(rustupInit, 0o755);
        const ok = run('sh', [rustupInit, '-y', '--no-modify-path', '--profile', 'minimal', '--default-toolchain', 'stable'], rustBase, rustEnv);
        try { fs.unlinkSync(rustupInit); } catch (_) {}
        if (ok && fs.existsSync(localCargo)) {
            logLine(`[HybridSetup] Rust/Cargo toolchain terpasang permanen di ${path.relative(rootDir, rustBase)}`);
            return { cargoCmd: localCargo, env: rustEnv };
        }
    } catch (err) {
        logLine(`[HybridSetup] Gagal memasang Rust toolchain permanen: ${err.message}`, true);
        try { if (fs.existsSync(rustupInit)) fs.unlinkSync(rustupInit); } catch (_) {}
    }
    return null;
}

async function ensurePipForPython(pyExec, cwd, extraEnv = {}) {
    if (hasBinary(pyExec, ['-m', 'pip', '--version'], extraEnv)) return true;
    logLine(`[HybridSetup] pip belum ada di ${pyExec}, mencoba ensurepip...`);
    if (run(pyExec, ['-m', 'ensurepip', '--upgrade'], cwd, extraEnv) && hasBinary(pyExec, ['-m', 'pip', '--version'], extraEnv)) {
        return true;
    }
    const getPipPath = path.join(cwd, '.get-pip.py');
    try {
        await downloadFile('https://bootstrap.pypa.io/get-pip.py', getPipPath);
        const ok = run(pyExec, [getPipPath, '--no-cache-dir'], cwd, extraEnv);
        try { fs.unlinkSync(getPipPath); } catch (_) {}
        return ok && hasBinary(pyExec, ['-m', 'pip', '--version'], extraEnv);
    } catch (err) {
        logLine(`[HybridSetup] Gagal mengunduh/menjalankan get-pip.py: ${err.message}`, true);
        try { if (fs.existsSync(getPipPath)) fs.unlinkSync(getPipPath); } catch (_) {}
        return false;
    }
}

// 1. Go Media Foundry (Plan A)
const goDir = path.join(rootDir, 'engines/go-media');
const goBinDir = path.join(goDir, 'bin');
const goBin = path.join(goBinDir, process.platform === 'win32' ? 'asta-media.exe' : 'asta-media');
if (fs.existsSync(path.join(goDir, 'main.go')) && process.env.SKIP_HYBRID_GO !== '1') {
    if (fs.existsSync(goBin) && !forceRebuild) {
        logLine('[HybridSetup] Go Media Foundry: READY (biner permanen sudah tersedia)');
    } else {
        const goTool = await ensureGoToolchain();
        if (goTool) {
            fs.mkdirSync(goBinDir, { recursive: true });
            const ok = run(goTool.goBinCmd, ['build', '-ldflags=-s -w', '-o', goBin, '.'], goDir, goTool.env);
            logLine(ok ? '[HybridSetup] Go Media Foundry: READY' : '[HybridSetup] Go Media Foundry: BUILD FAILED (fallback JS tetap aktif)');
        } else {
            logLine('[HybridSetup] Go toolchain tidak tersedia (fallback JS/ffmpeg tetap aktif).');
        }
    }
}

// 2. Rust N-API Core (Plan E)
const rustDir = path.join(rootDir, 'engines/rust-core');
const rustPrebuiltDir = path.join(rustDir, 'prebuilt');
const hasRustNode = (fs.existsSync(rustPrebuiltDir) && fs.readdirSync(rustPrebuiltDir).some((f) => f.endsWith('.node')))
    || fs.existsSync(path.join(rustDir, 'index.node'));

if (fs.existsSync(path.join(rustDir, 'Cargo.toml')) && process.env.SKIP_HYBRID_RUST !== '1') {
    if (hasRustNode && !forceRebuild) {
        logLine('[HybridSetup] Rust N-API Core: READY (addon permanen sudah tersedia)');
    } else {
        const rustTool = await ensureRustToolchain();
        if (rustTool) {
            if (!fs.existsSync(path.join(rustDir, 'node_modules'))) {
                run('npm', ['install', '--no-audit', '--no-fund'], rustDir, rustTool.env);
            }
            const ok = run('npm', ['run', 'build'], rustDir, rustTool.env);
            logLine(ok ? '[HybridSetup] Rust N-API Core: READY' : '[HybridSetup] Rust N-API Core: BUILD FAILED (fallback JS tetap aktif)');
        } else {
            logLine('[HybridSetup] Rust/Cargo toolchain tidak tersedia (fallback JS tetap aktif).');
        }
    }
}

// 3. Python AI Worker (Plan F) + Permanent Model Preload
const pyDir = path.join(rootDir, 'engines/python-ai');
const modelsDir = path.join(pyDir, 'models');
const pylibsDir = path.join(pyDir, '.pylibs');
const preloadMarker = path.join(modelsDir, '.preloaded.json');

if (fs.existsSync(path.join(pyDir, 'requirements.txt')) && process.env.SKIP_HYBRID_PYTHON !== '1') {
    const pyCmd = hasBinary('python3', ['--version']) ? 'python3' : (hasBinary('python', ['--version']) ? 'python' : null);
    if (pyCmd) {
        const venvDir = path.join(pyDir, '.venv');
        const venvPy = process.platform === 'win32'
            ? path.join(venvDir, 'Scripts/python.exe')
            : path.join(venvDir, 'bin/python3');

        const pyTmp = path.join(toolchainsDir, 'pytmp');
        fs.mkdirSync(pyTmp, { recursive: true });
        const pyTmpEnv = { TMPDIR: pyTmp, TEMP: pyTmp, TMP: pyTmp };
        let activePy = null;
        let pyEnv = { ...pyTmpEnv };
        let depsReady = false;

        if (!fs.existsSync(venvPy)) {
            run(pyCmd, ['-m', 'venv', '--without-pip', '.venv'], pyDir);
        }

        const reqHash = crypto.createHash('sha256').update(fs.readFileSync(path.join(pyDir, 'requirements.txt'))).digest('hex');
        const isMarkerValid = (markerPath) => {
            if (!fs.existsSync(markerPath) || forceRebuild) return false;
            try { return fs.readFileSync(markerPath, 'utf8').trim() === reqHash; } catch (_) { return false; }
        };

        if (fs.existsSync(venvPy)) {
            activePy = venvPy;
            const pipMarker = path.join(venvDir, '.deps-installed');
            depsReady = isMarkerValid(pipMarker);
            if (!depsReady) {
                const hasPip = await ensurePipForPython(venvPy, pyDir, pyTmpEnv);
                if (hasPip) {
                    depsReady = run(venvPy, ['-m', 'pip', 'install', '--no-cache-dir', '-r', 'requirements.txt'], pyDir, pyTmpEnv);
                    if (depsReady) {
                        try { fs.writeFileSync(pipMarker, reqHash); } catch (_) {}
                    }
                }
            }
        } else {
            logLine('[HybridSetup] .venv tidak tersedia, memakai direktori permanen engines/python-ai/.pylibs...');
            fs.mkdirSync(pylibsDir, { recursive: true });
            activePy = pyCmd;
            pyEnv = { ...pyTmpEnv, PYTHONPATH: pylibsDir };
            const pylibsMarker = path.join(pylibsDir, '.deps-installed');
            depsReady = isMarkerValid(pylibsMarker);
            if (!depsReady) {
                const hasPipMod = await ensurePipForPython(pyCmd, pyDir, pyTmpEnv);
                if (hasPipMod) {
                    depsReady = run(pyCmd, ['-m', 'pip', 'install', '--no-cache-dir', '--target', pylibsDir, '-r', 'requirements.txt'], pyDir, pyTmpEnv);
                } else if (hasBinary('pip3', ['--version'])) {
                    depsReady = run('pip3', ['install', '--no-cache-dir', '--target', pylibsDir, '-r', 'requirements.txt'], pyDir, pyTmpEnv);
                }
                if (depsReady) {
                    try { fs.writeFileSync(pylibsMarker, reqHash); } catch (_) {}
                }
            }
        }

        logLine(depsReady ? '[HybridSetup] Python AI Worker deps: READY' : '[HybridSetup] Python AI Worker: DEPS FAILED');

        if (depsReady && activePy && process.env.SKIP_HYBRID_MODELS !== '1') {
            let modelsComplete = false;
            if (fs.existsSync(preloadMarker) && !forceRebuild) {
                try {
                    const parsed = JSON.parse(fs.readFileSync(preloadMarker, 'utf8'));
                    const targetRembg = process.env.REMBG_MODEL || 'isnet-general-use';
                    const targetWhisper = process.env.WHISPER_MODEL || 'deepdml/faster-whisper-large-v3-turbo-ct2';
                    const m = parsed?.models || {};
                    const rembgOk = m.rembg?.status === 'ready' && m.rembg?.model === targetRembg;
                    const whisperOk = m.whisper?.status === 'ready' && m.whisper?.model === targetWhisper;
                    const upscalerOk = m.upscaler?.status === 'ready' && m.upscaler?.path && fs.existsSync(m.upscaler.path);
                    const ocrOk = m.ocr?.status === 'ready';
                    modelsComplete = Boolean(rembgOk && whisperOk && upscalerOk && ocrOk);
                } catch (_) {
                    modelsComplete = false;
                }
            }
            if (modelsComplete) {
                logLine('[HybridSetup] Python AI models: READY (tersimpan permanen di engines/python-ai/models/)');
            } else if (fs.existsSync(path.join(pyDir, 'preload_models.py'))) {
                const preloadOk = run(activePy, ['preload_models.py'], pyDir, pyEnv);
                logLine(preloadOk ? '[HybridSetup] Python AI models: PRELOADED PERMANEN' : '[HybridSetup] Python AI models: PRELOAD FAILED');
            }
        }
    } else {
        logLine('[HybridSetup] Python3 tidak ditemukan (lewati setup Python AI).');
    }
}
