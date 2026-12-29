'use strict'
/**
 * lib/fitur_baru.js — fitur tambahan untuk Furina
 * (CommonJS, handler switch di Furina.js, Baileys cantarelllaa).
 *
 * Isi:
 *  - antiswgc : hapus status grup (SWGC) & tag grup di status WA.
 *               Enforce dipanggil Furina.js untuk tiap pesan grup.
 *  - swch/setch/upch : posting teks/media ke saluran WhatsApp milik bot.
 *  - rvo/readviewonce/cantik/ganteng : buka pesan sekali lihat.
 *               captureRvo() dipanggil Furina.js untuk tiap pesan masuk
 *               supaya view-once yang di-reply bisa dibuka dari store.
 *
 * Tidak ada API key yang dibutuhkan fitur-fitur ini.
 */
const fs = require('fs')
const path = require('path')

const DB_DIR = path.join(__dirname, '..', 'database')
const num = (jid) => String(jid || '').split('@')[0].split(':')[0]

function readJson(file, fallback) {
  try {
    const o = JSON.parse(fs.readFileSync(file, 'utf8'))
    return o && typeof o === 'object' ? o : fallback
  } catch {
    return fallback
  }
}
function writeJson(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file + '.tmp', JSON.stringify(obj, null, 2))
  fs.renameSync(file + '.tmp', file)
}

/* ============================ ANTISWGC ============================ */
// Penjaga grup bagian antiswgc.
// Pengaturan per grup: database/antiswgc.json
//   { '<group-jid>': { on: bool, action: 'delete' | 'kick' } }
const ANTISWGC_FILE = path.join(DB_DIR, 'antiswgc.json')
let antiswgcCache = null
function antiswgcLoad() {
  if (!antiswgcCache) antiswgcCache = readJson(ANTISWGC_FILE, {})
  return antiswgcCache
}
function antiswgcGet(group) {
  return { on: false, action: 'delete', ...(antiswgcLoad()[group] || {}) }
}
function antiswgcSet(group, patch) {
  const db = antiswgcLoad()
  db[group] = { ...antiswgcGet(group), ...patch }
  writeJson(ANTISWGC_FILE, db)
  return db[group]
}

// Tag grup ke status WhatsApp ("SW grup") masuk sebagai pesan khusus.
function isStatusMention(raw) {
  const seen = new Set()
  const walk = (o, d) => {
    if (!o || typeof o !== 'object' || d > 6 || seen.has(o)) return false
    seen.add(o)
    for (const [k, v] of Object.entries(o)) {
      if (k === 'groupStatusMentionMessage' || k === 'groupMentionedMessage' || k === 'statusMentionMessage') return true
      if (k === 'protocolMessage' && v && (v.type === 25 || v.type === 'STATUS_MENTION_MESSAGE')) return true
      if (v && typeof v === 'object' && walk(v, d + 1)) return true
    }
    return false
  }
  return walk(raw, 0)
}

// Status yang dikirim ke dalam grup (SWGC).
function isGroupStatus(raw) {
  let o = raw || {}
  if (o.ephemeralMessage?.message) o = o.ephemeralMessage.message
  if (o.groupStatusMessage || o.groupStatusMessageV2) return true
  return Object.values(o).some((v) => v?.contextInfo?.isGroupStatus || v?.message?.extendedTextMessage?.contextInfo?.isGroupStatus)
}

/**
 * Enforce antiswgc. Dipanggil untuk tiap pesan grup sebelum switch command.
 * ctx: { isOwner, isAdmins, isBotAdmins }
 * return true = pesan sudah ditangani (dihapus), handler berhenti.
 */
async function antiswgcEnforce(sock, m, ctx = {}) {
  try {
    if (!m?.isGroup || m.key?.fromMe) return false
    const cfg = antiswgcGet(m.chat)
    if (!cfg.on) return false
    if (!(isGroupStatus(m.message) || isStatusMention(m.message))) return false
    if (ctx.isOwner || ctx.isAdmins) return false
    if (!ctx.isBotAdmins) return false // bot bukan admin -> tidak bisa hapus

    const mention = m.sender
    try { await sock.sendMessage(m.chat, { delete: m.key }) } catch (e) { console.error('[antiswgc:delete]', e.message) }
    let text = `⚠️ @${num(mention)} dilarang mengirim/menandai status di grup ini (SW grup).`
    if (cfg.action === 'kick') {
      try {
        await sock.groupParticipantsUpdate(m.chat, [mention], 'remove')
        text += '\nMember dikeluarkan dari grup.'
      } catch (e) {
        console.error('[antiswgc:kick]', e.message)
        text += '\nPesan dihapus (gagal mengeluarkan member).'
      }
    } else {
      text += '\nPesan dihapus.'
    }
    await sock.sendMessage(m.chat, { text, mentions: [mention] }).catch(() => {})
    return true
  } catch (e) {
    console.error('[antiswgc] enforce gagal:', e.message)
    return false
  }
}

async function handleAntiswgc({ sock, m, text, reply, prefix, isOwner, isAdmins, isBotAdmins }) {
  const p = prefix || '.'
  if (!m.isGroup) return reply('Perintah ini khusus grup.')
  const arg = String(text || '').trim().toLowerCase()
  const cfg = antiswgcGet(m.chat)
  const status = () => [
    `*ANTISWGC* — ${cfg.on ? '🟢 aktif' : '⚪ nonaktif'}`,
    `• Aksi : ${cfg.action === 'kick' ? 'hapus + kick' : 'hapus pesan'}`,
    '',
    `${p}antiswgc on|off`,
    `${p}antiswgc delete | kick`,
    '',
    'Admin grup & owner tidak terkena. Bot harus admin.'
  ].join('\n')
  if (!arg || arg === 'status') return reply(status())

  const map = { on: { on: true }, off: { on: false }, delete: { action: 'delete' }, hapus: { action: 'delete' }, kick: { action: 'kick' } }
  if (!map[arg]) return reply(status())
  if (!isOwner && !isAdmins) return reply('❌ Khusus admin grup / owner.')

  const next = antiswgcSet(m.chat, map[arg])
  let msg = `✅ Antiswgc ${next.on ? 'aktif' : 'nonaktif'} • aksi ${next.action === 'kick' ? 'hapus + kick' : 'hapus pesan'}.`
  if (next.on && !isBotAdmins) msg += '\n\n⚠️ Bot belum jadi admin grup, jadi belum bisa menghapus pesan. Jadikan bot admin dulu.'
  return reply(msg)
}

/* ========================= SWCH / SETCH / UPCH ========================= */
// Posting saluran WhatsApp. Saluran tujuan disimpan di
// database/channel.json; bawaan awal dari global.channel (settings.js).
const CHANNEL_FILE = path.join(DB_DIR, 'channel.json')
const channelCfg = () => readJson(CHANNEL_FILE, {})
function getCurrentChannel() {
  const cur = channelCfg().current
  if (cur?.id) return cur
  if (global.channel && String(global.channel).endsWith('@newsletter')) {
    return { id: global.channel, name: global.channeln || 'Saluran Furina', role: '' }
  }
  return null
}
function setCurrentChannel(c) {
  writeJson(CHANNEL_FILE, { ...channelCfg(), current: c })
}

class ChannelError extends Error {}
function parseChannelRef(input) {
  const s = String(input || '').trim()
  let m = s.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i)
  if (m) return { type: 'invite', key: m[1] }
  m = s.match(/^(\d{8,25})@newsletter$/i)
  if (m) return { type: 'jid', key: `${m[1]}@newsletter` }
  return null
}

// newsletterMetadata bisa membalas biner (MEX) di sebagian Baileys;
// tangkap balasan mentahnya lalu baca ID saluran dari situ .
async function getChannelRaw(sock, type, key) {
  const raw = []
  const capture = (node) => {
    for (const child of Array.isArray(node?.content) ? node.content : []) {
      if (child?.tag === 'result' && child.content instanceof Uint8Array) raw.push(Buffer.from(child.content))
    }
  }
  sock.ws?.on?.('CB:iq', capture)
  try {
    return await sock.newsletterMetadata(type, key)
  } catch (e) {
    const texts = raw.map((b) => b.toString('utf8'))
    const text = texts.find((t) => t.includes(key)) || (type === 'invite' && texts.length === 1 ? texts[0] : null)
    if (text) {
      const id = type === 'jid' ? key : (text.match(/120363\d{12}(?=@newsletter)/) || text.match(/120363\d{12}/))?.[0]
      if (id) return { id: id.endsWith('@newsletter') ? id : `${id}@newsletter` }
    }
    throw e
  } finally {
    sock.ws?.off?.('CB:iq', capture)
  }
}

async function channelMetadata(sock, ref) {
  if (typeof sock.newsletterMetadata !== 'function') {
    throw new ChannelError('Baileys terpasang belum mendukung saluran (newsletterMetadata tidak ada).')
  }
  const md = await getChannelRaw(sock, ref.type, ref.key)
  if (!md?.id) throw new ChannelError('Saluran tidak ditemukan. Periksa link atau ID-nya.')
  const tm = md.thread_metadata || {}
  const vm = md.viewer_metadata || {}
  const textOf = (v) => (v && typeof v === 'object' ? v.text ?? '' : v ?? '')
  return {
    id: md.id,
    name: String(textOf(md.name) || textOf(tm.name) || '').trim() || '-',
    subs: Number(md.subscribers ?? tm.subscribers_count ?? 0) || 0,
    role: String(vm.role || vm.view_role || '').toUpperCase()
  }
}
const isChannelAdminRole = (r) => r === 'OWNER' || r === 'ADMIN'

function explainChannelError(err) {
  const m = String((err && (err.message || err)) || 'error tidak diketahui')
  if (err instanceof ChannelError) return m
  if (/not-authorized|forbidden|\b40[13]\b|unauthorized/i.test(m)) return 'Akun bot tidak punya izin di saluran ini (harus pemilik/admin saluran).'
  if (/\b404\b|not-found|item-not-found/i.test(m)) return 'Saluran tidak ditemukan. Periksa link/ID-nya.'
  if (/time(d)? ?out/i.test(m)) return 'WhatsApp tidak merespons (timeout). Coba lagi sebentar lagi.'
  return m
}

async function handleSwch({ sock, m, command, text, reply, prefix, quoted, mime }) {
  const p = prefix || '.'
  try {
    if (command === 'setch') {
      const arg = String(text || '').trim()
      const cur = getCurrentChannel()
      if (!arg) {
        return reply(`📌 *SALURAN TUJUAN*\n\n${cur ? `Nama : ${cur.name}\nID : ${cur.id}\nPeran bot : ${cur.role ? cur.role.toLowerCase() : 'tidak diketahui'}` : 'Belum diatur'}\n\n${p}setch <link saluran>\n${p}setch off  (hapus)\nSetelah itu: ${p}swch <teks> atau ${p}upch <caption> (reply media)\n\n💡 Nomor bot harus pemilik/admin saluran.`)
      }
      if (['off', 'hapus', 'reset'].includes(arg.toLowerCase())) {
        setCurrentChannel(null)
        return reply('Saluran bawaan dihapus.')
      }
      const ref = parseChannelRef(arg)
      if (!ref) return reply(`Itu bukan link/ID saluran.\nContoh: ${p}setch https://whatsapp.com/channel/0029VaXXXXXXXXXX`)
      const md = await channelMetadata(sock, ref)
      setCurrentChannel({ id: md.id, name: md.name, role: md.role })
      const warn = md.role && !isChannelAdminRole(md.role)
        ? `\n⚠️ Akun bot hanya "${md.role.toLowerCase()}" di saluran ini. Jadikan admin dulu supaya bisa memposting.`
        : ''
      return reply(`✅ Saluran bawaan: *${md.name}*\nPengikut: ${md.subs.toLocaleString('id-ID')}${md.role ? `\nPeran bot: ${md.role.toLowerCase()}` : ''}${warn}`)
    }

    // swch / upch / postch: tujuan dari link di awal teks, atau saluran bawaan
    const rawText = String(text || '').trim()
    const first = rawText.match(/^(\S+)\s*([\s\S]*)$/)
    let target, rest
    if (first && parseChannelRef(first[1])) {
      const md = await channelMetadata(sock, parseChannelRef(first[1]))
      target = { id: md.id, name: md.name, role: md.role }
      rest = first[2].trim()
    } else {
      const cur = getCurrentChannel()
      if (!cur) return reply(`Belum ada saluran tujuan. Atur dulu: ${p}setch <link saluran>\n(atau tulis link saluran di awal perintah ini)`)
      target = cur
      rest = rawText
    }
    if (target.role && !isChannelAdminRole(target.role)) {
      return reply(`❌ Akun bot bukan admin saluran *${target.name}*, tidak bisa memposting.`)
    }

    // media dari pesan ini / yang di-reply
    let content = null
    let kind = 'teks'
    const mediaMime = mime || ''
    if (/image|video|audio/.test(mediaMime) && quoted?.download) {
      const buffer = await quoted.download()
      if (buffer?.length) {
        if (/image/.test(mediaMime)) { content = { image: buffer, caption: rest }; kind = 'gambar' }
        else if (/video/.test(mediaMime)) { content = { video: buffer, caption: rest }; kind = 'video' }
        else { content = { audio: buffer, mimetype: mediaMime, ptt: false }; kind = 'audio' }
      }
    }
    if (!content) {
      const body = rest || m.quoted?.text || ''
      if (!body) {
        return reply(`📣 *POSTING SALURAN*\n\n${p}swch <teks> → posting teks\nKirim/reply gambar atau video + ${p}swch <caption>\nReply audio + ${p}upch → posting audio\n${p}swch <link saluran> <teks> → ke saluran lain\n\n${getCurrentChannel() ? `💡 Tujuan saat ini: ${getCurrentChannel().name}` : `💡 Atur tujuan dulu: ${p}setch <link saluran>`}`)
      }
      if (body.length > 2000) return reply('Teks terlalu panjang (maks 2000 karakter).')
      content = { text: body }
      kind = 'teks'
    }

    await sock.sendMessage(target.id, content)
    return reply(`✅ ${kind[0].toUpperCase() + kind.slice(1)} terkirim ke saluran *${target.name}*.`)
  } catch (e) {
    console.error('[swch]', e)
    return reply(`❌ Gagal posting ke saluran: ${explainChannelError(e)}`)
  }
}

/* ================================ RVO ================================ */
// Buka view-once, store memori:
// tiap pesan masuk dicatat captureRvo(), lalu .rvo reply view-once
// membuka media aslinya dari store (quoted view-once sering tidak
// bisa diunduh langsung dari contextInfo).
const RVO_LIMIT = 2000
const rvoStore = globalThis.__furinaRvoStore || (globalThis.__furinaRvoStore = new Map())

function captureRvo(m) {
  try {
    if (!m?.key?.id || !m.message) return
    rvoStore.set(m.key.id, { key: m.key, message: m.message, pushName: m.pushName || '' })
    if (rvoStore.size > RVO_LIMIT) {
      const first = rvoStore.keys().next().value
      rvoStore.delete(first)
    }
  } catch (e) {
    console.error('[rvo:capture]', e.message)
  }
}

const VIEW_ONCE_KEYS = ['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']
const CONTAINER_KEYS = ['ephemeralMessage', 'documentWithCaptionMessage', 'deviceSentMessage', 'editedMessage']
function unwrapViewOnce(message) {
  let o = message || {}
  for (let depth = 0; depth < 6; depth++) {
    const voKey = VIEW_ONCE_KEYS.find((k) => o[k]?.message)
    if (voKey) { o = o[voKey].message; continue }
    const cKey = CONTAINER_KEYS.find((k) => o[k]?.message)
    if (cKey) { o = o[cKey].message; continue }
    break
  }
  return o
}

const RVO_MEDIA = {
  imageMessage: 'image',
  videoMessage: 'video',
  ptvMessage: 'video',
  audioMessage: 'audio',
  stickerMessage: 'sticker',
  documentMessage: 'document'
}

async function handleRvo({ sock, m, command, reply, prefix, isOwner, quoted, mime }) {
  const p = prefix || '.'
  const secret = command === 'cantik' || command === 'ganteng'
  if (secret && !isOwner) return reply('❌ Khusus owner.')

  const ctxInfo = m.message?.extendedTextMessage?.contextInfo || {}
  const stanzaId = ctxInfo.stanzaId
  const stored = stanzaId ? rvoStore.get(stanzaId) : null

  let mediaNode = null
  let mediaType = null
  let caption = ''
  if (stored) {
    const inner = unwrapViewOnce(stored.message)
    mediaType = Object.keys(RVO_MEDIA).find((k) => inner[k])
    if (mediaType) {
      mediaNode = inner[mediaType]
      caption = mediaNode.caption || ''
    }
  }

  let buffer = null
  if (mediaNode) {
    try {
      const { downloadContentFromMessage } = require('cantarelllaa')
      const type = RVO_MEDIA[mediaType] === 'sticker' ? 'sticker' : RVO_MEDIA[mediaType]
      const download = (async () => {
        const stream = await downloadContentFromMessage(mediaNode, type)
        const chunks = []
        for await (const chunk of stream) chunks.push(chunk)
        return Buffer.concat(chunks)
      })()
      buffer = await Promise.race([
        download,
        new Promise((_, reject) => setTimeout(() => reject(new Error('download view-once timeout 60 detik')), 60000))
      ])
    } catch (e) {
      console.error('[rvo:download]', e.message)
    }
  }
  // Cadangan: unduh langsung dari quoted (kalau Baileys masih bisa)
  if (!buffer?.length && quoted?.download && /image|video|audio|sticker/.test(mime || '')) {
    try {
      buffer = await quoted.download()
      mediaType = /image/.test(mime) ? 'imageMessage'
        : /video/.test(mime) ? 'videoMessage'
        : /audio/.test(mime) ? 'audioMessage' : 'stickerMessage'
      caption = quoted.msg?.caption || quoted.text || ''
    } catch (e) {
      console.error('[rvo:quoted-download]', e.message)
    }
  }

  if (!buffer?.length || !mediaType) {
    return reply(`Reply pesan sekali lihat (foto/video/audio) dengan *${p}rvo*.\nCatatan: hanya bisa membuka pesan yang masuk saat bot online.`)
  }

  const kind = RVO_MEDIA[mediaType]
  const content = { [kind]: buffer }
  if (kind === 'image' || kind === 'video' || kind === 'document') {
    content.caption = '`Pesan :`\n> ' + (caption || 'Tidak ada caption')
  }
  if (kind === 'audio') content.mimetype = mediaNode?.mimetype || mime || 'audio/ogg; codecs=opus'
  if (kind === 'document') content.fileName = mediaNode?.fileName || 'file'

  const target = secret
    ? String(global.ownernomer || '').replace(/[^0-9]/g, '') + '@s.whatsapp.net'
    : m.chat
  await sock.sendMessage(target, content, secret ? {} : { quoted: m })
  if (secret) return reply('✅ Terkirim ke DM owner.')
  return undefined
}

module.exports = {
  handleAntiswgc,
  antiswgcEnforce,
  antiswgcGet,
  isGroupStatus,
  isStatusMention,
  handleSwch,
  captureRvo,
  handleRvo,
  unwrapViewOnce
}
