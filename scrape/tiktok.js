/**
 * scrape/tiktok.js — TikTok downloader untuk Furina MD (.tiktok/.tt, .tiktokaudio/.ttmp3)
 *
 * Jalur utama: scrape halaman TikTok memakai fetch bawaan Node >= 18
 * (mengikuti redirect vt.tiktok.com, timeout jelas, tidak memakai
 * https.request mentah yang mudah gagal EPROTO/proxy).
 * Jalur fallback: API tikwm.com bila data halaman tidak ditemukan
 * (mis. IP server kena halaman blokir TikTok).
 *
 * Bentuk hasil dipertahankan sama seperti versi sebelumnya supaya
 * handler di Furina.js tidak berubah: { isVideo, title, duration,
 * stats, download[], author, music }.
 */
'use strict'

const UA = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'

async function requestText(url, { headers = {}, timeoutMs = 30000 } = {}) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'user-agent': UA,
      'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'accept-language': 'id-ID,id;q=0.9,en;q=0.8',
      ...headers
    }
  })
  const text = await res.text()
  const setCookie = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')].filter(Boolean)
  return { text, status: res.status, headers: { 'set-cookie': setCookie }, finalUrl: res.url }
}

function extractItemStruct(html) {
  const apiMatch = html.match(/<script id="api-data"[^>]*>([\s\S]*?)<\/script>/)
  if (apiMatch) {
    try {
      const j = JSON.parse(apiMatch[1])
      const s = j?.videoDetail?.itemInfo?.itemStruct || j?.itemInfo?.itemStruct
      if (s) return s
      if (j?.ItemModule) {
        const firstId = Object.keys(j.ItemModule)[0]
        if (firstId && j.ItemModule[firstId]) return j.ItemModule[firstId]
      }
    } catch (e) {
      console.error('[TIKTOK] parse api-data gagal:', e.message)
    }
  }

  const uniMatch = html.match(/<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/)
  if (uniMatch) {
    try {
      const j = JSON.parse(uniMatch[1])
      const defaultScope = j?.__DEFAULT_SCOPE__ || {}
      for (const key of Object.keys(defaultScope)) {
        const s = defaultScope[key]?.itemInfo?.itemStruct
        if (s) return s
      }
    } catch (e) {
      console.error('[TIKTOK] parse universal-data gagal:', e.message)
    }
  }

  const sigiMatch = html.match(/<script id="SIGI_STATE"[^>]*>([\s\S]*?)<\/script>/)
  if (sigiMatch) {
    try {
      const j = JSON.parse(sigiMatch[1])
      const itemModule = j?.ItemModule || {}
      const firstId = Object.keys(itemModule)[0]
      if (firstId && itemModule[firstId]) return itemModule[firstId]
    } catch (e) {
      console.error('[TIKTOK] parse SIGI_STATE gagal:', e.message)
    }
  }

  return null
}

function dedupeByPath(urls) {
  const seen = new Set()
  return urls.filter((urlStr) => {
    try {
      const pathname = new URL(urlStr).pathname
      if (seen.has(pathname)) return false
      seen.add(pathname)
      return true
    } catch {
      if (seen.has(urlStr)) return false
      seen.add(urlStr)
      return true
    }
  })
}

async function tiktokFromPage(url) {
  const { text, status, headers } = await requestText(url)
  if (status >= 400) {
    throw new Error(`Halaman TikTok membalas HTTP ${status}`)
  }
  const detail = extractItemStruct(text)
  if (!detail) throw new Error('Data tidak ditemukan di halaman TikTok (link tidak valid, private, atau IP server kena blokir).')

  const isImage = !!detail.imagePost
  let download = []
  if (isImage) {
    const rawImages = (detail.imagePost.images || [])
      .map((img) => img?.imageURL?.urlList?.[0])
      .filter(Boolean)
    download = dedupeByPath(rawImages)
  } else {
    download = [detail.video?.downloadAddr, detail.video?.playAddr].filter(Boolean)
    if (detail.id) {
      try {
        const pUrl = `https://www.tiktok.com/player/api/v1/items?item_ids=${encodeURIComponent(detail.id)}`
        const { text: pText } = await requestText(pUrl, {
          headers: { accept: 'application/json' },
          timeoutMs: 20000
        })
        const pJson = JSON.parse(pText)
        const directUrl = pJson.items?.[0]?.video_info?.url_list?.[0]
        if (directUrl) download.unshift(directUrl)
      } catch (e) {
        console.error('[TIKTOK] player api gagal, memakai playAddr halaman:', e.message)
      }
    }
    download = dedupeByPath(download)
  }

  if (!download.length) throw new Error('Link download TikTok tidak ditemukan di halaman.')

  return {
    cookies: (headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; '),
    id: detail.id || detail.aweme_id || null,
    isVideo: !isImage,
    title: detail.desc || detail.suggestedWords?.[0] || '',
    region: detail.locationCreated || null,
    duration: `${detail.video?.duration || detail.music?.duration || 0} second`,
    cover: detail.video?.cover || detail.video?.originCover || null,
    stats: {
      like: detail.stats?.diggCount || 0,
      views: detail.stats?.playCount || 0,
      share: detail.stats?.shareCount || 0,
      comment: detail.stats?.commentCount || 0,
      collect: detail.stats?.collectCount || 0
    },
    download,
    author: {
      id: detail.author?.id || '',
      secUid: detail.author?.secUid || '',
      username: detail.author?.uniqueId || '',
      nickname: detail.author?.nickname || '',
      avatar: detail.author?.avatarLarger || detail.author?.avatarMedium || detail.author?.avatarThumb || null,
      verified: detail.author?.verified || false,
      followers: detail.authorStats?.followerCount || detail.author?.followerCount || 0,
      following: detail.authorStats?.followingCount || detail.author?.followingCount || 0,
      like: detail.authorStats?.heartCount || detail.author?.heartCount || 0,
      videoCount: detail.authorStats?.videoCount || detail.author?.videoCount || 0
    },
    music: {
      id: detail.music?.id || null,
      title: detail.music?.title || '',
      author: detail.music?.authorName || '',
      thumbnail: detail.music?.coverLarge || detail.music?.coverMedium || detail.music?.coverThumb || null,
      duration: `${detail.music?.duration || 0} second`,
      url: detail.music?.playUrl || null
    }
  }
}

// Fallback: tikwm.com (tanpa watermark, mendukung video + slideshow + musik)
async function tiktokFromTikwm(url) {
  const api = `https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`
  const res = await fetch(api, {
    signal: AbortSignal.timeout(30000),
    headers: { 'user-agent': UA, accept: 'application/json' }
  })
  const bodyText = await res.text()
  let json
  try {
    json = JSON.parse(bodyText)
  } catch {
    throw new Error(`tikwm membalas bukan JSON (HTTP ${res.status})`)
  }
  if (!res.ok || json.code !== 0 || !json.data) {
    throw new Error(json.msg || `tikwm error HTTP ${res.status}`)
  }
  const d = json.data
  const images = Array.isArray(d.images) ? d.images.filter(Boolean) : []
  const isVideo = images.length === 0
  const download = isVideo
    ? [d.play, d.wmplay, d.hdplay].filter(Boolean)
    : dedupeByPath(images)
  if (!download.length) throw new Error('tikwm tidak mengembalikan link download.')

  return {
    cookies: '',
    id: d.id || null,
    isVideo,
    title: d.title || '',
    region: d.region || null,
    duration: `${d.duration || 0} second`,
    cover: d.cover || d.origin_cover || null,
    stats: {
      like: d.digg_count || 0,
      views: d.play_count || 0,
      share: d.share_count || 0,
      comment: d.comment_count || 0,
      collect: d.collect_count || 0
    },
    download,
    author: {
      id: d.author?.id || '',
      secUid: '',
      username: d.author?.unique_id || '',
      nickname: d.author?.nickname || '',
      avatar: d.author?.avatar || null,
      verified: false,
      followers: 0,
      following: 0,
      like: 0,
      videoCount: 0
    },
    music: {
      id: d.music_info?.id || null,
      title: d.music_info?.title || '',
      author: d.music_info?.author || '',
      thumbnail: d.music_info?.cover || null,
      duration: `${d.music_info?.duration || d.duration || 0} second`,
      url: d.music || null
    }
  }
}

async function tiktok(url) {
  const cleanUrl = String(url || '').trim()
  if (!/tiktok\.com/i.test(cleanUrl)) throw new Error('Link TikTok tidak valid.')

  // Metadata utama dari halaman TikTok; kandidat download tikwm ditaruh
  // paling depan karena CDN langsung halaman sering membalas 403 dari
  // IP server, sedangkan link tikwm terbukti bisa diunduh.
  let pageResult = null
  let pageError = null
  try {
    pageResult = await tiktokFromPage(cleanUrl)
  } catch (e) {
    pageError = e
    console.error('[TIKTOK] provider halaman TikTok gagal:', e.message)
  }

  let tikwmResult = null
  try {
    tikwmResult = await tiktokFromTikwm(cleanUrl)
  } catch (e) {
    console.error('[TIKTOK] provider tikwm gagal:', e.message)
    if (!pageResult) {
      throw new Error(`Gagal mengambil data TikTok (halaman TikTok: ${pageError?.message} | tikwm: ${e.message})`)
    }
  }

  if (!pageResult) return tikwmResult
  if (tikwmResult && tikwmResult.isVideo === pageResult.isVideo) {
    pageResult.download = dedupeByPath([...tikwmResult.download, ...pageResult.download])
    if (!pageResult.music?.url && tikwmResult.music?.url) {
      pageResult.music = { ...pageResult.music, url: tikwmResult.music.url }
    }
  }
  return pageResult
}

module.exports = { tiktok }
