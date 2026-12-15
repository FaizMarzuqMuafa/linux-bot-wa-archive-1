import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import child_process from 'node:child_process';
import { fileURLToPath } from 'node:url';

let axios = null;
try {
    const m = await import('axios');
    axios = m.default ?? m;
} catch {
}

let ffmpegInstaller = null;
try {
    const m = await import('ffmpeg-static');
    const p = m.default ?? m;
    if (typeof p === 'string' && p) ffmpegInstaller = { path: p };
} catch {}
if (!ffmpegInstaller) {
    try {
        const m = await import('@ffmpeg-installer/ffmpeg');
        ffmpegInstaller = m.default ?? m;
    } catch {}
}

const __esmFilename = fileURLToPath(import.meta.url);
const __esmDirname = path.dirname(__esmFilename);

const { spawn, execFileSync } = child_process;

const ROOT_DIR = process.cwd();
const BIN_NAME = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
const BIN_PATH = path.join(ROOT_DIR, 'bin', BIN_NAME);
const COOKIES_PATH = path.join(ROOT_DIR, 'data', 'cookies.txt');
const TMP_DIR = path.join(ROOT_DIR, 'tmp', 'ytdlp');
const RELEASE_BASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

let installingPromise = null;
let cachedVersion = '';

function ensureDirs() {
    for (const dir of [path.dirname(BIN_PATH), path.dirname(COOKIES_PATH), TMP_DIR]) {
        try {
            if (!fs.existsSync(dir)) {
                fs.mkdirSync(dir, { recursive: true });
            }
        } catch {
        }
    }
}

function getFfmpegPath() {
    if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
        return process.env.FFMPEG_PATH;
    }
    try {
        if (ffmpegInstaller && ffmpegInstaller.path && fs.existsSync(ffmpegInstaller.path)) {
            try {
                fs.chmodSync(ffmpegInstaller.path, 0o755);
            } catch {
            }
            return ffmpegInstaller.path;
        }
    } catch {
    }
    return '';
}

function getAssetCandidates() {
    const platform = process.platform;
    const arch = process.arch;

    if (platform === 'win32') {
        return arch === 'ia32'
            ? ['yt-dlp_x86.exe', 'yt-dlp.exe']
            : ['yt-dlp.exe'];
    }
    if (platform === 'darwin') {
        return ['yt-dlp_macos'];
    }
    if (arch === 'arm64') {
        return ['yt-dlp_linux_aarch64', 'yt-dlp_musllinux_aarch64'];
    }
    return ['yt-dlp_linux', 'yt-dlp_musllinux'];
}

function probeBinaryVersion(binPath) {
    try {
        const output = execFileSync(binPath, ['--version'], {
            encoding: 'utf8',
            timeout: 12000,
            stdio: ['ignore', 'pipe', 'pipe']
        });
        return String(output || '').trim().split(/\r?\n/)[0] || '';
    } catch {
        return '';
    }
}

function isBinaryReady() {
    try {
        if (fs.existsSync(BIN_PATH) && fs.statSync(BIN_PATH).size > 512000) {
            return true;
        }
    } catch {
    }
    return false;
}

async function downloadReleaseAsset(assetName, destPath) {
    const url = `${RELEASE_BASE}/${assetName}`;
    const tmpPath = `${destPath}.dl_${Date.now()}`;

    try {
        const response = await axios({
            method: 'GET',
            url,
            responseType: 'stream',
            timeout: 120000,
            maxRedirects: 8,
            headers: { 'User-Agent': UA }
        });

        if (response.status >= 400) {
            throw new Error(`HTTP ${response.status}`);
        }

        await new Promise((resolve, reject) => {
            const writer = fs.createWriteStream(tmpPath);
            response.data.on('error', reject);
            writer.on('error', reject);
            writer.on('finish', resolve);
            response.data.pipe(writer);
        });

        const stat = fs.statSync(tmpPath);
        if (stat.size < 512000) {
            throw new Error(`File binary terlalu kecil (${stat.size} bytes)`);
        }

        fs.chmodSync(tmpPath, 0o755);
        const version = probeBinaryVersion(tmpPath);
        if (!version) {
            throw new Error(`Binary ${assetName} tidak kompatibel dengan lingkungan server ini`);
        }

        try {
            if (fs.existsSync(destPath)) {
                fs.unlinkSync(destPath);
            }
        } catch {
        }

        fs.renameSync(tmpPath, destPath);
        cachedVersion = version;
        return version;
    } catch (err) {
        try {
            if (fs.existsSync(tmpPath)) {
                fs.unlinkSync(tmpPath);
            }
        } catch {
        }
        throw err;
    }
}

async function ensureBinary(forceUpdate = false) {
    ensureDirs();

    if (!forceUpdate && isBinaryReady()) {
        try {
            fs.chmodSync(BIN_PATH, 0o755);
        } catch {
        }
        if (!cachedVersion) {
            cachedVersion = probeBinaryVersion(BIN_PATH);
        }
        if (cachedVersion) {
            return {
                binPath: BIN_PATH,
                version: cachedVersion,
                downloaded: false
            };
        }
    }

    if (!forceUpdate) {
        const systemVersion = probeBinaryVersion('yt-dlp');
        if (systemVersion) {
            cachedVersion = systemVersion;
            return {
                binPath: 'yt-dlp',
                version: systemVersion,
                downloaded: false
            };
        }
    }

    if (installingPromise) {
        return installingPromise;
    }

    installingPromise = (async () => {
        try {
            const candidates = getAssetCandidates();
            const errors = [];
            for (const asset of candidates) {
                try {
                    const version = await downloadReleaseAsset(asset, BIN_PATH);
                    return {
                        binPath: BIN_PATH,
                        version,
                        downloaded: true,
                        asset
                    };
                } catch (err) {
                    errors.push(`${asset}: ${err.message}`);
                }
            }
            throw new Error(`Gagal memasang binary yt-dlp (${errors.join(' | ')})`);
        } finally {
            installingPromise = null;
        }
    })();

    return installingPromise;
}

function getCookiesStatus() {
    try {
        if (!fs.existsSync(COOKIES_PATH)) {
            return {
                exists: false,
                size: 0,
                lines: 0
            };
        }
        const stat = fs.statSync(COOKIES_PATH);
        const content = fs.readFileSync(COOKIES_PATH, 'utf8');
        const lines = content
            .split(/\r?\n/)
            .filter(line => line.trim() && !line.trim().startsWith('#'))
            .length;
        return {
            exists: lines > 0,
            size: stat.size,
            lines,
            path: COOKIES_PATH
        };
    } catch {
        return {
            exists: false,
            size: 0,
            lines: 0
        };
    }
}

function saveCookies(rawContent) {
    ensureDirs();
    const cleaned = String(rawContent || '').trim();
    if (!cleaned || cleaned.length < 20) {
        throw new Error('Isi cookies.txt terlalu pendek / kosong.');
    }
    const header = cleaned.startsWith('# Netscape') ? '' : '# Netscape HTTP Cookie File\n';
    fs.writeFileSync(COOKIES_PATH, `${header}${cleaned}\n`, 'utf8');
    return getCookiesStatus();
}

function clearCookies() {
    try {
        if (fs.existsSync(COOKIES_PATH)) {
            fs.unlinkSync(COOKIES_PATH);
        }
    } catch {
    }
    return { cleared: true };
}

function getFreeDiskMB() {
    try {
        if (typeof fs.statfsSync === 'function') {
            const stats = fs.statfsSync(ROOT_DIR);
            return Math.floor((Number(stats.bavail) * Number(stats.bsize)) / 1048576);
        }
    } catch {
    }
    return null;
}

function formatSecToHms(seconds) {
    const total = Math.max(1, Math.floor(Number(seconds) || 0));
    const hrs = String(Math.floor(total / 3600)).padStart(2, '0');
    const mins = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
    const secs = String(total % 60).padStart(2, '0');
    return `${hrs}:${mins}:${secs}`;
}

function formatDurationHuman(seconds) {
    const total = Math.floor(Number(seconds) || 0);
    if (total <= 0) {
        return '-';
    }
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatBytes(bytes) {
    const num = Number(bytes) || 0;
    if (num <= 0) {
        return '-';
    }
    if (num < 1048576) {
        return `${(num / 1024).toFixed(1)} KB`;
    }
    if (num < 1073741824) {
        return `${(num / 1048576).toFixed(2)} MB`;
    }
    return `${(num / 1073741824).toFixed(2)} GB`;
}

function isUrl(input) {
    return /^https?:\/\//i.test(String(input || '').trim());
}

function isYoutubeInput(input) {
    const cleaned = String(input || '').trim();
    if (!isUrl(cleaned)) {
        return true;
    }
    return /(?:youtube\.com|youtu\.be|music\.youtube\.com)/i.test(cleaned);
}

function buildCommonArgs({ clientSpec = '', useCookies = true, allowPlaylist = false } = {}) {
    const args = [
        allowPlaylist ? '--yes-playlist' : '--no-playlist',
        '--no-warnings',
        '--no-check-certificates',
        '--retries', '3',
        '--fragment-retries', '5',
        '--socket-timeout', '30',
        '--geo-bypass',
        '--geo-bypass-country', 'ID'
    ];

    if (globalThis.ytdlpProxy && String(globalThis.ytdlpProxy).trim()) {
        args.push('--proxy', String(globalThis.ytdlpProxy).trim());
    }
    if (process.execPath) {
        args.push('--js-runtimes', `node:${process.execPath}`);
    }

    const ffmpegPath = getFfmpegPath();
    if (ffmpegPath) {
        args.push('--ffmpeg-location', ffmpegPath);
    }

    if (useCookies && getCookiesStatus().exists) {
        args.push('--cookies', COOKIES_PATH);
    }
    if (clientSpec) {
        args.push('--extractor-args', `youtube:player_client=${clientSpec}`);
    }

    return args;
}

function isPlaylistUrl(input, { allowWatchWithList = false } = {}) {
    const urlStr = String(input || '').trim();
    if (!isUrl(urlStr)) {
        return false;
    }
    if (/(?:youtube\.com|music\.youtube\.com)\/playlist\b/i.test(urlStr) && /[?&]list=/i.test(urlStr)) {
        return true;
    }
    if (allowWatchWithList && /(?:youtube\.com|youtu\.be|music\.youtube\.com)/i.test(urlStr) && /[?&]list=[A-Za-z0-9_-]{8,}/i.test(urlStr)) {
        return true;
    }
    return false;
}

async function getPlaylistInfo(inputUrl, { maxItems = 10 } = {}) {
    const { binPath } = await ensureBinary(false);
    const cleanedUrl = String(inputUrl || '').trim();
    if (!isUrl(cleanedUrl)) {
        throw new Error('URL playlist tidak valid.');
    }

    const limit = Math.max(1, Math.min(20, parseInt(maxItems, 10) || 10));
    const listMatch = cleanedUrl.match(/[?&]list=([A-Za-z0-9_-]+)/i);
    const targetUrl = listMatch
        ? `https://www.youtube.com/playlist?list=${listMatch[1]}`
        : cleanedUrl;

    const args = [
        ...buildCommonArgs({ clientSpec: '', useCookies: true, allowPlaylist: true }),
        '--flat-playlist',
        '--dump-single-json',
        '--playlist-end', String(limit),
        targetUrl
    ];

    const { stdout } = await runYtdlpProcess(binPath, args, {
        stallTimeoutMs: 45000,
        maxTotalMs: 75000
    });

    const jsonLine = stdout.trim().split(/\r?\n/).reverse().find(line => line.startsWith('{'));
    if (!jsonLine) {
        throw new Error('Data playlist YouTube kosong.');
    }

    const data = JSON.parse(jsonLine);
    const rawEntries = Array.isArray(data.entries) ? data.entries : [];
    const entries = rawEntries
        .filter(entry => entry && (entry.id || entry.url))
        .slice(0, limit)
        .map((entry, idx) => {
            const id = entry.id || '';
            const entryUrl = entry.webpage_url && isUrl(entry.webpage_url)
                ? entry.webpage_url
                : entry.url && isUrl(entry.url)
                    ? entry.url
                    : id
                        ? `https://www.youtube.com/watch?v=${id}`
                        : '';
            return {
                index: idx + 1,
                id,
                title: entry.title || `Track #${idx + 1}`,
                uploader: entry.uploader || entry.channel || data.uploader || data.channel || '-',
                durationSec: Number(entry.duration) || 0,
                duration: entry.duration_string || formatDurationHuman(entry.duration),
                url: entryUrl
            };
        })
        .filter(entry => entry.url);

    if (entries.length === 0) {
        throw new Error('Playlist tidak memiliki video yang bisa diunduh (mungkin private atau kosong).');
    }

    return {
        title: data.title || 'YouTube Playlist',
        uploader: data.uploader || data.channel || '-',
        totalCount: Number(data.playlist_count) || entries.length,
        url: data.webpage_url || targetUrl,
        entries
    };
}

function runYtdlpProcess(binPath, args, {
    stallTimeoutMs = 180000,
    maxTotalMs = 1200000,
    onProgress = null
} = {}) {
    return new Promise((resolve, reject) => {
        const proc = spawn(binPath, args, {
            cwd: ROOT_DIR,
            stdio: ['ignore', 'pipe', 'pipe'],
            env: {
                ...process.env,
                TMPDIR: TMP_DIR
            }
        });

        let stdout = '';
        let stderr = '';
        let settled = false;
        let lastActivity = Date.now();
        let stallTimer = null;
        let maxTimer = null;

        const fail = (message) => {
            if (settled) {
                return;
            }
            settled = true;
            clearInterval(stallTimer);
            clearTimeout(maxTimer);
            try {
                proc.kill('SIGKILL');
            } catch {
            }
            reject(new Error(message));
        };

        stallTimer = setInterval(() => {
            if (Date.now() - lastActivity > stallTimeoutMs) {
                fail(`yt-dlp macet tanpa progres selama ${Math.round(stallTimeoutMs / 1000)} detik`);
            }
        }, 10000);
        if (typeof stallTimer.unref === 'function') {
            stallTimer.unref();
        }

        maxTimer = setTimeout(() => {
            fail(`yt-dlp melebihi batas waktu maksimal (${Math.round(maxTotalMs / 60000)} menit)`);
        }, maxTotalMs);
        if (typeof maxTimer.unref === 'function') {
            maxTimer.unref();
        }

        proc.stdout?.on('data', chunk => {
            lastActivity = Date.now();
            const text = String(chunk);
            stdout += text;
            if (stdout.length > 524288) {
                stdout = stdout.slice(-524288);
            }
            if (typeof onProgress === 'function') {
                const match = text.match(/(\d+(?:\.\d+)?%)/);
                if (match) {
                    onProgress(match[1]);
                }
            }
        });

        proc.stderr?.on('data', chunk => {
            lastActivity = Date.now();
            stderr += String(chunk);
            if (stderr.length > 32768) {
                stderr = stderr.slice(-32768);
            }
        });

        proc.on('error', err => {
            if (settled) {
                return;
            }
            settled = true;
            clearInterval(stallTimer);
            clearTimeout(maxTimer);
            reject(err);
        });

        proc.on('close', code => {
            if (settled) {
                return;
            }
            settled = true;
            clearInterval(stallTimer);
            clearTimeout(maxTimer);
            if (code === 0) {
                resolve({ stdout, stderr });
            } else {
                const errMsg = extractCleanYtdlpError(stderr || stdout || `yt-dlp exited with code ${code}`);
                reject(new Error(errMsg));
            }
        });
    });
}

function extractCleanYtdlpError(rawOutput) {
    const lines = String(rawOutput || '')
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);
    const errLine = lines.reverse().find(line => /^ERROR:/i.test(line)) || lines[0] || 'yt-dlp gagal memproses media';
    return errLine.replace(/^ERROR:\s*/i, '').slice(0, 260);
}

function normalizeTargetArg(input) {
    const cleaned = String(input || '').trim();
    if (!cleaned) {
        throw new Error('URL atau kata kunci wajib diisi.');
    }
    if (isUrl(cleaned)) {
        return cleaned;
    }
    return `ytsearch1:${cleaned}`;
}

function getClientStrategies(input) {
    if (!isYoutubeInput(input)) {
        return [''];
    }
    if (getCookiesStatus().exists) {
        return ['', 'android_vr,web', 'ios,tv'];
    }
    return ['android_vr,ios,tv', '', 'tv_embedded,mweb'];
}

async function getMetadata(target) {
    const { binPath } = await ensureBinary(false);
    const normalized = normalizeTargetArg(target);
    const strategies = getClientStrategies(target);
    let lastError = null;

    for (const clientSpec of strategies) {
        try {
            const args = [
                ...buildCommonArgs({ clientSpec, useCookies: true }),
                '--dump-single-json',
                '--skip-download',
                normalized
            ];
            const { stdout } = await runYtdlpProcess(binPath, args, {
                stallTimeoutMs: 45000,
                maxTotalMs: 60000
            });
            const jsonLine = stdout.trim().split(/\r?\n/).reverse().find(line => line.startsWith('{'));
            if (!jsonLine) {
                throw new Error('Metadata JSON kosong');
            }
            const parsed = JSON.parse(jsonLine);
            const info = Array.isArray(parsed.entries) && parsed.entries[0] ? parsed.entries[0] : parsed;
            return {
                id: info.id || '',
                title: info.title || 'Media',
                uploader: info.uploader || info.channel || '-',
                durationSec: Number(info.duration) || 0,
                duration: info.duration_string || formatDurationHuman(info.duration),
                webpageUrl: info.webpage_url || info.original_url || (isUrl(target) ? target : ''),
                thumbnail: info.thumbnail || '',
                extractor: info.extractor_key || info.extractor || 'yt-dlp',
                isLive: Boolean(info.is_live)
            };
        } catch (err) {
            lastError = err;
        }
    }

    throw lastError || new Error('Gagal membaca metadata media via yt-dlp.');
}

function cleanupFile(filePath) {
    try {
        if (filePath && fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
    } catch {
    }
}

function parseQualityHeight(quality = '480p') {
    const match = String(quality || '').match(/(\d{3,4})/);
    const height = match ? parseInt(match[1], 10) : 480;
    if (height <= 144) return 144;
    if (height <= 240) return 240;
    if (height <= 360) return 360;
    if (height <= 480) return 480;
    if (height <= 720) return 720;
    return 1080;
}

async function downloadVideoToFile(target, {
    quality = '480p',
    destPath = '',
    maxDurationSec = 0,
    timeSection = '',
    maxFilesize = '350M',
    explicitQuality = false,
    onProgress = null
} = {}) {
    const { binPath, version } = await ensureBinary(false);
    ensureDirs();

    const freeDiskMB = getFreeDiskMB();
    if (freeDiskMB !== null && freeDiskMB < 120) {
        throw new Error(`Sisa penyimpanan disk panel terlalu kecil (${freeDiskMB} MB). Bersihkan tmp/cache dulu.`);
    }

    const normalized = normalizeTargetArg(target);
    const tempName = `ytdlp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const outPath = destPath || path.join(TMP_DIR, `${tempName}.mp4`);

    let meta = null;
    try {
        meta = await getMetadata(target);
    } catch {
    }

    if (meta?.isLive && !maxDurationSec && !timeSection) {
        throw new Error('Link merupakan siaran Live streaming aktif (tidak bisa diunduh penuh).');
    }

    let targetHeight = parseQualityHeight(quality);
    let autoDowngradedNote = '';

    if (!explicitQuality && !maxDurationSec && !timeSection && meta?.durationSec > 0) {
        if (meta.durationSec > 5400 && targetHeight > 360) {
            targetHeight = 360;
            autoDowngradedNote = 'Durasi > 1.5 jam — kualitas otomatis disesuaikan ke 360p agar aman di panel & WhatsApp.';
        } else if (meta.durationSec > 2700 && targetHeight > 480) {
            targetHeight = 480;
            autoDowngradedNote = 'Durasi > 45 menit — kualitas otomatis disesuaikan ke 480p agar aman di panel.';
        }
    }

    const formatSelector =
        `bestvideo[height<=${targetHeight}][ext=mp4][vcodec^=avc1]+bestaudio[ext=m4a]/` +
        `bestvideo[height<=${targetHeight}][ext=mp4]+bestaudio[ext=m4a]/` +
        `bestvideo[height<=${targetHeight}]+bestaudio/` +
        `best[height<=${targetHeight}][ext=mp4]/` +
        `best[height<=${targetHeight}]/best`;

    const strategies = getClientStrategies(target);
    const sourceUrl = meta?.webpageUrl || normalized;
    const maxTotalMs = maxDurationSec > 0 ? 240000 : 1200000;
    const stallTimeoutMs = maxDurationSec > 0 ? 90000 : 180000;
    let lastError = null;

    for (const clientSpec of strategies) {
        cleanupFile(outPath);
        const args = [
            ...buildCommonArgs({ clientSpec, useCookies: true }),
            '-f', formatSelector,
            '--merge-output-format', 'mp4',
            '--force-overwrites',
            '--newline',
            '-o', outPath
        ];

        if (maxFilesize) {
            args.push('--max-filesize', String(maxFilesize));
        }

        if (timeSection) {
            const section = String(timeSection).startsWith('*') ? String(timeSection) : `*${timeSection}`;
            args.push('--download-sections', section);
        } else if (maxDurationSec > 0 && (!meta?.durationSec || meta.durationSec > maxDurationSec + 15)) {
            args.push('--download-sections', `*00:00:00-${formatSecToHms(maxDurationSec)}`);
        }

        args.push(sourceUrl);

        try {
            await runYtdlpProcess(binPath, args, {
                stallTimeoutMs,
                maxTotalMs,
                onProgress
            });

            if (fs.existsSync(outPath) && fs.statSync(outPath).size >= 16384) {
                const stat = fs.statSync(outPath);
                return {
                    filePath: outPath,
                    sizeBytes: stat.size,
                    formattedSize: formatBytes(stat.size),
                    title: meta?.title || (isUrl(target) ? 'Video' : String(target).trim()),
                    author: meta?.uploader || '-',
                    durationSec: meta?.durationSec || 0,
                    duration: meta?.duration || '-',
                    url: meta?.webpageUrl || (isUrl(target) ? target : ''),
                    thumbnail: meta?.thumbnail || '',
                    quality: `${targetHeight}p`,
                    extractor: meta?.extractor || 'yt-dlp',
                    ytdlpVersion: version,
                    autoDowngradedNote,
                    source: 'yt-dlp'
                };
            }
            throw new Error('File hasil unduhan yt-dlp kosong atau dibatalkan (--max-filesize terlewati).');
        } catch (err) {
            lastError = err;
            cleanupFile(outPath);
            if (/larger than max-filesize|File is larger|Video unavailable|Private video|This video has been removed/i.test(err.message)) {
                break;
            }
        }
    }

    throw lastError || new Error('yt-dlp gagal mengunduh video.');
}

async function downloadAudioToFile(target, {
    destPath = '',
    maxDurationSec = 0,
    timeSection = '',
    maxFilesize = '180M',
    onProgress = null
} = {}) {
    const { binPath, version } = await ensureBinary(false);
    ensureDirs();

    const freeDiskMB = getFreeDiskMB();
    if (freeDiskMB !== null && freeDiskMB < 80) {
        throw new Error(`Sisa penyimpanan disk panel terlalu kecil (${freeDiskMB} MB).`);
    }

    const normalized = normalizeTargetArg(target);
    const tempName = `ytdlp_aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const outPath = destPath || path.join(TMP_DIR, `${tempName}.mp3`);

    let meta = null;
    try {
        meta = await getMetadata(target);
    } catch {
    }

    if (meta?.isLive && !maxDurationSec && !timeSection) {
        throw new Error('Link merupakan siaran Live streaming aktif.');
    }

    const strategies = getClientStrategies(target);
    const sourceUrl = meta?.webpageUrl || normalized;
    let lastError = null;

    for (const clientSpec of strategies) {
        cleanupFile(outPath);
        const args = [
            ...buildCommonArgs({ clientSpec, useCookies: true }),
            '-f', 'bestaudio/best',
            '-x',
            '--audio-format', 'mp3',
            '--audio-quality', '192K',
            '--force-overwrites',
            '--newline',
            '-o', outPath
        ];

        if (maxFilesize) {
            args.push('--max-filesize', String(maxFilesize));
        }

        if (timeSection) {
            const section = String(timeSection).startsWith('*') ? String(timeSection) : `*${timeSection}`;
            args.push('--download-sections', section);
        } else if (maxDurationSec > 0 && (!meta?.durationSec || meta.durationSec > maxDurationSec + 15)) {
            args.push('--download-sections', `*00:00:00-${formatSecToHms(maxDurationSec)}`);
        }

        args.push(sourceUrl);

        try {
            await runYtdlpProcess(binPath, args, {
                stallTimeoutMs: 120000,
                maxTotalMs: 720000,
                onProgress
            });

            if (fs.existsSync(outPath) && fs.statSync(outPath).size >= 4096) {
                const stat = fs.statSync(outPath);
                return {
                    filePath: outPath,
                    sizeBytes: stat.size,
                    formattedSize: formatBytes(stat.size),
                    title: meta?.title || (isUrl(target) ? 'Audio' : String(target).trim()),
                    author: meta?.uploader || '-',
                    durationSec: meta?.durationSec || 0,
                    duration: meta?.duration || '-',
                    url: meta?.webpageUrl || (isUrl(target) ? target : ''),
                    thumbnail: meta?.thumbnail || '',
                    extractor: meta?.extractor || 'yt-dlp',
                    ytdlpVersion: version,
                    source: 'yt-dlp'
                };
            }
            throw new Error('File audio hasil yt-dlp kosong.');
        } catch (err) {
            lastError = err;
            cleanupFile(outPath);
            if (/larger than max-filesize|File is larger|Video unavailable|Private video/i.test(err.message)) {
                break;
            }
        }
    }

    throw lastError || new Error('yt-dlp gagal mengunduh audio.');
}

const ZIP_CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let crc = i;
        for (let bit = 0; bit < 8; bit++) {
            crc = crc & 1 ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
        }
        table[i] = crc >>> 0;
    }
    return table;
})();

function crc32Update(crc, buf) {
    let current = crc >>> 0;
    for (let i = 0; i < buf.length; i++) {
        current = ZIP_CRC_TABLE[(current ^ buf[i]) & 0xff] ^ (current >>> 8);
    }
    return current >>> 0;
}

function computeFileCrcAndSize(filePath) {
    return new Promise((resolve, reject) => {
        let crc = 0xffffffff;
        let size = 0;
        const stream = fs.createReadStream(filePath, { highWaterMark: 65536 });

        stream.on('data', chunk => {
            crc = crc32Update(crc, chunk);
            size += chunk.length;
        });
        stream.on('error', reject);
        stream.on('end', () => {
            resolve({
                crc: (crc ^ 0xffffffff) >>> 0,
                size
            });
        });
    });
}

function writeChunkStream(stream, chunk) {
    return new Promise((resolve, reject) => {
        if (stream.write(chunk)) {
            resolve();
        } else {
            stream.once('drain', resolve);
            stream.once('error', reject);
        }
    });
}

async function createZipFileFromDisk(entries, zipPath) {
    fs.mkdirSync(path.dirname(zipPath), { recursive: true });
    const outStream = fs.createWriteStream(zipPath);
    const centralRecords = [];
    let offset = 0;

    try {
        for (const entry of entries) {
            const nameBuf = Buffer.from(String(entry.name), 'utf8');
            let crc = 0;
            let size = 0;

            if (Buffer.isBuffer(entry.buffer)) {
                crc = (crc32Update(0xffffffff, entry.buffer) ^ 0xffffffff) >>> 0;
                size = entry.buffer.length;
            } else if (entry.filePath && fs.existsSync(entry.filePath)) {
                ({ crc, size } = await computeFileCrcAndSize(entry.filePath));
            } else {
                continue;
            }

            const localHeader = Buffer.alloc(30);
            localHeader.writeUInt32LE(0x04034b50, 0);
            localHeader.writeUInt16LE(20, 4);
            localHeader.writeUInt16LE(2048, 6);
            localHeader.writeUInt16LE(0, 8);
            localHeader.writeUInt16LE(0, 10);
            localHeader.writeUInt16LE(0, 12);
            localHeader.writeUInt32LE(crc, 14);
            localHeader.writeUInt32LE(size, 18);
            localHeader.writeUInt32LE(size, 22);
            localHeader.writeUInt16LE(nameBuf.length, 26);
            localHeader.writeUInt16LE(0, 28);

            await writeChunkStream(outStream, localHeader);
            await writeChunkStream(outStream, nameBuf);

            if (Buffer.isBuffer(entry.buffer)) {
                await writeChunkStream(outStream, entry.buffer);
            } else {
                await new Promise((resolve, reject) => {
                    const readStream = fs.createReadStream(entry.filePath, { highWaterMark: 65536 });
                    readStream.on('error', reject);
                    readStream.on('end', resolve);
                    readStream.pipe(outStream, { end: false });
                });
            }

            const centralHeader = Buffer.alloc(46);
            centralHeader.writeUInt32LE(0x02014b50, 0);
            centralHeader.writeUInt16LE(20, 4);
            centralHeader.writeUInt16LE(20, 6);
            centralHeader.writeUInt16LE(2048, 8);
            centralHeader.writeUInt16LE(0, 10);
            centralHeader.writeUInt16LE(0, 12);
            centralHeader.writeUInt16LE(0, 14);
            centralHeader.writeUInt32LE(crc, 16);
            centralHeader.writeUInt32LE(size, 20);
            centralHeader.writeUInt32LE(size, 24);
            centralHeader.writeUInt16LE(nameBuf.length, 28);
            centralHeader.writeUInt16LE(0, 30);
            centralHeader.writeUInt16LE(0, 32);
            centralHeader.writeUInt16LE(0, 34);
            centralHeader.writeUInt16LE(0, 36);
            centralHeader.writeUInt32LE(0, 38);
            centralHeader.writeUInt32LE(offset, 42);

            centralRecords.push(centralHeader, nameBuf);
            offset += localHeader.length + nameBuf.length + size;
        }

        const centralDir = Buffer.concat(centralRecords);
        const entryCount = centralRecords.length / 2;
        const endRecord = Buffer.alloc(22);
        endRecord.writeUInt32LE(0x06054b50, 0);
        endRecord.writeUInt16LE(0, 4);
        endRecord.writeUInt16LE(0, 6);
        endRecord.writeUInt16LE(entryCount, 8);
        endRecord.writeUInt16LE(entryCount, 10);
        endRecord.writeUInt32LE(centralDir.length, 12);
        endRecord.writeUInt32LE(offset, 16);
        endRecord.writeUInt16LE(0, 20);

        await writeChunkStream(outStream, centralDir);
        await writeChunkStream(outStream, endRecord);

        await new Promise((resolve, reject) => {
            outStream.end(() => resolve());
            outStream.on('error', reject);
        });

        return zipPath;
    } catch (err) {
        try {
            outStream.destroy();
        } catch {
        }
        cleanupFile(zipPath);
        throw err;
    }
}

function sanitizeArchiveFilename(name, fallback = 'track') {
    return (
        String(name || fallback)
            .replace(/[/\\?%*:|"<>]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 72) || fallback
    );
}

async function downloadPlaylistToZip(playlistUrl, {
    mode = 'audio',
    quality = '480p',
    explicitQuality = false,
    maxItems = 0,
    concurrency = 3,
    maxTotalBytes = 199229440,
    playlistInfo = null
} = {}) {
    ensureDirs();

    const isAudio = mode === 'audio';
    const hardCap = isAudio ? 15 : 8;
    const targetCount = Math.min(hardCap, Math.max(1, maxItems || (isAudio ? 10 : 5)));
    const info = playlistInfo || (await getPlaylistInfo(playlistUrl, { maxItems: targetCount }));
    const selectedEntries = info.entries.slice(0, targetCount);
    const results = new Array(selectedEntries.length);
    let cursor = 0;

    const workers = Array.from({ length: Math.min(concurrency, selectedEntries.length) }, async () => {
        while (cursor < selectedEntries.length) {
            const idx = cursor++;
            const item = selectedEntries[idx];
            try {
                if (isAudio) {
                    const res = await downloadAudioToFile(item.url, { maxFilesize: '80M' });
                    results[idx] = { ok: true, item, res };
                } else {
                    const res = await downloadVideoToFile(item.url, {
                        quality,
                        explicitQuality,
                        maxFilesize: '120M'
                    });
                    results[idx] = { ok: true, item, res };
                }
            } catch (err) {
                results[idx] = {
                    ok: false,
                    item,
                    error: String(err?.message || err)
                };
            }
        }
    });

    await Promise.all(workers);

    const successEntries = [];
    const failedItems = [];
    const skippedSizeItems = [];
    let totalBytes = 0;

    for (const entry of results) {
        if (!entry || !entry.ok) {
            failedItems.push({
                index: entry?.item?.index || 0,
                title: entry?.item?.title || 'Track',
                reason: (entry?.error || 'Gagal diunduh').slice(0, 70)
            });
            continue;
        }
        if (totalBytes + entry.res.sizeBytes > maxTotalBytes && successEntries.length > 0) {
            skippedSizeItems.push(entry.item);
            cleanupFile(entry.res.filePath);
            continue;
        }
        totalBytes += entry.res.sizeBytes;
        successEntries.push(entry);
    }

    if (successEntries.length === 0) {
        const reason = failedItems[0]?.reason || 'Semua item gagal diunduh.';
        throw new Error(`Tidak ada file playlist yang berhasil diunduh (${reason})`);
    }

    const ext = isAudio ? 'mp3' : 'mp4';
    const manifestLines = [
        `Playlist : ${info.title}`,
        `Channel  : ${info.uploader}`,
        `Mode     : ${isAudio ? 'Audio MP3 192K' : `Video MP4 ${quality}`}`,
        `Berhasil : ${successEntries.length} / ${selectedEntries.length} item`,
        `URL      : ${info.url}`,
        '',
        '=== DAFTAR ISI ===',
        ...successEntries.map((entry, idx) => {
            const num = String(idx + 1).padStart(2, '0');
            const title = entry.res.title || entry.item.title;
            const duration = entry.res.duration || entry.item.duration || '-';
            return `${num}. ${title} (${duration}) [${entry.res.formattedSize}]`;
        })
    ];

    if (failedItems.length > 0) {
        manifestLines.push(
            '',
            '=== GAGAL DIUNDUH ===',
            ...failedItems.map(item => `- #${item.index} ${item.title}: ${item.reason}`)
        );
    }

    const zipEntries = [
        {
            name: '00_DAFTAR_PLAYLIST.txt',
            buffer: Buffer.from(manifestLines.join('\n'), 'utf8')
        }
    ];
    const usedNames = new Set();

    for (let i = 0; i < successEntries.length; i++) {
        const entry = successEntries[i];
        const prefix = String(i + 1).padStart(2, '0');
        const baseName = `${prefix} - ${sanitizeArchiveFilename(entry.res.title || entry.item.title, `track_${prefix}`)}`;
        let fileName = `${baseName}.${ext}`;
        let suffix = 2;
        while (usedNames.has(fileName.toLowerCase())) {
            fileName = `${baseName} (${suffix++}).${ext}`;
        }
        usedNames.add(fileName.toLowerCase());
        zipEntries.push({
            name: fileName,
            filePath: entry.res.filePath
        });
    }

    const zipId = `ytpl_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const zipPath = path.join(TMP_DIR, `${zipId}.zip`);

    try {
        await createZipFileFromDisk(zipEntries, zipPath);
    } finally {
        for (const entry of successEntries) {
            cleanupFile(entry.res.filePath);
        }
    }

    const zipStat = fs.statSync(zipPath);
    const safePlaylistName = sanitizeArchiveFilename(info.title, 'YouTube_Playlist');
    const modeLabel = isAudio ? 'MP3' : quality;

    return {
        zipPath,
        fileName: `${safePlaylistName} (${successEntries.length} ${modeLabel}).zip`,
        sizeBytes: zipStat.size,
        formattedSize: formatBytes(zipStat.size),
        playlist: info,
        requestedCount: selectedEntries.length,
        successItems: successEntries.map(entry => ({
            index: entry.item.index,
            title: entry.res.title || entry.item.title,
            duration: entry.res.duration || entry.item.duration || '-',
            size: entry.res.formattedSize
        })),
        failedItems,
        skippedSizeCount: skippedSizeItems.length
    };
}

async function getStatus() {
    const installed = isBinaryReady();
    let version = cachedVersion;
    if (installed && !version) {
        version = probeBinaryVersion(BIN_PATH);
        cachedVersion = version;
    }
    const cookies = getCookiesStatus();
    return {
        installed,
        version: version || '-',
        binPath: BIN_PATH,
        ffmpegPath: getFfmpegPath() || 'system',
        cookies,
        freeDiskMB: getFreeDiskMB()
    };
}

export default {
    BIN_PATH,
    COOKIES_PATH,
    TMP_DIR,
    ensureBinary,
    isBinaryReady,
    getStatus,
    getMetadata,
    isPlaylistUrl,
    getPlaylistInfo,
    createZipFileFromDisk,
    downloadPlaylistToZip,
    downloadVideoToFile,
    downloadAudioToFile,
    saveCookies,
    clearCookies,
    getCookiesStatus,
    cleanupFile,
    formatBytes,
    formatDurationHuman
};
