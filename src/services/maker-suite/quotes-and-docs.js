import axios from 'axios';
import { existsSync } from 'node:fs';
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCanvasLib } from '../maker-helpers.js';
let createCanvas, loadImage, GlobalFonts, Path2D;
async function ensureCanvasLib() {
    if (!createCanvas) {
        ({ createCanvas, loadImage, GlobalFonts, Path2D } = await loadCanvasLib());
    }
}

// === BUATQUOTES ===
const FONT_QUOTE = {
    family: 'arialn',
    url: 'https://raw.githubusercontent.com/Ditzzx-vibecoder/Assets/main/Font/ARIALN.ttf',
    localName: 'ARIALN.ttf'
  };

  const FONT_USERNAME = {
    family: 'Inter',
    url: 'https://github.com/rsms/inter/raw/refs/heads/master/docs/font-files/Inter-Medium.woff2',
    localName: 'Inter-Medium.woff2'
  };

  const BACKGROUNDS = {
    1: {
      name: 'l',
      url: 'https://raw.githubusercontent.com/Ditzzx-vibecoder/Assets/main/qca/L.png',
      textZone: { x: 775, y: 56, w: 456, h: 1102 },
      usernameZone: { x: 890, y: 1167, w: 228, h: 50 },
      usernameFontSize: 28
    },
    2: {
      name: 'gojo',
      url: 'https://raw.githubusercontent.com/Ditzzx-vibecoder/Assets/main/qca/gok.png',
      textZone: { x: 755, y: 68, w: 466, h: 1027 },
      usernameZone: { x: 863, y: 1108, w: 249, h: 50 },
      usernameFontSize: 28
    },
    3: {
      name: 'yuji',
      url: 'https://raw.githubusercontent.com/Ditzzx-vibecoder/Assets/main/qca/cc.png',
      textZone: { x: 35, y: 68, w: 466, h: 1027 },
      usernameZone: { x: 133, y: 1108, w: 249, h: 50 },
      usernameFontSize: 28
    },
    4: {
      name: 'denji',
      url: 'https://raw.githubusercontent.com/Ditzzx-vibecoder/Assets/main/qca/denji.png',
      textZone: { x: 655, y: 68, w: 512, h: 1083 },
      usernameZone: { x: 795, y: 1152, w: 249, h: 50 },
      usernameFontSize: 28
    },
    5: {
      name: 'thorfin',
      url: 'https://raw.githubusercontent.com/Ditzzx-vibecoder/Assets/main/qca/thorfin.png',
      textZone: { x: 65, y: 54, w: 489, h: 992 },
      usernameZone: { x: 162, y: 1042, w: 249, h: 50 },
      usernameFontSize: 28
    },
    6: {
      name: 'naruto',
      url: 'https://raw.githubusercontent.com/Ditzzx-vibecoder/Assets/main/qca/Naruto.png',
      textZone: { x: 40, y: 56, w: 481, h: 1065 },
      usernameZone: { x: 170, y: 1126, w: 228, h: 50 },
      usernameFontSize: 28
    },
    7: {
      name: 'light',
      url: 'https://raw.githubusercontent.com/Ditzzx-vibecoder/Assets/main/qca/LIghtyagami.png',
      textZone: { x: 38, y: 56, w: 493, h: 941 },
      usernameZone: { x: 170, y: 1025, w: 228, h: 50 },
      usernameFontSize: 28
    },
    8: {
      name: 'higuruma',
      url: 'https://raw.githubusercontent.com/Ditzzx-vibecoder/Assets/main/qca/higuruma.png',
      textZone: { x: 755, y: 68, w: 424, h: 920 },
      usernameZone: { x: 840, y: 993, w: 249, h: 50 },
      usernameFontSize: 28
    }
  };

  const TEXT_STYLE = {
    fontWeight: 400,
    fontFamily: 'arialn, sans-serif',
    color: '#111111',
    align: 'justify',
    initialSize: 75,
    minFontSize: 24
  };

  const USERNAME_STYLE = {
    fontWeight: 500,
    fontFamily: 'Inter, sans-serif',
    color: '#121212',
    align: 'left',
    gap: 40
  };

  const CANVAS_SIZE = { width: 1254, height: 1254 };

  let fontsLoaded = false;
  const bgCache = new Map();

  async function download(url) {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
      }
    });
    if (!res.ok) throw new Error(`Gagal download ${url}: ${res.status} ${res.statusText}`);
    return Buffer.from(await res.arrayBuffer());
  }

  async function setupEnv(bg) {
    await ensureCanvasLib();
    let bgBuffer = bgCache.get(bg.name);
    if (!bgBuffer) {
      bgBuffer = await download(bg.url);
      bgCache.set(bg.name, bgBuffer);
    }

    if (!fontsLoaded) {
      GlobalFonts.register(await download(FONT_QUOTE.url), FONT_QUOTE.family);
      GlobalFonts.register(await download(FONT_USERNAME.url), FONT_USERNAME.family);
      fontsLoaded = true;
    }

    return bgBuffer;
  }

  function wrapText(ctx, text, maxWidth) {
    const out = [];
    text.split('\n').forEach(p => {
      let cur = '';
      p.split(' ').forEach(w => {
        const t = cur ? cur + ' ' + w : w;
        if (ctx.measureText(t).width > maxWidth && cur) { out.push(cur); cur = w; }
        else cur = t;
      });
      out.push(cur);
    });
    return out;
  }

  function fitTextInZone(ctx, text, zone, opts) {
    const { fontWeight, fontFamily, initialSize, minSize = 10, step = 2 } = opts;
    let fontSize = initialSize;
    let lines, lh;

    while (fontSize >= minSize) {
      ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
      lines = wrapText(ctx, text, zone.w);
      lh = fontSize * 1.2;
      if (lines.length * lh <= zone.h) break;
      fontSize -= step;
    }
    if (fontSize < minSize) {
      fontSize = minSize;
      ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
      lines = wrapText(ctx, text, zone.w);
      lh = fontSize * 1.2;
    }
    return { fontSize, lines, lh };
  }

  function drawJustifiedLine(ctx, line, x, y, targetWidth) {
    const words = line.split(' ');
    if (words.length === 1) {
      ctx.textAlign = 'center';
      ctx.fillText(line, x + targetWidth / 2, y);
      return;
    }
    const wordWidths = words.map(w => ctx.measureText(w).width);
    const totalWordsWidth = wordWidths.reduce((a, b) => a + b, 0);
    const spaceWidth = (targetWidth - totalWordsWidth) / (words.length - 1);

    ctx.textAlign = 'left';
    let cx = x;
    words.forEach((w, i) => {
      ctx.fillText(w, cx, y);
      cx += wordWidths[i] + spaceWidth;
    });
  }

  function drawQuoteText(ctx, text, zone, opts) {
    const { fontSize, lines, lh } = fitTextInZone(ctx, text, zone, opts);
    ctx.font = `${opts.fontWeight} ${fontSize}px ${opts.fontFamily}`;

    ctx.save();
    ctx.beginPath();
    ctx.rect(zone.x, zone.y, zone.w, zone.h);
    ctx.clip();
    const startY = zone.y + zone.h / 2 - (lines.length * lh) / 2 + lh / 2;

    if (opts.align === 'justify') {
      lines.forEach((l, i) => {
        const y = startY + i * lh;
        const isLastLine = i === lines.length - 1;
        if (isLastLine) {
          ctx.textAlign = 'center';
          ctx.fillText(l, zone.x + zone.w / 2, y);
        } else {
          drawJustifiedLine(ctx, l, zone.x, y, zone.w);
        }
      });
    } else {
      const drawX = opts.align === 'center' ? zone.x + zone.w / 2 : opts.align === 'right' ? zone.x + zone.w : zone.x;
      ctx.textAlign = opts.align;
      lines.forEach((l, i) => ctx.fillText(l, drawX, startY + i * lh));
    }
    ctx.restore();

    return startY + (lines.length - 1) * lh + lh / 2;
  }

  function drawUsernameText(ctx, text, x, y, opts, fontSize, maxWidth) {
    ctx.font = `${opts.fontWeight} ${fontSize}px ${opts.fontFamily}`;
    ctx.textAlign = 'center';
    const lh = fontSize * 1.2;
    const lines = wrapText(ctx, text, maxWidth);
    lines.forEach((l, i) => ctx.fillText(l, x, y + i * lh));
  }

  async function renderBuatQuotes(bgId, quoteText, usernameStr, outFile) {
    await ensureCanvasLib();
    const bg = BACKGROUNDS[bgId];
    if (!bg) throw new Error(`Background nomor ${bgId} tidak ditemukan`);

    const bgBuffer = await setupEnv(bg);

    const canvas = createCanvas(CANVAS_SIZE.width, CANVAS_SIZE.height);
    const ctx = canvas.getContext('2d');

    const bgImg = await loadImage(bgBuffer);
    ctx.drawImage(bgImg, 0, 0, CANVAS_SIZE.width, CANVAS_SIZE.height);

    ctx.save();
    ctx.fillStyle = TEXT_STYLE.color;
    ctx.textBaseline = 'middle';
    const quoteEndY = drawQuoteText(ctx, `"${quoteText}"`, bg.textZone, TEXT_STYLE);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = USERNAME_STYLE.color;
    ctx.textBaseline = 'middle';
    const usernameX = bg.textZone.x + bg.textZone.w / 2;
    const usernameY = quoteEndY + USERNAME_STYLE.gap;
    drawUsernameText(ctx, usernameStr, usernameX, usernameY, USERNAME_STYLE, bg.usernameFontSize, bg.textZone.w);
    ctx.restore();

    const pngData = await canvas.encode('png');
    await writeFile(outFile, pngData);
    return outFile;
  }

  
// === COMMENTQUOTE ===
const CQ_FONT_REG = fileURLToPath(new URL('../../../tmp/maker-cache/fonts/Inter-Regular.ttf', import.meta.url))
  const CQ_FONT_BOLD = fileURLToPath(new URL('../../../tmp/maker-cache/fonts/Inter-Bold.ttf', import.meta.url))

  const FF = 'QuoteFont, Roboto, Arial, sans-serif'
  const f4 = `400 24px ${FF}`, f2 = `400 20.4px ${FF}`, fb = `700 20.4px ${FF}`, f1 = `400 19.2px ${FF}`
  const K = { st: '#000090', bg: '#000066', bd: '#4169e1', bb: '#2640cf' }

  const NF = {
    PL: 'h,#fff,#dc143c',
    RU: 'h,#fff,#0039a6,#d52b1e',
    NL: 'h,#ae1c28,#fff,#21468b',
    DE: 'h,#000,#dd0000,#ffce00',
    AT: 'h,#ed2939,#fff,#ed2939',
    HU: 'h,#cd2a3e,#fff,#436f4d',
    UA: 'h,#0057b8,#ffd700',
    FR: 'v,#0055a4,#fff,#ef4135',
    IT: 'v,#009246,#fff,#ce2b37',
    IE: 'v,#169b62,#fff,#ff883e',
    BE: 'v,#000,#fae042,#ed2939',
    RO: 'v,#002b7f,#fcd116,#ce1126'
  }
  const DRAWN = new Set(['ID', ...Object.keys(NF)])

  const TP_PATH = 'M104 224H24c-13.255 0-24 10.745-24 24v240c0 13.255 10.745 24 24 24h80c13.255 0 24-10.745 24-24V248c0-13.255-10.745-24-24-24zM64 472c-13.255 0-24-10.745-24-24s10.745-24 24-24 24 10.745 24 24-10.745 24-24 24zM384 81.452c0 42.416-25.97 66.208-33.277 94.548h101.723c33.397 0 59.397 27.746 59.553 58.098.084 17.938-7.546 37.249-19.439 49.197l-.11.11c9.836 23.337 8.237 56.037-9.308 79.469 8.681 25.895-.069 57.704-16.382 74.757 4.298 17.598 2.244 32.575-6.148 44.632C440.202 511.587 389.616 512 346.839 512l-2.845-.001c-48.287-.017-87.806-17.598-119.56-31.725-15.957-7.099-36.821-15.887-52.651-16.178-6.54-.12-11.783-5.457-11.783-11.998v-213.77c0-3.2 1.282-6.271 3.558-8.521 39.614-39.144 56.648-80.587 89.117-113.111 14.804-14.832 20.188-37.236 25.393-58.902C282.515 39.293 291.817 0 312 0c24 0 72 8 72 81.452z'

  let C = null
  let TP = null
  let fontsReady = false

  async function cqLoadCanvas() {
    if (C) return C
    const lib = await import('@napi-rs/canvas')
    const L = lib.default ?? lib
    C = { createCanvas: L.createCanvas, loadImage: L.loadImage, GlobalFonts: L.GlobalFonts, Path2D: L.Path2D }
    TP = new C.Path2D(TP_PATH)
    if (!fontsReady) {
      try { C.GlobalFonts.registerFromPath(CQ_FONT_REG, 'QuoteFont') } catch {}
      try { C.GlobalFonts.registerFromPath(CQ_FONT_BOLD, 'QuoteFont') } catch {}
      fontsReady = true
    }
    return C
  }

  const flagCache = {}
  async function getFlagImage(code) {
    const c = code.toUpperCase()
    if (flagCache[c] !== undefined) return flagCache[c]
    try {
      const res = await axios.get(`https://flagcdn.com/w160/${c.toLowerCase()}.png`, { responseType: 'arraybuffer', timeout: 5000 })
      flagCache[c] = await C.loadImage(Buffer.from(res.data))
    } catch {
      flagCache[c] = null
    }
    return flagCache[c]
  }

  const cn = (n) => Math.max(0, Math.floor(+n) || 0)
  const fd = (v) => {
    let d = new Date(v)
    if (isNaN(d.getTime())) d = new Date()
    return d.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
      .replace(/[\u202f\u00a0]/g, ' ')
  }

  const mw = (g, t, f) => { g.font = f; return g.measureText(t).width }

  function T(g, t, x, y, f, a) {
    g.font = f
    g.textAlign = a || 'left'
    g.fillStyle = '#fff'
    g.fillText(t, x, y)
  }

  function icon(g, x, y, dn) {
    g.save()
    g.translate(x, dn ? y + 28 : y)
    g.scale(28 / 512, dn ? -28 / 512 : 28 / 512)
    g.fillStyle = '#fff'
    g.fill(TP)
    g.restore()
  }

  function drawFlag(g, c, x, hb, flagImg) {
    const y = hb - 15.3, w = 24, h = 19.3, n = NF[c]
    g.save()
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    if (c === 'ID') {
      g.fillStyle = '#f40439'
      g.fillRect(x, y, w, h)
      g.fillStyle = '#fff'
      g.fillRect(x, hb - 4.5, w, h)
    } else if (n) {
      const [d, ...k] = n.split(',')
      k.forEach((o, i) => {
        g.fillStyle = o
        if (d === 'h') g.fillRect(x, y + (h * i) / k.length, w, h / k.length + 1)
        else g.fillRect(x + (w * i) / k.length, y, w / k.length + 1, h)
      })
    } else if (flagImg) {
      g.drawImage(flagImg, x, y, w, h)
    } else {
      g.fillStyle = '#555'
      g.fillRect(x, y, w, h)
    }
    g.restore()
  }

  function wrap(g, t, mx) {
    g.font = f4
    const m = (s) => g.measureText(s).width, o = []
    for (const p of String(t).split('\n')) {
      let l = ''
      for (let w of p.split(' ')) {
        const c = l ? l + ' ' + w : w
        if (m(c) <= mx) { l = c; continue }
        if (l) { o.push(l); l = '' }
        while (m(w) > mx && w.length > 1) {
          let k = w.length - 1
          while (k > 1 && m(w.slice(0, k)) > mx) k--
          o.push(w.slice(0, k))
          w = w.slice(k)
        }
        l = w
      }
      o.push(l)
    }
    return o
  }

  function blk(g, d, x0, xr, hb, lk, dr, flagImg) {
    if (dr) {
      drawFlag(g, d.c, x0 + 1.5, hb, flagImg)
      T(g, d.n, x0 + 32, hb, fb)
      T(g, fd(d.d), xr, hb, f2, 'right')
    }
    const q = wrap(g, d.t, xr - x0)
    const ab = hb + 46 + (q.length - 1) * 28.1 + 45
    if (dr) {
      q.forEach((s, i) => T(g, s, x0, hb + 46 + i * 28.1, f4))
      const a = cn(d.l), b = cn(d.u)
      let x = x0 + 17.5
      icon(g, x, ab - 20.5, 0)
      T(g, a ? '' + a : '', x + 36, ab, fb)
      x += 36 + mw(g, a ? '' + a : '0', fb) + 40.4
      icon(g, x, ab - 18.5, 1)
      T(g, b ? '' + b : '', x + 35, ab, fb)
      x += 35 + mw(g, b ? '' + b : '0', fb) + 31
      lk.forEach((k) => { T(g, k, x, ab, f2); x += mw(g, k, f2) + 31 })
    }
    return ab
  }

  function lay(g, dr, bot, data, flags) {
    const {
      mode = 'N', name = 'User', country = 'ID', text = '', like = 0, unlike = 0,
      date = new Date(), hideReplies = false, replyCount = 1, replies = []
    } = data
    const rs = mode === 'R' ? replies : []
    const t0 = 16, hb = t0 + 26

    if (dr) {
      const H = bot + 17
      g.fillStyle = K.st; g.fillRect(0, 0, 720, H)
      g.fillStyle = K.bg; g.fillRect(12, 0, 696, H)
      g.fillStyle = K.bd; g.fillRect(36, t0, 648, bot - t0 + 1)
      g.fillStyle = K.st; g.fillRect(37, t0 + 1, 646, bot - t0 - 1)
    }

    const m = { n: name, c: country.toUpperCase(), t: text, l: like, u: unlike, d: date }
    const ab = blk(g, m, 49, 671, hb, rs.length ? ['Report'] : ['Reply', 'Report'], dr, flags[m.c])

    if (!rs.length) {
      if (mode === 'N' && !hideReplies) {
        const n = Math.max(1, cn(replyCount))
        const sb = ab + 62
        if (dr) T(g, n === 1 ? 'Show 1 reply' : `Show ${n} replies`, 49, sb, f1)
        return Math.round(sb + 30)
      }
      return Math.round(ab + 17)
    }

    const hy = ab + 62
    if (dr) T(g, 'Hide replies', 49, hy, f1)
    let y = hy + 30, la = 0
    const y1 = Math.round(y)
    rs.forEach((r) => {
      const rc = (r.c || 'ID').toUpperCase()
      la = blk(g, { ...r, c: rc }, 96.5, 659, y + 25, ['Report'], dr, flags[rc])
      y = la + 29
    })
    const bt = Math.round(la + 41)
    if (dr) {
      g.fillStyle = K.bd; g.fillRect(83, y1, 1, Math.round(la + 17) - y1)
      g.fillStyle = K.bb; g.fillRect(49, bt, 79, 40)
      g.fillStyle = K.st; g.fillRect(50, bt + 1, 77, 38)
      T(g, 'Reply', 63.1, bt + 25, f2)
    }
    return bt + 50
  }

  async function renderCommentQuote(options = {}) {
    await cqLoadCanvas()

    const countries = [options.country || 'ID']
    if (Array.isArray(options.replies)) options.replies.forEach((r) => { if (r.c) countries.push(r.c) })

    const flags = {}
    for (const c of countries) {
      const uc = c.toUpperCase()
      if (!DRAWN.has(uc)) flags[uc] = await getFlagImage(uc)
    }

    const s = options.scale || 1
    const tmp = C.createCanvas(720, 1000)
    const bot = lay(tmp.getContext('2d'), false, 0, options, flags)

    const canvas = C.createCanvas(Math.round(720 * s), Math.round((bot + 17) * s))
    const ctx = canvas.getContext('2d')
    ctx.setTransform(s, 0, 0, s, 0, 0)
    lay(ctx, true, bot, options, flags)

    return canvas.toBuffer('image/png')
  }

  
// === KWITANSI PDF ===
function pdfEscape(str) {
  return String(str || '')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

function createPurePdfContext() {
  const FONT_WIDTH_FACTOR = { r: 0.52, b: 0.56, i: 0.52, bi: 0.56 }
  const makeFont = (key, pdfName) => ({
    key,
    pdfName,
    encodeText: (s) => pdfEscape(s),
    widthOfTextAtSize: (t, size) => String(t || '').length * size * (FONT_WIDTH_FACTOR[key] || 0.53),
    heightAtSize: (size) => size
  })
  const F = {
    r: makeFont('r', '/F1'),
    b: makeFont('b', '/F2'),
    i: makeFont('i', '/F3'),
    bi: makeFont('bi', '/F4')
  }
  const pages = []
  const addPage = (w = 595.28, h = 841.89) => {
    const ops = []
    const page = {
      width: w,
      height: h,
      ops,
      getSize: () => ({ width: w, height: h }),
      drawRectangle: ({ x = 0, y = 0, width = 10, height = 10, color = null, borderColor = null, borderWidth = 0 }) => {
        ops.push('q')
        if (color) ops.push(`${color.r.toFixed(3)} ${color.g.toFixed(3)} ${color.b.toFixed(3)} rg`)
        if (borderColor && borderWidth > 0) {
          ops.push(`${borderWidth.toFixed(2)} w ${borderColor.r.toFixed(3)} ${borderColor.g.toFixed(3)} ${borderColor.b.toFixed(3)} RG`)
        }
        const cmd = color && borderColor && borderWidth > 0 ? 'B' : color ? 'f' : 'S'
        ops.push(`${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re ${cmd}`)
        ops.push('Q')
      },
      drawLine: ({ start, end, thickness = 1, color = { r: 0, g: 0, b: 0 } }) => {
        ops.push(
          `q ${thickness.toFixed(2)} w ${color.r.toFixed(3)} ${color.g.toFixed(3)} ${color.b.toFixed(3)} RG ` +
          `${start.x.toFixed(2)} ${start.y.toFixed(2)} m ${end.x.toFixed(2)} ${end.y.toFixed(2)} l S Q`
        )
      },
      drawText: (text, { x = 0, y = 0, size = 11, font = F.r, color = { r: 0, g: 0, b: 0 } } = {}) => {
        const clean = pdfEscape(text)
        ops.push(
          `BT ${font.pdfName || '/F1'} ${size.toFixed(2)} Tf ` +
          `${color.r.toFixed(3)} ${color.g.toFixed(3)} ${color.b.toFixed(3)} rg ` +
          `1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${clean}) Tj ET`
        )
      }
    }
    pages.push(page)
    return page
  }

  const save = async () => {
    if (!pages.length) addPage()
    const objects = []
    const addObj = (body) => {
      objects.push(body)
      return objects.length
    }
    const f1 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    const f2 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    const f3 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>')
    const f4 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique /Encoding /WinAnsiEncoding >>')

    const pageIds = []
    const pagesRootId = addObj('') // placeholder

    for (const pg of pages) {
      const streamData = pg.ops.join('\n')
      const contentId = addObj(`<< /Length ${Buffer.byteLength(streamData, 'latin1')} >>\nstream\n${streamData}\nendstream`)
      const pageId = addObj(
        `<< /Type /Page /Parent ${pagesRootId} 0 R /MediaBox [0 0 ${pg.width.toFixed(2)} ${pg.height.toFixed(2)}] ` +
        `/Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R /F4 ${f4} 0 R >> >> /Contents ${contentId} 0 R >>`
      )
      pageIds.push(pageId)
    }

    objects[pagesRootId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`
    const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesRootId} 0 R >>`)

    let out = '%PDF-1.4\n'
    const offsets = [0]
    for (let i = 0; i < objects.length; i++) {
      offsets.push(Buffer.byteLength(out, 'latin1'))
      out += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`
    }
    const xrefPos = Buffer.byteLength(out, 'latin1')
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
    for (let i = 1; i <= objects.length; i++) {
      out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
    }
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF`
    return Buffer.from(out, 'latin1')
  }

  return {
    F,
    rgb: (r, g, b) => ({ r, g, b }),
    doc: { addPage, save }
  }
}

const pdfdoc = {
  create: async () => createPurePdfContext(),
  hex: (rgbFn, h) => {
    const c = String(h || '#000000').replace('#', '')
    const n = parseInt(c.length === 3 ? c.split('').map((x) => x + x).join('') : c, 16) || 0
    return rgbFn(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
  },
  wrap: (font, size, maxW, text) => {
    const out = []
    for (const para of String(text || '').replace(/\r/g, '').split('\n')) {
      if (!para.trim()) { out.push(''); continue }
      let cur = ''
      for (const word of para.split(/\s+/)) {
        const test = cur ? `${cur} ${word}` : word
        if (font.widthOfTextAtSize(test, size) > maxW && cur) {
          out.push(cur)
          cur = word
        } else {
          cur = test
        }
      }
      if (cur) out.push(cur)
    }
    return out.length ? out : ['']
  }
}

pdfdoc.Pen = class Pen {
  constructor(ctx, opts = {}) {
    this.ctx = ctx
    this.W = opts.W || 595.28
    this.H = opts.H || 841.89
    this.top = opts.top ?? 56
    this.bottom = opts.bottom ?? 56
    this.left = opts.left ?? 56
    this.right = opts.right ?? 56
    this.width = this.W - this.left - this.right
    this.page = ctx.doc.addPage(this.W, this.H)
    this.y = this.H - this.top
  }
  ensure(h = 20) {
    if (this.y - h < this.bottom) {
      this.page = this.ctx.doc.addPage(this.W, this.H)
      this.y = this.H - this.top
    }
  }
  gap(v = 8) { this.y -= v }
  rect(x, y, w, h, fillHex, opts = {}) {
    this.page.drawRectangle({
      x, y, width: w, height: h,
      color: fillHex ? pdfdoc.hex(this.ctx.rgb, fillHex) : null,
      borderColor: opts.border ? pdfdoc.hex(this.ctx.rgb, opts.border) : null,
      borderWidth: opts.bw || 0
    })
  }
  line(colorHex = '#cccccc', thickness = 1, after = 8) {
    this.ensure(thickness + after)
    this.page.drawLine({
      start: { x: this.left, y: this.y },
      end: { x: this.left + this.width, y: this.y },
      thickness,
      color: pdfdoc.hex(this.ctx.rgb, colorHex)
    })
    this.y -= after
  }
  text(str, opts = {}) {
    const size = opts.size || 11
    const font = this.ctx.F[opts.font || 'r'] || this.ctx.F.r
    const color = pdfdoc.hex(this.ctx.rgb, opts.color || '#111111')
    const x = opts.x ?? this.left
    const width = opts.width ?? this.width
    const lh = (opts.lh || 1.4) * size
    const lines = pdfdoc.wrap(font, size, width, str)
    for (const ln of lines) {
      this.ensure(lh)
      let tx = x
      const lw = font.widthOfTextAtSize(ln, size)
      if (opts.align === 'center') tx = x + (width - lw) / 2
      else if (opts.align === 'right') tx = x + width - lw
      this.page.drawText(ln, { x: tx, y: this.y - size, size, font, color })
      this.y -= lh
    }
    if (opts.after) this.y -= opts.after
  }
  row(cols, opts = {}) {
    const size = opts.size || 10
    const pad = opts.pad ?? 6
    const rowH = size + pad * 2
    this.ensure(rowH)
    if (opts.bg) {
      this.rect(this.left, this.y - rowH, this.width, rowH, opts.bg)
    }
    let cx = this.left
    for (const col of cols) {
      const font = this.ctx.F[col.font || 'r'] || this.ctx.F.r
      const color = pdfdoc.hex(this.ctx.rgb, col.color || '#111111')
      const txt = String(col.text ?? '')
      const tw = font.widthOfTextAtSize(txt, size)
      let tx = cx + 6
      if (col.align === 'center') tx = cx + (col.w - tw) / 2
      else if (col.align === 'right') tx = cx + col.w - tw - 6
      this.page.drawText(txt, { x: tx, y: this.y - pad - size + 2, size, font, color })
      cx += col.w
    }
    this.y -= rowH
  }
  save() {
    return this.ctx.doc.save()
  }
}

const numwords = {
  terbilang(n) {
    n = Math.floor(Math.abs(Number(n) || 0))
    if (n === 0) return 'nol'
    const satuan = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas']
    const sebut = (x) => {
      if (x < 12) return satuan[x]
      if (x < 20) return `${sebut(x - 10)} belas`
      if (x < 100) return `${sebut(Math.floor(x / 10))} puluh ${sebut(x % 10)}`.trim()
      if (x < 200) return `seratus ${sebut(x - 100)}`.trim()
      if (x < 1000) return `${sebut(Math.floor(x / 100))} ratus ${sebut(x % 100)}`.trim()
      if (x < 2000) return `seribu ${sebut(x - 1000)}`.trim()
      if (x < 1e6) return `${sebut(Math.floor(x / 1000))} ribu ${sebut(x % 1000)}`.trim()
      if (x < 1e9) return `${sebut(Math.floor(x / 1e6))} juta ${sebut(x % 1e6)}`.trim()
      if (x < 1e12) return `${sebut(Math.floor(x / 1e9))} miliar ${sebut(x % 1e9)}`.trim()
      return `${sebut(Math.floor(x / 1e12))} triliun ${sebut(x % 1e12)}`.trim()
    }
    return sebut(n).replace(/\s+/g, ' ').trim()
  }
}

const uitext = {
  parseMoney(raw) {
    if (raw == null) return null
    let s = String(raw).trim().toLowerCase().replace(/^rp\.?\s*/i, '').replace(/\s+/g, '')
    let mult = 1
    if (/(jt|juta)$/i.test(s)) { mult = 1e6; s = s.replace(/(jt|juta)$/i, '') }
    else if (/(rb|ribu|k)$/i.test(s)) { mult = 1e3; s = s.replace(/(rb|ribu|k)$/i, '') }
    else if (/(m|miliar)$/i.test(s)) { mult = 1e9; s = s.replace(/(m|miliar)$/i, '') }
    if (mult > 1) {
      s = s.replace(',', '.')
    } else {
      s = s.replace(/\./g, '').replace(',', '.')
    }
    const v = Number(s)
    return Number.isFinite(v) && v > 0 ? Math.round(v * mult) : null
  },
  rp(n) {
    return 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID')
  },
  panel(title, sections) {
    let out = `✨ *${title}* ✨\n\n`
    for (const sec of sections) {
      if (sec.head) out += `${sec.head}\n`
      for (const ln of sec.lines || []) {
        if (ln) out += `• ${ln}\n`
      }
      out += '\n'
    }
    return out.trim()
  }
}

const kit = {
  rest(body) {
    return String(body || '').replace(/^\S+\s*/, '')
  },
  fmtSize(b) {
    const n = Number(b) || 0
    if (n >= 1048576) return `${(n / 1048576).toFixed(2)} MB`
    if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`
    return `${n} B`
  },
  numArg(val, def, min, max) {
    const n = Number(val)
    if (!Number.isFinite(n)) return def
    return Math.min(max, Math.max(min, n))
  }
}

const { create, Pen, hex } = pdfdoc
  const { terbilang } = numwords
  const { parseMoney, rp } = uitext

  const bad = (m) => Object.assign(new Error('arg'), { userMessage: m })
  const BLN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
  const wib = () => new Date(Date.now() + 7 * 3600e3)
  const tgl = (d = wib()) => `${d.getUTCDate()} ${BLN[d.getUTCMonth()]} ${d.getUTCFullYear()}`
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
  const parts = (c, min, usage) => {
    const p = kit.rest(c.body).split('|').map((s) => s.trim())
    if (p.filter(Boolean).length < min) throw bad(`Format:\n${c.prefix}${c.command} ${usage}`)
    return p
  }
  const kv = (p, rows, w = 82) => {
    for (const [k, v] of rows) {
      const y = p.y
      p.text(`${k}`, { width: w, lh: 1.55 })
      const y2 = p.y
      p.y = y
      p.text(`: ${v}`, { x: p.left + w, width: p.width - w, font: 'b', lh: 1.55 })
      p.y = Math.min(p.y, y2)
    }
    p.gap(8)
  }
  const out = (buffer, name, caption) => ({ documents: [{ buffer, name: `${name}.pdf`, mime: 'application/pdf', caption }] })
  const fileName = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'dokumen'
  const nomor = (pre) => { const d = wib(); return `${pre}/${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}/${String(Math.floor(Math.random() * 900) + 100)}` }

  async function kwitansi({ dari, jumlah, untuk, penerima, kota }) {
    const ctx = await create()
    const p = new Pen(ctx, { top: 70, left: 50, right: 50 })
    const W = p.width
    p.rect(p.left - 14, p.y - 360, W + 28, 372, null, { border: '#1d2b55', bw: 2.5 })
    p.rect(p.left - 8, p.y - 354, W + 16, 360, null, { border: '#9aa7d1', bw: 0.8 })
    p.y -= 14
    p.text('KWITANSI', { size: 30, font: 'b', color: '#1d2b55', align: 'center', after: 2 })
    p.text(`No. ${nomor('KW')}`, { size: 10, color: '#666666', align: 'center', after: 12 })
    const field = (label, value, o = {}) => {
      p.text(label, { size: 9, color: '#777777', lh: 1.2 })
      p.text(value, { size: o.size || 12.5, font: o.font || 'b', color: '#111111', lh: 1.3, after: 7 })
    }
    field('Telah terima dari', dari)
    field('Uang sejumlah', `${cap(terbilang(jumlah))} rupiah`, { font: 'bi' })
    field('Untuk pembayaran', untuk, { font: 'r' })
    p.gap(6)
    const y0 = p.y
    p.rect(p.left, y0 - 44, 230, 44, '#eef2ff', { border: '#1d2b55', bw: 1 })
    p.page.drawText(rp(jumlah), { x: p.left + 14, y: y0 - 30, size: 19, font: ctx.F.b, color: hex(ctx.rgb, '#1d2b55') })
    p.page.drawText(`${kota ? `${kota}, ` : ''}${tgl()}`, { x: p.left + W - 190, y: y0 - 12, size: 11, font: ctx.F.r, color: hex(ctx.rgb, '#111111') })
    p.page.drawText('Penerima,', { x: p.left + W - 190, y: y0 - 28, size: 10, font: ctx.F.r, color: hex(ctx.rgb, '#555555') })
    if (jumlah > 5000000) p.page.drawText('[ Tempel meterai Rp10.000 di sini ]', { x: p.left + W - 215, y: y0 - 78, size: 8.5, font: ctx.F.i, color: hex(ctx.rgb, '#999999') })
    p.page.drawLine({ start: { x: p.left + W - 190, y: y0 - 125 }, end: { x: p.left + W - 20, y: y0 - 125 }, thickness: 0.8, color: hex(ctx.rgb, '#333333') })
    p.page.drawText(penerima || '(nama penerima)', { x: p.left + W - 190, y: y0 - 138, size: 11, font: ctx.F.b, color: hex(ctx.rgb, '#111111') })
    return p.save()
  }

  
export {
    BACKGROUNDS as QUOTES_BACKGROUNDS,
    renderBuatQuotes,
    renderCommentQuote,
    kwitansi as renderKwitansiPdf,
    parseMoney,
    terbilang,
    rp,
    cap
};
