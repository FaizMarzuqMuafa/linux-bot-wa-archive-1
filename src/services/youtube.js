import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as converter from '../utils/converter.js';
import ytdlp from './ytdlp.js';

let axios = null;
try {
    const m = await import('axios');
    axios = m.default ?? m;
} catch {
}

let ytSearch = null;
try {
    const m = await import('yt-search');
    ytSearch = m.default ?? m;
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

const SCRAPERS_DIR = path.join(__esmDirname, 'scrapers');
const scraperCache = {};
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

async function loadScraper(filename) {
    if (scraperCache[filename]) {
        return scraperCache[filename];
    }
    const filePath = path.join(SCRAPERS_DIR, filename);
    const mod = await import(pathToFileURL(filePath).href);
    scraperCache[filename] = mod;
    return mod;
}

function ensureFfmpegPath() {
    if (process.env.FFMPEG_PATH && fs.existsSync(process.env.FFMPEG_PATH)) {
        return process.env.FFMPEG_PATH;
    }
    try {
        if (ffmpegInstaller && ffmpegInstaller.path) {
            try {
                fs.chmodSync(ffmpegInstaller.path, 0o755);
            } catch {
            }
            process.env.FFMPEG_PATH = ffmpegInstaller.path;
            return ffmpegInstaller.path;
        }
    } catch {
    }
    return 'ffmpeg';
}

function isYoutubeUrl(input) {
    if (!input || typeof input !== 'string') {
        return false;
    }
    return /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/|music\.youtube\.com\/watch\?v=)/i.test(input);
}

function extractYoutubeUrl(text) {
    if (!text || typeof text !== 'string') {
        return null;
    }
    const match = text.match(/https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\/[^\s]+/i);
    return match ? match[0] : null;
}

function extractVideoId(input) {
    if (!input) {
        return null;
    }
    const cleaned = String(input).trim();
    const match = cleaned.match(/(?:v=|youtu\.be\/|shorts\/|embed\/|live\/)([a-zA-Z0-9_-]{11})/);
    if (match) {
        return match[1];
    }
    if (/^[a-zA-Z0-9_-]{11}$/.test(cleaned)) {
        return cleaned;
    }
    return null;
}

function formatDuration(seconds) {
    const num = Number(seconds);
    if (!Number.isFinite(num) || num <= 0) {
        return '-';
    }
    const total = Math.floor(num);
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatBytes(bytes) {
    const num = Number(bytes);
    if (!Number.isFinite(num) || num <= 0) {
        return '-';
    }
    if (num < 1048576) {
        return `${(num / 1024).toFixed(1)} KB`;
    }
    return `${(num / 1048576).toFixed(2)} MB`;
}

function sanitizeFilename(name, fallback = 'audio') {
    const clean = String(name || fallback)
        .replace(/[/\\?%*:|"<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
    return clean || fallback;
}

function parseQualityHeight(quality) {
    const match = String(quality || '').match(/(\d{3,4})p?/i);
    return match ? parseInt(match[1], 10) : 0;
}

function isHtmlOrErrorBuffer(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 16) {
        return true;
    }
    const head = buf.subarray(0, 64).toString('utf8').trim().toLowerCase();
    return (
        head.startsWith('<!doctype') ||
        head.startsWith('<html') ||
        head.startsWith('<?xml') ||
        head.startsWith('{"error"')
    );
}

async function downloadBuffer(targetUrl, extraHeaders = {}, minBytes = 4096) {
    if (!targetUrl || !/^https?:\/\//i.test(String(targetUrl))) {
        return null;
    }
    try {
        const response = await axios.get(targetUrl, {
            responseType: 'arraybuffer',
            timeout: 60000,
            maxRedirects: 5,
            headers: {
                'User-Agent': UA,
                ...extraHeaders
            }
        });
        const buf = Buffer.from(response.data || []);
        if (buf.length < minBytes) {
            return null;
        }
        if (minBytes >= 4096 && isHtmlOrErrorBuffer(buf)) {
            return null;
        }
        return buf;
    } catch {
        return null;
    }
}

async function downloadUrlToFile(targetUrl, destPath, extraHeaders = {}, minBytes = 16384, maxBytes = 115343360) {
    if (!targetUrl || !/^https?:\/\//i.test(String(targetUrl))) {
        return false;
    }
    try {
        const response = await axios({
            method: 'GET',
            url: targetUrl,
            responseType: 'stream',
            timeout: 120000,
            maxRedirects: 5,
            headers: {
                'User-Agent': UA,
                ...extraHeaders
            }
        });

        if (response.status >= 400) {
            try {
                response.data?.destroy?.();
            } catch {
            }
            return false;
        }

        const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
        if (contentType.includes('text/html') || contentType.includes('application/json')) {
            try {
                response.data?.destroy?.();
            } catch {
            }
            return false;
        }

        await new Promise((resolve, reject) => {
            const writer = fs.createWriteStream(destPath);
            let downloaded = 0;
            response.data.on('data', chunk => {
                downloaded += chunk.length;
                if (downloaded > maxBytes) {
                    response.data.destroy(new Error('File terlalu besar (>110MB)'));
                    writer.destroy();
                }
            });
            response.data.on('error', reject);
            writer.on('error', reject);
            writer.on('finish', resolve);
            response.data.pipe(writer);
        });

        if (!fs.existsSync(destPath)) {
            return false;
        }
        const stat = fs.statSync(destPath);
        if (stat.size < minBytes) {
            try {
                fs.unlinkSync(destPath);
            } catch {
            }
            return false;
        }

        const fd = fs.openSync(destPath, 'r');
        const head = Buffer.alloc(64);
        fs.readSync(fd, head, 0, 64, 0);
        fs.closeSync(fd);
        if (isHtmlOrErrorBuffer(head)) {
            try {
                fs.unlinkSync(destPath);
            } catch {
            }
            return false;
        }

        return true;
    } catch {
        try {
            if (fs.existsSync(destPath)) {
                fs.unlinkSync(destPath);
            }
        } catch {
        }
        return false;
    }
}

async function fetchThumbnailBuffer(thumbnailUrl, videoId) {
    const candidates = [
        thumbnailUrl,
        videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null,
        videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null
    ].filter(Boolean);

    for (const candidate of candidates) {
        const buf = await downloadBuffer(candidate, { Referer: 'https://www.youtube.com/' }, 1024);
        if (buf) {
            return buf;
        }
    }
    return null;
}

async function resolveYoutubeTarget(queryOrUrl, preferMusic = false) {
    const cleaned = String(queryOrUrl || '').trim();
    if (!cleaned) {
        throw new Error('URL atau kata kunci YouTube wajib diisi.');
    }

    const extractedUrl = extractYoutubeUrl(cleaned);
    const videoId = extractVideoId(extractedUrl || cleaned);
    if (extractedUrl || videoId) {
        const watchUrl = videoId ? `https://www.youtube.com/watch?v=${videoId}` : extractedUrl;
        const meta = {
            url: watchUrl,
            videoId,
            title: '',
            author: '',
            duration: '',
            thumbnail: videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : ''
        };

        if (videoId) {
            try {
                const oembed = await axios.get(
                    `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`,
                    { timeout: 6000 }
                );
                if (oembed.data) {
                    meta.title = oembed.data.title || '';
                    meta.author = String(oembed.data.author_name || '').replace(/\s*-\s*Topic$/i, '').trim();
                    if (oembed.data.thumbnail_url) {
                        meta.thumbnail = oembed.data.thumbnail_url;
                    }
                }
            } catch {
            }
        }
        return meta;
    }

    if (preferMusic) {
        try {
            const ytmusic = await loadScraper('ytmusic.mjs');
            const songRes = await ytmusic.search(cleaned, { filter: 'songs' });
            const songList = Array.isArray(songRes)
                ? songRes
                : songRes?.songs || songRes?.results || [];
            let picked = songList.find(item => item && item.videoId);

            if (!picked) {
                const videoRes = await ytmusic.search(cleaned, { filter: 'videos' });
                const videoList = Array.isArray(videoRes)
                    ? videoRes
                    : videoRes?.videos || videoRes?.results || [];
                picked = videoList.find(item => item && item.videoId);
            }

            if (picked && picked.videoId) {
                const artist = Array.isArray(picked.artists)
                    ? picked.artists.map(a => a.name || a).filter(Boolean).join(', ')
                    : picked.artist || picked.author || '';
                return {
                    url: `https://www.youtube.com/watch?v=${picked.videoId}`,
                    videoId: picked.videoId,
                    title: picked.title || cleaned,
                    author: artist,
                    album: picked.album?.name || picked.album || '',
                    duration: picked.duration || '',
                    thumbnail: picked.thumbnail || `https://i.ytimg.com/vi/${picked.videoId}/hqdefault.jpg`
                };
            }
        } catch {
        }
    }

    try {
        const searchRes = await ytSearch(cleaned);
        const firstVideo = (searchRes?.videos || [])[0];
        if (firstVideo && firstVideo.videoId) {
            return {
                url: firstVideo.url || `https://www.youtube.com/watch?v=${firstVideo.videoId}`,
                videoId: firstVideo.videoId,
                title: firstVideo.title || cleaned,
                author: firstVideo.author?.name || '',
                duration: firstVideo.timestamp || formatDuration(firstVideo.seconds),
                views: firstVideo.views ? Number(firstVideo.views).toLocaleString('id-ID') : '',
                ago: firstVideo.ago || '',
                thumbnail: firstVideo.thumbnail || `https://i.ytimg.com/vi/${firstVideo.videoId}/hqdefault.jpg`
            };
        }
    } catch {
    }

    try {
        const ytmusic = await loadScraper('ytmusic.mjs');
        const songRes = await ytmusic.search(cleaned, { filter: 'songs' }).catch(() => null);
        const songList = Array.isArray(songRes)
            ? songRes
            : songRes?.songs || songRes?.results || [];
        let picked = songList.find(item => item && item.videoId);

        if (!picked) {
            const videoRes = await ytmusic.search(cleaned, { filter: 'videos' }).catch(() => null);
            const videoList = Array.isArray(videoRes)
                ? videoRes
                : videoRes?.videos || videoRes?.results || [];
            picked = videoList.find(item => item && item.videoId);
        }

        if (picked && picked.videoId) {
            const artist = Array.isArray(picked.artists)
                ? picked.artists.map(a => a.name || a).filter(Boolean).join(', ')
                : picked.artist || '';
            return {
                url: `https://www.youtube.com/watch?v=${picked.videoId}`,
                videoId: picked.videoId,
                title: picked.title || cleaned,
                author: artist,
                duration: picked.duration || '',
                thumbnail: picked.thumbnail || `https://i.ytimg.com/vi/${picked.videoId}/hqdefault.jpg`
            };
        }
    } catch {
    }

    try {
        const res = await axios.get(`https://api.nexray.eu.cc/downloader/ytplay?q=${encodeURIComponent(cleaned)}`, {
            timeout: 15000,
            headers: { 'User-Agent': UA }
        });
        const item = res.data?.result;
        if (res.data?.status && item && (item.id || item.url)) {
            const vidId = item.id || extractVideoId(item.url);
            return {
                url: vidId ? `https://www.youtube.com/watch?v=${vidId}` : item.url,
                videoId: vidId,
                title: item.title || cleaned,
                author: item.channel || '',
                duration: item.duration || formatDuration(item.seconds),
                views: item.views || '',
                ago: item.upload_at || '',
                thumbnail: item.thumbnail || (vidId ? `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg` : ''),
                prefetchedAudioUrl: item.download_url || ''
            };
        }
    } catch {
    }

    throw new Error(`Video atau lagu "${cleaned}" tidak ditemukan.`);
}

function pickBestVideoFormat(videos, preferredQuality = '720p') {
    const valid = (videos || []).filter(item => item && (item.downloadUrl || item.resource_content));
    if (!valid.length) {
        return null;
    }

    const targetHeight = parseQualityHeight(preferredQuality) || 720;
    const maxSafeBytes = 94371840;
    const mp4Items = valid.filter(item => String(item.format || 'mp4').toLowerCase() === 'mp4');
    const pool = mp4Items.length ? mp4Items : valid;
    const sizeFiltered = pool.filter(item => {
        const sz = Number(item.sizeBytes || item.size || 0);
        return sz === 0 || sz <= maxSafeBytes;
    });
    const candidates = sizeFiltered.length ? sizeFiltered : pool;
    const sorted = [...candidates].sort((a, b) => parseQualityHeight(b.quality) - parseQualityHeight(a.quality));
    const bestMatch = sorted.find(item => {
        const h = parseQualityHeight(item.quality);
        return h > 0 && h <= targetHeight;
    });

    return bestMatch || sorted[sorted.length - 1] || candidates[0];
}

async function requestAnabot(endpoint, params = {}) {
    const query = new URLSearchParams({
        ...params,
        apikey: 'freeApikey'
    }).toString();

    const initRes = await axios.get(`https://anabot.my.id/api/download/${endpoint}?${query}`, {
        timeout: 20000,
        headers: { 'User-Agent': UA }
    });
    const taskId = initRes.data?.data?.taskId;
    if (!initRes.data?.success || !taskId) {
        throw new Error(initRes.data?.message || 'Anabot tidak mengembalikan taskId');
    }

    for (let attempt = 0; attempt < 18; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 1500));
        const statusRes = await axios.get(
            `https://anabot.my.id/api/download/status?id=${encodeURIComponent(taskId)}&apikey=freeApikey`,
            {
                timeout: 15000,
                headers: { 'User-Agent': UA }
            }
        );
        const status = statusRes.data?.status;
        if (status === 'completed' && statusRes.data?.data?.urls) {
            return statusRes.data.data;
        }
        if (status === 'failed' || status === 'error') {
            throw new Error(statusRes.data?.message || 'Anabot gagal memproses media');
        }
    }

    throw new Error('Anabot timeout menunggu konversi');
}

async function downloadYtMp4(queryOrUrl, preferredQuality = '720p') {
    const meta = await resolveYoutubeTarget(queryOrUrl, false);
    const errors = [];

    try {
        const vidmate = await loadScraper('vidmate.mjs');
        const parsed = await vidmate.parseMedia(meta.url);
        const picked = pickBestVideoFormat(parsed.videos, preferredQuality);
        if (picked && picked.downloadUrl) {
            return {
                videoId: meta.videoId,
                url: meta.url,
                title: parsed.title || meta.title || 'YouTube Video',
                author: meta.author || '-',
                duration: parsed.duration ? formatDuration(parsed.duration) : meta.duration || '-',
                thumbnail: parsed.thumbnail || meta.thumbnail || '',
                quality: picked.quality || preferredQuality,
                format: picked.format || 'mp4',
                sizeBytes: picked.sizeBytes || 0,
                formattedSize: formatBytes(picked.sizeBytes),
                downloadUrl: picked.downloadUrl,
                source: 'vidmate'
            };
        }
    } catch (err) {
        errors.push(`vidmate: ${err.message}`);
    }

    try {
        const vidssave = await loadScraper('vidssave.mjs');
        const parsed = await vidssave.parse(meta.url);
        const videoResources = (parsed.resources || []).filter(item => item.type === 'video' && item.resource_content);
        const picked = pickBestVideoFormat(videoResources, preferredQuality);
        if (picked) {
            const resolved = await vidssave.resolveDownloadUrl(picked.resource_content);
            const downloadUrl = resolved?.direct_url || resolved?.download_link;
            if (downloadUrl) {
                return {
                    videoId: meta.videoId,
                    url: meta.url,
                    title: parsed.title || meta.title || 'YouTube Video',
                    author: meta.author || '-',
                    duration: parsed.duration ? formatDuration(parsed.duration) : meta.duration || '-',
                    thumbnail: parsed.thumbnail || meta.thumbnail || '',
                    quality: picked.quality || preferredQuality,
                    format: picked.format || 'mp4',
                    sizeBytes: picked.size || 0,
                    formattedSize: formatBytes(picked.size),
                    downloadUrl,
                    source: 'vidssave'
                };
            }
        }
    } catch (err) {
        errors.push(`vidssave: ${err.message}`);
    }

    try {
        const anabot = await requestAnabot('ytmp4', {
            url: meta.url,
            quality: preferredQuality.replace(/[^0-9]/g, '') || '720'
        });
        if (anabot?.urls) {
            const anabotMeta = anabot.metadata || {};
            return {
                videoId: meta.videoId || anabotMeta.id,
                url: meta.url,
                title: anabotMeta.title || meta.title || 'YouTube Video',
                author: anabotMeta.channel || anabotMeta.uploader || meta.author || '-',
                duration: anabotMeta.duration ? formatDuration(anabotMeta.duration) : meta.duration || '-',
                thumbnail: anabotMeta.thumbnail || meta.thumbnail || '',
                quality: anabot.format?.label || preferredQuality,
                format: 'mp4',
                sizeBytes: anabot.filesize || 0,
                formattedSize: formatBytes(anabot.filesize),
                downloadUrl: anabot.urls,
                source: 'anabot'
            };
        }
    } catch (err) {
        errors.push(`anabot: ${err.message}`);
    }

    throw new Error(`Semua scraper YouTube MP4 gagal (${errors.join(' | ')})`);
}

async function downloadYtMp4ToFile(queryOrUrl, preferredQuality = '480p', destPath, options = {}) {
    const meta = await resolveYoutubeTarget(queryOrUrl, false);
    const qualityNum = String(preferredQuality || '480').replace(/[^0-9]/g, '') || '480';
    const maxDurationSec = Number(options?.maxDurationSec) || 0;
    const errors = [];

    try {
        const dl = await ytdlp.downloadVideoToFile(meta.url, {
            quality: `${qualityNum}p`,
            destPath,
            maxDurationSec,
            maxFilesize: options?.maxFilesize || '260M',
            explicitQuality: Boolean(options?.explicitQuality)
        });
        if (dl && fs.existsSync(destPath) && fs.statSync(destPath).size >= 16384) {
            return {
                videoId: meta.videoId,
                url: meta.url,
                title: dl.title || meta.title || 'YouTube Video',
                author: dl.author || meta.author || '-',
                duration: dl.duration || meta.duration || '-',
                thumbnail: dl.thumbnail || meta.thumbnail || '',
                quality: dl.quality || `${qualityNum}p`,
                format: 'mp4',
                sizeBytes: dl.sizeBytes || 0,
                formattedSize: dl.formattedSize || formatBytes(dl.sizeBytes),
                filePath: destPath,
                source: 'yt-dlp'
            };
        }
    } catch (err) {
        errors.push(`yt-dlp: ${err.message}`);
    }

    const trySaveCandidate = async (candidate, referer = '') => {
        if (!candidate?.downloadUrl) {
            return null;
        }
        const headers = referer ? { Referer: referer } : {};
        const ok = await downloadUrlToFile(candidate.downloadUrl, destPath, headers);
        return ok ? candidate : null;
    };

    try {
        const vidmate = await loadScraper('vidmate.mjs');
        const parsed = await vidmate.parseMedia(meta.url);
        const picked = pickBestVideoFormat(parsed.videos, `${qualityNum}p`);
        if (picked && picked.downloadUrl) {
            const candidate = {
                videoId: meta.videoId,
                url: meta.url,
                title: parsed.title || meta.title || 'YouTube Video',
                author: meta.author || '-',
                duration: parsed.duration ? formatDuration(parsed.duration) : meta.duration || '-',
                thumbnail: parsed.thumbnail || meta.thumbnail || '',
                quality: picked.quality || `${qualityNum}p`,
                format: picked.format || 'mp4',
                downloadUrl: picked.downloadUrl,
                source: 'vidmate'
            };
            const saved = await trySaveCandidate(candidate, 'https://vidssave.com/');
            if (saved) {
                return saved;
            }
            errors.push('vidmate: download URL gagal diunduh');
        }
    } catch (err) {
        errors.push(`vidmate: ${err.message}`);
    }

    try {
        const vidssave = await loadScraper('vidssave.mjs');
        const parsed = await vidssave.parse(meta.url);
        const videoResources = (parsed.resources || []).filter(item => item.type === 'video' && item.resource_content);
        const picked = pickBestVideoFormat(videoResources, `${qualityNum}p`);
        if (picked) {
            const resolved = await vidssave.resolveDownloadUrl(picked.resource_content);
            const urls = [resolved?.direct_url, resolved?.download_link].filter(Boolean);
            for (const dlUrl of urls) {
                const candidate = {
                    videoId: meta.videoId,
                    url: meta.url,
                    title: parsed.title || meta.title || 'YouTube Video',
                    author: meta.author || '-',
                    duration: parsed.duration ? formatDuration(parsed.duration) : meta.duration || '-',
                    thumbnail: parsed.thumbnail || meta.thumbnail || '',
                    quality: picked.quality || `${qualityNum}p`,
                    format: picked.format || 'mp4',
                    downloadUrl: dlUrl,
                    source: 'vidssave'
                };
                const saved = await trySaveCandidate(candidate, 'https://vidssave.com/');
                if (saved) {
                    return saved;
                }
            }
            errors.push('vidssave: download URL gagal diunduh');
        }
    } catch (err) {
        errors.push(`vidssave: ${err.message}`);
    }

    try {
        const anabot = await requestAnabot('ytmp4', {
            url: meta.url,
            quality: qualityNum
        });
        if (anabot?.urls) {
            const anabotMeta = anabot.metadata || {};
            const candidate = {
                videoId: meta.videoId || anabotMeta.id,
                url: meta.url,
                title: anabotMeta.title || meta.title || 'YouTube Video',
                author: anabotMeta.channel || anabotMeta.uploader || meta.author || '-',
                duration: anabotMeta.duration ? formatDuration(anabotMeta.duration) : meta.duration || '-',
                thumbnail: anabotMeta.thumbnail || meta.thumbnail || '',
                quality: anabot.format?.label || `${qualityNum}p`,
                format: 'mp4',
                downloadUrl: anabot.urls,
                source: 'anabot'
            };
            const saved = await trySaveCandidate(candidate);
            if (saved) {
                return saved;
            }
            errors.push('anabot: download URL gagal diunduh');
        }
    } catch (err) {
        errors.push(`anabot: ${err.message}`);
    }

    const apiBase = globalThis.apiBaseUrl;
    const apiKey = globalThis.apiKey;
    if (apiBase && apiKey) {
        try {
            const res = await axios.get(
                `${apiBase}/download/ytmp4?apikey=${apiKey}&url=${encodeURIComponent(meta.url)}`,
                {
                    timeout: 25000,
                    headers: { 'User-Agent': UA }
                }
            );
            const data = res.data?.result || res.data?.data;
            const dlUrl = data?.video || data?.download || data?.url;
            if (dlUrl) {
                const candidate = {
                    videoId: meta.videoId,
                    url: meta.url,
                    title: meta.title || data.title || 'YouTube Video',
                    author: meta.author || '-',
                    duration: meta.duration || data.duration || '-',
                    thumbnail: meta.thumbnail || data.thumbnail || '',
                    quality: data.quality || `${qualityNum}p`,
                    format: 'mp4',
                    downloadUrl: dlUrl,
                    source: 'primary-api'
                };
                const saved = await trySaveCandidate(candidate);
                if (saved) {
                    return saved;
                }
                errors.push('primary-api: download URL gagal diunduh');
            }
        } catch (err) {
            errors.push(`primary-api: ${err.message}`);
        }
    }

    throw new Error(`Gagal mengunduh video dari YouTube (${errors.slice(0, 3).join(' | ')})`);
}

async function downloadViaYtMusic(videoId, fallbackMeta = {}) {
    ensureFfmpegPath();
    const ytmusic = await loadScraper('ytmusic.mjs');

    try {
        const dl = await ytmusic.download(videoId, {
            whatsapp: true,
            format: 'mp3',
            buffer: true
        });
        if (dl && dl.buffer && dl.buffer.length > 4096) {
            return {
                videoId: dl.videoId || videoId,
                title: dl.title || fallbackMeta.title || 'YouTube Music',
                artist: dl.artist || fallbackMeta.author || 'YouTube Music',
                album: fallbackMeta.album || '',
                duration: dl.duration || fallbackMeta.duration || '-',
                thumbnail: dl.thumbnail || fallbackMeta.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
                format: 'mp3',
                mimeType: 'audio/mpeg',
                filename: `${sanitizeFilename(dl.title || fallbackMeta.title, 'ytmusic')}.mp3`,
                size: dl.buffer.length,
                formattedSize: formatBytes(dl.buffer.length),
                downloadUrl: dl.downloadUrl,
                buffer: dl.buffer,
                source: 'ytmusic'
            };
        }
    } catch {
    }

    const streamInfo = await ytmusic.getAudioStream(videoId);
    if (!streamInfo || !streamInfo.url) {
        throw new Error('Stream langsung YouTube Music tidak tersedia.');
    }

    const trackMeta = await ytmusic.getTrack(videoId).catch(() => ({}));
    const res = await axios.get(streamInfo.url, {
        responseType: 'arraybuffer',
        timeout: 60000,
        headers: { 'User-Agent': UA }
    });

    let audioBuf = Buffer.from(res.data);
    let mimeType = streamInfo.mimeType?.includes('mp4') ? 'audio/mp4' : 'audio/mpeg';
    let format = mimeType === 'audio/mp4' ? 'm4a' : 'mp3';

    try {
        const { toAudio } = converter;
        const converted = await toAudio(audioBuf, format);
        if (converted && converted.length > 4096) {
            audioBuf = converted;
            mimeType = 'audio/mpeg';
            format = 'mp3';
        }
    } catch {
    }

    const title = trackMeta.title || fallbackMeta.title || 'YouTube Music';
    const artist = trackMeta.author || fallbackMeta.author || 'YouTube Music';

    return {
        videoId,
        title,
        artist,
        album: fallbackMeta.album || '',
        duration: trackMeta.duration || fallbackMeta.duration || '-',
        thumbnail: trackMeta.thumbnail || fallbackMeta.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        format,
        mimeType,
        filename: `${sanitizeFilename(title, 'ytmusic')}.${format}`,
        size: audioBuf.length,
        formattedSize: formatBytes(audioBuf.length),
        downloadUrl: streamInfo.url,
        buffer: audioBuf,
        source: 'ytmusic-stream'
    };
}

async function downloadViaNexray(meta, originalQuery = '') {
    if (meta.prefetchedAudioUrl) {
        const buf = await downloadBuffer(meta.prefetchedAudioUrl);
        if (buf) {
            return {
                title: meta.title || 'YouTube Music',
                artist: meta.author || '-',
                duration: meta.duration || '-',
                thumbnail: meta.thumbnail || '',
                downloadUrl: meta.prefetchedAudioUrl,
                buffer: buf,
                size: buf.length,
                source: 'nexray-play'
            };
        }
    }

    try {
        const res = await axios.get(`https://api.nexray.eu.cc/downloader/ytmp3?url=${encodeURIComponent(meta.url)}`, {
            timeout: 25000,
            headers: { 'User-Agent': UA }
        });
        const result = res.data?.result;
        if (res.data?.status && result?.url) {
            const buf = await downloadBuffer(result.url);
            if (buf) {
                return {
                    title: meta.title || result.title || 'YouTube Music',
                    artist: meta.author || '-',
                    duration: meta.duration || (result.duration ? formatDuration(result.duration) : '-'),
                    thumbnail: meta.thumbnail || (meta.videoId ? `https://i.ytimg.com/vi/${meta.videoId}/hqdefault.jpg` : ''),
                    downloadUrl: result.url,
                    buffer: buf,
                    size: buf.length,
                    source: 'nexray'
                };
            }
        }
    } catch {
    }

    const fallbackQuery = originalQuery && !isYoutubeUrl(originalQuery)
        ? originalQuery
        : `${meta.author ? `${meta.author} ` : ''}${meta.title || ''}`.trim();

    if (fallbackQuery) {
        const res = await axios.get(`https://api.nexray.eu.cc/downloader/ytplay?q=${encodeURIComponent(fallbackQuery)}`, {
            timeout: 25000,
            headers: { 'User-Agent': UA }
        });
        const result = res.data?.result;
        if (res.data?.status && result?.download_url) {
            const buf = await downloadBuffer(result.download_url);
            if (buf) {
                return {
                    title: meta.title || result.title || 'YouTube Music',
                    artist: meta.author || result.channel || '-',
                    duration: meta.duration || result.duration || formatDuration(result.seconds),
                    thumbnail: meta.thumbnail || result.thumbnail || '',
                    downloadUrl: result.download_url,
                    buffer: buf,
                    size: buf.length,
                    source: 'nexray-play'
                };
            }
        }
    }

    throw new Error('Nexray tidak mengembalikan file MP3 valid');
}

async function downloadViaAnabotAudio(meta) {
    const anabot = await requestAnabot('ytmp3', { url: meta.url });
    const dlUrl = anabot?.urls;
    if (!dlUrl) {
        throw new Error('Anabot tidak mengembalikan URL audio');
    }
    const buf = await downloadBuffer(dlUrl);
    if (!buf) {
        throw new Error('Gagal mengunduh buffer audio dari Anabot');
    }
    const anabotMeta = anabot.metadata || {};
    return {
        title: meta.title || anabotMeta.title || 'YouTube Music',
        artist: meta.author || anabotMeta.channel || anabotMeta.uploader || '-',
        duration: meta.duration || (anabotMeta.duration ? formatDuration(anabotMeta.duration) : '-'),
        thumbnail: meta.thumbnail || anabotMeta.thumbnail || '',
        downloadUrl: dlUrl,
        buffer: buf,
        size: buf.length,
        source: 'anabot'
    };
}

async function downloadYtMp3(queryOrUrl, preferMusic = false, options = {}) {
    const cleaned = String(queryOrUrl || '').trim();
    const meta = await resolveYoutubeTarget(cleaned, preferMusic);
    const errors = [];

    try {
        const dl = await ytdlp.downloadAudioToFile(meta.url, {
            maxDurationSec: Number(options?.maxDurationSec) || 0,
            maxFilesize: options?.maxFilesize || '180M'
        });
        if (dl && dl.filePath && fs.existsSync(dl.filePath) && fs.statSync(dl.filePath).size >= 4096) {
            const stat = fs.statSync(dl.filePath);
            const title = meta.title || dl.title || 'YouTube Audio';
            const artist = meta.author || dl.author || '-';
            const thumbnail = meta.thumbnail || dl.thumbnail || (meta.videoId ? `https://i.ytimg.com/vi/${meta.videoId}/hqdefault.jpg` : '');
            const thumbnailBuffer = await fetchThumbnailBuffer(thumbnail, meta.videoId);

            let buffer = null;
            let filePath = dl.filePath;
            if (stat.size <= 57671680) {
                buffer = fs.readFileSync(dl.filePath);
                ytdlp.cleanupFile(dl.filePath);
                filePath = '';
            }

            return {
                videoId: meta.videoId,
                url: meta.url,
                title,
                artist,
                album: meta.album || '',
                duration: meta.duration || dl.duration || '-',
                views: meta.views || '',
                ago: meta.ago || '',
                thumbnail,
                thumbnailBuffer,
                format: 'mp3',
                mimeType: 'audio/mpeg',
                filename: `${sanitizeFilename(title, 'ytmusic')}.mp3`,
                size: stat.size,
                formattedSize: formatBytes(stat.size),
                downloadUrl: meta.url,
                buffer,
                filePath,
                source: 'yt-dlp',
                isFallback: false,
                fallbackNotice: ''
            };
        }
    } catch (err) {
        errors.push(`yt-dlp: ${err.message}`);
    }

    try {
        const res = await downloadViaNexray(meta, cleaned);
        const thumbnailBuffer = await fetchThumbnailBuffer(res.thumbnail, meta.videoId);
        return {
            videoId: meta.videoId,
            url: meta.url,
            title: res.title,
            artist: res.artist,
            album: meta.album || '',
            duration: res.duration,
            views: meta.views || '',
            ago: meta.ago || '',
            thumbnail: res.thumbnail,
            thumbnailBuffer,
            format: 'mp3',
            mimeType: 'audio/mpeg',
            filename: `${sanitizeFilename(res.title, 'ytmusic')}.mp3`,
            size: res.size,
            formattedSize: formatBytes(res.size),
            downloadUrl: res.downloadUrl,
            buffer: res.buffer,
            source: res.source,
            isFallback: false,
            fallbackNotice: ''
        };
    } catch (err) {
        errors.push(`nexray: ${err.message}`);
    }

    try {
        const res = await downloadViaAnabotAudio(meta);
        const thumbnailBuffer = await fetchThumbnailBuffer(res.thumbnail, meta.videoId);
        return {
            videoId: meta.videoId,
            url: meta.url,
            title: res.title,
            artist: res.artist,
            album: meta.album || '',
            duration: res.duration,
            views: meta.views || '',
            ago: meta.ago || '',
            thumbnail: res.thumbnail,
            thumbnailBuffer,
            format: 'mp3',
            mimeType: 'audio/mpeg',
            filename: `${sanitizeFilename(res.title, 'ytmusic')}.mp3`,
            size: res.size,
            formattedSize: formatBytes(res.size),
            downloadUrl: res.downloadUrl,
            buffer: res.buffer,
            source: res.source,
            isFallback: true,
            fallbackNotice: ''
        };
    } catch (err) {
        errors.push(`anabot: ${err.message}`);
    }

    if (meta.videoId) {
        try {
            const res = await downloadViaYtMusic(meta.videoId, meta);
            const thumbnailBuffer = await fetchThumbnailBuffer(res.thumbnail, meta.videoId);
            return {
                ...res,
                isFallback: false,
                fallbackNotice: '',
                thumbnailBuffer,
                url: meta.url,
                views: meta.views || '',
                ago: meta.ago || ''
            };
        } catch (err) {
            errors.push(`ytmusic: ${err.message}`);
        }
    }

    try {
        const vidmate = await loadScraper('vidmate.mjs');
        const parsed = await vidmate.parseMedia(meta.url);
        const audio = (parsed.audios || []).find(item => item.downloadUrl);
        if (audio) {
            const buf = await downloadBuffer(audio.downloadUrl, { Referer: 'https://vidssave.com/' });
            if (buf) {
                const title = meta.title || parsed.title || 'YouTube Audio';
                const thumbnail = meta.thumbnail || parsed.thumbnail || '';
                const thumbnailBuffer = await fetchThumbnailBuffer(thumbnail, meta.videoId);
                return {
                    videoId: meta.videoId,
                    url: meta.url,
                    title,
                    artist: meta.author || '-',
                    album: meta.album || '',
                    duration: meta.duration || (parsed.duration ? formatDuration(parsed.duration) : '-'),
                    views: meta.views || '',
                    ago: meta.ago || '',
                    thumbnail,
                    thumbnailBuffer,
                    format: audio.format || 'mp3',
                    mimeType: (audio.format || '').includes('m4a') ? 'audio/mp4' : 'audio/mpeg',
                    filename: `${sanitizeFilename(title, 'youtube')}.${audio.format || 'mp3'}`,
                    size: buf.length,
                    formattedSize: formatBytes(buf.length),
                    downloadUrl: audio.downloadUrl,
                    buffer: buf,
                    source: 'vidmate',
                    isFallback: true,
                    fallbackNotice: ''
                };
            }
        }
    } catch (err) {
        errors.push(`vidmate: ${err.message}`);
    }

    try {
        const vidssave = await loadScraper('vidssave.mjs');
        const parsed = await vidssave.parse(meta.url);
        const audio = (parsed.resources || []).find(item => item.type === 'audio' && item.resource_content);
        if (audio) {
            const resolved = await vidssave.resolveDownloadUrl(audio.resource_content, { outputFormat: 'mp3' });
            const dlUrl = resolved?.direct_url || resolved?.download_link;
            const buf = (await downloadBuffer(dlUrl, { Referer: 'https://vidssave.com/' }))
                || (await downloadBuffer(resolved?.download_link, { Referer: 'https://vidssave.com/' }));
            if (buf) {
                const title = meta.title || parsed.title || 'YouTube Audio';
                const thumbnail = meta.thumbnail || parsed.thumbnail || '';
                const thumbnailBuffer = await fetchThumbnailBuffer(thumbnail, meta.videoId);
                return {
                    videoId: meta.videoId,
                    url: meta.url,
                    title,
                    artist: meta.author || '-',
                    album: meta.album || '',
                    duration: meta.duration || (parsed.duration ? formatDuration(parsed.duration) : '-'),
                    views: meta.views || '',
                    ago: meta.ago || '',
                    thumbnail,
                    thumbnailBuffer,
                    format: 'mp3',
                    mimeType: 'audio/mpeg',
                    filename: `${sanitizeFilename(title, 'youtube')}.mp3`,
                    size: buf.length,
                    formattedSize: formatBytes(buf.length),
                    downloadUrl: dlUrl,
                    buffer: buf,
                    source: 'vidssave',
                    isFallback: true,
                    fallbackNotice: ''
                };
            }
        }
    } catch (err) {
        errors.push(`vidssave: ${err.message}`);
    }

    const apiBase = globalThis.apiBaseUrl;
    const apiKey = globalThis.apiKey;
    if (apiBase && apiKey) {
        try {
            const res = await axios.get(
                `${apiBase}/download/ytmp3?apikey=${apiKey}&url=${encodeURIComponent(meta.url)}`,
                {
                    timeout: 25000,
                    headers: { 'User-Agent': UA }
                }
            );
            const data = res.data?.result || res.data?.data;
            const dlUrl = data?.audio || data?.download;
            if (dlUrl) {
                const buf = await downloadBuffer(dlUrl);
                if (buf) {
                    const title = meta.title || data.title || 'YouTube Audio';
                    const thumbnail = meta.thumbnail || data.thumbnail || '';
                    const thumbnailBuffer = await fetchThumbnailBuffer(thumbnail, meta.videoId);
                    return {
                        videoId: meta.videoId,
                        url: meta.url,
                        title,
                        artist: meta.author || '-',
                        album: meta.album || '',
                        duration: meta.duration || data.duration || '-',
                        views: meta.views || '',
                        ago: meta.ago || '',
                        thumbnail,
                        thumbnailBuffer,
                        format: 'mp3',
                        mimeType: 'audio/mpeg',
                        filename: `${sanitizeFilename(title, 'youtube')}.mp3`,
                        size: buf.length,
                        formattedSize: formatBytes(buf.length),
                        downloadUrl: dlUrl,
                        buffer: buf,
                        source: 'primary-api',
                        isFallback: true,
                        fallbackNotice: ''
                    };
                }
            }
        } catch (err) {
            errors.push(`primary-api: ${err.message}`);
        }
    }

    throw new Error(`Semua server YouTube MP3 sedang sibuk (${errors.join(' | ')})`);
}

async function getYtMusicAudio(queryOrUrl) {
    return downloadYtMp3(queryOrUrl, true);
}

async function searchYtMusic(query, filter = 'songs', limit = 8) {
    const ytmusic = await loadScraper('ytmusic.mjs');
    const res = await ytmusic.search(String(query || '').trim(), { filter });
    const rawList = Array.isArray(res)
        ? res
        : res?.[filter] || res?.songs || res?.results || [];

    return rawList.slice(0, limit).map((item, idx) => {
        const artist = Array.isArray(item.artists)
            ? item.artists.map(a => a.name || a).filter(Boolean).join(', ')
            : item.artist || item.subtitle || '-';
        return {
            index: idx + 1,
            videoId: item.videoId || null,
            browseId: item.browseId || null,
            title: item.title || item.name || '-',
            artist: artist || '-',
            album: item.album?.name || item.album || '',
            duration: item.duration || '-',
            thumbnail: item.thumbnail || (item.videoId ? `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg` : ''),
            url: item.videoId ? `https://music.youtube.com/watch?v=${item.videoId}` : ''
        };
    });
}

async function getYtMusicLyrics(queryOrUrl) {
    const meta = await resolveYoutubeTarget(queryOrUrl, true);
    if (!meta.videoId) {
        throw new Error('Lagu tidak ditemukan di YouTube Music.');
    }

    const ytmusic = await loadScraper('ytmusic.mjs');
    const [trackMeta, lyricsData] = await Promise.all([
        ytmusic.getTrack(meta.videoId).catch(() => ({})),
        ytmusic.getLyrics(meta.videoId)
    ]);

    return {
        videoId: meta.videoId,
        title: trackMeta.title || meta.title || '-',
        artist: trackMeta.author || meta.author || '-',
        thumbnail: trackMeta.thumbnail || meta.thumbnail || '',
        lyrics: lyricsData?.lyrics || '',
        source: lyricsData?.source || 'YouTube Music'
    };
}

export default {
    isYoutubeUrl,
    extractYoutubeUrl,
    extractVideoId,
    resolveYoutubeTarget,
    downloadUrlToFile,
    downloadYtMp4,
    downloadYtMp4ToFile,
    downloadYtMp3,
    getYtMusicAudio,
    searchYtMusic,
    getYtMusicLyrics
};
