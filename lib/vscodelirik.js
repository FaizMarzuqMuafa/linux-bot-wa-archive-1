'use strict'
/**
 * lib/vscodelirik.js — video lirik gaya VS Code untuk Furina.
 * Video lirik gaya VS Code (720x1280). Case di Furina.js:
 * .vscodelirik / .vslirik / .lirikcode / .codelirik
 * Adaptasi: downloader diganti play_service
 * Furina, resolveBin ffmpeg disalin seperlunya. Tanpa API key
 * (endpoint nexadev/spotify oembed yang dipakai tidak butuh key).
 */
'use strict'
/**
 * Plugins: vscodelyrics
 * Author : OVAL/VALEN
 * Scrape: no.
 * Type   : CommonJS
 * sumber code : https://whatsapp.com/channel/0029Vb9fLIaCcW4kBde0TN0b
 * no hapus sumber
 */
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas')
const { randomUUID } = require('crypto')
const { spawn, execFile } = require('child_process')
const { promisify } = require('util')
const fs = require('fs/promises')
const { existsSync } = require('fs')
const os = require('os')
const path = require('path')
const axios = require('axios')
// resolveBin: cari ffmpeg sistem -> @ffmpeg-installer -> ffmpeg-static
const { spawnSync } = require('child_process')
const _binCache = {}
function resolveBin(name) {
  if (_binCache[name]) return _binCache[name]
  try { if (spawnSync(name, ['-version'], { stdio: 'ignore' }).status === 0) return (_binCache[name] = name) } catch {}
  const tries = [() => require('@ffmpeg-installer/ffmpeg').path, () => require('ffmpeg-static')]
  for (const t of tries) {
    try { const p = t(); if (p && existsSync(p)) { try { require('fs').chmodSync(p, 0o755) } catch {} return (_binCache[name] = p) } } catch {}
  }
  return (_binCache[name] = name)
}
// dl: shim downloader Furina.
// Audio lagu diambil lewat lib/play_service Furina yang sudah teruji.
const playService = require('./play_service')
const dl = {
  UA: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  react: async (sock, m, e) => { try { await sock.sendMessage(m.chat, { react: { text: e, key: m.key } }) } catch {} },
  savetube: async (url) => {
    const r = await playService.downloadAudio(url, { quality: '128' })
    return { url: null, buffer: r.buffer }
  },
  ytApi: async (url) => {
    const r = await playService.downloadAudio(url, { quality: '128' })
    return r.buffer
  }
}

const jalankan = promisify(execFile)
const WIDTH = 720
const HEIGHT = 1280
const FPS = 30 // kalo panel lemot, turunin ke 24
const MAX_DURATION_SEC = 90
const TEMP_DIR = path.join(os.tmpdir(), 'vscodelirik')

// ====== KAMERA & LAYOUT (atur di sini kalo mau beda feel) ======
const FONT_PX = 22;        // ukuran font di "dunia" (sebelum di-zoom)
const LINE_H = 38;         // jarak antar baris
const ZOOM = 3.3;          // seberapa dekat kamera
const ANCHOR_X = 0.6;      // posisi kursor di layar (0-1)
const ANCHOR_Y = 0.5;
const MARGIN_LEFT = 46;    // jarak awal baris dari kiri layar
const TILT = -0.055;       // kemiringan kamera (radian)
const INDENT = "    ";

// Font opsional: taruh JetBrainsMono-Bold.ttf di folder ini biar makin mirip
const FONT_FILE = path.resolve(__dirname, "..", "assets", "fonts", "JetBrainsMono-Bold.ttf");
let FONT_FAMILY = '"DejaVu Sans Mono", monospace';
try {
  if (existsSync(FONT_FILE) && GlobalFonts.registerFromPath(FONT_FILE, "LirikMono")) FONT_FAMILY = '"LirikMono", "DejaVu Sans Mono", monospace';
} catch {}

const THEMES = {
  dark: { name: "Midnight", bg: "#040507", ident: ["#ff9f43", "#ffd43b"], method: "#b197fc", fn: "#3bc9db", type: "#38d9a9", string: "#ff6b6b", number: "#ffd43b", keyword: "#f783ac", bracket: "#fcc419", punct: "#aab2bf", comment: "#5c6370", crumb: "#7d8590", band: "rgba(110, 150, 255, 0.07)", cursor: "#ffffff" },
  onedark: { name: "One Dark Pro", bg: "#06070a", ident: ["#e5c07b", "#d19a66"], method: "#c678dd", fn: "#61afef", type: "#56b6c2", string: "#e06c75", number: "#d19a66", keyword: "#c678dd", bracket: "#e5c07b", punct: "#abb2bf", comment: "#5c6370", crumb: "#7f848e", band: "rgba(97, 175, 239, 0.07)", cursor: "#ffffff" },
  dracula: { name: "Dracula", bg: "#07060c", ident: ["#ffb86c", "#f1fa8c"], method: "#bd93f9", fn: "#8be9fd", type: "#50fa7b", string: "#ff5555", number: "#f1fa8c", keyword: "#ff79c6", bracket: "#f1fa8c", punct: "#f8f8f2", comment: "#6272a4", crumb: "#6272a4", band: "rgba(189, 147, 249, 0.08)", cursor: "#ffffff" }
};

const KEYWORDS = new Set(["fn", "let", "mut", "const", "if", "else", "return", "pub", "impl", "struct", "match", "for", "in", "while", "loop", "async", "await", "use", "mod", "self", "true", "false", "break", "continue", "where", "as", "dyn", "move", "ref", "static", "type", "enum", "trait"]);

function getFfmpegBin() {
  return resolveBin('ffmpeg')
}

// ====== SPOTIFY -> AUDIO (pakai downloader Furina) ======
// judul diambil dari oEmbed Spotify, lalu dicari di YouTube & diunduh mp3-nya
async function ambilAudio(spotifyUrl, judul = '') {
  let query = String(judul || '').trim()
  const clean = spotifyUrl ? spotifyUrl.split('?')[0].replace(/\/intl-[a-z]+\//i, '/') : ''
  if (clean) try {
    const { data } = await axios.get('https://open.spotify.com/oembed', { params: { url: clean }, timeout: 15000 })
    query = String(data?.title || '').trim()
  } catch {}
  if (!query && clean) {
    try {
      const { data: html } = await axios.get(clean, { headers: { 'User-Agent': dl.UA }, timeout: 15000 })
      const t = /<meta property="og:title" content="([^"]+)"/.exec(html)?.[1]
      const d = /<meta property="og:description" content="([^"]+)"/.exec(html)?.[1]
      query = [t, d?.split('·')[0]].filter(Boolean).join(' ').trim()
    } catch {}
  }
  // 1) API NexaDev (spotifyplay): cari lagu -> mp3
  const tryUrl = async (link) => {
    if (Buffer.isBuffer(link)) return link.length > 20000 ? link : null
    if (!link) return null
    const a = await axios.get(link, { responseType: 'arraybuffer', timeout: 90000, headers: { 'User-Agent': dl.UA } })
    const buf = Buffer.from(a.data)
    return buf.length > 20000 ? buf : null
  }
  for (const q of [query, clean].filter(Boolean)) {
    try {
      const { data } = await axios.get('https://api.nexadev.my.id/api/spotifyplay', { params: { q }, timeout: 45000 })
      const d = data?.data
      if (data?.status && d?.mp3_url) {
        const b = await tryUrl(d.mp3_url)
        if (b) return { buf: b, meta: { title: d.title, artist: d.artist } }
      }
    } catch (e) { console.log('[vscodelirik] nexadev gagal:', e.message) }
  }
  if (!query) throw new Error('Gagal membaca judul lagu.')

  // 2) cadangan: cari di YouTube
  const yts = require('yt-search')
  const r = await yts(query)
  const video = r.videos?.[0]
  if (!video) throw new Error(`Lagu "${query}" tidak ditemukan di YouTube.`)

  try { const s = await dl.savetube(video.url, { audio: true }); const b = await tryUrl(s.buffer || s.url); if (b) return { buf: b, meta: null } } catch (e) { console.log('[vscodelirik] savetube gagal:', e.message) }
  try { const b = await tryUrl(await dl.ytApi(video.url, true)); if (b) return { buf: b, meta: null } } catch (e) { console.log('[vscodelirik] ytApi gagal:', e.message) }
  throw new Error('Gagal mengunduh audio lagu. Coba lagi nanti atau reply audio/VN.')
}

// ====== MODE GAMPANG: lirik tanpa timestamp ======
// Baris pertama = link Spotify / judul lagu (+ opsi), baris berikutnya = lirik.
// Waktu tiap baris dibuat otomatis (panjang baris ~ lama tampil). --jeda 3 = paksa X detik per baris.
const ADA_WAKTU = /[\[(]?\d{1,2}:\d{2}/
function fmtClock(sec) {
  const mm = Math.floor(sec / 60), ss = sec - mm * 60
  return `${String(mm).padStart(2, '0')}:${ss.toFixed(2).padStart(5, '0')}`
}
function modeGampang(rawInput) {
  const rows = String(rawInput).split(/\r?\n/)
  let head = rows.shift() || ''
  let lirik = rows.map((l) => l.trim()).filter(Boolean)
  // lirik bertimestamp = pakai mode lama
  if (lirik.some((l) => /^[\[(]?\d{1,2}:\d{2}/.test(l)) || /^[\[(]\d{1,2}:\d{2}/.test(head.trim())) return null
  // satu baris pakai ";" juga boleh: .vslirik judul | baris 1; baris 2
  if (!lirik.length && head.includes('|')) {
    const i = head.indexOf('|')
    lirik = head.slice(i + 1).split(/\s*;\s*/).map((l) => l.trim()).filter(Boolean)
    head = head.slice(0, i)
  }
  let jeda = null
  head = head.replace(/--jeda\s+(\d+(?:[.,]\d+)?)/i, (_, n) => { jeda = Math.min(10, Math.max(1, parseFloat(n.replace(',', '.')))); return '' })
  let mulai = 0
  const mm = head.match(/--mulai\s+((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,:]\d{1,3})?)/i)
  if (mm) mulai = parseClockString(mm[1]) || 0
  const flags = (head.match(/--(?:theme|gaya)\s+\S+|--mulai\s+\S+/gi) || []).join(' ')
  const spotify = head.match(/https?:\/\/open\.spotify\.com\/\S+/i)?.[0] || ''
  const judul = head.replace(/--\w+\s+\S+/g, ' ').replace(spotify, ' ').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim()
  if (!lirik.length) return { kosong: true, judul, spotify }
  let t = mulai + 0.5
  const out = []
  for (const l of lirik.slice(0, 40)) {
    out.push(`[${fmtClock(t)}] ${l}`)
    t += jeda || Math.min(6, Math.max(2.2, 1.6 + l.length * 0.11))
  }
  out.push(`[${fmtClock(t)}]`) // penanda akhir baris terakhir
  const titleOut = (judul || 'lyrics').slice(0, 42).replace(/\|/g, ' ')
  return { input: `${flags} ${spotify} ${titleOut} |\n${out.join('\n')}`, judul, spotify }
}

function extractQuotedInfo(m) {
  // Furina (smsg): quoted.mtype + quoted.download(); format lain: quoted.type.
  const q = m?.quoted
  if (!q) return { text: '', mediaType: null }
  const text = String(q.text || q.caption || '').trim()
  const type = q.mtype || q.type || ''
  if (type === 'audioMessage') return { text, mediaType: 'audio' }
  if (type === 'videoMessage') return { text, mediaType: 'video' }
  return { text, mediaType: null }
}

// ================= PARSER LIRIK (sama kayak punya lu) =================
function parseClockString(raw) {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,:](\d{1,3}))?$/.exec(String(raw || "").trim());
  if (!m) return null;
  const hrs = m[1] !== undefined ? Number(m[1]) : 0;
  const min = Number(m[2]);
  const sec = Number(m[3]);
  if (sec >= 60 || (m[1] !== undefined && min >= 60)) return null;
  const frac = m[4] ? Number(m[4]) / Math.pow(10, m[4].length) : 0;
  return hrs * 3600 + min * 60 + sec + frac;
}

const CLOCK_CORE = "(?:\\d{1,2}:)?\\d{1,2}:\\d{2}(?:[.,:]\\d{1,3})?";

function cleanLyricText(raw) {
  return String(raw || "").replace(/<\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,:]\d{1,3})?\s*>/g, " ").replace(/\[\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,:]\d{1,3})?\s*\]/g, " ").replace(/\s+/g, " ").trim();
}

function parseLrcTimestamp(line) {
  const normalized = String(line || "").trim().replace(/^\d+[.)]\s+(?=[\[(]?\d{1,2}:\d{2})/, "");
  const rangeRe = new RegExp(`^[\\[(]\\s*(${CLOCK_CORE})\\s*(?:[\\])]\\s*(?:[-–~]+|-+>)\\s*[\\[(]\\s*|\\s*(?:[-–~]+|-+>)\\s*)(${CLOCK_CORE})\\s*[\\])]\\s*(?:[:|\\-–>]+\\s*)?(.*)$`);
  const bracketRange = rangeRe.exec(normalized);
  if (bracketRange) {
    const start = parseClockString(bracketRange[1]);
    const end = parseClockString(bracketRange[2]);
    if (start === null || end === null) return null;
    return { time: start, endTime: end > start ? end : null, text: cleanLyricText(bracketRange[3]) };
  }
  const plainRangeRe = new RegExp(`^(${CLOCK_CORE})\\s*(?:[-–~]+|-+>)\\s*(${CLOCK_CORE})(?:\\s*[:|\\-–>]+\\s*|\\s+|$)(.*)$`);
  const plainRange = plainRangeRe.exec(normalized);
  if (plainRange) {
    const start = parseClockString(plainRange[1]);
    const end = parseClockString(plainRange[2]);
    if (start === null || end === null) return null;
    return { time: start, endTime: end > start ? end : null, text: cleanLyricText(plainRange[3]) };
  }
  const multiBracketRe = new RegExp(`^((?:[\\[(]\\s*${CLOCK_CORE}\\s*[\\])]\\s*)+)(?:[:|\\-–>]+\\s*)?(.*)$`);
  const multiBracket = multiBracketRe.exec(normalized);
  if (multiBracket) {
    const tagRe = new RegExp(`[\\[(]\\s*(${CLOCK_CORE})\\s*[\\])]`, "g");
    const tags = [...multiBracket[1].matchAll(tagRe)];
    const start = parseClockString(tags[0]?.[1]);
    if (start === null) return null;
    let body = multiBracket[2].trim();
    let endTime = null;
    const trailingRe = new RegExp(`^(.*?)[\\[(]\\s*(${CLOCK_CORE})\\s*[\\])]\\s*$`);
    const trailing = trailingRe.exec(body);
    if (trailing) {
      const maybeEnd = parseClockString(trailing[2]);
      if (maybeEnd !== null && maybeEnd > start) endTime = maybeEnd;
      body = trailing[1].trim();
    }
    return { time: start, endTime, text: cleanLyricText(body) };
  }
  const plainMatchRe = new RegExp(`^(${CLOCK_CORE})(?:\\s*[:|\\-–>]+\\s*|\\s+|$)(.*)$`);
  const plainMatch = plainMatchRe.exec(normalized);
  if (plainMatch) {
    const start = parseClockString(plainMatch[1]);
    if (start === null) return null;
    let body = plainMatch[2].trim();
    let endTime = null;
    const trailingRe = new RegExp(`^(.*?)(?:\\s+[\\[(]?(${CLOCK_CORE})[\\])]?)\\s*$`);
    const trailing = trailingRe.exec(body);
    if (trailing && trailing[1].trim()) {
      const maybeEnd = parseClockString(trailing[2]);
      if (maybeEnd !== null && maybeEnd > start) { endTime = maybeEnd; body = trailing[1].trim(); }
    }
    return { time: start, endTime, text: cleanLyricText(body) };
  }
  return null;
}

function splitInlineTimestampedSegments(line) {
  const pipeParts = line.split(/\s*\|\s*(?=[\[(]?\d{1,2}:\d{2})/);
  const result = [];
  for (const part of pipeParts) {
    const pieces = part.split(/(?<=[^\s\-–~>|\]\)])\s+(?=\[\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,:]\d{1,3})?\s*\](?!\s*$))/).map((s) => s.trim()).filter(Boolean);
    result.push(...pieces);
  }
  return result;
}

function parseLyricsInput(rawInput) {
  let cleaned = String(rawInput || "").trim();
  let themeKey = "dark";
  let gaya = "code";
  let startOffset = 0;
  let mulaiGiven = false;
  let endCut = null;
  let spotifyUrl = null;

  const themeMatch = cleaned.match(/--theme\s+(dark|onedark|dracula)\b/i);
  if (themeMatch) { themeKey = themeMatch[1].toLowerCase(); cleaned = cleaned.replace(themeMatch[0], "").trim(); }

  // --gaya code (default, lirik jadi kode) | say (say("lirik")) | raw (persis yang lu tulis)
  const gayaMatch = cleaned.match(/--gaya\s+(code|say|raw)\b/i);
  if (gayaMatch) { gaya = gayaMatch[1].toLowerCase(); cleaned = cleaned.replace(gayaMatch[0], "").trim(); }

  const mulaiMatch = cleaned.match(/--mulai\s+((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,:]\d{1,3})?)/i);
  if (mulaiMatch) { startOffset = parseClockString(mulaiMatch[1]) || 0; mulaiGiven = true; cleaned = cleaned.replace(mulaiMatch[0], "").trim(); }

  const sampaiMatch = cleaned.match(/--sampai\s+((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,:]\d{1,3})?)/i);
  if (sampaiMatch) { endCut = parseClockString(sampaiMatch[1]); cleaned = cleaned.replace(sampaiMatch[0], "").trim(); }

  const spotifyMatch = cleaned.match(/https?:\/\/open\.spotify\.com\/(?:intl-[a-z]+\/)?track\/[A-Za-z0-9]+(?:\?[^\s]*)?/i);
  if (spotifyMatch) { spotifyUrl = spotifyMatch[0]; cleaned = cleaned.replace(spotifyMatch[0], "").trim(); }

  let title = "lyrics";
  if (cleaned.includes("|")) {
    const idx = cleaned.indexOf("|");
    const maybeTitle = cleaned.slice(0, idx).trim();
    const rest = cleaned.slice(idx + 1).trim();
    const hasTime = /[\[(]?\d{1,2}:\d{2}/.test(maybeTitle);
    if (maybeTitle && !hasTime && maybeTitle.length <= 42 && !maybeTitle.includes("\n") && rest) { title = maybeTitle; cleaned = rest; }
  }

  const baseLines = cleaned.includes("\n") ? cleaned.split(/\r?\n/) : cleaned.split(/\s*;\s*/);
  const rawLines = baseLines.flatMap((l) => splitInlineTimestampedSegments(l.trim()));
  const parsedLines = [];
  const invalidLines = [];
  const endMarkers = [];
  let pendingStamp = null;

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^\d{1,3}$/.test(line)) continue;
    const metaMatch = /^\[(ti|ar|al|by|offset):([^\]]*)\]$/i.exec(line);
    if (metaMatch) {
      if (metaMatch[1].toLowerCase() === "ti" && title === "lyrics" && metaMatch[2].trim()) title = metaMatch[2].trim().slice(0, 42);
      continue;
    }
    const lrc = parseLrcTimestamp(line);
    if (lrc) {
      if (pendingStamp) { endMarkers.push(pendingStamp.time); pendingStamp = null; }
      if (lrc.text) parsedLines.push(lrc); else pendingStamp = lrc;
    } else if (pendingStamp) {
      const cleanedBody = cleanLyricText(line);
      if (cleanedBody) parsedLines.push({ time: pendingStamp.time, endTime: pendingStamp.endTime, text: cleanedBody });
      pendingStamp = null;
    } else invalidLines.push(line);
  }
  if (pendingStamp) endMarkers.push(pendingStamp.time);
  parsedLines.sort((a, b) => a.time - b.time);

  return { theme: THEMES[themeKey] || THEMES.dark, themeKey, gaya, title, lines: parsedLines, invalidLines, endMarkers, startOffset, mulaiGiven, endCut, spotifyUrl };
}

// Samain timestamp lirik dengan potongan audio.
// Timestamp lirik boleh ditulis pakai waktu LAGU ASLI (kayak dari LRC),
// bot otomatis nentuin titik mulai potong & geser liriknya. --mulai/--sampai jadi opsional.
function alignToCut(parsed, hasAudio) {
  if (!hasAudio || !parsed.lines.length) return;
  const first = parsed.lines[0].time;
  const last = parsed.lines[parsed.lines.length - 1];
  let shift;
  let endRel = null;
  if (parsed.mulaiGiven && first < parsed.startOffset - 1.5) {
    // lirik udah ditulis relatif ke potongan (mulai dari 00:00), jangan digeser
    shift = 0;
    if (parsed.endCut !== null) endRel = parsed.endCut - parsed.startOffset;
  } else {
    // lirik pakai waktu lagu asli
    const lead = first - 0.8;
    shift = Math.max(0, parsed.mulaiGiven ? Math.min(parsed.startOffset, lead) : lead);
    if (parsed.endCut !== null) endRel = parsed.endCut - shift;
    for (const l of parsed.lines) { l.time -= shift; if (l.endTime !== null && l.endTime !== undefined) l.endTime -= shift; }
    parsed.endMarkers = parsed.endMarkers.map((t) => t - shift);
  }
  // baris terakhir minimal dikasih 3 detik biar nggak kepotong, --sampai dipakai kalau lebih panjang
  if (endRel !== null && (last.endTime === null || last.endTime === undefined)) last.endTime = Math.max(endRel, last.time + 3.0);
  parsed.audioStart = shift === 0 && parsed.mulaiGiven ? parsed.startOffset : shift;
  parsed.startOffset = parsed.audioStart;
  parsed.endCut = null; // panjang potongan = panjang timeline
}

function buildTimeline(parsed, hasAudio = false) {
  const lines = parsed.lines.slice(0, 40);
  if (!lines.length) return { events: [], totalDuration: 0 };
  const baseOffset = !hasAudio && lines[0].time > 2.0 ? lines[0].time - 0.8 : 0;
  const events = [];
  for (let i = 0; i < lines.length; i++) {
    const rawStart = Math.max(0.2, lines[i].time - baseOffset);
    const prevEnd = i > 0 ? events[i - 1].start + 0.6 : 0;
    const start = Math.max(rawStart, prevEnd);
    let nextStart;
    if (i + 1 < lines.length) nextStart = Math.max(start + 0.8, lines[i + 1].time - baseOffset);
    else if (lines[i].endTime && lines[i].endTime - baseOffset > start + 0.8) nextStart = lines[i].endTime - baseOffset;
    else {
      const trailingMarker = parsed.endMarkers.find((t) => t - baseOffset > start + 1.0);
      nextStart = trailingMarker ? trailingMarker - baseOffset : start + Math.max(3.5, lines[i].text.length * 0.14 + 1.4);
    }
    const span = lines[i].endTime && lines[i].endTime - baseOffset > start + 0.5 ? Math.min(nextStart - start, lines[i].endTime - baseOffset - start) : nextStart - start;
    const charPace = Math.max(1.4, lines[i].text.length * 0.14);
    const maxNatural = Math.max(1.6, lines[i].text.length * 0.25);
    const idealTypeDur = Math.min(maxNatural, Math.max(charPace, span * 0.68));
    const typeDur = Math.min(span * 0.85, idealTypeDur);
    events.push({ text: lines[i].text, start, typeEnd: start + typeDur, end: nextStart });
  }
  const totalDuration = events[events.length - 1].end + 0.8;
  return { events, totalDuration };
}

// ================= LIRIK -> KODE =================
function snake(s) {
  return String(s || "").toLowerCase().replace(/['’`]/g, "").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "") || "lyrics";
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

function toCodeLine(lyric, idx, gaya) {
  const raw = String(lyric || "").trim();
  if (gaya === "raw") return raw;
  if (gaya === "say") return `say("${raw.replace(/"/g, "'")}");`;
  // Kalo lu udah nulis gaya kode sendiri (ada kurung / titik / ::), biarin aja
  if (/[()]|::|[\p{L}_]\.[\p{L}_]/u.test(raw)) return raw;
  const words = raw.toLowerCase().replace(/['’`]/g, "").replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return `// ${raw}`;
  const [a, b, c, ...rest] = words;
  const p = idx % 4;
  if (words.length === 1) return `${a}();`;
  if (words.length === 2) return p % 2 ? `${a}(${b});` : `${a}.${b}();`;
  if (words.length === 3) return p % 2 ? `${cap(a)}::${b}_${c}();` : `${a}.${b}(${c});`;
  const arg = rest.length <= 2 ? rest.join("_") : `"${rest.join(" ")}"`;
  if (p === 0) return `${a}.${b}_${c}(${arg});`;
  if (p === 1) return `${cap(a)}::${b}_${c}(${arg});`;
  if (p === 2) return `let ${a} = ${b}_${c}(${arg});`;
  return `${a}.${b}(${c}).${rest[0]}(${rest.slice(1).join("_")});`;
}

function tokenizeCode(code, theme, seed = 0) {
  const re = /(\/\/.*)|("(?:[^"\\]|\\.)*"?)|(\d+(?:\.\d+)?)|([\p{L}_][\p{L}\p{N}_]*)|(::|->|=>|>=|<=|==|!=|&&|\|\|)|([()[\]{}])|(\s+)|([\s\S])/gu;
  const toks = [];
  let mm;
  while ((mm = re.exec(code))) {
    const kind = mm[1] ? "comment" : mm[2] ? "string" : mm[3] ? "number" : mm[4] ? "ident" : mm[5] ? "op" : mm[6] ? "bracket" : mm[7] ? "space" : "punct";
    toks.push({ text: mm[0], kind });
  }
  const sig = (i, dir) => { for (let j = i + dir; j >= 0 && j < toks.length; j += dir) if (toks[j].kind !== "space") return toks[j]; return null; };
  let identCount = seed;
  return toks.map((tk, i) => {
    let color = theme.punct;
    if (tk.kind === "comment") color = theme.comment;
    else if (tk.kind === "string") color = theme.string;
    else if (tk.kind === "number") color = theme.number;
    else if (tk.kind === "bracket") color = theme.bracket;
    else if (tk.kind === "op") color = tk.text === "::" ? theme.punct : theme.keyword;
    else if (tk.kind === "ident") {
      const next = sig(i, 1), prev = sig(i, -1);
      if (KEYWORDS.has(tk.text)) color = theme.keyword;
      else if (next?.text === "(") color = prev?.text === "." ? theme.method : theme.fn;
      else if (prev?.text === ".") color = theme.method;
      else if (next?.text === "::" || /^\p{Lu}/u.test(tk.text)) color = theme.type;
      else color = theme.ident[identCount++ % theme.ident.length];
    }
    return { text: tk.text, color };
  });
}

// ================= RENDERER SINEMATIK =================
function makeRow(code, theme, seed, isLyric) {
  const prefix = isLyric ? INDENT : "";
  const segs = [];
  if (prefix) segs.push({ text: prefix, color: theme.punct });
  segs.push(...tokenizeCode(code, theme, seed));
  const len = segs.reduce((n, s) => n + s.text.length, 0);
  return { segs, len, prefixLen: prefix.length };
}

function sliceSegs(segs, chars) {
  const out = [];
  let left = chars;
  for (const s of segs) {
    if (left <= 0) break;
    if (s.text.length <= left) { out.push(s); left -= s.text.length; }
    else { out.push({ text: s.text.slice(0, left), color: s.color }); left = 0; }
  }
  return out;
}

function drawSegs(ctx, segs, x, y, glow) {
  let cx = x;
  for (const s of segs) {
    if (!s.text) continue;
    if (glow && s.text.trim()) { ctx.shadowColor = s.color; ctx.shadowBlur = glow; }
    ctx.fillStyle = s.color;
    ctx.fillText(s.text, cx, y);
    cx += ctx.measureText(s.text).width;
  }
  ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
  return cx;
}

function makeVignette() {
  const c = createCanvas(WIDTH, HEIGHT);
  const g = c.getContext("2d");
  const rad = g.createRadialGradient(WIDTH * 0.55, HEIGHT * 0.48, HEIGHT * 0.12, WIDTH * 0.5, HEIGHT * 0.5, HEIGHT * 0.72);
  rad.addColorStop(0, "rgba(0,0,0,0)");
  rad.addColorStop(1, "rgba(0,0,0,0.92)");
  g.fillStyle = rad; g.fillRect(0, 0, WIDTH, HEIGHT);
  const top = g.createLinearGradient(0, 0, 0, HEIGHT);
  top.addColorStop(0, "rgba(0,0,0,0.75)"); top.addColorStop(0.18, "rgba(0,0,0,0)");
  top.addColorStop(0.68, "rgba(0,0,0,0)"); top.addColorStop(1, "rgba(0,0,0,0.95)");
  g.fillStyle = top; g.fillRect(0, 0, WIDTH, HEIGHT);
  return c;
}

function makeGrain(count = 3) {
  const out = [];
  const w = WIDTH / 2, h = HEIGHT / 2;
  for (let k = 0; k < count; k++) {
    const c = createCanvas(w, h);
    const g = c.getContext("2d");
    const img = g.createImageData(w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.random() * 255;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    out.push(c);
  }
  return out;
}

function createRenderer(events, title, theme, gaya) {
  const name = snake(title);
  const header = [
    makeRow(`// ♫ ${title}`, theme, 0, false),
    makeRow(`fn ${name}() -> Feeling {`, theme, 0, false)
  ];
  const lyricRows = events.map((ev, i) => makeRow(toCodeLine(ev.text, i, gaya), theme, i, true));
  const closing = makeRow("}", theme, 0, false);

  const frame = createCanvas(WIDTH, HEIGHT);
  const ctx = frame.getContext("2d");
  const bg = createCanvas(WIDTH / 2, HEIGHT / 2);
  const bctx = bg.getContext("2d");
  const vignette = makeVignette();
  const grains = makeGrain();
  const font = `bold ${FONT_PX}px ${FONT_FAMILY}`;
  const crumbFont = `${Math.round(FONT_PX * 0.62)}px ${FONT_FAMILY}`;
  const cam = { x: 0, y: 0, ready: false };
  const lastEnd = events.length ? events[events.length - 1] : null;

  function collect(t) {
    const rows = header.map((r) => ({ row: r, chars: r.len }));
    let active = 1, typing = false;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (t < ev.start) break;
      const r = lyricRows[i];
      let chars = r.len;
      typing = t < ev.typeEnd;
      if (typing) {
        const p = Math.max(0, Math.min(1, (t - ev.start) / Math.max(0.01, ev.typeEnd - ev.start)));
        chars = r.prefixLen + Math.max(1, Math.floor(p * (r.len - r.prefixLen)));
      }
      rows.push({ row: r, chars });
      active = rows.length - 1;
    }
    if (lastEnd && t >= lastEnd.end - 0.5) rows.push({ row: closing, chars: closing.len });
    return { rows, active, typing };
  }

  function applyCam(c, scaleMul, rot, zoom) {
    c.setTransform(scaleMul, 0, 0, scaleMul, 0, 0);
    c.translate(ANCHOR_X * WIDTH, ANCHOR_Y * HEIGHT);
    c.rotate(rot);
    c.scale(zoom, zoom);
    c.translate(-cam.x, -cam.y);
  }

  function render(t, dt) {
    const { rows, active, typing } = collect(t);
    const zoom = ZOOM + 0.07 * Math.sin(t * 0.35);
    const rot = TILT + 0.012 * Math.sin(t * 0.27);

    // posisi kursor di dunia
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = font;
    const act = rows[active];
    const typedText = sliceSegs(act.row.segs, act.chars).map((s) => s.text).join("");
    const cursorX = ctx.measureText(typedText).width;
    const rowY = active * LINE_H;
    const targetX = Math.max(cursorX, (ANCHOR_X * WIDTH - MARGIN_LEFT) / zoom);
    const targetY = rowY - FONT_PX * 0.35;
    if (!cam.ready) { cam.x = targetX; cam.y = targetY; cam.ready = true; }
    cam.x += (targetX - cam.x) * (1 - Math.exp(-dt * 6.5));
    cam.y += (targetY - cam.y) * (1 - Math.exp(-dt * 5));

    // background
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // ---- layer blur (baris jauh + pantulan), dirender setengah resolusi ----
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.clearRect(0, 0, WIDTH / 2, HEIGHT / 2);
    applyCam(bctx, 0.5, rot, zoom);
    bctx.font = crumbFont;
    bctx.globalAlpha = 0.55;
    bctx.fillStyle = theme.crumb;
    bctx.fillText(`src  ›  ${name}.rs  ›  fn ${name}`, 0, -LINE_H * 1.4);
    bctx.font = font;
    for (let i = 0; i < rows.length; i++) {
      const d = Math.abs(i - active);
      if (d <= 1 || d > 14) continue;
      bctx.globalAlpha = Math.max(0.07, 0.42 - d * 0.08);
      drawSegs(bctx, sliceSegs(rows[i].row.segs, rows[i].chars), 0, i * LINE_H, 0);
    }
    // pantulan baris aktif
    const mirrorY = rowY + FONT_PX * 0.32;
    bctx.save();
    bctx.translate(0, mirrorY); bctx.scale(1, -0.9); bctx.translate(0, -mirrorY);
    bctx.globalAlpha = 0.17;
    drawSegs(bctx, sliceSegs(act.row.segs, act.chars), 0, rowY, 0);
    bctx.restore();
    bctx.globalAlpha = 1;

    ctx.filter = "blur(3px)";
    ctx.drawImage(bg, 0, 0, WIDTH, HEIGHT);
    ctx.filter = "none";

    // ---- layer tajam ----
    applyCam(ctx, 1, rot, zoom);
    ctx.font = font;
    // highlight baris aktif
    ctx.fillStyle = theme.band;
    ctx.fillRect(-3000, rowY - FONT_PX * 1.05, 9000, LINE_H * 1.02);
    // baris tetangga (agak redup)
    for (const i of [active - 1, active + 1]) {
      if (i < 0 || i >= rows.length) continue;
      ctx.globalAlpha = 0.55;
      drawSegs(ctx, sliceSegs(rows[i].row.segs, rows[i].chars), 0, i * LINE_H, 0);
    }
    ctx.globalAlpha = 1;
    // baris aktif + glow
    const endX = drawSegs(ctx, sliceSegs(act.row.segs, act.chars), 0, rowY, 14);
    // kursor
    const blinkOn = typing || Math.floor(t * 2.2) % 2 === 0;
    if (blinkOn) {
      ctx.shadowColor = "rgba(255,255,255,0.95)"; ctx.shadowBlur = 22;
      ctx.fillStyle = theme.cursor;
      ctx.fillRect(endX + 1.5, rowY - FONT_PX * 0.95, FONT_PX * 0.13, FONT_PX * 1.2);
      ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
    }

    // ---- overlay ----
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(vignette, 0, 0);
    ctx.globalAlpha = 0.07;
    ctx.globalCompositeOperation = "overlay";
    ctx.drawImage(grains[Math.floor(t * FPS) % grains.length], 0, 0, WIDTH, HEIGHT);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    return frame;
  }

  return { render, canvas: frame, ctx };
}

async function renderVsCodeVideo(events, title, theme, gaya, totalDuration, audioPath, outputPath) {
  const renderer = createRenderer(events, title, theme, gaya);
  const totalFrames = Math.max(1, Math.ceil(totalDuration * FPS));
  const dt = 1 / FPS;
  const ffmpegBin = getFfmpegBin();
  const ffArgs = ["-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${WIDTH}x${HEIGHT}`, "-r", String(FPS), "-i", "pipe:0", ...(audioPath ? ["-i", audioPath] : []), "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", ...(audioPath ? ["-af", `afade=t=in:d=0.25,afade=t=out:st=${Math.max(0, totalDuration - 0.8).toFixed(2)}:d=0.7,apad`, "-c:a", "aac", "-b:a", "128k", "-map", "0:v:0", "-map", "1:a:0"] : ["-an"]), "-t", totalDuration.toFixed(2), "-movflags", "+faststart", outputPath];
  await new Promise((resolve, reject) => {
    const ff = spawn(ffmpegBin, ffArgs, { stdio: ["pipe", "ignore", "pipe"] });
    let errLog = "";
    ff.stderr.on("data", (chunk) => { errLog += chunk.toString(); if (errLog.length > 2500) errLog = errLog.slice(-2500); });
    ff.on("error", reject);
    ff.on("close", (code) => { if (code === 0) resolve(); else reject(new Error(`FFmpeg gagal (code ${code}): ${errLog.slice(-400)}`)); });
    (async () => {
      try {
        for (let f = 0; f < totalFrames; f++) {
          const t = f / FPS;
          const canvas = renderer.render(t, dt);
          const ctx = renderer.ctx;
          // fade in / fade out
          const fade = Math.min(1, t / 0.5, (totalDuration - t) / 0.7);
          if (fade < 1) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`; ctx.fillRect(0, 0, WIDTH, HEIGHT); }
          if (!ff.stdin.write(canvas.data())) await new Promise((res) => ff.stdin.once("drain", res));
        }
        ff.stdin.end();
      } catch (err) { ff.kill("SIGKILL"); reject(err); }
    })();
  });
}

// Potong audio: mulai dari startSec, panjang durSec (pakai -t biar pasti, bukan -to)
async function cutAudioWithFfmpeg(inputPath, outputPath, startSec, durSec) {
  const args = ["-y"];
  if (startSec > 0) args.push("-ss", startSec.toFixed(3));
  args.push("-i", inputPath, "-vn");
  if (durSec && durSec > 0) args.push("-t", durSec.toFixed(3));
  args.push("-codec:a", "libmp3lame", "-b:a", "192k", outputPath);
  try {
    await jalankan(getFfmpegBin(), ['-loglevel', 'error', ...args], { timeout: 120000 });
  } catch (e) {
    const last = String(e.stderr || e.message || '').trim().split('\n').filter(Boolean).slice(-2).join(' | ');
    throw new Error(`Audio gagal dipotong (file audio rusak/bukan audio). ${last.slice(0, 160)}`);
  }
  const st = await fs.stat(outputPath).catch(() => null);
  if (!st || st.size < 2000) throw new Error(`Hasil potongan kosong. --mulai (${startSec}s) kemungkinan melebihi durasi lagu.`);
}

// Hitung panjang potongan yang diminta
function hitungDurasiCut(parsed, totalDuration) {
  if (parsed.endCut !== null && parsed.endCut > parsed.startOffset) return parsed.endCut - parsed.startOffset;
  return totalDuration;
}

function tutorial(p, c) {
  return [
    '💻 *TUTORIAL CODE LYRIC VIDEO*',
    '',
    '━━━ *CARA GAMPANG* ━━━',
    'Baris 1: perintah + judul lagu (atau link Spotify)',
    'Baris 2 dst: liriknya, satu baris satu kalimat',
    '',
    `${p}${c} judul lagu`,
    'baris lirik pertama',
    'baris lirik kedua',
    'baris lirik ketiga',
    '',
    '✅ Lagunya dicari otomatis',
    '✅ Waktu tiap baris diatur otomatis',
    '',
    '━━━ *BIAR PAS SAMA LAGU* ━━━',
    '*--mulai 01:02* → lagu mulai dari menit 1:02',
    '   (isi dengan waktu baris pertama liriknya)',
    '*--jeda 3* → tiap baris tampil 3 detik',
    '',
    `${p}${c} judul lagu --mulai 01:02 --jeda 3`,
    'baris lirik pertama',
    'baris lirik kedua',
    '',
    '━━━ *PAKAI AUDIO SENDIRI* ━━━',
    `Reply audio/VN, lalu ketik ${p}${c} + lirik (judul boleh kosong)`,
    '',
    '━━━ *GANTI TAMPILAN* ━━━',
    '*--theme* dark | onedark | dracula',
    '*--gaya* code | say | raw',
    '',
    '━━━ *MODE PRO (timestamp sendiri)* ━━━',
    'Kalau mau timing persis, tulis waktu di depan tiap baris:',
    `${p}${c} judul lagu`,
    '[01:02.50] baris pertama',
    '[01:05.00] baris kedua',
    '',
    `⚠️ Maks ${MAX_DURATION_SEC} detik & 40 baris`
  ].join('\n')
}

let busy = false

module.exports = {
  name: 'vscodelirik',
  alias: ['vslirik', 'xvslirik', 'vscvid', 'lirikcode', 'codelirik'],
  category: 'maker',
  desc: 'Video lirik gaya kode sinematik + Spotify cut (--mulai --sampai)',
  platform: 'whatsapp',

  async run({ sock, m, text, prefix, command, reply }) {
    const usedCmd = command || 'vscodelirik'
    const quoted = extractQuotedInfo(m)
    // ambil teks mentah (newline tetap utuh) dari pesan, bukan args yang sudah di-split
    const rawBody = String(m.text || '').trim()
    const afterCmd = rawBody.slice(prefix.length).trim().replace(/^\S+/, '').trim()
    const rawInput = afterCmd || String(text || '').trim() || quoted.text
    if (/^(help|tutor|tutorial|cara|panduan|\?)$/i.test(afterCmd)) return reply(tutorial(prefix, usedCmd))
    if (!rawInput) {
      return reply(`💻 *CODE LYRIC VIDEO*\n\nKetik begini:\n\n${prefix}${usedCmd} judul lagu\nbaris lirik pertama\nbaris lirik kedua\n\nLagu & waktunya diatur otomatis ✨\n\n📖 Tutorial lengkap: *${prefix}${usedCmd} help*`)
    }
    if (busy) return reply('⏳ Masih ada video lirik yang sedang dirender, tunggu sebentar ya.')

    // mode gampang (tanpa timestamp)
    let cariJudul = ''
    let inputFinal = rawInput
    const gampang = modeGampang(rawInput)
    if (gampang?.kosong) {
      return reply(`✍️ Liriknya belum ada.\n\nTulis judul/link di baris pertama, lalu liriknya di baris bawahnya:\n\n${prefix}${usedCmd} ${gampang.spotify || gampang.judul || 'judul lagu'}\nbaris lirik pertama\nbaris lirik kedua\n\n📖 Tutorial: *${prefix}${usedCmd} help*`)
    }
    if (gampang) {
      inputFinal = gampang.input
      if (!gampang.spotify && !quoted.mediaType && gampang.judul) cariJudul = gampang.judul
    }

    const parsed = parseLyricsInput(inputFinal)
    if (!parsed.lines.length || parsed.invalidLines.length > 0) {
      return reply(`❌ *Setiap baris wajib ada timestamp!*\n\n${parsed.invalidLines.length ? `Baris tanpa timestamp:\n> ${parsed.invalidLines.slice(0, 3).join('\n> ')}\n\n` : ''}*Contoh:*\n[00:00.00] Baris 1\n[00:04.00] Baris 2`)
    }

    const hasAudio = Boolean(quoted.mediaType) || Boolean(parsed.spotifyUrl) || Boolean(cariJudul)
    alignToCut(parsed, hasAudio)
    const { events, totalDuration } = buildTimeline(parsed, hasAudio)
    if (!events.length || totalDuration <= 0) return reply('❌ Gagal menyusun timeline lirik.')
    if (totalDuration > MAX_DURATION_SEC) return reply(`❌ Durasi ${totalDuration.toFixed(1)}s, maksimal ${MAX_DURATION_SEC} detik.`)

    busy = true
    await dl.react(sock, m, '⏳')
    const id = randomUUID().slice(0, 8)
    await fs.mkdir(TEMP_DIR, { recursive: true })
    const outputPath = path.join(TEMP_DIR, `vscode_${id}.mp4`)
    let audioPath = null
    let fullAudioPath = null
    let cutAudioPath = null
    let rawAudioPath = null
    let cutDur = null

    try {
      if (parsed.spotifyUrl || cariJudul) {
        const { buf: audioBuf, meta } = await ambilAudio(parsed.spotifyUrl, cariJudul)
        // judul video ikut judul asli lagu kalau user tidak menulis judul
        if (meta?.title && (parsed.title === 'lyrics' || !parsed.title)) parsed.title = String(meta.title).slice(0, 42)
        fullAudioPath = path.join(TEMP_DIR, `full_${id}.mp3`)
        await fs.writeFile(fullAudioPath, audioBuf)
        cutAudioPath = path.join(TEMP_DIR, `cut_${id}.mp3`)
        cutDur = hitungDurasiCut(parsed, totalDuration)
        await cutAudioWithFfmpeg(fullAudioPath, cutAudioPath, parsed.startOffset, cutDur)
        audioPath = cutAudioPath
      } else if (quoted.mediaType) {
        const mediaBuf = await m.quoted.download()
        const ext = quoted.mediaType === 'video' ? 'mp4' : 'ogg'
        if (parsed.startOffset > 0 || parsed.endCut !== null) {
          fullAudioPath = path.join(TEMP_DIR, `full_${id}.${ext}`)
          await fs.writeFile(fullAudioPath, mediaBuf)
          cutAudioPath = path.join(TEMP_DIR, `cut_${id}.mp3`)
          cutDur = hitungDurasiCut(parsed, totalDuration)
          await cutAudioWithFfmpeg(fullAudioPath, cutAudioPath, parsed.startOffset, cutDur)
          audioPath = cutAudioPath
        } else {
          rawAudioPath = path.join(TEMP_DIR, `vscode_aud_${id}.${ext}`)
          await fs.writeFile(rawAudioPath, mediaBuf)
          audioPath = rawAudioPath
        }
      }

      await renderVsCodeVideo(events, parsed.title, parsed.theme, parsed.gaya, totalDuration, audioPath, outputPath)
      const videoBuf = await fs.readFile(outputPath)
      const caption = `💻 *Code Lyric Video*\n🎵 *Judul:* ${parsed.title}\n🎨 *Tema:* ${parsed.theme.name}\n⏱️ *Durasi:* ${totalDuration.toFixed(1)}s${audioPath ? ' (Audio aktif 🔊)' : ''}${parsed.spotifyUrl ? '\n🔗 Spotify Cut' : cariJudul ? '\n🔎 Audio dicari dari judul' : ''}${gampang ? '\n🪄 Mode gampang (waktu otomatis)' : ''}${parsed.startOffset ? `\n✂️ Mulai: ${parsed.startOffset.toFixed(1)}s` : ''}${cutDur !== null && cutDur < totalDuration - 0.5 ? `\n⚠️ Potongan audio (${cutDur.toFixed(1)}s) lebih pendek dari lirik (${totalDuration.toFixed(1)}s), sisanya hening` : ''}`
      await sock.sendMessage(m.chat, { video: videoBuf, caption, mimetype: 'video/mp4' }, { quoted: m })
      await dl.react(sock, m, '✅')
    } catch (err) {
      console.error('[vscodelirik]', err)
      await dl.react(sock, m, '❌')
      return reply(`❌ Gagal membuat video:\n${err.message || err}`)
    } finally {
      busy = false
      for (const p of [fullAudioPath, cutAudioPath, rawAudioPath, outputPath]) if (p) await fs.unlink(p).catch(() => {})
    }
  }
}
