/**
 * lib/play_service.js — Reliable YouTube Search & Audio/Video Downloader for Furina MD
 * - Provider utama (baru): scrape/youtube-codeku.js (Codeku 4cn70c,
 *   search Innertube youtube.com + downloader cnv/y2mate) untuk
 *   .play, .ytmp3, .ytmp4, dan .ytsearch. Provider lama tetap fallback.
 * - Supports both song titles and YouTube URLs (youtube.com, youtu.be, music.youtube.com, shorts)
 * - Evaluates existing Savetube + Invidious + verified Azbry fallback
 * - Validates real audio/video magic bytes (never sends HTML error pages or 0-byte files)
 * - Auto-converts non-MP3 streams to WhatsApp-compatible audio/mpeg via ffmpeg-static / @ffmpeg-installer/ffmpeg
 * - Strict timeouts & temp file cleanup inside FURINA UPDATE V19/temp/
 */
'use strict'

const axios = require('axios')
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')
const { execFile } = require('child_process')
const { promisify } = require('util')
const yts = require('yt-search')

const execFileAsync = promisify(execFile)
const TEMP_DIR = path.resolve(__dirname, '..', 'temp')
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

let ffmpegBin = 'ffmpeg'
try {
  const inst = require('@ffmpeg-installer/ffmpeg')
  if (inst && inst.path && fs.existsSync(inst.path)) ffmpegBin = inst.path
} catch {}
if (ffmpegBin === 'ffmpeg') {
  try {
    const fsBin = require('ffmpeg-static')
    if (fsBin && fs.existsSync(fsBin)) ffmpegBin = fsBin
  } catch {}
}

function ensureTempDir() {
  if (!fs.existsSync(TEMP_DIR)) fs.mkdirSync(TEMP_DIR, { recursive: true })
}

function extractVideoId(input) {
  const str = String(input || '').trim()
  const m = str.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i)
  return m ? m[1] : null
}

function isYoutubeUrl(input) {
  return Boolean(extractVideoId(input))
}

function formatViews(n) {
  if (typeof n === 'string') return n || '0'
  const num = Number(n) || 0
  if (num >= 1e6) return (num / 1e6).toFixed(1) + 'M'
  if (num >= 1e3) return (num / 1e3).toFixed(1) + 'K'
  return String(num)
}

async function searchYoutube(query) {
  const q = String(query || '').trim()
  if (!q) throw new Error('Judul lagu atau URL YouTube kosong')

  const videoId = extractVideoId(q)
  if (videoId) {
    try {
      const info = await yts({ videoId })
      if (info && info.title) {
        return {
          videoId: info.videoId || videoId,
          title: info.title,
          url: info.url || `https://www.youtube.com/watch?v=${videoId}`,
          thumbnail: info.thumbnail || info.image || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
          duration: info.timestamp || info.duration?.timestamp || '-',
          seconds: Number(info.seconds || info.duration?.seconds || 0),
          views: formatViews(info.views),
          author: info.author?.name || 'YouTube'
        }
      }
    } catch {}
    return {
      videoId,
      title: `YouTube Video (${videoId})`,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      duration: '-',
      seconds: 0,
      views: '-',
      author: 'YouTube'
    }
  }

  // Provider utama: YouTube search Codeku (Innertube). Fallback yt-search di bawah.
  try {
    const list = await searchYoutubeList(q, 1)
    if (list.length) return list[0]
  } catch (e) {
    console.error('[PLAY] search Codeku gagal, fallback yt-search:', e.message)
  }

  const res = await yts(q)
  const vid = res?.videos?.[0]
  if (!vid) throw new Error(`Lagu "${q}" tidak ditemukan di YouTube.`)
  return {
    videoId: vid.videoId || extractVideoId(vid.url) || '',
    title: vid.title || q,
    url: vid.url,
    thumbnail: vid.thumbnail || vid.image || '',
    duration: vid.timestamp || vid.duration?.timestamp || '-',
    seconds: Number(vid.seconds || vid.duration?.seconds || 0),
    views: formatViews(vid.views),
    author: vid.author?.name || 'YouTube'
  }
}

async function searchYoutubeList(query, limit = 10) {
  const q = String(query || '').trim()
  if (!q) throw new Error('Kata kunci pencarian YouTube kosong')
  const ytCodeku = require('../scrape/youtube-codeku')
  const data = await ytCodeku.search(q)
  const results = Array.isArray(data?.results) ? data.results : []
  return results.slice(0, Math.max(1, limit)).map(v => ({
    videoId: v.videoId || extractVideoId(v.url) || '',
    title: v.title || q,
    url: v.url || `https://www.youtube.com/watch?v=${v.videoId}`,
    thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
    duration: v.duration || '-',
    seconds: 0,
    views: v.views || '-',
    author: v.channel?.name || 'YouTube',
    published: v.published || ''
  }))
}

function detectAudioFormat(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 1024) return null
  if (buf.subarray(0, 3).toString() === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return { ext: 'mp3', mime: 'audio/mpeg' }
  }
  if (buf.subarray(4, 8).toString() === 'ftyp') return { ext: 'm4a', mime: 'audio/mp4' }
  if (buf.subarray(0, 4).toString() === 'OggS') return { ext: 'ogg', mime: 'audio/ogg' }
  if (buf.subarray(0, 4).toString() === 'RIFF') return { ext: 'wav', mime: 'audio/wav' }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: 'webm', mime: 'audio/webm' }
  }
  return null
}


// Download buffer besar per potongan Range. Server googlevideo sering
// memutus download sekali jalan (stream aborted), potongan 8MB jauh
// lebih stabil dan bisa di-retry per potongan.
async function downloadBufferChunked(url, { maxBytes = 100 * 1024 * 1024, timeoutMs = 180000, ua = UA } = {}) {
  const chunkSize = 8 * 1024 * 1024
  const chunks = []
  let downloaded = 0
  let total = null

  while (total === null || downloaded < total) {
    const end = downloaded + chunkSize - 1
    let lastErr = null
    let done = false
    for (let attempt = 0; attempt < 3 && !done; attempt++) {
      try {
        const res = await fetch(url, {
          signal: AbortSignal.timeout(Math.min(timeoutMs, 90000)),
          headers: {
            'User-Agent': ua,
            Accept: '*/*',
            Range: `bytes=${downloaded}-${end}`
          }
        })
        if (res.status === 416) { total = downloaded; done = true; break }
        if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status}`)
        const range = res.headers.get('content-range')
        const m = range && range.match(/\/(\d+)\s*$/)
        if (m) total = Number(m[1])
        const buf = Buffer.from(await res.arrayBuffer())
        if (!buf.length) { total = downloaded; done = true; break }
        chunks.push(buf)
        downloaded += buf.length
        if (downloaded > maxBytes) throw new Error(`File melebihi batas ${Math.round(maxBytes / 1048576)}MB`)
        if (total === null && buf.length < chunkSize) total = downloaded
        done = true
      } catch (e) {
        lastErr = e
        if (/melebihi batas/.test(e.message)) throw e
        console.error(`[YT] potongan download ${downloaded} gagal (percobaan ${attempt + 1}):`, e.message)
      }
    }
    if (!done) throw lastErr || new Error('Download potongan gagal')
  }
  return Buffer.concat(chunks)
}

async function downloadAndValidateAudio(url, extraHeaders = {}) {
  let buf
  let ct = ''
  if (/googlevideo\.com/i.test(url)) {
    buf = await downloadBufferChunked(url, { maxBytes: 60 * 1024 * 1024, ua: extraHeaders['User-Agent'] || UA })
  } else {
    const res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 90000,
      maxRedirects: 5,
      maxContentLength: 60 * 1024 * 1024,
      headers: { 'User-Agent': UA, Accept: '*/*', ...extraHeaders },
      validateStatus: (s) => s >= 200 && s < 300
    })
    buf = Buffer.from(res.data)
    ct = String(res.headers['content-type'] || '').toLowerCase()
  }
  if (buf.length < 16 * 1024 || ct.includes('text/html') || ct.includes('application/json')) {
    throw new Error('Respons bukan file audio valid (kosong/HTML)')
  }
  const detected = detectAudioFormat(buf)
  if (!detected && !ct.startsWith('audio/')) {
    throw new Error('Format audio tidak dikenali')
  }
  return {
    buffer: buf,
    ext: detected?.ext || 'mp3',
    mimetype: detected?.mime || 'audio/mpeg'
  }
}

async function convertBufferToMp3(buffer, inExt = 'webm', bitrate = '128k') {
  ensureTempDir()
  const id = crypto.randomBytes(6).toString('hex')
  const safeExt = String(inExt || 'webm').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'webm'
  const inFile = path.join(TEMP_DIR, `play_in_${id}.${safeExt}`)
  const outFile = path.join(TEMP_DIR, `play_out_${id}.mp3`)
  try {
    fs.writeFileSync(inFile, buffer)
    await execFileAsync(ffmpegBin, [
      '-y', '-i', inFile,
      '-vn', '-c:a', 'libmp3lame', '-b:a', bitrate, '-ar', '44100',
      outFile
    ], { timeout: 90000 })
    const out = fs.readFileSync(outFile)
    if (out.length < 8 * 1024) throw new Error('Hasil konversi MP3 kosong')
    return out
  } finally {
    try { fs.unlinkSync(inFile) } catch {}
    try { fs.unlinkSync(outFile) } catch {}
  }
}

function findUrlInObject(data, depth = 0) {
  if (!data || depth > 6) return null
  if (typeof data === 'string') {
    return /^https?:\/\/.+/i.test(data) ? data : null
  }
  if (Array.isArray(data)) {
    for (const item of data) {
      const f = findUrlInObject(item, depth + 1)
      if (f) return f
    }
    return null
  }
  if (typeof data !== 'object') return null
  for (const key of ['downloadUrl', 'download', 'audioUrl', 'audio_url', 'mp3', 'url', 'link']) {
    if (data[key]) {
      const f = findUrlInObject(data[key], depth + 1)
      if (f) return f
    }
  }
  for (const val of Object.values(data)) {
    const f = findUrlInObject(val, depth + 1)
    if (f) return f
  }
  return null
}

function normalizeAudioQuality(q) {
  const num = String(q || '128').replace(/[^0-9]/g, '')
  if (['64', '96', '128', '192', '256', '320'].includes(num)) return num
  return '128'
}


// Provider Innertube langsung (client ANDROID_VR): mengambil stream URL asli
// dari youtubei/v1/player tanpa converter pihak ketiga. Terbukti mengembalikan
// format gabungan 360p + adaptif 144p-1080p (avc1) + audio m4a.
async function fetchPlayerFormatsList(videoId) {
  const ytCodeku = require('../scrape/youtube-codeku')
  const key = ytCodeku.innertubeKey
  if (!key) throw new Error('Kunci Innertube tidak tersedia')

  // Beberapa client bergantian: satu client bisa kena cek bot
  // (LOGIN_REQUIRED) untuk video tertentu, client lain biasanya tembus.
  const clients = [
    {
      name: 'ANDROID_VR',
      client: { clientName: 'ANDROID_VR', clientVersion: '1.62.27', deviceMake: 'Oculus', deviceModel: 'Quest 3', androidSdkVersion: 32, hl: 'en', gl: 'US' },
      ua: 'com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 12L; Quest 3) gzip'
    },
    {
      name: 'IOS',
      client: { clientName: 'IOS', clientVersion: '20.10.4', deviceMake: 'Apple', deviceModel: 'iPhone16,2', osName: 'iPhone', osVersion: '18.3.2.22D82', hl: 'en', gl: 'US' },
      ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)'
    },
    {
      name: 'ANDROID',
      client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 35, osName: 'Android', osVersion: '15', hl: 'en', gl: 'US' },
      ua: 'com.google.android.youtube/20.10.38 (Linux; U; Android 15; SM-S928B) gzip'
    }
  ]

  const errors = []
  const successes = []
  for (const c of clients) {
    try {
      const res = await axios.post(
        `https://www.youtube.com/youtubei/v1/player?key=${key}&prettyPrint=false`,
        { context: { client: c.client }, videoId },
        {
          timeout: 30000,
          headers: { 'Content-Type': 'application/json', 'User-Agent': c.ua },
          validateStatus: () => true
        }
      )
      const data = res.data || {}
      const status = data.playabilityStatus?.status
      if (res.status !== 200 || status !== 'OK') {
        throw new Error(`HTTP ${res.status} ${status || ''} ${data.playabilityStatus?.reason || ''}`.trim())
      }
      const formats = [
        ...(data.streamingData?.formats || []),
        ...(data.streamingData?.adaptiveFormats || [])
      ].filter((f) => f.url)
      if (!formats.length) throw new Error('tidak mengembalikan stream URL')
      successes.push({ formats, title: data.videoDetails?.title || '', ua: c.ua, client: c.name })
    } catch (e) {
      errors.push(`${c.name}: ${e.message}`)
      console.error(`[YT] Innertube client ${c.name} gagal:`, e.message)
    }
  }
  if (!successes.length) {
    throw new Error(`Innertube player gagal (${errors.join(' | ')})`)
  }
  return successes
}

async function fetchPlayerFormats(videoId) {
  const list = await fetchPlayerFormatsList(videoId)
  return list[0]
}

function pickAudioFormat(formats) {
  const audios = formats
    .filter((f) => String(f.mimeType || '').startsWith('audio/mp4'))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))
  return audios[0] || formats.filter((f) => String(f.mimeType || '').startsWith('audio/'))
    .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))[0] || null
}

async function tryInnertubeAudio(url) {
  const videoId = extractVideoId(url)
  if (!videoId) throw new Error('Video ID YouTube tidak valid')
  const list = await fetchPlayerFormatsList(videoId)
  const errors = []
  for (const { formats, ua, client } of list) {
    const audio = pickAudioFormat(formats)
    if (!audio) continue
    try {
      return await downloadAndValidateAudio(audio.url, { 'User-Agent': ua })
    } catch (e) {
      errors.push(`${client}: ${e.message}`)
      console.error(`[YT] download audio Innertube ${client} gagal:`, e.message)
    }
  }
  throw new Error(`Download audio Innertube gagal (${errors.join(' | ') || 'tidak ada format audio'})`)
}

async function muxVideoAudio(videoBuffer, audioBuffer) {
  ensureTempDir()
  const id = crypto.randomBytes(6).toString('hex')
  const vFile = path.join(TEMP_DIR, `ytmux_v_${id}.mp4`)
  const aFile = path.join(TEMP_DIR, `ytmux_a_${id}.m4a`)
  const outFile = path.join(TEMP_DIR, `ytmux_out_${id}.mp4`)
  try {
    fs.writeFileSync(vFile, videoBuffer)
    fs.writeFileSync(aFile, audioBuffer)
    await execFileAsync(ffmpegBin, [
      '-y', '-i', vFile, '-i', aFile,
      '-map', '0:v:0', '-map', '1:a:0',
      '-c', 'copy', '-movflags', '+faststart', '-shortest',
      outFile
    ], { timeout: 180000 })
    const out = fs.readFileSync(outFile)
    if (!detectVideoFormat(out)) throw new Error('Hasil mux video+audio tidak valid')
    return out
  } finally {
    try { fs.unlinkSync(vFile) } catch {}
    try { fs.unlinkSync(aFile) } catch {}
    try { fs.unlinkSync(outFile) } catch {}
  }
}

async function tryInnertubeVideo(url, quality) {
  const videoId = extractVideoId(url)
  if (!videoId) throw new Error('Video ID YouTube tidak valid')
  const { formats, ua } = await fetchPlayerFormats(videoId)

  // Kualitas dihitung dari sisi pendek: Shorts 360x640 adalah 360p,
  // bukan 640p. Tanpa ini video vertikal selalu turun resolusi.
  const qOf = (f) => Math.min(f.width || f.height || 0, f.height || f.width || 0)

  // 360p ke bawah: format gabungan (video+audio) langsung, tanpa mux.
  const muxed = formats
    .filter((f) => f.height && f.audioQuality && String(f.mimeType || '').startsWith('video/mp4'))
    .sort((a, b) => qOf(b) - qOf(a))
  if (quality <= 360 && muxed.length && qOf(muxed[0]) >= Math.min(quality, 360)) {
    const chosen = muxed.find((f) => qOf(f) <= quality) || muxed[muxed.length - 1]
    if (qOf(chosen) >= quality || quality <= 240) {
      return await downloadAndValidateVideo(chosen.url, { 'User-Agent': ua })
    }
  }

  // Selain itu: video adaptif avc1 (paling kompatibel WhatsApp) + audio m4a, dimux.
  const videos = formats
    .filter((f) => f.height && !f.audioQuality && String(f.mimeType || '').startsWith('video/mp4'))
    .sort((a, b) => qOf(b) - qOf(a))
  const video = videos.find((f) => qOf(f) <= quality) || videos[videos.length - 1]
  if (!video) throw new Error('Innertube tidak punya format video mp4')
  const audio = pickAudioFormat(formats)
  if (!audio) throw new Error('Innertube tidak punya format audio')

  const estBytes = Number(video.contentLength || 0) + Number(audio.contentLength || 0)
  if (estBytes > 100 * 1024 * 1024) {
    throw new Error(`Ukuran video ${quality}p sekitar ${Math.round(estBytes / 1048576)}MB, terlalu besar untuk WhatsApp. Pilih resolusi lebih rendah.`)
  }

  const [vDl, aDl] = await Promise.all([
    downloadAndValidateVideo(video.url, { 'User-Agent': ua }),
    downloadAndValidateAudio(audio.url, { 'User-Agent': ua })
  ])
  const buffer = await muxVideoAudio(vDl.buffer, aDl.buffer)
  return { buffer, ext: 'mp4', mimetype: 'video/mp4' }
}

// Provider utama (baru): YouTube downloader Codeku (cnv/y2mate), satu format saja
// memakai getKey()+convert() dari scrape/youtube-codeku.js.
async function tryCodekuAudio(url, quality = '128') {
  const ytCodeku = require('../scrape/youtube-codeku')
  const videoId = ytCodeku.extractVideoId(url) || extractVideoId(url)
  if (!videoId) throw new Error('Video ID YouTube tidak valid')
  const bitrate = [320, 256, 128].includes(Number(quality)) ? Number(quality) : 128
  const key = await ytCodeku.getKey(videoId)
  if (!key) throw new Error('Codeku/cnv tidak mengembalikan kunci konverter')
  const { url: dlUrl } = await ytCodeku.convert(key, videoId, 'mp3', 720, bitrate)
  if (!dlUrl) throw new Error('Codeku/cnv tidak mengembalikan URL audio')
  return await downloadAndValidateAudio(dlUrl)
}

// Provider 1: Existing Savetube + Invidious (repaired_scrapers)
async function tryRepairedScraperAudio(url, quality = '128') {
  const { scrapeYtmp3 } = require('../scrape/repaired_scrapers')
  const q = normalizeAudioQuality(quality)
  const res = await scrapeYtmp3(url, q)
  if (!res?.downloadUrl) throw new Error('Savetube/Invidious tidak mengembalikan URL audio')
  return await downloadAndValidateAudio(res.downloadUrl)
}

// Provider 2: Verified Azbry ytplay2 (from Mornye play.js)
async function tryAzbryAudio(url) {
  const { data } = await axios.get('https://api.azbry.com/api/download/ytplay2', {
    params: { q: url },
    timeout: 60000,
    headers: { 'User-Agent': UA }
  })
  if (data?.status === false) throw new Error(data.message || 'Azbry API error')
  const dlUrl = findUrlInObject(data)
  if (!dlUrl) throw new Error('Azbry tidak mengembalikan URL audio')
  return await downloadAndValidateAudio(dlUrl)
}

// Provider 3: Existing ytconvert.org with bounded polling (never infinite!)
async function tryYtConvertAudio(url, bitrate = '128k') {
  const headers = {
    'User-Agent': UA,
    'Content-Type': 'application/json',
    Origin: 'https://ytconvert.org',
    Referer: 'https://ytconvert.org/'
  }
  const init = await axios.post('https://hub.ytconvert.org/api/download', {
    url,
    os: 'linux',
    output: { type: 'audio', format: 'mp3', bitrate }
  }, { headers, timeout: 30000 })

  const statusUrl = init.data?.statusUrl
  if (!statusUrl) throw new Error('ytconvert gagal inisialisasi')

  for (let i = 0; i < 25; i++) {
    await new Promise(r => setTimeout(r, 2000))
    const st = await axios.get(statusUrl, { headers, timeout: 15000 })
    if (st.data?.status === 'completed' && st.data?.downloadUrl) {
      return await downloadAndValidateAudio(st.data.downloadUrl)
    }
    if (st.data?.status === 'failed' || st.data?.status === 'error') {
      throw new Error(st.data.message || 'ytconvert gagal')
    }
  }
  throw new Error('ytconvert polling timeout')
}

async function downloadAudio(queryOrUrl, options = {}) {
  const quality = normalizeAudioQuality(options.quality || '128')
  const meta = await searchYoutube(queryOrUrl)
  const errors = []

  const providers = [
    ['Innertube', () => tryInnertubeAudio(meta.url)],
    ['Codeku/YouTube', () => tryCodekuAudio(meta.url, quality)],
    ['Savetube/Invidious', () => tryRepairedScraperAudio(meta.url, quality)],
    ['Azbry', () => tryAzbryAudio(meta.url)],
    ['YTConvert', () => tryYtConvertAudio(meta.url, `${quality}k`)]
  ]

  for (const [name, fn] of providers) {
    try {
      const dl = await fn()
      let buffer = dl.buffer
      let mimetype = dl.mimetype

      // Ensure WhatsApp-compatible audio/mpeg if source is webm/ogg/m4a
      if (dl.ext !== 'mp3') {
        try {
          buffer = await convertBufferToMp3(dl.buffer, dl.ext, `${quality}k`)
          mimetype = 'audio/mpeg'
        } catch {}
      }

      const safeTitle = meta.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 90)
      return {
        meta,
        buffer,
        mimetype: mimetype === 'audio/mpeg' ? 'audio/mpeg' : mimetype,
        fileName: `${safeTitle}.${mimetype === 'audio/mpeg' ? 'mp3' : dl.ext}`,
        provider: name
      }
    } catch (e) {
      errors.push(`${name}: ${e.message}`)
      console.error(`[PLAY] provider audio ${name} gagal:`, e.message)
    }
  }

  throw new Error(`Gagal mengunduh audio (${errors.join(' | ')})`)
}

function detectVideoFormat(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16 * 1024) return null
  if (buf.subarray(4, 8).toString() === 'ftyp') return { ext: 'mp4', mime: 'video/mp4' }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: 'webm', mime: 'video/webm' }
  }
  return null
}

async function downloadAndValidateVideo(url, extraHeaders = {}) {
  let buf
  let ct = ''
  if (/googlevideo\.com/i.test(url)) {
    buf = await downloadBufferChunked(url, { maxBytes: 100 * 1024 * 1024, ua: extraHeaders['User-Agent'] || UA })
  } else {
    const res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 180000,
      maxRedirects: 5,
      maxContentLength: 100 * 1024 * 1024,
      headers: { 'User-Agent': UA, Accept: '*/*', ...extraHeaders },
      validateStatus: (st) => st >= 200 && st < 300
    })
    buf = Buffer.from(res.data)
    ct = String(res.headers['content-type'] || '').toLowerCase()
  }
  if (buf.length < 16 * 1024 || ct.includes('text/html') || ct.includes('application/json')) {
    throw new Error('Respons bukan file video valid (kosong/HTML)')
  }
  const detected = detectVideoFormat(buf)
  if (!detected) throw new Error('Format video tidak dikenali (bukan MP4/WebM valid)')
  return { buffer: buf, ext: detected.ext, mimetype: detected.mime }
}

// Remux ke MP4 faststart supaya bisa diputar di WhatsApp; bila gagal, buffer asli dipakai.
async function remuxToFaststartMp4(buffer, inExt = 'mp4') {
  ensureTempDir()
  const id = crypto.randomBytes(6).toString('hex')
  const safeExt = String(inExt || 'mp4').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'mp4'
  const inFile = path.join(TEMP_DIR, `ytmp4_in_${id}.${safeExt}`)
  const outFile = path.join(TEMP_DIR, `ytmp4_out_${id}.mp4`)
  try {
    fs.writeFileSync(inFile, buffer)
    await execFileAsync(ffmpegBin, [
      '-y', '-i', inFile,
      '-c', 'copy', '-movflags', '+faststart',
      outFile
    ], { timeout: 120000 })
    const out = fs.readFileSync(outFile)
    if (!detectVideoFormat(out)) throw new Error('Hasil remux MP4 tidak valid')
    return out
  } finally {
    try { fs.unlinkSync(inFile) } catch {}
    try { fs.unlinkSync(outFile) } catch {}
  }
}

const VIDEO_QUALITIES = [1080, 720, 480, 360, 240, 144]

function normalizeVideoQuality(q) {
  const num = Number(String(q || '360').replace(/[^0-9]/g, ''))
  if (VIDEO_QUALITIES.includes(num)) return num
  if (num > 720) return 1080
  if (num > 360) return 720
  if (num > 240) return 360
  if (num > 144) return 240
  return 144
}

// Provider utama video: Codeku/cnv. Fallback: fitur/youtubedl lama.
async function tryCodekuVideo(url, quality) {
  const ytCodeku = require('../scrape/youtube-codeku')
  const videoId = ytCodeku.extractVideoId(url) || extractVideoId(url)
  if (!videoId) throw new Error('Video ID YouTube tidak valid')
  const key = await ytCodeku.getKey(videoId)
  if (!key) throw new Error('Codeku/cnv tidak mengembalikan kunci konverter')
  const { url: dlUrl } = await ytCodeku.convert(key, videoId, 'mp4', quality, 128)
  if (!dlUrl) throw new Error(`Codeku/cnv tidak mengembalikan URL video ${quality}p`)
  return await downloadAndValidateVideo(dlUrl)
}

async function tryLegacyVideo(url, quality) {
  const { ytmp4 } = require('../fitur/youtubedl')
  // Batas waktu: provider lama bisa menggantung lama bila instance-nya mati.
  const res = await Promise.race([
    ytmp4(url, String(quality)),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Downloader lama timeout 90 detik')), 90000))
  ])
  if (!res || !res.downloadUrl) throw new Error('Downloader lama tidak mengembalikan URL video')
  const dl = await downloadAndValidateVideo(res.downloadUrl)
  return { ...dl, legacyTitle: res.title || '' }
}

async function downloadVideo(queryOrUrl, options = {}) {
  const quality = normalizeVideoQuality(options.quality || '360')
  const meta = await searchYoutube(queryOrUrl)
  const errors = []

  const providers = [
    ['Innertube', () => tryInnertubeVideo(meta.url, quality)],
    ['Codeku/YouTube', () => tryCodekuVideo(meta.url, quality)],
    ['Legacy/youtubedl', () => tryLegacyVideo(meta.url, quality)]
  ]

  for (const [name, fn] of providers) {
    try {
      const dl = await fn()
      let buffer = dl.buffer
      let mimetype = dl.mimetype
      // WhatsApp paling aman dengan MP4 faststart (h264/aac dari converter).
      try {
        buffer = await remuxToFaststartMp4(dl.buffer, dl.ext)
        mimetype = 'video/mp4'
      } catch (e) {
        console.error('[YTMP4] remux faststart gagal, memakai buffer asli:', e.message)
        if (mimetype !== 'video/mp4') throw new Error('Video bukan MP4 dan remux gagal')
      }
      if (!detectVideoFormat(buffer)) throw new Error('Buffer video final tidak valid')
      const safeTitle = String(dl.legacyTitle || meta.title).replace(/[\\/:*?"<>|]/g, '_').slice(0, 90)
      return {
        meta,
        buffer,
        mimetype: 'video/mp4',
        fileName: `${safeTitle}.mp4`,
        quality,
        provider: name
      }
    } catch (e) {
      errors.push(`${name}: ${e.message}`)
      console.error(`[YTMP4] provider ${name} gagal:`, e.message)
    }
  }

  throw new Error(`Gagal mengunduh video (${errors.join(' | ')})`)
}

async function fetchThumbnailSafe(url) {
  if (!url) return null
  try {
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 15000, headers: { 'User-Agent': UA } })
    const buf = Buffer.from(res.data)
    return buf.length > 500 ? buf : null
  } catch {
    return null
  }
}

module.exports = {
  extractVideoId,
  isYoutubeUrl,
  searchYoutube,
  detectAudioFormat,
  downloadAndValidateAudio,
  convertBufferToMp3,
  normalizeAudioQuality,
  downloadAudio,
  searchYoutubeList,
  detectVideoFormat,
  downloadAndValidateVideo,
  normalizeVideoQuality,
  downloadVideo,
  fetchThumbnailSafe
}
